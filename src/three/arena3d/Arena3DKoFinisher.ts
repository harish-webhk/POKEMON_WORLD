/**
 * Pokémon Arena 3D — Extended 4-Phase Cinematic Slow-Mo KO Finisher State Machine
 *
 * Driven strictly by real unscaled `rawDt` (clamped <= 0.05s) so camera motion,
 * letterbox transitions, recall vortex dissolve, exit fade, and UI banners stay
 * locked at 60 FPS even while world combat `timeScale` slows down to 0.02×–0.30×.
 *
 * Match-End Final KO (~5.65s total, skippable after 0.6s into quick 0.24s exit fade):
 *   0.00s – 0.22s : hitstop freeze   (timeScale = 0.02, phase = 'slowmo_impact', lethal move locked!)
 *   0.22s – 1.80s : slowmo_impact    (timeScale eases 0.14 -> 0.30, FINAL HIT • [MOVE] badge)
 *   1.80s – 3.30s : ko_recall        (timeScale eases 0.50 -> 0.85, recallProgress 0 -> 1, K.O.! stamp)
 *   3.30s – 5.20s : winner_spotlight (timeScale = 1.0, heroic close-up orbit + [WINNER] WINS! + embers)
 *   5.20s – 5.65s : exit_fade        (450ms smooth cross-fade into /arena-3d/results)
 *
 * Mid-Squad KO (~2.20s total, skippable after 0.4s):
 *   0.00s – 0.14s : hitstop freeze   (timeScale = 0.02, phase = 'slowmo_impact')
 *   0.14s – 0.90s : slowmo_impact    (timeScale eases 0.22 -> 0.40)
 *   0.90s – 1.80s : ko_recall        (timeScale eases 0.55 -> 0.85, recallProgress 0 -> 1)
 *   1.80s – 2.20s : ko_recall        (camera smoothly returns to gameplay framing)
 */

import type { CinematicKoMode } from '../../lib/finisherCinematic.ts';

export type KoFinisherPhase = 'none' | 'slowmo_impact' | 'ko_recall' | 'winner_spotlight' | 'exit_fade';

export const MATCH_END_KO_TIMING = Object.freeze({
  hitstopEnd: 0.22,
  slowmoEnd: 1.8,
  recallEnd: 3.3,
  spotlightEnd: 5.2,
  totalDuration: 5.65,
  skipUnlockSec: 0.6,
  skipFadeDuration: 0.24,
});

export const MID_SQUAD_KO_TIMING = Object.freeze({
  hitstopEnd: 0.14,
  slowmoEnd: 0.9,
  recallEnd: 1.8,
  totalDuration: 2.2,
  skipUnlockSec: 0.4,
});

const COMPACT_MATCH_END_KO_TIMING = Object.freeze({
  hitstopEnd: 0.12,
  slowmoEnd: 0.78,
  recallEnd: 1.55,
  spotlightEnd: 2.55,
  totalDuration: 2.9,
  skipUnlockSec: 0.35,
  skipFadeDuration: 0.2,
});

const COMPACT_MID_SQUAD_KO_TIMING = Object.freeze({
  hitstopEnd: 0.08,
  slowmoEnd: 0.42,
  recallEnd: 0.92,
  totalDuration: 1.15,
  skipUnlockSec: 0.25,
});

const OFF_KO_TIMING = Object.freeze({
  hitstopEnd: 0,
  slowmoEnd: 0,
  recallEnd: 0.24,
  spotlightEnd: 0.24,
  totalDuration: 0.4,
  skipUnlockSec: 0.15,
  skipFadeDuration: 0.12,
});

export interface KoFinisherActorRef {
  side: 'A' | 'B';
  displayName: string;
  pokemonId: number;
  baseSpeciesId?: number | null;
  primaryType?: string;
  position: { x: number; y: number };
}

export interface KoFinisherState {
  koId: string;
  phase: KoFinisherPhase;
  cinematicMode: CinematicKoMode;
  reducedMotion: boolean;
  isMatchEnd: boolean;
  elapsed: number;
  timeScale: number;
  canSkip: boolean;
  impactFlashActive: boolean; // Single <= 65ms non-strobing flash on match-end 'full'
  recallProgress: number; // 0..1 during ko_recall, 1 afterward
  cameraReturnProgress: number; // 0..1 during 1.8s..2.2s on mid-squad KOs
  exitFadeProgress: number; // 0..1 during exit_fade (5.20s..5.65s or quick skip fade)
  impactShake: number; // 0..1 damped directional impact shake tapering over ~0.50s
  skippingOut: boolean;
  skipFadeElapsed: number;
  completed: boolean;
  winner: KoFinisherActorRef;
  loser: KoFinisherActorRef;
  impactPos: { x: number; y: number };
  finishingMoveName?: string | null;
  finishingMoveType?: string | null;
  scoreLabel?: string | null;
  eyebrowLabel?: string | null;
  calloutTag?: string | null;
  winnerHpPct?: number | null;
  isPlayerWinner: boolean;
}

export function createKoFinisherState({
  koId,
  isMatchEnd,
  cinematicMode = 'full',
  reducedMotion = false,
  winner,
  loser,
  impactPos,
  finishingMoveName = null,
  finishingMoveType = null,
  scoreLabel = null,
  eyebrowLabel = null,
  calloutTag = null,
  winnerHpPct = null,
  isPlayerWinner,
}: {
  koId: string;
  isMatchEnd: boolean;
  cinematicMode?: CinematicKoMode;
  reducedMotion?: boolean;
  winner: KoFinisherActorRef;
  loser: KoFinisherActorRef;
  impactPos?: { x: number; y: number };
  finishingMoveName?: string | null;
  finishingMoveType?: string | null;
  scoreLabel?: string | null;
  eyebrowLabel?: string | null;
  calloutTag?: string | null;
  winnerHpPct?: number | null;
  isPlayerWinner: boolean;
}): KoFinisherState {
  const safeMode: CinematicKoMode =
    cinematicMode === 'compact' || cinematicMode === 'off' ? cinematicMode : 'full';
  return {
    koId,
    phase: safeMode === 'off' ? 'ko_recall' : 'slowmo_impact',
    cinematicMode: safeMode,
    reducedMotion: Boolean(reducedMotion),
    isMatchEnd: Boolean(isMatchEnd),
    elapsed: 0,
    timeScale: safeMode === 'off' ? 0.75 : 0.02,
    canSkip: false,
    impactFlashActive: Boolean(isMatchEnd && safeMode === 'full' && !reducedMotion),
    recallProgress: 0,
    cameraReturnProgress: 0,
    exitFadeProgress: 0,
    impactShake: safeMode === 'off' || reducedMotion ? 0 : 1,
    skippingOut: false,
    skipFadeElapsed: 0,
    completed: false,
    winner: { ...winner, position: { ...(winner.position || { x: 260, y: 290 }) } },
    loser: { ...loser, position: { ...(loser.position || { x: 740, y: 290 }) } },
    impactPos: { ...(impactPos || loser.position || { x: 500, y: 290 }) },
    finishingMoveName: finishingMoveName || null,
    finishingMoveType: finishingMoveType || winner?.primaryType || 'normal',
    scoreLabel: scoreLabel || null,
    eyebrowLabel: eyebrowLabel || null,
    calloutTag: calloutTag || null,
    winnerHpPct: winnerHpPct ?? null,
    isPlayerWinner: Boolean(isPlayerWinner),
  };
}

/**
 * Transitions an active Match-End finisher smoothly into its rapid 0.24s exit fade on Skip.
 */
export function beginKoFinisherSkipFade(state: KoFinisherState): KoFinisherState {
  if (!state || state.completed) return state;
  if (!state.isMatchEnd) {
    return { ...state, completed: true, timeScale: 1.0, phase: 'ko_recall' };
  }
  if (state.skippingOut) return state;
  return {
    ...state,
    phase: 'exit_fade',
    timeScale: 1.0,
    recallProgress: 1,
    skippingOut: true,
    skipFadeElapsed: 0,
    exitFadeProgress: 0.05,
  };
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp01(t);
}

/**
 * Pure frame evaluator advancing the finisher state by real unscaled `rawDtSec`.
 */
export function advanceKoFinisherState(
  state: KoFinisherState,
  rawDtSec: number
): KoFinisherState {
  if (!state || state.completed || state.phase === 'none') return state;

  const safeDt = Math.max(0, Math.min(0.05, Number(rawDtSec) || 0));

  // Rapid skip exit fade (0.24s smooth transition into /arena-3d/results)
  if (state.skippingOut) {
    const nextSkipElapsed = state.skipFadeElapsed + safeDt;
    const progress = clamp01(nextSkipElapsed / MATCH_END_KO_TIMING.skipFadeDuration);
    return {
      ...state,
      elapsed: state.elapsed + safeDt,
      phase: 'exit_fade',
      timeScale: 1.0,
      recallProgress: 1,
      skipFadeElapsed: nextSkipElapsed,
      exitFadeProgress: progress,
      impactShake: 0,
      completed: nextSkipElapsed >= MATCH_END_KO_TIMING.skipFadeDuration,
    };
  }

  const elapsed = state.elapsed + safeDt;
  const mode = state.cinematicMode || 'full';

  if (mode === 'off') {
    const recallP = clamp01(elapsed / Math.max(0.05, OFF_KO_TIMING.recallEnd));
    const exitP = state.isMatchEnd
      ? clamp01(
          (elapsed - OFF_KO_TIMING.recallEnd) /
            Math.max(0.05, OFF_KO_TIMING.totalDuration - OFF_KO_TIMING.recallEnd)
        )
      : 0;
    return {
      ...state,
      elapsed,
      phase: state.isMatchEnd && elapsed >= OFF_KO_TIMING.recallEnd ? 'exit_fade' : 'ko_recall',
      timeScale: 0.8,
      canSkip: elapsed >= OFF_KO_TIMING.skipUnlockSec,
      impactFlashActive: false,
      recallProgress: recallP,
      cameraReturnProgress: state.isMatchEnd ? 0 : recallP,
      exitFadeProgress: exitP,
      impactShake: 0,
      completed: elapsed >= OFF_KO_TIMING.totalDuration,
    };
  }

  const cfg =
    mode === 'compact'
      ? state.isMatchEnd
        ? COMPACT_MATCH_END_KO_TIMING
        : COMPACT_MID_SQUAD_KO_TIMING
      : state.isMatchEnd
        ? MATCH_END_KO_TIMING
        : MID_SQUAD_KO_TIMING;

  let phase: KoFinisherPhase = 'slowmo_impact';
  let timeScale = 1.0;
  let recallProgress = 0;
  let cameraReturnProgress = 0;
  let exitFadeProgress = 0;
  let completed = false;

  if (state.isMatchEnd) {
    if (elapsed < cfg.hitstopEnd) {
      phase = 'slowmo_impact';
      timeScale = 0.02;
    } else if (elapsed < cfg.slowmoEnd) {
      phase = 'slowmo_impact';
      const t = (elapsed - cfg.hitstopEnd) / (cfg.slowmoEnd - cfg.hitstopEnd);
      timeScale = lerp(0.14, 0.3, t);
    } else if (elapsed < cfg.recallEnd) {
      phase = 'ko_recall';
      const t = (elapsed - cfg.slowmoEnd) / (cfg.recallEnd - cfg.slowmoEnd);
      timeScale = lerp(0.5, 0.85, t);
      recallProgress = clamp01(t);
    } else if (elapsed < cfg.spotlightEnd) {
      phase = 'winner_spotlight';
      timeScale = 1.0;
      recallProgress = 1;
    } else if (elapsed < cfg.totalDuration) {
      phase = 'exit_fade';
      timeScale = 1.0;
      recallProgress = 1;
      exitFadeProgress = clamp01(
        (elapsed - cfg.spotlightEnd) / Math.max(0.01, cfg.totalDuration - cfg.spotlightEnd)
      );
    } else {
      phase = 'exit_fade';
      timeScale = 1.0;
      recallProgress = 1;
      exitFadeProgress = 1;
      completed = true;
    }
  } else {
    if (elapsed < cfg.hitstopEnd) {
      phase = 'slowmo_impact';
      timeScale = 0.02;
    } else if (elapsed < cfg.slowmoEnd) {
      phase = 'slowmo_impact';
      const t = (elapsed - cfg.hitstopEnd) / (cfg.slowmoEnd - cfg.hitstopEnd);
      timeScale = lerp(0.22, 0.4, t);
    } else if (elapsed < cfg.recallEnd) {
      phase = 'ko_recall';
      const t = (elapsed - cfg.slowmoEnd) / (cfg.recallEnd - cfg.slowmoEnd);
      timeScale = lerp(0.55, 0.85, t);
      recallProgress = clamp01(t);
    } else if (elapsed < cfg.totalDuration) {
      phase = 'ko_recall';
      timeScale = 1.0;
      recallProgress = 1;
      cameraReturnProgress = clamp01(
        (elapsed - cfg.recallEnd) / Math.max(0.01, cfg.totalDuration - cfg.recallEnd)
      );
    } else {
      phase = 'ko_recall';
      timeScale = 1.0;
      recallProgress = 1;
      cameraReturnProgress = 1;
      completed = true;
    }
  }

  // Brief damped directional impact shake tapering cleanly over ~0.50s (disabled under reducedMotion)
  const impactShake =
    !state.reducedMotion && elapsed < 0.5 ? Math.pow(1 - elapsed / 0.5, 1.75) : 0;
  // Strictly ONE single <= 65ms non-strobing flash on match-end 'full' only
  const impactFlashActive = Boolean(
    !state.reducedMotion && mode === 'full' && state.isMatchEnd && elapsed < 0.065
  );

  return {
    ...state,
    elapsed,
    phase,
    timeScale,
    canSkip: elapsed >= cfg.skipUnlockSec,
    impactFlashActive,
    recallProgress,
    cameraReturnProgress,
    exitFadeProgress,
    impactShake,
    completed,
  };
}
