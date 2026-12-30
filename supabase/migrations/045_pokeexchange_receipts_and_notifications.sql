-- ============================================================================
-- Migration 045: PokéExchange Trade Receipts & Realtime Notifications System
-- Extends pokeexchange_history with transaction IDs, instance IDs & idempotency,
-- creates pokeexchange_notifications with strict RLS & Realtime delivery, and
-- upgrades server-authoritative GTS & Direct 1v1 RPCs to atomically transfer
-- ownership, prevent double-transfers, and emit receipts + notifications for
-- BOTH trainers inside the same database transaction.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Extend public.pokeexchange_history (preserving all existing rows)
ALTER TABLE IF EXISTS public.pokeexchange_history
  ADD COLUMN IF NOT EXISTS transaction_id UUID NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS source_trade_ref TEXT,
  ADD COLUMN IF NOT EXISTS trainer_name TEXT NOT NULL DEFAULT 'Trainer',
  ADD COLUMN IF NOT EXISTS partner_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS sent_pokemon_id UUID,
  ADD COLUMN IF NOT EXISTS received_pokemon_id UUID,
  ADD COLUMN IF NOT EXISTS evolved_from TEXT,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'completed';

CREATE INDEX IF NOT EXISTS idx_pokeexchange_history_tx
  ON public.pokeexchange_history (transaction_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_pokeexchange_history_idempotent
  ON public.pokeexchange_history (user_id, source_trade_ref)
  WHERE source_trade_ref IS NOT NULL;

-- Ensure strict RLS on pokeexchange_history (users only see their own trade receipts)
ALTER TABLE public.pokeexchange_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own trade history" ON public.pokeexchange_history;
CREATE POLICY "Users can view own trade history"
  ON public.pokeexchange_history FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own trade history" ON public.pokeexchange_history;
CREATE POLICY "Users can insert own trade history"
  ON public.pokeexchange_history FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id AND trade_mode = 'wonder');

-- 2. Create public.pokeexchange_notifications table
CREATE TABLE IF NOT EXISTS public.pokeexchange_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  receipt_id UUID REFERENCES public.pokeexchange_history(id) ON DELETE CASCADE,
  transaction_id UUID NOT NULL,
  source_trade_ref TEXT NOT NULL,
  notification_type TEXT NOT NULL DEFAULT 'trade_completed'
    CHECK (notification_type IN ('trade_completed')),
  trade_mode TEXT NOT NULL CHECK (trade_mode IN ('gts', 'direct', 'wonder')),
  trainer_name TEXT NOT NULL DEFAULT 'Trainer',
  partner_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  partner_name TEXT NOT NULL DEFAULT 'Trainer',
  sent_pokemon_id UUID,
  received_pokemon_id UUID,
  sent_pokemon JSONB NOT NULL,
  received_pokemon JSONB NOT NULL,
  evolved_from TEXT,
  evolved_into TEXT,
  is_read BOOLEAN NOT NULL DEFAULT false,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_pokeexchange_notif_user_ref UNIQUE (user_id, source_trade_ref)
);

CREATE INDEX IF NOT EXISTS idx_pokeexchange_notif_user_created
  ON public.pokeexchange_notifications (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_pokeexchange_notif_user_unread
  ON public.pokeexchange_notifications (user_id, is_read)
  WHERE is_read = false;

ALTER TABLE public.pokeexchange_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own trade notifications" ON public.pokeexchange_notifications;
CREATE POLICY "Users can view own trade notifications"
  ON public.pokeexchange_notifications FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can mark own trade notifications read" ON public.pokeexchange_notifications;
CREATE POLICY "Users can mark own trade notifications read"
  ON public.pokeexchange_notifications FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own wonder trade notifications" ON public.pokeexchange_notifications;
CREATE POLICY "Users can insert own wonder trade notifications"
  ON public.pokeexchange_notifications FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id AND trade_mode = 'wonder');

-- 3. Server-Authoritative Atomic GTS Accept & Swap RPC (with Receipts + Both-Trainer Notifications)
CREATE OR REPLACE FUNCTION public.accept_pokeexchange_gts_listing(
  p_listing_id UUID,
  p_buyer_caught_id UUID,
  p_buyer_name TEXT DEFAULT 'Trainer'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_listing public.pokeexchange_gts_listings%ROWTYPE;
  v_seller_mon public.caught_pokemon%ROWTYPE;
  v_buyer_mon public.caught_pokemon%ROWTYPE;
  v_tx_id UUID := gen_random_uuid();
  v_ref TEXT;
  v_buyer_receipt_id UUID;
  v_seller_receipt_id UUID;
  v_buyer_clean_name TEXT := coalesce(nullif(trim(p_buyer_name), ''), 'Trainer');
  v_seller_clean_name TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to complete GTS trades.';
  END IF;

  -- Lock listing row so two buyers can never complete the same listing twice
  SELECT * INTO v_listing
  FROM public.pokeexchange_gts_listings
  WHERE id = p_listing_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'This GTS listing does not exist.';
  END IF;

  IF v_listing.status <> 'open' THEN
    RAISE EXCEPTION 'This GTS listing is no longer available.';
  END IF;

  IF v_listing.seller_user_id = v_uid THEN
    RAISE EXCEPTION 'You cannot trade with your own GTS listing.';
  END IF;

  v_seller_clean_name := coalesce(nullif(trim(v_listing.seller_display_name), ''), 'Trainer');
  v_ref := 'gts:' || v_listing.id::TEXT;

  -- Lock BOTH Pokémon rows in deterministic UUID order to avoid deadlocks and double-transfers
  IF v_listing.offered_caught_id < p_buyer_caught_id THEN
    SELECT * INTO v_seller_mon
    FROM public.caught_pokemon
    WHERE id = v_listing.offered_caught_id AND user_id = v_listing.seller_user_id
    FOR UPDATE;

    SELECT * INTO v_buyer_mon
    FROM public.caught_pokemon
    WHERE id = p_buyer_caught_id AND user_id = v_uid
    FOR UPDATE;
  ELSE
    SELECT * INTO v_buyer_mon
    FROM public.caught_pokemon
    WHERE id = p_buyer_caught_id AND user_id = v_uid
    FOR UPDATE;

    SELECT * INTO v_seller_mon
    FROM public.caught_pokemon
    WHERE id = v_listing.offered_caught_id AND user_id = v_listing.seller_user_id
    FOR UPDATE;
  END IF;

  IF v_seller_mon.id IS NULL THEN
    RAISE EXCEPTION 'The seller no longer owns this Pokémon.';
  END IF;

  IF v_buyer_mon.id IS NULL THEN
    RAISE EXCEPTION 'Your selected Pokémon could not be verified as owned by your account.';
  END IF;

  IF v_buyer_mon.id = v_seller_mon.id THEN
    RAISE EXCEPTION 'Cannot trade the exact same Pokémon instance.';
  END IF;

  IF v_seller_mon.trade_locked OR v_seller_mon.is_favorite OR v_seller_mon.in_squad THEN
    RAISE EXCEPTION 'The listed Pokémon is currently locked or in an Active Squad.';
  END IF;

  IF v_buyer_mon.trade_locked OR v_buyer_mon.is_favorite OR v_buyer_mon.in_squad THEN
    RAISE EXCEPTION 'Unlock and remove your Pokémon from Active Squad before trading.';
  END IF;

  IF v_listing.wanted_species_id IS NOT NULL AND v_buyer_mon.species_id <> v_listing.wanted_species_id THEN
    RAISE EXCEPTION 'Your selected Pokémon does not match the requested species.';
  END IF;

  IF v_listing.wanted_type IS NOT NULL AND v_listing.wanted_type <> '' AND
     lower(v_buyer_mon.primary_type) <> lower(v_listing.wanted_type) AND
     lower(coalesce(v_buyer_mon.secondary_type, '')) <> lower(v_listing.wanted_type) THEN
    RAISE EXCEPTION 'Your selected Pokémon does not match the requested elemental type.';
  END IF;

  IF v_buyer_mon.cp < v_listing.wanted_min_cp THEN
    RAISE EXCEPTION 'Your selected Pokémon CP is below the listing minimum.';
  END IF;

  -- Atomic ownership transfer
  UPDATE public.caught_pokemon
  SET user_id = v_uid,
      in_squad = false,
      squad_slot = NULL,
      is_favorite = false,
      trade_locked = false,
      original_trainer = coalesce(original_trainer, v_seller_clean_name)
  WHERE id = v_seller_mon.id;

  UPDATE public.caught_pokemon
  SET user_id = v_listing.seller_user_id,
      in_squad = false,
      squad_slot = NULL,
      is_favorite = false,
      trade_locked = false,
      original_trainer = coalesce(original_trainer, v_buyer_clean_name)
  WHERE id = v_buyer_mon.id;

  -- Complete the target listing and cancel any other open listings referencing either swapped Pokémon
  UPDATE public.pokeexchange_gts_listings
  SET status = 'completed',
      buyer_user_id = v_uid,
      completed_at = now()
  WHERE id = v_listing.id;

  UPDATE public.pokeexchange_gts_listings
  SET status = 'cancelled'
  WHERE id <> v_listing.id
    AND status = 'open'
    AND offered_caught_id IN (v_seller_mon.id, v_buyer_mon.id);

  -- Record authoritative Trade Receipts for BOTH trainers (idempotent via source_trade_ref)
  INSERT INTO public.pokeexchange_history (
    user_id, transaction_id, source_trade_ref, trainer_name, partner_user_id, partner_name,
    trade_mode, sent_pokemon_id, received_pokemon_id, sent_pokemon, received_pokemon, status
  )
  VALUES (
    v_uid, v_tx_id, v_ref, v_buyer_clean_name, v_listing.seller_user_id, v_seller_clean_name,
    'gts', v_buyer_mon.id, v_seller_mon.id, to_jsonb(v_buyer_mon), to_jsonb(v_seller_mon), 'completed'
  )
  ON CONFLICT (user_id, source_trade_ref) WHERE source_trade_ref IS NOT NULL DO NOTHING
  RETURNING id INTO v_buyer_receipt_id;

  INSERT INTO public.pokeexchange_history (
    user_id, transaction_id, source_trade_ref, trainer_name, partner_user_id, partner_name,
    trade_mode, sent_pokemon_id, received_pokemon_id, sent_pokemon, received_pokemon, status
  )
  VALUES (
    v_listing.seller_user_id, v_tx_id, v_ref, v_seller_clean_name, v_uid, v_buyer_clean_name,
    'gts', v_seller_mon.id, v_buyer_mon.id, to_jsonb(v_seller_mon), to_jsonb(v_buyer_mon), 'completed'
  )
  ON CONFLICT (user_id, source_trade_ref) WHERE source_trade_ref IS NOT NULL DO NOTHING
  RETURNING id INTO v_seller_receipt_id;

  -- Create Trade Completion Notifications for BOTH trainers (persisted for offline delivery + Realtime push)
  INSERT INTO public.pokeexchange_notifications (
    user_id, receipt_id, transaction_id, source_trade_ref, notification_type, trade_mode,
    trainer_name, partner_user_id, partner_name, sent_pokemon_id, received_pokemon_id,
    sent_pokemon, received_pokemon
  )
  VALUES (
    v_uid, v_buyer_receipt_id, v_tx_id, v_ref, 'trade_completed', 'gts',
    v_buyer_clean_name, v_listing.seller_user_id, v_seller_clean_name,
    v_buyer_mon.id, v_seller_mon.id, to_jsonb(v_buyer_mon), to_jsonb(v_seller_mon)
  )
  ON CONFLICT (user_id, source_trade_ref) DO NOTHING;

  INSERT INTO public.pokeexchange_notifications (
    user_id, receipt_id, transaction_id, source_trade_ref, notification_type, trade_mode,
    trainer_name, partner_user_id, partner_name, sent_pokemon_id, received_pokemon_id,
    sent_pokemon, received_pokemon
  )
  VALUES (
    v_listing.seller_user_id, v_seller_receipt_id, v_tx_id, v_ref, 'trade_completed', 'gts',
    v_seller_clean_name, v_uid, v_buyer_clean_name,
    v_seller_mon.id, v_buyer_mon.id, to_jsonb(v_seller_mon), to_jsonb(v_buyer_mon)
  )
  ON CONFLICT (user_id, source_trade_ref) DO NOTHING;

  RETURN jsonb_build_object(
    'ok', true,
    'transaction_id', v_tx_id,
    'receipt_id', v_buyer_receipt_id,
    'received', to_jsonb(v_seller_mon),
    'sent', to_jsonb(v_buyer_mon)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.accept_pokeexchange_gts_listing(UUID, UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.accept_pokeexchange_gts_listing(UUID, UUID, TEXT) TO authenticated;

-- 4. Server-Authoritative Atomic Direct 1v1 Room Finalize RPC (with Receipts + Notifications for BOTH trainers)
CREATE OR REPLACE FUNCTION public.finalize_pokeexchange_direct_trade(
  p_room_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.pokeexchange_rooms%ROWTYPE;
  v_host_mon public.caught_pokemon%ROWTYPE;
  v_guest_mon public.caught_pokemon%ROWTYPE;
  v_tx_id UUID := gen_random_uuid();
  v_ref TEXT;
  v_host_receipt_id UUID;
  v_guest_receipt_id UUID;
  v_existing_receipt_id UUID;
  v_existing_tx_id UUID;
  v_host_name TEXT;
  v_guest_name TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_room
  FROM public.pokeexchange_rooms
  WHERE id = p_room_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Trade room not found.';
  END IF;

  IF v_uid <> v_room.host_user_id AND v_uid <> v_room.guest_user_id THEN
    RAISE EXCEPTION 'Not a participant in this trade room.';
  END IF;

  v_ref := 'direct:' || v_room.id::TEXT;

  -- Idempotent return if partner already completed this exact room
  IF v_room.status = 'completed' THEN
    SELECT id, transaction_id INTO v_existing_receipt_id, v_existing_tx_id
    FROM public.pokeexchange_history
    WHERE user_id = v_uid AND source_trade_ref = v_ref
    LIMIT 1;

    RETURN jsonb_build_object(
      'ok', true,
      'already_completed', true,
      'transaction_id', v_existing_tx_id,
      'receipt_id', v_existing_receipt_id
    );
  END IF;

  IF NOT (v_room.host_locked AND v_room.guest_locked AND v_room.host_confirmed AND v_room.guest_confirmed) THEN
    RETURN jsonb_build_object('ok', false, 'waiting_confirmation', true);
  END IF;

  -- Lock both Pokémon in deterministic UUID order
  IF v_room.host_pokemon_id < v_room.guest_pokemon_id THEN
    SELECT * INTO v_host_mon FROM public.caught_pokemon WHERE id = v_room.host_pokemon_id AND user_id = v_room.host_user_id FOR UPDATE;
    SELECT * INTO v_guest_mon FROM public.caught_pokemon WHERE id = v_room.guest_pokemon_id AND user_id = v_room.guest_user_id FOR UPDATE;
  ELSE
    SELECT * INTO v_guest_mon FROM public.caught_pokemon WHERE id = v_room.guest_pokemon_id AND user_id = v_room.guest_user_id FOR UPDATE;
    SELECT * INTO v_host_mon FROM public.caught_pokemon WHERE id = v_room.host_pokemon_id AND user_id = v_room.host_user_id FOR UPDATE;
  END IF;

  IF v_host_mon.id IS NULL OR v_guest_mon.id IS NULL THEN
    RAISE EXCEPTION 'Both trainers must select a valid owned Pokémon.';
  END IF;

  IF v_host_mon.id = v_guest_mon.id THEN
    RAISE EXCEPTION 'Cannot trade the exact same Pokémon instance.';
  END IF;

  IF v_host_mon.trade_locked OR v_host_mon.is_favorite OR v_host_mon.in_squad OR
     v_guest_mon.trade_locked OR v_guest_mon.is_favorite OR v_guest_mon.in_squad THEN
    RAISE EXCEPTION 'Both Pokémon must be unlocked and outside Active Squad.';
  END IF;

  v_host_name := coalesce(nullif(trim(v_room.host_display_name), ''), 'Trainer');
  v_guest_name := coalesce(nullif(trim(v_room.guest_display_name), ''), 'Trainer');

  -- Atomic ownership transfer
  UPDATE public.caught_pokemon
  SET user_id = v_room.guest_user_id,
      in_squad = false,
      squad_slot = NULL,
      is_favorite = false,
      trade_locked = false,
      original_trainer = coalesce(original_trainer, v_host_name)
  WHERE id = v_host_mon.id;

  UPDATE public.caught_pokemon
  SET user_id = v_room.host_user_id,
      in_squad = false,
      squad_slot = NULL,
      is_favorite = false,
      trade_locked = false,
      original_trainer = coalesce(original_trainer, v_guest_name)
  WHERE id = v_guest_mon.id;

  UPDATE public.pokeexchange_rooms
  SET status = 'completed',
      updated_at = now()
  WHERE id = v_room.id;

  -- Cancel any open GTS listings referencing either swapped Pokémon so double-transfer is impossible
  UPDATE public.pokeexchange_gts_listings
  SET status = 'cancelled'
  WHERE status = 'open'
    AND offered_caught_id IN (v_host_mon.id, v_guest_mon.id);

  -- Record authoritative Trade Receipts for BOTH host & guest
  INSERT INTO public.pokeexchange_history (
    user_id, transaction_id, source_trade_ref, trainer_name, partner_user_id, partner_name,
    trade_mode, sent_pokemon_id, received_pokemon_id, sent_pokemon, received_pokemon, status
  )
  VALUES (
    v_room.host_user_id, v_tx_id, v_ref, v_host_name, v_room.guest_user_id, v_guest_name,
    'direct', v_host_mon.id, v_guest_mon.id, to_jsonb(v_host_mon), to_jsonb(v_guest_mon), 'completed'
  )
  ON CONFLICT (user_id, source_trade_ref) WHERE source_trade_ref IS NOT NULL DO NOTHING
  RETURNING id INTO v_host_receipt_id;

  INSERT INTO public.pokeexchange_history (
    user_id, transaction_id, source_trade_ref, trainer_name, partner_user_id, partner_name,
    trade_mode, sent_pokemon_id, received_pokemon_id, sent_pokemon, received_pokemon, status
  )
  VALUES (
    v_room.guest_user_id, v_tx_id, v_ref, v_guest_name, v_room.host_user_id, v_host_name,
    'direct', v_guest_mon.id, v_host_mon.id, to_jsonb(v_guest_mon), to_jsonb(v_host_mon), 'completed'
  )
  ON CONFLICT (user_id, source_trade_ref) WHERE source_trade_ref IS NOT NULL DO NOTHING
  RETURNING id INTO v_guest_receipt_id;

  -- Create Trade Completion Notifications for BOTH trainers
  INSERT INTO public.pokeexchange_notifications (
    user_id, receipt_id, transaction_id, source_trade_ref, notification_type, trade_mode,
    trainer_name, partner_user_id, partner_name, sent_pokemon_id, received_pokemon_id,
    sent_pokemon, received_pokemon
  )
  VALUES (
    v_room.host_user_id, v_host_receipt_id, v_tx_id, v_ref, 'trade_completed', 'direct',
    v_host_name, v_room.guest_user_id, v_guest_name,
    v_host_mon.id, v_guest_mon.id, to_jsonb(v_host_mon), to_jsonb(v_guest_mon)
  )
  ON CONFLICT (user_id, source_trade_ref) DO NOTHING;

  INSERT INTO public.pokeexchange_notifications (
    user_id, receipt_id, transaction_id, source_trade_ref, notification_type, trade_mode,
    trainer_name, partner_user_id, partner_name, sent_pokemon_id, received_pokemon_id,
    sent_pokemon, received_pokemon
  )
  VALUES (
    v_room.guest_user_id, v_guest_receipt_id, v_tx_id, v_ref, 'trade_completed', 'direct',
    v_guest_name, v_room.host_user_id, v_host_name,
    v_guest_mon.id, v_host_mon.id, to_jsonb(v_guest_mon), to_jsonb(v_host_mon)
  )
  ON CONFLICT (user_id, source_trade_ref) DO NOTHING;

  RETURN jsonb_build_object(
    'ok', true,
    'transaction_id', v_tx_id,
    'receipt_id', CASE WHEN v_uid = v_room.host_user_id THEN v_host_receipt_id ELSE v_guest_receipt_id END,
    'host_received', to_jsonb(v_guest_mon),
    'guest_received', to_jsonb(v_host_mon)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.finalize_pokeexchange_direct_trade(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.finalize_pokeexchange_direct_trade(UUID) TO authenticated;

-- 5. Sync evolved species metadata onto the caller's own receipt & notification after Trade Evolution
CREATE OR REPLACE FUNCTION public.sync_trade_receipt_evolution(
  p_receipt_id UUID,
  p_evolved_from TEXT,
  p_evolved_into TEXT,
  p_evolved_snapshot JSONB
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL OR p_receipt_id IS NULL THEN
    RETURN false;
  END IF;

  UPDATE public.pokeexchange_history
  SET evolved_from = p_evolved_from,
      evolved_into = p_evolved_into,
      received_pokemon = coalesce(p_evolved_snapshot, received_pokemon)
  WHERE id = p_receipt_id AND user_id = v_uid;

  UPDATE public.pokeexchange_notifications
  SET evolved_from = p_evolved_from,
      evolved_into = p_evolved_into,
      received_pokemon = coalesce(p_evolved_snapshot, received_pokemon)
  WHERE receipt_id = p_receipt_id AND user_id = v_uid;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_trade_receipt_evolution(UUID, TEXT, TEXT, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.sync_trade_receipt_evolution(UUID, TEXT, TEXT, JSONB) TO authenticated;

-- 6. Enable Supabase Realtime for Trade Notifications & Receipts (enforcing SELECT RLS per subscriber)
ALTER TABLE public.pokeexchange_notifications REPLICA IDENTITY FULL;
ALTER TABLE public.pokeexchange_history REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'pokeexchange_notifications'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.pokeexchange_notifications;
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'pokeexchange_history'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.pokeexchange_history;
    END IF;
  END IF;
END
$$;
