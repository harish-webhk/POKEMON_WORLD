import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Brain,
  CheckCircle2,
  Eye,
  EyeOff,
  Info,
  Lock,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  GRID_SIZE,
  computeDeterministicRarityPct,
  getPokemonArtworkUrl,
  getValidPokemonForCell,
  validateCellGuess,
} from '../../pokegrid/pokegridEngine.js';

function capitalize(str = '') {
  return str ? str.charAt(0).toUpperCase() + str.slice(1) : '';
}

function formatPokemonTypes(p) {
  return [p.primary_type, p.secondary_type].filter(Boolean).map(capitalize).join('/');
}

function getRelevantStatText(pokemon, rowC, colC) {
  const statConstraint = rowC?.kind === 'stat' ? rowC : colC?.kind === 'stat' ? colC : null;
  if (statConstraint) {
    if (statConstraint.statKey === 'speed') return `Speed ${pokemon.speed}`;
    if (statConstraint.statKey === 'attack') return `Attack ${pokemon.attack}`;
    if (statConstraint.statKey === 'special_attack') return `Sp.Atk ${pokemon.special_attack}`;
    if (statConstraint.statKey === 'hp') return `HP ${pokemon.hp}`;
    if (statConstraint.statKey === 'defense') return `Defense ${pokemon.defense}`;
    if (statConstraint.statKey === 'bst') return `BST ${pokemon.base_stat_total}`;
  }
  return `Gen ${pokemon.generation_id} • BST ${pokemon.base_stat_total}`;
}

function describeSingleRuleFailure(constraint) {
  if (!constraint) return 'Does not match rule';
  if (constraint.kind === 'type') return `Missing ${capitalize(constraint.typeKey)} Type`;
  if (constraint.kind === 'generation') return `Not ${constraint.label}`;
  if (constraint.id === 'status_legendary') return 'Not Legendary / Mythical';
  if (constraint.id === 'form_mega') return 'Not Mega Evolution';
  if (constraint.id === 'form_regional') return 'Not Regional Form';
  if (constraint.id === 'typing_mono') return 'Not Mono-Type';
  if (constraint.id === 'typing_dual') return 'Not Dual-Type';
  if (constraint.id === 'stat_speed_100') return 'Speed < 100';
  if (constraint.id === 'stat_speed_110') return 'Speed < 110';
  if (constraint.id === 'stat_attack_110') return 'Attack < 110';
  if (constraint.id === 'stat_spatk_110') return 'Sp.Atk < 110';
  if (constraint.id === 'stat_hp_100') return 'HP < 100';
  if (constraint.id === 'stat_def_100') return 'Defense < 100';
  if (constraint.id === 'stat_bst_550') return 'BST < 550';
  if (constraint.id === 'stat_bst_600') return 'BST < 600';
  return `Fails ${constraint.label}`;
}

export function buildIneligibleExplanation(validation, rowC, colC) {
  if (validation?.duplicate) return 'Already placed in grid';
  if (!validation?.matchedRow && !validation?.matchedCol) {
    return `Ineligible (${describeSingleRuleFailure(rowC)} & ${describeSingleRuleFailure(colC)})`;
  }
  if (!validation?.matchedRow) {
    return `Ineligible (${describeSingleRuleFailure(rowC)})`;
  }
  if (!validation?.matchedCol) {
    return `Ineligible (${describeSingleRuleFailure(colC)})`;
  }
  return 'Ineligible';
}

export default function PokeGridSelectionPanel({
  puzzle,
  selectedCellIdx,
  catalog = [],
  usedPokemonIds = [],
  mode = 'daily',
  finished = false,
  onSelectPokemon,
  onOpenSolutions,
  onClose = null,
  autoFocusSearch = false,
}) {
  const [query, setQuery] = useState('');
  // Practice Hints are strictly OFF in Daily Matrix and default OFF in Endless Practice
  const [practiceHints, setPracticeHints] = useState(false);
  const inputRef = useRef(null);

  const hintsActive = mode === 'endless' && practiceHints;

  const rowIdx = selectedCellIdx != null ? Math.floor(selectedCellIdx / GRID_SIZE) : 0;
  const colIdx = selectedCellIdx != null ? selectedCellIdx % GRID_SIZE : 0;
  const rowC = puzzle?.rows?.[rowIdx] || null;
  const colC = puzzle?.cols?.[colIdx] || null;

  useEffect(() => {
    setQuery('');
    if (autoFocusSearch) {
      const t = window.setTimeout(() => inputRef.current?.focus(), 40);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [selectedCellIdx, autoFocusSearch]);

  useEffect(() => {
    if (mode === 'daily' && practiceHints) {
      setPracticeHints(false);
    }
  }, [mode, practiceHints]);

  const usedSet = useMemo(() => new Set(usedPokemonIds.map((id) => Number(id))), [usedPokemonIds]);

  const validPoolForCell = useMemo(() => {
    if (!hintsActive || !puzzle || selectedCellIdx == null) return [];
    return getValidPokemonForCell(puzzle, rowIdx, colIdx, catalog);
  }, [hintsActive, puzzle, selectedCellIdx, rowIdx, colIdx, catalog]);

  const rowChipText = rowC
    ? (rowC.shortLabel || rowC.label).replace(/\s+TYPE$/i, '').toUpperCase()
    : 'ROW';
  const colChipText = colC
    ? (colC.shortLabel || colC.label).replace(/\s+TYPE$/i, '').toUpperCase()
    : 'COL';

  // Neutral name/Dex-only search: NEVER pre-suggests answers when empty and NEVER leaks types/validity in Blind Mode!
  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || !puzzle || selectedCellIdx == null) return [];

    const cleanNum = q.replace(/^#/, '');
    const exact = [];
    const starts = [];
    const includes = [];

    for (let i = 0; i < catalog.length; i += 1) {
      const p = catalog[i];
      const disp = String(p.display_name || '').toLowerCase();
      const raw = String(p.name || '').toLowerCase();
      const idStr = String(p.species_id || p.id);

      if (disp === q || raw === q || (cleanNum && idStr === cleanNum)) {
        exact.push(p);
      } else if (disp.startsWith(q) || raw.startsWith(q)) {
        starts.push(p);
      } else if (disp.includes(q) || raw.includes(q)) {
        includes.push(p);
      }
    }

    const byDex = (a, b) => Number(a.species_id || a.id) - Number(b.species_id || b.id);
    exact.sort(byDex);
    starts.sort(byDex);
    includes.sort(byDex);

    const merged = [...exact, ...starts, ...includes].slice(0, 32);

    return merged.map((p) => {
      const isDuplicate = usedSet.has(Number(p.id));
      if (!hintsActive) {
        return {
          pokemon: p,
          isDuplicate,
          hintInfo: null,
        };
      }

      const validation = validateCellGuess({
        puzzle,
        rowIdx,
        colIdx,
        pokemon: p,
        usedPokemonIds,
      });
      const pickRate = validation.valid
        ? computeDeterministicRarityPct({ pokemon: p, validPool: validPoolForCell })
        : null;

      return {
        pokemon: p,
        isDuplicate,
        hintInfo: {
          valid: validation.valid,
          pickRate,
          ineligibleText: validation.valid
            ? null
            : buildIneligibleExplanation(validation, rowC, colC),
        },
      };
    });
  }, [
    query,
    puzzle,
    selectedCellIdx,
    catalog,
    usedSet,
    hintsActive,
    rowIdx,
    colIdx,
    usedPokemonIds,
    validPoolForCell,
    rowC,
    colC,
  ]);

  const handleSubmitForm = (e) => {
    e.preventDefault();
    if (finished || selectedCellIdx == null || !query.trim()) return;
    const firstAvailable = searchResults.find((item) => !item.isDuplicate);
    if (firstAvailable) {
      onSelectPokemon?.(firstAvailable.pokemon);
      setQuery('');
    }
  };

  return (
    <aside
      aria-label="Pokémon selection panel"
      className="h-full flex flex-col rounded-2xl border border-white/15 bg-[#0d1422]/60 backdrop-blur-md shadow-[0_8px_32px_rgba(0,0,0,0.45)] overflow-hidden"
    >
      {/* Header */}
      <div className="px-4 py-3.5 border-b border-white/10 bg-white/[0.03] flex items-start justify-between gap-2">
        <div className="min-w-0 space-y-1.5">
          <div className="font-display text-xs sm:text-[13px] font-black uppercase tracking-wider text-white">
            SELECT POKÉMON FOR CELL
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-cyan-500/20 border border-cyan-400/55 text-[10px] font-black uppercase tracking-wider text-cyan-200">
              {rowChipText}
            </span>
            <span className="text-[10px] font-black text-slate-400">+</span>
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-white/[0.06] border border-white/20 text-[10px] font-black uppercase tracking-wider text-slate-100">
              {colChipText}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {mode === 'daily' ? (
            <span
              title="Daily Matrix is always Blind Mode — no hints or pre-suggestions"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-400/45 text-[10px] font-black uppercase text-emerald-200"
            >
              <Lock className="w-3 h-3" />
              Blind Mode
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setPracticeHints((v) => !v)}
              title="Toggle optional study hints in Endless Practice"
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[10px] font-black uppercase transition-colors cursor-pointer ${
                hintsActive
                  ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                  : 'bg-white/[0.05] border-white/15 text-slate-300 hover:text-white'
              }`}
            >
              {hintsActive ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
              {hintsActive ? 'Hints ON' : 'Hints OFF'}
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close selection drawer"
              className="p-1.5 rounded-lg bg-white/[0.06] border border-white/15 text-slate-300 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Name-Only Search Input */}
      <form
        onSubmit={handleSubmitForm}
        className="px-4 py-3 border-b border-white/10 bg-white/[0.02] flex items-center gap-2"
      >
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-cyan-300/75 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            disabled={finished}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type a Pokémon name or #Dex..."
            autoComplete="off"
            className="w-full pl-9 pr-8 py-2.5 rounded-xl bg-[#070d1a]/65 border border-cyan-400/45 focus:border-cyan-300 text-xs sm:text-sm text-white placeholder-slate-400 outline-none transition-all disabled:opacity-50 shadow-[inset_0_0_16px_rgba(34,211,238,0.08)]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </form>

      {/* Main Content Area: Blind Prompt (when empty) OR Neutral Name Results */}
      <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-2 min-h-[280px] max-h-[465px]">
        {finished ? (
          <div className="h-full flex flex-col items-center justify-center text-center py-8 px-4 space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-400/50 flex items-center justify-center text-emerald-300">
              <Sparkles className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-display text-sm font-black uppercase tracking-wide text-white">
                Matrix Completed
              </h3>
              <p className="text-xs text-slate-400 mt-1">
                Click any cell on the 3×3 board or use Inspect Solutions to explore all valid Pokémon and rarity rates.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenSolutions?.(selectedCellIdx ?? 0)}
              className="px-4 py-2 rounded-xl bg-cyan-500/20 border border-cyan-400/60 text-xs font-black text-cyan-200 hover:bg-cyan-500/30 cursor-pointer"
            >
              Open Solutions Explorer
            </button>
          </div>
        ) : !query.trim() ? (
          <div className="h-full flex flex-col items-center justify-center text-center py-8 px-4 space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-cyan-500/12 border border-cyan-400/45 flex items-center justify-center text-cyan-300 shadow-[0_0_24px_rgba(34,211,238,0.18)]">
              <Brain className="w-7 h-7" />
            </div>

            <div className="space-y-1.5">
              <h3 className="font-display text-sm font-black uppercase tracking-wider text-white">
                Think &amp; Guess From Memory
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed max-w-[280px] mx-auto">
                No spoilers or pre-suggested answers! Name a Pokémon that satisfies <strong className="text-cyan-200">both</strong> conditions below:
              </p>
            </div>

            {rowC && colC && (
              <div className="w-full rounded-xl border border-white/15 bg-white/[0.04] backdrop-blur-sm p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                    Row Rule
                  </span>
                  <span className="font-bold text-cyan-200">{rowC.label}</span>
                </div>
                <div className="border-t border-white/10" />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                    Column Rule
                  </span>
                  <span className="font-bold text-emerald-200">{colC.label}</span>
                </div>
              </div>
            )}

            <p className="text-[11px] text-slate-500">
              Start typing a Pokémon&apos;s name above, then click <strong className="text-slate-300">GUESS</strong> to lock it in.
            </p>
          </div>
        ) : searchResults.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">
            No Pokémon named &ldquo;{query}&rdquo; found in Pokédex.
          </div>
        ) : (
          searchResults.map(({ pokemon, isDuplicate, hintInfo }) => (
            <div
              key={pokemon.id}
              className={`group rounded-xl border px-3 py-2 flex items-center justify-between gap-2.5 transition-all ${
                isDuplicate
                  ? 'bg-white/[0.03] border-white/10 opacity-55'
                  : 'bg-white/[0.05] border-white/15 hover:border-cyan-400/70 hover:bg-cyan-500/10'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-xl border bg-[#070d1a]/60 border-white/15 flex items-center justify-center p-1 shrink-0">
                  <img
                    src={getPokemonArtworkUrl(pokemon)}
                    alt={pokemon.display_name}
                    loading="lazy"
                    className="w-9 h-9 object-contain drop-shadow-[0_2px_6px_rgba(0,0,0,0.65)] transition-transform duration-200 group-hover:scale-105"
                  />
                </div>

                <div className="min-w-0">
                  <div className="font-display text-xs sm:text-sm font-extrabold text-white truncate">
                    {pokemon.display_name}
                  </div>
                  <div className="font-mono-num text-[11px] font-semibold text-slate-400">
                    #{String(pokemon.species_id || pokemon.id).padStart(3, '0')}
                    {hintsActive && (
                      <span className="ml-1.5 font-sans text-slate-400">
                        • {formatPokemonTypes(pokemon)} • {getRelevantStatText(pokemon, rowC, colC)}
                      </span>
                    )}
                  </div>
                  {hintsActive && hintInfo && (
                    <div
                      className={`text-[10px] font-bold mt-0.5 ${
                        hintInfo.valid ? 'text-emerald-300' : 'text-rose-400'
                      }`}
                    >
                      {hintInfo.valid
                        ? `Valid Match • ~${Number(hintInfo.pickRate).toFixed(1)}% Pick Rate`
                        : hintInfo.ineligibleText}
                    </div>
                  )}
                </div>
              </div>

              {isDuplicate ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800/90 border border-slate-700 text-[10px] font-black uppercase text-slate-400 shrink-0">
                  <CheckCircle2 className="w-3 h-3" />
                  USED
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onSelectPokemon?.(pokemon);
                    setQuery('');
                  }}
                  className="px-3 py-1.5 rounded-lg border bg-cyan-500/20 hover:bg-cyan-400 border-cyan-400/65 text-cyan-100 hover:text-slate-950 text-[11px] font-black uppercase tracking-wider transition-all cursor-pointer shrink-0"
                >
                  GUESS
                </button>
              )}
            </div>
          ))
        )}
      </div>

      {/* Bottom Tip Banner */}
      <div className="px-3.5 py-3 border-t border-white/10 bg-white/[0.02]">
        <div className="rounded-xl border border-amber-400/25 bg-amber-500/10 px-3 py-2 flex items-center gap-2 text-[11px] text-amber-100/90">
          <Info className="w-3.5 h-3.5 text-amber-300 shrink-0" />
          <span>
            <strong className="text-white">Rule:</strong> Wrong guesses cost 1 of your 9 tries. Obscure picks earn a lower Rarity Score!
          </span>
        </div>
      </div>
    </aside>
  );
}
