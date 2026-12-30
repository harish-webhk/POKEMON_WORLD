import { describe, expect, it } from 'vitest';
import {
  createInteractiveBattleState,
  selectInteractiveLead,
  simulateBattle,
  submitInteractiveAction,
} from '../src/battle/battleEngine.js';
import {
  calculateMoveDamage,
  computeBattleHp,
  getTypeMultiplier,
} from '../src/battle/battleDamageCalculator.js';
import {
  buildClassicBattleSides,
  buildClassicCompletionPayload,
  extractClassicBattleHighlights,
  resolveClassicBattleViewResult,
  sortAuctionOwnerships,
} from '../src/utils/classicAuctionBattleHelpers.js';
import { buildTypeMatrix } from '../src/utils/typeEffectiveness.js';

function makePokemon({
  id,
  name,
  primaryType = 'normal',
  secondaryType = null,
  stats = {},
  ability = 'pressure',
  moves = [],
}) {
  return {
    id,
    species_id: id,
    name: name.toLowerCase().replace(/\s+/g, '-'),
    display_name: name,
    primary_type: primaryType,
    secondary_type: secondaryType,
    official_artwork_url: `https://example.com/${id}.png`,
    front_default_sprite: `https://example.com/${id}-sprite.png`,
    pokemon_stats: {
      hp: stats.hp ?? 90,
      attack: stats.attack ?? 100,
      defense: stats.defense ?? 85,
      special_attack: stats.special_attack ?? 90,
      special_defense: stats.special_defense ?? 85,
      speed: stats.speed ?? 95,
    },
    pokemon_abilities: [
      {
        is_hidden: false,
        slot: 1,
        abilities: {
          name: ability,
          display_name: ability
            .split('-')
            .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
            .join(' '),
        },
      },
    ],
    pokemon_moves: moves.map((m, idx) => ({
      move_id: idx + 1,
      moves: {
        id: m.id ?? idx + 100,
        name: m.name,
        display_name: m.display_name,
        type_name: m.type_name,
        damage_class: m.damage_class || 'physical',
        power: m.power ?? 80,
        accuracy: m.accuracy ?? 100,
        pp: m.pp ?? 15,
        priority: m.priority ?? 0,
        effect_chance: m.effect_chance ?? null,
        short_effect: m.short_effect || '',
      },
    })),
  };
}

const SAMPLE_MATRIX = buildTypeMatrix([
  { attacking_type: 'fire', defending_type: 'grass', multiplier: 2 },
  { attacking_type: 'fire', defending_type: 'bug', multiplier: 2 },
  { attacking_type: 'fire', defending_type: 'water', multiplier: 0.5 },
  { attacking_type: 'water', defending_type: 'fire', multiplier: 2 },
  { attacking_type: 'electric', defending_type: 'water', multiplier: 2 },
  { attacking_type: 'electric', defending_type: 'ground', multiplier: 0 },
  { attacking_type: 'ground', defending_type: 'electric', multiplier: 2 },
  { attacking_type: 'fighting', defending_type: 'ghost', multiplier: 0 },
  { attacking_type: 'normal', defending_type: 'ghost', multiplier: 0 },
]);

describe('PokéAuction Classic Battle & Deterministic Combat Verification', () => {
  it('computes dual-type multipliers, immunities, STAB, Adaptability, Levitate, and Sturdy accurately', () => {
    // 4x weakness (Fire -> Grass/Bug)
    expect(getTypeMultiplier('fire', ['grass', 'bug'], SAMPLE_MATRIX)).toBe(4);
    // 0x immunity (Electric -> Ground)
    expect(getTypeMultiplier('electric', ['ground'], SAMPLE_MATRIX)).toBe(0);

    const attacker = {
      side: 'A',
      types: ['fire'],
      ability: { name: 'adaptability', displayName: 'Adaptability' },
      baseBattleStats: { atk: 120, spa: 130, def: 80, spd: 80, spe: 110 },
      stages: { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
      status: null,
      currentHp: 150,
      maxHp: 150,
    };
    const sturdyTarget = {
      side: 'B',
      types: ['grass', 'bug'],
      ability: { name: 'sturdy', displayName: 'Sturdy', rule: { category: 'sturdy' } },
      baseBattleStats: { atk: 80, spa: 70, def: 75, spd: 75, spe: 60 },
      stages: { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
      status: null,
      currentHp: 140,
      maxHp: 140,
    };
    const fireBlast = {
      name: 'flamethrower',
      display_name: 'Flamethrower',
      type_name: 'fire',
      damage_class: 'special',
      power: 90,
      isStruggle: false,
      isHighCrit: false,
    };

    const dmg = calculateMoveDamage({
      attacker,
      defender: sturdyTarget,
      move: fireBlast,
      typeMatrix: SAMPLE_MATRIX,
      rng: () => 0.5,
    });
    expect(dmg.effectiveness).toBe(4);
    expect(dmg.stabApplied).toBe(true);
    expect(dmg.sturdySurvived).toBe(true);
    expect(dmg.damage).toBe(139);

    // Levitate grants Ground immunity
    const levitateMon = {
      side: 'B',
      types: ['electric'],
      ability: {
        name: 'levitate',
        displayName: 'Levitate',
        rule: { category: 'type_immune', immuneType: 'ground' },
      },
      baseBattleStats: { atk: 80, spa: 80, def: 80, spd: 80, spe: 80 },
      stages: { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
      currentHp: 140,
      maxHp: 140,
    };
    const eqRes = calculateMoveDamage({
      attacker,
      defender: levitateMon,
      move: {
        name: 'earthquake',
        display_name: 'Earthquake',
        type_name: 'ground',
        damage_class: 'physical',
        power: 100,
        isStruggle: false,
      },
      typeMatrix: SAMPLE_MATRIX,
      rng: () => 0.5,
    });
    expect(eqRes.damage).toBe(0);
    expect(eqRes.immuneByAbility?.abilityName).toBe('Levitate');
  });

  it('keeps interactive move execution completely separate from switching, respects speed/faints, and settles winner', () => {
    const teamA = [
      {
        slot_number: 1,
        pokemon_id: 6,
        pokemon: makePokemon({
          id: 6,
          name: 'Charizard',
          primaryType: 'fire',
          stats: { hp: 78, attack: 84, defense: 78, special_attack: 109, special_defense: 85, speed: 120 },
          moves: [
            { name: 'flamethrower', display_name: 'Flamethrower', type_name: 'fire', damage_class: 'special', power: 95 },
            { name: 'quick-attack', display_name: 'Quick Attack', type_name: 'normal', damage_class: 'physical', power: 40, priority: 1 },
          ],
        }),
      },
      {
        slot_number: 2,
        pokemon_id: 25,
        pokemon: makePokemon({
          id: 25,
          name: 'Pikachu',
          primaryType: 'electric',
          stats: { hp: 70, attack: 80, defense: 60, special_attack: 95, special_defense: 70, speed: 110 },
          moves: [
            { name: 'thunderbolt', display_name: 'Thunderbolt', type_name: 'electric', damage_class: 'special', power: 90 },
          ],
        }),
      },
    ];

    const teamB = [
      {
        slot_number: 1,
        pokemon_id: 3,
        pokemon: makePokemon({
          id: 3,
          name: 'Venusaur',
          primaryType: 'grass',
          stats: { hp: 40, attack: 62, defense: 63, special_attack: 80, special_defense: 65, speed: 60 },
          moves: [
            { name: 'tackle', display_name: 'Tackle', type_name: 'normal', damage_class: 'physical', power: 40 },
          ],
        }),
      },
    ];

    const battle = createInteractiveBattleState({
      teamA,
      teamB,
      teamAMeta: { playerId: 'p1', trainerName: 'Host' },
      teamBMeta: { playerId: 'p2', trainerName: 'Guest' },
      typeMatrix: SAMPLE_MATRIX,
      seed: 'interactive-isolation-test',
    });

    selectInteractiveLead(battle, 'A', 1, 'lead-a-1');
    selectInteractiveLead(battle, 'B', 1, 'lead-b-1');
    expect(battle.phase).toBe('battle');
    expect(battle.activeASlot).toBe(1);

    // Explicit switch by A keeps active slot on Charizard until Switch commits, never via Move
    submitInteractiveAction(battle, {
      side: 'A',
      roundNumber: battle.currentRound,
      actionType: 'switch',
      switchSlotNumber: 2,
      clientRequestId: 'sw-a-1',
    });
    submitInteractiveAction(battle, {
      side: 'B',
      roundNumber: battle.currentRound,
      actionType: 'move',
      moveIndex: 0,
      clientRequestId: 'mv-b-1',
    });
    expect(battle.activeASlot).toBe(2);
    expect(battle.currentRound).toBe(2);

    // Move action attacks and does NOT trigger switch; duplicate requestId is idempotent
    submitInteractiveAction(battle, {
      side: 'A',
      roundNumber: battle.currentRound,
      actionType: 'move',
      moveIndex: 0,
      clientRequestId: 'mv-a-2',
    });
    submitInteractiveAction(battle, {
      side: 'A',
      roundNumber: battle.currentRound,
      actionType: 'move',
      moveIndex: 0,
      clientRequestId: 'mv-a-2',
    });
    expect(battle.activeASlot).toBe(2);

    submitInteractiveAction(battle, {
      side: 'B',
      roundNumber: battle.currentRound,
      actionType: 'move',
      moveIndex: 0,
      clientRequestId: 'mv-b-2',
    });
    // Venusaur may faint in 1-2 Thunderbolt hits; complete remaining round if still alive
    if (battle.phase !== 'completed') {
      submitInteractiveAction(battle, {
        side: 'A',
        roundNumber: battle.currentRound,
        actionType: 'move',
        moveIndex: 0,
        clientRequestId: 'mv-a-3',
      });
      submitInteractiveAction(battle, {
        side: 'B',
        roundNumber: battle.currentRound,
        actionType: 'move',
        moveIndex: 0,
        clientRequestId: 'mv-b-3',
      });
    }

    expect(battle.phase).toBe('completed');
    expect(battle.winnerSide).toBe('A');
    expect(battle.teamB[0].fainted).toBe(true);
    expect(() =>
      submitInteractiveAction(battle, {
        side: 'A',
        roundNumber: battle.currentRound,
        actionType: 'move',
        moveIndex: 0,
        clientRequestId: 'post-complete',
      })
    ).toThrow(/already ended/i);
  });

  it('sorts auction ownerships deterministically, runs Classic Battle cleanly, and extracts MVP & Top Attack', () => {
    const charizard = makePokemon({
      id: 6,
      name: 'Charizard',
      primaryType: 'fire',
      stats: { hp: 85, attack: 95, defense: 80, special_attack: 120, special_defense: 90, speed: 115 },
      ability: 'blaze',
      moves: [
        { name: 'flamethrower', display_name: 'Flamethrower', type_name: 'fire', damage_class: 'special', power: 95 },
      ],
    });
    const pikachu = makePokemon({
      id: 25,
      name: 'Pikachu',
      primaryType: 'electric',
      stats: { hp: 70, attack: 85, defense: 60, special_attack: 100, special_defense: 75, speed: 120 },
      moves: [
        { name: 'thunderbolt', display_name: 'Thunderbolt', type_name: 'electric', damage_class: 'special', power: 90 },
      ],
    });
    const venusaur = makePokemon({
      id: 3,
      name: 'Venusaur',
      primaryType: 'grass',
      stats: { hp: 80, attack: 75, defense: 80, special_attack: 95, special_defense: 85, speed: 70 },
      moves: [
        { name: 'vine-whip', display_name: 'Vine Whip', type_name: 'grass', damage_class: 'physical', power: 45 },
      ],
    });
    const blastoise = makePokemon({
      id: 9,
      name: 'Blastoise',
      primaryType: 'water',
      stats: { hp: 80, attack: 80, defense: 95, special_attack: 85, special_defense: 95, speed: 78 },
      moves: [
        { name: 'water-gun', display_name: 'Water Gun', type_name: 'water', damage_class: 'special', power: 40 },
      ],
    });

    // Deliberately unsorted ownerships array as if arriving from Realtime / poll
    const rawOwnerships = [
      { id: 'o-4', lot_number: 4, owner_id: 'guest-id', is_cpu: false, pokemon_id: 9, pokemon: blastoise },
      { id: 'o-2', lot_number: 2, owner_id: 'host-id', is_cpu: false, pokemon_id: 25, pokemon: pikachu },
      { id: 'o-3', lot_number: 3, owner_id: 'guest-id', is_cpu: false, pokemon_id: 3, pokemon: venusaur },
      { id: 'o-1', lot_number: 1, owner_id: 'host-id', is_cpu: false, pokemon_id: 6, pokemon: charizard },
    ];

    const sorted = sortAuctionOwnerships(rawOwnerships);
    expect(sorted.map((o) => o.lot_number)).toEqual([1, 2, 3, 4]);

    const { sideAEntries, sideBEntries } = buildClassicBattleSides({
      ownerships: rawOwnerships,
      detailsMap: new Map([
        [6, charizard],
        [25, pikachu],
        [3, venusaur],
        [9, blastoise],
      ]),
      hostId: 'host-id',
      isCpuMatch: false,
    });
    expect(sideAEntries.map((e) => e.pokemon_id)).toEqual([6, 25]);
    expect(sideBEntries.map((e) => e.pokemon_id)).toEqual([3, 9]);

    const sim = simulateBattle({
      teamA: sideAEntries,
      teamB: sideBEntries,
      teamAMeta: { playerId: 'host-id', trainerName: 'Harish' },
      teamBMeta: { playerId: 'guest-id', trainerName: 'Akmal' },
      typeMatrix: SAMPLE_MATRIX,
      seed: 'classic-audit-seed',
    });

    expect(sim.error).toBeUndefined();
    expect(sim.finalReport.winnerSide).toBe('A');
    expect(sim.finalReport.teamA.survivingCount).toBeGreaterThan(0);
    expect(sim.finalReport.teamB.survivingCount).toBe(0);
    expect(computeBattleHp(85)).toBe(145);

    // Highlight & completion payload extraction previously returned null for MVP & Top Attack
    const highlights = extractClassicBattleHighlights(sim.finalReport, sim.events);
    expect(highlights.mvpPokemon).toBeTruthy();
    expect(highlights.mvpPokemon.pokemonName).toBe('Charizard');
    expect(highlights.mostDamagingMove).toBeTruthy();
    expect(highlights.mostDamagingMove.moveName).toBeTruthy();
    expect(highlights.mostDamagingMove.damage).toBeGreaterThan(0);

    const completionPayload = buildClassicCompletionPayload(sim.finalReport, sim.events);
    expect(completionPayload.winnerSide).toBe('A');
    expect(completionPayload.mvpPokemon.pokemonName).toBe('Charizard');
    expect(completionPayload.mostDamagingMove.damage).toBeGreaterThan(0);

    // Verify Host & Guest views both resolve cleanly (win for Host, loss for Guest)
    const hostView = resolveClassicBattleViewResult({
      session: { phase: 'results', classic_battle_report: completionPayload },
      finalReport: sim.finalReport,
      events: sim.events,
      isHost: true,
    });
    expect(hostView.didWin).toBe(true);
    expect(hostView.rating.stars).toBeGreaterThanOrEqual(1);
    expect(hostView.rating.stars).toBeLessThanOrEqual(3);
    expect(hostView.mvp.pokemonName).toBe('Charizard');

    const guestView = resolveClassicBattleViewResult({
      session: { phase: 'results', classic_battle_report: completionPayload },
      finalReport: sim.finalReport,
      events: sim.events,
      isHost: false,
    });
    expect(guestView.didWin).toBe(false);
    expect(guestView.oppScore).toBeGreaterThan(0);
    expect(guestView.myScore).toBe(0);
  });
});
