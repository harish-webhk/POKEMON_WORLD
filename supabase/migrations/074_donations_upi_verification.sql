-- =============================================================================
-- Migration 074: UPI / Ko-fi self-reported donations with manual verification
--
-- `public.donations` already exists (Migrations 054 & 068) and is used by the
-- Razorpay checkout, so this EXTENDS it instead of replacing it:
--   Razorpay rows : created -> paid | failed     (written by the server only)
--   UPI/Ko-fi rows: pending -> verified          (inserted publicly, verified by you)
--
-- To verify a donation: Table Editor > donations > set status to 'verified', or
--   UPDATE public.donations SET status = 'verified' WHERE id = '<row id>';
-- To add a Ko-fi tip by hand:
--   INSERT INTO public.donations (trainer_name, amount_inr, status)
--   VALUES ('misty', 420, 'verified');
--
-- Idempotent: safe to run more than once.
-- =============================================================================

-- 1. Table (only created here if 054/068 were never applied)
CREATE TABLE IF NOT EXISTS public.donations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trainer_name TEXT DEFAULT 'Anonymous Trainer',
  amount_inr INTEGER NOT NULL CHECK (amount_inr >= 20),
  utr_ref TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  donor_name TEXT,
  razorpay_order_id TEXT UNIQUE,
  razorpay_payment_id TEXT,
  currency TEXT NOT NULL DEFAULT 'INR',
  month_key TEXT NOT NULL DEFAULT TO_CHAR(NOW() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM'),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Extend the existing table
ALTER TABLE public.donations
  ADD COLUMN IF NOT EXISTS trainer_name TEXT DEFAULT 'Anonymous Trainer',
  ADD COLUMN IF NOT EXISTS utr_ref TEXT;

-- UPI rows have no Razorpay order
ALTER TABLE public.donations ALTER COLUMN razorpay_order_id DROP NOT NULL;
-- The Razorpay functions always set status explicitly, so this default is safe for them
ALTER TABLE public.donations ALTER COLUMN status SET DEFAULT 'pending';

ALTER TABLE public.donations DROP CONSTRAINT IF EXISTS donations_status_check;
ALTER TABLE public.donations ADD CONSTRAINT donations_status_check
  CHECK (status IN ('pending', 'verified', 'created', 'paid', 'failed'));

CREATE INDEX IF NOT EXISTS idx_donations_verified_recent
  ON public.donations (created_at DESC)
  WHERE status = 'verified';

-- 3. Row-Level Security
ALTER TABLE public.donations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can view verified donations" ON public.donations;
CREATE POLICY "Public can view verified donations"
  ON public.donations
  FOR SELECT
  TO anon, authenticated
  USING (status = 'verified');

DROP POLICY IF EXISTS "Public can submit pending donations" ON public.donations;
CREATE POLICY "Public can submit pending donations"
  ON public.donations
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    status = 'pending'
    AND amount_inr BETWEEN 20 AND 100000
    AND (trainer_name IS NULL OR char_length(trainer_name) BETWEEN 1 AND 40)
    AND (utr_ref IS NULL OR utr_ref ~ '^[0-9]{4}$')
  );

-- 4. Column access. RLS filters rows, not columns, so without this the public
--    SELECT policy above would also publish utr_ref. Visitors can never read
--    utr_ref, and can only write the four form fields (no backdating).
REVOKE ALL ON public.donations FROM PUBLIC, anon, authenticated;

GRANT SELECT (id, trainer_name, amount_inr, status, month_key, created_at)
  ON public.donations TO anon;
-- Signed-in trainers also need the Razorpay columns to look up their own payments
GRANT SELECT (
  id, trainer_name, amount_inr, status, month_key, created_at,
  user_id, donor_name, razorpay_order_id, razorpay_payment_id, currency, updated_at
) ON public.donations TO authenticated;
GRANT INSERT (trainer_name, amount_inr, utr_ref, status)
  ON public.donations TO anon, authenticated;

-- 5. Monthly totals count both kinds of confirmed money: Razorpay 'paid' rows and
--    manually 'verified' rows, for the current month in India time.
CREATE OR REPLACE FUNCTION public.get_monthly_donation_totals_rows()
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
  WHERE d.status IN ('paid', 'verified')
  GROUP BY d.month_key
  ORDER BY d.month_key DESC;
$$;

REVOKE ALL ON FUNCTION public.get_monthly_donation_totals_rows() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_monthly_donation_totals_rows() TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_monthly_donation_total()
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
    ON d.status IN ('paid', 'verified')
   AND d.month_key = c.cur_key
  GROUP BY c.cur_label, c.cur_key;
$$;

REVOKE ALL ON FUNCTION public.get_monthly_donation_total() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_monthly_donation_total() TO anon, authenticated, service_role;
