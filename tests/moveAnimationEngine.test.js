import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  EXPLICIT_MOVE_ANIMATIONS,
  buildMoveAnimationCoverageReport,
  resolveMove3DAnimationProfile,
} from '../src/three/moveAnimations/MoveAnimationRegistry.js';
import {
  MOVE_TYPE_3D_EFFECTS,
  getMoveType3DEffect,
} from '../src/three/moveAnimations/MoveTypeEffectRegistry.js';
import {
  buildMoveArenaEffectVisual,
  buildMoveProjectileOrBeamMesh,
} from '../src/three/moveAnimations/MoveVfxFactories.js';
import { SharedMoveAnimationDirector } from '../src/three/moveAnimations/MoveAnimationEngine.js';
import {
  createArena2DBattleState,
  fireArena2DMove,
  getActiveArenaUnit,
  triggerArena2DProtect,
} from '../src/arena2d/arena2dBattleEngine.js';
import { getStarterPokemonRoster } from '../src/arena2d/arena2dProgression.js';
import MoveStage3DViewport from '../src/components/battle/MoveStage3DViewport.jsx';
import { buildTypeMatrix } from '../src/utils/typeEffectiveness.js';
import * as THREE from 'three';

const ALL_18_TYPES = [
  'fire',
  'water',
  'grass',
  'electric',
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

const MATRIX = buildTypeMatrix([
  { attacking_type: 'fire', defending_type: 'grass', multiplier: 2 },
  { attacking_type: 'ground', defending_type: 'fire', multiplier: 2 },
  { attacking_type: 'water', defending_type: 'fire', multiplier: 2 },
]);

describe('Species-Aware 3D Move Animation Engine (Phase 16 Verification)', () => {
  it('supports distinct visual registries for all 18 Pokémon types and distinct same-type moves', () => {
    expect(Object.keys(MOVE_TYPE_3D_EFFECTS).sort()).toEqual([...ALL_18_TYPES].sort());
    for (const typeName of ALL_18_TYPES) {
      const cfg = getMoveType3DEffect(typeName);
      expect(cfg.primaryHex).toMatch(/^#[0-9a-f]{6}$/i);
      expect(cfg.soundPreset).toBeTruthy();
    }

    // Same-type moves resolve to genuinely distinct mechanics & geometries (never 1 beam fits all)
    const flamethrower = resolveMove3DAnimationProfile({ name: 'flamethrower', type_name: 'fire', damage_class: 'special', power: 90 });
    const fireBlast = resolveMove3DAnimationProfile({ name: 'fire-blast', type_name: 'fire', damage_class: 'special', power: 110 });
    const flareBlitz = resolveMove3DAnimationProfile({ name: 'flare-blitz', type_name: 'fire', damage_class: 'physical', power: 120 });
    const fireSpin = resolveMove3DAnimationProfile({ name: 'fire-spin', type_name: 'fire', damage_class: 'special', power: 35 });

    expect(new Set([flamethrower.pattern, fireBlast.pattern, flareBlitz.pattern, fireSpin.pattern]).size).toBe(4);
    expect(flamethrower.delivery).toBe('beam');
    expect(fireBlast.delivery).toBe('projectile');
    expect(flareBlitz.delivery).toBe('lunge');
    expect(fireSpin.delivery).toBe('aoe_vortex');
  });

  it('builds Three.js 3D VFX geometries for all 15+ core benchmark moves across deliveries', () => {
    const benchmarkMoves = [
      { id: 53, name: 'flamethrower', type_name: 'fire', damage_class: 'special', power: 90 },
      { id: 56, name: 'hydro-pump', type_name: 'water', damage_class: 'special', power: 110 },
      { id: 89, name: 'earthquake', type_name: 'ground', damage_class: 'physical', power: 100 },
      { id: 85, name: 'thunderbolt', type_name: 'electric', damage_class: 'special', power: 90 },
      { id: 58, name: 'ice-beam', type_name: 'ice', damage_class: 'special', power: 90 },
      { id: 76, name: 'solar-beam', type_name: 'grass', damage_class: 'special', power: 120 },
      { id: 406, name: 'dragon-pulse', type_name: 'dragon', damage_class: 'special', power: 85 },
      { id: 247, name: 'shadow-ball', type_name: 'ghost', damage_class: 'special', power: 80 },
      { id: 370, name: 'close-combat', type_name: 'fighting', damage_class: 'physical', power: 120 },
      { id: 182, name: 'protect', type_name: 'normal', damage_class: 'status', power: null },
      { id: 105, name: 'recover', type_name: 'normal', damage_class: 'status', power: null },
      { id: 59, name: 'blizzard', type_name: 'ice', damage_class: 'special', power: 110 },
      { id: 434, name: 'draco-meteor', type_name: 'dragon', damage_class: 'special', power: 130 },
      { id: 157, name: 'rock-slide', type_name: 'rock', damage_class: 'physical', power: 75 },
      { id: 430, name: 'flash-cannon', type_name: 'steel', damage_class: 'special', power: 80 },
    ];

    for (const mv of benchmarkMoves) {
      const profile = resolveMove3DAnimationProfile(mv);
      expect(profile.source).toBe('unique_move_registry');
      if (profile.delivery === 'beam' || profile.delivery === 'projectile') {
        const mesh = buildMoveProjectileOrBeamMesh(profile, 0.4);
        expect(mesh.isObject3D).toBe(true);
        expect(mesh.children.length).toBeGreaterThan(0);
      } else {
        const fx = buildMoveArenaEffectVisual({ moveProfile: profile, moveType: profile.type, ttlMs: 500 }, 1.2);
        expect(fx.group.isObject3D).toBe(true);
        expect(() => fx.update(250, 0.25)).not.toThrow();
      }
    }

    const report = buildMoveAnimationCoverageReport([
      ...benchmarkMoves,
      { id: 9999, name: 'custom-signature-blast', type_name: 'fairy', damage_class: 'special', power: 85 },
    ]);
    expect(report.evaluatedUniqueMatches).toBe(15);
    expect(report.evaluatedSharedMatches).toBe(1);
    expect(report.missingCount).toBe(0);
    expect(Object.keys(EXPLICIT_MOVE_ANIMATIONS).length).toBeGreaterThanOrEqual(75);
  });

  it('deduplicates Realtime sequences in SharedMoveAnimationDirector and decays environment flash cleanly', () => {
    const scene = new THREE.Scene();
    const director = new SharedMoveAnimationDirector(scene);

    const first = director.onMoveExecuted({
      move: { name: 'earthquake', type_name: 'ground', damage_class: 'physical', power: 100 },
      targetPos: { x: 2, z: 0 },
      sequenceId: 'seq-100',
    });
    expect(first?.animId).toBe('ground_earthquake');
    expect(director.envDirector.flashLight.intensity).toBeGreaterThan(0);

    // Replayed realtime event with same sequenceId must NOT double-trigger
    const duplicate = director.onMoveExecuted({
      move: { name: 'earthquake', type_name: 'ground', damage_class: 'physical', power: 100 },
      sequenceId: 'seq-100',
    });
    expect(duplicate).toBeNull();

    director.step(1200);
    expect(director.envDirector.flashLight.intensity).toBe(0);
  });

  it('triggers Earthquake fissures & camera shake while preserving exact damage, HP, Protect, and SSR stage rendering', () => {
    const starters = getStarterPokemonRoster();
    const customEarthquakeMon = {
      ...starters[0],
      pokemon_moves: [
        ...(starters[0].pokemon_moves || []),
        { moves: { id: 89, name: 'earthquake', display_name: 'Earthquake', type_name: 'ground', damage_class: 'physical', power: 100, accuracy: 100, pp: 10 } },
        { moves: { id: 53, name: 'flamethrower', display_name: 'Flamethrower', type_name: 'fire', damage_class: 'special', power: 90, accuracy: 100, pp: 15 } },
      ],
    };

    const state = createArena2DBattleState({
      teamA: [{ pokemon_id: customEarthquakeMon.id, pokemon: customEarthquakeMon, customMoves: [{ name: 'earthquake' }, { name: 'flamethrower' }] }],
      teamB: [{ pokemon_id: starters[2].id, pokemon: starters[2] }],
      arenaKey: 'grass',
      typeMatrix: MATRIX,
      seed: 'move-engine-test',
    });

    const defender = getActiveArenaUnit(state, 'B');
    const hpBefore = defender.currentHp;

    // 1. Trigger Protect first -> Earthquake damage must still obey Protect block rule cleanly!
    triggerArena2DProtect(state, 'B');
    const quakeBlocked = fireArena2DMove(state, 'A', 0);
    expect(quakeBlocked.ok).toBe(true);
    expect(quakeBlocked.kind).toBe('ground_quake');
    expect(defender.currentHp).toBe(hpBefore);

    // 2. Expire protect & fire Earthquake -> spawns fissures, shakes arena, and applies ground damage cleanly
    defender.protectRemainingMs = 0;
    getActiveArenaUnit(state, 'A').moves[0].cooldownRemainingMs = 0;
    const quakeHit = fireArena2DMove(state, 'A', 0);
    expect(quakeHit.ok).toBe(true);
    expect(state.cameraShakeMs).toBeGreaterThan(300);
    expect(state.effects.some((e) => e.kind === 'earthquake_fissures')).toBe(true);
    expect(defender.currentHp).toBeLessThan(hpBefore);

    // 3. Fire Flamethrower -> spawns continuous fire stream projectile cleanly
    const flameRes = fireArena2DMove(state, 'A', 1);
    expect(flameRes.ok).toBe(true);
    expect(flameRes.animProfile?.pattern).toBe('continuous_fire_stream');
    expect(state.projectiles.some((p) => p.moveProfile?.pattern === 'continuous_fire_stream')).toBe(true);

    // 4. Shared turn-based 3D viewport renders safely in SSR
    const html = renderToStaticMarkup(
      createElement(MoveStage3DViewport, {
        myActive: { pokemon_id: 6, pokemon_name: 'Charizard', primary_type: 'fire' },
        oppActive: { pokemon_id: 9, pokemon_name: 'Blastoise', primary_type: 'water' },
        anim: { activeEvent: null },
        weather: 'sun',
      })
    );
    expect(html).toContain('turn-battle-3d-stage');
  });
});
