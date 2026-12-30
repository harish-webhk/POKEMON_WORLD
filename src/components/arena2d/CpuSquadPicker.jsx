import { useMemo, useState } from 'react';
import { RotateCcw, Search, Shield, Sparkles } from 'lucide-react';
import {
  CPU_DIFFICULTY_LEVELS,
  generateAutoCpuSquad,
  getCpuCandidateRoster,
  getCpuPokemonMeta,
  normalizeCpuDifficulty,
} from '../../arena2d/cpuSquadSelection.js';
import PokemonImage from '../PokemonImage.jsx';

export default function CpuSquadPicker({
  config,
  playerSquad = [],
  compact = false,
  onChange,
  onReroll,
  onReset,
  onMirror,
}) {
  const [editingSlot, setEditingSlot] = useState(null);
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [generationFilter, setGenerationFilter] = useState('all');
  const difficulty = normalizeCpuDifficulty(config?.difficulty);
  const candidates = useMemo(() => {
    const q = query.trim().toLowerCase();
    return getCpuCandidateRoster().filter((pokemon) => {
      const matchesQuery = !q || `${pokemon.display_name} ${pokemon.name}`.toLowerCase().includes(q);
      const matchesType = typeFilter === 'all' || pokemon.primary_type === typeFilter || pokemon.secondary_type === typeFilter;
      const matchesGeneration = generationFilter === 'all' || String(pokemon.generation_id || 1) === generationFilter;
      return matchesQuery && matchesType && matchesGeneration;
    });
  }, [generationFilter, query, typeFilter]);

  const update = (slots, nextDifficulty = difficulty) => {
    onChange?.({
      difficulty: nextDifficulty,
      slots,
      mode: slots.some((slot) => slot.source === 'manual') ? 'mixed' : 'auto',
    });
  };

  const choosePokemon = (pokemon) => {
    if (editingSlot === null) return;
    const slots = [...(config?.slots || [])];
    slots[editingSlot] = { pokemonId: String(pokemon.id), source: 'manual' };
    update(slots);
    setEditingSlot(null);
  };

  return (
    <section className="rounded-2xl bg-slate-950/55 border border-cyan-400/20 p-3 sm:p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-[11px] font-black uppercase tracking-[0.16em] text-cyan-200">CPU Roster</div>
          <div className="text-[10px] text-slate-400">{compact ? 'CPU Auto-Picked' : 'Auto-pick or override any slot before battle.'}</div>
        </div>
        <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2 py-1 text-[10px] font-black uppercase text-emerald-200">
          {(config?.slots || []).length}/3 ready
        </span>
      </div>

      {!compact && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {CPU_DIFFICULTY_LEVELS.map((level) => (
            <button
              key={level}
              type="button"
              onClick={() => {
                const generated = generateAutoCpuSquad({ difficulty: level, playerSquad, size: 3 });
                let generatedIndex = 0;
                const slots = (config?.slots || []).map((slot) =>
                  slot.source === 'manual' ? slot : generated[generatedIndex++]
                );
                update(slots, level);
              }}
              className={`rounded-lg border px-2 py-2 text-[10px] font-black uppercase tracking-wide ${difficulty === level ? 'border-amber-300 bg-amber-300 text-slate-950' : 'border-white/10 bg-white/[0.04] text-slate-300'}`}
            >
              {level}
            </button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-3 gap-2">
        {(config?.slots || []).map((slot, index) => {
          const pokemon = getCpuPokemonMeta(slot.pokemonId);
          return (
            <button
              key={`${slot.pokemonId}-${index}`}
              type="button"
              onClick={() => setEditingSlot(index)}
              className="group min-w-0 rounded-xl border border-white/10 bg-white/[0.04] p-2 text-center hover:border-cyan-300/60"
            >
              <div className="relative mx-auto flex h-12 w-12 items-center justify-center">
                <PokemonImage
                  officialArtworkUrl={pokemon?.official_artwork_url}
                  frontSpriteUrl={pokemon?.front_default_sprite}
                  alt={pokemon?.display_name || `CPU slot ${index + 1}`}
                  className="h-12 w-12 object-contain transition-transform group-hover:scale-110"
                />
              </div>
              <div className="truncate text-[10px] font-black text-white">{pokemon?.display_name || 'Choose Pokémon'}</div>
              <div className="mt-1 flex items-center justify-center gap-1">
                <span className="rounded bg-white/10 px-1.5 py-0.5 text-[8px] uppercase text-slate-300">{pokemon?.primary_type || 'type'}</span>
                <span className={`rounded px-1.5 py-0.5 text-[8px] font-black uppercase ${slot.source === 'manual' ? 'bg-fuchsia-400/20 text-fuchsia-200' : 'bg-cyan-400/20 text-cyan-200'}`}>
                  {slot.source === 'manual' ? 'custom' : 'auto'}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={onReroll} className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-300/25 bg-cyan-400/10 px-2.5 py-2 text-[10px] font-black uppercase text-cyan-200"><RotateCcw className="h-3 w-3" /> Re-roll CPU</button>
        <button type="button" onClick={onReset} className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-2 text-[10px] font-black uppercase text-slate-300">Reset to Auto-Pick</button>
        <button type="button" onClick={onMirror} className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300/25 bg-amber-300/10 px-2.5 py-2 text-[10px] font-black uppercase text-amber-200"><Shield className="h-3 w-3" /> Mirror Player Squad</button>
      </div>

      {editingSlot !== null && (
        <div className="rounded-xl border border-cyan-300/25 bg-slate-900/90 p-3 space-y-2">
          <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1.5">
            <Search className="h-3.5 w-3.5 text-slate-400" />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search Pokémon" className="min-w-0 flex-1 bg-transparent text-xs text-white outline-none" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)} className="rounded-lg bg-slate-950 border border-white/10 px-2 py-1.5 text-[10px] text-slate-200">
              <option value="all">All types</option>
              {[...new Set(getCpuCandidateRoster().flatMap((p) => [p.primary_type, p.secondary_type]).filter(Boolean))].map((type) => <option key={type} value={type}>{type}</option>)}
            </select>
            <select value={generationFilter} onChange={(event) => setGenerationFilter(event.target.value)} className="rounded-lg bg-slate-950 border border-white/10 px-2 py-1.5 text-[10px] text-slate-200">
              <option value="all">Gen I–IX</option>
              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((generation) => <option key={generation} value={generation}>Gen {generation}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5 max-h-40 overflow-y-auto">
            {candidates.map((pokemon) => (
              <button key={pokemon.id} type="button" onClick={() => choosePokemon(pokemon)} className="rounded-lg border border-white/10 bg-white/[0.04] p-1.5 text-center hover:border-cyan-300/60">
                <PokemonImage officialArtworkUrl={pokemon.official_artwork_url} frontSpriteUrl={pokemon.front_default_sprite} alt={pokemon.display_name} className="mx-auto h-9 w-9 object-contain" />
                <span className="block truncate text-[9px] text-slate-200">{pokemon.display_name}</span>
              </button>
            ))}
          </div>
          <button type="button" onClick={() => setEditingSlot(null)} className="text-[10px] font-bold text-slate-400 hover:text-white">Close picker</button>
        </div>
      )}
      <div className="flex items-center gap-1 text-[9px] uppercase tracking-wider text-slate-500"><Sparkles className="h-3 w-3" /> Manual overrides stay locked through rerolls and difficulty changes.</div>
    </section>
  );
}
