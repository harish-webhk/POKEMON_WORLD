-- ============================================================================
-- Migration 055: Live Monthly Donation Total RPC (₹2,000 Monthly Goal Widget)
-- ============================================================================
-- Exposes only aggregated verified monthly totals (total_inr, donor_count,
-- month_label in Asia/Kolkata IST) so both anonymous guests and authenticated
-- trainers can view real-time progress without reading individual donor rows.

CREATE OR REPLACE FUNCTION public.get_monthly_donation_total()
RETURNS TABLE (
  total_inr integer,
  donor_count integer,
  month_label text
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    COALESCE(SUM(amount_inr), 0)::integer AS total_inr,
    COUNT(*)::integer AS donor_count,
    TRIM(TO_CHAR(NOW() AT TIME ZONE 'Asia/Kolkata', 'Month')) AS month_label
  FROM public.donations
  WHERE status = 'paid'
    AND DATE_TRUNC('month', created_at AT TIME ZONE 'Asia/Kolkata')
      = DATE_TRUNC('month', NOW() AT TIME ZONE 'Asia/Kolkata');
$$;

GRANT EXECUTE ON FUNCTION public.get_monthly_donation_total() TO anon, authenticated;
