import {
  buildBattleParticipant,
  createSeededRng,
} from '../battle/battleEngine.js';
import {
  STRUGGLE_FALLBACK_MOVE,
  calculateMoveDamage,
  getTypeMultiplier,
  parseMoveMechanics,
} from '../battle/battleDamageCalculator.js';
import {
  chooseCpuBattleAction,
  chooseCpuForcedSwitch,
  normalizeCpuDifficulty,
} from '../battle/cpuDecisionEngine.js';
import { buildTypeMatrix } from '../utils/typeEffectiveness.js';
import {
  ARENA_2D_WORLD,
  ARENA_TERRAIN_ZONES,
  DEFAULT_ARENA_SPAWNS,
  clampToArenaBounds,
  computeArenaDistance,
  isPointInTallGrass,
} from './arena2dConfig.js';
import { resolveArenaEnvironment } from './arena2dEnvironments.js';
import { resolveMove3DAnimationProfile } from '../three/moveAnimations/MoveAnimationRegistry.js';
import {
  ARENA_MIN_MOVE_ACCURACY,
  computeArena3DMaxHp,
  computeArena3DRealtimeDamage,
  hydrateArena4MoveKit,
} from '../lib/arenaMoveHydrator.ts';
import {
  SQUAD_TACTICAL_DIFFICULTY,
  chooseTacticalForcedSwitchIndex,
  stepSquadTacticalAI,
} from './squadTacticalAI.ts';

export const MOVE_KEY_LABELS = ['I', 'J', 'K', 'L'];

export function getNextSwitchCandidateIndex(state, side) {
  if (!state) return -1;
  const team = side === 'A' ? state.teamA : state.teamB;
  const activeIdx = side === 'A' ? state.activeIndexA : state.activeIndexB;
  if (!Array.isArray(team) || team.length <= 1) return -1;
  for (let offset = 1; offset < team.length; offset += 1) {
    const idx = (activeIdx + offset) % team.length;
    const candidate = team[idx];
    if (candidate && !candidate.fainted && candidate.currentHp > 0) {
      return idx;
    }
  }
  return -1;
}

function classifyMoveDelivery(move) {
  const cat = String(move?.damage_class || 'physical').toLowerCase();
  const slug = String(move?.name || '').toLowerCase();
  if (cat === 'status') return 'status_self';
  if (
    slug.includes('beam') ||
    slug.includes('pulse') ||
    slug.includes('thunder') ||
    slug.includes('psychic') ||
    slug.includes('hyper')
  ) {
    return 'beam';
  }
  if (
    slug.includes('surf') ||
    slug.includes('earthquake') ||
    slug.includes('blizzard') ||
    slug.includes('sludge-wave') ||
    slug.includes('discharge') ||
    slug.includes('dazzling')
  ) {
    return 'aoe_wave';
  }
  if (cat === 'physical' && (move?.makesContact || (move?.power || 0) <= 85)) {
    return 'lunge';
  }
  return 'projectile';
}

function computeMoveCooldownMs(move, speedStat = 80) {
  const power = Number(move?.power || 60);
  const baseMs =
    move?.damage_class === 'status'
      ? 3600
      : power >= 110
        ? 3400
        : power >= 85
          ? 2400
          : move?.priority > 0
            ? 1400
            : 1850;
  const hasteFactor = Math.max(0.65, Math.min(1.15, 1.05 - (Number(speedStat) - 70) * 0.0022));
  return Math.round(baseMs * hasteFactor);
}

/**
 * Validate and apply custom selected moves against a Pokémon's real learned moveset.
 */
export function resolveLegalMovesForUnit(pokemon, customMoves = null) {
  const rawLearned = Array.isArray(pokemon?.pokemon_moves) ? pokemon.pokemon_moves : [];
  const learnedMap = new Map();
  for (const row of rawLearned) {
    const parsed = parseMoveMechanics(row);
    if (parsed.name) {
      learnedMap.set(String(parsed.id ?? parsed.name), parsed);
      learnedMap.set(parsed.name, parsed);
    }
  }

  if (Array.isArray(customMoves) && customMoves.length > 0 && learnedMap.size > 0) {
    const validated = [];
    const seen = new Set();
    for (const cm of customMoves) {
      const keyById = cm?.id != null ? learnedMap.get(String(cm.id)) : null;
      const keyBySlug = cm?.name ? learnedMap.get(String(cm.name).toLowerCase()) : null;
      const match = keyById || keyBySlug;
      if (match && !seen.has(match.name)) {
        seen.add(match.name);
        validated.push({ ...match });
      }
      if (validated.length >= 4) break;
    }
    if (validated.length > 0) return validated;
  }

  return null; // Caller keeps buildBattleParticipant's selectCompetitiveMoveset
}

function buildArenaUnit(entry, idx, side) {
  const p = buildBattleParticipant(entry, idx, side);
  const validatedLearnedCustom = resolveLegalMovesForUnit(entry?.pokemon, entry?.customMoves);
  const hasExplicitCustomWithoutDbMoves =
    !validatedLearnedCustom &&
    Array.isArray(entry?.customMoves) &&
    entry.customMoves.length > 0 &&
    (!Array.isArray(entry?.pokemon?.pokemon_moves) || entry.pokemon.pokemon_moves.length === 0);

  const rawMoves = validatedLearnedCustom
    ? validatedLearnedCustom
    : hasExplicitCustomWithoutDbMoves
      ? entry.customMoves
      : p.moves;

  // Respect an explicit 2–3 move Team Builder subset on a learned DB Pokémon, while ALWAYS
  // guaranteeing a full 4-move I/J/K/L kit for deployed squad/AR/PokéFusion/Struggle Pokémon.
  const preserveExplicitSubset =
    Boolean(validatedLearnedCustom) &&
    validatedLearnedCustom.length >= 2 &&
    validatedLearnedCustom.length < 4;

  const hydratedMoves = preserveExplicitSubset
    ? hydrateArena4MoveKit(entry?.pokemon || p, rawMoves, p.baseBattleStats?.spe).slice(
        0,
        validatedLearnedCustom.length
      )
    : hydrateArena4MoveKit(entry?.pokemon || p, rawMoves, p.baseBattleStats?.spe);

  // Validate selected ability if provided
  if (entry?.selectedAbilityName && Array.isArray(entry?.pokemon?.pokemon_abilities)) {
    const foundAb = entry.pokemon.pokemon_abilities.find(
      (a) => a?.abilities?.name === entry.selectedAbilityName
    );
    if (foundAb?.abilities?.name) {
      p.ability = {
        ...p.ability,
        name: foundAb.abilities.name,
        displayName: foundAb.abilities.display_name || foundAb.abilities.name,
      };
    }
  }

  // Rebalanced Real-Time Arena 3D Max HP (600 – 950 HP for 10–15s TTK per Pokémon)
  const scaledMaxHp = computeArena3DMaxHp(p, entry?.pokemon?.caught_meta);
  p.maxHp = scaledMaxHp;
  p.currentHp = scaledMaxHp;

  const spawn = DEFAULT_ARENA_SPAWNS[side] || { x: 250, y: 290, facing: 'right' };
  p.moves = hydratedMoves.slice(0, 4).map((mv, mIdx) => {
    const animProfile = resolveMove3DAnimationProfile(mv, p);
    return {
      ...mv,
      max_pp: mv.max_pp ?? mv.pp ?? 30,
      delivery: mv.delivery || animProfile.delivery || classifyMoveDelivery(mv),
      animProfile,
      cooldownDurationMs: mv.cooldownDurationMs || computeMoveCooldownMs(mv, p.baseBattleStats?.spe),
      cooldownRemainingMs: 0,
      keyHint: MOVE_KEY_LABELS[mIdx] || String(mIdx + 1),
    };
  });

  p.position = { x: spawn.x, y: spawn.y, facing: spawn.facing };
  p.protectRemainingMs = 0;
  p.protectCooldownMs = 0;
  p.protectRippleMs = 0;
  p.invulnerableRemainingMs = 0;
  p.telegraphMs = 0;
  p.telegraphMoveIndex = -1;
  p.telegraphMoveName = null;
  p.ultCharge = 0;
  p.criticalHits = 0;
  p.superEffectiveHits = 0;
  p.flashTimerMs = 0;
  p.lungeTimerMs = 0;
  p.hitReactionMs = 0;
  p.hitReactionCrit = false;
  p.hitReactionDirX = 0;
  p.hitReactionDirY = 0;
  p.attackAnimType = p.types?.[0] || 'normal';
  p.attackAnimDelivery = 'projectile';
  return p;
}

function toCpuCompatibleSlot(unit) {
  if (!unit) return null;
  return {
    slot_number: unit.slotNumber,
    pokemon_id: unit.pokemonId,
    pokemon_name: unit.displayName,
    primary_type: unit.types?.[0] || 'normal',
    secondary_type: unit.types?.[1] || null,
    current_hp: unit.currentHp,
    max_hp: unit.maxHp,
    status: unit.status,
    fainted: unit.fainted,
    battle_atk: unit.baseBattleStats?.atk ?? 80,
    battle_def: unit.baseBattleStats?.def ?? 80,
    battle_spa: unit.baseBattleStats?.spa ?? 80,
    battle_spd: unit.baseBattleStats?.spd ?? 80,
    battle_spe: unit.baseBattleStats?.spe ?? 80,
    moves: unit.moves,
  };
}

function resolveStoneCollision(x, y, prevPos) {
  let nx = x;
  let ny = y;
  for (const zone of ARENA_TERRAIN_ZONES) {
    if (zone.type !== 'stone_outcrop') continue;
    const minDist = (zone.radius || 34) + 22;
    const dx = nx - zone.x;
    const dy = ny - zone.y;
    const dist = Math.hypot(dx, dy);
    if (dist < minDist) {
      if (dist > 0.001) {
        nx = zone.x + (dx / dist) * minDist;
        ny = zone.y + (dy / dist) * minDist;
      } else {
        nx = prevPos.x;
        ny = prevPos.y;
      }
    }
  }
  return clampToArenaBounds(nx, ny);
}

export function createArena2DBattleState({
  teamA = [],
  teamB = [],
  playerA = { id: 'p1', name: 'Player 1', avatarKey: 'pikachu' },
  playerB = { id: 'p2', name: 'Opponent', avatarKey: 'charizard' },
  arenaKey = 'grass',
  environmentEffectsEnabled = true,
  vsCpu = true,
  cpuDifficulty = 'normal',
  mode = 'quick',
  typeMatrix = [],
  seed = null,
}) {
  const actualSeed = seed || `arena2d-${Date.now()}`;
  const matrix =
    typeMatrix?.matrix instanceof Map
      ? typeMatrix
      : buildTypeMatrix(Array.isArray(typeMatrix) ? typeMatrix : []);
  const typeRows = Array.isArray(typeMatrix) ? typeMatrix : typeMatrix?.rawRows || [];

  const env = resolveArenaEnvironment(arenaKey, actualSeed);
  const unitsA = (teamA || []).map((entry, idx) => buildArenaUnit(entry, idx, 'A'));
  const unitsB = (teamB || []).map((entry, idx) => buildArenaUnit(entry, idx, 'B'));

  if (unitsA.length === 0 || unitsB.length === 0) {
    throw new Error('Both teams require at least 1 Pokémon to enter Pokémon Arena 3D.');
  }

  const resolvedDifficulty =
    String(cpuDifficulty || '').toLowerCase() === SQUAD_TACTICAL_DIFFICULTY
      ? SQUAD_TACTICAL_DIFFICULTY
      : normalizeCpuDifficulty(cpuDifficulty);

  return {
    id: actualSeed,
    mode,
    phase: 'battle', // 'battle' | 'completed'
    paused: false,
    vsCpu: Boolean(vsCpu),
    cpuDifficulty: resolvedDifficulty,
    environment: env,
    environmentEffectsEnabled: Boolean(environmentEffectsEnabled),
    weather: environmentEffectsEnabled ? env.weather : null,
    playerA,
    playerB,
    teamA: unitsA,
    teamB: unitsB,
    activeIndexA: 0,
    activeIndexB: 0,
    switchCooldownMs: { A: 0, B: 0 },
    projectiles: [],
    effects: [],
    popups: [],
    battleLog: [
      {
        id: 'log-0',
        timeSec: 0,
        side: null,
        text: `Battle started on ${env.name}: ${unitsA[0].displayName} vs ${unitsB[0].displayName}!`,
      },
    ],
    elapsedMs: 0,
    statusTickAccumMs: 0,
    cpuThinkAccumMs: 0,
    cpuDodgeTimerMs: 0,
    cpuStrafeDir: 1,
    winnerSide: null,
    winReason: null,
    lastFinisherMeta: null,
    deferRespawnOnFaint: false,
    pendingRespawnSide: null,
    pendingKoEvent: null,
    cameraShakeMs: 0,
    cameraShakeIntensity: 0,
    totalShotsFired: { A: 0, B: 0 },
    totalShotsHit: { A: 0, B: 0 },
    rng: createSeededRng(actualSeed),
    typeMatrix: matrix,
    typeRows,
    nextSeq: 1,
  };
}

export function getActiveArenaUnit(state, side) {
  const team = side === 'A' ? state.teamA : state.teamB;
  const idx = side === 'A' ? state.activeIndexA : state.activeIndexB;
  return team[idx] || null;
}

function pushPopup(state, x, y, text, tone = 'damage') {
  state.popups.push({
    id: `pop-${state.nextSeq++}`,
    x,
    y,
    text,
    tone,
    ttlMs: 950,
  });
}

function pushEffect(
  state,
  x,
  y,
  moveType = 'normal',
  kind = 'burst',
  radius = 44,
  moveProfile = null,
  ttlOverrideMs = null
) {
  const ttl = ttlOverrideMs || Math.max(420, moveProfile?.durationMs || 420);
  state.effects.push({
    id: `fx-${state.nextSeq++}`,
    x,
    y,
    moveType,
    kind,
    radius,
    moveProfile,
    ttlMs: ttl,
    maxTtlMs: ttl,
  });
}

function pushLog(state, side, text) {
  state.battleLog = [
    {
      id: `log-${state.nextSeq++}`,
      timeSec: Math.floor((state.elapsedMs || 0) / 1000),
      side,
      text,
    },
    ...(state.battleLog || []),
  ].slice(0, 60);
}

export function moveArena2DUnit(state, side, dirX = 0, dirY = 0, dtMs = 16) {
  if (!state || state.phase !== 'battle' || state.paused) return state;
  const unit = getActiveArenaUnit(state, side);
  if (!unit || unit.fainted) return state;
  if (unit.status === 'sleep' || unit.status === 'freeze') return state;

  const mag = Math.hypot(dirX, dirY);
  if (mag < 0.001) return state;

  const nxDir = dirX / mag;
  const nyDir = dirY / mag;
  const baseSpe = Number(unit.baseBattleStats?.spe ?? 80);
  const paraMult = unit.status === 'paralysis' ? 0.55 : 1;
  const speedPxPerSec = (140 + baseSpe * 0.85) * paraMult;
  const step = (speedPxPerSec * Math.max(0, dtMs)) / 1000;

  const targetX = unit.position.x + nxDir * step;
  const targetY = unit.position.y + nyDir * step;
  const resolved = resolveStoneCollision(targetX, targetY, unit.position);

  unit.position = {
    x: resolved.x,
    y: resolved.y,
    facing: Math.abs(nxDir) > 0.08 ? (nxDir >= 0 ? 'right' : 'left') : unit.position.facing,
  };
  return state;
}

export function triggerArena2DProtect(state, side) {
  if (!state || state.phase !== 'battle' || state.paused) return { ok: false, reason: 'Battle inactive.' };
  const unit = getActiveArenaUnit(state, side);
  if (!unit || unit.fainted) return { ok: false, reason: 'No active unit.' };
  if (unit.protectCooldownMs > 0) {
    return { ok: false, reason: 'Protect is recharging.' };
  }
  unit.protectRemainingMs = 900;
  unit.protectCooldownMs = 5000;
  pushPopup(state, unit.position.x, unit.position.y - 44, 'PROTECT!', 'guard');
  pushEffect(state, unit.position.x, unit.position.y, 'psychic', 'shield', 52);
  pushLog(state, side, `${unit.displayName} raised a Protect barrier!`);
  return { ok: true };
}

export function switchArena2DPokemon(state, side, targetIndexOrObj) {
  if (!state || state.phase !== 'battle' || state.paused) return { ok: false, reason: 'Battle is not active.' };
  const team = side === 'A' ? state.teamA : state.teamB;
  const currentIdx = side === 'A' ? state.activeIndexA : state.activeIndexB;
  const currentUnit = team[currentIdx];

  const targetIdx =
    targetIndexOrObj && typeof targetIndexOrObj === 'object'
      ? team.findIndex((u) => u.slotNumber === Number(targetIndexOrObj.slotNumber))
      : Number(targetIndexOrObj);
  if (!Number.isInteger(targetIdx) || targetIdx < 0 || targetIdx >= team.length || targetIdx === currentIdx) {
    return { ok: false, reason: 'Choose another squad Pokémon to switch.' };
  }
  const incoming = team[targetIdx];
  if (!incoming || incoming.fainted || incoming.currentHp <= 0) {
    return { ok: false, reason: 'Cannot switch to a fainted Pokémon.' };
  }
  if (!currentUnit?.fainted && (state.switchCooldownMs?.[side] || 0) > 0) {
    return { ok: false, reason: 'Switch is on cooldown.' };
  }

  // Carry forward tactical position cleanly clamped
  const prevPos = currentUnit?.position || DEFAULT_ARENA_SPAWNS[side];
  incoming.position = { ...prevPos };
  incoming.protectRemainingMs = 0;
  incoming.invulnerableRemainingMs = 0;
  incoming.telegraphMs = 0;
  incoming.telegraphMoveIndex = -1;
  incoming.telegraphMoveName = null;

  if (side === 'A') state.activeIndexA = targetIdx;
  else state.activeIndexB = targetIdx;

  state.switchCooldownMs[side] = 2800;
  pushEffect(state, incoming.position.x, incoming.position.y, incoming.types?.[0] || 'normal', 'switch', 54);
  pushPopup(state, incoming.position.x, incoming.position.y - 42, `GO ${incoming.displayName.toUpperCase()}!`, 'info');
  pushLog(state, side, `Switched in ${incoming.displayName}!`);

  // Apply Intimidate on entry cleanly
  const opp = getActiveArenaUnit(state, side === 'A' ? 'B' : 'A');
  if (incoming.ability?.name === 'intimidate' && opp && !opp.fainted) {
    opp.stages.atk = Math.max(-6, (opp.stages.atk || 0) - 1);
    pushPopup(state, opp.position.x, opp.position.y - 46, 'INTIMIDATE -ATK', 'status');
    pushLog(state, side, `${incoming.displayName}'s Intimidate lowered ${opp.displayName}'s Attack!`);
  }

  return { ok: true };
}

function buildKoActorSnapshot(unit, side) {
  if (!unit) return null;
  return {
    side,
    slotNumber: unit.slotNumber,
    displayName: unit.displayName || 'Pokémon',
    pokemonId: Number(unit.pokemonId || unit.species_id || unit.id || 25),
    baseSpeciesId: unit.baseSpeciesId || unit.species_id || null,
    primaryType: unit.types?.[0] || 'normal',
    position: {
      x: Number(unit.position?.x ?? (side === 'A' ? 260 : 740)),
      y: Number(unit.position?.y ?? 290),
    },
  };
}

function handleUnitFaintAndAdvance(state, faintedSide, attackerUnit = null, finishingMove = null) {
  const team = faintedSide === 'A' ? state.teamA : state.teamB;
  const fainted = getActiveArenaUnit(state, faintedSide);
  if (!fainted || fainted.fainted) return;

  fainted.fainted = true;
  fainted.currentHp = 0;
  if (attackerUnit) attackerUnit.kos += 1;

  const winnerSide = faintedSide === 'A' ? 'B' : 'A';
  const activeWinner = attackerUnit || getActiveArenaUnit(state, winnerSide);
  const finishingMoveName = finishingMove?.display_name || finishingMove?.name || null;
  const finishingMoveType = String(
    finishingMove?.type_name || finishingMove?.type || activeWinner?.types?.[0] || 'normal'
  ).toLowerCase();

  pushPopup(state, fainted.position.x, fainted.position.y - 44, `${fainted.displayName} FAINTED!`, 'faint');
  pushEffect(state, fainted.position.x, fainted.position.y, finishingMoveType || 'ghost', 'faint', 64);
  pushLog(state, faintedSide, `${fainted.displayName} fainted!`);

  const nextAliveIdx = team.findIndex((u) => !u.fainted && u.currentHp > 0);
  const koId = `${faintedSide}:${fainted.slotNumber}:${fainted.pokemonId}:${Math.round(state.elapsedMs || 0)}`;
  const winnerSnap = buildKoActorSnapshot(activeWinner, winnerSide);
  const loserSnap = buildKoActorSnapshot(fainted, faintedSide);

  if (nextAliveIdx < 0) {
    state.phase = 'completed';
    state.winnerSide = winnerSide;
    state.winReason = 'knockout';
    state.pendingRespawnSide = null;
    state.lastFinisherMeta = {
      finishingMoveName,
      finishingMoveType,
      finishingAttackerName: winnerSnap?.displayName || null,
      finishingAttackerId: winnerSnap?.pokemonId || null,
      finishingDefenderName: loserSnap?.displayName || null,
      finishingDefenderId: loserSnap?.pokemonId || null,
    };
    state.pendingKoEvent = {
      koId,
      faintedSide,
      winnerSide,
      isMatchEnd: true,
      finishingMoveName,
      finishingMoveType,
      winner: winnerSnap,
      loser: loserSnap,
      impactPos: { x: fainted.position.x, y: fainted.position.y },
    };
    pushLog(
      state,
      state.winnerSide,
      `${state.winnerSide === 'A' ? state.playerA.name : state.playerB.name} wins the battle!`
    );
    return;
  }

  // Record cinematic KO event for live 3D arena
  state.pendingKoEvent = {
    koId,
    faintedSide,
    winnerSide,
    isMatchEnd: false,
    finishingMoveName,
    finishingMoveType,
    winner: winnerSnap,
    loser: loserSnap,
    impactPos: { x: fainted.position.x, y: fainted.position.y },
  };

  // In live 3D Arena with cinematic KO finisher enabled, hold the fainted unit on stage
  // during the ~2.2s slow-mo + recall vortex, then call deployPendingArenaReplacement(state).
  if (state.deferRespawnOnFaint) {
    state.pendingRespawnSide = faintedSide;
    return;
  }

  deployNextUnitForSide(state, faintedSide);
}

function deployNextUnitForSide(state, faintedSide) {
  const team = faintedSide === 'A' ? state.teamA : state.teamB;
  const nextAliveIdx = team.findIndex((u) => !u.fainted && u.currentHp > 0);
  if (nextAliveIdx < 0) return false;

  // Deploy next healthy teammate
  let chosenIdx = nextAliveIdx;
  if (faintedSide === 'B' && state.vsCpu) {
    const opp = getActiveArenaUnit(state, 'A');
    if (state.cpuDifficulty === SQUAD_TACTICAL_DIFFICULTY) {
      const tacticalIdx = chooseTacticalForcedSwitchIndex({
        teamB: team,
        opp,
        typeMatrix: state.typeMatrix,
      });
      if (tacticalIdx >= 0) chosenIdx = tacticalIdx;
    } else {
      const chosenSlot = chooseCpuForcedSwitch({
        difficulty: state.cpuDifficulty,
        cpuSlots: team.map(toCpuCompatibleSlot),
        opponentActiveSlot: toCpuCompatibleSlot(opp),
        typeEffectiveness: state.typeRows,
      });
      const matchIdx = team.findIndex((u) => u.slotNumber === chosenSlot && !u.fainted);
      if (matchIdx >= 0) chosenIdx = matchIdx;
    }
  }

  const nextUnit = team[chosenIdx];
  const spawn = DEFAULT_ARENA_SPAWNS[faintedSide];
  nextUnit.position = { ...spawn };
  // Fair 1.0s spawn invulnerability for both Player & CPU on new send-out
  nextUnit.invulnerableRemainingMs = 1000;
  nextUnit.protectRemainingMs = 0;
  nextUnit.telegraphMs = 0;
  nextUnit.telegraphMoveIndex = -1;
  nextUnit.telegraphMoveName = null;
  if (faintedSide === 'A') state.activeIndexA = chosenIdx;
  else state.activeIndexB = chosenIdx;

  pushEffect(state, nextUnit.position.x, nextUnit.position.y, nextUnit.types?.[0] || 'normal', 'switch', 50);
  pushPopup(state, nextUnit.position.x, nextUnit.position.y - 42, `GO ${nextUnit.displayName.toUpperCase()}!`, 'info');
  pushLog(state, faintedSide, `${nextUnit.displayName} entered the arena!`);
  return true;
}

/**
 * Deploys the deferred replacement Pokémon once the mid-squad KO recall vortex finishes or is skipped.
 */
export function deployPendingArenaReplacement(state) {
  if (!state || !state.pendingRespawnSide) return false;
  const side = state.pendingRespawnSide;
  state.pendingRespawnSide = null;
  return deployNextUnitForSide(state, side);
}

function applyDirectHitDamage(state, { attacker, attackerSide, defender, defenderSide, move }) {
  if (!attacker || !defender || defender.fainted) return;

  if (defender.protectRemainingMs > 0 && move.damage_class !== 'status') {
    defender.protectRippleMs = 360;
    pushPopup(state, defender.position.x, defender.position.y - 46, 'PROTECTED!', 'guard');
    pushEffect(state, defender.position.x, defender.position.y, 'psychic', 'shield', 50);
    pushLog(state, defenderSide, `${defender.displayName} blocked ${move.display_name}!`);
    return;
  }

  // Short 150ms invulnerability frames (i-frames) prevent stacked hit overlap without stalling damage
  if ((defender.invulnerableRemainingMs || 0) > 0 && defender.currentHp > 1) {
    return;
  }

  // Reliable Arena 3D accuracy (92%+ base floor); [H] PROTECT and WASD dodging are primary evasion
  const inGrass = isPointInTallGrass(defender.position);
  const rawAcc = move.accuracy == null ? 100 : Number(move.accuracy);
  const baseAcc = Math.max(ARENA_MIN_MOVE_ACCURACY, Math.min(100, Number.isFinite(rawAcc) ? rawAcc : 100));
  const noGuard = attacker.ability?.name === 'no-guard' || defender.ability?.name === 'no-guard';
  const hitChance = noGuard ? 1 : Math.max(0.9, Math.min(1, (baseAcc / 100) * (inGrass ? 0.96 : 1)));
  if (state.rng() > hitChance) {
    pushPopup(state, defender.position.x, defender.position.y - 40, inGrass ? 'GRASS DODGE!' : 'MISSED!', 'miss');
    pushLog(state, attackerSide, `${attacker.displayName}'s ${move.display_name} missed!`);
    return;
  }

  const res = calculateMoveDamage({
    attacker,
    defender,
    move,
    typeMatrix: state.typeMatrix,
    weather: state.weather,
    weatherNegated: false,
    rng: state.rng,
  });

  if (res.immuneByAbility || res.effectiveness === 0) {
    pushPopup(state, defender.position.x, defender.position.y - 42, 'NO EFFECT!', 'miss');
    pushLog(
      state,
      attackerSide,
      `${move.display_name} had no effect on ${defender.displayName}!`
    );
    return;
  }

  // Balanced Real-Time Arena 3D Damage (60–95 DPS, clamped type mults, 16%/25% anti-burst caps)
  const hasTerrainBoost = Boolean(
    state.environmentEffectsEnabled &&
      state.environment?.terrainBoostType &&
      move.type_name === state.environment.terrainBoostType
  );
  const rtCalc = computeArena3DRealtimeDamage({
    attacker,
    defender,
    move,
    slotIndex: move.slotIndex ?? 0,
    rawEffectiveness: res.effectiveness,
    isCrit: res.isCrit,
    terrainBoost: hasTerrainBoost,
    variance: 0.92 + state.rng() * 0.16,
  });
  const finalDmg = rtCalc.damage;

  const dealt = Math.min(defender.currentHp, finalDmg);
  defender.currentHp = Math.max(0, defender.currentHp - dealt);
  defender.invulnerableRemainingMs = 150; // Crisp 150ms i-frame window
  defender.flashTimerMs = 260;
  defender.hitReactionMs = res.isCrit ? 380 : 280;
  defender.hitReactionCrit = Boolean(res.isCrit);
  attacker.damageDealt += dealt;
  defender.damageTaken += dealt;
  state.totalShotsHit[attackerSide] += 1;

  // Ult charge popup matching video feedback ("ULT +20")
  attacker.ultCharge = Math.min(100, (attacker.ultCharge || 0) + 20);
  if (res.isCrit) attacker.criticalHits += 1;
  if (res.effectiveness >= 2) attacker.superEffectiveHits += 1;
  if (res.isCrit || res.effectiveness >= 2) {
    state.cameraShakeMs = res.isCrit ? 260 : 170;
    state.cameraShakeIntensity = res.isCrit ? 7 : 4;
  }

  // Knockback nudge
  const dx = defender.position.x - attacker.position.x;
  const dy = defender.position.y - attacker.position.y;
  const dist = Math.max(1, Math.hypot(dx, dy));
  defender.hitReactionDirX = dx / dist;
  defender.hitReactionDirY = dy / dist;
  const nudged = resolveStoneCollision(
    defender.position.x + (dx / dist) * 24,
    defender.position.y + (dy / dist) * 24,
    defender.position
  );
  defender.position = { ...defender.position, ...nudged };

  // Popups & VFX
  pushEffect(state, defender.position.x, defender.position.y, move.type_name, 'impact', 52);
  pushPopup(
    state,
    defender.position.x,
    defender.position.y - 38,
    `-${dealt}`,
    res.effectiveness >= 2 ? 'super' : res.effectiveness < 1 ? 'resist' : 'damage'
  );
  if (res.effectiveness >= 2) {
    pushPopup(state, defender.position.x, defender.position.y - 62, 'SUPER EFFECTIVE!', 'super');
  } else if (res.effectiveness < 1) {
    pushPopup(state, defender.position.x, defender.position.y - 60, 'NOT VERY EFFECTIVE...', 'resist');
  }
  if (res.isCrit) {
    pushPopup(state, defender.position.x + 28, defender.position.y - 52, 'CRITICAL HIT!', 'crit');
  }
  pushPopup(state, attacker.position.x, attacker.position.y - 46, 'ULT +20', 'ult');

  // Secondary status effect
  if (defender.currentHp > 0 && move.secondaryStatus && move.secondaryChance > 0) {
    if (!defender.status && state.rng() < move.secondaryChance / 100) {
      defender.status = move.secondaryStatus;
      pushPopup(state, defender.position.x, defender.position.y - 74, move.secondaryStatus.toUpperCase(), 'status');
      pushLog(state, attackerSide, `${defender.displayName} suffered ${move.secondaryStatus}!`);
    }
  }

  // Drain / Recoil
  if (move.drainFraction > 0 && dealt > 0 && attacker.currentHp > 0) {
    const healed = Math.min(attacker.maxHp - attacker.currentHp, Math.max(1, Math.floor(dealt * move.drainFraction)));
    attacker.currentHp += healed;
    if (healed > 0) pushPopup(state, attacker.position.x, attacker.position.y - 38, `+${healed} HP`, 'heal');
  }
  if (move.recoilFraction > 0 && dealt > 0 && attacker.currentHp > 0) {
    const recoil = Math.min(attacker.currentHp, Math.max(1, Math.floor(dealt * move.recoilFraction)));
    attacker.currentHp -= recoil;
  }

  pushLog(
    state,
    attackerSide,
    `${attacker.displayName} hit ${defender.displayName} with ${move.display_name} for ${dealt} dmg!`
  );

  if (defender.currentHp <= 0) {
    handleUnitFaintAndAdvance(state, defenderSide, attacker, move);
  }
}

export function fireArena2DMove(state, side, moveIndex, targetPosOverride = null) {
  if (!state || state.phase !== 'battle' || state.paused) {
    return { ok: false, reason: 'Battle is not running.' };
  }
  const attacker = getActiveArenaUnit(state, side);
  const defenderSide = side === 'A' ? 'B' : 'A';
  const defender = getActiveArenaUnit(state, defenderSide);
  if (!attacker || attacker.fainted || !defender || defender.fainted) {
    return { ok: false, reason: 'Active Pokémon unavailable.' };
  }

  if (attacker.status === 'sleep') {
    pushPopup(state, attacker.position.x, attacker.position.y - 40, 'ASLEEP!', 'status');
    return { ok: false, reason: `${attacker.displayName} is asleep.` };
  }
  if (attacker.status === 'freeze') {
    pushPopup(state, attacker.position.x, attacker.position.y - 40, 'FROZEN!', 'status');
    return { ok: false, reason: `${attacker.displayName} is frozen solid.` };
  }

  let move = attacker.moves?.[moveIndex];
  if (!move) return { ok: false, reason: 'Invalid move slot.' };
  const allMovesOutOfPp = (attacker.moves || []).every((m) => (m?.pp ?? 0) <= 0);
  if ((move.pp ?? 0) <= 0) {
    if (allMovesOutOfPp) {
      // Fair Struggle fallback when all 4 moves are out of PP (same for Player & CPU)
      move = {
        ...STRUGGLE_FALLBACK_MOVE,
        slotIndex: moveIndex,
        delivery: 'lunge',
        cooldownDurationMs: 1600,
        isFallbackMove: true,
      };
    } else {
      return { ok: false, reason: `${move.display_name} has no PP left.` };
    }
  }
  if ((attacker.moves?.[moveIndex]?.cooldownRemainingMs ?? 0) > 0) {
    return { ok: false, reason: `${move.display_name} is cooling down.` };
  }

  // Consume PP & start cooldown
  if (!move.isFallbackMove) move.pp = Math.max(0, move.pp - 1);
  if (attacker.moves?.[moveIndex]) {
    attacker.moves[moveIndex].cooldownRemainingMs = move.cooldownDurationMs || 2200;
  }
  attacker.movesUsedSet?.add(move.display_name);
  const animProfile = move.animProfile || resolveMove3DAnimationProfile(move, attacker);
  attacker.lungeTimerMs = Math.max(240, Math.min(480, animProfile.durationMs || 240));
  attacker.attackAnimType = move.type_name || 'normal';
  attacker.attackAnimDelivery = move.delivery || animProfile.delivery || 'projectile';
  attacker.attackAnimProfile = animProfile;
  state.totalShotsFired[side] += 1;

  // Status Move Execution
  if (move.damage_class === 'status') {
    if (move.healFraction > 0) {
      const healAmt = Math.min(attacker.maxHp - attacker.currentHp, Math.max(1, Math.floor(attacker.maxHp * move.healFraction)));
      attacker.currentHp += healAmt;
      pushEffect(state, attacker.position.x, attacker.position.y, 'grass', 'heal', 54, animProfile);
      pushPopup(state, attacker.position.x, attacker.position.y - 44, `+${healAmt} HP`, 'heal');
      pushLog(state, side, `${attacker.displayName} restored ${healAmt} HP with ${move.display_name}!`);
      return { ok: true, kind: 'status', animProfile };
    }
    if (move.statBoostSelf) {
      for (const [k, delta] of Object.entries(move.statBoostSelf)) {
        if (k in attacker.stages) {
          attacker.stages[k] = Math.max(-6, Math.min(6, attacker.stages[k] + delta));
        }
      }
      pushEffect(state, attacker.position.x, attacker.position.y, move.type_name, animProfile.pattern || 'burst', 56, animProfile);
      pushPopup(state, attacker.position.x, attacker.position.y - 44, `${move.display_name.toUpperCase()}!`, 'ult');
      pushLog(state, side, `${attacker.displayName} boosted stats with ${move.display_name}!`);
      return { ok: true, kind: 'status', animProfile };
    }
    // Status affliction wave projectile
    const tx = targetPosOverride?.x ?? defender.position.x;
    const ty = targetPosOverride?.y ?? defender.position.y;
    const dx = tx - attacker.position.x;
    const dy = ty - attacker.position.y;
    const dist = Math.max(1, Math.hypot(dx, dy));
    const speed = 520;
    state.projectiles.push({
      id: `proj-${state.nextSeq++}`,
      ownerSide: side,
      moveIndex,
      move,
      moveProfile: animProfile,
      x: attacker.position.x,
      y: attacker.position.y,
      vx: (dx / dist) * speed,
      vy: (dy / dist) * speed,
      radius: 22,
      traveledPx: 0,
      maxRangePx: 720,
      isStatusProjectile: true,
    });
    pushLog(state, side, `${attacker.displayName} launched ${move.display_name}!`);
    return { ok: true, kind: 'status_projectile', animProfile };
  }

  // Damaging Attack Execution (Aim vector toward opponent / cursor)
  const tx = targetPosOverride?.x ?? defender.position.x;
  const ty = targetPosOverride?.y ?? defender.position.y;
  const dx = tx - attacker.position.x;
  const dy = ty - attacker.position.y;
  const dist = Math.max(1, Math.hypot(dx, dy));
  attacker.position.facing = dx >= 0 ? 'right' : 'left';

  if (move.delivery === 'ground_quake') {
    pushEffect(state, attacker.position.x, attacker.position.y, move.type_name, animProfile.pattern, 165, animProfile);
    pushEffect(state, defender.position.x, defender.position.y, move.type_name, animProfile.pattern, 125, animProfile);
    state.cameraShakeMs = 520;
    state.cameraShakeIntensity = 7;
    if (dist <= 640) {
      applyDirectHitDamage(state, { attacker, attackerSide: side, defender, defenderSide, move });
    }
    return { ok: true, kind: 'ground_quake', animProfile };
  }

  if (
    (move.delivery === 'sky_strike' ||
      move.delivery === 'ground_erupt' ||
      move.delivery === 'aoe_vortex' ||
      move.delivery === 'burrow_strike') &&
    dist <= 620
  ) {
    pushEffect(state, defender.position.x, defender.position.y, move.type_name, animProfile.pattern, 96, animProfile);
    applyDirectHitDamage(state, { attacker, attackerSide: side, defender, defenderSide, move });
    return { ok: true, kind: move.delivery, animProfile };
  }

  if (move.delivery === 'aoe_wave' && dist <= 385) {
    pushEffect(state, attacker.position.x, attacker.position.y, move.type_name, animProfile.pattern || 'wave', 165, animProfile);
    applyDirectHitDamage(state, { attacker, attackerSide: side, defender, defenderSide, move });
    return { ok: true, kind: 'aoe_wave', animProfile };
  }

  if ((move.delivery === 'lunge' || move.delivery === 'whip') && dist <= 225) {
    pushEffect(state, defender.position.x, defender.position.y, move.type_name, animProfile.pattern || 'slash', 72, animProfile);
    applyDirectHitDamage(state, { attacker, attackerSide: side, defender, defenderSide, move });
    return { ok: true, kind: move.delivery, animProfile };
  }

  // Spawn snappy, mildly homing real-time 3D projectile / beam across the arena
  const projSpeed = move.delivery === 'beam' ? 840 : move.delivery === 'lunge' ? 740 : 620;
  state.projectiles.push({
    id: `proj-${state.nextSeq++}`,
    ownerSide: side,
    moveIndex,
    move,
    moveProfile: animProfile,
    x: attacker.position.x + (dx / dist) * 28,
    y: attacker.position.y + (dy / dist) * 28,
    vx: (dx / dist) * projSpeed,
    vy: (dy / dist) * projSpeed,
    speed: projSpeed,
    homingRate: move.delivery === 'beam' ? 1.8 : 2.6,
    radius: move.delivery === 'beam' ? 28 : 22,
    traveledPx: 0,
    maxRangePx: move.delivery === 'lunge' ? 320 : 920,
    isStatusProjectile: false,
  });

  return { ok: true, kind: move.delivery, animProfile };
}

function stepCpuArena2DAI(state, dtMs) {
  if (!state.vsCpu || state.phase !== 'battle') return;

  // Squad Challenge mode uses the Tough & Fair tactical AI (zero cheating)
  if (state.cpuDifficulty === SQUAD_TACTICAL_DIFFICULTY) {
    stepSquadTacticalAI(state, dtMs, {
      getActiveUnit: getActiveArenaUnit,
      moveUnit: moveArena2DUnit,
      fireMove: fireArena2DMove,
      triggerProtect: triggerArena2DProtect,
      switchUnit: switchArena2DPokemon,
      pushPopup,
      pushEffect,
    });
    return;
  }

  const cpu = getActiveArenaUnit(state, 'B');
  const opp = getActiveArenaUnit(state, 'A');
  if (!cpu || cpu.fainted || !opp || opp.fainted) return;

  const diff = state.cpuDifficulty;
  const dist = computeArenaDistance(cpu.position, opp.position);

  // 1. Movement & Projectile Evasion (Hard/Expert actively dodge!)
  let moveX = 0;
  let moveY = 0;
  const incoming = state.projectiles.find(
    (p) => p.ownerSide === 'A' && computeArenaDistance(p, cpu.position) < (diff === 'expert' ? 220 : 155)
  );

  if (incoming && (diff === 'hard' || diff === 'expert')) {
    // Orthogonal dodge away from incoming projectile line
    const pMag = Math.max(1, Math.hypot(incoming.vx, incoming.vy));
    moveX = (-incoming.vy / pMag) * state.cpuStrafeDir;
    moveY = (incoming.vx / pMag) * state.cpuStrafeDir;
    if (diff === 'expert' && computeArenaDistance(incoming, cpu.position) < 95 && cpu.protectCooldownMs <= 0) {
      triggerArena2DProtect(state, 'B');
    }
  } else {
    // Maintain smart combat spacing
    const idealMin = diff === 'easy' ? 140 : 175;
    const idealMax = diff === 'expert' ? 320 : 280;
    const dx = opp.position.x - cpu.position.x;
    const dy = opp.position.y - cpu.position.y;
    const d = Math.max(1, Math.hypot(dx, dy));
    if (dist > idealMax) {
      moveX = dx / d;
      moveY = dy / d;
    } else if (dist < idealMin) {
      moveX = -dx / d;
      moveY = -dy / d;
    } else if (diff !== 'easy') {
      moveX = (-dy / d) * state.cpuStrafeDir * 0.7;
      moveY = (dx / d) * state.cpuStrafeDir * 0.7;
    }
  }

  state.cpuDodgeTimerMs += dtMs;
  if (state.cpuDodgeTimerMs > 1800) {
    state.cpuDodgeTimerMs = 0;
    if (state.rng() < 0.5) state.cpuStrafeDir *= -1;
  }

  moveArena2DUnit(state, 'B', moveX * (diff === 'easy' ? 0.65 : 1), moveY * (diff === 'easy' ? 0.65 : 1), dtMs);

  // If Rival is finishing a 0.35s heavy attack telegraph, hold movement slightly & fire on completion
  if ((cpu.telegraphMs || 0) > 0) {
    cpu.telegraphMs = Math.max(0, cpu.telegraphMs - dtMs);
    if (cpu.telegraphMs === 0 && cpu.telegraphMoveIndex >= 0) {
      const idxToFire = cpu.telegraphMoveIndex;
      cpu.telegraphMoveIndex = -1;
      cpu.telegraphMoveName = null;
      fireArena2DMove(state, 'B', idxToFire);
    }
    return;
  }

  // 2. Active Rival AI decision cadence (1.3s – 2.0s) with 0.35s heavy telegraphs
  const thinkInterval =
    diff === 'easy' ? 2000 : diff === 'normal' ? 1700 : diff === 'hard' ? 1480 : 1300;
  state.cpuThinkAccumMs += dtMs;
  if (state.cpuThinkAccumMs < thinkInterval) return;
  state.cpuThinkAccumMs = 0;

  const usableReadyIndices = cpu.moves
    .map((m, idx) => ({ m, idx }))
    .filter(({ m }) => (m.pp ?? 0) > 0 && (m.cooldownRemainingMs ?? 0) <= 0);

  if (usableReadyIndices.length === 0) return;

  const decision = chooseCpuBattleAction({
    difficulty: diff,
    cpuActiveSlot: toCpuCompatibleSlot(cpu),
    opponentActiveSlot: toCpuCompatibleSlot(opp),
    cpuBenchSlots: state.teamB.map(toCpuCompatibleSlot),
    typeEffectiveness: state.typeRows,
    rng: state.rng,
  });

  if (decision.actionType === 'switch' && decision.switchSlotNumber != null && state.switchCooldownMs.B <= 0) {
    switchArena2DPokemon(state, 'B', { slotNumber: decision.switchSlotNumber });
    return;
  }

  const preferredReady = usableReadyIndices.find((x) => x.idx === decision.moveIndex);
  const chosen = preferredReady || usableReadyIndices[0];

  // 0.35s telegraph warning before firing heavy [K] (idx 2) or [L] (idx 3) attacks
  if (chosen.idx >= 2) {
    cpu.telegraphMs = 350;
    cpu.telegraphMoveIndex = chosen.idx;
    cpu.telegraphMoveName = chosen.m.display_name;
    pushPopup(
      state,
      cpu.position.x,
      cpu.position.y - 54,
      `⚠ ${String(chosen.m.display_name || 'HEAVY').toUpperCase()}!`,
      'crit'
    );
    pushEffect(state, cpu.position.x, cpu.position.y, chosen.m.type_name || 'fire', 'burst', 58, null, 350);
    return;
  }

  fireArena2DMove(state, 'B', chosen.idx);
}

/**
 * Advance the entire Arena 3D real-time state by `dtMs`.
 */
export function stepArena2DBattle(state, dtMs = 16, inputs = {}) {
  if (!state || state.phase !== 'battle' || state.paused) return state;
  const safeDt = Math.min(80, Math.max(1, Number(dtMs) || 16));
  state.elapsedMs += safeDt;

  // Player A continuous movement
  if (inputs?.moveA && (inputs.moveA.x !== 0 || inputs.moveA.y !== 0)) {
    moveArena2DUnit(state, 'A', inputs.moveA.x, inputs.moveA.y, safeDt);
  }
  if (!state.vsCpu && inputs?.moveB && (inputs.moveB.x !== 0 || inputs.moveB.y !== 0)) {
    moveArena2DUnit(state, 'B', inputs.moveB.x, inputs.moveB.y, safeDt);
  }

  // Cooldowns & temporary timers
  state.switchCooldownMs.A = Math.max(0, state.switchCooldownMs.A - safeDt);
  state.switchCooldownMs.B = Math.max(0, state.switchCooldownMs.B - safeDt);
  state.cameraShakeMs = Math.max(0, (state.cameraShakeMs || 0) - safeDt);

  for (const unit of [getActiveArenaUnit(state, 'A'), getActiveArenaUnit(state, 'B')]) {
    if (!unit) continue;
    unit.protectRemainingMs = Math.max(0, (unit.protectRemainingMs || 0) - safeDt);
    unit.protectCooldownMs = Math.max(0, (unit.protectCooldownMs || 0) - safeDt);
    unit.protectRippleMs = Math.max(0, (unit.protectRippleMs || 0) - safeDt);
    unit.invulnerableRemainingMs = Math.max(0, (unit.invulnerableRemainingMs || 0) - safeDt);
    unit.flashTimerMs = Math.max(0, (unit.flashTimerMs || 0) - safeDt);
    unit.lungeTimerMs = Math.max(0, (unit.lungeTimerMs || 0) - safeDt);
    unit.hitReactionMs = Math.max(0, (unit.hitReactionMs || 0) - safeDt);
    for (const mv of unit.moves || []) {
      mv.cooldownRemainingMs = Math.max(0, (mv.cooldownRemainingMs || 0) - safeDt);
    }
  }

  // Status & Environmental ticks every 3.8s
  state.statusTickAccumMs += safeDt;
  if (state.statusTickAccumMs >= 3800) {
    state.statusTickAccumMs = 0;
    for (const side of ['A', 'B']) {
      const unit = getActiveArenaUnit(state, side);
      if (!unit || unit.fainted) continue;

      if (unit.status === 'burn' || unit.status === 'poison') {
        const chip = Math.min(unit.currentHp, Math.max(1, Math.floor(unit.maxHp / (unit.status === 'burn' ? 16 : 8))));
        unit.currentHp -= chip;
        pushPopup(state, unit.position.x, unit.position.y - 36, `-${chip} ${unit.status.toUpperCase()}`, 'status');
        if (unit.currentHp <= 0) {
          handleUnitFaintAndAdvance(state, side, null, {
            display_name: unit.status === 'burn' ? 'Burn' : 'Poison',
            type_name: unit.status === 'burn' ? 'fire' : 'poison',
          });
        }
      } else if (unit.status === 'sleep' || unit.status === 'freeze') {
        if (state.rng() < 0.45) {
          const prev = unit.status;
          unit.status = null;
          pushPopup(state, unit.position.x, unit.position.y - 38, prev === 'sleep' ? 'WOKE UP!' : 'THAWED!', 'info');
        }
      }

      if (
        !unit.fainted &&
        state.environmentEffectsEnabled &&
        state.environment?.key === 'grass' &&
        unit.currentHp < unit.maxHp
      ) {
        const heal = Math.min(unit.maxHp - unit.currentHp, Math.max(1, Math.floor(unit.maxHp / 24)));
        unit.currentHp += heal;
      }
    }
  }

  // CPU tactical loop
  stepCpuArena2DAI(state, safeDt);

  // Move & resolve projectiles (with gentle tracking/homing & snappy hitboxes)
  const survivingProjectiles = [];
  for (const proj of state.projectiles) {
    if (proj.isLethalFreeze) {
      survivingProjectiles.push(proj);
      continue;
    }
    const targetSide = proj.ownerSide === 'A' ? 'B' : 'A';
    const target = getActiveArenaUnit(state, targetSide);
    const attacker = getActiveArenaUnit(state, proj.ownerSide);

    // Gentle homing turn toward live opponent so standard shots feel responsive while WASD dodges still work
    if (target && !target.fainted && (proj.homingRate || 0) > 0) {
      const toDx = target.position.x - proj.x;
      const toDy = target.position.y - proj.y;
      const toDist = Math.hypot(toDx, toDy);
      if (toDist > 12 && toDist < 520) {
        const curSpeed = proj.speed || Math.max(1, Math.hypot(proj.vx, proj.vy));
        const curAngle = Math.atan2(proj.vy, proj.vx);
        const desiredAngle = Math.atan2(toDy, toDx);
        let angleDiff = desiredAngle - curAngle;
        while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
        while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
        const maxTurn = (proj.homingRate * safeDt) / 1000;
        const nextAngle = curAngle + Math.max(-maxTurn, Math.min(maxTurn, angleDiff));
        proj.vx = Math.cos(nextAngle) * curSpeed;
        proj.vy = Math.sin(nextAngle) * curSpeed;
      }
    }

    const stepX = (proj.vx * safeDt) / 1000;
    const stepY = (proj.vy * safeDt) / 1000;
    proj.x += stepX;
    proj.y += stepY;
    proj.traveledPx += Math.hypot(stepX, stepY);

    if (
      proj.traveledPx > proj.maxRangePx ||
      proj.x < 10 ||
      proj.x > ARENA_2D_WORLD.width - 10 ||
      proj.y < 10 ||
      proj.y > ARENA_2D_WORLD.height - 10
    ) {
      continue;
    }

    // Blocked by stone outcrop cover
    const hitStone = ARENA_TERRAIN_ZONES.some(
      (z) => z.type === 'stone_outcrop' && computeArenaDistance(proj, z) <= (z.radius || 34)
    );
    if (hitStone) {
      pushEffect(state, proj.x, proj.y, proj.move.type_name, 'burst', 26);
      continue;
    }

    const hitRadius = 46 + (proj.radius || 20) * 0.55;
    if (target && !target.fainted && computeArenaDistance(proj, target.position) <= hitRadius) {
      if (proj.isStatusProjectile) {
        if (target.protectRemainingMs > 0) {
          pushPopup(state, target.position.x, target.position.y - 42, 'PROTECTED!', 'guard');
        } else if (!target.status && proj.move.statusInflict) {
          target.status = proj.move.statusInflict;
          pushPopup(state, target.position.x, target.position.y - 42, proj.move.statusInflict.toUpperCase(), 'status');
          pushLog(state, proj.ownerSide, `${target.displayName} was afflicted with ${proj.move.statusInflict}!`);
        }
      } else {
        applyDirectHitDamage(state, {
          attacker,
          attackerSide: proj.ownerSide,
          defender: target,
          defenderSide: targetSide,
          move: proj.move,
        });
        // Keep the lethal final-blow projectile visibly glowing at the contact point during hitstop & slow-mo!
        if (state.pendingKoEvent && (state.pendingKoEvent.isMatchEnd || state.deferRespawnOnFaint)) {
          survivingProjectiles.push({
            ...proj,
            x: (proj.x + target.position.x) * 0.5,
            y: (proj.y + target.position.y) * 0.5,
            vx: proj.vx * 0.05,
            vy: proj.vy * 0.05,
            isLethalFreeze: true,
          });
          // Freeze any remaining queued projectiles cleanly once match ends
          if (state.phase === 'completed') break;
        }
      }
      continue;
    }

    survivingProjectiles.push(proj);
  }
  state.projectiles = survivingProjectiles;

  // Decay visual effects & popups
  state.effects = state.effects
    .map((fx) => ({ ...fx, ttlMs: fx.ttlMs - safeDt }))
    .filter((fx) => fx.ttlMs > 0);
  state.popups = state.popups
    .map((p) => ({ ...p, y: p.y - (safeDt * 24) / 1000, ttlMs: p.ttlMs - safeDt }))
    .filter((p) => p.ttlMs > 0);

  return state;
}

export function buildArena2DMatchReport(state) {
  if (!state) return null;
  const totalDamageA = state.teamA.reduce((sum, u) => sum + (u.damageDealt || 0), 0);
  const totalDamageB = state.teamB.reduce((sum, u) => sum + (u.damageDealt || 0), 0);
  const critsA = state.teamA.reduce((sum, u) => sum + (u.criticalHits || 0), 0);
  const critsB = state.teamB.reduce((sum, u) => sum + (u.criticalHits || 0), 0);
  const superEffA = state.teamA.reduce((sum, u) => sum + (u.superEffectiveHits || 0), 0);
  const superEffB = state.teamB.reduce((sum, u) => sum + (u.superEffectiveHits || 0), 0);
  const aliveA = state.teamA.filter((u) => !u.fainted && u.currentHp > 0).length;
  const aliveB = state.teamB.filter((u) => !u.fainted && u.currentHp > 0).length;
  const faintedA = state.teamA.length - aliveA;
  const faintedB = state.teamB.length - aliveB;

  return {
    winnerSide: state.winnerSide || (aliveA >= aliveB ? 'A' : 'B'),
    winnerName:
      (state.winnerSide || (aliveA >= aliveB ? 'A' : 'B')) === 'A'
        ? state.playerA.name
        : state.playerB.name,
    durationSeconds: Math.max(1, Math.round((state.elapsedMs || 0) / 1000)),
    environment: state.environment,
    finishingBlow: state.lastFinisherMeta || null,
    teamA: {
      name: state.playerA.name,
      aliveCount: aliveA,
      faintedCount: faintedA,
      totalDamage: totalDamageA,
      criticalHits: critsA,
      superEffectiveHits: superEffA,
      roster: state.teamA,
    },
    teamB: {
      name: state.playerB.name,
      aliveCount: aliveB,
      faintedCount: faintedB,
      totalDamage: totalDamageB,
      criticalHits: critsB,
      superEffectiveHits: superEffB,
      roster: state.teamB,
    },
  };
}
