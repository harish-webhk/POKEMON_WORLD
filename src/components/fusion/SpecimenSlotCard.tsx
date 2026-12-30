import { useEffect, useRef, useState } from 'react';
import { Check, Dices, Dna, Loader2, Plus, Search, X } from 'lucide-react';
import { TYPE_STYLES } from '../../data/pokemonMeta.js';
import {
  extractPokemonArtwork,
  extractStats,
  searchFusionSpecimens,
} from '../../fusion/fusionEngine.js';

interface SpecimenSlotCardProps {
  role: 'head' | 'body';
  pokemon: any | null;
  loading?: boolean;
  phase: 'idle' | 'partial' | 'loaded' | 'splicing' | 'completed';
  onSelectPokemonId: (idOrName: number | string) => void;
  onRandomize: () => void;
  onClear?: () => void;
}

const STAT_PAIRS = [
  { key: 'hp', label: 'HP' },
  { key: 'special_attack', label: 'SP. ATK' },
  { key: 'attack', label: 'ATK' },
  { key: 'special_defense', label: 'SP. DEF' },
  { key: 'defense', label: 'DEF' },
  { key: 'speed', label: 'SPD' },
];

export default function SpecimenSlotCard({
  role,
  pokemon,
  loading = false,
  phase,
  onSelectPokemonId,
  onRandomize,
  onClear,
}: SpecimenSlotCardProps) {
  const isHead = role === 'head';
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<any[]>([]);
  const [searching, setSearching] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onDocMouseDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocMouseDown);
    return () => document.removeEventListener('mousedown', onDocMouseDown);
  }, []);

  useEffect(() => {
    if (!dropdownOpen) return undefined;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const list = await searchFusionSpecimens(query, 12);
        if (!cancelled) setResults(list);
      } catch {
        if (!cancelled) setResults([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 160);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, dropdownOpen]);

  const stats = pokemon ? extractStats(pokemon) : null;
  const dexDisplay = pokemon
    ? `#${String(pokemon.species_id || pokemon.id).padStart(3, '0')}`
    : '';
  const primaryType = pokemon?.primary_type ? String(pokemon.primary_type).toLowerCase() : null;
  const secondaryType = pokemon?.secondary_type ? String(pokemon.secondary_type).toLowerCase() : null;

  const dockClass = isHead ? 'fusion-dock-purple' : 'fusion-dock-cyan';
  const accentText = isHead ? 'text-purple-300' : 'text-cyan-300';
  const accentHex = isHead ? '#C084FC' : '#22D3EE';
  const scannerBorder = isHead
    ? pokemon
      ? 'border-purple-400/75 shadow-[inset_0_0_32px_rgba(168,85,247,0.28)]'
      : 'border-purple-500/45 hover:border-purple-400/80 shadow-[inset_0_0_28px_rgba(147,51,234,0.18)]'
    : pokemon
      ? 'border-cyan-400/75 shadow-[inset_0_0_32px_rgba(34,211,238,0.28)]'
      : 'border-cyan-500/45 hover:border-cyan-400/80 shadow-[inset_0_0_28px_rgba(6,182,212,0.18)]';

  return (
    <section
      ref={rootRef}
      aria-label={isHead ? 'Specimen Dock A Primary Genome' : 'Specimen Dock B Secondary Genome'}
      className={`fusion-dock-panel ${dockClass} rounded-xl p-3.5 flex flex-col gap-2.5 transition-all`}
    >
      {/* Metallic Corner Tech Brackets */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute top-0 left-0 w-3.5 h-3.5 border-t-2 border-l-2 rounded-tl-xl ${
          isHead ? 'border-purple-300/85' : 'border-cyan-300/85'
        }`}
      />
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute top-0 right-0 w-3.5 h-3.5 border-t-2 border-r-2 rounded-tr-xl ${
          isHead ? 'border-purple-300/85' : 'border-cyan-300/85'
        }`}
      />
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute bottom-0 left-0 w-3.5 h-3.5 border-b-2 border-l-2 rounded-bl-xl ${
          isHead ? 'border-purple-300/85' : 'border-cyan-300/85'
        }`}
      />
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute bottom-0 right-0 w-3.5 h-3.5 border-b-2 border-r-2 rounded-br-xl ${
          isHead ? 'border-purple-300/85' : 'border-cyan-300/85'
        }`}
      />

      {/* Glowing Metallic Bottom Chassis Strip */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-10 bottom-0 h-[3px] rounded-full ${
          isHead
            ? 'bg-gradient-to-r from-transparent via-purple-400 to-transparent shadow-[0_0_14px_#c084fc]'
            : 'bg-gradient-to-r from-transparent via-cyan-400 to-transparent shadow-[0_0_14px_#22d3ee]'
        }`}
      />

      {/* Side Mechanical Conduit Socket facing the Central Reactor (Desktop) */}
      <div
        aria-hidden="true"
        className={`hidden xl:flex flex-col justify-center gap-2.5 absolute top-[34%] ${
          isHead ? '-right-[9px]' : '-left-[9px]'
        } z-20`}
      >
        {[0, 1].map((port) => (
          <div
            key={port}
            className={`w-2.5 h-7 rounded-sm border bg-slate-900 flex items-center justify-center ${
              isHead
                ? pokemon
                  ? 'border-purple-400 shadow-[0_0_12px_rgba(192,132,252,0.85)]'
                  : 'border-purple-500/60 shadow-[0_0_8px_rgba(168,85,247,0.45)]'
                : pokemon
                  ? 'border-cyan-400 shadow-[0_0_12px_rgba(34,211,238,0.85)]'
                  : 'border-cyan-500/60 shadow-[0_0_8px_rgba(34,211,238,0.45)]'
            }`}
          >
            <span
              className={`w-1 h-4 rounded-full ${
                isHead ? 'bg-purple-400' : 'bg-cyan-400'
              } ${pokemon ? 'animate-pulse' : 'opacity-65'}`}
            />
          </div>
        ))}
      </div>

      {/* Top Panel Title Bar */}
      <div className="flex items-center justify-between gap-2 pb-1 border-b border-slate-800/90">
        <div className="flex items-center gap-1.5 min-w-0">
          <Dna className={`w-3.5 h-3.5 shrink-0 ${isHead ? 'text-purple-400' : 'text-cyan-400'}`} />
          <span className="text-[11px] font-black uppercase tracking-wider text-slate-100 truncate">
            {isHead ? 'HEAD / PRIMARY (60% Stat Bias)' : 'BODY / SECONDARY (40% Stat Bias)'}
          </span>
        </div>
        {pokemon && onClear && phase !== 'splicing' ? (
          <button
            type="button"
            onClick={onClear}
            title="Clear specimen"
            aria-label={`Clear ${isHead ? 'primary' : 'secondary'} specimen`}
            className="p-0.5 rounded text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        ) : (
          <span className="text-[10px] font-mono text-slate-500 select-none">×</span>
        )}
      </div>

      {/* Search Field with Autocomplete */}
      <div className="relative">
        <div
          className={`flex items-center gap-2 rounded-lg bg-[#060A14]/95 border px-2.5 py-2 transition-colors ${
            isHead
              ? 'border-slate-700/85 focus-within:border-purple-400'
              : 'border-slate-700/85 focus-within:border-cyan-400'
          }`}
        >
          <input
            ref={inputRef}
            type="text"
            value={query}
            disabled={phase === 'splicing'}
            onFocus={() => setDropdownOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setDropdownOpen(true);
            }}
            placeholder={
              isHead
                ? 'Search Pokémon... (e.g., Charizard, Mewtwo...)'
                : 'Search Pokémon... (e.g., Blastoise, Gengar...)'
            }
            className="w-full bg-transparent text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
          />
          {searching ? (
            <Loader2 className={`w-3.5 h-3.5 animate-spin shrink-0 ${accentText}`} />
          ) : (
            <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          )}
        </div>

        {dropdownOpen && (
          <div
            className={`absolute left-0 right-0 top-[calc(100%+6px)] z-40 max-h-64 overflow-y-auto rounded-xl border bg-[#070B18]/98 shadow-2xl divide-y divide-slate-800/80 ${
              isHead ? 'border-purple-500/50' : 'border-cyan-500/50'
            }`}
          >
            {results.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-slate-400">
                {searching ? 'Scanning PokéAPI & Pokédex...' : 'No Pokémon found. Try a name or #1–1025.'}
              </div>
            ) : (
              results.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectPokemonId(item.id);
                    setQuery('');
                    setDropdownOpen(false);
                  }}
                  className={`w-full px-3 py-2 flex items-center gap-2.5 text-left transition-colors cursor-pointer ${
                    isHead ? 'hover:bg-purple-500/15' : 'hover:bg-cyan-500/15'
                  }`}
                >
                  <img
                    src={extractPokemonArtwork(item)}
                    alt={item.display_name}
                    className="w-9 h-9 object-contain shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-white truncate">{item.display_name}</div>
                    <div className="text-[10px] text-slate-400 font-mono-num">
                      #{String(item.species_id || item.id).padStart(3, '0')} · {String(item.primary_type || '').toUpperCase()}
                      {item.secondary_type ? ` / ${String(item.secondary_type).toUpperCase()}` : ''}
                    </div>
                  </div>
                  <span className={`text-[10px] font-mono-num font-bold ${accentText}`}>
                    {item.base_stat_total || item.pokemon_stats?.base_stat_total || '—'}
                  </span>
                </button>
              ))
            )}
          </div>
        )}
      </div>

      {/* HOLOGRAPHIC SPECIMEN SCANNER BAY */}
      <div
        className={`relative rounded-xl border overflow-hidden transition-all bg-[#070B18]/95 ${scannerBorder}`}
      >
        {/* Inner Holographic Micro-Grid */}
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none opacity-25"
          style={{
            backgroundImage: isHead
              ? 'linear-gradient(rgba(192,132,252,0.22) 1px, transparent 1px), linear-gradient(90deg, rgba(192,132,252,0.22) 1px, transparent 1px)'
              : 'linear-gradient(rgba(34,211,238,0.22) 1px, transparent 1px), linear-gradient(90deg, rgba(34,211,238,0.22) 1px, transparent 1px)',
            backgroundSize: '18px 18px',
          }}
        />

        {/* Dock Telemetry Header Strip */}
        <div
          className={`relative z-10 flex items-center justify-between gap-2 px-2.5 py-1.5 border-b ${
            isHead
              ? 'bg-purple-950/45 border-purple-500/35'
              : 'bg-cyan-950/40 border-cyan-500/35'
          }`}
        >
          <span className={`text-[9px] font-black uppercase tracking-[0.14em] truncate ${accentText}`}>
            {isHead ? 'SPECIMEN DOCK A // PRIMARY GENOME' : 'SPECIMEN DOCK B // SECONDARY GENOME'}
          </span>
          <div className="flex items-center gap-1 shrink-0" aria-hidden="true">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                pokemon ? 'bg-emerald-400 shadow-[0_0_6px_#34d399]' : 'bg-rose-400/80'
              }`}
            />
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                pokemon
                  ? isHead
                    ? 'bg-purple-400 shadow-[0_0_6px_#c084fc]'
                    : 'bg-cyan-400 shadow-[0_0_6px_#22d3ee]'
                  : 'bg-emerald-400/75'
              }`}
            />
          </div>
        </div>

        {/* Scanner Viewport */}
        {!pokemon ? (
          <button
            type="button"
            onClick={() => {
              setDropdownOpen(true);
              inputRef.current?.focus();
            }}
            className="relative w-full h-[212px] flex flex-col items-center justify-center p-3 text-center cursor-pointer group"
          >
            {/* Top-right micro telemetry label */}
            <div className="absolute top-2 right-2.5 text-right pointer-events-none">
              <div className={`text-[7px] font-mono uppercase tracking-widest opacity-70 ${accentText}`}>
                {isHead ? 'REACTOR CORE' : 'GENETIC TELEMETRY'}
              </div>
              <div className="text-[7px] font-mono uppercase tracking-widest text-slate-400">
                {isHead ? 'V4.2' : 'OFFLINE'}
              </div>
            </div>

            {/* Rotating Holographic Circular Scanner Rings */}
            <div className="relative flex items-center justify-center w-36 h-36">
              <div
                aria-hidden="true"
                className="absolute inset-0 rounded-full blur-xl opacity-35 group-hover:opacity-60 transition-opacity"
                style={{
                  background: `radial-gradient(circle, ${accentHex}77 0%, transparent 72%)`,
                }}
              />
              <svg
                aria-hidden="true"
                viewBox="0 0 160 160"
                className="absolute inset-0 w-full h-full fusion-scanner-spin"
              >
                <circle
                  cx="80"
                  cy="80"
                  r="72"
                  fill="none"
                  stroke={accentHex}
                  strokeWidth="1.5"
                  strokeOpacity="0.55"
                  strokeDasharray="16 8 4 8"
                />
                <circle
                  cx="80"
                  cy="80"
                  r="64"
                  fill="none"
                  stroke={accentHex}
                  strokeWidth="3"
                  strokeOpacity="0.25"
                  strokeDasharray="40 28"
                />
              </svg>
              <svg
                aria-hidden="true"
                viewBox="0 0 160 160"
                className="absolute inset-0 w-full h-full fusion-scanner-spin-rev"
              >
                <circle
                  cx="80"
                  cy="80"
                  r="52"
                  fill="none"
                  stroke={accentHex}
                  strokeWidth="1.2"
                  strokeOpacity="0.45"
                  strokeDasharray="3 6"
                />
              </svg>

              {/* Central Plus Reticle */}
              {loading ? (
                <Loader2 className={`w-8 h-8 animate-spin relative z-10 ${accentText}`} />
              ) : (
                <div
                  className={`relative z-10 w-12 h-12 rounded-full border flex items-center justify-center transition-transform duration-300 group-hover:scale-110 ${
                    isHead
                      ? 'border-purple-300/75 bg-purple-500/20 text-purple-100 shadow-[0_0_24px_rgba(192,132,252,0.55)]'
                      : 'border-cyan-300/75 bg-cyan-500/20 text-cyan-100 shadow-[0_0_24px_rgba(34,211,238,0.55)]'
                  }`}
                >
                  <Plus className="w-6 h-6" />
                </div>
              )}
            </div>

            {/* Scanner Prompt Copy */}
            <div className="relative z-10 -mt-2 space-y-0.5">
              <p className="text-xs font-black uppercase tracking-wider text-white">
                {isHead ? 'SELECT PRIMARY POKÉMON' : 'SELECT SECONDARY POKÉMON'}
              </p>
              <p className="text-[10px] text-slate-300/80 max-w-[200px] leading-snug">
                {isHead
                  ? 'Load head & primary genome from Pokédex'
                  : 'Load body & secondary genome from Pokédex'}
              </p>
            </div>

            {/* Bottom Micro-Telemetry Footer */}
            <div className="absolute bottom-1.5 inset-x-2.5 flex items-center justify-between text-[7px] font-mono uppercase text-slate-500 pointer-events-none">
              <span>{isHead ? 'SEQ-A // STANDBY' : 'SEQ-B // STANDBY'}</span>
              <span
                className={`inline-block h-1 w-10 rounded-full ${
                  isHead ? 'bg-purple-500/45' : 'bg-cyan-500/45'
                }`}
              />
            </div>
          </button>
        ) : (
          <div className="relative p-2.5 space-y-2">
            <div className="relative h-[162px] flex items-center justify-center overflow-hidden">
              {/* Active Scanner Halo behind Selected Pokémon */}
              <div
                aria-hidden="true"
                className="absolute inset-0 pointer-events-none"
                style={{
                  background: `radial-gradient(circle at 50% 52%, ${accentHex}44 0%, ${accentHex}14 45%, transparent 72%)`,
                }}
              />
              <svg
                aria-hidden="true"
                viewBox="0 0 180 180"
                className="absolute w-40 h-40 opacity-50 fusion-scanner-spin pointer-events-none"
              >
                <circle
                  cx="90"
                  cy="90"
                  r="76"
                  fill="none"
                  stroke={accentHex}
                  strokeWidth="1.5"
                  strokeDasharray="18 10"
                />
              </svg>

              {/* Step 3 Holographic Completion Stamp Overlays */}
              {phase === 'completed' && (
                <div className="absolute top-1 right-1 z-20 flex flex-col items-end gap-1">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-950/90 border border-emerald-400/65 text-[9px] font-black uppercase tracking-wider text-emerald-300 shadow-[0_0_12px_rgba(52,211,153,0.4)]">
                    <Check className="w-2.5 h-2.5" />
                    GENE MATCHED
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-950/85 border border-cyan-400/45 text-[9px] font-bold uppercase tracking-wider text-cyan-200">
                    <Dna className="w-2.5 h-2.5 text-cyan-300" />
                    DNA EXTRACTED
                  </span>
                </div>
              )}

              {loading ? (
                <Loader2 className={`w-8 h-8 animate-spin relative z-10 ${accentText}`} />
              ) : (
                <img
                  src={extractPokemonArtwork(pokemon)}
                  alt={pokemon.display_name}
                  className={`relative z-10 w-36 h-36 object-contain transition-transform duration-300 ${
                    phase === 'splicing' ? 'scale-90 opacity-65 animate-pulse' : 'hover:scale-105'
                  }`}
                  style={{
                    filter: `drop-shadow(0 0 20px ${accentHex}99)`,
                  }}
                />
              )}
            </div>

            {/* Selected Pokémon Identity Strip */}
            <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-800/80">
              <div className="min-w-0">
                <div className="flex items-baseline gap-1.5">
                  <h3 className="font-display text-sm font-black text-white truncate">
                    {pokemon.display_name}
                  </h3>
                  <span className="font-mono-num text-[10px] font-bold text-slate-400">
                    {dexDisplay}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {primaryType && (
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase border ${
                      TYPE_STYLES[primaryType]?.bg || 'bg-slate-800'
                    } ${TYPE_STYLES[primaryType]?.text || 'text-slate-200'} ${
                      TYPE_STYLES[primaryType]?.border || 'border-slate-700'
                    }`}
                  >
                    {TYPE_STYLES[primaryType]?.label || primaryType}
                  </span>
                )}
                {secondaryType && (
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase border ${
                      TYPE_STYLES[secondaryType]?.bg || 'bg-slate-800'
                    } ${TYPE_STYLES[secondaryType]?.text || 'text-slate-200'} ${
                      TYPE_STYLES[secondaryType]?.border || 'border-slate-700'
                    }`}
                  >
                    {TYPE_STYLES[secondaryType]?.label || secondaryType}
                  </span>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 2-Column Technical Stat Indicators & BST */}
      <div className="pt-1 space-y-1.5">
        <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
          {STAT_PAIRS.map((st) => {
            const val = stats ? stats[st.key as keyof typeof stats] : null;
            const pct = val != null ? Math.min(100, Math.round((Number(val) / 180) * 100)) : 0;
            return (
              <div key={st.key} className="flex items-center gap-1.5 text-[10px]">
                <span className="w-11 font-bold text-slate-400 shrink-0">{st.label}</span>
                <div className="flex-1 h-1.5 rounded-full bg-slate-800/95 border border-slate-700/60 overflow-hidden">
                  {val != null && (
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        isHead
                          ? 'bg-gradient-to-r from-purple-600 via-fuchsia-400 to-purple-300'
                          : 'bg-gradient-to-r from-sky-600 via-cyan-400 to-teal-300'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  )}
                </div>
                <span className="w-6 text-right font-mono-num font-bold text-slate-200 shrink-0">
                  {val != null ? val : '--'}
                </span>
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-between pt-1.5 border-t border-slate-800/90 text-[11px]">
          <span className="font-black uppercase tracking-wider text-slate-400">BST</span>
          <span className={`font-mono-num font-black ${stats ? accentText : 'text-slate-500'}`}>
            {stats ? stats.base_stat_total : '--'}
          </span>
        </div>
      </div>

      {/* Metallic Randomize Selection Button */}
      <button
        type="button"
        disabled={loading || phase === 'splicing'}
        onClick={onRandomize}
        className={`w-full py-2 rounded-lg bg-gradient-to-b from-slate-800/90 to-slate-900/95 border text-xs font-bold text-slate-100 hover:text-white flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-50 ${
          isHead
            ? 'border-slate-700 hover:border-purple-400/75 hover:shadow-[0_0_16px_rgba(168,85,247,0.25)]'
            : 'border-slate-700 hover:border-cyan-400/75 hover:shadow-[0_0_16px_rgba(34,211,238,0.25)]'
        }`}
      >
        <Dices className={`w-3.5 h-3.5 ${accentText}`} />
        <span>Randomize Selection</span>
      </button>
    </section>
  );
}
