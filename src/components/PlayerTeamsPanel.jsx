import { Bot, Crown, Users } from 'lucide-react';
import { getAvatarUrl } from '../data/avatars.js';
import PokemonImage from './PokemonImage.jsx';
import PokemonTypes from './PokemonTypes.jsx';

export default function PlayerTeamsPanel({
  wallets = [],
  ownershipsByOwner = new Map(),
  hostId,
  currentUserId,
  highestBidderId,
  highestBidderIsCpu = false,
  onInspectPokemon,
}) {
  return (
    <div className="rounded-2xl bg-[#111827] border border-slate-800 p-5 space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-sm font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
          <Users className="w-4 h-4 text-amber-300" />
          Players & Drafted Teams ({wallets.length})
        </h2>
      </div>

      <div className="space-y-3">
        {wallets.map((w) => {
          const isCpu = Boolean(w.is_cpu);
          const profile = isCpu
            ? { display_name: w.cpu_label || 'PokéBot', username: 'cpu-bot' }
            : w.player_profiles || {};
          const team = ownershipsByOwner.get(isCpu ? 'cpu' : w.player_id) || [];
          const isHost = !isCpu && w.player_id === hostId;
          const isSelf = !isCpu && w.player_id === currentUserId;
          const isLeading =
            (isCpu && highestBidderIsCpu) ||
            (!isCpu && highestBidderId && w.player_id === highestBidderId);
          const remainingSlots = Math.max(0, 6 - (w.pokemon_count || 0));

          return (
            <div
              key={w.id}
              className={`rounded-xl bg-[#0B0F17] border p-3.5 space-y-3 ${
                isLeading
                  ? 'border-amber-400/60'
                  : 'border-slate-800'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src={getAvatarUrl(profile.avatar_key, profile.avatar_url)}
                    alt={profile.display_name || 'Player'}
                    className="w-9 h-9 rounded-lg bg-slate-900 border border-slate-800 p-0.5 object-contain shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-bold text-slate-100 truncate">
                        {profile.display_name || 'Trainer'}
                      </span>
                      {isCpu ? (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/35">
                          <Bot className="w-2.5 h-2.5" />
                          CPU Bot
                        </span>
                      ) : (
                        profile.username && (
                          <span className="font-mono-num text-[11px] text-slate-400">
                            @{profile.username}
                          </span>
                        )
                      )}
                      {isSelf && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] bg-slate-800 text-slate-300">
                          You
                        </span>
                      )}
                      {isHost && (
                        <Crown className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                      )}
                      {isLeading && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-400/20 text-amber-300">
                          Leading Bid
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono-num">
                      Roster: {w.pokemon_count}/6 ({remainingSlots} open)
                    </div>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <div className="font-mono-num text-base font-bold text-emerald-300">
                    {w.available_balance}
                  </div>
                  <div className="text-[10px] text-slate-500 uppercase">pts left</div>
                </div>
              </div>

              {team.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-slate-800/80">
                  {team.map((own) => {
                    const p = own.pokemon || {};
                    const st = p.pokemon_stats || {};
                    return (
                      <button
                        key={own.id}
                        type="button"
                        onClick={() => onInspectPokemon?.(p.id)}
                        className="rounded-lg bg-slate-900/75 border border-slate-800 hover:border-amber-400/40 p-2 flex items-center gap-2 text-left cursor-pointer"
                      >
                        <PokemonImage
                          officialArtworkUrl={p.official_artwork_url}
                          frontSpriteUrl={p.front_default_sprite}
                          alt={p.display_name}
                          className="w-10 h-10 shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-semibold text-slate-100 truncate">
                              {p.display_name}
                            </span>
                            <span className="font-mono-num text-[11px] font-bold text-amber-300 shrink-0">
                              {own.purchase_price}p
                            </span>
                          </div>
                          <div className="mt-0.5 flex items-center justify-between gap-1">
                            <PokemonTypes
                              primaryType={p.primary_type}
                              secondaryType={p.secondary_type}
                              size="sm"
                            />
                            <span className="font-mono-num text-[10px] text-slate-400">
                              BST {p.base_stat_total ?? st.base_stat_total ?? '—'}
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
