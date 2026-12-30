import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import PokeLabBackdrop, {
  POKELAB_THREE_PODS_BG_URL,
} from '../src/components/lab/PokeLabBackdrop.tsx';
import { parseHashRoute } from '../src/utils/routing.js';

const ROOT = process.cwd();

describe('PokéLab (/lab, /pokelab, /fusion, /onboarding) Exclusive Three-Pod Lab Background', () => {
  it('ships the clean HD three-pod containment lab PNG at public/assets/lab/pokelab-three-pods-bg.png', () => {
    const assetPath = path.join(ROOT, 'public/assets/lab/pokelab-three-pods-bg.png');
    expect(fs.existsSync(assetPath)).toBe(true);
    expect(fs.statSync(assetPath).size).toBeGreaterThan(200_000);
    expect(POKELAB_THREE_PODS_BG_URL).toBe('/assets/lab/pokelab-three-pods-bg.png');
  });

  it('renders PokeLabBackdrop with fixed z-0 cover styling, #0b0f17 base, and readability scrim', () => {
    const html = renderToStaticMarkup(React.createElement(PokeLabBackdrop));
    expect(html).toContain('data-testid="pokelab-three-pods-backdrop"');
    expect(html).toContain('data-testid="pokelab-three-pods-scrim"');
    expect(html).toContain('position:fixed');
    expect(html).toContain('z-index:0');
    expect(html).toContain('background-color:#0b0f17');
    expect(html).toMatch(/background-image:url\((?:&#x27;|')?\/assets\/lab\/pokelab-three-pods-bg\.png/);
  });

  it('routes /lab, /pokelab, /lab/*, and /fusion cleanly and locks the wallpaper in index.html, App.jsx, PokeFusionLab, and OnboardingPage', () => {
    expect(parseHashRoute('/lab')).toEqual({ route: 'fusion', pokemonId: null, roomId: null });
    expect(parseHashRoute('/pokelab')).toEqual({ route: 'fusion', pokemonId: null, roomId: null });
    expect(parseHashRoute('/lab/specimens')).toEqual({
      route: 'fusion',
      pokemonId: null,
      roomId: 'specimens',
    });
    expect(parseHashRoute('/fusion')).toEqual({ route: 'fusion', pokemonId: null, roomId: null });

    const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const appJsx = fs.readFileSync(path.join(ROOT, 'src/App.jsx'), 'utf8');
    const fusionTsx = fs.readFileSync(path.join(ROOT, 'src/pages/PokeFusionLab.tsx'), 'utf8');
    const onboardingJsx = fs.readFileSync(path.join(ROOT, 'src/pages/OnboardingPage.jsx'), 'utf8');

    expect(indexHtml).toContain('/assets/lab/pokelab-three-pods-bg.png');
    expect(indexHtml).toMatch(/\(fusion\|lab\|pokelab\|onboarding\)/);
    expect(appJsx).toContain("url('/assets/lab/pokelab-three-pods-bg.png')");
    expect(fusionTsx).toContain('<PokeLabBackdrop />');
    expect(onboardingJsx).toContain('<PokeLabBackdrop />');
  });
});
