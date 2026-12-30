-- =============================================================================
-- Migration 061: Fast Atomic Mission & Milestone Claim RPCs + Indexes
--
-- Why this speeds up `/profile` claiming:
--   1. Adds composite btree indexes on `trainer_daily_missions`,
--      `trainer_weekly_challenges`, `trainer_milestone_rewards`,
--      `trainer_xp_ledger`, `trainer_achievements`, and
--      `trainer_pokemon_collection` for instant lookups & locks.
--   2. Wraps any bare `auth.uid()` calls in RLS policies on progression tables
--      with `(SELECT auth.uid())` (InitPlan optimization, identical security).
--   3. Adds lightweight atomic RPCs (`claim_daily_mission_fast`,
--      `claim_weekly_challenge_fast`, `claim_all_ready_missions_fast`,
--      `claim_milestone_fast`) that validate completion, enforce idempotency
--      via row locks + `claimed_at IS NULL` / `status <> 'claimed'`, update XP
--      & ledger in ONE DB transaction, and return ONLY the compact delta JSON
--      (~300 bytes) instead of rebuilding the full 67-row roadmap + 25
--      achievements bundle (~60 KB) on every click.
--
-- Existing RPCs (`claim_daily_mission_reward`, `claim_weekly_challenge_reward`,
-- `claim_milestone_reward`) remain untouched for full backward compatibility.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Targeted Composite B-Tree Indexes for Fast Mission & Milestone Claims
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.trainer_daily_missions') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_perf_trainer_daily_missions_lookup
      ON public.trainer_daily_missions (trainer_id, utc_day, claimed_at);
  END IF;

  IF to_regclass('public.trainer_weekly_challenges') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_perf_trainer_weekly_challenges_lookup
      ON public.trainer_weekly_challenges (trainer_id, utc_week_start, claimed_at);
  END IF;

  IF to_regclass('public.trainer_milestone_rewards') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_perf_trainer_milestone_rewards_lookup
      ON public.trainer_milestone_rewards (trainer_id, status, milestone_level);
  END IF;

  IF to_regclass('public.trainer_xp_ledger') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_perf_trainer_xp_ledger_trainer_created
      ON public.trainer_xp_ledger (trainer_id, created_at DESC);
  END IF;

  IF to_regclass('public.trainer_achievements') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_perf_trainer_achievements_lookup
      ON public.trainer_achievements (trainer_id, achievement_id);
  END IF;

  IF to_regclass('public.trainer_pokemon_collection') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_perf_trainer_collection_trainer_pokemon
      ON public.trainer_pokemon_collection (trainer_id, pokemon_id);
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 2. InitPlan RLS Optimization on Progression Tables (Idempotent)
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  pol RECORD;
  v_qual TEXT;
  v_check TEXT;
  v_changed BOOLEAN;
  v_sql TEXT;
  v_roles TEXT;
  v_permissive TEXT;
BEGIN
  FOR pol IN
    SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN (
        'trainer_progression',
        'trainer_daily_missions',
        'trainer_weekly_challenges',
        'trainer_milestone_rewards',
        'trainer_pokemon_collection',
        'trainer_xp_ledger',
        'trainer_achievements'
      )
      AND (
        COALESCE(qual, '') ~ 'auth\.uid\(\)'
        OR COALESCE(with_check, '') ~ 'auth\.uid\(\)'
      )
  LOOP
    v_qual := pol.qual;
    v_check := pol.with_check;
    v_changed := FALSE;

    IF v_qual IS NOT NULL THEN
      v_qual := regexp_replace(v_qual, '\(\s*SELECT\s+auth\.uid\(\)\s*(?:AS\s+uid\s*)?\)', '__INITPLAN_UID__', 'gi');
      IF v_qual ~ 'auth\.uid\(\)' THEN
        v_qual := regexp_replace(v_qual, 'auth\.uid\(\)', '(SELECT auth.uid())', 'g');
        v_changed := TRUE;
      END IF;
      v_qual := replace(v_qual, '__INITPLAN_UID__', '(SELECT auth.uid())');
    END IF;

    IF v_check IS NOT NULL THEN
      v_check := regexp_replace(v_check, '\(\s*SELECT\s+auth\.uid\(\)\s*(?:AS\s+uid\s*)?\)', '__INITPLAN_UID__', 'gi');
      IF v_check ~ 'auth\.uid\(\)' THEN
        v_check := regexp_replace(v_check, 'auth\.uid\(\)', '(SELECT auth.uid())', 'g');
        v_changed := TRUE;
      END IF;
      v_check := replace(v_check, '__INITPLAN_UID__', '(SELECT auth.uid())');
    END IF;

    IF v_changed THEN
      v_permissive := CASE WHEN UPPER(pol.permissive) = 'RESTRICTIVE' THEN 'AS RESTRICTIVE' ELSE 'AS PERMISSIVE' END;
      SELECT string_agg(CASE WHEN r = 'public' THEN 'PUBLIC' ELSE quote_ident(r) END, ', ')
      INTO v_roles
      FROM unnest(pol.roles) AS r;

      EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I', pol.policyname, pol.schemaname, pol.tablename);

      v_sql := format(
        'CREATE POLICY %I ON %I.%I %s FOR %s TO %s',
        pol.policyname, pol.schemaname, pol.tablename, v_permissive, pol.cmd, COALESCE(v_roles, 'PUBLIC')
      );
      IF v_qual IS NOT NULL THEN
        v_sql := v_sql || ' USING (' || v_qual || ')';
      END IF;
      IF v_check IS NOT NULL THEN
        v_sql := v_sql || ' WITH CHECK (' || v_check || ')';
      END IF;
      EXECUTE v_sql;
    END IF;
  END LOOP;
END $$;

-- -----------------------------------------------------------------------------
-- 3. Fast Atomic Single Daily Mission Claim (Delta JSON Only)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_daily_mission_fast(p_mission_key TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_utc_day DATE := (NOW() AT TIME ZONE 'UTC')::DATE;
  v_mission public.trainer_daily_missions;
  v_prog public.trainer_progression;
  v_award JSONB;
  v_now TIMESTAMPTZ := NOW();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Sign in required.';
  END IF;

  SELECT * INTO v_mission
  FROM public.trainer_daily_missions
  WHERE trainer_id = v_uid
    AND utc_day = v_utc_day
    AND mission_key = p_mission_key
  FOR UPDATE;

  IF v_mission.id IS NULL THEN
    RAISE EXCEPTION '[NOT_FOUND] Daily mission not found for today.';
  END IF;

  IF NOT v_mission.is_completed THEN
    RAISE EXCEPTION '[INCOMPLETE] Complete the mission objective before claiming.';
  END IF;

  IF v_mission.claimed_at IS NOT NULL THEN
    SELECT * INTO v_prog FROM public.trainer_progression WHERE trainer_id = v_uid;
    RETURN jsonb_build_object(
      'duplicate', TRUE,
      'mission_key', v_mission.mission_key,
      'claimed_at', v_mission.claimed_at,
      'granted_xp', 0,
      'total_xp', COALESCE(v_prog.total_xp, 0),
      'level', COALESCE(v_prog.level, 1),
      'level_before', COALESCE(v_prog.level, 1),
      'level_after', COALESCE(v_prog.level, 1)
    );
  END IF;

  UPDATE public.trainer_daily_missions
  SET claimed_at = v_now
  WHERE id = v_mission.id
    AND claimed_at IS NULL;

  v_award := public._prog_award_xp_internal(
    v_uid,
    'daily_mission',
    'mission',
    v_mission.mission_key,
    'daily:' || v_utc_day::TEXT || ':' || v_mission.mission_key,
    v_mission.xp_reward,
    jsonb_build_object('title', v_mission.title),
    FALSE,
    NULL
  );

  RETURN jsonb_build_object(
    'duplicate', COALESCE((v_award->>'duplicate')::BOOLEAN, FALSE),
    'mission_key', v_mission.mission_key,
    'claimed_at', v_now,
    'granted_xp', COALESCE((v_award->>'xp_awarded')::INTEGER, 0),
    'total_xp', COALESCE((v_award->>'total_xp')::BIGINT, 0),
    'level', COALESCE((v_award->>'level_after')::INTEGER, 1),
    'level_before', COALESCE((v_award->>'level_before')::INTEGER, 1),
    'level_after', COALESCE((v_award->>'level_after')::INTEGER, 1),
    'xp_award', v_award
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 4. Fast Atomic Single Weekly Challenge Claim (Delta JSON Only)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_weekly_challenge_fast(p_challenge_key TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_utc_week DATE := date_trunc('week', NOW() AT TIME ZONE 'UTC')::DATE;
  v_ch public.trainer_weekly_challenges;
  v_prog public.trainer_progression;
  v_award JSONB;
  v_now TIMESTAMPTZ := NOW();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Sign in required.';
  END IF;

  SELECT * INTO v_ch
  FROM public.trainer_weekly_challenges
  WHERE trainer_id = v_uid
    AND utc_week_start = v_utc_week
    AND challenge_key = p_challenge_key
  FOR UPDATE;

  IF v_ch.id IS NULL THEN
    RAISE EXCEPTION '[NOT_FOUND] Weekly challenge not found.';
  END IF;

  IF NOT v_ch.is_completed THEN
    RAISE EXCEPTION '[INCOMPLETE] Complete the weekly challenge before claiming.';
  END IF;

  IF v_ch.claimed_at IS NOT NULL THEN
    SELECT * INTO v_prog FROM public.trainer_progression WHERE trainer_id = v_uid;
    RETURN jsonb_build_object(
      'duplicate', TRUE,
      'challenge_key', v_ch.challenge_key,
      'claimed_at', v_ch.claimed_at,
      'granted_xp', 0,
      'total_xp', COALESCE(v_prog.total_xp, 0),
      'level', COALESCE(v_prog.level, 1),
      'level_before', COALESCE(v_prog.level, 1),
      'level_after', COALESCE(v_prog.level, 1)
    );
  END IF;

  UPDATE public.trainer_weekly_challenges
  SET claimed_at = v_now
  WHERE id = v_ch.id
    AND claimed_at IS NULL;

  v_award := public._prog_award_xp_internal(
    v_uid,
    'weekly_challenge',
    'challenge',
    v_ch.challenge_key,
    'weekly:' || v_utc_week::TEXT || ':' || v_ch.challenge_key,
    v_ch.xp_reward,
    jsonb_build_object('title', v_ch.title),
    FALSE,
    NULL
  );

  RETURN jsonb_build_object(
    'duplicate', COALESCE((v_award->>'duplicate')::BOOLEAN, FALSE),
    'challenge_key', v_ch.challenge_key,
    'claimed_at', v_now,
    'granted_xp', COALESCE((v_award->>'xp_awarded')::INTEGER, 0),
    'total_xp', COALESCE((v_award->>'total_xp')::BIGINT, 0),
    'level', COALESCE((v_award->>'level_after')::INTEGER, 1),
    'level_before', COALESCE((v_award->>'level_before')::INTEGER, 1),
    'level_after', COALESCE((v_award->>'level_after')::INTEGER, 1),
    'xp_award', v_award
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 5. Fast Atomic Batch "Claim All Ready Missions" (One Single DB Transaction)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_all_ready_missions_fast(p_scope TEXT DEFAULT 'all')
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_scope TEXT := LOWER(COALESCE(NULLIF(TRIM(p_scope), ''), 'all'));
  v_utc_day DATE := (NOW() AT TIME ZONE 'UTC')::DATE;
  v_utc_week DATE := date_trunc('week', NOW() AT TIME ZONE 'UTC')::DATE;
  v_now TIMESTAMPTZ := NOW();
  v_prog public.trainer_progression;
  v_level_before INTEGER := 1;
  v_level_after INTEGER := 1;
  v_total_xp BIGINT := 0;
  v_granted_xp INTEGER := 0;
  v_daily_keys TEXT[] := ARRAY[]::TEXT[];
  v_weekly_keys TEXT[] := ARRAY[]::TEXT[];
  v_d RECORD;
  v_w RECORD;
  v_award JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Sign in required.';
  END IF;

  SELECT * INTO v_prog FROM public.trainer_progression WHERE trainer_id = v_uid;
  v_level_before := COALESCE(v_prog.level, 1);
  v_level_after := v_level_before;
  v_total_xp := COALESCE(v_prog.total_xp, 0);

  IF v_scope IN ('all', 'daily') THEN
    FOR v_d IN
      SELECT *
      FROM public.trainer_daily_missions
      WHERE trainer_id = v_uid
        AND utc_day = v_utc_day
        AND is_completed = TRUE
        AND claimed_at IS NULL
      ORDER BY created_at ASC
      FOR UPDATE
    LOOP
      UPDATE public.trainer_daily_missions
      SET claimed_at = v_now
      WHERE id = v_d.id AND claimed_at IS NULL;

      v_award := public._prog_award_xp_internal(
        v_uid,
        'daily_mission',
        'mission',
        v_d.mission_key,
        'daily:' || v_utc_day::TEXT || ':' || v_d.mission_key,
        v_d.xp_reward,
        jsonb_build_object('title', v_d.title),
        FALSE,
        NULL
      );

      v_daily_keys := array_append(v_daily_keys, v_d.mission_key);
      v_granted_xp := v_granted_xp + COALESCE((v_award->>'xp_awarded')::INTEGER, 0);
      v_total_xp := COALESCE((v_award->>'total_xp')::BIGINT, v_total_xp);
      v_level_after := COALESCE((v_award->>'level_after')::INTEGER, v_level_after);
    END LOOP;
  END IF;

  IF v_scope IN ('all', 'weekly') THEN
    FOR v_w IN
      SELECT *
      FROM public.trainer_weekly_challenges
      WHERE trainer_id = v_uid
        AND utc_week_start = v_utc_week
        AND is_completed = TRUE
        AND claimed_at IS NULL
      ORDER BY created_at ASC
      FOR UPDATE
    LOOP
      UPDATE public.trainer_weekly_challenges
      SET claimed_at = v_now
      WHERE id = v_w.id AND claimed_at IS NULL;

      v_award := public._prog_award_xp_internal(
        v_uid,
        'weekly_challenge',
        'challenge',
        v_w.challenge_key,
        'weekly:' || v_utc_week::TEXT || ':' || v_w.challenge_key,
        v_w.xp_reward,
        jsonb_build_object('title', v_w.title),
        FALSE,
        NULL
      );

      v_weekly_keys := array_append(v_weekly_keys, v_w.challenge_key);
      v_granted_xp := v_granted_xp + COALESCE((v_award->>'xp_awarded')::INTEGER, 0);
      v_total_xp := COALESCE((v_award->>'total_xp')::BIGINT, v_total_xp);
      v_level_after := COALESCE((v_award->>'level_after')::INTEGER, v_level_after);
    END LOOP;
  END IF;

  RETURN jsonb_build_object(
    'claimed_daily_keys', to_jsonb(v_daily_keys),
    'claimed_weekly_keys', to_jsonb(v_weekly_keys),
    'claimed_count', COALESCE(array_length(v_daily_keys, 1), 0) + COALESCE(array_length(v_weekly_keys, 1), 0),
    'claimed_at', v_now,
    'granted_xp', v_granted_xp,
    'total_xp', v_total_xp,
    'level', v_level_after,
    'level_before', v_level_before,
    'level_after', v_level_after
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 6. Fast Atomic Milestone Reward Claim (Delta JSON Only + PokéBox Sync Trigger)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_milestone_fast(
  p_milestone_level INTEGER,
  p_chosen_pokemon_id INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_prog public.trainer_progression;
  v_ms public.trainer_milestone_rewards;
  v_now TIMESTAMPTZ := NOW();
  v_poke JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Sign in required.';
  END IF;

  SELECT * INTO v_prog
  FROM public.trainer_progression
  WHERE trainer_id = v_uid;

  IF v_prog.trainer_id IS NULL OR v_prog.level < p_milestone_level THEN
    RAISE EXCEPTION '[MILESTONE_LOCKED] Reach Trainer Level % before claiming this milestone.', p_milestone_level;
  END IF;

  SELECT * INTO v_ms
  FROM public.trainer_milestone_rewards
  WHERE trainer_id = v_uid AND milestone_level = p_milestone_level
  FOR UPDATE;

  IF v_ms.trainer_id IS NULL THEN
    PERFORM public._prog_sync_milestones_and_evolutions(v_uid);
    SELECT * INTO v_ms
    FROM public.trainer_milestone_rewards
    WHERE trainer_id = v_uid AND milestone_level = p_milestone_level
    FOR UPDATE;
  END IF;

  IF v_ms.trainer_id IS NULL THEN
    RAISE EXCEPTION '[NOT_FOUND] Milestone % not found.', p_milestone_level;
  END IF;

  IF v_ms.status = 'claimed' THEN
    SELECT jsonb_build_object(
      'pokemon_id', p.id,
      'species_id', p.species_id,
      'name', p.name,
      'display_name', p.display_name,
      'primary_type', p.primary_type,
      'secondary_type', p.secondary_type,
      'base_stat_total', p.base_stat_total,
      'form_classification', p.form_classification,
      'official_artwork_url', p.official_artwork_url,
      'front_default_sprite', p.front_default_sprite,
      'is_legendary', COALESCE(s.is_legendary, FALSE),
      'is_mythical', COALESCE(s.is_mythical, FALSE),
      'unlock_source', 'milestone',
      'is_starter', FALSE,
      'milestone_level', p_milestone_level,
      'unlocked_at', COALESCE(v_ms.claimed_at, v_now)
    )
    INTO v_poke
    FROM public.pokemon p
    LEFT JOIN public.pokemon_species s ON s.id = p.species_id
    WHERE p.id = COALESCE(v_ms.selected_pokemon_id, p_chosen_pokemon_id);

    RETURN jsonb_build_object(
      'duplicate', TRUE,
      'milestone_level', p_milestone_level,
      'selected_pokemon_id', COALESCE(v_ms.selected_pokemon_id, p_chosen_pokemon_id),
      'claimed_at', COALESCE(v_ms.claimed_at, v_now),
      'unlocked_pokemon', v_poke
    );
  END IF;

  IF NOT (p_chosen_pokemon_id = ANY(v_ms.option_pokemon_ids)) THEN
    RAISE EXCEPTION '[INVALID_CHOICE] Chosen Pokémon is not one of the 3 unlocked milestone options.';
  END IF;

  -- Inserting into trainer_pokemon_collection also fires Migration 060's trigger
  -- to atomically sync the unlocked Pokémon into public.caught_pokemon.
  INSERT INTO public.trainer_pokemon_collection (
    trainer_id, pokemon_id, unlock_source, is_starter, milestone_level, unlocked_at
  )
  VALUES (v_uid, p_chosen_pokemon_id, 'milestone', FALSE, p_milestone_level, v_now)
  ON CONFLICT (trainer_id, pokemon_id) DO NOTHING;

  UPDATE public.trainer_milestone_rewards
  SET selected_pokemon_id = p_chosen_pokemon_id,
      status = 'claimed',
      claimed_at = v_now
  WHERE trainer_id = v_uid
    AND milestone_level = p_milestone_level;

  SELECT jsonb_build_object(
    'pokemon_id', p.id,
    'species_id', p.species_id,
    'name', p.name,
    'display_name', p.display_name,
    'primary_type', p.primary_type,
    'secondary_type', p.secondary_type,
    'base_stat_total', p.base_stat_total,
    'form_classification', p.form_classification,
    'official_artwork_url', p.official_artwork_url,
    'front_default_sprite', p.front_default_sprite,
    'is_legendary', COALESCE(s.is_legendary, FALSE),
    'is_mythical', COALESCE(s.is_mythical, FALSE),
    'unlock_source', 'milestone',
    'is_starter', FALSE,
    'milestone_level', p_milestone_level,
    'unlocked_at', v_now
  )
  INTO v_poke
  FROM public.pokemon p
  LEFT JOIN public.pokemon_species s ON s.id = p.species_id
  WHERE p.id = p_chosen_pokemon_id;

  RETURN jsonb_build_object(
    'duplicate', FALSE,
    'milestone_level', p_milestone_level,
    'selected_pokemon_id', p_chosen_pokemon_id,
    'claimed_at', v_now,
    'unlocked_pokemon', v_poke
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.claim_daily_mission_fast(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_weekly_challenge_fast(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_all_ready_missions_fast(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_milestone_fast(INTEGER, INTEGER) TO authenticated;
