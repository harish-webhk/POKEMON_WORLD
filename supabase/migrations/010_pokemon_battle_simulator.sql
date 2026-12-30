-- =============================================================================
-- Pokémon Draft Arena — Migration 010:
-- Multiplayer 6v6 Battle Simulator Persistence, Canonical Seed, Snapshots,
-- Duplicate-Battle Prevention, RLS Privacy & Realtime Synchronization
-- Incremental migration preserving Migrations 001–009.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.battle_matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL UNIQUE REFERENCES public.rooms(id) ON DELETE CASCADE,
  mode TEXT NOT NULL DEFAULT 'draft' CHECK (mode IN ('draft', 'auction')),
  team_a_player_id UUID NOT NULL REFERENCES public.player_profiles(id),
  team_b_player_id UUID NOT NULL REFERENCES public.player_profiles(id),
  battle_seed TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'initialized' CHECK (status IN ('initialized', 'completed')),
  team_a_snapshot JSONB NOT NULL DEFAULT '[]'::jsonb,
  team_b_snapshot JSONB NOT NULL DEFAULT '[]'::jsonb,
  events_log JSONB NOT NULL DEFAULT '[]'::jsonb,
  final_report JSONB,
  winner_side TEXT CHECK (winner_side IN ('A', 'B')),
  winner_player_id UUID REFERENCES public.player_profiles(id),
  team_a_remaining INTEGER NOT NULL DEFAULT 0 CHECK (team_a_remaining >= 0),
  team_b_remaining INTEGER NOT NULL DEFAULT 0 CHECK (team_b_remaining >= 0),
  total_turns INTEGER NOT NULL DEFAULT 0 CHECK (total_turns >= 0),
  created_by UUID NOT NULL REFERENCES public.player_profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_battle_matches_room_id
  ON public.battle_matches(room_id);

DROP TRIGGER IF EXISTS trg_battle_matches_updated_at ON public.battle_matches;
CREATE TRIGGER trg_battle_matches_updated_at
  BEFORE UPDATE ON public.battle_matches
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 1. Start or Retrieve Canonical Room Battle Match (Atomic & Duplicate-Safe)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.start_room_battle_match(
  p_room_id UUID,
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
  v_team_b_player UUID;
  v_team_a_snap JSONB := '[]'::jsonb;
  v_team_b_snap JSONB := '[]'::jsonb;
  v_count_a INTEGER := 0;
  v_count_b INTEGER := 0;
  v_seed TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;

  IF NOT public.is_active_room_member(p_room_id, v_uid) THEN
    RAISE EXCEPTION '[NOT_ROOM_MEMBER] Only active room members may access room battles';
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE id = p_room_id
  FOR UPDATE;

  IF v_room.id IS NULL THEN
    RAISE EXCEPTION '[ROOM_NOT_FOUND] Room not found';
  END IF;

  -- Idempotently return any existing canonical battle match (prevents duplicate battle creation)
  SELECT * INTO v_existing
  FROM public.battle_matches
  WHERE room_id = p_room_id
  FOR UPDATE;

  IF v_existing.id IS NOT NULL THEN
    IF v_uid <> v_existing.team_a_player_id AND v_uid <> v_existing.team_b_player_id THEN
      RAISE EXCEPTION '[FORBIDDEN] Only the two match participants can access this battle';
    END IF;
    RETURN v_existing;
  END IF;

  IF v_room.host_id <> v_uid THEN
    RAISE EXCEPTION '[HOST_ONLY] Only the room host can start the battle';
  END IF;

  v_team_a_player := v_room.host_id;

  -- Check Private Draft Mode first
  SELECT * INTO v_draft
  FROM public.draft_sessions
  WHERE room_id = p_room_id;

  IF v_draft.id IS NOT NULL THEN
    IF v_draft.status <> 'completed' THEN
      RAISE EXCEPTION '[DRAFT_NOT_COMPLETED] Complete the team draft before starting the battle';
    END IF;

    v_mode := 'draft';
    v_team_b_player := v_draft.guest_id;

    SELECT
      COALESCE(jsonb_agg(jsonb_build_object('slot_number', ts.slot_number, 'pokemon_id', ts.pokemon_id) ORDER BY ts.slot_number ASC), '[]'::jsonb),
      COUNT(*)::INTEGER
    INTO v_team_a_snap, v_count_a
    FROM public.draft_team_slots ts
    WHERE ts.draft_session_id = v_draft.id
      AND ts.player_id = v_team_a_player;

    SELECT
      COALESCE(jsonb_agg(jsonb_build_object('slot_number', ts.slot_number, 'pokemon_id', ts.pokemon_id) ORDER BY ts.slot_number ASC), '[]'::jsonb),
      COUNT(*)::INTEGER
    INTO v_team_b_snap, v_count_b
    FROM public.draft_team_slots ts
    WHERE ts.draft_session_id = v_draft.id
      AND ts.player_id = v_team_b_player;

    UPDATE public.draft_sessions
    SET battle_started = TRUE
    WHERE id = v_draft.id;
  ELSE
    -- Fallback to Auction Mode ownership
    SELECT * INTO v_auction
    FROM public.auction_sessions
    WHERE room_id = p_room_id;

    IF v_auction.id IS NULL OR v_auction.status <> 'completed' THEN
      RAISE EXCEPTION '[MATCH_NOT_READY] Both players must finish drafting or auctioning teams before starting battle';
    END IF;

    v_mode := 'auction';

    IF p_opponent_id IS NOT NULL AND p_opponent_id <> v_team_a_player THEN
      v_team_b_player := p_opponent_id;
    ELSE
      SELECT pw.player_id INTO v_team_b_player
      FROM public.player_wallets pw
      WHERE pw.auction_session_id = v_auction.id
        AND pw.player_id <> v_team_a_player
      ORDER BY pw.pokemon_count DESC, pw.created_at ASC
      LIMIT 1;
    END IF;

    IF v_team_b_player IS NULL THEN
      RAISE EXCEPTION '[OPPONENT_REQUIRED] An opponent trainer with drafted Pokémon is required';
    END IF;

    WITH numbered_a AS (
      SELECT o.pokemon_id, ROW_NUMBER() OVER (ORDER BY o.acquired_at ASC, o.id ASC) AS slot_number
      FROM public.player_pokemon_ownership o
      WHERE o.auction_session_id = v_auction.id
        AND o.owner_id = v_team_a_player
      LIMIT 6
    )
    SELECT
      COALESCE(jsonb_agg(jsonb_build_object('slot_number', slot_number, 'pokemon_id', pokemon_id) ORDER BY slot_number ASC), '[]'::jsonb),
      COUNT(*)::INTEGER
    INTO v_team_a_snap, v_count_a
    FROM numbered_a;

    WITH numbered_b AS (
      SELECT o.pokemon_id, ROW_NUMBER() OVER (ORDER BY o.acquired_at ASC, o.id ASC) AS slot_number
      FROM public.player_pokemon_ownership o
      WHERE o.auction_session_id = v_auction.id
        AND o.owner_id = v_team_b_player
      LIMIT 6
    )
    SELECT
      COALESCE(jsonb_agg(jsonb_build_object('slot_number', slot_number, 'pokemon_id', pokemon_id) ORDER BY slot_number ASC), '[]'::jsonb),
      COUNT(*)::INTEGER
    INTO v_team_b_snap, v_count_b
    FROM numbered_b;
  END IF;

  IF v_count_a < 1 OR v_count_b < 1 THEN
    RAISE EXCEPTION '[INCOMPLETE_TEAMS] Both teams must have at least 1 drafted Pokémon before battle starts (Host: %, Opponent: %)', v_count_a, v_count_b;
  END IF;

  v_seed := encode(extensions.gen_random_bytes(16), 'hex');

  INSERT INTO public.battle_matches (
    room_id,
    mode,
    team_a_player_id,
    team_b_player_id,
    battle_seed,
    status,
    team_a_snapshot,
    team_b_snapshot,
    created_by
  ) VALUES (
    p_room_id,
    v_mode,
    v_team_a_player,
    v_team_b_player,
    v_seed,
    'initialized',
    v_team_a_snap,
    v_team_b_snap,
    v_uid
  )
  ON CONFLICT (room_id) DO NOTHING
  RETURNING * INTO v_existing;

  IF v_existing.id IS NULL THEN
    SELECT * INTO v_existing
    FROM public.battle_matches
    WHERE room_id = p_room_id;
  END IF;

  UPDATE public.rooms
  SET status = 'completed'
  WHERE id = p_room_id AND status <> 'closed';

  RETURN v_existing;
END;
$$;

-- -----------------------------------------------------------------------------
-- 2. Persist Deterministic Battle Result Once (Canonical Seed Validated)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.finalize_room_battle_match(
  p_room_id UUID,
  p_battle_id UUID,
  p_winner_side TEXT,
  p_winner_player_id UUID,
  p_team_a_remaining INTEGER,
  p_team_b_remaining INTEGER,
  p_total_turns INTEGER,
  p_events_log JSONB,
  p_final_report JSONB
)
RETURNS public.battle_matches
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_battle public.battle_matches;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;

  SELECT * INTO v_battle
  FROM public.battle_matches
  WHERE id = p_battle_id
    AND room_id = p_room_id
  FOR UPDATE;

  IF v_battle.id IS NULL THEN
    RAISE EXCEPTION '[BATTLE_NOT_FOUND] Battle match not found';
  END IF;

  IF v_uid <> v_battle.team_a_player_id AND v_uid <> v_battle.team_b_player_id THEN
    RAISE EXCEPTION '[FORBIDDEN] Only match participants may record battle results';
  END IF;

  -- Prevent conflicting or duplicate writes once completed
  IF v_battle.status = 'completed' THEN
    RETURN v_battle;
  END IF;

  IF p_winner_side NOT IN ('A', 'B') THEN
    RAISE EXCEPTION '[INVALID_WINNER] Winner side must be A or B';
  END IF;

  IF COALESCE(p_final_report ->> 'seed', '') <> v_battle.battle_seed THEN
    RAISE EXCEPTION '[SEED_MISMATCH] Battle report seed does not match authoritative server seed';
  END IF;

  UPDATE public.battle_matches
  SET
    status = 'completed',
    winner_side = p_winner_side,
    winner_player_id = p_winner_player_id,
    team_a_remaining = GREATEST(0, COALESCE(p_team_a_remaining, 0)),
    team_b_remaining = GREATEST(0, COALESCE(p_team_b_remaining, 0)),
    total_turns = GREATEST(0, COALESCE(p_total_turns, 0)),
    events_log = COALESCE(p_events_log, '[]'::jsonb),
    final_report = p_final_report,
    completed_at = clock_timestamp()
  WHERE id = v_battle.id
  RETURNING * INTO v_battle;

  RETURN v_battle;
END;
$$;

-- -----------------------------------------------------------------------------
-- 3. Fetch Room Battle State RPC (Strictly Scoped to the 2 Participants)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_room_battle_match(p_room_id UUID)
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

  IF NOT public.is_active_room_member(p_room_id, v_uid) THEN
    RAISE EXCEPTION '[NOT_ROOM_MEMBER] Only active room members may view this battle';
  END IF;

  SELECT * INTO v_battle
  FROM public.battle_matches
  WHERE room_id = p_room_id;

  IF v_battle.id IS NOT NULL
     AND v_uid <> v_battle.team_a_player_id
     AND v_uid <> v_battle.team_b_player_id THEN
    RAISE EXCEPTION '[FORBIDDEN] Only the two match participants can access this battle';
  END IF;

  RETURN v_battle;
END;
$$;

-- -----------------------------------------------------------------------------
-- 4. RLS, Explicit Grants & Supabase Realtime Publication
-- -----------------------------------------------------------------------------
ALTER TABLE public.battle_matches ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.battle_matches TO authenticated;

REVOKE ALL ON FUNCTION
  public.start_room_battle_match(UUID, UUID),
  public.finalize_room_battle_match(UUID, UUID, TEXT, UUID, INTEGER, INTEGER, INTEGER, JSONB, JSONB),
  public.get_room_battle_match(UUID)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.start_room_battle_match(UUID, UUID),
  public.finalize_room_battle_match(UUID, UUID, TEXT, UUID, INTEGER, INTEGER, INTEGER, JSONB, JSONB),
  public.get_room_battle_match(UUID)
TO authenticated;

DROP POLICY IF EXISTS "Battle participants can view room battle match" ON public.battle_matches;
CREATE POLICY "Battle participants can view room battle match"
  ON public.battle_matches FOR SELECT
  TO authenticated
  USING (
    public.is_active_room_member(room_id, auth.uid())
    AND (team_a_player_id = auth.uid() OR team_b_player_id = auth.uid())
  );

ALTER TABLE public.battle_matches REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'battle_matches'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.battle_matches;
    END IF;
  END IF;
END;
$$;
