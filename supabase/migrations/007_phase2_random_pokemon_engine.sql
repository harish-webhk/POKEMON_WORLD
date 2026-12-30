-- =============================================================================
-- Pokémon Draft Arena — Migration 007 (Phase 2):
-- Server-Authoritative Random Pokémon Selection Engine & Advanced Filter System
-- Incremental migration preserving Phases 1–5 & Migration 006.
-- =============================================================================

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- -----------------------------------------------------------------------------
-- 1. Performance Indexes for Multi-Criteria Filtering on 1,351+ Varieties
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_pokemon_selection_core
  ON public.pokemon (species_id, form_classification, base_stat_total DESC, primary_type, secondary_type);

CREATE INDEX IF NOT EXISTS idx_pokemon_stats_selection
  ON public.pokemon_stats (pokemon_id, hp DESC, speed DESC, attack DESC, defense DESC, special_attack DESC, special_defense DESC);

-- -----------------------------------------------------------------------------
-- 2. Extend room_match_configs with Persisted Pokémon Selection Rules
-- -----------------------------------------------------------------------------
ALTER TABLE public.room_match_configs
  ADD COLUMN IF NOT EXISTS filter_categories TEXT[] NOT NULL DEFAULT ARRAY['all']::text[],
  ADD COLUMN IF NOT EXISTS filter_types TEXT[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS type_match_mode TEXT NOT NULL DEFAULT 'any',
  ADD COLUMN IF NOT EXISTS filter_generations INTEGER[] NOT NULL DEFAULT '{}'::integer[],
  ADD COLUMN IF NOT EXISTS power_min_bst INTEGER,
  ADD COLUMN IF NOT EXISTS power_min_stat INTEGER,
  ADD COLUMN IF NOT EXISTS power_min_stat_key TEXT NOT NULL DEFAULT 'any',
  ADD COLUMN IF NOT EXISTS power_min_speed INTEGER,
  ADD COLUMN IF NOT EXISTS power_min_hp INTEGER,
  ADD COLUMN IF NOT EXISTS filter_config_version INTEGER NOT NULL DEFAULT 1;

ALTER TABLE public.room_match_configs
  DROP CONSTRAINT IF EXISTS chk_rmc_type_match_mode,
  DROP CONSTRAINT IF EXISTS chk_rmc_power_min_bst,
  DROP CONSTRAINT IF EXISTS chk_rmc_power_min_stat,
  DROP CONSTRAINT IF EXISTS chk_rmc_power_min_stat_key,
  DROP CONSTRAINT IF EXISTS chk_rmc_power_min_speed,
  DROP CONSTRAINT IF EXISTS chk_rmc_power_min_hp;

ALTER TABLE public.room_match_configs
  ADD CONSTRAINT chk_rmc_type_match_mode
    CHECK (type_match_mode IN ('any', 'all')),
  ADD CONSTRAINT chk_rmc_power_min_bst
    CHECK (power_min_bst IS NULL OR power_min_bst BETWEEN 0 AND 1500),
  ADD CONSTRAINT chk_rmc_power_min_stat
    CHECK (power_min_stat IS NULL OR power_min_stat BETWEEN 0 AND 255),
  ADD CONSTRAINT chk_rmc_power_min_stat_key
    CHECK (power_min_stat_key IN ('any', 'attack', 'defense', 'special_attack', 'special_defense')),
  ADD CONSTRAINT chk_rmc_power_min_speed
    CHECK (power_min_speed IS NULL OR power_min_speed BETWEEN 0 AND 255),
  ADD CONSTRAINT chk_rmc_power_min_hp
    CHECK (power_min_hp IS NULL OR power_min_hp BETWEEN 0 AND 255);

-- -----------------------------------------------------------------------------
-- 3. Core Database-Backed Eligible Pool Filter Query (Zero Hardcoding)
-- Multiple selected categories combine with AND to narrow the eligible pool.
-- Generations come directly from pokemon_species.generation_id.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._query_eligible_pokemon_ids(
  p_categories TEXT[] DEFAULT ARRAY['all']::text[],
  p_types TEXT[] DEFAULT '{}'::text[],
  p_type_match_mode TEXT DEFAULT 'any',
  p_generations INTEGER[] DEFAULT '{}'::integer[],
  p_min_bst INTEGER DEFAULT NULL,
  p_min_stat INTEGER DEFAULT NULL,
  p_min_stat_key TEXT DEFAULT 'any',
  p_min_speed INTEGER DEFAULT NULL,
  p_min_hp INTEGER DEFAULT NULL
)
RETURNS TABLE (pokemon_id INTEGER)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cats TEXT[] := COALESCE(ARRAY(
    SELECT DISTINCT LOWER(trim(x))
    FROM unnest(COALESCE(p_categories, ARRAY['all']::text[])) AS x
    WHERE LOWER(trim(x)) <> 'all' AND trim(x) <> ''
  ), '{}'::text[]);
  v_types TEXT[] := COALESCE(ARRAY(
    SELECT DISTINCT LOWER(trim(x))
    FROM unnest(COALESCE(p_types, '{}'::text[])) AS x
    WHERE trim(x) <> ''
  ), '{}'::text[]);
  v_gens INTEGER[] := COALESCE(ARRAY(
    SELECT DISTINCT x
    FROM unnest(COALESCE(p_generations, '{}'::integer[])) AS x
    WHERE x BETWEEN 1 AND 9
  ), '{}'::integer[]);
  v_type_mode TEXT := CASE WHEN p_type_match_mode = 'all' THEN 'all' ELSE 'any' END;
  v_stat_key TEXT := CASE
    WHEN p_min_stat_key IN ('attack', 'defense', 'special_attack', 'special_defense') THEN p_min_stat_key
    ELSE 'any'
  END;
  v_effective_min_bst INTEGER := CASE
    WHEN 'powerful' = ANY(v_cats) THEN COALESCE(p_min_bst, 500)
    ELSE p_min_bst
  END;
BEGIN
  RETURN QUERY
  SELECT p.id AS pokemon_id
  FROM public.pokemon p
  INNER JOIN public.pokemon_species s ON s.id = p.species_id
  LEFT JOIN public.pokemon_stats st ON st.pokemon_id = p.id
  WHERE
    -- Category narrowing (AND across all selected non-'all' categories)
    (NOT ('mega' = ANY(v_cats)) OR p.form_classification = 'mega')
    AND (NOT ('legendary' = ANY(v_cats)) OR s.is_legendary = TRUE)
    AND (NOT ('mythical' = ANY(v_cats)) OR s.is_mythical = TRUE)
    AND (NOT ('regional' = ANY(v_cats)) OR p.form_classification = 'regional')
    AND (NOT ('alternate' = ANY(v_cats)) OR p.form_classification IN ('alternate', 'battle-only', 'gmax'))

    -- Type matching across both primary_type and secondary_type
    AND (
      COALESCE(array_length(v_types, 1), 0) = 0
      OR (
        v_type_mode = 'any'
        AND (p.primary_type = ANY(v_types) OR COALESCE(p.secondary_type, '') = ANY(v_types))
      )
      OR (
        v_type_mode = 'all'
        AND v_types <@ ARRAY_REMOVE(ARRAY[p.primary_type, p.secondary_type], NULL)
      )
    )

    -- Exact PokéAPI generation matching
    AND (
      COALESCE(array_length(v_gens, 1), 0) = 0
      OR s.generation_id = ANY(v_gens)
    )

    -- Base Stat Total & individual stat thresholds
    AND (v_effective_min_bst IS NULL OR p.base_stat_total >= v_effective_min_bst)
    AND (p_min_hp IS NULL OR COALESCE(st.hp, 0) >= p_min_hp)
    AND (p_min_speed IS NULL OR COALESCE(st.speed, 0) >= p_min_speed)
    AND (
      p_min_stat IS NULL
      OR (
        CASE v_stat_key
          WHEN 'attack' THEN COALESCE(st.attack, 0)
          WHEN 'defense' THEN COALESCE(st.defense, 0)
          WHEN 'special_attack' THEN COALESCE(st.special_attack, 0)
          WHEN 'special_defense' THEN COALESCE(st.special_defense, 0)
          ELSE GREATEST(
            COALESCE(st.hp, 0),
            COALESCE(st.attack, 0),
            COALESCE(st.defense, 0),
            COALESCE(st.special_attack, 0),
            COALESCE(st.special_defense, 0),
            COALESCE(st.speed, 0)
          )
        END
      ) >= p_min_stat
    );
END;
$$;

-- -----------------------------------------------------------------------------
-- 4. Paginated Single-Query Eligible Pool Preview RPC (Zero N+1)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.preview_eligible_pokemon_pool(
  p_categories TEXT[] DEFAULT ARRAY['all']::text[],
  p_types TEXT[] DEFAULT '{}'::text[],
  p_type_match_mode TEXT DEFAULT 'any',
  p_generations INTEGER[] DEFAULT '{}'::integer[],
  p_min_bst INTEGER DEFAULT NULL,
  p_min_stat INTEGER DEFAULT NULL,
  p_min_stat_key TEXT DEFAULT 'any',
  p_min_speed INTEGER DEFAULT NULL,
  p_min_hp INTEGER DEFAULT NULL,
  p_limit INTEGER DEFAULT 12,
  p_offset INTEGER DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_limit INTEGER := GREATEST(1, LEAST(COALESCE(p_limit, 12), 48));
  v_offset INTEGER := GREATEST(0, COALESCE(p_offset, 0));
  v_total_count INTEGER := 0;
  v_items JSONB := '[]'::jsonb;
BEGIN
  SELECT
    COALESCE(MAX(sub.total_count), 0),
    COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'id', sub.id,
          'species_id', sub.species_id,
          'name', sub.name,
          'display_name', sub.display_name,
          'form_classification', sub.form_classification,
          'primary_type', sub.primary_type,
          'secondary_type', sub.secondary_type,
          'base_stat_total', sub.base_stat_total,
          'official_artwork_url', sub.official_artwork_url,
          'front_default_sprite', sub.front_default_sprite,
          'generation_id', sub.generation_id,
          'generation_name', sub.generation_name,
          'is_legendary', sub.is_legendary,
          'is_mythical', sub.is_mythical,
          'hp', sub.hp,
          'attack', sub.attack,
          'defense', sub.defense,
          'special_attack', sub.special_attack,
          'special_defense', sub.special_defense,
          'speed', sub.speed
        )
        ORDER BY sub.species_id ASC, sub.is_default DESC, sub.id ASC
      ),
      '[]'::jsonb
    )
  INTO v_total_count, v_items
  FROM (
    SELECT
      v.id,
      v.species_id,
      v.name,
      v.display_name,
      v.form_classification,
      v.is_default,
      v.primary_type,
      v.secondary_type,
      v.base_stat_total,
      v.official_artwork_url,
      v.front_default_sprite,
      v.generation_id,
      v.generation_name,
      v.is_legendary,
      v.is_mythical,
      v.hp,
      v.attack,
      v.defense,
      v.special_attack,
      v.special_defense,
      v.speed,
      COUNT(*) OVER()::INTEGER AS total_count
    FROM public._query_eligible_pokemon_ids(
      p_categories,
      p_types,
      p_type_match_mode,
      p_generations,
      p_min_bst,
      p_min_stat,
      p_min_stat_key,
      p_min_speed,
      p_min_hp
    ) e
    INNER JOIN public.pokemon_catalogue_view v ON v.id = e.pokemon_id
    ORDER BY v.species_id ASC, v.is_default DESC, v.id ASC
    LIMIT v_limit
    OFFSET v_offset
  ) sub;

  IF v_total_count = 0 AND v_offset > 0 THEN
    SELECT COUNT(*)::INTEGER
    INTO v_total_count
    FROM public._query_eligible_pokemon_ids(
      p_categories,
      p_types,
      p_type_match_mode,
      p_generations,
      p_min_bst,
      p_min_stat,
      p_min_stat_key,
      p_min_speed,
      p_min_hp
    );
  END IF;

  RETURN jsonb_build_object(
    'total_count', v_total_count,
    'limit', v_limit,
    'offset', v_offset,
    'items', v_items
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 5. Host-Only Save Pokémon Selection Rules RPC
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.save_room_selection_filters(
  p_room_id UUID,
  p_categories TEXT[] DEFAULT ARRAY['all']::text[],
  p_types TEXT[] DEFAULT '{}'::text[],
  p_type_match_mode TEXT DEFAULT 'any',
  p_generations INTEGER[] DEFAULT '{}'::integer[],
  p_min_bst INTEGER DEFAULT NULL,
  p_min_stat INTEGER DEFAULT NULL,
  p_min_stat_key TEXT DEFAULT 'any',
  p_min_speed INTEGER DEFAULT NULL,
  p_min_hp INTEGER DEFAULT NULL
)
RETURNS public.room_match_configs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.rooms;
  v_valid_categories CONSTANT TEXT[] := ARRAY['all', 'powerful', 'mega', 'legendary', 'mythical', 'regional', 'alternate'];
  v_valid_types CONSTANT TEXT[] := ARRAY[
    'normal', 'fire', 'water', 'electric', 'grass', 'ice', 'fighting', 'poison',
    'ground', 'flying', 'psychic', 'bug', 'rock', 'ghost', 'dragon', 'dark', 'steel', 'fairy'
  ];
  v_cats TEXT[];
  v_types TEXT[];
  v_gens INTEGER[];
  v_type_mode TEXT := LOWER(COALESCE(p_type_match_mode, 'any'));
  v_stat_key TEXT := LOWER(COALESCE(p_min_stat_key, 'any'));
  v_config public.room_match_configs;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE id = p_room_id
  FOR UPDATE;

  IF v_room.id IS NULL THEN
    RAISE EXCEPTION '[ROOM_NOT_FOUND] Room not found';
  END IF;

  IF v_room.host_id <> v_uid THEN
    RAISE EXCEPTION '[HOST_ONLY] Only the room host can modify Pokémon selection rules';
  END IF;

  IF v_room.status <> 'waiting' THEN
    RAISE EXCEPTION '[SETUP_LOCKED] Selection rules are locked after the match starts';
  END IF;

  v_cats := COALESCE(ARRAY(
    SELECT DISTINCT LOWER(trim(x))
    FROM unnest(COALESCE(p_categories, ARRAY['all']::text[])) AS x
    WHERE trim(x) <> ''
  ), ARRAY['all']::text[]);

  IF array_length(v_cats, 1) IS NULL THEN
    v_cats := ARRAY['all']::text[];
  END IF;

  IF NOT (v_cats <@ v_valid_categories) THEN
    RAISE EXCEPTION '[INVALID_CATEGORY] One or more Pokémon categories are invalid';
  END IF;

  IF array_length(v_cats, 1) > 1 AND 'all' = ANY(v_cats) THEN
    v_cats := ARRAY_REMOVE(v_cats, 'all');
  END IF;

  v_types := COALESCE(ARRAY(
    SELECT DISTINCT LOWER(trim(x))
    FROM unnest(COALESCE(p_types, '{}'::text[])) AS x
    WHERE trim(x) <> ''
  ), '{}'::text[]);

  IF COALESCE(array_length(v_types, 1), 0) > 0 AND NOT (v_types <@ v_valid_types) THEN
    RAISE EXCEPTION '[INVALID_TYPE] One or more Pokémon types are invalid';
  END IF;

  IF v_type_mode NOT IN ('any', 'all') THEN
    RAISE EXCEPTION '[INVALID_TYPE_MODE] Type match mode must be "any" or "all"';
  END IF;

  v_gens := COALESCE(ARRAY(
    SELECT DISTINCT x
    FROM unnest(COALESCE(p_generations, '{}'::integer[])) AS x
    ORDER BY x ASC
  ), '{}'::integer[]);

  IF EXISTS (SELECT 1 FROM unnest(v_gens) g WHERE g < 1 OR g > 9) THEN
    RAISE EXCEPTION '[INVALID_GENERATION] Generations must be between 1 and 9';
  END IF;

  IF p_min_bst IS NOT NULL AND (p_min_bst < 0 OR p_min_bst > 1500) THEN
    RAISE EXCEPTION '[INVALID_BST] Minimum BST must be between 0 and 1500';
  END IF;

  IF p_min_stat IS NOT NULL AND (p_min_stat < 0 OR p_min_stat > 255) THEN
    RAISE EXCEPTION '[INVALID_STAT] Minimum individual stat must be between 0 and 255';
  END IF;

  IF v_stat_key NOT IN ('any', 'attack', 'defense', 'special_attack', 'special_defense') THEN
    RAISE EXCEPTION '[INVALID_STAT_KEY] Invalid individual stat target';
  END IF;

  IF p_min_speed IS NOT NULL AND (p_min_speed < 0 OR p_min_speed > 255) THEN
    RAISE EXCEPTION '[INVALID_SPEED] Minimum Speed must be between 0 and 255';
  END IF;

  IF p_min_hp IS NOT NULL AND (p_min_hp < 0 OR p_min_hp > 255) THEN
    RAISE EXCEPTION '[INVALID_HP] Minimum HP must be between 0 and 255';
  END IF;

  INSERT INTO public.room_match_configs (room_id, updated_by)
  VALUES (p_room_id, v_uid)
  ON CONFLICT (room_id) DO NOTHING;

  UPDATE public.room_match_configs
  SET
    updated_by = v_uid,
    filter_categories = v_cats,
    filter_types = v_types,
    type_match_mode = v_type_mode,
    filter_generations = v_gens,
    power_min_bst = p_min_bst,
    power_min_stat = p_min_stat,
    power_min_stat_key = v_stat_key,
    power_min_speed = p_min_speed,
    power_min_hp = p_min_hp,
    filter_status = 'configured',
    filter_config_version = filter_config_version + 1
  WHERE room_id = p_room_id
  RETURNING * INTO v_config;

  RETURN v_config;
END;
$$;

-- -----------------------------------------------------------------------------
-- 6. Match Selection Session & Append-Only Random Draw History Tables
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.match_selection_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL UNIQUE REFERENCES public.rooms(id) ON DELETE CASCADE,
  team_size INTEGER NOT NULL DEFAULT 6 CHECK (team_size BETWEEN 1 AND 12),
  max_players INTEGER NOT NULL DEFAULT 2 CHECK (max_players BETWEEN 2 AND 8),
  required_total_slots INTEGER NOT NULL DEFAULT 12 CHECK (required_total_slots >= 2),
  filter_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  filter_config_version INTEGER NOT NULL DEFAULT 1,
  eligible_pool_count INTEGER NOT NULL DEFAULT 0 CHECK (eligible_pool_count >= 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed')),
  current_draw_number INTEGER NOT NULL DEFAULT 0 CHECK (current_draw_number >= 0),
  current_pokemon_id INTEGER REFERENCES public.pokemon(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

DROP TRIGGER IF EXISTS trg_match_selection_sessions_updated_at ON public.match_selection_sessions;
CREATE TRIGGER trg_match_selection_sessions_updated_at
  BEFORE UPDATE ON public.match_selection_sessions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.match_random_draws (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  selection_session_id UUID NOT NULL REFERENCES public.match_selection_sessions(id) ON DELETE CASCADE,
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  draw_number INTEGER NOT NULL CHECK (draw_number >= 1),
  pokemon_id INTEGER NOT NULL REFERENCES public.pokemon(id),
  drawn_by UUID NOT NULL REFERENCES public.player_profiles(id),
  client_request_id UUID,
  selection_status TEXT NOT NULL DEFAULT 'revealed'
    CHECK (selection_status IN ('revealed', 'reserved_for_auction', 'completed')),
  remaining_pool_count INTEGER NOT NULL DEFAULT 0 CHECK (remaining_pool_count >= 0),
  selected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (selection_session_id, draw_number),
  UNIQUE (selection_session_id, pokemon_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_match_random_draws_idempotency
  ON public.match_random_draws (selection_session_id, client_request_id)
  WHERE client_request_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_match_random_draws_room_order
  ON public.match_random_draws (room_id, draw_number DESC);

-- -----------------------------------------------------------------------------
-- 7. Cryptographically Random Draw Internal Helper (Row-Locked & Idempotent)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._perform_random_draw_locked(
  p_session_id UUID,
  p_actor_id UUID,
  p_client_request_id UUID DEFAULT NULL
)
RETURNS public.match_random_draws
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_session public.match_selection_sessions;
  v_existing_draw public.match_random_draws;
  v_snap JSONB;
  v_cats TEXT[];
  v_types TEXT[];
  v_gens INTEGER[];
  v_pool_ids INTEGER[];
  v_remaining INTEGER;
  v_rand_int INTEGER;
  v_pick_index INTEGER;
  v_picked_pokemon_id INTEGER;
  v_next_draw_num INTEGER;
  v_new_draw public.match_random_draws;
BEGIN
  SELECT * INTO v_session
  FROM public.match_selection_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF v_session.id IS NULL THEN
    RAISE EXCEPTION '[SELECTION_NOT_FOUND] Match selection session not initialized';
  END IF;

  IF p_client_request_id IS NOT NULL THEN
    SELECT * INTO v_existing_draw
    FROM public.match_random_draws
    WHERE selection_session_id = v_session.id
      AND client_request_id = p_client_request_id;

    IF v_existing_draw.id IS NOT NULL THEN
      RETURN v_existing_draw;
    END IF;
  END IF;

  IF v_session.status <> 'active' THEN
    RAISE EXCEPTION '[SELECTION_COMPLETED] Match random selection has already completed';
  END IF;

  v_snap := COALESCE(v_session.filter_snapshot, '{}'::jsonb);
  v_cats := ARRAY(SELECT jsonb_array_elements_text(COALESCE(v_snap->'filter_categories', '["all"]'::jsonb)));
  v_types := ARRAY(SELECT jsonb_array_elements_text(COALESCE(v_snap->'filter_types', '[]'::jsonb)));
  v_gens := ARRAY(SELECT (jsonb_array_elements_text(COALESCE(v_snap->'filter_generations', '[]'::jsonb)))::INTEGER);

  SELECT ARRAY_AGG(e.pokemon_id ORDER BY e.pokemon_id ASC)
  INTO v_pool_ids
  FROM public._query_eligible_pokemon_ids(
    v_cats,
    v_types,
    COALESCE(v_snap->>'type_match_mode', 'any'),
    v_gens,
    NULLIF(v_snap->>'power_min_bst', '')::INTEGER,
    NULLIF(v_snap->>'power_min_stat', '')::INTEGER,
    COALESCE(v_snap->>'power_min_stat_key', 'any'),
    NULLIF(v_snap->>'power_min_speed', '')::INTEGER,
    NULLIF(v_snap->>'power_min_hp', '')::INTEGER
  ) e
  WHERE e.pokemon_id NOT IN (
    SELECT d.pokemon_id
    FROM public.match_random_draws d
    WHERE d.selection_session_id = v_session.id
  );

  v_remaining := COALESCE(array_length(v_pool_ids, 1), 0);
  IF v_remaining = 0 THEN
    UPDATE public.match_selection_sessions
    SET status = 'completed', completed_at = clock_timestamp()
    WHERE id = v_session.id;

    RAISE EXCEPTION '[NO_ELIGIBLE_POKEMON] No unselected eligible Pokémon remain in the match pool';
  END IF;

  v_rand_int := abs(('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::integer);
  v_pick_index := (v_rand_int % v_remaining) + 1;
  v_picked_pokemon_id := v_pool_ids[v_pick_index];
  v_next_draw_num := v_session.current_draw_number + 1;

  INSERT INTO public.match_random_draws (
    selection_session_id,
    room_id,
    draw_number,
    pokemon_id,
    drawn_by,
    client_request_id,
    selection_status,
    remaining_pool_count,
    selected_at
  ) VALUES (
    v_session.id,
    v_session.room_id,
    v_next_draw_num,
    v_picked_pokemon_id,
    p_actor_id,
    p_client_request_id,
    'revealed',
    v_remaining - 1,
    clock_timestamp()
  )
  RETURNING * INTO v_new_draw;

  UPDATE public.match_selection_sessions
  SET
    current_draw_number = v_next_draw_num,
    current_pokemon_id = v_picked_pokemon_id
  WHERE id = v_session.id;

  RETURN v_new_draw;
END;
$$;

-- -----------------------------------------------------------------------------
-- 8. Initialize Match Selection Snapshot & Draw #1 When Match Starts
-- Also hardens start_room() to validate eligible pool >= players × team_size
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.initialize_match_selection(
  p_room_id UUID,
  p_actor_id UUID DEFAULT NULL
)
RETURNS public.match_selection_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid UUID := COALESCE(p_actor_id, auth.uid());
  v_room public.rooms;
  v_cfg public.room_match_configs;
  v_active_count INTEGER;
  v_required_slots INTEGER;
  v_eligible_count INTEGER;
  v_existing public.match_selection_sessions;
  v_session public.match_selection_sessions;
  v_snapshot JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE id = p_room_id
  FOR UPDATE;

  IF v_room.id IS NULL THEN
    RAISE EXCEPTION '[ROOM_NOT_FOUND] Room not found';
  END IF;

  IF NOT public.is_active_room_member(p_room_id, v_uid) THEN
    RAISE EXCEPTION '[NOT_ROOM_MEMBER] Only active room members can initialize selection';
  END IF;

  SELECT * INTO v_existing
  FROM public.match_selection_sessions
  WHERE room_id = p_room_id;

  IF v_existing.id IS NOT NULL THEN
    RETURN v_existing;
  END IF;

  SELECT * INTO v_cfg
  FROM public.room_match_configs
  WHERE room_id = p_room_id;

  IF v_cfg.room_id IS NULL THEN
    INSERT INTO public.room_match_configs (room_id, updated_by)
    VALUES (p_room_id, v_room.host_id)
    RETURNING * INTO v_cfg;
  END IF;

  SELECT COUNT(*)::INTEGER INTO v_active_count
  FROM public.room_members
  WHERE room_id = p_room_id AND status = 'active';

  v_required_slots := GREATEST(2, v_active_count) * COALESCE(v_cfg.team_size, 6);

  SELECT COUNT(*)::INTEGER INTO v_eligible_count
  FROM public._query_eligible_pokemon_ids(
    v_cfg.filter_categories,
    v_cfg.filter_types,
    v_cfg.type_match_mode,
    v_cfg.filter_generations,
    v_cfg.power_min_bst,
    v_cfg.power_min_stat,
    v_cfg.power_min_stat_key,
    v_cfg.power_min_speed,
    v_cfg.power_min_hp
  );

  IF v_eligible_count < v_required_slots THEN
    RAISE EXCEPTION '[POOL_TOO_SMALL] Eligible Pokémon pool (% available) is smaller than required slots (% players × % Pokémon = %). Relax selection filters before starting.',
      v_eligible_count, GREATEST(2, v_active_count), COALESCE(v_cfg.team_size, 6), v_required_slots;
  END IF;

  v_snapshot := jsonb_build_object(
    'filter_categories', to_jsonb(v_cfg.filter_categories),
    'filter_types', to_jsonb(v_cfg.filter_types),
    'type_match_mode', v_cfg.type_match_mode,
    'filter_generations', to_jsonb(v_cfg.filter_generations),
    'power_min_bst', v_cfg.power_min_bst,
    'power_min_stat', v_cfg.power_min_stat,
    'power_min_stat_key', v_cfg.power_min_stat_key,
    'power_min_speed', v_cfg.power_min_speed,
    'power_min_hp', v_cfg.power_min_hp
  );

  INSERT INTO public.match_selection_sessions (
    room_id,
    team_size,
    max_players,
    required_total_slots,
    filter_snapshot,
    filter_config_version,
    eligible_pool_count,
    status
  ) VALUES (
    p_room_id,
    COALESCE(v_cfg.team_size, 6),
    v_room.max_players,
    v_required_slots,
    v_snapshot,
    COALESCE(v_cfg.filter_config_version, 1),
    v_eligible_count,
    'active'
  )
  RETURNING * INTO v_session;

  -- Lock room_match_configs and reveal Draw #1 atomically
  UPDATE public.room_match_configs
  SET setup_status = 'locked'
  WHERE room_id = p_room_id;

  PERFORM public._perform_random_draw_locked(v_session.id, v_uid, NULL);

  SELECT * INTO v_session
  FROM public.match_selection_sessions
  WHERE id = v_session.id;

  RETURN v_session;
END;
$$;

-- Update start_room() so starting the match validates pool capacity & initializes Draw #1
CREATE OR REPLACE FUNCTION public.start_room(p_room_id UUID)
RETURNS public.rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.rooms;
  v_active_count INTEGER;
  v_unready_count INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE id = p_room_id
  FOR UPDATE;

  IF v_room.id IS NULL THEN
    RAISE EXCEPTION 'Room not found';
  END IF;

  IF v_room.host_id <> v_uid THEN
    RAISE EXCEPTION 'Only the room host can start the room';
  END IF;

  IF v_room.status <> 'waiting' THEN
    RAISE EXCEPTION 'Room cannot be started from status "%"', v_room.status;
  END IF;

  SELECT
    COUNT(*)::INTEGER,
    COUNT(*) FILTER (WHERE is_ready = FALSE)::INTEGER
  INTO v_active_count, v_unready_count
  FROM public.room_members
  WHERE room_id = p_room_id AND status = 'active';

  IF v_active_count < v_room.min_players THEN
    RAISE EXCEPTION 'At least % players are required to start (currently %)', v_room.min_players, v_active_count;
  END IF;

  IF v_unready_count > 0 THEN
    RAISE EXCEPTION 'All joined players must be ready before starting (% unready)', v_unready_count;
  END IF;

  -- Validate pool capacity, snapshot filters, lock config & generate Draw #1
  PERFORM public.initialize_match_selection(p_room_id, v_uid);

  UPDATE public.rooms
  SET status = 'pre_auction', started_at = NOW()
  WHERE id = p_room_id
  RETURNING * INTO v_room;

  RETURN v_room;
END;
$$;

-- -----------------------------------------------------------------------------
-- 9. Draw Next Random Pokémon RPC (Authenticated Members, Concurrency Safe)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.draw_next_random_pokemon(
  p_room_id UUID,
  p_client_request_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.rooms;
  v_session public.match_selection_sessions;
  v_draw public.match_random_draws;
  v_pokemon JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE id = p_room_id;

  IF v_room.id IS NULL THEN
    RAISE EXCEPTION '[ROOM_NOT_FOUND] Room not found';
  END IF;

  IF NOT public.is_active_room_member(p_room_id, v_uid) THEN
    RAISE EXCEPTION '[NOT_ROOM_MEMBER] Only active members of this room can request a random draw';
  END IF;

  IF v_room.status NOT IN ('pre_auction', 'in_auction') THEN
    RAISE EXCEPTION '[INVALID_MATCH_STATE] Match must be started before drawing random Pokémon (status: %)', v_room.status;
  END IF;

  SELECT * INTO v_session
  FROM public.match_selection_sessions
  WHERE room_id = p_room_id;

  IF v_session.id IS NULL THEN
    v_session := public.initialize_match_selection(p_room_id, v_uid);
    SELECT * INTO v_draw
    FROM public.match_random_draws
    WHERE selection_session_id = v_session.id
    ORDER BY draw_number DESC
    LIMIT 1;
  ELSE
    v_draw := public._perform_random_draw_locked(v_session.id, v_uid, p_client_request_id);
    SELECT * INTO v_session
    FROM public.match_selection_sessions
    WHERE id = v_session.id;
  END IF;

  SELECT to_jsonb(v) INTO v_pokemon
  FROM public.pokemon_catalogue_view v
  WHERE v.id = v_draw.pokemon_id;

  RETURN jsonb_build_object(
    'session', row_to_json(v_session),
    'draw', row_to_json(v_draw),
    'pokemon', v_pokemon
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 10. RLS, Least-Privilege Grants & Realtime Replication
-- -----------------------------------------------------------------------------
ALTER TABLE public.match_selection_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.match_random_draws ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON
  public.match_selection_sessions,
  public.match_random_draws
TO authenticated;

REVOKE ALL ON FUNCTION
  public._query_eligible_pokemon_ids(TEXT[], TEXT[], TEXT, INTEGER[], INTEGER, INTEGER, TEXT, INTEGER, INTEGER),
  public.preview_eligible_pokemon_pool(TEXT[], TEXT[], TEXT, INTEGER[], INTEGER, INTEGER, TEXT, INTEGER, INTEGER, INTEGER, INTEGER),
  public.save_room_selection_filters(UUID, TEXT[], TEXT[], TEXT, INTEGER[], INTEGER, INTEGER, TEXT, INTEGER, INTEGER),
  public._perform_random_draw_locked(UUID, UUID, UUID),
  public.initialize_match_selection(UUID, UUID),
  public.draw_next_random_pokemon(UUID, UUID)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.preview_eligible_pokemon_pool(TEXT[], TEXT[], TEXT, INTEGER[], INTEGER, INTEGER, TEXT, INTEGER, INTEGER, INTEGER, INTEGER),
  public.save_room_selection_filters(UUID, TEXT[], TEXT[], TEXT, INTEGER[], INTEGER, INTEGER, TEXT, INTEGER, INTEGER),
  public.initialize_match_selection(UUID, UUID),
  public.draw_next_random_pokemon(UUID, UUID)
TO authenticated;

DROP POLICY IF EXISTS "Room members can view match_selection_sessions" ON public.match_selection_sessions;
CREATE POLICY "Room members can view match_selection_sessions"
  ON public.match_selection_sessions FOR SELECT
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.rooms r WHERE r.id = room_id AND r.host_id = auth.uid())
    OR public.is_active_room_member(room_id, auth.uid())
  );

DROP POLICY IF EXISTS "Room members can view match_random_draws" ON public.match_random_draws;
CREATE POLICY "Room members can view match_random_draws"
  ON public.match_random_draws FOR SELECT
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.rooms r WHERE r.id = room_id AND r.host_id = auth.uid())
    OR public.is_active_room_member(room_id, auth.uid())
  );

ALTER TABLE public.match_selection_sessions REPLICA IDENTITY FULL;
ALTER TABLE public.match_random_draws REPLICA IDENTITY FULL;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH tbl IN ARRAY ARRAY['match_selection_sessions', 'match_random_draws']
    LOOP
      IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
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
