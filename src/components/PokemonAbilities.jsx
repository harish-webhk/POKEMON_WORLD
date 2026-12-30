import { Info, Sparkles } from 'lucide-react';

export default function PokemonAbilities({ abilities = [] }) {
  if (!abilities || abilities.length === 0) {
    return (
      <p className="text-sm text-slate-500">No ability records available.</p>
    );
  }

  const sorted = abilities.slice().sort((a, b) => (a.slot || 0) - (b.slot || 0));

  return (
    <div className="space-y-2.5">
      {sorted.map((entry) => {
        const ability = entry.abilities || entry;
        const description =
          ability.short_effect ||
          ability.effect_short ||
          ability.flavor_text ||
          ability.effect;
        const slotLabel = entry.is_hidden
          ? 'Hidden Ability'
          : `Standard · Slot ${entry.slot || 1}`;

        return (
          <div
            key={`${entry.slot}-${ability.id || ability.name || ability.display_name}`}
            className={`rounded-xl border p-3.5 transition-colors ${
              entry.is_hidden
                ? 'bg-gradient-to-r from-indigo-950/50 via-[#0C1322] to-[#0A101B] border-indigo-400/35'
                : 'bg-[#080E1A]/90 border-slate-800/90'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-sm text-slate-100">
                  {ability.display_name || ability.name}
                </span>
                {entry.is_hidden ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-indigo-500/20 text-indigo-200 border border-indigo-400/40">
                    <Sparkles className="w-3 h-3 text-amber-300" />
                    Hidden Ability
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-slate-800/90 text-slate-300 border border-slate-700/70">
                    {slotLabel}
                  </span>
                )}
              </div>

              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-900 border border-slate-700/80 text-[10px] font-bold text-slate-400">
                <Info className="w-2.5 h-2.5 text-[#20E6F0]" />
                {ability.generation_id ? `Gen ${ability.generation_id}` : 'Ability'}
              </span>
            </div>
            {description && (
              <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                {description}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}
