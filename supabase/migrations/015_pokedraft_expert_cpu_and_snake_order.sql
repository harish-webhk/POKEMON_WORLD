-- =============================================================================
-- Pokémon Draft Arena — Migration 015:
-- Expert CPU Difficulty, Snake Draft Turn Order, Strategic CPU Team Drafting,
-- and Live Matchup Setup Controls
-- =============================================================================

-- 1. Expand CPU difficulty check to support 'expert' alongside easy/normal/hard
ALTER TABLE public.rooms
  DROP CONSTRAINT IF EXISTS chk_rooms_cpu_difficulty;

ALTER TABLE public.rooms
  ADD CONSTRAINT chk_rooms_cpu_difficulty
  CHECK (cpu_difficulty IS NULL OR cpu_difficulty IN ('easy', 'normal', 'hard', 'expert'));

-- 2. Add configurable draft_order ('alternating' | 'snake') to configs & sessions
ALTER TABLE public.room_match_configs
  ADD COLUMN IF NOT EXISTS draft_order TEXT NOT NULL DEFAULT 'alternating';

ALTER TABLE public.room_match_configs
  DROP CONSTRAINT IF EXISTS chk_rmc_draft_order;

ALTER TABLE public.room_match_configs
  ADD CONSTRAINT chk_rmc_draft_order
  CHECK (draft_order IN ('alternating', 'snake'));

ALTER TABLE public.draft_sessions
  ADD COLUMN IF NOT EXISTS draft_order TEXT NOT NULL DEFAULT 'alternating';

ALTER TABLE public.draft_sessions
  DROP CONSTRAINT IF EXISTS chk_draft_sessions_draft_order;

ALTER TABLE public.draft_sessions
  ADD CONSTRAINT chk_draft_sessions_draft_order
  CHECK (draft_order IN ('alternating', 'snake'));

-- 3. Update create_cpu_room to accept 'expert' + optional draft_order
DROP FUNCTION IF EXISTS public.create_cpu_room(TEXT, TEXT, TEXT, UUID);

CREATE OR REPLACE FUNCTION public.create_cpu_room(
  p_room_name TEXT DEFAULT 'Solo CPU Match',
  p_game_mode TEXT DEFAULT 'draft',
  p_cpu_difficulty TEXT DEFAULT 'normal',
  p_client_request_id UUID DEFAULT NULL,
  p_draft_order TEXT DEFAULT 'alternating'
)
RETURNS public.rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_name TEXT := TRIM(COALESCE(NULLIF(p_room_name, ''), 'Solo CPU Match'));
  v_mode TEXT := CASE WHEN LOWER(COALESCE(p_game_mode, 'draft')) = 'auction' THEN 'auction' ELSE 'draft' END;
  v_diff TEXT := LOWER(COALESCE(p_cpu_difficulty, 'normal'));
  v_order TEXT := CASE WHEN LOWER(COALESCE(p_draft_order, 'alternating')) = 'snake' THEN 'snake' ELSE 'alternating' END;
  v_onboarded BOOLEAN;
  v_existing public.rooms;
  v_room public.rooms;
  v_code TEXT;
  v_bot_name TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;

  SELECT onboarding_completed INTO v_onboarded
  FROM public.player_profiles WHERE id = v_uid;

  IF NOT COALESCE(v_onboarded, FALSE) THEN
    RAISE EXCEPTION 'Complete player onboarding before starting a CPU match';
  END IF;

  IF v_diff NOT IN ('easy', 'normal', 'hard', 'expert') THEN
    RAISE EXCEPTION 'Invalid CPU difficulty "%"; choose easy, normal, hard, or expert', v_diff;
  END IF;

  IF char_length(v_name) < 2 OR char_length(v_name) > 60 THEN
    v_name := 'Solo CPU Match';
  END IF;

  IF p_client_request_id IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM public.rooms
    WHERE host_id = v_uid AND client_request_id = p_client_request_id;
    IF v_existing.id IS NOT NULL THEN
      RETURN v_existing;
    END IF;
  END IF;

  v_bot_name := 'PokéBot (' || INITCAP(v_diff) || ')';
  v_code := 'CPU' || UPPER(SUBSTRING(encode(extensions.gen_random_bytes(4), 'hex') FROM 1 FOR 5));

  INSERT INTO public.rooms (
    room_name,
    invite_code,
    host_id,
    max_players,
    min_players,
    status,
    game_mode,
    is_cpu_match,
    cpu_difficulty,
    cpu_trainer_name,
    client_request_id
  ) VALUES (
    v_name,
    v_code,
    v_uid,
    2,
    1,
    'waiting',
    v_mode,
    TRUE,
    v_diff,
    v_bot_name,
    p_client_request_id
  )
  RETURNING * INTO v_room;

  INSERT INTO public.room_members (room_id, player_id, role, is_ready, status)
  VALUES (v_room.id, v_uid, 'host', TRUE, 'active');

  UPDATE public.room_match_configs
  SET draft_order = v_order
  WHERE room_id = v_room.id;

  RETURN v_room;
END;
$$;

-- 4. Update create_configured_room to support 'expert' CPU & draft_order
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
      RAISE EXCEPTION '[UNSUPPORTED_FORMAT] PokéDraft 6v6 battles currently support 1v1 (2 trainers) only';
    END IF;
    IF v_max_players < 2 OR v_max_players > 8 THEN
      RAISE EXCEPTION '[INVALID_MAX_PLAYERS] Players must be between 2 and 8';
    END IF;
    IF v_match_format = '1v1_draft' THEN
      v_max_players := 2;
    END IF;
  END IF;

  IF v_team_size NOT IN (3, 4, 6) AND (v_team_size < 1 OR v_team_size > 12) THEN
    RAISE EXCEPTION '[INVALID_TEAM_SIZE] Team size must be 3, 4, or 6 Pokémon';
  END IF;
  IF v_battle_rounds NOT IN (1, 3, 5, 7) AND (v_battle_rounds < 1 OR v_battle_rounds > 12) THEN
    RAISE EXCEPTION '[INVALID_ROUNDS] Battle rounds must be Best of 1, 3, 5, or 7';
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
    match_format = v_match_format,
    battle_rounds = v_battle_rounds,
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

-- 5. Host-only helpers to switch Draft Order & CPU Difficulty live before START DRAFT
CREATE OR REPLACE FUNCTION public.save_room_draft_order(
  p_room_id UUID,
  p_draft_order TEXT
)
RETURNS public.room_match_configs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.rooms;
  v_order TEXT := CASE WHEN LOWER(COALESCE(p_draft_order, 'alternating')) = 'snake' THEN 'snake' ELSE 'alternating' END;
  v_cfg public.room_match_configs;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;
  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id FOR UPDATE;
  IF v_room.id IS NULL THEN
    RAISE EXCEPTION '[ROOM_NOT_FOUND] Room not found';
  END IF;
  IF v_room.host_id <> v_uid THEN
    RAISE EXCEPTION '[HOST_ONLY] Only the host can change draft order';
  END IF;
  IF v_room.status <> 'waiting' THEN
    RAISE EXCEPTION '[SETUP_LOCKED] Draft order cannot be changed after starting';
  END IF;

  INSERT INTO public.room_match_configs (room_id, updated_by)
  VALUES (p_room_id, v_uid)
  ON CONFLICT (room_id) DO NOTHING;

  UPDATE public.room_match_configs
  SET draft_order = v_order, updated_by = v_uid
  WHERE room_id = p_room_id
  RETURNING * INTO v_cfg;

  RETURN v_cfg;
END;
$$;

DROP FUNCTION IF EXISTS public.update_cpu_difficulty(UUID, TEXT);

CREATE OR REPLACE FUNCTION public.update_cpu_difficulty(
  p_room_id UUID,
  p_cpu_difficulty TEXT
)
RETURNS public.rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.rooms;
  v_diff TEXT := LOWER(COALESCE(p_cpu_difficulty, 'normal'));
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;
  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id FOR UPDATE;
  IF v_room.id IS NULL THEN
    RAISE EXCEPTION '[ROOM_NOT_FOUND] Room not found';
  END IF;
  IF v_room.host_id <> v_uid THEN
    RAISE EXCEPTION '[HOST_ONLY] Only the host can adjust CPU difficulty';
  END IF;
  IF NOT v_room.is_cpu_match THEN
    RAISE EXCEPTION '[NOT_CPU_MATCH] Room is not a CPU match';
  END IF;
  IF v_room.status <> 'waiting' THEN
    RAISE EXCEPTION '[SETUP_LOCKED] CPU difficulty locks after starting';
  END IF;
  IF v_diff NOT IN ('easy', 'normal', 'hard', 'expert') THEN
    RAISE EXCEPTION '[INVALID_CPU_DIFFICULTY] Choose easy, normal, hard, or expert';
  END IF;

  UPDATE public.rooms
  SET
    cpu_difficulty = v_diff,
    cpu_trainer_name = 'PokéBot (' || INITCAP(v_diff) || ')'
  WHERE id = p_room_id
  RETURNING * INTO v_room;

  RETURN v_room;
END;
$$;

-- 6. Upgrade _advance_draft_turn_locked for both Alternating & Snake draft orders
CREATE OR REPLACE FUNCTION public._advance_draft_turn_locked(
  p_draft_session_id UUID
)
RETURNS public.draft_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_draft public.draft_sessions;
  v_room public.rooms;
  v_host_count INTEGER := 0;
  v_guest_count INTEGER := 0;
  v_next_player UUID := NULL;
  v_next_is_cpu BOOLEAN := FALSE;
  v_next_turn INTEGER;
  v_round_idx INTEGER;
  v_pos_in_round INTEGER;
  v_host_goes BOOLEAN;
  v_now TIMESTAMPTZ := clock_timestamp();
BEGIN
  SELECT * INTO v_draft
  FROM public.draft_sessions
  WHERE id = p_draft_session_id
  FOR UPDATE;

  SELECT * INTO v_room FROM public.rooms WHERE id = v_draft.room_id;

  SELECT COUNT(*)::INTEGER INTO v_host_count
  FROM public.draft_team_slots
  WHERE draft_session_id = p_draft_session_id
    AND player_id = v_draft.host_id;

  IF v_room.is_cpu_match THEN
    SELECT COUNT(*)::INTEGER INTO v_guest_count
    FROM public.draft_team_slots
    WHERE draft_session_id = p_draft_session_id
      AND is_cpu = TRUE;
  ELSE
    SELECT COUNT(*)::INTEGER INTO v_guest_count
    FROM public.draft_team_slots
    WHERE draft_session_id = p_draft_session_id
      AND player_id = v_draft.guest_id;
  END IF;

  IF v_host_count >= v_draft.team_size
     AND v_guest_count >= v_draft.team_size THEN
    UPDATE public.draft_sessions
    SET
      status = 'completed',
      completed_at = v_now,
      turns_completed = turns_completed + 1
    WHERE id = p_draft_session_id
    RETURNING * INTO v_draft;

    UPDATE public.match_selection_sessions
    SET status = 'completed'
    WHERE id = v_draft.selection_session_id;

    UPDATE public.rooms
    SET status = 'in_draft'
    WHERE id = v_draft.room_id
      AND status NOT IN ('in_battle', 'completed', 'closed', 'cancelled', 'expired', 'archived');

    RETURN v_draft;
  END IF;

  v_next_turn := v_draft.current_turn_number + 1;

  IF COALESCE(v_draft.draft_order, 'alternating') = 'snake' THEN
    v_round_idx := ((v_next_turn - 1) / 2)::INTEGER;
    v_pos_in_round := (v_next_turn - 1) % 2;
    -- Round 0: Host(0), Guest(1); Round 1: Guest(0), Host(1); Round 2: Host(0), Guest(1)...
    v_host_goes := ((v_round_idx % 2) = 0 AND v_pos_in_round = 0)
                   OR ((v_round_idx % 2) = 1 AND v_pos_in_round = 1);
  ELSE
    -- Classic alternating turn: flip side after each completed pick
    v_host_goes := CASE
      WHEN v_room.is_cpu_match THEN COALESCE(v_draft.current_turn_is_cpu, FALSE)
      ELSE v_draft.current_player_id <> v_draft.host_id
    END;
  END IF;

  IF v_host_goes AND v_host_count < v_draft.team_size THEN
    v_next_is_cpu := FALSE;
    v_next_player := v_draft.host_id;
  ELSIF NOT v_host_goes AND v_guest_count < v_draft.team_size THEN
    v_next_is_cpu := v_room.is_cpu_match;
    v_next_player := CASE WHEN v_room.is_cpu_match THEN NULL ELSE v_draft.guest_id END;
  ELSIF v_host_count < v_draft.team_size THEN
    v_next_is_cpu := FALSE;
    v_next_player := v_draft.host_id;
  ELSE
    v_next_is_cpu := v_room.is_cpu_match;
    v_next_player := CASE WHEN v_room.is_cpu_match THEN NULL ELSE v_draft.guest_id END;
  END IF;

  UPDATE public.draft_sessions
  SET
    current_turn_number = v_next_turn,
    current_player_id = v_next_player,
    current_turn_is_cpu = v_next_is_cpu,
    current_turn_started_at = v_now,
    current_turn_expires_at = v_now + (v_draft.turn_duration_seconds * interval '1 second'),
    turns_completed = turns_completed + 1
  WHERE id = p_draft_session_id
  RETURNING * INTO v_draft;

  PERFORM public._issue_private_draft_turn_locked(
    p_draft_session_id,
    v_next_player,
    v_next_turn,
    v_next_is_cpu
  );

  SELECT * INTO v_draft
  FROM public.draft_sessions
  WHERE id = p_draft_session_id;

  RETURN v_draft;
END;
$$;

-- 7. Update initialize_private_draft to store draft_order on draft_sessions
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

  v_required_pool := 2 * COALESCE(v_cfg.team_size, 6);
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
    'power_min_hp', v_cfg.power_min_hp
  );

  SELECT * INTO v_sel FROM public.match_selection_sessions WHERE room_id = p_room_id;

  IF v_sel.id IS NULL THEN
    INSERT INTO public.match_selection_sessions (
      room_id, team_size, max_players, required_total_slots,
      filter_snapshot, filter_config_version, eligible_pool_count, status
    ) VALUES (
      p_room_id,
      COALESCE(v_cfg.team_size, 6),
      2,
      2 * COALESCE(v_cfg.team_size, 6),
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
    COALESCE(v_cfg.team_size, 6),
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

-- 8. Strategic CPU Draft Step (type diversity + stat-role scoring across easy/normal/hard/expert)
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
  v_max_offense INTEGER := 0;
  v_def_bulk INTEGER := 0;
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
    COALESCE(st.speed, 65) AS speed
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

  v_max_offense := GREATEST(v_mon.attack, v_mon.special_attack);
  v_def_bulk := v_mon.hp + v_mon.defense + v_mon.special_defense;

  IF v_room.cpu_difficulty IN ('hard', 'expert') THEN
    -- Score open slots by role suitability:
    -- 1: Lead (Speed+Total), 2: Ace (BST+Offense), 3: Support (Def/SpD/Speed),
    -- 4: Wall (Def+SpD+HP), 5: Sweeper (Speed+Offense), 6: Tank (HP+Def+SpD)
    SELECT s INTO v_target_slot
    FROM generate_series(1, v_draft.team_size) AS s
    WHERE NOT EXISTS (
      SELECT 1 FROM public.draft_team_slots ts
      WHERE ts.draft_session_id = v_draft.id AND ts.is_cpu = TRUE AND ts.slot_number = s
    )
    ORDER BY (
      CASE s
        WHEN 1 THEN v_mon.speed * 1.5 + v_max_offense * 0.7
        WHEN 2 THEN COALESCE(v_mon.base_stat_total, 400) * 0.65 + v_max_offense
        WHEN 3 THEN (v_mon.defense + v_mon.special_defense) * 0.9 + v_mon.hp * 0.6
        WHEN 4 THEN v_mon.hp + (v_mon.defense + v_mon.special_defense) * 1.35
        WHEN 5 THEN v_mon.speed * 1.45 + v_max_offense * 1.25
        WHEN 6 THEN v_def_bulk * 1.15
        ELSE COALESCE(v_mon.base_stat_total, 400)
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

REVOKE ALL ON FUNCTION
  public.create_cpu_room(TEXT, TEXT, TEXT, UUID, TEXT),
  public.save_room_draft_order(UUID, TEXT),
  public.update_cpu_difficulty(UUID, TEXT)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.create_cpu_room(TEXT, TEXT, TEXT, UUID, TEXT),
  public.save_room_draft_order(UUID, TEXT),
  public.update_cpu_difficulty(UUID, TEXT)
TO authenticated;
