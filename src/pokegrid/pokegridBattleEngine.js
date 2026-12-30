/**
 * PokéGrid Battle Progression, Lifecycle State Machine & Real CPU AI Engine.
 * Provides deterministic Normal Battle -> Long Battle progression, accurate scoring,
 * anti-repeat session persistence, and a genuine rules-driven CPU opponent.
 */

import {
  GRID_CELL_COUNT,
  GRID_SIZE,
  MAX_GRID_GUESSES,
  computeDeterministicRarityPct,
  computeRarityScore,
  createSeededRng,
  generatePokeGridPuzzle,
  getValidPokemonForCell,
  validateCellGuess,
} from './pokegridEngine.js';

export const BATTLE_LIFECYCLE = {
  MODE_SELECTION: 'mode_selection',
  MATCH_INITIALIZATION: 'match_initialization',
  ROUND_IN_PROGRESS: 'round_in_progress',
  ROUND_COMPLETED: 'round_completed',
  MATCH_COMPLETED: 'match_completed',
  RESULTS: 'results',
  NEXT_ROUND: 'next_round',
  CPU_MATCHMAKING: 'cpu_matchmaking',
  ONLINE_MATCHMAKING: 'online_matchmaking',
  ONLINE_WAITING: 'online_waiting',
  MATCH_CANCELLED: 'match_cancelled',
};

export const POKEGRID_PROGRESSION_ORDER = ['normal_battle', 'long_battle'];

export const POKEGRID_BATTLE_MODES = {
  normal_battle: {
    id: 'normal_battle',
    title: 'Normal Battle',
    shortLabel: 'NORMAL BATTLE',
    badge: 'STANDARD MATCH',
    description:
      'Focused single-matrix battle with 9 tactical intersections and strict 9-guess precision.',
    roundsCount: 1,
    cellsPerRound: GRID_CELL_COUNT,
    totalCells: GRID_CELL_COUNT,
    guessesPerRound: MAX_GRID_GUESSES,
    roundDifficulties: ['tactical'],
    difficultyLabel: 'Tactical',
    winMinSolved: 5,
    baseXp: 90,
    winBonusXp: 55,
    winCoins: 90,
    nextModeId: 'long_battle',
    accent: 'cyan',
  },
  long_battle: {
    id: 'long_battle',
    title: 'Long Battle',
    shortLabel: 'LONG BATTLE',
    badge: 'EXTENDED 3-ROUND SERIES',
    description:
      'Extended three-matrix gauntlet across escalating Casual, Tactical, and Master boards (27 cells total).',
    roundsCount: 3,
    cellsPerRound: GRID_CELL_COUNT,
    totalCells: GRID_CELL_COUNT * 3,
    guessesPerRound: MAX_GRID_GUESSES,
    roundDifficulties: ['casual', 'tactical', 'master'],
    difficultyLabel: 'Escalating (Casual → Master)',
    winMinSolved: 14,
    baseXp: 160,
    winBonusXp: 120,
    winCoins: 220,
    nextModeId: null,
    accent: 'violet',
  },
};

export const CPU_DIFFICULTY_PROFILES = {
  easy: {
    id: 'easy',
    label: 'Easy',
    trainerName: 'PokéBot Rookie',
    accuracy: 0.56,
    rarePreference: 0.15,
    intervalMs: 4200,
    description: 'Relaxed pace • occasional misses & common picks',
  },
  normal: {
    id: 'normal',
    label: 'Normal',
    trainerName: 'PokéBot Ace',
    accuracy: 0.72,
    rarePreference: 0.35,
    intervalMs: 3200,
    description: 'Balanced tactical rival • steady accuracy',
  },
  hard: {
    id: 'hard',
    label: 'Hard',
    trainerName: 'PokéBot Veteran',
    accuracy: 0.85,
    rarePreference: 0.62,
    intervalMs: 2400,
    description: 'Sharp Pokédex memory • hunts rarer picks',
  },
  expert: {
    id: 'expert',
    label: 'Expert',
    trainerName: 'PokéBot Champion',
    accuracy: 0.94,
    rarePreference: 0.84,
    intervalMs: 1850,
    description: 'Master-class solver • high speed & ultra-rare picks',
  },
};

export function getBattleModeConfig(modeId) {
  return POKEGRID_BATTLE_MODES[modeId] || POKEGRID_BATTLE_MODES.normal_battle;
}

/**
 * Deterministic progression resolver:
 * Normal Battle -> Long Battle -> null (progression complete, never loops back to Normal).
 */
export function getNextProgressionMode(completedModeId) {
  const idx = POKEGRID_PROGRESSION_ORDER.indexOf(completedModeId);
  if (idx === -1 || idx + 1 >= POKEGRID_PROGRESSION_ORDER.length) {
    return null;
  }
  return POKEGRID_PROGRESSION_ORDER[idx + 1];
}

/**
 * Compute score for a single solved cell using the unified PokéGrid scoring rule:
 * Base 100 pts per correct match + up to 50 rarity bonus pts for obscure picks.
 */
export function computeCellBattlePoints(rarityPct) {
  const pct = Math.max(0.5, Math.min(100, Number(rarityPct || 25)));
  const rarityBonus = Math.max(5, Math.round(50 - pct * 0.8));
  return 100 + rarityBonus;
}

export function summarizeSingleRound({
  roundIndex = 0,
  difficulty = 'tactical',
  cells = [],
  guessesUsed = 0,
  puzzleSeed = '',
}) {
  const solvedCells = cells.filter((c) => Boolean(c?.pokemon));
  const correctAnswers = solvedCells.length;
  const totalAttempts = Math.max(correctAnswers, Number(guessesUsed || 0));
  const incorrectAnswers = Math.max(0, totalAttempts - correctAnswers);
  const rarityScore = computeRarityScore(cells);
  const score = solvedCells.reduce(
    (sum, c) => sum + computeCellBattlePoints(c.rarityPct),
    0
  );
  const accuracyPct =
    totalAttempts > 0 ? Math.round((correctAnswers / totalAttempts) * 100) : 0;

  return {
    roundIndex,
    difficulty,
    puzzleSeed,
    correctAnswers,
    incorrectAnswers,
    totalAttempts,
    accuracyPct,
    rarityScore,
    score,
    immaculate: correctAnswers === GRID_CELL_COUNT && incorrectAnswers === 0,
  };
}

/**
 * Builds the authoritative post-match summary across 1 or 3 rounds for Solo, CPU, or Online matches.
 */
export function buildBattleMatchSummary({
  matchId,
  modeId = 'normal_battle',
  opponentType = 'solo', // 'solo' | 'cpu' | 'online'
  cpuDifficulty = null,
  rounds = [],
  opponentSummary = null,
  surrendered = false,
}) {
  const config = getBattleModeConfig(modeId);
  const correctAnswers = rounds.reduce((s, r) => s + Number(r.correctAnswers || 0), 0);
  const incorrectAnswers = rounds.reduce((s, r) => s + Number(r.incorrectAnswers || 0), 0);
  const totalAttempts = rounds.reduce((s, r) => s + Number(r.totalAttempts || 0), 0);
  const finalScore = rounds.reduce((s, r) => s + Number(r.score || 0), 0);
  const accuracyPct =
    totalAttempts > 0 ? Math.round((correctAnswers / totalAttempts) * 100) : 0;
  const avgRarityScore =
    rounds.length > 0
      ? Math.round(rounds.reduce((s, r) => s + Number(r.rarityScore || 900), 0) / rounds.length)
      : 900;

  let outcome = 'defeat';
  if (surrendered) {
    outcome = 'defeat';
  } else if (opponentType === 'cpu' || opponentType === 'online') {
    const oppScore = Number(opponentSummary?.finalScore ?? 0);
    const oppCorrect = Number(opponentSummary?.correctAnswers ?? 0);
    if (finalScore > oppScore || (finalScore === oppScore && correctAnswers > oppCorrect)) {
      outcome = 'victory';
    } else if (finalScore === oppScore && correctAnswers === oppCorrect) {
      outcome = 'draw';
    } else {
      outcome = 'defeat';
    }
  } else {
    // Solo Normal Battle / Long Battle progression threshold
    if (correctAnswers >= config.winMinSolved) {
      outcome = 'victory';
    } else if (correctAnswers === config.winMinSolved - 1 && accuracyPct >= 60) {
      outcome = 'draw';
    } else {
      outcome = 'defeat';
    }
  }

  const perfectBonus = correctAnswers === config.totalCells ? 80 : 0;
  const xpEarned = Math.max(
    15,
    Math.round(
      config.baseXp * (correctAnswers / Math.max(1, config.totalCells)) +
        (outcome === 'victory' ? config.winBonusXp : outcome === 'draw' ? 25 : 10) +
        perfectBonus
    )
  );

  const pokecoinsEarned =
    outcome === 'victory'
      ? config.winCoins + (perfectBonus > 0 ? 60 : 0)
      : outcome === 'draw'
        ? Math.round(config.winCoins * 0.45)
        : Math.max(10, correctAnswers * 5);

  const nextProgressionModeId =
    opponentType === 'solo' ? getNextProgressionMode(modeId) : null;

  return {
    matchId: matchId || `pg-match-${Date.now()}`,
    modeId: config.id,
    modeTitle: config.title,
    opponentType,
    cpuDifficulty,
    roundsCompleted: rounds.length,
    totalRounds: config.roundsCount,
    rounds,
    outcome, // 'victory' | 'defeat' | 'draw'
    finalScore,
    correctAnswers,
    incorrectAnswers,
    totalAttempts,
    accuracyPct,
    avgRarityScore,
    xpEarned,
    pokecoinsEarned,
    opponentSummary,
    nextProgressionModeId,
    progressionCompleted: opponentType === 'solo' && nextProgressionModeId === null,
    completedAt: new Date().toISOString(),
  };
}

/**
 * Generates all deterministic puzzles for a match (1 round for Normal Battle, 3 for Long Battle).
 */
export function buildBattleRoundPuzzles({
  modeId = 'normal_battle',
  baseSeed,
  pokemonPool,
}) {
  const config = getBattleModeConfig(modeId);
  const seedRoot = baseSeed || `pokegrid-${config.id}-${Date.now()}`;
  const minMatches = pokemonPool.length >= 200 ? 4 : 2;

  return config.roundDifficulties.map((difficulty, idx) =>
    generatePokeGridPuzzle({
      seed: `${seedRoot}-r${idx + 1}`,
      dateKey: null,
      difficulty,
      pokemonPool,
      minMatchesPerCell: minMatches,
    })
  );
}

/**
 * REAL CPU AI Solver:
 * Generates an actual step-by-step sequence of 9 PokéGrid cell guesses using the real
 * puzzle rules, real Pokédex catalog, validateCellGuess, and computeCellBattlePoints.
 */
export function createCpuRoundState({
  puzzle,
  catalog = [],
  difficulty = 'normal',
  seed = 'cpu',
}) {
  const profile = CPU_DIFFICULTY_PROFILES[difficulty] || CPU_DIFFICULTY_PROFILES.normal;
  const rng = createSeededRng(`${seed}-${puzzle?.seed || 'puz'}-${profile.id}`);
  const cellOrder = Array.from({ length: GRID_CELL_COUNT }, (_, i) => i).sort(
    () => rng() - 0.5
  );

  return {
    profile,
    cellOrder,
    stepIdx: 0,
    cells: Array.from({ length: GRID_CELL_COUNT }, () => null),
    usedPokemonIds: [],
    guessesUsed: 0,
    correctAnswers: 0,
    incorrectAnswers: 0,
    score: 0,
    lastAction: null,
    finished: false,
    rng,
  };
}

/**
 * Executes ONE genuine CPU guess on the next cell using PokéGrid validation rules.
 */
export function advanceCpuRoundStep(cpuState, puzzle, catalog = []) {
  if (!cpuState || cpuState.finished || cpuState.guessesUsed >= MAX_GRID_GUESSES) {
    return { ...cpuState, finished: true };
  }

  const cellIdx = cpuState.cellOrder[cpuState.stepIdx];
  if (cellIdx == null) {
    return { ...cpuState, finished: true };
  }

  const rowIdx = Math.floor(cellIdx / GRID_SIZE);
  const colIdx = cellIdx % GRID_SIZE;
  const rng = cpuState.rng || Math.random;
  const usedSet = new Set(cpuState.usedPokemonIds);
  const validPool = getValidPokemonForCell(puzzle, rowIdx, colIdx, catalog);
  const unusedValid = validPool.filter((p) => !usedSet.has(p.id));

  const willAnswerCorrectly = rng() < cpuState.profile.accuracy && unusedValid.length > 0;
  let pickedPokemon = null;

  if (willAnswerCorrectly) {
    // Score valid pool by rarity so higher CPU difficulties pick rarer Pokémon
    const ranked = unusedValid
      .map((p) => ({
        pokemon: p,
        rarityPct: computeDeterministicRarityPct({ pokemon: p, validPool }),
      }))
      .sort((a, b) => a.rarityPct - b.rarityPct);

    const pickFromRareEnd = rng() < cpuState.profile.rarePreference;
    const sliceLen = Math.max(1, Math.min(ranked.length, Math.ceil(ranked.length * 0.35)));
    const bucket = pickFromRareEnd
      ? ranked.slice(0, sliceLen)
      : ranked.slice(Math.max(0, ranked.length - sliceLen));
    pickedPokemon = bucket[Math.floor(rng() * bucket.length)]?.pokemon || ranked[0].pokemon;
  } else {
    // Genuine wrong guess: pick a real Pokémon from catalog that fails at least one rule
    const invalidCandidates = catalog.filter(
      (p) => !usedSet.has(p.id) && !validPool.some((v) => v.id === p.id)
    );
    pickedPokemon =
      invalidCandidates[Math.floor(rng() * invalidCandidates.length)] ||
      catalog[Math.floor(rng() * catalog.length)] ||
      null;
  }

  const validation = pickedPokemon
    ? validateCellGuess({
        puzzle,
        rowIdx,
        colIdx,
        pokemon: pickedPokemon,
        usedPokemonIds: cpuState.usedPokemonIds,
      })
    : { valid: false, reason: 'Time expired' };

  const nextCells = [...cpuState.cells];
  const nextUsed = [...cpuState.usedPokemonIds];
  const nextGuesses = cpuState.guessesUsed + 1;
  let nextCorrect = cpuState.correctAnswers;
  let nextIncorrect = cpuState.incorrectAnswers;
  let nextScore = cpuState.score;
  let lastAction = null;

  if (validation.valid && validation.pokemon) {
    const rarityPct = computeDeterministicRarityPct({
      pokemon: validation.pokemon,
      validPool,
    });
    const pts = computeCellBattlePoints(rarityPct);
    nextCells[cellIdx] = {
      pokemon: validation.pokemon,
      rarityPct,
      validPoolCount: validPool.length,
    };
    nextUsed.push(validation.pokemon.id);
    nextCorrect += 1;
    nextScore += pts;
    lastAction = {
      correct: true,
      cellIdx,
      pokemonName: validation.pokemon.display_name,
      points: pts,
    };
  } else {
    nextIncorrect += 1;
    lastAction = {
      correct: false,
      cellIdx,
      pokemonName: pickedPokemon?.display_name || 'Miss',
      points: 0,
    };
  }

  const nextStepIdx = cpuState.stepIdx + 1;
  const finished = nextGuesses >= MAX_GRID_GUESSES || nextStepIdx >= GRID_CELL_COUNT;

  return {
    ...cpuState,
    stepIdx: nextStepIdx,
    cells: nextCells,
    usedPokemonIds: nextUsed,
    guessesUsed: nextGuesses,
    correctAnswers: nextCorrect,
    incorrectAnswers: nextIncorrect,
    score: nextScore,
    lastAction,
    finished,
  };
}

/**
 * Finishes any remaining CPU guesses immediately if the player finishes first.
 */
export function resolveRemainingCpuRound(cpuState, puzzle, catalog = []) {
  let current = cpuState;
  let guard = 0;
  while (current && !current.finished && guard < MAX_GRID_GUESSES + 2) {
    current = advanceCpuRoundStep(current, puzzle, catalog);
    guard += 1;
  }
  return current;
}

export function createGridRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 4; i += 1) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `GRID-${suffix}`;
}

// ============================================================================
// DETERMINISTIC PROGRESSION PERSISTENCE (PREVENTS REFRESH REPEAT BUG)
// ============================================================================

const PROGRESSION_STORAGE_KEY = 'pda_pokegrid_battle_progression_v1';

export function getDefaultBattleProgression() {
  return {
    completedModes: [],
    nextModeId: 'normal_battle',
    lastCompletedMatchId: null,
    lastCompletedSummary: null,
    awardedMatchIds: [],
  };
}

export function loadBattleProgressionState(storage = typeof window !== 'undefined' ? window.localStorage : null) {
  if (!storage) return getDefaultBattleProgression();
  try {
    const raw = storage.getItem(PROGRESSION_STORAGE_KEY);
    if (!raw) return getDefaultBattleProgression();
    const parsed = JSON.parse(raw);
    const completedModes = Array.isArray(parsed.completedModes) ? parsed.completedModes : [];
    const nextModeId =
      parsed.nextModeId === null
        ? null
        : POKEGRID_PROGRESSION_ORDER.includes(parsed.nextModeId)
          ? parsed.nextModeId
          : completedModes.includes('long_battle')
            ? null
            : completedModes.includes('normal_battle')
              ? 'long_battle'
              : 'normal_battle';
    return {
      completedModes,
      nextModeId,
      lastCompletedMatchId: parsed.lastCompletedMatchId || null,
      lastCompletedSummary: parsed.lastCompletedSummary || null,
      awardedMatchIds: Array.isArray(parsed.awardedMatchIds) ? parsed.awardedMatchIds.slice(-40) : [],
    };
  } catch {
    return getDefaultBattleProgression();
  }
}

export function saveBattleProgressionAfterMatch(
  summary,
  storage = typeof window !== 'undefined' ? window.localStorage : null
) {
  const prev = loadBattleProgressionState(storage);
  if (!summary?.matchId) return { state: prev, alreadyAwarded: false };

  const alreadyAwarded = prev.awardedMatchIds.includes(summary.matchId);
  const completedModes = new Set(prev.completedModes);
  if (summary.opponentType === 'solo') {
    completedModes.add(summary.modeId);
  }

  let nextModeId = prev.nextModeId;
  if (summary.opponentType === 'solo') {
    nextModeId = getNextProgressionMode(summary.modeId);
  }

  const nextState = {
    completedModes: Array.from(completedModes),
    nextModeId,
    lastCompletedMatchId: summary.matchId,
    lastCompletedSummary: summary,
    awardedMatchIds: alreadyAwarded
      ? prev.awardedMatchIds
      : [...prev.awardedMatchIds, summary.matchId].slice(-40),
  };

  if (storage) {
    try {
      storage.setItem(PROGRESSION_STORAGE_KEY, JSON.stringify(nextState));
    } catch {
      // Ignore storage quota issues
    }
  }

  return { state: nextState, alreadyAwarded };
}

export function resetBattleProgressionTrack(
  storage = typeof window !== 'undefined' ? window.localStorage : null
) {
  const prev = loadBattleProgressionState(storage);
  const resetState = {
    ...prev,
    completedModes: [],
    nextModeId: 'normal_battle',
    lastCompletedSummary: null,
  };
  if (storage) {
    try {
      storage.setItem(PROGRESSION_STORAGE_KEY, JSON.stringify(resetState));
    } catch {
      // Ignore
    }
  }
  return resetState;
}
