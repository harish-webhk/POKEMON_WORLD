import { Award, Crown, Lock } from 'lucide-react';
import { CHAMPION_BADGE_META, GYM_BADGE_CATALOG } from '../../gauntlet/gauntletConfig.js';

function BadgeMetallicEmblem({ badgeKey, unlocked = false }) {
  const dim = unlocked ? '' : 'opacity-35 grayscale';

  switch (badgeKey) {
    case 'boulder_badge':
      return (
        <svg viewBox="0 0 48 48" className={`w-8 h-8 ${dim}`} aria-hidden="true">
          <defs>
            <linearGradient id="bg-boulder" x1="15%" y1="10%" x2="85%" y2="90%">
              <stop offset="0%" stopColor="#f5f5f4" />
              <stop offset="50%" stopColor="#a8a29e" />
              <stop offset="100%" stopColor="#57534e" />
            </linearGradient>
          </defs>
          <polygon
            points="24,4 39,12 44,24 39,36 24,44 9,36 4,24 9,12"
            fill="url(#bg-boulder)"
            stroke="#e7e5e4"
            strokeWidth="2"
          />
          <polygon points="24,11 33,17 36,24 33,31 24,37 15,31 12,24 15,17" fill="#d6d3d1" opacity="0.45" />
        </svg>
      );
    case 'cascade_badge':
      return (
        <svg viewBox="0 0 48 48" className={`w-8 h-8 ${dim}`} aria-hidden="true">
          <defs>
            <linearGradient id="bg-cascade" x1="20%" y1="5%" x2="80%" y2="95%">
              <stop offset="0%" stopColor="#e0f2fe" />
              <stop offset="45%" stopColor="#38bdf8" />
              <stop offset="100%" stopColor="#0284c7" />
            </linearGradient>
          </defs>
          <path
            d="M24 5C24 5 39 21 39 30.5C39 38.5 32.3 44 24 44C15.7 44 9 38.5 9 30.5C9 21 24 5 24 5Z"
            fill="url(#bg-cascade)"
            stroke="#bae6fd"
            strokeWidth="2"
          />
          <path d="M18 26C16.5 30 18 35 22 37" stroke="#f0f9ff" strokeWidth="2.4" strokeLinecap="round" fill="none" opacity="0.85" />
        </svg>
      );
    case 'thunder_badge':
      return (
        <svg viewBox="0 0 48 48" className={`w-8 h-8 ${dim}`} aria-hidden="true">
          <defs>
            <linearGradient id="bg-thunder" x1="15%" y1="5%" x2="85%" y2="95%">
              <stop offset="0%" stopColor="#fef9c3" />
              <stop offset="50%" stopColor="#facc15" />
              <stop offset="100%" stopColor="#ca8a04" />
            </linearGradient>
          </defs>
          <polygon
            points="27,4 11,26 22,26 19,44 37,21 26,21"
            fill="url(#bg-thunder)"
            stroke="#fef08a"
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'rainbow_badge': {
      const petals = [
        { angle: 0, fill: '#ef4444' },
        { angle: 45, fill: '#f97316' },
        { angle: 90, fill: '#facc15' },
        { angle: 135, fill: '#22c55e' },
        { angle: 180, fill: '#06b6d4' },
        { angle: 225, fill: '#3b82f6' },
        { angle: 270, fill: '#a855f7' },
        { angle: 315, fill: '#ec4899' },
      ];
      return (
        <svg viewBox="0 0 48 48" className={`w-8 h-8 ${dim}`} aria-hidden="true">
          {petals.map((pt) => (
            <ellipse
              key={pt.angle}
              cx="24"
              cy="12"
              rx="4.6"
              ry="9"
              fill={pt.fill}
              stroke="#fff"
              strokeWidth="0.8"
              transform={`rotate(${pt.angle} 24 24)`}
            />
          ))}
          <circle cx="24" cy="24" r="6.5" fill="#fef08a" stroke="#fff" strokeWidth="1.5" />
        </svg>
      );
    }
    case 'soul_badge':
      return (
        <svg viewBox="0 0 48 48" className={`w-8 h-8 ${dim}`} aria-hidden="true">
          <defs>
            <linearGradient id="bg-soul" x1="20%" y1="10%" x2="80%" y2="90%">
              <stop offset="0%" stopColor="#fae8ff" />
              <stop offset="45%" stopColor="#d946ef" />
              <stop offset="100%" stopColor="#7e22ce" />
            </linearGradient>
          </defs>
          <path
            d="M24 42C24 42 7 31 7 18.5C7 12.2 12 7.5 17.8 7.5C21.2 7.5 23.2 9.2 24 11C24.8 9.2 26.8 7.5 30.2 7.5C36 7.5 41 12.2 41 18.5C41 31 24 42 24 42Z"
            fill="url(#bg-soul)"
            stroke="#f5d0fe"
            strokeWidth="2"
          />
          <circle cx="17" cy="17" r="3" fill="#ffffff" opacity="0.55" />
        </svg>
      );
    case 'marsh_badge':
      return (
        <svg viewBox="0 0 48 48" className={`w-8 h-8 ${dim}`} aria-hidden="true">
          <circle cx="24" cy="24" r="17" fill="#a855f7" fillOpacity="0.32" stroke="#e879f9" strokeWidth="2.4" />
          <circle cx="24" cy="24" r="9.5" fill="#f0abfc" fillOpacity="0.45" stroke="#fae8ff" strokeWidth="2" />
        </svg>
      );
    case 'volcano_badge':
      return (
        <svg viewBox="0 0 48 48" className={`w-8 h-8 ${dim}`} aria-hidden="true">
          <path
            d="M24 5C30 13 38 19 38 29C38 37.2 31.8 43 24 43C16.2 43 10 37.2 10 29C10 22 14.5 16.5 19 13C19.5 17 22 19 24 19C22.5 13 24 5 24 5Z"
            fill="#f97316"
            stroke="#fed7aa"
            strokeWidth="2"
          />
          <circle cx="24" cy="31" r="4.5" fill="#fde047" />
        </svg>
      );
    case 'earth_badge':
      return (
        <svg viewBox="0 0 48 48" className={`w-8 h-8 ${dim}`} aria-hidden="true">
          <path
            d="M24 6C28 14 35 19 36 27C37 35 31 41 24 42C17 41 11 35 12 27C13 19 20 14 24 6Z"
            fill="#d97706"
            stroke="#fde68a"
            strokeWidth="2"
          />
          <path d="M24 11V40M24 22L31 17M24 29L17 24" stroke="#fef3c7" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    default:
      return <Award className={`w-7 h-7 ${dim}`} />;
  }
}

/**
 * Illuminated 8-Gym Badge Case (+ League Champion Pedestal) rendered on
 * Gym Gauntlet, Trainer Profile, and Public Trainer Profile pages.
 */
export default function GymBadgeCase({
  earnedBadges = [],
  compact = false,
  onOpenGauntlet = null,
}) {
  const earnedSet = new Set(
    (earnedBadges || []).map((b) => (typeof b === 'string' ? b : b?.badge_key)).filter(Boolean)
  );
  const gymCount = GYM_BADGE_CATALOG.filter((b) => earnedSet.has(b.key)).length;
  const isChampion = earnedSet.has(CHAMPION_BADGE_META.key);

  return (
    <section
      data-testid="gym-badge-case"
      aria-label="Gym Badge Case"
      className={`rounded-2xl bg-[#0d1422]/60 backdrop-blur-md border border-white/15 shadow-[0_8px_32px_rgba(0,0,0,0.45)] ${
        compact ? 'p-4 space-y-3' : 'p-5 space-y-4'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Award className="w-4 h-4 text-amber-300" />
          <h3 className="text-xs font-black uppercase tracking-widest text-white">
            LEAGUE GYM BADGE CASE
          </h3>
          <span className="px-2.5 py-0.5 rounded-full bg-cyan-400/15 border border-cyan-400/45 text-[10px] font-black text-cyan-200">
            {gymCount} / 8 Badges
          </span>
          {isChampion && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-400/20 border border-amber-400/55 text-[10px] font-black uppercase text-amber-200">
              <Crown className="w-3 h-3" /> League Champion
            </span>
          )}
        </div>

        {typeof onOpenGauntlet === 'function' && (
          <button
            type="button"
            onClick={onOpenGauntlet}
            className="px-2.5 py-1 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/45 text-[10px] font-black uppercase tracking-wider text-amber-300 cursor-pointer"
          >
            Enter Gauntlet
          </button>
        )}
      </div>

      <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-9 gap-2.5">
        {GYM_BADGE_CATALOG.map((badge) => {
          const unlocked = earnedSet.has(badge.key);
          return (
            <div
              key={badge.key}
              title={
                unlocked
                  ? `${badge.name} — Defeated ${badge.leader}`
                  : `${badge.name} (Locked — Defeat Gym ${badge.stageIndex}: ${badge.leader})`
              }
              className={`rounded-xl border px-2 py-2.5 flex flex-col items-center text-center gap-1.5 transition-all ${
                unlocked
                  ? 'bg-white/[0.06] border-white/20 shadow-[0_6px_20px_rgba(0,0,0,0.35)]'
                  : 'bg-[#090f1d]/45 border-white/10'
              }`}
            >
              <div
                style={
                  unlocked
                    ? { boxShadow: `0 0 22px ${badge.accentHex}55` }
                    : undefined
                }
                className={`relative w-12 h-12 rounded-full border flex items-center justify-center transition-all ${
                  unlocked
                    ? badge.glowClass
                    : 'border-white/10 bg-[#070b14]/60 text-slate-500'
                }`}
              >
                <BadgeMetallicEmblem badgeKey={badge.key} unlocked={unlocked} />
                {!unlocked && (
                  <span className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-[#0d1422] border border-white/20 flex items-center justify-center text-slate-400">
                    <Lock className="w-2.5 h-2.5" />
                  </span>
                )}
              </div>

              <span
                className={`text-[11px] font-bold leading-tight truncate w-full ${
                  unlocked ? 'text-white' : 'text-slate-400'
                }`}
              >
                {badge.name.replace(' Badge', '')}
              </span>

              <span
                className={`text-[9px] font-bold uppercase tracking-wider leading-none ${
                  unlocked ? 'text-emerald-300' : 'text-slate-500'
                }`}
              >
                {unlocked ? 'Earned ✓' : 'Locked'}
              </span>
            </div>
          );
        })}

        {/* 9th Slot: League Champion Crown Pedestal */}
        <div
          title={
            isChampion
              ? 'League Champion — Cleared all 13 Gauntlet Stages!'
              : 'League Champion (Locked — Clear Stage 13: Champion Cynthia)'
          }
          className={`rounded-xl border px-2 py-2.5 flex flex-col items-center text-center gap-1.5 transition-all ${
            isChampion
              ? 'bg-amber-400/12 border-amber-300/60 shadow-[0_0_24px_rgba(251,191,36,0.28)]'
              : 'bg-[#090f1d]/45 border-white/10'
          }`}
        >
          <div
            className={`relative w-12 h-12 rounded-full border flex items-center justify-center transition-all ${
              isChampion
                ? CHAMPION_BADGE_META.glowClass
                : 'border-white/15 bg-[#070b14]/60 text-slate-500'
            }`}
          >
            <Crown className={`w-6 h-6 ${isChampion ? 'text-amber-200' : 'text-slate-500 opacity-45'}`} />
            {!isChampion && (
              <span className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-[#0d1422] border border-white/20 flex items-center justify-center text-slate-400">
                <Lock className="w-2.5 h-2.5" />
              </span>
            )}
          </div>
          <span
            className={`text-[11px] font-black uppercase tracking-wide leading-tight truncate w-full ${
              isChampion ? 'text-amber-300' : 'text-slate-400'
            }`}
          >
            CHAMPION
          </span>
          <span
            className={`text-[9px] font-bold uppercase tracking-wider leading-none ${
              isChampion ? 'text-emerald-300' : 'text-slate-500'
            }`}
          >
            {isChampion ? 'League Champion ✓' : 'Stage 13'}
          </span>
        </div>
      </div>
    </section>
  );
}
