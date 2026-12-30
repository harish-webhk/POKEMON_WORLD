-- =============================================================================
-- Pokémon Legends — Migration 035:
-- Gym Leader & Elite Four Gauntlet (Solo Roguelite + 1v1 Seed Race),
-- 8-Gym Badge Case, Gauntlet Champions Leaderboard & Achievements
-- Incremental migration preserving Migrations 001–034 untouched.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Seed Gauntlet Achievement Definitions (idempotent)
-- -----------------------------------------------------------------------------
INSERT INTO public.achievement_definitions
  (id, name, description, condition_label, metric, target, xp_reward, tier, sort_order)
VALUES
  ('gym_badge_collector', 'Badge Collector', 'Earn 4 Gym Badges in the Gym Leader Gauntlet.', 'Earn 4 Gym Badges', 'gym_badges', 4, 100, 'silver', 180),
  ('elite_four_challenger', 'Elite Four Challenger', 'Earn all 8 Gym Badges and reach the Elite Four.', 'Earn all 8 Gym Badges', 'gym_badges', 8, 180, 'gold', 190),
  ('league_champion', 'League Champion', 'Clear all 13 stages of the Gym Leader & Elite Four Gauntlet.', 'Defeat the League Champion', 'gauntlet_clears', 1, 300, 'mythic', 200)
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 2. Trainer Gym Badges Table (Permanent earned badges)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.trainer_gym_badges (
  trainer_id UUID NOT NULL REFERENCES public.player_profiles(id) ON DELETE CASCADE,
  badge_key TEXT NOT NULL CHECK (
    badge_key IN (
      'boulder_badge',
      'cascade_badge',
      'thunder_badge',
      'rainbow_badge',
      'soul_badge',
      'marsh_badge',
      'volcano_badge',
      'earth_badge',
      'champion_crown'
    )
  ),
  stage_index INTEGER NOT NULL CHECK (stage_index BETWEEN 1 AND 13),
  earned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (trainer_id, badge_key)
);

CREATE INDEX IF NOT EXISTS idx_trainer_gym_badges_trainer
  ON public.trainer_gym_badges (trainer_id, stage_index ASC);

-- -----------------------------------------------------------------------------
-- 3. Gauntlet Race Rooms (1v1 Seeded Online Race)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.gauntlet_race_rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invite_code TEXT NOT NULL UNIQUE,
  seed TEXT NOT NULL,
  host_id UUID NOT NULL REFERENCES public.player_profiles(id) ON DELETE CASCADE,
  guest_id UUID REFERENCES public.player_profiles(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'waiting'
    CHECK (status IN ('waiting', 'racing', 'completed', 'closed')),
  host_stage INTEGER NOT NULL DEFAULT 0 CHECK (host_stage BETWEEN 0 AND 13),
  guest_stage INTEGER NOT NULL DEFAULT 0 CHECK (guest_stage BETWEEN 0 AND 13),
  host_score INTEGER NOT NULL DEFAULT 0 CHECK (host_score >= 0),
  guest_score INTEGER NOT NULL DEFAULT 0 CHECK (guest_score >= 0),
  host_elapsed_seconds INTEGER NOT NULL DEFAULT 0 CHECK (host_elapsed_seconds >= 0),
  guest_elapsed_seconds INTEGER NOT NULL DEFAULT 0 CHECK (guest_elapsed_seconds >= 0),
  host_finished BOOLEAN NOT NULL DEFAULT FALSE,
  guest_finished BOOLEAN NOT NULL DEFAULT FALSE,
  host_failed BOOLEAN NOT NULL DEFAULT FALSE,
  guest_failed BOOLEAN NOT NULL DEFAULT FALSE,
  winner_id UUID REFERENCES public.player_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_gauntlet_race_rooms_code
  ON public.gauntlet_race_rooms (UPPER(invite_code));

DROP TRIGGER IF EXISTS trg_gauntlet_race_rooms_updated_at ON public.gauntlet_race_rooms;
CREATE TRIGGER trg_gauntlet_race_rooms_updated_at
  BEFORE UPDATE ON public.gauntlet_race_rooms
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 4. Gauntlet Runs Table (Solo & Race run history + scores)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.gauntlet_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trainer_id UUID NOT NULL REFERENCES public.player_profiles(id) ON DELETE CASCADE,
  seed TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'solo' CHECK (mode IN ('solo', 'race')),
  race_room_id UUID REFERENCES public.gauntlet_race_rooms(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'completed', 'failed', 'abandoned')),
  current_stage INTEGER NOT NULL DEFAULT 1 CHECK (current_stage BETWEEN 1 AND 13),
  stages_cleared INTEGER NOT NULL DEFAULT 0 CHECK (stages_cleared BETWEEN 0 AND 13),
  team_snapshot JSONB NOT NULL DEFAULT '[]'::jsonb,
  elapsed_seconds INTEGER NOT NULL DEFAULT 0 CHECK (elapsed_seconds >= 0),
  score INTEGER NOT NULL DEFAULT 0 CHECK (score >= 0),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_gauntlet_runs_trainer_score
  ON public.gauntlet_runs (trainer_id, stages_cleared DESC, score DESC);

DROP TRIGGER IF EXISTS trg_gauntlet_runs_updated_at ON public.gauntlet_runs;
CREATE TRIGGER trg_gauntlet_runs_updated_at
  BEFORE UPDATE ON public.gauntlet_runs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 5. Row Level Security
-- -----------------------------------------------------------------------------
ALTER TABLE public.trainer_gym_badges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gauntlet_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gauntlet_race_rooms ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "trainer_gym_badges_public_read" ON public.trainer_gym_badges;
CREATE POLICY "trainer_gym_badges_public_read"
  ON public.trainer_gym_badges FOR SELECT TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "gauntlet_runs_own_select" ON public.gauntlet_runs;
CREATE POLICY "gauntlet_runs_own_select"
  ON public.gauntlet_runs FOR SELECT TO authenticated
  USING (trainer_id = auth.uid());

DROP POLICY IF EXISTS "gauntlet_race_rooms_participant_select" ON public.gauntlet_race_rooms;
CREATE POLICY "gauntlet_race_rooms_participant_select"
  ON public.gauntlet_race_rooms FOR SELECT TO authenticated
  USING (host_id = auth.uid() OR guest_id = auth.uid() OR status = 'waiting');

-- -----------------------------------------------------------------------------
-- 6. RPCs: Create & Join 1v1 Seeded Gauntlet Race Room
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_gauntlet_race_room(p_seed TEXT DEFAULT NULL)
RETURNS public.gauntlet_race_rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_code TEXT;
  v_seed TEXT;
  v_room public.gauntlet_race_rooms;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Sign in to host an Online Gauntlet Race.';
  END IF;

  v_code := 'GYM-' || UPPER(SUBSTRING(encode(extensions.gen_random_bytes(4), 'hex'), 1, 6));
  v_seed := COALESCE(NULLIF(TRIM(p_seed), ''), 'seed-' || encode(extensions.gen_random_bytes(6), 'hex'));

  INSERT INTO public.gauntlet_race_rooms (invite_code, seed, host_id, status)
  VALUES (v_code, v_seed, v_uid, 'waiting')
  RETURNING * INTO v_room;

  RETURN v_room;
END;
$$;

CREATE OR REPLACE FUNCTION public.join_gauntlet_race_room(p_invite_code TEXT)
RETURNS public.gauntlet_race_rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_clean TEXT := UPPER(TRIM(COALESCE(p_invite_code, '')));
  v_room public.gauntlet_race_rooms;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Sign in to join an Online Gauntlet Race.';
  END IF;

  SELECT * INTO v_room
  FROM public.gauntlet_race_rooms
  WHERE UPPER(invite_code) = v_clean
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[ROOM_NOT_FOUND] Gauntlet Race room "%" not found.', v_clean;
  END IF;

  IF v_room.host_id = v_uid OR v_room.guest_id = v_uid THEN
    RETURN v_room;
  END IF;

  IF v_room.guest_id IS NOT NULL OR v_room.status <> 'waiting' THEN
    RAISE EXCEPTION '[ROOM_FULL] This Gauntlet Race room is already full or closed.';
  END IF;

  UPDATE public.gauntlet_race_rooms
  SET guest_id = v_uid,
      status = 'racing'
  WHERE id = v_room.id
  RETURNING * INTO v_room;

  RETURN v_room;
END;
$$;

-- -----------------------------------------------------------------------------
-- 7. RPC: Record Stage Clear / Badge Award / Race Sync (Idempotent)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_gauntlet_stage_clear(
  p_run_id UUID,
  p_seed TEXT,
  p_stage_index INTEGER,
  p_badge_key TEXT DEFAULT NULL,
  p_score INTEGER DEFAULT 0,
  p_elapsed_seconds INTEGER DEFAULT 0,
  p_is_champion BOOLEAN DEFAULT FALSE,
  p_team_snapshot JSONB DEFAULT '[]'::jsonb,
  p_race_room_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_run_id UUID := COALESCE(p_run_id, gen_random_uuid());
  v_stage INTEGER := GREATEST(1, LEAST(COALESCE(p_stage_index, 1), 13));
  v_score INTEGER := GREATEST(0, COALESCE(p_score, 0));
  v_elapsed INTEGER := GREATEST(0, COALESCE(p_elapsed_seconds, 0));
  v_race public.gauntlet_race_rooms;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Sign in to save Gauntlet progress.';
  END IF;

  INSERT INTO public.gauntlet_runs (
    id, trainer_id, seed, mode, race_room_id, status,
    current_stage, stages_cleared, team_snapshot, elapsed_seconds, score, completed_at
  )
  VALUES (
    v_run_id,
    v_uid,
    COALESCE(NULLIF(TRIM(p_seed), ''), 'solo'),
    CASE WHEN p_race_room_id IS NOT NULL THEN 'race' ELSE 'solo' END,
    p_race_room_id,
    CASE WHEN p_is_champion OR v_stage >= 13 THEN 'completed' ELSE 'active' END,
    LEAST(13, v_stage + 1),
    v_stage,
    COALESCE(p_team_snapshot, '[]'::jsonb),
    v_elapsed,
    v_score,
    CASE WHEN p_is_champion OR v_stage >= 13 THEN NOW() ELSE NULL END
  )
  ON CONFLICT (id) DO UPDATE
  SET stages_cleared = GREATEST(public.gauntlet_runs.stages_cleared, EXCLUDED.stages_cleared),
      current_stage = GREATEST(public.gauntlet_runs.current_stage, EXCLUDED.current_stage),
      score = GREATEST(public.gauntlet_runs.score, EXCLUDED.score),
      elapsed_seconds = GREATEST(public.gauntlet_runs.elapsed_seconds, EXCLUDED.elapsed_seconds),
      team_snapshot = EXCLUDED.team_snapshot,
      status = CASE
        WHEN EXCLUDED.status = 'completed' OR public.gauntlet_runs.status = 'completed' THEN 'completed'
        ELSE 'active'
      END,
      completed_at = COALESCE(public.gauntlet_runs.completed_at, EXCLUDED.completed_at)
  WHERE public.gauntlet_runs.trainer_id = v_uid;

  IF p_badge_key IS NOT NULL AND TRIM(p_badge_key) <> '' THEN
    INSERT INTO public.trainer_gym_badges (trainer_id, badge_key, stage_index)
    VALUES (v_uid, TRIM(p_badge_key), v_stage)
    ON CONFLICT (trainer_id, badge_key) DO NOTHING;
  END IF;

  IF p_is_champion OR v_stage >= 13 THEN
    INSERT INTO public.trainer_gym_badges (trainer_id, badge_key, stage_index)
    VALUES (v_uid, 'champion_crown', 13)
    ON CONFLICT (trainer_id, badge_key) DO NOTHING;
  END IF;

  -- Sync 1v1 Seed Race room if applicable
  IF p_race_room_id IS NOT NULL THEN
    SELECT * INTO v_race FROM public.gauntlet_race_rooms WHERE id = p_race_room_id FOR UPDATE;
    IF FOUND THEN
      IF v_race.host_id = v_uid THEN
        UPDATE public.gauntlet_race_rooms
        SET host_stage = GREATEST(host_stage, v_stage),
            host_score = GREATEST(host_score, v_score),
            host_elapsed_seconds = v_elapsed,
            host_finished = (p_is_champion OR v_stage >= 13)
        WHERE id = v_race.id
        RETURNING * INTO v_race;
      ELSIF v_race.guest_id = v_uid THEN
        UPDATE public.gauntlet_race_rooms
        SET guest_stage = GREATEST(guest_stage, v_stage),
            guest_score = GREATEST(guest_score, v_score),
            guest_elapsed_seconds = v_elapsed,
            guest_finished = (p_is_champion OR v_stage >= 13)
        WHERE id = v_race.id
        RETURNING * INTO v_race;
      END IF;

      -- Resolve race winner when either player clears Champion or both have finished/failed
      IF v_race.winner_id IS NULL AND (
        (v_race.host_finished AND v_race.guest_finished)
        OR (v_race.host_finished AND v_race.guest_failed)
        OR (v_race.guest_finished AND v_race.host_failed)
        OR (v_race.host_finished AND v_race.guest_id IS NOT NULL AND NOT v_race.guest_finished)
        OR (v_race.guest_finished AND NOT v_race.host_finished)
      ) THEN
        UPDATE public.gauntlet_race_rooms
        SET status = 'completed',
            winner_id = CASE
              WHEN v_race.host_finished AND NOT v_race.guest_finished THEN v_race.host_id
              WHEN v_race.guest_finished AND NOT v_race.host_finished THEN v_race.guest_id
              WHEN v_race.host_score >= v_race.guest_score THEN v_race.host_id
              ELSE v_race.guest_id
            END
        WHERE id = v_race.id;
      END IF;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'run_id', v_run_id,
    'stages_cleared', v_stage,
    'badge_awarded', p_badge_key,
    'is_champion', (p_is_champion OR v_stage >= 13)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.record_gauntlet_run_failed(
  p_run_id UUID,
  p_stage_index INTEGER DEFAULT 1,
  p_score INTEGER DEFAULT 0,
  p_elapsed_seconds INTEGER DEFAULT 0,
  p_race_room_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_race public.gauntlet_race_rooms;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Sign in required.';
  END IF;

  IF p_run_id IS NOT NULL THEN
    UPDATE public.gauntlet_runs
    SET status = 'failed',
        score = GREATEST(score, COALESCE(p_score, 0)),
        elapsed_seconds = GREATEST(elapsed_seconds, COALESCE(p_elapsed_seconds, 0)),
        completed_at = COALESCE(completed_at, NOW())
    WHERE id = p_run_id AND trainer_id = v_uid;
  END IF;

  IF p_race_room_id IS NOT NULL THEN
    SELECT * INTO v_race FROM public.gauntlet_race_rooms WHERE id = p_race_room_id FOR UPDATE;
    IF FOUND THEN
      IF v_race.host_id = v_uid THEN
        UPDATE public.gauntlet_race_rooms
        SET host_failed = TRUE,
            host_score = GREATEST(host_score, COALESCE(p_score, 0)),
            host_elapsed_seconds = COALESCE(p_elapsed_seconds, 0)
        WHERE id = v_race.id
        RETURNING * INTO v_race;
      ELSIF v_race.guest_id = v_uid THEN
        UPDATE public.gauntlet_race_rooms
        SET guest_failed = TRUE,
            guest_score = GREATEST(guest_score, COALESCE(p_score, 0)),
            guest_elapsed_seconds = COALESCE(p_elapsed_seconds, 0)
        WHERE id = v_race.id
        RETURNING * INTO v_race;
      END IF;

      IF v_race.winner_id IS NULL AND (v_race.host_failed OR v_race.host_finished) AND (v_race.guest_failed OR v_race.guest_finished) THEN
        UPDATE public.gauntlet_race_rooms
        SET status = 'completed',
            winner_id = CASE
              WHEN v_race.host_stage > v_race.guest_stage THEN v_race.host_id
              WHEN v_race.guest_stage > v_race.host_stage THEN v_race.guest_id
              WHEN v_race.host_score >= v_race.guest_score THEN v_race.host_id
              ELSE v_race.guest_id
            END
        WHERE id = v_race.id;
      END IF;
    END IF;
  END IF;

  RETURN jsonb_build_object('failed', true, 'stage_index', p_stage_index);
END;
$$;

-- -----------------------------------------------------------------------------
-- 8. RPC: Fetch Trainer Gym Badges & Gauntlet Champions Leaderboard
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_trainer_gym_badges(p_trainer_id UUID DEFAULT NULL)
RETURNS TABLE (
  badge_key TEXT,
  stage_index INTEGER,
  earned_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT b.badge_key, b.stage_index, b.earned_at
  FROM public.trainer_gym_badges b
  WHERE b.trainer_id = COALESCE(p_trainer_id, auth.uid())
  ORDER BY b.stage_index ASC;
$$;

CREATE OR REPLACE FUNCTION public.get_gauntlet_leaderboard(p_limit INTEGER DEFAULT 10)
RETURNS TABLE (
  rank_pos BIGINT,
  trainer_id UUID,
  trainer_code TEXT,
  username TEXT,
  display_name TEXT,
  avatar_key TEXT,
  avatar_url TEXT,
  level INTEGER,
  badges_count BIGINT,
  best_stage INTEGER,
  best_score INTEGER,
  champion_clears BIGINT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH stats AS (
    SELECT
      pp.id AS trainer_id,
      COALESCE(tp.trainer_code, 'TRN-' || UPPER(SUBSTRING(pp.id::text, 1, 6))) AS trainer_code,
      pp.username,
      pp.display_name,
      pp.avatar_key,
      pp.avatar_url,
      COALESCE(tp.level, 1) AS level,
      COALESCE((
        SELECT COUNT(*) FROM public.trainer_gym_badges b
        WHERE b.trainer_id = pp.id AND b.badge_key <> 'champion_crown'
      ), 0) AS badges_count,
      COALESCE((
        SELECT MAX(r.stages_cleared) FROM public.gauntlet_runs r
        WHERE r.trainer_id = pp.id
      ), 0) AS best_stage,
      COALESCE((
        SELECT MAX(r.score) FROM public.gauntlet_runs r
        WHERE r.trainer_id = pp.id
      ), 0) AS best_score,
      COALESCE((
        SELECT COUNT(*) FROM public.gauntlet_runs r
        WHERE r.trainer_id = pp.id AND r.status = 'completed'
      ), 0) AS champion_clears
    FROM public.player_profiles pp
    LEFT JOIN public.trainer_progression tp ON tp.trainer_id = pp.id
  )
  SELECT
    ROW_NUMBER() OVER (
      ORDER BY s.champion_clears DESC, s.best_stage DESC, s.badges_count DESC, s.best_score DESC, s.level DESC
    ) AS rank_pos,
    s.trainer_id,
    s.trainer_code,
    s.username,
    s.display_name,
    s.avatar_key,
    s.avatar_url,
    s.level,
    s.badges_count,
    s.best_stage,
    s.best_score,
    s.champion_clears
  FROM stats s
  WHERE s.best_stage > 0 OR s.badges_count > 0
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 10), 25));
$$;

REVOKE ALL ON FUNCTION public.create_gauntlet_race_room(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_gauntlet_race_room(TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.join_gauntlet_race_room(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.join_gauntlet_race_room(TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.record_gauntlet_stage_clear(UUID, TEXT, INTEGER, TEXT, INTEGER, INTEGER, BOOLEAN, JSONB, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_gauntlet_stage_clear(UUID, TEXT, INTEGER, TEXT, INTEGER, INTEGER, BOOLEAN, JSONB, UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.record_gauntlet_run_failed(UUID, INTEGER, INTEGER, INTEGER, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_gauntlet_run_failed(UUID, INTEGER, INTEGER, INTEGER, UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.get_trainer_gym_badges(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_trainer_gym_badges(UUID) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.get_gauntlet_leaderboard(INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_gauntlet_leaderboard(INTEGER) TO anon, authenticated;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.gauntlet_race_rooms;
EXCEPTION WHEN duplicate_object THEN NULL; WHEN undefined_object THEN NULL;
END $$;
