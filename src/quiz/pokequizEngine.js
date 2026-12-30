import { createSeededRng } from '../battle/battleEngine.js';

const LOCAL_QUIZ_BEST_KEY = 'pda_pokequiz_best_v1';
export const RECENT_QUIZ_IDS_KEY = 'poke_quiz_recent_ids';
const MAX_RECENT_QUIZ_IDS = 240;

export const QUIZ_REGIONS = [
  { id: 'kanto', label: 'Kanto', gen: 1, min: 1, max: 151 },
  { id: 'johto', label: 'Johto', gen: 2, min: 152, max: 251 },
  { id: 'hoenn', label: 'Hoenn', gen: 3, min: 252, max: 386 },
  { id: 'sinnoh', label: 'Sinnoh', gen: 4, min: 387, max: 493 },
  { id: 'unova', label: 'Unova', gen: 5, min: 494, max: 649 },
  { id: 'kalos', label: 'Kalos', gen: 6, min: 650, max: 721 },
  { id: 'alola', label: 'Alola', gen: 7, min: 722, max: 809 },
  { id: 'galar', label: 'Galar', gen: 8, min: 810, max: 905 },
  { id: 'paldea', label: 'Paldea', gen: 9, min: 906, max: 1050 },
];

export const QUIZ_GENERATIONS = [
  { id: 1, roman: 'Gen I', label: 'Gen I (Kanto)' },
  { id: 2, roman: 'Gen II', label: 'Gen II (Johto)' },
  { id: 3, roman: 'Gen III', label: 'Gen III (Hoenn)' },
  { id: 4, roman: 'Gen IV', label: 'Gen IV (Sinnoh)' },
  { id: 5, roman: 'Gen V', label: 'Gen V (Unova)' },
  { id: 6, roman: 'Gen VI', label: 'Gen VI (Kalos)' },
  { id: 7, roman: 'Gen VII', label: 'Gen VII (Alola)' },
  { id: 8, roman: 'Gen VIII', label: 'Gen VIII (Galar)' },
  { id: 9, roman: 'Gen IX', label: 'Gen IX (Paldea)' },
];

export const DEFAULT_QUIZ_FILTER = {
  preset: 'all', // 'all' | 'region' | 'generation' | 'legendary' | 'mythical' | 'powerful'
  regionId: 'kanto',
  generationId: 1,
};

// Curated fallback species across Gens 1–9 (used only when Supabase is offline/unconfigured)
export const POKEQUIZ_SPECIES_IDS = [
  1, 3, 4, 6, 7, 9, 12, 18, 25, 26, 38, 39, 52, 54, 59, 65, 68, 79, 94, 95,
  104, 113, 121, 123, 129, 130, 131, 132, 133, 134, 135, 136, 143, 144, 145, 146, 149, 150, 151,
  152, 155, 158, 175, 181, 196, 197, 202, 212, 214, 229, 243, 244, 245, 248, 249, 250, 251,
  252, 255, 257, 258, 260, 282, 302, 306, 330, 350, 359, 373, 376, 380, 381, 382, 383, 384, 385, 386,
  387, 390, 392, 393, 395, 405, 445, 448, 461, 468, 475, 483, 484, 487, 491, 493,
  495, 498, 501, 530, 571, 609, 612, 635, 637, 643, 644,
  650, 653, 656, 658, 681, 700, 716, 717, 722, 725, 728, 745, 778, 810, 813, 816, 823, 887,
  906, 909, 912, 937, 959, 979, 998,
];

export const FALLBACK_QUIZ_SPECIES = [
  { id: 25, display_name: 'Pikachu', primary_type: 'electric', secondary_type: null, generation_id: 1, base_stat_total: 320, genus: 'Mouse Pokémon', is_legendary: false, is_mythical: false },
  { id: 6, display_name: 'Charizard', primary_type: 'fire', secondary_type: 'flying', generation_id: 1, base_stat_total: 534, genus: 'Flame Pokémon', is_legendary: false, is_mythical: false },
  { id: 9, display_name: 'Blastoise', primary_type: 'water', secondary_type: null, generation_id: 1, base_stat_total: 530, genus: 'Shellfish Pokémon', is_legendary: false, is_mythical: false },
  { id: 3, display_name: 'Venusaur', primary_type: 'grass', secondary_type: 'poison', generation_id: 1, base_stat_total: 525, genus: 'Seed Pokémon', is_legendary: false, is_mythical: false },
  { id: 94, display_name: 'Gengar', primary_type: 'ghost', secondary_type: 'poison', generation_id: 1, base_stat_total: 500, genus: 'Shadow Pokémon', is_legendary: false, is_mythical: false },
  { id: 130, display_name: 'Gyarados', primary_type: 'water', secondary_type: 'flying', generation_id: 1, base_stat_total: 540, genus: 'Atrocious Pokémon', is_legendary: false, is_mythical: false },
  { id: 143, display_name: 'Snorlax', primary_type: 'normal', secondary_type: null, generation_id: 1, base_stat_total: 540, genus: 'Sleeping Pokémon', is_legendary: false, is_mythical: false },
  { id: 149, display_name: 'Dragonite', primary_type: 'dragon', secondary_type: 'flying', generation_id: 1, base_stat_total: 600, genus: 'Dragon Pokémon', is_legendary: false, is_mythical: false },
  { id: 150, display_name: 'Mewtwo', primary_type: 'psychic', secondary_type: null, generation_id: 1, base_stat_total: 680, genus: 'Genetic Pokémon', is_legendary: true, is_mythical: false },
  { id: 151, display_name: 'Mew', primary_type: 'psychic', secondary_type: null, generation_id: 1, base_stat_total: 600, genus: 'New Species Pokémon', is_legendary: false, is_mythical: true },
  { id: 197, display_name: 'Umbreon', primary_type: 'dark', secondary_type: null, generation_id: 2, base_stat_total: 525, genus: 'Moonlight Pokémon', is_legendary: false, is_mythical: false },
  { id: 212, display_name: 'Scizor', primary_type: 'bug', secondary_type: 'steel', generation_id: 2, base_stat_total: 500, genus: 'Pincer Pokémon', is_legendary: false, is_mythical: false },
  { id: 245, display_name: 'Suicune', primary_type: 'water', secondary_type: null, generation_id: 2, base_stat_total: 580, genus: 'Aurora Pokémon', is_legendary: true, is_mythical: false },
  { id: 248, display_name: 'Tyranitar', primary_type: 'rock', secondary_type: 'dark', generation_id: 2, base_stat_total: 600, genus: 'Armor Pokémon', is_legendary: false, is_mythical: false },
  { id: 249, display_name: 'Lugia', primary_type: 'psychic', secondary_type: 'flying', generation_id: 2, base_stat_total: 680, genus: 'Diving Pokémon', is_legendary: true, is_mythical: false },
  { id: 251, display_name: 'Celebi', primary_type: 'psychic', secondary_type: 'grass', generation_id: 2, base_stat_total: 600, genus: 'Time Travel Pokémon', is_legendary: false, is_mythical: true },
  { id: 257, display_name: 'Blaziken', primary_type: 'fire', secondary_type: 'fighting', generation_id: 3, base_stat_total: 530, genus: 'Blaze Pokémon', is_legendary: false, is_mythical: false },
  { id: 282, display_name: 'Gardevoir', primary_type: 'psychic', secondary_type: 'fairy', generation_id: 3, base_stat_total: 518, genus: 'Embrace Pokémon', is_legendary: false, is_mythical: false },
  { id: 376, display_name: 'Metagross', primary_type: 'steel', secondary_type: 'psychic', generation_id: 3, base_stat_total: 600, genus: 'Iron Leg Pokémon', is_legendary: false, is_mythical: false },
  { id: 384, display_name: 'Rayquaza', primary_type: 'dragon', secondary_type: 'flying', generation_id: 3, base_stat_total: 680, genus: 'Sky High Pokémon', is_legendary: true, is_mythical: false },
  { id: 385, display_name: 'Jirachi', primary_type: 'steel', secondary_type: 'psychic', generation_id: 3, base_stat_total: 600, genus: 'Wish Pokémon', is_legendary: false, is_mythical: true },
  { id: 445, display_name: 'Garchomp', primary_type: 'dragon', secondary_type: 'ground', generation_id: 4, base_stat_total: 600, genus: 'Mach Pokémon', is_legendary: false, is_mythical: false },
  { id: 448, display_name: 'Lucario', primary_type: 'fighting', secondary_type: 'steel', generation_id: 4, base_stat_total: 525, genus: 'Aura Pokémon', is_legendary: false, is_mythical: false },
  { id: 491, display_name: 'Darkrai', primary_type: 'dark', secondary_type: null, generation_id: 4, base_stat_total: 600, genus: 'Pitch-Black Pokémon', is_legendary: false, is_mythical: true },
  { id: 493, display_name: 'Arceus', primary_type: 'normal', secondary_type: null, generation_id: 4, base_stat_total: 720, genus: 'Alpha Pokémon', is_legendary: false, is_mythical: true },
  { id: 635, display_name: 'Hydreigon', primary_type: 'dark', secondary_type: 'dragon', generation_id: 5, base_stat_total: 600, genus: 'Brutal Pokémon', is_legendary: false, is_mythical: false },
  { id: 643, display_name: 'Reshiram', primary_type: 'dragon', secondary_type: 'fire', generation_id: 5, base_stat_total: 680, genus: 'Vast White Pokémon', is_legendary: true, is_mythical: false },
  { id: 658, display_name: 'Greninja', primary_type: 'water', secondary_type: 'dark', generation_id: 6, base_stat_total: 530, genus: 'Ninja Pokémon', is_legendary: false, is_mythical: false },
  { id: 717, display_name: 'Yveltal', primary_type: 'dark', secondary_type: 'flying', generation_id: 6, base_stat_total: 680, genus: 'Destruction Pokémon', is_legendary: true, is_mythical: false },
  { id: 778, display_name: 'Mimikyu', primary_type: 'ghost', secondary_type: 'fairy', generation_id: 7, base_stat_total: 476, genus: 'Disguise Pokémon', is_legendary: false, is_mythical: false },
  { id: 887, display_name: 'Dragapult', primary_type: 'dragon', secondary_type: 'ghost', generation_id: 8, base_stat_total: 600, genus: 'Stealth Pokémon', is_legendary: false, is_mythical: false },
  { id: 937, display_name: 'Ceruledge', primary_type: 'fire', secondary_type: 'ghost', generation_id: 9, base_stat_total: 525, genus: 'Fire Blades Pokémon', is_legendary: false, is_mythical: false },
];

export function createPokequizSeed(prefix = 'quiz') {
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${rand}`;
}

export function inferGenerationFromId(id) {
  const num = Number(id || 1);
  for (const reg of QUIZ_REGIONS) {
    if (num >= reg.min && num <= reg.max) return reg.gen;
  }
  return num > 905 ? 9 : 1;
}

const SPECIAL_DISPLAY_NAMES = {
  'mr-mime': 'Mr. Mime',
  'mr-rime': 'Mr. Rime',
  'mime-jr': 'Mime Jr.',
  'ho-oh': 'Ho-Oh',
  'porygon-z': 'Porygon-Z',
  'type-null': 'Type: Null',
  'nidoran-f': 'Nidoran♀',
  'nidoran-m': 'Nidoran♂',
  farfetchd: "Farfetch'd",
  sirfetchd: "Sirfetch'd",
  flabebe: 'Flabébé',
  'jangmo-o': 'Jangmo-o',
  'hakamo-o': 'Hakamo-o',
  'kommo-o': 'Kommo-o',
  'wo-chien': 'Wo-Chien',
  'chien-pao': 'Chien-Pao',
  'ting-lu': 'Ting-Lu',
  'chi-yu': 'Chi-Yu',
  'tapu-koko': 'Tapu Koko',
  'tapu-lele': 'Tapu Lele',
  'tapu-bulu': 'Tapu Bulu',
  'tapu-fini': 'Tapu Fini',
  'great-tusk': 'Great Tusk',
  'scream-tail': 'Scream Tail',
  'brute-bonnet': 'Brute Bonnet',
  'flutter-mane': 'Flutter Mane',
  'slither-wing': 'Slither Wing',
  'sandy-shocks': 'Sandy Shocks',
  'iron-treads': 'Iron Treads',
  'iron-bundle': 'Iron Bundle',
  'iron-hands': 'Iron Hands',
  'iron-jugulis': 'Iron Jugulis',
  'iron-moth': 'Iron Moth',
  'iron-thorns': 'Iron Thorns',
  'roaring-moon': 'Roaring Moon',
  'iron-valiant': 'Iron Valiant',
  'walking-wake': 'Walking Wake',
  'iron-leaves': 'Iron Leaves',
  'gouging-fire': 'Gouging Fire',
  'raging-bolt': 'Raging Bolt',
  'iron-boulder': 'Iron Boulder',
  'iron-crown': 'Iron Crown',
};

export function isPlaceholderPokemonName(name) {
  const clean = String(name || '').trim();
  if (!clean) return true;
  return /^pok[eé]mon\s*#?\d+$/i.test(clean) || /^#\d+$/.test(clean) || /^\d+$/.test(clean);
}

export function formatPokemonDisplayName(rawName) {
  const clean = String(rawName || '').trim();
  if (!clean || isPlaceholderPokemonName(clean)) return '';

  const slug = clean.toLowerCase().replace(/\s+/g, '-');
  if (SPECIAL_DISPLAY_NAMES[slug]) return SPECIAL_DISPLAY_NAMES[slug];

  if (/[A-Z]/.test(clean) && !clean.includes('-')) return clean;

  return slug
    .split('-')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function normalizeQuizPokemon(raw) {
  const id = Number(raw?.species_id || raw?.id || 25);
  const species = raw?.pokemon_species || {};
  const stats = raw?.pokemon_stats || {};
  const candidateNames = [
    raw?.displayName,
    raw?.display_name,
    raw?.species_display_name,
    species?.display_name,
    raw?.name,
    raw?.species_name,
    species?.name,
  ];
  let displayName = '';
  for (const cand of candidateNames) {
    const formatted = formatPokemonDisplayName(cand);
    if (formatted) {
      displayName = formatted;
      break;
    }
  }
  const primaryType = String(raw?.primary_type || 'normal').toLowerCase();
  const secondaryType = raw?.secondary_type ? String(raw.secondary_type).toLowerCase() : null;
  const generationId = Number(
    species.generation_id || raw?.generation_id || inferGenerationFromId(id)
  );
  const bst = Number(raw?.base_stat_total || stats.base_stat_total || 450);
  const genus = species.genus || raw?.genus || 'Pokémon';
  const isLegendary = Boolean(species.is_legendary ?? raw?.is_legendary ?? raw?.isLegendary);
  const isMythical = Boolean(species.is_mythical ?? raw?.is_mythical ?? raw?.isMythical);
  const artworkUrl =
    raw?.official_artwork_url ||
    raw?.artworkUrl ||
    `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png`;

  return {
    id,
    displayName,
    primaryType,
    secondaryType,
    generationId,
    bst,
    genus,
    isLegendary,
    isMythical,
    artworkUrl,
  };
}

export function filterQuizSpeciesPool(rawPool = [], filter = DEFAULT_QUIZ_FILTER) {
  const normalized = (Array.isArray(rawPool) ? rawPool : [])
    .map(normalizeQuizPokemon)
    .filter((p) => Boolean(p.displayName) && !isPlaceholderPokemonName(p.displayName));
  const unique = Array.from(new Map(normalized.map((p) => [p.id, p])).values());
  const f = filter || DEFAULT_QUIZ_FILTER;

  if (!f || f.preset === 'all') return unique;

  if (f.preset === 'region') {
    const reg = QUIZ_REGIONS.find((r) => r.id === f.regionId);
    if (!reg) return unique;
    return unique.filter(
      (p) => (p.id >= reg.min && p.id <= reg.max) || p.generationId === reg.gen
    );
  }

  if (f.preset === 'generation') {
    const gen = Number(f.generationId || 1);
    return unique.filter((p) => p.generationId === gen);
  }

  if (f.preset === 'legendary') {
    return unique.filter((p) => p.isLegendary);
  }

  if (f.preset === 'mythical') {
    return unique.filter((p) => p.isMythical);
  }

  if (f.preset === 'powerful') {
    return unique.filter((p) => p.bst >= 600);
  }

  return unique;
}

export function loadRecentQuizIds() {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(RECENT_QUIZ_IDS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.map((n) => Number(n)).filter((n) => Number.isFinite(n) && n > 0)
      : [];
  } catch {
    return [];
  }
}

export function saveRecentQuizIds(newIds = [], existingIds = null) {
  const base = Array.isArray(existingIds) ? existingIds : loadRecentQuizIds();
  const merged = [...newIds.map(Number).filter((n) => Number.isFinite(n) && n > 0), ...base];
  const deduped = Array.from(new Set(merged)).slice(0, MAX_RECENT_QUIZ_IDS);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(RECENT_QUIZ_IDS_KEY, JSON.stringify(deduped));
    } catch {
      // Ignore storage quota errors
    }
  }
  return deduped;
}

export function clearRecentQuizIds() {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.removeItem(RECENT_QUIZ_IDS_KEY);
    } catch {
      // Ignore
    }
  }
}

export function fisherYatesShuffle(items, rng = Math.random) {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function pickSeededQuizPoolIds(seed, count = 48) {
  const rng = createSeededRng(`${seed}:pool`);
  return fisherYatesShuffle(POKEQUIZ_SPECIES_IDS, rng).slice(
    0,
    Math.min(count, POKEQUIZ_SPECIES_IDS.length)
  );
}

/**
 * Deterministically builds a silhouette quiz deck with 4 options + 3 progressive hints
 * and zoom focal point per round.
 *
 * - Supports full-pool filtering (All, Region, Generation, Legendary, Mythical, Powerful BST 600+).
 * - Applies Fisher-Yates shuffle.
 * - Excludes recently played IDs (`poke_quiz_recent_ids`) in solo modes until < 10 unseen remain.
 * - For Live Speed Party (`ignoreRecent: true`), uses pure seeded determinism so every room player
 *   gets the exact same filtered, shuffled sequence.
 */
export function buildSeededQuizDeck(
  seed,
  roundCount = 10,
  rawPool = [],
  options = {}
) {
  const rng = createSeededRng(`${seed}:deck`);
  const source =
    Array.isArray(rawPool) && rawPool.length >= 4 ? rawPool : FALLBACK_QUIZ_SPECIES;
  const normalizedValid = source
    .map(normalizeQuizPokemon)
    .filter((p) => Boolean(p.displayName) && !isPlaceholderPokemonName(p.displayName));
  const safeSource =
    normalizedValid.length >= 4 ? normalizedValid : FALLBACK_QUIZ_SPECIES.map(normalizeQuizPokemon);
  const allUnique = Array.from(
    new Map(safeSource.map((p) => [p.id, p])).values()
  );

  const filteredPool = options?.filter
    ? filterQuizSpeciesPool(allUnique, options.filter)
    : allUnique;
  const effectivePool = filteredPool.length >= 4 ? filteredPool : allUnique;

  // Anti-repeat queue for solo sessions (skipped for Live Speed Party so all players match)
  let candidateTargets = effectivePool;
  if (!options?.ignoreRecent) {
    const recentSet = new Set(
      Array.isArray(options?.recentIds) ? options.recentIds : loadRecentQuizIds()
    );
    const unseen = effectivePool.filter((p) => !recentSet.has(p.id));
    if (unseen.length >= 10) {
      candidateTargets = unseen;
    } else if (unseen.length > 0 && effectivePool.length < 10) {
      candidateTargets = effectivePool;
    } else {
      // Fewer than 10 unseen remain in this pool — reset queue smoothly and prioritize unseen first
      const seenPool = effectivePool.filter((p) => recentSet.has(p.id));
      candidateTargets = [...fisherYatesShuffle(unseen, rng), ...fisherYatesShuffle(seenPool, rng)];
    }
  }

  const shuffledTargets = fisherYatesShuffle(candidateTargets, rng);
  const total = Math.min(Math.max(1, Number(roundCount) || 10), shuffledTargets.length);
  const rounds = [];

  for (let r = 0; r < total; r += 1) {
    const target = shuffledTargets[r];
    const distractorSource =
      effectivePool.length >= 4
        ? effectivePool.filter((p) => p.id !== target.id)
        : allUnique.filter((p) => p.id !== target.id);
    const distractors = fisherYatesShuffle(distractorSource, rng);
    const choices = fisherYatesShuffle([target, ...distractors.slice(0, 3)], rng);

    const typeHint = target.secondaryType
      ? `Types: ${target.primaryType.toUpperCase()} / ${target.secondaryType.toUpperCase()}`
      : `Type: ${target.primaryType.toUpperCase()}`;
    const genHint = `Generation ${target.generationId} · ${target.genus}`;
    const statHint = `Base Stat Total: ${target.bst} · Starts with "${target.displayName.charAt(0).toUpperCase()}"`;

    rounds.push({
      roundNumber: r + 1,
      target,
      options: choices.map((c) => ({ id: c.id, displayName: c.displayName })),
      hints: [typeHint, genHint, statHint],
      zoomOrigin: {
        x: Math.round(38 + rng() * 24),
        y: Math.round(35 + rng() * 26),
      },
    });
  }

  return rounds;
}

export function calculateQuizRoundPoints({
  elapsedMs = 4000,
  hintsUsed = 0,
  streakBefore = 0,
  maxRoundMs = 15000,
} = {}) {
  const clampedElapsed = Math.max(0, Math.min(maxRoundMs, Number(elapsedMs) || 0));
  const speedRatio = 1 - clampedElapsed / Math.max(1000, maxRoundMs);
  const basePoints = 500;
  const speedBonus = Math.round(speedRatio * 500);
  const hintPenalty = Math.max(0, Number(hintsUsed) || 0) * 150;
  const streakBonus = Math.min(Math.max(0, Number(streakBefore) || 0), 5) * 60;
  return Math.max(100, basePoints + speedBonus - hintPenalty + streakBonus);
}

export function loadLocalQuizBest() {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { bestScore: 0, bestStreak: 0, totalCorrect: 0 };
  }
  try {
    const raw = window.localStorage.getItem(LOCAL_QUIZ_BEST_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return {
      bestScore: Number(parsed?.bestScore || 0),
      bestStreak: Number(parsed?.bestStreak || 0),
      totalCorrect: Number(parsed?.totalCorrect || 0),
    };
  } catch {
    return { bestScore: 0, bestStreak: 0, totalCorrect: 0 };
  }
}

export function saveLocalQuizBest({ score = 0, bestStreak = 0, correctCount = 0 } = {}) {
  const prev = loadLocalQuizBest();
  const next = {
    bestScore: Math.max(prev.bestScore, Number(score) || 0),
    bestStreak: Math.max(prev.bestStreak, Number(bestStreak) || 0),
    totalCorrect: prev.totalCorrect + Math.max(0, Number(correctCount) || 0),
  };
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(LOCAL_QUIZ_BEST_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  }
  return next;
}
