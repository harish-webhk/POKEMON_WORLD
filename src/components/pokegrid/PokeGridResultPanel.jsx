import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Coins,
  Eye,
  Flame,
  Infinity as InfinityIcon,
  RotateCcw,
  Share2,
  Sparkles,
  Swords,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  GRID_CELL_COUNT,
  GRID_SIZE,
  getValidPokemonForCell,
} from '../../pokegrid/pokegridEngine.js';
import {
  getPokeGridAudioPrefs,
  playPokeGridOutcomeSound,
  savePokeGridAudioPrefs,
} from '../../pokegrid/pokegridResultAudio.js';

function useAnimatedCounter(targetValue, durationMs = 680) {
  const safeTarget = Math.max(0, Math.round(Number(targetValue || 0)));
  const [display, setDisplay] = useState(safeTarget);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
      setDisplay(safeTarget);
      return undefined;
    }
    let rafId = null;
    const startTs = performance.now();
    const tick = (now) => {
      const progress = Math.min(1, (now - startTs) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(safeTarget * eased));
      if (progress < 1) {
        rafId = window.requestAnimationFrame(tick);
      }
    };
    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId != null) window.cancelAnimationFrame(rafId);
    };
  }, [safeTarget, durationMs]);

  return display;
}

export function formatElapsedMMSS(totalSeconds) {
  const s = Math.max(0, Math.floor(Number(totalSeconds || 0)));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function getCelebrationTier({ solvedCount = 0, rarityScore = 900 } = {}) {
  if (solvedCount < GRID_CELL_COUNT) return 'defeat';
  if (rarityScore <= 150) return 'legendary';
  return 'perfect';
}

/**
 * Derives dynamic achievement messages strictly from real match metrics.
 * Never returns an achievement unless its actual condition is satisfied.
 */
export function derivePokeGridAchievements({
  solvedCount = 0,
  rarityScore = 900,
  cells = [],
  stats = {},
  mode = 'daily',
} = {}) {
  const badges = [];
  const rarePickCount = (cells || []).filter(
    (c) => Boolean(c?.pokemon) && Number(c.rarityPct) <= 5.0
  ).length;

  if (solvedCount === GRID_CELL_COUNT && rarityScore <= 150) {
    badges.push({ id: 'legendary', text: 'LEGENDARY KNOWLEDGE!', tone: 'gold' });
  }
  if (solvedCount === GRID_CELL_COUNT) {
    badges.push({ id: 'perfect', text: 'PERFECT MATRIX!', tone: 'emerald' });
  }
  if (rarePickCount >= 1) {
    badges.push({ id: 'rare', text: 'RARE FIND MASTER!', tone: 'cyan' });
  }
  if (mode === 'daily' && Number(stats?.currentStreak || 0) >= 2) {
    badges.push({ id: 'streak', text: 'YOUR STREAK IS GROWING!', tone: 'amber' });
  }
  if (solvedCount === GRID_CELL_COUNT && Number(stats?.totalGames || 0) <= 1) {
    badges.push({ id: 'first', text: 'YOUR JOURNEY BEGINS!', tone: 'violet' });
  }
  return badges;
}

/**
 * Builds real learning hints for every missed/unsolved cell using the live catalogue.
 */
export function buildMissedCellHints({ puzzle, cells = [], catalog = [] } = {}) {
  if (!puzzle?.rows || !puzzle?.cols) return [];
  const hints = [];
  for (let rIdx = 0; rIdx < GRID_SIZE; rIdx += 1) {
    for (let cIdx = 0; cIdx < GRID_SIZE; cIdx += 1) {
      const cellIdx = rIdx * GRID_SIZE + cIdx;
      if (cells[cellIdx]?.pokemon) continue;
      const rowC = puzzle.rows[rIdx];
      const colC = puzzle.cols[cIdx];
      const valid = getValidPokemonForCell(puzzle, rIdx, cIdx, catalog);
      const examples = valid.slice(0, 3).map((p) => p.display_name || p.name);
      hints.push({
        cellIdx,
        rowLabel: rowC?.shortLabel || rowC?.label || 'Row',
        colLabel: colC?.shortLabel || colC?.label || 'Col',
        examples,
        totalValid: valid.length,
        insight:
          valid.length > 0
            ? `${examples.join(', ')} ${examples.length === 1 ? 'matches' : 'match'} this slot (${valid.length} valid).`
            : `Study ${rowC?.label || 'row'} + ${colC?.label || 'column'} combinations.`,
      });
    }
  }
  return hints;
}

const SPARKLES = [
  { top: '8%', left: '12%', size: 6, color: '#34D399', delay: '0s' },
  { top: '14%', left: '84%', size: 7, color: '#FACC15', delay: '0.4s' },
  { top: '24%', left: '22%', size: 5, color: '#22D3EE', delay: '0.8s' },
  { top: '20%', left: '72%', size: 6, color: '#34D399', delay: '1.1s' },
  { top: '34%', left: '10%', size: 5, color: '#FACC15', delay: '1.4s' },
  { top: '31%', left: '89%', size: 6, color: '#22D3EE', delay: '0.6s' },
];

export default function PokeGridResultPanel({
  puzzle,
  cells = [],
  catalog = [],
  mode = 'daily',
  solvedCount = 0,
  rarityScore = 900,
  elapsedSeconds = 0,
  rewards = null,
  stats = {},
  copiedShare = false,
  onPlayAgain,
  onPlayEndless,
  onOpenBattleModes,
  onInspectSolutions,
  onShareResult,
  onBackToGrid,
}) {
  const isVictory = solvedCount === GRID_CELL_COUNT;
  const tier = getCelebrationTier({ solvedCount, rarityScore });
  const [audioPrefs, setAudioPrefs] = useState(() => getPokeGridAudioPrefs());

  const achievements = useMemo(
    () => derivePokeGridAchievements({ solvedCount, rarityScore, cells, stats, mode }),
    [solvedCount, rarityScore, cells, stats, mode]
  );

  const missedHints = useMemo(
    () => (isVictory ? [] : buildMissedCellHints({ puzzle, cells, catalog })),
    [isVictory, puzzle, cells, catalog]
  );

  const avgPickRate = useMemo(() => {
    const solved = (cells || []).filter((c) => Boolean(c?.pokemon));
    if (solved.length === 0) return null;
    const sum = solved.reduce((acc, c) => acc + Number(c.rarityPct || 0), 0);
    return Number((sum / solved.length).toFixed(1));
  }, [cells]);

  const animatedRarity = useAnimatedCounter(rarityScore, 720);
  const animatedXp = useAnimatedCounter(rewards?.xp || 0, 680);
  const animatedCoins = useAnimatedCounter(rewards?.pokecoins || 0, 680);
  const accuracyPct = Math.round((solvedCount / GRID_CELL_COUNT) * 100);

  const handleToggleMute = () => {
    const next = savePokeGridAudioPrefs({ ...audioPrefs, muted: !audioPrefs.muted });
    setAudioPrefs(next);
    if (!next.muted) {
      playPokeGridOutcomeSound(isVictory ? tier : 'defeat', next);
    }
  };

  const handleVolumeChange = (e) => {
    const vol = Number(e.target.value);
    const next = savePokeGridAudioPrefs({ muted: vol <= 0.01, volume: vol });
    setAudioPrefs(next);
  };

  const audioBar = (
    <div className="flex items-center gap-2 text-[11px] text-slate-300">
      <button
        type="button"
        data-testid="pokegrid-sound-toggle"
        onClick={handleToggleMute}
        aria-label={audioPrefs.muted ? 'Unmute PokéGrid Sound' : 'Mute PokéGrid Sound'}
        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700/80 text-slate-200 cursor-pointer"
      >
        {audioPrefs.muted ? (
          <VolumeX className="w-3.5 h-3.5 text-slate-400" />
        ) : (
          <Volume2 className="w-3.5 h-3.5 text-emerald-300" />
        )}
        <span className="font-bold">{audioPrefs.muted ? 'Sound OFF' : 'Sound ON'}</span>
      </button>
      <input
        type="range"
        min="0"
        max="1"
        step="0.05"
        aria-label="PokéGrid Sound Volume"
        value={audioPrefs.muted ? 0 : audioPrefs.volume}
        onChange={handleVolumeChange}
        className="w-16 accent-emerald-400 cursor-pointer"
      />
    </div>
  );

  if (isVictory) {
    const showExtraParticles = tier === 'legendary';
    return (
      <aside
        data-testid="pokegrid-result-panel"
        data-outcome="victory"
        data-tier={tier}
        className="relative overflow-hidden rounded-2xl border-2 border-emerald-400/75 bg-[#0d1422]/65 backdrop-blur-md p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-[0_0_45px_rgba(16,185,129,0.24),inset_0_1px_0_rgba(110,231,183,0.22)]"
      >
        {/* Subtle Ambient Celebration Sparkles */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          <div
            className="absolute -top-12 left-1/2 -translate-x-1/2 w-64 h-40 rounded-full blur-3xl opacity-35"
            style={{
              background:
                tier === 'legendary'
                  ? 'radial-gradient(circle, rgba(250,204,21,0.7) 0%, rgba(16,185,129,0.35) 55%, transparent 80%)'
                  : 'radial-gradient(circle, rgba(16,185,129,0.65) 0%, rgba(34,211,238,0.3) 55%, transparent 80%)',
            }}
          />
          {SPARKLES.slice(0, showExtraParticles ? 6 : 4).map((s, idx) => (
            <span
              key={idx}
              className="absolute rounded-full animate-pulse"
              style={{
                top: s.top,
                left: s.left,
                width: `${s.size}px`,
                height: `${s.size}px`,
                backgroundColor: s.color,
                boxShadow: `0 0 10px ${s.color}`,
                animationDelay: s.delay,
              }}
            />
          ))}
        </div>

        <div className="relative z-10 space-y-4">
          {/* Trophy Hero + Headline */}
          <div className="text-center space-y-2 pt-1">
            <div className="relative inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-b from-amber-300/25 via-amber-500/15 to-emerald-500/10 border border-amber-300/65 shadow-[0_0_28px_rgba(250,204,21,0.35)]">
              <Trophy className="w-9 h-9 text-amber-300 drop-shadow-[0_0_12px_rgba(250,204,21,0.75)]" />
            </div>

            <h2 className="font-display text-2xl sm:text-[28px] font-black uppercase tracking-tight leading-none bg-gradient-to-r from-emerald-200 via-amber-200 to-cyan-200 bg-clip-text text-transparent">
              MATRIX MASTERED!
            </h2>

            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/65 text-[11px] font-black uppercase tracking-wider text-emerald-200">
              <Trophy className="w-3 h-3 text-amber-300" />
              <span>PERFECT 9/9 MATCH • VICTORY!</span>
            </div>

            {/* Dynamic Real Achievement Pills */}
            {achievements.length > 0 && (
              <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
                {achievements.map((b) => (
                  <span
                    key={b.id}
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border ${
                      b.tone === 'gold'
                        ? 'bg-amber-400/20 border-amber-300/70 text-amber-200'
                        : b.tone === 'emerald'
                          ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                          : b.tone === 'cyan'
                            ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200'
                            : b.tone === 'amber'
                              ? 'bg-orange-500/20 border-orange-400/60 text-orange-200'
                              : 'bg-violet-500/20 border-violet-400/60 text-violet-200'
                    }`}
                  >
                    <Sparkles className="w-2.5 h-2.5" />
                    {b.text}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* 2x2 Real Match Statistics */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl bg-[#0B1422]/90 border border-slate-700/80 p-3 text-center">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Rarity Score
              </div>
              <div className="font-display text-lg font-black text-white font-mono-num mt-0.5">
                {animatedRarity}
              </div>
              {avgPickRate != null && (
                <div className="text-[10px] font-semibold text-cyan-300 font-mono-num">
                  Avg {avgPickRate}% Pick Rate
                </div>
              )}
            </div>

            <div className="rounded-xl bg-[#0B1422]/90 border border-slate-700/80 p-3 text-center">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Accuracy
              </div>
              <div className="font-display text-lg font-black text-emerald-300 font-mono-num mt-0.5">
                {accuracyPct}% (9/9)
              </div>
              <div className="text-[10px] font-semibold text-slate-400">
                All Slots Verified
              </div>
            </div>

            <div className="rounded-xl bg-[#0B1422]/90 border border-slate-700/80 p-3 text-center">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Time Elapsed
              </div>
              <div className="font-display text-lg font-black text-white font-mono-num mt-0.5">
                {formatElapsedMMSS(elapsedSeconds)}
              </div>
              <div className="text-[10px] font-semibold text-slate-400">
                {mode === 'daily' ? 'Daily Matrix' : 'Endless Matrix'}
              </div>
            </div>

            <div className="rounded-xl bg-[#0B1422]/90 border border-slate-700/80 p-3 text-center">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Daily Streak
              </div>
              <div className="font-display text-lg font-black text-amber-300 font-mono-num mt-0.5 inline-flex items-center gap-1">
                {Number(stats?.currentStreak || 0)} {Number(stats?.currentStreak || 0) === 1 ? 'DAY' : 'DAYS'}
                <Flame className="w-4 h-4 text-orange-400" />
              </div>
              <div className="text-[10px] font-semibold text-slate-400">
                Best: {Number(stats?.bestStreak || stats?.currentStreak || 0)}
              </div>
            </div>
          </div>

          {/* Real Rewards Bar */}
          <div className="rounded-xl bg-gradient-to-r from-amber-500/12 via-emerald-500/12 to-cyan-500/12 border border-amber-400/40 px-3.5 py-2.5 flex items-center justify-around gap-2 text-center">
            <div>
              <div className="font-mono-num text-sm font-black text-amber-300 inline-flex items-center gap-1">
                <Coins className="w-3.5 h-3.5" />+{animatedCoins}
              </div>
              <div className="text-[10px] text-slate-400 font-semibold">PokéCoins Credited</div>
            </div>
            <div className="h-7 w-px bg-slate-700/80" />
            <div>
              <div className="font-mono-num text-sm font-black text-cyan-200 inline-flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5 text-cyan-300" />+{animatedXp}
              </div>
              <div className="text-[10px] text-slate-400 font-semibold">Trainer XP Earned</div>
            </div>
          </div>

          {/* Primary & Secondary Victory Actions */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              data-testid="pokegrid-play-again-btn"
              onClick={onPlayAgain}
              className="py-2.5 px-3 rounded-xl bg-gradient-to-r from-emerald-400 via-teal-400 to-cyan-400 hover:brightness-110 text-slate-950 font-display text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-1.5 shadow-[0_0_22px_rgba(16,185,129,0.4)] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Play Again
            </button>

            <button
              type="button"
              data-testid="pokegrid-play-endless-btn"
              onClick={onPlayEndless}
              className="py-2.5 px-3 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/65 text-cyan-100 font-display text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <InfinityIcon className="w-3.5 h-3.5 text-cyan-300" />
              Play Endless
            </button>

            <button
              type="button"
              data-testid="pokegrid-inspect-solutions-btn"
              onClick={onInspectSolutions}
              className="py-2 px-3 rounded-xl bg-[#0D1627] hover:bg-slate-800 border border-slate-700 text-slate-200 text-[11px] font-black uppercase tracking-wider inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5 text-cyan-300" />
              Inspect Solutions
            </button>

            <button
              type="button"
              data-testid="pokegrid-share-result-btn"
              onClick={onShareResult}
              className="py-2 px-3 rounded-xl bg-[#0D1627] hover:bg-slate-800 border border-slate-700 text-slate-200 text-[11px] font-black uppercase tracking-wider inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {copiedShare ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-300" />
                  <span className="text-emerald-300">Copied!</span>
                </>
              ) : (
                <>
                  <Share2 className="w-3.5 h-3.5 text-amber-300" />
                  <span>Share Result</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Footer: Sound Toggle + Battle Modes + Back to PokéGrid */}
        <div className="relative z-10 pt-3 border-t border-slate-800/90 flex flex-wrap items-center justify-between gap-2">
          {audioBar}
          <div className="flex items-center gap-2.5 text-[11px] font-bold">
            <button
              type="button"
              onClick={onOpenBattleModes}
              className="inline-flex items-center gap-1 text-violet-300 hover:text-violet-200 cursor-pointer"
            >
              <Swords className="w-3.5 h-3.5" />
              Battle Modes
            </button>
            <button
              type="button"
              onClick={onBackToGrid}
              className="inline-flex items-center gap-1 text-slate-400 hover:text-white cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to PokéGrid
            </button>
          </div>
        </div>
      </aside>
    );
  }

  // DEFEAT / INCOMPLETE EXPERIENCE (OUT OF GUESSES)
  return (
    <aside
      data-testid="pokegrid-result-panel"
      data-outcome="defeat"
      className="relative overflow-hidden rounded-2xl border-2 border-violet-400/55 bg-[#0d1422]/65 backdrop-blur-md p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-[0_0_40px_rgba(139,92,246,0.22),inset_0_1px_0_rgba(251,191,36,0.18)]"
    >
      <div className="relative z-10 space-y-4">
        {/* Encouraging Header */}
        <div className="flex items-start gap-3">
          <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-amber-400/25 via-sky-500/20 to-violet-500/25 border border-amber-400/55 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-6 h-6 text-amber-300" />
          </div>
          <div className="space-y-1">
            <h2 className="font-display text-lg sm:text-xl font-black uppercase tracking-tight leading-tight bg-gradient-to-r from-amber-200 via-sky-200 to-violet-300 bg-clip-text text-transparent">
              NOT THIS TIME! KEEP GOING!
            </h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              Every attempt makes you a better Trainer. Your knowledge grows with every guess.
            </p>
          </div>
        </div>

        {/* Matrix Progress Bar (9 Segmented Cells) */}
        <div className="rounded-xl bg-[#0B1324]/90 border border-slate-700/80 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between text-xs font-black uppercase tracking-wider">
            <span className="text-white">
              MATRIX PROGRESS: <span className="text-cyan-300 font-mono-num">{solvedCount} / 9</span> CORRECT
            </span>
            <span className="font-mono-num text-[11px] text-slate-400">
              {formatElapsedMMSS(elapsedSeconds)}
            </span>
          </div>

          <div className="grid grid-cols-9 gap-1.5">
            {Array.from({ length: GRID_CELL_COUNT }, (_, idx) => {
              const solved = Boolean(cells[idx]?.pokemon);
              return (
                <div
                  key={idx}
                  className={`h-2.5 rounded-full transition-all ${
                    solved
                      ? 'bg-gradient-to-r from-cyan-400 to-emerald-400 shadow-[0_0_8px_rgba(34,211,238,0.45)]'
                      : 'bg-gradient-to-r from-amber-500/65 to-violet-500/65 border border-amber-400/40'
                  }`}
                />
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-num font-bold pt-0.5">
            <span className="text-amber-300">
              +{animatedXp} Trainer XP • +{animatedCoins} PokéCoins Earned
            </span>
            <span className="text-slate-400">Rarity Score: {animatedRarity}</span>
          </div>
        </div>

        {/* Learning Summary & Missed Cell Hints */}
        <div className="rounded-xl bg-[#0A1120]/90 border border-slate-800 p-3.5 space-y-2.5">
          <div className="text-[11px] font-black uppercase tracking-wider text-sky-300">
            Learning Summary &amp; Hints ({missedHints.length} Missed)
          </div>

          <div className="space-y-2 max-h-[200px] overflow-y-auto pr-1">
            {missedHints.slice(0, 5).map((h) => (
              <div
                key={h.cellIdx}
                className="rounded-lg bg-slate-950/70 border border-amber-500/25 px-3 py-2 text-xs"
              >
                <div className="font-bold text-amber-200">
                  Cell ({h.rowLabel} + {h.colLabel})
                </div>
                <div className="text-[11px] text-slate-300 mt-0.5">{h.insight}</div>
              </div>
            ))}
            {missedHints.length > 5 && (
              <div className="text-[11px] text-slate-400 text-center">
                +{missedHints.length - 5} more missed cells — click Inspect Solutions to review all.
              </div>
            )}
          </div>

          <p className="text-[11px] text-slate-400 leading-relaxed pt-1 border-t border-slate-800/80">
            Practice makes perfect. Study dual types, regional forms, and generational Pokédexes to master the next matrix!
          </p>
        </div>

        {/* Defeat Action Buttons */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            data-testid="pokegrid-try-again-btn"
            onClick={onPlayAgain}
            className="sm:col-span-2 py-2.5 px-4 rounded-xl bg-gradient-to-r from-amber-400 via-orange-400 to-violet-500 hover:brightness-110 text-slate-950 font-display text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-1.5 shadow-[0_0_22px_rgba(251,191,36,0.3)] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Try Again
          </button>

          <button
            type="button"
            data-testid="pokegrid-inspect-solutions-btn"
            onClick={onInspectSolutions}
            className="py-2 px-3 rounded-xl bg-[#0D1627] hover:bg-slate-800 border border-cyan-400/45 text-cyan-100 text-[11px] font-black uppercase tracking-wider inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5 text-cyan-300" />
            Inspect Solutions
          </button>

          <button
            type="button"
            data-testid="pokegrid-back-grid-btn"
            onClick={onBackToGrid}
            className="py-2 px-3 rounded-xl bg-[#0D1627] hover:bg-slate-800 border border-slate-700 text-slate-200 text-[11px] font-black uppercase tracking-wider inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-slate-400" />
            Back to PokéGrid
          </button>
        </div>
      </div>

      {/* Footer: Sound Control */}
      <div className="relative z-10 pt-3 border-t border-slate-800/90 flex items-center justify-between gap-2">
        {audioBar}
        <button
          type="button"
          onClick={onShareResult}
          className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-400 hover:text-white cursor-pointer"
        >
          <Share2 className="w-3.5 h-3.5" />
          {copiedShare ? 'Copied!' : 'Share'}
        </button>
      </div>
    </aside>
  );
}
