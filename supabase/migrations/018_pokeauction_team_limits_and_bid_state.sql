-- =============================================================================
-- Pokémon Draft Arena — Migration 018:
-- 1. Fix automatic bid lock bugs (`to_jsonb` empty record & t=0 CPU pre-lock)
-- 2. Strict per-player bid state machine (`NOT_SUBMITTED` vs `LOCKED`)
-- 3. Configurable auction pool size & exact per-player team limit enforcement
-- 4. Incomplete match status when auction pool ends without full teams
-- Non-destructive incremental migration; preserves PokéDraft & existing data.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Expand Constraints for Custom Pool/Team Sizes & 'incomplete' Status
-- -----------------------------------------------------------------------------
ALTER TABLE public.room_match_configs
  DROP CONSTRAINT IF EXISTS chk_rmc_team_size_v2,
  DROP CONSTRAINT IF EXISTS chk_rmc_auction_count;

ALTER TABLE public.room_match_configs
  ADD CONSTRAINT chk_rmc_team_size_v2 CHECK (team_size BETWEEN 1 AND 30),
  ADD CONSTRAINT chk_rmc_auction_count CHECK (auction_count BETWEEN 2 AND 60);

ALTER TABLE public.auction_sessions
  ADD COLUMN IF NOT EXISTS incomplete_reason TEXT;

ALTER TABLE public.auction_sessions
  DROP CONSTRAINT IF EXISTS chk_as_bounds_v2;
ALTER TABLE public.auction_sessions
  ADD CONSTRAINT chk_as_bounds_v2 CHECK (
    starting_balance BETWEEN 10 AND 100000
    AND max_pokemon_per_player BETWEEN 1 AND 30
    AND min_starting_bid >= 0
    AND min_bid_increment >= 1
    AND lot_duration_seconds BETWEEN 10 AND 300
    AND late_bid_window_seconds BETWEEN 0 AND 60
    AND late_bid_extension_seconds BETWEEN 0 AND 60
    AND auction_mode_variant IN ('classic', 'sealed')
    AND phase IN ('auction', 'incomplete', 'battle', 'results')
    AND status IN ('waiting', 'active', 'incomplete', 'completed', 'cancelled')
  );

ALTER TABLE public.auction_events
  DROP CONSTRAINT IF EXISTS chk_ae_type_v2;
ALTER TABLE public.auction_events
  ADD CONSTRAINT chk_ae_type_v2 CHECK (
    event_type IN (
      'auction_started',
      'lot_nominated',
      'bid_placed',
      'sealed_bid_locked',
      'timer_extended',
      'lot_rebid_triggered',
      'lot_sold',
      'lot_unsold',
      'auction_completed',
      'auction_cancelled',
      'battle_started',
      'battle_round_resolved',
      'coin_reward_granted',
      'match_completed',
      'match_incomplete'
    )
  );

-- -----------------------------------------------------------------------------
-- 2. Room Creation & Lobby Config Supporting Both Pool Size and Team Limit
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_auction_room(p_payload JSONB)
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
  v_is_cpu BOOLEAN := COALESCE((p_payload ->> 'is_cpu_match')::BOOLEAN, FALSE);
  v_cpu_diff TEXT := LOWER(COALESCE(p_payload ->> 'cpu_difficulty', 'normal'));
  v_cpu_name TEXT := NULLIF(TRIM(COALESCE(p_payload ->> 'cpu_trainer_name', '')), '');

  v_budget INTEGER := COALESCE((p_payload ->> 'starting_budget')::INTEGER, 5000);
  v_bid_dur INTEGER := COALESCE((p_payload ->> 'bid_duration_seconds')::INTEGER, 20);
  v_auction_count INTEGER := COALESCE((p_payload ->> 'auction_count')::INTEGER, 10);
  v_team_size INTEGER := COALESCE((p_payload ->> 'team_size')::INTEGER, 3);
  v_first_to INTEGER := COALESCE((p_payload ->> 'battle_first_to')::INTEGER, 3);
  v_hidden_stat BOOLEAN := COALESCE((p_payload ->> 'hidden_stat_mode')::BOOLEAN, FALSE);
  v_rebid_ties BOOLEAN := COALESCE((p_payload ->> 'rebid_ties')::BOOLEAN, FALSE);
  v_coin_rewards BOOLEAN := COALESCE((p_payload ->> 'coin_rewards')::BOOLEAN, FALSE);

  v_cats TEXT[];
  v_types TEXT[];
  v_type_mode TEXT := CASE WHEN LOWER(COALESCE(p_payload ->> 'type_match_mode', 'any')) = 'all' THEN 'all' ELSE 'any' END;
  v_gens INTEGER[];
  v_min_bst INTEGER := NULLIF(TRIM(COALESCE(p_payload ->> 'power_min_bst', '')), '')::INTEGER;

  v_eligible_count INTEGER := 0;
  v_code TEXT;
  v_attempt INTEGER := 0;
  v_room public.rooms;
  v_cfg public.room_match_configs;
  v_member public.room_members;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required to create an auction room';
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
    v_room_name := CASE WHEN v_is_cpu THEN 'PokéAuction vs CPU' ELSE 'PokéAuction Arena' END;
  END IF;
  IF char_length(v_room_name) < 2 OR char_length(v_room_name) > 60 THEN
    RAISE EXCEPTION '[INVALID_ROOM_NAME] Room name must be 2–60 characters';
  END IF;

  IF v_is_cpu THEN
    IF v_cpu_diff NOT IN ('easy', 'normal', 'hard', 'expert') THEN
      RAISE EXCEPTION '[INVALID_CPU_DIFFICULTY] CPU difficulty must be easy, normal, hard, or expert';
    END IF;
    v_cpu_name := COALESCE(v_cpu_name, 'PokéBot (' || INITCAP(v_cpu_diff) || ')');
  END IF;

  IF v_bid_dur < 10 OR v_bid_dur > 120 THEN
    RAISE EXCEPTION '[INVALID_BID_TIMER] Bid timer must be 15, 20, or 30 seconds';
  END IF;
  IF v_first_to NOT IN (1, 3, 5, 7, 10) THEN
    RAISE EXCEPTION '[INVALID_BATTLE_FORMAT] Battle format must be First to 3, 5, or 10';
  END IF;
  IF v_team_size < 1 OR v_team_size > 30 THEN
    RAISE EXCEPTION '[INVALID_TEAM_SIZE] Required Pokémon per player must be between 1 and 30';
  END IF;
  IF v_auction_count < 2 OR v_auction_count > 60 THEN
    RAISE EXCEPTION '[INVALID_AUCTION_COUNT] Total auction pool must be between 2 and 60';
  END IF;
  IF v_auction_count < (v_team_size * 2) THEN
    RAISE EXCEPTION '[INVALID_TEAM_POOL] Total auction Pokémon (%) must be at least twice the required team size (% per player).',
      v_auction_count, v_team_size;
  END IF;
  IF v_budget < GREATEST(100, v_team_size * 10) OR v_budget > 100000 THEN
    RAISE EXCEPTION '[INVALID_BUDGET] Starting coins must be between % and 100,000 for % Pokémon teams.',
      GREATEST(100, v_team_size * 10), v_team_size;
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

  SELECT COUNT(*)::INTEGER INTO v_eligible_count
  FROM public._query_eligible_pokemon_ids(v_cats, v_types, v_type_mode, v_gens, v_min_bst, NULL, 'any', NULL, NULL);

  IF v_eligible_count < v_auction_count THEN
    RAISE EXCEPTION '[POOL_TOO_SMALL] Only % Pokémon match your pool filters (need at least % for this auction pool).',
      v_eligible_count, v_auction_count;
  END IF;

  LOOP
    v_attempt := v_attempt + 1;
    v_code := CASE WHEN v_is_cpu THEN 'AUC' ELSE '' END
      || UPPER(SUBSTRING(REPLACE(encode(extensions.gen_random_bytes(5), 'hex'), '0', 'X') FROM 1 FOR CASE WHEN v_is_cpu THEN 5 ELSE 6 END));
    BEGIN
      INSERT INTO public.rooms (
        room_name, invite_code, host_id, max_players, min_players, status,
        game_mode, is_cpu_match, cpu_difficulty, cpu_trainer_name, is_public, client_request_id
      ) VALUES (
        v_room_name, v_code, v_uid, 2,
        CASE WHEN v_is_cpu THEN 1 ELSE 2 END,
        'waiting', 'auction', v_is_cpu,
        CASE WHEN v_is_cpu THEN v_cpu_diff ELSE NULL END,
        CASE WHEN v_is_cpu THEN v_cpu_name ELSE NULL END,
        FALSE, v_req_id
      )
      RETURNING * INTO v_room;
      EXIT;
    EXCEPTION WHEN unique_violation THEN
      IF v_attempt >= 8 THEN
        RAISE EXCEPTION '[INVITE_COLLISION] Unable to generate unique room code; please retry';
      END IF;
    END;
  END LOOP;

  INSERT INTO public.room_members (
    room_id, player_id, role, is_ready, status, room_display_name
  ) VALUES (
    v_room.id, v_uid, 'host', TRUE, 'active', v_display_name
  )
  RETURNING * INTO v_member;

  UPDATE public.room_match_configs
  SET
    updated_by = v_uid,
    team_size = v_team_size,
    match_format = '1v1_draft',
    battle_rounds = v_first_to,
    battle_first_to = v_first_to,
    starting_budget = v_budget,
    min_starting_bid = 0,
    min_bid_increment = 1,
    bid_duration_seconds = v_bid_dur,
    late_bid_window_seconds = 0,
    late_bid_extension_seconds = 0,
    auction_count = v_auction_count,
    hidden_stat_mode = v_hidden_stat,
    rebid_ties = v_rebid_ties,
    coin_rewards = v_coin_rewards,
    filter_categories = v_cats,
    filter_types = v_types,
    type_match_mode = v_type_mode,
    filter_generations = v_gens,
    power_min_bst = v_min_bst,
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

CREATE OR REPLACE FUNCTION public.update_auction_lobby_config(
  p_room_id UUID,
  p_payload JSONB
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
  v_budget INTEGER;
  v_bid_dur INTEGER;
  v_auction_count INTEGER;
  v_team_size INTEGER;
  v_first_to INTEGER;
  v_cats TEXT[];
  v_types TEXT[];
  v_type_mode TEXT;
  v_gens INTEGER[];
  v_min_bst INTEGER;
  v_eligible_count INTEGER := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;

  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id FOR UPDATE;
  IF v_room.id IS NULL THEN
    RAISE EXCEPTION '[ROOM_NOT_FOUND] Room not found';
  END IF;
  IF v_room.host_id <> v_uid THEN
    RAISE EXCEPTION '[NOT_HOST] Only the room host can update auction settings';
  END IF;
  IF v_room.status <> 'waiting' THEN
    RAISE EXCEPTION '[ROOM_LOCKED] Auction settings cannot be changed after the match starts';
  END IF;

  SELECT * INTO v_cfg FROM public.room_match_configs WHERE room_id = p_room_id FOR UPDATE;

  v_budget := COALESCE((p_payload ->> 'starting_budget')::INTEGER, v_cfg.starting_budget);
  v_bid_dur := COALESCE((p_payload ->> 'bid_duration_seconds')::INTEGER, v_cfg.bid_duration_seconds);
  v_auction_count := COALESCE((p_payload ->> 'auction_count')::INTEGER, v_cfg.auction_count);
  v_team_size := COALESCE((p_payload ->> 'team_size')::INTEGER, v_cfg.team_size);
  v_first_to := COALESCE((p_payload ->> 'battle_first_to')::INTEGER, v_cfg.battle_first_to);

  IF v_bid_dur < 10 OR v_bid_dur > 120 THEN
    RAISE EXCEPTION '[INVALID_BID_TIMER] Bid timer must be 15, 20, or 30 seconds';
  END IF;
  IF v_first_to NOT IN (1, 3, 5, 7, 10) THEN
    RAISE EXCEPTION '[INVALID_BATTLE_FORMAT] Battle format must be First to 3, 5, or 10';
  END IF;
  IF v_team_size < 1 OR v_team_size > 30 THEN
    RAISE EXCEPTION '[INVALID_TEAM_SIZE] Required Pokémon per player must be between 1 and 30';
  END IF;
  IF v_auction_count < 2 OR v_auction_count > 60 THEN
    RAISE EXCEPTION '[INVALID_AUCTION_COUNT] Auction pool must be between 2 and 60';
  END IF;
  IF v_auction_count < (v_team_size * 2) THEN
    RAISE EXCEPTION '[INVALID_TEAM_POOL] Total auction Pokémon (%) must be at least twice the required team size (% per player).',
      v_auction_count, v_team_size;
  END IF;
  IF v_budget < GREATEST(100, v_team_size * 10) OR v_budget > 100000 THEN
    RAISE EXCEPTION '[INVALID_BUDGET] Starting coins must be at least % for % Pokémon teams.',
      GREATEST(100, v_team_size * 10), v_team_size;
  END IF;

  v_cats := CASE
    WHEN jsonb_typeof(p_payload -> 'filter_categories') = 'array' THEN
      COALESCE(ARRAY(SELECT LOWER(TRIM(x)) FROM jsonb_array_elements_text(p_payload -> 'filter_categories') x), v_cfg.filter_categories)
    ELSE v_cfg.filter_categories
  END;
  v_types := CASE
    WHEN jsonb_typeof(p_payload -> 'filter_types') = 'array' THEN
      COALESCE(ARRAY(SELECT LOWER(TRIM(x)) FROM jsonb_array_elements_text(p_payload -> 'filter_types') x), v_cfg.filter_types)
    ELSE v_cfg.filter_types
  END;
  v_type_mode := CASE
    WHEN p_payload ? 'type_match_mode' THEN
      CASE WHEN LOWER(COALESCE(p_payload ->> 'type_match_mode', 'any')) = 'all' THEN 'all' ELSE 'any' END
    ELSE v_cfg.type_match_mode
  END;
  v_gens := CASE
    WHEN jsonb_typeof(p_payload -> 'filter_generations') = 'array' THEN
      COALESCE(ARRAY(SELECT x::INTEGER FROM jsonb_array_elements_text(p_payload -> 'filter_generations') x), v_cfg.filter_generations)
    ELSE v_cfg.filter_generations
  END;
  v_min_bst := CASE
    WHEN p_payload ? 'power_min_bst' THEN NULLIF(TRIM(COALESCE(p_payload ->> 'power_min_bst', '')), '')::INTEGER
    ELSE v_cfg.power_min_bst
  END;

  SELECT COUNT(*)::INTEGER INTO v_eligible_count
  FROM public._query_eligible_pokemon_ids(v_cats, v_types, v_type_mode, v_gens, v_min_bst, NULL, 'any', NULL, NULL);

  IF v_eligible_count < v_auction_count THEN
    RAISE EXCEPTION '[POOL_TOO_SMALL] Only % Pokémon match your pool filters (need at least % for % auctions).',
      v_eligible_count, v_auction_count, v_auction_count;
  END IF;

  IF v_room.is_cpu_match AND p_payload ? 'cpu_difficulty' THEN
    UPDATE public.rooms
    SET
      cpu_difficulty = LOWER(p_payload ->> 'cpu_difficulty'),
      cpu_trainer_name = 'PokéBot (' || INITCAP(LOWER(p_payload ->> 'cpu_difficulty')) || ')'
    WHERE id = p_room_id;
  END IF;

  UPDATE public.room_match_configs
  SET
    updated_by = v_uid,
    starting_budget = v_budget,
    bid_duration_seconds = v_bid_dur,
    auction_count = v_auction_count,
    team_size = v_team_size,
    battle_first_to = v_first_to,
    battle_rounds = v_first_to,
    hidden_stat_mode = COALESCE((p_payload ->> 'hidden_stat_mode')::BOOLEAN, v_cfg.hidden_stat_mode),
    rebid_ties = COALESCE((p_payload ->> 'rebid_ties')::BOOLEAN, v_cfg.rebid_ties),
    coin_rewards = COALESCE((p_payload ->> 'coin_rewards')::BOOLEAN, v_cfg.coin_rewards),
    filter_categories = v_cats,
    filter_types = v_types,
    type_match_mode = v_type_mode,
    filter_generations = v_gens,
    power_min_bst = v_min_bst,
    filter_status = 'configured'
  WHERE room_id = p_room_id
  RETURNING * INTO v_cfg;

  RETURN v_cfg;
END;
$$;

-- -----------------------------------------------------------------------------
-- 3. CPU Sealed Bid (Never Pre-Locks at t=0; Respects Exact Team Limit)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._lock_cpu_sealed_bid_locked(
  p_lot_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := clock_timestamp();
  v_lot public.auction_lots;
  v_session public.auction_sessions;
  v_room public.rooms;
  v_cpu_wallet public.player_wallets;
  v_bst INTEGER := 420;
  v_remaining_slots INTEGER;
  v_avg_slice INTEGER;
  v_ratio NUMERIC;
  v_jitter NUMERIC;
  v_bid_amt INTEGER;
  v_existing UUID;
BEGIN
  SELECT * INTO v_lot FROM public.auction_lots WHERE id = p_lot_id;
  IF v_lot.id IS NULL OR v_lot.status <> 'active' THEN
    RETURN;
  END IF;

  SELECT * INTO v_session FROM public.auction_sessions WHERE id = v_lot.auction_session_id;
  SELECT * INTO v_room FROM public.rooms WHERE id = v_lot.room_id;
  IF NOT COALESCE(v_room.is_cpu_match, FALSE) THEN
    RETURN;
  END IF;

  SELECT id INTO v_existing FROM public.auction_sealed_bids
  WHERE lot_id = v_lot.id AND rebid_round = v_lot.rebid_round AND is_cpu = TRUE;
  IF v_existing IS NOT NULL THEN
    RETURN;
  END IF;

  SELECT * INTO v_cpu_wallet FROM public.player_wallets
  WHERE auction_session_id = v_session.id AND is_cpu = TRUE FOR UPDATE;
  IF v_cpu_wallet.id IS NULL THEN
    RETURN;
  END IF;

  -- Strictly stop CPU from bidding once its required team limit is reached
  IF v_cpu_wallet.pokemon_count >= v_session.max_pokemon_per_player THEN
    RETURN;
  END IF;

  v_remaining_slots := GREATEST(1, v_session.max_pokemon_per_player - v_cpu_wallet.pokemon_count);

  IF v_cpu_wallet.available_balance <= 0 THEN
    v_bid_amt := 0;
  ELSE
    SELECT COALESCE(base_stat_total, 420) INTO v_bst FROM public.pokemon WHERE id = v_lot.pokemon_id;
    v_avg_slice := GREATEST(1, FLOOR(v_cpu_wallet.available_balance::NUMERIC / v_remaining_slots)::INTEGER);

    v_ratio := GREATEST(0.25, LEAST(1.75, (v_bst - 220.0) / 360.0));
    v_jitter := 0.72 + ((abs(hashtext(v_lot.id::TEXT || ':' || v_lot.rebid_round::TEXT)) % 56) / 100.0);

    IF v_room.cpu_difficulty = 'easy' THEN
      IF v_bst < 360 AND (abs(hashtext(v_lot.id::TEXT)) % 10) < 3 THEN
        v_bid_amt := 0;
      ELSE
        v_bid_amt := FLOOR(v_avg_slice * 0.55 * v_ratio * v_jitter)::INTEGER;
      END IF;
    ELSIF v_room.cpu_difficulty IN ('hard', 'expert') THEN
      v_bid_amt := FLOOR(v_avg_slice * 1.05 * v_ratio * v_jitter)::INTEGER;
      IF v_bst >= 580 THEN
        v_bid_amt := GREATEST(v_bid_amt, FLOOR(v_cpu_wallet.available_balance * 0.25)::INTEGER);
      END IF;
    ELSE
      v_bid_amt := FLOOR(v_avg_slice * 0.80 * v_ratio * v_jitter)::INTEGER;
    END IF;

    -- Ensure CPU bids at least 1 when needing remaining slots near end of pool
    IF (COALESCE(v_session.auction_count, 10) - COALESCE(v_session.current_lot_index, 1) + 1) <= v_remaining_slots THEN
      v_bid_amt := GREATEST(1, v_bid_amt);
    END IF;

    v_bid_amt := GREATEST(0, LEAST(v_cpu_wallet.available_balance, v_bid_amt));
  END IF;

  INSERT INTO public.auction_sealed_bids (
    room_id, auction_session_id, lot_id, rebid_round, player_id, is_cpu, amount, revealed, locked_at
  ) VALUES (
    v_lot.room_id, v_session.id, v_lot.id, v_lot.rebid_round, NULL, TRUE, v_bid_amt, FALSE, v_now
  )
  ON CONFLICT DO NOTHING;
END;
$$;

-- -----------------------------------------------------------------------------
-- 4. Atomic Lot Resolution (Tracks Explicit Submissions & Enforces Team Limits)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._resolve_sealed_lot_locked(
  p_lot_id UUID
)
RETURNS public.auction_lots
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := clock_timestamp();
  v_lot public.auction_lots;
  v_session public.auction_sessions;
  v_room public.rooms;
  v_wallet_a public.player_wallets;
  v_wallet_b public.player_wallets;
  v_bid_rec_a public.auction_sealed_bids;
  v_bid_rec_b public.auction_sealed_bids;
  v_a_sub BOOLEAN := FALSE;
  v_b_sub BOOLEAN := FALSE;
  v_a_full BOOLEAN := FALSE;
  v_b_full BOOLEAN := FALSE;
  v_bid_a INTEGER := 0;
  v_bid_b INTEGER := 0;
  v_poke_name TEXT;
  v_win_wallet public.player_wallets;
  v_win_bid INTEGER := 0;
  v_win_side TEXT;
  v_new_balance INTEGER;
  v_new_spent INTEGER;
  v_new_count INTEGER;
  v_next_rebid INTEGER;
  v_new_a_full BOOLEAN;
  v_new_b_full BOOLEAN;
BEGIN
  SELECT * INTO v_lot FROM public.auction_lots WHERE id = p_lot_id FOR UPDATE;
  IF v_lot.id IS NULL THEN
    RAISE EXCEPTION '[LOT_NOT_FOUND] Auction lot not found';
  END IF;
  IF v_lot.status <> 'active' THEN
    RETURN v_lot;
  END IF;

  SELECT * INTO v_session FROM public.auction_sessions WHERE id = v_lot.auction_session_id FOR UPDATE;
  SELECT * INTO v_room FROM public.rooms WHERE id = v_lot.room_id;
  SELECT display_name INTO v_poke_name FROM public.pokemon WHERE id = v_lot.pokemon_id;

  SELECT * INTO v_wallet_a FROM public.player_wallets
  WHERE auction_session_id = v_session.id AND player_id = v_room.host_id AND is_cpu = FALSE FOR UPDATE;

  IF v_room.is_cpu_match THEN
    SELECT * INTO v_wallet_b FROM public.player_wallets
    WHERE auction_session_id = v_session.id AND is_cpu = TRUE FOR UPDATE;
  ELSE
    SELECT * INTO v_wallet_b FROM public.player_wallets
    WHERE auction_session_id = v_session.id AND player_id <> v_room.host_id AND is_cpu = FALSE
    ORDER BY created_at ASC LIMIT 1 FOR UPDATE;
  END IF;

  v_a_full := (v_wallet_a.pokemon_count >= v_session.max_pokemon_per_player);
  v_b_full := (v_wallet_b.pokemon_count >= v_session.max_pokemon_per_player);

  SELECT * INTO v_bid_rec_a FROM public.auction_sealed_bids
  WHERE lot_id = v_lot.id AND rebid_round = v_lot.rebid_round AND player_id = v_wallet_a.player_id;

  IF v_wallet_b.is_cpu THEN
    SELECT * INTO v_bid_rec_b FROM public.auction_sealed_bids
    WHERE lot_id = v_lot.id AND rebid_round = v_lot.rebid_round AND is_cpu = TRUE;
  ELSE
    SELECT * INTO v_bid_rec_b FROM public.auction_sealed_bids
    WHERE lot_id = v_lot.id AND rebid_round = v_lot.rebid_round AND player_id = v_wallet_b.player_id;
  END IF;

  v_a_sub := (v_bid_rec_a.id IS NOT NULL) AND NOT v_a_full;
  v_b_sub := (v_bid_rec_b.id IS NOT NULL) AND NOT v_b_full;
  v_bid_a := CASE WHEN v_a_sub THEN LEAST(v_bid_rec_a.amount, v_wallet_a.available_balance) ELSE 0 END;
  v_bid_b := CASE WHEN v_b_sub THEN LEAST(v_bid_rec_b.amount, v_wallet_b.available_balance) ELSE 0 END;

  UPDATE public.auction_sealed_bids
  SET revealed = TRUE
  WHERE lot_id = v_lot.id AND rebid_round = v_lot.rebid_round;

  -- Case 1: Neither eligible trainer submitted a bid -> Unsold (Timed Out)
  IF NOT v_a_sub AND NOT v_b_sub THEN
    UPDATE public.auction_lots
    SET
      status = 'unsold',
      settled_at = v_now,
      final_price = 0,
      tie_resolution = 'timed_out_no_bids',
      reveal_data = jsonb_build_object(
        'outcome', 'unsold',
        'tie_resolution', 'timed_out_no_bids',
        'bid_a', NULL,
        'bid_b', NULL,
        'bid_a_submitted', FALSE,
        'bid_b_submitted', FALSE,
        'a_team_full', v_a_full,
        'b_team_full', v_b_full,
        'winner_side', NULL,
        'pokemon_name', v_poke_name
      )
    WHERE id = v_lot.id
    RETURNING * INTO v_lot;

    INSERT INTO public.auction_events (room_id, auction_session_id, lot_id, event_type, payload)
    VALUES (v_lot.room_id, v_session.id, v_lot.id, 'lot_unsold', v_lot.reveal_data);
    RETURN v_lot;
  END IF;

  -- Case 2: Both zero or single eligible trainer bid 0 while other did not submit
  IF v_bid_a = 0 AND v_bid_b = 0 THEN
    UPDATE public.auction_lots
    SET
      status = 'unsold',
      settled_at = v_now,
      final_price = 0,
      tie_resolution = 'both_zero',
      reveal_data = jsonb_build_object(
        'outcome', 'unsold',
        'tie_resolution', 'both_zero',
        'bid_a', CASE WHEN v_a_sub THEN 0 ELSE NULL END,
        'bid_b', CASE WHEN v_b_sub THEN 0 ELSE NULL END,
        'bid_a_submitted', v_a_sub,
        'bid_b_submitted', v_b_sub,
        'a_team_full', v_a_full,
        'b_team_full', v_b_full,
        'winner_side', NULL,
        'pokemon_name', v_poke_name
      )
    WHERE id = v_lot.id
    RETURNING * INTO v_lot;

    INSERT INTO public.auction_events (room_id, auction_session_id, lot_id, event_type, payload)
    VALUES (v_lot.room_id, v_session.id, v_lot.id, 'lot_unsold', v_lot.reveal_data);
    RETURN v_lot;
  END IF;

  -- Case 3: Both eligible sides submitted identical positive bid
  IF v_a_sub AND v_b_sub AND v_bid_a = v_bid_b THEN
    IF COALESCE(v_session.rebid_ties, FALSE) AND v_lot.rebid_round < 2 THEN
      v_next_rebid := v_lot.rebid_round + 1;
      UPDATE public.auction_lots
      SET
        rebid_round = v_next_rebid,
        expires_at = v_now + make_interval(secs => COALESCE(v_session.lot_duration_seconds, 20)),
        tie_resolution = 'rebid_triggered',
        reveal_data = jsonb_build_object(
          'outcome', 'rebid',
          'tie_amount', v_bid_a,
          'bid_a', v_bid_a,
          'bid_b', v_bid_b,
          'bid_a_submitted', TRUE,
          'bid_b_submitted', TRUE,
          'rebid_round', v_next_rebid,
          'pokemon_name', v_poke_name
        )
      WHERE id = v_lot.id
      RETURNING * INTO v_lot;

      INSERT INTO public.auction_events (room_id, auction_session_id, lot_id, event_type, payload)
      VALUES (v_lot.room_id, v_session.id, v_lot.id, 'lot_rebid_triggered', v_lot.reveal_data);
      RETURN v_lot;
    ELSE
      UPDATE public.auction_lots
      SET
        status = 'unsold',
        settled_at = v_now,
        final_price = 0,
        tie_resolution = 'skipped_tie',
        reveal_data = jsonb_build_object(
          'outcome', 'unsold',
          'tie_resolution', 'skipped_tie',
          'tie_amount', v_bid_a,
          'bid_a', v_bid_a,
          'bid_b', v_bid_b,
          'bid_a_submitted', TRUE,
          'bid_b_submitted', TRUE,
          'a_team_full', v_a_full,
          'b_team_full', v_b_full,
          'winner_side', NULL,
          'pokemon_name', v_poke_name
        )
      WHERE id = v_lot.id
      RETURNING * INTO v_lot;

      INSERT INTO public.auction_events (room_id, auction_session_id, lot_id, event_type, payload)
      VALUES (v_lot.room_id, v_session.id, v_lot.id, 'lot_unsold', v_lot.reveal_data);
      RETURN v_lot;
    END IF;
  END IF;

  -- Case 4: Clear Eligible Winner
  IF v_bid_a > v_bid_b AND NOT v_a_full THEN
    v_win_side := 'A';
    v_win_wallet := v_wallet_a;
    v_win_bid := v_bid_a;
  ELSIF v_bid_b > v_bid_a AND NOT v_b_full THEN
    v_win_side := 'B';
    v_win_wallet := v_wallet_b;
    v_win_bid := v_bid_b;
  ELSE
    RAISE EXCEPTION '[TEAM_FULL] Cannot assign lot to an already-full team';
  END IF;

  v_new_balance := v_win_wallet.available_balance - v_win_bid;
  v_new_spent := v_win_wallet.spent_balance + v_win_bid;
  v_new_count := v_win_wallet.pokemon_count + 1;

  UPDATE public.player_wallets
  SET
    available_balance = v_new_balance,
    spent_balance = v_new_spent,
    pokemon_count = v_new_count
  WHERE id = v_win_wallet.id;

  INSERT INTO public.wallet_transactions (
    room_id, auction_session_id, wallet_id, player_id, is_cpu, lot_id,
    transaction_type, amount, previous_balance, new_balance, note
  ) VALUES (
    v_lot.room_id, v_session.id, v_win_wallet.id, v_win_wallet.player_id, COALESCE(v_win_wallet.is_cpu, FALSE), v_lot.id,
    'lot_settlement_debit', -v_win_bid, v_win_wallet.available_balance, v_new_balance,
    format('Won %s (Lot #%s) for %s coins', v_poke_name, v_lot.lot_number, v_win_bid)
  );

  INSERT INTO public.player_pokemon_ownership (
    room_id, auction_session_id, lot_id, owner_id, is_cpu, pokemon_id, purchase_price, acquired_at
  ) VALUES (
    v_lot.room_id, v_session.id, v_lot.id, v_win_wallet.player_id, COALESCE(v_win_wallet.is_cpu, FALSE),
    v_lot.pokemon_id, v_win_bid, v_now
  )
  ON CONFLICT DO NOTHING;

  v_new_a_full := (CASE WHEN v_win_side = 'A' THEN v_new_count ELSE v_wallet_a.pokemon_count END) >= v_session.max_pokemon_per_player;
  v_new_b_full := (CASE WHEN v_win_side = 'B' THEN v_new_count ELSE v_wallet_b.pokemon_count END) >= v_session.max_pokemon_per_player;

  UPDATE public.auction_lots
  SET
    status = 'sold',
    settled_at = v_now,
    winner_id = v_win_wallet.player_id,
    winner_is_cpu = COALESCE(v_win_wallet.is_cpu, FALSE),
    highest_bidder_id = v_win_wallet.player_id,
    highest_bidder_is_cpu = COALESCE(v_win_wallet.is_cpu, FALSE),
    current_bid = v_win_bid,
    final_price = v_win_bid,
    tie_resolution = 'sold',
    reveal_data = jsonb_build_object(
      'outcome', 'sold',
      'winner_side', v_win_side,
      'winner_id', v_win_wallet.player_id,
      'winner_is_cpu', COALESCE(v_win_wallet.is_cpu, FALSE),
      'bid_a', CASE WHEN v_a_sub THEN v_bid_a ELSE NULL END,
      'bid_b', CASE WHEN v_b_sub THEN v_bid_b ELSE NULL END,
      'bid_a_submitted', v_a_sub,
      'bid_b_submitted', v_b_sub,
      'a_team_full', v_a_full,
      'b_team_full', v_b_full,
      'both_teams_full', (v_new_a_full AND v_new_b_full),
      'final_price', v_win_bid,
      'pokemon_name', v_poke_name
    )
  WHERE id = v_lot.id
  RETURNING * INTO v_lot;

  INSERT INTO public.auction_events (room_id, auction_session_id, lot_id, actor_id, event_type, payload)
  VALUES (v_lot.room_id, v_session.id, v_lot.id, v_win_wallet.player_id, 'lot_sold', v_lot.reveal_data);

  RETURN v_lot;
END;
$$;

-- -----------------------------------------------------------------------------
-- 5. Start Match (Never Pre-Locks CPU; Enforces Exact Configured Team Limit)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.start_sealed_auction_match(p_room_id UUID)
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
  v_pool_ids INTEGER[];
  v_sequence INTEGER[];
  v_budget INTEGER;
  v_auction_count INTEGER;
  v_team_size INTEGER;
  v_bid_dur INTEGER;
  v_first_to INTEGER;
  v_session public.auction_sessions;
  v_member RECORD;
  v_wallet public.player_wallets;
  v_cpu_wallet public.player_wallets;
  v_lot public.auction_lots;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;

  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id FOR UPDATE;
  IF v_room.id IS NULL THEN
    RAISE EXCEPTION '[ROOM_NOT_FOUND] Room not found';
  END IF;
  IF v_room.host_id <> v_uid THEN
    RAISE EXCEPTION '[NOT_HOST] Only the room host can start the match';
  END IF;
  IF NOT public.is_room_status_active(v_room.status) THEN
    RAISE EXCEPTION '[INVALID_ROOM_STATUS] Room is not active (%)', v_room.status;
  END IF;

  SELECT * INTO v_existing FROM public.auction_sessions WHERE room_id = p_room_id;
  IF v_existing.id IS NOT NULL THEN
    RETURN v_existing;
  END IF;

  SELECT COUNT(*)::INTEGER INTO v_active_count
  FROM public.room_members WHERE room_id = p_room_id AND status = 'active';
  IF NOT v_room.is_cpu_match AND v_active_count < 2 THEN
    RAISE EXCEPTION '[MIN_PLAYERS] Wait for another player to join before starting';
  END IF;

  SELECT * INTO v_cfg FROM public.room_match_configs WHERE room_id = p_room_id;
  v_budget := COALESCE(v_cfg.starting_budget, 5000);
  v_auction_count := COALESCE(v_cfg.auction_count, 10);
  v_team_size := LEAST(30, GREATEST(1, COALESCE(v_cfg.team_size, 3)));
  v_bid_dur := COALESCE(v_cfg.bid_duration_seconds, 20);
  v_first_to := COALESCE(v_cfg.battle_first_to, 3);

  IF v_auction_count < (v_team_size * 2) THEN
    RAISE EXCEPTION '[INVALID_TEAM_POOL] Total auction pool (%) must be at least twice team size (%).',
      v_auction_count, v_team_size;
  END IF;

  SELECT ARRAY(
    SELECT pokemon_id
    FROM public._query_eligible_pokemon_ids(
      v_cfg.filter_categories,
      v_cfg.filter_types,
      v_cfg.type_match_mode,
      v_cfg.filter_generations,
      v_cfg.power_min_bst,
      NULL, 'any', NULL, NULL
    )
    ORDER BY random()
  ) INTO v_pool_ids;

  IF COALESCE(array_length(v_pool_ids, 1), 0) < v_auction_count THEN
    RAISE EXCEPTION '[POOL_TOO_SMALL] Only % Pokémon match the selected pool filters (need %)',
      COALESCE(array_length(v_pool_ids, 1), 0), v_auction_count;
  END IF;

  v_sequence := v_pool_ids[1:v_auction_count];

  INSERT INTO public.auction_sessions (
    room_id, host_id, status, auction_mode_variant, phase,
    starting_balance, max_pokemon_per_player, min_starting_bid, min_bid_increment,
    lot_duration_seconds, late_bid_window_seconds, late_bid_extension_seconds,
    auction_count, current_lot_index, hidden_stat_mode, rebid_ties, coin_rewards, battle_first_to,
    selection_mode, eligible_pokemon_ids, randomized_sequence, current_sequence_index, total_pool_count,
    config_snapshot, started_at
  ) VALUES (
    p_room_id, v_uid, 'active', 'sealed', 'auction',
    v_budget, v_team_size, 0, 1,
    v_bid_dur, 0, 0,
    v_auction_count, 1,
    COALESCE(v_cfg.hidden_stat_mode, FALSE),
    COALESCE(v_cfg.rebid_ties, FALSE),
    COALESCE(v_cfg.coin_rewards, FALSE),
    v_first_to,
    'random', v_pool_ids, v_sequence, 1, array_length(v_pool_ids, 1),
    jsonb_build_object(
      'starting_budget', v_budget,
      'auction_count', v_auction_count,
      'team_size', v_team_size,
      'bid_duration_seconds', v_bid_dur,
      'battle_first_to', v_first_to,
      'hidden_stat_mode', COALESCE(v_cfg.hidden_stat_mode, FALSE),
      'rebid_ties', COALESCE(v_cfg.rebid_ties, FALSE),
      'coin_rewards', COALESCE(v_cfg.coin_rewards, FALSE),
      'is_cpu_match', v_room.is_cpu_match,
      'cpu_difficulty', v_room.cpu_difficulty
    ),
    v_now
  )
  RETURNING * INTO v_session;

  FOR v_member IN
    SELECT player_id FROM public.room_members
    WHERE room_id = p_room_id AND status = 'active'
    ORDER BY joined_at ASC
  LOOP
    INSERT INTO public.player_wallets (
      room_id, auction_session_id, player_id, is_cpu, initial_balance, available_balance, spent_balance, bonus_earned, pokemon_count
    ) VALUES (
      p_room_id, v_session.id, v_member.player_id, FALSE, v_budget, v_budget, 0, 0, 0
    )
    RETURNING * INTO v_wallet;

    INSERT INTO public.wallet_transactions (
      room_id, auction_session_id, wallet_id, player_id, is_cpu, lot_id,
      transaction_type, amount, previous_balance, new_balance, note
    ) VALUES (
      p_room_id, v_session.id, v_wallet.id, v_member.player_id, FALSE, NULL,
      'initial_allocation', v_budget, 0, v_budget,
      format('Starting auction budget (%s coins)', v_budget)
    );
  END LOOP;

  IF v_room.is_cpu_match THEN
    INSERT INTO public.player_wallets (
      room_id, auction_session_id, player_id, is_cpu, cpu_label, initial_balance, available_balance, spent_balance, bonus_earned, pokemon_count
    ) VALUES (
      p_room_id, v_session.id, NULL, TRUE, COALESCE(v_room.cpu_trainer_name, 'PokéBot'), v_budget, v_budget, 0, 0, 0
    )
    RETURNING * INTO v_cpu_wallet;

    INSERT INTO public.wallet_transactions (
      room_id, auction_session_id, wallet_id, player_id, is_cpu, lot_id,
      transaction_type, amount, previous_balance, new_balance, note
    ) VALUES (
      p_room_id, v_session.id, v_cpu_wallet.id, NULL, TRUE, NULL,
      'initial_allocation', v_budget, 0, v_budget,
      format('Starting CPU auction budget (%s coins)', v_budget)
    );
  END IF;

  -- Open Lot #1 cleanly with BOTH players NOT_SUBMITTED (CPU locks later via trigger/bid)
  INSERT INTO public.auction_lots (
    room_id, auction_session_id, lot_number, auction_round_number, pokemon_id, nominated_by,
    starting_price, current_bid, status, started_at, expires_at, rebid_round
  ) VALUES (
    p_room_id, v_session.id, 1, 1, v_sequence[1], v_uid,
    0, 0, 'active', v_now, v_now + make_interval(secs => v_bid_dur), 0
  )
  RETURNING * INTO v_lot;

  UPDATE public.rooms
  SET status = 'in_auction', game_mode = 'auction', started_at = COALESCE(started_at, v_now)
  WHERE id = p_room_id;

  INSERT INTO public.auction_events (room_id, auction_session_id, lot_id, actor_id, event_type, payload)
  VALUES (p_room_id, v_session.id, v_lot.id, v_uid, 'auction_started', v_session.config_snapshot);

  RETURN v_session;
END;
$$;

-- -----------------------------------------------------------------------------
-- 6. Delayed CPU Bid RPC + Strict Human Sealed Bid RPC + Advance With Checks
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.trigger_cpu_auction_bid(p_lot_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_lot public.auction_lots;
  v_session public.auction_sessions;
  v_room public.rooms;
  v_human_wallet public.player_wallets;
  v_cpu_wallet public.player_wallets;
  v_human_locked BOOLEAN := FALSE;
  v_cpu_locked BOOLEAN := FALSE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;

  SELECT * INTO v_lot FROM public.auction_lots WHERE id = p_lot_id FOR UPDATE;
  IF v_lot.id IS NULL OR v_lot.status <> 'active' THEN
    RETURN jsonb_build_object('acted', FALSE, 'reason', 'lot_inactive');
  END IF;
  IF NOT public.is_active_room_member(v_lot.room_id, v_uid) THEN
    RAISE EXCEPTION '[FORBIDDEN] Only room members may invoke CPU bidding';
  END IF;

  SELECT * INTO v_room FROM public.rooms WHERE id = v_lot.room_id;
  IF NOT COALESCE(v_room.is_cpu_match, FALSE) THEN
    RETURN jsonb_build_object('acted', FALSE, 'reason', 'not_cpu');
  END IF;

  SELECT * INTO v_session FROM public.auction_sessions WHERE id = v_lot.auction_session_id FOR UPDATE;
  SELECT * INTO v_human_wallet FROM public.player_wallets
  WHERE auction_session_id = v_session.id AND is_cpu = FALSE LIMIT 1;
  SELECT * INTO v_cpu_wallet FROM public.player_wallets
  WHERE auction_session_id = v_session.id AND is_cpu = TRUE LIMIT 1;

  IF v_cpu_wallet.pokemon_count < v_session.max_pokemon_per_player THEN
    PERFORM public._lock_cpu_sealed_bid_locked(v_lot.id);
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.auction_sealed_bids
    WHERE lot_id = v_lot.id AND rebid_round = v_lot.rebid_round AND is_cpu = FALSE
  ) INTO v_human_locked;
  SELECT EXISTS (
    SELECT 1 FROM public.auction_sealed_bids
    WHERE lot_id = v_lot.id AND rebid_round = v_lot.rebid_round AND is_cpu = TRUE
  ) INTO v_cpu_locked;

  -- If human team is already full and CPU locked, or both locked -> resolve immediately
  IF ((v_human_wallet.pokemon_count >= v_session.max_pokemon_per_player) AND v_cpu_locked)
     OR (v_human_locked AND v_cpu_locked) THEN
    v_lot := public._resolve_sealed_lot_locked(v_lot.id);
  END IF;

  RETURN jsonb_build_object('acted', TRUE, 'lot', row_to_json(v_lot));
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_sealed_bid(
  p_lot_id UUID,
  p_amount INTEGER,
  p_client_request_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := clock_timestamp();
  v_lot public.auction_lots;
  v_session public.auction_sessions;
  v_room public.rooms;
  v_wallet public.player_wallets;
  v_opp_wallet public.player_wallets;
  v_existing public.auction_sealed_bids;
  v_opp_locked BOOLEAN := FALSE;
  v_opp_full BOOLEAN := FALSE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;

  SELECT * INTO v_lot FROM public.auction_lots WHERE id = p_lot_id FOR UPDATE;
  IF v_lot.id IS NULL THEN
    RAISE EXCEPTION '[LOT_NOT_FOUND] Auction lot not found';
  END IF;

  SELECT * INTO v_session FROM public.auction_sessions WHERE id = v_lot.auction_session_id FOR UPDATE;
  SELECT * INTO v_room FROM public.rooms WHERE id = v_lot.room_id;

  IF NOT public.is_active_room_member(v_lot.room_id, v_uid) THEN
    RAISE EXCEPTION '[FORBIDDEN] Only active room members may submit bids';
  END IF;
  IF v_lot.status <> 'active' THEN
    RAISE EXCEPTION '[LOT_CLOSED] Bidding is already closed for this lot';
  END IF;
  IF v_now >= v_lot.expires_at THEN
    v_lot := public._resolve_sealed_lot_locked(v_lot.id);
    RETURN jsonb_build_object('locked', FALSE, 'expired_and_settled', TRUE, 'lot', row_to_json(v_lot));
  END IF;

  IF p_client_request_id IS NOT NULL THEN
    SELECT * INTO v_existing FROM public.auction_sealed_bids
    WHERE lot_id = v_lot.id AND rebid_round = v_lot.rebid_round AND player_id = v_uid AND client_request_id = p_client_request_id;
    IF v_existing.id IS NOT NULL THEN
      RETURN jsonb_build_object('locked', TRUE, 'idempotent_replay', TRUE, 'lot', row_to_json(v_lot));
    END IF;
  END IF;

  SELECT * INTO v_wallet FROM public.player_wallets
  WHERE auction_session_id = v_session.id AND player_id = v_uid AND is_cpu = FALSE FOR UPDATE;
  IF v_wallet.id IS NULL THEN
    RAISE EXCEPTION '[WALLET_NOT_FOUND] Player wallet not found';
  END IF;
  IF v_wallet.pokemon_count >= v_session.max_pokemon_per_player THEN
    RAISE EXCEPTION '[TEAM_FULL] Your team is full (% / % Pokémon). You cannot bid on extra lots.',
      v_wallet.pokemon_count, v_session.max_pokemon_per_player;
  END IF;
  IF p_amount IS NULL OR p_amount < 0 OR p_amount > v_wallet.available_balance THEN
    RAISE EXCEPTION '[INVALID_BID] Bid must be between 0 and % coins', v_wallet.available_balance;
  END IF;

  SELECT * INTO v_existing FROM public.auction_sealed_bids
  WHERE lot_id = v_lot.id AND rebid_round = v_lot.rebid_round AND player_id = v_uid;
  IF v_existing.id IS NOT NULL THEN
    RAISE EXCEPTION '[ALREADY_LOCKED] You have already locked your bid for this round';
  END IF;

  INSERT INTO public.auction_sealed_bids (
    room_id, auction_session_id, lot_id, rebid_round, player_id, is_cpu, amount, revealed, client_request_id, locked_at
  ) VALUES (
    v_lot.room_id, v_session.id, v_lot.id, v_lot.rebid_round, v_uid, FALSE, p_amount, FALSE, p_client_request_id, v_now
  );

  INSERT INTO public.auction_events (room_id, auction_session_id, lot_id, actor_id, event_type, payload)
  VALUES (v_lot.room_id, v_session.id, v_lot.id, v_uid, 'sealed_bid_locked',
    jsonb_build_object('rebid_round', v_lot.rebid_round));

  SELECT * INTO v_opp_wallet FROM public.player_wallets
  WHERE auction_session_id = v_session.id
    AND (is_cpu = TRUE OR (player_id IS NOT NULL AND player_id <> v_uid))
  LIMIT 1;

  v_opp_full := (v_opp_wallet.id IS NOT NULL AND v_opp_wallet.pokemon_count >= v_session.max_pokemon_per_player);

  IF v_room.is_cpu_match AND NOT v_opp_full THEN
    PERFORM public._lock_cpu_sealed_bid_locked(v_lot.id);
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.auction_sealed_bids
    WHERE lot_id = v_lot.id AND rebid_round = v_lot.rebid_round
      AND (is_cpu = TRUE OR player_id <> v_uid)
  ) INTO v_opp_locked;

  IF v_opp_full OR v_opp_locked THEN
    v_lot := public._resolve_sealed_lot_locked(v_lot.id);
  END IF;

  RETURN jsonb_build_object('locked', TRUE, 'lot', row_to_json(v_lot));
END;
$$;

CREATE OR REPLACE FUNCTION public.advance_sealed_auction(p_room_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := clock_timestamp();
  v_room public.rooms;
  v_session public.auction_sessions;
  v_active_lot public.auction_lots;
  v_next_index INTEGER;
  v_next_pokemon INTEGER;
  v_next_lot public.auction_lots;
  v_min_owned INTEGER := 0;
  v_max_owned INTEGER := 0;
  v_req_team INTEGER := 3;
  v_host_id UUID;
  v_guest_id UUID;
  v_round public.auction_battle_rounds;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;
  IF NOT public.is_active_room_member(p_room_id, v_uid) THEN
    RAISE EXCEPTION '[FORBIDDEN] Only room members may advance the auction';
  END IF;

  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id;
  SELECT * INTO v_session FROM public.auction_sessions WHERE room_id = p_room_id FOR UPDATE;
  IF v_session.id IS NULL THEN
    RAISE EXCEPTION '[SESSION_NOT_FOUND] Auction session not found';
  END IF;

  IF v_session.phase <> 'auction' THEN
    RETURN jsonb_build_object('phase', v_session.phase, 'already_advanced', TRUE);
  END IF;

  SELECT * INTO v_active_lot FROM public.auction_lots
  WHERE auction_session_id = v_session.id AND status = 'active' LIMIT 1;
  IF v_active_lot.id IS NOT NULL THEN
    IF v_active_lot.lot_number > v_session.current_lot_index THEN
      RETURN jsonb_build_object('phase', 'auction', 'lot', row_to_json(v_active_lot), 'idempotent', TRUE);
    END IF;
    IF v_now >= v_active_lot.expires_at THEN
      PERFORM public._resolve_sealed_lot_locked(v_active_lot.id);
    ELSE
      RAISE EXCEPTION '[LOT_IN_PROGRESS] Finish the current auction lot before advancing';
    END IF;
  END IF;

  v_req_team := COALESCE(v_session.max_pokemon_per_player, 3);
  SELECT COALESCE(MIN(pokemon_count), 0), COALESCE(MAX(pokemon_count), 0)
  INTO v_min_owned, v_max_owned
  FROM public.player_wallets
  WHERE auction_session_id = v_session.id;

  -- Rule 1: Both teams reached exact configured team limit -> transition immediately to Battle!
  IF v_min_owned >= v_req_team THEN
    v_host_id := v_room.host_id;
    IF NOT COALESCE(v_room.is_cpu_match, FALSE) THEN
      SELECT player_id INTO v_guest_id FROM public.room_members
      WHERE room_id = p_room_id AND status = 'active' AND player_id <> v_host_id
      ORDER BY joined_at ASC LIMIT 1;
    END IF;

    UPDATE public.auction_sessions
    SET phase = 'battle'
    WHERE id = v_session.id;

    INSERT INTO public.auction_battle_rounds (
      room_id, auction_session_id, round_number, status, selection_deadline,
      side_a_player_id, side_b_player_id, side_b_is_cpu
    ) VALUES (
      p_room_id, v_session.id, 1, 'selecting', v_now + INTERVAL '30 seconds',
      v_host_id, v_guest_id, COALESCE(v_room.is_cpu_match, FALSE)
    )
    ON CONFLICT (auction_session_id, round_number) DO NOTHING
    RETURNING * INTO v_round;

    INSERT INTO public.auction_events (room_id, auction_session_id, actor_id, event_type, payload)
    VALUES (p_room_id, v_session.id, v_uid, 'battle_started', jsonb_build_object('round_number', 1));

    RETURN jsonb_build_object('phase', 'battle', 'battle_round', row_to_json(v_round));
  END IF;

  -- Rule 2: More lots available in pool -> open next lot (neither player locked yet)
  v_next_index := COALESCE(v_session.current_lot_index, 0) + 1;
  IF v_next_index <= COALESCE(v_session.auction_count, 10)
     AND v_next_index <= COALESCE(array_length(v_session.randomized_sequence, 1), 0) THEN
    v_next_pokemon := v_session.randomized_sequence[v_next_index];

    INSERT INTO public.auction_lots (
      room_id, auction_session_id, lot_number, auction_round_number, pokemon_id, nominated_by,
      starting_price, current_bid, status, started_at, expires_at, rebid_round
    ) VALUES (
      p_room_id, v_session.id, v_next_index, v_next_index, v_next_pokemon, v_uid,
      0, 0, 'active', v_now, v_now + make_interval(secs => COALESCE(v_session.lot_duration_seconds, 20)), 0
    )
    RETURNING * INTO v_next_lot;

    UPDATE public.auction_sessions
    SET current_lot_index = v_next_index, current_sequence_index = v_next_index
    WHERE id = v_session.id;

    RETURN jsonb_build_object('phase', 'auction', 'lot', row_to_json(v_next_lot));
  END IF;

  -- Rule 3: Pool exhausted without both teams reaching required team size -> INCOMPLETE MATCH (No Battle)
  UPDATE public.auction_sessions
  SET
    phase = 'incomplete',
    status = 'incomplete',
    ended_at = v_now,
    incomplete_reason = format(
      'The %s-Pokémon auction pool ended before both trainers collected %s Pokémon each.',
      COALESCE(v_session.auction_count, 10),
      v_req_team
    )
  WHERE id = v_session.id;

  UPDATE public.rooms
  SET status = 'completed', completed_at = COALESCE(completed_at, v_now)
  WHERE id = p_room_id AND status NOT IN ('closed', 'cancelled');

  INSERT INTO public.auction_events (room_id, auction_session_id, actor_id, event_type, payload)
  VALUES (p_room_id, v_session.id, v_uid, 'match_incomplete',
    jsonb_build_object('required_team_size', v_req_team, 'min_owned', v_min_owned, 'max_owned', v_max_owned));

  RETURN jsonb_build_object('phase', 'incomplete', 'incomplete', TRUE);
END;
$$;

-- -----------------------------------------------------------------------------
-- 7. Update get_sealed_auction_state & rematch_auction_session
--    (Returns true NULL instead of {id: null} + explicit NOT_SUBMITTED / LOCKED)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_sealed_auction_state(p_room_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.rooms;
  v_cfg public.room_match_configs;
  v_session public.auction_sessions;
  v_active_lot public.auction_lots;
  v_my_bid public.auction_sealed_bids;
  v_opp_locked BOOLEAN := FALSE;
  v_hide_stats BOOLEAN := FALSE;
  v_members JSONB;
  v_wallets JSONB;
  v_lots JSONB;
  v_ownerships JSONB;
  v_rounds JSONB;
  v_transactions JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;
  IF NOT public.is_active_room_member(p_room_id, v_uid) THEN
    RAISE EXCEPTION '[FORBIDDEN] Only active room members may view this auction';
  END IF;

  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id;
  SELECT * INTO v_cfg FROM public.room_match_configs WHERE room_id = p_room_id;
  SELECT * INTO v_session FROM public.auction_sessions WHERE room_id = p_room_id;

  SELECT COALESCE(jsonb_agg(
    to_jsonb(rm) || jsonb_build_object('player_profiles', to_jsonb(pp))
    ORDER BY rm.joined_at ASC
  ), '[]'::jsonb)
  INTO v_members
  FROM public.room_members rm
  LEFT JOIN public.player_profiles pp ON pp.id = rm.player_id
  WHERE rm.room_id = p_room_id AND rm.status = 'active';

  IF v_session.id IS NULL THEN
    RETURN jsonb_build_object(
      'room', CASE WHEN v_room.id IS NOT NULL THEN to_jsonb(v_room) ELSE NULL END,
      'match_config', CASE WHEN v_cfg.room_id IS NOT NULL THEN to_jsonb(v_cfg) ELSE NULL END,
      'members', v_members,
      'session', NULL,
      'wallets', '[]'::jsonb,
      'lots', '[]'::jsonb,
      'active_lot', NULL,
      'my_locked_bid', NULL,
      'my_bid_state', 'NOT_SUBMITTED',
      'opponent_locked', FALSE,
      'opponent_bid_state', 'NOT_SUBMITTED',
      'ownerships', '[]'::jsonb,
      'battle_rounds', '[]'::jsonb,
      'transactions', '[]'::jsonb,
      'server_time', clock_timestamp()
    );
  END IF;

  SELECT COALESCE(jsonb_agg(
    to_jsonb(pw) || jsonb_build_object('player_profiles', to_jsonb(pp))
    ORDER BY pw.created_at ASC
  ), '[]'::jsonb)
  INTO v_wallets
  FROM public.player_wallets pw
  LEFT JOIN public.player_profiles pp ON pp.id = pw.player_id
  WHERE pw.auction_session_id = v_session.id;

  SELECT * INTO v_active_lot FROM public.auction_lots
  WHERE auction_session_id = v_session.id AND status = 'active' LIMIT 1;

  IF v_active_lot.id IS NOT NULL THEN
    SELECT * INTO v_my_bid FROM public.auction_sealed_bids
    WHERE lot_id = v_active_lot.id AND rebid_round = v_active_lot.rebid_round
      AND player_id = v_uid AND is_cpu = FALSE;

    SELECT EXISTS (
      SELECT 1 FROM public.auction_sealed_bids
      WHERE lot_id = v_active_lot.id AND rebid_round = v_active_lot.rebid_round
        AND (is_cpu = TRUE OR (player_id IS NOT NULL AND player_id <> v_uid))
    ) INTO v_opp_locked;

    v_hide_stats := COALESCE(v_session.hidden_stat_mode, FALSE) AND v_my_bid.id IS NULL;
  END IF;

  SELECT COALESCE(jsonb_agg(
    to_jsonb(al) || jsonb_build_object(
      'pokemon',
      jsonb_build_object(
        'id', p.id,
        'species_id', p.species_id,
        'name', p.name,
        'display_name', p.display_name,
        'form_name', p.form_name,
        'form_classification', p.form_classification,
        'primary_type', p.primary_type,
        'secondary_type', p.secondary_type,
        'official_artwork_url', p.official_artwork_url,
        'front_default_sprite', p.front_default_sprite,
        'base_stat_total', CASE WHEN al.status = 'active' AND v_hide_stats THEN NULL ELSE p.base_stat_total END,
        'pokemon_species', jsonb_build_object(
          'generation_id', ps.generation_id,
          'is_legendary', ps.is_legendary,
          'is_mythical', ps.is_mythical
        ),
        'pokemon_stats', CASE WHEN al.status = 'active' AND v_hide_stats THEN NULL ELSE to_jsonb(pst) END
      )
    )
    ORDER BY al.lot_number DESC
  ), '[]'::jsonb)
  INTO v_lots
  FROM public.auction_lots al
  INNER JOIN public.pokemon p ON p.id = al.pokemon_id
  LEFT JOIN public.pokemon_species ps ON ps.id = p.species_id
  LEFT JOIN public.pokemon_stats pst ON pst.pokemon_id = p.id
  WHERE al.auction_session_id = v_session.id;

  SELECT COALESCE(jsonb_agg(
    to_jsonb(po) || jsonb_build_object(
      'lot_number', al.lot_number,
      'pokemon',
      to_jsonb(p) || jsonb_build_object('pokemon_stats', to_jsonb(pst))
    )
    ORDER BY po.acquired_at ASC
  ), '[]'::jsonb)
  INTO v_ownerships
  FROM public.player_pokemon_ownership po
  INNER JOIN public.pokemon p ON p.id = po.pokemon_id
  LEFT JOIN public.auction_lots al ON al.id = po.lot_id
  LEFT JOIN public.pokemon_stats pst ON pst.pokemon_id = p.id
  WHERE po.auction_session_id = v_session.id;

  SELECT COALESCE(jsonb_agg(
    CASE
      WHEN abr.status = 'selecting' THEN
        jsonb_build_object(
          'id', abr.id,
          'round_number', abr.round_number,
          'status', abr.status,
          'selection_deadline', abr.selection_deadline,
          'side_a_player_id', abr.side_a_player_id,
          'side_b_player_id', abr.side_b_player_id,
          'side_b_is_cpu', abr.side_b_is_cpu,
          'side_a_locked', abr.side_a_locked,
          'side_b_locked', abr.side_b_locked,
          'side_a_fighter_ownership_id', CASE WHEN abr.side_a_player_id = v_uid THEN abr.side_a_fighter_ownership_id ELSE NULL END,
          'side_a_support_ownership_id', CASE WHEN abr.side_a_player_id = v_uid THEN abr.side_a_support_ownership_id ELSE NULL END,
          'side_b_fighter_ownership_id', CASE WHEN NOT abr.side_b_is_cpu AND abr.side_b_player_id = v_uid THEN abr.side_b_fighter_ownership_id ELSE NULL END,
          'side_b_support_ownership_id', CASE WHEN NOT abr.side_b_is_cpu AND abr.side_b_player_id = v_uid THEN abr.side_b_support_ownership_id ELSE NULL END
        )
      ELSE to_jsonb(abr)
    END
    ORDER BY abr.round_number ASC
  ), '[]'::jsonb)
  INTO v_rounds
  FROM public.auction_battle_rounds abr
  WHERE abr.auction_session_id = v_session.id;

  SELECT COALESCE(jsonb_agg(to_jsonb(wt) ORDER BY wt.created_at DESC), '[]'::jsonb)
  INTO v_transactions
  FROM public.wallet_transactions wt
  WHERE wt.auction_session_id = v_session.id AND wt.player_id = v_uid;

  RETURN jsonb_build_object(
    'room', to_jsonb(v_room),
    'match_config', to_jsonb(v_cfg),
    'members', v_members,
    'session', to_jsonb(v_session),
    'wallets', v_wallets,
    'lots', v_lots,
    'active_lot', CASE
      WHEN v_active_lot.id IS NULL THEN NULL
      ELSE (SELECT x FROM jsonb_array_elements(v_lots) x WHERE (x ->> 'id')::UUID = v_active_lot.id LIMIT 1)
    END,
    'my_locked_bid', CASE WHEN v_my_bid.id IS NOT NULL THEN to_jsonb(v_my_bid) ELSE NULL END,
    'my_bid_state', CASE WHEN v_my_bid.id IS NOT NULL THEN 'LOCKED' ELSE 'NOT_SUBMITTED' END,
    'opponent_locked', v_opp_locked,
    'opponent_bid_state', CASE WHEN v_opp_locked THEN 'LOCKED' ELSE 'NOT_SUBMITTED' END,
    'stats_hidden', v_hide_stats,
    'ownerships', v_ownerships,
    'battle_rounds', v_rounds,
    'transactions', v_transactions,
    'server_time', clock_timestamp()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.trigger_cpu_auction_bid(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.trigger_cpu_auction_bid(UUID) TO authenticated;
