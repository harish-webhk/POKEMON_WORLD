import { describe, expect, it, vi } from 'vitest';
import {
  calculateBattleDamage,
  computeBattleHp,
  getTypeMultiplier,
} from '../src/battle/battleDamageCalculator.js';
import {
  isAbilityImplemented,
  resolvePokemonAbility,
} from '../src/battle/battleAbilityResolver.js';
import { resolveBattleStats } from '../src/battle/battleStatsResolver.js';
import {
  createInteractiveBattleState,
  selectInteractiveLead,
  submitInteractiveAction,
} from '../src/battle/battleEngine.js';
import { resolveTurnOrder } from '../src/battle/battleTurnResolver.js';
import { buildInitialEngineState } from '../src/hooks/useLocalInteractiveBattle.js';
import {
  buildRoundPointLedger,
  calculateCombatPoints,
} from '../src/utils/combatPointScore.js';

function makeHoopaUnboundEntry(slotNumber = 1) {
  return {
    slot_number: slotNumber,
    pokemon: {
      id: 10086,
      species_id: 720,
      name: 'hoopa-unbound',
      display_name: 'Hoopa Unbound',
      primary_type: 'psychic',
      secondary_type: 'dark',
      pokemon_stats: {
        hp: 80,
        attack: 160,
        defense: 60,
        special_attack: 170,
        special_defense: 130,
        speed: 80,
      },
      pokemon_abilities: [
        { abilities: { name: 'magician', display_name: 'Magician' }, is_hidden: false, slot: 1 },
      ],
      pokemon_moves: [
        {
          moves: {
            id: 621,
            name: 'hyperspace-fury',
            display_name: 'Hyperspace Fury',
            type_name: 'dark',
            damage_class: 'physical',
            power: 100,
            accuracy: 100,
            pp: 5,
            priority: 0,
          },
        },
        {
          moves: {
            id: 94,
            name: 'psychic',
            display_name: 'Psychic',
            type_name: 'psychic',
            damage_class: 'special',
            power: 90,
            accuracy: 100,
            pp: 10,
            priority: 0,
          },
        },
      ],
    },
  };
}

function makeRedStripedBasculinEntry(slotNumber = 1, abilitySlug = 'adaptability') {
  return {
    slot_number: slotNumber,
    pokemon: {
      id: 550,
      species_id: 550,
      name: 'basculin-red-striped',
      display_name: 'Red-Striped Basculin',
      primary_type: 'water',
      secondary_type: null,
      pokemon_stats: {
        hp: 70,
        attack: 92,
        defense: 65,
        special_attack: 80,
        special_defense: 55,
        speed: 98,
      },
      pokemon_abilities: [
        {
          abilities: {
            name: abilitySlug,
            display_name: abilitySlug === 'adaptability' ? 'Adaptability' : 'Reckless',
          },
          is_hidden: false,
          slot: 1,
        },
      ],
      pokemon_moves: [
        {
          moves: {
            id: 834,
            name: 'wave-crash',
            display_name: 'Wave Crash',
            type_name: 'water',
            damage_class: 'physical',
            power: 120,
            accuracy: 100,
            pp: 10,
            priority: 0,
            short_effect: 'User receives 1/3 the damage inflicted in recoil.',
          },
        },
        {
          moves: {
            id: 453,
            name: 'aqua-jet',
            display_name: 'Aqua Jet',
            type_name: 'water',
            damage_class: 'physical',
            power: 40,
            accuracy: 100,
            pp: 20,
            priority: 1,
          },
        },
      ],
    },
  };
}

describe('Deterministic Battle Logic & Damage Engine', () => {
  it('resolves unified canonical stats, typing, BST, and active ability hooks for Hoopa Unbound and Red-Striped Basculin', () => {
    // Even if raw payload is missing nested stats/types, canonical form fallback hydrates accurately
    const hoopa = resolveBattleStats({ name: 'hoopa-unbound', display_name: 'Hoopa Unbound' });
    expect(hoopa.types).toEqual(['psychic', 'dark']);
    expect(hoopa.bst).toBe(680);
    expect(hoopa.maxHp).toBe(computeBattleHp(80)); // 140 HP at Lv. 50
    expect(hoopa.ability.name).toBe('magician');
    expect(hoopa.ability.implemented).toBe(true);
    expect(isAbilityImplemented(hoopa.ability)).toBe(true);

    const basculin = resolveBattleStats({ name: 'basculin-red-striped', display_name: 'Red-Striped Basculin' });
    expect(basculin.types).toEqual(['water']);
    expect(basculin.bst).toBe(460);
    expect(basculin.maxHp).toBe(computeBattleHp(70)); // 130 HP at Lv. 50
  });

  it('prevents unflagged Round-1 neutral OHKO of Hoopa Unbound by Red-Striped Basculin and ensures Hoopa counterattacks', () => {
    const hoopa = resolveBattleStats(makeHoopaUnboundEntry().pokemon);
    const basculin = resolveBattleStats(makeRedStripedBasculinEntry(1, 'adaptability').pokemon);

    const waveCrash = {
      name: 'wave-crash',
      display_name: 'Wave Crash',
      type_name: 'water',
      damage_class: 'physical',
      power: 120,
    };

    const warnSpy = vi.fn();
    const hit = calculateBattleDamage(
      { ...makeRedStripedBasculinEntry(1, 'adaptability').pokemon, side: 'B' },
      { ...makeHoopaUnboundEntry(1).pokemon, side: 'A' },
      waveCrash,
      { deterministic: true, onOhkoAuditWarning: warnSpy }
    );

    // Neutral Water move (1x) at Lv. 50 without crit/boost/OHKO flag MUST NOT deal 140+ OHKO
    expect(hit.typeMult).toBe(1);
    expect(hit.stab).toBe(2);
    expect(hit.isCrit).toBe(false);
    expect(hit.ohkoFlagged).toBe(true);
    expect(hit.finalDamage).toBeLessThan(hoopa.maxHp);
    expect(hit.finalDamage).toBeLessThanOrEqual(Math.floor(hoopa.maxHp * 0.85));
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(hit.breakdown).toMatchObject({
      stab: 2,
      typeMult: 1,
      roll: 1,
      finalDamage: hit.finalDamage,
      ohkoFlagged: true,
    });

    // Now simulate full Round 1 simultaneous clash: Basculin (98 SPE) strikes first,
    // Hoopa Unbound (80 SPE) survives and counterattacks, visibly damaging Basculin!
    const battle = createInteractiveBattleState({
      teamA: [makeHoopaUnboundEntry(1)],
      teamB: [makeRedStripedBasculinEntry(1, 'adaptability')],
      seed: 'hoopa-vs-basculin-regression',
    });
    selectInteractiveLead(battle, 'A', 1);
    selectInteractiveLead(battle, 'B', 1);
    submitInteractiveAction(battle, { side: 'A', roundNumber: 1, actionType: 'move', moveIndex: 0 });
    submitInteractiveAction(battle, { side: 'B', roundNumber: 1, actionType: 'move', moveIndex: 0 });

    const hoopaMon = battle.teamA[0];
    const basculinMon = battle.teamB[0];

    expect(hoopaMon.fainted).toBe(false);
    expect(hoopaMon.currentHp).toBeGreaterThan(0);
    // Basculin MUST NOT retain 130/130 HP — it took recoil AND Hoopa's counterattack!
    expect(basculinMon.currentHp).toBeLessThan(basculin.maxHp);
    const hitEvents = battle.events.filter((e) => e.type === 'attack_hit');
    expect(hitEvents.length).toBeGreaterThanOrEqual(2);
    expect(hitEvents[0].damageBreakdown).toBeTruthy();
    expect(hitEvents[1].actorSide).toBe('A');
    expect(hitEvents[1].damage).toBeGreaterThan(0);
  });

  it('enforces dual-type effectiveness (0x, 0.25x, 0.5x, 1x, 2x, 4x), STAB (1.5x vs 2.0x Adaptability), burn, screens, and authorized 4x OHKO', () => {
    expect(getTypeMultiplier('psychic', ['psychic', 'dark'])).toBe(0);
    expect(getTypeMultiplier('bug', ['psychic', 'dark'])).toBe(4);
    expect(getTypeMultiplier('fire', ['water', 'rock'])).toBe(0.25);
    expect(getTypeMultiplier('water', ['psychic', 'dark'])).toBe(1);

    const immuneRes = calculateBattleDamage(
      makeHoopaUnboundEntry().pokemon,
      makeHoopaUnboundEntry().pokemon,
      { name: 'psychic', type_name: 'psychic', damage_class: 'special', power: 90 },
      { deterministic: true }
    );
    expect(immuneRes.finalDamage).toBe(0);
    expect(immuneRes.typeMult).toBe(0);

    // 4x Bug move into Hoopa Unbound (Psychic/Dark) IS an authorized OHKO (not blocked)
    const bugAttacker = {
      display_name: 'Scizor',
      primary_type: 'bug',
      secondary_type: 'steel',
      pokemon_stats: { hp: 70, attack: 130, defense: 100, special_attack: 55, special_defense: 80, speed: 65 },
      pokemon_abilities: [{ abilities: { name: 'swarm', display_name: 'Swarm' } }],
    };
    const fourXHit = calculateBattleDamage(
      bugAttacker,
      makeHoopaUnboundEntry().pokemon,
      { name: 'x-scissor', type_name: 'bug', damage_class: 'physical', power: 80 },
      { deterministic: true }
    );
    expect(fourXHit.typeMult).toBe(4);
    expect(fourXHit.ohkoFlagged).toBe(false);
    expect(fourXHit.finalDamage).toBe(140); // Authorized 4x OHKO

    // Standard STAB (1.5x) vs Adaptability STAB (2.0x)
    const stdStab = calculateBattleDamage(
      makeRedStripedBasculinEntry(1, 'reckless').pokemon,
      makeHoopaUnboundEntry().pokemon,
      { name: 'liquidation', type_name: 'water', damage_class: 'physical', power: 85 },
      { deterministic: true }
    );
    const adaptStab = calculateBattleDamage(
      makeRedStripedBasculinEntry(1, 'adaptability').pokemon,
      makeHoopaUnboundEntry().pokemon,
      { name: 'liquidation', type_name: 'water', damage_class: 'physical', power: 85 },
      { deterministic: true }
    );
    expect(stdStab.stab).toBe(1.5);
    expect(adaptStab.stab).toBe(2);
    expect(adaptStab.finalDamage).toBeGreaterThan(stdStab.finalDamage);

    // Burn halves physical damage, Reflect halves physical non-crit damage
    const burned = calculateBattleDamage(
      { ...makeRedStripedBasculinEntry(1, 'reckless').pokemon, status: 'burn' },
      makeHoopaUnboundEntry().pokemon,
      { name: 'liquidation', type_name: 'water', damage_class: 'physical', power: 85 },
      { deterministic: true }
    );
    expect(burned.statusMult).toBe(0.5);
    expect(burned.finalDamage).toBeLessThan(stdStab.finalDamage);

    const reflected = calculateBattleDamage(
      makeRedStripedBasculinEntry(1, 'reckless').pokemon,
      makeHoopaUnboundEntry().pokemon,
      { name: 'liquidation', type_name: 'water', damage_class: 'physical', power: 85 },
      { deterministic: true, screens: { reflect: true } }
    );
    expect(reflected.screenMult).toBe(0.5);
    expect(reflected.finalDamage).toBeLessThan(stdStab.finalDamage);
  });

  it('guarantees unimplemented abilities are strict no-ops and PokéBot (Normal) receives zero hidden stat inflation', () => {
    const unimplementedAbility = resolvePokemonAbility({
      pokemon_abilities: [
        { abilities: { name: 'honey-gather', display_name: 'Honey Gather' }, is_hidden: false, slot: 1 },
      ],
    });
    expect(unimplementedAbility.implemented).toBe(false);
    expect(unimplementedAbility.noOpGuard).toBe(true);
    expect(isAbilityImplemented(unimplementedAbility)).toBe(false);

    const noAbilityMon = {
      display_name: 'Neutral Mon',
      primary_type: 'normal',
      pokemon_stats: { hp: 80, attack: 100, defense: 80, special_attack: 80, special_defense: 80, speed: 80 },
      pokemon_abilities: [],
    };
    const unimplMon = {
      ...noAbilityMon,
      pokemon_abilities: [
        { abilities: { name: 'honey-gather', display_name: 'Honey Gather' }, is_hidden: false, slot: 1 },
      ],
    };
    const move = { name: 'body-slam', type_name: 'normal', damage_class: 'physical', power: 85 };
    const r1 = calculateBattleDamage(noAbilityMon, noAbilityMon, move, { deterministic: true });
    const r2 = calculateBattleDamage(unimplMon, unimplMon, move, { deterministic: true });
    expect(r1.finalDamage).toBe(r2.finalDamage);
    expect(r2.abilityMult).toBe(1);

    // PokéBot (Normal) parity check: identical species on Player A and CPU B have exact identical stats & damage
    const cpuEngine = buildInitialEngineState({
      matchKey: 'parity-check',
      teamAEntries: [makeHoopaUnboundEntry(1)],
      teamBEntries: [makeHoopaUnboundEntry(1)],
      playerA: { id: 'p1', name: 'Trainer' },
      playerB: { id: 'cpu', name: 'PokéBot (Normal)', isCpu: true, cpuDifficulty: 'normal' },
      vsCpu: true,
      cpuDifficulty: 'normal',
    });
    expect(cpuEngine.teamA[0].baseBattleStats).toEqual(cpuEngine.teamB[0].baseBattleStats);
    expect(cpuEngine.teamA[0].maxHp).toBe(cpuEngine.teamB[0].maxHp);
  });

  it('resolves priority brackets and speed order accurately and keeps Combat Points synchronized with HP deltas and KOs', () => {
    const hoopa = resolveBattleStats(makeHoopaUnboundEntry().pokemon);
    const basculin = resolveBattleStats(makeRedStripedBasculinEntry().pokemon);
    const monA = { baseBattleStats: hoopa.battleStats, stages: { spe: 0 }, status: null, ability: hoopa.ability };
    const monB = { baseBattleStats: basculin.battleStats, stages: { spe: 0 }, status: null, ability: basculin.ability };

    // Equal priority: faster Basculin (98 SPE) moves before Hoopa (80 SPE)
    const normalOrder = resolveTurnOrder({
      actionA: { actionType: 'move', move: { priority: 0 } },
      actionB: { actionType: 'move', move: { priority: 0 } },
      monA,
      monB,
    });
    expect(normalOrder.order).toEqual(['B', 'A']);

    // Priority +1 move beats higher Speed
    const prioOrder = resolveTurnOrder({
      actionA: { actionType: 'move', move: { priority: 1 } },
      actionB: { actionType: 'move', move: { priority: 0 } },
      monA,
      monB,
    });
    expect(prioOrder.order).toEqual(['A', 'B']);

    // Combat Points & Round Ledger must exclude self-recoil damage and credit KOs strictly to the winner
    const events = [
      { round_number: 1, event_type: 'attack_hit', actor_side: 'B', target_side: 'A', damage: 110, is_crit: false },
      { round_number: 1, event_type: 'recoil', actor_side: 'B', target_side: 'B', damage: 36 },
      { round_number: 1, event_type: 'attack_hit', actor_side: 'A', target_side: 'B', damage: 94, is_crit: false },
      { round_number: 1, event_type: 'faint', actor_side: 'A', target_side: 'B', damage: 0 },
    ];
    const ledger = buildRoundPointLedger(events);
    expect(ledger).toHaveLength(1);
    expect(ledger[0].B_damage).toBe(110); // Recoil (36) MUST NOT be added to B's offensive damage!
    expect(ledger[0].A_damage).toBe(94);
    expect(ledger[0].A_kos).toBe(1);
    expect(ledger[0].B_kos).toBe(0);

    const ptsA = calculateCombatPoints(
      [{ damage_dealt: 94, kos: 0, critical_hits: 0, successful_moves: 1 }],
      events,
      {
        side: 'A',
        opponentSlots: [{ max_hp: 130, current_hp: 0, fainted: true }],
      }
    );
    // Reconciles KO from opponent fainted slot so Remaining/Fainted and Combat Points never disagree
    expect(ptsA.kos).toBe(1);
    expect(ptsA.points).toBe(4.25); // 1 KO (3) + floor(94/50)=1 + 1 successful move (0.25)
  });
});
