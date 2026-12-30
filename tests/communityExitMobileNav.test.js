import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import MobileBottomNav from '../src/components/MobileBottomNav.jsx';
import GlobalRouteNavGuard from '../src/components/GlobalRouteNavGuard.tsx';
import CommunityHubPage from '../src/pages/CommunityHubPage.jsx';
import { AuthProvider } from '../src/hooks/useAuth.jsx';
import { PokemonStorageProvider } from '../src/hooks/usePokemonStorage.jsx';
import { ProgressionProvider } from '../src/hooks/useProgression.jsx';
import { AudioProvider } from '../src/context/AudioContext.tsx';

function wrapProviders(node) {
  return React.createElement(
    AuthProvider,
    null,
    React.createElement(
      AudioProvider,
      null,
      React.createElement(
        ProgressionProvider,
        null,
        React.createElement(PokemonStorageProvider, null, node)
      )
    )
  );
}

describe('/community Floating Exit Overlap & 5-Slot Mobile Bottom Nav Fix', () => {
  it('renders strictly the 5 mobile bottom nav slots in exact order: Home -> Pokédex -> My Pokémon -> Friends -> Profile', () => {
    const html = renderToStaticMarkup(
      React.createElement(MobileBottomNav, { route: 'community', onNavigate: () => {} })
    );

    const slotMatches = [...html.matchAll(/data-nav-slot="([^"]+)"/g)].map((m) => m[1]);
    expect(slotMatches).toEqual(['Home', 'Pokédex', 'My Pokémon', 'Friends', 'Profile']);
    expect(html).toContain('grid-cols-5');
    expect(html).not.toContain('Exit');
  });

  it('suppresses floating GlobalRouteNavGuard on /community and hides floating Exit below 1060px on shared routes', () => {
    const communityGuard = renderToStaticMarkup(
      React.createElement(GlobalRouteNavGuard, { route: 'community', onNavigate: () => {} })
    );
    expect(communityGuard).toBe('');

    const pokedexGuard = renderToStaticMarkup(
      React.createElement(GlobalRouteNavGuard, { route: 'pokedex', onNavigate: () => {} })
    );
    expect(pokedexGuard).toContain('hidden min-[1060px]:flex');
    expect(pokedexGuard).toContain('hidden min-[1060px]:inline-flex');
  });

  it('renders Exit inside the /community top utility bar with safe-area insets and 76px+ bottom scroll clearance', () => {
    const html = renderToStaticMarkup(
      wrapProviders(React.createElement(CommunityHubPage, { onNavigate: () => {} }))
    );

    expect(html).toContain('data-testid="community-exit-btn"');
    expect(html).toContain('data-testid="community-scroll-container"');
    expect(html).toContain('pb-[calc(76px+env(safe-area-inset-bottom))]');
    expect(html).toContain('pt-[max(1rem,env(safe-area-inset-top))]');
    expect(html).toContain('pr-[max(1rem,env(safe-area-inset-right))]');
  });
});
