import { useEffect, useState } from 'react';
import { Clock, Flame, Shield, Swords, Zap } from 'lucide-react';
import { buildRoundPointLedger, calculateCombatPoints } from '../utils/combatPointScore.js';

function summarizeTeam(slots = []) {
  const total = slots.length;
  const remaining = slots.filter((s) => !s.fainted && (s.current_hp ?? 0) > 0).length;
  const fainted = total - remaining;
  const damageDealt = slots.reduce((sum, s) => sum + Number(s.damage_dealt || 0), 0);
  const damageReceived = slots.reduce((sum, s) => sum + Number(s.damage_taken || 0), 0);
  const successfulMoves = slots.reduce((sum, s) => sum + Number(s.successful_moves || 0), 0);
  const criticalHits = slots.reduce((sum, s) => sum + Number(s.critical_hits || 0), 0);

  return {
    total,
    remaining,
    fainted,
    damageDealt,
    damageReceived,
    successfulMoves,
    criticalHits,
  };
}

export default function BattleScoreboard({
  teamAName = 'Player 1',
  teamBName = 'Player 2',
  teamASlots = [],
  teamBSlots = [],
  currentRound = 0,
  startedAt = null,
  completedAt = null,
  events = [],
}) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!startedAt || completedAt) return undefined;
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [startedAt, completedAt]);

  const statsA = summarizeTeam(teamASlots);
  const statsB = summarizeTeam(teamBSlots);
  const pointsA = calculateCombatPoints(teamASlots, events, { opponentSlots: teamBSlots, side: 'A' });
  const pointsB = calculateCombatPoints(teamBSlots, events, { opponentSlots: teamASlots, side: 'B' });
  const roundLedger = buildRoundPointLedger(events);
  const recentRounds = roundLedger.slice(-4);

  const durationSeconds = startedAt
    ? Math.max(
        0,
        Math.floor(
          ((completedAt ? new Date(completedAt).getTime() : nowMs) -
            new Date(startedAt).getTime()) /
            1000
        )
      )
    : 0;
  const mins = Math.floor(durationSeconds / 60);
  const secs = durationSeconds % 60;
  const durationLabel = `${mins}:${String(secs).padStart(2, '0')}`;

  return (
    <section
      aria-label="Live battle scoreboard"
      className="rounded-2xl bg-[#111827]/95 border border-slate-800 px-4 py-3"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center text-xs">
        {/* Team A Score Metrics */}
        <div className="lg:col-span-5 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#0B0F17] border border-sky-500/30 px-3 py-2">
          <div>
            <div className="font-display font-bold text-sky-300 truncate max-w-[140px]">
              {teamAName}
            </div>
            <div className="font-mono-num text-[11px] text-slate-300">
              Remaining <strong className="text-slate-50">{statsA.remaining}/{statsA.total}</strong> ·{' '}
              Fainted <strong className="text-rose-300">{statsA.fainted}</strong> ·{' '}
              Points <strong className="text-amber-300">{pointsA.points}</strong>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 font-mono-num text-[11px]">
            <span title="Damage Dealt" className="text-amber-300 inline-flex items-center gap-1">
              <Flame className="w-3 h-3" /> {statsA.damageDealt}
            </span>
            <span title="Damage Received" className="text-rose-300 inline-flex items-center gap-1">
              <Shield className="w-3 h-3" /> {statsA.damageReceived}
            </span>
            <span title="Successful Moves" className="text-emerald-300 inline-flex items-center gap-1">
              <Swords className="w-3 h-3" /> {statsA.successfulMoves}
            </span>
            <span title="Critical Hits" className="text-fuchsia-300 inline-flex items-center gap-1">
              <Zap className="w-3 h-3" /> {statsA.criticalHits}
            </span>
          </div>
        </div>

        {/* Center Round & Battle Duration */}
        <div className="lg:col-span-2 flex items-center justify-center gap-3 font-mono-num">
          <div className="text-center px-3 py-1.5 rounded-xl bg-[#0B0F17] border border-slate-800">
            <div className="text-[9px] uppercase text-slate-400 font-bold">Round</div>
            <div className="text-sm font-black text-amber-300">#{currentRound}</div>
          </div>
          <div className="text-center px-3 py-1.5 rounded-xl bg-[#0B0F17] border border-slate-800">
            <div className="text-[9px] uppercase text-slate-400 font-bold flex items-center justify-center gap-1">
              <Clock className="w-2.5 h-2.5" /> Time
            </div>
            <div className="text-sm font-bold text-slate-100">{durationLabel}</div>
          </div>
        </div>

        {/* Team B Score Metrics */}
        <div className="lg:col-span-5 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#0B0F17] border border-rose-500/30 px-3 py-2">
          <div>
            <div className="font-display font-bold text-rose-300 truncate max-w-[140px]">
              {teamBName}
            </div>
            <div className="font-mono-num text-[11px] text-slate-300">
              Remaining <strong className="text-slate-50">{statsB.remaining}/{statsB.total}</strong> ·{' '}
              Fainted <strong className="text-rose-300">{statsB.fainted}</strong> ·{' '}
              Points <strong className="text-amber-300">{pointsB.points}</strong>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 font-mono-num text-[11px]">
            <span title="Damage Dealt" className="text-amber-300 inline-flex items-center gap-1">
              <Flame className="w-3 h-3" /> {statsB.damageDealt}
            </span>
            <span title="Damage Received" className="text-rose-300 inline-flex items-center gap-1">
              <Shield className="w-3 h-3" /> {statsB.damageReceived}
            </span>
            <span title="Successful Moves" className="text-emerald-300 inline-flex items-center gap-1">
              <Swords className="w-3 h-3" /> {statsB.successfulMoves}
            </span>
            <span title="Critical Hits" className="text-fuchsia-300 inline-flex items-center gap-1">
              <Zap className="w-3 h-3" /> {statsB.criticalHits}
            </span>
          </div>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-[10px] font-mono-num text-slate-400">
        <span className="uppercase tracking-widest text-amber-300 font-black">Combat points</span>
        {recentRounds.length ? recentRounds.map((round) => (
          <span key={round.round} className="rounded-lg bg-slate-950/80 border border-slate-800 px-2 py-1">
            R{round.round} <strong className="text-sky-300">{round.A}</strong>-<strong className="text-rose-300">{round.B}</strong>
          </span>
        )) : <span>No resolved rounds yet</span>}
      </div>
    </section>
  );
}
