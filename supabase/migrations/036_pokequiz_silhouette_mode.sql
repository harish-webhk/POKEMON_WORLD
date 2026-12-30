-- =============================================================================
-- Pokémon Legends — Migration 036:
-- PokéQuiz Silhouette Arcade ("Who's That Pokémon?" Solo Streak & 2-4P Live
-- Speed Rooms, Quizmaster Achievements & Leaderboard)
-- Incremental migration preserving Migrations 001–035 untouched.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Seed PokéQuiz Achievement Definitions (idempotent)
-- -----------------------------------------------------------------------------
INSERT INTO public.achievement_definitions
  (id, name, description, condition_label, metric, target, xp_reward, tier, sort_order)
VALUES
  ('quiz_rookie', 'Silhouette Spotter', 'Correctly identify 10 Pokémon silhouettes in PokéQuiz.', '10 correct silhouettes', 'pokequiz_correct', 10, 60, 'bronze', 210),
  ('silhouette_savant', 'Silhouette Savant', 'Achieve a 10-answer streak in PokéQuiz Arcade.', '10 silhouette streak', 'pokequiz_streak', 10, 140, 'gold', 220),
  ('quiz_champion', 'PokéQuiz Champion', 'Win an Online 2–4P PokéQuiz Speed Room.', 'Win a multiplayer PokéQuiz room', 'pokequiz_wins', 1, 180, 'platinum', 230)
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 2. PokéQuiz Solo & Party Results History
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pokequiz_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trainer_id UUID NOT NULL REFERENCES public.player_profiles(id) ON DELETE CASCADE,
  mode TEXT NOT NULL DEFAULT 'blitz' CHECK (mode IN ('blitz', 'endless', 'party')),
  seed TEXT NOT NULL,
  score INTEGER NOT NULL DEFAULT 0 CHECK (score >= 0),
  correct_count INTEGER NOT NULL DEFAULT 0 CHECK (correct_count >= 0),
  total_rounds INTEGER NOT NULL DEFAULT 10 CHECK (total_rounds >= 1),
  best_streak INTEGER NOT NULL DEFAULT 0 CHECK (best_streak >= 0),
  won_party BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pokequiz_results_trainer_score
  ON public.pokequiz_results (trainer_id, score DESC);

-- -----------------------------------------------------------------------------
-- 3. PokéQuiz Online 2-4P Live Speed Rooms
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pokequiz_rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invite_code TEXT NOT NULL UNIQUE,
  seed TEXT NOT NULL,
  host_id UUID NOT NULL REFERENCES public.player_profiles(id) ON DELETE CASCADE,
  round_count INTEGER NOT NULL DEFAULT 10 CHECK (round_count BETWEEN 5 AND 20),
  max_players SMALLINT NOT NULL DEFAULT 4 CHECK (max_players BETWEEN 2 AND 4),
  status TEXT NOT NULL DEFAULT 'waiting'
    CHECK (status IN ('waiting', 'active', 'completed', 'closed')),
  winner_id UUID REFERENCES public.player_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pokequiz_rooms_code
  ON public.pokequiz_rooms (UPPER(invite_code));

DROP TRIGGER IF EXISTS trg_pokequiz_rooms_updated_at ON public.pokequiz_rooms;
CREATE TRIGGER trg_pokequiz_rooms_updated_at
  BEFORE UPDATE ON public.pokequiz_rooms
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.pokequiz_room_players (
  room_id UUID NOT NULL REFERENCES public.pokequiz_rooms(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES public.player_profiles(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL DEFAULT 'Trainer',
  avatar_key TEXT NOT NULL DEFAULT 'pikachu',
  score INTEGER NOT NULL DEFAULT 0 CHECK (score >= 0),
  correct_count INTEGER NOT NULL DEFAULT 0 CHECK (correct_count >= 0),
  best_streak INTEGER NOT NULL DEFAULT 0 CHECK (best_streak >= 0),
  current_round INTEGER NOT NULL DEFAULT 0 CHECK (current_round >= 0),
  finished BOOLEAN NOT NULL DEFAULT FALSE,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (room_id, player_id)
);

DROP TRIGGER IF EXISTS trg_pokequiz_room_players_updated_at ON public.pokequiz_room_players;
CREATE TRIGGER trg_pokequiz_room_players_updated_at
  BEFORE UPDATE ON public.pokequiz_room_players
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 4. Row Level Security
-- -----------------------------------------------------------------------------
ALTER TABLE public.pokequiz_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pokequiz_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pokequiz_room_players ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "pokequiz_results_own_select" ON public.pokequiz_results;
CREATE POLICY "pokequiz_results_own_select"
  ON public.pokequiz_results FOR SELECT TO authenticated
  USING (trainer_id = auth.uid());

DROP POLICY IF EXISTS "pokequiz_rooms_read" ON public.pokequiz_rooms;
CREATE POLICY "pokequiz_rooms_read"
  ON public.pokequiz_rooms FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "pokequiz_room_players_read" ON public.pokequiz_room_players;
CREATE POLICY "pokequiz_room_players_read"
  ON public.pokequiz_room_players FOR SELECT TO authenticated
  USING (true);

-- -----------------------------------------------------------------------------
-- 5. RPCs: Create / Join / Start / Submit Progress / Record Solo / Leaderboard
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_pokequiz_room(
  p_round_count INTEGER DEFAULT 10,
  p_max_players INTEGER DEFAULT 4
)
RETURNS public.pokequiz_rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_code TEXT;
  v_seed TEXT;
  v_room public.pokequiz_rooms;
  v_name TEXT := 'Trainer';
  v_avatar TEXT := 'pikachu';
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Sign in to host a PokéQuiz Party Room.';
  END IF;

  SELECT COALESCE(display_name, username, 'Trainer'), COALESCE(avatar_key, 'pikachu')
  INTO v_name, v_avatar
  FROM public.player_profiles WHERE id = v_uid;

  v_code := 'QUIZ-' || UPPER(SUBSTRING(encode(extensions.gen_random_bytes(4), 'hex'), 1, 6));
  v_seed := 'quiz-' || encode(extensions.gen_random_bytes(6), 'hex');

  INSERT INTO public.pokequiz_rooms (invite_code, seed, host_id, round_count, max_players, status)
  VALUES (
    v_code,
    v_seed,
    v_uid,
    GREATEST(5, LEAST(COALESCE(p_round_count, 10), 20)),
    GREATEST(2, LEAST(COALESCE(p_max_players, 4), 4)),
    'waiting'
  )
  RETURNING * INTO v_room;

  INSERT INTO public.pokequiz_room_players (room_id, player_id, display_name, avatar_key)
  VALUES (v_room.id, v_uid, v_name, v_avatar)
  ON CONFLICT (room_id, player_id) DO NOTHING;

  RETURN v_room;
END;
$$;

CREATE OR REPLACE FUNCTION public.join_pokequiz_room(p_invite_code TEXT)
RETURNS public.pokequiz_rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_clean TEXT := UPPER(TRIM(COALESCE(p_invite_code, '')));
  v_room public.pokequiz_rooms;
  v_count INTEGER := 0;
  v_name TEXT := 'Trainer';
  v_avatar TEXT := 'pikachu';
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Sign in to join a PokéQuiz Party Room.';
  END IF;

  SELECT * INTO v_room
  FROM public.pokequiz_rooms
  WHERE UPPER(invite_code) = v_clean
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[ROOM_NOT_FOUND] PokéQuiz room "%" not found.', v_clean;
  END IF;

  IF EXISTS (SELECT 1 FROM public.pokequiz_room_players WHERE room_id = v_room.id AND player_id = v_uid) THEN
    RETURN v_room;
  END IF;

  IF v_room.status <> 'waiting' THEN
    RAISE EXCEPTION '[ROOM_CLOSED] This PokéQuiz room has already started or ended.';
  END IF;

  SELECT COUNT(*) INTO v_count FROM public.pokequiz_room_players WHERE room_id = v_room.id;
  IF v_count >= v_room.max_players THEN
    RAISE EXCEPTION '[ROOM_FULL] This PokéQuiz room is full.';
  END IF;

  SELECT COALESCE(display_name, username, 'Trainer'), COALESCE(avatar_key, 'pikachu')
  INTO v_name, v_avatar
  FROM public.player_profiles WHERE id = v_uid;

  INSERT INTO public.pokequiz_room_players (room_id, player_id, display_name, avatar_key)
  VALUES (v_room.id, v_uid, v_name, v_avatar)
  ON CONFLICT (room_id, player_id) DO NOTHING;

  RETURN v_room;
END;
$$;

CREATE OR REPLACE FUNCTION public.start_pokequiz_room(p_room_id UUID)
RETURNS public.pokequiz_rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.pokequiz_rooms;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Sign in required.';
  END IF;

  SELECT * INTO v_room FROM public.pokequiz_rooms WHERE id = p_room_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION '[ROOM_NOT_FOUND] Room not found.';
  END IF;
  IF v_room.host_id <> v_uid THEN
    RAISE EXCEPTION '[FORBIDDEN] Only the room host can start the quiz.';
  END IF;

  UPDATE public.pokequiz_rooms
  SET status = 'active'
  WHERE id = v_room.id AND status = 'waiting'
  RETURNING * INTO v_room;

  RETURN v_room;
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_pokequiz_progress(
  p_room_id UUID,
  p_score INTEGER,
  p_correct_count INTEGER,
  p_best_streak INTEGER,
  p_current_round INTEGER,
  p_finished BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.pokequiz_rooms;
  v_unfinished INTEGER := 0;
  v_winner UUID := NULL;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Sign in required.';
  END IF;

  SELECT * INTO v_room FROM public.pokequiz_rooms WHERE id = p_room_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION '[ROOM_NOT_FOUND] Room not found.';
  END IF;

  UPDATE public.pokequiz_room_players
  SET score = GREATEST(score, COALESCE(p_score, 0)),
      correct_count = GREATEST(correct_count, COALESCE(p_correct_count, 0)),
      best_streak = GREATEST(best_streak, COALESCE(p_best_streak, 0)),
      current_round = GREATEST(current_round, COALESCE(p_current_round, 0)),
      finished = (finished OR COALESCE(p_finished, FALSE))
  WHERE room_id = p_room_id AND player_id = v_uid;

  SELECT COUNT(*) INTO v_unfinished
  FROM public.pokequiz_room_players
  WHERE room_id = p_room_id AND finished = FALSE;

  IF v_unfinished = 0 AND v_room.status <> 'completed' THEN
    SELECT player_id INTO v_winner
    FROM public.pokequiz_room_players
    WHERE room_id = p_room_id
    ORDER BY score DESC, correct_count DESC, best_streak DESC, joined_at ASC
    LIMIT 1;

    UPDATE public.pokequiz_rooms
    SET status = 'completed',
        winner_id = v_winner
    WHERE id = p_room_id;
  END IF;

  RETURN jsonb_build_object('ok', true, 'completed', (v_unfinished = 0), 'winner_id', v_winner);
END;
$$;

CREATE OR REPLACE FUNCTION public.record_pokequiz_result(
  p_mode TEXT,
  p_seed TEXT,
  p_score INTEGER,
  p_correct_count INTEGER,
  p_total_rounds INTEGER,
  p_best_streak INTEGER,
  p_won_party BOOLEAN DEFAULT FALSE
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Sign in required.';
  END IF;

  INSERT INTO public.pokequiz_results (
    trainer_id, mode, seed, score, correct_count, total_rounds, best_streak, won_party
  )
  VALUES (
    v_uid,
    CASE WHEN p_mode IN ('blitz', 'endless', 'party') THEN p_mode ELSE 'blitz' END,
    COALESCE(NULLIF(TRIM(p_seed), ''), 'solo'),
    GREATEST(0, COALESCE(p_score, 0)),
    GREATEST(0, COALESCE(p_correct_count, 0)),
    GREATEST(1, COALESCE(p_total_rounds, 10)),
    GREATEST(0, COALESCE(p_best_streak, 0)),
    COALESCE(p_won_party, FALSE)
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_pokequiz_leaderboard(p_limit INTEGER DEFAULT 10)
RETURNS TABLE (
  rank_pos BIGINT,
  trainer_id UUID,
  trainer_code TEXT,
  username TEXT,
  display_name TEXT,
  avatar_key TEXT,
  avatar_url TEXT,
  level INTEGER,
  best_score INTEGER,
  best_streak INTEGER,
  total_correct BIGINT,
  party_wins BIGINT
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
      COALESCE(MAX(r.score), 0)::integer AS best_score,
      COALESCE(MAX(r.best_streak), 0)::integer AS best_streak,
      COALESCE(SUM(r.correct_count), 0)::bigint AS total_correct,
      COALESCE(COUNT(*) FILTER (WHERE r.won_party), 0)::bigint AS party_wins
    FROM public.player_profiles pp
    JOIN public.pokequiz_results r ON r.trainer_id = pp.id
    LEFT JOIN public.trainer_progression tp ON tp.trainer_id = pp.id
    GROUP BY pp.id, tp.trainer_code, tp.level
  )
  SELECT
    ROW_NUMBER() OVER (ORDER BY s.best_score DESC, s.best_streak DESC, s.total_correct DESC) AS rank_pos,
    s.trainer_id,
    s.trainer_code,
    s.username,
    s.display_name,
    s.avatar_key,
    s.avatar_url,
    s.level,
    s.best_score,
    s.best_streak,
    s.total_correct,
    s.party_wins
  FROM stats s
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 10), 25));
$$;

REVOKE ALL ON FUNCTION public.create_pokequiz_room(INTEGER, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_pokequiz_room(INTEGER, INTEGER) TO authenticated;

REVOKE ALL ON FUNCTION public.join_pokequiz_room(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.join_pokequiz_room(TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.start_pokequiz_room(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.start_pokequiz_room(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.submit_pokequiz_progress(UUID, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_pokequiz_progress(UUID, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN) TO authenticated;

REVOKE ALL ON FUNCTION public.record_pokequiz_result(TEXT, TEXT, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_pokequiz_result(TEXT, TEXT, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN) TO authenticated;

REVOKE ALL ON FUNCTION public.get_pokequiz_leaderboard(INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_pokequiz_leaderboard(INTEGER) TO anon, authenticated;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.pokequiz_rooms;
EXCEPTION WHEN duplicate_object THEN NULL; WHEN undefined_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.pokequiz_room_players;
EXCEPTION WHEN duplicate_object THEN NULL; WHEN undefined_object THEN NULL;
END $$;
