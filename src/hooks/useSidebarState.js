import { useCallback, useEffect, useState } from 'react';

export const SIDEBAR_STORAGE_KEY = 'poke_esports_sidebar_collapsed';
export const SIDEBAR_EVENT_NAME = 'poke-sidebar-change';
export const SIDEBAR_EXPANDED_WIDTH = 184;
export const SIDEBAR_COLLAPSED_WIDTH = 64;

/**
 * Safely reads persisted collapsed preference from localStorage (SSR-safe).
 */
export function readStoredSidebarCollapsed() {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

/**
 * Applies CSS variables and dataset attributes on documentElement so all
 * layout shells adjust smoothly without React context coupling.
 */
export function syncSidebarDocumentVars(collapsed) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.sidebarCollapsed = collapsed ? 'true' : 'false';
  root.style.setProperty(
    '--esports-sidebar-width',
    `${collapsed ? SIDEBAR_COLLAPSED_WIDTH : SIDEBAR_EXPANDED_WIDTH}px`
  );
}

if (typeof window !== 'undefined') {
  syncSidebarDocumentVars(readStoredSidebarCollapsed());
}

/**
 * Shared persistent state hook for the collapsible esports sidebar.
 * Synchronizes state across mounted instances, routes, tabs, and refreshes.
 */
export function useSidebarState() {
  const [collapsed, setCollapsedState] = useState(() => readStoredSidebarCollapsed());

  useEffect(() => {
    syncSidebarDocumentVars(collapsed);
  }, [collapsed]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    const handleCustomSync = (event) => {
      if (typeof event?.detail?.collapsed === 'boolean') {
        setCollapsedState(event.detail.collapsed);
      } else {
        setCollapsedState(readStoredSidebarCollapsed());
      }
    };

    const handleStorageSync = (event) => {
      if (!event.key || event.key === SIDEBAR_STORAGE_KEY) {
        setCollapsedState(readStoredSidebarCollapsed());
      }
    };

    window.addEventListener(SIDEBAR_EVENT_NAME, handleCustomSync);
    window.addEventListener('storage', handleStorageSync);
    return () => {
      window.removeEventListener(SIDEBAR_EVENT_NAME, handleCustomSync);
      window.removeEventListener('storage', handleStorageSync);
    };
  }, []);

  const setCollapsed = useCallback((nextValueOrUpdater) => {
    setCollapsedState((prev) => {
      const next =
        typeof nextValueOrUpdater === 'function'
          ? Boolean(nextValueOrUpdater(prev))
          : Boolean(nextValueOrUpdater);

      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
        } catch {
          // Ignore storage quota or private-mode errors cleanly
        }
        syncSidebarDocumentVars(next);
        window.dispatchEvent(new CustomEvent(SIDEBAR_EVENT_NAME, { detail: { collapsed: next } }));
      }
      return next;
    });
  }, []);

  const toggleCollapsed = useCallback(() => {
    setCollapsed((prev) => !prev);
  }, [setCollapsed]);

  return {
    collapsed,
    setCollapsed,
    toggleCollapsed,
  };
}
