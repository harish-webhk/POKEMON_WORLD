import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { GAME_GALLERY_ITEMS } from '../src/components/GameSelectionGallery.jsx';
import { buildPathForRoute, parseHashRoute } from '../src/utils/routing.js';

describe('Restored Pokémon Game Selection Gallery', () => {
  it('defines all active game cards with valid local artwork and fallback images', () => {

    const titles = GAME_GALLERY_ITEMS.map((item) => item.title);
    expect(titles).toEqual(['Pokédex', 'Pokémon Details', 'PokéDraft', 'PokéAuction', 'Pokémon Arena 3D', 'Pokémon Scale', 'PokéFusion Lab', 'PokéPacks', 'PokéQuiz', 'PokéGrid', 'Pokémon Catch', 'PokéExchange']);

    const routes = GAME_GALLERY_ITEMS.map((item) => item.route);
    expect(routes).toEqual(['pokedex', 'detail', 'draft-hub', 'auction-hub', 'arena-3d', 'scale', 'fusion', 'pokepacks', 'pokequiz', 'pokegrid', 'catch', 'exchange']);

    for (const item of GAME_GALLERY_ITEMS) {
      const primaryDisk = path.resolve(process.cwd(), 'public', item.image.replace(/^\//, ''));
      const fallbackDisk = path.resolve(process.cwd(), 'public', item.fallbackImage.replace(/^\//, ''));
      expect(fs.existsSync(primaryDisk)).toBe(true);
      expect(fs.existsSync(fallbackDisk)).toBe(true);
    }
  });

  it('connects all cards to valid existing application routes', () => {
    const expectedPaths = {
      pokedex: '/pokedex',
      detail: '/pokemon',
      'draft-hub': '/pokedraft',
      'auction-hub': '/auction-hub',
      'arena-3d': '/arena-3d',
      scale: '/scale',
      fusion: '/fusion',
      pokepacks: '/pokepacks',
      pokequiz: '/pokequiz',
      pokegrid: '/pokegrid',
      catch: '/catch',
      exchange: '/exchange',
    };

    for (const item of GAME_GALLERY_ITEMS) {
      const targetPath = buildPathForRoute(item.route);
      expect(targetPath).toBe(expectedPaths[item.route]);
      expect(parseHashRoute(targetPath).route).toBe(item.route);
    }
  });

  it('renders widescreen GameHomePage hub and preserves GameSelectionGallery artwork & shine styles', () => {
    const homeSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/pages/GameHomePage.jsx'),
      'utf8'
    );
    expect(homeSource).toContain('home-command-hub');
    expect(homeSource).toContain('home-all-modes-grid');
    expect(homeSource).toContain('PointerCompanion');
    expect(homeSource).toContain('POKÉDRAFT // COMPETITIVE');
    expect(homeSource).toContain('POKÉAUCTION // LIVE BIDDING');

    const gallerySource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/GameSelectionGallery.jsx'),
      'utf8'
    );
    expect(gallerySource).toContain('/images/card-pokedex-ash.jpg');
    expect(gallerySource).toContain('/images/card-details-anime.jpg');
    expect(gallerySource).toContain('/images/card-auction-anime.jpg');
    expect(gallerySource).toContain('gallery-cursor-shine');
    expect(gallerySource).toContain('--cursor-x');
    expect(gallerySource).toContain('--shine-opacity');

    const cssSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/styles/index.css'),
      'utf8'
    );
    expect(cssSource).toContain('linear-gradient(108deg');
    expect(cssSource).toContain('mix-blend-mode:soft-light');
    expect(cssSource).not.toContain('plus-lighter');
    expect(cssSource).toContain('.lobby-page { min-height:max(100dvh,760px); position:relative; isolation:isolate; overflow-x:hidden; background:transparent; }');
    expect(cssSource).toContain('.lobby-vignette');

    const appSource = fs.readFileSync(path.resolve(process.cwd(), 'src/App.jsx'), 'utf8');
    expect(appSource).toContain("route !== 'home' && route !== 'donate'");
    expect(appSource).toMatch(/<PokemonCataloguePage[\s\r\n]+catalogue=\{catalogue\}/);
    expect(appSource).toMatch(/<PokemonDetailPage[\s\S]*?catalogue=\{detailDiscovery\}/);
  });
});
