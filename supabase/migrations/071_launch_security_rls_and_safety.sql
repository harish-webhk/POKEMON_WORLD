-- =============================================================================
-- Migration 071: Launch-Readiness Security — RLS Hardening, Anti-Cheat Economy
-- RPCs, Friends Chat Rate-Limiting / Blocking / Reporting, Feedback Submissions,
-- and Privacy-First Mode Analytics.
--
-- Targets the REAL production tables in Pokémon Legends (`player_profiles`,
-- `caught_pokemon`, `trainer_catch_inventory`, `trainer_pokecoin_wallets`,
-- `pokepack_openings`, `pokeexchange_gts_listings`, `auction_bids`,
-- `friend_messages`, `gauntlet_runs`, `pokegrid_daily_results`,
-- `trainer_daily_missions`, etc.) with safe idempotent guards.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 0) Non-recursive Admin Helper (SECURITY DEFINER, pinned search_path)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_current_user_admin()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.player_profiles pp
    WHERE pp.id = auth.uid()
      AND pp.is_admin = true
  );
$$;

REVOKE ALL ON FUNCTION public.is_current_user_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_current_user_admin() TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 1) Ensure RLS is Enabled Across ALL User-Owned & Gameplay Tables
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  tbl TEXT;
  user_tables TEXT[] := ARRAY[
    'player_profiles',
    'caught_pokemon',
    'trainer_catch_inventory',
    'trainer_pokecoin_wallets',
    'trainer_progression',
    'trainer_daily_missions',
    'trainer_weekly_challenges',
    'trainer_milestone_rewards',
    'trainer_achievements',
    'trainer_pokemon_collection',
    'pokepack_openings',
    'player_card_collection',
    'pokepack_transactions',
    'pokepack_card_listings',
    'pokeexchange_gts_listings',
    'pokeexchange_history',
    'pokeexchange_notifications',
    'pokeexchange_rooms',
    'auction_bids',
    'auction_sealed_bids',
    'player_wallets',
    'wallet_transactions',
    'friend_messages',
    'friendships',
    'friend_requests',
    'gauntlet_runs',
    'pokegrid_daily_results',
    'pokequiz_results',
    'donations'
  ];
BEGIN
  FOREACH tbl IN ARRAY user_tables LOOP
    IF to_regclass('public.' || tbl) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
    END IF;
  END LOOP;
END
$$;

-- ---------------------------------------------------------------------------
-- 2) Lock Down Economy Tables Against Direct Client-Side DevTools Tampering
--    Users may SELECT only their own wallet & bag; mutations MUST run through
--    SECURITY DEFINER RPCs below (preventing negative balances & coin spoofing).
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.trainer_pokecoin_wallets') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Users can update own wallet" ON public.trainer_pokecoin_wallets;
    DROP POLICY IF EXISTS "Users can insert own wallet" ON public.trainer_pokecoin_wallets;
    DROP POLICY IF EXISTS "Users can delete own wallet" ON public.trainer_pokecoin_wallets;
    DROP POLICY IF EXISTS "Owner read pokecoin wallet" ON public.trainer_pokecoin_wallets;
    CREATE POLICY "Owner read pokecoin wallet"
      ON public.trainer_pokecoin_wallets
      FOR SELECT
      TO authenticated
      USING (auth.uid() = user_id);
  END IF;

  IF to_regclass('public.trainer_catch_inventory') IS NOT NULL THEN
    -- Replace permissive FOR ALL policy with strict read-only owner SELECT.
    -- All decrements / grants run via SECURITY DEFINER RPCs below.
    DROP POLICY IF EXISTS "Users can manage own catch inventory" ON public.trainer_catch_inventory;
    DROP POLICY IF EXISTS "Owner read catch inventory" ON public.trainer_catch_inventory;
    CREATE POLICY "Owner read catch inventory"
      ON public.trainer_catch_inventory
      FOR SELECT
      TO authenticated
      USING (auth.uid() = user_id);
  END IF;

  -- Harden player_profiles so users cannot escalate their own is_admin/is_pro flags
  IF to_regclass('public.player_profiles') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Users can update own profile safely" ON public.player_profiles;
    DROP POLICY IF EXISTS "Users can update own profile" ON public.player_profiles;
    CREATE POLICY "Users can update own profile safely"
      ON public.player_profiles
      FOR UPDATE
      TO authenticated
      USING (auth.uid() = id)
      WITH CHECK (
        auth.uid() = id
        AND is_admin = (SELECT p.is_admin FROM public.player_profiles p WHERE p.id = auth.uid())
        AND is_pro = (SELECT p.is_pro FROM public.player_profiles p WHERE p.id = auth.uid())
      );
  END IF;
END
$$;

-- ---------------------------------------------------------------------------
-- 3) Moderation Tables: public.blocked_users & public.user_reports
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.blocked_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  blocker_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  blocked_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_blocked_users_not_self CHECK (blocker_id <> blocked_id),
  CONSTRAINT uq_blocked_users_pair UNIQUE (blocker_id, blocked_id)
);

CREATE INDEX IF NOT EXISTS idx_blocked_users_blocker ON public.blocked_users (blocker_id);
CREATE INDEX IF NOT EXISTS idx_blocked_users_blocked ON public.blocked_users (blocked_id);

ALTER TABLE public.blocked_users ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "blocked_users_select_own" ON public.blocked_users;
CREATE POLICY "blocked_users_select_own"
  ON public.blocked_users
  FOR SELECT
  TO authenticated
  USING (auth.uid() = blocker_id);

DROP POLICY IF EXISTS "blocked_users_insert_own" ON public.blocked_users;
CREATE POLICY "blocked_users_insert_own"
  ON public.blocked_users
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = blocker_id AND blocker_id <> blocked_id);

DROP POLICY IF EXISTS "blocked_users_delete_own" ON public.blocked_users;
CREATE POLICY "blocked_users_delete_own"
  ON public.blocked_users
  FOR DELETE
  TO authenticated
  USING (auth.uid() = blocker_id);

CREATE TABLE IF NOT EXISTS public.user_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reported_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  message_id UUID,
  reason TEXT NOT NULL CHECK (reason IN ('Spam', 'Harassment', 'Cheating/Exploit', 'Other')),
  details TEXT CHECK (details IS NULL OR char_length(details) <= 500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_user_reports_not_self CHECK (reporter_id <> reported_user_id)
);

CREATE INDEX IF NOT EXISTS idx_user_reports_created ON public.user_reports (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_reports_reported ON public.user_reports (reported_user_id);

ALTER TABLE public.user_reports ENABLE ROW LEVEL SECURITY;

-- Insert-only for authenticated users; admin-read only
DROP POLICY IF EXISTS "user_reports_insert_auth" ON public.user_reports;
CREATE POLICY "user_reports_insert_auth"
  ON public.user_reports
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = reporter_id AND reporter_id <> reported_user_id);

DROP POLICY IF EXISTS "user_reports_select_admin" ON public.user_reports;
CREATE POLICY "user_reports_select_admin"
  ON public.user_reports
  FOR SELECT
  TO authenticated
  USING (public.is_current_user_admin());

-- ---------------------------------------------------------------------------
-- 4) Friends Chat DB-Level Rate Limiting (2,000ms), Length Cap (1..300) & Block Check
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
BEGIN
  IF NEW.sender_id = NEW.receiver_id THEN
    RAISE EXCEPTION 'Cannot send a message to yourself.' USING ERRCODE = '22023';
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

DO $$
BEGIN
  IF to_regclass('public.friend_messages') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_enforce_friend_message_safety ON public.friend_messages;
    CREATE TRIGGER trg_enforce_friend_message_safety
      BEFORE INSERT ON public.friend_messages
      FOR EACH ROW
      EXECUTE FUNCTION public.enforce_friend_message_safety();
  END IF;
END
$$;

-- ---------------------------------------------------------------------------
-- 5) Server-Side Anti-Cheat Economy RPCs (Clamped Rewards + Atomic Bag Spend)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cross_mode_reward_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  source TEXT NOT NULL,
  coins_granted INTEGER NOT NULL DEFAULT 0,
  items_granted JSONB NOT NULL DEFAULT '{}'::jsonb,
  utc_day DATE NOT NULL DEFAULT (now() AT TIME ZONE 'UTC')::DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cross_mode_reward_audit_user_day
  ON public.cross_mode_reward_audit (user_id, utc_day, created_at DESC);

ALTER TABLE public.cross_mode_reward_audit ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "cross_mode_reward_audit_select_own" ON public.cross_mode_reward_audit;
CREATE POLICY "cross_mode_reward_audit_select_own"
  ON public.cross_mode_reward_audit
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.award_cross_mode_reward_rpc(
  p_source TEXT,
  p_coins INTEGER DEFAULT 0,
  p_items JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_utc_day DATE := (now() AT TIME ZONE 'UTC')::DATE;
  v_last_ts TIMESTAMPTZ;
  v_daily_coins INTEGER := 0;
  v_clamped_coins INTEGER := GREATEST(0, LEAST(300, COALESCE(p_coins, 0)));
  v_remaining_cap INTEGER;
  v_add_poke INTEGER := GREATEST(0, LEAST(5, COALESCE((p_items->>'poke-ball')::INTEGER, 0)));
  v_add_great INTEGER := GREATEST(0, LEAST(5, COALESCE((p_items->>'great-ball')::INTEGER, 0)));
  v_add_ultra INTEGER := GREATEST(0, LEAST(3, COALESCE((p_items->>'ultra-ball')::INTEGER, 0)));
  v_add_razz INTEGER := GREATEST(0, LEAST(5, COALESCE((p_items->>'razz-berry')::INTEGER, 0)));
  v_add_nanab INTEGER := GREATEST(0, LEAST(5, COALESCE((p_items->>'nanab-berry')::INTEGER, 0)));
  v_new_balance INTEGER := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  -- Per-user 2-second anti-spam cooldown
  SELECT created_at INTO v_last_ts
  FROM public.cross_mode_reward_audit
  WHERE user_id = v_uid
  ORDER BY created_at DESC
  LIMIT 1;

  IF v_last_ts IS NOT NULL AND (clock_timestamp() - v_last_ts) < INTERVAL '2 seconds' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'cooldown');
  END IF;

  -- Daily coin cap (2,500 PokéCoins per UTC day)
  SELECT COALESCE(SUM(coins_granted), 0)
    INTO v_daily_coins
  FROM public.cross_mode_reward_audit
  WHERE user_id = v_uid
    AND utc_day = v_utc_day;

  v_remaining_cap := GREATEST(0, 2500 - v_daily_coins);
  v_clamped_coins := LEAST(v_clamped_coins, v_remaining_cap);

  -- Atomic coin credit
  IF v_clamped_coins > 0 AND to_regclass('public.trainer_pokecoin_wallets') IS NOT NULL THEN
    INSERT INTO public.trainer_pokecoin_wallets (user_id, pokecoins, updated_at)
    VALUES (v_uid, 2450 + v_clamped_coins, now())
    ON CONFLICT (user_id) DO UPDATE
      SET pokecoins = public.trainer_pokecoin_wallets.pokecoins + v_clamped_coins,
          updated_at = now()
    RETURNING pokecoins INTO v_new_balance;
  END IF;

  -- Atomic Trainer Bag item drop
  IF (v_add_poke + v_add_great + v_add_ultra + v_add_razz + v_add_nanab) > 0
     AND to_regclass('public.trainer_catch_inventory') IS NOT NULL THEN
    INSERT INTO public.trainer_catch_inventory (
      user_id, poke_balls, great_balls, ultra_balls, razz_berries, nanab_berries, updated_at
    )
    VALUES (
      v_uid,
      25 + v_add_poke,
      10 + v_add_great,
      5 + v_add_ultra,
      6 + v_add_razz,
      4 + v_add_nanab,
      now()
    )
    ON CONFLICT (user_id) DO UPDATE
      SET poke_balls = public.trainer_catch_inventory.poke_balls + v_add_poke,
          great_balls = public.trainer_catch_inventory.great_balls + v_add_great,
          ultra_balls = public.trainer_catch_inventory.ultra_balls + v_add_ultra,
          razz_berries = public.trainer_catch_inventory.razz_berries + v_add_razz,
          nanab_berries = public.trainer_catch_inventory.nanab_berries + v_add_nanab,
          updated_at = now();
  END IF;

  INSERT INTO public.cross_mode_reward_audit (user_id, source, coins_granted, items_granted, utc_day)
  VALUES (
    v_uid,
    LEFT(COALESCE(p_source, 'unknown'), 40),
    v_clamped_coins,
    jsonb_build_object(
      'poke-ball', v_add_poke,
      'great-ball', v_add_great,
      'ultra-ball', v_add_ultra,
      'razz-berry', v_add_razz,
      'nanab-berry', v_add_nanab
    ),
    v_utc_day
  );

  RETURN jsonb_build_object(
    'ok', true,
    'coins_granted', v_clamped_coins,
    'pokecoins', v_new_balance
  );
END;
$$;

REVOKE ALL ON FUNCTION public.award_cross_mode_reward_rpc(TEXT, INTEGER, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.award_cross_mode_reward_rpc(TEXT, INTEGER, JSONB) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.consume_trainer_bag_item_rpc(
  p_item_id TEXT,
  p_qty INTEGER DEFAULT 1
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_qty INTEGER := GREATEST(1, LEAST(10, COALESCE(p_qty, 1)));
  v_row public.trainer_catch_inventory;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.trainer_catch_inventory (user_id)
  VALUES (v_uid)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_row
  FROM public.trainer_catch_inventory
  WHERE user_id = v_uid
  FOR UPDATE;

  IF p_item_id = 'poke-ball' THEN
    IF v_row.poke_balls < v_qty THEN RETURN jsonb_build_object('ok', false, 'reason', 'insufficient'); END IF;
    UPDATE public.trainer_catch_inventory SET poke_balls = poke_balls - v_qty, updated_at = now() WHERE user_id = v_uid;
  ELSIF p_item_id = 'great-ball' THEN
    IF v_row.great_balls < v_qty THEN RETURN jsonb_build_object('ok', false, 'reason', 'insufficient'); END IF;
    UPDATE public.trainer_catch_inventory SET great_balls = great_balls - v_qty, updated_at = now() WHERE user_id = v_uid;
  ELSIF p_item_id = 'ultra-ball' THEN
    IF v_row.ultra_balls < v_qty THEN RETURN jsonb_build_object('ok', false, 'reason', 'insufficient'); END IF;
    UPDATE public.trainer_catch_inventory SET ultra_balls = ultra_balls - v_qty, updated_at = now() WHERE user_id = v_uid;
  ELSIF p_item_id = 'razz-berry' THEN
    IF v_row.razz_berries < v_qty THEN RETURN jsonb_build_object('ok', false, 'reason', 'insufficient'); END IF;
    UPDATE public.trainer_catch_inventory SET razz_berries = razz_berries - v_qty, updated_at = now() WHERE user_id = v_uid;
  ELSIF p_item_id = 'nanab-berry' THEN
    IF v_row.nanab_berries < v_qty THEN RETURN jsonb_build_object('ok', false, 'reason', 'insufficient'); END IF;
    UPDATE public.trainer_catch_inventory SET nanab_berries = nanab_berries - v_qty, updated_at = now() WHERE user_id = v_uid;
  ELSE
    RETURN jsonb_build_object('ok', true, 'passthrough', true);
  END IF;

  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.consume_trainer_bag_item_rpc(TEXT, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.consume_trainer_bag_item_rpc(TEXT, INTEGER) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 6) Feedback & Bug Report Submissions (`public.feedback_submissions`)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.feedback_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  category TEXT NOT NULL CHECK (category IN ('Bug', 'Balance', 'Feature Idea', 'Account/Data Request')),
  route_path TEXT NOT NULL DEFAULT '/',
  description TEXT NOT NULL CHECK (char_length(btrim(description)) BETWEEN 5 AND 1500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_feedback_submissions_created
  ON public.feedback_submissions (created_at DESC);

ALTER TABLE public.feedback_submissions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "feedback_submissions_select_admin" ON public.feedback_submissions;
CREATE POLICY "feedback_submissions_select_admin"
  ON public.feedback_submissions
  FOR SELECT
  TO authenticated
  USING (public.is_current_user_admin());

CREATE OR REPLACE FUNCTION public.submit_feedback_rpc(
  p_category TEXT,
  p_route_path TEXT DEFAULT '/',
  p_description TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_clean_desc TEXT := btrim(COALESCE(p_description, ''));
  v_clean_route TEXT := LEFT(COALESCE(NULLIF(btrim(p_route_path), ''), '/'), 200);
  v_last_ts TIMESTAMPTZ;
  v_id UUID;
BEGIN
  IF p_category NOT IN ('Bug', 'Balance', 'Feature Idea', 'Account/Data Request') THEN
    RAISE EXCEPTION 'Invalid feedback category.' USING ERRCODE = '22023';
  END IF;
  IF char_length(v_clean_desc) < 5 OR char_length(v_clean_desc) > 1500 THEN
    RAISE EXCEPTION 'Please provide between 5 and 1500 characters.' USING ERRCODE = '22023';
  END IF;

  IF v_uid IS NOT NULL THEN
    SELECT created_at INTO v_last_ts
    FROM public.feedback_submissions
    WHERE user_id = v_uid
    ORDER BY created_at DESC
    LIMIT 1;
    IF v_last_ts IS NOT NULL AND (clock_timestamp() - v_last_ts) < INTERVAL '60 seconds' THEN
      RAISE EXCEPTION 'Please wait 1 minute before submitting another report.' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  INSERT INTO public.feedback_submissions (user_id, category, route_path, description)
  VALUES (v_uid, p_category, v_clean_route, v_clean_desc)
  RETURNING id INTO v_id;

  RETURN jsonb_build_object('ok', true, 'id', v_id);
END;
$$;

REVOKE ALL ON FUNCTION public.submit_feedback_rpc(TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_feedback_rpc(TEXT, TEXT, TEXT) TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 7) Privacy-Friendly Anonymous Mode Analytics (`public.mode_analytics`)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.mode_analytics (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_name TEXT NOT NULL CHECK (event_name IN ('mode_opened', 'pack_opened', 'catch_completed', 'battle_finished')),
  mode_id TEXT NOT NULL CHECK (char_length(mode_id) BETWEEN 1 AND 64),
  utc_day DATE NOT NULL DEFAULT (now() AT TIME ZONE 'UTC')::DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mode_analytics_day_mode
  ON public.mode_analytics (utc_day DESC, mode_id, event_name);

ALTER TABLE public.mode_analytics ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "mode_analytics_select_admin" ON public.mode_analytics;
CREATE POLICY "mode_analytics_select_admin"
  ON public.mode_analytics
  FOR SELECT
  TO authenticated
  USING (public.is_current_user_admin());

CREATE OR REPLACE FUNCTION public.track_mode_event_rpc(
  p_event_name TEXT,
  p_mode_id TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_mode TEXT := LEFT(regexp_replace(LOWER(COALESCE(p_mode_id, '')), '[^a-z0-9_-]', '', 'g'), 64);
BEGIN
  IF p_event_name NOT IN ('mode_opened', 'pack_opened', 'catch_completed', 'battle_finished') THEN
    RETURN false;
  END IF;
  IF char_length(v_mode) < 1 THEN
    RETURN false;
  END IF;

  INSERT INTO public.mode_analytics (event_name, mode_id, utc_day)
  VALUES (p_event_name, v_mode, (now() AT TIME ZONE 'UTC')::DATE);
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.track_mode_event_rpc(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.track_mode_event_rpc(TEXT, TEXT) TO anon, authenticated, service_role;
