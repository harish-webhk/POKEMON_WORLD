import { lazy } from 'react';

const RELOAD_GUARD_KEY = 'pokedropin_chunk_reload_ts_v1';
const RELOAD_COOLDOWN_MS = 15000;

const CHUNK_ERROR_PATTERNS = [
  'Failed to fetch dynamically imported module',
  'Loading chunk',
  'Importing a module script failed',
  'error loading dynamically imported module',
  'ChunkLoadError',
  'Unable to preload CSS',
];

export function isChunkLoadError(error) {
  if (!error) return false;
  const msg = String(error?.message || error || '');
  const name = String(error?.name || '');
  return CHUNK_ERROR_PATTERNS.some(
    (pat) => msg.includes(pat) || name.includes(pat)
  );
}

/**
 * Triggers a single guarded page reload when a stale index.html attempts to
 * fetch a deleted Vite JS/CSS chunk after a Vercel redeployment.
 * Returns true if a reload was initiated, false if suppressed by the loop guard.
 */
export function triggerGuardedChunkReload() {
  if (typeof window === 'undefined') return false;
  try {
    const now = Date.now();
    const lastTs = Number(window.sessionStorage.getItem(RELOAD_GUARD_KEY) || 0);
    if (lastTs && now - lastTs < RELOAD_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage.setItem(RELOAD_GUARD_KEY, String(now));
    window.location.reload();
    return true;
  } catch {
    return false;
  }
}

/**
 * Wraps React.lazy with automatic single-reload recovery on stale Vite chunks.
 */
export function lazyWithRetry(importer) {
  return lazy(() =>
    importer().catch((err) => {
      if (isChunkLoadError(err) && triggerGuardedChunkReload()) {
        // Keep Suspense fallback visible while the browser reloads cleanly
        return new Promise(() => {});
      }
      throw err;
    })
  );
}
