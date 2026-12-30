-- =============================================================================
-- Pokémon Draft Arena — Migration 022:
-- PokéDraft Configurable Battle-Mechanic Role System
--
-- Features:
--   1. Adds selected_roles TEXT[] on room_match_configs & draft_sessions with
--      default ['hp','attack','defense','speed','type_advantage','support'].
--   2. Expands draft team_size / slot_number checks cleanly to 1..13 so any
--      configured subset (up to all 13 Battle-Mechanic Roles) is supported.
--   3. Adds host-only save_room_role_config(room_id, selected_roles, team_size)
--      validating unique role IDs and exact team_size match.
--   4. Enforces valid role config in initialize_private_draft & locks roles
--      into draft_sessions.
--   5. Updates execute_cpu_draft_step so CPU places Pokémon by the configured
--      Battle-Mechanic Role rules.
--   6. Enriches get_private_draft_state slot & private reveal payloads with
--      real pokemon_stats & pokemon_moves for transparent role scoring.
--   7. Completely preserves PokéAuction, Pokédex data, and battle tables.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Schema Extensions (Non-Destructive)
-- -----------------------------------------------------------------------------
ALTER TABLE public.room_match_configs
  ADD COLUMN IF NOT EXISTS selected_roles TEXT[] NOT NULL
  DEFAULT ARRAY['hp', 'attack', 'defense', 'speed', 'type_advantage', 'support']::TEXT[];

ALTER TABLE public.draft_sessions
  ADD COLUMN IF NOT EXISTS selected_roles TEXT[] NOT NULL
  DEFAULT ARRAY['hp', 'attack', 'defense', 'speed', 'type_advantage', 'support']::TEXT[];

DO $$
DECLARE
  v_con RECORD;
BEGIN
  FOR v_con IN
    SELECT conrelid::regclass AS tbl, conname
    FROM pg_constraint
    WHERE contype = 'c'
      AND (
        (conrelid = 'public.draft_sessions'::regclass AND pg_get_constraintdef(oid) LIKE '%team_size%')
        OR (conrelid = 'public.draft_team_slots'::regclass AND pg_get_constraintdef(oid) LIKE '%slot_number%')
      )
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT IF EXISTS %I;', v_con.tbl, v_con.conname);
  END LOOP;
END;
$$;

ALTER TABLE public.draft_sessions
  ADD CONSTRAINT chk_draft_sessions_team_size_v2 CHECK (team_size BETWEEN 1 AND 13);

ALTER TABLE public.draft_team_slots
  ADD CONSTRAINT chk_draft_team_slots_slot_v2 CHECK (slot_number BETWEEN 1 AND 13);

-- -----------------------------------------------------------------------------
-- 2. Role Array Validation Helper
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._validate_pokedraft_roles(
  p_roles TEXT[],
  p_team_size INTEGER
)
RETURNS TEXT[]
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_allowed CONSTANT TEXT[] := ARRAY[
    'hp', 'attack', 'defense', 'special_attack', 'special_defense',
    'speed', 'accuracy', 'critical_hit', 'type_advantage', 'ability',
    'support', 'tank', 'iq'
  ];
  v_clean TEXT[] := ARRAY[]::TEXT[];
  v_item TEXT;
BEGIN
  IF p_roles IS NULL OR array_length(p_roles, 1) IS NULL THEN
    RAISE EXCEPTION '[INVALID_ROLES] Select at least 1 Battle-Mechanic Role';
  END IF;

  FOREACH v_item IN ARRAY p_roles LOOP
    v_item := LOWER(TRIM(COALESCE(v_item, '')));
    IF NOT (v_item = ANY(v_allowed)) THEN
      RAISE EXCEPTION '[INVALID_ROLES] Unknown role "%". Allowed: HP, Attack, Defense, Special Attack, Special Defense, Speed, Accuracy, Critical Hit, Type Advantage, Ability, Support, Tank, IQ', v_item;
    END IF;
    IF v_item = ANY(v_clean) THEN
      RAISE EXCEPTION '[INVALID_ROLES] Duplicate role "%" is not allowed', v_item;
    END IF;
    v_clean := array_append(v_clean, v_item);
  END LOOP;

  IF p_team_size IS NULL OR p_team_size < 1 OR p_team_size > 13 THEN
    RAISE EXCEPTION '[INVALID_TEAM_SIZE] PokéDraft team size must be between 1 and 13';
  END IF;

  IF array_length(v_clean, 1) <> p_team_size THEN
    RAISE EXCEPTION '[ROLE_COUNT_MISMATCH] Selected roles (%) must equal configured team size (%)',
      array_length(v_clean, 1), p_team_size;
  END IF;

  RETURN v_clean;
END;
$$;

-- -----------------------------------------------------------------------------
-- 3. Host-Only Save Room Role Configuration RPC (Synced via Realtime)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.save_room_role_config(
  p_room_id UUID,
  p_selected_roles TEXT[],
  p_team_size INTEGER DEFAULT NULL
)
RETURNS public.room_match_configs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.rooms;
  v_cfg public.room_match_configs;
  v_target_team_size INTEGER;
  v_clean_roles TEXT[];
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;

  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id FOR UPDATE;
  IF v_room.id IS NULL THEN
    RAISE EXCEPTION '[ROOM_NOT_FOUND] Room not found';
  END IF;
  IF v_room.host_id <> v_uid THEN
    RAISE EXCEPTION '[HOST_ONLY] Only the room host can update Team Role Configuration';
  END IF;
  IF v_room.status <> 'waiting' THEN
    RAISE EXCEPTION '[SETUP_LOCKED] Role configuration is locked after the draft starts';
  END IF;

  SELECT * INTO v_cfg FROM public.room_match_configs WHERE room_id = p_room_id FOR UPDATE;
  v_target_team_size := COALESCE(p_team_size, v_cfg.team_size, 6);
  v_clean_roles := public._validate_pokedraft_roles(p_selected_roles, v_target_team_size);

  UPDATE public.room_match_configs
  SET
    updated_by = v_uid,
    team_size = v_target_team_size,
    selected_roles = v_clean_roles
  WHERE room_id = p_room_id
  RETURNING * INTO v_cfg;

  RETURN v_cfg;
END;
$$;

-- -----------------------------------------------------------------------------
-- 4. Enforce Role Configuration inside initialize_private_draft
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.initialize_private_draft(
  p_room_id UUID,
  p_actor_id UUID DEFAULT NULL
)
RETURNS public.draft_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid UUID := COALESCE(p_actor_id, auth.uid());
  v_room public.rooms;
  v_cfg public.room_match_configs;
  v_guest_id UUID := NULL;
  v_required_pool INTEGER;
  v_eligible_count INTEGER;
  v_existing_draft public.draft_sessions;
  v_sel public.match_selection_sessions;
  v_draft public.draft_sessions;
  v_snapshot JSONB;
  v_roles TEXT[];
  v_team_size INTEGER;
  v_now TIMESTAMPTZ := clock_timestamp();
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

  SELECT * INTO v_existing_draft
  FROM public.draft_sessions
  WHERE room_id = p_room_id;

  IF v_existing_draft.id IS NOT NULL THEN
    RETURN v_existing_draft;
  END IF;

  IF v_room.host_id <> v_uid THEN
    RAISE EXCEPTION '[HOST_ONLY] Only the room host may initialize the draft';
  END IF;

  IF NOT v_room.is_cpu_match THEN
    SELECT rm.player_id INTO v_guest_id
    FROM public.room_members rm
    WHERE rm.room_id = p_room_id
      AND rm.status = 'active'
      AND rm.player_id <> v_room.host_id
    ORDER BY rm.joined_at ASC
    LIMIT 1;

    IF v_guest_id IS NULL THEN
      RAISE EXCEPTION '[OPPONENT_REQUIRED] At least 2 players must join before starting PokéDraft';
    END IF;
  END IF;

  SELECT * INTO v_cfg
  FROM public.room_match_configs
  WHERE room_id = p_room_id;

  IF v_cfg.room_id IS NULL THEN
    INSERT INTO public.room_match_configs (room_id, updated_by)
    VALUES (p_room_id, v_uid)
    ON CONFLICT (room_id) DO NOTHING;
    SELECT * INTO v_cfg FROM public.room_match_configs WHERE room_id = p_room_id;
  END IF;

  v_team_size := COALESCE(v_cfg.team_size, 6);
  v_roles := COALESCE(
    v_cfg.selected_roles,
    (ARRAY['hp','attack','defense','speed','type_advantage','support','special_attack','special_defense','ability','tank','iq','critical_hit','accuracy'])[1:v_team_size]
  );
  v_roles := public._validate_pokedraft_roles(v_roles, v_team_size);

  v_required_pool := 2 * v_team_size;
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

  IF v_eligible_count < v_required_pool THEN
    RAISE EXCEPTION '[POOL_TOO_SMALL] Eligible Pokémon pool (% available) is smaller than required (%).',
      v_eligible_count, v_required_pool;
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
    'power_min_hp', v_cfg.power_min_hp,
    'selected_roles', to_jsonb(v_roles)
  );

  SELECT * INTO v_sel FROM public.match_selection_sessions WHERE room_id = p_room_id;

  IF v_sel.id IS NULL THEN
    INSERT INTO public.match_selection_sessions (
      room_id, team_size, max_players, required_total_slots,
      filter_snapshot, filter_config_version, eligible_pool_count, status
    ) VALUES (
      p_room_id,
      v_team_size,
      2,
      2 * v_team_size,
      v_snapshot,
      COALESCE(v_cfg.filter_config_version, 1),
      v_eligible_count,
      'active'
    )
    RETURNING * INTO v_sel;
  END IF;

  INSERT INTO public.draft_sessions (
    room_id,
    selection_session_id,
    host_id,
    guest_id,
    team_size,
    selected_roles,
    turn_duration_seconds,
    allow_pass,
    max_passes_per_player,
    timeout_behavior,
    draft_order,
    current_turn_number,
    current_player_id,
    current_turn_is_cpu,
    current_turn_started_at,
    current_turn_expires_at,
    turns_completed,
    passes_used,
    remaining_pool_count,
    status
  ) VALUES (
    p_room_id,
    v_sel.id,
    v_room.host_id,
    v_guest_id,
    v_team_size,
    v_roles,
    COALESCE(v_cfg.draft_turn_duration_seconds, 30),
    COALESCE(v_cfg.allow_pass, TRUE),
    COALESCE(v_cfg.max_passes_per_player, 5),
    COALESCE(v_cfg.timeout_behavior, 'auto_place'),
    COALESCE(v_cfg.draft_order, 'alternating'),
    1,
    v_room.host_id,
    FALSE,
    v_now,
    v_now + (COALESCE(v_cfg.draft_turn_duration_seconds, 30) * interval '1 second'),
    0,
    CASE
      WHEN v_room.is_cpu_match THEN jsonb_build_object(v_room.host_id::text, 0, 'cpu', 0)
      ELSE jsonb_build_object(v_room.host_id::text, 0, v_guest_id::text, 0)
    END,
    v_eligible_count,
    'active'
  )
  RETURNING * INTO v_draft;

  PERFORM public._issue_private_draft_turn_locked(v_draft.id, v_room.host_id, 1, FALSE);

  UPDATE public.rooms
  SET status = 'in_draft', started_at = COALESCE(started_at, v_now)
  WHERE id = p_room_id;

  SELECT * INTO v_draft FROM public.draft_sessions WHERE id = v_draft.id;
  RETURN v_draft;
END;
$$;

-- -----------------------------------------------------------------------------
-- 5. Update execute_cpu_draft_step: CPU assigns slots using configured Battle-Mechanic Roles
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.execute_cpu_draft_step(
  p_room_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.rooms;
  v_draft public.draft_sessions;
  v_priv public.draft_private_turns;
  v_mon RECORD;
  v_used_passes INTEGER := 0;
  v_should_skip BOOLEAN := FALSE;
  v_dup_type BOOLEAN := FALSE;
  v_target_slot INTEGER;
  v_now TIMESTAMPTZ := clock_timestamp();
  v_new_pokemon_id INTEGER;
  v_skip_threshold INTEGER := 0;
  v_dup_threshold INTEGER := 0;
  v_roles TEXT[];
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;

  IF NOT public.is_active_room_member(p_room_id, v_uid) THEN
    RAISE EXCEPTION '[NOT_ROOM_MEMBER] Only active members may advance CPU turns';
  END IF;

  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id;
  IF NOT v_room.is_cpu_match THEN
    RAISE EXCEPTION '[NOT_CPU_MATCH] Room is not configured for CPU play';
  END IF;

  SELECT * INTO v_draft FROM public.draft_sessions WHERE room_id = p_room_id FOR UPDATE;
  IF v_draft.id IS NULL OR v_draft.status <> 'active' OR NOT v_draft.current_turn_is_cpu THEN
    RETURN jsonb_build_object('acted', FALSE, 'draft_session', row_to_json(v_draft));
  END IF;

  SELECT * INTO v_priv
  FROM public.draft_private_turns
  WHERE draft_session_id = v_draft.id
    AND turn_number = v_draft.current_turn_number
    AND is_cpu = TRUE
    AND outcome = 'pending'
  FOR UPDATE;

  IF v_priv.id IS NULL THEN
    RETURN jsonb_build_object('acted', FALSE, 'draft_session', row_to_json(v_draft));
  END IF;

  SELECT
    p.id, p.name, p.primary_type, p.secondary_type, p.base_stat_total,
    COALESCE(st.hp, 65) AS hp,
    COALESCE(st.attack, 65) AS attack,
    COALESCE(st.defense, 65) AS defense,
    COALESCE(st.special_attack, 65) AS special_attack,
    COALESCE(st.special_defense, 65) AS special_defense,
    COALESCE(st.speed, 65) AS speed,
    (SELECT COUNT(*)::INTEGER FROM public.pokemon_abilities pa WHERE pa.pokemon_id = p.id) AS ability_count,
    (
      SELECT COALESCE(AVG(LEAST(100, m.accuracy)), 88)::NUMERIC
      FROM public.pokemon_moves pm
      INNER JOIN public.moves m ON m.id = pm.move_id
      WHERE pm.pokemon_id = p.id AND m.accuracy IS NOT NULL AND m.accuracy > 0
    ) AS avg_move_accuracy,
    (
      SELECT COUNT(*)::INTEGER
      FROM public.pokemon_moves pm
      INNER JOIN public.moves m ON m.id = pm.move_id
      WHERE pm.pokemon_id = p.id AND LOWER(COALESCE(m.short_effect, '')) LIKE '%critical hit%'
    ) AS crit_move_count
  INTO v_mon
  FROM public.pokemon p
  LEFT JOIN public.pokemon_stats st ON st.pokemon_id = p.id
  WHERE p.id = v_priv.pokemon_id;

  SELECT EXISTS (
    SELECT 1
    FROM public.draft_team_slots ts
    INNER JOIN public.pokemon ep ON ep.id = ts.pokemon_id
    WHERE ts.draft_session_id = v_draft.id
      AND ts.is_cpu = TRUE
      AND ep.primary_type = v_mon.primary_type
  ) INTO v_dup_type;

  v_used_passes := COALESCE((v_draft.passes_used ->> 'cpu')::INTEGER, 0);

  IF v_draft.allow_pass AND v_used_passes < v_draft.max_passes_per_player THEN
    v_skip_threshold := CASE
      WHEN v_room.cpu_difficulty = 'expert' THEN 490
      WHEN v_room.cpu_difficulty = 'hard' THEN 455
      WHEN v_room.cpu_difficulty = 'normal' THEN 370
      ELSE 0
    END;
    v_dup_threshold := CASE
      WHEN v_room.cpu_difficulty = 'expert' THEN 550
      WHEN v_room.cpu_difficulty = 'hard' THEN 505
      ELSE 0
    END;

    IF COALESCE(v_mon.base_stat_total, 0) < v_skip_threshold THEN
      v_should_skip := TRUE;
    ELSIF v_room.cpu_difficulty IN ('hard', 'expert')
      AND v_dup_type
      AND COALESCE(v_mon.base_stat_total, 0) < v_dup_threshold THEN
      v_should_skip := TRUE;
    END IF;
  END IF;

  IF v_should_skip THEN
    INSERT INTO public.draft_passed_pokemon (
      draft_session_id, room_id, player_id, is_cpu, pokemon_id, turn_number, passed_via, passed_at
    ) VALUES (
      v_draft.id, v_draft.room_id, NULL, TRUE, v_priv.pokemon_id, v_draft.current_turn_number, 'manual', v_now
    );

    UPDATE public.draft_private_turns
    SET outcome = 'passed', resolved_at = v_now
    WHERE id = v_priv.id;

    UPDATE public.match_random_draws
    SET selection_status = 'passed'
    WHERE id = v_priv.draw_id;

    UPDATE public.draft_sessions
    SET
      passes_used = jsonb_set(passes_used, ARRAY['cpu'], to_jsonb(v_used_passes + 1), TRUE),
      passed_count = passed_count + 1,
      current_turn_started_at = v_now,
      current_turn_expires_at = v_now + (v_draft.turn_duration_seconds * interval '1 second')
    WHERE id = v_draft.id;

    v_new_pokemon_id := public._issue_private_draft_turn_locked(
      v_draft.id, NULL, v_draft.current_turn_number, TRUE
    );

    SELECT * INTO v_draft FROM public.draft_sessions WHERE id = v_draft.id;
    RETURN jsonb_build_object(
      'acted', TRUE,
      'action', 'skip',
      'pokemon_id', v_priv.pokemon_id,
      'new_pokemon_id', v_new_pokemon_id,
      'draft_session', row_to_json(v_draft)
    );
  END IF;

  v_roles := COALESCE(
    v_draft.selected_roles,
    ARRAY['hp', 'attack', 'defense', 'speed', 'type_advantage', 'support']::TEXT[]
  );

  IF v_room.cpu_difficulty IN ('hard', 'expert') THEN
    SELECT s INTO v_target_slot
    FROM generate_series(1, v_draft.team_size) AS s
    WHERE NOT EXISTS (
      SELECT 1 FROM public.draft_team_slots ts
      WHERE ts.draft_session_id = v_draft.id AND ts.is_cpu = TRUE AND ts.slot_number = s
    )
    ORDER BY (
      CASE COALESCE(v_roles[s], 'hp')
        WHEN 'hp' THEN v_mon.hp::NUMERIC
        WHEN 'attack' THEN v_mon.attack::NUMERIC
        WHEN 'defense' THEN v_mon.defense::NUMERIC
        WHEN 'special_attack' THEN v_mon.special_attack::NUMERIC
        WHEN 'special_defense' THEN v_mon.special_defense::NUMERIC
        WHEN 'speed' THEN v_mon.speed::NUMERIC
        WHEN 'accuracy' THEN COALESCE(v_mon.avg_move_accuracy, 88)
        WHEN 'critical_hit' THEN (45 + LEAST(45, COALESCE(v_mon.crit_move_count, 0) * 16) + v_mon.speed * 0.18)
        WHEN 'type_advantage' THEN (CASE WHEN v_mon.secondary_type IS NOT NULL THEN 88 ELSE 76 END)::NUMERIC
        WHEN 'ability' THEN (65 + LEAST(24, COALESCE(v_mon.ability_count, 1) * 10))::NUMERIC
        WHEN 'support' THEN ((v_mon.defense + v_mon.special_defense) * 0.35 + v_mon.hp * 0.2)
        WHEN 'tank' THEN (v_mon.hp * 0.45 + v_mon.defense * 0.32 + v_mon.special_defense * 0.32)
        WHEN 'iq' THEN (45 + LEAST(v_mon.attack, v_mon.special_attack) * 0.25 + COALESCE(v_mon.base_stat_total, 400) * 0.08 + CASE WHEN v_mon.secondary_type IS NOT NULL THEN 14 ELSE 4 END)
        ELSE COALESCE(v_mon.base_stat_total, 400)::NUMERIC
      END
    ) DESC, s ASC
    LIMIT 1;
  ELSE
    SELECT s INTO v_target_slot
    FROM generate_series(1, v_draft.team_size) AS s
    WHERE NOT EXISTS (
      SELECT 1 FROM public.draft_team_slots ts
      WHERE ts.draft_session_id = v_draft.id AND ts.is_cpu = TRUE AND ts.slot_number = s
    )
    ORDER BY s ASC LIMIT 1;
  END IF;

  INSERT INTO public.draft_team_slots (
    draft_session_id, room_id, player_id, is_cpu, slot_number, pokemon_id, turn_number, placed_via, placed_at
  ) VALUES (
    v_draft.id, v_draft.room_id, NULL, TRUE, v_target_slot, v_priv.pokemon_id, v_draft.current_turn_number, 'manual', v_now
  );

  UPDATE public.draft_private_turns
  SET outcome = 'placed', placed_slot_number = v_target_slot, resolved_at = v_now
  WHERE id = v_priv.id;

  UPDATE public.match_random_draws
  SET selection_status = 'placed'
  WHERE id = v_priv.draw_id;

  v_draft := public._advance_draft_turn_locked(v_draft.id);

  RETURN jsonb_build_object(
    'acted', TRUE,
    'action', 'place',
    'slot_number', v_target_slot,
    'pokemon_id', v_priv.pokemon_id,
    'draft_session', row_to_json(v_draft)
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 6. Enrich get_private_draft_state with Real Pokédex Stats, Abilities & Moves
--    so Accuracy, Crit, Support, Tank, IQ & Stat roles display verified data.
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
        'is_cpu', ts.is_cpu,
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
          'is_mythical', v.is_mythical,
          'pokemon_stats', jsonb_build_object(
            'hp', v.hp,
            'attack', v.attack,
            'defense', v.defense,
            'special_attack', v.special_attack,
            'special_defense', v.special_defense,
            'speed', v.speed,
            'base_stat_total', v.base_stat_total
          ),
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
            WHERE pa.pokemon_id = v.id
          ), '[]'::jsonb),
          'pokemon_moves', COALESCE((
            SELECT jsonb_agg(mv_row)
            FROM (
              SELECT jsonb_build_object(
                'moves', jsonb_build_object(
                  'id', m.id,
                  'name', m.name,
                  'display_name', m.display_name,
                  'type_name', m.type_name,
                  'damage_class', m.damage_class,
                  'power', m.power,
                  'accuracy', m.accuracy,
                  'short_effect', m.short_effect
                )
              ) AS mv_row
              FROM public.pokemon_moves pm
              INNER JOIN public.moves m ON m.id = pm.move_id
              WHERE pm.pokemon_id = v.id
              LIMIT 20
            ) sub_mv
          ), '[]'::jsonb)
        )
      )
      ORDER BY COALESCE(ts.player_id::text, 'cpu'), ts.slot_number ASC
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
        'is_cpu', dp.is_cpu,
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
      ORDER BY dp.turn_number DESC
    ),
    '[]'::jsonb
  )
  INTO v_passed
  FROM public.draft_passed_pokemon dp
  INNER JOIN public.pokemon_catalogue_view v ON v.id = dp.pokemon_id
  WHERE dp.draft_session_id = v_draft.id;

  IF v_draft.status = 'active' AND NOT COALESCE(v_draft.current_turn_is_cpu, FALSE) AND v_draft.current_player_id = v_uid THEN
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
        ), '[]'::jsonb),
        'pokemon_moves', COALESCE((
          SELECT jsonb_agg(mv_priv)
          FROM (
            SELECT jsonb_build_object(
              'moves', jsonb_build_object(
                'id', m.id,
                'name', m.name,
                'display_name', m.display_name,
                'type_name', m.type_name,
                'damage_class', m.damage_class,
                'power', m.power,
                'accuracy', m.accuracy,
                'short_effect', m.short_effect
              )
            ) AS mv_priv
            FROM public.pokemon_moves pm
            INNER JOIN public.moves m ON m.id = pm.move_id
            WHERE pm.pokemon_id = p.id
            LIMIT 20
          ) sub_priv_mv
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

-- -----------------------------------------------------------------------------
-- 7. Grants
-- -----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION
  public.save_room_role_config(UUID, TEXT[], INTEGER),
  public.initialize_private_draft(UUID, UUID),
  public.execute_cpu_draft_step(UUID),
  public.get_private_draft_state(UUID)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.save_room_role_config(UUID, TEXT[], INTEGER),
  public.initialize_private_draft(UUID, UUID),
  public.execute_cpu_draft_step(UUID),
  public.get_private_draft_state(UUID)
TO authenticated;
