import { createContext, useContext } from 'react';
import { resolveArena2DFallbackParam } from '../arena2d/arena2dNavigation.js';

export const NavigationHistoryContext = createContext(null);

/**
 * Resolves a safe contextual parent destination when the user opens a page
 * directly via URL / refresh (empty internal history), preventing dead ends or
 * accidental navigation outside the application.
 */
export function resolveFallbackDestination(
  route,
  { pokemonId = null, roomId = null, roomMode = 'draft' } = {}
) {
  switch (route) {
    case 'detail':
      return pokemonId ? { route: 'pokedex', param: null } : { route: 'home', param: null };
    case 'arena-3d':
    case 'arena-2d': {
      const subParam = typeof roomId === 'string' ? roomId.trim() : '';
      if (subParam) {
        return {
          route: 'arena-3d',
          param: resolveArena2DFallbackParam(subParam),
        };
      }
      return { route: 'home', param: null };
    }
    case 'pokedex':
    case 'draft-hub':
    case 'auction-hub':
    case 'scale':
    case 'gauntlet':
    case 'pokequiz':
    case 'fusion':
    case 'catch':
    case 'squad':
    case 'exchange':
    case 'pokepacks':
    case 'pokegrid':
    case 'profile':
    case 'community':
    case 'donate':
    case 'upgrade':
    case 'admin':
    case 'login':
    case 'register':
      return { route: 'home', param: null };
    case 'public-profile':
    case 'friends-chat':
      return { route: 'community', param: null };
    case 'onboarding':
    case 'character-creator':
      return { route: 'profile', param: null };
    case 'draft-local':
      return { route: 'draft-hub', param: null };
    case 'auction-local':
      return { route: 'auction-hub', param: null };
    case 'create-room':
    case 'join-room':
      return { route: roomMode === 'auction' ? 'auction-hub' : 'draft-hub', param: null };
    case 'lobby':
      return { route: 'auction-hub', param: null };
    case 'setup':
      return roomId ? { route: 'lobby', param: roomId } : { route: 'draft-hub', param: null };
    case 'matchup':
      return roomId ? { route: 'setup', param: roomId } : { route: 'draft-hub', param: null };
    case 'draft':
      return roomId ? { route: 'matchup', param: roomId } : { route: 'draft-hub', param: null };
    case 'auction':
      return roomId ? { route: 'lobby', param: roomId } : { route: 'auction-hub', param: null };
    case 'team':
      return roomId ? { route: 'auction', param: roomId } : { route: 'home', param: null };
    case 'team-compare':
      return roomId ? { route: 'draft', param: roomId } : { route: 'home', param: null };
    case 'comparison':
      return roomId ? { route: roomMode === 'auction' ? 'auction' : 'draft', param: roomId } : { route: 'home', param: null };
    case 'battle':
      return roomId ? { route: roomMode === 'auction' ? 'auction' : 'comparison', param: roomId } : { route: 'home', param: null };
    case 'battle-results':
    case 'results':
      return roomId
        ? { route: roomMode === 'auction' ? 'auction' : 'comparison', param: roomId }
        : { route: 'profile', param: null };
    case 'home':
    default:
      return { route: 'home', param: null };
  }
}

export const MAX_HISTORY_LENGTH = 50;
export const AUTH_FLOW_ROUTES = new Set(['onboarding', 'login', 'register']);

export function stripRoutesFromHistory(stack = [], routesToStrip = AUTH_FLOW_ROUTES) {
  if (!Array.isArray(stack) || stack.length === 0) return [];
  const skip = routesToStrip instanceof Set ? routesToStrip : new Set(routesToStrip || []);
  return stack.filter((entry) => entry?.route && !skip.has(entry.route));
}

export function pushHistoryEntry(stack = [], currentEntry, nextRoute, nextParam = null, scrollY = 0) {
  if (!currentEntry?.route) return stack;
  const sameAsTarget =
    currentEntry.route === nextRoute &&
    (currentEntry.param ?? null) === (nextParam ?? null);
  if (sameAsTarget) return stack;

  const entry = {
    route: currentEntry.route,
    param: currentEntry.param ?? null,
    scrollY: Number.isFinite(scrollY) ? scrollY : 0,
  };
  return [...stack.slice(-(MAX_HISTORY_LENGTH - 1)), entry];
}

export function popHistoryEntry(stack = [], currentEntry = null, options = {}) {
  const skipRoutes =
    options?.skipRoutes instanceof Set
      ? options.skipRoutes
      : new Set(options?.skipRoutes || []);
  const remaining = [...stack];
  while (remaining.length > 0) {
    const candidate = remaining.pop();
    if (!candidate?.route || skipRoutes.has(candidate.route)) {
      continue;
    }
    const isCurrent =
      currentEntry &&
      candidate.route === currentEntry.route &&
      (candidate.param ?? null) === (currentEntry.param ?? null);
    if (!isCurrent) {
      return { entry: candidate, remaining };
    }
  }
  return { entry: null, remaining: [] };
}

/**
 * Keeps the internal route stack synchronized when the user clicks browser Back/Forward.
 * If the target location exists in the recorded stack, returns the matched entry (including scrollY)
 * and trims the stack back down to that point.
 */
export function trimHistoryOnBrowserBack(stack = [], targetRoute, targetParam = null) {
  for (let i = stack.length - 1; i >= 0; i -= 1) {
    const item = stack[i];
    if (item.route === targetRoute && (item.param ?? null) === (targetParam ?? null)) {
      return {
        entry: item,
        remaining: stack.slice(0, i),
      };
    }
  }
  return { entry: null, remaining: stack };
}

export function useNavigationHistory() {
  return useContext(NavigationHistoryContext);
}
