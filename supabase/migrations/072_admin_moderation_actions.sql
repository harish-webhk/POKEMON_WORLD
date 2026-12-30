-- =============================================================================
-- Migration 072: Full Admin Moderation Suite
-- Adds graduated moderation state on `public.player_profiles`, report triage
-- columns on `public.user_reports`, DB-level mute & ban enforcement triggers,
-- message context inspection RPC, admin moderation action RPC (with audit log),
-- and user warning acknowledgement RPC.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1) Moderation Columns on public.player_profiles
-- ---------------------------------------------------------------------------
ALTER TABLE public.player_profiles
  ADD COLUMN IF NOT EXISTS warning_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS moderation_notice TEXT,
  ADD COLUMN IF NOT EXISTS moderation_notice_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS chat_muted_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS is_banned BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS banned_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS ban_reason TEXT;

-- ---------------------------------------------------------------------------
-- 2) Report Triage Columns on public.user_reports
-- ---------------------------------------------------------------------------
ALTER TABLE public.user_reports
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'open',
  ADD COLUMN IF NOT EXISTS action_taken TEXT,
  ADD COLUMN IF NOT EXISTS admin_notes TEXT,
  ADD COLUMN IF NOT EXISTS resolved_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_user_reports_status'
  ) THEN
    ALTER TABLE public.user_reports
      ADD CONSTRAINT chk_user_reports_status
      CHECK (status IN ('open', 'resolved', 'dismissed'));
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_user_reports_status_created
  ON public.user_reports (status, created_at DESC);

-- ---------------------------------------------------------------------------
-- 3) Lock Moderation Columns in player_profiles RLS so users cannot self-unban
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Users can update own profile safely" ON public.player_profiles;
CREATE POLICY "Users can update own profile safely"
  ON public.player_profiles
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (
    auth.uid() = id
    AND is_admin = (SELECT p.is_admin FROM public.player_profiles p WHERE p.id = auth.uid())
    AND is_pro = (SELECT p.is_pro FROM public.player_profiles p WHERE p.id = auth.uid())
    AND is_banned = (SELECT p.is_banned FROM public.player_profiles p WHERE p.id = auth.uid())
    AND banned_until IS NOT DISTINCT FROM (SELECT p.banned_until FROM public.player_profiles p WHERE p.id = auth.uid())
    AND chat_muted_until IS NOT DISTINCT FROM (SELECT p.chat_muted_until FROM public.player_profiles p WHERE p.id = auth.uid())
    AND warning_count = (SELECT p.warning_count FROM public.player_profiles p WHERE p.id = auth.uid())
  );

-- ---------------------------------------------------------------------------
-- 4) Helper: Check if a user is currently banned or chat-muted
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_user_currently_banned(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.player_profiles pp
    WHERE pp.id = p_user_id
      AND (
        pp.is_banned = true
        OR (pp.banned_until IS NOT NULL AND pp.banned_until > now())
      )
  );
$$;

REVOKE ALL ON FUNCTION public.is_user_currently_banned(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_user_currently_banned(UUID) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 5) Upgrade Friends Chat Safety Trigger to Enforce Active Mutes & Bans
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enforce_friend_message_safety()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_last_created TIMESTAMPTZ;
  v_clean_body TEXT;
  v_muted_until TIMESTAMPTZ;
  v_is_banned BOOLEAN := false;
  v_banned_until TIMESTAMPTZ;
BEGIN
  IF NEW.sender_id = NEW.receiver_id THEN
    RAISE EXCEPTION 'Cannot send a message to yourself.' USING ERRCODE = '22023';
  END IF;

  -- Active Ban / Mute enforcement
  SELECT pp.is_banned, pp.banned_until, pp.chat_muted_until
    INTO v_is_banned, v_banned_until, v_muted_until
  FROM public.player_profiles pp
  WHERE pp.id = NEW.sender_id;

  IF COALESCE(v_is_banned, false) = true OR (v_banned_until IS NOT NULL AND v_banned_until > now()) THEN
    RAISE EXCEPTION 'Your account is suspended and cannot send messages.' USING ERRCODE = '42501';
  END IF;

  IF v_muted_until IS NOT NULL AND v_muted_until > now() THEN
    RAISE EXCEPTION 'You are muted from Friends Chat until %.', to_char(v_muted_until AT TIME ZONE 'UTC', 'Mon DD, HH24:MI "UTC"')
      USING ERRCODE = '42501';
  END IF;

  -- Block check in either direction
  IF EXISTS (
    SELECT 1
    FROM public.blocked_users b
    WHERE (b.blocker_id = NEW.sender_id AND b.blocked_id = NEW.receiver_id)
       OR (b.blocker_id = NEW.receiver_id AND b.blocked_id = NEW.sender_id)
  ) THEN
    RAISE EXCEPTION 'Cannot message this trainer because a block is active.' USING ERRCODE = '42501';
  END IF;

  -- Trim & enforce 1..300 characters on text messages
  v_clean_body := btrim(COALESCE(NEW.body, ''));
  IF char_length(v_clean_body) < 1 THEN
    RAISE EXCEPTION 'Message cannot be empty.' USING ERRCODE = '22023';
  END IF;
  IF COALESCE(NEW.message_type, 'text') = 'text' AND char_length(v_clean_body) > 300 THEN
    RAISE EXCEPTION 'Message exceeds the 300-character limit.' USING ERRCODE = '22001';
  END IF;
  NEW.body := v_clean_body;

  -- 2,000ms per-user cooldown
  SELECT fm.created_at
    INTO v_last_created
  FROM public.friend_messages fm
  WHERE fm.sender_id = NEW.sender_id
  ORDER BY fm.created_at DESC
  LIMIT 1;

  IF v_last_created IS NOT NULL AND (clock_timestamp() - v_last_created) < INTERVAL '2 seconds' THEN
    RAISE EXCEPTION 'Slow down — please wait 2 seconds between messages.' USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------------
-- 6) Upgrade admin_list_trainers to Include Moderation Status Columns
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_list_trainers(
  p_search TEXT DEFAULT '',
  p_limit INTEGER DEFAULT 25,
  p_offset INTEGER DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_search TEXT := lower(trim(COALESCE(p_search, '')));
  v_limit INTEGER := GREATEST(1, LEAST(COALESCE(p_limit, 25), 100));
  v_offset INTEGER := GREATEST(0, COALESCE(p_offset, 0));
  v_total_users BIGINT := 0;
  v_pro_users BIGINT := 0;
  v_gifted_users BIGINT := 0;
  v_total_filtered BIGINT := 0;
  v_trainers JSONB := '[]'::jsonb;
BEGIN
  IF NOT public.is_current_user_admin() THEN
    RAISE EXCEPTION 'Creator admin access required.';
  END IF;

  SELECT
    COUNT(*),
    COUNT(*) FILTER (WHERE is_pro = true OR is_admin = true),
    COUNT(*) FILTER (WHERE pro_source = 'gifted' AND is_pro = true)
  INTO v_total_users, v_pro_users, v_gifted_users
  FROM public.player_profiles;

  SELECT COUNT(*)
  INTO v_total_filtered
  FROM public.player_profiles pp
  LEFT JOIN auth.users u ON u.id = pp.id
  WHERE v_search = ''
     OR lower(COALESCE(pp.username, '')) LIKE '%' || v_search || '%'
     OR lower(COALESCE(pp.display_name, '')) LIKE '%' || v_search || '%'
     OR lower(COALESCE(u.email, pp.email, '')) LIKE '%' || v_search || '%';

  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb)
  INTO v_trainers
  FROM (
    SELECT
      pp.id,
      pp.username,
      pp.display_name,
      COALESCE(u.email, pp.email, '') AS email,
      pp.avatar_key,
      pp.avatar_url,
      pp.is_admin,
      (pp.is_pro OR pp.is_admin) AS is_pro,
      pp.pro_source,
      pp.pro_unlocked_at,
      pp.razorpay_payment_id,
      pp.warning_count,
      pp.chat_muted_until,
      pp.is_banned,
      pp.banned_until,
      pp.ban_reason,
      pp.created_at
    FROM public.player_profiles pp
    LEFT JOIN auth.users u ON u.id = pp.id
    WHERE v_search = ''
       OR lower(COALESCE(pp.username, '')) LIKE '%' || v_search || '%'
       OR lower(COALESCE(pp.display_name, '')) LIKE '%' || v_search || '%'
       OR lower(COALESCE(u.email, pp.email, '')) LIKE '%' || v_search || '%'
    ORDER BY pp.is_admin DESC, pp.created_at DESC
    LIMIT v_limit
    OFFSET v_offset
  ) t;

  RETURN jsonb_build_object(
    'total_users', v_total_users,
    'pro_users', v_pro_users,
    'gifted_users', v_gifted_users,
    'total_filtered', v_total_filtered,
    'trainers', v_trainers
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_trainers(TEXT, INTEGER, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_list_trainers(TEXT, INTEGER, INTEGER) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 7) Admin RPC: Inspect Reported Chat Message + Surrounding Thread Context
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_get_report_message_context_rpc(
  p_report_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_report public.user_reports;
  v_conv_key TEXT;
  v_anchor_ts TIMESTAMPTZ;
  v_messages JSONB := '[]'::jsonb;
BEGIN
  IF NOT public.is_current_user_admin() THEN
    RAISE EXCEPTION 'Creator admin access required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_report
  FROM public.user_reports
  WHERE id = p_report_id;

  IF v_report.id IS NULL THEN
    RAISE EXCEPTION 'Report not found.' USING ERRCODE = 'P0002';
  END IF;

  IF v_report.message_id IS NOT NULL THEN
    SELECT fm.conversation_key, fm.created_at
      INTO v_conv_key, v_anchor_ts
    FROM public.friend_messages fm
    WHERE fm.id = v_report.message_id;
  END IF;

  IF v_conv_key IS NULL THEN
    v_conv_key := CASE
      WHEN v_report.reporter_id::TEXT <= v_report.reported_user_id::TEXT
        THEN v_report.reporter_id::TEXT || ':' || v_report.reported_user_id::TEXT
      ELSE v_report.reported_user_id::TEXT || ':' || v_report.reporter_id::TEXT
    END;
    v_anchor_ts := v_report.created_at;
  END IF;

  SELECT COALESCE(jsonb_agg(row_to_json(m) ORDER BY m.created_at ASC), '[]'::jsonb)
    INTO v_messages
  FROM (
    SELECT
      fm.id,
      fm.sender_id,
      fm.receiver_id,
      fm.message_type,
      fm.body,
      fm.created_at,
      (fm.id = v_report.message_id) AS is_reported_message,
      COALESCE(pp.username, pp.display_name, LEFT(fm.sender_id::TEXT, 8)) AS sender_handle
    FROM public.friend_messages fm
    LEFT JOIN public.player_profiles pp ON pp.id = fm.sender_id
    WHERE fm.conversation_key = v_conv_key
      AND fm.created_at <= v_anchor_ts + INTERVAL '15 minutes'
    ORDER BY fm.created_at DESC
    LIMIT 12
  ) m;

  RETURN jsonb_build_object(
    'ok', true,
    'report_id', v_report.id,
    'conversation_key', v_conv_key,
    'messages', v_messages
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_report_message_context_rpc(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_get_report_message_context_rpc(UUID) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 8) Admin RPC: Take Graduated Moderation Action + Audit Log + Triage Report
--    Supported p_action values:
--      'dismiss' | 'warn' | 'mute_chat' | 'unmute_chat' | 'suspend' | 'ban' | 'unban'
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_take_moderation_action_rpc(
  p_target_user_id UUID,
  p_action TEXT,
  p_reason TEXT DEFAULT '',
  p_duration_hours INTEGER DEFAULT 24,
  p_report_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_target_is_admin BOOLEAN := false;
  v_clean_reason TEXT := LEFT(btrim(COALESCE(p_reason, '')), 400);
  v_hours INTEGER := GREATEST(1, LEAST(COALESCE(p_duration_hours, 24), 8760));
  v_until TIMESTAMPTZ := now() + make_interval(hours => v_hours);
  v_action_label TEXT := p_action;
BEGIN
  IF NOT public.is_current_user_admin() THEN
    RAISE EXCEPTION 'Creator admin access required.' USING ERRCODE = '42501';
  END IF;

  IF p_action NOT IN ('dismiss', 'warn', 'mute_chat', 'unmute_chat', 'suspend', 'ban', 'unban') THEN
    RAISE EXCEPTION 'Unsupported moderation action: %', p_action USING ERRCODE = '22023';
  END IF;

  IF p_action <> 'dismiss' THEN
    SELECT COALESCE(is_admin, false) INTO v_target_is_admin
    FROM public.player_profiles
    WHERE id = p_target_user_id;

    IF v_target_is_admin THEN
      RAISE EXCEPTION 'Cannot apply moderation penalties to an Owner/Admin account.' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF p_action = 'warn' THEN
    v_action_label := 'warned';
    UPDATE public.player_profiles
    SET warning_count = COALESCE(warning_count, 0) + 1,
        moderation_notice = COALESCE(NULLIF(v_clean_reason, ''), 'Please follow the Pokémon Legends Community Rules. Repeated violations may result in a mute or suspension.'),
        moderation_notice_at = now()
    WHERE id = p_target_user_id;

  ELSIF p_action = 'mute_chat' THEN
    v_action_label := format('muted_%sh', v_hours);
    UPDATE public.player_profiles
    SET chat_muted_until = v_until,
        moderation_notice = COALESCE(NULLIF(v_clean_reason, ''), format('Your Friends Chat access has been muted for %s hours for violating Community Rules.', v_hours)),
        moderation_notice_at = now()
    WHERE id = p_target_user_id;

  ELSIF p_action = 'unmute_chat' THEN
    v_action_label := 'unmuted';
    UPDATE public.player_profiles
    SET chat_muted_until = NULL
    WHERE id = p_target_user_id;

  ELSIF p_action = 'suspend' THEN
    v_action_label := format('suspended_%sh', v_hours);
    UPDATE public.player_profiles
    SET is_banned = false,
        banned_until = v_until,
        ban_reason = COALESCE(NULLIF(v_clean_reason, ''), format('Temporarily suspended for %s hours due to a Community Rules violation.', v_hours))
    WHERE id = p_target_user_id;

  ELSIF p_action = 'ban' THEN
    v_action_label := 'banned_permanent';
    UPDATE public.player_profiles
    SET is_banned = true,
        banned_until = NULL,
        ban_reason = COALESCE(NULLIF(v_clean_reason, ''), 'Account permanently suspended for severe or repeated Community Rules violations.')
    WHERE id = p_target_user_id;

  ELSIF p_action = 'unban' THEN
    v_action_label := 'unbanned';
    UPDATE public.player_profiles
    SET is_banned = false,
        banned_until = NULL,
        ban_reason = NULL
    WHERE id = p_target_user_id;

  ELSIF p_action = 'dismiss' THEN
    v_action_label := 'dismissed';
  END IF;

  -- Update linked report triage status if p_report_id provided
  IF p_report_id IS NOT NULL THEN
    UPDATE public.user_reports
    SET status = CASE WHEN p_action = 'dismiss' THEN 'dismissed' ELSE 'resolved' END,
        action_taken = v_action_label,
        admin_notes = NULLIF(v_clean_reason, ''),
        resolved_by = v_admin_id,
        resolved_at = now()
    WHERE id = p_report_id;
  END IF;

  -- Record immutable admin audit log entry
  IF p_target_user_id IS NOT NULL AND to_regclass('public.admin_audit_log') IS NOT NULL THEN
    INSERT INTO public.admin_audit_log (admin_user_id, target_user_id, action, details)
    VALUES (
      v_admin_id,
      p_target_user_id,
      'moderation_' || v_action_label,
      jsonb_build_object(
        'action', p_action,
        'duration_hours', CASE WHEN p_action IN ('mute_chat', 'suspend') THEN v_hours ELSE NULL END,
        'reason', v_clean_reason,
        'report_id', p_report_id
      )
    );
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'action_taken', v_action_label,
    'until', CASE WHEN p_action IN ('mute_chat', 'suspend') THEN v_until ELSE NULL END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_take_moderation_action_rpc(UUID, TEXT, TEXT, INTEGER, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_take_moderation_action_rpc(UUID, TEXT, TEXT, INTEGER, UUID) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 9) User RPC: Acknowledge & Dismiss Warning Banner (cannot touch bans/mutes)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.acknowledge_moderation_notice_rpc()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RETURN false;
  END IF;

  UPDATE public.player_profiles
  SET moderation_notice = NULL
  WHERE id = v_uid;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.acknowledge_moderation_notice_rpc() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.acknowledge_moderation_notice_rpc() TO authenticated, service_role;
