import { ARENA_STORY_CHAPTERS } from './arena2dProgression.js';

export const ARENA_2D_SESSION_STORAGE_KEY = 'pda_arena2d_nav_session_v1';

const ARENA_ROOM_UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Maps an Arena 3D URL sub-parameter (`/arena-3d/<param>`) to the internal screen ID
 * and initial builder mode. Recognizes live multiplayer room UUIDs and routes them
 * straight into the Online Multiplayer lobby hydrated to that room.
 */
export function resolveArena2DScreenFromParam(param = null) {
  const raw = typeof param === 'string' ? param.trim() : '';
  const normalized = raw.toLowerCase();
  if (ARENA_ROOM_UUID_RE.test(normalized)) {
    return { screen: 'online', builderMode: null, onlineRoomId: raw };
  }
  switch (normalized) {
    case 'quick':
    case 'cpu':
      return { screen: 'builder', builderMode: normalized };
    case 'builder':
      return { screen: 'builder', builderMode: null };
    case 'prep':
      return { screen: 'prep', builderMode: null };
    case 'handoff-p2':
      return { screen: 'handoff-p2', builderMode: 'local-p2' };
    case 'story':
    case 'tower':
    case 'teams':
    case 'online':
    case 'battle':
    case 'results':
      return { screen: normalized, builderMode: null };
    case 'packs':
      return { screen: 'home', builderMode: null };
    case 'local':
      return { screen: 'online', builderMode: null };
    default:
      return { screen: 'home', builderMode: null };
  }
}

/**
 * Maps internal Arena 3D screen + builder mode back to its canonical `/arena-2d/<param>` sub-parameter.
 */
export function resolveArena2DParamFromScreen(screen = 'home', builderMode = 'quick') {
  switch (screen) {
    case 'home':
      return null;
    case 'builder':
      if (builderMode === 'cpu' || builderMode === 'quick') return builderMode;
      return 'builder';
    case 'prep':
    case 'handoff-p2':
    case 'story':
    case 'tower':
    case 'teams':
    case 'packs':
    case 'online':
    case 'battle':
    case 'results':
      return screen;
    default:
      return null;
  }
}

/**
 * Resolves the safe contextual parent screen inside Arena 3D when history is empty
 * (e.g. direct URL entry or browser refresh), never jumping straight to App Home
 * unless already at the Arena 3D Main Menu.
 */
export function resolveArena2DParentScreen(screen = 'home', { builderMode = 'quick', mode = null } = {}) {
  const activeMode = mode || builderMode;
  switch (screen) {
    case 'results':
      if (activeMode === 'story') return 'story';
      if (activeMode === 'tower') return 'tower';
      if (activeMode === 'online') return 'online';
      return 'prep';
    case 'battle':
      if (activeMode === 'story') return 'story';
      if (activeMode === 'tower') return 'tower';
      if (activeMode === 'online') return 'online';
      return 'prep';
    case 'prep':
      if (activeMode === 'story') return 'story';
      if (activeMode === 'tower') return 'tower';
      if (activeMode === 'online') return 'online';
      return 'builder';
    case 'handoff-p2':
      return 'online';
    case 'builder':
      if (builderMode === 'local-p2') return 'handoff-p2';
      if (builderMode === 'local-p1') return 'online';
      return 'home';
    case 'story':
    case 'tower':
    case 'teams':
    case 'packs':
    case 'online':
      return 'home';
    case 'home':
    default:
      return null;
  }
}

/**
 * Returns the route param fallback for top-level `resolveFallbackDestination('arena-2d', { roomId })`.
 */
export function resolveArena2DFallbackParam(subParam = null) {
  const normalized = typeof subParam === 'string' ? subParam.trim().toLowerCase() : '';
  if (!normalized) return null;
  const { screen, builderMode } = resolveArena2DScreenFromParam(normalized);
  if (screen === 'home') return null;
  const parentScreen = resolveArena2DParentScreen(screen, {
    builderMode: builderMode || 'quick',
  });
  return parentScreen ? resolveArena2DParamFromScreen(parentScreen, builderMode || 'quick') : null;
}

/**
 * Resolves the mode-aware Continue action descriptor for Victory and Defeat screens.
 * Never invents non-existent chapters or silently restarts an unconfirmed match.
 */
export function resolveArena2DResultContinueAction({
  mode = 'quick',
  didWin = false,
  storyChapter = null,
  towerFloorClearedPrompt = null,
} = {}) {
  if (mode === 'story') {
    const currentStage = Number(storyChapter?.stage || 0);
    const nextChapter =
      didWin && currentStage > 0
        ? ARENA_STORY_CHAPTERS.find((c) => c.stage === currentStage + 1) || null
        : null;
    if (nextChapter) {
      return {
        type: 'next-story-stage',
        chapter: nextChapter,
        label: `Continue · Stage ${nextChapter.stage}`,
        ariaLabel: `Continue to Story Stage ${nextChapter.stage}: ${nextChapter.title}`,
      };
    }
    return {
      type: 'story-hub',
      chapter: null,
      label: didWin ? 'Continue · Story Complete' : 'Continue to Story Mode',
      ariaLabel: 'Continue to Story Campaign',
    };
  }

  if (mode === 'tower') {
    if (didWin && towerFloorClearedPrompt?.nextFloor) {
      return {
        type: 'next-tower-floor',
        nextFloor: towerFloorClearedPrompt.nextFloor,
        label: `Continue · Floor #${towerFloorClearedPrompt.nextFloor}`,
        ariaLabel: `Continue to Endless Tower Floor ${towerFloorClearedPrompt.nextFloor}`,
      };
    }
    return {
      type: 'tower-hub',
      nextFloor: null,
      label: 'Continue to Endless Tower',
      ariaLabel: 'Continue to Endless Tower',
    };
  }

  if (mode === 'online') {
    return {
      type: 'online-hub',
      label: 'Continue to Online Hub',
      ariaLabel: 'Continue to Online and Local Hub',
    };
  }

  return {
    type: 'battle-prep',
    label: 'Continue',
    ariaLabel: 'Continue to Battle Preparation',
  };
}

/**
 * Provides human-friendly contextual labels for Arena 3D Back buttons.
 */
export function getArena2DBackLabel(previousScreen = null, { mode = 'quick' } = {}) {
  switch (previousScreen) {
    case 'home':
      return 'Back to Arena Home';
    case 'builder':
      return 'Back to Team Selection';
    case 'prep':
      return 'Back to Battle Prep';
    case 'results':
      return 'Back to Match Results';
    case 'story':
      return 'Back to Story Mode';
    case 'tower':
      return 'Back to Endless Tower';
    case 'teams':
      return 'Back to Your Teams';
    case 'online':
      return 'Back to Online Hub';
    case 'handoff-p2':
      return 'Back to Handoff';
    default:
      if (mode === 'story') return 'Back to Story Mode';
      if (mode === 'tower') return 'Back to Endless Tower';
      return 'Back';
  }
}

export function loadArena2DNavSession() {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return null;
    const raw = window.sessionStorage.getItem(ARENA_2D_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function saveArena2DNavSession(payload) {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    window.sessionStorage.setItem(ARENA_2D_SESSION_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors cleanly
  }
}
