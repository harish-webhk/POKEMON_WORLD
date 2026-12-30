import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

vi.mock('../src/services/supabaseClient.js', () => ({
  isSupabaseConfigured: () => false,
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: null }, error: null })),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: () => {} } } })),
    },
    from: vi.fn(() => {
      const chain = {
        select: vi.fn(() => chain),
        or: vi.fn(() => chain),
        eq: vi.fn(() => chain),
        is: vi.fn(() => chain),
        order: vi.fn(() => chain),
        range: vi.fn(async () => ({ data: [], count: 0, error: null })),
      };
      return chain;
    }),
  },
}));

const {
  MAX_HISTORY_LENGTH,
  NavigationHistoryContext,
  popHistoryEntry,
  pushHistoryEntry,
  resolveFallbackDestination,
} = await import('../src/hooks/useNavigationHistory.jsx');

const { AuthProvider } = await import('../src/hooks/useAuth.jsx');
const { ProgressionProvider } = await import('../src/hooks/useProgression.jsx');
const { default: BackButton } = await import('../src/components/BackButton.jsx');
const { default: MatchFlowHeader } = await import('../src/components/MatchFlowHeader.jsx');
const { default: LoginPage } = await import('../src/pages/LoginPage.jsx');
const { default: RegisterPage } = await import('../src/pages/RegisterPage.jsx');
const { default: JoinRoomPage } = await import('../src/pages/JoinRoomPage.jsx');
const { default: PokemonCataloguePage } = await import('../src/pages/PokemonCataloguePage.jsx');
const { default: PokemonDetailPage } = await import('../src/pages/PokemonDetailPage.jsx');
const { default: AuctionEntryPage } = await import('../src/pages/AuctionEntryPage.jsx');
const { default: ModeLauncherHubPage } = await import('../src/pages/ModeLauncherHubPage.jsx');
const { default: PokemonArena2DPage } = await import('../src/pages/PokemonArena2DPage.jsx');
const { default: PokemonScalePage } = await import('../src/pages/PokemonScalePage.jsx');
const { default: ProfilePage } = await import('../src/pages/ProfilePage.jsx');

function withProviders(node, historyValue = { goBack: () => {}, canGoBack: false, getFallback: () => ({ route: 'home', param: null }) }) {
  return renderToStaticMarkup(
    createElement(
      AuthProvider,
      null,
      createElement(
        ProgressionProvider,
        null,
        createElement(NavigationHistoryContext.Provider, { value: historyValue }, node)
      )
    )
  );
}

describe('Global Back Button & Intelligent Navigation History', () => {
  it('resolves safe parent fallbacks for direct URL entry and refresh across all routes', () => {
    expect(resolveFallbackDestination('detail', { pokemonId: 25 })).toEqual({ route: 'pokedex', param: null });
    expect(resolveFallbackDestination('detail', { pokemonId: null })).toEqual({ route: 'home', param: null });
    expect(resolveFallbackDestination('pokedex')).toEqual({ route: 'home', param: null });
    expect(resolveFallbackDestination('draft-hub')).toEqual({ route: 'home', param: null });
    expect(resolveFallbackDestination('auction-hub')).toEqual({ route: 'home', param: null });
    expect(resolveFallbackDestination('arena-3d')).toEqual({ route: 'home', param: null });
    expect(resolveFallbackDestination('scale')).toEqual({ route: 'home', param: null });
    expect(resolveFallbackDestination('profile')).toEqual({ route: 'home', param: null });
    expect(resolveFallbackDestination('login')).toEqual({ route: 'home', param: null });
    expect(resolveFallbackDestination('register')).toEqual({ route: 'home', param: null });
    expect(resolveFallbackDestination('onboarding')).toEqual({ route: 'profile', param: null });
    expect(resolveFallbackDestination('draft-local')).toEqual({ route: 'draft-hub', param: null });
    expect(resolveFallbackDestination('auction-local')).toEqual({ route: 'auction-hub', param: null });
    expect(resolveFallbackDestination('create-room', { roomMode: 'draft' })).toEqual({ route: 'draft-hub', param: null });
    expect(resolveFallbackDestination('create-room', { roomMode: 'auction' })).toEqual({ route: 'auction-hub', param: null });
    expect(resolveFallbackDestination('join-room', { roomMode: 'draft' })).toEqual({ route: 'draft-hub', param: null });
    expect(resolveFallbackDestination('join-room', { roomMode: 'auction' })).toEqual({ route: 'auction-hub', param: null });
    expect(resolveFallbackDestination('lobby')).toEqual({ route: 'auction-hub', param: null });
    expect(resolveFallbackDestination('setup', { roomId: 'r1' })).toEqual({ route: 'lobby', param: 'r1' });
    expect(resolveFallbackDestination('setup', { roomId: null })).toEqual({ route: 'draft-hub', param: null });
    expect(resolveFallbackDestination('matchup', { roomId: 'r1' })).toEqual({ route: 'setup', param: 'r1' });
    expect(resolveFallbackDestination('draft', { roomId: 'r1' })).toEqual({ route: 'matchup', param: 'r1' });
    expect(resolveFallbackDestination('auction', { roomId: 'r1' })).toEqual({ route: 'lobby', param: 'r1' });
    expect(resolveFallbackDestination('team', { roomId: 'r1' })).toEqual({ route: 'auction', param: 'r1' });
    expect(resolveFallbackDestination('team-compare', { roomId: 'r1' })).toEqual({ route: 'draft', param: 'r1' });
    expect(resolveFallbackDestination('comparison', { roomId: 'r1' })).toEqual({ route: 'draft', param: 'r1' });
    expect(resolveFallbackDestination('battle', { roomId: 'r1' })).toEqual({ route: 'comparison', param: 'r1' });
    expect(resolveFallbackDestination('battle-results')).toEqual({ route: 'profile', param: null });
    expect(resolveFallbackDestination('results')).toEqual({ route: 'profile', param: null });
    expect(resolveFallbackDestination('unknown-route')).toEqual({ route: 'home', param: null });
  });

  it('pushes and pops history entries while preserving scrollY, preventing loops, and capping size', () => {
    let stack = [];
    stack = pushHistoryEntry(stack, { route: 'home', param: null }, 'pokedex', null, 120);
    expect(stack).toEqual([{ route: 'home', param: null, scrollY: 120 }]);

    // Identical route + param push is ignored (no duplicate self-loops)
    const unchanged = pushHistoryEntry(stack, { route: 'pokedex', param: null }, 'pokedex', null, 50);
    expect(unchanged).toEqual(stack);

    stack = pushHistoryEntry(stack, { route: 'pokedex', param: null }, 'detail', 6, 480);
    expect(stack).toHaveLength(2);

    // Pop from detail returns pokedex with preserved scrollY=480
    const firstPop = popHistoryEntry(stack, { route: 'detail', param: 6 });
    expect(firstPop.entry).toEqual({ route: 'pokedex', param: null, scrollY: 480 });
    expect(firstPop.remaining).toEqual([{ route: 'home', param: null, scrollY: 120 }]);

    // Loop prevention: if top of stack matches current route/param, it is skipped cleanly
    const staleStack = [
      { route: 'home', param: null, scrollY: 0 },
      { route: 'pokedex', param: null, scrollY: 200 },
    ];
    const skipped = popHistoryEntry(staleStack, { route: 'pokedex', param: null });
    expect(skipped.entry).toEqual({ route: 'home', param: null, scrollY: 0 });

    // Stack bounds check
    let largeStack = [];
    for (let i = 0; i < MAX_HISTORY_LENGTH + 15; i += 1) {
      largeStack = pushHistoryEntry(largeStack, { route: 'detail', param: i }, 'detail', i + 1, i * 10);
    }
    expect(largeStack.length).toBe(MAX_HISTORY_LENGTH);
  });

  it('renders accessible global BackButton styling with focus ring and aria-label', () => {
    const defaultMarkup = withProviders(createElement(BackButton, { fallbackRoute: 'home' }));
    expect(defaultMarkup).toContain('aria-label="Go back"');
    expect(defaultMarkup).toContain('Back');
    expect(defaultMarkup).toContain('focus-visible:ring-2');
    expect(defaultMarkup).toContain('#20E6F0');

    const customMarkup = withProviders(
      createElement(BackButton, { label: 'Back to Pokédex', fallbackRoute: 'pokedex' })
    );
    expect(customMarkup).toContain('aria-label="Go back: Back to Pokédex"');
    expect(customMarkup).toContain('Back to Pokédex');
  });

  it('renders BackButton cleanly across all primary pages and shared flow headers', () => {
    const catalogueMock = {
      filters: {
        search: '',
        generation: 'all',
        primaryType: 'all',
        secondaryType: 'all',
        legendaryStatus: 'all',
        mythicalStatus: 'all',
        formClassification: 'all',
        sortBy: 'dex',
        sortDirection: 'asc',
        page: 1,
        pageSize: 24,
      },
      updateFilter: () => {},
      resetFilters: () => {},
      items: [],
      totalCount: 0,
      totalPages: 1,
      stats: null,
      loading: false,
      error: null,
    };

    const routesToCheck = [
      withProviders(createElement(PokemonCataloguePage, { catalogue: catalogueMock, onSelectPokemon: () => {}, onNavigate: () => {} })),
      withProviders(createElement(PokemonDetailPage, { pokemonId: null, typeMatrix: null, onNavigate: () => {}, catalogue: catalogueMock })),
      withProviders(createElement(ModeLauncherHubPage, { mode: 'draft', onNavigate: () => {} })),
      withProviders(createElement(AuctionEntryPage, { onNavigate: () => {} })),
      withProviders(createElement(PokemonArena2DPage, { param: null, onNavigate: () => {} })),
      withProviders(createElement(PokemonScalePage, { onNavigate: () => {} })),
      withProviders(createElement(ProfilePage, { onNavigate: () => {} })),
      withProviders(createElement(LoginPage, { onNavigate: () => {} })),
      withProviders(createElement(RegisterPage, { onNavigate: () => {} })),
      withProviders(createElement(JoinRoomPage, { roomMode: 'draft', onNavigate: () => {} })),
      withProviders(createElement(MatchFlowHeader, { room: { id: 'r1', invite_code: 'ABC123', game_mode: 'draft' }, currentStep: 'setup', onNavigate: () => {} })),
    ];

    for (const html of routesToCheck) {
      expect(html).toContain('aria-label="Go back');
      expect(html).toContain('<svg');
    }
  });

  it('preserves non-destructive Back behavior on RoomLobbyPage and prevents raw ArrowLeft duplication', () => {
    const roomLobbySource = readFileSync(resolve('src/pages/RoomLobbyPage.jsx'), 'utf8');
    expect(roomLobbySource).toContain('<BackButton');
    expect(roomLobbySource).not.toMatch(/BackButton[^>]*onClick=\{handleLeave\}/);

    const filesUsingSharedBackButton = [
      'src/pages/PokemonCataloguePage.jsx',
      'src/pages/PokemonDetailPage.jsx',
      'src/pages/ModeLauncherHubPage.jsx',
      'src/pages/AuctionEntryPage.jsx',
      'src/pages/PokemonArena2DPage.jsx',
      'src/pages/PokemonScalePage.jsx',
      'src/pages/ProfilePage.jsx',
      'src/pages/LoginPage.jsx',
      'src/pages/RegisterPage.jsx',
      'src/pages/OnboardingPage.jsx',
      'src/pages/CreateRoomPage.jsx',
      'src/pages/JoinRoomPage.jsx',
      'src/pages/RoomLobbyPage.jsx',
      'src/pages/AuctionArenaPage.jsx',
      'src/pages/PlayerTeamPage.jsx',
      'src/pages/TeamComparisonPage.jsx',
      'src/components/battle/classic/ClassicBattleView.jsx',
      'src/pages/BattleResultsPage.jsx',
      'src/pages/LocalAuctionPage.jsx',
      'src/components/MatchFlowHeader.jsx',
      'src/components/draft/PokeDraftLanding.jsx',
      'src/components/draft/LocalDraftSetupPanel.jsx',
      'src/components/draft/DraftArenaView.jsx',
      'src/components/auction/AuctionLobbyPanel.jsx',
      'src/components/auction/LocalAuctionSetupPanel.jsx',
      'src/components/arena2d/Arena2DBattlePrep.jsx',
      'src/components/arena2d/Arena2DMatchResults.jsx',
      'src/components/arena2d/Arena2DModesHub.jsx',
      'src/components/arena2d/Arena2DTeamBuilder.jsx',
      'src/components/arena2d/Arena2DLiveBattle.jsx',
      'src/components/arena2d/ArenaBackButton.jsx',
      'src/components/scale/ScaleGameplayView.jsx',
      'src/components/scale/ScaleResultsView.jsx',
    ];

    for (const relPath of filesUsingSharedBackButton) {
      const content = readFileSync(resolve(relPath), 'utf8');
      expect(content).toMatch(/<(Arena)?BackButton\b/);
    }
  });
});
