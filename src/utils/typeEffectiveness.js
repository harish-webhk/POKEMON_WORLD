import { ALL_TYPES } from '../data/pokemonMeta.js';

export const SPECIAL_TYPES = ['stellar', 'unknown', 'shadow'];

/**
 * Build a nested Map<attackingType, Map<defendingType, multiplier>>
 * from Supabase `type_effectiveness` rows (sourced directly from PokéAPI /type).
 */
export function buildTypeMatrix(typeEffectivenessRows = []) {
  const matrix = new Map();
  const attackingSet = new Set();

  for (const row of typeEffectivenessRows) {
    const atk = String(row.attacking_type || '').toLowerCase();
    const def = String(row.defending_type || '').toLowerCase();
    const mult = Number(row.multiplier);
    if (!atk || !def || Number.isNaN(mult)) continue;

    attackingSet.add(atk);
    if (!matrix.has(atk)) {
      matrix.set(atk, new Map());
    }
    matrix.get(atk).set(def, mult);
  }

  return {
    matrix,
    attackingTypes:
      attackingSet.size > 0
        ? ALL_TYPES.filter((t) => attackingSet.has(t)).concat(
            Array.from(attackingSet).filter((t) => !ALL_TYPES.includes(t))
          )
        : ALL_TYPES,
  };
}

/**
 * Reusable Type Effectiveness Engine.
 * Supports single-type, dual-type, and alternate/special types using PokéAPI type damage relations.
 * Immunities (0x) naturally override any 2x/0.5x multiplier via multiplication.
 *
 * @param {string|string[]} defendingTypes - e.g. ['fire', 'flying'] or 'fire'
 * @param {Array|Object} typeEffectivenessSource - DB rows array or pre-built { matrix, attackingTypes }
 */
export function calculateTypeEffectiveness(defendingTypes, typeEffectivenessSource) {
  const normalizedDef = (Array.isArray(defendingTypes) ? defendingTypes : [defendingTypes])
    .filter(Boolean)
    .map((t) => String(t).toLowerCase());

  // Deduplicate if the same type is passed twice
  const uniqueDefTypes = Array.from(new Set(normalizedDef));

  const { matrix, attackingTypes } = Array.isArray(typeEffectivenessSource)
    ? buildTypeMatrix(typeEffectivenessSource)
    : typeEffectivenessSource || { matrix: new Map(), attackingTypes: ALL_TYPES };

  const multipliers = {};
  const doubleWeaknesses = [];
  const weaknesses = [];
  const allWeaknesses = [];
  const resistances = [];
  const doubleResistances = [];
  const allResistances = [];
  const immunities = [];
  const neutral = [];

  for (const atkType of attackingTypes) {
    const atkRow = matrix.get(atkType);
    let combined = 1;

    for (const defType of uniqueDefTypes) {
      // Alternate/special types (stellar, unknown, shadow) default to 1x when not in standard matrix
      const m = atkRow?.has(defType) ? atkRow.get(defType) : 1;
      combined *= m;
    }

    multipliers[atkType] = combined;

    if (combined === 0) {
      immunities.push(atkType);
    } else if (combined >= 4) {
      doubleWeaknesses.push(atkType);
      allWeaknesses.push({ type: atkType, multiplier: combined });
    } else if (combined > 1) {
      weaknesses.push(atkType);
      allWeaknesses.push({ type: atkType, multiplier: combined });
    } else if (combined <= 0.25) {
      doubleResistances.push(atkType);
      allResistances.push({ type: atkType, multiplier: combined });
    } else if (combined < 1) {
      resistances.push(atkType);
      allResistances.push({ type: atkType, multiplier: combined });
    } else {
      neutral.push(atkType);
    }
  }

  allWeaknesses.sort((a, b) => b.multiplier - a.multiplier || a.type.localeCompare(b.type));
  allResistances.sort((a, b) => a.multiplier - b.multiplier || a.type.localeCompare(b.type));

  return {
    defendingTypes: uniqueDefTypes,
    multipliers,
    doubleWeaknesses,
    weaknesses,
    allWeaknesses,
    resistances,
    doubleResistances,
    allResistances,
    immunities,
    neutral,
  };
}

/**
 * Compute offensive super-effective reach across the 18 standard types
 * for a Pokémon's attacking STAB or coverage types.
 */
export function calculateOffensiveCoverage(attackingTypesList, typeEffectivenessSource) {
  const { matrix } = Array.isArray(typeEffectivenessSource)
    ? buildTypeMatrix(typeEffectivenessSource)
    : typeEffectivenessSource || { matrix: new Map() };

  const uniqueAtk = Array.from(
    new Set(
      (attackingTypesList || [])
        .filter(Boolean)
        .map((t) => String(t).toLowerCase())
    )
  );

  const superEffectiveAgainst = [];
  const bestMultiplierByTarget = {};

  for (const defType of ALL_TYPES) {
    let best = 0;
    for (const atkType of uniqueAtk) {
      const m = matrix.get(atkType)?.has(defType)
        ? matrix.get(atkType).get(defType)
        : 1;
      if (m > best) best = m;
    }
    bestMultiplierByTarget[defType] = uniqueAtk.length > 0 ? best : 1;
    if (best >= 2) {
      superEffectiveAgainst.push(defType);
    }
  }

  return {
    attackingTypes: uniqueAtk,
    superEffectiveAgainst,
    bestMultiplierByTarget,
  };
}
