import { resolvePokemonAbility } from './battleAbilityResolver.js';

export const DEFAULT_BATTLE_LEVEL = 50;

/**
 * Canonical Lv. 50 battle stat formulas (0 EV, neutral nature, 0 IV baseline)
 * shared identically across client preview, local engine, HUD, and server RPCs.
 */
export function computeBattleHp(baseHp, level = DEFAULT_BATTLE_LEVEL) {
  const safeHp = Math.max(1, Number(baseHp) || 1);
  const safeLevel = Math.max(1, Number(level) || DEFAULT_BATTLE_LEVEL);
  return Math.floor((2 * safeHp * safeLevel) / 100) + safeLevel + 10;
}

export function computeBattleStat(baseStat, level = DEFAULT_BATTLE_LEVEL) {
  const safeStat = Math.max(1, Number(baseStat) || 1);
  const safeLevel = Math.max(1, Number(level) || DEFAULT_BATTLE_LEVEL);
  return Math.floor((2 * safeStat * safeLevel) / 100) + 5;
}

/**
 * Canonical species/form baseline registry used strictly as a hydration fallback
 * when a slot, cache entry, or offline preview is missing stats, types, or ability metadata.
 * Ensures alternate forms (e.g. Hoopa Unbound vs. Hoopa Confined, Red-Striped Basculin)
 * never drop typing, BST, or base stats to zero or mismatched defaults.
 */
export const CANONICAL_FORM_BASELINES = Object.freeze({
  'hoopa-unbound': {
    id: 10086,
    displayName: 'Hoopa Unbound',
    types: ['psychic', 'dark'],
    stats: { hp: 80, atk: 160, def: 60, spa: 170, spd: 130, spe: 80 },
    bst: 680,
    ability: 'magician',
  },
  'hoopa': {
    id: 720,
    displayName: 'Hoopa',
    types: ['psychic', 'ghost'],
    stats: { hp: 80, atk: 110, def: 60, spa: 150, spd: 130, spe: 70 },
    bst: 600,
    ability: 'magician',
  },
  'basculin-red-striped': {
    id: 550,
    displayName: 'Red-Striped Basculin',
    types: ['water'],
    stats: { hp: 70, atk: 92, def: 65, spa: 80, spd: 55, spe: 98 },
    bst: 460,
    ability: 'reckless',
  },
  'basculin': {
    id: 550,
    displayName: 'Red-Striped Basculin',
    types: ['water'],
    stats: { hp: 70, atk: 92, def: 65, spa: 80, spd: 55, spe: 98 },
    bst: 460,
    ability: 'reckless',
  },
  'basculin-blue-striped': {
    id: 10016,
    displayName: 'Blue-Striped Basculin',
    types: ['water'],
    stats: { hp: 70, atk: 92, def: 65, spa: 80, spd: 55, spe: 98 },
    bst: 460,
    ability: 'rock-head',
  },
  'basculin-white-striped': {
    id: 10247,
    displayName: 'White-Striped Basculin',
    types: ['water'],
    stats: { hp: 70, atk: 92, def: 65, spa: 80, spd: 55, spe: 98 },
    bst: 460,
    ability: 'rattled',
  },
  'archeops': {
    id: 567,
    displayName: 'Archeops',
    types: ['rock', 'flying'],
    stats: { hp: 75, atk: 140, def: 65, spa: 112, spd: 65, spe: 110 },
    bst: 567,
    ability: 'defeatist',
  },
});

const CANONICAL_BY_ID = new Map(
  Object.values(CANONICAL_FORM_BASELINES).map((entry) => [entry.id, entry])
);

function normalizeSlugKey(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function findCanonicalFormBaseline(entity = {}) {
  const pokemon = entity?.pokemon || entity || {};
  const nameCandidates = [
    pokemon.slug,
    pokemon.name,
    pokemon.display_name,
    pokemon.displayName,
    pokemon.pokemon_name,
  ];
  for (const candidate of nameCandidates) {
    const key = normalizeSlugKey(candidate);
    if (!key) continue;
    if (CANONICAL_FORM_BASELINES[key]) {
      return CANONICAL_FORM_BASELINES[key];
    }
    if (key.includes('hoopa') && key.includes('unbound')) {
      return CANONICAL_FORM_BASELINES['hoopa-unbound'];
    }
    if (key.includes('basculin') && key.includes('red')) {
      return CANONICAL_FORM_BASELINES['basculin-red-striped'];
    }
    if (key.includes('basculin') && key.includes('blue')) {
      return CANONICAL_FORM_BASELINES['basculin-blue-striped'];
    }
    if (key.includes('basculin') && key.includes('white')) {
      return CANONICAL_FORM_BASELINES['basculin-white-striped'];
    }
  }

  const numericId = Number(pokemon.pokemonId ?? pokemon.pokemon_id ?? pokemon.id ?? 0);
  if (numericId > 0 && CANONICAL_BY_ID.has(numericId)) {
    return CANONICAL_BY_ID.get(numericId);
  }
  return null;
}

function readPositiveNumber(...candidates) {
  for (const val of candidates) {
    const num = Number(val);
    if (Number.isFinite(num) && num > 0) return num;
  }
  return 0;
}

/**
 * Single Source of Truth for Pokémon battle stats, BST, types, level, and resolved ability.
 * Used identically by battleEngine, battleDamageCalculator, HUD cards, and 3D Combat Stage.
 */
export function resolveBattleStats(entity = {}, options = {}) {
  const pokemon = entity?.pokemon || entity || {};
  const baseline = findCanonicalFormBaseline(pokemon);
  const rawStats =
    pokemon.pokemon_stats ||
    pokemon.base_stats ||
    pokemon.baseStats ||
    pokemon.stats ||
    {};

  const level = Math.max(
    1,
    Number(options.level ?? pokemon.level ?? entity?.level ?? DEFAULT_BATTLE_LEVEL) ||
      DEFAULT_BATTLE_LEVEL
  );

  const hp = readPositiveNumber(
    rawStats.hp,
    pokemon.base_hp,
    pokemon.hp,
    baseline?.stats?.hp
  );
  const atk = readPositiveNumber(
    rawStats.attack,
    rawStats.atk,
    pokemon.attack,
    pokemon.atk,
    baseline?.stats?.atk
  );
  const def = readPositiveNumber(
    rawStats.defense,
    rawStats.def,
    pokemon.defense,
    pokemon.def,
    baseline?.stats?.def
  );
  const spa = readPositiveNumber(
    rawStats.special_attack,
    rawStats.spa,
    pokemon.special_attack,
    pokemon.spa,
    baseline?.stats?.spa
  );
  const spd = readPositiveNumber(
    rawStats.special_defense,
    rawStats.spd,
    pokemon.special_defense,
    pokemon.spd,
    baseline?.stats?.spd
  );
  const spe = readPositiveNumber(
    rawStats.speed,
    rawStats.spe,
    pokemon.speed,
    pokemon.spe,
    baseline?.stats?.spe
  );

  // Guard against corrupted/missing stat objects while preserving strict validation
  const resolvedBase = {
    hp: hp > 0 ? hp : 0,
    atk: atk > 0 ? atk : 50,
    def: def > 0 ? def : 50,
    spa: spa > 0 ? spa : 50,
    spd: spd > 0 ? spd : 50,
    spe: spe > 0 ? spe : 50,
  };
  const bst =
    resolvedBase.hp +
    resolvedBase.atk +
    resolvedBase.def +
    resolvedBase.spa +
    resolvedBase.spd +
    resolvedBase.spe;

  const rawTypes = Array.isArray(pokemon.types) && pokemon.types.length > 0
    ? pokemon.types
    : [pokemon.primary_type, pokemon.secondary_type].filter(Boolean);

  const normalizedTypes = Array.from(
    new Set(
      rawTypes
        .map((t) => String(typeof t === 'string' ? t : t?.name || t?.type_name || '').toLowerCase().trim())
        .filter(Boolean)
    )
  );

  const types =
    normalizedTypes.length > 0
      ? normalizedTypes
      : baseline?.types?.slice() || ['normal'];

  // Resolve battle-level stats (preserving already-computed battle_atk/etc. when present)
  const existingBattleStats = pokemon.baseBattleStats || {};
  const battleHp = readPositiveNumber(
    pokemon.maxHp,
    pokemon.max_hp,
    existingBattleStats.hp,
    resolvedBase.hp > 0 ? computeBattleHp(resolvedBase.hp, level) : 0
  );
  const battleStats = {
    hp: battleHp,
    atk: readPositiveNumber(
      existingBattleStats.atk,
      pokemon.battle_atk,
      computeBattleStat(resolvedBase.atk, level)
    ),
    def: readPositiveNumber(
      existingBattleStats.def,
      pokemon.battle_def,
      computeBattleStat(resolvedBase.def, level)
    ),
    spa: readPositiveNumber(
      existingBattleStats.spa,
      pokemon.battle_spa,
      computeBattleStat(resolvedBase.spa, level)
    ),
    spd: readPositiveNumber(
      existingBattleStats.spd,
      pokemon.battle_spd,
      computeBattleStat(resolvedBase.spd, level)
    ),
    spe: readPositiveNumber(
      existingBattleStats.spe,
      pokemon.battle_spe,
      computeBattleStat(resolvedBase.spe, level)
    ),
  };

  // Resolve ability via unified resolver (with canonical fallback if missing)
  let ability;
  if (pokemon.ability && typeof pokemon.ability === 'object' && pokemon.ability.name) {
    ability = {
      ...pokemon.ability,
      implemented:
        pokemon.ability.implemented !== undefined
          ? Boolean(pokemon.ability.implemented)
          : Boolean(pokemon.ability.supported),
      supported:
        pokemon.ability.supported !== undefined
          ? Boolean(pokemon.ability.supported)
          : Boolean(pokemon.ability.implemented),
    };
  } else {
    const abilityInput =
      Array.isArray(pokemon.pokemon_abilities) && pokemon.pokemon_abilities.length > 0
        ? pokemon
        : pokemon.ability_name || pokemon.ability || baseline?.ability
          ? {
              ...pokemon,
              pokemon_abilities: [
                {
                  ability_name:
                    (typeof pokemon.ability === 'string' && pokemon.ability) ||
                    pokemon.ability_name ||
                    baseline?.ability,
                  display_name: pokemon.ability_display_name || undefined,
                  is_hidden: false,
                },
              ],
            }
          : pokemon;
    ability = resolvePokemonAbility(abilityInput);
  }

  return {
    hp: resolvedBase.hp,
    atk: resolvedBase.atk,
    def: resolvedBase.def,
    spa: resolvedBase.spa,
    spd: resolvedBase.spd,
    spe: resolvedBase.spe,
    bst,
    level,
    types,
    ability,
    battleStats,
    maxHp: battleHp,
    currentHp:
      pokemon.currentHp != null
        ? Math.max(0, Math.min(battleHp, Number(pokemon.currentHp)))
        : pokemon.current_hp != null
          ? Math.max(0, Math.min(battleHp, Number(pokemon.current_hp)))
          : battleHp,
    canonicalMatched: Boolean(baseline),
  };
}
