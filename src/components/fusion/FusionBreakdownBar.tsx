import { Sparkles } from 'lucide-react';
import { TYPE_STYLES } from '../../data/pokemonMeta.js';

interface FusionBreakdownBarProps {
  phase: 'idle' | 'partial' | 'loaded' | 'splicing' | 'completed';
  fusion: any | null;
}

const BREAKDOWN_STATS = [
  { key: 'hp', label: 'HP' },
  { key: 'attack', label: 'ATK' },
  { key: 'defense', label: 'DEF' },
  { key: 'special_attack', label: 'SP. ATK' },
  { key: 'special_defense', label: 'SP. DEF' },
  { key: 'speed', label: 'SPEED' },
];

export default function FusionBreakdownBar({ phase, fusion }: FusionBreakdownBarProps) {
  const isEmpty = phase === 'idle' || phase === 'partial' || !fusion;
  const isCompleted = phase === 'completed' && Boolean(fusion);
  const movesToShow = isCompleted
    ? fusion?.completedMoves || fusion?.selectedMoves || []
    : fusion?.selectedMoves || [];

  return (
    <section
      aria-label="Fusion Breakdown and Combat Profile"
      className={`fusion-hud-panel relative rounded-xl p-4 transition-all ${
        isCompleted
          ? '!border-purple-400/70 shadow-[0_0_32px_rgba(168,85,247,0.28)]'
          : ''
      }`}
    >
      {/* Metallic Corner Tech Accents */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-0 w-3 h-3 border-t-2 border-l-2 border-cyan-400/70 rounded-tl-xl"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-0 right-0 w-3 h-3 border-t-2 border-r-2 border-cyan-400/70 rounded-tr-xl"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 left-0 w-3 h-3 border-b-2 border-l-2 border-purple-400/70 rounded-bl-xl"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 right-0 w-3 h-3 border-b-2 border-r-2 border-cyan-400/70 rounded-br-xl"
      />

      <div className="flex flex-wrap items-center justify-between gap-2 mb-3 pb-2 border-b border-slate-800/90">
        <div className="flex items-center gap-2">
          <span className="w-1.5 h-4 rounded-full bg-gradient-to-b from-purple-400 to-cyan-400" />
          <h3 className="font-display text-sm font-black tracking-tight text-white">
            Fusion Breakdown &amp; Combat Profile
          </h3>
          {isCompleted && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/50 text-[10px] font-black uppercase tracking-wider text-amber-200">
              <Sparkles className="w-3 h-3" />
              Final Manifested Profile
            </span>
          )}
        </div>
        {!isEmpty && (
          <span className="text-[11px] font-bold text-slate-400">
            Combat Role: <span className="text-cyan-300">{fusion.synergy.role}</span>
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT HALF (7 cols): 6-Stat Hybrid Progress Bars + Technical Separator + TOTAL BST */}
        <div className="lg:col-span-7 relative space-y-1.5 lg:pr-4 lg:border-r lg:border-slate-800/80">
          {BREAKDOWN_STATS.map((st) => {
            const val = !isEmpty ? Number(fusion.stats[st.key] || 0) : null;
            const delta = !isEmpty ? Number(fusion.stats.statDeltas?.[st.key] || 0) : 0;
            const baseVal = val != null ? Math.max(0, val - Math.max(0, delta)) : 0;
            const basePct = val != null ? Math.min(100, Math.round((baseVal / 200) * 100)) : 0;
            const deltaPct =
              val != null && delta > 0
                ? Math.min(100 - basePct, Math.max(3, Math.round((delta / 200) * 100)))
                : 0;

            return (
              <div key={st.key} className="flex items-center gap-2.5 text-[11px]">
                <span className="w-14 font-bold uppercase text-slate-400 shrink-0">
                  {st.label}
                </span>
                <div className="flex-1 h-2 rounded-full bg-slate-800/90 border border-slate-700/55 overflow-hidden flex">
                  {val != null && (
                    <>
                      <div
                        className="h-full bg-gradient-to-r from-purple-600 via-fuchsia-500 to-purple-400 transition-all duration-300"
                        style={{ width: `${basePct}%` }}
                      />
                      {deltaPct > 0 && (
                        <div
                          className="h-full bg-gradient-to-r from-emerald-400 to-cyan-300 transition-all duration-300"
                          style={{ width: `${deltaPct}%` }}
                        />
                      )}
                    </>
                  )}
                </div>
                <div className="w-20 text-right font-mono-num font-bold shrink-0">
                  {val != null ? (
                    <>
                      <span className="text-white">{val}</span>
                      {delta > 0 && (
                        <span className="text-emerald-400 text-[10px] ml-1">(+{delta})</span>
                      )}
                    </>
                  ) : (
                    <span className="text-slate-500">--</span>
                  )}
                </div>
              </div>
            );
          })}

          <div className="flex items-center justify-between pt-2 mt-1.5 border-t border-slate-700/80 text-xs">
            <span className="font-black uppercase tracking-wider text-slate-300">TOTAL BST</span>
            <span className="font-mono-num font-black text-white">
              {!isEmpty ? fusion.stats.base_stat_total : '--'}
            </span>
          </div>

          {/* Empty / Partial Overlay Prompt */}
          {isEmpty && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="px-4 py-2 rounded-lg bg-[#090E1C]/94 border border-slate-600/75 text-xs text-slate-200 text-center shadow-2xl">
                Select primary and secondary Pokémon to calculate fusion stats, dual-types, and hybrid movesets.
              </div>
            </div>
          )}
        </div>

        {/* RIGHT HALF (5 cols): Weaknesses, Resistances, Immunities & Preview Moveset */}
        <div className="lg:col-span-5 space-y-3.5">
          <div className="grid grid-cols-3 gap-2.5">
            {/* Weaknesses */}
            <div className="space-y-1.5">
              <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                WEAKNESSES:
              </div>
              <div className="flex flex-wrap gap-1">
                {isEmpty ? (
                  <span className="px-2.5 py-0.5 rounded bg-slate-900/90 border border-slate-700/80 text-[10px] text-slate-500">
                    --
                  </span>
                ) : fusion.defensiveProfile.allWeaknesses.length === 0 ? (
                  <span className="text-[10px] text-emerald-300 font-bold">None</span>
                ) : (
                  fusion.defensiveProfile.allWeaknesses.slice(0, 4).map((w: any) => {
                    const st = TYPE_STYLES[w.type] || TYPE_STYLES.normal;
                    return (
                      <span
                        key={w.type}
                        className={`px-1.5 py-0.5 rounded border text-[9px] font-bold ${st.bg} ${st.text} ${st.border}`}
                      >
                        {st.label} ({w.multiplier}x)
                      </span>
                    );
                  })
                )}
              </div>
            </div>

            {/* Resistances */}
            <div className="space-y-1.5">
              <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                RESISTANCES:
              </div>
              <div className="flex flex-wrap gap-1">
                {isEmpty ? (
                  <span className="px-2.5 py-0.5 rounded bg-slate-900/90 border border-slate-700/80 text-[10px] text-slate-500">
                    --
                  </span>
                ) : fusion.defensiveProfile.allResistances.length === 0 ? (
                  <span className="text-[10px] text-slate-500">None</span>
                ) : (
                  fusion.defensiveProfile.allResistances.slice(0, 4).map((r: any) => {
                    const st = TYPE_STYLES[r.type] || TYPE_STYLES.normal;
                    return (
                      <span
                        key={r.type}
                        className={`px-1.5 py-0.5 rounded border text-[9px] font-bold ${st.bg} ${st.text} ${st.border}`}
                      >
                        {st.label} ({r.multiplier}x)
                      </span>
                    );
                  })
                )}
              </div>
            </div>

            {/* Immunities */}
            <div className="space-y-1.5">
              <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                IMMUNITIES:
              </div>
              <div className="flex flex-wrap gap-1">
                {isEmpty ? (
                  <span className="px-2.5 py-0.5 rounded bg-slate-900/90 border border-slate-700/80 text-[10px] text-slate-500">
                    --
                  </span>
                ) : fusion.defensiveProfile.immunities.length === 0 ? (
                  <span className="text-[10px] text-slate-500">None</span>
                ) : (
                  fusion.defensiveProfile.immunities.map((t: string) => {
                    const st = TYPE_STYLES[t] || TYPE_STYLES.normal;
                    return (
                      <span
                        key={t}
                        className={`px-1.5 py-0.5 rounded border text-[9px] font-bold ${st.bg} ${st.text} ${st.border}`}
                      >
                        {st.label} (0x)
                      </span>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* Preview Moveset (4 Slots) */}
          <div className="space-y-1.5 pt-2 border-t border-slate-800/90">
            <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
              PREVIEW MOVESET:
            </div>
            <div className="flex flex-wrap gap-1.5">
              {isEmpty
                ? [0, 1, 2, 3].map((slot) => (
                    <span
                      key={slot}
                      className="px-3.5 py-1 rounded bg-slate-900/90 border border-slate-700/80 text-[10px] font-mono-num text-slate-500"
                    >
                      --
                    </span>
                  ))
                : movesToShow.map((m: any) => {
                    const st = TYPE_STYLES[m.type_name] || TYPE_STYLES.normal;
                    const isSig = Boolean(m.isSignatureSpliced);
                    return (
                      <span
                        key={m.name}
                        title={`${m.display_name} — ${String(m.type_name).toUpperCase()} (${m.damage_class}, Power ${m.power || 'Status'})`}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded border text-[11px] font-bold ${
                          isSig
                            ? 'bg-gradient-to-r from-purple-600/35 to-cyan-500/25 border-amber-300/70 text-amber-100 shadow-[0_0_12px_rgba(251,191,36,0.28)]'
                            : `${st.bg} ${st.text} ${st.border}`
                        }`}
                      >
                        {isSig && <Sparkles className="w-3 h-3 text-amber-300" />}
                        {m.display_name}
                      </span>
                    );
                  })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
