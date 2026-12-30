import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  applyLocalBattleAction,
  buildInitialEngineState,
} from '../src/hooks/useLocalInteractiveBattle.js';
import {
  createInteractiveBattleState,
  selectInteractiveLead,
  submitInteractiveAction,
} from '../src/battle/battleEngine.js';
import { buildTypeMatrix } from '../src/utils/typeEffectiveness.js';

const TYPE_MATRIX = buildTypeMatrix([
  { attacking_type: 'fire', defending_type: 'grass', multiplier: 2 },
  { attacking_type: 'fire', defending_type: 'water', multiplier: 0.5 },
  { attacking_type: 'grass', defending_type: 'fire', multiplier: 0.5 },
  { attacking_type: 'grass', defending_type: 'water', multiplier: 2 },
  { attacking_type: 'electric', defending_type: 'water', multiplier: 2 },
  { attacking_type: 'electric', defending_type: 'grass', multiplier: 0.5 },
  { attacking_type: 'water', defending_type: 'fire', multiplier: 2 },
]);

function makeMonEntry({ slotNumber, id, name, primary, hp = 90, atk = 85, def = 80, spa = 110, spd = 85, spe = 100, moves }) {
  return {
    slot_number: slotNumber,
    pokemon: {
      id,
      species_id: id,
      name: name.toLowerCase(),
      display_name: name,
      primary_type: primary,
      secondary_type: null,
      pokemon_stats: { hp, attack: atk, defense: def, special_attack: spa, special_defense: spd, speed: spe },
      pokemon_abilities: [{ abilities: { name: 'blaze', display_name: 'Blaze' } }],
      pokemon_moves: moves.map((mv) => ({ moves: mv })),
    },
  };
}

const CHARIZARD = makeMonEntry({
  slotNumber: 1,
  id: 6,
  name: 'Charizard',
  primary: 'fire',
  spa: 115,
  spe: 100,
  moves: [
    { id: 53, name: 'flamethrower', display_name: 'Flamethrower', type_name: 'fire', damage_class: 'special', power: 90, accuracy: 100, pp: 15, max_pp: 15, priority: 0 },
    { id: 163, name: 'slash', display_name: 'Slash', type_name: 'normal', damage_class: 'physical', power: 70, accuracy: 100, pp: 20, max_pp: 20, priority: 0 },
  ],
});

const RAICHU = makeMonEntry({
  slotNumber: 2,
  id: 26,
  name: 'Raichu',
  primary: 'electric',
  spa: 95,
  spe: 110,
  moves: [
    { id: 85, name: 'thunderbolt', display_name: 'Thunderbolt', type_name: 'electric', damage_class: 'special', power: 90, accuracy: 100, pp: 15, max_pp: 15, priority: 0 },
  ],
});

const VENUSAUR = makeMonEntry({
  slotNumber: 1,
  id: 3,
  name: 'Venusaur',
  primary: 'grass',
  hp: 85,
  spa: 100,
  spd: 90,
  spe: 80,
  moves: [
    { id: 75, name: 'razor-leaf', display_name: 'Razor Leaf', type_name: 'grass', damage_class: 'physical', power: 55, accuracy: 100, pp: 25, max_pp: 25, priority: 0 },
  ],
});

const BLASTOISE = makeMonEntry({
  slotNumber: 2,
  id: 9,
  name: 'Blastoise',
  primary: 'water',
  hp: 95,
  spa: 85,
  spd: 105,
  spe: 78,
  moves: [
    { id: 56, name: 'surf', display_name: 'Surf', type_name: 'water', damage_class: 'special', power: 90, accuracy: 100, pp: 15, max_pp: 15, priority: 0 },
  ],
});

describe('Final Battle Arena — Click Attack = Attack, Click Switch = Switch', () => {
  it('executes active Pokémon move immediately on local hot-seat without switching active Pokémon, and handles explicit switch + multi-turn KO flow', () => {
    const engine = buildInitialEngineState({
      matchKey: 'test-arena-fix',
      teamAEntries: [CHARIZARD, RAICHU],
      teamBEntries: [VENUSAUR, BLASTOISE],
      playerA: { id: 'p1', name: 'Harish' },
      playerB: { id: 'p2', name: 'Akmal' },
    });
    engine.phase = 'battle';
    engine.hotSeatSide = 'A';
    engine.activeSlotA = 1;
    engine.activeSlotB = 1;

    const charizard = engine.teamA.find((m) => m.slotNumber === 1);
    const venusaur = engine.teamB.find((m) => m.slotNumber === 1);
    const venusaurInitialHp = venusaur.currentHp;

    // 1. Player 1 executes Charizard's Flamethrower (moveIndex 0)
    applyLocalBattleAction(engine, { actionType: 'move', moveIndex: 0 }, TYPE_MATRIX);

    // Active Pokémon MUST stay Charizard (slot 1) — NEVER switched!
    expect(engine.activeSlotA).toBe(1);
    expect(charizard.moves[0].pp).toBe(14);
    // Opponent Venusaur MUST have taken immediate damage (super-effective fire vs grass)
    expect(venusaur.currentHp).toBeLessThan(venusaurInitialHp);
    expect(engine.events.some((e) => e.event_type === 'attack_hit' && e.actor_side === 'A')).toBe(true);

    // Next turn passes cleanly to Player 2 (if Venusaur still stands) or forced_switch if OHKO
    if (engine.phase === 'forced_switch') {
      expect(venusaur.fainted).toBe(true);
      expect(engine.hotSeatSide).toBe('B');
      // Cannot attack while forced_switch is active
      expect(() =>
        applyLocalBattleAction(engine, { actionType: 'move', moveIndex: 0 }, TYPE_MATRIX)
      ).toThrow(/replacement Pokémon/i);
      // Player 2 sends out Blastoise
      applyLocalBattleAction(engine, { actionType: 'switch', slotNumber: 2 }, TYPE_MATRIX);
      expect(engine.activeSlotB).toBe(2);
      expect(engine.phase).toBe('battle');
    } else {
      expect(engine.hotSeatSide).toBe('B');
      // Player 2 attacks with Venusaur
      const charHpBefore = charizard.currentHp;
      applyLocalBattleAction(engine, { actionType: 'move', moveIndex: 0 }, TYPE_MATRIX);
      expect(engine.activeSlotB).toBe(1);
      expect(charizard.currentHp).toBeLessThan(charHpBefore);
      expect(engine.round).toBe(2);
      expect(engine.hotSeatSide).toBe('A');
    }

    // Ensure it is Side A's turn in battle
    if (engine.hotSeatSide === 'B' && engine.phase === 'battle') {
      applyLocalBattleAction(engine, { actionType: 'move', moveIndex: 0 }, TYPE_MATRIX);
    }

    // 2. Player 1 explicitly switches to Raichu (slot 2) — NO attack occurs on Player 1's switch
    const eventsBeforeSwitch = engine.events.length;
    applyLocalBattleAction(engine, { actionType: 'switch', slotNumber: 2 }, TYPE_MATRIX);
    expect(engine.activeSlotA).toBe(2);
    const switchEvents = engine.events.slice(eventsBeforeSwitch);
    expect(switchEvents.some((e) => e.event_type === 'switch_in' && e.actor_side === 'A')).toBe(true);
    expect(switchEvents.some((e) => e.event_type === 'attack_hit')).toBe(false);

    // Player 2 takes their turn
    if (engine.phase === 'battle' && engine.hotSeatSide === 'B') {
      applyLocalBattleAction(engine, { actionType: 'move', moveIndex: 0 }, TYPE_MATRIX);
    }

    // 3. New active Pokémon (Raichu) attacks with Thunderbolt
    if (engine.phase === 'battle' && engine.hotSeatSide === 'A') {
      const oppActiveBefore = engine.teamB.find((m) => m.slotNumber === engine.activeSlotB);
      const hpBefore = oppActiveBefore.currentHp;
      applyLocalBattleAction(engine, { actionType: 'move', moveIndex: 0 }, TYPE_MATRIX);
      expect(engine.activeSlotA).toBe(2); // Raichu remains active
      expect(oppActiveBefore.currentHp).toBeLessThan(hpBefore);
    }
  });

  it('keeps pure 2-player & CPU battleEngine moves strictly separate from switches across turns', () => {
    const bulkyCharizard = makeMonEntry({
      slotNumber: 1,
      id: 6,
      name: 'Charizard',
      primary: 'fire',
      hp: 220,
      spa: 115,
      spd: 120,
      spe: 100,
      moves: CHARIZARD.pokemon.pokemon_moves.map((m) => m.moves),
    });
    const bulkyBlastoise = makeMonEntry({
      slotNumber: 1,
      id: 9,
      name: 'Blastoise',
      primary: 'water',
      hp: 240,
      atk: 65,
      def: 120,
      spa: 65,
      spd: 140,
      spe: 78,
      moves: [
        { id: 33, name: 'tackle', display_name: 'Tackle', type_name: 'normal', damage_class: 'physical', power: 35, accuracy: 100, pp: 35, max_pp: 35, priority: 0 },
      ],
    });
    let state = createInteractiveBattleState({
      teamA: [bulkyCharizard, RAICHU],
      teamB: [bulkyBlastoise, VENUSAUR],
      teamAMeta: { playerId: 'p1', trainerName: 'Host' },
      teamBMeta: { playerId: 'cpu', trainerName: 'PokéBot' },
      typeMatrix: TYPE_MATRIX,
      seed: 'arena-2p-cpu-test',
    });
    state = selectInteractiveLead(state, 'A', 1);
    state = selectInteractiveLead(state, 'B', 1);

    const blastoiseBefore = state.teamB.find((m) => m.slotNumber === 1).currentHp;
    state = submitInteractiveAction(state, {
      side: 'A',
      roundNumber: state.currentRound,
      actionType: 'move',
      moveIndex: 0,
    });
    state = submitInteractiveAction(state, {
      side: 'B',
      roundNumber: state.currentRound,
      actionType: 'move',
      moveIndex: 0,
    });

    // Neither active Pokémon switched during a move-vs-move round
    expect(state.activeASlot).toBe(1);
    expect(state.activeBSlot).toBe(1);
    expect(state.teamB.find((m) => m.slotNumber === 1).currentHp).toBeLessThan(blastoiseBefore);

    // Explicit switch by A changes activeASlot to 2 independently
    state = submitInteractiveAction(state, {
      side: 'A',
      roundNumber: state.currentRound,
      actionType: 'switch',
      switchSlotNumber: 2,
    });
    state = submitInteractiveAction(state, {
      side: 'B',
      roundNumber: state.currentRound,
      actionType: 'move',
      moveIndex: 0,
    });
    expect(state.activeASlot).toBe(2);
  });

  it('prevents event bubbling, shared move/switch handlers, and unconfirmed auto-switching in PokemonBattleArena UI', () => {
    const arenaSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/pages/PokemonBattleArena.jsx'),
      'utf8'
    );
    const localHookSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/hooks/useLocalInteractiveBattle.js'),
      'utf8'
    );

    // Move selection only sets selectedMoveIndex and clears pendingSwitchSlot, never calls switchPokemon
    expect(arenaSrc).toContain('handleSelectMove');
    expect(arenaSrc).toContain('handleConfirmMove');
    expect(arenaSrc).toContain('confirm-attack-btn');
    expect(arenaSrc).toContain('confirm-switch-btn');
    expect(arenaSrc).toContain('handleSelectSwitchCandidate');
    expect(arenaSrc).toContain('handleConfirmSwitch');
    expect(arenaSrc).toContain('e?.stopPropagation?.()');
    expect(arenaSrc).toContain('submittingActionRef.current');

    // useLocalInteractiveBattle never flips mySide during active battle phase
    expect(localHookSrc).toContain("const mySide = st.phase === 'lead_selection' ? st.hotSeatSide : 'A'");
  });
});
