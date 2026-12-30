import { useMemo, useState } from 'react';
import {
  Check,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  Zap,
} from 'lucide-react';
import { TYPE_STYLES } from '../../data/pokemonMeta.js';
import PrimaryActionDock from '../ui/PrimaryActionDock.tsx';
import {
  getTradeEvolutionPreview,
  inferWonderRarity,
} from '../../exchange/pokeexchangeEngine.js';
import { playCapsuleSelect } from '../../audio/exchangeSfx.ts';
import {
  CAPSULE_BUBBLES,
  handleGlowPointerLeave,
  handleGlowPointerMove,
} from './exchangeCapsuleHelpers.js';

const CONFETTI_COLORS = [
  '#FACC15', // gold
  '#22D3EE', // cyan
  '#F472B6', // pink
  '#A855F7', // violet
  '#34D399', // emerald
  '#FB923C', // coral
  '#60A5FA', // sky
];

const CONFETTI_PARTICLES = Array.from({ length: 36 }, (_, idx) => {
  const angleDeg = (idx / 36) * 360 + ((idx % 3) - 1) * 7;
  const rad = (angleDeg * Math.PI) / 180;
  const dist = 115 + (idx % 5) * 38;
  const cx = Math.round(Math.cos(rad) * dist);
  const cy = Math.round(Math.sin(rad) * dist - 18);
  const cr = (idx % 2 === 0 ? 1 : -1) * (220 + (idx % 4) * 95);
  const isRibbon = idx % 3 === 0;
  return {
    id: idx,
    cx,
    cy,
    cr,
    w: isRibbon ? 11 : 7,
    h: isRibbon ? 4 : 7,
    rounded: isRibbon ? '2px' : idx % 2 === 0 ? '9999px' : '2px',
    color: CONFETTI_COLORS[idx % CONFETTI_COLORS.length],
    delay: `${((idx % 6) * 0.035).toFixed(3)}s`,
    dur: `${(0.95 + (idx % 4) * 0.14).toFixed(2)}s`,
  };
});

const STAR_SPARKLES = Array.from({ length: 20 }, (_, idx) => {
  const angleDeg = (idx / 20) * 360 + 9;
  const rad = (angleDeg * Math.PI) / 180;
  const dist = 82 + (idx % 4) * 36;
  return {
    id: idx,
    sx: Math.round(Math.cos(rad) * dist),
    sy: Math.round(Math.sin(rad) * dist),
    size: idx % 3 === 0 ? 14 : 10,
    color: idx % 2 === 0 ? '#FDE047' : '#67E8F9',
    delay: `${((idx % 5) * 0.045).toFixed(3)}s`,
    dur: `${(0.85 + (idx % 3) * 0.15).toFixed(2)}s`,
  };
});

const RARITY_BADGE_STYLES = {
  legendary:
    'bg-amber-400/20 border-amber-300/75 text-amber-200 shadow-[0_0_12px_rgba(250,204,21,0.35)]',
  epic: 'bg-violet-500/25 border-violet-300/70 text-violet-200 shadow-[0_0_12px_rgba(168,85,247,0.3)]',
  rare: 'bg-cyan-500/20 border-cyan-300/70 text-cyan-200 shadow-[0_0_10px_rgba(34,211,238,0.28)]',
  common: 'bg-slate-600/30 border-slate-400/50 text-slate-200',
};

export default function WonderTradePortalTab({
  tradeablePokemon,
  wonderSelectedId,
  setWonderSelectedId,
  wonderSpinning = false,
  wonderPhase: wonderPhaseProp,
  wonderSpinHalf = 'outgoing',
  wonderActiveSwap = null,
  onClaimWonderReward,
  onResetWonderTrade,
  busyAction,
  onLaunchWonderTrade,
  typeOptions,
  regionOptions,
  getRegionMatch,
}) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('any');
  const [regionFilter, setRegionFilter] = useState('all');
  const [sortBy, setSortBy] = useState('cp_desc');

  // Derive normalized 4-stage state machine ('idle' | 'spinning' | 'celebrating' | 'revealed')
  const tradePhase =
    wonderPhaseProp || (wonderSpinning ? 'spinning' : wonderActiveSwap?.receivedPokemon ? 'revealed' : 'idle');
  const isSpinning = tradePhase === 'spinning';
  const isCelebrating = tradePhase === 'celebrating';
  const isRevealed = tradePhase === 'revealed';
  const isResultStage = (isCelebrating || isRevealed) && Boolean(wonderActiveSwap?.receivedPokemon);

  const filteredPool = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = tradeablePokemon.filter((p) => {
      if (typeFilter !== 'any') {
        if (p.primary_type !== typeFilter && p.secondary_type !== typeFilter) return false;
      }
      if (!getRegionMatch(p.species_id || p.pokemon_id, regionFilter)) return false;
      if (q) {
        const hay = `${p.nickname || ''} ${p.display_name || ''} ${p.primary_type || ''} ${p.secondary_type || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...list];
    if (sortBy === 'cp_desc') sorted.sort((a, b) => Number(b.cp || 0) - Number(a.cp || 0));
    else if (sortBy === 'cp_asc') sorted.sort((a, b) => Number(a.cp || 0) - Number(b.cp || 0));
    else if (sortBy === 'level_desc') sorted.sort((a, b) => Number(b.level || 0) - Number(a.level || 0));
    else if (sortBy === 'name_asc') {
      sorted.sort((a, b) =>
        String(a.nickname || a.display_name).localeCompare(String(b.nickname || b.display_name))
      );
    }
    return sorted;
  }, [tradeablePokemon, search, typeFilter, regionFilter, sortBy, getRegionMatch]);

  const selectedSpecimen =
    tradeablePokemon.find((p) => p.id === wonderSelectedId) ||
    filteredPool[0] ||
    tradeablePokemon[0] ||
    null;

  const outgoingSpecimen =
    isSpinning && wonderActiveSwap?.sentPokemon ? wonderActiveSwap.sentPokemon : selectedSpecimen;

  const receivedSpecimen = wonderActiveSwap?.receivedPokemon || null;
  const receivedRarity = receivedSpecimen
    ? wonderActiveSwap?.rarity || inferWonderRarity(receivedSpecimen)
    : 'common';
  const receivedName = receivedSpecimen
    ? receivedSpecimen.nickname || receivedSpecimen.display_name
    : '';
  const selectedName = outgoingSpecimen
    ? outgoingSpecimen.nickname || outgoingSpecimen.display_name
    : 'No Specimen';
  const selectedEvo = outgoingSpecimen ? getTradeEvolutionPreview(outgoingSpecimen) : null;
  const isClaimed = Boolean(wonderActiveSwap?.claimed);

  const stabilityLabel = isSpinning
    ? '100.0% (WARPING...)'
    : isCelebrating
      ? '100.0% (SYNC LOCKED!)'
      : isRevealed
        ? '99.9% (TRANSFER COMPLETE)'
        : '99.8% (READY)';

  return (
    <section
      aria-label="Wonder Trade Portal"
      data-wonder-phase={tradePhase}
      className="space-y-4"
    >
      {/* FROSTED GLASS COSMIC WARP CHAMBER (CRIMSON / AMBER WONDER LANE) */}
      <div
        onPointerMove={handleGlowPointerMove}
        onPointerLeave={handleGlowPointerLeave}
        className="pl-exchange-glow-surface pl-lane-wonder relative overflow-hidden rounded-2xl border border-amber-400/35 bg-[#0d1422]/65 backdrop-blur-md px-4 sm:px-8 py-6 shadow-[0_8px_32px_rgba(0,0,0,0.45),0_0_28px_rgba(245,158,11,0.14)]"
      >
        {/* Subtle Glass-Capsule Top/Bottom Metallic Trim & Rising Micro-Bubbles */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-10 top-0 h-[3px] rounded-b-full bg-gradient-to-r from-transparent via-amber-400/70 to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-10 bottom-0 h-[3px] rounded-t-full bg-gradient-to-r from-transparent via-rose-500/70 to-transparent"
        />
        {CAPSULE_BUBBLES.map((b, idx) => (
          <span
            key={idx}
            aria-hidden="true"
            className="pl-capsule-bubble"
            style={{
              left: b.left,
              width: `${b.size}px`,
              height: `${b.size}px`,
              animationDelay: b.delay,
              animationDuration: b.dur,
              borderColor: 'rgba(245, 158, 11, 0.55)',
            }}
          />
        ))}
        {/* Deep Nebula & Starfield Backdrop */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-500"
          style={{
            opacity: isResultStage ? 0.92 : 0.75,
            background: isResultStage
              ? 'radial-gradient(ellipse 52% 72% at 50% 48%, rgba(250, 204, 21, 0.24) 0%, rgba(34, 211, 238, 0.22) 38%, rgba(8, 12, 27, 0) 76%)'
              : 'radial-gradient(ellipse 46% 68% at 50% 48%, rgba(124, 58, 237, 0.32) 0%, rgba(34, 211, 238, 0.16) 42%, rgba(8, 12, 27, 0) 76%)',
          }}
        />
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[480px] h-[480px] rounded-full blur-3xl transition-opacity duration-500 ${
            isSpinning ? 'opacity-45' : isResultStage ? 'opacity-40' : 'opacity-28'
          }`}
          style={{
            background: isResultStage
              ? 'conic-gradient(from 45deg, #FACC15, #22D3EE, #F59E0B, #38BDF8, #FACC15)'
              : 'conic-gradient(from 0deg, #22D3EE, #A855F7, #F59E0B, #38BDF8, #22D3EE)',
          }}
        />

        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-[260px_1fr_260px] xl:grid-cols-[290px_1fr_290px] gap-6 items-center">
          {/* LEFT TRANSLUCENT TELEMETRY PANEL */}
          <div
            className={`rounded-2xl border backdrop-blur-md p-4 space-y-3.5 shadow-[0_8px_24px_rgba(0,0,0,0.35)] transition-colors duration-300 ${
              isSpinning
                ? 'border-cyan-400/55 bg-[#071122]/80'
                : isResultStage
                  ? 'border-amber-400/40 bg-[#070d1a]/70'
                  : 'border-white/15 bg-[#070d1a]/65'
            }`}
          >
            <div className="flex justify-center">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-400/55 text-[10px] font-black uppercase tracking-[0.14em] text-amber-200">
                <Sparkles className="w-3 h-3 text-amber-300" />
                OUTGOING SPECIMEN TELEMETRY
              </span>
            </div>

            <div className="space-y-2 text-[11px] font-bold text-slate-200">
              <div className="flex items-center gap-2">
                <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span>12% SHINY CHANCE (BOOSTED)</span>
              </div>
              <div className="flex items-center gap-2">
                <RefreshCw
                  className={`w-3.5 h-3.5 text-sky-300 shrink-0 ${isSpinning ? 'animate-spin' : ''}`}
                />
                <span>INSTANT TRADE EVOLUTIONS ACTIVE</span>
              </div>
            </div>

            <div className="border-t border-slate-800/90 pt-3 space-y-2">
              <div className="text-[10px] font-black uppercase tracking-[0.14em] text-slate-400">
                WARP STABILITY:
              </div>
              <div
                className={`font-mono-num text-xs font-black ${
                  isSpinning
                    ? 'text-cyan-300'
                    : isResultStage
                      ? 'text-amber-300'
                      : 'text-emerald-400'
                }`}
              >
                {stabilityLabel}
              </div>

              {/* Mini Telemetry Bars + Ascending Line Chart */}
              <div className="grid grid-cols-[62px_1fr] gap-2 pt-1">
                <div className="rounded-lg bg-slate-950/90 border border-slate-800 p-2 space-y-1.5">
                  <div
                    className={`h-1.5 rounded-full bg-cyan-400/85 w-4/5 ${
                      isSpinning ? 'wonder-telemetry-bar' : ''
                    }`}
                  />
                  <div
                    className={`h-1.5 rounded-full bg-violet-400/80 w-full ${
                      isSpinning ? 'wonder-telemetry-bar' : ''
                    }`}
                    style={isSpinning ? { animationDelay: '0.1s' } : undefined}
                  />
                  <div
                    className={`h-1.5 rounded-full bg-amber-400/75 w-3/5 ${
                      isSpinning ? 'wonder-telemetry-bar' : ''
                    }`}
                    style={isSpinning ? { animationDelay: '0.2s' } : undefined}
                  />
                  <div
                    className={`h-1.5 rounded-full bg-emerald-400/85 w-5/6 ${
                      isSpinning ? 'wonder-telemetry-bar' : ''
                    }`}
                    style={isSpinning ? { animationDelay: '0.3s' } : undefined}
                  />
                </div>

                <div className="rounded-lg bg-slate-950/90 border border-slate-800 p-1.5 overflow-hidden">
                  <svg viewBox="0 0 120 46" className="w-full h-11" fill="none" aria-hidden="true">
                    <defs>
                      <linearGradient id="warpChartFill" x1="0" y1="0" x2="0" y2="46" gradientUnits="userSpaceOnUse">
                        <stop offset="0%" stopColor={isResultStage ? '#FACC15' : '#22D3EE'} stopOpacity="0.45" />
                        <stop offset="100%" stopColor={isResultStage ? '#FACC15' : '#22D3EE'} stopOpacity="0" />
                      </linearGradient>
                    </defs>
                    <line x1="0" y1="12" x2="120" y2="12" stroke="#1E293B" strokeWidth="1" />
                    <line x1="0" y1="26" x2="120" y2="26" stroke="#1E293B" strokeWidth="1" />
                    <line x1="0" y1="40" x2="120" y2="40" stroke="#1E293B" strokeWidth="1" />
                    <path
                      d={
                        isSpinning
                          ? 'M4 34 L22 14 L40 30 L58 10 L78 26 L98 8 L116 14 L116 44 L4 44 Z'
                          : 'M4 38 L24 34 L42 26 L62 30 L84 18 L102 12 L116 6 L116 44 L4 44 Z'
                      }
                      fill="url(#warpChartFill)"
                    />
                    <path
                      d={
                        isSpinning
                          ? 'M4 34 L22 14 L40 30 L58 10 L78 26 L98 8 L116 14'
                          : 'M4 38 L24 34 L42 26 L62 30 L84 18 L102 12 L116 6'
                      }
                      stroke={isResultStage ? '#FACC15' : '#22D3EE'}
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className={isSpinning ? 'animate-pulse' : ''}
                    />
                    <circle
                      cx="116"
                      cy={isSpinning ? '14' : '6'}
                      r="2.5"
                      fill={isResultStage ? '#FDE047' : '#67E8F9'}
                    />
                  </svg>
                </div>
              </div>
            </div>
          </div>

          {/* CENTER COSMIC WORMHOLE PORTAL, CELEBRATION BURST & PEDESTAL */}
          <div className="relative flex flex-col items-center text-center space-y-3.5">
            {/* Stage Heading & Badges */}
            {isResultStage && receivedSpecimen ? (
              <div className="space-y-1.5 wonder-reveal-pop">
                <div className="text-[10px] sm:text-[11px] font-black uppercase tracking-[0.22em] text-cyan-200">
                  WONDER TRADE COMPLETE! RECEIVED:
                </div>
                <h2 className="font-display text-2xl sm:text-4xl font-black uppercase tracking-wide bg-gradient-to-b from-amber-200 via-amber-300 to-yellow-500 bg-clip-text text-transparent drop-shadow-[0_0_20px_rgba(250,204,21,0.45)]">
                  {receivedName}
                </h2>
                <div className="font-mono-num text-xs sm:text-sm font-black text-slate-100">
                  CP {Number(receivedSpecimen.cp || 0).toLocaleString()}
                </div>

                {/* Shiny, Rarity, Type & Trade Evolution Badges */}
                <div className="flex flex-wrap items-center justify-center gap-1.5 pt-0.5">
                  {receivedSpecimen.is_shiny && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-400/25 border border-amber-300/80 text-[10px] font-black uppercase tracking-wider text-amber-200 shadow-[0_0_12px_rgba(250,204,21,0.35)]">
                      <Sparkles className="w-2.5 h-2.5 text-amber-200" />
                      SHINY
                    </span>
                  )}

                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-[10px] font-black uppercase tracking-wider ${
                      RARITY_BADGE_STYLES[receivedRarity] || RARITY_BADGE_STYLES.common
                    }`}
                  >
                    {receivedRarity.toUpperCase()}
                  </span>

                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-900/75 border border-cyan-300/45 text-[10px] font-black uppercase tracking-wider text-cyan-100">
                    {String(receivedSpecimen.primary_type || 'normal').toUpperCase()}
                    {receivedSpecimen.secondary_type
                      ? ` • ${String(receivedSpecimen.secondary_type).toUpperCase()}`
                      : ''}
                  </span>

                  {wonderActiveSwap?.evolved && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-violet-500/35 to-amber-500/30 border border-amber-300/75 text-[10px] font-black uppercase tracking-wider text-amber-100 shadow-[0_0_14px_rgba(168,85,247,0.4)]">
                      <Zap className="w-3 h-3 text-amber-300 fill-amber-300" />
                      INSTANT TRADE EVOLUTION!
                      {wonderActiveSwap.fromName && wonderActiveSwap.toName
                        ? ` (${wonderActiveSwap.fromName} → ${wonderActiveSwap.toName})`
                        : ''}
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <div>
                <div className="text-[10px] font-black uppercase tracking-[0.22em] text-slate-300">
                  {isSpinning ? 'GLOBAL WARP LINK ENGAGED:' : 'SELECTED SPECIMEN:'}
                </div>
                <h2 className="font-display text-2xl sm:text-3xl font-black uppercase tracking-wide text-white drop-shadow-[0_0_16px_rgba(34,211,238,0.35)]">
                  {isSpinning
                    ? wonderSpinHalf === 'incoming'
                      ? 'INCOMING SPECIMEN...'
                      : selectedName
                    : selectedName}
                </h2>
                {outgoingSpecimen && (
                  <div className="font-mono-num text-xs sm:text-sm font-black text-amber-300">
                    {isSpinning
                      ? wonderSpinHalf === 'incoming'
                        ? 'Materializing Mystery Specimen...'
                        : 'Converting Specimen to Warp Energy...'
                      : `CP ${Number(outgoingSpecimen.cp || 0).toLocaleString()}${
                          selectedEvo ? ' • ⚡ Evolves on Trade' : ''
                        }`}
                  </div>
                )}
              </div>
            )}

            {/* Spinning 3D Cosmic Vortex, Radial Light Rays, Celebration Burst & Holographic Pedestal */}
            <div className="relative w-64 h-64 sm:w-72 sm:h-72 flex flex-col items-center justify-center">
              {/* Soft Radial Light Rays behind the Portal Sphere (translucent, zero whiteout) */}
              <div
                aria-hidden="true"
                data-testid="wonder-radial-rays"
                className={`pointer-events-none absolute -inset-6 rounded-full wonder-radial-rays transition-opacity duration-500 ${
                  isResultStage ? 'opacity-50' : isSpinning ? 'opacity-65' : 'opacity-28'
                }`}
                style={{
                  background: isResultStage
                    ? 'repeating-conic-gradient(from 0deg, rgba(250,204,21,0.16) 0deg 8deg, transparent 8deg 24deg, rgba(34,211,238,0.14) 24deg 30deg, transparent 30deg 45deg)'
                    : 'repeating-conic-gradient(from 0deg, rgba(34,211,238,0.14) 0deg 8deg, transparent 8deg 26deg, rgba(168,85,247,0.12) 26deg 32deg, transparent 32deg 45deg)',
                  maskImage: 'radial-gradient(circle, rgba(0,0,0,0.85) 18%, rgba(0,0,0,0) 70%)',
                  WebkitMaskImage: 'radial-gradient(circle, rgba(0,0,0,0.85) 18%, rgba(0,0,0,0) 70%)',
                }}
              />

              {/* Celebration Radial Shockwave + Star Sparkles + Confetti (clamped inside outer overflow-hidden chamber) */}
              {isCelebrating && (
                <div
                  aria-hidden="true"
                  data-testid="wonder-celebration-burst"
                  className="pointer-events-none absolute inset-0 flex items-center justify-center z-20"
                >
                  {/* Radial Shockwave Ring */}
                  <div
                    className="absolute w-40 h-40 rounded-full border-2 border-amber-300/85 wonder-shockwave"
                    style={{
                      boxShadow:
                        '0 0 28px rgba(250,204,21,0.55), inset 0 0 20px rgba(34,211,238,0.45)',
                    }}
                  />
                  <div
                    className="absolute w-32 h-32 rounded-full border border-cyan-300/80 wonder-shockwave"
                    style={{ animationDelay: '0.12s' }}
                  />

                  {/* Golden-Cyan 4-Point Star Sparkles */}
                  {STAR_SPARKLES.map((star) => (
                    <svg
                      key={star.id}
                      viewBox="0 0 24 24"
                      width={star.size}
                      height={star.size}
                      className="absolute wonder-star-sparkle"
                      style={{
                        '--sx': `${star.sx}px`,
                        '--sy': `${star.sy}px`,
                        '--sdelay': star.delay,
                        '--sdur': star.dur,
                        filter: `drop-shadow(0 0 6px ${star.color})`,
                      }}
                    >
                      <path
                        d="M12 1 L14.8 9.2 L23 12 L14.8 14.8 L12 23 L9.2 14.8 L1 12 L9.2 9.2 Z"
                        fill={star.color}
                      />
                    </svg>
                  ))}

                  {/* Colorful Confetti Burst */}
                  {CONFETTI_PARTICLES.map((c) => (
                    <span
                      key={c.id}
                      className="absolute wonder-confetti-piece"
                      style={{
                        width: `${c.w}px`,
                        height: `${c.h}px`,
                        borderRadius: c.rounded,
                        backgroundColor: c.color,
                        '--cx': `${c.cx}px`,
                        '--cy': `${c.cy}px`,
                        '--cr': `${c.cr}deg`,
                        '--cdelay': c.delay,
                        '--cdur': c.dur,
                      }}
                    />
                  ))}
                </div>
              )}

              {/* Persistent Subtle Sparkle Ring on Revealed Stage */}
              {isResultStage && !isCelebrating && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 flex items-center justify-center"
                >
                  <div
                    className="w-60 h-60 rounded-full opacity-55 pokeexchange-vortex-ring"
                    style={{
                      background:
                        'conic-gradient(from 0deg, transparent 0deg, rgba(250,204,21,0.34) 70deg, transparent 140deg, rgba(34,211,238,0.34) 240deg, transparent 360deg)',
                    }}
                  />
                </div>
              )}

              {/* 3D Rotating Portal Sphere & Holographic Rings */}
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-0 flex items-center justify-center ${
                  isSpinning ? 'wonder-portal-spin-3d' : ''
                }`}
              >
                {/* Outer Cosmic Vortex Spiral */}
                <div
                  className={`absolute inset-0 rounded-full border-2 border-dashed transition-colors duration-300 ${
                    isResultStage
                      ? 'border-amber-300/70 pokeexchange-vortex-ring'
                      : isSpinning
                        ? 'border-cyan-300/85 pokeexchange-vortex-ring-warp'
                        : 'border-violet-400/50 pokeexchange-vortex-ring'
                  }`}
                  style={{
                    boxShadow: isResultStage
                      ? '0 0 56px rgba(250, 204, 21, 0.32), inset 0 0 42px rgba(34, 211, 238, 0.28)'
                      : '0 0 56px rgba(139, 92, 246, 0.32), inset 0 0 42px rgba(34, 211, 238, 0.24)',
                    background: isResultStage
                      ? 'radial-gradient(circle, rgba(250,204,21,0.22) 0%, rgba(34,211,238,0.18) 46%, transparent 72%)'
                      : 'radial-gradient(circle, rgba(168,85,247,0.22) 0%, rgba(34,211,238,0.16) 45%, transparent 72%)',
                  }}
                />

                {/* Counter-rotating Inner Nebula Ring */}
                <div
                  className={`absolute inset-4 rounded-full border transition-colors duration-300 ${
                    isResultStage
                      ? 'border-cyan-300/75 pokeexchange-vortex-ring-rev'
                      : isSpinning
                        ? 'border-amber-300/80 pokeexchange-vortex-ring-warp'
                        : 'border-cyan-300/60 pokeexchange-vortex-ring-rev'
                  }`}
                  style={{
                    boxShadow: isResultStage
                      ? 'inset 0 0 28px rgba(250, 204, 21, 0.26)'
                      : 'inset 0 0 28px rgba(217, 70, 239, 0.28)',
                  }}
                />

                {/* Translucent Frosted Glass Energy Ring */}
                <div
                  className="absolute inset-8 rounded-full border border-white/25 bg-white/[0.03] backdrop-blur-[2px] shadow-[inset_0_1px_12px_rgba(255,255,255,0.18)]"
                />

                {/* Tilted Gold & Cyan Orbital Energy Ribbons */}
                <div
                  className={`absolute w-56 h-20 rounded-[50%] border-2 -rotate-12 ${
                    isResultStage
                      ? 'border-amber-300/80 shadow-[0_0_24px_rgba(250,204,21,0.45)]'
                      : 'border-cyan-300/65 shadow-[0_0_24px_rgba(34,211,238,0.4)]'
                  } ${isSpinning ? 'wonder-ribbon-spin' : ''}`}
                />
                <div
                  className={`absolute w-52 h-20 rounded-[50%] border-2 rotate-12 ${
                    isResultStage
                      ? 'border-cyan-300/75 shadow-[0_0_20px_rgba(34,211,238,0.42)]'
                      : 'border-amber-300/45 shadow-[0_0_18px_rgba(250,204,21,0.28)]'
                  } ${isSpinning ? 'wonder-ribbon-spin' : ''}`}
                  style={isSpinning ? { animationDirection: 'reverse' } : undefined}
                />
              </div>

              {/* Peak Cyan-Gold Swirling Energy Orb during Spin */}
              {isSpinning && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute z-10 w-24 h-24 rounded-full wonder-light-orb"
                  style={{
                    background:
                      'radial-gradient(circle, rgba(255,255,255,0.88) 0%, rgba(250,204,21,0.72) 38%, rgba(34,211,238,0.55) 68%, transparent 100%)',
                    boxShadow:
                      '0 0 36px rgba(34,211,238,0.65), 0 0 54px rgba(250,204,21,0.45)',
                  }}
                />
              )}

              {/* Active Pokémon Sprite / Silhouette on Central Pedestal */}
              <div className="relative z-10 flex items-center justify-center h-36 w-36">
                {isResultStage && receivedSpecimen ? (
                  <img
                    key={`revealed-${receivedSpecimen.id || receivedSpecimen.species_id}`}
                    src={receivedSpecimen.artwork_url}
                    alt={receivedSpecimen.display_name}
                    className="w-36 h-36 sm:w-40 sm:h-40 object-contain drop-shadow-[0_14px_26px_rgba(0,0,0,0.78)] wonder-reveal-pop pokeexchange-float"
                  />
                ) : isSpinning && wonderSpinHalf === 'incoming' && receivedSpecimen ? (
                  <img
                    key={`incoming-sil-${receivedSpecimen.species_id}`}
                    src={receivedSpecimen.artwork_url}
                    alt="Incoming Mystery Pokémon"
                    className="w-32 h-32 sm:w-36 sm:h-36 object-contain wonder-incoming-materialize"
                  />
                ) : outgoingSpecimen ? (
                  <img
                    key={`outgoing-${outgoingSpecimen.id}-${isSpinning ? 'spin' : 'idle'}`}
                    src={outgoingSpecimen.artwork_url}
                    alt={outgoingSpecimen.display_name}
                    className={`w-32 h-32 sm:w-36 sm:h-36 object-contain drop-shadow-[0_12px_24px_rgba(0,0,0,0.75)] ${
                      isSpinning ? 'wonder-outgoing-absorb' : 'pokeexchange-float'
                    }`}
                  />
                ) : (
                  <Sparkles className="w-14 h-14 text-amber-300/65" />
                )}
              </div>

              {/* Holographic Cyan / Gold-Cyan Pedestal Base */}
              <div
                aria-hidden="true"
                className="relative z-10 -mt-3 w-48 h-12 flex items-center justify-center pointer-events-none"
              >
                <div
                  className={`absolute inset-0 rounded-[50%] border-2 transition-all duration-300 ${
                    isResultStage ? 'border-amber-300/90' : 'border-cyan-300/85'
                  }`}
                  style={{
                    background: isResultStage
                      ? 'radial-gradient(ellipse at center, rgba(250,204,21,0.58) 0%, rgba(34,211,238,0.28) 58%, transparent 82%)'
                      : 'radial-gradient(ellipse at center, rgba(34,211,238,0.55) 0%, rgba(56,189,248,0.2) 60%, transparent 80%)',
                    boxShadow: isResultStage
                      ? '0 0 30px rgba(250,204,21,0.55), inset 0 0 14px rgba(255,255,255,0.45)'
                      : '0 0 28px rgba(34,211,238,0.6), inset 0 0 14px rgba(255,255,255,0.4)',
                  }}
                />
                <div
                  className={`absolute inset-x-6 inset-y-2.5 rounded-[50%] ${
                    isResultStage ? 'bg-amber-300/45' : 'bg-cyan-300/45'
                  }`}
                />
                {/* Grounded Soft Contact AO Disc beneath Pedestal */}
                <div className="pl-soft-ao-floor absolute -bottom-3.5 inset-x-2 h-6 rounded-[50%]" />
              </div>
            </div>

            {/* MAIN CTA BUTTON (IDLE -> SPINNING -> CLAIM -> TRADE AGAIN) */}
            {isResultStage && receivedSpecimen ? (
              !isClaimed ? (
                <button
                  type="button"
                  onClick={() => onClaimWonderReward?.()}
                  className="w-full max-w-md min-h-[54px] px-6 py-3 rounded-2xl border border-amber-200/85 bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-500 hover:brightness-110 text-slate-950 shadow-[0_0_32px_rgba(250,204,21,0.45)] transition-all cursor-pointer"
                >
                  <div className="font-display text-sm sm:text-base font-black uppercase tracking-[0.1em] inline-flex items-center justify-center gap-2">
                    <Check className="w-4 h-4 stroke-[3]" />
                    ✓ CLAIM &amp; ADD TO MY POKÉMON
                  </div>
                  <div className="text-[11px] font-bold text-slate-900/80 mt-0.5 truncate">
                    Successfully transferred from Global Warp Link • Added to My Pokémon
                  </div>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onResetWonderTrade?.()}
                  className="w-full max-w-md min-h-[54px] px-6 py-3 rounded-2xl border border-cyan-300/75 bg-gradient-to-r from-cyan-400 via-sky-400 to-amber-400 hover:brightness-110 text-slate-950 shadow-[0_0_28px_rgba(34,211,238,0.38)] transition-all cursor-pointer"
                >
                  <div className="font-display text-sm sm:text-base font-black uppercase tracking-[0.12em] inline-flex items-center justify-center gap-2">
                    <RefreshCw className="w-4 h-4 stroke-[2.8]" />
                    TRADE AGAIN
                  </div>
                  <div className="text-[11px] font-bold text-slate-900/80 mt-0.5 truncate">
                    {receivedName} is saved in My Pokémon • Ready for another Wonder Trade
                  </div>
                </button>
              )
            ) : (
              <button
                type="button"
                disabled={busyAction || isSpinning || !outgoingSpecimen}
                onClick={() => onLaunchWonderTrade(outgoingSpecimen)}
                className="w-full max-w-md min-h-[54px] px-6 py-3 rounded-2xl border border-amber-300/75 bg-gradient-to-r from-amber-500/90 via-amber-400/85 to-purple-600/90 hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed text-white shadow-[0_0_34px_rgba(245,158,11,0.34),0_0_24px_rgba(168,85,247,0.3)] transition-all cursor-pointer"
              >
                <div className="font-display text-sm sm:text-base font-black uppercase tracking-[0.12em] inline-flex items-center justify-center gap-2 drop-shadow-sm">
                  {isSpinning ? (
                    <Loader2 className="w-4 h-4 animate-spin text-amber-100" />
                  ) : (
                    <Zap className="w-4 h-4 fill-amber-200 text-amber-200" />
                  )}
                  {isSpinning ? 'WARPING SPECIMEN...' : 'INITIATE WONDER TRADE SWAP'}
                </div>
                <div className="text-[11px] font-semibold text-amber-50/90 mt-0.5 truncate">
                  {isSpinning
                    ? `Transmitting ${selectedName} through the Global Warp Link...`
                    : `Sends ${selectedName} into the Global Warp Link • Receives Surprise Pokémon`}
                </div>
              </button>
            )}
          </div>

          {/* RIGHT TRANSLUCENT TELEMETRY PANEL */}
          <div
            className={`rounded-2xl border backdrop-blur-md p-4 space-y-3.5 shadow-[0_8px_24px_rgba(0,0,0,0.35)] transition-colors duration-300 ${
              isSpinning
                ? 'border-violet-400/60 bg-[#0b0d24]/80'
                : isResultStage
                  ? 'border-cyan-400/40 bg-[#070d1a]/70'
                  : 'border-white/15 bg-[#070d1a]/65'
            }`}
          >
            <div className="flex justify-center">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-violet-500/20 border border-violet-400/55 text-[10px] font-black uppercase tracking-[0.14em] text-violet-200">
                POSSIBLE MYSTERY POOL
              </span>
            </div>

            <div className="space-y-1.5 text-[11px] font-bold text-slate-200">
              <div className="flex items-center gap-2">
                <Sparkles className="w-3.5 h-3.5 text-violet-300 shrink-0" />
                <span>LEGENDARIES,</span>
              </div>
              <div className="flex items-center gap-2">
                <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span>SHINIES &amp; STARTERS</span>
              </div>
            </div>

            <div className="border-t border-slate-800/90 pt-3 space-y-2">
              <div className="text-[10px] font-black uppercase tracking-[0.14em] text-slate-400">
                MYSTERY REWARD ODDS:
              </div>

              <div className="space-y-1 text-xs font-mono-num">
                {[
                  { key: 'common', tier: 'Common', pct: '55%', color: 'text-slate-300' },
                  { key: 'rare', tier: 'Rare', pct: '30%', color: 'text-cyan-300' },
                  { key: 'epic', tier: 'Epic', pct: '12%', color: 'text-violet-300' },
                  { key: 'legendary', tier: 'Legendary', pct: '3%', color: 'text-amber-300' },
                ].map((row, idx) => {
                  const isMatchedRarity = isResultStage && receivedRarity === row.key;
                  return (
                    <div
                      key={row.tier}
                      className={`flex items-center justify-between px-2 py-0.5 rounded-lg border transition-colors ${
                        isMatchedRarity
                          ? 'bg-amber-400/18 border-amber-300/60'
                          : isSpinning
                            ? 'wonder-odds-row-pulse border-transparent'
                            : 'border-transparent'
                      }`}
                      style={isSpinning ? { animationDelay: `${idx * 0.13}s` } : undefined}
                    >
                      <span className="text-slate-300 font-sans text-[11px] font-semibold">
                        {row.tier}
                      </span>
                      <span className={`font-black ${row.color}`}>{row.pct}</span>
                    </div>
                  );
                })}
              </div>

              {/* Waveform & Mini Radar Decoration */}
              <div className="flex items-center justify-between gap-2 pt-1">
                <svg viewBox="0 0 110 22" className="flex-1 h-5" fill="none" aria-hidden="true">
                  <path
                    d="M2 11 H18 L24 5 L30 17 L36 3 L42 19 L48 7 L54 15 L60 11 H108"
                    stroke={isResultStage ? '#FACC15' : '#A855F7'}
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className={isSpinning ? 'animate-pulse' : ''}
                  />
                </svg>
                <div className="w-9 h-9 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-center shrink-0">
                  <div
                    className={`w-6 h-6 rounded-full border border-cyan-400/50 flex items-center justify-center ${
                      isSpinning ? 'animate-spin' : ''
                    }`}
                  >
                    <div className="w-2.5 h-2.5 rounded-full border border-violet-400/75 border-t-amber-300" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* LOWER CHOOSE POKÉMON TO SEND GRID */}
      <div className="rounded-2xl border border-white/15 bg-[#0d1422]/60 backdrop-blur-md p-4 space-y-3.5 shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <h3 className="font-display text-xs sm:text-sm font-black uppercase tracking-[0.14em] text-slate-200">
            CHOOSE POKÉMON TO SEND ({filteredPool.length} ELIGIBLE)
          </h3>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                disabled={isSpinning}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search eligible Pokémon..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#070D19] border border-slate-700/90 text-xs text-white placeholder-slate-500 outline-none focus:border-amber-400 disabled:opacity-50"
              />
            </div>

            <select
              value={typeFilter}
              disabled={isSpinning}
              onChange={(e) => setTypeFilter(e.target.value)}
              aria-label="Filter Wonder Trade Pokémon by type"
              className="px-2.5 py-1.5 rounded-lg bg-[#070D19] border border-slate-700/90 text-[11px] font-bold text-slate-200 uppercase cursor-pointer outline-none focus:border-amber-400 disabled:opacity-50"
            >
              {typeOptions.map((t) => (
                <option key={t} value={t}>
                  {t === 'any' ? 'ALL TYPES' : t.toUpperCase()}
                </option>
              ))}
            </select>

            <select
              value={regionFilter}
              disabled={isSpinning}
              onChange={(e) => setRegionFilter(e.target.value)}
              aria-label="Filter Wonder Trade Pokémon by region"
              className="px-2.5 py-1.5 rounded-lg bg-[#070D19] border border-slate-700/90 text-[11px] font-bold text-slate-200 uppercase cursor-pointer outline-none focus:border-amber-400 disabled:opacity-50"
            >
              {regionOptions.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>

            <select
              value={sortBy}
              disabled={isSpinning}
              onChange={(e) => setSortBy(e.target.value)}
              aria-label="Sort Wonder Trade Pokémon"
              className="px-2.5 py-1.5 rounded-lg bg-[#070D19] border border-slate-700/90 text-[11px] font-bold text-slate-200 uppercase cursor-pointer outline-none focus:border-amber-400 disabled:opacity-50"
            >
              <option value="cp_desc">SORT BY CP</option>
              <option value="cp_asc">CP: LOW TO HIGH</option>
              <option value="level_desc">LEVEL: HIGH TO LOW</option>
              <option value="name_asc">NAME: A–Z</option>
            </select>
          </div>
        </div>

        {filteredPool.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 py-10 text-center text-xs text-slate-400">
            {tradeablePokemon.length === 0
              ? 'All your Pokémon are currently in your Active Squad, Favorited, or Trade-Locked. Unlock one in My Squad to Wonder Trade!'
              : 'No eligible Pokémon match your current Wonder Trade filters.'}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-2.5 max-h-[340px] overflow-y-auto pr-1">
            {filteredPool.map((p) => {
              const active = !isResultStage && selectedSpecimen?.id === p.id;
              const t1 = TYPE_STYLES[p.primary_type] || TYPE_STYLES.normal;
              const t2 = p.secondary_type ? TYPE_STYLES[p.secondary_type] || TYPE_STYLES.normal : null;
              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={isSpinning}
                  onPointerMove={handleGlowPointerMove}
                  onPointerLeave={handleGlowPointerLeave}
                  onClick={() => {
                    playCapsuleSelect();
                    setWonderSelectedId(p.id);
                  }}
                  className={`pl-exchange-glow-surface pl-lane-wonder relative rounded-xl border px-2.5 py-2.5 text-left flex items-center gap-2.5 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                    active
                      ? 'border-amber-400 bg-amber-500/15 shadow-[0_0_20px_rgba(251,191,36,0.25)]'
                      : p.is_shiny
                        ? 'border-amber-400/45 bg-amber-950/25 hover:border-amber-400/80'
                        : 'border-white/12 bg-[#070d1a]/65 hover:border-amber-400/45 hover:bg-[#111b30]/70'
                  }`}
                >
                  <img
                    src={p.artwork_url}
                    alt={p.display_name}
                    className="w-11 h-11 object-contain shrink-0 drop-shadow-[0_4px_8px_rgba(0,0,0,0.6)]"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-baseline justify-between gap-1">
                      <span className="text-xs font-black text-white truncate">
                        {p.nickname || p.display_name}
                      </span>
                      <span className="font-mono-num text-[10px] font-bold text-amber-300 shrink-0">
                        CP {Number(p.cp || 0).toLocaleString()}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 flex-wrap">
                      <span
                        className={`px-1.5 py-0.2 rounded text-[8px] font-black uppercase border ${t1.bg} ${t1.text} ${t1.border}`}
                      >
                        {t1.label}
                      </span>
                      {t2 && (
                        <span
                          className={`px-1.5 py-0.2 rounded text-[8px] font-black uppercase border ${t2.bg} ${t2.text} ${t2.border}`}
                        >
                          {t2.label}
                        </span>
                      )}
                    </div>
                  </div>

                  {active && (
                    <span
                      aria-label="Selected Specimen"
                      className="absolute bottom-1.5 right-1.5 w-4 h-4 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center shadow-[0_0_10px_rgba(251,191,36,0.7)]"
                    >
                      <Check className="w-2.5 h-2.5 stroke-[3]" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {isResultStage && receivedSpecimen ? (
        <PrimaryActionDock
          dockTestId="exchange-wonder-trade-dock"
          testId="exchange-confirm-trade-btn"
          variant={!isClaimed ? 'amber' : 'cyan'}
          label={!isClaimed ? 'CLAIM & ADD TO MY POKÉMON' : 'TRADE AGAIN'}
          sublabel={
            !isClaimed
              ? `Received ${receivedName} • Add to PokéBox Storage`
              : `${receivedName} saved • Ready for another Wonder Trade`
          }
          icon={!isClaimed ? <Check className="w-4 h-4" /> : <RefreshCw className="w-4 h-4" />}
          onClick={() => (!isClaimed ? onClaimWonderReward?.() : onResetWonderTrade?.())}
        />
      ) : (
        <PrimaryActionDock
          dockTestId="exchange-wonder-trade-dock"
          testId="exchange-confirm-trade-btn"
          variant="amber"
          disabled={busyAction || isSpinning || !outgoingSpecimen}
          loading={isSpinning}
          loadingLabel="WARPING SPECIMEN..."
          label="CONFIRM TRADE · WONDER SWAP"
          disabledLabel="SELECT A POKÉMON BELOW TO CONFIRM TRADE"
          sublabel={
            outgoingSpecimen
              ? `Sends ${selectedName} into Global Warp Link • Receives Surprise Pokémon`
              : 'Pick an eligible specimen from your collection below'
          }
          icon={<Zap className="w-4 h-4" />}
          onClick={() => outgoingSpecimen && onLaunchWonderTrade?.(outgoingSpecimen)}
        />
      )}
      <div className="h-32 sm:h-28" aria-hidden="true" />
    </section>
  );
}
