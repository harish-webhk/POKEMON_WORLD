import { Loader2, Shield, Sparkles, Swords, Users, Zap } from 'lucide-react';
import { TYPE_STYLES } from '../../data/pokemonMeta.js';

export default function PublicActiveSquadCard({
  squad = [],
  squadPower = 0,
  ownerName = 'Trainer',
  isOwnProfile = false,
  loading = false,
  onManageSquad = null,
  onChallengeSquad = null,
  onOpenSquadBattle = null,
}) {
  const safeSquad = Array.isArray(squad) ? squad.slice(0, 6) : [];
  const totalPower =
    Number(squadPower) ||
    safeSquad.reduce((sum, m) => sum + Number(m?.cp || 0), 0);
  const emptySlots = Math.max(0, 6 - safeSquad.length);

  return (
    <section
      aria-label="Public Active Squad Showcase"
      data-testid="public-active-squad-showcase"
      className="relative overflow-hidden rounded-3xl bg-[#0A1120]/95 border border-cyan-400/35 p-5 sm:p-6 shadow-[0_18px_48px_rgba(0,0,0,0.55)] space-y-4"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-14 -top-14 w-64 h-64 rounded-full bg-cyan-500/10 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-14 -bottom-14 w-64 h-64 rounded-full bg-fuchsia-500/10 blur-3xl"
      />

      {/* Header */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3.5">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.2em] text-[#20E6F0]">
            <Shield className="w-3.5 h-3.5" />
            <span>ACTIVE BATTLE SQUAD · PUBLIC SHOWCASE</span>
          </div>
          <h2 className="font-display text-lg sm:text-xl font-black text-white flex flex-wrap items-center gap-2 mt-0.5">
            <span>{isOwnProfile ? 'My Active Squad' : `${ownerName}’s Active Squad`}</span>
            <span className="px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-400/40 text-[11px] font-mono-num text-sky-200">
              {safeSquad.length} / 6
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-400/15 border border-amber-400/45 text-[11px] font-mono-num text-amber-300">
              <Zap className="w-3 h-3" />
              Squad Power: {totalPower.toLocaleString()}
            </span>
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isOwnProfile && safeSquad.length > 0 && typeof onChallengeSquad === 'function' && (
            <button
              type="button"
              data-testid="challenge-trainer-squad-btn"
              onClick={onChallengeSquad}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-amber-400 via-orange-400 to-rose-500 hover:brightness-110 text-slate-950 text-xs font-black uppercase tracking-wider shadow-[0_0_22px_rgba(251,146,60,0.35)] cursor-pointer"
            >
              <Swords className="w-3.5 h-3.5" />
              Challenge Squad
            </button>
          )}
          {isOwnProfile && safeSquad.length > 0 && typeof onOpenSquadBattle === 'function' && (
            <button
              type="button"
              onClick={onOpenSquadBattle}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 hover:brightness-110 text-slate-950 text-xs font-black uppercase tracking-wider cursor-pointer"
            >
              <Swords className="w-3.5 h-3.5" />
              Squad Battle
            </button>
          )}
          {isOwnProfile && typeof onManageSquad === 'function' && (
            <button
              type="button"
              onClick={onManageSquad}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/50 text-cyan-200 text-xs font-black uppercase tracking-wider cursor-pointer"
            >
              <Users className="w-3.5 h-3.5" />
              Manage Squad
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      {loading ? (
        <div className="relative z-10 py-8 flex items-center justify-center gap-2 text-xs text-cyan-200">
          <Loader2 className="w-4 h-4 animate-spin text-[#20E6F0]" />
          <span>Syncing public Active Squad...</span>
        </div>
      ) : safeSquad.length === 0 ? (
        <div className="relative z-10 rounded-2xl bg-[#070B14]/90 border border-slate-800 p-6 text-center space-y-2">
          <div className="text-xs font-bold text-slate-200">
            {isOwnProfile
              ? 'No Pokémon deployed in your Active Squad yet'
              : `${ownerName} hasn’t assigned an Active Squad yet`}
          </div>
          <p className="text-[11px] text-slate-400 max-w-md mx-auto">
            {isOwnProfile
              ? 'Catch wild Pokémon in 3D AR Catch and add up to 6 into your Active Squad so rivals can inspect and challenge your team!'
              : 'Once this trainer assigns caught Pokémon to their Active Squad, their 6-slot holographic showcase will appear here.'}
          </p>
        </div>
      ) : (
        <div className="relative z-10 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {safeSquad.map((mon, idx) => {
            const t1 = TYPE_STYLES[mon.primary_type] || TYPE_STYLES.normal;
            const t2 = mon.secondary_type ? TYPE_STYLES[mon.secondary_type] || TYPE_STYLES.normal : null;
            const glowHex = mon.is_shiny ? '#FACC15' : t1.hex || '#22D3EE';
            return (
              <div
                key={mon.id || `${mon.species_id}-${idx}`}
                className={`relative overflow-hidden rounded-2xl border p-3 flex flex-col items-center text-center gap-1.5 transition-transform hover:-translate-y-0.5 ${
                  mon.is_shiny
                    ? 'border-amber-400/80 bg-gradient-to-b from-[#1E1A14]/95 to-[#0A0F1D]/95 shadow-[0_0_22px_rgba(250,204,21,0.2)]'
                    : 'border-slate-700/80 bg-gradient-to-b from-[#10192D]/95 to-[#080E1B]/95'
                }`}
              >
                {mon.is_shiny && (
                  <span className="absolute top-2 right-2 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-400/20 border border-amber-400/55 text-[8px] font-black uppercase text-amber-300">
                    <Sparkles className="w-2.5 h-2.5" />
                    Shiny
                  </span>
                )}

                <div className="relative w-20 h-20 flex items-center justify-center my-0.5">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-1 rounded-full blur-xl opacity-35"
                    style={{
                      background: `radial-gradient(circle, ${glowHex} 0%, transparent 72%)`,
                    }}
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-0 w-14 h-3.5 rounded-full border"
                    style={{
                      borderColor: `${glowHex}88`,
                      background: `radial-gradient(ellipse at center, ${glowHex}44 0%, transparent 75%)`,
                    }}
                  />
                  <img
                    src={mon.artwork_url}
                    alt={mon.nickname || mon.display_name}
                    className="relative z-10 w-16 h-16 object-contain drop-shadow-[0_8px_14px_rgba(0,0,0,0.65)]"
                  />
                </div>

                <div className="text-xs font-black text-white truncate w-full">
                  {mon.nickname || mon.display_name}
                </div>

                <div className="flex items-center justify-center gap-1 flex-wrap">
                  <span
                    className={`px-1.5 py-0.5 rounded text-[8px] font-black uppercase border ${t1.bg} ${t1.text} ${t1.border}`}
                  >
                    {t1.label}
                  </span>
                  {t2 && (
                    <span
                      className={`px-1.5 py-0.5 rounded text-[8px] font-black uppercase border ${t2.bg} ${t2.text} ${t2.border}`}
                    >
                      {t2.label}
                    </span>
                  )}
                </div>

                <div className="w-full pt-1 mt-0.5 border-t border-slate-800/80 flex items-center justify-between text-[10px] font-mono-num">
                  <span className="text-slate-400 font-bold">Lv.{mon.level}</span>
                  <span className="text-amber-300 font-black">CP {Number(mon.cp).toLocaleString()}</span>
                </div>
              </div>
            );
          })}

          {Array.from({ length: emptySlots }).map((_, idx) => (
            <div
              key={`pub-empty-${idx}`}
              className="rounded-2xl border border-dashed border-slate-800 bg-[#070C17]/60 p-3 flex flex-col items-center justify-center text-center min-h-[155px] text-slate-600"
            >
              <span className="text-[10px] font-black uppercase tracking-wider">Open Slot</span>
              <span className="text-[10px] mt-0.5">#{safeSquad.length + idx + 1}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
