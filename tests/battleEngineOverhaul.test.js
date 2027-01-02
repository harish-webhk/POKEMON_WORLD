import { describe, expect, it } from 'vitest';
import {
  ARENA_HP_BULK_MULTIPLIER,
  calculateAllBattleStats,
  calculateBattleStat,
  calculateMaxHp,
  selectBalancedMoveset,
} from '../src/utils/battleEngine.ts';
import {
  calculateBattleDamage,
  computeBattleHp,
  selectCompetitiveMoveset,
} from '../src/battle/battleDamageCalculator.js';

function makePokemon({ id, name, types, hp, atk, def, spa, spd, spe, moves = [] }) {
  return {
    id,
    display_name: name,
    primary_type: types[0],
    secondary_type: types[1] || null,
    types,
    pokemon_stats: {
      hp,
      attack: atk,
      defense: def,
      special_attack: spa,
      special_defense: spd,
      speed: spe,
    },
    pokemon_moves: moves.map((m, idx) => ({
      moves: { id: idx + 1, ...m },
    })),
  };
}

describe('Unified Level 50 Battle Stat Calculator & Gen 9 Damage Engine', () => {
  it('scales Level 50 HP with IV=31, EV=84, and 1.35x Arena Bulk and enforces safe floors >= 10', () => {
    // Base 100 HP (e.g. Dialga / Mew): ((200 + 31 + 21) * 50 / 100) + 60 = 186 -> * 1.35 = 251 HP
    expect(calculateMaxHp(100, 50)).toBe(Math.floor(186 * ARENA_HP_BULK_MULTIPLIER));
    expect(computeBattleHp(100, 50)).toBe(251);

    // Base 80 HP (e.g. Mega Original Magearna): 166 * 1.35 = 224 HP (up from 140 HP)
    expect(calculateMaxHp(80, 50)).toBe(224);

    // Safe floor >= 10 even for Shedinja (Base 1 HP) or 0/NaN inputs
    expect(calculateMaxHp(1, 50)).toBeGreaterThanOrEqual(10);
    expect(calculateBattleStat(0, 50)).toBeGreaterThanOrEqual(10);
    expect(calculateBattleStat(1, 50)).toBeGreaterThanOrEqual(10);

    const garchompStats = calculateAllBattleStats({
      hp: 108,
      attack: 130,
      defense: 95,
      special_attack: 80,
      special_defense: 85,
      speed: 102,
    });
    expect(garchompStats.maxHp).toBe(261);
    expect(garchompStats.attack).toBe(161);
    expect(garchompStats.defense).toBe(126);
    expect(garchompStats.speed).toBe(133);
  });

  it('produces tactical 2-4 hit KOs across Garchomp vs Dialga, Pikachu vs Charizard, and Blissey vs Mewtwo', () => {
    const garchomp = makePokemon({
      id: 445, name: 'Garchomp', types: ['dragon', 'ground'],
      hp: 108, atk: 130, def: 95, spa: 80, spd: 85, spe: 102,
    });
    const dialga = makePokemon({
      id: 483, name: 'Dialga', types: ['steel', 'dragon'],
      hp: 100, atk: 120, def: 120, spa: 150, spd: 100, spe: 90,
    });
    const pikachu = makePokemon({
      id: 25, name: 'Pikachu', types: ['electric'],
      hp: 35, atk: 55, def: 40, spa: 50, spd: 50, spe: 90,
    });
    const charizard = makePokemon({
      id: 6, name: 'Charizard', types: ['fire', 'flying'],
      hp: 78, atk: 84, def: 78, spa: 109, spd: 85, spe: 100,
    });
    const blissey = makePokemon({
      id: 242, name: 'Blissey', types: ['normal'],
      hp: 255, atk: 10, def: 10, spa: 75, spd: 135, spe: 55,
    });
    const mewtwo = makePokemon({
      id: 150, name: 'Mewtwo', types: ['psychic'],
      hp: 106, atk: 110, def: 90, spa: 154, spd: 90, spe: 130,
    });

    // 1. Garchomp Earthquake (100 BP, Physical, STAB, 2x SE) vs Dialga (251 HP)
    const eqVsDialga = calculateBattleDamage(
      garchomp,
      dialga,
      { name: 'earthquake', display_name: 'Earthquake', type_name: 'ground', damage_class: 'physical', power: 100 },
      { deterministic: true }
    );
    const dialgaMaxHp = computeBattleHp(100);
    const eqPct = eqVsDialga.finalDamage / dialgaMaxHp;
    expect(eqVsDialga.typeMult).toBe(2);
    expect(eqPct).toBeGreaterThanOrEqual(0.5);
    expect(eqPct).toBeLessThanOrEqual(0.85);

    // 2. Dialga Dragon Pulse (85 BP, Special, STAB, 2x SE) vs Garchomp (261 HP)
    const dpVsGarchomp = calculateBattleDamage(
      dialga,
      garchomp,
      { name: 'dragon-pulse', display_name: 'Dragon Pulse', type_name: 'dragon', damage_class: 'special', power: 85 },
      { deterministic: true }
    );
    const garchompMaxHp = computeBattleHp(108);
    const dpPct = dpVsGarchomp.finalDamage / garchompMaxHp;
    expect(dpPct).toBeGreaterThanOrEqual(0.5);
    expect(dpPct).toBeLessThanOrEqual(0.85);

    // 3. Neutral STAB: Charizard Flamethrower (90 BP, Special, STAB, 1x Neutral) vs Dialga (251 HP)
    const flameVsDialga = calculateBattleDamage(
      charizard,
      dialga,
      { name: 'flamethrower', display_name: 'Flamethrower', type_name: 'fire', damage_class: 'special', power: 90 },
      { deterministic: true }
    );
    const flamePct = flameVsDialga.finalDamage / dialgaMaxHp;
    expect(flameVsDialga.typeMult).toBe(1);
    expect(flamePct).toBeGreaterThanOrEqual(0.25);
    expect(flamePct).toBeLessThanOrEqual(0.45);

    // 4. Pikachu Thunderbolt (90 BP, Electric, 2x SE) vs Charizard (221 HP)
    const tboltVsZard = calculateBattleDamage(
      pikachu,
      charizard,
      { name: 'thunderbolt', display_name: 'Thunderbolt', type_name: 'electric', damage_class: 'special', power: 90 },
      { deterministic: true }
    );
    const zardMaxHp = computeBattleHp(78);
    expect(tboltVsZard.typeMult).toBe(2);
    expect(tboltVsZard.finalDamage).toBeLessThan(zardMaxHp);

    // 5. High-SpDef Tank (Blissey 460 HP, 135 SpD) walls Mewtwo Psychic (90 BP Special STAB)
    const psychicVsBlissey = calculateBattleDamage(
      mewtwo,
      blissey,
      { name: 'psychic', display_name: 'Psychic', type_name: 'psychic', damage_class: 'special', power: 90 },
      { deterministic: true }
    );
    const blisseyMaxHp = computeBattleHp(255);
    expect(psychicVsBlissey.finalDamage / blisseyMaxHp).toBeLessThan(0.22);

    // 6. Physical attacker (Garchomp Earthquake) exploits Blissey's low Defense cleanly
    const eqVsBlissey = calculateBattleDamage(
      garchomp,
      blissey,
      { name: 'earthquake', display_name: 'Earthquake', type_name: 'ground', damage_class: 'physical', power: 100 },
      { deterministic: true }
    );
    expect(eqVsBlissey.finalDamage).toBeGreaterThan(psychicVsBlissey.finalDamage * 2.5);
    expect(eqVsBlissey.finalDamage).toBeLessThan(blisseyMaxHp);
  });

  it('prevents 4x 130-150 power nuke kits and builds a balanced 4-slot stat-matched moveset', () => {
    const magearna = makePokemon({
      id: 801,
      name: 'Magearna',
      types: ['steel', 'fairy'],
      hp: 80,
      atk: 95,
      def: 115,
      spa: 130,
      spd: 115,
      spe: 65,
      moves: [
        { name: 'steel-beam', display_name: 'Steel Beam', type_name: 'steel', damage_class: 'special', power: 140, accuracy: 95, pp: 5 },
        { name: 'hyper-beam', display_name: 'Hyper Beam', type_name: 'normal', damage_class: 'special', power: 150, accuracy: 90, pp: 5 },
        { name: 'giga-impact', display_name: 'Giga Impact', type_name: 'normal', damage_class: 'physical', power: 150, accuracy: 90, pp: 5 },
        { name: 'fleur-cannon', display_name: 'Fleur Cannon', type_name: 'fairy', damage_class: 'special', power: 130, accuracy: 90, pp: 5 },
        { name: 'flash-cannon', display_name: 'Flash Cannon', type_name: 'steel', damage_class: 'special', power: 80, accuracy: 100, pp: 10 },
        { name: 'dazzling-gleam', display_name: 'Dazzling Gleam', type_name: 'fairy', damage_class: 'special', power: 80, accuracy: 100, pp: 10 },
        { name: 'aura-sphere', display_name: 'Aura Sphere', type_name: 'fighting', damage_class: 'special', power: 80, accuracy: 100, pp: 20 },
        { name: 'iron-head', display_name: 'Iron Head', type_name: 'steel', damage_class: 'physical', power: 80, accuracy: 100, pp: 15 },
        { name: 'calm-mind', display_name: 'Calm Mind', type_name: 'psychic', damage_class: 'status', power: null, accuracy: null, pp: 20 },
      ],
    });

    const kit = selectCompetitiveMoveset(magearna);
    expect(kit).toHaveLength(4);

    // Must exclude recharge/self-KO nukes like Steel Beam, Hyper Beam, Giga Impact
    const names = kit.map((m) => m.name);
    expect(names).not.toContain('steel-beam');
    expect(names).not.toContain('hyper-beam');
    expect(names).not.toContain('giga-impact');

    // Slot 1 must be a reliable 65-90 BP STAB Special move (Flash Cannon or Dazzling Gleam)
    expect(kit[0].power).toBeGreaterThanOrEqual(65);
    expect(kit[0].power).toBeLessThanOrEqual(90);
    expect(kit[0].damage_class).toBe('special');

    // Coverage move (Aura Sphere) included for tactical type diversity
    expect(names).toContain('aura-sphere');

    // Direct helper test
    expect(selectBalancedMoveset(magearna, kit).length).toBe(4);
  });
});
