import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { RAID_BOSSES, getRaidBoss } from '../src/data/raidBosses.ts';
import {
  resolvePartnerPokemonMeta,
  resolveRaidBoss3DModel,
} from '../src/three/pokemon3dRegistry.js';

const ROOT = path.resolve(process.cwd());

describe('PokéRaid — True 100-Boss 3D Model Resolver (Zero Pikachu Fallback)', () => {
  it('resolves ALL 100 raid bosses dynamically to their own true 3D model and NEVER Pikachu', () => {
    expect(RAID_BOSSES.length).toBe(100);

    let verifiedGlbCount = 0;
    for (const boss of RAID_BOSSES) {
      const resolved = resolveRaidBoss3DModel(boss);
      expect(resolved.bossId).toBe(boss.id);
      expect(resolved.dexId).toBe(boss.dexId);
      expect(resolved.speciesId).toBe(boss.speciesId);

      // Strictly forbid Pikachu fallback on every single raid boss
      expect(resolved.manifestPath).not.toBe('regular/25.glb');
      expect(resolved.glbUrl || '').not.toContain('/25.glb');
      expect(resolved.artworkUrl).not.toContain('/25.png');
      expect(resolved.speciesFallbackArtUrl).not.toContain('/25.png');

      if (resolved.glbUrl) {
        verifiedGlbCount += 1;
        expect(boss.modelPath).toBe(resolved.glbUrl);
      }
    }

    // 99 of 100 bosses have verified GLBs in pokemon3dManifest.json (Terapagos #1024 uses volumetric 3D boss rig)
    expect(verifiedGlbCount).toBe(99);
  });

  it('maps iconic & special-form raid bosses to their exact GLB paths and postures', () => {
    const expected = [
      ['azelf', 'regular/482.glb', 'floating'],
      ['uxie', 'regular/480.glb', 'floating'],
      ['mesprit', 'regular/481.glb', 'floating'],
      ['solgaleo', 'regular/791.glb', 'grounded'],
      ['lunala', 'regular/792.glb', 'floating'],
      ['kyogre-primal', 'primal/382.glb', 'grounded'],
      ['groudon-primal', 'primal/383.glb', 'grounded'],
      ['rayquaza', 'regular/384.glb', 'serpentine'],
      ['rayquaza-mega', 'mega/384.glb', 'serpentine'],
      ['necrozma-ultra', 'unique/800.glb', 'floating'],
      ['giratina-origin', 'origin/487.glb', 'serpentine'],
      ['hoopa-unbound', 'mega/720.glb', 'floating'],
      ['deoxys-attack', 'multiform/386-1.glb', 'floating'],
      ['charizard-mega-x', 'x/6.glb', 'grounded'],
      ['charizard-mega-y', 'y/6.glb', 'grounded'],
      ['sceptile-mega', 'mega/254.glb', 'grounded'],
      ['scizor-mega', 'mega/212.glb', 'grounded'],
      ['eternatus', 'regular/890.glb', 'serpentine'],
      ['terapagos', null, 'floating'],
    ];

    for (const [id, manifestPath, posture] of expected) {
      const boss = getRaidBoss(id);
      const model = resolveRaidBoss3DModel(boss);
      expect(model.manifestPath).toBe(manifestPath);
      expect(model.posture).toBe(posture);
      if (posture === 'floating') expect(model.hoverY).toBeGreaterThan(0.8);
      if (posture === 'grounded') expect(model.hoverY).toBeLessThan(0.2);
    }
  });

  it('prevents resolvePartnerPokemonMeta from defaulting unknown species (e.g. Azelf) to Pikachu', () => {
    const azelfWithId = resolvePartnerPokemonMeta({ avatarKey: 'azelf', speciesId: 482 });
    expect(azelfWithId.dexId).toBe(482);
    expect(azelfWithId.manifestPath).toBe('regular/482.glb');
    expect(azelfWithId.configuredGlbUrl).toContain('regular/482.glb');

    const azelfNameOnly = resolvePartnerPokemonMeta({ avatarKey: 'azelf' });
    expect(azelfNameOnly.dexId).toBeNull();
    expect(azelfNameOnly.manifestPath).toBeNull();
    expect(azelfNameOnly.configuredGlbUrl).toBeNull();
    expect(azelfNameOnly.artworkUrl).toBeNull();

    // Explicit Pikachu still works cleanly
    const pika = resolvePartnerPokemonMeta({ avatarKey: 'pikachu' });
    expect(pika.dexId).toBe(25);
    expect(pika.manifestPath).toBe('regular/25.glb');
  });

  it('uses a volumetric loading vortex, pedestal god-ray, roar shockwave, and authentic cries in PokéRaid 3D', () => {
    const actorsSrc = fs.readFileSync(path.join(ROOT, 'src/components/raid/raidActors3D.ts'), 'utf8');
    const sceneSrc = fs.readFileSync(path.join(ROOT, 'src/components/raid/RaidBattleScene.tsx'), 'utf8');

    expect(actorsSrc).toContain('raid_boss_loading_vortex');
    expect(actorsSrc).toContain('raid_boss_volumetric_god_ray');
    expect(actorsSrc).toContain('buildVolumetricBossFallback');
    expect(actorsSrc).toContain('speciesId: mon.speciesId');
    expect(sceneSrc).toContain('resolveRaidBoss3DModel(boss)');
    expect(sceneSrc).toContain('const bossScale =');
    expect(sceneSrc).toContain('const bossHeight =');
    expect(sceneSrc).toContain('raidAudioEngine.playBossRoar(boss.dexId, boss.speciesId, kind)');
  });
});
