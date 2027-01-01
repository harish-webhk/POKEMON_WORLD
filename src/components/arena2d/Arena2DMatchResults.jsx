import { useEffect, useRef } from 'react';
import {
  Clock,
  Coins,
  Crown,
  Flame,
  Home,
  MapPin,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Star,
  Swords,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import { resolveArena2DResultContinueAction } from '../../arena2d/arena2dNavigation.js';
import { useBattleBgmLock } from '../../context/AudioContext.tsx';
import { playSfx } from '../../lib/audioEngine.ts';
import { pickSquadChallengeMvp } from '../../squad/squadChallenge3DHandoff.ts';
import AudioControls from '../AudioControls.tsx';
import PokemonImage from '../PokemonImage.jsx';
import ArenaBackButton from './ArenaBackButton.jsx';

const CELEBRATION_EMBERS = [
  { left: '8%', top: '18%', size: 6, color: '#22d3ee', delay: '0s' },
  { left: '19%', top: '76%', size: 5, color: '#fde047', delay: '0.4s' },
  { left: '34%', top: '12%', size: 7, color: '#fbbf24', delay: '0.9s' },
  { left: '52%', top: '85%', size: 5, color: '#38bdf8', delay: '0.2s' },
  { left: '68%', top: '14%', size: 6, color: '#fde047', delay: '0.7s' },
  { left: '84%', top: '28%', size: 6, color: '#22d3ee', delay: '1.1s' },
  { left: '91%', top: '74%', size: 5, color: '#fbbf24', delay: '0.5s' },
];

const COINS_SFX_PLAYED_STORAGE_KEY = 'poke_arena3d_coins_sfx_key_v1';

function formatDuration(sec = 0) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function resolveOfficialArtwork(u) {
  const id = Number(u?.speciesId || u?.pokemonId || u?.id || 0);
  const officialUrl =
    u?.artworkUrl ||
    u?.official_artwork_url ||
    (id > 0
      ? `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png`
      : null);
  const spriteUrl =
    u?.spriteUrl ||
    u?.front_default_sprite ||
    (id > 0
      ? `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${id}.png`
      : null);
  return { officialUrl, spriteUrl };
}

function readPersistedFallbackReport() {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return null;
    const raw = window.sessionStorage.getItem('poke_arena3d_last_result_v1');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.report || null;
  } catch {
    return null;
  }
}

/**
 * Championship Frosted-Glass Arena 3D Victory & Defeat Results Screen (`/arena-3d/results`).
 * Features top-right decoupled BGM + SFX controls, staggered 3-star victory header,
 * Hero MVP & Finishing Blow spotlight, dynamic stats & team rosters, and responsive actions.
 */
export default function Arena2DMatchResults({
  report: propReport,
  celebrationKey,
  playerAName,
  playerBName,
  arenaKey = 'grass',
  vsCpu = true,
  cpuDifficulty = 'normal',
  mode = 'quick',
  localSide = 'A',
  storyChapter = null,
  towerFloorClearedPrompt = null,
  squadChallengeRewards = null,
  onChooseOpponent = null,
  onBackToHub = null,
  onRematch,
  onContinue = null,
  onBack = null,
  onChangeTeam = null,
  onChangeArena = null,
  onReturnHome,
  extraResultActions = null,
}) {
  const report = propReport || readPersistedFallbackReport();
  const didWin = Boolean(report && report.winnerSide === localSide);
  const isSquadChallenge = mode === 'squad-challenge';

  // Keep looping BGM strictly suppressed on Arena 3D Battle Results (SFX & cries only)
  useBattleBgmLock(Boolean(report), 'arena3d-match-results');

  const playedCoinRewardRef = useRef(null);
  useEffect(() => {
    if (!report || !didWin) return;
    const key = celebrationKey || `arena3d-res:${report.winnerSide}:${report.durationSeconds}`;
    if (playedCoinRewardRef.current === key) return;
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        if (window.sessionStorage.getItem(COINS_SFX_PLAYED_STORAGE_KEY) === key) {
          playedCoinRewardRef.current = key;
          return;
        }
        window.sessionStorage.setItem(COINS_SFX_PLAYED_STORAGE_KEY, key);
      }
    } catch {
      // Ignore storage errors
    }
    playedCoinRewardRef.current = key;
    const timer = window.setTimeout(() => {
      playSfx('sfx-reward-coins', { forceGesture: true, volumeScale: 0.85 });
    }, 340);
    return () => window.clearTimeout(timer);
  }, [report, didWin, celebrationKey]);

  if (!report) return null;

  const sideAName = report.teamA?.name || playerAName || 'Host Trainer';
  const sideBName = report.teamB?.name || playerBName || 'Challenger';
  const playerStats = localSide === 'B' ? report.teamB : report.teamA;
  const oppStats = localSide === 'B' ? report.teamA : report.teamB;
  const winningRoster = didWin ? playerStats?.roster : oppStats?.roster;
  const mvp = pickSquadChallengeMvp(winningRoster);
  const finishingBlow = report.finishingBlow || null;
  const earnedStars = didWin ? Math.min(3, Math.max(1, playerStats?.aliveCount || 1)) : 0;

  if (isSquadChallenge) {
    const coinsEarned = didWin ? Number(squadChallengeRewards?.coinsEarned || 0) : 0;
    const xpEarned = didWin ? Number(squadChallengeRewards?.xpEarned || 0) : 0;
    const totalKos = Number(oppStats?.faintedCount || 0);
    const aliveLeft = Number(playerStats?.aliveCount || 0);
    const mvpArt = resolveOfficialArtwork(mvp);

    return (
      <div
        data-testid="squad-challenge-3d-results"
        className="relative min-h-dvh w-full flex flex-col items-center justify-center px-3 sm:px-5 pt-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:py-6 overflow-x-clip animate-[fadeIn_320ms_ease-out]"
      >
        {/* Top-Right Decoupled Audio Controls (Single Pair, Zero Duplicates) */}
        <div className="hidden md:block hide-mobile-landscape fixed top-[max(0.75rem,env(safe-area-inset-top))] right-3 sm:right-4 z-40">
          <AudioControls variant="compact" />
        </div>

        <div
          className="w-full max-w-2xl p-[1px] rounded-[26px] shadow-[0_24px_80px_rgba(0,0,0,0.65)]"
          style={{
            background: didWin
              ? 'linear-gradient(135deg, rgba(34,211,238,0.68), rgba(148,163,184,0.2) 48%, rgba(251,191,36,0.68))'
              : 'linear-gradient(135deg, rgba(244,63,94,0.6), rgba(100,116,139,0.22) 50%, rgba(168,85,247,0.55))',
          }}
        >
          <section
            className="relative w-full rounded-2xl sm:rounded-[25px] bg-[rgba(10,18,38,0.52)] backdrop-blur-xl backdrop-saturate-150 p-3.5 sm:p-8 space-y-3.5 sm:space-y-5 text-center overflow-hidden"
            style={{ boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.18)' }}
          >
            {didWin && (
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
                {CELEBRATION_EMBERS.map((eb, i) => (
                  <span
                    key={i}
                    className="absolute rounded-full motion-safe:animate-pulse"
                    style={{
                      left: eb.left,
                      top: eb.top,
                      width: eb.size,
                      height: eb.size,
                      backgroundColor: eb.color,
                      boxShadow: `0 0 14px ${eb.color}`,
                      animationDelay: eb.delay,
                    }}
                  />
                ))}
              </div>
            )}

            <div className="relative z-10 space-y-2">
              <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full border text-[11px] font-black uppercase tracking-[0.2em] bg-white/[0.06] border-white/15 text-cyan-200">
                {didWin ? (
                  <>
                    <Trophy className="w-3.5 h-3.5 text-amber-300" />
                    <span>6v6 ARENA 3D SQUAD CHALLENGE</span>
                  </>
                ) : (
                  <>
                    <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />
                    <span>6v6 ARENA 3D SQUAD CHALLENGE</span>
                  </>
                )}
              </div>

              <h1
                className={`font-display text-2xl sm:text-5xl font-black uppercase tracking-tight ${
                  didWin
                    ? 'bg-gradient-to-r from-cyan-300 via-amber-200 to-amber-400 bg-clip-text text-transparent drop-shadow-[0_4px_24px_rgba(251,191,36,0.35)]'
                    : 'text-rose-300 drop-shadow-[0_4px_24px_rgba(244,63,94,0.35)]'
                }`}
              >
                {didWin ? 'VICTORY!' : 'DEFEAT!'}
              </h1>

              <p className="text-xs sm:text-sm font-bold text-slate-200">
                {aliveLeft} Pokémon Left • {totalKos} K.O.{totalKos === 1 ? '' : 's'} · vs{' '}
                <span className="text-amber-300">{sideBName}</span>
              </p>
            </div>

            {/* Hero MVP & Finishing Blow Spotlight */}
            {mvp && (
              <div
                data-testid="results-mvp-spotlight"
                className="relative z-10 rounded-2xl bg-[rgba(15,23,42,0.52)] backdrop-blur-md border border-cyan-400/35 p-4 flex flex-col sm:flex-row items-center gap-4 text-center sm:text-left"
              >
                <div className="relative w-16 h-16 sm:w-20 sm:h-20 shrink-0 flex items-center justify-center">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -inset-1 rounded-full"
                    style={{
                      background:
                        'radial-gradient(circle, rgba(34,211,238,0.45) 0%, rgba(251,191,36,0.18) 65%, transparent 100%)',
                    }}
                  />
                  <PokemonImage
                    officialArtworkUrl={mvpArt.officialUrl}
                    frontSpriteUrl={mvpArt.spriteUrl}
                    alt={mvp.displayName}
                    eager
                    className="relative z-10 w-16 h-16 sm:w-20 sm:h-20 object-contain drop-shadow-[0_8px_18px_rgba(34,211,238,0.4)]"
                  />
                </div>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-[0.2em] text-amber-300">
                    <Crown className="w-3.5 h-3.5" /> Match MVP
                  </div>
                  <div className="font-display text-lg sm:text-xl font-black text-white truncate">
                    MVP: {mvp.displayName}
                  </div>
                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-1.5">
                    <span className="px-2.5 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-400/40 font-mono-num text-[11px] font-extrabold text-cyan-200">
                      {mvp.kos} KOs
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/40 font-mono-num text-[11px] font-extrabold text-amber-200">
                      {mvp.damageDealt.toLocaleString()} DMG
                    </span>
                    {finishingBlow?.finishingDefenderName && (
                      <span className="px-2.5 py-0.5 rounded-full bg-rose-500/15 border border-rose-400/40 text-[11px] font-bold text-rose-200">
                        FINISHED: {finishingBlow.finishingDefenderName}
                      </span>
                    )}
                    {finishingBlow?.finishingMoveName && (
                      <span className="px-2.5 py-0.5 rounded-full bg-violet-500/18 border border-violet-400/45 text-[11px] font-bold text-violet-200">
                        MOVE: {finishingBlow.finishingMoveName}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Core Stats Grid */}
            <div className="relative z-10 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded-2xl bg-[rgba(7,12,24,0.58)] border border-white/12 p-3">
                <div className="text-[10px] font-black uppercase text-slate-400">Final Score</div>
                <div className="font-mono-num text-xl font-black text-cyan-300 mt-0.5">
                  {report.teamA.aliveCount} – {report.teamB.aliveCount}
                </div>
              </div>
              <div className="rounded-2xl bg-[rgba(7,12,24,0.58)] border border-white/12 p-3">
                <div className="text-[10px] font-black uppercase text-slate-400 flex items-center justify-center gap-1">
                  <Clock className="w-3 h-3" /> Battle Time
                </div>
                <div className="font-mono-num text-xl font-black text-white mt-0.5">
                  {formatDuration(report.durationSeconds)}
                </div>
              </div>
              <div className="rounded-2xl bg-[rgba(7,12,24,0.58)] border border-white/12 p-3">
                <div className="text-[10px] font-black uppercase text-slate-400">Damage Dealt</div>
                <div className="font-mono-num text-xl font-black text-amber-300 mt-0.5">
                  {(playerStats?.totalDamage ?? 0).toLocaleString()}
                </div>
              </div>
              <div className="rounded-2xl bg-[rgba(7,12,24,0.58)] border border-white/12 p-3">
                <div className="text-[10px] font-black uppercase text-slate-400">Super Effective</div>
                <div className="font-mono-num text-xl font-black text-emerald-300 mt-0.5">
                  {playerStats?.superEffectiveHits ?? 0}
                </div>
              </div>
            </div>

            {/* Win-Only Rewards Row */}
            <div className="relative z-10 rounded-2xl bg-[rgba(7,12,24,0.58)] border border-amber-400/30 p-3.5 flex flex-col items-center justify-center gap-1.5">
              <div className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-cyan-300">
                <Sparkles className="w-3 h-3" />{' '}
                {didWin ? 'Victory Rewards Earned' : 'Defeat — No Win Rewards'}
              </div>
              {didWin ? (
                <div className="flex flex-wrap items-center justify-center gap-4 pt-0.5">
                  <span className="inline-flex items-center gap-1.5 font-mono-num text-base font-black text-amber-300">
                    <Coins className="w-4 h-4" /> +{coinsEarned.toLocaleString()} PokéCoins
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono-num text-base font-black text-cyan-300">
                    <Zap className="w-4 h-4" /> +{xpEarned.toLocaleString()} XP
                  </span>
                </div>
              ) : (
                <p className="text-xs text-slate-300">
                  Defeat grants 0 PokéCoins &amp; 0 win XP. Adjust your strategy and try a rematch!
                </p>
              )}
            </div>

            {/* Primary Actions */}
            <div className="relative z-10 flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                data-testid="squad-challenge-rematch-btn"
                onClick={() => {
                  playSfx('sfx-ui-select', { forceGesture: true });
                  onRematch?.();
                }}
                className="inline-flex items-center justify-center gap-2 px-5 min-h-[44px] rounded-xl bg-gradient-to-r from-cyan-400 via-sky-300 to-amber-300 hover:brightness-110 text-slate-950 font-display text-xs font-black uppercase tracking-wider shadow-[0_0_24px_rgba(34,211,238,0.3)] cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>REMATCH 3D</span>
              </button>

              <button
                type="button"
                data-testid="squad-challenge-choose-opponent-btn"
                onClick={() => {
                  playSfx('sfx-ui-select', { forceGesture: true });
                  if (onChooseOpponent) onChooseOpponent();
                  else onBack?.();
                }}
                className="inline-flex items-center justify-center gap-2 px-5 min-h-[44px] rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/50 text-cyan-100 font-display text-xs font-black uppercase tracking-wider cursor-pointer"
              >
                <Swords className="w-4 h-4 text-cyan-300" />
                <span>CHOOSE OPPONENT</span>
              </button>

              <button
                type="button"
                data-testid="squad-challenge-back-hub-btn"
                onClick={() => {
                  playSfx('sfx-ui-select', { forceGesture: true });
                  if (onBackToHub) onBackToHub();
                  else onReturnHome?.();
                }}
                className="inline-flex items-center justify-center gap-2 px-5 min-h-[44px] rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-slate-100 font-display text-xs font-black uppercase tracking-wider cursor-pointer"
              >
                <Home className="w-4 h-4 text-amber-300" />
                <span>BACK TO HUB</span>
              </button>
            </div>
          </section>
        </div>
      </div>
    );
  }

  const continueAction = resolveArena2DResultContinueAction({
    mode,
    didWin,
    storyChapter,
    towerFloorClearedPrompt,
  });

  const handleContinueClick = () => {
    playSfx('sfx-ui-select', { forceGesture: true });
    if (typeof onContinue === 'function') {
      onContinue(continueAction);
      return;
    }
    onReturnHome?.();
  };

  const mvpArt = resolveOfficialArtwork(mvp);

  return (
    <div
      data-testid="arena-3d-results-page"
      className="relative min-h-dvh w-full max-w-5xl mx-auto px-3 sm:px-5 pt-4 sm:pt-6 pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:pb-8 space-y-3.5 sm:space-y-5 overflow-x-clip animate-[fadeIn_320ms_ease-out]"
    >
      {/* Top-Right Decoupled Audio Controls (Single Pair, Zero Duplicates) */}
      <div className="hidden md:block hide-mobile-landscape fixed top-[max(0.75rem,env(safe-area-inset-top))] right-3 sm:right-4 z-40">
        <AudioControls variant="compact" />
      </div>

      {/* MAIN FROSTED-GLASS CHAMPIONSHIP SHELL WITH 1PX CYAN-TO-GOLD RIM */}
      <div
        className="p-[1px] rounded-[26px] shadow-[0_24px_72px_rgba(0,0,0,0.55)]"
        style={{
          background: didWin
            ? 'linear-gradient(135deg, rgba(34,211,238,0.65), rgba(148,163,184,0.2) 48%, rgba(251,191,36,0.68))'
            : 'linear-gradient(135deg, rgba(244,63,94,0.62), rgba(100,116,139,0.22) 50%, rgba(139,92,246,0.55))',
        }}
      >
        <div
          className="relative rounded-[25px] bg-[rgba(10,18,38,0.46)] backdrop-blur-xl backdrop-saturate-150 p-4 sm:p-7 space-y-5 overflow-hidden"
          style={{ boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.18)' }}
        >
          {/* Subtle CSS-Only Golden-Cyan Celebration Embers on Victory */}
          {didWin && (
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
              {CELEBRATION_EMBERS.map((eb, i) => (
                <span
                  key={i}
                  className="absolute rounded-full motion-safe:animate-pulse"
                  style={{
                    left: eb.left,
                    top: eb.top,
                    width: eb.size,
                    height: eb.size,
                    backgroundColor: eb.color,
                    boxShadow: `0 0 14px ${eb.color}`,
                    animationDelay: eb.delay,
                  }}
                />
              ))}
            </div>
          )}

          {/* 1. CHAMPIONSHIP HEADER + STAGGERED 3 GOLDEN STARS */}
          <header className="relative z-10 text-center space-y-2.5 pt-1">
            <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-white/[0.06] border border-white/15 backdrop-blur-md text-[11px] font-black uppercase tracking-[0.2em] text-cyan-200">
              {didWin ? (
                <>
                  <Trophy className="w-3.5 h-3.5 text-amber-300" />
                  <span>VICTORY • CHAMPION</span>
                </>
              ) : (
                <>
                  <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />
                  <span>MATCH DEFEAT</span>
                </>
              )}
              <span className="text-slate-400">·</span>
              <span className="text-amber-200">
                {vsCpu ? `${String(cpuDifficulty || 'normal').toUpperCase()} CPU` : '3D ARENA'}
              </span>
            </div>

            {didWin && (
              <div
                data-testid="results-victory-stars"
                className="flex items-center justify-center gap-2 pt-0.5"
              >
                {[1, 2, 3].map((starIdx) => {
                  const earned = starIdx <= earnedStars;
                  return (
                    <Star
                      key={starIdx}
                      style={{ animationDelay: `${starIdx * 110}ms` }}
                      className={`w-7 h-7 sm:w-8 sm:h-8 transition-transform motion-safe:animate-round-fight-slam ${
                        earned
                          ? 'text-amber-300 fill-amber-300 drop-shadow-[0_0_16px_rgba(251,191,36,0.85)]'
                          : 'text-slate-600/70'
                      }`}
                    />
                  );
                })}
              </div>
            )}

            <h1
              className={`font-display text-2xl sm:text-5xl font-black uppercase tracking-tight leading-none ${
                didWin
                  ? 'bg-gradient-to-r from-white via-cyan-200 to-amber-300 bg-clip-text text-transparent drop-shadow-[0_4px_22px_rgba(34,211,238,0.35)]'
                  : 'bg-gradient-to-r from-white via-rose-200 to-fuchsia-300 bg-clip-text text-transparent drop-shadow-[0_4px_22px_rgba(244,63,94,0.35)]'
              }`}
            >
              {didWin ? 'ARENA 3D VICTORY!' : `${String(report.winnerName || 'OPPONENT').toUpperCase()} WINS!`}
            </h1>

            <p className="text-xs sm:text-sm font-bold text-slate-200/90">
              <span className="text-cyan-200">{sideAName}</span> vs{' '}
              <span className="text-rose-300">{sideBName}</span> ·{' '}
              <span className="font-mono-num text-amber-200">
                {report.teamA.aliveCount} – {report.teamB.aliveCount} Remaining
              </span>{' '}
              · {formatDuration(report.durationSeconds)}
            </p>
          </header>

          {/* 2. HERO MVP & FINISHING BLOW SPOTLIGHT BANNER */}
          {mvp && (
            <section
              data-testid="results-mvp-spotlight"
              className={`relative z-10 rounded-2xl backdrop-blur-md border p-4 sm:p-5 flex flex-col sm:flex-row items-center gap-4 ${
                didWin
                  ? 'bg-[rgba(15,23,42,0.52)] border-cyan-300/35 shadow-[0_0_30px_rgba(34,211,238,0.14)]'
                  : 'bg-[rgba(22,12,26,0.52)] border-rose-400/30 shadow-[0_0_28px_rgba(244,63,94,0.14)]'
              }`}
            >
              <div className="relative w-20 h-20 sm:w-24 sm:h-24 shrink-0 flex items-center justify-center">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-1.5 rounded-full"
                  style={{
                    background: didWin
                      ? 'radial-gradient(circle, rgba(34,211,238,0.52) 0%, rgba(251,191,36,0.22) 60%, transparent 100%)'
                      : 'radial-gradient(circle, rgba(244,63,94,0.45) 0%, rgba(168,85,247,0.2) 60%, transparent 100%)',
                  }}
                />
                <PokemonImage
                  officialArtworkUrl={mvpArt.officialUrl}
                  frontSpriteUrl={mvpArt.spriteUrl}
                  alt={mvp.displayName}
                  eager
                  className="relative z-10 w-20 h-20 sm:w-24 sm:h-24 object-contain drop-shadow-[0_10px_22px_rgba(0,0,0,0.65)]"
                />
              </div>

              <div className="min-w-0 flex-1 text-center sm:text-left space-y-2">
                <div className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.22em] text-amber-300">
                  <Crown className="w-3.5 h-3.5 shrink-0" />
                  <span>Championship MVP Spotlight</span>
                </div>
                <div className="font-display text-xl sm:text-2xl font-black uppercase tracking-wide text-white truncate">
                  MVP: {mvp.displayName}
                </div>
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-1.5">
                  <span className="px-2.5 py-1 rounded-full bg-cyan-500/15 border border-cyan-300/40 font-mono-num text-[11px] font-extrabold text-cyan-200">
                    {mvp.kos} KOs
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-300/40 font-mono-num text-[11px] font-extrabold text-amber-200">
                    {Number(mvp.damageDealt || 0).toLocaleString()} DMG
                  </span>
                  {finishingBlow?.finishingDefenderName && (
                    <span className="px-2.5 py-1 rounded-full bg-rose-500/15 border border-rose-400/40 text-[11px] font-bold text-rose-200">
                      FINISHED: {finishingBlow.finishingDefenderName}
                    </span>
                  )}
                  {finishingBlow?.finishingMoveName && (
                    <span className="px-2.5 py-1 rounded-full bg-violet-500/18 border border-violet-300/45 text-[11px] font-bold text-violet-100">
                      MOVE: {finishingBlow.finishingMoveName}
                    </span>
                  )}
                </div>
              </div>
            </section>
          )}

          {/* 3. FOUR FROSTED GLASS STAT CARDS */}
          <section className="relative z-10 grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-2xl bg-[rgba(15,23,42,0.48)] backdrop-blur-md border border-white/12 p-3.5 text-center space-y-1">
              <div className="inline-flex items-center justify-center gap-1 text-[10px] font-black uppercase tracking-wider text-slate-300">
                <Flame className="w-3 h-3 text-amber-300" /> Your Damage
              </div>
              <div className="font-mono-num text-2xl font-black text-amber-300">
                {Number(playerStats?.totalDamage ?? 0).toLocaleString()}
              </div>
            </div>

            <div className="rounded-2xl bg-[rgba(15,23,42,0.48)] backdrop-blur-md border border-white/12 p-3.5 text-center space-y-1">
              <div className="inline-flex items-center justify-center gap-1 text-[10px] font-black uppercase tracking-wider text-slate-300">
                <Zap className="w-3 h-3 text-rose-300" /> Critical Hits
              </div>
              <div className="font-mono-num text-2xl font-black text-rose-300">
                {playerStats?.criticalHits ?? 0}
              </div>
            </div>

            <div className="rounded-2xl bg-[rgba(15,23,42,0.48)] backdrop-blur-md border border-white/12 p-3.5 text-center space-y-1">
              <div className="inline-flex items-center justify-center gap-1 text-[10px] font-black uppercase tracking-wider text-slate-300">
                <Sparkles className="w-3 h-3 text-emerald-300" /> Super Effective
              </div>
              <div className="font-mono-num text-2xl font-black text-emerald-300">
                {playerStats?.superEffectiveHits ?? 0}
              </div>
            </div>

            <div className="rounded-2xl bg-[rgba(15,23,42,0.48)] backdrop-blur-md border border-white/12 p-3.5 text-center space-y-1">
              <div className="inline-flex items-center justify-center gap-1 text-[10px] font-black uppercase tracking-wider text-slate-300">
                <Clock className="w-3 h-3 text-cyan-300" /> Duration
              </div>
              <div className="font-mono-num text-2xl font-black text-cyan-300">
                {formatDuration(report.durationSeconds)}
              </div>
            </div>
          </section>

          {/* 4. BOTH TEAMS: SURVIVING VS FAINTED ROSTER CARDS */}
          <section className="relative z-10 grid grid-cols-1 md:grid-cols-2 gap-4">
            {[report.teamA, report.teamB].map((sideRep, sIdx) => {
              const isWinnerCard =
                (sIdx === 0 && report.winnerSide === 'A') || (sIdx === 1 && report.winnerSide === 'B');
              return (
                <div
                  key={`${sideRep.name}-${sIdx}`}
                  className={`rounded-2xl bg-[rgba(15,23,42,0.46)] backdrop-blur-md border p-4 space-y-2.5 ${
                    isWinnerCard ? 'border-emerald-400/55 shadow-[0_0_24px_rgba(52,211,153,0.12)]' : 'border-white/12'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-black uppercase tracking-wider">
                    <span className={isWinnerCard ? 'text-cyan-200' : 'text-slate-100'}>
                      {sideRep.name}
                    </span>
                    <span className="text-[11px] font-bold text-slate-300">
                      <span className="text-emerald-300">{sideRep.aliveCount} Alive</span> ·{' '}
                      <span className="text-rose-300">{sideRep.faintedCount} Fainted</span>
                    </span>
                  </div>

                  <div className="space-y-2">
                    {sideRep.roster.map((u) => {
                      const art = resolveOfficialArtwork(u);
                      const hpPct = u.fainted
                        ? 0
                        : Math.max(0, Math.min(100, Math.round((Number(u.currentHp || 0) / Math.max(1, Number(u.maxHp || 1))) * 100)));
                      return (
                        <div
                          key={`${u.slotNumber}-${u.pokemonId}`}
                          className="flex items-center justify-between gap-2.5 rounded-xl bg-[rgba(7,12,26,0.58)] border border-white/10 px-3 py-2 text-xs"
                        >
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <PokemonImage
                              officialArtworkUrl={art.officialUrl}
                              frontSpriteUrl={art.spriteUrl}
                              alt={u.displayName}
                              className={`w-10 h-10 shrink-0 ${u.fainted ? 'opacity-40 grayscale' : ''}`}
                            />
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-white truncate">{u.displayName}</span>
                                <span className="text-[10px] font-mono-num text-slate-400 shrink-0">
                                  {u.kos} KOs · {Number(u.damageDealt || 0).toLocaleString()} dmg
                                </span>
                              </div>
                              <div className="h-1.5 w-full rounded-full bg-slate-900/90 overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all ${
                                    hpPct > 50
                                      ? 'bg-gradient-to-r from-cyan-400 to-emerald-400'
                                      : hpPct > 20
                                        ? 'bg-amber-400'
                                        : 'bg-rose-500'
                                  }`}
                                  style={{ width: `${hpPct}%` }}
                                />
                              </div>
                            </div>
                          </div>

                          {u.fainted ? (
                            <span className="px-2 py-0.5 rounded-md bg-rose-500/20 border border-rose-400/45 font-mono-num text-[10px] font-black text-rose-300 shrink-0">
                              FAINTED
                            </span>
                          ) : (
                            <span className="font-mono-num text-[11px] font-black text-emerald-300 shrink-0">
                              {u.currentHp}/{u.maxHp}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </section>

          {/* 5. BALANCED RESPONSIVE ACTION BAR */}
          <div className="relative z-10 rounded-2xl bg-[rgba(7,12,26,0.52)] backdrop-blur-md border border-white/12 p-3.5 sm:p-4">
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              {extraResultActions}

              <button
                type="button"
                aria-label={continueAction.ariaLabel}
                onClick={handleContinueClick}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-full bg-gradient-to-r from-cyan-400 via-teal-300 to-amber-300 hover:brightness-110 active:scale-[0.98] text-slate-950 font-display text-xs font-black uppercase tracking-wider shadow-[0_0_24px_rgba(34,211,238,0.35)] cursor-pointer transition-all"
              >
                <span>{continueAction.label}</span>
                <span>→</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  playSfx('sfx-ui-select', { forceGesture: true });
                  onRematch?.();
                }}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-5 py-2.5 rounded-full bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs uppercase tracking-wider shadow-[0_0_20px_rgba(251,191,36,0.3)] active:scale-[0.98] transition-all cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Rematch</span>
              </button>

              <ArenaBackButton
                label="Back"
                ariaLabel="Go back to previous screen without resetting results"
                fallbackRoute="arena-3d"
                fallbackParam="prep"
                onClick={onBack || onReturnHome}
                className="!min-h-[44px] !rounded-full !bg-[#0d1422]/65 !backdrop-blur-md !border-white/15"
              />

              {onChangeTeam && (
                <button
                  type="button"
                  onClick={() => {
                    playSfx('sfx-ui-select', { forceGesture: true });
                    onChangeTeam();
                  }}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2.5 rounded-full bg-[#0d1422]/65 backdrop-blur-md border border-white/15 hover:border-amber-300/60 text-xs font-bold text-slate-100 transition-colors cursor-pointer"
                >
                  <Users className="w-3.5 h-3.5 text-amber-300" />
                  <span>Change Team</span>
                </button>
              )}

              {onChangeArena && (
                <button
                  type="button"
                  onClick={() => {
                    playSfx('sfx-ui-select', { forceGesture: true });
                    onChangeArena();
                  }}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2.5 rounded-full bg-[#0d1422]/65 backdrop-blur-md border border-white/15 hover:border-cyan-300/60 text-xs font-bold text-cyan-200 transition-colors cursor-pointer"
                >
                  <MapPin className="w-3.5 h-3.5 text-cyan-300" />
                  <span>Change Arena ({arenaKey})</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  playSfx('sfx-ui-select', { forceGesture: true });
                  onReturnHome?.();
                }}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2.5 rounded-full bg-[#0d1422]/65 backdrop-blur-md border border-white/15 hover:border-white/35 text-xs font-bold text-slate-200 hover:text-white transition-colors cursor-pointer"
              >
                <Home className="w-3.5 h-3.5" />
                <span>Arena Home</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
