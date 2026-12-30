import { ArrowRight, MousePointerClick } from 'lucide-react';

export default function InteractiveHighlight({ highlights = [], activeIndex = 0, onSelect }) {
  if (!Array.isArray(highlights) || highlights.length === 0) return null;

  return (
    <div className="space-y-2.5" data-testid="tutorial-interactive-highlights">
      <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-amber-300">
        <MousePointerClick className="w-3.5 h-3.5" />
        <span>TAP EACH HIGHLIGHTED CONTROL TO SEE WHAT IT DOES</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {highlights.map((item, idx) => {
          const selected = idx === activeIndex;
          return (
            <button
              key={item.label || idx}
              type="button"
              onClick={() => onSelect?.(idx)}
              className={`group rounded-xl border p-3 text-left transition-all cursor-pointer flex items-start gap-2.5 ${
                selected
                  ? 'bg-cyan-500/18 border-cyan-400 ring-1 ring-cyan-400/40 shadow-[0_0_18px_rgba(34,211,238,0.18)]'
                  : 'bg-[#08101E]/90 border-slate-800 hover:border-slate-600'
              }`}
            >
              <span
                className={`w-6 h-6 rounded-lg flex items-center justify-center font-mono-num text-xs font-black shrink-0 ${
                  selected
                    ? 'bg-amber-400 text-slate-950 animate-pulse'
                    : 'bg-slate-800 text-cyan-300'
                }`}
              >
                {idx + 1}
              </span>
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="text-xs font-black text-white flex items-center gap-1.5">
                  <span className="truncate">{item.label}</span>
                  <ArrowRight
                    className={`w-3 h-3 shrink-0 transition-transform ${
                      selected ? 'text-amber-300 translate-x-0.5' : 'text-slate-500'
                    }`}
                  />
                </div>
                <p className="text-[11px] text-slate-300 leading-snug">{item.detail}</p>
                {item.badge && (
                  <span className="inline-block mt-1 px-2 py-0.5 rounded bg-amber-400/15 border border-amber-400/40 text-[9px] font-black uppercase text-amber-200">
                    {item.badge}
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
