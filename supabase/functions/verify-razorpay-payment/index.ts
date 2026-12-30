// Supabase Edge Function: verify-razorpay-payment
// Verifies Razorpay HMAC-SHA256 signatures (crypto.subtle) for BOTH:
//   Path A — Razorpay Webhook (`order.paid` / `payment.captured`) via `X-Razorpay-Signature`
//   Path B — Client Checkout Callback (`razorpay_order_id|razorpay_payment_id`) via `RAZORPAY_KEY_SECRET`
// Marks the donation row `'paid'` in `public.donations`, updates optional cosmetic supporter flair
// on `public.player_profiles`, and returns `{ success: true, verified: true, updatedTotal, supporterCount }`.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-razorpay-signature',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBuf = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return Array.from(new Uint8Array(sigBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function timingSafeEqualHex(a: string, b: string): boolean {
  const left = a.toLowerCase();
  const right = b.toLowerCase();
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) {
    diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  }
  return diff === 0;
}

function computeSupporterTier(totalDonatedInr: number): 'founder' | 'patron' | 'supporter' | null {
  if (totalDonatedInr >= 100) return 'founder';
  if (totalDonatedInr >= 50) return 'patron';
  if (totalDonatedInr >= 20) return 'supporter';
  return null;
}

async function queryMonthlyTotals(
  supabaseAdmin: ReturnType<typeof createClient>
): Promise<{ updatedTotal: number; supporterCount: number; monthLabel: string }> {
  try {
    const { data, error } = await supabaseAdmin.rpc('get_monthly_donation_total');
    if (!error && data) {
      const row = Array.isArray(data) ? data[0] : data;
      if (row) {
        return {
          updatedTotal: Math.max(0, Number(row.total_inr ?? 0) || 0),
          supporterCount: Math.max(0, Number(row.donor_count ?? 0) || 0),
          monthLabel: typeof row.month_label === 'string' ? row.month_label.trim() : '',
        };
      }
    }
  } catch {
    // Fallback below
  }

  // Fallback direct sum if RPC not yet migrated
  try {
    const { data } = await supabaseAdmin
      .from('donations')
      .select('amount_inr')
      .eq('status', 'paid');
    const rows = Array.isArray(data) ? data : [];
    const sum = rows.reduce((acc, r) => acc + (Number(r.amount_inr) || 0), 0);
    return { updatedTotal: sum, supporterCount: rows.length, monthLabel: '' };
  } catch {
    return { updatedTotal: 0, supporterCount: 0, monthLabel: '' };
  }
}

async function finalizePaidDonation(
  supabaseAdmin: ReturnType<typeof createClient>,
  { orderId, paymentId }: { orderId: string; paymentId: string }
) {
  const nowIso = new Date().toISOString();

  const { data: existing } = await supabaseAdmin
    .from('donations')
    .select('id, user_id, amount_inr, status')
    .eq('razorpay_order_id', orderId)
    .maybeSingle();

  const alreadyPaid = existing?.status === 'paid';

  await supabaseAdmin
    .from('donations')
    .update({
      status: 'paid',
      razorpay_payment_id: paymentId,
      updated_at: nowIso,
    })
    .eq('razorpay_order_id', orderId);

  let supporterTier: 'founder' | 'patron' | 'supporter' | null = null;
  let totalDonatedInr = Number(existing?.amount_inr || 0);

  if (existing?.user_id && !alreadyPaid) {
    const { data: profileRow } = await supabaseAdmin
      .from('player_profiles')
      .select('total_donated_inr, supporter_tier')
      .eq('id', existing.user_id)
      .maybeSingle();

    totalDonatedInr =
      Number(profileRow?.total_donated_inr || 0) + Number(existing.amount_inr || 0);
    supporterTier = computeSupporterTier(totalDonatedInr);

    await supabaseAdmin
      .from('player_profiles')
      .update({
        total_donated_inr: totalDonatedInr,
        supporter_tier: supporterTier,
        updated_at: nowIso,
      })
      .eq('id', existing.user_id);
  } else if (existing?.amount_inr) {
    supporterTier = computeSupporterTier(Number(existing.amount_inr));
  }

  const monthly = await queryMonthlyTotals(supabaseAdmin);

  return {
    amountInr: Number(existing?.amount_inr || 0),
    supporterTier,
    totalDonatedInr,
    updatedTotal: monthly.updatedTotal,
    supporterCount: monthly.supporterCount,
    monthLabel: monthly.monthLabel,
  };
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
    const razorpayKeySecret = Deno.env.get('RAZORPAY_KEY_SECRET') || '';
    const webhookSecret = Deno.env.get('RAZORPAY_WEBHOOK_SECRET') || '';

    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ error: 'Supabase server configuration is missing.' }, 500);
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const rawBody = await req.text();
    const webhookSignature = req.headers.get('x-razorpay-signature') || '';

    // -------------------------------------------------------------------------
    // PATH A: Razorpay Webhook (`order.paid` / `payment.captured`)
    // -------------------------------------------------------------------------
    if (webhookSignature) {
      if (!webhookSecret) {
        return jsonResponse({ error: 'RAZORPAY_WEBHOOK_SECRET is not configured.' }, 500);
      }

      const expectedWebhookSig = await hmacSha256Hex(webhookSecret, rawBody);
      if (!timingSafeEqualHex(expectedWebhookSig, webhookSignature)) {
        return jsonResponse({ error: 'Invalid Razorpay webhook signature.' }, 401);
      }

      const event = JSON.parse(rawBody || '{}');
      const eventType = String(event?.event || '');

      if (eventType !== 'order.paid' && eventType !== 'payment.captured') {
        return jsonResponse({ ok: true, ignored: true, event: eventType });
      }

      const orderEntity = event?.payload?.order?.entity || {};
      const paymentEntity = event?.payload?.payment?.entity || {};
      const orderId = String(orderEntity.id || paymentEntity.order_id || '');
      const paymentId = String(paymentEntity.id || '');

      if (!orderId || !paymentId) {
        return jsonResponse({ error: 'Webhook payload missing order_id or payment_id.' }, 400);
      }

      const result = await finalizePaidDonation(supabaseAdmin, { orderId, paymentId });
      return jsonResponse({
        success: true,
        verified: true,
        source: 'webhook',
        amount_inr: result.amountInr,
        supporter_tier: result.supporterTier,
        total_donated_inr: result.totalDonatedInr,
        updatedTotal: result.updatedTotal,
        supporterCount: result.supporterCount,
        monthLabel: result.monthLabel,
      });
    }

    // -------------------------------------------------------------------------
    // PATH B: Client Checkout Callback Verification
    // -------------------------------------------------------------------------
    if (!razorpayKeySecret) {
      return jsonResponse({ error: 'RAZORPAY_KEY_SECRET is not configured.' }, 500);
    }

    const payload = JSON.parse(rawBody || '{}');
    const orderId = String(payload?.razorpay_order_id || '').trim();
    const paymentId = String(payload?.razorpay_payment_id || '').trim();
    const signature = String(payload?.razorpay_signature || '').trim();

    if (!orderId || !paymentId || !signature) {
      return jsonResponse(
        { error: 'Missing razorpay_order_id, razorpay_payment_id, or razorpay_signature.' },
        400
      );
    }

    const expectedClientSig = await hmacSha256Hex(
      razorpayKeySecret,
      `${orderId}|${paymentId}`
    );

    if (!timingSafeEqualHex(expectedClientSig, signature)) {
      await supabaseAdmin
        .from('donations')
        .update({
          status: 'failed',
          razorpay_payment_id: paymentId,
          updated_at: new Date().toISOString(),
        })
        .eq('razorpay_order_id', orderId);

      return jsonResponse({ success: false, error: 'Payment signature verification failed.' }, 400);
    }

    const result = await finalizePaidDonation(supabaseAdmin, { orderId, paymentId });
    return jsonResponse({
      success: true,
      verified: true,
      source: 'checkout',
      amount_inr: result.amountInr,
      supporter_tier: result.supporterTier,
      total_donated_inr: result.totalDonatedInr,
      updatedTotal: result.updatedTotal,
      supporterCount: result.supporterCount,
      monthLabel: result.monthLabel,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    return jsonResponse({ success: false, error: message }, 500);
  }
});
