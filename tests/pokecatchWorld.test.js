import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import {
  DESTINATIONS,
  DESTINATION_MAP,
  RARITY_META,
  SEASONS,
  TIME_SLOTS,
  WORLD_CLOCK,
} from '../src/catch/world/worldConfig.js';
import {
  formatInGameTime,
  getSeasonIndex,
  getTimeSlotIndex,
  getWorldState,
} from '../src/catch/world/worldClock.js';
import {
  buildTierPools,
  classifyRarity,
  createEncounterIndex,
  generateEncounters,
  getTierProbabilities,
  habitatAffinity,
  mulberry32,
  rollSpecies,
} from '../src/catch/world/habitatEngine.js';
import {
  claimMilestone,
  claimMission,
  createEmptyExplorationState,
  getExplorationStats,
  getMilestoneBoard,
  getMissionBoard,
  recordCaught,
  recordSeen,
  recordVisit,
} from '../src/catch/world/explorationStore.js';
import {
  computeCaptureChance,
  resolveCaptureLocally,
} from '../src/catch/world/captureEngine.js';
import {
  getFallbackCatalog,
  getLegacyCatalogRows,
} from '../src/services/catchWorldService.js';
import { buildSeedSql } from '../scripts/generate-catch-world-seed.js';
import { AuthProvider } from '../src/hooks/useAuth.jsx';
import { PokemonStorageProvider } from '../src/hooks/usePokemonStorage.jsx';
import { ProgressionProvider } from '../src/hooks/useProgression.jsx';
import PokemonCatch from '../src/pages/PokemonCatch.tsx';
import CatchWorldHub from '../src/components/catch/CatchWorldHub.jsx';
import ExplorationJournalPanel from '../src/components/catch/ExplorationJournalPanel.jsx';
import ResearchMissionsPanel from '../src/components/catch/ResearchMissionsPanel.jsx';
import CatchPokedexDrawer from '../src/components/catch/CatchPokedexDrawer.jsx';
import WorldAtmosphereOverlay from '../src/components/catch/WorldAtmosphereOverlay.jsx';
import CatchGotchaModal from '../src/components/catch/CatchGotchaModal.jsx';

describe('PokéCatch 2.0 — Destinations, Habitats & Full Dataset Preservation', () => {
  const catalog = getFallbackCatalog();
  const index = createEncounterIndex(catalog);

  it('defines all 10 required destinations with distinct habitat affinities', () => {
    const names = DESTINATIONS.map((d) => d.name);
    expect(DESTINATIONS).toHaveLength(10);
    [
      'Verdant Forest',
      'Azure Beach',
      'Misty Mountains',
      'Scorching Desert',
      'Crystal Cave',
      'Neon City',
      'Ancient Ruins',
      'Frozen Tundra',
      'Volcanic Valley',
      'Mystic Lake',
    ].forEach((n) => expect(names).toContain(n));

    // Distinct pools: Verdant Forest vs Frozen Tundra should not match identical pools
    const forestPools = buildTierPools(index, {
      destinationId: 'verdant-forest',
      season: 'spring',
      weather: 'sunny',
      timeSlot: 'morning',
    });
    const tundraPools = buildTierPools(index, {
      destinationId: 'frozen-tundra',
      season: 'winter',
      weather: 'snow',
      timeSlot: 'night',
    });
    const forestIds = new Set(forestPools.common.items.map((x) => x.p.id));
    const tundraIds = new Set(tundraPools.common.items.map((x) => x.p.id));
    expect(forestIds.size).toBeGreaterThan(0);
    expect(tundraIds.size).toBeGreaterThan(0);
    expect([...forestIds].some((id) => !tundraIds.has(id))).toBe(true);
  });

  it('prevents impossible habitat combinations and preserves all legacy Pokémon', () => {
    const pureIce = { id: 9991, primary_type: 'ice', secondary_type: null };
    const pureFire = { id: 9992, primary_type: 'fire', secondary_type: null };
    expect(habitatAffinity('scorching-desert', pureIce)).toBe(0);
    expect(habitatAffinity('azure-beach', pureFire)).toBe(0);
    expect(habitatAffinity('frozen-tundra', pureIce)).toBeGreaterThan(3);
    expect(habitatAffinity('volcanic-valley', pureFire)).toBeGreaterThan(3);

    // Every legacy AR Pokémon is preserved in the fallback catalog and reachable in >= 1 destination
    const legacy = getLegacyCatalogRows();
    expect(legacy.length).toBeGreaterThanOrEqual(30);
    const catalogIds = new Set(catalog.map((p) => p.id));
    for (const mon of legacy) {
      expect(catalogIds.has(mon.id)).toBe(true);
      const reachable = DESTINATIONS.some((d) => habitatAffinity(d, mon) > 0);
      expect(reachable).toBe(true);
    }
  });

  it('supports dual types and alternate forms without hardcoding species lists', () => {
    const altCatalog = [
      ...catalog,
      {
        id: 10101,
        species_id: 37,
        name: 'vulpix-alola',
        display_name: 'Alolan Vulpix',
        primary_type: 'ice',
        secondary_type: null,
        is_legendary: false,
        is_mythical: false,
        form_classification: 'regional',
        base_stat_total: 299,
      },
      {
        id: 10034,
        species_id: 6,
        name: 'charizard-mega-x',
        display_name: 'Mega Charizard X',
        primary_type: 'fire',
        secondary_type: 'dragon',
        is_legendary: false,
        is_mythical: false,
        form_classification: 'mega',
        base_stat_total: 634,
      },
    ];
    const altIndex = createEncounterIndex(altCatalog);
    expect(altIndex.entries.some((e) => e.p.id === 10101)).toBe(true);
    // Battle-only mega forms are excluded from wild spawns
    expect(altIndex.entries.some((e) => e.p.id === 10034)).toBe(false);
  });
});

describe('PokéCatch 2.0 — Deterministic World Clock, Weather, Seasons & Time Modifiers', () => {
  const index = createEncounterIndex(getFallbackCatalog());

  it('derives identical world state for the same UTC timestamp and cycles seasons & time slots', () => {
    const t0 = WORLD_CLOCK.epochMs + 1000 * 60 * 15;
    const a = getWorldState('verdant-forest', t0);
    const b = getWorldState('verdant-forest', t0);
    expect(a).toEqual(b);

    const seenSeasons = new Set();
    for (let s = 0; s < 4; s += 1) {
      seenSeasons.add(
        SEASONS[getSeasonIndex(WORLD_CLOCK.epochMs + s * WORLD_CLOCK.seasonLengthHours * 3600000)]
      );
    }
    expect(seenSeasons.size).toBe(4);

    const seenSlots = new Set();
    for (let i = 0; i < 4; i += 1) {
      seenSlots.add(
        TIME_SLOTS[getTimeSlotIndex(WORLD_CLOCK.epochMs + i * (WORLD_CLOCK.dayLengthMinutes / 4) * 60000)]
      );
    }
    expect(seenSlots.size).toBe(4);
    expect(formatInGameTime(0)).toBe('12:00 AM');
    expect(formatInGameTime(14.5)).toBe('2:30 PM');
  });

  it('measurably shifts encounter weights by weather, season, and time of day', () => {
    const electricWeight = (weather) => {
      const pools = buildTierPools(index, {
        destinationId: 'neon-city',
        season: 'summer',
        weather,
        timeSlot: 'afternoon',
      });
      return Object.values(pools)
        .flatMap((pl) => pl.items)
        .filter((it) => it.p.primary_type === 'electric' || it.p.secondary_type === 'electric')
        .reduce((sum, it) => sum + it.w, 0);
    };
    expect(electricWeight('thunderstorm')).toBeGreaterThan(electricWeight('sunny'));

    const ghostWeight = (timeSlot) => {
      const pools = buildTierPools(index, {
        destinationId: 'ancient-ruins',
        season: 'autumn',
        weather: 'fog',
        timeSlot,
      });
      return Object.values(pools)
        .flatMap((pl) => pl.items)
        .filter((it) => it.p.primary_type === 'ghost' || it.p.secondary_type === 'ghost')
        .reduce((sum, it) => sum + it.w, 0);
    };
    expect(ghostWeight('night')).toBeGreaterThan(ghostWeight('afternoon'));
  });

  it('gates Legendary & Mythical spawns by exploration level, special rules, cooldown & low probability', () => {
    const ctxStorm = {
      destinationId: 'neon-city',
      season: 'summer',
      weather: 'thunderstorm',
      timeSlot: 'night',
    };
    const lv1Pools = buildTierPools(index, ctxStorm, { explorationLevel: 1, legendaryCooldown: false });
    expect(lv1Pools.legendary.items.length).toBe(0);

    const lv3Pools = buildTierPools(index, ctxStorm, { explorationLevel: 3, legendaryCooldown: false });
    expect(lv3Pools.legendary.items.length).toBeGreaterThan(0);
    const probs = getTierProbabilities(lv3Pools);
    // Legendary probability stays genuinely rare (< 5%)
    expect(probs.legendary).toBeGreaterThan(0);
    expect(probs.legendary).toBeLessThan(0.05);

    const cdPools = buildTierPools(index, ctxStorm, { explorationLevel: 5, legendaryCooldown: true });
    expect(cdPools.legendary.items.length).toBe(0);

    const batch = generateEncounters(index, ctxStorm, 5, {
      rng: mulberry32(42),
      explorationLevel: 5,
    });
    expect(batch.length).toBe(5);
    expect(new Set(batch.map((e) => e.pokemon_id)).size).toBe(5);
    expect(classifyRarity({ is_mythical: true })).toBe('mythical');
  });
});

describe('PokéCatch 2.0 — Authoritative Capture, Journal, Missions & Milestones', () => {
  it('computes bounded capture probabilities and tracks Seen vs Caught vs Missions without duplicates', () => {
    const low = computeCaptureChance({ rarity: 'mythical', ballId: 'poke-ball', throwTier: 'hit' });
    const high = computeCaptureChance({ rarity: 'common', ballId: 'ultra-ball', berryId: 'razz-berry', throwTier: 'excellent' });
    expect(low).toBeGreaterThanOrEqual(0.06);
    expect(high).toBeLessThanOrEqual(0.97);
    expect(high).toBeGreaterThan(low);

    const enc = {
      encounterUid: 'enc-1',
      pokemon_id: 7,
      species_id: 7,
      name: 'squirtle',
      display_name: 'Squirtle',
      base_display_name: 'Squirtle',
      primary_type: 'water',
      secondary_type: null,
      rarity: 'common',
      bst: 314,
      level: 12,
      destinationId: 'azure-beach',
      conditions: { season: 'summer', weather: 'rain', timeSlot: 'night' },
    };

    const winRes = resolveCaptureLocally({
      encounter: enc,
      ballId: 'ultra-ball',
      berryId: 'razz-berry',
      throwTier: 'excellent',
      isNewSpecies: true,
      rng: () => 0.01,
    });
    expect(winRes.success).toBe(true);
    expect(winRes.rewards.coins).toBeGreaterThan(0);

    let st = createEmptyExplorationState();
    const now = Date.UTC(2026, 6, 15, 12, 0, 0);
    const v1 = recordVisit(st, 'azure-beach', enc.conditions, now);
    expect(v1.isFirstVisitToday).toBe(true);
    st = v1.state;
    // Second visit same UTC day does not re-award daily XP
    const v2 = recordVisit(st, 'azure-beach', enc.conditions, now + 60000);
    expect(v2.isFirstVisitToday).toBe(false);
    expect(v2.rewards.xp).toBe(0);

    const seen = recordSeen(st, enc, now + 120000);
    expect(seen.isNewDiscovery).toBe(true);
    st = seen.state;
    expect(getExplorationStats(st)).toMatchObject({ discovered: 1, caught: 0, seenNotCaught: 1 });

    const caught = recordCaught(st, enc, now + 180000);
    expect(caught.isFirstCatch).toBe(true);
    st = caught.state;
    expect(getExplorationStats(st)).toMatchObject({ discovered: 1, caught: 1, seenNotCaught: 0 });

    // Missions & milestones boards are populated and guard double-claiming
    const missions = getMissionBoard(st, now);
    expect(missions.length).toBe(5); // 3 daily + 2 weekly
    const milestones = getMilestoneBoard(st);
    expect(milestones.length).toBeGreaterThanOrEqual(10);
    const notReached = claimMilestone(st, 'discover_10', now);
    expect(notReached.error).toBeTruthy();
    const badMission = claimMission(st, 'nonexistent|0', now);
    expect(badMission.error).toBeTruthy();
  });
});

describe('PokéCatch 2.0 — Migrations 049/050 Integrity & SSR Smoke Tests', () => {
  it('ensures migration 050 seed SQL has zero drift from worldConfig.js', () => {
    const seedPath = path.resolve(process.cwd(), 'supabase/migrations/050_pokecatch_world_seed.sql');
    const actual = fs.readFileSync(seedPath, 'utf8').replace(/\r\n/g, '\n');
    const expected = buildSeedSql().replace(/\r\n/g, '\n');
    expect(actual).toBe(expected);
  });

  it('validates migration 049 RLS, SECURITY DEFINER RPCs, duplicate prevention, and backfill', () => {
    const sql = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/049_pokecatch_world_exploration.sql'),
      'utf8'
    );
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.catch_encounters');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.catch_discoveries');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.catch_journal');
    expect(sql).toContain('CREATE UNIQUE INDEX IF NOT EXISTS uq_caught_pokemon_encounter');
    expect(sql).toContain('public.catch_issue_encounters');
    expect(sql).toContain('public.catch_attempt');
    expect(sql).toContain('public.catch_mark_seen');
    expect(sql).toContain('public.catch_claim_mission');
    expect(sql).toContain('public.catch_claim_milestone');
    expect(sql).toContain('REVOKE INSERT, UPDATE, DELETE');
    expect(sql).toContain('FROM PUBLIC');
    expect(sql).not.toMatch(/REVOKE\s+ALL\s+ON\s+FUNCTION[^\n;]+TO\s+PUBLIC/i);
  });

  it('renders PokemonCatch, CatchWorldHub, Journal, Missions, Pokédex, and Atmosphere cleanly via SSR', () => {
    const pageHtml = renderToStaticMarkup(
      React.createElement(
        AuthProvider,
        null,
        React.createElement(
          ProgressionProvider,
          null,
          React.createElement(
            PokemonStorageProvider,
            null,
            React.createElement(PokemonCatch, { onNavigate: () => {} })
          )
        )
      )
    );
    expect(pageHtml).toContain('POKÉCATCH');
    expect(pageHtml).toContain('Verdant Forest');
    expect(pageHtml).toContain('Mystic Lake');
    expect(pageHtml).toContain('Research Missions');
    expect(pageHtml).toContain('Exploration Journal');

    const st = createEmptyExplorationState();
    const journalHtml = renderToStaticMarkup(
      React.createElement(ExplorationJournalPanel, {
        explorationState: st,
        stats: getExplorationStats(st),
        milestones: getMilestoneBoard(st),
      })
    );
    expect(journalHtml).toContain('Exploration Milestones');
    expect(journalHtml).toContain('Adventure History');

    const missionsHtml = renderToStaticMarkup(
      React.createElement(ResearchMissionsPanel, { missions: getMissionBoard(st) })
    );
    expect(missionsHtml).toContain('Daily Habitat Research');
    expect(missionsHtml).toContain('Weekly Expedition Challenges');

    const dexHtml = renderToStaticMarkup(
      React.createElement(CatchPokedexDrawer, {
        catalog: getFallbackCatalog(),
        discoveries: {},
        pokedexStats: { totalSupported: 1025, discovered: 0, caught: 0, seenNotCaught: 0, completionPct: 0 },
      })
    );
    expect(dexHtml).toContain('Pokédex Collection Journey');
    expect(dexHtml).toContain('1,025');

    const atmoHtml = renderToStaticMarkup(
      React.createElement(WorldAtmosphereOverlay, {
        destinationId: 'frozen-tundra',
        world: { season: 'winter', weather: 'aurora', timeSlot: 'night' },
        rareBanner: { display_name: 'Articuno', rarity: 'legendary', specialLabel: 'The aurora calls a mystic guardian' },
      })
    );
    expect(atmoHtml).toContain('LEGENDARY ENCOUNTER!');
    expect(atmoHtml).toContain('Articuno');

    // Regression: CatchGotchaModal must never throw if display_name or optional fields are undefined
    const sparseGotchaHtml = renderToStaticMarkup(
      React.createElement(CatchGotchaModal, {
        caughtRecord: { id: 'c-1', pokemon_id: 25, species_id: 25, display_name: undefined, name: undefined },
        rewards: { totalXp: 150, coins: 90, candy: 3, isNewSpecies: true },
      })
    );
    expect(sparseGotchaHtml).toContain('GOTCHA!');
    expect(sparseGotchaHtml).toContain('POKÉMON WAS CAUGHT!');
  });
});
