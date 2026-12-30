-- =============================================================================
-- Migration 065: PokéRaid Phase 3 — Team Sync Burst, Daily UTC Raid Board,
-- Opt-In [CPU] Companions, Raid Streaks & History Stats
-- =============================================================================
-- Purely additive on top of 063_pokeraid_phase1.sql & 064_pokeraid_phase2.sql.
-- Keeps `[CPU]` slots strictly inside `raid_rooms.ai_slots_json` so
-- `raid_participants` remains 100% real `auth.users` rows with ZERO catch
-- rewards ever written for `[CPU]` slots.
-- =============================================================================

-- 1. Additive columns on raid_rooms
ALTER TABLE public.raid_rooms
  ADD COLUMN IF NOT EXISTS ai_fill_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS ai_slots_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS is_daily_featured BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS clear_duration_ms INTEGER;

-- 2. Additive column on raid_participants
ALTER TABLE public.raid_participants
  ADD COLUMN IF NOT EXISTS sync_bursts_triggered INTEGER NOT NULL DEFAULT 0;

-- 3. Trainer Raid Streaks & Lifetime Raid Stats Table (used for Daily Streak + Achievements)
CREATE TABLE IF NOT EXISTS public.raid_streaks (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  current_streak INTEGER NOT NULL DEFAULT 0,
  best_streak INTEGER NOT NULL DEFAULT 0,
  last_clear_utc_date DATE,
  total_clears INTEGER NOT NULL DEFAULT 0,
  total_shield_breaks INTEGER NOT NULL DEFAULT 0,
  total_revives INTEGER NOT NULL DEFAULT 0,
  total_perfect_dodges INTEGER NOT NULL DEFAULT 0,
  tier6_clears INTEGER NOT NULL DEFAULT 0,
  fastest_clear_ms INTEGER,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.raid_streaks ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'raid_streaks' AND policyname = 'raid_streaks_select_own'
  ) THEN
    CREATE POLICY raid_streaks_select_own
      ON public.raid_streaks
      FOR SELECT
      TO authenticated
      USING ((SELECT auth.uid()) = user_id);
  END IF;
END $$;

-- 4. Performance indexes for Raid History & Lobby lookups
CREATE INDEX IF NOT EXISTS idx_raid_rooms_status_completed_at
  ON public.raid_rooms (status, completed_at DESC);

CREATE INDEX IF NOT EXISTS idx_raid_participants_user_raid
  ON public.raid_participants (user_id, raid_id);

-- 5. Deterministic Server-Side Daily UTC Featured Boss Validator (mirrors src/data/dailyRaidBoard.ts)
CREATE OR REPLACE FUNCTION public.is_raid_boss_daily_featured(
  p_boss_id TEXT,
  p_utc_date DATE DEFAULT (NOW() AT TIME ZONE 'UTC')::DATE
)
RETURNS BOOLEAN
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_clean TEXT := LOWER(TRIM(COALESCE(p_boss_id, '')));
  v_day INTEGER := ABS(p_utc_date - DATE '1970-01-01');
  v_t2 TEXT[] := ARRAY['solgaleo', 'lunala', 'giratina-origin'];
  v_t3 TEXT[] := ARRAY['kyurem-black', 'kyurem-white', 'zacian-crowned', 'zamazenta-crowned'];
  v_t4 TEXT[] := ARRAY['groudon-primal', 'kyogre-primal', 'necrozma-dusk', 'necrozma-dawn'];
  v_t5 TEXT[] := ARRAY['rayquaza-mega', 'mewtwo-mega-x', 'mewtwo-mega-y'];
  v_t6 TEXT[] := ARRAY['necrozma-ultra', 'eternatus'];
BEGIN
  RETURN v_clean IN (
    v_t2[((v_day + 0) % array_length(v_t2, 1)) + 1],
    v_t3[((v_day + 1) % array_length(v_t3, 1)) + 1],
    v_t4[((v_day + 2) % array_length(v_t4, 1)) + 1],
    v_t5[((v_day + 3) % array_length(v_t5, 1)) + 1],
    v_t6[((v_day + 4) % array_length(v_t6, 1)) + 1]
  );
END;
$$;

-- 6. Upgrade start_raid_battle: explicit opt-in AI fill validation + server-verified Daily Featured flag
CREATE OR REPLACE FUNCTION public.start_raid_battle(p_raid_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_room public.raid_rooms%ROWTYPE;
  v_boss RECORD;
  v_human_count INTEGER;
  v_ready_count INTEGER;
  v_ai_count INTEGER := 0;
  v_party_size INTEGER;
  v_effective_tier INTEGER;
  v_boss_cp INTEGER;
  v_boss_hp INTEGER;
  v_reward_cp INTEGER;
  v_reward_level INTEGER;
  v_timer_sec INTEGER;
  v_is_featured BOOLEAN := FALSE;
  v_now TIMESTAMPTZ := NOW();
  v_participants JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Sign in required.';
  END IF;

  SELECT * INTO v_room
  FROM public.raid_rooms
  WHERE id = p_raid_id
  FOR UPDATE;

  IF v_room.id IS NULL THEN
    RAISE EXCEPTION '[NOT_FOUND] Raid room not found.';
  END IF;

  IF v_room.host_id <> v_uid THEN
    RAISE EXCEPTION '[HOST_ONLY] Only the Raid Host can start the battle.';
  END IF;

  IF v_room.status = 'active' THEN
    SELECT COALESCE(jsonb_agg(to_jsonb(rp) ORDER BY rp.slot_index ASC), '[]'::jsonb)
    INTO v_participants
    FROM public.raid_participants rp
    WHERE rp.raid_id = v_room.id;

    RETURN jsonb_build_object('ok', TRUE, 'room', to_jsonb(v_room), 'participants', v_participants);
  END IF;

  IF v_room.status <> 'waiting' THEN
    RAISE EXCEPTION '[INVALID_STATE] Raid room cannot be started from status "%".', v_room.status;
  END IF;

  SELECT * INTO v_boss FROM public.get_raid_boss_metadata(v_room.boss_id) LIMIT 1;
  IF v_boss.boss_id IS NULL THEN
    RAISE EXCEPTION '[INVALID_BOSS] Unsupported raid boss "%".', v_room.boss_id;
  END IF;

  SELECT COUNT(*)::INTEGER,
         COUNT(*) FILTER (WHERE is_ready = TRUE OR user_id = v_room.host_id)::INTEGER
  INTO v_human_count, v_ready_count
  FROM public.raid_participants
  WHERE raid_id = v_room.id;

  IF COALESCE(v_room.ai_fill_enabled, FALSE) = TRUE AND jsonb_typeof(v_room.ai_slots_json) = 'array' THEN
    v_ai_count := LEAST(5, GREATEST(0, jsonb_array_length(v_room.ai_slots_json)));
  ELSE
    v_ai_count := 0;
  END IF;

  IF COALESCE(v_room.ai_fill_enabled, FALSE) = FALSE THEN
    IF v_human_count < 2 THEN
      RAISE EXCEPTION '[NEED_PLAYERS] At least 2 real trainers are required (or toggle Fill Empty Slots with AI).';
    END IF;
  ELSE
    IF (v_human_count + v_ai_count) < 2 THEN
      RAISE EXCEPTION '[NEED_PLAYERS] Total squad (real trainers + opt-in [CPU]) must be at least 2.';
    END IF;
  END IF;

  IF v_ready_count < v_human_count THEN
    RAISE EXCEPTION '[NOT_ALL_READY] All connected trainers must mark Ready before starting.';
  END IF;

  v_party_size := LEAST(6, GREATEST(2, v_human_count + v_ai_count));

  IF COALESCE(v_room.scale_mode, 'auto') = 'fixed' THEN
    v_effective_tier := LEAST(6, GREATEST(v_party_size, v_boss.base_tier::INTEGER));
  ELSE
    v_effective_tier := v_party_size;
  END IF;

  CASE v_effective_tier
    WHEN 2 THEN v_boss_cp := 9200;  v_boss_hp := 7600;  v_reward_cp := 2350; v_reward_level := 50; v_timer_sec := 150;
    WHEN 3 THEN v_boss_cp := 15500; v_boss_hp := 12500; v_reward_cp := 2480; v_reward_level := 52; v_timer_sec := 180;
    WHEN 4 THEN v_boss_cp := 23500; v_boss_hp := 18200; v_reward_cp := 2610; v_reward_level := 55; v_timer_sec := 210;
    WHEN 5 THEN v_boss_cp := 34000; v_boss_hp := 24800; v_reward_cp := 2740; v_reward_level := 58; v_timer_sec := 240;
    ELSE        v_boss_cp := 48500; v_boss_hp := 32400; v_reward_cp := 2860; v_reward_level := 60; v_timer_sec := 270;
  END CASE;

  v_is_featured := public.is_raid_boss_daily_featured(v_room.boss_id, (v_now AT TIME ZONE 'UTC')::DATE);

  UPDATE public.raid_rooms
  SET status = 'active',
      party_size = v_party_size,
      boss_tier = v_effective_tier::SMALLINT,
      shield_phase = 0,
      is_daily_featured = v_is_featured,
      boss_raid_cp = v_boss_cp,
      boss_max_hp = v_boss_hp,
      boss_current_hp = v_boss_hp,
      reward_cp = LEAST(2860, v_reward_cp),
      reward_level = v_reward_level,
      timer_seconds = v_timer_sec,
      started_at = v_now,
      ends_at = v_now + make_interval(secs => v_timer_sec),
      version = version + 1,
      updated_at = v_now
  WHERE id = v_room.id
  RETURNING * INTO v_room;

  SELECT COALESCE(jsonb_agg(to_jsonb(rp) ORDER BY rp.slot_index ASC), '[]'::jsonb)
  INTO v_participants
  FROM public.raid_participants rp
  WHERE rp.raid_id = v_room.id;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'room', to_jsonb(v_room),
    'participants', v_participants
  );
END;
$$;

-- 7. Upgrade complete_raid_battle: Daily Featured +25%, Streak Bonus, All-Human +25%, Raid Streaks, ZERO CPU rewards
CREATE OR REPLACE FUNCTION public.complete_raid_battle(
  p_raid_id UUID,
  p_outcome TEXT,
  p_last_hit_user_id UUID DEFAULT NULL,
  p_stats JSONB DEFAULT '[]'::jsonb,
  p_clear_duration_ms INTEGER DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_room public.raid_rooms%ROWTYPE;
  v_boss RECORD;
  v_is_member BOOLEAN := FALSE;
  v_outcome TEXT := LOWER(TRIM(COALESCE(p_outcome, 'defeat')));
  v_now TIMESTAMPTZ := NOW();
  v_utc_today DATE := (NOW() AT TIME ZONE 'UTC')::DATE;
  v_stat JSONB;
  v_stat_uid UUID;
  v_rp RECORD;
  v_streak RECORD;
  v_next_streak INTEGER;
  v_next_best INTEGER;
  v_is_shiny BOOLEAN;
  v_origin_key TEXT;
  v_reward_cp INTEGER;
  v_reward_level INTEGER;
  v_base_xp INTEGER;
  v_medal_bonus_xp INTEGER;
  v_coins INTEGER;
  v_bonus_mult DOUBLE PRECISION := 1.0;
  v_streak_bonus_pct DOUBLE PRECISION := 0.0;
  v_all_human BOOLEAN := FALSE;
  v_top_shield_uid UUID;
  v_top_revive_uid UUID;
  v_top_dmg_uid UUID;
  v_clear_ms INTEGER;
  v_participants JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Sign in required.';
  END IF;

  IF v_outcome NOT IN ('victory', 'defeat') THEN
    RAISE EXCEPTION '[INVALID_OUTCOME] Outcome must be "victory" or "defeat".';
  END IF;

  SELECT * INTO v_room
  FROM public.raid_rooms
  WHERE id = p_raid_id
  FOR UPDATE;

  IF v_room.id IS NULL THEN
    RAISE EXCEPTION '[NOT_FOUND] Raid room not found.';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.raid_participants rp
    WHERE rp.raid_id = v_room.id AND rp.user_id = v_uid
  ) INTO v_is_member;

  IF NOT v_is_member AND v_room.host_id <> v_uid THEN
    RAISE EXCEPTION '[FORBIDDEN] Only raid participants can complete this raid.';
  END IF;

  IF v_room.status IN ('completed', 'failed') THEN
    SELECT COALESCE(jsonb_agg(to_jsonb(rp) ORDER BY rp.slot_index ASC), '[]'::jsonb)
    INTO v_participants
    FROM public.raid_participants rp
    WHERE rp.raid_id = v_room.id;

    RETURN jsonb_build_object(
      'ok', TRUE,
      'duplicate', TRUE,
      'room', to_jsonb(v_room),
      'participants', v_participants
    );
  END IF;

  SELECT * INTO v_boss FROM public.get_raid_boss_metadata(v_room.boss_id) LIMIT 1;
  IF v_boss.boss_id IS NULL THEN
    SELECT * INTO v_boss FROM public.get_raid_boss_metadata('solgaleo') LIMIT 1;
  END IF;

  -- Persist real participant battle stats (ignores any non-UUID [CPU] entries!)
  IF jsonb_typeof(p_stats) = 'array' THEN
    FOR v_stat IN SELECT * FROM jsonb_array_elements(p_stats)
    LOOP
      BEGIN
        v_stat_uid := NULLIF(TRIM(COALESCE(v_stat->>'userId', v_stat->>'user_id', '')), '')::UUID;
      EXCEPTION WHEN OTHERS THEN
        v_stat_uid := NULL;
      END;

      IF v_stat_uid IS NOT NULL THEN
        UPDATE public.raid_participants
        SET damage_dealt = GREATEST(0, COALESCE((v_stat->>'damageDealt')::INTEGER, (v_stat->>'damage_dealt')::INTEGER, damage_dealt)),
            perfect_dodges = GREATEST(0, COALESCE((v_stat->>'perfectDodges')::INTEGER, (v_stat->>'perfect_dodges')::INTEGER, perfect_dodges)),
            damage_taken = GREATEST(0, COALESCE((v_stat->>'damageTaken')::INTEGER, (v_stat->>'damage_taken')::INTEGER, damage_taken)),
            fainted_count = GREATEST(0, COALESCE((v_stat->>'faintedCount')::INTEGER, (v_stat->>'fainted_count')::INTEGER, fainted_count)),
            shield_damage = GREATEST(0, COALESCE((v_stat->>'shieldDamage')::INTEGER, (v_stat->>'shield_damage')::INTEGER, shield_damage)),
            team_revives = GREATEST(0, LEAST(10, COALESCE((v_stat->>'teamRevives')::INTEGER, (v_stat->>'team_revives')::INTEGER, team_revives)))::SMALLINT,
            times_revived = GREATEST(0, LEAST(2, COALESCE((v_stat->>'timesRevived')::INTEGER, (v_stat->>'times_revived')::INTEGER, times_revived)))::SMALLINT,
            sync_bursts_triggered = GREATEST(0, LEAST(10, COALESCE((v_stat->>'syncBurstsTriggered')::INTEGER, (v_stat->>'sync_bursts_triggered')::INTEGER, sync_bursts_triggered))),
            updated_at = v_now
        WHERE raid_id = v_room.id AND user_id = v_stat_uid;
      END IF;
    END LOOP;
  END IF;

  SELECT user_id INTO v_top_dmg_uid
  FROM public.raid_participants
  WHERE raid_id = v_room.id AND damage_dealt > 0
  ORDER BY damage_dealt DESC, slot_index ASC
  LIMIT 1;

  SELECT user_id INTO v_top_shield_uid
  FROM public.raid_participants
  WHERE raid_id = v_room.id AND shield_damage > 0
  ORDER BY shield_damage DESC, slot_index ASC
  LIMIT 1;

  SELECT user_id INTO v_top_revive_uid
  FROM public.raid_participants
  WHERE raid_id = v_room.id AND team_revives > 0
  ORDER BY team_revives DESC, slot_index ASC
  LIMIT 1;

  v_clear_ms := COALESCE(
    NULLIF(GREATEST(1000, COALESCE(p_clear_duration_ms, 0)), 1000),
    CASE WHEN v_room.started_at IS NOT NULL THEN GREATEST(1000, EXTRACT(EPOCH FROM (v_now - v_room.started_at))::INTEGER * 1000) ELSE NULL END
  );

  UPDATE public.raid_rooms
  SET status = CASE WHEN v_outcome = 'victory' THEN 'completed' ELSE 'failed' END,
      boss_current_hp = CASE WHEN v_outcome = 'victory' THEN 0 ELSE boss_current_hp END,
      completed_at = v_now,
      clear_duration_ms = CASE WHEN v_outcome = 'victory' THEN v_clear_ms ELSE NULL END,
      winner_user_id = CASE WHEN v_outcome = 'victory' THEN COALESCE(p_last_hit_user_id, v_uid) ELSE NULL END,
      version = version + 1,
      updated_at = v_now
  WHERE id = v_room.id
  RETURNING * INTO v_room;

  IF v_outcome = 'victory' THEN
    v_reward_cp := LEAST(2860, COALESCE(v_room.reward_cp, 2350));
    v_reward_level := COALESCE(v_room.reward_level, 50);
    v_all_human := (COALESCE(v_room.ai_fill_enabled, FALSE) = FALSE)
      OR (jsonb_typeof(v_room.ai_slots_json) = 'array' AND jsonb_array_length(v_room.ai_slots_json) = 0);

    CASE COALESCE(v_room.boss_tier, v_room.party_size, 2)
      WHEN 2 THEN v_base_xp := 120; v_coins := 450;
      WHEN 3 THEN v_base_xp := 150; v_coins := 550;
      WHEN 4 THEN v_base_xp := 185; v_coins := 680;
      WHEN 5 THEN v_base_xp := 220; v_coins := 820;
      ELSE        v_base_xp := 260; v_coins := 1000;
    END CASE;

    FOR v_rp IN
      SELECT * FROM public.raid_participants
      WHERE raid_id = v_room.id AND reward_granted = FALSE
      ORDER BY slot_index ASC
    LOOP
      v_is_shiny := (random() < (1.0 / 64.0));
      v_origin_key := 'raid:' || v_room.id::TEXT || ':' || v_rp.user_id::TEXT;

      -- Update daily UTC raid streak & lifetime raid stats atomically
      SELECT * INTO v_streak FROM public.raid_streaks WHERE user_id = v_rp.user_id FOR UPDATE;
      IF v_streak.user_id IS NULL THEN
        v_next_streak := 1;
        v_next_best := 1;
        INSERT INTO public.raid_streaks (
          user_id, current_streak, best_streak, last_clear_utc_date,
          total_clears, total_shield_breaks, total_revives, total_perfect_dodges,
          tier6_clears, fastest_clear_ms, updated_at
        )
        VALUES (
          v_rp.user_id, 1, 1, v_utc_today,
          1,
          CASE WHEN COALESCE(v_rp.shield_damage, 0) > 0 THEN 1 ELSE 0 END,
          COALESCE(v_rp.team_revives, 0),
          COALESCE(v_rp.perfect_dodges, 0),
          CASE WHEN v_boss.base_tier = 6 THEN 1 ELSE 0 END,
          v_clear_ms,
          v_now
        );
      ELSE
        IF v_streak.last_clear_utc_date = v_utc_today THEN
          v_next_streak := GREATEST(1, v_streak.current_streak);
        ELSIF v_streak.last_clear_utc_date = (v_utc_today - 1) THEN
          v_next_streak := v_streak.current_streak + 1;
        ELSE
          v_next_streak := 1;
        END IF;
        v_next_best := GREATEST(v_streak.best_streak, v_next_streak);

        UPDATE public.raid_streaks
        SET current_streak = v_next_streak,
            best_streak = v_next_best,
            last_clear_utc_date = v_utc_today,
            total_clears = total_clears + 1,
            total_shield_breaks = total_shield_breaks + CASE WHEN COALESCE(v_rp.shield_damage, 0) > 0 THEN 1 ELSE 0 END,
            total_revives = total_revives + COALESCE(v_rp.team_revives, 0),
            total_perfect_dodges = total_perfect_dodges + COALESCE(v_rp.perfect_dodges, 0),
            tier6_clears = tier6_clears + CASE WHEN v_boss.base_tier = 6 THEN 1 ELSE 0 END,
            fastest_clear_ms = CASE
              WHEN v_clear_ms IS NULL THEN fastest_clear_ms
              WHEN fastest_clear_ms IS NULL THEN v_clear_ms
              ELSE LEAST(fastest_clear_ms, v_clear_ms)
            END,
            updated_at = v_now
        WHERE user_id = v_rp.user_id;
      END IF;

      -- Server-validated XP/Coins multipliers: Daily Featured +25%, Streak up to +25%, All-Human +25%
      v_streak_bonus_pct := LEAST(0.25, v_next_streak * 0.05);
      v_bonus_mult := 1.0
        + CASE WHEN COALESCE(v_room.is_daily_featured, FALSE) THEN 0.25 ELSE 0.0 END
        + CASE WHEN v_all_human THEN 0.25 ELSE 0.0 END
        + v_streak_bonus_pct;

      v_medal_bonus_xp := 0;
      IF v_rp.user_id = v_top_dmg_uid THEN v_medal_bonus_xp := v_medal_bonus_xp + 15; END IF;
      IF v_rp.user_id = v_top_shield_uid THEN v_medal_bonus_xp := v_medal_bonus_xp + 15; END IF;
      IF v_rp.user_id = v_top_revive_uid THEN v_medal_bonus_xp := v_medal_bonus_xp + 15; END IF;

      -- Equal-CP idempotent catch reward STRICTLY for real auth.users participants
      INSERT INTO public.caught_pokemon (
        user_id, pokemon_id, species_id, name, display_name,
        primary_type, secondary_type, artwork_url, weight_kg, height_m,
        is_shiny, cp, level, source, obtained_from, origin_key, tags, notes
      )
      VALUES (
        v_rp.user_id, v_boss.dex_id, v_boss.species_id, v_boss.name, v_boss.display_name,
        v_boss.primary_type, v_boss.secondary_type,
        CASE WHEN v_is_shiny THEN v_boss.shiny_artwork_url ELSE v_boss.artwork_url END,
        v_boss.weight_kg, v_boss.height_m, v_is_shiny, v_reward_cp, v_reward_level,
        'raid', 'raid', v_origin_key,
        ARRAY['raid', 'tier-' || COALESCE(v_room.boss_tier, v_room.party_size, 2)::TEXT, v_boss.boss_id],
        'Captured in Tier ' || COALESCE(v_room.boss_tier, v_room.party_size, 2)::TEXT || ' PokéRaid (' || v_boss.display_name || ', Room ' || v_room.room_code || ')'
      )
      ON CONFLICT (user_id, origin_key) WHERE origin_key IS NOT NULL DO NOTHING;

      UPDATE public.raid_participants
      SET reward_granted = TRUE,
          reward_is_shiny = v_is_shiny,
          updated_at = v_now
      WHERE id = v_rp.id;

      BEGIN
        UPDATE public.trainer_profiles
        SET xp = COALESCE(xp, 0) + ROUND((v_base_xp + v_medal_bonus_xp) * v_bonus_mult)::INTEGER,
            pokecoins = COALESCE(pokecoins, 0) + ROUND(v_coins * v_bonus_mult)::INTEGER,
            updated_at = v_now
        WHERE user_id = v_rp.user_id;
      EXCEPTION WHEN OTHERS THEN
        NULL;
      END;
    END LOOP;
  END IF;

  SELECT COALESCE(jsonb_agg(to_jsonb(rp) ORDER BY rp.slot_index ASC), '[]'::jsonb)
  INTO v_participants
  FROM public.raid_participants rp
  WHERE rp.raid_id = v_room.id;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'duplicate', FALSE,
    'room', to_jsonb(v_room),
    'participants', v_participants
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.is_raid_boss_daily_featured(TEXT, DATE) TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.start_raid_battle(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.complete_raid_battle(UUID, TEXT, UUID, JSONB, INTEGER) TO authenticated;
