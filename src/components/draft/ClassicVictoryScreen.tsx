import React, { useEffect, useRef } from 'react';
import {
  ArrowLeft,
  Award,
  Crown,
  Flame,
  Home,
  Loader2,
  MessageSquare,
  RotateCcw,
  Settings,
  Star,
  Swords,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import PokemonImage from '../PokemonImage.jsx';
import { playVictoryFanfare } from '../../lib/battleAudio.ts';

interface FireworkSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

function VictoryFireworksCanvas() {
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
    let burstTimer = 0;
    const sparks: FireworkSpark[] = [];
    const embers = Array.from({ length: 28 }, () => ({
      x: Math.random(),
      y: Math.random(),
      vy: 0.015 + Math.random() * 0.028,
      vx: (Math.random() - 0.5) * 0.012,
      size: 1.4 + Math.random() * 2.4,
      alpha: 0.35 + Math.random() * 0.55,
    }));

    const colors = ['#fbbf24', '#fef08a', '#38bdf8', '#f97316', '#34d399', '#e879f9'];

    const spawnBurst = (w: number, h: number) => {
      const bx = w * (0.12 + Math.random() * 0.76);
      const by = h * (0.1 + Math.random() * 0.32);
      const col = colors[Math.floor(Math.random() * colors.length)];
      for (let i = 0; i < 24; i += 1) {
        const a = (Math.PI * 2 * i) / 24 + (Math.random() - 0.5) * 0.16;
        const speed = 55 + Math.random() * 145;
        sparks.push({
          x: bx,
          y: by,
          vx: Math.cos(a) * speed,
          vy: Math.sin(a) * speed,
          life: 0,
          maxLife: 850 + Math.random() * 450,
          color: i % 4 === 0 ? '#ffffff' : col,
          size: 1.8 + Math.random() * 2.2,
        });
      }
      if (sparks.length > 160) sparks.splice(0, sparks.length - 160);
    };

    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = canvas.clientWidth || 1000;
      const h = canvas.clientHeight || 640;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    spawnBurst(canvas.clientWidth || 1000, canvas.clientHeight || 640);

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

      burstTimer += dt;
      if (burstTimer > 1150) {
        burstTimer = 0;
        spawnBurst(w, h);
      }

      const dtSec = dt / 1000;

      // Drifting gold stadium embers
      for (const e of embers) {
        e.y -= e.vy * dtSec;
        e.x += e.vx * dtSec;
        if (e.y < -0.02) {
          e.y = 1.04;
          e.x = Math.random();
        }
        ctx.save();
        ctx.globalAlpha = e.alpha;
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(e.x * w, e.y * h, e.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Firework bursts
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = sparks.length - 1; i >= 0; i -= 1) {
        const s = sparks[i];
        s.life += dt;
        if (s.life >= s.maxLife) {
          sparks.splice(i, 1);
          continue;
        }
        const t = s.life / s.maxLife;
        s.x += s.vx * dtSec;
        s.y += s.vy * dtSec;
        s.vy += 120 * dtSec;
        s.vx *= 0.985;

        ctx.globalAlpha = Math.max(0, 1 - t);
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size * (1 - t * 0.4), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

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
      data-testid="victory-fireworks-canvas"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0 w-full h-full"
    />
  );
}

export interface ClassicEndScreenProps {
  sourceMode?: 'draft' | 'auction';
  nameA: string;
  nameB: string;
  scoreA: number;
  scoreB: number;
  isTie?: boolean;
  stars?: number;
  difficultyLabel?: string;
  matchups: any[];
  mvpDuel?: {
    pokemonName: string;
    role: string;
    score: number;
    diff: number;
    trainer: string;
    pokemon?: any;
  } | null;
  xpEarned?: number;
  coinsEarned?: number;
  rewardSummary?: string | null;
  rematchLoading?: boolean;
  rematchError?: string | null;
  rematchLabel?: string | null;
  isCpuMatch?: boolean;
  watchFullBattleLabel?: string;
  extraCompleteActions?: React.ReactNode;
  onReturnToSwitchMode?: () => void;
  onRematch?: () => void;
  onReplay?: () => void;
  onInspectRound?: (idx: number) => void;
  onWatchFullBattle?: () => void;
  onBackToDraft?: () => void;
  onExit?: () => void;
}

export default function ClassicVictoryScreen({
  sourceMode = 'draft',
  nameA = 'Player 1',
  nameB = 'PokéBot',
  scoreA = 4,
  scoreB = 2,
  isTie = false,
  stars = 3,
  matchups = [],
  mvpDuel = null,
  xpEarned = 250,
  coinsEarned = 150,
  rewardSummary = null,
  rematchLoading = false,
  rematchError = null,
  rematchLabel = null,
  isCpuMatch = false,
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
      playVictoryFanfare();
    }
  }, []);

  const winnerName = scoreA >= scoreB ? nameA : nameB;
  const clampedStars = Math.max(1, Math.min(3, Number(stars || 3)));
  const mvpMon =
    mvpDuel?.pokemon ||
    matchups.find((m) => m.winner === (scoreA >= scoreB ? 'A' : 'B'))?.[
      scoreA >= scoreB ? 'pokemonA' : 'pokemonB'
    ] ||
    matchups[0]?.pokemonA ||
    null;

  const mvpName =
    mvpDuel?.pokemonName ||
    mvpMon?.pokemon_name ||
    mvpMon?.display_name ||
    'Champion Ace';

  const mvpArtwork =
    mvpMon?.artwork_url ||
    mvpMon?.official_artwork_url ||
    mvpMon?.sprite_url ||
    mvpMon?.front_default_sprite ||
    null;

  return (
    <section
      data-testid="classic-battle-results"
      data-result-theme="victory"
      className="relative overflow-hidden rounded-2xl sm:rounded-3xl bg-[#0d1422]/75 backdrop-blur-xl border-2 border-amber-400/60 p-3 sm:p-8 shadow-[0_0_80px_rgba(251,191,36,0.22),0_24px_64px_rgba(0,0,0,0.65)] space-y-3.5 sm:space-y-6"
    >
      {/* Volumetric Golden Spotlights & Continuous Fireworks */}
      <VictoryFireworksCanvas />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0"
        style={{
          background:
            'radial-gradient(ellipse at 50% 0%, rgba(251,191,36,0.22), transparent 55%), radial-gradient(circle at 12% 95%, rgba(251,191,36,0.16), transparent 40%), radial-gradient(circle at 88% 95%, rgba(56,189,248,0.14), transparent 40%)',
        }}
      />

      {/* Top Metallic Crest: VICTORY • X / 3 STARS */}
      <div className="relative z-10 text-center space-y-3">
        <div className="inline-flex flex-col items-center gap-1.5">
          <div className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-gradient-to-r from-amber-500/25 via-yellow-400/30 to-amber-500/25 border border-amber-300/70 shadow-[0_0_24px_rgba(251,191,36,0.35)]">
            <span className="inline-flex items-center gap-0.5 text-amber-300">
              {[1, 2, 3].map((s) => (
                <Star
                  key={s}
                  className={`w-3.5 h-3.5 ${
                    s <= clampedStars ? 'fill-amber-300 text-amber-200' : 'text-slate-600'
                  }`}
                />
              ))}
            </span>
            <span className="text-[11px] sm:text-xs font-black uppercase tracking-[0.22em] text-amber-200">
              {isTie ? 'TIED SHOWDOWN' : `VICTORY • ${clampedStars} / 3 STARS`}
            </span>
          </div>
        </div>

        {/* Bold Metallic Gold Headline */}
        <h1 className="font-display text-2xl sm:text-5xl font-black uppercase tracking-tight bg-gradient-to-b from-amber-100 via-amber-300 to-orange-400 bg-clip-text text-transparent drop-shadow-[0_4px_20px_rgba(251,191,36,0.4)]">
          {isTie
            ? `TIED SHOWDOWN! ${scoreA} — ${scoreB}`
            : `${winnerName.toUpperCase()} WINS! ${scoreA} — ${scoreB}`}
        </h1>
      </div>

      {/* Match MVP Spotlight */}
      <div className="relative z-10 flex flex-col items-center text-center space-y-2.5">
        <div className="relative">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-3 rounded-full blur-xl opacity-75"
            style={{
              background:
                'radial-gradient(circle, rgba(251,146,60,0.65) 0%, rgba(251,191,36,0.35) 55%, transparent 75%)',
            }}
          />
          <div className="relative w-20 h-20 sm:w-32 sm:h-32 rounded-full bg-gradient-to-b from-amber-500/25 to-[#0a101d]/90 border-2 border-amber-300/80 flex items-center justify-center shadow-[0_0_36px_rgba(251,146,60,0.45)] overflow-hidden p-1.5 sm:p-2">
            {mvpArtwork ? (
              <PokemonImage
                officialArtworkUrl={mvpArtwork}
                frontSpriteUrl={mvpMon?.sprite_url || mvpMon?.front_default_sprite}
                alt={mvpName}
                className="w-16 h-16 sm:w-28 sm:h-28 object-contain drop-shadow-[0_10px_18px_rgba(0,0,0,0.75)]"
                eager
              />
            ) : (
              <Crown className="w-12 h-12 text-amber-300" />
            )}
          </div>
        </div>

        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-sm sm:text-base font-black uppercase tracking-wider text-amber-200">
            <Star className="w-4 h-4 fill-amber-300 text-amber-300" />
            <span>MATCH MVP: {mvpName.toUpperCase()}</span>
          </div>
          <div className="text-xs font-mono-num text-slate-300">
            {mvpDuel
              ? `${mvpDuel.role} • Power Score ${mvpDuel.score} • +${mvpDuel.diff} Margin`
              : `${scoreA} Rounds Claimed • Championship Form`}
          </div>
        </div>

        {/* Rewards Unlocked Pill */}
        <div className="inline-flex flex-wrap items-center justify-center gap-2 px-4 py-2 rounded-full bg-amber-500/12 border border-amber-400/45 text-[11px] sm:text-xs font-black uppercase tracking-wider text-amber-200 shadow-[0_0_24px_rgba(251,191,36,0.16)]">
          <Award className="w-4 h-4 text-amber-300 shrink-0" />
          <span>
            {rewardSummary ||
              `REWARDS UNLOCKED: +${xpEarned} TRAINER XP • +${coinsEarned} POKÉCOINS`}
          </span>
        </div>
      </div>

      {/* 6v6 Squad Comparison Strip (YOUR SQUAD VS OPPONENT SQUAD) */}
      <div className="relative z-10 rounded-2xl bg-[#090f1d]/75 border border-white/15 p-3.5 sm:p-4">
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto_1fr] items-center gap-4">
          {/* Left: YOUR SQUAD */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-[0.18em] text-cyan-300">
              <span>{nameA.toUpperCase()} SQUAD</span>
              <span className="font-mono-num text-emerald-300">{scoreA} WIN</span>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
              {matchups.map((item, idx) => {
                const mon = item.pokemonA;
                const won = item.winner === 'A';
                const isMvp =
                  mon &&
                  (mon.pokemon_name || mon.display_name) === mvpName;
                return (
                  <button
                    key={`vic-a-${idx}`}
                    type="button"
                    onClick={() => onInspectRound?.(idx)}
                    title={`Inspect Round ${idx + 1}: ${item.role}`}
                    className={`relative rounded-xl border p-1.5 flex flex-col items-center gap-1 transition-all cursor-pointer ${
                      isMvp
                        ? 'bg-amber-500/15 border-amber-400/75 shadow-[0_0_16px_rgba(251,191,36,0.28)]'
                        : won
                          ? 'bg-emerald-500/10 border-emerald-400/45 hover:border-emerald-300'
                          : 'bg-[#0b1222]/80 border-white/12 opacity-75 hover:opacity-100'
                    }`}
                  >
                    {isMvp && (
                      <span className="absolute -top-1.5 right-1 px-1 rounded bg-amber-400 text-[8px] font-black text-slate-950 uppercase">
                        MVP
                      </span>
                    )}
                    <PokemonImage
                      officialArtworkUrl={mon?.artwork_url || mon?.official_artwork_url}
                      frontSpriteUrl={mon?.sprite_url || mon?.front_default_sprite}
                      alt={mon?.pokemon_name || mon?.display_name || 'Pokémon'}
                      className="w-10 h-10 object-contain"
                    />
                    <span
                      className={`w-full text-center rounded py-0.5 text-[8px] font-black uppercase ${
                        won
                          ? 'bg-emerald-500/25 text-emerald-200'
                          : item.winner === 'tie'
                            ? 'bg-cyan-500/20 text-cyan-200'
                            : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {won ? '✓ WIN' : item.winner === 'tie' ? 'TIE' : 'K.O.'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Center VS Medallion */}
          <div className="mx-auto flex items-center justify-center">
            <div className="w-11 h-11 rounded-full bg-[#0d1422] border-2 border-amber-400/75 flex items-center justify-center font-display text-xs font-black text-amber-300 shadow-[0_0_20px_rgba(251,191,36,0.38)]">
              VS
            </div>
          </div>

          {/* Right: OPPONENT SQUAD */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-[0.18em] text-rose-300">
              <span className="font-mono-num text-rose-300">{scoreB} WIN</span>
              <span>{nameB.toUpperCase()} SQUAD</span>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
              {matchups.map((item, idx) => {
                const mon = item.pokemonB;
                const won = item.winner === 'B';
                return (
                  <button
                    key={`vic-b-${idx}`}
                    type="button"
                    onClick={() => onInspectRound?.(idx)}
                    title={`Inspect Round ${idx + 1}: ${item.role}`}
                    className={`rounded-xl border p-1.5 flex flex-col items-center gap-1 transition-all cursor-pointer ${
                      won
                        ? 'bg-emerald-500/10 border-emerald-400/45'
                        : 'bg-[#0b1222]/80 border-rose-500/30 opacity-80 hover:opacity-100'
                    }`}
                  >
                    <PokemonImage
                      officialArtworkUrl={mon?.artwork_url || mon?.official_artwork_url}
                      frontSpriteUrl={mon?.sprite_url || mon?.front_default_sprite}
                      alt={mon?.pokemon_name || mon?.display_name || 'Pokémon'}
                      className="w-10 h-10 object-contain"
                    />
                    <span
                      className={`w-full text-center rounded py-0.5 text-[8px] font-black uppercase ${
                        won
                          ? 'bg-emerald-500/25 text-emerald-200'
                          : item.winner === 'tie'
                            ? 'bg-cyan-500/20 text-cyan-200'
                            : 'bg-rose-500/25 text-rose-200'
                      }`}
                    >
                      {won ? '✓ WIN' : item.winner === 'tie' ? 'TIE' : 'K.O.'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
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
            data-testid="victory-play-again-btn"
            className="min-h-[46px] px-7 py-3 rounded-xl bg-gradient-to-r from-amber-300 via-yellow-400 to-orange-400 hover:brightness-110 text-slate-950 font-black text-xs sm:text-sm uppercase tracking-widest inline-flex items-center justify-center gap-2 shadow-[0_0_28px_rgba(251,191,36,0.45)] transition-all cursor-pointer disabled:opacity-50"
          >
            {rematchLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Zap className="w-4 h-4 fill-slate-950" />
            )}
            <span>{rematchLabel || (isCpuMatch ? 'PLAY AGAIN' : 'PLAY AGAIN')}</span>
          </button>
        )}

        {onReturnToSwitchMode && (
          <button
            type="button"
            data-testid="victory-switch-mode-btn"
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
            <ArrowLeft className="w-4 h-4 text-cyan-300" />
            <span>{sourceMode === 'auction' ? 'BACK TO AUCTION' : 'BACK TO DRAFT'}</span>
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

      {/* Subtle Free Community Footer Bar */}
      <div className="relative z-10 pt-2 border-t border-white/10 flex flex-wrap items-center justify-center gap-4 text-[10px] text-slate-400">
        <span className="inline-flex items-center gap-1">
          <Trophy className="w-3 h-3 text-amber-300" /> 100% Free Community Game
        </span>
        <span className="hidden sm:inline">•</span>
        <span className="inline-flex items-center gap-1">
          <Flame className="w-3 h-3 text-orange-400" /> PokéDraft Pro Max Engine
        </span>
      </div>
    </section>
  );
}
