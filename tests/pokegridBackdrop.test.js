import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import PokeGridBackdrop, {
  POKEGRID_HD_BG_URL,
} from '../src/components/pokegrid/PokeGridBackdrop.jsx';

describe('PokéGrid (/pokegrid) Single Unified Starters Background', () => {
  it('ships the new 4-starters artwork in public/assets/pokegrid/pokegrid-starters-bg.jpg and removes the old image', () => {
    const assetPath = resolve(
      process.cwd(),
      'public/assets/pokegrid/pokegrid-starters-bg.jpg'
    );
    const oldPath = resolve(
      process.cwd(),
      'public/assets/pokegrid/pokegrid-hd-bg.jpg'
    );
    expect(existsSync(assetPath)).toBe(true);
    expect(existsSync(oldPath)).toBe(false);
    expect(statSync(assetPath).size).toBeGreaterThan(100_000);
    expect(POKEGRID_HD_BG_URL).toBe('/assets/pokegrid/pokegrid-starters-bg.jpg');
  });

  it('renders z-0 full-bleed object-cover artwork and z-[1] dark-slate readability scrim', () => {
    const html = renderToStaticMarkup(React.createElement(PokeGridBackdrop));
    expect(html).toContain('data-testid="pokegrid-hd-backdrop"');
    expect(html).toContain('fixed inset-0 z-0');
    expect(html).toContain('src="/assets/pokegrid/pokegrid-starters-bg.jpg"');
    expect(html).toContain('object-cover object-center');
    expect(html).toContain('data-testid="pokegrid-hd-scrim"');
    expect(html).toContain('fixed inset-0 z-[1]');
    expect(html).toContain('rgba(10, 15, 28, 0.72)');
  });

  it('locks PokéGrid background across index.html reload guard, App.jsx, PokeGridPage, and PokeGridStandaloneResult', () => {
    const htmlSrc = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');
    const appSrc = readFileSync(resolve(process.cwd(), 'src/App.jsx'), 'utf8');
    const pageSrc = readFileSync(
      resolve(process.cwd(), 'src/pages/PokeGridPage.jsx'),
      'utf8'
    );
    const resultSrc = readFileSync(
      resolve(process.cwd(), 'src/components/pokegrid/PokeGridStandaloneResult.tsx'),
      'utf8'
    );
    expect(htmlSrc).toContain('/assets/pokegrid/pokegrid-starters-bg.jpg');
    expect(appSrc).toContain("url('/assets/pokegrid/pokegrid-starters-bg.jpg')");
    expect(pageSrc).toContain('<PokeGridBackdrop />');
    expect(resultSrc).toContain("<PokeGridBackdrop tone={isVictory ? 'victory' : 'defeat'} />");
  });
});
