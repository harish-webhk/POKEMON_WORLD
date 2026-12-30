/**
 * PokéCatch 2.0 — authoritative capture maths (mirrored 1:1 by the `catch_attempt` Postgres RPC).
 * The animation never decides success: the result of `resolveCapture` (server RPC or this local
 * fallback) is computed BEFORE the ball visuals play out.
 */
import {
  CAPTURE_BALL_MULTIPLIERS,
  CAPTURE_BERRY_MULTIPLIERS,
  CAPTURE_CHANCE_MAX,
  CAPTURE_CHANCE_MIN,
  CAPTURE_THROW_MULTIPLIERS,
  EXPLORATION_REWARDS,
  RARITY_META,
} from './worldConfig.js';

export const THROW_XP = { excellent: 120, great: 65, nice: 30, hit: 10 };

export const RING_PRECISION_MULTIPLIERS = {
  excellent: 1.85,
  great: 1.5,
  nice: 1.2,
  hit: 1.0,
};

export function computeCaptureChance({
  rarity = 'common',
  ballId = 'poke-ball',
  berryId = null,
  throwTier = 'hit',
  curveMultiplier = 1.0,
}) {
  if (ballId === 'master-ball') return 1.0;
  const base = (RARITY_META[rarity] || RARITY_META.common).baseCatchRate;
  const ball = CAPTURE_BALL_MULTIPLIERS[ballId] ?? 1;
  const berry = berryId ? CAPTURE_BERRY_MULTIPLIERS[berryId] ?? 1 : 1;
  const throwMul = RING_PRECISION_MULTIPLIERS[throwTier] ?? CAPTURE_THROW_MULTIPLIERS[throwTier] ?? 1;
  const curveMul = Math.max(1.0, Number(curveMultiplier) || 1.0);
  const raw = base * ball * berry * throwMul * curveMul;
  return Math.max(CAPTURE_CHANCE_MIN, Math.min(CAPTURE_CHANCE_MAX, Number(raw.toFixed(4))));
}

export function computeWorldCatchRewards({
  rarity = 'common',
  level = 10,
  bst = 300,
  throwTier = 'hit',
  isNewSpecies = false,
  berryId = null,
  isCurveball = false,
}) {
  const meta = RARITY_META[rarity] || RARITY_META.common;
  const doubleBonus = berryId === 'pinap-berry' || berryId === 'silver-pinap-berry';
  const throwXp = (THROW_XP[throwTier] ?? 10) + (isCurveball ? 35 : 0);
  const baseXp = 100 + Math.round(level * 2) + throwXp + meta.xpBonus + (isNewSpecies ? 75 : 0);
  const xp = doubleBonus ? Math.round(baseXp * 2) : baseXp;
  let coins = 60 + Math.round(bst / 10) + meta.coinBonus + (isNewSpecies ? 40 : 0) + (isCurveball ? 15 : 0);
  coins = Math.min(EXPLORATION_REWARDS.maxCoinsPerCatch, coins);
  const baseCandy = meta.rank >= 4 ? 5 : 3;
  return { xp, coins, throwXp, candy: doubleBonus ? baseCandy * 2 : baseCandy, isNewSpecies };
}

/** Local (offline fallback) capture resolution. `rng` injectable for tests. */
export function resolveCaptureLocally({
  encounter,
  ballId,
  berryId,
  throwTier,
  isNewSpecies,
  curveMultiplier = 1.0,
  isCurveball = false,
  rng = Math.random,
}) {
  const chance = computeCaptureChance({
    rarity: encounter.rarity,
    ballId,
    berryId,
    throwTier,
    curveMultiplier,
  });
  const success = ballId === 'master-ball' ? true : rng() <= chance;
  // Determine authentic 1–3 shake count for failed captures, or 3 shakes for caught
  const shakesBeforeBreak = success
    ? 3
    : Math.max(1, Math.min(3, 1 + Math.floor(rng() * 3)));
  const fled = !success && (encounter?.rarity === 'legendary' || encounter?.rarity === 'mythical' ? rng() < 0.12 : rng() < 0.04);
  return {
    success,
    chance,
    shakesBeforeBreak,
    fled,
    verified: false,
    rewards: success
      ? computeWorldCatchRewards({
          rarity: encounter.rarity,
          level: encounter.level,
          bst: encounter.bst,
          throwTier,
          isNewSpecies,
          berryId,
          isCurveball,
        })
      : null,
  };
}
