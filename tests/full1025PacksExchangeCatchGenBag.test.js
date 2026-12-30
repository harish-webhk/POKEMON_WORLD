import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  GENERATION_RANGES,
  LEGENDARY_DEX_IDS,
  MYTHICAL_DEX_IDS,
  NATIONAL_DEX_MAX,
  computeDiscoveryWeight,
  getGenerationForDexId,
} from '../src/data/nationalDex1025.js';
import {
  POKEPACK_RARITIES,
  POKEPACKS_COOLDOWN_FACTOR,
  POKEPACKS_COOLDOWN_WINDOW,
  POKEPACKS_UNDISCOVERED_BOOST,
  rollFullCataloguePackCards,
} from '../src/pokepacks/pokepacksCatalog.js';
import {
  WONDER_RECENT_WINDOW,
  buildRotatingGtsNpcListings,
  rollWonderTradePartnerPokemon,
} from '../src/exchange/pokeexchangeEngine.js';
import {
  DESTINATIONS,
  DEFAULT_DESTINATION_ID,
} from '../src/catch/world/worldConfig.js';
import {
  createEncounterIndex,
  generateEncounters,
  habitatAffinity,
} from '../src/catch/world/habitatEngine.js';
import { computeCaptureChance } from '../src/catch/world/captureEngine.js';
import { CATCH_BALLS, CATCH_BERRIES, DEFAULT_CATCH_INVENTORY } from '../src/catch/catchEngine.js';
import CatchTrainerBagModal from '../src/components/catch/CatchTrainerBagModal.tsx';

function makeFull1025Catalog() {
  const types = [
    'grass', 'fire', 'water', 'electric', 'psychic', 'dragon', 'dark', 'steel', 'fairy',
    'ghost', 'fighting', 'ground', 'rock', 'ice', 'bug', 'poison', 'flying', 'normal',
  ];
  return Array.from({ length: NATIONAL_DEX_MAX }, (_, idx) => {
    const id = idx + 1;
    const gen = getGenerationForDexId(id).genNumber;
    const isLeg = LEGENDARY_DEX_IDS.has(id);
    const isMyth = MYTHICAL_DEX_IDS.has(id);
    return {
      id,
      species_id: id,
      name: `species-${id}`,
      display_name: `Mon${id}`,
      primary_type: types[id % types.length],
      secondary_type: id % 3 === 0 ? types[(id + 5) % types.length] : null,
      generation_id: gen,
      is_legendary: isLeg,
      is_mythical: isMyth,
      form_classification: 'standard',
      base_stat_total: isLeg || isMyth ? 640 : 320 + ((id * 29) % 240),
      hp: isLeg || isMyth ? 105 : 60 + (id % 55),
    };
  });
}

function makeSeededRng(seed = 42) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('Master IP — Full 1,025 Pool (PokéPacks & Exchange) + Gen 1–9 Catch, Back & Items-Only Bag', () => {
  const FULL_CATALOG = makeFull1025Catalog();

  it('PART 1: PokéPacks pulls across all 9 generations (#0001–#1025) with 30-pull 0.15x cooldown, 1.6x undiscovered boost, and guaranteed Rare+ wow slot', () => {
    expect(POKEPACKS_COOLDOWN_WINDOW).toBe(30);
    expect(POKEPACKS_COOLDOWN_FACTOR).toBe(0.15);
    expect(POKEPACKS_UNDISCOVERED_BOOST).toBe(1.6);

    const wRecent = computeDiscoveryWeight(25, {
      recentIds: [25, 6, 150],
      cooldownWindow: 30,
      cooldownFactor: 0.15,
      discoveredIds: new Set([25]),
      undiscoveredBoost: 1.6,
    });
    const wFreshUndiscovered = computeDiscoveryWeight(998, {
      recentIds: [25, 6, 150],
      cooldownWindow: 30,
      cooldownFactor: 0.15,
      discoveredIds: new Set([25]),
      undiscoveredBoost: 1.6,
    });
    expect(wRecent).toBeCloseTo(0.15, 4);
    expect(wFreshUndiscovered).toBeCloseTo(1.6, 4);

    const rng = makeSeededRng(1025);
    const seenGens = new Set();
    const recentIds = [];
    const discovered = new Set([1, 4, 7, 25]);

    for (let packNum = 0; packNum < 10; packNum += 1) {
      const cards = rollFullCataloguePackCards({
        packSlug: packNum % 2 === 0 ? 'legendary-clash' : 'kanto-classics',
        catalog: FULL_CATALOG,
        recentIds,
        discoveredIds: discovered,
        rng,
      });
      expect(cards).toHaveLength(5);
      // Guaranteed at least one standout Rare+ wow slot per pack
      const hasStandout = cards.some((c) => (POKEPACK_RARITIES[c.rarity]?.rank || 1) >= 3);
      expect(hasStandout).toBe(true);
      for (const c of cards) {
        expect(c.pokemon_id).toBeGreaterThanOrEqual(1);
        expect(c.pokemon_id).toBeLessThanOrEqual(1025);
        seenGens.add(getGenerationForDexId(c.pokemon_id).genNumber);
        recentIds.unshift(c.pokemon_id);
      }
    }
    // Opening 10 packs must span across most/all 9 generations
    expect(seenGens.size).toBeGreaterThanOrEqual(7);
  });

  it('PART 2: PokéExchange Wonder Trade & rotating GTS NPC listings draw across all 9 generations (#0001–#1025) with 25-pull anti-repeat window', () => {
    expect(WONDER_RECENT_WINDOW).toBe(25);
    const rng = makeSeededRng(2026);
    const recent = [];
    const wonderGens = new Set();

    for (let i = 0; i < 15; i += 1) {
      const rolled = rollWonderTradePartnerPokemon(25, rng, {
        catalog: FULL_CATALOG,
        recentIds: recent,
      });
      expect(rolled.pokemon.species_id).toBeGreaterThanOrEqual(1);
      expect(rolled.pokemon.species_id).toBeLessThanOrEqual(1025);
      expect(rolled.pokemon.species_id).not.toBe(25);
      wonderGens.add(getGenerationForDexId(rolled.pokemon.species_id).genNumber);
      recent.unshift(rolled.pokemon.species_id);
    }
    expect(wonderGens.size).toBeGreaterThanOrEqual(6);

    const gtsWindowA = buildRotatingGtsNpcListings({
      catalog: FULL_CATALOG,
      count: 12,
      windowSlot: 100,
    });
    const gtsWindowB = buildRotatingGtsNpcListings({
      catalog: FULL_CATALOG,
      count: 12,
      windowSlot: 101,
    });
    expect(gtsWindowA).toHaveLength(12);
    const gtsGens = new Set(
      gtsWindowA.map((l) => getGenerationForDexId(l.offered_snapshot.species_id).genNumber)
    );
    expect(gtsGens.size).toBeGreaterThanOrEqual(7);
    // Different time windows rotate to fresh species
    const idsA = new Set(gtsWindowA.map((l) => l.offered_snapshot.species_id));
    const idsB = new Set(gtsWindowB.map((l) => l.offered_snapshot.species_id));
    const diffCount = [...idsB].filter((id) => !idsA.has(id)).length;
    expect(diffCount).toBeGreaterThanOrEqual(5);
  });

  it('PART 3: PokéCatch replaces 10 habitats with strict ordered Gen 1–9, zero cross-gen leakage, and uncaught-first progression', () => {
    expect(DESTINATIONS).toHaveLength(9);
    expect(DEFAULT_DESTINATION_ID).toBe('gen-1');
    expect(DESTINATIONS.map((d) => d.id)).toEqual([
      'gen-1', 'gen-2', 'gen-3', 'gen-4', 'gen-5', 'gen-6', 'gen-7', 'gen-8', 'gen-9',
    ]);
    expect(DESTINATIONS.map((d) => [d.minDex, d.maxDex])).toEqual(
      GENERATION_RANGES.map((g) => [g.minDex, g.maxDex])
    );

    const index = createEncounterIndex(FULL_CATALOG);
    const rng = makeSeededRng(999);

    // Gen 1 must ONLY spawn #0001–#0151
    const gen1Encounters = generateEncounters(
      index,
      { destinationId: 'gen-1', season: 'spring', weather: 'sunny', timeSlot: 'afternoon' },
      10,
      { rng, caughtSpeciesIds: new Set() }
    );
    expect(gen1Encounters.length).toBe(10);
    for (const e of gen1Encounters) {
      expect(e.species_id).toBeGreaterThanOrEqual(1);
      expect(e.species_id).toBeLessThanOrEqual(151);
    }

    // Gen 9 must ONLY spawn #0906–#1025
    const gen9Encounters = generateEncounters(
      index,
      { destinationId: 'gen-9', season: 'summer', weather: 'windy', timeSlot: 'morning' },
      10,
      { rng, caughtSpeciesIds: new Set() }
    );
    expect(gen9Encounters.length).toBe(10);
    for (const e of gen9Encounters) {
      expect(e.species_id).toBeGreaterThanOrEqual(906);
      expect(e.species_id).toBeLessThanOrEqual(1025);
    }

    // Cross-gen affinity check: Gen 9 species (#1007 Koraidon) MUST have 0 affinity in Gen 1
    expect(habitatAffinity('gen-1', { id: 1007, species_id: 1007, primary_type: 'fighting' })).toBe(0);

    // Uncaught prioritization: if 146 of 151 Gen 1 species are caught, ALL 5 encounters MUST be the remaining 5 uncaught!
    const almostFullGen1Caught = new Set();
    for (let id = 1; id <= 146; id += 1) almostFullGen1Caught.add(id);
    const prioritized = generateEncounters(
      index,
      { destinationId: 'gen-1', season: 'autumn', weather: 'rain', timeSlot: 'evening' },
      5,
      { rng, caughtSpeciesIds: almostFullGen1Caught }
    );
    expect(prioritized).toHaveLength(5);
    const uncaughtReturned = prioritized.map((e) => e.species_id).sort((a, b) => a - b);
    expect(uncaughtReturned).toEqual([147, 148, 149, 150, 151]);

    const sumTotals = DESTINATIONS.reduce((sum, d) => sum + Number(d.totalSpecies || 0), 0);
    expect(sumTotals).toBe(1025);

    const hubSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/catch/CatchWorldHub.jsx'),
      'utf8'
    );
    expect(hubSrc).toContain('9 GENERATIONS');
    expect(hubSrc).toContain('GENERATION EXPEDITIONS');
    expect(hubSrc).toContain('EXPLORE KANTO');
    expect(hubSrc).toContain('EXPLORE PALDEA');
    expect(hubSrc).not.toContain('10 HABITATS');
    expect(hubSrc).not.toContain('verdant-forest');
  });

  it('PART 4: Catching field has ← Back button and adorable Items-Only Bag (Poké Balls & Berries ONLY, zero Pokémon)', () => {
    expect(CATCH_BALLS.map((b) => b.id)).toEqual(
      expect.arrayContaining(['poke-ball', 'great-ball', 'ultra-ball', 'quick-ball', 'dusk-ball', 'premier-ball', 'master-ball'])
    );
    expect(CATCH_BERRIES.map((b) => b.id)).toEqual(
      expect.arrayContaining(['razz-berry', 'nanab-berry', 'pinap-berry', 'golden-razz-berry', 'silver-pinap-berry'])
    );
    // Master Ball guarantees 100% catch rate
    expect(computeCaptureChance({ rarity: 'mythical', ballId: 'master-ball' })).toBe(1.0);

    const bagHtml = renderToStaticMarkup(
      React.createElement(CatchTrainerBagModal, {
        open: true,
        onClose: () => {},
        inventory: DEFAULT_CATCH_INVENTORY,
        selectedBallId: 'poke-ball',
        activeBerryId: null,
        inActiveEncounter: true,
        onSelectBall: () => {},
        onUseBerry: () => {},
        onRestockItems: () => {},
        onVisitMyPokemon: () => {},
      })
    );
    expect(bagHtml).toContain("TRAINER&#x27;S BAG");
    expect(bagHtml).toContain('Poké Balls');
    expect(bagHtml).toContain('Berries &amp; Fruits');
    expect(bagHtml).toContain('Master Ball');
    expect(bagHtml).toContain('Looking for your Pokémon? They live in your');
    expect(bagHtml).toContain('My Pokémon Squad');
    // Strictly items-only — no Pokémon cards or sprites inside Bag
    expect(bagHtml).not.toContain('official-artwork');

    const catchPageSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/pages/PokemonCatch.tsx'),
      'utf8'
    );
    expect(catchPageSrc).toContain('data-testid="catch-field-back-btn"');
    expect(catchPageSrc).toContain('data-testid="catch-field-bag-btn"');
    expect(catchPageSrc).toContain('<CatchTrainerBagModal');
    // Guard against Temporal Dead Zone regression on clearPendingTimers
    expect(catchPageSrc.indexOf('const clearPendingTimers')).toBeLessThan(
      catchPageSrc.indexOf('const handleExitFieldToGenerations')
    );
  });
});
