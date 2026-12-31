import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  Columns3,
  HelpCircle,
  X,
} from 'lucide-react';
import { SCALE_ATTRIBUTES, sortScaleGuesses } from '../../scale/scaleEngine.js';
import { loadScaleSortMode, saveScaleSortMode } from '../../scale/scalePresets.js';
import PokemonImage from '../PokemonImage.jsx';

const CELL_STATUS_CLASSES = {
  exact: 'bg-emerald-500/22 border-emerald-400/65 text-emerald-200',
  close: 'bg-amber-400/20 border-amber-400/65 text-amber-100',
  moderate: 'bg-orange-500/18 border-orange-400/55 text-orange-100',
  far: 'bg-white/5 border-white/15 text-slate-300',
};

const COMPACT_CORE_KEYS = ['types', 'weight', 'height', 'generation'];

function heatPillClass(score) {
  if (score >= 100) return 'bg-emerald-400 text-slate-950 border-emerald-200';
  if (score >= 82) return 'bg-rose-500/25 text-rose-200 border-rose-400/60';
  if (score >= 58) return 'bg-orange-500/25 text-orange-200 border-orange-400/60';
  if (score >= 35) return 'bg-amber-400/20 text-amber-200 border-amber-400/50';
  return 'bg-cyan-500/20 text-cyan-200 border-cyan-400/50';
}

export default function ScaleComparisonTable({
  guesses = [],
  visibleAttributes = [],
  sortMode: controlledSortMode = null,
  onSortModeChange = null,
}) {
  const [internalSortMode, setInternalSortMode] = useState(() => loadScaleSortMode()); // 'latest' | 'heat' | 'oldest'
  const sortMode = controlledSortMode || internalSortMode;
  const [filterMode, setFilterMode] = useState('all'); // 'all' | 'weight' | 'types' | 'height'
  const [showFullStats, setShowFullStats] = useState(false);
  const [showGuide, setShowGuide] = useState(false);

  const handleChangeSortMode = (nextMode) => {
    saveScaleSortMode(nextMode);
    if (onSortModeChange) {
      onSortModeChange(nextMode);
    } else {
      setInternalSortMode(nextMode);
    }
  };

  const columns = useMemo(() => {
    if (showFullStats) {
      const visibleSet = new Set(visibleAttributes || []);
      const matched = SCALE_ATTRIBUTES.filter((a) => visibleSet.has(a.key));
      return matched.length > 0 ? matched : SCALE_ATTRIBUTES.slice(0, 8);
    }
    return SCALE_ATTRIBUTES.filter((a) => COMPACT_CORE_KEYS.includes(a.key));
  }, [showFullStats, visibleAttributes]);

  const sortedGuesses = useMemo(() => {
    const sorted = sortScaleGuesses(guesses, sortMode);
    if (filterMode === 'all') return sorted;
    return sorted.filter((g) => {
      const st = g?.comparisons?.[filterMode]?.status;
      return st === 'exact' || st === 'close';
    });
  }, [guesses, sortMode, filterMode]);

  return (
    <div className="rounded-2xl bg-[#0d1422]/60 backdrop-blur-md border border-white/15 p-4 shadow-[0_8px_32px_rgba(0,0,0,0.45)] space-y-3">
      {/* Header: Title + Filter Pills + Sort Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-display font-black uppercase tracking-wider text-slate-100">
            Guess Feedback ({guesses.length})
          </span>
          <div className="flex flex-wrap items-center gap-1">
            {[
              { id: 'all', label: 'All Guesses' },
              { id: 'weight', label: 'Weight Match' },
              { id: 'types', label: 'Type Match' },
              { id: 'height', label: 'Height Match' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilterMode(f.id)}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
                  filterMode === f.id
                    ? 'bg-emerald-400/20 border-emerald-400/75 text-emerald-100'
                    : 'bg-white/5 border-white/15 text-slate-300 hover:border-white/30'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] uppercase font-black text-slate-400 inline-flex items-center gap-1 mr-1">
            <ArrowUpDown className="w-3 h-3" /> Sort:
          </span>
          {[
            { key: 'latest', label: 'Newest' },
            { key: 'heat', label: 'Highest Heat' },
            { key: 'oldest', label: 'Attempt #' },
          ].map((opt) => (
            <button
              key={opt.key}
              type="button"
              aria-pressed={sortMode === opt.key}
              data-testid={`scale-sort-${opt.key}`}
              onClick={() => handleChangeSortMode(opt.key)}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
                sortMode === opt.key
                  ? 'bg-amber-400 text-slate-950 border-amber-300'
                  : 'bg-white/5 text-slate-200 border-white/15 hover:border-white/35'
              }`}
            >
              {opt.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setShowFullStats((v) => !v)}
            className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/15 text-[11px] font-bold text-slate-200 hover:border-white/35 inline-flex items-center gap-1 cursor-pointer"
          >
            <Columns3 className="w-3 h-3 text-amber-300" />
            {showFullStats ? 'Compact View' : 'Full Stats'}
          </button>
          <button
            type="button"
            onClick={() => setShowGuide((v) => !v)}
            className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/15 text-[11px] font-bold text-cyan-300 inline-flex items-center gap-1 cursor-pointer"
          >
            <HelpCircle className="w-3 h-3" />
            {showGuide ? 'Hide Rules' : 'Guide'}
          </button>
        </div>
      </div>

      {/* Comparison Matrix */}
      {sortedGuesses.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/15 bg-[#070d1a]/50 px-4 py-7 text-center text-xs text-slate-300">
          {guesses.length === 0
            ? 'Name any Pokémon above. Each guess shows Type Match, Weight (▲ HEAVIER / ▼ LIGHTER), Height (▲ TALLER / ▼ SHORTER), and Gen!'
            : 'No guesses match the selected filter.'}
        </div>
      ) : (
        <div className="w-full max-w-full overflow-x-auto pb-1">
          <div className="min-w-[640px] space-y-2">
            {/* Table Column Headers */}
            <div
              className="grid gap-2 px-3 py-1 text-[10px] font-black uppercase tracking-wider text-slate-300"
              style={{
                gridTemplateColumns: `minmax(170px, 1.5fr) repeat(${columns.length}, minmax(95px, 1fr)) 76px`,
              }}
            >
              <div>Pokémon</div>
              {columns.map((col) => (
                <div key={col.key} className="text-center truncate" title={col.label}>
                  {col.key === 'types'
                    ? 'Type Match'
                    : col.key === 'weight'
                      ? 'Weight'
                      : col.key === 'height'
                        ? 'Height'
                        : col.key === 'generation'
                          ? 'Gen'
                          : col.shortLabel}
                </div>
              ))}
              <div className="text-center">Heat</div>
            </div>

            {/* Guess Rows */}
            {sortedGuesses.map((g) => {
              const comps = g.comparisons || {};
              return (
                <div
                  key={`${g.playerId || 'local'}-${g.attemptNumber}-${g.pokemonId}`}
                  data-testid="scale-guess-row"
                  data-pokemon-name={g.displayName}
                  data-attempt={g.attemptNumber}
                  data-heat={g.heatScore}
                  className="grid gap-2 items-center rounded-xl bg-[#070d1a]/60 border border-white/12 px-3 py-2 shadow-sm transition-all"
                  style={{
                    gridTemplateColumns: `minmax(170px, 1.5fr) repeat(${columns.length}, minmax(95px, 1fr)) 76px`,
                  }}
                >
                  {/* Pokémon Identity */}
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="font-mono-num text-[10px] font-black text-slate-400 w-4 shrink-0">
                      #{g.attemptNumber}
                    </span>
                    <PokemonImage
                      officialArtworkUrl={g.artworkUrl}
                      frontSpriteUrl={g.spriteUrl}
                      alt={g.displayName}
                      className="w-10 h-10 rounded-lg bg-white/5 border border-white/15 p-0.5 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-white truncate">
                        {g.displayName}
                      </div>
                      {g.playerName && (
                        <div className="text-[9px] text-cyan-300 font-bold truncate">
                          {g.playerName}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Attribute Cells */}
                  {columns.map((col) => {
                    const c = comps[col.key] || {
                      displayValue: '—',
                      status: 'far',
                      direction: 'match',
                    };
                    const cls = CELL_STATUS_CLASSES[c.status] || CELL_STATUS_CLASSES.far;
                    const arrowWord =
                      col.key === 'weight'
                        ? c.direction === 'up'
                          ? 'HEAVIER'
                          : 'LIGHTER'
                        : col.key === 'height'
                          ? c.direction === 'up'
                            ? 'TALLER'
                            : 'SHORTER'
                          : col.key === 'generation'
                            ? c.direction === 'up'
                              ? 'NEWER'
                              : 'OLDER'
                            : c.direction === 'up'
                              ? 'HIGHER'
                              : 'LOWER';

                    return (
                      <div
                        key={col.key}
                        title={`${col.label}: ${c.displayValue}`}
                        className={`rounded-xl border px-2 py-1.5 text-center flex flex-col items-center justify-center min-h-[46px] ${cls}`}
                      >
                        <div className="text-[11px] font-extrabold leading-tight truncate max-w-full">
                          {c.displayValue}
                        </div>
                        <div className="mt-0.5 flex items-center justify-center gap-1 text-[9px] font-black uppercase">
                          {c.status === 'exact' ? (
                            <span className="inline-flex items-center gap-0.5 text-emerald-300">
                              <Check className="w-3 h-3" /> EXACT
                            </span>
                          ) : col.key !== 'types' && (c.direction === 'up' || c.direction === 'down') ? (
                            <span className="inline-flex items-center gap-0.5 text-amber-200">
                              {c.direction === 'up' ? (
                                <ArrowUp className="w-3 h-3 text-emerald-300" />
                              ) : (
                                <ArrowDown className="w-3 h-3 text-sky-300" />
                              )}
                              {arrowWord}
                            </span>
                          ) : c.status === 'close' ? (
                            <span className="text-amber-200">≈ PARTIAL</span>
                          ) : (
                            <span className="inline-flex items-center gap-0.5 text-slate-400">
                              <X className="w-3 h-3" /> MISS
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  {/* Heat Score Pill */}
                  <div className="flex justify-center">
                    <span
                      className={`px-2.5 py-1.5 rounded-xl border font-mono-num text-sm font-black w-full text-center ${heatPillClass(g.heatScore)}`}
                    >
                      {g.heatScore}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Clear Color Legend */}
      <div className="rounded-xl bg-[#070d1a]/55 border border-white/12 px-3.5 py-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-300">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded bg-emerald-500/50 border border-emerald-400" />
          <strong>Green:</strong> Exact Match
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded bg-amber-400/50 border border-amber-400" />
          <strong>Amber:</strong> Partial / Close
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded bg-white/15 border border-white/30" />
          <strong>Gray:</strong> Miss
        </span>
        <span className="inline-flex items-center gap-1 text-cyan-200 font-semibold">
          <ArrowUp className="w-3 h-3 text-emerald-300" /> Mystery Pokémon is Higher / Heavier ·{' '}
          <ArrowDown className="w-3 h-3 text-sky-300" /> Lower / Lighter
        </span>
      </div>

      {showGuide && (
        <div className="rounded-xl bg-[#070d1a]/70 border border-white/15 p-3.5 text-xs text-slate-300 space-y-1.5">
          <div className="font-black uppercase tracking-wider text-cyan-300">
            How Heat Score Works
          </div>
          <p>
            Every guess scores from <strong>1 to 99</strong> (or <strong>100</strong> for an exact match) using proximity across Type, Weight, Height, Generation, and Base Stats. Round points award <strong>150 + 20 × remaining guesses</strong> on a solve.
          </p>
        </div>
      )}
    </div>
  );
}
