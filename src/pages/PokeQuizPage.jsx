import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Clock,
  Coins,
  Copy,
  Crown,
  Eye,
  Flame,
  Globe2,
  Heart,
  HelpCircle,
  Loader2,
  MessageSquare,
  Play,
  RotateCcw,
  Settings,
  Sparkles,
  Star,
  Trophy,
  Users,
  X,
  Zap,
} from 'lucide-react';
import BackButton from '../components/BackButton.jsx';
import PrimaryActionDock from '../components/ui/PrimaryActionDock.tsx';
import HowItWorksButton from '../components/tutorials/HowItWorksButton.jsx';
import PokeQuizBackdrop from '../components/quiz/PokeQuizBackdrop.tsx';
import { useAuth } from '../hooks/useAuth.jsx';
import { usePokemonStorage } from '../hooks/usePokemonStorage.jsx';
import { useProgression } from '../hooks/useProgression.jsx';
import { computePokeQuizCrossModeRewards } from '../utils/crossModeEconomy.js';
import { playSound } from '../services/soundManager.js';
import {
  DEFAULT_QUIZ_FILTER,
  FALLBACK_QUIZ_SPECIES,
  QUIZ_GENERATIONS,
  QUIZ_REGIONS,
  buildSeededQuizDeck,
  calculateQuizRoundPoints,
  createPokequizSeed,
  filterQuizSpeciesPool,
  loadLocalQuizBest,
  loadRecentQuizIds,
  saveRecentQuizIds,
} from '../quiz/pokequizEngine.js';
import {
  createPokequizRoom,
  fetchFullQuizCatalog,
  fetchPokequizLeaderboard,
  fetchPokequizRoomSnapshot,
  fetchSeededQuizPool,
  joinPokequizRoom,
  recordPokequizResult,
  startPokequizRoom,
  submitPokequizProgress,
  subscribePokequizRoom,
} from '../services/pokequizService.js';

const ROUND_TIME_MS = 15000;

export default function PokeQuizPage({ roomId: initialRoomId = null, onNavigate }) {
  const { user, profile, isRegistered } = useAuth();
  const { grantCrossModeReward } = usePokemonStorage();
  const { submitMatchResult } = useProgression();

  const trainerHandle =
    profile?.username ||
    profile?.display_name ||
    user?.email?.split('@')[0] ||
    'Trainer';
  const trainerLevel = Number(profile?.level || 1);

  const [personalBest, setPersonalBest] = useState(() => loadLocalQuizBest());
  const [phase, setPhase] = useState('hub'); // 'hub' | 'lobby' | 'playing' | 'results'
  const [mode, setMode] = useState('blitz'); // 'blitz' | 'endless' | 'party'
  const [seed, setSeed] = useState('');
  const [deck, setDeck] = useState([]);
  const [roundIdx, setRoundIdx] = useState(0);
  const [loadingDeck, setLoadingDeck] = useState(false);

  // Full Pokédex Pool & Region/Generation/Tier Filter state
  const [fullCatalog, setFullCatalog] = useState(FALLBACK_QUIZ_SPECIES);
  const [poolFilter, setPoolFilter] = useState(DEFAULT_QUIZ_FILTER);
  const [recentIdsCount, setRecentIdsCount] = useState(() => loadRecentQuizIds().length);

  useEffect(() => {
    let cancelled = false;
    fetchFullQuizCatalog()
      .then((catalog) => {
        if (!cancelled && Array.isArray(catalog) && catalog.length > 0) {
          setFullCatalog(catalog);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const activePool = useMemo(
    () => filterQuizSpeciesPool(fullCatalog, poolFilter),
    [fullCatalog, poolFilter]
  );

  // Per-round interactive state
  const [selectedHubMode, setSelectedHubMode] = useState('blitz'); // 'blitz' | 'endless'
  const [hintsRevealed, setHintsRevealed] = useState(0);
  const [selectedOptionId, setSelectedOptionId] = useState(null);
  const [roundOutcome, setRoundOutcome] = useState(null); // null | { correct, points, timedOut }
  const [remainingMs, setRemainingMs] = useState(ROUND_TIME_MS);
  const roundStartedAtRef = useRef(Date.now());

  // Run totals
  const [score, setScore] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [lives, setLives] = useState(3);

  // Online 2-4P Party Room state
  const [partyRoom, setPartyRoom] = useState(null);
  const [partyPlayers, setPartyPlayers] = useState([]);
  const [joinCode, setJoinCode] = useState('');
  const [partyBusy, setPartyBusy] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [error, setError] = useState(null);

  // Global Leaderboard Modal state
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);
  const [leaderboardEntries, setLeaderboardEntries] = useState([]);

  const handleOpenLeaderboard = useCallback(async () => {
    setLeaderboardOpen(true);
    setLeaderboardLoading(true);
    try {
      const res = await fetchPokequizLeaderboard(15);
      setLeaderboardEntries(res?.entries || []);
    } catch {
      setLeaderboardEntries([]);
    } finally {
      setLeaderboardLoading(false);
    }
  }, []);

  const currentRound = deck[roundIdx] || null;

  const launchPlayWithSeed = useCallback(
    async ({ nextMode, nextSeed, totalRounds = 10, filterOverride = null }) => {
      setError(null);
      setLoadingDeck(true);
      try {
        const appliedFilter = filterOverride || poolFilter;
        const rawPool =
          Array.isArray(fullCatalog) && fullCatalog.length >= 20
            ? fullCatalog
            : await fetchSeededQuizPool(nextSeed, nextMode === 'endless' ? 80 : 60);

        const isPartyMode = nextMode === 'party';
        const filteredMatchCount = filterQuizSpeciesPool(rawPool, appliedFilter).length;
        const targetCount =
          nextMode === 'endless'
            ? Math.min(60, Math.max(10, filteredMatchCount))
            : Math.min(totalRounds, Math.max(4, filteredMatchCount));

        const builtDeck = buildSeededQuizDeck(nextSeed, targetCount, rawPool, {
          filter: appliedFilter,
          ignoreRecent: isPartyMode,
        });

        if (!isPartyMode && builtDeck.length > 0) {
          const dealtIds = builtDeck.map((r) => r.target.id);
          const updatedRecent = saveRecentQuizIds(dealtIds);
          setRecentIdsCount(updatedRecent.length);
        }

        setMode(nextMode);
        setSeed(nextSeed);
        setDeck(builtDeck);
        setRoundIdx(0);
        setHintsRevealed(0);
        setSelectedOptionId(null);
        setRoundOutcome(null);
        setRemainingMs(ROUND_TIME_MS);
        setScore(0);
        setCorrectCount(0);
        setStreak(0);
        setBestStreak(0);
        setLives(3);
        roundStartedAtRef.current = Date.now();
        setPhase('playing');
      } catch (err) {
        setError(err.message || 'Unable to prepare PokéQuiz deck.');
      } finally {
        setLoadingDeck(false);
      }
    },
    [fullCatalog, poolFilter]
  );

  // Restore deep-linked PokéQuiz Party Room `/pokequiz/:roomId` across refresh
  useEffect(() => {
    if (!initialRoomId) return undefined;
    let cancelled = false;
    fetchPokequizRoomSnapshot(initialRoomId)
      .then((snap) => {
        if (cancelled || !snap?.room) return;
        setPartyRoom(snap.room);
        setPartyPlayers(snap.players || []);
        if (snap.room.status === 'active') {
          launchPlayWithSeed({
            nextMode: 'party',
            nextSeed: snap.room.seed,
            totalRounds: snap.room.round_count || 10,
          });
        } else if (snap.room.status === 'waiting') {
          setPhase('lobby');
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [initialRoomId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Realtime Party Room sync
  useEffect(() => {
    const roomId = partyRoom?.id;
    if (!roomId) return undefined;

    const refreshSnapshot = async () => {
      const snap = await fetchPokequizRoomSnapshot(roomId);
      if (!snap) return;
      setPartyRoom(snap.room);
      setPartyPlayers(snap.players || []);
      if (snap.room.status === 'active' && phase === 'lobby') {
        launchPlayWithSeed({
          nextMode: 'party',
          nextSeed: snap.room.seed,
          totalRounds: snap.room.round_count || 10,
        });
      }
    };

    refreshSnapshot();
    const unsub = subscribePokequizRoom(roomId, () => {
      refreshSnapshot();
    });
    return () => unsub?.();
  }, [partyRoom?.id, phase, launchPlayWithSeed]);

  const finishQuizRun = useCallback(
    async ({ finalScore, finalCorrect, finalBestStreak, roundsPlayed }) => {
      setPhase('results');
      let wonParty = false;

      if (mode === 'party' && partyRoom?.id) {
        try {
          const res = await submitPokequizProgress({
            roomId: partyRoom.id,
            score: finalScore,
            correctCount: finalCorrect,
            bestStreak: finalBestStreak,
            currentRound: roundsPlayed,
            finished: true,
          });
          wonParty = Boolean(res?.winner_id && user?.id && res.winner_id === user.id);
          const snap = await fetchPokequizRoomSnapshot(partyRoom.id);
          if (snap) {
            setPartyRoom(snap.room);
            setPartyPlayers(snap.players || []);
          }
        } catch {
          // Non-blocking sync error
        }
      }

      await recordPokequizResult({
        mode,
        seed,
        score: finalScore,
        correctCount: finalCorrect,
        totalRounds: Math.max(1, roundsPlayed),
        bestStreak: finalBestStreak,
        wonParty,
        isRegistered,
      }).catch(() => {});

      setPersonalBest(loadLocalQuizBest());

      const quizDrop = computePokeQuizCrossModeRewards({
        mode,
        correctCount: finalCorrect,
        totalRounds: Math.max(1, roundsPlayed),
        bestStreak: finalBestStreak,
        wonParty,
      });
      if (quizDrop.coins > 0 || Object.keys(quizDrop.items).length > 0) {
        grantCrossModeReward({
          coins: quizDrop.coins,
          items: quizDrop.items,
          title: quizDrop.title,
          dailyStepId: 'step_3_battle',
        });
      }

      submitMatchResult({
        mode: 'pokemon_scale',
        matchId: `pokequiz-${seed}-${Date.now()}`,
        isCpu: false,
        isOneDevice: mode !== 'party',
        didWin: finalCorrect >= Math.ceil(roundsPlayed * 0.5),
        isDraw: false,
        mysterySolved: finalCorrect > 0,
      });
    },
    [mode, partyRoom?.id, user?.id, seed, isRegistered, submitMatchResult, grantCrossModeReward]
  );

  const handleAnswer = useCallback(
    (optionId, timedOut = false) => {
      if (!currentRound || roundOutcome) return;
      const elapsedMs = Date.now() - roundStartedAtRef.current;
      const isCorrect = !timedOut && Number(optionId) === Number(currentRound.target.id);
      const earned = isCorrect
        ? calculateQuizRoundPoints({
            elapsedMs,
            hintsUsed: hintsRevealed,
            streakBefore: streak,
            maxRoundMs: ROUND_TIME_MS,
          })
        : 0;

      const nextScore = score + earned;
      const nextCorrect = correctCount + (isCorrect ? 1 : 0);
      const nextStreak = isCorrect ? streak + 1 : 0;
      const nextBestStreak = Math.max(bestStreak, nextStreak);
      const nextLives = mode === 'endless' && !isCorrect ? Math.max(0, lives - 1) : lives;

      setSelectedOptionId(optionId);
      setRoundOutcome({ correct: isCorrect, points: earned, timedOut });
      playSound(isCorrect ? (nextStreak >= 5 ? 'grid.rare' : 'grid.correct') : 'grid.incorrect', {
        forceGesture: !timedOut,
      });
      setScore(nextScore);
      setCorrectCount(nextCorrect);
      setStreak(nextStreak);
      setBestStreak(nextBestStreak);
      setLives(nextLives);

      if (mode === 'party' && partyRoom?.id) {
        submitPokequizProgress({
          roomId: partyRoom.id,
          score: nextScore,
          correctCount: nextCorrect,
          bestStreak: nextBestStreak,
          currentRound: roundIdx + 1,
          finished: false,
        }).catch(() => {});
      }

      const isFinalRound =
        (mode === 'endless' && nextLives <= 0) || roundIdx + 1 >= deck.length;

      window.setTimeout(() => {
        if (isFinalRound) {
          finishQuizRun({
            finalScore: nextScore,
            finalCorrect: nextCorrect,
            finalBestStreak: nextBestStreak,
            roundsPlayed: roundIdx + 1,
          });
        } else {
          setRoundIdx((i) => i + 1);
          setHintsRevealed(0);
          setSelectedOptionId(null);
          setRoundOutcome(null);
          setRemainingMs(ROUND_TIME_MS);
          roundStartedAtRef.current = Date.now();
        }
      }, 1350);
    },
    [
      currentRound,
      roundOutcome,
      hintsRevealed,
      streak,
      score,
      correctCount,
      bestStreak,
      mode,
      lives,
      partyRoom?.id,
      roundIdx,
      deck.length,
      finishQuizRun,
    ]
  );

  // Countdown timer per round
  useEffect(() => {
    if (phase !== 'playing' || roundOutcome || !currentRound) return undefined;
    const tick = window.setInterval(() => {
      const left = Math.max(0, ROUND_TIME_MS - (Date.now() - roundStartedAtRef.current));
      setRemainingMs(left);
      if (left <= 0) {
        window.clearInterval(tick);
        handleAnswer(null, true);
      }
    }, 100);
    return () => window.clearInterval(tick);
  }, [phase, roundOutcome, currentRound, handleAnswer]);

  // Keyboard shortcuts 1–4 for quick arcade play
  useEffect(() => {
    if (phase !== 'playing' || roundOutcome || !currentRound) return undefined;
    const onKey = (e) => {
      if (['INPUT', 'TEXTAREA'].includes(e.target?.tagName)) return;
      const idx = Number(e.key) - 1;
      if (idx >= 0 && idx < currentRound.options.length) {
        handleAnswer(currentRound.options[idx].id, false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, roundOutcome, currentRound, handleAnswer]);

  const handleHostParty = async () => {
    if (!isRegistered) {
      setError('Sign in with a registered Trainer account to host a 2–4P PokéQuiz Party Room.');
      return;
    }
    setPartyBusy(true);
    setError(null);
    try {
      const created = await createPokequizRoom({ roundCount: 10, maxPlayers: 4 });
      setPartyRoom(created);
      if (created?.id) onNavigate?.('pokequiz', created.id, { replace: true });
      setPhase('lobby');
    } catch (err) {
      setError(err.message);
    } finally {
      setPartyBusy(false);
    }
  };

  const handleJoinParty = async (e) => {
    e.preventDefault();
    if (!isRegistered) {
      setError('Sign in with a registered Trainer account to join a PokéQuiz Party Room.');
      return;
    }
    if (!joinCode.trim()) return;
    setPartyBusy(true);
    setError(null);
    try {
      const joined = await joinPokequizRoom(joinCode.trim());
      setPartyRoom(joined);
      if (joined?.id) onNavigate?.('pokequiz', joined.id, { replace: true });
      setPhase('lobby');
    } catch (err) {
      setError(err.message);
    } finally {
      setPartyBusy(false);
    }
  };

  const handleStartParty = async () => {
    if (!partyRoom?.id) return;
    setPartyBusy(true);
    setError(null);
    try {
      const started = await startPokequizRoom(partyRoom.id);
      setPartyRoom(started);
      await launchPlayWithSeed({
        nextMode: 'party',
        nextSeed: started.seed,
        totalRounds: started.round_count || 10,
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setPartyBusy(false);
    }
  };

  // Progressive silhouette zoom: starts close (1.55x), zooms out per revealed clue, reveals full colour on answer
  const silhouetteScale = useMemo(() => {
    if (roundOutcome) return 1;
    if (hintsRevealed === 0) return 1.52;
    if (hintsRevealed === 1) return 1.3;
    if (hintsRevealed === 2) return 1.12;
    return 1.0;
  }, [roundOutcome, hintsRevealed]);

  return (
    <main className="relative isolate min-h-dvh w-full flex-1 min-w-0 bg-transparent text-white overflow-x-clip flex flex-col">
      <PokeQuizBackdrop />
      <div className={`relative z-10 flex-1 w-full max-w-[1600px] mx-auto px-3 sm:px-6 lg:px-8 pt-2 md:pt-4 pb-5 flex flex-col ${phase === 'playing' ? 'justify-start md:justify-between' : 'justify-between'} gap-3 md:gap-5`}>
        {/* Header & Glowing Frosted-Glass Stats Bar (Hidden on mobile during live quiz so all 4 choices fit on screen!) */}
        <header className={`${phase === 'playing' ? 'hidden md:flex' : 'flex'} flex-col lg:flex-row lg:items-start justify-between gap-3 md:gap-4`}>
          <div className="space-y-2 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <div className="hidden md:inline-flex items-center gap-2 rounded-full bg-[#0d1422]/65 backdrop-blur-md border border-white/15 px-2 py-1 shadow-[0_8px_24px_rgba(0,0,0,0.35)]">
                <BackButton
                  fallbackRoute="home"
                  onNavigate={onNavigate}
                  className="!rounded-full !border-white/15 !bg-white/5 !py-1 !px-3"
                />
                <span className="text-slate-500 text-xs font-bold">/</span>
                <span className="text-[11px] font-black uppercase tracking-[0.16em] text-sky-300 pr-2.5">
                  ARCADE PARTY MODE
                </span>
              </div>
              <HowItWorksButton modeId="pokequiz" onNavigate={onNavigate} />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-display text-2xl sm:text-3xl lg:text-[34px] font-black uppercase tracking-tight leading-none bg-gradient-to-r from-amber-200 via-amber-300 to-yellow-400 bg-clip-text text-transparent drop-shadow-[0_0_22px_rgba(251,191,36,0.3)]">
                POKÉQUIZ — WHO&apos;S THAT POKÉMON?
              </h1>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0d1422]/70 backdrop-blur-md border border-amber-400/50 shadow-[0_0_16px_rgba(251,191,36,0.2)]">
                <Trophy className="w-3.5 h-3.5 text-amber-300" />
                <span className="text-[9px] font-black uppercase tracking-widest text-amber-200">
                  ARCADE
                </span>
              </span>
            </div>

            <p className="text-xs sm:text-sm text-slate-200/90 leading-relaxed">
              Identify zoomed Pokémon silhouettes before the timer runs out. Reveal progressive clues if stuck, stack streak multipliers, or race up to 4 friends live!
            </p>
          </div>

          {/* Right: 3 Frosted-Glass Stat Chips + Trainer Handle */}
          <div className="flex flex-wrap items-center gap-2.5 shrink-0 lg:pt-1">
            <div className="rounded-xl bg-[#0d1422]/65 backdrop-blur-md border border-amber-400/50 px-3.5 py-2 text-center shadow-[0_8px_24px_rgba(0,0,0,0.35)] min-w-[92px]">
              <div className="text-[9px] font-black uppercase tracking-wider text-amber-200/85 flex items-center justify-center gap-1">
                <Trophy className="w-3 h-3 text-amber-300" />
                <span>BEST SCORE</span>
              </div>
              <div className="font-mono-num text-lg sm:text-xl font-black text-amber-300 mt-0.5 leading-tight">
                {Number(personalBest.bestScore || 0).toLocaleString()}
              </div>
            </div>

            <div className="rounded-xl bg-[#0d1422]/65 backdrop-blur-md border border-orange-400/50 px-3.5 py-2 text-center shadow-[0_8px_24px_rgba(0,0,0,0.35)] min-w-[92px]">
              <div className="text-[9px] font-black uppercase tracking-wider text-orange-200/85">
                BEST STREAK
              </div>
              <div className="font-mono-num text-lg sm:text-xl font-black text-orange-300 mt-0.5 leading-tight inline-flex items-center justify-center gap-1">
                <span>{Number(personalBest.bestStreak || 0)}</span>
                <Flame className="w-4 h-4 fill-orange-400 text-orange-400" />
              </div>
            </div>

            <div className="rounded-xl bg-[#0d1422]/65 backdrop-blur-md border border-emerald-400/50 px-3.5 py-2 text-center shadow-[0_8px_24px_rgba(0,0,0,0.35)] min-w-[84px]">
              <div className="text-[9px] font-black uppercase tracking-wider text-emerald-200/85">
                SOLVED
              </div>
              <div className="font-mono-num text-lg sm:text-xl font-black text-emerald-300 mt-0.5 leading-tight inline-flex items-center justify-center gap-1">
                <span>{Number(personalBest.totalCorrect || 0)}</span>
                <Check className="w-4 h-4 text-emerald-300 stroke-[3]" />
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigate?.('profile')}
              className="hidden sm:flex flex-col items-start px-3.5 py-2 rounded-xl bg-[#0d1422]/65 backdrop-blur-md border border-white/15 hover:border-amber-400/45 text-left transition-colors cursor-pointer"
            >
              <span className="text-xs font-bold text-white">
                @{trainerHandle} (Lv. {trainerLevel})
              </span>
              <span className="text-[10px] font-semibold text-emerald-300 inline-flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                Anti-Repeat: {recentIdsCount} tracked
              </span>
            </button>
          </div>
        </header>

        {error && (
          <div
            role="alert"
            className="rounded-xl bg-rose-950/65 backdrop-blur-md border border-rose-500/50 px-4 py-3 text-xs text-rose-200"
          >
            {error}
          </div>
        )}

        {/* 1. HUB SCREEN — POKÉMON POOL & REGION FILTER BAR + 3 DISTINCT FROSTED GLASS MODE CARDS */}
        {phase === 'hub' && (
          <div className="space-y-5 pl-dock-clearance">
            {/* FROSTED GLASS POKÉMON POOL & REGION FILTER BAR */}
            <section
              aria-label="Pokémon Pool and Region Filter"
              data-testid="pokequiz-pool-filter-bar"
              className="rounded-2xl bg-[#0d1422]/60 backdrop-blur-md border border-white/15 px-4 sm:px-5 py-3.5 shadow-[0_8px_32px_rgba(0,0,0,0.45)] space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.14em] text-amber-300">
                  <Star className="w-3.5 h-3.5 fill-amber-300 text-amber-300" />
                  <span>POKÉMON POOL &amp; REGION FILTER</span>
                </div>
                <div className="text-xs font-mono-num font-bold text-slate-200">
                  <span className="text-amber-300 font-black">
                    {activePool.length.toLocaleString()}
                  </span>{' '}
                  Species in Pool • No Repeat Streak
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* All Pokémon */}
                <button
                  type="button"
                  onClick={() => setPoolFilter((f) => ({ ...f, preset: 'all' }))}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                    poolFilter.preset === 'all'
                      ? 'bg-amber-400/20 border-amber-400/85 text-amber-200 shadow-[0_0_16px_rgba(251,191,36,0.22)]'
                      : 'bg-white/5 border-white/15 text-slate-200 hover:border-white/30'
                  }`}
                >
                  {poolFilter.preset === 'all' && <Check className="w-3.5 h-3.5 text-amber-300" />}
                  <span>
                    All Pokémon ({fullCatalog.length > 0 ? `${fullCatalog.length.toLocaleString()}+` : '1,025+'})
                  </span>
                </button>

                {/* Regions Dropdown Pill */}
                <div
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border transition-all ${
                    poolFilter.preset === 'region'
                      ? 'bg-amber-400/20 border-amber-400/85 text-amber-200'
                      : 'bg-white/5 border-white/15 text-slate-200 hover:border-white/30'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setPoolFilter((f) => ({ ...f, preset: 'region' }))}
                    className="cursor-pointer"
                  >
                    Regions:
                  </button>
                  <select
                    aria-label="Filter PokéQuiz by Region"
                    value={poolFilter.regionId}
                    onChange={(e) =>
                      setPoolFilter((f) => ({
                        ...f,
                        preset: 'region',
                        regionId: e.target.value,
                      }))
                    }
                    className="bg-transparent text-xs font-extrabold text-amber-200 outline-none cursor-pointer"
                  >
                    {QUIZ_REGIONS.map((r) => (
                      <option key={r.id} value={r.id} className="bg-[#0d1422] text-white">
                        {r.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Generations Dropdown Pill */}
                <div
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border transition-all ${
                    poolFilter.preset === 'generation'
                      ? 'bg-amber-400/20 border-amber-400/85 text-amber-200'
                      : 'bg-white/5 border-white/15 text-slate-200 hover:border-white/30'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setPoolFilter((f) => ({ ...f, preset: 'generation' }))}
                    className="cursor-pointer"
                  >
                    Generations:
                  </button>
                  <select
                    aria-label="Filter PokéQuiz by Generation"
                    value={poolFilter.generationId}
                    onChange={(e) =>
                      setPoolFilter((f) => ({
                        ...f,
                        preset: 'generation',
                        generationId: Number(e.target.value),
                      }))
                    }
                    className="bg-transparent text-xs font-extrabold text-amber-200 outline-none cursor-pointer"
                  >
                    {QUIZ_GENERATIONS.map((g) => (
                      <option key={g.id} value={g.id} className="bg-[#0d1422] text-white">
                        {g.roman}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Legendary */}
                <button
                  type="button"
                  onClick={() => setPoolFilter((f) => ({ ...f, preset: 'legendary' }))}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                    poolFilter.preset === 'legendary'
                      ? 'bg-amber-400/20 border-amber-400/85 text-amber-200 shadow-[0_0_16px_rgba(251,191,36,0.22)]'
                      : 'bg-white/5 border-white/15 text-slate-200 hover:border-white/30'
                  }`}
                >
                  <Star className="w-3 h-3 text-amber-300" />
                  <span>Legendary</span>
                </button>

                {/* Mythical */}
                <button
                  type="button"
                  onClick={() => setPoolFilter((f) => ({ ...f, preset: 'mythical' }))}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                    poolFilter.preset === 'mythical'
                      ? 'bg-violet-500/25 border-violet-400/85 text-violet-100 shadow-[0_0_16px_rgba(168,85,247,0.25)]'
                      : 'bg-white/5 border-white/15 text-slate-200 hover:border-white/30'
                  }`}
                >
                  <Sparkles className="w-3 h-3 text-violet-300" />
                  <span>Mythical</span>
                </button>

                {/* Powerful (BST 600+) */}
                <button
                  type="button"
                  onClick={() => setPoolFilter((f) => ({ ...f, preset: 'powerful' }))}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                    poolFilter.preset === 'powerful'
                      ? 'bg-sky-500/25 border-sky-400/85 text-sky-100 shadow-[0_0_16px_rgba(56,189,248,0.25)]'
                      : 'bg-white/5 border-white/15 text-slate-200 hover:border-white/30'
                  }`}
                >
                  <Zap className="w-3 h-3 text-amber-300" />
                  <span>Powerful (BST 600+)</span>
                </button>
              </div>
            </section>

            {/* 3 DISTINCT FROSTED GLASS MODE CARDS */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
              {/* Card 1 — Silhouette Blitz (Amber) */}
              <section
                onClick={() => setSelectedHubMode('blitz')}
                data-testid="pokequiz-card-blitz"
                data-selected={selectedHubMode === 'blitz' ? 'true' : 'false'}
                className={`group rounded-2xl bg-[#0d1422]/60 backdrop-blur-md border shadow-[0_8px_32px_rgba(0,0,0,0.45)] overflow-hidden flex flex-col justify-between transition-all duration-300 hover:-translate-y-1 cursor-pointer ${
                  selectedHubMode === 'blitz'
                    ? 'border-amber-400 ring-2 ring-amber-400/35 shadow-[0_0_28px_rgba(251,191,36,0.22)]'
                    : 'border-white/15 hover:border-amber-400/75'
                }`}
              >
                <div>
                  {/* Distinct Visual Banner — Fiery Golden Silhouette & 15s Stopwatch */}
                  <div className="relative aspect-video w-full overflow-hidden bg-amber-950/35">
                    <img
                      src="/images/pokequiz-blitz-banner.jpg"
                      alt="Silhouette Blitz — Golden Pikachu silhouette with 15 second stopwatch"
                      className="w-full h-full object-cover object-center transition-transform duration-500 group-hover:scale-[1.03]"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[#0d1422]/85 to-transparent"
                    />
                  </div>

                  {/* Body */}
                  <div className="px-5 pt-3 pb-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-display text-2xl font-black text-white tracking-tight">
                        Silhouette Blitz
                      </h2>
                      {selectedHubMode === 'blitz' && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-400/70 text-[10px] font-black uppercase tracking-wider text-amber-200">
                          <Check className="w-3 h-3" /> Active
                        </span>
                      )}
                    </div>
                    <p className="text-xs sm:text-[13px] text-slate-200/90 leading-relaxed">
                      10 rapid-fire silhouette rounds with 15 seconds per Pokémon. Faster answers and fewer hints maximize your speed score and streak multiplier.
                    </p>

                    <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/12 border border-amber-400/35 text-[11px] font-bold text-amber-200">
                      <span>Rewards: up to +150</span>
                      <Coins className="w-3.5 h-3.5 text-amber-300" />
                      <span className="text-amber-400/60">•</span>
                      <span className="text-amber-300 font-extrabold">+50 XP</span>
                    </div>
                  </div>
                </div>

                <div className="px-5 pb-4 pt-1">
                  <div
                    className={`w-full py-2.5 px-3 rounded-xl border text-center text-[11px] font-extrabold uppercase tracking-wider transition-colors ${
                      selectedHubMode === 'blitz'
                        ? 'bg-amber-400/15 border-amber-400/55 text-amber-200'
                        : 'bg-white/5 border-white/10 text-slate-300'
                    }`}
                  >
                    {selectedHubMode === 'blitz'
                      ? 'Selected · Launch from Bottom Dock'
                      : 'Click to Select 10-Round Blitz'}
                  </div>
                </div>
              </section>

              {/* Card 2 — Endless Streak (Emerald Aurora) */}
              <section
                onClick={() => setSelectedHubMode('endless')}
                data-testid="pokequiz-card-endless"
                data-selected={selectedHubMode === 'endless' ? 'true' : 'false'}
                className={`group rounded-2xl bg-[#0d1422]/60 backdrop-blur-md border shadow-[0_8px_32px_rgba(0,0,0,0.45)] overflow-hidden flex flex-col justify-between transition-all duration-300 hover:-translate-y-1 cursor-pointer ${
                  selectedHubMode === 'endless'
                    ? 'border-emerald-400 ring-2 ring-emerald-400/35 shadow-[0_0_28px_rgba(16,185,129,0.22)]'
                    : 'border-white/15 hover:border-emerald-400/75'
                }`}
              >
                <div>
                  {/* Distinct Visual Banner — Aurora Survival with 3 Hearts */}
                  <div className="relative aspect-video w-full overflow-hidden bg-emerald-950/35">
                    <img
                      src="/images/pokequiz-endless-banner.jpg"
                      alt="Endless Streak — Glowing Mewtwo silhouette with 3 hearts"
                      className="w-full h-full object-cover object-center transition-transform duration-500 group-hover:scale-[1.03]"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[#0d1422]/85 to-transparent"
                    />
                  </div>

                  {/* Body */}
                  <div className="px-5 pt-3 pb-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-display text-2xl font-black text-white tracking-tight">
                        Endless Streak
                      </h2>
                      {selectedHubMode === 'endless' && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-400/20 border border-emerald-400/70 text-[10px] font-black uppercase tracking-wider text-emerald-200">
                          <Check className="w-3 h-3" /> Active
                        </span>
                      )}
                    </div>
                    <p className="text-xs sm:text-[13px] text-slate-200/90 leading-relaxed">
                      Survive as many silhouettes as possible with 3 hearts. Push your streak past 10 to unlock the Silhouette Savant achievement!
                    </p>

                    <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/12 border border-emerald-400/35 text-[11px] font-bold text-emerald-200">
                      <span>Bonus: +10</span>
                      <Coins className="w-3.5 h-3.5 text-amber-300" />
                      <span>per streak level</span>
                    </div>
                  </div>
                </div>

                <div className="px-5 pb-4 pt-1">
                  <div
                    className={`w-full py-2.5 px-3 rounded-xl border text-center text-[11px] font-extrabold uppercase tracking-wider transition-colors ${
                      selectedHubMode === 'endless'
                        ? 'bg-emerald-400/15 border-emerald-400/55 text-emerald-200'
                        : 'bg-white/5 border-white/10 text-slate-300'
                    }`}
                  >
                    {selectedHubMode === 'endless'
                      ? 'Selected · Launch from Bottom Dock'
                      : 'Click to Select Endless Streak'}
                  </div>
                </div>
              </section>

              {/* Card 3 — Live Speed Party (Royal Blue / Violet) */}
              <section className="group rounded-2xl bg-[#0d1422]/60 backdrop-blur-md border border-white/15 hover:border-blue-400/75 shadow-[0_8px_32px_rgba(0,0,0,0.45)] overflow-hidden flex flex-col justify-between transition-all duration-300 hover:-translate-y-1">
                <div>
                  {/* Distinct Visual Banner — Live Multiplayer Arena Stage */}
                  <div className="relative aspect-video w-full overflow-hidden bg-indigo-950/35">
                    <img
                      src="/images/pokequiz-party-banner.jpg"
                      alt="Live Speed Party — 4-player arena showdown with Charizard, Pikachu, Gengar, and Lucario"
                      className="w-full h-full object-cover object-center transition-transform duration-500 group-hover:scale-[1.03]"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[#0d1422]/85 to-transparent"
                    />
                  </div>

                  {/* Body */}
                  <div className="px-5 pt-3 pb-4 space-y-3">
                    <h2 className="font-display text-2xl font-black text-white tracking-tight">
                      Live Speed Party
                    </h2>
                    <p className="text-xs sm:text-[13px] text-slate-200/90 leading-relaxed">
                      Host or join a 2–4 player room with an invite code. Every player races the exact same seeded 10-round deck with live Realtime standings!
                    </p>
                  </div>
                </div>

                <div className="px-5 pb-5 pt-1 space-y-2.5">
                  <button
                    type="button"
                    disabled={partyBusy}
                    onClick={handleHostParty}
                    className="w-full py-3 rounded-xl bg-gradient-to-r from-blue-500 via-blue-600 to-indigo-600 hover:brightness-110 text-white text-xs sm:text-[13px] font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-[0_0_24px_rgba(59,130,246,0.4)] transition-all cursor-pointer disabled:opacity-50"
                  >
                    <Users className="w-4 h-4" />
                    <span>{partyBusy ? 'CREATING ROOM...' : 'HOST PARTY ROOM'}</span>
                  </button>
                  <form onSubmit={handleJoinParty} className="flex gap-2">
                    <input
                      type="text"
                      value={joinCode}
                      onChange={(e) => setJoinCode(e.target.value)}
                      placeholder="ENTER ROOM CODE (QUIZ-...)"
                      className="flex-1 min-w-0 px-3 py-2.5 rounded-xl bg-[#070d1a]/75 border border-white/15 text-xs text-white placeholder-slate-400 uppercase outline-none focus:border-blue-400"
                    />
                    <button
                      type="submit"
                      disabled={partyBusy || !joinCode.trim()}
                      className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-black whitespace-nowrap cursor-pointer disabled:opacity-45"
                    >
                      Join Room
                    </button>
                  </form>
                </div>
              </section>
            </div>

            {/* Bottom Daily Special Ticker + Community Dock */}
            <footer className="rounded-2xl bg-[#0d1422]/65 backdrop-blur-md border border-white/15 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shadow-[0_8px_28px_rgba(0,0,0,0.4)]">
              <div className="inline-flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-extrabold text-amber-300">
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  <span>Daily Special:</span>
                </span>
                <span className="text-slate-200 font-semibold">
                  Earn 1.5x Coins in Silhouette Blitz today!
                </span>
                <span className="text-slate-500">•</span>
                <button
                  type="button"
                  onClick={handleOpenLeaderboard}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-amber-400/15 border border-white/15 hover:border-amber-400/55 text-xs font-bold text-amber-200 transition-colors cursor-pointer"
                >
                  <Trophy className="w-3.5 h-3.5 text-amber-300" />
                  <span>Global Leaderboard</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate?.('community')}
                  className="px-5 min-h-[44px] rounded-xl bg-cyan-500/15 border border-cyan-400/45 text-cyan-200 hover:bg-cyan-500/25 text-xs font-bold uppercase tracking-wider shadow-[0_0_16px_rgba(34,211,238,0.18)] inline-flex items-center gap-2 cursor-pointer transition-colors"
                >
                  <Users className="w-4 h-4 text-cyan-300" />
                  FRIENDS HUB
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate?.('profile')}
                  className="px-5 min-h-[44px] rounded-xl bg-[#0d1422]/70 backdrop-blur-md border border-amber-400/40 text-amber-300 hover:bg-amber-400/15 text-xs font-bold uppercase tracking-wider inline-flex items-center gap-2 cursor-pointer transition-colors"
                >
                  <Settings className="w-4 h-4 text-amber-300" />
                  SETTINGS
                </button>
              </div>
            </footer>

            <PrimaryActionDock
              dockTestId="pokequiz-start-quiz-dock"
              testId="pokequiz-dock-start-quiz-btn"
              variant={selectedHubMode === 'endless' ? 'emerald' : 'amber'}
              disabled={loadingDeck}
              loading={loadingDeck}
              loadingLabel="BUILDING QUIZ DECK..."
              label={
                selectedHubMode === 'endless'
                  ? 'START QUIZ · ENDLESS STREAK'
                  : 'START QUIZ · 10-ROUND BLITZ'
              }
              sublabel={
                selectedHubMode === 'endless'
                  ? '3-Heart Survival Mode • +10 Coins per streak level'
                  : 'Rapid-fire Silhouette Blitz • Up to +150 Coins & +50 XP'
              }
              icon={
                selectedHubMode === 'endless' ? (
                  <Zap className="w-4 h-4" />
                ) : (
                  <Play className="w-4 h-4 fill-current" />
                )
              }
              onClick={() =>
                launchPlayWithSeed(
                  selectedHubMode === 'endless'
                    ? {
                        nextMode: 'endless',
                        nextSeed: createPokequizSeed('endless'),
                        totalRounds: 60,
                      }
                    : {
                        nextMode: 'blitz',
                        nextSeed: createPokequizSeed('blitz'),
                        totalRounds: 10,
                      }
                )
              }
              secondaryActions={
                <button
                  type="button"
                  disabled={loadingDeck}
                  onClick={() =>
                    setSelectedHubMode((m) => (m === 'blitz' ? 'endless' : 'blitz'))
                  }
                  className="min-h-[46px] px-4 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-emerald-200 text-xs font-extrabold uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Zap className="w-3.5 h-3.5" />
                  {selectedHubMode === 'blitz' ? 'Switch: Endless' : 'Switch: Blitz'}
                </button>
              }
            />
            <div className="h-24" aria-hidden="true" />
          </div>
        )}

        {/* 2. ONLINE PARTY LOBBY */}
        {phase === 'lobby' && partyRoom && (
          <section className="rounded-2xl bg-[#0d1422]/65 backdrop-blur-md border border-white/15 p-6 max-w-2xl mx-auto space-y-5 shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-[10px] font-black uppercase tracking-widest text-[#20E6F0]">
                  PokéQuiz Party Lobby · {partyPlayers.length}/{partyRoom.max_players} Players
                </div>
                <h2 className="text-2xl font-black text-white flex items-center gap-2 mt-0.5">
                  <span>Room #{partyRoom.invite_code}</span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(partyRoom.invite_code).catch(() => {});
                      setCopiedCode(true);
                      setTimeout(() => setCopiedCode(false), 1800);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-[11px] font-bold text-cyan-200 cursor-pointer"
                  >
                    {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedCode ? 'Copied' : 'Copy Code'}
                  </button>
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPartyRoom(null);
                  setPartyPlayers([]);
                  setPhase('hub');
                }}
                className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-xs text-slate-200 cursor-pointer"
              >
                Leave Lobby
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {partyPlayers.map((p) => (
                <div
                  key={p.player_id}
                  className="rounded-xl bg-white/[0.04] backdrop-blur-sm border border-white/15 p-3 flex items-center gap-3"
                >
                  <img
                    src={p.avatarUrl}
                    alt={p.display_name}
                    className="w-10 h-10 rounded-full object-cover border border-[#20E6F0]/50"
                  />
                  <div>
                    <div className="text-xs font-black text-white">{p.display_name}</div>
                    <div className="text-[10px] text-emerald-400 font-bold">
                      {p.player_id === partyRoom.host_id ? 'Host · Ready' : 'Challenger · Ready'}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {partyRoom.host_id === user?.id ? (
              <button
                type="button"
                disabled={partyBusy}
                onClick={handleStartParty}
                className="w-full py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black uppercase tracking-wider cursor-pointer disabled:opacity-50"
              >
                Start {partyRoom.round_count}-Round Speed Party!
              </button>
            ) : (
              <div className="text-center text-xs text-cyan-200 py-2">
                Waiting for host to start the quiz…
              </div>
            )}
          </section>
        )}

        {/* 3. LIVE SILHOUETTE STAGE */}
        {phase === 'playing' && currentRound && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 md:gap-5 items-start">
            <section
              data-testid="pokequiz-stage"
              className={`${
                mode === 'party' ? 'lg:col-span-8' : 'lg:col-span-12 max-w-3xl mx-auto w-full'
              } rounded-2xl sm:rounded-3xl bg-[#0d1422]/72 backdrop-blur-md border border-white/15 p-3.5 sm:p-6 space-y-3 sm:space-y-5 shadow-[0_8px_32px_rgba(0,0,0,0.45)]`}
            >
              {/* Top HUD */}
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2.5">
                  <span className="px-3 py-1 rounded-full bg-[#20E6F0]/15 border border-[#20E6F0]/45 font-black text-[#20E6F0]">
                    Round {currentRound.roundNumber} / {deck.length}
                  </span>
                  {streak > 0 && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-400/15 border border-amber-400/45 font-black text-amber-300">
                      <Flame className="w-3.5 h-3.5" /> {streak}x Streak
                    </span>
                  )}
                  {mode === 'endless' && (
                    <span className="inline-flex items-center gap-1 text-rose-400">
                      {Array.from({ length: 3 }).map((_, idx) => (
                        <Heart
                          key={idx}
                          className={`w-4 h-4 ${idx < lives ? 'fill-rose-400 text-rose-400' : 'text-slate-700'}`}
                        />
                      ))}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  <span className="inline-flex items-center gap-1 font-mono font-black text-slate-200">
                    <Clock className="w-3.5 h-3.5 text-[#20E6F0]" />
                    {(remainingMs / 1000).toFixed(1)}s
                  </span>
                  <span className="px-3 py-1 rounded-full bg-amber-400/15 border border-amber-400/45 font-black text-amber-300">
                    {score.toLocaleString()} PTS
                  </span>
                </div>
              </div>

              {/* Timer progress bar */}
              <div className="h-2 rounded-full bg-slate-900 overflow-hidden">
                <div
                  className={`h-full transition-all duration-100 ${
                    remainingMs > 5000 ? 'bg-[#20E6F0]' : 'bg-rose-500'
                  }`}
                  style={{ width: `${Math.round((remainingMs / ROUND_TIME_MS) * 100)}%` }}
                />
              </div>

              {/* Silhouette Viewport */}
              <div className="relative h-48 sm:h-64 rounded-2xl bg-[radial-gradient(circle_at_center,rgba(32,230,240,0.22),rgba(13,20,34,0.72)_72%)] border border-white/15 overflow-hidden flex items-center justify-center">
                <img
                  src={currentRound.target.artworkUrl}
                  alt={roundOutcome ? currentRound.target.displayName : 'Mystery Pokémon silhouette'}
                  draggable={false}
                  className="w-40 h-40 sm:w-56 sm:h-56 object-contain select-none transition-all duration-500"
                  style={{
                    transform: `scale(${silhouetteScale})`,
                    transformOrigin: `${currentRound.zoomOrigin.x}% ${currentRound.zoomOrigin.y}%`,
                    filter: roundOutcome
                      ? 'brightness(1) drop-shadow(0 12px 28px rgba(32,230,240,0.45))'
                      : 'brightness(0) contrast(1.25) drop-shadow(0 0 20px rgba(32,230,240,0.5))',
                  }}
                />

                {roundOutcome && (
                  <div
                    className={`absolute bottom-3 inset-x-4 rounded-xl px-4 py-2 text-center text-xs font-black uppercase tracking-wider border backdrop-blur-md ${
                      roundOutcome.correct
                        ? 'bg-emerald-950/85 border-emerald-400/60 text-emerald-200'
                        : 'bg-rose-950/85 border-rose-400/60 text-rose-200'
                    }`}
                  >
                    {roundOutcome.correct
                      ? `Correct! It's ${currentRound.target.displayName}! (+${roundOutcome.points} PTS)`
                      : roundOutcome.timedOut
                        ? `Time's Up! It was ${currentRound.target.displayName}.`
                        : `Missed! It was ${currentRound.target.displayName}.`}
                  </div>
                )}
              </div>

              {/* Progressive Hints Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  {currentRound.hints.slice(0, hintsRevealed).map((hint, idx) => (
                    <span
                      key={idx}
                      className="px-2.5 py-1 rounded-lg bg-violet-500/15 border border-violet-400/40 text-[11px] font-bold text-violet-200"
                    >
                      {hint}
                    </span>
                  ))}
                  {hintsRevealed === 0 && (
                    <span className="text-[11px] text-slate-400">
                      Zoomed silhouette active — reveal a clue to zoom out (-150 pts/clue).
                    </span>
                  )}
                </div>

                {!roundOutcome && hintsRevealed < currentRound.hints.length && (
                  <button
                    type="button"
                    onClick={() => setHintsRevealed((h) => Math.min(3, h + 1))}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-violet-400/45 text-[11px] font-bold text-violet-200 cursor-pointer shrink-0"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Zoom Out + Clue ({hintsRevealed}/3)
                  </button>
                )}
              </div>

              {/* 4 Choice Buttons (Always 2x2 grid so all 4 choices fit cleanly above bottom nav) */}
              <div className="grid grid-cols-2 gap-2 sm:gap-3">
                {currentRound.options.map((opt, idx) => {
                  const isTarget = opt.id === currentRound.target.id;
                  const isPicked = opt.id === selectedOptionId;
                  let btnStyle =
                    'bg-[#070d1a]/65 hover:bg-[#132038]/80 border-white/15 hover:border-cyan-400/70 text-white backdrop-blur-sm';
                  if (roundOutcome) {
                    if (isTarget) {
                      btnStyle = 'bg-emerald-500/20 border-emerald-400 text-emerald-200';
                    } else if (isPicked && !isTarget) {
                      btnStyle = 'bg-rose-500/20 border-rose-400 text-rose-200';
                    } else {
                      btnStyle = 'bg-slate-950/60 border-slate-800 text-slate-500';
                    }
                  }
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={Boolean(roundOutcome)}
                      onClick={() => handleAnswer(opt.id, false)}
                      className={`rounded-xl border px-3 py-3 sm:px-4 sm:py-3.5 text-left flex items-center justify-between gap-1.5 sm:gap-2 font-black text-xs sm:text-sm transition-all cursor-pointer disabled:cursor-default min-w-0 ${btnStyle}`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span className="w-5 h-5 sm:w-6 sm:h-6 shrink-0 rounded-md bg-slate-900/90 border border-slate-700 text-[10px] sm:text-[11px] font-mono flex items-center justify-center text-slate-300">
                          {idx + 1}
                        </span>
                        <span className="truncate">{opt.displayName}</span>
                      </span>
                      {roundOutcome && isTarget && <Check className="w-4 h-4 text-emerald-400 shrink-0" />}
                      {roundOutcome && isPicked && !isTarget && <X className="w-4 h-4 text-rose-400 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Live Party Scoreboard */}
            {mode === 'party' && (
              <aside className="lg:col-span-4 rounded-2xl bg-[#0d1422]/65 backdrop-blur-md border border-white/15 p-4 space-y-3 shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
                <div className="flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-amber-400" />
                  <h2 className="text-xs font-black uppercase tracking-widest text-white">
                    Live Party Standings
                  </h2>
                </div>
                <div className="space-y-2">
                  {partyPlayers.map((p, idx) => (
                    <div
                      key={p.player_id}
                      className="rounded-xl bg-white/[0.04] backdrop-blur-sm border border-white/15 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-black text-amber-300">#{idx + 1}</span>
                        <img
                          src={p.avatarUrl}
                          alt={p.display_name}
                          className="w-7 h-7 rounded-full object-cover"
                        />
                        <div className="min-w-0">
                          <div className="font-bold text-white truncate">{p.display_name}</div>
                          <div className="text-[10px] text-slate-400">
                            {p.finished ? 'Finished' : `Round ${p.current_round}/${deck.length}`}
                          </div>
                        </div>
                      </div>
                      <span className="font-black text-[#20E6F0] shrink-0">
                        {Number(p.score || 0).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              </aside>
            )}
          </div>
        )}

        {/* 4. RESULTS SCREEN */}
        {phase === 'results' && (
          <section className="rounded-3xl bg-[#0d1422]/65 backdrop-blur-md border border-amber-400/50 shadow-[0_8px_32px_rgba(0,0,0,0.45)] p-8 max-w-2xl mx-auto text-center space-y-5">
            <div className="w-16 h-16 rounded-2xl bg-amber-400/20 border border-amber-400/60 text-amber-300 mx-auto flex items-center justify-center">
              <Crown className="w-8 h-8" />
            </div>
            <div className="space-y-1">
              <div className="text-[11px] font-black uppercase tracking-widest text-[#20E6F0]">
                PokéQuiz Complete
              </div>
              <h2 className="text-3xl font-black text-white">
                {score.toLocaleString()} Points
              </h2>
              <p className="text-xs text-slate-300">
                Solved {correctCount} / {Math.min(deck.length, roundIdx + 1)} silhouettes · Best Streak {bestStreak}x
              </p>
            </div>

            {mode === 'party' && partyPlayers.length > 0 && (
              <div className="space-y-2 text-left pt-2">
                <div className="text-[10px] font-black uppercase tracking-widest text-amber-300">
                  Party Podium
                </div>
                {partyPlayers.map((p, idx) => (
                  <div
                    key={p.player_id}
                    className="rounded-xl bg-white/[0.04] backdrop-blur-sm border border-white/15 px-3.5 py-2.5 flex items-center justify-between text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="font-black text-amber-400">#{idx + 1}</span>
                      <img src={p.avatarUrl} alt={p.display_name} className="w-7 h-7 rounded-full" />
                      <span className="font-bold text-white">{p.display_name}</span>
                    </div>
                    <span className="font-black text-[#20E6F0]">
                      {Number(p.score || 0).toLocaleString()} PTS · {p.correct_count} ✓
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setPartyRoom(null);
                  setPartyPlayers([]);
                  setPhase('hub');
                }}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black uppercase cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" /> Play Again
              </button>
              <button
                type="button"
                onClick={() => onNavigate?.('community')}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-bold text-white cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-[#20E6F0]" /> Community Leaderboard
              </button>
            </div>
          </section>
        )}
      </div>

      {/* Live PokéQuiz Global Leaderboard Modal */}
      {leaderboardOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-label="PokéQuiz Global Leaderboard"
          onClick={() => setLeaderboardOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-amber-400/45 bg-[#0d1422]/80 backdrop-blur-xl shadow-[0_0_50px_rgba(245,158,11,0.22)] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-white/10 bg-white/[0.04] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Trophy className="w-5 h-5 text-amber-300" />
                <div>
                  <h3 className="font-display text-base font-black uppercase tracking-wide text-white">
                    PokéQuiz Global Leaderboard
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Top Trainers ranked by highest Silhouette Blitz &amp; Streak scores
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLeaderboardOpen(false)}
                aria-label="Close leaderboard"
                className="p-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 max-h-[380px] overflow-y-auto space-y-2">
              {leaderboardLoading ? (
                <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-400">
                  <Loader2 className="w-4 h-4 animate-spin text-amber-300" />
                  <span>Loading live standings...</span>
                </div>
              ) : leaderboardEntries.length === 0 ? (
                <div className="py-8 text-center space-y-2">
                  <p className="text-sm font-bold text-slate-200">No global records yet</p>
                  <p className="text-xs text-slate-400">
                    Complete a Silhouette Blitz or Endless Streak run while signed in to claim Rank #1!
                  </p>
                </div>
              ) : (
                leaderboardEntries.map((entry, idx) => (
                  <div
                    key={entry.trainerId || idx}
                    className="rounded-xl bg-white/[0.04] backdrop-blur-sm border border-white/15 px-3.5 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`font-mono-num text-sm font-black w-6 text-center ${
                          idx === 0
                            ? 'text-amber-300'
                            : idx === 1
                              ? 'text-slate-200'
                              : idx === 2
                                ? 'text-orange-300'
                                : 'text-slate-500'
                        }`}
                      >
                        #{entry.rankPos}
                      </span>
                      <img
                        src={entry.avatarUrl}
                        alt={entry.displayName}
                        className="w-8 h-8 rounded-lg bg-slate-900 border border-slate-700 object-contain p-0.5 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-white truncate">
                          {entry.displayName}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          Lv.{entry.level} • Streak {entry.bestStreak} 🔥 • {entry.totalCorrect} ✓
                        </div>
                      </div>
                    </div>
                    <div className="font-mono-num text-sm font-black text-amber-300 shrink-0">
                      {entry.bestScore.toLocaleString()} PTS
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
