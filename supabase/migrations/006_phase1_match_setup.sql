-- =============================================================================
-- Pokémon Draft Arena — Migration 006 (Phase 1):
-- Match Setup Configuration Persistence, Validation & Online Summary
-- Incremental migration preserving Phases 1–5 schemas, auth, rooms & auctions.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. room_match_configs (1-to-1 with public.rooms)
-- Persists host-configured match format, selection mode & auction parameters.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.room_match_configs (
  room_id UUID PRIMARY KEY REFERENCES public.rooms(id) ON DELETE CASCADE,
  updated_by UUID REFERENCES public.player_profiles(id) ON DELETE SET NULL,
  -- Game Format
  team_size INTEGER NOT NULL DEFAULT 6
    CHECK (team_size BETWEEN 1 AND 12),
  match_format TEXT NOT NULL DEFAULT '1v1_draft'
    CHECK (match_format IN ('1v1_draft', 'multi_player_draft')),
  battle_rounds INTEGER NOT NULL DEFAULT 6
    CHECK (battle_rounds BETWEEN 1 AND 12),
  -- Pokémon Selection (Phase 1 foundation; advanced pool filters reserved for Phase 2)
  selection_method TEXT NOT NULL DEFAULT 'random'
    CHECK (selection_method = 'random'),
  filter_status TEXT NOT NULL DEFAULT 'phase_2_reserved',
  -- Standard Auction Configuration (single auction style, configurable bounds)
  auction_mode TEXT NOT NULL DEFAULT 'standard'
    CHECK (auction_mode = 'standard'),
  starting_budget INTEGER NOT NULL DEFAULT 100
    CHECK (starting_budget BETWEEN 10 AND 10000),
  min_starting_bid INTEGER NOT NULL DEFAULT 1
    CHECK (min_starting_bid BETWEEN 1 AND 1000),
  min_bid_increment INTEGER NOT NULL DEFAULT 1
    CHECK (min_bid_increment BETWEEN 1 AND 500),
  bid_duration_seconds INTEGER NOT NULL DEFAULT 30
    CHECK (bid_duration_seconds BETWEEN 10 AND 300),
  late_bid_window_seconds INTEGER NOT NULL DEFAULT 10
    CHECK (late_bid_window_seconds BETWEEN 0 AND 60),
  late_bid_extension_seconds INTEGER NOT NULL DEFAULT 10
    CHECK (late_bid_extension_seconds BETWEEN 0 AND 60),
  setup_status TEXT NOT NULL DEFAULT 'configuring'
    CHECK (setup_status IN ('configuring', 'locked')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_match_cfg_min_bid_budget CHECK (min_starting_bid <= starting_budget),
  CONSTRAINT chk_match_cfg_min_inc_budget CHECK (min_bid_increment <= starting_budget),
  CONSTRAINT chk_match_cfg_late_window CHECK (late_bid_window_seconds <= bid_duration_seconds)
);

DROP TRIGGER IF EXISTS trg_room_match_configs_updated_at ON public.room_match_configs;
CREATE TRIGGER trg_room_match_configs_updated_at
  BEFORE UPDATE ON public.room_match_configs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 2. Auto-provision default match config when a private room is created
--    and lock setup_status when the room transitions out of 'waiting'
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ensure_room_match_config_on_insert()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.room_match_configs (
    room_id,
    updated_by,
    match_format,
    setup_status
  ) VALUES (
    NEW.id,
    NEW.host_id,
    CASE WHEN NEW.max_players = 2 THEN '1v1_draft' ELSE 'multi_player_draft' END,
    CASE WHEN NEW.status = 'waiting' THEN 'configuring' ELSE 'locked' END
  )
  ON CONFLICT (room_id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_rooms_auto_match_config ON public.rooms;
CREATE TRIGGER trg_rooms_auto_match_config
  AFTER INSERT ON public.rooms
  FOR EACH ROW EXECUTE FUNCTION public.ensure_room_match_config_on_insert();

CREATE OR REPLACE FUNCTION public.sync_match_config_lock_on_room_start()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status <> 'waiting' AND OLD.status = 'waiting' THEN
    UPDATE public.room_match_configs
    SET setup_status = 'locked'
    WHERE room_id = NEW.id
      AND setup_status <> 'locked';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_rooms_lock_match_config ON public.rooms;
CREATE TRIGGER trg_rooms_lock_match_config
  AFTER UPDATE OF status ON public.rooms
  FOR EACH ROW EXECUTE FUNCTION public.sync_match_config_lock_on_room_start();

-- Backfill existing rooms safely without altering existing data
INSERT INTO public.room_match_configs (room_id, updated_by, match_format, setup_status)
SELECT
  r.id,
  r.host_id,
  CASE WHEN r.max_players = 2 THEN '1v1_draft' ELSE 'multi_player_draft' END,
  CASE WHEN r.status = 'waiting' THEN 'configuring' ELSE 'locked' END
FROM public.rooms r
ON CONFLICT (room_id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 3. Host-Only Match Configuration RPC (Server-Authoritative Validation)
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

  IF p_team_size IS NULL OR p_team_size < 1 OR p_team_size > 12 THEN
    RAISE EXCEPTION '[INVALID_TEAM_SIZE] Team size must be between 1 and 12 Pokémon';
  END IF;

  IF v_format NOT IN ('1v1_draft', 'multi_player_draft') THEN
    RAISE EXCEPTION '[INVALID_MATCH_FORMAT] Match format must be 1v1_draft or multi_player_draft';
  END IF;

  IF v_format = '1v1_draft' AND v_target_max_players > 2 THEN
    v_format := 'multi_player_draft';
  END IF;

  IF p_battle_rounds IS NULL OR p_battle_rounds < 1 OR p_battle_rounds > 12 THEN
    RAISE EXCEPTION '[INVALID_ROUNDS] Battle rounds must be between 1 and 12';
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
    room_id,
    updated_by,
    team_size,
    match_format,
    battle_rounds,
    selection_method,
    filter_status,
    auction_mode,
    starting_budget,
    min_starting_bid,
    min_bid_increment,
    bid_duration_seconds,
    late_bid_window_seconds,
    late_bid_extension_seconds,
    setup_status
  ) VALUES (
    p_room_id,
    v_uid,
    p_team_size,
    v_format,
    p_battle_rounds,
    'random',
    'phase_2_reserved',
    'standard',
    p_starting_budget,
    p_min_starting_bid,
    p_min_bid_increment,
    p_bid_duration_seconds,
    p_late_bid_window_seconds,
    p_late_bid_extension_seconds,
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
-- 4. Aggregate Online Multiplayer Status (Zero Private Room Leakage)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_online_multiplayer_summary()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_waiting_rooms INTEGER := 0;
  v_active_rooms INTEGER := 0;
  v_active_trainers INTEGER := 0;
BEGIN
  SELECT
    COUNT(*) FILTER (WHERE status = 'waiting')::INTEGER,
    COUNT(*) FILTER (WHERE status IN ('waiting', 'pre_auction', 'in_auction'))::INTEGER
  INTO v_waiting_rooms, v_active_rooms
  FROM public.rooms;

  SELECT COUNT(DISTINCT rm.player_id)::INTEGER
  INTO v_active_trainers
  FROM public.room_members rm
  INNER JOIN public.rooms r ON r.id = rm.room_id
  WHERE rm.status = 'active'
    AND r.status IN ('waiting', 'pre_auction', 'in_auction');

  RETURN jsonb_build_object(
    'waiting_rooms_count', COALESCE(v_waiting_rooms, 0),
    'active_rooms_count', COALESCE(v_active_rooms, 0),
    'active_trainers_count', COALESCE(v_active_trainers, 0)
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 5. RLS, Grants & Realtime Replication
-- -----------------------------------------------------------------------------
ALTER TABLE public.room_match_configs ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.room_match_configs TO authenticated;

REVOKE ALL ON FUNCTION
  public.ensure_room_match_config_on_insert(),
  public.sync_match_config_lock_on_room_start(),
  public.save_room_match_config(UUID, INTEGER, INTEGER, TEXT, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER),
  public.get_online_multiplayer_summary()
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.save_room_match_config(UUID, INTEGER, INTEGER, TEXT, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER)
TO authenticated;

GRANT EXECUTE ON FUNCTION
  public.get_online_multiplayer_summary()
TO anon, authenticated;

DROP POLICY IF EXISTS "Room members can view room_match_configs" ON public.room_match_configs;
CREATE POLICY "Room members can view room_match_configs"
  ON public.room_match_configs FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.rooms r
      WHERE r.id = room_id AND r.host_id = auth.uid()
    )
    OR public.is_active_room_member(room_id, auth.uid())
  );

ALTER TABLE public.room_match_configs REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'room_match_configs'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.room_match_configs;
    END IF;
  END IF;
END;
$$;
