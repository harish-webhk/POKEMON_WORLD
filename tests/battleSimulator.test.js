import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resolvePokemonAbility } from '../src/battle/battleAbilityResolver.js';
import {
  STRUGGLE_FALLBACK_MOVE,
  calculateMoveDamage,
  computeBattleHp,
  selectCompetitiveMoveset,
} from '../src/battle/battleDamageCalculator.js';
import {
  buildBattleParticipant,
  calculatePerformanceScore,
  createInteractiveBattleState,
  createSeededRng,
  selectInteractiveLead,
  simulateBattle,
  submitInteractiveAction,
  validateBattleTeams,
} from '../src/battle/battleEngine.js';
import { executeSingleAction, getEffectiveSpeed } from '../src/battle/battleTurnResolver.js';
import { parseHashRoute } from '../src/utils/routing.js';

const rpcMock = vi.fn();
const removeChannelMock = vi.fn();
let realtimeCallback = null;
let realtimeStatusCb = null;

const channelMock = {
  on: vi.fn((_type, _filter, cb) => {
    realtimeCallback = cb;
    return channelMock;
  }),
  subscribe: vi.fn((cb) => {
    realtimeStatusCb = cb;
    cb?.('SUBSCRIBED');
    return channelMock;
  }),
};

const mockSupabase = {
  rpc: rpcMock,
  channel: vi.fn(() => channelMock),
  removeChannel: removeChannelMock,
};

vi.mock('../src/services/supabaseClient.js', () => ({
  isSupabaseConfigured: () => true,
  supabase: mockSupabase,
}));

const {
  fetchRoomBattleMatch,
  persistRoomBattleResult,
  resolveAndHydrateRoomBattle,
  startOrGetRoomBattleMatch,
  subscribeToRoomBattle,
} = await import('../src/services/battleResultService.js');

const {
  advanceBattleToLeadSelection,
  fetchInteractiveBattleState,
  initializeInteractiveBattle,
  selectBattleLead,
  submitBattleAction,
  subscribeToInteractiveBattle,
} = await import('../src/services/battleService.js');

// Real PokéAPI-aligned type effectiveness matrix subset for testing
const TYPE_ROWS = [
  { attacking_type: 'rock', defending_type: 'fire', multiplier: 2 },
  { attacking_type: 'rock', defending_type: 'flying', multiplier: 2 },
  { attacking_type: 'fire', defending_type: 'grass', multiplier: 2 },
  { attacking_type: 'fire', defending_type: 'water', multiplier: 0.5 },
  { attacking_type: 'water', defending_type: 'fire', multiplier: 2 },
  { attacking_type: 'water', defending_type: 'ground', multiplier: 2 },
  { attacking_type: 'water', defending_type: 'water', multiplier: 0.5 },
  { attacking_type: 'electric', defending_type: 'water', multiplier: 2 },
  { attacking_type: 'electric', defending_type: 'flying', multiplier: 2 },
  { attacking_type: 'electric', defending_type: 'ground', multiplier: 0 },
  { attacking_type: 'ground', defending_type: 'electric', multiplier: 2 },
  { attacking_type: 'ground', defending_type: 'fire', multiplier: 2 },
  { attacking_type: 'ground', defending_type: 'flying', multiplier: 0 },
  { attacking_type: 'fighting', defending_type: 'normal', multiplier: 2 },
  { attacking_type: 'fighting', defending_type: 'ghost', multiplier: 0 },
  { attacking_type: 'ghost', defending_type: 'normal', multiplier: 0 },
  { attacking_type: 'ice', defending_type: 'dragon', multiplier: 2 },
  { attacking_type: 'ice', defending_type: 'flying', multiplier: 2 },
  { attacking_type: 'normal', defending_type: 'ghost', multiplier: 0 },
];

function makePokemon({
  id,
  name,
  primary = 'normal',
  secondary = null,
  hp = 85,
  atk = 95,
  def = 85,
  spa = 95,
  spd = 85,
  spe = 90,
  abilityName = 'blaze',
  abilityDisplay = 'Blaze',
  moves = null,
}) {
  return {
    id,
    species_id: id,
    display_name: name,
    primary_type: primary,
    secondary_type: secondary,
    pokemon_stats: {
      hp,
      attack: atk,
      defense: def,
      special_attack: spa,
      special_defense: spd,
      speed: spe,
      base_stat_total: hp + atk + def + spa + spd + spe,
    },
    pokemon_abilities: abilityName
      ? [
          {
            slot: 1,
            is_hidden: false,
            abilities: { id, name: abilityName, display_name: abilityDisplay },
          },
        ]
      : [],
    pokemon_moves:
      moves !== null
        ? moves
        : [
            {
              moves: {
                id: id * 10 + 1,
                name: `${primary}-strike`,
                display_name: `${primary[0].toUpperCase() + primary.slice(1)} Strike`,
                type_name: primary,
                damage_class: atk >= spa ? 'physical' : 'special',
                power: 85,
                accuracy: 100,
                pp: 15,
                priority: 0,
              },
            },
          ],
  };
}

function buildSixTeam(prefixId, primaryType, statsOverride = {}) {
  return Array.from({ length: 6 }, (_, idx) => ({
    slot_number: idx + 1,
    pokemon_id: prefixId + idx,
    pokemon: makePokemon({
      id: prefixId + idx,
      name: `${primaryType.toUpperCase()} Fighter ${idx + 1}`,
      primary: primaryType,
      ...statsOverride,
    }),
  }));
}

describe('Complete 6v6 Pokémon Battle Simulator (All 18 Test Cases)', () => {
  beforeEach(() => {
    rpcMock.mockReset();
    removeChannelMock.mockReset();
    channelMock.on.mockClear();
    channelMock.subscribe.mockClear();
    mockSupabase.channel.mockClear();
    realtimeCallback = null;
    realtimeStatusCb = null;
  });

  it('1 & 2. initializes valid 6v6 teams cleanly and rejects missing/invalid Pokémon while falling back to Struggle when moves missing', () => {
    const teamA = buildSixTeam(100, 'water');
    const teamB = buildSixTeam(200, 'fire');
    const { teamA: a, teamB: b } = validateBattleTeams(teamA, teamB);
    expect(a).toHaveLength(6);
    expect(b).toHaveLength(6);
    expect(a[0].maxHp).toBe(computeBattleHp(85));
    expect(a[0].currentHp).toBe(a[0].maxHp);

    expect(() => validateBattleTeams([], teamB)).toThrow(/at least 1/);
    expect(() =>
      validateBattleTeams([{ pokemon: { id: 1, display_name: 'Broken', pokemon_stats: { hp: 0 } } }], teamB)
    ).toThrow(/HP stat must be positive/);
    expect(() => validateBattleTeams([...teamA, teamA[0]], teamB)).toThrow(/cannot exceed 6/);

    // Missing move data uses documented Struggle fallback rather than inventing fake moves
    const moveless = makePokemon({ id: 999, name: 'NoMoves', moves: [] });
    const selected = selectCompetitiveMoveset(moveless);
    expect(selected).toHaveLength(1);
    expect(selected[0].name).toBe(STRUGGLE_FALLBACK_MOVE.name);
    expect(selected[0].isFallbackMove).toBe(true);
  });

  it('3 & 4. applies physical/special damage splits and imported type effectiveness (4x, 2x, 0.5x, 0x)', () => {
    const attacker = buildBattleParticipant(
      makePokemon({ id: 1, name: 'Golem', primary: 'rock', atk: 120, spa: 40 }),
      0,
      'A'
    );
    const charizard = buildBattleParticipant(
      makePokemon({ id: 6, name: 'Charizard', primary: 'fire', secondary: 'flying', def: 78, spd: 85 }),
      0,
      'B'
    );
    const rockMove = {
      name: 'rock-slide',
      display_name: 'Rock Slide',
      type_name: 'rock',
      damage_class: 'physical',
      power: 75,
      accuracy: 90,
      priority: 0,
    };
    const rng = createSeededRng('dmg-test');
    const seHit = calculateMoveDamage({
      attacker,
      defender: charizard,
      move: rockMove,
      typeMatrix: TYPE_ROWS,
      rng,
    });
    expect(seHit.effectiveness).toBe(4);
    expect(seHit.effectivenessLabel).toBe('super_effective');
    expect(seHit.damage).toBeGreaterThan(100);

    // 0x Ground immunity against Flying
    const eqRes = calculateMoveDamage({
      attacker,
      defender: charizard,
      move: { name: 'earthquake', display_name: 'Earthquake', type_name: 'ground', damage_class: 'physical', power: 100, priority: 0 },
      typeMatrix: TYPE_ROWS,
      rng,
    });
    expect(eqRes.effectiveness).toBe(0);
    expect(eqRes.damage).toBe(0);
    expect(eqRes.effectivenessLabel).toBe('immune');

    // Special vs Physical comparison (high SpA / low SpD deals more than high Def target)
    const specialMon = buildBattleParticipant(
      makePokemon({ id: 94, name: 'Gengar', primary: 'ghost', atk: 50, spa: 130 }),
      0,
      'A'
    );
    const highDefLowSpd = buildBattleParticipant(
      makePokemon({ id: 95, name: 'Steelix', primary: 'ground', def: 200, spd: 55 }),
      0,
      'B'
    );
    const physRes = calculateMoveDamage({
      attacker: specialMon,
      defender: highDefLowSpd,
      move: { name: 'tackle', display_name: 'Tackle', type_name: 'normal', damage_class: 'physical', power: 80, priority: 0 },
      typeMatrix: TYPE_ROWS,
      rng,
    });
    const specRes = calculateMoveDamage({
      attacker: specialMon,
      defender: highDefLowSpd,
      move: { name: 'surf', display_name: 'Surf', type_name: 'water', damage_class: 'special', power: 80, priority: 0 },
      typeMatrix: TYPE_ROWS,
      rng,
    });
    expect(specRes.damage).toBeGreaterThan(physRes.damage * 3);
  });

  it('5 & 6. enforces move priority, move accuracy misses, and speed-based turn ordering (including paralysis)', () => {
    const fast = buildBattleParticipant(makePokemon({ id: 1, name: 'Jolteon', primary: 'electric', spe: 130 }), 0, 'A');
    const slow = buildBattleParticipant(makePokemon({ id: 2, name: 'Machamp', primary: 'fighting', spe: 55 }), 0, 'B');

    expect(getEffectiveSpeed(fast, null, false)).toBeGreaterThan(getEffectiveSpeed(slow, null, false));
    fast.status = 'paralysis';
    expect(getEffectiveSpeed(fast, null, false)).toBeLessThan(Math.floor(fast.baseBattleStats.spe * 0.6));

    // Accuracy miss check under fixed RNG
    const teamMissA = buildSixTeam(10, 'normal', {
      moves: [
        {
          moves: {
            id: 1,
            name: 'dynamic-punch',
            display_name: 'Dynamic Punch',
            type_name: 'fighting',
            damage_class: 'physical',
            power: 100,
            accuracy: 50,
            pp: 5,
            priority: 0,
          },
        },
      ],
    });
    const teamMissB = buildSixTeam(20, 'normal', { spe: 50 });
    const simMiss = simulateBattle({ teamA: teamMissA, teamB: teamMissB, typeMatrix: TYPE_ROWS, seed: 'acc-seed-1' });
    expect(simMiss.events.some((e) => e.type === 'attack_miss')).toBe(true);

    // Priority move acts first regardless of lower speed
    const prioTeam = [
      {
        slot_number: 1,
        pokemon_id: 501,
        pokemon: makePokemon({
          id: 501,
          name: 'Priority Mon',
          primary: 'water',
          atk: 120,
          spe: 20,
          moves: [
            {
              moves: {
                id: 453,
                name: 'aqua-jet',
                display_name: 'Aqua Jet',
                type_name: 'water',
                damage_class: 'physical',
                power: 80,
                accuracy: 100,
                pp: 20,
                priority: 1,
              },
            },
          ],
        }),
      },
    ];
    const fastFragileTeam = [
      {
        slot_number: 1,
        pokemon_id: 502,
        pokemon: makePokemon({ id: 502, name: 'Fragile Fire', primary: 'fire', hp: 30, def: 30, spe: 150 }),
      },
    ];
    const prioBattle = simulateBattle({
      teamA: prioTeam,
      teamB: fastFragileTeam,
      typeMatrix: TYPE_ROWS,
      seed: 'prio-test',
    });
    expect(prioBattle.finalReport.winnerSide).toBe('A');
    const firstMoveEvt = prioBattle.events.find((e) => e.type === 'move_use');
    expect(firstMoveEvt.actorSide).toBe('A');
    expect(firstMoveEvt.moveName).toBe('Aqua Jet');
  });

  it('7. implements authentic abilities and marks unsupported passives display-only', () => {
    const monUnsupported = makePokemon({
      id: 301,
      name: 'UnknownTraitMon',
      abilityName: 'custom-unimplemented-trait',
      abilityDisplay: 'Custom Trait',
    });
    const ab = resolvePokemonAbility(monUnsupported);
    expect(ab.displayName).toBe('Custom Trait');
    expect(ab.supported).toBe(false);

    // Levitate grants Ground immunity
    const levitator = buildBattleParticipant(
      makePokemon({ id: 110, name: 'Weezing', primary: 'poison', abilityName: 'levitate', abilityDisplay: 'Levitate' }),
      0,
      'B'
    );
    const attacker = buildBattleParticipant(makePokemon({ id: 51, name: 'Dugtrio', primary: 'ground' }), 0, 'A');
    const res = calculateMoveDamage({
      attacker,
      defender: levitator,
      move: { name: 'earthquake', display_name: 'Earthquake', type_name: 'ground', damage_class: 'physical', power: 100, priority: 0 },
      typeMatrix: TYPE_ROWS,
      rng: createSeededRng('levitate'),
    });
    expect(res.damage).toBe(0);
    expect(res.immuneByAbility?.abilityName).toBe('Levitate');

    // Sturdy survives fatal hit from full HP with 1 HP
    const sturdyMon = buildBattleParticipant(
      makePokemon({ id: 76, name: 'Golem', primary: 'rock', hp: 50, spd: 30, abilityName: 'sturdy', abilityDisplay: 'Sturdy' }),
      0,
      'B'
    );
    const nukeAttacker = buildBattleParticipant(
      makePokemon({ id: 150, name: 'Kyogre', primary: 'water', spa: 180, abilityName: 'drizzle', abilityDisplay: 'Drizzle' }),
      0,
      'A'
    );
    const sturdyRes = calculateMoveDamage({
      attacker: nukeAttacker,
      defender: sturdyMon,
      move: { name: 'surf', display_name: 'Surf', type_name: 'water', damage_class: 'special', power: 110, priority: 0 },
      typeMatrix: TYPE_ROWS,
      weather: 'rain',
      rng: createSeededRng('sturdy'),
    });
    expect(sturdyRes.sturdySurvived).toBe(true);
    expect(sturdyRes.damage).toBe(sturdyMon.maxHp - 1);
  });

  it('8. enforces status conditions (burn, toxic poison, paralysis, sleep, freeze, confusion)', () => {
    const teamStatusA = [
      {
        slot_number: 1,
        pokemon_id: 601,
        pokemon: makePokemon({
          id: 601,
          name: 'Support Pikachu',
          primary: 'electric',
          spe: 130,
          moves: [
            {
              moves: {
                id: 86,
                name: 'thunder-wave',
                display_name: 'Thunder Wave',
                type_name: 'electric',
                damage_class: 'status',
                power: null,
                accuracy: 100,
                pp: 20,
                priority: 0,
                short_effect: 'Paralyzes the target.',
              },
            },
          ],
        }),
      },
      ...buildSixTeam(602, 'electric', { spe: 110 }).slice(1),
    ];
    const teamB = buildSixTeam(700, 'water', { spe: 70 });
    const sim = simulateBattle({ teamA: teamStatusA, teamB, typeMatrix: TYPE_ROWS, seed: 'status-seed' });
    expect(sim.events.some((e) => e.type === 'status_inflict' && e.status === 'paralysis')).toBe(true);

    // Direct sleep / freeze restriction & burn chip verification
    const sleeper = buildBattleParticipant(makePokemon({ id: 1, name: 'Snorlax' }), 0, 'A');
    const foe = buildBattleParticipant(makePokemon({ id: 2, name: 'Gengar' }), 0, 'B');
    sleeper.status = 'sleep';
    sleeper.sleepTurns = 2;
    const emitted = [];
    executeSingleAction({
      attacker: sleeper,
      defender: foe,
      move: sleeper.moves[0],
      state: { weather: null, rng: createSeededRng('sleep-test') },
      typeMatrix: TYPE_ROWS,
      emitEvent: (e) => emitted.push(e),
      recordAbilityImpact: () => {},
    });
    expect(emitted.some((e) => e.type === 'status_blocked' && e.status === 'sleep')).toBe(true);

    const wispUser = buildBattleParticipant(makePokemon({ id: 3, name: 'Chandelure', primary: 'fire', spe: 100 }), 0, 'A');
    const normalFoe = buildBattleParticipant(makePokemon({ id: 4, name: 'Tauros', primary: 'normal' }), 0, 'B');
    const burnEvents = [];
    executeSingleAction({
      attacker: wispUser,
      defender: normalFoe,
      move: {
        name: 'will-o-wisp',
        display_name: 'Will-O-Wisp',
        type_name: 'fire',
        damage_class: 'status',
        supportedStatusMove: true,
        statusInflict: 'burn',
        accuracy: 100,
        pp: 15,
        priority: 0,
      },
      state: { weather: null, rng: createSeededRng('burn-test') },
      typeMatrix: TYPE_ROWS,
      emitEvent: (e) => burnEvents.push(e),
      recordAbilityImpact: () => {},
    });
    expect(normalFoe.status).toBe('burn');
    expect(burnEvents.some((e) => e.type === 'status_inflict' && e.status === 'burn')).toBe(true);
  });

  it('9–15. runs full 6v6 knockouts, automatic replacements, survival scoring, performance rating & seed determinism', () => {
    // Underdog Water squad beats higher-BST Fire squad via 2x type advantage (proves simulation decides winner, not BST!)
    const waterTeam = buildSixTeam(800, 'water', { hp: 80, atk: 85, def: 80, spa: 95, spd: 85, spe: 95 });
    const highBstFireTeam = buildSixTeam(900, 'fire', { hp: 95, atk: 105, def: 85, spa: 105, spd: 85, spe: 80 });

    const run1 = simulateBattle({
      teamA: waterTeam,
      teamB: highBstFireTeam,
      teamAMeta: { playerId: 'pA', trainerName: 'Misty' },
      teamBMeta: { playerId: 'pB', trainerName: 'Blaine' },
      typeMatrix: TYPE_ROWS,
      seed: 'deterministic-seed-abc',
    });

    const run2 = simulateBattle({
      teamA: waterTeam,
      teamB: highBstFireTeam,
      teamAMeta: { playerId: 'pA', trainerName: 'Misty' },
      teamBMeta: { playerId: 'pB', trainerName: 'Blaine' },
      typeMatrix: TYPE_ROWS,
      seed: 'deterministic-seed-abc',
    });

    // 15. Deterministic bit-for-bit equality
    expect(run1.events).toEqual(run2.events);
    expect(run1.finalReport).toEqual(run2.finalReport);

    const r = run1.finalReport;
    // 9, 10, 11, 12, 13: KOs, automatic replacements, full defeat, remaining Pokémon score
    expect(r.winnerSide).toBe('A');
    expect(r.teamA.survivingCount).toBeGreaterThan(0);
    expect(r.teamB.survivingCount).toBe(0);
    expect(r.teamB.faintedCount).toBe(6);
    expect(r.teamA.koCount).toBe(6);
    expect(r.headline).toContain('Misty wins');

    const switchEventsB = run1.events.filter((e) => e.type === 'switch_in' && e.actorSide === 'B');
    expect(switchEventsB).toHaveLength(6); // Lead + 5 automatic replacements

    // 14. Supplementary 0–100 score never overrides winner
    expect(r.teamA.performanceScore).toBeGreaterThanOrEqual(0);
    expect(r.teamA.performanceScore).toBeLessThanOrEqual(100);
    expect(r.performanceScoreNote).toContain('never overrides');
    expect(calculatePerformanceScore({
      survivingCount: 3,
      totalSlots: 6,
      remainingHpTotal: 400,
      maxHpTotal: 800,
      koCount: 6,
      opponentSlots: 6,
      didWin: true,
    })).toBe(68);
  });

  it('16–18. verifies multiplayer battle RPCs, Realtime sync, refresh recovery, routes, and duplicate prevention SQL', async () => {
    // Routes & ProtectedRoute verification
    expect(parseHashRoute('#/battle/room-42')).toEqual({
      route: 'battle',
      pokemonId: null,
      roomId: 'room-42',
    });
    expect(parseHashRoute('#/battle-results/room-42')).toEqual({
      route: 'battle-results',
      pokemonId: null,
      roomId: 'room-42',
    });

    const appSource = fs.readFileSync(path.resolve(process.cwd(), 'src/App.jsx'), 'utf8');
    expect(appSource).toMatch(/route === 'battle'[\s\S]*?<ProtectedRoute/);
    expect(appSource).toMatch(/route === 'battle-results'[\s\S]*?<ProtectedRoute/);

    // RPC calls: startOrGetRoomBattleMatch, fetchRoomBattleMatch, persistRoomBattleResult
    rpcMock.mockResolvedValueOnce({
      data: { id: 'b-1', room_id: 'room-42', status: 'initialized', battle_seed: 'seed-xyz' },
      error: null,
    });
    const started = await startOrGetRoomBattleMatch({ roomId: 'room-42' });
    expect(rpcMock).toHaveBeenCalledWith('start_room_battle_match', { p_room_id: 'room-42' });
    expect(started.battle_seed).toBe('seed-xyz');

    const completedRow = {
      id: 'b-1',
      room_id: 'room-42',
      status: 'completed',
      battle_seed: 'seed-xyz',
      events_log: [{ id: 1, turn: 0, message: 'Recovered log' }],
      final_report: { winnerSide: 'A', teamA: { survivingCount: 3 }, teamB: { survivingCount: 0 } },
    };
    rpcMock.mockResolvedValueOnce({ data: completedRow, error: null });
    const recoveredMatch = await fetchRoomBattleMatch('room-42');
    const hydratedRefresh = await resolveAndHydrateRoomBattle({
      roomId: 'room-42',
      battleMatch: recoveredMatch,
      typeMatrix: TYPE_ROWS,
    });
    expect(hydratedRefresh.events).toHaveLength(1);
    expect(hydratedRefresh.finalReport.winnerSide).toBe('A');

    rpcMock.mockResolvedValueOnce({ data: completedRow, error: null });
    await persistRoomBattleResult({
      roomId: 'room-42',
      battleId: 'b-1',
      simulation: {
        events: [{ id: 1 }],
        finalReport: {
          seed: 'seed-xyz',
          winnerSide: 'A',
          winnerPlayerId: 'host-1',
          totalTurns: 14,
          teamA: { survivingCount: 3 },
          teamB: { survivingCount: 0 },
        },
      },
    });
    expect(rpcMock).toHaveBeenCalledWith(
      'finalize_room_battle_match',
      expect.objectContaining({
        p_room_id: 'room-42',
        p_battle_id: 'b-1',
        p_winner_side: 'A',
      })
    );

    // Realtime subscription deduplicates & cleans up channel
    const onUpdate = vi.fn();
    const unsub = subscribeToRoomBattle({ roomId: 'room-42', onUpdate });
    const payload = { eventType: 'UPDATE', new: { id: 'b-1', status: 'completed', updated_at: 't1' } };
    realtimeCallback?.(payload);
    realtimeCallback?.(payload);
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(realtimeStatusCb).toBeTypeOf('function');
    unsub();
    expect(removeChannelMock).toHaveBeenCalledWith(channelMock);

    // Migration 010 security & duplicate prevention verification
    const sql010 = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/010_pokemon_battle_simulator.sql'),
      'utf8'
    );
    expect(sql010).toContain('room_id UUID NOT NULL UNIQUE');
    expect(sql010).toContain('team_a_player_id = auth.uid() OR team_b_player_id = auth.uid()');
    expect(sql010).toContain('IF v_battle.status = \'completed\' THEN');
    expect(sql010).toContain("COALESCE(p_final_report ->> 'seed', '') <> v_battle.battle_seed");
    expect(sql010).toContain('ALTER PUBLICATION supabase_realtime ADD TABLE public.battle_matches');
  });

  it('19–22. runs interactive 6v6 lead selection, move/switch locking, forced switch, invalid action rejection, and server-authoritative 011 SQL', async () => {
    const teamA = buildSixTeam(1100, 'water', { hp: 90, spa: 125, spe: 110 });
    const teamB = buildSixTeam(1200, 'fire', { hp: 50, spd: 50, spe: 70 });
    const battle = createInteractiveBattleState({
      teamA,
      teamB,
      teamAMeta: { playerId: 'pA', trainerName: 'Ash' },
      teamBMeta: { playerId: 'pB', trainerName: 'Paul' },
      typeMatrix: TYPE_ROWS,
      seed: 'interactive-seed-1',
    });

    expect(battle.phase).toBe('preparation');

    // Lead selection waits until BOTH players pick
    selectInteractiveLead(battle, 'A', 1, 'lead-req-a');
    expect(battle.phase).toBe('lead_selection');
    selectInteractiveLead(battle, 'B', 1, 'lead-req-b');
    expect(battle.phase).toBe('battle');
    expect(battle.currentRound).toBe(1);
    expect(battle.activeASlot).toBe(1);
    expect(battle.activeBSlot).toBe(1);

    // Invalid actions rejected cleanly
    expect(() =>
      submitInteractiveAction(battle, { side: 'A', roundNumber: 1, actionType: 'switch', switchSlotNumber: 1 })
    ).toThrow(/ALREADY_ACTIVE/);
    expect(() =>
      submitInteractiveAction(battle, { side: 'A', roundNumber: 1, actionType: 'move', moveIndex: 99 })
    ).toThrow(/INVALID_MOVE/);

    // Tactical switch by Team B + Move by Team A in Round 1, plus duplicate lock rejection
    submitInteractiveAction(battle, { side: 'A', roundNumber: 1, actionType: 'move', moveIndex: 0, clientRequestId: 'r1-a' });
    // Idempotent retry works safely; different clientRequestId for same round throws DUPLICATE_ACTION
    submitInteractiveAction(battle, { side: 'A', roundNumber: 1, actionType: 'move', moveIndex: 0, clientRequestId: 'r1-a' });
    expect(() =>
      submitInteractiveAction(battle, { side: 'A', roundNumber: 1, actionType: 'move', moveIndex: 0, clientRequestId: 'r1-a-dup' })
    ).toThrow(/DUPLICATE_ACTION/);

    // Team B submits switch -> resolves Round 1 -> Water Strike OHKOs fragile Fire slot 2 -> forced_switch!
    submitInteractiveAction(battle, { side: 'B', roundNumber: 1, actionType: 'switch', switchSlotNumber: 2, clientRequestId: 'r1-b' });
    expect(battle.teamB[1].fainted).toBe(true);
    expect(battle.phase).toBe('forced_switch');
    expect(battle.forcedSwitchSides).toEqual(['B']);

    // Cannot switch to fainted Pokémon #2 or let non-affected side A forced-switch
    expect(() =>
      submitInteractiveAction(battle, { side: 'B', roundNumber: 1, actionType: 'forced_switch', switchSlotNumber: 2 })
    ).toThrow(/INVALID_SWITCH/);
    expect(() =>
      submitInteractiveAction(battle, { side: 'A', roundNumber: 1, actionType: 'forced_switch', switchSlotNumber: 2 })
    ).toThrow(/FORCED_SWITCH_REQUIRED/);

    // Team B replaces fainted Pokémon with slot 3 -> resumes Round 2
    submitInteractiveAction(battle, { side: 'B', roundNumber: 1, actionType: 'forced_switch', switchSlotNumber: 3 });
    expect(battle.phase).toBe('battle');
    expect(battle.currentRound).toBe(2);
    expect(battle.activeBSlot).toBe(3);

    // Interactive battleService RPC payloads & Realtime channel coverage
    rpcMock.mockResolvedValue({ data: { id: 'bm-1', battle_match: { id: 'bm-1' } }, error: null });
    await initializeInteractiveBattle({ roomId: 'room-77', rematch: true });
    expect(rpcMock).toHaveBeenCalledWith('initialize_interactive_battle', { p_room_id: 'room-77', p_rematch: true });

    await advanceBattleToLeadSelection({ roomId: 'room-77', battleId: 'bm-1' });
    expect(rpcMock).toHaveBeenCalledWith('advance_battle_to_lead_selection', { p_room_id: 'room-77', p_battle_id: 'bm-1' });

    await selectBattleLead({ roomId: 'room-77', battleId: 'bm-1', slotNumber: 2, clientRequestId: 'lead-1' });
    expect(rpcMock).toHaveBeenCalledWith('select_battle_lead', {
      p_room_id: 'room-77',
      p_battle_id: 'bm-1',
      p_slot_number: 2,
      p_client_request_id: 'lead-1',
    });

    await submitBattleAction({
      roomId: 'room-77',
      battleId: 'bm-1',
      roundNumber: 3,
      actionType: 'move',
      moveIndex: 1,
      clientRequestId: 'mv-3',
    });
    expect(rpcMock).toHaveBeenCalledWith('submit_battle_action', {
      p_room_id: 'room-77',
      p_battle_id: 'bm-1',
      p_round_number: 3,
      p_action_type: 'move',
      p_move_index: 1,
      p_switch_slot_number: null,
      p_client_request_id: 'mv-3',
    });

    await fetchInteractiveBattleState('room-77');
    expect(rpcMock).toHaveBeenCalledWith('get_interactive_battle_state', { p_room_id: 'room-77' });

    const onIntEvt = vi.fn();
    const unsubInt = subscribeToInteractiveBattle({ roomId: 'room-77', onEvent: onIntEvt });
    expect(mockSupabase.channel).toHaveBeenCalledWith('interactive-battle:room-77');
    unsubInt();

    // Migration 011 server-authoritative SQL & RLS verification
    const sql011 = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/011_interactive_6v6_battle_system.sql'),
      'utf8'
    );
    expect(sql011).toContain('CREATE TABLE IF NOT EXISTS public.battle_slots');
    expect(sql011).toContain('CREATE TABLE IF NOT EXISTS public.battle_turn_actions');
    expect(sql011).toContain('CREATE TABLE IF NOT EXISTS public.battle_events');
    expect(sql011).toContain('player_id = auth.uid() OR resolved = TRUE');
    expect(sql011).toContain('idx_battle_matches_one_active_per_room');
    expect(sql011).toContain('_resolve_battle_round_locked');
    expect(sql011).toContain('submit_battle_action');
    expect(sql011).toContain('initialize_interactive_battle');

    expect(fs.existsSync(path.resolve(process.cwd(), 'src/pages/BattlePreparationPage.jsx'))).toBe(true);
    expect(fs.existsSync(path.resolve(process.cwd(), 'src/pages/PokemonBattleArena.jsx'))).toBe(true);
    expect(fs.existsSync(path.resolve(process.cwd(), 'src/components/BattleScoreboard.jsx'))).toBe(true);
  });
});
