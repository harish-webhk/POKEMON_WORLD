-- =============================================================================
-- Pokémon Draft Arena — Migration 008:
-- Private Turn-Based Alternating Team Draft Engine, Strict Reveal Isolation,
-- Slot Placement, Pass Rules, Turn Timer/Timeout & Battle Handoff
-- Incremental migration preserving Migrations 001–007.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Extend room_match_configs with Draft Turn, Pass & Timeout Rules
-- -----------------------------------------------------------------------------
ALTER TABLE public.room_match_configs
  ADD COLUMN IF NOT EXISTS draft_turn_duration_seconds INTEGER NOT NULL DEFAULT 30,
  ADD COLUMN IF NOT EXISTS allow_pass BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS max_passes_per_player INTEGER NOT NULL DEFAULT 5,
  ADD COLUMN IF NOT EXISTS timeout_behavior TEXT NOT NULL DEFAULT 'auto_place';

ALTER TABLE public.room_match_configs
  DROP CONSTRAINT IF EXISTS chk_rmc_draft_turn_duration,
  DROP CONSTRAINT IF EXISTS chk_rmc_max_passes,
  DROP CONSTRAINT IF EXISTS chk_rmc_timeout_behavior;

ALTER TABLE public.room_match_configs
  ADD CONSTRAINT chk_rmc_draft_turn_duration
    CHECK (draft_turn_duration_seconds BETWEEN 10 AND 300),
  ADD CONSTRAINT chk_rmc_max_passes
    CHECK (max_passes_per_player BETWEEN 0 AND 20),
  ADD CONSTRAINT chk_rmc_timeout_behavior
    CHECK (timeout_behavior IN ('auto_place', 'auto_pass'));

-- -----------------------------------------------------------------------------
-- 2. Harden Migration 007 match_random_draws Selection Status & Privacy RLS
--    Ensure active unplaced/unpassed draws cannot be selected by the opponent!
-- -----------------------------------------------------------------------------
ALTER TABLE public.match_random_draws
  DROP CONSTRAINT IF EXISTS match_random_draws_selection_status_check;

ALTER TABLE public.match_random_draws
  ADD CONSTRAINT match_random_draws_selection_status_check
  CHECK (selection_status IN ('revealed', 'reserved_for_auction', 'placed', 'passed', 'completed'));

DROP POLICY IF EXISTS "Room members can view match_random_draws" ON public.match_random_draws;
CREATE POLICY "Room members can view match_random_draws"
  ON public.match_random_draws FOR SELECT
  TO authenticated
  USING (
    public.is_active_room_member(room_id, auth.uid())
    AND (
      drawn_by = auth.uid()
      OR selection_status IN ('placed', 'passed', 'completed')
    )
  );

-- -----------------------------------------------------------------------------
-- 3. Public Turn-Draft State, Strict Private Reveals, Team Slots & Passed History
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.draft_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL UNIQUE REFERENCES public.rooms(id) ON DELETE CASCADE,
  selection_session_id UUID NOT NULL REFERENCES public.match_selection_sessions(id) ON DELETE CASCADE,
  host_id UUID NOT NULL REFERENCES public.player_profiles(id),
  guest_id UUID REFERENCES public.player_profiles(id),
  team_size INTEGER NOT NULL DEFAULT 6 CHECK (team_size BETWEEN 1 AND 12),
  turn_duration_seconds INTEGER NOT NULL DEFAULT 30 CHECK (turn_duration_seconds BETWEEN 10 AND 300),
  allow_pass BOOLEAN NOT NULL DEFAULT TRUE,
  max_passes_per_player INTEGER NOT NULL DEFAULT 5 CHECK (max_passes_per_player BETWEEN 0 AND 20),
  timeout_behavior TEXT NOT NULL DEFAULT 'auto_place'
    CHECK (timeout_behavior IN ('auto_place', 'auto_pass')),
  current_turn_number INTEGER NOT NULL DEFAULT 1 CHECK (current_turn_number >= 1),
  current_player_id UUID NOT NULL REFERENCES public.player_profiles(id),
  current_turn_started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  current_turn_expires_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  turns_completed INTEGER NOT NULL DEFAULT 0 CHECK (turns_completed >= 0),
  passes_used JSONB NOT NULL DEFAULT '{}'::jsonb,
  passed_count INTEGER NOT NULL DEFAULT 0 CHECK (passed_count >= 0),
  remaining_pool_count INTEGER NOT NULL DEFAULT 0 CHECK (remaining_pool_count >= 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed')),
  battle_started BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

DROP TRIGGER IF EXISTS trg_draft_sessions_updated_at ON public.draft_sessions;
CREATE TRIGGER trg_draft_sessions_updated_at
  BEFORE UPDATE ON public.draft_sessions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Strict private reveal table: NEVER published via shared Realtime, and RLS allows active_player_id ONLY
CREATE TABLE IF NOT EXISTS public.draft_private_turns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  draft_session_id UUID NOT NULL REFERENCES public.draft_sessions(id) ON DELETE CASCADE,
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  turn_number INTEGER NOT NULL CHECK (turn_number >= 1),
  active_player_id UUID NOT NULL REFERENCES public.player_profiles(id),
  pokemon_id INTEGER NOT NULL REFERENCES public.pokemon(id),
  draw_id UUID REFERENCES public.match_random_draws(id) ON DELETE SET NULL,
  outcome TEXT NOT NULL DEFAULT 'pending'
    CHECK (outcome IN ('pending', 'placed', 'passed', 'auto_placed', 'auto_passed')),
  placed_slot_number INTEGER,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (draft_session_id, turn_number),
  UNIQUE (draft_session_id, pokemon_id)
);

CREATE INDEX IF NOT EXISTS idx_draft_private_turns_lookup
  ON public.draft_private_turns (draft_session_id, turn_number DESC);

-- Public two-sided Team Slots table (LEFT Host board & RIGHT Guest board)
CREATE TABLE IF NOT EXISTS public.draft_team_slots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  draft_session_id UUID NOT NULL REFERENCES public.draft_sessions(id) ON DELETE CASCADE,
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES public.player_profiles(id) ON DELETE CASCADE,
  slot_number INTEGER NOT NULL CHECK (slot_number BETWEEN 1 AND 12),
  pokemon_id INTEGER NOT NULL REFERENCES public.pokemon(id),
  turn_number INTEGER NOT NULL CHECK (turn_number >= 1),
  placed_via TEXT NOT NULL DEFAULT 'manual' CHECK (placed_via IN ('manual', 'auto_timeout')),
  client_request_id UUID,
  placed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (draft_session_id, player_id, slot_number),
  UNIQUE (draft_session_id, pokemon_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_draft_team_slots_idempotency
  ON public.draft_team_slots (draft_session_id, player_id, client_request_id)
  WHERE client_request_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_draft_team_slots_room
  ON public.draft_team_slots (room_id, player_id, slot_number);

-- Public passed Pokémon history (inserted ONLY after turn resolves via pass/auto-pass)
CREATE TABLE IF NOT EXISTS public.draft_passed_pokemon (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  draft_session_id UUID NOT NULL REFERENCES public.draft_sessions(id) ON DELETE CASCADE,
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES public.player_profiles(id),
  pokemon_id INTEGER NOT NULL REFERENCES public.pokemon(id),
  turn_number INTEGER NOT NULL CHECK (turn_number >= 1),
  passed_via TEXT NOT NULL DEFAULT 'manual' CHECK (passed_via IN ('manual', 'auto_timeout')),
  client_request_id UUID,
  passed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (draft_session_id, pokemon_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_draft_passed_pokemon_idempotency
  ON public.draft_passed_pokemon (draft_session_id, player_id, client_request_id)
  WHERE client_request_id IS NOT NULL;

-- -----------------------------------------------------------------------------
-- 4. Save Host Draft Rules RPC
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.save_room_draft_rules(
  p_room_id UUID,
  p_draft_turn_duration_seconds INTEGER DEFAULT 30,
  p_allow_pass BOOLEAN DEFAULT TRUE,
  p_max_passes_per_player INTEGER DEFAULT 5,
  p_timeout_behavior TEXT DEFAULT 'auto_place'
)
RETURNS public.room_match_configs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.rooms;
  v_behavior TEXT := LOWER(COALESCE(NULLIF(trim(p_timeout_behavior), ''), 'auto_place'));
  v_max_passes INTEGER := CASE WHEN COALESCE(p_allow_pass, TRUE) THEN COALESCE(p_max_passes_per_player, 5) ELSE 0 END;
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
    RAISE EXCEPTION '[HOST_ONLY] Only the room host can configure draft rules';
  END IF;

  IF v_room.status <> 'waiting' THEN
    RAISE EXCEPTION '[SETUP_LOCKED] Draft rules cannot be modified after the match starts';
  END IF;

  IF p_draft_turn_duration_seconds IS NULL OR p_draft_turn_duration_seconds < 10 OR p_draft_turn_duration_seconds > 300 THEN
    RAISE EXCEPTION '[INVALID_TURN_DURATION] Draft turn duration must be between 10 and 300 seconds';
  END IF;

  IF v_max_passes < 0 OR v_max_passes > 20 THEN
    RAISE EXCEPTION '[INVALID_MAX_PASSES] Maximum passes per player must be between 0 and 20';
  END IF;

  IF v_behavior NOT IN ('auto_place', 'auto_pass') THEN
    RAISE EXCEPTION '[INVALID_TIMEOUT_BEHAVIOR] Timeout behavior must be auto_place or auto_pass';
  END IF;

  IF v_behavior = 'auto_pass' AND NOT COALESCE(p_allow_pass, TRUE) THEN
    v_behavior := 'auto_place';
  END IF;

  INSERT INTO public.room_match_configs (room_id, updated_by)
  VALUES (p_room_id, v_uid)
  ON CONFLICT (room_id) DO NOTHING;

  UPDATE public.room_match_configs
  SET
    updated_by = v_uid,
    draft_turn_duration_seconds = p_draft_turn_duration_seconds,
    allow_pass = COALESCE(p_allow_pass, TRUE),
    max_passes_per_player = v_max_passes,
    timeout_behavior = v_behavior
  WHERE room_id = p_room_id
  RETURNING * INTO v_config;

  RETURN v_config;
END;
$$;

-- -----------------------------------------------------------------------------
-- 5. Internal Private Draw & Turn Advancement Helpers (Locked)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._issue_private_draft_turn_locked(
  p_draft_session_id UUID,
  p_active_player_id UUID,
  p_turn_number INTEGER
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
  v_remaining INTEGER;
  v_rand_int INTEGER;
  v_pick_index INTEGER;
  v_picked_pokemon_id INTEGER;
  v_draw_rec public.match_random_draws;
  v_next_draw_num INTEGER;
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
  v_cats := ARRAY(SELECT jsonb_array_elements_text(COALESCE(v_snap->'filter_categories', '["all"]'::jsonb)));
  v_types := ARRAY(SELECT jsonb_array_elements_text(COALESCE(v_snap->'filter_types', '[]'::jsonb)));
  v_gens := ARRAY(SELECT (jsonb_array_elements_text(COALESCE(v_snap->'filter_generations', '[]'::jsonb)))::INTEGER);

  SELECT ARRAY_AGG(e.pokemon_id ORDER BY e.pokemon_id ASC)
  INTO v_pool_ids
  FROM public._query_eligible_pokemon_ids(
    v_cats,
    v_types,
    COALESCE(v_snap->>'type_match_mode', 'any'),
    v_gens,
    NULLIF(v_snap->>'power_min_bst', '')::INTEGER,
    NULLIF(v_snap->>'power_min_stat', '')::INTEGER,
    COALESCE(v_snap->>'power_min_stat_key', 'any'),
    NULLIF(v_snap->>'power_min_speed', '')::INTEGER,
    NULLIF(v_snap->>'power_min_hp', '')::INTEGER
  ) e
  WHERE e.pokemon_id NOT IN (
    SELECT pt.pokemon_id
    FROM public.draft_private_turns pt
    WHERE pt.draft_session_id = p_draft_session_id
  )
  AND e.pokemon_id NOT IN (
    SELECT d.pokemon_id
    FROM public.match_random_draws d
    WHERE d.selection_session_id = v_sel.id
  );

  v_remaining := COALESCE(array_length(v_pool_ids, 1), 0);
  IF v_remaining = 0 THEN
    RAISE EXCEPTION '[NO_ELIGIBLE_POKEMON] No unselected eligible Pokémon remain in the draft pool';
  END IF;

  v_rand_int := abs(('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::integer);
  v_pick_index := (v_rand_int % v_remaining) + 1;
  v_picked_pokemon_id := v_pool_ids[v_pick_index];
  v_next_draw_num := COALESCE(v_sel.current_draw_number, 0) + 1;

  INSERT INTO public.match_random_draws (
    selection_session_id,
    room_id,
    draw_number,
    pokemon_id,
    drawn_by,
    selection_status,
    remaining_pool_count,
    selected_at
  ) VALUES (
    v_sel.id,
    v_sel.room_id,
    v_next_draw_num,
    v_picked_pokemon_id,
    p_active_player_id,
    'revealed',
    v_remaining - 1,
    clock_timestamp()
  )
  RETURNING * INTO v_draw_rec;

  -- Keep match_selection_sessions.current_pokemon_id NULL so inactive player never reads private turn Pokémon
  UPDATE public.match_selection_sessions
  SET
    current_draw_number = v_next_draw_num,
    current_pokemon_id = NULL
  WHERE id = v_sel.id;

  INSERT INTO public.draft_private_turns (
    draft_session_id,
    room_id,
    turn_number,
    active_player_id,
    pokemon_id,
    draw_id,
    outcome
  ) VALUES (
    p_draft_session_id,
    v_draft.room_id,
    p_turn_number,
    p_active_player_id,
    v_picked_pokemon_id,
    v_draw_rec.id,
    'pending'
  );

  UPDATE public.draft_sessions
  SET remaining_pool_count = v_remaining - 1
  WHERE id = p_draft_session_id;

  RETURN v_picked_pokemon_id;
END;
$$;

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
  v_host_count INTEGER := 0;
  v_guest_count INTEGER := 0;
  v_next_player UUID;
  v_next_turn INTEGER;
  v_now TIMESTAMPTZ := clock_timestamp();
BEGIN
  SELECT * INTO v_draft
  FROM public.draft_sessions
  WHERE id = p_draft_session_id
  FOR UPDATE;

  SELECT COUNT(*)::INTEGER INTO v_host_count
  FROM public.draft_team_slots
  WHERE draft_session_id = p_draft_session_id AND player_id = v_draft.host_id;

  SELECT COUNT(*)::INTEGER INTO v_guest_count
  FROM public.draft_team_slots
  WHERE draft_session_id = p_draft_session_id AND player_id = v_draft.guest_id;

  IF v_host_count >= v_draft.team_size
     AND (v_draft.guest_id IS NULL OR v_guest_count >= v_draft.team_size) THEN
    UPDATE public.draft_sessions
    SET
      status = 'completed',
      turns_completed = turns_completed + 1,
      completed_at = v_now
    WHERE id = p_draft_session_id
    RETURNING * INTO v_draft;

    UPDATE public.match_selection_sessions
    SET status = 'completed', completed_at = v_now
    WHERE id = v_draft.selection_session_id;

    UPDATE public.rooms
    SET status = 'completed'
    WHERE id = v_draft.room_id;

    RETURN v_draft;
  END IF;

  -- Alternate Host <-> Guest cleanly, keeping remaining player active if one team already finished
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

  v_next_turn := v_draft.current_turn_number + 1;

  UPDATE public.draft_sessions
  SET
    current_turn_number = v_next_turn,
    current_player_id = v_next_player,
    current_turn_started_at = v_now,
    current_turn_expires_at = v_now + (v_draft.turn_duration_seconds * interval '1 second'),
    turns_completed = turns_completed + 1
  WHERE id = p_draft_session_id
  RETURNING * INTO v_draft;

  PERFORM public._issue_private_draft_turn_locked(
    p_draft_session_id,
    v_next_player,
    v_next_turn
  );

  SELECT * INTO v_draft
  FROM public.draft_sessions
  WHERE id = p_draft_session_id;

  RETURN v_draft;
END;
$$;

-- -----------------------------------------------------------------------------
-- 6. Start Match / Initialize Private Turn-Based Draft Session (Overrides start_room cleanly)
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
  v_active_count INTEGER;
  v_guest_id UUID;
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

  SELECT COUNT(*)::INTEGER INTO v_active_count
  FROM public.room_members
  WHERE room_id = p_room_id AND status = 'active';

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
    RAISE EXCEPTION '[POOL_TOO_SMALL] Eligible Pokémon pool (% available) is smaller than required pool (% slots + % max passes = %). Relax selection filters before starting.',
      v_eligible_count,
      2 * COALESCE(v_cfg.team_size, 6),
      CASE WHEN COALESCE(v_cfg.allow_pass, TRUE) THEN 2 * COALESCE(v_cfg.max_passes_per_player, 5) ELSE 0 END,
      v_required_pool;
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

  SELECT * INTO v_sel
  FROM public.match_selection_sessions
  WHERE room_id = p_room_id;

  IF v_sel.id IS NULL THEN
    INSERT INTO public.match_selection_sessions (
      room_id,
      team_size,
      max_players,
      required_total_slots,
      filter_snapshot,
      filter_config_version,
      eligible_pool_count,
      status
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

  UPDATE public.room_match_configs
  SET setup_status = 'locked'
  WHERE room_id = p_room_id;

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
    current_turn_started_at,
    current_turn_expires_at,
    remaining_pool_count,
    status
  ) VALUES (
    p_room_id,
    v_sel.id,
    v_room.host_id,
    v_guest_id,
    COALESCE(v_cfg.team_size, 6),
    COALESCE(v_cfg.draft_turn_duration_seconds, v_cfg.bid_duration_seconds, 30),
    COALESCE(v_cfg.allow_pass, TRUE),
    COALESCE(v_cfg.max_passes_per_player, 5),
    COALESCE(v_cfg.timeout_behavior, 'auto_place'),
    1,
    v_room.host_id,
    v_now,
    v_now + (COALESCE(v_cfg.draft_turn_duration_seconds, v_cfg.bid_duration_seconds, 30) * interval '1 second'),
    v_eligible_count,
    'active'
  )
  RETURNING * INTO v_draft;

  -- Issue Turn 1 private Pokémon for HOST only
  PERFORM public._issue_private_draft_turn_locked(v_draft.id, v_room.host_id, 1);

  SELECT * INTO v_draft
  FROM public.draft_sessions
  WHERE id = v_draft.id;

  RETURN v_draft;
END;
$$;

-- Update start_room() to initialize the private turn-based draft cleanly
CREATE OR REPLACE FUNCTION public.start_room(p_room_id UUID)
RETURNS public.rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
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

  SELECT * INTO v_room
  FROM public.rooms
  WHERE id = p_room_id
  FOR UPDATE;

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

  PERFORM public.initialize_private_draft(p_room_id, v_uid);

  UPDATE public.rooms
  SET status = 'pre_auction', started_at = NOW()
  WHERE id = p_room_id
  RETURNING * INTO v_room;

  RETURN v_room;
END;
$$;

-- -----------------------------------------------------------------------------
-- 7. Timeout Resolution Helper & RPC (Server Clock Authoritative)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._resolve_draft_timeout_locked(
  p_draft_session_id UUID
)
RETURNS public.draft_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_draft public.draft_sessions;
  v_priv public.draft_private_turns;
  v_used_passes INTEGER := 0;
  v_empty_slot INTEGER;
  v_now TIMESTAMPTZ := clock_timestamp();
BEGIN
  SELECT * INTO v_draft
  FROM public.draft_sessions
  WHERE id = p_draft_session_id
  FOR UPDATE;

  IF v_draft.id IS NULL OR v_draft.status <> 'active' THEN
    RETURN v_draft;
  END IF;

  IF v_now < v_draft.current_turn_expires_at THEN
    RETURN v_draft;
  END IF;

  SELECT * INTO v_priv
  FROM public.draft_private_turns
  WHERE draft_session_id = v_draft.id
    AND turn_number = v_draft.current_turn_number
    AND outcome = 'pending'
  FOR UPDATE;

  IF v_priv.id IS NULL THEN
    RETURN v_draft;
  END IF;

  v_used_passes := COALESCE((v_draft.passes_used ->> v_draft.current_player_id::text)::INTEGER, 0);

  IF v_draft.timeout_behavior = 'auto_pass'
     AND v_draft.allow_pass
     AND v_used_passes < v_draft.max_passes_per_player THEN
    INSERT INTO public.draft_passed_pokemon (
      draft_session_id,
      room_id,
      player_id,
      pokemon_id,
      turn_number,
      passed_via,
      passed_at
    ) VALUES (
      v_draft.id,
      v_draft.room_id,
      v_draft.current_player_id,
      v_priv.pokemon_id,
      v_draft.current_turn_number,
      'auto_timeout',
      v_now
    );

    UPDATE public.draft_private_turns
    SET outcome = 'auto_passed', resolved_at = v_now
    WHERE id = v_priv.id;

    UPDATE public.match_random_draws
    SET selection_status = 'passed'
    WHERE id = v_priv.draw_id;

    UPDATE public.draft_sessions
    SET
      passes_used = jsonb_set(
        passes_used,
        ARRAY[v_draft.current_player_id::text],
        to_jsonb(v_used_passes + 1),
        TRUE
      ),
      passed_count = passed_count + 1
    WHERE id = v_draft.id;
  ELSE
    SELECT s INTO v_empty_slot
    FROM generate_series(1, v_draft.team_size) AS s
    WHERE s NOT IN (
      SELECT ts.slot_number
      FROM public.draft_team_slots ts
      WHERE ts.draft_session_id = v_draft.id
        AND ts.player_id = v_draft.current_player_id
    )
    ORDER BY s ASC
    LIMIT 1;

    IF v_empty_slot IS NULL THEN
      RAISE EXCEPTION '[NO_EMPTY_SLOT] No empty slots remaining for timeout auto-placement';
    END IF;

    INSERT INTO public.draft_team_slots (
      draft_session_id,
      room_id,
      player_id,
      slot_number,
      pokemon_id,
      turn_number,
      placed_via,
      placed_at
    ) VALUES (
      v_draft.id,
      v_draft.room_id,
      v_draft.current_player_id,
      v_empty_slot,
      v_priv.pokemon_id,
      v_draft.current_turn_number,
      'auto_timeout',
      v_now
    );

    UPDATE public.draft_private_turns
    SET
      outcome = 'auto_placed',
      placed_slot_number = v_empty_slot,
      resolved_at = v_now
    WHERE id = v_priv.id;

    UPDATE public.match_random_draws
    SET selection_status = 'placed'
    WHERE id = v_priv.draw_id;
  END IF;

  RETURN public._advance_draft_turn_locked(v_draft.id);
END;
$$;

CREATE OR REPLACE FUNCTION public.resolve_draft_timeout(p_room_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_draft public.draft_sessions;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;

  IF NOT public.is_active_room_member(p_room_id, v_uid) THEN
    RAISE EXCEPTION '[NOT_ROOM_MEMBER] Only active room members may sync draft timeouts';
  END IF;

  SELECT * INTO v_draft
  FROM public.draft_sessions
  WHERE room_id = p_room_id;

  IF v_draft.id IS NULL THEN
    RAISE EXCEPTION '[DRAFT_NOT_FOUND] Draft session not found';
  END IF;

  v_draft := public._resolve_draft_timeout_locked(v_draft.id);

  RETURN jsonb_build_object(
    'draft_session', row_to_json(v_draft),
    'server_time', clock_timestamp()
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 8. Private Draft State RPC (Strict Role-Based Reveal Filtering)
-- Never leaks the active unplaced Pokémon to the inactive player!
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

  -- Recover expired turns cleanly before returning state
  IF v_draft.status = 'active' AND clock_timestamp() >= v_draft.current_turn_expires_at THEN
    v_draft := public._resolve_draft_timeout_locked(v_draft.id);
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', ts.id,
        'player_id', ts.player_id,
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
      ORDER BY ts.player_id, ts.slot_number ASC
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

  -- Strictly authorize private reveal ONLY for the active turn player
  IF v_draft.status = 'active' AND v_draft.current_player_id = v_uid THEN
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
-- 9. Place Pokémon into Selected Empty Slot RPC (Atomic & Idempotent)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.place_draft_pokemon(
  p_room_id UUID,
  p_turn_number INTEGER,
  p_slot_number INTEGER,
  p_client_request_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_draft public.draft_sessions;
  v_priv public.draft_private_turns;
  v_existing_slot public.draft_team_slots;
  v_now TIMESTAMPTZ := clock_timestamp();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;

  IF NOT public.is_active_room_member(p_room_id, v_uid) THEN
    RAISE EXCEPTION '[NOT_ROOM_MEMBER] Only active room members may place Pokémon';
  END IF;

  SELECT * INTO v_draft
  FROM public.draft_sessions
  WHERE room_id = p_room_id
  FOR UPDATE;

  IF v_draft.id IS NULL THEN
    RAISE EXCEPTION '[DRAFT_NOT_FOUND] Draft session not found';
  END IF;

  -- Idempotent replay check
  IF p_client_request_id IS NOT NULL THEN
    SELECT * INTO v_existing_slot
    FROM public.draft_team_slots
    WHERE draft_session_id = v_draft.id
      AND player_id = v_uid
      AND client_request_id = p_client_request_id;

    IF v_existing_slot.id IS NOT NULL THEN
      RETURN jsonb_build_object('placed_slot', row_to_json(v_existing_slot), 'draft_session', row_to_json(v_draft));
    END IF;
  END IF;

  IF v_draft.status <> 'active' THEN
    RAISE EXCEPTION '[DRAFT_COMPLETED] Draft has already finished';
  END IF;

  IF v_draft.current_player_id <> v_uid THEN
    RAISE EXCEPTION '[NOT_YOUR_TURN] It is currently the other trainer''s turn';
  END IF;

  IF v_draft.current_turn_number <> p_turn_number THEN
    RAISE EXCEPTION '[STALE_TURN] Turn % is no longer active (current turn is %)', p_turn_number, v_draft.current_turn_number;
  END IF;

  IF v_now >= v_draft.current_turn_expires_at THEN
    RAISE EXCEPTION '[TURN_EXPIRED] Turn timer has expired';
  END IF;

  IF p_slot_number IS NULL OR p_slot_number < 1 OR p_slot_number > v_draft.team_size THEN
    RAISE EXCEPTION '[INVALID_SLOT] Choose an empty slot between 1 and %', v_draft.team_size;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.draft_team_slots
    WHERE draft_session_id = v_draft.id
      AND player_id = v_uid
      AND slot_number = p_slot_number
  ) THEN
    RAISE EXCEPTION '[SLOT_OCCUPIED] Team slot % is already occupied', p_slot_number;
  END IF;

  SELECT * INTO v_priv
  FROM public.draft_private_turns
  WHERE draft_session_id = v_draft.id
    AND turn_number = p_turn_number
    AND active_player_id = v_uid
    AND outcome = 'pending'
  FOR UPDATE;

  IF v_priv.id IS NULL THEN
    RAISE EXCEPTION '[TURN_ALREADY_RESOLVED] This turn has already been completed';
  END IF;

  INSERT INTO public.draft_team_slots (
    draft_session_id,
    room_id,
    player_id,
    slot_number,
    pokemon_id,
    turn_number,
    placed_via,
    client_request_id,
    placed_at
  ) VALUES (
    v_draft.id,
    v_draft.room_id,
    v_uid,
    p_slot_number,
    v_priv.pokemon_id,
    p_turn_number,
    'manual',
    p_client_request_id,
    v_now
  )
  RETURNING * INTO v_existing_slot;

  UPDATE public.draft_private_turns
  SET
    outcome = 'placed',
    placed_slot_number = p_slot_number,
    resolved_at = v_now
  WHERE id = v_priv.id;

  UPDATE public.match_random_draws
  SET selection_status = 'placed'
  WHERE id = v_priv.draw_id;

  v_draft := public._advance_draft_turn_locked(v_draft.id);

  RETURN jsonb_build_object(
    'placed_slot', row_to_json(v_existing_slot),
    'draft_session', row_to_json(v_draft)
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 10. Pass Pokémon RPC (Records Passed History, Never Re-Offered)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.pass_draft_pokemon(
  p_room_id UUID,
  p_turn_number INTEGER,
  p_client_request_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_draft public.draft_sessions;
  v_priv public.draft_private_turns;
  v_existing_pass public.draft_passed_pokemon;
  v_used_passes INTEGER := 0;
  v_now TIMESTAMPTZ := clock_timestamp();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;

  IF NOT public.is_active_room_member(p_room_id, v_uid) THEN
    RAISE EXCEPTION '[NOT_ROOM_MEMBER] Only active room members may pass';
  END IF;

  SELECT * INTO v_draft
  FROM public.draft_sessions
  WHERE room_id = p_room_id
  FOR UPDATE;

  IF v_draft.id IS NULL THEN
    RAISE EXCEPTION '[DRAFT_NOT_FOUND] Draft session not found';
  END IF;

  IF p_client_request_id IS NOT NULL THEN
    SELECT * INTO v_existing_pass
    FROM public.draft_passed_pokemon
    WHERE draft_session_id = v_draft.id
      AND player_id = v_uid
      AND client_request_id = p_client_request_id;

    IF v_existing_pass.id IS NOT NULL THEN
      RETURN jsonb_build_object('passed', row_to_json(v_existing_pass), 'draft_session', row_to_json(v_draft));
    END IF;
  END IF;

  IF v_draft.status <> 'active' THEN
    RAISE EXCEPTION '[DRAFT_COMPLETED] Draft has already finished';
  END IF;

  IF v_draft.current_player_id <> v_uid THEN
    RAISE EXCEPTION '[NOT_YOUR_TURN] It is currently the other trainer''s turn';
  END IF;

  IF v_draft.current_turn_number <> p_turn_number THEN
    RAISE EXCEPTION '[STALE_TURN] Turn % is no longer active', p_turn_number;
  END IF;

  IF v_now >= v_draft.current_turn_expires_at THEN
    RAISE EXCEPTION '[TURN_EXPIRED] Turn timer has expired';
  END IF;

  IF NOT v_draft.allow_pass THEN
    RAISE EXCEPTION '[PASS_DISABLED] Passing is disabled for this match';
  END IF;

  v_used_passes := COALESCE((v_draft.passes_used ->> v_uid::text)::INTEGER, 0);
  IF v_used_passes >= v_draft.max_passes_per_player THEN
    RAISE EXCEPTION '[MAX_PASSES_REACHED] You have used all % allowed pass(es)', v_draft.max_passes_per_player;
  END IF;

  SELECT * INTO v_priv
  FROM public.draft_private_turns
  WHERE draft_session_id = v_draft.id
    AND turn_number = p_turn_number
    AND active_player_id = v_uid
    AND outcome = 'pending'
  FOR UPDATE;

  IF v_priv.id IS NULL THEN
    RAISE EXCEPTION '[TURN_ALREADY_RESOLVED] This turn has already been resolved';
  END IF;

  INSERT INTO public.draft_passed_pokemon (
    draft_session_id,
    room_id,
    player_id,
    pokemon_id,
    turn_number,
    passed_via,
    client_request_id,
    passed_at
  ) VALUES (
    v_draft.id,
    v_draft.room_id,
    v_uid,
    v_priv.pokemon_id,
    p_turn_number,
    'manual',
    p_client_request_id,
    v_now
  )
  RETURNING * INTO v_existing_pass;

  UPDATE public.draft_private_turns
  SET outcome = 'passed', resolved_at = v_now
  WHERE id = v_priv.id;

  UPDATE public.match_random_draws
  SET selection_status = 'passed'
  WHERE id = v_priv.draw_id;

  UPDATE public.draft_sessions
  SET
    passes_used = jsonb_set(
      passes_used,
      ARRAY[v_uid::text],
      to_jsonb(v_used_passes + 1),
      TRUE
    ),
    passed_count = passed_count + 1
  WHERE id = v_draft.id;

  v_draft := public._advance_draft_turn_locked(v_draft.id);

  RETURN jsonb_build_object(
    'passed', row_to_json(v_existing_pass),
    'draft_session', row_to_json(v_draft)
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 11. Host Start Battle / Team Comparison Handoff RPC
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.start_draft_battle(p_room_id UUID)
RETURNS public.draft_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.rooms;
  v_draft public.draft_sessions;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;

  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id FOR UPDATE;
  IF v_room.id IS NULL THEN
    RAISE EXCEPTION '[ROOM_NOT_FOUND] Room not found';
  END IF;
  IF v_room.host_id <> v_uid THEN
    RAISE EXCEPTION '[HOST_ONLY] Only the room host may start the battle stage';
  END IF;

  SELECT * INTO v_draft FROM public.draft_sessions WHERE room_id = p_room_id FOR UPDATE;
  IF v_draft.id IS NULL OR v_draft.status <> 'completed' THEN
    RAISE EXCEPTION '[DRAFT_NOT_COMPLETED] Complete the team draft before starting battle';
  END IF;

  UPDATE public.draft_sessions
  SET battle_started = TRUE
  WHERE id = v_draft.id
  RETURNING * INTO v_draft;

  RETURN v_draft;
END;
$$;

-- -----------------------------------------------------------------------------
-- 12. Strict RLS, Grants & Public-Only Realtime Publication
--     CRITICAL: draft_private_turns is NEVER added to supabase_realtime!
-- -----------------------------------------------------------------------------
ALTER TABLE public.draft_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.draft_private_turns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.draft_team_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.draft_passed_pokemon ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON
  public.draft_sessions,
  public.draft_private_turns,
  public.draft_team_slots,
  public.draft_passed_pokemon
TO authenticated;

REVOKE ALL ON FUNCTION
  public.save_room_draft_rules(UUID, INTEGER, BOOLEAN, INTEGER, TEXT),
  public._issue_private_draft_turn_locked(UUID, UUID, INTEGER),
  public._advance_draft_turn_locked(UUID),
  public.initialize_private_draft(UUID, UUID),
  public._resolve_draft_timeout_locked(UUID),
  public.resolve_draft_timeout(UUID),
  public.get_private_draft_state(UUID),
  public.place_draft_pokemon(UUID, INTEGER, INTEGER, UUID),
  public.pass_draft_pokemon(UUID, INTEGER, UUID),
  public.start_draft_battle(UUID)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.save_room_draft_rules(UUID, INTEGER, BOOLEAN, INTEGER, TEXT),
  public.initialize_private_draft(UUID, UUID),
  public.resolve_draft_timeout(UUID),
  public.get_private_draft_state(UUID),
  public.place_draft_pokemon(UUID, INTEGER, INTEGER, UUID),
  public.pass_draft_pokemon(UUID, INTEGER, UUID),
  public.start_draft_battle(UUID)
TO authenticated;

DROP POLICY IF EXISTS "Room members can view draft_sessions" ON public.draft_sessions;
CREATE POLICY "Room members can view draft_sessions"
  ON public.draft_sessions FOR SELECT
  TO authenticated
  USING (public.is_active_room_member(room_id, auth.uid()));

DROP POLICY IF EXISTS "Active turn owner only can view draft_private_turns" ON public.draft_private_turns;
CREATE POLICY "Active turn owner only can view draft_private_turns"
  ON public.draft_private_turns FOR SELECT
  TO authenticated
  USING (
    active_player_id = auth.uid()
    AND public.is_active_room_member(room_id, auth.uid())
  );

DROP POLICY IF EXISTS "Room members can view draft_team_slots" ON public.draft_team_slots;
CREATE POLICY "Room members can view draft_team_slots"
  ON public.draft_team_slots FOR SELECT
  TO authenticated
  USING (public.is_active_room_member(room_id, auth.uid()));

DROP POLICY IF EXISTS "Room members can view draft_passed_pokemon" ON public.draft_passed_pokemon;
CREATE POLICY "Room members can view draft_passed_pokemon"
  ON public.draft_passed_pokemon FOR SELECT
  TO authenticated
  USING (public.is_active_room_member(room_id, auth.uid()));

ALTER TABLE public.draft_sessions REPLICA IDENTITY FULL;
ALTER TABLE public.draft_team_slots REPLICA IDENTITY FULL;
ALTER TABLE public.draft_passed_pokemon REPLICA IDENTITY FULL;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH tbl IN ARRAY ARRAY['draft_sessions', 'draft_team_slots', 'draft_passed_pokemon']
    LOOP
      IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = tbl
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I;', tbl);
      END IF;
    END LOOP;
  END IF;
END;
$$;
