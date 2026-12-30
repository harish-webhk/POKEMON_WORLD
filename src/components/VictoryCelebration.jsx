import { useEffect, useId, useRef, useState } from 'react';
import { Crown, ShieldAlert, Sparkles, Trophy } from 'lucide-react';

export const DEFAULT_STAR_DELAYS_MS = Object.freeze([240, 620, 1000]);
export const DEFAULT_BADGE_DELAY_MS = 1420;
export const ZERO_STAR_BADGE_DELAY_MS = 380;

const STAR_SPARKLES = [
  { top: '2%', left: '50%', color: 'bg-amber-100', delay: '0ms' },
  { top: '22%', left: '94%', color: 'bg-cyan-300', delay: '60ms' },
  { top: '86%', left: '88%', color: 'bg-amber-300', delay: '110ms' },
  { top: '86%', left: '12%', color: 'bg-violet-300', delay: '90ms' },
  { top: '22%', left: '6%', color: 'bg-yellow-200', delay: '40ms' },
];

export function prefersReducedMotion() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return Boolean(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

function PokeballCrestSvg({ className = 'w-4 h-4' }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="none">
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="2" />
      <path d="M2 12h7.2M14.8 12H22" stroke="currentColor" strokeWidth="2" />
      <circle cx="12" cy="12" r="2.8" fill="currentColor" />
    </svg>
  );
}

function DimensionalVictoryStar({ lit, revealed, elevated = false, gradId, rimId, sizeClass }) {
  const animClass = !revealed
    ? 'opacity-0 scale-50'
    : lit
      ? 'animate-victory-star'
      : 'animate-victory-star-dim opacity-35 scale-90';

  return (
    <div className={`relative flex items-center justify-center ${elevated ? '-translate-y-2.5' : ''}`}>
      {lit && revealed && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-3 rounded-full blur-xl opacity-65"
          style={{
            background:
              'radial-gradient(circle, rgba(253,224,71,0.55) 0%, rgba(245,158,11,0.22) 55%, transparent 78%)',
          }}
        />
      )}
      <svg
        viewBox="0 0 64 64"
        aria-hidden="true"
        className={`relative ${sizeClass} ${animClass}`}
      >
        <defs>
          <linearGradient id={gradId} x1="15%" y1="6%" x2="86%" y2="94%">
            <stop offset="0%" stopColor="#fffef2" />
            <stop offset="28%" stopColor="#fde047" />
            <stop offset="68%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#d97706" />
          </linearGradient>
          <linearGradient id={rimId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fef9c3" />
            <stop offset="100%" stopColor="#f59e0b" />
          </linearGradient>
        </defs>
        <path
          d="M32 3.5L40.4 20.9L59.5 23.5L45.5 36.8L49.1 55.8L32 46.5L14.9 55.8L18.5 36.8L4.5 23.5L23.6 20.9Z"
          fill={lit ? `url(#${gradId})` : '#172133'}
          stroke={lit ? `url(#${rimId})` : '#334155'}
          strokeWidth={lit ? '2.2' : '1.8'}
          strokeLinejoin="round"
        />
        {lit && (
          <>
            <path
              d="M32 7.5L38.4 21.3L53.4 23.3L42.4 33.8L45.2 48.6L32 41.3Z"
              fill="rgba(255,255,255,0.24)"
            />
            <path
              d="M32 10L35.8 20.5L23.8 22.1Z"
              fill="rgba(255,255,255,0.42)"
            />
          </>
        )}
      </svg>
    </div>
  );
}

/**
 * Sequential Three-Star Pokémon Championship Victory Celebration.
 * - Stars start hidden, animate in one by one with scale + rotation + golden glow + sparkles.
 * - Awarded gold stars (1–3) reflect real battle performance; defeat awards 0 gold stars.
 * - Victory banner, trophy badge, winner name, star count, and performance label animate in
 *   after the star sequence completes.
 * - React 19 StrictMode safe: `completedKeyRef` only latches after sequence finishes.
 */
export default function VictoryCelebration({
  celebrationKey,
  winnerName = 'Champion',
  loserName = '',
  winnerIsCpu = false,
  isDefeat = false,
  earnedStars = 3,
  difficultyLabel = 'DOMINANT VICTORY',
  finalScoreLabel = '',
  headlineText = '',
  compact = false,
  starDelays = DEFAULT_STAR_DELAYS_MS,
  badgeDelay = DEFAULT_BADGE_DELAY_MS,
}) {
  const safeEarnedStars = isDefeat
    ? 0
    : Math.max(0, Math.min(3, Math.round(Number(earnedStars) || 0)));

  const uid = useId().replace(/:/g, '');
  const reducedMotion = prefersReducedMotion();

  const [revealedCount, setRevealedCount] = useState(() => (reducedMotion ? 3 : 0));
  const [litStars, setLitStars] = useState(() => (reducedMotion ? safeEarnedStars : 0));
  const [badgeVisible, setBadgeVisible] = useState(() => reducedMotion);
  const completedKeyRef = useRef(null);

  useEffect(() => {
    if (!celebrationKey) return undefined;
    const runSignature = `${celebrationKey}:${safeEarnedStars}:${isDefeat ? 'defeat' : 'win'}`;

    if (prefersReducedMotion()) {
      completedKeyRef.current = runSignature;
      setRevealedCount(3);
      setLitStars(safeEarnedStars);
      setBadgeVisible(true);
      return undefined;
    }

    if (completedKeyRef.current === runSignature) {
      return undefined;
    }

    setRevealedCount(0);
    setLitStars(0);
    setBadgeVisible(false);

    const timers = [];
    for (let i = 0; i < 3; i++) {
      const delayMs = starDelays[i] ?? (i + 1) * 360;
      timers.push(
        setTimeout(() => {
          setRevealedCount(i + 1);
          if (i < safeEarnedStars) {
            setLitStars(i + 1);
          }
        }, delayMs)
      );
    }

    const effectiveBadgeDelay =
      safeEarnedStars === 0
        ? Math.max(ZERO_STAR_BADGE_DELAY_MS, (starDelays[2] ?? 1000) + 180)
        : Math.max(badgeDelay, (starDelays[2] ?? 1000) + 340);

    timers.push(
      setTimeout(() => {
        completedKeyRef.current = runSignature;
        setBadgeVisible(true);
      }, effectiveBadgeDelay)
    );

    return () => {
      for (const id of timers) clearTimeout(id);
    };
  }, [celebrationKey, safeEarnedStars, isDefeat, starDelays, badgeDelay]);

  const showDefeatPresentation = isDefeat || safeEarnedStars === 0;
  const effectiveHeadline = headlineText || `${String(winnerName || 'Champion').toUpperCase()} WINS!`;

  return (
    <div
      data-testid="victory-celebration"
      data-celebration-key={celebrationKey || ''}
      data-earned-stars={safeEarnedStars}
      data-lit-stars={litStars}
      data-revealed-stars={revealedCount}
      data-badge-visible={String(badgeVisible)}
      data-winner-name={winnerName}
      data-defeat={String(showDefeatPresentation)}
      className={`relative flex flex-col items-center text-center gap-3.5 py-2 ${
        compact ? 'w-full max-w-xl mx-auto' : 'w-full max-w-2xl'
      }`}
    >
      {/* Subtle Ambient Stadium Glow Behind Stars (No cramped dark rectangle box) */}
      {!showDefeatPresentation && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-6 left-1/2 -translate-x-1/2 w-80 h-44 rounded-full opacity-70 animate-victory-rays blur-2xl"
          style={{
            background:
              'radial-gradient(ellipse at center, rgba(251,191,36,0.28) 0%, rgba(34,211,238,0.12) 52%, transparent 78%)',
          }}
        />
      )}

      {/* Horizontal Three-Star Showcase */}
      <div
        role="img"
        aria-label={
          showDefeatPresentation
            ? '0 of 3 victory stars earned (Defeat)'
            : `${litStars} of 3 victory stars awarded (${difficultyLabel})`
        }
        className="relative z-10 inline-flex items-end justify-center gap-3 sm:gap-5 pt-3 pb-1 min-h-[5.75rem] sm:min-h-[6.75rem]"
      >
        {[1, 2, 3].map((starNumber) => {
          const isRevealed = revealedCount >= starNumber;
          const isLit = isRevealed && litStars >= starNumber;
          return (
            <div
              key={starNumber}
              data-testid={`victory-star-${starNumber}`}
              data-lit={String(isLit)}
              data-revealed={String(isRevealed)}
              className="relative flex items-center justify-center"
            >
              {isLit && (
                <div aria-hidden="true" className="pointer-events-none absolute -inset-2.5">
                  {STAR_SPARKLES.map((pt, idx) => (
                    <span
                      key={idx}
                      style={{ top: pt.top, left: pt.left, animationDelay: pt.delay }}
                      className={`animate-victory-sparkle absolute w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full ${pt.color} shadow-[0_0_10px_rgba(251,191,36,0.95)]`}
                    />
                  ))}
                </div>
              )}

              <DimensionalVictoryStar
                lit={isLit}
                revealed={isRevealed}
                elevated={starNumber === 2}
                gradId={`vstar-grad-${uid}-${starNumber}`}
                rimId={`vstar-rim-${uid}-${starNumber}`}
                sizeClass={
                  compact
                    ? starNumber === 2
                      ? 'w-16 h-16 sm:w-20 sm:h-20'
                      : 'w-14 h-14 sm:w-16 sm:h-16'
                    : starNumber === 2
                      ? 'w-20 h-20 sm:w-24 sm:h-24'
                      : 'w-16 h-16 sm:w-20 sm:h-20'
                }
              />
            </div>
          );
        })}
      </div>

      {/* Sequential Reveal: Pokémon Victory Banner / Trophy Badge OR Defeat Presentation */}
      {badgeVisible && (
        <div
          data-testid={showDefeatPresentation ? 'defeat-presentation' : 'victory-champion-badge'}
          className="animate-victory-badge relative z-10 w-full flex flex-col items-center gap-2.5"
        >
          {showDefeatPresentation ? (
            /* Zero-star Defeat Presentation — NO victory banner or trophy badge */
            <div className="w-full max-w-lg rounded-2xl border border-rose-500/45 bg-gradient-to-b from-[#1F121D]/90 to-[#0C111E]/95 px-5 py-4 space-y-2 shadow-[0_12px_32px_rgba(0,0,0,0.4)]">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-rose-500/15 border border-rose-400/45 text-[11px] font-black uppercase tracking-[0.22em] text-rose-300">
                <ShieldAlert className="w-3.5 h-3.5" />
                DEFEAT · 0 / 3 STARS
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-black uppercase tracking-tight text-white">
                {winnerName} WINS!
              </h2>
              {loserName && (
                <p className="text-xs text-slate-300">
                  <strong className="text-rose-300">{loserName}</strong> was defeated in battle. Regroup and challenge again!
                </p>
              )}
              {finalScoreLabel && (
                <div className="font-mono-num text-xs font-bold text-slate-300">
                  Final Score: <strong className="text-rose-300">{finalScoreLabel}</strong>
                </div>
              )}
            </div>
          ) : (
            /* 1–3 Star Pokémon Victory Banner + Golden Trophy Badge + Winner Announcement */
            <>
              {/* Pokémon-themed Victory Ribbon Banner */}
              <div className="relative w-full max-w-md">
                <div className="relative overflow-hidden rounded-2xl border border-amber-300/80 bg-gradient-to-r from-amber-600/35 via-amber-400/30 to-amber-600/35 px-5 py-2 shadow-[0_0_28px_rgba(251,191,36,0.34)]">
                  <span
                    aria-hidden="true"
                    className="animate-victory-badge-sheen pointer-events-none absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-amber-100/40 to-transparent"
                  />
                  <div className="relative z-10 flex items-center justify-center gap-2.5 text-amber-200">
                    <PokeballCrestSvg className="w-4 h-4 text-cyan-300 shrink-0" />
                    <span className="font-display text-sm sm:text-base font-black uppercase tracking-[0.28em] drop-shadow">
                      {safeEarnedStars === 3 ? 'VICTORY · CHAMPION!' : 'VICTORY!'}
                    </span>
                    <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
                  </div>
                </div>
              </div>

              {/* Golden Trophy Badge + Star Rating + Performance Label */}
              <div className="flex flex-wrap items-center justify-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-r from-amber-400 to-yellow-300 text-slate-950 font-black text-[11px] uppercase tracking-[0.16em] shadow-[0_0_18px_rgba(251,191,36,0.42)]">
                  <Trophy className="w-3.5 h-3.5" />
                  {winnerIsCpu ? 'CPU CHAMPION' : 'WINNER'}
                </span>
                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-amber-400/15 border border-amber-400/50 text-amber-200 font-mono-num text-[11px] font-black tracking-wider">
                  <Crown className="w-3 h-3 text-amber-300" />
                  {safeEarnedStars} / 3 STARS
                </span>
                <span className="inline-flex items-center px-3 py-1 rounded-full bg-cyan-500/15 border border-cyan-400/45 text-cyan-200 text-[11px] font-black uppercase tracking-wider">
                  {difficultyLabel}
                </span>
              </div>

              {/* Smooth Winner Announcement */}
              <div className="animate-victory-winner space-y-1 pt-0.5">
                <h2 className="font-display text-3xl sm:text-5xl font-black uppercase text-white tracking-tight drop-shadow-[0_4px_20px_rgba(251,191,36,0.22)]">
                  {effectiveHeadline}
                </h2>
                {finalScoreLabel && (
                  <p className="text-xs sm:text-sm text-slate-300 font-mono-num">
                    Final Score: <strong className="text-amber-300">{finalScoreLabel}</strong>
                  </p>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
