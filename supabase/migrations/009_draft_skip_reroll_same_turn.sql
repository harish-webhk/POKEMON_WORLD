-- =============================================================================
-- Pokémon Draft Arena — Migration 009:
-- Fix Private Draft Skip / Reroll Turn Behaviour (Incremental Migration)
--
-- Rules enforced server-side:
-- 1. Skipping/passing a revealed Pokémon marks only that Pokémon as passed and
--    immediately draws a replacement eligible Pokémon for the SAME active player
--    on the SAME turn number.
-- 2. Skipping does NOT increment current_turn_number, does NOT increment
--    turns_completed, and does NOT activate the opponent.
-- 3. Only successful Pokémon placement (or auto_place timeout fallback) completes
--    the turn and alternates control to the next player.
-- 4. Supports p_expected_pokemon_id concurrency guard + p_client_request_id
--    idempotency so simultaneous skip clicks never draw duplicate Pokémon.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Allow multiple resolved ('passed') rows per turn_number in draft_private_turns
--    while strictly enforcing AT MOST ONE active ('pending') row per turn_number.
--    UNIQUE (draft_session_id, pokemon_id) remains enforced so skipped Pokémon
--    can never be drawn again in the same draft session.
-- -----------------------------------------------------------------------------
ALTER TABLE public.draft_private_turns
  DROP CONSTRAINT IF EXISTS draft_private_turns_draft_session_id_turn_number_key;

DROP INDEX IF EXISTS public.idx_draft_private_turns_one_pending_per_turn;
CREATE UNIQUE INDEX idx_draft_private_turns_one_pending_per_turn
  ON public.draft_private_turns (draft_session_id, turn_number)
  WHERE outcome = 'pending';

CREATE INDEX IF NOT EXISTS idx_draft_private_turns_turn_outcome
  ON public.draft_private_turns (draft_session_id, turn_number, outcome);

-- -----------------------------------------------------------------------------
-- 2. Fix Timeout Resolution Helper so auto_pass also rerolls on the SAME turn
--    if passes remain, and falls back to auto_place when skips are exhausted.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._resolve_draft_timeout_locked(
  p_draft_session_id UUID
)
RETURNS public.draft_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_draft public.draft_sessions;
  v_priv public.draft_private_turns;
  v_used_passes INTEGER := 0;
  v_empty_slot INTEGER;
  v_now TIMESTAMPTZ := clock_timestamp();
BEGIN
  SELECT * INTO v_draft
  FROM public.draft_sessions
  WHERE id = p_draft_session_id
  FOR UPDATE;

  IF v_draft.id IS NULL OR v_draft.status <> 'active' THEN
    RETURN v_draft;
  END IF;

  IF v_now < v_draft.current_turn_expires_at THEN
    RETURN v_draft;
  END IF;

  SELECT * INTO v_priv
  FROM public.draft_private_turns
  WHERE draft_session_id = v_draft.id
    AND turn_number = v_draft.current_turn_number
    AND outcome = 'pending'
  FOR UPDATE;

  IF v_priv.id IS NULL THEN
    RETURN v_draft;
  END IF;

  v_used_passes := COALESCE((v_draft.passes_used ->> v_draft.current_player_id::text)::INTEGER, 0);

  IF v_draft.timeout_behavior = 'auto_pass'
     AND v_draft.allow_pass
     AND v_used_passes < v_draft.max_passes_per_player THEN
    INSERT INTO public.draft_passed_pokemon (
      draft_session_id,
      room_id,
      player_id,
      pokemon_id,
      turn_number,
      passed_via,
      passed_at
    ) VALUES (
      v_draft.id,
      v_draft.room_id,
      v_draft.current_player_id,
      v_priv.pokemon_id,
      v_draft.current_turn_number,
      'auto_timeout',
      v_now
    );

    UPDATE public.draft_private_turns
    SET outcome = 'auto_passed', resolved_at = v_now
    WHERE id = v_priv.id;

    UPDATE public.match_random_draws
    SET selection_status = 'passed'
    WHERE id = v_priv.draw_id;

    UPDATE public.draft_sessions
    SET
      passes_used = jsonb_set(
        passes_used,
        ARRAY[v_draft.current_player_id::text],
        to_jsonb(v_used_passes + 1),
        TRUE
      ),
      passed_count = passed_count + 1,
      current_turn_started_at = v_now,
      current_turn_expires_at = v_now + (v_draft.turn_duration_seconds * interval '1 second'),
      updated_at = v_now
    WHERE id = v_draft.id;

    -- Reroll replacement Pokémon for the SAME active player and SAME turn_number
    PERFORM public._issue_private_draft_turn_locked(
      v_draft.id,
      v_draft.current_player_id,
      v_draft.current_turn_number
    );

    SELECT * INTO v_draft
    FROM public.draft_sessions
    WHERE id = v_draft.id;

    RETURN v_draft;
  ELSE
    SELECT s INTO v_empty_slot
    FROM generate_series(1, v_draft.team_size) AS s
    WHERE s NOT IN (
      SELECT ts.slot_number
      FROM public.draft_team_slots ts
      WHERE ts.draft_session_id = v_draft.id
        AND ts.player_id = v_draft.current_player_id
    )
    ORDER BY s ASC
    LIMIT 1;

    IF v_empty_slot IS NULL THEN
      RAISE EXCEPTION '[NO_EMPTY_SLOT] No empty slots remaining for timeout auto-placement';
    END IF;

    INSERT INTO public.draft_team_slots (
      draft_session_id,
      room_id,
      player_id,
      slot_number,
      pokemon_id,
      turn_number,
      placed_via,
      placed_at
    ) VALUES (
      v_draft.id,
      v_draft.room_id,
      v_draft.current_player_id,
      v_empty_slot,
      v_priv.pokemon_id,
      v_draft.current_turn_number,
      'auto_timeout',
      v_now
    );

    UPDATE public.draft_private_turns
    SET
      outcome = 'auto_placed',
      placed_slot_number = v_empty_slot,
      resolved_at = v_now
    WHERE id = v_priv.id;

    UPDATE public.match_random_draws
    SET selection_status = 'placed'
    WHERE id = v_priv.draw_id;

    RETURN public._advance_draft_turn_locked(v_draft.id);
  END IF;
END;
$$;

-- -----------------------------------------------------------------------------
-- 3. Fix pass_draft_pokemon RPC: Skip & Reroll within the SAME turn
--    Never increments current_turn_number, turns_completed, or switches player.
-- -----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.pass_draft_pokemon(UUID, INTEGER, UUID);

CREATE OR REPLACE FUNCTION public.pass_draft_pokemon(
  p_room_id UUID,
  p_turn_number INTEGER,
  p_client_request_id UUID DEFAULT NULL,
  p_expected_pokemon_id INTEGER DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_draft public.draft_sessions;
  v_priv public.draft_private_turns;
  v_existing_pass public.draft_passed_pokemon;
  v_used_passes INTEGER := 0;
  v_new_pokemon_id INTEGER;
  v_now TIMESTAMPTZ := clock_timestamp();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;

  IF NOT public.is_active_room_member(p_room_id, v_uid) THEN
    RAISE EXCEPTION '[NOT_ROOM_MEMBER] Only active room members may skip Pokémon';
  END IF;

  SELECT * INTO v_draft
  FROM public.draft_sessions
  WHERE room_id = p_room_id
  FOR UPDATE;

  IF v_draft.id IS NULL THEN
    RAISE EXCEPTION '[DRAFT_NOT_FOUND] Draft session not found';
  END IF;

  -- Idempotent replay check: return prior pass without double-consuming skips or drawing again
  IF p_client_request_id IS NOT NULL THEN
    SELECT * INTO v_existing_pass
    FROM public.draft_passed_pokemon
    WHERE draft_session_id = v_draft.id
      AND player_id = v_uid
      AND client_request_id = p_client_request_id;

    IF v_existing_pass.id IS NOT NULL THEN
      SELECT pt.pokemon_id INTO v_new_pokemon_id
      FROM public.draft_private_turns pt
      WHERE pt.draft_session_id = v_draft.id
        AND pt.turn_number = v_draft.current_turn_number
        AND pt.active_player_id = v_uid
        AND pt.outcome = 'pending'
      LIMIT 1;

      RETURN jsonb_build_object(
        'passed', row_to_json(v_existing_pass),
        'draft_session', row_to_json(v_draft),
        'new_pokemon_id', v_new_pokemon_id,
        'same_turn_reroll', TRUE
      );
    END IF;
  END IF;

  IF v_draft.status <> 'active' THEN
    RAISE EXCEPTION '[DRAFT_COMPLETED] Draft has already finished';
  END IF;

  IF v_draft.current_player_id <> v_uid THEN
    RAISE EXCEPTION '[NOT_YOUR_TURN] It is currently the other trainer''s turn';
  END IF;

  IF v_draft.current_turn_number <> p_turn_number THEN
    RAISE EXCEPTION '[STALE_TURN] Turn % is no longer active', p_turn_number;
  END IF;

  IF v_now >= v_draft.current_turn_expires_at THEN
    RAISE EXCEPTION '[TURN_EXPIRED] Turn timer has expired';
  END IF;

  IF NOT v_draft.allow_pass THEN
    RAISE EXCEPTION '[PASS_DISABLED] Skipping is disabled for this match';
  END IF;

  v_used_passes := COALESCE((v_draft.passes_used ->> v_uid::text)::INTEGER, 0);
  IF v_used_passes >= v_draft.max_passes_per_player THEN
    RAISE EXCEPTION '[MAX_PASSES_REACHED] No skips remaining (%/% used). Place the revealed Pokémon to complete your turn.',
      v_used_passes, v_draft.max_passes_per_player;
  END IF;

  SELECT * INTO v_priv
  FROM public.draft_private_turns
  WHERE draft_session_id = v_draft.id
    AND turn_number = p_turn_number
    AND active_player_id = v_uid
    AND outcome = 'pending'
  FOR UPDATE;

  IF v_priv.id IS NULL THEN
    RAISE EXCEPTION '[TURN_ALREADY_RESOLVED] This turn has already been completed';
  END IF;

  -- Prevent concurrent/stale skip requests from accidentally skipping the replacement Pokémon
  IF p_expected_pokemon_id IS NOT NULL AND v_priv.pokemon_id <> p_expected_pokemon_id THEN
    RAISE EXCEPTION '[POKEMON_ALREADY_SKIPPED] That Pokémon was already skipped; decide on the newly drawn Pokémon.';
  END IF;

  INSERT INTO public.draft_passed_pokemon (
    draft_session_id,
    room_id,
    player_id,
    pokemon_id,
    turn_number,
    passed_via,
    client_request_id,
    passed_at
  ) VALUES (
    v_draft.id,
    v_draft.room_id,
    v_uid,
    v_priv.pokemon_id,
    p_turn_number,
    'manual',
    p_client_request_id,
    v_now
  )
  RETURNING * INTO v_existing_pass;

  UPDATE public.draft_private_turns
  SET outcome = 'passed', resolved_at = v_now
  WHERE id = v_priv.id;

  UPDATE public.match_random_draws
  SET selection_status = 'passed'
  WHERE id = v_priv.draw_id;

  UPDATE public.draft_sessions
  SET
    passes_used = jsonb_set(
      passes_used,
      ARRAY[v_uid::text],
      to_jsonb(v_used_passes + 1),
      TRUE
    ),
    passed_count = passed_count + 1,
    current_turn_started_at = v_now,
    current_turn_expires_at = v_now + (v_draft.turn_duration_seconds * interval '1 second'),
    updated_at = v_now
  WHERE id = v_draft.id;

  -- Draw & reveal replacement Pokémon for the SAME player and SAME turn_number
  v_new_pokemon_id := public._issue_private_draft_turn_locked(
    v_draft.id,
    v_uid,
    p_turn_number
  );

  SELECT * INTO v_draft
  FROM public.draft_sessions
  WHERE id = v_draft.id;

  RETURN jsonb_build_object(
    'passed', row_to_json(v_existing_pass),
    'draft_session', row_to_json(v_draft),
    'new_pokemon_id', v_new_pokemon_id,
    'same_turn_reroll', TRUE
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 4. Update get_private_draft_state skipped history ordering so multiple skips
--    in the same turn appear newest-first.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_private_draft_state(p_room_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_draft public.draft_sessions;
  v_priv public.draft_private_turns;
  v_slots JSONB := '[]'::jsonb;
  v_passed JSONB := '[]'::jsonb;
  v_private_payload JSONB := NULL;
  v_priv_pokemon JSONB := NULL;
  v_used_passes INTEGER := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;

  IF NOT public.is_active_room_member(p_room_id, v_uid) THEN
    RAISE EXCEPTION '[NOT_ROOM_MEMBER] Only active members of this room may access the draft';
  END IF;

  SELECT * INTO v_draft
  FROM public.draft_sessions
  WHERE room_id = p_room_id;

  IF v_draft.id IS NULL THEN
    RETURN jsonb_build_object(
      'draft_session', NULL,
      'slots', '[]'::jsonb,
      'passed', '[]'::jsonb,
      'private_turn', NULL,
      'server_time', clock_timestamp()
    );
  END IF;

  IF v_draft.status = 'active' AND clock_timestamp() >= v_draft.current_turn_expires_at THEN
    v_draft := public._resolve_draft_timeout_locked(v_draft.id);
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', ts.id,
        'player_id', ts.player_id,
        'slot_number', ts.slot_number,
        'pokemon_id', ts.pokemon_id,
        'turn_number', ts.turn_number,
        'placed_via', ts.placed_via,
        'placed_at', ts.placed_at,
        'pokemon', jsonb_build_object(
          'id', v.id,
          'species_id', v.species_id,
          'name', v.name,
          'display_name', v.display_name,
          'form_classification', v.form_classification,
          'primary_type', v.primary_type,
          'secondary_type', v.secondary_type,
          'base_stat_total', v.base_stat_total,
          'official_artwork_url', v.official_artwork_url,
          'front_default_sprite', v.front_default_sprite,
          'generation_id', v.generation_id,
          'generation_name', v.generation_name,
          'is_legendary', v.is_legendary,
          'is_mythical', v.is_mythical
        )
      )
      ORDER BY ts.player_id, ts.slot_number ASC
    ),
    '[]'::jsonb
  )
  INTO v_slots
  FROM public.draft_team_slots ts
  INNER JOIN public.pokemon_catalogue_view v ON v.id = ts.pokemon_id
  WHERE ts.draft_session_id = v_draft.id;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', dp.id,
        'player_id', dp.player_id,
        'pokemon_id', dp.pokemon_id,
        'turn_number', dp.turn_number,
        'passed_via', dp.passed_via,
        'passed_at', dp.passed_at,
        'pokemon', jsonb_build_object(
          'id', v.id,
          'species_id', v.species_id,
          'display_name', v.display_name,
          'primary_type', v.primary_type,
          'secondary_type', v.secondary_type,
          'official_artwork_url', v.official_artwork_url,
          'front_default_sprite', v.front_default_sprite
        )
      )
      ORDER BY dp.passed_at DESC, dp.turn_number DESC
    ),
    '[]'::jsonb
  )
  INTO v_passed
  FROM public.draft_passed_pokemon dp
  INNER JOIN public.pokemon_catalogue_view v ON v.id = dp.pokemon_id
  WHERE dp.draft_session_id = v_draft.id;

  IF v_draft.status = 'active' AND v_draft.current_player_id = v_uid THEN
    SELECT * INTO v_priv
    FROM public.draft_private_turns
    WHERE draft_session_id = v_draft.id
      AND turn_number = v_draft.current_turn_number
      AND active_player_id = v_uid
      AND outcome = 'pending';

    IF v_priv.id IS NOT NULL THEN
      SELECT jsonb_build_object(
        'id', p.id,
        'species_id', p.species_id,
        'name', p.name,
        'display_name', p.display_name,
        'form_classification', p.form_classification,
        'primary_type', p.primary_type,
        'secondary_type', p.secondary_type,
        'base_stat_total', p.base_stat_total,
        'official_artwork_url', p.official_artwork_url,
        'official_artwork_shiny_url', p.official_artwork_shiny_url,
        'front_default_sprite', p.front_default_sprite,
        'pokemon_species', jsonb_build_object(
          'generation_id', s.generation_id,
          'generation_name', s.generation_name,
          'is_legendary', s.is_legendary,
          'is_mythical', s.is_mythical
        ),
        'pokemon_stats', row_to_json(st),
        'pokemon_abilities', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'is_hidden', pa.is_hidden,
              'slot', pa.slot,
              'abilities', jsonb_build_object(
                'id', a.id,
                'name', a.name,
                'display_name', a.display_name
              )
            )
            ORDER BY pa.slot ASC
          )
          FROM public.pokemon_abilities pa
          INNER JOIN public.abilities a ON a.id = pa.ability_id
          WHERE pa.pokemon_id = p.id
        ), '[]'::jsonb)
      )
      INTO v_priv_pokemon
      FROM public.pokemon p
      INNER JOIN public.pokemon_species s ON s.id = p.species_id
      LEFT JOIN public.pokemon_stats st ON st.pokemon_id = p.id
      WHERE p.id = v_priv.pokemon_id;

      v_used_passes := COALESCE((v_draft.passes_used ->> v_uid::text)::INTEGER, 0);

      v_private_payload := jsonb_build_object(
        'turn_number', v_priv.turn_number,
        'active_player_id', v_priv.active_player_id,
        'can_pass', (v_draft.allow_pass AND v_used_passes < v_draft.max_passes_per_player),
        'passes_used', v_used_passes,
        'passes_remaining', GREATEST(0, v_draft.max_passes_per_player - v_used_passes),
        'pokemon', v_priv_pokemon
      );
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'draft_session', row_to_json(v_draft),
    'slots', v_slots,
    'passed', v_passed,
    'private_turn', v_private_payload,
    'server_time', clock_timestamp()
  );
END;
$$;

-- Re-apply explicit function grants for the updated signature
REVOKE ALL ON FUNCTION public.pass_draft_pokemon(UUID, INTEGER, UUID, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pass_draft_pokemon(UUID, INTEGER, UUID, INTEGER) TO authenticated;
