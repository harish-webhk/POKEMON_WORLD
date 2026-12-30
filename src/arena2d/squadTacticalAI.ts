/**
 * Poké Legends — Tough & Fair Squad Challenge CPU AI (`squad_tactical`)
 *
 * STRICT FAIRNESS GUARANTEES (NO CHEATING):
 *  - Obeys identical HP, stats, move cooldowns, PP limits, [H] Protect cooldown,
 *    movement speed, projectile speed/hitboxes, and damage formula as the player.
 *  - ZERO hidden stat/HP/damage/crit multipliers.
 *  - Realistic 220–400ms reaction delay per incoming projectile (no frame-0 input reading).
 *  - Subtle aim-lead jitter so skilled WASD strafing and timing naturally beat shots.
 *  - Voluntary tactical switches only on severe type disadvantages with >= 12s cooldown.
 *
 * SMART TACTICAL BEHAVIOR:
 *  - Weighted move scoring: type effectiveness (4x/2x/1x/0.5x/0x), STAB, power & PP,
 *    actual range vs. delivery type, and finisher priority on low-HP targets.
 *  - Smart status/buff logic: buffs (e.g. Swords Dance) only used when healthy (>55% HP),
 *    safe from incoming threats, and not already buffed (never spammed or misread as damage).
 *  - Anti-repetition decay: penalizes repeating the exact same attack consecutively when
 *    another strong move is available.
 *  - Dynamic combat spacing, lateral strafing, stone-outcrop cover when low HP or cooling down,
 *    timed projectile sidesteps, and fair threat-weighted [H] Protect usage.
 */
import { getTypeMultiplier } from '../battle/battleDamageCalculator.js';
import {
  ARENA_2D_WORLD,
  ARENA_TERRAIN_ZONES,
  computeArenaDistance,
} from './arena2dConfig.js';

export const SQUAD_TACTICAL_DIFFICULTY = 'squad_tactical';
export const TACTICAL_REACTION_MIN_MS = 220;
export const TACTICAL_REACTION_MAX_MS = 400;
export const TACTICAL_SWITCH_COOLDOWN_MS = 12000;

export interface TacticalMoveScore {
  moveIndex: number;
  move: any;
  score: number;
  effectiveness: number;
  inRange: boolean;
}

function getMoveEffectiveRangePx(move: any): { min: number; ideal: number; max: number } {
  const delivery = String(move?.delivery || 'projectile').toLowerCase();
  if (delivery === 'lunge' || delivery === 'whip') {
    return { min: 45, ideal: 150, max: 235 };
  }
  if (delivery === 'aoe_wave') {
    return { min: 80, ideal: 240, max: 380 };
  }
  if (
    delivery === 'sky_strike' ||
    delivery === 'ground_erupt' ||
    delivery === 'aoe_vortex' ||
    delivery === 'burrow_strike' ||
    delivery === 'ground_quake'
  ) {
    return { min: 110, ideal: 310, max: 610 };
  }
  if (delivery === 'beam') {
    return { min: 150, ideal: 320, max: 760 };
  }
  return { min: 120, ideal: 290, max: 740 };
}

function isProjectileHeadingToward(proj: any, targetPos: { x: number; y: number }): boolean {
  const dx = targetPos.x - proj.x;
  const dy = targetPos.y - proj.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return true;
  const vMag = Math.hypot(proj.vx || 0, proj.vy || 0);
  if (vMag < 1) return false;
  const dot = (dx * proj.vx + dy * proj.vy) / (dist * vMag);
  return dot >= 0.62;
}

function isSelfBuffAlreadyCapped(unit: any, statBoostSelf: Record<string, number>): boolean {
  const entries = Object.entries(statBoostSelf || {});
  if (entries.length === 0) return true;
  return entries.every(([statKey, delta]) => {
    const cur = Number(unit?.stages?.[statKey] || 0);
    return delta > 0 ? cur >= 2 : cur <= -2;
  });
}

/**
 * Pure, deterministic-friendly move scoring function for the Tough & Fair CPU AI.
 * Strictly evaluates only moves that are off cooldown and have PP > 0.
 */
export function scoreTacticalMoves({
  cpu,
  opp,
  dist,
  typeMatrix,
  underImmediateThreat = false,
  lastMoveIndex = -1,
  consecutiveSameMoveCount = 0,
}: {
  cpu: any;
  opp: any;
  dist: number;
  typeMatrix: any;
  underImmediateThreat?: boolean;
  lastMoveIndex?: number;
  consecutiveSameMoveCount?: number;
}): TacticalMoveScore[] {
  if (!cpu || !opp || !Array.isArray(cpu.moves)) return [];

  const cpuHpPct = cpu.maxHp > 0 ? cpu.currentHp / cpu.maxHp : 0;
  const oppHpPct = opp.maxHp > 0 ? opp.currentHp / opp.maxHp : 1;
  const cpuTypes = Array.isArray(cpu.types) ? cpu.types.map((t: string) => String(t).toLowerCase()) : [];
  const oppTypes = Array.isArray(opp.types) ? opp.types.map((t: string) => String(t).toLowerCase()) : [];

  const scored: TacticalMoveScore[] = [];

  for (let idx = 0; idx < cpu.moves.length; idx += 1) {
    const move = cpu.moves[idx];
    if (!move) continue;
    if ((move.pp ?? 0) <= 0 || (move.cooldownRemainingMs ?? 0) > 0) continue;

    const damageClass = String(move.damage_class || 'physical').toLowerCase();
    const moveType = String(move.type_name || 'normal').toLowerCase();

    // 1. Status & Buff Moves (Never treated as raw damage attacks, never spammed)
    if (damageClass === 'status') {
      let score = -30;

      if (move.healFraction > 0) {
        if (cpuHpPct < 0.55 && !underImmediateThreat) {
          score = 88 + (0.55 - cpuHpPct) * 90;
        } else {
          score = -25;
        }
      } else if (move.statBoostSelf && Object.keys(move.statBoostSelf).length > 0) {
        const capped = isSelfBuffAlreadyCapped(cpu, move.statBoostSelf);
        if (!capped && cpuHpPct > 0.55 && !underImmediateThreat && oppHpPct > 0.3) {
          score = 68;
          if (lastMoveIndex === idx) {
            score -= 45; // Never spam buff moves back-to-back
          }
        } else {
          score = -40;
        }
      } else if (move.statusInflict) {
        if (!opp.status && dist <= 520 && oppHpPct > 0.35) {
          score = 54;
        } else {
          score = -30;
        }
      }

      scored.push({
        moveIndex: idx,
        move,
        score,
        effectiveness: 1,
        inRange: true,
      });
      continue;
    }

    // 2. Damaging Moves (Real type chart, STAB, power, PP, range, finisher, anti-repetition)
    const effectiveness = getTypeMultiplier(moveType, oppTypes, typeMatrix);
    if (effectiveness <= 0) {
      // Strictly avoid immune moves (0x)
      scored.push({
        moveIndex: idx,
        move,
        score: -100,
        effectiveness: 0,
        inRange: false,
      });
      continue;
    }

    const power = Math.max(40, Number(move.power || 65));
    const isStab = cpuTypes.includes(moveType);
    const range = getMoveEffectiveRangePx(move);
    const inRange = dist <= range.max;

    // Stat alignment: physical moves favor ATK, special moves favor SPA
    const atkStat = Number(cpu.baseBattleStats?.atk ?? 85);
    const spaStat = Number(cpu.baseBattleStats?.spa ?? 85);
    const offFit =
      damageClass === 'physical'
        ? atkStat >= spaStat
          ? 1.08
          : 0.94
        : spaStat >= atkStat
          ? 1.08
          : 0.94;

    let score = power * effectiveness * (isStab ? 1.32 : 1.0) * offFit;

    // Range fit: strongly reward moves within ideal distance, penalize out-of-range melee
    if (!inRange) {
      score *= 0.22;
    } else if (Math.abs(dist - range.ideal) <= 130) {
      score *= 1.15;
    }

    // Finisher priority when player HP is low (prefer accurate/fast finishers)
    if (oppHpPct <= 0.28) {
      const acc = Number(move.accuracy ?? 100);
      if (acc >= 95 && inRange) score *= 1.24;
      if ((move.priority || 0) > 0) score *= 1.18;
    }

    // Gentle PP conservation on rare 5-PP nukes when target is already near full and move is neutral
    const maxPp = Math.max(1, Number(move.max_pp ?? move.pp ?? 15));
    if (maxPp <= 5 && (move.pp ?? 0) <= 2 && effectiveness < 2 && oppHpPct > 0.35) {
      score *= 0.84;
    }

    // Anti-repetition decay (keeps combat dynamic & prevents spamming one signature move)
    if (idx === lastMoveIndex) {
      const decay = consecutiveSameMoveCount >= 2 ? 0.48 : 0.72;
      score *= decay;
    }

    scored.push({
      moveIndex: idx,
      move,
      score,
      effectiveness,
      inRange,
    });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored;
}

/**
 * Evaluate whether the CPU should perform a fair tactical switch-out on a severe type disadvantage.
 * Strictly gated by >= 12s tactical switch cooldown and real team switch cooldown.
 */
export function chooseTacticalSwitchIndex({
  cpu,
  opp,
  teamB,
  activeIndexB,
  typeMatrix,
  switchCooldownMs = 0,
  tacticalSwitchCooldownMs = 0,
}: {
  cpu: any;
  opp: any;
  teamB: any[];
  activeIndexB: number;
  typeMatrix: any;
  switchCooldownMs?: number;
  tacticalSwitchCooldownMs?: number;
}): number {
  if (
    !cpu ||
    !opp ||
    cpu.fainted ||
    switchCooldownMs > 0 ||
    tacticalSwitchCooldownMs > 0 ||
    !Array.isArray(teamB) ||
    teamB.length <= 1
  ) {
    return -1;
  }

  const cpuHpPct = cpu.maxHp > 0 ? cpu.currentHp / cpu.maxHp : 0;
  // Don't waste a switch if active unit is about to faint anyway
  if (cpuHpPct < 0.22) return -1;

  const oppTypes = Array.isArray(opp.types) ? opp.types : ['normal'];
  const cpuTypes = Array.isArray(cpu.types) ? cpu.types : ['normal'];

  // Check if opponent's STAB hits CPU super-effectively
  const incomingDanger = Math.max(
    ...oppTypes.map((t: string) => getTypeMultiplier(t, cpuTypes, typeMatrix))
  );
  if (incomingDanger < 2) return -1;

  // Check if CPU already has a super-effective move ready against opponent
  const hasCounterMove = (cpu.moves || []).some(
    (m: any) =>
      m &&
      m.damage_class !== 'status' &&
      (m.pp ?? 0) > 0 &&
      getTypeMultiplier(m.type_name, oppTypes, typeMatrix) >= 2
  );
  if (hasCounterMove) return -1;

  // Find a healthy bench Pokémon that resists opponent STAB and threatens back
  let bestIdx = -1;
  let bestScore = 0;

  for (let i = 0; i < teamB.length; i += 1) {
    if (i === activeIndexB) continue;
    const cand = teamB[i];
    if (!cand || cand.fainted || cand.currentHp <= 0) continue;
    const candHpPct = cand.maxHp > 0 ? cand.currentHp / cand.maxHp : 0;
    if (candHpPct < 0.45) continue;

    const candTypes = Array.isArray(cand.types) ? cand.types : ['normal'];
    const defThreat = Math.max(
      ...oppTypes.map((t: string) => getTypeMultiplier(t, candTypes, typeMatrix))
    );
    if (defThreat >= 2) continue; // Don't switch into another weakness

    const offThreat = Math.max(
      1,
      ...(cand.moves || [])
        .filter((m: any) => m && m.damage_class !== 'status' && (m.pp ?? 0) > 0)
        .map((m: any) => getTypeMultiplier(m.type_name, oppTypes, typeMatrix))
    );

    const score = (defThreat <= 0.5 ? 45 : 15) + offThreat * 28 + candHpPct * 20;
    if (score > bestScore && (defThreat <= 0.5 || offThreat >= 2)) {
      bestScore = score;
      bestIdx = i;
    }
  }

  return bestIdx;
}

/**
 * Pick the healthiest fair matchup candidate when a CPU Pokémon faints.
 */
export function chooseTacticalForcedSwitchIndex({
  teamB,
  opp,
  typeMatrix,
}: {
  teamB: any[];
  opp: any;
  typeMatrix: any;
}): number {
  if (!Array.isArray(teamB)) return -1;
  const oppTypes = Array.isArray(opp?.types) ? opp.types : ['normal'];
  let bestIdx = -1;
  let bestScore = -Infinity;

  for (let i = 0; i < teamB.length; i += 1) {
    const cand = teamB[i];
    if (!cand || cand.fainted || cand.currentHp <= 0) continue;
    const candTypes = Array.isArray(cand.types) ? cand.types : ['normal'];
    const defThreat = Math.max(
      ...oppTypes.map((t: string) => getTypeMultiplier(t, candTypes, typeMatrix))
    );
    const offBest = Math.max(
      1,
      ...(cand.moves || [])
        .filter((m: any) => m && m.damage_class !== 'status' && (m.pp ?? 0) > 0)
        .map((m: any) => getTypeMultiplier(m.type_name, oppTypes, typeMatrix))
    );
    const hpRatio = cand.maxHp > 0 ? cand.currentHp / cand.maxHp : 1;
    const score = offBest * 32 - defThreat * 24 + hpRatio * 18;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  return bestIdx;
}

function findCoverPosition(cpuPos: { x: number; y: number }, oppPos: { x: number; y: number }) {
  const stones = ARENA_TERRAIN_ZONES.filter((z) => z.type === 'stone_outcrop');
  if (stones.length === 0) return null;

  let bestSpot: { x: number; y: number } | null = null;
  let bestDist = Infinity;

  for (const stone of stones) {
    const dx = stone.x - oppPos.x;
    const dy = stone.y - oppPos.y;
    const mag = Math.max(1, Math.hypot(dx, dy));
    // Position on the opposite side of the stone from the opponent
    const coverX = Math.max(70, Math.min(ARENA_2D_WORLD.width - 70, stone.x + (dx / mag) * ((stone.radius || 34) + 34)));
    const coverY = Math.max(70, Math.min(ARENA_2D_WORLD.height - 70, stone.y + (dy / mag) * ((stone.radius || 34) + 34)));
    const d = computeArenaDistance(cpuPos, { x: coverX, y: coverY });
    if (d < bestDist && d < 320) {
      bestDist = d;
      bestSpot = { x: coverX, y: coverY };
    }
  }
  return bestSpot;
}

/**
 * Execute one real-time tick of the Tough & Fair Squad Challenge CPU AI.
 */
export function stepSquadTacticalAI(
  state: any,
  dtMs: number,
  actions: {
    getActiveUnit: (s: any, side: string) => any;
    moveUnit: (s: any, side: string, dx: number, dy: number, dt: number) => void;
    fireMove: (s: any, side: string, moveIndex: number, targetOverride?: { x: number; y: number } | null) => any;
    triggerProtect: (s: any, side: string) => any;
    switchUnit: (s: any, side: string, idx: number) => any;
    pushPopup: (s: any, x: number, y: number, text: string, tone: string) => void;
    pushEffect: (s: any, x: number, y: number, type: string, kind: string, radius: number, profile: any, ttl: number) => void;
  }
): void {
  if (!state || !state.vsCpu || state.phase !== 'battle') return;
  const cpu = actions.getActiveUnit(state, 'B');
  const opp = actions.getActiveUnit(state, 'A');
  if (!cpu || cpu.fainted || !opp || opp.fainted) return;

  // Initialize tactical memory fields lazily
  if (!state.cpuThreatSeenAt) state.cpuThreatSeenAt = new Map();
  if (typeof state.cpuTacticalSwitchCooldownMs !== 'number') {
    state.cpuTacticalSwitchCooldownMs = 0;
  }
  state.cpuTacticalSwitchCooldownMs = Math.max(0, state.cpuTacticalSwitchCooldownMs - dtMs);

  const nowMs = Number(state.elapsedMs || 0);
  const dist = computeArenaDistance(cpu.position, opp.position);
  const cpuHpPct = cpu.maxHp > 0 ? cpu.currentHp / cpu.maxHp : 1;

  // 1. Track hostile projectiles with realistic 220–400ms human-like reaction window (NO frame-0 reading!)
  const activeProjIds = new Set<string>();
  let urgentThreat: any = null;
  let urgentThreatDist = Infinity;

  for (const proj of state.projectiles || []) {
    if (proj.ownerSide !== 'A') continue;
    activeProjIds.add(proj.id);
    const pDist = computeArenaDistance(proj, cpu.position);
    if (pDist > 280 || !isProjectileHeadingToward(proj, cpu.position)) continue;

    let seenInfo = state.cpuThreatSeenAt.get(proj.id);
    if (!seenInfo) {
      const delayMs =
        TACTICAL_REACTION_MIN_MS +
        state.rng() * (TACTICAL_REACTION_MAX_MS - TACTICAL_REACTION_MIN_MS);
      seenInfo = { firstSeenMs: nowMs, reactionDelayMs: delayMs, protectChecked: false };
      state.cpuThreatSeenAt.set(proj.id, seenInfo);
    }

    // Only react AFTER the 220–400ms reaction delay has elapsed!
    if (nowMs - seenInfo.firstSeenMs >= seenInfo.reactionDelayMs) {
      if (pDist < urgentThreatDist) {
        urgentThreatDist = pDist;
        urgentThreat = { proj, seenInfo };
      }
    }
  }

  // Prune expired projectiles from threat map
  for (const key of state.cpuThreatSeenAt.keys()) {
    if (!activeProjIds.has(key)) state.cpuThreatSeenAt.delete(key);
  }

  // 2. Movement: Projectile Evasion > Brief Stone Cover > Smart Spacing & Lateral Strafe
  let moveX = 0;
  let moveY = 0;

  if (urgentThreat) {
    const { proj, seenInfo } = urgentThreat;
    const pMag = Math.max(1, Math.hypot(proj.vx, proj.vy));
    // Pick lateral dodge direction with more arena clearance
    const perpX = -proj.vy / pMag;
    const perpY = proj.vx / pMag;
    const testA = { x: cpu.position.x + perpX * 65, y: cpu.position.y + perpY * 65 };
    const testB = { x: cpu.position.x - perpX * 65, y: cpu.position.y - perpY * 65 };
    const margin = (pt: { x: number; y: number }) =>
      Math.min(pt.x, ARENA_2D_WORLD.width - pt.x, pt.y, ARENA_2D_WORLD.height - pt.y);
    const sign = margin(testA) >= margin(testB) ? 1 : -1;
    moveX = perpX * sign;
    moveY = perpY * sign;

    // Fair threat-weighted [H] Protect timing (only after reaction delay, real cooldown, probabilistic)
    if (!seenInfo.protectChecked && urgentThreatDist < 135 && (cpu.protectCooldownMs || 0) <= 0) {
      seenInfo.protectChecked = true;
      const moveEff = getTypeMultiplier(proj.move?.type_name, cpu.types || ['normal'], state.typeMatrix);
      const isHeavyThreat = (proj.move?.power || 0) >= 95 || proj.moveIndex >= 3;
      const shieldProb =
        moveEff >= 2 ? 0.68 : isHeavyThreat ? 0.45 : cpuHpPct < 0.35 ? 0.4 : 0.18;
      if (state.rng() < shieldProb) {
        actions.triggerProtect(state, 'B');
      }
    }
  } else {
    // Determine preferred range from active Pokémon's strongest usable move
    const readyDamaging = (cpu.moves || []).filter(
      (m: any) => m && m.damage_class !== 'status' && (m.pp ?? 0) > 0 && (m.cooldownRemainingMs ?? 0) <= 0
    );
    const allAttacksCooling = readyDamaging.length === 0;
    const wantCover = (cpuHpPct < 0.38 || allAttacksCooling) && dist < 390;
    const coverSpot = wantCover ? findCoverPosition(cpu.position, opp.position) : null;

    if (coverSpot && computeArenaDistance(cpu.position, coverSpot) > 22) {
      moveX = coverSpot.x - cpu.position.x;
      moveY = coverSpot.y - cpu.position.y;
    } else {
      const topMove =
        readyDamaging.sort((a: any, b: any) => Number(b.power || 0) - Number(a.power || 0))[0] ||
        cpu.moves?.[0];
      const pref = getMoveEffectiveRangePx(topMove);
      const dx = opp.position.x - cpu.position.x;
      const dy = opp.position.y - cpu.position.y;
      const d = Math.max(1, Math.hypot(dx, dy));

      if (dist > pref.ideal + 65) {
        // Close distance while strafing slightly so we never run dead-straight into beams
        moveX = (dx / d) * 0.85 + (-dy / d) * state.cpuStrafeDir * 0.42;
        moveY = (dy / d) * 0.85 + (dx / d) * state.cpuStrafeDir * 0.42;
      } else if (dist < Math.max(70, pref.min)) {
        // Back off laterally
        moveX = (-dx / d) * 0.8 + (-dy / d) * state.cpuStrafeDir * 0.5;
        moveY = (-dy / d) * 0.8 + (dx / d) * state.cpuStrafeDir * 0.5;
      } else {
        // Active lateral strafe in ideal combat band
        moveX = (-dy / d) * state.cpuStrafeDir * 0.88;
        moveY = (dx / d) * state.cpuStrafeDir * 0.88;
      }
    }
  }

  state.cpuDodgeTimerMs = (state.cpuDodgeTimerMs || 0) + dtMs;
  if (state.cpuDodgeTimerMs > 1450) {
    state.cpuDodgeTimerMs = 0;
    if (state.rng() < 0.55) state.cpuStrafeDir = (state.cpuStrafeDir || 1) * -1;
  }

  // Exact same movement function & speed limit as the player!
  actions.moveUnit(state, 'B', moveX, moveY, dtMs);

  // 3. Complete heavy telegraph windup if active (gives player clear window to dodge or [H] Protect)
  if ((cpu.telegraphMs || 0) > 0) {
    cpu.telegraphMs = Math.max(0, cpu.telegraphMs - dtMs);
    if (cpu.telegraphMs === 0 && cpu.telegraphMoveIndex >= 0) {
      const idxToFire = cpu.telegraphMoveIndex;
      cpu.telegraphMoveIndex = -1;
      cpu.telegraphMoveName = null;
      const jitterX = (state.rng() * 2 - 1) * 20;
      const jitterY = (state.rng() * 2 - 1) * 20;
      actions.fireMove(state, 'B', idxToFire, {
        x: opp.position.x + jitterX,
        y: opp.position.y + jitterY,
      });
    }
    return;
  }

  // 4. Tactical Decision Cadence (~1.05s – 1.25s fair rhythm)
  state.cpuThinkAccumMs = (state.cpuThinkAccumMs || 0) + dtMs;
  if (state.cpuThinkAccumMs < 1120) return;
  state.cpuThinkAccumMs = 0;

  // Check fair voluntary tactical switch-out (strictly >= 12s cooldown)
  const switchIdx = chooseTacticalSwitchIndex({
    cpu,
    opp,
    teamB: state.teamB,
    activeIndexB: state.activeIndexB,
    typeMatrix: state.typeMatrix,
    switchCooldownMs: state.switchCooldownMs?.B || 0,
    tacticalSwitchCooldownMs: state.cpuTacticalSwitchCooldownMs || 0,
  });
  if (switchIdx >= 0 && state.rng() < 0.65) {
    const switched = actions.switchUnit(state, 'B', switchIdx);
    if (switched?.ok) {
      state.cpuTacticalSwitchCooldownMs = TACTICAL_SWITCH_COOLDOWN_MS;
      state.cpuLastMoveIndex = -1;
      state.cpuConsecutiveSameMoveCount = 0;
      return;
    }
  }

  // Score all currently legal moves (off cooldown + PP > 0)
  const scored = scoreTacticalMoves({
    cpu,
    opp,
    dist,
    typeMatrix: state.typeMatrix,
    underImmediateThreat: Boolean(urgentThreat),
    lastMoveIndex: typeof state.cpuLastMoveIndex === 'number' ? state.cpuLastMoveIndex : -1,
    consecutiveSameMoveCount: Number(state.cpuConsecutiveSameMoveCount || 0),
  });

  if (scored.length === 0) return;

  // Pick top viable move (occasionally pick #2 if within 12% of #1 for organic human-like variety)
  const viable = scored.filter((s) => s.score > -50);
  const candidates = viable.length > 0 ? viable : scored;
  let chosen = candidates[0];
  if (
    candidates.length >= 2 &&
    candidates[1].score > 0 &&
    candidates[0].score > 0 &&
    candidates[1].score >= candidates[0].score * 0.88 &&
    state.rng() < 0.35
  ) {
    chosen = candidates[1];
  }

  // Update anti-repetition memory
  if (chosen.moveIndex === state.cpuLastMoveIndex) {
    state.cpuConsecutiveSameMoveCount = (state.cpuConsecutiveSameMoveCount || 0) + 1;
  } else {
    state.cpuLastMoveIndex = chosen.moveIndex;
    state.cpuConsecutiveSameMoveCount = 1;
  }

  // Clear 0.35s windup telegraph on heavy [K]/[L] damaging moves so player can dodge or Protect
  if (chosen.moveIndex >= 2 && chosen.move?.damage_class !== 'status') {
    cpu.telegraphMs = 350;
    cpu.telegraphMoveIndex = chosen.moveIndex;
    cpu.telegraphMoveName = chosen.move.display_name;
    actions.pushPopup(
      state,
      cpu.position.x,
      cpu.position.y - 54,
      `⚠ ${String(chosen.move.display_name || 'HEAVY').toUpperCase()}!`,
      'crit'
    );
    actions.pushEffect(
      state,
      cpu.position.x,
      cpu.position.y,
      chosen.move.type_name || 'fire',
      'burst',
      58,
      null,
      350
    );
    return;
  }

  // Subtle aim-lead jitter (±18px) so skilled lateral movement genuinely dodges projectiles
  const jitterX = (state.rng() * 2 - 1) * 18;
  const jitterY = (state.rng() * 2 - 1) * 18;
  actions.fireMove(state, 'B', chosen.moveIndex, {
    x: opp.position.x + jitterX,
    y: opp.position.y + jitterY,
  });
}
