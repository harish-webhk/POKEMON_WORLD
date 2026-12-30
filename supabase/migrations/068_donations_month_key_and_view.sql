-- =============================================================================
-- Migration 068: Donations `month_key`, Safe Public `monthly_donation_totals` View,
-- and Strict Service-Role Write RLS for Razorpay Standard Checkout (/donate)
-- =============================================================================

-- 1. Ensure public.donations exists with all required columns & constraints
CREATE TABLE IF NOT EXISTS public.donations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  donor_name TEXT,
  razorpay_order_id TEXT UNIQUE NOT NULL,
  razorpay_payment_id TEXT,
  amount_inr INTEGER NOT NULL CHECK (amount_inr >= 20),
  currency TEXT NOT NULL DEFAULT 'INR',
  status TEXT NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'paid', 'failed')),
  month_key TEXT NOT NULL DEFAULT TO_CHAR(NOW() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Add month_key cleanly to existing installations from Migration 054
ALTER TABLE public.donations
  ADD COLUMN IF NOT EXISTS month_key TEXT;

UPDATE public.donations
SET month_key = TO_CHAR(created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM')
WHERE month_key IS NULL OR month_key = '';

ALTER TABLE public.donations
  ALTER COLUMN month_key SET DEFAULT TO_CHAR(NOW() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM');

ALTER TABLE public.donations
  ALTER COLUMN month_key SET NOT NULL;

CREATE INDEX IF NOT EXISTS idx_donations_month_key_status
  ON public.donations (month_key, status);

-- 3. Strict RLS: authenticated users can read ONLY their own donations;
--    inserts & marking rows 'paid' happen exclusively via Edge Functions (`service_role`).
ALTER TABLE public.donations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own donations" ON public.donations;
CREATE POLICY "Users can view own donations"
  ON public.donations
  FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- 4. Safe public aggregate function & view (never exposes individual donor rows or emails)
DROP VIEW IF EXISTS public.monthly_donation_totals;
DROP FUNCTION IF EXISTS public.get_monthly_donation_totals_rows();

CREATE FUNCTION public.get_monthly_donation_totals_rows()
RETURNS TABLE (
  month_key TEXT,
  total_inr INTEGER,
  supporter_count INTEGER
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    d.month_key,
    COALESCE(SUM(d.amount_inr), 0)::INTEGER AS total_inr,
    COUNT(*)::INTEGER AS supporter_count
  FROM public.donations d
  WHERE d.status = 'paid'
  GROUP BY d.month_key
  ORDER BY d.month_key DESC;
$$;

REVOKE ALL ON FUNCTION public.get_monthly_donation_totals_rows() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_monthly_donation_totals_rows() TO anon, authenticated, service_role;

CREATE OR REPLACE VIEW public.monthly_donation_totals AS
  SELECT month_key, total_inr, supporter_count
  FROM public.get_monthly_donation_totals_rows();

GRANT SELECT ON public.monthly_donation_totals TO anon, authenticated;

-- 5. Keep get_monthly_donation_total() RPC aligned with month_key (Asia/Kolkata IST)
-- Drop first so Postgres allows adding the `month_key` OUT column cleanly (avoids 42P13)
DROP FUNCTION IF EXISTS public.get_monthly_donation_total();

CREATE FUNCTION public.get_monthly_donation_total()
RETURNS TABLE (
  total_inr INTEGER,
  donor_count INTEGER,
  month_label TEXT,
  month_key TEXT
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  WITH current_ist AS (
    SELECT
      TO_CHAR(NOW() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM') AS cur_key,
      TRIM(TO_CHAR(NOW() AT TIME ZONE 'Asia/Kolkata', 'Month')) AS cur_label
  )
  SELECT
    COALESCE(SUM(d.amount_inr), 0)::INTEGER AS total_inr,
    COUNT(d.id)::INTEGER AS donor_count,
    c.cur_label AS month_label,
    c.cur_key AS month_key
  FROM current_ist c
  LEFT JOIN public.donations d
    ON d.status = 'paid'
   AND d.month_key = c.cur_key
  GROUP BY c.cur_label, c.cur_key;
$$;

REVOKE ALL ON FUNCTION public.get_monthly_donation_total() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_monthly_donation_total() TO anon, authenticated, service_role;
