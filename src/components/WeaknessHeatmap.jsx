import { ShieldAlert, ShieldCheck } from 'lucide-react';
import { TypeBadge } from './PokemonTypes.jsx';

function cellTone(count, variant) {
  if (!count) return 'text-slate-600';
  if (variant === 'danger') {
    return count >= 2
      ? 'bg-rose-500/25 text-rose-200 font-bold border border-rose-500/40'
      : 'bg-rose-500/10 text-rose-300 font-semibold';
  }
  if (variant === 'resist') {
    return count >= 2
      ? 'bg-emerald-500/20 text-emerald-200 font-bold border border-emerald-500/35'
      : 'bg-emerald-500/10 text-emerald-300 font-semibold';
  }
  if (variant === 'immune') {
    return 'bg-sky-500/20 text-sky-200 font-bold border border-sky-500/35';
  }
  return 'text-slate-300';
}

export default function WeaknessHeatmap({ analysis }) {
  if (!analysis) return null;

  const {
    defensiveList = [],
    dangerousWeaknesses = [],
    strongDefensiveTypes = [],
  } = analysis;

  return (
    <div className="space-y-4">
      {/* Highlights */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <div className="rounded-xl bg-[#0B0F17] border border-rose-500/25 p-3.5 space-y-2">
          <div className="inline-flex items-center gap-1.5 font-bold uppercase tracking-wider text-rose-300">
            <ShieldAlert className="w-3.5 h-3.5" />
            Most Dangerous Shared Weaknesses
          </div>
          {dangerousWeaknesses.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {dangerousWeaknesses.map((w) => (
                <span
                  key={w.type}
                  title={w.weakMembers.map((m) => `${m.name} (${m.multiplier}×)`).join(', ')}
                  className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-200"
                >
                  <TypeBadge type={w.type} size="sm" />
                  <span className="font-mono-num text-[11px]">
                    {w.totalWeak} weak{w.x4 > 0 ? ` (${w.x4}×4)` : ''}
                  </span>
                </span>
              ))}
            </div>
          ) : (
            <p className="text-slate-500">
              No severe shared weaknesses detected for this roster.
            </p>
          )}
        </div>

        <div className="rounded-xl bg-[#0B0F17] border border-emerald-500/25 p-3.5 space-y-2">
          <div className="inline-flex items-center gap-1.5 font-bold uppercase tracking-wider text-emerald-300">
            <ShieldCheck className="w-3.5 h-3.5" />
            Strong Defensive Coverage
          </div>
          {strongDefensiveTypes.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {strongDefensiveTypes.map((r) => (
                <span
                  key={r.type}
                  className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-200"
                >
                  <TypeBadge type={r.type} size="sm" />
                  <span className="font-mono-num text-[11px]">
                    {r.totalResist} resist{r.x0 > 0 ? ` (${r.x0} imm.)` : ''}
                  </span>
                </span>
              ))}
            </div>
          ) : (
            <p className="text-slate-500">
              Add Pokémon with complementary resistances or immunities.
            </p>
          )}
        </div>
      </div>

      {/* 18-Type Multiplier Breakdown Table */}
      <div className="rounded-xl border border-slate-800 bg-[#0B0F17] overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
            <tr>
              <th className="py-2.5 px-3">Attacking Type</th>
              <th className="py-2.5 px-2 text-center">4×</th>
              <th className="py-2.5 px-2 text-center">2×</th>
              <th className="py-2.5 px-2 text-center">1×</th>
              <th className="py-2.5 px-2 text-center">0.5×</th>
              <th className="py-2.5 px-2 text-center">0.25×</th>
              <th className="py-2.5 px-2 text-center">0×</th>
              <th className="py-2.5 px-3 text-right">Net</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {defensiveList.map((row) => (
              <tr key={row.type} className="hover:bg-slate-900/50">
                <td className="py-2 px-3">
                  <TypeBadge type={row.type} size="sm" />
                </td>
                <td className="py-2 px-2 text-center font-mono-num">
                  <span className={`inline-block min-w-[26px] px-1.5 py-0.5 rounded ${cellTone(row.x4, 'danger')}`}>
                    {row.x4}
                  </span>
                </td>
                <td className="py-2 px-2 text-center font-mono-num">
                  <span className={`inline-block min-w-[26px] px-1.5 py-0.5 rounded ${cellTone(row.x2, 'danger')}`}>
                    {row.x2}
                  </span>
                </td>
                <td className="py-2 px-2 text-center font-mono-num text-slate-400">
                  {row.x1}
                </td>
                <td className="py-2 px-2 text-center font-mono-num">
                  <span className={`inline-block min-w-[26px] px-1.5 py-0.5 rounded ${cellTone(row.x0_5, 'resist')}`}>
                    {row.x0_5}
                  </span>
                </td>
                <td className="py-2 px-2 text-center font-mono-num">
                  <span className={`inline-block min-w-[26px] px-1.5 py-0.5 rounded ${cellTone(row.x0_25, 'resist')}`}>
                    {row.x0_25}
                  </span>
                </td>
                <td className="py-2 px-2 text-center font-mono-num">
                  <span className={`inline-block min-w-[26px] px-1.5 py-0.5 rounded ${cellTone(row.x0, 'immune')}`}>
                    {row.x0}
                  </span>
                </td>
                <td
                  className={`py-2 px-3 text-right font-mono-num font-bold ${
                    row.netBalance > 0
                      ? 'text-emerald-300'
                      : row.netBalance < 0
                        ? 'text-rose-300'
                        : 'text-slate-400'
                  }`}
                >
                  {row.netBalance > 0 ? `+${row.netBalance}` : row.netBalance}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
