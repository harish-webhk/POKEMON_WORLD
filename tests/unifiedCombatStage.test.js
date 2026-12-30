import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import HPBarAnimation from '../src/components/battle/animations/HPBarAnimation.jsx';
import PokemonBattleArena from '../src/pages/PokemonBattleArena.jsx';

function buildBattleStub({
  phase = 'battle',
  isForcedSwitchForMe = false,
  myHp = 139,
  oppHp = 150,
  myMoves = null,
} = {}) {
  const defaultMoves = [
    { id: 1, name: 'hydro-cannon', display_name: 'Hydro Cannon', type_name: 'water', damage_class: 'special', power: 150, accuracy: 90, pp: 5, max_pp: 5 },
    { id: 2, name: 'water-spout', display_name: 'Water Spout', type_name: 'water', damage_class: 'special', power: 150, accuracy: 100, pp: 5, max_pp: 5 },
    { id: 3, name: 'protect', display_name: 'Protect', type_name: 'normal', damage_class: 'status', power: null, accuracy: null, pp: 10, max_pp: 10 },
    { id: 4, name: 'skull-bash', display_name: 'Skull Bash', type_name: 'normal', damage_class: 'physical', power: 130, accuracy: 100, pp: 0, max_pp: 10 },
  ];

  const myActive = {
    slot_number: 1,
    pokemon_id: 9,
    pokemon_name: 'Blastoise',
    primary_type: 'water',
    secondary_type: null,
    current_hp: myHp,
    max_hp: 139,
    fainted: myHp <= 0,
    ability_display_name: 'Torrent',
    ability_supported: true,
    moves: myMoves || defaultMoves,
  };

  const oppActive = {
    slot_number: 1,
    pokemon_id: 6,
    pokemon_name: 'Charizard',
    primary_type: 'fire',
    secondary_type: 'flying',
    current_hp: oppHp,
    max_hp: 150,
    fainted: oppHp <= 0,
    ability_display_name: 'Blaze',
    ability_supported: true,
    moves: [],
  };

  const benchSlot = {
    slot_number: 2,
    pokemon_id: 25,
    pokemon_name: 'Pikachu',
    primary_type: 'electric',
    current_hp: 100,
    max_hp: 100,
    fainted: false,
    ability_display_name: 'Static',
    ability_supported: true,
    moves: [],
  };

  const thirdSlot = {
    slot_number: 3,
    pokemon_id: 94,
    pokemon_name: 'Gengar',
    primary_type: 'ghost',
    secondary_type: 'poison',
    current_hp: 120,
    max_hp: 120,
    fainted: false,
    ability_display_name: 'Cursed Body',
    ability_supported: true,
    moves: [],
  };

  return {
    battleMatch: {
      id: 'unified-hud-1',
      phase,
      current_round: 1,
      round_timer_seconds: 60,
      winner_side: null,
    },
    teamASlots: [myActive, benchSlot, thirdSlot],
    teamBSlots: [oppActive, { ...benchSlot, slot_number: 2 }, { ...thirdSlot, slot_number: 3 }],
    mySlots: [myActive, benchSlot, thirdSlot],
    oppSlots: [oppActive, { ...benchSlot, slot_number: 2 }, { ...thirdSlot, slot_number: 3 }],
    myActiveSlot: myActive,
    oppActiveSlot: oppActive,
    activeSlotA: myActive,
    activeSlotB: oppActive,
    mySide: 'A',
    oppSide: 'B',
    isForcedSwitchForMe,
    realtimeStatus: 'SUBSCRIBED',
    events: [],
    actionLoading: false,
    useMove: async () => {},
    switchPokemon: async () => {},
  };
}

describe('Unified In-Stage 3D Combat Stage HUD', () => {
  it('applies emerald (>50%), amber (20-50%), and rose (<20%) HP fill colors smoothly', () => {
    const highHtml = renderToStaticMarkup(createElement(HPBarAnimation, { currentHp: 80, maxHp: 100 }));
    const midHtml = renderToStaticMarkup(createElement(HPBarAnimation, { currentHp: 40, maxHp: 100 }));
    const lowHtml = renderToStaticMarkup(createElement(HPBarAnimation, { currentHp: 15, maxHp: 100 }));

    expect(highHtml).toContain('bg-emerald-500');
    expect(midHtml).toContain('bg-amber-400');
    expect(lowHtml).toContain('bg-rose-500');
    expect(highHtml).toContain('transition-all duration-300');
  });

  it('merges active fighter cards, dual types, moves (including status -- & 0 PP), and switch toggle cleanly inside 3D COMBAT STAGE', () => {
    const html = renderToStaticMarkup(
      createElement(PokemonBattleArena, {
        battle: buildBattleStub(),
        profileA: { display_name: 'King of monsters' },
        profileB: { display_name: 'PokéBot (Normal)' },
        onNavigate: () => {},
        roomId: 'room-unified-1',
      })
    );

    expect(html).toContain('3D COMBAT STAGE');
    expect(html).toContain('active-fighter-hud-left');
    expect(html).toContain('active-fighter-hud-right');
    expect(html).toContain('YOUR ACTIVE FIGHTER');
    expect(html).toContain('OPPONENT ACTIVE');
    expect(html).toContain('ATTACKS FOR BLASTOISE');
    expect(html).toContain('Hydro Cannon');
    expect(html).toContain('Pow -- · Acc --');
    expect(html).toContain('PP 0/10');
    expect(html).toContain('Switch Pokémon (3/3 Ready)');
    expect(html).toContain('confirm-attack-btn');
    // Dual type on opponent Charizard
    expect(html).toContain('Charizard');
    expect(html).toContain('turn-battle-3d-stage');
  });

  it('handles fewer than 4 moves cleanly and renders in-stage switch modal during forced switch', () => {
    const html = renderToStaticMarkup(
      createElement(PokemonBattleArena, {
        battle: buildBattleStub({
          phase: 'forced_switch',
          isForcedSwitchForMe: true,
          myMoves: [
            { id: 1, name: 'surf', display_name: 'Surf', type_name: 'water', damage_class: 'special', power: 90, accuracy: 100, pp: 15, max_pp: 15 },
            { id: 2, name: 'ice-beam', display_name: 'Ice Beam', type_name: 'ice', damage_class: 'special', power: 90, accuracy: 100, pp: 10, max_pp: 10 },
          ],
        }),
        profileA: { display_name: 'Player 1' },
        profileB: { display_name: 'Player 2' },
        onNavigate: () => {},
        roomId: 'room-forced-1',
      })
    );

    expect(html).toContain('2 Moves Available');
    expect(html).toContain('switch-pokemon-panel');
    expect(html).toContain('switch-candidate-2');
    expect(html).toContain('confirm-switch-btn');
  });
});
