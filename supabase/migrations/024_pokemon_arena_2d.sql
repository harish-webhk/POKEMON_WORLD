-- =============================================================================
-- Pokémon Draft Arena — Migration 024:
-- Pokémon Arena 2D Online Multiplayer Schema, RLS Policies & Server RPCs
-- Incremental migration preserving Migrations 001–023 untouched.
-- =============================================================================

-- 1. Extend rooms.game_mode constraint to permit 'arena_2d' alongside 'draft' & 'auction'
ALTER TABLE public.rooms
  DROP CONSTRAINT IF EXISTS chk_rooms_game_mode;

ALTER TABLE public.rooms
  ADD CONSTRAINT chk_rooms_game_mode
  CHECK (game_mode IN ('draft', 'auction', 'arena_2d'));

-- 2. Dedicated Arena 2D Online Sessions Table
CREATE TABLE IF NOT EXISTS public.arena_2d_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL UNIQUE REFERENCES public.rooms(id) ON DELETE CASCADE,
  host_id UUID NOT NULL REFERENCES public.player_profiles(id),
  guest_id UUID REFERENCES public.player_profiles(id),
  arena_key TEXT NOT NULL DEFAULT 'grass',
  team_size INTEGER NOT NULL DEFAULT 3 CHECK (team_size BETWEEN 1 AND 6),
  environment_effects BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'active', 'completed')),
  host_team_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  guest_team_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  host_ready BOOLEAN NOT NULL DEFAULT FALSE,
  guest_ready BOOLEAN NOT NULL DEFAULT FALSE,
  state_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  winner_side TEXT CHECK (winner_side IN ('A', 'B')),
  winner_player_id UUID REFERENCES public.player_profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_arena2d_sessions_room ON public.arena_2d_sessions(room_id);

-- 3. Row-Level Security (clients read member sessions; mutations go through SECURITY DEFINER RPCs)
ALTER TABLE public.arena_2d_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "arena2d_member_select" ON public.arena_2d_sessions;
CREATE POLICY "arena2d_member_select"
  ON public.arena_2d_sessions
  FOR SELECT
  TO authenticated
  USING (public.is_active_room_member(arena_2d_sessions.room_id, auth.uid()));

-- Enable Realtime replication
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'arena_2d_sessions'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.arena_2d_sessions;
  END IF;
END $$;

-- 4. RPC: Create Private Pokémon Arena 2D Room
CREATE OR REPLACE FUNCTION public.create_arena2d_room(
  p_room_name TEXT DEFAULT 'Pokémon Arena 2D',
  p_arena_key TEXT DEFAULT 'grass',
  p_team_size INTEGER DEFAULT 3,
  p_env_effects BOOLEAN DEFAULT TRUE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room_id UUID;
  v_code TEXT;
  v_name TEXT := COALESCE(NULLIF(TRIM(p_room_name), ''), 'Pokémon Arena 2D');
  v_size INTEGER := LEAST(6, GREATEST(1, COALESCE(p_team_size, 3)));
  v_arena TEXT := CASE WHEN p_arena_key IN ('grass','forest','seaside','volcano','ice','ruins','random') THEN p_arena_key ELSE 'grass' END;
  v_session public.arena_2d_sessions;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Sign in to create an online Pokémon Arena 2D room.';
  END IF;

  IF char_length(v_name) < 2 THEN
    v_name := 'Pokémon Arena 2D';
  END IF;

  v_code := UPPER(SUBSTRING(REPLACE(gen_random_uuid()::TEXT, '-', '') FROM 1 FOR 6));

  INSERT INTO public.rooms (room_name, invite_code, host_id, max_players, min_players, status, game_mode, is_cpu_match, is_public)
  VALUES (LEFT(v_name, 60), v_code, v_uid, 2, 2, 'waiting', 'arena_2d', FALSE, FALSE)
  RETURNING id INTO v_room_id;

  INSERT INTO public.room_members (room_id, player_id, role, is_ready, status)
  VALUES (v_room_id, v_uid, 'host', FALSE, 'active')
  ON CONFLICT (room_id, player_id) DO UPDATE SET status = 'active', role = 'host', updated_at = NOW();

  INSERT INTO public.arena_2d_sessions (room_id, host_id, arena_key, team_size, environment_effects)
  VALUES (v_room_id, v_uid, v_arena, v_size, COALESCE(p_env_effects, TRUE))
  RETURNING * INTO v_session;

  RETURN jsonb_build_object(
    'room_id', v_room_id,
    'invite_code', v_code,
    'session', to_jsonb(v_session)
  );
END;
$$;

-- 5. RPC: Join Pokémon Arena 2D Room by Invite Code
CREATE OR REPLACE FUNCTION public.join_arena2d_room(p_invite_code TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_code TEXT := UPPER(REGEXP_REPLACE(COALESCE(p_invite_code, ''), '\s+', '', 'g'));
  v_room public.rooms;
  v_session public.arena_2d_sessions;
  v_active_count INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Sign in to join an online Pokémon Arena 2D room.';
  END IF;

  SELECT * INTO v_room FROM public.rooms WHERE invite_code = v_code AND game_mode = 'arena_2d';
  IF v_room.id IS NULL THEN
    RAISE EXCEPTION '[ROOM_NOT_FOUND] No active Pokémon Arena 2D room found for code %.', v_code;
  END IF;

  IF v_room.status IN ('completed', 'closed', 'cancelled', 'expired', 'archived') THEN
    RAISE EXCEPTION '[ROOM_CLOSED] That Arena 2D match has already ended.';
  END IF;

  SELECT * INTO v_session FROM public.arena_2d_sessions WHERE room_id = v_room.id;

  IF NOT EXISTS (SELECT 1 FROM public.room_members WHERE room_id = v_room.id AND player_id = v_uid AND status = 'active') THEN
    SELECT COUNT(*)::INTEGER INTO v_active_count FROM public.room_members WHERE room_id = v_room.id AND status = 'active';
    IF v_active_count >= v_room.max_players THEN
      RAISE EXCEPTION '[ROOM_FULL] Arena 2D room is already at capacity.';
    END IF;
    INSERT INTO public.room_members (room_id, player_id, role, is_ready, status)
    VALUES (v_room.id, v_uid, 'player', FALSE, 'active')
    ON CONFLICT (room_id, player_id) DO UPDATE SET status = 'active', updated_at = NOW();
  END IF;

  IF v_session.host_id <> v_uid AND v_session.guest_id IS NULL THEN
    UPDATE public.arena_2d_sessions
    SET guest_id = v_uid, updated_at = NOW()
    WHERE id = v_session.id
    RETURNING * INTO v_session;
  END IF;

  RETURN jsonb_build_object(
    'room_id', v_room.id,
    'invite_code', v_room.invite_code,
    'session', to_jsonb(v_session)
  );
END;
$$;

-- 6. RPC: Update Caller's Own Team & Ready State (never opponent data)
CREATE OR REPLACE FUNCTION public.set_arena2d_player_setup(
  p_room_id UUID,
  p_team_json JSONB,
  p_ready BOOLEAN DEFAULT FALSE,
  p_arena_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_session public.arena_2d_sessions;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Sign in required.';
  END IF;

  SELECT * INTO v_session FROM public.arena_2d_sessions WHERE room_id = p_room_id FOR UPDATE;
  IF v_session.id IS NULL THEN
    RAISE EXCEPTION '[NOT_FOUND] Arena 2D session not found.';
  END IF;

  IF v_uid = v_session.host_id THEN
    UPDATE public.arena_2d_sessions
    SET
      host_team_json = COALESCE(p_team_json, host_team_json),
      host_ready = COALESCE(p_ready, host_ready),
      arena_key = COALESCE(NULLIF(p_arena_key, ''), arena_key),
      updated_at = NOW()
    WHERE id = v_session.id
    RETURNING * INTO v_session;
  ELSIF v_uid = v_session.guest_id THEN
    UPDATE public.arena_2d_sessions
    SET
      guest_team_json = COALESCE(p_team_json, guest_team_json),
      guest_ready = COALESCE(p_ready, guest_ready),
      updated_at = NOW()
    WHERE id = v_session.id
    RETURNING * INTO v_session;
  ELSE
    RAISE EXCEPTION '[FORBIDDEN] You are not a participant in this Arena 2D room.';
  END IF;

  RETURN to_jsonb(v_session);
END;
$$;

-- 7. RPC: Host Launches Arena 2D Match Once Both Players Ready
CREATE OR REPLACE FUNCTION public.start_arena2d_online_match(
  p_room_id UUID,
  p_initial_snapshot JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_session public.arena_2d_sessions;
BEGIN
  SELECT * INTO v_session FROM public.arena_2d_sessions WHERE room_id = p_room_id FOR UPDATE;
  IF v_session.id IS NULL OR v_session.host_id <> v_uid THEN
    RAISE EXCEPTION '[FORBIDDEN] Only the room host can launch this Arena 2D match.';
  END IF;
  IF NOT (v_session.host_ready AND v_session.guest_ready) THEN
    RAISE EXCEPTION '[NOT_READY] Both players must confirm teams and mark Ready.';
  END IF;

  UPDATE public.arena_2d_sessions
  SET status = 'active', state_snapshot = COALESCE(p_initial_snapshot, '{}'::jsonb), updated_at = NOW()
  WHERE id = v_session.id
  RETURNING * INTO v_session;

  UPDATE public.rooms
  SET status = 'in_battle', started_at = COALESCE(started_at, NOW())
  WHERE id = p_room_id;

  RETURN to_jsonb(v_session);
END;
$$;

-- 8. RPC: Sync Validated Action / Snapshot State (prevents post-completion tampering)
CREATE OR REPLACE FUNCTION public.sync_arena2d_online_state(
  p_room_id UUID,
  p_snapshot JSONB,
  p_winner_side TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_session public.arena_2d_sessions;
  v_winner_uid UUID := NULL;
BEGIN
  SELECT * INTO v_session FROM public.arena_2d_sessions WHERE room_id = p_room_id FOR UPDATE;
  IF v_session.id IS NULL THEN
    RAISE EXCEPTION '[NOT_FOUND] Session not found.';
  END IF;
  IF v_uid <> v_session.host_id AND v_uid <> v_session.guest_id THEN
    RAISE EXCEPTION '[FORBIDDEN] Not a player in this match.';
  END IF;
  IF v_session.status = 'completed' THEN
    RETURN to_jsonb(v_session);
  END IF;

  IF p_winner_side IN ('A', 'B') THEN
    v_winner_uid := CASE WHEN p_winner_side = 'A' THEN v_session.host_id ELSE v_session.guest_id END;
    UPDATE public.arena_2d_sessions
    SET
      status = 'completed',
      state_snapshot = COALESCE(p_snapshot, state_snapshot),
      winner_side = p_winner_side,
      winner_player_id = v_winner_uid,
      completed_at = NOW(),
      updated_at = NOW()
    WHERE id = v_session.id
    RETURNING * INTO v_session;

    UPDATE public.rooms
    SET status = 'completed', completed_at = COALESCE(completed_at, NOW())
    WHERE id = p_room_id;
  ELSE
    UPDATE public.arena_2d_sessions
    SET state_snapshot = COALESCE(p_snapshot, state_snapshot), updated_at = NOW()
    WHERE id = v_session.id
    RETURNING * INTO v_session;
  END IF;

  RETURN to_jsonb(v_session);
END;
$$;

REVOKE ALL ON FUNCTION
  public.create_arena2d_room(TEXT, TEXT, INTEGER, BOOLEAN),
  public.join_arena2d_room(TEXT),
  public.set_arena2d_player_setup(UUID, JSONB, BOOLEAN, TEXT),
  public.start_arena2d_online_match(UUID, JSONB),
  public.sync_arena2d_online_state(UUID, JSONB, TEXT)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.create_arena2d_room(TEXT, TEXT, INTEGER, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.join_arena2d_room(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_arena2d_player_setup(UUID, JSONB, BOOLEAN, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.start_arena2d_online_match(UUID, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sync_arena2d_online_state(UUID, JSONB, TEXT) TO authenticated;
