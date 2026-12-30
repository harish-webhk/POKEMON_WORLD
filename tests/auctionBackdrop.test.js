import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import AuctionBackdrop, {
  AUCTION_LEGENDARY_GRID_BG_URL,
} from '../src/components/auction/AuctionBackdrop.jsx';

describe('Pokémon Auction (/pokemonauction & /auction/*) Exclusive Legendary Roster Background', () => {
  it('ships the 2000x1125 HD 23-panel Legendary grid artwork in public/assets/auction/auction-legendary-grid-bg.jpg', () => {
    const assetPath = resolve(
      process.cwd(),
      'public/assets/auction/auction-legendary-grid-bg.jpg'
    );
    expect(existsSync(assetPath)).toBe(true);
    expect(statSync(assetPath).size).toBeGreaterThan(200_000);
    expect(AUCTION_LEGENDARY_GRID_BG_URL).toBe(
      '/assets/auction/auction-legendary-grid-bg.jpg'
    );
  });

  it('renders fixed z-0 Legendary grid background and consistent z-10 dark-slate overlay scrim', () => {
    const html = renderToStaticMarkup(React.createElement(AuctionBackdrop));
    expect(html).toContain('data-testid="auction-legendary-backdrop"');
    expect(html).toMatch(/background-image:url\([^)]*\/assets\/auction\/auction-legendary-grid-bg\.jpg[^)]*\)/);
    expect(html).toContain('position:fixed');
    expect(html).toContain('z-index:0');
    expect(html).toContain('data-testid="auction-legendary-scrim"');
    expect(html).toContain('fixed inset-0 z-10');
    expect(html).toContain('rgba(10, 15, 28, 0.72)');
  });

  it('locks all Auction routes in index.html, App.jsx, AuctionEntryPage, AuctionArenaPage, LocalAuctionPage, and ModeLauncherHubPage with zero old backdrops', () => {
    const htmlSrc = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');
    const appSrc = readFileSync(resolve(process.cwd(), 'src/App.jsx'), 'utf8');
    const entrySrc = readFileSync(resolve(process.cwd(), 'src/pages/AuctionEntryPage.jsx'), 'utf8');
    const arenaSrc = readFileSync(resolve(process.cwd(), 'src/pages/AuctionArenaPage.jsx'), 'utf8');
    const localSrc = readFileSync(resolve(process.cwd(), 'src/pages/LocalAuctionPage.jsx'), 'utf8');
    const launcherSrc = readFileSync(resolve(process.cwd(), 'src/pages/ModeLauncherHubPage.jsx'), 'utf8');

    expect(htmlSrc).toContain('/assets/auction/auction-legendary-grid-bg.jpg');
    expect(appSrc).toContain('isAuctionWallpaperRoute');
    expect(appSrc).toContain("url('/assets/auction/auction-legendary-grid-bg.jpg')");

    expect(entrySrc).toContain('<AuctionBackdrop />');
    expect(entrySrc).not.toContain('card-auction-legendaries.jpg');
    expect(entrySrc).not.toContain('ArenaHeroBackdrop');

    expect(arenaSrc.match(/<AuctionBackdrop \/>/g)?.length).toBeGreaterThanOrEqual(4);

    expect(localSrc.match(/<AuctionBackdrop \/>/g)?.length).toBeGreaterThanOrEqual(5);
    expect(localSrc).not.toContain('card-auction-orb.jpg');
    expect(localSrc).not.toContain('ArenaHeroBackdrop');
    expect(localSrc).toMatch(/<BattlePreparationPage[\s\S]*?hideBackdrop[\s\S]*?\/>/);
    expect(localSrc).toMatch(/<PokemonBattleArena[\s\S]*?hideBackdrop[\s\S]*?\/>/);

    expect(launcherSrc).toContain('<AuctionBackdrop />');
    expect(launcherSrc).not.toContain('card-auction-orb.jpg');
  });
});
