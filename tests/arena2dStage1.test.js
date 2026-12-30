import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  ARENA_2D_MODES,
  ARENA_2D_WORLD,
  DEFAULT_ARENA_SPAWNS,
  clampToArenaBounds,
  computeArenaDistance,
  isPointInTallGrass,
  worldToMinimapPercent,
} from '../src/arena2d/arena2dConfig.js';
import Arena2DBattlefield from '../src/components/arena2d/Arena2DBattlefield.jsx';
import { AuthProvider } from '../src/hooks/useAuth.jsx';
import PokemonArena2DPage from '../src/pages/PokemonArena2DPage.jsx';
import { buildPathForRoute, parseHashRoute } from '../src/utils/routing.js';
import { buildRouteSeo, isIndexableRoute } from '../src/utils/seo.js';

describe('Pokémon Arena 2D — Stage 1 Foundation', () => {
  it('routes /arena-3d (and legacy /arena-2d redirect) and sub-modes cleanly without breaking existing routes', () => {
    expect(parseHashRoute('/arena-3d')).toEqual({
      route: 'arena-3d',
      pokemonId: null,
      roomId: null,
    });
    expect(parseHashRoute('/arena-2d')).toEqual({
      route: 'arena-3d',
      pokemonId: null,
      roomId: null,
    });
    expect(parseHashRoute('/arena-3d/cpu')).toEqual({
      route: 'arena-3d',
      pokemonId: null,
      roomId: 'cpu',
    });
    expect(buildPathForRoute('arena-3d')).toBe('/arena-3d');
    expect(buildPathForRoute('arena-3d', 'local')).toBe('/arena-3d/local');
    expect(isIndexableRoute('arena-3d')).toBe(true);
    expect(buildRouteSeo('arena-3d').title).toContain('Pokémon Arena 3D');
  });

  it('clamps coordinates to arena bounds, computes distances, detects tall grass, and maps minimap radar', () => {
    const clamped = clampToArenaBounds(-50, 9999);
    expect(clamped.x).toBe(ARENA_2D_WORLD.paddingX);
    expect(clamped.y).toBe(ARENA_2D_WORLD.height - ARENA_2D_WORLD.paddingY);

    expect(Math.round(computeArenaDistance(DEFAULT_ARENA_SPAWNS.A, DEFAULT_ARENA_SPAWNS.B))).toBe(512);
    expect(isPointInTallGrass({ x: 280, y: 95 })).toBe(true);
    expect(isPointInTallGrass({ x: 500, y: 290 })).toBe(false);

    const radar = worldToMinimapPercent({ x: 500, y: 290 });
    expect(radar.leftPct).toBe(50);
    expect(radar.topPct).toBe(50);
    expect(ARENA_2D_MODES.map((m) => m.key)).toEqual([
      'quick',
      'cpu',
      'online',
      'create',
      'join',
      'local',
    ]);
  });

  it('renders Arena2DBattlefield and PokemonArena2DPage SSR markup cleanly for Guest trainers', () => {
    const fieldHtml = renderToStaticMarkup(
      createElement(Arena2DBattlefield, {
        fighterA: { displayName: 'Charizard', primaryType: 'fire', maxHp: 150, currentHp: 120 },
        fighterB: { displayName: 'Blastoise', primaryType: 'water', maxHp: 155, currentHp: 155 },
      })
    );
    expect(fieldHtml).toContain('Charizard');
    expect(fieldHtml).toContain('Blastoise');
    expect(fieldHtml).toContain('Arena Radar');

    const pageHtml = renderToStaticMarkup(
      createElement(
        AuthProvider,
        null,
        createElement(PokemonArena2DPage, {
          param: null,
          onNavigate: vi.fn(),
        })
      )
    );
    expect(pageHtml).toContain('ARENA 3D');
    expect(pageHtml).toContain('Quick Battle');
    expect(pageHtml).toContain('VS CPU');
    expect(pageHtml).toContain('Story Mode');
    expect(pageHtml).toContain('Endless Tower');
    expect(pageHtml).toContain('Your Teams');
    expect(pageHtml).not.toContain('Card Packs');
    expect(pageHtml).toContain('Online');
    expect(pageHtml).toContain('Private Rooms • Invite Codes');

    const builderSubrouteHtml = renderToStaticMarkup(
      createElement(
        AuthProvider,
        null,
        createElement(PokemonArena2DPage, {
          param: 'quick',
          onNavigate: vi.fn(),
        })
      )
    );
    expect(builderSubrouteHtml).toContain('FIGHT!');
  });
});
