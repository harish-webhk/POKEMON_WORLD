-- ============================================================================
-- Migration 044: PokéExchange Direct 1v1 Link Room Cross-Account Join Fix,
-- Code Normalization RPC, Clear Error States, RLS Hardening, and Realtime.
-- ============================================================================

-- 1. Ensure RLS allows authenticated trainers to look up rooms by invite_code
--    and join open waiting rooms across different Google / Supabase accounts.
ALTER TABLE public.pokeexchange_rooms ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Participants can view trade rooms" ON public.pokeexchange_rooms;
CREATE POLICY "Participants can view trade rooms"
  ON public.pokeexchange_rooms FOR SELECT
  TO authenticated
  USING (
    auth.uid() = host_user_id
    OR auth.uid() = guest_user_id
    OR status IN ('waiting', 'negotiating')
  );

DROP POLICY IF EXISTS "Host can create trade rooms" ON public.pokeexchange_rooms;
CREATE POLICY "Host can create trade rooms"
  ON public.pokeexchange_rooms FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = host_user_id
    AND status = 'waiting'
  );

DROP POLICY IF EXISTS "Participants can update trade rooms" ON public.pokeexchange_rooms;
CREATE POLICY "Participants can update trade rooms"
  ON public.pokeexchange_rooms FOR UPDATE
  TO authenticated
  USING (
    auth.uid() = host_user_id
    OR auth.uid() = guest_user_id
    OR (guest_user_id IS NULL AND status = 'waiting')
  )
  WITH CHECK (
    auth.uid() = host_user_id
    OR auth.uid() = guest_user_id
  );

-- 2. Atomic, normalized cross-account room join RPC with explicit error states
CREATE OR REPLACE FUNCTION public.join_pokeexchange_direct_room(
  p_invite_code TEXT,
  p_guest_name TEXT DEFAULT 'Trainer'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_clean TEXT;
  v_canonical TEXT;
  v_room public.pokeexchange_rooms%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'AUTH_REQUIRED', 'error', 'Sign in with a Trainer account to join a 1v1 Link Room.');
  END IF;

  v_clean := upper(regexp_replace(coalesce(p_invite_code, ''), '[^A-Za-z0-9]', '', 'g'));
  IF left(v_clean, 5) = 'TRADE' THEN
    v_clean := substr(v_clean, 6);
  ELSIF left(v_clean, 4) = 'LINK' THEN
    v_clean := substr(v_clean, 5);
  END IF;

  IF length(v_clean) < 4 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_FORMAT', 'error', 'Enter a valid 4-character room code (e.g. TRADE-9KVY).');
  END IF;

  v_canonical := 'TRADE-' || left(v_clean, 4);

  SELECT * INTO v_room
  FROM public.pokeexchange_rooms
  WHERE upper(invite_code) IN (v_canonical, left(v_clean, 4))
  ORDER BY created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'error', format('Room code %s does not exist. Check the code with your partner.', v_canonical));
  END IF;

  IF v_room.status = 'cancelled' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'CANCELLED', 'error', format('Room %s was cancelled by the host.', v_room.invite_code));
  END IF;

  IF v_room.status = 'completed' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'COMPLETED', 'error', format('Room %s has already completed its trade.', v_room.invite_code));
  END IF;

  IF v_room.host_user_id = v_uid THEN
    RETURN jsonb_build_object('ok', true, 'room', to_jsonb(v_room));
  END IF;

  IF v_room.guest_user_id IS NOT NULL AND v_room.guest_user_id <> v_uid THEN
    RETURN jsonb_build_object('ok', false, 'code', 'ROOM_FULL', 'error', format('Room %s is already full (2/2 trainers connected).', v_room.invite_code));
  END IF;

  IF v_room.status = 'waiting' AND v_room.created_at < now() - interval '30 minutes' THEN
    UPDATE public.pokeexchange_rooms
    SET status = 'cancelled', updated_at = now()
    WHERE id = v_room.id;
    RETURN jsonb_build_object('ok', false, 'code', 'EXPIRED', 'error', format('Room %s has expired. Ask the host to generate a new code.', v_room.invite_code));
  END IF;

  UPDATE public.pokeexchange_rooms
  SET guest_user_id = v_uid,
      guest_display_name = coalesce(nullif(trim(p_guest_name), ''), 'Trainer'),
      status = 'negotiating',
      updated_at = now()
  WHERE id = v_room.id
  RETURNING * INTO v_room;

  RETURN jsonb_build_object('ok', true, 'room', to_jsonb(v_room));
END;
$$;

REVOKE ALL ON FUNCTION public.join_pokeexchange_direct_room(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.join_pokeexchange_direct_room(TEXT, TEXT) TO authenticated;

-- 3. Ensure Realtime publication includes pokeexchange_rooms
ALTER TABLE public.pokeexchange_rooms REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'pokeexchange_rooms'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.pokeexchange_rooms;
    END IF;
  END IF;
END
$$;
