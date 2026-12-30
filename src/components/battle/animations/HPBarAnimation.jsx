import { useEffect, useRef, useState } from 'react';
import { prefersReducedMotionSafe } from './typeEffectConfig.js';

function getBarFillClass(pct) {
  if (pct > 50) return 'bg-emerald-500';
  if (pct >= 20) return 'bg-amber-400';
  return 'bg-rose-500';
}

/**
 * Smooth HP bar with an animated delayed damage-drain trail so heavy hits
 * visibly deplete HP without interfering with authoritative HP values.
 */
export default function HPBarAnimation({
  currentHp = 0,
  maxHp = 100,
  heightClass = 'h-2.5',
  trackClass = 'bg-slate-900 border border-slate-800',
  alignRight = false,
  className = '',
}) {
  const safeMax = Math.max(1, Number(maxHp) || 1);
  const safeHp = Math.max(0, Math.min(safeMax, Number(currentHp) || 0));
  const targetPct = Math.round((safeHp / safeMax) * 100);

  const [trailPct, setTrailPct] = useState(targetPct);
  const prevPctRef = useRef(targetPct);

  useEffect(() => {
    if (prefersReducedMotionSafe() || targetPct >= prevPctRef.current) {
      prevPctRef.current = targetPct;
      setTrailPct(targetPct);
      return undefined;
    }

    const oldPct = prevPctRef.current;
    prevPctRef.current = targetPct;
    setTrailPct(oldPct);

    const timer = setTimeout(() => {
      setTrailPct(targetPct);
    }, 240);

    return () => clearTimeout(timer);
  }, [targetPct]);

  return (
    <div
      role="progressbar"
      aria-valuenow={safeHp}
      aria-valuemin={0}
      aria-valuemax={safeMax}
      className={`relative rounded-full overflow-hidden ${heightClass} ${trackClass} ${className}`}
    >
      {/* Delayed trailing damage bar */}
      <div
        aria-hidden="true"
        data-testid="hp-trail-bar"
        className={`absolute inset-y-0 ${alignRight ? 'right-0' : 'left-0'} bg-amber-300/75 transition-all duration-500 ease-out`}
        style={{ width: `${Math.max(targetPct, trailPct)}%` }}
      />
      {/* Authoritative HP bar */}
      <div
        data-testid="hp-fill-bar"
        className={`relative h-full ${alignRight ? 'ml-auto' : ''} transition-all duration-300 ease-out ${getBarFillClass(
          targetPct
        )}`}
        style={{ width: `${targetPct}%` }}
      />
    </div>
  );
}
