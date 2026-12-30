-- ============================================================================
-- Migration 041: PokéGrid Battle Modes & Online 1v1 Multiplayer Rooms
-- Adds real-time synchronized online rooms for Normal Battle (1 round) and
-- Long Battle (3 rounds), plus server-validated match completion recording.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. PokéGrid Online Rooms
CREATE TABLE IF NOT EXISTS public.pokegrid_rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invite_code TEXT NOT NULL UNIQUE,
  host_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  mode_id TEXT NOT NULL CHECK (mode_id IN ('normal_battle', 'long_battle')),
  round_count INTEGER NOT NULL CHECK (round_count IN (1, 3)),
  puzzle_seed TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'in_progress', 'completed', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_pokegrid_rooms_code
  ON public.pokegrid_rooms (invite_code);

-- 2. PokéGrid Online Room Players
CREATE TABLE IF NOT EXISTS public.pokegrid_room_players (
  room_id UUID NOT NULL REFERENCES public.pokegrid_rooms(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL DEFAULT 'Trainer',
  avatar_key TEXT,
  is_host BOOLEAN NOT NULL DEFAULT false,
  current_round INTEGER NOT NULL DEFAULT 1 CHECK (current_round BETWEEN 1 AND 3),
  solved_count INTEGER NOT NULL DEFAULT 0 CHECK (solved_count BETWEEN 0 AND 27),
  incorrect_count INTEGER NOT NULL DEFAULT 0 CHECK (incorrect_count BETWEEN 0 AND 27),
  score INTEGER NOT NULL DEFAULT 0 CHECK (score >= 0),
  finished BOOLEAN NOT NULL DEFAULT false,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, user_id)
);

-- Enable Row Level Security
ALTER TABLE public.pokegrid_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pokegrid_room_players ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can read pokegrid rooms" ON public.pokegrid_rooms;
CREATE POLICY "Authenticated users can read pokegrid rooms"
  ON public.pokegrid_rooms
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Authenticated users can read pokegrid room players" ON public.pokegrid_room_players;
CREATE POLICY "Authenticated users can read pokegrid room players"
  ON public.pokegrid_room_players
  FOR SELECT
  TO authenticated
  USING (true);

-- Realtime publication (best-effort)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.pokegrid_rooms;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.pokegrid_room_players;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;

-- 3. RPC: Create Online PokéGrid Room
CREATE OR REPLACE FUNCTION public.create_pokegrid_room(
  p_mode_id TEXT DEFAULT 'normal_battle'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_mode TEXT := CASE WHEN p_mode_id = 'long_battle' THEN 'long_battle' ELSE 'normal_battle' END;
  v_rounds INTEGER := CASE WHEN v_mode = 'long_battle' THEN 3 ELSE 1 END;
  v_code TEXT;
  v_seed TEXT;
  v_room public.pokegrid_rooms%ROWTYPE;
  v_name TEXT := 'Trainer';
  v_avatar TEXT := NULL;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sign in to create an Online PokéGrid room.';
  END IF;

  SELECT COALESCE(NULLIF(display_name, ''), NULLIF(username, ''), 'Trainer'), avatar_key
  INTO v_name, v_avatar
  FROM public.profiles
  WHERE id = v_uid;

  v_code := 'GRID-' || upper(substr(md5(gen_random_uuid()::text), 1, 4));
  v_seed := 'pg-online-' || substr(md5(gen_random_uuid()::text), 1, 10);

  INSERT INTO public.pokegrid_rooms (invite_code, host_id, mode_id, round_count, puzzle_seed, status)
  VALUES (v_code, v_uid, v_mode, v_rounds, v_seed, 'waiting')
  RETURNING * INTO v_room;

  INSERT INTO public.pokegrid_room_players (room_id, user_id, display_name, avatar_key, is_host)
  VALUES (v_room.id, v_uid, COALESCE(v_name, 'Trainer'), v_avatar, true);

  RETURN to_jsonb(v_room);
END;
$$;

REVOKE ALL ON FUNCTION public.create_pokegrid_room(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_pokegrid_room(TEXT) TO authenticated;

-- 4. RPC: Join Online PokéGrid Room by Invite Code
CREATE OR REPLACE FUNCTION public.join_pokegrid_room(
  p_invite_code TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.pokegrid_rooms%ROWTYPE;
  v_count INTEGER := 0;
  v_name TEXT := 'Trainer';
  v_avatar TEXT := NULL;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sign in to join an Online PokéGrid room.';
  END IF;

  SELECT * INTO v_room
  FROM public.pokegrid_rooms
  WHERE invite_code = upper(trim(p_invite_code))
    AND status IN ('waiting', 'in_progress')
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Room not found or already closed.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.pokegrid_room_players
    WHERE room_id = v_room.id AND user_id = v_uid
  ) THEN
    RETURN to_jsonb(v_room);
  END IF;

  SELECT COUNT(*) INTO v_count
  FROM public.pokegrid_room_players
  WHERE room_id = v_room.id;

  IF v_count >= 2 OR v_room.status <> 'waiting' THEN
    RAISE EXCEPTION 'This PokéGrid room is already full or in progress.';
  END IF;

  SELECT COALESCE(NULLIF(display_name, ''), NULLIF(username, ''), 'Trainer'), avatar_key
  INTO v_name, v_avatar
  FROM public.profiles
  WHERE id = v_uid;

  INSERT INTO public.pokegrid_room_players (room_id, user_id, display_name, avatar_key, is_host)
  VALUES (v_room.id, v_uid, COALESCE(v_name, 'Trainer'), v_avatar, false);

  RETURN to_jsonb(v_room);
END;
$$;

REVOKE ALL ON FUNCTION public.join_pokegrid_room(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.join_pokegrid_room(TEXT) TO authenticated;

-- 5. RPC: Start Online PokéGrid Room (Host only, requires 2 players)
CREATE OR REPLACE FUNCTION public.start_pokegrid_room(
  p_room_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.pokegrid_rooms%ROWTYPE;
  v_count INTEGER := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_room
  FROM public.pokegrid_rooms
  WHERE id = p_room_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Room not found.';
  END IF;
  IF v_room.host_id <> v_uid THEN
    RAISE EXCEPTION 'Only the room host can start the match.';
  END IF;

  SELECT COUNT(*) INTO v_count
  FROM public.pokegrid_room_players
  WHERE room_id = p_room_id;

  IF v_count < 2 THEN
    RAISE EXCEPTION 'Waiting for an opponent to join before starting.';
  END IF;

  UPDATE public.pokegrid_rooms
  SET status = 'in_progress', started_at = now()
  WHERE id = p_room_id
  RETURNING * INTO v_room;

  RETURN to_jsonb(v_room);
END;
$$;

REVOKE ALL ON FUNCTION public.start_pokegrid_room(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.start_pokegrid_room(UUID) TO authenticated;

-- 6. RPC: Sync Live Player Progress & Finish Match (Server-Clamped Bounds)
CREATE OR REPLACE FUNCTION public.submit_pokegrid_room_progress(
  p_room_id UUID,
  p_current_round INTEGER,
  p_solved_count INTEGER,
  p_incorrect_count INTEGER,
  p_score INTEGER,
  p_finished BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.pokegrid_rooms%ROWTYPE;
  v_max_cells INTEGER;
  v_clamped_solved INTEGER;
  v_clamped_incorrect INTEGER;
  v_clamped_score INTEGER;
  v_all_done BOOLEAN := false;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_room
  FROM public.pokegrid_rooms
  WHERE id = p_room_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Room not found.';
  END IF;

  v_max_cells := v_room.round_count * 9;
  v_clamped_solved := GREATEST(0, LEAST(v_max_cells, COALESCE(p_solved_count, 0)));
  v_clamped_incorrect := GREATEST(0, LEAST(v_max_cells, COALESCE(p_incorrect_count, 0)));
  v_clamped_score := GREATEST(0, LEAST(v_clamped_solved * 150, COALESCE(p_score, 0)));

  UPDATE public.pokegrid_room_players
  SET
    current_round = GREATEST(1, LEAST(v_room.round_count, COALESCE(p_current_round, 1))),
    solved_count = v_clamped_solved,
    incorrect_count = v_clamped_incorrect,
    score = v_clamped_score,
    finished = COALESCE(p_finished, false),
    updated_at = now()
  WHERE room_id = p_room_id AND user_id = v_uid;

  SELECT bool_and(finished) INTO v_all_done
  FROM public.pokegrid_room_players
  WHERE room_id = p_room_id;

  IF v_all_done THEN
    UPDATE public.pokegrid_rooms
    SET status = 'completed', completed_at = now()
    WHERE id = p_room_id
    RETURNING * INTO v_room;
  END IF;

  RETURN to_jsonb(v_room);
END;
$$;

REVOKE ALL ON FUNCTION public.submit_pokegrid_room_progress(UUID, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_pokegrid_room_progress(UUID, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN) TO authenticated;

-- 7. RPC: Cancel Waiting Room Safely
CREATE OR REPLACE FUNCTION public.cancel_pokegrid_room(
  p_room_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.pokegrid_rooms%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  UPDATE public.pokegrid_rooms
  SET status = 'cancelled'
  WHERE id = p_room_id AND host_id = v_uid AND status = 'waiting'
  RETURNING * INTO v_room;

  RETURN COALESCE(to_jsonb(v_room), jsonb_build_object('cancelled', true));
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_pokegrid_room(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cancel_pokegrid_room(UUID) TO authenticated;
