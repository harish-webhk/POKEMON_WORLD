import { useState } from 'react';
import { Calendar, CheckCircle2, Clock, Coins, Sparkles, Target } from 'lucide-react';
import { getPeriodEnd } from '../../catch/world/worldClock.js';

function formatTimeLeft(endMs) {
  const diff = Math.max(0, endMs - Date.now());
  const hrs = Math.floor(diff / 3600000);
  const mins = Math.floor((diff % 3600000) / 60000);
  if (hrs >= 24) {
    const days = Math.floor(hrs / 24);
    return `${days}d ${hrs % 24}h left`;
  }
  return `${hrs}h ${mins}m left`;
}

export default function ResearchMissionsPanel({ missions = [], onClaimMission }) {
  const [claimingKey, setClaimingKey] = useState(null);

  const daily = missions.filter((m) => m.period === 'daily');
  const weekly = missions.filter((m) => m.period === 'weekly');
  const dailyEnd = getPeriodEnd('daily');
  const weeklyEnd = getPeriodEnd('weekly');

  const handleClaim = async (mission) => {
    if (!onClaimMission || claimingKey) return;
    setClaimingKey(mission.claimKey || mission.key);
    try {
      await onClaimMission(mission);
    } finally {
      setClaimingKey(null);
    }
  };

  const renderGroup = (title, icon, list, resetText, accentBorder) => (
    <section className={`rounded-2xl bg-[#0d1422]/55 backdrop-blur-md border ${accentBorder} p-4 space-y-3 shadow-[0_8px_32px_rgba(0,0,0,0.45)]`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {icon}
          <h3 className="font-display text-sm font-black uppercase tracking-wider text-white">
            {title}
          </h3>
        </div>
        <span className="inline-flex items-center gap-1.5 text-[11px] font-mono-num text-slate-400">
          <Clock className="w-3.5 h-3.5 text-cyan-300" />
          Resets in {resetText}
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {list.map((m) => {
          const pct = Math.min(100, Math.round((Number(m.progress || 0) / Math.max(1, m.target)) * 100));
          const key = m.claimKey || m.key;
          return (
            <div
              key={key}
              className={`rounded-xl border p-3.5 flex flex-col justify-between gap-3 transition-all ${
                m.claimed
                  ? 'bg-emerald-950/25 border-emerald-500/35'
                  : m.complete
                    ? 'bg-amber-950/30 border-amber-400/70 shadow-[0_0_24px_rgba(251,191,36,0.14)]'
                    : 'bg-slate-950/65 border-slate-800'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <div className="text-sm font-black text-white leading-snug">{m.title}</div>
                  <span className="font-mono-num text-xs font-black text-cyan-300 shrink-0">
                    {m.progress} / {m.target}
                  </span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">{m.desc}</p>
              </div>

              <div className="space-y-2.5">
                <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      m.claimed
                        ? 'bg-emerald-400'
                        : m.complete
                          ? 'bg-gradient-to-r from-amber-400 to-yellow-300'
                          : 'bg-gradient-to-r from-cyan-400 to-sky-400'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[11px] font-mono-num font-bold">
                    <span className="inline-flex items-center gap-1 text-amber-300">
                      <Coins className="w-3.5 h-3.5" />+{m.coins}
                    </span>
                    <span className="inline-flex items-center gap-1 text-cyan-300">
                      <Sparkles className="w-3.5 h-3.5" />+{m.xp} XP
                    </span>
                  </div>

                  {m.claimed ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-black uppercase text-emerald-300">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Claimed
                    </span>
                  ) : m.complete ? (
                    <button
                      type="button"
                      disabled={claimingKey === key}
                      onClick={() => handleClaim(m)}
                      className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-amber-400 to-yellow-300 hover:brightness-110 text-slate-950 text-[11px] font-black uppercase tracking-wider cursor-pointer disabled:opacity-50"
                    >
                      {claimingKey === key ? 'Claiming...' : 'Claim Reward'}
                    </button>
                  ) : (
                    <span className="text-[11px] text-slate-500 font-semibold">Verified Live</span>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );

  return (
    <div className="space-y-4" data-testid="research-missions-panel">
      <div className="rounded-xl bg-cyan-950/35 border border-cyan-500/35 px-4 py-2.5 text-xs text-cyan-100 flex items-center justify-between gap-2 flex-wrap">
        <span>
          Habitat Research Missions rotate automatically on the shared UTC clock and track verified exploration activity.
        </span>
      </div>

      {renderGroup(
        'Daily Habitat Research',
        <Target className="w-4 h-4 text-amber-300" />,
        daily,
        formatTimeLeft(dailyEnd),
        'border-amber-500/35'
      )}
      {renderGroup(
        'Weekly Expedition Challenges',
        <Calendar className="w-4 h-4 text-violet-300" />,
        weekly,
        formatTimeLeft(weeklyEnd),
        'border-violet-500/35'
      )}
    </div>
  );
}
