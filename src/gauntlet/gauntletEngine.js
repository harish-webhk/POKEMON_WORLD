import { createSeededRng } from '../battle/battleEngine.js';
import {
  GAUNTLET_DRAFT_POOL_IDS,
  GAUNTLET_SCOUT_TIER_IDS,
  GAUNTLET_STAGES,
} from './gauntletConfig.js';

const ACTIVE_RUN_STORAGE_KEY = 'pda_gauntlet_active_run_v1';
const LOCAL_BADGES_STORAGE_KEY = 'pda_gauntlet_badges_v1';

export function createGauntletSeed(prefix = 'gauntlet') {
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${rand}`;
}

/**
 * Deterministically picks 12 draft candidates for a 6-Pokémon Gauntlet squad
 * from a shared seed (ensuring 1v1 Online Race fairness).
 */
export function pickSeededDraftCandidateIds(seed, count = 12, extraPoolIds = []) {
  const rng = createSeededRng(`${seed}:draft`);
  const merged = Array.from(new Set([...GAUNTLET_DRAFT_POOL_IDS, ...(extraPoolIds || [])])).filter(
    (id) => Number.isInteger(Number(id)) && Number(id) > 0
  );
  const shuffled = merged.slice();
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled.slice(0, Math.min(count, shuffled.length));
}

/**
 * Deterministically picks 3 higher-tier Scout & Swap replacement Pokémon for a checkpoint stage.
 */
export function pickSeededScoutOfferIds(seed, stageIndex, excludeIds = []) {
  const rng = createSeededRng(`${seed}:scout:${stageIndex}`);
  const excluded = new Set((excludeIds || []).map(Number));
  const eligible = GAUNTLET_SCOUT_TIER_IDS.filter((id) => !excluded.has(id));
  const pool = eligible.length >= 3 ? eligible.slice() : GAUNTLET_DRAFT_POOL_IDS.filter((id) => !excluded.has(id));
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, 3);
}

export function createGauntletRunState({
  runId = null,
  seed = null,
  mode = 'solo',
  raceRoomId = null,
  raceInviteCode = null,
  teamEntries = [],
}) {
  const id =
    runId ||
    (typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `run-${Date.now()}`);
  const cleanSeed = seed || createGauntletSeed();
  const normalizedTeam = (teamEntries || []).slice(0, 6).map((entry, idx) => {
    const hpStat = Number(entry?.pokemon?.pokemon_stats?.hp || entry?.pokemon?.hp || 80);
    const maxHp = Math.max(100, Math.floor(hpStat * 2 + 110));
    return {
      slot_number: idx + 1,
      pokemon_id: entry.pokemon_id || entry.pokemon?.id,
      pokemon: entry.pokemon,
      maxHp,
      currentHp: maxHp,
      fainted: false,
    };
  });

  return {
    id,
    seed: cleanSeed,
    mode,
    raceRoomId,
    raceInviteCode,
    phase: 'map', // 'map' | 'battle' | 'checkpoint' | 'champion' | 'failed'
    currentStageIndex: 1,
    stagesCleared: 0,
    badgesEarnedInRun: [],
    team: normalizedTeam,
    score: 0,
    startedAtMs: Date.now(),
    elapsedSeconds: 0,
    lastRewardApplied: null,
  };
}

/**
 * Syncs persistent HP and fainted status from completed 6v6 Battle Arena slots back into the Gauntlet run.
 */
export function syncTeamAfterBattleVictory(team = [], arenaTeamASlots = []) {
  const slotByNumber = new Map(
    (arenaTeamASlots || []).map((s) => [Number(s.slot_number), s])
  );
  return team.map((member) => {
    const slot = slotByNumber.get(Number(member.slot_number));
    if (!slot) return member;
    const maxHp = Number(slot.max_hp || member.maxHp || 150);
    const currentHp = Math.max(0, Math.min(maxHp, Math.round(Number(slot.current_hp ?? maxHp))));
    const fainted = Boolean(slot.fainted || currentHp <= 0);
    return {
      ...member,
      maxHp,
      currentHp: fainted ? 0 : currentHp,
      fainted,
    };
  });
}

export function computeGauntletScore({ stagesCleared = 0, team = [], elapsedSeconds = 0 }) {
  const aliveCount = team.filter((m) => !m.fainted && m.currentHp > 0).length;
  const hpRatio =
    team.length > 0
      ? team.reduce((acc, m) => acc + (m.fainted ? 0 : m.currentHp / Math.max(1, m.maxHp)), 0) /
        team.length
      : 0;
  const stagePoints = stagesCleared * 250;
  const survivalBonus = aliveCount * 45 + Math.round(hpRatio * 120);
  const speedBonus = Math.max(0, 300 - Math.floor(elapsedSeconds / 15));
  return stagePoints + survivalBonus + speedBonus;
}

/**
 * Applies one of the 3 Pokémon Center checkpoint rewards between Gauntlet battles:
 * - 'full_heal': Restores all surviving Pokémon to 100% HP.
 * - 'revive_station': Revives up to 2 fainted Pokémon at 75% HP (and heals surviving +20%).
 * - 'scout_swap': Replaces a selected slot with a fresh 100% HP scouted Pokémon.
 */
export function applyCheckpointReward(run, rewardType, { swapOutSlot = null, swapInPokemon = null } = {}) {
  if (!run || run.phase !== 'checkpoint') return run;

  let nextTeam = run.team.map((m) => ({ ...m }));
  let summary = '';

  if (rewardType === 'full_heal') {
    nextTeam = nextTeam.map((m) =>
      m.fainted ? m : { ...m, currentHp: m.maxHp }
    );
    summary = 'All surviving Pokémon restored to 100% HP!';
  } else if (rewardType === 'revive_station') {
    let revived = 0;
    nextTeam = nextTeam.map((m) => {
      if (m.fainted && revived < 2) {
        revived += 1;
        return {
          ...m,
          fainted: false,
          currentHp: Math.max(1, Math.round(m.maxHp * 0.75)),
        };
      }
      if (!m.fainted) {
        return {
          ...m,
          currentHp: Math.min(m.maxHp, Math.round(m.currentHp + m.maxHp * 0.2)),
        };
      }
      return m;
    });
    summary =
      revived > 0
        ? `Revived ${revived} fainted Pokémon at 75% HP and restored squad stamina.`
        : 'Squad revitalized (+20% HP restored to active team).';
  } else if (rewardType === 'scout_swap' && swapInPokemon && swapOutSlot != null) {
    const hpStat = Number(swapInPokemon?.pokemon_stats?.hp || swapInPokemon?.hp || 90);
    const maxHp = Math.max(110, Math.floor(hpStat * 2 + 110));
    nextTeam = nextTeam.map((m) =>
      Number(m.slot_number) === Number(swapOutSlot)
        ? {
            slot_number: Number(swapOutSlot),
            pokemon_id: swapInPokemon.id,
            pokemon: swapInPokemon,
            maxHp,
            currentHp: maxHp,
            fainted: false,
          }
        : m
    );
    summary = `Scouted ${swapInPokemon.display_name || swapInPokemon.name} into Slot #${swapOutSlot} at full HP!`;
  }

  return {
    ...run,
    team: nextTeam,
    phase: 'map',
    lastRewardApplied: summary,
  };
}

export function getStageMeta(stageIndex) {
  return GAUNTLET_STAGES.find((s) => s.stageIndex === Number(stageIndex)) || GAUNTLET_STAGES[0];
}

export function saveActiveGauntletRun(run) {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    if (!run) {
      window.localStorage.removeItem(ACTIVE_RUN_STORAGE_KEY);
    } else {
      window.localStorage.setItem(ACTIVE_RUN_STORAGE_KEY, JSON.stringify(run));
    }
  } catch {
    // Ignore storage quota issues
  }
}

export function loadActiveGauntletRun() {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(ACTIVE_RUN_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function clearActiveGauntletRun() {
  saveActiveGauntletRun(null);
}

export function loadLocalGymBadges() {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_BADGES_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalGymBadge(badgeKey, stageIndex) {
  if (!badgeKey || typeof window === 'undefined' || !window.localStorage) return loadLocalGymBadges();
  const current = loadLocalGymBadges();
  if (current.some((b) => b.badge_key === badgeKey)) return current;
  const next = [
    ...current,
    { badge_key: badgeKey, stage_index: stageIndex, earned_at: new Date().toISOString() },
  ].sort((a, b) => Number(a.stage_index) - Number(b.stage_index));
  try {
    window.localStorage.setItem(LOCAL_BADGES_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}
