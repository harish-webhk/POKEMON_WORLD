-- =============================================================================
-- Pokémon Draft Arena — Migration 026:
-- Pokémon Arena 2D Server-Validated Real-Time Combat & Movement Actions
-- Incremental migration preserving Migrations 001–025 untouched.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.arena_2d_actions (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  session_id UUID NOT NULL REFERENCES public.arena_2d_sessions(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES public.player_profiles(id) ON DELETE CASCADE,
  side TEXT NOT NULL CHECK (side IN ('A', 'B')),
  action_type TEXT NOT NULL CHECK (action_type IN ('move_input', 'attack', 'protect', 'switch', 'pause')),
  move_index INTEGER CHECK (move_index IS NULL OR (move_index BETWEEN 0 AND 3)),
  target_slot INTEGER CHECK (target_slot IS NULL OR (target_slot BETWEEN 0 AND 5)),
  dir_x DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (dir_x BETWEEN -1 AND 1),
  dir_y DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (dir_y BETWEEN -1 AND 1),
  paused BOOLEAN,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_arena2d_actions_room_id
  ON public.arena_2d_actions (room_id, id DESC);

ALTER TABLE public.arena_2d_actions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "arena2d_actions_member_select" ON public.arena_2d_actions;
CREATE POLICY "arena2d_actions_member_select"
  ON public.arena_2d_actions
  FOR SELECT
  TO authenticated
  USING (public.is_active_room_member(arena_2d_actions.room_id, auth.uid()));

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'arena_2d_actions'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.arena_2d_actions;
  END IF;
END $$;

-- Server-authoritative real-time Arena 2D combat & movement action validator
CREATE OR REPLACE FUNCTION public.submit_arena2d_action(
  p_room_id UUID,
  p_action_type TEXT,
  p_move_index INTEGER DEFAULT NULL,
  p_target_slot INTEGER DEFAULT NULL,
  p_dir_x DOUBLE PRECISION DEFAULT 0,
  p_dir_y DOUBLE PRECISION DEFAULT 0,
  p_paused BOOLEAN DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_session public.arena_2d_sessions;
  v_side TEXT;
  v_action_type TEXT := LOWER(TRIM(COALESCE(p_action_type, '')));
  v_dir_x DOUBLE PRECISION := LEAST(1, GREATEST(-1, COALESCE(p_dir_x, 0)));
  v_dir_y DOUBLE PRECISION := LEAST(1, GREATEST(-1, COALESCE(p_dir_y, 0)));
  v_row public.arena_2d_actions;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Sign in required to submit Arena 2D actions.';
  END IF;

  IF v_action_type NOT IN ('move_input', 'attack', 'protect', 'switch', 'pause') THEN
    RAISE EXCEPTION '[INVALID_ACTION] Unsupported Arena 2D action type.';
  END IF;

  SELECT * INTO v_session
  FROM public.arena_2d_sessions
  WHERE room_id = p_room_id;

  IF v_session.id IS NULL THEN
    RAISE EXCEPTION '[NOT_FOUND] Arena 2D session not found.';
  END IF;

  IF v_session.status <> 'active' THEN
    RAISE EXCEPTION '[MATCH_INACTIVE] Arena 2D match is not currently active.';
  END IF;

  IF v_uid = v_session.host_id THEN
    v_side := 'A';
  ELSIF v_uid = v_session.guest_id THEN
    v_side := 'B';
  ELSE
    RAISE EXCEPTION '[FORBIDDEN] Only participants of this match can control a Pokémon.';
  END IF;

  IF v_action_type = 'attack' AND (p_move_index IS NULL OR p_move_index < 0 OR p_move_index > 3) THEN
    RAISE EXCEPTION '[INVALID_MOVE] Move shortcut index must be between 0 and 3.';
  END IF;

  IF v_action_type = 'switch' AND (p_target_slot IS NULL OR p_target_slot < 0 OR p_target_slot >= v_session.team_size) THEN
    RAISE EXCEPTION '[INVALID_SWITCH] Switch target slot is outside the active team size.';
  END IF;

  INSERT INTO public.arena_2d_actions (
    room_id,
    session_id,
    player_id,
    side,
    action_type,
    move_index,
    target_slot,
    dir_x,
    dir_y,
    paused
  )
  VALUES (
    p_room_id,
    v_session.id,
    v_uid,
    v_side,
    v_action_type,
    CASE WHEN v_action_type = 'attack' THEN p_move_index ELSE NULL END,
    CASE WHEN v_action_type = 'switch' THEN p_target_slot ELSE NULL END,
    v_dir_x,
    v_dir_y,
    CASE WHEN v_action_type = 'pause' THEN p_paused ELSE NULL END
  )
  RETURNING * INTO v_row;

  RETURN to_jsonb(v_row);
END;
$$;

REVOKE ALL ON FUNCTION
  public.submit_arena2d_action(UUID, TEXT, INTEGER, INTEGER, DOUBLE PRECISION, DOUBLE PRECISION, BOOLEAN)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.submit_arena2d_action(UUID, TEXT, INTEGER, INTEGER, DOUBLE PRECISION, DOUBLE PRECISION, BOOLEAN) TO authenticated;
