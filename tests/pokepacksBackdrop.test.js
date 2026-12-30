import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import PokePacksBackdrop, {
  POKEPACKS_EX_GRID_BG_URL,
} from '../src/components/pokepacks/PokePacksBackdrop.tsx';
import { parseHashRoute } from '../src/utils/routing.js';

const ROOT = process.cwd();

describe('PokéPacks (/pokepacks & /packs) Exclusive EX Card Grid Background', () => {
  it('ships the cropped 10-card Mega/Primal EX grid PNG at public/assets/pokepacks/pokepacks-ex-grid-bg.png', () => {
    const assetPath = path.join(ROOT, 'public/assets/pokepacks/pokepacks-ex-grid-bg.png');
    expect(fs.existsSync(assetPath)).toBe(true);
    expect(fs.statSync(assetPath).size).toBeGreaterThan(200_000);
    expect(POKEPACKS_EX_GRID_BG_URL).toBe('/assets/pokepacks/pokepacks-ex-grid-bg.png');
    expect(fs.existsSync(path.join(ROOT, 'public/images/bg-pokepacks-binder.jpg'))).toBe(false);
  });

  it('renders PokePacksBackdrop as a fixed z-0 full-bleed cover layer with dark-slate readability scrim', () => {
    const html = renderToStaticMarkup(React.createElement(PokePacksBackdrop));
    expect(html).toContain('data-testid="pokepacks-ex-grid-backdrop"');
    expect(html).toContain('data-testid="pokepacks-ex-grid-scrim"');
    expect(html).toContain('position:fixed');
    expect(html).toContain('z-index:0');
    expect(html).toContain('background-color:#0b0f17');
    expect(html).toMatch(/background-image:url\((?:&#x27;|')?\/assets\/pokepacks\/pokepacks-ex-grid-bg\.png/);
  });

  it('locks /pokepacks and /packs in routing, index.html reload guard, App.jsx, and PokePacksPage with zero legacy binder backdrop', () => {
    expect(parseHashRoute('/packs')).toEqual({ route: 'pokepacks', pokemonId: null, roomId: null });
    expect(parseHashRoute('/packs/open')).toEqual({ route: 'pokepacks', pokemonId: null, roomId: 'open' });
    expect(parseHashRoute('/packs/binder')).toEqual({ route: 'pokepacks', pokemonId: null, roomId: 'binder' });

    const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const appJsx = fs.readFileSync(path.join(ROOT, 'src/App.jsx'), 'utf8');
    const pageJsx = fs.readFileSync(path.join(ROOT, 'src/pages/PokePacksPage.jsx'), 'utf8');

    expect(indexHtml).toContain('/assets/pokepacks/pokepacks-ex-grid-bg.png');
    expect(indexHtml).toMatch(/\(pokepacks\|packs\)/);
    expect(appJsx).toContain("route === 'pokepacks'");
    expect(appJsx).toContain("url('/assets/pokepacks/pokepacks-ex-grid-bg.png')");
    expect(pageJsx).toContain('<PokePacksBackdrop />');
    expect(pageJsx).not.toContain('bg-pokepacks-binder.jpg');
  });
});
