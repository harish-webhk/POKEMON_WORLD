-- =============================================================================
-- Pokémon Draft Arena — Migration 019:
-- PokéAuction One-Round Battle Fighter Cooldown
-- Rule: A Pokémon selected as fighter in round N is unavailable ONLY in round N+1
-- and becomes available again starting in round N+2 (currentRound >= N + 2).
-- Persists last_fighter_round on player_pokemon_ownership and enforces it in
-- submit_auction_battle_selection, _lock_cpu_battle_selection_locked, and
-- _resolve_auction_battle_round_locked. Preserves PokéDraft & existing data.
-- =============================================================================

ALTER TABLE public.player_pokemon_ownership
  ADD COLUMN IF NOT EXISTS last_fighter_round INTEGER;

CREATE INDEX IF NOT EXISTS idx_ppo_session_last_fighter
  ON public.player_pokemon_ownership(auction_session_id, owner_id, last_fighter_round);

-- Backfill last_fighter_round for any previously resolved battle rounds
WITH latest_fighter_usage AS (
  SELECT
    fighter_ownership_id AS ownership_id,
    MAX(round_number) AS max_round
  FROM (
    SELECT side_a_fighter_ownership_id AS fighter_ownership_id, round_number
    FROM public.auction_battle_rounds
    WHERE status = 'resolved' AND side_a_fighter_ownership_id IS NOT NULL
    UNION ALL
    SELECT side_b_fighter_ownership_id AS fighter_ownership_id, round_number
    FROM public.auction_battle_rounds
    WHERE status = 'resolved' AND side_b_fighter_ownership_id IS NOT NULL
  ) t
  GROUP BY fighter_ownership_id
)
UPDATE public.player_pokemon_ownership ppo
SET last_fighter_round = lfu.max_round
FROM latest_fighter_usage lfu
WHERE ppo.id = lfu.ownership_id
  AND (ppo.last_fighter_round IS NULL OR ppo.last_fighter_round < lfu.max_round);

-- -----------------------------------------------------------------------------
-- Update CPU Battle Selection: One-Round Cooldown (N+1 only, not all history)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._lock_cpu_battle_selection_locked(p_round_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := clock_timestamp();
  v_round public.auction_battle_rounds;
  v_prev_fighter_id UUID;
  v_fighter_id UUID;
  v_support_id UUID;
BEGIN
  SELECT * INTO v_round FROM public.auction_battle_rounds WHERE id = p_round_id FOR UPDATE;
  IF v_round.id IS NULL OR v_round.status <> 'selecting' OR NOT v_round.side_b_is_cpu OR v_round.side_b_locked THEN
    RETURN;
  END IF;

  IF v_round.round_number > 1 THEN
    SELECT side_b_fighter_ownership_id INTO v_prev_fighter_id
    FROM public.auction_battle_rounds
    WHERE auction_session_id = v_round.auction_session_id
      AND round_number = v_round.round_number - 1
    LIMIT 1;
  END IF;

  -- Prefer CPU-owned fighters NOT used in the immediately preceding round (N-1)
  SELECT o.id INTO v_fighter_id
  FROM public.player_pokemon_ownership o
  INNER JOIN public.pokemon p ON p.id = o.pokemon_id
  WHERE o.auction_session_id = v_round.auction_session_id
    AND o.is_cpu = TRUE
    AND (
      v_round.round_number <= 1
      OR (
        o.last_fighter_round IS DISTINCT FROM (v_round.round_number - 1)
        AND (v_prev_fighter_id IS NULL OR o.id <> v_prev_fighter_id)
      )
    )
  ORDER BY p.base_stat_total DESC, o.acquired_at ASC
  LIMIT 1;

  -- Edge-case fallback only if CPU owns <= 1 Pokémon total
  IF v_fighter_id IS NULL THEN
    SELECT o.id INTO v_fighter_id
    FROM public.player_pokemon_ownership o
    INNER JOIN public.pokemon p ON p.id = o.pokemon_id
    WHERE o.auction_session_id = v_round.auction_session_id AND o.is_cpu = TRUE
    ORDER BY p.base_stat_total DESC, o.acquired_at ASC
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

-- -----------------------------------------------------------------------------
-- Update Battle Round Resolution:
--   1. Timeout auto-pick respects 1-round cooldown
--   2. Persists last_fighter_round = v_round.round_number atomically on resolution
-- -----------------------------------------------------------------------------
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

  IF v_round.round_number > 1 THEN
    SELECT side_a_fighter_ownership_id, side_b_fighter_ownership_id
    INTO v_prev_a_fighter_id, v_prev_b_fighter_id
    FROM public.auction_battle_rounds
    WHERE auction_session_id = v_session.id
      AND round_number = v_round.round_number - 1
    LIMIT 1;
  END IF;

  -- Auto-pick available fighters respecting 1-round cooldown if a player timed out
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

  v_calc_a := public._calc_auction_fighter_power(v_fa.pokemon_id, v_pb.primary_type, v_pb.secondary_type, v_sa.pokemon_id);
  v_calc_b := public._calc_auction_fighter_power(v_fb.pokemon_id, v_pa.primary_type, v_pa.secondary_type, v_sb.pokemon_id);

  v_pow_a := COALESCE((v_calc_a ->> 'power')::NUMERIC, 0);
  v_pow_b := COALESCE((v_calc_b ->> 'power')::NUMERIC, 0);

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

  v_score_a := COALESCE(v_session.team_a_score, 0) + CASE WHEN v_winner = 'A' THEN 1 ELSE 0 END;
  v_score_b := COALESCE(v_session.team_b_score, 0) + CASE WHEN v_winner = 'B' THEN 1 ELSE 0 END;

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

  -- Persist last_fighter_round for authoritative 1-round cooldown in N+1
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

-- -----------------------------------------------------------------------------
-- Update submit_auction_battle_selection:
--   Authoritative validation preventing:
--     * Duplicate submissions in the same round
--     * Selecting opponent / unowned Pokémon
--     * Selecting a Pokémon on 1-round cooldown (used in round N-1)
-- -----------------------------------------------------------------------------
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
  v_team_count INTEGER := 0;
  v_prev_fighter_id UUID;
  v_fighter_name TEXT;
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

  IF (v_is_side_a AND v_round.side_a_locked) OR (v_is_side_b AND v_round.side_b_locked) THEN
    RAISE EXCEPTION '[ALREADY_LOCKED] Your selection for Round % is already locked', v_round.round_number;
  END IF;

  IF p_fighter_ownership_id IS NOT NULL THEN
    SELECT * INTO v_fighter FROM public.player_pokemon_ownership
    WHERE id = p_fighter_ownership_id AND auction_session_id = v_round.auction_session_id
      AND owner_id = v_uid AND is_cpu = FALSE;
    IF v_fighter.id IS NULL THEN
      RAISE EXCEPTION '[INVALID_FIGHTER] Selected fighter does not belong to your roster';
    END IF;

    -- One-round cooldown check: unavailable ONLY when currentRound === selectedRound + 1
    IF v_round.round_number > 1 THEN
      SELECT COUNT(*) INTO v_team_count
      FROM public.player_pokemon_ownership
      WHERE auction_session_id = v_round.auction_session_id
        AND owner_id = v_uid AND is_cpu = FALSE;

      SELECT CASE WHEN v_is_side_a THEN side_a_fighter_ownership_id ELSE side_b_fighter_ownership_id END
      INTO v_prev_fighter_id
      FROM public.auction_battle_rounds
      WHERE auction_session_id = v_round.auction_session_id
        AND round_number = v_round.round_number - 1
      LIMIT 1;

      IF v_team_count > 1 AND (
        v_fighter.last_fighter_round = (v_round.round_number - 1)
        OR v_prev_fighter_id = p_fighter_ownership_id
      ) THEN
        SELECT display_name INTO v_fighter_name FROM public.pokemon WHERE id = v_fighter.pokemon_id;
        RAISE EXCEPTION '[FIGHTER_COOLDOWN] % is unavailable in Round % due to one-round cooldown (used in Round %)',
          COALESCE(v_fighter_name, 'Selected Pokémon'),
          v_round.round_number,
          v_round.round_number - 1;
      END IF;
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
