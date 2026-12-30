import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  applyStadiumParallax,
  applyTurfHeightRelief,
  createContactShadowMesh,
  createInstancedTurfGrass,
  createLayeredGrandstandDetails,
  createSubdividedDiscGeometry,
} from '../src/three/arena3d/StadiumDepthKit.ts';
import { buildArena3DEnvironment } from '../src/three/arena3d/Arena3DEnvironment.js';
import { getArena3DQualityConfig } from '../src/arena2d/arena3dSettings.js';
import { createRaidStadium } from '../src/components/raid/raidStadium3D.ts';

describe('3D Stadium Depth Upgrade (PBR Turf, Instanced Grass, AO Shadows, Layered Stands & Parallax)', () => {
  it('applies subtle vertex relief to rectangular and subdivided circular pitches', () => {
    const rectGeo = new THREE.PlaneGeometry(24, 16, 24, 16);
    rectGeo.rotateX(-Math.PI / 2);
    applyTurfHeightRelief(rectGeo, { shape: 'rect', halfWidth: 12, halfDepth: 8, amplitude: 0.032 });

    const yVals = [];
    const pos = rectGeo.attributes.position;
    for (let i = 0; i < pos.count; i += 1) yVals.push(pos.getY(i));
    const spread = Math.max(...yVals) - Math.min(...yVals);
    expect(spread).toBeGreaterThan(0.005);
    expect(spread).toBeLessThan(0.12);
    rectGeo.dispose();

    const discGeo = createSubdividedDiscGeometry(18, 44, 10);
    applyTurfHeightRelief(discGeo, { shape: 'circle', radius: 18, amplitude: 0.04, isXYPlane: true });
    const zVals = [];
    const dPos = discGeo.attributes.position;
    for (let i = 0; i < dPos.count; i += 1) zVals.push(dPos.getZ(i));
    expect(Math.max(...zVals) - Math.min(...zVals)).toBeGreaterThan(0.01);
    discGeo.dispose();
  });

  it('places GPU-instanced PBR 3D grass blades outside the center combat lane', () => {
    const rectGrass = createInstancedTurfGrass({
      shape: 'rect',
      halfWidth: 12,
      halfDepth: 8,
      count: 240,
      baseColorHex: '#1b572a',
      tipColorHex: '#22c55e',
    });
    expect(rectGrass.mesh.isInstancedMesh).toBe(true);
    expect(rectGrass.mesh.material.blending).toBe(THREE.NormalBlending);
    expect(rectGrass.mesh.count).toBeGreaterThan(100);

    // Verify center combat lane clearance (|x| < 12 * 0.66 && |z| < 8 * 0.54)
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    for (let i = 0; i < rectGrass.mesh.count; i += 1) {
      rectGrass.mesh.getMatrixAt(i, m);
      p.setFromMatrixPosition(m);
      const inCenterLane = Math.abs(p.x) < 12 * 0.65 && Math.abs(p.z) < 8 * 0.53;
      expect(inCenterLane).toBe(false);
    }
    rectGrass.dispose();

    const circleGrass = createInstancedTurfGrass({
      shape: 'circle',
      radius: 18,
      count: 200,
      baseColorHex: '#1d4d2f',
      tipColorHex: '#34d399',
    });
    for (let i = 0; i < circleGrass.mesh.count; i += 1) {
      circleGrass.mesh.getMatrixAt(i, m);
      p.setFromMatrixPosition(m);
      expect(Math.hypot(p.x, p.z)).toBeGreaterThanOrEqual(18 * 0.57);
    }
    circleGrass.dispose();
  });

  it('builds contact shadows, layered stadium architecture, and camera-linked parallax cleanly', () => {
    const ao = createContactShadowMesh(1.2, 0.65);
    expect(ao.material.blending).toBe(THREE.NormalBlending);
    ao.geometry.dispose();
    ao.material.dispose();

    const stands = createLayeredGrandstandDetails({
      innerRadius: 16.5,
      tierCount: 3,
      accentHex: '#22d3ee',
      secondaryHex: '#fbbf24',
      isUltra: true,
      includeCrowdClusters: true,
    });
    expect(stands.innerGroup.getObjectByName('stadium_ad_boards')).toBeTruthy();
    expect(stands.innerGroup.getObjectByName('stadium_concourse_railings')).toBeTruthy();
    expect(stands.innerGroup.getObjectByName('stadium_tunnel_portal_0')).toBeTruthy();
    expect(stands.innerGroup.getObjectByName('stadium_tunnel_portal_3')).toBeTruthy();
    expect(stands.innerGroup.getObjectByName('stadium_crowd_clusters')).toBeTruthy();
    expect(stands.outerRimGroup.getObjectByName('stadium_canopy_ribs')).toBeTruthy();

    const floodlights = new THREE.Group();
    const skyDome = new THREE.Group();
    applyStadiumParallax(
      { outerRim: stands.outerRimGroup, floodlights, skyDome, baseCameraX: 0, baseCameraZ: 12 },
      { x: 10, y: 8, z: 16 },
      false
    );
    expect(stands.outerRimGroup.position.x).toBeLessThan(0);
    expect(Math.abs(floodlights.position.x)).toBeGreaterThan(Math.abs(stands.outerRimGroup.position.x));
    expect(skyDome.rotation.y).toBeGreaterThan(0);
    stands.dispose();
  });

  it('wires 3D turf, instanced grass, AO shadows, layered stands & parallax into Arena 3D and PokéRaid', () => {
    // 1. Arena 3D (/arena-3d/battle)
    const arenaScene = new THREE.Scene();
    const arenaEnv = buildArena3DEnvironment(arenaScene, 'grass', getArena3DQualityConfig('ultra'));
    expect(arenaEnv.root.getObjectByName('arena3d_pbr_turf')).toBeTruthy();
    expect(arenaEnv.root.getObjectByName('instanced_turf_grass')).toBeTruthy();
    expect(arenaEnv.root.getObjectByName('stadium_ad_boards')).toBeTruthy();
    expect(arenaEnv.root.getObjectByName('stadium_tunnel_portal_0')).toBeTruthy();
    expect(arenaEnv.root.getObjectByName('ao_contact_shadow')).toBeTruthy();
    expect(() =>
      arenaEnv.update(1.2, 0.016, true, {
        cameraPosition: { x: 6, y: 9, z: 14 },
        fighterA: { displayName: 'Mewtwo', position: { x: 240, y: 290 }, currentHp: 800, maxHp: 800 },
        fighterB: { displayName: 'Venusaur', position: { x: 760, y: 290 }, currentHp: 800, maxHp: 800 },
      })
    ).not.toThrow();
    arenaEnv.dispose();

    // 2. PokéRaid (/raid) with FX: SOFT vs FX: FULL grass capping (stub canvas in Node test env)
    const prevDocument = globalThis.document;
    globalThis.document = {
      createElement: () => ({ width: 128, height: 128, getContext: () => null }),
    };
    try {
      const raidSceneSoft = new THREE.Scene();
      const raidSoft = createRaidStadium(raidSceneSoft, {
        arenaRadius: 18,
        quality: 'ultra',
        fxMode: 'soft',
        reducedMotion: false,
        palette: { floor: 0x1d4d2f, ring: 0x38bdf8, sky: 0x0b1630, fog: 0x081022, light: 0x7dd3fc },
        bossName: 'Ultra Necrozma',
        tierLabel: 'TIER 6 RAID',
        accentHex: 0xfacc15,
        secondaryHex: 0x38bdf8,
      });
      const softGrass = raidSceneSoft.getObjectByName('instanced_turf_grass');
      expect(raidSceneSoft.getObjectByName('raid_pbr_turf')).toBeTruthy();
      expect(softGrass).toBeTruthy();
      expect(raidSceneSoft.getObjectByName('stadium_ad_boards')).toBeTruthy();
      expect(raidSceneSoft.getObjectByName('stadium_tunnel_portal_0')).toBeTruthy();

      const cam = new THREE.PerspectiveCamera(52, 16 / 9, 0.1, 160);
      cam.position.set(5, 8, 22);
      expect(() => raidSoft.update(1500, 0.016, cam)).not.toThrow();

      const raidSceneFull = new THREE.Scene();
      const raidFull = createRaidStadium(raidSceneFull, {
        arenaRadius: 18,
        quality: 'ultra',
        fxMode: 'full',
        reducedMotion: false,
        palette: { floor: 0x1d4d2f, ring: 0x38bdf8, sky: 0x0b1630, fog: 0x081022, light: 0x7dd3fc },
        bossName: 'Ultra Necrozma',
        tierLabel: 'TIER 6 RAID',
        accentHex: 0xfacc15,
        secondaryHex: 0x38bdf8,
      });
      const fullGrass = raidSceneFull.getObjectByName('instanced_turf_grass');
      expect(fullGrass.count).toBeGreaterThan(softGrass.count);

      raidSoft.dispose();
      raidFull.dispose();
    } finally {
      globalThis.document = prevDocument;
    }
  });
});
