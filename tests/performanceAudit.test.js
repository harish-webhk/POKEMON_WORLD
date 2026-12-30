import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  dedupeFetch,
  getCachedSync,
  invalidateCachedKey,
  setCachedValue,
  swrFetch,
} from '../src/lib/fastCache.ts';
import { ROUTE_LOADERS, prefetchRoute } from '../src/lib/routePrefetch.ts';

const ROOT = resolve(process.cwd());
const readText = (rel) => readFileSync(resolve(ROOT, rel), 'utf8');

describe('Performance Layer — fastCache SWR & In-Flight Deduplication', () => {
  it('deduplicates concurrent in-flight promises under the same key', async () => {
    let calls = 0;
    const fetcher = async () => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 15));
      return { ok: true, id: 25 };
    };

    const [a, b, c] = await Promise.all([
      dedupeFetch('test:dedupe:25', fetcher),
      dedupeFetch('test:dedupe:25', fetcher),
      dedupeFetch('test:dedupe:25', fetcher),
    ]);

    expect(calls).toBe(1);
    expect(a).toEqual({ ok: true, id: 25 });
    expect(b).toEqual(a);
    expect(c).toEqual(a);
  });

  it('serves cached value immediately via swrFetch and revalidates in background when stale', async () => {
    const key = `test:swr:${Date.now()}`;
    invalidateCachedKey(key);
    setCachedValue(key, { score: 10 }, 'memory');
    expect(getCachedSync(key)).toEqual({ score: 10 });

    const updates = [];
    const immediate = await swrFetch(
      key,
      async () => ({ score: 99 }),
      {
        staleTimeMs: -1, // force stale
        maxAgeMs: 60_000,
        storage: 'memory',
        onBackgroundUpdate: (fresh) => updates.push(fresh),
      }
    );

    expect(immediate).toEqual({ score: 10 });
    await vi.waitFor(() => {
      expect(updates).toEqual([{ score: 99 }]);
    });
    expect(getCachedSync(key)).toEqual({ score: 99 });
  });
});

describe('Performance Guardrails — Bundle Diet, Lazy Audio, 3D Hygiene, Cache Headers & SQL', () => {
  it('exposes predictive route prefetchers matching lazy routes', () => {
    expect(typeof prefetchRoute).toBe('function');
    expect(typeof ROUTE_LOADERS['arena-3d']).toBe('function');
    expect(typeof ROUTE_LOADERS['draft-hub']).toBe('function');
    expect(typeof ROUTE_LOADERS.scale).toBe('function');
    expect(typeof ROUTE_LOADERS['friends-chat']).toBe('function');
  });

  it('disables eager 26MB SFX burst preload on first click in audioEngine.ts', () => {
    const audioSrc = readText('src/lib/audioEngine.ts');
    expect(audioSrc).not.toContain('void this.preloadAllSfx();');
  });

  it('configures Three.js Cache, visibility pause, and zero-alloc scratch vectors in Arena 3D', () => {
    const bfSrc = readText('src/components/arena3d/Arena3DBattlefield.jsx');
    expect(bfSrc).toContain('THREE.Cache.enabled = true');
    expect(bfSrc).toContain('visibilitychange');
    expect(bfSrc).toContain('popupScratchVec');

    const vfxSrc = readText('src/three/arena3d/Arena3DCombatEffects.js');
    expect(vfxSrc).toContain('SCRATCH_UP_VEC');
    expect(vfxSrc).toContain('SCRATCH_CLASH_MID');

    const prepSrc = readText('src/components/arena2d/Arena2DBattlePrep.jsx');
    expect(prepSrc).toContain('prefetchArena3DBattle()');
  });

  it('includes Netlify production cache headers without immutable HTML and preserves SPA redirects', () => {
    expect(existsSync(resolve(ROOT, 'public/_headers'))).toBe(true);
    expect(existsSync(resolve(ROOT, 'public/_redirects'))).toBe(true);
    const headers = readText('public/_headers');
    expect(headers).toContain('/assets/*');
    expect(headers).toContain('max-age=31536000, immutable');
    expect(headers).toContain('max-age=0, must-revalidate');
    const redirects = readText('public/_redirects');
    expect(redirects).toContain('/* /index.html 200');
  });

  it('includes idempotent SQL InitPlan & index migration 059', () => {
    const sql = readText('supabase/migrations/059_performance_indexes_and_rls_initplan.sql');
    expect(sql).toContain('(SELECT auth.uid())');
    expect(sql).toContain('CREATE INDEX IF NOT EXISTS');
    expect(sql).toContain('pg_policies');
  });
});
