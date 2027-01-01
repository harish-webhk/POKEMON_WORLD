import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Eye,
  Globe2,
  HelpCircle,
  Lightbulb,
  Lock,
  MessageSquare,
  Scale,
  Search,
  Settings,
  Target,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import {
  getSoundSettings,
  playSound,
  setSoundEnabled,
  subscribeSoundSettings,
} from '../../services/soundManager.js';
import {
  computeScaleDeductionState,
  getLatestScaleGuess,
} from '../../scale/scaleEngine.js';
import AudioControls from '../AudioControls.tsx';
import BackButton from '../BackButton.jsx';
import PokemonImage from '../PokemonImage.jsx';
import PokemonTypes from '../PokemonTypes.jsx';
import RealtimeStatusBadge from '../RealtimeStatusBadge.tsx';
import ScaleComparisonTable from './ScaleComparisonTable.jsx';
import ScaleHeatMeter from './ScaleHeatMeter.jsx';

const GLASS_CARD =
  'rounded-2xl bg-[#0d1422]/60 backdrop-blur-md border border-white/15 shadow-[0_8px_32px_rgba(0,0,0,0.45)]';

const CLASSIC_CLUE_SLOTS = [
  {
    id: 'typeStage',
    label: 'Types & Evolution Stage',
    lockedHint: 'Reveal this Pokémon’s typing and evolution stage.',
  },
  {
    id: 'genRegion',
    label: 'Generation & Region',
    lockedHint: 'Reveal this Pokémon’s generation and home region.',
  },
  {
    id: 'powerSpeed',
    label: 'Power & Speed',
    lockedHint: 'Reveal BST / Attack tier and Speed stat tier.',
  },
];

export default function ScaleGameplayView({
  mode = 'solo', // 'solo' | 'one_device' | 'online'
  currentRound = 1,
  totalRounds = 5,
  phase = 'playing', // 'playing' | 'handoff' | 'round_reveal'
  multiplayerFormat = 'simultaneous', // 'simultaneous' | 'turn_based'
  players = [],
  activePlayer = null,
  currentUserId = null,
  isYourTurn = true,
  hasFinishedRound = false,
  config = {},
  roundSecret = null,
  roundMetadata = null,
  onlineRevealedCluesCount = null,
  searchablePool = [],
  myGuesses = [],
  allRoundGuesses = [],
  bestHeat = 0,
  maxAttempts = 5,
  revealedSecret = null,
  roundSummaryPlayers = [],
  busy = false,
  error = null,
  realtimeStatus = null,
  onRetryRealtime = null,
  onRevealClue = null,
  onSubmitGuess,
  onTimedOut,
  onResumeHandoff,
  onNextRound,
  onExit,
  onNavigate,
}) {
  const [query, setQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const [revealedCluesCount, setRevealedCluesCount] = useState(0);
  const [localError, setLocalError] = useState(null);
  const [soundOn, setSoundOn] = useState(() => getSoundSettings().enabled);
  const timeLimitSec = Number(config?.timeLimitSeconds || 0);
  const [secsLeft, setSecsLeft] = useState(timeLimitSec);
  const timerExpiredRef = useRef(false);
  const submittingRef = useRef(false);

  useEffect(() => subscribeSoundSettings((s) => setSoundOn(s.enabled)), []);

  const activeTurnKey =
    mode === 'online'
      ? multiplayerFormat === 'turn_based'
        ? activePlayer?.player_id || activePlayer?.id || null
        : currentUserId || 'online-self'
      : activePlayer?.id || null;

  // Reset per-round inputs & clue counter only when round / phase / turn-owner changes
  useEffect(() => {
    if (phase !== 'playing') return undefined;
    timerExpiredRef.current = false;
    setSecsLeft(timeLimitSec);
    setQuery('');
    setRevealedCluesCount(0);
    return undefined;
  }, [currentRound, phase, timeLimitSec, activeTurnKey]);

  // Optional Round Countdown Timer
  useEffect(() => {
    if (phase !== 'playing' || timeLimitSec <= 0) return undefined;
    const interval = setInterval(() => {
      setSecsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          if (!timerExpiredRef.current) {
            timerExpiredRef.current = true;
            onTimedOut?.();
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [phase, timeLimitSec, currentRound, activePlayer?.id, onTimedOut]);

  const guessedIds = useMemo(
    () => new Set((myGuesses || []).map((g) => Number(g.pokemonId))),
    [myGuesses]
  );

  const suggestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? (searchablePool || []).filter(
          (m) =>
            !guessedIds.has(m.id) &&
            (m.displayName.toLowerCase().includes(q) ||
              m.name.includes(q) ||
              String(m.speciesId) === q.replace(/^#/, ''))
        )
      : (searchablePool || []).filter((m) => !guessedIds.has(m.id));
    return list.slice(0, 10);
  }, [searchablePool, query, guessedIds]);

  const attemptsUsed = myGuesses.length;
  const attemptsLeft = Math.max(0, maxAttempts - attemptsUsed);
  const lastGuess = useMemo(() => getLatestScaleGuess(myGuesses), [myGuesses]);
  const canSubmit =
    phase === 'playing' && isYourTurn && !hasFinishedRound && attemptsLeft > 0 && !busy;

  const effectiveRevealedClues = useMemo(() => {
    const synced = Math.max(
      Number(onlineRevealedCluesCount ?? 0) || 0,
      Number(roundMetadata?.revealedCluesCount ?? 0) || 0
    );
    return mode === 'online' ? Math.max(revealedCluesCount, synced) : revealedCluesCount;
  }, [mode, revealedCluesCount, onlineRevealedCluesCount, roundMetadata?.revealedCluesCount]);

  // Medium-difficulty smart deduction state (uses safe server roundMetadata during live online rounds)
  const deduction = useMemo(
    () =>
      computeScaleDeductionState({
        secret: mode === 'online' ? revealedSecret : roundSecret || revealedSecret,
        roundMetadata: mode === 'online' ? roundMetadata : null,
        guesses: myGuesses,
        searchablePool,
        revealedCluesCount: effectiveRevealedClues,
        difficulty: config?.difficulty || 'normal',
      }),
    [
      mode,
      revealedSecret,
      roundSecret,
      roundMetadata,
      myGuesses,
      searchablePool,
      effectiveRevealedClues,
      config?.difficulty,
    ]
  );

  // Compute Weight Slider Marker Position (log scale 1 kg .. 1000 kg)
  const weightRangePct = useMemo(() => {
    const minKg = Math.max(1, deduction.minWeightKg || 1);
    const maxKg = Math.min(1000, deduction.maxWeightKg || 1000);
    const toPct = (kg) => Math.round((Math.log10(Math.max(1, kg)) / 3) * 100);
    const leftPct = toPct(minKg);
    const rightPct = toPct(maxKg);
    const midKg =
      lastGuess?.comparisons?.weight?.displayValue
        ? parseFloat(String(lastGuess.comparisons.weight.displayValue).replace(/[^\d.]/g, '')) ||
          (minKg + maxKg) / 2
        : Math.round((minKg + maxKg) / 2);
    return {
      leftPct: Math.max(0, Math.min(92, leftPct)),
      widthPct: Math.max(8, Math.min(100, rightPct - leftPct)),
      markerPct: Math.max(4, Math.min(96, toPct(midKg))),
      midKg,
      minKg: deduction.minWeightKg,
      maxKg: deduction.maxWeightKg,
    };
  }, [deduction.minWeightKg, deduction.maxWeightKg, lastGuess]);

  useEffect(() => {
    setLocalError(null);
    submittingRef.current = false;
  }, [currentRound, phase, activeTurnKey]);

  const handleSelectPokemon = async (mon) => {
    if (!canSubmit || !mon || submittingRef.current) return false;
    submittingRef.current = true;
    setLocalError(null);
    setDropdownOpen(false);
    playSound('click', { forceGesture: true });
    try {
      const result = await onSubmitGuess?.(mon);
      if (result !== false) {
        setQuery('');
        setHighlightedIdx(0);
        return true;
      }
      return false;
    } finally {
      submittingRef.current = false;
    }
  };

  const handleTypedSubmit = async (e) => {
    e?.preventDefault?.();
    if (!canSubmit || submittingRef.current) return;
    const raw = query.trim();
    if (!raw) {
      setLocalError('Type a Pokémon name to submit a guess.');
      return;
    }

    const q = raw.toLowerCase();
    const numericId = q.startsWith('#') ? q.slice(1) : q;

    const alreadyGuessed = (myGuesses || []).find(
      (g) =>
        String(g.displayName || '').toLowerCase() === q ||
        String(g.pokemonId) === numericId
    );
    if (alreadyGuessed) {
      setLocalError(`You already guessed ${alreadyGuessed.displayName} this round.`);
      return;
    }

    const exact = (searchablePool || []).find(
      (m) =>
        !guessedIds.has(m.id) &&
        (m.displayName.toLowerCase() === q ||
          m.name.toLowerCase() === q ||
          String(m.speciesId) === numericId)
    );
    const candidate =
      exact ||
      (suggestions.length > 0 ? suggestions[highlightedIdx] || suggestions[0] : null);

    if (!candidate) {
      setLocalError(`No Pokémon matching "${raw}" found in the active match pool.`);
      return;
    }
    await handleSelectPokemon(candidate);
  };

  // PASS THE DEVICE PRIVACY CURTAIN (One-Device 2P)
  if (phase === 'handoff') {
    return (
      <div className="max-w-lg mx-auto py-12 px-4">
        <div className={`${GLASS_CARD} border-amber-400/70 p-7 text-center space-y-4`}>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/20 border border-amber-400/50 text-[11px] font-black uppercase tracking-widest text-amber-300">
            <Lock className="w-3.5 h-3.5" />
            Privacy Turn Handoff
          </div>
          <h2 className="font-display text-3xl font-black text-white">
            PASS THE DEVICE TO {(activePlayer?.name || 'PLAYER 2').toUpperCase()}
          </h2>
          <p className="text-xs text-slate-300">
            Previous player’s guesses and clues are hidden. Confirm when the next trainer is holding the device.
          </p>
          <button
            type="button"
            onClick={() => {
              playSound('turnChange', { forceGesture: true });
              onResumeHandoff?.();
            }}
            className="w-full py-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-sm uppercase tracking-wider cursor-pointer"
          >
            {activePlayer?.name || 'Player 2'} Ready — Start Guessing →
          </button>
        </div>
      </div>
    );
  }

  const lastWeightComp = lastGuess?.comparisons?.weight;
  const lastWeightDirText = !lastGuess
    ? `Target bracket: ${deduction.weightBracket}`
    : lastWeightComp?.status === 'exact'
      ? `Exact Weight Match! (${lastWeightComp.displayValue})`
      : lastWeightComp?.direction === 'up'
        ? `Mystery Pokémon is HEAVIER than ${lastGuess.displayName} (> ${lastWeightComp?.displayValue})`
        : `Mystery Pokémon is LIGHTER than ${lastGuess.displayName} (< ${lastWeightComp?.displayValue})`;

  return (
    <div className="w-full max-w-[1920px] mx-auto px-3 sm:px-4 lg:px-6 pt-2 md:pt-4 pb-6 space-y-2.5 md:space-y-4">
      {/* 1. COMPACT TOP STATUS STRIP */}
      <div className={`${GLASS_CARD} px-3 sm:px-4 py-2 sm:py-2.5 flex flex-wrap items-center justify-between gap-2 min-w-0`}>
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <div className="hidden md:inline-flex">
            <BackButton
              label="Back"
              onClick={onExit}
              className="!bg-white/8 !border-white/15 shrink-0"
            />
          </div>
          <span className="hidden md:inline-flex px-2.5 py-1 rounded-lg bg-amber-400/18 border border-amber-400/55 text-[10px] font-black uppercase tracking-widest text-amber-200 whitespace-nowrap">
            POKÉMON SCALE // MYSTERY CLUES
          </span>
          <div className="font-display text-xs sm:text-base font-black text-white whitespace-nowrap">
            Round <span className="text-amber-300">{currentRound}</span>/{totalRounds}
          </div>
          {mode === 'online' && realtimeStatus && (
            <RealtimeStatusBadge status={realtimeStatus} onRetry={onRetryRealtime} />
          )}
        </div>

        {/* Visual Guesses Left Dots + Player Score Pills + Inline Audio + Exit */}
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-xl bg-[#070d1a]/65 border border-white/15 text-[11px] sm:text-xs shrink-0">
            <span className="hidden sm:inline text-[10px] font-black uppercase tracking-wider text-slate-300">
              Guesses Left:
            </span>
            <span className="inline-flex items-center gap-1" aria-label={`${attemptsLeft} of ${maxAttempts} guesses left`}>
              {Array.from({ length: maxAttempts }).map((_, idx) => (
                <span
                  key={idx}
                  className={`w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full transition-all ${
                    idx < attemptsLeft
                      ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]'
                      : 'bg-white/15'
                  }`}
                />
              ))}
            </span>
            <span className="font-mono-num font-black text-emerald-300">
              {attemptsLeft}/{maxAttempts}
            </span>
          </div>

          {players.map((p) => {
            const pid = p.player_id || p.id;
            const pname = p.display_name || p.name || 'Trainer';
            const isActiveTurn = activePlayer && (activePlayer.player_id || activePlayer.id) === pid;
            const isSelf = currentUserId && pid === currentUserId;
            return (
              <div
                key={pid}
                className={`px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-xl border text-[11px] sm:text-xs flex items-center gap-1.5 min-w-0 ${
                  isActiveTurn
                    ? 'bg-amber-400/18 border-amber-400/60 text-white'
                    : 'bg-white/5 border-white/15 text-slate-200'
                }`}
              >
                <span className="hidden sm:inline font-bold truncate max-w-[110px] sm:max-w-[135px]" title={pname}>
                  {pname}{isSelf ? ' (You)' : ''}
                </span>
                <span className="font-mono-num font-black text-emerald-300 whitespace-nowrap">
                  {p.score ?? 0} pts
                </span>
              </div>
            );
          })}

          {timeLimitSec > 0 && phase === 'playing' && (
            <span
              className={`px-2 py-1 sm:px-2.5 sm:py-1.5 rounded-xl border font-mono-num text-[11px] sm:text-xs font-black inline-flex items-center gap-1 shrink-0 ${
                secsLeft <= 10
                  ? 'bg-rose-500/20 border-rose-400 text-rose-200 animate-pulse'
                  : 'bg-amber-400/15 border-amber-400/50 text-amber-200'
              }`}
            >
              <Clock className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
              {secsLeft}s
            </span>
          )}

          <div className="hidden md:block shrink-0">
            <AudioControls variant="compact" />
          </div>

          <button
            type="button"
            onClick={onExit}
            className="px-2.5 sm:px-3 min-h-[32px] sm:min-h-[38px] rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/50 text-[11px] sm:text-xs font-bold text-rose-100 cursor-pointer shrink-0"
          >
            Exit
          </button>
        </div>
      </div>

      {/* ROUND REVEAL SCREEN */}
      {phase === 'round_reveal' && revealedSecret && (
        <div className={`${GLASS_CARD} border-amber-400/65 p-5 sm:p-6 space-y-5`}>
          <div className="flex flex-col md:flex-row items-center gap-6">
            <div className="relative w-36 h-36 sm:w-44 sm:h-44 rounded-3xl bg-[#070d1a]/75 border-2 border-amber-400/55 p-3 flex items-center justify-center shadow-[0_0_40px_rgba(251,191,36,0.25)] shrink-0">
              <PokemonImage
                officialArtworkUrl={revealedSecret.artworkUrl}
                frontSpriteUrl={revealedSecret.spriteUrl}
                alt={revealedSecret.displayName}
                className="w-full h-full"
                eager
              />
            </div>

            <div className="flex-1 text-center md:text-left space-y-3">
              <div className="flex flex-wrap items-center justify-center md:justify-start gap-2">
                {roundSummaryPlayers.some((r) => r.found) ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/55 text-xs font-black uppercase text-emerald-200">
                    <CheckCircle2 className="w-4 h-4" /> Mystery Pokémon Discovered!
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-500/20 border border-rose-400/55 text-xs font-black uppercase text-rose-200">
                    <XCircle className="w-4 h-4" /> Not guessed within {maxAttempts} attempts
                  </span>
                )}
                <span className="px-2.5 py-1 rounded-full bg-white/8 border border-white/15 text-[10px] font-bold uppercase text-cyan-200">
                  Gen {revealedSecret.generation} · {revealedSecret.region}
                </span>
              </div>

              <h2 className="font-display text-3xl sm:text-4xl font-black text-white tracking-tight uppercase">
                {revealedSecret.displayName}
              </h2>

              <div className="flex flex-wrap items-center justify-center md:justify-start gap-2">
                <PokemonTypes
                  primaryType={revealedSecret.primaryType}
                  secondaryType={revealedSecret.secondaryType}
                  size="sm"
                />
                <span className="px-2.5 py-1 rounded-lg bg-white/8 border border-white/15 text-xs text-slate-200">
                  Weight: <strong className="font-mono-num text-amber-300">{(revealedSecret.weight / 10).toFixed(1)} kg</strong>
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-white/8 border border-white/15 text-xs text-slate-200">
                  Height: <strong className="font-mono-num text-cyan-300">{(revealedSecret.height / 10).toFixed(1)} m</strong>
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-white/8 border border-white/15 text-xs text-slate-200">
                  BST: <strong className="font-mono-num text-emerald-300">{revealedSecret.bst}</strong>
                </span>
              </div>
            </div>

            <div className="shrink-0">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  playSound('click', { forceGesture: true });
                  onNextRound?.();
                }}
                className="px-6 py-3.5 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 hover:brightness-105 text-slate-950 font-black text-sm uppercase tracking-wider inline-flex items-center gap-2 shadow-xl cursor-pointer"
              >
                {currentRound >= totalRounds ? (
                  <>
                    <Trophy className="w-4 h-4" /> View Match Results
                  </>
                ) : (
                  <>
                    Next Round <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </div>

          {roundSummaryPlayers.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-3 border-t border-white/12">
              {roundSummaryPlayers.map((pr) => (
                <div
                  key={pr.playerId}
                  className="rounded-xl bg-[#070d1a]/65 border border-white/12 px-3.5 py-2.5 flex items-center justify-between text-xs"
                >
                  <div>
                    <div className="font-bold text-white">{pr.playerName}</div>
                    <div className="text-[11px] text-slate-300">
                      {pr.found ? `Solved in ${pr.attempts} guess(es)` : `Missed (${pr.attempts} guesses)`}
                    </div>
                  </div>
                  <div className="text-right font-mono-num">
                    <div className="font-black text-amber-300">Best Heat: {pr.bestHeat}</div>
                    <div className="text-[11px] font-bold text-emerald-300">+{pr.pointsEarned} pts</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 2. ACTIVE ROUND 2-ZONE FROSTED GLASS WORKSPACE */}
      {phase === 'playing' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 md:gap-4 items-stretch">
          {/* LEFT ZONE (4 cols): Classic Progressive Clue Cards */}
          <section
            aria-label="Mystery Specimen Clues"
            className={`lg:col-span-4 ${GLASS_CARD} p-3 sm:p-5 flex flex-col justify-between gap-2.5 sm:gap-3.5`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.16em] text-amber-300">
                <Scale className="w-3.5 h-3.5" />
                <span>MYSTERY CLUES</span>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-white/8 border border-white/15 text-[10px] font-bold uppercase text-emerald-300">
                {config?.difficulty === 'easy'
                  ? 'Casual'
                  : config?.difficulty === 'hard'
                    ? 'Master'
                    : 'Medium'}
              </span>
            </div>

            {/* Mystery Specimen Holder (Desktop only — saves vertical space on mobile) */}
            <div className="hidden md:flex rounded-xl bg-[#070d1a]/65 border border-white/12 p-4 items-center gap-3.5">
              <div className="relative w-16 h-16 rounded-2xl bg-[#0d1422]/80 border border-white/15 flex items-center justify-center shrink-0">
                <HelpCircle className="w-8 h-8 text-amber-300/80" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-black text-white">Mystery Specimen</div>
                <p className="text-[11px] text-slate-300 leading-snug mt-0.5">
                  Reveal the classic clues one at a time to narrow the target before you guess.
                </p>
              </div>
            </div>

            {/* Classic Clue Cards: 1 Types/Stage · 2 Gen/Region · 3 Power/Speed */}
            <div className="space-y-1.5 sm:space-y-2" data-testid="scale-classic-clues">
              {CLASSIC_CLUE_SLOTS.map((slot, idx) => {
                const clue = deduction.progressiveClues[idx];
                const unlocked = Boolean(clue) && idx < effectiveRevealedClues;
                return (
                  <div
                    key={slot.id}
                    data-testid={`scale-clue-${slot.id}`}
                    data-unlocked={unlocked ? 'true' : 'false'}
                    className={`rounded-xl border px-3 py-2 sm:py-2.5 transition-colors ${
                      unlocked
                        ? 'bg-emerald-500/15 border-emerald-400/50'
                        : 'bg-white/5 border-white/12'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-[10px] font-black uppercase tracking-wider ${
                          unlocked ? 'text-emerald-300' : 'text-amber-300'
                        }`}
                      >
                        Clue {idx + 1} · {clue?.label || slot.label}
                      </span>
                      {unlocked ? (
                        <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase text-emerald-300 shrink-0">
                          <Lightbulb className="w-3 h-3 text-amber-300" /> Revealed
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase text-slate-400 shrink-0">
                          <Lock className="w-3 h-3" /> Locked
                        </span>
                      )}
                    </div>
                    {unlocked ? (
                      <div className="text-xs font-bold text-emerald-100 leading-snug mt-0.5">
                        {clue.text}
                      </div>
                    ) : (
                      <div className="hidden md:block text-[11px] text-slate-400 leading-snug mt-1">
                        {slot.lockedHint}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Classic Reveal Next Clue CTA (works in Solo, 2P One-Device AND Online Friend Rooms) */}
            <div className="space-y-1">
              {deduction.progressiveClues.length > 0 &&
                effectiveRevealedClues < deduction.progressiveClues.length && (
                  <button
                    type="button"
                    data-testid="scale-reveal-clue-btn"
                    disabled={busy}
                    onClick={() => {
                      playSound('click', { forceGesture: true });
                      setRevealedCluesCount((c) =>
                        Math.min(deduction.progressiveClues.length, Math.max(c, effectiveRevealedClues) + 1)
                      );
                      if (mode === 'online' && onRevealClue) {
                        onRevealClue();
                      }
                    }}
                    className="w-full min-h-[40px] sm:min-h-[44px] py-2 sm:py-2.5 rounded-xl bg-white/8 hover:bg-amber-400/20 disabled:opacity-50 border border-amber-400/50 text-xs font-black uppercase tracking-wider text-amber-200 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5 text-amber-300" />
                    <span>
                      Reveal Next Clue ({Math.min(effectiveRevealedClues, deduction.progressiveClues.length)}/
                      {deduction.progressiveClues.length})
                    </span>
                  </button>
                )}
              {deduction.progressiveClues.length > 0 &&
                effectiveRevealedClues >= deduction.progressiveClues.length && (
                  <div className="w-full py-2 rounded-xl bg-emerald-500/12 border border-emerald-400/40 text-[11px] font-bold text-emerald-200 text-center">
                    All {deduction.progressiveClues.length} clues revealed.
                  </div>
                )}
              {deduction.progressiveClues.length === 0 && (
                <div className="w-full py-2 px-3 rounded-xl bg-cyan-500/10 border border-cyan-400/30 text-[11px] font-semibold text-cyan-200 text-center">
                  Syncing mystery clues from server...
                </div>
              )}
              <div className="hidden md:block text-[10px] font-semibold text-slate-400 text-center">
                Limited to {deduction.progressiveClues.length || 3} reveals per round · no score cost
              </div>
            </div>
          </section>

          {/* RIGHT/CENTER ZONE (8 cols): Weight Scale Slider + Search + Candidate Chips */}
          <section
            aria-label="Weight Scale and Mystery Guess Console"
            className={`lg:col-span-8 ${GLASS_CARD} p-3 sm:p-5 flex flex-col justify-between gap-3 sm:gap-4 relative z-30`}
          >
            {/* Visual Weight Scale Bar */}
            <div className="rounded-xl bg-[#070d1a]/65 border border-white/12 p-3 sm:p-4 space-y-2 sm:space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-mono-num text-xl sm:text-3xl font-black text-white">
                  {weightRangePct.minKg > 0 || weightRangePct.maxKg < 1000
                    ? `${weightRangePct.minKg.toFixed(1)} – ${weightRangePct.maxKg.toFixed(1)} kg`
                    : deduction.weightBracket}
                </div>
                <span className={`${lastGuess ? 'inline-flex' : 'hidden md:inline-flex'} items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-full bg-amber-400/18 border border-amber-400/55 text-[11px] sm:text-xs font-bold text-amber-200`}>
                  <Scale className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span>{lastWeightDirText}</span>
                </span>
              </div>

              {/* Smooth Light -> Medium -> Heavy Gradient Scale */}
              <div className="relative pt-1">
                <div className="relative h-3 w-full rounded-full bg-white/10 border border-white/15 overflow-hidden">
                  <div
                    className="absolute inset-y-0 rounded-full bg-gradient-to-r from-emerald-400 via-amber-400 to-orange-500 opacity-85 transition-all duration-300"
                    style={{
                      left: `${weightRangePct.leftPct}%`,
                      width: `${weightRangePct.widthPct}%`,
                    }}
                  />
                </div>
                <div
                  className="flex items-center justify-between text-[10px] font-bold text-slate-300 mt-1.5"
                >
                  <span>Light (&lt;20 kg)</span>
                  <span>Medium (20–100 kg)</span>
                  <span>Heavy (100+ kg)</span>
                </div>
              </div>
            </div>

            {/* Autocomplete Guess Input */}
            <div className="relative space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-black uppercase tracking-wider text-slate-200">
                  {hasFinishedRound
                    ? `Round ${currentRound} Complete — Waiting for opponent...`
                    : !isYourTurn
                      ? `Waiting for ${activePlayer?.display_name || activePlayer?.name || 'opponent'}...`
                      : mode === 'one_device'
                        ? `${activePlayer?.name}'s Turn to Guess`
                        : 'Make Your Guess'}
                </span>
                <span className="text-[11px] text-slate-300">
                  {searchablePool.length > 0
                    ? `${searchablePool.length} Pokémon in pool`
                    : 'Loading Pokédex pool...'}
                </span>
              </div>

              {hasFinishedRound && (
                <div className="rounded-xl bg-cyan-500/15 border border-cyan-400/40 px-3.5 py-2.5 text-xs font-semibold text-cyan-200">
                  Your guesses for Round {currentRound} are locked in. Waiting for your friend to finish...
                </div>
              )}

              <form onSubmit={handleTypedSubmit} className="relative flex items-center gap-2.5">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    disabled={!canSubmit}
                    value={query}
                    autoComplete="off"
                    data-testid="scale-guess-input"
                    onFocus={() => setDropdownOpen(true)}
                    onBlur={() => setTimeout(() => setDropdownOpen(false), 200)}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setLocalError(null);
                      setDropdownOpen(true);
                      setHighlightedIdx(0);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowDown' && suggestions.length > 0) {
                        e.preventDefault();
                        setDropdownOpen(true);
                        setHighlightedIdx((i) => Math.min(suggestions.length - 1, i + 1));
                      } else if (e.key === 'ArrowUp' && suggestions.length > 0) {
                        e.preventDefault();
                        setDropdownOpen(true);
                        setHighlightedIdx((i) => Math.max(0, i - 1));
                      } else if (e.key === 'Enter' && dropdownOpen && suggestions.length > 0) {
                        e.preventDefault();
                        const chosen = suggestions[highlightedIdx] || suggestions[0];
                        if (chosen) handleSelectPokemon(chosen);
                      } else if (e.key === 'Escape') {
                        setDropdownOpen(false);
                      }
                    }}
                    placeholder={
                      hasFinishedRound
                        ? 'Waiting for opponent to finish this round...'
                        : 'Type a Pokémon name to guess...'
                    }
                    className="w-full min-h-[44px] pl-10 pr-3 py-2.5 rounded-xl bg-[#070d1a]/75 border border-white/15 focus:border-emerald-400 outline-none text-base md:text-sm font-semibold text-white placeholder:text-slate-400 disabled:opacity-50"
                  />
                </div>
                <button
                  type="submit"
                  disabled={!canSubmit}
                  data-testid="scale-guess-submit"
                  className="px-4 sm:px-5 min-h-[44px] py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 hover:brightness-110 disabled:opacity-45 text-slate-950 font-black text-xs uppercase tracking-wider shrink-0 cursor-pointer transition-all inline-flex items-center gap-1.5 shadow-[0_0_20px_rgba(251,191,36,0.3)]"
                >
                  <Target className="w-4 h-4" />
                  Guess
                </button>
              </form>

              {(localError || error) && (
                <div role="alert" className="text-xs text-rose-300 font-semibold">
                  {localError || error}
                </div>
              )}

              {dropdownOpen && canSubmit && suggestions.length > 0 && (
                <div
                  data-testid="scale-suggestions-dropdown"
                  className="absolute left-0 right-0 bottom-full mb-1.5 md:bottom-auto md:top-full md:mt-1 z-[70] rounded-2xl bg-[#0d1422]/96 backdrop-blur-xl border border-white/20 shadow-2xl overflow-hidden max-h-60 md:max-h-72 overflow-y-auto"
                >
                  {suggestions.map((mon, idx) => (
                    <button
                      key={mon.id}
                      type="button"
                      data-testid={`scale-suggestion-${mon.id}`}
                      onPointerDown={(e) => {
                        e.preventDefault();
                        handleSelectPokemon(mon);
                      }}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleSelectPokemon(mon);
                      }}
                      onClick={() => handleSelectPokemon(mon)}
                      className={`w-full min-h-[48px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left border-b border-white/10 last:border-b-0 cursor-pointer transition-colors ${
                        idx === highlightedIdx ? 'bg-emerald-500/20' : 'hover:bg-white/10'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <PokemonImage
                          officialArtworkUrl={mon.artworkUrl}
                          frontSpriteUrl={mon.spriteUrl}
                          alt={mon.displayName}
                          className="w-10 h-10 rounded-lg bg-white/5 border border-white/15 p-0.5 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-extrabold text-white truncate">
                            {mon.displayName}
                          </div>
                          <div className="text-[10px] text-slate-300">
                            #{String(mon.speciesId).padStart(4, '0')} · {mon.region} · {(mon.weight / 10).toFixed(1)} kg
                          </div>
                        </div>
                      </div>
                      <PokemonTypes primaryType={mon.primaryType} secondaryType={mon.secondaryType} size="xs" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {/* 3. CENTRAL HEAT METER */}
      <ScaleHeatMeter bestHeat={bestHeat} lastHeat={lastGuess?.heatScore ?? null} />

      {/* 4. STREAMLINED GUESS FEEDBACK MATRIX */}
      <ScaleComparisonTable
        guesses={
          phase === 'round_reveal' && allRoundGuesses.length > 0
            ? allRoundGuesses
            : multiplayerFormat === 'turn_based' && allRoundGuesses.length > 0
              ? allRoundGuesses
              : myGuesses
        }
        visibleAttributes={config.visibleAttributes}
      />

      {/* 5. SHARED BOTTOM COMMUNITY DOCK */}
      {onNavigate && (
        <footer className={`${GLASS_CARD} px-4 py-2.5 flex flex-wrap items-center justify-between gap-3`}>
          <div className="text-xs font-bold text-slate-300">
            Pokémon Scale • Medium Deduction Mode
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('community')}
              className="px-5 min-h-[44px] rounded-xl bg-cyan-500/15 border border-cyan-400/45 text-cyan-200 hover:bg-cyan-500/25 text-xs font-bold uppercase tracking-wider shadow-[0_0_16px_rgba(34,211,238,0.18)] inline-flex items-center gap-2 cursor-pointer transition-colors"
            >
              <Users className="w-4 h-4 text-cyan-300" />
              FRIENDS HUB
            </button>
            <button
              type="button"
              onClick={() => onNavigate('profile')}
              className="px-5 min-h-[44px] rounded-xl bg-[#0d1422]/70 backdrop-blur-md border border-amber-400/40 text-amber-300 hover:bg-amber-400/15 text-xs font-bold uppercase tracking-wider inline-flex items-center gap-2 cursor-pointer transition-colors"
            >
              <Settings className="w-4 h-4 text-amber-300" />
              SETTINGS
            </button>
          </div>
        </footer>
      )}
    </div>
  );
}
