import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { ESPORTS_SIDEBAR_ITEMS } from '../src/components/EsportsSidebar.jsx';
import {
  buildSeededQuizDeck,
  calculateQuizRoundPoints,
  FALLBACK_QUIZ_SPECIES,
  filterQuizSpeciesPool,
  formatPokemonDisplayName,
  isPlaceholderPokemonName,
} from '../src/quiz/pokequizEngine.js';
import { buildPathForRoute, parseHashRoute } from '../src/utils/routing.js';

vi.mock('../src/hooks/useAuth.jsx', () => ({
  useAuth: () => ({
    user: null,
    isRegistered: false,
    activeTrainer: { displayName: 'QuizMaster', avatarKey: 'pikachu' },
  }),
}));

vi.mock('../src/hooks/useProgression.jsx', () => ({
  useProgression: () => ({
    submitMatchResult: vi.fn(),
  }),
}));

vi.mock('../src/hooks/useNavigationHistory.jsx', () => ({
  NavigationHistoryContext: null,
  useNavigationHistory: () => null,
}));

describe('PokéQuiz Silhouette Arcade Mode', () => {
  it('generates identical deterministic seeded decks with 4 unique options and 3 progressive clues', () => {
    const deckA = buildSeededQuizDeck('party-seed-99', 10, FALLBACK_QUIZ_SPECIES);
    const deckB = buildSeededQuizDeck('party-seed-99', 10, FALLBACK_QUIZ_SPECIES);
    expect(deckA).toEqual(deckB);
    expect(deckA).toHaveLength(10);

    for (const round of deckA) {
      expect(round.options).toHaveLength(4);
      const ids = new Set(round.options.map((o) => o.id));
      expect(ids.size).toBe(4);
      expect(ids.has(round.target.id)).toBe(true);
      expect(round.hints).toHaveLength(3);
      expect(round.zoomOrigin.x).toBeGreaterThanOrEqual(38);
    }
  });

  it('scores faster answers higher, applies hint penalties and streak bonuses, and floors at 100 pts', () => {
    const fast = calculateQuizRoundPoints({ elapsedMs: 1500, hintsUsed: 0, streakBefore: 3 });
    const slow = calculateQuizRoundPoints({ elapsedMs: 13000, hintsUsed: 2, streakBefore: 0 });
    const floor = calculateQuizRoundPoints({ elapsedMs: 15000, hintsUsed: 3, streakBefore: 0 });
    expect(fast).toBeGreaterThan(slow);
    expect(floor).toBe(100);
  });

  it('wires /pokequiz route, sidebar item, PokeQuizPage UI, and valid Migration 036 SQL', async () => {
    expect(parseHashRoute('/pokequiz')).toEqual({ route: 'pokequiz', pokemonId: null, roomId: null });
    expect(buildPathForRoute('pokequiz')).toBe('/pokequiz');
    expect(ESPORTS_SIDEBAR_ITEMS.some((i) => i.id === 'pokequiz')).toBe(true);

    const { default: PokeQuizPage } = await import('../src/pages/PokeQuizPage.jsx');
    const html = renderToStaticMarkup(createElement(PokeQuizPage, { onNavigate: () => {} }));
    expect(html).toContain('bg-transparent');
    expect(html).toContain('bg-[#0d1422]/60');
    expect(html).toContain('backdrop-blur-md');
    expect(html).toContain('POKÉQUIZ —');
    expect(html).toContain('POKÉMON POOL &amp; REGION FILTER');
    expect(html).toContain('All Pokémon (');
    expect(html).toContain('Species in Pool • No Repeat Streak');
    expect(html).toContain('Powerful (BST 600+)');
    expect(html).toContain('/images/pokequiz-blitz-banner.jpg');
    expect(html).toContain('/images/pokequiz-endless-banner.jpg');
    expect(html).toContain('/images/pokequiz-party-banner.jpg');
    expect(html).toContain('Silhouette Blitz');
    expect(html).toContain('Endless Streak');
    expect(html).toContain('Live Speed Party');
    expect(html).toContain('HOST PARTY ROOM');
    expect(html).toContain('ENTER ROOM CODE (QUIZ-...)');
    expect(html).toContain('Join Room');
    expect(html).toContain('FRIENDS HUB');
    expect(html).toContain('SETTINGS');
    expect(html).not.toContain('COMMUNITY HUB');
    expect(html).not.toContain('GLOBAL CHAT');

    // Verify full-pool filters & anti-repeat exclusion
    const kantoPool = filterQuizSpeciesPool(FALLBACK_QUIZ_SPECIES, { preset: 'region', regionId: 'kanto' });
    expect(kantoPool.length).toBeGreaterThan(0);
    expect(kantoPool.every((p) => p.id <= 151)).toBe(true);

    const legendPool = filterQuizSpeciesPool(FALLBACK_QUIZ_SPECIES, { preset: 'legendary' });
    expect(legendPool.length).toBeGreaterThan(0);
    expect(legendPool.every((p) => p.isLegendary)).toBe(true);

    const mythicalPool = filterQuizSpeciesPool(FALLBACK_QUIZ_SPECIES, { preset: 'mythical' });
    expect(mythicalPool.length).toBeGreaterThan(0);
    expect(mythicalPool.every((p) => p.isMythical)).toBe(true);

    const powerfulPool = filterQuizSpeciesPool(FALLBACK_QUIZ_SPECIES, { preset: 'powerful' });
    expect(powerfulPool.length).toBeGreaterThan(0);
    expect(powerfulPool.every((p) => p.bst >= 600)).toBe(true);

    // Anti-repeat queue excludes recently seen IDs while >= 10 unseen remain
    const recentIds = [25, 6, 9, 3, 94];
    const freshDeck = buildSeededQuizDeck('solo-fresh-1', 10, FALLBACK_QUIZ_SPECIES, {
      recentIds,
      ignoreRecent: false,
    });
    for (const round of freshDeck) {
      expect(recentIds.includes(round.target.id)).toBe(false);
    }

    // Live Speed Party ignores local recentIds so every player gets the exact same seeded deck
    const partyA = buildSeededQuizDeck('party-room-77', 8, FALLBACK_QUIZ_SPECIES, {
      filter: { preset: 'powerful' },
      recentIds: [150, 384, 493],
      ignoreRecent: true,
    });
    const partyB = buildSeededQuizDeck('party-room-77', 8, FALLBACK_QUIZ_SPECIES, {
      filter: { preset: 'powerful' },
      recentIds: [248, 249],
      ignoreRecent: true,
    });
    expect(partyA).toEqual(partyB);

    // Real name formatting & placeholder filtering
    expect(formatPokemonDisplayName('houndoom')).toBe('Houndoom');
    expect(formatPokemonDisplayName('mr-rime')).toBe('Mr. Rime');
    expect(formatPokemonDisplayName('wo-chien')).toBe('Wo-Chien');
    expect(isPlaceholderPokemonName('Pokémon #229')).toBe(true);
    expect(isPlaceholderPokemonName('Pokémon #1001')).toBe(true);

    const dirtyPool = [
      { id: 229, name: 'houndoom', primary_type: 'dark' },
      { id: 567, species_name: 'archeops', primary_type: 'rock' },
      { id: 175, species_display_name: 'Togepi', primary_type: 'fairy' },
      { id: 1001, name: 'wo-chien', primary_type: 'dark' },
      { id: 9999, display_name: 'Pokémon #9999', primary_type: 'normal' },
      { id: 9998, display_name: '', primary_type: 'normal' },
    ];
    const cleanDeck = buildSeededQuizDeck('clean-names-1', 4, dirtyPool, { ignoreRecent: true });
    expect(cleanDeck).toHaveLength(4);
    for (const r of cleanDeck) {
      expect(r.target.displayName).not.toMatch(/^Pok[eé]mon\s*#/i);
      for (const o of r.options) {
        expect(o.displayName).not.toMatch(/^Pok[eé]mon\s*#/i);
      }
    }

    const sql = readFileSync(resolve('supabase/migrations/036_pokequiz_silhouette_mode.sql'), 'utf8');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.pokequiz_results');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.pokequiz_rooms');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.pokequiz_room_players');
    expect(sql).toContain('create_pokequiz_room');
    expect(sql).toContain('get_pokequiz_leaderboard');
    expect(sql).not.toMatch(/REVOKE\s+ALL\s+ON\s+FUNCTION.*TO\s+PUBLIC/i);
  });
});
