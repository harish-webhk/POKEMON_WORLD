import fs from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  ARENA_3D_QUALITY_PRESETS,
  getArena3DQualityConfig,
  loadArena3DSettings,
  normalizeArena3DQuality,
  saveArena3DSettings,
} from '../src/arena2d/arena3dSettings.js';
import { getStarterPokemonRoster } from '../src/arena2d/arena2dProgression.js';
import { ARENA_2D_ENVIRONMENTS, getArenaEnvironment } from '../src/arena2d/arena2dEnvironments.js';
import {
  createArena2DBattleState,
  deployPendingArenaReplacement,
  getActiveArenaUnit,
} from '../src/arena2d/arena2dBattleEngine.js';
import {
  ARENA_3D_HALF_DEPTH,
  ARENA_3D_HALF_WIDTH,
  world2DTo3D,
  world3DTo2D,
} from '../src/three/arena3d/Arena3DCoordinateMap.js';
import {
  normalizeArenaSpeciesSlug,
  resolveArenaPokemon3DDescriptor,
} from '../src/three/arena3d/Arena3DPokemonManager.js';
import Arena3DBattlefield from '../src/components/arena3d/Arena3DBattlefield.jsx';
import Arena3DScene, {
  Arena3DFinisherOverlay,
  BLOOM_LAYER,
  MATCH_END_KO_TIMING,
  MID_SQUAD_KO_TIMING,
  advanceKoFinisherState,
  beginKoFinisherSkipFade,
  buildArena3DEnvironment,
  createKoFinisherState,
  Arena3DCombatEffects,
  createArenaRenderChain,
  createAudienceCrowdMaterial,
  createBrazierFlameMaterial,
  createPsychicPlasmaMaterial,
  createRecallVortexMaterial,
  createRunicRingMaterial,
  createTwilightSkyboxMaterial,
  createVolumetricBeamMaterial,
  createWindVortexMaterial,
} from '../src/components/Arena3DScene.tsx';
import Arena2DLiveBattle from '../src/components/arena2d/Arena2DLiveBattle.jsx';
import Arena2DBattlePrep from '../src/components/arena2d/Arena2DBattlePrep.jsx';
import Arena2DMatchResults from '../src/components/arena2d/Arena2DMatchResults.jsx';
import { buildTypeMatrix } from '../src/utils/typeEffectiveness.js';
import pokemon3dManifest from '../src/three/pokemon3dManifest.json';
import {
  POKEMON_ARCHETYPES,
  ARENA_STAGE_SCALE_MULTIPLIER,
  computeCalibratedScaleFactor,
  resolvePartnerPokemonMeta,
  resolvePokemon3DScaleSpec,
  resolvePokemonArchetype,
} from '../src/three/pokemon3dRegistry.js';
import {
  buildMegaRayquazaProceduralModel,
  buildSerpentineDragonModel,
} from '../src/three/arena3d/MegaRayquazaProceduralModel.js';
import { createNormalizedEntityContainer } from '../src/three/arena3d/EntityContainer.js';
import * as THREE from 'three';

const MATRIX = buildTypeMatrix([
  { attacking_type: 'fire', defending_type: 'grass', multiplier: 2 },
  { attacking_type: 'water', defending_type: 'fire', multiplier: 2 },
]);

describe('Pokémon Arena 3D Transformation Suite', () => {
  it('supports Low/Medium/High/Ultra Intel-UHD-friendly graphics quality presets & persistence', () => {
    const store = new Map();
    globalThis.window = {
      localStorage: {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
      },
    };

    expect(Object.keys(ARENA_3D_QUALITY_PRESETS)).toEqual(['low', 'medium', 'high', 'ultra']);
    expect(ARENA_3D_QUALITY_PRESETS.low.shadows).toBe(false);
    expect(ARENA_3D_QUALITY_PRESETS.medium.shadows).toBe(true);
    expect(normalizeArena3DQuality('INVALID')).toBe('medium');
    expect(getArena3DQualityConfig('ultra').shadowMapSize).toBe(2048);

    const saved = saveArena3DSettings({ quality: 'low', cameraMode: 'tactical' });
    expect(saved).toEqual({ quality: 'low', cameraMode: 'tactical' });
    expect(loadArena3DSettings()).toEqual({ quality: 'low', cameraMode: 'tactical' });
  });

  it('maps 2D Arena coordinates bijectively into centered 3D stadium meter coordinates', () => {
    const center = world2DTo3D(500, 290, 0);
    expect(center.x).toBeCloseTo(0, 5);
    expect(center.z).toBeCloseTo(0, 5);

    const edge = world2DTo3D(1000, 580, 1.5);
    expect(edge.x).toBeCloseTo(ARENA_3D_HALF_WIDTH, 5);
    expect(edge.z).toBeCloseTo(ARENA_3D_HALF_DEPTH, 5);
    expect(edge.y).toBe(1.5);

    const roundTrip = world3DTo2D(edge.x, edge.z);
    expect(roundTrip.x).toBeCloseTo(1000, 3);
    expect(roundTrip.y).toBeCloseTo(580, 3);
  });

  it('resolves verified GLB assets for Arena starter roster, Mega forms, and special forms', () => {
    const starters = getStarterPokemonRoster();
    expect(starters.length).toBeGreaterThan(0);

    let verifiedCount = 0;
    for (const mon of starters) {
      const desc = resolveArenaPokemon3DDescriptor({
        pokemonId: mon.id,
        speciesId: mon.species_id || mon.id,
        displayName: mon.display_name,
        types: [mon.primary_type, mon.secondary_type].filter(Boolean),
        artworkUrl: mon.official_artwork_url,
      });
      expect(desc).toBeTruthy();
      expect(desc.targetHeight).toBeGreaterThan(0.5);
      if (desc.hasVerifiedGlb) verifiedCount += 1;
    }

    expect(verifiedCount).toBe(starters.length);
    expect(normalizeArenaSpeciesSlug('Mega Charizard X', 10034)).toBe('charizard-mega-x');
    expect(resolveArenaPokemon3DDescriptor({ pokemonId: 10034, displayName: 'Mega Charizard X', types: ['fire'] }).manifestPath).toBe('x/6.glb');
    expect(resolveArenaPokemon3DDescriptor({ pokemonId: 6, displayName: 'Charizard', types: ['fire'] }).manifestPath).toBe('regular/6.glb');
    expect(resolveArenaPokemon3DDescriptor({ pokemonId: 25, displayName: 'Pikachu', types: ['electric'] }).manifestPath).toBe('regular/25.glb');
    expect(pokemon3dManifest.regularIds.length).toBeGreaterThan(900);
  });

  it('renders Arena3DBattlefield and Arena2DLiveBattle cleanly in Node SSR across all environments', () => {
    const starters = getStarterPokemonRoster();
    const state = createArena2DBattleState({
      teamA: [{ pokemon_id: starters[0].id, pokemon: starters[0] }],
      teamB: [{ pokemon_id: starters[1].id, pokemon: starters[1] }],
      arenaKey: 'volcano',
      typeMatrix: MATRIX,
      seed: 'arena3d-ssr',
    });

    for (const env of ARENA_2D_ENVIRONMENTS) {
      const html = renderToStaticMarkup(
        createElement(Arena3DBattlefield, {
          fighterA: getActiveArenaUnit(state, 'A'),
          fighterB: getActiveArenaUnit(state, 'B'),
          environment: getArenaEnvironment(env.key),
          quality: 'medium',
          cameraMode: 'broadcast',
          comboCount: 3,
        })
      );
      expect(html).toContain('arena-3d-battlefield');
      expect(html).toContain('COMBO');
      expect(html).toContain('3x');
    }

    const liveHtml = renderToStaticMarkup(
      createElement(Arena2DLiveBattle, {
        teamA: [{ pokemon_id: starters[0].id, pokemon: starters[0] }],
        teamB: [{ pokemon_id: starters[1].id, pokemon: starters[1] }],
        arenaKey: 'ice',
        vsCpu: true,
        mode: 'quick',
        onReturnHome: vi.fn(),
      })
    );
    expect(liveHtml).toContain('arena-3d-battlefield');
    expect(liveHtml).toContain('3D:');
    expect(liveHtml).toContain('CAM:');
    expect(liveHtml).toContain('Keyboard Controls');
  });

  it('calibrates Rayquaza, Mega Rayquaza, Kyogre, Ho-Oh, and standard Pokémon proportionally without double scaling', () => {
    const rawGlbDimensions = {
      pikachu: { x: 1.87, y: 2.05, z: 1.9 },
      charizard: { x: 6.17, y: 4.34, z: 4.89 },
      lucario: { x: 2.72, y: 3.24, z: 2.49 },
      snorlax: { x: 25.9, y: 20.29, z: 14.05 },
      gyarados: { x: 5.63, y: 7.48, z: 14.29 },
      hooh: { x: 18.24, y: 7.34, z: 15.49 },
      kyogre: { x: 16.21, y: 3.55, z: 12.94 },
      rayquaza: { x: 6.83, y: 3.98, z: 27.71 },
      'rayquaza-mega': { x: 7.66, y: 4.59, z: 42.46 },
      dialga: { x: 13.58, y: 13.52, z: 17.77 },
      arceus: { x: 4.89, y: 8.32, z: 8.35 },
    };

    const pika = computeCalibratedScaleFactor(
      rawGlbDimensions.pikachu,
      resolvePokemon3DScaleSpec('pikachu', 'arena')
    );
    const charizard = computeCalibratedScaleFactor(
      rawGlbDimensions.charizard,
      resolvePokemon3DScaleSpec('charizard', 'arena')
    );
    const gyarados = computeCalibratedScaleFactor(
      { x: 5.63, y: 7.48, z: 14.29 },
      resolvePokemon3DScaleSpec('gyarados', 'arena')
    );
    const kyogre = computeCalibratedScaleFactor(
      rawGlbDimensions.kyogre,
      resolvePokemon3DScaleSpec('kyogre', 'arena')
    );
    const dialga = computeCalibratedScaleFactor(
      rawGlbDimensions.dialga,
      resolvePokemon3DScaleSpec('dialga', 'arena')
    );

    // Small Pokémon remain visibly smaller than Charizard / Dialga
    expect(pika.renderedHeight).toBeLessThan(charizard.renderedHeight * 0.6);
    expect(charizard.renderedHeight).toBeLessThan(dialga.renderedHeight);

    // Flat/wide GLBs (Gyarados, Kyogre) are constrained by horizontal extent instead of blowing up
    expect(gyarados.constrainedBy).toBe('horizontal_extent');
    expect(gyarados.renderedDepth).toBeLessThanOrEqual(3.1);

    expect(kyogre.constrainedBy).toBe('horizontal_extent');
    expect(kyogre.renderedWidth).toBeLessThanOrEqual(3.1);

    // Showcase & Arena share single centralized source with explicit arena multiplier
    const charShowcase = resolvePartnerPokemonMeta({ avatarKey: 'charizard' });
    const charArena = resolveArenaPokemon3DDescriptor({
      pokemonId: 6,
      displayName: 'Charizard',
      types: ['fire', 'flying'],
    });
    expect(charArena.targetHeight).toBeCloseTo(
      charShowcase.targetHeight * ARENA_STAGE_SCALE_MULTIPLIER,
      2
    );
    expect(charArena.maxExtent).toBeCloseTo(
      charShowcase.maxExtent * ARENA_STAGE_SCALE_MULTIPLIER,
      2
    );

    // Procedural Mega Rayquaza S-coil serpentine model checks
    const procRay = buildMegaRayquazaProceduralModel({ targetHeight: 1.635 });
    expect(procRay.root.name).toBe('mega_rayquaza_procedural_root');
    expect(procRay.dimensions.height).toBeCloseTo(1.635, 1);
    expect(procRay.dimensions.depth).toBeLessThan(2.0);
    expect(procRay.materialEntries.length).toBeGreaterThanOrEqual(6);
    expect(() => procRay.update(1.25, { isMoving: true, lungeProgress: 0.4 })).not.toThrow();

    // Standardized EntityContainer normalization, archetype posture, y=0.01 contact shadow & grounding
    expect(resolvePokemonArchetype('rayquaza')).toBe(POKEMON_ARCHETYPES.SERPENTINE);
    expect(resolvePokemonArchetype('gyarados')).toBe(POKEMON_ARCHETYPES.SERPENTINE);
    expect(resolvePokemonArchetype('milotic')).toBe(POKEMON_ARCHETYPES.SERPENTINE);
    expect(resolvePokemonArchetype('lucario')).toBe(POKEMON_ARCHETYPES.BIPEDAL);
    expect(resolvePokemonArchetype('blaziken')).toBe(POKEMON_ARCHETYPES.BIPEDAL);
    expect(resolvePokemonArchetype('metagross')).toBe(POKEMON_ARCHETYPES.QUADRUPED);
    expect(resolvePokemonArchetype('suicune')).toBe(POKEMON_ARCHETYPES.QUADRUPED);

    // Grounded bipedal EntityContainer aligns box.min.y === 0 and places shadow disc at y = 0.01
    const sampleBox = new THREE.Mesh(
      new THREE.BoxGeometry(3, 5, 2),
      new THREE.MeshBasicMaterial()
    );
    sampleBox.position.set(1.5, 4.0, -2.0);
    const groundedEntity = createNormalizedEntityContainer(sampleBox, {
      archetype: POKEMON_ARCHETYPES.BIPEDAL,
      targetHeight: 1.8,
      maxExtent: 2.4,
      targetMaxDim: 2.35,
    });
    expect(groundedEntity.container.name).toBe('EntityContainer');
    expect(groundedEntity.shadowDisc.position.y).toBeCloseTo(0.01, 4);
    groundedEntity.container.updateMatrixWorld(true);
    const groundedBox = new THREE.Box3().setFromObject(groundedEntity.container);
    const groundedCenter = new THREE.Vector3();
    groundedBox.getCenter(groundedCenter);
    expect(groundedBox.min.y).toBeCloseTo(0, 2);
    expect(groundedCenter.x).toBeCloseTo(0, 2);
    expect(groundedCenter.z).toBeCloseTo(0, 2);
    expect(() => groundedEntity.updateIdle(0.9, { isMoving: false })).not.toThrow();

    // Serpentine upright procedural model hovers cleanly inside EntityContainer (y = 0.35 or 0.6)
    const classicRay = buildSerpentineDragonModel({ variant: 'classic', targetHeight: 2.02 });
    const megaRaySpec = resolvePokemon3DScaleSpec('rayquaza-mega', 'arena');
    expect(megaRaySpec.hoverY).toBeCloseTo(0.35, 2);

    const rayEntity = createNormalizedEntityContainer(classicRay.root, {
      archetype: POKEMON_ARCHETYPES.SERPENTINE,
      targetHeight: megaRaySpec.targetHeight,
      maxExtent: megaRaySpec.maxExtent,
      targetMaxDim: megaRaySpec.targetMaxDim,
      hoverY: megaRaySpec.hoverY,
    });
    expect(rayEntity.isAerial).toBe(true);
    expect(rayEntity.baseHoverY).toBeCloseTo(0.35, 2);
    rayEntity.container.updateMatrixWorld(true);
    const flyingBox = new THREE.Box3().setFromObject(rayEntity.container);
    expect(flyingBox.min.y).toBeCloseTo(0.35, 1);
    expect(flyingBox.max.y).toBeLessThanOrEqual(2.8);
    expect(() => rayEntity.updateIdle(1.5, { isMoving: true })).not.toThrow();
  });

  it('constructs the Twilight Colosseum stadium, interactive runic rings, elemental shaders, center beam clash, and quality-gated bloom chain', () => {
    expect(Arena3DScene).toBe(Arena3DBattlefield);
    expect(BLOOM_LAYER).toBe(1);

    // 1. Quality presets gate selective Bloom & volumetric features cleanly for mobile vs desktop
    const lowCfg = getArena3DQualityConfig('low');
    const highCfg = getArena3DQualityConfig('high');
    const ultraCfg = getArena3DQualityConfig('ultra');
    expect(lowCfg.bloom).toBe(false);
    expect(lowCfg.volumetricFloodlights).toBe(false);
    expect(lowCfg.floatingIslands).toBe(false);
    expect(highCfg.bloom).toBe(true);
    expect(ultraCfg.bloom).toBe(true);
    // Anti-blowout bloom & ACES Filmic exposure tuning
    expect(ultraCfg.toneMappingExposure).toBeGreaterThanOrEqual(0.9);
    expect(ultraCfg.toneMappingExposure).toBeLessThanOrEqual(1.05);
    expect(ultraCfg.toneMappingExposure).toBeLessThanOrEqual(lowCfg.toneMappingExposure);
    expect(ultraCfg.bloomThreshold).toBeGreaterThanOrEqual(0.85);
    expect(ultraCfg.bloomThreshold).toBeLessThanOrEqual(1.15);
    expect(ultraCfg.bloomStrength).toBeGreaterThanOrEqual(0.25);
    expect(ultraCfg.bloomStrength).toBeLessThanOrEqual(0.45);
    expect(ultraCfg.bloomRadius).toBeLessThanOrEqual(0.35);
    expect(ultraCfg.shadowMapSize).toBeGreaterThan(lowCfg.shadowMapSize);
    expect(ultraCfg.textureAnisotropy).toBeGreaterThan(lowCfg.textureAnisotropy);

    // 2. All custom WebGL GLSL shaders initialize cleanly with expected uniforms
    const skyMat = createTwilightSkyboxMaterial('grass');
    const crowdMat = createAudienceCrowdMaterial();
    const beamMat = createVolumetricBeamMaterial('#e0f4ff');
    const runicMat = createRunicRingMaterial('#00f0ff');
    const windMat = createWindVortexMaterial();
    const psychicMat = createPsychicPlasmaMaterial();
    const flameMat = createBrazierFlameMaterial();
    for (const mat of [skyMat, crowdMat, beamMat, runicMat, windMat, psychicMat, flameMat]) {
      expect(mat.uniforms.uTime).toBeDefined();
      expect(mat.vertexShader).toContain('gl_Position');
      expect(mat.fragmentShader).toContain('gl_FragColor');
      mat.dispose();
    }

    // 3. Twilight Colosseum Environment includes Skybox Dome, Interactive Runic Rings & Audience Bowl on Ultra
    const sceneUltra = new THREE.Scene();
    const envUltra = buildArena3DEnvironment(sceneUltra, 'grass', ultraCfg);
    expect(envUltra.root.getObjectByName('twilight_skybox_dome')).toBeTruthy();
    expect(envUltra.root.getObjectByName('player_runic_ring')).toBeTruthy();
    expect(envUltra.root.getObjectByName('opponent_runic_ring')).toBeTruthy();
    expect(envUltra.root.getObjectByName('colosseum_audience_bowl')).toBeTruthy();
    expect(envUltra.runicRingA.layers.test(new THREE.Layers())).toBe(true);
    // Ground runic rings & stadium floodlights stay off BLOOM_LAYER with NormalBlending to prevent whiteout glare
    const bloomMask = new THREE.Layers();
    bloomMask.set(BLOOM_LAYER);
    expect(envUltra.runicRingA.layers.test(bloomMask)).toBe(false);
    expect(envUltra.runicRingA.material.blending).toBe(THREE.NormalBlending);
    const floodLamp = envUltra.root.getObjectByName('stadium_floodlight_lamp');
    const floodCone = envUltra.root.getObjectByName('stadium_floodlight_cone');
    expect(floodLamp).toBeTruthy();
    expect(floodLamp.layers.test(bloomMask)).toBe(false);
    expect(floodCone.layers.test(bloomMask)).toBe(false);

    // Runic rings track active Pokémon world positions dynamically
    envUltra.update(1.5, 0.016, true, {
      fighterA: { displayName: 'Lugia', position: { x: 250, y: 290 }, currentHp: 982, maxHp: 982, fainted: false },
      fighterB: { displayName: 'Lugia', position: { x: 750, y: 290 }, currentHp: 420, maxHp: 986, fainted: false },
      matchLabel: 'SQUAD CHALLENGE',
      roundNumber: 4,
    });
    expect(envUltra.runicRingA.position.x).toBeLessThan(0);
    expect(envUltra.runicRingB.position.x).toBeGreaterThan(0);
    envUltra.dispose();

    // LOW quality keeps skybox dome & runic rings while skipping heavy audience/floating islands
    const sceneLow = new THREE.Scene();
    const envLow = buildArena3DEnvironment(sceneLow, 'grass', lowCfg);
    expect(envLow.root.getObjectByName('twilight_skybox_dome')).toBeTruthy();
    expect(envLow.root.getObjectByName('player_runic_ring')).toBeTruthy();
    expect(envLow.root.getObjectByName('colosseum_audience_bowl')).toBeFalsy();
    envLow.dispose();

    // 4. Cinematic Wind Vortex (Aeroblast), Psychic Torrent (Psystrike) & Center Beam Clash Burst
    const vfxScene = new THREE.Scene();
    const vfx = new Arena3DCombatEffects(vfxScene, ultraCfg);
    const mockFighterA = { position: { x: 260, y: 290 }, fainted: false };
    const mockFighterB = { position: { x: 740, y: 290 }, fainted: false };

    vfx.sync({
      projectiles: [
        {
          id: 'p-wind',
          ownerSide: 'A',
          x: 495,
          y: 290,
          vx: 14,
          vy: 0,
          radius: 22,
          move: { name: 'Air Slash', type_name: 'flying' },
        },
        {
          id: 'p-psychic',
          ownerSide: 'B',
          x: 505,
          y: 290,
          vx: -14,
          vy: 0,
          radius: 22,
          move: { name: 'Psystrike', type_name: 'psychic' },
        },
      ],
      effects: [],
      fighterA: mockFighterA,
      fighterB: mockFighterB,
      elapsedSec: 2.0,
      dtSec: 0.016,
    });

    expect(vfx.projGroups.get('p-wind')?.userData?.animKind).toBe('wind_vortex');
    expect(vfx.projGroups.get('p-psychic')?.userData?.animKind).toBe('psychic_torrent');
    expect(vfx.activeClashes.length).toBe(1);
    expect(vfx.getClashCameraShake().shakeMs).toBeGreaterThan(0);
    expect(vfx.getCameraCue()).toBe('impact_focus');
    vfx.dispose();

    // 5. Render Chain bypasses EffectComposer directly to renderer.render on 3D: LOW
    const directRenderSpy = vi.fn();
    const mockRenderer = {
      render: directRenderSpy,
      setSize: vi.fn(),
    };
    const lowChain = createArenaRenderChain({
      renderer: mockRenderer,
      scene: new THREE.Scene(),
      camera: new THREE.PerspectiveCamera(),
      width: 360,
      height: 640,
      qualityCfg: lowCfg,
    });
    expect(lowChain.isBloomActive()).toBe(false);
    lowChain.render();
    expect(directRenderSpy).toHaveBeenCalledTimes(1);
    lowChain.dispose();
  });

  it('renders redesigned Arena2DBattlePrep with frosted glassmorphism, full 4-move chips, and 7 bundled arena picture cards', () => {
    // Verify all 7 illustrated arena landscape images are bundled on disk (zero 404s)
    expect(ARENA_2D_ENVIRONMENTS).toHaveLength(7);
    for (const env of ARENA_2D_ENVIRONMENTS) {
      expect(env.previewImage).toBe(`/assets/arenas/${env.key}.jpg`);
      const assetPath = path.resolve(process.cwd(), 'public', 'assets', 'arenas', `${env.key}.jpg`);
      expect(fs.existsSync(assetPath), `Missing arena asset ${assetPath}`).toBe(true);
      expect(fs.statSync(assetPath).size).toBeGreaterThan(50_000);
    }

    const mockSquad = [
      {
        pokemon: { id: 150, display_name: 'Mewtwo', primary_type: 'psychic' },
        customMoves: [
          { display_name: 'Psybeam' },
          { display_name: 'Psychic' },
          { display_name: 'Zen Headbutt' },
          { display_name: 'Psystrike' },
        ],
      },
      {
        pokemon: { id: 448, display_name: '★ Lucario', primary_type: 'fighting', secondary_type: 'steel', is_shiny: true },
        customMoves: [
          { display_name: 'Mach Punch' },
          { display_name: 'Iron Head' },
          { display_name: 'Brick Break' },
          { display_name: 'Close Combat' },
        ],
      },
      {
        pokemon: { id: 445, display_name: 'Garchomp', primary_type: 'dragon', secondary_type: 'ground' },
        customMoves: [
          { display_name: 'Dragon Claw' },
          { display_name: 'Earth Power' },
          { display_name: 'Outrage' },
          { display_name: 'Draco Meteor' },
        ],
      },
    ];

    const mockRivals = [
      { pokemon: { id: 9, display_name: 'Blastoise', primary_type: 'water' } },
      { pokemon: { id: 25, display_name: 'Pikachu', primary_type: 'electric' } },
      { pokemon: { id: 6, display_name: 'Charizard', primary_type: 'fire', secondary_type: 'flying' } },
    ];

    const html = renderToStaticMarkup(
      createElement(Arena2DBattlePrep, {
        mode: 'quick',
        intent: 'change-arena',
        teamName: "Mewtwo's Squad",
        opponentName: 'Arena Rival',
        teamA: mockSquad,
        teamBPreview: mockRivals,
        initialArenaKey: 'grass',
        initialEnvEffects: true,
        hasLastResult: true,
        lastResultWon: true,
        onViewLastResult: vi.fn(),
        onBack: vi.fn(),
        onReturnHome: vi.fn(),
        onStartBattle: vi.fn(),
      })
    );

    expect(html).toContain('arena-3d-prep-page');
    expect(html).toContain('bg-[rgba(10,18,38,0.44)]');
    expect(html).toContain('backdrop-blur-xl');
    expect(html).toContain('SELECT 3D ARENA ENVIRONMENT');
    expect(html).toContain('Psystrike');
    expect(html).toContain('Close Combat');
    expect(html).toContain('Draco Meteor');
    expect(html).toContain('official-artwork/150.png');
    expect(html).toContain('official-artwork/9.png');
    for (const env of ARENA_2D_ENVIRONMENTS) {
      expect(html).toContain(`arena-card-${env.key}`);
      expect(html).toContain(`/assets/arenas/${env.key}.jpg`);
    }
    expect(html).toContain('Arena FX / Weather: ON');
    expect(html).toContain('Continue · Start Battle');
  });

  it('runs the 3-phase Slow-Mo KO Finisher timing curves, Recall Vortex cleanup, and Cinema Letterbox Overlay', () => {
    const actorW = {
      side: 'A',
      displayName: 'Lugia',
      pokemonId: 249,
      position: { x: 280, y: 290 },
    };
    const actorL = {
      side: 'B',
      displayName: 'Charizard',
      pokemonId: 6,
      position: { x: 720, y: 290 },
    };

    // 1. Match-End Final KO (~5.65s across 4 phases, skippable after 0.6s into smooth 0.24s exit_fade)
    let matchKo = createKoFinisherState({
      koId: 'ko-match-end',
      isMatchEnd: true,
      winner: actorW,
      loser: actorL,
      finishingMoveName: 'Psystrike',
      finishingMoveType: 'psychic',
      scoreLabel: '3 - 0',
      isPlayerWinner: true,
    });
    expect(matchKo.phase).toBe('slowmo_impact');
    expect(matchKo.timeScale).toBeCloseTo(0.02, 2);
    expect(matchKo.canSkip).toBe(false);

    // Step 0.15s -> still in hitstop freeze (0.00s - 0.22s)
    for (let i = 0; i < 3; i += 1) matchKo = advanceKoFinisherState(matchKo, 0.05);
    expect(matchKo.phase).toBe('slowmo_impact');
    expect(matchKo.timeScale).toBeCloseTo(0.02, 2);

    // Step to 0.80s -> slowmo_impact (0.14..0.30) & skip unlocked (>= 0.6s)
    for (let i = 0; i < 13; i += 1) matchKo = advanceKoFinisherState(matchKo, 0.05);
    expect(matchKo.phase).toBe('slowmo_impact');
    expect(matchKo.timeScale).toBeGreaterThanOrEqual(0.14);
    expect(matchKo.timeScale).toBeLessThanOrEqual(0.3);
    expect(matchKo.canSkip).toBe(true);

    // Step to 2.40s -> ko_recall (1.80s - 3.30s) with rising recallProgress
    for (let i = 0; i < 32; i += 1) matchKo = advanceKoFinisherState(matchKo, 0.05);
    expect(matchKo.phase).toBe('ko_recall');
    expect(matchKo.recallProgress).toBeGreaterThan(0.25);
    expect(matchKo.recallProgress).toBeLessThan(0.65);

    // Step to 4.10s -> winner_spotlight (3.30s - 5.20s) with timeScale = 1.0
    for (let i = 0; i < 34; i += 1) matchKo = advanceKoFinisherState(matchKo, 0.05);
    expect(matchKo.phase).toBe('winner_spotlight');
    expect(matchKo.timeScale).toBe(1.0);
    expect(matchKo.completed).toBe(false);

    // Step to 5.40s -> exit_fade (5.20s - 5.65s) smoothly ramping exitFadeProgress
    for (let i = 0; i < 26; i += 1) matchKo = advanceKoFinisherState(matchKo, 0.05);
    expect(matchKo.phase).toBe('exit_fade');
    expect(matchKo.exitFadeProgress).toBeGreaterThan(0.2);
    expect(matchKo.exitFadeProgress).toBeLessThan(1.0);

    // Step past 5.65s -> completed
    for (let i = 0; i < 8; i += 1) matchKo = advanceKoFinisherState(matchKo, 0.05);
    expect(matchKo.completed).toBe(true);
    expect(MATCH_END_KO_TIMING.totalDuration).toBe(5.65);

    // Quick Skip Fade test: transitions cleanly into 0.24s exit_fade and completes
    let skippedKo = createKoFinisherState({
      koId: 'ko-skip-test',
      isMatchEnd: true,
      winner: actorW,
      loser: actorL,
      isPlayerWinner: true,
    });
    skippedKo = beginKoFinisherSkipFade(skippedKo);
    expect(skippedKo.phase).toBe('exit_fade');
    expect(skippedKo.skippingOut).toBe(true);
    for (let i = 0; i < 6; i += 1) skippedKo = advanceKoFinisherState(skippedKo, 0.05);
    expect(skippedKo.completed).toBe(true);

    // 2. Mid-Squad KO (~2.2s, skippable after 0.4s, skips winner_spotlight)
    let midKo = createKoFinisherState({
      koId: 'ko-mid-squad',
      isMatchEnd: false,
      winner: actorW,
      loser: actorL,
      isPlayerWinner: true,
    });
    for (let i = 0; i < 9; i += 1) midKo = advanceKoFinisherState(midKo, 0.05); // 0.45s
    expect(midKo.phase).toBe('slowmo_impact');
    expect(midKo.canSkip).toBe(true);
    for (let i = 0; i < 31; i += 1) midKo = advanceKoFinisherState(midKo, 0.05); // 2.00s
    expect(midKo.phase).toBe('ko_recall');
    expect(midKo.cameraReturnProgress).toBeGreaterThan(0);
    for (let i = 0; i < 6; i += 1) midKo = advanceKoFinisherState(midKo, 0.05); // 2.30s
    expect(midKo.completed).toBe(true);
    expect(MID_SQUAD_KO_TIMING.totalDuration).toBe(2.2);

    // 3. Recall Vortex Shader & Environment toggle + clean reset on skip (finisher = null)
    const recallMat = createRecallVortexMaterial();
    expect(recallMat.uniforms.uProgress).toBeDefined();
    recallMat.dispose();

    const envScene = new THREE.Scene();
    const env = buildArena3DEnvironment(envScene, 'grass', getArena3DQualityConfig('low'));
    const recallStep = { ...midKo, phase: 'ko_recall', recallProgress: 0.5, completed: false };
    env.update(2.0, 0.016, true, {
      fighterA: { position: { x: 280, y: 290 }, fainted: false },
      fighterB: { position: { x: 720, y: 290 }, fainted: true },
      finisher: recallStep,
    });
    expect(env.recallVortexMesh.visible).toBe(true);

    // Passing finisher: null (skip/completion) immediately hides recall vortex & restores normal state
    env.update(2.1, 0.016, true, {
      fighterA: { position: { x: 280, y: 290 }, fainted: false },
      fighterB: { position: { x: 720, y: 290 }, fainted: false },
      finisher: null,
    });
    expect(env.recallVortexMesh.visible).toBe(false);
    env.dispose();

    // 4. Deferred mid-squad respawn deploys next healthy teammate cleanly
    const starters = getStarterPokemonRoster();
    const battleState = createArena2DBattleState({
      teamA: [{ pokemon_id: starters[0].id, pokemon: starters[0] }],
      teamB: [
        { pokemon_id: starters[1].id, pokemon: starters[1] },
        { pokemon_id: starters[2].id, pokemon: starters[2] },
      ],
      typeMatrix: MATRIX,
      seed: 'ko-defer-test',
    });
    battleState.deferRespawnOnFaint = true;
    battleState.teamB[0].fainted = true;
    battleState.teamB[0].currentHp = 0;
    battleState.pendingRespawnSide = 'B';
    expect(deployPendingArenaReplacement(battleState)).toBe(true);
    expect(battleState.activeIndexB).toBe(1);
    expect(battleState.pendingRespawnSide).toBeNull();

    // 5. Cinema Letterbox Overlay SSR (Final Hit Badge + K.O.! Stamp + Winner Banner + Exit Fade)
    const impactHtml = renderToStaticMarkup(
      createElement(Arena3DFinisherOverlay, {
        phase: 'slowmo_impact',
        isMatchEnd: true,
        canSkip: false,
        winnerName: 'Mewtwo',
        loserName: 'Charizard',
        finishingMoveName: 'Psystrike',
        finishingMoveType: 'psychic',
        isPlayerWinner: true,
        winnerSide: 'A',
      })
    );
    expect(impactHtml).toContain('FINAL HIT');
    expect(impactHtml).toContain('PSYSTRIKE');

    const koHtml = renderToStaticMarkup(
      createElement(Arena3DFinisherOverlay, {
        phase: 'ko_recall',
        isMatchEnd: true,
        canSkip: true,
        winnerName: 'Lugia',
        loserName: 'Charizard',
        isPlayerWinner: true,
        winnerSide: 'A',
        onSkip: vi.fn(),
      })
    );
    expect(koHtml).toContain('finisher-letterbox-top');
    expect(koHtml).toContain('finisher-letterbox-bottom');
    expect(koHtml).toContain('K.O.!');
    expect(koHtml).toContain('Tap / SPACE to Skip');

    const winHtml = renderToStaticMarkup(
      createElement(Arena3DFinisherOverlay, {
        phase: 'winner_spotlight',
        isMatchEnd: true,
        canSkip: true,
        winnerName: 'Lugia',
        finishingMoveName: 'Aeroblast',
        scoreLabel: '3 - 0',
        isPlayerWinner: true,
        winnerSide: 'A',
        onSkip: vi.fn(),
      })
    );
    expect(winHtml).toContain('MATCH VICTORY • CHAMPION');
    expect(winHtml).toContain('LUGIA WINS!');
    expect(winHtml).toContain('FINISH: AEROBLAST • 3 - 0');

    const rivalWinHtml = renderToStaticMarkup(
      createElement(Arena3DFinisherOverlay, {
        phase: 'winner_spotlight',
        isMatchEnd: true,
        canSkip: true,
        winnerName: 'Mewtwo',
        isPlayerWinner: false,
        winnerSide: 'B',
        onSkip: vi.fn(),
      })
    );
    expect(rivalWinHtml).toContain('DEFEAT');
    expect(rivalWinHtml).toContain('MEWTWO WINS!');

    // 6. Upgraded Championship Frosted-Glass /arena-3d/results with MVP Spotlight & AudioControls
    const resHtml = renderToStaticMarkup(
      createElement(Arena2DMatchResults, {
        report: {
          winnerSide: 'A',
          winnerName: 'Host Trainer',
          durationSeconds: 44,
          finishingBlow: {
            finishingMoveName: 'Psystrike',
            finishingMoveType: 'psychic',
            finishingDefenderName: 'Charizard',
          },
          teamA: {
            name: 'Host Trainer',
            aliveCount: 3,
            faintedCount: 0,
            totalDamage: 2450,
            criticalHits: 4,
            superEffectiveHits: 6,
            roster: [
              { slotNumber: 1, pokemonId: 150, displayName: 'Mewtwo', currentHp: 620, maxHp: 780, fainted: false, kos: 2, damageDealt: 1620 },
            ],
          },
          teamB: {
            name: 'Challenger',
            aliveCount: 0,
            faintedCount: 3,
            totalDamage: 890,
            criticalHits: 1,
            superEffectiveHits: 2,
            roster: [
              { slotNumber: 1, pokemonId: 6, displayName: 'Charizard', currentHp: 0, maxHp: 720, fainted: true, kos: 0, damageDealt: 410 },
            ],
          },
        },
        mode: 'quick',
        localSide: 'A',
        onRematch: vi.fn(),
        onReturnHome: vi.fn(),
      })
    );
    expect(resHtml).toContain('arena-3d-results-page');
    expect(resHtml).toContain('results-mvp-spotlight');
    expect(resHtml).toContain('MVP: Mewtwo');
    expect(resHtml).toContain('FINISHED: Charizard');
    expect(resHtml).toContain('MOVE: Psystrike');
    expect(resHtml).toContain('Toggle background music');
    expect(resHtml).toContain('Toggle sound effects');
  });
});
