import { isSupabaseConfigured, supabase } from './supabaseClient.js';
import { SERVER_GOAL_INR, isValidDonationAmount } from '../config/donations.js';

export const ANONYMOUS_TRAINER = 'Anonymous Trainer';

/**
 * This month's confirmed total (India time), or null when it could not be loaded.
 * Uses the `get_monthly_donation_total` RPC, which since Migration 074 sums manually
 * verified donations plus paid Razorpay orders.
 */
export async function fetchServerGoalRaised() {
  if (!isSupabaseConfigured() || !supabase) return 0;
  try {
    const { data, error } = await supabase.rpc('get_monthly_donation_total');
    if (error) return null;
    const row = Array.isArray(data) ? data[0] : data;
    return Math.max(0, Number(row?.total_inr) || 0);
  } catch {
    return null;
  }
}

/** Latest verified supporters, newest first. Empty on any failure so the strip just hides. */
export async function fetchRecentSupporters(limit = 5) {
  if (!isSupabaseConfigured() || !supabase) return [];
  try {
    const { data, error } = await supabase
      .from('donations')
      .select('id, trainer_name, amount_inr')
      .eq('status', 'verified')
      .order('created_at', { ascending: false })
      .limit(limit);
    return error || !Array.isArray(data) ? [] : data;
  } catch {
    return [];
  }
}

/** Records a self-reported UPI payment as `pending`. Throws a readable Error on failure. */
export async function submitPendingDonation({ trainerName, amountInr, utrLast4 }) {
  const name = String(trainerName || '').trim().replace(/^@+/, '').slice(0, 40);
  const utr = String(utrLast4 || '').trim();

  if (!isValidDonationAmount(amountInr)) {
    throw new Error('Enter a whole amount between ₹20 and ₹1,00,000.');
  }
  if (utr && !/^\d{4}$/.test(utr)) {
    throw new Error('UTR should be exactly the last 4 digits, or left empty.');
  }
  if (!isSupabaseConfigured() || !supabase) {
    throw new Error('Online features are off here, so this could not be saved.');
  }

  // No .select(): visitors are not allowed to read pending rows back.
  const { error } = await supabase.from('donations').insert({
    trainer_name: name || ANONYMOUS_TRAINER,
    amount_inr: Number(amountInr),
    utr_ref: utr || null,
    status: 'pending',
  });
  if (error) {
    throw new Error('Could not save that right now. Please try again in a moment.');
  }
}

export function getServerGoalProgress(raisedInr, goalInr = SERVER_GOAL_INR) {
  const raised = Math.max(0, Number(raisedInr) || 0);
  const exact = (raised / goalInr) * 100;
  // Never round a started goal down to 0%, or an unfinished one up to 100%.
  const percent = raised > 0 ? Math.max(1, Math.floor(exact)) : 0;

  let message;
  if (raised <= 0) {
    message = "Be the first trainer to fuel this month's servers!";
  } else if (raised < goalInr) {
    message = `₹${(goalInr - raised).toLocaleString('en-IN')} more to cover this month's server bill!`;
  } else {
    message =
      '🎉 Monthly server goal reached! Extra support goes toward next month & new modes.';
  }
  return { raised, percent, barPercent: Math.min(100, percent), message };
}

export function formatSupporterName(trainerName) {
  const name = String(trainerName || '').trim().replace(/^@+/, '');
  return !name || name === ANONYMOUS_TRAINER ? ANONYMOUS_TRAINER : `@${name}`;
}
