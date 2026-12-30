/**
 * Pokémon Legends — V2 "Ultra Cinema" K.O. Finisher Engine
 *
 * Single source of truth for:
 *  1. `Cinematic K.O.` user preference (`localStorage: pl_cinematic_ko_mode`):
 *     `'full' | 'compact' | 'off'` (defaults to `'full'`).
 *  2. Monotonic, pause-safe, reduced-motion-safe finisher timeline state machine
 *     driven strictly by real unscaled `rawDt` (clamped <= 0.05s) so camera motion,
 *     letterbox bars, impact frame, recall vortex, and spotlight stay locked at 60 FPS
 *     while combat `timeScale` warps down to 0.02x–0.30x.
 *  3. Photosensitivity guardrail: at most ONE brief non-strobing sakuga impact frame
 *     (<= 65ms, 0.450s..0.515s on match-end `'full'` only), automatically disabled under
 *     `prefers-reduced-motion: reduce`, `'compact'`, or `'off'`.
 *  4. Adaptive contextual callout resolver (`FLAWLESS SWEEP`, `CLUTCH FINISH`,
 *     `CRITICAL K.O.`, `SUPER EFFECTIVE FINISH`, `MATCH VICTORY • CHAMPION`, `DEFEAT`).
 *  5. Viewport-clamped stage transform calculator (`scale` / `translateX` / `translateY` /
 *     `hudOpacity`) preventing Mega/large sprites from clipping on 1280x720 or 360x800.
 *  6. Pooled, zero-allocation-per-frame `<canvas>` type-tinted VFX particle renderer
 *     capped at <= 45 particles (mobile, DPR <= 1.5) and <= 110 particles (desktop, DPR <= 2).
 */

export type CinematicKoMode = 'full' | 'compact' | 'off';

export const CINEMATIC_KO_STORAGE_KEY = 'pl_cinematic_ko_mode';

const VALID_CINEMATIC_MODES: ReadonlySet<string> = new Set(['full', 'compact', 'off']);

type ModeListener = (mode: CinematicKoMode) => void;
const modeListeners = new Set<ModeListener>();

export function normalizeCinematicKoMode(value: unknown): CinematicKoMode {
  const s = String(value || '').trim().toLowerCase();
  return VALID_CINEMATIC_MODES.has(s) ? (s as CinematicKoMode) : 'full';
}

export function getCinematicKoMode(): CinematicKoMode {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return normalizeCinematicKoMode(window.localStorage.getItem(CINEMATIC_KO_STORAGE_KEY));
    }
  } catch {
    // Ignore storage errors (private mode / SSR)
  }
  return 'full';
}

export function setCinematicKoMode(mode: CinematicKoMode): CinematicKoMode {
  const safe = normalizeCinematicKoMode(mode);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(CINEMATIC_KO_STORAGE_KEY, safe);
    }
  } catch {
    // Ignore storage errors
  }
  modeListeners.forEach((fn) => {
    try {
      fn(safe);
    } catch {
      // Ignore subscriber errors
    }
  });
  return safe;
}

export function subscribeCinematicKoMode(listener: ModeListener): () => void {
  modeListeners.add(listener);
  return () => {
    modeListeners.delete(listener);
  };
}

export type UltraFinisherPhase =
  | 'none'
  | 'anticipation_cutin'
  | 'hitstop_impact'
  | 'slowmo_impact'
  | 'ko_recall'
  | 'dramatic_breath'
  | 'winner_spotlight'
  | 'round_settle'
  | 'fade_out'
  | 'exit_fade';

export const MAX_IMPACT_FLASH_MS = 65;

export const ULTRA_FINISHER_TIMINGS = Object.freeze({
  full: Object.freeze({
    midRound: Object.freeze({
      cutinEnd: 0,
      hitstopEnd: 0.12,
      impactFlashStart: -1,
      impactFlashEnd: -1,
      slowmoEnd: 0.58,
      recallEnd: 1.18,
      breathEnd: 1.18,
      spotlightEnd: 1.18,
      totalDuration: 1.35,
      skipUnlockSec: 0.3,
      skipFadeDuration: 0.16,
    }),
    matchEnd: Object.freeze({
      cutinEnd: 0.45,
      hitstopEnd: 0.62,
      impactFlashStart: 0.45,
      impactFlashEnd: 0.515, // Strictly 65ms max single frame!
      slowmoEnd: 2.05,
      recallEnd: 3.45,
      breathEnd: 3.63, // ~180ms dramatic quiet breath
      spotlightEnd: 5.4,
      totalDuration: 5.85,
      skipUnlockSec: 0.6,
      skipFadeDuration: 0.24,
    }),
  }),
  compact: Object.freeze({
    midRound: Object.freeze({
      cutinEnd: 0,
      hitstopEnd: 0.08,
      impactFlashStart: -1,
      impactFlashEnd: -1,
      slowmoEnd: 0.32,
      recallEnd: 0.72,
      breathEnd: 0.72,
      spotlightEnd: 0.72,
      totalDuration: 0.85,
      skipUnlockSec: 0.25,
      skipFadeDuration: 0.14,
    }),
    matchEnd: Object.freeze({
      cutinEnd: 0, // Skips anime cut-in
      hitstopEnd: 0.12,
      impactFlashStart: -1, // Skips monochrome impact frame
      impactFlashEnd: -1,
      slowmoEnd: 0.78,
      recallEnd: 1.55,
      breathEnd: 1.55,
      spotlightEnd: 2.55,
      totalDuration: 2.9,
      skipUnlockSec: 0.35,
      skipFadeDuration: 0.2,
    }),
  }),
  off: Object.freeze({
    midRound: Object.freeze({
      cutinEnd: 0,
      hitstopEnd: 0,
      impactFlashStart: -1,
      impactFlashEnd: -1,
      slowmoEnd: 0,
      recallEnd: 0.32,
      breathEnd: 0.32,
      spotlightEnd: 0.32,
      totalDuration: 0.4,
      skipUnlockSec: 0.15,
      skipFadeDuration: 0.12,
    }),
    matchEnd: Object.freeze({
      cutinEnd: 0,
      hitstopEnd: 0,
      impactFlashStart: -1,
      impactFlashEnd: -1,
      slowmoEnd: 0,
      recallEnd: 0.24,
      breathEnd: 0.24,
      spotlightEnd: 0.24,
      totalDuration: 0.4,
      skipUnlockSec: 0.15,
      skipFadeDuration: 0.12,
    }),
  }),
});

export interface AdaptiveCalloutInput {
  isPlayerWinner: boolean;
  isMatchEnd: boolean;
  isCritical?: boolean;
  isSuperEffective?: boolean;
  winnerHpPct?: number;
  isFlawlessSweep?: boolean;
  isClutchComeback?: boolean;
}

export interface AdaptiveCalloutResult {
  eyebrow: string;
  subBadge: string | null;
  tier: 'flawless' | 'clutch' | 'critical' | 'super_effective' | 'champion' | 'defeat';
}

export function resolveAdaptiveCallout({
  isPlayerWinner,
  isMatchEnd,
  isCritical = false,
  isSuperEffective = false,
  winnerHpPct = 50,
  isFlawlessSweep = false,
  isClutchComeback = false,
}: AdaptiveCalloutInput): AdaptiveCalloutResult {
  const clutch = Boolean(isClutchComeback || (Number.isFinite(winnerHpPct) && winnerHpPct > 0 && winnerHpPct <= 15));

  const subBadge = isCritical
    ? 'CRITICAL HIT'
    : isSuperEffective
      ? 'SUPER EFFECTIVE'
      : clutch
        ? 'LAST-STAND CLUTCH'
        : null;

  if (!isPlayerWinner) {
    if (isMatchEnd) {
      return { eyebrow: 'DEFEAT', subBadge, tier: 'defeat' };
    }
    return { eyebrow: 'ROUND LOST', subBadge, tier: 'defeat' };
  }

  if (isMatchEnd && isFlawlessSweep) {
    return { eyebrow: 'FLAWLESS SWEEP', subBadge, tier: 'flawless' };
  }
  if (clutch) {
    return { eyebrow: 'CLUTCH FINISH', subBadge: subBadge || 'LAST-STAND CLUTCH', tier: 'clutch' };
  }
  if (isCritical) {
    return { eyebrow: 'CRITICAL K.O.', subBadge: 'CRITICAL HIT', tier: 'critical' };
  }
  if (isSuperEffective) {
    return {
      eyebrow: 'SUPER EFFECTIVE FINISH',
      subBadge: 'SUPER EFFECTIVE',
      tier: 'super_effective',
    };
  }
  return {
    eyebrow: isMatchEnd ? 'MATCH VICTORY • CHAMPION' : 'ROUND VICTORY',
    subBadge,
    tier: 'champion',
  };
}

export interface UltraFinisherActor {
  side: 'p1' | 'p2' | 'A' | 'B';
  name: string;
  pokemonId: number;
  baseSpeciesId?: number | null;
  artworkUrl?: string;
  primaryType?: string;
  hpPct?: number;
  /** Normalized stage coordinates 0..1 */
  normX: number;
  normY: number;
}

export interface UltraFinisherState {
  koKey: string;
  mode: CinematicKoMode;
  isMatchEnd: boolean;
  reducedMotion: boolean;
  phase: UltraFinisherPhase;
  elapsed: number;
  timeScale: number;
  canSkip: boolean;
  impactFlashActive: boolean;
  impactFlashConsumed: boolean;
  recallProgress: number; // 0..1
  settleProgress: number; // 0..1
  exitFadeProgress: number; // 0..1
  shakeAmount: number; // 0..1 damped directional shake
  skippingOut: boolean;
  skipFadeElapsed: number;
  completed: boolean;
  winner: UltraFinisherActor;
  loser: UltraFinisherActor;
  impactNormX: number;
  impactNormY: number;
  finishingMoveName: string;
  finishingMoveType: string;
  scoreLabel: string;
  isPlayerWinner: boolean;
  isCritical: boolean;
  isSuperEffective: boolean;
  isFlawlessSweep: boolean;
  isClutchComeback: boolean;
  callout: AdaptiveCalloutResult;
}

export function createUltraFinisherState({
  koKey,
  mode = getCinematicKoMode(),
  isMatchEnd,
  reducedMotion = false,
  winner,
  loser,
  impactNormX,
  impactNormY,
  finishingMoveName,
  finishingMoveType = 'normal',
  scoreLabel = '',
  isPlayerWinner = true,
  isCritical = false,
  isSuperEffective = false,
  isFlawlessSweep = false,
  isClutchComeback = false,
}: {
  koKey: string;
  mode?: CinematicKoMode;
  isMatchEnd: boolean;
  reducedMotion?: boolean;
  winner: UltraFinisherActor;
  loser: UltraFinisherActor;
  impactNormX?: number;
  impactNormY?: number;
  finishingMoveName?: string | null;
  finishingMoveType?: string | null;
  scoreLabel?: string | null;
  isPlayerWinner?: boolean;
  isCritical?: boolean;
  isSuperEffective?: boolean;
  isFlawlessSweep?: boolean;
  isClutchComeback?: boolean;
}): UltraFinisherState {
  const safeMode = normalizeCinematicKoMode(mode);
  const cfg = ULTRA_FINISHER_TIMINGS[safeMode][isMatchEnd ? 'matchEnd' : 'midRound'];
  const initialPhase: UltraFinisherPhase =
    safeMode === 'off'
      ? 'ko_recall'
      : cfg.cutinEnd > 0
        ? 'anticipation_cutin'
        : 'hitstop_impact';
  const initialTimeScale =
    safeMode === 'off' ? 0.6 : cfg.cutinEnd > 0 ? 0.55 : safeMode === 'compact' ? 0.04 : 0.02;

  const callout = resolveAdaptiveCallout({
    isPlayerWinner: Boolean(isPlayerWinner),
    isMatchEnd: Boolean(isMatchEnd),
    isCritical,
    isSuperEffective,
    winnerHpPct: winner.hpPct ?? 50,
    isFlawlessSweep,
    isClutchComeback,
  });

  const safeImpactX =
    typeof impactNormX === 'number' && Number.isFinite(impactNormX)
      ? Math.max(0.15, Math.min(0.85, impactNormX))
      : Math.max(0.15, Math.min(0.85, (winner.normX + loser.normX) * 0.5));
  const safeImpactY =
    typeof impactNormY === 'number' && Number.isFinite(impactNormY)
      ? Math.max(0.2, Math.min(0.85, impactNormY))
      : Math.max(0.2, Math.min(0.85, (winner.normY + loser.normY) * 0.5));

  return {
    koKey,
    mode: safeMode,
    isMatchEnd: Boolean(isMatchEnd),
    reducedMotion: Boolean(reducedMotion),
    phase: initialPhase,
    elapsed: 0,
    timeScale: initialTimeScale,
    canSkip: false,
    impactFlashActive: false,
    impactFlashConsumed: false,
    recallProgress: 0,
    settleProgress: 0,
    exitFadeProgress: 0,
    shakeAmount: 0,
    skippingOut: false,
    skipFadeElapsed: 0,
    completed: false,
    winner: { ...winner },
    loser: { ...loser },
    impactNormX: safeImpactX,
    impactNormY: safeImpactY,
    finishingMoveName: String(finishingMoveName || 'Ultimate Strike'),
    finishingMoveType: String(finishingMoveType || winner.primaryType || 'normal').toLowerCase(),
    scoreLabel: String(scoreLabel || ''),
    isPlayerWinner: Boolean(isPlayerWinner),
    isCritical: Boolean(isCritical),
    isSuperEffective: Boolean(isSuperEffective),
    isFlawlessSweep: Boolean(isFlawlessSweep),
    isClutchComeback: Boolean(isClutchComeback),
    callout,
  };
}

export function beginUltraFinisherSkip(state: UltraFinisherState): UltraFinisherState {
  if (!state || state.completed) return state;
  if (!state.isMatchEnd || state.mode === 'off') {
    return {
      ...state,
      phase: state.isMatchEnd ? 'fade_out' : 'round_settle',
      timeScale: 1,
      impactFlashActive: false,
      recallProgress: 1,
      settleProgress: 1,
      exitFadeProgress: 1,
      shakeAmount: 0,
      completed: true,
    };
  }
  if (state.skippingOut) return state;
  return {
    ...state,
    phase: 'fade_out',
    timeScale: 1,
    impactFlashActive: false,
    recallProgress: 1,
    shakeAmount: 0,
    skippingOut: true,
    skipFadeElapsed: 0,
    exitFadeProgress: 0.08,
  };
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp01(t);
}

/**
 * Advance the Ultra Cinema finisher state by real unscaled `rawDtSec` (clamped <= 0.05s).
 * Note: callers MUST freeze calling this while `isPaused === true`.
 * On `2x` battle speed, pass `speedMultiplier <= 1.15` for `'full'` mode so cinema keeps its weight.
 */
export function advanceUltraFinisherState(
  state: UltraFinisherState,
  rawDtSec: number,
  speedMultiplier = 1
): UltraFinisherState {
  if (!state || state.completed || state.phase === 'none') return state;

  const safeRawDt = Math.max(0, Math.min(0.05, Number(rawDtSec) || 0));
  const clampedPace =
    state.mode === 'full'
      ? Math.max(0.5, Math.min(1.15, Number(speedMultiplier) || 1))
      : Math.max(0.5, Math.min(1.35, Number(speedMultiplier) || 1));
  const stepSec = safeRawDt * clampedPace;
  const cfg = ULTRA_FINISHER_TIMINGS[state.mode][state.isMatchEnd ? 'matchEnd' : 'midRound'];

  if (state.skippingOut) {
    const nextSkip = state.skipFadeElapsed + safeRawDt;
    const prog = clamp01(nextSkip / Math.max(0.05, cfg.skipFadeDuration));
    return {
      ...state,
      elapsed: state.elapsed + safeRawDt,
      phase: 'fade_out',
      timeScale: 1,
      impactFlashActive: false,
      recallProgress: 1,
      exitFadeProgress: prog,
      shakeAmount: 0,
      skipFadeElapsed: nextSkip,
      completed: nextSkip >= cfg.skipFadeDuration,
    };
  }

  const elapsed = state.elapsed + stepSec;

  if (state.mode === 'off') {
    const recallP = clamp01(elapsed / Math.max(0.05, cfg.recallEnd));
    const fadeP = state.isMatchEnd
      ? clamp01((elapsed - cfg.recallEnd) / Math.max(0.05, cfg.totalDuration - cfg.recallEnd))
      : 0;
    const completed = elapsed >= cfg.totalDuration;
    return {
      ...state,
      elapsed,
      phase: state.isMatchEnd && elapsed >= cfg.recallEnd ? 'fade_out' : 'ko_recall',
      timeScale: 0.75,
      canSkip: elapsed >= cfg.skipUnlockSec,
      impactFlashActive: false,
      recallProgress: recallP,
      settleProgress: completed ? 1 : 0,
      exitFadeProgress: fadeP,
      shakeAmount: 0,
      completed,
    };
  }

  let phase: UltraFinisherPhase = 'slowmo_impact';
  let timeScale = 1;
  let recallProgress = 0;
  let settleProgress = 0;
  let exitFadeProgress = 0;
  let completed = false;
  let shakeAmount = 0;

  if (state.isMatchEnd) {
    if (cfg.cutinEnd > 0 && elapsed < cfg.cutinEnd) {
      phase = 'anticipation_cutin';
      timeScale = 0.55;
    } else if (elapsed < cfg.hitstopEnd) {
      phase = 'hitstop_impact';
      timeScale = state.mode === 'compact' ? 0.04 : 0.02;
      shakeAmount = state.reducedMotion ? 0 : 1;
    } else if (elapsed < cfg.slowmoEnd) {
      phase = 'slowmo_impact';
      const t = (elapsed - cfg.hitstopEnd) / Math.max(0.01, cfg.slowmoEnd - cfg.hitstopEnd);
      timeScale = state.mode === 'compact' ? lerp(0.2, 0.42, t) : lerp(0.14, 0.3, t);
      const shakeElapsed = elapsed - cfg.hitstopEnd;
      shakeAmount = !state.reducedMotion && shakeElapsed < 0.42 ? Math.pow(1 - shakeElapsed / 0.42, 1.8) : 0;
    } else if (elapsed < cfg.recallEnd) {
      phase = 'ko_recall';
      const t = (elapsed - cfg.slowmoEnd) / Math.max(0.01, cfg.recallEnd - cfg.slowmoEnd);
      timeScale = lerp(0.5, 0.85, t);
      recallProgress = clamp01(t);
    } else if (cfg.breathEnd > cfg.recallEnd && elapsed < cfg.breathEnd) {
      phase = 'dramatic_breath';
      timeScale = 0.9;
      recallProgress = 1;
    } else if (elapsed < cfg.spotlightEnd) {
      phase = 'winner_spotlight';
      timeScale = 1.0;
      recallProgress = 1;
    } else if (elapsed < cfg.totalDuration) {
      phase = 'fade_out';
      timeScale = 1.0;
      recallProgress = 1;
      exitFadeProgress = clamp01(
        (elapsed - cfg.spotlightEnd) / Math.max(0.01, cfg.totalDuration - cfg.spotlightEnd)
      );
    } else {
      phase = 'fade_out';
      timeScale = 1.0;
      recallProgress = 1;
      exitFadeProgress = 1;
      completed = true;
    }
  } else {
    if (elapsed < cfg.hitstopEnd) {
      phase = 'hitstop_impact';
      timeScale = state.mode === 'compact' ? 0.04 : 0.02;
      shakeAmount = state.reducedMotion ? 0 : 0.75;
    } else if (elapsed < cfg.slowmoEnd) {
      phase = 'slowmo_impact';
      const t = (elapsed - cfg.hitstopEnd) / Math.max(0.01, cfg.slowmoEnd - cfg.hitstopEnd);
      timeScale = state.mode === 'compact' ? lerp(0.25, 0.55, t) : lerp(0.2, 0.45, t);
      const shakeElapsed = elapsed - cfg.hitstopEnd;
      shakeAmount = !state.reducedMotion && shakeElapsed < 0.25 ? Math.pow(1 - shakeElapsed / 0.25, 1.8) : 0;
    } else if (elapsed < cfg.recallEnd) {
      phase = 'ko_recall';
      const t = (elapsed - cfg.slowmoEnd) / Math.max(0.01, cfg.recallEnd - cfg.slowmoEnd);
      timeScale = lerp(0.55, 0.85, t);
      recallProgress = clamp01(t);
    } else if (elapsed < cfg.totalDuration) {
      phase = 'round_settle';
      const t = (elapsed - cfg.recallEnd) / Math.max(0.01, cfg.totalDuration - cfg.recallEnd);
      timeScale = lerp(0.85, 1.0, t);
      recallProgress = 1;
      settleProgress = clamp01(t);
    } else {
      phase = 'round_settle';
      timeScale = 1.0;
      recallProgress = 1;
      settleProgress = 1;
      completed = true;
    }
  }

  // Strictly ONE single <= 65ms impact flash per match-end 'full' KO, never under reducedMotion
  const inFlashWindow =
    !state.reducedMotion &&
    state.mode === 'full' &&
    state.isMatchEnd &&
    cfg.impactFlashStart >= 0 &&
    elapsed >= cfg.impactFlashStart &&
    elapsed < cfg.impactFlashEnd;

  const impactFlashActive = Boolean(inFlashWindow);
  const impactFlashConsumed = state.impactFlashConsumed || impactFlashActive;

  return {
    ...state,
    elapsed,
    phase,
    timeScale,
    canSkip: elapsed >= cfg.skipUnlockSec,
    impactFlashActive,
    impactFlashConsumed,
    recallProgress,
    settleProgress,
    exitFadeProgress,
    shakeAmount,
    completed,
  };
}

export interface StageCameraTransform {
  scale: number;
  translateX: number; // px
  translateY: number; // px
  hudOpacity: number; // 0..1
}

/**
 * Compute GPU-accelerated `transform` & HUD dim opacity for Auto Battle's stage wrapper.
 * Strictly clamps pan so enlarged Mega/Legendary sprites stay safely inside the viewport
 * on both desktop (1280x720) and mobile (360x800).
 */
export function computeStageCameraTransform(
  state: UltraFinisherState | null,
  {
    stageW,
    stageH,
    isMobile = false,
  }: {
    stageW: number;
    stageH: number;
    isMobile?: boolean;
  }
): StageCameraTransform {
  if (!state || state.phase === 'none' || state.mode === 'off') {
    return { scale: 1, translateX: 0, translateY: 0, hudOpacity: 1 };
  }

  const w = Math.max(320, stageW || 960);
  const h = Math.max(180, stageH || 540);

  if (state.reducedMotion) {
    // Respect prefers-reduced-motion: gentle dim only, zero heavy zoom or shake swings
    const hudOpacity =
      state.phase === 'slowmo_impact' ||
      state.phase === 'hitstop_impact' ||
      state.phase === 'winner_spotlight'
        ? 0.32
        : 0.75;
    return { scale: 1, translateX: 0, translateY: 0, hudOpacity };
  }

  let targetScale = 1;
  let focusX = 0.5;
  let focusY = 0.5;
  let hudOpacity = 1;

  if (state.isMatchEnd) {
    switch (state.phase) {
      case 'anticipation_cutin':
        targetScale = isMobile ? 1.07 : 1.09;
        focusX = state.winner.normX;
        focusY = state.winner.normY;
        hudOpacity = 0.45;
        break;
      case 'hitstop_impact':
      case 'slowmo_impact':
        targetScale = isMobile ? 1.2 : 1.28;
        focusX = state.impactNormX;
        focusY = state.impactNormY;
        hudOpacity = 0.22;
        break;
      case 'ko_recall':
        targetScale = isMobile ? 1.05 : 1.06;
        focusX = state.loser.normX;
        focusY = state.loser.normY;
        hudOpacity = 0.35;
        break;
      case 'dramatic_breath':
        targetScale = isMobile ? 1.08 : 1.1;
        focusX = lerp(state.loser.normX, state.winner.normX, 0.45);
        focusY = lerp(state.loser.normY, state.winner.normY, 0.45);
        hudOpacity = 0.25;
        break;
      case 'winner_spotlight':
      case 'fade_out':
      case 'exit_fade':
        targetScale = isMobile ? 1.24 : 1.32;
        focusX = state.winner.normX;
        focusY = state.winner.normY;
        hudOpacity = 0.18;
        break;
      default:
        targetScale = 1;
        hudOpacity = 1;
    }
  } else {
    switch (state.phase) {
      case 'hitstop_impact':
      case 'slowmo_impact':
        targetScale = isMobile ? 1.12 : 1.16;
        focusX = state.impactNormX;
        focusY = state.impactNormY;
        hudOpacity = 0.35;
        break;
      case 'ko_recall':
        targetScale = 1.05;
        focusX = state.loser.normX;
        focusY = state.loser.normY;
        hudOpacity = 0.55;
        break;
      case 'round_settle':
        targetScale = lerp(1.05, 1, state.settleProgress);
        focusX = lerp(state.winner.normX, 0.5, state.settleProgress);
        focusY = lerp(state.winner.normY, 0.5, state.settleProgress);
        hudOpacity = lerp(0.55, 1, state.settleProgress);
        break;
      default:
        targetScale = 1;
        hudOpacity = 1;
    }
  }

  // Clamp translation to max overflow of scaled canvas so edges never show black gaps or clip sprites
  const maxPanX = Math.max(0, ((targetScale - 1) * w) / 2) * 0.82;
  const maxPanY = Math.max(0, ((targetScale - 1) * h) / 2) * 0.78;
  const rawPanX = (0.5 - focusX) * w * (targetScale - 1) * 1.15;
  const rawPanY = (0.5 - focusY) * h * (targetScale - 1) * 0.95;

  let tx = Math.max(-maxPanX, Math.min(maxPanX, rawPanX));
  let ty = Math.max(-maxPanY, Math.min(maxPanY, rawPanY));

  if (state.shakeAmount > 0.01) {
    const amp = (state.isMatchEnd ? 11 : 6.5) * state.shakeAmount * (isMobile ? 0.65 : 1);
    const t = state.elapsed * 58;
    tx += Math.sin(t * 1.7) * amp;
    ty += Math.cos(t * 2.3) * amp * 0.65;
  }

  return {
    scale: Number(targetScale.toFixed(4)),
    translateX: Math.round(tx * 10) / 10,
    translateY: Math.round(ty * 10) / 10,
    hudOpacity,
  };
}

export type TypeVfxFamily = 'fire' | 'water' | 'electric' | 'psychic' | 'fighting' | 'grass';

export interface TypeVfxProfile {
  family: TypeVfxFamily;
  primary: string;
  secondary: string;
  glow: string;
  craterStroke: string;
  bannerGradient: string;
}

export function resolveTypeVfxProfile(moveType?: string | null): TypeVfxProfile {
  const t = String(moveType || 'normal').toLowerCase();
  if (t === 'fire' || t === 'dragon') {
    return {
      family: 'fire',
      primary: '#fb923c',
      secondary: '#fde047',
      glow: 'rgba(251, 146, 60, 0.75)',
      craterStroke: 'rgba(251, 113, 33, 0.78)',
      bannerGradient: 'from-orange-500/90 via-amber-400/85 to-rose-500/90',
    };
  }
  if (t === 'water' || t === 'ice') {
    return {
      family: 'water',
      primary: '#38bdf8',
      secondary: '#e0f2fe',
      glow: 'rgba(56, 189, 248, 0.78)',
      craterStroke: 'rgba(103, 232, 249, 0.78)',
      bannerGradient: 'from-sky-500/90 via-cyan-300/85 to-blue-600/90',
    };
  }
  if (t === 'electric') {
    return {
      family: 'electric',
      primary: '#facc15',
      secondary: '#fef9c3',
      glow: 'rgba(250, 204, 21, 0.85)',
      craterStroke: 'rgba(253, 224, 71, 0.82)',
      bannerGradient: 'from-amber-400/95 via-yellow-200/90 to-cyan-400/90',
    };
  }
  if (t === 'psychic' || t === 'ghost' || t === 'fairy') {
    return {
      family: 'psychic',
      primary: '#e879f9',
      secondary: '#c084fc',
      glow: 'rgba(232, 121, 249, 0.78)',
      craterStroke: 'rgba(192, 132, 252, 0.78)',
      bannerGradient: 'from-fuchsia-500/90 via-purple-400/85 to-pink-400/90',
    };
  }
  if (t === 'grass' || t === 'flying' || t === 'dark' || t === 'bug' || t === 'poison') {
    return {
      family: 'grass',
      primary: t === 'dark' ? '#a78bfa' : '#34d399',
      secondary: t === 'dark' ? '#e2e8f0' : '#bef264',
      glow: t === 'dark' ? 'rgba(139, 92, 246, 0.72)' : 'rgba(52, 211, 153, 0.75)',
      craterStroke: t === 'dark' ? 'rgba(139, 92, 246, 0.75)' : 'rgba(52, 211, 153, 0.75)',
      bannerGradient:
        t === 'dark'
          ? 'from-violet-600/90 via-slate-400/80 to-indigo-500/90'
          : 'from-emerald-500/90 via-teal-300/85 to-lime-400/90',
    };
  }
  // fighting / steel / normal / rock / ground
  return {
    family: 'fighting',
    primary: '#f43f5e',
    secondary: '#fde68a',
    glow: 'rgba(244, 63, 94, 0.75)',
    craterStroke: 'rgba(248, 113, 113, 0.78)',
    bannerGradient: 'from-rose-500/90 via-amber-300/85 to-cyan-400/90',
  };
}

interface PooledParticle {
  active: boolean;
  kind: 'ember' | 'shard' | 'bolt' | 'orb' | 'ring' | 'leaf' | 'confetti';
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rotation: number;
  vRot: number;
  life: number;
  maxLife: number;
  color: string;
}

/**
 * Pooled `<canvas>` VFX system for `FinisherCinematicOverlay` — zero GC churn per frame,
 * strictly bounded particle budget (<= 45 mobile, <= 110 desktop).
 */
export class FinisherParticlePool {
  public readonly maxParticles: number;
  private readonly pool: PooledParticle[];

  constructor(isMobile: boolean) {
    this.maxParticles = isMobile ? 45 : 110;
    this.pool = Array.from({ length: this.maxParticles }, () => ({
      active: false,
      kind: 'ember',
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      size: 4,
      rotation: 0,
      vRot: 0,
      life: 0,
      maxLife: 1,
      color: '#fde047',
    }));
  }

  public clear(): void {
    for (let i = 0; i < this.pool.length; i += 1) {
      this.pool[i].active = false;
    }
  }

  private alloc(): PooledParticle | null {
    for (let i = 0; i < this.pool.length; i += 1) {
      if (!this.pool[i].active) return this.pool[i];
    }
    return null;
  }

  public spawnImpactBurst(
    cx: number,
    cy: number,
    moveType: string,
    intensity = 1
  ): void {
    const profile = resolveTypeVfxProfile(moveType);
    const count = Math.min(this.maxParticles, Math.round((this.maxParticles * 0.65) * intensity));

    // Shockwave ring
    const ring = this.alloc();
    if (ring) {
      ring.active = true;
      ring.kind = 'ring';
      ring.x = cx;
      ring.y = cy;
      ring.vx = 0;
      ring.vy = 0;
      ring.size = 18;
      ring.rotation = 0;
      ring.vRot = 0;
      ring.life = 0;
      ring.maxLife = 0.65;
      ring.color = profile.primary;
    }

    for (let i = 0; i < count; i += 1) {
      const p = this.alloc();
      if (!p) break;
      const ang = (Math.PI * 2 * i) / Math.max(1, count) + (Math.random() - 0.5) * 0.45;
      const spd = 85 + Math.random() * 240 * intensity;
      p.active = true;
      p.x = cx + (Math.random() - 0.5) * 20;
      p.y = cy + (Math.random() - 0.5) * 20;
      p.vx = Math.cos(ang) * spd;
      p.vy = Math.sin(ang) * spd - (profile.family === 'fire' ? 55 : 10);
      p.rotation = Math.random() * Math.PI * 2;
      p.vRot = (Math.random() - 0.5) * 7;
      p.life = 0;
      p.maxLife = 0.55 + Math.random() * 0.7;
      p.color = i % 3 === 0 ? profile.secondary : profile.primary;

      switch (profile.family) {
        case 'fire':
          p.kind = 'ember';
          p.size = 3.5 + Math.random() * 5.5;
          break;
        case 'water':
          p.kind = 'shard';
          p.size = 5 + Math.random() * 6;
          break;
        case 'electric':
          p.kind = 'bolt';
          p.size = 9 + Math.random() * 10;
          break;
        case 'psychic':
          p.kind = 'orb';
          p.size = 4.5 + Math.random() * 6.5;
          break;
        case 'grass':
          p.kind = 'leaf';
          p.size = 6 + Math.random() * 6;
          break;
        default:
          p.kind = 'shard';
          p.size = 5 + Math.random() * 7;
          break;
      }
    }
  }

  public spawnSpotlightSpark(w: number, h: number, isPlayerWinner: boolean): void {
    const p = this.alloc();
    if (!p) return;
    const palette = isPlayerWinner
      ? ['#fde047', '#38bdf8', '#f59e0b', '#e0f2fe']
      : ['#fb7185', '#c084fc', '#f43f5e', '#e9d5ff'];
    p.active = true;
    p.kind = 'confetti';
    p.x = Math.random() * w;
    p.y = h * (0.12 + Math.random() * 0.75);
    p.vx = (Math.random() - 0.5) * 28;
    p.vy = -24 - Math.random() * 44;
    p.size = 3 + Math.random() * 4.5;
    p.rotation = Math.random() * Math.PI * 2;
    p.vRot = (Math.random() - 0.5) * 5;
    p.life = 0;
    p.maxLife = 1.2 + Math.random() * 0.9;
    p.color = palette[Math.floor(Math.random() * palette.length)];
  }

  public stepAndDraw(ctx: CanvasRenderingContext2D, dtSec: number): void {
    const dt = Math.max(0, Math.min(0.05, dtSec));
    for (let i = 0; i < this.pool.length; i += 1) {
      const p = this.pool[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        continue;
      }
      const alpha = Math.max(0, 1 - p.life / p.maxLife);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.96;
      p.vy *= 0.96;
      p.rotation += p.vRot * dt;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);

      if (p.kind === 'ring') {
        p.size += dt * 360;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1.5, 4.5 * alpha);
        ctx.beginPath();
        ctx.arc(0, 0, p.size, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.kind === 'bolt') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(-p.size, -p.size * 0.4);
        ctx.lineTo(-p.size * 0.15, p.size * 0.1);
        ctx.lineTo(p.size * 0.2, -p.size * 0.2);
        ctx.lineTo(p.size, p.size * 0.5);
        ctx.stroke();
      } else if (p.kind === 'shard' || p.kind === 'leaf') {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(0, -p.size);
        ctx.lineTo(p.size * 0.5, 0);
        ctx.lineTo(0, p.size);
        ctx.lineTo(-p.size * 0.5, 0);
        ctx.closePath();
        ctx.fill();
      } else if (p.kind === 'confetti') {
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size, -p.size * 0.45, p.size * 2, p.size * 0.9);
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(0, 0, p.size, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }
}
