-- ============================================================================
-- Migration 040: PokéExchange Global Trading Hub & Enhanced PokéBox Modification
-- Extends caught_pokemon with nickname/tags/notes/trade_locked/shiny/original_trainer,
-- adds Direct Trade Rooms, Global Trade Station (GTS), Wonder Trade Pool,
-- Trade History Ledger, RLS policies, and atomic PostgreSQL RPCs.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Extend caught_pokemon with full Trainer Care & Trade Safety columns
ALTER TABLE IF EXISTS public.caught_pokemon
  ADD COLUMN IF NOT EXISTS tags TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS notes TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS trade_locked BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_shiny BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS original_trainer TEXT;

-- 2. Direct 1v1 Friend Trade Rooms
CREATE TABLE IF NOT EXISTS public.pokeexchange_rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invite_code TEXT NOT NULL UNIQUE,
  host_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  guest_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  host_display_name TEXT NOT NULL DEFAULT 'Trainer',
  guest_display_name TEXT,
  host_pokemon_id UUID REFERENCES public.caught_pokemon(id) ON DELETE SET NULL,
  guest_pokemon_id UUID REFERENCES public.caught_pokemon(id) ON DELETE SET NULL,
  host_pokemon_snapshot JSONB,
  guest_pokemon_snapshot JSONB,
  host_locked BOOLEAN NOT NULL DEFAULT false,
  guest_locked BOOLEAN NOT NULL DEFAULT false,
  host_confirmed BOOLEAN NOT NULL DEFAULT false,
  guest_confirmed BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'negotiating', 'completed', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pokeexchange_rooms_code
  ON public.pokeexchange_rooms (invite_code);

-- 3. Global Trade Station (GTS) Listings
CREATE TABLE IF NOT EXISTS public.pokeexchange_gts_listings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  seller_display_name TEXT NOT NULL DEFAULT 'Trainer',
  offered_caught_id UUID NOT NULL REFERENCES public.caught_pokemon(id) ON DELETE CASCADE,
  offered_snapshot JSONB NOT NULL,
  wanted_species_id INTEGER,
  wanted_species_name TEXT,
  wanted_type TEXT,
  wanted_min_cp INTEGER NOT NULL DEFAULT 0 CHECK (wanted_min_cp >= 0),
  note TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'completed', 'cancelled')),
  buyer_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_pokeexchange_gts_open
  ON public.pokeexchange_gts_listings (status, created_at DESC);

-- 4. Wonder Trade Blind Pool
CREATE TABLE IF NOT EXISTS public.pokeexchange_wonder_pool (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  depositor_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  depositor_name TEXT NOT NULL DEFAULT 'Trainer',
  pokemon_snapshot JSONB NOT NULL,
  claimed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'claimed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pokeexchange_wonder_avail
  ON public.pokeexchange_wonder_pool (status, created_at ASC);

-- 5. Complete Trade History Ledger
CREATE TABLE IF NOT EXISTS public.pokeexchange_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  partner_name TEXT NOT NULL DEFAULT 'Trainer',
  trade_mode TEXT NOT NULL CHECK (trade_mode IN ('direct', 'gts', 'wonder')),
  sent_pokemon JSONB NOT NULL,
  received_pokemon JSONB NOT NULL,
  evolved_into TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pokeexchange_history_user
  ON public.pokeexchange_history (user_id, created_at DESC);

-- Enable Row Level Security
ALTER TABLE public.pokeexchange_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pokeexchange_gts_listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pokeexchange_wonder_pool ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pokeexchange_history ENABLE ROW LEVEL SECURITY;

-- Policies
DROP POLICY IF EXISTS "Participants can view trade rooms" ON public.pokeexchange_rooms;
CREATE POLICY "Participants can view trade rooms"
  ON public.pokeexchange_rooms FOR SELECT
  USING (auth.uid() = host_user_id OR auth.uid() = guest_user_id OR status = 'waiting');

DROP POLICY IF EXISTS "Host can create trade rooms" ON public.pokeexchange_rooms;
CREATE POLICY "Host can create trade rooms"
  ON public.pokeexchange_rooms FOR INSERT
  WITH CHECK (auth.uid() = host_user_id);

DROP POLICY IF EXISTS "Participants can update trade rooms" ON public.pokeexchange_rooms;
CREATE POLICY "Participants can update trade rooms"
  ON public.pokeexchange_rooms FOR UPDATE
  USING (auth.uid() = host_user_id OR auth.uid() = guest_user_id OR (guest_user_id IS NULL AND status = 'waiting'));

DROP POLICY IF EXISTS "Anyone can view open GTS listings" ON public.pokeexchange_gts_listings;
CREATE POLICY "Anyone can view open GTS listings"
  ON public.pokeexchange_gts_listings FOR SELECT
  USING (status = 'open' OR auth.uid() = seller_user_id OR auth.uid() = buyer_user_id);

DROP POLICY IF EXISTS "Sellers can create GTS listings" ON public.pokeexchange_gts_listings;
CREATE POLICY "Sellers can create GTS listings"
  ON public.pokeexchange_gts_listings FOR INSERT
  WITH CHECK (auth.uid() = seller_user_id);

DROP POLICY IF EXISTS "Sellers can cancel own GTS listings" ON public.pokeexchange_gts_listings;
CREATE POLICY "Sellers can cancel own GTS listings"
  ON public.pokeexchange_gts_listings FOR UPDATE
  USING (auth.uid() = seller_user_id);

DROP POLICY IF EXISTS "Users can view own trade history" ON public.pokeexchange_history;
CREATE POLICY "Users can view own trade history"
  ON public.pokeexchange_history FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own trade history" ON public.pokeexchange_history;
CREATE POLICY "Users can insert own trade history"
  ON public.pokeexchange_history FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- 6. Atomic GTS Accept & Swap RPC (transfers ownership cleanly between both trainers)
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
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to complete GTS trades.';
  END IF;

  SELECT * INTO v_listing
  FROM public.pokeexchange_gts_listings
  WHERE id = p_listing_id AND status = 'open'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'This GTS listing is no longer available.';
  END IF;

  IF v_listing.seller_user_id = v_uid THEN
    RAISE EXCEPTION 'You cannot trade with your own GTS listing.';
  END IF;

  SELECT * INTO v_seller_mon
  FROM public.caught_pokemon
  WHERE id = v_listing.offered_caught_id AND user_id = v_listing.seller_user_id
  FOR UPDATE;

  SELECT * INTO v_buyer_mon
  FROM public.caught_pokemon
  WHERE id = p_buyer_caught_id AND user_id = v_uid
  FOR UPDATE;

  IF v_seller_mon.id IS NULL OR v_buyer_mon.id IS NULL THEN
    RAISE EXCEPTION 'One of the traded Pokémon could not be verified.';
  END IF;

  IF v_buyer_mon.trade_locked OR v_buyer_mon.is_favorite OR v_buyer_mon.in_squad THEN
    RAISE EXCEPTION 'Unlock and remove Pokémon from Active Squad before trading.';
  END IF;

  IF v_listing.wanted_species_id IS NOT NULL AND v_buyer_mon.species_id <> v_listing.wanted_species_id THEN
    RAISE EXCEPTION 'Your selected Pokémon does not match the requested species.';
  END IF;

  IF v_listing.wanted_type IS NOT NULL AND v_listing.wanted_type <> '' AND
     v_buyer_mon.primary_type <> lower(v_listing.wanted_type) AND
     COALESCE(v_buyer_mon.secondary_type, '') <> lower(v_listing.wanted_type) THEN
    RAISE EXCEPTION 'Your selected Pokémon does not match the requested elemental type.';
  END IF;

  IF v_buyer_mon.cp < v_listing.wanted_min_cp THEN
    RAISE EXCEPTION 'Your selected Pokémon CP is below the listing minimum.';
  END IF;

  -- Atomic ownership swap
  UPDATE public.caught_pokemon
  SET user_id = v_uid,
      in_squad = false,
      squad_slot = NULL,
      is_favorite = false,
      trade_locked = false,
      original_trainer = COALESCE(original_trainer, v_listing.seller_display_name)
  WHERE id = v_seller_mon.id;

  UPDATE public.caught_pokemon
  SET user_id = v_listing.seller_user_id,
      in_squad = false,
      squad_slot = NULL,
      is_favorite = false,
      trade_locked = false,
      original_trainer = COALESCE(original_trainer, p_buyer_name)
  WHERE id = v_buyer_mon.id;

  UPDATE public.pokeexchange_gts_listings
  SET status = 'completed',
      buyer_user_id = v_uid,
      completed_at = now()
  WHERE id = v_listing.id;

  -- Record trade history for both trainers
  INSERT INTO public.pokeexchange_history (user_id, partner_name, trade_mode, sent_pokemon, received_pokemon)
  VALUES
    (v_uid, v_listing.seller_display_name, 'gts', to_jsonb(v_buyer_mon), to_jsonb(v_seller_mon)),
    (v_listing.seller_user_id, p_buyer_name, 'gts', to_jsonb(v_seller_mon), to_jsonb(v_buyer_mon));

  RETURN jsonb_build_object(
    'ok', true,
    'received', to_jsonb(v_seller_mon),
    'sent', to_jsonb(v_buyer_mon)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.accept_pokeexchange_gts_listing(UUID, UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.accept_pokeexchange_gts_listing(UUID, UUID, TEXT) TO authenticated;

-- 7. Atomic Direct 1v1 Room Finalize Swap RPC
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

  IF v_room.status = 'completed' THEN
    RETURN jsonb_build_object('ok', true, 'already_completed', true);
  END IF;

  IF NOT (v_room.host_locked AND v_room.guest_locked AND v_room.host_confirmed AND v_room.guest_confirmed) THEN
    RETURN jsonb_build_object('ok', false, 'waiting_confirmation', true);
  END IF;

  SELECT * INTO v_host_mon FROM public.caught_pokemon WHERE id = v_room.host_pokemon_id AND user_id = v_room.host_user_id FOR UPDATE;
  SELECT * INTO v_guest_mon FROM public.caught_pokemon WHERE id = v_room.guest_pokemon_id AND user_id = v_room.guest_user_id FOR UPDATE;

  IF v_host_mon.id IS NULL OR v_guest_mon.id IS NULL THEN
    RAISE EXCEPTION 'Both trainers must select a valid unlocked Pokémon.';
  END IF;

  UPDATE public.caught_pokemon
  SET user_id = v_room.guest_user_id,
      in_squad = false,
      squad_slot = NULL,
      is_favorite = false,
      trade_locked = false,
      original_trainer = COALESCE(original_trainer, v_room.host_display_name)
  WHERE id = v_host_mon.id;

  UPDATE public.caught_pokemon
  SET user_id = v_room.host_user_id,
      in_squad = false,
      squad_slot = NULL,
      is_favorite = false,
      trade_locked = false,
      original_trainer = COALESCE(original_trainer, COALESCE(v_room.guest_display_name, 'Trainer'))
  WHERE id = v_guest_mon.id;

  UPDATE public.pokeexchange_rooms
  SET status = 'completed',
      updated_at = now()
  WHERE id = v_room.id;

  INSERT INTO public.pokeexchange_history (user_id, partner_name, trade_mode, sent_pokemon, received_pokemon)
  VALUES
    (v_room.host_user_id, COALESCE(v_room.guest_display_name, 'Trainer'), 'direct', to_jsonb(v_host_mon), to_jsonb(v_guest_mon)),
    (v_room.guest_user_id, v_room.host_display_name, 'direct', to_jsonb(v_guest_mon), to_jsonb(v_host_mon));

  RETURN jsonb_build_object(
    'ok', true,
    'host_received', to_jsonb(v_guest_mon),
    'guest_received', to_jsonb(v_host_mon)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.finalize_pokeexchange_direct_trade(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.finalize_pokeexchange_direct_trade(UUID) TO authenticated;
