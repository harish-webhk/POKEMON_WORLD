import { useMemo, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import {
  GRID_SIZE,
  TYPE_COLORS,
  computeDeterministicRarityPct,
  getPokemonArtworkUrl,
  getValidPokemonForCell,
} from '../../pokegrid/pokegridEngine.js';

export default function PokeGridSolutionsModal({
  isOpen,
  puzzle,
  catalog = [],
  cells = [],
  initialCellIdx = 0,
  onClose,
}) {
  const [activeIdx, setActiveIdx] = useState(initialCellIdx);

  const rowIdx = Math.floor(activeIdx / GRID_SIZE);
  const colIdx = activeIdx % GRID_SIZE;
  const rowC = puzzle?.rows?.[rowIdx];
  const colC = puzzle?.cols?.[colIdx];

  const rankedMatches = useMemo(() => {
    if (!isOpen || !puzzle) return [];
    const matches = getValidPokemonForCell(puzzle, rowIdx, colIdx, catalog);
    return matches
      .map((p) => ({
        ...p,
        estRarityPct: computeDeterministicRarityPct({ pokemon: p, validPool: matches }),
      }))
      .sort((a, b) => a.estRarityPct - b.estRarityPct);
  }, [isOpen, puzzle, rowIdx, colIdx, catalog]);

  if (!isOpen || !puzzle) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="PokéGrid valid solutions explorer"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[86vh] flex flex-col rounded-2xl border border-white/15 bg-[#0d1422]/85 backdrop-blur-xl shadow-[0_0_55px_rgba(34,211,238,0.2)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3 bg-white/[0.04]">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.22em] text-cyan-300 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              MATRIX SOLUTIONS EXPLORER
            </p>
            <h3 className="font-display text-lg font-extrabold text-white mt-0.5">
              {rowC?.label} × {colC?.label}{' '}
              <span className="text-sm font-semibold text-emerald-300">
                ({rankedMatches.length} valid Pokémon)
              </span>
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close solutions explorer"
            className="p-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 3x3 Cell Selector Tabs */}
        <div className="px-5 py-3 border-b border-white/10 bg-white/[0.02] flex flex-wrap items-center gap-2">
          {Array.from({ length: 9 }).map((_, idx) => {
            const r = Math.floor(idx / 3);
            const c = idx % 3;
            const solved = Boolean(cells[idx]?.pokemon);
            const isSelected = idx === activeIdx;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => setActiveIdx(idx)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-cyan-500/25 border-cyan-300 text-cyan-100 shadow-[0_0_12px_rgba(34,211,238,0.25)]'
                    : solved
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200 hover:border-emerald-300'
                      : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
                }`}
              >
                R{r + 1}·C{c + 1} {solved ? '✓' : '•'}
              </button>
            );
          })}
        </div>

        {/* Valid Pokémon Grid sorted from rarest gem to most popular */}
        <div className="flex-1 overflow-y-auto p-4 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
          {rankedMatches.slice(0, 60).map((p) => {
            const t1 = TYPE_COLORS[p.primary_type] || TYPE_COLORS.normal;
            const pickedHere = cells[activeIdx]?.pokemon?.id === p.id;
            return (
              <div
                key={p.id}
                className={`p-2.5 rounded-xl border flex flex-col items-center text-center ${
                  pickedHere
                    ? 'bg-emerald-950/50 border-emerald-400 shadow-[0_0_18px_rgba(16,185,129,0.25)]'
                    : 'bg-slate-900/75 border-slate-800'
                }`}
              >
                <div className="w-full flex items-center justify-between text-[10px] mb-1">
                  <span className="font-mono-num text-slate-500">
                    #{String(p.species_id || p.id).padStart(3, '0')}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded font-mono-num font-black ${
                      p.estRarityPct <= 4
                        ? 'bg-amber-400/20 text-amber-200'
                        : 'bg-cyan-500/15 text-cyan-200'
                    }`}
                  >
                    ~{p.estRarityPct.toFixed(1)}%
                  </span>
                </div>
                <img
                  src={getPokemonArtworkUrl(p)}
                  alt={p.display_name}
                  loading="lazy"
                  className="w-16 h-16 object-contain my-1"
                />
                <div className="font-display font-bold text-xs text-white truncate w-full">
                  {p.display_name}
                </div>
                <div className="flex items-center justify-center gap-1 mt-1">
                  <span className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase border ${t1.bg} ${t1.border} ${t1.text}`}>
                    {p.primary_type}
                  </span>
                  <span className="text-[9px] font-mono-num text-slate-400">
                    BST {p.base_stat_total}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
