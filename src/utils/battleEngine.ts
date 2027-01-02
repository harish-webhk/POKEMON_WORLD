/**
 * Unified Level 50 Battle Stat Calculator, Official Gen 9 Damage Engine,
 * and Balanced 4-Slot Moveset Selector for all 1,025 Pokémon (+ Forms).
 *
 * Shared across PokéDraft Arena Battle, PokéAuction Battle, and Arena 3D.
 */

export const DEFAULT_BATTLE_LEVEL = 50;
export const COMPETITIVE_IV = 31;
export const COMPETITIVE_EV = 84;
export const COMPETITIVE_EV_TERM = Math.floor(COMPETITIVE_EV / 4); // 21
export const ARENA_HP_BULK_MULTIPLIER = 1.35;
export const MIN_SAFE_STAT = 10;
export const CRIT_CHANCE_STANDARD = 0.0625; // 6.25%
export const CRIT_CHANCE_HIGH = 0.125; // 12.5%
export const MAX_UNPENALIZED_MOVE_POWER = 120;

export interface BaseStatBlock {
  hp?: number;
  attack?: number;
  atk?: number;
  defense?: number;
  def?: number;
  special_attack?: number;
  spAtk?: number;
  spa?: number;
  special_defense?: number;
  spDef?: number;
  spd?: number;
  speed?: number;
  spe?: number;
}

export interface ComputedBattleStats {
  level: number;
  maxHp: number;
  hp: number;
  attack: number;
  defense: number;
  spAtk: number;
  spDef: number;
  speed: number;
  // Short aliases for legacy callers
  atk: number;
  def: number;
  spa: number;
  spd: number;
  spe: number;
}

/**
 * Full 18-type Gen 9 effectiveness chart.
 * Missing matchups default to 1.0 (neutral).
 */
export const GEN9_TYPE_CHART: Readonly<Record<string, Readonly<Record<string, number>>>> = Object.freeze({
  normal: { rock: 0.5, ghost: 0, steel: 0.5 },
  fire: { fire: 0.5, water: 0.5, grass: 2, ice: 2, bug: 2, rock: 0.5, dragon: 0.5, steel: 2 },
  water: { fire: 2, water: 0.5, grass: 0.5, ground: 2, rock: 2, dragon: 0.5 },
  electric: { water: 2, electric: 0.5, grass: 0.5, ground: 0, flying: 2, dragon: 0.5 },
  grass: { fire: 0.5, water: 2, grass: 0.5, poison: 0.5, ground: 2, flying: 0.5, bug: 0.5, rock: 2, dragon: 0.5, steel: 0.5 },
  ice: { fire: 0.5, water: 0.5, grass: 2, ice: 0.5, ground: 2, flying: 2, dragon: 2, steel: 0.5 },
  fighting: { normal: 2, ice: 2, poison: 0.5, flying: 0.5, psychic: 0.5, bug: 0.5, rock: 2, ghost: 0, dark: 2, steel: 2, fairy: 0.5 },
  poison: { grass: 2, poison: 0.5, ground: 0.5, rock: 0.5, ghost: 0.5, steel: 0, fairy: 2 },
  ground: { fire: 2, electric: 2, grass: 0.5, poison: 2, flying: 0, bug: 0.5, rock: 2, steel: 2 },
  flying: { electric: 0.5, grass: 2, fighting: 2, bug: 2, rock: 0.5, steel: 0.5 },
  psychic: { fighting: 2, poison: 2, psychic: 0.5, dark: 0, steel: 0.5 },
  bug: { fire: 0.5, grass: 2, fighting: 0.5, poison: 0.5, flying: 0.5, psychic: 2, ghost: 0.5, dark: 2, steel: 0.5, fairy: 0.5 },
  rock: { fire: 2, ice: 2, fighting: 0.5, ground: 0.5, flying: 2, bug: 2, steel: 0.5 },
  ghost: { normal: 0, psychic: 2, ghost: 2, dark: 0.5 },
  dragon: { dragon: 2, steel: 0.5, fairy: 0 },
  dark: { fighting: 0.5, psychic: 2, ghost: 2, dark: 0.5, fairy: 0.5 },
  steel: { fire: 0.5, water: 0.5, electric: 0.5, ice: 2, rock: 2, steel: 0.5, fairy: 2 },
  fairy: { fire: 0.5, fighting: 2, poison: 0.5, dragon: 2, dark: 2, steel: 0.5 },
});

/**
 * Compute Max HP at Level 50 (IV = 31, EV = 84 -> +21, Neutral Nature, 1.35x Arena Bulk).
 * Safe floor >= 10 prevents divide-by-zero or NaN for any of the 1,025 Pokémon.
 */
export function calculateMaxHp(
  baseHp: number,
  level: number = DEFAULT_BATTLE_LEVEL,
  bulkMultiplier: number = ARENA_HP_BULK_MULTIPLIER
): number {
  const safeBase = Math.max(1, Number(baseHp) || 1);
  const safeLevel = Math.max(1, Number(level) || DEFAULT_BATTLE_LEVEL);
  const safeBulk = Number.isFinite(bulkMultiplier) && bulkMultiplier > 0 ? bulkMultiplier : ARENA_HP_BULK_MULTIPLIER;
  const standardHp =
    Math.floor(((2 * safeBase + COMPETITIVE_IV + COMPETITIVE_EV_TERM) * safeLevel) / 100) +
    safeLevel +
    10;
  return Math.max(MIN_SAFE_STAT, Math.floor(standardHp * safeBulk));
}

/**
 * Compute non-HP battle stat (Atk, Def, SpA, SpD, Spe) at Level 50
 * (IV = 31, EV = 84 -> +21, Neutral Nature = 1.0, safe floor >= 10).
 */
export function calculateBattleStat(
  baseStat: number,
  level: number = DEFAULT_BATTLE_LEVEL
): number {
  const safeBase = Math.max(1, Number(baseStat) || 1);
  const safeLevel = Math.max(1, Number(level) || DEFAULT_BATTLE_LEVEL);
  const stat =
    Math.floor(((2 * safeBase + COMPETITIVE_IV + COMPETITIVE_EV_TERM) * safeLevel) / 100) + 5;
  return Math.max(MIN_SAFE_STAT, stat);
}

/**
 * Compute the complete Level 50 competitive stat block from raw base stats.
 */
export function calculateAllBattleStats(
  base: BaseStatBlock = {},
  level: number = DEFAULT_BATTLE_LEVEL,
  bulkMultiplier: number = ARENA_HP_BULK_MULTIPLIER
): ComputedBattleStats {
  const maxHp = calculateMaxHp(base.hp ?? 70, level, bulkMultiplier);
  const attack = calculateBattleStat(base.attack ?? base.atk ?? 70, level);
  const defense = calculateBattleStat(base.defense ?? base.def ?? 70, level);
  const spAtk = calculateBattleStat(base.special_attack ?? base.spAtk ?? base.spa ?? 70, level);
  const spDef = calculateBattleStat(base.special_defense ?? base.spDef ?? base.spd ?? 70, level);
  const speed = calculateBattleStat(base.speed ?? base.spe ?? 70, level);

  return {
    level,
    maxHp,
    hp: maxHp,
    attack,
    defense,
    spAtk,
    spDef,
    speed,
    atk: attack,
    def: defense,
    spa: spAtk,
    spd: spDef,
    spe: speed,
  };
}

/**
 * Lookup dual-type effectiveness (0, 0.25, 0.5, 1, 2, 4).
 */
export function getGen9TypeEffectiveness(attackType: string, defenderTypes: string[] = []): number {
  const atk = String(attackType || '').toLowerCase();
  if (!atk || atk === 'typeless') return 1;
  const row = GEN9_TYPE_CHART[atk];
  if (!row) return 1;

  let mult = 1;
  const uniqueDefs = Array.from(
    new Set((defenderTypes || []).filter(Boolean).map((t) => String(t).toLowerCase()))
  );
  for (const def of uniqueDefs) {
    if (Object.prototype.hasOwnProperty.call(row, def)) {
      mult *= row[def];
    }
  }
  return mult;
}

/**
 * Apply the official Gen 9 sequential Math.floor modifier chain on top of baseDamage.
 * Order: STAB -> Type Effectiveness -> Critical Hit -> Weather / Ability / Burn / Screen -> Random Roll.
 */
export function applyGen9DamageModifiers({
  level = DEFAULT_BATTLE_LEVEL,
  movePower,
  offensiveStat,
  defensiveStat,
  stab = 1,
  typeEffectiveness = 1,
  critMult = 1,
  weatherMult = 1,
  abilityMult = 1,
  burnMult = 1,
  screenMult = 1,
  randomRoll = 1,
}: {
  level?: number;
  movePower: number;
  offensiveStat: number;
  defensiveStat: number;
  stab?: number;
  typeEffectiveness?: number;
  critMult?: number;
  weatherMult?: number;
  abilityMult?: number;
  burnMult?: number;
  screenMult?: number;
  randomRoll?: number;
}): { baseDamage: number; finalDamage: number } {
  if (typeEffectiveness <= 0 || movePower <= 0) {
    return { baseDamage: 0, finalDamage: 0 };
  }

  const safeLevel = Math.max(1, Number(level) || DEFAULT_BATTLE_LEVEL);
  const levelFactor = Math.floor((2 * safeLevel) / 5) + 2; // 22 at Lv 50
  const statRatio = Math.max(1, offensiveStat) / Math.max(1, defensiveStat);
  const baseDamage = Math.floor((levelFactor * movePower * statRatio) / 50) + 2;

  let dmg = baseDamage;
  if (stab !== 1) dmg = Math.floor(dmg * stab);
  if (typeEffectiveness !== 1) dmg = Math.floor(dmg * typeEffectiveness);
  if (critMult !== 1) dmg = Math.floor(dmg * critMult);
  if (weatherMult !== 1) dmg = Math.floor(dmg * weatherMult);
  if (abilityMult !== 1) dmg = Math.floor(dmg * abilityMult);
  if (burnMult !== 1) dmg = Math.floor(dmg * burnMult);
  if (screenMult !== 1) dmg = Math.floor(dmg * screenMult);
  if (randomRoll !== 1) dmg = Math.floor(dmg * randomRoll);

  return {
    baseDamage,
    finalDamage: Math.max(1, dmg),
  };
}

/**
 * Discrete Gen 9 random damage roll: 0.85 to 1.00 in 16 steps (85..100 / 100).
 */
export function rollGen9DamageFactor(rng: () => number = Math.random): number {
  const step = Math.min(15, Math.max(0, Math.floor(rng() * 16)));
  return (85 + step) / 100;
}

const RECHARGE_OR_SELF_KO_SLUGS = new Set([
  'hyper-beam',
  'giga-impact',
  'blast-burn',
  'hydro-cannon',
  'frenzy-plant',
  'rock-wrecker',
  'roar-of-time',
  'prismatic-laser',
  'eternabeam',
  'meteor-assault',
  'explosion',
  'self-destruct',
  'misty-explosion',
  'final-gambit',
  'memento',
  'healing-wish',
  'lunar-dance',
  'steel-beam',
  'mind-blown',
  'chloroblast',
]);

const SELF_DROP_HEAVY_SLUGS = new Set([
  'fleur-cannon',
  'draco-meteor',
  'leaf-storm',
  'overheat',
  'psycho-boost',
  'make-it-rain',
  'v-create',
  'close-combat',
  'superpower',
  'headlong-rush',
  'armor-cannon',
  'dragon-ascent',
  'hammer-arm',
  'clanging-scales',
]);

export interface ParsedMoveLike {
  id?: number | string;
  name: string;
  display_name?: string;
  type_name: string;
  damage_class: string;
  power: number | null;
  accuracy: number | null;
  pp?: number;
  max_pp?: number;
  priority?: number;
  short_effect?: string | null;
  recoilFraction?: number;
  statBoostSelf?: Record<string, number> | null;
  healFraction?: number;
  statusInflict?: string | null;
  supportedStatusMove?: boolean;
  isOHKO?: boolean;
  [key: string]: any;
}

function hasEnforcedHeavyDownside(m: ParsedMoveLike): boolean {
  const slug = String(m.name || '').toLowerCase();
  const eff = String(m.short_effect || '').toLowerCase();
  if ((m.recoilFraction ?? 0) > 0) return true;
  if (m.accuracy != null && m.accuracy <= 85) return true;
  if (SELF_DROP_HEAVY_SLUGS.has(slug)) return true;
  if (eff.includes('recoil') || eff.includes('lowers the user')) return true;
  return false;
}

/**
 * Balanced 4-Slot Moveset Selector for all 1,025 Pokémon:
 *  - Matches Physical / Special / Mixed offensive profile
 *  - Stops 4x 120–150 power nuke kits (caps default power <= 120 unless downside-gated, max 1 heavy move)
 *  - Slot 1: Reliable Primary STAB (65–90 BP, 95–100% accuracy)
 *  - Slot 2: Signature / Heavy STAB (90–115 BP, up to 120 BP cap)
 *  - Slot 3: Type Coverage Move (70–95 BP, non-STAB)
 *  - Slot 4: Tactical / Priority / Secondary STAB (40–85 BP or supported status/boost/recovery)
 */
export function selectBalancedMoveset<T extends ParsedMoveLike>(
  pokemon: {
    primary_type?: string | null;
    secondary_type?: string | null;
    types?: string[];
    pokemon_stats?: BaseStatBlock;
    baseStats?: BaseStatBlock;
  },
  parsedMoves: T[]
): T[] {
  if (!Array.isArray(parsedMoves) || parsedMoves.length === 0) return [];

  const pokeTypes = (
    Array.isArray(pokemon?.types) && pokemon.types.length > 0
      ? pokemon.types
      : [pokemon?.primary_type, pokemon?.secondary_type]
  )
    .filter(Boolean)
    .map((t) => String(t).toLowerCase());

  const stats = pokemon?.pokemon_stats || pokemon?.baseStats || {};
  const baseAtk = Number(stats.attack ?? stats.atk ?? 80);
  const baseSpA = Number(stats.special_attack ?? stats.spAtk ?? stats.spa ?? 80);
  const isMixed = Math.abs(baseAtk - baseSpA) <= 15;
  const prefersPhysical = baseAtk >= baseSpA;

  const classFitScore = (m: T): number => {
    if (isMixed) return 1.1;
    if (m.damage_class === 'physical' && prefersPhysical) return 1.35;
    if (m.damage_class === 'special' && !prefersPhysical) return 1.35;
    return 0.65;
  };

  // Filter out 2-turn charge, self-KO, OHKO cheese, and uncapped >120 nukes without downsides
  const eligibleDamaging = parsedMoves.filter((m) => {
    if (m.damage_class !== 'physical' && m.damage_class !== 'special') return false;
    const pwr = Number(m.power || 0);
    if (pwr <= 0 || m.isOHKO) return false;
    const slug = String(m.name || '').toLowerCase();
    const eff = String(m.short_effect || '').toLowerCase();
    if (RECHARGE_OR_SELF_KO_SLUGS.has(slug)) return false;
    if (
      eff.includes('requires a turn to charge') ||
      eff.includes('user faints') ||
      eff.includes('must recharge') ||
      eff.includes('cannot move next turn')
    ) {
      return false;
    }
    if (pwr > MAX_UNPENALIZED_MOVE_POWER && !hasEnforcedHeavyDownside(m)) {
      return false;
    }
    return true;
  });

  // Fallback pool if a very unusual Pokémon only had restricted damaging moves
  const fallbackDamaging =
    eligibleDamaging.length > 0
      ? eligibleDamaging
      : parsedMoves.filter(
          (m) =>
            (m.damage_class === 'physical' || m.damage_class === 'special') &&
            Number(m.power || 0) > 0 &&
            !m.isOHKO
        );

  const chosen: T[] = [];
  const usedNames = new Set<string>();
  const usedTypes = new Set<string>();

  const pickBest = (pool: T[], scorer: (m: T) => number): T | null => {
    const candidates = pool.filter((m) => !usedNames.has(m.name));
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => scorer(b) - scorer(a));
    return candidates[0];
  };

  const addMove = (m: T | null) => {
    if (!m || usedNames.has(m.name)) return;
    chosen.push(m);
    usedNames.add(m.name);
    if (m.damage_class !== 'status') {
      usedTypes.add(String(m.type_name || '').toLowerCase());
    }
  };

  const stabPool = fallbackDamaging.filter((m) => pokeTypes.includes(String(m.type_name || '').toLowerCase()));
  const primaryType = pokeTypes[0] || '';
  const secondaryType = pokeTypes[1] || '';
  const coveragePool = fallbackDamaging.filter((m) => !pokeTypes.includes(String(m.type_name || '').toLowerCase()));

  // SLOT 1: Reliable Primary STAB (65–90 BP, 95–100% accuracy)
  const slot1Band = stabPool.filter((m) => {
    const pwr = Number(m.power || 0);
    const acc = m.accuracy == null ? 100 : Number(m.accuracy);
    return pwr >= 65 && pwr <= 90 && acc >= 95;
  });
  const slot1Pick =
    pickBest(slot1Band.length > 0 ? slot1Band : stabPool, (m) => {
      const pwr = Number(m.power || 0);
      const acc = m.accuracy == null ? 100 : Number(m.accuracy);
      const isPrimary = String(m.type_name || '').toLowerCase() === primaryType ? 15 : 0;
      const inBandBonus = pwr >= 65 && pwr <= 90 ? 40 : -Math.abs(pwr - 80) * 0.5;
      const accBonus = acc >= 95 ? 25 : (acc - 95) * 1.5;
      return pwr * classFitScore(m) + isPrimary + inBandBonus + accBonus;
    }) ||
    pickBest(fallbackDamaging, (m) => Number(m.power || 0) * classFitScore(m));
  addMove(slot1Pick);

  // SLOT 2: Signature / Heavy STAB (90–115 BP, capped at <= 120 without downside)
  const slot2Band = stabPool.filter((m) => {
    const pwr = Number(m.power || 0);
    return pwr >= 90 && pwr <= 120;
  });
  const slot2Pick =
    pickBest(slot2Band.length > 0 ? slot2Band : stabPool, (m) => {
      const pwr = Math.min(120, Number(m.power || 0));
      const acc = m.accuracy == null ? 1.0 : Math.max(0.6, Number(m.accuracy) / 100);
      const newTypeBonus = !usedTypes.has(String(m.type_name || '').toLowerCase()) ? 24 : 0;
      const sweetSpotBonus = pwr >= 90 && pwr <= 115 ? 30 : 0;
      const recoilPenalty = (m.recoilFraction ?? 0) > 0 ? -8 : 0;
      return pwr * classFitScore(m) * acc + newTypeBonus + sweetSpotBonus + recoilPenalty;
    }) ||
    pickBest(coveragePool, (m) => {
      const pwr = Math.min(115, Number(m.power || 0));
      return pwr * classFitScore(m);
    });
  addMove(slot2Pick);

  // SLOT 3: Type Coverage Move (70–95 BP, non-STAB)
  const slot3Band = coveragePool.filter((m) => {
    const pwr = Number(m.power || 0);
    const acc = m.accuracy == null ? 100 : Number(m.accuracy);
    return pwr >= 70 && pwr <= 95 && acc >= 85;
  });
  const slot3Pick = pickBest(slot3Band.length > 0 ? slot3Band : coveragePool, (m) => {
    const pwr = Math.min(100, Number(m.power || 0));
    const acc = m.accuracy == null ? 1.0 : Math.max(0.65, Number(m.accuracy) / 100);
    const sweetSpotBonus = pwr >= 70 && pwr <= 95 ? 30 : 0;
    return pwr * classFitScore(m) * acc + sweetSpotBonus;
  });
  addMove(slot3Pick);

  // SLOT 4: Tactical / Priority / Secondary STAB (40–85 BP or supported status move)
  const priorityCandidates = fallbackDamaging.filter(
    (m) => Number(m.priority || 0) > 0 && Number(m.power || 0) >= 40 && Number(m.power || 0) <= 85
  );
  const secondaryStabCandidates = secondaryType
    ? stabPool.filter(
        (m) =>
          String(m.type_name || '').toLowerCase() === secondaryType &&
          Number(m.power || 0) >= 40 &&
          Number(m.power || 0) <= 95
      )
    : [];
  const statusCandidates = parsedMoves.filter(
    (m) => m.damage_class === 'status' && m.supportedStatusMove && !usedNames.has(m.name)
  );

  let slot4Pick: T | null = null;
  if (secondaryStabCandidates.length > 0 && !usedTypes.has(secondaryType)) {
    slot4Pick = pickBest(secondaryStabCandidates, (m) => Number(m.power || 0) * classFitScore(m));
  }
  if (!slot4Pick && priorityCandidates.length > 0) {
    slot4Pick = pickBest(priorityCandidates, (m) => {
      const stabBonus = pokeTypes.includes(String(m.type_name || '').toLowerCase()) ? 25 : 0;
      return Number(m.power || 0) * classFitScore(m) + stabBonus + Number(m.priority || 0) * 20;
    });
  }
  if (!slot4Pick && statusCandidates.length > 0) {
    statusCandidates.sort((a, b) => {
      const rank = (x: T) =>
        x.statBoostSelf ? 40 : (x.healFraction ?? 0) > 0 ? 35 : x.statusInflict ? 30 : 10;
      return rank(b) - rank(a);
    });
    slot4Pick = statusCandidates[0];
  }
  if (!slot4Pick) {
    const midBand = fallbackDamaging.filter((m) => {
      const pwr = Number(m.power || 0);
      return pwr >= 40 && pwr <= 85;
    });
    slot4Pick = pickBest(midBand.length > 0 ? midBand : fallbackDamaging, (m) => {
      const newTypeBonus = !usedTypes.has(String(m.type_name || '').toLowerCase()) ? 20 : 0;
      return Number(m.power || 0) * classFitScore(m) + newTypeBonus;
    });
  }
  addMove(slot4Pick);

  // Fill any remaining slots up to 4 (strictly avoiding >120 power bloat)
  while (chosen.length < 4) {
    const next = pickBest(fallbackDamaging, (m) => {
      const pwr = Math.min(100, Number(m.power || 0));
      const newTypeBonus = !usedTypes.has(String(m.type_name || '').toLowerCase()) ? 18 : 0;
      return pwr * classFitScore(m) + newTypeBonus;
    });
    if (!next) break;
    addMove(next);
  }

  return chosen.slice(0, 4);
}
