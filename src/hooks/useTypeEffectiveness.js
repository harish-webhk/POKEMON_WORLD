import { useEffect, useMemo, useState } from 'react';
import { getCachedSync, swrFetch } from '../lib/fastCache.ts';
import { fetchTypeEffectivenessMatrix } from '../services/pokemonService.js';
import { isSupabaseConfigured } from '../services/supabaseClient.js';
import { buildTypeMatrix } from '../utils/typeEffectiveness.js';

const TYPE_MATRIX_CACHE_KEY = 'type_effectiveness_matrix';
const ONE_DAY_MS = 1000 * 60 * 60 * 24;

let cachedRows = null;

export function useTypeEffectiveness({ enabled = true } = {}) {
  const [rows, setRows] = useState(() => {
    if (cachedRows) return cachedRows;
    const fromStorage = getCachedSync(TYPE_MATRIX_CACHE_KEY, ONE_DAY_MS * 7);
    if (Array.isArray(fromStorage) && fromStorage.length > 0) {
      cachedRows = fromStorage;
      return fromStorage;
    }
    return [];
  });
  const [loading, setLoading] = useState(
    () => Boolean(enabled && !cachedRows && isSupabaseConfigured())
  );
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!enabled || !isSupabaseConfigured()) {
      setLoading(false);
      return undefined;
    }
    if (cachedRows && cachedRows.length > 0) {
      setLoading(false);
      return undefined;
    }

    let cancelled = false;
    setLoading(true);
    swrFetch(TYPE_MATRIX_CACHE_KEY, () => fetchTypeEffectivenessMatrix(), {
      staleTimeMs: ONE_DAY_MS,
      maxAgeMs: ONE_DAY_MS * 7,
      storage: 'local',
      onBackgroundUpdate: (fresh) => {
        if (!cancelled && Array.isArray(fresh)) {
          cachedRows = fresh;
          setRows(fresh);
        }
      },
    })
      .then((data) => {
        if (cancelled) return;
        cachedRows = data;
        setRows(data || []);
        setError(null);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [enabled]);

  const typeMatrix = useMemo(() => buildTypeMatrix(rows), [rows]);

  return { typeMatrix, typeRows: rows, loading, error };
}
