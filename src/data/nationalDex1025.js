/**
 * Full National Pokédex (#0001–#1025) Generation Ranges, Iconic Sets & Weighted Sampling Helpers.
 * Shared across PokéPacks (`/pokepacks`), PokéExchange (`/exchange`), and PokéCatch (`/catch`).
 */

export const NATIONAL_DEX_MAX = 1025;

export const GENERATION_RANGES = Object.freeze([
  { id: 'gen-1', genNumber: 1, name: 'Generation 1 — Kanto', shortName: 'Gen 1 · Kanto', region: 'Kanto', minDex: 1, maxDex: 151, totalSpecies: 151 },
  { id: 'gen-2', genNumber: 2, name: 'Generation 2 — Johto', shortName: 'Gen 2 · Johto', region: 'Johto', minDex: 152, maxDex: 251, totalSpecies: 100 },
  { id: 'gen-3', genNumber: 3, name: 'Generation 3 — Hoenn', shortName: 'Gen 3 · Hoenn', region: 'Hoenn', minDex: 252, maxDex: 386, totalSpecies: 135 },
  { id: 'gen-4', genNumber: 4, name: 'Generation 4 — Sinnoh', shortName: 'Gen 4 · Sinnoh', region: 'Sinnoh', minDex: 387, maxDex: 493, totalSpecies: 107 },
  { id: 'gen-5', genNumber: 5, name: 'Generation 5 — Unova', shortName: 'Gen 5 · Unova', region: 'Unova', minDex: 494, maxDex: 649, totalSpecies: 156 },
  { id: 'gen-6', genNumber: 6, name: 'Generation 6 — Kalos', shortName: 'Gen 6 · Kalos', region: 'Kalos', minDex: 650, maxDex: 721, totalSpecies: 72 },
  { id: 'gen-7', genNumber: 7, name: 'Generation 7 — Alola', shortName: 'Gen 7 · Alola', region: 'Alola', minDex: 722, maxDex: 809, totalSpecies: 88 },
  { id: 'gen-8', genNumber: 8, name: 'Generation 8 — Galar & Hisui', shortName: 'Gen 8 · Galar & Hisui', region: 'Galar & Hisui', minDex: 810, maxDex: 905, totalSpecies: 96 },
  { id: 'gen-9', genNumber: 9, name: 'Generation 9 — Paldea', shortName: 'Gen 9 · Paldea', region: 'Paldea', minDex: 906, maxDex: 1025, totalSpecies: 120 },
]);

export const GENERATION_BY_ID = new Map(GENERATION_RANGES.map((g) => [g.id, g]));

export const LEGENDARY_DEX_IDS = new Set([
  144, 145, 146, 150, 243, 244, 245, 249, 250, 377, 378, 379, 380, 381, 382, 383, 384,
  480, 481, 482, 483, 484, 485, 486, 487, 488, 638, 639, 640, 641, 642, 643, 644, 645, 646,
  716, 717, 718, 772, 773, 785, 786, 787, 788, 789, 790, 791, 792, 800, 888, 889, 890, 891,
  892, 894, 895, 896, 897, 898, 905, 1001, 1002, 1003, 1004, 1007, 1008, 1014, 1015, 1016,
  1017, 1024,
]);

export const MYTHICAL_DEX_IDS = new Set([
  151, 251, 385, 386, 489, 490, 491, 492, 493, 494, 647, 648, 649, 719, 720, 721, 801, 802,
  807, 808, 809, 893, 1025,
]);

export const STARTER_LINE_DEX_IDS = new Set([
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

export const PSEUDO_LEGENDARY_DEX_IDS = new Set([
  149, 248, 373, 376, 445, 635, 706, 784, 887, 998,
]);

export function getGenerationForDexId(dexId) {
  const id = Number(dexId || 0);
  for (const g of GENERATION_RANGES) {
    if (id >= g.minDex && id <= g.maxDex) return g;
  }
  return GENERATION_RANGES[0];
}

export function isDexIdInGeneration(dexId, genId) {
  const g = typeof genId === 'string' ? GENERATION_BY_ID.get(genId) : genId;
  if (!g) return false;
  const id = Number(dexId || 0);
  return id >= g.minDex && id <= g.maxDex;
}

/**
 * Weighted random pick from an array of `{ item, weight }` entries.
 */
export function pickWeightedItem(weightedItems = [], rng = Math.random) {
  if (!weightedItems.length) return null;
  let total = 0;
  for (const entry of weightedItems) {
    total += Math.max(0, Number(entry.weight || 0));
  }
  if (total <= 0) {
    const idx = Math.min(weightedItems.length - 1, Math.floor(rng() * weightedItems.length));
    return weightedItems[Math.max(0, idx)].item;
  }
  let r = rng() * total;
  for (const entry of weightedItems) {
    r -= Math.max(0, Number(entry.weight || 0));
    if (r <= 0) return entry.item;
  }
  return weightedItems[weightedItems.length - 1].item;
}

/**
 * Compute discovery weight for a species in a random pool:
 * - Down-weights the last `cooldownWindow` pulled species by `cooldownFactor` (e.g. 0.15x)
 * - Boosts undiscovered species (not yet in user's Pokédex) by `undiscoveredBoost` (e.g. 1.6x)
 * Natural duplicates remain possible, while stale repeats are strongly suppressed.
 */
export function computeDiscoveryWeight(
  speciesId,
  {
    recentIds = [],
    cooldownWindow = 30,
    cooldownFactor = 0.15,
    discoveredIds = null,
    undiscoveredBoost = 1.6,
  } = {}
) {
  const pid = Number(speciesId || 0);
  let weight = 1.0;
  if (recentIds && recentIds.length > 0) {
    const windowSlice = recentIds.slice(0, cooldownWindow);
    if (windowSlice.some((id) => Number(id) === pid)) {
      weight *= cooldownFactor;
    }
  }
  if (discoveredIds && discoveredIds.size > 0 && !discoveredIds.has(pid)) {
    weight *= undiscoveredBoost;
  }
  return Math.max(0.01, weight);
}
