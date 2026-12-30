-- =============================================================================
-- Pokémon Draft Arena — Migration 005: Fix pgcrypto Extension Schema &
-- Hardened Server-Side Room Invitation Code Generation
-- Fixes: "function gen_random_bytes(integer) does not exist" on Supabase
-- where extensions are installed in the `extensions` schema.
-- =============================================================================

-- 1. Ensure `extensions` schema exists and `pgcrypto` is installed inside it
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_extension e
    JOIN pg_namespace n ON n.oid = e.extnamespace
    WHERE e.extname = 'pgcrypto'
      AND n.nspname <> 'extensions'
  ) THEN
    ALTER EXTENSION pgcrypto SET SCHEMA extensions;
  END IF;
END;
$$;

-- 2. Add optional idempotency key to rooms to prevent duplicate rooms on retries
ALTER TABLE public.rooms
  ADD COLUMN IF NOT EXISTS client_request_id UUID;

CREATE UNIQUE INDEX IF NOT EXISTS idx_rooms_host_client_request
  ON public.rooms (host_id, client_request_id)
  WHERE client_request_id IS NOT NULL;

-- 3. Fix generate_room_invite_code() with explicit extensions.gen_random_bytes()
--    and controlled search_path = public, extensions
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

-- 4. Update create_private_room() with collision retry & idempotent request key
DROP FUNCTION IF EXISTS public.create_private_room(TEXT, INTEGER);
DROP FUNCTION IF EXISTS public.create_private_room(TEXT, INTEGER, UUID);

CREATE OR REPLACE FUNCTION public.create_private_room(
  p_room_name TEXT,
  p_max_players INTEGER DEFAULT 8,
  p_client_request_id UUID DEFAULT NULL
)
RETURNS public.rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_name TEXT := TRIM(COALESCE(p_room_name, ''));
  v_onboarded BOOLEAN;
  v_room public.rooms;
  v_attempt INTEGER := 0;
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

  -- Idempotent return if this exact creation request was already processed
  IF p_client_request_id IS NOT NULL THEN
    SELECT * INTO v_room
    FROM public.rooms
    WHERE host_id = v_uid AND client_request_id = p_client_request_id;

    IF v_room.id IS NOT NULL THEN
      RETURN v_room;
    END IF;
  END IF;

  -- Insert room with safe collision retry on invite_code unique index
  LOOP
    v_attempt := v_attempt + 1;
    BEGIN
      INSERT INTO public.rooms (
        room_name,
        invite_code,
        host_id,
        max_players,
        min_players,
        is_private,
        status,
        client_request_id
      )
      VALUES (
        v_name,
        public.generate_room_invite_code(),
        v_uid,
        p_max_players,
        2,
        TRUE,
        'waiting',
        p_client_request_id
      )
      RETURNING * INTO v_room;

      EXIT;
    EXCEPTION
      WHEN unique_violation THEN
        -- If duplicate client_request_id raced concurrently, return the existing room
        IF p_client_request_id IS NOT NULL THEN
          SELECT * INTO v_room
          FROM public.rooms
          WHERE host_id = v_uid AND client_request_id = p_client_request_id;
          IF v_room.id IS NOT NULL THEN
            RETURN v_room;
          END IF;
        END IF;

        IF v_attempt >= 10 THEN
          RAISE EXCEPTION 'Failed to allocate a unique invitation code after multiple attempts';
        END IF;
    END;
  END LOOP;

  INSERT INTO public.room_members (room_id, player_id, role, is_ready, status)
  VALUES (v_room.id, v_uid, 'host', FALSE, 'active')
  ON CONFLICT (room_id, player_id) DO NOTHING;

  RETURN v_room;
END;
$$;

-- 5. Strict privilege grants (never expose helper or room RPCs to PUBLIC/anon)
REVOKE ALL ON FUNCTION public.generate_room_invite_code() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_private_room(TEXT, INTEGER, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_private_room(TEXT, INTEGER, UUID) TO authenticated;
