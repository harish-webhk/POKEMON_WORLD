import { isSupabaseConfigured, supabase } from '../services/supabaseClient.js';

export const RAZORPAY_CHECKOUT_SCRIPT_URL = 'https://checkout.razorpay.com/v1/checkout.js';
export const MIN_DONATION_INR = 20;
export const MAX_DONATION_INR = 100000;

export interface VerifiedDonation {
  verified: true;
  status: 'paid';
  razorpay_payment_id: string;
  razorpay_order_id?: string | null;
  amount_inr: number;
  currency?: string;
  supporter_tier?: 'supporter' | 'patron' | 'founder' | null;
  total_donated_inr?: number;
  updatedTotal?: number | null;
  supporterCount?: number | null;
  monthLabel?: string | null;
  is_registered_donor?: boolean;
  created_at?: string | null;
}

let scriptPromise: Promise<boolean> | null = null;

export function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(false);
  }
  if ((window as any).Razorpay) {
    return Promise.resolve(true);
  }
  if (scriptPromise) {
    return scriptPromise;
  }

  scriptPromise = new Promise<boolean>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${RAZORPAY_CHECKOUT_SCRIPT_URL}"]`
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean((window as any).Razorpay)), {
        once: true,
      });
      existing.addEventListener('error', () => resolve(false), { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = RAZORPAY_CHECKOUT_SCRIPT_URL;
    script.async = true;
    script.onload = () => resolve(Boolean((window as any).Razorpay));
    script.onerror = () => {
      scriptPromise = null;
      resolve(false);
    };
    document.head.appendChild(script);
  });

  return scriptPromise;
}

function tierFromAmount(amountInr: number): 'founder' | 'patron' | 'supporter' {
  if (amountInr >= 100) return 'founder';
  if (amountInr >= 50) return 'patron';
  return 'supporter';
}

/**
 * Strictly verifies a donation payment_id against Supabase `public.donations`
 * (or the `get-verified-donation` Edge Function for guest donors).
 * Never trusts URL params alone — requires `status === 'paid'` and matching `razorpay_payment_id`.
 */
export async function verifyDonationByPaymentId(
  rawPaymentId: string
): Promise<{ verified: boolean; donation: VerifiedDonation | null }> {
  const paymentId = String(rawPaymentId || '').trim();
  if (!paymentId || paymentId.length < 6 || !isSupabaseConfigured() || !supabase) {
    return { verified: false, donation: null };
  }

  // 1. Direct RLS-scoped check for authenticated trainers
  try {
    const { data, error } = await supabase
      .from('donations')
      .select(
        'razorpay_payment_id, razorpay_order_id, amount_inr, currency, status, user_id, created_at'
      )
      .eq('razorpay_payment_id', paymentId)
      .eq('status', 'paid')
      .maybeSingle();

    if (!error && data && data.status === 'paid' && data.razorpay_payment_id === paymentId) {
      const amountInr = Number(data.amount_inr || 0);
      if (amountInr >= MIN_DONATION_INR) {
        return {
          verified: true,
          donation: {
            verified: true,
            status: 'paid',
            razorpay_payment_id: data.razorpay_payment_id,
            razorpay_order_id: data.razorpay_order_id || null,
            amount_inr: amountInr,
            currency: data.currency || 'INR',
            supporter_tier: tierFromAmount(amountInr),
            is_registered_donor: Boolean(data.user_id),
            created_at: data.created_at || null,
          },
        };
      }
    }
  } catch {
    // Fall through to Edge Function lookup (required for guest donors)
  }

  // 2. Guest-safe Edge Function lookup
  try {
    const { data: fnData, error: fnErr } = await supabase.functions.invoke(
      'get-verified-donation',
      {
        body: { payment_id: paymentId },
      }
    );

    const d = fnData?.donation;
    if (
      !fnErr &&
      fnData?.verified === true &&
      d &&
      d.status === 'paid' &&
      d.razorpay_payment_id === paymentId &&
      Number(d.amount_inr) >= MIN_DONATION_INR
    ) {
      const amountInr = Number(d.amount_inr);
      return {
        verified: true,
        donation: {
          verified: true,
          status: 'paid',
          razorpay_payment_id: d.razorpay_payment_id,
          razorpay_order_id: d.razorpay_order_id || null,
          amount_inr: amountInr,
          currency: d.currency || 'INR',
          supporter_tier: d.supporter_tier || tierFromAmount(amountInr),
          is_registered_donor: Boolean(d.is_registered_donor),
          created_at: d.created_at || null,
        },
      };
    }
  } catch {
    // Verification failed
  }

  return { verified: false, donation: null };
}

export interface StartDonationCheckoutOptions {
  amountInr: number;
  donorName?: string;
  userEmail?: string;
  onSuccess?: (verifiedDonation: VerifiedDonation) => void | Promise<void>;
  onDismiss?: () => void;
  onError?: (message: string, paymentId?: string) => void;
}

export interface StartDonationCheckoutResult {
  ok: boolean;
  opened?: boolean;
  cancelled?: boolean;
  fallbackToUpi?: boolean;
  error?: string;
}

async function invokeLocalServerFallback(
  endpointPath: string,
  body: Record<string, unknown>
): Promise<{ data: any; error: any }> {
  if (typeof window === 'undefined' || typeof fetch !== 'function') {
    return { data: null, error: new Error('Local API fallback unavailable in non-browser environment.') };
  }
  try {
    let authToken = '';
    if (supabase?.auth?.getSession) {
      const { data: sessionData } = await supabase.auth.getSession().catch(() => ({ data: null }));
      authToken = sessionData?.session?.access_token || '';
    }
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) headers.Authorization = `Bearer ${authToken}`;

    const res = await fetch(endpointPath, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
    const parsed = await res.json().catch(() => null);
    if (!res.ok || !parsed) {
      return {
        data: parsed,
        error: new Error(parsed?.error || `Request failed (${res.status})`),
      };
    }
    return { data: parsed, error: null };
  } catch (err) {
    return { data: null, error: err };
  }
}

async function invokeWithFallback(
  primaryFn: string,
  fallbackFn: string,
  localApiPath: string,
  body: Record<string, unknown>
): Promise<{ data: any; error: any }> {
  if (isSupabaseConfigured() && supabase?.functions?.invoke) {
    const first = await supabase.functions.invoke(primaryFn, { body });
    if (!first.error && first.data && !first.data?.error) return first;

    const second = await supabase.functions.invoke(fallbackFn, { body });
    if (!second.error && second.data && !second.data?.error) return second;
  }

  // Seamless local server-side Vite middleware fallback for Test Mode dev/preview
  // when Supabase Edge Functions have not been deployed yet (secret stays strictly server-side!)
  return invokeLocalServerFallback(localApiPath, body);
}

export async function startDonationCheckout({
  amountInr,
  donorName,
  userEmail,
  onSuccess,
  onDismiss,
  onError,
}: StartDonationCheckoutOptions): Promise<StartDonationCheckoutResult> {
  const cleanAmount = Number(amountInr);
  if (
    !Number.isInteger(cleanAmount) ||
    cleanAmount < MIN_DONATION_INR ||
    cleanAmount > MAX_DONATION_INR
  ) {
    const msg =
      cleanAmount > MAX_DONATION_INR
        ? `Maximum single donation is ₹${MAX_DONATION_INR.toLocaleString('en-IN')}.`
        : `Minimum voluntary donation is ₹${MIN_DONATION_INR}.`;
    onError?.(msg);
    return { ok: false, error: msg };
  }

  const { data: orderData, error: orderErr } = await invokeWithFallback(
    'create-razorpay-order',
    'create-donation-order',
    '/api/razorpay/create-order',
    {
      amount_inr: cleanAmount,
      donor_name: donorName?.trim() || undefined,
    }
  );

  const resolvedOrderId = orderData?.orderId || orderData?.order_id || '';
  if (orderErr || !resolvedOrderId) {
    const msg =
      orderData?.error ||
      orderErr?.message ||
      'Razorpay checkout is not configured yet. You can donate directly via UPI QR below.';
    return {
      ok: false,
      fallbackToUpi: true,
      error: msg,
    };
  }

  const loaded = await loadRazorpayScript();
  if (!loaded || typeof window === 'undefined' || !(window as any).Razorpay) {
    return {
      ok: false,
      fallbackToUpi: true,
      error: 'Unable to load Razorpay Checkout script. Please use direct UPI QR below.',
    };
  }

  // Only public Razorpay Key ID is ever used in the browser (NEVER RAZORPAY_KEY_SECRET)
  const keyId =
    orderData.keyId ||
    orderData.key_id ||
    (typeof import.meta !== 'undefined' ? (import.meta as any).env?.VITE_RAZORPAY_KEY_ID : '') ||
    '';

  if (!keyId) {
    return {
      ok: false,
      fallbackToUpi: true,
      error: 'Missing Razorpay Key ID. Configure RAZORPAY_KEY_ID in Supabase secrets or use direct UPI QR.',
    };
  }

  return new Promise<StartDonationCheckoutResult>((resolve) => {
    try {
      const rzp = new (window as any).Razorpay({
        key: keyId,
        amount: orderData.amount || cleanAmount * 100,
        currency: orderData.currency || 'INR',
        name: 'Pokémon Legends',
        description: `Voluntary Support Donation (₹${cleanAmount})`,
        order_id: resolvedOrderId,
        method: {
          upi: true,
          card: true,
          wallet: true,
          netbanking: true,
        },
        config: {
          display: {
            blocks: {
              upi_block: {
                name: 'Pay via UPI (GPay, PhonePe, Paytm, BHIM)',
                instruments: [{ method: 'upi' }],
              },
              cards_wallets: {
                name: 'Cards & Wallets',
                instruments: [{ method: 'card' }, { method: 'wallet' }],
              },
            },
            sequence: ['block.upi_block', 'block.cards_wallets'],
            preferences: { show_default_blocks: true },
          },
        },
        theme: {
          color: '#f59e0b',
          backdrop_color: 'rgba(7, 11, 20, 0.84)',
        },
        prefill: {
          name: donorName?.trim() || undefined,
          email: userEmail?.trim() || undefined,
        },
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          try {
            const { data: verifyData, error: verifyErr } = await invokeWithFallback(
              'verify-razorpay-payment',
              'verify-donation-payment',
              '/api/razorpay/verify-payment',
              {
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              }
            );

            const isVerified = verifyData?.success === true || verifyData?.verified === true;
            if (verifyErr || !isVerified) {
              const errMsg = `${
                verifyData?.error ||
                verifyErr?.message ||
                'Payment verification failed.'
              } (Payment ID: ${response.razorpay_payment_id})`;
              onError?.(errMsg, response.razorpay_payment_id);
              resolve({ ok: false, error: errMsg });
              return;
            }

            const verifiedAmount = Number(verifyData.amount_inr || cleanAmount);
            const verifiedDonation: VerifiedDonation = {
              verified: true,
              status: 'paid',
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              amount_inr: verifiedAmount,
              currency: 'INR',
              supporter_tier: verifyData.supporter_tier || tierFromAmount(verifiedAmount),
              total_donated_inr: Number(verifyData.total_donated_inr || verifiedAmount),
              updatedTotal:
                typeof verifyData.updatedTotal === 'number' ? verifyData.updatedTotal : null,
              supporterCount:
                typeof verifyData.supporterCount === 'number' ? verifyData.supporterCount : null,
              monthLabel: typeof verifyData.monthLabel === 'string' ? verifyData.monthLabel : null,
              created_at: new Date().toISOString(),
            };

            if (typeof window !== 'undefined' && window.history?.replaceState) {
              const targetUrl = `/donate?thanks=true&payment_id=${encodeURIComponent(
                response.razorpay_payment_id
              )}`;
              window.history.replaceState({ verifiedDonation }, '', targetUrl);
            }

            await onSuccess?.(verifiedDonation);
            resolve({ ok: true, opened: true });
          } catch (err) {
            const errMsg = `${
              err instanceof Error ? err.message : 'Unable to verify Razorpay donation.'
            } (Payment ID: ${response.razorpay_payment_id})`;
            onError?.(errMsg, response.razorpay_payment_id);
            resolve({ ok: false, error: errMsg });
          }
        },
        modal: {
          ondismiss: () => {
            onDismiss?.();
            resolve({ ok: false, opened: true, cancelled: true });
          },
        },
      });

      rzp.on?.('payment.failed', (failureResp: any) => {
        const failedPayId = failureResp?.error?.metadata?.payment_id || '';
        const reason = `${
          failureResp?.error?.description || 'Razorpay payment failed. Please try again.'
        }${failedPayId ? ` (Payment ID: ${failedPayId})` : ''}`;
        onError?.(reason, failedPayId || undefined);
        resolve({ ok: false, opened: true, error: reason });
      });

      rzp.open();
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Failed to open Razorpay Checkout.';
      onError?.(errMsg);
      resolve({ ok: false, fallbackToUpi: true, error: errMsg });
    }
  });
}

// Legacy alias kept safe so any existing import never breaks
export const startProPassCheckout = startDonationCheckout;
