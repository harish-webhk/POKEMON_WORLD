/**
 * Pure, deterministic optimistic state reducers & surgical rollback helpers
 * for instant (<16ms) Daily Mission, Weekly Challenge, and Milestone claiming.
 *
 * Concurrency guarantee:
 *   Every reducer operates ONLY on the targeted item keys and computes displayed
 *   XP from `confirmedServerXp + sum(remainingInFlightOptimisticDeltas)`, so
 *   rapid back-to-back claims never clobber each other and a single failed
 *   claim rolls back ONLY itself.
 */

import { calculateLevelProgress } from '../progression/xpEngine.js';

export function buildProgressionSnapshotWithXp(prevProg = {}, nextTotalXp = 0) {
  const safeXp = Math.max(0, Math.round(Number(nextTotalXp) || 0));
  const levelInfo = calculateLevelProgress(safeXp);
  return {
    ...prevProg,
    level: levelInfo.level,
    total_xp: levelInfo.totalXp,
    xpIntoLevel: levelInfo.xpIntoLevel,
    xpForNextLevel: levelInfo.xpForNextLevel,
    xpToNextLevel: levelInfo.xpToNextLevel,
    progressPercent: levelInfo.progressPercent,
    isMaxLevel: levelInfo.isMaxLevel,
  };
}

export function isAlreadyClaimedError(error) {
  const code = String(error?.code || '').toUpperCase();
  const msg = String(error?.message || error || '').toLowerCase();
  return (
    code === 'ALREADY_CLAIMED' ||
    msg.includes('already been claimed') ||
    msg.includes('already claimed')
  );
}

/**
 * Optimistically marks one or more completed unclaimed Daily Missions as claimed
 * and bumps displayed Total XP / Level / Progress bar + Ledger immediately.
 */
export function applyOptimisticDailyClaims(
  bundle,
  missionKeys = [],
  { nowIso = new Date().toISOString(), effectiveTotalXp = null } = {}
) {
  if (!bundle) return { nextBundle: bundle, appliedKeys: [], xpDelta: 0 };
  const keySet = new Set(Array.isArray(missionKeys) ? missionKeys : [missionKeys]);
  const appliedKeys = [];
  let xpDelta = 0;
  const ledgerAdds = [];

  const prevLevel = Number(bundle?.progression?.level || 1);
  const prevTotalXp = Number(bundle?.progression?.total_xp || 0);

  const nextDaily = (bundle.dailyMissions || []).map((m) => {
    if (!keySet.has(m.mission_key) || !m.is_completed || m.claimed_at) return m;
    const reward = Math.max(0, Number(m.xp_reward || 0));
    appliedKeys.push(m.mission_key);
    xpDelta += reward;
    ledgerAdds.push({
      id: `optimistic:daily:${m.mission_key}`,
      event_type: 'daily_mission',
      source_mode: 'mission',
      match_ref: m.mission_key,
      xp_amount: reward,
      level_before: prevLevel,
      level_after: calculateLevelProgress(prevTotalXp + xpDelta).level,
      metadata: { title: m.title, optimistic: true },
      created_at: nowIso,
    });
    return { ...m, claimed_at: nowIso };
  });

  if (appliedKeys.length === 0) {
    return { nextBundle: bundle, appliedKeys: [], xpDelta: 0 };
  }

  const targetTotalXp =
    effectiveTotalXp !== null ? Number(effectiveTotalXp) : prevTotalXp + xpDelta;
  const nextProg = buildProgressionSnapshotWithXp(bundle.progression, targetTotalXp);
  const existingLedger = Array.isArray(bundle.recentLedger) ? bundle.recentLedger : [];
  const filteredLedger = existingLedger.filter(
    (row) => !ledgerAdds.some((add) => add.id === row.id)
  );

  return {
    nextBundle: {
      ...bundle,
      progression: nextProg,
      dailyMissions: nextDaily,
      recentLedger: [...ledgerAdds, ...filteredLedger].slice(0, 30),
    },
    appliedKeys,
    xpDelta,
  };
}

/**
 * Optimistically marks one or more completed unclaimed Weekly Challenges as claimed.
 */
export function applyOptimisticWeeklyClaims(
  bundle,
  challengeKeys = [],
  { nowIso = new Date().toISOString(), effectiveTotalXp = null } = {}
) {
  if (!bundle) return { nextBundle: bundle, appliedKeys: [], xpDelta: 0 };
  const keySet = new Set(Array.isArray(challengeKeys) ? challengeKeys : [challengeKeys]);
  const appliedKeys = [];
  let xpDelta = 0;
  const ledgerAdds = [];

  const prevLevel = Number(bundle?.progression?.level || 1);
  const prevTotalXp = Number(bundle?.progression?.total_xp || 0);

  const nextWeekly = (bundle.weeklyChallenges || []).map((c) => {
    if (!keySet.has(c.challenge_key) || !c.is_completed || c.claimed_at) return c;
    const reward = Math.max(0, Number(c.xp_reward || 0));
    appliedKeys.push(c.challenge_key);
    xpDelta += reward;
    ledgerAdds.push({
      id: `optimistic:weekly:${c.challenge_key}`,
      event_type: 'weekly_challenge',
      source_mode: 'challenge',
      match_ref: c.challenge_key,
      xp_amount: reward,
      level_before: prevLevel,
      level_after: calculateLevelProgress(prevTotalXp + xpDelta).level,
      metadata: { title: c.title, optimistic: true },
      created_at: nowIso,
    });
    return { ...c, claimed_at: nowIso };
  });

  if (appliedKeys.length === 0) {
    return { nextBundle: bundle, appliedKeys: [], xpDelta: 0 };
  }

  const targetTotalXp =
    effectiveTotalXp !== null ? Number(effectiveTotalXp) : prevTotalXp + xpDelta;
  const nextProg = buildProgressionSnapshotWithXp(bundle.progression, targetTotalXp);
  const existingLedger = Array.isArray(bundle.recentLedger) ? bundle.recentLedger : [];
  const filteredLedger = existingLedger.filter(
    (row) => !ledgerAdds.some((add) => add.id === row.id)
  );

  return {
    nextBundle: {
      ...bundle,
      progression: nextProg,
      weeklyChallenges: nextWeekly,
      recentLedger: [...ledgerAdds, ...filteredLedger].slice(0, 30),
    },
    appliedKeys,
    xpDelta,
  };
}

/**
 * Surgically rolls back ONLY the failed Daily / Weekly mission keys while
 * keeping any other succeeded or in-flight claims intact.
 */
export function revertOptimisticMissionClaims(
  bundle,
  { dailyKeys = [], weeklyKeys = [], effectiveTotalXp } = {}
) {
  if (!bundle) return bundle;
  const dailySet = new Set(dailyKeys);
  const weeklySet = new Set(weeklyKeys);

  const nextDaily =
    dailySet.size > 0
      ? (bundle.dailyMissions || []).map((m) =>
          dailySet.has(m.mission_key) ? { ...m, claimed_at: null } : m
        )
      : bundle.dailyMissions || [];

  const nextWeekly =
    weeklySet.size > 0
      ? (bundle.weeklyChallenges || []).map((c) =>
          weeklySet.has(c.challenge_key) ? { ...c, claimed_at: null } : c
        )
      : bundle.weeklyChallenges || [];

  const nextLedger = (bundle.recentLedger || []).filter((row) => {
    if (dailySet.size > 0 && typeof row?.id === 'string' && row.id.startsWith('optimistic:daily:')) {
      return !dailySet.has(row.id.slice('optimistic:daily:'.length));
    }
    if (weeklySet.size > 0 && typeof row?.id === 'string' && row.id.startsWith('optimistic:weekly:')) {
      return !weeklySet.has(row.id.slice('optimistic:weekly:'.length));
    }
    return true;
  });

  const nextProg =
    effectiveTotalXp !== undefined && effectiveTotalXp !== null
      ? buildProgressionSnapshotWithXp(bundle.progression, effectiveTotalXp)
      : bundle.progression;

  return {
    ...bundle,
    progression: nextProg,
    dailyMissions: nextDaily,
    weeklyChallenges: nextWeekly,
    recentLedger: nextLedger,
  };
}

/**
 * Reconciles a lightweight server fast-claim delta onto the live bundle
 * without clobbering any other concurrent optimistic claims.
 */
export function reconcileFastMissionDelta(
  bundle,
  {
    dailyKeys = [],
    weeklyKeys = [],
    claimedAt = new Date().toISOString(),
    effectiveTotalXp,
  } = {}
) {
  if (!bundle) return bundle;
  const dailySet = new Set(dailyKeys);
  const weeklySet = new Set(weeklyKeys);

  const nextDaily =
    dailySet.size > 0
      ? (bundle.dailyMissions || []).map((m) =>
          dailySet.has(m.mission_key) ? { ...m, claimed_at: m.claimed_at || claimedAt } : m
        )
      : bundle.dailyMissions || [];

  const nextWeekly =
    weeklySet.size > 0
      ? (bundle.weeklyChallenges || []).map((c) =>
          weeklySet.has(c.challenge_key) ? { ...c, claimed_at: c.claimed_at || claimedAt } : c
        )
      : bundle.weeklyChallenges || [];

  const nextProg =
    effectiveTotalXp !== undefined && effectiveTotalXp !== null
      ? buildProgressionSnapshotWithXp(bundle.progression, effectiveTotalXp)
      : bundle.progression;

  return {
    ...bundle,
    progression: nextProg,
    dailyMissions: nextDaily,
    weeklyChallenges: nextWeekly,
  };
}

/**
 * Optimistically marks a Milestone as claimed and adds the chosen Pokémon to
 * `bundle.collection` immediately (Frame 1) upon confirming the reward choice.
 */
export function applyOptimisticMilestoneClaim(
  bundle,
  milestoneLevel,
  chosenPokemonId,
  { chosenMeta = null, nowIso = new Date().toISOString() } = {}
) {
  if (!bundle) return { nextBundle: bundle, existedInCollectionBefore: false };
  const mLvl = Number(milestoneLevel);
  const pid = Number(chosenPokemonId);
  const existingCollection = Array.isArray(bundle.collection) ? bundle.collection : [];
  const existedInCollectionBefore = existingCollection.some(
    (c) => Number(c.pokemon_id ?? c.id) === pid
  );

  const nextMilestones = (bundle.milestones || []).map((m) =>
    Number(m.milestone_level) === mLvl
      ? {
          ...m,
          status: 'claimed',
          selected_pokemon_id: pid,
          claimed_at: nowIso,
        }
      : m
  );

  let nextCollection = existingCollection;
  if (!existedInCollectionBefore && pid > 0) {
    const newEntry = {
      pokemon_id: pid,
      species_id: Number(chosenMeta?.species_id || pid),
      name: chosenMeta?.name || `pokemon-${pid}`,
      display_name: chosenMeta?.display_name || `Pokémon #${pid}`,
      primary_type: chosenMeta?.primary_type || 'normal',
      secondary_type: chosenMeta?.secondary_type ?? null,
      base_stat_total: Number(chosenMeta?.base_stat_total || 520),
      form_classification: chosenMeta?.form_classification || 'default',
      official_artwork_url:
        chosenMeta?.official_artwork_url ||
        `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${pid}.png`,
      front_default_sprite:
        chosenMeta?.front_default_sprite ||
        `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${pid}.png`,
      is_legendary: Boolean(chosenMeta?.is_legendary),
      is_mythical: Boolean(chosenMeta?.is_mythical),
      unlock_source: 'milestone',
      is_starter: false,
      milestone_level: mLvl,
      unlocked_at: nowIso,
      _optimistic: true,
    };
    nextCollection = [newEntry, ...existingCollection];
  }

  return {
    nextBundle: {
      ...bundle,
      milestones: nextMilestones,
      collection: nextCollection,
    },
    existedInCollectionBefore,
  };
}

/**
 * Surgically rolls back a failed Milestone claim without touching other claims.
 */
export function revertOptimisticMilestoneClaim(
  bundle,
  milestoneLevel,
  chosenPokemonId,
  existedInCollectionBefore = false
) {
  if (!bundle) return bundle;
  const mLvl = Number(milestoneLevel);
  const pid = Number(chosenPokemonId);

  const nextMilestones = (bundle.milestones || []).map((m) =>
    Number(m.milestone_level) === mLvl
      ? {
          ...m,
          status: 'pending',
          selected_pokemon_id: null,
          claimed_at: null,
        }
      : m
  );

  const nextCollection = existedInCollectionBefore
    ? bundle.collection || []
    : (bundle.collection || []).filter(
        (c) => !(Number(c.pokemon_id ?? c.id) === pid && c._optimistic)
      );

  return {
    ...bundle,
    milestones: nextMilestones,
    collection: nextCollection,
  };
}

/**
 * Reconciles a server `claim_milestone_fast` response onto the live bundle.
 */
export function reconcileFastMilestoneDelta(
  bundle,
  { milestoneLevel, selectedPokemonId, claimedAt, unlockedPokemon = null } = {}
) {
  if (!bundle) return bundle;
  const mLvl = Number(milestoneLevel);
  const pid = Number(selectedPokemonId);
  const nextMilestones = (bundle.milestones || []).map((m) =>
    Number(m.milestone_level) === mLvl
      ? {
          ...m,
          status: 'claimed',
          selected_pokemon_id: pid,
          claimed_at: claimedAt || m.claimed_at || new Date().toISOString(),
        }
      : m
  );

  let nextCollection = Array.isArray(bundle.collection) ? [...bundle.collection] : [];
  if (unlockedPokemon && Number(unlockedPokemon.pokemon_id) > 0) {
    const idx = nextCollection.findIndex(
      (c) => Number(c.pokemon_id ?? c.id) === Number(unlockedPokemon.pokemon_id)
    );
    if (idx >= 0) {
      nextCollection[idx] = { ...nextCollection[idx], ...unlockedPokemon, _optimistic: false };
    } else {
      nextCollection = [unlockedPokemon, ...nextCollection];
    }
  } else {
    nextCollection = nextCollection.map((c) =>
      Number(c.pokemon_id ?? c.id) === pid ? { ...c, _optimistic: false } : c
    );
  }

  return {
    ...bundle,
    milestones: nextMilestones,
    collection: nextCollection,
  };
}
