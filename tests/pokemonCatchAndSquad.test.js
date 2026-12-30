import fs from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  EXPEDITION_BIOMES,
  computeCatchProbability,
  computeCatchRewards,
  evaluateThrowAccuracy,
  generateWildEncounter,
} from '../src/catch/catchEngine.js';
import {
  AR_SPAWN_MAX_RADIUS_M,
  AR_SPAWN_MIN_RADIUS_M,
  computeDistanceMeters,
  normalizeAngleDelta,
  offsetCoordinates,
  spawnNearbyPokemon,
} from '../src/catch/arRadarSpawner.js';
import { ESPORTS_SIDEBAR_ITEMS } from '../src/components/EsportsSidebar.jsx';
import { buildPathForRoute, parseHashRoute } from '../src/utils/routing.js';

vi.mock('../src/services/supabaseClient.js', () => ({
  isSupabaseConfigured: () => false,
  supabase: null,
}));

const { AuthProvider } = await import('../src/hooks/useAuth.jsx');
const { ProgressionProvider } = await import('../src/hooks/useProgression.jsx');
const { PokemonStorageProvider } = await import('../src/hooks/usePokemonStorage.jsx');
const { default: SquadStoragePage } = await import('../src/pages/SquadStoragePage.jsx');
const { default: PokemonCatch } = await import('../src/pages/PokemonCatch.tsx');

describe('Pokémon Catch 3D Expedition & Unified Squad Storage', () => {
  it('defines all 4 switchable biomes with valid extracted preview artworks and encounter tables', () => {
    expect(EXPEDITION_BIOMES).toHaveLength(4);
    const ids = EXPEDITION_BIOMES.map((b) => b.id);
    expect(ids).toEqual([
      'viridian-meadow',
      'cerulean-coast',
      'mount-ember',
      'frostpeak-cavern',
    ]);

    for (const biome of EXPEDITION_BIOMES) {
      const diskPath = path.resolve(process.cwd(), 'public', biome.previewImage.replace(/^\//, ''));
      expect(fs.existsSync(diskPath)).toBe(true);
      const enc = generateWildEncounter(biome.id);
      expect(enc.biomeId).toBe(biome.id);
      expect(enc.cp).toBeGreaterThan(0);
      expect(enc.artwork_url).toContain('official-artwork');
    }
  });

  it('computes throw accuracy multipliers, catch probabilities, and capture rewards accurately', () => {
    expect(evaluateThrowAccuracy(0.3).tier).toBe('excellent');
    expect(evaluateThrowAccuracy(0.55).tier).toBe('great');
    expect(evaluateThrowAccuracy(0.8).tier).toBe('nice');

    const pokeChance = computeCatchProbability({
      baseRate: 0.35,
      ballId: 'poke-ball',
      activeBerryId: null,
      throwMultiplier: 1.0,
    });
    const ultraRazzExcellent = computeCatchProbability({
      baseRate: 0.35,
      ballId: 'ultra-ball',
      activeBerryId: 'razz-berry',
      throwMultiplier: 1.6,
    });
    expect(ultraRazzExcellent).toBeGreaterThan(pokeChance);
    expect(ultraRazzExcellent).toBeLessThanOrEqual(0.97);

    const enc = generateWildEncounter('viridian-meadow', 25);
    const rewards = computeCatchRewards(enc, evaluateThrowAccuracy(0.5), true);
    expect(rewards.totalXp).toBeGreaterThan(150);
    expect(rewards.coins).toBeGreaterThan(80);
    expect(rewards.isNewSpecies).toBe(true);
  });

  it('renders SquadStoragePage cleanly via SSR and wires /catch, /squad routes, sidebar, and Migration 039', () => {
    expect(parseHashRoute('/catch').route).toBe('catch');
    expect(buildPathForRoute('catch')).toBe('/catch');
    expect(parseHashRoute('/squad').route).toBe('squad');
    expect(buildPathForRoute('squad')).toBe('/squad');

    expect(ESPORTS_SIDEBAR_ITEMS.some((i) => i.id === 'catch')).toBe(true);
    expect(ESPORTS_SIDEBAR_ITEMS.some((i) => i.id === 'squad')).toBe(true);

    const html = renderToStaticMarkup(
      createElement(
        AuthProvider,
        null,
        createElement(
          ProgressionProvider,
          null,
          createElement(
            PokemonStorageProvider,
            null,
            createElement(SquadStoragePage, { onNavigate: () => {} })
          )
        )
      )
    );

    expect(html).toContain('My Pokémon Squad &amp; Storage');
    expect(html).toContain('ACTIVE SQUAD');
    expect(html).toContain('POKÉBOX / CAUGHT STORAGE');
    expect(html).toContain('Inspect Details');
    expect(html).toContain('Deploy in Arena 3D');
    expect(html).toContain('Select for Fusion');
    expect(html).toContain('Remove from Squad');

    const sqlPath = path.resolve(
      process.cwd(),
      'supabase/migrations/039_pokemon_catch_and_squad_storage.sql'
    );
    expect(fs.existsSync(sqlPath)).toBe(true);
    const sql = fs.readFileSync(sqlPath, 'utf8');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.caught_pokemon');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.fused_pokemon');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.trainer_catch_inventory');
  });

  it('spawns 4–6 GPS-anchored Real-World AR Pokémon within 20m–150m and renders PokemonCatch.tsx cleanly', () => {
    const spawns = spawnNearbyPokemon(37.7749, -122.4194);
    expect(spawns.length).toBeGreaterThanOrEqual(4);
    expect(spawns.length).toBeLessThanOrEqual(6);

    for (const sp of spawns) {
      expect(sp.distanceMeters).toBeGreaterThanOrEqual(AR_SPAWN_MIN_RADIUS_M);
      expect(sp.distanceMeters).toBeLessThanOrEqual(AR_SPAWN_MAX_RADIUS_M);
      expect(sp.bearingDeg).toBeGreaterThanOrEqual(0);
      expect(sp.bearingDeg).toBeLessThanOrEqual(360);
      expect(sp.caught_biome).toBe('Real-World AR');
      expect(['common', 'rare', 'epic', 'legendary']).toContain(sp.rarity);
    }

    const shifted = offsetCoordinates(37.7749, -122.4194, 50, 90);
    const measured = computeDistanceMeters(37.7749, -122.4194, shifted.lat, shifted.lng);
    expect(measured).toBeGreaterThan(48);
    expect(measured).toBeLessThan(52);

    expect(normalizeAngleDelta(10, 350)).toBe(20);
    expect(normalizeAngleDelta(350, 10)).toBe(-20);

    const arHtml = renderToStaticMarkup(
      createElement(
        AuthProvider,
        null,
        createElement(
          ProgressionProvider,
          null,
          createElement(
            PokemonStorageProvider,
            null,
            createElement(PokemonCatch, { onNavigate: () => {} })
          )
        )
      )
    );
    expect(arHtml).toContain('POKÉCATCH');
    expect(arHtml).toContain('10 HABITATS');
    expect(arHtml).toContain('Verdant Forest');
    expect(arHtml).toContain('Research Missions');
    expect(arHtml).toContain('Exploration Journal');
  });
});
