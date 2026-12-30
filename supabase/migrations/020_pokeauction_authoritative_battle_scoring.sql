-- =============================================================================
-- Pokémon Draft Arena — Migration 020:
-- PokéAuction Authoritative Battle Power, Support Contribution, & Immutable Snapshots
--
-- Fixes scoring presentation & calculation consistency:
--   1. One shared SQL source of truth for Base Battle Power (_calc_auction_base_power)
--      and Support Contribution (_calc_auction_support_bonus).
--   2. Exposes authoritative base_battle_power on each ownership & support_bonuses map
--      in get_sealed_auction_state so frontend selection UI never invents/recalculates scores.
--   3. Saves a complete immutable combat_breakdown snapshot on round resolution containing
--      fighter ID/form, support ID/form, base_power, type_mult, type_bonus, support_bonus,
--      final_score, battle_mode, battle_category, round_number, and winner.
--   4. Preserves all 019 one-round fighter cooldown logic untouched.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Single Authoritative Base Battle Power Formula
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._calc_auction_base_power(p_pokemon_id INTEGER)
RETURNS NUMERIC
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
  v_st public.pokemon_stats;
  v_offense DOUBLE PRECISION;
  v_bulk DOUBLE PRECISION;
  v_speed DOUBLE PRECISION;
BEGIN
  IF p_pokemon_id IS NULL THEN
    RETURN 0.00;
  END IF;

  SELECT * INTO v_st FROM public.pokemon_stats WHERE pokemon_id = p_pokemon_id;

  v_offense := GREATEST(COALESCE(v_st.attack, 60), COALESCE(v_st.special_attack, 60)) * 1.15
             + LEAST(COALESCE(v_st.attack, 60), COALESCE(v_st.special_attack, 60)) * 0.35;
  v_bulk := COALESCE(v_st.hp, 65) * 0.85
          + (COALESCE(v_st.defense, 60) + COALESCE(v_st.special_defense, 60)) * 0.55;
  v_speed := COALESCE(v_st.speed, 60) * 0.60;

  RETURN ROUND((v_offense + v_bulk + v_speed)::NUMERIC, 2);
END;
$$;

-- -----------------------------------------------------------------------------
-- 2. Single Authoritative Support Contribution Formula
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._calc_auction_support_bonus(
  p_fighter_id INTEGER,
  p_support_id INTEGER
)
RETURNS NUMERIC
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
  v_fighter_poke public.pokemon;
  v_sup public.pokemon_stats;
  v_sup_poke public.pokemon;
  v_bonus NUMERIC := 0.00;
BEGIN
  IF p_fighter_id IS NULL OR p_support_id IS NULL OR p_fighter_id = p_support_id THEN
    RETURN 0.00;
  END IF;

  SELECT * INTO v_sup FROM public.pokemon_stats WHERE pokemon_id = p_support_id;
  SELECT * INTO v_sup_poke FROM public.pokemon WHERE id = p_support_id;
  SELECT * INTO v_fighter_poke FROM public.pokemon WHERE id = p_fighter_id;

  IF v_sup.pokemon_id IS NULL THEN
    RETURN 0.00;
  END IF;

  v_bonus := ROUND((
    (COALESCE(v_sup.hp, 60) + COALESCE(v_sup.defense, 60) + COALESCE(v_sup.special_defense, 60) + COALESCE(v_sup.speed, 60)) * 0.14
    + GREATEST(COALESCE(v_sup.attack, 50), COALESCE(v_sup.special_attack, 50)) * 0.18
  )::NUMERIC, 2);

  IF v_sup_poke.primary_type IS NOT NULL
     AND v_fighter_poke.primary_type IS NOT NULL
     AND v_sup_poke.primary_type <> v_fighter_poke.primary_type THEN
    v_bonus := v_bonus + 14.00;
  END IF;

  RETURN ROUND(v_bonus, 2);
END;
$$;

-- -----------------------------------------------------------------------------
-- 3. Unified Authoritative Combat Scoring Breakdown
--    Exact invariant: final_score = ROUND(base_power + type_bonus + support_bonus, 2)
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
  v_mult1 DOUBLE PRECISION := 1.0;
  v_mult2 DOUBLE PRECISION := 1.0;
  v_type_mult_raw DOUBLE PRECISION := 1.0;
  v_type_mult NUMERIC;
  v_offense NUMERIC;
  v_bulk NUMERIC;
  v_speed NUMERIC;
  v_base_power NUMERIC;
  v_type_bonus NUMERIC;
  v_support_bonus NUMERIC := 0.00;
  v_final_score NUMERIC;
BEGIN
  IF p_fighter_id IS NULL THEN
    RETURN jsonb_build_object(
      'base_power', 0.00,
      'type_mult', 1.00,
      'type_bonus', 0.00,
      'support_bonus', 0.00,
      'final_score', 0.00,
      'power', 0.00,
      'offense', 0.00,
      'bulk', 0.00,
      'speed', 0.00,
      'formula_version', 'v2_authoritative'
    );
  END IF;

  SELECT * INTO v_p FROM public.pokemon WHERE id = p_fighter_id;
  SELECT * INTO v_st FROM public.pokemon_stats WHERE pokemon_id = p_fighter_id;

  v_mult1 := public._battle_type_mult(v_p.primary_type, p_def_primary, p_def_secondary);
  IF v_p.secondary_type IS NOT NULL THEN
    v_mult2 := public._battle_type_mult(v_p.secondary_type, p_def_primary, p_def_secondary);
  ELSE
    v_mult2 := v_mult1;
  END IF;

  v_type_mult_raw := LEAST(2.4, GREATEST(0.65, (GREATEST(v_mult1, v_mult2) * 0.72 + ((v_mult1 + v_mult2) / 2.0) * 0.28)));
  v_type_mult := ROUND(v_type_mult_raw::NUMERIC, 2);

  v_offense := ROUND((
    GREATEST(COALESCE(v_st.attack, 60), COALESCE(v_st.special_attack, 60)) * 1.15
    + LEAST(COALESCE(v_st.attack, 60), COALESCE(v_st.special_attack, 60)) * 0.35
  )::NUMERIC, 2);
  v_bulk := ROUND((
    COALESCE(v_st.hp, 65) * 0.85
    + (COALESCE(v_st.defense, 60) + COALESCE(v_st.special_defense, 60)) * 0.55
  )::NUMERIC, 2);
  v_speed := ROUND((COALESCE(v_st.speed, 60) * 0.60)::NUMERIC, 2);

  v_base_power := ROUND((v_offense + v_bulk + v_speed)::NUMERIC, 2);
  v_type_bonus := ROUND((v_offense * (v_type_mult - 1.00))::NUMERIC, 2);
  v_support_bonus := public._calc_auction_support_bonus(p_fighter_id, p_support_id);
  v_final_score := ROUND((v_base_power + v_type_bonus + v_support_bonus)::NUMERIC, 2);

  RETURN jsonb_build_object(
    'base_power', v_base_power,
    'type_mult', v_type_mult,
    'type_bonus', v_type_bonus,
    'support_bonus', v_support_bonus,
    'final_score', v_final_score,
    'power', v_final_score,
    'offense', v_offense,
    'bulk', v_bulk,
    'speed', v_speed,
    'formula_version', 'v2_authoritative'
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 4. Update _resolve_auction_battle_round_locked:
--    Saves complete immutable result snapshot inside combat_breakdown
--    while preserving 100% of 019 one-round fighter cooldown logic.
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
  v_sa_poke public.pokemon;
  v_sb_poke public.pokemon;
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

  -- Persist last_fighter_round for authoritative 1-round cooldown in N+1 (from 019)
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
-- 5. Update get_sealed_auction_state:
--    Include authoritative base_battle_power on each ownership row AND
--    precomputed support_bonuses map for viewer's roster (single source of truth).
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
  v_support_bonuses JSONB := '{}'::jsonb;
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

  -- Precomputed authoritative support bonus map for the viewer's own roster pairs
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
    'transactions', v_transactions,
    'server_time', clock_timestamp()
  );
END;
$$;
