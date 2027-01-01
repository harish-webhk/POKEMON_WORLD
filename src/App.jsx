import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { lazyWithRetry } from './utils/lazyWithRetry.js';
import { AuthProvider, useAuth } from './hooks/useAuth.jsx';
import { PokemonStorageProvider } from './hooks/usePokemonStorage.jsx';
import { TradeNotificationsProvider } from './hooks/useTradeNotifications.jsx';
import { ProgressionProvider, useProgression } from './hooks/useProgression.jsx';
import { ProPassProvider } from './context/ProPassContext.tsx';
import { AudioProvider } from './context/AudioContext.tsx';
import { initAudioEngine, setRouteBgm } from './lib/audioEngine.ts';
import { ROUTE_LOADERS, scheduleHomepageIdlePrefetch } from './lib/routePrefetch.ts';
import GlobalRouteNavGuard from './components/GlobalRouteNavGuard.tsx';
import AudioControls from './components/AudioControls.tsx';
import {
  AUTH_FLOW_ROUTES,
  NavigationHistoryContext,
  popHistoryEntry,
  pushHistoryEntry,
  resolveFallbackDestination,
  stripRoutesFromHistory,
  trimHistoryOnBrowserBack,
} from './hooks/useNavigationHistory.jsx';
import { usePokemonCatalogue } from './hooks/usePokemonCatalogue.js';
import { useTypeEffectiveness } from './hooks/useTypeEffectiveness.js';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import RouteErrorBoundary from './components/RouteErrorBoundary.jsx';
import ProgressionToastHost from './components/progression/ProgressionToastHost.jsx';
import TradeNotificationToastHost from './components/exchange/TradeNotificationToastHost.jsx';
import FeedbackReportModal, {
  OPEN_FEEDBACK_MODAL_EVENT,
  openFeedbackModal,
} from './components/FeedbackReportModal.tsx';
import DonateSupportModal, {
  DONATE_MODAL_OPEN_EVENT,
} from './components/DonateSupportModal.tsx';
import MobileTopBar from './components/MobileTopBar.tsx';
import ModerationEnforcementOverlay from './components/ModerationEnforcementOverlay.tsx';
import { trackModeEvent } from './lib/modeAnalytics.ts';
import MobileBottomNav from './components/MobileBottomNav.jsx';
import GameHomePage from './pages/GameHomePage.jsx';
import LoadingScreen from './components/LoadingScreen.tsx';
import {
  initBackgroundMusic,
  playSound,
  setMusicThemeForRoute,
} from './services/soundManager.js';
import { updateTrainerPresence } from './services/presenceService.js';
import {
  buildPathForRoute,
  parseAppLocation,
} from './utils/routing.js';
import { applySeoToDocument, buildRouteSeo } from './utils/seo.js';

const ProUpgradeModal = lazyWithRetry(() => import('./components/pro/ProUpgradeModal.tsx'));

const TYPE_MATRIX_ROUTES = new Set([
  'pokedex',
  'detail',
  'draft',
  'draft-local',
  'auction',
  'auction-local',
  'team',
  'team-compare',
  'comparison',
  'battle',
  'battle-results',
  'results',
  'arena-3d',
  'raid',
  'gauntlet',
  'fusion',
  'squad',
]);

const PokemonCataloguePage = lazyWithRetry(ROUTE_LOADERS.pokedex);
const PokemonDetailPage = lazyWithRetry(ROUTE_LOADERS.detail);
const LoginPage = lazyWithRetry(ROUTE_LOADERS.login);
const RegisterPage = lazyWithRetry(ROUTE_LOADERS.register);
const OnboardingPage = lazyWithRetry(ROUTE_LOADERS.onboarding);
const ProfilePage = lazyWithRetry(ROUTE_LOADERS.profile);
const CommunityHubPage = lazyWithRetry(ROUTE_LOADERS.community);
const FriendsChatPage = lazyWithRetry(ROUTE_LOADERS['friends-chat']);
const PublicTrainerProfilePage = lazyWithRetry(ROUTE_LOADERS['public-profile']);
const TrainerCreatorPage = lazyWithRetry(ROUTE_LOADERS['character-creator']);
const CreateRoomPage = lazyWithRetry(ROUTE_LOADERS['create-room']);
const JoinRoomPage = lazyWithRetry(ROUTE_LOADERS['join-room']);
const RoomLobbyPage = lazyWithRetry(ROUTE_LOADERS.lobby);
const AuctionArenaPage = lazyWithRetry(ROUTE_LOADERS.auction);
const MatchSetupPage = lazyWithRetry(ROUTE_LOADERS.setup);
const TrainerMatchupPage = lazyWithRetry(ROUTE_LOADERS.matchup);
const RandomDraftStagePage = lazyWithRetry(ROUTE_LOADERS.draft);
const PlayerTeamPage = lazyWithRetry(ROUTE_LOADERS.team);
const TeamComparisonPage = lazyWithRetry(ROUTE_LOADERS['team-compare']);
const BattleArenaPage = lazyWithRetry(ROUTE_LOADERS.battle);
const BattleResultsPage = lazyWithRetry(ROUTE_LOADERS['battle-results']);
const PokemonComparisonPage = lazyWithRetry(ROUTE_LOADERS.comparison);
const ModeLauncherHubPage = lazyWithRetry(ROUTE_LOADERS['draft-hub']);
const LocalDraftPage = lazyWithRetry(ROUTE_LOADERS['draft-local']);
const LocalAuctionPage = lazyWithRetry(ROUTE_LOADERS['auction-local']);
const AuctionEntryPage = lazyWithRetry(ROUTE_LOADERS['auction-hub']);
const PokemonArena2DPage = lazyWithRetry(ROUTE_LOADERS['arena-3d']);
const PokeRaidPage = lazyWithRetry(ROUTE_LOADERS.raid);
const PokemonScalePage = lazyWithRetry(ROUTE_LOADERS.scale);
const GymGauntletPage = lazyWithRetry(ROUTE_LOADERS.gauntlet);
const PokeQuizPage = lazyWithRetry(ROUTE_LOADERS.pokequiz);
const PokeFusionLabPage = lazyWithRetry(ROUTE_LOADERS.fusion);
const PokePacksPage = lazyWithRetry(ROUTE_LOADERS.pokepacks);
const PokeGridPage = lazyWithRetry(ROUTE_LOADERS.pokegrid);
const PokemonCatchPage = lazyWithRetry(ROUTE_LOADERS.catch);
const SquadStoragePage = lazyWithRetry(ROUTE_LOADERS.squad);
const PokeExchangePage = lazyWithRetry(ROUTE_LOADERS.exchange);
const DonatePage = lazyWithRetry(ROUTE_LOADERS.donate);
const UpgradePage = lazyWithRetry(ROUTE_LOADERS.upgrade);
const AboutDevPage = lazyWithRetry(ROUTE_LOADERS.about);
const PrivacyPolicyPage = lazyWithRetry(ROUTE_LOADERS.privacy);
const TermsOfServicePage = lazyWithRetry(ROUTE_LOADERS.terms);
const NotFoundPage = lazyWithRetry(ROUTE_LOADERS['not-found']);
const AdminPanel = lazyWithRetry(ROUTE_LOADERS.admin);

const SIDEBAR_ROUTES = new Set([
  'home',
  'pokedex',
  'detail',
  'draft-hub',
  'auction-hub',
  'arena-3d',
  'scale',
  'gauntlet',
  'pokequiz',
  'fusion',
  'catch',
  'squad',
  'exchange',
  'pokepacks',
  'pokegrid',
  'profile',
  'community',
  'public-profile',
  'character-creator',
]);

const APP_SHELL_SIDEBAR_ROUTES = new Set([
  'draft-hub',
  'auction-hub',
  'arena-3d',
  'scale',
  'gauntlet',
  'pokequiz',
  'fusion',
  'catch',
  'squad',
  'exchange',
  'pokepacks',
  'pokegrid',
  'profile',
  'community',
  'public-profile',
  'character-creator',
]);

function RouteLoadingFallback() {
  return <LoadingScreen />;
}

function ArenaShell() {
  const initial = parseAppLocation();
  const [route, setRoute] = useState(initial.route);
  const [activePokemonId, setActivePokemonId] = useState(initial.pokemonId);
  const [activeRoomId, setActiveRoomId] = useState(initial.roomId);
  const [localDraftParam, setLocalDraftParam] = useState(
    initial.route === 'draft-local' ? initial.roomId : null
  );
  const [localAuctionParam, setLocalAuctionParam] = useState(
    initial.route === 'auction-local' ? initial.roomId : null
  );
  const [arena2DParam, setArena2DParam] = useState(
    initial.route === 'arena-3d' ? initial.roomId : null
  );
  const [raidParam, setRaidParam] = useState(
    initial.route === 'raid' ? initial.roomId : null
  );
  const [scaleParam, setScaleParam] = useState(
    initial.route === 'scale' ? initial.roomId : null
  );
  const [pokePacksParam, setPokePacksParam] = useState(
    initial.route === 'pokepacks' ? initial.roomId : null
  );
  const [exchangeParam, setExchangeParam] = useState(
    initial.route === 'exchange' ? initial.roomId : null
  );
  const [publicTrainerParam, setPublicTrainerParam] = useState(
    initial.route === 'public-profile' ? initial.roomId : null
  );
  const [friendsChatParam, setFriendsChatParam] = useState(
    initial.route === 'friends-chat' ? initial.roomId : null
  );
  const [roomMode, setRoomMode] = useState('draft');
  const [cataloguePreset, setCataloguePreset] = useState(null);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [donateModalOpen, setDonateModalOpen] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onOpenFeedback = () => setFeedbackOpen(true);
    const onOpenDonate = () => setDonateModalOpen(true);
    window.addEventListener(OPEN_FEEDBACK_MODAL_EVENT, onOpenFeedback);
    window.addEventListener(DONATE_MODAL_OPEN_EVENT, onOpenDonate);
    return () => {
      window.removeEventListener(OPEN_FEEDBACK_MODAL_EVENT, onOpenFeedback);
      window.removeEventListener(DONATE_MODAL_OPEN_EVENT, onOpenDonate);
    };
  }, []);

  useEffect(() => {
    if (route && route !== 'not-found') {
      trackModeEvent('mode_opened', route);
    }
  }, [route]);

  const catalogue = usePokemonCatalogue({ enabled: route === 'pokedex' });
  const detailDiscovery = usePokemonCatalogue({ enabled: route === 'detail' });
  const { typeMatrix, loading: databaseLoading, error: databaseError } = useTypeEffectiveness({
    enabled: TYPE_MATRIX_ROUTES.has(route),
  });
  const {
    passwordRecoveryMode,
    needsOnboarding,
    isRegistered,
    user,
    loading: authLoading,
    profileLoading,
  } = useAuth();
  const { loading: progressionLoading } = useProgression();
  const [showLoadingScreen, setShowLoadingScreen] = useState(true);

  useEffect(() => {
    if (route !== 'home') return undefined;
    return scheduleHomepageIdlePrefetch();
  }, [route]);

  const initialParam =
    initial.pokemonId ?? initial.roomId ?? null;
  const currentEntryRef = useRef({ route: initial.route, param: initialParam });
  const historyStackRef = useRef([]);
  const lastNavFromBackRef = useRef(false);
  const [canGoBack, setCanGoBack] = useState(false);

  useEffect(() => {
    initAudioEngine();
    initBackgroundMusic();
  }, []);

  // Context-aware background music theme & real BGM track crossfade on route change
  useEffect(() => {
    const effectiveRoute =
      route === 'arena-3d' && arena2DParam
        ? `arena-3d/${String(arena2DParam).toLowerCase()}`
        : route;
    setMusicThemeForRoute(route);
    setRouteBgm(effectiveRoute);
  }, [route, arena2DParam]);

  // Reliable presence heartbeat for authenticated trainers
  useEffect(() => {
    if (!isRegistered || !user?.id) return undefined;
    const modeMap = {
      draft: 'pokedraft',
      'draft-local': 'pokedraft',
      auction: 'pokeauction',
      'auction-local': 'pokeauction',
      'arena-3d': 'arena',
      scale: 'scale',
      fusion: 'fusion_lab',
      catch: 'pokemon_catch',
      squad: 'squad_storage',
      exchange: 'pokeexchange',
      pokepacks: 'pokepacks',
      pokegrid: 'pokegrid',
    };
    const activeGameMode = modeMap[route] || null;
    const status = activeGameMode ? 'in_game' : 'online';
    updateTrainerPresence(status, activeGameMode, activeRoomId || null);

    const intervalId = window.setInterval(() => {
      updateTrainerPresence(status, activeGameMode, activeRoomId || null);
    }, 35000);

    const handleBeforeUnload = () => {
      updateTrainerPresence('offline', null, null);
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [isRegistered, user?.id, route, activeRoomId]);

  // Upgrade legacy hash URLs and legacy /arena-2d URLs cleanly to /arena-3d History URLs and listen for back/forward navigation
  useEffect(() => {
    if (
      initial.fromLegacyHash ||
      (typeof window !== 'undefined' && window.location.pathname.startsWith('/arena-2d'))
    ) {
      const upgraded = buildPathForRoute(
        initial.route,
        initial.pokemonId || initial.roomId
      );
      window.history.replaceState({}, '', upgraded);
    }

    const syncFromLocation = () => {
      const next = parseAppLocation(window.location.pathname, window.location.hash);
      const nextParam = next.pokemonId ?? next.roomId ?? null;
      const matched = trimHistoryOnBrowserBack(
        historyStackRef.current,
        next.route,
        nextParam
      );
      if (matched.entry) {
        historyStackRef.current = matched.remaining;
        setCanGoBack(matched.remaining.length > 0);
      }
      lastNavFromBackRef.current = Boolean(matched.entry);
      currentEntryRef.current = { route: next.route, param: nextParam };
      setRoute(next.route);
      if (next.pokemonId) setActivePokemonId(next.pokemonId);
      if (next.route === 'draft-local') setLocalDraftParam(next.roomId || null);
      else if (next.route === 'auction-local') setLocalAuctionParam(next.roomId || null);
      else if (next.route === 'arena-3d') {
        setArena2DParam(next.roomId || null);
        if (window.location.pathname.startsWith('/arena-2d')) {
          window.history.replaceState({}, '', buildPathForRoute('arena-3d', next.roomId || null));
        }
      }
      else if (next.route === 'scale') setScaleParam(next.roomId || null);
      else if (next.route === 'pokepacks') setPokePacksParam(next.roomId || null);
      else if (next.route === 'exchange') setExchangeParam(next.roomId || null);
      else if (next.route === 'public-profile') setPublicTrainerParam(next.roomId || null);
      else if (next.route === 'friends-chat') setFriendsChatParam(next.roomId || null);
      else if (next.roomId) setActiveRoomId(next.roomId);

      if (typeof matched.entry?.scrollY === 'number') {
        const targetY = matched.entry.scrollY;
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            window.scrollTo({ top: targetY, behavior: 'auto' });
          });
        });
      }
    };

    window.addEventListener('popstate', syncFromLocation);
    window.addEventListener('hashchange', syncFromLocation);
    return () => {
      window.removeEventListener('popstate', syncFromLocation);
      window.removeEventListener('hashchange', syncFromLocation);
    };
  }, []);

  useEffect(() => {
    if (passwordRecoveryMode) {
      setRoute('login');
      window.history.pushState({}, '', '/login');
    }
  }, [passwordRecoveryMode]);

  const navigate = useCallback((nextRoute, param = null, options = {}) => {
    const prevEntry = currentEntryRef.current;
    const isSameLocation =
      prevEntry.route === nextRoute &&
      (prevEntry.param ?? null) === (param ?? null);

    if (!options?.fromBack && !options?.replace && !isSameLocation) {
      lastNavFromBackRef.current = false;
      // Never record transient onboarding route on the Back stack
      if (prevEntry.route !== 'onboarding') {
        const scrollY = typeof window !== 'undefined' ? window.scrollY || 0 : 0;
        const nextStack = pushHistoryEntry(
          historyStackRef.current,
          prevEntry,
          nextRoute,
          param,
          scrollY
        );
        historyStackRef.current = nextStack;
        setCanGoBack(nextStack.length > 0);
      }
    } else if (options?.fromBack) {
      lastNavFromBackRef.current = true;
    }

    currentEntryRef.current = { route: nextRoute, param: param ?? null };
    if (!isSameLocation) {
      playSound('ui.navigate');
    }
    setRoute(nextRoute);

    if (nextRoute === 'detail') setActivePokemonId(param ?? null);
    else if (nextRoute === 'pokedex' && param) {
      if (typeof param === 'string') {
        if (param === 'legendary') {
          setCataloguePreset({ key: Date.now(), primaryType: 'all', legendaryStatus: 'legendary', mythicalStatus: 'all', formClassification: 'all' });
        } else if (param === 'mythical') {
          setCataloguePreset({ key: Date.now(), primaryType: 'all', legendaryStatus: 'all', mythicalStatus: 'mythical', formClassification: 'all' });
        } else if (param === 'mega') {
          setCataloguePreset({ key: Date.now(), primaryType: 'all', legendaryStatus: 'all', mythicalStatus: 'all', formClassification: 'mega' });
        } else {
          setCataloguePreset({ key: Date.now(), primaryType: param, legendaryStatus: 'all', mythicalStatus: 'all', formClassification: 'all' });
        }
      } else if (typeof param === 'object') {
        setCataloguePreset({
          key: Date.now(),
          primaryType: param.primaryType || 'all',
          legendaryStatus: param.legendaryStatus || 'all',
          mythicalStatus: param.mythicalStatus || 'all',
          formClassification: param.formClassification || 'all',
        });
      }
    } else if (nextRoute === 'create-room' && (param === 'auction' || param === 'draft')) {
      setRoomMode(param);
    } else if (nextRoute === 'join-room' && (param === 'auction' || param === 'draft')) {
      setRoomMode(param);
    } else if (nextRoute === 'auction-hub' || nextRoute === 'auction' || nextRoute === 'auction-local') {
      setRoomMode('auction');
    } else if (nextRoute === 'draft-hub' || nextRoute === 'draft' || nextRoute === 'draft-local') {
      setRoomMode('draft');
    } else if (
      ['setup', 'matchup', 'lobby', 'team', 'team-compare', 'comparison', 'battle', 'battle-results'].includes(nextRoute) &&
      param
    ) {
      setActiveRoomId(param);
    }
    if (nextRoute === 'draft-local') {
      setLocalDraftParam(param || null);
    } else if (nextRoute === 'auction-local') {
      setLocalAuctionParam(param || null);
    } else if (nextRoute === 'arena-3d' || nextRoute === 'arena-2d') {
      nextRoute = 'arena-3d';
      setArena2DParam(param || null);
    } else if (nextRoute === 'raid') {
      setRaidParam(param || null);
    } else if (nextRoute === 'scale') {
      setScaleParam(param || null);
    } else if (nextRoute === 'pokepacks') {
      setPokePacksParam(param || null);
    } else if (nextRoute === 'exchange') {
      setExchangeParam(param || null);
    } else if (nextRoute === 'public-profile') {
      setPublicTrainerParam(param || null);
    } else if (nextRoute === 'friends-chat') {
      setFriendsChatParam(param || null);
    } else if (['draft', 'auction'].includes(nextRoute) && param) {
      setActiveRoomId(param);
    }

    const targetPath = buildPathForRoute(nextRoute, param);
    if (window.location.pathname !== targetPath || window.location.hash) {
      if (options?.fromBack || options?.replace) {
        window.history.replaceState({ appRoute: nextRoute, appParam: param ?? null }, '', targetPath);
      } else {
        window.history.pushState({ appRoute: nextRoute, appParam: param ?? null }, '', targetPath);
      }
    }

    if (typeof options?.restoreScrollY === 'number') {
      const targetY = options.restoreScrollY;
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          window.scrollTo({ top: targetY, behavior: 'auto' });
        });
      });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const getFallback = useCallback(
    (explicitFallbackRoute = null, explicitFallbackParam = null) => {
      const currentRoute = currentEntryRef.current.route;
      const currentParam = currentEntryRef.current.param;
      const contextual = resolveFallbackDestination(currentRoute, {
        pokemonId: activePokemonId,
        roomId: currentParam || activeRoomId,
        roomMode,
      });
      if (
        explicitFallbackRoute &&
        explicitFallbackRoute !== currentRoute &&
        explicitFallbackRoute !== 'home' &&
        (contextual.route === 'home' || explicitFallbackParam != null || currentRoute === 'lobby' || currentRoute === 'setup' || currentRoute === 'matchup' || currentRoute === 'battle' || currentRoute === 'battle-results')
      ) {
        return {
          route: explicitFallbackRoute,
          param: explicitFallbackParam ?? contextual.param ?? null,
        };
      }
      if (
        contextual.route === currentRoute &&
        (contextual.param ?? null) === (currentParam ?? null)
      ) {
        return { route: 'home', param: null };
      }
      return contextual;
    },
    [activePokemonId, activeRoomId, roomMode]
  );

  const goBack = useCallback(
    (fallbackRoute = null, fallbackParam = null) => {
      const current = currentEntryRef.current;
      // Already-signed-in & onboarded users should never back-step into onboarding/login/register
      const skipRoutes = isRegistered && !needsOnboarding ? AUTH_FLOW_ROUTES : null;
      const { entry: candidate, remaining } = popHistoryEntry(
        historyStackRef.current,
        current,
        skipRoutes ? { skipRoutes } : undefined
      );

      if (candidate) {
        historyStackRef.current = remaining;
        setCanGoBack(remaining.length > 0);
        navigate(candidate.route, candidate.param ?? null, {
          fromBack: true,
          restoreScrollY: candidate.scrollY,
        });
        return;
      }

      historyStackRef.current = [];
      setCanGoBack(false);
      const fallback = getFallback(fallbackRoute, fallbackParam);
      navigate(fallback.route, fallback.param ?? null, { fromBack: true });
    },
    [getFallback, navigate, isRegistered, needsOnboarding]
  );

  const navigationHistoryValue = useMemo(
    () => ({
      goBack,
      canGoBack,
      getFallback,
      isReturningBack: () => lastNavFromBackRef.current,
    }),
    [goBack, canGoBack, getFallback]
  );

  // Purge completed auth/onboarding routes from back stack once onboarding finishes
  useEffect(() => {
    if (isRegistered && !needsOnboarding) {
      const cleaned = stripRoutesFromHistory(historyStackRef.current, AUTH_FLOW_ROUTES);
      if (cleaned.length !== historyStackRef.current.length) {
        historyStackRef.current = cleaned;
        setCanGoBack(cleaned.length > 0);
      }
    }
  }, [isRegistered, needsOnboarding]);

  // Automatically direct newly signed-in / verified users to onboarding,
  // and prevent already-onboarded users from re-entering starter selection
  useEffect(() => {
    if (needsOnboarding && (route === 'profile' || route === 'login' || route === 'register')) {
      navigate('onboarding', null, { replace: true });
    } else if (!needsOnboarding && isRegistered && route === 'onboarding') {
      const cleaned = stripRoutesFromHistory(historyStackRef.current, AUTH_FLOW_ROUTES);
      historyStackRef.current = cleaned;
      setCanGoBack(cleaned.length > 0);
      // If user hit browser Back onto /onboarding after completing setup, send them cleanly to Home
      const target = lastNavFromBackRef.current ? 'home' : 'profile';
      navigate(target, null, { replace: true });
    }
  }, [needsOnboarding, isRegistered, route, navigate]);

  // Update canonical URL, Open Graph tags, robots policy & JSON-LD per route
  useEffect(() => {
    applySeoToDocument(buildRouteSeo(route, { pokemonId: activePokemonId }));
  }, [route, activePokemonId]);

  const isPokeDraftWallpaperRoute =
    route === 'draft-hub' ||
    route === 'matchup' ||
    route === 'draft' ||
    route === 'draft-local' ||
    route === 'comparison' ||
    ((route === 'create-room' || route === 'join-room' || route === 'setup' || route === 'lobby' || route === 'results') &&
      roomMode !== 'auction');

  const isAuctionWallpaperRoute =
    route === 'auction-hub' ||
    route === 'auction' ||
    route === 'auction-local' ||
    ((route === 'create-room' || route === 'join-room' || route === 'setup' || route === 'lobby') &&
      roomMode === 'auction');

  const routeWallpaperUrl = isPokeDraftWallpaperRoute
    ? "url('/assets/pokedraft/pokedraft-ash-roster-bg.jpg')"
    : isAuctionWallpaperRoute
      ? "url('/assets/auction/auction-legendary-grid-bg.jpg')"
      : route === 'gauntlet'
      ? "url('/assets/gauntlet/gauntlet-leaders-bg.jpg')"
      : route === 'pokedex' || route === 'detail'
        ? "url('/assets/pokedex/pokedex-world-bg.jpg')"
        : route === 'pokegrid'
          ? "url('/assets/pokegrid/pokegrid-starters-bg.jpg')"
          : route === 'arena-3d'
            ? "url('/assets/arena/arena-3d-battle-bg.png')"
            : route === 'catch'
              ? "url('/assets/backgrounds/catch-starters-bg.jpg')"
              : route === 'raid'
                ? "url('/assets/raid/pokeraid-tier-bg.jpg')"
                : route === 'exchange'
                  ? "url('/assets/exchange/exchange-capsule-grid.png')"
                  : route === 'pokepacks'
                    ? "url('/assets/pokepacks/pokepacks-ex-grid-bg.png')"
                    : route === 'fusion' || route === 'onboarding'
                      ? "url('/assets/lab/pokelab-three-pods-bg.png')"
                      : route === 'pokequiz'
                        ? "url('/assets/quiz/pokequiz-dynamic-bg.jpg')"
                        : route === 'home'
                          ? "url('/assets/homepage/homepage-starters-mega-bg.jpg')"
                          : "url('/images/cozy-pokemon-bg.png')";

  return (
    <NavigationHistoryContext.Provider value={navigationHistoryValue}>
    {showLoadingScreen && (
      <LoadingScreen
        authLoading={authLoading}
        profileLoading={profileLoading}
        progressionLoading={progressionLoading}
        databaseLoading={databaseLoading}
        lockedBackgroundUrl={isPokeDraftWallpaperRoute ? '/assets/pokedraft/pokedraft-ash-roster-bg.jpg' : null}
        onComplete={() => setShowLoadingScreen(false)}
      />
    )}
    <div
      aria-hidden={showLoadingScreen || undefined}
      style={{
        '--mobile-sticky-bottom': ['catch', 'battle', 'arena-3d', 'raid', 'gauntlet'].includes(route)
          ? '0px'
          : 'calc(4.15rem + env(safe-area-inset-bottom, 0px))',
      }}
      className={`app-shell relative min-h-dvh overflow-x-clip bg-transparent text-slate-100 ${
        showLoadingScreen ? 'invisible overflow-hidden max-h-dvh' : ''
      }`}
    >
      <MobileTopBar route={route} onNavigate={navigate} />
      {/* Persistent Global Full-Bleed Wallpaper (locked per route on frame 1 so Suspense/loading never flashes a conflicting background) */}
      <div
        aria-hidden="true"
        data-testid="global-wallpaper-layer"
        className="fixed inset-0 -z-20 bg-cover bg-center bg-no-repeat bg-fixed pointer-events-none"
        style={{ backgroundImage: routeWallpaperUrl, transform: 'none' }}
      />
      {route === 'home' && (
        <div
          aria-hidden="true"
          data-testid="desktop-homepage-background"
          className="fixed inset-0 bg-cover bg-center bg-no-repeat bg-fixed pointer-events-none -z-[19]"
          style={{
            backgroundImage: "url('/assets/homepage/homepage-starters-mega-bg.jpg')",
            backgroundSize: 'cover',
            backgroundPosition: 'center center',
            backgroundRepeat: 'no-repeat',
            backgroundAttachment: 'fixed',
            transform: 'none',
          }}
        />
      )}
      <div
        aria-hidden="true"
        data-testid="global-readability-scrim"
        className={`fixed inset-0 -z-10 pointer-events-none ${
          isPokeDraftWallpaperRoute || isAuctionWallpaperRoute || route === 'gauntlet' || route === 'pokegrid' || route === 'raid' || route === 'exchange' || route === 'pokepacks' || route === 'fusion' || route === 'onboarding' || route === 'pokequiz'
            ? 'bg-[rgba(10,15,28,0.72)]'
            : route === 'home'
              ? 'bg-[rgba(10,15,28,0.56)]'
              : 'bg-gradient-to-b from-[#070b14]/45 via-[#070b14]/25 to-[#070b14]/55'
        }`}
      />
      {route === 'home' && <GameHomePage onNavigate={navigate} />}

      <div
        className={`w-full flex-1 min-w-0 ${
          route === 'home'
            ? ''
            : route === 'upgrade'
              ? 'pt-[calc(3.5rem+env(safe-area-inset-top))] pb-[calc(5.75rem+env(safe-area-inset-bottom))] md:p-0'
            : route === 'catch'
              ? 'pt-[calc(3.25rem+env(safe-area-inset-top))] md:pt-0'
            : ['battle', 'arena-3d'].includes(route)
              ? 'mobile-landscape-battle-wrapper pt-[calc(3.25rem+env(safe-area-inset-top))] pb-[calc(1.5rem+env(safe-area-inset-bottom))] md:pt-0 md:pb-0'
            : ['raid', 'gauntlet'].includes(route)
              ? 'mobile-landscape-battle-wrapper pt-[calc(3.5rem+env(safe-area-inset-top))] pb-[calc(2rem+env(safe-area-inset-bottom))] md:pt-0 md:pb-0'
              : 'pt-[calc(3.5rem+env(safe-area-inset-top))] pb-[calc(5.75rem+env(safe-area-inset-bottom))] md:pt-0 md:pb-16'
        }`}
      >
      <RouteErrorBoundary routeKey={route} onGoHome={() => navigate('home')}>
      <Suspense fallback={<RouteLoadingFallback />}>
        {route === 'pokedex' && (
          <PokemonCataloguePage
            catalogue={catalogue}
            onSelectPokemon={(id) => navigate('detail', id)}
            onNavigate={navigate}
            initialPreset={cataloguePreset}
          />
        )}

        {route === 'detail' && (
          <PokemonDetailPage
            pokemonId={activePokemonId}
            typeMatrix={typeMatrix}
            onNavigate={navigate}
            catalogue={detailDiscovery}
          />
        )}

        {route === 'auction-hub' && (
          <AuctionEntryPage onNavigate={navigate} />
        )}

        {route === 'auction-local' && (
          <LocalAuctionPage
            param={localAuctionParam}
            typeMatrix={typeMatrix}
            onNavigate={navigate}
          />
        )}

        {route === 'draft-hub' && (
          <ModeLauncherHubPage mode="draft" onNavigate={navigate} />
        )}

        {route === 'draft-local' && (
          <LocalDraftPage
            param={localDraftParam}
            typeMatrix={typeMatrix}
            onNavigate={navigate}
          />
        )}

        {route === 'arena-3d' && (
          <PokemonArena2DPage
            param={arena2DParam}
            typeMatrix={typeMatrix}
            onNavigate={navigate}
          />
        )}

        {route === 'raid' && (
          <PokeRaidPage
            param={raidParam}
            typeMatrix={typeMatrix}
            onNavigate={navigate}
          />
        )}

        {route === 'scale' && (
          <PokemonScalePage
            param={scaleParam}
            onNavigate={navigate}
          />
        )}

        {route === 'gauntlet' && (
          <GymGauntletPage
            typeMatrix={typeMatrix}
            onNavigate={navigate}
          />
        )}

        {route === 'pokequiz' && (
          <PokeQuizPage roomId={activeRoomId} onNavigate={navigate} />
        )}

        {route === 'fusion' && (
          <PokeFusionLabPage
            typeMatrix={typeMatrix}
            onNavigate={navigate}
          />
        )}

        {route === 'pokepacks' && (
          <PokePacksPage
            param={pokePacksParam}
            onNavigate={navigate}
          />
        )}

        {route === 'pokegrid' && (
          <PokeGridPage onNavigate={navigate} />
        )}

        {route === 'catch' && (
          <PokemonCatchPage onNavigate={navigate} />
        )}

        {route === 'squad' && (
          <SquadStoragePage onNavigate={navigate} />
        )}

        {route === 'exchange' && (
          <PokeExchangePage param={exchangeParam} onNavigate={navigate} />
        )}

        {route === 'donate' && <DonatePage onNavigate={navigate} />}

        {route === 'upgrade' && <UpgradePage onNavigate={navigate} />}

        {route === 'about' && <AboutDevPage onNavigate={navigate} />}

        {route === 'privacy' && <PrivacyPolicyPage onNavigate={navigate} />}

        {route === 'terms' && <TermsOfServicePage onNavigate={navigate} />}

        {route === 'not-found' && <NotFoundPage onNavigate={navigate} />}

        {route === 'admin' && <AdminPanel onNavigate={navigate} />}

        {route === 'login' && <LoginPage onNavigate={navigate} />}

      {route === 'register' && <RegisterPage onNavigate={navigate} />}

      {route === 'onboarding' && (
        <ProtectedRoute requireOnboarding={false} onNavigate={navigate}>
          <OnboardingPage onNavigate={navigate} />
        </ProtectedRoute>
      )}

      {route === 'profile' && <ProfilePage onNavigate={navigate} />}

      {route === 'community' && <CommunityHubPage onNavigate={navigate} />}

      {route === 'friends-chat' && (
        <FriendsChatPage
          initialFriendId={friendsChatParam}
          onNavigate={navigate}
        />
      )}

      {route === 'public-profile' && (
        <PublicTrainerProfilePage
          trainerIdentifier={publicTrainerParam}
          onNavigate={navigate}
        />
      )}

      {route === 'character-creator' && <TrainerCreatorPage onNavigate={navigate} />}

      {route === 'create-room' && (
        <ProtectedRoute onNavigate={navigate}>
          <CreateRoomPage roomMode={roomMode} onNavigate={navigate} />
        </ProtectedRoute>
      )}

      {route === 'join-room' && (
        <ProtectedRoute onNavigate={navigate}>
          <JoinRoomPage roomMode={roomMode} onNavigate={navigate} />
        </ProtectedRoute>
      )}

      {route === 'setup' && (
        <ProtectedRoute onNavigate={navigate}>
          <MatchSetupPage roomId={activeRoomId} onNavigate={navigate} />
        </ProtectedRoute>
      )}

      {route === 'matchup' && (
        <ProtectedRoute onNavigate={navigate}>
          <TrainerMatchupPage roomId={activeRoomId} onNavigate={navigate} />
        </ProtectedRoute>
      )}

      {route === 'draft' && (
        <ProtectedRoute onNavigate={navigate}>
          <RandomDraftStagePage
            roomId={activeRoomId}
            typeMatrix={typeMatrix}
            onNavigate={navigate}
          />
        </ProtectedRoute>
      )}

      {route === 'lobby' && (
        <ProtectedRoute onNavigate={navigate}>
          <RoomLobbyPage roomId={activeRoomId} onNavigate={navigate} />
        </ProtectedRoute>
      )}

      {route === 'auction' && (
        <ProtectedRoute onNavigate={navigate}>
          <AuctionArenaPage
            roomId={activeRoomId}
            typeMatrix={typeMatrix}
            onNavigate={navigate}
          />
        </ProtectedRoute>
      )}

      {route === 'team' && (
        <ProtectedRoute onNavigate={navigate}>
          <PlayerTeamPage
            roomId={activeRoomId}
            typeMatrix={typeMatrix}
            onNavigate={navigate}
          />
        </ProtectedRoute>
      )}

        {route === 'team-compare' && (
          <ProtectedRoute onNavigate={navigate}>
            <TeamComparisonPage
              roomId={activeRoomId}
              typeMatrix={typeMatrix}
              onNavigate={navigate}
            />
          </ProtectedRoute>
        )}

        {route === 'comparison' && (
          <ProtectedRoute onNavigate={navigate}>
            <PokemonComparisonPage
              roomId={activeRoomId}
              typeMatrix={typeMatrix}
              onNavigate={navigate}
            />
          </ProtectedRoute>
        )}

        {route === 'battle' && (
          <ProtectedRoute onNavigate={navigate}>
            <BattleArenaPage
              roomId={activeRoomId}
              typeMatrix={typeMatrix}
              onNavigate={navigate}
            />
          </ProtectedRoute>
        )}

        {(route === 'battle-results' || route === 'results') && (
          <ProtectedRoute onNavigate={navigate}>
            <BattleResultsPage
              roomId={activeRoomId}
              typeMatrix={typeMatrix}
              onNavigate={navigate}
            />
          </ProtectedRoute>
        )}
      </Suspense>
      </RouteErrorBoundary>
      </div>

      <ProgressionToastHost />
      <TradeNotificationToastHost
        onOpenReceipt={(receiptId) => navigate('exchange', `receipt/${receiptId}`)}
      />
      <FeedbackReportModal open={feedbackOpen} onClose={() => setFeedbackOpen(false)} />
      <DonateSupportModal
        open={donateModalOpen}
        onClose={() => setDonateModalOpen(false)}
        onNavigate={navigate}
      />
      <ModerationEnforcementOverlay />
      <Suspense fallback={null}>
        <ProUpgradeModal onNavigate={navigate} />
      </Suspense>
      {![
        'home',
        'community',
        'friends-chat',
        'pokegrid',
        'scale',
        'draft',
        'draft-local',
        'draft-hub',
        'auction',
        'battle',
        'arena-3d',
        'raid',
        'exchange',
        'pokedex',
        'detail',
        'upgrade',
      ].includes(route) && (
        <div
          data-testid="app-fallback-audio-controls"
          className="hidden md:block hide-mobile-landscape fixed top-[max(0.75rem,env(safe-area-inset-top))] right-4 z-[66] pointer-events-auto"
        >
          <AudioControls variant="compact" />
        </div>
      )}
      <GlobalRouteNavGuard route={route} onNavigate={navigate} />

      {route !== 'home' && route !== 'donate' && route !== 'upgrade' && route !== 'about' && route !== 'admin' && route !== 'draft' && route !== 'draft-local' && route !== 'pokegrid' && route !== 'friends-chat' && route !== 'raid' && route !== 'battle' && route !== 'arena-3d' && route !== 'catch' && (
        <footer
          data-testid="global-site-footer"
          className={`relative z-10 border-t border-white/15 bg-[#0d1422]/60 backdrop-blur-md mt-8 w-full ${
            route === 'gauntlet' ? 'hide-mobile-landscape ' : ''
          }${
            [
              'draft-hub',
              'auction-hub',
              'gauntlet',
              'pokepacks',
              'pokequiz',
              'exchange',
              'arena-2d',
              'matchup',
              'lobby',
              'create-room',
            ].includes(route)
              ? 'pb-[calc(96px+env(safe-area-inset-bottom,0px))] md:pb-[calc(108px+env(safe-area-inset-bottom,0px))]'
              : 'pb-[calc(84px+env(safe-area-inset-bottom,0px))] md:pb-4'
          }`}
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-300">
            <div className="flex items-center gap-2.5">
              <img
                src="/pokedropin-logo.png"
                alt="PokéDropIn"
                className="h-6 sm:h-7 w-auto object-contain select-none pointer-events-none shrink-0"
              />
              <span className="hidden sm:inline">— Competitive Pokédex, PokéDraft, PokéRaid &amp; 3D Battle Hub</span>
            </div>
            <nav aria-label="Footer navigation" className="flex flex-wrap items-center gap-4">
              {[
                { href: '/', route: 'home', label: 'Home' },
                { href: '/pokedex', route: 'pokedex', label: 'Pokédex' },
                { href: '/pokemon', route: 'detail', label: 'Pokémon Details' },
                { href: '/auction-hub', route: 'auction-hub', label: 'Pokémon Auction' },
                { href: '/pokedraft', route: 'draft-hub', label: 'PokéDraft' },
                { href: '/scale', route: 'scale', label: 'Pokémon Scale' },
                { href: '/fusion', route: 'fusion', label: 'PokéFusion Lab' },
                { href: '/catch', route: 'catch', label: 'Pokémon Catch' },
                { href: '/squad', route: 'squad', label: 'My Squad' },
                { href: '/exchange', route: 'exchange', label: 'PokéExchange' },
                { href: '/pokepacks', route: 'pokepacks', label: 'PokéPacks' },
                { href: '/pokegrid', route: 'pokegrid', label: 'PokéGrid' },
                { href: '/about', route: 'about', label: 'About Dev' },
                { href: '/privacy', route: 'privacy', label: 'Privacy Policy' },
                { href: '/terms', route: 'terms', label: 'Terms of Service' },
              ].map((lnk) => (
                <a
                  key={lnk.href}
                  href={lnk.href}
                  onClick={(e) => {
                    e.preventDefault();
                    navigate(lnk.route);
                  }}
                  className="hover:text-amber-300 transition-colors"
                >
                  {lnk.label}
                </a>
              ))}
              <button
                type="button"
                data-testid="footer-report-feedback-btn"
                onClick={() => openFeedbackModal()}
                className="text-cyan-300 hover:text-amber-300 font-semibold transition-colors cursor-pointer"
              >
                Report Bug / Feedback
              </button>
            </nav>
          </div>
          <div className="max-w-7xl mx-auto px-4 sm:px-6 pb-3 pt-1 border-t border-white/10">
            <p
              data-testid="fan-project-disclaimer"
              className="text-[10px] leading-relaxed text-slate-400/85 text-center sm:text-left"
            >
              Unofficial fan project. Pokémon and all related names/characters are trademarks of Nintendo, Game Freak, and The Pokémon Company.
            </p>
          </div>
        </footer>
      )}
      {route !== 'battle' && route !== 'arena-3d' && (
        <MobileBottomNav route={route} onNavigate={navigate} />
      )}
    </div>
    </NavigationHistoryContext.Provider>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AudioProvider>
        <ProgressionProvider>
          <PokemonStorageProvider>
            <TradeNotificationsProvider>
              <ProPassProvider>
                <RouteErrorBoundary>
                  <ArenaShell />
                </RouteErrorBoundary>
              </ProPassProvider>
            </TradeNotificationsProvider>
          </PokemonStorageProvider>
        </ProgressionProvider>
      </AudioProvider>
    </AuthProvider>
  );
}
