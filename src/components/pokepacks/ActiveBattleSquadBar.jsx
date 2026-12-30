import { Plus, X } from 'lucide-react';

export default function ActiveBattleSquadBar({ squad = [], onOpenPicker, onRemove }) {
  const slots = Array.from(
    { length: 6 },
    (_, index) =>
      squad.find((pokemon) => Number(pokemon.squad_slot) === index + 1) || squad[index] || null
  );

  return (
    <section className="rounded-2xl border border-white/15 bg-[#0d1422]/68 backdrop-blur-md p-3.5 shadow-[0_12px_36px_rgba(0,0,0,0.42)] ring-1 ring-inset ring-white/10">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-black uppercase tracking-wide text-cyan-100">
            Active Battle Squad <span className="font-mono-num text-cyan-300">{squad.length}/6</span>
          </h2>
          <p className="text-[10px] text-slate-300/85">
            Synced with Draft, Raid, Gauntlet, and 3D Arena.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenPicker}
          className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-cyan-400/60 bg-cyan-400/15 px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-cyan-100 hover:bg-cyan-400/25 transition-colors cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" /> Choose Any Pokémon
        </button>
      </div>

      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {slots.map((pokemon, index) => (
          <div
            key={pokemon?.id || `empty-${index}`}
            className={`relative min-h-[78px] rounded-xl border p-1.5 text-center transition-all ${
              pokemon
                ? 'border-cyan-400/35 bg-[#081224]/75 shadow-[0_8px_18px_rgba(0,0,0,0.38),inset_0_1px_0_rgba(255,255,255,0.12)]'
                : 'border-white/12 bg-[#070d1a]/55 hover:border-cyan-400/45'
            }`}
          >
            <span className="pointer-events-none absolute left-1.5 top-1 font-mono-num text-[8px] font-black text-slate-400/80">
              {index + 1}
            </span>
            {pokemon ? (
              <>
                <div className="relative mx-auto flex h-11 w-11 items-center justify-center">
                  <div
                    aria-hidden="true"
                    className="pl-soft-ao-floor absolute bottom-0 inset-x-1 h-2.5 rounded-[50%]"
                  />
                  <img
                    src={pokemon.artwork_url}
                    alt={pokemon.display_name || ''}
                    className="relative z-10 h-10 w-10 object-contain drop-shadow-[0_4px_8px_rgba(0,0,0,0.65)]"
                  />
                </div>
                <div className="truncate text-[10px] font-bold text-white">
                  {pokemon.display_name}
                </div>
                <button
                  type="button"
                  onClick={() => onRemove?.(pokemon.id)}
                  className="absolute right-1 top-1 z-20 rounded-full bg-rose-500/85 hover:bg-rose-500 p-0.5 text-white transition-colors cursor-pointer"
                  aria-label={`Remove slot ${index + 1}`}
                >
                  <X className="h-3 w-3" />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={onOpenPicker}
                className="flex h-full w-full flex-col items-center justify-center gap-1 text-slate-400 hover:text-cyan-200 transition-colors cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span className="text-[10px] font-bold">Slot {index + 1}</span>
              </button>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
