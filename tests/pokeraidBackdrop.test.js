import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import RaidBackdrop, {
  POKERAID_TIER_BG_URL,
} from '../src/components/raid/RaidBackdrop.tsx';

describe('PokéRaid (/raid & /raid/*) Vertical Segmented Raid Roster Background', () => {
  it('ships the 2000x1125 HD 12-column raid roster artwork in public/assets/raid/pokeraid-tier-bg.jpg', () => {
    const assetPath = resolve(
      process.cwd(),
      'public/assets/raid/pokeraid-tier-bg.jpg'
    );
    expect(existsSync(assetPath)).toBe(true);
    expect(statSync(assetPath).size).toBeGreaterThan(200_000);
    expect(POKERAID_TIER_BG_URL).toBe('/assets/raid/pokeraid-tier-bg.jpg');
  });

  it('renders fixed z-0 12-column raid backdrop and consistent z-10 dark-slate overlay scrim', () => {
    const html = renderToStaticMarkup(React.createElement(RaidBackdrop));
    expect(html).toContain('data-testid="pokeraid-tier-backdrop"');
    expect(html).toMatch(/background-image:url\([^)]*\/assets\/raid\/pokeraid-tier-bg\.jpg[^)]*\)/);
    expect(html).toContain('position:fixed');
    expect(html).toContain('z-index:0');
    expect(html).toContain('data-testid="pokeraid-tier-scrim"');
    expect(html).toContain('fixed inset-0 z-10');
    expect(html).toContain('rgba(10, 15, 28, 0.72)');
  });

  it('locks PokéRaid background across index.html reload guard, App.jsx, PokeRaidPage (hub, lobby & Suspense fallbacks), and RaidResultsView', () => {
    const htmlSrc = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');
    const appSrc = readFileSync(resolve(process.cwd(), 'src/App.jsx'), 'utf8');
    const raidPageSrc = readFileSync(
      resolve(process.cwd(), 'src/pages/PokeRaidPage.tsx'),
      'utf8'
    );
    const resultsSrc = readFileSync(
      resolve(process.cwd(), 'src/components/raid/RaidResultsView.tsx'),
      'utf8'
    );

    expect(htmlSrc).toContain('/assets/raid/pokeraid-tier-bg.jpg');
    expect(appSrc).toContain("url('/assets/raid/pokeraid-tier-bg.jpg')");
    expect(raidPageSrc.match(/<RaidBackdrop \/>/g)?.length).toBeGreaterThanOrEqual(3);
    expect(resultsSrc).toContain('<RaidBackdrop />');
  });
});
