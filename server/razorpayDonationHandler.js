import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const MIN_DONATION_INR = 20;
const MAX_DONATION_INR = 100000;
const DONATION_CURRENCY = 'INR';

function getCurrentIstMonthKey(now = new Date()) {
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

function computeSupporterTier(totalDonatedInr) {
  if (totalDonatedInr >= 100) return 'founder';
  if (totalDonatedInr >= 50) return 'patron';
  if (totalDonatedInr >= 20) return 'supporter';
  return null;
}

function getSupabaseAdmin(env) {
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL || '';
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function queryMonthlyTotals(supabaseAdmin) {
  if (!supabaseAdmin) return { updatedTotal: 0, supporterCount: 0, monthLabel: '' };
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
  try {
    const curKey = getCurrentIstMonthKey();
    const { data } = await supabaseAdmin
      .from('donations')
      .select('amount_inr')
      .eq('status', 'paid')
      .eq('month_key', curKey);
    const rows = Array.isArray(data) ? data : [];
    const sum = rows.reduce((acc, r) => acc + (Number(r.amount_inr) || 0), 0);
    return { updatedTotal: sum, supporterCount: rows.length, monthLabel: '' };
  } catch {
    return { updatedTotal: 0, supporterCount: 0, monthLabel: '' };
  }
}

export async function handleCreateRazorpayOrder({ body = {}, authHeader = '', env = {} }) {
  const razorpayKeyId = env.RAZORPAY_KEY_ID || env.VITE_RAZORPAY_KEY_ID || '';
  const razorpayKeySecret = env.RAZORPAY_KEY_SECRET || '';

  if (!razorpayKeyId || !razorpayKeySecret) {
    return {
      status: 500,
      body: { error: 'Razorpay credentials are not configured in server environment.' },
    };
  }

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
    return {
      status: 400,
      body: {
        error: `Invalid donation amount. Must be a whole rupee amount between ₹${MIN_DONATION_INR} and ₹${MAX_DONATION_INR.toLocaleString('en-IN')}.`,
      },
    };
  }

  const supabaseAdmin = getSupabaseAdmin(env);
  let userId = null;
  const jwt = String(authHeader || '').replace(/^Bearer\s+/i, '').trim();
  if (jwt && supabaseAdmin) {
    try {
      const { data } = await supabaseAdmin.auth.getUser(jwt);
      userId = data?.user?.id || null;
    } catch {
      userId = null;
    }
  }

  const amountPaise = amountInr * 100;
  const monthKey = getCurrentIstMonthKey();
  const receipt = `don_${(userId || 'guest').replace(/-/g, '').slice(0, 10)}_${Date.now()}`;
  const basicAuth = Buffer.from(`${razorpayKeyId}:${razorpayKeySecret}`).toString('base64');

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

  const orderPayload = await orderRes.json().catch(() => ({}));
  if (!orderRes.ok || !orderPayload?.id) {
    return {
      status: 502,
      body: {
        error:
          orderPayload?.error?.description ||
          'Failed to initialize Razorpay order. Verify your Razorpay Test/Live API keys.',
      },
    };
  }

  if (supabaseAdmin) {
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
    if (insertErr && String(insertErr.message || '').toLowerCase().includes('month_key')) {
      const { month_key: _omit, ...legacyRow } = baseRow;
      ({ error: insertErr } = await supabaseAdmin.from('donations').insert(legacyRow));
    }
    if (insertErr) {
      return {
        status: 500,
        body: { error: `Failed to record donation order: ${insertErr.message}` },
      };
    }
  }

  return {
    status: 200,
    body: {
      orderId: orderPayload.id,
      order_id: orderPayload.id,
      amount: orderPayload.amount ?? amountPaise,
      currency: orderPayload.currency ?? DONATION_CURRENCY,
      keyId: razorpayKeyId,
      key_id: razorpayKeyId,
      monthKey,
    },
  };
}

export async function handleVerifyRazorpayPayment({ body = {}, env = {} }) {
  const razorpayKeySecret = env.RAZORPAY_KEY_SECRET || '';
  if (!razorpayKeySecret) {
    return {
      status: 500,
      body: { success: false, error: 'RAZORPAY_KEY_SECRET is not configured on server.' },
    };
  }

  const orderId = String(body?.razorpay_order_id || '').trim();
  const paymentId = String(body?.razorpay_payment_id || '').trim();
  const signature = String(body?.razorpay_signature || '').trim();

  if (!orderId || !paymentId || !signature) {
    return {
      status: 400,
      body: {
        success: false,
        error: 'Missing razorpay_order_id, razorpay_payment_id, or razorpay_signature.',
      },
    };
  }

  const expectedHex = crypto
    .createHmac('sha256', razorpayKeySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expectedHex.toLowerCase(), 'utf8');
  const providedBuf = Buffer.from(signature.toLowerCase(), 'utf8');
  const validSig =
    expectedBuf.length === providedBuf.length &&
    crypto.timingSafeEqual(expectedBuf, providedBuf);

  const supabaseAdmin = getSupabaseAdmin(env);
  const nowIso = new Date().toISOString();

  if (!validSig) {
    if (supabaseAdmin) {
      await supabaseAdmin
        .from('donations')
        .update({ status: 'failed', razorpay_payment_id: paymentId, updated_at: nowIso })
        .eq('razorpay_order_id', orderId);
    }
    return {
      status: 400,
      body: { success: false, error: 'Payment signature verification failed.' },
    };
  }

  let amountInr = 0;
  let supporterTier = null;
  let totalDonatedInr = 0;

  if (supabaseAdmin) {
    const { data: existing } = await supabaseAdmin
      .from('donations')
      .select('id, user_id, amount_inr, status')
      .eq('razorpay_order_id', orderId)
      .maybeSingle();

    const alreadyPaid = existing?.status === 'paid';
    amountInr = Number(existing?.amount_inr || 0);
    totalDonatedInr = amountInr;

    await supabaseAdmin
      .from('donations')
      .update({
        status: 'paid',
        razorpay_payment_id: paymentId,
        updated_at: nowIso,
      })
      .eq('razorpay_order_id', orderId);

    if (existing?.user_id && !alreadyPaid) {
      const { data: profileRow } = await supabaseAdmin
        .from('player_profiles')
        .select('total_donated_inr, supporter_tier')
        .eq('id', existing.user_id)
        .maybeSingle();

      totalDonatedInr = Number(profileRow?.total_donated_inr || 0) + amountInr;
      supporterTier = computeSupporterTier(totalDonatedInr);

      await supabaseAdmin
        .from('player_profiles')
        .update({
          total_donated_inr: totalDonatedInr,
          supporter_tier: supporterTier,
          updated_at: nowIso,
        })
        .eq('id', existing.user_id);
    } else if (amountInr > 0) {
      supporterTier = computeSupporterTier(amountInr);
    }
  }

  const monthly = await queryMonthlyTotals(supabaseAdmin);

  return {
    status: 200,
    body: {
      success: true,
      verified: true,
      source: 'checkout',
      amount_inr: amountInr,
      supporter_tier: supporterTier,
      total_donated_inr: totalDonatedInr,
      updatedTotal: monthly.updatedTotal,
      supporterCount: monthly.supporterCount,
      monthLabel: monthly.monthLabel,
    },
  };
}
