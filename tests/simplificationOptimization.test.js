import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseHashRoute } from '../src/utils/routing.js';

describe('Product Simplification, Navigation & Performance Optimization', () => {
  it('removes redundant standalone pages and unused legacy panels', () => {
    const removedFiles = [
      'src/pages/ComparePokemonPage.jsx',
      'src/pages/BattleIntelligencePage.jsx',
      'src/components/MoveComparisonPanel.jsx',
      'src/components/StatComparisonChart.jsx',
      'src/components/PokemonNominationPanel.jsx',
      'src/components/PokemonDetailModal.jsx',
      'src/components/RandomPokemonReveal.jsx',
      'src/components/RandomDrawHistoryPanel.jsx',
      'src/hooks/useComparison.jsx',
    ];

    for (const relPath of removedFiles) {
      const absPath = path.resolve(process.cwd(), relPath);
      expect(fs.existsSync(absPath)).toBe(false);
    }

    // Core calculation engines remain preserved
    expect(
      fs.existsSync(path.resolve(process.cwd(), 'src/utils/battleIntelligence.js'))
    ).toBe(true);
    expect(
      fs.existsSync(path.resolve(process.cwd(), 'src/utils/typeEffectiveness.js'))
    ).toBe(true);
    expect(
      fs.existsSync(path.resolve(process.cwd(), 'src/utils/teamAnalysis.js'))
    ).toBe(true);
  });

  it('keeps top-level navigation focused and removes redundant routes', () => {
    const navbarSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/Navbar.jsx'),
      'utf8'
    );

    expect(navbarSource).toContain("id: 'home'");
    expect(navbarSource).toContain("id: 'pokedex'");
    expect(navbarSource).toContain("id: 'detail'");
    expect(navbarSource).toContain("id: 'auction-hub'");
    expect(navbarSource).toContain("id: 'draft-hub'");
    expect(navbarSource).toContain("id: 'active-room'");

    expect(navbarSource).not.toContain("id: 'compare'");
    expect(navbarSource).not.toContain("id: 'intelligence'");
    expect(navbarSource).not.toContain("id: 'team-compare'");

    // Removed standalone routes safely fall back to home, while active game & hub routes persist
    expect(parseHashRoute('#/compare').route).toBe('home');
    expect(parseHashRoute('#/intelligence/25').route).toBe('home');
    expect(parseHashRoute('#/auction-hub').route).toBe('auction-hub');
    expect(parseHashRoute('#/pokedraft').route).toBe('draft-hub');
    expect(parseHashRoute('#/team-compare/room-123')).toEqual({
      route: 'team-compare',
      pokemonId: null,
      roomId: 'room-123',
    });
    expect(parseHashRoute('#/pokemon/25')).toEqual({
      route: 'detail',
      pokemonId: 25,
      roomId: null,
    });

    // Homepage renders the widescreen Command Hub and keeps the primary routes visible
    const homeSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/pages/GameHomePage.jsx'),
      'utf8'
    );
    expect(homeSource).toContain('home-command-hub');
    expect(homeSource).toContain('QUICK LAUNCH');
    expect(homeSource).toContain('POKÉDRAFT');
    expect(homeSource).toContain('AUCTION');
    expect(homeSource).toContain('POKÉDEX');
    expect(homeSource).toContain("route: 'draft-hub'");
    expect(homeSource).toContain("route: 'auction-hub'");

    const expectedImages = [
      'public/images/bg-arena-ensemble.jpg',
      'public/images/card-pokedex-ash.jpg',
      'public/images/card-details-mewtwo.jpg',
      'public/images/card-auction-orb.jpg',
      'public/images/card-draft-charizards.jpg',
    ];
    for (const imgPath of expectedImages) {
      expect(fs.existsSync(path.resolve(process.cwd(), imgPath))).toBe(true);
    }

    const pokedexSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/pages/PokemonCataloguePage.jsx'),
      'utf8'
    );
    expect(pokedexSource).toContain('PokedexWorldBackdrop');

    const detailBgSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/pages/PokemonDetailPage.jsx'),
      'utf8'
    );
    expect(detailBgSource).toContain('PokedexWorldBackdrop');
  });

  it('defers Pokédex fetching on non-catalogue routes and uses lazy route code splitting', () => {
    const appSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/App.jsx'),
      'utf8'
    );
    expect(appSource).toContain("usePokemonCatalogue({ enabled: route === 'pokedex' })");
    expect(appSource).toContain('lazy(');
    expect(appSource).toContain('<Suspense');

    const hookSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/hooks/usePokemonCatalogue.js'),
      'utf8'
    );
    expect(hookSource).toContain('let cancelled = false;');
    expect(hookSource).toContain('if (!enabled) return;');

    const serviceSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/services/pokemonService.js'),
      'utf8'
    );
    expect(serviceSource).toContain('catalogueStatsCache');
    expect(serviceSource).toContain('catalogueCache');
  });

  it('memoizes PokemonCard, uses async image decoding, and embeds Battle Summary on Detail page', () => {
    const cardSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/PokemonCard.jsx'),
      'utf8'
    );
    expect(cardSource).toContain('export default memo(PokemonCard);');
    expect(cardSource).not.toContain('useComparison');

    const imageSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/PokemonImage.jsx'),
      'utf8'
    );
    expect(imageSource).toContain('decoding="async"');

    const detailSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/pages/PokemonDetailPage.jsx'),
      'utf8'
    );
    expect(detailSource).toContain('analyzePokemonBattleProfile');
    expect(detailSource).toContain('Battle Summary');
  });

  it('guards action handlers against rapid double submissions', () => {
    const checkedFiles = [
      { file: 'src/pages/CreateRoomPage.jsx', guard: 'if (submitting) return;' },
      { file: 'src/pages/JoinRoomPage.jsx', guard: 'if (submitting) return;' },
      { file: 'src/pages/MatchSetupPage.jsx', guard: 'setup.actionLoading' },
      { file: 'src/pages/TrainerMatchupPage.jsx', guard: 'if (setup.actionLoading) return;' },
      { file: 'src/pages/RandomDraftStagePage.jsx', guard: 'if (draft.actionLoading) return;' },
      { file: 'src/pages/AuctionArenaPage.jsx', guard: 'if (auction.actionLoading) return;' },
      { file: 'src/pages/ModeLauncherHubPage.jsx', guard: 'if (joining) return;' },
    ];

    for (const { file, guard } of checkedFiles) {
      const src = fs.readFileSync(path.resolve(process.cwd(), file), 'utf8');
      expect(src).toContain(guard);
    }
  });
});
