-- ============================================================================
-- Migration 043: PokéExchange Global GTS Cross-Account RLS Hardening,
-- Server-Side Ownership Enforcement, Wonder Pool RLS, and Supabase Realtime.
-- ============================================================================

-- 1. Prevent duplicate open listings for the exact same caught Pokémon instance
CREATE UNIQUE INDEX IF NOT EXISTS idx_pokeexchange_gts_unique_open_pokemon
  ON public.pokeexchange_gts_listings (offered_caught_id)
  WHERE status = 'open';

-- 2. Harden RLS policies on public.pokeexchange_gts_listings
ALTER TABLE public.pokeexchange_gts_listings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can view open GTS listings" ON public.pokeexchange_gts_listings;
CREATE POLICY "Anyone can view open GTS listings"
  ON public.pokeexchange_gts_listings FOR SELECT
  USING (
    status = 'open'
    OR auth.uid() = seller_user_id
    OR auth.uid() = buyer_user_id
  );

DROP POLICY IF EXISTS "Sellers can create GTS listings" ON public.pokeexchange_gts_listings;
CREATE POLICY "Sellers can create GTS listings"
  ON public.pokeexchange_gts_listings FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = seller_user_id
    AND status = 'open'
    AND buyer_user_id IS NULL
    AND EXISTS (
      SELECT 1
      FROM public.caught_pokemon cp
      WHERE cp.id = offered_caught_id
        AND cp.user_id = auth.uid()
        AND NOT cp.in_squad
        AND NOT cp.is_favorite
        AND NOT cp.trade_locked
    )
  );

DROP POLICY IF EXISTS "Sellers can cancel own GTS listings" ON public.pokeexchange_gts_listings;
CREATE POLICY "Sellers can cancel own GTS listings"
  ON public.pokeexchange_gts_listings FOR UPDATE
  TO authenticated
  USING (auth.uid() = seller_user_id AND status = 'open')
  WITH CHECK (
    auth.uid() = seller_user_id
    AND status IN ('open', 'cancelled')
    AND buyer_user_id IS NULL
  );

DROP POLICY IF EXISTS "Sellers can delete own open GTS listings" ON public.pokeexchange_gts_listings;
CREATE POLICY "Sellers can delete own open GTS listings"
  ON public.pokeexchange_gts_listings FOR DELETE
  TO authenticated
  USING (auth.uid() = seller_user_id AND status IN ('open', 'cancelled'));

-- 3. Add missing RLS policies for public.pokeexchange_wonder_pool
ALTER TABLE public.pokeexchange_wonder_pool ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can view available wonder pool" ON public.pokeexchange_wonder_pool;
CREATE POLICY "Authenticated users can view available wonder pool"
  ON public.pokeexchange_wonder_pool FOR SELECT
  TO authenticated
  USING (status = 'available' OR auth.uid() = depositor_user_id OR auth.uid() = claimed_by);

DROP POLICY IF EXISTS "Authenticated users can deposit into wonder pool" ON public.pokeexchange_wonder_pool;
CREATE POLICY "Authenticated users can deposit into wonder pool"
  ON public.pokeexchange_wonder_pool FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = depositor_user_id AND status = 'available');

DROP POLICY IF EXISTS "Authenticated users can claim available wonder pool entry" ON public.pokeexchange_wonder_pool;
CREATE POLICY "Authenticated users can claim available wonder pool entry"
  ON public.pokeexchange_wonder_pool FOR UPDATE
  TO authenticated
  USING (status = 'available' AND auth.uid() <> depositor_user_id)
  WITH CHECK (status = 'claimed' AND auth.uid() = claimed_by);

-- 4. Enable Supabase Realtime events for GTS listings and Direct 1v1 rooms
-- (Realtime automatically enforces row-level SELECT policies for each subscriber)
ALTER TABLE public.pokeexchange_gts_listings REPLICA IDENTITY FULL;
ALTER TABLE public.pokeexchange_rooms REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'pokeexchange_gts_listings'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.pokeexchange_gts_listings;
    END IF;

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
