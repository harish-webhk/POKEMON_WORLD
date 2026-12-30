import { useMemo, useState } from 'react';
import { Dna, Sparkles, Zap } from 'lucide-react';
import { TYPE_STYLES } from '../../data/pokemonMeta.js';
import { MASTER_FUSION_BLUEPRINTS } from '../../fusion/masterFusionBlueprints.js';

interface MasterBlueprintsMatrixProps {
  activeHeadId?: number | null;
  activeBodyId?: number | null;
  disabled?: boolean;
  onLoadBlueprint: (headId: number, bodyId: number) => void;
}

const BATCH_TABS = [
  { id: 'all', label: 'All Blueprints (16)' },
  { id: 'Batch 01', label: 'Batch 01' },
  { id: 'Batch 02', label: 'Batch 02' },
  { id: 'Batch 03', label: 'Batch 03' },
  { id: 'Featured', label: 'Featured' },
];

const ACCENT_BORDERS: Record<string, string> = {
  emerald: 'border-emerald-400/55 hover:border-emerald-300 shadow-[0_0_24px_rgba(16,185,129,0.16)]',
  sky: 'border-sky-400/55 hover:border-sky-300 shadow-[0_0_24px_rgba(56,189,248,0.16)]',
  purple: 'border-purple-400/55 hover:border-purple-300 shadow-[0_0_24px_rgba(168,85,247,0.18)]',
  cyan: 'border-cyan-400/55 hover:border-cyan-300 shadow-[0_0_24px_rgba(34,211,238,0.16)]',
  amber: 'border-amber-400/55 hover:border-amber-300 shadow-[0_0_24px_rgba(251,191,36,0.16)]',
  indigo: 'border-indigo-400/55 hover:border-indigo-300 shadow-[0_0_24px_rgba(129,140,248,0.16)]',
  slate: 'border-slate-400/55 hover:border-slate-300 shadow-[0_0_22px_rgba(148,163,184,0.14)]',
  teal: 'border-teal-400/55 hover:border-teal-300 shadow-[0_0_24px_rgba(45,212,191,0.16)]',
  rose: 'border-rose-400/55 hover:border-rose-300 shadow-[0_0_24px_rgba(244,63,94,0.18)]',
};

export default function MasterBlueprintsMatrix({
  activeHeadId = null,
  activeBodyId = null,
  disabled = false,
  onLoadBlueprint,
}: MasterBlueprintsMatrixProps) {
  const [batch, setBatch] = useState<string>('all');

  const items = useMemo(() => {
    if (batch === 'all') return MASTER_FUSION_BLUEPRINTS;
    return MASTER_FUSION_BLUEPRINTS.filter((bp) => bp.batch === batch);
  }, [batch]);

  return (
    <section
      aria-label="Master Fusion Blueprints Matrix"
      className="fusion-hud-panel rounded-xl p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/90 pb-3.5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/55 text-[10px] font-black uppercase tracking-widest text-emerald-200">
              <Sparkles className="w-3 h-3 text-emerald-300" />
              MASTER BLUEPRINTS APPROVED
            </span>
            <span className="text-[10px] font-mono-num font-bold text-cyan-300">
              {MASTER_FUSION_BLUEPRINTS.length}/{MASTER_FUSION_BLUEPRINTS.length} VALIDATED
            </span>
          </div>
          <h2 className="font-display text-base sm:text-lg font-black uppercase tracking-wide text-white mt-1.5">
            Reference Fusion Matrix // Full-Anatomy Master Specimens
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Click any validated specimen below to load both parent genomes into Dock A &amp; Dock B and splice immediately.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {BATCH_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setBatch(tab.id)}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold border transition-all cursor-pointer ${
                batch === tab.id
                  ? 'bg-cyan-500/20 border-cyan-400 text-cyan-100 shadow-[0_0_12px_rgba(34,211,238,0.25)]'
                  : 'bg-slate-900/90 border-slate-800 text-slate-400 hover:text-white hover:border-slate-600'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-3.5">
        {items.map((bp) => {
          const isActivePair =
            activeHeadId &&
            activeBodyId &&
            ((activeHeadId === bp.headId && activeBodyId === bp.bodyId) ||
              (activeHeadId === bp.bodyId && activeBodyId === bp.headId));
          const borderClass = ACCENT_BORDERS[bp.accent] || ACCENT_BORDERS.cyan;

          return (
            <button
              key={bp.id}
              type="button"
              disabled={disabled}
              onClick={() => onLoadBlueprint(bp.headId, bp.bodyId)}
              className={`group text-left rounded-xl border bg-[#0B1222]/95 p-2.5 flex flex-col justify-between gap-2 transition-all hover:-translate-y-0.5 cursor-pointer disabled:opacity-55 ${borderClass} ${
                isActivePair ? 'ring-2 ring-emerald-400/80' : ''
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-1 text-[9px] font-bold uppercase tracking-wider text-slate-400">
                  <span className="truncate">
                    {bp.headName} × {bp.bodyName}
                  </span>
                  <span className="font-mono-num text-cyan-300 shrink-0">{bp.batch}</span>
                </div>
                <div className="flex items-baseline justify-between gap-1">
                  <span className="font-display text-sm font-black uppercase tracking-wide text-white group-hover:text-cyan-200 transition-colors truncate">
                    → {bp.fusedName}
                  </span>
                  <span className="font-mono-num text-[10px] text-slate-500 shrink-0">
                    {bp.dexPair}
                  </span>
                </div>
                <div className="flex items-center gap-1 flex-wrap">
                  {bp.types.map((t) => {
                    const st = TYPE_STYLES[t] || TYPE_STYLES.normal;
                    return (
                      <span
                        key={t}
                        className={`px-1.5 py-0.5 rounded text-[8px] font-black uppercase border ${st.bg} ${st.text} ${st.border}`}
                      >
                        {st.label}
                      </span>
                    );
                  })}
                </div>
              </div>

              <div className="relative w-full aspect-[4/4.3] rounded-lg overflow-hidden border border-slate-800 bg-slate-950">
                <img
                  src={bp.artworkUrl}
                  alt={`${bp.fusedName} (${bp.headName} × ${bp.bodyName})`}
                  loading="lazy"
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-slate-950/90 to-transparent pointer-events-none"
                />
                <span className="absolute bottom-1.5 right-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-950/85 border border-emerald-400/50 text-[9px] font-black uppercase text-emerald-200">
                  <Zap className="w-2.5 h-2.5 text-amber-300" />
                  Splice
                </span>
              </div>

              <div className="space-y-0.5 pt-0.5 border-t border-slate-800/80">
                <div className="flex items-center gap-1 text-[8px] font-black uppercase tracking-wider text-emerald-300">
                  <Dna className="w-2.5 h-2.5 shrink-0" />
                  <span>SYNC 100% OPTIMAL</span>
                </div>
                <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400 line-clamp-2 leading-tight">
                  {bp.anatomy}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
