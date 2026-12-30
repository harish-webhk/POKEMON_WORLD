-- =============================================================================
-- Migration 053: Razorpay ₹49 Pro Trainer Pass + Creator Admin Panel (/admin)
-- Targets real `public.player_profiles` table (avoiding non-existent `profiles`)
-- and adds `public.pro_pass_orders`, `public.admin_audit_log`, non-recursive
-- admin RLS policies, and secure admin management RPCs.
-- =============================================================================

-- 1) Entitlement & Creator Admin columns on public.player_profiles
ALTER TABLE public.player_profiles
  ADD COLUMN IF NOT EXISTS is_admin BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_pro BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS pro_source TEXT,
  ADD COLUMN IF NOT EXISTS pro_unlocked_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS razorpay_payment_id TEXT,
  ADD COLUMN IF NOT EXISTS email TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_player_profiles_pro_source'
  ) THEN
    ALTER TABLE public.player_profiles
      ADD CONSTRAINT chk_player_profiles_pro_source
      CHECK (pro_source IS NULL OR pro_source IN ('paid', 'gifted', 'owner'));
  END IF;
END
$$;

-- Backfill cached email from auth.users for existing trainer profiles
UPDATE public.player_profiles pp
SET email = u.email
FROM auth.users u
WHERE pp.id = u.id
  AND (pp.email IS NULL OR pp.email <> u.email);

CREATE INDEX IF NOT EXISTS idx_player_profiles_is_admin
  ON public.player_profiles (is_admin)
  WHERE is_admin = true;

CREATE INDEX IF NOT EXISTS idx_player_profiles_pro_source
  ON public.player_profiles (pro_source)
  WHERE pro_source IS NOT NULL;

-- 2) Grant Creator/Owner access (replace YOUR_EMAIL_HERE with your Supabase Auth email)
UPDATE public.player_profiles pp
SET
  is_admin = true,
  is_pro = true,
  pro_source = 'owner',
  pro_unlocked_at = COALESCE(pp.pro_unlocked_at, now()),
  updated_at = now()
FROM auth.users u
WHERE pp.id = u.id
  AND lower(u.email) = lower('YOUR_EMAIL_HERE');

-- 3) Non-recursive SECURITY DEFINER admin check helper for RLS policies
CREATE OR REPLACE FUNCTION public.is_current_user_admin()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.player_profiles
    WHERE id = auth.uid()
      AND is_admin = true
  );
$$;

REVOKE ALL ON FUNCTION public.is_current_user_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_current_user_admin() TO authenticated;

-- 4) Razorpay Orders table
CREATE TABLE IF NOT EXISTS public.pro_pass_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  razorpay_order_id TEXT UNIQUE NOT NULL,
  razorpay_payment_id TEXT,
  amount_paise INTEGER NOT NULL DEFAULT 4900,
  currency TEXT NOT NULL DEFAULT 'INR',
  status TEXT NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'paid', 'failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pro_pass_orders_user_id
  ON public.pro_pass_orders (user_id, created_at DESC);

ALTER TABLE public.pro_pass_orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own pro_pass_orders" ON public.pro_pass_orders;
CREATE POLICY "Users can view own pro_pass_orders"
  ON public.pro_pass_orders
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id OR public.is_current_user_admin());

-- 5) Admin Audit Log table
CREATE TABLE IF NOT EXISTS public.admin_audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  target_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_audit_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can view audit logs" ON public.admin_audit_log;
CREATE POLICY "Admins can view audit logs"
  ON public.admin_audit_log
  FOR SELECT
  TO authenticated
  USING (public.is_current_user_admin());

-- 6) Admin RLS policies on public.player_profiles for /admin user management
DROP POLICY IF EXISTS "Admins can view all player_profiles" ON public.player_profiles;
CREATE POLICY "Admins can view all player_profiles"
  ON public.player_profiles
  FOR SELECT
  TO authenticated
  USING (auth.uid() = id OR public.is_current_user_admin());

DROP POLICY IF EXISTS "Admins can update trainer Pro access" ON public.player_profiles;
CREATE POLICY "Admins can update trainer Pro access"
  ON public.player_profiles
  FOR UPDATE
  TO authenticated
  USING (public.is_current_user_admin())
  WITH CHECK (true);

-- 7) Admin RPC: List trainers with live email join + KPI summary stats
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
GRANT EXECUTE ON FUNCTION public.admin_list_trainers(TEXT, INTEGER, INTEGER) TO authenticated;

-- 8) Admin RPC: Grant / Gift / Revoke Pro Trainer Pass + record audit log
CREATE OR REPLACE FUNCTION public.admin_set_trainer_pro_access(
  p_target_user_id UUID,
  p_is_pro BOOLEAN,
  p_pro_source TEXT DEFAULT 'gifted'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_now TIMESTAMPTZ := now();
  v_target public.player_profiles%ROWTYPE;
  v_next_source TEXT;
BEGIN
  IF NOT public.is_current_user_admin() THEN
    RAISE EXCEPTION 'Creator admin access required.';
  END IF;

  SELECT * INTO v_target
  FROM public.player_profiles
  WHERE id = p_target_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target trainer profile not found.';
  END IF;

  IF v_target.is_admin = true AND p_is_pro = false THEN
    RAISE EXCEPTION 'Cannot revoke Pro access from an Owner/Admin account.';
  END IF;

  v_next_source := CASE
    WHEN p_is_pro = true THEN
      CASE
        WHEN p_pro_source IN ('paid', 'gifted', 'owner') THEN p_pro_source
        ELSE 'gifted'
      END
    ELSE NULL
  END;

  UPDATE public.player_profiles
  SET
    is_pro = p_is_pro,
    pro_source = v_next_source,
    pro_unlocked_at = CASE WHEN p_is_pro = true THEN COALESCE(pro_unlocked_at, v_now) ELSE NULL END,
    updated_at = v_now
  WHERE id = p_target_user_id
  RETURNING * INTO v_target;

  INSERT INTO public.admin_audit_log (admin_user_id, target_user_id, action, details)
  VALUES (
    v_admin_id,
    p_target_user_id,
    CASE WHEN p_is_pro THEN 'gift_pro_pass' ELSE 'revoke_pro_pass' END,
    jsonb_build_object(
      'is_pro', v_target.is_pro,
      'pro_source', v_target.pro_source,
      'pro_unlocked_at', v_target.pro_unlocked_at
    )
  );

  RETURN jsonb_build_object(
    'ok', true,
    'id', v_target.id,
    'is_pro', v_target.is_pro,
    'is_admin', v_target.is_admin,
    'pro_source', v_target.pro_source,
    'pro_unlocked_at', v_target.pro_unlocked_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_trainer_pro_access(UUID, BOOLEAN, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_trainer_pro_access(UUID, BOOLEAN, TEXT) TO authenticated;
