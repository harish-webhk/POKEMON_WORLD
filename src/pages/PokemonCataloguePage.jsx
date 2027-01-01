import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  LogOut,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  ALL_TYPES,
  FORM_CLASSIFICATIONS,
  GENERATIONS,
} from '../data/pokemonMeta.js';
import { isSupabaseConfigured } from '../services/supabaseClient.js';
import PokedexWorldBackdrop from '../components/PokedexWorldBackdrop.jsx';
import BackButton from '../components/BackButton.jsx';
import AudioControls from '../components/AudioControls.tsx';
import PokemonCard from '../components/PokemonCard.jsx';
import { playSound } from '../services/soundManager.js';

const SORT_OPTIONS = [
  { value: 'dex', label: 'Pokédex Number' },
  { value: 'name', label: 'Name (A–Z)' },
  { value: 'name_desc', label: 'Name (Z–A)' },
  { value: 'bst', label: 'Base Stat Total' },
  { value: 'hp', label: 'HP' },
  { value: 'attack', label: 'Attack' },
  { value: 'defense', label: 'Defense' },
  { value: 'special_attack', label: 'Special Attack' },
  { value: 'special_defense', label: 'Special Defense' },
  { value: 'speed', label: 'Speed' },
  { value: 'generation', label: 'Generation' },
];

export default function PokemonCataloguePage({
  catalogue,
  onSelectPokemon,
  onNavigate,
  initialPrimaryType = 'all',
  initialPreset = null,
}) {
  const {
    filters,
    updateFilter,
    resetFilters,
    items,
    totalCount,
    totalPages,
    stats,
    loading,
    error,
  } = catalogue;

  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);

  useEffect(() => {
    if (initialPreset && typeof initialPreset === 'object') {
      if (initialPreset.primaryType !== undefined) updateFilter('primaryType', initialPreset.primaryType);
      if (initialPreset.legendaryStatus !== undefined) updateFilter('legendaryStatus', initialPreset.legendaryStatus);
      if (initialPreset.mythicalStatus !== undefined) updateFilter('mythicalStatus', initialPreset.mythicalStatus);
      if (initialPreset.formClassification !== undefined) updateFilter('formClassification', initialPreset.formClassification);
      if (initialPreset.legendaryStatus === 'legendary' || initialPreset.mythicalStatus === 'mythical') {
        setShowAdvancedFilters(true);
      }
      return;
    }
    if (initialPrimaryType && initialPrimaryType !== 'all' && initialPrimaryType !== filters.primaryType) {
      updateFilter('primaryType', initialPrimaryType);
    }
  }, [initialPreset, initialPrimaryType, updateFilter]);

  const configured = isSupabaseConfigured();
  const isConnected = Boolean(configured && !error);
  const hasAdvancedActive =
    filters.secondaryType !== 'all' ||
    filters.legendaryStatus !== 'all' ||
    filters.mythicalStatus !== 'all' ||
    (filters.babyStatus && filters.babyStatus !== 'all') ||
    Boolean(filters.minBst) ||
    Boolean(filters.maxBst);

  const activeFilterCount = [
    filters.generation !== 'all',
    filters.primaryType !== 'all',
    filters.formClassification !== 'all',
    filters.secondaryType !== 'all',
    filters.legendaryStatus !== 'all',
    filters.mythicalStatus !== 'all',
    Boolean(filters.babyStatus && filters.babyStatus !== 'all'),
    Boolean(filters.minBst),
    Boolean(filters.maxBst),
  ].filter(Boolean).length;

  const sortSelectValue =
    filters.sortBy === 'name' && filters.sortDirection === 'desc'
      ? 'name_desc'
      : filters.sortBy;

  return (
    <div className="lobby-page relative isolate min-h-dvh overflow-x-clip bg-[#070b14]">
      <PokedexWorldBackdrop />

      <main className="esports-main px-2.5 sm:px-6 py-3 sm:py-5 space-y-3 sm:space-y-5">
        {/* Pokédex Header */}
        <header className="space-y-2 sm:space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-4">
            <div className="space-y-1 sm:space-y-2 min-w-0">
              <div className="hidden md:flex flex-wrap items-center gap-2.5">
                <BackButton fallbackRoute="home" onNavigate={onNavigate} />
                <p className="text-[10px] sm:text-[11px] font-black uppercase tracking-[0.22em] text-[#20E6F0] drop-shadow-[0_1px_8px_rgba(0,0,0,0.85)]">
                  POKÉMON · NATIONAL CATALOGUE
                </p>
              </div>
              <div className="flex items-center gap-2">
                <h1 className="font-display text-lg sm:text-3xl font-black text-white tracking-tight drop-shadow-[0_2px_12px_rgba(0,0,0,0.85)]">
                  Pokédex Catalogue
                </h1>
                {/* Tiny compact live status dot on mobile */}
                <span
                  className={`md:hidden inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-black uppercase tracking-wider shrink-0 ${
                    isConnected
                      ? 'bg-[#0d1422]/75 border-emerald-400/45 text-emerald-300'
                      : 'bg-[#0d1422]/75 border-amber-400/45 text-amber-300'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      isConnected ? 'bg-emerald-400' : 'bg-amber-400'
                    }`}
                  />
                  {isConnected ? 'LIVE' : 'OFF'}
                </span>
              </div>
              <p className="hidden sm:block text-xs sm:text-sm text-slate-200 mt-0.5 drop-shadow-[0_1px_8px_rgba(0,0,0,0.85)]">
                Search, filter, and inspect every Pokémon in the Arena database.
              </p>
            </div>

            <div className="hidden md:flex flex-wrap items-center gap-2">
              {isConnected ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#0d1422]/60 backdrop-blur-md border border-emerald-400/45 text-[10px] font-black uppercase tracking-wider text-emerald-300">
                  <span className="online-dot" /> LIVE DATA
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#0d1422]/60 backdrop-blur-md border border-amber-400/45 text-[10px] font-black uppercase tracking-wider text-amber-300">
                  Offline
                </span>
              )}

              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full backdrop-blur-md border text-[10px] font-bold uppercase tracking-wider ${
                  isConnected
                    ? 'bg-[#0d1422]/60 border-cyan-400/40 text-cyan-200'
                    : 'bg-[#0d1422]/60 border-white/15 text-slate-300'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    isConnected ? 'bg-[#20E6F0]' : 'bg-slate-500'
                  }`}
                />
                {isConnected ? 'Connected' : 'Disconnected'}
              </span>

              <div className="hidden md:block">
                <AudioControls variant="compact" />
              </div>

              {onNavigate && (
                <button
                  type="button"
                  onClick={() => {
                    playSound('navigate', { forceGesture: true });
                    onNavigate('home');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0d1422]/60 backdrop-blur-md border border-rose-400/45 text-xs font-bold text-rose-200 hover:bg-rose-500/20 hover:border-rose-400 transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Exit
                </button>
              )}
            </div>
          </div>

          {/* Illuminated Esports Divider */}
          <div className="relative h-px w-full bg-slate-800/90">
            <div
              aria-hidden="true"
              className="absolute left-0 top-0 h-[2px] w-40 rounded-full bg-gradient-to-r from-[#20E6F0] via-violet-500 to-[#F02B9B] shadow-[0_0_12px_rgba(32,230,240,0.45)]"
            />
          </div>
        </header>

        {!configured && (
          <div className="rounded-2xl bg-amber-500/10 border border-amber-500/35 p-5 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
            <div className="space-y-1 text-sm">
              <div className="font-semibold text-amber-200">
                Supabase connection not configured
              </div>
              <p className="text-slate-300 text-xs leading-relaxed">
                Copy <code className="px-1.5 py-0.5 rounded bg-slate-900">.env.example</code> to{' '}
                <code className="px-1.5 py-0.5 rounded bg-slate-900">.env</code>, add your{' '}
                <code className="px-1.5 py-0.5 rounded bg-slate-900">VITE_SUPABASE_URL</code> and{' '}
                <code className="px-1.5 py-0.5 rounded bg-slate-900">VITE_SUPABASE_ANON_KEY</code>,
                apply migrations in <code className="px-1.5 py-0.5 rounded bg-slate-900">supabase/migrations/</code>,
                and run <code className="px-1.5 py-0.5 rounded bg-slate-900">npm run import:all</code>.
              </p>
            </div>
          </div>
        )}

        {/* Mobile Sticky Single-Row Compact Search + Filter Trigger + Sort */}
        <section
          aria-label="Mobile Pokédex Search"
          className="md:hidden sticky top-[calc(3rem+env(safe-area-inset-top))] z-20 rounded-xl bg-[#0d1422]/92 backdrop-blur-xl border border-white/15 p-2 shadow-[0_8px_24px_rgba(0,0,0,0.45)] flex items-center gap-1.5"
        >
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-[#20E6F0]/80 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={filters.search}
              onChange={(e) => updateFilter('search', e.target.value)}
              placeholder="Search name or #Dex..."
              aria-label="Search Pokémon"
              className="w-full pl-8 pr-2.5 py-2 rounded-lg bg-[#070b14]/75 border border-white/10 text-base sm:text-sm text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#20E6F0]"
            />
          </div>

          <button
            type="button"
            data-testid="pokedex-mobile-filters-btn"
            onClick={() => setMobileFilterOpen(true)}
            className={`inline-flex items-center justify-center gap-1.5 px-3 min-h-[40px] rounded-lg border text-xs font-bold shrink-0 cursor-pointer ${
              activeFilterCount > 0
                ? 'bg-[#20E6F0]/20 border-[#20E6F0]/60 text-[#20E6F0]'
                : 'bg-[#070b14]/80 border-white/15 text-slate-200'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Filters</span>
            {activeFilterCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black font-mono-num">
                {activeFilterCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() =>
              updateFilter(
                'sortDirection',
                filters.sortDirection === 'asc' ? 'desc' : 'asc'
              )
            }
            aria-label="Toggle sort direction"
            className="inline-flex items-center justify-center w-10 min-h-[40px] rounded-lg bg-[#070b14]/80 border border-white/15 text-[#20E6F0] shrink-0 cursor-pointer"
          >
            <ArrowUpDown className="w-4 h-4" />
          </button>
        </section>

        {/* Horizontal Esports Search & Filter Toolbar (Desktop inline, Mobile drawer) */}
        <section
          aria-label="Pokédex Search and Filters"
          className="hidden md:block rounded-2xl bg-[#0d1422]/60 backdrop-blur-md border border-white/15 ring-1 ring-inset ring-white/10 p-4 space-y-3 shadow-[0_12px_36px_rgba(0,0,0,0.4)]"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {/* Search by name or #Dex */}
            <div className="sm:col-span-2 relative">
              <Search className="w-4 h-4 text-[#20E6F0]/80 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={filters.search}
                onChange={(e) => updateFilter('search', e.target.value)}
                placeholder="Search Pokémon by name or #Dex number..."
                aria-label="Search Pokémon"
                className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#070b14]/55 backdrop-blur-sm border border-white/10 text-sm text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#20E6F0] focus:shadow-[0_0_14px_rgba(32,230,240,0.2)] transition-all"
              />
            </div>

            {/* Generation */}
            <select
              value={filters.generation}
              onChange={(e) => updateFilter('generation', e.target.value)}
              aria-label="Filter by generation"
              className="px-3 py-2.5 rounded-xl bg-[#070b14]/55 backdrop-blur-sm border border-white/10 text-sm text-slate-200 focus:outline-none focus:border-[#20E6F0] transition-colors cursor-pointer"
            >
              <option value="all" className="bg-[#0d1422]">All Generations</option>
              {GENERATIONS.map((gen) => (
                <option key={gen.id} value={gen.id} className="bg-[#0d1422]">
                  {gen.label}
                </option>
              ))}
            </select>

            {/* Primary Type */}
            <select
              value={filters.primaryType}
              onChange={(e) => updateFilter('primaryType', e.target.value)}
              aria-label="Filter by primary type"
              className="px-3 py-2.5 rounded-xl bg-[#070b14]/55 backdrop-blur-sm border border-white/10 text-sm text-slate-200 capitalize focus:outline-none focus:border-[#20E6F0] transition-colors cursor-pointer"
            >
              <option value="all" className="bg-[#0d1422]">All Types</option>
              {ALL_TYPES.map((t) => (
                <option key={t} value={t} className="bg-[#0d1422]">
                  Type: {t[0].toUpperCase() + t.slice(1)}
                </option>
              ))}
            </select>

            {/* Form */}
            <select
              value={filters.formClassification}
              onChange={(e) => updateFilter('formClassification', e.target.value)}
              aria-label="Filter by form"
              className="px-3 py-2.5 rounded-xl bg-[#070b14]/55 backdrop-blur-sm border border-white/10 text-sm text-slate-200 focus:outline-none focus:border-[#20E6F0] transition-colors cursor-pointer"
            >
              {FORM_CLASSIFICATIONS.map((f) => (
                <option key={f.value} value={f.value} className="bg-[#0d1422]">
                  {f.label}
                </option>
              ))}
            </select>
          </div>

          {(showAdvancedFilters || hasAdvancedActive) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 pt-2 border-t border-slate-800/70">
              <select
                value={filters.secondaryType}
                onChange={(e) => updateFilter('secondaryType', e.target.value)}
                aria-label="Filter by secondary type"
                className="px-3 py-2 rounded-xl bg-[#070B13] border border-slate-700/80 text-xs sm:text-sm text-slate-200 capitalize focus:outline-none focus:border-[#20E6F0] cursor-pointer"
              >
                <option value="all">All Secondary Types</option>
                <option value="none">Mono-Type (No Secondary)</option>
                {ALL_TYPES.map((t) => (
                  <option key={t} value={t}>
                    Secondary: {t[0].toUpperCase() + t.slice(1)}
                  </option>
                ))}
              </select>

              <select
                value={filters.legendaryStatus}
                onChange={(e) => updateFilter('legendaryStatus', e.target.value)}
                aria-label="Filter by legendary status"
                className="px-3 py-2 rounded-xl bg-[#070B13] border border-slate-700/80 text-xs sm:text-sm text-slate-200 focus:outline-none focus:border-[#20E6F0] cursor-pointer"
              >
                <option value="all">Legendary: All</option>
                <option value="legendary">Legendary Only</option>
                <option value="non-legendary">Non-Legendary</option>
              </select>

              <select
                value={filters.mythicalStatus}
                onChange={(e) => updateFilter('mythicalStatus', e.target.value)}
                aria-label="Filter by mythical status"
                className="px-3 py-2 rounded-xl bg-[#070B13] border border-slate-700/80 text-xs sm:text-sm text-slate-200 focus:outline-none focus:border-[#20E6F0] cursor-pointer"
              >
                <option value="all">Mythical: All</option>
                <option value="mythical">Mythical Only</option>
                <option value="non-mythical">Non-Mythical</option>
              </select>

              <select
                value={filters.babyStatus || 'all'}
                onChange={(e) => updateFilter('babyStatus', e.target.value)}
                aria-label="Filter by baby stage"
                className="px-3 py-2 rounded-xl bg-[#070B13] border border-slate-700/80 text-xs sm:text-sm text-slate-200 focus:outline-none focus:border-[#20E6F0] cursor-pointer"
              >
                <option value="all">Stage: All</option>
                <option value="baby">Baby Pokémon</option>
                <option value="non-baby">Non-Baby</option>
              </select>

              <input
                type="number"
                min={0}
                max={1500}
                value={filters.minBst ?? ''}
                onChange={(e) => updateFilter('minBst', e.target.value)}
                placeholder="Min BST (e.g. 500)"
                aria-label="Minimum Base Stat Total"
                className="px-3 py-2 rounded-xl bg-[#070B13] border border-slate-700/80 font-mono-num text-xs sm:text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#20E6F0]"
              />

              <input
                type="number"
                min={0}
                max={1500}
                value={filters.maxBst ?? ''}
                onChange={(e) => updateFilter('maxBst', e.target.value)}
                placeholder="Max BST (e.g. 720)"
                aria-label="Maximum Base Stat Total"
                className="px-3 py-2 rounded-xl bg-[#070B13] border border-slate-700/80 font-mono-num text-xs sm:text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#20E6F0]"
              />
            </div>
          )}

          {/* Second Toolbar Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-slate-800/80 text-xs">
            <div className="flex flex-wrap items-center gap-3 text-slate-400">
              <button
                type="button"
                onClick={() => setShowAdvancedFilters((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border font-bold cursor-pointer transition-colors ${
                  showAdvancedFilters || hasAdvancedActive
                    ? 'bg-[#20E6F0]/15 text-[#20E6F0] border-[#20E6F0]/60 shadow-[0_0_12px_rgba(32,230,240,0.18)]'
                    : 'bg-[#070B13] text-cyan-200 border-cyan-400/35 hover:border-[#20E6F0]'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                {showAdvancedFilters || hasAdvancedActive ? 'Hide Extra Filters' : 'More Filters'}
              </button>

              <span>
                Showing{' '}
                <span className="font-mono-num font-bold text-slate-100">
                  {items.length}
                </span>{' '}
                of{' '}
                <span className="font-mono-num font-bold text-slate-100">
                  {totalCount}
                </span>{' '}
                varieties
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-slate-400">Sort by:</span>
              <select
                value={sortSelectValue}
                onChange={(e) => {
                  const nextSort = e.target.value;
                  if (nextSort === 'name_desc') {
                    updateFilter('sortBy', 'name');
                    updateFilter('sortDirection', 'desc');
                  } else {
                    updateFilter('sortBy', nextSort);
                    updateFilter(
                      'sortDirection',
                      nextSort === 'dex' || nextSort === 'name' || nextSort === 'generation'
                        ? 'asc'
                        : 'desc'
                    );
                  }
                }}
                aria-label="Sort Pokémon"
                className="px-2.5 py-1.5 rounded-lg bg-[#070B13] border border-slate-700/80 text-slate-200 focus:outline-none focus:border-[#20E6F0] cursor-pointer"
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() =>
                  updateFilter(
                    'sortDirection',
                    filters.sortDirection === 'asc' ? 'desc' : 'asc'
                  )
                }
                aria-label="Toggle sort direction"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#070B13] border border-slate-700/80 text-slate-200 hover:border-[#20E6F0]/60 cursor-pointer"
              >
                <ArrowUpDown className="w-3.5 h-3.5 text-[#20E6F0]" />
                {filters.sortDirection === 'asc' ? 'Asc' : 'Desc'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowAdvancedFilters(false);
                  resetFilters();
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 hover:text-white hover:border-slate-500 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            </div>
          </div>
        </section>

        {error && (
          <div className="rounded-xl bg-rose-500/10 border border-rose-500/35 p-4 text-sm text-rose-300">
            {error}
          </div>
        )}

        {loading && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2 sm:gap-3.5">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div
                key={idx}
                className="h-52 sm:h-72 rounded-2xl bg-[#0D1422] border border-slate-800/70 animate-pulse"
              />
            ))}
          </div>
        )}

        {!loading && items.length > 0 && (
          <section
            aria-label="Pokémon Catalogue Grid"
            className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2 sm:gap-3.5"
          >
            {items.map((pokemon) => (
              <PokemonCard
                key={pokemon.id}
                pokemon={pokemon}
                onSelect={(p) => onSelectPokemon?.(p.id)}
              />
            ))}
          </section>
        )}

        {!loading && configured && !error && items.length === 0 && (
          <div className="rounded-2xl bg-[#0C121E]/85 border border-slate-800 p-12 text-center space-y-2">
            <p className="font-display text-lg font-semibold text-slate-200">
              No Pokémon found
            </p>
            <p className="text-sm text-slate-400">
              {stats?.pokemon === 0
                ? 'Your Supabase tables are empty. Run `npm run import:all` to import all Pokémon data.'
                : 'Try adjusting your search query or filters.'}
            </p>
          </div>
        )}

        {totalCount > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-4 pt-2 pb-6">
            <div className="text-xs text-slate-400">
              Page{' '}
              <span className="font-mono-num font-semibold text-slate-100">
                {filters.page}
              </span>{' '}
              of{' '}
              <span className="font-mono-num font-semibold text-slate-100">
                {totalPages}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={filters.page <= 1 || loading}
                onClick={() => {
                  updateFilter('page', filters.page - 1);
                  if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-[#0C121E] border border-slate-700/80 text-xs font-bold text-slate-200 disabled:opacity-40 hover:border-[#20E6F0]/60 cursor-pointer disabled:cursor-not-allowed"
              >
                <ChevronLeft className="w-4 h-4" />
                Previous
              </button>

              <button
                type="button"
                disabled={filters.page >= totalPages || loading}
                onClick={() => {
                  updateFilter('page', filters.page + 1);
                  if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-[#0C121E] border border-slate-700/80 text-xs font-bold text-slate-200 disabled:opacity-40 hover:border-[#20E6F0]/60 cursor-pointer disabled:cursor-not-allowed"
              >
                Next
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
        {/* Mobile Collapsible Filter Drawer / Bottom Sheet */}
        {mobileFilterOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Pokédex Filters"
            onClick={() => setMobileFilterOpen(false)}
            className="md:hidden fixed inset-0 z-[65] flex items-end bg-slate-950/80 backdrop-blur-sm"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-h-[82dvh] overflow-y-auto overscroll-contain rounded-t-3xl bg-[#0b1222]/98 border-t border-cyan-400/35 p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] space-y-3.5 text-slate-100"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-display text-base font-black text-white">
                    Filter &amp; Sort Pokédex
                  </h2>
                  <p className="text-[11px] text-slate-400 font-mono-num">
                    Showing {items.length} of {totalCount} varieties
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileFilterOpen(false)}
                  aria-label="Close filters"
                  className="w-9 h-9 rounded-xl bg-slate-900 border border-white/15 flex items-center justify-center text-slate-300"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 gap-2.5">
                <select
                  value={filters.generation}
                  onChange={(e) => updateFilter('generation', e.target.value)}
                  aria-label="Filter by generation"
                  className="w-full px-3 py-2.5 rounded-xl bg-[#070b14] border border-white/15 text-base text-slate-100"
                >
                  <option value="all">All Generations</option>
                  {GENERATIONS.map((gen) => (
                    <option key={gen.id} value={gen.id}>{gen.label}</option>
                  ))}
                </select>

                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={filters.primaryType}
                    onChange={(e) => updateFilter('primaryType', e.target.value)}
                    aria-label="Filter by primary type"
                    className="w-full px-3 py-2.5 rounded-xl bg-[#070b14] border border-white/15 text-base text-slate-100 capitalize"
                  >
                    <option value="all">All Types</option>
                    {ALL_TYPES.map((t) => (
                      <option key={t} value={t}>{t[0].toUpperCase() + t.slice(1)}</option>
                    ))}
                  </select>

                  <select
                    value={filters.formClassification}
                    onChange={(e) => updateFilter('formClassification', e.target.value)}
                    aria-label="Filter by form"
                    className="w-full px-3 py-2.5 rounded-xl bg-[#070b14] border border-white/15 text-base text-slate-100"
                  >
                    {FORM_CLASSIFICATIONS.map((f) => (
                      <option key={f.value} value={f.value}>{f.label}</option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={filters.legendaryStatus}
                    onChange={(e) => updateFilter('legendaryStatus', e.target.value)}
                    aria-label="Filter by legendary status"
                    className="w-full px-3 py-2.5 rounded-xl bg-[#070b14] border border-white/15 text-base text-slate-100"
                  >
                    <option value="all">Legendary: All</option>
                    <option value="legendary">Legendary Only</option>
                    <option value="non-legendary">Non-Legendary</option>
                  </select>

                  <select
                    value={filters.mythicalStatus}
                    onChange={(e) => updateFilter('mythicalStatus', e.target.value)}
                    aria-label="Filter by mythical status"
                    className="w-full px-3 py-2.5 rounded-xl bg-[#070b14] border border-white/15 text-base text-slate-100"
                  >
                    <option value="all">Mythical: All</option>
                    <option value="mythical">Mythical Only</option>
                    <option value="non-mythical">Non-Mythical</option>
                  </select>
                </div>

                <select
                  value={sortSelectValue}
                  onChange={(e) => {
                    const nextSort = e.target.value;
                    if (nextSort === 'name_desc') {
                      updateFilter('sortBy', 'name');
                      updateFilter('sortDirection', 'desc');
                    } else {
                      updateFilter('sortBy', nextSort);
                      updateFilter(
                        'sortDirection',
                        nextSort === 'dex' || nextSort === 'name' || nextSort === 'generation'
                          ? 'asc'
                          : 'desc'
                      );
                    }
                  }}
                  aria-label="Sort Pokémon"
                  className="w-full px-3 py-2.5 rounded-xl bg-[#070b14] border border-white/15 text-base text-slate-100"
                >
                  {SORT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>Sort: {opt.label}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    setShowAdvancedFilters(false);
                    resetFilters();
                  }}
                  className="min-h-[42px] rounded-xl bg-slate-900 border border-white/15 text-xs font-bold text-slate-200 inline-flex items-center justify-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset
                </button>
                <button
                  type="button"
                  onClick={() => setMobileFilterOpen(false)}
                  className="min-h-[42px] rounded-xl bg-gradient-to-r from-cyan-400 to-amber-300 text-slate-950 font-display text-xs font-black uppercase tracking-wider"
                >
                  Show {totalCount} Results
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
