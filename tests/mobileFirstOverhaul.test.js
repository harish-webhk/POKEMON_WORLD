import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { getDonationConfig, hasAnyDonationMethod } from '../src/config/donations.js';

const ROOT = path.resolve(process.cwd());
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

describe('Mobile-First UX Overhaul & Donations System', () => {
  it('configures safe-area viewport-fit=cover in index.html', () => {
    const html = read('index.html');
    expect(html).toContain('viewport-fit=cover');
  });

  it('uses overflow-x: clip, mobile 16px input guard, and hover media queries in index.css', () => {
    const css = read('src/styles/index.css');
    expect(css).toContain('overflow-x: clip');
    expect(css).toContain('font-size: 16px');
    expect(css).toContain('@media (hover: hover) and (pointer: fine)');
  });

  it('exposes a safe central donation configuration with no fake placeholder URLs', () => {
    const cfg = getDonationConfig();
    expect(cfg).toHaveProperty('upiId');
    expect(cfg).toHaveProperty('kofiUrl');
    expect(cfg).toHaveProperty('itchUrl');
    expect(cfg).toHaveProperty('razorpayUrl');
    expect(typeof hasAnyDonationMethod(cfg)).toBe('boolean');
    if (cfg.kofiUrl) expect(cfg.kofiUrl).toMatch(/^https?:\/\//);
    if (cfg.itchUrl) expect(cfg.itchUrl).toMatch(/^https?:\/\//);
    if (cfg.razorpayUrl) expect(cfg.razorpayUrl).toMatch(/^https?:\/\//);
  });

  it('mounts MobileTopBar and DonateSupportModal in App.jsx and hides desktop fallback audio on mobile', () => {
    const app = read('src/App.jsx');
    expect(app).toContain('MobileTopBar');
    expect(app).toContain('DonateSupportModal');
    expect(app).toContain('hidden md:block');
    expect(app).toContain('overflow-x-clip');
  });

  it('auto-hides MobileBottomNav on fullscreen interactive gameplay routes', () => {
    const nav = read('src/components/MobileBottomNav.jsx');
    expect(nav).toContain("'catch'");
    expect(nav).toContain("'battle'");
    expect(nav).toContain("'arena-3d'");
    expect(nav).toContain("'raid'");
    expect(nav).toContain("'gauntlet'");
  });

  it('fixes Home scroll cutoff and keeps Draft History solely inside the dedicated Draft History mode', () => {
    const home = read('src/pages/GameHomePage.jsx');
    const profile = read('src/pages/ProfilePage.jsx');
    const draft = read('src/components/draft/PokeDraftLanding.jsx');
    const community = read('src/pages/CommunityHubPage.jsx');

    expect(home).toContain('min-h-dvh md:h-dvh md:overflow-hidden');
    expect(home).not.toContain('home-mobile-draft-history');
    expect(home).toContain('openDonateSupportModal');
    expect(profile).not.toContain('DraftHistoryPanel');
    expect(draft).not.toContain('DraftHistoryPanel');
    expect(community).not.toContain("id: 'draft_history'");
    expect(community).not.toContain('DraftHistoryPanel');
  });

  it('uses compact 2-column grids and mobile bottom sheets on Pokédex and My Pokémon', () => {
    const pokedex = read('src/pages/PokemonCataloguePage.jsx');
    const squad = read('src/pages/SquadStoragePage.jsx');
    expect(pokedex).toContain('grid-cols-2');
    expect(pokedex).toContain('mobileFilterOpen');
    expect(squad).toContain('grid-cols-2');
    expect(squad).toContain('mobileActionPokemon');
  });

  it('prevents mobile scroll/pull-to-refresh during PokéCatch throws and adapts 3D camera FOV for portrait', () => {
    const catchPage = read('src/pages/PokemonCatch.tsx');
    const catchStage = read('src/components/catch/PokemonCatchARStage.jsx');
    const camCtrl = read('src/three/arena3d/Arena3DCameraController.js');
    expect(catchPage).toContain('touch-none overscroll-contain');
    expect(catchPage).toContain('h-[calc(100dvh-3.25rem-env(safe-area-inset-top))]');
    expect(catchStage).toContain('catch-instant-sprite');
    expect(camCtrl).toContain('aspect < 1');
  });

  it('merges mobile header audio into one icon-dropdown, hides floating mobile back buttons, and compacts Clash, Grid, and Arena 3D', () => {
    const topBar = read('src/components/MobileTopBar.tsx');
    const navGuard = read('src/components/GlobalRouteNavGuard.tsx');
    const clash = read('src/components/battle/clash/CardClashArena.jsx');
    const grid = read('src/pages/PokeGridPage.jsx');
    const arena3d = read('src/components/arena3d/Arena3DBattlefield.jsx');

    expect(topBar).toContain('variant="icon-dropdown"');
    expect(topBar).toContain('mobile-top-back-btn');
    expect(navGuard).toContain('hidden min-[1060px]:flex');
    expect(clash).toContain('grid-cols-2');
    expect(grid).toContain('max-w-[360px]');
    expect(grid).toContain('aspect-square');
    expect(arena3d).toContain('h-[36dvh]');
    expect(arena3d).toContain('min-h-[240px]');
    expect(arena3d).toContain('failIfMajorPerformanceCaveat: false');
    expect(arena3d).toContain('webglcontextlost');
    expect(arena3d).toContain('arena-3d-2d-fallback');

    const errorBoundary = read('src/components/RouteErrorBoundary.jsx');
    expect(errorBoundary).toContain('error-boundary-details-toggle');
    expect(errorBoundary).toContain('Error Details');

    const battleArena = read('src/pages/PokemonBattleArena.jsx');
    expect(battleArena).toContain('showReplacementModal && iNeedForcedSwitch && !isAnimatingTurn && !isRecalling');
    expect(battleArena).toContain('recallingSideBName');
  });

  it('recovers automatically from stale Vite chunks across main.jsx, App.jsx, RouteErrorBoundary, and vercel.json', () => {
    const main = read('src/main.jsx');
    const app = read('src/App.jsx');
    const eb = read('src/components/RouteErrorBoundary.jsx');
    const vercel = read('vercel.json');

    expect(main).toContain('vite:preloadError');
    expect(app).toContain('lazyWithRetry');
    expect(app).not.toContain('= lazy(');
    expect(eb).toContain('isChunkLoadError');
    expect(eb).toContain('triggerGuardedChunkReload');
    expect(vercel).toContain('no-cache, no-store, must-revalidate');
  });

  it('prevents mobile floating dock overlaps and locks 3D Battle Arenas to 100dvh in mobile landscape', () => {
    const dock = read('src/components/ui/PrimaryActionDock.tsx');
    const css = read('src/styles/index.css');
    const battleArena = read('src/pages/PokemonBattleArena.jsx');
    const arena2dLive = read('src/components/arena2d/Arena2DLiveBattle.jsx');
    const arena2dPage = read('src/pages/PokemonArena2DPage.jsx');
    const app = read('src/App.jsx');

    expect(dock).toContain('pl-primary-action-dock-mobile-sticky');
    expect(dock).toContain('(min-width: 768px) and (min-height: 541px)');
    expect(css).toContain('@media (orientation: landscape) and (max-height: 540px)');
    expect(css).toContain('.pl-primary-action-dock-mobile-sticky');
    expect(css).toContain('.battle-arena-root');
    expect(css).toContain('.arena3d-live-root');
    expect(battleArena).toContain('battle-landscape-top-hud');
    expect(battleArena).toContain('battle-arena-move-grid');
    expect(arena2dLive).toContain('arena3d-live-root');
    expect(arena2dLive).toContain('arena3d-live-hotbar');
    expect(arena2dPage).toContain('hide-mobile-landscape');
    expect(app).toContain('--mobile-sticky-bottom');
  });
});
