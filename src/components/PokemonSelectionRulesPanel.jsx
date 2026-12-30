import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Crown,
  Filter,
  Gauge,
  Globe,
  RotateCcw,
  Sparkles,
  Tag,
} from 'lucide-react';
import { ALL_TYPES, TYPE_STYLES, formatDexNumber } from '../data/pokemonMeta.js';
import { previewEligiblePokemonPool } from '../services/randomSelectionService.js';
import { isSupabaseConfigured } from '../services/supabaseClient.js';
import {
  DEFAULT_SELECTION_FILTERS,
  GENERATION_OPTIONS,
  INDIVIDUAL_STAT_TARGETS,
  POWER_PRESETS,
  SELECTION_CATEGORIES,
  TYPE_MATCH_MODES,
  validateSelectionFilters,
} from '../utils/pokemonSelectionFilters.js';
import PokemonImage from './PokemonImage.jsx';
import PokemonTypes from './PokemonTypes.jsx';

export default function PokemonSelectionRulesPanel({
  filters = DEFAULT_SELECTION_FILTERS,
  onChangeFilters,
  requiredSlots = 12,
  readOnly = false,
  onValidationChange,
}) {
  const [preview, setPreview] = useState({ totalCount: null, items: [] });
  const [previewOffset, setPreviewOffset] = useState(0);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState(null);

  const pageSize = 8;

  // Reset pagination offset whenever filters change
  useEffect(() => {
    setPreviewOffset(0);
  }, [filters]);

  // Debounced single-query PostgreSQL preview (1,351 varieties, paginated 8/page)
  useEffect(() => {
    if (!isSupabaseConfigured()) return undefined;
    let cancelled = false;
    setPreviewLoading(true);
    setPreviewError(null);

    const timer = setTimeout(async () => {
      try {
        const res = await previewEligiblePokemonPool(filters, {
          limit: pageSize,
          offset: previewOffset,
        });
        if (!cancelled) {
          setPreview({ totalCount: res.totalCount, items: res.items });
        }
      } catch (err) {
        if (!cancelled) {
          setPreviewError(err.message);
        }
      } finally {
        if (!cancelled) {
          setPreviewLoading(false);
        }
      }
    }, 240);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [filters, previewOffset]);

  const validation = useMemo(
    () => validateSelectionFilters(filters, requiredSlots, preview.totalCount),
    [filters, requiredSlots, preview.totalCount]
  );

  useEffect(() => {
    onValidationChange?.({ ...validation, totalCount: preview.totalCount });
  }, [validation, preview.totalCount, onValidationChange]);

  const update = (patch) => {
    if (readOnly || !onChangeFilters) return;
    onChangeFilters({ ...filters, ...patch });
  };

  const toggleCategory = (catValue) => {
    if (readOnly) return;
    if (catValue === 'all') {
      update({ filter_categories: ['all'] });
      return;
    }
    const current = (filters.filter_categories || []).filter((c) => c !== 'all');
    const next = current.includes(catValue)
      ? current.filter((c) => c !== catValue)
      : [...current, catValue];
    update({ filter_categories: next.length > 0 ? next : ['all'] });
  };

  const toggleType = (typeVal) => {
    if (readOnly) return;
    const current = filters.filter_types || [];
    const next = current.includes(typeVal)
      ? current.filter((t) => t !== typeVal)
      : [...current, typeVal];
    update({ filter_types: next });
  };

  const toggleGeneration = (genId) => {
    if (readOnly) return;
    const current = filters.filter_generations || [];
    const next = current.includes(genId)
      ? current.filter((g) => g !== genId)
      : [...current, genId].sort((a, b) => a - b);
    update({ filter_generations: next });
  };

  const handleResetFilters = () => {
    if (readOnly || !onChangeFilters) return;
    onChangeFilters({ ...DEFAULT_SELECTION_FILTERS });
  };

  const selectedCats = filters.filter_categories || ['all'];
  const selectedTypes = filters.filter_types || [];
  const selectedGens = filters.filter_generations || [];
  const activePowerPreset = POWER_PRESETS.find(
    (p) => String(p.minBst) === String(filters.power_min_bst ?? '')
  );

  const poolInsufficient =
    preview.totalCount !== null && preview.totalCount < requiredSlots;
  const poolEmpty = preview.totalCount === 0;

  return (
    <div className="rounded-xl bg-[#0B0F17] border border-slate-800 p-5 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-300">
            <Filter className="w-4 h-4" />
            POKÉMON SELECTION RULES
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Selection method is <strong className="text-emerald-200">Random</strong> (manual nomination is disabled). Combining multiple categories narrows the eligible pool.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold font-mono-num ${
              poolInsufficient
                ? 'bg-rose-500/15 border-rose-500/45 text-rose-200'
                : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            {previewLoading && preview.totalCount === null
              ? 'Counting...'
              : preview.totalCount !== null
                ? `${preview.totalCount} Eligible (Need ≥ ${requiredSlots})`
                : 'Live DB Pool'}
          </div>

          {!readOnly && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs font-semibold text-slate-300 hover:text-amber-300 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset All Filters
            </button>
          )}
        </div>
      </div>

      {/* A. Pokémon Categories */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
            <Crown className="w-3.5 h-3.5 text-amber-300" />
            A. Pokémon Categories
          </span>
          <span className="text-[11px] text-slate-400">
            Multiple categories combine with AND to narrow the pool
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
          {SELECTION_CATEGORIES.map((cat) => {
            const active = selectedCats.includes(cat.value);
            return (
              <button
                key={cat.value}
                type="button"
                disabled={readOnly}
                title={cat.description}
                onClick={() => toggleCategory(cat.value)}
                className={`px-3 py-2 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-60 ${
                  active
                    ? 'bg-emerald-400 text-slate-950 border-emerald-300 font-bold shadow-sm'
                    : 'bg-slate-900/90 text-slate-300 border-slate-800 hover:border-slate-600'
                }`}
              >
                <div className="text-xs leading-tight">{cat.label}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* B. Type Filters */}
      <div className="space-y-3 pt-2 border-t border-slate-800/80">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
            <Tag className="w-3.5 h-3.5 text-sky-300" />
            B. Type Filters ({selectedTypes.length === 0 ? 'All Types' : `${selectedTypes.length} Selected`})
          </span>

          {selectedTypes.length > 0 && (
            <div className="inline-flex items-center gap-1.5 bg-slate-900 border border-slate-800 rounded-xl p-1">
              {TYPE_MATCH_MODES.map((mode) => {
                const active = filters.type_match_mode === mode.value;
                return (
                  <button
                    key={mode.value}
                    type="button"
                    disabled={readOnly}
                    title={mode.hint}
                    onClick={() => update({ type_match_mode: mode.value })}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-60 ${
                      active
                        ? 'bg-sky-400 text-slate-950'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {mode.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {ALL_TYPES.map((type) => {
            const active = selectedTypes.includes(type);
            const style = TYPE_STYLES[type];
            return (
              <button
                key={type}
                type="button"
                disabled={readOnly}
                onClick={() => toggleType(type)}
                style={
                  active
                    ? {
                        backgroundColor: style?.hex || '#FBBF24',
                        borderColor: style?.hex || '#FBBF24',
                        color: '#0B0F17',
                      }
                    : undefined
                }
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase border transition-all cursor-pointer disabled:opacity-60 ${
                  active
                    ? 'shadow-sm'
                    : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-600'
                }`}
              >
                {style?.label || type}
              </button>
            );
          })}
        </div>
      </div>

      {/* C. Region / Generation Filters */}
      <div className="space-y-2.5 pt-2 border-t border-slate-800/80">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5 text-amber-300" />
            C. Region / Generation ({selectedGens.length === 0 ? 'All 9 Generations' : `${selectedGens.length} Selected`})
          </span>
          {selectedGens.length > 0 && !readOnly && (
            <button
              type="button"
              onClick={() => update({ filter_generations: [] })}
              className="text-[11px] text-amber-300 hover:underline cursor-pointer"
            >
              Clear generations
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {GENERATION_OPTIONS.map((gen) => {
            const active = selectedGens.includes(gen.id);
            return (
              <button
                key={gen.id}
                type="button"
                disabled={readOnly}
                onClick={() => toggleGeneration(gen.id)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer disabled:opacity-60 ${
                  active
                    ? 'bg-amber-400 text-slate-950 border-amber-300 font-bold'
                    : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-600'
                }`}
              >
                {gen.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* D. Powerful Pokémon & Base Stat Criteria */}
      <div className="space-y-3 pt-2 border-t border-slate-800/80">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
            <Gauge className="w-3.5 h-3.5 text-rose-300" />
            D. Powerful Pokémon &amp; Stat Thresholds
          </span>
          <span className="text-[11px] text-slate-400">
            Based on actual PokéAPI base stats (independent of Legendary status)
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {POWER_PRESETS.map((preset) => {
            const active = activePowerPreset?.value === preset.value;
            return (
              <button
                key={preset.value}
                type="button"
                disabled={readOnly}
                onClick={() => update({ power_min_bst: preset.minBst })}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer disabled:opacity-60 ${
                  active
                    ? 'bg-rose-400 text-slate-950 border-rose-300'
                    : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-600'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          <label className="space-y-1">
            <span className="text-slate-400 font-semibold block">Min Base Stat Total</span>
            <input
              type="number"
              min={0}
              max={1500}
              disabled={readOnly}
              placeholder="e.g. 500"
              value={filters.power_min_bst}
              onChange={(e) => update({ power_min_bst: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 font-mono-num text-slate-100 disabled:opacity-60"
            />
          </label>

          <label className="space-y-1">
            <span className="text-slate-400 font-semibold block">Individual Stat Target</span>
            <select
              disabled={readOnly}
              value={filters.power_min_stat_key || 'any'}
              onChange={(e) => update({ power_min_stat_key: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 disabled:opacity-60"
            >
              {INDIVIDUAL_STAT_TARGETS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-slate-400 font-semibold block">Min Individual Stat</span>
            <input
              type="number"
              min={0}
              max={255}
              disabled={readOnly}
              placeholder="Optional"
              value={filters.power_min_stat}
              onChange={(e) => update({ power_min_stat: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 font-mono-num text-slate-100 disabled:opacity-60"
            />
          </label>

          <label className="space-y-1">
            <span className="text-slate-400 font-semibold block">Min Speed</span>
            <input
              type="number"
              min={0}
              max={255}
              disabled={readOnly}
              placeholder="Optional"
              value={filters.power_min_speed}
              onChange={(e) => update({ power_min_speed: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 font-mono-num text-slate-100 disabled:opacity-60"
            />
          </label>

          <label className="space-y-1">
            <span className="text-slate-400 font-semibold block">Min HP</span>
            <input
              type="number"
              min={0}
              max={255}
              disabled={readOnly}
              placeholder="Optional"
              value={filters.power_min_hp}
              onChange={(e) => update({ power_min_hp: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 font-mono-num text-slate-100 disabled:opacity-60"
            />
          </label>
        </div>
      </div>

      {/* Live Database Pool Preview */}
      <div className="rounded-xl bg-[#111827] border border-slate-800 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-bold text-slate-100">
              Live Eligible Pool Preview
            </h3>
            <div className="flex flex-wrap gap-1.5 mt-1.5 text-[11px]">
              <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-emerald-300 font-semibold">
                Categories: {selectedCats.join(', ')}
              </span>
              <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-sky-300 font-semibold">
                Types:{' '}
                {selectedTypes.length === 0
                  ? 'All'
                  : `${selectedTypes.join(', ')} (${filters.type_match_mode.toUpperCase()})`}
              </span>
              <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-amber-300 font-semibold">
                Generations:{' '}
                {selectedGens.length === 0 ? 'All' : selectedGens.map((g) => `Gen ${g}`).join(', ')}
              </span>
              {(filters.power_min_bst || selectedCats.includes('powerful')) && (
                <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-rose-300 font-semibold font-mono-num">
                  BST ≥ {filters.power_min_bst || 500}
                </span>
              )}
            </div>
          </div>

          {preview.totalCount !== null && preview.totalCount > 0 && (
            <div className="flex items-center gap-2 text-xs">
              <span className="font-mono-num text-slate-400">
                {previewOffset + 1}–{Math.min(previewOffset + pageSize, preview.totalCount)} of{' '}
                {preview.totalCount}
              </span>
              <button
                type="button"
                disabled={previewOffset === 0 || previewLoading}
                onClick={() => setPreviewOffset((o) => Math.max(0, o - pageSize))}
                aria-label="Previous pool page"
                className="p-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={previewOffset + pageSize >= preview.totalCount || previewLoading}
                onClick={() => setPreviewOffset((o) => o + pageSize)}
                aria-label="Next pool page"
                className="p-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {(previewError || !validation.valid) && (
          <div
            role="alert"
            className="rounded-xl bg-rose-500/15 border border-rose-500/40 p-3 space-y-1 text-xs text-rose-200"
          >
            {previewError && (
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-300" />
                <span>Preview query error: {previewError}</span>
              </div>
            )}
            {validation.errors.map((err) => (
              <div key={err} className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-300" />
                <span>{err}</span>
              </div>
            ))}
          </div>
        )}

        {validation.valid && preview.totalCount !== null && (
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 flex items-center gap-2 text-xs text-emerald-200">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              Pool ready: {preview.totalCount} unique eligible Pokémon available for {requiredSlots} required match slots.
            </span>
          </div>
        )}

        {previewLoading && preview.items.length === 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-36 rounded-xl bg-[#0B0F17] border border-slate-800 animate-pulse"
              />
            ))}
          </div>
        ) : poolEmpty ? (
          <div className="rounded-xl bg-[#0B0F17] border border-slate-800 p-6 text-center text-xs text-rose-300">
            0 Pokémon match the selected filter combination. Click &quot;Reset All Filters&quot; or widen your criteria.
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {preview.items.map((p) => (
              <div
                key={p.id}
                className="rounded-xl bg-[#0B0F17] border border-slate-800 p-3 flex flex-col items-center text-center gap-1.5"
              >
                <PokemonImage
                  officialArtworkUrl={p.official_artwork_url}
                  frontSpriteUrl={p.front_default_sprite}
                  alt={p.display_name}
                  className="w-16 h-16"
                />
                <div className="text-[10px] font-mono-num text-slate-400">
                  {formatDexNumber(p.species_id)} · Gen {p.generation_id} · BST {p.base_stat_total}
                </div>
                <div className="text-xs font-bold text-slate-100 truncate w-full">
                  {p.display_name}
                </div>
                <PokemonTypes
                  primaryType={p.primary_type}
                  secondaryType={p.secondary_type}
                  size="sm"
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
