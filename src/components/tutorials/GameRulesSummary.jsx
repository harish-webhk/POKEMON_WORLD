import { AlertTriangle, Coins, Target, Trophy } from 'lucide-react';

export default function GameRulesSummary({ summary }) {
  if (!summary) return null;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" data-testid="tutorial-rules-summary">
      <div className="rounded-xl border border-cyan-400/40 bg-cyan-950/25 p-3.5 space-y-1">
        <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-cyan-300">
          <Target className="w-3.5 h-3.5" />
          Main Goal
        </div>
        <p className="text-xs text-slate-200 leading-relaxed">{summary.objective}</p>
      </div>

      <div className="rounded-xl border border-amber-400/40 bg-amber-950/25 p-3.5 space-y-1">
        <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-amber-300">
          <Trophy className="w-3.5 h-3.5" />
          How You Win
        </div>
        <p className="text-xs text-slate-200 leading-relaxed">{summary.winCondition}</p>
      </div>

      <div className="rounded-xl border border-emerald-400/40 bg-emerald-950/25 p-3.5 space-y-1">
        <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-emerald-300">
          <Coins className="w-3.5 h-3.5" />
          Real Rewards
        </div>
        <p className="text-xs text-slate-200 leading-relaxed">{summary.rewards}</p>
      </div>

      <div className="rounded-xl border border-rose-400/40 bg-rose-950/25 p-3.5 space-y-1">
        <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-rose-300">
          <AlertTriangle className="w-3.5 h-3.5" />
          Mistakes to Avoid
        </div>
        <p className="text-xs text-slate-200 leading-relaxed">{summary.avoidMistake}</p>
      </div>
    </div>
  );
}
