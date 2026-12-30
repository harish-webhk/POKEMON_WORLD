import { useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  CheckCircle2,
  Coins,
  Compass,
  Sparkles,
  Trophy,
} from 'lucide-react';
import {
  DESTINATION_MAP,
  RARITY_META,
  SEASON_META,
  TIME_META,
  WEATHER_META,
} from '../../catch/world/worldConfig.js';

function formatRelativeDate(ts) {
  if (!ts) return '';
  try {
    return new Date(ts).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export default function ExplorationJournalPanel({
  explorationState,
  stats,
  milestones = [],
  onClaimMilestone,
}) {
  const [filterKind, setFilterKind] = useState('all');
  const [claimingKey, setClaimingKey] = useState(null);

  const journal = explorationState?.journal || [];
  const visits = explorationState?.visits || {};

  const weatherExperienced = useMemo(() => {
    const set = new Set();
    journal.forEach((j) => {
      if (j.weather) set.add(j.weather);
    });
    return Array.from(set);
  }, [journal]);

  const seasonsExperienced = useMemo(() => {
    const set = new Set();
    journal.forEach((j) => {
      if (j.season) set.add(j.season);
    });
    return Array.from(set);
  }, [journal]);

  const filteredJournal = useMemo(() => {
    if (filterKind === 'all') return journal.slice(0, 60);
    if (filterKind === 'rare') return journal.filter((j) => j.is_rare).slice(0, 60);
    return journal.filter((j) => j.kind === filterKind).slice(0, 60);
  }, [journal, filterKind]);

  const handleClaim = async (m) => {
    if (!onClaimMilestone || claimingKey) return;
    setClaimingKey(m.key);
    try {
      await onClaimMilestone(m);
    } finally {
      setClaimingKey(null);
    }
  };

  return (
    <div className="space-y-5" data-testid="exploration-journal-panel">
      {/* Top Personal Adventure Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <div className="rounded-xl bg-[#0d1422]/55 backdrop-blur-md border border-white/15 shadow-[0_8px_24px_rgba(0,0,0,0.35)] p-3">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Explorer Level
          </div>
          <div className="font-display text-xl font-black text-cyan-300 mt-0.5">
            Lv. {stats?.level || 1}
          </div>
        </div>
        <div className="rounded-xl bg-[#0d1422]/55 backdrop-blur-md border border-white/15 shadow-[0_8px_24px_rgba(0,0,0,0.35)] p-3">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Destinations Visited
          </div>
          <div className="font-display text-xl font-black text-emerald-300 mt-0.5">
            {Object.keys(visits).length} / 10
          </div>
        </div>
        <div className="rounded-xl bg-[#0d1422]/55 backdrop-blur-md border border-white/15 shadow-[0_8px_24px_rgba(0,0,0,0.35)] p-3">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Discovered
          </div>
          <div className="font-display text-xl font-black text-white mt-0.5">
            {stats?.discovered || 0}
          </div>
        </div>
        <div className="rounded-xl bg-[#0d1422]/55 backdrop-blur-md border border-white/15 shadow-[0_8px_24px_rgba(0,0,0,0.35)] p-3">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Caught
          </div>
          <div className="font-display text-xl font-black text-amber-300 mt-0.5">
            {stats?.caught || 0}
          </div>
        </div>
        <div className="rounded-xl bg-[#0d1422]/55 backdrop-blur-md border border-white/15 shadow-[0_8px_24px_rgba(0,0,0,0.35)] p-3">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Rare Finds
          </div>
          <div className="font-display text-xl font-black text-purple-300 mt-0.5">
            {stats?.rare || 0}
          </div>
        </div>
        <div className="rounded-xl bg-[#0d1422]/55 backdrop-blur-md border border-white/15 shadow-[0_8px_24px_rgba(0,0,0,0.35)] p-3">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Weathers Logged
          </div>
          <div className="font-display text-xl font-black text-sky-300 mt-0.5">
            {weatherExperienced.length}
          </div>
        </div>
      </div>

      {/* Weather & Seasons Experienced Strip */}
      <div className="rounded-2xl bg-[#0B1426]/85 border border-slate-700/70 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-black uppercase tracking-wider text-slate-400 mr-1">
            Seasons Logged:
          </span>
          {seasonsExperienced.length === 0 ? (
            <span className="text-xs text-slate-500">Explore a destination to log your first season.</span>
          ) : (
            seasonsExperienced.map((s) => (
              <span
                key={s}
                className="px-2.5 py-1 rounded-full text-xs font-bold bg-slate-900 border border-slate-700 text-slate-200"
              >
                {SEASON_META[s]?.icon} {SEASON_META[s]?.label || s}
              </span>
            ))
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {weatherExperienced.map((w) => (
            <span
              key={w}
              className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-sky-950/70 border border-sky-500/40 text-sky-200"
            >
              {WEATHER_META[w]?.icon} {WEATHER_META[w]?.label || w}
            </span>
          ))}
        </div>
      </div>

      {/* Exploration Milestones */}
      <section className="rounded-2xl bg-[#0B1426]/90 border border-slate-700/75 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Trophy className="w-4 h-4 text-amber-300" />
            <h3 className="font-display text-sm font-black uppercase tracking-wider text-white">
              Exploration Milestones
            </h3>
          </div>
          <span className="text-[11px] text-slate-400">
            {milestones.filter((m) => m.claimed).length} / {milestones.length} claimed
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {milestones.map((m) => {
            const pct = Math.min(100, Math.round((m.value / Math.max(1, m.target)) * 100));
            return (
              <div
                key={m.key}
                className={`rounded-xl border p-3 flex flex-col justify-between gap-2 ${
                  m.claimed
                    ? 'bg-emerald-950/25 border-emerald-500/35'
                    : m.reached
                      ? 'bg-amber-950/30 border-amber-400/65 shadow-[0_0_20px_rgba(251,191,36,0.12)]'
                      : 'bg-slate-950/60 border-slate-800'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-black text-white">{m.title}</div>
                    <div className="text-[11px] text-slate-400">
                      {m.value} / {m.target} {m.stat}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 text-[10px] font-mono-num font-bold text-amber-300">
                    <Coins className="w-3 h-3" />+{m.coins}
                  </div>
                </div>

                <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      m.claimed ? 'bg-emerald-400' : m.reached ? 'bg-amber-400' : 'bg-cyan-400'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>

                <div className="flex items-center justify-between pt-0.5">
                  <span className="text-[10px] font-bold text-cyan-300">+{m.xp} XP</span>
                  {m.claimed ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-black text-emerald-300 uppercase">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Claimed
                    </span>
                  ) : m.reached ? (
                    <button
                      type="button"
                      disabled={claimingKey === m.key}
                      onClick={() => handleClaim(m)}
                      className="px-2.5 py-1 rounded-lg bg-gradient-to-r from-amber-400 to-yellow-300 text-slate-950 text-[10px] font-black uppercase tracking-wider cursor-pointer disabled:opacity-50"
                    >
                      {claimingKey === m.key ? 'Claiming...' : 'Claim'}
                    </button>
                  ) : (
                    <span className="text-[10px] text-slate-500 font-semibold">In Progress</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Recent Adventure History */}
      <section className="rounded-2xl bg-[#0B1426]/90 border border-slate-700/75 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-cyan-300" />
            <h3 className="font-display text-sm font-black uppercase tracking-wider text-white">
              Adventure History
            </h3>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'all', label: 'All' },
              { id: 'caught', label: 'Catches' },
              { id: 'seen', label: 'Discoveries' },
              { id: 'rare', label: 'Rare' },
              { id: 'visit', label: 'Travels' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterKind(tab.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                  filterKind === tab.id
                    ? 'bg-cyan-500/25 border border-cyan-400/65 text-cyan-200'
                    : 'bg-slate-900/75 border border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {filteredJournal.length === 0 ? (
          <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-6 text-center text-xs text-slate-400">
            No journal entries yet for this filter. Choose a destination and start exploring!
          </div>
        ) : (
          <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
            {filteredJournal.map((entry, idx) => {
              const dest = entry.destination_id ? DESTINATION_MAP.get(entry.destination_id) : null;
              const rar = entry.rarity ? RARITY_META[entry.rarity] : null;
              return (
                <div
                  key={entry.id || `${entry.kind}-${entry.created_at}-${idx}`}
                  className="flex items-center justify-between gap-3 rounded-xl bg-slate-950/65 border border-slate-800/90 px-3.5 py-2.5"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-8 h-8 rounded-lg bg-slate-900 border border-slate-700 flex items-center justify-center shrink-0 text-sm">
                      {entry.kind === 'caught'
                        ? '🔴'
                        : entry.kind === 'seen'
                          ? '👁️'
                          : entry.kind === 'visit'
                            ? dest?.emoji || '🧭'
                            : '🏆'}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-black text-white truncate">
                          {entry.kind === 'visit'
                            ? `Visited ${dest?.name || entry.destination_id}`
                            : entry.kind === 'caught'
                              ? `Caught ${entry.display_name}`
                              : entry.kind === 'seen'
                                ? `Discovered ${entry.display_name}`
                                : entry.display_name || 'Reward Claimed'}
                        </span>
                        {entry.is_new && (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase bg-amber-400/20 border border-amber-400/55 text-amber-200">
                            NEW
                          </span>
                        )}
                        {rar && rar.isRare && (
                          <span
                            className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase border"
                            style={{
                              borderColor: `${rar.color}88`,
                              color: rar.color,
                              backgroundColor: `${rar.color}18`,
                            }}
                          >
                            {rar.short}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400 flex items-center gap-1.5 flex-wrap">
                        {dest && <span>{dest.name}</span>}
                        {entry.season && <span>· {SEASON_META[entry.season]?.icon} {SEASON_META[entry.season]?.label}</span>}
                        {entry.weather && <span>· {WEATHER_META[entry.weather]?.icon} {WEATHER_META[entry.weather]?.label}</span>}
                        {entry.time_slot && <span>· {TIME_META[entry.time_slot]?.icon} {TIME_META[entry.time_slot]?.label}</span>}
                      </div>
                    </div>
                  </div>
                  <div className="text-[10px] font-mono-num text-slate-500 shrink-0">
                    {formatRelativeDate(entry.created_at)}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
