-- =============================================================================
-- Pokémon Legends — Migration 057:
-- PokéAuction Option 3: Replace Points Battle with 1:1 PokéDraft Auto Battle
-- Safe, additive migration: preserves legacy 'points' rows/tables intact while
-- enabling 'autobattle' in auction_sessions & auction_battle_mode_sessions.
-- =============================================================================

-- 1. Widen CHECK constraints on auction_sessions & auction_battle_mode_sessions
ALTER TABLE public.auction_sessions
  DROP CONSTRAINT IF EXISTS chk_as_selected_battle_mode;

ALTER TABLE public.auction_sessions
  ADD CONSTRAINT chk_as_selected_battle_mode
  CHECK (
    selected_battle_mode IS NULL
    OR selected_battle_mode IN ('arena', 'classic', 'autobattle', 'points')
  );

DO $$
DECLARE
  v_con_name TEXT;
BEGIN
  FOR v_con_name IN
    SELECT con.conname
    FROM pg_constraint con
    INNER JOIN pg_class rel ON rel.oid = con.conrelid
    INNER JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'auction_battle_mode_sessions'
      AND con.contype = 'c'
      AND pg_get_constraintdef(con.oid) ILIKE '%battle_mode%'
  LOOP
    EXECUTE format(
      'ALTER TABLE public.auction_battle_mode_sessions DROP CONSTRAINT IF EXISTS %I',
      v_con_name
    );
  END LOOP;
END $$;

ALTER TABLE public.auction_battle_mode_sessions
  ADD CONSTRAINT chk_abms_battle_mode
  CHECK (battle_mode IN ('arena', 'classic', 'autobattle', 'points'));

-- 2. Update select_auction_battle_mode to support 'autobattle' alongside 'arena' & 'classic'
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
  v_mode_row public.auction_battle_mode_sessions;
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
  IF v_mode NOT IN ('arena', 'classic', 'autobattle', 'points') THEN
    RAISE EXCEPTION '[INVALID_BATTLE_MODE] Battle mode must be arena, classic, or autobattle';
  END IF;

  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id FOR UPDATE;
  IF v_room.id IS NULL THEN
    RAISE EXCEPTION '[ROOM_NOT_FOUND] Room not found';
  END IF;

  SELECT * INTO v_session FROM public.auction_sessions WHERE room_id = p_room_id FOR UPDATE;
  IF v_session.id IS NULL THEN
    RAISE EXCEPTION '[SESSION_NOT_FOUND] Auction session not found';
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

  IF v_session.phase NOT IN ('battle_select', 'battle', 'results') THEN
    RAISE EXCEPTION '[INVALID_PHASE] Battle mode selection is not active (current phase: %)', v_session.phase;
  END IF;

  -- Check ONLY this specific mode's independent session row
  SELECT * INTO v_mode_row
  FROM public.auction_battle_mode_sessions
  WHERE auction_session_id = v_session.id AND battle_mode = v_mode
  FOR UPDATE;

  IF v_mode_row.id IS NOT NULL THEN
    UPDATE public.auction_sessions
    SET
      selected_battle_mode = v_mode,
      phase = v_mode_row.phase,
      status = CASE WHEN v_mode_row.status = 'completed' THEN 'completed' ELSE 'active' END
    WHERE id = v_session.id;

    RETURN jsonb_build_object(
      'phase', v_mode_row.phase,
      'selected_battle_mode', v_mode,
      'mode_session', row_to_json(v_mode_row),
      'idempotent', TRUE
    );
  END IF;

  v_host_id := v_room.host_id;
  IF NOT COALESCE(v_room.is_cpu_match, FALSE) THEN
    SELECT player_id INTO v_guest_id FROM public.room_members
    WHERE room_id = p_room_id AND status = 'active' AND player_id <> v_host_id
    ORDER BY joined_at ASC LIMIT 1;
  END IF;

  INSERT INTO public.auction_battle_mode_sessions (
    room_id, auction_session_id, battle_mode, status, phase, started_at, updated_at
  ) VALUES (
    p_room_id, v_session.id, v_mode, 'active', 'battle', v_now, v_now
  )
  RETURNING * INTO v_mode_row;

  UPDATE public.auction_sessions
  SET
    phase = 'battle',
    status = 'active',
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
      'mode_session', row_to_json(v_mode_row),
      'battle_round', row_to_json(v_round)
    );
  ELSIF v_mode = 'arena' THEN
    v_battle := public.initialize_interactive_battle(p_room_id, FALSE, v_guest_id);

    UPDATE public.auction_battle_mode_sessions
    SET
      battle_match_id = v_battle.id,
      status = CASE WHEN v_battle.phase = 'completed' OR v_battle.status = 'completed' THEN 'completed' ELSE 'active' END,
      phase = CASE WHEN v_battle.phase = 'completed' OR v_battle.status = 'completed' THEN 'results' ELSE 'battle' END,
      updated_at = clock_timestamp()
    WHERE id = v_mode_row.id
    RETURNING * INTO v_mode_row;

    INSERT INTO public.auction_events (room_id, auction_session_id, actor_id, event_type, payload)
    VALUES (p_room_id, v_session.id, v_uid, 'battle_started', jsonb_build_object('battle_mode', 'arena', 'battle_id', v_battle.id));

    RETURN jsonb_build_object(
      'phase', v_mode_row.phase,
      'selected_battle_mode', 'arena',
      'mode_session', row_to_json(v_mode_row),
      'battle_match', row_to_json(v_battle)
    );
  ELSIF v_mode = 'autobattle' THEN
    UPDATE public.rooms
    SET status = 'in_battle', completed_at = NULL
    WHERE id = p_room_id AND status NOT IN ('closed', 'cancelled', 'expired', 'archived');

    INSERT INTO public.auction_events (room_id, auction_session_id, actor_id, event_type, payload)
    VALUES (p_room_id, v_session.id, v_uid, 'battle_started', jsonb_build_object('battle_mode', 'autobattle'));

    RETURN jsonb_build_object(
      'phase', 'battle',
      'selected_battle_mode', 'autobattle',
      'mode_session', row_to_json(v_mode_row)
    );
  ELSE
    UPDATE public.rooms
    SET status = 'in_battle', completed_at = NULL
    WHERE id = p_room_id AND status NOT IN ('closed', 'cancelled', 'expired', 'archived');

    INSERT INTO public.auction_events (room_id, auction_session_id, actor_id, event_type, payload)
    VALUES (p_room_id, v_session.id, v_uid, 'battle_started', jsonb_build_object('battle_mode', 'classic'));

    RETURN jsonb_build_object(
      'phase', 'battle',
      'selected_battle_mode', 'classic',
      'mode_session', row_to_json(v_mode_row)
    );
  END IF;
END;
$$;

-- 3. Mode-isolated, idempotent Auto Battle Completion RPC
CREATE OR REPLACE FUNCTION public.complete_auction_auto_battle(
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
  v_auto_row public.auction_battle_mode_sessions;
  v_guest_id UUID;
  v_score_a INTEGER := COALESCE((p_report ->> 'teamAScore')::INTEGER, (p_report ->> 'p1Wins')::INTEGER, 0);
  v_score_b INTEGER := COALESCE((p_report ->> 'teamBScore')::INTEGER, (p_report ->> 'p2Wins')::INTEGER, 0);
  v_winner_side TEXT := CASE
    WHEN UPPER(TRIM(COALESCE(p_report ->> 'winnerSide', ''))) = 'A' THEN 'A'
    WHEN UPPER(TRIM(COALESCE(p_report ->> 'winnerSide', ''))) = 'B' THEN 'B'
    WHEN LOWER(TRIM(COALESCE(p_report ->> 'winnerSide', ''))) IN ('tie', 'draw') THEN 'tie'
    WHEN v_score_a > v_score_b THEN 'A'
    WHEN v_score_b > v_score_a THEN 'B'
    ELSE 'tie'
  END;
  v_winner_player_id UUID;
  v_winner_is_cpu BOOLEAN := FALSE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[UNAUTHENTICATED] Authentication required';
  END IF;
  IF NOT public.is_active_room_member(p_room_id, v_uid) THEN
    RAISE EXCEPTION '[FORBIDDEN] Only active room members may finalize auto battle results';
  END IF;

  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id;
  SELECT * INTO v_session FROM public.auction_sessions WHERE room_id = p_room_id FOR UPDATE;
  IF v_session.id IS NULL THEN
    RAISE EXCEPTION '[SESSION_NOT_FOUND] Auction session not found';
  END IF;

  SELECT * INTO v_auto_row
  FROM public.auction_battle_mode_sessions
  WHERE auction_session_id = v_session.id AND battle_mode = 'autobattle'
  FOR UPDATE;

  IF v_auto_row.id IS NOT NULL AND v_auto_row.status = 'completed' THEN
    RETURN jsonb_build_object(
      'phase', 'results',
      'idempotent', TRUE,
      'mode_session', row_to_json(v_auto_row),
      'session', row_to_json(v_session)
    );
  END IF;

  IF NOT COALESCE(v_room.is_cpu_match, FALSE) THEN
    SELECT player_id INTO v_guest_id FROM public.room_members
    WHERE room_id = p_room_id AND status = 'active' AND player_id <> v_room.host_id
    ORDER BY joined_at ASC LIMIT 1;
  END IF;

  IF v_winner_side = 'B' THEN
    v_winner_is_cpu := COALESCE(v_room.is_cpu_match, FALSE);
    v_winner_player_id := CASE WHEN v_winner_is_cpu THEN NULL ELSE v_guest_id END;
  ELSIF v_winner_side = 'tie' THEN
    v_winner_is_cpu := FALSE;
    v_winner_player_id := NULL;
  ELSE
    v_winner_is_cpu := FALSE;
    v_winner_player_id := v_room.host_id;
  END IF;

  INSERT INTO public.auction_battle_mode_sessions (
    room_id, auction_session_id, battle_mode, status, phase,
    team_a_score, team_b_score, winner_side, winner_player_id, winner_is_cpu,
    result_report, started_at, completed_at, updated_at
  ) VALUES (
    p_room_id, v_session.id, 'autobattle', 'completed', 'results',
    v_score_a, v_score_b, v_winner_side, v_winner_player_id, v_winner_is_cpu,
    p_report, v_now, v_now, v_now
  )
  ON CONFLICT (auction_session_id, battle_mode) DO UPDATE SET
    status = 'completed',
    phase = 'results',
    team_a_score = EXCLUDED.team_a_score,
    team_b_score = EXCLUDED.team_b_score,
    winner_side = EXCLUDED.winner_side,
    winner_player_id = EXCLUDED.winner_player_id,
    winner_is_cpu = EXCLUDED.winner_is_cpu,
    result_report = EXCLUDED.result_report,
    completed_at = COALESCE(auction_battle_mode_sessions.completed_at, v_now),
    updated_at = v_now
  RETURNING * INTO v_auto_row;

  UPDATE public.auction_sessions
  SET
    phase = CASE WHEN selected_battle_mode = 'autobattle' THEN 'results' ELSE phase END,
    status = CASE WHEN selected_battle_mode = 'autobattle' THEN 'completed' ELSE status END,
    team_a_score = CASE WHEN selected_battle_mode = 'autobattle' THEN v_score_a ELSE team_a_score END,
    team_b_score = CASE WHEN selected_battle_mode = 'autobattle' THEN v_score_b ELSE team_b_score END,
    winner_player_id = CASE WHEN selected_battle_mode = 'autobattle' THEN v_winner_player_id ELSE winner_player_id END,
    winner_is_cpu = CASE WHEN selected_battle_mode = 'autobattle' THEN v_winner_is_cpu ELSE winner_is_cpu END,
    ended_at = COALESCE(ended_at, v_now)
  WHERE id = v_session.id
  RETURNING * INTO v_session;

  INSERT INTO public.auction_events (room_id, auction_session_id, actor_id, event_type, payload)
  VALUES (
    p_room_id,
    v_session.id,
    v_winner_player_id,
    'match_completed',
    jsonb_build_object(
      'battle_mode', 'autobattle',
      'score_a', v_score_a,
      'score_b', v_score_b,
      'winner_is_cpu', v_winner_is_cpu
    )
  );

  RETURN jsonb_build_object(
    'phase', 'results',
    'idempotent', FALSE,
    'mode_session', row_to_json(v_auto_row),
    'session', row_to_json(v_session)
  );
END;
$$;

REVOKE ALL ON FUNCTION
  public.select_auction_battle_mode(UUID, TEXT),
  public.complete_auction_auto_battle(UUID, JSONB)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.select_auction_battle_mode(UUID, TEXT),
  public.complete_auction_auto_battle(UUID, JSONB)
TO authenticated;
