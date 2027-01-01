import React, { useMemo } from 'react';
import {
  ArrowLeft,
  Check,
  Coins,
  Flame,
  Infinity as InfinityIcon,
  Lock,
  RefreshCw,
  Search,
  Share2,
  Sparkles,
  Trophy,
  User,
  Zap,
} from 'lucide-react';
import {
  buildMissedCellHints,
  derivePokeGridAchievements,
  formatElapsedMMSS,
} from './PokeGridResultPanel.jsx';
import AudioControls from '../AudioControls.tsx';
import PokeGridBackdrop from './PokeGridBackdrop.jsx';
import { useBgmTrackOverride } from '../../context/AudioContext.tsx';
import { playSfx } from '../../lib/audioEngine.ts';

export interface PokeGridStandaloneResultProps {
  outcome: 'victory' | 'defeat';
  puzzle: any;
  cells: any[];
  catalog: any[];
  mode: 'daily' | 'endless' | 'battle';
  endlessDifficulty?: string;
  solvedCount: number;
  guessesUsed: number;
  surrendered?: boolean;
  rarityScore: number;
  elapsedSeconds: number;
  rewards: { xp: number; pokecoins: number; immaculate?: boolean } | null;
  stats: {
    currentStreak?: number;
    bestStreak?: number;
    totalGames?: number;
    immaculateClears?: number;
  };
  trainerHandle?: string;
  trainerLevel?: number;
  copiedShare?: boolean;
  onBackToHub: () => void;
  onPlayAgain: () => void;
  onPlayEndless: () => void;
  onInspectSolutions: () => void;
  onShareResult: () => void;
}

const VICTORY_SPARKS = [
  { left: '14%', top: '14%', size: 6, color: '#fde047', delay: '0s' },
  { left: '26%', top: '8%', size: 5, color: '#38bdf8', delay: '0.35s' },
  { left: '74%', top: '10%', size: 6, color: '#fbbf24', delay: '0.15s' },
  { left: '84%', top: '18%', size: 5, color: '#34d399', delay: '0.5s' },
  { left: '20%', top: '28%', size: 4, color: '#fbbf24', delay: '0.7s' },
  { left: '80%', top: '29%', size: 4, color: '#67e8f9', delay: '0.25s' },
];

function FracturedGridShieldSvg() {
  return (
    <svg
      viewBox="0 0 88 88"
      className="w-16 h-16 sm:w-[72px] sm:h-[72px] mx-auto drop-shadow-[0_0_24px_rgba(244,63,94,0.45)]"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="pg-defeat-shield" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#fb7185" />
          <stop offset="55%" stopColor="#e11d48" />
          <stop offset="100%" stopColor="#f59e0b" />
        </linearGradient>
      </defs>
      <path
        d="M44 7 L73 19 V43 C73 61 60.5 74.5 44 81 C27.5 74.5 15 61 15 43 V19 Z"
        fill="rgba(244, 63, 94, 0.14)"
        stroke="url(#pg-defeat-shield)"
        strokeWidth="3"
      />
      {/* 3x3 fractured matrix lines inside shield */}
      <g stroke="rgba(254, 205, 211, 0.45)" strokeWidth="1.6">
        <line x1="36" y1="26" x2="36" y2="58" />
        <line x1="52" y1="26" x2="52" y2="58" />
        <line x1="27" y1="36" x2="61" y2="36" />
        <line x1="27" y1="49" x2="61" y2="49" />
      </g>
      {/* Glowing fracture crack */}
      <path
        d="M49 16 L41 34 L50 43 L38 66"
        fill="none"
        stroke="#fecdd3"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function PokeGridStandaloneResult({
  outcome,
  puzzle,
  cells = [],
  catalog = [],
  mode = 'daily',
  endlessDifficulty = 'tactical',
  solvedCount = 0,
  guessesUsed = 0,
  surrendered = false,
  rarityScore = 0,
  elapsedSeconds = 0,
  rewards = null,
  stats = {},
  trainerHandle = 'Trainer',
  trainerLevel = 1,
  copiedShare = false,
  onBackToHub,
  onPlayAgain,
  onPlayEndless,
  onInspectSolutions,
  onShareResult,
}: PokeGridStandaloneResultProps) {
  const isVictory = outcome === 'victory';

  // Play Champion Victory Fanfare ONLY on Victory (never on Defeat)
  useBgmTrackOverride(isVictory ? 'victory' : null, 'pokegrid-standalone-result');

  const safeHandle = String(trainerHandle || 'Trainer').replace(/^@+/, '');
  const cleared = Math.max(0, Math.min(9, Number(solvedCount || 0)));
  const totalAttempts = Math.max(cleared, Number(guessesUsed || 0));
  const wrongGuesses = Math.max(0, totalAttempts - cleared);
  const accuracy = totalAttempts > 0 ? Math.round((cleared / totalAttempts) * 100) : 0;

  const avgPickRate = useMemo(() => {
    const filled = (cells || []).filter((c) => Boolean(c?.pokemon));
    if (filled.length === 0) return '0.0';
    const avg = filled.reduce((s, c) => s + Number(c.rarityPct || 0), 0) / filled.length;
    return avg.toFixed(1);
  }, [cells]);

  const achievements = useMemo(() => {
    if (!isVictory) return [];
    const derived = derivePokeGridAchievements({
      solvedCount: cleared,
      rarityScore,
      cells,
      stats,
      mode,
    });
    if (derived.length > 0) return derived.slice(0, 4);
    return [{ id: 'perfect', text: 'PERFECT MATRIX!', tone: 'emerald' }];
  }, [isVictory, cleared, rarityScore, cells, stats, mode]);

  const defeatChips = useMemo(() => {
    if (isVictory) return [];
    const chips: Array<{ id: string; text: string; tone: string }> = [];
    if (cleared >= 6) {
      chips.push({ id: 'close', text: 'SO CLOSE!', tone: 'amber' });
    }
    chips.push({
      id: 'left',
      text: `${9 - cleared} ${9 - cleared === 1 ? 'CELL' : 'CELLS'} LEFT`,
      tone: 'rose',
    });
    if (wrongGuesses > 0) {
      chips.push({
        id: 'misses',
        text: `${wrongGuesses} ${wrongGuesses === 1 ? 'MISS' : 'MISSES'}`,
        tone: 'slate',
      });
    }
    chips.push({ id: 'rematch', text: 'READY FOR REMATCH', tone: 'cyan' });
    return chips;
  }, [isVictory, cleared, wrongGuesses]);

  const firstMissedHint = useMemo(() => {
    if (isVictory) return null;
    const hints = buildMissedCellHints({ puzzle, cells, catalog });
    return hints[0] || null;
  }, [isVictory, puzzle, cells, catalog]);

  // Strict Win-Only Rewards: 0 PokéCoins & 0 Trainer XP on Defeat
  const earnedCoins = isVictory ? Math.max(0, Number(rewards?.pokecoins || 0)) : 0;
  const earnedXp = isVictory ? Math.max(0, Number(rewards?.xp || 0)) : 0;

  const streak = Number(stats?.currentStreak || 0);
  const bestStreak = Math.max(streak, Number(stats?.bestStreak || 0));
  const diffLabel =
    String(endlessDifficulty || 'tactical').charAt(0).toUpperCase() +
    String(endlessDifficulty || 'tactical').slice(1);
  const modeLabel = mode === 'daily' ? 'Daily Matrix' : `Endless • ${diffLabel}`;

  return (
    <main
      data-testid={isVictory ? 'pokegrid-standalone-victory' : 'pokegrid-standalone-defeat'}
      data-outcome={outcome}
      className="relative isolate min-h-dvh w-full flex flex-col justify-between overflow-x-clip pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-0 bg-[#070b14] text-slate-100"
    >
      <PokeGridBackdrop tone={isVictory ? 'victory' : 'defeat'} />

      {/* MINIMAL TOP BAR (CORNERS ONLY) */}
      <header className="relative z-10 w-full px-4 sm:px-6 pt-4 flex items-center justify-between gap-3">
        <button
          type="button"
          data-testid="pokegrid-result-back-hub"
          onClick={() => {
            playSfx('uiBack', { forceGesture: true });
            onBackToHub();
          }}
          className="inline-flex items-center gap-2 bg-[#0d1422]/60 backdrop-blur-md border border-white/15 hover:border-cyan-400/50 hover:bg-[#131d33]/75 rounded-full px-4 min-h-[44px] text-xs sm:text-sm font-bold text-white shadow-[0_8px_24px_rgba(0,0,0,0.35)] transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 text-cyan-300" />
          <span>Back to Hub</span>
        </button>

        <div className="flex items-center gap-2">
          <div className="hidden md:block">
            <AudioControls variant="compact" />
          </div>
          <div className="inline-flex items-center gap-2.5 bg-[#0d1422]/60 backdrop-blur-md border border-white/15 rounded-full px-3.5 py-1.5 min-h-[44px] shadow-[0_8px_24px_rgba(0,0,0,0.35)]">
            <div className="w-7 h-7 rounded-full bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
              <User className="w-3.5 h-3.5 text-cyan-200" />
            </div>
            <div className="text-left leading-tight">
              <div className="text-xs font-extrabold text-white">
                @{safeHandle} <span className="text-slate-300 font-semibold">(Lv. {trainerLevel})</span>
              </div>
              <div className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-300">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                <span>Live Rank</span>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* CENTERED STANDALONE VICTORY OR DEFEAT CARD */}
      <div className="relative z-10 flex-1 flex items-center justify-center p-4 sm:p-6">
        {isVictory ? (
          <section
            aria-label="PokéGrid Victory Summary"
            className="relative w-full max-w-md sm:max-w-[500px] bg-[#0d1422]/68 backdrop-blur-xl border border-amber-400/45 rounded-2xl sm:rounded-3xl p-4 sm:p-7 shadow-[0_0_55px_rgba(251,191,36,0.20),0_18px_45px_rgba(0,0,0,0.5)] ring-1 ring-inset ring-white/10 text-center overflow-hidden"
          >
            {/* Subtle CSS Spark/Confetti Accents (respects prefers-reduced-motion) */}
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
              {VICTORY_SPARKS.map((sp, i) => (
                <span
                  key={i}
                  className="absolute rounded-full motion-safe:animate-pulse"
                  style={{
                    left: sp.left,
                    top: sp.top,
                    width: sp.size,
                    height: sp.size,
                    backgroundColor: sp.color,
                    boxShadow: `0 0 12px ${sp.color}`,
                    animationDelay: sp.delay,
                  }}
                />
              ))}
            </div>

            {/* 1. Trophy Header */}
            <div className="relative z-10 flex flex-col items-center">
              <div className="relative w-16 h-16 sm:w-[74px] sm:h-[74px] rounded-2xl bg-gradient-to-b from-amber-300/25 via-amber-400/15 to-transparent border border-amber-300/45 flex items-center justify-center shadow-[0_0_32px_rgba(251,191,36,0.35)] mb-3">
                <Trophy className="w-9 h-9 sm:w-10 sm:h-10 text-amber-300 drop-shadow-[0_0_16px_rgba(251,191,36,0.65)]" />
                <Sparkles className="w-4 h-4 text-yellow-200 absolute -top-1.5 -right-1.5 motion-safe:animate-pulse" />
              </div>

              {/* 2. Title & Subtitle Pill */}
              <h1 className="font-display text-2xl sm:text-3xl font-black tracking-wide text-amber-200 drop-shadow-[0_2px_14px_rgba(251,191,36,0.35)]">
                MATRIX MASTERED!
              </h1>
              <div className="mt-2 inline-flex items-center gap-1.5 px-4 py-1 rounded-full bg-cyan-950/55 border border-cyan-400/45 text-[11px] sm:text-xs font-extrabold tracking-wider uppercase text-cyan-100 shadow-[0_0_18px_rgba(34,211,238,0.18)]">
                <span className="text-amber-300">✨</span>
                <span>PERFECT {cleared}/9 MATCH • VICTORY!</span>
                <span className="text-amber-300">✨</span>
              </div>
            </div>

            {/* 3. Achievement Badges Row */}
            <div className="relative z-10 flex flex-wrap justify-center gap-2 mt-3.5">
              {achievements.map((badge, idx) => (
                <span
                  key={badge.id || idx}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[10px] font-black uppercase tracking-wider ${
                    idx % 2 === 0
                      ? 'bg-amber-400/12 border-amber-400/40 text-amber-200'
                      : 'bg-cyan-400/12 border-cyan-400/40 text-cyan-200'
                  }`}
                >
                  <Sparkles className="w-2.5 h-2.5 shrink-0" />
                  <span>{badge.text}</span>
                </span>
              ))}
            </div>

            {/* 4. 2x2 Stat Tiles Grid */}
            <div className="relative z-10 grid grid-cols-2 gap-3 mt-4 text-center">
              <div className="bg-[#070b14]/55 backdrop-blur-sm border border-white/10 rounded-xl p-3">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-200">
                  RARITY SCORE: <span className="font-mono-num text-amber-300">{rarityScore}</span>
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Avg {avgPickRate}% Pick Rate
                </div>
              </div>

              <div className="bg-[#070b14]/55 backdrop-blur-sm border border-white/10 rounded-xl p-3">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-200">
                  ACCURACY:{' '}
                  <span className="font-mono-num text-emerald-300">
                    {accuracy}% ({cleared}/9)
                  </span>
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">All Cells Verified</div>
              </div>

              <div className="bg-[#070b14]/55 backdrop-blur-sm border border-white/10 rounded-xl p-3">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-200">
                  TIME ELAPSED:{' '}
                  <span className="font-mono-num text-cyan-300">
                    {formatElapsedMMSS(elapsedSeconds)}
                  </span>
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">{modeLabel}</div>
              </div>

              <div className="bg-[#070b14]/55 backdrop-blur-sm border border-white/10 rounded-xl p-3">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-200 inline-flex items-center justify-center gap-1">
                  <span>
                    {mode === 'daily' ? 'DAILY STREAK:' : 'CLEAR STREAK:'}{' '}
                    <span className="font-mono-num text-amber-300">
                      {streak} {streak === 1 ? 'DAY' : 'DAYS'}
                    </span>
                  </span>
                  <Flame className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">Best: {bestStreak}</div>
              </div>
            </div>

            {/* 5. Rewards Bar (Win-Only Grant) */}
            <div className="relative z-10 mt-3 rounded-xl bg-[#070b14]/60 border border-amber-400/30 p-3 grid grid-cols-2 gap-3 items-center">
              <div className="flex flex-col items-center">
                <div className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-black text-amber-200 font-mono-num">
                  <Coins className="w-4 h-4 text-amber-300 shrink-0" />
                  <span>+{earnedCoins} PokéCoins</span>
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  {mode === 'daily' ? 'Daily Matrix Reward' : 'Endless Clear Reward'}
                </div>
              </div>

              <div className="flex flex-col items-center border-l border-white/10 pl-2">
                <div className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-black text-cyan-200 font-mono-num">
                  <Zap className="w-4 h-4 text-amber-300 fill-amber-300 shrink-0" />
                  <span>+{earnedXp} Trainer XP</span>
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  {rewards?.immaculate ? 'Immaculate Clear Bonus' : 'Win Bonus'}
                </div>
              </div>
            </div>

            {/* 6. 2x2 Action Button Grid */}
            <div className="relative z-10 grid grid-cols-2 gap-3 mt-5">
              <button
                type="button"
                data-testid="pokegrid-victory-play-again"
                onClick={() => {
                  playSfx('uiClick', { forceGesture: true });
                  onPlayAgain();
                }}
                className="inline-flex items-center justify-center gap-1.5 bg-gradient-to-r from-cyan-400 via-sky-300 to-amber-300 hover:brightness-110 text-slate-950 font-black text-xs uppercase tracking-wider min-h-[46px] px-3 rounded-xl shadow-[0_0_20px_rgba(34,211,238,0.35)] transition-all cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                <span>PLAY AGAIN</span>
              </button>

              <button
                type="button"
                data-testid="pokegrid-victory-play-endless"
                onClick={() => {
                  playSfx('uiClick', { forceGesture: true });
                  onPlayEndless();
                }}
                className="inline-flex items-center justify-center gap-1.5 border border-cyan-400/60 bg-cyan-950/35 hover:bg-cyan-500/20 text-cyan-100 font-bold text-xs uppercase tracking-wider min-h-[46px] px-3 rounded-xl transition-colors cursor-pointer"
              >
                <InfinityIcon className="w-4 h-4 text-cyan-300 shrink-0" />
                <span>PLAY ENDLESS</span>
              </button>

              <button
                type="button"
                data-testid="pokegrid-victory-inspect"
                onClick={() => {
                  playSfx('uiClick', { forceGesture: true });
                  onInspectSolutions();
                }}
                className="inline-flex items-center justify-center gap-1.5 bg-[#070b14]/55 hover:bg-white/10 border border-white/15 text-slate-200 font-bold text-[11px] uppercase tracking-wider min-h-[44px] px-3 rounded-xl transition-colors cursor-pointer"
              >
                <Search className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                <span>INSPECT SOLUTIONS</span>
              </button>

              <button
                type="button"
                data-testid="pokegrid-victory-share"
                onClick={() => {
                  playSfx('uiClick', { forceGesture: true });
                  onShareResult();
                }}
                className="inline-flex items-center justify-center gap-1.5 bg-[#070b14]/55 hover:bg-white/10 border border-white/15 text-slate-200 font-bold text-[11px] uppercase tracking-wider min-h-[44px] px-3 rounded-xl transition-colors cursor-pointer"
              >
                {copiedShare ? (
                  <Check className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                ) : (
                  <Share2 className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                )}
                <span>{copiedShare ? 'COPIED!' : 'SHARE RESULT'}</span>
              </button>
            </div>
          </section>
        ) : (
          <section
            aria-label="PokéGrid Defeat Summary"
            className="relative w-full max-w-md sm:max-w-[500px] bg-[#120d17]/72 backdrop-blur-xl border border-rose-400/45 rounded-2xl sm:rounded-3xl p-4 sm:p-7 shadow-[0_0_50px_rgba(244,63,94,0.18),0_18px_45px_rgba(0,0,0,0.55)] ring-1 ring-inset ring-white/10 text-center overflow-hidden"
          >
            {/* 1. Cracked-Shield Fractured-Grid Emblem */}
            <div className="relative z-10 flex flex-col items-center">
              <div className="motion-safe:animate-pulse mb-2">
                <FracturedGridShieldSvg />
              </div>

              {/* 2. Title & Subtitle Pill */}
              <h1 className="font-display text-2xl sm:text-3xl font-black tracking-wide text-rose-200 drop-shadow-[0_2px_14px_rgba(244,63,94,0.35)]">
                MATRIX FAILED
              </h1>
              <p className="text-[11px] font-black uppercase tracking-[0.22em] text-rose-300/80 mt-0.5">
                {surrendered ? 'RUN ENDED EARLY' : 'OUT OF GUESSES'}
              </p>

              <div className="mt-2.5 inline-flex items-center gap-1.5 bg-rose-950/50 border border-rose-400/45 text-rose-200 text-xs font-extrabold px-4 py-1 rounded-full tracking-wider uppercase">
                <span>✕</span>
                <span>{cleared}/9 CELLS CLEARED • DEFEAT</span>
                <span>✕</span>
              </div>
            </div>

            {/* 3. Run Insight Chips */}
            <div className="relative z-10 flex flex-wrap justify-center gap-2 mt-3.5">
              {defeatChips.map((chip) => (
                <span
                  key={chip.id}
                  className={`inline-flex items-center px-2.5 py-1 rounded-full border text-[10px] font-black uppercase tracking-wider ${
                    chip.tone === 'amber'
                      ? 'bg-amber-400/12 border-amber-400/40 text-amber-200'
                      : chip.tone === 'rose'
                        ? 'bg-rose-500/15 border-rose-400/40 text-rose-200'
                        : chip.tone === 'cyan'
                          ? 'bg-cyan-400/12 border-cyan-400/35 text-cyan-200'
                          : 'bg-white/[0.05] border-white/15 text-slate-300'
                  }`}
                >
                  {chip.text}
                </span>
              ))}
            </div>

            {/* 4. 2x2 Stat Tiles Grid */}
            <div className="relative z-10 grid grid-cols-2 gap-3 mt-4 text-center">
              <div className="bg-[#070b14]/60 backdrop-blur-sm border border-white/10 rounded-xl p-3">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-200">
                  CELLS CLEARED: <span className="font-mono-num text-rose-300">{cleared}/9</span>
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  {9 - cleared} Remaining
                </div>
              </div>

              <div className="bg-[#070b14]/60 backdrop-blur-sm border border-white/10 rounded-xl p-3">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-200">
                  ACCURACY: <span className="font-mono-num text-amber-300">{accuracy}%</span>
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  {cleared}/{totalAttempts} Valid Picks
                </div>
              </div>

              <div className="bg-[#070b14]/60 backdrop-blur-sm border border-white/10 rounded-xl p-3">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-200">
                  TIME ELAPSED:{' '}
                  <span className="font-mono-num text-cyan-300">
                    {formatElapsedMMSS(elapsedSeconds)}
                  </span>
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">{modeLabel}</div>
              </div>

              <div className="bg-[#070b14]/60 backdrop-blur-sm border border-white/10 rounded-xl p-3">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-200">
                  DAILY STREAK:{' '}
                  <span className="font-mono-num text-slate-200">
                    {streak} {streak === 1 ? 'DAY' : 'DAYS'}
                  </span>
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">Best: {bestStreak}</div>
              </div>
            </div>

            {/* 5. Strict Win-Only No-Reward Gate Banner */}
            <div className="relative z-10 mt-3 rounded-xl bg-[#070b14]/65 border border-white/10 p-3 flex flex-col items-center gap-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-300 font-mono-num">
                <Lock className="w-3.5 h-3.5 text-rose-300 shrink-0" />
                <span>0 PokéCoins • 0 Trainer XP</span>
              </div>
              <p className="text-[11px] text-slate-400">
                Clear all 9/9 cells to unlock victory rewards.
              </p>
              {firstMissedHint && (
                <p className="text-[10px] text-amber-200/85 pt-0.5 truncate max-w-full">
                  Tip: {firstMissedHint.rowLabel} × {firstMissedHint.colLabel} had{' '}
                  {firstMissedHint.totalValid} valid answers
                  {firstMissedHint.examples?.[0]?.display_name
                    ? ` (e.g. ${firstMissedHint.examples[0].display_name})`
                    : ''}
                  .
                </p>
              )}
            </div>

            {/* 6. 2x2 Action Button Grid */}
            <div className="relative z-10 grid grid-cols-2 gap-3 mt-5">
              <button
                type="button"
                data-testid="pokegrid-defeat-try-again"
                onClick={() => {
                  playSfx('uiClick', { forceGesture: true });
                  onPlayAgain();
                }}
                className="inline-flex items-center justify-center gap-1.5 bg-gradient-to-r from-rose-500 via-orange-400 to-amber-300 hover:brightness-110 text-slate-950 font-black text-xs uppercase tracking-wider min-h-[46px] px-3 rounded-xl shadow-[0_0_20px_rgba(244,63,94,0.3)] transition-all cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                <span>TRY AGAIN</span>
              </button>

              <button
                type="button"
                data-testid="pokegrid-defeat-play-endless"
                onClick={() => {
                  playSfx('uiClick', { forceGesture: true });
                  onPlayEndless();
                }}
                className="inline-flex items-center justify-center gap-1.5 border border-cyan-400/55 bg-cyan-950/35 hover:bg-cyan-500/20 text-cyan-100 font-bold text-xs uppercase tracking-wider min-h-[46px] px-3 rounded-xl transition-colors cursor-pointer"
              >
                <InfinityIcon className="w-4 h-4 text-cyan-300 shrink-0" />
                <span>PLAY ENDLESS</span>
              </button>

              <button
                type="button"
                data-testid="pokegrid-defeat-inspect"
                onClick={() => {
                  playSfx('uiClick', { forceGesture: true });
                  onInspectSolutions();
                }}
                className="inline-flex items-center justify-center gap-1.5 bg-[#070b14]/60 hover:bg-white/10 border border-white/15 text-slate-200 font-bold text-[11px] uppercase tracking-wider min-h-[44px] px-3 rounded-xl transition-colors cursor-pointer"
              >
                <Search className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                <span>INSPECT SOLUTIONS</span>
              </button>

              <button
                type="button"
                data-testid="pokegrid-defeat-share"
                onClick={() => {
                  playSfx('uiClick', { forceGesture: true });
                  onShareResult();
                }}
                className="inline-flex items-center justify-center gap-1.5 bg-[#070b14]/60 hover:bg-white/10 border border-white/15 text-slate-200 font-bold text-[11px] uppercase tracking-wider min-h-[44px] px-3 rounded-xl transition-colors cursor-pointer"
              >
                {copiedShare ? (
                  <Check className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                ) : (
                  <Share2 className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                )}
                <span>{copiedShare ? 'COPIED!' : 'SHARE RESULT'}</span>
              </button>
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
