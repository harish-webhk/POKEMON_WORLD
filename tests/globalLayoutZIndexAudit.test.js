import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import MobileBottomNav from '../src/components/MobileBottomNav.jsx';
import GlobalRouteNavGuard from '../src/components/GlobalRouteNavGuard.tsx';
import PokemonImage from '../src/components/PokemonImage.jsx';
import { FALLBACK_FEATURED_POKEMON } from '../src/components/draft/PokeDraftLanding.jsx';

const readSrc = (rel) => readFileSync(resolve(process.cwd(), rel), 'utf8');

describe('Global Layout, Z-Index Layering Contract & Obstruction Audit', () => {
  it('defines the unified global z-index contract (0, 1, 10, 20, 30, 40, 50, 60) and mobile/desktop dock clearance in index.css', () => {
    const css = readSrc('src/styles/index.css');
    expect(css).toContain('--z-bg: 0;');
    expect(css).toContain('--z-scrim: 1;');
    expect(css).toContain('--z-content: 10;');
    expect(css).toContain('--z-header: 20;');
    expect(css).toContain('--z-dock: 30;');
    expect(css).toContain('--z-mobile-nav: 40;');
    expect(css).toContain('--z-modal: 50;');
    expect(css).toContain('--z-toast: 60;');

    expect(css).toContain('z-index: var(--z-dock, 30);');
    expect(css).toContain('bottom: calc(76px + env(safe-area-inset-bottom, 0px));');
    expect(css).toContain('padding-bottom: calc(152px + env(safe-area-inset-bottom, 0px)) !important;');
    expect(css).toContain('padding-bottom: calc(108px + env(safe-area-inset-bottom, 0px)) !important;');
  });

  it('portals fixed PrimaryActionDock to document.body so parent isolate containers and sibling footers never bury it', () => {
    const dockSrc = readSrc('src/components/ui/PrimaryActionDock.tsx');
    expect(dockSrc).toContain("import { createPortal } from 'react-dom';");
    expect(dockSrc).toContain('createPortal(dockContent, document.body)');

    const appSrc = readSrc('src/App.jsx');
    expect(appSrc).toContain('data-testid="global-site-footer"');
    expect(appSrc).toContain('relative z-10 border-t border-white/15');
    expect(appSrc).toContain('pb-[calc(152px+env(safe-area-inset-bottom,0px))] md:pb-[calc(108px+env(safe-area-inset-bottom,0px))]');
  });

  it('keeps MobileBottomNav strictly at z-40 (5 slots), sticky Navbar at z-20, and suppresses floating Exit on docked/hub routes', () => {
    const navHtml = renderToStaticMarkup(
      createElement(MobileBottomNav, { route: 'community', onNavigate: () => {} })
    );
    expect(navHtml).toContain('z-40');
    expect(navHtml).not.toContain('z-50');
    const slots = [...navHtml.matchAll(/data-nav-slot="([^"]+)"/g)].map((m) => m[1]);
    expect(slots).toEqual(['Home', 'Pokédex', 'My Pokémon', 'Friends', 'Profile']);

    const navbarSrc = readSrc('src/components/Navbar.jsx');
    expect(navbarSrc).toContain('sticky top-0 z-20');

    for (const suppressedRoute of [
      'draft-hub',
      'auction-hub',
      'community',
      'exchange',
      'raid',
      'pokepacks',
      'pokequiz',
      'fusion',
      'gauntlet',
      'catch',
    ]) {
      const guardHtml = renderToStaticMarkup(
        createElement(GlobalRouteNavGuard, { route: suppressedRoute, onNavigate: () => {} })
      );
      expect(guardHtml, `Floating guard should not obstruct ${suppressedRoute}`).toBe('');
    }
  });

  it('standardizes toasts at z-[60] lifted clear of bottom docks and mobile navigation', () => {
    const progSrc = readSrc('src/components/progression/ProgressionToastHost.jsx');
    expect(progSrc).toContain('z-[60]');
    expect(progSrc).toContain('bottom-[calc(88px+env(safe-area-inset-bottom,0px))]');

    const tradeSrc = readSrc('src/components/exchange/TradeNotificationToastHost.jsx');
    expect(tradeSrc).toContain('z-[60]');
    expect(tradeSrc).toContain('bottom-[calc(88px+env(safe-area-inset-bottom,0px))]');

    const packsSrc = readSrc('src/pages/PokePacksPage.jsx');
    expect(packsSrc).toContain('z-[60]');
    expect(packsSrc).not.toContain('z-[80]');

    const catchSrc = readSrc('src/pages/PokemonCatch.tsx');
    expect(catchSrc).toContain('z-[60]');
  });

  it('renders Mewtwo and all Featured Pokémon sprites visibly (never trapped at opacity-0) with sprite fallbacks', () => {
    const mewtwo = FALLBACK_FEATURED_POKEMON.find((p) => p.species_id === 150);
    expect(mewtwo).toBeTruthy();
    expect(mewtwo.official_artwork_url).toContain('official-artwork/150.png');
    expect(mewtwo.front_default_sprite).toContain('/pokemon/150.png');

    const imgHtml = renderToStaticMarkup(
      createElement(PokemonImage, {
        officialArtworkUrl: mewtwo.official_artwork_url,
        frontSpriteUrl: mewtwo.front_default_sprite,
        alt: 'Mewtwo',
        eager: true,
      })
    );
    expect(imgHtml).toContain('official-artwork/150.png');
    expect(imgHtml).toContain('opacity-100');
    expect(imgHtml).not.toContain('opacity-0');
  });
});
