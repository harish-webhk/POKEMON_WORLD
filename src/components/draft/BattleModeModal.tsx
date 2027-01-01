import React, { useState } from 'react';
import { BarChart3, Loader2, Sparkles, Star, X, Zap } from 'lucide-react';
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
      className="fixed inset-0 z-50 flex items-start md:items-center justify-center bg-[#070b13]/85 md:bg-[#070b13]/55 backdrop-blur-md px-3 md:p-4 pt-[calc(3.75rem+env(safe-area-inset-top))] md:pt-4 pb-[calc(5.25rem+env(safe-area-inset-bottom))] md:pb-4 overflow-y-auto overflow-x-clip"
      role="dialog"
      aria-modal="true"
      aria-labelledby="watch-mode-modal-title"
    >
      <div className="relative md:my-auto w-full max-w-6xl min-h-[calc(100dvh-9.25rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] md:min-h-0 flex flex-col justify-between gap-3 md:gap-5 rounded-2xl bg-transparent md:bg-[#0d1422]/75 md:backdrop-blur-xl md:border md:border-white/15 p-0 md:p-6 md:shadow-[0_20px_60px_rgba(0,0,0,0.7)] !max-w-[min(96vw,72rem)] !max-h-none md:!max-h-none !overflow-visible">
        {/* Desktop Top Header (Mobile keeps ultra-compact top bar + inline close pill) */}
        <div className="hidden md:flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.22em] text-amber-300">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span>
                {sourceMode === 'auction'
                  ? 'AUCTION COMPLETE • CHOOSE EXPERIENCE'
                  : 'DRAFT COMPLETE • CHOOSE EXPERIENCE'}
              </span>
            </div>
            <h2
              id="watch-mode-modal-title"
              className="font-display text-3xl font-black uppercase tracking-tight text-white"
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

        {/* MOBILE COMPACT SIDE-BY-SIDE SQUAD COMPARISON CARD (< 768px) */}
        <section
          aria-label="Drafted Squads Matchup"
          data-testid="mobile-squad-comparison-card"
          className="relative md:hidden p-3 rounded-2xl bg-slate-900/75 backdrop-blur-md border border-white/10 shadow-[0_12px_36px_rgba(0,0,0,0.45)]"
        >
          <button
            type="button"
            aria-label="Close battle mode selection"
            disabled={Boolean(launchingWatchMode)}
            onClick={onClose}
            className="absolute -top-2 -right-1.5 w-7 h-7 rounded-full bg-slate-900/95 border border-white/20 text-slate-300 hover:text-white flex items-center justify-center shadow-lg cursor-pointer disabled:opacity-50"
          >
            <X className="w-3.5 h-3.5" />
          </button>

          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
            {/* Left: MY SQUAD */}
            <div className="min-w-0 flex flex-col items-center text-center gap-1.5">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-cyan-400 leading-tight">
                  MY SQUAD
                </div>
                <div className="font-mono-num text-base font-bold text-white leading-tight mt-0.5">
                  {myTotalCp.toLocaleString()} CP
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                {mySquad.map((entry, idx) => {
                  const poke = entry.pokemon || entry;
                  const cpVal = estimateCp(entry);
                  return (
                    <div
                      key={`mob-my-${entry.slot_number || idx}-${poke?.id || idx}`}
                      title={poke?.display_name || entry.pokemon_name}
                      className="w-12 rounded-xl bg-[#091122]/85 border border-cyan-400/30 p-1 flex flex-col items-center gap-0.5"
                    >
                      <PokemonImage
                        officialArtworkUrl={poke?.official_artwork_url || poke?.artwork_url}
                        frontSpriteUrl={poke?.front_default_sprite || poke?.sprite_url}
                        alt={poke?.display_name || entry.pokemon_name}
                        className="w-8 h-8 object-contain"
                      />
                      <span className="font-mono-num text-[9px] font-bold text-cyan-300 leading-none">
                        {cpVal.toLocaleString()}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Center: Glowing Gold VS Badge */}
            <div className="relative flex items-center justify-center shrink-0">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -inset-1.5 rounded-full blur-md opacity-70"
                style={{
                  background:
                    'radial-gradient(circle, rgba(251,191,36,0.45) 0%, rgba(251,191,36,0.12) 60%, transparent 80%)',
                }}
              />
              <div className="relative w-10 h-10 rounded-full bg-[#091122]/95 border-2 border-amber-400/80 flex items-center justify-center shadow-[0_0_15px_rgba(251,191,36,0.35)]">
                <span className="font-display text-xs font-black italic tracking-tight text-amber-300">
                  VS
                </span>
              </div>
            </div>

            {/* Right: OPPONENT SQUAD */}
            <div className="min-w-0 flex flex-col items-center text-center gap-1.5">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-rose-400 leading-tight">
                  OPPONENT SQUAD
                </div>
                <div className="font-mono-num text-base font-bold text-white leading-tight mt-0.5">
                  {oppTotalCp.toLocaleString()} CP
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                {oppSquad.map((entry, idx) => {
                  const poke = entry.pokemon || entry;
                  const cpVal = estimateCp(entry);
                  return (
                    <div
                      key={`mob-opp-${entry.slot_number || idx}-${poke?.id || idx}`}
                      title={poke?.display_name || entry.pokemon_name}
                      className="w-12 rounded-xl bg-[#091122]/85 border border-rose-400/30 p-1 flex flex-col items-center gap-0.5"
                    >
                      <PokemonImage
                        officialArtworkUrl={poke?.official_artwork_url || poke?.artwork_url}
                        frontSpriteUrl={poke?.front_default_sprite || poke?.sprite_url}
                        alt={poke?.display_name || entry.pokemon_name}
                        className="w-8 h-8 object-contain"
                      />
                      <span className="font-mono-num text-[9px] font-bold text-rose-300 leading-none">
                        {cpVal.toLocaleString()}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* MOBILE SECTION DIVIDER: SELECT BATTLE MODE */}
        <div className="flex md:hidden items-center gap-2.5 px-1 shrink-0">
          <span aria-hidden="true" className="h-px flex-1 bg-gradient-to-r from-transparent via-amber-400/30 to-amber-400/45" />
          <span className="text-[11px] font-bold tracking-[0.15em] text-amber-400 uppercase whitespace-nowrap">
            SELECT BATTLE MODE
          </span>
          <span aria-hidden="true" className="h-px flex-1 bg-gradient-to-l from-transparent via-amber-400/30 to-amber-400/45" />
        </div>

        {/* DESKTOP Live Drafted Squad Matchup Bar (md+) */}
        <section
          aria-label="Drafted Squads Matchup Desktop"
          className="hidden md:flex rounded-xl bg-white/[0.04] border border-white/10 px-5 py-3 flex-col lg:flex-row items-center justify-between gap-3.5"
        >
          {/* Left: YOUR SQUAD */}
          <div className="flex flex-row items-center gap-2.5 w-full lg:w-auto justify-center lg:justify-start">
            <div className="text-left shrink-0">
              <div className="text-[10px] font-black uppercase tracking-[0.18em] text-cyan-300">
                YOUR SQUAD
              </div>
              <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                TOTAL CP
              </div>
              <div className="font-mono-num text-2xl font-black text-cyan-200 leading-tight">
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
                    className="w-12 rounded-lg bg-[#091122]/80 border border-cyan-400/35 p-1 flex flex-col items-center gap-0.5 shadow-sm"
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
          <div className="flex flex-row items-center gap-2.5 w-full lg:w-auto justify-center lg:justify-end">
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              {oppSquad.map((entry, idx) => {
                const poke = entry.pokemon || entry;
                const cpVal = estimateCp(entry);
                return (
                  <div
                    key={`opp-sq-${entry.slot_number || idx}-${poke?.id || idx}`}
                    title={poke?.display_name || entry.pokemon_name}
                    className="w-12 rounded-lg bg-[#091122]/80 border border-rose-400/35 p-1 flex flex-col items-center gap-0.5 shadow-sm"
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
            <div className="text-right shrink-0">
              <div className="text-[10px] font-black uppercase tracking-[0.18em] text-rose-300">
                OPPONENT SQUAD
              </div>
              <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                TOTAL CP
              </div>
              <div className="font-mono-num text-2xl font-black text-rose-200 leading-tight">
                {oppTotalCp.toLocaleString()}
              </div>
            </div>
          </div>
        </section>

        {/* Three Battle Mode Cards (Screen-fitted evenly on < md, 3-col portal on md+) */}
        <div
          data-testid="battle-mode-cards-grid"
          className="flex-1 md:flex-initial grid grid-cols-1 md:grid-cols-3 gap-3 md:gap-4"
        >
          {/* Card 1: WATCH IN THE ARENA */}
          <div
            data-testid="watch-card-arena"
            className="group relative rounded-2xl bg-[#12192b]/78 md:bg-[#12192b]/65 backdrop-blur-md border border-amber-400/50 md:border-amber-400/40 hover:border-amber-300 md:hover:-translate-y-0.5 transition-all p-3 md:p-4 flex flex-col justify-between gap-2.5 md:gap-3.5 shadow-[0_8px_28px_rgba(245,158,11,0.14)]"
          >
            <div className="flex justify-center">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 md:px-3 md:py-1 rounded-full bg-amber-400/15 border border-amber-300/50 text-[10px] font-bold md:font-black uppercase tracking-wider md:tracking-[0.14em] text-amber-200">
                <Star className="w-3 h-3 text-amber-300 fill-amber-300 shrink-0" />
                RECOMMENDED • FULL TACTICAL
              </span>
            </div>

            <div className="flex md:flex-col items-center gap-3 md:gap-3.5">
              <div className="relative w-28 h-[72px] md:w-full md:h-40 shrink-0 overflow-hidden rounded-lg md:rounded-xl border border-white/15 md:border-amber-400/30 bg-[#080d18]">
                <img
                  src={arenaBannerSrc}
                  alt="Watch in the Arena preview"
                  onError={() => setArenaImgFallback(true)}
                  className="h-full w-full object-cover object-center transition-transform duration-500 group-hover:scale-105"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0d1422]/65 via-transparent to-transparent" />
              </div>

              <div className="min-w-0 flex-1 text-left md:text-center space-y-1 md:space-y-1.5">
                <h3 className="font-display text-sm md:text-lg font-extrabold md:font-black uppercase tracking-wide text-amber-300 md:text-white group-hover:text-amber-300 transition-colors leading-tight">
                  WATCH IN THE ARENA
                </h3>
                <p className="text-xs text-slate-300 leading-snug md:leading-relaxed line-clamp-2 md:line-clamp-none">
                  Full tactical 3D battle with live turn moves, weather, abilities &amp; HP bars.
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={Boolean(launchingWatchMode)}
              onClick={() => onSelectMode('arena')}
              className="w-full h-10 md:min-h-[44px] md:py-3 px-4 rounded-xl bg-gradient-to-r from-amber-400 via-orange-500 to-rose-600 hover:brightness-110 text-white font-bold md:font-black text-xs uppercase tracking-wider md:tracking-widest inline-flex items-center justify-center gap-2 shadow-[0_6px_22px_rgba(245,158,11,0.32)] transition-all cursor-pointer disabled:opacity-60"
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

          {/* Card 2: AUTO BATTLE */}
          <div
            data-testid="watch-card-auto-battle"
            className="group relative rounded-2xl bg-[#141c30]/82 md:bg-[#141c30]/75 backdrop-blur-md border border-amber-400/65 md:border-2 md:border-amber-400/85 hover:border-yellow-300 md:hover:-translate-y-0.5 transition-all p-3 md:p-4 flex flex-col justify-between gap-2.5 md:gap-3.5 shadow-[0_0_28px_rgba(251,191,36,0.18),0_10px_28px_rgba(0,0,0,0.45)]"
          >
            <div className="flex justify-center">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 md:px-3 md:py-1 rounded-full bg-gradient-to-r from-amber-400/20 via-emerald-400/15 to-amber-400/20 border border-amber-300/65 text-[10px] font-bold md:font-black uppercase tracking-wider md:tracking-[0.14em] text-amber-200 shadow-[0_0_14px_rgba(251,191,36,0.22)]">
                <Zap className="w-3 h-3 text-amber-300 fill-amber-300 shrink-0" />
                LIVE 2.5D ACTION • NEW
              </span>
            </div>

            <div className="flex md:flex-col items-center gap-3 md:gap-3.5">
              <div className="relative w-28 h-[72px] md:w-full md:h-40 shrink-0 overflow-hidden rounded-lg md:rounded-xl border border-white/15 md:border-amber-300/50 bg-[#080d18]">
                <img
                  src={autoBannerSrc}
                  alt="Auto Battle 2.5D Canvas Arena preview"
                  onError={() => setAutoImgFallback(true)}
                  className="h-full w-full object-cover object-center transition-transform duration-500 group-hover:scale-105"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0d1422]/65 via-transparent to-transparent" />
                <span className="pointer-events-none absolute top-1 right-1 md:top-2 md:right-2 px-1.5 md:px-2 py-0.5 rounded bg-slate-950/80 border border-cyan-400/50 text-[7px] md:text-[9px] font-black uppercase tracking-widest text-cyan-200">
                  AURA SPHERE
                </span>
              </div>

              <div className="min-w-0 flex-1 text-left md:text-center space-y-1 md:space-y-1.5">
                <h3 className="font-display text-sm md:text-lg font-extrabold md:font-black uppercase tracking-wide bg-gradient-to-r from-amber-200 via-yellow-300 to-amber-400 bg-clip-text text-transparent leading-tight">
                  AUTO BATTLE
                </h3>
                <p className="text-xs text-slate-300 md:text-slate-200 leading-snug md:leading-relaxed line-clamp-2 md:line-clamp-none">
                  Real-time 2.5D animated auto-battle with move VFX, combos &amp; K.O. finishes.
                </p>

                {/* Desktop FULL BATTLE (1x) vs QUICK SIM (2x) Toggle */}
                <div className="hidden md:inline-flex items-center gap-1 p-0.5 rounded-lg bg-[#070b14]/80 border border-white/15 mt-1">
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
            </div>

            {/* Bottom Action Row: Mobile combines CTA + Full/Quick 2X pills on one row; Desktop full-width CTA */}
            <div className="flex items-center gap-1.5 md:block">
              <button
                type="button"
                data-testid="watch-auto-battle-btn"
                disabled={Boolean(launchingWatchMode)}
                onClick={() => onSelectMode('auto-battle', { speed: autoSpeed })}
                className="flex-1 md:w-full h-10 md:min-h-[44px] md:py-3 px-2.5 md:px-4 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 hover:brightness-110 text-slate-950 font-bold md:font-black text-[11px] md:text-xs uppercase tracking-wider md:tracking-widest inline-flex items-center justify-center gap-1.5 shadow-[0_0_22px_rgba(251,191,36,0.4)] transition-all cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                {launchingWatchMode === 'auto-battle' ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>LAUNCHING...</span>
                  </>
                ) : (
                  <>
                    <Zap className="w-3.5 h-3.5 fill-slate-950 shrink-0" />
                    <span>WATCH AUTO BATTLE ▶</span>
                  </>
                )}
              </button>

              <div className="flex md:hidden items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setAutoSpeed(1)}
                  className={`h-10 px-2.5 rounded-full border text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    autoSpeed === 1
                      ? 'bg-amber-400/20 border-amber-400/80 text-amber-200'
                      : 'bg-slate-900/80 border-white/15 text-slate-300'
                  }`}
                >
                  Full
                </button>
                <button
                  type="button"
                  onClick={() => setAutoSpeed(2)}
                  className={`h-10 px-2.5 rounded-full border text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    autoSpeed === 2
                      ? 'bg-amber-400/20 border-amber-400/80 text-amber-200'
                      : 'bg-slate-900/80 border-white/15 text-slate-300'
                  }`}
                >
                  Quick 2X
                </button>
              </div>
            </div>
          </div>

          {/* Card 3: CLASSIC BATTLE SIM */}
          <div
            data-testid="watch-card-classic"
            className="group relative rounded-2xl bg-[#12192b]/78 md:bg-[#12192b]/65 backdrop-blur-md border border-cyan-400/45 hover:border-cyan-300 md:hover:-translate-y-0.5 transition-all p-3 md:p-4 flex flex-col justify-between gap-2.5 md:gap-3.5 shadow-[0_8px_28px_rgba(34,211,238,0.14)]"
          >
            <div className="flex justify-center">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 md:px-3 md:py-1 rounded-full bg-cyan-400/15 border border-cyan-300/50 text-[10px] font-bold md:font-black uppercase tracking-wider md:tracking-[0.14em] text-cyan-200">
                <BarChart3 className="w-3 h-3 text-cyan-300 shrink-0" />
                FAST &amp; ANALYTICAL
              </span>
            </div>

            <div className="flex md:flex-col items-center gap-3 md:gap-3.5">
              <div className="relative w-28 h-16 md:w-full md:h-40 shrink-0 overflow-hidden rounded-lg md:rounded-xl border border-white/15 md:border-cyan-400/30 bg-[#080d18]">
                <img
                  src={classicBannerSrc}
                  alt="Classic Battle Sim preview"
                  onError={() => setClassicImgFallback(true)}
                  className="h-full w-full object-cover object-center transition-transform duration-500 group-hover:scale-105"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0d1422]/65 via-transparent to-transparent" />
              </div>

              <div className="min-w-0 flex-1 text-left md:text-center space-y-1 md:space-y-1.5">
                <h3 className="font-display text-sm md:text-lg font-extrabold md:font-black uppercase tracking-wide text-cyan-300 md:text-white group-hover:text-cyan-300 transition-colors leading-tight">
                  CLASSIC BATTLE SIM
                </h3>
                <p className="text-xs text-slate-300 leading-snug md:leading-relaxed line-clamp-2 md:line-clamp-none">
                  Round-by-round role clash showcase with brackets &amp; scoreboard.
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={Boolean(launchingWatchMode)}
              onClick={() => onSelectMode('classic')}
              className="w-full h-10 md:min-h-[44px] md:py-3 px-4 rounded-xl bg-gradient-to-r from-cyan-400 via-sky-500 to-indigo-600 hover:brightness-110 text-white font-bold md:font-black text-xs uppercase tracking-wider md:tracking-widest inline-flex items-center justify-center gap-2 shadow-[0_6px_22px_rgba(34,211,238,0.32)] transition-all cursor-pointer disabled:opacity-60"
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
        <p className="md:hidden text-[11px] text-slate-400 text-center mt-2">
          ✨ Draft saved to My Pokémon. Battles earn +250 XP.
        </p>
        <p className="hidden md:block text-center text-xs text-slate-300/90 pt-1">
          Your draft selection has been saved to{' '}
          <strong className="text-amber-300">My Pokémon Collection</strong>. Battles contribute to{' '}
          <strong className="text-cyan-300">Trainer XP (+250 XP)</strong>.
        </p>
      </div>
    </div>
  );
}
