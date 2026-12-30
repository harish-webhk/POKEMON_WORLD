-- =============================================================================
-- Migration 073: Live Room-Status Lookup for Friends Chat Invite Cards
-- Lets both Host and Guest see immediately in Friends Chat when a shared
-- PokéDraft, PokéAuction, Arena 3D, or PokéRaid room has closed/ended/expired,
-- without loosening RLS on public.rooms / arena_2d_sessions / raid_rooms.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.get_chat_invite_room_statuses_rpc(
  p_message_ids UUID[]
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_result JSONB := '{}'::jsonb;
  v_msg RECORD;
  v_mode TEXT;
  v_room_id UUID;
  v_room_code TEXT;
  v_raw_status TEXT;
  v_room_created TIMESTAMPTZ;
  v_state TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RETURN '{}'::jsonb;
  END IF;

  IF p_message_ids IS NULL OR array_length(p_message_ids, 1) IS NULL THEN
    RETURN '{}'::jsonb;
  END IF;

  FOR v_msg IN
    SELECT fm.id, fm.invite_payload, fm.created_at
    FROM public.friend_messages fm
    WHERE fm.id = ANY(p_message_ids)
      AND fm.message_type = 'room_invite'
      AND (fm.sender_id = v_uid OR fm.receiver_id = v_uid)
    LIMIT 60
  LOOP
    v_mode := lower(COALESCE(v_msg.invite_payload->>'mode', 'pokedraft'));
    v_room_code := upper(btrim(COALESCE(v_msg.invite_payload->>'room_code', '')));
    v_room_id := NULL;
    BEGIN
      IF COALESCE(v_msg.invite_payload->>'room_id', '') <> '' THEN
        v_room_id := (v_msg.invite_payload->>'room_id')::UUID;
      END IF;
    EXCEPTION WHEN invalid_text_representation THEN
      v_room_id := NULL;
    END;

    v_raw_status := NULL;
    v_room_created := NULL;

    IF v_mode IN ('raid', 'pokeraid') THEN
      IF to_regclass('public.raid_rooms') IS NOT NULL THEN
        IF v_room_id IS NOT NULL THEN
          SELECT rr.status, rr.created_at INTO v_raw_status, v_room_created
          FROM public.raid_rooms rr WHERE rr.id = v_room_id;
        ELSIF v_room_code <> '' THEN
          SELECT rr.status, rr.created_at INTO v_raw_status, v_room_created
          FROM public.raid_rooms rr WHERE upper(rr.room_code) = v_room_code
          ORDER BY rr.created_at DESC LIMIT 1;
        END IF;
      END IF;
    ELSIF v_mode IN ('arena3d', 'arena') THEN
      IF to_regclass('public.arena_2d_sessions') IS NOT NULL AND v_room_id IS NOT NULL THEN
        SELECT s.status, s.created_at INTO v_raw_status, v_room_created
        FROM public.arena_2d_sessions s WHERE s.room_id = v_room_id;
      END IF;
      IF v_raw_status IS NULL AND to_regclass('public.rooms') IS NOT NULL THEN
        IF v_room_id IS NOT NULL THEN
          SELECT r.status, r.created_at INTO v_raw_status, v_room_created
          FROM public.rooms r WHERE r.id = v_room_id;
        ELSIF v_room_code <> '' THEN
          SELECT r.status, r.created_at INTO v_raw_status, v_room_created
          FROM public.rooms r WHERE upper(r.invite_code) = v_room_code
          ORDER BY r.created_at DESC LIMIT 1;
        END IF;
      END IF;
    ELSE
      IF to_regclass('public.rooms') IS NOT NULL THEN
        IF v_room_id IS NOT NULL THEN
          SELECT r.status, r.created_at INTO v_raw_status, v_room_created
          FROM public.rooms r WHERE r.id = v_room_id;
        ELSIF v_room_code <> '' THEN
          SELECT r.status, r.created_at INTO v_raw_status, v_room_created
          FROM public.rooms r WHERE upper(r.invite_code) = v_room_code
          ORDER BY r.created_at DESC LIMIT 1;
        END IF;
      END IF;
    END IF;

    v_raw_status := lower(COALESCE(v_raw_status, 'missing'));

    IF v_raw_status IN ('missing', 'closed', 'cancelled', 'expired', 'completed', 'finished', 'failed', 'abandoned') THEN
      v_state := 'closed';
    ELSIF v_raw_status = 'waiting' AND COALESCE(v_room_created, v_msg.created_at) < now() - INTERVAL '2 hours' THEN
      v_state := 'closed';
      v_raw_status := 'expired';
    ELSIF v_raw_status IN ('active', 'in_draft', 'in_auction', 'in_battle', 'pre_auction', 'playing') THEN
      v_state := 'in_progress';
    ELSE
      v_state := 'open';
    END IF;

    v_result := v_result || jsonb_build_object(
      v_msg.id::TEXT,
      jsonb_build_object('state', v_state, 'raw_status', v_raw_status)
    );
  END LOOP;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_chat_invite_room_statuses_rpc(UUID[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_chat_invite_room_statuses_rpc(UUID[]) TO authenticated, service_role;
