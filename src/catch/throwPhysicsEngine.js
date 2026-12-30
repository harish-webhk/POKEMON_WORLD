/**
 * PokéCatch Real Manual Throw Physics Engine
 * Handles pointer/touch drag sampling, circular spin detection (`atan2`),
 * 3D ballistic + Magnus curveball trajectory simulation, depth-plane collision
 * (`near` / `mid` / `far`), and shrinking ring precision bonuses.
 *
 * ZERO click-to-auto-catch: short taps/clicks without drag velocity return
 * `validThrow: false` and gently reset the ball into the trainer's hand.
 */

export const MIN_THROW_DRAG_PX = 34;
export const MIN_THROW_UPWARD_PX = 24;
export const MIN_THROW_VELOCITY_PX_S = 180;
export const CURVEBALL_SPIN_THRESHOLD = 0.35;
export const CURVEBALL_MULTIPLIER = 1.7;

export const DEPTH_TARGET_PROFILES = Object.freeze({
  near: { zTarget: -1.35, idealPower: 0.72, minPower: 0.42, maxPower: 1.18, hitRadius: 0.92, label: 'Near' },
  mid: { zTarget: -1.85, idealPower: 0.96, minPower: 0.62, maxPower: 1.44, hitRadius: 0.88, label: 'Mid' },
  far: { zTarget: -2.4, idealPower: 1.24, minPower: 0.86, maxPower: 1.78, hitRadius: 0.84, label: 'Far' },
});

/**
 * Evaluate shrinking target ring precision bonus on valid impact.
 * - <= 30% -> EXCELLENT! (1.85x)
 * - <= 60% -> GREAT! (1.5x)
 * - <= 95% -> NICE! (1.2x)
 * - Outside ring on body -> Standard Hit (1.0x)
 */
export function evaluatePrecisionRing(ringRatio = 0.5, hitOffsetNormalized = 0.25) {
  const r = Math.max(0.12, Math.min(1.0, Number(ringRatio) || 0.5));
  const distFromCenter = Math.max(0, Number(hitOffsetNormalized) || 0);
  // Ball landed inside the colored shrinking inner ring if its center offset <= ring radius
  const insideColoredRing = distFromCenter <= r * 0.98;

  if (insideColoredRing && r <= 0.30) {
    return { tier: 'excellent', label: 'EXCELLENT!', multiplier: 1.85, bonusXp: 120, insideRing: true };
  }
  if (insideColoredRing && r <= 0.60) {
    return { tier: 'great', label: 'GREAT!', multiplier: 1.5, bonusXp: 65, insideRing: true };
  }
  if (insideColoredRing && r <= 0.95) {
    return { tier: 'nice', label: 'NICE!', multiplier: 1.2, bonusXp: 30, insideRing: true };
  }
  return { tier: 'hit', label: 'SOLID HIT', multiplier: 1.0, bonusXp: 10, insideRing: false };
}

/**
 * Compute live ring color reflecting current catch probability (shifts greener when Razz/Golden Razz applied).
 */
export function getRingColorMeta(catchChance = 0.5) {
  const pct = Math.round(Math.max(0, Math.min(1, Number(catchChance || 0))) * 100);
  if (pct >= 68) {
    return { label: 'EASY', pct, colorClass: 'text-emerald-300', ringHex: '#34D399' };
  }
  if (pct >= 42) {
    return { label: 'MEDIUM', pct, colorClass: 'text-amber-300', ringHex: '#FACC15' };
  }
  if (pct >= 22) {
    return { label: 'HARD', pct, colorClass: 'text-orange-400', ringHex: '#FB923C' };
  }
  return { label: 'VERY HARD', pct, colorClass: 'text-rose-400', ringHex: '#F43F5E' };
}

/**
 * Accumulate circular spin charge (`-1.0` CCW to `+1.0` CW) from pointer trail samples
 * using `atan2` angular deltas around the drag centroid.
 */
export function computeSpinChargeFromSamples(samples = []) {
  if (!Array.isArray(samples) || samples.length < 4) return 0;
  const recent = samples.slice(-28);

  let cx = 0;
  let cy = 0;
  for (const pt of recent) {
    cx += pt.x;
    cy += pt.y;
  }
  cx /= recent.length;
  cy /= recent.length;

  let totalAngle = 0;
  let prevAngle = null;
  let validSteps = 0;

  for (const pt of recent) {
    const dx = pt.x - cx;
    const dy = pt.y - cy;
    const radius = Math.hypot(dx, dy);
    if (radius < 10) continue;
    const angle = Math.atan2(dy, dx);
    if (prevAngle !== null) {
      let delta = angle - prevAngle;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      totalAngle += delta;
      validSteps += 1;
    }
    prevAngle = angle;
  }

  if (validSteps < 3) return 0;
  // ~1.15 full revolutions (~7.2 rad) reaches max spin charge +/- 1.0
  const normalized = totalAngle / 6.2;
  return Math.max(-1, Math.min(1, Number(normalized.toFixed(3))));
}

/**
 * Compute release vector & power from recent pointer samples (last ~100ms).
 * Rejects plain clicks or downward/tiny taps (`validThrow: false`).
 */
export function computeThrowFromPointerSamples({
  startPoint,
  endPoint,
  samples = [],
  spinCharge = 0,
  viewportHeight = 800,
  viewportWidth = 1280,
}) {
  if (!startPoint || !endPoint) {
    return { validThrow: false, reason: 'no_drag' };
  }

  const totalDx = endPoint.x - startPoint.x;
  const totalDy = startPoint.y - endPoint.y; // positive = upward swipe
  const totalDrag = Math.hypot(totalDx, totalDy);

  // Use recent ~110ms window for instantaneous release velocity
  const endT = endPoint.t || Date.now();
  const recent = (samples || []).filter((s) => endT - s.t <= 120);
  const refPoint = recent.length >= 2 ? recent[0] : startPoint;
  const dtSec = Math.max(0.025, (endT - (refPoint.t || endT - 60)) / 1000);
  const vx = (endPoint.x - refPoint.x) / dtSec; // px/s (+right)
  const vy = (refPoint.y - endPoint.y) / dtSec; // px/s (+upward)

  // Strict anti-auto-catch guard: clicking without dragging upward NEVER throws!
  const effectiveUpwardPx = Math.max(totalDy, refPoint.y - endPoint.y);
  if (
    totalDrag < MIN_THROW_DRAG_PX ||
    effectiveUpwardPx < MIN_THROW_UPWARD_PX ||
    vy < MIN_THROW_VELOCITY_PX_S
  ) {
    return {
      validThrow: false,
      reason: 'tap_too_short',
      hint: 'Drag upward to throw! Spin in circles to charge a Curveball!',
    };
  }

  const normH = Math.max(480, Number(viewportHeight) || 800);
  const normW = Math.max(320, Number(viewportWidth) || 1280);

  // Calibrated power factor (~0.30 weak flick, ~0.95 medium swipe, ~1.85 max power)
  const speedPower = vy / (normH * 1.45);
  const distPower = effectiveUpwardPx / (normH * 0.34);
  const power = Math.max(0.25, Math.min(2.05, Number((speedPower * 0.65 + distPower * 0.35).toFixed(3))));

  // Horizontal aim normalized (-1.5 far left .. +1.5 far right)
  const aimX = Math.max(
    -1.6,
    Math.min(1.6, Number(((vx / (normW * 1.25)) * 0.72 + (totalDx / (normW * 0.38)) * 0.28).toFixed(3)))
  );

  const clampedSpin = Math.max(-1, Math.min(1, Number(spinCharge || 0)));
  const isCurveball = Math.abs(clampedSpin) >= CURVEBALL_SPIN_THRESHOLD;

  return {
    validThrow: true,
    aimX,
    power,
    vx: Math.round(vx),
    vy: Math.round(vy),
    spinCharge: clampedSpin,
    isCurveball,
  };
}

/**
 * Resolve 3D-projected ballistic + Magnus-effect curveball collision against the active wild Pokémon.
 * Returns exact trajectory params AND outcome (`hit`, `short`, `over`, `wide_left`, `wide_right`, `deflected`).
 */
export function evaluateThrowOutcome({
  throwInput,
  distanceTier = 'mid',
  anchorX = 0,
  pokemonAttacking = false,
  isMasterBall = false,
}) {
  const profile = DEPTH_TARGET_PROFILES[distanceTier] || DEPTH_TARGET_PROFILES.mid;
  const spin = Number(throwInput?.spinCharge || 0);
  const isCurveball = Boolean(throwInput?.isCurveball || Math.abs(spin) >= CURVEBALL_SPIN_THRESHOLD);
  const power = Number(throwInput?.power || 0.9);
  const aimX = Number(throwInput?.aimX || 0);

  // Master Ball locks smoothly onto target once genuinely thrown (still requires real drag!)
  if (isMasterBall) {
    return {
      outcome: 'hit',
      isHit: true,
      isCurveball,
      curveMultiplier: isCurveball ? CURVEBALL_MULTIPLIER : 1.0,
      zTarget: profile.zTarget,
      landX: anchorX,
      landY: 0.28,
      lateralCurve: spin * 1.15,
      arcBoost: Math.max(1.2, profile.idealPower * 1.45),
      hitOffsetNormalized: 0.1,
      feedback: isCurveball ? 'CURVEBALL! MASTER LOCK!' : 'MASTER LOCK!',
    };
  }

  // Magnus lateral hook in world units:
  // CW spin (+spin) curves right-to-left (hooks left at landing) OR leftward-thrown curves right into center
  const lateralCurve = spin * 1.35;
  const rawLandX = aimX * 1.85 + lateralCurve * 0.72;
  const horizontalError = rawLandX - anchorX;

  // Check short / over power relative to Pokémon's distance tier (`near` / `mid` / `far`)
  const effectiveMinPower = profile.minPower * (isCurveball ? 0.93 : 1.0);
  const effectiveMaxPower = profile.maxPower * (isCurveball ? 1.06 : 1.0);

  if (power < effectiveMinPower) {
    const shortRatio = Math.max(0.28, power / profile.idealPower);
    return {
      outcome: 'short',
      isHit: false,
      isCurveball,
      curveMultiplier: 1.0,
      zTarget: 2.35 + (profile.zTarget - 2.35) * shortRatio,
      landX: rawLandX * 0.65,
      landY: -0.68,
      lateralCurve: lateralCurve * 0.55,
      arcBoost: Math.max(0.45, power * 1.1),
      hitOffsetNormalized: 1.5,
      feedback: `Too short! (${profile.label} target — swipe further!)`,
    };
  }

  if (power > effectiveMaxPower) {
    return {
      outcome: 'over',
      isHit: false,
      isCurveball,
      curveMultiplier: 1.0,
      zTarget: profile.zTarget - 1.35,
      landX: rawLandX,
      landY: 1.85,
      lateralCurve,
      arcBoost: Math.min(2.6, power * 1.4),
      hitOffsetNormalized: 1.6,
      feedback: 'Overshot! Ease back slightly on your throw.',
    };
  }

  if (Math.abs(horizontalError) > profile.hitRadius) {
    const wideSide = horizontalError < 0 ? 'wide_left' : 'wide_right';
    return {
      outcome: wideSide,
      isHit: false,
      isCurveball,
      curveMultiplier: 1.0,
      zTarget: profile.zTarget - 0.35,
      landX: rawLandX,
      landY: 0.15,
      lateralCurve,
      arcBoost: Math.max(0.95, power * 1.25),
      hitOffsetNormalized: Math.abs(horizontalError) / profile.hitRadius,
      feedback: wideSide === 'wide_left' ? 'Missed wide left!' : 'Missed wide right!',
    };
  }

  if (pokemonAttacking) {
    return {
      outcome: 'deflected',
      isHit: false,
      isCurveball,
      curveMultiplier: 1.0,
      zTarget: profile.zTarget + 0.25,
      landX: rawLandX,
      landY: 0.25,
      lateralCurve,
      arcBoost: Math.max(1.0, power * 1.3),
      hitOffsetNormalized: 1.2,
      feedback: 'Wild Pokémon swatted the ball away!',
    };
  }

  // Calibrated hit! Compute normalized offset from ring center for precision bonus
  const powerDelta = Math.abs(power - profile.idealPower) / Math.max(0.25, profile.idealPower * 0.55);
  const lateralDelta = Math.abs(horizontalError) / profile.hitRadius;
  const hitOffsetNormalized = Math.min(1.15, Number(Math.hypot(lateralDelta * 0.72, powerDelta * 0.55).toFixed(3)));

  return {
    outcome: 'hit',
    isHit: true,
    isCurveball,
    curveMultiplier: isCurveball ? CURVEBALL_MULTIPLIER : 1.0,
    zTarget: profile.zTarget,
    landX: anchorX + horizontalError * 0.5,
    landY: 0.28 + (power - profile.idealPower) * 0.35,
    lateralCurve,
    arcBoost: Math.max(1.05, Math.min(2.15, power * 1.42)),
    hitOffsetNormalized,
    feedback: isCurveball ? 'CURVEBALL! (+1.7×)' : null,
  };
}

/**
 * Sample a point `(x, y, z)` along the 3D-projected ballistic + Magnus curveball arc (`u` in `[0, 1]`).
 */
export function sampleBallArcPosition(u, trajectory) {
  const t = Math.max(0, Math.min(1, Number(u) || 0));
  const startZ = 2.35;
  const endZ = Number(trajectory?.zTarget ?? -1.85);
  const endX = Number(trajectory?.landX ?? 0);
  const endY = Number(trajectory?.landY ?? 0.25);
  const arcBoost = Number(trajectory?.arcBoost ?? 1.4);
  const lateralCurve = Number(trajectory?.lateralCurve ?? 0);

  // Smooth Magnus hook peaks mid-flight (`sin(pi * t)`) and curves into `endX`
  const magnusBow = Math.sin(t * Math.PI) * (-lateralCurve * 0.62);
  const x = endX * t + magnusBow;
  const z = startZ + (endZ - startZ) * t;
  const y = -1.48 + (endY - -1.48) * t + Math.sin(t * Math.PI) * arcBoost;
  return { x, y, z };
}
