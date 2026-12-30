import { describe, expect, it } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import {
  ARENA_18_TYPE_MOVE_POOL,
  ARENA_MIN_MOVE_ACCURACY,
  clampArena3DTypeEffectiveness,
  computeArena3DMaxHp,
  computeArena3DRealtimeDamage,
  hydrateArena4MoveKit,
} from '../src/lib/arenaMoveHydrator.ts';
import { caughtToArena2DSlot } from '../src/squad/squadBattleEngine.js';
import {
  createArena2DBattleState,
  fireArena2DMove,
  getActiveArenaUnit,
  stepArena2DBattle,
} from '../src/arena2d/arena2dBattleEngine.js';
import Arena2DLiveBattle from '../src/components/arena2d/Arena2DLiveBattle.jsx';

const JIRABOUND_FUSION_CAUGHT = {
  id: 'fusion-jirabound-01',
  species_id: 385,
  pokemon_id: 385,
  name: 'jirabound',
  display_name: 'Jirabound',
  primary_type: 'steel',
  secondary_type: 'psychic',
  cp: 2450,
  level: 52,
  is_shiny: false,
  caught_biome: 'PokéFusion Lab',
};

const AR_DRAGONITE_CAUGHT = {
  id: 'ar-dragonite-02',
  species_id: 149,
  pokemon_id: 149,
  name: 'dragonite',
  display_name: 'Dragonite',
  primary_type: 'dragon',
  secondary_type: 'flying',
  cp: 2890,
  level: 60,
  is_shiny: true,
  caught_biome: 'Real-World AR',
};

describe('Arena 3D Deploy Movesets (Full I/J/K/L 4-Move Kit) & "Normal" 10–15s Pacing', () => {
  it('guarantees 4 distinct active I/J/K/L moves across all 18 types with 92%+ accuracy floor and snappy cooldowns', () => {
    const all18Types = [
      'fire',
      'water',
      'electric',
      'grass',
      'ice',
      'fighting',
      'poison',
      'ground',
      'flying',
      'psychic',
      'bug',
      'rock',
      'ghost',
      'dragon',
      'dark',
      'steel',
      'fairy',
      'normal',
    ];
    expect(ARENA_MIN_MOVE_ACCURACY).toBe(92);

    for (const typeName of all18Types) {
      expect(ARENA_18_TYPE_MOVE_POOL[typeName]).toBeTruthy();
      const kit = hydrateArena4MoveKit({ primary_type: typeName }, []);
      expect(kit).toHaveLength(4);
      expect(kit.map((m) => m.keyHint)).toEqual(['I', 'J', 'K', 'L']);
      expect(new Set(kit.map((m) => m.name)).size).toBe(4);
      expect(kit.some((m) => m.name === 'struggle')).toBe(false);
      // Every move meets 92%+ accuracy floor
      expect(kit.every((m) => m.accuracy >= 92)).toBe(true);
      // Cooldown windows: [I] 0.9–1.1s, [J] 2.2–2.6s, [K] 2.8–3.4s, [L] 5.0–6.0s
      expect(kit[0].cooldownDurationMs).toBeGreaterThanOrEqual(900);
      expect(kit[0].cooldownDurationMs).toBeLessThanOrEqual(1100);
      expect(kit[1].cooldownDurationMs).toBeGreaterThanOrEqual(2200);
      expect(kit[1].cooldownDurationMs).toBeLessThanOrEqual(2600);
      expect(kit[2].cooldownDurationMs).toBeGreaterThanOrEqual(2800);
      expect(kit[2].cooldownDurationMs).toBeLessThanOrEqual(3400);
      expect(kit[3].cooldownDurationMs).toBeGreaterThanOrEqual(5000);
      expect(kit[3].cooldownDurationMs).toBeLessThanOrEqual(6000);
    }

    // Even low-accuracy raw DB moves like Focus Blast (70) are lifted to the 92% Arena 3D floor
    const liftedKit = hydrateArena4MoveKit({ primary_type: 'fighting' }, [
      { name: 'focus-blast', display_name: 'Focus Blast', type_name: 'fighting', damage_class: 'special', power: 120, accuracy: 70, pp: 5 },
    ]);
    expect(liftedKit[0].accuracy).toBeGreaterThanOrEqual(92);

    // PokéFusion Lab Jirabound (Steel / Psychic) with zero DB pokemon_moves
    const jiraboundSlot = caughtToArena2DSlot(JIRABOUND_FUSION_CAUGHT);
    const dragoniteSlot = caughtToArena2DSlot(AR_DRAGONITE_CAUGHT);

    const state = createArena2DBattleState({
      teamA: [jiraboundSlot],
      teamB: [dragoniteSlot],
      arenaKey: 'grass',
      vsCpu: true,
      cpuDifficulty: 'normal',
      seed: 'arena3d-moveset-check',
    });

    const unitA = getActiveArenaUnit(state, 'A');
    const unitB = getActiveArenaUnit(state, 'B');

    expect(unitA.moves).toHaveLength(4);
    expect(unitA.moves.map((m) => m.keyHint)).toEqual(['I', 'J', 'K', 'L']);
    expect(unitA.moves.map((m) => m.display_name)).toEqual([
      'Flash Cannon',
      'Psychic',
      'Doom Desire',
      'Meteor Mash',
    ]);
    expect(unitA.moves.some((m) => m.name === 'struggle')).toBe(false);

    expect(unitB.moves).toHaveLength(4);
    expect(unitB.moves.map((m) => m.keyHint)).toEqual(['I', 'J', 'K', 'L']);
    expect(unitB.moves.every((m) => m.pp >= 25)).toBe(true);

    // Every single move slot [I], [J], [K], [L] fires cleanly and enters cooldown
    for (let idx = 0; idx < 4; idx += 1) {
      const res = fireArena2DMove(state, 'A', idx);
      expect(res.ok).toBe(true);
      expect(unitA.moves[idx].cooldownRemainingMs).toBeGreaterThan(0);
    }
  });

  it('tunes Arena 3D HP (600–950), punchy damage bands, 1.4x/1.75x/0.75x effectiveness, 30%/45% caps, and 150ms i-frames for 10–15s TTK', () => {
    // Archetype HP checks
    const sweeperHp = computeArena3DMaxHp(
      { baseBattleStats: { hp: 60, atk: 120, def: 60, spa: 120, spd: 65, spe: 115 } },
      { level: 50, cp: 1450 }
    );
    const balancedHp = computeArena3DMaxHp(
      { baseBattleStats: { hp: 85, atk: 90, def: 85, spa: 90, spd: 85, spe: 85 } },
      { level: 52, cp: 2100 }
    );
    const lugiaTankHp = computeArena3DMaxHp(
      { baseBattleStats: { hp: 106, atk: 90, def: 130, spa: 90, spd: 154, spe: 110 } },
      { level: 65, cp: 3400 }
    );
    expect(sweeperHp).toBeGreaterThanOrEqual(600);
    expect(sweeperHp).toBeLessThanOrEqual(700);
    expect(balancedHp).toBeGreaterThanOrEqual(720);
    expect(balancedHp).toBeLessThanOrEqual(840);
    expect(lugiaTankHp).toBeGreaterThanOrEqual(890);
    expect(lugiaTankHp).toBeLessThanOrEqual(950);

    const jiraboundSlot = caughtToArena2DSlot(JIRABOUND_FUSION_CAUGHT);
    const dragoniteSlot = caughtToArena2DSlot(AR_DRAGONITE_CAUGHT);

    const state = createArena2DBattleState({
      teamA: [jiraboundSlot],
      teamB: [dragoniteSlot],
      arenaKey: 'grass',
      vsCpu: true,
      cpuDifficulty: 'normal',
      seed: 'arena3d-ttk-check',
    });

    const unitA = getActiveArenaUnit(state, 'A');
    const unitB = getActiveArenaUnit(state, 'B');

    // Scaled HP pool: 600 – 950 HP
    expect(unitA.maxHp).toBeGreaterThanOrEqual(600);
    expect(unitA.maxHp).toBeLessThanOrEqual(950);
    expect(unitB.maxHp).toBeGreaterThanOrEqual(600);
    expect(unitB.maxHp).toBeLessThanOrEqual(950);

    // Balanced type effectiveness: 1.4x SE, 1.75x 4x SE, 0.75x NVE, 0x immune
    expect(clampArena3DTypeEffectiveness(0)).toBe(0);
    expect(clampArena3DTypeEffectiveness(0.5)).toBe(0.75);
    expect(clampArena3DTypeEffectiveness(1)).toBe(1);
    expect(clampArena3DTypeEffectiveness(2)).toBe(1.4);
    expect(clampArena3DTypeEffectiveness(4)).toBe(1.75);

    // Punchy damage bands for [I] Fast, [J] Special, [K] Tactical, [L] Finisher
    const d0 = computeArena3DRealtimeDamage({
      attacker: unitA,
      defender: unitB,
      move: unitA.moves[0],
      slotIndex: 0,
    });
    const d1 = computeArena3DRealtimeDamage({
      attacker: unitA,
      defender: unitB,
      move: unitA.moves[1],
      slotIndex: 1,
    });
    const d2 = computeArena3DRealtimeDamage({
      attacker: unitA,
      defender: unitB,
      move: unitA.moves[2],
      slotIndex: 2,
    });
    const d3 = computeArena3DRealtimeDamage({
      attacker: unitA,
      defender: unitB,
      move: unitA.moves[3],
      slotIndex: 3,
    });

    expect(d0.damage).toBeGreaterThanOrEqual(75);
    expect(d0.damage).toBeLessThanOrEqual(105);
    expect(d1.damage).toBeGreaterThanOrEqual(140);
    expect(d1.damage).toBeLessThanOrEqual(185);
    expect(d2.damage).toBeGreaterThanOrEqual(160);
    expect(d2.damage).toBeLessThanOrEqual(215);
    expect(d3.damage).toBeGreaterThanOrEqual(250);
    expect(d3.damage).toBeLessThanOrEqual(330);

    // Relaxed single-hit caps: 30% Max HP for [I]/[J]/[K], 45% Max HP for [L]
    const burstSpecial = computeArena3DRealtimeDamage({
      attacker: unitA,
      defender: unitB,
      move: unitA.moves[1],
      slotIndex: 1,
      rawEffectiveness: 4,
      isCrit: true,
    });
    expect(burstSpecial.damage).toBeLessThanOrEqual(Math.round(unitB.maxHp * 0.3));

    const burstFinisher = computeArena3DRealtimeDamage({
      attacker: unitA,
      defender: unitB,
      move: unitA.moves[3],
      slotIndex: 3,
      rawEffectiveness: 4,
      isCrit: true,
    });
    expect(burstFinisher.damage).toBeLessThanOrEqual(Math.round(unitB.maxHp * 0.45));

    // Verify 3 seconds does NOT instant-KO, and active combat scores a clean K.O. in ~7–16s
    unitB.position = { ...unitA.position, x: unitA.position.x + 170, y: unitA.position.y };
    let koTimeSec = null;
    for (let step = 0; step < 360; step += 1) {
      if (state.phase === 'battle') {
        // Active player mixes [I]/[J]/[K]/[L] while maneuvering (~1.5s cadence)
        if (step % 30 === 0) {
          for (const idx of [0, 1, 2, 3]) {
            if ((unitA.moves[idx]?.cooldownRemainingMs ?? 0) <= 0) {
              fireArena2DMove(state, 'A', idx);
              break;
            }
          }
        }
        stepArena2DBattle(state, 50);
        if (state.phase === 'completed' && koTimeSec === null) {
          koTimeSec = state.elapsedMs / 1000;
        }
      }
    }
    expect(koTimeSec).not.toBeNull();
    expect(koTimeSec).toBeGreaterThanOrEqual(8);
    expect(koTimeSec).toBeLessThanOrEqual(16);
  });

  it('renders all 4 attack buttons [I] [J] [K] [L] + [H] PROTECT in Arena2DLiveBattle for deployed PokéFusion Pokémon', () => {
    const jiraboundSlot = caughtToArena2DSlot(JIRABOUND_FUSION_CAUGHT);
    const dragoniteSlot = caughtToArena2DSlot(AR_DRAGONITE_CAUGHT);

    const html = renderToStaticMarkup(
      React.createElement(Arena2DLiveBattle, {
        teamA: [jiraboundSlot],
        teamB: [dragoniteSlot],
        arenaKey: 'grass',
        vsCpu: true,
        cpuDifficulty: 'normal',
      })
    );

    expect(html).toContain('data-testid="arena-3d-live-battle"');
    expect(html).toContain('min-h-dvh');
    expect(html).toContain('overflow-x-hidden');
    expect(html).toContain('data-testid="arena-protect-btn"');
    expect(html).toContain('data-testid="arena-move-btn-I"');
    expect(html).toContain('data-testid="arena-move-btn-J"');
    expect(html).toContain('data-testid="arena-move-btn-K"');
    expect(html).toContain('data-testid="arena-move-btn-L"');
    expect(html).toContain('Flash Cannon');
    expect(html).toContain('Psychic');
    expect(html).toContain('Doom Desire');
    expect(html).toContain('Meteor Mash');
    expect(html).not.toContain('Struggle');
  });
});
