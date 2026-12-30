-- =============================================================================
-- Pokémon Draft Arena — Migration 023:
-- PokéDraft Fully Dynamic Team Size (1–13) & Authoritative Role Validation
-- Non-destructive sequential migration preserving existing tables and rows.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Expand Dynamic Team Size & Battle Slot Check Constraints (1–13 Slots)
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  v_con RECORD;
BEGIN
  FOR v_con IN
    SELECT conrelid::regclass AS tbl, conname
    FROM pg_constraint
    WHERE contype = 'c'
      AND (
        (conrelid = 'public.room_match_configs'::regclass AND (pg_get_constraintdef(oid) LIKE '%team_size%' OR pg_get_constraintdef(oid) LIKE '%battle_rounds%'))
        OR (conrelid = 'public.match_selection_sessions'::regclass AND pg_get_constraintdef(oid) LIKE '%team_size%')
        OR (conrelid = 'public.battle_slots'::regclass AND pg_get_constraintdef(oid) LIKE '%slot_number%')
        OR (conrelid = 'public.battle_turn_actions'::regclass AND pg_get_constraintdef(oid) LIKE '%target_slot_number%')
      )
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT IF EXISTS %I;', v_con.tbl, v_con.conname);
  END LOOP;
END;
$$;

ALTER TABLE public.room_match_configs
  ADD CONSTRAINT chk_rmc_team_size_dynamic CHECK (team_size BETWEEN 1 AND 13),
  ADD CONSTRAINT chk_rmc_battle_rounds_dynamic CHECK (battle_rounds BETWEEN 1 AND 13);

ALTER TABLE public.match_selection_sessions
  ADD CONSTRAINT chk_mss_team_size_dynamic CHECK (team_size BETWEEN 1 AND 13);

ALTER TABLE public.battle_slots
  ADD CONSTRAINT chk_battle_slots_slot_dynamic CHECK (slot_number BETWEEN 1 AND 13);

ALTER TABLE public.battle_turn_actions
  ADD CONSTRAINT chk_battle_actions_target_slot_dynamic CHECK (
    target_slot_number IS NULL OR target_slot_number BETWEEN 1 AND 13
  );

-- -----------------------------------------------------------------------------
-- 2. Dynamic Role Validation Helper: Team Size <= Enabled Role Count (1–13)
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

  IF array_length(v_clean, 1) < p_team_size THEN
    RAISE EXCEPTION '[ROLE_COUNT_MISMATCH] Team size (% slots) exceeds enabled roles (%). Enable more roles or reduce Team Size to %.',
      p_team_size, array_length(v_clean, 1), array_length(v_clean, 1);
  END IF;

  RETURN v_clean;
END;
$$;

-- -----------------------------------------------------------------------------
-- 3. Update save_room_role_config to Sync Dynamic Team Size + Roles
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
    battle_rounds = CASE WHEN v_room.game_mode = 'draft' THEN v_target_team_size ELSE battle_rounds END,
    selected_roles = v_clean_roles
  WHERE room_id = p_room_id
  RETURNING * INTO v_cfg;

  RETURN v_cfg;
END;
$$;

-- -----------------------------------------------------------------------------
-- 4. Update save_room_match_config for Dynamic 1–13 Team Sizes
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.save_room_match_config(
  p_room_id UUID,
  p_max_players INTEGER DEFAULT NULL,
  p_team_size INTEGER DEFAULT 6,
  p_match_format TEXT DEFAULT '1v1_draft',
  p_battle_rounds INTEGER DEFAULT 6,
  p_starting_budget INTEGER DEFAULT 100,
  p_min_starting_bid INTEGER DEFAULT 1,
  p_min_bid_increment INTEGER DEFAULT 1,
  p_bid_duration_seconds INTEGER DEFAULT 30,
  p_late_bid_window_seconds INTEGER DEFAULT 10,
  p_late_bid_extension_seconds INTEGER DEFAULT 10
)
RETURNS public.room_match_configs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.rooms;
  v_active_count INTEGER;
  v_target_max_players INTEGER;
  v_format TEXT := COALESCE(NULLIF(trim(p_match_format), ''), '1v1_draft');
  v_existing public.room_match_configs;
  v_config public.room_match_configs;
  v_roles TEXT[];
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;

  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id FOR UPDATE;
  IF v_room.id IS NULL THEN
    RAISE EXCEPTION '[ROOM_NOT_FOUND] Room not found';
  END IF;
  IF v_room.host_id <> v_uid THEN
    RAISE EXCEPTION '[HOST_ONLY] Only the room host can modify match configuration';
  END IF;
  IF v_room.status <> 'waiting' THEN
    RAISE EXCEPTION '[SETUP_LOCKED] Match configuration cannot be changed after the match starts';
  END IF;

  SELECT COUNT(*)::INTEGER INTO v_active_count
  FROM public.room_members
  WHERE room_id = p_room_id AND status = 'active';

  v_target_max_players := COALESCE(p_max_players, v_room.max_players);
  IF v_target_max_players < 2 OR v_target_max_players > 8 THEN
    RAISE EXCEPTION '[INVALID_MAX_PLAYERS] Maximum players must be between 2 and 8';
  END IF;
  IF v_target_max_players < v_active_count THEN
    RAISE EXCEPTION '[CAPACITY_CONFLICT] Maximum players (%) cannot be lower than active joined players (%)',
      v_target_max_players, v_active_count;
  END IF;

  IF p_team_size IS NULL OR p_team_size < 1 OR p_team_size > 13 THEN
    RAISE EXCEPTION '[INVALID_TEAM_SIZE] Team size must be between 1 and 13 Pokémon';
  END IF;

  SELECT * INTO v_existing FROM public.room_match_configs WHERE room_id = p_room_id;
  IF v_room.game_mode = 'draft' AND v_existing.room_id IS NOT NULL AND v_existing.selected_roles IS NOT NULL THEN
    v_roles := public._validate_pokedraft_roles(v_existing.selected_roles, p_team_size);
  END IF;

  IF v_format NOT IN ('1v1_draft', 'multi_player_draft') THEN
    RAISE EXCEPTION '[INVALID_MATCH_FORMAT] Match format must be 1v1_draft or multi_player_draft';
  END IF;
  IF v_format = '1v1_draft' AND v_target_max_players > 2 THEN
    v_format := 'multi_player_draft';
  END IF;

  IF p_battle_rounds IS NULL OR p_battle_rounds < 1 OR p_battle_rounds > 13 THEN
    RAISE EXCEPTION '[INVALID_ROUNDS] Battle rounds must be between 1 and 13';
  END IF;

  IF p_starting_budget IS NULL OR p_starting_budget < 10 OR p_starting_budget > 10000 THEN
    RAISE EXCEPTION '[INVALID_BUDGET] Starting budget must be between 10 and 10000 points';
  END IF;
  IF p_min_starting_bid IS NULL OR p_min_starting_bid < 1 OR p_min_starting_bid > 1000 OR p_min_starting_bid > p_starting_budget THEN
    RAISE EXCEPTION '[INVALID_MIN_BID] Minimum starting bid must be between 1 and % points',
      LEAST(1000, p_starting_budget);
  END IF;
  IF p_min_bid_increment IS NULL OR p_min_bid_increment < 1 OR p_min_bid_increment > 500 OR p_min_bid_increment > p_starting_budget THEN
    RAISE EXCEPTION '[INVALID_INCREMENT] Minimum bid increment must be between 1 and % points',
      LEAST(500, p_starting_budget);
  END IF;
  IF p_bid_duration_seconds IS NULL OR p_bid_duration_seconds < 10 OR p_bid_duration_seconds > 300 THEN
    RAISE EXCEPTION '[INVALID_DURATION] Bidding duration must be between 10 and 300 seconds';
  END IF;
  IF p_late_bid_window_seconds IS NULL OR p_late_bid_window_seconds < 0 OR p_late_bid_window_seconds > 60 OR p_late_bid_window_seconds > p_bid_duration_seconds THEN
    RAISE EXCEPTION '[INVALID_LATE_WINDOW] Late-bid window must be between 0 and % seconds',
      LEAST(60, p_bid_duration_seconds);
  END IF;
  IF p_late_bid_extension_seconds IS NULL OR p_late_bid_extension_seconds < 0 OR p_late_bid_extension_seconds > 60 THEN
    RAISE EXCEPTION '[INVALID_EXTENSION] Late-bid extension must be between 0 and 60 seconds';
  END IF;

  IF v_target_max_players <> v_room.max_players THEN
    UPDATE public.rooms
    SET max_players = v_target_max_players
    WHERE id = p_room_id;
  END IF;

  INSERT INTO public.room_match_configs (
    room_id, updated_by, team_size, match_format, battle_rounds,
    selection_method, filter_status, auction_mode,
    starting_budget, min_starting_bid, min_bid_increment,
    bid_duration_seconds, late_bid_window_seconds, late_bid_extension_seconds,
    setup_status
  ) VALUES (
    p_room_id, v_uid, p_team_size, v_format, p_battle_rounds,
    'random', 'phase_2_reserved', 'standard',
    p_starting_budget, p_min_starting_bid, p_min_bid_increment,
    p_bid_duration_seconds, p_late_bid_window_seconds, p_late_bid_extension_seconds,
    'configuring'
  )
  ON CONFLICT (room_id) DO UPDATE SET
    updated_by = EXCLUDED.updated_by,
    team_size = EXCLUDED.team_size,
    match_format = EXCLUDED.match_format,
    battle_rounds = EXCLUDED.battle_rounds,
    starting_budget = EXCLUDED.starting_budget,
    min_starting_bid = EXCLUDED.min_starting_bid,
    min_bid_increment = EXCLUDED.min_bid_increment,
    bid_duration_seconds = EXCLUDED.bid_duration_seconds,
    late_bid_window_seconds = EXCLUDED.late_bid_window_seconds,
    late_bid_extension_seconds = EXCLUDED.late_bid_extension_seconds
  RETURNING * INTO v_config;

  RETURN v_config;
END;
$$;

-- -----------------------------------------------------------------------------
-- 5. Update create_configured_room for Dynamic PokéDraft Team Sizes + Role Config
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_configured_room(
  p_payload JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_onboarded BOOLEAN;
  v_req_id UUID := NULLIF(TRIM(COALESCE(p_payload ->> 'client_request_id', '')), '')::uuid;
  v_existing_room public.rooms;
  v_existing_cfg public.room_match_configs;
  v_existing_member public.room_members;

  v_room_name TEXT := TRIM(COALESCE(p_payload ->> 'room_name', ''));
  v_display_name TEXT := NULLIF(TRIM(COALESCE(p_payload ->> 'trainer_display_name', '')), '');
  v_game_mode TEXT := CASE WHEN LOWER(COALESCE(p_payload ->> 'game_mode', 'draft')) = 'auction' THEN 'auction' ELSE 'draft' END;
  v_is_cpu BOOLEAN := COALESCE((p_payload ->> 'is_cpu_match')::BOOLEAN, FALSE);
  v_cpu_diff TEXT := LOWER(COALESCE(p_payload ->> 'cpu_difficulty', 'normal'));
  v_cpu_name TEXT := NULLIF(TRIM(COALESCE(p_payload ->> 'cpu_trainer_name', '')), '');

  v_match_format TEXT := COALESCE(NULLIF(TRIM(p_payload ->> 'match_format'), ''), '1v1_draft');
  v_max_players INTEGER := COALESCE((p_payload ->> 'max_players')::INTEGER, 2);
  v_team_size INTEGER := COALESCE((p_payload ->> 'team_size')::INTEGER, 6);
  v_battle_rounds INTEGER := COALESCE((p_payload ->> 'battle_rounds')::INTEGER, 1);
  v_round_timer INTEGER := COALESCE((p_payload ->> 'battle_round_timer_seconds')::INTEGER, 60);

  v_turn_dur INTEGER := COALESCE((p_payload ->> 'draft_turn_duration_seconds')::INTEGER, 30);
  v_allow_pass BOOLEAN := COALESCE((p_payload ->> 'allow_pass')::BOOLEAN, TRUE);
  v_max_passes INTEGER := COALESCE((p_payload ->> 'max_passes_per_player')::INTEGER, 5);
  v_timeout_behavior TEXT := COALESCE(NULLIF(TRIM(p_payload ->> 'timeout_behavior'), ''), 'auto_place');
  v_draft_order TEXT := CASE WHEN LOWER(COALESCE(p_payload ->> 'draft_order', 'alternating')) = 'snake' THEN 'snake' ELSE 'alternating' END;

  v_budget INTEGER := COALESCE((p_payload ->> 'starting_budget')::INTEGER, 100);
  v_min_bid INTEGER := COALESCE((p_payload ->> 'min_starting_bid')::INTEGER, 1);
  v_min_inc INTEGER := COALESCE((p_payload ->> 'min_bid_increment')::INTEGER, 1);
  v_bid_dur INTEGER := COALESCE((p_payload ->> 'bid_duration_seconds')::INTEGER, 30);
  v_late_win INTEGER := COALESCE((p_payload ->> 'late_bid_window_seconds')::INTEGER, 10);
  v_late_ext INTEGER := COALESCE((p_payload ->> 'late_bid_extension_seconds')::INTEGER, 10);

  v_cats TEXT[];
  v_types TEXT[];
  v_type_mode TEXT := CASE WHEN LOWER(COALESCE(p_payload ->> 'type_match_mode', 'any')) = 'all' THEN 'all' ELSE 'any' END;
  v_gens INTEGER[];
  v_min_bst INTEGER := NULLIF(TRIM(COALESCE(p_payload ->> 'power_min_bst', '')), '')::INTEGER;
  v_min_stat INTEGER := NULLIF(TRIM(COALESCE(p_payload ->> 'power_min_stat', '')), '')::INTEGER;
  v_min_stat_key TEXT := COALESCE(NULLIF(TRIM(p_payload ->> 'power_min_stat_key'), ''), 'any');
  v_min_speed INTEGER := NULLIF(TRIM(COALESCE(p_payload ->> 'power_min_speed', '')), '')::INTEGER;
  v_min_hp INTEGER := NULLIF(TRIM(COALESCE(p_payload ->> 'power_min_hp', '')), '')::INTEGER;

  v_abilities_on BOOLEAN := COALESCE((p_payload ->> 'abilities_enabled')::BOOLEAN, TRUE);
  v_type_eff_on BOOLEAN := COALESCE((p_payload ->> 'enable_type_effectiveness')::BOOLEAN, TRUE);
  v_stab_on BOOLEAN := COALESCE((p_payload ->> 'enable_stab')::BOOLEAN, TRUE);
  v_status_on BOOLEAN := COALESCE((p_payload ->> 'enable_status_effects')::BOOLEAN, TRUE);
  v_weather_on BOOLEAN := COALESCE((p_payload ->> 'enable_weather')::BOOLEAN, TRUE);
  v_stages_on BOOLEAN := COALESCE((p_payload ->> 'enable_stat_stages')::BOOLEAN, TRUE);
  v_battle_mode TEXT := CASE WHEN LOWER(COALESCE(p_payload ->> 'battle_mode', 'full')) = 'simplified' THEN 'simplified' ELSE 'full' END;

  v_selected_roles TEXT[];
  v_eligible_count INTEGER := 0;
  v_required_pool INTEGER := 12;
  v_code TEXT;
  v_attempt INTEGER := 0;
  v_room public.rooms;
  v_cfg public.room_match_configs;
  v_member public.room_members;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required to create a room';
  END IF;

  SELECT onboarding_completed INTO v_onboarded
  FROM public.player_profiles WHERE id = v_uid;

  IF NOT COALESCE(v_onboarded, FALSE) THEN
    RAISE EXCEPTION '[ONBOARDING_REQUIRED] Complete trainer onboarding before creating a room';
  END IF;

  IF v_req_id IS NOT NULL THEN
    SELECT * INTO v_existing_room FROM public.rooms
    WHERE host_id = v_uid AND client_request_id = v_req_id;
    IF v_existing_room.id IS NOT NULL THEN
      SELECT * INTO v_existing_cfg FROM public.room_match_configs WHERE room_id = v_existing_room.id;
      SELECT * INTO v_existing_member FROM public.room_members WHERE room_id = v_existing_room.id AND player_id = v_uid;
      RETURN jsonb_build_object(
        'room', row_to_json(v_existing_room),
        'match_config', row_to_json(v_existing_cfg),
        'member', row_to_json(v_existing_member),
        'idempotent_replay', TRUE
      );
    END IF;
  END IF;

  IF v_room_name = '' THEN
    v_room_name := CASE WHEN v_game_mode = 'auction' THEN 'Pokémon Auction Arena' ELSE 'Indigo PokéDraft Cup' END;
  END IF;
  IF char_length(v_room_name) < 2 OR char_length(v_room_name) > 60 THEN
    RAISE EXCEPTION '[INVALID_ROOM_NAME] Room name must be between 2 and 60 characters';
  END IF;
  IF v_display_name IS NOT NULL AND (char_length(v_display_name) < 2 OR char_length(v_display_name) > 30) THEN
    RAISE EXCEPTION '[INVALID_DISPLAY_NAME] In-room trainer display name must be between 2 and 30 characters';
  END IF;

  IF v_is_cpu THEN
    IF v_cpu_diff NOT IN ('easy', 'normal', 'hard', 'expert') THEN
      RAISE EXCEPTION '[INVALID_CPU_DIFFICULTY] CPU difficulty must be easy, normal, hard, or expert';
    END IF;
    v_cpu_name := COALESCE(v_cpu_name, 'PokéBot (' || INITCAP(v_cpu_diff) || ')');
    IF char_length(v_cpu_name) < 2 OR char_length(v_cpu_name) > 30 THEN
      RAISE EXCEPTION '[INVALID_CPU_NAME] CPU trainer name must be between 2 and 30 characters';
    END IF;
    v_max_players := 2;
    v_match_format := '1v1_draft';
  ELSE
    IF v_match_format NOT IN ('1v1_draft', 'multi_player_draft') THEN
      RAISE EXCEPTION '[INVALID_MATCH_FORMAT] Unsupported match format "%"', v_match_format;
    END IF;
    IF v_game_mode = 'draft' AND v_match_format <> '1v1_draft' THEN
      RAISE EXCEPTION '[UNSUPPORTED_FORMAT] PokéDraft battles currently support 1v1 (2 trainers) online';
    END IF;
    IF v_max_players < 2 OR v_max_players > 8 THEN
      RAISE EXCEPTION '[INVALID_MAX_PLAYERS] Players must be between 2 and 8';
    END IF;
    IF v_match_format = '1v1_draft' THEN
      v_max_players := 2;
    END IF;
  END IF;

  IF v_team_size < 1 OR v_team_size > 13 THEN
    RAISE EXCEPTION '[INVALID_TEAM_SIZE] Team size must be between 1 and 13 Pokémon';
  END IF;
  IF v_battle_rounds < 1 OR v_battle_rounds > 13 THEN
    RAISE EXCEPTION '[INVALID_ROUNDS] Battle rounds must be between 1 and 13';
  END IF;

  IF v_game_mode = 'draft' THEN
    IF jsonb_typeof(p_payload -> 'selected_roles') = 'array' THEN
      SELECT ARRAY(
        SELECT LOWER(TRIM(x)) FROM jsonb_array_elements_text(p_payload -> 'selected_roles') x
      )
      INTO v_selected_roles;
    ELSE
      v_selected_roles := (ARRAY[
        'hp', 'attack', 'defense', 'speed', 'type_advantage', 'support',
        'special_attack', 'special_defense', 'ability', 'tank', 'iq', 'critical_hit', 'accuracy'
      ])[1:v_team_size];
    END IF;
    v_selected_roles := public._validate_pokedraft_roles(v_selected_roles, v_team_size);
  ELSE
    v_selected_roles := ARRAY['hp', 'attack', 'defense', 'speed', 'type_advantage', 'support']::TEXT[];
  END IF;

  IF v_round_timer NOT IN (0, 30, 60, 90, 120) THEN
    RAISE EXCEPTION '[INVALID_ROUND_TIMER] Round timer must be Unlimited (0), 30s, 60s, 90s, or 120s';
  END IF;
  IF v_turn_dur < 10 OR v_turn_dur > 300 THEN
    RAISE EXCEPTION '[INVALID_TURN_TIMER] Turn timer must be between 10 and 300 seconds';
  END IF;
  IF v_max_passes < 0 OR v_max_passes > 20 THEN
    RAISE EXCEPTION '[INVALID_PASSES] Max passes must be between 0 and 20';
  END IF;
  IF v_timeout_behavior NOT IN ('auto_place', 'auto_pass') THEN
    RAISE EXCEPTION '[INVALID_TIMEOUT_BEHAVIOR] Invalid timeout behavior';
  END IF;
  IF v_budget < 10 OR v_budget > 10000 THEN
    RAISE EXCEPTION '[INVALID_BUDGET] Auction starting budget must be between 10 and 10,000';
  END IF;
  IF v_min_bid < 1 OR v_min_bid > LEAST(1000, v_budget) THEN
    RAISE EXCEPTION '[INVALID_MIN_BID] Minimum starting bid cannot exceed starting budget';
  END IF;
  IF v_min_inc < 1 OR v_min_inc > LEAST(500, v_budget) THEN
    RAISE EXCEPTION '[INVALID_INCREMENT] Minimum bid increment cannot exceed starting budget';
  END IF;
  IF v_bid_dur < 10 OR v_bid_dur > 300 THEN
    RAISE EXCEPTION '[INVALID_AUCTION_TIMER] Auction duration must be between 10 and 300 seconds';
  END IF;
  IF v_late_ext < 0 OR v_late_ext > 60 THEN
    RAISE EXCEPTION '[INVALID_EXTENSION] Late bid extension must be between 0 and 60 seconds';
  END IF;
  IF v_late_ext = 0 THEN
    v_late_win := 0;
  ELSIF v_late_win < 0 OR v_late_win > LEAST(60, v_bid_dur) THEN
    v_late_win := LEAST(10, v_bid_dur);
  END IF;

  SELECT COALESCE(ARRAY(
    SELECT LOWER(TRIM(x)) FROM jsonb_array_elements_text(
      CASE WHEN jsonb_typeof(p_payload -> 'filter_categories') = 'array'
           THEN p_payload -> 'filter_categories' ELSE '["all"]'::jsonb END
    ) x
  ), ARRAY['all']::text[])
  INTO v_cats;
  IF array_length(v_cats, 1) IS NULL THEN v_cats := ARRAY['all']::text[]; END IF;

  SELECT COALESCE(ARRAY(
    SELECT LOWER(TRIM(x)) FROM jsonb_array_elements_text(
      CASE WHEN jsonb_typeof(p_payload -> 'filter_types') = 'array'
           THEN p_payload -> 'filter_types' ELSE '[]'::jsonb END
    ) x
  ), '{}'::text[])
  INTO v_types;
  SELECT COALESCE(ARRAY(
    SELECT x::INTEGER FROM jsonb_array_elements_text(
      CASE WHEN jsonb_typeof(p_payload -> 'filter_generations') = 'array'
           THEN p_payload -> 'filter_generations' ELSE '[]'::jsonb END
    ) x
  ), '{}'::integer[])
  INTO v_gens;

  v_required_pool := (v_max_players * v_team_size) +
    CASE WHEN v_game_mode = 'draft' AND v_allow_pass THEN v_max_players * v_max_passes ELSE 0 END;

  SELECT COUNT(*)::INTEGER INTO v_eligible_count
  FROM public._query_eligible_pokemon_ids(
    v_cats, v_types, v_type_mode, v_gens,
    v_min_bst, v_min_stat, v_min_stat_key, v_min_speed, v_min_hp
  );

  IF v_eligible_count < LEAST(v_required_pool, v_max_players * v_team_size) THEN
    RAISE EXCEPTION '[POOL_TOO_SMALL] Only % eligible Pokémon match these filters (need at least % to fill rosters). Relax your pool filters.',
      v_eligible_count, v_max_players * v_team_size;
  END IF;

  LOOP
    v_attempt := v_attempt + 1;
    v_code := CASE WHEN v_is_cpu THEN 'CPU' ELSE '' END
      || UPPER(SUBSTRING(REPLACE(encode(extensions.gen_random_bytes(6), 'hex'), '0', 'X') FROM 1 FOR CASE WHEN v_is_cpu THEN 5 ELSE 8 END));
    BEGIN
      INSERT INTO public.rooms (
        room_name, invite_code, host_id, max_players, min_players, status,
        game_mode, is_cpu_match, cpu_difficulty, cpu_trainer_name, is_public, client_request_id
      ) VALUES (
        v_room_name, v_code, v_uid, v_max_players::SMALLINT,
        CASE WHEN v_is_cpu THEN 1 ELSE 2 END,
        'waiting', v_game_mode, v_is_cpu,
        CASE WHEN v_is_cpu THEN v_cpu_diff ELSE NULL END,
        CASE WHEN v_is_cpu THEN v_cpu_name ELSE NULL END,
        FALSE,
        v_req_id
      )
      RETURNING * INTO v_room;
      EXIT;
    EXCEPTION WHEN unique_violation THEN
      IF v_attempt >= 8 THEN
        RAISE EXCEPTION '[INVITE_COLLISION] Unable to allocate unique room code; please retry';
      END IF;
    END;
  END LOOP;

  INSERT INTO public.room_members (
    room_id, player_id, role, is_ready, status, room_display_name
  ) VALUES (
    v_room.id, v_uid, 'host', v_is_cpu, 'active', v_display_name
  )
  RETURNING * INTO v_member;

  UPDATE public.room_match_configs
  SET
    updated_by = v_uid,
    team_size = v_team_size,
    selected_roles = v_selected_roles,
    match_format = v_match_format,
    battle_rounds = CASE WHEN v_game_mode = 'draft' THEN v_team_size ELSE v_battle_rounds END,
    battle_round_timer_seconds = v_round_timer,
    draft_turn_duration_seconds = v_turn_dur,
    allow_pass = v_allow_pass,
    max_passes_per_player = v_max_passes,
    timeout_behavior = v_timeout_behavior,
    draft_order = v_draft_order,
    starting_budget = v_budget,
    min_starting_bid = v_min_bid,
    min_bid_increment = v_min_inc,
    bid_duration_seconds = v_bid_dur,
    late_bid_window_seconds = v_late_win,
    late_bid_extension_seconds = v_late_ext,
    filter_categories = v_cats,
    filter_types = v_types,
    type_match_mode = v_type_mode,
    filter_generations = v_gens,
    power_min_bst = v_min_bst,
    power_min_stat = v_min_stat,
    power_min_stat_key = v_min_stat_key,
    power_min_speed = v_min_speed,
    power_min_hp = v_min_hp,
    allow_random_reveal = COALESCE((p_payload ->> 'allow_random_reveal')::BOOLEAN, TRUE),
    allow_duplicate_pokemon = FALSE,
    abilities_enabled = v_abilities_on,
    enable_type_effectiveness = v_type_eff_on,
    enable_stab = v_stab_on,
    enable_status_effects = v_status_on,
    enable_weather = v_weather_on,
    enable_stat_stages = v_stages_on,
    battle_mode = v_battle_mode,
    filter_status = 'configured'
  WHERE room_id = v_room.id
  RETURNING * INTO v_cfg;

  RETURN jsonb_build_object(
    'room', row_to_json(v_room),
    'match_config', row_to_json(v_cfg),
    'member', row_to_json(v_member),
    'idempotent_replay', FALSE
  );
END;
$$;
