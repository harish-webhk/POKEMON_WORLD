import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildPathForRoute,
  parseAppLocation,
  parseHashRoute,
  slugifyPokemonName,
} from '../src/utils/routing.js';
import { buildRouteSeo, isIndexableRoute } from '../src/utils/seo.js';

describe('SEO Clean URL Routing & Legacy Hash Compatibility', () => {
  it('parses clean pathnames, slugged pokemon URLs, and legacy hash routes seamlessly', () => {
    expect(parseHashRoute('/pokedex')).toEqual({ route: 'pokedex', pokemonId: null, roomId: null });
    expect(parseHashRoute('/pokemon/6-charizard')).toEqual({
      route: 'detail',
      pokemonId: 6,
      roomId: null,
    });
    expect(parseHashRoute('#/pokemon/25')).toEqual({
      route: 'detail',
      pokemonId: 25,
      roomId: null,
    });
    expect(parseHashRoute('/pokedraft')).toEqual({
      route: 'draft-hub',
      pokemonId: null,
      roomId: null,
    });

    const fromPath = parseAppLocation('/pokemon/150-mewtwo', '');
    expect(fromPath).toEqual({
      route: 'detail',
      pokemonId: 150,
      roomId: null,
      fromLegacyHash: false,
    });

    const fromHash = parseAppLocation('/', '#/auction-hub');
    expect(fromHash).toEqual({
      route: 'auction-hub',
      pokemonId: null,
      roomId: null,
      fromLegacyHash: true,
    });
  });

  it('builds canonical clean URLs and slugs for routes and pokemon profiles', () => {
    expect(slugifyPokemonName('Charizard Mega X')).toBe('charizard-mega-x');
    expect(buildPathForRoute('home')).toBe('/');
    expect(buildPathForRoute('pokedex')).toBe('/pokedex');
    expect(buildPathForRoute('draft-hub')).toBe('/pokedraft');
    expect(buildPathForRoute('detail', 6, 'Charizard')).toBe('/pokemon/6-charizard');
    expect(buildPathForRoute('join-room')).toBe('/rooms/join');
  });
});

describe('SEO Metadata, Indexing Policies & Structured Data', () => {
  it('marks public encyclopedia/hub routes indexable and private room/auth routes noindex', () => {
    for (const r of ['home', 'pokedex', 'detail', 'auction-hub', 'draft-hub']) {
      expect(isIndexableRoute(r)).toBe(true);
      expect(buildRouteSeo(r).robots).toContain('index, follow');
    }
    for (const r of ['lobby', 'setup', 'draft', 'auction', 'battle', 'create-room', 'join-room', 'login']) {
      expect(isIndexableRoute(r)).toBe(false);
      expect(buildRouteSeo(r).robots).toBe('noindex, nofollow');
    }
  });

  it('builds rich dynamic Pokémon detail metadata, canonical URL, OG artwork & JSON-LD', () => {
    const seo = buildRouteSeo('detail', {
      pokemonId: 6,
      pokemonDetail: {
        id: 6,
        species_id: 6,
        name: 'charizard',
        display_name: 'Charizard',
        primary_type: 'fire',
        secondary_type: 'flying',
        base_stat_total: 534,
        official_artwork_url: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/6.png',
      },
    });

    expect(seo.title).toContain('Charizard (#0006)');
    expect(seo.title).toContain('Fire / Flying');
    expect(seo.description).toContain('534 BST');
    expect(seo.canonicalUrl).toMatch(/\/pokemon\/6-charizard$/);
    expect(seo.ogImage).toContain('official-artwork/6.png');
    expect(seo.jsonLd['@graph']).toHaveLength(2);
  });

  it('includes production robots.txt, manifest.webmanifest, vercel rewrites & Netlify _redirects', () => {
    const robots = readFileSync(resolve(process.cwd(), 'public/robots.txt'), 'utf8');
    expect(robots).toContain('Allow: /pokedex');
    expect(robots).toContain('Disallow: /lobby/');
    expect(robots).not.toContain('sitemap.xml');
    expect(existsSync(resolve(process.cwd(), 'public/sitemap.xml'))).toBe(false);

    expect(existsSync(resolve(process.cwd(), 'public/manifest.webmanifest'))).toBe(true);
    expect(existsSync(resolve(process.cwd(), 'public/_redirects'))).toBe(true);
    expect(existsSync(resolve(process.cwd(), 'vercel.json'))).toBe(true);
    expect(existsSync(resolve(process.cwd(), 'scripts/generate-seo.js'))).toBe(true);
  });
});
