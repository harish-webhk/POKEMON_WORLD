import { simulateBattle } from '../battle/battleEngine.js';
import {
  chooseCpuDraftDecision,
  formatCpuTrainerName,
  normalizeCpuDifficulty,
} from '../battle/cpuDecisionEngine.js';
import { fetchPokemonDetail } from '../services/pokemonService.js';
import { DEFAULT_SELECTION_FILTERS } from './pokemonSelectionFilters.js';
import {
  getDefaultRolesForTeamSize,
  validateRoleConfiguration,
} from './pokemonRoleRecommendations.js';

export const LOCAL_DRAFT_STORAGE_KEY = 'pokedraft_local_session_v2';
export const LOCAL_DRAFT_HISTORY_KEY = 'pokedraft_local_draft_history_v1';

export const LOCAL_PLAYER_IDENTITIES = [
  {
    id: 'local-p1',
    defaultName: 'Harish',
    badgeClass: 'bg-amber-400/20 text-amber-300 border-amber-400/45',
    ringClass: 'border-amber-400/60',
    accentText: 'text-amber-300',
    dotBg: 'bg-amber-400',
  },
  {
    id: 'local-p2',
    defaultName: 'Akmal',
    badgeClass: 'bg-cyan-500/20 text-cyan-300 border-cyan-400/45',
    ringClass: 'border-cyan-400/60',
    accentText: 'text-cyan-300',
    dotBg: 'bg-cyan-400',
  },
  {
    id: 'local-p3',
    defaultName: 'Friend 3',
    badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/45',
    ringClass: 'border-emerald-400/60',
    accentText: 'text-emerald-300',
    dotBg: 'bg-emerald-400',
  },
  {
    id: 'local-p4',
    defaultName: 'Friend 4',
    badgeClass: 'bg-rose-500/20 text-rose-300 border-rose-400/45',
    ringClass: 'border-rose-400/60',
    accentText: 'text-rose-300',
    dotBg: 'bg-rose-400',
  },
];

export const LOCAL_DRAFT_ORDER_OPTIONS = [
  {
    value: 'alternating',
    label: 'Alternating (1-2-1-2)',
    description: 'Fixed rotation each round (1→2→3→4, 1→2→3→4). Matches Normal PokéDraft.',
  },
  {
    value: 'snake',
    label: 'Snake (1-2-2-1)',
    description: 'Order reverses each round (1→2→3→4, then 4→3→2→1). Fair balance.',
  },
];

export function buildLocalCpuPlayers(playerName = 'Trainer_4821', cpuDifficulty = 'normal') {
  const diff = normalizeCpuDifficulty(cpuDifficulty);
  const cleanName = String(playerName || 'Trainer_4821').trim().slice(0, 24) || 'Trainer_4821';
  return [
    {
      ...LOCAL_PLAYER_IDENTITIES[0],
      slotOrder: 1,
      name: cleanName,
      isCpu: false,
    },
    {
      ...LOCAL_PLAYER_IDENTITIES[1],
      id: 'local-cpu',
      slotOrder: 2,
      name: formatCpuTrainerName(diff),
      isCpu: true,
      cpuDifficulty: diff,
    },
  ];
}

export function buildDefaultLocalPlayers(count = 2, existingNames = []) {
  const safeCount = Math.max(2, Math.min(4, Number(count) || 2));
  return LOCAL_PLAYER_IDENTITIES.slice(0, safeCount).map((identity, idx) => {
    const customName = existingNames[idx];
    return {
      ...identity,
      slotOrder: idx + 1,
      name:
        typeof customName === 'string' && customName.trim().length > 0
          ? customName.trim().slice(0, 24)
          : identity.defaultName,
    };
  });
}

export function shuffleLocalPlayers(players = [], rng = Math.random) {
  const copy = players.map((p) => ({ ...p }));
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy.map((p, idx) => ({ ...p, slotOrder: idx + 1 }));
}

export function calculateLocalRequiredPool(playerCount = 2, teamSize = 3) {
  return Math.max(2, Number(playerCount) || 2) * Math.max(1, Number(teamSize) || 3);
}

export function getLocalCompetitionFormatLabel(playerCount = 2) {
  if (playerCount === 2) {
    return '1v1 Direct Showdown (Real Pokédex Battle Simulator)';
  }
  const matchCount = (playerCount * (playerCount - 1)) / 2;
  return `${playerCount}-Player Round-Robin Tournament (${matchCount} head-to-head battles using real Battle Engine)`;
}

export function normalizeRevealedPokemon(raw) {
  if (!raw) return null;
  const statsObj = Array.isArray(raw.pokemon_stats) ? raw.pokemon_stats[0] || {} : raw.pokemon_stats || {};
  const speciesObj = raw.pokemon_species || {
    generation_id: raw.generation_id ?? 1,
    generation_name: raw.generation_name || null,
    is_legendary: Boolean(raw.is_legendary),
    is_mythical: Boolean(raw.is_mythical),
  };
  const hp = Number(raw.hp ?? statsObj.hp ?? 65);
  const attack = Number(raw.attack ?? statsObj.attack ?? 65);
  const defense = Number(raw.defense ?? statsObj.defense ?? 65);
  const specialAttack = Number(raw.special_attack ?? statsObj.special_attack ?? 65);
  const specialDefense = Number(raw.special_defense ?? statsObj.special_defense ?? 65);
  const speed = Number(raw.speed ?? statsObj.speed ?? 65);
  const bst = Number(
    raw.base_stat_total ?? statsObj.base_stat_total ?? hp + attack + defense + specialAttack + specialDefense + speed
  );

  return {
    id: Number(raw.id),
    species_id: Number(raw.species_id || raw.id),
    name: raw.name || '',
    display_name: raw.display_name || raw.name || `Pokémon #${raw.id}`,
    form_classification: raw.form_classification || 'default',
    primary_type: raw.primary_type || 'normal',
    secondary_type: raw.secondary_type || null,
    official_artwork_url: raw.official_artwork_url || null,
    front_default_sprite: raw.front_default_sprite || null,
    base_stat_total: bst,
    generation_id: Number(speciesObj.generation_id ?? raw.generation_id ?? 1),
    is_legendary: Boolean(speciesObj.is_legendary ?? raw.is_legendary),
    is_mythical: Boolean(speciesObj.is_mythical ?? raw.is_mythical),
    pokemon_species: speciesObj,
    pokemon_stats: {
      hp,
      attack,
      defense,
      special_attack: specialAttack,
      special_defense: specialDefense,
      speed,
      base_stat_total: bst,
    },
    pokemon_abilities: Array.isArray(raw.pokemon_abilities) ? raw.pokemon_abilities : [],
    pokemon_moves: Array.isArray(raw.pokemon_moves) ? raw.pokemon_moves : [],
  };
}

function findNextIncompleteTurn({
  players,
  teamsByPlayer,
  teamSize,
  draftOrder,
  cycleRound,
  stepInRound,
}) {
  const n = players.length;
  let r = cycleRound;
  let s = stepInRound;
  const maxIterations = Math.max(12, n * (teamSize + 40));

  for (let iter = 0; iter < maxIterations; iter++) {
    s += 1;
    if (s >= n) {
      r += 1;
      s = 0;
    }
    const isReverse = draftOrder === 'snake' && r % 2 === 0;
    const playerIdx = isReverse ? n - 1 - s : s;
    const candidate = players[playerIdx];
    if (candidate && (teamsByPlayer[candidate.id] || []).length < teamSize) {
      return {
        allComplete: false,
        cycleRound: r,
        stepInRound: s,
        activePlayerId: candidate.id,
      };
    }
  }

  return {
    allComplete: true,
    cycleRound: r,
    stepInRound: s,
    activePlayerId: null,
  };
}

/**
 * Create a surprise-based local draft session storing ONLY shuffled integer IDs
 * in deckIds (never exposing upcoming Pokémon or Pokédex cards before turn reveal).
 */
export function createLocalDraftSession({
  players,
  teamSize = 3,
  selectedRoles = null,
  draftOrder = 'alternating',
  allowPass = true,
  maxPassesPerPlayer = 5,
  filters = DEFAULT_SELECTION_FILTERS,
  shuffledPoolIds = [],
  eligibleTotalCount = null,
  initialRevealPokemon = null,
  vsCpu = false,
  cpuDifficulty = 'normal',
}) {
  if (!Array.isArray(players) || players.length < 2 || players.length > 4) {
    throw new Error('Local Multiplayer requires 2, 3, or 4 players.');
  }
  const safeCpuDiff = normalizeCpuDifficulty(cpuDifficulty);
  const cleanPlayers = players.map((p, idx) => {
    const cleanName = String(p?.name || '').trim();
    if (!cleanName) {
      throw new Error(`Player ${idx + 1} display name cannot be empty.`);
    }
    const baseIdentity =
      LOCAL_PLAYER_IDENTITIES.find((x) => x.id === p.id) || LOCAL_PLAYER_IDENTITIES[idx];
    return {
      ...baseIdentity,
      id: p.id || baseIdentity.id,
      slotOrder: idx + 1,
      name: cleanName.slice(0, 24),
      isCpu: Boolean(p?.isCpu),
      cpuDifficulty: p?.isCpu ? normalizeCpuDifficulty(p?.cpuDifficulty || safeCpuDiff) : null,
    };
  });

  const parsedTeamSize = Number(teamSize);
  if (!Number.isInteger(parsedTeamSize) || parsedTeamSize < 1 || parsedTeamSize > 13) {
    throw new Error('Team size must be a whole integer between 1 and 13 Pokémon per player.');
  }
  const safeTeamSize = parsedTeamSize;
  const resolvedRoles =
    Array.isArray(selectedRoles) ? selectedRoles : getDefaultRolesForTeamSize(safeTeamSize);
  const roleCheck = validateRoleConfiguration({
    selectedRoles: resolvedRoles,
    teamSize: safeTeamSize,
  });
  if (!roleCheck.valid) {
    throw new Error(roleCheck.errors[0] || 'Invalid team role configuration.');
  }
  const safeMaxPasses = Math.max(0, Math.min(10, Number(maxPassesPerPlayer ?? 5)));
  const effectiveAllowPass = Boolean(allowPass) && safeMaxPasses > 0;
  const requiredPool = calculateLocalRequiredPool(cleanPlayers.length, safeTeamSize);
  const dedupedIds = Array.from(
    new Set(
      (shuffledPoolIds || [])
        .map((id) => Number(id))
        .filter((id) => Number.isInteger(id) && id > 0)
    )
  );
  const availableCount = eligibleTotalCount ?? dedupedIds.length;
  if (availableCount < requiredPool || dedupedIds.length < requiredPool) {
    throw new Error(
      `Eligible pool (${availableCount}) must contain at least ${requiredPool} Pokémon for ${cleanPlayers.length} players drafting ${safeTeamSize} each.`
    );
  }

  const teamsByPlayer = {};
  const passesUsed = {};
  for (const p of cleanPlayers) {
    teamsByPlayer[p.id] = [];
    passesUsed[p.id] = 0;
  }

  const normalizedInitialReveal = initialRevealPokemon
    ? normalizeRevealedPokemon(initialRevealPokemon)
    : null;
  const initialCursor = normalizedInitialReveal?.id
    ? Math.max(0, dedupedIds.indexOf(normalizedInitialReveal.id) + 1)
    : 0;

  return {
    id: `local-${Date.now()}`,
    createdAt: new Date().toISOString(),
    phase: 'drafting', // 'drafting' | 'draft_complete' | 'results'
    vsCpu: Boolean(vsCpu || cleanPlayers.some((p) => p.isCpu)),
    cpuDifficulty: safeCpuDiff,
    playerCount: cleanPlayers.length,
    players: cleanPlayers,
    teamSize: safeTeamSize,
    selectedRoles: roleCheck.selectedRoles,
    draftOrder: draftOrder === 'snake' ? 'snake' : 'alternating',
    allowPass: effectiveAllowPass,
    maxPassesPerPlayer: effectiveAllowPass ? safeMaxPasses : 0,
    passesUsed,
    filters: { ...DEFAULT_SELECTION_FILTERS, ...(filters || {}) },
    deckIds: dedupedIds,
    deckCursor: initialCursor,
    pickedPokemonIds: [],
    skippedPokemonIds: [],
    skippedHistory: [],
    teamsByPlayer,
    turnNumber: 1,
    cycleRound: 1,
    stepInRound: 0,
    activePlayerId: cleanPlayers[0].id,
    handoffConfirmed: Boolean(normalizedInitialReveal),
    currentRevealPokemon: normalizedInitialReveal,
    tournamentResult: null,
  };
}

export function getCurrentLocalTurn(session) {
  if (!session || session.phase !== 'drafting') return null;
  const player = session.players.find((p) => p.id === session.activePlayerId) || null;
  const completedPicksCount = session.players.reduce(
    (acc, p) => acc + (session.teamsByPlayer?.[p.id]?.length || 0),
    0
  );
  const totalRequiredPicks = session.playerCount * session.teamSize;
  const remainingRequiredPicks = Math.max(0, totalRequiredPicks - completedPicksCount);
  const usedIdsCount =
    (session.pickedPokemonIds?.length || 0) + (session.skippedPokemonIds?.length || 0);
  const remainingUndrawnCount = Math.max(0, (session.deckIds?.length || 0) - usedIdsCount);

  const allowPass = session.allowPass !== false;
  const maxPasses = session.maxPassesPerPlayer ?? 5;
  const passesUsedForActive = Number(session.passesUsed?.[player?.id] || 0);
  const passesRemaining = allowPass ? Math.max(0, maxPasses - passesUsedForActive) : 0;

  // Skip is permitted when passes remain AND discarding current reveal still leaves >= remainingRequiredPicks
  const canSkip =
    allowPass &&
    passesRemaining > 0 &&
    remainingUndrawnCount - 1 >= remainingRequiredPicks;

  return {
    turnNumber: session.turnNumber || 1,
    roundNumber: Math.min(session.teamSize, (session.teamsByPlayer?.[player?.id]?.length || 0) + 1),
    cycleRound: session.cycleRound || 1,
    pickNumber: Math.min(totalRequiredPicks, completedPicksCount + 1),
    totalPicks: totalRequiredPicks,
    completedPicksCount,
    remainingPicksCount: remainingRequiredPicks,
    progressPct:
      totalRequiredPicks > 0 ? Math.round((completedPicksCount / totalRequiredPicks) * 100) : 0,
    remainingPoolCount: remainingUndrawnCount,
    passesUsedForActive,
    passesRemaining,
    canSkip,
    player,
    playerId: player?.id || null,
  };
}

/**
 * Computes next eligible random Pokémon ID not yet picked or skipped in this draft.
 */
export function getNextLocalSurprisePokemonId(session, { ignoreCurrent = false } = {}) {
  if (!session || session.phase !== 'drafting') return null;
  if (!ignoreCurrent && session.currentRevealPokemon?.id) {
    return session.currentRevealPokemon.id;
  }
  const excluded = new Set([
    ...(session.pickedPokemonIds || []),
    ...(session.skippedPokemonIds || []),
    ...(ignoreCurrent && session.currentRevealPokemon?.id ? [session.currentRevealPokemon.id] : []),
  ]);
  for (let i = session.deckCursor || 0; i < (session.deckIds?.length || 0); i++) {
    const candidateId = Number(session.deckIds[i]);
    if (!excluded.has(candidateId)) {
      return candidateId;
    }
  }
  for (let i = 0; i < (session.deckCursor || 0) && i < (session.deckIds?.length || 0); i++) {
    const candidateId = Number(session.deckIds[i]);
    if (!excluded.has(candidateId)) {
      return candidateId;
    }
  }
  return null;
}

/**
 * Reveals ONE random Pokémon strictly after the active player clicks Continue on Privacy Handoff.
 */
export function confirmLocalHandoffWithPokemon(session, revealedPokemonRaw) {
  if (!session || session.phase !== 'drafting') return session;
  const normalized = normalizeRevealedPokemon(revealedPokemonRaw);
  if (!normalized || !normalized.id) {
    throw new Error('Could not load revealed Pokémon.');
  }
  if (session.pickedPokemonIds?.includes(normalized.id)) {
    throw new Error(`${normalized.display_name} was already drafted in this match.`);
  }
  if (session.skippedPokemonIds?.includes(normalized.id)) {
    throw new Error(`${normalized.display_name} was previously skipped in this match.`);
  }

  const nextCursor = Math.max(
    session.deckCursor || 0,
    (session.deckIds || []).indexOf(normalized.id) + 1
  );

  return {
    ...session,
    deckCursor: nextCursor,
    handoffConfirmed: true,
    currentRevealPokemon: normalized,
  };
}

/**
 * Active player places the currently revealed Pokémon into a chosen Role slot (or next open slot)
 * and immediately advances to the next incomplete player on the shared screen.
 */
export function commitLocalSurprisePick(
  session,
  { playerId, slotNumber = null, nextRevealPokemonRaw = null }
) {
  if (!session || session.phase !== 'drafting') {
    throw new Error('Local draft is not currently active.');
  }
  if (!session.currentRevealPokemon) {
    throw new Error('No mystery Pokémon is currently revealed for this turn.');
  }
  if (session.activePlayerId !== playerId) {
    throw new Error('It is not this player’s turn to draft.');
  }
  const revealed = normalizeRevealedPokemon(session.currentRevealPokemon);
  if (session.pickedPokemonIds.includes(revealed.id)) {
    throw new Error(`${revealed.display_name} has already been drafted in this match.`);
  }
  if (session.skippedPokemonIds.includes(revealed.id)) {
    throw new Error(`${revealed.display_name} was skipped and cannot be drafted.`);
  }

  const currentTeam = session.teamsByPlayer[playerId] || [];
  if (currentTeam.length >= session.teamSize) {
    throw new Error(`This trainer has already completed all ${session.teamSize} slots.`);
  }

  const usedSlots = new Set(currentTeam.map((entry) => Number(entry.slot_number)));
  let targetSlot = slotNumber != null ? Number(slotNumber) : null;
  if (targetSlot == null) {
    for (let s = 1; s <= session.teamSize; s++) {
      if (!usedSlots.has(s)) {
        targetSlot = s;
        break;
      }
    }
  }
  if (!Number.isInteger(targetSlot) || targetSlot < 1 || targetSlot > session.teamSize) {
    throw new Error(`Role slot must be between 1 and ${session.teamSize}.`);
  }
  if (usedSlots.has(targetSlot)) {
    throw new Error(`Role slot #${targetSlot} is already filled.`);
  }

  const updatedTeam = [
    ...currentTeam,
    {
      id: `local-slot-${playerId}-${targetSlot}`,
      player_id: playerId,
      slot_number: targetSlot,
      pick_number: (session.pickedPokemonIds?.length || 0) + 1,
      round_number: session.cycleRound || 1,
      turn_number: session.turnNumber || 1,
      placed_via: 'manual',
      pokemon_id: revealed.id,
      pokemon: revealed,
    },
  ].sort((a, b) => Number(a.slot_number) - Number(b.slot_number));

  const nextTeams = {
    ...session.teamsByPlayer,
    [playerId]: updatedTeam,
  };

  const nextPicked = [...session.pickedPokemonIds, revealed.id];
  const allTeamsComplete = session.players.every(
    (p) => (nextTeams[p.id] || []).length === session.teamSize
  );

  if (allTeamsComplete) {
    return {
      ...session,
      teamsByPlayer: nextTeams,
      pickedPokemonIds: nextPicked,
      handoffConfirmed: true,
      currentRevealPokemon: null,
      activePlayerId: null,
      phase: 'draft_complete',
    };
  }

  const nextTurn = findNextIncompleteTurn({
    players: session.players,
    teamsByPlayer: nextTeams,
    teamSize: session.teamSize,
    draftOrder: session.draftOrder,
    cycleRound: session.cycleRound || 1,
    stepInRound: session.stepInRound || 0,
  });

  let nextReveal = null;
  let nextCursor = session.deckCursor || 0;
  if (nextRevealPokemonRaw) {
    nextReveal = normalizeRevealedPokemon(nextRevealPokemonRaw);
    if (!nextReveal?.id) {
      throw new Error('Could not load next turn’s Pokémon reveal.');
    }
    if (nextPicked.includes(nextReveal.id) || session.skippedPokemonIds.includes(nextReveal.id)) {
      throw new Error(`${nextReveal.display_name} is no longer available in this draft.`);
    }
    nextCursor = Math.max(nextCursor, (session.deckIds || []).indexOf(nextReveal.id) + 1);
  }

  return {
    ...session,
    teamsByPlayer: nextTeams,
    pickedPokemonIds: nextPicked,
    deckCursor: nextCursor,
    turnNumber: (session.turnNumber || 1) + 1,
    cycleRound: nextTurn.cycleRound,
    stepInRound: nextTurn.stepInRound,
    activePlayerId: nextTurn.activePlayerId,
    handoffConfirmed: true,
    currentRevealPokemon: nextReveal,
    phase: nextTurn.allComplete ? 'draft_complete' : 'drafting',
  };
}

/**
 * Normal PokéDraft Skip & Reroll:
 * Permanently discards the revealed Pokémon, consumes 1 skip for the active player,
 * and reveals the next random Pokémon for the SAME player on the SAME turn
 * (without exposing upcoming Pokémon or requiring another handoff).
 */
export function skipLocalSurprisePick(session, { playerId, nextRevealPokemonRaw = null }) {
  if (!session || session.phase !== 'drafting') {
    throw new Error('Local draft is not currently active.');
  }
  if (!session.handoffConfirmed || !session.currentRevealPokemon) {
    throw new Error('Pass the device and click Continue before skipping.');
  }
  if (session.activePlayerId !== playerId) {
    throw new Error('It is not this player’s turn.');
  }

  const turn = getCurrentLocalTurn(session);
  if (!turn?.canSkip) {
    throw new Error(
      turn?.passesRemaining <= 0
        ? 'No skips remaining — place this Pokémon in an empty role slot to complete your turn.'
        : 'Skip is unavailable because the remaining pool exactly equals the remaining team slots needed.'
    );
  }

  const revealed = normalizeRevealedPokemon(session.currentRevealPokemon);
  if (session.skippedPokemonIds.includes(revealed.id) || session.pickedPokemonIds.includes(revealed.id)) {
    throw new Error(`${revealed.display_name} was already processed.`);
  }

  const activePlayer = session.players.find((p) => p.id === playerId);
  const nextSkippedIds = [...session.skippedPokemonIds, revealed.id];
  const nextSkippedHistory = [
    {
      id: `local-skip-${session.turnNumber || 1}-${revealed.id}`,
      player_id: playerId,
      pokemon_id: revealed.id,
      turn_number: session.turnNumber || 1,
      turnNumber: session.turnNumber || 1,
      passed_via: 'manual',
      display_name: revealed.display_name,
      official_artwork_url: revealed.official_artwork_url,
      front_default_sprite: revealed.front_default_sprite,
      skippedByName: activePlayer?.name || 'Player',
      pokemon: revealed,
    },
    ...(session.skippedHistory || []),
  ];

  const prevPasses = Number(session.passesUsed?.[playerId] || 0);
  const nextPassesUsed = {
    ...(session.passesUsed || {}),
    [playerId]: prevPasses + 1,
  };

  let nextReveal = null;
  let nextCursor = session.deckCursor || 0;
  if (nextRevealPokemonRaw) {
    nextReveal = normalizeRevealedPokemon(nextRevealPokemonRaw);
    if (!nextReveal?.id) {
      throw new Error('Could not load replacement Pokémon after skip.');
    }
    if (nextSkippedIds.includes(nextReveal.id) || session.pickedPokemonIds.includes(nextReveal.id)) {
      throw new Error(`${nextReveal.display_name} cannot be drawn again.`);
    }
    nextCursor = Math.max(nextCursor, (session.deckIds || []).indexOf(nextReveal.id) + 1);
  }

  return {
    ...session,
    deckCursor: nextCursor,
    skippedPokemonIds: nextSkippedIds,
    skippedHistory: nextSkippedHistory,
    passesUsed: nextPassesUsed,
    handoffConfirmed: true,
    currentRevealPokemon: nextReveal,
  };
}

export function buildRoundRobinPairings(players = []) {
  const n = players.length;
  if (n === 2) return [[0, 1]];
  if (n === 3) return [[0, 1], [0, 2], [1, 2]];
  if (n === 4) {
    return [
      [0, 1],
      [2, 3],
      [0, 2],
      [1, 3],
      [0, 3],
      [1, 2],
    ];
  }
  const pairs = [];
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) pairs.push([i, j]);
  }
  return pairs;
}

/**
 * Hydrate full Pokémon details (stats, abilities, moves) from Supabase Pokédex when available
 * and run authentic deterministic 1v1 or Round-Robin battles using simulateBattle.
 */
export async function executeLocalTournamentBattles(
  session,
  { typeMatrix = [], hydrateDetails = fetchPokemonDetail } = {}
) {
  if (!session || !Array.isArray(session.players) || session.players.length < 2) {
    throw new Error('Local tournament requires at least 2 completed teams.');
  }
  for (const player of session.players) {
    const team = session.teamsByPlayer?.[player.id] || [];
    if (team.length !== session.teamSize) {
      throw new Error(`Cannot start battles until ${player.name} finishes all ${session.teamSize} picks.`);
    }
  }

  const detailMap = new Map();
  const uniqueIds = Array.from(
    new Set(
      session.players.flatMap((p) =>
        (session.teamsByPlayer[p.id] || []).map((slot) => Number(slot.pokemon_id))
      )
    )
  );

  if (typeof hydrateDetails === 'function') {
    await Promise.all(
      uniqueIds.map(async (pid) => {
        try {
          const full = await hydrateDetails(pid);
          if (full?.id) detailMap.set(pid, full);
        } catch {
          // Graceful fallback to drafted snapshot stats if detail fetch fails
        }
      })
    );
  }

  const hydratedTeamsByPlayer = {};
  for (const player of session.players) {
    hydratedTeamsByPlayer[player.id] = (session.teamsByPlayer[player.id] || []).map((slot) => ({
      slot_number: slot.slot_number,
      pokemon_id: slot.pokemon_id,
      pokemon: detailMap.get(Number(slot.pokemon_id)) || slot.pokemon,
    }));
  }

  const pairings = buildRoundRobinPairings(session.players);
  const matches = [];
  const standingsMap = new Map(
    session.players.map((p, idx) => [
      p.id,
      {
        playerId: p.id,
        name: p.name,
        orderIndex: idx,
        badgeClass: p.badgeClass,
        dotBg: p.dotBg,
        played: 0,
        wins: 0,
        losses: 0,
        points: 0,
        koFor: 0,
        koAgainst: 0,
        totalPerfScore: 0,
      },
    ])
  );

  for (let mIdx = 0; mIdx < pairings.length; mIdx++) {
    const [idxA, idxB] = pairings[mIdx];
    const pA = session.players[idxA];
    const pB = session.players[idxB];
    const sim = simulateBattle({
      teamA: hydratedTeamsByPlayer[pA.id],
      teamB: hydratedTeamsByPlayer[pB.id],
      teamAMeta: { playerId: pA.id, trainerName: pA.name },
      teamBMeta: { playerId: pB.id, trainerName: pB.name },
      typeMatrix,
      maxTeamSize: Math.max(6, Number(session.teamSize) || 6),
      seed: `${session.id}-match-${mIdx + 1}-${pA.id}-vs-${pB.id}`,
    });

    const winnerPlayerId = sim.finalReport.winnerSide === 'A' ? pA.id : pB.id;
    const loserPlayerId = winnerPlayerId === pA.id ? pB.id : pA.id;

    const rowA = standingsMap.get(pA.id);
    const rowB = standingsMap.get(pB.id);
    rowA.played += 1;
    rowB.played += 1;
    rowA.koFor += sim.finalReport.teamA.koCount;
    rowA.koAgainst += sim.finalReport.teamB.koCount;
    rowB.koFor += sim.finalReport.teamB.koCount;
    rowB.koAgainst += sim.finalReport.teamA.koCount;
    rowA.totalPerfScore += sim.finalReport.teamA.performanceScore;
    rowB.totalPerfScore += sim.finalReport.teamB.performanceScore;

    if (winnerPlayerId === pA.id) {
      rowA.wins += 1;
      rowA.points += 3;
      rowB.losses += 1;
    } else {
      rowB.wins += 1;
      rowB.points += 3;
      rowA.losses += 1;
    }

    matches.push({
      matchNumber: mIdx + 1,
      playerAId: pA.id,
      playerAName: pA.name,
      playerBId: pB.id,
      playerBName: pB.name,
      winnerPlayerId,
      loserPlayerId,
      winnerName: sim.finalReport.winnerName,
      headline: sim.finalReport.headline,
      totalTurns: sim.finalReport.totalTurns,
      teamASummary: sim.finalReport.teamA,
      teamBSummary: sim.finalReport.teamB,
      highlights: sim.finalReport.highlights,
      events: sim.events,
    });
  }

  const leaderboard = Array.from(standingsMap.values())
    .map((row) => ({
      ...row,
      koDiff: row.koFor - row.koAgainst,
      avgPerfScore: row.played > 0 ? Math.round((row.totalPerfScore / row.played) * 10) / 10 : 0,
    }))
    .sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      if (b.wins !== a.wins) return b.wins - a.wins;
      if (b.koDiff !== a.koDiff) return b.koDiff - a.koDiff;
      if (b.avgPerfScore !== a.avgPerfScore) return b.avgPerfScore - a.avgPerfScore;
      return a.orderIndex - b.orderIndex;
    })
    .map((row, rankIdx) => ({ ...row, rank: rankIdx + 1 }));

  return {
    format: session.playerCount === 2 ? '1v1' : 'round_robin',
    formatLabel: getLocalCompetitionFormatLabel(session.playerCount),
    completedAt: new Date().toISOString(),
    champion: leaderboard[0],
    leaderboard,
    matches,
  };
}

export function createRematchLocalDraftSession(previousSession, initialRevealPokemon = null) {
  if (!previousSession) return null;
  // Reshuffle deck IDs cleanly for the rematch!
  const reshuffled = (previousSession.deckIds || []).slice();
  for (let i = reshuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = reshuffled[i];
    reshuffled[i] = reshuffled[j];
    reshuffled[j] = tmp;
  }
  return createLocalDraftSession({
    players: previousSession.players,
    teamSize: previousSession.teamSize,
    selectedRoles: previousSession.selectedRoles || null,
    draftOrder: previousSession.draftOrder,
    allowPass: previousSession.allowPass ?? true,
    maxPassesPerPlayer: previousSession.maxPassesPerPlayer ?? 5,
    filters: previousSession.filters,
    shuffledPoolIds: reshuffled,
    eligibleTotalCount: reshuffled.length,
    initialRevealPokemon,
    vsCpu: Boolean(previousSession.vsCpu),
    cpuDifficulty: previousSession.cpuDifficulty || 'normal',
  });
}

/**
 * Evaluate the active CPU draft turn in Guest/Local CPU mode using the shared
 * cpuDecisionEngine rules (difficulty-aware pass threshold & role-slot fit).
 */
export function decideLocalCpuDraftStep(session, typeMatrix = null) {
  const turn = getCurrentLocalTurn(session);
  if (!turn?.player?.isCpu || !session.currentRevealPokemon) return null;

  const cpuId = turn.player.id;
  const cpuRoster = session.teamsByPlayer?.[cpuId] || [];
  const filledSlots = new Set(cpuRoster.map((s) => Number(s.slot_number)));
  const openSlotNumbers = [];
  for (let s = 1; s <= session.teamSize; s++) {
    if (!filledSlots.has(s)) openSlotNumbers.push(s);
  }
  if (openSlotNumbers.length === 0) return null;

  return chooseCpuDraftDecision({
    difficulty: turn.player.cpuDifficulty || session.cpuDifficulty || 'normal',
    revealedPokemon: session.currentRevealPokemon,
    openSlotNumbers,
    cpuRosterSlots: cpuRoster,
    selectedRoles: session.selectedRoles,
    typeMatrix,
    allowPass: Boolean(turn.canSkip),
    passesRemaining: turn.canSkip ? turn.passesRemaining : 0,
  });
}

export function saveLocalDraftState(state) {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    if (!state) {
      window.localStorage.removeItem(LOCAL_DRAFT_STORAGE_KEY);
    } else {
      window.localStorage.setItem(LOCAL_DRAFT_STORAGE_KEY, JSON.stringify(state));
    }
  } catch {
    // Ignore storage failures
  }
}

export function loadLocalDraftState() {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(LOCAL_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.players) || !parsed.teamsByPlayer || !Array.isArray(parsed.deckIds)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearLocalDraftState() {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(LOCAL_DRAFT_STORAGE_KEY);
  } catch {
    // Ignore storage failures
  }
}

export function getSavedLocalDraftSummary() {
  const saved = loadLocalDraftState();
  if (!saved) return null;
  const totalPicks = calculateLocalRequiredPool(saved.playerCount, saved.teamSize);
  return {
    id: saved.id,
    phase: saved.phase,
    players: saved.players,
    currentRound:
      saved.phase === 'drafting'
        ? saved.cycleRound || 1
        : saved.teamSize,
    picksCount: saved.pickedPokemonIds?.length || 0,
    totalPicks,
  };
}

export function loadLocalDraftHistory() {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_DRAFT_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((entry) => entry && typeof entry.id === 'string');
  } catch {
    return [];
  }
}

export function clearLocalDraftHistory() {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(LOCAL_DRAFT_HISTORY_KEY);
  } catch {
    // Ignore storage failures
  }
}

export function forfeitLocalDraftSession(session, forfeitingPlayerId) {
  if (!session) return null;
  if (session.phase === 'forfeited' || session.phase === 'draft_complete') {
    return session;
  }

  const targetId = forfeitingPlayerId || session.activePlayerId;
  const forfeiter = (session.players || []).find((p) => p.id === targetId) || null;
  if (!forfeiter) return session;

  const updatedPlayers = (session.players || []).map((p) =>
    p.id === forfeiter.id ? { ...p, surrendered: true } : p
  );
  const remainingActive = updatedPlayers.filter((p) => !p.surrendered);
  const nowIso = new Date().toISOString();

  if (remainingActive.length <= 1) {
    const winner = remainingActive[0] || null;
    return {
      ...session,
      players: updatedPlayers,
      phase: 'forfeited',
      completionReason: 'forfeit',
      forfeitedByPlayerId: forfeiter.id,
      forfeitedByName: forfeiter.name || 'Player',
      forfeitedAt: nowIso,
      winnerPlayerId: winner?.id || null,
      winnerName: winner?.name || 'Opponent',
      activePlayerId: null,
      currentRevealPokemon: null,
    };
  }

  // 3P / 4P match with >= 2 active players remaining: remove forfeiter from turn rotation and continue
  const nextTurn = findNextIncompleteTurn({
    players: remainingActive,
    teamsByPlayer: session.teamsByPlayer,
    teamSize: session.teamSize,
    draftOrder: session.draftOrder,
    cycleRound: session.cycleRound || 1,
    stepInRound: session.stepInRound || 0,
  });

  if (nextTurn.allComplete) {
    return {
      ...session,
      players: updatedPlayers,
      phase: 'draft_complete',
      activePlayerId: null,
      currentRevealPokemon: null,
    };
  }

  return {
    ...session,
    players: updatedPlayers,
    surrenderedPlayerIds: [...(session.surrenderedPlayerIds || []), forfeiter.id],
    cycleRound: nextTurn.cycleRound,
    stepInRound: nextTurn.stepInRound,
    activePlayerId: nextTurn.activePlayerId,
    turnNumber: (session.turnNumber || 1) + 1,
    lastForfeitNotice: `${forfeiter.name || 'Player'} forfeited and left the draft.`,
  };
}

export function recordCompletedLocalDraftHistory(session, outcome = null) {
  if (
    !session ||
    typeof session.id !== 'string' ||
    (session.phase !== 'draft_complete' &&
      session.phase !== 'results' &&
      session.phase !== 'forfeited')
  ) {
    return null;
  }

  const playersSummary = (session.players || []).map((p) => {
    const slots = session.teamsByPlayer?.[p.id] || [];
    return {
      id: p.id,
      name: p.name || 'Trainer',
      isCpu: Boolean(p.isCpu),
      pokemonNames: slots
        .map((s) => s?.pokemon?.display_name || s?.display_name || `#${s.pokemon_id}`)
        .filter(Boolean),
    };
  });

  const existingList = loadLocalDraftHistory();
  const previous = existingList.find((item) => item.id === session.id) || null;
  const p1 = playersSummary[0];
  const p2 = playersSummary[1];
  const defaultTitle = session.vsCpu
    ? `${p1?.name || 'Trainer'} vs ${p2?.name || 'PokéBot'}`
    : `${session.playerCount || playersSummary.length || 2}P Local Pass & Play Draft`;

  const entry = {
    id: session.id,
    source: 'local',
    room_name: previous?.room_name || defaultTitle,
    game_mode: 'draft',
    is_cpu_match: Boolean(session.vsCpu),
    cpu_difficulty: session.vsCpu ? session.cpuDifficulty || 'normal' : null,
    player_count: Number(session.playerCount || playersSummary.length || 2),
    team_size: Number(session.teamSize || 6),
    draft_order: session.draftOrder || 'alternating',
    players: playersSummary,
    winner_name: outcome?.winnerName ?? previous?.winner_name ?? null,
    score_text: outcome?.scoreText ?? previous?.score_text ?? null,
    did_win:
      typeof outcome?.didWin === 'boolean' ? outcome.didWin : previous?.did_win ?? null,
    completion_reason: outcome?.completionReason ?? session.completionReason ?? previous?.completion_reason ?? 'normal',
    forfeited_by_name: outcome?.forfeitedByName ?? session.forfeitedByName ?? previous?.forfeited_by_name ?? null,
    created_at: session.createdAt || previous?.created_at || new Date().toISOString(),
    completed_at: outcome?.completedAt || previous?.completed_at || new Date().toISOString(),
  };

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const nextList = [entry, ...existingList.filter((item) => item.id !== entry.id)].slice(0, 30);
      window.localStorage.setItem(LOCAL_DRAFT_HISTORY_KEY, JSON.stringify(nextList));
    } catch {
      // Ignore storage quota errors
    }
  }

  return entry;
}
