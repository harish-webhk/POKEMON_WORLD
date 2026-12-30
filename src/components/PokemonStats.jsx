import { STAT_CONFIG } from '../data/pokemonMeta.js';

const STAT_BAR_ACCENTS = {
  hp: 'from-emerald-400 to-teal-400 shadow-[0_0_8px_rgba(52,211,153,0.4)]',
  attack: 'from-amber-400 to-orange-400 shadow-[0_0_8px_rgba(251,191,36,0.38)]',
  defense: 'from-cyan-400 to-sky-400 shadow-[0_0_8px_rgba(32,230,240,0.4)]',
  special_attack: 'from-violet-400 to-fuchsia-400 shadow-[0_0_8px_rgba(167,139,250,0.38)]',
  special_defense: 'from-indigo-400 to-violet-400 shadow-[0_0_8px_rgba(129,140,248,0.38)]',
  speed: 'from-rose-400 to-orange-400 shadow-[0_0_8px_rgba(251,113,133,0.38)]',
};

function getStatBarColor(value) {
  if (value >= 130) return 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.45)]';
  if (value >= 100) return 'bg-[#20E6F0] shadow-[0_0_8px_rgba(32,230,240,0.45)]';
  if (value >= 75) return 'bg-violet-400';
  if (value >= 50) return 'bg-amber-400';
  return 'bg-rose-400';
}

export default function PokemonStats({ stats, compact = false }) {
  if (!stats) return null;

  const summedStats =
    Number(stats.hp || 0) +
    Number(stats.attack || 0) +
    Number(stats.defense || 0) +
    Number(stats.special_attack || 0) +
    Number(stats.special_defense || 0) +
    Number(stats.speed || 0);
  const bst = summedStats > 0 ? summedStats : Number(stats.base_stat_total ?? 0);

  if (compact) {
    return (
      <div className="grid grid-cols-6 gap-1.5 text-center">
        {STAT_CONFIG.map(({ key, short }) => {
          const val = Number(stats[key] ?? 0);
          const pct = Math.max(8, Math.min(100, Math.round((val / 180) * 100)));
          return (
            <div key={key} className="space-y-1">
              <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                {short}
              </div>
              <div className="h-1.5 w-full rounded-full bg-slate-800/95 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${getStatBarColor(val)}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
              <div className="font-mono-num text-[11px] font-bold text-slate-100 leading-none">
                {val}
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {STAT_CONFIG.map(({ key, label }) => {
        const value = Number(stats[key] ?? 0);
        const widthPct = Math.max(3, Math.min(100, Math.round((value / 255) * 100)));
        const barGradient = STAT_BAR_ACCENTS[key] || 'from-cyan-400 to-sky-400';
        return (
          <div key={key} className="grid grid-cols-[78px_40px_1fr] items-center gap-3">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              {label}
            </span>
            <span className="font-mono-num text-sm font-black text-slate-100 text-right">
              {value}
            </span>
            <div className="h-2.5 rounded-full bg-slate-900/95 border border-slate-800/80 overflow-hidden p-[1px]">
              <div
                className={`h-full rounded-full bg-gradient-to-r transition-all duration-500 ${barGradient}`}
                style={{ width: `${widthPct}%` }}
              />
            </div>
          </div>
        );
      })}
      <div className="pt-2.5 mt-2 border-t border-slate-800/90 flex items-center justify-between">
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
          Base Stat Total
        </span>
        <span className="font-mono-num text-sm font-black px-2.5 py-0.5 rounded-md bg-amber-400/15 border border-amber-400/40 text-amber-300">
          {bst}
        </span>
      </div>
    </div>
  );
}
