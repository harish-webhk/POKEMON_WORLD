import { useEffect, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { formatDexNumber } from '../data/pokemonMeta.js';
import { searchPokemonQuick } from '../services/pokemonService.js';
import { isSupabaseConfigured } from '../services/supabaseClient.js';
import PokemonImage from './PokemonImage.jsx';
import PokemonTypes from './PokemonTypes.jsx';

export default function PokemonSearchPicker({
  onSelect,
  disabledIds = [],
  placeholder = 'Search Pokémon by name or #Dex to select...',
  actionLabel = 'Select',
  disabled = false,
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!open || !isSupabaseConfigured()) return;

    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const list = await searchPokemonQuick(query, 12);
        if (!cancelled) setResults(list);
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 200);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, open]);

  const disabledSet = new Set(disabledIds.map((id) => Number(id)));

  return (
    <div className="relative">
      <div className="relative">
        <Search className="w-4 h-4 text-[#20E6F0]/80 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={query}
          disabled={disabled}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          placeholder={placeholder}
          aria-label={placeholder}
          className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#070B13] border border-slate-700/80 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#20E6F0] focus:shadow-[0_0_16px_rgba(32,230,240,0.2)] transition-all disabled:opacity-50"
        />
      </div>

      {open && (
        <div className="mt-2 rounded-xl bg-[#111827] border border-slate-800 shadow-2xl overflow-hidden z-30">
          <div className="flex items-center justify-between px-3 py-2 border-b border-slate-800/80 text-[11px] text-slate-400">
            <span>
              {loading
                ? 'Searching Supabase...'
                : `${results.length} matching varieties`}
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-slate-400 hover:text-slate-200 cursor-pointer"
            >
              Close
            </button>
          </div>

          {error && (
            <div className="p-3 text-xs text-rose-300">{error}</div>
          )}

          {!loading && !error && results.length === 0 && (
            <div className="p-4 text-xs text-slate-400 text-center">
              {isSupabaseConfigured()
                ? 'No matching Pokémon found.'
                : 'Configure Supabase credentials in .env to search imported Pokémon.'}
            </div>
          )}

          <div className="max-h-72 overflow-y-auto divide-y divide-slate-800/60">
            {results.map((item) => {
              const alreadyAdded = disabledSet.has(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={alreadyAdded || disabled}
                  onClick={() => {
                    onSelect(item);
                    setQuery('');
                    setOpen(false);
                  }}
                  className="w-full px-3 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/45 transition-colors disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <PokemonImage
                      officialArtworkUrl={item.official_artwork_url}
                      frontSpriteUrl={item.front_default_sprite}
                      alt={item.display_name}
                      className="w-10 h-10 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num text-xs text-slate-400">
                          {formatDexNumber(item.species_id)}
                        </span>
                        <span className="text-sm font-semibold text-slate-100 truncate">
                          {item.display_name}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-2">
                        <PokemonTypes
                          primaryType={item.primary_type}
                          secondaryType={item.secondary_type}
                          size="sm"
                        />
                        <span className="font-mono-num text-[11px] text-amber-300">
                          BST {item.base_stat_total}
                        </span>
                      </div>
                    </div>
                  </div>

                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-amber-400/15 text-amber-300 border border-amber-400/30 shrink-0">
                    <Plus className="w-3.5 h-3.5" />
                    {alreadyAdded ? 'Added' : actionLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
