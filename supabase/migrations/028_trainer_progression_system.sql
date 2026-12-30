-- =============================================================================
-- Pokémon Draft Arena — Migration 028:
-- Trainer Progression System (Levels 1–100, Level 1 Starter Selection,
-- Level 10–100 Milestones & Arceus, Starter Evolution Line Unlocks,
-- Server-Authoritative XP Engine & Immutable Ledger, Daily UTC Missions,
-- Weekly UTC Challenges, Achievements, Anti-Abuse & Guest-to-Account Linking)
-- Incremental migration preserving Migrations 001–027 untouched.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Centralized Progression Configuration Table (Read-only for clients)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.progression_config (
  config_key TEXT PRIMARY KEY,
  config_value JSONB NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_progression_config_updated_at ON public.progression_config;
CREATE TRIGGER trg_progression_config_updated_at
  BEFORE UPDATE ON public.progression_config
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.progression_config (config_key, config_value, description)
VALUES
  (
    'xp_rewards',
    '{
      "pokedraft": {"completion": 25, "victory": 10},
      "pokeauction": {"completion": 25, "victory": 10},
      "classic_battle": {"completion": 20, "victory": 10},
      "arena_2d": {"completion": 30, "victory": 10},
      "pokemon_scale": {"completion": 10, "mystery_bonus": 10}
    }'::jsonb,
    'Gameplay completion & victory bonus XP per mode'
  ),
  (
    'anti_abuse',
    '{
      "daily_cpu_reward_limit": 10,
      "daily_one_device_reward_limit": 5,
      "one_device_multiplier": 0.6,
      "same_opponent_full_limit": 5,
      "same_opponent_reduced_limit": 10,
      "same_opponent_reduced_multiplier": 0.5,
      "min_seconds_between_claims": 10
    }'::jsonb,
    'Anti-abuse caps and diminishing returns limits'
  ),
  (
    'level_curve',
    '{
      "max_level": 100,
      "tiers": [
        {"min": 1, "max": 19, "base": 75, "step": 10},
        {"min": 20, "max": 49, "base": 290, "step": 15},
        {"min": 50, "max": 79, "base": 800, "step": 28},
        {"min": 80, "max": 99, "base": 1720, "step": 72}
      ]
    }'::jsonb,
    'Balanced tiered Level 1-100 XP curve'
  )
ON CONFLICT (config_key) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 2. Achievement Definitions Reference Table
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.achievement_definitions (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  condition_label TEXT NOT NULL,
  metric TEXT NOT NULL,
  target INTEGER NOT NULL CHECK (target >= 1),
  xp_reward INTEGER NOT NULL CHECK (xp_reward >= 0),
  tier TEXT NOT NULL DEFAULT 'bronze',
  sort_order INTEGER NOT NULL DEFAULT 100
);

INSERT INTO public.achievement_definitions (id, name, description, condition_label, metric, target, xp_reward, tier, sort_order)
VALUES
  ('first_victory', 'First Victory', 'Win your first valid match in any game mode.', 'Win 1 match', 'wins', 1, 50, 'bronze', 10),
  ('first_online_match', 'First Online Match', 'Complete an eligible online match with another trainer.', 'Complete 1 online match', 'online_matches', 1, 60, 'bronze', 20),
  ('draft_master', 'Draft Master', 'Complete 10 PokéDraft matches.', '10 PokéDraft matches', 'pokedraft_matches', 10, 100, 'silver', 30),
  ('auction_champion', 'Auction Champion', 'Win 5 PokéAuction matches.', '5 PokéAuction wins', 'pokeauction_wins', 5, 110, 'silver', 40),
  ('arena_warrior', 'Arena Warrior', 'Complete 10 Pokémon Arena 2D matches.', '10 Arena 2D matches', 'arena2d_matches', 10, 110, 'silver', 50),
  ('pokedex_explorer', 'Pokédex Explorer', 'Inspect 25 distinct Pokémon profiles in the Pokédex.', 'Inspect 25 Pokémon', 'pokedex_inspections', 25, 90, 'silver', 60),
  ('pokemon_scale_expert', 'Pokémon Scale Expert', 'Correctly identify 20 mystery Pokémon in Pokémon Scale.', '20 mystery Pokémon identified', 'scale_correct', 20, 120, 'silver', 70),
  ('ten_match_winner', 'Ten Match Winner', 'Achieve 10 valid match victories.', '10 total wins', 'wins', 10, 100, 'silver', 80),
  ('fifty_match_winner', 'Fifty Match Winner', 'Achieve 50 valid match victories.', '50 total wins', 'wins', 50, 180, 'gold', 90),
  ('hundred_match_winner', 'Hundred Match Winner', 'Achieve 100 valid match victories.', '100 total wins', 'wins', 100, 250, 'platinum', 100),
  ('legendary_collector', 'Legendary Collector', 'Unlock 3 Legendary or Mythical Pokémon in your collection.', 'Own 3 Legendary/Mythical Pokémon', 'legendary_owned', 3, 140, 'gold', 110),
  ('full_starter_family', 'Full Starter Family', 'Unlock every core evolution stage of your chosen Level 1 starter.', 'Unlock full starter evolution line', 'starter_family_complete', 1, 120, 'gold', 120),
  ('level_50_trainer', 'Level 50 Trainer', 'Reach Trainer Level 50.', 'Reach Level 50', 'level', 50, 150, 'gold', 130),
  ('level_100_master', 'Level 100 Master', 'Reach Trainer Level 100 and claim Arceus.', 'Reach Level 100', 'level', 100, 250, 'mythic', 140)
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 3. Trainer Progression & Immutable XP Ledger
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.trainer_progression (
  trainer_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  trainer_code TEXT NOT NULL UNIQUE,
  level INTEGER NOT NULL DEFAULT 1 CHECK (level BETWEEN 1 AND 100),
  total_xp BIGINT NOT NULL DEFAULT 0 CHECK (total_xp >= 0),
  starter_pokemon_id INTEGER REFERENCES public.pokemon(id),
  starter_selected_at TIMESTAMPTZ,
  wins INTEGER NOT NULL DEFAULT 0 CHECK (wins >= 0),
  losses INTEGER NOT NULL DEFAULT 0 CHECK (losses >= 0),
  draws INTEGER NOT NULL DEFAULT 0 CHECK (draws >= 0),
  matches_played INTEGER NOT NULL DEFAULT 0 CHECK (matches_played >= 0),
  online_matches INTEGER NOT NULL DEFAULT 0 CHECK (online_matches >= 0),
  pokedraft_matches INTEGER NOT NULL DEFAULT 0 CHECK (pokedraft_matches >= 0),
  pokeauction_wins INTEGER NOT NULL DEFAULT 0 CHECK (pokeauction_wins >= 0),
  arena2d_matches INTEGER NOT NULL DEFAULT 0 CHECK (arena2d_matches >= 0),
  pokedex_inspections_count INTEGER NOT NULL DEFAULT 0 CHECK (pokedex_inspections_count >= 0),
  scale_correct_total INTEGER NOT NULL DEFAULT 0 CHECK (scale_correct_total >= 0),
  guest_origin_id TEXT,
  last_match_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_trainer_progression_updated_at ON public.trainer_progression;
CREATE TRIGGER trg_trainer_progression_updated_at
  BEFORE UPDATE ON public.trainer_progression
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.trainer_xp_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trainer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN ('match', 'daily_mission', 'weekly_challenge', 'achievement', 'guest_migration')),
  source_mode TEXT,
  match_ref TEXT,
  idempotency_key TEXT NOT NULL,
  xp_amount INTEGER NOT NULL CHECK (xp_amount >= 0),
  level_before INTEGER NOT NULL CHECK (level_before BETWEEN 1 AND 100),
  level_after INTEGER NOT NULL CHECK (level_after BETWEEN 1 AND 100),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_flagged_suspicious BOOLEAN NOT NULL DEFAULT FALSE,
  flag_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (trainer_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_trainer_xp_ledger_trainer_created
  ON public.trainer_xp_ledger (trainer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_trainer_xp_ledger_match_ref
  ON public.trainer_xp_ledger (trainer_id, match_ref);

CREATE OR REPLACE FUNCTION public.prevent_xp_ledger_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION '[IMMUTABLE_LEDGER] trainer_xp_ledger entries are immutable and cannot be altered or deleted.';
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_xp_ledger_mutation ON public.trainer_xp_ledger;
CREATE TRIGGER trg_prevent_xp_ledger_mutation
  BEFORE UPDATE OR DELETE ON public.trainer_xp_ledger
  FOR EACH ROW EXECUTE FUNCTION public.prevent_xp_ledger_mutation();

-- -----------------------------------------------------------------------------
-- 4. Pokémon Collection & Milestone Rewards
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.trainer_pokemon_collection (
  trainer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  pokemon_id INTEGER NOT NULL REFERENCES public.pokemon(id) ON DELETE CASCADE,
  unlock_source TEXT NOT NULL CHECK (unlock_source IN ('starter', 'milestone', 'evolution', 'level_100', 'guest_migration')),
  is_starter BOOLEAN NOT NULL DEFAULT FALSE,
  milestone_level INTEGER,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  unlocked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (trainer_id, pokemon_id)
);

CREATE INDEX IF NOT EXISTS idx_trainer_collection_trainer
  ON public.trainer_pokemon_collection (trainer_id, unlocked_at DESC);

CREATE TABLE IF NOT EXISTS public.trainer_milestone_rewards (
  trainer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  milestone_level INTEGER NOT NULL CHECK (milestone_level IN (1,10,20,30,40,50,60,70,80,90,100)),
  tier_key TEXT NOT NULL,
  option_pokemon_ids INTEGER[] NOT NULL DEFAULT '{}'::integer[],
  selected_pokemon_id INTEGER REFERENCES public.pokemon(id),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'claimed')),
  unlocked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  claimed_at TIMESTAMPTZ,
  PRIMARY KEY (trainer_id, milestone_level)
);

-- -----------------------------------------------------------------------------
-- 5. Daily Missions, Weekly Challenges, Distinct Event Tracking & Achievements
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.trainer_daily_missions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trainer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  utc_day DATE NOT NULL,
  mission_key TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  metric TEXT NOT NULL,
  target INTEGER NOT NULL CHECK (target >= 1),
  progress INTEGER NOT NULL DEFAULT 0 CHECK (progress >= 0),
  xp_reward INTEGER NOT NULL CHECK (xp_reward BETWEEN 20 AND 50),
  is_completed BOOLEAN NOT NULL DEFAULT FALSE,
  completed_at TIMESTAMPTZ,
  claimed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (trainer_id, utc_day, mission_key)
);

CREATE TABLE IF NOT EXISTS public.trainer_weekly_challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trainer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  utc_week_start DATE NOT NULL,
  challenge_key TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  metric TEXT NOT NULL,
  target INTEGER NOT NULL CHECK (target >= 1),
  progress INTEGER NOT NULL DEFAULT 0 CHECK (progress >= 0),
  xp_reward INTEGER NOT NULL CHECK (xp_reward BETWEEN 100 AND 250),
  is_completed BOOLEAN NOT NULL DEFAULT FALSE,
  completed_at TIMESTAMPTZ,
  claimed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (trainer_id, utc_week_start, challenge_key)
);

CREATE TABLE IF NOT EXISTS public.trainer_mission_distinct_events (
  trainer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  scope_key TEXT NOT NULL,
  event_value TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (trainer_id, scope_key, event_value)
);

CREATE TABLE IF NOT EXISTS public.trainer_achievements (
  trainer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  achievement_id TEXT NOT NULL REFERENCES public.achievement_definitions(id) ON DELETE CASCADE,
  progress INTEGER NOT NULL DEFAULT 0 CHECK (progress >= 0),
  target INTEGER NOT NULL CHECK (target >= 1),
  xp_awarded INTEGER NOT NULL DEFAULT 0,
  unlocked_at TIMESTAMPTZ,
  PRIMARY KEY (trainer_id, achievement_id)
);

CREATE TABLE IF NOT EXISTS public.trainer_abuse_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trainer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  source_mode TEXT,
  match_ref TEXT,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.guest_progression_links (
  guest_id TEXT PRIMARY KEY,
  claimed_by_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  matches_transferred INTEGER NOT NULL DEFAULT 0,
  xp_transferred INTEGER NOT NULL DEFAULT 0,
  claimed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 6. Row Level Security (Read own data; zero direct write permissions)
-- -----------------------------------------------------------------------------
ALTER TABLE public.progression_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.achievement_definitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trainer_progression ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trainer_xp_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trainer_pokemon_collection ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trainer_milestone_rewards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trainer_daily_missions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trainer_weekly_challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trainer_mission_distinct_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trainer_achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trainer_abuse_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guest_progression_links ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "prog_config_public_read" ON public.progression_config;
CREATE POLICY "prog_config_public_read"
  ON public.progression_config FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "achievement_defs_public_read" ON public.achievement_definitions;
CREATE POLICY "achievement_defs_public_read"
  ON public.achievement_definitions FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "trainer_progression_own_select" ON public.trainer_progression;
CREATE POLICY "trainer_progression_own_select"
  ON public.trainer_progression FOR SELECT TO authenticated USING (trainer_id = auth.uid());

DROP POLICY IF EXISTS "trainer_xp_ledger_own_select" ON public.trainer_xp_ledger;
CREATE POLICY "trainer_xp_ledger_own_select"
  ON public.trainer_xp_ledger FOR SELECT TO authenticated USING (trainer_id = auth.uid());

DROP POLICY IF EXISTS "trainer_collection_own_select" ON public.trainer_pokemon_collection;
CREATE POLICY "trainer_collection_own_select"
  ON public.trainer_pokemon_collection FOR SELECT TO authenticated USING (trainer_id = auth.uid());

DROP POLICY IF EXISTS "trainer_milestones_own_select" ON public.trainer_milestone_rewards;
CREATE POLICY "trainer_milestones_own_select"
  ON public.trainer_milestone_rewards FOR SELECT TO authenticated USING (trainer_id = auth.uid());

DROP POLICY IF EXISTS "trainer_daily_own_select" ON public.trainer_daily_missions;
CREATE POLICY "trainer_daily_own_select"
  ON public.trainer_daily_missions FOR SELECT TO authenticated USING (trainer_id = auth.uid());

DROP POLICY IF EXISTS "trainer_weekly_own_select" ON public.trainer_weekly_challenges;
CREATE POLICY "trainer_weekly_own_select"
  ON public.trainer_weekly_challenges FOR SELECT TO authenticated USING (trainer_id = auth.uid());

DROP POLICY IF EXISTS "trainer_distinct_own_select" ON public.trainer_mission_distinct_events;
CREATE POLICY "trainer_distinct_own_select"
  ON public.trainer_mission_distinct_events FOR SELECT TO authenticated USING (trainer_id = auth.uid());

DROP POLICY IF EXISTS "trainer_achievements_own_select" ON public.trainer_achievements;
CREATE POLICY "trainer_achievements_own_select"
  ON public.trainer_achievements FOR SELECT TO authenticated USING (trainer_id = auth.uid());

DROP POLICY IF EXISTS "trainer_abuse_logs_none" ON public.trainer_abuse_logs;
CREATE POLICY "trainer_abuse_logs_none"
  ON public.trainer_abuse_logs FOR SELECT TO authenticated USING (false);

DROP POLICY IF EXISTS "guest_links_own_select" ON public.guest_progression_links;
CREATE POLICY "guest_links_own_select"
  ON public.guest_progression_links FOR SELECT TO authenticated USING (claimed_by_user_id = auth.uid());

GRANT SELECT ON
  public.progression_config,
  public.achievement_definitions
TO anon, authenticated;

GRANT SELECT ON
  public.trainer_progression,
  public.trainer_xp_ledger,
  public.trainer_pokemon_collection,
  public.trainer_milestone_rewards,
  public.trainer_daily_missions,
  public.trainer_weekly_challenges,
  public.trainer_achievements,
  public.guest_progression_links
TO authenticated;

-- -----------------------------------------------------------------------------
-- 7. Pure Level & Milestone Helpers (Mirroring src/progression/xpEngine.js)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._prog_xp_for_next_level(p_level INTEGER)
RETURNS INTEGER
LANGUAGE plpgsql
IMMUTABLE
AS $$
BEGIN
  IF p_level < 1 THEN RETURN 75; END IF;
  IF p_level >= 100 THEN RETURN 0; END IF;
  IF p_level <= 19 THEN RETURN 75 + (p_level - 1) * 10; END IF;
  IF p_level <= 49 THEN RETURN 290 + (p_level - 20) * 15; END IF;
  IF p_level <= 79 THEN RETURN 800 + (p_level - 50) * 28; END IF;
  RETURN 1720 + (p_level - 80) * 72;
END;
$$;

CREATE OR REPLACE FUNCTION public._prog_level_from_total_xp(p_total_xp BIGINT)
RETURNS INTEGER
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_rem BIGINT := GREATEST(0, COALESCE(p_total_xp, 0));
  v_lvl INTEGER := 1;
  v_need INTEGER;
BEGIN
  WHILE v_lvl < 100 LOOP
    v_need := public._prog_xp_for_next_level(v_lvl);
    IF v_rem < v_need THEN
      EXIT;
    END IF;
    v_rem := v_rem - v_need;
    v_lvl := v_lvl + 1;
  END LOOP;
  RETURN v_lvl;
END;
$$;

CREATE OR REPLACE FUNCTION public._prog_ensure_trainer_row(p_trainer_id UUID)
RETURNS public.trainer_progression
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.trainer_progression;
  v_code TEXT;
BEGIN
  SELECT * INTO v_row FROM public.trainer_progression WHERE trainer_id = p_trainer_id;
  IF v_row.trainer_id IS NOT NULL THEN
    RETURN v_row;
  END IF;

  v_code := 'TRN-' || UPPER(SUBSTRING(REPLACE(p_trainer_id::TEXT, '-', '') FROM 1 FOR 6));

  INSERT INTO public.trainer_progression (trainer_id, trainer_code, level, total_xp)
  VALUES (p_trainer_id, v_code, 1, 0)
  ON CONFLICT (trainer_id) DO NOTHING;

  SELECT * INTO v_row FROM public.trainer_progression WHERE trainer_id = p_trainer_id;
  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION public._prog_pick_milestone_choices(
  p_trainer_id UUID,
  p_milestone_level INTEGER
)
RETURNS INTEGER[]
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ids INTEGER[] := '{}'::integer[];
  v_fallback INTEGER[];
  v_fid INTEGER;
BEGIN
  IF p_milestone_level = 100 THEN
    RETURN ARRAY[493];
  END IF;

  SELECT ARRAY_AGG(sub.id)
  INTO v_ids
  FROM (
    SELECT p.id
    FROM public.pokemon p
    INNER JOIN public.pokemon_species s ON s.id = p.species_id
    WHERE NOT EXISTS (
      SELECT 1 FROM public.trainer_pokemon_collection c
      WHERE c.trainer_id = p_trainer_id AND c.pokemon_id = p.id
    )
    AND p.id <> 493
    AND (
      (p_milestone_level = 10 AND s.is_legendary = FALSE AND s.is_mythical = FALSE AND p.form_classification = 'default' AND p.base_stat_total BETWEEN 460 AND 550)
      OR (p_milestone_level IN (20, 30) AND s.is_legendary = TRUE AND s.is_mythical = FALSE AND p.form_classification = 'default')
      OR (p_milestone_level = 40 AND s.is_legendary = TRUE AND p.base_stat_total >= 580)
      OR (p_milestone_level = 50 AND (s.is_legendary = TRUE OR s.is_mythical = TRUE) AND p.base_stat_total >= 580)
      OR (p_milestone_level IN (60, 70) AND p.form_classification <> 'battle-only' AND (p.base_stat_total >= 570 OR p.form_classification = 'mega' OR s.is_legendary = TRUE))
      OR (p_milestone_level = 80 AND (s.is_mythical = TRUE OR p.form_classification = 'mega' OR p.base_stat_total >= 600))
      OR (p_milestone_level = 90 AND (s.is_legendary = TRUE OR s.is_mythical = TRUE OR p.base_stat_total >= 650))
    )
    ORDER BY md5(p_trainer_id::TEXT || ':' || p_milestone_level::TEXT || ':' || p.id::TEXT)
    LIMIT 3
  ) sub;

  v_ids := COALESCE(v_ids, '{}'::integer[]);

  v_fallback := CASE p_milestone_level
    WHEN 10 THEN ARRAY[133,59,130,65,94,143,212,248,282,448]
    WHEN 20 THEN ARRAY[144,145,146,243,244,245,377,378,379]
    WHEN 30 THEN ARRAY[144,145,146,243,244,245,380,381,485,488]
    WHEN 40 THEN ARRAY[249,250,380,381,483,484,486,641,642,645]
    WHEN 50 THEN ARRAY[150,151,251,382,383,384,385,386,491,492]
    WHEN 60 THEN ARRAY[149,248,373,376,445,635,706,784,887]
    WHEN 70 THEN ARRAY[793,794,796,798,800,987,1005,1006,10037]
    WHEN 80 THEN ARRAY[494,647,648,649,719,720,721,802,807,809]
    WHEN 90 THEN ARRAY[150,384,487,646,716,717,718,888,889,890]
    ELSE ARRAY[149,248,376]
  END;

  IF COALESCE(array_length(v_ids, 1), 0) < 3 THEN
    FOREACH v_fid IN ARRAY v_fallback LOOP
      IF NOT (v_fid = ANY(v_ids))
        AND EXISTS (SELECT 1 FROM public.pokemon WHERE id = v_fid)
        AND NOT EXISTS (
          SELECT 1 FROM public.trainer_pokemon_collection
          WHERE trainer_id = p_trainer_id AND pokemon_id = v_fid
        )
      THEN
        v_ids := array_append(v_ids, v_fid);
      END IF;
      EXIT WHEN COALESCE(array_length(v_ids, 1), 0) >= 3;
    END LOOP;
  END IF;

  IF COALESCE(array_length(v_ids, 1), 0) < 3 THEN
    SELECT COALESCE(array_cat(v_ids, ARRAY_AGG(extra.id)), v_ids)
    INTO v_ids
    FROM (
      SELECT p.id FROM public.pokemon p
      WHERE p.id <> 493
        AND NOT (p.id = ANY(v_ids))
        AND NOT EXISTS (
          SELECT 1 FROM public.trainer_pokemon_collection c
          WHERE c.trainer_id = p_trainer_id AND c.pokemon_id = p.id
        )
      ORDER BY p.base_stat_total DESC, p.id ASC
      LIMIT (3 - COALESCE(array_length(v_ids, 1), 0))
    ) extra;
  END IF;

  RETURN v_ids[1:3];
END;
$$;

CREATE OR REPLACE FUNCTION public._prog_sync_milestones_and_evolutions(p_trainer_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prog public.trainer_progression;
  v_ms INTEGER;
  v_tier TEXT;
  v_choices INTEGER[];
  v_evo RECORD;
BEGIN
  SELECT * INTO v_prog FROM public.trainer_progression WHERE trainer_id = p_trainer_id;
  IF v_prog.trainer_id IS NULL THEN RETURN; END IF;

  -- Unlock starter evolution stages & real catalogued forms matching trainer level
  IF v_prog.starter_pokemon_id IS NOT NULL THEN
    FOR v_evo IN
      SELECT * FROM (VALUES
        (1, 2, 16), (1, 3, 32), (1, 10033, 65),
        (4, 5, 16), (4, 6, 36), (4, 10034, 65), (4, 10035, 75),
        (7, 8, 16), (7, 9, 36), (7, 10036, 65),
        (25, 26, 24), (25, 10100, 55)
      ) AS t(starter_id, target_pid, req_lvl)
      WHERE t.starter_id = v_prog.starter_pokemon_id
        AND v_prog.level >= t.req_lvl
    LOOP
      IF EXISTS (SELECT 1 FROM public.pokemon WHERE id = v_evo.target_pid) THEN
        INSERT INTO public.trainer_pokemon_collection (
          trainer_id, pokemon_id, unlock_source, is_starter, milestone_level
        )
        VALUES (
          p_trainer_id, v_evo.target_pid, 'evolution', FALSE, v_evo.req_lvl
        )
        ON CONFLICT (trainer_id, pokemon_id) DO NOTHING;
      END IF;
    END LOOP;
  END IF;

  -- Generate milestone reward rows for every crossed level (10..100)
  FOREACH v_ms IN ARRAY ARRAY[10,20,30,40,50,60,70,80,90,100] LOOP
    EXIT WHEN v_prog.level < v_ms;
    IF NOT EXISTS (
      SELECT 1 FROM public.trainer_milestone_rewards
      WHERE trainer_id = p_trainer_id AND milestone_level = v_ms
    ) THEN
      IF v_ms = 100 THEN
        INSERT INTO public.trainer_milestone_rewards (
          trainer_id, milestone_level, tier_key, option_pokemon_ids, selected_pokemon_id, status, claimed_at
        )
        VALUES (
          p_trainer_id, 100, 'arceus_100', ARRAY[493], 493, 'claimed', NOW()
        )
        ON CONFLICT (trainer_id, milestone_level) DO NOTHING;

        IF EXISTS (SELECT 1 FROM public.pokemon WHERE id = 493) THEN
          INSERT INTO public.trainer_pokemon_collection (
            trainer_id, pokemon_id, unlock_source, is_starter, milestone_level
          )
          VALUES (p_trainer_id, 493, 'level_100', FALSE, 100)
          ON CONFLICT (trainer_id, pokemon_id) DO NOTHING;
        END IF;
      ELSE
        v_tier := CASE v_ms
          WHEN 10 THEN 'standard_partner'
          WHEN 20 THEN 'legendary'
          WHEN 30 THEN 'legendary'
          WHEN 40 THEN 'legendary'
          WHEN 50 THEN 'major_legendary_mythical'
          WHEN 60 THEN 'rare'
          WHEN 70 THEN 'rare'
          WHEN 80 THEN 'special'
          WHEN 90 THEN 'elite'
          ELSE 'standard_partner'
        END;
        v_choices := public._prog_pick_milestone_choices(p_trainer_id, v_ms);
        INSERT INTO public.trainer_milestone_rewards (
          trainer_id, milestone_level, tier_key, option_pokemon_ids, status
        )
        VALUES (
          p_trainer_id, v_ms, v_tier, v_choices, 'pending'
        )
        ON CONFLICT (trainer_id, milestone_level) DO NOTHING;
      END IF;
    END IF;
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public._prog_ensure_period_missions(p_trainer_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_utc_day DATE := (NOW() AT TIME ZONE 'UTC')::DATE;
  v_utc_week DATE := date_trunc('week', NOW() AT TIME ZONE 'UTC')::DATE;
  v_d RECORD;
  v_w RECORD;
BEGIN
  IF (SELECT COUNT(*) FROM public.trainer_daily_missions WHERE trainer_id = p_trainer_id AND utc_day = v_utc_day) < 3 THEN
    FOR v_d IN
      SELECT * FROM (VALUES
        ('daily_complete_battle_1', 'Battle Ready', 'Complete 1 battle in any eligible game mode.', 'matches_completed', 1, 25),
        ('daily_win_battles_2', 'Double Victory', 'Win 2 valid matches across any battle mode.', 'matches_won', 2, 45),
        ('daily_inspect_pokedex_5', 'Field Researcher', 'Inspect 5 distinct Pokémon in the Pokédex.', 'pokedex_distinct_inspected', 5, 30),
        ('daily_pokedraft_1', 'Draft Tactician', 'Complete 1 PokéDraft match.', 'pokedraft_completed', 1, 35),
        ('daily_pokeauction_1', 'High Roller', 'Complete 1 PokéAuction match.', 'pokeauction_completed', 1, 35),
        ('daily_arena2d_1', '2D Combatant', 'Play 1 Pokémon Arena 2D match.', 'arena2d_completed', 1, 35),
        ('daily_scale_identify_1', 'Mystery Sleuth', 'Correctly identify a mystery Pokémon in Pokémon Scale.', 'scale_mystery_identified', 1, 30),
        ('daily_type_variety_4', 'Type Specialist', 'Use 4 different Pokémon types in completed battles today.', 'battle_distinct_types', 4, 40)
      ) AS pool(mkey, title, descr, metric, target, xp)
      ORDER BY md5(p_trainer_id::TEXT || ':daily:' || v_utc_day::TEXT || ':' || pool.mkey)
      LIMIT 3
    LOOP
      INSERT INTO public.trainer_daily_missions (
        trainer_id, utc_day, mission_key, title, description, metric, target, xp_reward
      )
      VALUES (
        p_trainer_id, v_utc_day, v_d.mkey, v_d.title, v_d.descr, v_d.metric, v_d.target, v_d.xp
      )
      ON CONFLICT (trainer_id, utc_day, mission_key) DO NOTHING;
    END LOOP;
  END IF;

  IF (SELECT COUNT(*) FROM public.trainer_weekly_challenges WHERE trainer_id = p_trainer_id AND utc_week_start = v_utc_week) < 3 THEN
    FOR v_w IN
      SELECT * FROM (VALUES
        ('weekly_win_10', 'Weekly Conqueror', 'Win 10 valid battles across any eligible mode.', 'matches_won', 10, 220),
        ('weekly_pokedraft_5', 'Seasoned Drafter', 'Complete 5 PokéDraft matches.', 'pokedraft_completed', 5, 160),
        ('weekly_pokeauction_3', 'Auction Syndicate', 'Complete 3 PokéAuction matches.', 'pokeauction_completed', 3, 150),
        ('weekly_scale_identify_10', 'Master Detective', 'Identify 10 mystery Pokémon in Pokémon Scale.', 'scale_mystery_identified', 10, 180),
        ('weekly_multi_mode_3', 'All-Around Challenger', 'Complete matches in 3 different game modes this week.', 'distinct_modes_completed', 3, 140),
        ('weekly_win_diverse_types_5', 'Elemental Victory', 'Win a match using a squad covering at least 5 distinct Pokémon types.', 'win_with_type_diversity', 1, 130),
        ('weekly_online_matches_3', 'Worldwide Rivalry', 'Play 3 eligible online multiplayer matches against other trainers.', 'online_matches_completed', 3, 240)
      ) AS pool(ckey, title, descr, metric, target, xp)
      ORDER BY md5(p_trainer_id::TEXT || ':weekly:' || v_utc_week::TEXT || ':' || pool.ckey)
      LIMIT 3
    LOOP
      INSERT INTO public.trainer_weekly_challenges (
        trainer_id, utc_week_start, challenge_key, title, description, metric, target, xp_reward
      )
      VALUES (
        p_trainer_id, v_utc_week, v_w.ckey, v_w.title, v_w.descr, v_w.metric, v_w.target, v_w.xp
      )
      ON CONFLICT (trainer_id, utc_week_start, challenge_key) DO NOTHING;
    END LOOP;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public._prog_award_xp_internal(
  p_trainer_id UUID,
  p_event_type TEXT,
  p_source_mode TEXT,
  p_match_ref TEXT,
  p_idempotency_key TEXT,
  p_xp_amount INTEGER,
  p_metadata JSONB DEFAULT '{}'::jsonb,
  p_flagged BOOLEAN DEFAULT FALSE,
  p_flag_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prog public.trainer_progression;
  v_existing public.trainer_xp_ledger;
  v_new_total BIGINT;
  v_new_level INTEGER;
  v_xp INTEGER := GREATEST(0, COALESCE(p_xp_amount, 0));
BEGIN
  SELECT * INTO v_prog FROM public.trainer_progression WHERE trainer_id = p_trainer_id FOR UPDATE;
  IF v_prog.trainer_id IS NULL THEN
    v_prog := public._prog_ensure_trainer_row(p_trainer_id);
    SELECT * INTO v_prog FROM public.trainer_progression WHERE trainer_id = p_trainer_id FOR UPDATE;
  END IF;

  SELECT * INTO v_existing
  FROM public.trainer_xp_ledger
  WHERE trainer_id = p_trainer_id AND idempotency_key = p_idempotency_key;

  IF v_existing.id IS NOT NULL THEN
    RETURN jsonb_build_object(
      'duplicate', TRUE,
      'xp_awarded', 0,
      'level_before', v_prog.level,
      'level_after', v_prog.level,
      'total_xp', v_prog.total_xp
    );
  END IF;

  v_new_total := v_prog.total_xp + v_xp;
  v_new_level := public._prog_level_from_total_xp(v_new_total);

  INSERT INTO public.trainer_xp_ledger (
    trainer_id, event_type, source_mode, match_ref, idempotency_key,
    xp_amount, level_before, level_after, metadata, is_flagged_suspicious, flag_reason
  )
  VALUES (
    p_trainer_id, p_event_type, p_source_mode, p_match_ref, p_idempotency_key,
    v_xp, v_prog.level, v_new_level, COALESCE(p_metadata, '{}'::jsonb), COALESCE(p_flagged, FALSE), p_flag_reason
  );

  UPDATE public.trainer_progression
  SET total_xp = v_new_total, level = v_new_level
  WHERE trainer_id = p_trainer_id;

  IF v_new_level > v_prog.level THEN
    PERFORM public._prog_sync_milestones_and_evolutions(p_trainer_id);
  END IF;

  RETURN jsonb_build_object(
    'duplicate', FALSE,
    'xp_awarded', v_xp,
    'level_before', v_prog.level,
    'level_after', v_new_level,
    'total_xp', v_new_total
  );
END;
$$;

CREATE OR REPLACE FUNCTION public._prog_sync_achievements(p_trainer_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prog public.trainer_progression;
  v_def RECORD;
  v_val INTEGER;
  v_leg_owned INTEGER;
  v_starter_complete INTEGER := 0;
  v_unlocked_now JSONB := '[]'::jsonb;
  v_existing_unlocked TIMESTAMPTZ;
  v_award_res JSONB;
BEGIN
  SELECT * INTO v_prog FROM public.trainer_progression WHERE trainer_id = p_trainer_id;
  IF v_prog.trainer_id IS NULL THEN RETURN '[]'::jsonb; END IF;

  SELECT COUNT(*)::INTEGER INTO v_leg_owned
  FROM public.trainer_pokemon_collection c
  INNER JOIN public.pokemon p ON p.id = c.pokemon_id
  INNER JOIN public.pokemon_species s ON s.id = p.species_id
  WHERE c.trainer_id = p_trainer_id AND (s.is_legendary = TRUE OR s.is_mythical = TRUE);

  IF v_prog.starter_pokemon_id = 1 THEN
    v_starter_complete := CASE WHEN (
      SELECT COUNT(*) FROM public.trainer_pokemon_collection
      WHERE trainer_id = p_trainer_id AND pokemon_id IN (1, 2, 3)
    ) = 3 THEN 1 ELSE 0 END;
  ELSIF v_prog.starter_pokemon_id = 4 THEN
    v_starter_complete := CASE WHEN (
      SELECT COUNT(*) FROM public.trainer_pokemon_collection
      WHERE trainer_id = p_trainer_id AND pokemon_id IN (4, 5, 6)
    ) = 3 THEN 1 ELSE 0 END;
  ELSIF v_prog.starter_pokemon_id = 7 THEN
    v_starter_complete := CASE WHEN (
      SELECT COUNT(*) FROM public.trainer_pokemon_collection
      WHERE trainer_id = p_trainer_id AND pokemon_id IN (7, 8, 9)
    ) = 3 THEN 1 ELSE 0 END;
  ELSIF v_prog.starter_pokemon_id = 25 THEN
    v_starter_complete := CASE WHEN (
      SELECT COUNT(*) FROM public.trainer_pokemon_collection
      WHERE trainer_id = p_trainer_id AND pokemon_id IN (25, 26)
    ) = 2 THEN 1 ELSE 0 END;
  END IF;

  FOR v_def IN SELECT * FROM public.achievement_definitions ORDER BY sort_order ASC LOOP
    v_val := CASE v_def.metric
      WHEN 'wins' THEN v_prog.wins
      WHEN 'online_matches' THEN v_prog.online_matches
      WHEN 'pokedraft_matches' THEN v_prog.pokedraft_matches
      WHEN 'pokeauction_wins' THEN v_prog.pokeauction_wins
      WHEN 'arena2d_matches' THEN v_prog.arena2d_matches
      WHEN 'pokedex_inspections' THEN v_prog.pokedex_inspections_count
      WHEN 'scale_correct' THEN v_prog.scale_correct_total
      WHEN 'legendary_owned' THEN v_leg_owned
      WHEN 'starter_family_complete' THEN v_starter_complete
      WHEN 'level' THEN v_prog.level
      ELSE 0
    END;

    SELECT unlocked_at INTO v_existing_unlocked
    FROM public.trainer_achievements
    WHERE trainer_id = p_trainer_id AND achievement_id = v_def.id;

    IF v_val >= v_def.target AND v_existing_unlocked IS NULL THEN
      INSERT INTO public.trainer_achievements (
        trainer_id, achievement_id, progress, target, xp_awarded, unlocked_at
      )
      VALUES (
        p_trainer_id, v_def.id, v_def.target, v_def.target, v_def.xp_reward, NOW()
      )
      ON CONFLICT (trainer_id, achievement_id) DO UPDATE SET
        progress = GREATEST(public.trainer_achievements.progress, v_def.target),
        xp_awarded = CASE WHEN public.trainer_achievements.unlocked_at IS NULL THEN v_def.xp_reward ELSE public.trainer_achievements.xp_awarded END,
        unlocked_at = COALESCE(public.trainer_achievements.unlocked_at, NOW());

      v_award_res := public._prog_award_xp_internal(
        p_trainer_id,
        'achievement',
        'achievement',
        v_def.id,
        'ach:' || v_def.id,
        v_def.xp_reward,
        jsonb_build_object('achievement_name', v_def.name),
        FALSE,
        NULL
      );

      v_unlocked_now := v_unlocked_now || jsonb_build_array(jsonb_build_object(
        'id', v_def.id,
        'name', v_def.name,
        'xp_reward', v_def.xp_reward
      ));

      SELECT * INTO v_prog FROM public.trainer_progression WHERE trainer_id = p_trainer_id;
    ELSE
      INSERT INTO public.trainer_achievements (trainer_id, achievement_id, progress, target, xp_awarded, unlocked_at)
      VALUES (p_trainer_id, v_def.id, LEAST(v_def.target, v_val), v_def.target, 0, NULL)
      ON CONFLICT (trainer_id, achievement_id) DO UPDATE SET
        progress = LEAST(v_def.target, GREATEST(public.trainer_achievements.progress, v_val));
    END IF;
  END LOOP;

  RETURN v_unlocked_now;
END;
$$;

-- -----------------------------------------------------------------------------
-- 8. Public / Authenticated Progression RPCs
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.update_trainer_username(p_username TEXT)
RETURNS public.player_profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_clean TEXT := LOWER(TRIM(COALESCE(p_username, '')));
  v_profile public.player_profiles;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Authentication required to change username.';
  END IF;

  IF v_clean !~ '^[a-z0-9_]{3,24}$' THEN
    RAISE EXCEPTION '[INVALID_USERNAME] Username must be 3-24 characters using only letters, numbers, or underscores.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.player_profiles
    WHERE LOWER(username) = v_clean AND id <> v_uid
  ) THEN
    RAISE EXCEPTION '[USERNAME_TAKEN] Username "%" is already taken.', v_clean USING ERRCODE = '23505';
  END IF;

  UPDATE public.player_profiles
  SET username = v_clean, updated_at = NOW()
  WHERE id = v_uid
  RETURNING * INTO v_profile;

  IF v_profile.id IS NULL THEN
    RAISE EXCEPTION '[NOT_FOUND] Player profile not found.';
  END IF;

  RETURN v_profile;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_trainer_progression_bundle()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_utc_day DATE := (NOW() AT TIME ZONE 'UTC')::DATE;
  v_utc_week DATE := date_trunc('week', NOW() AT TIME ZONE 'UTC')::DATE;
  v_prog public.trainer_progression;
  v_profile public.player_profiles;
  v_collection JSONB;
  v_milestones JSONB;
  v_daily JSONB;
  v_weekly JSONB;
  v_achievements JSONB;
  v_ledger JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Authentication required.';
  END IF;

  v_prog := public._prog_ensure_trainer_row(v_uid);
  PERFORM public._prog_sync_milestones_and_evolutions(v_uid);
  PERFORM public._prog_ensure_period_missions(p_trainer_id => v_uid);
  PERFORM public._prog_sync_achievements(v_uid);

  SELECT * INTO v_prog FROM public.trainer_progression WHERE trainer_id = v_uid;
  SELECT * INTO v_profile FROM public.player_profiles WHERE id = v_uid;

  SELECT COALESCE(jsonb_agg(row_to_json(c) ORDER BY c.unlocked_at DESC), '[]'::jsonb)
  INTO v_collection
  FROM (
    SELECT
      tpc.pokemon_id,
      tpc.unlock_source,
      tpc.is_starter,
      tpc.milestone_level,
      tpc.unlocked_at,
      p.species_id,
      p.display_name,
      p.name,
      p.primary_type,
      p.secondary_type,
      p.base_stat_total,
      p.form_classification,
      p.official_artwork_url,
      p.front_default_sprite,
      s.is_legendary,
      s.is_mythical,
      s.generation_id
    FROM public.trainer_pokemon_collection tpc
    INNER JOIN public.pokemon p ON p.id = tpc.pokemon_id
    INNER JOIN public.pokemon_species s ON s.id = p.species_id
    WHERE tpc.trainer_id = v_uid
  ) c;

  SELECT COALESCE(jsonb_agg(row_to_json(m) ORDER BY m.milestone_level ASC), '[]'::jsonb)
  INTO v_milestones
  FROM (
    SELECT
      tmr.*,
      COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'id', p.id,
          'display_name', p.display_name,
          'primary_type', p.primary_type,
          'secondary_type', p.secondary_type,
          'base_stat_total', p.base_stat_total,
          'official_artwork_url', p.official_artwork_url,
          'is_legendary', s.is_legendary,
          'is_mythical', s.is_mythical
        ) ORDER BY array_position(tmr.option_pokemon_ids, p.id))
        FROM public.pokemon p
        INNER JOIN public.pokemon_species s ON s.id = p.species_id
        WHERE p.id = ANY(tmr.option_pokemon_ids)
      ), '[]'::jsonb) AS options_detail
    FROM public.trainer_milestone_rewards tmr
    WHERE tmr.trainer_id = v_uid
  ) m;

  SELECT COALESCE(jsonb_agg(row_to_json(d) ORDER BY d.created_at ASC), '[]'::jsonb)
  INTO v_daily
  FROM public.trainer_daily_missions d
  WHERE d.trainer_id = v_uid AND d.utc_day = v_utc_day;

  SELECT COALESCE(jsonb_agg(row_to_json(w) ORDER BY w.created_at ASC), '[]'::jsonb)
  INTO v_weekly
  FROM public.trainer_weekly_challenges w
  WHERE w.trainer_id = v_uid AND w.utc_week_start = v_utc_week;

  SELECT COALESCE(jsonb_agg(row_to_json(a) ORDER BY a.sort_order ASC), '[]'::jsonb)
  INTO v_achievements
  FROM (
    SELECT
      ad.id,
      ad.name,
      ad.description,
      ad.condition_label,
      ad.metric,
      ad.target,
      ad.xp_reward,
      ad.tier,
      ad.sort_order,
      COALESCE(ta.progress, 0) AS progress,
      COALESCE(ta.xp_awarded, 0) AS xp_awarded,
      ta.unlocked_at,
      (ta.unlocked_at IS NOT NULL) AS is_unlocked
    FROM public.achievement_definitions ad
    LEFT JOIN public.trainer_achievements ta
      ON ta.achievement_id = ad.id AND ta.trainer_id = v_uid
  ) a;

  SELECT COALESCE(jsonb_agg(row_to_json(l) ORDER BY l.created_at DESC), '[]'::jsonb)
  INTO v_ledger
  FROM (
    SELECT * FROM public.trainer_xp_ledger
    WHERE trainer_id = v_uid
    ORDER BY created_at DESC
    LIMIT 30
  ) l;

  RETURN jsonb_build_object(
    'profile', row_to_json(v_profile),
    'progression', row_to_json(v_prog),
    'collection', v_collection,
    'milestones', v_milestones,
    'dailyMissions', v_daily,
    'weeklyChallenges', v_weekly,
    'achievements', v_achievements,
    'recentLedger', v_ledger,
    'serverUtcNow', NOW()
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.select_starter_pokemon(p_pokemon_id INTEGER)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_prog public.trainer_progression;
  v_poke public.pokemon;
  v_avatar_key TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Sign in required.';
  END IF;

  IF p_pokemon_id NOT IN (1, 4, 7, 25) THEN
    RAISE EXCEPTION '[INVALID_STARTER] Only Bulbasaur (#1), Charmander (#4), Squirtle (#7), or Pikachu (#25) may be chosen as Level 1 starter.';
  END IF;

  v_prog := public._prog_ensure_trainer_row(v_uid);
  SELECT * INTO v_prog FROM public.trainer_progression WHERE trainer_id = v_uid FOR UPDATE;

  IF v_prog.starter_pokemon_id IS NOT NULL THEN
    RAISE EXCEPTION '[STARTER_ALREADY_SELECTED] Starter Pokémon has already been permanently chosen.';
  END IF;

  SELECT * INTO v_poke FROM public.pokemon WHERE id = p_pokemon_id;
  IF v_poke.id IS NULL THEN
    RAISE EXCEPTION '[NOT_FOUND] Starter Pokémon not found in catalogue.';
  END IF;

  v_avatar_key := CASE p_pokemon_id
    WHEN 1 THEN 'bulbasaur'
    WHEN 4 THEN 'charmander'
    WHEN 7 THEN 'squirtle'
    ELSE 'pikachu'
  END;

  UPDATE public.trainer_progression
  SET starter_pokemon_id = p_pokemon_id, starter_selected_at = NOW()
  WHERE trainer_id = v_uid;

  INSERT INTO public.trainer_pokemon_collection (
    trainer_id, pokemon_id, unlock_source, is_starter, milestone_level
  )
  VALUES (v_uid, p_pokemon_id, 'starter', TRUE, 1)
  ON CONFLICT (trainer_id, pokemon_id) DO UPDATE SET is_starter = TRUE;

  INSERT INTO public.trainer_milestone_rewards (
    trainer_id, milestone_level, tier_key, option_pokemon_ids, selected_pokemon_id, status, claimed_at
  )
  VALUES (v_uid, 1, 'starter', ARRAY[4, 7, 1, 25], p_pokemon_id, 'claimed', NOW())
  ON CONFLICT (trainer_id, milestone_level) DO NOTHING;

  UPDATE public.player_profiles
  SET
    avatar_key = v_avatar_key,
    avatar_url = COALESCE(v_poke.official_artwork_url, avatar_url)
  WHERE id = v_uid;

  PERFORM public._prog_sync_milestones_and_evolutions(v_uid);
  PERFORM public._prog_sync_achievements(v_uid);

  RETURN public.get_trainer_progression_bundle();
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_milestone_reward(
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
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Sign in required.';
  END IF;

  SELECT * INTO v_prog FROM public.trainer_progression WHERE trainer_id = v_uid FOR UPDATE;
  IF v_prog.trainer_id IS NULL OR v_prog.level < p_milestone_level THEN
    RAISE EXCEPTION '[MILESTONE_LOCKED] Reach Trainer Level % before claiming this milestone.', p_milestone_level;
  END IF;

  PERFORM public._prog_sync_milestones_and_evolutions(v_uid);

  SELECT * INTO v_ms
  FROM public.trainer_milestone_rewards
  WHERE trainer_id = v_uid AND milestone_level = p_milestone_level
  FOR UPDATE;

  IF v_ms.trainer_id IS NULL THEN
    RAISE EXCEPTION '[NOT_FOUND] Milestone % not found.', p_milestone_level;
  END IF;

  IF v_ms.status = 'claimed' THEN
    RAISE EXCEPTION '[ALREADY_CLAIMED] Milestone % reward has already been claimed.', p_milestone_level;
  END IF;

  IF NOT (p_chosen_pokemon_id = ANY(v_ms.option_pokemon_ids)) THEN
    RAISE EXCEPTION '[INVALID_CHOICE] Chosen Pokémon is not one of the 3 unlocked milestone options.';
  END IF;

  INSERT INTO public.trainer_pokemon_collection (
    trainer_id, pokemon_id, unlock_source, is_starter, milestone_level
  )
  VALUES (v_uid, p_chosen_pokemon_id, 'milestone', FALSE, p_milestone_level)
  ON CONFLICT (trainer_id, pokemon_id) DO NOTHING;

  UPDATE public.trainer_milestone_rewards
  SET selected_pokemon_id = p_chosen_pokemon_id, status = 'claimed', claimed_at = NOW()
  WHERE trainer_id = v_uid AND milestone_level = p_milestone_level;

  PERFORM public._prog_sync_achievements(v_uid);

  RETURN public.get_trainer_progression_bundle();
END;
$$;

CREATE OR REPLACE FUNCTION public.equip_collection_avatar(p_pokemon_id INTEGER)
RETURNS public.player_profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_poke public.pokemon;
  v_profile public.player_profiles;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Authentication required.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.trainer_pokemon_collection
    WHERE trainer_id = v_uid AND pokemon_id = p_pokemon_id
  ) THEN
    RAISE EXCEPTION '[NOT_OWNED] Unlock this Pokémon in your collection before equipping it as your avatar.';
  END IF;

  SELECT * INTO v_poke FROM public.pokemon WHERE id = p_pokemon_id;
  IF v_poke.id IS NULL THEN
    RAISE EXCEPTION '[NOT_FOUND] Pokémon not found.';
  END IF;

  UPDATE public.player_profiles
  SET
    avatar_key = v_poke.name,
    avatar_url = COALESCE(v_poke.official_artwork_url, v_poke.front_default_sprite, avatar_url),
    updated_at = NOW()
  WHERE id = v_uid
  RETURNING * INTO v_profile;

  RETURN v_profile;
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_daily_mission_reward(p_mission_key TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_utc_day DATE := (NOW() AT TIME ZONE 'UTC')::DATE;
  v_mission public.trainer_daily_missions;
  v_award JSONB;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION '[AUTH_REQUIRED] Sign in required.'; END IF;

  SELECT * INTO v_mission
  FROM public.trainer_daily_missions
  WHERE trainer_id = v_uid AND utc_day = v_utc_day AND mission_key = p_mission_key
  FOR UPDATE;

  IF v_mission.id IS NULL THEN
    RAISE EXCEPTION '[NOT_FOUND] Daily mission not found for today.';
  END IF;
  IF NOT v_mission.is_completed THEN
    RAISE EXCEPTION '[INCOMPLETE] Complete the mission objective before claiming.';
  END IF;
  IF v_mission.claimed_at IS NOT NULL THEN
    RETURN jsonb_build_object('duplicate', TRUE, 'bundle', public.get_trainer_progression_bundle());
  END IF;

  UPDATE public.trainer_daily_missions SET claimed_at = NOW() WHERE id = v_mission.id;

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

  PERFORM public._prog_sync_achievements(v_uid);

  RETURN jsonb_build_object('xp_award', v_award, 'bundle', public.get_trainer_progression_bundle());
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_weekly_challenge_reward(p_challenge_key TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_utc_week DATE := date_trunc('week', NOW() AT TIME ZONE 'UTC')::DATE;
  v_ch public.trainer_weekly_challenges;
  v_award JSONB;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION '[AUTH_REQUIRED] Sign in required.'; END IF;

  SELECT * INTO v_ch
  FROM public.trainer_weekly_challenges
  WHERE trainer_id = v_uid AND utc_week_start = v_utc_week AND challenge_key = p_challenge_key
  FOR UPDATE;

  IF v_ch.id IS NULL THEN
    RAISE EXCEPTION '[NOT_FOUND] Weekly challenge not found.';
  END IF;
  IF NOT v_ch.is_completed THEN
    RAISE EXCEPTION '[INCOMPLETE] Complete the weekly challenge before claiming.';
  END IF;
  IF v_ch.claimed_at IS NOT NULL THEN
    RETURN jsonb_build_object('duplicate', TRUE, 'bundle', public.get_trainer_progression_bundle());
  END IF;

  UPDATE public.trainer_weekly_challenges SET claimed_at = NOW() WHERE id = v_ch.id;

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

  PERFORM public._prog_sync_achievements(v_uid);

  RETURN jsonb_build_object('xp_award', v_award, 'bundle', public.get_trainer_progression_bundle());
END;
$$;

CREATE OR REPLACE FUNCTION public.record_pokedex_inspection_event(p_pokemon_id INTEGER)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_utc_day DATE := (NOW() AT TIME ZONE 'UTC')::DATE;
  v_inserted_rows INTEGER := 0;
  v_inserted BOOLEAN := FALSE;
  v_daily_count INTEGER := 0;
  v_total_distinct INTEGER := 0;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION '[AUTH_REQUIRED] Sign in required.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.pokemon WHERE id = p_pokemon_id) THEN
    RETURN jsonb_build_object('recorded', FALSE);
  END IF;

  PERFORM public._prog_ensure_trainer_row(v_uid);
  PERFORM public._prog_ensure_period_missions(v_uid);

  INSERT INTO public.trainer_mission_distinct_events (trainer_id, scope_key, event_value)
  VALUES (v_uid, 'pokedex_day:' || v_utc_day::TEXT, p_pokemon_id::TEXT)
  ON CONFLICT DO NOTHING;

  GET DIAGNOSTICS v_inserted_rows = ROW_COUNT;
  v_inserted := v_inserted_rows > 0;

  INSERT INTO public.trainer_mission_distinct_events (trainer_id, scope_key, event_value)
  VALUES (v_uid, 'pokedex_all', p_pokemon_id::TEXT)
  ON CONFLICT DO NOTHING;

  SELECT COUNT(*)::INTEGER INTO v_daily_count
  FROM public.trainer_mission_distinct_events
  WHERE trainer_id = v_uid AND scope_key = 'pokedex_day:' || v_utc_day::TEXT;

  SELECT COUNT(*)::INTEGER INTO v_total_distinct
  FROM public.trainer_mission_distinct_events
  WHERE trainer_id = v_uid AND scope_key = 'pokedex_all';

  UPDATE public.trainer_progression
  SET pokedex_inspections_count = v_total_distinct
  WHERE trainer_id = v_uid;

  UPDATE public.trainer_daily_missions
  SET
    progress = LEAST(target, v_daily_count),
    is_completed = (v_daily_count >= target),
    completed_at = CASE WHEN v_daily_count >= target AND completed_at IS NULL THEN NOW() ELSE completed_at END
  WHERE trainer_id = v_uid AND utc_day = v_utc_day AND metric = 'pokedex_distinct_inspected';

  PERFORM public._prog_sync_achievements(v_uid);

  RETURN jsonb_build_object('recorded', v_inserted, 'dailyCount', v_daily_count, 'totalDistinct', v_total_distinct);
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_progression_match_event(
  p_mode TEXT,
  p_match_id TEXT,
  p_room_id UUID DEFAULT NULL,
  p_is_online BOOLEAN DEFAULT FALSE,
  p_is_cpu BOOLEAN DEFAULT FALSE,
  p_is_one_device BOOLEAN DEFAULT FALSE,
  p_did_win BOOLEAN DEFAULT FALSE,
  p_is_draw BOOLEAN DEFAULT FALSE,
  p_is_abandoned BOOLEAN DEFAULT FALSE,
  p_scale_correct_count INTEGER DEFAULT 0,
  p_opponent_id TEXT DEFAULT NULL,
  p_types_used TEXT[] DEFAULT '{}'::text[]
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_mode TEXT := LOWER(TRIM(COALESCE(p_mode, '')));
  v_match_ref TEXT := TRIM(COALESCE(p_match_id, ''));
  v_idemp TEXT;
  v_utc_day DATE := (NOW() AT TIME ZONE 'UTC')::DATE;
  v_utc_week DATE := date_trunc('week', NOW() AT TIME ZONE 'UTC')::DATE;
  v_prog public.trainer_progression;
  v_did_win BOOLEAN := COALESCE(p_did_win, FALSE);
  v_is_draw BOOLEAN := COALESCE(p_is_draw, FALSE);
  v_is_online BOOLEAN := COALESCE(p_is_online, FALSE);
  v_is_cpu BOOLEAN := COALESCE(p_is_cpu, FALSE);
  v_scale_correct INTEGER := GREATEST(0, COALESCE(p_scale_correct_count, 0));
  v_opp_key TEXT := NULLIF(TRIM(COALESCE(p_opponent_id, '')), '');

  v_base_xp INTEGER := 0;
  v_bonus_xp INTEGER := 0;
  v_mult DOUBLE PRECISION := 1.0;
  v_final_xp INTEGER := 0;
  v_note TEXT := NULL;
  v_flagged BOOLEAN := FALSE;
  v_flag_reason TEXT := NULL;

  v_cpu_today INTEGER := 0;
  v_1dev_today INTEGER := 0;
  v_same_opp_today INTEGER := 0;
  v_type TEXT;
  v_daily_type_count INTEGER := 0;
  v_weekly_mode_count INTEGER := 0;
  v_unique_match_types INTEGER := 0;

  v_bm RECORD;
  v_as RECORD;
  v_a2 RECORD;
  v_sm RECORD;
  v_sp RECORD;
  v_award JSONB;
  v_ach JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Authentication required.';
  END IF;

  IF v_mode NOT IN ('pokedraft', 'pokeauction', 'classic_battle', 'arena_2d', 'pokemon_scale') THEN
    RAISE EXCEPTION '[INVALID_MODE] Unsupported progression game mode "%".', v_mode;
  END IF;

  IF v_match_ref = '' THEN
    RAISE EXCEPTION '[INVALID_MATCH] Match ID is required.';
  END IF;

  IF COALESCE(p_is_abandoned, FALSE) THEN
    INSERT INTO public.trainer_abuse_logs (trainer_id, reason, source_mode, match_ref, details)
    VALUES (v_uid, 'abandoned_match_rejected', v_mode, v_match_ref, '{}'::jsonb);
    RETURN jsonb_build_object('awarded', FALSE, 'reason', 'abandoned_match', 'xp_awarded', 0);
  END IF;

  v_prog := public._prog_ensure_trainer_row(v_uid);
  SELECT * INTO v_prog FROM public.trainer_progression WHERE trainer_id = v_uid FOR UPDATE;
  PERFORM public._prog_ensure_period_missions(v_uid);

  v_idemp := 'match:' || v_mode || ':' || v_match_ref;
  IF EXISTS (
    SELECT 1 FROM public.trainer_xp_ledger
    WHERE trainer_id = v_uid AND idempotency_key = v_idemp
  ) THEN
    RETURN jsonb_build_object('duplicate', TRUE, 'awarded', FALSE, 'xp_awarded', 0, 'bundle', public.get_trainer_progression_bundle());
  END IF;

  -- Server-side verification for online matches backed by room tables
  IF v_is_online AND p_room_id IS NOT NULL THEN
    IF v_mode IN ('pokedraft', 'classic_battle') THEN
      SELECT * INTO v_bm FROM public.battle_matches
      WHERE room_id = p_room_id AND (status = 'completed' OR phase = 'completed')
      ORDER BY created_at DESC LIMIT 1;

      IF v_bm.id IS NOT NULL THEN
        IF v_uid <> v_bm.team_a_player_id AND v_uid <> v_bm.team_b_player_id THEN
          RAISE EXCEPTION '[FORBIDDEN] Caller did not participate in battle match.';
        END IF;
        v_did_win := (v_bm.winner_player_id = v_uid);
        v_is_draw := (v_bm.winner_player_id IS NULL AND NOT COALESCE(v_bm.team_b_is_cpu, FALSE));
        v_opp_key := CASE WHEN v_bm.team_a_player_id = v_uid THEN v_bm.team_b_player_id::TEXT ELSE v_bm.team_a_player_id::TEXT END;
        v_is_cpu := COALESCE(v_bm.team_b_is_cpu, FALSE);
        v_is_online := NOT v_is_cpu;
      ELSIF NOT public.is_active_room_member(p_room_id, v_uid) THEN
        RAISE EXCEPTION '[FORBIDDEN] Caller is not a verified member of room.';
      END IF;
    ELSIF v_mode = 'pokeauction' THEN
      SELECT * INTO v_as FROM public.auction_sessions WHERE room_id = p_room_id;
      IF v_as.id IS NULL OR v_as.status <> 'completed' THEN
        RAISE EXCEPTION '[MATCH_NOT_COMPLETED] PokéAuction session is not completed.';
      END IF;
      IF NOT public.is_active_room_member(p_room_id, v_uid) THEN
        RAISE EXCEPTION '[FORBIDDEN] Caller is not an auction participant.';
      END IF;
      v_did_win := (v_as.winner_player_id = v_uid);
      v_is_draw := (v_as.winner_player_id IS NULL AND NOT COALESCE(v_as.winner_is_cpu, FALSE));
    ELSIF v_mode = 'arena_2d' THEN
      SELECT * INTO v_a2 FROM public.arena_2d_sessions WHERE room_id = p_room_id;
      IF v_a2.id IS NULL OR v_a2.status <> 'completed' THEN
        RAISE EXCEPTION '[MATCH_NOT_COMPLETED] Arena 2D match is not completed.';
      END IF;
      IF v_uid <> v_a2.host_id AND v_uid <> v_a2.guest_id THEN
        RAISE EXCEPTION '[FORBIDDEN] Caller is not an Arena 2D participant.';
      END IF;
      v_did_win := (v_a2.winner_player_id = v_uid);
      v_opp_key := CASE WHEN v_a2.host_id = v_uid THEN v_a2.guest_id::TEXT ELSE v_a2.host_id::TEXT END;
    ELSIF v_mode = 'pokemon_scale' THEN
      SELECT * INTO v_sm FROM public.scale_matches WHERE room_id = p_room_id;
      SELECT * INTO v_sp FROM public.scale_room_players WHERE room_id = p_room_id AND player_id = v_uid;
      IF v_sm.id IS NULL OR v_sm.status <> 'completed' OR v_sp.id IS NULL THEN
        RAISE EXCEPTION '[MATCH_NOT_COMPLETED] Pokémon Scale online match is not completed.';
      END IF;
      v_scale_correct := COALESCE(v_sp.correct_count, 0);
      v_did_win := v_scale_correct > 0;
    END IF;
  END IF;

  -- Rapid submission check (rate-limit / suspicious burst logging)
  IF v_prog.last_match_at IS NOT NULL AND (NOW() - v_prog.last_match_at) < interval '10 seconds' THEN
    v_flagged := TRUE;
    v_flag_reason := 'rapid_match_submission';
    INSERT INTO public.trainer_abuse_logs (trainer_id, reason, source_mode, match_ref, details)
    VALUES (v_uid, 'rapid_match_submission', v_mode, v_match_ref, jsonb_build_object('delta_sec', EXTRACT(EPOCH FROM (NOW() - v_prog.last_match_at))));
  END IF;

  -- Base & Victory XP from configuration defaults
  v_base_xp := CASE v_mode
    WHEN 'pokedraft' THEN 25
    WHEN 'pokeauction' THEN 25
    WHEN 'classic_battle' THEN 20
    WHEN 'arena_2d' THEN 30
    WHEN 'pokemon_scale' THEN 10
    ELSE 0
  END;

  IF v_mode = 'pokemon_scale' THEN
    v_bonus_xp := CASE WHEN v_scale_correct > 0 THEN 10 ELSE 0 END;
  ELSIF v_did_win AND NOT v_is_draw THEN
    v_bonus_xp := 10;
  END IF;

  -- Daily anti-abuse counters
  SELECT COUNT(*)::INTEGER INTO v_cpu_today
  FROM public.trainer_xp_ledger
  WHERE trainer_id = v_uid AND event_type = 'match'
    AND (metadata->>'is_cpu')::BOOLEAN IS TRUE
    AND (created_at AT TIME ZONE 'UTC')::DATE = v_utc_day;

  SELECT COUNT(*)::INTEGER INTO v_1dev_today
  FROM public.trainer_xp_ledger
  WHERE trainer_id = v_uid AND event_type = 'match'
    AND (metadata->>'is_one_device')::BOOLEAN IS TRUE
    AND (created_at AT TIME ZONE 'UTC')::DATE = v_utc_day;

  IF v_opp_key IS NOT NULL THEN
    SELECT COUNT(*)::INTEGER INTO v_same_opp_today
    FROM public.trainer_xp_ledger
    WHERE trainer_id = v_uid AND event_type = 'match'
      AND (metadata->>'opponent_id') = v_opp_key
      AND (created_at AT TIME ZONE 'UTC')::DATE = v_utc_day;
  END IF;

  IF COALESCE(p_is_one_device, FALSE) AND NOT v_is_online THEN
    IF v_1dev_today >= 5 THEN
      v_mult := 0; v_note := 'Daily One-Device XP cap reached.';
    ELSE
      v_mult := 0.6; v_note := 'One-Device multiplayer awards capped XP.';
    END IF;
  ELSIF v_is_cpu AND NOT v_is_online THEN
    IF v_cpu_today >= 10 THEN
      v_mult := 0; v_note := 'Daily CPU match XP cap reached.';
    END IF;
  ELSIF v_is_online AND v_opp_key IS NOT NULL THEN
    IF v_same_opp_today >= 10 THEN
      v_mult := 0; v_note := 'Daily same-opponent XP cap reached.';
    ELSIF v_same_opp_today >= 5 THEN
      v_mult := 0.5; v_note := 'Repeated same-opponent diminishing returns (50% XP).';
    END IF;
  END IF;

  IF v_mult > 0 THEN
    v_final_xp := GREATEST(1, ROUND((v_base_xp + v_bonus_xp) * v_mult)::INTEGER);
  ELSE
    v_final_xp := 0;
  END IF;

  v_award := public._prog_award_xp_internal(
    v_uid,
    'match',
    v_mode,
    v_match_ref,
    v_idemp,
    v_final_xp,
    jsonb_build_object(
      'is_cpu', v_is_cpu,
      'is_online', v_is_online,
      'is_one_device', COALESCE(p_is_one_device, FALSE),
      'did_win', v_did_win,
      'is_draw', v_is_draw,
      'opponent_id', v_opp_key,
      'scale_correct', v_scale_correct,
      'multiplier', v_mult,
      'note', v_note
    ),
    v_flagged,
    v_flag_reason
  );

  -- Update Trainer Statistics
  UPDATE public.trainer_progression
  SET
    matches_played = matches_played + 1,
    wins = wins + CASE WHEN v_did_win AND NOT v_is_draw THEN 1 ELSE 0 END,
    losses = losses + CASE WHEN NOT v_did_win AND NOT v_is_draw AND v_mode <> 'pokemon_scale' THEN 1 ELSE 0 END,
    draws = draws + CASE WHEN v_is_draw THEN 1 ELSE 0 END,
    online_matches = online_matches + CASE WHEN v_is_online THEN 1 ELSE 0 END,
    pokedraft_matches = pokedraft_matches + CASE WHEN v_mode = 'pokedraft' THEN 1 ELSE 0 END,
    pokeauction_wins = pokeauction_wins + CASE WHEN v_mode = 'pokeauction' AND v_did_win THEN 1 ELSE 0 END,
    arena2d_matches = arena2d_matches + CASE WHEN v_mode = 'arena_2d' THEN 1 ELSE 0 END,
    scale_correct_total = scale_correct_total + v_scale_correct,
    last_match_at = NOW()
  WHERE trainer_id = v_uid;

  -- Track Distinct Types Used Today & Distinct Modes This Week
  FOREACH v_type IN ARRAY COALESCE(p_types_used, '{}'::text[]) LOOP
    IF NULLIF(LOWER(TRIM(v_type)), '') IS NOT NULL THEN
      INSERT INTO public.trainer_mission_distinct_events (trainer_id, scope_key, event_value)
      VALUES (v_uid, 'types_day:' || v_utc_day::TEXT, LOWER(TRIM(v_type)))
      ON CONFLICT DO NOTHING;
    END IF;
  END LOOP;

  INSERT INTO public.trainer_mission_distinct_events (trainer_id, scope_key, event_value)
  VALUES (v_uid, 'modes_week:' || v_utc_week::TEXT, v_mode)
  ON CONFLICT DO NOTHING;

  SELECT COUNT(*)::INTEGER INTO v_daily_type_count
  FROM public.trainer_mission_distinct_events
  WHERE trainer_id = v_uid AND scope_key = 'types_day:' || v_utc_day::TEXT;

  SELECT COUNT(*)::INTEGER INTO v_weekly_mode_count
  FROM public.trainer_mission_distinct_events
  WHERE trainer_id = v_uid AND scope_key = 'modes_week:' || v_utc_week::TEXT;

  SELECT COUNT(DISTINCT LOWER(TRIM(t)))::INTEGER INTO v_unique_match_types
  FROM unnest(COALESCE(p_types_used, '{}'::text[])) AS t
  WHERE NULLIF(LOWER(TRIM(t)), '') IS NOT NULL;

  -- Advance Daily Missions
  UPDATE public.trainer_daily_missions
  SET
    progress = LEAST(target, CASE metric
      WHEN 'matches_completed' THEN progress + 1
      WHEN 'matches_won' THEN progress + CASE WHEN v_did_win AND NOT v_is_draw THEN 1 ELSE 0 END
      WHEN 'pokedraft_completed' THEN progress + CASE WHEN v_mode = 'pokedraft' THEN 1 ELSE 0 END
      WHEN 'pokeauction_completed' THEN progress + CASE WHEN v_mode = 'pokeauction' THEN 1 ELSE 0 END
      WHEN 'arena2d_completed' THEN progress + CASE WHEN v_mode = 'arena_2d' THEN 1 ELSE 0 END
      WHEN 'scale_mystery_identified' THEN progress + CASE WHEN v_mode = 'pokemon_scale' AND v_scale_correct > 0 THEN v_scale_correct ELSE 0 END
      WHEN 'battle_distinct_types' THEN v_daily_type_count
      ELSE progress
    END),
    is_completed = (CASE metric
      WHEN 'battle_distinct_types' THEN v_daily_type_count >= target
      ELSE LEAST(target, CASE metric
        WHEN 'matches_completed' THEN progress + 1
        WHEN 'matches_won' THEN progress + CASE WHEN v_did_win AND NOT v_is_draw THEN 1 ELSE 0 END
        WHEN 'pokedraft_completed' THEN progress + CASE WHEN v_mode = 'pokedraft' THEN 1 ELSE 0 END
        WHEN 'pokeauction_completed' THEN progress + CASE WHEN v_mode = 'pokeauction' THEN 1 ELSE 0 END
        WHEN 'arena2d_completed' THEN progress + CASE WHEN v_mode = 'arena_2d' THEN 1 ELSE 0 END
        WHEN 'scale_mystery_identified' THEN progress + CASE WHEN v_mode = 'pokemon_scale' AND v_scale_correct > 0 THEN v_scale_correct ELSE 0 END
        ELSE progress
      END) >= target
    END),
    completed_at = CASE WHEN completed_at IS NULL AND (CASE metric WHEN 'battle_distinct_types' THEN v_daily_type_count >= target ELSE LEAST(target, CASE metric
      WHEN 'matches_completed' THEN progress + 1
      WHEN 'matches_won' THEN progress + CASE WHEN v_did_win AND NOT v_is_draw THEN 1 ELSE 0 END
      WHEN 'pokedraft_completed' THEN progress + CASE WHEN v_mode = 'pokedraft' THEN 1 ELSE 0 END
      WHEN 'pokeauction_completed' THEN progress + CASE WHEN v_mode = 'pokeauction' THEN 1 ELSE 0 END
      WHEN 'arena2d_completed' THEN progress + CASE WHEN v_mode = 'arena_2d' THEN 1 ELSE 0 END
      WHEN 'scale_mystery_identified' THEN progress + CASE WHEN v_mode = 'pokemon_scale' AND v_scale_correct > 0 THEN v_scale_correct ELSE 0 END
      ELSE progress
    END) >= target END) THEN NOW() ELSE completed_at END
  WHERE trainer_id = v_uid AND utc_day = v_utc_day AND metric <> 'pokedex_distinct_inspected';

  -- Advance Weekly Challenges
  UPDATE public.trainer_weekly_challenges
  SET
    progress = LEAST(target, CASE metric
      WHEN 'matches_won' THEN progress + CASE WHEN v_did_win AND NOT v_is_draw THEN 1 ELSE 0 END
      WHEN 'pokedraft_completed' THEN progress + CASE WHEN v_mode = 'pokedraft' THEN 1 ELSE 0 END
      WHEN 'pokeauction_completed' THEN progress + CASE WHEN v_mode = 'pokeauction' THEN 1 ELSE 0 END
      WHEN 'scale_mystery_identified' THEN progress + CASE WHEN v_mode = 'pokemon_scale' AND v_scale_correct > 0 THEN v_scale_correct ELSE 0 END
      WHEN 'distinct_modes_completed' THEN v_weekly_mode_count
      WHEN 'win_with_type_diversity' THEN progress + CASE WHEN v_did_win AND v_unique_match_types >= 5 THEN 1 ELSE 0 END
      WHEN 'online_matches_completed' THEN progress + CASE WHEN v_is_online THEN 1 ELSE 0 END
      ELSE progress
    END),
    is_completed = (CASE metric
      WHEN 'distinct_modes_completed' THEN v_weekly_mode_count >= target
      ELSE LEAST(target, CASE metric
        WHEN 'matches_won' THEN progress + CASE WHEN v_did_win AND NOT v_is_draw THEN 1 ELSE 0 END
        WHEN 'pokedraft_completed' THEN progress + CASE WHEN v_mode = 'pokedraft' THEN 1 ELSE 0 END
        WHEN 'pokeauction_completed' THEN progress + CASE WHEN v_mode = 'pokeauction' THEN 1 ELSE 0 END
        WHEN 'scale_mystery_identified' THEN progress + CASE WHEN v_mode = 'pokemon_scale' AND v_scale_correct > 0 THEN v_scale_correct ELSE 0 END
        WHEN 'win_with_type_diversity' THEN progress + CASE WHEN v_did_win AND v_unique_match_types >= 5 THEN 1 ELSE 0 END
        WHEN 'online_matches_completed' THEN progress + CASE WHEN v_is_online THEN 1 ELSE 0 END
        ELSE progress
      END) >= target
    END),
    completed_at = CASE WHEN completed_at IS NULL AND (CASE metric WHEN 'distinct_modes_completed' THEN v_weekly_mode_count >= target ELSE LEAST(target, CASE metric
      WHEN 'matches_won' THEN progress + CASE WHEN v_did_win AND NOT v_is_draw THEN 1 ELSE 0 END
      WHEN 'pokedraft_completed' THEN progress + CASE WHEN v_mode = 'pokedraft' THEN 1 ELSE 0 END
      WHEN 'pokeauction_completed' THEN progress + CASE WHEN v_mode = 'pokeauction' THEN 1 ELSE 0 END
      WHEN 'scale_mystery_identified' THEN progress + CASE WHEN v_mode = 'pokemon_scale' AND v_scale_correct > 0 THEN v_scale_correct ELSE 0 END
      WHEN 'win_with_type_diversity' THEN progress + CASE WHEN v_did_win AND v_unique_match_types >= 5 THEN 1 ELSE 0 END
      WHEN 'online_matches_completed' THEN progress + CASE WHEN v_is_online THEN 1 ELSE 0 END
      ELSE progress
    END) >= target END) THEN NOW() ELSE completed_at END
  WHERE trainer_id = v_uid AND utc_week_start = v_utc_week;

  v_ach := public._prog_sync_achievements(v_uid);

  RETURN jsonb_build_object(
    'awarded', (v_final_xp > 0),
    'xp_awarded', v_final_xp,
    'anti_abuse_note', v_note,
    'xp_award', v_award,
    'achievements_unlocked', v_ach,
    'bundle', public.get_trainer_progression_bundle()
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.link_guest_progression_to_account(
  p_guest_id TEXT,
  p_guest_payload JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_clean_gid TEXT := TRIM(COALESCE(p_guest_id, ''));
  v_existing public.guest_progression_links;
  v_prog public.trainer_progression;
  v_starter_id INTEGER := NULLIF((p_guest_payload->>'starterPokemonId')::INTEGER, 0);
  v_guest_xp INTEGER := GREATEST(0, LEAST(5000, COALESCE((p_guest_payload->>'totalXp')::INTEGER, 0)));
  v_guest_wins INTEGER := GREATEST(0, LEAST(100, COALESCE((p_guest_payload->>'wins')::INTEGER, 0)));
  v_guest_losses INTEGER := GREATEST(0, LEAST(100, COALESCE((p_guest_payload->>'losses')::INTEGER, 0)));
  v_guest_draws INTEGER := GREATEST(0, LEAST(50, COALESCE((p_guest_payload->>'draws')::INTEGER, 0)));
  v_guest_matches INTEGER := GREATEST(0, LEAST(150, COALESCE((p_guest_payload->>'matchesPlayed')::INTEGER, 0)));
  v_pid INTEGER;
  v_award JSONB := '{}'::jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Sign in before linking guest progression.';
  END IF;

  IF v_clean_gid !~ '^guest_[a-zA-Z0-9_-]{8,80}$' THEN
    RAISE EXCEPTION '[INVALID_GUEST_ID] Invalid guest identity format.';
  END IF;

  SELECT * INTO v_existing FROM public.guest_progression_links WHERE guest_id = v_clean_gid FOR UPDATE;
  IF v_existing.guest_id IS NOT NULL THEN
    IF v_existing.claimed_by_user_id <> v_uid THEN
      RAISE EXCEPTION '[ALREADY_CLAIMED] That guest session was already linked to another trainer account.';
    END IF;
    RETURN jsonb_build_object('already_linked', TRUE, 'bundle', public.get_trainer_progression_bundle());
  END IF;

  v_prog := public._prog_ensure_trainer_row(v_uid);
  SELECT * INTO v_prog FROM public.trainer_progression WHERE trainer_id = v_uid FOR UPDATE;

  IF v_prog.starter_pokemon_id IS NULL AND v_starter_id IN (1, 4, 7, 25) THEN
    UPDATE public.trainer_progression
    SET starter_pokemon_id = v_starter_id, starter_selected_at = COALESCE(starter_selected_at, NOW()), guest_origin_id = v_clean_gid
    WHERE trainer_id = v_uid;

    INSERT INTO public.trainer_pokemon_collection (trainer_id, pokemon_id, unlock_source, is_starter, milestone_level)
    VALUES (v_uid, v_starter_id, 'starter', TRUE, 1)
    ON CONFLICT (trainer_id, pokemon_id) DO NOTHING;

    INSERT INTO public.trainer_milestone_rewards (trainer_id, milestone_level, tier_key, option_pokemon_ids, selected_pokemon_id, status, claimed_at)
    VALUES (v_uid, 1, 'starter', ARRAY[4,7,1,25], v_starter_id, 'claimed', NOW())
    ON CONFLICT (trainer_id, milestone_level) DO NOTHING;
  ELSE
    UPDATE public.trainer_progression
    SET guest_origin_id = COALESCE(guest_origin_id, v_clean_gid)
    WHERE trainer_id = v_uid;
  END IF;

  IF jsonb_typeof(p_guest_payload->'ownedPokemonIds') = 'array' THEN
    FOR v_pid IN
      SELECT DISTINCT (x)::INTEGER
      FROM jsonb_array_elements_text(p_guest_payload->'ownedPokemonIds') x
      LIMIT 40
    LOOP
      IF v_pid <> 493 AND EXISTS (SELECT 1 FROM public.pokemon WHERE id = v_pid) THEN
        INSERT INTO public.trainer_pokemon_collection (trainer_id, pokemon_id, unlock_source, is_starter)
        VALUES (v_uid, v_pid, 'guest_migration', FALSE)
        ON CONFLICT (trainer_id, pokemon_id) DO NOTHING;
      END IF;
    END LOOP;
  END IF;

  UPDATE public.trainer_progression
  SET
    matches_played = matches_played + v_guest_matches,
    wins = wins + v_guest_wins,
    losses = losses + v_guest_losses,
    draws = draws + v_guest_draws
  WHERE trainer_id = v_uid;

  IF v_guest_xp > 0 THEN
    v_award := public._prog_award_xp_internal(
      v_uid,
      'guest_migration',
      'guest_transfer',
      v_clean_gid,
      'guest_link:' || v_clean_gid,
      v_guest_xp,
      jsonb_build_object('guest_matches', v_guest_matches),
      FALSE,
      NULL
    );
  END IF;

  INSERT INTO public.guest_progression_links (guest_id, claimed_by_user_id, matches_transferred, xp_transferred)
  VALUES (v_clean_gid, v_uid, v_guest_matches, v_guest_xp);

  PERFORM public._prog_sync_milestones_and_evolutions(v_uid);
  PERFORM public._prog_sync_achievements(v_uid);

  RETURN jsonb_build_object('linked', TRUE, 'xp_award', v_award, 'bundle', public.get_trainer_progression_bundle());
END;
$$;

-- -----------------------------------------------------------------------------
-- 9. Execute Permissions
-- -----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION
  public.update_trainer_username(TEXT),
  public.get_trainer_progression_bundle(),
  public.select_starter_pokemon(INTEGER),
  public.claim_milestone_reward(INTEGER, INTEGER),
  public.equip_collection_avatar(INTEGER),
  public.claim_daily_mission_reward(TEXT),
  public.claim_weekly_challenge_reward(TEXT),
  public.record_pokedex_inspection_event(INTEGER),
  public.submit_progression_match_event(TEXT, TEXT, UUID, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, TEXT, TEXT[]),
  public.link_guest_progression_to_account(TEXT, JSONB)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.update_trainer_username(TEXT),
  public.get_trainer_progression_bundle(),
  public.select_starter_pokemon(INTEGER),
  public.claim_milestone_reward(INTEGER, INTEGER),
  public.equip_collection_avatar(INTEGER),
  public.claim_daily_mission_reward(TEXT),
  public.claim_weekly_challenge_reward(TEXT),
  public.record_pokedex_inspection_event(INTEGER),
  public.submit_progression_match_event(TEXT, TEXT, UUID, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, TEXT, TEXT[]),
  public.link_guest_progression_to_account(TEXT, JSONB)
TO authenticated;
