import React, { useEffect, useState } from 'react';
import { Flame, Gamepad2, Heart, HelpCircle, Zap } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../services/supabaseClient.js';
import { playSound } from '../services/soundManager.js';

export const MONTHLY_SUPPORT_GOAL_INR = 2000;

export interface MonthlyDonationSummary {
  totalInr: number;
  donorCount: number;
  monthLabel: string;
}

export function getCurrentIstMonthLabel(now: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'long',
      timeZone: 'Asia/Kolkata',
    }).format(now);
  } catch {
    return now.toLocaleString('en-US', { month: 'long' });
  }
}

export function computeMonthlyFundingPercent(
  totalInr: number,
  goalInr: number = MONTHLY_SUPPORT_GOAL_INR
): number {
  const safeTotal = Math.max(0, Number(totalInr) || 0);
  const safeGoal = Math.max(1, Number(goalInr) || MONTHLY_SUPPORT_GOAL_INR);
  return Math.min(100, Math.round((safeTotal / safeGoal) * 100));
}

export function getCurrentIstMonthKey(now: Date = new Date()): string {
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

export async function fetchMonthlyDonationTotal(): Promise<MonthlyDonationSummary> {
  const fallback: MonthlyDonationSummary = {
    totalInr: 0,
    donorCount: 0,
    monthLabel: getCurrentIstMonthLabel(),
  };

  if (!isSupabaseConfigured() || !supabase) {
    return fallback;
  }

  // 1. Primary: SECURITY DEFINER RPC `get_monthly_donation_total()`
  if (typeof supabase.rpc === 'function') {
    try {
      const { data, error } = await supabase.rpc('get_monthly_donation_total');
      if (!error && data) {
        const row = Array.isArray(data) ? data[0] : data;
        if (row) {
          return {
            totalInr: Math.max(0, Number(row.total_inr ?? 0) || 0),
            donorCount: Math.max(0, Number(row.donor_count ?? 0) || 0),
            monthLabel:
              typeof row.month_label === 'string' && row.month_label.trim().length > 0
                ? row.month_label.trim()
                : fallback.monthLabel,
          };
        }
      }
    } catch {
      // Fall through to public aggregate view
    }
  }

  // 2. Fallback: Safe public aggregate view `monthly_donation_totals` (Migration 068)
  try {
    const curKey = getCurrentIstMonthKey();
    const { data, error } = await supabase
      .from('monthly_donation_totals')
      .select('total_inr, supporter_count')
      .eq('month_key', curKey)
      .maybeSingle();
    if (!error && data) {
      return {
        totalInr: Math.max(0, Number(data.total_inr ?? 0) || 0),
        donorCount: Math.max(0, Number(data.supporter_count ?? 0) || 0),
        monthLabel: fallback.monthLabel,
      };
    }
  } catch {
    // Ignore view fallback errors
  }

  return fallback;
}

/**
 * Reusable Live ₹2,000 Monthly Support Goal Widget (Cyan-to-Gold Aurora theme).
 * Queries `public.get_monthly_donation_total()` safely for both guests and signed-in trainers.
 */
export default function SupportGoalWidget({
  goalInr = MONTHLY_SUPPORT_GOAL_INR,
  initialTotalInr = null,
  initialDonorCount = null,
  initialMonthLabel = null,
  overrideTotalInr = null,
  overrideDonorCount = null,
  refreshKey = 0,
  compact = false,
  onDonateClick,
  onNavigate,
}: {
  goalInr?: number;
  initialTotalInr?: number | null;
  initialDonorCount?: number | null;
  initialMonthLabel?: string | null;
  overrideTotalInr?: number | null;
  overrideDonorCount?: number | null;
  refreshKey?: number;
  compact?: boolean;
  onDonateClick?: () => void;
  onNavigate?: (route: string, param?: any) => void;
}) {
  const [summary, setSummary] = useState<MonthlyDonationSummary>(() => ({
    totalInr: initialTotalInr !== null ? Math.max(0, initialTotalInr) : 0,
    donorCount: initialDonorCount !== null ? Math.max(0, initialDonorCount) : 0,
    monthLabel: initialMonthLabel || getCurrentIstMonthLabel(),
  }));
  const [loading, setLoading] = useState(initialTotalInr === null);
  const [infoOpen, setInfoOpen] = useState(false);

  // Immediately reflect server-verified post-payment totals without waiting for a round-trip
  useEffect(() => {
    if (overrideTotalInr === null && overrideDonorCount === null) return;
    setSummary((prev) => ({
      ...prev,
      totalInr: overrideTotalInr !== null ? Math.max(0, overrideTotalInr) : prev.totalInr,
      donorCount: overrideDonorCount !== null ? Math.max(0, overrideDonorCount) : prev.donorCount,
    }));
    setLoading(false);
  }, [overrideTotalInr, overrideDonorCount]);

  useEffect(() => {
    if (initialTotalInr !== null && refreshKey === 0) return undefined;
    let active = true;
    fetchMonthlyDonationTotal().then((res) => {
      if (!active) return;
      setSummary(res);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [initialTotalInr, refreshKey]);

  const pct = computeMonthlyFundingPercent(summary.totalInr, goalInr);
  const formattedTotal = summary.totalInr.toLocaleString('en-IN');
  const formattedGoal = goalInr.toLocaleString('en-IN');

  const handleDonate = () => {
    playSound('click', { forceGesture: true });
    if (onDonateClick) {
      onDonateClick();
    } else if (onNavigate) {
      onNavigate('donate');
    }
  };

  return (
    <section
      data-testid="support-goal-widget"
      aria-label="Monthly Server Support Goal"
      className={`relative rounded-2xl bg-[#090f1d]/85 backdrop-blur-md border border-white/15 shadow-[0_12px_36px_rgba(0,0,0,0.45)] text-left ${
        compact ? 'p-3.5 sm:p-4 space-y-3' : 'p-4 sm:p-5 space-y-3.5'
      }`}
    >
      {/* Top Row: Heading + ? Popover + Cyan Donate Pill */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-sm sm:text-base font-black text-white tracking-tight">
            Help keep Pokémon Legends free
          </h2>
          <p className="text-[11px] sm:text-xs text-slate-300/90 mt-0.5">
            Built solo by an 18-year-old dev. I cover the servers myself.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="relative">
            <button
              type="button"
              data-testid="support-goal-info-btn"
              aria-label="How monthly support works"
              aria-expanded={infoOpen}
              onClick={() => setInfoOpen((prev) => !prev)}
              className="w-9 h-9 min-h-[36px] rounded-full bg-white/[0.07] hover:bg-white/[0.14] border border-white/15 text-slate-200 hover:text-cyan-200 flex items-center justify-center transition-colors cursor-pointer"
            >
              <HelpCircle className="w-4 h-4" />
            </button>

            {infoOpen && (
              <div
                data-testid="support-goal-info-popover"
                role="tooltip"
                className="absolute right-0 mt-2 w-64 sm:w-72 rounded-xl bg-[#0d1422]/95 backdrop-blur-xl border border-cyan-400/45 p-3 text-[11px] text-slate-200 leading-relaxed shadow-[0_14px_40px_rgba(0,0,0,0.7)] z-30"
              >
                <div className="font-black text-cyan-200 uppercase tracking-wider text-[10px] mb-1">
                  100% Transparent Server Goal
                </div>
                Every rupee goes toward Supabase realtime servers, hosting, and new free modes.
                Counts only verified Razorpay donations for {summary.monthLabel} (IST) and resets
                each month. All game modes stay 100% free forever.
              </div>
            )}
          </div>

          <button
            type="button"
            data-testid="support-widget-donate-btn"
            onClick={handleDonate}
            className="min-h-[40px] px-4 py-1.5 rounded-full bg-gradient-to-r from-cyan-400 via-sky-400 to-teal-300 hover:brightness-110 text-slate-950 font-black text-xs tracking-wide inline-flex items-center gap-1.5 shadow-[0_0_22px_rgba(34,211,238,0.45)] transition-all cursor-pointer"
          >
            <Heart className="w-3.5 h-3.5 fill-white text-white" />
            <span>Donate</span>
          </button>
        </div>
      </div>

      {/* Month Label + Live ₹ Total & Cyan-to-Gold Aurora Progress Bar */}
      <div className="space-y-1.5">
        <div className="flex items-baseline justify-between gap-2 text-xs sm:text-sm">
          <span className="font-bold text-slate-100">{summary.monthLabel}</span>
          <span
            data-testid="support-goal-amount-text"
            className="font-mono-num font-black"
          >
            <span className="text-amber-300">₹{formattedTotal}</span>{' '}
            <span className="text-slate-400 font-semibold">of</span>{' '}
            <span className="text-cyan-300">₹{formattedGoal}</span>
          </span>
        </div>

        {/* Cyan-to-Gold Aurora Progress Track */}
        <div
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`${summary.monthLabel} funding progress: ${pct}%`}
          className="relative h-3 w-full rounded-full bg-slate-900/95 border border-white/10 overflow-hidden"
        >
          <div
            data-testid="support-goal-progress-bar"
            style={{ width: `${Math.max(pct > 0 ? 4 : 0, pct)}%` }}
            className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-emerald-300 to-amber-300 shadow-[0_0_18px_rgba(251,191,36,0.65)] transition-all duration-700"
          />
        </div>

        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span>
            {loading
              ? 'Syncing live monthly total…'
              : summary.donorCount > 0
                ? `${summary.donorCount} trainer supporter${summary.donorCount === 1 ? '' : 's'} this month`
                : 'Be the first supporter this month!'}
          </span>
          <span data-testid="support-goal-percent" className="font-mono-num font-bold text-slate-300">
            {pct}% Funded
          </span>
        </div>
      </div>

      {/* 3 Transparent Funding Allocation Chips */}
      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-cyan-500/12 border border-cyan-400/35 text-[10px] sm:text-[11px] font-bold text-cyan-200">
          <Zap className="w-3 h-3 text-cyan-300 shrink-0" />
          <span>Fast Online Servers &amp; Friends Hub</span>
        </span>
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/12 border border-amber-400/35 text-[10px] sm:text-[11px] font-bold text-amber-200">
          <Flame className="w-3 h-3 text-orange-400 shrink-0" />
          <span>Arena 3D &amp; Auto Battle Upgrades</span>
        </span>
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-violet-500/15 border border-violet-400/35 text-[10px] sm:text-[11px] font-bold text-violet-200">
          <Gamepad2 className="w-3 h-3 text-violet-300 shrink-0" />
          <span>More Free Games</span>
        </span>
      </div>
    </section>
  );
}
