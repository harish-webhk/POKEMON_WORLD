import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/services/supabaseClient.js', () => ({
  isSupabaseConfigured: () => false,
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: null }, error: null })),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: () => {} } } })),
    },
  },
}));

const { createDefaultCharacterConfig } = await import('../src/character/characterValidation.js');
const { disposeThreeHierarchy } = await import('../src/three/materialHelpers.js');
const { buildHolographicFallbackPartner } = await import('../src/three/pokemon3dBuilders.js');
const { resolveManifestGlbPath, resolvePartnerPokemonMeta } = await import(
  '../src/three/pokemon3dRegistry.js'
);
const {
  SHOWCASE_LIGHTING_PRESET,
  applyResponsiveShowcaseCamera,
  buildShowcaseEnvironment,
  buildShowcaseLighting,
} = await import('../src/three/showcaseEnvironment.js');
const { VRM_TRAINER_URLS, resolveVrmTrainerAsset } = await import(
  '../src/three/vrmTrainerLoader.js'
);
const { default: TrainerPartner3DShowcase, supportsWebGL } = await import(
  '../src/components/showcase/TrainerPartner3DShowcase.jsx'
);

describe('Pokémon Legends High-Detail VRM & GLB 3D Showcase', () => {
  it('resolves verified Draco GLB models across starters, Megas, Legendaries, Arceus, and arbitrary Pokédex entries', () => {
    const raichu = resolvePartnerPokemonMeta({ avatarKey: 'raichu' });
    expect(raichu.displayName).toBe('Raichu');
    expect(raichu.hasVerifiedGlb).toBe(true);
    expect(raichu.manifestPath).toBe('regular/26.glb');
    expect(raichu.targetHeight).toBeCloseTo(0.94, 2);

    const charizardX = resolvePartnerPokemonMeta({ avatarKey: 'charizard-mega-x' });
    expect(charizardX.hasVerifiedGlb).toBe(true);
    expect(charizardX.manifestPath).toBe('x/6.glb');

    const arceus = resolvePartnerPokemonMeta({ avatarKey: 'arceus' });
    expect(arceus.hasVerifiedGlb).toBe(true);
    expect(arceus.manifestPath).toBe('regular/493.glb');

    const snorlax = resolvePartnerPokemonMeta({
      avatarKey: 'snorlax',
      collection: [{ name: 'snorlax', display_name: 'Snorlax', pokemon_id: 143, primary_type: 'normal' }],
    });
    expect(snorlax.displayName).toBe('Snorlax');
    expect(snorlax.hasVerifiedGlb).toBe(true);
    expect(snorlax.manifestPath).toBe('regular/143.glb');

    expect(resolveManifestGlbPath('unknown-missing-mon', 99999)).toBeNull();

    const shinyRaichu = resolvePartnerPokemonMeta({
      avatarKey: 'raichu',
      isShiny: true,
    });
    expect(shinyRaichu.isShiny).toBe(true);
    expect(shinyRaichu.shinyGlbUrl).toContain('/shiny/26.glb');

    const emptyPartner = resolvePartnerPokemonMeta({ avatarKey: '' });
    expect(emptyPartner.hasEquippedPartner).toBe(false);
    expect(emptyPartner.displayName).toBe('No Pokémon Equipped');
  });

  it('resolves Male & Female rigged anime VRM trainer assets cleanly from saved customization', () => {
    const maleAsset = resolveVrmTrainerAsset({
      ...createDefaultCharacterConfig('male'),
      hairColor: 'red',
      outerwearColor: 'cobalt',
    });
    expect(maleAsset.variant).toBe('male');
    expect(maleAsset.url).toBe(VRM_TRAINER_URLS.male);
    expect(maleAsset.config.hairColor).toBe('red');

    const femaleSport = resolveVrmTrainerAsset({
      ...createDefaultCharacterConfig('female'),
      outerwear: 'open_jacket',
      shoes: 'cyber_hitops',
    });
    expect(femaleSport.variant).toBe('female_sport');
    expect(femaleSport.url).toBe(VRM_TRAINER_URLS.female_sport);

    const femaleCasual = resolveVrmTrainerAsset({
      ...createDefaultCharacterConfig('female'),
      outerwear: 'long_coat',
      shoes: 'boots',
    });
    expect(femaleCasual.variant).toBe('female_casual');
    expect(femaleCasual.url).toBe(VRM_TRAINER_URLS.female_casual);
  });

  it('builds grounded Holographic Artwork Pedestal fallback cleanly for unmapped species', () => {
    const holoFallback = buildHolographicFallbackPartner({
      artworkUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/143.png',
      accentHex: '#20E6F0',
      targetHeight: 1.2,
    });
    expect(holoFallback.isTrue3DModel).toBe(false);
    expect(holoFallback.modelKind).toBe('hologram-fallback');
    holoFallback.update(1.5, 0.016, false);
    disposeThreeHierarchy(holoFallback.group);
  });

  it('constructs cinematic three-point lighting, colosseum architecture, metallic platform, and responsive framing', () => {
    const scene = new THREE.Scene();
    const lights = buildShowcaseLighting(scene, { highQualityShadows: true });
    expect(lights.children.length).toBeGreaterThanOrEqual(5);
    expect(SHOWCASE_LIGHTING_PRESET.key.intensity).toBeGreaterThan(SHOWCASE_LIGHTING_PRESET.fill.intensity);

    const env = buildShowcaseEnvironment(scene, { particleCount: 24 });
    expect(env.group.getObjectByName('arena_sky_dome')).toBeTruthy();
    expect(env.group.getObjectByName('arena_colosseum_backdrop')).toBeTruthy();
    env.update(1.2, 0.016, false);
    env.update(2.0, 0.016, true);

    const cam = new THREE.PerspectiveCamera(32, 1.6, 0.1, 40);
    applyResponsiveShowcaseCamera(cam, 1280, 600);
    expect(cam.fov).toBe(32);
    expect(cam.position.z).toBeCloseTo(3.35, 2);

    applyResponsiveShowcaseCamera(cam, 375, 420);
    expect(cam.fov).toBe(38);
    expect(cam.position.z).toBeGreaterThan(4.0);

    disposeThreeHierarchy(scene);
  });

  it('renders layered 2D fallback gracefully when WebGL is unavailable and integrates lazily into ProfilePage', () => {
    expect(supportsWebGL()).toBe(false);

    const html = renderToStaticMarkup(
      createElement(TrainerPartner3DShowcase, {
        characterConfig: createDefaultCharacterConfig('female'),
        avatarKey: 'charizard',
        trainerDisplayName: 'Aria_V',
        trainerUsername: 'aria_v',
        trainerCode: 'PKL-4821',
        trainerLevel: 24,
        rankTitle: 'Ace Tactician',
        onOpenCharacterCreator: () => {},
        onForceFallbackTest: true,
      })
    );

    expect(html).toContain('trainer-partner-3d-showcase');
    expect(html).toContain('showcase-webgl-fallback');
    expect(html).toContain('2D Layered Fallback (WebGL Unavailable)');
    expect(html).toContain('Aria_V');
    expect(html).toContain('@aria_v');
    expect(html).toContain('Charizard');
    expect(html).toContain('#0006');
    expect(html).toContain('Customize Character');

    const profileSrc = readFileSync(resolve('src/pages/ProfilePage.jsx'), 'utf8');
    expect(profileSrc).toContain('TrainerPartner3DShowcase');
    expect(profileSrc).toContain('lazy(');
  });
});
