-- =============================================================================
-- Pokémon Draft Arena — Migration 013:
-- Advanced Create Room Configuration, Per-Room Display Names,
-- Engine-Enforced Battle Rules & Configured Auction/Draft Parameters
-- Incremental migration preserving Migrations 001–012.
-- =============================================================================

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- -----------------------------------------------------------------------------
-- 1. Extend room_members, rooms, room_match_configs & battle_matches
-- -----------------------------------------------------------------------------
ALTER TABLE public.room_members
  ADD COLUMN IF NOT EXISTS room_display_name TEXT;

ALTER TABLE public.room_members
  DROP CONSTRAINT IF EXISTS chk_room_members_display_name;

ALTER TABLE public.room_members
  ADD CONSTRAINT chk_room_members_display_name
  CHECK (room_display_name IS NULL OR char_length(TRIM(room_display_name)) BETWEEN 2 AND 30);

ALTER TABLE public.rooms
  ADD COLUMN IF NOT EXISTS is_public BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.room_match_configs
  ADD COLUMN IF NOT EXISTS battle_round_timer_seconds INTEGER NOT NULL DEFAULT 60,
  ADD COLUMN IF NOT EXISTS allow_random_reveal BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS allow_duplicate_pokemon BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS abilities_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS enable_type_effectiveness BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS enable_stab BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS enable_status_effects BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS enable_weather BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS enable_stat_stages BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS battle_mode TEXT NOT NULL DEFAULT 'full';

ALTER TABLE public.room_match_configs
  DROP CONSTRAINT IF EXISTS chk_rmc_battle_round_timer,
  DROP CONSTRAINT IF EXISTS chk_rmc_battle_mode;

ALTER TABLE public.room_match_configs
  ADD CONSTRAINT chk_rmc_battle_round_timer
    CHECK (battle_round_timer_seconds IN (0, 30, 60, 90, 120)),
  ADD CONSTRAINT chk_rmc_battle_mode
    CHECK (battle_mode IN ('full', 'simplified'));

ALTER TABLE public.battle_matches
  ADD COLUMN IF NOT EXISTS battle_rules JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS round_timer_seconds INTEGER NOT NULL DEFAULT 60,
  ADD COLUMN IF NOT EXISTS series_best_of INTEGER NOT NULL DEFAULT 1;

-- -----------------------------------------------------------------------------
-- 2. Per-Room Display Name Updater (Never mutates permanent username)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_my_room_display_name(
  p_room_id UUID,
  p_display_name TEXT
)
RETURNS public.room_members
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.rooms;
  v_clean TEXT := NULLIF(TRIM(COALESCE(p_display_name, '')), '');
  v_member public.room_members;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;

  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id FOR UPDATE;
  IF v_room.id IS NULL THEN
    RAISE EXCEPTION '[ROOM_NOT_FOUND] Room not found';
  END IF;
  IF v_room.status <> 'waiting' THEN
    RAISE EXCEPTION '[SETUP_LOCKED] Trainer display name cannot be changed after the match starts';
  END IF;

  IF v_clean IS NOT NULL AND (char_length(v_clean) < 2 OR char_length(v_clean) > 30) THEN
    RAISE EXCEPTION '[INVALID_DISPLAY_NAME] In-room trainer display name must be between 2 and 30 characters';
  END IF;

  UPDATE public.room_members
  SET room_display_name = v_clean
  WHERE room_id = p_room_id AND player_id = v_uid AND status = 'active'
  RETURNING * INTO v_member;

  IF v_member.id IS NULL THEN
    RAISE EXCEPTION '[NOT_ROOM_MEMBER] You are not an active member of this room';
  END IF;

  RETURN v_member;
END;
$$;

-- -----------------------------------------------------------------------------
-- 3. Host-Only Battle Rules & Extended Config Saver (Locked after match start)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.save_room_battle_rules(
  p_room_id UUID,
  p_rules JSONB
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
  v_round_timer INTEGER;
  v_mode TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;

  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id FOR UPDATE;
  IF v_room.id IS NULL THEN
    RAISE EXCEPTION '[ROOM_NOT_FOUND] Room not found';
  END IF;
  IF v_room.host_id <> v_uid THEN
    RAISE EXCEPTION '[HOST_ONLY] Only the room host can modify battle rules';
  END IF;
  IF v_room.status <> 'waiting' THEN
    RAISE EXCEPTION '[SETUP_LOCKED] Battle rules are locked after the match starts';
  END IF;

  v_round_timer := COALESCE((p_rules ->> 'battle_round_timer_seconds')::INTEGER, 60);
  IF v_round_timer NOT IN (0, 30, 60, 90, 120) THEN
    RAISE EXCEPTION '[INVALID_ROUND_TIMER] Battle round timer must be Unlimited (0), 30s, 60s, 90s, or 120s';
  END IF;

  v_mode := CASE WHEN LOWER(COALESCE(p_rules ->> 'battle_mode', 'full')) = 'simplified' THEN 'simplified' ELSE 'full' END;

  UPDATE public.room_match_configs
  SET
    updated_by = v_uid,
    battle_round_timer_seconds = v_round_timer,
    allow_random_reveal = COALESCE((p_rules ->> 'allow_random_reveal')::BOOLEAN, TRUE),
    allow_duplicate_pokemon = FALSE,
    abilities_enabled = COALESCE((p_rules ->> 'abilities_enabled')::BOOLEAN, TRUE),
    enable_type_effectiveness = COALESCE((p_rules ->> 'enable_type_effectiveness')::BOOLEAN, TRUE),
    enable_stab = COALESCE((p_rules ->> 'enable_stab')::BOOLEAN, TRUE),
    enable_status_effects = COALESCE((p_rules ->> 'enable_status_effects')::BOOLEAN, TRUE),
    enable_weather = COALESCE((p_rules ->> 'enable_weather')::BOOLEAN, TRUE),
    enable_stat_stages = COALESCE((p_rules ->> 'enable_stat_stages')::BOOLEAN, TRUE),
    battle_mode = v_mode
  WHERE room_id = p_room_id
  RETURNING * INTO v_cfg;

  RETURN v_cfg;
END;
$$;

-- -----------------------------------------------------------------------------
-- 4. Atomic Idempotent Tournament Create Room RPC (Full Config + Identity)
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

  -- Idempotent replay protection against double-clicks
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
    IF v_cpu_diff NOT IN ('easy', 'normal', 'hard') THEN
      RAISE EXCEPTION '[INVALID_CPU_DIFFICULTY] CPU difficulty must be easy, normal, or hard';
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

  -- Verify non-empty eligible Pokédex pool for the requested slots + passes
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

  -- Allocate unique room invite code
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

  -- Update auto-provisioned match config with complete tournament rules atomically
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

-- -----------------------------------------------------------------------------
-- 5. Connect Auction Engine Directly to Configured Wallet, Team Size & Timers
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._settle_lot_internal(p_lot_id UUID)
RETURNS public.auction_lots
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := clock_timestamp();
  v_lot public.auction_lots;
  v_session public.auction_sessions;
  v_wallet public.player_wallets;
  v_new_balance INTEGER;
  v_new_spent INTEGER;
  v_new_count INTEGER;
  v_has_winner BOOLEAN := FALSE;
BEGIN
  SELECT * INTO v_lot FROM public.auction_lots WHERE id = p_lot_id FOR UPDATE;
  IF v_lot.id IS NULL THEN
    RAISE EXCEPTION '[LOT_NOT_FOUND] Auction lot not found';
  END IF;
  IF v_lot.status <> 'active' THEN
    RAISE EXCEPTION '[LOT_NOT_ACTIVE] Lot cannot be settled from status "%"', v_lot.status;
  END IF;
  IF v_now < v_lot.expires_at THEN
    RAISE EXCEPTION '[LOT_NOT_EXPIRED] Auction lot has not expired yet';
  END IF;

  SELECT * INTO v_session FROM public.auction_sessions WHERE id = v_lot.auction_session_id;
  v_has_winner := (v_lot.highest_bidder_id IS NOT NULL OR COALESCE(v_lot.highest_bidder_is_cpu, FALSE))
                  AND v_lot.current_bid >= v_lot.starting_price;

  IF v_has_winner THEN
    IF COALESCE(v_lot.highest_bidder_is_cpu, FALSE) THEN
      SELECT * INTO v_wallet FROM public.player_wallets
      WHERE auction_session_id = v_lot.auction_session_id AND is_cpu = TRUE FOR UPDATE;
    ELSE
      SELECT * INTO v_wallet FROM public.player_wallets
      WHERE auction_session_id = v_lot.auction_session_id AND player_id = v_lot.highest_bidder_id FOR UPDATE;
    END IF;

    IF v_wallet.id IS NULL THEN
      RAISE EXCEPTION '[WALLET_NOT_FOUND] Winning bidder wallet not found';
    END IF;
    IF v_wallet.pokemon_count >= COALESCE(v_session.max_pokemon_per_player, 6) THEN
      RAISE EXCEPTION '[TEAM_FULL] Winning bidder already owns % Pokémon', COALESCE(v_session.max_pokemon_per_player, 6);
    END IF;
    IF v_wallet.available_balance < v_lot.current_bid THEN
      RAISE EXCEPTION '[INSUFFICIENT_BALANCE] Winning balance (%) is below final bid (%)',
        v_wallet.available_balance, v_lot.current_bid;
    END IF;

    v_new_balance := v_wallet.available_balance - v_lot.current_bid;
    v_new_spent := v_wallet.spent_balance + v_lot.current_bid;
    v_new_count := v_wallet.pokemon_count + 1;

    UPDATE public.player_wallets
    SET available_balance = v_new_balance, spent_balance = v_new_spent, pokemon_count = v_new_count
    WHERE id = v_wallet.id;

    INSERT INTO public.wallet_transactions (
      room_id, auction_session_id, wallet_id, player_id, is_cpu, lot_id,
      transaction_type, amount, previous_balance, new_balance, note
    ) VALUES (
      v_lot.room_id, v_lot.auction_session_id, v_wallet.id, v_wallet.player_id, COALESCE(v_lot.highest_bidder_is_cpu, FALSE), v_lot.id,
      'lot_settlement_debit', -v_lot.current_bid, v_wallet.available_balance, v_new_balance,
      format('Won lot #%s (Pokémon ID %s) for %s pts', v_lot.lot_number, v_lot.pokemon_id, v_lot.current_bid)
    );

    INSERT INTO public.player_pokemon_ownership (
      room_id, auction_session_id, lot_id, owner_id, is_cpu, pokemon_id, purchase_price, acquired_at
    ) VALUES (
      v_lot.room_id, v_lot.auction_session_id, v_lot.id, v_wallet.player_id, COALESCE(v_lot.highest_bidder_is_cpu, FALSE), v_lot.pokemon_id, v_lot.current_bid, v_now
    );

    UPDATE public.auction_lots
    SET status = 'sold',
        settled_at = v_now,
        winner_id = v_wallet.player_id,
        winner_is_cpu = COALESCE(v_lot.highest_bidder_is_cpu, FALSE),
        final_price = v_lot.current_bid
    WHERE id = v_lot.id
    RETURNING * INTO v_lot;

    INSERT INTO public.auction_events (
      room_id, auction_session_id, lot_id, actor_id, event_type, payload
    ) VALUES (
      v_lot.room_id, v_lot.auction_session_id, v_lot.id, v_wallet.player_id, 'lot_sold',
      jsonb_build_object(
        'lot_number', v_lot.lot_number, 'pokemon_id', v_lot.pokemon_id,
        'winner_id', v_wallet.player_id, 'winner_is_cpu', COALESCE(v_lot.highest_bidder_is_cpu, FALSE),
        'final_price', v_lot.current_bid
      )
    );
  ELSE
    UPDATE public.auction_lots SET status = 'unsold', settled_at = v_now WHERE id = v_lot.id RETURNING * INTO v_lot;
    INSERT INTO public.auction_events (
      room_id, auction_session_id, lot_id, actor_id, event_type, payload
    ) VALUES (
      v_lot.room_id, v_lot.auction_session_id, v_lot.id, NULL, 'lot_unsold',
      jsonb_build_object('lot_number', v_lot.lot_number, 'pokemon_id', v_lot.pokemon_id)
    );
  END IF;

  RETURN v_lot;
END;
$$;

CREATE OR REPLACE FUNCTION public.start_auction_session(p_room_id UUID)
RETURNS public.auction_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := clock_timestamp();
  v_room public.rooms;
  v_cfg public.room_match_configs;
  v_existing public.auction_sessions;
  v_active_count INTEGER;
  v_unready_count INTEGER;
  v_session public.auction_sessions;
  v_member RECORD;
  v_wallet public.player_wallets;
  v_cpu_wallet public.player_wallets;
  v_budget INTEGER;
  v_team_size INTEGER;
  v_min_bid INTEGER;
  v_min_inc INTEGER;
  v_bid_dur INTEGER;
  v_late_win INTEGER;
  v_late_ext INTEGER;
  v_config JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;

  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id FOR UPDATE;
  IF v_room.id IS NULL THEN
    RAISE EXCEPTION '[ROOM_NOT_FOUND] Room not found';
  END IF;
  IF v_room.host_id <> v_uid THEN
    RAISE EXCEPTION '[NOT_HOST] Only the room host can start the auction';
  END IF;
  IF NOT public.is_room_status_active(v_room.status) THEN
    RAISE EXCEPTION '[INVALID_ROOM_STATUS] Room cannot start an auction from terminal status "%"', v_room.status;
  END IF;

  SELECT * INTO v_existing FROM public.auction_sessions WHERE room_id = p_room_id;
  IF v_existing.id IS NOT NULL THEN
    RETURN v_existing;
  END IF;

  SELECT COUNT(*)::INTEGER, COUNT(*) FILTER (WHERE is_ready = FALSE)::INTEGER
  INTO v_active_count, v_unready_count
  FROM public.room_members
  WHERE room_id = p_room_id AND status = 'active';

  IF v_active_count < v_room.min_players THEN
    RAISE EXCEPTION '[MIN_PLAYERS] At least % players are required to start', v_room.min_players;
  END IF;
  IF v_unready_count > 0 THEN
    RAISE EXCEPTION '[PLAYERS_NOT_READY] All joined players must be ready first';
  END IF;

  SELECT * INTO v_cfg FROM public.room_match_configs WHERE room_id = p_room_id;
  v_budget := COALESCE(v_cfg.starting_budget, 100);
  v_team_size := LEAST(12, GREATEST(1, COALESCE(v_cfg.team_size, 6)));
  v_min_bid := COALESCE(v_cfg.min_starting_bid, 1);
  v_min_inc := COALESCE(v_cfg.min_bid_increment, 1);
  v_bid_dur := COALESCE(v_cfg.bid_duration_seconds, 30);
  v_late_win := COALESCE(v_cfg.late_bid_window_seconds, 10);
  v_late_ext := COALESCE(v_cfg.late_bid_extension_seconds, 10);

  v_config := jsonb_build_object(
    'starting_balance', v_budget,
    'max_pokemon_per_player', v_team_size,
    'min_starting_bid', v_min_bid,
    'min_bid_increment', v_min_inc,
    'lot_duration_seconds', v_bid_dur,
    'late_bid_window_seconds', v_late_win,
    'late_bid_extension_seconds', v_late_ext,
    'allow_random_reveal', COALESCE(v_cfg.allow_random_reveal, TRUE),
    'is_cpu_match', v_room.is_cpu_match,
    'cpu_difficulty', v_room.cpu_difficulty
  );

  INSERT INTO public.auction_sessions (
    room_id, host_id, status, starting_balance, max_pokemon_per_player,
    min_starting_bid, min_bid_increment, lot_duration_seconds,
    late_bid_window_seconds, late_bid_extension_seconds, config_snapshot, started_at
  ) VALUES (
    p_room_id, v_uid, 'active', v_budget, v_team_size, v_min_bid, v_min_inc,
    v_bid_dur, v_late_win, v_late_ext, v_config, v_now
  )
  RETURNING * INTO v_session;

  FOR v_member IN
    SELECT player_id FROM public.room_members
    WHERE room_id = p_room_id AND status = 'active'
    ORDER BY joined_at ASC
  LOOP
    INSERT INTO public.player_wallets (
      room_id, auction_session_id, player_id, is_cpu, initial_balance, available_balance, spent_balance, pokemon_count
    ) VALUES (
      p_room_id, v_session.id, v_member.player_id, FALSE, v_budget, v_budget, 0, 0
    )
    ON CONFLICT DO NOTHING
    RETURNING * INTO v_wallet;

    IF v_wallet.id IS NOT NULL THEN
      INSERT INTO public.wallet_transactions (
        room_id, auction_session_id, wallet_id, player_id, is_cpu, lot_id,
        transaction_type, amount, previous_balance, new_balance, note
      ) VALUES (
        p_room_id, v_session.id, v_wallet.id, v_member.player_id, FALSE, NULL,
        'initial_allocation', v_budget, 0, v_budget,
        format('Initial auction balance (%s points)', v_budget)
      );
    END IF;
  END LOOP;

  IF v_room.is_cpu_match THEN
    INSERT INTO public.player_wallets (
      room_id, auction_session_id, player_id, is_cpu, cpu_label, initial_balance, available_balance, spent_balance, pokemon_count
    ) VALUES (
      p_room_id, v_session.id, NULL, TRUE, COALESCE(v_room.cpu_trainer_name, 'PokéBot'), v_budget, v_budget, 0, 0
    )
    RETURNING * INTO v_cpu_wallet;

    IF v_cpu_wallet.id IS NOT NULL THEN
      INSERT INTO public.wallet_transactions (
        room_id, auction_session_id, wallet_id, player_id, is_cpu, lot_id,
        transaction_type, amount, previous_balance, new_balance, note
      ) VALUES (
        p_room_id, v_session.id, v_cpu_wallet.id, NULL, TRUE, NULL,
        'initial_allocation', v_budget, 0, v_budget,
        format('Initial CPU auction balance (%s points)', v_budget)
      );
    END IF;
  END IF;

  UPDATE public.rooms
  SET status = 'in_auction', game_mode = 'auction', started_at = COALESCE(started_at, v_now)
  WHERE id = p_room_id;

  INSERT INTO public.auction_events (
    room_id, auction_session_id, actor_id, event_type, payload
  ) VALUES (
    p_room_id, v_session.id, v_uid, 'auction_started',
    jsonb_build_object('player_count', v_active_count, 'is_cpu_match', v_room.is_cpu_match, 'config', v_config)
  );

  RETURN v_session;
END;
$$;

-- -----------------------------------------------------------------------------
-- 6. Connect Configured Battle Rules Directly to Server Battle Engine
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.initialize_interactive_battle(
  p_room_id UUID,
  p_rematch BOOLEAN DEFAULT FALSE,
  p_opponent_id UUID DEFAULT NULL
)
RETURNS public.battle_matches
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.rooms;
  v_cfg public.room_match_configs;
  v_existing public.battle_matches;
  v_draft public.draft_sessions;
  v_auction public.auction_sessions;
  v_mode TEXT := 'draft';
  v_team_a_player UUID;
  v_team_b_player UUID := NULL;
  v_team_b_is_cpu BOOLEAN := FALSE;
  v_snap_a JSONB := '[]'::jsonb;
  v_snap_b JSONB := '[]'::jsonb;
  v_cnt_a INTEGER := 0;
  v_cnt_b INTEGER := 0;
  v_next_num INTEGER := 1;
  v_seed TEXT;
  v_battle_rules JSONB;
  v_abilities_on BOOLEAN := TRUE;
  v_battle public.battle_matches;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;
  IF NOT public.is_active_room_member(p_room_id, v_uid) THEN
    RAISE EXCEPTION '[NOT_ROOM_MEMBER] Only active room members may access battles';
  END IF;

  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id FOR UPDATE;
  IF v_room.id IS NULL THEN
    RAISE EXCEPTION '[ROOM_NOT_FOUND] Room not found';
  END IF;
  IF v_room.status IN ('closed', 'cancelled', 'expired', 'archived') THEN
    RAISE EXCEPTION '[ROOM_CLOSED] Closed or cancelled rooms cannot start battles';
  END IF;

  SELECT * INTO v_existing FROM public.battle_matches WHERE room_id = p_room_id AND status <> 'archived' FOR UPDATE;
  IF v_existing.id IS NOT NULL THEN
    IF NOT (v_uid = v_existing.team_a_player_id OR (v_existing.team_b_player_id IS NOT NULL AND v_uid = v_existing.team_b_player_id)) THEN
      RAISE EXCEPTION '[FORBIDDEN] Only match participants may access this battle';
    END IF;
    IF p_rematch AND v_existing.phase = 'completed' AND v_room.host_id = v_uid THEN
      SELECT COALESCE(MAX(battle_number), 1) + 1 INTO v_next_num FROM public.battle_matches WHERE room_id = p_room_id;
      UPDATE public.battle_matches SET status = 'archived' WHERE id = v_existing.id;
    ELSE
      RETURN v_existing;
    END IF;
  END IF;

  IF v_room.host_id <> v_uid THEN
    RAISE EXCEPTION '[HOST_ONLY] Only the room host can initialize the battle';
  END IF;

  SELECT * INTO v_cfg FROM public.room_match_configs WHERE room_id = p_room_id;

  v_abilities_on := COALESCE(v_cfg.abilities_enabled, TRUE) AND COALESCE(v_cfg.battle_mode, 'full') <> 'simplified';
  v_battle_rules := jsonb_build_object(
    'abilities_enabled', COALESCE(v_cfg.abilities_enabled, TRUE),
    'enable_type_effectiveness', COALESCE(v_cfg.enable_type_effectiveness, TRUE),
    'enable_stab', COALESCE(v_cfg.enable_stab, TRUE),
    'enable_status_effects', COALESCE(v_cfg.enable_status_effects, TRUE),
    'enable_weather', COALESCE(v_cfg.enable_weather, TRUE),
    'enable_stat_stages', COALESCE(v_cfg.enable_stat_stages, TRUE),
    'battle_mode', COALESCE(v_cfg.battle_mode, 'full')
  );

  v_team_a_player := v_room.host_id;
  v_team_b_is_cpu := COALESCE(v_room.is_cpu_match, FALSE);

  SELECT * INTO v_draft FROM public.draft_sessions WHERE room_id = p_room_id;
  IF v_draft.id IS NOT NULL THEN
    IF v_draft.status <> 'completed' THEN
      RAISE EXCEPTION '[DRAFT_NOT_COMPLETED] Complete PokéDraft before starting battle';
    END IF;
    v_mode := 'draft';
    v_team_b_player := CASE WHEN v_team_b_is_cpu THEN NULL ELSE v_draft.guest_id END;

    SELECT COALESCE(jsonb_agg(jsonb_build_object('slot_number', rn, 'pokemon_id', pokemon_id) ORDER BY slot_number ASC), '[]'::jsonb), COUNT(*)::INTEGER
    INTO v_snap_a, v_cnt_a
    FROM (
      SELECT ts.slot_number, ts.pokemon_id, ROW_NUMBER() OVER (ORDER BY ts.slot_number ASC) AS rn
      FROM public.draft_team_slots ts
      WHERE ts.draft_session_id = v_draft.id AND ts.player_id = v_team_a_player LIMIT 6
    ) s;

    SELECT COALESCE(jsonb_agg(jsonb_build_object('slot_number', rn, 'pokemon_id', pokemon_id) ORDER BY slot_number ASC), '[]'::jsonb), COUNT(*)::INTEGER
    INTO v_snap_b, v_cnt_b
    FROM (
      SELECT ts.slot_number, ts.pokemon_id, ROW_NUMBER() OVER (ORDER BY ts.slot_number ASC) AS rn
      FROM public.draft_team_slots ts
      WHERE ts.draft_session_id = v_draft.id
        AND ((v_team_b_is_cpu AND ts.is_cpu = TRUE) OR (NOT v_team_b_is_cpu AND ts.player_id = v_team_b_player))
      LIMIT 6
    ) s;

    UPDATE public.draft_sessions SET battle_started = TRUE WHERE id = v_draft.id;
  ELSE
    SELECT * INTO v_auction FROM public.auction_sessions WHERE room_id = p_room_id;
    IF v_auction.id IS NULL OR v_auction.status <> 'completed' THEN
      RAISE EXCEPTION '[MATCH_NOT_READY] Teams must be completed before starting battle';
    END IF;
    v_mode := 'auction';

    IF NOT v_team_b_is_cpu THEN
      IF p_opponent_id IS NOT NULL AND p_opponent_id <> v_team_a_player THEN
        v_team_b_player := p_opponent_id;
      ELSE
        SELECT pw.player_id INTO v_team_b_player
        FROM public.player_wallets pw
        WHERE pw.auction_session_id = v_auction.id AND pw.player_id <> v_team_a_player
        ORDER BY pw.pokemon_count DESC, pw.created_at ASC LIMIT 1;
      END IF;
    END IF;

    SELECT COALESCE(jsonb_agg(jsonb_build_object('slot_number', rn, 'pokemon_id', pokemon_id) ORDER BY rn ASC), '[]'::jsonb), COUNT(*)::INTEGER
    INTO v_snap_a, v_cnt_a
    FROM (
      SELECT o.pokemon_id, ROW_NUMBER() OVER (ORDER BY o.acquired_at ASC, o.id ASC) AS rn
      FROM public.player_pokemon_ownership o
      WHERE o.auction_session_id = v_auction.id AND o.owner_id = v_team_a_player LIMIT 6
    ) a;

    SELECT COALESCE(jsonb_agg(jsonb_build_object('slot_number', rn, 'pokemon_id', pokemon_id) ORDER BY rn ASC), '[]'::jsonb), COUNT(*)::INTEGER
    INTO v_snap_b, v_cnt_b
    FROM (
      SELECT o.pokemon_id, ROW_NUMBER() OVER (ORDER BY o.acquired_at ASC, o.id ASC) AS rn
      FROM public.player_pokemon_ownership o
      WHERE o.auction_session_id = v_auction.id
        AND ((v_team_b_is_cpu AND o.is_cpu = TRUE) OR (NOT v_team_b_is_cpu AND o.owner_id = v_team_b_player))
      LIMIT 6
    ) b;
  END IF;

  IF v_cnt_a < 1 OR v_cnt_b < 1 THEN
    RAISE EXCEPTION '[INCOMPLETE_TEAMS] Both teams need at least 1 Pokémon before battle';
  END IF;

  v_seed := encode(extensions.gen_random_bytes(16), 'hex');

  INSERT INTO public.battle_matches (
    room_id, mode, team_a_player_id, team_b_player_id, team_b_is_cpu, cpu_difficulty, cpu_trainer_name,
    battle_seed, status, phase, current_round, team_a_snapshot, team_b_snapshot,
    team_a_remaining, team_b_remaining, battle_number, created_by,
    battle_rules, round_timer_seconds, series_best_of
  ) VALUES (
    p_room_id, v_mode, v_team_a_player, v_team_b_player, v_team_b_is_cpu, v_room.cpu_difficulty, v_room.cpu_trainer_name,
    v_seed, 'initialized', 'preparation', 0, v_snap_a, v_snap_b,
    v_cnt_a, v_cnt_b, v_next_num, v_uid,
    v_battle_rules, COALESCE(v_cfg.battle_round_timer_seconds, 60), COALESCE(v_cfg.battle_rounds, 1)
  )
  RETURNING * INTO v_battle;

  PERFORM public._battle_populate_slots_locked(v_battle.id, p_room_id, v_team_a_player, 'A', v_snap_a);
  PERFORM public._battle_populate_slots_locked(v_battle.id, p_room_id, v_team_b_player, 'B', v_snap_b);

  IF v_team_b_is_cpu THEN
    UPDATE public.battle_slots SET is_cpu = TRUE WHERE battle_id = v_battle.id AND side = 'B';
  END IF;

  IF NOT v_abilities_on THEN
    UPDATE public.battle_slots
    SET ability_name = 'disabled', ability_display_name = 'Abilities Disabled', ability_supported = FALSE
    WHERE battle_id = v_battle.id;
  END IF;

  PERFORM public._battle_append_event_locked(
    v_battle.id, p_room_id, 0, 'battle_prepared', NULL, NULL,
    NULL, NULL, 0, NULL, FALSE, NULL,
    format('Battle #%s initialized (%s mode · Best of %s). Enter lead selection!',
      v_next_num, UPPER(COALESCE(v_cfg.battle_mode, 'full')), COALESCE(v_cfg.battle_rounds, 1))
  );

  UPDATE public.rooms
  SET status = 'in_battle', completed_at = NULL
  WHERE id = p_room_id AND status NOT IN ('closed', 'cancelled', 'expired', 'archived');

  RETURN v_battle;
END;
$$;

-- Enforce battle_rules (abilities_enabled, weather, type_eff, stab, status, stat_stages) in entry & move execution
CREATE OR REPLACE FUNCTION public._battle_entry_ability_locked(
  p_battle_id UUID,
  p_round INTEGER,
  p_entering_side TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_battle public.battle_matches;
  v_enter public.battle_slots;
  v_opp public.battle_slots;
  v_weather TEXT := NULL;
  v_new_stage INTEGER;
  v_boost_stat TEXT;
  v_rules JSONB;
  v_abilities_on BOOLEAN;
  v_weather_on BOOLEAN;
  v_stages_on BOOLEAN;
BEGIN
  SELECT * INTO v_battle FROM public.battle_matches WHERE id = p_battle_id;
  v_rules := COALESCE(v_battle.battle_rules, '{}'::jsonb);
  v_abilities_on := COALESCE((v_rules ->> 'abilities_enabled')::BOOLEAN, TRUE)
                    AND COALESCE(v_rules ->> 'battle_mode', 'full') <> 'simplified';
  v_weather_on := COALESCE((v_rules ->> 'enable_weather')::BOOLEAN, TRUE)
                  AND COALESCE(v_rules ->> 'battle_mode', 'full') <> 'simplified';
  v_stages_on := COALESCE((v_rules ->> 'enable_stat_stages')::BOOLEAN, TRUE)
                 AND COALESCE(v_rules ->> 'battle_mode', 'full') <> 'simplified';

  IF NOT v_abilities_on THEN
    RETURN;
  END IF;

  SELECT * INTO v_enter FROM public.battle_slots
  WHERE battle_id = p_battle_id AND side = p_entering_side
    AND slot_number = (CASE WHEN p_entering_side = 'A' THEN v_battle.team_a_active_slot ELSE v_battle.team_b_active_slot END);

  SELECT * INTO v_opp FROM public.battle_slots
  WHERE battle_id = p_battle_id AND side = (CASE WHEN p_entering_side = 'A' THEN 'B' ELSE 'A' END)
    AND slot_number = (CASE WHEN p_entering_side = 'A' THEN v_battle.team_b_active_slot ELSE v_battle.team_a_active_slot END);

  IF v_enter.id IS NULL OR v_enter.fainted OR NOT v_enter.ability_supported THEN
    RETURN;
  END IF;

  IF v_weather_on THEN
    v_weather := CASE v_enter.ability_name
      WHEN 'drizzle' THEN 'rain'
      WHEN 'drought' THEN 'sun'
      WHEN 'sand-stream' THEN 'sandstorm'
      WHEN 'snow-warning' THEN 'hail'
      ELSE NULL
    END;

    IF v_weather IS NOT NULL AND COALESCE(v_battle.weather, '') <> v_weather THEN
      UPDATE public.battle_matches SET weather = v_weather, weather_turns = 5 WHERE id = p_battle_id;
      PERFORM public._battle_append_event_locked(
        p_battle_id, v_battle.room_id, p_round, 'weather_change', p_entering_side, NULL,
        NULL, NULL, 0, NULL, FALSE, NULL,
        format('%s''s %s whipped up %s!', v_enter.pokemon_name, v_enter.ability_display_name, v_weather)
      );
      RETURN;
    END IF;
  END IF;

  IF NOT v_stages_on THEN
    RETURN;
  END IF;

  IF v_enter.ability_name = 'intimidate' AND v_opp.id IS NOT NULL AND NOT v_opp.fainted THEN
    IF v_opp.ability_name IN ('clear-body', 'white-smoke', 'full-metal-body', 'hyper-cutter') THEN
      PERFORM public._battle_append_event_locked(
        p_battle_id, v_battle.room_id, p_round, 'ability', v_opp.side, NULL,
        NULL, NULL, 0, NULL, FALSE, NULL,
        format('%s''s %s prevents Attack drops!', v_opp.pokemon_name, v_opp.ability_display_name)
      );
      RETURN;
    END IF;
    v_new_stage := GREATEST(-6, COALESCE((v_opp.stages ->> 'atk')::INTEGER, 0) - 1);
    UPDATE public.battle_slots SET stages = jsonb_set(stages, '{atk}', to_jsonb(v_new_stage)) WHERE id = v_opp.id;
    PERFORM public._battle_append_event_locked(
      p_battle_id, v_battle.room_id, p_round, 'stat_change', p_entering_side, v_opp.side,
      NULL, NULL, 0, NULL, FALSE, NULL,
      format('%s''s Intimidate cut %s''s Attack!', v_enter.pokemon_name, v_opp.pokemon_name)
    );
    RETURN;
  END IF;

  IF v_enter.ability_name = 'download' AND v_opp.id IS NOT NULL AND NOT v_opp.fainted THEN
    v_boost_stat := CASE WHEN v_opp.battle_def < v_opp.battle_spd THEN 'atk' ELSE 'spa' END;
    v_new_stage := LEAST(6, COALESCE((v_enter.stages ->> v_boost_stat)::INTEGER, 0) + 1);
    UPDATE public.battle_slots SET stages = jsonb_set(stages, ARRAY[v_boost_stat], to_jsonb(v_new_stage)) WHERE id = v_enter.id;
    PERFORM public._battle_append_event_locked(
      p_battle_id, v_battle.room_id, p_round, 'stat_change', p_entering_side, p_entering_side,
      NULL, NULL, 0, NULL, FALSE, NULL,
      format('%s''s Download boosted its %s!', v_enter.pokemon_name, CASE WHEN v_boost_stat = 'atk' THEN 'Attack' ELSE 'Sp. Atk' END)
    );
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public._battle_execute_move_action_locked(
  p_battle_id UUID,
  p_round INTEGER,
  p_atk_side TEXT,
  p_move_index INTEGER
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_battle public.battle_matches;
  v_atk public.battle_slots;
  v_def public.battle_slots;
  v_def_side TEXT := CASE WHEN p_atk_side = 'A' THEN 'B' ELSE 'A' END;
  v_move JSONB;
  v_move_name TEXT;
  v_move_disp TEXT;
  v_move_type TEXT;
  v_dmg_class TEXT;
  v_power INTEGER;
  v_accuracy INTEGER;
  v_effect_chance INTEGER;
  v_short_effect TEXT;
  v_pp INTEGER;
  v_no_guard BOOLEAN;
  v_acc_mult DOUBLE PRECISION := 1.0;
  v_type_mult DOUBLE PRECISION := 1.0;
  v_is_crit BOOLEAN := FALSE;
  v_crit_chance DOUBLE PRECISION;
  v_atk_stage INTEGER;
  v_def_stage INTEGER;
  v_atk_stat DOUBLE PRECISION;
  v_def_stat DOUBLE PRECISION;
  v_move_power DOUBLE PRECISION;
  v_base_dmg DOUBLE PRECISION;
  v_mod DOUBLE PRECISION := 1.0;
  v_roll DOUBLE PRECISION;
  v_final_dmg INTEGER := 0;
  v_dealt INTEGER := 0;
  v_sturdy BOOLEAN := FALSE;
  v_heal_amt INTEGER := 0;
  v_recoil INTEGER := 0;
  v_weather_neg BOOLEAN;
  v_inflict_status TEXT := NULL;
  v_sec_status TEXT := NULL;
  v_sec_chance INTEGER := 0;
  v_eff_text TEXT := '';
  v_new_hp INTEGER;
  v_tmp_stage INTEGER;
  v_rules JSONB;
  v_abilities_on BOOLEAN;
  v_type_eff_on BOOLEAN;
  v_stab_on BOOLEAN;
  v_status_on BOOLEAN;
  v_weather_on BOOLEAN;
  v_stages_on BOOLEAN;
BEGIN
  SELECT * INTO v_battle FROM public.battle_matches WHERE id = p_battle_id FOR UPDATE;
  v_rules := COALESCE(v_battle.battle_rules, '{}'::jsonb);
  v_abilities_on := COALESCE((v_rules ->> 'abilities_enabled')::BOOLEAN, TRUE)
                    AND COALESCE(v_rules ->> 'battle_mode', 'full') <> 'simplified';
  v_type_eff_on := COALESCE((v_rules ->> 'enable_type_effectiveness')::BOOLEAN, TRUE);
  v_stab_on := COALESCE((v_rules ->> 'enable_stab')::BOOLEAN, TRUE);
  v_status_on := COALESCE((v_rules ->> 'enable_status_effects')::BOOLEAN, TRUE)
                 AND COALESCE(v_rules ->> 'battle_mode', 'full') <> 'simplified';
  v_weather_on := COALESCE((v_rules ->> 'enable_weather')::BOOLEAN, TRUE)
                  AND COALESCE(v_rules ->> 'battle_mode', 'full') <> 'simplified';
  v_stages_on := COALESCE((v_rules ->> 'enable_stat_stages')::BOOLEAN, TRUE)
                 AND COALESCE(v_rules ->> 'battle_mode', 'full') <> 'simplified';

  SELECT * INTO v_atk FROM public.battle_slots
  WHERE battle_id = p_battle_id AND side = p_atk_side
    AND slot_number = (CASE WHEN p_atk_side = 'A' THEN v_battle.team_a_active_slot ELSE v_battle.team_b_active_slot END)
  FOR UPDATE;
  SELECT * INTO v_def FROM public.battle_slots
  WHERE battle_id = p_battle_id AND side = v_def_side
    AND slot_number = (CASE WHEN v_def_side = 'A' THEN v_battle.team_a_active_slot ELSE v_battle.team_b_active_slot END)
  FOR UPDATE;

  IF v_atk.id IS NULL OR v_atk.fainted OR v_def.id IS NULL OR v_def.fainted THEN
    RETURN;
  END IF;

  IF v_status_on THEN
    IF v_atk.flinched THEN
      UPDATE public.battle_slots SET flinched = FALSE WHERE id = v_atk.id;
      PERFORM public._battle_append_event_locked(
        p_battle_id, v_battle.room_id, p_round, 'status_blocked', p_atk_side, NULL,
        NULL, NULL, 0, NULL, FALSE, NULL, format('%s flinched and couldn''t move!', v_atk.pokemon_name)
      );
      RETURN;
    END IF;

    IF v_atk.status = 'sleep' THEN
      IF v_atk.sleep_turns > 0 THEN
        UPDATE public.battle_slots SET sleep_turns = sleep_turns - 1 WHERE id = v_atk.id;
        PERFORM public._battle_append_event_locked(
          p_battle_id, v_battle.room_id, p_round, 'status_blocked', p_atk_side, NULL,
          NULL, NULL, 0, NULL, FALSE, 'sleep', format('%s is fast asleep.', v_atk.pokemon_name)
        );
        RETURN;
      END IF;
      UPDATE public.battle_slots SET status = NULL, sleep_turns = 0 WHERE id = v_atk.id;
      v_atk.status := NULL;
    END IF;

    IF v_atk.status = 'freeze' THEN
      IF public._battle_next_rng_locked(p_battle_id) >= 0.2 THEN
        PERFORM public._battle_append_event_locked(
          p_battle_id, v_battle.room_id, p_round, 'status_blocked', p_atk_side, NULL,
          NULL, NULL, 0, NULL, FALSE, 'freeze', format('%s is frozen solid!', v_atk.pokemon_name)
        );
        RETURN;
      END IF;
      UPDATE public.battle_slots SET status = NULL WHERE id = v_atk.id;
      v_atk.status := NULL;
    END IF;

    IF v_atk.status = 'paralysis' AND public._battle_next_rng_locked(p_battle_id) < 0.25 THEN
      PERFORM public._battle_append_event_locked(
        p_battle_id, v_battle.room_id, p_round, 'status_blocked', p_atk_side, NULL,
        NULL, NULL, 0, NULL, FALSE, 'paralysis', format('%s is paralyzed and can''t move!', v_atk.pokemon_name)
      );
      RETURN;
    END IF;
  END IF;

  IF p_move_index >= 0 AND p_move_index < jsonb_array_length(v_atk.moves) THEN
    v_move := v_atk.moves -> p_move_index;
    v_pp := COALESCE((v_move ->> 'pp')::INTEGER, 0);
  ELSE
    v_pp := 0;
  END IF;

  IF v_move IS NULL OR v_pp <= 0 THEN
    v_move := jsonb_build_object(
      'id', -1, 'name', 'struggle', 'display_name', 'Struggle',
      'type_name', 'typeless', 'damage_class', 'physical', 'power', 50,
      'accuracy', NULL, 'pp', 99, 'is_fallback', TRUE
    );
  ELSE
    UPDATE public.battle_slots
    SET moves = jsonb_set(moves, ARRAY[p_move_index::text, 'pp'], to_jsonb(GREATEST(0, v_pp - 1)))
    WHERE id = v_atk.id;
  END IF;

  v_move_name := LOWER(v_move ->> 'name');
  v_move_disp := v_move ->> 'display_name';
  v_move_type := LOWER(COALESCE(v_move ->> 'type_name', 'normal'));
  v_dmg_class := LOWER(COALESCE(v_move ->> 'damage_class', 'physical'));
  v_power := NULLIF(v_move ->> 'power', '')::INTEGER;
  v_accuracy := NULLIF(v_move ->> 'accuracy', '')::INTEGER;
  v_effect_chance := NULLIF(v_move ->> 'effect_chance', '')::INTEGER;
  v_short_effect := LOWER(COALESCE(v_move ->> 'short_effect', ''));

  IF v_abilities_on AND v_atk.ability_name IN ('protean', 'libero') AND v_move_type <> 'typeless' THEN
    UPDATE public.battle_slots SET primary_type = v_move_type, secondary_type = NULL WHERE id = v_atk.id;
    v_atk.primary_type := v_move_type;
    v_atk.secondary_type := NULL;
  END IF;

  PERFORM public._battle_append_event_locked(
    p_battle_id, v_battle.room_id, p_round, 'move_use', p_atk_side, v_def_side,
    v_move_disp, v_move_type, 0, NULL, FALSE, NULL,
    format('%s used %s!', v_atk.pokemon_name, v_move_disp)
  );

  v_no_guard := v_abilities_on AND (v_atk.ability_name = 'no-guard' OR v_def.ability_name = 'no-guard');
  IF NOT v_no_guard AND v_accuracy IS NOT NULL AND v_accuracy < 100 THEN
    IF v_abilities_on AND v_atk.ability_name = 'compound-eyes' THEN v_acc_mult := v_acc_mult * 1.3; END IF;
    IF v_abilities_on AND v_atk.ability_name = 'hustle' AND v_dmg_class = 'physical' THEN v_acc_mult := v_acc_mult * 0.8; END IF;
    IF public._battle_next_rng_locked(p_battle_id) > LEAST(1.0, (v_accuracy / 100.0) * v_acc_mult) THEN
      PERFORM public._battle_append_event_locked(
        p_battle_id, v_battle.room_id, p_round, 'attack_miss', p_atk_side, v_def_side,
        v_move_disp, v_move_type, 0, NULL, FALSE, NULL,
        format('%s''s %s missed!', v_atk.pokemon_name, v_move_disp)
      );
      RETURN;
    END IF;
  END IF;

  IF v_dmg_class = 'status' THEN
    UPDATE public.battle_slots SET successful_moves = successful_moves + 1 WHERE id = v_atk.id;

    IF v_move_name IN ('recover','roost','slack-off','soft-boiled','milk-drink','moonlight','synthesis','morning-sun','shore-up') THEN
      v_heal_amt := LEAST(v_atk.max_hp - v_atk.current_hp, GREATEST(1, FLOOR(v_atk.max_hp * 0.5)::INTEGER));
      UPDATE public.battle_slots SET current_hp = current_hp + v_heal_amt WHERE id = v_atk.id;
      PERFORM public._battle_append_event_locked(
        p_battle_id, v_battle.room_id, p_round, 'heal', p_atk_side, p_atk_side,
        v_move_disp, v_move_type, 0, NULL, FALSE, NULL,
        format('%s restored %s HP!', v_atk.pokemon_name, v_heal_amt)
      );
      RETURN;
    END IF;

    IF v_stages_on AND v_move_name IN ('swords-dance','nasty-plot','tail-glow','dragon-dance','calm-mind','bulk-up','quiver-dance','agility','iron-defense','amnesia','shell-smash') THEN
      IF v_move_name = 'swords-dance' THEN
        v_tmp_stage := LEAST(6, COALESCE((v_atk.stages ->> 'atk')::INTEGER, 0) + 2);
        UPDATE public.battle_slots SET stages = jsonb_set(stages, '{atk}', to_jsonb(v_tmp_stage)) WHERE id = v_atk.id;
      ELSIF v_move_name IN ('nasty-plot', 'tail-glow') THEN
        v_tmp_stage := LEAST(6, COALESCE((v_atk.stages ->> 'spa')::INTEGER, 0) + CASE WHEN v_move_name = 'tail-glow' THEN 3 ELSE 2 END);
        UPDATE public.battle_slots SET stages = jsonb_set(stages, '{spa}', to_jsonb(v_tmp_stage)) WHERE id = v_atk.id;
      ELSIF v_move_name = 'dragon-dance' THEN
        UPDATE public.battle_slots SET stages = jsonb_set(jsonb_set(stages, '{atk}', to_jsonb(LEAST(6, COALESCE((stages ->> 'atk')::INTEGER, 0) + 1))), '{spe}', to_jsonb(LEAST(6, COALESCE((stages ->> 'spe')::INTEGER, 0) + 1))) WHERE id = v_atk.id;
      ELSIF v_move_name = 'calm-mind' THEN
        UPDATE public.battle_slots SET stages = jsonb_set(jsonb_set(stages, '{spa}', to_jsonb(LEAST(6, COALESCE((stages ->> 'spa')::INTEGER, 0) + 1))), '{spd}', to_jsonb(LEAST(6, COALESCE((stages ->> 'spd')::INTEGER, 0) + 1))) WHERE id = v_atk.id;
      ELSIF v_move_name = 'bulk-up' THEN
        UPDATE public.battle_slots SET stages = jsonb_set(jsonb_set(stages, '{atk}', to_jsonb(LEAST(6, COALESCE((stages ->> 'atk')::INTEGER, 0) + 1))), '{def}', to_jsonb(LEAST(6, COALESCE((stages ->> 'def')::INTEGER, 0) + 1))) WHERE id = v_atk.id;
      ELSIF v_move_name = 'quiver-dance' THEN
        UPDATE public.battle_slots SET stages = jsonb_set(jsonb_set(jsonb_set(stages, '{spa}', to_jsonb(LEAST(6, COALESCE((stages ->> 'spa')::INTEGER, 0) + 1))), '{spd}', to_jsonb(LEAST(6, COALESCE((stages ->> 'spd')::INTEGER, 0) + 1))), '{spe}', to_jsonb(LEAST(6, COALESCE((stages ->> 'spe')::INTEGER, 0) + 1))) WHERE id = v_atk.id;
      ELSIF v_move_name = 'agility' THEN
        v_tmp_stage := LEAST(6, COALESCE((v_atk.stages ->> 'spe')::INTEGER, 0) + 2);
        UPDATE public.battle_slots SET stages = jsonb_set(stages, '{spe}', to_jsonb(v_tmp_stage)) WHERE id = v_atk.id;
      ELSIF v_move_name = 'iron-defense' THEN
        v_tmp_stage := LEAST(6, COALESCE((v_atk.stages ->> 'def')::INTEGER, 0) + 2);
        UPDATE public.battle_slots SET stages = jsonb_set(stages, '{def}', to_jsonb(v_tmp_stage)) WHERE id = v_atk.id;
      ELSIF v_move_name = 'amnesia' THEN
        v_tmp_stage := LEAST(6, COALESCE((v_atk.stages ->> 'spd')::INTEGER, 0) + 2);
        UPDATE public.battle_slots SET stages = jsonb_set(stages, '{spd}', to_jsonb(v_tmp_stage)) WHERE id = v_atk.id;
      ELSIF v_move_name = 'shell-smash' THEN
        UPDATE public.battle_slots SET stages = jsonb_build_object(
          'atk', LEAST(6, COALESCE((stages ->> 'atk')::INTEGER, 0) + 2),
          'spa', LEAST(6, COALESCE((stages ->> 'spa')::INTEGER, 0) + 2),
          'spe', LEAST(6, COALESCE((stages ->> 'spe')::INTEGER, 0) + 2),
          'def', GREATEST(-6, COALESCE((stages ->> 'def')::INTEGER, 0) - 1),
          'spd', GREATEST(-6, COALESCE((stages ->> 'spd')::INTEGER, 0) - 1)
        ) WHERE id = v_atk.id;
      END IF;
      PERFORM public._battle_append_event_locked(
        p_battle_id, v_battle.room_id, p_round, 'stat_change', p_atk_side, p_atk_side,
        v_move_disp, v_move_type, 0, NULL, FALSE, NULL,
        format('%s boosted its stats with %s!', v_atk.pokemon_name, v_move_disp)
      );
      RETURN;
    END IF;

    IF v_status_on THEN
      v_inflict_status := CASE
        WHEN v_move_name = 'will-o-wisp' THEN 'burn'
        WHEN v_move_name IN ('thunder-wave', 'glare', 'stun-spore') THEN 'paralysis'
        WHEN v_move_name = 'toxic' THEN 'toxic'
        WHEN v_move_name IN ('poison-powder', 'poison-gas') THEN 'poison'
        WHEN v_move_name IN ('spore', 'sleep-powder', 'hypnosis') THEN 'sleep'
        WHEN v_move_name = 'confuse-ray' THEN 'confusion'
        ELSE NULL
      END;

      IF v_inflict_status IS NOT NULL THEN
        IF (v_inflict_status <> 'confusion' AND v_def.status IS NOT NULL)
           OR (v_inflict_status = 'burn' AND 'fire' IN (v_def.primary_type, COALESCE(v_def.secondary_type,'')))
           OR (v_inflict_status IN ('poison','toxic') AND (v_def.primary_type IN ('poison','steel') OR COALESCE(v_def.secondary_type,'') IN ('poison','steel')))
           OR (v_inflict_status = 'paralysis' AND ('electric' IN (v_def.primary_type, COALESCE(v_def.secondary_type,'')) OR (v_type_eff_on AND public._battle_type_mult('electric', v_def.primary_type, v_def.secondary_type) = 0))) THEN
          PERFORM public._battle_append_event_locked(
            p_battle_id, v_battle.room_id, p_round, 'status_blocked', p_atk_side, v_def_side,
            v_move_disp, v_move_type, 0, NULL, FALSE, v_inflict_status,
            format('It doesn''t affect %s!', v_def.pokemon_name)
          );
          RETURN;
        END IF;

        IF v_inflict_status = 'confusion' THEN
          UPDATE public.battle_slots SET confused_turns = 2 + FLOOR(public._battle_next_rng_locked(p_battle_id) * 3)::INTEGER WHERE id = v_def.id;
        ELSIF v_inflict_status = 'sleep' THEN
          UPDATE public.battle_slots SET status = 'sleep', sleep_turns = 1 + FLOOR(public._battle_next_rng_locked(p_battle_id) * 3)::INTEGER WHERE id = v_def.id;
        ELSE
          UPDATE public.battle_slots SET status = v_inflict_status, toxic_counter = CASE WHEN v_inflict_status = 'toxic' THEN 1 ELSE 0 END WHERE id = v_def.id;
        END IF;

        PERFORM public._battle_append_event_locked(
          p_battle_id, v_battle.room_id, p_round, 'status_inflict', p_atk_side, v_def_side,
          v_move_disp, v_move_type, 0, NULL, FALSE, v_inflict_status,
          format('%s was afflicted with %s!', v_def.pokemon_name, v_inflict_status)
        );
        RETURN;
      END IF;
    END IF;
    RETURN;
  END IF;

  IF v_abilities_on AND v_move_type <> 'typeless' AND (
    (v_def.ability_name = 'levitate' AND v_move_type = 'ground')
    OR (v_def.ability_name IN ('water-absorb','dry-skin','storm-drain') AND v_move_type = 'water')
    OR (v_def.ability_name IN ('volt-absorb','lightning-rod','motor-drive') AND v_move_type = 'electric')
    OR (v_def.ability_name = 'flash-fire' AND v_move_type = 'fire')
    OR (v_def.ability_name = 'sap-sipper' AND v_move_type = 'grass')
  ) THEN
    PERFORM public._battle_append_event_locked(
      p_battle_id, v_battle.room_id, p_round, 'attack_immune', p_atk_side, v_def_side,
      v_move_disp, v_move_type, 0, 0, FALSE, NULL,
      format('%s is immune due to %s!', v_def.pokemon_name, v_def.ability_display_name)
    );
    RETURN;
  END IF;

  v_type_mult := CASE WHEN v_type_eff_on THEN public._battle_type_mult(v_move_type, v_def.primary_type, v_def.secondary_type) ELSE 1.0 END;
  IF v_type_mult = 0 THEN
    PERFORM public._battle_append_event_locked(
      p_battle_id, v_battle.room_id, p_round, 'attack_immune', p_atk_side, v_def_side,
      v_move_disp, v_move_type, 0, 0, FALSE, NULL,
      format('It doesn''t affect %s!', v_def.pokemon_name)
    );
    RETURN;
  END IF;

  IF v_abilities_on AND v_def.ability_name IN ('battle-armor', 'shell-armor') THEN
    v_crit_chance := 0;
  ELSIF COALESCE(v_rules ->> 'battle_mode', 'full') = 'simplified' THEN
    v_crit_chance := 0;
  ELSE
    v_crit_chance := 1.0 / 24.0;
  END IF;
  v_is_crit := public._battle_next_rng_locked(p_battle_id) < v_crit_chance;

  v_atk_stage := CASE WHEN v_stages_on THEN COALESCE((v_atk.stages ->> (CASE WHEN v_dmg_class = 'physical' THEN 'atk' ELSE 'spa' END))::INTEGER, 0) ELSE 0 END;
  v_def_stage := CASE WHEN v_stages_on THEN COALESCE((v_def.stages ->> (CASE WHEN v_dmg_class = 'physical' THEN 'def' ELSE 'spd' END))::INTEGER, 0) ELSE 0 END;
  IF v_is_crit THEN
    v_atk_stage := GREATEST(0, v_atk_stage);
    v_def_stage := LEAST(0, v_def_stage);
  END IF;

  v_atk_stat := (CASE WHEN v_dmg_class = 'physical' THEN v_atk.battle_atk ELSE v_atk.battle_spa END) * public._battle_stage_mult(v_atk_stage);
  v_def_stat := (CASE WHEN v_dmg_class = 'physical' THEN v_def.battle_def ELSE v_def.battle_spd END) * public._battle_stage_mult(v_def_stage);

  IF v_abilities_on THEN
    IF v_dmg_class = 'physical' AND v_atk.ability_name IN ('huge-power', 'pure-power') THEN v_atk_stat := v_atk_stat * 2.0; END IF;
    IF v_dmg_class = 'physical' AND v_atk.ability_name = 'hustle' THEN v_atk_stat := v_atk_stat * 1.5; END IF;
    IF v_dmg_class = 'physical' AND v_atk.ability_name = 'guts' AND v_atk.status IS NOT NULL THEN v_atk_stat := v_atk_stat * 1.5; END IF;
    IF v_dmg_class = 'physical' AND v_def.ability_name = 'marvel-scale' AND v_def.status IS NOT NULL THEN v_def_stat := v_def_stat * 1.5; END IF;
  END IF;

  v_weather_neg := NOT v_weather_on OR (v_abilities_on AND (v_atk.ability_name IN ('cloud-nine','air-lock') OR v_def.ability_name IN ('cloud-nine','air-lock')));

  v_move_power := GREATEST(1, COALESCE(v_power, 50));
  IF v_abilities_on THEN
    IF v_atk.ability_name = 'technician' AND v_move_power <= 60 THEN v_move_power := v_move_power * 1.5; END IF;
    IF v_atk.ability_name = 'sheer-force' AND v_effect_chance IS NOT NULL THEN v_move_power := v_move_power * 1.3; END IF;
    IF v_atk.ability_name = 'water-bubble' AND v_move_type = 'water' THEN v_move_power := v_move_power * 2.0; END IF;
  END IF;

  v_base_dmg := FLOOR((22.0 * v_move_power * v_atk_stat) / GREATEST(1.0, v_def_stat) / 50.0 + 2.0);

  IF NOT v_weather_neg AND v_battle.weather = 'rain' THEN
    IF v_move_type = 'water' THEN v_mod := v_mod * 1.5; ELSIF v_move_type = 'fire' THEN v_mod := v_mod * 0.5; END IF;
  ELSIF NOT v_weather_neg AND v_battle.weather = 'sun' THEN
    IF v_move_type = 'fire' THEN v_mod := v_mod * 1.5; ELSIF v_move_type = 'water' THEN v_mod := v_mod * 0.5; END IF;
  END IF;

  IF v_is_crit THEN
    v_mod := v_mod * (CASE WHEN v_abilities_on AND v_atk.ability_name = 'sniper' THEN 2.25 ELSE 1.5 END);
  END IF;

  v_roll := 0.85 + public._battle_next_rng_locked(p_battle_id) * 0.15;
  v_mod := v_mod * v_roll;

  IF v_stab_on AND v_move_type <> 'typeless' AND v_move_type IN (v_atk.primary_type, COALESCE(v_atk.secondary_type,'')) THEN
    v_mod := v_mod * (CASE WHEN v_abilities_on AND v_atk.ability_name = 'adaptability' THEN 2.0 ELSE 1.5 END);
  END IF;

  v_mod := v_mod * v_type_mult;
  IF v_abilities_on THEN
    IF v_atk.ability_name = 'tinted-lens' AND v_type_mult < 1.0 THEN v_mod := v_mod * 2.0; END IF;
    IF v_def.ability_name = 'thick-fat' AND v_move_type IN ('fire','ice') THEN v_mod := v_mod * 0.5; END IF;
    IF v_def.ability_name IN ('filter','solid-rock','prism-armor') AND v_type_mult > 1.0 THEN v_mod := v_mod * 0.75; END IF;
    IF v_def.ability_name IN ('multiscale','shadow-shield') AND v_def.current_hp = v_def.max_hp THEN v_mod := v_mod * 0.5; END IF;
  END IF;
  IF v_status_on AND v_dmg_class = 'physical' AND v_atk.status = 'burn' AND NOT (v_abilities_on AND v_atk.ability_name = 'guts') THEN
    v_mod := v_mod * 0.5;
  END IF;

  v_final_dmg := GREATEST(1, FLOOR(v_base_dmg * v_mod)::INTEGER);
  IF v_abilities_on AND v_def.ability_name = 'sturdy' AND v_def.current_hp = v_def.max_hp AND v_final_dmg >= v_def.current_hp THEN
    v_final_dmg := GREATEST(0, v_def.current_hp - 1);
    v_sturdy := TRUE;
  END IF;

  v_dealt := LEAST(v_def.current_hp, v_final_dmg);
  UPDATE public.battle_slots
  SET current_hp = GREATEST(0, current_hp - v_dealt), damage_taken = damage_taken + v_dealt, fainted = (current_hp - v_dealt <= 0)
  WHERE id = v_def.id RETURNING current_hp INTO v_new_hp;

  UPDATE public.battle_slots
  SET damage_dealt = damage_dealt + v_dealt, successful_moves = successful_moves + 1,
      critical_hits = critical_hits + (CASE WHEN v_is_crit THEN 1 ELSE 0 END),
      kos = kos + (CASE WHEN v_new_hp <= 0 THEN 1 ELSE 0 END)
  WHERE id = v_atk.id;

  v_eff_text := CASE
    WHEN NOT v_type_eff_on THEN ''
    WHEN v_type_mult >= 4 THEN ' It''s doubly super effective!'
    WHEN v_type_mult >= 2 THEN ' It''s super effective!'
    WHEN v_type_mult <= 0.25 THEN ' It''s barely effective...'
    WHEN v_type_mult < 1 THEN ' It''s not very effective...'
    ELSE ''
  END;

  PERFORM public._battle_append_event_locked(
    p_battle_id, v_battle.room_id, p_round, 'attack_hit', p_atk_side, v_def_side,
    v_move_disp, v_move_type, v_dealt, v_type_mult::numeric, v_is_crit, NULL,
    trim(format('%s dealt %s dmg to %s!%s%s%s',
      v_move_disp, v_dealt, v_def.pokemon_name,
      CASE WHEN v_is_crit THEN ' Critical hit!' ELSE '' END,
      v_eff_text,
      CASE WHEN v_sturdy THEN format(' %s endured with Sturdy!', v_def.pokemon_name) ELSE '' END
    ))
  );

  IF (v_short_effect LIKE '%drains%' OR v_move_name IN ('giga-drain','drain-punch','leech-life','horn-leech','bitter-blade')) AND v_dealt > 0 THEN
    v_heal_amt := LEAST(v_atk.max_hp - v_atk.current_hp, GREATEST(1, FLOOR(v_dealt * 0.5)::INTEGER));
    IF v_heal_amt > 0 THEN
      UPDATE public.battle_slots SET current_hp = LEAST(max_hp, current_hp + v_heal_amt) WHERE id = v_atk.id;
      PERFORM public._battle_append_event_locked(
        p_battle_id, v_battle.room_id, p_round, 'heal', p_atk_side, p_atk_side,
        v_move_disp, v_move_type, 0, NULL, FALSE, NULL,
        format('%s drained %s HP!', v_atk.pokemon_name, v_heal_amt)
      );
    END IF;
  END IF;

  IF v_move_name = 'struggle' OR v_short_effect LIKE '%recoil%' OR v_move_name IN ('flare-blitz','brave-bird','double-edge','wood-hammer','wild-charge','head-smash') THEN
    v_recoil := CASE WHEN v_move_name = 'struggle' THEN GREATEST(1, FLOOR(v_atk.max_hp * 0.25)::INTEGER)
                     ELSE GREATEST(1, FLOOR(v_dealt * 0.33)::INTEGER) END;
    UPDATE public.battle_slots
    SET current_hp = GREATEST(0, current_hp - LEAST(current_hp, v_recoil)),
        damage_taken = damage_taken + LEAST(current_hp, v_recoil),
        fainted = (current_hp - LEAST(current_hp, v_recoil) <= 0)
    WHERE id = v_atk.id;
    PERFORM public._battle_append_event_locked(
      p_battle_id, v_battle.room_id, p_round, 'recoil', p_atk_side, p_atk_side,
      v_move_disp, v_move_type, v_recoil, NULL, FALSE, NULL,
      format('%s was hit by recoil (-%s HP)!', v_atk.pokemon_name, v_recoil)
    );
  END IF;

  IF v_status_on AND v_new_hp > 0 AND v_def.status IS NULL AND NOT (v_abilities_on AND (v_atk.ability_name = 'sheer-force' OR v_def.ability_name = 'shield-dust')) THEN
    v_sec_status := CASE
      WHEN v_short_effect LIKE '%chance to burn%' THEN 'burn'
      WHEN v_short_effect LIKE '%chance to paralyze%' THEN 'paralysis'
      WHEN v_short_effect LIKE '%chance to badly poison%' THEN 'toxic'
      WHEN v_short_effect LIKE '%chance to poison%' THEN 'poison'
      WHEN v_short_effect LIKE '%chance to freeze%' THEN 'freeze'
      ELSE NULL
    END;
    v_sec_chance := COALESCE(v_effect_chance, 0) * (CASE WHEN v_abilities_on AND v_atk.ability_name = 'serene-grace' THEN 2 ELSE 1 END);
    IF v_sec_status IS NOT NULL AND v_sec_chance > 0 AND public._battle_next_rng_locked(p_battle_id) < (LEAST(100, v_sec_chance) / 100.0) THEN
      UPDATE public.battle_slots SET status = v_sec_status WHERE id = v_def.id;
      PERFORM public._battle_append_event_locked(
        p_battle_id, v_battle.room_id, p_round, 'status_inflict', p_atk_side, v_def_side,
        v_move_disp, v_move_type, 0, NULL, FALSE, v_sec_status,
        format('%s was afflicted with %s!', v_def.pokemon_name, v_sec_status)
      );
    END IF;
  END IF;

  IF v_new_hp <= 0 THEN
    PERFORM public._battle_append_event_locked(
      p_battle_id, v_battle.room_id, p_round, 'faint', p_atk_side, v_def_side,
      NULL, NULL, 0, NULL, FALSE, NULL, format('%s fainted!', v_def.pokemon_name)
    );
    IF v_abilities_on AND v_stages_on AND v_atk.ability_name = 'moxie' THEN
      UPDATE public.battle_slots SET stages = jsonb_set(stages, '{atk}', to_jsonb(LEAST(6, COALESCE((stages ->> 'atk')::INTEGER, 0) + 1)))
      WHERE id = v_atk.id AND NOT fainted;
    END IF;
  END IF;
END;
$$;

-- -----------------------------------------------------------------------------
-- 7. Grants & Permissions
-- -----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION
  public.update_my_room_display_name(UUID, TEXT),
  public.save_room_battle_rules(UUID, JSONB),
  public.create_configured_room(JSONB)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.update_my_room_display_name(UUID, TEXT),
  public.save_room_battle_rules(UUID, JSONB),
  public.create_configured_room(JSONB)
TO authenticated;
