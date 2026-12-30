/**
 * Configurable thresholds for mapping battle performance / dominance (0.0 -> 1.0)
 * into a 0–3 Star Victory Rating across PokéDraft & PokéAuction battles.
 *
 * Performance categories:
 *   3 Stars (0.60 – 1.00): DOMINANT VICTORY (convincing win)
 *   2 Stars (0.28 – 0.59): HARD-FOUGHT VICTORY (win, opponent put up a strong fight)
 *   1 Star  (0.00 – 0.27): NARROW VICTORY (very small winning margin)
 *   0 Stars (isDefeat):    DEFEAT (no victory stars awarded)
 */
export const VICTORY_RATING_THRESHOLDS = Object.freeze({
  threeStarsMinDominance: 0.6,
  twoStarsMinDominance: 0.28,
});

function clamp01(val) {
  return Math.max(0, Math.min(1, Number.isFinite(val) ? val : 0));
}

function resolveSlotHpRatio(slots = []) {
  if (!Array.isArray(slots) || slots.length === 0) return null;
  let totalCurrent = 0;
  let totalMax = 0;
  for (const s of slots) {
    const maxHp = Math.max(1, Number(s?.max_hp ?? s?.maxHp ?? 100));
    const fainted = Boolean(s?.fainted);
    const curHp = fainted ? 0 : Math.max(0, Math.min(maxHp, Number(s?.current_hp ?? s?.currentHp ?? maxHp)));
    totalCurrent += curHp;
    totalMax += maxHp;
  }
  return totalMax > 0 ? totalCurrent / totalMax : null;
}

function countAliveSlots(slots = []) {
  return (slots || []).filter((s) => !s?.fainted && Number(s?.current_hp ?? s?.currentHp ?? 1) > 0).length;
}

/**
 * Compute deterministic victory star rating (0–3 stars) from real battle results.
 * Never randomly assigns stars; strictly derived from battle performance:
 * - Dominant Victory => 3 Stars
 * - Hard-Fought Victory => 2 Stars
 * - Narrow Victory => 1 Star
 * - Defeat => 0 Stars
 */
export function calculateVictoryDifficultyRating(
  {
    winnerSlots = null,
    loserSlots = null,
    winnerScore = null,
    loserScore = null,
    totalRounds = null,
    durationSeconds = null,
    roundResults = null,
    isDefeat = false,
  } = {},
  thresholds = VICTORY_RATING_THRESHOLDS
) {
  if (isDefeat) {
    return {
      stars: 0,
      difficultyKey: 'defeat',
      difficultyLabel: 'DEFEAT',
      ribbonText: 'DEFEAT',
      dominanceScore: 0,
      closenessScore: 1,
      basis: 'defeat',
    };
  }

  let dominance = 0.5;
  let basis = 'score';

  const hasSlots = Array.isArray(winnerSlots) && winnerSlots.length > 0;
  const hasNumericScores =
    typeof winnerScore === 'number' &&
    typeof loserScore === 'number' &&
    Number.isFinite(winnerScore) &&
    Number.isFinite(loserScore);

  if (hasSlots) {
    basis = 'arena_slots';
    const teamSize = Math.max(winnerSlots.length, Array.isArray(loserSlots) ? loserSlots.length : 0, 1);
    const winnerAlive = countAliveSlots(winnerSlots);
    const winnerSurvivorRatio = clamp01(winnerAlive / teamSize);
    const winnerHpRatio = resolveSlotHpRatio(winnerSlots) ?? winnerSurvivorRatio;

    // Higher remaining survivors & HP on the winning squad = more dominant victory
    dominance = clamp01(0.65 * winnerSurvivorRatio + 0.35 * winnerHpRatio);

    if (typeof totalRounds === 'number' && totalRounds > 0) {
      if (totalRounds <= teamSize && winnerSurvivorRatio >= 0.8) {
        dominance = clamp01(dominance + 0.05);
      } else if (totalRounds >= teamSize * 1.8 && winnerSurvivorRatio <= 0.35) {
        dominance = clamp01(dominance - 0.05);
      }
    }

    if (typeof durationSeconds === 'number' && durationSeconds > 0) {
      if (durationSeconds <= 12 && winnerSurvivorRatio >= 0.8) dominance = clamp01(dominance + 0.03);
      else if (durationSeconds >= 120 && winnerSurvivorRatio <= 0.35) dominance = clamp01(dominance - 0.03);
    }
  } else if (hasNumericScores) {
    basis = 'points_or_rounds';
    const winVal = Math.max(0, Number(winnerScore));
    const loseVal = Math.max(0, Number(loserScore));

    if (winVal < loseVal) {
      return {
        stars: 0,
        difficultyKey: 'defeat',
        difficultyLabel: 'DEFEAT',
        ribbonText: 'DEFEAT',
        dominanceScore: 0,
        closenessScore: 1,
        basis: 'defeat',
      };
    }

    const total = winVal + loseVal;
    const diff = Math.max(0, winVal - loseVal);

    // Margin of victory ratio (1 = complete shutout like 6-0, ~0.67 = 5-1, ~0.33 = 4-2, ~0.08 = 7-6)
    const marginRatio = total > 0 ? diff / total : 0.1;
    dominance = clamp01(marginRatio);

    if (Array.isArray(roundResults) && roundResults.length > 0) {
      const myRoundWins = roundResults.filter(
        (r) => r?.loserWonRound === false || r?.winner === 'A'
      ).length;
      const roundWinShare = clamp01(myRoundWins / roundResults.length);
      // Blend score margin (80%) with round dominance (20%)
      dominance = clamp01(dominance * 0.8 + roundWinShare * 0.2);
    }
  }

  const roundedDominance = Math.round(dominance * 1000) / 1000;
  const roundedCloseness = Math.round((1 - roundedDominance) * 1000) / 1000;

  let stars = 1;
  let difficultyKey = 'narrow';
  let difficultyLabel = 'NARROW VICTORY';
  let ribbonText = 'VICTORY!';

  if (roundedDominance >= thresholds.threeStarsMinDominance) {
    stars = 3;
    difficultyKey = 'dominant';
    difficultyLabel = 'DOMINANT VICTORY';
    ribbonText = 'CHAMPION!';
  } else if (roundedDominance >= thresholds.twoStarsMinDominance) {
    stars = 2;
    difficultyKey = 'hard_fought';
    difficultyLabel = 'HARD-FOUGHT VICTORY';
    ribbonText = 'VICTORY!';
  }

  return {
    stars,
    difficultyKey,
    difficultyLabel,
    ribbonText,
    dominanceScore: roundedDominance,
    closenessScore: roundedCloseness,
    basis,
  };
}
