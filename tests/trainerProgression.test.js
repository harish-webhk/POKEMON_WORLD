import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpcCalls = [];

const mockSupabase = {
  auth: {
    getSession: vi.fn(async () => ({ data: { session: null }, error: null })),
  },
  rpc: vi.fn(async (fn, params) => {
    rpcCalls.push([fn, params]);
    return { data: null, error: { code: '42883', message: 'function does not exist' } };
  }),
  from: vi.fn(),
};

vi.mock('../src/services/supabaseClient.js', () => ({
  isSupabaseConfigured: () => true,
  supabase: mockSupabase,
}));

const {
  LEVEL_1_STARTERS,
  MAX_TRAINER_LEVEL,
  MILESTONE_SCHEDULE,
  XP_REWARD_TABLE,
} = await import('../src/progression/progressionConfig.js');

const {
  applyXpDelta,
  calculateLevelProgress,
  computeMatchXpBreakdown,
  evaluateAchievementProgressList,
  extractDistinctTeamTypes,
  getCrossedMilestoneLevels,
  getCumulativeXpForLevel,
  getXpRequiredForNextLevel,
  resolveUnlockedStarterEvolutions,
  selectDeterministicDailyMissions,
  selectDeterministicWeeklyChallenges,
  selectMilestoneRewardChoices,
} = await import('../src/progression/xpEngine.js');

const { getOrCreateGuestSession } = await import('../src/services/guestSession.js');
const {
  claimDailyMissionReward,
  claimMilestoneReward,
  claimWeeklyChallengeReward,
  clearGuestProgressionStore,
  equipCollectionAvatar,
  fetchTrainerProgressionBundle,
  loadGuestProgressionStore,
  recordPokedexInspectionEvent,
  saveGuestProgressionStore,
  selectStarterPokemon,
  submitProgressionMatchEvent,
} = await import('../src/services/progressionService.js');

const { validateUsername } = await import('../src/services/authService.js');

function installMockWindowStorage() {
  const store = new Map();
  globalThis.window = {
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
      _dump: () => Object.fromEntries(store.entries()),
    },
  };
  return store;
}

describe('Trainer Progression Engine & Service (Phases 2–16)', () => {
  beforeEach(() => {
    installMockWindowStorage();
    clearGuestProgressionStore();
    rpcCalls.length = 0;
  });

  it('1-2. Creates stable guest progression identity and enforces server-style username rules', async () => {
    const guest = getOrCreateGuestSession({ entryChosen: true });
    expect(guest.id).toMatch(/^guest_/);

    const bundle = await fetchTrainerProgressionBundle({ isAuthenticated: false });
    expect(bundle.progression.level).toBe(1);
    expect(bundle.progression.total_xp).toBe(0);
    expect(bundle.dailyMissions).toHaveLength(3);
    expect(bundle.weeklyChallenges).toHaveLength(3);

    expect(validateUsername('ab')).toBeTruthy();
    expect(validateUsername('bad-name!')).toBeTruthy();
    expect(validateUsername('Champion_Red_99')).toBeNull();
  });

  it('3-4. Enforces single Level 1 starter selection and prevents duplicate selection', async () => {
    expect(LEVEL_1_STARTERS.map((s) => s.id)).toEqual([4, 7, 1, 25]);
    const afterSelect = await selectStarterPokemon({ pokemonId: 4, isAuthenticated: false });
    expect(afterSelect.progression.starter_pokemon_id).toBe(4);
    expect(afterSelect.collection.some((c) => c.pokemon_id === 4 && c.is_starter)).toBe(true);
    expect(afterSelect.collection).toHaveLength(1);
    expect(afterSelect.profile.avatar_key).toBe('charmander');

    await expect(selectStarterPokemon({ pokemonId: 7, isAuthenticated: false })).rejects.toThrow(
      /already been permanently selected/i
    );
  });

  it('5-7. Calculates exact mode XP, victory bonuses, idempotency, and rejects abandoned matches', async () => {
    await selectStarterPokemon({ pokemonId: 25, isAuthenticated: false });

    const r1 = await submitProgressionMatchEvent({
      mode: 'pokedraft',
      matchId: 'match-draft-1',
      isOnline: true,
      didWin: true,
      typesUsed: ['electric', 'fire', 'water', 'grass'],
    });
    expect(r1.xp_awarded).toBe(XP_REWARD_TABLE.gameplay.pokedraft.completionXp + XP_REWARD_TABLE.gameplay.pokedraft.victoryBonusXp);

    // Duplicate matchId must award 0 XP
    const rDup = await submitProgressionMatchEvent({
      mode: 'pokedraft',
      matchId: 'match-draft-1',
      isOnline: true,
      didWin: true,
    });
    expect(rDup.duplicate).toBe(true);
    expect(rDup.xp_awarded).toBe(0);

    // Abandoned match must yield 0 XP
    const rAbandon = await submitProgressionMatchEvent({
      mode: 'arena_2d',
      matchId: 'match-abandoned-1',
      isAbandoned: true,
    });
    expect(rAbandon.awarded).toBe(false);
    expect(rAbandon.xp_awarded).toBe(0);

    // Pokémon Scale completion + mystery identification bonus
    const rScale = await submitProgressionMatchEvent({
      mode: 'pokemon_scale',
      matchId: 'match-scale-1',
      isCpu: true,
      scaleCorrectCount: 2,
    });
    expect(rScale.xp_awarded).toBe(20);
  });

  it('8-14. Handles balanced level curve, multi-level-ups, 3-choice milestones, starter evolutions, and Level 100 ultimate unlock', async () => {
    // Curve monotonicity & meaningful grind to Level 100
    expect(getXpRequiredForNextLevel(1)).toBe(75);
    expect(getCumulativeXpForLevel(100)).toBeGreaterThan(80000);
    expect(getCrossedMilestoneLevels(1, 25)).toEqual([2, 3, 5, 7, 10, 15, 20, 25]);

    const hugeJump = applyXpDelta(0, 6000);
    expect(hugeJump.leveledUp).toBe(true);
    expect(hugeJump.levelAfter).toBeGreaterThanOrEqual(20);
    expect(hugeJump.crossedMilestones).toEqual([2, 3, 5, 7, 10, 15, 20, 25]);

    // Guest crosses Levels 10..38 and unlocks starter evolutions + 3-choice bonus drafts + roadmap targets
    await selectStarterPokemon({ pokemonId: 4, isAuthenticated: false }); // Charmander
    const store = loadGuestProgressionStore();
    store.total_xp = getCumulativeXpForLevel(38);
    store.level = 38;
    saveGuestProgressionStore(store);

    const bundle = await fetchTrainerProgressionBundle({ isAuthenticated: false });
    expect(bundle.progression.level).toBe(38);
    // Charmander -> Charmeleon (Lv.14) -> Charizard (Lv.28) unlocked automatically
    const ownedIds = new Set(bundle.collection.map((c) => Number(c.pokemon_id)));
    expect(ownedIds.has(4)).toBe(true);
    expect(ownedIds.has(5)).toBe(true);
    expect(ownedIds.has(6)).toBe(true);
    expect(ownedIds.has(10034)).toBe(false); // Mega Charizard X requires Lv.50

    // Milestone 10 is pending with exactly 3 non-owned choices excluding roadmap & secret vault
    const ms10 = bundle.milestones.find((m) => m.milestone_level === 10);
    expect(ms10.status).toBe('pending');
    expect(ms10.option_pokemon_ids).toHaveLength(3);
    expect(ms10.option_pokemon_ids.every((id) => !ownedIds.has(id))).toBe(true);

    // Pick 1 of 3 — only the chosen Pokémon is added
    const chosenId = ms10.option_pokemon_ids[1];
    const afterClaim = await claimMilestoneReward({ milestoneLevel: 10, chosenPokemonId: chosenId });
    expect(afterClaim.collection.some((c) => c.pokemon_id === chosenId)).toBe(true);
    expect(afterClaim.collection.some((c) => c.pokemon_id === ms10.option_pokemon_ids[0])).toBe(false);

    // Duplicate milestone claim fails
    await expect(claimMilestoneReward({ milestoneLevel: 10, chosenPokemonId: chosenId })).rejects.toThrow(
      /already been claimed/i
    );

    // Equip newly unlocked Pokémon as avatar
    await equipCollectionAvatar({ pokemonId: chosenId });

    // Reach Level 100 -> Level 100 Ultimate Mystery Reward unlocked automatically & exactly once
    const store100 = loadGuestProgressionStore();
    store100.total_xp = getCumulativeXpForLevel(MAX_TRAINER_LEVEL);
    store100.level = MAX_TRAINER_LEVEL;
    saveGuestProgressionStore(store100);
    const bundle100 = await fetchTrainerProgressionBundle({ isAuthenticated: false });
    const lvl100Count = bundle100.collection.filter((c) => c.pokemon_id === 493).length;
    expect(lvl100Count).toBe(1);
    const ms100 = bundle100.milestones.find((m) => m.milestone_level === 100);
    expect(ms100.status).toBe('claimed');
    expect(ms100.selected_pokemon_id).toBe(493);
  });

  it('15-18. Generates deterministic daily/weekly missions, tracks distinct Pokédex inspections, and prevents duplicate claims', () => {
    const d1a = selectDeterministicDailyMissions('t-1', '2026-12-09');
    const d1b = selectDeterministicDailyMissions('t-1', '2026-12-09');
    const d2 = selectDeterministicDailyMissions('t-1', '2026-12-10');
    expect(d1a.map((m) => m.missionKey)).toEqual(d1b.map((m) => m.missionKey));
    expect(d1a).toHaveLength(3);
    expect(d2).toHaveLength(3);

    const w1a = selectDeterministicWeeklyChallenges('t-1', '2026-12-07');
    const w1b = selectDeterministicWeeklyChallenges('t-1', '2026-12-07');
    expect(w1a.map((c) => c.challengeKey)).toEqual(w1b.map((c) => c.challengeKey));
    expect(w1a).toHaveLength(3);
  });

  it('15b-18b. Distinct Pokédex inspections deduplicate repeats on same day and daily mission claim grants XP once', async () => {
    const store = loadGuestProgressionStore();
    store.dailyByDay = {
      [new Date().toISOString().slice(0, 10)]: [
        {
          mission_key: 'daily_inspect_pokedex_5',
          title: 'Field Researcher',
          description: 'Inspect 5 distinct Pokémon',
          metric: 'pokedex_distinct_inspected',
          target: 5,
          xp_reward: 30,
          progress: 0,
          is_completed: false,
          claimed_at: null,
        },
        {
          mission_key: 'daily_complete_battle_1',
          title: 'Battle Ready',
          description: 'Complete 1 battle',
          metric: 'matches_completed',
          target: 1,
          xp_reward: 25,
          progress: 0,
          is_completed: false,
          claimed_at: null,
        },
        {
          mission_key: 'daily_pokedraft_1',
          title: 'Draft Tactician',
          description: 'Complete 1 draft',
          metric: 'pokedraft_completed',
          target: 1,
          xp_reward: 35,
          progress: 0,
          is_completed: false,
          claimed_at: null,
        },
      ],
    };
    saveGuestProgressionStore(store);

    // Repeating Pikachu twice counts as 1 distinct inspection
    await recordPokedexInspectionEvent({ pokemonId: 25 });
    const rep = await recordPokedexInspectionEvent({ pokemonId: 25 });
    expect(rep.dailyCount).toBe(1);

    for (const id of [1, 4, 7, 150]) {
      await recordPokedexInspectionEvent({ pokemonId: id });
    }
    const after5 = await fetchTrainerProgressionBundle({ isAuthenticated: false });
    const inspectMission = after5.dailyMissions.find((m) => m.mission_key === 'daily_inspect_pokedex_5');
    expect(inspectMission.is_completed).toBe(true);

    const claim1 = await claimDailyMissionReward({ missionKey: 'daily_inspect_pokedex_5' });
    expect(claim1.grant.xp_awarded).toBe(30);
    const claim2 = await claimDailyMissionReward({ missionKey: 'daily_inspect_pokedex_5' });
    expect(claim2.grant.duplicate).toBe(true);
    expect(claim2.grant.xp_awarded).toBe(0);
  });

  it('19-21. Evaluates achievements and enforces CPU, same-opponent, and One-Device anti-abuse limits', () => {
    const cpuOk = computeMatchXpBreakdown({ mode: 'pokedraft', didWin: true, isCpu: true, cpuRewardsToday: 0 });
    expect(cpuOk.finalXp).toBe(35);

    const cpuCap = computeMatchXpBreakdown({
      mode: 'pokedraft',
      didWin: true,
      isCpu: true,
      cpuRewardsToday: XP_REWARD_TABLE.antiAbuse.dailyCpuRewardLimit,
    });
    expect(cpuCap.finalXp).toBe(0);
    expect(cpuCap.eligible).toBe(false);

    const oneDevice = computeMatchXpBreakdown({
      mode: 'arena_2d',
      didWin: true,
      isOneDevice: true,
      oneDeviceRewardsToday: 0,
    });
    expect(oneDevice.finalXp).toBe(Math.round(40 * XP_REWARD_TABLE.antiAbuse.oneDeviceXpMultiplier));

    const sameOppReduced = computeMatchXpBreakdown({
      mode: 'pokedraft',
      didWin: true,
      isOnline: true,
      sameOpponentMatchesToday: XP_REWARD_TABLE.antiAbuse.sameOpponentFullRewardLimit,
    });
    expect(sameOppReduced.multiplier).toBe(XP_REWARD_TABLE.antiAbuse.sameOpponentReducedMultiplier);

    const achList = evaluateAchievementProgressList({
      progression: { wins: 10, level: 50, starter_pokemon_id: 4, online_matches: 1 },
      collection: [{ pokemon_id: 4 }, { pokemon_id: 5 }, { pokemon_id: 6 }],
    });
    expect(achList.find((a) => a.id === 'first_victory').isUnlocked).toBe(true);
    expect(achList.find((a) => a.id === 'ten_match_winner').isUnlocked).toBe(true);
    expect(achList.find((a) => a.id === 'full_starter_family').isUnlocked).toBe(true);
    expect(achList.find((a) => a.id === 'level_50_trainer').isUnlocked).toBe(true);
  });

  it('23-25. Verifies Migration 028 RLS policies, immutable ledger trigger, guest link guards & fallback pool integrity', () => {
    const sql = fs.readFileSync(path.resolve('supabase/migrations/028_trainer_progression_system.sql'), 'utf8');
    expect(sql).toMatch(/ENABLE ROW LEVEL SECURITY/);
    expect(sql).toMatch(/prevent_xp_ledger_mutation/);
    expect(sql).toMatch(/trainer_xp_ledger_own_select/);
    expect(sql).toMatch(/update_trainer_username/);
    expect(sql).toMatch(/link_guest_progression_to_account/);
    expect(sql).toMatch(/\[ALREADY_CLAIMED\]/);

    // Verify extractDistinctTeamTypes extracts normalized unique types
    expect(
      extractDistinctTeamTypes([
        { pokemon: { primary_type: 'Fire', secondary_type: 'Flying' } },
        { pokemon: { primary_type: 'Water', secondary_type: null } },
      ])
    ).toEqual(['fire', 'flying', 'water']);

    // Verify canonical starter evolution resolver never invents forms when catalogue lacks them
    const evoRestricted = resolveUnlockedStarterEvolutions({
      starterPokemonId: 4,
      level: 80,
      catalogueById: new Map([[4, {}], [5, {}], [6, {}]]),
    });
    expect(evoRestricted.map((e) => e.pokemonId)).toEqual([4, 5, 6]);

    // Verify fallback pool picks 3 even when primary pool is empty
    const choices = selectMilestoneRewardChoices({
      milestoneLevel: 20,
      ownedIds: [144],
      catalogue: [],
      seed: 'test-seed',
    });
    expect(choices).toHaveLength(3);
    expect(choices).not.toContain(144);
    expect(MILESTONE_SCHEDULE).toHaveLength(24);
    expect(calculateLevelProgress(getCumulativeXpForLevel(100)).level).toBe(100);
  });
});
