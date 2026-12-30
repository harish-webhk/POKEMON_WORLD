-- =============================================================================
-- Pokémon Draft Arena — Migration 025:
-- PokéAuction Classic Battle 9-Round Stat Selection Competition
-- Incremental migration preserving Migrations 001–024 untouched.
-- =============================================================================

-- 1. Optional reuse config column on auction_sessions (defaults to FALSE: no reuse within cycle)
ALTER TABLE public.auction_sessions
  ADD COLUMN IF NOT EXISTS allow_classic_reuse BOOLEAN NOT NULL DEFAULT FALSE;

-- 2. Private per-round player picks table (RLS hides opponent pick until BOTH lock!)
CREATE TABLE IF NOT EXISTS public.auction_stat_picks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  session_id UUID NOT NULL REFERENCES public.auction_sessions(id) ON DELETE CASCADE,
  round_number INTEGER NOT NULL CHECK (round_number BETWEEN 1 AND 9),
  player_id UUID NOT NULL REFERENCES public.player_profiles(id),
  ownership_id UUID NOT NULL REFERENCES public.player_pokemon_ownership(id) ON DELETE CASCADE,
  locked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (session_id, round_number, player_id)
);

CREATE INDEX IF NOT EXISTS idx_auction_stat_picks_session
  ON public.auction_stat_picks(session_id, round_number);

ALTER TABLE public.auction_stat_picks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "auction_stat_picks_own_only" ON public.auction_stat_picks;
CREATE POLICY "auction_stat_picks_own_only"
  ON public.auction_stat_picks
  FOR SELECT
  TO authenticated
  USING (player_id = auth.uid());

-- 3. Authoritative round summary & reveal table
CREATE TABLE IF NOT EXISTS public.auction_stat_rounds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  session_id UUID NOT NULL REFERENCES public.auction_sessions(id) ON DELETE CASCADE,
  round_number INTEGER NOT NULL CHECK (round_number BETWEEN 1 AND 9),
  category_key TEXT NOT NULL,
  category_label TEXT NOT NULL,
  side_a_locked BOOLEAN NOT NULL DEFAULT FALSE,
  side_b_locked BOOLEAN NOT NULL DEFAULT FALSE,
  side_a_ownership_id UUID REFERENCES public.player_pokemon_ownership(id),
  side_b_ownership_id UUID REFERENCES public.player_pokemon_ownership(id),
  side_a_value INTEGER,
  side_b_value INTEGER,
  winner_side TEXT CHECK (winner_side IN ('A', 'B', 'tie')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'selecting', 'revealed', 'completed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revealed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (session_id, round_number)
);

CREATE INDEX IF NOT EXISTS idx_auction_stat_rounds_room
  ON public.auction_stat_rounds(room_id, session_id, round_number);

ALTER TABLE public.auction_stat_rounds ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "auction_stat_rounds_member_select" ON public.auction_stat_rounds;
CREATE POLICY "auction_stat_rounds_member_select"
  ON public.auction_stat_rounds
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.room_members rm
      WHERE rm.room_id = auction_stat_rounds.room_id
        AND rm.player_id = auth.uid()
        AND rm.status = 'active'
    )
  );

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'auction_stat_rounds'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.auction_stat_rounds;
  END IF;
END $$;

-- 4. Server-authoritative Pokémon stat computation helper (matches client 1:1)
CREATE OR REPLACE FUNCTION public._compute_poke_stat_category(
  p_pokemon_id INTEGER,
  p_category TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_hp INTEGER := 60;
  v_atk INTEGER := 60;
  v_def INTEGER := 60;
  v_spa INTEGER := 60;
  v_spd INTEGER := 60;
  v_spe INTEGER := 60;
BEGIN
  SELECT
    COALESCE(hp, 60),
    COALESCE(attack, 60),
    COALESCE(defense, 60),
    COALESCE(special_attack, 60),
    COALESCE(special_defense, 60),
    COALESCE(speed, 60)
  INTO v_hp, v_atk, v_def, v_spa, v_spd, v_spe
  FROM public.pokemon_stats
  WHERE pokemon_id = p_pokemon_id
  LIMIT 1;

  CASE p_category
    WHEN 'speed' THEN RETURN v_spe;
    WHEN 'attack' THEN RETURN v_atk;
    WHEN 'defence' THEN RETURN v_def;
    WHEN 'special_attack' THEN RETURN v_spa;
    WHEN 'special_defence' THEN RETURN v_spd;
    WHEN 'hp' THEN RETURN v_hp;
    WHEN 'strength' THEN
      RETURN ROUND(GREATEST(v_atk, v_spa) * 0.72 + LEAST(v_atk, v_spa) * 0.28)::INTEGER;
    WHEN 'stamina' THEN
      RETURN ROUND(v_hp * 0.50 + ((v_def + v_spd) / 2.0) * 0.35 + v_spe * 0.15)::INTEGER;
    WHEN 'tank' THEN
      RETURN ROUND(v_hp * 0.40 + v_def * 0.30 + v_spd * 0.30)::INTEGER;
    ELSE RETURN v_spe;
  END CASE;
END;
$$;

-- 5. Internal initializer creating the 9 ordered category rounds cleanly once
CREATE OR REPLACE FUNCTION public._ensure_auction_stat_rounds(
  p_room_id UUID,
  p_session_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cats TEXT[] := ARRAY[
    'speed', 'strength', 'stamina', 'defence', 'attack',
    'special_attack', 'special_defence', 'tank', 'hp'
  ];
  v_labels TEXT[] := ARRAY[
    'SPEED', 'STRENGTH', 'STAMINA', 'DEFENCE', 'ATTACK',
    'SPECIAL ATTACK', 'SPECIAL DEFENCE', 'TANK', 'HP'
  ];
  v_i INTEGER;
BEGIN
  IF EXISTS (SELECT 1 FROM public.auction_stat_rounds WHERE session_id = p_session_id) THEN
    RETURN;
  END IF;

  FOR v_i IN 1..9 LOOP
    INSERT INTO public.auction_stat_rounds (
      room_id, session_id, round_number, category_key, category_label, status
    ) VALUES (
      p_room_id, p_session_id, v_i, v_cats[v_i], v_labels[v_i],
      CASE WHEN v_i = 1 THEN 'selecting' ELSE 'pending' END
    );
  END LOOP;
END;
$$;

-- 6. Get full authoritative Stat Competition state (never leaks unrevealed opponent pick)
CREATE OR REPLACE FUNCTION public.get_auction_stat_competition_state(p_room_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.rooms;
  v_session public.auction_sessions;
  v_my_pick UUID;
  v_current_round public.auction_stat_rounds;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Authentication required.';
  END IF;
  IF NOT public.is_active_room_member(p_room_id, v_uid) THEN
    RAISE EXCEPTION '[FORBIDDEN] You are not an active member of this room.';
  END IF;

  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id;
  SELECT * INTO v_session FROM public.auction_sessions WHERE room_id = p_room_id;
  IF v_session.id IS NULL THEN
    RAISE EXCEPTION '[NOT_FOUND] Auction session not found.';
  END IF;

  PERFORM public._ensure_auction_stat_rounds(p_room_id, v_session.id);

  SELECT * INTO v_current_round
  FROM public.auction_stat_rounds
  WHERE session_id = v_session.id AND status IN ('selecting', 'revealed')
  ORDER BY round_number ASC
  LIMIT 1;

  IF v_current_round.id IS NOT NULL THEN
    SELECT ownership_id INTO v_my_pick
    FROM public.auction_stat_picks
    WHERE session_id = v_session.id AND round_number = v_current_round.round_number AND player_id = v_uid;
  END IF;

  RETURN jsonb_build_object(
    'session_id', v_session.id,
    'phase', v_session.phase,
    'allow_reuse', v_session.allow_classic_reuse,
    'my_locked_ownership_id', v_my_pick,
    'rounds', COALESCE((
      SELECT jsonb_agg(to_jsonb(r) ORDER BY r.round_number ASC)
      FROM public.auction_stat_rounds r
      WHERE r.session_id = v_session.id
    ), '[]'::jsonb),
    'my_used_ownership_ids', COALESCE((
      SELECT jsonb_agg(p.ownership_id ORDER BY p.round_number ASC)
      FROM public.auction_stat_picks p
      WHERE p.session_id = v_session.id AND p.player_id = v_uid
    ), '[]'::jsonb)
  );
END;
$$;

-- 7. RPC: Submit & lock player's selection for the current round
CREATE OR REPLACE FUNCTION public.submit_auction_stat_selection(
  p_room_id UUID,
  p_round_number INTEGER,
  p_ownership_id UUID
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
  v_own public.player_pokemon_ownership;
  v_is_host BOOLEAN;
  v_team_count INTEGER := 6;
  v_used_count INTEGER := 0;
  v_cycle_offset INTEGER := 0;
  v_pick_a UUID;
  v_pick_b UUID;
  v_poke_a INTEGER;
  v_poke_b INTEGER;
  v_val_a INTEGER;
  v_val_b INTEGER;
  v_win_side TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Authentication required.';
  END IF;
  IF NOT public.is_active_room_member(p_room_id, v_uid) THEN
    RAISE EXCEPTION '[FORBIDDEN] You are not an active member of this room.';
  END IF;

  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id;
  SELECT * INTO v_session FROM public.auction_sessions WHERE room_id = p_room_id FOR UPDATE;
  IF v_session.id IS NULL THEN
    RAISE EXCEPTION '[NOT_FOUND] Auction session not found.';
  END IF;

  PERFORM public._ensure_auction_stat_rounds(p_room_id, v_session.id);

  SELECT * INTO v_round
  FROM public.auction_stat_rounds
  WHERE session_id = v_session.id AND round_number = p_round_number
  FOR UPDATE;

  IF v_round.id IS NULL OR v_round.status <> 'selecting' THEN
    RAISE EXCEPTION '[INVALID_ROUND] Round % is not open for selection.', p_round_number;
  END IF;

  SELECT * INTO v_own
  FROM public.player_pokemon_ownership
  WHERE id = p_ownership_id AND auction_session_id = v_session.id;

  IF v_own.id IS NULL OR v_own.owner_id <> v_uid OR COALESCE(v_own.is_cpu, FALSE) THEN
    RAISE EXCEPTION '[FORBIDDEN] You can only select a Pokémon owned by your trainer.';
  END IF;

  -- Prevent duplicate selection submission in the same round
  IF EXISTS (
    SELECT 1 FROM public.auction_stat_picks
    WHERE session_id = v_session.id AND round_number = p_round_number AND player_id = v_uid
  ) THEN
    RAISE EXCEPTION '[ALREADY_LOCKED] Selection already locked for this round.';
  END IF;

  -- Enforce no-reuse per cycle when allow_classic_reuse is FALSE
  IF NOT COALESCE(v_session.allow_classic_reuse, FALSE) THEN
    SELECT COUNT(*)::INTEGER INTO v_team_count
    FROM public.player_pokemon_ownership
    WHERE auction_session_id = v_session.id AND owner_id = v_uid AND NOT COALESCE(is_cpu, FALSE);

    SELECT COUNT(*)::INTEGER INTO v_used_count
    FROM public.auction_stat_picks
    WHERE session_id = v_session.id AND player_id = v_uid;

    v_cycle_offset := v_used_count % GREATEST(1, v_team_count);
    IF v_cycle_offset > 0 AND EXISTS (
      SELECT 1 FROM (
        SELECT ownership_id
        FROM public.auction_stat_picks
        WHERE session_id = v_session.id AND player_id = v_uid
        ORDER BY round_number DESC
        LIMIT v_cycle_offset
      ) cur WHERE cur.ownership_id = p_ownership_id
    ) THEN
      RAISE EXCEPTION '[REUSE_DISALLOWED] You have already deployed this Pokémon in the current cycle.';
    END IF;
  END IF;

  INSERT INTO public.auction_stat_picks (room_id, session_id, round_number, player_id, ownership_id)
  VALUES (p_room_id, v_session.id, p_round_number, v_uid, p_ownership_id);

  v_is_host := (v_uid = v_room.host_id);
  UPDATE public.auction_stat_rounds
  SET
    side_a_locked = CASE WHEN v_is_host THEN TRUE ELSE side_a_locked END,
    side_b_locked = CASE WHEN NOT v_is_host THEN TRUE ELSE side_b_locked END,
    updated_at = NOW()
  WHERE id = v_round.id
  RETURNING * INTO v_round;

  -- Reveal only once BOTH sides have locked
  IF v_round.side_a_locked AND v_round.side_b_locked THEN
    SELECT ownership_id INTO v_pick_a
    FROM public.auction_stat_picks
    WHERE session_id = v_session.id AND round_number = p_round_number AND player_id = v_room.host_id
    LIMIT 1;

    SELECT ownership_id INTO v_pick_b
    FROM public.auction_stat_picks
    WHERE session_id = v_session.id AND round_number = p_round_number AND player_id <> v_room.host_id
    LIMIT 1;

    SELECT pokemon_id INTO v_poke_a FROM public.player_pokemon_ownership WHERE id = v_pick_a;
    SELECT pokemon_id INTO v_poke_b FROM public.player_pokemon_ownership WHERE id = v_pick_b;

    v_val_a := public._compute_poke_stat_category(v_poke_a, v_round.category_key);
    v_val_b := public._compute_poke_stat_category(v_poke_b, v_round.category_key);
    v_win_side := CASE WHEN v_val_a > v_val_b THEN 'A' WHEN v_val_b > v_val_a THEN 'B' ELSE 'tie' END;

    UPDATE public.auction_stat_rounds
    SET
      side_a_ownership_id = v_pick_a,
      side_b_ownership_id = v_pick_b,
      side_a_value = v_val_a,
      side_b_value = v_val_b,
      winner_side = v_win_side,
      status = 'revealed',
      revealed_at = NOW(),
      updated_at = NOW()
    WHERE id = v_round.id
    RETURNING * INTO v_round;

    UPDATE public.auction_sessions
    SET
      team_a_score = (SELECT COUNT(*)::INTEGER FROM public.auction_stat_rounds WHERE session_id = v_session.id AND winner_side = 'A'),
      team_b_score = (SELECT COUNT(*)::INTEGER FROM public.auction_stat_rounds WHERE session_id = v_session.id AND winner_side = 'B')
    WHERE id = v_session.id;
  END IF;

  RETURN public.get_auction_stat_competition_state(p_room_id);
END;
$$;

-- 8. RPC: Advance from revealed round N to round N+1 or Final Results after Round 9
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
      v_winner_id := v_room.host_id;
    ELSIF v_score_b > v_score_a THEN
      v_winner_id := v_guest_id;
    END IF;

    UPDATE public.auction_sessions
    SET
      phase = 'results',
      status = 'completed',
      team_a_score = v_score_a,
      team_b_score = v_score_b,
      winner_player_id = v_winner_id,
      winner_is_cpu = FALSE,
      classic_battle_report = jsonb_build_object(
        'mode', 'stat_competition',
        'winnerSide', CASE WHEN v_score_a > v_score_b THEN 'A' WHEN v_score_b > v_score_a THEN 'B' ELSE 'tie' END,
        'scoreA', v_score_a,
        'scoreB', v_score_b,
        'draws', v_draws,
        'totalRounds', 9,
        'rounds', (
          SELECT jsonb_agg(to_jsonb(r) ORDER BY r.round_number ASC)
          FROM public.auction_stat_rounds r
          WHERE r.session_id = v_session.id
        )
      ),
      ended_at = COALESCE(ended_at, NOW())
    WHERE id = v_session.id;

    UPDATE public.rooms
    SET status = 'completed', completed_at = COALESCE(completed_at, NOW())
    WHERE id = p_room_id AND status NOT IN ('closed', 'cancelled', 'expired', 'archived');
  END IF;

  RETURN public.get_auction_stat_competition_state(p_room_id);
END;
$$;

REVOKE ALL ON FUNCTION
  public._compute_poke_stat_category(INTEGER, TEXT),
  public._ensure_auction_stat_rounds(UUID, UUID),
  public.get_auction_stat_competition_state(UUID),
  public.submit_auction_stat_selection(UUID, INTEGER, UUID),
  public.advance_auction_stat_round(UUID, INTEGER)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.get_auction_stat_competition_state(UUID),
  public.submit_auction_stat_selection(UUID, INTEGER, UUID),
  public.advance_auction_stat_round(UUID, INTEGER)
TO authenticated;
