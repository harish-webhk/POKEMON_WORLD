import {
  Bug,
  Crown,
  Dna,
  Droplets,
  Eye,
  Feather,
  Flame,
  Gauge,
  Ghost,
  Globe,
  Heart,
  Hexagon,
  Layers,
  Leaf,
  Moon,
  Mountain,
  Shield,
  Skull,
  Snowflake,
  Sparkles,
  Swords,
  Zap,
} from 'lucide-react';

export const TYPE_VISUAL_THEME = {
  fire: {
    icon: Flame,
    pill: 'bg-gradient-to-r from-orange-600/35 to-red-600/25 border-orange-400/75 text-orange-100 shadow-[0_0_20px_rgba(249,115,22,0.28)]',
    iconColor: 'text-orange-400',
    glowBorder: 'border-orange-400/75 shadow-[0_0_26px_rgba(249,115,22,0.26)]',
  },
  water: {
    icon: Droplets,
    pill: 'bg-gradient-to-r from-sky-600/35 to-blue-600/25 border-sky-400/75 text-sky-100 shadow-[0_0_20px_rgba(56,189,248,0.28)]',
    iconColor: 'text-sky-400',
    glowBorder: 'border-sky-400/75 shadow-[0_0_26px_rgba(56,189,248,0.26)]',
  },
  grass: {
    icon: Leaf,
    pill: 'bg-gradient-to-r from-emerald-600/35 to-green-600/25 border-emerald-400/75 text-emerald-100 shadow-[0_0_20px_rgba(16,185,129,0.28)]',
    iconColor: 'text-emerald-400',
    glowBorder: 'border-emerald-400/75 shadow-[0_0_26px_rgba(16,185,129,0.26)]',
  },
  electric: {
    icon: Zap,
    pill: 'bg-gradient-to-r from-amber-500/35 to-yellow-500/25 border-amber-300/80 text-amber-100 shadow-[0_0_20px_rgba(250,204,21,0.28)]',
    iconColor: 'text-amber-300',
    glowBorder: 'border-amber-300/75 shadow-[0_0_26px_rgba(250,204,21,0.26)]',
  },
  psychic: {
    icon: Eye,
    pill: 'bg-gradient-to-r from-pink-600/35 to-fuchsia-600/25 border-pink-400/75 text-pink-100 shadow-[0_0_20px_rgba(244,114,182,0.28)]',
    iconColor: 'text-pink-400',
    glowBorder: 'border-pink-400/75 shadow-[0_0_26px_rgba(244,114,182,0.26)]',
  },
  ghost: {
    icon: Ghost,
    pill: 'bg-gradient-to-r from-purple-600/35 to-violet-700/30 border-purple-400/75 text-purple-100 shadow-[0_0_20px_rgba(168,85,247,0.3)]',
    iconColor: 'text-purple-300',
    glowBorder: 'border-purple-400/75 shadow-[0_0_26px_rgba(168,85,247,0.28)]',
  },
  dragon: {
    icon: Sparkles,
    pill: 'bg-gradient-to-r from-indigo-600/35 to-blue-700/30 border-indigo-400/75 text-indigo-100 shadow-[0_0_20px_rgba(129,140,248,0.3)]',
    iconColor: 'text-indigo-300',
    glowBorder: 'border-indigo-400/75 shadow-[0_0_26px_rgba(129,140,248,0.28)]',
  },
  dark: {
    icon: Moon,
    pill: 'bg-gradient-to-r from-slate-700/60 to-zinc-800/50 border-slate-400/65 text-slate-100 shadow-[0_0_18px_rgba(148,163,184,0.22)]',
    iconColor: 'text-slate-300',
    glowBorder: 'border-slate-400/65 shadow-[0_0_24px_rgba(148,163,184,0.2)]',
  },
  steel: {
    icon: Shield,
    pill: 'bg-gradient-to-r from-slate-500/35 to-cyan-700/25 border-slate-300/70 text-slate-100 shadow-[0_0_18px_rgba(203,213,225,0.22)]',
    iconColor: 'text-slate-200',
    glowBorder: 'border-slate-300/70 shadow-[0_0_24px_rgba(203,213,225,0.2)]',
  },
  fairy: {
    icon: Sparkles,
    pill: 'bg-gradient-to-r from-rose-500/35 to-pink-500/25 border-rose-300/75 text-rose-100 shadow-[0_0_20px_rgba(253,164,175,0.26)]',
    iconColor: 'text-rose-300',
    glowBorder: 'border-rose-300/75 shadow-[0_0_24px_rgba(253,164,175,0.24)]',
  },
  fighting: {
    icon: Swords,
    pill: 'bg-gradient-to-r from-red-600/35 to-orange-700/25 border-red-400/75 text-red-100 shadow-[0_0_20px_rgba(248,113,113,0.26)]',
    iconColor: 'text-red-400',
    glowBorder: 'border-red-400/75 shadow-[0_0_24px_rgba(248,113,113,0.24)]',
  },
  flying: {
    icon: Feather,
    pill: 'bg-gradient-to-r from-cyan-500/30 to-sky-500/25 border-cyan-300/75 text-cyan-100 shadow-[0_0_20px_rgba(103,232,249,0.26)]',
    iconColor: 'text-cyan-300',
    glowBorder: 'border-cyan-300/75 shadow-[0_0_24px_rgba(103,232,249,0.24)]',
  },
  ground: {
    icon: Mountain,
    pill: 'bg-gradient-to-r from-amber-700/40 to-yellow-700/25 border-amber-500/75 text-amber-100 shadow-[0_0_18px_rgba(234,179,8,0.24)]',
    iconColor: 'text-amber-400',
    glowBorder: 'border-amber-500/75 shadow-[0_0_24px_rgba(234,179,8,0.22)]',
  },
  rock: {
    icon: Hexagon,
    pill: 'bg-gradient-to-r from-stone-600/45 to-amber-800/30 border-stone-400/70 text-stone-100 shadow-[0_0_18px_rgba(168,162,158,0.22)]',
    iconColor: 'text-stone-300',
    glowBorder: 'border-stone-400/70 shadow-[0_0_24px_rgba(168,162,158,0.2)]',
  },
  ice: {
    icon: Snowflake,
    pill: 'bg-gradient-to-r from-cyan-400/30 to-sky-400/20 border-cyan-200/75 text-cyan-50 shadow-[0_0_20px_rgba(165,243,252,0.28)]',
    iconColor: 'text-cyan-200',
    glowBorder: 'border-cyan-200/75 shadow-[0_0_24px_rgba(165,243,252,0.24)]',
  },
  poison: {
    icon: Skull,
    pill: 'bg-gradient-to-r from-fuchsia-600/35 to-purple-700/25 border-fuchsia-400/75 text-fuchsia-100 shadow-[0_0_20px_rgba(232,121,249,0.26)]',
    iconColor: 'text-fuchsia-300',
    glowBorder: 'border-fuchsia-400/75 shadow-[0_0_24px_rgba(232,121,249,0.24)]',
  },
  bug: {
    icon: Bug,
    pill: 'bg-gradient-to-r from-lime-600/35 to-emerald-700/25 border-lime-400/75 text-lime-100 shadow-[0_0_20px_rgba(163,230,53,0.24)]',
    iconColor: 'text-lime-300',
    glowBorder: 'border-lime-400/75 shadow-[0_0_24px_rgba(163,230,53,0.22)]',
  },
  normal: {
    icon: Layers,
    pill: 'bg-gradient-to-r from-zinc-500/35 to-slate-600/25 border-zinc-300/65 text-zinc-100 shadow-[0_0_16px_rgba(212,212,216,0.2)]',
    iconColor: 'text-zinc-200',
    glowBorder: 'border-zinc-300/65 shadow-[0_0_22px_rgba(212,212,216,0.18)]',
  },
};

function PokeballEmblem({ className = 'w-6 h-6' }) {
  return (
    <svg viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
      <circle cx="14" cy="14" r="12" fill="#0F172A" stroke="#E2E8F0" strokeWidth="1.6" />
      <path d="M2.4 14A11.6 11.6 0 0 1 25.6 14H2.4Z" fill="#EF4444" />
      <path d="M2.4 14A11.6 11.6 0 0 0 25.6 14H2.4Z" fill="#F8FAFC" />
      <line x1="2" y1="14" x2="26" y2="14" stroke="#0F172A" strokeWidth="2.4" />
      <circle cx="14" cy="14" r="3.6" fill="#F8FAFC" stroke="#0F172A" strokeWidth="2" />
    </svg>
  );
}

function GenerationMedallion({ genNumber = 2 }) {
  if (genNumber === 1) {
    return <PokeballEmblem className="w-7 h-7 shrink-0 drop-shadow-[0_0_10px_rgba(239,68,68,0.45)]" />;
  }
  const ringColors = [
    '',
    '',
    'from-amber-300 to-yellow-600 text-amber-950 shadow-[0_0_12px_rgba(251,191,36,0.4)]',
    'from-emerald-300 to-teal-600 text-emerald-950 shadow-[0_0_12px_rgba(52,211,153,0.4)]',
    'from-sky-300 to-indigo-500 text-sky-950 shadow-[0_0_12px_rgba(56,189,248,0.4)]',
    'from-slate-200 to-slate-500 text-slate-950 shadow-[0_0_12px_rgba(226,232,240,0.35)]',
    'from-fuchsia-300 to-purple-600 text-purple-950 shadow-[0_0_12px_rgba(232,121,249,0.4)]',
    'from-orange-300 to-rose-500 text-orange-950 shadow-[0_0_12px_rgba(251,146,60,0.4)]',
    'from-cyan-300 to-blue-600 text-cyan-950 shadow-[0_0_12px_rgba(34,211,238,0.4)]',
    'from-violet-300 to-amber-400 text-slate-950 shadow-[0_0_12px_rgba(167,139,250,0.4)]',
  ];
  const palette = ringColors[genNumber] || ringColors[2];
  return (
    <span
      className={`w-7 h-7 rounded-full bg-gradient-to-br ${palette} flex items-center justify-center font-display text-[11px] font-black shrink-0 border border-white/40`}
    >
      G{genNumber}
    </span>
  );
}

export function ConditionIcon({ constraint, className = 'w-5 h-5' }) {
  if (!constraint) return null;
  if (constraint.kind === 'type') {
    const theme = TYPE_VISUAL_THEME[constraint.typeKey] || TYPE_VISUAL_THEME.normal;
    const Icon = theme.icon;
    return <Icon className={`${className} ${theme.iconColor} shrink-0`} />;
  }
  if (constraint.kind === 'generation') {
    return <GenerationMedallion genNumber={constraint.genNumber} />;
  }
  if (constraint.kind === 'status') {
    return <Crown className={`${className} text-amber-300 shrink-0 drop-shadow-[0_0_8px_rgba(251,191,36,0.5)]`} />;
  }
  if (constraint.kind === 'form') {
    return constraint.id === 'form_mega' ? (
      <Dna className={`${className} text-fuchsia-300 shrink-0 drop-shadow-[0_0_8px_rgba(232,121,249,0.5)]`} />
    ) : (
      <Globe className={`${className} text-cyan-300 shrink-0 drop-shadow-[0_0_8px_rgba(34,211,238,0.5)]`} />
    );
  }
  if (constraint.kind === 'stat') {
    if (constraint.statKey === 'speed') {
      return <Zap className={`${className} text-amber-300 shrink-0 drop-shadow-[0_0_10px_rgba(250,204,21,0.55)]`} />;
    }
    if (constraint.statKey === 'attack') {
      return <Swords className={`${className} text-rose-400 shrink-0`} />;
    }
    if (constraint.statKey === 'special_attack') {
      return <Sparkles className={`${className} text-purple-300 shrink-0`} />;
    }
    if (constraint.statKey === 'hp') {
      return <Heart className={`${className} text-emerald-400 shrink-0`} />;
    }
    if (constraint.statKey === 'defense') {
      return <Shield className={`${className} text-sky-300 shrink-0`} />;
    }
    return <Gauge className={`${className} text-cyan-300 shrink-0`} />;
  }
  return <Layers className={`${className} text-amber-300 shrink-0`} />;
}

export function ColumnConditionHeader({ constraint }) {
  if (!constraint) return null;
  const sub =
    constraint.kind === 'type'
      ? 'Elemental Type'
      : constraint.sublabel
        ? constraint.sublabel
            .toLowerCase()
            .replace(/\b\w/g, (m) => m.toUpperCase())
            .replace('Base Speed', 'Base Speed')
            .replace('Base Atk', 'Base Atk')
            .replace('Base Sp.a', 'Base Sp.Atk')
            .replace('Base Hp', 'Base HP')
            .replace('Base Def', 'Base Def')
            .replace('Total Stats', 'Total Stats')
        : '';

  return (
    <div className="rounded-xl border border-white/15 bg-[#0d1422]/60 backdrop-blur-md px-1.5 sm:px-3.5 py-2 sm:py-3 flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2.5 shadow-[0_8px_24px_rgba(0,0,0,0.38),inset_0_1px_0_rgba(255,255,255,0.06)] min-h-[58px] sm:min-h-[68px] min-w-0">
      <ConditionIcon constraint={constraint} className="w-5 h-5 sm:w-6 sm:h-6" />
      <div className="min-w-0 max-w-full text-center sm:text-left">
        {constraint.kind === 'generation' && sub ? (
          <>
            <div className="sm:hidden text-[11px] font-bold text-white leading-tight truncate">
              {sub}
            </div>
            <div className="hidden sm:block font-display text-sm font-black uppercase tracking-wide text-white leading-tight truncate">
              {constraint.shortLabel || constraint.label}
            </div>
            <div className="hidden sm:block text-[11px] font-medium text-slate-400 leading-tight mt-0.5 truncate">
              {sub}
            </div>
          </>
        ) : (
          <>
            <div className="font-display text-[11px] sm:text-sm font-bold sm:font-black uppercase tracking-wide text-white leading-tight truncate">
              {constraint.shortLabel || constraint.label}
            </div>
            {sub && (
              <div className="hidden sm:block text-[11px] font-medium text-slate-400 leading-tight mt-0.5 truncate">
                {sub}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export function RowConditionHeader({ constraint }) {
  if (!constraint) return null;
  const typeTheme =
    constraint.kind === 'type'
      ? TYPE_VISUAL_THEME[constraint.typeKey] || TYPE_VISUAL_THEME.normal
      : null;

  const pillClass = typeTheme
    ? typeTheme.pill
    : constraint.kind === 'generation'
      ? 'bg-gradient-to-r from-sky-600/30 to-cyan-600/20 border-sky-400/70 text-sky-100 shadow-[0_0_18px_rgba(56,189,248,0.22)]'
      : constraint.kind === 'status'
        ? 'bg-gradient-to-r from-amber-500/30 to-yellow-600/20 border-amber-400/75 text-amber-100 shadow-[0_0_18px_rgba(251,191,36,0.24)]'
        : constraint.kind === 'form'
          ? 'bg-gradient-to-r from-fuchsia-600/30 to-purple-600/25 border-fuchsia-400/75 text-fuchsia-100 shadow-[0_0_18px_rgba(232,121,249,0.24)]'
          : 'bg-gradient-to-r from-emerald-600/30 to-teal-600/25 border-emerald-400/75 text-emerald-100 shadow-[0_0_18px_rgba(16,185,129,0.24)]';

  const mobileLabel = constraint.shortLabel || constraint.label;
  const displayLabel =
    constraint.kind === 'type'
      ? `${constraint.shortLabel} TYPE`
      : constraint.shortLabel || constraint.label;

  return (
    <div className="rounded-xl border border-white/15 bg-[#0d1422]/60 backdrop-blur-md p-1 sm:px-2.5 sm:py-2 flex items-center justify-center shadow-[0_8px_24px_rgba(0,0,0,0.38),inset_0_1px_0_rgba(255,255,255,0.05)] min-h-[84px] sm:min-h-[146px] w-14 sm:w-auto">
      <div
        className={`w-full rounded-lg border px-1 sm:px-2.5 py-1.5 sm:py-2 flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 text-center ${pillClass}`}
      >
        <ConditionIcon constraint={constraint} className="w-4 h-4" />
        <span className="sm:hidden font-display text-[10px] font-bold uppercase leading-tight truncate max-w-full">
          {mobileLabel}
        </span>
        <span className="hidden sm:inline font-display text-xs font-black uppercase tracking-wider leading-tight">
          {displayLabel}
        </span>
      </div>
    </div>
  );
}

export function formatShortIntersectionPrompt(rowC, colC) {
  if (!rowC || !colC) return '';
  const rShort = rowC.kind === 'type' ? rowC.label.replace(' Type', '') : rowC.label;
  const cShort = colC.kind === 'type' ? colC.label.replace(' Type', '') : colC.label;
  return `${rShort} + ${cShort}`;
}

export function formatActiveNeedsPrompt(rowC, colC) {
  if (!rowC || !colC) return '';
  const fmt = (c) => {
    if (c.kind === 'type') return c.label.replace(' Type', '');
    if (c.id === 'stat_speed_100') return 'Speed ≥ 100';
    if (c.id === 'stat_speed_110') return 'Speed ≥ 110';
    if (c.id === 'stat_attack_110') return 'Attack ≥ 110';
    if (c.id === 'stat_spatk_110') return 'Sp.Atk ≥ 110';
    if (c.id === 'stat_hp_100') return 'HP ≥ 100';
    if (c.id === 'stat_def_100') return 'Defense ≥ 100';
    if (c.id === 'stat_bst_550') return 'BST ≥ 550';
    if (c.id === 'stat_bst_600') return 'BST ≥ 600';
    return c.label;
  };
  return `Needs ${fmt(rowC)} & ${fmt(colC)}`;
}
