-- =============================================================================
-- Pokémon Draft Arena — Migration 030:
-- Isolate PokéAuction Battle Mode Sessions & Results (Arena / Classic / Points)
-- Sequential incremental migration preserving all prior migrations & data.
-- =============================================================================

-- 1. Independent per-mode battle session table (1 row per auction_session + mode)
CREATE TABLE IF NOT EXISTS public.auction_battle_mode_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  auction_session_id UUID NOT NULL REFERENCES public.auction_sessions(id) ON DELETE CASCADE,
  battle_mode TEXT NOT NULL CHECK (battle_mode IN ('arena', 'classic', 'points')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed')),
  phase TEXT NOT NULL DEFAULT 'battle' CHECK (phase IN ('battle', 'results')),
  battle_match_id UUID NULL REFERENCES public.battle_matches(id) ON DELETE SET NULL,
  team_a_score INTEGER NOT NULL DEFAULT 0,
  team_b_score INTEGER NOT NULL DEFAULT 0,
  winner_side TEXT NULL CHECK (winner_side IN ('A', 'B', 'tie')),
  winner_player_id UUID NULL REFERENCES public.player_profiles(id),
  winner_is_cpu BOOLEAN NOT NULL DEFAULT FALSE,
  result_report JSONB NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (auction_session_id, battle_mode)
);

CREATE INDEX IF NOT EXISTS idx_auction_battle_mode_sessions_room
  ON public.auction_battle_mode_sessions(room_id, auction_session_id, battle_mode);

ALTER TABLE public.auction_battle_mode_sessions ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.auction_battle_mode_sessions TO authenticated;

DROP POLICY IF EXISTS "auction_battle_mode_sessions_member_select" ON public.auction_battle_mode_sessions;
CREATE POLICY "auction_battle_mode_sessions_member_select"
  ON public.auction_battle_mode_sessions
  FOR SELECT
  TO authenticated
  USING (public.is_active_room_member(room_id, auth.uid()));

ALTER TABLE public.auction_battle_mode_sessions REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'auction_battle_mode_sessions'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.auction_battle_mode_sessions;
    END IF;
  END IF;
END $$;

-- 2. Non-destructive backfill for existing rooms (Arena / Classic / Points)
INSERT INTO public.auction_battle_mode_sessions (
  room_id, auction_session_id, battle_mode, status, phase, battle_match_id,
  team_a_score, team_b_score, winner_side, winner_player_id, winner_is_cpu,
  started_at, completed_at, updated_at
)
SELECT
  s.room_id,
  s.id,
  'arena',
  CASE WHEN bm.phase = 'completed' OR bm.status = 'completed' THEN 'completed' ELSE 'active' END,
  CASE WHEN bm.phase = 'completed' OR bm.status = 'completed' THEN 'results' ELSE 'battle' END,
  bm.id,
  COALESCE(bm.team_a_remaining, 0),
  COALESCE(bm.team_b_remaining, 0),
  CASE
    WHEN UPPER(TRIM(COALESCE(bm.winner_side, ''))) = 'A' THEN 'A'
    WHEN UPPER(TRIM(COALESCE(bm.winner_side, ''))) = 'B' THEN 'B'
    WHEN LOWER(TRIM(COALESCE(bm.winner_side, ''))) IN ('tie', 'draw') THEN 'tie'
    ELSE NULL
  END,
  bm.winner_player_id,
  COALESCE(bm.winner_side = 'B' AND bm.team_b_is_cpu, FALSE),
  COALESCE(bm.started_at, bm.created_at, NOW()),
  bm.completed_at,
  NOW()
FROM public.auction_sessions s
INNER JOIN public.battle_matches bm
  ON bm.room_id = s.room_id
 AND bm.mode = 'auction'
 AND bm.status <> 'archived'
ON CONFLICT (auction_session_id, battle_mode) DO NOTHING;

INSERT INTO public.auction_battle_mode_sessions (
  room_id, auction_session_id, battle_mode, status, phase,
  team_a_score, team_b_score, winner_side, winner_player_id, winner_is_cpu,
  result_report, started_at, completed_at, updated_at
)
SELECT
  s.room_id,
  s.id,
  s.selected_battle_mode,
  CASE WHEN s.phase = 'results' OR s.status = 'completed' THEN 'completed' ELSE 'active' END,
  CASE WHEN s.phase = 'results' OR s.status = 'completed' THEN 'results' ELSE 'battle' END,
  COALESCE(s.team_a_score, 0),
  COALESCE(s.team_b_score, 0),
  CASE
    WHEN s.phase = 'results' THEN
      CASE
        WHEN COALESCE(s.winner_is_cpu, FALSE) THEN 'B'
        WHEN s.winner_player_id IS NOT NULL THEN
          CASE WHEN s.winner_player_id = r.host_id THEN 'A' ELSE 'B' END
        WHEN COALESCE(s.team_a_score, 0) > COALESCE(s.team_b_score, 0) THEN 'A'
        WHEN COALESCE(s.team_b_score, 0) > COALESCE(s.team_a_score, 0) THEN 'B'
        ELSE 'tie'
      END
    ELSE NULL
  END,
  s.winner_player_id,
  COALESCE(s.winner_is_cpu, FALSE),
  CASE WHEN s.selected_battle_mode = 'classic' THEN s.classic_battle_report ELSE NULL END,
  COALESCE(s.started_at, NOW()),
  s.ended_at,
  NOW()
FROM public.auction_sessions s
INNER JOIN public.rooms r ON r.id = s.room_id
WHERE s.selected_battle_mode IN ('arena', 'classic', 'points')
  AND s.phase IN ('battle', 'results')
ON CONFLICT (auction_session_id, battle_mode) DO NOTHING;

-- 3. Mode-isolated Battle Mode Selector RPC (allows playing all 3 modes cleanly)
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

-- 4. Keep Arena completion trigger strictly isolated to Arena mode row
CREATE OR REPLACE FUNCTION public._sync_room_on_battle_phase()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session public.auction_sessions;
  v_winner_id UUID;
  v_winner_cpu BOOLEAN;
BEGIN
  IF NEW.phase = 'completed' AND (OLD.phase IS DISTINCT FROM 'completed') THEN
    UPDATE public.rooms
    SET
      status = 'completed',
      completed_at = COALESCE(completed_at, clock_timestamp())
    WHERE id = NEW.room_id
      AND status NOT IN ('closed', 'cancelled', 'expired', 'archived');

    IF NEW.mode = 'auction' THEN
      v_winner_cpu := COALESCE(NEW.winner_side = 'B' AND NEW.team_b_is_cpu, FALSE);
      v_winner_id := CASE
        WHEN NEW.winner_side = 'A' THEN NEW.team_a_player_id
        WHEN NEW.winner_side = 'B' AND NOT COALESCE(NEW.team_b_is_cpu, FALSE) THEN NEW.team_b_player_id
        ELSE NULL
      END;

      SELECT * INTO v_session FROM public.auction_sessions WHERE room_id = NEW.room_id;
      IF v_session.id IS NOT NULL THEN
        INSERT INTO public.auction_battle_mode_sessions (
          room_id, auction_session_id, battle_mode, status, phase, battle_match_id,
          team_a_score, team_b_score, winner_side, winner_player_id, winner_is_cpu,
          completed_at, updated_at
        ) VALUES (
          NEW.room_id, v_session.id, 'arena', 'completed', 'results', NEW.id,
          COALESCE(NEW.team_a_remaining, 0), COALESCE(NEW.team_b_remaining, 0),
          NEW.winner_side, v_winner_id, v_winner_cpu,
          clock_timestamp(), clock_timestamp()
        )
        ON CONFLICT (auction_session_id, battle_mode) DO UPDATE SET
          status = 'completed',
          phase = 'results',
          battle_match_id = EXCLUDED.battle_match_id,
          team_a_score = EXCLUDED.team_a_score,
          team_b_score = EXCLUDED.team_b_score,
          winner_side = EXCLUDED.winner_side,
          winner_player_id = EXCLUDED.winner_player_id,
          winner_is_cpu = EXCLUDED.winner_is_cpu,
          completed_at = COALESCE(auction_battle_mode_sessions.completed_at, clock_timestamp()),
          updated_at = clock_timestamp();
      END IF;

      UPDATE public.auction_sessions
      SET
        phase = 'results',
        status = 'completed',
        team_a_score = COALESCE(NEW.team_a_remaining, 0),
        team_b_score = COALESCE(NEW.team_b_remaining, 0),
        winner_player_id = v_winner_id,
        winner_is_cpu = v_winner_cpu,
        ended_at = COALESCE(ended_at, clock_timestamp())
      WHERE room_id = NEW.room_id
        AND selected_battle_mode = 'arena'
        AND phase <> 'results';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- 5. Mode-isolated Classic Battle Completion RPC (CPU / Standalone report)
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
  v_classic_row public.auction_battle_mode_sessions;
  v_guest_id UUID;
  v_winner_side TEXT := CASE
    WHEN UPPER(TRIM(COALESCE(p_report ->> 'winnerSide', 'A'))) = 'B' THEN 'B'
    WHEN LOWER(TRIM(COALESCE(p_report ->> 'winnerSide', 'A'))) IN ('tie', 'draw') THEN 'tie'
    ELSE 'A'
  END;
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

  SELECT * INTO v_classic_row
  FROM public.auction_battle_mode_sessions
  WHERE auction_session_id = v_session.id AND battle_mode = 'classic'
  FOR UPDATE;

  IF v_classic_row.id IS NOT NULL AND v_classic_row.status = 'completed' THEN
    RETURN jsonb_build_object(
      'phase', 'results',
      'idempotent', TRUE,
      'mode_session', row_to_json(v_classic_row),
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
    p_room_id, v_session.id, 'classic', 'completed', 'results',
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
  RETURNING * INTO v_classic_row;

  UPDATE public.auction_sessions
  SET
    classic_battle_report = p_report,
    phase = CASE WHEN selected_battle_mode = 'classic' THEN 'results' ELSE phase END,
    status = CASE WHEN selected_battle_mode = 'classic' THEN 'completed' ELSE status END,
    team_a_score = CASE WHEN selected_battle_mode = 'classic' THEN v_score_a ELSE team_a_score END,
    team_b_score = CASE WHEN selected_battle_mode = 'classic' THEN v_score_b ELSE team_b_score END,
    winner_player_id = CASE WHEN selected_battle_mode = 'classic' THEN v_winner_player_id ELSE winner_player_id END,
    winner_is_cpu = CASE WHEN selected_battle_mode = 'classic' THEN v_winner_is_cpu ELSE winner_is_cpu END,
    ended_at = COALESCE(ended_at, v_now)
  WHERE id = v_session.id
  RETURNING * INTO v_session;

  INSERT INTO public.auction_events (room_id, auction_session_id, actor_id, event_type, payload)
  VALUES (
    p_room_id,
    v_session.id,
    v_winner_player_id,
    'match_completed',
    jsonb_build_object('battle_mode', 'classic', 'score_a', v_score_a, 'score_b', v_score_b, 'winner_is_cpu', v_winner_is_cpu)
  );

  RETURN jsonb_build_object(
    'phase', 'results',
    'mode_session', row_to_json(v_classic_row),
    'session', row_to_json(v_session)
  );
END;
$$;

-- 6. Mode-isolated PvP Classic Stat Competition Round 9 Completion
CREATE OR REPLACE FUNCTION public.advance_auction_stat_round(
  p_room_id UUID,
  p_from_round INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.rooms;
  v_session public.auction_sessions;
  v_round public.auction_stat_rounds;
  v_score_a INTEGER := 0;
  v_score_b INTEGER := 0;
  v_draws INTEGER := 0;
  v_guest_id UUID;
  v_winner_id UUID := NULL;
  v_winner_side TEXT := 'tie';
  v_report JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Authentication required.';
  END IF;
  IF NOT public.is_active_room_member(p_room_id, v_uid) THEN
    RAISE EXCEPTION '[FORBIDDEN] Room membership required.';
  END IF;

  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id;
  SELECT * INTO v_session FROM public.auction_sessions WHERE room_id = p_room_id FOR UPDATE;
  SELECT * INTO v_round
  FROM public.auction_stat_rounds
  WHERE session_id = v_session.id AND round_number = p_from_round
  FOR UPDATE;

  IF v_round.status = 'completed' THEN
    RETURN public.get_auction_stat_competition_state(p_room_id);
  END IF;

  IF v_round.status <> 'revealed' THEN
    RAISE EXCEPTION '[NOT_REVEALED] Both selections must reveal before advancing.';
  END IF;

  UPDATE public.auction_stat_rounds
  SET status = 'completed', updated_at = NOW()
  WHERE id = v_round.id;

  IF p_from_round < 9 THEN
    UPDATE public.auction_stat_rounds
    SET status = 'selecting', updated_at = NOW()
    WHERE session_id = v_session.id AND round_number = p_from_round + 1 AND status = 'pending';
  ELSE
    SELECT
      COUNT(*) FILTER (WHERE winner_side = 'A')::INTEGER,
      COUNT(*) FILTER (WHERE winner_side = 'B')::INTEGER,
      COUNT(*) FILTER (WHERE winner_side = 'tie')::INTEGER
    INTO v_score_a, v_score_b, v_draws
    FROM public.auction_stat_rounds
    WHERE session_id = v_session.id;

    SELECT player_id INTO v_guest_id
    FROM public.room_members
    WHERE room_id = p_room_id AND status = 'active' AND player_id <> v_room.host_id
    ORDER BY joined_at ASC LIMIT 1;

    IF v_score_a > v_score_b THEN
      v_winner_side := 'A';
      v_winner_id := v_room.host_id;
    ELSIF v_score_b > v_score_a THEN
      v_winner_side := 'B';
      v_winner_id := v_guest_id;
    END IF;

    v_report := jsonb_build_object(
      'mode', 'stat_competition',
      'winnerSide', v_winner_side,
      'scoreA', v_score_a,
      'scoreB', v_score_b,
      'draws', v_draws,
      'totalRounds', 9,
      'rounds', (
        SELECT jsonb_agg(to_jsonb(r) ORDER BY r.round_number ASC)
        FROM public.auction_stat_rounds r
        WHERE r.session_id = v_session.id
      )
    );

    INSERT INTO public.auction_battle_mode_sessions (
      room_id, auction_session_id, battle_mode, status, phase,
      team_a_score, team_b_score, winner_side, winner_player_id, winner_is_cpu,
      result_report, completed_at, updated_at
    ) VALUES (
      p_room_id, v_session.id, 'classic', 'completed', 'results',
      v_score_a, v_score_b, v_winner_side, v_winner_id, FALSE,
      v_report, NOW(), NOW()
    )
    ON CONFLICT (auction_session_id, battle_mode) DO UPDATE SET
      status = 'completed',
      phase = 'results',
      team_a_score = EXCLUDED.team_a_score,
      team_b_score = EXCLUDED.team_b_score,
      winner_side = EXCLUDED.winner_side,
      winner_player_id = EXCLUDED.winner_player_id,
      winner_is_cpu = FALSE,
      result_report = EXCLUDED.result_report,
      completed_at = COALESCE(auction_battle_mode_sessions.completed_at, NOW()),
      updated_at = NOW();

    UPDATE public.auction_sessions
    SET
      classic_battle_report = v_report,
      phase = CASE WHEN selected_battle_mode = 'classic' THEN 'results' ELSE phase END,
      status = CASE WHEN selected_battle_mode = 'classic' THEN 'completed' ELSE status END,
      team_a_score = CASE WHEN selected_battle_mode = 'classic' THEN v_score_a ELSE team_a_score END,
      team_b_score = CASE WHEN selected_battle_mode = 'classic' THEN v_score_b ELSE team_b_score END,
      winner_player_id = CASE WHEN selected_battle_mode = 'classic' THEN v_winner_id ELSE winner_player_id END,
      winner_is_cpu = CASE WHEN selected_battle_mode = 'classic' THEN FALSE ELSE winner_is_cpu END,
      ended_at = COALESCE(ended_at, NOW())
    WHERE id = v_session.id;
  END IF;

  RETURN public.get_auction_stat_competition_state(p_room_id);
END;
$$;

-- 7. Mode-isolated Points Battle round settlement (never inherits Arena/Classic scores)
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
  v_prev_a_fighter_id UUID;
  v_prev_b_fighter_id UUID;
  v_fa public.player_pokemon_ownership;
  v_sa public.player_pokemon_ownership;
  v_fb public.player_pokemon_ownership;
  v_sb public.player_pokemon_ownership;
  v_pa public.pokemon;
  v_pb public.pokemon;
  v_sa_poke public.pokemon;
  v_sb_poke public.pokemon;
  v_calc_a JSONB;
  v_calc_b JSONB;
  v_pow_a NUMERIC := 0;
  v_pow_b NUMERIC := 0;
  v_winner TEXT := 'tie';
  v_prev_score_a INTEGER := 0;
  v_prev_score_b INTEGER := 0;
  v_score_a INTEGER;
  v_score_b INTEGER;
  v_reward INTEGER := 0;
  v_win_wallet public.player_wallets;
  v_new_bal INTEGER;
  v_next_round public.auction_battle_rounds;
  v_match_done BOOLEAN := FALSE;
  v_match_winner_id UUID;
  v_match_winner_cpu BOOLEAN := FALSE;
  v_match_winner_side TEXT := 'tie';
  v_battle_category TEXT;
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

  IF v_round.round_number > 1 THEN
    SELECT side_a_fighter_ownership_id, side_b_fighter_ownership_id
    INTO v_prev_a_fighter_id, v_prev_b_fighter_id
    FROM public.auction_battle_rounds
    WHERE auction_session_id = v_session.id
      AND round_number = v_round.round_number - 1
    LIMIT 1;
  END IF;

  IF v_round.side_a_fighter_ownership_id IS NULL THEN
    SELECT id INTO v_round.side_a_fighter_ownership_id
    FROM public.player_pokemon_ownership
    WHERE auction_session_id = v_session.id AND owner_id = v_round.side_a_player_id AND is_cpu = FALSE
      AND (
        v_round.round_number <= 1
        OR (
          last_fighter_round IS DISTINCT FROM (v_round.round_number - 1)
          AND (v_prev_a_fighter_id IS NULL OR id <> v_prev_a_fighter_id)
        )
      )
    ORDER BY acquired_at ASC LIMIT 1;

    IF v_round.side_a_fighter_ownership_id IS NULL THEN
      SELECT id INTO v_round.side_a_fighter_ownership_id
      FROM public.player_pokemon_ownership
      WHERE auction_session_id = v_session.id AND owner_id = v_round.side_a_player_id AND is_cpu = FALSE
      ORDER BY acquired_at ASC LIMIT 1;
    END IF;
  END IF;

  IF v_round.side_b_fighter_ownership_id IS NULL THEN
    IF v_round.side_b_is_cpu THEN
      SELECT id INTO v_round.side_b_fighter_ownership_id
      FROM public.player_pokemon_ownership
      WHERE auction_session_id = v_session.id AND is_cpu = TRUE
        AND (
          v_round.round_number <= 1
          OR (
            last_fighter_round IS DISTINCT FROM (v_round.round_number - 1)
            AND (v_prev_b_fighter_id IS NULL OR id <> v_prev_b_fighter_id)
          )
        )
      ORDER BY acquired_at ASC LIMIT 1;

      IF v_round.side_b_fighter_ownership_id IS NULL THEN
        SELECT id INTO v_round.side_b_fighter_ownership_id
        FROM public.player_pokemon_ownership
        WHERE auction_session_id = v_session.id AND is_cpu = TRUE
        ORDER BY acquired_at ASC LIMIT 1;
      END IF;
    ELSE
      SELECT id INTO v_round.side_b_fighter_ownership_id
      FROM public.player_pokemon_ownership
      WHERE auction_session_id = v_session.id AND owner_id = v_round.side_b_player_id AND is_cpu = FALSE
        AND (
          v_round.round_number <= 1
          OR (
            last_fighter_round IS DISTINCT FROM (v_round.round_number - 1)
            AND (v_prev_b_fighter_id IS NULL OR id <> v_prev_b_fighter_id)
          )
        )
      ORDER BY acquired_at ASC LIMIT 1;

      IF v_round.side_b_fighter_ownership_id IS NULL THEN
        SELECT id INTO v_round.side_b_fighter_ownership_id
        FROM public.player_pokemon_ownership
        WHERE auction_session_id = v_session.id AND owner_id = v_round.side_b_player_id AND is_cpu = FALSE
        ORDER BY acquired_at ASC LIMIT 1;
      END IF;
    END IF;
  END IF;

  SELECT * INTO v_fa FROM public.player_pokemon_ownership WHERE id = v_round.side_a_fighter_ownership_id;
  SELECT * INTO v_sa FROM public.player_pokemon_ownership WHERE id = v_round.side_a_support_ownership_id;
  SELECT * INTO v_fb FROM public.player_pokemon_ownership WHERE id = v_round.side_b_fighter_ownership_id;
  SELECT * INTO v_sb FROM public.player_pokemon_ownership WHERE id = v_round.side_b_support_ownership_id;

  SELECT * INTO v_pa FROM public.pokemon WHERE id = v_fa.pokemon_id;
  SELECT * INTO v_pb FROM public.pokemon WHERE id = v_fb.pokemon_id;
  IF v_sa.id IS NOT NULL THEN
    SELECT * INTO v_sa_poke FROM public.pokemon WHERE id = v_sa.pokemon_id;
  END IF;
  IF v_sb.id IS NOT NULL THEN
    SELECT * INTO v_sb_poke FROM public.pokemon WHERE id = v_sb.pokemon_id;
  END IF;

  v_calc_a := public._calc_auction_fighter_power(v_fa.pokemon_id, v_pb.primary_type, v_pb.secondary_type, v_sa.pokemon_id);
  v_calc_b := public._calc_auction_fighter_power(v_fb.pokemon_id, v_pa.primary_type, v_pa.secondary_type, v_sb.pokemon_id);

  v_pow_a := COALESCE((v_calc_a ->> 'final_score')::NUMERIC, (v_calc_a ->> 'power')::NUMERIC, 0);
  v_pow_b := COALESCE((v_calc_b ->> 'final_score')::NUMERIC, (v_calc_b ->> 'power')::NUMERIC, 0);

  IF v_pow_a > v_pow_b THEN
    v_winner := 'A';
  ELSIF v_pow_b > v_pow_a THEN
    v_winner := 'B';
  ELSE
    IF v_fa.id IS NOT NULL AND v_fb.id IS NOT NULL THEN
      v_winner := CASE WHEN v_round.round_number % 2 = 1 THEN 'A' ELSE 'B' END;
    ELSE
      v_winner := 'tie';
    END IF;
  END IF;

  -- Sum ONLY Points Battle's own resolved rounds (never accumulate onto Arena/Classic scores!)
  SELECT
    COUNT(*) FILTER (WHERE winner_side = 'A')::INTEGER,
    COUNT(*) FILTER (WHERE winner_side = 'B')::INTEGER
  INTO v_prev_score_a, v_prev_score_b
  FROM public.auction_battle_rounds
  WHERE auction_session_id = v_session.id
    AND status = 'resolved'
    AND id <> v_round.id;

  v_score_a := COALESCE(v_prev_score_a, 0) + CASE WHEN v_winner = 'A' THEN 1 ELSE 0 END;
  v_score_b := COALESCE(v_prev_score_b, 0) + CASE WHEN v_winner = 'B' THEN 1 ELSE 0 END;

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

  IF v_round.side_a_fighter_ownership_id IS NOT NULL THEN
    UPDATE public.player_pokemon_ownership
    SET last_fighter_round = v_round.round_number
    WHERE id = v_round.side_a_fighter_ownership_id;
  END IF;
  IF v_round.side_b_fighter_ownership_id IS NOT NULL THEN
    UPDATE public.player_pokemon_ownership
    SET last_fighter_round = v_round.round_number
    WHERE id = v_round.side_b_fighter_ownership_id;
  END IF;

  v_battle_category := CASE ((GREATEST(v_round.round_number, 1) - 1) % 6)
    WHEN 0 THEN 'PHYSICAL CLASH'
    WHEN 1 THEN 'SPECIAL CLASH'
    WHEN 2 THEN 'SPEED & STRIKE'
    WHEN 3 THEN 'DEFENSIVE WALL'
    WHEN 4 THEN 'SUPPORT SYNERGY'
    ELSE 'ALL-OUT CLASH'
  END;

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
      'formula_version', 'v2_authoritative',
      'round_number', v_round.round_number,
      'battle_mode', COALESCE(v_session.auction_mode_variant, 'sealed'),
      'battle_category', v_battle_category,
      'winner_side', v_winner,
      'coin_reward', v_reward,
      'resolved_at', v_now,
      'side_a', v_calc_a || jsonb_build_object(
        'fighter_id', v_pa.id,
        'fighter_ownership_id', v_fa.id,
        'fighter_name', v_pa.display_name,
        'fighter_form', v_pa.form_classification,
        'fighter_form_name', v_pa.form_name,
        'fighter_primary_type', v_pa.primary_type,
        'fighter_secondary_type', v_pa.secondary_type,
        'fighter_artwork_url', v_pa.official_artwork_url,
        'fighter_sprite_url', v_pa.front_default_sprite,
        'support_id', v_sa_poke.id,
        'support_ownership_id', v_sa.id,
        'support_name', v_sa_poke.display_name,
        'support_form', v_sa_poke.form_classification
      ),
      'side_b', v_calc_b || jsonb_build_object(
        'fighter_id', v_pb.id,
        'fighter_ownership_id', v_fb.id,
        'fighter_name', v_pb.display_name,
        'fighter_form', v_pb.form_classification,
        'fighter_form_name', v_pb.form_name,
        'fighter_primary_type', v_pb.primary_type,
        'fighter_secondary_type', v_pb.secondary_type,
        'fighter_artwork_url', v_pb.official_artwork_url,
        'fighter_sprite_url', v_pb.front_default_sprite,
        'support_id', v_sb_poke.id,
        'support_ownership_id', v_sb.id,
        'support_name', v_sb_poke.display_name,
        'support_form', v_sb_poke.form_classification
      )
    )
  WHERE id = v_round.id
  RETURNING * INTO v_round;

  IF v_score_a >= COALESCE(v_session.battle_first_to, 3) OR v_score_b >= COALESCE(v_session.battle_first_to, 3)
     OR v_round.round_number >= COALESCE(v_session.battle_first_to, 3) * 3 THEN
    v_match_done := TRUE;
    IF v_score_a >= v_score_b THEN
      v_match_winner_side := 'A';
      v_match_winner_id := v_round.side_a_player_id;
      v_match_winner_cpu := FALSE;
    ELSE
      v_match_winner_side := 'B';
      v_match_winner_id := v_round.side_b_player_id;
      v_match_winner_cpu := v_round.side_b_is_cpu;
    END IF;
  END IF;

  INSERT INTO public.auction_battle_mode_sessions (
    room_id, auction_session_id, battle_mode, status, phase,
    team_a_score, team_b_score, winner_side, winner_player_id, winner_is_cpu,
    completed_at, updated_at
  ) VALUES (
    v_round.room_id, v_session.id, 'points',
    CASE WHEN v_match_done THEN 'completed' ELSE 'active' END,
    CASE WHEN v_match_done THEN 'results' ELSE 'battle' END,
    v_score_a, v_score_b,
    CASE WHEN v_match_done THEN v_match_winner_side ELSE NULL END,
    CASE WHEN v_match_done THEN v_match_winner_id ELSE NULL END,
    CASE WHEN v_match_done THEN v_match_winner_cpu ELSE FALSE END,
    CASE WHEN v_match_done THEN v_now ELSE NULL END,
    v_now
  )
  ON CONFLICT (auction_session_id, battle_mode) DO UPDATE SET
    status = EXCLUDED.status,
    phase = EXCLUDED.phase,
    team_a_score = EXCLUDED.team_a_score,
    team_b_score = EXCLUDED.team_b_score,
    winner_side = COALESCE(EXCLUDED.winner_side, auction_battle_mode_sessions.winner_side),
    winner_player_id = COALESCE(EXCLUDED.winner_player_id, auction_battle_mode_sessions.winner_player_id),
    winner_is_cpu = CASE WHEN v_match_done THEN EXCLUDED.winner_is_cpu ELSE auction_battle_mode_sessions.winner_is_cpu END,
    completed_at = COALESCE(auction_battle_mode_sessions.completed_at, EXCLUDED.completed_at),
    updated_at = v_now;

  IF v_match_done THEN
    UPDATE public.auction_sessions
    SET
      team_a_score = CASE WHEN selected_battle_mode = 'points' THEN v_score_a ELSE team_a_score END,
      team_b_score = CASE WHEN selected_battle_mode = 'points' THEN v_score_b ELSE team_b_score END,
      phase = CASE WHEN selected_battle_mode = 'points' THEN 'results' ELSE phase END,
      status = CASE WHEN selected_battle_mode = 'points' THEN 'completed' ELSE status END,
      winner_player_id = CASE WHEN selected_battle_mode = 'points' THEN v_match_winner_id ELSE winner_player_id END,
      winner_is_cpu = CASE WHEN selected_battle_mode = 'points' THEN v_match_winner_cpu ELSE winner_is_cpu END,
      ended_at = COALESCE(ended_at, v_now)
    WHERE id = v_session.id;

    UPDATE public.rooms
    SET status = 'completed', completed_at = COALESCE(completed_at, v_now)
    WHERE id = v_round.room_id AND status NOT IN ('closed', 'cancelled');

    INSERT INTO public.auction_events (room_id, auction_session_id, actor_id, event_type, payload)
    VALUES (v_round.room_id, v_session.id, v_match_winner_id, 'match_completed',
      jsonb_build_object('battle_mode', 'points', 'score_a', v_score_a, 'score_b', v_score_b, 'winner_is_cpu', v_match_winner_cpu));
  ELSE
    UPDATE public.auction_sessions
    SET
      team_a_score = CASE WHEN selected_battle_mode = 'points' THEN v_score_a ELSE team_a_score END,
      team_b_score = CASE WHEN selected_battle_mode = 'points' THEN v_score_b ELSE team_b_score END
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

-- 8. Expose per-mode sessions cleanly inside get_sealed_auction_state(p_room_id)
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
  v_support_bonuses JSONB := '{}'::jsonb;
  v_rounds JSONB;
  v_mode_sessions JSONB := '{}'::jsonb;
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
      'support_bonuses', '{}'::jsonb,
      'battle_rounds', '[]'::jsonb,
      'mode_sessions', '{}'::jsonb,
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
      'base_battle_power', public._calc_auction_base_power(po.pokemon_id),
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

  SELECT COALESCE(jsonb_object_agg(fighter_key, support_map), '{}'::jsonb)
  INTO v_support_bonuses
  FROM (
    SELECT
      f.id::TEXT AS fighter_key,
      COALESCE(jsonb_object_agg(
        s.id::TEXT,
        public._calc_auction_support_bonus(f.pokemon_id, s.pokemon_id)
      ), '{}'::jsonb) AS support_map
    FROM public.player_pokemon_ownership f
    INNER JOIN public.player_pokemon_ownership s
      ON s.auction_session_id = f.auction_session_id
     AND s.owner_id = f.owner_id
     AND s.is_cpu = FALSE
     AND s.id <> f.id
    WHERE f.auction_session_id = v_session.id
      AND f.owner_id = v_uid
      AND f.is_cpu = FALSE
    GROUP BY f.id
  ) sb;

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

  SELECT COALESCE(jsonb_object_agg(abms.battle_mode, to_jsonb(abms)), '{}'::jsonb)
  INTO v_mode_sessions
  FROM public.auction_battle_mode_sessions abms
  WHERE abms.auction_session_id = v_session.id;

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
    'support_bonuses', v_support_bonuses,
    'battle_rounds', v_rounds,
    'mode_sessions', v_mode_sessions,
    'transactions', v_transactions,
    'server_time', clock_timestamp()
  );
END;
$$;

REVOKE ALL ON FUNCTION
  public.select_auction_battle_mode(UUID, TEXT),
  public.complete_auction_classic_battle(UUID, JSONB),
  public.advance_auction_stat_round(UUID, INTEGER),
  public.get_sealed_auction_state(UUID)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.select_auction_battle_mode(UUID, TEXT),
  public.complete_auction_classic_battle(UUID, JSONB),
  public.advance_auction_stat_round(UUID, INTEGER),
  public.get_sealed_auction_state(UUID)
TO authenticated;
