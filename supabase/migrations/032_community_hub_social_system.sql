-- =============================================================================
-- Pokémon Legends — Migration 032:
-- Community Hub Social System (Friends, Friend Requests, Game Invitations,
-- Trainer Presence, Community Leaderboard, Collectible Badges & Public Profiles)
-- Incremental migration preserving Migrations 001–031 untouched.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Seed additional Community collectible achievement definitions (idempotent)
-- -----------------------------------------------------------------------------
INSERT INTO public.achievement_definitions
  (id, name, description, condition_label, metric, target, xp_reward, tier, sort_order)
VALUES
  ('friendship_builder', 'Friendship Builder', 'Connect with 3 trainers in the Community Hub.', 'Add 3 friends', 'friends_count', 3, 75, 'silver', 150),
  ('tournament_winner', 'Tournament Winner', 'Win 15 competitive matches across PokéDraft, PokéAuction, or Arena.', 'Win 15 competitive matches', 'wins', 15, 160, 'gold', 160),
  ('pokemon_master', 'Pokémon Master', 'Collect 25 distinct Pokémon in your Trainer Collection.', 'Unlock 25 Pokémon', 'collection_count', 25, 200, 'mythic', 170)
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 2. Friend Requests Table
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.friend_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id UUID NOT NULL REFERENCES public.player_profiles(id) ON DELETE CASCADE,
  recipient_id UUID NOT NULL REFERENCES public.player_profiles(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'declined', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  responded_at TIMESTAMPTZ,
  CONSTRAINT chk_friend_request_not_self CHECK (sender_id <> recipient_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_friend_requests_unique_pending_pair
  ON public.friend_requests (LEAST(sender_id, recipient_id), GREATEST(sender_id, recipient_id))
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_friend_requests_recipient_pending
  ON public.friend_requests (recipient_id, created_at DESC)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_friend_requests_sender_pending
  ON public.friend_requests (sender_id, created_at DESC)
  WHERE status = 'pending';

DROP TRIGGER IF EXISTS trg_friend_requests_updated_at ON public.friend_requests;
CREATE TRIGGER trg_friend_requests_updated_at
  BEFORE UPDATE ON public.friend_requests
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 3. Friendships Table (Canonical ordered pair: user_low_id < user_high_id)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.friendships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_low_id UUID NOT NULL REFERENCES public.player_profiles(id) ON DELETE CASCADE,
  user_high_id UUID NOT NULL REFERENCES public.player_profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_friendship_ordered_pair CHECK (user_low_id < user_high_id),
  UNIQUE (user_low_id, user_high_id)
);

CREATE INDEX IF NOT EXISTS idx_friendships_low ON public.friendships (user_low_id);
CREATE INDEX IF NOT EXISTS idx_friendships_high ON public.friendships (user_high_id);

-- -----------------------------------------------------------------------------
-- 4. Game Invitations Table
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.game_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id UUID NOT NULL REFERENCES public.player_profiles(id) ON DELETE CASCADE,
  recipient_id UUID NOT NULL REFERENCES public.player_profiles(id) ON DELETE CASCADE,
  game_mode TEXT NOT NULL CHECK (game_mode IN ('pokedraft', 'pokeauction', 'arena', 'scale')),
  room_id UUID REFERENCES public.rooms(id) ON DELETE SET NULL,
  room_code TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'declined', 'expired', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  responded_at TIMESTAMPTZ,
  CONSTRAINT chk_game_invitation_not_self CHECK (sender_id <> recipient_id)
);

CREATE INDEX IF NOT EXISTS idx_game_invitations_recipient_pending
  ON public.game_invitations (recipient_id, created_at DESC)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_game_invitations_sender_created
  ON public.game_invitations (sender_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_game_invitations_updated_at ON public.game_invitations;
CREATE TRIGGER trg_game_invitations_updated_at
  BEFORE UPDATE ON public.game_invitations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 5. Trainer Presence Table (Ephemeral heartbeats + in-game mode tracking)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.trainer_presence (
  trainer_id UUID PRIMARY KEY REFERENCES public.player_profiles(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'offline'
    CHECK (status IN ('online', 'in_game', 'offline')),
  current_game_mode TEXT
    CHECK (current_game_mode IS NULL OR current_game_mode IN ('pokedraft', 'pokeauction', 'arena', 'scale')),
  room_code TEXT,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_trainer_presence_last_seen
  ON public.trainer_presence (last_seen_at DESC);

DROP TRIGGER IF EXISTS trg_trainer_presence_updated_at ON public.trainer_presence;
CREATE TRIGGER trg_trainer_presence_updated_at
  BEFORE UPDATE ON public.trainer_presence
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 6. Player Reports Table (Moderation / Safety)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.player_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id UUID NOT NULL REFERENCES public.player_profiles(id) ON DELETE CASCADE,
  reported_trainer_id UUID NOT NULL REFERENCES public.player_profiles(id) ON DELETE CASCADE,
  reason TEXT NOT NULL CHECK (char_length(trim(reason)) BETWEEN 3 AND 300),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_player_report_not_self CHECK (reporter_id <> reported_trainer_id)
);

-- -----------------------------------------------------------------------------
-- 7. Row Level Security
-- -----------------------------------------------------------------------------
ALTER TABLE public.friend_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.friendships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trainer_presence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "friend_requests_own_select" ON public.friend_requests;
CREATE POLICY "friend_requests_own_select"
  ON public.friend_requests FOR SELECT TO authenticated
  USING (sender_id = auth.uid() OR recipient_id = auth.uid());

DROP POLICY IF EXISTS "friendships_own_select" ON public.friendships;
CREATE POLICY "friendships_own_select"
  ON public.friendships FOR SELECT TO authenticated
  USING (user_low_id = auth.uid() OR user_high_id = auth.uid());

DROP POLICY IF EXISTS "game_invitations_own_select" ON public.game_invitations;
CREATE POLICY "game_invitations_own_select"
  ON public.game_invitations FOR SELECT TO authenticated
  USING (sender_id = auth.uid() OR recipient_id = auth.uid());

DROP POLICY IF EXISTS "trainer_presence_authenticated_read" ON public.trainer_presence;
CREATE POLICY "trainer_presence_authenticated_read"
  ON public.trainer_presence FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "trainer_presence_own_write" ON public.trainer_presence;
CREATE POLICY "trainer_presence_own_write"
  ON public.trainer_presence FOR ALL TO authenticated
  USING (trainer_id = auth.uid())
  WITH CHECK (trainer_id = auth.uid());

DROP POLICY IF EXISTS "player_reports_own_insert" ON public.player_reports;
CREATE POLICY "player_reports_own_insert"
  ON public.player_reports FOR INSERT TO authenticated
  WITH CHECK (reporter_id = auth.uid());

DROP POLICY IF EXISTS "player_reports_own_select" ON public.player_reports;
CREATE POLICY "player_reports_own_select"
  ON public.player_reports FOR SELECT TO authenticated
  USING (reporter_id = auth.uid());

-- -----------------------------------------------------------------------------
-- 8. Helper: Compute Rank Title & Effective Presence Status
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.compute_trainer_rank_title(p_level INTEGER)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN p_level >= 90 THEN 'Grand Champion'
    WHEN p_level >= 75 THEN 'Master Rank'
    WHEN p_level >= 60 THEN 'Diamond Rank'
    WHEN p_level >= 45 THEN 'Platinum Rank'
    WHEN p_level >= 30 THEN 'Gold Rank'
    WHEN p_level >= 15 THEN 'Silver Rank'
    ELSE 'Rookie Trainer'
  END;
$$;

-- -----------------------------------------------------------------------------
-- 9. RPC: Search Public Trainers (Username, Display Name, Exact/Partial Trainer ID)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.search_public_trainers(
  p_query TEXT,
  p_limit INTEGER DEFAULT 12
)
RETURNS TABLE (
  trainer_id UUID,
  trainer_code TEXT,
  username TEXT,
  display_name TEXT,
  avatar_key TEXT,
  avatar_url TEXT,
  level INTEGER,
  rank_title TEXT,
  presence_status TEXT,
  current_game_mode TEXT,
  is_friend BOOLEAN,
  request_direction TEXT,
  pending_request_id UUID
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_clean TEXT := trim(COALESCE(p_query, ''));
  v_limit INTEGER := GREATEST(1, LEAST(COALESCE(p_limit, 12), 25));
BEGIN
  IF char_length(v_clean) < 1 THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    pp.id AS trainer_id,
    COALESCE(tp.trainer_code, 'TRN-' || UPPER(SUBSTRING(pp.id::text, 1, 6))) AS trainer_code,
    pp.username,
    pp.display_name,
    pp.avatar_key,
    pp.avatar_url,
    COALESCE(tp.level, 1) AS level,
    public.compute_trainer_rank_title(COALESCE(tp.level, 1)) AS rank_title,
    CASE
      WHEN pr.last_seen_at IS NOT NULL AND pr.last_seen_at >= NOW() - INTERVAL '90 seconds'
        THEN COALESCE(pr.status, 'online')
      ELSE 'offline'
    END AS presence_status,
    CASE
      WHEN pr.last_seen_at IS NOT NULL AND pr.last_seen_at >= NOW() - INTERVAL '90 seconds' AND pr.status = 'in_game'
        THEN pr.current_game_mode
      ELSE NULL
    END AS current_game_mode,
    EXISTS (
      SELECT 1 FROM public.friendships f
      WHERE v_uid IS NOT NULL
        AND f.user_low_id = LEAST(v_uid, pp.id)
        AND f.user_high_id = GREATEST(v_uid, pp.id)
    ) AS is_friend,
    CASE
      WHEN v_uid IS NULL THEN NULL
      WHEN EXISTS (
        SELECT 1 FROM public.friend_requests fr
        WHERE fr.sender_id = v_uid AND fr.recipient_id = pp.id AND fr.status = 'pending'
      ) THEN 'outgoing'
      WHEN EXISTS (
        SELECT 1 FROM public.friend_requests fr
        WHERE fr.sender_id = pp.id AND fr.recipient_id = v_uid AND fr.status = 'pending'
      ) THEN 'incoming'
      ELSE NULL
    END AS request_direction,
    (
      SELECT fr.id FROM public.friend_requests fr
      WHERE v_uid IS NOT NULL
        AND fr.status = 'pending'
        AND ((fr.sender_id = v_uid AND fr.recipient_id = pp.id)
          OR (fr.sender_id = pp.id AND fr.recipient_id = v_uid))
      LIMIT 1
    ) AS pending_request_id
  FROM public.player_profiles pp
  LEFT JOIN public.trainer_progression tp ON tp.trainer_id = pp.id
  LEFT JOIN public.trainer_presence pr ON pr.trainer_id = pp.id
  WHERE (v_uid IS NULL OR pp.id <> v_uid)
    AND (
      UPPER(COALESCE(tp.trainer_code, '')) = UPPER(v_clean)
      OR UPPER(COALESCE(tp.trainer_code, '')) LIKE '%' || UPPER(v_clean) || '%'
      OR LOWER(COALESCE(pp.username, '')) LIKE '%' || LOWER(v_clean) || '%'
      OR LOWER(COALESCE(pp.display_name, '')) LIKE '%' || LOWER(v_clean) || '%'
    )
  ORDER BY
    CASE WHEN UPPER(COALESCE(tp.trainer_code, '')) = UPPER(v_clean) THEN 0 ELSE 1 END,
    CASE WHEN LOWER(COALESCE(pp.username, '')) = LOWER(v_clean) THEN 0 ELSE 1 END,
    COALESCE(tp.level, 1) DESC,
    pp.created_at ASC
  LIMIT v_limit;
END;
$$;

-- -----------------------------------------------------------------------------
-- 10. RPC: Send Friend Request (Idempotent & Conflict-Safe)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.send_friend_request(p_target_trainer_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_low UUID;
  v_high UUID;
  v_existing public.friend_requests%ROWTYPE;
  v_inserted public.friend_requests%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Sign in to send friend requests.';
  END IF;
  IF p_target_trainer_id IS NULL OR p_target_trainer_id = v_uid THEN
    RAISE EXCEPTION '[INVALID_TARGET] Cannot send a friend request to yourself.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.player_profiles WHERE id = p_target_trainer_id) THEN
    RAISE EXCEPTION '[TRAINER_NOT_FOUND] Target trainer does not exist.';
  END IF;

  v_low := LEAST(v_uid, p_target_trainer_id);
  v_high := GREATEST(v_uid, p_target_trainer_id);

  IF EXISTS (SELECT 1 FROM public.friendships WHERE user_low_id = v_low AND user_high_id = v_high) THEN
    RETURN jsonb_build_object('status', 'already_friends');
  END IF;

  SELECT * INTO v_existing
  FROM public.friend_requests
  WHERE LEAST(sender_id, recipient_id) = v_low
    AND GREATEST(sender_id, recipient_id) = v_high
    AND status = 'pending'
  LIMIT 1;

  IF FOUND THEN
    IF v_existing.sender_id = p_target_trainer_id THEN
      -- Mutual request: accept existing incoming request automatically
      UPDATE public.friend_requests
      SET status = 'accepted', responded_at = NOW()
      WHERE id = v_existing.id;

      INSERT INTO public.friendships (user_low_id, user_high_id)
      VALUES (v_low, v_high)
      ON CONFLICT (user_low_id, user_high_id) DO NOTHING;

      RETURN jsonb_build_object('status', 'accepted', 'request_id', v_existing.id);
    END IF;
    RETURN jsonb_build_object('status', 'already_pending', 'request_id', v_existing.id);
  END IF;

  INSERT INTO public.friend_requests (sender_id, recipient_id, status)
  VALUES (v_uid, p_target_trainer_id, 'pending')
  RETURNING * INTO v_inserted;

  RETURN jsonb_build_object('status', 'pending', 'request_id', v_inserted.id);
END;
$$;

-- -----------------------------------------------------------------------------
-- 11. RPC: Respond to Friend Request (accept / decline / cancel)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.respond_friend_request(
  p_request_id UUID,
  p_action TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_req public.friend_requests%ROWTYPE;
  v_action TEXT := lower(trim(COALESCE(p_action, '')));
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Sign in to manage friend requests.';
  END IF;

  SELECT * INTO v_req
  FROM public.friend_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[REQUEST_NOT_FOUND] Friend request not found.';
  END IF;

  IF v_req.status <> 'pending' THEN
    RETURN jsonb_build_object('status', v_req.status, 'request_id', v_req.id);
  END IF;

  IF v_action = 'accept' THEN
    IF v_req.recipient_id <> v_uid THEN
      RAISE EXCEPTION '[FORBIDDEN] Only the recipient can accept this request.';
    END IF;
    UPDATE public.friend_requests
    SET status = 'accepted', responded_at = NOW()
    WHERE id = v_req.id;

    INSERT INTO public.friendships (user_low_id, user_high_id)
    VALUES (LEAST(v_req.sender_id, v_req.recipient_id), GREATEST(v_req.sender_id, v_req.recipient_id))
    ON CONFLICT (user_low_id, user_high_id) DO NOTHING;

    RETURN jsonb_build_object('status', 'accepted', 'request_id', v_req.id);

  ELSIF v_action = 'decline' THEN
    IF v_req.recipient_id <> v_uid THEN
      RAISE EXCEPTION '[FORBIDDEN] Only the recipient can decline this request.';
    END IF;
    UPDATE public.friend_requests
    SET status = 'declined', responded_at = NOW()
    WHERE id = v_req.id;
    RETURN jsonb_build_object('status', 'declined', 'request_id', v_req.id);

  ELSIF v_action = 'cancel' THEN
    IF v_req.sender_id <> v_uid THEN
      RAISE EXCEPTION '[FORBIDDEN] Only the sender can cancel this request.';
    END IF;
    UPDATE public.friend_requests
    SET status = 'cancelled', responded_at = NOW()
    WHERE id = v_req.id;
    RETURN jsonb_build_object('status', 'cancelled', 'request_id', v_req.id);

  ELSE
    RAISE EXCEPTION '[INVALID_ACTION] Unsupported action: %', p_action;
  END IF;
END;
$$;

-- -----------------------------------------------------------------------------
-- 12. RPC: Remove Friendship
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.remove_friendship(p_friend_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Sign in to manage friends.';
  END IF;
  DELETE FROM public.friendships
  WHERE user_low_id = LEAST(v_uid, p_friend_id)
    AND user_high_id = GREATEST(v_uid, p_friend_id);
  RETURN jsonb_build_object('removed', true);
END;
$$;

-- -----------------------------------------------------------------------------
-- 13. RPC: Get Friends List & Pending Requests
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_community_social_bundle()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_friends JSONB := '[]'::jsonb;
  v_incoming JSONB := '[]'::jsonb;
  v_outgoing JSONB := '[]'::jsonb;
  v_invitations JSONB := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object(
      'friends', '[]'::jsonb,
      'incoming_requests', '[]'::jsonb,
      'outgoing_requests', '[]'::jsonb,
      'incoming_invitations', '[]'::jsonb
    );
  END IF;

  SELECT COALESCE(jsonb_agg(row_to_json(t) ORDER BY t.presence_order ASC, t.level DESC), '[]'::jsonb)
  INTO v_friends
  FROM (
    SELECT
      pp.id AS trainer_id,
      COALESCE(tp.trainer_code, 'TRN-' || UPPER(SUBSTRING(pp.id::text, 1, 6))) AS trainer_code,
      pp.username,
      pp.display_name,
      pp.avatar_key,
      pp.avatar_url,
      COALESCE(tp.level, 1) AS level,
      public.compute_trainer_rank_title(COALESCE(tp.level, 1)) AS rank_title,
      CASE
        WHEN pr.last_seen_at IS NOT NULL AND pr.last_seen_at >= NOW() - INTERVAL '90 seconds'
          THEN COALESCE(pr.status, 'online')
        ELSE 'offline'
      END AS presence_status,
      CASE
        WHEN pr.last_seen_at IS NOT NULL AND pr.last_seen_at >= NOW() - INTERVAL '90 seconds' AND pr.status = 'in_game'
          THEN pr.current_game_mode
        ELSE NULL
      END AS current_game_mode,
      CASE
        WHEN pr.last_seen_at IS NOT NULL AND pr.last_seen_at >= NOW() - INTERVAL '90 seconds' AND pr.status = 'in_game' THEN 0
        WHEN pr.last_seen_at IS NOT NULL AND pr.last_seen_at >= NOW() - INTERVAL '90 seconds' THEN 1
        ELSE 2
      END AS presence_order,
      f.created_at AS friends_since
    FROM public.friendships f
    JOIN public.player_profiles pp
      ON pp.id = CASE WHEN f.user_low_id = v_uid THEN f.user_high_id ELSE f.user_low_id END
    LEFT JOIN public.trainer_progression tp ON tp.trainer_id = pp.id
    LEFT JOIN public.trainer_presence pr ON pr.trainer_id = pp.id
    WHERE f.user_low_id = v_uid OR f.user_high_id = v_uid
  ) t;

  SELECT COALESCE(jsonb_agg(row_to_json(t) ORDER BY t.created_at DESC), '[]'::jsonb)
  INTO v_incoming
  FROM (
    SELECT
      fr.id AS request_id,
      fr.sender_id AS trainer_id,
      COALESCE(tp.trainer_code, 'TRN-' || UPPER(SUBSTRING(pp.id::text, 1, 6))) AS trainer_code,
      pp.username,
      pp.display_name,
      pp.avatar_key,
      pp.avatar_url,
      COALESCE(tp.level, 1) AS level,
      fr.status,
      fr.created_at
    FROM public.friend_requests fr
    JOIN public.player_profiles pp ON pp.id = fr.sender_id
    LEFT JOIN public.trainer_progression tp ON tp.trainer_id = pp.id
    WHERE fr.recipient_id = v_uid AND fr.status = 'pending'
  ) t;

  SELECT COALESCE(jsonb_agg(row_to_json(t) ORDER BY t.created_at DESC), '[]'::jsonb)
  INTO v_outgoing
  FROM (
    SELECT
      fr.id AS request_id,
      fr.recipient_id AS trainer_id,
      COALESCE(tp.trainer_code, 'TRN-' || UPPER(SUBSTRING(pp.id::text, 1, 6))) AS trainer_code,
      pp.username,
      pp.display_name,
      pp.avatar_key,
      pp.avatar_url,
      COALESCE(tp.level, 1) AS level,
      fr.status,
      fr.created_at
    FROM public.friend_requests fr
    JOIN public.player_profiles pp ON pp.id = fr.recipient_id
    LEFT JOIN public.trainer_progression tp ON tp.trainer_id = pp.id
    WHERE fr.sender_id = v_uid AND fr.status = 'pending'
  ) t;

  SELECT COALESCE(jsonb_agg(row_to_json(t) ORDER BY t.created_at DESC), '[]'::jsonb)
  INTO v_invitations
  FROM (
    SELECT
      gi.id AS invitation_id,
      gi.sender_id,
      pp.username AS sender_username,
      pp.display_name AS sender_display_name,
      pp.avatar_key AS sender_avatar_key,
      pp.avatar_url AS sender_avatar_url,
      gi.game_mode,
      gi.room_id,
      gi.room_code,
      gi.status,
      gi.created_at
    FROM public.game_invitations gi
    JOIN public.player_profiles pp ON pp.id = gi.sender_id
    WHERE gi.recipient_id = v_uid AND gi.status = 'pending'
  ) t;

  RETURN jsonb_build_object(
    'friends', v_friends,
    'incoming_requests', v_incoming,
    'outgoing_requests', v_outgoing,
    'incoming_invitations', v_invitations
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 14. RPC: Send & Respond to Game Invitations
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.send_game_invitation(
  p_recipient_id UUID,
  p_game_mode TEXT,
  p_room_id UUID,
  p_room_code TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_mode TEXT := lower(trim(COALESCE(p_game_mode, '')));
  v_code TEXT := upper(trim(COALESCE(p_room_code, '')));
  v_inv public.game_invitations%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Sign in to send game invitations.';
  END IF;
  IF p_recipient_id IS NULL OR p_recipient_id = v_uid THEN
    RAISE EXCEPTION '[INVALID_TARGET] Cannot invite yourself.';
  END IF;
  IF v_mode NOT IN ('pokedraft', 'pokeauction', 'arena', 'scale') THEN
    RAISE EXCEPTION '[INVALID_MODE] Unsupported game mode: %', p_game_mode;
  END IF;
  IF char_length(v_code) < 2 THEN
    RAISE EXCEPTION '[INVALID_ROOM] A valid room code is required.';
  END IF;

  INSERT INTO public.game_invitations (sender_id, recipient_id, game_mode, room_id, room_code, status)
  VALUES (v_uid, p_recipient_id, v_mode, p_room_id, v_code, 'pending')
  RETURNING * INTO v_inv;

  RETURN jsonb_build_object(
    'invitation_id', v_inv.id,
    'game_mode', v_inv.game_mode,
    'room_id', v_inv.room_id,
    'room_code', v_inv.room_code,
    'status', v_inv.status
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.respond_game_invitation(
  p_invitation_id UUID,
  p_action TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_inv public.game_invitations%ROWTYPE;
  v_action TEXT := lower(trim(COALESCE(p_action, '')));
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Sign in to respond to invitations.';
  END IF;

  SELECT * INTO v_inv FROM public.game_invitations WHERE id = p_invitation_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION '[INVITATION_NOT_FOUND] Invitation not found.';
  END IF;
  IF v_inv.status <> 'pending' THEN
    RETURN jsonb_build_object(
      'invitation_id', v_inv.id,
      'status', v_inv.status,
      'game_mode', v_inv.game_mode,
      'room_id', v_inv.room_id,
      'room_code', v_inv.room_code
    );
  END IF;

  IF v_action IN ('accept', 'decline') THEN
    IF v_inv.recipient_id <> v_uid THEN
      RAISE EXCEPTION '[FORBIDDEN] Only the recipient can respond to this invitation.';
    END IF;
    UPDATE public.game_invitations
    SET status = CASE WHEN v_action = 'accept' THEN 'accepted' ELSE 'declined' END,
        responded_at = NOW()
    WHERE id = v_inv.id;
  ELSIF v_action = 'cancel' THEN
    IF v_inv.sender_id <> v_uid THEN
      RAISE EXCEPTION '[FORBIDDEN] Only the sender can cancel this invitation.';
    END IF;
    UPDATE public.game_invitations
    SET status = 'cancelled', responded_at = NOW()
    WHERE id = v_inv.id;
  ELSE
    RAISE EXCEPTION '[INVALID_ACTION] Unsupported action: %', p_action;
  END IF;

  RETURN jsonb_build_object(
    'invitation_id', v_inv.id,
    'status', CASE WHEN v_action = 'accept' THEN 'accepted' WHEN v_action = 'decline' THEN 'declined' ELSE 'cancelled' END,
    'game_mode', v_inv.game_mode,
    'room_id', v_inv.room_id,
    'room_code', v_inv.room_code
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 15. RPC: Upsert Trainer Presence
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.upsert_trainer_presence(
  p_status TEXT DEFAULT 'online',
  p_game_mode TEXT DEFAULT NULL,
  p_room_code TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_status TEXT := lower(trim(COALESCE(p_status, 'online')));
  v_mode TEXT := CASE WHEN p_game_mode IS NULL OR trim(p_game_mode) = '' THEN NULL ELSE lower(trim(p_game_mode)) END;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false);
  END IF;
  IF v_status NOT IN ('online', 'in_game', 'offline') THEN
    v_status := 'online';
  END IF;

  INSERT INTO public.trainer_presence (trainer_id, status, current_game_mode, room_code, last_seen_at)
  VALUES (v_uid, v_status, v_mode, p_room_code, NOW())
  ON CONFLICT (trainer_id) DO UPDATE
  SET status = EXCLUDED.status,
      current_game_mode = EXCLUDED.current_game_mode,
      room_code = EXCLUDED.room_code,
      last_seen_at = NOW();

  RETURN jsonb_build_object('ok', true, 'status', v_status, 'game_mode', v_mode);
END;
$$;

-- -----------------------------------------------------------------------------
-- 16. RPC: Server-Authoritative Community Leaderboard
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_community_leaderboard(
  p_category TEXT DEFAULT 'top_trainers',
  p_limit INTEGER DEFAULT 10
)
RETURNS TABLE (
  rank_pos BIGINT,
  trainer_id UUID,
  trainer_code TEXT,
  username TEXT,
  display_name TEXT,
  avatar_key TEXT,
  avatar_url TEXT,
  level INTEGER,
  wins INTEGER,
  matches_played INTEGER,
  win_rate NUMERIC,
  points BIGINT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cat TEXT := lower(trim(COALESCE(p_category, 'top_trainers')));
  v_limit INTEGER := GREATEST(1, LEAST(COALESCE(p_limit, 10), 25));
BEGIN
  RETURN QUERY
  WITH base AS (
    SELECT
      pp.id AS trainer_id,
      COALESCE(tp.trainer_code, 'TRN-' || UPPER(SUBSTRING(pp.id::text, 1, 6))) AS trainer_code,
      pp.username,
      pp.display_name,
      pp.avatar_key,
      pp.avatar_url,
      COALESCE(tp.level, 1) AS level,
      COALESCE(tp.wins, 0) AS wins,
      COALESCE(tp.matches_played, 0) AS matches_played,
      CASE
        WHEN COALESCE(tp.matches_played, 0) > 0
          THEN ROUND((COALESCE(tp.wins, 0)::numeric / tp.matches_played::numeric) * 100, 1)
        ELSE 0::numeric
      END AS win_rate,
      (COALESCE(tp.total_xp, 0) + (COALESCE(tp.wins, 0) * 50))::bigint AS points
    FROM public.player_profiles pp
    LEFT JOIN public.trainer_progression tp ON tp.trainer_id = pp.id
    WHERE pp.username IS NOT NULL OR COALESCE(tp.matches_played, 0) > 0 OR COALESCE(tp.total_xp, 0) > 0
  )
  SELECT
    ROW_NUMBER() OVER (
      ORDER BY
        CASE WHEN v_cat = 'highest_levels' THEN b.level ELSE 0 END DESC,
        CASE WHEN v_cat = 'battle_wins' THEN b.wins ELSE 0 END DESC,
        CASE WHEN v_cat = 'win_rate' THEN b.win_rate ELSE 0 END DESC,
        b.points DESC,
        b.level DESC,
        b.wins DESC
    ) AS rank_pos,
    b.trainer_id,
    b.trainer_code,
    b.username,
    b.display_name,
    b.avatar_key,
    b.avatar_url,
    b.level,
    b.wins,
    b.matches_played,
    b.win_rate,
    b.points
  FROM base b
  WHERE (v_cat <> 'win_rate' OR b.matches_played >= 1)
  LIMIT v_limit;
END;
$$;

-- -----------------------------------------------------------------------------
-- 17. RPC: Public Trainer Profile (Never exposes email or private records)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_public_trainer_profile(p_identifier TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_clean TEXT := trim(COALESCE(p_identifier, ''));
  v_target_id UUID;
  v_profile JSONB;
  v_badges JSONB := '[]'::jsonb;
  v_collection_count INTEGER := 0;
  v_is_friend BOOLEAN := FALSE;
  v_req_dir TEXT := NULL;
  v_req_id UUID := NULL;
BEGIN
  IF char_length(v_clean) < 1 THEN
    RETURN NULL;
  END IF;

  SELECT pp.id INTO v_target_id
  FROM public.player_profiles pp
  LEFT JOIN public.trainer_progression tp ON tp.trainer_id = pp.id
  WHERE pp.id::text = v_clean
     OR UPPER(COALESCE(tp.trainer_code, '')) = UPPER(v_clean)
     OR LOWER(COALESCE(pp.username, '')) = LOWER(v_clean)
  LIMIT 1;

  IF v_target_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT COUNT(*)::integer INTO v_collection_count
  FROM public.trainer_pokemon_collection
  WHERE trainer_id = v_target_id;

  IF v_uid IS NOT NULL AND v_uid <> v_target_id THEN
    v_is_friend := EXISTS (
      SELECT 1 FROM public.friendships
      WHERE user_low_id = LEAST(v_uid, v_target_id)
        AND user_high_id = GREATEST(v_uid, v_target_id)
    );
    SELECT
      CASE WHEN fr.sender_id = v_uid THEN 'outgoing' ELSE 'incoming' END,
      fr.id
    INTO v_req_dir, v_req_id
    FROM public.friend_requests fr
    WHERE fr.status = 'pending'
      AND ((fr.sender_id = v_uid AND fr.recipient_id = v_target_id)
        OR (fr.sender_id = v_target_id AND fr.recipient_id = v_uid))
    LIMIT 1;
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', ad.id,
    'name', ad.name,
    'description', ad.description,
    'condition_label', ad.condition_label,
    'tier', ad.tier,
    'unlocked', (ta.unlocked_at IS NOT NULL),
    'unlocked_at', ta.unlocked_at,
    'progress', COALESCE(ta.progress, 0),
    'target', ad.target
  ) ORDER BY ad.sort_order ASC), '[]'::jsonb)
  INTO v_badges
  FROM public.achievement_definitions ad
  LEFT JOIN public.trainer_achievements ta
    ON ta.achievement_id = ad.id AND ta.trainer_id = v_target_id;

  SELECT jsonb_build_object(
    'trainer_id', pp.id,
    'trainer_code', COALESCE(tp.trainer_code, 'TRN-' || UPPER(SUBSTRING(pp.id::text, 1, 6))),
    'username', pp.username,
    'display_name', pp.display_name,
    'avatar_key', pp.avatar_key,
    'avatar_url', pp.avatar_url,
    'created_at', pp.created_at,
    'level', COALESCE(tp.level, 1),
    'total_xp', COALESCE(tp.total_xp, 0),
    'rank_title', public.compute_trainer_rank_title(COALESCE(tp.level, 1)),
    'wins', COALESCE(tp.wins, 0),
    'losses', COALESCE(tp.losses, 0),
    'draws', COALESCE(tp.draws, 0),
    'matches_played', COALESCE(tp.matches_played, 0),
    'pokedraft_matches', COALESCE(tp.pokedraft_matches, 0),
    'pokeauction_wins', COALESCE(tp.pokeauction_wins, 0),
    'arena2d_matches', COALESCE(tp.arena2d_matches, 0),
    'collection_count', v_collection_count,
    'presence_status', CASE
      WHEN pr.last_seen_at IS NOT NULL AND pr.last_seen_at >= NOW() - INTERVAL '90 seconds'
        THEN COALESCE(pr.status, 'online')
      ELSE 'offline'
    END,
    'current_game_mode', CASE
      WHEN pr.last_seen_at IS NOT NULL AND pr.last_seen_at >= NOW() - INTERVAL '90 seconds' AND pr.status = 'in_game'
        THEN pr.current_game_mode
      ELSE NULL
    END,
    'is_self', (v_uid = v_target_id),
    'is_friend', v_is_friend,
    'request_direction', v_req_dir,
    'pending_request_id', v_req_id,
    'badges', v_badges
  ) INTO v_profile
  FROM public.player_profiles pp
  LEFT JOIN public.trainer_progression tp ON tp.trainer_id = pp.id
  LEFT JOIN public.trainer_presence pr ON pr.trainer_id = pp.id
  WHERE pp.id = v_target_id;

  RETURN v_profile;
END;
$$;

-- -----------------------------------------------------------------------------
-- 18. RPC: Submit Player Report
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.submit_player_report(
  p_target_trainer_id UUID,
  p_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Sign in to report a player.';
  END IF;
  IF p_target_trainer_id IS NULL OR p_target_trainer_id = v_uid THEN
    RAISE EXCEPTION '[INVALID_TARGET] Invalid report target.';
  END IF;
  INSERT INTO public.player_reports (reporter_id, reported_trainer_id, reason)
  VALUES (v_uid, p_target_trainer_id, left(trim(p_reason), 300));
  RETURN jsonb_build_object('reported', true);
END;
$$;

-- -----------------------------------------------------------------------------
-- 19. Grants & Realtime Publication
-- -----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.search_public_trainers(TEXT, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.search_public_trainers(TEXT, INTEGER) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.send_friend_request(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.send_friend_request(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.respond_friend_request(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.respond_friend_request(UUID, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.remove_friendship(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.remove_friendship(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.get_community_social_bundle() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_community_social_bundle() TO authenticated;

REVOKE ALL ON FUNCTION public.send_game_invitation(UUID, TEXT, UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.send_game_invitation(UUID, TEXT, UUID, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.respond_game_invitation(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.respond_game_invitation(UUID, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.upsert_trainer_presence(TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.upsert_trainer_presence(TEXT, TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.get_community_leaderboard(TEXT, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_community_leaderboard(TEXT, INTEGER) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.get_public_trainer_profile(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_trainer_profile(TEXT) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.submit_player_report(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_player_report(UUID, TEXT) TO authenticated;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.friend_requests;
EXCEPTION WHEN duplicate_object THEN NULL; WHEN undefined_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.friendships;
EXCEPTION WHEN duplicate_object THEN NULL; WHEN undefined_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.game_invitations;
EXCEPTION WHEN duplicate_object THEN NULL; WHEN undefined_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.trainer_presence;
EXCEPTION WHEN duplicate_object THEN NULL; WHEN undefined_object THEN NULL;
END $$;
