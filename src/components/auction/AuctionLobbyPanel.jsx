import { useMemo, useState } from 'react';
import { Check, Copy, Filter, Loader2, Play, Radio, Users } from 'lucide-react';
import BackButton from '../BackButton.jsx';
import PokemonPoolFilterModal from '../PokemonPoolFilterModal.jsx';
import AuctionSettingsControls from './AuctionSettingsControls.jsx';
import { getAvatarUrl } from '../../data/avatars.js';
import { AUCTION_POOL_PRESETS, validateAuctionSettings } from '../../utils/auctionConfig.js';
import { resolveMemberDisplayName } from '../../utils/matchConfig.js';

export default function AuctionLobbyPanel({
  auction,
  currentUserId,
  onNavigate,
  eligibleCount = null,
}) {
  const { room, matchConfig, members, actionLoading, error, realtimeStatus } = auction;
  const isHost = Boolean(room && currentUserId && room.host_id === currentUserId);
  const [copied, setCopied] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);

  const settings = useMemo(
    () => ({
      bid_duration_seconds: matchConfig?.bid_duration_seconds ?? 20,
      battle_first_to: matchConfig?.battle_first_to ?? matchConfig?.battle_rounds ?? 3,
      hidden_stat_mode: Boolean(matchConfig?.hidden_stat_mode),
      rebid_ties: Boolean(matchConfig?.rebid_ties),
      coin_rewards: Boolean(matchConfig?.coin_rewards),
      starting_budget: matchConfig?.starting_budget ?? 5000,
      team_size: matchConfig?.team_size ?? 3,
      auction_count: matchConfig?.auction_count ?? 10,
      filter_categories: matchConfig?.filter_categories || ['all'],
      filter_types: matchConfig?.filter_types || [],
      type_match_mode: matchConfig?.type_match_mode || 'any',
      filter_generations: matchConfig?.filter_generations || [],
      power_min_bst: matchConfig?.power_min_bst ?? null,
    }),
    [matchConfig]
  );

  const poolLabel = useMemo(() => {
    const cats = settings.filter_categories || ['all'];
    const preset = AUCTION_POOL_PRESETS.find((p) => p.key === cats[0]);
    if (preset && (!settings.filter_types?.length && !settings.filter_generations?.length)) {
      return preset.label;
    }
    return cats.includes('all') ? 'Custom Pool' : cats.join(', ');
  }, [settings]);

  const validation = useMemo(
    () => validateAuctionSettings(settings, eligibleCount),
    [settings, eligibleCount]
  );

  const hostMember = members.find((m) => m.player_id === room?.host_id) || members[0] || null;
  const guestMember = members.find((m) => m.player_id !== room?.host_id) || null;
  const canStart = isHost && (room?.is_cpu_match || Boolean(guestMember)) && validation.valid;

  const handleCopyCode = () => {
    if (!room?.invite_code) return;
    navigator.clipboard?.writeText(room.invite_code).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="min-h-[calc(100dvh-4.25rem)] bg-[#0A0E17] py-6 px-4 flex flex-col items-center justify-center">
      <div className="w-full max-w-xl rounded-2xl bg-[#111827] border border-slate-800/90 p-6 sm:p-7 space-y-5 shadow-2xl">
        {/* Top Row: Lobby Mode + Realtime Pill */}
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2 text-xs font-black uppercase tracking-widest text-amber-300">
            <Users className="w-4 h-4" />
            {room?.is_cpu_match ? 'CPU Match Lobby' : 'Multiplayer Auction Lobby'}
          </div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300">
            <Radio className="w-3 h-3" />
            {realtimeStatus === 'SUBSCRIBED' ? 'Synced Live' : 'Polling'}
          </span>
        </div>

        {/* Invite Code Banner */}
        {!room?.is_cpu_match && (
          <div className="rounded-xl bg-[#0B0F17] border border-amber-400/35 p-4 text-center space-y-1.5">
            <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
              Room Code
            </div>
            <div className="flex items-center justify-center gap-2.5">
              <span className="font-mono-num text-2xl sm:text-3xl font-black tracking-[0.22em] text-amber-300">
                {room?.invite_code || '------'}
              </span>
              <button
                type="button"
                onClick={handleCopyCode}
                aria-label="Copy room code"
                className="p-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 hover:border-amber-400/60 cursor-pointer"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-300" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>
            <p className="text-[11px] text-slate-400">
              Share this code with a friend to join
            </p>
          </div>
        )}

        {/* Filter / Exclude Pokémon Button */}
        <div className="flex justify-center">
          <button
            type="button"
            disabled={!isHost || actionLoading}
            onClick={() => setFilterOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0B0F17] border border-slate-800 text-xs font-semibold text-slate-200 hover:border-amber-400/50 disabled:opacity-55 cursor-pointer"
          >
            <Filter className="w-3.5 h-3.5 text-amber-300" />
            Pool Filters · {poolLabel}
          </button>
        </div>

        {/* Live Synced Configuration */}
        <AuctionSettingsControls
          settings={settings}
          onChange={(patch) => isHost && auction.updateLobbyConfig(patch)}
          poolLabel={poolLabel}
          readOnly={!isHost || actionLoading}
          validationErrors={validation.errors}
        />

        {error && (
          <div
            role="alert"
            className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-3.5 py-2.5 text-xs text-rose-200 text-center"
          >
            {error}
          </div>
        )}

        {/* Trainer Cards: P1 Host vs P2 Guest / Waiting */}
        <div className="grid grid-cols-2 gap-3">
          {[
            { label: 'P1', member: hostMember, badge: 'Host' },
            {
              label: 'P2',
              member: room?.is_cpu_match
                ? {
                    player_profiles: {
                      display_name: room.cpu_trainer_name || 'PokéBot',
                    },
                    is_cpu: true,
                  }
                : guestMember,
              badge: room?.is_cpu_match ? 'CPU' : 'Guest',
            },
          ].map((slot) => {
            const prof = slot.member?.player_profiles || {};
            const name = slot.member
              ? resolveMemberDisplayName(slot.member, prof.display_name || slot.label)
              : 'Waiting...';
            return (
              <div
                key={slot.label}
                className={`rounded-xl bg-[#0B0F17] border p-3 flex items-center gap-2.5 ${
                  slot.member ? 'border-emerald-500/35' : 'border-slate-800 border-dashed'
                }`}
              >
                <span className="w-7 h-7 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center text-[10px] font-black text-amber-300 shrink-0">
                  {slot.label}
                </span>
                {slot.member && (
                  <img
                    src={getAvatarUrl(prof.avatar_key, prof.avatar_url)}
                    alt={name}
                    className="w-8 h-8 rounded-lg bg-slate-900 object-contain shrink-0"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-slate-100 truncate">{name}</div>
                  <div className="text-[10px] text-slate-400">{slot.badge}</div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Bottom Actions: Back | Start vs Player */}
        <div className="flex items-center gap-3 pt-1">
          <BackButton fallbackRoute="auction-hub" onNavigate={onNavigate} className="py-2.5" />

          {isHost ? (
            <button
              type="button"
              disabled={!canStart || actionLoading}
              onClick={() => auction.startMatch()}
              className="flex-1 py-2.5 rounded-xl bg-amber-400 text-slate-950 font-black text-sm hover:bg-amber-300 disabled:opacity-45 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {actionLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Starting Match...
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current" />
                  {room?.is_cpu_match ? 'Start Match!' : guestMember ? 'Start vs Player' : 'Waiting for Player...'}
                </>
              )}
            </button>
          ) : (
            <div className="flex-1 py-2.5 rounded-xl bg-[#0B0F17] border border-slate-800 text-center text-xs font-semibold text-amber-300">
              Waiting for Host to start the match...
            </div>
          )}
        </div>
      </div>

      <PokemonPoolFilterModal
        open={filterOpen}
        initialFilters={{
          filter_categories: settings.filter_categories,
          filter_types: settings.filter_types,
          type_match_mode: settings.type_match_mode,
          filter_generations: settings.filter_generations,
          power_min_bst: settings.power_min_bst,
        }}
        requiredPool={settings.auction_count}
        saving={actionLoading}
        onClose={() => setFilterOpen(false)}
        onSave={async (nextFilters) => {
          await auction.updateLobbyConfig(nextFilters);
          setFilterOpen(false);
        }}
      />
    </div>
  );
}
