import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildTypeMatrix } from '../src/utils/typeEffectiveness.js';
import { analyzeTeam, compareTeams } from '../src/utils/teamAnalysis.js';
import { MATRIX_ROWS } from './fixtures/typeRelationsFixture.js';

const removeChannelMock = vi.fn();
const registeredHandlers = [];
const channelMock = {
  on: vi.fn((type, filter, handler) => {
    registeredHandlers.push({ type, filter, handler });
    return channelMock;
  }),
  subscribe: vi.fn((cb) => {
    cb?.('SUBSCRIBED');
    return channelMock;
  }),
};

const fromMock = vi.fn();

vi.mock('../src/services/supabaseClient.js', () => ({
  isSupabaseConfigured: () => true,
  supabase: {
    from: fromMock,
    channel: vi.fn(() => channelMock),
    removeChannel: removeChannelMock,
  },
}));

const {
  buildPlayerAuctionHistory,
  fetchRoomTeamsSnapshot,
  reconcilePlayerWallet,
} = await import('../src/services/teamService.js');
const { subscribeToAuctionRoom } = await import('../src/services/auctionService.js');

const TYPE_MATRIX = buildTypeMatrix(MATRIX_ROWS);

function makeOwnedEntry({
  id,
  name,
  types,
  stats,
  price,
  abilities = [],
  moves = [],
}) {
  return {
    id: `own-${id}`,
    owner_id: 'u-1',
    pokemon_id: id,
    purchase_price: price,
    lot_id: `lot-${id}`,
    acquired_at: '2026-12-02T00:00:00Z',
    pokemon: {
      id,
      species_id: id,
      name: name.toLowerCase(),
      display_name: name,
      primary_type: types[0],
      secondary_type: types[1] || null,
      base_stat_total:
        stats.hp +
        stats.attack +
        stats.defense +
        stats.special_attack +
        stats.special_defense +
        stats.speed,
      pokemon_stats: stats,
      pokemon_abilities: abilities,
      pokemon_moves: moves.map((m) => ({ moves: m })),
    },
  };
}

const CHARIZARD = makeOwnedEntry({
  id: 6,
  name: 'Charizard',
  types: ['fire', 'flying'],
  stats: { hp: 78, attack: 84, defense: 78, special_attack: 109, special_defense: 85, speed: 100 },
  price: 18,
  abilities: [{ slot: 1, is_hidden: false, abilities: { name: 'blaze', display_name: 'Blaze' } }],
  moves: [
    { id: 53, name: 'flamethrower', display_name: 'Flamethrower', type_name: 'fire', damage_class: 'special', power: 90, priority: 0 },
    { id: 355, name: 'roost', display_name: 'Roost', type_name: 'flying', damage_class: 'status', power: null, priority: 0, short_effect: 'Restores half of max HP.' },
  ],
});

const GARCHOMP = makeOwnedEntry({
  id: 445,
  name: 'Garchomp',
  types: ['dragon', 'ground'],
  stats: { hp: 108, attack: 130, defense: 95, special_attack: 80, special_defense: 85, speed: 102 },
  price: 25,
  abilities: [{ slot: 3, is_hidden: true, abilities: { name: 'rough-skin', display_name: 'Rough Skin' } }],
  moves: [
    { id: 89, name: 'earthquake', display_name: 'Earthquake', type_name: 'ground', damage_class: 'physical', power: 100, priority: 0 },
    { id: 446, name: 'stealth-rock', display_name: 'Stealth Rock', type_name: 'rock', damage_class: 'status', power: null, priority: 0, short_effect: 'Sets Stealth Rock hazard.' },
  ],
});

const FERROTHORN = makeOwnedEntry({
  id: 598,
  name: 'Ferrothorn',
  types: ['grass', 'steel'],
  stats: { hp: 74, attack: 94, defense: 131, special_attack: 54, special_defense: 116, speed: 20 },
  price: 15,
  moves: [
    { id: 438, name: 'power-whip', display_name: 'Power Whip', type_name: 'grass', damage_class: 'physical', power: 120, priority: 0 },
  ],
});

const ROTOM_WASH = makeOwnedEntry({
  id: 10009,
  name: 'Rotom-Wash',
  types: ['electric', 'water'],
  stats: { hp: 50, attack: 65, defense: 107, special_attack: 105, special_defense: 107, speed: 86 },
  price: 14,
  moves: [
    { id: 56, name: 'hydro-pump', display_name: 'Hydro Pump', type_name: 'water', damage_class: 'special', power: 110, priority: 0 },
    { id: 261, name: 'will-o-wisp', display_name: 'Will-O-Wisp', type_name: 'fire', damage_class: 'status', power: null, priority: 0, short_effect: 'Burns the target.' },
  ],
});

const SCIZOR = makeOwnedEntry({
  id: 212,
  name: 'Scizor',
  types: ['bug', 'steel'],
  stats: { hp: 70, attack: 130, defense: 100, special_attack: 55, special_defense: 80, speed: 65 },
  price: 16,
  moves: [
    { id: 418, name: 'bullet-punch', display_name: 'Bullet Punch', type_name: 'steel', damage_class: 'physical', power: 40, priority: 1 },
  ],
});

const GARDEVOIR = makeOwnedEntry({
  id: 282,
  name: 'Gardevoir',
  types: ['psychic', 'fairy'],
  stats: { hp: 68, attack: 65, defense: 65, special_attack: 125, special_defense: 115, speed: 80 },
  price: 12,
  moves: [
    { id: 585, name: 'moonblast', display_name: 'Moonblast', type_name: 'fairy', damage_class: 'special', power: 95, priority: 0 },
  ],
});

const FULL_TEAM_A = [CHARIZARD, GARCHOMP, FERROTHORN, ROTOM_WASH, SCIZOR, GARDEVOIR];
const TEAM_B = [CHARIZARD, FERROTHORN];

describe('Phase 5 Team Analysis, Comparison, History & Security', () => {
  beforeEach(() => {
    fromMock.mockReset();
    removeChannelMock.mockReset();
    registeredHandlers.length = 0;
  });

  it('handles an empty team safely with 6 open slots and zero averages', () => {
    const res = analyzeTeam([], TYPE_MATRIX);
    expect(res.teamSize).toBe(0);
    expect(res.remainingSlots).toBe(6);
    expect(res.statsSummary.totals.base_stat_total).toBe(0);
    expect(res.statsSummary.averages.speed).toBe(0);
    expect(res.intelligenceReport.categories.every((c) => c.score === 0)).toBe(true);
  });

  it('analyzes a partial team (2 Pokémon) accurately', () => {
    const res = analyzeTeam([CHARIZARD, GARCHOMP], TYPE_MATRIX);
    expect(res.teamSize).toBe(2);
    expect(res.remainingSlots).toBe(4);
    expect(res.totalSpent).toBe(43);
    expect(res.defensiveMatrix.ice.x4).toBe(1); // Garchomp
    expect(res.defensiveMatrix.rock.x4).toBe(1); // Charizard
    expect(res.defensiveMatrix.electric.x0).toBe(1); // Garchomp immune
    expect(res.defensiveMatrix.ground.x0).toBe(1); // Charizard immune
  });

  it('analyzes a full 6-Pokémon team for stats, dual-type weakness buckets, composition, and transparent intelligence ratings', () => {
    const res = analyzeTeam(FULL_TEAM_A, TYPE_MATRIX);

    expect(res.teamSize).toBe(6);
    expect(res.remainingSlots).toBe(0);
    expect(res.totalSpent).toBe(100);

    // Exact stat totals
    expect(res.statsSummary.totals.hp).toBe(78 + 108 + 74 + 50 + 70 + 68);
    expect(res.statsSummary.totals.speed).toBe(100 + 102 + 20 + 86 + 65 + 80);

    // Dual-type weakness detection: Fire hits Ferrothorn (4x) and Scizor (4x) -> 2x 4x weak!
    expect(res.defensiveMatrix.fire.x4).toBe(2);
    expect(res.defensiveMatrix.fire.x0_5).toBe(3); // Charizard, Garchomp, Rotom-Wash resist Fire

    // Composition derived from stats, abilities & moves (not names)
    expect(res.composition.physicalAttackers).toContain('Garchomp');
    expect(res.composition.physicalAttackers).toContain('Scizor');
    expect(res.composition.specialAttackers).toContain('Charizard');
    expect(res.composition.specialAttackers).toContain('Gardevoir');
    expect(res.composition.recoveryUsers).toEqual(['Charizard']);
    expect(res.composition.priorityUsers).toEqual(['Scizor']);
    expect(res.composition.fieldControlUsers).toEqual(['Garchomp']);

    // Intelligence report shows explicit formulas & disclaimer
    expect(res.intelligenceReport.disclaimer).toContain('separate from official Pokémon statistics');
    expect(res.intelligenceReport.categories).toHaveLength(4);
    expect(res.intelligenceReport.categories[0].formula).toBeTruthy();
  });

  it('compares two teams across stats, coverage, weaknesses, and trade-offs without claiming a BST winner', () => {
    const cmp = compareTeams(FULL_TEAM_A, TEAM_B, TYPE_MATRIX);

    expect(cmp.teamA.teamSize).toBe(6);
    expect(cmp.teamB.teamSize).toBe(2);
    expect(cmp.statComparisons.find((s) => s.key === 'base_stat_total').totalLeader).toBe('A');
    expect(cmp.tradeOffs.notes[0]).toContain('do not guarantee');
    expect(cmp.uniqueCoverageA.length).toBeGreaterThan(0);
  });

  it('builds chronological auction history and reconciles wallet balance against ownerships', () => {
    const wallet = {
      player_id: 'u-1',
      initial_balance: 100,
      available_balance: 57,
      spent_balance: 43,
      pokemon_count: 2,
    };

    const recon = reconcilePlayerWallet(wallet, [CHARIZARD, GARCHOMP]);
    expect(recon.isReconciled).toBe(true);
    expect(recon.expectedSpent).toBe(43);
    expect(recon.remainingBalance).toBe(57);

    // Tampered/mismatched wallet fails reconciliation
    const badRecon = reconcilePlayerWallet(
      { ...wallet, available_balance: 99 },
      [CHARIZARD, GARCHOMP]
    );
    expect(badRecon.isReconciled).toBe(false);

    const history = buildPlayerAuctionHistory({
      lots: [
        { id: 'lot-6', lot_number: 1, pokemon_id: 6, status: 'sold', winner_id: 'u-1', final_price: 18 },
        { id: 'lot-99', lot_number: 2, pokemon_id: 99, status: 'unsold', winner_id: null, final_price: null },
        { id: 'lot-445', lot_number: 3, pokemon_id: 445, status: 'sold', winner_id: 'u-1', final_price: 25 },
      ],
      ownerships: [CHARIZARD, GARCHOMP],
      wallet,
      playerId: 'u-1',
    });

    expect(history.entries).toHaveLength(3);
    expect(history.wonEntries).toHaveLength(2);
    expect(history.unsoldEntries).toHaveLength(1);
    expect(history.totalSpent).toBe(43);
    expect(history.remainingPoints).toBe(57);
  });

  it('enforces unauthorized access rejection (RLS null room) and Realtime team settlement updates', async () => {
    fromMock.mockImplementation(() => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: null, error: null }),
        }),
      }),
    }));

    const unauthorizedSnapshot = await fetchRoomTeamsSnapshot('private-room-99');
    expect(unauthorizedSnapshot.room).toBeNull();
    expect(unauthorizedSnapshot.ownerships).toEqual([]);

    // Realtime subscription hears ownership settlement & cleans up
    const onEvent = vi.fn();
    const unsubscribe = subscribeToAuctionRoom({
      roomId: 'room-1',
      onEvent,
    });
    const ownHandler = registeredHandlers.find(
      (h) => h.filter.table === 'player_pokemon_ownership'
    ).handler;
    ownHandler({
      eventType: 'INSERT',
      new: { id: 'own-1', pokemon_id: 6, created_at: '2026-12-02T01:00:00Z' },
    });
    expect(onEvent).toHaveBeenCalledWith('player_pokemon_ownership', expect.any(Object));
    unsubscribe();
    expect(removeChannelMock).toHaveBeenCalledWith(channelMock);
  });
});
