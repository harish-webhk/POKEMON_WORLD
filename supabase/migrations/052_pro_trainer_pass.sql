-- Migration 052: Pro Trainer Pass Entitlement, Lifetime Unlock & UPI UTR Verification Requests
-- Adds `is_pro`, `pro_unlocked_at`, and `pro_payment_ref` columns to `public.player_profiles`,
-- creates `public.pro_pass_requests` for 12-digit UPI UTR verification, and provides secure RPCs.

ALTER TABLE public.player_profiles
  ADD COLUMN IF NOT EXISTS is_pro BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS pro_unlocked_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS pro_payment_ref TEXT;

CREATE INDEX IF NOT EXISTS idx_player_profiles_is_pro
  ON public.player_profiles (is_pro)
  WHERE is_pro = true;

-- Table storing trainer-submitted UPI UTR payment verification requests
CREATE TABLE IF NOT EXISTS public.pro_pass_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  trainer_handle TEXT,
  utr_number TEXT NOT NULL,
  amount_inr INTEGER NOT NULL DEFAULT 49,
  upi_id TEXT NOT NULL DEFAULT 'harishnarayanan626@okicici',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_pro_pass_requests_utr_unique
  ON public.pro_pass_requests (utr_number);

CREATE INDEX IF NOT EXISTS idx_pro_pass_requests_user_status
  ON public.pro_pass_requests (user_id, status, created_at DESC);

ALTER TABLE public.pro_pass_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own pro pass requests" ON public.pro_pass_requests;
CREATE POLICY "Users can view their own pro pass requests"
  ON public.pro_pass_requests
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can submit their own pending pro pass requests" ON public.pro_pass_requests;
CREATE POLICY "Users can submit their own pending pro pass requests"
  ON public.pro_pass_requests
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND status = 'pending'
    AND amount_inr = 49
    AND utr_number ~ '^[0-9]{12}$'
  );

-- Authenticated RPC: submit a 12-digit UPI UTR for admin/webhook verification
CREATE OR REPLACE FUNCTION public.submit_pro_pass_upi_request(
  p_utr_number TEXT,
  p_trainer_handle TEXT DEFAULT NULL,
  p_amount_inr INTEGER DEFAULT 49
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_clean_utr TEXT := regexp_replace(COALESCE(p_utr_number, ''), '[^0-9]', '', 'g');
  v_handle TEXT := NULLIF(trim(COALESCE(p_trainer_handle, '')), '');
  v_row public.pro_pass_requests%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to submit a Pro Pass UPI verification request.';
  END IF;

  IF v_clean_utr !~ '^[0-9]{12}$' THEN
    RAISE EXCEPTION 'Please provide a valid 12-digit UPI UTR / Reference number.';
  END IF;

  INSERT INTO public.pro_pass_requests (
    user_id,
    trainer_handle,
    utr_number,
    amount_inr,
    upi_id,
    status
  )
  VALUES (
    v_user_id,
    v_handle,
    v_clean_utr,
    COALESCE(p_amount_inr, 49),
    'harishnarayanan626@okicici',
    'pending'
  )
  ON CONFLICT (utr_number) DO UPDATE
    SET trainer_handle = COALESCE(EXCLUDED.trainer_handle, public.pro_pass_requests.trainer_handle)
    WHERE public.pro_pass_requests.user_id = v_user_id
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'This 12-digit UTR number has already been submitted by another account.';
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'id', v_row.id,
    'user_id', v_row.user_id,
    'trainer_handle', v_row.trainer_handle,
    'utr_number', v_row.utr_number,
    'amount_inr', v_row.amount_inr,
    'upi_id', v_row.upi_id,
    'status', v_row.status,
    'created_at', v_row.created_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_pro_pass_upi_request(TEXT, TEXT, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_pro_pass_upi_request(TEXT, TEXT, INTEGER) TO authenticated;

-- Admin / verified webhook RPC: approve a pending UPI request and activate lifetime Pro Pass
CREATE OR REPLACE FUNCTION public.approve_pro_pass_request(
  p_request_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := now();
  v_req public.pro_pass_requests%ROWTYPE;
BEGIN
  UPDATE public.pro_pass_requests
  SET
    status = 'approved',
    reviewed_at = v_now
  WHERE id = p_request_id
  RETURNING * INTO v_req;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pro Pass verification request not found.';
  END IF;

  IF v_req.user_id IS NOT NULL THEN
    UPDATE public.player_profiles
    SET
      is_pro = true,
      pro_unlocked_at = COALESCE(pro_unlocked_at, v_now),
      pro_payment_ref = v_req.utr_number,
      updated_at = v_now
    WHERE id = v_req.user_id;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'request_id', v_req.id,
    'user_id', v_req.user_id,
    'utr_number', v_req.utr_number,
    'status', v_req.status,
    'reviewed_at', v_req.reviewed_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.approve_pro_pass_request(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.approve_pro_pass_request(UUID) TO service_role;

-- Direct activation RPC (used by verified payment webhook / approved entitlements)
CREATE OR REPLACE FUNCTION public.unlock_pro_trainer_pass(
  p_payment_ref TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_now TIMESTAMPTZ := now();
  v_ref TEXT := COALESCE(NULLIF(trim(p_payment_ref), ''), 'UPI_LIFETIME_PASS');
  v_row public.player_profiles%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to activate Pro Trainer Pass.';
  END IF;

  UPDATE public.player_profiles
  SET
    is_pro = true,
    pro_unlocked_at = COALESCE(pro_unlocked_at, v_now),
    pro_payment_ref = COALESCE(NULLIF(trim(p_payment_ref), ''), pro_payment_ref, v_ref),
    updated_at = v_now
  WHERE id = v_user_id
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Trainer profile not found for current user.';
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'user_id', v_row.id,
    'is_pro', v_row.is_pro,
    'pro_unlocked_at', v_row.pro_unlocked_at,
    'pro_payment_ref', v_row.pro_payment_ref
  );
END;
$$;

REVOKE ALL ON FUNCTION public.unlock_pro_trainer_pass(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.unlock_pro_trainer_pass(TEXT) TO authenticated;
