import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Award,
  ChevronRight,
  Crown,
  FastForward,
  Flame,
  Home,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Shield,
  SkipForward,
  Sparkles,
  Swords,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import AudioControls from '../../AudioControls.tsx';
import BackButton from '../../BackButton.jsx';
import PokemonImage from '../../PokemonImage.jsx';
import PokemonTypes from '../../PokemonTypes.jsx';
import ClassicVictoryScreen from '../../draft/ClassicVictoryScreen.tsx';
import ClassicDefeatScreen from '../../draft/ClassicDefeatScreen.tsx';
import CardClashArena from '../clash/CardClashArena.jsx';
import {
  playClassicCardReveal,
  playClassicRoundLoss,
  playClassicRoundWin,
  playClassicUiClick,
  setBattleAudioMuted,
} from '../../../lib/battleAudio.ts';
import { useBattleBgmLock } from '../../../context/AudioContext.tsx';
import {
  getSoundSettings,
  setMuted,
  subscribeSoundSettings,
} from '../../../services/soundManager.js';
import { buildPokemonMatchups, scorePokemonMatchups } from '../../../utils/pokemonMatchupScore.js';
import { calculateVictoryDifficultyRating } from '../../../utils/victoryRating.js';

function MobileSquadStrip({ title, accent, side, matchups, roundIndex, revealed, onSelectRound }) {
  const isA = accent === 'A';
  return (
    <div className="lg:hidden rounded-2xl bg-[#0d1422]/70 backdrop-blur-md border border-white/15 px-3 py-2 space-y-1.5">
      <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider">
        <span className={isA ? 'text-cyan-300' : 'text-rose-300'}>{title}</span>
        <span className="font-mono-num text-emerald-300">
          {matchups.filter((m, i) => revealed.has(i) && m.winner === side).length}W
        </span>
      </div>
      <div className="grid grid-cols-6 gap-1.5">
        {matchups.map((item, idx) => {
          const poke = isA ? item.pokemonA : item.pokemonB;
          const isCurrent = idx === roundIndex;
          const isRev = revealed.has(idx);
          const won = isRev && item.winner === side;
          const lost = isRev && item.winner !== side && item.winner !== 'tie';
          return (
            <button
              key={`mob-${side}-${idx}`}
              type="button"
              onClick={() => onSelectRound(idx)}
              title={`${item.role}: ${poke?.pokemon_name || poke?.display_name || 'Pokémon'}`}
              className={`relative rounded-xl border p-1 flex flex-col items-center justify-center min-h-[44px] cursor-pointer transition-all ${
                isCurrent
                  ? 'border-amber-400 bg-amber-500/20 shadow-[0_0_12px_rgba(251,191,36,0.3)]'
                  : won
                    ? 'border-emerald-400/50 bg-emerald-500/15'
                    : lost
                      ? 'border-rose-500/30 bg-[#080d18]/65 opacity-55'
                      : 'border-white/12 bg-[#0a101d]/70'
              }`}
            >
              {poke ? (
                <PokemonImage
                  officialArtworkUrl={poke.artwork_url || poke.official_artwork_url}
                  frontSpriteUrl={poke.sprite_url || poke.front_default_sprite}
                  alt={poke.pokemon_name || poke.display_name}
                  className="w-7 h-7 object-contain"
                />
              ) : (
                <span className="text-[10px] text-slate-600">—</span>
              )}
              {isRev && (
                <span
                  className={`mt-0.5 text-[7px] font-black uppercase leading-none ${
                    won ? 'text-emerald-300' : lost ? 'text-rose-300' : 'text-cyan-200'
                  }`}
                >
                  {won ? 'WIN' : lost ? 'K.O.' : 'TIE'}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const CHAMPION_CONFETTI = Array.from({ length: 18 }, (_, i) => ({
  id: i,
  left: `${4 + ((i * 11) % 92)}%`,
  delay: `${(i % 6) * 0.35}s`,
  color:
    i % 4 === 0
      ? 'bg-amber-300'
      : i % 4 === 1
        ? 'bg-emerald-400'
        : i % 4 === 2
          ? 'bg-cyan-300'
          : 'bg-violet-400',
}));

function TeamSpotlightStrip({ trainerName, roster = [], accent = 'gold', badgeLabel = '' }) {
  const borderClass =
    accent === 'gold'
      ? 'border-amber-400/45 bg-amber-500/10'
      : accent === 'violet'
        ? 'border-violet-400/40 bg-violet-500/10'
        : 'border-cyan-400/40 bg-cyan-500/10';

  return (
    <div className={`rounded-2xl border backdrop-blur-md p-4 space-y-3 ${borderClass}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {accent === 'gold' ? (
            <Crown className="w-4 h-4 text-amber-300" />
          ) : (
            <Shield className="w-4 h-4 text-cyan-300" />
          )}
          <span className="font-display text-sm font-black text-white uppercase tracking-wide">
            {trainerName}
          </span>
        </div>
        {badgeLabel && (
          <span className="px-2.5 py-0.5 rounded-full bg-white/10 border border-white/15 text-[10px] font-black uppercase tracking-wider text-slate-100">
            {badgeLabel}
          </span>
        )}
      </div>

      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
        {(roster || []).map((mon, idx) => (
          <div
            key={`${mon?.pokemon_id || 'mon'}-${idx}`}
            className="rounded-xl bg-[#0a101d]/75 border border-white/15 p-2 flex flex-col items-center text-center gap-1"
          >
            <PokemonImage
              officialArtworkUrl={mon?.artwork_url || mon?.official_artwork_url}
              frontSpriteUrl={mon?.sprite_url || mon?.front_default_sprite}
              alt={mon?.pokemon_name || mon?.display_name}
              className="w-12 h-12"
            />
            <span className="text-[10px] font-bold text-slate-100 truncate w-full">
              {mon?.pokemon_name || mon?.display_name || 'Pokémon'}
            </span>
            {mon?.primary_type && (
              <PokemonTypes
                primaryType={mon.primary_type}
                secondaryType={mon.secondary_type}
                size="xs"
                className="justify-center scale-90"
              />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function RosterSidebar({
  title,
  accent,
  side,
  matchups,
  roundIndex,
  revealed,
  onSelectRound,
}) {
  const isA = accent === 'A';
  const headerAccent = isA
    ? 'text-cyan-300 border-cyan-400/35'
    : 'text-violet-300 border-violet-400/35';

  return (
    <aside className="rounded-2xl bg-[#0d1422]/65 backdrop-blur-md border border-white/15 p-3 space-y-2 shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
      <div className={`pb-2 border-b ${headerAccent} flex items-center justify-between gap-2`}>
        <span className="text-[11px] font-black uppercase tracking-wider truncate">{title}</span>
        <span className="text-[10px] font-mono-num text-emerald-300 font-bold">
          {matchups.filter((m, i) => revealed.has(i) && m.winner === side).length}W
        </span>
      </div>

      <div className="space-y-1.5">
        {matchups.map((item, idx) => {
          const poke = isA ? item.pokemonA : item.pokemonB;
          const isCurrent = idx === roundIndex;
          const isRev = revealed.has(idx);
          const won = isRev && item.winner === side;
          const lost = isRev && item.winner !== side && item.winner !== 'tie';
          const tie = isRev && item.winner === 'tie';

          return (
            <button
              key={`${side}-${item.role}-${idx}`}
              type="button"
              onClick={() => onSelectRound(idx)}
              className={`w-full flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition-all cursor-pointer ${
                isCurrent
                  ? 'border-amber-400/80 bg-amber-500/15 ring-1 ring-amber-400/40 shadow-[0_0_16px_rgba(251,191,36,0.2)]'
                  : won
                    ? 'border-emerald-400/45 bg-emerald-500/10'
                    : lost
                      ? 'border-white/10 bg-[#080d18]/55 opacity-65'
                      : 'border-white/12 bg-[#0a101d]/60 hover:border-cyan-400/40'
              }`}
            >
              <div className="w-9 h-9 rounded-lg bg-[#080C15]/85 border border-white/15 flex items-center justify-center shrink-0 overflow-hidden">
                {poke ? (
                  <PokemonImage
                    officialArtworkUrl={poke.artwork_url || poke.official_artwork_url}
                    frontSpriteUrl={poke.sprite_url || poke.front_default_sprite}
                    alt={poke.pokemon_name || poke.display_name}
                    className="w-8 h-8"
                  />
                ) : (
                  <span className="text-[10px] text-slate-600">—</span>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[9px] font-black uppercase tracking-wider text-amber-300/90">
                    {item.role}
                  </span>
                  {won && (
                    <span className="rounded px-1 py-0.2 bg-emerald-500/20 text-emerald-300 text-[9px] font-black">
                      WIN
                    </span>
                  )}
                  {lost && (
                    <span className="rounded px-1 py-0.2 bg-rose-500/15 text-rose-300 text-[9px] font-bold">
                      LOSS
                    </span>
                  )}
                  {tie && (
                    <span className="rounded px-1 py-0.2 bg-cyan-500/20 text-cyan-200 text-[9px] font-bold">
                      TIE
                    </span>
                  )}
                </div>
                <div className="text-xs font-bold text-white truncate">
                  {poke?.pokemon_name || poke?.display_name || 'Empty'}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </aside>
  );
}

export default function ClassicBattleView({
  resolvedTeamA = [],
  resolvedTeamB = [],
  nameA = 'Player 1',
  nameB = 'Player 2',
  battleSessionId = null,
  isCpuMatch = false,
  typeMatrix = null,
  selectedRoles = null,
  viewerSide = null, // 'A' | 'B' | null (defaults to 'A' perspective)
  modeLabel = 'Classic Battle Sim',
  backLabel = null,
  rematchLoading = false,
  rematchError = null,
  rematchLabel = null,
  watchFullBattleLabel = 'Watch Full 6v6 Battle',
  exitLabel = 'Exit',
  arenaBtnLabel = '6v6 Arena',
  roundRobinHeader = null,
  extraCompleteActions = null,
  initialComplete = false,
  rewardSummary = null,
  sourceMode = null,
  onReturnToSwitchMode = null,
  onRematch,
  onWatchFullBattle,
  onBackToDraft,
  onExit,
  onMatchComplete,
}) {
  const teamSignature = `${nameA}:${resolvedTeamA.map((s) => s.pokemon_id).join(',')}|${nameB}:${resolvedTeamB.map((s) => s.pokemon_id).join(',')}`;

  const matchups = useMemo(
    () => buildPokemonMatchups(resolvedTeamA, resolvedTeamB, { typeMatrix, selectedRoles }),
    [resolvedTeamA, resolvedTeamB, typeMatrix, selectedRoles]
  );

  const [roundIndex, setRoundIndex] = useState(0);
  // Keep looping BGM suppressed throughout Classic Battle (SFX & PokéAPI cries full quality)
  useBattleBgmLock(true, 'classic-battle-view');
  const [revealed, setRevealed] = useState(() =>
    initialComplete ? new Set(matchups.map((_, idx) => idx)) : new Set()
  );
  const [settledRoundIndex, setSettledRoundIndex] = useState(null);
  const [viewingResults, setViewingResults] = useState(() => Boolean(initialComplete));
  const [autoPlay, setAutoPlay] = useState(false);
  const [speedMultiplier, setSpeedMultiplier] = useState(1);
  const [soundMuted, setSoundMuted] = useState(() => Boolean(getSoundSettings()?.muted));

  const reportedCompleteRef = useRef(initialComplete ? teamSignature : null);
  const suppressCompletionRef = useRef(false);
  const initSoundRef = useRef(null);
  const classicSoundRef = useRef(null);

  useEffect(() => {
    setBattleAudioMuted(Boolean(getSoundSettings()?.muted));
    const unsub = subscribeSoundSettings((s) => {
      const m = Boolean(s?.muted);
      setSoundMuted(m);
      setBattleAudioMuted(m);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!teamSignature || initSoundRef.current === teamSignature || initialComplete) return;
    initSoundRef.current = teamSignature;
    playClassicCardReveal();
  }, [teamSignature, initialComplete]);

  // Reset round state cleanly if matchup teams change (e.g. next tournament pairing)
  useEffect(() => {
    setAutoPlay(false);
    setSettledRoundIndex(null);
    setRoundIndex(0);
    if (initialComplete) {
      setRevealed(new Set(matchups.map((_, idx) => idx)));
      setViewingResults(true);
      reportedCompleteRef.current = teamSignature;
    } else {
      setRevealed(new Set());
      setViewingResults(false);
      reportedCompleteRef.current = null;
    }
    suppressCompletionRef.current = false;
  }, [teamSignature, initialComplete, matchups.length]);

  const revealedMatchups = matchups.filter((_, index) => revealed.has(index));
  const score = scorePokemonMatchups(revealedMatchups);
  const matchup = matchups[roundIndex] || null;
  const allRevealed = matchups.length > 0 && revealed.size === matchups.length;
  const isComplete = viewingResults && allRevealed;

  useEffect(() => {
    if (!isComplete) return;
    const isBViewer = viewerSide === 'B';
    const myS = isBViewer ? score.B : score.A;
    const oppS = isBViewer ? score.A : score.B;
    const soundKey = `${teamSignature}:${score.A}-${score.B}:${viewerSide || 'A'}`;
    if (classicSoundRef.current !== soundKey) {
      classicSoundRef.current = soundKey;
      if (score.A !== score.B) {
        if (oppS > myS) {
          playClassicRoundLoss();
        } else {
          playClassicRoundWin();
        }
      } else {
        playClassicCardReveal();
      }
    }
    if (
      onMatchComplete &&
      !suppressCompletionRef.current &&
      reportedCompleteRef.current !== teamSignature
    ) {
      reportedCompleteRef.current = teamSignature;
      onMatchComplete({ score, matchups, nameA, nameB });
    }
  }, [
    isComplete,
    onMatchComplete,
    teamSignature,
    score,
    matchups,
    nameA,
    nameB,
    viewerSide,
  ]);

  const reveal = () => {
    if (!matchup) return;
    playClassicCardReveal();
    setRevealed((previous) => new Set(previous).add(roundIndex));
  };

  const nextUnrevealedOrNext = () => {
    if (!revealed.has(roundIndex)) {
      reveal();
      return;
    }
    playClassicUiClick();
    if (allRevealed) {
      setViewingResults(true);
      return;
    }
    if (roundIndex + 1 < matchups.length) {
      setSettledRoundIndex(null);
      setRoundIndex(roundIndex + 1);
    } else {
      const firstUnrevealed = matchups.findIndex((_, idx) => !revealed.has(idx));
      if (firstUnrevealed >= 0) {
        setSettledRoundIndex(null);
        setRoundIndex(firstUnrevealed);
      }
    }
  };

  const skipAll = () => {
    playClassicUiClick();
    setAutoPlay(false);
    setRevealed(new Set(matchups.map((_, index) => index)));
    setViewingResults(true);
  };

  const resetReplay = () => {
    classicSoundRef.current = null;
    suppressCompletionRef.current = true;
    setAutoPlay(false);
    setViewingResults(false);
    setSettledRoundIndex(null);
    setRevealed(new Set());
    setRoundIndex(0);
  };

  // Auto-play progression waits for active Card Clash to settle before advancing
  useEffect(() => {
    if (!autoPlay || isComplete || !matchups.length) {
      if (isComplete && autoPlay) setAutoPlay(false);
      return undefined;
    }
    if (!revealed.has(roundIndex)) {
      const revealTimer = setTimeout(
        () => {
          playClassicCardReveal();
          setRevealed((prev) => new Set(prev).add(roundIndex));
        },
        Math.max(180, Math.round(360 / speedMultiplier))
      );
      return () => clearTimeout(revealTimer);
    }
    if (settledRoundIndex !== roundIndex) return undefined;

    const advanceTimer = setTimeout(() => {
      if (allRevealed) {
        setViewingResults(true);
        setAutoPlay(false);
      } else if (roundIndex + 1 < matchups.length) {
        setSettledRoundIndex(null);
        setRoundIndex((prev) => prev + 1);
      } else {
        const missing = matchups.findIndex((_, i) => !revealed.has(i));
        if (missing >= 0) {
          setSettledRoundIndex(null);
          setRoundIndex(missing);
        } else {
          setViewingResults(true);
          setAutoPlay(false);
        }
      }
    }, Math.max(180, Math.round(480 / speedMultiplier)));

    return () => clearTimeout(advanceTimer);
  }, [autoPlay, isComplete, allRevealed, matchups, roundIndex, revealed, settledRoundIndex, speedMultiplier]);

  const mvpDuel = useMemo(() => {
    let best = null;
    for (const item of matchups) {
      if (item.winner === 'tie') continue;
      const diff = Math.abs(Number(item.scoreA || 0) - Number(item.scoreB || 0));
      const winMon = item.winner === 'A' ? item.pokemonA : item.pokemonB;
      const winScore = item.winner === 'A' ? item.scoreA : item.scoreB;
      if (!best || diff > best.diff) {
        best = {
          pokemonName: winMon?.pokemon_name || winMon?.display_name || 'MVP',
          role: item.role,
          score: winScore,
          diff,
          trainer: item.winner === 'A' ? nameA : nameB,
          pokemon: winMon,
        };
      }
    }
    return best;
  }, [matchups, nameA, nameB]);

  if (!matchups.length) {
    return (
      <div className="max-w-xl mx-auto p-12 text-center space-y-4">
        <div className="rounded-2xl bg-[#0d1422]/65 backdrop-blur-md border border-white/15 p-8 space-y-4">
          <p className="text-slate-200">
            Waiting for both teams to be initialized for battle simulation…
          </p>
          {onBackToDraft && (
            <button
              type="button"
              onClick={onBackToDraft}
              className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs cursor-pointer"
            >
              {backLabel || 'Back to Draft Arena'}
            </button>
          )}
        </div>
      </div>
    );
  }

  const winsA = matchups.filter((m) => m.winner === 'A').length;
  const winsB = matchups.filter((m) => m.winner === 'B').length;
  const tiesCount = matchups.filter((m) => m.winner === 'tie').length;
  const effectiveViewerSide = viewerSide === 'B' ? 'B' : 'A';
  const isViewerWinner =
    score.A !== score.B &&
    ((effectiveViewerSide === 'A' && score.A > score.B) ||
      (effectiveViewerSide === 'B' && score.B > score.A));
  const isViewerDefeat =
    score.A !== score.B &&
    ((effectiveViewerSide === 'A' && score.B > score.A) ||
      (effectiveViewerSide === 'B' && score.A > score.B));

  return (
    <div className="relative min-h-dvh w-full flex-1 min-w-0 bg-transparent overflow-x-clip">
      <div className="relative z-10 max-w-7xl mx-auto px-2.5 sm:px-6 py-2.5 sm:py-6 pl-dock-clearance space-y-2.5 sm:space-y-4">
        {roundRobinHeader}

        {/* Top Glassmorphic Broadcast Bar */}
        <header className="rounded-2xl bg-[#0d1422]/70 backdrop-blur-md border border-white/15 px-3.5 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
          <div className="flex flex-wrap items-center gap-2">
            <BackButton
              label={onBackToDraft ? backLabel || 'Back to Draft' : exitLabel}
              fallbackRoute="draft"
              onClick={onBackToDraft || onExit}
            />
            {onExit && onBackToDraft && (
              <button
                type="button"
                onClick={onExit}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl bg-white/[0.06] border border-white/15 hover:border-rose-400/55 text-xs font-bold text-slate-200 hover:text-white cursor-pointer"
              >
                <span>✕ {exitLabel}</span>
              </button>
            )}
          </div>

          <div className="hidden md:flex items-center gap-2">
            <span className="font-display text-base lg:text-lg font-black uppercase tracking-wider bg-gradient-to-r from-amber-300 via-yellow-200 to-cyan-300 bg-clip-text text-transparent">
              POKÉDRAFT // CLASSIC BATTLE
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-400/15 border border-amber-400/35 text-[10px] font-black uppercase tracking-widest text-amber-300">
              <Zap className="w-3 h-3" /> {modeLabel}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="hidden md:block">
              <AudioControls variant="compact" />
            </div>

            {onWatchFullBattle && (
              <button
                type="button"
                onClick={onWatchFullBattle}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-500/20 border border-emerald-400/45 text-emerald-200 text-xs font-bold hover:bg-emerald-500/30 cursor-pointer"
              >
                <Swords className="w-3.5 h-3.5" /> {arenaBtnLabel}
              </button>
            )}
            {onBackToDraft && backLabel !== 'Choose Battle Mode' && (
              <button
                type="button"
                onClick={onBackToDraft}
                className="hidden sm:inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-slate-200 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> {backLabel || 'Draft Arena'}
              </button>
            )}
          </div>
        </header>

        {/* Glassmorphic Scoreboard Strip */}
        <div className="rounded-2xl bg-[#0d1422]/65 backdrop-blur-md border border-white/15 px-2.5 sm:px-4 py-2 sm:py-3 flex items-center justify-between gap-2 sm:gap-4 shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-cyan-500/20 border border-cyan-400/60 flex items-center justify-center font-mono-num text-base sm:text-xl font-black text-cyan-200 shadow-[0_0_16px_rgba(34,211,238,0.2)] shrink-0">
              {score.A}
            </div>
            <div className="min-w-0">
              <div className="text-[8px] sm:text-[9px] font-black uppercase tracking-[0.15em] text-cyan-300 truncate">
                P1 {viewerSide === 'A' ? '· YOU' : ''}
              </div>
              <div className="text-xs sm:text-base font-extrabold text-white truncate max-w-[82px] sm:max-w-[150px]">
                {nameA}
              </div>
            </div>
          </div>

          <div className="text-center shrink-0">
            <div className="text-[9px] sm:text-[10px] font-black uppercase tracking-[0.16em] text-slate-300">
              {isComplete ? 'FINAL' : `R${roundIndex + 1}/${matchups.length}`}
            </div>
            <div className="mt-0.5 inline-flex items-center gap-1 rounded-full bg-amber-400/15 border border-amber-400/45 px-2 sm:px-3 py-0.5 text-[10px] sm:text-xs font-black uppercase tracking-wider text-amber-300">
              <Sparkles className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
              {isComplete ? 'OVER' : matchup?.role || 'DUEL'}
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 min-w-0 justify-end text-right">
            <div className="min-w-0">
              <div className="text-[8px] sm:text-[9px] font-black uppercase tracking-[0.15em] text-violet-300 truncate">
                {isCpuMatch ? 'CPU' : 'P2'} {viewerSide === 'B' ? '· YOU' : ''}
              </div>
              <div className="text-xs sm:text-base font-extrabold text-white truncate max-w-[82px] sm:max-w-[150px]">
                {nameB}
              </div>
            </div>
            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-violet-500/20 border border-violet-400/60 flex items-center justify-center font-mono-num text-base sm:text-xl font-black text-violet-200 shadow-[0_0_16px_rgba(168,85,247,0.2)] shrink-0">
              {score.B}
            </div>
          </div>
        </div>

        {/* BATTLE OVER PRO MAX FINAL RESULTS SCREEN (VICTORY OR DEFEAT) */}
        {isComplete ? (
          (() => {
            const isTieResult = score.A === score.B;
            const winnerSide = score.A >= score.B ? 'A' : 'B';
            const playerLost = Boolean(
              !isTieResult &&
                ((viewerSide === 'A' && winnerSide === 'B') ||
                  (viewerSide === 'B' && winnerSide === 'A') ||
                  (!viewerSide && isCpuMatch && winnerSide === 'B'))
            );
            const classicWinnerScore = Math.max(score.A, score.B);
            const classicLoserScore = Math.min(score.A, score.B);
            const rating = calculateVictoryDifficultyRating({
              isDefeat: playerLost,
              winnerScore: classicWinnerScore,
              loserScore: classicLoserScore,
              totalRounds: matchups.length,
              roundResults: matchups.map((m) => ({
                loserWonRound: m.winner === (winnerSide === 'A' ? 'B' : 'A'),
              })),
            });

            const handleInspectRound = (idx) => {
              suppressCompletionRef.current = true;
              setAutoPlay(false);
              setViewingResults(false);
              setRoundIndex(idx);
              setRevealed(new Set(matchups.map((_, i) => i)));
            };

            const resolvedSourceMode =
              sourceMode ||
              (String(modeLabel || '').toLowerCase().includes('auction') ? 'auction' : 'draft');

            const sharedEndProps = {
              sourceMode: resolvedSourceMode,
              nameA,
              nameB,
              scoreA: score.A,
              scoreB: score.B,
              isTie: isTieResult,
              stars: rating.stars,
              difficultyLabel: rating.difficultyLabel,
              matchups,
              mvpDuel,
              rewardSummary,
              rematchLoading,
              rematchError,
              rematchLabel: rematchLabel || (isCpuMatch ? 'Rematch CPU' : null),
              isCpuMatch,
              watchFullBattleLabel,
              extraCompleteActions,
              onReturnToSwitchMode: onReturnToSwitchMode || onBackToDraft,
              onRematch,
              onReplay: resetReplay,
              onInspectRound: handleInspectRound,
              onWatchFullBattle,
              onBackToDraft,
              onExit,
            };

            return playerLost ? (
              <ClassicDefeatScreen {...sharedEndProps} xpEarned={50} />
            ) : (
              <ClassicVictoryScreen {...sharedEndProps} xpEarned={250} coinsEarned={150} />
            );
          })()
        ) : (
          /* ACTIVE ROUND ARENA WITH DESKTOP SIDEBARS & MOBILE COMPACT SQUAD STRIPS */
          <div className="space-y-3 lg:space-y-0 lg:grid lg:grid-cols-[240px_1fr_240px] lg:gap-4 items-start">
            {/* Mobile Top Squad Strip (< 1024px) */}
            <MobileSquadStrip
              title={nameA}
              accent="A"
              side="A"
              matchups={matchups}
              roundIndex={roundIndex}
              revealed={revealed}
              onSelectRound={(idx) => {
                setAutoPlay(false);
                setRoundIndex(idx);
              }}
            />

            {/* Desktop Left Sidebar */}
            <div className="hidden lg:block">
              <RosterSidebar
                title={nameA}
                accent="A"
                side="A"
                matchups={matchups}
                roundIndex={roundIndex}
                revealed={revealed}
                onSelectRound={(idx) => {
                  setAutoPlay(false);
                  setRoundIndex(idx);
                }}
              />
            </div>

            {/* Central 3D Perspective Clash Stage */}
            {matchup && (
              <div className="space-y-4">
                <CardClashArena
                  battleSessionId={battleSessionId || `classic-${teamSignature}`}
                  roundId={roundIndex + 1}
                  roundLabel={`Round ${roundIndex + 1} of ${matchups.length} · ${matchup.role} Duel`}
                  statLabel={matchup.role || 'COMBAT SCORE'}
                  statMeta={matchup.basisLabel}
                  leftPlayer={{
                    name: nameA,
                    pokemon: matchup.pokemonA,
                    statValue: matchup.scoreA,
                    typeMultiplier: matchup.typeMultiplierA,
                  }}
                  rightPlayer={{
                    name: nameB,
                    pokemon: matchup.pokemonB,
                    statValue: matchup.scoreB,
                    typeMultiplier: matchup.typeMultiplierB,
                  }}
                  winnerSide={
                    matchup.winner === 'A'
                      ? 'left'
                      : matchup.winner === 'B'
                        ? 'right'
                        : 'tie'
                  }
                  viewerSide={viewerSide}
                  isRevealed={revealed.has(roundIndex)}
                  speedMultiplier={speedMultiplier}
                  showMiniStats
                  allowReplay={false}
                  remainingRoundsText={`Remaining: ${Math.max(0, matchups.length - (roundIndex + 1))} rounds`}
                  scoreSummary={{
                    leftName: nameA,
                    leftScore: score.A,
                    rightName: nameB,
                    rightScore: score.B,
                  }}
                  onClashSettled={() => setSettledRoundIndex(roundIndex)}
                  actionButton={{
                    label: revealed.has(roundIndex)
                      ? allRevealed
                        ? 'View Final Results'
                        : 'Next Round'
                      : 'Start Round',
                    icon: revealed.has(roundIndex) ? (
                      <ChevronRight className="w-4 h-4" />
                    ) : (
                      <Play className="w-4 h-4 fill-current" />
                    ),
                    onClick: nextUnrevealedOrNext,
                  }}
                  secondaryActions={
                    <>
                      <div className="inline-flex items-center rounded-xl border border-white/15 bg-[#0a101d]/75 p-1 backdrop-blur-sm">
                        <button
                          type="button"
                          onClick={() => {
                            playClassicUiClick();
                            setAutoPlay((v) => !v);
                          }}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                            autoPlay
                              ? 'bg-cyan-400 text-slate-950'
                              : 'text-slate-200 hover:text-white'
                          }`}
                        >
                          {autoPlay ? <Pause className="w-3.5 h-3.5" /> : <FastForward className="w-3.5 h-3.5" />}
                          <span>{autoPlay ? 'Pause' : 'Auto'}</span>
                        </button>
                        {[1, 2, 3].map((spd) => (
                          <button
                            key={spd}
                            type="button"
                            onClick={() => {
                              playClassicUiClick();
                              setSpeedMultiplier(spd);
                            }}
                            className={`px-2 py-1 rounded-md text-[11px] font-mono-num font-bold cursor-pointer ${
                              speedMultiplier === spd
                                ? 'bg-amber-400/25 text-amber-300'
                                : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            {spd}x
                          </button>
                        ))}
                      </div>

                      <button
                        type="button"
                        onClick={skipAll}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/5 border border-white/15 text-slate-100 hover:border-cyan-400/45 font-bold text-xs cursor-pointer"
                      >
                        <SkipForward className="w-3.5 h-3.5" /> Skip All
                      </button>

                      {onWatchFullBattle && (
                        <button
                          type="button"
                          onClick={() => {
                            playClassicUiClick();
                            onWatchFullBattle();
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-black text-xs cursor-pointer"
                        >
                          <Swords className="w-3.5 h-3.5" /> Watch Battle
                        </button>
                      )}
                    </>
                  }
                />

                {/* Role Round Stepper Strip */}
                <div className="flex flex-wrap justify-center gap-1.5">
                  {matchups.map((item, index) => (
                    <button
                      key={`${item.role}-${index}`}
                      type="button"
                      onClick={() => {
                        setAutoPlay(false);
                        setRoundIndex(index);
                      }}
                      className={`px-2.5 py-1.5 rounded-lg text-[10px] font-black uppercase cursor-pointer transition-colors backdrop-blur-sm border ${
                        index === roundIndex
                          ? 'bg-amber-400 text-slate-950 border-amber-300 shadow-[0_0_14px_rgba(251,191,36,0.35)]'
                          : revealed.has(index)
                            ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/35'
                            : 'bg-[#0d1422]/60 text-slate-300 border-white/10 hover:border-white/25 hover:text-white'
                      }`}
                    >
                      {item.role}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Desktop Right Sidebar */}
            <div className="hidden lg:block">
              <RosterSidebar
                title={nameB}
                accent="B"
                side="B"
                matchups={matchups}
                roundIndex={roundIndex}
                revealed={revealed}
                onSelectRound={(idx) => {
                  setAutoPlay(false);
                  setRoundIndex(idx);
                }}
              />
            </div>

            {/* Mobile Bottom Squad Strip (< 1024px) */}
            <MobileSquadStrip
              title={nameB}
              accent="B"
              side="B"
              matchups={matchups}
              roundIndex={roundIndex}
              revealed={revealed}
              onSelectRound={(idx) => {
                setAutoPlay(false);
                setRoundIndex(idx);
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
