import { useCallback, useEffect, useState } from 'react';
import {
  fetchCatalogueStats,
  fetchPokemonCatalogue,
} from '../services/pokemonService.js';
import { isSupabaseConfigured } from '../services/supabaseClient.js';

const DEFAULT_FILTERS = {
  search: '',
  generation: 'all',
  primaryType: 'all',
  secondaryType: 'all',
  legendaryStatus: 'all',
  mythicalStatus: 'all',
  babyStatus: 'all',
  minBst: '',
  maxBst: '',
  formClassification: 'all',
  sortBy: 'dex',
  sortDirection: 'asc',
  page: 1,
  pageSize: 24,
};

export function usePokemonCatalogue({ enabled = true } = {}) {
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [items, setItems] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(filters.search);
    }, 250);
    return () => clearTimeout(timer);
  }, [filters.search]);

  useEffect(() => {
    if (!enabled || !isSupabaseConfigured()) return;
    let cancelled = false;
    fetchCatalogueStats()
      .then((data) => {
        if (!cancelled) setStats(data);
      })
      .catch(() => {
        // Non-blocking stats banner
      });
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;

    if (!isSupabaseConfigured()) {
      setItems([]);
      setTotalCount(0);
      setTotalPages(1);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    fetchPokemonCatalogue({
      ...filters,
      search: debouncedSearch,
    })
      .then((result) => {
        if (cancelled) return;
        setItems(result.items);
        setTotalCount(result.totalCount);
        setTotalPages(result.totalPages);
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
  }, [
    enabled,
    debouncedSearch,
    filters.generation,
    filters.primaryType,
    filters.secondaryType,
    filters.legendaryStatus,
    filters.mythicalStatus,
    filters.babyStatus,
    filters.minBst,
    filters.maxBst,
    filters.formClassification,
    filters.sortBy,
    filters.sortDirection,
    filters.page,
    filters.pageSize,
    refreshKey,
  ]);

  const updateFilter = useCallback((key, value) => {
    setFilters((prev) => ({
      ...prev,
      [key]: value,
      page: key === 'page' ? value : 1,
    }));
  }, []);

  const resetFilters = useCallback(() => {
    setFilters(DEFAULT_FILTERS);
  }, []);

  const reload = useCallback(() => {
    setRefreshKey((k) => k + 1);
  }, []);

  return {
    filters,
    updateFilter,
    resetFilters,
    items,
    totalCount,
    totalPages,
    stats,
    loading,
    error,
    reload,
  };
}
