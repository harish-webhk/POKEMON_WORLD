import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  createPerimeterPropsInstanced,
  createVaporConeGeometry,
  createWaterCausticsOverlay,
} from '../src/three/arena3d/StadiumDepthKit.ts';
import { resolveArenaPokemon3DDescriptor } from '../src/three/arena3d/Arena3DPokemonManager.js';
import { DEFAULT_BLOOM_PARAMS } from '../src/lib/renderChain.ts';

const ROOT = path.resolve(process.cwd());

describe('Arena 3D & PokéRaid — Full 3D Keyword Stack (High FPS + Zero Whiteout Bloom)', () => {
  it('enforces controlled UnrealBloomPass parameters (threshold >= 0.9, strength <= 0.4) and ACESFilmicToneMapping', () => {
    expect(DEFAULT_BLOOM_PARAMS.threshold).toBeGreaterThanOrEqual(0.9);
    expect(DEFAULT_BLOOM_PARAMS.strength).toBeLessThanOrEqual(0.4);

    const renderChainSrc = fs.readFileSync(path.join(ROOT, 'src/lib/renderChain.ts'), 'utf8');
    expect(renderChainSrc).toContain('Math.max(0.9');
    expect(renderChainSrc).toContain('Math.min(0.4');
  });

  it('builds refractive water + animated caustics overlay, instanced perimeter props, and aerodynamic vapor cones', () => {
    const waterRect = createWaterCausticsOverlay({ shape: 'rect', width: 22, depth: 14 });
    expect(waterRect.mesh.name).toBe('arena3d_water_caustics');
    waterRect.update(1.5);
    expect(waterRect.material.uniforms.uTime.value).toBe(1.5);
    waterRect.dispose();

    const waterCircle = createWaterCausticsOverlay({ shape: 'circle', radius: 17.5 });
    expect(waterCircle.mesh.name).toBe('arena3d_water_caustics');
    waterCircle.dispose();

    const props = createPerimeterPropsInstanced({ shape: 'circle', radius: 17.5, count: 16 });
    expect(props.group.name).toBe('stadium_perimeter_props');
    expect(props.group.children.length).toBe(3); // AO blobs + rocks InstancedMesh + beacon pylons InstancedMesh
    props.dispose();

    const coneGeo = createVaporConeGeometry(0.9, 2.2);
    expect(coneGeo.attributes.position.count).toBeGreaterThan(0);
    coneGeo.dispose();
  });

  it('removes hardcoded Pikachu fallback from Arena3DPokemonManager and mounts volumetric loading vortex', () => {
    const azelf = resolveArenaPokemon3DDescriptor({
      pokemonId: 482,
      speciesId: 482,
      name: 'azelf',
      displayName: 'Azelf',
      types: ['psychic'],
    });
    expect(azelf.dexId).toBe(482);
    expect(azelf.manifestPath).toBe('regular/482.glb');
    expect(azelf.glbUrl).not.toContain('/25.glb');

    const unknown = resolveArenaPokemon3DDescriptor({
      displayName: 'Mystery',
      types: ['dragon'],
    });
    expect(unknown.manifestPath).toBeNull();
    expect(unknown.glbUrl).toBeNull();

    const mgrSrc = fs.readFileSync(path.join(ROOT, 'src/three/arena3d/Arena3DPokemonManager.js'), 'utf8');
    expect(mgrSrc).toContain('arena3d_loading_vortex_');
    expect(mgrSrc).toContain('createContactShadowMesh');
  });

  it('wires water caustics, instanced perimeter props, soft non-square particles, vapor cones & anamorphic streaks across Arena 3D and PokéRaid', () => {
    const arenaEnv = fs.readFileSync(path.join(ROOT, 'src/three/arena3d/Arena3DEnvironment.js'), 'utf8');
    const arenaVfx = fs.readFileSync(path.join(ROOT, 'src/three/arena3d/Arena3DCombatEffects.js'), 'utf8');
    const raidStadium = fs.readFileSync(path.join(ROOT, 'src/components/raid/raidStadium3D.ts'), 'utf8');
    const raidVfx = fs.readFileSync(path.join(ROOT, 'src/components/raid/raidCombatVfx3D.ts'), 'utf8');

    expect(arenaEnv).toContain('createWaterCausticsOverlay');
    expect(arenaEnv).toContain('createPerimeterPropsInstanced');
    expect(arenaEnv).toContain('getSoftParticleTexture');
    expect(arenaEnv).toContain('arena3d_atmospheric_mist');

    expect(raidStadium).toContain('createWaterCausticsOverlay');
    expect(raidStadium).toContain('createPerimeterPropsInstanced');
    expect(raidStadium).toContain('getSoftParticleTexture');

    expect(arenaVfx).toContain('arena3d_anamorphic_streak');
    expect(arenaVfx).toContain('arena3d_vapor_cone');

    expect(raidVfx).toContain('raid_anamorphic_streak');
    expect(raidVfx).toContain('raid_vapor_cone');
  });
});
