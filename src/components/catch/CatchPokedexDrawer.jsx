import { useMemo, useState } from 'react';
import { BookOpen, CheckCircle2, Eye, Lock, Search } from 'lucide-react';
import {
  DESTINATIONS,
  DESTINATION_MAP,
  RARITY_META,
  SEASON_META,
  TIME_META,
  WEATHER_META,
} from '../../catch/world/worldConfig.js';
import { artworkFor, habitatAffinity, isAlternateForm } from '../../catch/world/habitatEngine.js';
import { TYPE_STYLES } from '../../data/pokemonMeta.js';

export default function CatchPokedexDrawer({
  catalog = [],
  discoveries = {},
  pokedexStats,
  habitatCompletion = {},
  onOpenPokemonDetail,
}) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // all | caught | seen | unseen | forms
  const [destFilter, setDestFilter] = useState('all');
  const [pageLimit, setPageLimit] = useState(60);
  const [selectedEntry, setSelectedEntry] = useState(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const dest = destFilter !== 'all' ? DESTINATION_MAP.get(destFilter) : null;
    return (catalog || []).filter((p) => {
      if (!p || !p.primary_type) return false;
      const rec = discoveries[p.id];
      if (statusFilter === 'caught' && !rec?.caught) return false;
      if (statusFilter === 'seen' && (!rec || rec.caught)) return false;
      if (statusFilter === 'unseen' && rec) return false;
      if (statusFilter === 'forms' && !isAlternateForm(p)) return false;
      if (dest && habitatAffinity(dest, p) < 2) return false;
      if (q) {
        const hay = `${p.display_name || ''} ${p.name || ''} ${p.id} ${p.primary_type} ${p.secondary_type || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [catalog, discoveries, query, statusFilter, destFilter]);

  const visible = filtered.slice(0, pageLimit);

  return (
    <div className="space-y-4" data-testid="catch-pokedex-panel">
      {/* Real Dataset Collection Progress Header */}
      <div className="rounded-2xl bg-[#0d1422]/55 backdrop-blur-md border border-white/15 p-4 space-y-3 shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-5 h-5 text-cyan-300" />
            <div>
              <h3 className="font-display text-base font-black uppercase tracking-wider text-white">
                Pokédex Collection Journey
              </h3>
              <p className="text-xs text-slate-300">
                <strong className="text-cyan-300 font-mono-num">
                  {pokedexStats?.discovered || 0} / {(pokedexStats?.totalSupported || catalog.length).toLocaleString()}
                </strong>{' '}
                discovered ·{' '}
                <strong className="text-emerald-300 font-mono-num">{pokedexStats?.caught || 0}</strong> caught ·{' '}
                <strong className="text-amber-300 font-mono-num">{pokedexStats?.seenNotCaught || 0}</strong> seen not caught
              </p>
            </div>
          </div>
          <span className="px-3 py-1 rounded-full bg-cyan-500/15 border border-cyan-400/50 text-xs font-mono-num font-black text-cyan-200">
            {pokedexStats?.completionPct || 0}% Complete
          </span>
        </div>

        {/* Progress Bar */}
        <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-emerald-400 to-amber-300 transition-all duration-500"
            style={{ width: `${Math.min(100, pokedexStats?.completionPct || 0)}%` }}
          />
        </div>

        {/* Habitat Completion Chips */}
        <div className="flex flex-wrap gap-1.5 pt-1">
          {DESTINATIONS.map((d) => {
            const hc = habitatCompletion[d.id] || { seen: 0, total: 0, pct: 0 };
            const active = destFilter === d.id;
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => setDestFilter(active ? 'all' : d.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-cyan-500/25 border-cyan-400 text-white'
                    : 'bg-slate-950/65 border-slate-800 text-slate-300 hover:border-slate-600'
                }`}
              >
                {d.emoji} {d.name} <span className="font-mono-num text-cyan-300">{hc.pct}%</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPageLimit(60);
            }}
            placeholder="Search by Pokémon name, #ID, or type..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950/85 border border-slate-700/80 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'all', label: 'All' },
            { id: 'caught', label: 'Caught' },
            { id: 'seen', label: 'Seen Only' },
            { id: 'unseen', label: 'Undiscovered' },
            { id: 'forms', label: 'Forms' },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                setStatusFilter(f.id);
                setPageLimit(60);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer border ${
                statusFilter === f.id
                  ? 'bg-cyan-500/25 border-cyan-400/70 text-cyan-100'
                  : 'bg-slate-900/80 border-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Selected Species Discovery Detail Card */}
      {selectedEntry && (
        <div className="rounded-2xl bg-[#0D1A30] border border-cyan-400/55 p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <img
              src={artworkFor(selectedEntry.p, false)}
              alt={selectedEntry.p.display_name}
              className={`w-16 h-16 object-contain ${!selectedEntry.rec ? 'brightness-0 invert opacity-30' : ''}`}
            />
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="font-display text-base font-black text-white">
                  {selectedEntry.rec ? selectedEntry.p.display_name : '???'}
                </span>
                <span className="font-mono-num text-xs text-cyan-300">
                  #{String(selectedEntry.p.species_id || selectedEntry.p.id).padStart(3, '0')}
                </span>
                {selectedEntry.rec?.caught ? (
                  <span className="px-2 py-0.5 rounded text-[10px] font-black bg-emerald-500/20 border border-emerald-400/60 text-emerald-200">
                    CAUGHT ({selectedEntry.rec.times_caught}x)
                  </span>
                ) : selectedEntry.rec ? (
                  <span className="px-2 py-0.5 rounded text-[10px] font-black bg-amber-500/20 border border-amber-400/60 text-amber-200">
                    SEEN ({selectedEntry.rec.times_seen}x)
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded text-[10px] font-black bg-slate-800 border border-slate-700 text-slate-400">
                    UNDISCOVERED
                  </span>
                )}
              </div>
              {selectedEntry.rec ? (
                <div className="text-xs text-slate-300 space-y-0.5">
                  <div>
                    First Seen:{' '}
                    <strong className="text-white">
                      {selectedEntry.rec.first_seen_at
                        ? new Date(selectedEntry.rec.first_seen_at).toLocaleDateString()
                        : 'Recorded'}
                    </strong>
                    {selectedEntry.rec.first_seen_destination && (
                      <>
                        {' '}
                        in{' '}
                        <strong className="text-cyan-200">
                          {DESTINATION_MAP.get(selectedEntry.rec.first_seen_destination)?.name ||
                            selectedEntry.rec.first_seen_destination}
                        </strong>
                      </>
                    )}
                  </div>
                  {selectedEntry.rec.first_caught_at && (
                    <div>
                      First Caught:{' '}
                      <strong className="text-emerald-300">
                        {new Date(selectedEntry.rec.first_caught_at).toLocaleDateString()}
                      </strong>
                    </div>
                  )}
                  {selectedEntry.rec.first_seen_conditions && (
                    <div className="text-[11px] text-slate-400">
                      Conditions:{' '}
                      {SEASON_META[selectedEntry.rec.first_seen_conditions.season]?.icon}{' '}
                      {SEASON_META[selectedEntry.rec.first_seen_conditions.season]?.label} ·{' '}
                      {WEATHER_META[selectedEntry.rec.first_seen_conditions.weather]?.icon}{' '}
                      {WEATHER_META[selectedEntry.rec.first_seen_conditions.weather]?.label} ·{' '}
                      {TIME_META[selectedEntry.rec.first_seen_conditions.timeSlot]?.icon}{' '}
                      {TIME_META[selectedEntry.rec.first_seen_conditions.timeSlot]?.label}
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-xs text-slate-400">
                  Explore habitats matching {selectedEntry.p.primary_type}
                  {selectedEntry.p.secondary_type ? ` / ${selectedEntry.p.secondary_type}` : ''} types to discover this Pokémon.
                </div>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {selectedEntry.rec && onOpenPokemonDetail && (
              <button
                type="button"
                onClick={() => onOpenPokemonDetail(selectedEntry.p.id)}
                className="px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/60 text-xs font-black text-cyan-100 cursor-pointer"
              >
                Full Pokédex Page
              </button>
            )}
            <button
              type="button"
              onClick={() => setSelectedEntry(null)}
              className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-bold text-slate-300 cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* Species Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
        {visible.map((p) => {
          const rec = discoveries[p.id];
          const isCaught = Boolean(rec?.caught);
          const isSeen = Boolean(rec);
          const t1 = TYPE_STYLES[p.primary_type] || TYPE_STYLES.normal;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => setSelectedEntry({ p, rec })}
              className={`group rounded-xl border p-2.5 text-left transition-all cursor-pointer ${
                isCaught
                  ? 'bg-[#0C192E]/90 border-emerald-500/45 hover:border-emerald-400'
                  : isSeen
                    ? 'bg-[#0B1426]/90 border-amber-400/45 hover:border-amber-300'
                    : 'bg-slate-950/70 border-slate-800/80 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between text-[10px] font-mono-num mb-1">
                <span className="text-slate-400">#{String(p.species_id || p.id).padStart(3, '0')}</span>
                {isCaught ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                ) : isSeen ? (
                  <Eye className="w-3.5 h-3.5 text-amber-300" />
                ) : (
                  <Lock className="w-3 h-3 text-slate-600" />
                )}
              </div>
              <div className="h-16 flex items-center justify-center">
                <img
                  src={artworkFor(p, false)}
                  alt={isSeen ? p.display_name : 'Undiscovered Pokémon'}
                  loading="lazy"
                  className={`w-14 h-14 object-contain transition-transform group-hover:scale-110 ${
                    isSeen ? '' : 'brightness-0 invert opacity-20'
                  }`}
                />
              </div>
              <div className="mt-1 text-xs font-black text-white truncate">
                {isSeen ? p.display_name : '???'}
              </div>
              <div className="flex items-center justify-between gap-1 mt-0.5">
                <span
                  className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase border ${t1.bg} ${t1.text} ${t1.border}`}
                >
                  {t1.label}
                </span>
                {rec?.best_rarity && RARITY_META[rec.best_rarity]?.isRare && (
                  <span
                    className="text-[9px] font-black uppercase"
                    style={{ color: RARITY_META[rec.best_rarity].color }}
                  >
                    ★
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {filtered.length > pageLimit && (
        <div className="text-center pt-1">
          <button
            type="button"
            onClick={() => setPageLimit((n) => n + 60)}
            className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-black text-cyan-200 cursor-pointer"
          >
            Load More ({filtered.length - pageLimit} remaining)
          </button>
        </div>
      )}
    </div>
  );
}
