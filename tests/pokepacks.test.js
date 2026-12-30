import fs from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  BOOSTER_PACKS,
  POKEPACK_CARDS,
  buildTradingCardFromSpecies,
  computeBinderMetrics,
  isDailyFreePackAvailable,
  rollFullCataloguePackCards,
  rollPackCardsLocal,
} from '../src/pokepacks/pokepacksCatalog.js';
import { buildPathForRoute, parseHashRoute } from '../src/utils/routing.js';

vi.mock('../src/services/supabaseClient.js', () => ({
  isSupabaseConfigured: () => false,
  supabase: null,
}));

const { AuthProvider } = await import('../src/hooks/useAuth.jsx');
const { ProgressionProvider } = await import('../src/hooks/useProgression.jsx');
const { default: PokePacksPage } = await import('../src/pages/PokePacksPage.jsx');
const { default: ShowcaseBinderView } = await import('../src/components/pokepacks/ShowcaseBinderView.jsx');
const { computeCardSalvageValue } = await import('../src/services/pokepacksService.js');

describe('PokéPacks Trading Card Feature', () => {
  it('defines configurable booster packs with 100% probability sums and valid card pools', () => {
    expect(BOOSTER_PACKS.map((p) => p.slug)).toEqual([
      'kanto-classics',
      'legendary-clash',
      'shiny-vault',
    ]);
    expect(POKEPACK_CARDS.length).toBeGreaterThanOrEqual(40);

    for (const pack of BOOSTER_PACKS) {
      const sum = Object.values(pack.rarity_weights).reduce((acc, v) => acc + Number(v), 0);
      expect(Math.round(sum)).toBe(100);
      const rolled = rollPackCardsLocal(pack.slug, () => 0.5);
      expect(rolled).toHaveLength(pack.cards_per_pack);
    }
  });

  it('computes accurate binder metrics, rarity progress, and daily free pack eligibility', () => {
    const owned = [
      { id: '1', card_id: 'lc-006s', card: POKEPACK_CARDS.find((c) => c.id === 'lc-006s') },
      { id: '2', card_id: 'sv-197s', card: POKEPACK_CARDS.find((c) => c.id === 'sv-197s') },
      { id: '3', card_id: 'kc-094', card: POKEPACK_CARDS.find((c) => c.id === 'kc-094') },
    ];
    const metrics = computeBinderMetrics(owned, ['pack_pioneer', 'fire_starter']);
    expect(metrics.totalCardsOwned).toBe(3);
    expect(metrics.uniqueCardsOwned).toBe(3);
    expect(metrics.binderValue).toBe(4800 + 2950 + 790);
    expect(metrics.rarityProgress.secret_rare.owned).toBe(1);
    expect(metrics.rarityProgress.shiny_vault.owned).toBe(1);
    expect(metrics.rarityProgress.holo_rare.owned).toBe(1);

    expect(isDailyFreePackAvailable(null)).toBe(true);
    expect(isDailyFreePackAvailable(new Date().toISOString())).toBe(false);
    expect(isDailyFreePackAvailable('2020-01-01T00:00:00Z')).toBe(true);
  });

  it('parses and builds all PokéPacks routes cleanly', () => {
    expect(parseHashRoute('/pokepacks')).toEqual({ route: 'pokepacks', pokemonId: null, roomId: null });
    expect(parseHashRoute('/pokepacks/open')).toEqual({ route: 'pokepacks', pokemonId: null, roomId: 'open' });
    expect(parseHashRoute('/pokepacks/binder')).toEqual({ route: 'pokepacks', pokemonId: null, roomId: 'binder' });
    expect(parseHashRoute('/pokepacks/binder/user-42')).toEqual({
      route: 'pokepacks',
      pokemonId: null,
      roomId: 'binder/user-42',
    });
    expect(parseHashRoute('/pokepacks/card/lc-006s')).toEqual({
      route: 'pokepacks',
      pokemonId: null,
      roomId: 'card/lc-006s',
    });
    expect(buildPathForRoute('pokepacks')).toBe('/pokepacks');
    expect(buildPathForRoute('pokepacks', 'open')).toBe('/pokepacks/open');
    expect(buildPathForRoute('pokepacks', 'binder')).toBe('/pokepacks/binder');
  });

  it('renders PokéPacks Home, Booster Pack Simulator, and Showcase Binder cleanly via SSR', () => {
    const wrap = (param) =>
      renderToStaticMarkup(
        createElement(
          AuthProvider,
          null,
          createElement(
            ProgressionProvider,
            null,
            createElement(PokePacksPage, { param, onNavigate: () => {} })
          )
        )
      );

    const homeHtml = wrap(null);
    expect(homeHtml).toContain('bg-transparent');
    expect(homeHtml).toContain('bg-[#0d1422]/60');
    expect(homeHtml).toContain('backdrop-blur-md');
    expect(homeHtml).toContain('BOOSTER PACKS');
    expect(homeHtml).toContain('PokéPacks');
    expect(homeHtml).toContain('Rip packs, collect rare holographic cards.');
    expect(homeHtml).toContain('Open Packs');
    expect(homeHtml).toContain('My Showcase Binder');
    expect(homeHtml).toContain('/images/pokepacks-hero.jpg');

    const openHtml = wrap('open');
    expect(openHtml).toContain('Booster Pack Simulator');
    expect(openHtml).toContain('Select Pack To Open');
    expect(openHtml).toContain('Kanto Classics');
    expect(openHtml).toContain('Legendary Clash');
    expect(openHtml).toContain('Shiny Vault');

    const binderHtml = wrap('binder');
    expect(binderHtml).toContain('Showcase Binder');
    expect(binderHtml).toContain('Binder Metrics &amp; Achievements');
    expect(binderHtml).toContain('My Rare Collection');

    const sampleCard = POKEPACK_CARDS[0];
    const sampleCollection = [{ id: 'col-1', card_id: sampleCard.id, pulled_at: new Date().toISOString(), card: sampleCard }];
    const populatedBinderHtml = renderToStaticMarkup(
      createElement(ShowcaseBinderView, {
        ownerLabel: '@tester',
        isReadOnly: false,
        wallet: { pokecoins: 500 },
        collection: sampleCollection,
        binder: { featured_collection_id: 'col-1', show_on_profile: true, is_public: true },
        metrics: computeBinderMetrics(sampleCollection, []),
      })
    );
    expect(populatedBinderHtml).toContain('Delete Card');
    expect(populatedBinderHtml).toContain(`Delete ${sampleCard.name}`);
    expect(computeCardSalvageValue({ market_value: 200 })).toBe(80);
    expect(computeCardSalvageValue({ market_value: 10 })).toBe(10);
  });

  it('includes valid Migration 042 SQL for PokéPacks card deletion with REVOKE FROM PUBLIC', () => {
    const sqlPath = path.resolve(process.cwd(), 'supabase/migrations/042_pokepacks_delete_card.sql');
    expect(fs.existsSync(sqlPath)).toBe(true);
    const sql = fs.readFileSync(sqlPath, 'utf8');
    expect(sql).toContain('delete_pokepack_owned_card');
    expect(sql).toContain('FROM PUBLIC');
    expect(sql).not.toMatch(/REVOKE\s+ALL\s+ON\s+FUNCTION[^\n]*\bTO\s+PUBLIC/i);
  });

  it('includes valid, RLS-protected Migration 037 SQL with server-authoritative RPCs', () => {
    const sqlPath = path.resolve(process.cwd(), 'supabase/migrations/037_pokepacks_tcg_system.sql');
    expect(fs.existsSync(sqlPath)).toBe(true);
    const sql = fs.readFileSync(sqlPath, 'utf8');

    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.trainer_pokecoin_wallets');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.player_card_collection');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.open_pokepack_secure');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.set_showcase_binder_settings');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.list_pokepack_card_market');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.purchase_pokepack_card_listing');
    expect(sql).toContain('ENABLE ROW LEVEL SECURITY');
    expect(sql).not.toMatch(/REVOKE ALL ON FUNCTION[\s\S]*?TO PUBLIC/i);
  });

  it('rolls full-catalogue Pokédex packs across Generations I–IX with anti-repeat exclusion and valid Migration 051 SQL', () => {
    const multiGenPool = [
      { species_id: 25, name: 'pikachu', display_name: 'Pikachu', primary_type: 'electric', generation_id: 1, base_stat_total: 320, hp: 60 },
      { species_id: 197, name: 'umbreon', display_name: 'Umbreon', primary_type: 'dark', generation_id: 2, base_stat_total: 525, hp: 95 },
      { species_id: 384, name: 'rayquaza', display_name: 'Rayquaza', primary_type: 'dragon', generation_id: 3, base_stat_total: 680, hp: 105, is_legendary: true },
      { species_id: 448, name: 'lucario', display_name: 'Lucario', primary_type: 'fighting', generation_id: 4, base_stat_total: 525, hp: 70 },
      { species_id: 635, name: 'hydreigon', display_name: 'Hydreigon', primary_type: 'dark', generation_id: 5, base_stat_total: 600, hp: 92 },
      { species_id: 658, name: 'greninja', display_name: 'Greninja', primary_type: 'water', generation_id: 6, base_stat_total: 530, hp: 72 },
      { species_id: 778, name: 'mimikyu', display_name: 'Mimikyu', primary_type: 'ghost', generation_id: 7, base_stat_total: 476, hp: 55 },
      { species_id: 887, name: 'dragapult', display_name: 'Dragapult', primary_type: 'dragon', generation_id: 8, base_stat_total: 600, hp: 88 },
      { species_id: 937, name: 'ceruledge', display_name: 'Ceruledge', primary_type: 'fire', generation_id: 9, base_stat_total: 525, hp: 75 },
      { species_id: 1001, name: 'wo-chien', display_name: 'Wo-Chien', primary_type: 'dark', generation_id: 9, base_stat_total: 570, hp: 85, is_legendary: true },
      { species_id: 1007, name: 'koraidon', display_name: 'Koraidon', primary_type: 'fighting', generation_id: 9, base_stat_total: 670, hp: 100, is_legendary: true },
      { species_id: 1024, name: 'terapagos', display_name: 'Terapagos', primary_type: 'normal', generation_id: 9, base_stat_total: 600, hp: 90, is_legendary: true },
    ];

    const pulls = rollFullCataloguePackCards({
      packSlug: 'legendary-clash',
      catalog: multiGenPool,
      recentIds: [25, 197],
      count: 5,
    });
    expect(pulls).toHaveLength(5);

    const uniqueSpecies = new Set(pulls.map((c) => c.pokemon_id));
    expect(uniqueSpecies.size).toBe(5);
    for (const card of pulls) {
      expect([25, 197].includes(card.pokemon_id)).toBe(false);
      expect(card.name).not.toMatch(/^Pok[eé]mon\s*#/i);
    }

    const builtWoChien = buildTradingCardFromSpecies(multiGenPool[9], {
      packSlug: 'shiny-vault',
      rarity: 'shiny_vault',
      isShiny: true,
    });
    expect(builtWoChien.name).toBe('Shiny Wo-Chien');
    expect(builtWoChien.pokemon_id).toBe(1001);

    const m051Path = path.resolve(process.cwd(), 'supabase/migrations/051_pokepacks_full_catalogue_pulls.sql');
    expect(fs.existsSync(m051Path)).toBe(true);
    const m051Sql = fs.readFileSync(m051Path, 'utf8');
    expect(m051Sql).toContain('CREATE OR REPLACE FUNCTION public.open_pokepack_full_catalogue');
    expect(m051Sql).toContain('FROM PUBLIC');
    expect(m051Sql).not.toMatch(/REVOKE ALL ON FUNCTION[\s\S]*?TO PUBLIC/i);
  });
});
