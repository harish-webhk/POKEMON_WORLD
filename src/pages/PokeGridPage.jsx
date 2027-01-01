import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Award,
  Bot,
  Check,
  Clock,
  Coins,
  Copy,
  Eye,
  Flag,
  Flame,
  Globe2,
  Infinity as InfinityIcon,
  Info,
  Plus,
  RefreshCw,
  Share2,
  ShieldAlert,
  Sparkles,
  Star,
  Swords,
  Trophy,
  User,
  Zap,
} from 'lucide-react';
import AudioControls from '../components/AudioControls.tsx';
import BackButton from '../components/BackButton.jsx';
import PokeDropInCrest from '../components/PokeDropInCrest.tsx';
import HowItWorksButton from '../components/tutorials/HowItWorksButton.jsx';
import {
  ColumnConditionHeader,
  RowConditionHeader,
  TYPE_VISUAL_THEME,
  formatActiveNeedsPrompt,
  formatShortIntersectionPrompt,
} from '../components/pokegrid/PokeGridConditionVisuals.jsx';
import PokeGridBackdrop from '../components/pokegrid/PokeGridBackdrop.jsx';
import PokeGridModeSelection from '../components/pokegrid/PokeGridModeSelection.jsx';
import PokeGridOnlineLobby from '../components/pokegrid/PokeGridOnlineLobby.jsx';
import PokeGridPostMatchScreen from '../components/pokegrid/PokeGridPostMatchScreen.jsx';
import PokeGridResultPanel, {
  buildMissedCellHints,
  getCelebrationTier,
} from '../components/pokegrid/PokeGridResultPanel.jsx';
import PokeGridStandaloneResult from '../components/pokegrid/PokeGridStandaloneResult.tsx';
import PokeGridSelectionPanel from '../components/pokegrid/PokeGridSelectionPanel.jsx';
import PokeGridSolutionsModal from '../components/pokegrid/PokeGridSolutionsModal.jsx';
import { playPokeGridOutcomeSound } from '../pokegrid/pokegridResultAudio.js';
import { playSfx } from '../lib/audioEngine.ts';
import { useAuth } from '../hooks/useAuth.jsx';
import { usePokemonStorage } from '../hooks/usePokemonStorage.jsx';
import { useProgression } from '../hooks/useProgression.jsx';
import { computePokeGridCrossModeRewards } from '../utils/crossModeEconomy.js';
import { playSound } from '../services/soundManager.js';
import {
  BATTLE_LIFECYCLE,
  advanceCpuRoundStep,
  buildBattleMatchSummary,
  buildBattleRoundPuzzles,
  createCpuRoundState,
  getBattleModeConfig,
  loadBattleProgressionState,
  resetBattleProgressionTrack,
  resolveRemainingCpuRound,
  saveBattleProgressionAfterMatch,
  summarizeSingleRound,
} from '../pokegrid/pokegridBattleEngine.js';
import {
  DIFFICULTY_TIERS,
  FALLBACK_GRID_POKEMON,
  GRID_CELL_COUNT,
  GRID_SIZE,
  MAX_GRID_GUESSES,
  buildShareableGridText,
  calculateGridRewards,
  computeDeterministicRarityPct,
  computeLiveRarityPct,
  computeRarityScore,
  createEndlessGridSeed,
  formatCountdownMs,
  generatePokeGridPuzzle,
  getDailyGridSeed,
  getMsUntilNextUtcMidnight,
  getPokemonArtworkUrl,
  getRarityTier,
  getUtcDateKey,
  getValidPokemonForCell,
  normalizeGridPokemon,
  validateCellGuess,
} from '../pokegrid/pokegridEngine.js';
import {
  cancelPokegridOnlineRoom,
  createPokegridOnlineRoom,
  creditLocalBattlePokeCoins,
  fetchDailyGridCommunityStats,
  fetchPokeGridCatalog,
  fetchPokegridRoomSnapshot,
  joinPokegridOnlineRoom,
  loadLocalDailyState,
  loadLocalGridStats,
  recordLocalGridStats,
  saveLocalDailyState,
  startPokegridOnlineRoom,
  submitDailyGridCompletion,
  submitPokegridRoomProgress,
  subscribePokegridRoom,
} from '../services/pokegridService.js';

function createEmptyCells() {
  return Array.from({ length: GRID_CELL_COUNT }, () => null);
}

function findNextUnsolvedCell(cells, preferredAfterIdx = -1) {
  for (let offset = 1; offset <= GRID_CELL_COUNT; offset += 1) {
    const idx = (preferredAfterIdx + offset) % GRID_CELL_COUNT;
    if (!cells[idx]?.pokemon) return idx;
  }
  return 0;
}

export default function PokeGridPage({ onNavigate }) {
  const { user, profile, isRegistered } = useAuth();
  const { grantCrossModeReward } = usePokemonStorage();
  const { submitMatchResult } = useProgression();

  const trainerHandle =
    profile?.username ||
    profile?.display_name ||
    user?.email?.split('@')[0] ||
    'Trainer';
  const trainerLevel = Number(profile?.level || 1);

  const dateKey = useMemo(() => getUtcDateKey(), []);
  const [mode, setMode] = useState('daily'); // 'daily' | 'battle' | 'endless'
  const [endlessDifficulty, setEndlessDifficulty] = useState('tactical');
  const [strictGuesses, setStrictGuesses] = useState(true);

  // Battle Mode Progression & Deterministic Lifecycle State Machine
  const [battleLifecycle, setBattleLifecycle] = useState(BATTLE_LIFECYCLE.MODE_SELECTION);
  const [battleProgression, setBattleProgression] = useState(() => loadBattleProgressionState());
  const [battleSession, setBattleSession] = useState(null);
  // battleSession: { matchId, modeId, opponentType: 'solo'|'cpu'|'online', cpuDifficulty, roundPuzzles, currentRoundIdx, completedRounds, cpuCompletedRounds, onlineRoomId }
  const [cpuRoundState, setCpuRoundState] = useState(null);
  const [postMatchSummary, setPostMatchSummary] = useState(null);
  const [onlineRoomSnapshot, setOnlineRoomSnapshot] = useState(null);
  const [onlineBusy, setOnlineBusy] = useState(false);
  const [onlineError, setOnlineError] = useState(null);

  const battleRoundLockRef = useRef(false);
  const battleMatchRewardedRef = useRef(new Set());
  const onlineRoomStartedRef = useRef(null);

  const [catalog, setCatalog] = useState(() => FALLBACK_GRID_POKEMON.map(normalizeGridPokemon));
  const [catalogSource, setCatalogSource] = useState('fallback');
  const [loadingCatalog, setLoadingCatalog] = useState(true);

  const [puzzle, setPuzzle] = useState(() =>
    generatePokeGridPuzzle({
      seed: getDailyGridSeed(dateKey),
      dateKey,
      difficulty: 'tactical',
      pokemonPool: FALLBACK_GRID_POKEMON,
    })
  );
  const [cells, setCells] = useState(() => createEmptyCells());
  const [guessesUsed, setGuessesUsed] = useState(0);
  const [finished, setFinished] = useState(false);
  const [surrendered, setSurrendered] = useState(false);
  const [resultView, setResultView] = useState('playing'); // 'playing' | 'victory' | 'defeat' | 'inspect'

  // Desktop persistent selected cell + Mobile bottom-sheet drawer toggle
  const [selectedCellIdx, setSelectedCellIdx] = useState(0);
  const [mobilePickerOpen, setMobilePickerOpen] = useState(false);
  const [solutionsCellIdx, setSolutionsCellIdx] = useState(null);

  const [feedback, setFeedback] = useState(null); // { tone: 'success' | 'error' | 'info', text: string }
  const [shakeCellIdx, setShakeCellIdx] = useState(null);
  const [recentPopCellIdx, setRecentPopCellIdx] = useState(null);
  const [copiedShare, setCopiedShare] = useState(false);

  const [stats, setStats] = useState(() => loadLocalGridStats());
  const [communityStats, setCommunityStats] = useState({
    totalSubmissions: 0,
    cellTallies: {},
    source: 'local',
    migrationPending: false,
  });
  const [lastRewards, setLastRewards] = useState(null);
  const [countdownMs, setCountdownMs] = useState(() => getMsUntilNextUtcMidnight());
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const puzzleStartTsRef = useRef(Date.now());

  const submittedCompletionRef = useRef(false);

  // Live UTC countdown clock
  useEffect(() => {
    const id = window.setInterval(() => {
      setCountdownMs(getMsUntilNextUtcMidnight());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  // Close mobile drawer on Escape
  useEffect(() => {
    if (!mobilePickerOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setMobilePickerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobilePickerOpen]);

  // Load full Pokédex catalog + community stats on mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoadingCatalog(true);
      const [catRes, commRes] = await Promise.all([
        fetchPokeGridCatalog(),
        fetchDailyGridCommunityStats(dateKey),
      ]);
      if (cancelled) return;
      const loadedCatalog = catRes.items?.length
        ? catRes.items
        : FALLBACK_GRID_POKEMON.map(normalizeGridPokemon);
      setCatalog(loadedCatalog);
      setCatalogSource(catRes.source || 'fallback');
      setCommunityStats(commRes);

      const dailyPuzzle = generatePokeGridPuzzle({
        seed: getDailyGridSeed(dateKey),
        dateKey,
        difficulty: 'tactical',
        pokemonPool: loadedCatalog,
        minMatchesPerCell: loadedCatalog.length >= 200 ? 5 : 2,
      });
      setPuzzle(dailyPuzzle);

      // Restore today's saved daily progress if present
      const saved = loadLocalDailyState(dateKey);
      if (saved && saved.seed === dailyPuzzle.seed) {
        const restoredCells =
          Array.isArray(saved.cells) && saved.cells.length === 9
            ? saved.cells
            : createEmptyCells();
        const restoredSolved = restoredCells.filter((c) => Boolean(c?.pokemon)).length;
        setCells(restoredCells);
        setGuessesUsed(Number(saved.guessesUsed || 0));
        setFinished(Boolean(saved.finished));
        setSurrendered(Boolean(saved.surrendered));
        setLastRewards(
          restoredSolved === GRID_CELL_COUNT
            ? saved.lastRewards || null
            : { xp: 0, pokecoins: 0, immaculate: false }
        );
        setElapsedSeconds(Number(saved.elapsedSeconds || 0));
        submittedCompletionRef.current = Boolean(saved.finished);
        setResultView(
          saved.finished
            ? restoredSolved === GRID_CELL_COUNT
              ? 'victory'
              : 'defeat'
            : 'playing'
        );
        setSelectedCellIdx(findNextUnsolvedCell(restoredCells, -1));
      } else {
        puzzleStartTsRef.current = Date.now();
        setElapsedSeconds(0);
        setResultView('playing');
        setSelectedCellIdx(0);
      }
      setLoadingCatalog(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [dateKey]);

  const solvedCount = useMemo(
    () => cells.filter((c) => Boolean(c?.pokemon)).length,
    [cells]
  );

  const rarityScore = useMemo(() => computeRarityScore(cells), [cells]);

  const missedCellHintMap = useMemo(() => {
    if (!finished || solvedCount === GRID_CELL_COUNT) return {};
    const hints = buildMissedCellHints({ puzzle, cells, catalog });
    return Object.fromEntries(hints.map((h) => [h.cellIdx, h]));
  }, [finished, solvedCount, puzzle, cells, catalog]);

  const usedPokemonIds = useMemo(
    () => cells.filter((c) => c?.pokemon).map((c) => c.pokemon.id),
    [cells]
  );

  const guessesRemaining = useMemo(
    () => Math.max(0, MAX_GRID_GUESSES - guessesUsed),
    [guessesUsed]
  );

  const liveRewardPreview = useMemo(() => {
    if (lastRewards) return lastRewards;
    return calculateGridRewards({
      solvedCount: Math.max(solvedCount, mode === 'daily' ? 9 : solvedCount),
      rarityScore,
      mode,
    });
  }, [lastRewards, solvedCount, rarityScore, mode]);

  const startBattleMatch = useCallback(
    ({
      modeId = 'normal_battle',
      opponentType = 'solo',
      cpuDifficulty = null,
      onlineRoom = null,
    }) => {
      const cfg = getBattleModeConfig(modeId);
      const matchId = onlineRoom?.id
        ? `pg-online-${onlineRoom.id}`
        : `pg-${cfg.id}-${opponentType}-${Date.now()}-${Math.floor(Math.random() * 1e5)}`;
      const roundPuzzles = buildBattleRoundPuzzles({
        modeId: cfg.id,
        baseSeed: onlineRoom?.puzzle_seed || matchId,
        pokemonPool: catalog,
      });
      const firstPuzzle = roundPuzzles[0];

      battleRoundLockRef.current = false;
      submittedCompletionRef.current = false;
      setMode('battle');
      setResultView('playing');
      setBattleLifecycle(BATTLE_LIFECYCLE.MATCH_INITIALIZATION);
      setPostMatchSummary(null);
      setSolutionsCellIdx(null);
      setMobilePickerOpen(false);
      setFeedback(null);
      setCopiedShare(false);

      setBattleSession({
        matchId,
        modeId: cfg.id,
        opponentType,
        cpuDifficulty: opponentType === 'cpu' ? cpuDifficulty || 'normal' : null,
        roundPuzzles,
        currentRoundIdx: 0,
        completedRounds: [],
        cpuCompletedRounds: [],
        onlineRoomId: onlineRoom?.id || null,
      });

      setPuzzle(firstPuzzle);
      setCells(createEmptyCells());
      setGuessesUsed(0);
      setFinished(false);
      setSurrendered(false);
      setSelectedCellIdx(0);

      if (opponentType === 'cpu') {
        setCpuRoundState(
          createCpuRoundState({
            puzzle: firstPuzzle,
            catalog,
            difficulty: cpuDifficulty || 'normal',
            seed: `${matchId}-r1`,
          })
        );
      } else {
        setCpuRoundState(null);
      }

      setBattleLifecycle(BATTLE_LIFECYCLE.ROUND_IN_PROGRESS);
    },
    [catalog]
  );

  // Live CPU AI Solver Interval during active CPU rounds
  useEffect(() => {
    if (
      mode !== 'battle' ||
      battleLifecycle !== BATTLE_LIFECYCLE.ROUND_IN_PROGRESS ||
      battleSession?.opponentType !== 'cpu' ||
      !cpuRoundState ||
      cpuRoundState.finished
    ) {
      return undefined;
    }

    const intervalMs = cpuRoundState.profile?.intervalMs || 3000;
    const timer = window.setInterval(() => {
      setCpuRoundState((prev) => {
        if (!prev || prev.finished) return prev;
        return advanceCpuRoundStep(prev, puzzle, catalog);
      });
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [mode, battleLifecycle, battleSession?.opponentType, cpuRoundState?.finished, cpuRoundState?.profile?.intervalMs, puzzle, catalog]);

  // Live Online Room Realtime Subscription & Sync
  const activeOnlineRoomId = onlineRoomSnapshot?.room?.id || battleSession?.onlineRoomId || null;

  const refreshOnlineSnapshot = useCallback(async () => {
    if (!activeOnlineRoomId) return;
    try {
      const snap = await fetchPokegridRoomSnapshot(activeOnlineRoomId);
      if (!snap) return;
      setOnlineRoomSnapshot(snap);

      // Auto-launch synchronized match when host starts the room
      if (
        snap.room?.status === 'in_progress' &&
        onlineRoomStartedRef.current !== snap.room.id &&
        (battleLifecycle === BATTLE_LIFECYCLE.ONLINE_WAITING ||
          battleLifecycle === BATTLE_LIFECYCLE.ONLINE_MATCHMAKING)
      ) {
        onlineRoomStartedRef.current = snap.room.id;
        startBattleMatch({
          modeId: snap.room.mode_id,
          opponentType: 'online',
          onlineRoom: snap.room,
        });
      }

      // If opponent finishes while we are on the Results screen, update opponent summary live
      if (battleLifecycle === BATTLE_LIFECYCLE.RESULTS && postMatchSummary?.opponentType === 'online') {
        const opp = (snap.players || []).find((p) => p.user_id !== user?.id);
        if (opp) {
          setPostMatchSummary((prev) => {
            if (!prev || prev.opponentType !== 'online') return prev;
            return buildBattleMatchSummary({
              matchId: prev.matchId,
              modeId: prev.modeId,
              opponentType: 'online',
              rounds: prev.rounds,
              opponentSummary: {
                name: opp.display_name || 'Online Rival',
                finalScore: Number(opp.score || 0),
                correctAnswers: Number(opp.solved_count || 0),
                pending: !opp.finished,
              },
            });
          });
        }
      }
    } catch {
      // Non-blocking polling/realtime refresh
    }
  }, [activeOnlineRoomId, battleLifecycle, postMatchSummary?.opponentType, startBattleMatch, user?.id]);

  useEffect(() => {
    if (!activeOnlineRoomId) return undefined;
    const unsub = subscribePokegridRoom(activeOnlineRoomId, refreshOnlineSnapshot);
    const poll = window.setInterval(refreshOnlineSnapshot, 4500);
    return () => {
      unsub();
      window.clearInterval(poll);
    };
  }, [activeOnlineRoomId, refreshOnlineSnapshot]);

  const finalizeBattleRound = useCallback(
    async (finalCells, finalGuesses, wasSurrender = false) => {
      if (!battleSession || battleRoundLockRef.current) return;
      battleRoundLockRef.current = true;

      setFinished(true);
      setSurrendered(wasSurrender);
      setMobilePickerOpen(false);

      const cfg = getBattleModeConfig(battleSession.modeId);
      const currentRoundIdx = battleSession.currentRoundIdx;
      const roundDiff = cfg.roundDifficulties[currentRoundIdx] || 'tactical';

      const roundSummary = summarizeSingleRound({
        roundIndex: currentRoundIdx,
        difficulty: roundDiff,
        cells: finalCells,
        guessesUsed: finalGuesses,
        puzzleSeed: puzzle.seed,
      });

      const nextCompletedRounds = [...battleSession.completedRounds, roundSummary];

      let nextCpuCompletedRounds = battleSession.cpuCompletedRounds || [];
      if (battleSession.opponentType === 'cpu') {
        const resolvedCpu = resolveRemainingCpuRound(
          cpuRoundState ||
            createCpuRoundState({
              puzzle,
              catalog,
              difficulty: battleSession.cpuDifficulty || 'normal',
              seed: `${battleSession.matchId}-r${currentRoundIdx + 1}`,
            }),
          puzzle,
          catalog
        );
        setCpuRoundState(resolvedCpu);
        nextCpuCompletedRounds = [
          ...nextCpuCompletedRounds,
          summarizeSingleRound({
            roundIndex: currentRoundIdx,
            difficulty: roundDiff,
            cells: resolvedCpu.cells,
            guessesUsed: resolvedCpu.guessesUsed,
            puzzleSeed: puzzle.seed,
          }),
        ];
      }

      const isFinalRound = wasSurrender || currentRoundIdx + 1 >= cfg.roundsCount;

      if (battleSession.opponentType === 'online' && battleSession.onlineRoomId) {
        const cumSolved = nextCompletedRounds.reduce((s, r) => s + r.correctAnswers, 0);
        const cumIncorrect = nextCompletedRounds.reduce((s, r) => s + r.incorrectAnswers, 0);
        const cumScore = nextCompletedRounds.reduce((s, r) => s + r.score, 0);
        try {
          await submitPokegridRoomProgress({
            roomId: battleSession.onlineRoomId,
            currentRound: currentRoundIdx + 1,
            solvedCount: cumSolved,
            incorrectCount: cumIncorrect,
            score: cumScore,
            finished: isFinalRound,
          });
        } catch {
          // Non-blocking sync
        }
      }

      const updatedSession = {
        ...battleSession,
        completedRounds: nextCompletedRounds,
        cpuCompletedRounds: nextCpuCompletedRounds,
      };
      setBattleSession(updatedSession);

      if (!isFinalRound) {
        setBattleLifecycle(BATTLE_LIFECYCLE.ROUND_COMPLETED);
        return;
      }

      setBattleLifecycle(BATTLE_LIFECYCLE.MATCH_COMPLETED);

      let opponentSummary = null;
      if (battleSession.opponentType === 'cpu') {
        const cpuCorrect = nextCpuCompletedRounds.reduce((s, r) => s + r.correctAnswers, 0);
        const cpuScore = nextCpuCompletedRounds.reduce((s, r) => s + r.score, 0);
        const prof = cpuRoundState?.profile || { trainerName: 'PokéBot' };
        opponentSummary = {
          name: `${prof.trainerName} (${battleSession.cpuDifficulty || 'normal'})`,
          finalScore: cpuScore,
          correctAnswers: cpuCorrect,
          pending: false,
        };
      } else if (battleSession.opponentType === 'online') {
        const freshSnap = battleSession.onlineRoomId
          ? await fetchPokegridRoomSnapshot(battleSession.onlineRoomId)
          : onlineRoomSnapshot;
        if (freshSnap) setOnlineRoomSnapshot(freshSnap);
        const opp = (freshSnap?.players || []).find((p) => p.user_id !== user?.id);
        opponentSummary = {
          name: opp?.display_name || 'Online Rival',
          finalScore: Number(opp?.score || 0),
          correctAnswers: Number(opp?.solved_count || 0),
          pending: opp ? !opp.finished : true,
        };
      }

      const summary = buildBattleMatchSummary({
        matchId: battleSession.matchId,
        modeId: battleSession.modeId,
        opponentType: battleSession.opponentType,
        cpuDifficulty: battleSession.cpuDifficulty,
        rounds: nextCompletedRounds,
        opponentSummary,
        surrendered: wasSurrender,
      });

      const { state: nextProg, alreadyAwarded } = saveBattleProgressionAfterMatch(summary);
      setBattleProgression(nextProg);
      setPostMatchSummary(summary);
      setBattleLifecycle(BATTLE_LIFECYCLE.RESULTS);

      if (!alreadyAwarded && !battleMatchRewardedRef.current.has(summary.matchId)) {
        battleMatchRewardedRef.current.add(summary.matchId);
        const drop = computePokeGridCrossModeRewards({
          didWin: summary.outcome === 'victory',
          coinsEarned: summary.pokecoinsEarned,
          mode: summary.modeId,
          immaculate: summary.accuracyPct >= 95,
          correctAnswers: summary.correctAnswers,
        });
        if (drop.coins > 0 || Object.keys(drop.items).length > 0) {
          grantCrossModeReward({
            coins: drop.coins,
            items: drop.items,
            title: drop.title,
            dailyStepId: 'step_3_battle',
          });
        }
        if (summary.correctAnswers > 0 && typeof submitMatchResult === 'function') {
          try {
            await submitMatchResult({
              mode: 'pokegrid',
              result: summary.outcome === 'victory' ? 'win' : summary.outcome === 'draw' ? 'draw' : 'loss',
              score: summary.finalScore,
              metadata: {
                gridMode: summary.modeId,
                opponentType: summary.opponentType,
                correctAnswers: summary.correctAnswers,
                accuracyPct: summary.accuracyPct,
              },
            });
          } catch {
            // Non-blocking XP sync
          }
        }
      }
    },
    [battleSession, catalog, cpuRoundState, onlineRoomSnapshot, puzzle, submitMatchResult, user?.id]
  );

  const handleAdvanceBattleSeriesRound = useCallback(() => {
    if (!battleSession || battleLifecycle !== BATTLE_LIFECYCLE.ROUND_COMPLETED) return;
    const nextIdx = battleSession.currentRoundIdx + 1;
    const nextPuzzle = battleSession.roundPuzzles?.[nextIdx];
    if (!nextPuzzle) return;

    battleRoundLockRef.current = false;
    setBattleLifecycle(BATTLE_LIFECYCLE.NEXT_ROUND);
    setBattleSession((prev) => ({ ...prev, currentRoundIdx: nextIdx }));
    setPuzzle(nextPuzzle);
    setCells(createEmptyCells());
    setGuessesUsed(0);
    setFinished(false);
    setSurrendered(false);
    setSelectedCellIdx(0);
    setFeedback(null);
    setSolutionsCellIdx(null);

    if (battleSession.opponentType === 'cpu') {
      setCpuRoundState(
        createCpuRoundState({
          puzzle: nextPuzzle,
          catalog,
          difficulty: battleSession.cpuDifficulty || 'normal',
          seed: `${battleSession.matchId}-r${nextIdx + 1}`,
        })
      );
    }

    setBattleLifecycle(BATTLE_LIFECYCLE.ROUND_IN_PROGRESS);
  }, [battleLifecycle, battleSession, catalog]);

  const handleOpenOnlineLobby = useCallback(() => {
    setMode('battle');
    setOnlineError(null);
    setOnlineRoomSnapshot(null);
    onlineRoomStartedRef.current = null;
    setBattleLifecycle(BATTLE_LIFECYCLE.ONLINE_MATCHMAKING);
  }, []);

  const handleCreateOnlineRoom = useCallback(async (modeId) => {
    setOnlineBusy(true);
    setOnlineError(null);
    try {
      const created = await createPokegridOnlineRoom({ modeId });
      const snap = await fetchPokegridRoomSnapshot(created.id);
      setOnlineRoomSnapshot(snap || { room: created, players: [] });
      setBattleLifecycle(BATTLE_LIFECYCLE.ONLINE_WAITING);
    } catch (err) {
      setOnlineError(err?.message || 'Unable to create online room.');
    } finally {
      setOnlineBusy(false);
    }
  }, []);

  const handleJoinOnlineRoom = useCallback(async (code) => {
    setOnlineBusy(true);
    setOnlineError(null);
    try {
      const joined = await joinPokegridOnlineRoom(code);
      const snap = await fetchPokegridRoomSnapshot(joined.id);
      setOnlineRoomSnapshot(snap || { room: joined, players: [] });
      setBattleLifecycle(BATTLE_LIFECYCLE.ONLINE_WAITING);
    } catch (err) {
      setOnlineError(err?.message || 'Unable to join room.');
    } finally {
      setOnlineBusy(false);
    }
  }, []);

  const handleStartOnlineRoom = useCallback(
    async (roomId) => {
      setOnlineBusy(true);
      setOnlineError(null);
      try {
        const started = await startPokegridOnlineRoom(roomId);
        onlineRoomStartedRef.current = started.id;
        startBattleMatch({
          modeId: started.mode_id,
          opponentType: 'online',
          onlineRoom: started,
        });
      } catch (err) {
        setOnlineError(err?.message || 'Unable to start online match.');
      } finally {
        setOnlineBusy(false);
      }
    },
    [startBattleMatch]
  );

  const handleCancelOnlineMatchmaking = useCallback(async () => {
    if (onlineRoomSnapshot?.room?.id && onlineRoomSnapshot?.room?.status === 'waiting') {
      await cancelPokegridOnlineRoom(onlineRoomSnapshot.room.id);
    }
    onlineRoomStartedRef.current = null;
    setOnlineRoomSnapshot(null);
    setOnlineError(null);
    setBattleLifecycle(BATTLE_LIFECYCLE.MATCH_CANCELLED);
    setBattleLifecycle(BATTLE_LIFECYCLE.MODE_SELECTION);
  }, [onlineRoomSnapshot]);

  const finalizePuzzle = useCallback(
    async (finalCells, finalGuesses, wasSurrender = false) => {
      if (mode === 'battle') {
        await finalizeBattleRound(finalCells, finalGuesses, wasSurrender);
        return;
      }
      const finalSolved = finalCells.filter((c) => Boolean(c?.pokemon)).length;
      const isWin = finalSolved === GRID_CELL_COUNT;
      const finalRarity = computeRarityScore(finalCells);
      const finalElapsed = Math.max(
        1,
        Math.round((Date.now() - (puzzleStartTsRef.current || Date.now())) / 1000)
      );
      setElapsedSeconds(finalElapsed);
      setFinished(true);
      setSurrendered(wasSurrender);
      setMobilePickerOpen(false);
      setResultView(isWin ? 'victory' : 'defeat');

      if (submittedCompletionRef.current) return;
      submittedCompletionRef.current = true;

      if (isWin) {
        playPokeGridOutcomeSound(
          getCelebrationTier({ solvedCount: finalSolved, rarityScore: finalRarity })
        );
        window.setTimeout(() => {
          playSfx('sfx-reward-coins', { forceGesture: true, volumeScale: 0.85 });
        }, 420);
      } else {
        // Muted low synth swell on Defeat (never bgm-victory.mp3, never coins chime)
        playSfx('sfx-defeat-sting', { forceGesture: true });
      }

      // Strict Win-Only Rewards: Defeat grants strictly 0 PokéCoins and 0 Trainer XP
      const rewards = isWin
        ? calculateGridRewards({
            solvedCount: finalSolved,
            rarityScore: finalRarity,
            mode,
          })
        : { xp: 0, pokecoins: 0, immaculate: false };

      let resolvedRewards = rewards;
      if (mode === 'daily') {
        const res = await submitDailyGridCompletion({
          dateKey,
          puzzleSeed: puzzle.seed,
          cells: finalCells,
          guessesUsed: finalGuesses,
          solvedCount: finalSolved,
          rarityScore: finalRarity,
          isRegistered,
        });
        resolvedRewards = isWin
          ? res.rewards || rewards
          : { xp: 0, pokecoins: 0, immaculate: false };
        if (res.stats) setStats(res.stats);
        if (res.communityStats) {
          setCommunityStats((prev) => ({ ...prev, ...res.communityStats }));
        }
        saveLocalDailyState(dateKey, {
          seed: puzzle.seed,
          cells: finalCells,
          guessesUsed: finalGuesses,
          finished: true,
          surrendered: wasSurrender,
          elapsedSeconds: finalElapsed,
          lastRewards: resolvedRewards,
        });
      } else {
        const nextStats = recordLocalGridStats({
          mode: 'endless',
          dateKey,
          solvedCount: finalSolved,
          rarityScore: finalRarity,
        });
        setStats(nextStats);
      }

      setLastRewards(resolvedRewards);

      // Win-Only Progression XP & Shared Economy payout: never invoke on Defeat
      if (isWin) {
        const drop = computePokeGridCrossModeRewards({
          didWin: true,
          coinsEarned: resolvedRewards?.pokecoins || 0,
          mode,
          immaculate: Boolean(resolvedRewards?.immaculate),
          correctAnswers: finalSolved,
        });
        if (drop.coins > 0 || Object.keys(drop.items).length > 0) {
          grantCrossModeReward({
            coins: drop.coins,
            xp: resolvedRewards?.xp || 0,
            items: drop.items,
            title: drop.title,
            dailyStepId: 'step_3_battle',
          });
        }
      }
      if (isWin && typeof submitMatchResult === 'function') {
        try {
          await submitMatchResult({
            mode: 'pokegrid',
            result: 'win',
            score: finalSolved,
            metadata: {
              gridMode: mode,
              rarityScore: finalRarity,
              immaculate: true,
            },
          });
        } catch {
          // Non-blocking XP sync
        }
      }
    },
    [dateKey, finalizeBattleRound, grantCrossModeReward, isRegistered, mode, puzzle.seed, submitMatchResult]
  );

  const handleSwitchMode = (nextMode) => {
    if (nextMode === mode && nextMode !== 'battle') return;
    setMobilePickerOpen(false);
    setSolutionsCellIdx(null);
    setFeedback(null);
    setCopiedShare(false);

    if (nextMode === 'battle') {
      setMode('battle');
      setResultView('playing');
      setBattleProgression(loadBattleProgressionState());
      setBattleLifecycle(BATTLE_LIFECYCLE.MODE_SELECTION);
      return;
    }

    if (nextMode === 'daily') {
      const dailyPuzzle = generatePokeGridPuzzle({
        seed: getDailyGridSeed(dateKey),
        dateKey,
        difficulty: 'tactical',
        pokemonPool: catalog,
        minMatchesPerCell: catalog.length >= 200 ? 5 : 2,
      });
      setMode('daily');
      setPuzzle(dailyPuzzle);
      const saved = loadLocalDailyState(dateKey);
      if (saved && saved.seed === dailyPuzzle.seed) {
        const restored = saved.cells || createEmptyCells();
        const restoredSolved = restored.filter((c) => Boolean(c?.pokemon)).length;
        setCells(restored);
        setGuessesUsed(Number(saved.guessesUsed || 0));
        setFinished(Boolean(saved.finished));
        setSurrendered(Boolean(saved.surrendered));
        setLastRewards(
          restoredSolved === GRID_CELL_COUNT
            ? saved.lastRewards || null
            : { xp: 0, pokecoins: 0, immaculate: false }
        );
        submittedCompletionRef.current = Boolean(saved.finished);
        setResultView(
          saved.finished
            ? restoredSolved === GRID_CELL_COUNT
              ? 'victory'
              : 'defeat'
            : 'playing'
        );
        setSelectedCellIdx(findNextUnsolvedCell(restored, -1));
      } else {
        setCells(createEmptyCells());
        setGuessesUsed(0);
        setFinished(false);
        setSurrendered(false);
        setLastRewards(null);
        setResultView('playing');
        submittedCompletionRef.current = false;
        setSelectedCellIdx(0);
      }
    } else {
      const nextSeed = createEndlessGridSeed();
      const endlessPuzzle = generatePokeGridPuzzle({
        seed: nextSeed,
        dateKey: null,
        difficulty: endlessDifficulty,
        pokemonPool: catalog,
        minMatchesPerCell: catalog.length >= 200 ? 5 : 2,
      });
      setMode('endless');
      setPuzzle(endlessPuzzle);
      setCells(createEmptyCells());
      setGuessesUsed(0);
      setFinished(false);
      setSurrendered(false);
      setLastRewards(null);
      setResultView('playing');
      submittedCompletionRef.current = false;
      setSelectedCellIdx(0);
    }
  };

  const handleStartNewEndless = (difficultyOverride = endlessDifficulty) => {
    setEndlessDifficulty(difficultyOverride);
    const nextSeed = createEndlessGridSeed();
    const endlessPuzzle = generatePokeGridPuzzle({
      seed: nextSeed,
      dateKey: null,
      difficulty: difficultyOverride,
      pokemonPool: catalog,
      minMatchesPerCell: catalog.length >= 200 ? 5 : 2,
    });
    setMode('endless');
    setPuzzle(endlessPuzzle);
    setCells(createEmptyCells());
    setGuessesUsed(0);
    setFinished(false);
    setSurrendered(false);
    setLastRewards(null);
    setResultView('playing');
    setFeedback(null);
    setMobilePickerOpen(false);
    setSolutionsCellIdx(null);
    setSelectedCellIdx(0);
    setElapsedSeconds(0);
    puzzleStartTsRef.current = Date.now();
    submittedCompletionRef.current = false;
  };

  const handleCellClick = (cellIdx) => {
    const isSolved = Boolean(cells[cellIdx]?.pokemon);
    if (finished) {
      setSolutionsCellIdx(cellIdx);
      return;
    }
    if (isSolved) {
      setSelectedCellIdx(cellIdx);
      return;
    }
    setSelectedCellIdx(cellIdx);
    // On tablet/mobile screens (< 1280px), open the responsive bottom-sheet picker
    if (typeof window !== 'undefined' && window.innerWidth < 1280) {
      setMobilePickerOpen(true);
    }
  };

  const handleSelectPokemonForCell = (pokemon) => {
    if (selectedCellIdx == null || finished) return;
    const cellIdx = selectedCellIdx;
    if (cells[cellIdx]?.pokemon) {
      const nextOpen = findNextUnsolvedCell(cells, cellIdx);
      setSelectedCellIdx(nextOpen);
      return;
    }
    const rowIdx = Math.floor(cellIdx / GRID_SIZE);
    const colIdx = cellIdx % GRID_SIZE;

    const check = validateCellGuess({
      puzzle,
      rowIdx,
      colIdx,
      pokemon,
      usedPokemonIds,
    });

    if (check.duplicate) {
      playSound('ui.warning', { forceGesture: true });
      setFeedback({ tone: 'error', text: check.reason });
      return;
    }

    const nextGuesses = guessesUsed + 1;
    setGuessesUsed(nextGuesses);

    if (check.valid) {
      const validPool = getValidPokemonForCell(puzzle, rowIdx, colIdx, catalog);
      const fallbackPct = computeDeterministicRarityPct({
        pokemon: check.pokemon,
        validPool,
      });
      const cellKey = String(cellIdx);
      const rarityPct =
        mode === 'daily'
          ? computeLiveRarityPct({
              pokemonId: check.pokemon.id,
              cellTallies: communityStats.cellTallies?.[cellKey] || null,
              totalSubmissions: communityStats.totalSubmissions,
              fallbackPct,
            })
          : fallbackPct;

      const nextCells = [...cells];
      nextCells[cellIdx] = {
        pokemon: check.pokemon,
        rarityPct,
        validPoolCount: validPool.length,
      };
      setCells(nextCells);
      setRecentPopCellIdx(cellIdx);
      window.setTimeout(() => setRecentPopCellIdx(null), 500);
      setMobilePickerOpen(false);

      const tier = getRarityTier(rarityPct);
      const nextSolvedPreview = nextCells.filter((c) => Boolean(c?.pokemon)).length;
      if (nextSolvedPreview === GRID_CELL_COUNT && nextGuesses === GRID_CELL_COUNT) {
        playSound('grid.immaculate', { forceGesture: true });
      } else if (rarityPct <= 8) {
        playSound('grid.rare', { forceGesture: true });
      } else {
        playSound('grid.correct', { forceGesture: true });
      }
      setFeedback({
        tone: 'success',
        text: `${check.pokemon.display_name} locked in! ${tier.label} (${rarityPct.toFixed(1)}% Pick Rate • +${Math.round(rarityPct)} Rarity)`,
      });

      const nextSolved = nextCells.filter((c) => Boolean(c?.pokemon)).length;
      const outOfGuesses =
        (mode === 'daily' || mode === 'battle' || strictGuesses) && nextGuesses >= MAX_GRID_GUESSES;

      if (mode === 'battle' && battleSession?.opponentType === 'online' && battleSession.onlineRoomId) {
        const prevSolved = battleSession.completedRounds.reduce((s, r) => s + r.correctAnswers, 0);
        const prevIncorrect = battleSession.completedRounds.reduce((s, r) => s + r.incorrectAnswers, 0);
        const prevScore = battleSession.completedRounds.reduce((s, r) => s + r.score, 0);
        const curRoundSnap = summarizeSingleRound({
          roundIndex: battleSession.currentRoundIdx,
          cells: nextCells,
          guessesUsed: nextGuesses,
        });
        submitPokegridRoomProgress({
          roomId: battleSession.onlineRoomId,
          currentRound: battleSession.currentRoundIdx + 1,
          solvedCount: prevSolved + nextSolved,
          incorrectCount: prevIncorrect + curRoundSnap.incorrectAnswers,
          score: prevScore + curRoundSnap.score,
          finished: false,
        }).catch(() => {});
      }

      if (mode === 'daily') {
        saveLocalDailyState(dateKey, {
          seed: puzzle.seed,
          cells: nextCells,
          guessesUsed: nextGuesses,
          finished: nextSolved === GRID_CELL_COUNT || outOfGuesses,
          surrendered: false,
          lastRewards: null,
        });
      }

      if (nextSolved === GRID_CELL_COUNT || outOfGuesses) {
        finalizePuzzle(nextCells, nextGuesses, false);
      } else {
        setSelectedCellIdx(findNextUnsolvedCell(nextCells, cellIdx));
      }
    } else {
      playSound('grid.incorrect', { forceGesture: true });
      setShakeCellIdx(cellIdx);
      window.setTimeout(() => setShakeCellIdx(null), 500);
      setFeedback({ tone: 'error', text: `Strike! ${check.reason}` });

      const outOfGuesses =
        (mode === 'daily' || mode === 'battle' || strictGuesses) && nextGuesses >= MAX_GRID_GUESSES;
      if (mode === 'daily') {
        saveLocalDailyState(dateKey, {
          seed: puzzle.seed,
          cells,
          guessesUsed: nextGuesses,
          finished: outOfGuesses,
          surrendered: false,
          lastRewards: null,
        });
      }
      if (outOfGuesses) {
        finalizePuzzle(cells, nextGuesses, false);
      }
    }
  };

  const handleShareResult = async () => {
    const text = buildShareableGridText({
      puzzle,
      cells,
      guessesUsed,
      rarityScore,
      streak: stats.currentStreak,
      mode,
    });
    try {
      await navigator.clipboard.writeText(text);
      setCopiedShare(true);
      window.setTimeout(() => setCopiedShare(false), 2400);
    } catch {
      setFeedback({ tone: 'info', text: 'Result ready — copy and share your PokéGrid score!' });
    }
  };

  const handleInspectSolutionsClick = () => {
    if (finished) {
      setSolutionsCellIdx(selectedCellIdx ?? 0);
      return;
    }
    setFeedback({
      tone: 'info',
      text: 'Complete the matrix or click "Give Up & Reveal Solutions" to inspect every valid Pokémon.',
    });
  };

  // STANDALONE FULL-SCREEN VICTORY / DEFEAT VIEW (ZERO 3x3 GRID BEHIND IT)
  if (mode !== 'battle' && (resultView === 'victory' || resultView === 'defeat')) {
    return (
      <PokeGridStandaloneResult
        outcome={resultView}
        puzzle={puzzle}
        cells={cells}
        catalog={catalog}
        mode={mode}
        endlessDifficulty={endlessDifficulty}
        solvedCount={solvedCount}
        guessesUsed={guessesUsed}
        surrendered={surrendered}
        rarityScore={rarityScore}
        elapsedSeconds={elapsedSeconds}
        rewards={
          resultView === 'victory'
            ? liveRewardPreview
            : { xp: 0, pokecoins: 0, immaculate: false }
        }
        stats={stats}
        trainerHandle={trainerHandle}
        trainerLevel={trainerLevel}
        copiedShare={copiedShare}
        onBackToHub={() => onNavigate?.('home')}
        onPlayAgain={() => handleStartNewEndless(endlessDifficulty)}
        onPlayEndless={() => handleStartNewEndless(endlessDifficulty)}
        onInspectSolutions={() => setResultView('inspect')}
        onShareResult={handleShareResult}
      />
    );
  }

  return (
    <main className="min-h-dvh w-full flex-1 min-w-0 bg-transparent relative isolate overflow-x-clip text-slate-100 flex flex-col">
      <PokeGridBackdrop />
      {/* Decorative Subtle SVG Circuit Traces (Top-Right & Bottom-Left) */}
      <svg
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 w-full h-full opacity-[0.07] z-[2]"
        preserveAspectRatio="none"
        viewBox="0 0 1600 900"
      >
        <g stroke="#22D3EE" strokeWidth="1.2" fill="none">
          <path d="M1260 0 V70 L1320 130 H1480 L1540 190 V340" />
          <path d="M1380 0 V45 L1440 105 H1600" />
          <path d="M1600 620 H1480 L1410 690 V900" />
          <path d="M0 710 H110 L170 770 V900" />
          <path d="M240 0 V40 L290 90 H460" />
          <circle cx="1320" cy="130" r="3.5" fill="#22D3EE" />
          <circle cx="1540" cy="340" r="3.5" fill="#10B981" />
          <circle cx="170" cy="770" r="3.5" fill="#22D3EE" />
          <circle cx="460" cy="90" r="3.5" fill="#10B981" />
        </g>
      </svg>

      <div className="relative z-10 flex-1 w-full max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-5 flex flex-col gap-4">
        {/* Inspect Mode Return Pill (when inspecting solutions from Victory/Defeat summary) */}
        {mode !== 'battle' && finished && resultView === 'inspect' && (
          <div className="rounded-2xl bg-[#0d1422]/65 backdrop-blur-md border border-amber-400/40 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shadow-[0_8px_28px_rgba(0,0,0,0.4)]">
            <div className="text-xs font-bold text-slate-200">
              {solvedCount === GRID_CELL_COUNT
                ? 'Inspecting completed 9/9 matrix solutions — click any cell to explore every valid Pokémon.'
                : `Inspecting finished matrix (${solvedCount}/9 cleared) — click any cell to reveal valid Pokémon solutions.`}
            </div>
            <button
              type="button"
              data-testid="pokegrid-back-to-results-btn"
              onClick={() =>
                setResultView(solvedCount === GRID_CELL_COUNT ? 'victory' : 'defeat')
              }
              className="inline-flex items-center gap-1.5 px-4 min-h-[40px] rounded-full bg-gradient-to-r from-cyan-400 via-sky-300 to-amber-300 text-slate-950 font-black text-xs uppercase tracking-wider shadow-[0_0_16px_rgba(34,211,238,0.3)] cursor-pointer"
            >
              <span>
                ← {solvedCount === GRID_CELL_COUNT ? 'Back to Victory Summary' : 'Back to Results'}
              </span>
            </button>
          </div>
        )}

        {/* ROW 1: Top Utility Bar (Back to Hub + Centered Daily/Endless Switcher) */}
        <div className="grid grid-cols-[auto_1fr] sm:grid-cols-3 items-center gap-3">
          <div className="justify-self-start flex items-center gap-2">
            <BackButton
              label="Back to Hub"
              onNavigate={onNavigate}
              fallbackRoute="home"
              className="!rounded-xl !px-3.5 !py-2 !bg-[#0d1422]/60 !backdrop-blur-md !border-white/15 hover:!border-white/30"
            />
            <HowItWorksButton modeId="pokegrid" onNavigate={onNavigate} />
          </div>

          <div className="justify-self-end sm:justify-self-center">
            <div className="inline-flex items-center p-1 rounded-xl bg-[#0d1422]/60 backdrop-blur-md border border-white/15 shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
              <button
                type="button"
                onClick={() => handleSwitchMode('daily')}
                className={`inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-lg text-xs font-extrabold transition-all cursor-pointer ${
                  mode === 'daily'
                    ? 'bg-gradient-to-r from-emerald-500/25 to-teal-500/25 border border-emerald-400/75 text-emerald-100 shadow-[0_0_20px_rgba(16,185,129,0.32)]'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                <Clock className="w-3.5 h-3.5 text-emerald-300" />
                <span>Daily Matrix</span>
              </button>
              <button
                type="button"
                onClick={() => handleSwitchMode('battle')}
                className={`inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-lg text-xs font-extrabold transition-all cursor-pointer ${
                  mode === 'battle'
                    ? 'bg-gradient-to-r from-violet-500/30 to-cyan-500/25 border border-violet-400/75 text-violet-100 shadow-[0_0_20px_rgba(139,92,246,0.34)]'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                <Swords className="w-3.5 h-3.5 text-violet-300" />
                <span>Battle Modes</span>
              </button>
              <button
                type="button"
                onClick={() => handleSwitchMode('endless')}
                className={`inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-lg text-xs font-extrabold transition-all cursor-pointer ${
                  mode === 'endless'
                    ? 'bg-gradient-to-r from-cyan-500/25 to-violet-500/25 border border-cyan-400/75 text-cyan-100 shadow-[0_0_20px_rgba(34,211,238,0.3)]'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                <InfinityIcon className="w-3.5 h-3.5 text-cyan-300" />
                <span>Endless Practice</span>
              </button>
            </div>
          </div>

          <div className="flex justify-self-end items-center gap-2 text-[11px] font-semibold text-slate-300">
            <div className="hidden md:block">
              <AudioControls variant="compact" />
            </div>
            <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0d1422]/60 backdrop-blur-md border border-white/15 text-slate-100 shadow-[0_8px_24px_rgba(0,0,0,0.35)]">
              <User className="w-3.5 h-3.5 text-cyan-300" />
              <span className="font-bold">@{trainerHandle}</span>
              <span className="text-slate-400">(Lv. {trainerLevel})</span>
            </span>
            {loadingCatalog ? (
              <span className="hidden lg:inline-flex px-3 py-1.5 rounded-xl bg-[#0d1422]/60 backdrop-blur-md border border-cyan-400/35 text-cyan-200 animate-pulse">
                Syncing Pokédex...
              </span>
            ) : (
              <span className="hidden lg:inline-flex px-3 py-1.5 rounded-xl bg-[#0d1422]/60 backdrop-blur-md border border-white/15 text-slate-300 font-mono-num">
                {catalogSource === 'supabase' ? `${catalog.length.toLocaleString()} Pokédex Live` : `${catalog.length} Pokédex`}
              </span>
            )}
          </div>
        </div>

        {/* ROW 2: Brand Header + 5 Telemetry Stat Cards */}
        <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          {/* Left Branding */}
          <div className="flex items-center gap-3.5 min-w-0">
            <img
              src="/pokedropin-favicon.png"
              alt="PokéDropIn"
              className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl object-contain select-none pointer-events-none shrink-0 drop-shadow-[0_0_14px_rgba(34,211,238,0.35)]"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="font-display text-2xl sm:text-3xl lg:text-[34px] font-black tracking-tight text-white leading-none">
                  POKÉGRID
                </h1>
                <span className="sr-only">PokéGrid</span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] sm:text-[11px] font-black uppercase tracking-[0.14em] bg-emerald-500/18 backdrop-blur-md text-emerald-200 border border-emerald-400/55 shadow-[0_0_18px_rgba(16,185,129,0.22)]">
                  <span>|</span>
                  <span>LOGIC MATRIX</span>
                </span>
              </div>
              <p className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.18em] text-slate-300/90 mt-1.5">
                THE ULTIMATE POKÉMON LOGIC CHALLENGE
              </p>
            </div>
          </div>

          {/* Right 5 Telemetry Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 shrink-0">
            {/* 1. Guesses Left */}
            <div className="rounded-xl bg-[#0d1422]/60 backdrop-blur-md border border-white/15 px-3 py-2 flex flex-col items-center justify-center min-w-[108px] shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
              <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                Guesses Left:
              </span>
              <div className="font-mono-num text-base sm:text-lg font-black text-amber-300 leading-tight mt-0.5">
                {mode === 'daily' || mode === 'battle' || strictGuesses ? (
                  <>
                    {guessesRemaining}{' '}
                    <span className="text-xs font-bold text-slate-500">/ {MAX_GRID_GUESSES}</span>
                  </>
                ) : (
                  <span className="text-cyan-300">{guessesUsed} ∞</span>
                )}
              </div>
              <div className="flex items-center gap-1 mt-1" aria-hidden="true">
                {Array.from({ length: MAX_GRID_GUESSES }).map((_, idx) => {
                  const active =
                    mode === 'daily' || mode === 'battle' || strictGuesses
                      ? idx < guessesRemaining
                      : idx < Math.min(MAX_GRID_GUESSES, guessesUsed);
                  return (
                    <span
                      key={idx}
                      className={`w-1.5 h-1.5 rounded-full transition-colors ${
                        active ? 'bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.7)]' : 'bg-slate-700/90'
                      }`}
                    />
                  );
                })}
              </div>
            </div>

            {/* 2. Cells Cleared */}
            <div className="rounded-xl bg-[#0d1422]/60 backdrop-blur-md border border-white/15 px-3 py-2 flex flex-col items-center justify-center min-w-[108px] shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
              <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                Cells Cleared:
              </span>
              <div className="font-mono-num text-base sm:text-lg font-black text-cyan-300 leading-tight mt-0.5">
                {solvedCount}{' '}
                <span className="text-xs font-bold text-slate-500">/ {GRID_CELL_COUNT}</span>
              </div>
              <div className="flex items-center gap-1 mt-1" aria-hidden="true">
                {Array.from({ length: GRID_CELL_COUNT }).map((_, idx) => (
                  <span
                    key={idx}
                    className={`w-1.5 h-1.5 rounded-full transition-colors ${
                      idx < solvedCount
                        ? 'bg-cyan-400 shadow-[0_0_6px_rgba(34,211,238,0.75)]'
                        : 'bg-slate-700/90'
                    }`}
                  />
                ))}
              </div>
            </div>

            {/* 3-5. Rarity Score + Daily Streak + Next Daily UTC (Single 3-col row on mobile) */}
            <div className="col-span-2 sm:col-span-2 lg:col-span-3 grid grid-cols-3 gap-1.5 sm:gap-2">
              <div className="rounded-xl bg-slate-900/60 backdrop-blur-md border border-white/15 p-2 flex flex-col items-center justify-center shadow-[0_8px_24px_rgba(0,0,0,0.4)]">
                <span className="text-[8px] sm:text-[9px] font-bold uppercase tracking-wider text-slate-400">
                  Rarity
                </span>
                <div className="font-mono-num text-sm sm:text-lg font-black text-amber-300 leading-tight mt-0.5 inline-flex items-center gap-1">
                  <Star className="w-3 h-3 sm:w-3.5 sm:h-3.5 fill-amber-300 text-amber-300 shrink-0" />
                  <span>{rarityScore}</span>
                </div>
                <span className="hidden sm:inline text-[9px] text-slate-500 font-semibold leading-none mt-0.5">
                  lower = rarer
                </span>
              </div>

              <div className="rounded-xl bg-slate-900/60 backdrop-blur-md border border-white/15 p-2 flex flex-col items-center justify-center shadow-[0_8px_24px_rgba(0,0,0,0.4)]">
                <span className="text-[8px] sm:text-[9px] font-bold uppercase tracking-wider text-slate-400">
                  Streak
                </span>
                <div className="font-mono-num text-sm sm:text-lg font-black text-orange-300 leading-tight mt-0.5 inline-flex items-center gap-1">
                  <span>{stats.currentStreak}</span>
                  <Flame className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-orange-400 text-orange-400 shrink-0" />
                </div>
                <span className="text-[8px] sm:text-[9px] text-slate-500 font-semibold leading-none mt-0.5">
                  Best {stats.bestStreak}
                </span>
              </div>

              <div className="rounded-xl bg-slate-900/60 backdrop-blur-md border border-white/15 p-2 flex flex-col items-center justify-center shadow-[0_8px_24px_rgba(0,0,0,0.4)]">
                <span className="text-[8px] sm:text-[9px] font-bold uppercase tracking-wider text-slate-400">
                  Next UTC
                </span>
                <div className="font-mono-num text-xs sm:text-lg font-black text-cyan-200 leading-tight mt-1">
                  {formatCountdownMs(countdownMs)}
                </div>
              </div>
            </div>
          </div>
        </header>

        {/* Endless Practice Controls Strip */}
        {mode === 'endless' && (
          <div className="rounded-2xl bg-[#0d1422]/60 backdrop-blur-md border border-white/15 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] font-black uppercase tracking-[0.18em] text-cyan-300 mr-1">
                DIFFICULTY
              </span>
              {DIFFICULTY_TIERS.map((tier) => (
                <button
                  key={tier.id}
                  type="button"
                  onClick={() => handleStartNewEndless(tier.id)}
                  title={tier.description}
                  className={`px-3 py-1.5 rounded-lg text-xs font-extrabold border transition-all cursor-pointer ${
                    endlessDifficulty === tier.id
                      ? 'bg-cyan-500/20 border-cyan-300 text-cyan-100 shadow-[0_0_14px_rgba(34,211,238,0.28)]'
                      : 'bg-slate-900/90 border-slate-700/80 text-slate-400 hover:text-white'
                  }`}
                >
                  {tier.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setStrictGuesses((v) => !v)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                  strictGuesses
                    ? 'bg-emerald-500/15 border-emerald-400/55 text-emerald-200'
                    : 'bg-slate-900 border-slate-700 text-slate-300'
                }`}
              >
                {strictGuesses ? 'Strict 9 Guesses' : 'Free Play (∞)'}
              </button>
              <button
                type="button"
                onClick={() => handleStartNewEndless(endlessDifficulty)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-emerald-500 to-cyan-400 text-slate-950 text-xs font-black hover:brightness-110 transition-all cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>New Matrix</span>
              </button>
            </div>
          </div>
        )}

        {/* BATTLE MODE VIEWS: Mode Selection / Online Lobby / Post-Match Results */}
        {mode === 'battle' && battleLifecycle === BATTLE_LIFECYCLE.MODE_SELECTION && (
          <PokeGridModeSelection
            progression={battleProgression}
            onStartSoloMode={(modeId) => startBattleMatch({ modeId, opponentType: 'solo' })}
            onStartCpuMatch={({ modeId, difficulty }) =>
              startBattleMatch({ modeId, opponentType: 'cpu', cpuDifficulty: difficulty })
            }
            onOpenOnlineLobby={handleOpenOnlineLobby}
            onResetProgression={() => setBattleProgression(resetBattleProgressionTrack())}
            onSwitchToDaily={() => handleSwitchMode('daily')}
          />
        )}

        {mode === 'battle' &&
          (battleLifecycle === BATTLE_LIFECYCLE.ONLINE_MATCHMAKING ||
            battleLifecycle === BATTLE_LIFECYCLE.ONLINE_WAITING) && (
            <PokeGridOnlineLobby
              isRegistered={isRegistered}
              userId={user?.id}
              roomSnapshot={onlineRoomSnapshot}
              busy={onlineBusy}
              error={onlineError}
              onCreateRoom={handleCreateOnlineRoom}
              onJoinRoom={handleJoinOnlineRoom}
              onStartRoom={handleStartOnlineRoom}
              onCancelMatchmaking={handleCancelOnlineMatchmaking}
              onNavigateLogin={() => onNavigate?.('login')}
            />
          )}

        {mode === 'battle' && battleLifecycle === BATTLE_LIFECYCLE.RESULTS && postMatchSummary && (
          <PokeGridPostMatchScreen
            summary={postMatchSummary}
            onPlayNextRound={(nextModeId) =>
              startBattleMatch({ modeId: nextModeId, opponentType: 'solo' })
            }
            onStartCpuMatch={({ modeId, difficulty }) =>
              startBattleMatch({ modeId, opponentType: 'cpu', cpuDifficulty: difficulty })
            }
            onOpenOnlineLobby={handleOpenOnlineLobby}
            onBackToPokeGrid={() => {
              setBattleProgression(loadBattleProgressionState());
              setBattleLifecycle(BATTLE_LIFECYCLE.MODE_SELECTION);
            }}
            onInspectSolutions={() => setSolutionsCellIdx(0)}
          />
        )}

        {/* Active Battle Round Status Strip (Solo Normal/Long, VS CPU, or Online 1v1) */}
        {mode === 'battle' &&
          (battleLifecycle === BATTLE_LIFECYCLE.ROUND_IN_PROGRESS ||
            battleLifecycle === BATTLE_LIFECYCLE.ROUND_COMPLETED) &&
          battleSession && (
            <div className="rounded-2xl border border-white/15 bg-[#0d1422]/60 backdrop-blur-md px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="px-2.5 py-1 rounded-lg bg-violet-500/20 border border-violet-400/60 text-[11px] font-black uppercase tracking-wider text-violet-100">
                  {getBattleModeConfig(battleSession.modeId).title}
                </span>
                <span className="font-mono-num text-xs font-black text-cyan-200">
                  Round {battleSession.currentRoundIdx + 1} /{' '}
                  {getBattleModeConfig(battleSession.modeId).roundsCount}
                </span>
                <span className="text-xs text-slate-400 uppercase font-bold">
                  ({getBattleModeConfig(battleSession.modeId).roundDifficulties[battleSession.currentRoundIdx]})
                </span>
              </div>

              {battleSession.opponentType === 'cpu' && cpuRoundState && (
                <div className="flex flex-wrap items-center gap-2.5 text-xs">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-950/60 border border-emerald-400/50 text-emerald-200 font-bold">
                    <Bot className="w-3.5 h-3.5" />
                    {cpuRoundState.profile.trainerName}: {cpuRoundState.correctAnswers}/9 solved •{' '}
                    <strong className="font-mono-num text-white">{cpuRoundState.score} pts</strong>
                  </span>
                  {cpuRoundState.lastAction && (
                    <span className="text-[11px] text-slate-300">
                      {cpuRoundState.lastAction.correct
                        ? `Picked ${cpuRoundState.lastAction.pokemonName} (+${cpuRoundState.lastAction.points})`
                        : `Missed (${cpuRoundState.lastAction.pokemonName})`}
                    </span>
                  )}
                </div>
              )}

              {battleSession.opponentType === 'online' && onlineRoomSnapshot?.room && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-950/60 border border-sky-400/50 text-sky-200 font-bold">
                    <Globe2 className="w-3.5 h-3.5" />
                    Room {onlineRoomSnapshot.room.invite_code}
                  </span>
                  {(() => {
                    const opp = (onlineRoomSnapshot.players || []).find((p) => p.user_id !== user?.id);
                    return opp ? (
                      <span className="text-violet-200 font-bold">
                        {opp.display_name}: {opp.solved_count} solved • {opp.score} pts
                      </span>
                    ) : null;
                  })()}
                </div>
              )}

              {battleLifecycle === BATTLE_LIFECYCLE.ROUND_COMPLETED && (
                <button
                  type="button"
                  onClick={handleAdvanceBattleSeriesRound}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-400 to-violet-500 hover:brightness-110 text-slate-950 font-black text-xs uppercase tracking-wider shadow-[0_0_20px_rgba(34,211,238,0.35)] cursor-pointer"
                >
                  <span>
                    Proceed to Round {battleSession.currentRoundIdx + 2} /{' '}
                    {getBattleModeConfig(battleSession.modeId).roundsCount}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </div>
          )}

        {/* ROW 3: Main Two-Column Desktop Split (Left 3×3 Matrix + Right Persistent Selection Panel) */}
        {(mode !== 'battle' ||
          battleLifecycle === BATTLE_LIFECYCLE.ROUND_IN_PROGRESS ||
          battleLifecycle === BATTLE_LIFECYCLE.ROUND_COMPLETED) && (
        <section
          aria-label="PokéGrid 3 by 3 Matrix Workspace"
          className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_390px] 2xl:grid-cols-[minmax(0,1fr)_420px] gap-4 lg:gap-5 items-stretch"
        >
          {/* LEFT: 3×3 Logic Matrix (Fits cleanly inside 360px on mobile with aspect-square cells) */}
          <div className="flex flex-col justify-between gap-2.5 sm:gap-3 w-full max-w-[360px] sm:max-w-none mx-auto px-2 sm:px-0 overflow-x-clip pb-24 sm:pb-0">
            <div className="grid grid-cols-[3.5rem_repeat(3,minmax(0,1fr))] sm:grid-cols-[140px_repeat(3,minmax(0,1fr))] gap-1.5 sm:gap-3.5 items-stretch">
              {/* Open Top-Left Corner (matches reference architectural framing) */}
              <div className="flex flex-col items-center justify-center text-center px-1">
                <span className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500">
                  {mode === 'daily' ? dateKey : endlessDifficulty.toUpperCase()}
                </span>
              </div>

              {/* 3 Column Condition Headers */}
              {puzzle.cols.map((colC) => (
                <ColumnConditionHeader key={colC.id} constraint={colC} />
              ))}

              {/* 3 Rows × (Row Label + 3 Interactive Cells) */}
              {puzzle.rows.map((rowC, rIdx) => (
                <div key={rowC.id} className="contents">
                  <RowConditionHeader constraint={rowC} />

                  {puzzle.cols.map((colC, cIdx) => {
                    const cellIdx = rIdx * GRID_SIZE + cIdx;
                    const cell = cells[cellIdx];
                    const isSolved = Boolean(cell?.pokemon);
                    const isRare = isSolved && Number(cell.rarityPct) <= 5.0;
                    const isSelected = !finished && selectedCellIdx === cellIdx;
                    const isShaking = shakeCellIdx === cellIdx;
                    const isPopping = recentPopCellIdx === cellIdx;

                    const rowTypeAccent =
                      rowC.kind === 'type'
                        ? TYPE_VISUAL_THEME[rowC.typeKey]?.glowBorder
                        : null;

                    const isVictoryMatrix = finished && solvedCount === GRID_CELL_COUNT;
                    const missedHint = !isSolved && finished ? missedCellHintMap[cellIdx] : null;
                    const solvedCardStyle = isVictoryMatrix
                      ? 'bg-emerald-950/60 backdrop-blur-md border-emerald-300/95 shadow-[0_0_30px_rgba(16,185,129,0.34),inset_0_0_24px_rgba(250,204,21,0.12)]'
                      : isRare
                        ? 'bg-emerald-950/55 backdrop-blur-md border-emerald-300/90 shadow-[0_0_28px_rgba(16,185,129,0.32),inset_0_0_24px_rgba(34,211,238,0.14)]'
                        : `bg-[#0d1422]/70 backdrop-blur-md ${
                            rowTypeAccent ||
                            'border-emerald-400/75 shadow-[0_0_24px_rgba(16,185,129,0.22)]'
                          }`;

                    return (
                      <button
                        key={`${rowC.id}-${colC.id}`}
                        type="button"
                        data-grid-cell={cellIdx}
                        onClick={() => handleCellClick(cellIdx)}
                        className={`group relative rounded-xl sm:rounded-2xl aspect-square sm:aspect-auto sm:min-h-[154px] p-1.5 sm:p-3 flex flex-col justify-between text-left transition-all overflow-hidden cursor-pointer ${
                          isShaking ? 'pokegrid-cell-shake !border-rose-500 !bg-rose-950/45' : ''
                        } ${isPopping ? 'pokegrid-cell-pop' : ''} ${
                          isSolved
                            ? `border-[1.5px] ${solvedCardStyle}`
                            : isSelected
                              ? 'border-2 border-cyan-300/95 bg-cyan-500/15 backdrop-blur-md shadow-[0_0_32px_rgba(34,211,238,0.32),inset_0_0_24px_rgba(34,211,238,0.16)]'
                              : finished
                                ? 'border-2 border-dashed border-amber-400/65 bg-amber-950/30 backdrop-blur-md hover:border-violet-400/80 shadow-[0_0_20px_rgba(251,191,36,0.12)]'
                                : 'border border-white/15 bg-[#0d1422]/60 backdrop-blur-md hover:border-cyan-400/65 hover:bg-[#0d1422]/75 shadow-[0_8px_32px_rgba(0,0,0,0.45)]'
                        }`}
                      >
                        {isSolved ? (
                          <>
                            {isVictoryMatrix && (
                              <span
                                aria-hidden="true"
                                className="pointer-events-none absolute top-2 right-9 text-amber-300/90 animate-pulse"
                              >
                                <Sparkles className="w-3.5 h-3.5" />
                              </span>
                            )}
                            {/* Top Row: Name + #Dex + Green Checkmark */}
                            <div className="relative z-10 w-full flex items-start justify-between gap-1.5">
                              <div className="min-w-0">
                                <div className="font-display text-xs sm:text-sm font-black uppercase tracking-wide text-white truncate leading-tight">
                                  {cell.pokemon.display_name}
                                </div>
                                <div className="font-mono-num text-[10px] sm:text-[11px] font-bold text-slate-400 leading-tight">
                                  #{String(cell.pokemon.species_id || cell.pokemon.id).padStart(3, '0')}
                                </div>
                              </div>
                              <span className="w-5 h-5 rounded-full bg-emerald-500 text-slate-950 flex items-center justify-center shrink-0 shadow-[0_0_12px_rgba(16,185,129,0.6)]">
                                <Check className="w-3.5 h-3.5 stroke-[3]" />
                              </span>
                            </div>

                            {/* Centered High-Res Pokémon Artwork */}
                            <div className="relative z-10 flex-1 flex items-center justify-center my-0.5">
                              <img
                                src={getPokemonArtworkUrl(cell.pokemon)}
                                alt={cell.pokemon.display_name}
                                className="w-11 h-11 sm:w-24 sm:h-24 object-contain drop-shadow-[0_8px_16px_rgba(0,0,0,0.7)] transition-transform duration-300 group-hover:scale-105"
                              />
                            </div>

                            {/* Bottom Row: Status + Pick Rate | +Rarity */}
                            <div className="relative z-10 w-full flex items-end justify-between gap-1 pt-0.5">
                              <div className="min-w-0">
                                {isRare ? (
                                  <div className="text-[10px] sm:text-[11px] font-black uppercase tracking-wide text-amber-300 flex items-center gap-1 leading-tight">
                                    <Star className="w-3 h-3 fill-amber-300 text-amber-300 shrink-0" />
                                    <span className="truncate">RARE PICK!</span>
                                  </div>
                                ) : (
                                  <div className="text-[10px] sm:text-[11px] font-black uppercase tracking-wide text-emerald-300 leading-tight truncate">
                                    CORRECT MATCH
                                  </div>
                                )}
                                <div className="font-mono-num text-[10px] text-slate-300 font-semibold leading-tight mt-0.5">
                                  {Number(cell.rarityPct).toFixed(1)}% Pick Rate
                                </div>
                              </div>
                              <span className="font-mono-num text-[10px] sm:text-[11px] font-black text-emerald-300 whitespace-nowrap shrink-0">
                                +{Math.max(1, Math.round(Number(cell.rarityPct)))} Rarity
                              </span>
                            </div>
                          </>
                        ) : finished ? (
                          <div className="flex-1 w-full flex flex-col items-center justify-center text-center gap-1.5 px-1">
                            <div className="w-8 h-8 rounded-full border border-amber-400/60 bg-amber-500/15 flex items-center justify-center text-amber-300">
                              <ShieldAlert className="w-4 h-4" />
                            </div>
                            <span className="font-display text-[11px] font-black uppercase tracking-wider text-amber-300">
                              ✗ MISSED
                            </span>
                            <span className="text-[10px] text-slate-200 leading-snug line-clamp-2">
                              {missedHint?.examples?.length
                                ? `${missedHint.examples.slice(0, 2).join(' or ')} would fit!`
                                : `${puzzle.cellCounts?.[cellIdx] ?? '?'} valid Pokémon`}
                            </span>
                            <span className="text-[9px] font-bold uppercase tracking-wider text-cyan-300/90">
                              Click for answers
                            </span>
                          </div>
                        ) : (
                          <div className="flex-1 w-full min-w-0 flex flex-col items-center justify-center text-center gap-1 sm:gap-1.5 px-0.5 sm:px-1">
                            <div
                              className={`w-7 h-7 sm:w-10 sm:h-10 rounded-full border-2 flex items-center justify-center transition-all shrink-0 ${
                                isSelected
                                  ? 'border-cyan-300 bg-cyan-400/20 text-cyan-200 shadow-[0_0_20px_rgba(34,211,238,0.5)] scale-105'
                                  : 'border-slate-500/70 bg-slate-900/70 text-slate-300 group-hover:border-cyan-400 group-hover:text-cyan-200'
                              }`}
                            >
                              <Plus className="w-4 h-4 sm:w-5 sm:h-5 stroke-[2.5]" />
                            </div>
                            <div className="hidden sm:block font-display text-xs font-black uppercase tracking-wider text-white leading-tight truncate w-full">
                              SELECT POKÉMON
                            </div>
                            <div
                              className={`text-[10px] sm:text-[11px] leading-tight truncate max-w-full ${
                                isSelected ? 'text-cyan-200 font-semibold' : 'text-slate-400'
                              }`}
                            >
                              {isSelected
                                ? formatActiveNeedsPrompt(rowC, colC)
                                : formatShortIntersectionPrompt(rowC, colC)}
                            </div>
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>

            {/* Live Feedback / Immaculate Celebration Banner */}
            {(feedback || finished) && (
              <div
                className={`rounded-xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-bold ${
                  finished && solvedCount === 9
                    ? 'bg-gradient-to-r from-emerald-950/75 via-teal-950/60 to-amber-950/50 border-emerald-400/70 text-emerald-100 shadow-[0_0_26px_rgba(16,185,129,0.22)]'
                    : feedback?.tone === 'error'
                      ? 'bg-rose-950/55 border-rose-500/55 text-rose-200'
                      : feedback?.tone === 'success'
                        ? 'bg-emerald-950/55 border-emerald-400/55 text-emerald-200'
                        : 'bg-cyan-950/50 border-cyan-400/45 text-cyan-100'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  {finished && solvedCount === 9 ? (
                    <Trophy className="w-4 h-4 text-amber-300 shrink-0" />
                  ) : feedback?.tone === 'error' ? (
                    <ShieldAlert className="w-4 h-4 text-rose-300 shrink-0" />
                  ) : feedback?.tone === 'success' ? (
                    <Sparkles className="w-4 h-4 text-emerald-300 shrink-0" />
                  ) : (
                    <Info className="w-4 h-4 text-cyan-300 shrink-0" />
                  )}
                  <span className="truncate sm:whitespace-normal">
                    {finished
                      ? solvedCount === 9
                        ? `IMMACULATE CLEAR! (9/9) — Final Rarity Score ${rarityScore}.`
                        : surrendered
                          ? `Solutions Revealed (${solvedCount}/9 Cleared) — Click any cell to explore valid Pokémon.`
                          : `Matrix Complete (${solvedCount}/9 Cleared) — Final Rarity Score ${rarityScore}.`
                      : feedback?.text}
                  </span>
                </div>
                {finished && mode === 'daily' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleSwitchMode('battle')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-500/20 border border-violet-400/55 text-[11px] font-black text-violet-100 hover:bg-violet-500/30 cursor-pointer"
                    >
                      <Swords className="w-3 h-3" />
                      Battle Modes
                    </button>
                    <button
                      type="button"
                      onClick={() => handleStartNewEndless(endlessDifficulty)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/55 text-[11px] font-black text-emerald-200 hover:bg-emerald-500/30 cursor-pointer"
                    >
                      <InfinityIcon className="w-3 h-3" />
                      Play Endless
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* RIGHT: Victory/Defeat Result Panel when finished, or Persistent Selection Panel while playing */}
          <div className={finished && mode !== 'battle' ? 'block' : 'hidden xl:block'}>
            {finished && mode !== 'battle' ? (
              <PokeGridResultPanel
                puzzle={puzzle}
                cells={cells}
                catalog={catalog}
                mode={mode}
                solvedCount={solvedCount}
                rarityScore={rarityScore}
                elapsedSeconds={elapsedSeconds}
                rewards={liveRewardPreview}
                stats={stats}
                copiedShare={copiedShare}
                onPlayAgain={() => handleStartNewEndless(endlessDifficulty)}
                onPlayEndless={() => handleStartNewEndless(endlessDifficulty)}
                onOpenBattleModes={() => handleSwitchMode('battle')}
                onInspectSolutions={() => setSolutionsCellIdx(0)}
                onShareResult={handleShareResult}
                onBackToGrid={() => handleSwitchMode('daily')}
              />
            ) : (
              <PokeGridSelectionPanel
                puzzle={puzzle}
                selectedCellIdx={selectedCellIdx}
                catalog={catalog}
                usedPokemonIds={usedPokemonIds}
                mode={mode === 'battle' ? 'daily' : mode}
                communityStats={communityStats}
                finished={finished}
                onSelectPokemon={handleSelectPokemonForCell}
                onOpenSolutions={(idx) => setSolutionsCellIdx(idx)}
              />
            )}
          </div>
        </section>
        )}

        {/* ROW 4: Bottom Game Control Bar */}
        {(mode !== 'battle' ||
          battleLifecycle === BATTLE_LIFECYCLE.ROUND_IN_PROGRESS ||
          battleLifecycle === BATTLE_LIFECYCLE.ROUND_COMPLETED) && (
        <footer
          aria-label="PokéGrid game control bar"
          className="mt-auto rounded-2xl border border-white/15 bg-[#0d1422]/65 backdrop-blur-md px-4 py-3 shadow-[0_8px_32px_rgba(0,0,0,0.45)] flex flex-col lg:flex-row lg:items-center justify-between gap-3.5"
        >
          {/* Left: Immaculate Clear Progress Bar */}
          <div className="min-w-[220px] lg:max-w-[270px] w-full">
            <div className="flex items-center justify-between text-[11px] font-bold">
              <span className="uppercase tracking-wider text-slate-300">
                IMMACULATE CLEAR PROGRESS:{' '}
                <strong className="font-mono-num text-white">
                  {solvedCount} / {GRID_CELL_COUNT}
                </strong>
              </span>
              <span className="text-slate-400 font-semibold">
                ({mode === 'daily' || strictGuesses ? `${guessesRemaining} Guesses Left` : `${guessesUsed} Used`})
              </span>
            </div>
            <div className="grid grid-cols-9 gap-1 mt-1.5" aria-hidden="true">
              {Array.from({ length: GRID_CELL_COUNT }).map((_, idx) => {
                const filled = idx < solvedCount;
                return (
                  <div
                    key={idx}
                    className={`h-2 rounded-full transition-all duration-300 ${
                      filled
                        ? 'bg-gradient-to-r from-cyan-400 to-emerald-400 shadow-[0_0_8px_rgba(34,211,238,0.65)]'
                        : 'bg-slate-800 border border-slate-700/70'
                    }`}
                  />
                );
              })}
            </div>
          </div>

          {/* Center: Primary Action Buttons */}
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={handleInspectSolutionsClick}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-extrabold transition-all cursor-pointer ${
                finished
                  ? 'bg-sky-500/20 border-sky-400/70 text-sky-100 hover:bg-sky-500/30 shadow-[0_0_16px_rgba(56,189,248,0.22)]'
                  : 'bg-white/[0.06] border-white/20 text-sky-100 hover:border-sky-400 hover:text-white'
              }`}
            >
              <Info className="w-3.5 h-3.5 text-sky-300" />
              <span>Inspect Solutions</span>
            </button>

            <button
              type="button"
              onClick={handleShareResult}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:brightness-110 border border-emerald-300/70 text-slate-950 text-xs font-black shadow-[0_0_20px_rgba(16,185,129,0.3)] transition-all cursor-pointer"
            >
              {copiedShare ? <Copy className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
              <span>{copiedShare ? 'Copied Grid!' : 'Share Result'}</span>
            </button>

            {!finished ? (
              <button
                type="button"
                onClick={() => finalizePuzzle(cells, guessesUsed, true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-950/65 hover:bg-rose-900/75 border border-rose-500/65 text-rose-200 hover:text-white text-xs font-extrabold transition-all cursor-pointer"
              >
                <Flag className="w-3.5 h-3.5 text-rose-300" />
                <span>Give Up &amp; Reveal Solutions</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleStartNewEndless(endlessDifficulty)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/65 text-cyan-100 text-xs font-extrabold transition-all cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{mode === 'endless' ? 'Next Endless Matrix' : 'Play Endless Matrix'}</span>
              </button>
            )}
          </div>

          {/* Right: Daily / Endless Rewards Readout */}
          <div className="flex flex-col lg:items-end justify-center text-[11px]">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
              {mode === 'daily' ? (finished ? 'DAILY REWARDS EARNED:' : 'DAILY REWARDS:') : 'ENDLESS REWARDS:'}
            </span>
            <div className="flex flex-wrap items-center lg:justify-end gap-x-2.5 gap-y-1 mt-0.5 font-bold">
              <span className="inline-flex items-center gap-1 text-amber-200">
                <span>+{liveRewardPreview.xp} Trainer XP</span>
                <Zap className="w-3 h-3 text-amber-300 fill-amber-300" />
              </span>
              {mode === 'daily' && (
                <>
                  <span className="text-slate-600">|</span>
                  <span className="inline-flex items-center gap-1 text-amber-200">
                    <span>+{liveRewardPreview.pokecoins} PokéCoins</span>
                    <Coins className="w-3 h-3 text-amber-300" />
                  </span>
                </>
              )}
              <span className="text-slate-600">|</span>
              <span className="inline-flex items-center gap-1 text-slate-300">
                <Award className="w-3 h-3 text-amber-300" />
                <span>Complete streak for bonus</span>
              </span>
            </div>
          </div>
        </footer>
        )}
      </div>

      {/* Responsive Mobile & Tablet Slide-Up Selection Sheet (< 1280px) */}
      {mobilePickerOpen && !finished && (
        <div
          className="xl:hidden fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile Pokémon selection drawer"
          onClick={() => setMobilePickerOpen(false)}
        >
          <div
            className="pokegrid-sheet-up w-full sm:max-w-lg max-h-[85vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <PokeGridSelectionPanel
              puzzle={puzzle}
              selectedCellIdx={selectedCellIdx}
              catalog={catalog}
              usedPokemonIds={usedPokemonIds}
              mode={mode === 'battle' ? 'daily' : mode}
              communityStats={communityStats}
              finished={finished}
              autoFocusSearch
              onSelectPokemon={handleSelectPokemonForCell}
              onOpenSolutions={(idx) => {
                setMobilePickerOpen(false);
                setSolutionsCellIdx(idx);
              }}
              onClose={() => setMobilePickerOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Post-Game Solutions Explorer Modal */}
      <PokeGridSolutionsModal
        isOpen={solutionsCellIdx != null}
        puzzle={puzzle}
        catalog={catalog}
        cells={cells}
        initialCellIdx={solutionsCellIdx ?? 0}
        onClose={() => setSolutionsCellIdx(null)}
      />
    </main>
  );
}
