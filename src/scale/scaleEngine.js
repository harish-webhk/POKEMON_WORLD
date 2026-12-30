/**
 * Pokémon Scale — Authoritative Comparison Engine, Weighted Heat Score Algorithm,
 * Pool Filter Engine & Solo / One-Device Match State Machine.
 */

export const REGION_BY_GENERATION = Object.freeze({
  1: 'Kanto',
  2: 'Johto',
  3: 'Hoenn',
  4: 'Sinnoh',
  5: 'Unova',
  6: 'Kalos',
  7: 'Alola',
  8: 'Galar',
  9: 'Paldea',
});

export const ALL_SCALE_REGIONS = Object.freeze([
  'Kanto',
  'Johto',
  'Hoenn',
  'Sinnoh',
  'Unova',
  'Kalos',
  'Alola',
  'Galar',
  'Hisui',
  'Paldea',
]);

// Canonical first-partner species IDs + their direct evolutionary lines (Bulbasaur..Meowscarada)
export const STARTER_LINE_SPECIES_IDS = new Set([
  1, 2, 3, 4, 5, 6, 7, 8, 9,
  152, 153, 154, 155, 156, 157, 158, 159, 160,
  252, 253, 254, 255, 256, 257, 258, 259, 260,
  387, 388, 389, 390, 391, 392, 393, 394, 395,
  495, 496, 497, 498, 499, 500, 501, 502, 503,
  650, 651, 652, 653, 654, 655, 656, 657, 658,
  722, 723, 724, 725, 726, 727, 728, 729, 730,
  810, 811, 812, 813, 814, 815, 816, 817, 818,
  906, 907, 908, 909, 910, 911, 912, 913, 914,
]);

// Curated medium-difficulty pool of recognizable iconic Pokémon across Gens 1–9
export const POPULAR_ICONIC_SPECIES_IDS = new Set([
  1, 3, 4, 6, 7, 9, 12, 18, 25, 26, 38, 39, 52, 54, 59, 65, 68, 76, 79, 80,
  94, 95, 104, 113, 121, 123, 129, 130, 131, 132, 133, 134, 135, 136, 143, 144, 145, 146, 149, 150, 151,
  154, 157, 160, 169, 175, 181, 184, 195, 196, 197, 202, 208, 212, 214, 229, 243, 244, 245, 248, 249, 250, 251,
  254, 257, 260, 282, 289, 302, 306, 330, 334, 350, 359, 373, 376, 380, 381, 382, 383, 384, 385,
  389, 392, 395, 398, 405, 442, 445, 448, 460, 461, 468, 471, 475, 479, 483, 484, 487, 491, 493,
  497, 500, 503, 530, 534, 553, 571, 609, 612, 620, 635, 637, 643, 644,
  652, 655, 658, 663, 681, 700, 706, 716, 717, 724, 727, 730, 745, 778, 785,
  812, 815, 818, 823, 849, 861, 887, 908, 911, 914, 937, 959, 979, 998, 1000,
]);

export const SCALE_ATTRIBUTES = Object.freeze([
  { key: 'types', label: 'Type', shortLabel: 'TYPE', kind: 'categorical', defaultWeight: 16, defaultVisible: true },
  { key: 'generation', label: 'Generation', shortLabel: 'GEN', kind: 'numeric', defaultWeight: 10, defaultVisible: true },
  { key: 'region', label: 'Region', shortLabel: 'REGION', kind: 'categorical', defaultWeight: 8, defaultVisible: true },
  { key: 'evolutionStage', label: 'Evo Stage', shortLabel: 'EVO', kind: 'numeric', defaultWeight: 7, defaultVisible: true },
  { key: 'hp', label: 'HP', shortLabel: 'HP', kind: 'numeric', defaultWeight: 5, defaultVisible: true },
  { key: 'attack', label: 'Attack', shortLabel: 'ATK', kind: 'numeric', defaultWeight: 5, defaultVisible: true },
  { key: 'defense', label: 'Defense', shortLabel: 'DEF', kind: 'numeric', defaultWeight: 5, defaultVisible: true },
  { key: 'specialAttack', label: 'Sp. Attack', shortLabel: 'SPA', kind: 'numeric', defaultWeight: 5, defaultVisible: true },
  { key: 'specialDefense', label: 'Sp. Defense', shortLabel: 'SPD', kind: 'numeric', defaultWeight: 5, defaultVisible: true },
  { key: 'speed', label: 'Speed', shortLabel: 'SPE', kind: 'numeric', defaultWeight: 6, defaultVisible: true },
  { key: 'bst', label: 'Total Base Stats', shortLabel: 'BST', kind: 'numeric', defaultWeight: 10, defaultVisible: true },
  { key: 'height', label: 'Height', shortLabel: 'HT', kind: 'numeric', defaultWeight: 4, defaultVisible: false },
  { key: 'weight', label: 'Weight', shortLabel: 'WT', kind: 'numeric', defaultWeight: 4, defaultVisible: false },
  { key: 'rarityTier', label: 'Legendary / Mythical', shortLabel: 'TIER', kind: 'categorical', defaultWeight: 7, defaultVisible: true },
  { key: 'megaStatus', label: 'Mega Status', shortLabel: 'MEGA', kind: 'categorical', defaultWeight: 4, defaultVisible: false },
  { key: 'ability', label: 'Ability', shortLabel: 'ABILITY', kind: 'categorical', defaultWeight: 6, defaultVisible: false },
  { key: 'overallPower', label: 'Overall Power', shortLabel: 'POWER', kind: 'numeric', defaultWeight: 5, defaultVisible: true },
  { key: 'iqRating', label: 'IQ / Strategic Rating', shortLabel: 'IQ', kind: 'numeric', defaultWeight: 4, defaultVisible: false },
]);

export const DEFAULT_ATTRIBUTE_WEIGHTS = Object.freeze(
  Object.fromEntries(SCALE_ATTRIBUTES.map((a) => [a.key, a.defaultWeight]))
);

export const DEFAULT_VISIBLE_ATTRIBUTES = Object.freeze(
  SCALE_ATTRIBUTES.filter((a) => a.defaultVisible).map((a) => a.key)
);

export const ALL_ATTRIBUTE_KEYS = Object.freeze(SCALE_ATTRIBUTES.map((a) => a.key));

export const DEFAULT_SCALE_CONFIG = Object.freeze({
  rounds: 5,
  maxAttempts: 6,
  timeLimitSeconds: 0, // 0 = no timer
  difficulty: 'normal', // 'easy' | 'normal' | 'hard' | 'expert'
  secretMode: 'random', // 'random' | 'custom_secret'
  customSecretIds: [],
  allowRepeats: false,
  restrictGuessesToPool: true,
  multiplayerFormat: 'simultaneous', // 'simultaneous' | 'turn_based'
  visibleAttributes: [...DEFAULT_VISIBLE_ATTRIBUTES],
  enabledAttributes: [...ALL_ATTRIBUTE_KEYS],
  attributeWeights: { ...DEFAULT_ATTRIBUTE_WEIGHTS },
  pool: {
    presetCategory: 'all', // 'all' | 'legendary' | 'mythical' | 'mega' | 'starter' | 'regional' | 'custom'
    generations: [],
    regions: [],
    types: [],
    typeMatchMode: 'any', // 'any' | 'all'
    legendaryOnly: false,
    mythicalOnly: false,
    megaOnly: false,
    starterOnly: false,
    includeIds: [],
    excludeIds: [],
  },
});

export function inferPokemonRegion(raw) {
  const slug = String(raw?.name || raw?.form_name || '').toLowerCase();
  if (slug.includes('-alola')) return 'Alola';
  if (slug.includes('-galar')) return 'Galar';
  if (slug.includes('-hisui')) return 'Hisui';
  if (slug.includes('-paldea')) return 'Paldea';
  const gen = Number(raw?.generation_id ?? raw?.pokemon_species?.generation_id ?? 1);
  return REGION_BY_GENERATION[gen] || 'Kanto';
}

export function inferEvolutionStage(raw) {
  const explicitStage = Number(raw?.evolution_stage ?? raw?.evolutionStage);
  if (Number.isInteger(explicitStage) && explicitStage >= 1 && explicitStage <= 3) {
    return explicitStage;
  }

  const sp = raw?.pokemon_species || {};
  const evolvesFrom = raw?.evolves_from_species_id ?? sp?.evolves_from_species_id ?? null;
  const nextEvos = raw?.next_evolutions ?? sp?.next_evolutions ?? [];
  const hasNext = Array.isArray(nextEvos) && nextEvos.length > 0;

  // Check nested evolution_chain when loaded from species
  const chain = raw?.evolution_chain || sp?.evolution_chain;
  if (chain && typeof chain === 'object' && Array.isArray(chain.stages)) {
    const sid = Number(raw?.species_id ?? sp?.id ?? raw?.id);
    const idx = chain.stages.findIndex(
      (st) => Array.isArray(st) && st.some((node) => Number(node?.species_id ?? node?.id) === sid)
    );
    if (idx >= 0) return Math.min(3, idx + 1);
  }

  if (raw?.form_classification === 'mega') return 3;
  if (!evolvesFrom) return 1;
  return hasNext ? 2 : 3;
}

export function resolveEvolutionStageLabel(raw, stage = null) {
  const explicit = raw?.evolution_stage_label ?? raw?.evolutionStageLabel;
  if (explicit) return String(explicit);

  const resolvedStage = Number.isInteger(stage) ? stage : inferEvolutionStage(raw);
  if (resolvedStage >= 3) return 'Stage 2';
  if (resolvedStage === 2) return 'Stage 1';

  const sp = raw?.pokemon_species || {};
  const evolvesFrom = raw?.evolves_from_species_id ?? sp.evolves_from_species_id ?? null;
  const nextEvos = raw?.next_evolutions ?? sp.next_evolutions ?? [];
  let hasNext = Array.isArray(nextEvos) && nextEvos.length > 0;

  const chain = raw?.evolution_chain || sp.evolution_chain;
  if (!hasNext && chain && typeof chain === 'object' && Array.isArray(chain.stages)) {
    const sid = Number(raw?.species_id ?? sp.id ?? raw?.id);
    const idx = chain.stages.findIndex(
      (node) => Array.isArray(node) && node.some((n) => Number(n?.species_id ?? n?.id) === sid)
    );
    if (idx >= 0 && idx < chain.stages.length - 1) hasNext = true;
  }

  if (hasNext) return 'Basic';
  return evolvesFrom ? 'Stage 1' : 'Standalone';
}

export function getAttackTierLabel(attack) {
  const n = Number(attack || 0);
  if (n >= 125) return 'Very High Atk';
  if (n >= 95) return 'High Atk';
  if (n >= 70) return 'Moderate Atk';
  if (n >= 45) return 'Low Atk';
  return 'Very Low Atk';
}

export function getSpeedTierLabel(speed) {
  const n = Number(speed || 0);
  if (n >= 120) return 'Blazing';
  if (n >= 95) return 'Fast';
  if (n >= 65) return 'Moderate';
  if (n >= 40) return 'Slow';
  return 'Very Slow';
}

export function formatTypeName(type) {
  const value = String(type || '').trim();
  if (!value) return '';
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function computeOverallPower(stats) {
  const hp = Number(stats.hp || 0);
  const atk = Number(stats.attack || 0);
  const def = Number(stats.defense || 0);
  const spa = Number(stats.special_attack || 0);
  const spd = Number(stats.special_defense || 0);
  const spe = Number(stats.speed || 0);
  const bst = Number(stats.base_stat_total || hp + atk + def + spa + spd + spe);
  return Math.max(10, Math.round(bst * 0.55 + Math.max(atk, spa) * 0.9 + spe * 0.65));
}

export function computeStrategicIqRating(mon, stats) {
  const atk = Number(stats.attack || 60);
  const def = Number(stats.defense || 60);
  const spa = Number(stats.special_attack || 60);
  const spd = Number(stats.special_defense || 60);
  const spe = Number(stats.speed || 60);
  const dualTypeBonus = mon.secondary_type ? 12 : 4;
  const mixedOffenseBonus = Math.abs(atk - spa) <= 20 ? 12 : 5;
  const specialTactical = Math.round((spa + spd) * 0.19);
  const tempoRead = Math.round(spe * 0.16);
  const defensiveAwareness = Math.round(def * 0.08);
  const mythicalGeniusBonus = mon.is_mythical || mon.is_legendary ? 8 : 0;
  return Math.max(
    15,
    Math.min(100, dualTypeBonus + mixedOffenseBonus + specialTactical + tempoRead + defensiveAwareness + mythicalGeniusBonus)
  );
}

/**
 * Normalize any Pokédex / catalogue / starter record into a uniform Scale Pokémon object.
 */
export function normalizeScalePokemon(raw) {
  if (!raw) return null;
  if (raw.__scaleNormalized) return raw;

  const sp = raw.pokemon_species || {};
  const statsObj = raw.pokemon_stats || raw;
  const hp = Number(statsObj.hp ?? raw.hp ?? 60);
  const attack = Number(statsObj.attack ?? raw.attack ?? 60);
  const defense = Number(statsObj.defense ?? raw.defense ?? 60);
  const specialAttack = Number(statsObj.special_attack ?? raw.special_attack ?? 60);
  const specialDefense = Number(statsObj.special_defense ?? raw.special_defense ?? 60);
  const speed = Number(statsObj.speed ?? raw.speed ?? 60);
  const bst = Number(
    statsObj.base_stat_total ??
      raw.base_stat_total ??
      hp + attack + defense + specialAttack + specialDefense + speed
  );

  const speciesId = Number(raw.species_id ?? sp.id ?? raw.id ?? 1);
  const generation = Number(raw.generation_id ?? sp.generation_id ?? 1);
  const isLegendary = Boolean(raw.is_legendary ?? sp.is_legendary ?? false);
  const isMythical = Boolean(raw.is_mythical ?? sp.is_mythical ?? false);
  const formClass = raw.form_classification || 'default';
  const isMega = formClass === 'mega' || String(raw.name || '').includes('-mega');

  const rawAbilities = Array.isArray(raw.pokemon_abilities) ? raw.pokemon_abilities : [];
  const abilityNames = rawAbilities
    .map((entry) => entry?.abilities?.display_name || entry?.abilities?.name || entry?.display_name || entry?.name)
    .filter(Boolean);
  const primaryAbility = raw.primary_ability || abilityNames[0] || 'Unknown';

  const primaryType = String(raw.primary_type || 'normal').toLowerCase();
  const secondaryType = raw.secondary_type ? String(raw.secondary_type).toLowerCase() : null;
  const heightDm = Number(raw.height ?? 10);
  const weightHg = Number(raw.weight ?? 200);

  const statsBundle = {
    hp,
    attack,
    defense,
    special_attack: specialAttack,
    special_defense: specialDefense,
    speed,
    base_stat_total: bst,
  };

  return {
    __scaleNormalized: true,
    id: Number(raw.id),
    speciesId,
    name: String(raw.name || raw.display_name || `pokemon-${raw.id}`).toLowerCase(),
    displayName: raw.display_name || raw.displayName || raw.name || `#${raw.id}`,
    artworkUrl:
      raw.official_artwork_url ||
      raw.artworkUrl ||
      `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${raw.id}.png`,
    spriteUrl:
      raw.front_default_sprite ||
      raw.spriteUrl ||
      `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${raw.id}.png`,
    primaryType,
    secondaryType,
    types: [primaryType, secondaryType].filter(Boolean),
    generation,
    generationLabel: `Gen ${generation}`,
    region: inferPokemonRegion(raw),
    evolutionStage: inferEvolutionStage(raw),
    evolutionStageLabel: resolveEvolutionStageLabel(raw, inferEvolutionStage(raw)),
    hp,
    attack,
    defense,
    specialAttack,
    specialDefense,
    speed,
    bst,
    height: heightDm,
    weight: weightHg,
    rarityTier: isMythical ? 'Mythical' : isLegendary ? 'Legendary' : 'Standard',
    isLegendary,
    isMythical,
    megaStatus: isMega ? 'Mega' : 'Standard',
    isMega,
    isStarter: Boolean(raw.is_starter ?? STARTER_LINE_SPECIES_IDS.has(speciesId)),
    formClassification: formClass,
    isDefault: raw.is_default !== false && formClass === 'default',
    ability: primaryAbility,
    abilityList: abilityNames.length > 0 ? abilityNames : [primaryAbility],
    overallPower: computeOverallPower(statsBundle),
    iqRating: computeStrategicIqRating({ ...raw, secondary_type: secondaryType, is_legendary: isLegendary, is_mythical: isMythical }, statsBundle),
  };
}

export function mergeScaleConfig(partial = {}) {
  const base = DEFAULT_SCALE_CONFIG;
  const mergedPool = {
    ...base.pool,
    ...(partial.pool || {}),
  };
  return {
    ...base,
    ...partial,
    rounds: Math.max(1, Math.min(20, Number(partial.rounds ?? base.rounds) || 5)),
    maxAttempts: Math.max(1, Math.min(20, Number(partial.maxAttempts ?? base.maxAttempts) || 6)),
    timeLimitSeconds: Math.max(0, Math.min(300, Number(partial.timeLimitSeconds ?? base.timeLimitSeconds) || 0)),
    difficulty: ['easy', 'normal', 'hard', 'expert'].includes(partial.difficulty)
      ? partial.difficulty
      : base.difficulty,
    multiplayerFormat: partial.multiplayerFormat === 'turn_based' ? 'turn_based' : 'simultaneous',
    visibleAttributes:
      Array.isArray(partial.visibleAttributes) && partial.visibleAttributes.length > 0
        ? partial.visibleAttributes
        : [...base.visibleAttributes],
    enabledAttributes:
      Array.isArray(partial.enabledAttributes) && partial.enabledAttributes.length > 0
        ? partial.enabledAttributes
        : [...base.enabledAttributes],
    attributeWeights: {
      ...base.attributeWeights,
      ...(partial.attributeWeights || {}),
    },
    pool: mergedPool,
  };
}

/**
 * Filter a list of Pokémon by all Pokémon Scale Pool rules.
 */
export function filterScalePool(rawCatalogue = [], rawConfig = DEFAULT_SCALE_CONFIG) {
  const config = mergeScaleConfig(rawConfig);
  const pool = config.pool || {};
  const includeSet = new Set((pool.includeIds || []).map(Number));
  const excludeSet = new Set((pool.excludeIds || []).map(Number));

  const normalized = (rawCatalogue || []).map(normalizeScalePokemon).filter(Boolean);

  const filtered = normalized.filter((mon) => {
    if (excludeSet.has(mon.id)) return false;

    // If custom-only selection was explicitly populated with no broad filters
    if (pool.presetCategory === 'custom' && includeSet.size > 0) {
      return includeSet.has(mon.id);
    }

    if (includeSet.has(mon.id)) return true;

    if ((pool.popularOnly || pool.presetCategory === 'popular') && !POPULAR_ICONIC_SPECIES_IDS.has(mon.speciesId) && !POPULAR_ICONIC_SPECIES_IDS.has(mon.id)) {
      return false;
    }
    if ((pool.legendaryOnly || pool.presetCategory === 'legendary') && !mon.isLegendary) return false;
    if ((pool.mythicalOnly || pool.presetCategory === 'mythical') && !mon.isMythical) return false;
    if ((pool.megaOnly || pool.presetCategory === 'mega') && !mon.isMega) return false;
    if ((pool.starterOnly || pool.presetCategory === 'starter') && !mon.isStarter) return false;
    if (pool.presetCategory === 'regional' && mon.formClassification !== 'regional') return false;

    if (Array.isArray(pool.generations) && pool.generations.length > 0) {
      if (!pool.generations.map(Number).includes(mon.generation)) return false;
    }

    if (Array.isArray(pool.regions) && pool.regions.length > 0) {
      if (!pool.regions.includes(mon.region)) return false;
    }

    if (Array.isArray(pool.types) && pool.types.length > 0) {
      const targetTypes = pool.types.map((t) => String(t).toLowerCase());
      if (pool.typeMatchMode === 'all') {
        if (!targetTypes.every((t) => mon.types.includes(t))) return false;
      } else if (!targetTypes.some((t) => mon.types.includes(t))) {
        return false;
      }
    }

    // Difficulty subtle pool curation unless explicitly filtering special forms
    const hasFormOverride =
      pool.megaOnly ||
      pool.presetCategory === 'mega' ||
      pool.presetCategory === 'regional' ||
      includeSet.size > 0;
    if (!hasFormOverride && config.difficulty === 'easy' && !mon.isDefault) {
      return false;
    }

    return true;
  });

  if (
    (pool.popularOnly || pool.presetCategory === 'popular') &&
    filtered.length === 0 &&
    normalized.length > 0
  ) {
    return normalized.filter((mon) => !excludeSet.has(mon.id));
  }

  return filtered;
}

function scoreNumericDistance(gVal, sVal, maxSpan, thresholds = [0, 0.14, 0.34]) {
  const g = Number(gVal || 0);
  const s = Number(sVal || 0);
  const diff = s - g;
  const absDiff = Math.abs(diff);
  const ratio = Math.min(1, absDiff / Math.max(1, maxSpan));
  const closeness = Math.max(0, Math.pow(1 - ratio, 0.85));

  let status = 'far';
  if (absDiff === 0) status = 'exact';
  else if (ratio <= thresholds[1]) status = 'close';
  else if (ratio <= thresholds[2]) status = 'moderate';

  const direction = diff === 0 ? 'match' : diff > 0 ? 'up' : 'down';
  return { status, direction, score01: absDiff === 0 ? 1 : closeness };
}

function scoreLogNumericDistance(gVal, sVal, logSpan = 3.2) {
  const g = Math.max(0.1, Number(gVal || 0));
  const s = Math.max(0.1, Number(sVal || 0));
  const diff = s - g;
  if (Math.abs(diff) < 0.01) {
    return { status: 'exact', direction: 'match', score01: 1 };
  }
  const logRatio = Math.min(1, Math.abs(Math.log1p(s) - Math.log1p(g)) / logSpan);
  const score01 = Math.max(0, 1 - logRatio);
  const status = logRatio <= 0.16 ? 'close' : logRatio <= 0.38 ? 'moderate' : 'far';
  return { status, direction: diff > 0 ? 'up' : 'down', score01 };
}

export function formatAttributeValue(mon, key) {
  switch (key) {
    case 'types':
      return mon.types.map((t) => t.toUpperCase()).join(' / ');
    case 'generation':
      return `Gen ${mon.generation}`;
    case 'region':
      return mon.region;
    case 'evolutionStage':
      return `Stage ${mon.evolutionStage}`;
    case 'height':
      return `${(mon.height / 10).toFixed(1)} m`;
    case 'weight':
      return `${(mon.weight / 10).toFixed(1)} kg`;
    case 'rarityTier':
      return mon.rarityTier;
    case 'megaStatus':
      return mon.megaStatus;
    case 'ability':
      return mon.ability;
    default:
      return String(mon[key] ?? '—');
  }
}

/**
 * Compare a guessed Pokémon against the secret Pokémon across any single attribute.
 * Uses only real Pokémon fields & deterministic status tiers: exact | close | moderate | far.
 */
export function computeAttributeComparison(rawGuess, rawSecret, key) {
  const guess = normalizeScalePokemon(rawGuess);
  const secret = normalizeScalePokemon(rawSecret);
  const displayValue = formatAttributeValue(guess, key);

  if (key === 'types') {
    const overlap = guess.types.filter((t) => secret.types.includes(t));
    const exactSame =
      guess.types.length === secret.types.length &&
      guess.types.every((t) => secret.types.includes(t));
    if (exactSame) {
      return { key, displayValue, status: 'exact', direction: 'match', score01: 1, hint: 'Exact Type Match' };
    }
    if (overlap.length > 0) {
      return {
        key,
        displayValue,
        status: 'close',
        direction: 'match',
        score01: 0.58,
        hint: `Shares ${overlap.map((t) => t.toUpperCase()).join(', ')}`,
      };
    }
    return { key, displayValue, status: 'far', direction: 'match', score01: 0, hint: 'Different Types' };
  }

  if (key === 'region') {
    if (guess.region === secret.region) {
      return { key, displayValue, status: 'exact', direction: 'match', score01: 1 };
    }
    if (guess.generation === secret.generation) {
      return { key, displayValue, status: 'close', direction: 'match', score01: 0.6 };
    }
    return { key, displayValue, status: 'far', direction: 'match', score01: 0 };
  }

  if (key === 'rarityTier') {
    if (guess.rarityTier === secret.rarityTier) {
      return { key, displayValue, status: 'exact', direction: 'match', score01: 1 };
    }
    const bothSpecial = guess.rarityTier !== 'Standard' && secret.rarityTier !== 'Standard';
    return {
      key,
      displayValue,
      status: bothSpecial ? 'close' : 'far',
      direction: 'match',
      score01: bothSpecial ? 0.5 : 0,
    };
  }

  if (key === 'megaStatus') {
    const exact = guess.megaStatus === secret.megaStatus;
    return { key, displayValue, status: exact ? 'exact' : 'far', direction: 'match', score01: exact ? 1 : 0 };
  }

  if (key === 'ability') {
    if (guess.ability.toLowerCase() === secret.ability.toLowerCase()) {
      return { key, displayValue, status: 'exact', direction: 'match', score01: 1 };
    }
    const shared = (guess.abilityList || []).some((ab) =>
      (secret.abilityList || []).some((sab) => sab.toLowerCase() === ab.toLowerCase())
    );
    return {
      key,
      displayValue,
      status: shared ? 'close' : 'far',
      direction: 'match',
      score01: shared ? 0.55 : 0,
    };
  }

  if (key === 'generation') {
    return { key, displayValue, ...scoreNumericDistance(guess.generation, secret.generation, 8, [0, 0.15, 0.4]) };
  }
  if (key === 'evolutionStage') {
    return { key, displayValue, ...scoreNumericDistance(guess.evolutionStage, secret.evolutionStage, 2, [0, 0.55, 0.6]) };
  }
  if (['hp', 'attack', 'defense', 'specialAttack', 'specialDefense', 'speed'].includes(key)) {
    return { key, displayValue, ...scoreNumericDistance(guess[key], secret[key], 160, [0, 0.14, 0.34]) };
  }
  if (key === 'bst') {
    return { key, displayValue, ...scoreNumericDistance(guess.bst, secret.bst, 450, [0, 0.13, 0.32]) };
  }
  if (key === 'height') {
    return { key, displayValue, ...scoreLogNumericDistance(guess.height, secret.height, 2.8) };
  }
  if (key === 'weight') {
    return { key, displayValue, ...scoreLogNumericDistance(guess.weight, secret.weight, 4.4) };
  }
  if (key === 'overallPower') {
    return { key, displayValue, ...scoreNumericDistance(guess.overallPower, secret.overallPower, 420, [0, 0.12, 0.3]) };
  }
  if (key === 'iqRating') {
    return { key, displayValue, ...scoreNumericDistance(guess.iqRating, secret.iqRating, 70, [0, 0.15, 0.35]) };
  }

  return { key, displayValue, status: 'far', direction: 'match', score01: 0 };
}

/**
 * Weighted deterministic Heat Score (0–100).
 * Guaranteed: 100 === exact mystery Pokémon; non-exact <= 99.
 */
export function computeScaleHeatScore(rawGuess, rawSecret, rawConfig = DEFAULT_SCALE_CONFIG) {
  const guess = normalizeScalePokemon(rawGuess);
  const secret = normalizeScalePokemon(rawSecret);
  if (!guess || !secret) return 0;
  if (guess.id === secret.id) return 100;

  const config = mergeScaleConfig(rawConfig);
  const activeKeys = (config.enabledAttributes || ALL_ATTRIBUTE_KEYS).filter(
    (k) => SCALE_ATTRIBUTES.some((a) => a.key === k)
  );
  const keys = activeKeys.length > 0 ? activeKeys : ALL_ATTRIBUTE_KEYS;

  let weightedSum = 0;
  let totalWeight = 0;
  for (const key of keys) {
    const w = Math.max(0, Number(config.attributeWeights?.[key] ?? DEFAULT_ATTRIBUTE_WEIGHTS[key] ?? 1));
    if (w <= 0) continue;
    const comp = computeAttributeComparison(guess, secret, key);
    weightedSum += comp.score01 * w;
    totalWeight += w;
  }

  if (totalWeight <= 0) return 0;
  const rawScore = Math.round((weightedSum / totalWeight) * 100);
  // Different Pokémon must never display 100
  return Math.max(1, Math.min(99, rawScore));
}

export function evaluateScaleGuess(rawGuess, rawSecret, rawConfig = DEFAULT_SCALE_CONFIG) {
  const guess = normalizeScalePokemon(rawGuess);
  const secret = normalizeScalePokemon(rawSecret);
  const config = mergeScaleConfig(rawConfig);
  const isExactMatch = guess.id === secret.id;
  const heatScore = computeScaleHeatScore(guess, secret, config);

  const comparisons = {};
  for (const attr of SCALE_ATTRIBUTES) {
    comparisons[attr.key] = computeAttributeComparison(guess, secret, attr.key);
  }

  return {
    pokemonId: guess.id,
    displayName: guess.displayName,
    artworkUrl: guess.artworkUrl,
    spriteUrl: guess.spriteUrl,
    primaryType: guess.primaryType,
    secondaryType: guess.secondaryType,
    heatScore,
    isExactMatch,
    comparisons,
  };
}

function computeRoundPoints({ found, attemptsUsed, maxAttempts, bestHeat }) {
  if (found) {
    const efficiencyBonus = Math.max(0, (maxAttempts - attemptsUsed) * 20);
    return 150 + efficiencyBonus;
  }
  return Math.round((bestHeat || 0) * 0.75);
}

function pickNextSecretForRound(pool, usedSecretIds = [], config = DEFAULT_SCALE_CONFIG) {
  if (!pool || pool.length === 0) return null;

  if (
    config.secretMode === 'custom_secret' &&
    Array.isArray(config.customSecretIds) &&
    config.customSecretIds.length > 0
  ) {
    const customPool = pool.filter((m) => config.customSecretIds.map(Number).includes(m.id));
    if (customPool.length > 0) {
      const remainingCustom = config.allowRepeats
        ? customPool
        : customPool.filter((m) => !usedSecretIds.includes(m.id));
      const candidates = remainingCustom.length > 0 ? remainingCustom : customPool;
      return candidates[Math.floor(Math.random() * candidates.length)];
    }
  }

  const unused = config.allowRepeats
    ? pool
    : pool.filter((m) => !usedSecretIds.includes(m.id));
  const candidates = unused.length > 0 ? unused : pool;
  return candidates[Math.floor(Math.random() * candidates.length)];
}

/**
 * Create a complete Local / Solo or 2-Player One-Device Pokémon Scale session.
 */
export function createLocalScaleMatchState({
  config: rawConfig = {},
  catalogue = [],
  players = [{ id: 'p1', name: 'Trainer 1' }],
  mode = 'solo', // 'solo' | 'one_device'
} = {}) {
  const config = mergeScaleConfig(rawConfig);
  const eligiblePool = filterScalePool(catalogue, config);
  if (eligiblePool.length === 0) {
    throw new Error('No Pokémon match the selected pool filters. Relax filters before starting.');
  }

  const normalizedPlayers = (players && players.length > 0 ? players : [{ id: 'p1', name: 'Trainer 1' }]).map(
    (p, idx) => ({
      id: p.id || `p${idx + 1}`,
      name: String(p.name || `Player ${idx + 1}`).trim() || `Player ${idx + 1}`,
      score: 0,
      correctCount: 0,
      totalAttempts: 0,
      heatSum: 0,
      heatCount: 0,
      bestHeatOverall: 0,
      discoveredIds: [],
    })
  );

  const firstSecret = pickNextSecretForRound(eligiblePool, [], config);
  const playerStates = Object.fromEntries(
    normalizedPlayers.map((p) => [
      p.id,
      {
        guesses: [],
        bestHeat: 0,
        found: false,
        finished: false,
        pointsEarned: 0,
      },
    ])
  );

  return {
    id: `scale-local-${Date.now()}`,
    mode,
    config,
    eligiblePool,
    searchablePool: config.restrictGuessesToPool
      ? eligiblePool
      : (catalogue || []).map(normalizeScalePokemon).filter(Boolean),
    players: normalizedPlayers,
    currentRound: 1,
    totalRounds: config.rounds,
    activePlayerIndex: 0,
    phase: 'playing', // 'playing' | 'handoff' | 'round_reveal' | 'match_complete'
    roundSecret: firstSecret,
    usedSecretIds: [firstSecret.id],
    playerStates,
    roundSummaries: [],
  };
}

/**
 * Submit a guess in Solo or One-Device mode. Enforces duplicate prevention,
 * pool restriction, attempt limits, privacy handoff for 2P One-Device, and scoring.
 */
export function submitLocalScaleGuess(state, guessPokemonOrId, { timedOut = false } = {}) {
  if (!state || state.phase !== 'playing') {
    return { ok: false, reason: 'Current round is not accepting guesses.' };
  }

  const activePlayer = state.players[state.activePlayerIndex];
  const pState = state.playerStates[activePlayer.id];
  if (!pState || pState.finished) {
    return { ok: false, reason: 'Player has already finished this round.' };
  }

  if (timedOut) {
    const nextPlayerState = {
      ...pState,
      finished: true,
      pointsEarned: computeRoundPoints({
        found: false,
        attemptsUsed: pState.guesses.length,
        maxAttempts: state.config.maxAttempts,
        bestHeat: pState.bestHeat,
      }),
    };
    const nextActivePlayer = {
      ...activePlayer,
      score: (activePlayer.score || 0) + nextPlayerState.pointsEarned,
    };
    const nextState = {
      ...state,
      players: state.players.map((p, idx) =>
        idx === state.activePlayerIndex ? nextActivePlayer : p
      ),
      playerStates: {
        ...state.playerStates,
        [activePlayer.id]: nextPlayerState,
      },
    };
    return { ok: true, timedOut: true, nextState: advanceLocalTurnOrRound(nextState) };
  }

  const guessId = typeof guessPokemonOrId === 'object' ? Number(guessPokemonOrId?.id) : Number(guessPokemonOrId);
  const allowedPool = state.config.restrictGuessesToPool ? state.eligiblePool : state.searchablePool;
  const guessMon = allowedPool.find((m) => m.id === guessId);
  if (!guessMon) {
    return { ok: false, reason: 'Selected Pokémon is outside the allowed pool for this match.' };
  }

  if (pState.guesses.some((g) => g.pokemonId === guessMon.id)) {
    return { ok: false, reason: `You already guessed ${guessMon.displayName} this round.` };
  }

  const evalRes = evaluateScaleGuess(guessMon, state.roundSecret, state.config);
  const attemptNumber = pState.guesses.length + 1;
  const nextSequence = Number(state.guessSequence || 0) + 1;
  const entry = {
    attemptNumber,
    sequence: nextSequence,
    submittedAt: Date.now(),
    ...evalRes,
  };

  const nextGuesses = [...pState.guesses, entry];
  const nextBestHeat = Math.max(pState.bestHeat, evalRes.heatScore);
  const foundMatch = evalRes.isExactMatch ? true : pState.found;
  const isFinished = evalRes.isExactMatch || nextGuesses.length >= state.config.maxAttempts;
  const pointsEarned = isFinished
    ? computeRoundPoints({
        found: foundMatch,
        attemptsUsed: nextGuesses.length,
        maxAttempts: state.config.maxAttempts,
        bestHeat: nextBestHeat,
      })
    : pState.pointsEarned || 0;

  const nextPlayerState = {
    ...pState,
    guesses: nextGuesses,
    bestHeat: nextBestHeat,
    found: foundMatch,
    finished: isFinished,
    pointsEarned,
  };

  const nextActivePlayer = {
    ...activePlayer,
    totalAttempts: (activePlayer.totalAttempts || 0) + 1,
    heatSum: (activePlayer.heatSum || 0) + evalRes.heatScore,
    heatCount: (activePlayer.heatCount || 0) + 1,
    bestHeatOverall: Math.max(activePlayer.bestHeatOverall || 0, evalRes.heatScore),
    correctCount: evalRes.isExactMatch
      ? (activePlayer.correctCount || 0) + 1
      : activePlayer.correctCount || 0,
    discoveredIds:
      evalRes.isExactMatch && !(activePlayer.discoveredIds || []).includes(state.roundSecret.id)
        ? [...(activePlayer.discoveredIds || []), state.roundSecret.id]
        : [...(activePlayer.discoveredIds || [])],
    score: isFinished ? (activePlayer.score || 0) + pointsEarned : activePlayer.score || 0,
  };

  const nextState = {
    ...state,
    guessSequence: nextSequence,
    players: state.players.map((p, idx) =>
      idx === state.activePlayerIndex ? nextActivePlayer : p
    ),
    playerStates: {
      ...state.playerStates,
      [activePlayer.id]: nextPlayerState,
    },
  };

  const updated = advanceLocalTurnOrRound(nextState);
  return { ok: true, entry, nextState: updated };
}

/**
 * Pure deterministic comparator for Pokémon Scale guess history:
 * - 'latest': Newest guess first (monotonic sequence -> attemptNumber -> submittedAt)
 * - 'heat': Highest Heat Score descending (ties broken by newest attempt first)
 * - 'oldest': Attempt # ascending (preserves exact sequential #1, #2, #3...)
 */
export function sortScaleGuesses(guesses = [], sortMode = 'latest') {
  const list = Array.isArray(guesses) ? [...guesses] : [];
  const getOrder = (g) => {
    const seq = Number(g?.sequence);
    const att = Number(g?.attemptNumber);
    if (Number.isFinite(seq) && seq > 0) return seq;
    if (Number.isFinite(att) && att > 0) return att;
    return 0;
  };
  const getTime = (g) => {
    const ts = Number(g?.submittedAt);
    return Number.isFinite(ts) ? ts : 0;
  };

  if (sortMode === 'heat') {
    return list.sort((a, b) => {
      const heatDiff = (Number(b?.heatScore) || 0) - (Number(a?.heatScore) || 0);
      if (heatDiff !== 0) return heatDiff;
      const orderDiff = getOrder(b) - getOrder(a);
      if (orderDiff !== 0) return orderDiff;
      const timeDiff = getTime(b) - getTime(a);
      if (timeDiff !== 0) return timeDiff;
      return (Number(b?.pokemonId) || 0) - (Number(a?.pokemonId) || 0);
    });
  }

  if (sortMode === 'oldest') {
    return list.sort((a, b) => {
      const attDiff = (Number(a?.attemptNumber) || 0) - (Number(b?.attemptNumber) || 0);
      if (attDiff !== 0) return attDiff;
      const orderDiff = getOrder(a) - getOrder(b);
      if (orderDiff !== 0) return orderDiff;
      return getTime(a) - getTime(b);
    });
  }

  // Default: 'latest' (Newest first)
  return list.sort((a, b) => {
    const orderDiff = getOrder(b) - getOrder(a);
    if (orderDiff !== 0) return orderDiff;
    const attDiff = (Number(b?.attemptNumber) || 0) - (Number(a?.attemptNumber) || 0);
    if (attDiff !== 0) return attDiff;
    const timeDiff = getTime(b) - getTime(a);
    if (timeDiff !== 0) return timeDiff;
    return (Number(b?.pokemonId) || 0) - (Number(a?.pokemonId) || 0);
  });
}

export function getLatestScaleGuess(guesses = []) {
  const sorted = sortScaleGuesses(guesses, 'latest');
  return sorted.length > 0 ? sorted[0] : null;
}

function advanceLocalTurnOrRound(state) {
  const activePlayer = state.players[state.activePlayerIndex];
  const pState = state.playerStates[activePlayer.id];
  if (!pState.finished) {
    return { ...state };
  }

  // If One-Device multiplayer has another unfinished player, trigger Privacy Handoff Curtain!
  const nextPendingIdx = state.players.findIndex(
    (p, idx) => idx > state.activePlayerIndex && !state.playerStates[p.id]?.finished
  );
  if (nextPendingIdx >= 0) {
    return {
      ...state,
      activePlayerIndex: nextPendingIdx,
      phase: 'handoff',
    };
  }

  // All players completed this round -> Reveal Mystery Pokémon!
  const summary = {
    roundNumber: state.currentRound,
    secret: state.roundSecret,
    playerResults: state.players.map((p) => {
      const ps = state.playerStates[p.id];
      return {
        playerId: p.id,
        playerName: p.name,
        found: ps.found,
        attempts: ps.guesses.length,
        bestHeat: ps.bestHeat,
        pointsEarned: ps.pointsEarned,
        guesses: ps.guesses,
      };
    }),
  };

  return {
    ...state,
    phase: 'round_reveal',
    roundSummaries: [...state.roundSummaries, summary],
  };
}

export function resumeFromHandoff(state) {
  if (!state || state.phase !== 'handoff') return state;
  return { ...state, phase: 'playing' };
}

export function proceedToNextLocalRound(state) {
  if (!state || state.phase !== 'round_reveal') return state;
  if (state.currentRound >= state.totalRounds) {
    return { ...state, phase: 'match_complete' };
  }

  const nextSecret = pickNextSecretForRound(state.eligiblePool, state.usedSecretIds, state.config);
  const resetPlayerStates = Object.fromEntries(
    state.players.map((p) => [
      p.id,
      {
        guesses: [],
        bestHeat: 0,
        found: false,
        finished: false,
        pointsEarned: 0,
      },
    ])
  );

  return {
    ...state,
    currentRound: state.currentRound + 1,
    activePlayerIndex: 0,
    phase: 'playing',
    roundSecret: nextSecret,
    usedSecretIds: [...state.usedSecretIds, nextSecret.id],
    playerStates: resetPlayerStates,
  };
}

export function buildLocalMatchResults(state) {
  if (!state) return null;
  const rankings = [...state.players]
    .map((p) => ({
      ...p,
      avgHeat: p.heatCount > 0 ? Math.round(p.heatSum / p.heatCount) : 0,
    }))
    .sort((a, b) => b.score - a.score || b.correctCount - a.correctCount || b.bestHeatOverall - a.bestHeatOverall);

  const top = rankings[0];
  const tied = rankings.length > 1 && rankings[0].score === rankings[1].score;
  return {
    winner: tied ? null : top,
    isTie: tied,
    rankings,
    roundSummaries: state.roundSummaries,
    totalRounds: state.totalRounds,
  };
}

/**
 * Classic deduction helper: derives narrowed weight/height bounds from guesses
 * plus the 3 classic progressive clue reveals (Types & Evolution Stage,
 * Generation & Region, Power & Speed). Reveals are paced at 3 per round.
 */
export const CLASSIC_CLUE_TOTAL = 3;

export function computeScaleDeductionState({
  secret = null,
  roundMetadata = null,
  guesses = [],
  revealedCluesCount = 0,
} = {}) {
  const s = secret ? normalizeScalePokemon(secret) : null;
  const metaClues = Array.isArray(roundMetadata?.progressiveClues)
    ? roundMetadata.progressiveClues.filter((c) => c && c.text)
    : [];
  const syncedReveals = Number.isFinite(Number(roundMetadata?.revealedCluesCount))
    ? Number(roundMetadata.revealedCluesCount)
    : 0;
  const effectiveReveals = Math.max(Number(revealedCluesCount) || 0, syncedReveals);
  const clampedReveals = Math.max(0, Math.min(CLASSIC_CLUE_TOTAL, effectiveReveals));

  let minWeightKg = 0;
  let maxWeightKg = 1000;
  let minHeightM = 0;
  let maxHeightM = 20;
  let minGen = 1;
  let maxGen = 9;
  let exactGen = null;
  const confirmedTypes = new Set();

  for (const g of guesses || []) {
    const comps = g.comparisons || {};

    const wComp = comps.weight;
    const wNum = parseFloat(String(wComp?.displayValue || '').replace(/[^\d.]/g, ''));
    if (Number.isFinite(wNum)) {
      if (wComp.direction === 'up') minWeightKg = Math.max(minWeightKg, wNum);
      else if (wComp.direction === 'down') maxWeightKg = Math.min(maxWeightKg, wNum);
      else if (wComp.status === 'exact') {
        minWeightKg = wNum;
        maxWeightKg = wNum;
      }
    }

    const hComp = comps.height;
    const hNum = parseFloat(String(hComp?.displayValue || '').replace(/[^\d.]/g, ''));
    if (Number.isFinite(hNum)) {
      if (hComp.direction === 'up') minHeightM = Math.max(minHeightM, hNum);
      else if (hComp.direction === 'down') maxHeightM = Math.min(maxHeightM, hNum);
      else if (hComp.status === 'exact') {
        minHeightM = hNum;
        maxHeightM = hNum;
      }
    }

    const genComp = comps.generation;
    const gNum = parseInt(String(genComp?.displayValue || '').replace(/[^\d]/g, ''), 10);
    if (Number.isFinite(gNum)) {
      if (genComp.direction === 'up') minGen = Math.max(minGen, gNum + 1);
      else if (genComp.direction === 'down') maxGen = Math.min(maxGen, gNum - 1);
      else if (genComp.status === 'exact') exactGen = gNum;
    }

    const tComp = comps.types;
    if (tComp?.status === 'exact') {
      String(tComp.displayValue || '')
        .split('/')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean)
        .forEach((t) => confirmedTypes.add(t));
    } else if (tComp?.status === 'close' && g.primaryType) {
      if (s && s.types.includes(g.primaryType)) confirmedTypes.add(g.primaryType);
      if (s && g.secondaryType && s.types.includes(g.secondaryType)) confirmedTypes.add(g.secondaryType);
    }
  }

  const weightKg = s ? s.weight / 10 : null;
  const rawMetaBracket =
    typeof roundMetadata?.weightBracket === 'string' &&
    roundMetadata.weightBracket.trim() &&
    !/unknown/i.test(roundMetadata.weightBracket)
      ? roundMetadata.weightBracket.trim()
      : null;

  const derivedFromGuesses =
    minWeightKg > 0 || maxWeightKg < 1000
      ? `${minWeightKg.toFixed(1)} – ${maxWeightKg.toFixed(1)} kg`
      : null;

  const weightBracket =
    weightKg !== null
      ? weightKg < 20
        ? 'Light (< 20 kg)'
        : weightKg <= 100
          ? 'Medium (20 – 100 kg)'
          : 'Heavy (100+ kg)'
      : rawMetaBracket || derivedFromGuesses || 'Calibrating scale...';

  const weightBracketReady = Boolean(weightKg !== null || rawMetaBracket || derivedFromGuesses);

  const progressiveClues = s
    ? [
        {
          id: 'typeStage',
          label: 'Types & Evolution Stage',
          text: `Stage: ${s.evolutionStageLabel} • Type: ${s.types.map(formatTypeName).join(' / ')}`,
        },
        {
          id: 'genRegion',
          label: 'Generation & Region',
          text: `Gen ${s.generation} • ${s.region}`,
        },
        {
          id: 'powerSpeed',
          label: 'Power & Speed',
          text: `Power: ${s.bst} BST (${getAttackTierLabel(s.attack)}) • Speed: ${s.speed} (${getSpeedTierLabel(s.speed)})`,
        },
      ]
    : metaClues;

  return {
    minWeightKg,
    maxWeightKg,
    minHeightM,
    maxHeightM,
    minGen,
    maxGen,
    exactGen,
    confirmedTypes: Array.from(confirmedTypes),
    weightBracket,
    weightBracketReady,
    progressiveClues,
    cluesRevealed: clampedReveals,
    cluesRemaining: Math.max(0, (progressiveClues.length || CLASSIC_CLUE_TOTAL) - clampedReveals),
    cluesTotal: progressiveClues.length || CLASSIC_CLUE_TOTAL,
  };
}
