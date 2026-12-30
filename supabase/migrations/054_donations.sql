-- =============================================================================
-- Migration 054: Voluntary Support Donations (₹20+ Razorpay) & Supporter Flair
-- 100% Free Game — Purely voluntary donations with optional cosmetic supporter
-- badge (`supporter` / `patron` / `founder`) on `public.player_profiles`.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.donations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  donor_name TEXT,
  razorpay_order_id TEXT UNIQUE NOT NULL,
  razorpay_payment_id TEXT,
  amount_inr INTEGER NOT NULL CHECK (amount_inr >= 20),
  currency TEXT NOT NULL DEFAULT 'INR',
  status TEXT NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'paid', 'failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_donations_user_id
  ON public.donations (user_id, created_at DESC)
  WHERE user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_donations_status
  ON public.donations (status, created_at DESC);

ALTER TABLE public.donations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own donations" ON public.donations;
CREATE POLICY "Users can view own donations"
  ON public.donations
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- Purely cosmetic supporter badge columns on public.player_profiles (zero gameplay gates)
ALTER TABLE public.player_profiles
  ADD COLUMN IF NOT EXISTS supporter_tier TEXT,
  ADD COLUMN IF NOT EXISTS total_donated_inr INTEGER NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_player_profiles_supporter_tier'
  ) THEN
    ALTER TABLE public.player_profiles
      ADD CONSTRAINT chk_player_profiles_supporter_tier
      CHECK (supporter_tier IS NULL OR supporter_tier IN ('supporter', 'patron', 'founder'));
  END IF;
END
$$;
