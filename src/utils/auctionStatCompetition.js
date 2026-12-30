import { calculateVictoryDifficultyRating } from './victoryRating.js';

/**
 * Exact 9-round ordered stat categories for PokéAuction Classic Battle.
 */
export const STAT_COMPETITION_CATEGORIES = Object.freeze([
  {
    roundNumber: 1,
    key: 'speed',
    label: 'SPEED',
    shortLabel: 'SPD',
    description: 'Pure agility & reaction speed in battle.',
    formulaLabel: 'Base Speed stat',
    accentClass: 'text-cyan-300 border-cyan-400/50 bg-cyan-500/15',
  },
  {
    roundNumber: 2,
    key: 'strength',
    label: 'STRENGTH',
    shortLabel: 'STR',
    description: 'Composite offensive force combining peak Attack/Sp.Atk with secondary versatility.',
    formulaLabel: 'round(max(Atk, SpA) × 0.72 + min(Atk, SpA) × 0.28)',
    accentClass: 'text-orange-300 border-orange-400/50 bg-orange-500/15',
  },
  {
    roundNumber: 3,
    key: 'stamina',
    label: 'STAMINA',
    shortLabel: 'STA',
    description: 'Sustained battle endurance blending HP reserves, average bulk & tempo.',
    formulaLabel: 'round(HP × 0.50 + ((Def + SpD) / 2) × 0.35 + Spe × 0.15)',
    accentClass: 'text-emerald-300 border-emerald-400/50 bg-emerald-500/15',
  },
  {
    roundNumber: 4,
    key: 'defence',
    label: 'DEFENCE',
    shortLabel: 'DEF',
    description: 'Direct physical armor & impact mitigation.',
    formulaLabel: 'Base Defense stat',
    accentClass: 'text-amber-300 border-amber-400/50 bg-amber-500/15',
  },
  {
    roundNumber: 5,
    key: 'attack',
    label: 'ATTACK',
    shortLabel: 'ATK',
    description: 'Raw physical striking power.',
    formulaLabel: 'Base Attack stat',
    accentClass: 'text-rose-300 border-rose-400/50 bg-rose-500/15',
  },
  {
    roundNumber: 6,
    key: 'special_attack',
    label: 'SPECIAL ATTACK',
    shortLabel: 'SPA',
    description: 'Ranged elemental & special energy output.',
    formulaLabel: 'Base Special Attack stat',
    accentClass: 'text-fuchsia-300 border-fuchsia-400/50 bg-fuchsia-500/15',
  },
  {
    roundNumber: 7,
    key: 'special_defence',
    label: 'SPECIAL DEFENCE',
    shortLabel: 'SPD+',
    description: 'Resilience against special blasts & elemental waves.',
    formulaLabel: 'Base Special Defense stat',
    accentClass: 'text-indigo-300 border-indigo-400/50 bg-indigo-500/15',
  },
  {
    roundNumber: 8,
    key: 'tank',
    label: 'TANK',
    shortLabel: 'TNK',
    description: 'Overall defensive wall index combining HP, Defense & Special Defense.',
    formulaLabel: 'round(HP × 0.40 + Def × 0.30 + SpD × 0.30)',
    accentClass: 'text-sky-300 border-sky-400/50 bg-sky-500/15',
  },
  {
    roundNumber: 9,
    key: 'hp',
    label: 'HP',
    shortLabel: 'HP',
    description: 'Total vitality & base Hit Points pool.',
    formulaLabel: 'Base HP stat',
    accentClass: 'text-lime-300 border-lime-400/50 bg-lime-500/15',
  },
]);

export const TOTAL_STAT_ROUNDS = STAT_COMPETITION_CATEGORIES.length;

export function getCategoryForRound(roundNumber = 1) {
  const idx = Math.max(0, Math.min(TOTAL_STAT_ROUNDS - 1, Number(roundNumber || 1) - 1));
  return STAT_COMPETITION_CATEGORIES[idx];
}

export function getCategoryByKey(key = 'speed') {
  return (
    STAT_COMPETITION_CATEGORIES.find((c) => c.key === key) || STAT_COMPETITION_CATEGORIES[0]
  );
}

/**
 * Extract numeric PokéAPI base stats consistently from either ownership.pokemon or raw Pokémon records.
 */
export function extractPokemonBaseStats(record) {
  const p = record?.pokemon || record || {};
  const raw = Array.isArray(p.pokemon_stats) ? p.pokemon_stats[0] || {} : p.pokemon_stats || {};
  return {
    hp: Number(raw.hp ?? p.hp ?? 60),
    attack: Number(raw.attack ?? p.attack ?? 60),
    defense: Number(raw.defense ?? p.defense ?? 60),
    special_attack: Number(raw.special_attack ?? p.special_attack ?? 60),
    special_defense: Number(raw.special_defense ?? p.special_defense ?? 60),
    speed: Number(raw.speed ?? p.speed ?? 60),
  };
}

/**
 * Deterministic category value calculator matching SQL `_compute_poke_stat_category` 1:1.
 */
export function computePokemonCategoryStat(record, categoryKey) {
  const s = extractPokemonBaseStats(record);
  switch (categoryKey) {
    case 'speed':
      return Math.round(s.speed);
    case 'attack':
      return Math.round(s.attack);
    case 'defence':
      return Math.round(s.defense);
    case 'special_attack':
      return Math.round(s.special_attack);
    case 'special_defence':
      return Math.round(s.special_defense);
    case 'hp':
      return Math.round(s.hp);
    case 'strength': {
      const high = Math.max(s.attack, s.special_attack);
      const low = Math.min(s.attack, s.special_attack);
      return Math.round(high * 0.72 + low * 0.28);
    }
    case 'stamina':
      return Math.round(s.hp * 0.5 + ((s.defense + s.special_defense) / 2) * 0.35 + s.speed * 0.15);
    case 'tank':
      return Math.round(s.hp * 0.4 + s.defense * 0.3 + s.special_defense * 0.3);
    default:
      return Math.round(s.speed);
  }
}

export function getOwnershipUniqueId(ownership) {
  return String(ownership?.id || ownership?.ownership_id || `slot-${ownership?.pokemon_id}`);
}

/**
 * Compute currently selectable cards under the reuse policy.
 * When `allowReuse` is false, a Pokémon cannot be picked again until all team members
 * have been deployed once (start of a fresh cycle for remaining rounds like 7-9 on 6-card teams).
 */
export function getSelectableTeamState(team = [], usedIdsInMatch = [], allowReuse = false) {
  const allIds = (team || []).map(getOwnershipUniqueId);
  if (allowReuse || allIds.length === 0) {
    return {
      selectableIds: new Set(allIds),
      usedIdsInCurrentCycle: new Set(),
      cycleNumber: 1,
      cycleResetJustOccurred: false,
    };
  }

  const cycleLen = allIds.length;
  const completedInCycleCount = (usedIdsInMatch || []).length % cycleLen;
  const activeCycleUsed =
    completedInCycleCount === 0
      ? new Set()
      : new Set((usedIdsInMatch || []).slice(-completedInCycleCount).map(String));

  const selectable = allIds.filter((id) => !activeCycleUsed.has(id));
  return {
    selectableIds: new Set(selectable.length > 0 ? selectable : allIds),
    usedIdsInCurrentCycle: activeCycleUsed,
    cycleNumber: Math.floor((usedIdsInMatch || []).length / cycleLen) + 1,
    cycleResetJustOccurred: (usedIdsInMatch || []).length > 0 && completedInCycleCount === 0,
  };
}

/**
 * Strategic CPU selection across Easy, Normal, Hard, and Expert difficulties.
 */
export function chooseCpuStatSelection({
  difficulty = 'normal',
  cpuTeam = [],
  oppTeam = [],
  usedCpuIds = [],
  usedOppIds = [],
  currentRoundNumber = 1,
  cpuScore = 0,
  oppScore = 0,
  allowReuse = false,
  rng = Math.random,
}) {
  if (!Array.isArray(cpuTeam) || cpuTeam.length === 0) return null;
  const diff = String(difficulty || 'normal').toLowerCase();
  const cat = getCategoryForRound(currentRoundNumber);
  const { selectableIds } = getSelectableTeamState(cpuTeam, usedCpuIds, allowReuse);
  const candidates = cpuTeam.filter((o) => selectableIds.has(getOwnershipUniqueId(o)));
  const pool = candidates.length > 0 ? candidates : cpuTeam;

  if (pool.length === 1) return pool[0];

  const scoredCurrent = pool
    .map((item) => ({
      item,
      id: getOwnershipUniqueId(item),
      val: computePokemonCategoryStat(item, cat.key),
    }))
    .sort((a, b) => b.val - a.val);

  // EASY: Inconsistent choices — often picks mid/lower options so beginners can out-strategize
  if (diff === 'easy') {
    const roll = rng();
    if (roll < 0.65 && scoredCurrent.length >= 2) {
      const lowerStart = Math.floor(scoredCurrent.length / 2);
      const pickIdx = Math.min(
        scoredCurrent.length - 1,
        lowerStart + Math.floor(rng() * (scoredCurrent.length - lowerStart))
      );
      return scoredCurrent[pickIdx].item;
    }
    return scoredCurrent[Math.floor(rng() * scoredCurrent.length)].item;
  }

  // NORMAL: Straightforward current-category focus (top 1–2)
  if (diff === 'normal') {
    if (scoredCurrent.length >= 2 && rng() < 0.2) {
      return scoredCurrent[1].item;
    }
    return scoredCurrent[0].item;
  }

  // Remaining future categories for Hard / Expert lookahead
  const remainingCats = STAT_COMPETITION_CATEGORIES.filter(
    (c) => c.roundNumber > Number(currentRoundNumber)
  );

  // HARD: Preserves specialists that shine even harder in later categories
  if (diff === 'hard') {
    const ranked = scoredCurrent.map((cand) => {
      let futurePeak = 0;
      for (const rc of remainingCats) {
        const v = computePokemonCategoryStat(cand.item, rc.key);
        if (v > futurePeak) futurePeak = v;
      }
      const opportunityCost = Math.max(0, futurePeak - cand.val) * 0.55;
      return {
        item: cand.item,
        utility: cand.val - opportunityCost,
      };
    });
    ranked.sort((a, b) => b.utility - a.utility);
    return ranked[0].item;
  }

  // EXPERT: Estimates win probability vs opponent's remaining pool across remaining rounds
  const { selectableIds: oppSelectable } = getSelectableTeamState(oppTeam || [], usedOppIds, allowReuse);
  const oppPool = (oppTeam || []).filter((o) => oppSelectable.has(getOwnershipUniqueId(o)));
  const activeOppPool = oppPool.length > 0 ? oppPool : oppTeam || [];
  const oppAvgCurrent =
    activeOppPool.length > 0
      ? activeOppPool.reduce((sum, o) => sum + computePokemonCategoryStat(o, cat.key), 0) /
        activeOppPool.length
      : 85;
  const oppMaxCurrent =
    activeOppPool.length > 0
      ? Math.max(...activeOppPool.map((o) => computePokemonCategoryStat(o, cat.key)))
      : 105;

  const trailing = cpuScore < oppScore;
  const expertRanked = scoredCurrent.map((cand) => {
    const winLikelihood =
      cand.val >= oppMaxCurrent ? 1.0 : cand.val >= oppAvgCurrent ? 0.72 : 0.2;

    // Measure how much stronger this candidate is compared to remaining categories
    let bestFutureAdvantage = 0;
    for (const rc of remainingCats) {
      const myF = computePokemonCategoryStat(cand.item, rc.key);
      const maxOther = Math.max(
        0,
        ...pool.filter((x) => getOwnershipUniqueId(x) !== cand.id).map((x) => computePokemonCategoryStat(x, rc.key))
      );
      bestFutureAdvantage = Math.max(bestFutureAdvantage, myF - maxOther);
    }

    // Penalize burning an irreplaceable future specialist if a secondary pick already covers current category
    const overkillPenalty =
      cand.val - oppAvgCurrent > 35 && bestFutureAdvantage > 15 ? 18 : 0;
    const score =
      winLikelihood * (trailing ? 115 : 100) +
      cand.val * 0.25 -
      bestFutureAdvantage * 0.65 -
      overkillPenalty;

    return { item: cand.item, score };
  });

  expertRanked.sort((a, b) => b.score - a.score);
  return expertRanked[0].item;
}

export function resolveStatRoundOutcome({
  roundNumber,
  categoryKey = null,
  ownershipA,
  ownershipB,
}) {
  const cat = categoryKey ? getCategoryByKey(categoryKey) : getCategoryForRound(roundNumber);
  const valA = computePokemonCategoryStat(ownershipA, cat.key);
  const valB = computePokemonCategoryStat(ownershipB, cat.key);
  const winnerSide = valA > valB ? 'A' : valB > valA ? 'B' : 'tie';
  return {
    roundNumber: Number(roundNumber || cat.roundNumber),
    categoryKey: cat.key,
    categoryLabel: cat.label,
    ownershipAId: getOwnershipUniqueId(ownershipA),
    ownershipBId: getOwnershipUniqueId(ownershipB),
    ownershipA,
    ownershipB,
    pokemonAName: ownershipA?.pokemon?.display_name || ownershipA?.pokemon_name || 'Pokémon A',
    pokemonBName: ownershipB?.pokemon?.display_name || ownershipB?.pokemon_name || 'Pokémon B',
    valA,
    valB,
    winnerSide,
    pointsA: winnerSide === 'A' ? 1 : 0,
    pointsB: winnerSide === 'B' ? 1 : 0,
    status: 'revealed',
  };
}

export function summarizeStatCompetition(rounds = [], teamA = [], teamB = []) {
  let winsA = 0;
  let winsB = 0;
  let draws = 0;
  const pokemonScoreMap = new Map();

  const touchMon = (ownership, side, won, margin) => {
    if (!ownership) return;
    const id = `${side}:${getOwnershipUniqueId(ownership)}`;
    const poke = ownership.pokemon || ownership;
    const prev = pokemonScoreMap.get(id) || {
      side,
      ownershipId: getOwnershipUniqueId(ownership),
      pokemonId: ownership.pokemon_id || poke.id,
      displayName: poke.display_name || poke.pokemon_name || 'Pokémon',
      artworkUrl: poke.official_artwork_url || null,
      spriteUrl: poke.front_default_sprite || null,
      wins: 0,
      picks: 0,
      totalMargin: 0,
    };
    prev.picks += 1;
    if (won) prev.wins += 1;
    prev.totalMargin += margin;
    pokemonScoreMap.set(id, prev);
  };

  for (const r of rounds) {
    if (r.winnerSide === 'A') winsA += 1;
    else if (r.winnerSide === 'B') winsB += 1;
    else draws += 1;

    touchMon(
      r.ownershipA || teamA.find((o) => getOwnershipUniqueId(o) === r.ownershipAId),
      'A',
      r.winnerSide === 'A',
      (r.valA || 0) - (r.valB || 0)
    );
    touchMon(
      r.ownershipB || teamB.find((o) => getOwnershipUniqueId(o) === r.ownershipBId),
      'B',
      r.winnerSide === 'B',
      (r.valB || 0) - (r.valA || 0)
    );
  }

  const bestPokemon =
    Array.from(pokemonScoreMap.values()).sort((a, b) => {
      if (b.wins !== a.wins) return b.wins - a.wins;
      return b.totalMargin - a.totalMargin;
    })[0] || null;

  const overallWinnerSide = winsA > winsB ? 'A' : winsB > winsA ? 'B' : 'tie';

  return {
    winsA,
    winsB,
    draws,
    scoreA: winsA,
    scoreB: winsB,
    overallWinnerSide,
    bestPokemon,
    totalRoundsCompleted: rounds.length,
    categories: rounds,
  };
}

export function buildStatCompetitionRating({ didWin, myScore, oppScore, rounds = [], isHost = true }) {
  return calculateVictoryDifficultyRating({
    isDefeat: !didWin,
    winnerScore: didWin ? myScore : oppScore,
    loserScore: didWin ? oppScore : myScore,
    totalRounds: rounds.length || TOTAL_STAT_ROUNDS,
    roundResults: rounds.map((r) => ({
      loserWonRound: didWin
        ? r.winnerSide !== (isHost ? 'A' : 'B') && r.winnerSide !== 'tie'
        : r.winnerSide === (isHost ? 'A' : 'B'),
    })),
  });
}

// ---------------------------------------------------------------------------
// Standalone / CPU / One-Device Stat Competition State Machine
// ---------------------------------------------------------------------------
export function createStatCompetitionState({
  id = null,
  teamA = [],
  teamB = [],
  nameA = 'Player 1',
  nameB = 'Opponent',
  vsCpu = true,
  cpuDifficulty = 'normal',
  allowReuse = false,
  seed = 'classic-stat-v1',
}) {
  return {
    id: id || `stat-comp-${Date.now()}`,
    seed,
    phase: 'selecting', // 'selecting' | 'revealed' | 'results'
    currentRound: 1,
    totalRounds: TOTAL_STAT_ROUNDS,
    allowReuse: Boolean(allowReuse),
    vsCpu: Boolean(vsCpu),
    cpuDifficulty,
    nameA,
    nameB,
    teamA,
    teamB,
    usedIdsA: [],
    usedIdsB: [],
    pendingPickAId: null,
    pendingPickBId: null,
    currentReveal: null,
    completedRounds: [],
    scoreA: 0,
    scoreB: 0,
    draws: 0,
  };
}

export function selectPlayerStatPokemon(state, side, ownershipId) {
  if (!state || state.phase !== 'selecting') {
    throw new Error('Round is not currently open for Pokémon selection.');
  }
  const isSideA = side === 'A';
  const team = isSideA ? state.teamA : state.teamB;
  const usedIds = isSideA ? state.usedIdsA : state.usedIdsB;
  const alreadyLocked = isSideA ? state.pendingPickAId : state.pendingPickBId;

  if (alreadyLocked) {
    throw new Error('Selection is already locked for this round.');
  }

  const targetId = String(ownershipId);
  const owned = team.find((o) => getOwnershipUniqueId(o) === targetId);
  if (!owned) {
    throw new Error('Selected Pokémon does not belong to your auction squad.');
  }

  const { selectableIds } = getSelectableTeamState(team, usedIds, state.allowReuse);
  if (!selectableIds.has(targetId)) {
    throw new Error('This Pokémon was already used in the current cycle.');
  }

  let next = {
    ...state,
    pendingPickAId: isSideA ? targetId : state.pendingPickAId,
    pendingPickBId: !isSideA ? targetId : state.pendingPickBId,
  };

  // In CPU mode, CPU automatically selects when human locks Side A
  if (next.vsCpu && next.pendingPickAId && !next.pendingPickBId) {
    const cpuPick = chooseCpuStatSelection({
      difficulty: next.cpuDifficulty,
      cpuTeam: next.teamB,
      oppTeam: next.teamA,
      usedCpuIds: next.usedIdsB,
      usedOppIds: next.usedIdsA,
      currentRoundNumber: next.currentRound,
      cpuScore: next.scoreB,
      oppScore: next.scoreA,
      allowReuse: next.allowReuse,
    });
    if (cpuPick) {
      next = {
        ...next,
        pendingPickBId: getOwnershipUniqueId(cpuPick),
      };
    }
  }

  // Reveal only when BOTH sides have locked their choices
  if (next.pendingPickAId && next.pendingPickBId) {
    const monA = next.teamA.find((o) => getOwnershipUniqueId(o) === next.pendingPickAId);
    const monB = next.teamB.find((o) => getOwnershipUniqueId(o) === next.pendingPickBId);
    const outcome = resolveStatRoundOutcome({
      roundNumber: next.currentRound,
      ownershipA: monA,
      ownershipB: monB,
    });
    return {
      ...next,
      phase: 'revealed',
      currentReveal: outcome,
      usedIdsA: [...next.usedIdsA, next.pendingPickAId],
      usedIdsB: [...next.usedIdsB, next.pendingPickBId],
      completedRounds: [...next.completedRounds, outcome],
      scoreA: next.scoreA + outcome.pointsA,
      scoreB: next.scoreB + outcome.pointsB,
      draws: next.draws + (outcome.winnerSide === 'tie' ? 1 : 0),
    };
  }

  return next;
}

export function advanceStatCompetitionNextRound(state) {
  if (!state || state.phase !== 'revealed') return state;
  if (state.currentRound >= state.totalRounds) {
    return {
      ...state,
      phase: 'results',
      currentReveal: null,
      pendingPickAId: null,
      pendingPickBId: null,
    };
  }
  return {
    ...state,
    phase: 'selecting',
    currentRound: state.currentRound + 1,
    currentReveal: null,
    pendingPickAId: null,
    pendingPickBId: null,
  };
}

const STAT_STORAGE_PREFIX = 'pokeauction_classic_stat_v1:';

export function saveClassicStatState(sessionId, state) {
  if (!sessionId || typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(`${STAT_STORAGE_PREFIX}${sessionId}`, JSON.stringify(state));
  } catch {
    // Ignore storage issues cleanly
  }
}

export function loadClassicStatState(sessionId) {
  if (!sessionId || typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(`${STAT_STORAGE_PREFIX}${sessionId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.id === sessionId || parsed?.completedRounds ? parsed : null;
  } catch {
    return null;
  }
}
