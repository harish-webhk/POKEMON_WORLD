/**
 * Pokémon Legends — Single-Source Lazy Route Loaders & Predictive Prefetcher
 *
 * Every React.lazy(...) route in App.jsx shares the EXACT same dynamic import
 * factory as prefetchRoute(route), so hovering/focusing/touching a card downloads
 * the chunk before the click completes — eliminating multi-second route spinners.
 */

export const ROUTE_LOADERS = {
  pokedex: () => import('../pages/PokemonCataloguePage.jsx'),
  detail: () => import('../pages/PokemonDetailPage.jsx'),
  login: () => import('../pages/LoginPage.jsx'),
  register: () => import('../pages/RegisterPage.jsx'),
  onboarding: () => import('../pages/OnboardingPage.jsx'),
  profile: () => import('../pages/ProfilePage.jsx'),
  community: () => import('../pages/CommunityHubPage.jsx'),
  'friends-chat': () => import('../pages/FriendsChatPage.tsx'),
  'public-profile': () => import('../pages/PublicTrainerProfilePage.jsx'),
  'character-creator': () => import('../pages/TrainerCreatorPage.jsx'),
  'create-room': () => import('../pages/CreateRoomPage.jsx'),
  'join-room': () => import('../pages/JoinRoomPage.jsx'),
  lobby: () => import('../pages/RoomLobbyPage.jsx'),
  auction: () => import('../pages/AuctionArenaPage.jsx'),
  setup: () => import('../pages/MatchSetupPage.jsx'),
  matchup: () => import('../pages/TrainerMatchupPage.jsx'),
  draft: () => import('../pages/RandomDraftStagePage.jsx'),
  team: () => import('../pages/PlayerTeamPage.jsx'),
  'team-compare': () => import('../pages/TeamComparisonPage.jsx'),
  battle: () => import('../pages/BattleArenaPage.jsx'),
  'battle-results': () => import('../pages/BattleResultsPage.jsx'),
  comparison: () => import('../pages/PokemonComparisonPage.jsx'),
  'draft-hub': () => import('../pages/ModeLauncherHubPage.jsx'),
  'draft-local': () => import('../pages/LocalDraftPage.jsx'),
  'auction-local': () => import('../pages/LocalAuctionPage.jsx'),
  'auction-hub': () => import('../pages/AuctionEntryPage.jsx'),
  'arena-3d': () => import('../pages/PokemonArena2DPage.jsx'),
  raid: () => import('../pages/PokeRaidPage.tsx'),
  scale: () => import('../pages/PokemonScalePage.jsx'),
  gauntlet: () => import('../pages/GymGauntletPage.jsx'),
  pokequiz: () => import('../pages/PokeQuizPage.jsx'),
  fusion: () => import('../pages/PokeFusionLab.tsx'),
  pokepacks: () => import('../pages/PokePacksPage.jsx'),
  pokegrid: () => import('../pages/PokeGridPage.jsx'),
  catch: () => import('../pages/PokemonCatchPage.jsx'),
  squad: () => import('../pages/SquadStoragePage.jsx'),
  exchange: () => import('../pages/PokeExchangePage.jsx'),
  donate: () => import('../pages/Donate.tsx'),
  upgrade: () => import('../pages/Upgrade.tsx'),
  about: () => import('../pages/AboutDev.tsx'),
  privacy: () => import('../pages/PrivacyPolicyPage.tsx'),
  terms: () => import('../pages/TermsOfServicePage.tsx'),
  'not-found': () => import('../pages/NotFoundPage.tsx'),
  admin: () => import('../pages/AdminPanel.tsx'),
};

export type PrefetchableRoute = keyof typeof ROUTE_LOADERS;

const prefetchedSet = new Set<string>();
let arena3dWarmStarted = false;

function isSlowOrSaveDataConnection(): boolean {
  if (typeof navigator === 'undefined') return false;
  const conn = (navigator as any).connection;
  if (!conn) return false;
  if (conn.saveData) return true;
  const eff = String(conn.effectiveType || '').toLowerCase();
  return eff === 'slow-2g' || eff === '2g';
}

/**
 * Predictively prefetch a route chunk on hover/focus/touchStart.
 */
export function prefetchRoute(route: string): void {
  const key = String(route || '').trim();
  if (!key || prefetchedSet.has(key)) return;
  const loader = (ROUTE_LOADERS as Record<string, () => Promise<any>>)[key];
  if (!loader) return;
  prefetchedSet.add(key);
  void loader().catch(() => {
    prefetchedSet.delete(key);
  });
}

/**
 * Pre-warm Three.js + Arena 3D Live Battle modules while the user is on /arena-3d/prep
 * so clicking "CONTINUE • START BATTLE ->" opens immediately.
 */
export function prefetchArena3DBattle(): void {
  if (arena3dWarmStarted || isSlowOrSaveDataConnection()) return;
  arena3dWarmStarted = true;
  void Promise.allSettled([
    import('../components/arena3d/Arena3DBattlefield.jsx'),
    import('../three/arena3d/Arena3DEnvironment.js'),
    import('../lib/renderChain.ts'),
  ]);
}

/**
 * Silently warm the top lightweight routes ~1.5s after homepage paint during browser idle.
 * Intentionally skips heavy Three.js chunks and respects Save-Data / 2G connections.
 */
export function scheduleHomepageIdlePrefetch(): () => void {
  if (typeof window === 'undefined' || isSlowOrSaveDataConnection()) return () => {};
  let idleCancel: (() => void) | null = null;
  const timer = window.setTimeout(() => {
    const run = () => {
      prefetchRoute('draft-hub');
      prefetchRoute('pokegrid');
      prefetchRoute('community');
    };
    if (typeof (window as any).requestIdleCallback === 'function') {
      const id = (window as any).requestIdleCallback(run, { timeout: 2500 });
      idleCancel = () => (window as any).cancelIdleCallback?.(id);
    } else {
      run();
    }
  }, 1500);

  return () => {
    window.clearTimeout(timer);
    idleCancel?.();
  };
}
