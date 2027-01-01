import React, { useEffect, useRef } from 'react';
import {
  ArrowLeft,
  Flame,
  Home,
  Loader2,
  RotateCcw,
  Star,
  Swords,
  Zap,
} from 'lucide-react';
import PokemonImage from '../PokemonImage.jsx';
import { playDefeatSting } from '../../lib/battleAudio.ts';
import type { ClassicEndScreenProps } from './ClassicVictoryScreen.tsx';

function DefeatStormCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    let rafId = 0;
    let lastTs = performance.now();
    let lightningTimer = 900;
    let lightningAlpha = 0;
    let lightningX = 0.28;

    const embers = Array.from({ length: 30 }, () => ({
      x: Math.random(),
      y: Math.random(),
      vy: 0.014 + Math.random() * 0.025,
      vx: (Math.random() - 0.5) * 0.018,
      size: 1.2 + Math.random() * 2.2,
      alpha: 0.28 + Math.random() * 0.45,
      hot: Math.random() > 0.5,
    }));

    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = canvas.clientWidth || 1000;
      const h = canvas.clientHeight || 640;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(resize);
      ro.observe(canvas);
    }

    const tick = (now: number) => {
      const dt = Math.min(48, Math.max(0, now - lastTs));
      lastTs = now;
      const w = canvas.clientWidth || 1000;
      const h = canvas.clientHeight || 640;
      ctx.clearRect(0, 0, w, h);

      // Periodic distant lightning flicker
      lightningTimer -= dt;
      if (lightningTimer <= 0) {
        lightningAlpha = 0.55;
        lightningX = Math.random() > 0.5 ? 0.2 + Math.random() * 0.2 : 0.65 + Math.random() * 0.2;
        lightningTimer = 2400 + Math.random() * 3200;
      }

      if (lightningAlpha > 0.01) {
        ctx.save();
        ctx.strokeStyle = `rgba(254, 202, 202, ${lightningAlpha})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        let lx = w * lightningX;
        let ly = 0;
        ctx.moveTo(lx, ly);
        for (let seg = 0; seg < 6; seg += 1) {
          lx += (Math.random() - 0.5) * 28;
          ly += h * 0.065;
          ctx.lineTo(lx, ly);
        }
        ctx.stroke();

        // Ambient sky flash
        const grad = ctx.createRadialGradient(w * lightningX, 0, 10, w * lightningX, 0, w * 0.4);
        grad.addColorStop(0, `rgba(239, 68, 68, ${lightningAlpha * 0.28})`);
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();

        lightningAlpha = Math.max(0, lightningAlpha - dt * 0.0024);
      }

      // Drifting crimson & ash embers
      const dtSec = dt / 1000;
      for (const e of embers) {
        e.y -= e.vy * dtSec;
        e.x += e.vx * dtSec;
        if (e.y < -0.02) {
          e.y = 1.04;
          e.x = Math.random();
        }
        ctx.save();
        ctx.globalAlpha = e.alpha;
        ctx.fillStyle = e.hot ? '#f97316' : '#94a3b8';
        ctx.beginPath();
        ctx.arc(e.x * w, e.y * h, e.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      ro?.disconnect();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      data-testid="defeat-storm-canvas"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0 w-full h-full"
    />
  );
}

export default function ClassicDefeatScreen({
  sourceMode = 'draft',
  nameA = 'Player 1',
  nameB = 'PokéBot',
  scoreA = 2,
  scoreB = 4,
  stars = 1,
  matchups = [],
  xpEarned = 50,
  rewardSummary = null,
  rematchLoading = false,
  rematchError = null,
  rematchLabel = null,
  watchFullBattleLabel = 'Watch Full 6v6 Battle',
  extraCompleteActions = null,
  onReturnToSwitchMode,
  onRematch,
  onReplay,
  onInspectRound,
  onWatchFullBattle,
  onBackToDraft,
  onExit,
}: ClassicEndScreenProps) {
  const playedRef = useRef(false);

  useEffect(() => {
    if (!playedRef.current) {
      playedRef.current = true;
      playDefeatSting();
    }
  }, []);

  const opponentWinnerName = scoreB >= scoreA ? nameB : nameA;
  const clampedStars = Math.max(0, Math.min(3, Number(stars ?? 1)));

  return (
    <section
      data-testid="classic-battle-results"
      data-result-theme="defeat"
      className="relative overflow-hidden rounded-2xl sm:rounded-3xl bg-[#0d1422]/80 backdrop-blur-xl border-2 border-red-500/50 p-3 sm:p-8 shadow-[0_0_70px_rgba(239,68,68,0.2),0_24px_64px_rgba(0,0,0,0.72)] space-y-3.5 sm:space-y-6"
    >
      {/* Moody Storm Lightning & Drifting Ash Embers */}
      <DefeatStormCanvas />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0"
        style={{
          background:
            'radial-gradient(ellipse at 50% 0%, rgba(239,68,68,0.2), transparent 55%), radial-gradient(circle at 10% 90%, rgba(185,28,28,0.16), transparent 42%), radial-gradient(circle at 90% 90%, rgba(15,23,42,0.5), transparent 45%)',
        }}
      />

      {/* Subtle Cracked-Glass Corner Accents */}
      <svg
        aria-hidden="true"
        viewBox="0 0 800 420"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 z-0 w-full h-full opacity-35"
      >
        <path
          d="M 0 36 L 68 82 L 104 60 M 68 82 L 42 135 M 800 32 L 732 76 L 690 54 M 732 76 L 760 132 M 0 390 L 66 348 L 112 372 M 800 388 L 730 340 L 682 368"
          stroke="#f87171"
          strokeWidth="1.4"
          fill="none"
        />
      </svg>

      {/* Top Ember-Steel Crest: DEFEAT • X / 3 STARS */}
      <div className="relative z-10 text-center space-y-3">
        <div className="inline-flex flex-col items-center gap-1.5">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-gradient-to-r from-red-950/85 via-rose-900/60 to-red-950/85 border border-red-400/55 shadow-[0_0_24px_rgba(239,68,68,0.28)]">
            <span className="text-[11px] sm:text-xs font-black uppercase tracking-[0.22em] text-rose-200">
              DEFEAT • {clampedStars} / 3 STARS
            </span>
            <span className="inline-flex items-center gap-0.5">
              {[1, 2, 3].map((s) => (
                <Star
                  key={s}
                  className={`w-3.5 h-3.5 ${
                    s <= clampedStars ? 'fill-rose-400 text-rose-300' : 'text-slate-600'
                  }`}
                />
              ))}
            </span>
          </div>
        </div>

        {/* Bold Silver-Crimson Headline */}
        <h1 className="font-display text-2xl sm:text-5xl font-black uppercase tracking-tight bg-gradient-to-b from-white via-rose-100 to-rose-400 bg-clip-text text-transparent drop-shadow-[0_4px_20px_rgba(239,68,68,0.35)]">
          {opponentWinnerName.toUpperCase()} WINS • {scoreA} — {scoreB}
        </h1>

        <p className="text-xs sm:text-sm text-slate-300 max-w-xl mx-auto">
          Close battle! Adjust your draft lineup and strike back stronger.
        </p>
      </div>

      {/* 6-Round Matchup Breakdown Grid (2 cols mobile, 3 tablet, 6 desktop) */}
      <div className="relative z-10 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {matchups.map((item, idx) => {
          const aWon = item.winner === 'A';
          const bWon = item.winner === 'B';
          const monA = item.pokemonA;
          const monB = item.pokemonB;
          return (
            <button
              key={`def-r-${idx}`}
              type="button"
              onClick={() => onInspectRound?.(idx)}
              title={`Inspect Round ${idx + 1}: ${item.role}`}
              className="rounded-xl bg-[#090f1d]/85 border border-white/12 hover:border-rose-400/50 p-2.5 space-y-2 text-left transition-all cursor-pointer"
            >
              <div className="text-[9px] font-black uppercase tracking-wider text-slate-400 text-center">
                R{idx + 1} • {item.role}
              </div>

              {/* Player 1 Pokémon Row */}
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <PokemonImage
                    officialArtworkUrl={monA?.artwork_url || monA?.official_artwork_url}
                    frontSpriteUrl={monA?.sprite_url || monA?.front_default_sprite}
                    alt={monA?.pokemon_name || monA?.display_name || 'Pokémon'}
                    className="w-8 h-8 object-contain shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold text-white truncate">
                      {monA?.pokemon_name || monA?.display_name || '—'}
                    </div>
                    <div className="text-[9px] font-mono-num text-slate-400">{item.scoreA}</div>
                  </div>
                </div>
                <span
                  className={`px-1.5 py-0.5 rounded text-[8px] font-black uppercase shrink-0 ${
                    aWon
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                      : 'bg-rose-500/20 text-rose-300 border border-rose-400/35'
                  }`}
                >
                  {aWon ? 'WIN' : item.winner === 'tie' ? 'TIE' : 'K.O.'}
                </span>
              </div>

              <div className="text-[8px] font-black uppercase text-center text-slate-500 tracking-widest">
                VS
              </div>

              {/* Opponent Pokémon Row */}
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <PokemonImage
                    officialArtworkUrl={monB?.artwork_url || monB?.official_artwork_url}
                    frontSpriteUrl={monB?.sprite_url || monB?.front_default_sprite}
                    alt={monB?.pokemon_name || monB?.display_name || 'Pokémon'}
                    className="w-8 h-8 object-contain shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold text-slate-200 truncate">
                      {monB?.pokemon_name || monB?.display_name || '—'}
                    </div>
                    <div className="text-[9px] font-mono-num text-slate-400">{item.scoreB}</div>
                  </div>
                </div>
                <span
                  className={`px-1.5 py-0.5 rounded text-[8px] font-black uppercase shrink-0 ${
                    bWon
                      ? 'bg-amber-400/20 text-amber-200 border border-amber-400/45'
                      : 'bg-rose-500/20 text-rose-300 border border-rose-400/35'
                  }`}
                >
                  {bWon ? 'WIN' : item.winner === 'tie' ? 'TIE' : 'K.O.'}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Participation XP Reward Pill */}
      <div className="relative z-10 flex justify-center">
        <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-amber-500/10 border border-amber-400/40 text-xs font-black uppercase tracking-wider text-amber-200">
          <span className="px-1.5 py-0.5 rounded bg-amber-400/20 text-[10px] text-amber-300">
            XP
          </span>
          <span>{rewardSummary || `+${xpEarned} PARTICIPATION XP`}</span>
        </div>
      </div>

      {rematchError && (
        <div className="relative z-10 rounded-xl border border-rose-500/40 bg-rose-950/60 p-3 text-xs text-rose-200 text-center">
          {rematchError}
        </div>
      )}

      {/* Primary CTA Buttons (min-h-[46px] touch-safe) */}
      <div className="relative z-10 flex flex-wrap items-center justify-center gap-3 pt-1">
        {extraCompleteActions}

        {onRematch && (
          <button
            type="button"
            disabled={rematchLoading}
            onClick={onRematch}
            data-testid="defeat-rematch-btn"
            className="min-h-[46px] px-7 py-3 rounded-xl bg-gradient-to-r from-orange-500 via-red-500 to-rose-600 hover:brightness-110 text-white font-black text-xs sm:text-sm uppercase tracking-widest inline-flex items-center justify-center gap-2 shadow-[0_0_28px_rgba(239,68,68,0.45)] transition-all cursor-pointer disabled:opacity-50"
          >
            {rematchLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Flame className="w-4 h-4 fill-amber-300 text-amber-200" />
            )}
            <span>{rematchLabel || 'REMATCH NOW'}</span>
          </button>
        )}

        {onReturnToSwitchMode && (
          <button
            type="button"
            data-testid="defeat-switch-mode-btn"
            onClick={onReturnToSwitchMode}
            className="min-h-[46px] px-6 py-3 rounded-xl bg-gradient-to-r from-violet-500 via-indigo-500 to-cyan-500 hover:brightness-110 text-white font-black text-xs sm:text-sm uppercase tracking-widest inline-flex items-center justify-center gap-2 shadow-[0_0_24px_rgba(99,102,241,0.4)] transition-all cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>
              {sourceMode === 'auction'
                ? 'RETURN TO AUCTION & SWITCH MODE'
                : 'RETURN TO DRAFT & SWITCH MODE'}
            </span>
          </button>
        )}

        {onBackToDraft && (
          <button
            type="button"
            onClick={onBackToDraft}
            className="min-h-[46px] px-6 py-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/20 text-white font-black text-xs sm:text-sm uppercase tracking-widest inline-flex items-center justify-center gap-2 transition-all cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 text-rose-300" />
            <span>{sourceMode === 'auction' ? 'NEW AUCTION' : 'NEW DRAFT'}</span>
          </button>
        )}

        {onReplay && (
          <button
            type="button"
            onClick={onReplay}
            className="min-h-[46px] px-4 py-3 rounded-xl bg-white/[0.05] hover:border-cyan-400/50 border border-white/15 font-bold text-xs text-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Replay Rounds
          </button>
        )}

        {onWatchFullBattle && (
          <button
            type="button"
            onClick={onWatchFullBattle}
            className="min-h-[46px] px-5 py-3 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-black text-xs uppercase tracking-wider inline-flex items-center gap-2 cursor-pointer"
          >
            <Swords className="w-4 h-4" /> {watchFullBattleLabel}
          </button>
        )}

        {onExit && (
          <button
            type="button"
            onClick={onExit}
            className="min-h-[46px] px-4 py-3 rounded-xl bg-white/[0.05] hover:border-white/30 border border-white/15 font-bold text-xs text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Home className="w-3.5 h-3.5" /> Main Menu
          </button>
        )}
      </div>

      {/* Encouraging Footer Strip */}
      <div className="relative z-10 pt-2 border-t border-white/10 text-center text-[10px] text-slate-400">
        Defeat is only practice • Powered by PokéDraft Pro Max Engine
      </div>
    </section>
  );
}
