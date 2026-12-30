-- ============================================================================
-- Migration 051: PokéPacks Full-Catalogue Random Pulls & Anti-Repeat RPC
-- Expands server-side booster pack pulls from 42 seeded cards to the entire
-- Pokémon catalogue (1,025+ / 1,351+ across Generations I–IX), excludes recent
-- IDs & intra-pack duplicates, and persists generated cards in player_card_collection.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.open_pokepack_full_catalogue(
  p_pack_slug TEXT,
  p_payment_method TEXT DEFAULT 'coins',
  p_idempotency_key TEXT DEFAULT NULL,
  p_exclude_pokemon_ids INTEGER[] DEFAULT '{}'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_pack public.pokepack_definitions;
  v_wallet public.trainer_pokecoin_wallets;
  v_idem TEXT := COALESCE(NULLIF(trim(p_idempotency_key), ''), gen_random_uuid()::TEXT);
  v_existing public.pokepack_openings;
  v_opening_id UUID;
  v_coins_spent INTEGER := 0;
  v_tickets_delta INTEGER := 0;
  v_tx_type TEXT := 'pack_purchase';
  v_slot INTEGER;
  v_roll NUMERIC;
  v_cum NUMERIC;
  v_rarity TEXT;
  v_is_shiny BOOLEAN;
  v_is_holo BOOLEAN;
  v_species RECORD;
  v_card_id TEXT;
  v_card_name TEXT;
  v_card_hp INTEGER;
  v_card_val INTEGER;
  v_card_num TEXT;
  v_card public.pokepack_cards;
  v_collection_id UUID;
  v_pulled_cards JSONB := '[]'::jsonb;
  v_pulled_ids JSONB := '[]'::jsonb;
  v_pack_used_pids INTEGER[] := '{}';
  v_recent_pids INTEGER[] := COALESCE(p_exclude_pokemon_ids, '{}');
  v_highest_rank INTEGER := 0;
  v_highest_rarity TEXT := 'common';
  v_rarity_rank INTEGER;
  v_featured_id UUID := NULL;
  v_total_owned INTEGER := 0;
  v_r_key TEXT;
  v_r_weight NUMERIC;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to open packs';
  END IF;

  SELECT * INTO v_pack
  FROM public.pokepack_definitions
  WHERE slug = p_pack_slug AND is_active = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid or inactive booster pack: %', p_pack_slug;
  END IF;

  SELECT * INTO v_existing
  FROM public.pokepack_openings
  WHERE user_id = v_uid AND idempotency_key = v_idem;

  IF FOUND THEN
    SELECT * INTO v_wallet FROM public.trainer_pokecoin_wallets WHERE user_id = v_uid;
    RETURN jsonb_build_object(
      'opening_id', v_existing.id,
      'duplicate', true,
      'wallet', to_jsonb(v_wallet),
      'highest_rarity', v_existing.highest_rarity
    );
  END IF;

  INSERT INTO public.trainer_pokecoin_wallets (user_id)
  VALUES (v_uid)
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.trainer_showcase_binders (user_id)
  VALUES (v_uid)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_wallet
  FROM public.trainer_pokecoin_wallets
  WHERE user_id = v_uid
  FOR UPDATE;

  IF p_payment_method = 'daily_free' THEN
    IF v_wallet.daily_free_pack_claimed_at IS NOT NULL
       AND (v_wallet.daily_free_pack_claimed_at AT TIME ZONE 'UTC')::date = (now() AT TIME ZONE 'UTC')::date THEN
      RAISE EXCEPTION 'Daily Free Pack already claimed today';
    END IF;
    v_tx_type := 'daily_free_pack';
    UPDATE public.trainer_pokecoin_wallets
    SET daily_free_pack_claimed_at = now(),
        total_packs_opened = total_packs_opened + 1,
        updated_at = now()
    WHERE user_id = v_uid
    RETURNING * INTO v_wallet;
  ELSIF p_payment_method = 'ticket' THEN
    IF v_wallet.pack_tickets < 1 THEN
      RAISE EXCEPTION 'No Pack Tickets available';
    END IF;
    v_tickets_delta := -1;
    v_tx_type := 'ticket_redeem';
    UPDATE public.trainer_pokecoin_wallets
    SET pack_tickets = pack_tickets - 1,
        total_packs_opened = total_packs_opened + 1,
        updated_at = now()
    WHERE user_id = v_uid
    RETURNING * INTO v_wallet;
  ELSE
    IF v_wallet.pokecoins < v_pack.price_coins THEN
      RAISE EXCEPTION 'Insufficient PokéCoins (need %, have %)', v_pack.price_coins, v_wallet.pokecoins;
    END IF;
    v_coins_spent := v_pack.price_coins;
    v_tx_type := 'pack_purchase';
    UPDATE public.trainer_pokecoin_wallets
    SET pokecoins = pokecoins - v_pack.price_coins,
        total_packs_opened = total_packs_opened + 1,
        updated_at = now()
    WHERE user_id = v_uid
    RETURNING * INTO v_wallet;
  END IF;

  INSERT INTO public.pokepack_openings (user_id, pack_slug, payment_method, coins_spent, idempotency_key)
  VALUES (v_uid, v_pack.slug, p_payment_method, v_coins_spent, v_idem)
  RETURNING id INTO v_opening_id;

  FOR v_slot IN 1..v_pack.cards_per_pack LOOP
    v_roll := random() * 100.0;
    v_cum := 0;
    v_rarity := 'common';

    FOR v_r_key, v_r_weight IN
      SELECT key, value::numeric FROM jsonb_each_text(v_pack.rarity_weights)
    LOOP
      v_cum := v_cum + v_r_weight;
      IF v_roll <= v_cum THEN
        v_rarity := v_r_key;
        EXIT;
      END IF;
    END LOOP;

    v_rarity_rank := CASE v_rarity
      WHEN 'secret_rare' THEN 7
      WHEN 'shiny_vault' THEN 6
      WHEN 'promo' THEN 5
      WHEN 'holo_rare' THEN 4
      WHEN 'rare' THEN 3
      WHEN 'uncommon' THEN 2
      ELSE 1
    END;

    v_is_shiny := (
      v_rarity = 'shiny_vault'
      OR (v_pack.slug = 'shiny-vault' AND (v_rarity = 'secret_rare' OR random() < 0.25))
      OR (v_rarity = 'secret_rare' AND random() < 0.18)
    );
    v_is_holo := (v_rarity_rank >= 4);

    -- Pick a distinct species from the full catalogue excluding recent IDs & intra-pack duplicates
    SELECT
      p.species_id,
      COALESCE(NULLIF(trim(s.display_name), ''), initcap(replace(COALESCE(s.name, p.name), '-', ' '))) AS resolved_name,
      COALESCE(p.primary_type, 'normal') AS primary_type,
      COALESCE(p.base_stat_total, 440) AS base_stat_total,
      COALESCE(st.hp, 78) AS base_hp,
      COALESCE(s.is_legendary, false) AS is_legendary,
      COALESCE(s.is_mythical, false) AS is_mythical
    INTO v_species
    FROM public.pokemon p
    INNER JOIN public.pokemon_species s ON s.id = p.species_id
    LEFT JOIN public.pokemon_stats st ON st.pokemon_id = p.id
    WHERE p.is_default = true
      AND NOT (p.species_id = ANY(v_pack_used_pids))
      AND NOT (p.species_id = ANY(v_recent_pids))
      AND (
        CASE
          WHEN v_rarity = 'secret_rare' THEN (s.is_legendary OR s.is_mythical OR COALESCE(p.base_stat_total, 440) >= 520)
          WHEN v_rarity IN ('shiny_vault', 'promo') THEN (s.is_legendary OR s.is_mythical OR COALESCE(p.base_stat_total, 440) >= 440 OR random() < 0.35)
          WHEN v_rarity IN ('holo_rare', 'rare') THEN (COALESCE(p.base_stat_total, 440) >= 420 OR s.is_legendary OR s.is_mythical)
          ELSE (NOT s.is_legendary AND NOT s.is_mythical)
        END
      )
    ORDER BY random()
    LIMIT 1;

    -- Relax recent-ID filter if strict filter returned no rows
    IF NOT FOUND THEN
      SELECT
        p.species_id,
        COALESCE(NULLIF(trim(s.display_name), ''), initcap(replace(COALESCE(s.name, p.name), '-', ' '))) AS resolved_name,
        COALESCE(p.primary_type, 'normal') AS primary_type,
        COALESCE(p.base_stat_total, 440) AS base_stat_total,
        COALESCE(st.hp, 78) AS base_hp,
        COALESCE(s.is_legendary, false) AS is_legendary,
        COALESCE(s.is_mythical, false) AS is_mythical
      INTO v_species
      FROM public.pokemon p
      INNER JOIN public.pokemon_species s ON s.id = p.species_id
      LEFT JOIN public.pokemon_stats st ON st.pokemon_id = p.id
      WHERE p.is_default = true
        AND NOT (p.species_id = ANY(v_pack_used_pids))
      ORDER BY random()
      LIMIT 1;
    END IF;

    v_pack_used_pids := array_append(v_pack_used_pids, v_species.species_id);
    v_card_id := 'dex-' || v_pack.slug || '-' || v_species.species_id::TEXT || '-' || v_rarity || CASE WHEN v_is_shiny THEN '-s' ELSE '' END;
    v_card_name := CASE
      WHEN v_is_shiny THEN 'Shiny ' || v_species.resolved_name
      WHEN v_rarity = 'secret_rare' THEN v_species.resolved_name || ' EX'
      ELSE v_species.resolved_name
    END;
    v_card_hp := LEAST(310, GREATEST(60, ((v_species.base_hp + v_rarity_rank * 18) / 10) * 10));
    v_card_num := '#' || lpad(v_species.species_id::TEXT, 4, '0') || '/1025';
    v_card_val := GREATEST(25, (CASE v_rarity
      WHEN 'secret_rare' THEN 3400
      WHEN 'shiny_vault' THEN 2400
      WHEN 'promo' THEN 1300
      WHEN 'holo_rare' THEN 680
      WHEN 'rare' THEN 260
      WHEN 'uncommon' THEN 95
      ELSE 35
    END * CASE WHEN v_species.is_legendary OR v_species.is_mythical THEN 1.4 ELSE 1.0 END)::INTEGER);

    INSERT INTO public.pokepack_cards (
      id, set_slug, pokemon_id, name, card_number, set_name, rarity,
      is_holo, is_shiny, hp, card_type, ability_json, attacks_json, market_value
    )
    VALUES (
      v_card_id, v_pack.slug, v_species.species_id, v_card_name, v_card_num, v_pack.name, v_rarity,
      v_is_holo, v_is_shiny, v_card_hp, v_species.primary_type,
      CASE WHEN v_rarity_rank >= 3 THEN jsonb_build_object('name', v_species.resolved_name || ' Resonance', 'text', 'Full-dex synergy boost in custom PokéPacks battles.') ELSE NULL END,
      jsonb_build_array(jsonb_build_object('name', initcap(v_species.primary_type) || ' Strike', 'damage', (20 + v_rarity_rank * 20)::TEXT, 'cost', jsonb_build_array(v_species.primary_type))),
      v_card_val
    )
    ON CONFLICT (id) DO UPDATE SET
      name = EXCLUDED.name,
      market_value = EXCLUDED.market_value
    RETURNING * INTO v_card;

    INSERT INTO public.player_card_collection (user_id, card_id, pack_opening_id)
    VALUES (v_uid, v_card.id, v_opening_id)
    RETURNING id INTO v_collection_id;

    v_pulled_cards := v_pulled_cards || jsonb_build_array(
      jsonb_build_object(
        'collection_id', v_collection_id,
        'pulled_at', now(),
        'card', to_jsonb(v_card)
      )
    );
    v_pulled_ids := v_pulled_ids || to_jsonb(v_card.id);

    IF v_rarity_rank > v_highest_rank THEN
      v_highest_rank := v_rarity_rank;
      v_highest_rarity := v_card.rarity;
      v_featured_id := v_collection_id;
    END IF;
  END LOOP;

  UPDATE public.pokepack_openings
  SET pulled_card_ids = v_pulled_ids,
      highest_rarity = v_highest_rarity
  WHERE id = v_opening_id;

  INSERT INTO public.pokepack_transactions (user_id, tx_type, coins_delta, tickets_delta, balance_after, reference_id, metadata)
  VALUES (
    v_uid,
    v_tx_type,
    -v_coins_spent,
    v_tickets_delta,
    v_wallet.pokecoins,
    v_opening_id::TEXT,
    jsonb_build_object('pack_slug', v_pack.slug, 'highest_rarity', v_highest_rarity)
  );

  UPDATE public.trainer_showcase_binders
  SET featured_collection_id = COALESCE(featured_collection_id, v_featured_id),
      updated_at = now()
  WHERE user_id = v_uid;

  INSERT INTO public.pokepack_achievements (user_id, achievement_key)
  VALUES (v_uid, 'pack_pioneer')
  ON CONFLICT DO NOTHING;

  IF v_highest_rarity IN ('secret_rare', 'shiny_vault') THEN
    INSERT INTO public.pokepack_achievements (user_id, achievement_key)
    VALUES (v_uid, 'secret_hunter')
    ON CONFLICT DO NOTHING;
  END IF;

  SELECT count(DISTINCT card_id) INTO v_total_owned
  FROM public.player_card_collection
  WHERE user_id = v_uid;

  IF v_total_owned >= 15 THEN
    INSERT INTO public.pokepack_achievements (user_id, achievement_key)
    VALUES (v_uid, 'master_collector')
    ON CONFLICT DO NOTHING;
  END IF;

  RETURN jsonb_build_object(
    'opening_id', v_opening_id,
    'duplicate', false,
    'wallet', to_jsonb(v_wallet),
    'highest_rarity', v_highest_rarity,
    'pulls', v_pulled_cards
  );
END;
$$;

REVOKE ALL ON FUNCTION public.open_pokepack_full_catalogue(TEXT, TEXT, TEXT, INTEGER[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.open_pokepack_full_catalogue(TEXT, TEXT, TEXT, INTEGER[]) TO authenticated;
