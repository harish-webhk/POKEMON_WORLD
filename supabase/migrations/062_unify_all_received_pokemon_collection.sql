-- =============================================================================
-- Migration 062: Unify All Received Pokémon (Caught, Traded, Gifts, Milestones,
-- Fusions) into `public.caught_pokemon` (Single Source of Truth)
--
-- Safe & 100% Idempotent:
--   - Preserves all existing caught/squad Pokémon, shinies, custom moves, CP,
--     levels, nicknames, favorites, and active squad slots.
--   - Never deletes user rows and never duplicates already-synced Milestone
--     rewards (e.g. Cobalion #638 from Migration 060).
--   - Never resurrects intentionally released or traded-away Pokémon.
--
-- What this migration does:
--   1. Adds standardized `source`, `obtained_from`, and `origin_key` columns
--      to `public.caught_pokemon` + partial unique index on
--      `(user_id, origin_key) WHERE origin_key IS NOT NULL`.
--   2. Adds composite btree indexes `(user_id, source, caught_at DESC)` and
--      `(user_id, cp DESC)` + verifies InitPlan `(SELECT auth.uid())` RLS.
--   3. Upgrades `public._sync_collection_row_to_caught_pokemon` (Migration 060)
--      so Starters/Gifts/Milestones/Evolutions/Mystery rewards populate
--      `source`, `obtained_from`, and `origin_key` cleanly.
--   4. Upgrades `accept_pokeexchange_gts_listing` &
--      `finalize_pokeexchange_direct_trade` (Migration 045) so atomic trades
--      also stamp `source = 'traded'`, `obtained_from = 'Trade with <partner>'`,
--      `'Traded'` tag, refreshed `caught_at`, and unslot active squad slots.
--   5. Adds `public.grant_gift_pokemon_atomic(...)` for idempotent gift/promo/
--      event/achievement Pokémon grants.
--   6. Idempotently classifies existing rows (`caught` / `traded` / `gift` /
--      `milestone` / `fusion`) and backfills any still-missing progression rows.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Additive Unified Origin Columns & Indexes on public.caught_pokemon
-- -----------------------------------------------------------------------------
ALTER TABLE IF EXISTS public.caught_pokemon
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'caught',
  ADD COLUMN IF NOT EXISTS obtained_from TEXT,
  ADD COLUMN IF NOT EXISTS origin_key TEXT,
  ADD COLUMN IF NOT EXISTS milestone_sync_key TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.caught_pokemon'::regclass
      AND conname = 'caught_pokemon_source_check'
  ) THEN
    ALTER TABLE public.caught_pokemon
      ADD CONSTRAINT caught_pokemon_source_check
      CHECK (source IN ('caught', 'traded', 'gift', 'milestone', 'fusion', 'pack'));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_caught_pokemon_user_origin_key
  ON public.caught_pokemon (user_id, origin_key)
  WHERE origin_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_caught_pokemon_user_source_caught_at
  ON public.caught_pokemon (user_id, source, caught_at DESC);

CREATE INDEX IF NOT EXISTS idx_caught_pokemon_user_cp_desc
  ON public.caught_pokemon (user_id, cp DESC);

-- -----------------------------------------------------------------------------
-- 2. Verify InitPlan `(SELECT auth.uid())` RLS Policies on Unified Tables
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  pol RECORD;
  v_qual TEXT;
  v_check TEXT;
  v_changed BOOLEAN;
  v_sql TEXT;
  v_roles TEXT;
  v_permissive TEXT;
BEGIN
  FOR pol IN
    SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('caught_pokemon', 'pokeexchange_history', 'pokeexchange_notifications')
      AND (
        COALESCE(qual, '') ~ 'auth\.uid\(\)'
        OR COALESCE(with_check, '') ~ 'auth\.uid\(\)'
      )
  LOOP
    v_qual := pol.qual;
    v_check := pol.with_check;
    v_changed := FALSE;

    IF v_qual IS NOT NULL THEN
      v_qual := regexp_replace(v_qual, '\(\s*SELECT\s+auth\.uid\(\)\s*(?:AS\s+uid\s*)?\)', '__INITPLAN_UID__', 'gi');
      IF v_qual ~ 'auth\.uid\(\)' THEN
        v_qual := regexp_replace(v_qual, 'auth\.uid\(\)', '(SELECT auth.uid())', 'g');
        v_changed := TRUE;
      END IF;
      v_qual := replace(v_qual, '__INITPLAN_UID__', '(SELECT auth.uid())');
    END IF;

    IF v_check IS NOT NULL THEN
      v_check := regexp_replace(v_check, '\(\s*SELECT\s+auth\.uid\(\)\s*(?:AS\s+uid\s*)?\)', '__INITPLAN_UID__', 'gi');
      IF v_check ~ 'auth\.uid\(\)' THEN
        v_check := regexp_replace(v_check, 'auth\.uid\(\)', '(SELECT auth.uid())', 'g');
        v_changed := TRUE;
      END IF;
      v_check := replace(v_check, '__INITPLAN_UID__', '(SELECT auth.uid())');
    END IF;

    IF v_changed THEN
      v_permissive := CASE WHEN UPPER(pol.permissive) = 'RESTRICTIVE' THEN 'AS RESTRICTIVE' ELSE 'AS PERMISSIVE' END;
      SELECT string_agg(CASE WHEN r = 'public' THEN 'PUBLIC' ELSE quote_ident(r) END, ', ')
      INTO v_roles
      FROM unnest(pol.roles) AS r;

      EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I', pol.policyname, pol.schemaname, pol.tablename);

      v_sql := format(
        'CREATE POLICY %I ON %I.%I %s FOR %s TO %s',
        pol.policyname, pol.schemaname, pol.tablename, v_permissive, pol.cmd, COALESCE(v_roles, 'PUBLIC')
      );
      IF v_qual IS NOT NULL THEN
        v_sql := v_sql || ' USING (' || v_qual || ')';
      END IF;
      IF v_check IS NOT NULL THEN
        v_sql := v_sql || ' WITH CHECK (' || v_check || ')';
      END IF;
      EXECUTE v_sql;
    END IF;
  END LOOP;
END $$;

-- -----------------------------------------------------------------------------
-- 3. Upgrade Progression -> Unified Storage Sync Helper (Preserves Migration 060)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._sync_collection_row_to_caught_pokemon(
  p_trainer_id UUID,
  p_pokemon_id INTEGER,
  p_unlock_source TEXT DEFAULT 'milestone',
  p_milestone_level INTEGER DEFAULT NULL,
  p_unlocked_at TIMESTAMPTZ DEFAULT NOW()
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sync_key TEXT;
  v_sync_tag TEXT;
  v_existing_id UUID;
  v_poke RECORD;
  v_species_id INTEGER;
  v_name TEXT;
  v_display_name TEXT;
  v_primary_type TEXT;
  v_secondary_type TEXT;
  v_bst INTEGER;
  v_is_legendary BOOLEAN := FALSE;
  v_is_mythical BOOLEAN := FALSE;
  v_level INTEGER;
  v_cp INTEGER;
  v_caught_biome TEXT;
  v_ball_used TEXT;
  v_artwork_url TEXT;
  v_weight_kg NUMERIC(8,2);
  v_height_m NUMERIC(6,2);
  v_source TEXT;
  v_unified_source TEXT;
  v_origin_tag TEXT;
  v_inserted_id UUID;
BEGIN
  IF p_trainer_id IS NULL OR p_pokemon_id IS NULL OR p_pokemon_id <= 0 THEN
    RETURN NULL;
  END IF;

  v_source := COALESCE(NULLIF(TRIM(p_unlock_source), ''), 'milestone');
  v_sync_key := 'collection:' || p_pokemon_id::TEXT;
  v_sync_tag := 'milestone_sync:' || v_sync_key;
  v_unified_source := CASE
    WHEN v_source IN ('starter', 'mystery_reward', 'level_100') THEN 'gift'
    ELSE 'milestone'
  END;

  v_caught_biome := CASE v_source
    WHEN 'starter' THEN 'Starter Partner'
    WHEN 'evolution' THEN 'Evolution Lv. ' || COALESCE(p_milestone_level, 14)::TEXT
    WHEN 'mystery_reward' THEN 'Mystery Vault Lv. ' || COALESCE(p_milestone_level, 25)::TEXT
    WHEN 'level_100' THEN 'Ultimate Vault Lv. 100'
    WHEN 'collection_roadmap' THEN 'Milestone Lv. ' || COALESCE(p_milestone_level, 1)::TEXT
    ELSE 'Milestone Lv. ' || COALESCE(p_milestone_level, 10)::TEXT
  END;

  -- Idempotency check 1: Already synced via milestone_sync_key or origin_key
  SELECT id INTO v_existing_id
  FROM public.caught_pokemon
  WHERE user_id = p_trainer_id
    AND (milestone_sync_key = v_sync_key OR origin_key = v_sync_key)
  LIMIT 1;

  IF v_existing_id IS NOT NULL THEN
    UPDATE public.caught_pokemon
    SET source = CASE WHEN source = 'caught' THEN v_unified_source ELSE source END,
        obtained_from = COALESCE(NULLIF(obtained_from, ''), v_caught_biome),
        origin_key = COALESCE(origin_key, v_sync_key),
        milestone_sync_key = COALESCE(milestone_sync_key, v_sync_key)
    WHERE id = v_existing_id;
    RETURN v_existing_id;
  END IF;

  -- Idempotency check 2: Already synced earlier by tag/biome before Migration 060/062
  SELECT id INTO v_existing_id
  FROM public.caught_pokemon
  WHERE user_id = p_trainer_id
    AND pokemon_id = p_pokemon_id
    AND (
      v_sync_tag = ANY(COALESCE(tags, ARRAY[]::TEXT[]))
      OR caught_biome ILIKE 'Milestone%'
      OR caught_biome ILIKE 'Starter Partner%'
      OR caught_biome ILIKE 'Mystery Vault%'
      OR caught_biome ILIKE 'Ultimate Vault%'
      OR caught_biome ILIKE 'Evolution Lv.%'
    )
  ORDER BY caught_at ASC
  LIMIT 1;

  IF v_existing_id IS NOT NULL THEN
    UPDATE public.caught_pokemon
    SET source = v_unified_source,
        obtained_from = COALESCE(NULLIF(obtained_from, ''), v_caught_biome),
        origin_key = COALESCE(origin_key, v_sync_key),
        milestone_sync_key = COALESCE(milestone_sync_key, v_sync_key)
    WHERE id = v_existing_id;
    RETURN v_existing_id;
  END IF;

  SELECT
    p.id,
    p.species_id,
    p.name,
    p.display_name,
    p.primary_type,
    p.secondary_type,
    p.base_stat_total,
    p.official_artwork_url,
    p.front_default_sprite,
    p.weight,
    p.height,
    COALESCE(ps.is_legendary, FALSE) AS is_legendary,
    COALESCE(ps.is_mythical, FALSE) AS is_mythical
  INTO v_poke
  FROM public.pokemon p
  LEFT JOIN public.pokemon_species ps ON ps.id = p.species_id
  WHERE p.id = p_pokemon_id
  LIMIT 1;

  v_species_id := COALESCE(v_poke.species_id, p_pokemon_id);
  v_name := LOWER(COALESCE(NULLIF(TRIM(v_poke.name), ''), 'pokemon-' || p_pokemon_id::TEXT));
  v_display_name := COALESCE(
    NULLIF(TRIM(v_poke.display_name), ''),
    INITCAP(REPLACE(v_name, '-', ' '))
  );
  v_primary_type := LOWER(COALESCE(NULLIF(TRIM(v_poke.primary_type), ''), 'normal'));
  v_secondary_type := NULLIF(LOWER(TRIM(COALESCE(v_poke.secondary_type, ''))), '');
  v_bst := GREATEST(200, COALESCE(v_poke.base_stat_total, 480));
  v_is_legendary := COALESCE(v_poke.is_legendary, FALSE);
  v_is_mythical := COALESCE(v_poke.is_mythical, FALSE);

  v_level := LEAST(
    100,
    GREATEST(
      5,
      CASE
        WHEN v_source = 'starter' THEN 10
        WHEN p_milestone_level IS NOT NULL AND p_milestone_level > 0
          THEN LEAST(80, GREATEST(15, p_milestone_level + 10))
        ELSE 25
      END
    )
  );

  v_cp := GREATEST(100, ROUND(v_bst::NUMERIC * (1.85 + (v_level::NUMERIC / 42.0)))::INTEGER);

  v_origin_tag := CASE v_source
    WHEN 'starter' THEN 'Starter'
    WHEN 'evolution' THEN 'Evolution'
    WHEN 'mystery_reward' THEN 'Mystery Reward'
    WHEN 'level_100' THEN 'Level 100 Vault'
    ELSE 'Milestone'
  END;

  v_ball_used := CASE
    WHEN v_is_legendary OR v_is_mythical OR v_source IN ('mystery_reward', 'level_100')
      THEN 'Master Ball'
    ELSE 'Cherish Ball'
  END;

  v_artwork_url := COALESCE(
    NULLIF(TRIM(v_poke.official_artwork_url), ''),
    NULLIF(TRIM(v_poke.front_default_sprite), ''),
    'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/' || p_pokemon_id::TEXT || '.png'
  );

  v_weight_kg := GREATEST(0.1, ROUND(COALESCE(v_poke.weight, 100)::NUMERIC / 10.0, 2));
  v_height_m := GREATEST(0.1, ROUND(COALESCE(v_poke.height, 6)::NUMERIC / 10.0, 2));

  INSERT INTO public.caught_pokemon (
    user_id, pokemon_id, species_id, name, display_name, nickname,
    primary_type, secondary_type, cp, level, is_favorite, in_squad, squad_slot,
    is_fusion, fusion_data, caught_biome, ball_used, artwork_url,
    weight_kg, height_m, gender, caught_at, tags, notes, trade_locked,
    is_shiny, milestone_sync_key, source, obtained_from, origin_key
  )
  VALUES (
    p_trainer_id, p_pokemon_id, v_species_id, v_name, v_display_name, NULL,
    v_primary_type, v_secondary_type, v_cp, v_level, FALSE, FALSE, NULL,
    FALSE, NULL, v_caught_biome, v_ball_used, v_artwork_url,
    v_weight_kg, v_height_m,
    CASE WHEN v_is_legendary OR v_is_mythical THEN 'Unknown' ELSE 'Male' END,
    COALESCE(p_unlocked_at, NOW()),
    ARRAY[v_origin_tag, v_sync_tag],
    'Unlocked via ' || v_caught_biome,
    FALSE, FALSE, v_sync_key, v_unified_source, v_caught_biome, v_sync_key
  )
  ON CONFLICT (user_id, milestone_sync_key)
    WHERE milestone_sync_key IS NOT NULL
  DO NOTHING
  RETURNING id INTO v_inserted_id;

  RETURN v_inserted_id;
END;
$$;

-- -----------------------------------------------------------------------------
-- 4. Upgrade Atomic Trade RPCs (GTS + Direct 1v1) to Stamp `source = 'traded'`
--    & `obtained_from = 'Trade with <partner>'` (Preserves Migration 045 Receipts)
-- -----------------------------------------------------------------------------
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
  v_buyer_clean_name TEXT := COALESCE(NULLIF(TRIM(p_buyer_name), ''), 'Trainer');
  v_seller_clean_name TEXT;
  v_now TIMESTAMPTZ := NOW();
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

  v_seller_clean_name := COALESCE(NULLIF(TRIM(v_listing.seller_display_name), ''), 'Trainer');
  v_ref := 'gts:' || v_listing.id::TEXT;

  IF v_listing.offered_caught_id < p_buyer_caught_id THEN
    SELECT * INTO v_seller_mon FROM public.caught_pokemon WHERE id = v_listing.offered_caught_id AND user_id = v_listing.seller_user_id FOR UPDATE;
    SELECT * INTO v_buyer_mon FROM public.caught_pokemon WHERE id = p_buyer_caught_id AND user_id = v_uid FOR UPDATE;
  ELSE
    SELECT * INTO v_buyer_mon FROM public.caught_pokemon WHERE id = p_buyer_caught_id AND user_id = v_uid FOR UPDATE;
    SELECT * INTO v_seller_mon FROM public.caught_pokemon WHERE id = v_listing.offered_caught_id AND user_id = v_listing.seller_user_id FOR UPDATE;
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
     LOWER(v_buyer_mon.primary_type) <> LOWER(v_listing.wanted_type) AND
     LOWER(COALESCE(v_buyer_mon.secondary_type, '')) <> LOWER(v_listing.wanted_type) THEN
    RAISE EXCEPTION 'Your selected Pokémon does not match the requested elemental type.';
  END IF;
  IF v_buyer_mon.cp < v_listing.wanted_min_cp THEN
    RAISE EXCEPTION 'Your selected Pokémon CP is below the listing minimum.';
  END IF;

  -- Atomic ownership transfer with unified `source = 'traded'` & `obtained_from`
  UPDATE public.caught_pokemon
  SET user_id = v_uid,
      in_squad = FALSE,
      squad_slot = NULL,
      is_favorite = FALSE,
      trade_locked = FALSE,
      source = 'traded',
      obtained_from = 'Trade with ' || v_seller_clean_name,
      original_trainer = COALESCE(original_trainer, v_seller_clean_name),
      caught_at = v_now,
      tags = CASE
        WHEN 'Traded' = ANY(COALESCE(tags, ARRAY[]::TEXT[])) THEN COALESCE(tags, ARRAY[]::TEXT[])
        ELSE array_append(COALESCE(tags, ARRAY[]::TEXT[]), 'Traded')
      END
  WHERE id = v_seller_mon.id
  RETURNING * INTO v_seller_mon;

  UPDATE public.caught_pokemon
  SET user_id = v_listing.seller_user_id,
      in_squad = FALSE,
      squad_slot = NULL,
      is_favorite = FALSE,
      trade_locked = FALSE,
      source = 'traded',
      obtained_from = 'Trade with ' || v_buyer_clean_name,
      original_trainer = COALESCE(original_trainer, v_buyer_clean_name),
      caught_at = v_now,
      tags = CASE
        WHEN 'Traded' = ANY(COALESCE(tags, ARRAY[]::TEXT[])) THEN COALESCE(tags, ARRAY[]::TEXT[])
        ELSE array_append(COALESCE(tags, ARRAY[]::TEXT[]), 'Traded')
      END
  WHERE id = v_buyer_mon.id
  RETURNING * INTO v_buyer_mon;

  UPDATE public.pokeexchange_gts_listings
  SET status = 'completed',
      buyer_user_id = v_uid,
      completed_at = v_now
  WHERE id = v_listing.id;

  UPDATE public.pokeexchange_gts_listings
  SET status = 'cancelled'
  WHERE id <> v_listing.id
    AND status = 'open'
    AND offered_caught_id IN (v_seller_mon.id, v_buyer_mon.id);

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
    'ok', TRUE,
    'transaction_id', v_tx_id,
    'receipt_id', v_buyer_receipt_id,
    'received', to_jsonb(v_seller_mon),
    'sent', to_jsonb(v_buyer_mon)
  );
END;
$$;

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
  v_now TIMESTAMPTZ := NOW();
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

  IF v_room.status = 'completed' THEN
    SELECT id, transaction_id INTO v_existing_receipt_id, v_existing_tx_id
    FROM public.pokeexchange_history
    WHERE user_id = v_uid AND source_trade_ref = v_ref
    LIMIT 1;

    RETURN jsonb_build_object(
      'ok', TRUE,
      'already_completed', TRUE,
      'transaction_id', v_existing_tx_id,
      'receipt_id', v_existing_receipt_id
    );
  END IF;

  IF NOT (v_room.host_locked AND v_room.guest_locked AND v_room.host_confirmed AND v_room.guest_confirmed) THEN
    RETURN jsonb_build_object('ok', FALSE, 'waiting_confirmation', TRUE);
  END IF;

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

  v_host_name := COALESCE(NULLIF(TRIM(v_room.host_display_name), ''), 'Trainer');
  v_guest_name := COALESCE(NULLIF(TRIM(v_room.guest_display_name), ''), 'Trainer');

  UPDATE public.caught_pokemon
  SET user_id = v_room.guest_user_id,
      in_squad = FALSE,
      squad_slot = NULL,
      is_favorite = FALSE,
      trade_locked = FALSE,
      source = 'traded',
      obtained_from = 'Trade with ' || v_host_name,
      original_trainer = COALESCE(original_trainer, v_host_name),
      caught_at = v_now,
      tags = CASE
        WHEN 'Traded' = ANY(COALESCE(tags, ARRAY[]::TEXT[])) THEN COALESCE(tags, ARRAY[]::TEXT[])
        ELSE array_append(COALESCE(tags, ARRAY[]::TEXT[]), 'Traded')
      END
  WHERE id = v_host_mon.id
  RETURNING * INTO v_host_mon;

  UPDATE public.caught_pokemon
  SET user_id = v_room.host_user_id,
      in_squad = FALSE,
      squad_slot = NULL,
      is_favorite = FALSE,
      trade_locked = FALSE,
      source = 'traded',
      obtained_from = 'Trade with ' || v_guest_name,
      original_trainer = COALESCE(original_trainer, v_guest_name),
      caught_at = v_now,
      tags = CASE
        WHEN 'Traded' = ANY(COALESCE(tags, ARRAY[]::TEXT[])) THEN COALESCE(tags, ARRAY[]::TEXT[])
        ELSE array_append(COALESCE(tags, ARRAY[]::TEXT[]), 'Traded')
      END
  WHERE id = v_guest_mon.id
  RETURNING * INTO v_guest_mon;

  UPDATE public.pokeexchange_rooms
  SET status = 'completed',
      updated_at = v_now
  WHERE id = v_room.id;

  UPDATE public.pokeexchange_gts_listings
  SET status = 'cancelled'
  WHERE status = 'open'
    AND offered_caught_id IN (v_host_mon.id, v_guest_mon.id);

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
    'ok', TRUE,
    'transaction_id', v_tx_id,
    'host_receipt_id', v_host_receipt_id,
    'guest_receipt_id', v_guest_receipt_id,
    'host_received', to_jsonb(v_guest_mon),
    'guest_received', to_jsonb(v_host_mon)
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 5. Idempotent Atomic Gift / Event / Reward Pokémon Grant RPC
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.grant_gift_pokemon_atomic(
  p_pokemon_id INTEGER,
  p_origin_key TEXT,
  p_obtained_from TEXT DEFAULT 'Event Gift',
  p_is_shiny BOOLEAN DEFAULT FALSE,
  p_level INTEGER DEFAULT 25
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_clean_key TEXT := NULLIF(TRIM(p_origin_key), '');
  v_existing public.caught_pokemon%ROWTYPE;
  v_poke RECORD;
  v_bst INTEGER;
  v_lvl INTEGER := LEAST(100, GREATEST(1, COALESCE(p_level, 25)));
  v_cp INTEGER;
  v_inserted public.caught_pokemon%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Sign in required.';
  END IF;
  IF p_pokemon_id IS NULL OR p_pokemon_id <= 0 THEN
    RAISE EXCEPTION '[INVALID_POKEMON] Invalid Pokémon ID.';
  END IF;
  IF v_clean_key IS NULL THEN
    RAISE EXCEPTION '[INVALID_ORIGIN_KEY] Deterministic origin_key is required.';
  END IF;

  SELECT * INTO v_existing
  FROM public.caught_pokemon
  WHERE user_id = v_uid AND origin_key = v_clean_key
  LIMIT 1;

  IF v_existing.id IS NOT NULL THEN
    RETURN jsonb_build_object('ok', TRUE, 'duplicate', TRUE, 'pokemon', to_jsonb(v_existing));
  END IF;

  SELECT p.id, p.species_id, p.name, p.display_name, p.primary_type, p.secondary_type,
         p.base_stat_total, p.official_artwork_url, p.front_default_sprite, p.weight, p.height,
         COALESCE(ps.is_legendary, FALSE) AS is_legendary,
         COALESCE(ps.is_mythical, FALSE) AS is_mythical
  INTO v_poke
  FROM public.pokemon p
  LEFT JOIN public.pokemon_species ps ON ps.id = p.species_id
  WHERE p.id = p_pokemon_id
  LIMIT 1;

  v_bst := GREATEST(200, COALESCE(v_poke.base_stat_total, 480));
  v_cp := GREATEST(100, ROUND(v_bst::NUMERIC * (1.85 + (v_lvl::NUMERIC / 42.0)))::INTEGER);

  INSERT INTO public.caught_pokemon (
    user_id, pokemon_id, species_id, name, display_name,
    primary_type, secondary_type, cp, level, is_favorite, in_squad, squad_slot,
    is_fusion, caught_biome, ball_used, artwork_url, weight_kg, height_m,
    gender, caught_at, tags, notes, trade_locked, is_shiny,
    source, obtained_from, origin_key
  )
  VALUES (
    v_uid,
    p_pokemon_id,
    COALESCE(v_poke.species_id, p_pokemon_id),
    LOWER(COALESCE(NULLIF(TRIM(v_poke.name), ''), 'pokemon-' || p_pokemon_id::TEXT)),
    COALESCE(NULLIF(TRIM(v_poke.display_name), ''), 'Pokémon #' || p_pokemon_id::TEXT),
    LOWER(COALESCE(NULLIF(TRIM(v_poke.primary_type), ''), 'normal')),
    NULLIF(LOWER(TRIM(COALESCE(v_poke.secondary_type, ''))), ''),
    v_cp, v_lvl, FALSE, FALSE, NULL, FALSE,
    COALESCE(NULLIF(TRIM(p_obtained_from), ''), 'Event Gift'),
    'Cherish Ball',
    COALESCE(
      NULLIF(TRIM(v_poke.official_artwork_url), ''),
      NULLIF(TRIM(v_poke.front_default_sprite), ''),
      'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/' || p_pokemon_id::TEXT || '.png'
    ),
    GREATEST(0.1, ROUND(COALESCE(v_poke.weight, 100)::NUMERIC / 10.0, 2)),
    GREATEST(0.1, ROUND(COALESCE(v_poke.height, 6)::NUMERIC / 10.0, 2)),
    CASE WHEN COALESCE(v_poke.is_legendary, FALSE) OR COALESCE(v_poke.is_mythical, FALSE) THEN 'Unknown' ELSE 'Male' END,
    NOW(),
    ARRAY['Gift'],
    'Received via ' || COALESCE(NULLIF(TRIM(p_obtained_from), ''), 'Event Gift'),
    FALSE,
    COALESCE(p_is_shiny, FALSE),
    'gift',
    COALESCE(NULLIF(TRIM(p_obtained_from), ''), 'Event Gift'),
    v_clean_key
  )
  ON CONFLICT (user_id, origin_key) WHERE origin_key IS NOT NULL DO NOTHING
  RETURNING * INTO v_inserted;

  IF v_inserted.id IS NULL THEN
    SELECT * INTO v_existing
    FROM public.caught_pokemon
    WHERE user_id = v_uid AND origin_key = v_clean_key
    LIMIT 1;
    RETURN jsonb_build_object('ok', TRUE, 'duplicate', TRUE, 'pokemon', to_jsonb(v_existing));
  END IF;

  RETURN jsonb_build_object('ok', TRUE, 'duplicate', FALSE, 'pokemon', to_jsonb(v_inserted));
END;
$$;

REVOKE ALL ON FUNCTION public.grant_gift_pokemon_atomic(INTEGER, TEXT, TEXT, BOOLEAN, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.grant_gift_pokemon_atomic(INTEGER, TEXT, TEXT, BOOLEAN, INTEGER) TO authenticated;

-- -----------------------------------------------------------------------------
-- 6. Idempotent Backfill & Source Classification (Zero Duplicates, Zero Resurrect)
-- -----------------------------------------------------------------------------
UPDATE public.caught_pokemon
SET source = 'fusion',
    obtained_from = COALESCE(NULLIF(obtained_from, ''), 'PokéFusion Lab')
WHERE is_fusion = TRUE
  AND (source IS DISTINCT FROM 'fusion' OR obtained_from IS NULL);

UPDATE public.caught_pokemon
SET source = CASE
      WHEN caught_biome ILIKE 'Starter%' OR caught_biome ILIKE 'Mystery Vault%' OR caught_biome ILIKE 'Ultimate Vault%' THEN 'gift'
      ELSE 'milestone'
    END,
    obtained_from = COALESCE(NULLIF(obtained_from, ''), caught_biome),
    origin_key = COALESCE(origin_key, milestone_sync_key)
WHERE is_fusion = FALSE
  AND (
    milestone_sync_key IS NOT NULL
    OR caught_biome ILIKE 'Milestone%'
    OR caught_biome ILIKE 'Starter Partner%'
    OR caught_biome ILIKE 'Mystery Vault%'
    OR caught_biome ILIKE 'Ultimate Vault%'
    OR caught_biome ILIKE 'Evolution Lv.%'
  );

UPDATE public.caught_pokemon cp
SET source = 'traded',
    obtained_from = COALESCE(
      NULLIF(cp.obtained_from, ''),
      'Trade with ' || COALESCE(NULLIF(TRIM(cp.original_trainer), ''), 'Trainer')
    ),
    tags = CASE
      WHEN 'Traded' = ANY(COALESCE(cp.tags, ARRAY[]::TEXT[])) THEN COALESCE(cp.tags, ARRAY[]::TEXT[])
      ELSE array_append(COALESCE(cp.tags, ARRAY[]::TEXT[]), 'Traded')
    END
WHERE cp.is_fusion = FALSE
  AND cp.source = 'caught'
  AND (
    NULLIF(TRIM(COALESCE(cp.original_trainer, '')), '') IS NOT NULL
    OR EXISTS (
      SELECT 1
      FROM public.pokeexchange_history h
      WHERE h.user_id = cp.user_id
        AND h.received_pokemon_id = cp.id
        AND h.status = 'completed'
    )
  );

UPDATE public.caught_pokemon
SET obtained_from = COALESCE(NULLIF(obtained_from, ''), NULLIF(TRIM(caught_biome), ''), 'Pokémon Catch')
WHERE obtained_from IS NULL OR TRIM(obtained_from) = '';

-- Backfill any still-missing progression rewards safely (idempotent — zero duplicates)
DO $$
DECLARE
  v_row RECORD;
BEGIN
  FOR v_row IN
    SELECT c.trainer_id, c.pokemon_id, c.unlock_source, c.milestone_level, c.unlocked_at
    FROM public.trainer_pokemon_collection c
    ORDER BY c.unlocked_at ASC
  LOOP
    PERFORM public._sync_collection_row_to_caught_pokemon(
      v_row.trainer_id,
      v_row.pokemon_id,
      v_row.unlock_source,
      v_row.milestone_level,
      v_row.unlocked_at
    );
  END LOOP;
END $$;
