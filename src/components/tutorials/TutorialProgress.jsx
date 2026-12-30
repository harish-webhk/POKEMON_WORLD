import { Check } from 'lucide-react';

export default function TutorialProgress({ steps = [], currentStep = 0, onSelectStep }) {
  const total = steps.length || 1;
  const pct = Math.round(((currentStep + 1) / total) * 100);

  return (
    <div className="space-y-2.5" aria-label="Tutorial progress">
      <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-[0.18em]">
        <span className="text-cyan-300">
          STEP {currentStep + 1} OF {total} · {steps[currentStep]?.shortLabel || 'GUIDE'}
        </span>
        <span className="font-mono-num text-amber-300">{pct}%</span>
      </div>

      <div className="h-1.5 w-full rounded-full bg-slate-900 border border-slate-800 overflow-hidden">
        <div
          className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-sky-400 to-amber-400 transition-all duration-300"
          style={{ width: `${pct}%` }}
        />
      </div>

      <div className="grid grid-cols-6 gap-1.5">
        {steps.map((step, idx) => {
          const isCurrent = idx === currentStep;
          const isDone = idx < currentStep;
          return (
            <button
              key={step.id || idx}
              type="button"
              onClick={() => onSelectStep?.(idx)}
              className={`rounded-lg border px-1.5 py-1 flex items-center justify-center gap-1 text-[9px] sm:text-[10px] font-black uppercase transition-all cursor-pointer ${
                isCurrent
                  ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200 shadow-[0_0_12px_rgba(34,211,238,0.28)]'
                  : isDone
                    ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-300'
                    : 'bg-[#08101E] border-slate-800 text-slate-500 hover:text-slate-300'
              }`}
            >
              {isDone ? (
                <Check className="w-3 h-3 shrink-0" />
              ) : (
                <span className="font-mono-num">{idx + 1}</span>
              )}
              <span className="hidden md:inline truncate">{step.shortLabel}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
