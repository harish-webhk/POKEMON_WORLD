-- =============================================================================
-- Pokémon Draft Arena — Phase 3: Authentication, Profiles, Private Rooms & Lobby
-- Incremental migration preserving all Phase 1 & Phase 2 tables and policies.
-- =============================================================================

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- -----------------------------------------------------------------------------
-- 1. player_profiles (Linked to Supabase auth.users)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.player_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username TEXT,
  display_name TEXT NOT NULL DEFAULT 'Trainer'
    CHECK (char_length(trim(display_name)) BETWEEN 1 AND 40),
  avatar_key TEXT NOT NULL DEFAULT 'pikachu',
  avatar_url TEXT,
  onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_player_username_format
    CHECK (username IS NULL OR username ~ '^[a-zA-Z0-9_]{3,24}$')
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_player_profiles_username_ci
  ON public.player_profiles (LOWER(username))
  WHERE username IS NOT NULL;

DROP TRIGGER IF EXISTS trg_player_profiles_updated_at ON public.player_profiles;
CREATE TRIGGER trg_player_profiles_updated_at
  BEFORE UPDATE ON public.player_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 2. rooms (Private Multiplayer Draft Rooms)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_name TEXT NOT NULL
    CHECK (char_length(trim(room_name)) BETWEEN 2 AND 60),
  invite_code TEXT NOT NULL,
  host_id UUID NOT NULL REFERENCES public.player_profiles(id) ON DELETE CASCADE,
  max_players SMALLINT NOT NULL DEFAULT 8 CHECK (max_players BETWEEN 2 AND 8),
  min_players SMALLINT NOT NULL DEFAULT 2 CHECK (min_players = 2),
  is_private BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'waiting'
    CHECK (status IN ('waiting', 'pre_auction', 'closed')),
  started_at TIMESTAMPTZ,
  closed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_rooms_invite_code_ci
  ON public.rooms (UPPER(invite_code));
CREATE INDEX IF NOT EXISTS idx_rooms_host_id ON public.rooms(host_id);
CREATE INDEX IF NOT EXISTS idx_rooms_status ON public.rooms(status);

DROP TRIGGER IF EXISTS trg_rooms_updated_at ON public.rooms;
CREATE TRIGGER trg_rooms_updated_at
  BEFORE UPDATE ON public.rooms
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 3. room_members (Room Memberships, Roles & Ready States)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.room_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES public.player_profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'player' CHECK (role IN ('host', 'player')),
  is_ready BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'left', 'removed')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (room_id, player_id)
);

CREATE INDEX IF NOT EXISTS idx_room_members_room_active
  ON public.room_members(room_id)
  WHERE status = 'active';
CREATE INDEX IF NOT EXISTS idx_room_members_player_id
  ON public.room_members(player_id);

DROP TRIGGER IF EXISTS trg_room_members_updated_at ON public.room_members;
CREATE TRIGGER trg_room_members_updated_at
  BEFORE UPDATE ON public.room_members
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Helper: Safe membership check for RLS without infinite recursion
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_active_room_member(p_room_id UUID, p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.room_members rm
    WHERE rm.room_id = p_room_id
      AND rm.player_id = p_user_id
      AND rm.status = 'active'
  );
$$;

-- -----------------------------------------------------------------------------
-- Helper: Generate cryptographically random unique 8-character invite code
-- Uses unambiguous uppercase alphanumeric characters (excludes O/0/I/1/L)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.generate_room_invite_code()
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_alphabet CONSTANT TEXT := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_bytes BYTEA;
  v_code TEXT;
  v_i INTEGER;
  v_attempts INTEGER := 0;
BEGIN
  LOOP
    v_attempts := v_attempts + 1;
    IF v_attempts > 25 THEN
      RAISE EXCEPTION 'Unable to generate unique room invitation code';
    END IF;

    v_bytes := extensions.gen_random_bytes(8);
    v_code := '';
    FOR v_i IN 0..7 LOOP
      v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, v_i) % length(v_alphabet)) + 1, 1);
    END LOOP;

    IF NOT EXISTS (SELECT 1 FROM public.rooms r WHERE UPPER(r.invite_code) = v_code) THEN
      RETURN v_code;
    END IF;
  END LOOP;
END;
$$;

-- -----------------------------------------------------------------------------
-- Auto-provision skeleton profile when a new auth.users row is created
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.player_profiles (id, display_name, onboarding_completed)
  VALUES (
    NEW.id,
    COALESCE(NULLIF(trim(NEW.raw_user_meta_data->>'display_name'), ''), 'Trainer'),
    FALSE
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_on_auth_user_created ON auth.users;
CREATE TRIGGER trg_on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- =============================================================================
-- Server-Authoritative Transactional RPCs
-- All RPCs derive identity from auth.uid() and enforce permissions server-side.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.check_username_available(p_username TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean TEXT := LOWER(TRIM(COALESCE(p_username, '')));
BEGIN
  IF v_clean !~ '^[a-z0-9_]{3,24}$' THEN
    RETURN FALSE;
  END IF;

  RETURN NOT EXISTS (
    SELECT 1
    FROM public.player_profiles p
    WHERE LOWER(p.username) = v_clean
      AND p.id <> COALESCE(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_player_onboarding(
  p_username TEXT,
  p_display_name TEXT,
  p_avatar_key TEXT DEFAULT 'pikachu',
  p_avatar_url TEXT DEFAULT NULL
)
RETURNS public.player_profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_username TEXT := LOWER(TRIM(COALESCE(p_username, '')));
  v_display TEXT := TRIM(COALESCE(p_display_name, ''));
  v_profile public.player_profiles;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF v_username !~ '^[a-z0-9_]{3,24}$' THEN
    RAISE EXCEPTION 'Username must be 3-24 characters using letters, numbers, or underscores';
  END IF;

  IF char_length(v_display) < 1 OR char_length(v_display) > 40 THEN
    RAISE EXCEPTION 'Display name must be between 1 and 40 characters';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.player_profiles
    WHERE LOWER(username) = v_username AND id <> v_uid
  ) THEN
    RAISE EXCEPTION 'Username "%" is already taken', v_username USING ERRCODE = '23505';
  END IF;

  INSERT INTO public.player_profiles (
    id, username, display_name, avatar_key, avatar_url, onboarding_completed
  )
  VALUES (
    v_uid,
    v_username,
    v_display,
    COALESCE(NULLIF(TRIM(p_avatar_key), ''), 'pikachu'),
    p_avatar_url,
    TRUE
  )
  ON CONFLICT (id) DO UPDATE SET
    username = COALESCE(public.player_profiles.username, EXCLUDED.username),
    display_name = EXCLUDED.display_name,
    avatar_key = EXCLUDED.avatar_key,
    avatar_url = EXCLUDED.avatar_url,
    onboarding_completed = TRUE
  RETURNING * INTO v_profile;

  RETURN v_profile;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_player_profile(
  p_display_name TEXT,
  p_avatar_key TEXT DEFAULT NULL,
  p_avatar_url TEXT DEFAULT NULL
)
RETURNS public.player_profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_display TEXT := TRIM(COALESCE(p_display_name, ''));
  v_profile public.player_profiles;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF char_length(v_display) < 1 OR char_length(v_display) > 40 THEN
    RAISE EXCEPTION 'Display name must be between 1 and 40 characters';
  END IF;

  UPDATE public.player_profiles
  SET
    display_name = v_display,
    avatar_key = COALESCE(NULLIF(TRIM(p_avatar_key), ''), avatar_key),
    avatar_url = COALESCE(p_avatar_url, avatar_url)
  WHERE id = v_uid
  RETURNING * INTO v_profile;

  IF v_profile.id IS NULL THEN
    RAISE EXCEPTION 'Player profile not found';
  END IF;

  RETURN v_profile;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_player_profile_stats()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_rooms_created INTEGER;
  v_rooms_joined INTEGER;
  v_active_room_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT COUNT(*)::INTEGER INTO v_rooms_created
  FROM public.rooms
  WHERE host_id = v_uid;

  SELECT COUNT(DISTINCT rm.room_id)::INTEGER INTO v_rooms_joined
  FROM public.room_members rm
  WHERE rm.player_id = v_uid
    AND rm.status IN ('active', 'left');

  SELECT rm.room_id INTO v_active_room_id
  FROM public.room_members rm
  INNER JOIN public.rooms r ON r.id = rm.room_id
  WHERE rm.player_id = v_uid
    AND rm.status = 'active'
    AND r.status IN ('waiting', 'pre_auction')
  ORDER BY rm.joined_at DESC
  LIMIT 1;

  RETURN jsonb_build_object(
    'rooms_created', v_rooms_created,
    'rooms_joined', v_rooms_joined,
    'active_room_id', v_active_room_id,
    'games_played', NULL
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.create_private_room(
  p_room_name TEXT,
  p_max_players INTEGER DEFAULT 8
)
RETURNS public.rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_name TEXT := TRIM(COALESCE(p_room_name, ''));
  v_onboarded BOOLEAN;
  v_room public.rooms;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT onboarding_completed INTO v_onboarded
  FROM public.player_profiles
  WHERE id = v_uid;

  IF NOT COALESCE(v_onboarded, FALSE) THEN
    RAISE EXCEPTION 'Complete player onboarding before creating a room';
  END IF;

  IF char_length(v_name) < 2 OR char_length(v_name) > 60 THEN
    RAISE EXCEPTION 'Room name must be between 2 and 60 characters';
  END IF;

  IF p_max_players < 2 OR p_max_players > 8 THEN
    RAISE EXCEPTION 'Maximum players must be between 2 and 8';
  END IF;

  INSERT INTO public.rooms (
    room_name, invite_code, host_id, max_players, min_players, is_private, status
  )
  VALUES (
    v_name,
    public.generate_room_invite_code(),
    v_uid,
    p_max_players,
    2,
    TRUE,
    'waiting'
  )
  RETURNING * INTO v_room;

  INSERT INTO public.room_members (room_id, player_id, role, is_ready, status)
  VALUES (v_room.id, v_uid, 'host', FALSE, 'active');

  RETURN v_room;
END;
$$;

CREATE OR REPLACE FUNCTION public.join_room_by_code(p_invite_code TEXT)
RETURNS public.rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_code TEXT := UPPER(TRIM(COALESCE(p_invite_code, '')));
  v_onboarded BOOLEAN;
  v_room public.rooms;
  v_existing_status TEXT;
  v_active_count INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT onboarding_completed INTO v_onboarded
  FROM public.player_profiles
  WHERE id = v_uid;

  IF NOT COALESCE(v_onboarded, FALSE) THEN
    RAISE EXCEPTION 'Complete player onboarding before joining a room';
  END IF;

  IF v_code = '' THEN
    RAISE EXCEPTION 'Invitation code is required';
  END IF;

  -- Lock room row to prevent concurrent over-capacity joins
  SELECT * INTO v_room
  FROM public.rooms
  WHERE UPPER(invite_code) = v_code
  FOR UPDATE;

  IF v_room.id IS NULL THEN
    RAISE EXCEPTION 'Invalid invitation code. No room found.';
  END IF;

  IF v_room.status <> 'waiting' THEN
    RAISE EXCEPTION 'This room is no longer accepting players (status: %)', v_room.status;
  END IF;

  SELECT status INTO v_existing_status
  FROM public.room_members
  WHERE room_id = v_room.id AND player_id = v_uid;

  IF v_existing_status = 'active' THEN
    RAISE EXCEPTION 'You are already a member of this room';
  END IF;

  IF v_existing_status = 'removed' THEN
    RAISE EXCEPTION 'You were removed from this room by the host';
  END IF;

  SELECT COUNT(*)::INTEGER INTO v_active_count
  FROM public.room_members
  WHERE room_id = v_room.id AND status = 'active';

  IF v_active_count >= v_room.max_players THEN
    RAISE EXCEPTION 'This room is full (% / % players)', v_active_count, v_room.max_players;
  END IF;

  INSERT INTO public.room_members (room_id, player_id, role, is_ready, status, joined_at)
  VALUES (
    v_room.id,
    v_uid,
    CASE WHEN v_room.host_id = v_uid THEN 'host' ELSE 'player' END,
    FALSE,
    'active',
    NOW()
  )
  ON CONFLICT (room_id, player_id) DO UPDATE SET
    status = 'active',
    is_ready = FALSE,
    joined_at = NOW();

  RETURN v_room;
END;
$$;

CREATE OR REPLACE FUNCTION public.leave_room(p_room_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.rooms;
  v_member public.room_members;
  v_next_host_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE id = p_room_id
  FOR UPDATE;

  IF v_room.id IS NULL THEN
    RAISE EXCEPTION 'Room not found';
  END IF;

  SELECT * INTO v_member
  FROM public.room_members
  WHERE room_id = p_room_id AND player_id = v_uid AND status = 'active';

  IF v_member.id IS NULL THEN
    RAISE EXCEPTION 'You are not an active member of this room';
  END IF;

  UPDATE public.room_members
  SET status = 'left', is_ready = FALSE, role = 'player'
  WHERE id = v_member.id;

  IF v_room.host_id = v_uid THEN
    SELECT player_id INTO v_next_host_id
    FROM public.room_members
    WHERE room_id = p_room_id AND status = 'active'
    ORDER BY joined_at ASC
    LIMIT 1;

    IF v_next_host_id IS NOT NULL THEN
      UPDATE public.rooms SET host_id = v_next_host_id WHERE id = p_room_id;
      UPDATE public.room_members
      SET role = 'host'
      WHERE room_id = p_room_id AND player_id = v_next_host_id;
    ELSE
      UPDATE public.rooms
      SET status = 'closed', closed_at = NOW()
      WHERE id = p_room_id;
    END IF;
  END IF;

  RETURN jsonb_build_object('left', TRUE, 'room_id', p_room_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.toggle_ready_status(
  p_room_id UUID,
  p_is_ready BOOLEAN DEFAULT NULL
)
RETURNS public.room_members
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.rooms;
  v_member public.room_members;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE id = p_room_id;

  IF v_room.id IS NULL THEN
    RAISE EXCEPTION 'Room not found';
  END IF;

  IF v_room.status <> 'waiting' THEN
    RAISE EXCEPTION 'Ready status cannot be changed once the room is %', v_room.status;
  END IF;

  UPDATE public.room_members
  SET is_ready = COALESCE(p_is_ready, NOT is_ready)
  WHERE room_id = p_room_id AND player_id = v_uid AND status = 'active'
  RETURNING * INTO v_member;

  IF v_member.id IS NULL THEN
    RAISE EXCEPTION 'You are not an active member of this room';
  END IF;

  RETURN v_member;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_room_settings(
  p_room_id UUID,
  p_room_name TEXT,
  p_max_players INTEGER DEFAULT NULL
)
RETURNS public.rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.rooms;
  v_name TEXT := TRIM(COALESCE(p_room_name, ''));
  v_active_count INTEGER;
  v_new_max SMALLINT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE id = p_room_id
  FOR UPDATE;

  IF v_room.id IS NULL THEN
    RAISE EXCEPTION 'Room not found';
  END IF;

  IF v_room.host_id <> v_uid THEN
    RAISE EXCEPTION 'Only the room host can modify room settings';
  END IF;

  IF v_room.status <> 'waiting' THEN
    RAISE EXCEPTION 'Room settings can only be changed while waiting';
  END IF;

  IF char_length(v_name) < 2 OR char_length(v_name) > 60 THEN
    RAISE EXCEPTION 'Room name must be between 2 and 60 characters';
  END IF;

  v_new_max := COALESCE(p_max_players::SMALLINT, v_room.max_players);
  IF v_new_max < 2 OR v_new_max > 8 THEN
    RAISE EXCEPTION 'Maximum players must be between 2 and 8';
  END IF;

  SELECT COUNT(*)::INTEGER INTO v_active_count
  FROM public.room_members
  WHERE room_id = p_room_id AND status = 'active';

  IF v_new_max < v_active_count THEN
    RAISE EXCEPTION 'Maximum players (%) cannot be lower than current player count (%)', v_new_max, v_active_count;
  END IF;

  UPDATE public.rooms
  SET room_name = v_name, max_players = v_new_max
  WHERE id = p_room_id
  RETURNING * INTO v_room;

  RETURN v_room;
END;
$$;

CREATE OR REPLACE FUNCTION public.remove_room_member(
  p_room_id UUID,
  p_target_player_id UUID
)
RETURNS public.room_members
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.rooms;
  v_removed public.room_members;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE id = p_room_id
  FOR UPDATE;

  IF v_room.id IS NULL THEN
    RAISE EXCEPTION 'Room not found';
  END IF;

  IF v_room.host_id <> v_uid THEN
    RAISE EXCEPTION 'Only the room host can remove players';
  END IF;

  IF p_target_player_id = v_uid THEN
    RAISE EXCEPTION 'Host cannot remove themselves; use Leave or Close Room';
  END IF;

  IF v_room.status <> 'waiting' THEN
    RAISE EXCEPTION 'Players can only be removed while the room is waiting';
  END IF;

  UPDATE public.room_members
  SET status = 'removed', is_ready = FALSE
  WHERE room_id = p_room_id
    AND player_id = p_target_player_id
    AND status = 'active'
  RETURNING * INTO v_removed;

  IF v_removed.id IS NULL THEN
    RAISE EXCEPTION 'Target player is not an active member of this room';
  END IF;

  RETURN v_removed;
END;
$$;

CREATE OR REPLACE FUNCTION public.close_room(p_room_id UUID)
RETURNS public.rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.rooms;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE id = p_room_id
  FOR UPDATE;

  IF v_room.id IS NULL THEN
    RAISE EXCEPTION 'Room not found';
  END IF;

  IF v_room.host_id <> v_uid THEN
    RAISE EXCEPTION 'Only the room host can close the room';
  END IF;

  IF v_room.status = 'closed' THEN
    RETURN v_room;
  END IF;

  UPDATE public.rooms
  SET status = 'closed', closed_at = NOW()
  WHERE id = p_room_id
  RETURNING * INTO v_room;

  RETURN v_room;
END;
$$;

CREATE OR REPLACE FUNCTION public.start_room(p_room_id UUID)
RETURNS public.rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.rooms;
  v_active_count INTEGER;
  v_unready_count INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE id = p_room_id
  FOR UPDATE;

  IF v_room.id IS NULL THEN
    RAISE EXCEPTION 'Room not found';
  END IF;

  IF v_room.host_id <> v_uid THEN
    RAISE EXCEPTION 'Only the room host can start the room';
  END IF;

  IF v_room.status <> 'waiting' THEN
    RAISE EXCEPTION 'Room cannot be started from status "%"', v_room.status;
  END IF;

  SELECT
    COUNT(*)::INTEGER,
    COUNT(*) FILTER (WHERE is_ready = FALSE)::INTEGER
  INTO v_active_count, v_unready_count
  FROM public.room_members
  WHERE room_id = p_room_id AND status = 'active';

  IF v_active_count < v_room.min_players THEN
    RAISE EXCEPTION 'At least % players are required to start (currently %)', v_room.min_players, v_active_count;
  END IF;

  IF v_unready_count > 0 THEN
    RAISE EXCEPTION 'All joined players must be ready before starting (% unready)', v_unready_count;
  END IF;

  UPDATE public.rooms
  SET status = 'pre_auction', started_at = NOW()
  WHERE id = p_room_id
  RETURNING * INTO v_room;

  RETURN v_room;
END;
$$;

-- =============================================================================
-- Row Level Security Policies
-- =============================================================================
ALTER TABLE public.player_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_members ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE ON public.player_profiles TO authenticated;
GRANT SELECT ON public.rooms, public.room_members TO authenticated;

GRANT EXECUTE ON FUNCTION
  public.check_username_available(TEXT),
  public.complete_player_onboarding(TEXT, TEXT, TEXT, TEXT),
  public.update_player_profile(TEXT, TEXT, TEXT),
  public.get_player_profile_stats(),
  public.create_private_room(TEXT, INTEGER),
  public.join_room_by_code(TEXT),
  public.leave_room(UUID),
  public.toggle_ready_status(UUID, BOOLEAN),
  public.update_room_settings(UUID, TEXT, INTEGER),
  public.remove_room_member(UUID, UUID),
  public.close_room(UUID),
  public.start_room(UUID)
TO authenticated;

-- player_profiles policies
DROP POLICY IF EXISTS "Authenticated users can read player profiles" ON public.player_profiles;
CREATE POLICY "Authenticated users can read player profiles"
  ON public.player_profiles FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Users can insert own profile" ON public.player_profiles;
CREATE POLICY "Users can insert own profile"
  ON public.player_profiles FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Users can update own profile" ON public.player_profiles;
CREATE POLICY "Users can update own profile"
  ON public.player_profiles FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- rooms policies (private: only host or active members can read; mutations via RPC)
DROP POLICY IF EXISTS "Authorized members can read private rooms" ON public.rooms;
CREATE POLICY "Authorized members can read private rooms"
  ON public.rooms FOR SELECT
  TO authenticated
  USING (
    host_id = auth.uid()
    OR public.is_active_room_member(id, auth.uid())
  );

-- room_members policies (only room members or own membership row readable; mutations via RPC)
DROP POLICY IF EXISTS "Room members can read memberships" ON public.room_members;
CREATE POLICY "Room members can read memberships"
  ON public.room_members FOR SELECT
  TO authenticated
  USING (
    player_id = auth.uid()
    OR public.is_active_room_member(room_id, auth.uid())
  );

-- =============================================================================
-- Enable Realtime Replication for Lobby Synchronization
-- =============================================================================
ALTER TABLE public.rooms REPLICA IDENTITY FULL;
ALTER TABLE public.room_members REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'rooms'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.rooms;
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'room_members'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.room_members;
    END IF;
  END IF;
END;
$$;
