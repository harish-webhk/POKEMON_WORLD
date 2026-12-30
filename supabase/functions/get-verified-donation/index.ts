// Supabase Edge Function: get-verified-donation
// Read-only server-side payment verification lookup for /donate?thanks=true&payment_id=...
// Supports both authenticated and guest donors without exposing private user data.
// Only returns verified=true when `public.donations` has `status = 'paid'` for `payment_id`.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

function computeSupporterTier(amountInr: number): 'founder' | 'patron' | 'supporter' {
  if (amountInr >= 100) return 'founder';
  if (amountInr >= 50) return 'patron';
  return 'supporter';
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  if (req.method !== 'GET' && req.method !== 'POST') {
    return jsonResponse({ verified: false, error: 'Method not allowed' }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';

    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ verified: false, error: 'Server configuration missing.' }, 500);
    }

    let paymentId = '';
    if (req.method === 'GET') {
      const url = new URL(req.url);
      paymentId = String(url.searchParams.get('payment_id') || '').trim();
    } else {
      const body = await req.json().catch(() => ({}));
      paymentId = String(body?.payment_id || '').trim();
    }

    if (!paymentId || paymentId.length < 6) {
      return jsonResponse({ verified: false, error: 'Valid payment_id is required.' }, 400);
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data, error } = await supabaseAdmin
      .from('donations')
      .select(
        'razorpay_payment_id, razorpay_order_id, amount_inr, currency, status, user_id, created_at'
      )
      .eq('razorpay_payment_id', paymentId)
      .eq('status', 'paid')
      .maybeSingle();

    if (error || !data || data.status !== 'paid' || data.razorpay_payment_id !== paymentId) {
      return jsonResponse(
        { verified: false, error: 'Verified paid donation not found.' },
        404
      );
    }

    const amountInr = Number(data.amount_inr || 0);
    return jsonResponse({
      verified: true,
      donation: {
        razorpay_payment_id: data.razorpay_payment_id,
        razorpay_order_id: data.razorpay_order_id,
        amount_inr: amountInr,
        currency: data.currency || 'INR',
        status: 'paid',
        supporter_tier: computeSupporterTier(amountInr),
        is_registered_donor: Boolean(data.user_id),
        created_at: data.created_at,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    return jsonResponse({ verified: false, error: message }, 500);
  }
});
