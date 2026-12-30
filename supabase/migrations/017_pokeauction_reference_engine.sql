-- =============================================================================
-- Pokémon Draft Arena — Migration 017:
-- PokéAuction Reference Engine (Blind Sealed-Bid Lots, Hidden Stat Mode,
-- Rebid Ties, Coin Rewards, Timed Battle Phase & Quick Rematch)
-- Completely non-destructive; preserves PokéDraft, Pokédex & legacy rooms.
-- =============================================================================

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- -----------------------------------------------------------------------------
-- 1. Safely Drop Rigid Fixed-Value Constraints from Phase 1 / Phase 4
--    (Keeps non-negative balances, ledger immutability & PokéDraft intact)
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  v_con RECORD;
BEGIN
  FOR v_con IN
    SELECT conrelid::regclass AS tbl, conname
    FROM pg_constraint
    WHERE contype = 'c'
      AND conrelid IN (
        'public.room_match_configs'::regclass,
        'public.auction_sessions'::regclass,
        'public.player_wallets'::regclass,
        'public.wallet_transactions'::regclass,
        'public.auction_lots'::regclass,
        'public.auction_bids'::regclass,
        'public.player_pokemon_ownership'::regclass,
        'public.auction_events'::regclass
      )
      AND (
        conname LIKE 'auction_sessions_%'
        OR conname LIKE 'player_wallets_%'
        OR conname LIKE 'wallet_transactions_%'
        OR conname LIKE 'auction_lots_%'
        OR conname LIKE 'auction_bids_%'
        OR conname LIKE 'player_pokemon_ownership_%'
        OR conname LIKE 'auction_events_%'
        OR conname IN (
          'room_match_configs_team_size_check',
          'room_match_configs_starting_budget_check',
          'room_match_configs_min_starting_bid_check',
          'room_match_configs_min_bid_increment_check',
          'chk_match_cfg_min_bid_budget',
          'chk_match_cfg_min_inc_budget'
        )
      )
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT IF EXISTS %I;', v_con.tbl, v_con.conname);
  END LOOP;
END;
$$;

-- Ensure rooms allows expert CPU difficulty alongside easy/normal/hard
ALTER TABLE public.rooms
  DROP CONSTRAINT IF EXISTS chk_rooms_cpu_difficulty;
ALTER TABLE public.rooms
  ADD CONSTRAINT chk_rooms_cpu_difficulty
  CHECK (cpu_difficulty IS NULL OR cpu_difficulty IN ('easy', 'normal', 'hard', 'expert'));

-- -----------------------------------------------------------------------------
-- 2. Extend room_match_configs, auction_sessions, player_wallets, auction_lots
-- -----------------------------------------------------------------------------
ALTER TABLE public.room_match_configs
  ADD COLUMN IF NOT EXISTS auction_count INTEGER NOT NULL DEFAULT 10,
  ADD COLUMN IF NOT EXISTS hidden_stat_mode BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS rebid_ties BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS coin_rewards BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS battle_first_to INTEGER NOT NULL DEFAULT 3;

ALTER TABLE public.room_match_configs
  DROP CONSTRAINT IF EXISTS chk_rmc_team_size_v2,
  DROP CONSTRAINT IF EXISTS chk_rmc_starting_budget_v2,
  DROP CONSTRAINT IF EXISTS chk_rmc_min_bid_v2,
  DROP CONSTRAINT IF EXISTS chk_rmc_min_inc_v2,
  DROP CONSTRAINT IF EXISTS chk_rmc_auction_count,
  DROP CONSTRAINT IF EXISTS chk_rmc_battle_first_to;

ALTER TABLE public.room_match_configs
  ADD CONSTRAINT chk_rmc_team_size_v2 CHECK (team_size BETWEEN 1 AND 60),
  ADD CONSTRAINT chk_rmc_starting_budget_v2 CHECK (starting_budget BETWEEN 10 AND 100000),
  ADD CONSTRAINT chk_rmc_min_bid_v2 CHECK (min_starting_bid BETWEEN 0 AND 10000),
  ADD CONSTRAINT chk_rmc_min_inc_v2 CHECK (min_bid_increment BETWEEN 1 AND 10000),
  ADD CONSTRAINT chk_rmc_auction_count CHECK (auction_count BETWEEN 6 AND 60),
  ADD CONSTRAINT chk_rmc_battle_first_to CHECK (battle_first_to IN (1, 3, 5, 7, 10));

ALTER TABLE public.auction_sessions
  ADD COLUMN IF NOT EXISTS auction_mode_variant TEXT NOT NULL DEFAULT 'classic',
  ADD COLUMN IF NOT EXISTS phase TEXT NOT NULL DEFAULT 'auction',
  ADD COLUMN IF NOT EXISTS auction_count INTEGER NOT NULL DEFAULT 10,
  ADD COLUMN IF NOT EXISTS current_lot_index INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS hidden_stat_mode BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS rebid_ties BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS coin_rewards BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS battle_first_to INTEGER NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS team_a_score INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS team_b_score INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS winner_player_id UUID REFERENCES public.player_profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS winner_is_cpu BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS rematch_room_id UUID REFERENCES public.rooms(id) ON DELETE SET NULL;

ALTER TABLE public.auction_sessions
  DROP CONSTRAINT IF EXISTS chk_as_bounds_v2;
ALTER TABLE public.auction_sessions
  ADD CONSTRAINT chk_as_bounds_v2 CHECK (
    starting_balance BETWEEN 10 AND 100000
    AND max_pokemon_per_player BETWEEN 1 AND 60
    AND min_starting_bid >= 0
    AND min_bid_increment >= 1
    AND lot_duration_seconds BETWEEN 10 AND 300
    AND late_bid_window_seconds BETWEEN 0 AND 60
    AND late_bid_extension_seconds BETWEEN 0 AND 60
    AND auction_mode_variant IN ('classic', 'sealed')
    AND phase IN ('auction', 'battle', 'results')
  );

ALTER TABLE public.player_wallets
  ADD COLUMN IF NOT EXISTS bonus_earned INTEGER NOT NULL DEFAULT 0;

ALTER TABLE public.player_wallets
  DROP CONSTRAINT IF EXISTS chk_pw_bounds_v2;
ALTER TABLE public.player_wallets
  ADD CONSTRAINT chk_pw_bounds_v2 CHECK (
    initial_balance BETWEEN 10 AND 100000
    AND bonus_earned >= 0
    AND available_balance >= 0
    AND available_balance <= initial_balance + bonus_earned
    AND spent_balance >= 0
    AND available_balance + spent_balance = initial_balance + bonus_earned
    AND pokemon_count >= 0
    AND pokemon_count <= 60
  );

ALTER TABLE public.wallet_transactions
  DROP CONSTRAINT IF EXISTS chk_wt_tx_type_v2;
ALTER TABLE public.wallet_transactions
  ADD CONSTRAINT chk_wt_tx_type_v2 CHECK (
    transaction_type IN ('initial_allocation', 'lot_settlement_debit', 'battle_round_reward')
  );

ALTER TABLE public.auction_lots
  ALTER COLUMN nominated_by DROP NOT NULL;

ALTER TABLE public.auction_lots
  ADD COLUMN IF NOT EXISTS auction_round_number INTEGER,
  ADD COLUMN IF NOT EXISTS rebid_round INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tie_resolution TEXT,
  ADD COLUMN IF NOT EXISTS reveal_data JSONB;

ALTER TABLE public.auction_lots
  DROP CONSTRAINT IF EXISTS chk_al_bounds_v2;
ALTER TABLE public.auction_lots
  ADD CONSTRAINT chk_al_bounds_v2 CHECK (
    starting_price >= 0
    AND current_bid >= 0
    AND (final_price IS NULL OR final_price >= 0)
    AND status IN ('pending', 'active', 'sold', 'unsold', 'tied_rebid', 'cancelled')
  );

ALTER TABLE public.auction_bids
  DROP CONSTRAINT IF EXISTS chk_ab_amount_v2;
ALTER TABLE public.auction_bids
  ADD CONSTRAINT chk_ab_amount_v2 CHECK (amount >= 0);

ALTER TABLE public.player_pokemon_ownership
  DROP CONSTRAINT IF EXISTS chk_ppo_price_v2;
ALTER TABLE public.player_pokemon_ownership
  ADD CONSTRAINT chk_ppo_price_v2 CHECK (purchase_price >= 0);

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
      'match_completed'
    )
  );

-- -----------------------------------------------------------------------------
-- 3. Sealed-Bid Table & Privacy-Strict RLS
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.auction_sealed_bids (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  auction_session_id UUID NOT NULL REFERENCES public.auction_sessions(id) ON DELETE CASCADE,
  lot_id UUID NOT NULL REFERENCES public.auction_lots(id) ON DELETE CASCADE,
  rebid_round INTEGER NOT NULL DEFAULT 0 CHECK (rebid_round >= 0),
  player_id UUID REFERENCES public.player_profiles(id) ON DELETE CASCADE,
  is_cpu BOOLEAN NOT NULL DEFAULT FALSE,
  amount INTEGER NOT NULL CHECK (amount >= 0),
  revealed BOOLEAN NOT NULL DEFAULT FALSE,
  client_request_id UUID,
  locked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_asb_human_unique
  ON public.auction_sealed_bids(lot_id, rebid_round, player_id)
  WHERE player_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_asb_cpu_unique
  ON public.auction_sealed_bids(lot_id, rebid_round)
  WHERE is_cpu = TRUE;

CREATE UNIQUE INDEX IF NOT EXISTS idx_asb_idempotent_req
  ON public.auction_sealed_bids(lot_id, rebid_round, player_id, client_request_id)
  WHERE client_request_id IS NOT NULL AND player_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_asb_room_lot
  ON public.auction_sealed_bids(room_id, lot_id);

ALTER TABLE public.auction_sealed_bids ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.auction_sealed_bids TO authenticated;

DROP POLICY IF EXISTS "Sealed bids strictly private until revealed" ON public.auction_sealed_bids;
CREATE POLICY "Sealed bids strictly private until revealed"
  ON public.auction_sealed_bids FOR SELECT TO authenticated
  USING (
    public.is_active_room_member(room_id, auth.uid())
    AND (player_id = auth.uid() OR revealed = TRUE)
  );

-- -----------------------------------------------------------------------------
-- 4. Post-Auction Timed Battle Rounds Table & Privacy-Strict RLS
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.auction_battle_rounds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  auction_session_id UUID NOT NULL REFERENCES public.auction_sessions(id) ON DELETE CASCADE,
  round_number INTEGER NOT NULL CHECK (round_number >= 1),
  status TEXT NOT NULL DEFAULT 'selecting' CHECK (status IN ('selecting', 'resolved')),
  selection_deadline TIMESTAMPTZ NOT NULL,
  side_a_player_id UUID NOT NULL REFERENCES public.player_profiles(id),
  side_b_player_id UUID REFERENCES public.player_profiles(id),
  side_b_is_cpu BOOLEAN NOT NULL DEFAULT FALSE,
  side_a_fighter_ownership_id UUID REFERENCES public.player_pokemon_ownership(id) ON DELETE SET NULL,
  side_a_support_ownership_id UUID REFERENCES public.player_pokemon_ownership(id) ON DELETE SET NULL,
  side_a_locked BOOLEAN NOT NULL DEFAULT FALSE,
  side_a_locked_at TIMESTAMPTZ,
  side_b_fighter_ownership_id UUID REFERENCES public.player_pokemon_ownership(id) ON DELETE SET NULL,
  side_b_support_ownership_id UUID REFERENCES public.player_pokemon_ownership(id) ON DELETE SET NULL,
  side_b_locked BOOLEAN NOT NULL DEFAULT FALSE,
  side_b_locked_at TIMESTAMPTZ,
  winner_side TEXT CHECK (winner_side IS NULL OR winner_side IN ('A', 'B', 'tie')),
  side_a_power NUMERIC(10, 2),
  side_b_power NUMERIC(10, 2),
  combat_breakdown JSONB,
  coin_reward_amount INTEGER NOT NULL DEFAULT 0,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (auction_session_id, round_number)
);

CREATE INDEX IF NOT EXISTS idx_abr_room_session
  ON public.auction_battle_rounds(room_id, auction_session_id, round_number DESC);

DROP TRIGGER IF EXISTS trg_abr_updated_at ON public.auction_battle_rounds;
CREATE TRIGGER trg_abr_updated_at
  BEFORE UPDATE ON public.auction_battle_rounds
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.auction_battle_rounds ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.auction_battle_rounds TO authenticated;

DROP POLICY IF EXISTS "Battle rounds readable by participants" ON public.auction_battle_rounds;
CREATE POLICY "Battle rounds readable by participants"
  ON public.auction_battle_rounds FOR SELECT TO authenticated
  USING (public.is_active_room_member(room_id, auth.uid()));

ALTER TABLE public.auction_sealed_bids REPLICA IDENTITY FULL;
ALTER TABLE public.auction_battle_rounds REPLICA IDENTITY FULL;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH tbl IN ARRAY ARRAY['auction_sealed_bids', 'auction_battle_rounds']
    LOOP
      IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = tbl
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I;', tbl);
      END IF;
    END LOOP;
  END IF;
END;
$$;

-- -----------------------------------------------------------------------------
-- 5. Reference Room Creation & Live Lobby Config RPCs (PokéAuction)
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

  IF v_bid_dur NOT IN (15, 20, 30) AND (v_bid_dur < 10 OR v_bid_dur > 120) THEN
    RAISE EXCEPTION '[INVALID_BID_TIMER] Bid timer must be 15, 20, or 30 seconds';
  END IF;
  IF v_first_to NOT IN (1, 3, 5, 7, 10) THEN
    RAISE EXCEPTION '[INVALID_BATTLE_FORMAT] Battle format must be First to 3, 5, or 10';
  END IF;
  IF v_auction_count NOT IN (10, 15, 20, 30) AND (v_auction_count < 6 OR v_auction_count > 60) THEN
    RAISE EXCEPTION '[INVALID_AUCTION_COUNT] Auction count must be 10, 15, 20, or 30';
  END IF;
  IF v_budget < GREATEST(100, v_auction_count * 10) OR v_budget > 100000 THEN
    RAISE EXCEPTION '[INVALID_BUDGET] Starting coins must be between % and 100,000 for % auctions',
      GREATEST(100, v_auction_count * 10), v_auction_count;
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
    RAISE EXCEPTION '[POOL_TOO_SMALL] Only % Pokémon match your pool filters (need at least % for this auction count).',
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
    team_size = v_auction_count,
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
  v_first_to := COALESCE((p_payload ->> 'battle_first_to')::INTEGER, v_cfg.battle_first_to);

  IF v_bid_dur < 10 OR v_bid_dur > 120 THEN
    RAISE EXCEPTION '[INVALID_BID_TIMER] Bid timer must be 15, 20, or 30 seconds';
  END IF;
  IF v_first_to NOT IN (1, 3, 5, 7, 10) THEN
    RAISE EXCEPTION '[INVALID_BATTLE_FORMAT] Battle format must be First to 3, 5, or 10';
  END IF;
  IF v_auction_count < 6 OR v_auction_count > 60 THEN
    RAISE EXCEPTION '[INVALID_AUCTION_COUNT] Auction count must be between 6 and 60';
  END IF;
  IF v_budget < GREATEST(100, v_auction_count * 10) OR v_budget > 100000 THEN
    RAISE EXCEPTION '[INVALID_BUDGET] Starting coins must be at least % for % auctions',
      GREATEST(100, v_auction_count * 10), v_auction_count;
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
    team_size = v_auction_count,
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
-- 6. Internal Helpers: CPU Sealed Bid, Lot Opening, Atomic Settlement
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
  v_remaining_lots INTEGER;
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

  IF v_cpu_wallet.available_balance <= 0 THEN
    v_bid_amt := 0;
  ELSE
    SELECT COALESCE(base_stat_total, 420) INTO v_bst FROM public.pokemon WHERE id = v_lot.pokemon_id;
    v_remaining_lots := GREATEST(1, COALESCE(v_session.auction_count, 10) - COALESCE(v_session.current_lot_index, 1) + 1);
    v_avg_slice := GREATEST(1, FLOOR(v_cpu_wallet.available_balance::NUMERIC / v_remaining_lots)::INTEGER);

    -- Strength curve calibrated by difficulty + pseudo-random variance
    v_ratio := GREATEST(0.25, LEAST(1.85, (v_bst - 220.0) / 360.0));
    v_jitter := 0.72 + ((abs(hashtext(v_lot.id::TEXT || ':' || v_lot.rebid_round::TEXT)) % 56) / 100.0);

    IF v_room.cpu_difficulty = 'easy' THEN
      IF v_bst < 360 AND (abs(hashtext(v_lot.id::TEXT)) % 10) < 3 THEN
        v_bid_amt := 0;
      ELSE
        v_bid_amt := FLOOR(v_avg_slice * 0.65 * v_ratio * v_jitter)::INTEGER;
      END IF;
    ELSIF v_room.cpu_difficulty IN ('hard', 'expert') THEN
      v_bid_amt := FLOOR(v_avg_slice * 1.18 * v_ratio * v_jitter)::INTEGER;
      IF v_bst >= 580 THEN
        v_bid_amt := GREATEST(v_bid_amt, FLOOR(v_cpu_wallet.available_balance * 0.28)::INTEGER);
      END IF;
    ELSE
      v_bid_amt := FLOOR(v_avg_slice * 0.92 * v_ratio * v_jitter)::INTEGER;
    END IF;

    -- On final lot, spend boldly if needed
    IF v_remaining_lots = 1 AND v_bst >= 420 THEN
      v_bid_amt := GREATEST(v_bid_amt, FLOOR(v_cpu_wallet.available_balance * 0.65)::INTEGER);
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

  -- Identify Side A (host) and Side B (guest or CPU)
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

  SELECT COALESCE(amount, 0) INTO v_bid_a
  FROM public.auction_sealed_bids
  WHERE lot_id = v_lot.id AND rebid_round = v_lot.rebid_round AND player_id = v_wallet_a.player_id;
  v_bid_a := LEAST(COALESCE(v_bid_a, 0), v_wallet_a.available_balance);

  IF v_wallet_b.is_cpu THEN
    SELECT COALESCE(amount, 0) INTO v_bid_b
    FROM public.auction_sealed_bids
    WHERE lot_id = v_lot.id AND rebid_round = v_lot.rebid_round AND is_cpu = TRUE;
  ELSE
    SELECT COALESCE(amount, 0) INTO v_bid_b
    FROM public.auction_sealed_bids
    WHERE lot_id = v_lot.id AND rebid_round = v_lot.rebid_round AND player_id = v_wallet_b.player_id;
  END IF;
  v_bid_b := LEAST(COALESCE(v_bid_b, 0), v_wallet_b.available_balance);

  -- Reveal current round bids
  UPDATE public.auction_sealed_bids
  SET revealed = TRUE
  WHERE lot_id = v_lot.id AND rebid_round = v_lot.rebid_round;

  -- Case 1: Both bid 0 -> Unsold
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
        'bid_a', v_bid_a,
        'bid_b', v_bid_b,
        'winner_side', NULL,
        'pokemon_name', v_poke_name
      )
    WHERE id = v_lot.id
    RETURNING * INTO v_lot;

    INSERT INTO public.auction_events (room_id, auction_session_id, lot_id, event_type, payload)
    VALUES (v_lot.room_id, v_session.id, v_lot.id, 'lot_unsold', v_lot.reveal_data);

    RETURN v_lot;
  END IF;

  -- Case 2: Positive tie
  IF v_bid_a = v_bid_b THEN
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
          'rebid_round', v_next_rebid,
          'pokemon_name', v_poke_name
        )
      WHERE id = v_lot.id
      RETURNING * INTO v_lot;

      IF v_room.is_cpu_match THEN
        PERFORM public._lock_cpu_sealed_bid_locked(v_lot.id);
      END IF;

      INSERT INTO public.auction_events (room_id, auction_session_id, lot_id, event_type, payload)
      VALUES (v_lot.room_id, v_session.id, v_lot.id, 'lot_rebid_triggered', v_lot.reveal_data);

      RETURN v_lot;
    ELSE
      -- Rebid Ties disabled (or max rebids hit): Skip lot as unsold cleanly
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

  -- Case 3: Clear Winner!
  IF v_bid_a > v_bid_b THEN
    v_win_side := 'A';
    v_win_wallet := v_wallet_a;
    v_win_bid := v_bid_a;
  ELSE
    v_win_side := 'B';
    v_win_wallet := v_wallet_b;
    v_win_bid := v_bid_b;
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
      'bid_a', v_bid_a,
      'bid_b', v_bid_b,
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
-- 7. Start Match, Submit Sealed Bid, Resolve Expired Lot, Next Auction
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
  v_bid_dur := COALESCE(v_cfg.bid_duration_seconds, 20);
  v_first_to := COALESCE(v_cfg.battle_first_to, 3);

  -- Build randomized non-repeating sequence from configured eligible pool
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
    v_budget, v_auction_count, 0, 1,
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

  -- Open Lot #1 immediately
  INSERT INTO public.auction_lots (
    room_id, auction_session_id, lot_number, auction_round_number, pokemon_id, nominated_by,
    starting_price, current_bid, status, started_at, expires_at, rebid_round
  ) VALUES (
    p_room_id, v_session.id, 1, 1, v_sequence[1], v_uid,
    0, 0, 'active', v_now, v_now + make_interval(secs => v_bid_dur), 0
  )
  RETURNING * INTO v_lot;

  IF v_room.is_cpu_match THEN
    PERFORM public._lock_cpu_sealed_bid_locked(v_lot.id);
  END IF;

  UPDATE public.rooms
  SET status = 'in_auction', game_mode = 'auction', started_at = COALESCE(started_at, v_now)
  WHERE id = p_room_id;

  INSERT INTO public.auction_events (room_id, auction_session_id, lot_id, actor_id, event_type, payload)
  VALUES (p_room_id, v_session.id, v_lot.id, v_uid, 'auction_started', v_session.config_snapshot);

  RETURN v_session;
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
  v_existing public.auction_sealed_bids;
  v_lock_count INTEGER := 0;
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
    -- Resolve expired lot atomically before rejecting stale bid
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

  IF v_room.is_cpu_match THEN
    PERFORM public._lock_cpu_sealed_bid_locked(v_lot.id);
  END IF;

  SELECT COUNT(*)::INTEGER INTO v_lock_count
  FROM public.auction_sealed_bids
  WHERE lot_id = v_lot.id AND rebid_round = v_lot.rebid_round;

  IF v_lock_count >= 2 THEN
    v_lot := public._resolve_sealed_lot_locked(v_lot.id);
  END IF;

  RETURN jsonb_build_object('locked', TRUE, 'lock_count', v_lock_count, 'lot', row_to_json(v_lot));
END;
$$;

CREATE OR REPLACE FUNCTION public.resolve_sealed_auction_lot(p_lot_id UUID)
RETURNS public.auction_lots
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := clock_timestamp();
  v_lot public.auction_lots;
  v_room public.rooms;
  v_lock_count INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;

  SELECT * INTO v_lot FROM public.auction_lots WHERE id = p_lot_id FOR UPDATE;
  IF v_lot.id IS NULL THEN
    RAISE EXCEPTION '[LOT_NOT_FOUND] Auction lot not found';
  END IF;
  IF NOT public.is_active_room_member(v_lot.room_id, v_uid) THEN
    RAISE EXCEPTION '[FORBIDDEN] Only active room members may resolve lots';
  END IF;
  IF v_lot.status <> 'active' THEN
    RETURN v_lot;
  END IF;

  SELECT * INTO v_room FROM public.rooms WHERE id = v_lot.room_id;
  IF v_room.is_cpu_match THEN
    PERFORM public._lock_cpu_sealed_bid_locked(v_lot.id);
  END IF;

  SELECT COUNT(*)::INTEGER INTO v_lock_count
  FROM public.auction_sealed_bids
  WHERE lot_id = v_lot.id AND rebid_round = v_lot.rebid_round;

  IF v_now < v_lot.expires_at AND v_lock_count < 2 THEN
    RAISE EXCEPTION '[LOT_STILL_ACTIVE] Countdown is still active';
  END IF;

  RETURN public._resolve_sealed_lot_locked(v_lot.id);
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
    -- Idempotently return already-opened lot if opponent already clicked Next Auction
    IF v_active_lot.lot_number > v_session.current_lot_index THEN
      RETURN jsonb_build_object('phase', 'auction', 'lot', row_to_json(v_active_lot), 'idempotent', TRUE);
    END IF;
    IF v_now >= v_active_lot.expires_at THEN
      PERFORM public._resolve_sealed_lot_locked(v_active_lot.id);
    ELSE
      RAISE EXCEPTION '[LOT_IN_PROGRESS] Finish the current auction lot before advancing';
    END IF;
  END IF;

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

    IF v_room.is_cpu_match THEN
      PERFORM public._lock_cpu_sealed_bid_locked(v_next_lot.id);
    END IF;

    RETURN jsonb_build_object('phase', 'auction', 'lot', row_to_json(v_next_lot));
  END IF;

  -- All auction lots completed -> Transition to Post-Auction Battle Phase!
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
END;
$$;

-- -----------------------------------------------------------------------------
-- 8. Post-Auction Timed Battle Phase (Fighter + Support, Server Combat Formula)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._calc_auction_fighter_power(
  p_fighter_id INTEGER,
  p_def_primary TEXT,
  p_def_secondary TEXT,
  p_support_id INTEGER DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
  v_p public.pokemon;
  v_st public.pokemon_stats;
  v_sup public.pokemon_stats;
  v_sup_poke public.pokemon;
  v_mult1 DOUBLE PRECISION := 1.0;
  v_mult2 DOUBLE PRECISION := 1.0;
  v_type_mult DOUBLE PRECISION := 1.0;
  v_offense DOUBLE PRECISION;
  v_bulk DOUBLE PRECISION;
  v_speed DOUBLE PRECISION;
  v_support_bonus DOUBLE PRECISION := 0.0;
  v_total DOUBLE PRECISION;
BEGIN
  IF p_fighter_id IS NULL THEN
    RETURN jsonb_build_object('power', 0, 'type_mult', 1.0, 'support_bonus', 0);
  END IF;

  SELECT * INTO v_p FROM public.pokemon WHERE id = p_fighter_id;
  SELECT * INTO v_st FROM public.pokemon_stats WHERE pokemon_id = p_fighter_id;

  v_mult1 := public._battle_type_mult(v_p.primary_type, p_def_primary, p_def_secondary);
  IF v_p.secondary_type IS NOT NULL THEN
    v_mult2 := public._battle_type_mult(v_p.secondary_type, p_def_primary, p_def_secondary);
  ELSE
    v_mult2 := v_mult1;
  END IF;
  -- Use best STAB attacking lane weighted with primary/secondary synergy
  v_type_mult := LEAST(2.4, GREATEST(0.65, (GREATEST(v_mult1, v_mult2) * 0.72 + ((v_mult1 + v_mult2) / 2.0) * 0.28)));

  v_offense := GREATEST(COALESCE(v_st.attack, 60), COALESCE(v_st.special_attack, 60)) * 1.15
             + LEAST(COALESCE(v_st.attack, 60), COALESCE(v_st.special_attack, 60)) * 0.35;
  v_bulk := COALESCE(v_st.hp, 65) * 0.85 + (COALESCE(v_st.defense, 60) + COALESCE(v_st.special_defense, 60)) * 0.55;
  v_speed := COALESCE(v_st.speed, 60) * 0.60;

  IF p_support_id IS NOT NULL THEN
    SELECT * INTO v_sup FROM public.pokemon_stats WHERE pokemon_id = p_support_id;
    SELECT * INTO v_sup_poke FROM public.pokemon WHERE id = p_support_id;
    IF v_sup.pokemon_id IS NOT NULL THEN
      v_support_bonus := ROUND(
        ((COALESCE(v_sup.hp, 60) + COALESCE(v_sup.defense, 60) + COALESCE(v_sup.special_defense, 60) + COALESCE(v_sup.speed, 60)) * 0.14
         + GREATEST(COALESCE(v_sup.attack, 50), COALESCE(v_sup.special_attack, 50)) * 0.18)::NUMERIC,
        2
      )::DOUBLE PRECISION;
      -- Type synergy bonus if support covers different type
      IF v_sup_poke.primary_type IS NOT NULL AND v_sup_poke.primary_type <> v_p.primary_type THEN
        v_support_bonus := v_support_bonus + 14.0;
      END IF;
    END IF;
  END IF;

  v_total := ROUND(((v_offense * v_type_mult) + v_bulk + v_speed + v_support_bonus)::NUMERIC, 2)::DOUBLE PRECISION;
  RETURN jsonb_build_object(
    'power', v_total,
    'type_mult', ROUND(v_type_mult::NUMERIC, 2),
    'offense', ROUND(v_offense::NUMERIC, 1),
    'bulk', ROUND(v_bulk::NUMERIC, 1),
    'speed', ROUND(v_speed::NUMERIC, 1),
    'support_bonus', ROUND(v_support_bonus::NUMERIC, 1)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public._lock_cpu_battle_selection_locked(p_round_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := clock_timestamp();
  v_round public.auction_battle_rounds;
  v_fighter_id UUID;
  v_support_id UUID;
  v_used_fighters UUID[];
BEGIN
  SELECT * INTO v_round FROM public.auction_battle_rounds WHERE id = p_round_id;
  IF v_round.id IS NULL OR v_round.status <> 'selecting' OR NOT v_round.side_b_is_cpu OR v_round.side_b_locked THEN
    RETURN;
  END IF;

  -- Prefer fighters not used yet in recent rounds; fall back to any owned if roster smaller than round count
  SELECT ARRAY(
    SELECT side_b_fighter_ownership_id FROM public.auction_battle_rounds
    WHERE auction_session_id = v_round.auction_session_id AND side_b_fighter_ownership_id IS NOT NULL
  ) INTO v_used_fighters;

  SELECT o.id INTO v_fighter_id
  FROM public.player_pokemon_ownership o
  INNER JOIN public.pokemon p ON p.id = o.pokemon_id
  WHERE o.auction_session_id = v_round.auction_session_id AND o.is_cpu = TRUE
    AND (COALESCE(array_length(v_used_fighters, 1), 0) = 0 OR NOT (o.id = ANY(v_used_fighters)))
  ORDER BY p.base_stat_total DESC, o.acquired_at ASC
  LIMIT 1;

  IF v_fighter_id IS NULL THEN
    SELECT o.id INTO v_fighter_id
    FROM public.player_pokemon_ownership o
    INNER JOIN public.pokemon p ON p.id = o.pokemon_id
    WHERE o.auction_session_id = v_round.auction_session_id AND o.is_cpu = TRUE
    ORDER BY p.base_stat_total DESC, random()
    LIMIT 1;
  END IF;

  IF v_fighter_id IS NOT NULL THEN
    SELECT o.id INTO v_support_id
    FROM public.player_pokemon_ownership o
    INNER JOIN public.pokemon p ON p.id = o.pokemon_id
    WHERE o.auction_session_id = v_round.auction_session_id AND o.is_cpu = TRUE AND o.id <> v_fighter_id
    ORDER BY p.base_stat_total DESC
    LIMIT 1;
  END IF;

  UPDATE public.auction_battle_rounds
  SET
    side_b_fighter_ownership_id = v_fighter_id,
    side_b_support_ownership_id = v_support_id,
    side_b_locked = TRUE,
    side_b_locked_at = v_now
  WHERE id = p_round_id;
END;
$$;

CREATE OR REPLACE FUNCTION public._resolve_auction_battle_round_locked(p_round_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := clock_timestamp();
  v_round public.auction_battle_rounds;
  v_session public.auction_sessions;
  v_room public.rooms;
  v_fa public.player_pokemon_ownership;
  v_sa public.player_pokemon_ownership;
  v_fb public.player_pokemon_ownership;
  v_sb public.player_pokemon_ownership;
  v_pa public.pokemon;
  v_pb public.pokemon;
  v_calc_a JSONB;
  v_calc_b JSONB;
  v_pow_a NUMERIC := 0;
  v_pow_b NUMERIC := 0;
  v_winner TEXT := 'tie';
  v_score_a INTEGER;
  v_score_b INTEGER;
  v_reward INTEGER := 0;
  v_win_wallet public.player_wallets;
  v_new_bal INTEGER;
  v_next_round public.auction_battle_rounds;
  v_match_done BOOLEAN := FALSE;
  v_match_winner_id UUID;
  v_match_winner_cpu BOOLEAN := FALSE;
BEGIN
  SELECT * INTO v_round FROM public.auction_battle_rounds WHERE id = p_round_id FOR UPDATE;
  IF v_round.id IS NULL THEN
    RAISE EXCEPTION '[ROUND_NOT_FOUND] Battle round not found';
  END IF;
  IF v_round.status = 'resolved' THEN
    RETURN jsonb_build_object('round', row_to_json(v_round), 'already_resolved', TRUE);
  END IF;

  SELECT * INTO v_session FROM public.auction_sessions WHERE id = v_round.auction_session_id FOR UPDATE;
  SELECT * INTO v_room FROM public.rooms WHERE id = v_round.room_id;

  -- Auto-pick available fighters if a player timed out without locking
  IF v_round.side_a_fighter_ownership_id IS NULL THEN
    SELECT id INTO v_round.side_a_fighter_ownership_id
    FROM public.player_pokemon_ownership
    WHERE auction_session_id = v_session.id AND owner_id = v_round.side_a_player_id AND is_cpu = FALSE
    ORDER BY acquired_at ASC LIMIT 1;
  END IF;
  IF v_round.side_b_fighter_ownership_id IS NULL THEN
    IF v_round.side_b_is_cpu THEN
      SELECT id INTO v_round.side_b_fighter_ownership_id
      FROM public.player_pokemon_ownership
      WHERE auction_session_id = v_session.id AND is_cpu = TRUE
      ORDER BY acquired_at ASC LIMIT 1;
    ELSE
      SELECT id INTO v_round.side_b_fighter_ownership_id
      FROM public.player_pokemon_ownership
      WHERE auction_session_id = v_session.id AND owner_id = v_round.side_b_player_id AND is_cpu = FALSE
      ORDER BY acquired_at ASC LIMIT 1;
    END IF;
  END IF;

  SELECT * INTO v_fa FROM public.player_pokemon_ownership WHERE id = v_round.side_a_fighter_ownership_id;
  SELECT * INTO v_sa FROM public.player_pokemon_ownership WHERE id = v_round.side_a_support_ownership_id;
  SELECT * INTO v_fb FROM public.player_pokemon_ownership WHERE id = v_round.side_b_fighter_ownership_id;
  SELECT * INTO v_sb FROM public.player_pokemon_ownership WHERE id = v_round.side_b_support_ownership_id;

  SELECT * INTO v_pa FROM public.pokemon WHERE id = v_fa.pokemon_id;
  SELECT * INTO v_pb FROM public.pokemon WHERE id = v_fb.pokemon_id;

  v_calc_a := public._calc_auction_fighter_power(v_fa.pokemon_id, v_pb.primary_type, v_pb.secondary_type, v_sa.pokemon_id);
  v_calc_b := public._calc_auction_fighter_power(v_fb.pokemon_id, v_pa.primary_type, v_pa.secondary_type, v_sb.pokemon_id);

  v_pow_a := COALESCE((v_calc_a ->> 'power')::NUMERIC, 0);
  v_pow_b := COALESCE((v_calc_b ->> 'power')::NUMERIC, 0);

  IF v_pow_a > v_pow_b THEN
    v_winner := 'A';
  ELSIF v_pow_b > v_pow_a THEN
    v_winner := 'B';
  ELSE
    -- Deterministic speed/HP tiebreak if both have fighters
    IF v_fa.id IS NOT NULL AND v_fb.id IS NOT NULL THEN
      v_winner := CASE WHEN v_round.round_number % 2 = 1 THEN 'A' ELSE 'B' END;
    ELSE
      v_winner := 'tie';
    END IF;
  END IF;

  v_score_a := COALESCE(v_session.team_a_score, 0) + CASE WHEN v_winner = 'A' THEN 1 ELSE 0 END;
  v_score_b := COALESCE(v_session.team_b_score, 0) + CASE WHEN v_winner = 'B' THEN 1 ELSE 0 END;

  -- Coin Rewards toggle: grant round win bonus immutably into wallet_transactions
  IF COALESCE(v_session.coin_rewards, FALSE) AND v_winner IN ('A', 'B') THEN
    v_reward := 500;
    IF v_winner = 'A' THEN
      SELECT * INTO v_win_wallet FROM public.player_wallets
      WHERE auction_session_id = v_session.id AND player_id = v_round.side_a_player_id AND is_cpu = FALSE FOR UPDATE;
    ELSIF v_round.side_b_is_cpu THEN
      SELECT * INTO v_win_wallet FROM public.player_wallets
      WHERE auction_session_id = v_session.id AND is_cpu = TRUE FOR UPDATE;
    ELSE
      SELECT * INTO v_win_wallet FROM public.player_wallets
      WHERE auction_session_id = v_session.id AND player_id = v_round.side_b_player_id AND is_cpu = FALSE FOR UPDATE;
    END IF;

    IF v_win_wallet.id IS NOT NULL THEN
      v_new_bal := v_win_wallet.available_balance + v_reward;
      UPDATE public.player_wallets
      SET available_balance = v_new_bal, bonus_earned = bonus_earned + v_reward
      WHERE id = v_win_wallet.id;

      INSERT INTO public.wallet_transactions (
        room_id, auction_session_id, wallet_id, player_id, is_cpu, lot_id,
        transaction_type, amount, previous_balance, new_balance, note
      ) VALUES (
        v_round.room_id, v_session.id, v_win_wallet.id, v_win_wallet.player_id, v_win_wallet.is_cpu, NULL,
        'battle_round_reward', v_reward, v_win_wallet.available_balance, v_new_bal,
        format('Battle Round #%s victory reward (+%s coins)', v_round.round_number, v_reward)
      );
    END IF;
  END IF;

  UPDATE public.auction_battle_rounds
  SET
    status = 'resolved',
    side_a_fighter_ownership_id = v_round.side_a_fighter_ownership_id,
    side_b_fighter_ownership_id = v_round.side_b_fighter_ownership_id,
    side_a_locked = TRUE,
    side_b_locked = TRUE,
    winner_side = v_winner,
    side_a_power = v_pow_a,
    side_b_power = v_pow_b,
    coin_reward_amount = v_reward,
    resolved_at = v_now,
    combat_breakdown = jsonb_build_object(
      'side_a', v_calc_a || jsonb_build_object('fighter_name', v_pa.display_name, 'fighter_id', v_pa.id),
      'side_b', v_calc_b || jsonb_build_object('fighter_name', v_pb.display_name, 'fighter_id', v_pb.id),
      'winner_side', v_winner,
      'coin_reward', v_reward
    )
  WHERE id = v_round.id
  RETURNING * INTO v_round;

  -- Check match victory condition (First to 3 / 5 / 10, or safety cap at battle_first_to * 3 rounds)
  IF v_score_a >= COALESCE(v_session.battle_first_to, 3) OR v_score_b >= COALESCE(v_session.battle_first_to, 3)
     OR v_round.round_number >= COALESCE(v_session.battle_first_to, 3) * 3 THEN
    v_match_done := TRUE;
    IF v_score_a >= v_score_b THEN
      v_match_winner_id := v_round.side_a_player_id;
      v_match_winner_cpu := FALSE;
    ELSE
      v_match_winner_id := v_round.side_b_player_id;
      v_match_winner_cpu := v_round.side_b_is_cpu;
    END IF;
  END IF;

  IF v_match_done THEN
    UPDATE public.auction_sessions
    SET
      team_a_score = v_score_a,
      team_b_score = v_score_b,
      phase = 'results',
      status = 'completed',
      winner_player_id = v_match_winner_id,
      winner_is_cpu = v_match_winner_cpu,
      ended_at = v_now
    WHERE id = v_session.id;

    UPDATE public.rooms
    SET status = 'completed', completed_at = COALESCE(completed_at, v_now)
    WHERE id = v_round.room_id AND status NOT IN ('closed', 'cancelled');

    INSERT INTO public.auction_events (room_id, auction_session_id, actor_id, event_type, payload)
    VALUES (v_round.room_id, v_session.id, v_match_winner_id, 'match_completed',
      jsonb_build_object('score_a', v_score_a, 'score_b', v_score_b, 'winner_is_cpu', v_match_winner_cpu));
  ELSE
    UPDATE public.auction_sessions
    SET team_a_score = v_score_a, team_b_score = v_score_b
    WHERE id = v_session.id;

    INSERT INTO public.auction_battle_rounds (
      room_id, auction_session_id, round_number, status, selection_deadline,
      side_a_player_id, side_b_player_id, side_b_is_cpu
    ) VALUES (
      v_round.room_id, v_session.id, v_round.round_number + 1, 'selecting', v_now + INTERVAL '30 seconds',
      v_round.side_a_player_id, v_round.side_b_player_id, v_round.side_b_is_cpu
    )
    ON CONFLICT (auction_session_id, round_number) DO NOTHING
    RETURNING * INTO v_next_round;
  END IF;

  RETURN jsonb_build_object(
    'round', row_to_json(v_round),
    'next_round', row_to_json(v_next_round),
    'team_a_score', v_score_a,
    'team_b_score', v_score_b,
    'match_completed', v_match_done
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_auction_battle_selection(
  p_round_id UUID,
  p_fighter_ownership_id UUID DEFAULT NULL,
  p_support_ownership_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := clock_timestamp();
  v_round public.auction_battle_rounds;
  v_is_side_a BOOLEAN := FALSE;
  v_is_side_b BOOLEAN := FALSE;
  v_fighter public.player_pokemon_ownership;
  v_support public.player_pokemon_ownership;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;

  SELECT * INTO v_round FROM public.auction_battle_rounds WHERE id = p_round_id FOR UPDATE;
  IF v_round.id IS NULL THEN
    RAISE EXCEPTION '[ROUND_NOT_FOUND] Battle round not found';
  END IF;
  IF v_round.status <> 'selecting' THEN
    RETURN jsonb_build_object('round', row_to_json(v_round), 'already_resolved', TRUE);
  END IF;

  v_is_side_a := (v_round.side_a_player_id = v_uid);
  v_is_side_b := (NOT v_round.side_b_is_cpu AND v_round.side_b_player_id = v_uid);
  IF NOT v_is_side_a AND NOT v_is_side_b THEN
    RAISE EXCEPTION '[FORBIDDEN] Only match participants can commit battle selections';
  END IF;

  IF p_fighter_ownership_id IS NOT NULL THEN
    SELECT * INTO v_fighter FROM public.player_pokemon_ownership
    WHERE id = p_fighter_ownership_id AND auction_session_id = v_round.auction_session_id
      AND owner_id = v_uid AND is_cpu = FALSE;
    IF v_fighter.id IS NULL THEN
      RAISE EXCEPTION '[INVALID_FIGHTER] Selected fighter does not belong to your roster';
    END IF;
  END IF;

  IF p_support_ownership_id IS NOT NULL THEN
    IF p_support_ownership_id = p_fighter_ownership_id THEN
      RAISE EXCEPTION '[INVALID_SUPPORT] Support Pokémon must differ from active fighter';
    END IF;
    SELECT * INTO v_support FROM public.player_pokemon_ownership
    WHERE id = p_support_ownership_id AND auction_session_id = v_round.auction_session_id
      AND owner_id = v_uid AND is_cpu = FALSE;
    IF v_support.id IS NULL THEN
      RAISE EXCEPTION '[INVALID_SUPPORT] Selected support Pokémon does not belong to your roster';
    END IF;
  END IF;

  IF v_is_side_a THEN
    UPDATE public.auction_battle_rounds
    SET
      side_a_fighter_ownership_id = p_fighter_ownership_id,
      side_a_support_ownership_id = p_support_ownership_id,
      side_a_locked = TRUE,
      side_a_locked_at = v_now
    WHERE id = v_round.id
    RETURNING * INTO v_round;
  ELSE
    UPDATE public.auction_battle_rounds
    SET
      side_b_fighter_ownership_id = p_fighter_ownership_id,
      side_b_support_ownership_id = p_support_ownership_id,
      side_b_locked = TRUE,
      side_b_locked_at = v_now
    WHERE id = v_round.id
    RETURNING * INTO v_round;
  END IF;

  IF v_round.side_b_is_cpu AND NOT v_round.side_b_locked THEN
    PERFORM public._lock_cpu_battle_selection_locked(v_round.id);
    SELECT * INTO v_round FROM public.auction_battle_rounds WHERE id = v_round.id;
  END IF;

  IF v_round.side_a_locked AND v_round.side_b_locked THEN
    RETURN public._resolve_auction_battle_round_locked(v_round.id);
  END IF;

  RETURN jsonb_build_object('locked', TRUE, 'round', row_to_json(v_round));
END;
$$;

CREATE OR REPLACE FUNCTION public.resolve_auction_battle_round(p_round_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := clock_timestamp();
  v_round public.auction_battle_rounds;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;
  SELECT * INTO v_round FROM public.auction_battle_rounds WHERE id = p_round_id FOR UPDATE;
  IF v_round.id IS NULL THEN
    RAISE EXCEPTION '[ROUND_NOT_FOUND] Battle round not found';
  END IF;
  IF NOT public.is_active_room_member(v_round.room_id, v_uid) THEN
    RAISE EXCEPTION '[FORBIDDEN] Only room members may resolve rounds';
  END IF;
  IF v_round.status = 'resolved' THEN
    RETURN jsonb_build_object('round', row_to_json(v_round), 'already_resolved', TRUE);
  END IF;
  IF v_now < v_round.selection_deadline AND NOT (v_round.side_a_locked AND v_round.side_b_locked) THEN
    RAISE EXCEPTION '[SELECTION_OPEN] Selection timer is still running';
  END IF;

  IF v_round.side_b_is_cpu AND NOT v_round.side_b_locked THEN
    PERFORM public._lock_cpu_battle_selection_locked(v_round.id);
  END IF;

  RETURN public._resolve_auction_battle_round_locked(v_round.id);
END;
$$;

-- -----------------------------------------------------------------------------
-- 9. Single Authoritative Hydration RPC (With Privacy Masking) & Quick Rematch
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
      'room', to_jsonb(v_room),
      'match_config', to_jsonb(v_cfg),
      'members', v_members,
      'session', NULL,
      'wallets', '[]'::jsonb,
      'lots', '[]'::jsonb,
      'active_lot', NULL,
      'my_locked_bid', NULL,
      'opponent_locked', FALSE,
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
        AND (is_cpu = TRUE OR player_id <> v_uid)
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
      'pokemon',
      to_jsonb(p) || jsonb_build_object('pokemon_stats', to_jsonb(pst))
    )
    ORDER BY po.acquired_at ASC
  ), '[]'::jsonb)
  INTO v_ownerships
  FROM public.player_pokemon_ownership po
  INNER JOIN public.pokemon p ON p.id = po.pokemon_id
  LEFT JOIN public.pokemon_stats pst ON pst.pokemon_id = p.id
  WHERE po.auction_session_id = v_session.id;

  -- Mask opponent selections during active 'selecting' battle rounds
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
    'my_locked_bid', to_jsonb(v_my_bid),
    'opponent_locked', v_opp_locked,
    'stats_hidden', v_hide_stats,
    'ownerships', v_ownerships,
    'battle_rounds', v_rounds,
    'transactions', v_transactions,
    'server_time', clock_timestamp()
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rematch_auction_session(p_room_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.rooms;
  v_cfg public.room_match_configs;
  v_session public.auction_sessions;
  v_new_room public.rooms;
  v_code TEXT;
  v_member RECORD;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;

  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id;
  IF v_room.id IS NULL THEN
    RAISE EXCEPTION '[ROOM_NOT_FOUND] Room not found';
  END IF;
  SELECT * INTO v_session FROM public.auction_sessions WHERE room_id = p_room_id FOR UPDATE;
  IF v_session.id IS NULL THEN
    RAISE EXCEPTION '[SESSION_NOT_FOUND] Auction session not found';
  END IF;
  IF v_session.rematch_room_id IS NOT NULL THEN
    RETURN jsonb_build_object('room_id', v_session.rematch_room_id, 'reused', TRUE);
  END IF;
  IF NOT public.is_active_room_member(p_room_id, v_uid) THEN
    RAISE EXCEPTION '[FORBIDDEN] Only participants can start a rematch';
  END IF;

  SELECT * INTO v_cfg FROM public.room_match_configs WHERE room_id = p_room_id;
  v_code := CASE WHEN v_room.is_cpu_match THEN 'AUC' ELSE '' END
    || UPPER(SUBSTRING(REPLACE(encode(extensions.gen_random_bytes(5), 'hex'), '0', 'X') FROM 1 FOR CASE WHEN v_room.is_cpu_match THEN 5 ELSE 6 END));

  INSERT INTO public.rooms (
    room_name, invite_code, host_id, max_players, min_players, status,
    game_mode, is_cpu_match, cpu_difficulty, cpu_trainer_name, is_public
  ) VALUES (
    v_room.room_name, v_code, v_room.host_id, v_room.max_players, v_room.min_players, 'waiting',
    'auction', v_room.is_cpu_match, v_room.cpu_difficulty, v_room.cpu_trainer_name, FALSE
  )
  RETURNING * INTO v_new_room;

  FOR v_member IN
    SELECT player_id, role, room_display_name FROM public.room_members
    WHERE room_id = p_room_id AND status = 'active'
  LOOP
    INSERT INTO public.room_members (room_id, player_id, role, is_ready, status, room_display_name)
    VALUES (v_new_room.id, v_member.player_id, v_member.role, TRUE, 'active', v_member.room_display_name)
    ON CONFLICT DO NOTHING;
  END LOOP;

  UPDATE public.room_match_configs
  SET
    updated_by = v_uid,
    team_size = v_cfg.team_size,
    match_format = v_cfg.match_format,
    battle_rounds = v_cfg.battle_rounds,
    battle_first_to = v_cfg.battle_first_to,
    starting_budget = v_cfg.starting_budget,
    min_starting_bid = 0,
    min_bid_increment = 1,
    bid_duration_seconds = v_cfg.bid_duration_seconds,
    late_bid_window_seconds = 0,
    late_bid_extension_seconds = 0,
    auction_count = v_cfg.auction_count,
    hidden_stat_mode = v_cfg.hidden_stat_mode,
    rebid_ties = v_cfg.rebid_ties,
    coin_rewards = v_cfg.coin_rewards,
    filter_categories = v_cfg.filter_categories,
    filter_types = v_cfg.filter_types,
    type_match_mode = v_cfg.type_match_mode,
    filter_generations = v_cfg.filter_generations,
    power_min_bst = v_cfg.power_min_bst,
    filter_status = 'configured'
  WHERE room_id = v_new_room.id;

  UPDATE public.auction_sessions SET rematch_room_id = v_new_room.id WHERE id = v_session.id;

  RETURN jsonb_build_object('room_id', v_new_room.id, 'invite_code', v_new_room.invite_code);
END;
$$;

REVOKE ALL ON FUNCTION
  public.create_auction_room(JSONB),
  public.update_auction_lobby_config(UUID, JSONB),
  public._lock_cpu_sealed_bid_locked(UUID),
  public._resolve_sealed_lot_locked(UUID),
  public.start_sealed_auction_match(UUID),
  public.submit_sealed_bid(UUID, INTEGER, UUID),
  public.resolve_sealed_auction_lot(UUID),
  public.advance_sealed_auction(UUID),
  public._calc_auction_fighter_power(INTEGER, TEXT, TEXT, INTEGER),
  public._lock_cpu_battle_selection_locked(UUID),
  public._resolve_auction_battle_round_locked(UUID),
  public.submit_auction_battle_selection(UUID, UUID, UUID),
  public.resolve_auction_battle_round(UUID),
  public.get_sealed_auction_state(UUID),
  public.rematch_auction_session(UUID)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.create_auction_room(JSONB),
  public.update_auction_lobby_config(UUID, JSONB),
  public.start_sealed_auction_match(UUID),
  public.submit_sealed_bid(UUID, INTEGER, UUID),
  public.resolve_sealed_auction_lot(UUID),
  public.advance_sealed_auction(UUID),
  public.submit_auction_battle_selection(UUID, UUID, UUID),
  public.resolve_auction_battle_round(UUID),
  public.get_sealed_auction_state(UUID),
  public.rematch_auction_session(UUID)
TO authenticated;
