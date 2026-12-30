import {
  ACHIEVEMENT_DEFINITIONS,
  COLLECTION_REWARD_SCHEDULE,
  DAILY_MISSION_POOL,
  LEVEL_1_STARTERS,
  LEVEL_CURVE_TIERS,
  MAX_TRAINER_LEVEL,
  MILESTONE_SCHEDULE,
  MIN_TRAINER_LEVEL,
  RARITY_TIER_META,
  ROADMAP_VISIBLE_POKEMON_IDS,
  STARTER_EVOLUTION_MILESTONES,
  TRAINER_RANK_TITLES,
  WEEKLY_CHALLENGE_POOL,
  XP_REWARD_TABLE,
} from './progressionConfig.js';

/**
 * XP needed to advance FROM `level` to `level + 1` (1 <= level <= 99).
 */
export function getXpRequiredForNextLevel(level) {
  const lv = Math.floor(Number(level) || 1);
  if (lv < MIN_TRAINER_LEVEL) return LEVEL_CURVE_TIERS[0].baseXp;
  if (lv >= MAX_TRAINER_LEVEL) return 0;

  for (const tier of LEVEL_CURVE_TIERS) {
    if (lv >= tier.minLevel && lv <= tier.maxLevel) {
      return tier.baseXp + (lv - tier.minLevel) * tier.stepXp;
    }
  }
  return 0;
}

/**
 * Total cumulative XP required to reach `level` (Level 1 starts at 0 XP).
 */
export function getCumulativeXpForLevel(level) {
  const target = Math.max(MIN_TRAINER_LEVEL, Math.min(MAX_TRAINER_LEVEL, Math.floor(Number(level) || 1)));
  let total = 0;
  for (let lv = 1; lv < target; lv += 1) {
    total += getXpRequiredForNextLevel(lv);
  }
  return total;
}

/**
 * Computes full level state (current level 1-100, current level XP progress,
 * XP remaining to next level, percentage, and max-level cap flag) from totalXp.
 */
export function calculateLevelProgress(totalXp = 0) {
  const safeTotalXp = Math.max(0, Math.floor(Number(totalXp) || 0));
  let level = MIN_TRAINER_LEVEL;
  let remaining = safeTotalXp;

  while (level < MAX_TRAINER_LEVEL) {
    const needed = getXpRequiredForNextLevel(level);
    if (remaining < needed) {
      break;
    }
    remaining -= needed;
    level += 1;
  }

  const isMaxLevel = level >= MAX_TRAINER_LEVEL;
  const xpForCurrentStep = isMaxLevel ? 0 : getXpRequiredForNextLevel(level);
  const xpIntoLevel = isMaxLevel ? 0 : remaining;
  const xpToNextLevel = isMaxLevel ? 0 : Math.max(0, xpForCurrentStep - xpIntoLevel);
  const progressPercent = isMaxLevel
    ? 100
    : xpForCurrentStep > 0
      ? Math.min(100, Math.max(0, Math.round((xpIntoLevel / xpForCurrentStep) * 100)))
      : 0;

  return {
    level,
    totalXp: safeTotalXp,
    xpIntoLevel,
    xpForNextLevel: xpForCurrentStep,
    xpToNextLevel,
    progressPercent,
    isMaxLevel,
    maxLevelCumulativeXp: getCumulativeXpForLevel(MAX_TRAINER_LEVEL),
  };
}

export function getTrainerRankMeta(level = 1) {
  const lv = Math.max(MIN_TRAINER_LEVEL, Math.min(MAX_TRAINER_LEVEL, Math.floor(Number(level) || 1)));
  return (
    TRAINER_RANK_TITLES.find((r) => lv >= r.minLevel && lv <= r.maxLevel) ||
    TRAINER_RANK_TITLES[0]
  );
}

/**
 * Computes crossed milestone levels between `oldLevel` (exclusive) and `newLevel` (inclusive).
 */
export function getCrossedMilestoneLevels(oldLevel, newLevel) {
  const from = Math.max(1, Math.floor(Number(oldLevel) || 1));
  const to = Math.min(MAX_TRAINER_LEVEL, Math.floor(Number(newLevel) || 1));
  if (to <= from) return [];
  return MILESTONE_SCHEDULE.filter((m) => m.level > from && m.level <= to).map((m) => m.level);
}

export function getUpcomingMilestone(currentLevel, claimedLevels = new Set()) {
  const claimedSet = claimedLevels instanceof Set ? claimedLevels : new Set(claimedLevels || []);
  const pendingOrFuture = MILESTONE_SCHEDULE.filter(
    (m) => m.level > 1 && (!claimedSet.has(m.level) || m.level > currentLevel)
  );
  return pendingOrFuture[0] || MILESTONE_SCHEDULE[MILESTONE_SCHEDULE.length - 1];
}

/**
 * Applies an XP delta and computes level-ups + crossed milestones accurately.
 */
export function applyXpDelta(currentTotalXp, deltaXp) {
  const before = calculateLevelProgress(currentTotalXp);
  const safeDelta = Math.max(0, Math.floor(Number(deltaXp) || 0));
  const after = calculateLevelProgress(before.totalXp + safeDelta);
  const crossedMilestones = getCrossedMilestoneLevels(before.level, after.level);
  const levelsGained = Math.max(0, after.level - before.level);

  return {
    xpAwarded: safeDelta,
    levelBefore: before.level,
    levelAfter: after.level,
    levelsGained,
    leveledUp: levelsGained > 0,
    crossedMilestones,
    unlockedLevel100Reward: crossedMilestones.includes(MAX_TRAINER_LEVEL),
    progressAfter: after,
  };
}

/**
 * Deterministic hash utility (DJB2/FNV mix) for consistent UTC daily/weekly mission selection.
 */
function deterministicHash(seedText) {
  let h = 2166136261;
  const s = String(seedText || '');
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function getUtcDayKey(now = new Date()) {
  const d = now instanceof Date ? now : new Date(now);
  return d.toISOString().slice(0, 10);
}

export function getUtcWeekStartKey(now = new Date()) {
  const d = now instanceof Date ? new Date(now.getTime()) : new Date(now);
  const day = d.getUTCDay(); // 0 Sun .. 6 Sat
  const diffToMonday = day === 0 ? -6 : 1 - day;
  d.setUTCDate(d.getUTCDate() + diffToMonday);
  d.setUTCHours(0, 0, 0, 0);
  return d.toISOString().slice(0, 10);
}

export function getUtcDayRemainingMs(now = new Date()) {
  const d = now instanceof Date ? now : new Date(now);
  const nextMidnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 0, 0);
  return Math.max(0, nextMidnight - d.getTime());
}

export function getUtcWeekRemainingMs(now = new Date()) {
  const d = now instanceof Date ? new Date(now.getTime()) : new Date(now);
  const weekStartStr = getUtcWeekStartKey(d);
  const weekStart = new Date(`${weekStartStr}T00:00:00.000Z`);
  const nextMonday = weekStart.getTime() + 7 * 24 * 60 * 60 * 1000;
  return Math.max(0, nextMonday - d.getTime());
}

export function formatDurationRemaining(ms) {
  const totalSec = Math.max(0, Math.floor(Number(ms || 0) / 1000));
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  return `${hours}h ${String(mins).padStart(2, '0')}m`;
}

/**
 * Selects 3 unique daily missions deterministically for `(trainerId, utcDayKey)`.
 * Ensures refreshing never rotates missions within the same UTC day.
 */
export function selectDeterministicDailyMissions(trainerId, utcDayKey = getUtcDayKey()) {
  const pool = [...DAILY_MISSION_POOL];
  const scored = pool
    .map((m) => ({
      m,
      rank: deterministicHash(`${trainerId}:daily:${utcDayKey}:${m.key}`),
    }))
    .sort((a, b) => a.rank - b.rank || a.m.key.localeCompare(b.m.key));

  return scored.slice(0, 3).map(({ m }) => ({
    missionKey: m.key,
    utcDay: utcDayKey,
    title: m.title,
    description: m.description,
    metric: m.metric,
    target: m.target,
    xpReward: m.xpReward,
    progress: 0,
    isCompleted: false,
    claimedAt: null,
  }));
}

/**
 * Selects 3 unique weekly challenges deterministically for `(trainerId, utcWeekStartKey)`.
 */
export function selectDeterministicWeeklyChallenges(trainerId, utcWeekKey = getUtcWeekStartKey()) {
  const pool = [...WEEKLY_CHALLENGE_POOL];
  const scored = pool
    .map((c) => ({
      c,
      rank: deterministicHash(`${trainerId}:weekly:${utcWeekKey}:${c.key}`),
    }))
    .sort((a, b) => a.rank - b.rank || a.c.key.localeCompare(b.c.key));

  return scored.slice(0, 3).map(({ c }) => ({
    challengeKey: c.key,
    utcWeekStart: utcWeekKey,
    title: c.title,
    description: c.description,
    metric: c.metric,
    target: c.target,
    xpReward: c.xpReward,
    progress: 0,
    isCompleted: false,
    claimedAt: null,
  }));
}

/**
 * Computes raw & anti-abuse adjusted XP for a legitimate completed match event.
 * Abandoned matches always yield 0 XP and are rejected.
 */
export function computeMatchXpBreakdown({
  mode,
  didWin = false,
  isDraw = false,
  isAbandoned = false,
  scaleCorrectCount = 0,
  isCpu = false,
  isOneDevice = false,
  isOnline = false,
  cpuRewardsToday = 0,
  oneDeviceRewardsToday = 0,
  sameOpponentMatchesToday = 0,
} = {}) {
  if (isAbandoned) {
    return {
      eligible: false,
      reason: 'abandoned_match',
      baseXp: 0,
      bonusXp: 0,
      finalXp: 0,
      multiplier: 0,
      antiAbuseNote: 'Abandoned matches do not earn XP.',
    };
  }

  const normalizedMode = String(mode || '').toLowerCase();
  const cfg = XP_REWARD_TABLE.gameplay[normalizedMode];
  if (!cfg) {
    return {
      eligible: false,
      reason: 'unsupported_mode',
      baseXp: 0,
      bonusXp: 0,
      finalXp: 0,
      multiplier: 0,
      antiAbuseNote: 'Unknown game mode.',
    };
  }

  const baseXp = cfg.completionXp;
  let bonusXp = 0;
  if (normalizedMode === 'pokemon_scale') {
    const mysteryBonusUnit = cfg.mysteryIdentifyBonusXp || 10;
    const identified = Math.max(0, Math.floor(Number(scaleCorrectCount) || 0));
    bonusXp = identified > 0 ? mysteryBonusUnit : 0;
  } else if (didWin && !isDraw) {
    bonusXp = cfg.victoryBonusXp || 0;
  }

  let multiplier = 1;
  let antiAbuseNote = null;

  if (isOneDevice && !isOnline) {
    if (oneDeviceRewardsToday >= XP_REWARD_TABLE.antiAbuse.dailyOneDeviceRewardLimit) {
      multiplier = 0;
      antiAbuseNote = 'Daily One-Device XP cap reached.';
    } else {
      multiplier = XP_REWARD_TABLE.antiAbuse.oneDeviceXpMultiplier;
      antiAbuseNote = 'One-Device matches grant capped progression XP.';
    }
  } else if (isCpu && !isOnline) {
    if (cpuRewardsToday >= XP_REWARD_TABLE.antiAbuse.dailyCpuRewardLimit) {
      multiplier = 0;
      antiAbuseNote = 'Daily CPU XP limit reached.';
    }
  } else if (isOnline) {
    if (sameOpponentMatchesToday >= XP_REWARD_TABLE.antiAbuse.sameOpponentReducedRewardLimit) {
      multiplier = 0;
      antiAbuseNote = 'Daily limit against the same opponent reached.';
    } else if (sameOpponentMatchesToday >= XP_REWARD_TABLE.antiAbuse.sameOpponentFullRewardLimit) {
      multiplier = XP_REWARD_TABLE.antiAbuse.sameOpponentReducedMultiplier;
      antiAbuseNote = 'Repeated opponent diminishing returns active (50% XP).';
    }
  }

  const finalXp = multiplier > 0 ? Math.max(1, Math.round((baseXp + bonusXp) * multiplier)) : 0;

  return {
    eligible: finalXp > 0,
    reason: finalXp > 0 ? 'awarded' : 'daily_cap_reached',
    baseXp,
    bonusXp,
    finalXp,
    multiplier,
    antiAbuseNote,
  };
}

/**
 * Picks 3 deterministic unowned Pokémon options for a three_choice milestone level,
 * excluding roadmap targets and protected secret IDs so no duplicates or mystery leaks occur.
 */
export function selectMilestoneRewardChoices({
  milestoneLevel,
  ownedIds = [],
  excludeIds = [],
  catalogue = [],
  seed = '',
}) {
  const schedule = MILESTONE_SCHEDULE.find((m) => m.level === Number(milestoneLevel));
  if (!schedule) return [];
  const ownedSet = new Set((ownedIds || []).map((id) => Number(id)));
  const blockedSet = new Set([
    ...ownedSet,
    ...ROADMAP_VISIBLE_POKEMON_IDS,
    ...(excludeIds || []).map((id) => Number(id)),
  ]);

  if (schedule.kind === 'starter' || schedule.level === 1) {
    return LEVEL_1_STARTERS.map((s) => s.id);
  }
  if (schedule.isMystery || schedule.kind === 'mystery' || schedule.kind === 'ultimate_mystery') {
    return [];
  }
  if (schedule.kind === 'direct_collection') {
    return (schedule.fallbackIds || []).slice(0, 1);
  }

  const fallback = (schedule.fallbackIds || []).filter((id) => !ownedSet.has(Number(id)) && !(excludeIds || []).includes(Number(id)));
  const poolMatches = (catalogue || []).filter((p) => {
    const id = Number(p.id);
    if (!Number.isInteger(id) || id <= 0 || blockedSet.has(id)) return false;
    const sp = p.pokemon_species || p;
    const isLeg = Boolean(sp.is_legendary);
    const isMyth = Boolean(sp.is_mythical);
    const bst = Number(p.base_stat_total ?? p.pokemon_stats?.base_stat_total ?? 0);
    const form = String(p.form_classification || 'default');

    switch (schedule.tier) {
      case 'standard_partner':
        return !isLeg && !isMyth && form === 'default' && bst >= 460 && bst <= 550;
      case 'legendary':
        return isLeg && !isMyth && form === 'default';
      case 'major_legendary_mythical':
        return (isLeg || isMyth) && bst >= 580;
      case 'rare':
        return form !== 'battle-only' && (bst >= 570 || form === 'mega' || isLeg);
      case 'special':
        return isMyth || form === 'mega' || bst >= 600;
      case 'elite':
        return (isLeg || isMyth || bst >= 650) && !blockedSet.has(id);
      default:
        return true;
    }
  });

  const combinedIds = [];
  const sortedCatalogue = poolMatches
    .map((p) => ({
      id: Number(p.id),
      score: deterministicHash(`${seed}:ms:${milestoneLevel}:${p.id}`),
    }))
    .sort((a, b) => a.score - b.score || a.id - b.id);

  for (const item of sortedCatalogue) {
    if (!combinedIds.includes(item.id)) combinedIds.push(item.id);
    if (combinedIds.length >= 3) break;
  }

  // Documented fallback pool if fewer than 3 unowned options exist in primary filter
  for (const fid of fallback) {
    if (!combinedIds.includes(fid) && !ownedSet.has(fid)) {
      combinedIds.push(fid);
    }
    if (combinedIds.length >= 3) break;
  }

  // Emergency fallback if player somehow already owns every fallback too
  if (combinedIds.length < 3 && Array.isArray(catalogue)) {
    for (const p of catalogue) {
      const id = Number(p.id);
      if (id > 0 && !blockedSet.has(id) && !combinedIds.includes(id)) {
        combinedIds.push(id);
      }
      if (combinedIds.length >= 3) break;
    }
  }

  return combinedIds.slice(0, 3);
}

/**
 * Resolves visible (non-mystery) fixed collection roadmap unlocks earned up to `level`.
 */
export function resolveUnlockedRoadmapEntries({ level = 1 }) {
  const safeLevel = Math.max(1, Math.floor(Number(level) || 1));
  return COLLECTION_REWARD_SCHEDULE.filter(
    (entry) => !entry.isMystery && Number.isInteger(entry.pokemonId) && safeLevel >= entry.requiredLevel
  );
}

export function getRarityWeight(rarityTier = 'basic') {
  return RARITY_TIER_META[rarityTier]?.weight ?? 0;
}

/**
 * Resolves eligible starter evolution unlocks for the given starterId and level,
 * cross-checking against loaded Pokédex catalogue when provided so alternate/Mega
 * forms are only unlocked if genuinely present in the catalogue.
 */
export function resolveUnlockedStarterEvolutions({
  starterPokemonId,
  level = 1,
  catalogueById = null,
}) {
  const baseId = Number(starterPokemonId);
  const stages = STARTER_EVOLUTION_MILESTONES[baseId] || [];
  const safeLevel = Math.max(1, Math.floor(Number(level) || 1));

  return stages
    .filter((stage) => {
      if (safeLevel < stage.unlockLevel) return false;
      if (catalogueById instanceof Map && stage.isForm && !catalogueById.has(stage.pokemonId)) {
        return false;
      }
      return true;
    })
    .map((stage) => ({
      ...stage,
      unlocked: true,
    }));
}

export function isStarterCoreFamilyComplete(starterPokemonId, ownedPokemonIds = []) {
  const baseId = Number(starterPokemonId);
  const starter = LEVEL_1_STARTERS.find((s) => s.id === baseId);
  if (!starter) return false;
  const ownedSet = new Set((ownedPokemonIds || []).map((x) => Number(x)));
  const coreStages = (STARTER_EVOLUTION_MILESTONES[baseId] || []).filter((s) => !s.isForm);
  return coreStages.length > 0 && coreStages.every((s) => ownedSet.has(s.pokemonId));
}

export function getAchievementMetricsSnapshot({ progression, collection = [], extra = {} }) {
  const ownedIds = new Set(collection.map((c) => Number(c.pokemon_id ?? c.pokemonId ?? c.id)));
  const legendaryOwnedCount = collection.filter((c) => {
    const isLeg = Boolean(c.is_legendary ?? c.pokemon_species?.is_legendary);
    const isMyth = Boolean(c.is_mythical ?? c.pokemon_species?.is_mythical);
    return isLeg || isMyth;
  }).length;

  let confirmedRaidStats = null;
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const uid = progression?.user_id || progression?.userId || 'local';
      const raw = window.localStorage.getItem(`poke_raid_confirmed_stats:${uid}`);
      if (raw) confirmedRaidStats = JSON.parse(raw);
    } catch {
      confirmedRaidStats = null;
    }
  }

  return {
    wins: Number(progression?.wins || 0),
    online_matches: Number(progression?.online_matches || 0),
    pokedraft_matches: Number(progression?.pokedraft_matches || 0),
    pokeauction_wins: Number(progression?.pokeauction_wins || 0),
    arena2d_matches: Number(progression?.arena2d_matches || 0),
    pokedex_inspections: Number(progression?.pokedex_inspections_count || 0),
    scale_correct: Number(progression?.scale_correct_total || 0),
    legendary_owned: Math.max(legendaryOwnedCount, Number(extra.legendaryOwnedCount || 0)),
    starter_family_complete: isStarterCoreFamilyComplete(progression?.starter_pokemon_id, [...ownedIds]) ? 1 : 0,
    level: Number(progression?.level || 1),
    raid_clears: Math.max(Number(progression?.raid_clears || 0), Number(confirmedRaidStats?.total_clears || 0)),
    raid_shield_breaks: Math.max(Number(progression?.raid_shield_breaks || 0), Number(confirmedRaidStats?.total_shield_breaks || 0)),
    raid_revives: Math.max(Number(progression?.raid_revives || 0), Number(confirmedRaidStats?.total_revives || 0)),
    raid_perfect_dodges: Math.max(Number(progression?.raid_perfect_dodges || 0), Number(confirmedRaidStats?.total_perfect_dodges || 0)),
    raid_tier6_clears: Math.max(Number(progression?.raid_tier6_clears || 0), Number(confirmedRaidStats?.tier6_clears || 0)),
  };
}

export function evaluateAchievementProgressList({ progression, collection = [], unlockedMap = new Map() }) {
  const metrics = getAchievementMetricsSnapshot({ progression, collection });
  return ACHIEVEMENT_DEFINITIONS.map((def) => {
    const unlockedRow = unlockedMap instanceof Map ? unlockedMap.get(def.id) : unlockedMap?.[def.id];
    const currentValue = Math.max(0, Number(metrics[def.metric] || 0));
    const isUnlocked = Boolean(unlockedRow?.unlocked_at) || currentValue >= def.target;
    return {
      ...def,
      progress: Math.min(def.target, currentValue),
      isUnlocked,
      unlockedAt: unlockedRow?.unlocked_at || null,
      xpAwarded: unlockedRow?.xp_awarded ?? (isUnlocked ? def.xpReward : 0),
    };
  });
}

/**
 * Extracts normalized unique Pokémon type names from any roster/slot shape across modes.
 */
export function extractDistinctTeamTypes(roster = []) {
  const set = new Set();
  for (const entry of roster || []) {
    const mon = entry?.pokemon || entry || {};
    const p = mon.primary_type || mon.primaryType;
    const s = mon.secondary_type || mon.secondaryType;
    if (p) set.add(String(p).trim().toLowerCase());
    if (s) set.add(String(s).trim().toLowerCase());
  }
  return [...set];
}
