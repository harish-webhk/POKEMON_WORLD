import { STAT_CONFIG } from '../data/pokemonMeta.js';

export default function TeamStatDistributionChart({ analysis }) {
  if (!analysis) return null;

  const { statsSummary, teamSize } = analysis;
  const { totals, averages, attackBalanceLabel, speedDistribution } = statsSummary;

  const totalAtk = totals.attack + totals.special_attack;
  const physPct = totalAtk > 0 ? Math.round((totals.attack / totalAtk) * 100) : 50;
  const specPct = totalAtk > 0 ? 100 - physPct : 50;

  return (
    <div className="space-y-5">
      {/* Average & Total Stat Bars */}
      <div className="space-y-2.5">
        {STAT_CONFIG.map(({ key, label }) => {
          const avg = averages[key] ?? 0;
          const tot = totals[key] ?? 0;
          const pct = Math.min(100, Math.round((avg / 150) * 100));
          return (
            <div
              key={key}
              className="grid grid-cols-[76px_110px_1fr] items-center gap-3 text-xs"
            >
              <span className="font-medium text-slate-300">{label}</span>
              <span className="font-mono-num text-right text-slate-200">
                <strong>{avg}</strong>{' '}
                <span className="text-slate-500">({tot})</span>
              </span>
              <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-sky-400 transition-all duration-300"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })}

        <div className="pt-2 border-t border-slate-800 flex items-center justify-between text-xs">
          <span className="text-slate-400 font-semibold uppercase tracking-wider">
            Team Total / Average BST
          </span>
          <span className="font-mono-num font-bold text-amber-300">
            {totals.base_stat_total} Total · {averages.base_stat_total} Avg
          </span>
        </div>
      </div>

      {/* Physical vs Special Balance */}
      <div className="rounded-xl bg-[#0B0F17] border border-slate-800 p-4 space-y-2.5 text-xs">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-slate-200">
            Physical vs Special Attacking Balance
          </span>
          <span className="px-2 py-0.5 rounded bg-slate-800 text-amber-300 font-semibold">
            {attackBalanceLabel}
          </span>
        </div>
        <div className="h-2.5 rounded-full bg-slate-800 overflow-hidden flex">
          <div
            className="h-full bg-orange-400"
            style={{ width: `${physPct}%` }}
            title={`Physical Attack: ${totals.attack}`}
          />
          <div
            className="h-full bg-sky-400"
            style={{ width: `${specPct}%` }}
            title={`Special Attack: ${totals.special_attack}`}
          />
        </div>
        <div className="flex justify-between font-mono-num text-[11px] text-slate-400">
          <span>Physical Atk: {totals.attack} ({physPct}%)</span>
          <span>Special Atk: {totals.special_attack} ({specPct}%)</span>
        </div>
      </div>

      {/* Team Speed Ladder */}
      <div className="rounded-xl bg-[#0B0F17] border border-slate-800 p-4 space-y-3 text-xs">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-slate-200">
            Speed Distribution ({teamSize} Pokémon)
          </span>
          <span className="font-mono-num text-slate-400">
            Avg Speed: <strong className="text-slate-100">{speedDistribution.averageSpeed}</strong>
          </span>
        </div>

        {speedDistribution.ladder.length === 0 ? (
          <p className="text-slate-500">No speed data yet.</p>
        ) : (
          <div className="space-y-2">
            {speedDistribution.ladder.map((item) => (
              <div
                key={item.pokemonId}
                className="grid grid-cols-[130px_40px_1fr] items-center gap-2.5"
              >
                <span className="truncate text-slate-200 font-medium">
                  {item.displayName}
                </span>
                <span className="font-mono-num text-right font-bold text-amber-300">
                  {item.speed}
                </span>
                <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-amber-400"
                    style={{ width: `${Math.min(100, Math.round((item.speed / 160) * 100))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
