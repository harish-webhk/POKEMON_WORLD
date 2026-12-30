import { useEffect, useRef, useState } from 'react';
import {
  playAttackHit,
  playChargeTick,
  playDefeatCue,
  playRoundWinCue,
} from '../../../audio/comparisonSfx.ts';

export const CLASH_PHASES = Object.freeze({
  IDLE: 'IDLE',
  REVEAL: 'REVEAL',
  // Decisive win/loss phases
  WINNER_CHARGE: 'WINNER_CHARGE',
  WINNER_ATTACK: 'WINNER_ATTACK',
  IMPACT: 'IMPACT',
  LOSER_SHATTER: 'LOSER_SHATTER',
  VICTORY: 'VICTORY',
  // Equal-power draw phases
  DRAW_CHARGE: 'DRAW_CHARGE',
  DRAW_ATTACK: 'DRAW_ATTACK',
  DRAW_COLLISION: 'DRAW_COLLISION',
  DRAW_ENERGY_CLASH: 'DRAW_ENERGY_CLASH',
  DRAW_RETURN: 'DRAW_RETURN',
  // Terminal settled state
  ROUND_RESULT: 'ROUND_RESULT',
});

export const DUEL_STRIKE_STAGES = Object.freeze({
  IDLE: 'idle',
  CHARGE: 'charge',
  LUNGE: 'lunge',
  IMPACT: 'impact',
  SETTLE: 'settle',
});

export const SPEED_DURATION_FACTORS = Object.freeze({
  1: 1.0,
  2: 0.65,
  3: 0.42,
});

export function getSpeedDurationFactor(speedMultiplier = 1) {
  const spd = Number(speedMultiplier) || 1;
  if (spd <= 1) return 1.0;
  if (spd >= 3) return 0.42;
  if (spd === 2) return 0.65;
  return Number((1 / Math.max(0.5, spd)).toFixed(2));
}

export function mapPhaseToStrikeStage(phase) {
  switch (phase) {
    case CLASH_PHASES.IDLE:
      return DUEL_STRIKE_STAGES.IDLE;
    case CLASH_PHASES.REVEAL:
    case CLASH_PHASES.WINNER_CHARGE:
    case CLASH_PHASES.DRAW_CHARGE:
      return DUEL_STRIKE_STAGES.CHARGE;
    case CLASH_PHASES.WINNER_ATTACK:
    case CLASH_PHASES.DRAW_ATTACK:
      return DUEL_STRIKE_STAGES.LUNGE;
    case CLASH_PHASES.IMPACT:
    case CLASH_PHASES.LOSER_SHATTER:
    case CLASH_PHASES.DRAW_COLLISION:
    case CLASH_PHASES.DRAW_ENERGY_CLASH:
      return DUEL_STRIKE_STAGES.IMPACT;
    case CLASH_PHASES.VICTORY:
    case CLASH_PHASES.DRAW_RETURN:
    case CLASH_PHASES.ROUND_RESULT:
    default:
      return DUEL_STRIKE_STAGES.SETTLE;
  }
}

const playedSequenceRegistry = new Set();

export function buildClashSequenceKey({
  battleSessionId = 'local',
  roundId = 1,
  leftName = 'A',
  rightName = 'B',
  leftStat = 0,
  rightStat = 0,
  winnerSide = 'tie',
} = {}) {
  return [
    String(battleSessionId || 'local'),
    String(roundId ?? 1),
    String(leftName || 'A'),
    String(rightName || 'B'),
    String(leftStat ?? 0),
    String(rightStat ?? 0),
    String(winnerSide || 'tie'),
  ].join('|');
}

export function hasClashPlayed(sequenceKey) {
  return Boolean(sequenceKey && playedSequenceRegistry.has(sequenceKey));
}

export function markClashPlayed(sequenceKey) {
  if (!sequenceKey) return;
  if (playedSequenceRegistry.has(sequenceKey)) {
    playedSequenceRegistry.delete(sequenceKey);
  }
  playedSequenceRegistry.add(sequenceKey);
  if (playedSequenceRegistry.size > 250) {
    const oldest = playedSequenceRegistry.values().next().value;
    playedSequenceRegistry.delete(oldest);
  }
}

export function clearPlayedClashesForTests() {
  playedSequenceRegistry.clear();
}

export function prefersReducedMotionClash() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  try {
    return Boolean(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch {
    return false;
  }
}

export function isLowPowerDevice() {
  if (typeof navigator === 'undefined') return false;
  return Number.isFinite(navigator.hardwareConcurrency) && navigator.hardwareConcurrency <= 4;
}

export function getClashVictoryTier({
  leftStat = 0,
  rightStat = 0,
  winnerSide = 'tie',
} = {}) {
  if (winnerSide === 'tie') return 'tie';
  const a = Number(leftStat || 0);
  const b = Number(rightStat || 0);
  const diff = Math.abs(a - b);
  const top = Math.max(1, a, b);
  const ratio = diff / top;
  if (ratio >= 0.25 || diff >= 35) return 'dominant';
  if (ratio <= 0.1 || diff <= 10) return 'close';
  return 'normal';
}

/**
 * Deterministic Duel Strike Choreography:
 * - Charge:          0–180ms at 1x  (subtle rising chargeTick)
 * - Lunge / Strike:  180–340ms at 1x
 * - Impact & Shatter:340–560ms at 1x (attackHit(0.24) + ~45ms hitstop -> shatter)
 * - Settle:          560–700ms at 1x (defeatCue(0.2) on loss / roundWinCue(0.18) on win)
 *
 * Scaled cleanly by playback speed (1x = 1.0, 2x = 0.65, 3x = 0.42).
 */
export function getClashTimelineSteps({
  winnerSide = 'tie',
  reducedMotion = false,
  speedMultiplier = 1,
  viewerLost = false,
} = {}) {
  const factor = getSpeedDurationFactor(speedMultiplier);
  const scale = (ms) => (ms <= 0 ? 0 : Math.max(16, Math.round(ms * factor)));
  const outcomeSound =
    winnerSide === 'tie' ? null : viewerLost ? 'classicLoss' : 'classicWin';

  if (reducedMotion) {
    if (winnerSide === 'tie') {
      return [
        { phase: CLASH_PHASES.REVEAL, stage: DUEL_STRIKE_STAGES.SETTLE, atMs: 0, sound: 'chargeTick' },
        { phase: CLASH_PHASES.DRAW_COLLISION, stage: DUEL_STRIKE_STAGES.SETTLE, atMs: scale(60), sound: 'attackHit' },
        { phase: CLASH_PHASES.ROUND_RESULT, stage: DUEL_STRIKE_STAGES.SETTLE, atMs: scale(140), sound: null },
      ];
    }
    return [
      { phase: CLASH_PHASES.REVEAL, stage: DUEL_STRIKE_STAGES.SETTLE, atMs: 0, sound: 'attackHit' },
      { phase: CLASH_PHASES.LOSER_SHATTER, stage: DUEL_STRIKE_STAGES.SETTLE, atMs: scale(60), sound: null },
      { phase: CLASH_PHASES.ROUND_RESULT, stage: DUEL_STRIKE_STAGES.SETTLE, atMs: scale(140), sound: outcomeSound },
    ];
  }

  if (winnerSide === 'tie') {
    return [
      { phase: CLASH_PHASES.REVEAL, stage: DUEL_STRIKE_STAGES.CHARGE, atMs: 0, sound: 'chargeTick' },
      { phase: CLASH_PHASES.DRAW_CHARGE, stage: DUEL_STRIKE_STAGES.CHARGE, atMs: scale(20), sound: null },
      { phase: CLASH_PHASES.DRAW_ATTACK, stage: DUEL_STRIKE_STAGES.LUNGE, atMs: scale(180), sound: null },
      { phase: CLASH_PHASES.DRAW_COLLISION, stage: DUEL_STRIKE_STAGES.IMPACT, atMs: scale(340), sound: 'attackHit' },
      { phase: CLASH_PHASES.DRAW_ENERGY_CLASH, stage: DUEL_STRIKE_STAGES.IMPACT, atMs: scale(385), sound: null },
      { phase: CLASH_PHASES.DRAW_RETURN, stage: DUEL_STRIKE_STAGES.SETTLE, atMs: scale(560), sound: null },
      { phase: CLASH_PHASES.ROUND_RESULT, stage: DUEL_STRIKE_STAGES.SETTLE, atMs: scale(700), sound: null },
    ];
  }

  return [
    { phase: CLASH_PHASES.REVEAL, stage: DUEL_STRIKE_STAGES.CHARGE, atMs: 0, sound: 'chargeTick' },
    { phase: CLASH_PHASES.WINNER_CHARGE, stage: DUEL_STRIKE_STAGES.CHARGE, atMs: scale(20), sound: null },
    { phase: CLASH_PHASES.WINNER_ATTACK, stage: DUEL_STRIKE_STAGES.LUNGE, atMs: scale(180), sound: null },
    { phase: CLASH_PHASES.IMPACT, stage: DUEL_STRIKE_STAGES.IMPACT, atMs: scale(340), sound: 'attackHit' },
    {
      phase: CLASH_PHASES.LOSER_SHATTER,
      stage: DUEL_STRIKE_STAGES.IMPACT,
      atMs: scale(385), // ~45ms hitstop after 340ms strike contact
      sound: viewerLost ? 'classicLoss' : null,
    },
    {
      phase: CLASH_PHASES.VICTORY,
      stage: DUEL_STRIKE_STAGES.SETTLE,
      atMs: scale(560),
      sound: viewerLost ? null : outcomeSound,
    },
    { phase: CLASH_PHASES.ROUND_RESULT, stage: DUEL_STRIKE_STAGES.SETTLE, atMs: scale(700), sound: null },
  ];
}

export function useCardClashController({
  sequenceKey,
  isRevealed = true,
  winnerSide = 'tie',
  speedMultiplier = 1,
  replayNonce = 0,
  skipNonce = 0,
  victoryTier = 'normal',
  viewerLost = false,
  onSettled = null,
} = {}) {
  const reducedMotion = prefersReducedMotionClash();
  const [phase, setPhase] = useState(() => {
    if (!isRevealed) return CLASH_PHASES.IDLE;
    if (replayNonce === 0 && hasClashPlayed(sequenceKey)) return CLASH_PHASES.ROUND_RESULT;
    return CLASH_PHASES.REVEAL;
  });

  const onSettledRef = useRef(onSettled);
  onSettledRef.current = onSettled;
  const timersRef = useRef([]);
  const rafsRef = useRef([]);

  const cancelAllScheduled = () => {
    for (const id of timersRef.current) clearTimeout(id);
    timersRef.current = [];
    if (typeof cancelAnimationFrame === 'function') {
      for (const rafId of rafsRef.current) cancelAnimationFrame(rafId);
    }
    rafsRef.current = [];
  };

  useEffect(() => {
    if (isRevealed && skipNonce > 0) {
      cancelAllScheduled();
      markClashPlayed(sequenceKey);
      setPhase(CLASH_PHASES.ROUND_RESULT);
      onSettledRef.current?.(sequenceKey);
    }
  }, [skipNonce, isRevealed, sequenceKey]);

  useEffect(() => {
    cancelAllScheduled();
    if (!isRevealed) {
      setPhase(CLASH_PHASES.IDLE);
      return undefined;
    }

    const alreadyPlayed = replayNonce === 0 && hasClashPlayed(sequenceKey);
    if (alreadyPlayed) {
      setPhase(CLASH_PHASES.ROUND_RESULT);
      return undefined;
    }

    const steps = getClashTimelineSteps({
      winnerSide,
      reducedMotion,
      speedMultiplier,
      victoryTier,
      viewerLost,
    });

    for (const step of steps) {
      const id = setTimeout(() => {
        setPhase(step.phase);
        if (step.sound === 'chargeTick') {
          playChargeTick(0.14);
        } else if (step.sound === 'attackHit') {
          playAttackHit(0.24);
        } else if (step.sound === 'classicWin') {
          playRoundWinCue(0.18);
        } else if (step.sound === 'classicLoss') {
          playDefeatCue(0.2);
        }
        if (step.phase === CLASH_PHASES.ROUND_RESULT) {
          markClashPlayed(sequenceKey);
          onSettledRef.current?.(sequenceKey);
        }
      }, step.atMs);
      timersRef.current.push(id);
    }

    return () => {
      cancelAllScheduled();
    };
  }, [sequenceKey, isRevealed, winnerSide, speedMultiplier, replayNonce, reducedMotion, victoryTier, viewerLost]);

  const strikeStage = mapPhaseToStrikeStage(phase);
  const isAnimating =
    phase !== CLASH_PHASES.IDLE &&
    phase !== CLASH_PHASES.ROUND_RESULT &&
    phase !== CLASH_PHASES.VICTORY;

  const isSettled = phase === CLASH_PHASES.ROUND_RESULT;
  const resultAnnouncementVisible =
    phase === CLASH_PHASES.VICTORY ||
    phase === CLASH_PHASES.DRAW_RETURN ||
    phase === CLASH_PHASES.ROUND_RESULT;

  return {
    phase,
    strikeStage,
    isAnimating,
    isSettled,
    resultAnnouncementVisible,
    reducedMotion,
    lowPower: isLowPowerDevice(),
  };
}
