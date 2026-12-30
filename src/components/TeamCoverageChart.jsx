import { AlertTriangle, Crosshair } from 'lucide-react';
import { TypeBadge } from './PokemonTypes.jsx';

export default function TeamCoverageChart({ analysis }) {
  if (!analysis) return null;

  const { offensiveCoverage, teamSize } = analysis;
  const {
    list = [],
    stabCoveredTypes = [],
    movepoolCoveredTypes = [],
    missingMovepoolCoverage = [],
    missingStabCoverage = [],
  } = offensiveCoverage;

  const maxHits = Math.max(1, teamSize);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
        <div className="rounded-xl bg-[#0B0F17] border border-slate-800 p-3.5 space-y-1.5">
          <div className="inline-flex items-center gap-1.5 font-bold uppercase tracking-wider text-amber-300">
            <Crosshair className="w-3.5 h-3.5" />
            Super-Effective Reach
          </div>
          <div className="text-slate-300">
            STAB Coverage:{' '}
            <strong className="font-mono-num text-slate-100">
              {stabCoveredTypes.length} / 18
            </strong>{' '}
            types
          </div>
          <div className="text-slate-300">
            Full Movepool Coverage:{' '}
            <strong className="font-mono-num text-emerald-300">
              {movepoolCoveredTypes.length} / 18
            </strong>{' '}
            types
          </div>
        </div>

        <div className="rounded-xl bg-[#0B0F17] border border-amber-500/25 p-3.5 space-y-2">
          <div className="inline-flex items-center gap-1.5 font-bold uppercase tracking-wider text-amber-300">
            <AlertTriangle className="w-3.5 h-3.5" />
            Missing Offensive Coverage
          </div>
          {missingMovepoolCoverage.length > 0 ? (
            <div className="flex flex-wrap gap-1">
              {missingMovepoolCoverage.map((t) => (
                <TypeBadge key={t} type={t} size="sm" />
              ))}
            </div>
          ) : missingStabCoverage.length > 0 ? (
            <div className="space-y-1">
              <div className="text-[11px] text-slate-400">
                Covered via non-STAB moves; missing STAB against:
              </div>
              <div className="flex flex-wrap gap-1">
                {missingStabCoverage.map((t) => (
                  <TypeBadge key={t} type={t} size="sm" />
                ))}
              </div>
            </div>
          ) : (
            <p className="text-emerald-300 font-medium">
              Full 18/18 STAB & movepool super-effective coverage achieved.
            </p>
          )}
        </div>
      </div>

      {/* 18-Type Coverage Bar Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {list.map((item) => {
          const stabPct = Math.round((item.stabHitCount / maxHits) * 100);
          const movePct = Math.round((item.movepoolHitCount / maxHits) * 100);
          return (
            <div
              key={item.type}
              className="rounded-xl bg-[#0B0F17] border border-slate-800 p-3 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <TypeBadge type={item.type} size="sm" />
                <span className="font-mono-num text-[11px] text-slate-300">
                  STAB {item.stabHitCount} · Moves {item.movepoolHitCount}
                </span>
              </div>
              <div className="space-y-1">
                <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-emerald-400 rounded-full"
                    style={{ width: `${movePct}%` }}
                  />
                </div>
                <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-amber-400 rounded-full"
                    style={{ width: `${stabPct}%` }}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
