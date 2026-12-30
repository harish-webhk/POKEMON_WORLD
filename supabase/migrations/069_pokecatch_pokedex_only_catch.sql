-- =============================================================================
-- Migration 069: PokéCatch Pokédex-Only Catches (Decoupled from My Pokémon)
--
-- Updates `public.catch_attempt(...)` so catching a wild Pokémon in `/catch`:
--   1. ALWAYS updates Pokédex discovery records (`public.catch_discoveries`),
--      catch journal (`public.catch_journal`), reward ledger, and encounter status.
--   2. NEVER auto-inserts into `public.caught_pokemon` (`My Pokémon` / PokéBox).
--      The trainer explicitly clicks "Move to My Pokémon" on the GOTCHA! modal
--      to persist a specimen into `public.caught_pokemon` with idempotent
--      `origin_key = 'catch:' || encounter_id`.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.catch_attempt(
  p_encounter UUID, p_ball TEXT, p_berry TEXT DEFAULT NULL, p_throw TEXT DEFAULT 'hit'
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user UUID := auth.uid();
  e public.catch_encounters%ROWTYPE;
  rc public.catch_rarity_config%ROWTYPE;
  v_ball NUMERIC;
  v_berry NUMERIC := 1;
  v_throw NUMERIC;
  v_throw_xp INTEGER;
  v_chance NUMERIC;
  v_success BOOLEAN;
  v_new_species BOOLEAN;
  v_xp INTEGER;
  v_coins INTEGER;
  v_first_catch BOOLEAN;
  v_biome_name TEXT;
  v_display_name TEXT;
  v_artwork_url TEXT;
  v_caught_draft JSONB;
  v_result JSONB;
  v_ball_name TEXT;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'not_authenticated'; END IF;

  v_ball := CASE p_ball WHEN 'poke-ball' THEN 1.0 WHEN 'great-ball' THEN 1.5 WHEN 'ultra-ball' THEN 2.0 ELSE NULL END;
  IF v_ball IS NULL THEN RAISE EXCEPTION 'invalid_ball'; END IF;
  v_ball_name := CASE p_ball WHEN 'poke-ball' THEN 'Poké Ball' WHEN 'great-ball' THEN 'Great Ball' ELSE 'Ultra Ball' END;
  IF p_berry IS NOT NULL THEN
    v_berry := CASE p_berry WHEN 'razz-berry' THEN 1.35 WHEN 'nanab-berry' THEN 1.1 ELSE NULL END;
    IF v_berry IS NULL THEN RAISE EXCEPTION 'invalid_berry'; END IF;
  END IF;
  v_throw := CASE p_throw WHEN 'excellent' THEN 1.6 WHEN 'great' THEN 1.3 WHEN 'nice' THEN 1.15 WHEN 'hit' THEN 1.0 ELSE NULL END;
  IF v_throw IS NULL THEN RAISE EXCEPTION 'invalid_throw'; END IF;
  v_throw_xp := CASE p_throw WHEN 'excellent' THEN 100 WHEN 'great' THEN 50 WHEN 'nice' THEN 25 ELSE 10 END;

  SELECT * INTO e FROM public.catch_encounters WHERE id = p_encounter AND user_id = v_user FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'encounter_not_found'; END IF;

  IF e.status = 'caught' THEN
    RETURN COALESCE(e.result, '{}'::jsonb) || jsonb_build_object('already_resolved', true, 'rewards', NULL);
  END IF;
  IF e.status = 'expired' OR e.expires_at < now() THEN
    UPDATE public.catch_encounters SET status = 'expired' WHERE id = e.id AND status = 'active';
    RAISE EXCEPTION 'encounter_expired';
  END IF;

  SELECT * INTO rc FROM public.catch_rarity_config WHERE rarity = e.rarity;
  v_chance := GREATEST(0.06, LEAST(0.97, round(rc.base_catch_rate * v_ball * v_berry * v_throw, 4)));
  v_success := random() <= v_chance;

  UPDATE public.catch_encounters SET attempts = attempts + 1 WHERE id = e.id;

  IF NOT v_success THEN
    RETURN jsonb_build_object('success', false, 'chance', v_chance, 'verified', true, 'already_resolved', false, 'rewards', NULL);
  END IF;

  SELECT NOT COALESCE((SELECT caught FROM public.catch_discoveries WHERE user_id = v_user AND pokemon_id = e.pokemon_id), false)
    INTO v_first_catch;

  v_new_species := v_first_catch;
  v_xp := 100 + (e.level * 2) + v_throw_xp + rc.xp_bonus + CASE WHEN v_new_species THEN 75 ELSE 0 END;
  v_coins := LEAST(800, 60 + round(e.bst / 10.0)::INTEGER + rc.coin_bonus + CASE WHEN v_new_species THEN 40 ELSE 0 END);

  SELECT name INTO v_biome_name FROM public.catch_destinations WHERE id = e.destination_id;
  v_display_name := CASE WHEN e.is_shiny AND e.display_name NOT ILIKE 'shiny %' THEN 'Shiny ' || e.display_name ELSE e.display_name END;
  v_artwork_url := CASE WHEN e.is_shiny
    THEN 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/shiny/' || e.pokemon_id || '.png'
    ELSE 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/' || e.pokemon_id || '.png'
  END;

  -- Register / update Pokédex discovery ONLY (never auto-inserts into public.caught_pokemon)
  INSERT INTO public.catch_discoveries (
    user_id, pokemon_id, species_id, name, display_name, primary_type, secondary_type, artwork_url,
    best_rarity, caught, times_seen, times_caught, first_seen_destination, first_seen_conditions,
    first_caught_at, first_caught_destination
  ) VALUES (
    v_user, e.pokemon_id, e.species_id, e.name, e.display_name, e.primary_type, e.secondary_type,
    'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/' || e.pokemon_id || '.png',
    e.rarity, true, 1, 1, e.destination_id, e.conditions, now(), e.destination_id
  )
  ON CONFLICT (user_id, pokemon_id) DO UPDATE
    SET caught = true,
        times_caught = public.catch_discoveries.times_caught + 1,
        first_caught_at = COALESCE(public.catch_discoveries.first_caught_at, now()),
        first_caught_destination = COALESCE(public.catch_discoveries.first_caught_destination, e.destination_id);

  IF v_first_catch THEN
    v_xp := v_xp + 25;
    v_coins := v_coins + 25;
  END IF;

  INSERT INTO public.catch_journal (
    user_id, kind, destination_id, pokemon_id, species_id, display_name, primary_type, secondary_type,
    rarity, rarity_rank, is_new, is_rare, season, weather, time_slot
  ) VALUES (
    v_user, 'caught', e.destination_id, e.pokemon_id, e.species_id, e.display_name, e.primary_type, e.secondary_type,
    e.rarity, rc.rank, v_first_catch, rc.rank >= 2, e.conditions ->> 'season', e.conditions ->> 'weather', e.conditions ->> 'timeSlot'
  );

  INSERT INTO public.catch_reward_ledger (user_id, source, ref_key, coins, xp)
  VALUES (v_user, 'catch', e.id::TEXT, v_coins, v_xp)
  ON CONFLICT (user_id, source, ref_key) DO NOTHING;

  v_caught_draft := jsonb_build_object(
    'encounter_id', e.id,
    'origin_key', 'catch:' || e.id::TEXT,
    'pokemon_id', e.pokemon_id,
    'species_id', e.species_id,
    'name', e.name,
    'display_name', v_display_name,
    'primary_type', e.primary_type,
    'secondary_type', e.secondary_type,
    'cp', e.cp,
    'level', e.level,
    'caught_biome', COALESCE(v_biome_name, 'PokéCatch World'),
    'ball_used', v_ball_name,
    'artwork_url', v_artwork_url,
    'gender', e.gender,
    'is_shiny', e.is_shiny,
    'source', 'caught',
    'pokedex_only', true
  );

  v_result := jsonb_build_object(
    'success', true, 'chance', v_chance, 'verified', true, 'already_resolved', false,
    'pokedex_only', true,
    'is_new_species', v_new_species, 'is_first_catch', v_first_catch,
    'rewards', jsonb_build_object('xp', v_xp, 'coins', v_coins, 'throwXp', v_throw_xp, 'candy', CASE WHEN rc.rank >= 4 THEN 5 ELSE 3 END, 'isNewSpecies', v_new_species),
    'caught_pokemon', v_caught_draft
  );

  UPDATE public.catch_encounters
     SET status = 'caught', resolved_at = now(), caught_pokemon_id = NULL, result = v_result - 'rewards'
   WHERE id = e.id;

  RETURN v_result;
END;
$$;
