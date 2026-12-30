export const POKEMON_ANIMATION_TYPES = Object.freeze([
  'fire',
  'water',
  'electric',
  'grass',
  'ice',
  'dragon',
  'psychic',
  'dark',
  'ghost',
  'rock',
  'ground',
  'steel',
  'fighting',
  'flying',
  'poison',
  'bug',
  'fairy',
  'normal',
]);

export const TYPE_EFFECT_THEMES = Object.freeze({
  fire: {
    type: 'fire',
    primary: '#f97316',
    secondary: '#ef4444',
    core: '#fef08a',
    glow: 'rgba(249, 115, 22, 0.85)',
    motif: 'fireball',
    badgeClass: 'bg-orange-500/20 text-orange-200 border-orange-400/50',
  },
  water: {
    type: 'water',
    primary: '#38bdf8',
    secondary: '#0284c7',
    core: '#e0f2fe',
    glow: 'rgba(56, 189, 248, 0.85)',
    motif: 'shuriken',
    badgeClass: 'bg-sky-500/20 text-sky-200 border-sky-400/50',
  },
  electric: {
    type: 'electric',
    primary: '#facc15',
    secondary: '#eab308',
    core: '#fef9c3',
    glow: 'rgba(250, 204, 21, 0.9)',
    motif: 'bolt',
    badgeClass: 'bg-amber-500/20 text-amber-200 border-yellow-300/60',
  },
  grass: {
    type: 'grass',
    primary: '#4ade80',
    secondary: '#16a34a',
    core: '#dcfce7',
    glow: 'rgba(74, 222, 128, 0.82)',
    motif: 'leaf',
    badgeClass: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50',
  },
  ice: {
    type: 'ice',
    primary: '#67e8f9',
    secondary: '#06b6d4',
    core: '#ecfeff',
    glow: 'rgba(103, 232, 249, 0.88)',
    motif: 'crystal',
    badgeClass: 'bg-cyan-500/20 text-cyan-200 border-cyan-300/50',
  },
  dragon: {
    type: 'dragon',
    primary: '#6366f1',
    secondary: '#38bdf8',
    core: '#e0e7ff',
    glow: 'rgba(99, 102, 241, 0.88)',
    motif: 'dragon_orb',
    badgeClass: 'bg-indigo-500/25 text-indigo-200 border-indigo-400/50',
  },
  psychic: {
    type: 'psychic',
    primary: '#e879f9',
    secondary: '#a855f7',
    core: '#fae8ff',
    glow: 'rgba(232, 121, 249, 0.85)',
    motif: 'psy_ring',
    badgeClass: 'bg-fuchsia-500/20 text-fuchsia-200 border-fuchsia-400/50',
  },
  dark: {
    type: 'dark',
    primary: '#94a3b8',
    secondary: '#4c1d95',
    core: '#e2e8f0',
    glow: 'rgba(100, 116, 139, 0.85)',
    motif: 'shadow_crescent',
    badgeClass: 'bg-slate-700/60 text-slate-200 border-slate-400/40',
  },
  ghost: {
    type: 'ghost',
    primary: '#a78bfa',
    secondary: '#6d28d9',
    core: '#ede9fe',
    glow: 'rgba(167, 139, 250, 0.88)',
    motif: 'wisp',
    badgeClass: 'bg-violet-500/25 text-violet-200 border-violet-400/50',
  },
  rock: {
    type: 'rock',
    primary: '#d97706',
    secondary: '#78350f',
    core: '#fde68a',
    glow: 'rgba(217, 119, 6, 0.8)',
    motif: 'boulder',
    badgeClass: 'bg-amber-700/25 text-amber-200 border-amber-500/50',
  },
  ground: {
    type: 'ground',
    primary: '#f59e0b',
    secondary: '#92400e',
    core: '#fef3c7',
    glow: 'rgba(245, 158, 11, 0.8)',
    motif: 'quake',
    badgeClass: 'bg-yellow-700/25 text-amber-200 border-yellow-500/50',
  },
  steel: {
    type: 'steel',
    primary: '#cbd5e1',
    secondary: '#64748b',
    core: '#ffffff',
    glow: 'rgba(203, 213, 225, 0.82)',
    motif: 'steel_blade',
    badgeClass: 'bg-slate-500/25 text-slate-100 border-slate-300/50',
  },
  fighting: {
    type: 'fighting',
    primary: '#ef4444',
    secondary: '#b91c1c',
    core: '#fee2e2',
    glow: 'rgba(239, 68, 68, 0.85)',
    motif: 'fist_wave',
    badgeClass: 'bg-rose-500/25 text-rose-200 border-rose-400/50',
  },
  flying: {
    type: 'flying',
    primary: '#7dd3fc',
    secondary: '#38bdf8',
    core: '#f0f9ff',
    glow: 'rgba(125, 211, 252, 0.82)',
    motif: 'wind_blade',
    badgeClass: 'bg-sky-400/20 text-sky-100 border-sky-300/50',
  },
  poison: {
    type: 'poison',
    primary: '#c084fc',
    secondary: '#7e22ce',
    core: '#f3e8ff',
    glow: 'rgba(192, 132, 252, 0.85)',
    motif: 'venom_orb',
    badgeClass: 'bg-purple-500/25 text-purple-200 border-purple-400/50',
  },
  bug: {
    type: 'bug',
    primary: '#a3e635',
    secondary: '#4d7c0f',
    core: '#ecfccb',
    glow: 'rgba(163, 230, 53, 0.82)',
    motif: 'swarm',
    badgeClass: 'bg-lime-500/20 text-lime-200 border-lime-400/50',
  },
  fairy: {
    type: 'fairy',
    primary: '#f472b6',
    secondary: '#db2777',
    core: '#fce7f3',
    glow: 'rgba(244, 114, 182, 0.88)',
    motif: 'starlight',
    badgeClass: 'bg-pink-500/20 text-pink-200 border-pink-400/50',
  },
  normal: {
    type: 'normal',
    primary: '#f1f5f9',
    secondary: '#94a3b8',
    core: '#ffffff',
    glow: 'rgba(241, 245, 249, 0.78)',
    motif: 'shockwave',
    badgeClass: 'bg-slate-600/30 text-slate-100 border-slate-400/40',
  },
});

export function getTypeEffectTheme(moveType = 'normal') {
  const key = String(moveType || 'normal').toLowerCase().trim();
  return TYPE_EFFECT_THEMES[key] || TYPE_EFFECT_THEMES.normal;
}

export function prefersReducedMotionSafe() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return Boolean(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

/**
 * Derive visual attack delivery and motif from real move metadata so moves within
 * the same type (e.g., Flamethrower vs Fire Blast vs Flame Charge) look distinct.
 */
export function resolveMoveAnimationMeta({
  moveName = '',
  moveType = 'normal',
  damageClass = 'physical',
  moveObj = null,
} = {}) {
  const slug = String(moveObj?.name || moveName || '')
    .toLowerCase()
    .replace(/\s+/g, '-');
  const resolvedType = String(moveObj?.type_name || moveType || 'normal').toLowerCase();
  const theme = getTypeEffectTheme(resolvedType);
  const dmgClass = String(moveObj?.damage_class || damageClass || 'physical').toLowerCase();

  let motif = theme.motif;
  let delivery = dmgClass === 'status' ? 'status' : 'projectile';
  let isMultiHit = false;
  let isChargeMove = false;

  if (slug.includes('protect') || slug.includes('detect') || slug.includes('shield')) {
    delivery = 'protect';
  } else if (
    dmgClass === 'status' &&
    (moveObj?.healFraction > 0 ||
      slug.includes('recover') ||
      slug.includes('roost') ||
      slug.includes('synthesis') ||
      slug.includes('rest'))
  ) {
    delivery = 'heal';
  } else if (
    slug.includes('shuriken') ||
    slug.includes('bullet') ||
    slug.includes('icicle-spear') ||
    slug.includes('rock-blast') ||
    slug.includes('pin-missile') ||
    slug.includes('fury') ||
    slug.includes('double-hit') ||
    slug.includes('triple')
  ) {
    delivery = 'multi_hit';
    isMultiHit = true;
    if (resolvedType === 'water') motif = 'shuriken';
  } else if (
    slug.includes('beam') ||
    slug.includes('flamethrower') ||
    slug.includes('hydro-pump') ||
    slug.includes('thunderbolt') ||
    slug.includes('thunder') ||
    slug.includes('flash-cannon') ||
    slug.includes('psychic') ||
    slug.includes('hyper') ||
    slug.includes('pulse')
  ) {
    delivery = 'beam';
  } else if (
    slug.includes('solar') ||
    slug.includes('sky-attack') ||
    slug.includes('focus-punch') ||
    slug.includes('skull-bash') ||
    slug.includes('giga-impact') ||
    slug.includes('meteor')
  ) {
    delivery = slug.includes('giga-impact') ? 'melee' : 'beam';
    isChargeMove = true;
  } else if (
    slug.includes('storm') ||
    slug.includes('blizzard') ||
    slug.includes('earthquake') ||
    slug.includes('surf') ||
    slug.includes('discharge') ||
    slug.includes('dazzling') ||
    slug.includes('sludge-wave') ||
    slug.includes('blast')
  ) {
    delivery = 'aoe';
  } else if (
    dmgClass === 'physical' &&
    (moveObj?.makesContact ||
      slug.includes('fist') ||
      slug.includes('punch') ||
      slug.includes('claw') ||
      slug.includes('slash') ||
      slug.includes('bite') ||
      slug.includes('crunch') ||
      slug.includes('tackle') ||
      slug.includes('charge') ||
      slug.includes('strike') ||
      slug.includes('kick'))
  ) {
    delivery = 'melee';
    if (slug.includes('slash') || slug.includes('claw') || slug.includes('cut')) {
      motif = resolvedType === 'dark' ? 'shadow_crescent' : 'steel_blade';
    }
  } else if (dmgClass === 'status') {
    delivery = 'status';
  }

  return {
    type: theme.type,
    theme,
    motif,
    delivery,
    isMultiHit,
    isChargeMove,
  };
}

export function classifyEffectivenessBanner({
  effectiveness = null,
  isCrit = false,
  isProtected = false,
  isImmune = false,
  isMissed = false,
} = {}) {
  const badges = [];
  if (isProtected) {
    badges.push({ text: 'PROTECTED!', tone: 'guard' });
    return badges;
  }
  if (isMissed) {
    badges.push({ text: 'MISSED!', tone: 'miss' });
    return badges;
  }
  if (isImmune || effectiveness === 0) {
    badges.push({ text: 'IT HAD NO EFFECT!', tone: 'immune' });
    return badges;
  }
  if (isCrit) {
    badges.push({ text: 'CRITICAL HIT!', tone: 'crit' });
  }
  if (effectiveness !== null && effectiveness !== undefined) {
    if (effectiveness >= 4) {
      badges.push({ text: 'DOUBLY SUPER EFFECTIVE!', tone: 'super' });
    } else if (effectiveness >= 2) {
      badges.push({ text: 'SUPER EFFECTIVE!', tone: 'super' });
    } else if (effectiveness > 0 && effectiveness < 1) {
      badges.push({ text: 'NOT VERY EFFECTIVE!', tone: 'resist' });
    }
  }
  return badges;
}
