import { useMemo, useState } from 'react';
import { Search, X, Plus, Sparkles } from 'lucide-react';
import { getCardArtworkUrl } from '../../pokepacks/pokepacksCatalog.js';

const TYPES = ['all', 'normal', 'fire', 'water', 'grass', 'electric', 'psychic', 'ghost', 'dragon', 'dark', 'steel', 'fighting'];

export default function PokemonPickerModal({ open, candidates = [], onClose, onPick }) {
  const [search, setSearch] = useState('');
  const [type, setType] = useState('all');
  const [generation, setGeneration] = useState('all');

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return candidates.filter((pokemon) => {
      const name = String(pokemon.name || pokemon.display_name || '').toLowerCase();
      const id = Number(pokemon.pokemon_id || pokemon.species_id || pokemon.id || 0);
      const pokemonType = String(pokemon.card_type || pokemon.primary_type || 'normal').toLowerCase();
      const gen = Number(pokemon.generation_id || (id <= 151 ? 1 : id <= 251 ? 2 : id <= 386 ? 3 : id <= 493 ? 4 : id <= 649 ? 5 : id <= 721 ? 6 : id <= 809 ? 7 : id <= 905 ? 8 : 9));
      return (!needle || name.includes(needle) || String(id).includes(needle)) &&
        (type === 'all' || pokemonType === type) &&
        (generation === 'all' || gen === Number(generation));
    }).slice(0, 80);
  }, [candidates, search, type, generation]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-3" role="dialog" aria-modal="true">
      <div className="w-full max-w-3xl max-h-[88vh] overflow-hidden rounded-2xl border border-cyan-400/40 bg-[#0b1425] shadow-[0_0_60px_rgba(34,211,238,0.2)]">
        <div className="flex items-center justify-between gap-3 border-b border-slate-700/70 px-4 py-3">
          <div>
            <h2 className="font-display text-lg font-black text-white">Choose Any Pokémon</h2>
            <p className="text-[11px] text-slate-400">Add a catalogue Pokémon to My Pokémon and your active squad.</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white" aria-label="Close picker"><X className="h-5 w-5" /></button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_140px_110px] gap-2 px-4 py-3 border-b border-slate-800">
          <label className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-950/70 px-3 py-2"><Search className="h-4 w-4 text-cyan-300" /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name or Pokédex #" className="min-w-0 flex-1 bg-transparent text-xs text-white outline-none" /></label>
          <select value={type} onChange={(e) => setType(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-2 text-xs text-white"><option value="all">All types</option>{TYPES.slice(1).map((item) => <option key={item} value={item}>{item}</option>)}</select>
          <select value={generation} onChange={(e) => setGeneration(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-2 text-xs text-white"><option value="all">Gen I–IX</option>{Array.from({ length: 9 }, (_, i) => <option key={i + 1} value={i + 1}>Gen {i + 1}</option>)}</select>
        </div>
        <div className="grid max-h-[58vh] grid-cols-2 gap-2 overflow-y-auto p-4 sm:grid-cols-4">
          {filtered.map((pokemon) => {
            const id = Number(pokemon.pokemon_id || pokemon.species_id || pokemon.id || 25);
            const name = pokemon.name || pokemon.display_name || `Pokémon #${id}`;
            const artwork = pokemon.artwork_url || pokemon.official_artwork_url || getCardArtworkUrl(pokemon);
            return <button key={`${id}-${name}`} type="button" onClick={() => onPick?.(pokemon)} className="group rounded-xl border border-slate-700/80 bg-slate-900/70 p-2 text-left transition hover:border-cyan-400 hover:bg-cyan-950/30">
              <div className="flex h-20 items-center justify-center"><img src={artwork} alt="" className="h-16 w-16 object-contain transition group-hover:scale-110" /></div>
              <div className="truncate text-xs font-black text-white">{name}</div>
              <div className="mt-0.5 flex items-center justify-between text-[10px] text-slate-400"><span>#{String(id).padStart(3, '0')}</span><span>{pokemon.card_type || pokemon.primary_type || 'normal'}</span><Plus className="h-3 w-3 text-cyan-300" /></div>
            </button>;
          })}
          {filtered.length === 0 && <div className="col-span-full py-10 text-center text-xs text-slate-400"><Sparkles className="mx-auto mb-2 h-5 w-5 text-cyan-300" />No Pokémon match those filters.</div>}
        </div>
      </div>
    </div>
  );
}
