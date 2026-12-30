/**
 * Pokémon Scale — Custom Challenge Presets, Built-in Templates, Local Progress & Shareable Config
 */

import { DEFAULT_SCALE_CONFIG, mergeScaleConfig } from './scaleEngine.js';

export const SCALE_PRESETS_KEY = 'pokescale_presets_v1';
export const SCALE_SOLO_STATS_KEY = 'pokescale_solo_stats_v1';
export const SCALE_ACTIVE_MATCH_KEY = 'pokescale_active_local_match_v1';
export const SCALE_SORT_MODE_KEY = 'pokescale_sort_mode_v1';

export const BUILTIN_SCALE_CHALLENGES = [
  {
    id: 'balanced-medium',
    name: 'Balanced Medium Challenge',
    badge: 'Recommended',
    description: 'Iconic Pokémon across Gens 1–9 with 5 guesses and 3 classic progressive clues.',
    config: mergeScaleConfig({
      rounds: 5,
      maxAttempts: 5,
      difficulty: 'normal',
      pool: { ...DEFAULT_SCALE_CONFIG.pool, presetCategory: 'popular', popularOnly: true },
    }),
  },
  {
    id: 'kanto-classics',
    name: 'Kanto Classics',
    badge: 'Gen I',
    description: 'Discover iconic Gen I Kanto Pokémon with clear weight, height, and typing clues.',
    config: mergeScaleConfig({
      rounds: 5,
      maxAttempts: 5,
      difficulty: 'normal',
      pool: { ...DEFAULT_SCALE_CONFIG.pool, presetCategory: 'all', generations: [1] },
    }),
  },
  {
    id: 'heavyweight-giants',
    name: 'Heavyweight Giants',
    badge: 'Starters & Icons',
    description: 'Iconic evolutions & powerhouse starters with distinct size and typing signatures.',
    config: mergeScaleConfig({
      rounds: 5,
      maxAttempts: 5,
      difficulty: 'normal',
      pool: { ...DEFAULT_SCALE_CONFIG.pool, presetCategory: 'starter', starterOnly: true },
    }),
  },
  {
    id: 'legendary-mythical-hunt',
    name: 'Legendary & Mythical Hunt',
    badge: 'Mythic Tier',
    description: 'Only official Legendary Pokémon qualify as mystery targets. High BST and type clues.',
    config: mergeScaleConfig({
      rounds: 5,
      maxAttempts: 5,
      difficulty: 'hard',
      pool: { ...DEFAULT_SCALE_CONFIG.pool, presetCategory: 'legendary', legendaryOnly: true },
    }),
  },
  {
    id: 'mega-showdown',
    name: 'Mega Evolution Clash',
    badge: 'Mega Forms',
    description: 'Every mystery target is a Mega Evolution variety with distinct typing and stats.',
    config: mergeScaleConfig({
      rounds: 5,
      maxAttempts: 5,
      difficulty: 'hard',
      pool: { ...DEFAULT_SCALE_CONFIG.pool, presetCategory: 'mega', megaOnly: true },
    }),
  },
];

function readJson(key, fallback) {
  if (typeof window === 'undefined' || !window.localStorage) return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage limits
  }
}

export function loadLocalScalePresets() {
  const list = readJson(SCALE_PRESETS_KEY, []);
  return Array.isArray(list) ? list : [];
}

export function saveLocalScalePreset({ id = null, name, description = '', config }) {
  const existing = loadLocalScalePresets();
  const cleanName = String(name || 'Custom Scale Challenge').trim().slice(0, 60);
  const preset = {
    id: id || `preset-${Date.now()}`,
    name: cleanName || 'Custom Scale Challenge',
    description: String(description || '').trim().slice(0, 140),
    config: mergeScaleConfig(config),
    updatedAt: Date.now(),
  };
  const next = [preset, ...existing.filter((p) => p.id !== preset.id)].slice(0, 20);
  writeJson(SCALE_PRESETS_KEY, next);
  return next;
}

export function deleteLocalScalePreset(id) {
  const next = loadLocalScalePresets().filter((p) => p.id !== id);
  writeJson(SCALE_PRESETS_KEY, next);
  return next;
}

export function loadSoloScaleProgress() {
  return readJson(SCALE_SOLO_STATS_KEY, {
    matchesPlayed: 0,
    roundsWon: 0,
    totalRounds: 0,
    bestHeatEver: 0,
    highestScore: 0,
    recentMatches: [],
  });
}

export function recordSoloScaleProgress({ score = 0, correctCount = 0, totalRounds = 5, bestHeatOverall = 0 }) {
  const prev = loadSoloScaleProgress();
  const next = {
    matchesPlayed: (prev.matchesPlayed || 0) + 1,
    roundsWon: (prev.roundsWon || 0) + correctCount,
    totalRounds: (prev.totalRounds || 0) + totalRounds,
    bestHeatEver: Math.max(prev.bestHeatEver || 0, bestHeatOverall),
    highestScore: Math.max(prev.highestScore || 0, score),
    recentMatches: [
      {
        id: `solo-${Date.now()}`,
        score,
        correctCount,
        totalRounds,
        bestHeatOverall,
        playedAt: new Date().toISOString(),
      },
      ...(prev.recentMatches || []),
    ].slice(0, 12),
  };
  writeJson(SCALE_SOLO_STATS_KEY, next);
  return next;
}

export function encodeScaleChallengeConfig(config) {
  try {
    const clean = JSON.stringify(mergeScaleConfig(config));
    return typeof btoa === 'function' ? btoa(unescape(encodeURIComponent(clean))) : clean;
  } catch {
    return '';
  }
}

export function decodeScaleChallengeConfig(encoded) {
  if (!encoded) return null;
  try {
    const raw = typeof atob === 'function' ? decodeURIComponent(escape(atob(encoded))) : encoded;
    return mergeScaleConfig(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function loadScaleSortMode() {
  const mode = readJson(SCALE_SORT_MODE_KEY, 'latest');
  return mode === 'heat' || mode === 'oldest' || mode === 'latest' ? mode : 'latest';
}

export function saveScaleSortMode(mode) {
  const safe = mode === 'heat' || mode === 'oldest' ? mode : 'latest';
  writeJson(SCALE_SORT_MODE_KEY, safe);
  return safe;
}

export function saveActiveLocalScaleMatch(state) {
  if (!state || typeof window === 'undefined' || !window.localStorage) return;
  if (state.phase === 'match_complete') {
    clearActiveLocalScaleMatch();
    return;
  }
  const compact = {
    id: state.id,
    mode: state.mode,
    config: state.config,
    players: state.players,
    currentRound: state.currentRound,
    totalRounds: state.totalRounds,
    activePlayerIndex: state.activePlayerIndex,
    phase: state.phase,
    roundSecret: state.roundSecret,
    usedSecretIds: state.usedSecretIds,
    playerStates: state.playerStates,
    roundSummaries: state.roundSummaries,
    guessSequence: state.guessSequence || 0,
    eligibleIds: Array.isArray(state.eligiblePool) ? state.eligiblePool.map((m) => m.id) : [],
  };
  writeJson(SCALE_ACTIVE_MATCH_KEY, compact);
}

export function loadActiveLocalScaleMatch() {
  const saved = readJson(SCALE_ACTIVE_MATCH_KEY, null);
  if (!saved || !saved.id || !Array.isArray(saved.players) || !saved.playerStates) {
    return null;
  }
  if (saved.phase === 'match_complete') return null;
  return saved;
}

export function clearActiveLocalScaleMatch() {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(SCALE_ACTIVE_MATCH_KEY);
  } catch {
    // Ignore storage failures
  }
}
