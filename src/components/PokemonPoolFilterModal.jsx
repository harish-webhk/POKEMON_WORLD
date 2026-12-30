import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Filter,
  Loader2,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { ALL_TYPES, TYPE_STYLES } from '../data/pokemonMeta.js';
import { previewEligiblePokemonPool } from '../services/randomSelectionService.js';
import {
  DEFAULT_SELECTION_FILTERS,
  GENERATION_OPTIONS,
  INDIVIDUAL_STAT_TARGETS,
  POWER_PRESETS,
  SELECTION_CATEGORIES,
  normalizeSelectionFilters,
  validateSelectionFilters,
} from '../utils/pokemonSelectionFilters.js';

/**
 * Interactive PokéDraft Pool Selector & Inspector modal triggered from Match Setup.
 * Allows filtering by Category, Types, Generations, Min BST, and searching/inspecting
 * the live eligible Pokémon pool before saving via RPC.
 */
export default function PokemonPoolFilterModal({
  open,
  initialFilters,
  requiredPool = 22,
  saving = false,
  readOnly = false,
  onClose,
  onSave,
}) {
  const [draft, setDraft] = useState(() => normalizeSelectionFilters(initialFilters));
  const [searchQuery, setSearchQuery] = useState('');
  const [offset, setOffset] = useState(0);
  const [preview, setPreview] = useState({ totalCount: 0, items: [], loading: true, error: null });
  const [inspected, setInspected] = useState(null);
  const wasOpenRef = useRef(false);

  // Sync pending draft state ONLY on the closed -> open transition so periodic
  // background sync refreshes from useMatchSetup never wipe user selections.
  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setDraft(normalizeSelectionFilters(initialFilters));
      setSearchQuery('');
      setOffset(0);
      setInspected(null);
    }
    wasOpenRef.current = open;
  }, [open, initialFilters]);

  useEffect(() => {
    if (!open || typeof window === 'undefined') return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        onClose?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    setPreview((prev) => ({ ...prev, loading: true, error: null }));
    const timer = setTimeout(async () => {
      try {
        const res = await previewEligiblePokemonPool(draft, { limit: 48, offset });
        if (!cancelled) {
          setPreview({
            totalCount: res.totalCount,
            items: res.items || [],
            loading: false,
            error: null,
          });
        }
      } catch (err) {
        if (!cancelled) {
          setPreview((prev) => ({ ...prev, loading: false, error: err.message }));
        }
      }
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, draft, offset]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return preview.items;
    return preview.items.filter((p) => {
      const display = String(p.display_name || '').toLowerCase();
      const name = String(p.name || p.slug || '').toLowerCase();
      const dex = String(p.species_id || p.pokedex_number || p.id || '');
      const types = Array.isArray(p.types)
        ? p.types.join(' ').toLowerCase()
        : [p.primary_type, p.secondary_type].filter(Boolean).join(' ').toLowerCase();
      return display.includes(q) || name.includes(q) || dex.includes(q) || types.includes(q);
    });
  }, [preview.items, searchQuery]);

  const validation = useMemo(
    () => validateSelectionFilters(draft, requiredPool, preview.loading ? null : preview.totalCount),
    [draft, requiredPool, preview.loading, preview.totalCount]
  );

  if (!open) return null;

  const updateDraft = (updater) => {
    if (readOnly) return;
    setOffset(0);
    setDraft(updater);
  };

  const toggleCategory = (catValue) => {
    updateDraft((prev) => {
      if (catValue === 'all') {
        return { ...prev, filter_categories: ['all'] };
      }
      const existing = (prev.filter_categories || []).filter((c) => c !== 'all');
      const next = existing.includes(catValue)
        ? existing.filter((c) => c !== catValue)
        : [...existing, catValue];
      return { ...prev, filter_categories: next.length > 0 ? next : ['all'] };
    });
  };

  const toggleType = (t) => {
    updateDraft((prev) => {
      const curr = prev.filter_types || [];
      const next = curr.includes(t) ? curr.filter((x) => x !== t) : [...curr, t];
      return { ...prev, filter_types: next };
    });
  };

  const toggleGeneration = (gen) => {
    updateDraft((prev) => {
      const curr = prev.filter_generations || [];
      const next = curr.includes(gen) ? curr.filter((x) => x !== gen) : [...curr, gen];
      return { ...prev, filter_generations: next };
    });
  };

  const handleClearFilters = () => {
    if (readOnly) return;
    setOffset(0);
    setSearchQuery('');
    setInspected(null);
    setDraft({ ...DEFAULT_SELECTION_FILTERS });
  };

  const modalContent = (
    <div
      className="fixed inset-0 z-[999] flex items-center justify-center bg-slate-950/85 backdrop-blur-md p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pool-filter-modal-title"
      onClick={() => onClose?.()}
    >
      <div
        className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl border border-slate-700/80 bg-[#0B111E] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-800 bg-[#0F172A]/80">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-400/15 border border-amber-400/35 flex items-center justify-center text-amber-300">
              <Filter className="w-4 h-4" />
            </div>
            <div>
              <h2 id="pool-filter-modal-title" className="text-base sm:text-lg font-extrabold text-white">
                Pokémon Pool Selector &amp; Filters
              </h2>
              <p className="text-[11px] text-slate-400">
                Inspect eligible Pokémon or customize categories, types, and generations.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`rounded-full border px-3 py-1 text-xs font-mono-num font-bold ${
                preview.totalCount < requiredPool && !preview.loading
                  ? 'border-rose-500/45 bg-rose-500/15 text-rose-200'
                  : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
              }`}
            >
              {preview.loading ? 'Counting...' : `${preview.totalCount.toLocaleString()} Eligible`}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 bg-slate-900 p-1.5 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
          {/* Categories */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                Categories
              </span>
              {!readOnly && (
                <button
                  type="button"
                  onClick={handleClearFilters}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-300 hover:text-amber-200 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" /> Clear All Filters
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {SELECTION_CATEGORIES.map((cat) => {
                const active = (draft.filter_categories || ['all']).includes(cat.value);
                return (
                  <button
                    key={cat.value}
                    type="button"
                    onClick={() => toggleCategory(cat.value)}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                      active
                        ? 'border-amber-400/70 bg-amber-400/20 text-amber-200'
                        : 'border-slate-700 bg-slate-900/80 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Types + Match Mode */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                Types {(draft.filter_types?.length || 0) > 0 ? `(${draft.filter_types.length} selected)` : '(All)'}
              </span>
              <div className="flex items-center gap-1 rounded-lg bg-slate-900 border border-slate-800 p-0.5 text-[10px] font-bold">
                {['any', 'all'].map((m) => (
                  <button
                    key={m}
                    type="button"
                    disabled={readOnly}
                    onClick={() => updateDraft((p) => ({ ...p, type_match_mode: m }))}
                    className={`px-2 py-0.5 rounded uppercase cursor-pointer disabled:opacity-60 ${
                      draft.type_match_mode === m ? 'bg-amber-400 text-slate-950' : 'text-slate-400'
                    }`}
                  >
                    Match {m}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {ALL_TYPES.map((t) => {
                const active = (draft.filter_types || []).includes(t);
                const st = TYPE_STYLES[t] || {};
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => toggleType(t)}
                    className={`rounded-md border px-2 py-1 text-[11px] font-bold capitalize cursor-pointer transition-all ${
                      active
                        ? 'ring-2 ring-amber-400/80 border-amber-300 bg-slate-800 text-white'
                        : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200'
                    }`}
                    style={active && st.hex ? { borderColor: st.hex } : undefined}
                  >
                    {t}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Generations + Power Floor */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                Generations {(draft.filter_generations?.length || 0) > 0 ? '' : '(All)'}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {GENERATION_OPTIONS.map((g) => {
                  const active = (draft.filter_generations || []).includes(g.id);
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => toggleGeneration(g.id)}
                      className={`rounded-lg border px-2 py-1 text-[11px] font-semibold cursor-pointer ${
                        active
                          ? 'border-cyan-400/70 bg-cyan-500/20 text-cyan-200'
                          : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-white'
                      }`}
                    >
                      {g.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                Minimum Base Stat Total (BST)
              </span>
              <div className="flex flex-wrap gap-1.5">
                {POWER_PRESETS.map((preset) => {
                  const normDraftBst =
                    draft.power_min_bst === '' || draft.power_min_bst == null
                      ? null
                      : Number(draft.power_min_bst);
                  const normPresetBst =
                    preset.minBst === '' || preset.minBst == null
                      ? null
                      : Number(preset.minBst);
                  const active = normDraftBst === normPresetBst;
                  return (
                    <button
                      key={preset.value || preset.label}
                      type="button"
                      onClick={() =>
                        updateDraft((p) => ({
                          ...p,
                          power_min_bst: preset.minBst === '' ? '' : preset.minBst,
                        }))
                      }
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                        active
                          ? 'border-amber-400/70 bg-amber-400/20 text-amber-200'
                          : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-white'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Individual Stat & Custom BST Thresholds */}
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 pt-2 border-t border-slate-800/80 text-[11px]">
            <label className="space-y-1">
              <span className="font-semibold text-slate-400 block">Custom Min BST</span>
              <input
                type="number"
                min={0}
                max={1500}
                disabled={readOnly}
                placeholder="e.g. 500"
                value={draft.power_min_bst ?? ''}
                onChange={(e) =>
                  updateDraft((p) => ({ ...p, power_min_bst: e.target.value }))
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono-num text-xs text-white placeholder:text-slate-600 disabled:opacity-60"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-400 block">Custom Max BST</span>
              <input
                type="number"
                min={0}
                max={1500}
                disabled={readOnly}
                placeholder="Optional"
                value={draft.power_max_bst ?? ''}
                onChange={(e) =>
                  updateDraft((p) => ({ ...p, power_max_bst: e.target.value }))
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono-num text-xs text-white placeholder:text-slate-600 disabled:opacity-60"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-400 block">Stat Target</span>
              <select
                disabled={readOnly}
                value={draft.power_min_stat_key || 'any'}
                onChange={(e) =>
                  updateDraft((p) => ({ ...p, power_min_stat_key: e.target.value }))
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white disabled:opacity-60"
              >
                {INDIVIDUAL_STAT_TARGETS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-400 block">Min Target Stat</span>
              <input
                type="number"
                min={0}
                max={255}
                disabled={readOnly}
                placeholder="Optional"
                value={draft.power_min_stat ?? ''}
                onChange={(e) =>
                  updateDraft((p) => ({ ...p, power_min_stat: e.target.value }))
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono-num text-xs text-white placeholder:text-slate-600 disabled:opacity-60"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-400 block">Min Speed</span>
              <input
                type="number"
                min={0}
                max={255}
                disabled={readOnly}
                placeholder="Optional"
                value={draft.power_min_speed ?? ''}
                onChange={(e) =>
                  updateDraft((p) => ({ ...p, power_min_speed: e.target.value }))
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono-num text-xs text-white placeholder:text-slate-600 disabled:opacity-60"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-400 block">Min HP</span>
              <input
                type="number"
                min={0}
                max={255}
                disabled={readOnly}
                placeholder="Optional"
                value={draft.power_min_hp ?? ''}
                onChange={(e) =>
                  updateDraft((p) => ({ ...p, power_min_hp: e.target.value }))
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono-num text-xs text-white placeholder:text-slate-600 disabled:opacity-60"
              />
            </label>
          </div>

          {/* Search & Eligible Preview Grid */}
          <div className="space-y-2.5 pt-2 border-t border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                  Live Pool Preview
                  {preview.totalCount > 0 && (
                    <span className="font-mono-num text-slate-400 font-normal">
                      ({offset + 1}–{Math.min(offset + 48, preview.totalCount)} of {preview.totalCount})
                    </span>
                  )}
                </span>
                {preview.totalCount > 48 && (
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      disabled={offset === 0 || preview.loading}
                      onClick={() => setOffset((o) => Math.max(0, o - 48))}
                      aria-label="Previous preview page"
                      className="p-1 rounded-md border border-slate-700 bg-slate-900 text-slate-300 hover:text-white disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={offset + 48 >= preview.totalCount || preview.loading}
                      onClick={() => setOffset((o) => o + 48)}
                      aria-label="Next preview page"
                      className="p-1 rounded-md border border-slate-700 bg-slate-900 text-slate-300 hover:text-white disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter preview by name or type..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                />
              </div>
            </div>

            {preview.error ? (
              <div className="rounded-xl border border-rose-500/40 bg-rose-950/50 p-3 text-xs text-rose-200">
                {preview.error}
              </div>
            ) : preview.loading ? (
              <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin text-amber-400" /> Loading eligible Pokémon pool...
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                No Pokémon match this combination of filters.
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2 max-h-60 overflow-y-auto pr-1">
                {filteredItems.map((poke) => {
                  const id = poke.pokemon_id || poke.id;
                  const displayName = poke.display_name || poke.name;
                  const artwork =
                    poke.official_artwork_url ||
                    poke.artwork_url ||
                    poke.front_default_sprite ||
                    poke.sprite_url ||
                    `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png`;
                  const isSel = inspected?.id === id || inspected?.pokemon_id === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setInspected(poke)}
                      className={`rounded-xl border p-2 text-center transition-all cursor-pointer ${
                        isSel
                          ? 'border-amber-400 bg-amber-500/15'
                          : 'border-slate-800 bg-slate-900/75 hover:border-slate-600'
                      }`}
                    >
                      <img
                        src={artwork}
                        alt={displayName}
                        className="w-12 h-12 mx-auto object-contain"
                      />
                      <div className="text-[11px] font-bold text-white capitalize truncate mt-1">
                        {displayName}
                      </div>
                      <div className="text-[9px] text-slate-400 font-mono-num">
                        BST {poke.base_stat_total ?? poke.bst ?? '—'}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {inspected && (
              <div className="rounded-xl border border-amber-400/35 bg-slate-900/90 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2.5">
                  <span className="font-extrabold capitalize text-amber-300">
                    {inspected.display_name || inspected.name}
                  </span>
                  <span className="text-slate-400 capitalize">
                    {(Array.isArray(inspected.types)
                      ? inspected.types
                      : [inspected.primary_type, inspected.secondary_type].filter(Boolean)
                    ).join(' / ')}
                  </span>
                </div>
                <div className="flex flex-wrap gap-3 font-mono-num text-[11px] text-slate-300">
                  <span>BST: {inspected.base_stat_total ?? '—'}</span>
                  {inspected.hp != null && <span>HP {inspected.hp}</span>}
                  {inspected.attack != null && <span>ATK {inspected.attack}</span>}
                  {inspected.defense != null && <span>DEF {inspected.defense}</span>}
                  {inspected.speed != null && <span>SPD {inspected.speed}</span>}
                </div>
              </div>
            )}
          </div>

          {!validation.valid && (
            <div className="rounded-xl border border-rose-500/45 bg-rose-950/60 px-3.5 py-2.5 text-xs text-rose-200">
              {validation.errors[0]} (Requires at least {requiredPool} Pokémon for current team size &amp; passes.)
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-t border-slate-800 bg-[#0F172A]/90">
          <span className="text-[11px] text-slate-400">
            Required minimum pool: <strong className="text-slate-200 font-mono-num">{requiredPool}</strong>
            {readOnly && ' · Host controls active filters'}
          </span>
          <div className="flex items-center gap-2">
            {!readOnly && (
              <button
                type="button"
                disabled={saving}
                onClick={handleClearFilters}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-700 px-3 py-2 text-xs font-bold text-amber-300 hover:border-amber-400/60 hover:text-amber-200 cursor-pointer disabled:opacity-45"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Clear
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-bold text-slate-300 hover:text-white cursor-pointer"
            >
              {readOnly ? 'Close' : 'Cancel'}
            </button>
            {!readOnly && (
              <button
                type="button"
                disabled={saving || preview.loading || !validation.valid}
                onClick={() => onSave(draft)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 px-4 py-2 text-xs font-extrabold text-slate-950 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {saving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Check className="w-3.5 h-3.5" />
                )}
                Apply Pool Filters
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
}
