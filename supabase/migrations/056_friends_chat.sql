-- =============================================================================
-- Pokémon Legends — Migration 056:
-- Real-Time 1-on-1 Friends Chat (WhatsApp-Style DMs via Supabase Realtime)
-- Strictly Friends-Only (public.friendships), Zero Global Chat, Free-Tier Safe.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Accepted-Friends Helper Function (O(1) lookup against public.friendships)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.are_accepted_friends(u1 UUID, u2 UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    u1 IS NOT NULL
    AND u2 IS NOT NULL
    AND u1 <> u2
    AND EXISTS (
      SELECT 1
      FROM public.friendships f
      WHERE f.user_low_id = LEAST(u1, u2)
        AND f.user_high_id = GREATEST(u1, u2)
    );
$$;

REVOKE ALL ON FUNCTION public.are_accepted_friends(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.are_accepted_friends(UUID, UUID) TO authenticated;

-- -----------------------------------------------------------------------------
-- 2. Friends 1-on-1 Direct Messages Table
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.friend_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_key TEXT NOT NULL,
  sender_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  receiver_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  message_type TEXT NOT NULL DEFAULT 'text'
    CHECK (message_type IN ('text', 'room_invite')),
  body TEXT NOT NULL DEFAULT ''
    CHECK (char_length(body) <= 1000),
  invite_payload JSONB NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  read_at TIMESTAMPTZ NULL,
  CONSTRAINT chk_friend_messages_not_self CHECK (sender_id <> receiver_id),
  CONSTRAINT chk_friend_messages_nonempty CHECK (
    (message_type = 'text' AND char_length(trim(body)) BETWEEN 1 AND 1000)
    OR (message_type = 'room_invite' AND invite_payload IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_friend_messages_conv_time
  ON public.friend_messages (conversation_key, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_friend_messages_unread
  ON public.friend_messages (receiver_id, sender_id)
  WHERE read_at IS NULL;

-- Enforce deterministic conversation_key on INSERT so clients cannot spoof pairs
CREATE OR REPLACE FUNCTION public.friend_messages_normalize_key()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.conversation_key :=
    LEAST(NEW.sender_id::text, NEW.receiver_id::text)
    || ':' ||
    GREATEST(NEW.sender_id::text, NEW.receiver_id::text);
  NEW.body := COALESCE(NEW.body, '');
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_friend_messages_normalize_key ON public.friend_messages;
CREATE TRIGGER trg_friend_messages_normalize_key
  BEFORE INSERT ON public.friend_messages
  FOR EACH ROW
  EXECUTE FUNCTION public.friend_messages_normalize_key();

-- Column-guard trigger on UPDATE: only receiver's read_at may be mutated
CREATE OR REPLACE FUNCTION public.friend_messages_guard_update()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.id <> OLD.id
     OR NEW.conversation_key <> OLD.conversation_key
     OR NEW.sender_id <> OLD.sender_id
     OR NEW.receiver_id <> OLD.receiver_id
     OR NEW.message_type <> OLD.message_type
     OR NEW.body <> OLD.body
     OR NEW.invite_payload IS DISTINCT FROM OLD.invite_payload
     OR NEW.created_at <> OLD.created_at
  THEN
    RAISE EXCEPTION 'Only read_at can be updated on friend_messages.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_friend_messages_guard_update ON public.friend_messages;
CREATE TRIGGER trg_friend_messages_guard_update
  BEFORE UPDATE ON public.friend_messages
  FOR EACH ROW
  EXECUTE FUNCTION public.friend_messages_guard_update();

-- -----------------------------------------------------------------------------
-- 3. Row Level Security — Strictly Accepted Friends Only
-- -----------------------------------------------------------------------------
ALTER TABLE public.friend_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "friend_messages_select_friends_only" ON public.friend_messages;
CREATE POLICY "friend_messages_select_friends_only"
  ON public.friend_messages
  FOR SELECT
  TO authenticated
  USING (
    auth.uid() IN (sender_id, receiver_id)
    AND public.are_accepted_friends(sender_id, receiver_id)
  );

DROP POLICY IF EXISTS "friend_messages_insert_friends_only" ON public.friend_messages;
CREATE POLICY "friend_messages_insert_friends_only"
  ON public.friend_messages
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = sender_id
    AND sender_id <> receiver_id
    AND public.are_accepted_friends(sender_id, receiver_id)
  );

DROP POLICY IF EXISTS "friend_messages_update_read_at_receiver_only" ON public.friend_messages;
CREATE POLICY "friend_messages_update_read_at_receiver_only"
  ON public.friend_messages
  FOR UPDATE
  TO authenticated
  USING (
    auth.uid() = receiver_id
    AND public.are_accepted_friends(sender_id, receiver_id)
  )
  WITH CHECK (
    auth.uid() = receiver_id
    AND public.are_accepted_friends(sender_id, receiver_id)
  );

-- -----------------------------------------------------------------------------
-- 4. RPC Helpers (Single-Round-Trip Mark Read & Conversations Summary)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.mark_conversation_read(p_friend_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_updated INTEGER := 0;
BEGIN
  IF v_uid IS NULL OR p_friend_id IS NULL OR v_uid = p_friend_id THEN
    RETURN 0;
  END IF;

  IF NOT public.are_accepted_friends(v_uid, p_friend_id) THEN
    RETURN 0;
  END IF;

  UPDATE public.friend_messages
  SET read_at = NOW()
  WHERE receiver_id = v_uid
    AND sender_id = p_friend_id
    AND read_at IS NULL;

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.mark_conversation_read(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mark_conversation_read(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_friend_conversations_summary()
RETURNS TABLE (
  friend_id UUID,
  conversation_key TEXT,
  last_message_id UUID,
  last_message_type TEXT,
  last_message_body TEXT,
  last_invite_payload JSONB,
  last_sender_id UUID,
  last_created_at TIMESTAMPTZ,
  unread_count INTEGER
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  WITH my_friends AS (
    SELECT
      CASE WHEN f.user_low_id = auth.uid() THEN f.user_high_id ELSE f.user_low_id END AS fid,
      LEAST(f.user_low_id::text, f.user_high_id::text) || ':' || GREATEST(f.user_low_id::text, f.user_high_id::text) AS conv_key
    FROM public.friendships f
    WHERE f.user_low_id = auth.uid() OR f.user_high_id = auth.uid()
  ),
  latest_msg AS (
    SELECT DISTINCT ON (m.conversation_key)
      m.conversation_key,
      m.id,
      m.message_type,
      m.body,
      m.invite_payload,
      m.sender_id,
      m.created_at
    FROM public.friend_messages m
    INNER JOIN my_friends mf ON mf.conv_key = m.conversation_key
    ORDER BY m.conversation_key, m.created_at DESC
  ),
  unread_counts AS (
    SELECT
      m.sender_id AS fid,
      COUNT(*)::INTEGER AS cnt
    FROM public.friend_messages m
    WHERE m.receiver_id = auth.uid()
      AND m.read_at IS NULL
    GROUP BY m.sender_id
  )
  SELECT
    mf.fid AS friend_id,
    mf.conv_key AS conversation_key,
    lm.id AS last_message_id,
    lm.message_type AS last_message_type,
    lm.body AS last_message_body,
    lm.invite_payload AS last_invite_payload,
    lm.sender_id AS last_sender_id,
    lm.created_at AS last_created_at,
    COALESCE(uc.cnt, 0)::INTEGER AS unread_count
  FROM my_friends mf
  LEFT JOIN latest_msg lm ON lm.conversation_key = mf.conv_key
  LEFT JOIN unread_counts uc ON uc.fid = mf.fid
  ORDER BY lm.created_at DESC NULLS LAST;
$$;

REVOKE ALL ON FUNCTION public.get_friend_conversations_summary() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_friend_conversations_summary() TO authenticated;

-- -----------------------------------------------------------------------------
-- 5. Enable Supabase Realtime Publication + Scoped Private Broadcast Guard
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.friend_messages;
EXCEPTION
  WHEN duplicate_object THEN NULL;
  WHEN undefined_object THEN NULL;
END $$;

-- Best-effort private Realtime broadcast authorization when realtime.messages exists
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'realtime' AND table_name = 'messages'
  ) THEN
    EXECUTE 'DROP POLICY IF EXISTS "friends_dm_broadcast_select" ON realtime.messages';
    EXECUTE $p$
      CREATE POLICY "friends_dm_broadcast_select"
        ON realtime.messages
        FOR SELECT
        TO authenticated
        USING (
          realtime.topic() LIKE 'friends-dm:%'
          AND POSITION(auth.uid()::text IN realtime.topic()) > 0
        )
    $p$;
    EXECUTE 'DROP POLICY IF EXISTS "friends_dm_broadcast_insert" ON realtime.messages';
    EXECUTE $p$
      CREATE POLICY "friends_dm_broadcast_insert"
        ON realtime.messages
        FOR INSERT
        TO authenticated
        WITH CHECK (
          realtime.topic() LIKE 'friends-dm:%'
          AND POSITION(auth.uid()::text IN realtime.topic()) > 0
        )
    $p$;
  END IF;
EXCEPTION
  WHEN OTHERS THEN NULL;
END $$;
