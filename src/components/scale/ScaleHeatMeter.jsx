import { Flame } from 'lucide-react';

function getHeatStatusLabel(score) {
  if (score >= 100) return { label: 'EXACT MATCH!', textClass: 'text-emerald-300', pillClass: 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200' };
  if (score >= 85) return { label: 'BLAZING HOT', textClass: 'text-rose-300', pillClass: 'bg-rose-500/20 border-rose-400/50 text-rose-200' };
  if (score >= 65) return { label: 'WARM TRAIL', textClass: 'text-orange-300', pillClass: 'bg-orange-500/20 border-orange-400/50 text-orange-200' };
  if (score >= 40) return { label: 'LUKEWARM', textClass: 'text-amber-300', pillClass: 'bg-amber-500/20 border-amber-400/50 text-amber-200' };
  if (score > 0) return { label: 'COLD TRAIL', textClass: 'text-cyan-300', pillClass: 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200' };
  return { label: 'NO GUESSES YET', textClass: 'text-slate-400', pillClass: 'bg-slate-800 border-slate-700 text-slate-300' };
}

/**
 * Large central 0–100 Heat Meter matching the reference Anime Scale flow,
 * adapted to Pokémon Draft Arena's dark gaming UI.
 */
export default function ScaleHeatMeter({ bestHeat = 0, lastHeat = null }) {
  const clamped = Math.max(0, Math.min(100, Math.round(Number(bestHeat) || 0)));
  const status = getHeatStatusLabel(clamped);

  return (
    <div
      aria-label={`Best Heat ${clamped} out of 100`}
      className="rounded-2xl bg-[#0d1422]/60 backdrop-blur-md border border-white/15 px-4 sm:px-5 py-3 shadow-[0_8px_32px_rgba(0,0,0,0.45)] space-y-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-orange-500/25 to-rose-500/25 border border-orange-400/40 flex items-center justify-center shrink-0">
            <Flame className={`w-6 h-6 ${clamped >= 70 ? 'text-rose-400 animate-pulse' : 'text-amber-300'}`} />
          </div>
          <div>
            <div className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">
              BEST HEAT
            </div>
            <div className="flex items-baseline gap-2.5">
              <span className={`font-mono-num text-3xl sm:text-4xl font-black leading-none ${status.textClass}`}>
                {clamped}
              </span>
              <span className="text-[11px] font-bold text-slate-400">/ 100</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {lastHeat !== null && lastHeat !== undefined && (
            <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 font-mono-num text-[11px] font-bold text-slate-200">
              Last Guess: <strong className="text-amber-300">{lastHeat}</strong>
            </span>
          )}
          <span className={`px-2.5 py-1 rounded-full border text-[10px] font-black uppercase tracking-wider ${status.pillClass}`}>
            {status.label}
          </span>
        </div>
      </div>

      {/* Gradient Heat Track */}
      <div className="relative pt-1 pb-1">
        <div className="relative h-3.5 w-full rounded-full bg-slate-950 border border-slate-800 overflow-hidden shadow-inner">
          <div
            className="absolute inset-0 opacity-90"
            style={{
              background:
                'linear-gradient(90deg, #06b6d4 0%, #eab308 38%, #f97316 68%, #ef4444 88%, #22c55e 100%)',
            }}
          />
          {/* Unreached dimmed overlay */}
          <div
            className="absolute inset-y-0 right-0 bg-slate-950/75 transition-all duration-500 ease-out"
            style={{ width: `${100 - clamped}%` }}
          />
        </div>

        {/* Glowing Marker Pin */}
        <div
          style={{ left: `${clamped}%` }}
          className="absolute top-0 -translate-x-1/2 transition-all duration-500 ease-out pointer-events-none"
        >
          <div className="w-4 h-5 rounded-md bg-white border-2 border-slate-950 shadow-[0_0_12px_rgba(255,255,255,0.85)]" />
        </div>
      </div>

      <div className="flex items-center justify-between text-[10px] font-semibold text-slate-400">
        <span>0 · Cold</span>
        <span className="text-center text-slate-300">
          The higher, the closer. <strong className="text-emerald-300">100</strong> means you found them.
        </span>
        <span>100 · Exact</span>
      </div>
    </div>
  );
}
