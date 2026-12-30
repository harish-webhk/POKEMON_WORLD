-- =============================================================================
-- Pokémon Draft Arena — Migration 021:
-- PokéAuction Dedicated Battle Mode Selection Phase & 3 Battle Modes
--
-- Changes PokéAuction flow from:
--   Auction -> Battle (automatic)
-- To:
--   Auction -> Both teams finalized -> Battle Mode Selection ('battle_select')
--   -> Selected Battle Mode ('arena' | 'classic' | 'points') -> Results
--
-- Features:
--   1. Adds selected_battle_mode & classic_battle_report on auction_sessions.
--   2. Transitions advance_sealed_auction to phase = 'battle_select' (no auto-battle).
--   3. Adds host-only, idempotent select_auction_battle_mode(room_id, mode) RPC
--      enforcing completed auction + full teams + Realtime synchronization.
--   4. Updates initialize_interactive_battle & battle slot bounds for auction teams.
--   5. Adds complete_auction_classic_battle & syncs Arena battle completion
--      to auction_sessions.phase = 'results' so refreshes never show empty screens.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Schema & Constraint Extensions
-- -----------------------------------------------------------------------------
ALTER TABLE public.auction_sessions
  ADD COLUMN IF NOT EXISTS selected_battle_mode TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS classic_battle_report JSONB DEFAULT NULL;

ALTER TABLE public.auction_sessions
  DROP CONSTRAINT IF EXISTS chk_as_selected_battle_mode;
ALTER TABLE public.auction_sessions
  ADD CONSTRAINT chk_as_selected_battle_mode
  CHECK (selected_battle_mode IS NULL OR selected_battle_mode IN ('arena', 'classic', 'points'));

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
    AND phase IN ('auction', 'incomplete', 'battle_select', 'battle', 'results')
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
      'battle_mode_selected',
      'battle_started',
      'battle_round_resolved',
      'coin_reward_granted',
      'match_completed',
      'match_incomplete'
    )
  );

-- Expand battle_slots.slot_number & battle_turn_actions.target_slot_number up to 30
-- so PokéAuction Arena Battle supports larger configured team limits (3, 5, 7, 10, etc.)
DO $$
DECLARE
  v_con RECORD;
BEGIN
  FOR v_con IN
    SELECT conrelid::regclass AS tbl, conname
    FROM pg_constraint
    WHERE contype = 'c'
      AND conrelid IN ('public.battle_slots'::regclass, 'public.battle_turn_actions'::regclass)
      AND (
        pg_get_constraintdef(oid) LIKE '%slot_number%'
      )
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT IF EXISTS %I;', v_con.tbl, v_con.conname);
  END LOOP;
END;
$$;

ALTER TABLE public.battle_slots
  ADD CONSTRAINT chk_battle_slots_slot_number CHECK (slot_number BETWEEN 1 AND 30);

ALTER TABLE public.battle_turn_actions
  ADD CONSTRAINT chk_battle_turn_actions_target_slot CHECK (target_slot_number BETWEEN 1 AND 30);

-- -----------------------------------------------------------------------------
-- 2. Update advance_sealed_auction:
--    When both players reach required team size, enter 'battle_select' (NOT battle!)
-- -----------------------------------------------------------------------------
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
    RETURN jsonb_build_object(
      'phase', v_session.phase,
      'selected_battle_mode', v_session.selected_battle_mode,
      'already_advanced', TRUE
    );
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

  -- Rule 1: Both teams reached exact configured team limit -> Battle Mode Selection screen!
  IF v_min_owned >= v_req_team THEN
    UPDATE public.auction_sessions
    SET
      phase = 'battle_select',
      selected_battle_mode = NULL
    WHERE id = v_session.id;

    INSERT INTO public.auction_events (room_id, auction_session_id, actor_id, event_type, payload)
    VALUES (p_room_id, v_session.id, v_uid, 'auction_completed',
      jsonb_build_object('required_team_size', v_req_team, 'phase', 'battle_select'));

    RETURN jsonb_build_object('phase', 'battle_select', 'battle_select', TRUE);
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
-- 3. Update initialize_interactive_battle so PokéAuction Arena Battle works cleanly
--    from 'battle_select' / 'battle' and preserves PokéDraft untouched.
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
  v_min_owned INTEGER := 0;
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
    IF v_auction.id IS NULL THEN
      RAISE EXCEPTION '[MATCH_NOT_READY] Auction session not found';
    END IF;

    SELECT COALESCE(MIN(pokemon_count), 0) INTO v_min_owned
    FROM public.player_wallets
    WHERE auction_session_id = v_auction.id;

    IF NOT (
      v_auction.status = 'completed'
      OR (v_auction.phase IN ('battle_select', 'battle', 'results') AND v_min_owned >= COALESCE(v_auction.max_pokemon_per_player, 1))
    ) THEN
      RAISE EXCEPTION '[MATCH_NOT_READY] Both teams must complete their auction before starting battle';
    END IF;

    v_mode := 'auction';

    IF NOT v_team_b_is_cpu THEN
      IF p_opponent_id IS NOT NULL AND p_opponent_id <> v_team_a_player THEN
        v_team_b_player := p_opponent_id;
      ELSE
        SELECT pw.player_id INTO v_team_b_player
        FROM public.player_wallets pw
        WHERE pw.auction_session_id = v_auction.id
          AND pw.is_cpu = FALSE
          AND pw.player_id <> v_team_a_player
        ORDER BY pw.pokemon_count DESC, pw.created_at ASC LIMIT 1;
      END IF;
    END IF;

    SELECT COALESCE(jsonb_agg(jsonb_build_object('slot_number', rn, 'pokemon_id', pokemon_id) ORDER BY rn ASC), '[]'::jsonb), COUNT(*)::INTEGER
    INTO v_snap_a, v_cnt_a
    FROM (
      SELECT o.pokemon_id, ROW_NUMBER() OVER (ORDER BY o.acquired_at ASC, o.id ASC) AS rn
      FROM public.player_pokemon_ownership o
      WHERE o.auction_session_id = v_auction.id AND o.is_cpu = FALSE AND o.owner_id = v_team_a_player
      LIMIT GREATEST(COALESCE(v_auction.max_pokemon_per_player, 6), 6)
    ) a;

    SELECT COALESCE(jsonb_agg(jsonb_build_object('slot_number', rn, 'pokemon_id', pokemon_id) ORDER BY rn ASC), '[]'::jsonb), COUNT(*)::INTEGER
    INTO v_snap_b, v_cnt_b
    FROM (
      SELECT o.pokemon_id, ROW_NUMBER() OVER (ORDER BY o.acquired_at ASC, o.id ASC) AS rn
      FROM public.player_pokemon_ownership o
      WHERE o.auction_session_id = v_auction.id
        AND ((v_team_b_is_cpu AND o.is_cpu = TRUE) OR (NOT v_team_b_is_cpu AND o.is_cpu = FALSE AND o.owner_id = v_team_b_player))
      LIMIT GREATEST(COALESCE(v_auction.max_pokemon_per_player, 6), 6)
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

-- -----------------------------------------------------------------------------
-- 4. Host-Only Idempotent Battle Mode Selector RPC
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.select_auction_battle_mode(
  p_room_id UUID,
  p_battle_mode TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := clock_timestamp();
  v_mode TEXT := LOWER(TRIM(COALESCE(p_battle_mode, '')));
  v_room public.rooms;
  v_session public.auction_sessions;
  v_active_lot public.auction_lots;
  v_min_owned INTEGER := 0;
  v_req_team INTEGER := 3;
  v_host_id UUID;
  v_guest_id UUID;
  v_round public.auction_battle_rounds;
  v_battle public.battle_matches;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;
  IF NOT public.is_active_room_member(p_room_id, v_uid) THEN
    RAISE EXCEPTION '[FORBIDDEN] Only room members can access battle selection';
  END IF;
  IF v_mode NOT IN ('arena', 'classic', 'points') THEN
    RAISE EXCEPTION '[INVALID_BATTLE_MODE] Battle mode must be arena, classic, or points';
  END IF;

  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id FOR UPDATE;
  IF v_room.id IS NULL THEN
    RAISE EXCEPTION '[ROOM_NOT_FOUND] Room not found';
  END IF;

  SELECT * INTO v_session FROM public.auction_sessions WHERE room_id = p_room_id FOR UPDATE;
  IF v_session.id IS NULL THEN
    RAISE EXCEPTION '[SESSION_NOT_FOUND] Auction session not found';
  END IF;

  -- Idempotency guard: prevent duplicate battle initialization on double click or reconnect
  IF v_session.phase IN ('battle', 'results') AND v_session.selected_battle_mode IS NOT NULL THEN
    RETURN jsonb_build_object(
      'phase', v_session.phase,
      'selected_battle_mode', v_session.selected_battle_mode,
      'idempotent', TRUE
    );
  END IF;

  IF v_room.host_id <> v_uid THEN
    RAISE EXCEPTION '[HOST_ONLY] Only the room host can choose the battle mode';
  END IF;

  SELECT * INTO v_active_lot FROM public.auction_lots
  WHERE auction_session_id = v_session.id AND status = 'active' LIMIT 1;
  IF v_active_lot.id IS NOT NULL THEN
    RAISE EXCEPTION '[AUCTION_NOT_COMPLETE] Finish the active auction lot before selecting battle mode';
  END IF;

  v_req_team := COALESCE(v_session.max_pokemon_per_player, 3);
  SELECT COALESCE(MIN(pokemon_count), 0) INTO v_min_owned
  FROM public.player_wallets
  WHERE auction_session_id = v_session.id;

  IF v_min_owned < v_req_team THEN
    RAISE EXCEPTION '[AUCTION_NOT_COMPLETE] Both players must fill their % Pokémon team before battle', v_req_team;
  END IF;

  IF v_session.phase <> 'battle_select' THEN
    RAISE EXCEPTION '[INVALID_PHASE] Battle mode selection is not active (current phase: %)', v_session.phase;
  END IF;

  v_host_id := v_room.host_id;
  IF NOT COALESCE(v_room.is_cpu_match, FALSE) THEN
    SELECT player_id INTO v_guest_id FROM public.room_members
    WHERE room_id = p_room_id AND status = 'active' AND player_id <> v_host_id
    ORDER BY joined_at ASC LIMIT 1;
  END IF;

  UPDATE public.auction_sessions
  SET
    phase = 'battle',
    selected_battle_mode = v_mode
  WHERE id = v_session.id
  RETURNING * INTO v_session;

  INSERT INTO public.auction_events (room_id, auction_session_id, actor_id, event_type, payload)
  VALUES (p_room_id, v_session.id, v_uid, 'battle_mode_selected', jsonb_build_object('battle_mode', v_mode));

  IF v_mode = 'points' THEN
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
    VALUES (p_room_id, v_session.id, v_uid, 'battle_started', jsonb_build_object('battle_mode', 'points', 'round_number', 1));

    RETURN jsonb_build_object(
      'phase', 'battle',
      'selected_battle_mode', 'points',
      'battle_round', row_to_json(v_round)
    );
  ELSIF v_mode = 'arena' THEN
    v_battle := public.initialize_interactive_battle(p_room_id, FALSE, v_guest_id);

    INSERT INTO public.auction_events (room_id, auction_session_id, actor_id, event_type, payload)
    VALUES (p_room_id, v_session.id, v_uid, 'battle_started', jsonb_build_object('battle_mode', 'arena', 'battle_id', v_battle.id));

    RETURN jsonb_build_object(
      'phase', 'battle',
      'selected_battle_mode', 'arena',
      'battle_match', row_to_json(v_battle)
    );
  ELSE
    -- Classic Simulation Battle ('classic')
    UPDATE public.rooms
    SET status = 'in_battle', completed_at = NULL
    WHERE id = p_room_id AND status NOT IN ('closed', 'cancelled', 'expired', 'archived');

    INSERT INTO public.auction_events (room_id, auction_session_id, actor_id, event_type, payload)
    VALUES (p_room_id, v_session.id, v_uid, 'battle_started', jsonb_build_object('battle_mode', 'classic'));

    RETURN jsonb_build_object(
      'phase', 'battle',
      'selected_battle_mode', 'classic'
    );
  END IF;
END;
$$;

-- -----------------------------------------------------------------------------
-- 5. Persist Classic Battle Result Safely (Idempotent & Synced via Realtime)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.complete_auction_classic_battle(
  p_room_id UUID,
  p_report JSONB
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
  v_guest_id UUID;
  v_winner_side TEXT := COALESCE(p_report ->> 'winnerSide', 'A');
  v_score_a INTEGER := COALESCE((p_report ->> 'teamASurviving')::INTEGER, 0);
  v_score_b INTEGER := COALESCE((p_report ->> 'teamBSurviving')::INTEGER, 0);
  v_winner_player_id UUID;
  v_winner_is_cpu BOOLEAN := FALSE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;
  IF NOT public.is_active_room_member(p_room_id, v_uid) THEN
    RAISE EXCEPTION '[FORBIDDEN] Only active room members may finalize battle results';
  END IF;

  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id;
  SELECT * INTO v_session FROM public.auction_sessions WHERE room_id = p_room_id FOR UPDATE;
  IF v_session.id IS NULL THEN
    RAISE EXCEPTION '[SESSION_NOT_FOUND] Auction session not found';
  END IF;
  IF v_session.selected_battle_mode <> 'classic' THEN
    RAISE EXCEPTION '[INVALID_BATTLE_MODE] Session is not in Classic Battle mode';
  END IF;

  IF v_session.phase = 'results' THEN
    RETURN jsonb_build_object('phase', 'results', 'idempotent', TRUE, 'session', row_to_json(v_session));
  END IF;

  IF NOT COALESCE(v_room.is_cpu_match, FALSE) THEN
    SELECT player_id INTO v_guest_id FROM public.room_members
    WHERE room_id = p_room_id AND status = 'active' AND player_id <> v_room.host_id
    ORDER BY joined_at ASC LIMIT 1;
  END IF;

  IF v_winner_side = 'B' THEN
    v_winner_is_cpu := COALESCE(v_room.is_cpu_match, FALSE);
    v_winner_player_id := CASE WHEN v_winner_is_cpu THEN NULL ELSE v_guest_id END;
  ELSE
    v_winner_is_cpu := FALSE;
    v_winner_player_id := v_room.host_id;
  END IF;

  UPDATE public.auction_sessions
  SET
    phase = 'results',
    status = 'completed',
    team_a_score = v_score_a,
    team_b_score = v_score_b,
    winner_player_id = v_winner_player_id,
    winner_is_cpu = v_winner_is_cpu,
    classic_battle_report = p_report,
    ended_at = COALESCE(ended_at, v_now)
  WHERE id = v_session.id
  RETURNING * INTO v_session;

  UPDATE public.rooms
  SET status = 'completed', completed_at = COALESCE(completed_at, v_now)
  WHERE id = p_room_id AND status NOT IN ('closed', 'cancelled', 'expired', 'archived');

  INSERT INTO public.auction_events (room_id, auction_session_id, actor_id, event_type, payload)
  VALUES (
    p_room_id,
    v_session.id,
    v_winner_player_id,
    'match_completed',
    jsonb_build_object('battle_mode', 'classic', 'score_a', v_score_a, 'score_b', v_score_b, 'winner_is_cpu', v_winner_is_cpu)
  );

  RETURN jsonb_build_object('phase', 'results', 'session', row_to_json(v_session));
END;
$$;

-- -----------------------------------------------------------------------------
-- 6. Sync auction_sessions cleanly when Arena Battle completes
-- -----------------------------------------------------------------------------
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

    IF NEW.mode = 'auction' THEN
      UPDATE public.auction_sessions
      SET
        phase = 'results',
        status = 'completed',
        team_a_score = COALESCE(NEW.team_a_remaining, 0),
        team_b_score = COALESCE(NEW.team_b_remaining, 0),
        winner_player_id = CASE
          WHEN NEW.winner_side = 'A' THEN NEW.team_a_player_id
          WHEN NEW.winner_side = 'B' AND NOT COALESCE(NEW.team_b_is_cpu, FALSE) THEN NEW.team_b_player_id
          ELSE NULL
        END,
        winner_is_cpu = (NEW.winner_side = 'B' AND COALESCE(NEW.team_b_is_cpu, FALSE)),
        ended_at = COALESCE(ended_at, clock_timestamp())
      WHERE room_id = NEW.room_id
        AND selected_battle_mode = 'arena'
        AND phase <> 'results';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- -----------------------------------------------------------------------------
-- 7. Grants
-- -----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION
  public.advance_sealed_auction(UUID),
  public.select_auction_battle_mode(UUID, TEXT),
  public.complete_auction_classic_battle(UUID, JSONB),
  public.initialize_interactive_battle(UUID, BOOLEAN, UUID)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.advance_sealed_auction(UUID),
  public.select_auction_battle_mode(UUID, TEXT),
  public.complete_auction_classic_battle(UUID, JSONB),
  public.initialize_interactive_battle(UUID, BOOLEAN, UUID)
TO authenticated;
