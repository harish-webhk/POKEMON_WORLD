// Supabase Edge Function: create-razorpay-order
// Validates voluntary donation amount (integer ₹20–₹100,000), creates a Razorpay Order
// (`amount = amount_inr * 100` paise, currency `INR`), records a `'created'` row in
// `public.donations` with IST `month_key`, and returns `{ orderId, amount, currency, keyId }`.
//
// Required Supabase Secrets (set via `supabase secrets set`):
//   RAZORPAY_KEY_ID      (Test Mode: rzp_test_...)
//   RAZORPAY_KEY_SECRET  (Test Mode secret — NEVER exposed to frontend)
//   SUPABASE_URL
//   SUPABASE_SERVICE_ROLE_KEY

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const MIN_DONATION_INR = 20;
const MAX_DONATION_INR = 100000;
const DONATION_CURRENCY = 'INR';

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

function getCurrentIstMonthKey(now: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
    }).formatToParts(now);
    const year = parts.find((p) => p.type === 'year')?.value || String(now.getUTCFullYear());
    const month =
      parts.find((p) => p.type === 'month')?.value ||
      String(now.getUTCMonth() + 1).padStart(2, '0');
    return `${year}-${month}`;
  } catch {
    return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    const razorpayKeyId = Deno.env.get('RAZORPAY_KEY_ID') || '';
    const razorpayKeySecret = Deno.env.get('RAZORPAY_KEY_SECRET') || '';

    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ error: 'Supabase server configuration is missing.' }, 500);
    }
    if (!razorpayKeyId || !razorpayKeySecret) {
      return jsonResponse(
        { error: 'Razorpay credentials are not configured on Supabase Edge Functions.' },
        500
      );
    }

    const body = await req.json().catch(() => ({}));
    const amountInr = Number(body?.amount_inr ?? body?.amountInr);
    const donorName =
      typeof body?.donor_name === 'string' && body.donor_name.trim()
        ? body.donor_name.trim().slice(0, 80)
        : typeof body?.donorName === 'string' && body.donorName.trim()
          ? body.donorName.trim().slice(0, 80)
          : null;

    if (
      !Number.isInteger(amountInr) ||
      amountInr < MIN_DONATION_INR ||
      amountInr > MAX_DONATION_INR
    ) {
      return jsonResponse(
        {
          error: `Invalid donation amount. Must be a whole rupee amount between ₹${MIN_DONATION_INR} and ₹${MAX_DONATION_INR.toLocaleString('en-IN')}.`,
        },
        400
      );
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // Optional trainer JWT lookup (both guests and logged-in supporters are supported)
    let userId: string | null = null;
    const authHeader = req.headers.get('Authorization') || '';
    const jwt = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (jwt) {
      const { data: userData } = await supabaseAdmin.auth.getUser(jwt).catch(() => ({
        data: { user: null },
      }));
      userId = userData?.user?.id || null;
    }

    const amountPaise = amountInr * 100;
    const monthKey = getCurrentIstMonthKey();
    const receipt = `don_${(userId || 'guest').replace(/-/g, '').slice(0, 10)}_${Date.now()}`;
    const basicAuth = btoa(`${razorpayKeyId}:${razorpayKeySecret}`);

    const orderRes = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: DONATION_CURRENCY,
        receipt,
        notes: {
          type: 'voluntary_donation',
          user_id: userId || 'guest',
          donor_name: donorName || 'Trainer',
          month_key: monthKey,
        },
      }),
    });

    const orderPayload = await orderRes.json();
    if (!orderRes.ok || !orderPayload?.id) {
      return jsonResponse(
        {
          error:
            orderPayload?.error?.description ||
            'Failed to initialize Razorpay order. Please check your Razorpay Test/Live keys.',
        },
        502
      );
    }

    const baseRow = {
      user_id: userId,
      donor_name: donorName,
      razorpay_order_id: orderPayload.id,
      amount_inr: amountInr,
      currency: DONATION_CURRENCY,
      status: 'created',
      month_key: monthKey,
    };

    let { error: insertErr } = await supabaseAdmin.from('donations').insert(baseRow);

    // Graceful fallback if Migration 068 (`month_key`) hasn't been applied yet
    if (insertErr && String(insertErr.message || '').toLowerCase().includes('month_key')) {
      const { month_key: _omit, ...legacyRow } = baseRow;
      ({ error: insertErr } = await supabaseAdmin.from('donations').insert(legacyRow));
    }

    if (insertErr) {
      return jsonResponse(
        { error: `Failed to record donation order: ${insertErr.message}` },
        500
      );
    }

    return jsonResponse({
      orderId: orderPayload.id,
      order_id: orderPayload.id,
      amount: orderPayload.amount ?? amountPaise,
      currency: orderPayload.currency ?? DONATION_CURRENCY,
      keyId: razorpayKeyId,
      key_id: razorpayKeyId,
      monthKey,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    return jsonResponse({ error: message }, 500);
  }
});
