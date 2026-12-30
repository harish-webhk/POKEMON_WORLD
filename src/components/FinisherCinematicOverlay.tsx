import React, { useEffect, useRef } from 'react';
import { FastForward, Sparkles, Swords, Trophy, Zap } from 'lucide-react';
import {
  CinematicKoMode,
  FinisherParticlePool,
  UltraFinisherPhase,
  resolveTypeVfxProfile,
} from '../lib/finisherCinematic.ts';

export interface FinisherCinematicOverlayProps {
  mode?: 'auto-battle' | 'arena-3d' | 'arena-battle' | 'raid';
  cinematicMode?: CinematicKoMode;
  phase: UltraFinisherPhase;
  isMatchEnd: boolean;
  canSkip: boolean;
  isPaused?: boolean;
  reducedMotion?: boolean;
  winnerName: string;
  winnerPokemonId?: number;
  winnerBaseSpeciesId?: number | null;
  winnerArtworkUrl?: string | null;
  winnerHpPct?: number | null;
  loserName?: string;
  finishingMoveName?: string | null;
  finishingMoveType?: string | null;
  scoreLabel?: string | null;
  eyebrowLabel?: string | null;
  calloutTag?: string | null;
  impactFlashActive?: boolean;
  recallProgress?: number;
  exitFadeProgress?: number;
  isPlayerWinner: boolean;
  winnerSide?: 'A' | 'B' | 'p1' | 'p2';
  /** Normalized 0..1 positions for canvas VFX, recall beam & spotlight cone */
  impactNormX?: number;
  impactNormY?: number;
  winnerNormX?: number;
  winnerNormY?: number;
  loserNormX?: number;
  loserNormY?: number;
  testId?: string;
  onSkip?: () => void;
}

const MOVE_TYPE_BADGE_STYLES: Record<string, string> = {
  psychic:
    'border-fuchsia-400/70 bg-fuchsia-950/75 text-fuchsia-200 shadow-[0_0_24px_rgba(232,121,249,0.45)]',
  flying:
    'border-sky-300/70 bg-sky-950/75 text-sky-100 shadow-[0_0_24px_rgba(56,189,248,0.45)]',
  dragon:
    'border-indigo-400/70 bg-indigo-950/75 text-indigo-100 shadow-[0_0_24px_rgba(129,140,248,0.45)]',
  fire:
    'border-orange-400/70 bg-orange-950/75 text-orange-100 shadow-[0_0_24px_rgba(251,146,60,0.45)]',
  water:
    'border-cyan-300/70 bg-cyan-950/75 text-cyan-100 shadow-[0_0_24px_rgba(34,211,238,0.45)]',
  electric:
    'border-yellow-300/75 bg-amber-950/75 text-yellow-100 shadow-[0_0_24px_rgba(250,204,21,0.45)]',
  grass:
    'border-emerald-400/70 bg-emerald-950/75 text-emerald-100 shadow-[0_0_24px_rgba(52,211,153,0.45)]',
  ice:
    'border-cyan-200/75 bg-cyan-950/75 text-cyan-50 shadow-[0_0_24px_rgba(103,232,249,0.45)]',
  ghost:
    'border-purple-400/70 bg-purple-950/75 text-purple-100 shadow-[0_0_24px_rgba(168,85,247,0.45)]',
  dark:
    'border-violet-400/70 bg-slate-950/80 text-violet-100 shadow-[0_0_24px_rgba(139,92,246,0.45)]',
  fighting:
    'border-rose-400/70 bg-rose-950/75 text-rose-100 shadow-[0_0_24px_rgba(244,63,94,0.45)]',
  ground:
    'border-amber-400/70 bg-amber-950/75 text-amber-100 shadow-[0_0_24px_rgba(245,158,11,0.45)]',
  steel:
    'border-slate-300/70 bg-slate-900/80 text-slate-100 shadow-[0_0_24px_rgba(148,163,184,0.4)]',
  fairy:
    'border-pink-400/70 bg-pink-950/75 text-pink-100 shadow-[0_0_24px_rgba(244,114,182,0.45)]',
};

function resolveOfficialArtwork(
  explicitUrl?: string | null,
  pokemonId?: number,
  baseSpeciesId?: number | null
): string | null {
  if (explicitUrl && typeof explicitUrl === 'string' && explicitUrl.trim()) {
    return explicitUrl;
  }
  const id = Math.floor(Number(pokemonId || baseSpeciesId || 0));
  if (!Number.isFinite(id) || id <= 0) return null;
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png`;
}

/**
 * Unified V2 "Ultra Cinema" K.O. Finisher Overlay shared by:
 *  - Auto Battle Arena (`PokéDraft /draft/:id` & `PokéAuction /auction/:id`, `mode="auto-battle"`)
 *  - Arena 3D (`Arena3DFinisherOverlay`, `mode="arena-3d"`)
 *
 * All React hooks sit strictly above the early return. Zero per-frame React state updates:
 * pooled type-tinted VFX particles run in a dedicated lightweight `<canvas>` loop.
 */
export default function FinisherCinematicOverlay({
  mode = 'auto-battle',
  cinematicMode = 'full',
  phase = 'none',
  isMatchEnd = false,
  canSkip = false,
  isPaused = false,
  reducedMotion = false,
  winnerName = 'Pokémon',
  winnerPokemonId,
  winnerBaseSpeciesId,
  winnerArtworkUrl = null,
  winnerHpPct = null,
  loserName = '',
  finishingMoveName = null,
  finishingMoveType = 'normal',
  scoreLabel = null,
  eyebrowLabel = null,
  calloutTag = null,
  impactFlashActive = false,
  recallProgress = 0,
  exitFadeProgress = 0,
  isPlayerWinner = true,
  winnerSide = 'A',
  impactNormX = 0.5,
  impactNormY = 0.54,
  winnerNormX = 0.3,
  winnerNormY = 0.62,
  loserNormX = 0.72,
  loserNormY = 0.62,
  testId,
  onSkip,
}: FinisherCinematicOverlayProps) {
  const vfxCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const poolRef = useRef<FinisherParticlePool | null>(null);
  const phaseRef = useRef<UltraFinisherPhase>(phase);
  const pausedRef = useRef<boolean>(isPaused);
  const impactBurstKeyRef = useRef<string>('');

  phaseRef.current = phase;
  pausedRef.current = isPaused;

  const active = phase !== 'none';
  const isFadingOut = phase === 'fade_out' || phase === 'exit_fade';
  const showVfxCanvas = active && !reducedMotion && cinematicMode !== 'off';

  // Pooled `<canvas>` Type-Tinted VFX & Celebration Confetti Loop (0 allocations/frame)
  useEffect(() => {
    if (!showVfxCanvas || typeof window === 'undefined') {
      poolRef.current?.clear();
      impactBurstKeyRef.current = '';
      return undefined;
    }

    const canvas = vfxCanvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    const isMobile = window.innerWidth < 640;
    const dpr = Math.min(isMobile ? 1.5 : 2, window.devicePixelRatio || 1);
    const pool = new FinisherParticlePool(isMobile);
    poolRef.current = pool;

    let cssW = 960;
    let cssH = 540;
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      cssW = Math.max(320, Math.round(rect.width || 960));
      cssH = Math.max(180, Math.round(rect.height || 540));
      const bw = Math.round(cssW * dpr);
      const bh = Math.round(cssH * dpr);
      if (canvas.width !== bw || canvas.height !== bh) {
        canvas.width = bw;
        canvas.height = bh;
      }
    };
    resize();

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(canvas);

    let rafId = 0;
    let lastTs = performance.now();
    let sparkAccum = 0;

    const tick = (now: number) => {
      const dtSec = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;

      if (!pausedRef.current) {
        const curPhase = phaseRef.current;
        if (curPhase === 'hitstop_impact' || curPhase === 'slowmo_impact') {
          const burstKey = `${isMatchEnd ? 'end' : 'mid'}:${finishingMoveType}:${finishingMoveName}`;
          if (impactBurstKeyRef.current !== burstKey) {
            impactBurstKeyRef.current = burstKey;
            pool.spawnImpactBurst(
              cssW * Math.max(0.15, Math.min(0.85, impactNormX)),
              cssH * Math.max(0.2, Math.min(0.82, impactNormY)),
              String(finishingMoveType || 'normal'),
              isMatchEnd ? 1.15 : 0.72
            );
          }
        } else if (curPhase === 'winner_spotlight' && isMatchEnd) {
          sparkAccum += dtSec;
          const interval = isMobile ? 0.14 : 0.07;
          if (sparkAccum >= interval) {
            sparkAccum = 0;
            pool.spawnSpotlightSpark(cssW, cssH, isPlayerWinner);
          }
        }

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, cssW, cssH);
        pool.stepAndDraw(ctx, dtSec);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      pool.clear();
      poolRef.current = null;
      impactBurstKeyRef.current = '';
    };
  }, [
    showVfxCanvas,
    isMatchEnd,
    finishingMoveType,
    finishingMoveName,
    impactNormX,
    impactNormY,
    isPlayerWinner,
  ]);

  if (!active) return null;

  const cleanWinner = String(winnerName || 'Pokémon')
    .replace(/^★\s*/, '')
    .toUpperCase();
  const cleanLoser = String(loserName || '')
    .replace(/^★\s*/, '')
    .toUpperCase();
  const cleanMove = finishingMoveName ? String(finishingMoveName).toUpperCase() : null;
  const moveTypeKey = String(finishingMoveType || 'normal').toLowerCase();
  const typeProfile = resolveTypeVfxProfile(moveTypeKey);
  const moveBadgeClass =
    MOVE_TYPE_BADGE_STYLES[moveTypeKey] ||
    'border-cyan-300/70 bg-[#0d1422]/80 text-cyan-100 shadow-[0_0_24px_rgba(34,211,238,0.4)]';

  const isWinnerLeft = winnerSide === 'A' || winnerSide === 'p1';
  const showCutIn =
    phase === 'anticipation_cutin' && isMatchEnd && cinematicMode === 'full';
  const showImpactFrame =
    Boolean(impactFlashActive) && !reducedMotion && isMatchEnd && cinematicMode === 'full';
  const showFinalMoveBadge =
    (phase === 'slowmo_impact' || phase === 'hitstop_impact') &&
    Boolean(cleanMove) &&
    cinematicMode !== 'off';
  const showKoStamp = phase === 'ko_recall';
  const showBreathScrim = phase === 'dramatic_breath' && isMatchEnd;
  const showWinnerBanner =
    (phase === 'winner_spotlight' || isFadingOut) && isMatchEnd && cinematicMode !== 'off';
  const showAutoRecallVortex =
    mode === 'auto-battle' && phase === 'ko_recall' && cinematicMode !== 'off';

  const artworkSrc = resolveOfficialArtwork(
    winnerArtworkUrl,
    winnerPokemonId,
    winnerBaseSpeciesId
  );

  const resolvedEyebrow =
    eyebrowLabel && eyebrowLabel.trim()
      ? eyebrowLabel.trim().toUpperCase()
      : isPlayerWinner
        ? 'MATCH VICTORY • CHAMPION'
        : 'DEFEAT';

  const hpRibbonSegment =
    typeof winnerHpPct === 'number' && Number.isFinite(winnerHpPct) && winnerHpPct > 0
      ? ` • ${Math.round(winnerHpPct)}% HP LEFT`
      : '';

  // Offset Winner Banner opposite the winning fighter so it sits cleanly in open sky
  const bannerAlignClass = isWinnerLeft
    ? 'items-center sm:items-end sm:pr-8 lg:pr-12'
    : 'items-center sm:items-start sm:pl-8 lg:pl-12';

  const letterboxTopHeight = isMatchEnd ? 'h-[9%] sm:h-[10.5%]' : 'h-[7%] sm:h-[8%]';
  const letterboxBottomHeight = isMatchEnd
    ? 'h-[10%] sm:h-[11%] min-h-[48px]'
    : 'h-[8%] sm:h-[9%] min-h-[46px]';

  const handleTapOverlay = () => {
    if (canSkip && !isFadingOut && typeof onSkip === 'function') {
      onSkip();
    }
  };

  return (
    <div
      data-testid={
        testId ||
        (mode === 'arena-3d'
          ? 'arena-3d-finisher-overlay'
          : mode === 'arena-battle'
            ? 'arena-battle-finisher-overlay'
            : 'finisher-cinematic-overlay')
      }
      data-finisher-phase={phase}
      data-finisher-mode={mode}
      data-cinematic-setting={cinematicMode}
      onClick={handleTapOverlay}
      className={`absolute inset-0 z-30 overflow-hidden select-none ${
        canSkip && !isFadingOut ? 'pointer-events-auto cursor-pointer' : 'pointer-events-none'
      }`}
    >
      {/* POOLED TYPE-TINTED VFX + SPOTLIGHT SPARKS CANVAS */}
      {showVfxCanvas && (
        <canvas
          ref={vfxCanvasRef}
          aria-hidden="true"
          data-testid="finisher-vfx-canvas"
          className="pointer-events-none absolute inset-0 z-10 w-full h-full block"
        />
      )}

      {/* PHASE 0: SLANTED (-4deg) ANIME ANTICIPATION CUT-IN BANNER (Match-End 'full' only) */}
      {showCutIn && (
        <div
          data-testid="finisher-cutin-banner"
          className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center px-4"
        >
          <div
            className="relative w-[114%] -mx-[7%] py-3 sm:py-4 border-y-2 border-white/75 shadow-[0_0_50px_rgba(0,0,0,0.85)] overflow-hidden"
            style={{
              transform: reducedMotion ? 'none' : 'rotate(-4deg)',
              background:
                'linear-gradient(105deg, rgba(6, 12, 26, 0.94) 0%, rgba(13, 24, 46, 0.88) 48%, rgba(6, 12, 26, 0.94) 100%)',
            }}
          >
            {/* Type-tinted anime speed streaks */}
            <div
              aria-hidden="true"
              className={`absolute inset-0 opacity-35 bg-gradient-to-r ${typeProfile.bannerGradient}`}
            />
            {!reducedMotion && (
              <div
                aria-hidden="true"
                className="absolute inset-0 opacity-30"
                style={{
                  backgroundImage:
                    'repeating-linear-gradient(180deg, rgba(255,255,255,0.28) 0px, rgba(255,255,255,0.28) 2px, transparent 2px, transparent 10px)',
                }}
              />
            )}

            <div className="relative z-10 max-w-4xl mx-auto px-8 sm:px-14 flex items-center justify-center gap-4 sm:gap-6">
              {artworkSrc && (
                <img
                  src={artworkSrc}
                  alt={cleanWinner}
                  onError={(e) => {
                    const fallbackId = Math.floor(Number(winnerBaseSpeciesId || winnerPokemonId || 25));
                    const fallbackUrl = `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${fallbackId}.png`;
                    if (e.currentTarget.src !== fallbackUrl) {
                      e.currentTarget.src = fallbackUrl;
                    }
                  }}
                  className="w-16 h-16 sm:w-24 sm:h-24 object-contain drop-shadow-[0_0_24px_rgba(255,255,255,0.65)] shrink-0"
                />
              )}
              <div className="min-w-0 text-left">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 border border-white/30 text-[9px] sm:text-[10px] font-black uppercase tracking-[0.22em] text-amber-200 mb-1">
                  <Sparkles className="w-3 h-3 shrink-0" />
                  <span>FINISHING CLIMAX</span>
                </div>
                <div className="font-display text-lg sm:text-3xl lg:text-4xl font-black italic uppercase tracking-wider text-white drop-shadow-[0_3px_14px_rgba(0,0,0,0.85)] truncate">
                  {cleanWinner} — {cleanMove || 'FINAL BLOW'}!
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PHASE 1: SINGLE NON-STROBING SAKUGA IMPACT FRAME (<= 65ms MAX, NEVER UNDER REDUCED MOTION) */}
      {showImpactFrame && (
        <div
          aria-hidden="true"
          data-testid="finisher-impact-frame"
          className="pointer-events-none absolute inset-0 z-25"
          style={{
            background: `radial-gradient(circle at ${Math.round(impactNormX * 100)}% ${Math.round(impactNormY * 100)}%, rgba(255,255,255,0.92) 0%, ${typeProfile.glow} 28%, rgba(5,8,18,0.88) 72%, rgba(2,4,12,0.95) 100%)`,
            mixBlendMode: 'screen',
          }}
        />
      )}

      {/* PHASE 2: TYPE-TINTED IMPACT VIGNETTE & RADIAL SPEEDLINES DURING SLOW-MO */}
      {(phase === 'slowmo_impact' || phase === 'hitstop_impact') && cinematicMode !== 'off' && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background: `radial-gradient(circle at ${Math.round(impactNormX * 100)}% ${Math.round(impactNormY * 100)}%, transparent 36%, ${typeProfile.glow.replace('0.75', '0.18').replace('0.78', '0.18').replace('0.85', '0.18')} 74%, rgba(2, 6, 23, 0.7) 100%)`,
            }}
          />
          {!reducedMotion && (
            <div
              aria-hidden="true"
              data-testid="finisher-speedlines"
              className="pointer-events-none absolute inset-0 opacity-25"
              style={{
                background:
                  'repeating-conic-gradient(from 0deg at 50% 50%, rgba(255,255,255,0.22) 0deg 1.5deg, transparent 1.5deg 11deg)',
                WebkitMaskImage:
                  'radial-gradient(circle at center, transparent 44%, black 88%)',
                maskImage: 'radial-gradient(circle at center, transparent 44%, black 88%)',
              }}
            />
          )}
        </>
      )}

      {/* AUTO-BATTLE PHASE 3: CRIMSON FLOOR RING CRACK + RISING RECALL VORTEX BEAM */}
      {showAutoRecallVortex && (
        <div
          aria-hidden="true"
          data-testid="finisher-recall-vortex"
          className="pointer-events-none absolute inset-0 z-15"
        >
          {/* Rising crimson-gold recall beam column centered on defeated fighter */}
          <div
            className="absolute top-0 bottom-0 -translate-x-1/2"
            style={{
              left: `${Math.round(Math.max(12, Math.min(88, loserNormX * 100)))}%`,
              width: `${Math.max(24, Math.round((1 - recallProgress * 0.55) * 92))}px`,
              opacity: Math.max(0, Math.sin(Math.min(1, recallProgress) * Math.PI) * 0.92),
              background:
                'linear-gradient(180deg, rgba(255,34,85,0.05) 0%, rgba(251,191,36,0.55) 45%, rgba(255,34,85,0.88) 82%, rgba(255,255,255,0.9) 100%)',
              filter: 'blur(3px)',
            }}
          />
          {/* Shattering crimson floor ring beneath defeated fighter */}
          <div
            className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-dashed"
            style={{
              left: `${Math.round(Math.max(12, Math.min(88, loserNormX * 100)))}%`,
              top: `${Math.round(Math.max(35, Math.min(86, loserNormY * 100)))}%`,
              width: `${Math.round(76 + recallProgress * 64)}px`,
              height: `${Math.round(24 + recallProgress * 20)}px`,
              borderColor: '#ff2255',
              opacity: Math.max(0, 1 - recallProgress * 0.85),
              boxShadow: '0 0 24px rgba(255, 34, 85, 0.8)',
            }}
          />
        </div>
      )}

      {/* PHASE 3.5: ~180ms DRAMATIC QUIET BREATH HOLD */}
      {showBreathScrim && (
        <div
          aria-hidden="true"
          data-testid="finisher-dramatic-breath"
          className="pointer-events-none absolute inset-0 z-15 bg-[#040710]/32 transition-opacity duration-150"
        />
      )}

      {/* PHASE 4: RADIAL HERO SPOTLIGHT CONE BEHIND WINNER */}
      {showWinnerBanner && (
        <div
          aria-hidden="true"
          data-testid="finisher-winner-spotlight-cone"
          className="pointer-events-none absolute inset-0 z-10"
          style={{
            background: isPlayerWinner
              ? `radial-gradient(circle at ${Math.round(winnerNormX * 100)}% ${Math.round(winnerNormY * 100)}%, rgba(56, 189, 248, 0.24) 0%, rgba(251, 191, 36, 0.14) 32%, rgba(5, 9, 20, 0.52) 78%)`
              : `radial-gradient(circle at ${Math.round(winnerNormX * 100)}% ${Math.round(winnerNormY * 100)}%, rgba(244, 63, 94, 0.24) 0%, rgba(168, 85, 247, 0.14) 34%, rgba(7, 6, 18, 0.56) 78%)`,
          }}
        />
      )}

      {/* TOP CINEMA LETTERBOX BAR */}
      {cinematicMode !== 'off' && (
        <div
          aria-hidden="true"
          data-testid="finisher-letterbox-top"
          className={`pointer-events-none absolute top-0 inset-x-0 z-25 ${letterboxTopHeight} bg-black/95 border-b border-white/10 transition-transform duration-300 ease-out translate-y-0 shadow-[0_8px_28px_rgba(0,0,0,0.85)]`}
        />
      )}

      {/* SLEEK CORNER FINAL HIT • [MOVE] BADGE (never covering fighters) */}
      {showFinalMoveBadge && (
        <div
          data-testid="finisher-final-move-badge"
          className={`pointer-events-none absolute ${
            isMatchEnd ? 'top-[12.5%]' : 'top-[10.5%]'
          } ${isWinnerLeft ? 'left-3 sm:left-6' : 'right-3 sm:right-6'} z-25 flex flex-col gap-1.5 ${
            isWinnerLeft ? 'items-start' : 'items-end'
          }`}
        >
          <div
            className={`inline-flex items-center gap-2 px-3.5 sm:px-4 py-1.5 sm:py-2 rounded-full backdrop-blur-md border text-[11px] sm:text-xs font-black uppercase tracking-[0.16em] ${moveBadgeClass}`}
          >
            <Zap className="w-3.5 h-3.5 shrink-0" />
            <span>
              {isMatchEnd ? 'FINAL HIT' : 'K.O. BLOW'} • {cleanMove}
            </span>
          </div>
          {calloutTag && (
            <div
              data-testid="finisher-callout-subtag"
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-400/20 backdrop-blur-md border border-amber-300/65 text-[10px] font-black uppercase tracking-[0.18em] text-amber-200 shadow-[0_0_16px_rgba(251,191,36,0.35)]"
            >
              <Sparkles className="w-3 h-3 shrink-0" />
              <span>{calloutTag}</span>
            </div>
          )}
        </div>
      )}

      {/* CENTER STAGE: K.O.! STAMP OR [WINNER] WINS! BANNER */}
      <div
        className={`pointer-events-none absolute inset-x-0 z-25 top-[11%] bottom-[11%] flex flex-col justify-center px-4 ${
          showWinnerBanner ? bannerAlignClass : 'items-center'
        }`}
      >
        {showKoStamp && (
          <div
            data-testid="finisher-ko-stamp"
            className={`flex flex-col items-center text-center ${
              reducedMotion ? '' : 'animate-round-fight-slam'
            }`}
          >
            <div
              className="font-display text-5xl sm:text-7xl lg:text-8xl font-black italic tracking-wider bg-gradient-to-b from-white via-amber-200 to-rose-500 bg-clip-text text-transparent leading-none"
              style={{
                filter:
                  'drop-shadow(0 6px 0 rgba(12, 10, 24, 0.95)) drop-shadow(0 0 28px rgba(244, 63, 94, 0.85)) drop-shadow(0 0 12px rgba(251, 191, 36, 0.7))',
              }}
            >
              K.O.!
            </div>
            {cleanLoser && (
              <div className="mt-2 px-3.5 py-1 rounded-full bg-[#0d1422]/82 backdrop-blur-md border border-rose-400/55 text-[10px] sm:text-xs font-black uppercase tracking-[0.2em] text-rose-200 shadow-[0_4px_20px_rgba(0,0,0,0.65)]">
                {cleanLoser} RECALLED
              </div>
            )}
          </div>
        )}

        {showWinnerBanner && (
          <div
            data-testid="finisher-winner-banner"
            className={`max-w-md w-full sm:w-auto rounded-2xl p-[1px] shadow-[0_18px_50px_rgba(0,0,0,0.65)] ${
              reducedMotion ? '' : 'animate-round-fight-slam'
            } ${
              isPlayerWinner
                ? 'bg-gradient-to-r from-cyan-400 via-sky-200 to-amber-300'
                : 'bg-gradient-to-r from-rose-500 via-fuchsia-400 to-violet-500'
            }`}
          >
            <div className="rounded-[15px] bg-[#091124]/84 backdrop-blur-xl px-5 sm:px-7 py-4 sm:py-5 text-center sm:text-left space-y-2">
              <div
                data-testid="finisher-adaptive-eyebrow"
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[10px] font-black uppercase tracking-[0.2em] ${
                  isPlayerWinner
                    ? 'bg-cyan-500/15 border-cyan-300/50 text-cyan-200'
                    : 'bg-rose-500/15 border-rose-400/50 text-rose-200'
                }`}
              >
                {isPlayerWinner ? (
                  <Trophy className="w-3 h-3 text-amber-300 shrink-0" />
                ) : (
                  <Sparkles className="w-3 h-3 text-fuchsia-300 shrink-0" />
                )}
                <span>{resolvedEyebrow}</span>
              </div>

              <div
                className={`font-display text-2xl sm:text-4xl font-black italic uppercase tracking-wide leading-tight bg-clip-text text-transparent ${
                  isPlayerWinner
                    ? 'bg-gradient-to-r from-white via-cyan-200 to-amber-300'
                    : 'bg-gradient-to-r from-white via-rose-200 to-fuchsia-300'
                }`}
                style={{
                  filter: isPlayerWinner
                    ? 'drop-shadow(0 3px 14px rgba(34, 211, 238, 0.55))'
                    : 'drop-shadow(0 3px 14px rgba(244, 63, 94, 0.55))',
                }}
              >
                {cleanWinner} WINS!
              </div>

              {(cleanMove || scoreLabel || hpRibbonSegment) && (
                <div
                  data-testid="finisher-finish-subpill"
                  className="inline-flex flex-wrap items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.06] border border-white/15 text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider text-slate-100"
                >
                  <Swords className="w-3 h-3 text-amber-300 shrink-0" />
                  <span>
                    {cleanMove
                      ? `${isPlayerWinner ? 'FINISH' : "KO'D BY"}: ${cleanMove}`
                      : 'MATCH COMPLETE'}
                    {scoreLabel ? ` • ${scoreLabel}` : ''}
                    {hpRibbonSegment}
                  </span>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* BOTTOM CINEMA LETTERBOX BAR + SUBTLE SKIP PILL (min-h-[44px]) */}
      {cinematicMode !== 'off' && (
        <div
          data-testid="finisher-letterbox-bottom"
          className={`absolute bottom-0 inset-x-0 z-25 ${letterboxBottomHeight} bg-black/95 border-t border-white/10 flex items-center justify-end px-3 sm:px-5 transition-transform duration-300 ease-out translate-y-0 shadow-[0_-8px_28px_rgba(0,0,0,0.85)]`}
        >
          {canSkip && !isFadingOut && (
            <button
              type="button"
              data-testid="finisher-skip-btn"
              onClick={(e) => {
                e.stopPropagation();
                onSkip?.();
              }}
              aria-label="Skip KO finisher sequence"
              className="pointer-events-auto inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-full bg-[#0d1422]/85 hover:bg-white/15 backdrop-blur-md border border-white/20 hover:border-cyan-300/60 text-[11px] font-extrabold uppercase tracking-wider text-slate-100 shadow-[0_4px_16px_rgba(0,0,0,0.5)] transition-colors cursor-pointer"
            >
              <FastForward className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
              <span>Tap / SPACE to Skip</span>
            </button>
          )}
        </div>
      )}

      {/* PHASE 5: SMOOTH CYAN-TO-GOLD / CRIMSON-VIOLET CROSS-FADE INTO RESULTS */}
      {isFadingOut && (
        <div
          aria-hidden="true"
          data-testid="finisher-exit-fade"
          className="pointer-events-none absolute inset-0 z-40"
          style={{
            opacity: Math.max(0, Math.min(1, exitFadeProgress)),
            background: isPlayerWinner
              ? 'radial-gradient(circle at center, rgba(34,211,238,0.24) 0%, rgba(251,191,36,0.16) 42%, rgba(5,10,22,0.98) 100%)'
              : 'radial-gradient(circle at center, rgba(244,63,94,0.2) 0%, rgba(15,12,28,0.96) 100%)',
          }}
        />
      )}
    </div>
  );
}
