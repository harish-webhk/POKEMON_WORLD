import { useEffect, useMemo, useState } from 'react';
import { BookOpen, CheckCircle2, Lock, Search, Sparkles } from 'lucide-react';
import { EXPEDITION_BIOMES } from '../../catch/catchEngine.js';
import { TRADE_EVOLUTION_MAP } from '../../exchange/pokeexchangeEngine.js';
import { FALLBACK_GRID_POKEMON } from '../../pokegrid/pokegridEngine.js';
import { fetchPokeGridCatalog } from '../../services/pokegridService.js';

const WILD_AR_CORE_SPECIES = [
  { id: 1, name: 'Bulbasaur', gen: 1 },
  { id: 4, name: 'Charmander', gen: 1 },
  { id: 6, name: 'Charizard', gen: 1 },
  { id: 7, name: 'Squirtle', gen: 1 },
  { id: 9, name: 'Blastoise', gen: 1 },
  { id: 25, name: 'Pikachu', gen: 1 },
  { id: 37, name: 'Vulpix', gen: 1 },
  { id: 59, name: 'Arcanine', gen: 1 },
  { id: 63, name: 'Abra', gen: 1 },
  { id: 64, name: 'Kadabra', gen: 1 },
  { id: 65, name: 'Alakazam', gen: 1 },
  { id: 66, name: 'Machop', gen: 1 },
  { id: 67, name: 'Machoke', gen: 1 },
  { id: 68, name: 'Machamp', gen: 1 },
  { id: 92, name: 'Gastly', gen: 1 },
  { id: 93, name: 'Haunter', gen: 1 },
  { id: 94, name: 'Gengar', gen: 1 },
  { id: 95, name: 'Onix', gen: 1 },
  { id: 123, name: 'Scyther', gen: 1 },
  { id: 130, name: 'Gyarados', gen: 1 },
  { id: 131, name: 'Lapras', gen: 1 },
  { id: 133, name: 'Eevee', gen: 1 },
  { id: 144, name: 'Articuno', gen: 1 },
  { id: 145, name: 'Zapdos', gen: 1 },
  { id: 147, name: 'Dratini', gen: 1 },
  { id: 149, name: 'Dragonite', gen: 1 },
  { id: 150, name: 'Mewtwo', gen: 1 },
  { id: 197, name: 'Umbreon', gen: 2 },
  { id: 208, name: 'Steelix', gen: 2 },
  { id: 212, name: 'Scizor', gen: 2 },
  { id: 245, name: 'Suicune', gen: 2 },
  { id: 248, name: 'Tyranitar', gen: 2 },
  { id: 249, name: 'Lugia', gen: 2 },
  { id: 282, name: 'Gardevoir', gen: 3 },
  { id: 350, name: 'Milotic', gen: 3 },
  { id: 376, name: 'Metagross', gen: 3 },
  { id: 384, name: 'Rayquaza', gen: 3 },
  { id: 445, name: 'Garchomp', gen: 4 },
  { id: 447, name: 'Riolu', gen: 4 },
  { id: 448, name: 'Lucario', gen: 4 },
  { id: 571, name: 'Zoroark', gen: 5 },
  { id: 635, name: 'Hydreigon', gen: 5 },
  { id: 656, name: 'Froakie', gen: 6 },
  { id: 658, name: 'Greninja', gen: 6 },
  { id: 778, name: 'Mimikyu', gen: 7 },
  { id: 887, name: 'Dragapult', gen: 8 },
  { id: 937, name: 'Ceruledge', gen: 9 },
];

function artworkForSpecies(id) {
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png`;
}

function buildCoreCatchablePool(caughtDexRegistry) {
  const byId = new Map();

  for (const s of WILD_AR_CORE_SPECIES) {
    byId.set(s.id, { species_id: s.id, display_name: s.name, generation_id: s.gen });
  }

  for (const biome of EXPEDITION_BIOMES || []) {
    for (const enc of biome.spawns || []) {
      const sid = Number(enc.species_id || enc.id);
      if (sid > 0 && !byId.has(sid)) {
        byId.set(sid, {
          species_id: sid,
          display_name: enc.display_name || enc.name || `#${sid}`,
          generation_id: 1,
        });
      }
    }
  }

  Object.values(TRADE_EVOLUTION_MAP || {}).forEach((evo) => {
    if (evo.toId > 0 && !byId.has(evo.toId)) {
      byId.set(evo.toId, {
        species_id: evo.toId,
        display_name: evo.toDisplayName,
        generation_id: 1,
      });
    }
  });

  // Always include every species the user has EVER caught (even if caught via other modes!)
  Object.values(caughtDexRegistry || {}).forEach((rec) => {
    const sid = Number(rec?.species_id || 0);
    if (sid > 0 && !byId.has(sid)) {
      byId.set(sid, {
        species_id: sid,
        display_name: rec.display_name || `#${sid}`,
        generation_id: 1,
      });
    }
  });

  return Array.from(byId.values()).sort((a, b) => a.species_id - b.species_id);
}

export default function CatchMiniPokedex({
  caughtDexRegistry = {},
  isSpeciesCaught,
  getSpeciesBoxCount,
  onSelectSpecies,
}) {
  const [scope, setScope] = useState('catchable'); // 'catchable' | 'national'
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'caught' | 'uncaught'
  const [search, setSearch] = useState('');
  const [nationalCatalog, setNationalCatalog] = useState([]);
  const [loadingNational, setLoadingNational] = useState(false);

  useEffect(() => {
    if (scope !== 'national' || nationalCatalog.length > 0) return undefined;
    let cancelled = false;
    setLoadingNational(true);
    fetchPokeGridCatalog()
      .then((res) => {
        if (cancelled) return;
        const source = res?.items?.length ? res.items : FALLBACK_GRID_POKEMON;
        const bySpecies = new Map();
        for (const p of source) {
          const sid = Number(p.species_id || p.id || 0);
          if (sid > 0 && sid <= 1025 && !bySpecies.has(sid)) {
            bySpecies.set(sid, {
              species_id: sid,
              display_name: p.display_name || p.name || `#${sid}`,
              generation_id: Number(p.generation_id || 1),
            });
          }
        }
        setNationalCatalog(
          Array.from(bySpecies.values()).sort((a, b) => a.species_id - b.species_id)
        );
      })
      .finally(() => {
        if (!cancelled) setLoadingNational(false);
      });
    return () => {
      cancelled = true;
    };
  }, [scope, nationalCatalog.length]);

  const corePool = useMemo(
    () => buildCoreCatchablePool(caughtDexRegistry),
    [caughtDexRegistry]
  );

  const activePool = scope === 'national' && nationalCatalog.length > 0 ? nationalCatalog : corePool;

  const caughtInActivePool = useMemo(
    () => activePool.filter((s) => isSpeciesCaught?.(s.species_id)).length,
    [activePool, isSpeciesCaught]
  );

  const completionPct =
    activePool.length > 0
      ? Math.min(100, Math.round((caughtInActivePool / activePool.length) * 100))
      : 0;

  const filteredSpecies = useMemo(() => {
    const q = search.trim().toLowerCase();
    const cleanNum = q.replace(/^#/, '');

    return activePool.filter((s) => {
      const caught = Boolean(isSpeciesCaught?.(s.species_id));
      if (statusFilter === 'caught' && !caught) return false;
      if (statusFilter === 'uncaught' && caught) return false;

      if (q) {
        const idStr = String(s.species_id);
        const padded = idStr.padStart(3, '0');
        // Never leak uncaught Pokémon names through search!
        if (caught) {
          return (
            String(s.display_name || '').toLowerCase().includes(q) ||
            idStr === cleanNum ||
            padded.includes(cleanNum)
          );
        }
        return idStr === cleanNum || padded.includes(cleanNum);
      }
      return true;
    });
  }, [activePool, isSpeciesCaught, statusFilter, search]);

  const visibleSpecies = filteredSpecies.slice(0, 120);

  return (
    <section
      aria-label="Mini Catch Pokédex"
      data-testid="catch-mini-pokedex"
      className="w-full rounded-2xl border border-white/15 bg-[#0d1422]/55 backdrop-blur-md p-4 sm:p-5 space-y-3.5 shadow-[0_8px_32px_rgba(0,0,0,0.4)]"
    >
      {/* Header Row + Progress Count */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <BookOpen className="w-4 h-4 text-cyan-300 shrink-0" />
          <h2 className="font-display text-sm sm:text-base font-black uppercase tracking-[0.14em] text-white">
            Catch Pokédex Tracker
          </h2>
          <span className="font-mono-num text-xs font-bold text-slate-300">
            ({caughtInActivePool} / {activePool.length} Caught •{' '}
            <strong className="text-cyan-300">{completionPct}%</strong>)
          </span>
        </div>

        {/* Scope, Status & Search Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-0.5 rounded-lg bg-[#070D19] border border-slate-800">
            {[
              { id: 'catchable', label: `Catch Pool (${corePool.length})` },
              { id: 'national', label: 'Full Pokédex' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setScope(tab.id)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-extrabold transition-colors cursor-pointer ${
                  scope === tab.id
                    ? 'bg-cyan-500/20 border border-cyan-400/60 text-cyan-100'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center gap-1">
            {[
              { id: 'all', label: 'All' },
              { id: 'caught', label: `Caught (${caughtInActivePool})` },
              { id: 'uncaught', label: `Uncaught (${Math.max(0, activePool.length - caughtInActivePool)})` },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`px-2.5 py-1 rounded-lg border text-[10px] font-black uppercase cursor-pointer ${
                  statusFilter === f.id
                    ? 'bg-emerald-500/20 border-emerald-400/65 text-emerald-200'
                    : 'bg-[#070D19] border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="relative min-w-[165px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search caught or #Dex..."
              className="w-full pl-8 pr-2.5 py-1 rounded-lg bg-[#070D19] border border-slate-700/90 text-xs text-white placeholder-slate-500 outline-none focus:border-cyan-400"
            />
          </div>

          <span className="hidden sm:inline-block font-mono-num text-xs font-black text-slate-400 ml-1">
            {caughtInActivePool} / {activePool.length}
          </span>
        </div>
      </div>

      {/* Full-Width Glowing Cyan Completion Bar */}
      <div className="h-2.5 rounded-full bg-[#070D19] border border-slate-800/95 overflow-hidden">
        <div
          className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-sky-400 to-emerald-400 transition-all duration-500 shadow-[0_0_18px_rgba(34,211,238,0.65)]"
          style={{ width: `${Math.max(completionPct, caughtInActivePool > 0 ? 3 : 0)}%` }}
        />
      </div>

      {/* Mini Pokédex Grid */}
      {loadingNational ? (
        <div className="py-8 text-center text-xs text-slate-400">
          Loading National Pokédex entries...
        </div>
      ) : visibleSpecies.length === 0 ? (
        <div className="py-8 text-center text-xs text-slate-400">
          No Pokédex entries match your filter.
        </div>
      ) : (
        <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-8 lg:grid-cols-10 xl:grid-cols-12 gap-2.5 max-h-[380px] overflow-y-auto pr-1">
          {visibleSpecies.map((species) => {
            const caught = Boolean(isSpeciesCaught?.(species.species_id));
            const boxCount = Number(getSpeciesBoxCount?.(species.species_id) || 0);
            const dexEntry = caughtDexRegistry?.[species.species_id] || null;
            const dexLabel = `#${String(species.species_id).padStart(3, '0')}`;

            if (caught) {
              return (
                <button
                  key={species.species_id}
                  type="button"
                  data-dex-species={species.species_id}
                  data-dex-caught="true"
                  onClick={() => onSelectSpecies?.(species.species_id)}
                  className="group rounded-xl border border-emerald-400/45 bg-gradient-to-b from-emerald-950/35 via-[#0E182B] to-[#0A1120] hover:border-cyan-300 p-2 flex flex-col items-center text-center gap-1 transition-all cursor-pointer"
                >
                  <div className="w-full flex items-center justify-between text-[9px] font-mono-num">
                    <span className="text-slate-400">{dexLabel}</span>
                    <span className="inline-flex items-center gap-0.5 text-emerald-300 font-black">
                      <CheckCircle2 className="w-2.5 h-2.5" />
                      {dexEntry?.caught_shiny && <Sparkles className="w-2.5 h-2.5 text-amber-300" />}
                    </span>
                  </div>

                  <img
                    src={artworkForSpecies(species.species_id)}
                    alt={species.display_name}
                    loading="lazy"
                    className="w-12 h-12 object-contain drop-shadow-[0_4px_10px_rgba(34,211,238,0.28)] group-hover:scale-110 transition-transform"
                  />

                  <div className="w-full truncate font-display text-[10px] font-extrabold text-white">
                    {species.display_name}
                  </div>

                  <span
                    className={`px-1.5 py-0.5 rounded text-[8px] font-black uppercase ${
                      boxCount > 0
                        ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
                        : 'bg-cyan-500/15 text-cyan-200 border border-cyan-400/40'
                    }`}
                  >
                    {boxCount > 0 ? `In Box ×${boxCount}` : 'Caught ✓'}
                  </span>
                </button>
              );
            }

            // UNCAUGHT: Strict dark silhouette with lock icon & #ID!
            return (
              <div
                key={species.species_id}
                data-dex-species={species.species_id}
                data-dex-caught="false"
                title={`Uncaught Pokémon (${dexLabel}) — Catch in Pokémon Catch to register!`}
                className="rounded-xl border border-slate-800/90 bg-[#080E1B]/95 p-2 flex flex-col items-center text-center gap-1 opacity-85"
              >
                <div className="w-full flex items-center justify-between text-[9px] font-mono-num">
                  <span className="text-slate-500">{dexLabel}</span>
                  <Lock className="w-2.5 h-2.5 text-slate-600" />
                </div>

                <div className="relative w-12 h-12 flex items-center justify-center">
                  <img
                    src={artworkForSpecies(species.species_id)}
                    alt={`Uncaught Pokémon ${dexLabel} silhouette`}
                    loading="lazy"
                    draggable={false}
                    className="w-12 h-12 object-contain brightness-0 contrast-200 opacity-30 select-none pointer-events-none"
                  />
                  <Lock className="w-3.5 h-3.5 text-slate-500/80 absolute" />
                </div>

                <div className="w-full truncate font-mono-num text-[10px] font-bold text-slate-500">
                  ???
                </div>

                <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-[8px] font-bold uppercase text-slate-500">
                  {dexLabel}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {filteredSpecies.length > visibleSpecies.length && (
        <div className="text-center text-[11px] text-slate-400">
          Showing first {visibleSpecies.length} of {filteredSpecies.length} species — use search to jump to any #Dex number.
        </div>
      )}
    </section>
  );
}
