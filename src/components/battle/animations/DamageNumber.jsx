import { classifyEffectivenessBanner } from './typeEffectConfig.js';

const BADGE_TONE_CLASSES = {
  crit: 'bg-rose-500/95 border-amber-200 text-white shadow-[0_0_18px_rgba(244,63,94,0.8)]',
  super: 'bg-amber-400/95 border-yellow-100 text-slate-950 shadow-[0_0_16px_rgba(251,191,36,0.75)]',
  resist: 'bg-slate-800/95 border-slate-500/60 text-slate-200',
  immune: 'bg-slate-900/95 border-slate-500/70 text-slate-200',
  miss: 'bg-slate-800/95 border-sky-400/40 text-sky-200',
  guard: 'bg-cyan-400/95 border-white text-slate-950 shadow-[0_0_16px_rgba(34,211,238,0.7)]',
  status: 'bg-purple-600/90 border-purple-300/70 text-white',
  heal: 'bg-emerald-500/90 border-emerald-200 text-slate-950',
};

/**
 * Floating anime-style damage/heal number + effectiveness/critical/guard indicator.
 */
export default function DamageNumber({
  eventKey = '',
  damage = 0,
  healAmount = 0,
  effectiveness = null,
  isCrit = false,
  isProtected = false,
  isImmune = false,
  isMissed = false,
  statusLabel = null,
  statLabel = null,
}) {
  const banners = classifyEffectivenessBanner({
    effectiveness,
    isCrit,
    isProtected,
    isImmune,
    isMissed,
  });

  if (statusLabel) {
    banners.push({ text: String(statusLabel).toUpperCase(), tone: 'status' });
  }
  if (statLabel) {
    banners.push({ text: String(statLabel).toUpperCase(), tone: 'guard' });
  }

  const hasDamage = Number(damage) > 0;
  const hasHeal = Number(healAmount) > 0;

  if (!hasDamage && !hasHeal && banners.length === 0) return null;

  return (
    <div
      key={`dmg-${eventKey}`}
      data-testid="floating-damage-number"
      className="animate-battle-float-dmg pointer-events-none absolute left-1/2 -top-4 z-40 flex flex-col items-center gap-1 whitespace-nowrap select-none"
    >
      {hasDamage && (
        <span
          className={`font-display font-black tracking-tight drop-shadow-[0_3px_8px_rgba(0,0,0,0.95)] ${
            isCrit
              ? 'text-2xl sm:text-3xl text-rose-400'
              : effectiveness >= 2
                ? 'text-xl sm:text-2xl text-amber-300'
                : effectiveness !== null && effectiveness < 1
                  ? 'text-base sm:text-lg text-slate-300'
                  : 'text-xl sm:text-2xl text-white'
          }`}
        >
          -{damage}
        </span>
      )}

      {hasHeal && (
        <span className="font-display text-lg sm:text-xl font-black text-emerald-300 drop-shadow-[0_2px_8px_rgba(16,185,129,0.85)]">
          +{healAmount} HP
        </span>
      )}

      {banners.map((b, idx) => (
        <span
          key={`${b.text}-${idx}`}
          className={`px-2.5 py-0.5 rounded-full border font-display text-[10px] font-black uppercase tracking-wider ${
            BADGE_TONE_CLASSES[b.tone] || BADGE_TONE_CLASSES.immune
          }`}
        >
          {b.text}
        </span>
      ))}
    </div>
  );
}
