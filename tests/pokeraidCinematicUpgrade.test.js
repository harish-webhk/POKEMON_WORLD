import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { RaidCombatVfxManager } from '../src/components/raid/raidCombatVfx3D.ts';
import { raidAudioEngine } from '../src/components/raid/raidAudioEngine.ts';
import { RaidActor } from '../src/components/raid/raidActors3D.ts';

describe('PokéRaid Cinematic 3D Upgrade (Type-Driven VFX, Diegetic Runes, Boss Roars, God-Rays & Selective Bloom)', () => {
  it('spawns distinct type-driven 3D move effects (Sunsteel Strike, Iron Head, Psychic, Fire, Water, Shadow, Dragon) without throwing', () => {
    const prevDocument = globalThis.document;
    globalThis.document = {
      createElement: () => ({ width: 128, height: 128, getContext: () => null }),
    };
    try {
      const scene = new THREE.Scene();
      const vfx = new RaidCombatVfxManager(scene, true, false);
      const from = new THREE.Vector3(0, 3.2, 0);
      const to = new THREE.Vector3(0, 1.0, 12);

      const moves = [
        { moveName: 'Sunsteel Strike', moveType: 'steel', colorHex: 0xfacc15, isBoss: true, isHeavy: true },
        { moveName: 'Iron Head', moveType: 'steel', colorHex: 0xcbd5e1, isBoss: false, isHeavy: false },
        { moveName: 'Psybeam', moveType: 'psychic', colorHex: 0xe879f9, isBoss: false, isHeavy: false },
        { moveName: 'Zen Headbutt', moveType: 'psychic', colorHex: 0xc084fc, isBoss: false, isHeavy: true },
        { moveName: 'Psystrike', moveType: 'psychic', colorHex: 0xd946ef, isBoss: false, isHeavy: true },
        { moveName: 'Flamethrower', moveType: 'fire', colorHex: 0xf97316, isBoss: false, isHeavy: true },
        { moveName: 'Hydro Pump', moveType: 'water', colorHex: 0x06b6d4, isBoss: false, isHeavy: true },
        { moveName: 'Shadow Ball', moveType: 'ghost', colorHex: 0x7c3aed, isBoss: false, isHeavy: false },
        { moveName: 'Draco Meteor', moveType: 'dragon', colorHex: 0x6366f1, isBoss: false, isHeavy: true },
      ];

      for (const m of moves) {
        vfx.spawnTypeMoveEffect({ from, to, ...m });
      }
      // All 9 type moves added directly into scene
      expect(scene.children.length).toBeGreaterThanOrEqual(9);

      // Advance simulation past completion so every temporary geometry/material cleans up
      for (let i = 0; i < 40; i += 1) {
        vfx.update(0.05, i * 50);
      }
      vfx.dispose();
    } finally {
      globalThis.document = prevDocument;
    }
  });

  it('exposes boss roar, footsteps, metallic clang, psychic warble, and crowd swell on RaidAudioEngine', () => {
    expect(typeof raidAudioEngine.playBossRoar).toBe('function');
    expect(typeof raidAudioEngine.playHeavyFootstep).toBe('function');
    expect(typeof raidAudioEngine.playMetallicClang).toBe('function');
    expect(typeof raidAudioEngine.playPsychicWarble).toBe('function');
    expect(typeof raidAudioEngine.playCrowdRoarSwell).toBe('function');
    expect(typeof raidAudioEngine.playDodgeWhoosh).toBe('function');
    expect(typeof raidAudioEngine.playProtectBarrier).toBe('function');
  });

  it('animates RaidActor head-lift roar, recoil stagger, and idle breathing cleanly', () => {
    const bossActor = new RaidActor(true);
    bossActor.trigger('roar', 0.9, 0xfacc15);
    bossActor.update(0.2, 200, false, 0);
    // Roar lifts head/body upward and pitches back (negative rx)
    expect(bossActor.pivot.rotation.x).toBeLessThan(0);

    bossActor.trigger('stagger', 0.5, 0x38bdf8);
    bossActor.update(0.1, 350, false, 0);
    expect(bossActor.pivot.position.z).toBeLessThan(0);
    bossActor.dispose();
  });

  it('wires anti-blowout bloom chain, diegetic pulsing runes, pedestal god-rays, camera dolly/drift, and haptics in PokéRaid', () => {
    const sceneSrc = readFileSync(resolve(process.cwd(), 'src/components/raid/RaidBattleScene.tsx'), 'utf8');
    const stadiumSrc = readFileSync(resolve(process.cwd(), 'src/components/raid/raidStadium3D.ts'), 'utf8');

    expect(sceneSrc).toContain('createArenaRenderChain');
    expect(sceneSrc).toContain('bloomThreshold: 0.94');
    expect(sceneSrc).toContain('bloomStrength: 0.34');
    expect(sceneSrc).toContain('raid_telegraph_rune_');
    expect(sceneSrc).toContain('spawnTypeMoveEffect');
    expect(sceneSrc).toContain('onBossRoar');
    expect(sceneSrc).toContain('cameraDolly');
    expect(sceneSrc).toContain('navigator.vibrate');
    expect(stadiumSrc).toContain('raid_pedestal_god_ray');
  });
});
