-- =============================================================================
-- Pokémon Draft Arena — Migration 014:
-- Fix match_random_draws.draw_number NOT NULL violation in
-- _issue_private_draft_turn_locked & reinforce draft/room Realtime delivery
-- =============================================================================

DROP FUNCTION IF EXISTS public._issue_private_draft_turn_locked(UUID, UUID, INTEGER);

CREATE OR REPLACE FUNCTION public._issue_private_draft_turn_locked(
  p_draft_session_id UUID,
  p_active_player_id UUID,
  p_turn_number INTEGER,
  p_is_cpu BOOLEAN DEFAULT FALSE
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_draft public.draft_sessions;
  v_sel public.match_selection_sessions;
  v_snap JSONB;
  v_cats TEXT[];
  v_types TEXT[];
  v_gens INTEGER[];
  v_pool_ids INTEGER[];
  v_remaining_count INTEGER := 0;
  v_rand_int INTEGER;
  v_pick_index INTEGER;
  v_selected_pokemon_id INTEGER;
  v_next_draw_num INTEGER;
  v_draw_id UUID;
BEGIN
  SELECT * INTO v_draft
  FROM public.draft_sessions
  WHERE id = p_draft_session_id
  FOR UPDATE;

  SELECT * INTO v_sel
  FROM public.match_selection_sessions
  WHERE id = v_draft.selection_session_id
  FOR UPDATE;

  v_snap := COALESCE(v_sel.filter_snapshot, '{}'::jsonb);

  IF jsonb_typeof(v_snap -> 'filter_categories') = 'array' THEN
    SELECT ARRAY(SELECT jsonb_array_elements_text(v_snap -> 'filter_categories')) INTO v_cats;
  ELSE
    v_cats := ARRAY['all']::text[];
  END IF;

  IF jsonb_typeof(v_snap -> 'filter_types') = 'array' THEN
    SELECT ARRAY(SELECT jsonb_array_elements_text(v_snap -> 'filter_types')) INTO v_types;
  ELSE
    v_types := '{}'::text[];
  END IF;

  IF jsonb_typeof(v_snap -> 'filter_generations') = 'array' THEN
    SELECT ARRAY(SELECT (jsonb_array_elements_text(v_snap -> 'filter_generations'))::INTEGER) INTO v_gens;
  ELSE
    v_gens := '{}'::integer[];
  END IF;

  SELECT ARRAY_AGG(e.pokemon_id)
  INTO v_pool_ids
  FROM public._query_eligible_pokemon_ids(
    v_cats,
    v_types,
    COALESCE(v_snap ->> 'type_match_mode', 'any'),
    v_gens,
    (v_snap ->> 'power_min_bst')::INTEGER,
    (v_snap ->> 'power_min_stat')::INTEGER,
    v_snap ->> 'power_min_stat_key',
    (v_snap ->> 'power_min_speed')::INTEGER,
    (v_snap ->> 'power_min_hp')::INTEGER
  ) e
  WHERE NOT EXISTS (
    SELECT 1 FROM public.match_random_draws d
    WHERE d.selection_session_id = v_sel.id AND d.pokemon_id = e.pokemon_id
  )
  AND NOT EXISTS (
    SELECT 1 FROM public.draft_private_turns pt
    WHERE pt.draft_session_id = v_draft.id AND pt.pokemon_id = e.pokemon_id
  )
  AND NOT EXISTS (
    SELECT 1 FROM public.draft_team_slots ts
    WHERE ts.draft_session_id = v_draft.id AND ts.pokemon_id = e.pokemon_id
  )
  AND NOT EXISTS (
    SELECT 1 FROM public.draft_passed_pokemon pp
    WHERE pp.draft_session_id = v_draft.id AND pp.pokemon_id = e.pokemon_id
  );

  v_remaining_count := COALESCE(array_length(v_pool_ids, 1), 0);
  IF v_remaining_count = 0 THEN
    RAISE EXCEPTION '[POOL_EXHAUSTED] No eligible Pokémon remain in the match pool';
  END IF;

  v_rand_int := abs(('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::integer);
  v_pick_index := (v_rand_int % v_remaining_count) + 1;
  v_selected_pokemon_id := v_pool_ids[v_pick_index];
  v_next_draw_num := COALESCE(v_sel.current_draw_number, 0) + 1;

  INSERT INTO public.match_random_draws (
    selection_session_id,
    room_id,
    draw_number,
    pokemon_id,
    drawn_by,
    drawn_by_cpu,
    selection_status,
    remaining_pool_count,
    selected_at
  ) VALUES (
    v_sel.id,
    v_draft.room_id,
    v_next_draw_num,
    v_selected_pokemon_id,
    CASE WHEN p_is_cpu THEN NULL ELSE p_active_player_id END,
    p_is_cpu,
    'revealed',
    GREATEST(0, v_remaining_count - 1),
    clock_timestamp()
  )
  RETURNING id INTO v_draw_id;

  UPDATE public.match_selection_sessions
  SET
    current_draw_number = v_next_draw_num,
    current_pokemon_id = NULL
  WHERE id = v_sel.id;

  UPDATE public.draft_sessions
  SET remaining_pool_count = GREATEST(0, v_remaining_count - 1)
  WHERE id = v_draft.id;

  INSERT INTO public.draft_private_turns (
    draft_session_id,
    room_id,
    turn_number,
    active_player_id,
    is_cpu,
    pokemon_id,
    draw_id,
    outcome
  ) VALUES (
    v_draft.id,
    v_draft.room_id,
    p_turn_number,
    CASE WHEN p_is_cpu THEN NULL ELSE p_active_player_id END,
    p_is_cpu,
    v_selected_pokemon_id,
    v_draw_id,
    'pending'
  );

  RETURN v_selected_pokemon_id;
END;
$$;

REVOKE ALL ON FUNCTION
  public._issue_private_draft_turn_locked(UUID, UUID, INTEGER, BOOLEAN)
FROM PUBLIC, anon;

-- Ensure Realtime replication works cleanly on all public draft & room tables
ALTER TABLE public.rooms REPLICA IDENTITY FULL;
ALTER TABLE public.room_members REPLICA IDENTITY FULL;
ALTER TABLE public.room_match_configs REPLICA IDENTITY FULL;
ALTER TABLE public.draft_sessions REPLICA IDENTITY FULL;
ALTER TABLE public.draft_team_slots REPLICA IDENTITY FULL;
ALTER TABLE public.draft_passed_pokemon REPLICA IDENTITY FULL;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH tbl IN ARRAY ARRAY[
      'rooms',
      'room_members',
      'room_match_configs',
      'draft_sessions',
      'draft_team_slots',
      'draft_passed_pokemon'
    ] LOOP
      IF NOT EXISTS (
        SELECT 1
        FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = tbl
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I;', tbl);
      END IF;
    END LOOP;
  END IF;
END;
$$;
