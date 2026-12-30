/**
 * Pokémon Legends — Zero-Dependency Stale-While-Revalidate (SWR) Cache
 * & In-Flight Request Deduplication Layer
 *
 * Layers:
 *  1. Memory Map (0ms synchronous reads, automatic TTL)
 *  2. localStorage (`pl_fc_v1:*` for small metadata: profile, progression, friends, unread, type matrix)
 *  3. IndexedDB (`pl_fast_cache_idb_v1` for large payloads: PokéAPI species/pokemon/moves JSON)
 *
 * Security guardrail: NEVER store hidden/secret match answers (e.g. PokéScale active target) here.
 */

export const CACHE_SCHEMA_VERSION = 'v1';
const LS_PREFIX = `pl_fc_${CACHE_SCHEMA_VERSION}:`;
const IDB_NAME = `pl_fast_cache_idb_${CACHE_SCHEMA_VERSION}`;
const IDB_STORE = 'entries';

export const PROFILE_CACHE_KEY = 'pl_profile_cache_v1';

interface CacheEnvelope<T = any> {
  v: string;
  ts: number;
  data: T;
}

const memoryStore = new Map<string, CacheEnvelope>();
const inFlightStore = new Map<string, Promise<any>>();
let idbPromise: Promise<IDBDatabase | null> | null = null;

function openFastCacheDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (idbPromise) return idbPromise;
  idbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return idbPromise;
}

async function idbGet<T>(key: string): Promise<CacheEnvelope<T> | null> {
  const db = await openFastCacheDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(key);
      req.onsuccess = () => {
        const val = req.result;
        if (val && val.v === CACHE_SCHEMA_VERSION && typeof val.ts === 'number') {
          resolve(val as CacheEnvelope<T>);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbSet<T>(key: string, envelope: CacheEnvelope<T>): Promise<void> {
  const db = await openFastCacheDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(envelope, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

function lsGet<T>(key: string): CacheEnvelope<T> | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(`${LS_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.v === CACHE_SCHEMA_VERSION && typeof parsed.ts === 'number') {
      return parsed as CacheEnvelope<T>;
    }
    return null;
  } catch {
    return null;
  }
}

function lsSet<T>(key: string, envelope: CacheEnvelope<T>): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(`${LS_PREFIX}${key}`, JSON.stringify(envelope));
  } catch {
    // Ignore quota errors cleanly
  }
}

function lsRemove(key: string): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(`${LS_PREFIX}${key}`);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Synchronous 0ms cache lookup (checks Memory Map, then localStorage).
 */
export function getCachedSync<T>(key: string, maxAgeMs = 1000 * 60 * 60 * 24): T | null {
  const now = Date.now();
  const mem = memoryStore.get(key);
  if (mem) {
    if (now - mem.ts <= maxAgeMs) return mem.data as T;
    memoryStore.delete(key);
  }
  const ls = lsGet<T>(key);
  if (ls && now - ls.ts <= maxAgeMs) {
    memoryStore.set(key, ls);
    return ls.data;
  }
  return null;
}

export function setCachedValue<T>(
  key: string,
  data: T,
  storage: 'memory' | 'local' | 'idb' = 'memory'
): void {
  const envelope: CacheEnvelope<T> = {
    v: CACHE_SCHEMA_VERSION,
    ts: Date.now(),
    data,
  };
  memoryStore.set(key, envelope);
  if (storage === 'local') {
    lsSet(key, envelope);
  } else if (storage === 'idb') {
    void idbSet(key, envelope);
  }
}

export function invalidateCachedKey(key: string): void {
  memoryStore.delete(key);
  lsRemove(key);
}

/**
 * Deduplicates simultaneous in-flight async calls sharing the same key.
 */
export function dedupeFetch<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  const existing = inFlightStore.get(key);
  if (existing) return existing as Promise<T>;
  const promise = Promise.resolve()
    .then(fetcher)
    .finally(() => {
      if (inFlightStore.get(key) === promise) {
        inFlightStore.delete(key);
      }
    });
  inFlightStore.set(key, promise);
  return promise;
}

export interface SwrOptions<T> {
  staleTimeMs?: number;
  maxAgeMs?: number;
  storage?: 'memory' | 'local' | 'idb';
  onBackgroundUpdate?: (fresh: T) => void;
}

/**
 * Stale-While-Revalidate fetch:
 *  - Returns cached value immediately when fresh or stale (within maxAgeMs)
 *  - Deduplicates concurrent network fetches
 *  - Silently refreshes in background if older than staleTimeMs
 */
export async function swrFetch<T>(
  key: string,
  fetcher: () => Promise<T>,
  options: SwrOptions<T> = {}
): Promise<T> {
  const staleTimeMs = options.staleTimeMs ?? 30_000;
  const maxAgeMs = options.maxAgeMs ?? 1000 * 60 * 60 * 24;
  const storage = options.storage ?? 'memory';
  const now = Date.now();

  let cached: CacheEnvelope<T> | null = memoryStore.get(key) || null;
  if (!cached && storage === 'local') {
    cached = lsGet<T>(key);
    if (cached) memoryStore.set(key, cached);
  } else if (!cached && storage === 'idb') {
    cached = await idbGet<T>(key);
    if (cached) memoryStore.set(key, cached);
  }

  const isWithinMaxAge = Boolean(cached && now - cached.ts <= maxAgeMs);
  const isFresh = Boolean(cached && now - cached.ts <= staleTimeMs);

  if (isFresh && cached) {
    return cached.data;
  }

  const runNetwork = () =>
    dedupeFetch(key, async () => {
      const fresh = await fetcher();
      setCachedValue(key, fresh, storage);
      return fresh;
    });

  if (isWithinMaxAge && cached) {
    // Return stale value immediately, revalidate silently in background
    void runNetwork()
      .then((fresh) => {
        if (options.onBackgroundUpdate) {
          try {
            if (JSON.stringify(fresh) !== JSON.stringify(cached?.data)) {
              options.onBackgroundUpdate(fresh);
            }
          } catch {
            options.onBackgroundUpdate(fresh);
          }
        }
      })
      .catch(() => {});
    return cached.data;
  }

  return runNetwork();
}

/**
 * Persistent 7-day IndexedDB + in-flight deduplicated PokéAPI JSON fetcher.
 */
export async function fetchPokeApiJson<T = any>(
  url: string,
  { staleTimeMs = 1000 * 60 * 60 * 24 * 7 } = {}
): Promise<T> {
  const cleanUrl = String(url || '').trim();
  const key = `pokeapi:${cleanUrl}`;
  return swrFetch<T>(
    key,
    async () => {
      const res = await fetch(cleanUrl);
      if (!res.ok) {
        throw new Error(`PokéAPI request failed (${res.status}): ${cleanUrl}`);
      }
      return (await res.json()) as T;
    },
    {
      staleTimeMs,
      maxAgeMs: staleTimeMs * 2,
      storage: 'idb',
    }
  );
}

/**
 * Direct helpers for instant cached trainer profile hydration (`pl_profile_cache_v1`).
 */
export function readCachedTrainerProfile(expectedUserId?: string | null): any | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(PROFILE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.profile) return null;
    if (expectedUserId && parsed.userId !== expectedUserId) return null;
    // Expire cached profile after 7 days
    if (typeof parsed.ts === 'number' && Date.now() - parsed.ts > 1000 * 60 * 60 * 24 * 7) {
      return null;
    }
    return parsed.profile;
  } catch {
    return null;
  }
}

export function writeCachedTrainerProfile(userId: string | null, profile: any | null): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    if (!userId || !profile) {
      window.localStorage.removeItem(PROFILE_CACHE_KEY);
      return;
    }
    window.localStorage.setItem(
      PROFILE_CACHE_KEY,
      JSON.stringify({ userId, profile, ts: Date.now() })
    );
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Schedule low-priority background work after first paint.
 */
export function scheduleIdleTask(fn: () => void, timeoutMs = 1500): () => void {
  if (typeof window === 'undefined') return () => {};
  if (typeof (window as any).requestIdleCallback === 'function') {
    const id = (window as any).requestIdleCallback(() => fn(), { timeout: timeoutMs });
    return () => (window as any).cancelIdleCallback?.(id);
  }
  const timer = window.setTimeout(fn, Math.min(timeoutMs, 800));
  return () => window.clearTimeout(timer);
}
