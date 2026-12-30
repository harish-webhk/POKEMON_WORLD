import { useEffect, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Gift, X } from 'lucide-react';
import {
  DAILY_LOOP_BONUS_REWARD,
  DAILY_LOOP_STEPS,
  DAILY_LOOP_UPDATED_EVENT,
  claimDailyLoopBonus,
  readDailyLoopCollapsed,
  readDailyLoopState,
  writeDailyLoopCollapsed,
} from '../../utils/dailyLoopTracker.js';
import { playSfx } from '../../lib/audioEngine.ts';

const ACCENT_STYLES = {
  emerald: {
    modeChip: 'text-amber-100 hover:text-slate-950 hover:bg-amber-300 border-amber-400/45 bg-slate-950/60',
  },
  cyan: {
    modeChip: 'text-amber-100 hover:text-slate-950 hover:bg-amber-300 border-amber-400/45 bg-slate-950/60',
  },
  amber: {
    modeChip: 'text-amber-100 hover:text-slate-950 hover:bg-amber-300 border-amber-400/45 bg-slate-950/60',
  },
};

export default function DailyLoopStrip({ userId = null, onLaunch, onClaimBonus }) {
  const [loopState, setLoopState] = useState(() => readDailyLoopState(userId));
  const [collapsed, setCollapsed] = useState(() => readDailyLoopCollapsed());

  useEffect(() => {
    setLoopState(readDailyLoopState(userId));
  }, [userId]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const sync = () => setLoopState(readDailyLoopState(userId));
    window.addEventListener(DAILY_LOOP_UPDATED_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(DAILY_LOOP_UPDATED_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, [userId]);

  const completedCount = DAILY_LOOP_STEPS.filter((s) => Boolean(loopState.completed?.[s.id])).length;
  const allCompleted = completedCount === DAILY_LOOP_STEPS.length;
  const bonusClaimed = Boolean(loopState.bonusClaimedAt);
  const nextPendingStep = DAILY_LOOP_STEPS.find((s) => !loopState.completed?.[s.id]) || null;

  const handleClaimBonus = () => {
    const result = claimDailyLoopBonus(userId);
    if (!result.claimed) return;
    setLoopState(result.state);
    onClaimBonus?.(result.reward || DAILY_LOOP_BONUS_REWARD);
  };

  const toggleCollapsed = () => {
    playSfx('sfx-ui-select', { forceGesture: true });
    setCollapsed((prev) => {
      const next = !prev;
      writeDailyLoopCollapsed(next);
      return next;
    });
  };

  if (collapsed) {
    return (
      <div
        data-testid="daily-loop-strip-collapsed"
        className="w-full flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cyan-300/25 bg-[#0b1326]/70 backdrop-blur-md px-3 py-1.5"
      >
        <button
          type="button"
          onClick={toggleCollapsed}
          className="inline-flex items-center gap-2 text-[11px] font-bold text-cyan-200 hover:text-white transition-colors cursor-pointer"
        >
          <span
            aria-hidden="true"
            className="w-2.5 h-2.5 rounded-full bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.85)] ring-2 ring-amber-300/35 shrink-0"
          />
          <span className="font-display uppercase tracking-wider text-white">Daily Loop</span>
          <span className="font-mono-num px-1.5 py-0.5 rounded-md bg-slate-900/90 border border-white/10 text-[10px] text-amber-200">
            {completedCount}/3
          </span>
          <span className="hidden sm:inline text-slate-300 font-normal">
            {nextPendingStep
              ? `Next: ${nextPendingStep.title} (${nextPendingStep.modesLabel})`
              : 'All 3 tasks completed!'}
          </span>
          <ChevronDown className="w-3.5 h-3.5 text-cyan-300" />
        </button>

        {allCompleted && !bonusClaimed && (
          <button
            type="button"
            data-testid="daily-loop-claim-bonus-btn"
            onClick={handleClaimBonus}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-gradient-to-r from-amber-400 via-yellow-300 to-orange-400 hover:brightness-110 text-slate-950 font-display text-[10px] font-black uppercase tracking-wider shadow-[0_0_16px_rgba(251,191,36,0.45)] cursor-pointer animate-pulse"
          >
            <Gift className="w-3.5 h-3.5 shrink-0" />
            <span>Claim +250 Coins · +150 XP</span>
          </button>
        )}

        {bonusClaimed && (
          <span
            data-testid="daily-loop-bonus-claimed"
            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-emerald-500/15 border border-emerald-400/40 text-[10px] font-black uppercase tracking-wider text-emerald-200"
          >
            <Check className="w-3 h-3 stroke-[3]" />
            <span>Bonus Claimed</span>
          </span>
        )}
      </div>
    );
  }

  return (
    <section
      aria-label="Daily Loop Guide"
      data-testid="daily-loop-strip"
      className="w-full rounded-2xl border border-cyan-300/25 bg-[#0b1326]/72 backdrop-blur-md px-3 py-2 shadow-[0_8px_28px_rgba(0,0,0,0.38)]"
    >
      <div className="flex flex-col lg:flex-row lg:items-center gap-2 lg:gap-3">
        {/* Compact Header + 3-Segment Progress Indicator */}
        <div className="flex items-center justify-between lg:justify-start gap-2 shrink-0">
          <div className="flex flex-col gap-1">
            <div className="inline-flex items-center gap-2">
              <span
                aria-hidden="true"
                className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                  allCompleted
                    ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)] ring-2 ring-emerald-300/35'
                    : 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.85)] ring-2 ring-amber-300/35'
                }`}
              />
              <span className="font-display text-[11px] font-black uppercase tracking-[0.12em] text-white whitespace-nowrap">
                Daily Loop
              </span>
              <span
                className={`font-mono-num px-1.5 py-0.5 rounded-md border text-[10px] font-black ${
                  allCompleted
                    ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                    : 'bg-amber-500/15 border-amber-400/45 text-amber-200'
                }`}
              >
                {completedCount}/3
              </span>
            </div>
            {/* 3-Segment Micro Progress Bar */}
            <div className="flex items-center gap-1 pl-4" aria-hidden="true">
              {DAILY_LOOP_STEPS.map((s) => {
                const isDone = Boolean(loopState.completed?.[s.id]);
                return (
                  <span
                    key={s.id}
                    className={`h-1 w-6 rounded-full transition-colors ${
                      isDone
                        ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.7)]'
                        : 'bg-amber-400/45'
                    }`}
                  />
                );
              })}
            </div>
          </div>
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label="Dismiss Daily Loop"
            title="Hide Daily Loop"
            className="lg:hidden inline-flex items-center justify-center w-6 h-6 rounded-lg border border-white/15 bg-slate-950/70 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* 3 Distinct Step Cards: Glowing Gold = TO DO, Dimmed Emerald = ✓ DONE */}
        <div className="flex-1 grid grid-cols-1 md:grid-cols-3 gap-2 min-w-0">
          {DAILY_LOOP_STEPS.map((step) => {
            const done = Boolean(loopState.completed?.[step.id]);
            const isNextUp = !done && nextPendingStep?.id === step.id;
            const style = ACCENT_STYLES[step.accent] || ACCENT_STYLES.amber;
            return (
              <div
                key={step.id}
                data-testid={`daily-loop-step-${step.number}`}
                data-step-status={done ? 'done' : 'todo'}
                onClick={() => onLaunch?.(step.primaryRoute)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onLaunch?.(step.primaryRoute);
                  }
                }}
                className={`group flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 transition-all cursor-pointer min-w-0 ${
                  done
                    ? 'border-emerald-500/30 bg-emerald-950/25 opacity-75 hover:opacity-100'
                    : isNextUp
                      ? 'border-amber-400/80 bg-amber-500/14 hover:bg-amber-500/20 shadow-[0_0_18px_rgba(251,191,36,0.18)] ring-1 ring-amber-300/30'
                      : 'border-amber-400/45 bg-amber-500/8 hover:bg-amber-500/15 hover:border-amber-300/75'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 text-[10px] font-black font-mono-num ${
                      done
                        ? 'bg-emerald-400 border-emerald-200 text-slate-950'
                        : 'bg-amber-400/25 border-amber-300 text-amber-200 shadow-[0_0_10px_rgba(251,191,36,0.35)]'
                    }`}
                  >
                    {done ? <Check className="w-3 h-3 stroke-[3]" /> : step.number}
                  </span>
                  <div className="min-w-0 leading-tight">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`text-[11px] font-black truncate ${
                          done
                            ? 'text-emerald-200/80 line-through decoration-emerald-400/60'
                            : 'text-white'
                        }`}
                      >
                        {step.number}. {step.title}
                      </span>
                      <span
                        className={`hidden xl:inline text-[10px] truncate ${
                          done ? 'text-slate-400/80' : 'text-amber-100/85'
                        }`}
                      >
                        · {step.subtitle}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 mt-0.5 flex-wrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onLaunch?.(step.primaryRoute);
                        }}
                        className={`px-1.5 py-0.2 rounded border text-[9px] font-bold transition-colors cursor-pointer ${
                          done
                            ? 'text-emerald-200/75 border-emerald-400/25 bg-slate-950/40 hover:text-white'
                            : style.modeChip
                        }`}
                      >
                        {step.primaryLabel}
                      </button>
                      <span className="text-[9px] text-slate-500">/</span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onLaunch?.(step.secondaryRoute);
                        }}
                        className={`px-1.5 py-0.2 rounded border text-[9px] font-bold transition-colors cursor-pointer ${
                          done
                            ? 'text-emerald-200/75 border-emerald-400/25 bg-slate-950/40 hover:text-white'
                            : style.modeChip
                        }`}
                      >
                        {step.secondaryLabel}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Crystal-Clear Status Pill: DONE vs GO -> */}
                {done ? (
                  <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-[9px] font-black uppercase tracking-wider text-emerald-200 shrink-0">
                    <Check className="w-2.5 h-2.5 stroke-[3]" />
                    <span>DONE</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[9px] font-black uppercase tracking-wider shadow-[0_0_10px_rgba(251,191,36,0.4)] group-hover:bg-amber-300 transition-colors shrink-0">
                    <span>{isNextUp ? 'GO' : 'TO DO'}</span>
                    <ChevronRight className="w-2.5 h-2.5 stroke-[3]" />
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {/* Completion Bonus Action or Reward Preview + Desktop Collapse Button */}
        <div className="flex items-center justify-end gap-2 shrink-0">
          {allCompleted && !bonusClaimed ? (
            <button
              type="button"
              data-testid="daily-loop-claim-bonus-btn"
              onClick={handleClaimBonus}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-amber-400 via-yellow-300 to-orange-400 hover:brightness-110 text-slate-950 font-display text-[11px] font-black uppercase tracking-wider shadow-[0_0_20px_rgba(251,191,36,0.5)] ring-1 ring-amber-200/80 transition-all cursor-pointer whitespace-nowrap"
            >
              <Gift className="w-3.5 h-3.5 shrink-0" />
              <span>Claim +250 Coins · +150 XP</span>
            </button>
          ) : bonusClaimed ? (
            <span
              data-testid="daily-loop-bonus-claimed"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-emerald-500/15 border border-emerald-400/45 text-[10px] font-black uppercase tracking-wider text-emerald-200 whitespace-nowrap"
            >
              <Check className="w-3.5 h-3.5 stroke-[3]" />
              <span>Daily Bonus Claimed</span>
            </span>
          ) : (
            <span
              title="Complete all 3 steps today to claim +250 PokéCoins, +150 Trainer XP, +3 Ultra Balls & +2 Razz Berries"
              className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-amber-500/10 border border-amber-400/30 text-[10px] font-bold text-amber-200/90 whitespace-nowrap"
            >
              <Gift className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span>3/3: +250 Coins · +3 Ultra Balls</span>
            </span>
          )}

          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label="Hide Daily Loop"
            title="Hide Daily Loop"
            className="hidden lg:inline-flex items-center justify-center w-7 h-7 rounded-lg border border-white/15 bg-slate-950/70 text-slate-400 hover:text-white hover:border-white/30 transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </section>
  );
}
