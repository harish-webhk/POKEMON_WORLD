import React, { useId } from 'react';
import { Lock } from 'lucide-react';

export type MedalSilhouette = 'shield' | 'winged' | 'octagon' | 'starburst' | 'crown';

export type MedalTier = 'bronze' | 'silver' | 'gold' | 'platinum' | 'mythic' | 'legendary';

export type MedalGlyph =
  | 'trophy'
  | 'globe'
  | 'swords'
  | 'gavel'
  | 'deck'
  | 'compass'
  | 'scale'
  | 'star'
  | 'flame'
  | 'bolt'
  | 'crown'
  | 'pokeball'
  | 'diamond'
  | 'sparkles';

export interface AchievementMedalVisual {
  silhouette: MedalSilhouette;
  glyph: MedalGlyph;
  tier: MedalTier;
  tierLabel: string;
  enamelStart: string;
  enamelEnd: string;
  enamelAccent: string;
  glowRgba: string;
  cardBorderClass: string;
  cardTintStyle: string;
  progressGradient: string;
  pillClass: string;
}

export const TIER_ORDER: readonly MedalTier[] = ['mythic', 'legendary', 'platinum', 'gold', 'silver', 'bronze'];

export const TIER_RIM_PALETTES: Readonly<
  Record<
    MedalTier,
    {
      label: string;
      stops: [string, string, string, string];
      lockedStroke: string;
      progressGradient: string;
      pillClass: string;
    }
  >
> = Object.freeze({
  bronze: {
    label: 'Bronze',
    stops: ['#b45309', '#f59e0b', '#fde68a', '#92400e'],
    lockedStroke: 'rgba(245, 158, 11, 0.52)',
    progressGradient: 'from-amber-600 via-amber-400 to-yellow-200',
    pillClass: 'bg-amber-500/18 border-amber-400/50 text-amber-200',
  },
  silver: {
    label: 'Silver',
    stops: ['#94a3b8', '#ffffff', '#cbd5e1', '#64748b'],
    lockedStroke: 'rgba(148, 163, 184, 0.56)',
    progressGradient: 'from-slate-400 via-sky-300 to-cyan-200',
    pillClass: 'bg-slate-400/18 border-slate-300/50 text-slate-100',
  },
  gold: {
    label: 'Gold',
    stops: ['#d97706', '#fef08a', '#f59e0b', '#b45309'],
    lockedStroke: 'rgba(251, 191, 36, 0.6)',
    progressGradient: 'from-amber-500 via-yellow-300 to-amber-200',
    pillClass: 'bg-yellow-400/20 border-yellow-300/60 text-yellow-100',
  },
  platinum: {
    label: 'Platinum',
    stops: ['#38bdf8', '#ffffff', '#a5f3fc', '#818cf8'],
    lockedStroke: 'rgba(56, 189, 248, 0.62)',
    progressGradient: 'from-cyan-400 via-sky-200 to-indigo-400',
    pillClass: 'bg-cyan-400/20 border-cyan-300/60 text-cyan-100',
  },
  mythic: {
    label: 'Legendary',
    stops: ['#fbbf24', '#f472b6', '#38bdf8', '#fde047'],
    lockedStroke: 'rgba(232, 121, 249, 0.68)',
    progressGradient: 'from-amber-300 via-fuchsia-400 to-cyan-300',
    pillClass: 'bg-gradient-to-r from-amber-400/25 via-fuchsia-400/25 to-cyan-400/25 border-amber-300/70 text-amber-100',
  },
  legendary: {
    label: 'Legendary',
    stops: ['#fbbf24', '#f472b6', '#38bdf8', '#fde047'],
    lockedStroke: 'rgba(232, 121, 249, 0.68)',
    progressGradient: 'from-amber-300 via-fuchsia-400 to-cyan-300',
    pillClass: 'bg-gradient-to-r from-amber-400/25 via-fuchsia-400/25 to-cyan-400/25 border-amber-300/70 text-amber-100',
  },
});

/**
 * Unique silhouette + jewel enamel mapping for every permanent achievement in progressionConfig.js.
 */
export const ACHIEVEMENT_MEDAL_REGISTRY: Readonly<
  Record<
    string,
    {
      silhouette: MedalSilhouette;
      glyph: MedalGlyph;
      enamelStart: string;
      enamelEnd: string;
      enamelAccent: string;
      glowRgba: string;
      cardBorderClass: string;
    }
  >
> = Object.freeze({
  first_victory: {
    silhouette: 'shield',
    glyph: 'trophy',
    enamelStart: '#34d399',
    enamelEnd: '#047857',
    enamelAccent: '#a7f3d0',
    glowRgba: 'rgba(16, 185, 129, 0.42)',
    cardBorderClass: 'border-emerald-400/55 hover:border-emerald-300/85',
  },
  first_online_match: {
    silhouette: 'winged',
    glyph: 'globe',
    enamelStart: '#22d3ee',
    enamelEnd: '#0369a1',
    enamelAccent: '#e0f2fe',
    glowRgba: 'rgba(34, 211, 238, 0.44)',
    cardBorderClass: 'border-cyan-400/55 hover:border-cyan-300/85',
  },
  draft_master: {
    silhouette: 'octagon',
    glyph: 'deck',
    enamelStart: '#818cf8',
    enamelEnd: '#3730a3',
    enamelAccent: '#e0e7ff',
    glowRgba: 'rgba(129, 140, 248, 0.42)',
    cardBorderClass: 'border-indigo-400/55 hover:border-indigo-300/85',
  },
  auction_champion: {
    silhouette: 'octagon',
    glyph: 'gavel',
    enamelStart: '#fbbf24',
    enamelEnd: '#b45309',
    enamelAccent: '#fef3c7',
    glowRgba: 'rgba(245, 158, 11, 0.45)',
    cardBorderClass: 'border-amber-400/55 hover:border-amber-300/85',
  },
  arena_warrior: {
    silhouette: 'shield',
    glyph: 'swords',
    enamelStart: '#fb7185',
    enamelEnd: '#9f1239',
    enamelAccent: '#ffe4e6',
    glowRgba: 'rgba(244, 63, 94, 0.46)',
    cardBorderClass: 'border-rose-400/55 hover:border-rose-300/85',
  },
  pokedex_explorer: {
    silhouette: 'octagon',
    glyph: 'compass',
    enamelStart: '#38bdf8',
    enamelEnd: '#0f766e',
    enamelAccent: '#ccfbf1',
    glowRgba: 'rgba(14, 165, 233, 0.42)',
    cardBorderClass: 'border-sky-400/55 hover:border-sky-300/85',
  },
  pokemon_scale_expert: {
    silhouette: 'octagon',
    glyph: 'scale',
    enamelStart: '#a78bfa',
    enamelEnd: '#5b21b6',
    enamelAccent: '#ede9fe',
    glowRgba: 'rgba(139, 92, 246, 0.44)',
    cardBorderClass: 'border-violet-400/55 hover:border-violet-300/85',
  },
  ten_match_winner: {
    silhouette: 'starburst',
    glyph: 'star',
    enamelStart: '#60a5fa',
    enamelEnd: '#1d4ed8',
    enamelAccent: '#dbeafe',
    glowRgba: 'rgba(59, 130, 246, 0.45)',
    cardBorderClass: 'border-blue-400/55 hover:border-blue-300/85',
  },
  fifty_match_winner: {
    silhouette: 'starburst',
    glyph: 'flame',
    enamelStart: '#fb923c',
    enamelEnd: '#c2410c',
    enamelAccent: '#ffedd5',
    glowRgba: 'rgba(249, 115, 22, 0.48)',
    cardBorderClass: 'border-orange-400/55 hover:border-orange-300/85',
  },
  hundred_match_winner: {
    silhouette: 'starburst',
    glyph: 'diamond',
    enamelStart: '#67e8f9',
    enamelEnd: '#4f46e5',
    enamelAccent: '#ecfeff',
    glowRgba: 'rgba(56, 189, 248, 0.52)',
    cardBorderClass: 'border-cyan-300/65 hover:border-cyan-200/90',
  },
  legendary_collector: {
    silhouette: 'crown',
    glyph: 'sparkles',
    enamelStart: '#c084fc',
    enamelEnd: '#6d28d9',
    enamelAccent: '#fae8ff',
    glowRgba: 'rgba(168, 85, 247, 0.5)',
    cardBorderClass: 'border-purple-400/60 hover:border-purple-300/90',
  },
  full_starter_family: {
    silhouette: 'octagon',
    glyph: 'pokeball',
    enamelStart: '#2dd4bf',
    enamelEnd: '#065f46',
    enamelAccent: '#d1fae5',
    glowRgba: 'rgba(20, 184, 166, 0.45)',
    cardBorderClass: 'border-teal-400/55 hover:border-teal-300/85',
  },
  level_50_trainer: {
    silhouette: 'starburst',
    glyph: 'bolt',
    enamelStart: '#f43f5e',
    enamelEnd: '#881337',
    enamelAccent: '#fef08a',
    glowRgba: 'rgba(244, 63, 94, 0.48)',
    cardBorderClass: 'border-pink-400/55 hover:border-pink-300/85',
  },
  level_100_master: {
    silhouette: 'crown',
    glyph: 'crown',
    enamelStart: '#f472b6',
    enamelEnd: '#4338ca',
    enamelAccent: '#fef08a',
    glowRgba: 'rgba(251, 191, 36, 0.55)',
    cardBorderClass: 'border-amber-300/75 hover:border-yellow-200',
  },
  // PokéRaid Phase 3 Medals
  raid_first_clear: {
    silhouette: 'shield',
    glyph: 'swords',
    enamelStart: '#34d399',
    enamelEnd: '#065f46',
    enamelAccent: '#fde68a',
    glowRgba: 'rgba(16, 185, 129, 0.45)',
    cardBorderClass: 'border-emerald-400/60 hover:border-amber-300',
  },
  raid_veteran: {
    silhouette: 'starburst',
    glyph: 'star',
    enamelStart: '#3b82f6',
    enamelEnd: '#1e3a8a',
    enamelAccent: '#fde047',
    glowRgba: 'rgba(59, 130, 246, 0.48)',
    cardBorderClass: 'border-blue-400/60 hover:border-amber-300',
  },
  raid_shield_breaker: {
    silhouette: 'octagon',
    glyph: 'bolt',
    enamelStart: '#22d3ee',
    enamelEnd: '#0e7490',
    enamelAccent: '#fef08a',
    glowRgba: 'rgba(34, 211, 238, 0.48)',
    cardBorderClass: 'border-cyan-400/60 hover:border-amber-300',
  },
  raid_team_medic: {
    silhouette: 'winged',
    glyph: 'sparkles',
    enamelStart: '#2dd4bf',
    enamelEnd: '#115e59',
    enamelAccent: '#e2e8f0',
    glowRgba: 'rgba(45, 212, 191, 0.46)',
    cardBorderClass: 'border-teal-400/60 hover:border-cyan-300',
  },
  raid_ace_dodger: {
    silhouette: 'octagon',
    glyph: 'flame',
    enamelStart: '#a78bfa',
    enamelEnd: '#4c1d95',
    enamelAccent: '#67e8f9',
    glowRgba: 'rgba(167, 139, 250, 0.48)',
    cardBorderClass: 'border-violet-400/60 hover:border-cyan-300',
  },
  raid_calamity_slayer: {
    silhouette: 'crown',
    glyph: 'crown',
    enamelStart: '#fbbf24',
    enamelEnd: '#9333ea',
    enamelAccent: '#67e8f9',
    glowRgba: 'rgba(250, 204, 21, 0.56)',
    cardBorderClass: 'border-amber-300/80 hover:border-cyan-300',
  },
});

export function normalizeMedalTier(rawTier?: string | null): MedalTier {
  const k = String(rawTier || 'bronze').trim().toLowerCase();
  if (k === 'silver' || k === 'gold' || k === 'platinum' || k === 'mythic' || k === 'legendary') {
    return k;
  }
  return 'bronze';
}

export function resolveAchievementMedalVisual(ach: {
  id?: string;
  tier?: string;
  category?: string;
  accentColor?: string;
}): AchievementMedalVisual {
  const tier = normalizeMedalTier(ach?.tier);
  const rim = TIER_RIM_PALETTES[tier];
  const reg = ach?.id ? ACHIEVEMENT_MEDAL_REGISTRY[ach.id] : null;

  if (reg) {
    return {
      ...reg,
      tier,
      tierLabel: rim.label,
      cardTintStyle: `radial-gradient(circle at 50% 0%, ${reg.glowRgba.replace(/0\.\d+\)$/, '0.24)')} 0%, rgba(10,18,38,0.62) 72%)`,
      progressGradient: rim.progressGradient,
      pillClass: rim.pillClass,
    };
  }

  // Deterministic fallback for any future or custom achievement ID
  const fallbackSilhouette: MedalSilhouette =
    tier === 'mythic' || tier === 'legendary'
      ? 'crown'
      : tier === 'platinum' || tier === 'gold'
        ? 'starburst'
        : ach?.category === 'online'
          ? 'winged'
          : ach?.category === 'combat'
            ? 'shield'
            : 'octagon';

  const enamelStart = ach?.accentColor || rim.stops[1];
  const enamelEnd = rim.stops[3];
  return {
    silhouette: fallbackSilhouette,
    glyph: tier === 'mythic' || tier === 'legendary' ? 'crown' : 'star',
    tier,
    tierLabel: rim.label,
    enamelStart,
    enamelEnd,
    enamelAccent: '#ffffff',
    glowRgba: 'rgba(56, 189, 248, 0.42)',
    cardBorderClass: 'border-cyan-400/50 hover:border-amber-300/75',
    cardTintStyle: 'radial-gradient(circle at 50% 0%, rgba(56,189,248,0.2) 0%, rgba(10,18,38,0.62) 72%)',
    progressGradient: rim.progressGradient,
    pillClass: rim.pillClass,
  };
}

export interface AchievementMedalProps {
  id?: string;
  category?: string;
  tier?: string;
  icon?: MedalGlyph;
  unlocked?: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  accentColor?: string;
  showGlow?: boolean;
  title?: string;
  className?: string;
}

const SIZE_CLASSES: Record<'xs' | 'sm' | 'md' | 'lg', string> = {
  xs: 'w-7 h-7',
  sm: 'w-11 h-11',
  md: 'w-20 h-20 sm:w-24 sm:h-24',
  lg: 'w-32 h-32 sm:w-36 sm:h-36',
};

function renderGlyphPath(glyph: MedalGlyph, fill: string, stroke: string) {
  switch (glyph) {
    case 'trophy':
      return (
        <g fill={fill} stroke={stroke} strokeWidth="1.8" strokeLinejoin="round">
          <path d="M40 34h20v11c0 6-4.5 10.5-10 10.5S40 51 40 45V34Z" />
          <path d="M40 37h-6c0 6 2.5 9.5 6 9.5M60 37h6c0 6-2.5 9.5-6 9.5" fill="none" strokeWidth="2.4" />
          <path d="M50 55.5V62M42 66h16l-2-4H44l-2 4Z" />
        </g>
      );
    case 'globe':
      return (
        <g fill="none" stroke={fill} strokeWidth="2.3" strokeLinecap="round">
          <circle cx="50" cy="50" r="14" fill={stroke} fillOpacity="0.22" />
          <ellipse cx="50" cy="50" rx="6.5" ry="14" />
          <path d="M36.5 50h27M39 43h22M39 57h22" />
        </g>
      );
    case 'swords':
      return (
        <g fill={fill} stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M36 35l4 2 18 18-3 3-18-18-1-5Z" />
          <path d="M64 35l-4 2-18 18 3 3 18-18 1-5Z" />
          <path d="M37 59l6 6M63 59l-6 6" stroke={fill} strokeWidth="3" />
          <circle cx="35" cy="64" r="2.5" />
          <circle cx="65" cy="64" r="2.5" />
        </g>
      );
    case 'gavel':
      return (
        <g fill={fill} stroke={stroke} strokeWidth="1.6" strokeLinejoin="round">
          <rect x="40" y="34" width="16" height="9" rx="2.5" transform="rotate(-35 48 38)" />
          <path d="M49 45l14 14-3.5 3.5-14-14Z" />
          <rect x="35" y="61" width="16" height="4.5" rx="2" />
        </g>
      );
    case 'deck':
      return (
        <g fill={fill} stroke={stroke} strokeWidth="1.7" strokeLinejoin="round">
          <rect x="36" y="37" width="18" height="23" rx="3" transform="rotate(-10 45 48)" opacity="0.8" />
          <rect x="44" y="36" width="18" height="24" rx="3" transform="rotate(8 53 48)" />
          <circle cx="53" cy="48" r="3.2" fill={stroke} />
        </g>
      );
    case 'compass':
      return (
        <g fill="none" stroke={fill} strokeWidth="2.2">
          <circle cx="50" cy="50" r="14" />
          <polygon points="50,38 54,50 50,62 46,50" fill={fill} stroke={stroke} strokeWidth="1.2" />
          <circle cx="50" cy="50" r="2.4" fill={stroke} />
        </g>
      );
    case 'scale':
      return (
        <g fill="none" stroke={fill} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M50 35v28M41 63h18M37 42h26" />
          <path d="M37 42l-4 10h8l-4-10ZM63 42l-4 10h8l-4-10Z" fill={fill} fillOpacity="0.3" />
        </g>
      );
    case 'flame':
      return (
        <path
          d="M51 33c4 6 11 10 11 19a12 12 0 1 1-24 0c0-5 2.5-9.5 6-12.5 0 3.5 1.5 5 3.5 5.5-1-5 1.5-9.5 3.5-12Z"
          fill={fill}
          stroke={stroke}
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      );
    case 'bolt':
      return (
        <polygon
          points="53,33 38,52 49,52 46,67 62,47 51,47"
          fill={fill}
          stroke={stroke}
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
      );
    case 'pokeball':
      return (
        <g>
          <circle cx="50" cy="50" r="14" fill={fill} fillOpacity="0.92" stroke={stroke} strokeWidth="2" />
          <path d="M36 50h28" stroke={stroke} strokeWidth="3.2" />
          <circle cx="50" cy="50" r="4.6" fill={stroke} />
          <circle cx="50" cy="50" r="2.3" fill={fill} />
        </g>
      );
    case 'diamond':
      return (
        <g fill={fill} stroke={stroke} strokeWidth="1.8" strokeLinejoin="round">
          <polygon points="50,34 64,47 50,66 36,47" />
          <path d="M36 47h28M50 34l-5 13 5 19 5-19-5-13Z" fill="none" opacity="0.6" />
        </g>
      );
    case 'crown':
      return (
        <g fill={fill} stroke={stroke} strokeWidth="1.7" strokeLinejoin="round">
          <path d="M34 58l3-19 9 8 4-12 4 12 9-8 3 19H34Z" />
          <rect x="35" y="59" width="30" height="4.5" rx="2" />
          <circle cx="50" cy="51" r="2.6" fill={stroke} />
        </g>
      );
    case 'sparkles':
      return (
        <g fill={fill} stroke={stroke} strokeWidth="1.4" strokeLinejoin="round">
          <path d="M50 33l3.6 12.4L66 49l-12.4 3.6L50 65l-3.6-12.4L34 49l12.4-3.6L50 33Z" />
          <circle cx="62" cy="38" r="2.4" />
          <circle cx="38" cy="60" r="2" />
        </g>
      );
    case 'star':
    default:
      return (
        <polygon
          points="50,33 54.6,44.2 66.5,45.2 57.4,53 60.2,64.8 50,58.4 39.8,64.8 42.6,53 33.5,45.2 45.4,44.2"
          fill={fill}
          stroke={stroke}
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
      );
  }
}

/**
 * Reusable Layered Metallic Collectible Medal / Gym-Badge Component.
 * Uses `useId()`-namespaced inline SVG `<defs>` gradients so zero gradient ID collisions
 * or external image 404s can ever happen.
 */
export default function AchievementMedal({
  id,
  category,
  tier = 'bronze',
  icon,
  unlocked = false,
  size = 'md',
  accentColor,
  showGlow = true,
  title,
  className = '',
}: AchievementMedalProps) {
  const rawUid = useId();
  const uid = rawUid.replace(/[^a-zA-Z0-9]/g, '');

  const visual = resolveAchievementMedalVisual({ id, tier, category, accentColor });
  const rimPalette = TIER_RIM_PALETTES[visual.tier];
  const glyph = icon || visual.glyph;
  const isPrismatic = visual.tier === 'mythic' || visual.tier === 'legendary';

  const rimGradId = `medal-rim-${uid}`;
  const enamelGradId = `medal-enamel-${uid}`;
  const sheenGradId = `medal-sheen-${uid}`;

  const glyphFill = unlocked ? '#ffffff' : '#94a3b8';
  const glyphStroke = unlocked ? visual.enamelEnd : '#1e293b';
  const strokeColor = unlocked ? `url(#${rimGradId})` : rimPalette.lockedStroke;
  const enamelFill = unlocked ? `url(#${enamelGradId})` : '#131b2e';

  return (
    <div
      data-testid={id ? `achievement-medal-${id}` : 'achievement-medal'}
      data-medal-silhouette={visual.silhouette}
      data-medal-tier={visual.tier}
      data-medal-unlocked={unlocked ? 'true' : 'false'}
      title={title}
      className={`relative inline-flex items-center justify-center shrink-0 select-none transition-transform duration-200 ${SIZE_CLASSES[size]} ${
        unlocked ? 'group-hover:-translate-y-1 group-hover:scale-[1.04]' : 'opacity-80'
      } ${className}`}
    >
      {/* Soft radial colored glow halo behind unlocked crest */}
      {unlocked && showGlow && size !== 'xs' && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-1 rounded-full transition-opacity duration-300 opacity-75 group-hover:opacity-100"
          style={{
            background: `radial-gradient(circle, ${visual.glowRgba} 0%, transparent 72%)`,
          }}
        />
      )}

      <svg
        viewBox="0 0 100 100"
        role="img"
        aria-label={title || `${visual.tierLabel} ${unlocked ? 'Unlocked' : 'Locked'} Medal`}
        className="relative z-10 w-full h-full overflow-visible drop-shadow-[0_6px_12px_rgba(0,0,0,0.55)]"
      >
        <defs>
          <linearGradient id={rimGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={rimPalette.stops[0]} />
            <stop offset="35%" stopColor={rimPalette.stops[1]} />
            <stop offset="70%" stopColor={rimPalette.stops[2]} />
            <stop offset="100%" stopColor={rimPalette.stops[3]} />
          </linearGradient>

          <radialGradient id={enamelGradId} cx="38%" cy="30%" r="70%">
            <stop offset="0%" stopColor={visual.enamelAccent} stopOpacity="0.95" />
            <stop offset="28%" stopColor={visual.enamelStart} />
            <stop offset="100%" stopColor={visual.enamelEnd} />
          </radialGradient>

          <linearGradient id={sheenGradId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity={unlocked ? '0.46' : '0.14'} />
            <stop offset="55%" stopColor="#ffffff" stopOpacity="0.04" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* SILHOUETTE 1: SHIELD CREST WITH SIDE LAURELS */}
        {visual.silhouette === 'shield' && (
          <g>
            {/* Left & Right Laurel Branches */}
            <path
              d="M20 68 C10 56, 10 38, 22 26 C18 39, 20 53, 28 63 Z"
              fill={unlocked ? `url(#${rimGradId})` : '#1e293b'}
              stroke={strokeColor}
              strokeWidth="1.4"
            />
            <path
              d="M80 68 C90 56, 90 38, 78 26 C82 39, 80 53, 72 63 Z"
              fill={unlocked ? `url(#${rimGradId})` : '#1e293b'}
              stroke={strokeColor}
              strokeWidth="1.4"
            />
            {/* Shield Outer Rim */}
            <path
              d="M50 10 L80 21 V50 C80 69, 67 82, 50 90 C33 82, 20 69, 20 50 V21 Z"
              fill={unlocked ? `url(#${rimGradId})` : '#0f172a'}
              stroke={strokeColor}
              strokeWidth="3.2"
              strokeLinejoin="round"
            />
            {/* Recessed Dark Enamel Well */}
            <path
              d="M50 17 L73 25.5 V49.5 C73 64.5, 63 75.5, 50 82 C37 75.5, 27 64.5, 27 49.5 V25.5 Z"
              fill="#091020"
            />
            {/* Vivid Enamel Center */}
            <path
              d="M50 21 L69 28.5 V49.5 C69 62, 60.5 71.5, 50 77.5 C39.5 71.5, 31 62, 31 49.5 V28.5 Z"
              fill={enamelFill}
            />
            {/* Specular Glass Highlight */}
            <path
              d="M50 21 L69 28.5 V44 C59 48, 41 48, 31 44 V28.5 Z"
              fill={`url(#${sheenGradId})`}
            />
          </g>
        )}

        {/* SILHOUETTE 2: WINGED RIBBON MEDALLION */}
        {visual.silhouette === 'winged' && (
          <g>
            {/* Sweeping Left & Right Wings */}
            <path
              d="M24 44 L6 30 L12 47 L5 52 L17 60 L26 57 Z"
              fill={unlocked ? `url(#${rimGradId})` : '#1e293b'}
              stroke={strokeColor}
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
            <path
              d="M76 44 L94 30 L88 47 L95 52 L83 60 L74 57 Z"
              fill={unlocked ? `url(#${rimGradId})` : '#1e293b'}
              stroke={strokeColor}
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
            {/* Bottom Ribbon Tails */}
            <path
              d="M36 74 L30 92 L43 85 L50 92 L57 85 L70 92 L64 74 Z"
              fill={unlocked ? visual.enamelEnd : '#111827'}
              stroke={strokeColor}
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
            {/* Central Medallion Disc */}
            <circle cx="50" cy="50" r="30" fill={unlocked ? `url(#${rimGradId})` : '#0f172a'} stroke={strokeColor} strokeWidth="2.8" />
            <circle cx="50" cy="50" r="24" fill="#091020" />
            <circle cx="50" cy="50" r="21" fill={enamelFill} />
            <path d="M29 48 A21 21 0 0 1 71 48 Q50 55 29 48 Z" fill={`url(#${sheenGradId})`} />
          </g>
        )}

        {/* SILHOUETTE 3: OCTAGON GYM-BADGE ENAMEL PLAQUE */}
        {visual.silhouette === 'octagon' && (
          <g>
            <polygon
              points="34,11 66,11 89,34 89,66 66,89 34,89 11,66 11,34"
              fill={unlocked ? `url(#${rimGradId})` : '#0f172a'}
              stroke={strokeColor}
              strokeWidth="3"
              strokeLinejoin="round"
            />
            <polygon
              points="37,18 63,18 82,37 82,63 63,82 37,82 18,63 18,37"
              fill="#091020"
            />
            <polygon
              points="39,22 61,22 78,39 78,61 61,78 39,78 22,61 22,39"
              fill={enamelFill}
            />
            <polygon
              points="39,22 61,22 78,39 78,48 22,48 22,39"
              fill={`url(#${sheenGradId})`}
            />
            {/* Corner Bevel Rivets */}
            {[
              [50, 14.5],
              [50, 85.5],
              [14.5, 50],
              [85.5, 50],
            ].map(([cx, cy], idx) => (
              <circle
                key={idx}
                cx={cx}
                cy={cy}
                r="2.1"
                fill={unlocked ? '#ffffff' : '#475569'}
                opacity={unlocked ? '0.85' : '0.45'}
              />
            ))}
          </g>
        )}

        {/* SILHOUETTE 4: POINTED 8-STARBURST ROSETTE */}
        {visual.silhouette === 'starburst' && (
          <g>
            <polygon
              points="50,7 60,26 81,19 74,40 93,50 74,60 81,81 60,74 50,93 40,74 19,81 26,60 7,50 26,40 19,19 40,26"
              fill={unlocked ? `url(#${rimGradId})` : '#0f172a'}
              stroke={strokeColor}
              strokeWidth="2.4"
              strokeLinejoin="round"
            />
            <circle cx="50" cy="50" r="26" fill="#091020" stroke={strokeColor} strokeWidth="1.6" />
            <circle cx="50" cy="50" r="22.5" fill={enamelFill} />
            <path d="M27.5 48 A22.5 22.5 0 0 1 72.5 48 Q50 56 27.5 48 Z" fill={`url(#${sheenGradId})`} />
          </g>
        )}

        {/* SILHOUETTE 5: CROWNED PRISMATIC ROYAL CREST */}
        {visual.silhouette === 'crown' && (
          <g>
            {/* Jeweled Crown Diadem */}
            <path
              d="M22 36 L14 17 L34 26 L50 9 L66 26 L86 17 L78 36 Z"
              fill={unlocked ? `url(#${rimGradId})` : '#1e293b'}
              stroke={strokeColor}
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            {/* Crown Jewel Tips */}
            <circle cx="50" cy="11" r="3.4" fill={unlocked ? '#38bdf8' : '#475569'} />
            <circle cx="15" cy="18" r="2.8" fill={unlocked ? '#f472b6' : '#475569'} />
            <circle cx="85" cy="18" r="2.8" fill={unlocked ? '#fde047' : '#475569'} />
            {/* Crest Body */}
            <path
              d="M22 34 H78 V57 C78 75, 65 85, 50 92 C35 85, 22 75, 22 57 Z"
              fill={unlocked ? `url(#${rimGradId})` : '#0f172a'}
              stroke={strokeColor}
              strokeWidth="2.8"
              strokeLinejoin="round"
            />
            <path
              d="M28 39 H72 V56 C72 70, 62 79, 50 85 C38 79, 28 70, 28 56 Z"
              fill="#091020"
            />
            <path
              d="M31 42 H69 V56 C69 68, 60 76, 50 81 C40 76, 31 68, 31 56 Z"
              fill={enamelFill}
            />
            <path d="M31 42 H69 V54 Q50 59 31 54 Z" fill={`url(#${sheenGradId})`} />
          </g>
        )}

        {/* CENTRAL CRISP VECTOR EMBLEM GLYPH */}
        <g transform={visual.silhouette === 'crown' ? 'translate(0, 8) scale(0.92)' : undefined}>
          {renderGlyphPath(glyph, glyphFill, glyphStroke)}
        </g>

        {/* Prismatic sparkle accents for Mythic/Legendary unlocked medals */}
        {unlocked && isPrismatic && size !== 'xs' && (
          <g fill="#ffffff" opacity="0.9">
            <path d="M18 18 l2 5 l5 2 l-5 2 l-2 5 l-2-5 l-5-2 l5-2 Z" />
            <path d="M84 74 l1.5 3.5 l3.5 1.5 l-3.5 1.5 l-1.5 3.5 l-1.5-3.5 l-3.5-1.5 l3.5-1.5 Z" />
          </g>
        )}
      </svg>

      {/* Subtle Padlock Overlay Chip for Locked Medals */}
      {!unlocked && size !== 'xs' && (
        <span
          aria-hidden="true"
          data-testid="medal-lock-chip"
          className="absolute -bottom-0.5 -right-0.5 z-20 w-6 h-6 rounded-full bg-[#091124]/95 border border-white/20 flex items-center justify-center shadow-[0_2px_10px_rgba(0,0,0,0.65)]"
        >
          <Lock className="w-3 h-3 text-slate-300" />
        </span>
      )}
    </div>
  );
}
