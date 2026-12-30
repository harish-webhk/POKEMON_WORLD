/**
 * PokéCatch 2.0 — exploration progress model (discoveries, visits, journal, missions, milestones).
 * Pure reducers shared by the offline/local persistence layer. The Supabase RPCs write the same shape
 * server-side; when signed in the UI hydrates from the server and these reducers are only used as the
 * migration-missing fallback.
 */
import {
  EXPLORATION_REWARDS,
  MILESTONES,
  MISSION_TEMPLATES,
  MISSIONS_PER_PERIOD,
  RARITY_META,
  explorationLevelFromDiscovered,
} from './worldConfig.js';
import { getPeriodEnd, getPeriodStart, worldHash01 } from './worldClock.js';

export const JOURNAL_LIMIT = 300;

export function createEmptyExplorationState() {
  return {
    version: 1,
    discoveries: {},
    visits: {},
    journal: [],
    rareFound: 0,
    milestonesClaimed: {},
    missionClaims: {},
    legendaryCooldownUntil: 0,
  };
}

function uid(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e9).toString(36)}`;
}

function rarityRank(r) {
  return RARITY_META[r]?.rank ?? 0;
}

function pushJournal(state, entry) {
  const journal = [{ id: uid('j'), ...entry }, ...state.journal].slice(0, JOURNAL_LIMIT);
  return { ...state, journal };
}

export function getExplorationStats(state) {
  const disc = Object.values(state.discoveries || {});
  const destinations = Object.keys(state.visits || {}).length;
  const discovered = disc.length;
  return {
    discovered,
    caught: disc.filter((d) => d.caught).length,
    seenNotCaught: disc.filter((d) => !d.caught).length,
    destinations,
    rare: Number(state.rareFound || 0),
    level: explorationLevelFromDiscovered(discovered),
  };
}

/** @returns {{state, rewards:{xp:number,coins:number}, isFirstVisitToday:boolean}} */
export function recordVisit(state, destinationId, ctx, nowMs = Date.now()) {
  const dayKey = new Date(getPeriodStart('daily', nowMs)).toISOString().slice(0, 10);
  const prev = state.visits?.[destinationId];
  const firstToday = !prev || prev.lastDay !== dayKey;
  const visit = {
    count: (prev?.count || 0) + (firstToday ? 1 : 0),
    first_at: prev?.first_at || nowMs,
    last_at: nowMs,
    lastDay: dayKey,
  };
  let next = { ...state, visits: { ...state.visits, [destinationId]: visit } };
  if (firstToday) {
    next = pushJournal(next, {
      kind: 'visit',
      destination_id: destinationId,
      season: ctx.season,
      weather: ctx.weather,
      time_slot: ctx.timeSlot,
      is_new: !prev,
      is_rare: false,
      created_at: nowMs,
    });
  }
  return { state: next, rewards: firstToday ? { ...EXPLORATION_REWARDS.visitDaily } : { xp: 0, coins: 0 }, isFirstVisitToday: firstToday };
}

function conditionBonus(encounter) {
  const c = encounter?.conditions || {};
  const rare = c.weather === 'thunderstorm' || c.weather === 'fog' || c.weather === 'aurora' || c.timeSlot === 'night';
  return rare ? EXPLORATION_REWARDS.conditionBonus : { xp: 0, coins: 0 };
}

/** Marks an encounter as SEEN (discovered). Idempotent per encounterUid. */
export function recordSeen(state, encounter, nowMs = Date.now()) {
  const pid = Number(encounter.pokemon_id);
  const existing = state.discoveries?.[pid];
  const isNew = !existing;
  const rank = rarityRank(encounter.rarity);
  const isRare = rank >= 2;
  const disc = {
    pokemon_id: pid,
    species_id: Number(encounter.species_id || pid),
    name: encounter.name,
    display_name: encounter.base_display_name || encounter.display_name,
    primary_type: encounter.primary_type,
    secondary_type: encounter.secondary_type || null,
    artwork_url: encounter.fallback_artwork_url || encounter.artwork_url,
    best_rarity: existing && rarityRank(existing.best_rarity) > rank ? existing.best_rarity : encounter.rarity,
    caught: Boolean(existing?.caught),
    times_seen: (existing?.times_seen || 0) + 1,
    times_caught: existing?.times_caught || 0,
    first_seen_at: existing?.first_seen_at || nowMs,
    first_seen_destination: existing?.first_seen_destination || encounter.destinationId,
    first_seen_conditions: existing?.first_seen_conditions || encounter.conditions || null,
    first_caught_at: existing?.first_caught_at || null,
    first_caught_destination: existing?.first_caught_destination || null,
  };
  let next = { ...state, discoveries: { ...state.discoveries, [pid]: disc } };
  next = pushJournal(next, {
    kind: 'seen',
    destination_id: encounter.destinationId,
    pokemon_id: pid,
    species_id: disc.species_id,
    display_name: disc.display_name,
    primary_type: disc.primary_type,
    secondary_type: disc.secondary_type,
    rarity: encounter.rarity,
    rarity_rank: rank,
    is_new: isNew,
    is_rare: isRare,
    season: encounter.conditions?.season,
    weather: encounter.conditions?.weather,
    time_slot: encounter.conditions?.timeSlot,
    created_at: nowMs,
  });
  if (isNew && isRare) next.rareFound = Number(next.rareFound || 0) + 1;
  const rewards = { xp: 0, coins: 0 };
  if (isNew) {
    rewards.xp += EXPLORATION_REWARDS.newDiscovery.xp + (isRare ? EXPLORATION_REWARDS.rareDiscoveryXp : 0);
    rewards.coins += EXPLORATION_REWARDS.newDiscovery.coins;
    const cb = conditionBonus(encounter);
    rewards.xp += cb.xp;
    rewards.coins += cb.coins;
  }
  return { state: next, rewards, isNewDiscovery: isNew, isRare };
}

export function recordCaught(state, encounter, nowMs = Date.now()) {
  const pid = Number(encounter.pokemon_id);
  const seen = state.discoveries?.[pid] ? { state, rewards: { xp: 0, coins: 0 } } : recordSeen(state, encounter, nowMs);
  let base = seen.state;
  const existing = base.discoveries[pid];
  const firstCatch = !existing.caught;
  const disc = {
    ...existing,
    caught: true,
    times_caught: (existing.times_caught || 0) + 1,
    first_caught_at: existing.first_caught_at || nowMs,
    first_caught_destination: existing.first_caught_destination || encounter.destinationId,
  };
  base = { ...base, discoveries: { ...base.discoveries, [pid]: disc } };
  base = pushJournal(base, {
    kind: 'caught',
    destination_id: encounter.destinationId,
    pokemon_id: pid,
    species_id: disc.species_id,
    display_name: disc.display_name,
    primary_type: disc.primary_type,
    secondary_type: disc.secondary_type,
    rarity: encounter.rarity,
    rarity_rank: rarityRank(encounter.rarity),
    is_new: firstCatch,
    is_rare: rarityRank(encounter.rarity) >= 2,
    season: encounter.conditions?.season,
    weather: encounter.conditions?.weather,
    time_slot: encounter.conditions?.timeSlot,
    created_at: nowMs,
  });
  const rewards = { ...seen.rewards };
  if (firstCatch) {
    rewards.xp += EXPLORATION_REWARDS.newCatch.xp;
    rewards.coins += EXPLORATION_REWARDS.newCatch.coins;
  }
  return { state: base, rewards, isFirstCatch: firstCatch };
}

export function setLegendaryCooldown(state, nowMs, minutes) {
  return { ...state, legendaryCooldownUntil: nowMs + minutes * 60000 };
}

/** ---- Missions ---- */
export function getActiveMissions(period, nowMs = Date.now()) {
  const templates = MISSION_TEMPLATES.filter((m) => m.period === period);
  const periodStart = getPeriodStart(period, nowMs);
  const periodIndex = Math.floor(periodStart / 86400000);
  const ranked = templates
    .map((t, i) => ({ t, r: worldHash01(periodIndex, i, period === 'daily' ? 1 : 2) }))
    .sort((a, b) => a.r - b.r || a.t.key.localeCompare(b.t.key))
    .slice(0, MISSIONS_PER_PERIOD[period]);
  return ranked.map(({ t }) => ({
    ...t,
    periodStart,
    periodEnd: getPeriodEnd(period, nowMs),
    claimKey: `${t.key}|${periodStart}`,
  }));
}

function journalMatches(entry, filter) {
  if (filter.type && entry.primary_type !== filter.type && entry.secondary_type !== filter.type) return false;
  if (filter.destination && entry.destination_id !== filter.destination) return false;
  if (filter.time && entry.time_slot !== filter.time) return false;
  if (filter.weather && entry.weather !== filter.weather) return false;
  if (filter.minRarityRank != null && (entry.rarity_rank ?? 0) < filter.minRarityRank) return false;
  return true;
}

export function computeMissionProgress(mission, journal) {
  const rows = (journal || []).filter(
    (e) => e.kind === mission.event && e.created_at >= mission.periodStart && e.created_at < mission.periodEnd && journalMatches(e, mission.filter || {})
  );
  let value;
  if (mission.distinct === 'species') value = new Set(rows.map((r) => r.species_id)).size;
  else if (mission.distinct === 'destination') value = new Set(rows.map((r) => r.destination_id)).size;
  else value = rows.length;
  return Math.min(mission.target, value);
}

export function getMissionBoard(state, nowMs = Date.now()) {
  const all = [...getActiveMissions('daily', nowMs), ...getActiveMissions('weekly', nowMs)];
  return all.map((m) => {
    const progress = computeMissionProgress(m, state.journal);
    return {
      ...m,
      progress,
      complete: progress >= m.target,
      claimed: Boolean(state.missionClaims?.[m.claimKey]),
    };
  });
}

export function claimMission(state, claimKey, nowMs = Date.now()) {
  const mission = getMissionBoard(state, nowMs).find((m) => m.claimKey === claimKey);
  if (!mission) return { state, error: 'Mission is not active.' };
  if (mission.claimed) return { state, error: 'Already claimed.' };
  if (!mission.complete) return { state, error: 'Mission is not complete yet.' };
  return {
    state: { ...state, missionClaims: { ...state.missionClaims, [claimKey]: nowMs } },
    rewards: { coins: mission.coins, xp: mission.xp },
    mission,
  };
}

/** ---- Milestones ---- */
export function getMilestoneBoard(state) {
  const stats = getExplorationStats(state);
  return MILESTONES.map((m) => {
    const value = stats[m.stat] || 0;
    return {
      ...m,
      value: Math.min(value, m.target),
      reached: value >= m.target,
      claimed: Boolean(state.milestonesClaimed?.[m.key]),
    };
  });
}

export function claimMilestone(state, key, nowMs = Date.now()) {
  const m = getMilestoneBoard(state).find((x) => x.key === key);
  if (!m) return { state, error: 'Unknown milestone.' };
  if (m.claimed) return { state, error: 'Already claimed.' };
  if (!m.reached) return { state, error: 'Milestone not reached.' };
  return {
    state: { ...state, milestonesClaimed: { ...state.milestonesClaimed, [key]: nowMs } },
    rewards: { coins: m.coins, xp: m.xp },
    milestone: m,
  };
}
