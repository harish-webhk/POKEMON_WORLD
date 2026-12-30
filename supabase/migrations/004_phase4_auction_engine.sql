-- =============================================================================
-- Pokémon Draft Arena — Phase 4: Realtime Auction Engine & 100-Point Wallet
-- Incremental migration preserving all Phases 1, 2, and 3 structures.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 0. Phase 3 Security Hardening & Lifecycle Extension
-- Fix: Revoke PUBLIC/anon EXECUTE on Phase 3 SECURITY DEFINER RPCs so only
-- authenticated users can invoke privileged functions.
-- -----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION
  public.is_active_room_member(UUID, UUID),
  public.generate_room_invite_code(),
  public.check_username_available(TEXT),
  public.complete_player_onboarding(TEXT, TEXT, TEXT, TEXT),
  public.update_player_profile(TEXT, TEXT, TEXT),
  public.get_player_profile_stats(),
  public.create_private_room(TEXT, INTEGER),
  public.join_room_by_code(TEXT),
  public.leave_room(UUID),
  public.toggle_ready_status(UUID, BOOLEAN),
  public.update_room_settings(UUID, TEXT, INTEGER),
  public.remove_room_member(UUID, UUID),
  public.close_room(UUID),
  public.start_room(UUID)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.check_username_available(TEXT),
  public.complete_player_onboarding(TEXT, TEXT, TEXT, TEXT),
  public.update_player_profile(TEXT, TEXT, TEXT),
  public.get_player_profile_stats(),
  public.create_private_room(TEXT, INTEGER),
  public.join_room_by_code(TEXT),
  public.leave_room(UUID),
  public.toggle_ready_status(UUID, BOOLEAN),
  public.update_room_settings(UUID, TEXT, INTEGER),
  public.remove_room_member(UUID, UUID),
  public.close_room(UUID),
  public.start_room(UUID)
TO authenticated;

-- Extend rooms.status to support active auction & completed states
ALTER TABLE public.rooms
  DROP CONSTRAINT IF EXISTS rooms_status_check;

ALTER TABLE public.rooms
  ADD CONSTRAINT rooms_status_check
  CHECK (status IN ('waiting', 'pre_auction', 'in_auction', 'completed', 'closed'));

-- Update get_player_profile_stats so 'in_auction' rooms also show as active_room_id
CREATE OR REPLACE FUNCTION public.get_player_profile_stats()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_rooms_created INTEGER;
  v_rooms_joined INTEGER;
  v_active_room_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT COUNT(*)::INTEGER INTO v_rooms_created
  FROM public.rooms
  WHERE host_id = v_uid;

  SELECT COUNT(DISTINCT rm.room_id)::INTEGER INTO v_rooms_joined
  FROM public.room_members rm
  WHERE rm.player_id = v_uid
    AND rm.status IN ('active', 'left');

  SELECT rm.room_id INTO v_active_room_id
  FROM public.room_members rm
  INNER JOIN public.rooms r ON r.id = rm.room_id
  WHERE rm.player_id = v_uid
    AND rm.status = 'active'
    AND r.status IN ('waiting', 'pre_auction', 'in_auction')
  ORDER BY rm.joined_at DESC
  LIMIT 1;

  RETURN jsonb_build_object(
    'rooms_created', v_rooms_created,
    'rooms_joined', v_rooms_joined,
    'active_room_id', v_active_room_id,
    'games_played', NULL
  );
END;
$$;

-- Prevent leaving a room while an auction session is actively running
CREATE OR REPLACE FUNCTION public.leave_room(p_room_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.rooms;
  v_member public.room_members;
  v_next_host_id UUID;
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

  IF v_room.status = 'in_auction' THEN
    RAISE EXCEPTION 'Cannot leave a room while an auction is active';
  END IF;

  SELECT * INTO v_member
  FROM public.room_members
  WHERE room_id = p_room_id AND player_id = v_uid AND status = 'active';

  IF v_member.id IS NULL THEN
    RAISE EXCEPTION 'You are not an active member of this room';
  END IF;

  UPDATE public.room_members
  SET status = 'left', is_ready = FALSE, role = 'player'
  WHERE id = v_member.id;

  IF v_room.host_id = v_uid THEN
    SELECT player_id INTO v_next_host_id
    FROM public.room_members
    WHERE room_id = p_room_id AND status = 'active'
    ORDER BY joined_at ASC
    LIMIT 1;

    IF v_next_host_id IS NOT NULL THEN
      UPDATE public.rooms SET host_id = v_next_host_id WHERE id = p_room_id;
      UPDATE public.room_members
      SET role = 'host'
      WHERE room_id = p_room_id AND player_id = v_next_host_id;
    ELSE
      UPDATE public.rooms
      SET status = 'closed', closed_at = NOW()
      WHERE id = p_room_id;
    END IF;
  END IF;

  RETURN jsonb_build_object('left', TRUE, 'room_id', p_room_id);
END;
$$;

-- -----------------------------------------------------------------------------
-- 1. auction_sessions (1 session per room, stores immutable config snapshot)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.auction_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL UNIQUE REFERENCES public.rooms(id) ON DELETE CASCADE,
  host_id UUID NOT NULL REFERENCES public.player_profiles(id),
  status TEXT NOT NULL DEFAULT 'waiting'
    CHECK (status IN ('waiting', 'active', 'completed', 'cancelled')),
  starting_balance INTEGER NOT NULL DEFAULT 100 CHECK (starting_balance = 100),
  max_pokemon_per_player SMALLINT NOT NULL DEFAULT 6 CHECK (max_pokemon_per_player = 6),
  min_starting_bid INTEGER NOT NULL DEFAULT 1 CHECK (min_starting_bid >= 1),
  min_bid_increment INTEGER NOT NULL DEFAULT 1 CHECK (min_bid_increment >= 1),
  lot_duration_seconds INTEGER NOT NULL DEFAULT 30 CHECK (lot_duration_seconds = 30),
  late_bid_window_seconds INTEGER NOT NULL DEFAULT 10 CHECK (late_bid_window_seconds = 10),
  late_bid_extension_seconds INTEGER NOT NULL DEFAULT 10 CHECK (late_bid_extension_seconds = 10),
  config_snapshot JSONB NOT NULL,
  started_at TIMESTAMPTZ,
  ended_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_auction_sessions_room_id ON public.auction_sessions(room_id);
CREATE INDEX IF NOT EXISTS idx_auction_sessions_status ON public.auction_sessions(status);

DROP TRIGGER IF EXISTS trg_auction_sessions_updated_at ON public.auction_sessions;
CREATE TRIGGER trg_auction_sessions_updated_at
  BEFORE UPDATE ON public.auction_sessions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 2. player_wallets (Exactly 100 integer points per player per session)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.player_wallets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  auction_session_id UUID NOT NULL REFERENCES public.auction_sessions(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES public.player_profiles(id) ON DELETE CASCADE,
  initial_balance INTEGER NOT NULL DEFAULT 100 CHECK (initial_balance = 100),
  available_balance INTEGER NOT NULL DEFAULT 100
    CHECK (available_balance >= 0 AND available_balance <= initial_balance),
  spent_balance INTEGER NOT NULL DEFAULT 0
    CHECK (spent_balance >= 0 AND available_balance + spent_balance = initial_balance),
  pokemon_count SMALLINT NOT NULL DEFAULT 0
    CHECK (pokemon_count >= 0 AND pokemon_count <= 6),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (auction_session_id, player_id)
);

CREATE INDEX IF NOT EXISTS idx_player_wallets_room_id ON public.player_wallets(room_id);
CREATE INDEX IF NOT EXISTS idx_player_wallets_player_id ON public.player_wallets(player_id);

DROP TRIGGER IF EXISTS trg_player_wallets_updated_at ON public.player_wallets;
CREATE TRIGGER trg_player_wallets_updated_at
  BEFORE UPDATE ON public.player_wallets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 3. auction_lots (Nominated Pokémon lots; max 1 active per room/session)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.auction_lots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  auction_session_id UUID NOT NULL REFERENCES public.auction_sessions(id) ON DELETE CASCADE,
  lot_number INTEGER NOT NULL CHECK (lot_number >= 1),
  pokemon_id INTEGER NOT NULL REFERENCES public.pokemon(id),
  nominated_by UUID NOT NULL REFERENCES public.player_profiles(id),
  starting_price INTEGER NOT NULL DEFAULT 1 CHECK (starting_price >= 1),
  current_bid INTEGER NOT NULL DEFAULT 0 CHECK (current_bid >= 0),
  highest_bidder_id UUID REFERENCES public.player_profiles(id),
  bid_count INTEGER NOT NULL DEFAULT 0 CHECK (bid_count >= 0),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'active', 'sold', 'unsold', 'cancelled')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  last_bid_at TIMESTAMPTZ,
  settled_at TIMESTAMPTZ,
  winner_id UUID REFERENCES public.player_profiles(id),
  final_price INTEGER CHECK (final_price IS NULL OR final_price >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (auction_session_id, lot_number)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_auction_lots_one_active_per_session
  ON public.auction_lots(auction_session_id)
  WHERE status = 'active';

CREATE UNIQUE INDEX IF NOT EXISTS idx_auction_lots_sold_once_per_room
  ON public.auction_lots(room_id, pokemon_id)
  WHERE status = 'sold';

CREATE INDEX IF NOT EXISTS idx_auction_lots_room_status
  ON public.auction_lots(room_id, status);

DROP TRIGGER IF EXISTS trg_auction_lots_updated_at ON public.auction_lots;
CREATE TRIGGER trg_auction_lots_updated_at
  BEFORE UPDATE ON public.auction_lots
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 4. auction_bids (Immutable accepted bid records)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.auction_bids (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  auction_session_id UUID NOT NULL REFERENCES public.auction_sessions(id) ON DELETE CASCADE,
  lot_id UUID NOT NULL REFERENCES public.auction_lots(id) ON DELETE CASCADE,
  bidder_id UUID NOT NULL REFERENCES public.player_profiles(id),
  amount INTEGER NOT NULL CHECK (amount >= 1),
  client_request_id UUID,
  extended_timer BOOLEAN NOT NULL DEFAULT FALSE,
  previous_expires_at TIMESTAMPTZ NOT NULL,
  new_expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_auction_bids_idempotent_req
  ON public.auction_bids(lot_id, bidder_id, client_request_id)
  WHERE client_request_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_auction_bids_lot_created
  ON public.auction_bids(lot_id, created_at DESC);

-- -----------------------------------------------------------------------------
-- 5. wallet_transactions (Append-only auditable ledger)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.wallet_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  auction_session_id UUID NOT NULL REFERENCES public.auction_sessions(id) ON DELETE CASCADE,
  wallet_id UUID NOT NULL REFERENCES public.player_wallets(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES public.player_profiles(id),
  lot_id UUID REFERENCES public.auction_lots(id) ON DELETE RESTRICT,
  transaction_type TEXT NOT NULL
    CHECK (transaction_type IN ('initial_allocation', 'lot_settlement_debit')),
  amount INTEGER NOT NULL,
  previous_balance INTEGER NOT NULL CHECK (previous_balance >= 0),
  new_balance INTEGER NOT NULL CHECK (new_balance >= 0),
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_wallet_ledger_math CHECK (previous_balance + amount = new_balance)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_wallet_tx_one_init_per_wallet
  ON public.wallet_transactions(wallet_id)
  WHERE transaction_type = 'initial_allocation';

CREATE UNIQUE INDEX IF NOT EXISTS idx_wallet_tx_one_debit_per_lot
  ON public.wallet_transactions(lot_id)
  WHERE transaction_type = 'lot_settlement_debit' AND lot_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_wallet_tx_player_session
  ON public.wallet_transactions(auction_session_id, player_id, created_at DESC);

-- Enforce strict append-only immutability on wallet_transactions
CREATE OR REPLACE FUNCTION public.prevent_wallet_ledger_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'wallet_transactions is an append-only ledger and cannot be modified or deleted';
END;
$$;

DROP TRIGGER IF EXISTS trg_wallet_tx_immutable ON public.wallet_transactions;
CREATE TRIGGER trg_wallet_tx_immutable
  BEFORE UPDATE OR DELETE ON public.wallet_transactions
  FOR EACH ROW EXECUTE FUNCTION public.prevent_wallet_ledger_mutation();

-- -----------------------------------------------------------------------------
-- 6. player_pokemon_ownership (Winning Pokémon ownership per room)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.player_pokemon_ownership (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  auction_session_id UUID NOT NULL REFERENCES public.auction_sessions(id) ON DELETE CASCADE,
  lot_id UUID NOT NULL UNIQUE REFERENCES public.auction_lots(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL REFERENCES public.player_profiles(id),
  pokemon_id INTEGER NOT NULL REFERENCES public.pokemon(id),
  purchase_price INTEGER NOT NULL CHECK (purchase_price >= 1),
  acquired_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (room_id, pokemon_id)
);

CREATE INDEX IF NOT EXISTS idx_ownership_session_owner
  ON public.player_pokemon_ownership(auction_session_id, owner_id);

-- -----------------------------------------------------------------------------
-- 7. auction_events (Structured audit & realtime event log)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.auction_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  auction_session_id UUID NOT NULL REFERENCES public.auction_sessions(id) ON DELETE CASCADE,
  lot_id UUID REFERENCES public.auction_lots(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES public.player_profiles(id),
  event_type TEXT NOT NULL CHECK (
    event_type IN (
      'auction_started',
      'lot_nominated',
      'bid_placed',
      'timer_extended',
      'lot_sold',
      'lot_unsold',
      'auction_completed',
      'auction_cancelled'
    )
  ),
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_auction_events_session_created
  ON public.auction_events(auction_session_id, created_at DESC);

-- =============================================================================
-- Server-Authoritative Transactional Auction RPCs
-- =============================================================================

CREATE OR REPLACE FUNCTION public.get_server_time()
RETURNS TIMESTAMPTZ
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT clock_timestamp();
$$;

-- Internal helper: Atomically settle an expired active lot (idempotent)
CREATE OR REPLACE FUNCTION public._settle_lot_internal(p_lot_id UUID)
RETURNS public.auction_lots
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := clock_timestamp();
  v_lot public.auction_lots;
  v_wallet public.player_wallets;
  v_new_balance INTEGER;
  v_new_spent INTEGER;
  v_new_count SMALLINT;
BEGIN
  SELECT * INTO v_lot
  FROM public.auction_lots
  WHERE id = p_lot_id
  FOR UPDATE;

  IF v_lot.id IS NULL THEN
    RAISE EXCEPTION '[LOT_NOT_FOUND] Auction lot not found';
  END IF;

  -- Idempotent return if already finalized
  IF v_lot.status IN ('sold', 'unsold', 'cancelled') THEN
    RETURN v_lot;
  END IF;

  IF v_lot.status <> 'active' THEN
    RAISE EXCEPTION '[LOT_NOT_ACTIVE] Lot cannot be settled from status "%"', v_lot.status;
  END IF;

  IF v_now < v_lot.expires_at THEN
    RAISE EXCEPTION '[LOT_NOT_EXPIRED] Auction lot has not expired yet';
  END IF;

  IF v_lot.highest_bidder_id IS NOT NULL AND v_lot.current_bid >= v_lot.starting_price THEN
    -- Lock winning player's wallet and verify eligibility
    SELECT * INTO v_wallet
    FROM public.player_wallets
    WHERE auction_session_id = v_lot.auction_session_id
      AND player_id = v_lot.highest_bidder_id
    FOR UPDATE;

    IF v_wallet.id IS NULL THEN
      RAISE EXCEPTION '[WALLET_NOT_FOUND] Winning player wallet not found';
    END IF;

    IF v_wallet.pokemon_count >= 6 THEN
      RAISE EXCEPTION '[TEAM_FULL] Winning player already owns 6 Pokémon';
    END IF;

    IF v_wallet.available_balance < v_lot.current_bid THEN
      RAISE EXCEPTION '[INSUFFICIENT_BALANCE] Winning player balance (%) is below final bid (%)',
        v_wallet.available_balance, v_lot.current_bid;
    END IF;

    v_new_balance := v_wallet.available_balance - v_lot.current_bid;
    v_new_spent := v_wallet.spent_balance + v_lot.current_bid;
    v_new_count := v_wallet.pokemon_count + 1;

    UPDATE public.player_wallets
    SET
      available_balance = v_new_balance,
      spent_balance = v_new_spent,
      pokemon_count = v_new_count
    WHERE id = v_wallet.id;

    INSERT INTO public.wallet_transactions (
      room_id,
      auction_session_id,
      wallet_id,
      player_id,
      lot_id,
      transaction_type,
      amount,
      previous_balance,
      new_balance,
      note
    ) VALUES (
      v_lot.room_id,
      v_lot.auction_session_id,
      v_wallet.id,
      v_wallet.player_id,
      v_lot.id,
      'lot_settlement_debit',
      -v_lot.current_bid,
      v_wallet.available_balance,
      v_new_balance,
      format('Won lot #%s (Pokémon ID %s) for %s pts', v_lot.lot_number, v_lot.pokemon_id, v_lot.current_bid)
    );

    INSERT INTO public.player_pokemon_ownership (
      room_id,
      auction_session_id,
      lot_id,
      owner_id,
      pokemon_id,
      purchase_price,
      acquired_at
    ) VALUES (
      v_lot.room_id,
      v_lot.auction_session_id,
      v_lot.id,
      v_lot.highest_bidder_id,
      v_lot.pokemon_id,
      v_lot.current_bid,
      v_now
    );

    UPDATE public.auction_lots
    SET
      status = 'sold',
      settled_at = v_now,
      winner_id = v_lot.highest_bidder_id,
      final_price = v_lot.current_bid
    WHERE id = v_lot.id
    RETURNING * INTO v_lot;

    INSERT INTO public.auction_events (
      room_id, auction_session_id, lot_id, actor_id, event_type, payload
    ) VALUES (
      v_lot.room_id,
      v_lot.auction_session_id,
      v_lot.id,
      v_lot.winner_id,
      'lot_sold',
      jsonb_build_object(
        'pokemon_id', v_lot.pokemon_id,
        'winner_id', v_lot.winner_id,
        'final_price', v_lot.final_price
      )
    );
  ELSE
    -- Expired with no valid bid: mark unsold, zero wallet change
    UPDATE public.auction_lots
    SET
      status = 'unsold',
      settled_at = v_now,
      winner_id = NULL,
      final_price = NULL
    WHERE id = v_lot.id
    RETURNING * INTO v_lot;

    INSERT INTO public.auction_events (
      room_id, auction_session_id, lot_id, actor_id, event_type, payload
    ) VALUES (
      v_lot.room_id,
      v_lot.auction_session_id,
      v_lot.id,
      NULL,
      'lot_unsold',
      jsonb_build_object('pokemon_id', v_lot.pokemon_id)
    );
  END IF;

  RETURN v_lot;
END;
$$;

-- 1. Start Auction (Host-only, atomic, idempotent wallet initialization)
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
  v_session public.auction_sessions;
  v_active_count INTEGER;
  v_unready_count INTEGER;
  v_member RECORD;
  v_wallet public.player_wallets;
  v_config JSONB;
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
    RAISE EXCEPTION '[NOT_HOST] Only the room host can start the auction';
  END IF;

  -- Check if session already exists (idempotent if already active; reject if completed/cancelled)
  SELECT * INTO v_session
  FROM public.auction_sessions
  WHERE room_id = p_room_id
  FOR UPDATE;

  IF v_session.id IS NOT NULL THEN
    IF v_session.status = 'active' THEN
      RETURN v_session;
    ELSE
      RAISE EXCEPTION '[AUCTION_ALREADY_ENDED] Completed or cancelled auctions cannot be restarted';
    END IF;
  END IF;

  IF v_room.status <> 'pre_auction' THEN
    RAISE EXCEPTION '[INVALID_ROOM_STATUS] Room must be in pre_auction state to start auction (current: %)', v_room.status;
  END IF;

  SELECT
    COUNT(*)::INTEGER,
    COUNT(*) FILTER (WHERE is_ready = FALSE)::INTEGER
  INTO v_active_count, v_unready_count
  FROM public.room_members
  WHERE room_id = p_room_id AND status = 'active';

  IF v_active_count < 2 THEN
    RAISE EXCEPTION '[INSUFFICIENT_PLAYERS] At least 2 active players are required (currently %)', v_active_count;
  END IF;

  IF v_unready_count > 0 THEN
    RAISE EXCEPTION '[PLAYERS_UNREADY] All active players must be ready before starting the auction';
  END IF;

  v_config := jsonb_build_object(
    'starting_balance', 100,
    'max_pokemon_per_player', 6,
    'min_starting_bid', 1,
    'min_bid_increment', 1,
    'lot_duration_seconds', 30,
    'late_bid_window_seconds', 10,
    'late_bid_extension_seconds', 10,
    'pricing_rule', 'player_bids_only'
  );

  INSERT INTO public.auction_sessions (
    room_id,
    host_id,
    status,
    starting_balance,
    max_pokemon_per_player,
    min_starting_bid,
    min_bid_increment,
    lot_duration_seconds,
    late_bid_window_seconds,
    late_bid_extension_seconds,
    config_snapshot,
    started_at
  ) VALUES (
    p_room_id,
    v_uid,
    'active',
    100,
    6,
    1,
    1,
    30,
    10,
    10,
    v_config,
    v_now
  )
  RETURNING * INTO v_session;

  -- Initialize 100-point wallet and append-only initial ledger entry once per active player
  FOR v_member IN
    SELECT player_id
    FROM public.room_members
    WHERE room_id = p_room_id AND status = 'active'
    ORDER BY joined_at ASC
  LOOP
    INSERT INTO public.player_wallets (
      room_id, auction_session_id, player_id, initial_balance, available_balance, spent_balance, pokemon_count
    ) VALUES (
      p_room_id, v_session.id, v_member.player_id, 100, 100, 0, 0
    )
    ON CONFLICT (auction_session_id, player_id) DO NOTHING
    RETURNING * INTO v_wallet;

    IF v_wallet.id IS NOT NULL THEN
      INSERT INTO public.wallet_transactions (
        room_id,
        auction_session_id,
        wallet_id,
        player_id,
        lot_id,
        transaction_type,
        amount,
        previous_balance,
        new_balance,
        note
      ) VALUES (
        p_room_id,
        v_session.id,
        v_wallet.id,
        v_member.player_id,
        NULL,
        'initial_allocation',
        100,
        0,
        100,
        'Initial auction balance (100 points)'
      );
    END IF;
  END LOOP;

  UPDATE public.rooms
  SET status = 'in_auction'
  WHERE id = p_room_id;

  INSERT INTO public.auction_events (
    room_id, auction_session_id, actor_id, event_type, payload
  ) VALUES (
    p_room_id,
    v_session.id,
    v_uid,
    'auction_started',
    jsonb_build_object('player_count', v_active_count, 'config', v_config)
  );

  RETURN v_session;
END;
$$;

-- 2. Nominate Next Pokémon Lot (Host-only, 1 active lot at a time)
CREATE OR REPLACE FUNCTION public.nominate_pokemon_lot(
  p_room_id UUID,
  p_pokemon_id INTEGER,
  p_starting_price INTEGER DEFAULT 1
)
RETURNS public.auction_lots
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := clock_timestamp();
  v_session public.auction_sessions;
  v_active_lot public.auction_lots;
  v_next_lot_num INTEGER;
  v_lot public.auction_lots;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;

  SELECT * INTO v_session
  FROM public.auction_sessions
  WHERE room_id = p_room_id
  FOR UPDATE;

  IF v_session.id IS NULL THEN
    RAISE EXCEPTION '[SESSION_NOT_FOUND] Auction session has not started for this room';
  END IF;

  IF v_session.host_id <> v_uid THEN
    RAISE EXCEPTION '[NOT_HOST] Only the room host can nominate Pokémon';
  END IF;

  IF v_session.status <> 'active' THEN
    RAISE EXCEPTION '[AUCTION_NOT_ACTIVE] Cannot nominate Pokémon when auction status is "%"', v_session.status;
  END IF;

  IF p_starting_price < v_session.min_starting_bid THEN
    RAISE EXCEPTION '[INVALID_STARTING_PRICE] Starting price must be at least % point(s)', v_session.min_starting_bid;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.pokemon WHERE id = p_pokemon_id) THEN
    RAISE EXCEPTION '[POKEMON_NOT_FOUND] Pokémon ID % does not exist', p_pokemon_id;
  END IF;

  -- Check if an active lot exists; if expired, settle it first? Reject active unexpired lots.
  SELECT * INTO v_active_lot
  FROM public.auction_lots
  WHERE auction_session_id = v_session.id AND status = 'active'
  FOR UPDATE;

  IF v_active_lot.id IS NOT NULL THEN
    IF v_now < v_active_lot.expires_at THEN
      RAISE EXCEPTION '[LOT_ALREADY_ACTIVE] Finish the active auction lot before nominating another Pokémon';
    ELSE
      PERFORM public._settle_lot_internal(v_active_lot.id);
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.player_pokemon_ownership
    WHERE room_id = p_room_id AND pokemon_id = p_pokemon_id
  ) OR EXISTS (
    SELECT 1 FROM public.auction_lots
    WHERE room_id = p_room_id AND pokemon_id = p_pokemon_id AND status = 'sold'
  ) THEN
    RAISE EXCEPTION '[POKEMON_ALREADY_SOLD] This Pokémon has already been sold in this room';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.player_wallets
    WHERE auction_session_id = v_session.id
      AND pokemon_count < v_session.max_pokemon_per_player
      AND available_balance >= p_starting_price
  ) THEN
    RAISE EXCEPTION '[NO_ELIGIBLE_BIDDERS] No player has remaining roster slots and sufficient balance for this starting price';
  END IF;

  SELECT COALESCE(MAX(lot_number), 0) + 1 INTO v_next_lot_num
  FROM public.auction_lots
  WHERE auction_session_id = v_session.id;

  INSERT INTO public.auction_lots (
    room_id,
    auction_session_id,
    lot_number,
    pokemon_id,
    nominated_by,
    starting_price,
    current_bid,
    highest_bidder_id,
    bid_count,
    status,
    started_at,
    expires_at
  ) VALUES (
    p_room_id,
    v_session.id,
    v_next_lot_num,
    p_pokemon_id,
    v_uid,
    p_starting_price,
    0,
    NULL,
    0,
    'active',
    v_now,
    v_now + make_interval(secs => v_session.lot_duration_seconds)
  )
  RETURNING * INTO v_lot;

  INSERT INTO public.auction_events (
    room_id, auction_session_id, lot_id, actor_id, event_type, payload
  ) VALUES (
    p_room_id,
    v_session.id,
    v_lot.id,
    v_uid,
    'lot_nominated',
    jsonb_build_object(
      'lot_number', v_lot.lot_number,
      'pokemon_id', v_lot.pokemon_id,
      'starting_price', v_lot.starting_price,
      'expires_at', v_lot.expires_at
    )
  );

  RETURN v_lot;
END;
$$;

-- 3. Place Bid (Server-Authoritative, Serialized via Row Locks, Late-Bid Extension)
CREATE OR REPLACE FUNCTION public.place_bid(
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
  v_existing_bid public.auction_bids;
  v_min_valid_bid INTEGER;
  v_remaining INTERVAL;
  v_prev_expires TIMESTAMPTZ;
  v_new_expires TIMESTAMPTZ;
  v_extended BOOLEAN := FALSE;
  v_bid public.auction_bids;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;

  -- Lock the lot first to serialize concurrent bids on this lot
  SELECT * INTO v_lot
  FROM public.auction_lots
  WHERE id = p_lot_id
  FOR UPDATE;

  IF v_lot.id IS NULL THEN
    RAISE EXCEPTION '[LOT_NOT_FOUND] Auction lot not found';
  END IF;

  -- Idempotent retry guard if client retries same request UUID
  IF p_client_request_id IS NOT NULL THEN
    SELECT * INTO v_existing_bid
    FROM public.auction_bids
    WHERE lot_id = p_lot_id
      AND bidder_id = v_uid
      AND client_request_id = p_client_request_id;

    IF v_existing_bid.id IS NOT NULL THEN
      RETURN jsonb_build_object(
        'bid', row_to_json(v_existing_bid),
        'lot', row_to_json(v_lot),
        'idempotent_replay', TRUE
      );
    END IF;
  END IF;

  SELECT * INTO v_session
  FROM public.auction_sessions
  WHERE id = v_lot.auction_session_id;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE id = v_lot.room_id;

  IF NOT public.is_active_room_member(v_lot.room_id, v_uid) THEN
    RAISE EXCEPTION '[NOT_ROOM_MEMBER] Only active members of this room may bid';
  END IF;

  IF v_room.status <> 'in_auction' OR v_session.status <> 'active' THEN
    RAISE EXCEPTION '[AUCTION_NOT_ACTIVE] This auction is not currently active';
  END IF;

  IF v_lot.status <> 'active' THEN
    RAISE EXCEPTION '[LOT_NOT_ACTIVE] Bidding is closed for this lot (status: %)', v_lot.status;
  END IF;

  IF v_now >= v_lot.expires_at THEN
    RAISE EXCEPTION '[AUCTION_EXPIRED] Time has expired for this auction lot';
  END IF;

  IF v_lot.highest_bidder_id = v_uid THEN
    RAISE EXCEPTION '[SELF_OUTBID] You are already the highest bidder on this lot';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.player_pokemon_ownership
    WHERE room_id = v_lot.room_id AND pokemon_id = v_lot.pokemon_id
  ) THEN
    RAISE EXCEPTION '[POKEMON_ALREADY_SOLD] This Pokémon has already been sold in this room';
  END IF;

  -- Lock bidder's wallet to validate team slots and available balance
  SELECT * INTO v_wallet
  FROM public.player_wallets
  WHERE auction_session_id = v_lot.auction_session_id
    AND player_id = v_uid
  FOR UPDATE;

  IF v_wallet.id IS NULL THEN
    RAISE EXCEPTION '[WALLET_NOT_FOUND] Player wallet not initialized for this auction';
  END IF;

  IF v_wallet.pokemon_count >= v_session.max_pokemon_per_player THEN
    RAISE EXCEPTION '[TEAM_FULL] You already own the maximum of % Pokémon', v_session.max_pokemon_per_player;
  END IF;

  IF v_lot.highest_bidder_id IS NULL THEN
    v_min_valid_bid := GREATEST(v_lot.starting_price, v_session.min_starting_bid);
  ELSE
    v_min_valid_bid := v_lot.current_bid + v_session.min_bid_increment;
  END IF;

  IF p_amount IS NULL OR p_amount < v_min_valid_bid THEN
    RAISE EXCEPTION '[BID_TOO_LOW] Bid must be at least % point(s)', v_min_valid_bid;
  END IF;

  IF v_wallet.available_balance < p_amount THEN
    RAISE EXCEPTION '[INSUFFICIENT_BALANCE] Insufficient balance: you have % point(s) available', v_wallet.available_balance;
  END IF;

  -- Late-bid countdown rule: a valid bid during final 10 seconds resets countdown to 10 seconds
  v_prev_expires := v_lot.expires_at;
  v_remaining := v_lot.expires_at - v_now;
  IF v_remaining <= make_interval(secs => v_session.late_bid_window_seconds) THEN
    v_new_expires := v_now + make_interval(secs => v_session.late_bid_extension_seconds);
    v_extended := TRUE;
  ELSE
    v_new_expires := v_lot.expires_at;
    v_extended := FALSE;
  END IF;

  UPDATE public.auction_lots
  SET
    current_bid = p_amount,
    highest_bidder_id = v_uid,
    bid_count = bid_count + 1,
    last_bid_at = v_now,
    expires_at = v_new_expires
  WHERE id = v_lot.id
  RETURNING * INTO v_lot;

  INSERT INTO public.auction_bids (
    room_id,
    auction_session_id,
    lot_id,
    bidder_id,
    amount,
    client_request_id,
    extended_timer,
    previous_expires_at,
    new_expires_at,
    created_at
  ) VALUES (
    v_lot.room_id,
    v_lot.auction_session_id,
    v_lot.id,
    v_uid,
    p_amount,
    p_client_request_id,
    v_extended,
    v_prev_expires,
    v_new_expires,
    v_now
  )
  RETURNING * INTO v_bid;

  INSERT INTO public.auction_events (
    room_id, auction_session_id, lot_id, actor_id, event_type, payload
  ) VALUES (
    v_lot.room_id,
    v_lot.auction_session_id,
    v_lot.id,
    v_uid,
    'bid_placed',
    jsonb_build_object('amount', p_amount, 'extended_timer', v_extended, 'expires_at', v_new_expires)
  );

  IF v_extended THEN
    INSERT INTO public.auction_events (
      room_id, auction_session_id, lot_id, actor_id, event_type, payload
    ) VALUES (
      v_lot.room_id,
      v_lot.auction_session_id,
      v_lot.id,
      v_uid,
      'timer_extended',
      jsonb_build_object('new_expires_at', v_new_expires)
    );
  END IF;

  RETURN jsonb_build_object(
    'bid', row_to_json(v_bid),
    'lot', row_to_json(v_lot),
    'idempotent_replay', FALSE
  );
END;
$$;

-- 4. Settle Expired Lot (Callable by any active room member once server time >= expires_at)
-- Safe against host disconnect, duplicate calls, or premature client triggers.
CREATE OR REPLACE FUNCTION public.settle_expired_lot(p_lot_id UUID)
RETURNS public.auction_lots
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_lot public.auction_lots;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;

  SELECT * INTO v_lot
  FROM public.auction_lots
  WHERE id = p_lot_id;

  IF v_lot.id IS NULL THEN
    RAISE EXCEPTION '[LOT_NOT_FOUND] Auction lot not found';
  END IF;

  IF NOT public.is_active_room_member(v_lot.room_id, v_uid) THEN
    RAISE EXCEPTION '[NOT_ROOM_MEMBER] Only active members of this room may settle expired lots';
  END IF;

  RETURN public._settle_lot_internal(p_lot_id);
END;
$$;

-- 5. End Auction Session (Host-only, preserves all completed sales & transactions)
CREATE OR REPLACE FUNCTION public.end_auction_session(p_room_id UUID)
RETURNS public.auction_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := clock_timestamp();
  v_session public.auction_sessions;
  v_active_lot public.auction_lots;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;

  SELECT * INTO v_session
  FROM public.auction_sessions
  WHERE room_id = p_room_id
  FOR UPDATE;

  IF v_session.id IS NULL THEN
    RAISE EXCEPTION '[SESSION_NOT_FOUND] Auction session not found';
  END IF;

  IF v_session.host_id <> v_uid THEN
    RAISE EXCEPTION '[NOT_HOST] Only the room host can end the auction';
  END IF;

  IF v_session.status IN ('completed', 'cancelled') THEN
    RETURN v_session;
  END IF;

  -- Handle any remaining active lot cleanly without altering past settled lots
  SELECT * INTO v_active_lot
  FROM public.auction_lots
  WHERE auction_session_id = v_session.id AND status = 'active'
  FOR UPDATE;

  IF v_active_lot.id IS NOT NULL THEN
    IF v_now >= v_active_lot.expires_at THEN
      PERFORM public._settle_lot_internal(v_active_lot.id);
    ELSE
      UPDATE public.auction_lots
      SET status = 'cancelled', settled_at = v_now
      WHERE id = v_active_lot.id;
    END IF;
  END IF;

  UPDATE public.auction_sessions
  SET status = 'completed', ended_at = v_now
  WHERE id = v_session.id
  RETURNING * INTO v_session;

  UPDATE public.rooms
  SET status = 'completed'
  WHERE id = p_room_id;

  INSERT INTO public.auction_events (
    room_id, auction_session_id, actor_id, event_type, payload
  ) VALUES (
    p_room_id,
    v_session.id,
    v_uid,
    'auction_completed',
    jsonb_build_object('ended_at', v_now)
  );

  RETURN v_session;
END;
$$;

-- =============================================================================
-- Row Level Security Policies (Strictly scoped to active room members)
-- Direct INSERT/UPDATE/DELETE disabled for clients on all financial/auction tables.
-- =============================================================================
ALTER TABLE public.auction_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auction_lots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auction_bids ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_pokemon_ownership ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auction_events ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON
  public.auction_sessions,
  public.player_wallets,
  public.auction_lots,
  public.auction_bids,
  public.wallet_transactions,
  public.player_pokemon_ownership,
  public.auction_events
TO authenticated;

REVOKE ALL ON FUNCTION
  public.get_server_time(),
  public._settle_lot_internal(UUID),
  public.start_auction_session(UUID),
  public.nominate_pokemon_lot(UUID, INTEGER, INTEGER),
  public.place_bid(UUID, INTEGER, UUID),
  public.settle_expired_lot(UUID),
  public.end_auction_session(UUID)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.get_server_time(),
  public.start_auction_session(UUID),
  public.nominate_pokemon_lot(UUID, INTEGER, INTEGER),
  public.place_bid(UUID, INTEGER, UUID),
  public.settle_expired_lot(UUID),
  public.end_auction_session(UUID)
TO authenticated;

-- Helper policy predicate: active room member or host
DROP POLICY IF EXISTS "Room members can view auction_sessions" ON public.auction_sessions;
CREATE POLICY "Room members can view auction_sessions"
  ON public.auction_sessions FOR SELECT
  TO authenticated
  USING (
    host_id = auth.uid()
    OR public.is_active_room_member(room_id, auth.uid())
  );

DROP POLICY IF EXISTS "Room members can view player_wallets" ON public.player_wallets;
CREATE POLICY "Room members can view player_wallets"
  ON public.player_wallets FOR SELECT
  TO authenticated
  USING (public.is_active_room_member(room_id, auth.uid()));

DROP POLICY IF EXISTS "Room members can view auction_lots" ON public.auction_lots;
CREATE POLICY "Room members can view auction_lots"
  ON public.auction_lots FOR SELECT
  TO authenticated
  USING (public.is_active_room_member(room_id, auth.uid()));

DROP POLICY IF EXISTS "Room members can view auction_bids" ON public.auction_bids;
CREATE POLICY "Room members can view auction_bids"
  ON public.auction_bids FOR SELECT
  TO authenticated
  USING (public.is_active_room_member(room_id, auth.uid()));

-- Players can view their own wallet transaction history within rooms they belong to
DROP POLICY IF EXISTS "Players can view own wallet_transactions" ON public.wallet_transactions;
CREATE POLICY "Players can view own wallet_transactions"
  ON public.wallet_transactions FOR SELECT
  TO authenticated
  USING (
    player_id = auth.uid()
    AND public.is_active_room_member(room_id, auth.uid())
  );

DROP POLICY IF EXISTS "Room members can view ownership records" ON public.player_pokemon_ownership;
CREATE POLICY "Room members can view ownership records"
  ON public.player_pokemon_ownership FOR SELECT
  TO authenticated
  USING (public.is_active_room_member(room_id, auth.uid()));

DROP POLICY IF EXISTS "Room members can view auction_events" ON public.auction_events;
CREATE POLICY "Room members can view auction_events"
  ON public.auction_events FOR SELECT
  TO authenticated
  USING (public.is_active_room_member(room_id, auth.uid()));

-- =============================================================================
-- Enable Realtime Replication for Live Bidding, Timers, Wallets & Teams
-- =============================================================================
ALTER TABLE public.auction_sessions REPLICA IDENTITY FULL;
ALTER TABLE public.player_wallets REPLICA IDENTITY FULL;
ALTER TABLE public.auction_lots REPLICA IDENTITY FULL;
ALTER TABLE public.auction_bids REPLICA IDENTITY FULL;
ALTER TABLE public.player_pokemon_ownership REPLICA IDENTITY FULL;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH tbl IN ARRAY ARRAY[
      'auction_sessions',
      'player_wallets',
      'auction_lots',
      'auction_bids',
      'player_pokemon_ownership'
    ]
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
