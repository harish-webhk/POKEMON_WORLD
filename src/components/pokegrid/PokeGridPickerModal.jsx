import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Search, Sparkles, X } from 'lucide-react';
import { TYPE_COLORS, getPokemonArtworkUrl } from '../../pokegrid/pokegridEngine.js';

export default function PokeGridPickerModal({
  isOpen,
  rowConstraint,
  colConstraint,
  catalog = [],
  usedPokemonIds = [],
  onSelect,
  onClose,
}) {
  const [query, setQuery] = useState('');
  const inputRef = useRef(null);

  useEffect(() => {
    if (!isOpen) {
      setQuery('');
      return undefined;
    }
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 30);
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose]);

  const usedSet = useMemo(() => new Set(usedPokemonIds.map((id) => Number(id))), [usedPokemonIds]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return catalog.slice(0, 36);
    }
    const cleanNum = q.replace(/^#/, '');
    const exactStarts = [];
    const contains = [];
    for (let i = 0; i < catalog.length; i += 1) {
      const p = catalog[i];
      const disp = String(p.display_name || '').toLowerCase();
      const raw = String(p.name || '').toLowerCase();
      const idStr = String(p.species_id || p.id);
      if (disp.startsWith(q) || raw.startsWith(q) || idStr === cleanNum) {
        exactStarts.push(p);
      } else if (
        disp.includes(q) ||
        raw.includes(q) ||
        (p.primary_type && p.primary_type.includes(q)) ||
        (p.secondary_type && p.secondary_type.includes(q))
      ) {
        contains.push(p);
      }
      if (exactStarts.length + contains.length >= 60) break;
    }
    return [...exactStarts, ...contains].slice(0, 48);
  }, [catalog, query]);

  if (!isOpen) return null;

  const handleFormSubmit = (e) => {
    e.preventDefault();
    const firstAvailable = filtered.find((p) => !usedSet.has(Number(p.id)));
    if (firstAvailable) {
      onSelect?.(firstAvailable);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fadeIn"
      role="dialog"
      aria-modal="true"
      aria-label="Select Pokémon for PokéGrid cell"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-2xl border border-emerald-400/40 bg-[#0B1220] shadow-[0_0_50px_rgba(16,185,129,0.2)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-slate-800/90 bg-gradient-to-r from-emerald-950/50 via-[#0E1627] to-cyan-950/50 flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.22em] text-emerald-300 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              LOCK IN MATRIX SPECIMEN
            </p>
            <div className="flex flex-wrap items-center gap-2 mt-1.5">
              <span className="px-2.5 py-1 rounded-lg text-xs font-extrabold bg-emerald-500/15 border border-emerald-400/45 text-emerald-200">
                {rowConstraint?.label}
              </span>
              <span className="text-xs font-black text-slate-500">×</span>
              <span className="px-2.5 py-1 rounded-lg text-xs font-extrabold bg-cyan-500/15 border border-cyan-400/45 text-cyan-200">
                {colConstraint?.label}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Pokémon picker"
            className="p-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-400 hover:text-white hover:border-slate-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search Form */}
        <form onSubmit={handleFormSubmit} className="p-4 border-b border-slate-800/80 bg-[#090F1B]">
          <div className="relative">
            <Search className="w-4 h-4 text-emerald-300/80 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search any Pokémon by name or # (e.g., Gengar, Charizard, Mega Rayquaza...)"
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-900/95 border border-slate-700 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/20 text-sm text-white placeholder-slate-500 outline-none transition-all"
            />
          </div>
          <p className="text-[11px] text-slate-400 mt-2">
            Tip: Wrong guesses consume 1 strike. Each Pokémon can only be used once per grid.
          </p>
        </form>

        {/* Results List */}
        <div className="max-h-[360px] overflow-y-auto p-3 space-y-1.5">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-400">
              No Pokémon found matching &ldquo;{query}&rdquo;.
            </div>
          ) : (
            filtered.map((p) => {
              const isUsed = usedSet.has(Number(p.id));
              const t1 = TYPE_COLORS[p.primary_type] || TYPE_COLORS.normal;
              const t2 = p.secondary_type ? TYPE_COLORS[p.secondary_type] || TYPE_COLORS.normal : null;
              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={isUsed}
                  onClick={() => onSelect?.(p)}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl border text-left transition-all ${
                    isUsed
                      ? 'bg-slate-900/40 border-slate-800/70 opacity-45 cursor-not-allowed'
                      : 'bg-slate-900/75 border-slate-800 hover:border-emerald-400/60 hover:bg-emerald-950/25 cursor-pointer'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={getPokemonArtworkUrl(p)}
                      alt={p.display_name}
                      loading="lazy"
                      className="w-11 h-11 object-contain rounded-lg bg-slate-950/90 p-1 border border-slate-800 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-display font-bold text-sm text-white truncate">
                          {p.display_name}
                        </span>
                        <span className="font-mono-num text-[10px] text-slate-500">
                          #{String(p.species_id || p.id).padStart(3, '0')}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        {p.primary_type && (
                          <span className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase border ${t1.bg} ${t1.border} ${t1.text}`}>
                            {p.primary_type}
                          </span>
                        )}
                        {p.secondary_type && t2 && (
                          <span className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase border ${t2.bg} ${t2.border} ${t2.text}`}>
                            {p.secondary_type}
                          </span>
                        )}
                        <span className="text-[10px] text-slate-500 font-semibold">
                          Gen {p.generation_id}
                        </span>
                      </div>
                    </div>
                  </div>

                  {isUsed ? (
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-800 text-[10px] font-bold text-slate-400 shrink-0">
                      <CheckCircle2 className="w-3 h-3" />
                      USED
                    </span>
                  ) : (
                    <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-400/40 text-[10px] font-black uppercase tracking-wider text-emerald-300 shrink-0">
                      Select
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
