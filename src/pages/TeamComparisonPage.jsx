import { useEffect, useMemo, useState } from 'react';
import {
  GitCompare,
  ShieldAlert,
  Trophy,
} from 'lucide-react';
import BackButton from '../components/BackButton.jsx';
import { getAvatarUrl } from '../data/avatars.js';
import { useAuth } from '../hooks/useAuth.jsx';
import { useRoomTeams } from '../hooks/useRoomTeams.js';
import { compareTeams } from '../utils/teamAnalysis.js';
import PokemonImage from '../components/PokemonImage.jsx';
import PokemonTypes, { TypeBadge } from '../components/PokemonTypes.jsx';

export function TeamComparisonView({
  wallets = [],
  teamsByPlayer = new Map(),
  walletsByPlayer = new Map(),
  roomName = 'Local Match',
  defaultPlayerAId = '',
  defaultPlayerBId = '',
  typeMatrix = null,
  onBack = null,
  backLabel = 'My Team',
  onOpenBattleArena = null,
  onOpenBattleResults = null,
  onInspectPokemon = null,
}) {
  const [playerAId, setPlayerAId] = useState(defaultPlayerAId);
  const [playerBId, setPlayerBId] = useState(defaultPlayerBId);

  useEffect(() => {
    if (wallets.length === 0) return;
    if (!playerAId || !walletsByPlayer.has(playerAId)) {
      setPlayerAId(walletsByPlayer.has(defaultPlayerAId) ? defaultPlayerAId : wallets[0].player_id);
    }
    if (!playerBId || !walletsByPlayer.has(playerBId)) {
      const other = wallets.find((w) => w.player_id !== (playerAId || defaultPlayerAId));
      setPlayerBId(other ? other.player_id : wallets[0].player_id);
    }
  }, [wallets, walletsByPlayer, defaultPlayerAId, playerAId, playerBId]);

  const teamAEntries = teamsByPlayer.get(playerAId) || [];
  const teamBEntries = teamsByPlayer.get(playerBId) || [];
  const walletA = walletsByPlayer.get(playerAId) || null;
  const walletB = walletsByPlayer.get(playerBId) || null;

  const comparison = useMemo(
    () => compareTeams(teamAEntries, teamBEntries, typeMatrix),
    [teamAEntries, teamBEntries, typeMatrix]
  );

  const profileA = walletA?.player_profiles || {};
  const profileB = walletB?.player_profiles || {};

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Header & Team Selectors */}
      <section className="pl-glass-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              {onBack && <BackButton label={backLabel} onClick={onBack} />}
              <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-50 inline-flex items-center gap-2">
                <GitCompare className="w-5 h-5 text-amber-300" />
                Team Comparison · {roomName}
              </h1>
            </div>
            <p className="text-xs text-slate-400">
              Compare any two drafted teams across rosters, stats, weaknesses, coverage, abilities, and utility.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {onOpenBattleArena && (
              <button
                type="button"
                onClick={onOpenBattleArena}
                className="px-4 py-2 rounded-xl bg-emerald-400 text-slate-950 font-extrabold text-xs hover:bg-emerald-300 cursor-pointer"
              >
                Open Battle Arena
              </button>
            )}
            {onOpenBattleResults && (
              <button
                type="button"
                onClick={onOpenBattleResults}
                className="px-4 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-semibold text-amber-300 hover:border-amber-400/50 cursor-pointer"
              >
                Battle Results
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-800">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-amber-300" htmlFor="compare-team-a">
              Team A
            </label>
            <select
              id="compare-team-a"
              value={playerAId}
              onChange={(e) => setPlayerAId(e.target.value)}
              className="w-full px-3.5 py-2.5 pl-glass-inset text-sm text-slate-100"
            >
              {wallets.map((w) => (
                <option key={w.id} value={w.player_id}>
                  {w.player_profiles?.display_name || 'Trainer'}{' '}
                  {w.player_profiles?.username ? `(@${w.player_profiles.username})` : ''} —{' '}
                  {w.pokemon_count ?? (teamsByPlayer.get(w.player_id) || []).length}/{w.team_size ?? 6}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-sky-300" htmlFor="compare-team-b">
              Team B
            </label>
            <select
              id="compare-team-b"
              value={playerBId}
              onChange={(e) => setPlayerBId(e.target.value)}
              className="w-full px-3.5 py-2.5 pl-glass-inset text-sm text-slate-100"
            >
              {wallets.map((w) => (
                <option key={w.id} value={w.player_id}>
                  {w.player_profiles?.display_name || 'Trainer'}{' '}
                  {w.player_profiles?.username ? `(@${w.player_profiles.username})` : ''} —{' '}
                  {w.pokemon_count ?? (teamsByPlayer.get(w.player_id) || []).length}/{w.team_size ?? 6}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* Side-by-Side Rosters */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {[
          { label: 'Team A', profile: profileA, wallet: walletA, entries: teamAEntries, accent: 'border-amber-400/35' },
          { label: 'Team B', profile: profileB, wallet: walletB, entries: teamBEntries, accent: 'border-sky-400/35' },
        ].map((side) => (
          <div
            key={side.label}
            className={`rounded-2xl bg-[#111827] border ${side.accent} p-5 space-y-4`}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src={getAvatarUrl(side.profile.avatar_key, side.profile.avatar_url)}
                  alt=""
                  className="w-10 h-10 pl-glass-inset p-1 object-contain"
                />
                <div>
                  <div className="font-display text-base font-bold text-slate-100">
                    {side.profile.display_name || 'Trainer'}
                  </div>
                  <div className="font-mono-num text-xs text-slate-400">
                    {side.entries.length}/6 Pokémon · Spent {side.wallet?.spent_balance ?? 0} pts · Left {side.wallet?.available_balance ?? 100} pts
                  </div>
                </div>
              </div>
            </div>

            {side.entries.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                No Pokémon drafted yet.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {side.entries.map((own) => {
                  const p = own.pokemon || {};
                  return (
                    <button
                      key={own.id || own.slot_number}
                      type="button"
                      onClick={() => onInspectPokemon?.(p.id)}
                      className="pl-glass-inset hover:border-amber-400/40 p-2.5 flex items-center gap-2.5 text-left cursor-pointer"
                    >
                      <PokemonImage
                        officialArtworkUrl={p.official_artwork_url}
                        frontSpriteUrl={p.front_default_sprite}
                        alt={p.display_name}
                        className="w-11 h-11 shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-bold text-slate-100 truncate">
                            {p.display_name}
                          </span>
                          <span className="font-mono-num text-[11px] font-bold text-amber-300">
                            {own.purchase_price}p
                          </span>
                        </div>
                        <div className="mt-1">
                          <PokemonTypes
                            primaryType={p.primary_type}
                            secondaryType={p.secondary_type}
                            size="sm"
                          />
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ))}
      </section>

      {/* Total & Average Base Stats Comparison */}
      <section className="pl-glass-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold text-slate-100">
            Total & Average Base Statistics
          </h2>
          <span className="text-xs text-slate-400">
            Higher total stats do not automatically guarantee a better competitive team.
          </span>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-[#0B0F17]">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="py-2.5 px-3">Stat</th>
                <th className="py-2.5 px-3 text-right text-amber-300">
                  {profileA.display_name || 'Team A'} (Total / Avg)
                </th>
                <th className="py-2.5 px-3 text-right text-sky-300">
                  {profileB.display_name || 'Team B'} (Total / Avg)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {comparison.statComparisons.map((row) => (
                <tr key={row.key} className="hover:bg-slate-900/50">
                  <td className="py-2.5 px-3 font-semibold text-slate-200">
                    {row.label}
                  </td>
                  <td
                    className={`py-2.5 px-3 text-right font-mono-num ${
                      row.totalLeader === 'A'
                        ? 'text-amber-300 font-bold'
                        : 'text-slate-300'
                    }`}
                  >
                    {row.totalLeader === 'A' && (
                      <Trophy className="w-3 h-3 inline mr-1" />
                    )}
                    {row.totalA} / {row.avgA}
                  </td>
                  <td
                    className={`py-2.5 px-3 text-right font-mono-num ${
                      row.totalLeader === 'B'
                        ? 'text-sky-300 font-bold'
                        : 'text-slate-300'
                    }`}
                  >
                    {row.totalLeader === 'B' && (
                      <Trophy className="w-3 h-3 inline mr-1" />
                    )}
                    {row.totalB} / {row.avgB}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Competitive Trade-Offs */}
      <section className="pl-glass-card p-5 space-y-4">
        <h2 className="font-display text-base font-bold text-slate-100">
          Competitive Trade-Offs & Strategic Comparison
        </h2>
        <p className="text-xs text-slate-400">
          {comparison.tradeOffs.notes[0]}
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="rounded-xl bg-[#0B0F17] border border-amber-400/25 p-4 space-y-2">
            <div className="font-bold text-amber-300">
              {profileA.display_name || 'Team A'} Key Advantages
            </div>
            {comparison.tradeOffs.teamAAdvantages.length > 0 ? (
              <ul className="list-disc list-inside space-y-1 text-slate-300">
                {comparison.tradeOffs.teamAAdvantages.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            ) : (
              <p className="text-slate-500">Evenly matched or waiting for more picks.</p>
            )}
          </div>

          <div className="rounded-xl bg-[#0B0F17] border border-sky-400/25 p-4 space-y-2">
            <div className="font-bold text-sky-300">
              {profileB.display_name || 'Team B'} Key Advantages
            </div>
            {comparison.tradeOffs.teamBAdvantages.length > 0 ? (
              <ul className="list-disc list-inside space-y-1 text-slate-300">
                {comparison.tradeOffs.teamBAdvantages.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            ) : (
              <p className="text-slate-500">Evenly matched or waiting for more picks.</p>
            )}
          </div>
        </div>
      </section>

      {/* Defensive Weaknesses, Coverage, Speed & Utility Comparison */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {[
          { title: profileA.display_name || 'Team A', analysis: comparison.teamA, uniqueCov: comparison.uniqueCoverageA },
          { title: profileB.display_name || 'Team B', analysis: comparison.teamB, uniqueCov: comparison.uniqueCoverageB },
        ].map((side) => (
          <div
            key={side.title}
            className="pl-glass-card p-5 space-y-4 text-xs"
          >
            <h3 className="font-display text-base font-bold text-slate-100">
              {side.title} — Matchup & Utility Profile
            </h3>

            <div className="space-y-1.5">
              <div className="font-semibold text-rose-300 inline-flex items-center gap-1">
                <ShieldAlert className="w-3.5 h-3.5" />
                Dangerous Shared Weaknesses ({side.analysis.dangerousWeaknesses.length})
              </div>
              <div className="flex flex-wrap gap-1">
                {side.analysis.dangerousWeaknesses.length > 0 ? (
                  side.analysis.dangerousWeaknesses.map((w) => (
                    <TypeBadge key={w.type} type={w.type} size="sm" />
                  ))
                ) : (
                  <span className="text-slate-500">None</span>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="font-semibold text-emerald-300">
                Offensive Coverage ({side.analysis.offensiveCoverage.movepoolCoveredTypes.length}/18 types)
              </div>
              {side.uniqueCov.length > 0 && (
                <div className="text-slate-400">
                  Unique coverage over opponent:{' '}
                  <span className="text-emerald-200 font-semibold capitalize">
                    {side.uniqueCov.join(', ')}
                  </span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg bg-[#0B0F17] border border-slate-800 p-2.5">
                <div className="text-slate-400">Attack Balance</div>
                <div className="font-semibold text-slate-100 mt-0.5">
                  {side.analysis.statsSummary.attackBalanceLabel}
                </div>
              </div>
              <div className="rounded-lg bg-[#0B0F17] border border-slate-800 p-2.5">
                <div className="text-slate-400">Average Speed</div>
                <div className="font-mono-num font-bold text-amber-300 mt-0.5">
                  {side.analysis.statsSummary.averages.speed}
                </div>
              </div>
              <div className="rounded-lg bg-[#0B0F17] border border-slate-800 p-2.5">
                <div className="text-slate-400">Recovery Users</div>
                <div className="font-mono-num font-bold text-slate-100 mt-0.5">
                  {side.analysis.composition.recoveryUsers.length}
                </div>
              </div>
              <div className="rounded-lg bg-[#0B0F17] border border-slate-800 p-2.5">
                <div className="text-slate-400">Priority Users</div>
                <div className="font-mono-num font-bold text-slate-100 mt-0.5">
                  {side.analysis.composition.priorityUsers.length}
                </div>
              </div>
            </div>

            <div>
              <div className="font-semibold text-slate-300 mb-1">
                Abilities ({side.analysis.composition.abilities.length})
              </div>
              <div className="flex flex-wrap gap-1">
                {side.analysis.composition.abilities.slice(0, 10).map((ab) => (
                  <span
                    key={ab.name}
                    className="px-2 py-0.5 rounded bg-[#0B0F17] border border-slate-800 text-slate-300"
                  >
                    {ab.displayName}
                  </span>
                ))}
              </div>
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}

export default function TeamComparisonPage({
  roomId,
  typeMatrix,
  onNavigate,
}) {
  const { user } = useAuth();
  const {
    room,
    session,
    wallets,
    teamsByPlayer,
    walletsByPlayer,
    loading,
    error,
  } = useRoomTeams(roomId);

  if (!roomId) {
    return (
      <div className="max-w-lg mx-auto px-4 sm:px-6 py-12 text-center">
        <div className="pl-glass-card p-8 space-y-4">
          <h1 className="font-display text-xl font-bold text-slate-100">
            No Room Selected
          </h1>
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
        <div className="h-28 pl-glass-card animate-pulse" />
        <div className="h-96 pl-glass-card animate-pulse" />
      </div>
    );
  }

  if (!room || !session) {
    return (
      <div className="max-w-lg mx-auto px-4 sm:px-6 py-12 text-center">
        <div className="pl-glass-card p-8 space-y-3">
          <h1 className="font-display text-xl font-bold text-slate-100">
            Team Comparison Unavailable
          </h1>
          <p className="text-xs text-slate-400">
            {error || 'Join an active auction room to compare drafted teams.'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <TeamComparisonView
      wallets={wallets}
      teamsByPlayer={teamsByPlayer}
      walletsByPlayer={walletsByPlayer}
      roomName={room.room_name}
      defaultPlayerAId={user?.id || ''}
      typeMatrix={typeMatrix}
      onBack={() => onNavigate('team', room.id)}
      backLabel="My Team"
      onOpenBattleArena={() => onNavigate('battle', room.id)}
      onOpenBattleResults={() => onNavigate('battle-results', room.id)}
      onInspectPokemon={(id) => onNavigate('detail', id)}
    />
  );
}
