import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Gavel,
  GitCompare,
  History,
  Info,
  Radio,
  Shield,
  Users,
} from 'lucide-react';
import { getAvatarUrl } from '../data/avatars.js';
import { formatDexNumber } from '../data/pokemonMeta.js';
import { useAuth } from '../hooks/useAuth.jsx';
import { useRoomTeams } from '../hooks/useRoomTeams.js';
import { buildPlayerAuctionHistory } from '../services/teamService.js';
import { analyzeTeam } from '../utils/teamAnalysis.js';
import { classifyStatusUtility, formatMovePower } from '../utils/battleIntelligence.js';
import BackButton from '../components/BackButton.jsx';
import PokemonImage from '../components/PokemonImage.jsx';
import PokemonTypes from '../components/PokemonTypes.jsx';
import PokemonStats from '../components/PokemonStats.jsx';
import WeaknessHeatmap from '../components/WeaknessHeatmap.jsx';
import TeamCoverageChart from '../components/TeamCoverageChart.jsx';
import TeamStatDistributionChart from '../components/TeamStatDistributionChart.jsx';

export default function PlayerTeamPage({
  roomId,
  initialPlayerId = null,
  typeMatrix,
  onNavigate,
}) {
  const { user } = useAuth();
  const {
    room,
    session,
    wallets,
    ownerships,
    lots,
    teamsByPlayer,
    walletsByPlayer,
    reconciliationByPlayer,
    loading,
    error,
    realtimeStatus,
  } = useRoomTeams(roomId);

  const [selectedPlayerId, setSelectedPlayerId] = useState(
    initialPlayerId || user?.id || null
  );

  useEffect(() => {
    if (initialPlayerId) {
      setSelectedPlayerId(initialPlayerId);
    } else if (user?.id && wallets.some((w) => w.player_id === user.id)) {
      setSelectedPlayerId((prev) => prev || user.id);
    } else if (wallets.length > 0) {
      setSelectedPlayerId((prev) => prev || wallets[0].player_id);
    }
  }, [initialPlayerId, user?.id, wallets]);

  const activeWallet =
    walletsByPlayer.get(selectedPlayerId) || wallets[0] || null;
  const activePlayerId = activeWallet?.player_id || selectedPlayerId;
  const activeTeam = teamsByPlayer.get(activePlayerId) || [];
  const reconciliation = reconciliationByPlayer.get(activePlayerId) || null;

  const analysis = useMemo(
    () => analyzeTeam(activeTeam, typeMatrix),
    [activeTeam, typeMatrix]
  );

  const auctionHistory = useMemo(
    () =>
      buildPlayerAuctionHistory({
        lots,
        ownerships,
        wallet: activeWallet,
        playerId: activePlayerId,
        walletsByPlayer,
      }),
    [lots, ownerships, activeWallet, activePlayerId, walletsByPlayer]
  );

  if (!roomId) {
    return (
      <div className="max-w-lg mx-auto px-4 sm:px-6 py-12 text-center">
        <div className="pl-glass-card p-8 space-y-4">
          <h1 className="font-display text-xl font-bold text-slate-100">
            No Room Selected
          </h1>
          <p className="text-xs text-slate-400">
            Join or open a multiplayer room to view drafted teams and analytics.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('join-room')}
            className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-semibold text-xs cursor-pointer"
          >
            Join a Room
          </button>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-4">
        <div className="h-24 pl-glass-card animate-pulse" />
        <div className="h-96 pl-glass-card animate-pulse" />
      </div>
    );
  }

  if (!room) {
    return (
      <div className="max-w-lg mx-auto px-4 sm:px-6 py-12 text-center">
        <div className="pl-glass-card p-8 space-y-3">
          <h1 className="font-display text-xl font-bold text-slate-100">
            Team Access Restricted
          </h1>
          <p className="text-xs text-slate-400">
            {error || 'Only active authenticated members of this private room can view team rosters.'}
          </p>
        </div>
      </div>
    );
  }

  const slots = Array.from({ length: 6 }, (_, idx) => activeTeam[idx] || null);
  const activeProfile = activeWallet?.player_profiles || {};

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Header & Player Selector */}
      <section className="pl-glass-card p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <BackButton
                label="Auction Arena"
                fallbackRoute="auction"
                fallbackParam={room.id}
                onNavigate={onNavigate}
              />
              <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-50">
                {room.room_name} · Team Management
              </h1>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-medium border ${
                  realtimeStatus === 'SUBSCRIBED'
                    ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                    : 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                }`}
              >
                <Radio className="w-3 h-3" />
                {realtimeStatus === 'SUBSCRIBED' ? 'Realtime Sync' : 'Sync Polling'}
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Ownership is read-only from verified auction settlements. Inspect any active trainer&apos;s roster or compare two teams.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start lg:self-center">
            <button
              type="button"
              onClick={() => onNavigate('battle', room.id)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-400 text-slate-950 font-extrabold text-xs hover:bg-emerald-300 cursor-pointer"
            >
              6v6 Battle Arena
            </button>
            <button
              type="button"
              onClick={() => onNavigate('team-compare', room.id)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs hover:bg-amber-300 cursor-pointer"
            >
              <GitCompare className="w-4 h-4" />
              Compare Room Teams
            </button>
          </div>
        </div>

        {/* Player Roster Tabs */}
        {wallets.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800">
            <span className="text-xs text-slate-400 mr-1 inline-flex items-center gap-1">
              <Users className="w-3.5 h-3.5" />
              Viewing:
            </span>
            {wallets.map((w) => {
              const p = w.player_profiles || {};
              const selected = w.player_id === activePlayerId;
              const isSelf = w.player_id === user?.id;
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => setSelectedPlayerId(w.player_id)}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                    selected
                      ? 'bg-amber-400/15 text-amber-200 border-amber-400/50'
                      : 'bg-[#0B0F17] text-slate-300 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <img
                    src={getAvatarUrl(p.avatar_key, p.avatar_url)}
                    alt=""
                    className="w-5 h-5 object-contain"
                  />
                  <span>
                    {p.display_name || 'Trainer'}
                    {isSelf ? ' (You)' : ''}
                  </span>
                  <span className="font-mono-num text-[11px] text-slate-400">
                    {w.pokemon_count}/6
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {!session && (
        <div className="pl-glass-card p-10 text-center space-y-3">
          <Gavel className="w-9 h-9 text-amber-300 mx-auto" />
          <h2 className="font-display text-lg font-bold text-slate-100">
            Auction Not Started Yet
          </h2>
          <p className="text-xs text-slate-400">
            Team rosters and 100-point wallets initialize when the host launches the live auction.
          </p>
        </div>
      )}

      {session && activeWallet && (
        <>
          {/* Wallet & Slot Overview */}
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="pl-glass-card p-4">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">
                Trainer
              </div>
              <div className="mt-1 font-display text-base font-bold text-slate-100 truncate">
                {activeProfile.display_name || 'Trainer'}
              </div>
              <div className="font-mono-num text-xs text-amber-300">
                @{activeProfile.username || 'player'}
              </div>
            </div>

            <div className="pl-glass-card p-4">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">
                Filled Slots
              </div>
              <div className="mt-1 font-mono-num text-2xl font-bold text-amber-300">
                {activeTeam.length} / 6
              </div>
              <div className="text-xs text-slate-400">
                {6 - activeTeam.length} empty slot(s)
              </div>
            </div>

            <div className="pl-glass-card p-4">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">
                Total Points Spent
              </div>
              <div className="mt-1 font-mono-num text-2xl font-bold text-slate-100">
                {activeWallet.spent_balance}{' '}
                <span className="text-xs font-normal text-slate-400">pts</span>
              </div>
              <div className="text-xs text-slate-400">
                From {activeWallet.initial_balance} pts budget
              </div>
            </div>

            <div className="pl-glass-card p-4">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">
                Remaining Balance
              </div>
              <div className="mt-1 font-mono-num text-2xl font-bold text-emerald-300">
                {activeWallet.available_balance}{' '}
                <span className="text-xs font-normal text-slate-400">pts</span>
              </div>
              {reconciliation && (
                <div className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-emerald-300/90">
                  <CheckCircle2 className="w-3 h-3" />
                  {reconciliation.isReconciled ? 'Ledger Reconciled' : 'Pending Sync'}
                </div>
              )}
            </div>
          </section>

          {/* 6-Slot Team Grid */}
          <section className="space-y-3">
            <h2 className="font-display text-base font-bold text-slate-100">
              Six-Slot Drafted Roster
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {slots.map((entry, idx) => {
                if (!entry || !entry.pokemon) {
                  return (
                    <div
                      key={`empty-${idx}`}
                      className="rounded-2xl bg-[#0F1522]/70 border border-dashed border-slate-800 p-6 flex flex-col items-center justify-center text-center min-h-[260px] space-y-2"
                    >
                      <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 font-mono-num text-xs text-slate-500">
                        Slot {idx + 1} / 6
                      </span>
                      <p className="text-sm font-semibold text-slate-400">
                        Empty Roster Slot
                      </p>
                      <p className="text-xs text-slate-500">
                        Win a Pokémon in the live auction to fill this slot.
                      </p>
                    </div>
                  );
                }

                const p = entry.pokemon;
                const abilities = (p.pokemon_abilities || [])
                  .slice()
                  .sort((a, b) => (a.slot || 0) - (b.slot || 0));
                const rawMoves = (p.pokemon_moves || []).map((m) => ({
                  ...m,
                  ...(m.moves || {}),
                }));
                const notableDamaging = rawMoves
                  .filter((m) => m.damage_class !== 'status' && typeof m.power === 'number')
                  .sort((a, b) => b.power - a.power)
                  .slice(0, 3);
                const notableUtility = rawMoves
                  .filter((m) => {
                    if ((m.priority ?? 0) > 0) return true;
                    if (m.damage_class !== 'status') return false;
                    const tags = classifyStatusUtility(m);
                    return (
                      tags.includes('Recovery') ||
                      tags.includes('Field / Hazard Control') ||
                      tags.includes('Status Disruption')
                    );
                  })
                  .slice(0, 2);

                return (
                  <div
                    key={entry.id}
                    className="pl-glass-card p-4 flex flex-col justify-between space-y-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-num text-xs text-slate-400">
                          Slot {idx + 1} · {formatDexNumber(p.species_id)}
                        </span>
                        <span className="px-2 py-0.5 rounded-lg bg-amber-400/15 border border-amber-400/35 font-mono-num text-xs font-bold text-amber-300">
                          Won: {entry.purchase_price} pts
                        </span>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="w-20 h-20 pl-glass-inset p-1.5 flex items-center justify-center shrink-0">
                          <PokemonImage
                            officialArtworkUrl={p.official_artwork_url}
                            frontSpriteUrl={p.front_default_sprite}
                            alt={p.display_name}
                            className="w-full h-full"
                          />
                        </div>
                        <div className="min-w-0 space-y-1.5">
                          <h3 className="font-display text-lg font-bold text-slate-50 truncate">
                            {p.display_name}
                          </h3>
                          <PokemonTypes
                            primaryType={p.primary_type}
                            secondaryType={p.secondary_type}
                            size="sm"
                          />
                          <div className="font-mono-num text-xs text-amber-300 font-semibold">
                            BST {p.base_stat_total ?? p.pokemon_stats?.base_stat_total}
                          </div>
                        </div>
                      </div>

                      <PokemonStats stats={p.pokemon_stats} compact />

                      {/* Abilities */}
                      <div className="space-y-1">
                        <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
                          Abilities
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {abilities.map((abEntry) => {
                            const ab = abEntry.abilities || abEntry;
                            return (
                              <span
                                key={`${abEntry.slot}-${ab.name}`}
                                title={ab.short_effect || ''}
                                className={`px-2 py-0.5 rounded text-[11px] border ${
                                  abEntry.is_hidden
                                    ? 'bg-amber-500/10 text-amber-200 border-amber-500/30'
                                    : 'bg-[#0B0F17] text-slate-200 border-slate-800'
                                }`}
                              >
                                {ab.display_name || ab.name}
                                {abEntry.is_hidden ? ' (H)' : ''}
                              </span>
                            );
                          })}
                        </div>
                      </div>

                      {/* Key Moves */}
                      <div className="space-y-1">
                        <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
                          Notable Moves
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {[...notableDamaging, ...notableUtility].map((m) => (
                            <span
                              key={m.id || m.name}
                              className="px-2 py-0.5 rounded text-[11px] bg-[#0B0F17] border border-slate-800 text-slate-300"
                            >
                              {m.display_name || m.name}{' '}
                              <span className="text-slate-500 font-mono-num">
                                ({formatMovePower(m)})
                              </span>
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-800/80 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onNavigate('detail', p.id)}
                        className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded-lg bg-[#0B0F17] border border-slate-800 text-xs font-semibold text-slate-300 hover:border-amber-400/50 cursor-pointer"
                      >
                        <Shield className="w-3.5 h-3.5" />
                        Profile
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigate('detail', p.id)}
                        className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded-lg bg-[#0B0F17] border border-slate-800 text-xs font-semibold text-sky-300 hover:border-sky-400/50 cursor-pointer"
                      >
                        <Activity className="w-3.5 h-3.5" />
                        Intel
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Team Intelligence Report (Transparent Category Metrics) */}
          <section className="pl-glass-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-slate-100">
                Team Intelligence Report (Estimated Analytical Metrics)
              </h2>
              <span className="inline-flex items-center gap-1 text-[11px] text-amber-300">
                <Info className="w-3.5 h-3.5" />
                Separate from official Pokémon base stats
              </span>
            </div>

            <p className="text-xs text-slate-400">
              {analysis.intelligenceReport.disclaimer}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {analysis.intelligenceReport.categories.map((cat) => (
                <div
                  key={cat.id}
                  className="pl-glass-inset p-4 space-y-2"
                >
                  <div className="text-xs font-semibold text-slate-300">
                    {cat.label}
                  </div>
                  <div className="font-mono-num text-2xl font-bold text-amber-300">
                    {cat.score} <span className="text-xs text-slate-500">/ 100</span>
                  </div>
                  <div className="text-[10px] font-mono-num text-slate-500 break-words">
                    {cat.formula}
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="rounded-xl bg-[#0B0F17] border border-emerald-500/25 p-4 space-y-2">
                <div className="font-bold uppercase tracking-wider text-emerald-300">
                  Team Strengths
                </div>
                {analysis.intelligenceReport.strengths.length > 0 ? (
                  <ul className="list-disc list-inside space-y-1 text-slate-300">
                    {analysis.intelligenceReport.strengths.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-slate-500">Draft Pokémon to unlock synergy analysis.</p>
                )}
              </div>

              <div className="rounded-xl bg-[#0B0F17] border border-rose-500/25 p-4 space-y-2">
                <div className="font-bold uppercase tracking-wider text-rose-300">
                  Team Gaps & Risks
                </div>
                <ul className="list-disc list-inside space-y-1 text-slate-300">
                  {analysis.intelligenceReport.gaps.map((g) => (
                    <li key={g}>{g}</li>
                  ))}
                </ul>
              </div>
            </div>
          </section>

          {/* Stat Distribution & Composition */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-7 pl-glass-card p-5 space-y-4">
              <h2 className="font-display text-base font-bold text-slate-100">
                Statistical Balance & Speed Distribution
              </h2>
              <TeamStatDistributionChart analysis={analysis} />
            </section>

            <section className="lg:col-span-5 pl-glass-card p-5 space-y-4">
              <h2 className="font-display text-base font-bold text-slate-100">
                Team Composition & Utility
              </h2>
              <div className="space-y-2.5 text-xs">
                {[
                  ['Physical Attackers', analysis.composition.physicalAttackers],
                  ['Special Attackers', analysis.composition.specialAttackers],
                  ['Defensive / Bulky', analysis.composition.defensivePokemon],
                  ['Fast (95+ Speed)', analysis.composition.fastPokemon],
                  ['Support / Utility', analysis.composition.supportPokemon],
                  ['Recovery Access', analysis.composition.recoveryUsers],
                  ['Priority Move Users', analysis.composition.priorityUsers],
                  ['Field / Hazard Control', analysis.composition.fieldControlUsers],
                ].map(([label, list]) => (
                  <div
                    key={label}
                    className="pl-glass-inset p-3 flex items-start justify-between gap-3"
                  >
                    <span className="font-semibold text-slate-300 shrink-0">
                      {label}
                    </span>
                    <span className="text-right text-slate-400">
                      {list.length > 0 ? list.join(', ') : 'None'}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Weakness Heatmap */}
          <section className="pl-glass-card p-5 space-y-4">
            <h2 className="font-display text-base font-bold text-slate-100">
              Defensive Weakness Heatmap (18 Attacking Types)
            </h2>
            <WeaknessHeatmap analysis={analysis} />
          </section>

          {/* Offensive Type Coverage */}
          <section className="pl-glass-card p-5 space-y-4">
            <h2 className="font-display text-base font-bold text-slate-100">
              Offensive Type Coverage Chart
            </h2>
            <TeamCoverageChart analysis={analysis} />
          </section>

          {/* Auction History Section */}
          <section className="pl-glass-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-slate-100 inline-flex items-center gap-2">
                <History className="w-4 h-4 text-amber-300" />
                Room Auction History
              </h2>
              <div className="text-xs font-mono-num text-slate-300">
                Spent: <strong className="text-amber-300">{auctionHistory.totalSpent} pts</strong> · Remaining:{' '}
                <strong className="text-emerald-300">{auctionHistory.remainingPoints} pts</strong>
              </div>
            </div>

            {auctionHistory.entries.length === 0 ? (
              <p className="text-xs text-slate-500">
                No lots have been nominated in this room yet.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-800 bg-[#0B0F17]">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="py-2.5 px-3">Order</th>
                      <th className="py-2.5 px-3">Pokémon</th>
                      <th className="py-2.5 px-3">Result</th>
                      <th className="py-2.5 px-3 text-right">Winning Bid</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {auctionHistory.entries.map((item) => (
                      <tr key={item.lotId} className="hover:bg-slate-900/50">
                        <td className="py-2.5 px-3 font-mono-num text-slate-400">
                          Lot #{item.lotNumber}
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-slate-100">
                          {item.pokemon?.display_name || `Pokémon #${item.pokemonId}`}
                        </td>
                        <td className="py-2.5 px-3">
                          {item.wonByTarget ? (
                            <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-semibold">
                              Purchased by {activeProfile.display_name || 'Player'}
                            </span>
                          ) : item.status === 'sold' ? (
                            <span className="text-slate-400">
                              Sold to @{item.winnerUsername || 'player'}
                            </span>
                          ) : (
                            <span className="text-slate-500 capitalize">
                              {item.status}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num font-bold text-amber-300">
                          {item.finalPrice !== null ? `${item.finalPrice} pts` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
