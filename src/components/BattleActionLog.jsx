import { Activity, Gauge, ShieldAlert, Zap } from 'lucide-react';

function effectivenessBadge(eff) {
  if (eff === undefined || eff === null) return null;
  if (eff === 0) {
    return (
      <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-mono-num text-[10px] font-bold">
        0× Immune
      </span>
    );
  }
  if (eff >= 4) {
    return (
      <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 font-mono-num text-[10px] font-bold">
        4× Super Effective
      </span>
    );
  }
  if (eff >= 2) {
    return (
      <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-mono-num text-[10px] font-bold">
        2× Super Effective
      </span>
    );
  }
  if (eff < 1) {
    return (
      <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 font-mono-num text-[10px] font-bold">
        {eff}× Resisted
      </span>
    );
  }
  return null;
}

function formatDamageBreakdown(breakdown) {
  if (!breakdown || typeof breakdown !== 'object') return null;
  const parts = [];
  if (breakdown.base != null) parts.push(`Base ${Math.round(Number(breakdown.base))}`);
  if (breakdown.stab != null && Number(breakdown.stab) !== 1) parts.push(`STAB ${breakdown.stab}×`);
  if (breakdown.typeMult != null) parts.push(`Type ${breakdown.typeMult}×`);
  if (breakdown.abilityMult != null && Number(breakdown.abilityMult) !== 1) {
    parts.push(`Abil ${breakdown.abilityMult}×`);
  }
  if (breakdown.statusMult != null && Number(breakdown.statusMult) !== 1) {
    parts.push(`Status ${breakdown.statusMult}×`);
  }
  if (breakdown.screenMult != null && Number(breakdown.screenMult) !== 1) {
    parts.push(`Screen ${breakdown.screenMult}×`);
  }
  if (breakdown.crit != null && Number(breakdown.crit) > 1) {
    parts.push(`Crit ${breakdown.crit}×`);
  }
  if (breakdown.roll != null) parts.push(`Roll ${Number(breakdown.roll).toFixed(2)}`);
  if (breakdown.finalDamage != null) parts.push(`= ${breakdown.finalDamage}`);
  return parts.length > 0 ? parts.join(' · ') : null;
}

export default function BattleActionLog({
  currentEvent = null,
  events = [],
}) {
  const recentLogs = events.slice().reverse().slice(0, 60);
  const currentBreakdown = formatDamageBreakdown(
    currentEvent?.damage_breakdown || currentEvent?.damageBreakdown
  );

  return (
    <section className="rounded-2xl bg-[#111827]/95 border border-slate-800 p-4 space-y-3">
      {/* Highlighted Current Action */}
      <div className="rounded-xl bg-[#0B0F17] border border-slate-800 p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Activity className="w-4 h-4 text-amber-300 shrink-0" />
          <div className="min-w-0 space-y-0.5">
            <p className="text-xs sm:text-sm font-semibold text-slate-100">
              {currentEvent?.message || 'Preparing 6v6 battle stage...'}
            </p>
            {currentBreakdown && (
              <p className="font-mono-num text-[10px] text-cyan-300/85 truncate">
                {currentBreakdown}
                {(currentEvent?.ohko_flagged || currentEvent?.damage_breakdown?.ohkoFlagged) && ' · OHKO Guard'}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 text-[11px]">
          {currentEvent?.speedInfo && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 border border-slate-800 font-mono-num text-slate-300">
              <Gauge className="w-3 h-3 text-sky-300" />
              Spe {currentEvent.speedInfo.actorSpeed} vs {currentEvent.speedInfo.targetSpeed}
              {currentEvent.speedInfo.priority !== 0 &&
                ` · Prio ${currentEvent.speedInfo.priority > 0 ? `+${currentEvent.speedInfo.priority}` : currentEvent.speedInfo.priority}`}
            </span>
          )}
          {(currentEvent?.isCrit || currentEvent?.is_crit) && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/20 border border-rose-400/40 text-rose-200 font-bold">
              <Zap className="w-3 h-3" />
              CRIT
            </span>
          )}
          {effectivenessBadge(currentEvent?.effectiveness)}
        </div>
      </div>

      {/* Scrollable Chronological Log */}
      <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
        {recentLogs.length === 0 ? (
          <div className="text-xs text-slate-500 py-3 text-center">
            Battle events will stream here round by round.
          </div>
        ) : (
          recentLogs.map((evt) => {
            const isCurrent = currentEvent?.id === evt.id;
            const evtRound = evt.round_number ?? evt.turn ?? 0;
            const isFaintEvt = evt.event_type === 'faint' || evt.type === 'faint';
            const breakdownObj = evt.damage_breakdown || evt.damageBreakdown || null;
            const breakdownText = formatDamageBreakdown(breakdownObj);
            const isOhkoGuarded = Boolean(evt.ohko_flagged || breakdownObj?.ohkoFlagged);

            return (
              <div
                key={evt.id}
                className={`rounded-lg px-3 py-1.5 text-xs space-y-0.5 border ${
                  isCurrent
                    ? 'bg-amber-400/10 border-amber-400/35 text-slate-100'
                    : 'bg-[#0B0F17]/70 border-slate-800/70 text-slate-300'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono-num text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-900 text-amber-300 shrink-0">
                      R{evtRound}
                    </span>
                    {isFaintEvt && (
                      <ShieldAlert className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                    )}
                    <span className="truncate">{evt.message}</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {evt.damage > 0 && (
                      <span className="font-mono-num text-[10px] font-bold text-rose-300">
                        -{evt.damage} HP
                      </span>
                    )}
                    {isOhkoGuarded && (
                      <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-400/30 font-mono-num text-[9px] font-bold">
                        OHKO Guard
                      </span>
                    )}
                    {effectivenessBadge(evt.effectiveness)}
                  </div>
                </div>
                {breakdownText && (
                  <div className="font-mono-num text-[10px] text-slate-400 pl-7 truncate">
                    {breakdownText}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
