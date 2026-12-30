import { calculateTypeEffectiveness } from '../utils/typeEffectiveness.js';
import {
  assessPokemonForRole,
  getDefaultRolesForTeamSize,
  getRoleLabel,
  normalizeSelectedRoles,
} from '../utils/pokemonRoleRecommendations.js';

/**
 * Canonical Server + Client Room Lifecycle Constants & Helpers.
 * Only genuinely active statuses belong in "Resume Your Active Rooms".
 */
export const ACTIVE_ROOM_STATUSES = Object.freeze([
  'waiting',
  'pre_auction',
  'in_draft',
  'in_auction',
  'in_battle',
]);

export const TERMINAL_ROOM_STATUSES = Object.freeze([
  'completed',
  'closed',
  'cancelled',
  'expired',
  'archived',
]);

export const ACTIVE_STATUS_SET = new Set(ACTIVE_ROOM_STATUSES);
export const TERMINAL_STATUS_SET = new Set(TERMINAL_ROOM_STATUSES);

export function isRoomStatusActive(status) {
  return ACTIVE_STATUS_SET.has(String(status || '').toLowerCase());
}

export function isRoomStatusTerminal(status) {
  return TERMINAL_STATUS_SET.has(String(status || '').toLowerCase());
}

/**
 * Strict defense-in-depth filter ensuring completed/closed/cancelled/expired/archived
 * rooms never appear inside Resume Your Active Rooms.
 */
export function filterActiveRooms(rooms = [], modeFilter = null) {
  if (!Array.isArray(rooms)) return [];
  return rooms.filter((r) => {
    if (!r || !isRoomStatusActive(r.status)) return false;
    if (modeFilter && r.game_mode && r.game_mode !== modeFilter) return false;
    return true;
  });
}

export function filterCompletedRooms(rooms = [], modeFilter = null) {
  if (!Array.isArray(rooms)) return [];
  return rooms.filter((r) => {
    if (!r || !isRoomStatusTerminal(r.status)) return false;
    if (modeFilter && r.game_mode && r.game_mode !== modeFilter) return false;
    return true;
  });
}

export function getRoomStageLabel(room) {
  if (!room) return 'Unknown';
  if (room.stage_label) return room.stage_label;
  switch (room.status) {
    case 'waiting':
      return 'Waiting in Lobby';
    case 'pre_auction':
      return 'Match Setup';
    case 'in_draft':
      return 'Draft in Progress';
    case 'in_auction':
      return 'Auction in Progress';
    case 'in_battle':
      return '6v6 Battle in Progress';
    case 'completed':
      return 'Completed';
    case 'closed':
      return 'Closed by Host';
    case 'cancelled':
      return 'Cancelled';
    case 'expired':
      return 'Expired';
    case 'archived':
      return 'Archived';
    default:
      return String(room.status || '').replace(/_/g, ' ');
  }
}

export function getRoomResumeRoute(room, fallbackMode = 'draft') {
  if (!room) return fallbackMode === 'auction' ? 'auction-hub' : 'draft-hub';
  const mode = room.game_mode || fallbackMode;
  switch (room.status) {
    case 'waiting':
      return mode === 'auction' ? 'lobby' : 'matchup';
    case 'pre_auction':
      return mode === 'auction' ? 'lobby' : 'setup';
    case 'in_auction':
      return 'auction';
    case 'in_draft':
      return 'draft';
    case 'in_battle':
      return 'battle';
    case 'completed':
    case 'closed':
    case 'cancelled':
    case 'expired':
    case 'archived':
      return mode === 'auction' ? 'auction' : 'results';
    default:
      return 'lobby';
  }
}

/**
 * Validated CPU difficulty profiles (server-replicated for Easy / Normal / Hard / Expert).
 */
export const CPU_DIFFICULTIES = Object.freeze(['easy', 'normal', 'hard', 'expert']);

export function normalizeCpuDifficulty(difficulty) {
  const clean = String(difficulty || 'normal').toLowerCase();
  return CPU_DIFFICULTIES.includes(clean) ? clean : 'normal';
}

export function formatCpuTrainerName(difficulty = 'normal') {
  const diff = normalizeCpuDifficulty(difficulty);
  return `PokéBot (${diff.charAt(0).toUpperCase()}${diff.slice(1)})`;
}

/**
 * Score how well a candidate Pokémon fits the configured Battle-Mechanic Role at `slotNumber`.
 */
function scoreSlotFit(pokemon = {}, slotNumber = 1, activeRoles = [], typeMatrix = null) {
  const roleId = activeRoles[Number(slotNumber) - 1] || null;
  if (roleId) {
    return assessPokemonForRole(pokemon, roleId, { typeMatrix }).normalizedScore;
  }
  const stats = pokemon?.pokemon_stats || pokemon?.base_stats || pokemon || {};
  return Number(pokemon?.base_stat_total ?? stats.base_stat_total ?? 0);
}

/**
 * CPU Draft decision engine: evaluates revealed Pokémon BST, configured Battle-Mechanic Roles,
 * existing team type coverage, and remaining skips across Easy / Normal / Hard / Expert.
 */
export function chooseCpuDraftDecision({
  difficulty = 'normal',
  revealedPokemon,
  openSlotNumbers = [1, 2, 3, 4, 5, 6],
  cpuRosterSlots = [],
  selectedRoles = null,
  typeMatrix = null,
  allowPass = true,
  passesRemaining = 0,
}) {
  const diff = normalizeCpuDifficulty(difficulty);
  const bst = Number(revealedPokemon?.base_stat_total ?? revealedPokemon?.total_stats ?? 420);
  const primaryType = String(revealedPokemon?.primary_type || '').toLowerCase();

  const existingPrimaryTypes = new Set(
    (cpuRosterSlots || [])
      .map((s) => String(s?.pokemon?.primary_type || s?.primary_type || '').toLowerCase())
      .filter(Boolean)
  );
  const hasDuplicatePrimaryType = Boolean(primaryType && existingPrimaryTypes.has(primaryType));

  const threshold =
    diff === 'expert' ? 490 : diff === 'hard' ? 455 : diff === 'normal' ? 370 : 0;

  if (allowPass && passesRemaining > 0) {
    if (bst < threshold) {
      return { action: 'skip', reason: `BST ${bst} below ${diff} threshold ${threshold}` };
    }
    if (
      (diff === 'hard' || diff === 'expert') &&
      hasDuplicatePrimaryType &&
      bst < (diff === 'expert' ? 550 : 505)
    ) {
      return {
        action: 'skip',
        reason: `Redundant ${primaryType} typing at BST ${bst} on ${diff} mode`,
      };
    }
  }

  const sortedSlots = [...openSlotNumbers].sort((a, b) => a - b);
  const inferredSize = Math.max(
    sortedSlots[sortedSlots.length - 1] || 1,
    (cpuRosterSlots?.length || 0) + sortedSlots.length,
    1
  );
  const activeRoles =
    Array.isArray(selectedRoles) && selectedRoles.length > 0
      ? normalizeSelectedRoles(selectedRoles, inferredSize)
      : getDefaultRolesForTeamSize(inferredSize);
  let targetSlot = sortedSlots[0] ?? 1;

  if ((diff === 'hard' || diff === 'expert') && sortedSlots.length > 1) {
    targetSlot = sortedSlots.reduce(
      (best, candidate) =>
        scoreSlotFit(revealedPokemon, candidate, activeRoles, typeMatrix) >
        scoreSlotFit(revealedPokemon, best, activeRoles, typeMatrix)
          ? candidate
          : best,
      sortedSlots[0]
    );
  }

  const chosenRoleName = getRoleLabel(activeRoles[targetSlot - 1], targetSlot);

  return {
    action: 'place',
    slotNumber: targetSlot,
    roleId: activeRoles[targetSlot - 1] || null,
    reason: `Placing ${revealedPokemon?.display_name || 'Pokémon'} in ${chosenRoleName} (#${targetSlot}, ${diff})`,
  };
}

/**
 * CPU Auction valuation & max-bid calculator guaranteeing the bot never breaks
 * its minimum reserve needed to finish remaining roster slots.
 */
export function evaluateCpuAuctionBid({
  difficulty = 'normal',
  pokemon,
  wallet,
  lot,
  session,
}) {
  if (!pokemon || !wallet || !lot || !session) {
    return { shouldBid: false, amount: null, reason: 'Missing auction state' };
  }
  if (lot.highest_bidder_is_cpu) {
    return { shouldBid: false, amount: null, reason: 'CPU already highest bidder' };
  }
  const maxRoster = Number(session.max_pokemon_per_player ?? 6);
  const owned = Number(wallet.pokemon_count ?? 0);
  if (owned >= maxRoster) {
    return { shouldBid: false, amount: null, reason: 'CPU roster full' };
  }

  const diff = normalizeCpuDifficulty(difficulty);
  const available = Number(wallet.available_balance ?? 0);
  const remainingSlotsAfterWin = Math.max(0, maxRoster - owned - 1);
  const maxAllowedByReserve = available - remainingSlotsAfterWin;

  const hasAnyBid = Boolean(lot.highest_bidder_id || lot.highest_bidder_is_cpu);
  const nextBid = hasAnyBid
    ? Number(lot.current_bid ?? 0) + Number(session.min_bid_increment ?? 1)
    : Math.max(Number(lot.starting_price ?? 1), Number(session.min_starting_bid ?? 1));

  const bst = Number(pokemon.base_stat_total ?? 400);
  let rawCap = 12;
  if (diff === 'easy') {
    rawCap = Math.max(4, Math.floor(bst / 48));
  } else if (diff === 'expert') {
    rawCap = Math.max(10, Math.floor((bst - 200) / 13));
  } else if (diff === 'hard') {
    rawCap = Math.max(8, Math.floor((bst - 220) / 14));
  } else {
    rawCap = Math.max(6, Math.floor((bst - 260) / 18));
  }

  const valuationCap = Math.min(maxAllowedByReserve, rawCap);
  if (nextBid <= valuationCap && nextBid <= available && nextBid >= 1) {
    return {
      shouldBid: true,
      amount: nextBid,
      valuationCap,
      reason: `${diff} CPU values BST ${bst} up to ${valuationCap} pts`,
    };
  }
  return {
    shouldBid: false,
    amount: null,
    valuationCap,
    reason: `Next bid ${nextBid} exceeds valuation cap ${valuationCap}`,
  };
}

/**
 * Choose CPU opening lead for 6v6 Battle.
 */
export function chooseCpuBattleLead({ difficulty = 'normal', cpuSlots = [] }) {
  const diff = normalizeCpuDifficulty(difficulty);
  const alive = cpuSlots.filter((s) => !s.fainted && (s.current_hp ?? s.max_hp ?? 1) > 0);
  if (alive.length === 0) return 1;
  if (diff === 'easy') return alive[0].slot_number;

  const sorted = [...alive].sort(
    (a, b) => (b.battle_spe ?? b.speed ?? 0) - (a.battle_spe ?? a.speed ?? 0)
  );
  return sorted[0].slot_number;
}

/**
 * Evaluate type multiplier safely whether given typeRows array or matrix object.
 */
function resolveTypeMultiplier(atkType, defTypes = [], typeEffectivenessSource = []) {
  if (!atkType || !Array.isArray(defTypes) || defTypes.length === 0) return 1;
  if (
    !typeEffectivenessSource ||
    (Array.isArray(typeEffectivenessSource) && typeEffectivenessSource.length === 0)
  ) {
    return 1;
  }
  const analysis = calculateTypeEffectiveness(defTypes, typeEffectivenessSource);
  return Number(analysis?.multipliers?.[String(atkType).toLowerCase()] ?? 1);
}

/**
 * Deterministic CPU Battle round decision (`easy`, `normal`, `hard`).
 */
export function chooseCpuBattleAction({
  difficulty = 'normal',
  cpuActiveSlot,
  opponentActiveSlot,
  cpuBenchSlots = [],
  typeEffectiveness = [],
  rng = () => 0.4,
}) {
  const diff = normalizeCpuDifficulty(difficulty);
  if (!cpuActiveSlot) return { actionType: 'move', moveIndex: -1 };

  const oppTypes = [opponentActiveSlot?.primary_type, opponentActiveSlot?.secondary_type].filter(Boolean);
  const cpuTypes = [cpuActiveSlot.primary_type, cpuActiveSlot.secondary_type].filter(Boolean);
  const moves = Array.isArray(cpuActiveSlot.moves) ? cpuActiveSlot.moves : [];

  let bestIndex = -1;
  let bestScore = -1;

  for (let i = 0; i < moves.length; i += 1) {
    const mv = moves[i];
    if (!mv || Number(mv.pp ?? 0) <= 0) continue;

    const moveType = String(mv.type_name || mv.type || 'normal').toLowerCase();
    const eff = resolveTypeMultiplier(moveType, oppTypes, typeEffectiveness);
    const stab = cpuTypes.includes(moveType) ? 1.5 : 1.0;
    const power = Number(mv.power || 0);
    const cat = String(mv.damage_class || 'status').toLowerCase();

    let score = 0;
    if (diff === 'easy') {
      score = eff === 0 ? 0.5 : 10 + i;
    } else if (cat === 'status') {
      const strongStatus = ['will-o-wisp', 'thunder-wave', 'toxic', 'spore', 'swords-dance', 'nasty-plot'].includes(
        String(mv.name || '').toLowerCase()
      );
      score = (diff === 'hard' || diff === 'expert') && !opponentActiveSlot?.status && strongStatus ? 58 : 15;
    } else {
      const atkRatio =
        cat === 'special'
          ? Math.max(0.6, Number(cpuActiveSlot.battle_spa || 80) / Math.max(1, Number(opponentActiveSlot?.battle_spd || 80)))
          : Math.max(0.6, Number(cpuActiveSlot.battle_atk || 80) / Math.max(1, Number(opponentActiveSlot?.battle_def || 80)));
      score = power * stab * eff * atkRatio;
    }

    if (score > bestScore) {
      bestScore = score;
      bestIndex = i;
    }
  }

  if ((diff === 'hard' || diff === 'expert') && bestScore < 45 && cpuBenchSlots.length > 0 && opponentActiveSlot) {
    let bestSwitchSlot = null;
    let bestSwitchRatio = 1.5;

    for (const bench of cpuBenchSlots) {
      if (bench.fainted || (bench.current_hp ?? 1) <= 0 || bench.slot_number === cpuActiveSlot.slot_number) {
        continue;
      }
      const benchTypes = [bench.primary_type, bench.secondary_type].filter(Boolean);
      const offMult = resolveTypeMultiplier(bench.primary_type, oppTypes, typeEffectiveness);
      const defMult = Math.max(0.5, resolveTypeMultiplier(opponentActiveSlot.primary_type, benchTypes, typeEffectiveness));
      const ratio = offMult / defMult;
      if (ratio > bestSwitchRatio && rng() < 0.75) {
        bestSwitchRatio = ratio;
        bestSwitchSlot = bench.slot_number;
      }
    }
    if (bestSwitchSlot !== null) {
      return { actionType: 'switch', switchSlotNumber: bestSwitchSlot };
    }
  }

  return {
    actionType: 'move',
    moveIndex: bestIndex >= 0 ? bestIndex : -1,
  };
}

export function chooseCpuForcedSwitch({
  difficulty = 'normal',
  cpuSlots = [],
  opponentActiveSlot = null,
  typeEffectiveness = [],
}) {
  const diff = normalizeCpuDifficulty(difficulty);
  const alive = cpuSlots.filter((s) => !s.fainted && (s.current_hp ?? 1) > 0);
  if (alive.length === 0) return null;
  if (diff === 'easy') return alive[0].slot_number;

  const oppTypes = [opponentActiveSlot?.primary_type, opponentActiveSlot?.secondary_type].filter(Boolean);
  let bestSlot = alive[0].slot_number;
  let bestScore = -999;
  for (const cand of alive) {
    const eff = resolveTypeMultiplier(cand.primary_type, oppTypes, typeEffectiveness);
    const score = eff * 10 + Number(cand.battle_spe || 60) / 30;
    if (score > bestScore) {
      bestScore = score;
      bestSlot = cand.slot_number;
    }
  }
  return bestSlot;
}
