-- =============================================================================
-- Pokémon Draft Arena — Migration 033:
-- PokéDraft Give Up / Forfeit System
-- Incremental migration preserving Migrations 001–032 untouched.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Extend draft_sessions with forfeit metadata
-- -----------------------------------------------------------------------------
ALTER TABLE public.draft_sessions
  ADD COLUMN IF NOT EXISTS completion_reason TEXT NOT NULL DEFAULT 'normal',
  ADD COLUMN IF NOT EXISTS forfeited_by_player_id UUID REFERENCES public.player_profiles(id),
  ADD COLUMN IF NOT EXISTS forfeited_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS winner_player_id UUID REFERENCES public.player_profiles(id),
  ADD COLUMN IF NOT EXISTS winner_side TEXT;

ALTER TABLE public.draft_sessions
  DROP CONSTRAINT IF EXISTS chk_draft_sessions_completion_reason,
  DROP CONSTRAINT IF EXISTS chk_draft_sessions_winner_side;

ALTER TABLE public.draft_sessions
  ADD CONSTRAINT chk_draft_sessions_completion_reason
    CHECK (completion_reason IN ('normal', 'forfeit')),
  ADD CONSTRAINT chk_draft_sessions_winner_side
    CHECK (winner_side IS NULL OR winner_side IN ('A', 'B', 'CPU'));

-- -----------------------------------------------------------------------------
-- 2. Extend battle_matches so match history distinguishes forfeit vs normal
-- -----------------------------------------------------------------------------
ALTER TABLE public.battle_matches
  ADD COLUMN IF NOT EXISTS completion_reason TEXT NOT NULL DEFAULT 'normal',
  ADD COLUMN IF NOT EXISTS forfeited_by_player_id UUID REFERENCES public.player_profiles(id),
  ADD COLUMN IF NOT EXISTS forfeited_at TIMESTAMPTZ;

ALTER TABLE public.battle_matches
  DROP CONSTRAINT IF EXISTS chk_battle_matches_completion_reason;

ALTER TABLE public.battle_matches
  ADD CONSTRAINT chk_battle_matches_completion_reason
    CHECK (completion_reason IN ('normal', 'forfeit'));

-- -----------------------------------------------------------------------------
-- 3. Server-Authoritative, Idempotent RPC: forfeit_draft_match
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.forfeit_draft_match(p_room_id UUID)
RETURNS public.draft_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.rooms%ROWTYPE;
  v_session public.draft_sessions%ROWTYPE;
  v_winner_id UUID := NULL;
  v_winner_side TEXT := NULL;
  v_host_name TEXT := 'Host';
  v_guest_name TEXT := 'Guest';
  v_winner_name TEXT := 'Opponent';
  v_forfeiter_name TEXT := 'Player';
  v_existing_battle public.battle_matches%ROWTYPE;
  v_now TIMESTAMPTZ := NOW();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Sign in required to forfeit a match.';
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE id = p_room_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[ROOM_NOT_FOUND] Match room not found.';
  END IF;

  SELECT * INTO v_session
  FROM public.draft_sessions
  WHERE room_id = p_room_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[DRAFT_NOT_FOUND] Draft session not found.';
  END IF;

  -- Validate authenticated player is a participant in this draft match
  IF v_uid <> v_session.host_id
     AND (v_session.guest_id IS NULL OR v_uid <> v_session.guest_id)
     AND NOT public.is_active_room_member(p_room_id, v_uid) THEN
    RAISE EXCEPTION '[FORBIDDEN] Only active match participants can forfeit.';
  END IF;

  -- Idempotent return if match is already completed (prevents duplicate results/rewards)
  IF v_session.status <> 'active' THEN
    RETURN v_session;
  END IF;

  SELECT COALESCE(display_name, username, 'Host') INTO v_host_name
  FROM public.player_profiles WHERE id = v_session.host_id;

  IF v_room.is_cpu_match THEN
    v_guest_name := COALESCE(v_room.cpu_trainer_name, 'PokéBot');
  ELSIF v_session.guest_id IS NOT NULL THEN
    SELECT COALESCE(display_name, username, 'Guest') INTO v_guest_name
    FROM public.player_profiles WHERE id = v_session.guest_id;
  END IF;

  IF v_uid = v_session.host_id THEN
    v_forfeiter_name := v_host_name;
    IF v_room.is_cpu_match THEN
      v_winner_id := NULL;
      v_winner_side := 'CPU';
      v_winner_name := v_guest_name;
    ELSE
      v_winner_id := v_session.guest_id;
      v_winner_side := 'B';
      v_winner_name := v_guest_name;
    END IF;
  ELSE
    v_forfeiter_name := v_guest_name;
    v_winner_id := v_session.host_id;
    v_winner_side := 'A';
    v_winner_name := v_host_name;
  END IF;

  UPDATE public.draft_sessions
  SET status = 'completed',
      completion_reason = 'forfeit',
      forfeited_by_player_id = v_uid,
      forfeited_at = v_now,
      winner_player_id = v_winner_id,
      winner_side = v_winner_side,
      completed_at = v_now
  WHERE id = v_session.id
  RETURNING * INTO v_session;

  UPDATE public.rooms
  SET status = 'closed',
      closed_at = COALESCE(closed_at, v_now)
  WHERE id = p_room_id AND status <> 'closed';

  -- Record forfeit outcome in battle_matches if no battle record exists yet
  SELECT * INTO v_existing_battle
  FROM public.battle_matches
  WHERE room_id = p_room_id
  LIMIT 1;

  IF NOT FOUND THEN
    BEGIN
      INSERT INTO public.battle_matches (
        room_id,
        mode,
        team_a_player_id,
        team_b_player_id,
        team_b_is_cpu,
        cpu_difficulty,
        cpu_trainer_name,
        battle_seed,
        status,
        phase,
        completion_reason,
        forfeited_by_player_id,
        forfeited_at,
        winner_side,
        winner_player_id,
        team_a_remaining,
        team_b_remaining,
        total_turns,
        final_report,
        created_by,
        completed_at
      )
      VALUES (
        p_room_id,
        'draft',
        v_session.host_id,
        v_session.guest_id,
        COALESCE(v_room.is_cpu_match, FALSE),
        v_room.cpu_difficulty,
        v_room.cpu_trainer_name,
        encode(extensions.gen_random_bytes(16), 'hex'),
        'completed',
        'completed',
        'forfeit',
        v_uid,
        v_now,
        CASE WHEN v_winner_side IN ('A', 'B') THEN v_winner_side ELSE 'B' END,
        v_winner_id,
        0,
        0,
        v_session.turns_completed,
        jsonb_build_object(
          'completionReason', 'forfeit',
          'forfeitedByPlayerId', v_uid,
          'forfeitedByName', v_forfeiter_name,
          'winnerPlayerId', v_winner_id,
          'winnerName', v_winner_name,
          'winnerSide', v_winner_side,
          'forfeitedAt', v_now
        ),
        v_uid,
        v_now
      );
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING '[forfeit_draft_match] battle_matches insert skipped: %', SQLERRM;
    END;
  END IF;

  RETURN v_session;
END;
$$;

REVOKE ALL ON FUNCTION public.forfeit_draft_match(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.forfeit_draft_match(UUID) TO authenticated;
