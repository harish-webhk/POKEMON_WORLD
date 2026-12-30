import React, { useState } from 'react';
import { Loader2, Sparkles, Star, X, Zap } from 'lucide-react';
import PokemonImage from '../PokemonImage.jsx';

export interface DraftSquadEntry {
  slot_number?: number;
  pokemon_id?: number;
  pokemon_name?: string;
  pokemon?: any;
  cp?: number;
}

export default function BattleModeModal({
  open,
  sourceMode = 'draft',
  mySquad = [],
  oppSquad = [],
  myTotalCp = 0,
  oppTotalCp = 0,
  vsSizeLabel = '6V6',
  launchingWatchMode = null,
  onSelectMode,
  onClose,
}: {
  open: boolean;
  sourceMode?: 'draft' | 'auction';
  mySquad: DraftSquadEntry[];
  oppSquad: DraftSquadEntry[];
  myTotalCp: number;
  oppTotalCp: number;
  vsSizeLabel?: string;
  launchingWatchMode?: string | null;
  onSelectMode: (mode: 'arena' | 'auto-battle' | 'classic', opts?: { speed?: 1 | 2 }) => void;
  onClose: () => void;
}) {
  const [arenaImgFallback, setArenaImgFallback] = useState(false);
  const [autoImgFallback, setAutoImgFallback] = useState(false);
  const [classicImgFallback, setClassicImgFallback] = useState(false);
  const [autoSpeed, setAutoSpeed] = useState<1 | 2>(1);

  if (!open) return null;

  const arenaBannerSrc = arenaImgFallback
    ? '/images/card-draft-charizards.jpg'
    : '/images/draft-arena-portal.jpg';
  const autoBannerSrc = autoImgFallback
    ? '/images/card-arena-3d.jpg'
    : '/images/draft-auto-battle-portal.jpg';
  const classicBannerSrc = classicImgFallback
    ? '/images/bg-arena-ensemble.jpg'
    : '/images/draft-classic-portal.jpg';

  const estimateCp = (entry: DraftSquadEntry) => {
    if (typeof entry.cp === 'number') return entry.cp;
    const p = entry?.pokemon || entry;
    const bst = Number(p?.base_stat_total || p?.pokemon_stats?.base_stat_total || 450);
    return Math.max(400, Math.round(bst * 4.2));
  };

  return (
    <div
      data-testid="draft-experience-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#070b13]/55 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto overflow-x-hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="watch-mode-modal-title"
    >
      <div className="relative my-auto w-full max-w-6xl rounded-2xl bg-[#0d1422]/75 backdrop-blur-xl border border-white/15 p-4 sm:p-6 shadow-[0_20px_60px_rgba(0,0,0,0.7)] space-y-5">
        {/* Top Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[10px] sm:text-[11px] font-black uppercase tracking-[0.22em] text-amber-300">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span>
                {sourceMode === 'auction'
                  ? 'AUCTION COMPLETE • CHOOSE EXPERIENCE'
                  : 'DRAFT COMPLETE • CHOOSE EXPERIENCE'}
              </span>
            </div>
            <h2
              id="watch-mode-modal-title"
              className="font-display text-xl sm:text-3xl font-black uppercase tracking-tight text-white"
            >
              HOW DO YOU WANT TO WATCH?
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close"
            disabled={Boolean(launchingWatchMode)}
            onClick={onClose}
            className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-slate-200 hover:text-white flex items-center justify-center transition-colors shrink-0 cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Live Drafted Squad Matchup Bar (YOUR SQUAD VS OPPONENT SQUAD) */}
        <section
          aria-label="Drafted Squads Matchup"
          className="rounded-xl bg-white/[0.04] border border-white/10 px-3.5 sm:px-5 py-3 flex flex-col lg:flex-row items-center justify-between gap-3.5"
        >
          {/* Left: YOUR SQUAD */}
          <div className="flex flex-col sm:flex-row items-center gap-2.5 w-full lg:w-auto justify-center lg:justify-start">
            <div className="text-center sm:text-left shrink-0">
              <div className="text-[10px] font-black uppercase tracking-[0.18em] text-cyan-300">
                YOUR SQUAD
              </div>
              <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                TOTAL CP
              </div>
              <div className="font-mono-num text-lg sm:text-2xl font-black text-cyan-200 leading-tight">
                {myTotalCp.toLocaleString()}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              {mySquad.map((entry, idx) => {
                const poke = entry.pokemon || entry;
                const cpVal = estimateCp(entry);
                return (
                  <div
                    key={`my-sq-${entry.slot_number || idx}-${poke?.id || idx}`}
                    title={poke?.display_name || entry.pokemon_name}
                    className="w-11 sm:w-12 rounded-lg bg-[#091122]/80 border border-cyan-400/35 p-1 flex flex-col items-center gap-0.5 shadow-sm"
                  >
                    <PokemonImage
                      officialArtworkUrl={poke?.official_artwork_url || poke?.artwork_url}
                      frontSpriteUrl={poke?.front_default_sprite || poke?.sprite_url}
                      alt={poke?.display_name || entry.pokemon_name}
                      className="w-8 h-8"
                    />
                    <span className="font-mono-num text-[9px] font-bold text-cyan-200 leading-none bg-cyan-500/15 px-1 py-0.5 rounded">
                      {cpVal.toLocaleString()}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Center: Glowing VS Lightning Badge */}
          <div className="relative flex items-center justify-center shrink-0 px-2">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-full blur-md opacity-70"
              style={{
                background:
                  'radial-gradient(circle, rgba(251,191,36,0.42) 0%, rgba(34,211,238,0.28) 60%, transparent 80%)',
              }}
            />
            <div className="relative w-11 h-11 rounded-full bg-[#091122]/90 border-2 border-amber-300/80 flex flex-col items-center justify-center shadow-[0_0_24px_rgba(251,191,36,0.45)]">
              <Zap className="w-3.5 h-3.5 text-cyan-300 fill-cyan-300/40 -mb-0.5" />
              <span className="font-display text-xs font-black tracking-tight text-amber-300 leading-none">
                VS
              </span>
            </div>
          </div>

          {/* Right: OPPONENT SQUAD */}
          <div className="flex flex-col-reverse sm:flex-row items-center gap-2.5 w-full lg:w-auto justify-center lg:justify-end">
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              {oppSquad.map((entry, idx) => {
                const poke = entry.pokemon || entry;
                const cpVal = estimateCp(entry);
                return (
                  <div
                    key={`opp-sq-${entry.slot_number || idx}-${poke?.id || idx}`}
                    title={poke?.display_name || entry.pokemon_name}
                    className="w-11 sm:w-12 rounded-lg bg-[#091122]/80 border border-rose-400/35 p-1 flex flex-col items-center gap-0.5 shadow-sm"
                  >
                    <PokemonImage
                      officialArtworkUrl={poke?.official_artwork_url || poke?.artwork_url}
                      frontSpriteUrl={poke?.front_default_sprite || poke?.sprite_url}
                      alt={poke?.display_name || entry.pokemon_name}
                      className="w-8 h-8"
                    />
                    <span className="font-mono-num text-[9px] font-bold text-rose-200 leading-none bg-rose-500/15 px-1 py-0.5 rounded">
                      {cpVal.toLocaleString()}
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="text-center sm:text-right shrink-0">
              <div className="text-[10px] font-black uppercase tracking-[0.18em] text-rose-300">
                OPPONENT SQUAD
              </div>
              <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                TOTAL CP
              </div>
              <div className="font-mono-num text-lg sm:text-2xl font-black text-rose-200 leading-tight">
                {oppTotalCp.toLocaleString()}
              </div>
            </div>
          </div>
        </section>

        {/* Three Equal Portal Experience Cards */}
        <div
          data-testid="battle-mode-cards-grid"
          className="grid grid-cols-1 md:grid-cols-3 gap-4"
        >
          {/* Card 1 (Left — Unchanged): WATCH IN THE ARENA */}
          <div
            data-testid="watch-card-arena"
            className="group relative rounded-2xl bg-[#12192b]/65 backdrop-blur-md border border-amber-400/40 hover:border-amber-300 hover:-translate-y-0.5 transition-all p-4 flex flex-col justify-between gap-3.5 shadow-[0_12px_36px_rgba(245,158,11,0.12)]"
          >
            <div className="flex justify-center">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/15 border border-amber-300/50 text-[10px] font-black uppercase tracking-[0.14em] text-amber-200">
                <Star className="w-3 h-3 text-amber-300 fill-amber-300" />
                RECOMMENDED • FULL TACTICAL
              </span>
            </div>

            <div className="relative h-40 w-full overflow-hidden rounded-xl border border-amber-400/30 bg-[#080d18]">
              <img
                src={arenaBannerSrc}
                alt="Watch in the Arena preview"
                onError={() => setArenaImgFallback(true)}
                className="h-full w-full object-cover object-center transition-transform duration-500 group-hover:scale-105"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0d1422]/65 via-transparent to-transparent" />
            </div>

            <div className="text-center space-y-1.5">
              <h3 className="font-display text-lg font-black uppercase tracking-wide text-white group-hover:text-amber-300 transition-colors">
                WATCH IN THE ARENA
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                Full tactical Pokémon battle engine with live turn moves, type effectiveness, weather, abilities &amp; HP bars.
              </p>
            </div>

            <button
              type="button"
              disabled={Boolean(launchingWatchMode)}
              onClick={() => onSelectMode('arena')}
              className="w-full min-h-[44px] py-3 px-4 rounded-xl bg-gradient-to-r from-amber-400 via-orange-500 to-rose-600 hover:brightness-110 text-white font-black text-xs uppercase tracking-widest inline-flex items-center justify-center gap-2 shadow-[0_8px_28px_rgba(245,158,11,0.32)] transition-all cursor-pointer disabled:opacity-60"
            >
              {launchingWatchMode === 'arena' ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>ENTERING {vsSizeLabel} ARENA...</span>
                </>
              ) : (
                <span>ENTER {vsSizeLabel} ARENA ▶</span>
              )}
            </button>
          </div>

          {/* Card 2 (Center — NEW Glowing Gold): AUTO BATTLE */}
          <div
            data-testid="watch-card-auto-battle"
            className="group relative rounded-2xl bg-[#141c30]/75 backdrop-blur-md border-2 border-amber-400/85 hover:border-yellow-300 hover:-translate-y-0.5 transition-all p-4 flex flex-col justify-between gap-3.5 shadow-[0_0_38px_rgba(251,191,36,0.25),0_12px_36px_rgba(0,0,0,0.45)]"
          >
            <div className="flex justify-center">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-r from-amber-400/25 via-emerald-400/20 to-amber-400/25 border border-amber-300/75 text-[10px] font-black uppercase tracking-[0.14em] text-amber-200 shadow-[0_0_16px_rgba(251,191,36,0.28)]">
                <Zap className="w-3 h-3 text-amber-300 fill-amber-300" />
                LIVE 2.5D ACTION • NEW
              </span>
            </div>

            <div className="relative h-40 w-full overflow-hidden rounded-xl border border-amber-300/50 bg-[#080d18]">
              <img
                src={autoBannerSrc}
                alt="Auto Battle 2.5D Canvas Arena preview"
                onError={() => setAutoImgFallback(true)}
                className="h-full w-full object-cover object-center transition-transform duration-500 group-hover:scale-105"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0d1422]/65 via-transparent to-transparent" />
              <span className="pointer-events-none absolute top-2 right-2 px-2 py-0.5 rounded bg-slate-950/75 border border-cyan-400/50 text-[9px] font-black uppercase tracking-widest text-cyan-200">
                AURA SPHERE
              </span>
            </div>

            <div className="text-center space-y-1.5">
              <h3 className="font-display text-lg font-black uppercase tracking-wide bg-gradient-to-r from-amber-200 via-yellow-300 to-amber-400 bg-clip-text text-transparent">
                AUTO BATTLE
              </h3>
              <p className="text-xs text-slate-200 leading-relaxed">
                Real-time 2.5D animated auto-battle with move callouts, elemental VFX, combos &amp; K.O. finishes.
              </p>

              {/* FULL BATTLE (1x) vs QUICK SIM (2x) Toggle */}
              <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-[#070b14]/80 border border-white/15 mt-1">
                <button
                  type="button"
                  onClick={() => setAutoSpeed(1)}
                  className={`px-2.5 py-1 rounded-md text-[10px] font-black uppercase tracking-wider transition-colors cursor-pointer ${
                    autoSpeed === 1
                      ? 'bg-amber-400 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  FULL BATTLE
                </button>
                <button
                  type="button"
                  onClick={() => setAutoSpeed(2)}
                  className={`px-2.5 py-1 rounded-md text-[10px] font-black uppercase tracking-wider transition-colors cursor-pointer ${
                    autoSpeed === 2
                      ? 'bg-amber-400 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  QUICK SIM 2X
                </button>
              </div>
            </div>

            <button
              type="button"
              data-testid="watch-auto-battle-btn"
              disabled={Boolean(launchingWatchMode)}
              onClick={() => onSelectMode('auto-battle', { speed: autoSpeed })}
              className="w-full min-h-[44px] py-3 px-4 rounded-xl bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 hover:brightness-110 text-slate-950 font-black text-xs uppercase tracking-widest inline-flex items-center justify-center gap-1.5 shadow-[0_0_26px_rgba(251,191,36,0.45)] transition-all cursor-pointer disabled:opacity-60"
            >
              {launchingWatchMode === 'auto-battle' ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>LAUNCHING AUTO BATTLE...</span>
                </>
              ) : (
                <>
                  <Zap className="w-3.5 h-3.5 fill-slate-950" />
                  <span>WATCH AUTO BATTLE ▶</span>
                </>
              )}
            </button>
          </div>

          {/* Card 3 (Right — Unchanged): CLASSIC BATTLE SIM */}
          <div
            data-testid="watch-card-classic"
            className="group relative rounded-2xl bg-[#12192b]/65 backdrop-blur-md border border-cyan-400/45 hover:border-cyan-300 hover:-translate-y-0.5 transition-all p-4 flex flex-col justify-between gap-3.5 shadow-[0_12px_36px_rgba(34,211,238,0.14)]"
          >
            <div className="flex justify-center">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-400/15 border border-cyan-300/50 text-[10px] font-black uppercase tracking-[0.14em] text-cyan-200">
                <Zap className="w-3 h-3 text-cyan-300 fill-cyan-300" />
                FAST &amp; ANALYTICAL
              </span>
            </div>

            <div className="relative h-40 w-full overflow-hidden rounded-xl border border-cyan-400/30 bg-[#080d18]">
              <img
                src={classicBannerSrc}
                alt="Classic Battle Sim preview"
                onError={() => setClassicImgFallback(true)}
                className="h-full w-full object-cover object-center transition-transform duration-500 group-hover:scale-105"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0d1422]/65 via-transparent to-transparent" />
            </div>

            <div className="text-center space-y-1.5">
              <h3 className="font-display text-lg font-black uppercase tracking-wide text-white group-hover:text-cyan-300 transition-colors">
                CLASSIC BATTLE SIM
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                Round-by-round role clash showcase with sidebars, instant Auto-Play (1x–3x), and Battle Over scoreboard.
              </p>
            </div>

            <button
              type="button"
              disabled={Boolean(launchingWatchMode)}
              onClick={() => onSelectMode('classic')}
              className="w-full min-h-[44px] py-3 px-4 rounded-xl bg-gradient-to-r from-cyan-400 via-sky-500 to-indigo-600 hover:brightness-110 text-white font-black text-xs uppercase tracking-widest inline-flex items-center justify-center gap-2 shadow-[0_8px_28px_rgba(34,211,238,0.32)] transition-all cursor-pointer disabled:opacity-60"
            >
              {launchingWatchMode === 'classic' ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>OPENING CLASSIC SIM...</span>
                </>
              ) : (
                <span>OPEN CLASSIC SIM ▶</span>
              )}
            </button>
          </div>
        </div>

        {/* Footer Note */}
        <p className="text-center text-[11px] sm:text-xs text-slate-300/90 pt-1">
          Your draft selection has been saved to{' '}
          <strong className="text-amber-300">My Pokémon Collection</strong>. Battles contribute to{' '}
          <strong className="text-cyan-300">Trainer XP (+250 XP)</strong>.
        </p>
      </div>
    </div>
  );
}
