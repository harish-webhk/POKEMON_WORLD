import { CheckCircle2, Coins } from 'lucide-react';
import PokemonImage from '../PokemonImage.jsx';
import { formatCoins } from '../../utils/auctionConfig.js';

export default function PlayerTeamAuctionPanel({
  title = 'MY TEAM',
  trainerName = 'You',
  owned = [],
  requiredCount = 3,
  isMine = false,
}) {
  const count = owned.length;
  const remaining = Math.max(0, requiredCount - count);
  const isFull = count >= requiredCount;

  const slots = Array.from({ length: Math.max(1, requiredCount) }, (_, idx) => owned[idx] || null);

  return (
    <aside
      aria-label={title}
      className={`rounded-2xl bg-[#0d1422]/65 backdrop-blur-md border p-3.5 space-y-3 shadow-[0_8px_32px_rgba(0,0,0,0.45)] ${
        isFull
          ? 'border-emerald-400/65'
          : isMine
            ? 'border-amber-400/40'
            : 'border-slate-800'
      }`}
    >
      <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-800">
        <div className="min-w-0">
          <div
            className={`text-[10px] font-black uppercase tracking-widest ${
              isMine ? 'text-amber-300' : 'text-rose-300'
            }`}
          >
            {title}
          </div>
          <div className="text-xs font-bold text-slate-200 truncate">{trainerName}</div>
        </div>

        <div className="text-right shrink-0">
          <div className="font-mono-num text-xs font-black text-white">
            {count} / {requiredCount} <span className="text-[10px] text-slate-400 font-bold">POKÉMON</span>
          </div>
          {isFull ? (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-400/20 text-emerald-300 text-[9px] font-black uppercase tracking-wider">
              <CheckCircle2 className="w-2.5 h-2.5" />
              Team Full
            </span>
          ) : (
            <div className="text-[10px] font-mono-num text-slate-400">{remaining} left</div>
          )}
        </div>
      </div>

      <div className="space-y-2 max-h-[540px] overflow-y-auto pr-0.5">
        {slots.map((entry, idx) => {
          if (!entry) {
            return (
              <div
                key={`empty-${idx}`}
                className="rounded-xl bg-[#0B0F17]/60 border border-dashed border-slate-800 px-3 py-2.5 flex items-center justify-between text-[11px] text-slate-500"
              >
                <span className="font-mono-num font-semibold">Slot #{idx + 1}</span>
                <span>Open</span>
              </div>
            );
          }

          const poke = entry.pokemon || {};
          const showForm = poke.form_classification && poke.form_classification !== 'default';
          return (
            <div
              key={entry.id || `slot-${idx}`}
              className={`rounded-xl bg-[#0B0F17] border px-2.5 py-2 flex items-center gap-2.5 ${
                isMine ? 'border-amber-400/30' : 'border-slate-800'
              }`}
            >
              <PokemonImage
                officialArtworkUrl={poke.official_artwork_url}
                frontSpriteUrl={poke.front_default_sprite}
                alt={poke.display_name || 'Pokémon'}
                className="w-10 h-10 shrink-0"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-slate-100 truncate">
                    {poke.display_name || 'Pokémon'}
                  </span>
                  {showForm && (
                    <span className="px-1 py-0.5 rounded bg-slate-800 text-[8px] font-bold uppercase text-slate-300 shrink-0">
                      {poke.form_classification}
                    </span>
                  )}
                </div>
                <div className="flex items-center justify-between gap-2 text-[10px] font-mono-num mt-0.5">
                  <span className="inline-flex items-center gap-1 text-amber-300 font-bold">
                    <Coins className="w-2.5 h-2.5" />
                    {formatCoins(entry.purchase_price ?? 0)}
                  </span>
                  <span className="text-slate-500">
                    Round #{entry.lot_number ?? idx + 1}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
}
