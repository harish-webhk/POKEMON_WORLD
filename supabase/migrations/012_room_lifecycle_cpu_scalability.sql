-- =============================================================================
-- Pokémon Draft Arena — Migration 012:
-- Strict Server-Side Room Lifecycle, Human Matchmaking Queue,
-- Server-Authoritative CPU Opponents (Draft / Auction / 6v6 Battle),
-- Privacy-Minimized Stats, and Production Scalability Indexes
-- Incremental migration preserving Migrations 001–011.
-- =============================================================================

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- -----------------------------------------------------------------------------
-- 1. Expand rooms Schema with Complete Lifecycle Statuses, Game Mode & CPU Meta
-- -----------------------------------------------------------------------------
ALTER TABLE public.rooms
  DROP CONSTRAINT IF EXISTS rooms_status_check;

ALTER TABLE public.rooms
  ADD CONSTRAINT rooms_status_check
  CHECK (status IN (
    'waiting',
    'pre_auction',
    'in_draft',
    'in_auction',
    'in_battle',
    'completed',
    'closed',
    'cancelled',
    'expired',
    'archived'
  ));

ALTER TABLE public.rooms
  ADD COLUMN IF NOT EXISTS game_mode TEXT NOT NULL DEFAULT 'draft',
  ADD COLUMN IF NOT EXISTS is_cpu_match BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS cpu_difficulty TEXT,
  ADD COLUMN IF NOT EXISTS cpu_trainer_name TEXT,
  ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS expired_at TIMESTAMPTZ;

ALTER TABLE public.rooms
  DROP CONSTRAINT IF EXISTS chk_rooms_game_mode,
  DROP CONSTRAINT IF EXISTS chk_rooms_cpu_difficulty,
  DROP CONSTRAINT IF EXISTS rooms_min_players_check;

ALTER TABLE public.rooms
  ADD CONSTRAINT chk_rooms_game_mode
    CHECK (game_mode IN ('draft', 'auction')),
  ADD CONSTRAINT chk_rooms_cpu_difficulty
    CHECK (cpu_difficulty IS NULL OR cpu_difficulty IN ('easy', 'normal', 'hard')),
  ADD CONSTRAINT rooms_min_players_check
    CHECK (min_players BETWEEN 1 AND 8);

-- -----------------------------------------------------------------------------
-- 2. Extend Draft, Auction & Battle Tables to Support Server CPU Opponents
--    (Zero fake human rows in auth.users or player_profiles!)
-- -----------------------------------------------------------------------------
-- 2a. Draft Tables
ALTER TABLE public.draft_sessions
  ALTER COLUMN current_player_id DROP NOT NULL;

ALTER TABLE public.draft_sessions
  ADD COLUMN IF NOT EXISTS current_turn_is_cpu BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.match_random_draws
  ALTER COLUMN drawn_by DROP NOT NULL;

ALTER TABLE public.match_random_draws
  ADD COLUMN IF NOT EXISTS drawn_by_cpu BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.draft_private_turns
  ALTER COLUMN active_player_id DROP NOT NULL;

ALTER TABLE public.draft_private_turns
  ADD COLUMN IF NOT EXISTS is_cpu BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.draft_team_slots
  ALTER COLUMN player_id DROP NOT NULL;

ALTER TABLE public.draft_team_slots
  ADD COLUMN IF NOT EXISTS is_cpu BOOLEAN NOT NULL DEFAULT FALSE;

-- Safely drop auto-named UNIQUE constraints across draft_team_slots, player_wallets, and battle_turn_actions
DO $$
DECLARE
  v_con RECORD;
BEGIN
  FOR v_con IN
    SELECT conrelid::regclass AS tbl, conname
    FROM pg_constraint
    WHERE contype = 'u'
      AND connamespace = 'public'::regnamespace
      AND conrelid IN (
        'public.draft_team_slots'::regclass,
        'public.player_wallets'::regclass,
        'public.battle_turn_actions'::regclass
      )
      AND pg_get_constraintdef(oid) ~* '(player_id|auction_session_id, player_id|slot_number|action_type)'
      AND NOT (conrelid = 'public.draft_team_slots'::regclass AND pg_get_constraintdef(oid) = 'UNIQUE (draft_session_id, pokemon_id)')
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT IF EXISTS %I;', v_con.tbl, v_con.conname);
  END LOOP;
END;
$$;

DROP INDEX IF EXISTS public.idx_draft_slots_human_unique;
CREATE UNIQUE INDEX idx_draft_slots_human_unique
  ON public.draft_team_slots (draft_session_id, player_id, slot_number)
  WHERE player_id IS NOT NULL;

DROP INDEX IF EXISTS public.idx_draft_slots_cpu_unique;
CREATE UNIQUE INDEX idx_draft_slots_cpu_unique
  ON public.draft_team_slots (draft_session_id, slot_number)
  WHERE is_cpu = TRUE;

ALTER TABLE public.draft_passed_pokemon
  ALTER COLUMN player_id DROP NOT NULL;

ALTER TABLE public.draft_passed_pokemon
  ADD COLUMN IF NOT EXISTS is_cpu BOOLEAN NOT NULL DEFAULT FALSE;

-- 2b. Auction Tables (Wallets, Lots, Bids, Ledger, Ownership)
ALTER TABLE public.player_wallets
  ALTER COLUMN player_id DROP NOT NULL;

ALTER TABLE public.player_wallets
  ADD COLUMN IF NOT EXISTS is_cpu BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS cpu_label TEXT;

-- Dynamic cleanup handled in block above; explicit fallback retained cleanly
ALTER TABLE public.player_wallets
  DROP CONSTRAINT IF EXISTS player_wallets_auction_session_id_player_id_key;

DROP INDEX IF EXISTS public.idx_wallets_human_unique;
CREATE UNIQUE INDEX idx_wallets_human_unique
  ON public.player_wallets (auction_session_id, player_id)
  WHERE player_id IS NOT NULL;

DROP INDEX IF EXISTS public.idx_wallets_cpu_unique;
CREATE UNIQUE INDEX idx_wallets_cpu_unique
  ON public.player_wallets (auction_session_id)
  WHERE is_cpu = TRUE;

ALTER TABLE public.wallet_transactions
  ALTER COLUMN player_id DROP NOT NULL;

ALTER TABLE public.wallet_transactions
  ADD COLUMN IF NOT EXISTS is_cpu BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.auction_lots
  ADD COLUMN IF NOT EXISTS highest_bidder_is_cpu BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS winner_is_cpu BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.auction_bids
  ALTER COLUMN bidder_id DROP NOT NULL;

ALTER TABLE public.auction_bids
  ADD COLUMN IF NOT EXISTS is_cpu BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS cpu_label TEXT;

ALTER TABLE public.player_pokemon_ownership
  ALTER COLUMN owner_id DROP NOT NULL;

ALTER TABLE public.player_pokemon_ownership
  ADD COLUMN IF NOT EXISTS is_cpu BOOLEAN NOT NULL DEFAULT FALSE;

-- 2c. Battle Tables
ALTER TABLE public.battle_matches
  ALTER COLUMN team_b_player_id DROP NOT NULL;

ALTER TABLE public.battle_matches
  ADD COLUMN IF NOT EXISTS team_b_is_cpu BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS cpu_difficulty TEXT,
  ADD COLUMN IF NOT EXISTS cpu_trainer_name TEXT;

ALTER TABLE public.battle_slots
  ALTER COLUMN player_id DROP NOT NULL;

ALTER TABLE public.battle_slots
  ADD COLUMN IF NOT EXISTS is_cpu BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.battle_turn_actions
  ALTER COLUMN player_id DROP NOT NULL;

ALTER TABLE public.battle_turn_actions
  ADD COLUMN IF NOT EXISTS is_cpu BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.battle_turn_actions
  DROP CONSTRAINT IF EXISTS battle_turn_actions_battle_id_round_number_player_id_action_key;

DROP INDEX IF EXISTS public.idx_battle_actions_human_unique;
CREATE UNIQUE INDEX idx_battle_actions_human_unique
  ON public.battle_turn_actions (battle_id, round_number, player_id, action_type)
  WHERE player_id IS NOT NULL;

DROP INDEX IF EXISTS public.idx_battle_actions_cpu_unique;
CREATE UNIQUE INDEX idx_battle_actions_cpu_unique
  ON public.battle_turn_actions (battle_id, round_number, side, action_type)
  WHERE is_cpu = TRUE;

-- -----------------------------------------------------------------------------
-- 3. Human Matchmaking Queue Table (Strict Queue, No Fake Human Profiles)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.matchmaking_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id UUID NOT NULL REFERENCES public.player_profiles(id) ON DELETE CASCADE,
  game_mode TEXT NOT NULL CHECK (game_mode IN ('draft', 'auction')),
  preferences JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'searching'
    CHECK (status IN ('searching', 'matched', 'cancelled', 'expired')),
  matched_room_id UUID REFERENCES public.rooms(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + interval '5 minutes')
);

DROP TRIGGER IF EXISTS trg_matchmaking_queue_updated_at ON public.matchmaking_queue;
CREATE TRIGGER trg_matchmaking_queue_updated_at
  BEFORE UPDATE ON public.matchmaking_queue
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.matchmaking_queue ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.matchmaking_queue TO authenticated;

DROP POLICY IF EXISTS "Players can view own matchmaking queue rows" ON public.matchmaking_queue;
CREATE POLICY "Players can view own matchmaking queue rows"
  ON public.matchmaking_queue FOR SELECT
  TO authenticated
  USING (player_id = auth.uid());

-- -----------------------------------------------------------------------------
-- 4. Production Scalability Indexes (Active Rooms, Members, Queue, Sessions)
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_rooms_active_status_mode_created
  ON public.rooms (status, game_mode, created_at DESC)
  WHERE status IN ('waiting', 'pre_auction', 'in_draft', 'in_auction', 'in_battle');

CREATE INDEX IF NOT EXISTS idx_room_members_player_active_lookup
  ON public.room_members (player_id, joined_at DESC)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_room_members_room_active
  ON public.room_members (room_id, player_id)
  WHERE status = 'active';

CREATE UNIQUE INDEX IF NOT EXISTS idx_mm_one_active_per_player
  ON public.matchmaking_queue (player_id)
  WHERE status = 'searching';

CREATE INDEX IF NOT EXISTS idx_mm_searching_mode_fifo
  ON public.matchmaking_queue (game_mode, created_at ASC)
  WHERE status = 'searching';

CREATE INDEX IF NOT EXISTS idx_auction_bids_lot_amount_desc
  ON public.auction_bids (lot_id, amount DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_draft_slots_session_side
  ON public.draft_team_slots (draft_session_id, is_cpu, slot_number);

CREATE INDEX IF NOT EXISTS idx_battle_matches_room_active
  ON public.battle_matches (room_id, phase)
  WHERE status <> 'archived';

CREATE INDEX IF NOT EXISTS idx_battle_events_battle_seq
  ON public.battle_events (battle_id, seq ASC);

-- -----------------------------------------------------------------------------
-- 5. Canonical Room Status Predicate & Lifecycle Triggers
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_room_status_active(p_status TEXT)
RETURNS BOOLEAN
LANGUAGE SQL
IMMUTABLE
AS $$
  SELECT p_status IN ('waiting', 'pre_auction', 'in_draft', 'in_auction', 'in_battle');
$$;

-- Ensure battle completion automatically transitions the room to 'completed'
CREATE OR REPLACE FUNCTION public._sync_room_on_battle_phase()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.phase = 'completed' AND (OLD.phase IS DISTINCT FROM 'completed') THEN
    UPDATE public.rooms
    SET
      status = 'completed',
      completed_at = COALESCE(completed_at, clock_timestamp())
    WHERE id = NEW.room_id
      AND status NOT IN ('closed', 'cancelled', 'expired', 'archived');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_rooms_sync_battle_completed ON public.battle_matches;
CREATE TRIGGER trg_rooms_sync_battle_completed
  AFTER UPDATE OF phase ON public.battle_matches
  FOR EACH ROW
  EXECUTE FUNCTION public._sync_room_on_battle_phase();

-- -----------------------------------------------------------------------------
-- 6. Server-Enforced Active Rooms & Completed History RPCs
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_my_active_rooms(
  p_game_mode TEXT DEFAULT NULL
)
RETURNS TABLE (
  id UUID,
  room_name TEXT,
  invite_code TEXT,
  host_id UUID,
  max_players SMALLINT,
  min_players SMALLINT,
  status TEXT,
  game_mode TEXT,
  is_cpu_match BOOLEAN,
  cpu_difficulty TEXT,
  cpu_trainer_name TEXT,
  created_at TIMESTAMPTZ,
  started_at TIMESTAMPTZ,
  my_role TEXT,
  my_ready BOOLEAN,
  active_player_count INTEGER,
  stage_label TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    r.id,
    r.room_name,
    r.invite_code,
    r.host_id,
    r.max_players,
    r.min_players,
    r.status,
    r.game_mode,
    r.is_cpu_match,
    r.cpu_difficulty,
    r.cpu_trainer_name,
    r.created_at,
    r.started_at,
    rm.role AS my_role,
    rm.is_ready AS my_ready,
    (
      (SELECT COUNT(*)::INTEGER FROM public.room_members m WHERE m.room_id = r.id AND m.status = 'active')
      + CASE WHEN r.is_cpu_match THEN 1 ELSE 0 END
    ) AS active_player_count,
    CASE
      WHEN r.status = 'waiting' THEN 'Waiting in Lobby'
      WHEN r.status = 'pre_auction' THEN 'Match Setup'
      WHEN r.status = 'in_draft' AND EXISTS (SELECT 1 FROM public.draft_sessions ds WHERE ds.room_id = r.id AND ds.status = 'completed')
        THEN 'Draft Complete · Ready for Battle'
      WHEN r.status = 'in_draft' THEN 'Draft in Progress'
      WHEN r.status = 'in_auction' THEN 'Auction in Progress'
      WHEN r.status = 'in_battle' THEN '6v6 Battle in Progress'
      ELSE r.status
    END AS stage_label
  FROM public.room_members rm
  JOIN public.rooms r ON r.id = rm.room_id
  WHERE rm.player_id = v_uid
    AND rm.status = 'active'
    AND public.is_room_status_active(r.status)
    AND (p_game_mode IS NULL OR r.game_mode = p_game_mode)
  ORDER BY rm.joined_at DESC, r.created_at DESC;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_my_completed_rooms(
  p_game_mode TEXT DEFAULT NULL,
  p_limit INTEGER DEFAULT 15,
  p_offset INTEGER DEFAULT 0
)
RETURNS TABLE (
  id UUID,
  room_name TEXT,
  invite_code TEXT,
  host_id UUID,
  status TEXT,
  game_mode TEXT,
  is_cpu_match BOOLEAN,
  cpu_difficulty TEXT,
  cpu_trainer_name TEXT,
  created_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  closed_at TIMESTAMPTZ,
  winner_side TEXT,
  winner_player_id UUID
)
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_lim INTEGER := LEAST(GREATEST(COALESCE(p_limit, 15), 1), 50);
  v_off INTEGER := GREATEST(COALESCE(p_offset, 0), 0);
BEGIN
  IF v_uid IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    r.id,
    r.room_name,
    r.invite_code,
    r.host_id,
    r.status,
    r.game_mode,
    r.is_cpu_match,
    r.cpu_difficulty,
    r.cpu_trainer_name,
    r.created_at,
    r.completed_at,
    r.closed_at,
    bm.winner_side,
    bm.winner_player_id
  FROM public.room_members rm
  JOIN public.rooms r ON r.id = rm.room_id
  LEFT JOIN LATERAL (
    SELECT m.winner_side, m.winner_player_id
    FROM public.battle_matches m
    WHERE m.room_id = r.id
    ORDER BY m.battle_number DESC, m.created_at DESC
    LIMIT 1
  ) bm ON TRUE
  WHERE rm.player_id = v_uid
    AND NOT public.is_room_status_active(r.status)
    AND (p_game_mode IS NULL OR r.game_mode = p_game_mode)
  ORDER BY COALESCE(r.completed_at, r.closed_at, r.cancelled_at, r.created_at) DESC
  LIMIT v_lim OFFSET v_off;
END;
$$;

-- -----------------------------------------------------------------------------
-- 7. Harden Privacy-Minimized Stats, Room Creation, Joining, Leaving & Closing
-- -----------------------------------------------------------------------------
-- Drop prior signature cleanly if return type differs (JSONB vs JSON)
DROP FUNCTION IF EXISTS public.get_player_profile_stats();

CREATE OR REPLACE FUNCTION public.get_player_profile_stats()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_rooms_created INTEGER := 0;
  v_rooms_joined INTEGER := 0;
  v_active_room UUID := NULL;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('rooms_created', 0, 'rooms_joined', 0, 'active_room_id', NULL);
  END IF;

  SELECT COUNT(*)::INTEGER INTO v_rooms_created
  FROM public.rooms
  WHERE host_id = v_uid;

  SELECT COUNT(*)::INTEGER INTO v_rooms_joined
  FROM public.room_members
  WHERE player_id = v_uid AND status = 'active';

  SELECT rm.room_id INTO v_active_room
  FROM public.room_members rm
  JOIN public.rooms r ON r.id = rm.room_id
  WHERE rm.player_id = v_uid
    AND rm.status = 'active'
    AND public.is_room_status_active(r.status)
  ORDER BY rm.joined_at DESC
  LIMIT 1;

  RETURN jsonb_build_object(
    'rooms_created', v_rooms_created,
    'rooms_joined', v_rooms_joined,
    'active_room_id', v_active_room
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_online_multiplayer_summary()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
DECLARE
  v_active_players INTEGER := 0;
  v_active_rooms INTEGER := 0;
  v_waiting_rooms INTEGER := 0;
  v_searching_players INTEGER := 0;
BEGIN
  SELECT COUNT(DISTINCT rm.player_id)::INTEGER INTO v_active_players
  FROM public.room_members rm
  JOIN public.rooms r ON r.id = rm.room_id
  WHERE rm.status = 'active'
    AND public.is_room_status_active(r.status);

  SELECT
    COUNT(*) FILTER (WHERE public.is_room_status_active(status))::INTEGER,
    COUNT(*) FILTER (WHERE status = 'waiting')::INTEGER
  INTO v_active_rooms, v_waiting_rooms
  FROM public.rooms;

  SELECT COUNT(*)::INTEGER INTO v_searching_players
  FROM public.matchmaking_queue
  WHERE status = 'searching' AND expires_at > clock_timestamp();

  RETURN jsonb_build_object(
    'waiting_rooms_count', COALESCE(v_waiting_rooms, 0),
    'active_rooms_count', COALESCE(v_active_rooms, 0),
    'active_trainers_count', COALESCE(v_active_players, 0),
    'active_players', COALESCE(v_active_players, 0),
    'active_rooms', COALESCE(v_active_rooms, 0),
    'waiting_rooms', COALESCE(v_waiting_rooms, 0),
    'searching_players', COALESCE(v_searching_players, 0),
    'computed_at', clock_timestamp()
  );
END;
$$;

-- Upgrade create_private_room to support game_mode while keeping 3-arg compatibility
DROP FUNCTION IF EXISTS public.create_private_room(TEXT, INTEGER);
DROP FUNCTION IF EXISTS public.create_private_room(TEXT, INTEGER, UUID);

CREATE OR REPLACE FUNCTION public.create_private_room(
  p_room_name TEXT,
  p_max_players INTEGER DEFAULT 8,
  p_client_request_id UUID DEFAULT NULL,
  p_game_mode TEXT DEFAULT 'draft'
)
RETURNS public.rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_name TEXT := TRIM(COALESCE(p_room_name, ''));
  v_mode TEXT := CASE WHEN LOWER(COALESCE(p_game_mode, 'draft')) = 'auction' THEN 'auction' ELSE 'draft' END;
  v_onboarded BOOLEAN;
  v_existing public.rooms;
  v_room public.rooms;
  v_code TEXT;
  v_attempt INTEGER := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to create a room';
  END IF;

  SELECT onboarding_completed INTO v_onboarded
  FROM public.player_profiles
  WHERE id = v_uid;

  IF NOT COALESCE(v_onboarded, FALSE) THEN
    RAISE EXCEPTION 'Complete player onboarding before creating a room';
  END IF;

  IF char_length(v_name) < 2 OR char_length(v_name) > 60 THEN
    RAISE EXCEPTION 'Room name must be between 2 and 60 characters';
  END IF;

  IF p_max_players < 2 OR p_max_players > 8 THEN
    RAISE EXCEPTION 'Maximum players must be between 2 and 8';
  END IF;

  IF p_client_request_id IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM public.rooms
    WHERE host_id = v_uid AND client_request_id = p_client_request_id;
    IF v_existing.id IS NOT NULL THEN
      RETURN v_existing;
    END IF;
  END IF;

  LOOP
    v_attempt := v_attempt + 1;
    v_code := UPPER(SUBSTRING(REPLACE(encode(extensions.gen_random_bytes(6), 'hex'), '0', 'X') FROM 1 FOR 8));
    BEGIN
      INSERT INTO public.rooms (
        room_name,
        invite_code,
        host_id,
        max_players,
        min_players,
        status,
        game_mode,
        is_cpu_match,
        client_request_id
      ) VALUES (
        v_name,
        v_code,
        v_uid,
        p_max_players::SMALLINT,
        2,
        'waiting',
        v_mode,
        FALSE,
        p_client_request_id
      )
      RETURNING * INTO v_room;
      EXIT;
    EXCEPTION WHEN unique_violation THEN
      IF v_attempt >= 8 THEN
        RAISE EXCEPTION 'Unable to allocate unique invite code; please retry';
      END IF;
    END;
  END LOOP;

  INSERT INTO public.room_members (room_id, player_id, role, is_ready, status)
  VALUES (v_room.id, v_uid, 'host', FALSE, 'active');

  RETURN v_room;
END;
$$;

-- Solo Room vs Server-Controlled CPU Bot
CREATE OR REPLACE FUNCTION public.create_cpu_room(
  p_room_name TEXT DEFAULT 'Solo CPU Match',
  p_game_mode TEXT DEFAULT 'draft',
  p_cpu_difficulty TEXT DEFAULT 'normal',
  p_client_request_id UUID DEFAULT NULL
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

  IF v_diff NOT IN ('easy', 'normal', 'hard') THEN
    RAISE EXCEPTION 'Invalid CPU difficulty "%"; choose easy, normal, or hard', v_diff;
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

  RETURN v_room;
END;
$$;

-- Hardened close_room: Host-only; completed rooms stay read-only completed
CREATE OR REPLACE FUNCTION public.close_room(p_room_id UUID)
RETURNS public.rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.rooms;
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
    RAISE EXCEPTION '[HOST_ONLY] Only the room host can close the room';
  END IF;

  IF v_room.status = 'completed' THEN
    RAISE EXCEPTION '[ROOM_COMPLETED] Completed rooms are locked and cannot be modified or reopened';
  END IF;

  IF v_room.status IN ('closed', 'cancelled', 'expired', 'archived') THEN
    RETURN v_room;
  END IF;

  UPDATE public.rooms
  SET status = 'closed', closed_at = COALESCE(closed_at, clock_timestamp())
  WHERE id = p_room_id
  RETURNING * INTO v_room;

  RETURN v_room;
END;
$$;

-- Cancel waiting room safely (Host-only, prevents leaving active drafts/auctions half-dead)
CREATE OR REPLACE FUNCTION public.cancel_room(p_room_id UUID)
RETURNS public.rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.rooms;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;

  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id FOR UPDATE;
  IF v_room.id IS NULL THEN
    RAISE EXCEPTION '[ROOM_NOT_FOUND] Room not found';
  END IF;
  IF v_room.host_id <> v_uid THEN
    RAISE EXCEPTION '[HOST_ONLY] Only the room host can cancel this room';
  END IF;
  IF v_room.status IN ('completed', 'closed', 'cancelled', 'expired', 'archived') THEN
    RETURN v_room;
  END IF;
  IF v_room.status <> 'waiting' THEN
    RAISE EXCEPTION '[ALREADY_STARTED] Match already started; use Close Room instead';
  END IF;

  UPDATE public.rooms
  SET status = 'cancelled', cancelled_at = COALESCE(cancelled_at, clock_timestamp())
  WHERE id = p_room_id
  RETURNING * INTO v_room;

  RETURN v_room;
END;
$$;

-- Harden leave_room: never reopen terminal rooms; cancel deserted waiting rooms
-- Drop prior JSONB-returning signature from 003/004 so return type can switch cleanly to public.room_members
DROP FUNCTION IF EXISTS public.leave_room(UUID);

CREATE OR REPLACE FUNCTION public.leave_room(p_room_id UUID)
RETURNS public.room_members
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.rooms;
  v_member public.room_members;
  v_remaining INTEGER := 0;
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

  IF v_room.status = 'in_auction' THEN
    RAISE EXCEPTION 'Cannot leave a room while a live auction is active';
  END IF;

  UPDATE public.room_members
  SET status = 'left', is_ready = FALSE
  WHERE room_id = p_room_id AND player_id = v_uid AND status = 'active'
  RETURNING * INTO v_member;

  IF v_member.id IS NULL THEN
    RAISE EXCEPTION 'You are not an active member of this room';
  END IF;

  IF v_room.status = 'waiting' THEN
    SELECT COUNT(*)::INTEGER INTO v_remaining
    FROM public.room_members
    WHERE room_id = p_room_id AND status = 'active';

    IF v_remaining = 0 THEN
      UPDATE public.rooms
      SET status = 'cancelled', cancelled_at = COALESCE(cancelled_at, clock_timestamp())
      WHERE id = p_room_id;
    END IF;
  END IF;

  RETURN v_member;
END;
$$;

-- Harden join_room_by_code: reject joining CPU rooms or non-waiting rooms
CREATE OR REPLACE FUNCTION public.join_room_by_code(p_invite_code TEXT)
RETURNS public.rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_code TEXT := UPPER(TRIM(COALESCE(p_invite_code, '')));
  v_onboarded BOOLEAN;
  v_room public.rooms;
  v_existing_status TEXT;
  v_active_count INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT onboarding_completed INTO v_onboarded
  FROM public.player_profiles WHERE id = v_uid;

  IF NOT COALESCE(v_onboarded, FALSE) THEN
    RAISE EXCEPTION 'Complete player onboarding before joining a room';
  END IF;

  IF v_code = '' THEN
    RAISE EXCEPTION 'Invitation code is required';
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE UPPER(invite_code) = v_code
  FOR UPDATE;

  IF v_room.id IS NULL THEN
    RAISE EXCEPTION 'Invalid invitation code. No room found.';
  END IF;

  IF v_room.is_cpu_match THEN
    RAISE EXCEPTION 'Solo CPU rooms cannot be joined with an invitation code';
  END IF;

  IF v_room.status <> 'waiting' THEN
    RAISE EXCEPTION 'This room cannot be joined (current status: %)', v_room.status;
  END IF;

  SELECT status INTO v_existing_status
  FROM public.room_members
  WHERE room_id = v_room.id AND player_id = v_uid;

  IF v_existing_status = 'active' THEN
    RAISE EXCEPTION 'You are already a member of this room';
  END IF;

  IF v_existing_status = 'removed' THEN
    RAISE EXCEPTION 'You were removed from this room by the host';
  END IF;

  SELECT COUNT(*)::INTEGER INTO v_active_count
  FROM public.room_members
  WHERE room_id = v_room.id AND status = 'active';

  IF v_active_count >= v_room.max_players THEN
    RAISE EXCEPTION 'This room is full (% / % players)', v_active_count, v_room.max_players;
  END IF;

  INSERT INTO public.room_members (room_id, player_id, role, is_ready, status, joined_at)
  VALUES (
    v_room.id,
    v_uid,
    CASE WHEN v_room.host_id = v_uid THEN 'host' ELSE 'player' END,
    FALSE,
    'active',
    NOW()
  )
  ON CONFLICT (room_id, player_id) DO UPDATE SET
    status = 'active',
    is_ready = FALSE,
    joined_at = NOW();

  RETURN v_room;
END;
$$;

-- -----------------------------------------------------------------------------
-- 8. Human Matchmaking Queue RPCs (Atomic Pair via FOR UPDATE SKIP LOCKED)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.join_human_matchmaking(
  p_game_mode TEXT DEFAULT 'draft',
  p_preferences JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_mode TEXT := CASE WHEN LOWER(COALESCE(p_game_mode, 'draft')) = 'auction' THEN 'auction' ELSE 'draft' END;
  v_onboarded BOOLEAN;
  v_now TIMESTAMPTZ := clock_timestamp();
  v_existing public.matchmaking_queue;
  v_opponent public.matchmaking_queue;
  v_room public.rooms;
  v_code TEXT;
  v_my_entry public.matchmaking_queue;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;

  SELECT onboarding_completed INTO v_onboarded
  FROM public.player_profiles WHERE id = v_uid;

  IF NOT COALESCE(v_onboarded, FALSE) THEN
    RAISE EXCEPTION 'Complete player onboarding before entering matchmaking';
  END IF;

  -- Expire stale entries first
  UPDATE public.matchmaking_queue
  SET status = 'expired'
  WHERE status = 'searching' AND expires_at <= v_now;

  -- Return if already searching for this player
  SELECT * INTO v_existing
  FROM public.matchmaking_queue
  WHERE player_id = v_uid AND status = 'searching'
  FOR UPDATE;

  IF v_existing.id IS NOT NULL THEN
    IF v_existing.game_mode <> v_mode THEN
      UPDATE public.matchmaking_queue
      SET game_mode = v_mode, preferences = COALESCE(p_preferences, '{}'::jsonb), expires_at = v_now + interval '5 minutes'
      WHERE id = v_existing.id
      RETURNING * INTO v_existing;
    END IF;
    v_my_entry := v_existing;
  ELSE
    INSERT INTO public.matchmaking_queue (
      player_id, game_mode, preferences, status, expires_at
    ) VALUES (
      v_uid, v_mode, COALESCE(p_preferences, '{}'::jsonb), 'searching', v_now + interval '5 minutes'
    )
    RETURNING * INTO v_my_entry;
  END IF;

  -- Lock oldest compatible opponent with SKIP LOCKED to prevent deadlocks/races
  SELECT * INTO v_opponent
  FROM public.matchmaking_queue mq
  WHERE mq.status = 'searching'
    AND mq.game_mode = v_mode
    AND mq.player_id <> v_uid
    AND mq.expires_at > v_now
  ORDER BY mq.created_at ASC
  LIMIT 1
  FOR UPDATE SKIP LOCKED;

  IF v_opponent.id IS NOT NULL THEN
    v_code := 'MM' || UPPER(SUBSTRING(encode(extensions.gen_random_bytes(5), 'hex') FROM 1 FOR 6));

    INSERT INTO public.rooms (
      room_name,
      invite_code,
      host_id,
      max_players,
      min_players,
      status,
      game_mode,
      is_cpu_match
    ) VALUES (
      CASE WHEN v_mode = 'auction' THEN 'Matched Pokémon Auction' ELSE 'Matched PokéDraft Arena' END,
      v_code,
      v_opponent.player_id,
      2,
      2,
      'waiting',
      v_mode,
      FALSE
    )
    RETURNING * INTO v_room;

    INSERT INTO public.room_members (room_id, player_id, role, is_ready, status)
    VALUES
      (v_room.id, v_opponent.player_id, 'host', TRUE, 'active'),
      (v_room.id, v_uid, 'player', TRUE, 'active');

    UPDATE public.matchmaking_queue
    SET status = 'matched', matched_room_id = v_room.id
    WHERE id IN (v_opponent.id, v_my_entry.id);

    SELECT * INTO v_my_entry FROM public.matchmaking_queue WHERE id = v_my_entry.id;

    RETURN jsonb_build_object(
      'status', 'matched',
      'queue_entry', row_to_json(v_my_entry),
      'room', row_to_json(v_room)
    );
  END IF;

  RETURN jsonb_build_object(
    'status', 'searching',
    'queue_entry', row_to_json(v_my_entry),
    'room', NULL
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.poll_human_matchmaking()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := clock_timestamp();
  v_entry public.matchmaking_queue;
  v_room public.rooms;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;

  UPDATE public.matchmaking_queue
  SET status = 'expired'
  WHERE player_id = v_uid AND status = 'searching' AND expires_at <= v_now;

  SELECT * INTO v_entry
  FROM public.matchmaking_queue
  WHERE player_id = v_uid
  ORDER BY created_at DESC
  LIMIT 1;

  IF v_entry.id IS NULL THEN
    RETURN jsonb_build_object('status', 'idle', 'queue_entry', NULL, 'room', NULL);
  END IF;

  IF v_entry.status = 'matched' AND v_entry.matched_room_id IS NOT NULL THEN
    SELECT * INTO v_room FROM public.rooms WHERE id = v_entry.matched_room_id;
  END IF;

  RETURN jsonb_build_object(
    'status', v_entry.status,
    'queue_entry', row_to_json(v_entry),
    'room', CASE WHEN v_room.id IS NOT NULL THEN row_to_json(v_room) ELSE NULL END
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_human_matchmaking()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_entry public.matchmaking_queue;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;

  UPDATE public.matchmaking_queue
  SET status = 'cancelled'
  WHERE player_id = v_uid AND status = 'searching'
  RETURNING * INTO v_entry;

  RETURN jsonb_build_object(
    'cancelled', v_entry.id IS NOT NULL,
    'queue_entry', CASE WHEN v_entry.id IS NOT NULL THEN row_to_json(v_entry) ELSE NULL END
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 9. Draft Engine Upgrades: Preserve Active Status Until Battle + CPU Support
-- -----------------------------------------------------------------------------
-- Drop prior 3-arg signature to prevent overload ambiguity (42725) with 4-arg DEFAULT version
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

-- Advance turn cleanly for Human-vs-Human AND Human-vs-CPU without closing room before battle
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

    -- Keep room ACTIVE ('in_draft') until the 6v6 Battle concludes!
    UPDATE public.rooms
    SET status = 'in_draft'
    WHERE id = v_draft.room_id
      AND status NOT IN ('in_battle', 'completed', 'closed', 'cancelled', 'expired', 'archived');

    RETURN v_draft;
  END IF;

  IF v_room.is_cpu_match THEN
    IF NOT v_draft.current_turn_is_cpu AND v_guest_count < v_draft.team_size THEN
      v_next_is_cpu := TRUE;
      v_next_player := NULL;
    ELSIF v_host_count < v_draft.team_size THEN
      v_next_is_cpu := FALSE;
      v_next_player := v_draft.host_id;
    ELSE
      v_next_is_cpu := TRUE;
      v_next_player := NULL;
    END IF;
  ELSE
    IF v_draft.current_player_id = v_draft.host_id THEN
      IF v_draft.guest_id IS NOT NULL AND v_guest_count < v_draft.team_size THEN
        v_next_player := v_draft.guest_id;
      ELSE
        v_next_player := v_draft.host_id;
      END IF;
    ELSE
      IF v_host_count < v_draft.team_size THEN
        v_next_player := v_draft.host_id;
      ELSE
        v_next_player := v_draft.guest_id;
      END IF;
    END IF;
  END IF;

  v_next_turn := v_draft.current_turn_number + 1;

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

-- Upgrade initialize_private_draft for CPU rooms & accurate rooms.status = 'in_draft'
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

  IF NOT public.is_room_status_active(v_room.status) THEN
    RAISE EXCEPTION '[ROOM_NOT_ACTIVE] Cannot start draft on a finished or closed room';
  END IF;

  IF NOT public.is_active_room_member(p_room_id, v_uid) THEN
    RAISE EXCEPTION '[NOT_ROOM_MEMBER] Only active room members may access the draft';
  END IF;

  SELECT * INTO v_existing_draft
  FROM public.draft_sessions
  WHERE room_id = p_room_id;

  IF v_existing_draft.id IS NOT NULL THEN
    RETURN v_existing_draft;
  END IF;

  SELECT * INTO v_cfg
  FROM public.room_match_configs
  WHERE room_id = p_room_id;

  IF v_cfg.room_id IS NULL THEN
    INSERT INTO public.room_match_configs (room_id, updated_by)
    VALUES (p_room_id, v_room.host_id)
    RETURNING * INTO v_cfg;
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
      RAISE EXCEPTION '[NEEDS_TWO_PLAYERS] At least 2 active players (Host and Guest) are required for the draft';
    END IF;
  END IF;

  v_required_pool :=
    (2 * COALESCE(v_cfg.team_size, 6)) +
    CASE WHEN COALESCE(v_cfg.allow_pass, TRUE) THEN 2 * COALESCE(v_cfg.max_passes_per_player, 5) ELSE 0 END;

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

-- Upgrade start_room to route Draft -> in_draft cleanly while supporting CPU min_players=1
CREATE OR REPLACE FUNCTION public.start_room(p_room_id UUID)
RETURNS public.rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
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

  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id FOR UPDATE;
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

  IF v_room.game_mode = 'auction' THEN
    UPDATE public.rooms
    SET status = 'pre_auction', started_at = COALESCE(started_at, clock_timestamp())
    WHERE id = p_room_id
    RETURNING * INTO v_room;
    RETURN v_room;
  END IF;

  PERFORM public.initialize_private_draft(p_room_id, v_uid);

  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id;
  RETURN v_room;
END;
$$;

-- Server-Authoritative CPU Draft Step RPC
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
  v_target_slot INTEGER;
  v_now TIMESTAMPTZ := clock_timestamp();
  v_new_pokemon_id INTEGER;
  v_skip_threshold INTEGER := 0;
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

  SELECT p.id, p.name, p.base_stat_total, st.speed, st.attack, st.special_attack
  INTO v_mon
  FROM public.pokemon p
  LEFT JOIN public.pokemon_stats st ON st.pokemon_id = p.id
  WHERE p.id = v_priv.pokemon_id;

  v_used_passes := COALESCE((v_draft.passes_used ->> 'cpu')::INTEGER, 0);

  IF v_draft.allow_pass AND v_used_passes < v_draft.max_passes_per_player THEN
    v_skip_threshold := CASE
      WHEN v_room.cpu_difficulty = 'hard' THEN 455
      WHEN v_room.cpu_difficulty = 'normal' THEN 370
      ELSE 0
    END;
    IF COALESCE(v_mon.base_stat_total, 0) < v_skip_threshold THEN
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

  -- Choose slot placement based on difficulty: Hard puts fast/high-BST early slots
  IF v_room.cpu_difficulty = 'hard' AND COALESCE(v_mon.speed, 0) >= 95 THEN
    SELECT s INTO v_target_slot
    FROM generate_series(1, v_draft.team_size) AS s
    WHERE NOT EXISTS (
      SELECT 1 FROM public.draft_team_slots ts
      WHERE ts.draft_session_id = v_draft.id AND ts.is_cpu = TRUE AND ts.slot_number = s
    )
    ORDER BY s ASC LIMIT 1;
  ELSIF v_room.cpu_difficulty = 'hard' AND COALESCE(v_mon.base_stat_total, 0) < 460 THEN
    SELECT s INTO v_target_slot
    FROM generate_series(1, v_draft.team_size) AS s
    WHERE NOT EXISTS (
      SELECT 1 FROM public.draft_team_slots ts
      WHERE ts.draft_session_id = v_draft.id AND ts.is_cpu = TRUE AND ts.slot_number = s
    )
    ORDER BY s DESC LIMIT 1;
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

-- Include CPU slot summary in get_private_draft_state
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

  SELECT * INTO v_draft FROM public.draft_sessions WHERE room_id = p_room_id;
  IF v_draft.id IS NULL THEN
    RETURN jsonb_build_object(
      'draft_session', NULL, 'slots', '[]'::jsonb, 'passed', '[]'::jsonb,
      'private_turn', NULL, 'server_time', clock_timestamp()
    );
  END IF;

  IF v_draft.status = 'active' AND NOT COALESCE(v_draft.current_turn_is_cpu, FALSE) AND clock_timestamp() >= v_draft.current_turn_expires_at THEN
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
          'is_mythical', v.is_mythical
        )
      )
      ORDER BY COALESCE(ts.player_id::text, 'zzzz_cpu'), ts.slot_number ASC
    ),
    '[]'::jsonb
  ) INTO v_slots
  FROM public.draft_team_slots ts
  JOIN public.pokemon_catalogue_view v ON v.id = ts.pokemon_id
  WHERE ts.draft_session_id = v_draft.id;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pp.id,
        'player_id', pp.player_id,
        'is_cpu', pp.is_cpu,
        'pokemon_id', pp.pokemon_id,
        'turn_number', pp.turn_number,
        'passed_via', pp.passed_via,
        'passed_at', pp.passed_at,
        'pokemon', jsonb_build_object(
          'id', v.id,
          'species_id', v.species_id,
          'display_name', v.display_name,
          'primary_type', v.primary_type,
          'secondary_type', v.secondary_type,
          'official_artwork_url', v.official_artwork_url,
          'front_default_sprite', v.front_default_sprite,
          'base_stat_total', v.base_stat_total
        )
      )
      ORDER BY pp.passed_at DESC, pp.turn_number DESC
    ),
    '[]'::jsonb
  ) INTO v_passed
  FROM public.draft_passed_pokemon pp
  JOIN public.pokemon_catalogue_view v ON v.id = pp.pokemon_id
  WHERE pp.draft_session_id = v_draft.id;

  IF v_draft.status = 'active' AND v_draft.current_player_id = v_uid AND NOT COALESCE(v_draft.current_turn_is_cpu, FALSE) THEN
    SELECT * INTO v_priv
    FROM public.draft_private_turns
    WHERE draft_session_id = v_draft.id
      AND turn_number = v_draft.current_turn_number
      AND active_player_id = v_uid
      AND outcome = 'pending'
    LIMIT 1;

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
      ) INTO v_priv_pokemon
      FROM public.pokemon p
      INNER JOIN public.pokemon_species s ON s.id = p.species_id
      LEFT JOIN public.pokemon_stats st ON st.pokemon_id = p.id
      WHERE p.id = v_priv.pokemon_id;

      v_used_passes := COALESCE((v_draft.passes_used ->> v_uid::text)::INTEGER, 0);

      v_private_payload := jsonb_build_object(
        'turn_number', v_priv.turn_number,
        'active_player_id', v_priv.active_player_id,
        'can_pass', (v_draft.allow_pass AND v_used_passes < v_draft.max_passes_per_player),
        'pokemon_id', v_priv.pokemon_id,
        'pokemon', v_priv_pokemon,
        'passes_used', v_used_passes,
        'passes_remaining', GREATEST(0, v_draft.max_passes_per_player - v_used_passes)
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
-- 10. Auction Engine Upgrades: Support CPU Opponent Wallets, Settlement & Bidding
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

  v_has_winner := (v_lot.highest_bidder_id IS NOT NULL OR COALESCE(v_lot.highest_bidder_is_cpu, FALSE))
                  AND v_lot.current_bid >= v_lot.starting_price;

  IF v_has_winner THEN
    IF COALESCE(v_lot.highest_bidder_is_cpu, FALSE) THEN
      SELECT * INTO v_wallet
      FROM public.player_wallets
      WHERE auction_session_id = v_lot.auction_session_id AND is_cpu = TRUE
      FOR UPDATE;
    ELSE
      SELECT * INTO v_wallet
      FROM public.player_wallets
      WHERE auction_session_id = v_lot.auction_session_id AND player_id = v_lot.highest_bidder_id
      FOR UPDATE;
    END IF;

    IF v_wallet.id IS NULL THEN
      RAISE EXCEPTION '[WALLET_NOT_FOUND] Winning bidder wallet not found';
    END IF;
    IF v_wallet.pokemon_count >= 6 THEN
      RAISE EXCEPTION '[TEAM_FULL] Winning bidder already owns 6 Pokémon';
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
        'lot_number', v_lot.lot_number,
        'pokemon_id', v_lot.pokemon_id,
        'winner_id', v_wallet.player_id,
        'winner_is_cpu', COALESCE(v_lot.highest_bidder_is_cpu, FALSE),
        'final_price', v_lot.current_bid
      )
    );
  ELSE
    UPDATE public.auction_lots
    SET status = 'unsold', settled_at = v_now
    WHERE id = v_lot.id
    RETURNING * INTO v_lot;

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

-- Upgrade start_auction_session to create CPU wallet on CPU matches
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
  v_existing public.auction_sessions;
  v_active_count INTEGER;
  v_unready_count INTEGER;
  v_session public.auction_sessions;
  v_member RECORD;
  v_wallet public.player_wallets;
  v_cpu_wallet public.player_wallets;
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

  v_config := jsonb_build_object(
    'starting_balance', 100,
    'max_pokemon_per_player', 6,
    'min_starting_bid', 1,
    'min_bid_increment', 1,
    'lot_duration_seconds', 30,
    'late_bid_window_seconds', 10,
    'late_bid_extension_seconds', 10,
    'is_cpu_match', v_room.is_cpu_match,
    'cpu_difficulty', v_room.cpu_difficulty
  );

  INSERT INTO public.auction_sessions (
    room_id, host_id, status, starting_balance, max_pokemon_per_player,
    min_starting_bid, min_bid_increment, lot_duration_seconds,
    late_bid_window_seconds, late_bid_extension_seconds, config_snapshot, started_at
  ) VALUES (
    p_room_id, v_uid, 'active', 100, 6, 1, 1, 30, 10, 10, v_config, v_now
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
      p_room_id, v_session.id, v_member.player_id, FALSE, 100, 100, 0, 0
    )
    ON CONFLICT DO NOTHING
    RETURNING * INTO v_wallet;

    IF v_wallet.id IS NOT NULL THEN
      INSERT INTO public.wallet_transactions (
        room_id, auction_session_id, wallet_id, player_id, is_cpu, lot_id,
        transaction_type, amount, previous_balance, new_balance, note
      ) VALUES (
        p_room_id, v_session.id, v_wallet.id, v_member.player_id, FALSE, NULL,
        'initial_allocation', 100, 0, 100, 'Initial auction balance (100 points)'
      );
    END IF;
  END LOOP;

  IF v_room.is_cpu_match THEN
    INSERT INTO public.player_wallets (
      room_id, auction_session_id, player_id, is_cpu, cpu_label, initial_balance, available_balance, spent_balance, pokemon_count
    ) VALUES (
      p_room_id, v_session.id, NULL, TRUE, COALESCE(v_room.cpu_trainer_name, 'PokéBot'), 100, 100, 0, 0
    )
    RETURNING * INTO v_cpu_wallet;

    IF v_cpu_wallet.id IS NOT NULL THEN
      INSERT INTO public.wallet_transactions (
        room_id, auction_session_id, wallet_id, player_id, is_cpu, lot_id,
        transaction_type, amount, previous_balance, new_balance, note
      ) VALUES (
        p_room_id, v_session.id, v_cpu_wallet.id, NULL, TRUE, NULL,
        'initial_allocation', 100, 0, 100, 'Initial CPU auction balance (100 points)'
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
    jsonb_build_object('player_count', v_active_count, 'is_cpu_match', v_room.is_cpu_match)
  );

  RETURN v_session;
END;
$$;

-- Server-Authoritative CPU Auction Bid Evaluation & Placement RPC
CREATE OR REPLACE FUNCTION public.execute_cpu_auction_step(
  p_room_id UUID,
  p_lot_id UUID
)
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
  v_lot public.auction_lots;
  v_cpu_wallet public.player_wallets;
  v_bst INTEGER := 400;
  v_remaining_slots INTEGER;
  v_max_bid_allowed INTEGER;
  v_valuation_cap INTEGER;
  v_next_bid INTEGER;
  v_prev_expires TIMESTAMPTZ;
  v_new_expires TIMESTAMPTZ;
  v_extended BOOLEAN := FALSE;
  v_bid public.auction_bids;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;
  IF NOT public.is_active_room_member(p_room_id, v_uid) THEN
    RAISE EXCEPTION '[NOT_ROOM_MEMBER] Only active members may invoke CPU auction logic';
  END IF;

  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id;
  IF NOT v_room.is_cpu_match THEN
    RETURN jsonb_build_object('bid_placed', FALSE, 'reason', 'not_cpu_match');
  END IF;

  SELECT * INTO v_lot FROM public.auction_lots WHERE id = p_lot_id AND room_id = p_room_id FOR UPDATE;
  IF v_lot.id IS NULL OR v_lot.status <> 'active' OR v_now >= v_lot.expires_at THEN
    RETURN jsonb_build_object('bid_placed', FALSE, 'reason', 'lot_inactive');
  END IF;

  IF COALESCE(v_lot.highest_bidder_is_cpu, FALSE) THEN
    RETURN jsonb_build_object('bid_placed', FALSE, 'reason', 'cpu_already_highest');
  END IF;

  SELECT * INTO v_session FROM public.auction_sessions WHERE id = v_lot.auction_session_id;
  IF v_session.status <> 'active' THEN
    RETURN jsonb_build_object('bid_placed', FALSE, 'reason', 'session_inactive');
  END IF;

  SELECT * INTO v_cpu_wallet
  FROM public.player_wallets
  WHERE auction_session_id = v_session.id AND is_cpu = TRUE
  FOR UPDATE;

  IF v_cpu_wallet.id IS NULL OR v_cpu_wallet.pokemon_count >= v_session.max_pokemon_per_player THEN
    RETURN jsonb_build_object('bid_placed', FALSE, 'reason', 'cpu_roster_full');
  END IF;

  v_next_bid := CASE
    WHEN v_lot.highest_bidder_id IS NULL AND NOT COALESCE(v_lot.highest_bidder_is_cpu, FALSE)
      THEN GREATEST(v_lot.starting_price, v_session.min_starting_bid)
    ELSE COALESCE(v_lot.current_bid, 0) + v_session.min_bid_increment
  END;

  v_remaining_slots := GREATEST(0, v_session.max_pokemon_per_player - v_cpu_wallet.pokemon_count - 1);
  v_max_bid_allowed := v_cpu_wallet.available_balance - v_remaining_slots;

  SELECT COALESCE(base_stat_total, 400) INTO v_bst FROM public.pokemon WHERE id = v_lot.pokemon_id;

  -- Difficulty-calibrated max point valuation respecting roster budget reserve
  v_valuation_cap := CASE
    WHEN v_room.cpu_difficulty = 'easy' THEN LEAST(v_max_bid_allowed, GREATEST(4, FLOOR(v_bst / 48.0)::INTEGER))
    WHEN v_room.cpu_difficulty = 'hard' THEN LEAST(v_max_bid_allowed, GREATEST(8, FLOOR((v_bst - 220) / 14.0)::INTEGER))
    ELSE LEAST(v_max_bid_allowed, GREATEST(6, FLOOR((v_bst - 260) / 18.0)::INTEGER))
  END;

  IF v_next_bid > v_valuation_cap OR v_next_bid > v_cpu_wallet.available_balance OR v_next_bid < 1 THEN
    RETURN jsonb_build_object(
      'bid_placed', FALSE,
      'reason', 'above_cpu_valuation',
      'valuation_cap', v_valuation_cap,
      'next_bid', v_next_bid
    );
  END IF;

  v_prev_expires := v_lot.expires_at;
  IF (v_prev_expires - v_now) <= make_interval(secs => v_session.late_bid_window_seconds) THEN
    v_new_expires := v_prev_expires + make_interval(secs => v_session.late_bid_extension_seconds);
    v_extended := TRUE;
  ELSE
    v_new_expires := v_prev_expires;
  END IF;

  INSERT INTO public.auction_bids (
    room_id, auction_session_id, lot_id, bidder_id, is_cpu, cpu_label,
    amount, extended_timer, previous_expires_at, new_expires_at
  ) VALUES (
    p_room_id, v_session.id, v_lot.id, NULL, TRUE, COALESCE(v_room.cpu_trainer_name, 'PokéBot'),
    v_next_bid, v_extended, v_prev_expires, v_new_expires
  )
  RETURNING * INTO v_bid;

  UPDATE public.auction_lots
  SET
    current_bid = v_next_bid,
    highest_bidder_id = NULL,
    highest_bidder_is_cpu = TRUE,
    expires_at = v_new_expires
  WHERE id = v_lot.id
  RETURNING * INTO v_lot;

  INSERT INTO public.auction_events (
    room_id, auction_session_id, lot_id, actor_id, event_type, payload
  ) VALUES (
    p_room_id, v_session.id, v_lot.id, NULL, 'bid_placed',
    jsonb_build_object(
      'bidder_is_cpu', TRUE,
      'cpu_label', COALESCE(v_room.cpu_trainer_name, 'PokéBot'),
      'amount', v_next_bid,
      'extended_timer', v_extended,
      'expires_at', v_new_expires
    )
  );

  RETURN jsonb_build_object('bid_placed', TRUE, 'bid', row_to_json(v_bid), 'lot', row_to_json(v_lot));
END;
$$;

-- Fix place_bid to clear highest_bidder_is_cpu when a human outbids CPU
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
  v_prev_expires TIMESTAMPTZ;
  v_new_expires TIMESTAMPTZ;
  v_extended BOOLEAN := FALSE;
  v_bid public.auction_bids;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;

  SELECT * INTO v_lot FROM public.auction_lots WHERE id = p_lot_id FOR UPDATE;
  IF v_lot.id IS NULL THEN
    RAISE EXCEPTION '[LOT_NOT_FOUND] Auction lot not found';
  END IF;

  IF p_client_request_id IS NOT NULL THEN
    SELECT * INTO v_existing_bid
    FROM public.auction_bids
    WHERE lot_id = p_lot_id AND bidder_id = v_uid AND client_request_id = p_client_request_id;
    IF v_existing_bid.id IS NOT NULL THEN
      RETURN jsonb_build_object('bid', row_to_json(v_existing_bid), 'lot', row_to_json(v_lot), 'idempotent_replay', TRUE);
    END IF;
  END IF;

  SELECT * INTO v_session FROM public.auction_sessions WHERE id = v_lot.auction_session_id;
  SELECT * INTO v_room FROM public.rooms WHERE id = v_lot.room_id;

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
    RAISE EXCEPTION '[AUCTION_EXPIRED] Auction timer has expired for this lot';
  END IF;
  IF NOT COALESCE(v_lot.highest_bidder_is_cpu, FALSE) AND v_lot.highest_bidder_id = v_uid THEN
    RAISE EXCEPTION '[SELF_OUTBID] You already hold the highest bid';
  END IF;

  SELECT * INTO v_wallet FROM public.player_wallets
  WHERE auction_session_id = v_session.id AND player_id = v_uid FOR UPDATE;
  IF v_wallet.id IS NULL THEN
    RAISE EXCEPTION '[WALLET_NOT_FOUND] Player wallet not initialized';
  END IF;
  IF v_wallet.pokemon_count >= v_session.max_pokemon_per_player THEN
    RAISE EXCEPTION '[TEAM_FULL] Roster limit (%) reached', v_session.max_pokemon_per_player;
  END IF;

  IF v_lot.highest_bidder_id IS NULL AND NOT COALESCE(v_lot.highest_bidder_is_cpu, FALSE) THEN
    v_min_valid_bid := GREATEST(v_lot.starting_price, v_session.min_starting_bid);
  ELSE
    v_min_valid_bid := COALESCE(v_lot.current_bid, 0) + v_session.min_bid_increment;
  END IF;

  IF p_amount < v_min_valid_bid THEN
    RAISE EXCEPTION '[BID_TOO_LOW] Minimum valid bid is % point(s)', v_min_valid_bid;
  END IF;
  IF p_amount > v_wallet.available_balance THEN
    RAISE EXCEPTION '[INSUFFICIENT_BALANCE] Only % point(s) available', v_wallet.available_balance;
  END IF;

  v_prev_expires := v_lot.expires_at;
  IF (v_prev_expires - v_now) <= make_interval(secs => v_session.late_bid_window_seconds) THEN
    v_new_expires := v_prev_expires + make_interval(secs => v_session.late_bid_extension_seconds);
    v_extended := TRUE;
  ELSE
    v_new_expires := v_prev_expires;
  END IF;

  INSERT INTO public.auction_bids (
    room_id, auction_session_id, lot_id, bidder_id, is_cpu, amount,
    client_request_id, extended_timer, previous_expires_at, new_expires_at
  ) VALUES (
    v_lot.room_id, v_session.id, v_lot.id, v_uid, FALSE, p_amount,
    p_client_request_id, v_extended, v_prev_expires, v_new_expires
  )
  RETURNING * INTO v_bid;

  UPDATE public.auction_lots
  SET
    current_bid = p_amount,
    highest_bidder_id = v_uid,
    highest_bidder_is_cpu = FALSE,
    expires_at = v_new_expires
  WHERE id = v_lot.id
  RETURNING * INTO v_lot;

  INSERT INTO public.auction_events (
    room_id, auction_session_id, lot_id, actor_id, event_type, payload
  ) VALUES (
    v_lot.room_id, v_session.id, v_lot.id, v_uid, 'bid_placed',
    jsonb_build_object(
      'bidder_id', v_uid,
      'amount', p_amount,
      'extended_timer', v_extended,
      'expires_at', v_new_expires
    )
  );

  RETURN jsonb_build_object('bid', row_to_json(v_bid), 'lot', row_to_json(v_lot), 'idempotent_replay', FALSE);
END;
$$;

-- Update end_auction_session to record completed_at timestamp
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

  SELECT * INTO v_session FROM public.auction_sessions WHERE room_id = p_room_id FOR UPDATE;
  IF v_session.id IS NULL THEN
    RAISE EXCEPTION '[SESSION_NOT_FOUND] Auction session not found';
  END IF;
  IF v_session.host_id <> v_uid THEN
    RAISE EXCEPTION '[NOT_HOST] Only the room host can end the auction';
  END IF;
  IF v_session.status IN ('completed', 'cancelled') THEN
    RETURN v_session;
  END IF;

  SELECT * INTO v_active_lot FROM public.auction_lots
  WHERE auction_session_id = v_session.id AND status = 'active' FOR UPDATE;

  IF v_active_lot.id IS NOT NULL THEN
    IF v_now >= v_active_lot.expires_at THEN
      PERFORM public._settle_lot_internal(v_active_lot.id);
    ELSE
      UPDATE public.auction_lots SET status = 'cancelled', settled_at = v_now WHERE id = v_active_lot.id;
    END IF;
  END IF;

  UPDATE public.auction_sessions
  SET status = 'completed', ended_at = v_now
  WHERE id = v_session.id
  RETURNING * INTO v_session;

  UPDATE public.rooms
  SET status = 'completed', completed_at = COALESCE(completed_at, v_now)
  WHERE id = p_room_id AND status NOT IN ('closed', 'cancelled', 'expired', 'archived');

  INSERT INTO public.auction_events (
    room_id, auction_session_id, actor_id, event_type, payload
  ) VALUES (
    p_room_id, v_session.id, v_uid, 'auction_completed', jsonb_build_object('ended_at', v_now)
  );

  RETURN v_session;
END;
$$;

-- -----------------------------------------------------------------------------
-- 11. 6v6 Battle Engine Upgrades: Server CPU Tactics, Accurate Status Lifecycle
-- -----------------------------------------------------------------------------
-- Battle slots keep the Migration 011 _battle_populate_slots_locked helper
-- and receive is_cpu = TRUE updates below when team_b_is_cpu = TRUE.

-- Server-Authoritative CPU Battle Move / Switch Selection Helper
CREATE OR REPLACE FUNCTION public._battle_pick_cpu_action_locked(
  p_battle_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_battle public.battle_matches;
  v_cpu_slot public.battle_slots;
  v_opp_slot public.battle_slots;
  v_diff TEXT;
  v_moves JSONB;
  v_idx INTEGER;
  v_mv JSONB;
  v_best_idx INTEGER := 0;
  v_best_score DOUBLE PRECISION := -1;
  v_score DOUBLE PRECISION;
  v_eff DOUBLE PRECISION;
  v_stab DOUBLE PRECISION;
  v_pwr INTEGER;
  v_cat TEXT;
  v_pp INTEGER;
  v_switch_slot INTEGER := NULL;
  v_switch_best DOUBLE PRECISION := -999;
  v_bench RECORD;
BEGIN
  SELECT * INTO v_battle FROM public.battle_matches WHERE id = p_battle_id FOR UPDATE;
  IF v_battle.id IS NULL OR NOT v_battle.team_b_is_cpu OR v_battle.phase <> 'battle' THEN
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.battle_turn_actions
    WHERE battle_id = p_battle_id AND round_number = v_battle.current_round AND side = 'B' AND NOT resolved
  ) THEN
    RETURN;
  END IF;

  v_diff := COALESCE(v_battle.cpu_difficulty, 'normal');

  SELECT * INTO v_cpu_slot FROM public.battle_slots
  WHERE battle_id = p_battle_id AND side = 'B' AND slot_number = v_battle.team_b_active_slot;
  SELECT * INTO v_opp_slot FROM public.battle_slots
  WHERE battle_id = p_battle_id AND side = 'A' AND slot_number = v_battle.team_a_active_slot;

  IF v_cpu_slot.id IS NULL OR v_cpu_slot.fainted THEN
    RETURN;
  END IF;

  v_moves := COALESCE(v_cpu_slot.moves, '[]'::jsonb);

  -- Evaluate moves using real type effectiveness, STAB, offensive stat & difficulty
  IF jsonb_array_length(v_moves) > 0 THEN
    FOR v_idx IN 0..(jsonb_array_length(v_moves) - 1) LOOP
      v_mv := v_moves -> v_idx;
      v_pp := COALESCE((v_mv ->> 'pp')::INTEGER, 0);
      IF v_pp <= 0 THEN
        CONTINUE;
      END IF;

      v_pwr := COALESCE((v_mv ->> 'power')::INTEGER, 0);
      v_cat := COALESCE(v_mv ->> 'damage_class', 'status');
      v_eff := public._battle_type_mult(COALESCE(v_mv ->> 'type_name', 'normal'), v_opp_slot.primary_type, v_opp_slot.secondary_type);
      v_stab := CASE WHEN COALESCE(v_mv ->> 'type_name', '') = v_cpu_slot.primary_type OR COALESCE(v_mv ->> 'type_name', '') = v_cpu_slot.secondary_type THEN 1.5 ELSE 1.0 END;

      IF v_diff = 'easy' THEN
        v_score := CASE WHEN v_eff = 0 THEN 0.5 ELSE (10 + v_idx) END;
      ELSE
        IF v_cat = 'status' THEN
          v_score := CASE WHEN v_diff = 'hard' AND v_opp_slot.status IS NULL AND (v_mv ->> 'name') IN ('will-o-wisp', 'thunder-wave', 'toxic') THEN 55 ELSE 15 END;
        ELSE
          v_score := v_pwr * v_stab * v_eff *
            CASE WHEN v_cat = 'special' THEN GREATEST(0.6, v_cpu_slot.battle_spa::double precision / GREATEST(1, v_opp_slot.battle_spd))
                 ELSE GREATEST(0.6, v_cpu_slot.battle_atk::double precision / GREATEST(1, v_opp_slot.battle_def)) END;
        END IF;
      END IF;

      IF v_score > v_best_score THEN
        v_best_score := v_score;
        v_best_idx := v_idx;
      END IF;
    END LOOP;
  END IF;

  -- On Hard difficulty, tactically switch out if badly walled/super-weak and a healthier counter exists
  IF v_diff = 'hard' AND v_best_score < 45 THEN
    FOR v_bench IN
      SELECT * FROM public.battle_slots
      WHERE battle_id = p_battle_id AND side = 'B' AND NOT fainted AND slot_number <> v_cpu_slot.slot_number
    LOOP
      v_eff := public._battle_type_mult(v_bench.primary_type, v_opp_slot.primary_type, v_opp_slot.secondary_type)
             / GREATEST(0.5, public._battle_type_mult(v_opp_slot.primary_type, v_bench.primary_type, v_bench.secondary_type));
      IF v_eff > 1.5 AND v_eff > v_switch_best AND public._battle_next_rng_locked(p_battle_id) < 0.75 THEN
        v_switch_best := v_eff;
        v_switch_slot := v_bench.slot_number;
      END IF;
    END LOOP;
  END IF;

  IF v_switch_slot IS NOT NULL THEN
    INSERT INTO public.battle_turn_actions (
      battle_id, room_id, round_number, player_id, is_cpu, side, action_type, target_slot_number
    ) VALUES (
      p_battle_id, v_battle.room_id, v_battle.current_round, NULL, TRUE, 'B', 'switch', v_switch_slot
    );
  ELSE
    INSERT INTO public.battle_turn_actions (
      battle_id, room_id, round_number, player_id, is_cpu, side, action_type, move_index
    ) VALUES (
      p_battle_id, v_battle.room_id, v_battle.current_round, NULL, TRUE, 'B', 'move',
      CASE WHEN jsonb_array_length(v_moves) = 0 OR v_best_score < 0 THEN -1 ELSE v_best_idx END
    );
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public._battle_apply_cpu_forced_switch_locked(
  p_battle_id UUID
)
RETURNS public.battle_matches
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_battle public.battle_matches;
  v_opp_slot public.battle_slots;
  v_cand RECORD;
  v_best_slot INTEGER := NULL;
  v_best_score DOUBLE PRECISION := -999;
  v_score DOUBLE PRECISION;
BEGIN
  SELECT * INTO v_battle FROM public.battle_matches WHERE id = p_battle_id FOR UPDATE;
  IF v_battle.id IS NULL OR NOT v_battle.team_b_is_cpu OR v_battle.phase <> 'forced_switch' THEN
    RETURN v_battle;
  END IF;

  IF array_position(v_battle.forced_switch_players, NULL) IS NULL THEN
    RETURN v_battle;
  END IF;

  SELECT * INTO v_opp_slot FROM public.battle_slots
  WHERE battle_id = p_battle_id AND side = 'A' AND slot_number = v_battle.team_a_active_slot;

  FOR v_cand IN
    SELECT * FROM public.battle_slots
    WHERE battle_id = p_battle_id AND side = 'B' AND NOT fainted AND current_hp > 0
    ORDER BY slot_number ASC
  LOOP
    IF COALESCE(v_battle.cpu_difficulty, 'normal') = 'easy' THEN
      v_best_slot := v_cand.slot_number;
      EXIT;
    END IF;
    v_score := public._battle_type_mult(v_cand.primary_type, v_opp_slot.primary_type, v_opp_slot.secondary_type) * 10
             + (v_cand.battle_spe / 30.0);
    IF v_score > v_best_score THEN
      v_best_score := v_score;
      v_best_slot := v_cand.slot_number;
    END IF;
  END LOOP;

  IF v_best_slot IS NULL THEN
    RETURN v_battle;
  END IF;

  INSERT INTO public.battle_turn_actions (
    battle_id, room_id, round_number, player_id, is_cpu, side, action_type, target_slot_number, resolved
  ) VALUES (
    p_battle_id, v_battle.room_id, v_battle.current_round, NULL, TRUE, 'B', 'forced_switch', v_best_slot, TRUE
  );

  UPDATE public.battle_matches
  SET
    team_b_active_slot = v_best_slot,
    forced_switch_players = array_remove(forced_switch_players, NULL)
  WHERE id = v_battle.id
  RETURNING * INTO v_battle;

  PERFORM public._battle_append_event_locked(
    v_battle.id, v_battle.room_id, v_battle.current_round, 'switch_in', 'B', NULL,
    NULL, NULL, 0, NULL, FALSE, NULL,
    format('%s sent out %s!', COALESCE(v_battle.cpu_trainer_name, 'PokéBot'),
      (SELECT pokemon_name FROM public.battle_slots WHERE battle_id = v_battle.id AND side = 'B' AND slot_number = v_best_slot))
  );
  PERFORM public._battle_entry_ability_locked(v_battle.id, v_battle.current_round, 'B');

  IF COALESCE(array_length(v_battle.forced_switch_players, 1), 0) = 0 THEN
    UPDATE public.battle_matches
    SET phase = 'battle', current_round = current_round + 1
    WHERE id = v_battle.id
    RETURNING * INTO v_battle;
  END IF;

  RETURN v_battle;
END;
$$;

-- Upgrade initialize_interactive_battle: support CPU & set rooms.status = 'in_battle' (NEVER premature 'completed')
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

  SELECT * INTO v_existing
  FROM public.battle_matches
  WHERE room_id = p_room_id AND status <> 'archived'
  FOR UPDATE;

  IF v_existing.id IS NOT NULL THEN
    IF NOT (v_uid = v_existing.team_a_player_id OR (v_existing.team_b_player_id IS NOT NULL AND v_uid = v_existing.team_b_player_id)) THEN
      RAISE EXCEPTION '[FORBIDDEN] Only match participants may access this battle';
    END IF;

    IF p_rematch AND v_existing.phase = 'completed' AND v_room.host_id = v_uid THEN
      SELECT COALESCE(MAX(battle_number), 1) + 1 INTO v_next_num
      FROM public.battle_matches WHERE room_id = p_room_id;
      UPDATE public.battle_matches SET status = 'archived' WHERE id = v_existing.id;
    ELSE
      RETURN v_existing;
    END IF;
  END IF;

  IF v_room.host_id <> v_uid THEN
    RAISE EXCEPTION '[HOST_ONLY] Only the room host can initialize the battle';
  END IF;

  v_team_a_player := v_room.host_id;
  v_team_b_is_cpu := COALESCE(v_room.is_cpu_match, FALSE);

  SELECT * INTO v_draft FROM public.draft_sessions WHERE room_id = p_room_id;
  IF v_draft.id IS NOT NULL THEN
    IF v_draft.status <> 'completed' THEN
      RAISE EXCEPTION '[DRAFT_NOT_COMPLETED] Complete PokéDraft before starting battle';
    END IF;
    v_mode := 'draft';
    v_team_b_player := CASE WHEN v_team_b_is_cpu THEN NULL ELSE v_draft.guest_id END;

    SELECT
      COALESCE(jsonb_agg(jsonb_build_object('slot_number', rn, 'pokemon_id', pokemon_id) ORDER BY slot_number ASC), '[]'::jsonb),
      COUNT(*)::INTEGER
    INTO v_snap_a, v_cnt_a
    FROM (
      SELECT ts.slot_number, ts.pokemon_id, ROW_NUMBER() OVER (ORDER BY ts.slot_number ASC) AS rn
      FROM public.draft_team_slots ts
      WHERE ts.draft_session_id = v_draft.id AND ts.player_id = v_team_a_player
      LIMIT 6
    ) s;

    SELECT
      COALESCE(jsonb_agg(jsonb_build_object('slot_number', rn, 'pokemon_id', pokemon_id) ORDER BY slot_number ASC), '[]'::jsonb),
      COUNT(*)::INTEGER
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

    SELECT
      COALESCE(jsonb_agg(jsonb_build_object('slot_number', rn, 'pokemon_id', pokemon_id) ORDER BY rn ASC), '[]'::jsonb),
      COUNT(*)::INTEGER
    INTO v_snap_a, v_cnt_a
    FROM (
      SELECT o.pokemon_id, ROW_NUMBER() OVER (ORDER BY o.acquired_at ASC, o.id ASC) AS rn
      FROM public.player_pokemon_ownership o
      WHERE o.auction_session_id = v_auction.id AND o.owner_id = v_team_a_player
      LIMIT 6
    ) a;

    SELECT
      COALESCE(jsonb_agg(jsonb_build_object('slot_number', rn, 'pokemon_id', pokemon_id) ORDER BY rn ASC), '[]'::jsonb),
      COUNT(*)::INTEGER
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
    team_a_remaining, team_b_remaining, battle_number, created_by
  ) VALUES (
    p_room_id, v_mode, v_team_a_player, v_team_b_player, v_team_b_is_cpu, v_room.cpu_difficulty, v_room.cpu_trainer_name,
    v_seed, 'initialized', 'preparation', 0, v_snap_a, v_snap_b,
    v_cnt_a, v_cnt_b, v_next_num, v_uid
  )
  RETURNING * INTO v_battle;

  PERFORM public._battle_populate_slots_locked(v_battle.id, p_room_id, v_team_a_player, 'A', v_snap_a);
  PERFORM public._battle_populate_slots_locked(v_battle.id, p_room_id, v_team_b_player, 'B', v_snap_b);
  IF v_team_b_is_cpu THEN
    UPDATE public.battle_slots
    SET is_cpu = TRUE
    WHERE battle_id = v_battle.id AND side = 'B';
  END IF;

  PERFORM public._battle_append_event_locked(
    v_battle.id, p_room_id, 0, 'battle_prepared', NULL, NULL,
    NULL, NULL, 0, NULL, FALSE, NULL,
    format('6v6 Battle #%s initialized! Review rosters and enter lead selection.', v_next_num)
  );

  UPDATE public.rooms
  SET status = 'in_battle', completed_at = NULL
  WHERE id = p_room_id AND status NOT IN ('closed', 'cancelled', 'expired', 'archived');

  RETURN v_battle;
END;
$$;

-- Upgrade advance_battle_to_lead_selection, select_battle_lead, submit_battle_action, get_interactive_battle_state for CPU support
CREATE OR REPLACE FUNCTION public.advance_battle_to_lead_selection(
  p_room_id UUID,
  p_battle_id UUID
)
RETURNS public.battle_matches
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_battle public.battle_matches;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;

  SELECT * INTO v_battle FROM public.battle_matches
  WHERE id = p_battle_id AND room_id = p_room_id FOR UPDATE;

  IF v_battle.id IS NULL THEN
    RAISE EXCEPTION '[BATTLE_NOT_FOUND] Battle not found';
  END IF;
  IF NOT (v_uid = v_battle.team_a_player_id OR (v_battle.team_b_player_id IS NOT NULL AND v_uid = v_battle.team_b_player_id)) THEN
    RAISE EXCEPTION '[FORBIDDEN] Only match participants may advance preparation';
  END IF;

  IF v_battle.phase = 'preparation' THEN
    UPDATE public.battle_matches
    SET phase = 'lead_selection', updated_at = clock_timestamp()
    WHERE id = v_battle.id
    RETURNING * INTO v_battle;
  END IF;

  RETURN v_battle;
END;
$$;

CREATE OR REPLACE FUNCTION public.select_battle_lead(
  p_room_id UUID,
  p_battle_id UUID,
  p_slot_number INTEGER,
  p_client_request_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_battle public.battle_matches;
  v_side TEXT;
  v_slot public.battle_slots;
  v_lead_a INTEGER;
  v_lead_b INTEGER;
  v_cpu_lead INTEGER;
  v_a_spe INTEGER;
  v_b_spe INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;

  SELECT * INTO v_battle FROM public.battle_matches
  WHERE id = p_battle_id AND room_id = p_room_id FOR UPDATE;

  IF v_battle.id IS NULL THEN
    RAISE EXCEPTION '[BATTLE_NOT_FOUND] Battle not found';
  END IF;
  IF NOT (v_uid = v_battle.team_a_player_id OR (v_battle.team_b_player_id IS NOT NULL AND v_uid = v_battle.team_b_player_id)) THEN
    RAISE EXCEPTION '[FORBIDDEN] Only battle participants may pick a lead';
  END IF;
  IF v_battle.phase NOT IN ('preparation', 'lead_selection') THEN
    RAISE EXCEPTION '[INVALID_PHASE] Lead selection is already finished';
  END IF;

  v_side := CASE WHEN v_uid = v_battle.team_a_player_id THEN 'A' ELSE 'B' END;

  SELECT * INTO v_slot FROM public.battle_slots
  WHERE battle_id = v_battle.id AND side = v_side AND slot_number = p_slot_number AND NOT fainted;
  IF v_slot.id IS NULL THEN
    RAISE EXCEPTION '[INVALID_SLOT] Selected slot % is invalid or unavailable', p_slot_number;
  END IF;

  INSERT INTO public.battle_turn_actions (
    battle_id, room_id, round_number, player_id, is_cpu, side, action_type, target_slot_number, client_request_id
  ) VALUES (
    v_battle.id, p_room_id, 0, v_uid, FALSE, v_side, 'lead', p_slot_number, p_client_request_id
  )
  ON CONFLICT (battle_id, round_number, player_id, action_type) WHERE player_id IS NOT NULL
  DO UPDATE SET target_slot_number = EXCLUDED.target_slot_number
  WHERE NOT public.battle_turn_actions.resolved;

  IF v_battle.team_b_is_cpu THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.battle_turn_actions
      WHERE battle_id = v_battle.id AND round_number = 0 AND side = 'B' AND action_type = 'lead'
    ) THEN
      SELECT slot_number INTO v_cpu_lead
      FROM public.battle_slots
      WHERE battle_id = v_battle.id AND side = 'B' AND NOT fainted
      ORDER BY CASE WHEN COALESCE(v_battle.cpu_difficulty, 'normal') = 'easy' THEN slot_number ELSE -battle_spe END ASC
      LIMIT 1;

      INSERT INTO public.battle_turn_actions (
        battle_id, room_id, round_number, player_id, is_cpu, side, action_type, target_slot_number
      ) VALUES (
        v_battle.id, p_room_id, 0, NULL, TRUE, 'B', 'lead', COALESCE(v_cpu_lead, 1)
      );
    END IF;
  END IF;

  IF v_battle.phase = 'preparation' THEN
    UPDATE public.battle_matches SET phase = 'lead_selection' WHERE id = v_battle.id;
  END IF;

  SELECT target_slot_number INTO v_lead_a
  FROM public.battle_turn_actions
  WHERE battle_id = v_battle.id AND round_number = 0 AND side = 'A' AND action_type = 'lead';

  SELECT target_slot_number INTO v_lead_b
  FROM public.battle_turn_actions
  WHERE battle_id = v_battle.id AND round_number = 0 AND side = 'B' AND action_type = 'lead';

  IF v_lead_a IS NOT NULL AND v_lead_b IS NOT NULL THEN
    UPDATE public.battle_turn_actions
    SET resolved = TRUE
    WHERE battle_id = v_battle.id AND round_number = 0 AND action_type = 'lead';

    UPDATE public.battle_matches
    SET
      team_a_active_slot = v_lead_a,
      team_b_active_slot = v_lead_b,
      phase = 'battle',
      current_round = 1,
      started_at = COALESCE(started_at, clock_timestamp())
    WHERE id = v_battle.id
    RETURNING * INTO v_battle;

    PERFORM public._battle_append_event_locked(
      v_battle.id, p_room_id, 0, 'switch_in', 'A', NULL,
      NULL, NULL, 0, NULL, FALSE, NULL,
      format('Team A sent out %s!', (SELECT pokemon_name FROM public.battle_slots WHERE battle_id = v_battle.id AND side = 'A' AND slot_number = v_lead_a))
    );
    PERFORM public._battle_append_event_locked(
      v_battle.id, p_room_id, 0, 'switch_in', 'B', NULL,
      NULL, NULL, 0, NULL, FALSE, NULL,
      format('%s sent out %s!', COALESCE(v_battle.cpu_trainer_name, 'Team B'),
        (SELECT pokemon_name FROM public.battle_slots WHERE battle_id = v_battle.id AND side = 'B' AND slot_number = v_lead_b))
    );

    SELECT battle_spe INTO v_a_spe FROM public.battle_slots WHERE battle_id = v_battle.id AND side = 'A' AND slot_number = v_lead_a;
    SELECT battle_spe INTO v_b_spe FROM public.battle_slots WHERE battle_id = v_battle.id AND side = 'B' AND slot_number = v_lead_b;

    IF v_a_spe >= v_b_spe THEN
      PERFORM public._battle_entry_ability_locked(v_battle.id, 0, 'A');
      PERFORM public._battle_entry_ability_locked(v_battle.id, 0, 'B');
    ELSE
      PERFORM public._battle_entry_ability_locked(v_battle.id, 0, 'B');
      PERFORM public._battle_entry_ability_locked(v_battle.id, 0, 'A');
    END IF;
  END IF;

  RETURN jsonb_build_object('battle_match', row_to_json(v_battle));
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_battle_action(
  p_room_id UUID,
  p_battle_id UUID,
  p_round_number INTEGER,
  p_action_type TEXT,
  p_move_index INTEGER DEFAULT NULL,
  p_switch_slot_number INTEGER DEFAULT NULL,
  p_client_request_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_battle public.battle_matches;
  v_side TEXT;
  v_active_slot public.battle_slots;
  v_target_slot public.battle_slots;
  v_existing public.battle_turn_actions;
  v_opp_submitted BOOLEAN := FALSE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;

  SELECT * INTO v_battle FROM public.battle_matches
  WHERE id = p_battle_id AND room_id = p_room_id FOR UPDATE;

  IF v_battle.id IS NULL THEN
    RAISE EXCEPTION '[BATTLE_NOT_FOUND] Battle match not found';
  END IF;
  IF NOT (v_uid = v_battle.team_a_player_id OR (v_battle.team_b_player_id IS NOT NULL AND v_uid = v_battle.team_b_player_id)) THEN
    RAISE EXCEPTION '[FORBIDDEN] Only active battle participants may submit actions';
  END IF;

  IF p_client_request_id IS NOT NULL THEN
    SELECT * INTO v_existing FROM public.battle_turn_actions
    WHERE battle_id = v_battle.id AND player_id = v_uid AND client_request_id = p_client_request_id;
    IF v_existing.id IS NOT NULL THEN
      RETURN jsonb_build_object('battle_match', row_to_json(v_battle), 'idempotent', TRUE);
    END IF;
  END IF;

  IF v_battle.phase = 'completed' OR v_battle.status = 'completed' THEN
    RAISE EXCEPTION '[BATTLE_COMPLETED] Battle has already ended';
  END IF;
  IF v_battle.current_round <> p_round_number THEN
    RAISE EXCEPTION '[STALE_ROUND] Round % is no longer active (current round %)', p_round_number, v_battle.current_round;
  END IF;

  v_side := CASE WHEN v_uid = v_battle.team_a_player_id THEN 'A' ELSE 'B' END;

  IF v_battle.phase = 'forced_switch' THEN
    IF p_action_type <> 'forced_switch' THEN
      RAISE EXCEPTION '[FORCED_SWITCH_REQUIRED] A fainted Pokémon must be replaced first';
    END IF;
    IF NOT (v_uid = ANY(v_battle.forced_switch_players)) THEN
      RAISE EXCEPTION '[WAIT_FOR_OPPONENT] Waiting for opponent to replace their fainted Pokémon';
    END IF;

    SELECT * INTO v_target_slot FROM public.battle_slots
    WHERE battle_id = v_battle.id AND side = v_side AND slot_number = p_switch_slot_number;
    IF v_target_slot.id IS NULL OR v_target_slot.fainted OR v_target_slot.current_hp <= 0 THEN
      RAISE EXCEPTION '[INVALID_SWITCH] Cannot switch to a fainted or missing Pokémon';
    END IF;

    INSERT INTO public.battle_turn_actions (
      battle_id, room_id, round_number, player_id, is_cpu, side, action_type, target_slot_number, client_request_id, resolved
    ) VALUES (
      v_battle.id, p_room_id, p_round_number, v_uid, FALSE, v_side, 'forced_switch', p_switch_slot_number, p_client_request_id, TRUE
    );

    UPDATE public.battle_matches
    SET
      team_a_active_slot = CASE WHEN v_side = 'A' THEN p_switch_slot_number ELSE team_a_active_slot END,
      team_b_active_slot = CASE WHEN v_side = 'B' THEN p_switch_slot_number ELSE team_b_active_slot END,
      forced_switch_players = array_remove(forced_switch_players, v_uid)
    WHERE id = v_battle.id
    RETURNING * INTO v_battle;

    PERFORM public._battle_append_event_locked(
      v_battle.id, p_room_id, p_round_number, 'switch_in', v_side, NULL,
      NULL, NULL, 0, NULL, FALSE, NULL,
      format('Team %s sent out %s!', v_side, v_target_slot.pokemon_name)
    );
    PERFORM public._battle_entry_ability_locked(v_battle.id, p_round_number, v_side);

    IF v_battle.team_b_is_cpu AND array_position(v_battle.forced_switch_players, NULL) IS NOT NULL THEN
      v_battle := public._battle_apply_cpu_forced_switch_locked(v_battle.id);
    END IF;

    IF COALESCE(array_length(v_battle.forced_switch_players, 1), 0) = 0 THEN
      UPDATE public.battle_matches
      SET phase = 'battle', current_round = current_round + 1
      WHERE id = v_battle.id
      RETURNING * INTO v_battle;
    END IF;

    RETURN jsonb_build_object('battle_match', row_to_json(v_battle));
  END IF;

  IF v_battle.phase <> 'battle' THEN
    RAISE EXCEPTION '[INVALID_PHASE] Battle is currently in phase "%"', v_battle.phase;
  END IF;
  IF p_action_type NOT IN ('move', 'switch') THEN
    RAISE EXCEPTION '[INVALID_ACTION] Action must be move or switch';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.battle_turn_actions
    WHERE battle_id = v_battle.id AND round_number = p_round_number AND side = v_side AND action_type IN ('move', 'switch')
  ) THEN
    RAISE EXCEPTION '[DUPLICATE_ACTION] You have already locked your action for Round %', p_round_number;
  END IF;

  SELECT * INTO v_active_slot FROM public.battle_slots
  WHERE battle_id = v_battle.id AND side = v_side
    AND slot_number = (CASE WHEN v_side = 'A' THEN v_battle.team_a_active_slot ELSE v_battle.team_b_active_slot END);

  IF v_active_slot.id IS NULL OR v_active_slot.fainted THEN
    RAISE EXCEPTION '[ACTIVE_FAINTED] Active Pokémon cannot act while fainted';
  END IF;

  IF p_action_type = 'switch' THEN
    IF p_switch_slot_number = v_active_slot.slot_number THEN
      RAISE EXCEPTION '[ALREADY_ACTIVE] That Pokémon is already on the field';
    END IF;
    SELECT * INTO v_target_slot FROM public.battle_slots
    WHERE battle_id = v_battle.id AND side = v_side AND slot_number = p_switch_slot_number;
    IF v_target_slot.id IS NULL OR v_target_slot.fainted OR v_target_slot.current_hp <= 0 THEN
      RAISE EXCEPTION '[INVALID_SWITCH] Cannot switch to a fainted Pokémon';
    END IF;
  ELSE
    IF p_move_index IS NULL OR p_move_index < -1 OR p_move_index >= jsonb_array_length(v_active_slot.moves) THEN
      RAISE EXCEPTION '[INVALID_MOVE] Move index out of bounds for this Pokémon';
    END IF;
    IF p_move_index >= 0 AND COALESCE(((v_active_slot.moves -> p_move_index) ->> 'pp')::INTEGER, 0) <= 0 THEN
      RAISE EXCEPTION '[NO_PP] Selected move has 0 PP remaining';
    END IF;
  END IF;

  INSERT INTO public.battle_turn_actions (
    battle_id, room_id, round_number, player_id, is_cpu, side, action_type, move_index, target_slot_number, client_request_id
  ) VALUES (
    v_battle.id, p_room_id, p_round_number, v_uid, FALSE, v_side, p_action_type, p_move_index, p_switch_slot_number, p_client_request_id
  );

  -- Server immediately executes CPU counter-action inside same transaction
  IF v_battle.team_b_is_cpu THEN
    PERFORM public._battle_pick_cpu_action_locked(v_battle.id);
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.battle_turn_actions
    WHERE battle_id = v_battle.id AND round_number = p_round_number
      AND side <> v_side AND action_type IN ('move', 'switch') AND NOT resolved
  ) INTO v_opp_submitted;

  IF v_opp_submitted THEN
    v_battle := public._resolve_battle_round_locked(v_battle.id);
    IF v_battle.team_b_is_cpu AND v_battle.phase = 'forced_switch' AND array_position(v_battle.forced_switch_players, NULL) IS NOT NULL THEN
      v_battle := public._battle_apply_cpu_forced_switch_locked(v_battle.id);
    END IF;
  END IF;

  RETURN jsonb_build_object('battle_match', row_to_json(v_battle), 'round_resolved', v_opp_submitted);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_interactive_battle_state(
  p_room_id UUID,
  p_battle_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_battle public.battle_matches;
  v_slots JSONB := '[]'::jsonb;
  v_events JSONB := '[]'::jsonb;
  v_history JSONB := '[]'::jsonb;
  v_my_action public.battle_turn_actions;
  v_opp_submitted BOOLEAN := FALSE;
  v_my_side TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;
  IF NOT public.is_active_room_member(p_room_id, v_uid) THEN
    RAISE EXCEPTION '[NOT_ROOM_MEMBER] Only active room members may view this battle';
  END IF;

  IF p_battle_id IS NOT NULL THEN
    SELECT * INTO v_battle FROM public.battle_matches WHERE id = p_battle_id AND room_id = p_room_id;
  ELSE
    SELECT * INTO v_battle FROM public.battle_matches WHERE room_id = p_room_id AND status <> 'archived'
    ORDER BY created_at DESC LIMIT 1;
    IF v_battle.id IS NULL THEN
      SELECT * INTO v_battle FROM public.battle_matches WHERE room_id = p_room_id
      ORDER BY battle_number DESC, created_at DESC LIMIT 1;
    END IF;
  END IF;

  IF v_battle.id IS NULL THEN
    RETURN jsonb_build_object('battle_match', NULL, 'slots', '[]'::jsonb, 'events', '[]'::jsonb, 'history', '[]'::jsonb, 'server_time', clock_timestamp());
  END IF;

  IF NOT (v_uid = v_battle.team_a_player_id OR (v_battle.team_b_player_id IS NOT NULL AND v_uid = v_battle.team_b_player_id)) THEN
    RAISE EXCEPTION '[FORBIDDEN] Only the two participants can view this battle';
  END IF;

  v_my_side := CASE WHEN v_uid = v_battle.team_a_player_id THEN 'A' ELSE 'B' END;

  SELECT COALESCE(jsonb_agg(row_to_json(s) ORDER BY s.side, s.slot_number ASC), '[]'::jsonb)
  INTO v_slots
  FROM public.battle_slots s WHERE s.battle_id = v_battle.id;

  SELECT COALESCE(jsonb_agg(row_to_json(e) ORDER BY e.seq ASC), '[]'::jsonb)
  INTO v_events
  FROM public.battle_events e WHERE e.battle_id = v_battle.id;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', bm.id, 'battle_number', bm.battle_number, 'mode', bm.mode,
      'winner_side', bm.winner_side, 'winner_player_id', bm.winner_player_id,
      'team_a_remaining', bm.team_a_remaining, 'team_b_remaining', bm.team_b_remaining,
      'total_turns', bm.total_turns, 'completed_at', bm.completed_at, 'final_report', bm.final_report
    ) ORDER BY bm.battle_number DESC
  ), '[]'::jsonb)
  INTO v_history
  FROM public.battle_matches bm
  WHERE bm.room_id = p_room_id AND bm.final_report IS NOT NULL;

  SELECT * INTO v_my_action FROM public.battle_turn_actions
  WHERE battle_id = v_battle.id AND round_number = v_battle.current_round
    AND side = v_my_side AND NOT resolved
  LIMIT 1;

  SELECT EXISTS (
    SELECT 1 FROM public.battle_turn_actions
    WHERE battle_id = v_battle.id AND round_number = v_battle.current_round
      AND side <> v_my_side AND NOT resolved
  ) INTO v_opp_submitted;

  RETURN jsonb_build_object(
    'battle_match', row_to_json(v_battle),
    'slots', v_slots,
    'events', v_events,
    'history', v_history,
    'my_action', CASE WHEN v_my_action.id IS NOT NULL THEN row_to_json(v_my_action) ELSE NULL END,
    'opponent_submitted', v_opp_submitted,
    'server_time', clock_timestamp()
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 12. Grants & Permissions for All Migration 012 RPCs
-- -----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION
  public.is_room_status_active(TEXT),
  public.get_my_active_rooms(TEXT),
  public.get_my_completed_rooms(TEXT, INTEGER, INTEGER),
  public.create_private_room(TEXT, INTEGER, UUID, TEXT),
  public.create_cpu_room(TEXT, TEXT, TEXT, UUID),
  public.cancel_room(UUID),
  public.join_human_matchmaking(TEXT, JSONB),
  public.poll_human_matchmaking(),
  public.cancel_human_matchmaking(),
  public.execute_cpu_draft_step(UUID),
  public.execute_cpu_auction_step(UUID, UUID),
  public._battle_pick_cpu_action_locked(UUID),
  public._battle_apply_cpu_forced_switch_locked(UUID)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.is_room_status_active(TEXT),
  public.get_my_active_rooms(TEXT),
  public.get_my_completed_rooms(TEXT, INTEGER, INTEGER),
  public.create_private_room(TEXT, INTEGER, UUID, TEXT),
  public.create_cpu_room(TEXT, TEXT, TEXT, UUID),
  public.close_room(UUID),
  public.cancel_room(UUID),
  public.leave_room(UUID),
  public.join_room_by_code(TEXT),
  public.start_room(UUID),
  public.join_human_matchmaking(TEXT, JSONB),
  public.poll_human_matchmaking(),
  public.cancel_human_matchmaking(),
  public.execute_cpu_draft_step(UUID),
  public.execute_cpu_auction_step(UUID, UUID),
  public.get_player_profile_stats(),
  public.get_online_multiplayer_summary()
TO authenticated;

GRANT EXECUTE ON FUNCTION
  public.get_online_multiplayer_summary()
TO anon;
