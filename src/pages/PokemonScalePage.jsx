import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Flame,
  Globe2,
  Loader2,
  MessageSquare,
  RefreshCw,
  Settings,
  Shield,
  Users,
} from 'lucide-react';
import AudioControls from '../components/AudioControls.tsx';
import BackButton from '../components/BackButton.jsx';
import HowItWorksButton from '../components/tutorials/HowItWorksButton.jsx';
import RealtimeStatusBadge from '../components/RealtimeStatusBadge.tsx';
import ScaleGameplayView from '../components/scale/ScaleGameplayView.jsx';
import ScaleResultsView from '../components/scale/ScaleResultsView.jsx';
import ScaleSetupFlow from '../components/scale/ScaleSetupFlow.jsx';
import { getAvatarUrl } from '../data/avatars.js';
import { useAuth } from '../hooks/useAuth.jsx';
import { usePokemonStorage } from '../hooks/usePokemonStorage.jsx';
import { useProgression } from '../hooks/useProgression.jsx';
import { computePokeScaleCrossModeRewards } from '../utils/crossModeEconomy.js';
import {
  DEFAULT_SCALE_CONFIG,
  buildLocalMatchResults,
  createLocalScaleMatchState,
  filterScalePool,
  mergeScaleConfig,
  proceedToNextLocalRound,
  resumeFromHandoff,
  submitLocalScaleGuess,
} from '../scale/scaleEngine.js';
import {
  clearActiveLocalScaleMatch,
  loadActiveLocalScaleMatch,
  loadSoloScaleProgress,
  recordSoloScaleProgress,
  saveActiveLocalScaleMatch,
} from '../scale/scalePresets.js';
import {
  advanceScaleRoundOnline,
  cancelScaleMatchmaking,
  createScaleRoom,
  fetchScaleCatalogue,
  fetchScaleMatchState,
  joinScaleMatchmaking,
  joinScaleRoom,
  pollScaleMatchmaking,
  revealScaleClueOnline,
  setScalePlayerReady,
  startScaleMatch,
  submitScaleGuessOnline,
  subscribeScaleRoom,
} from '../services/scaleService.js';
import { playSound } from '../services/soundManager.js';
import { isSupabaseConfigured } from '../services/supabaseClient.js';

const SCALE_UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function readScaleRoomQueryParam() {
  if (typeof window === 'undefined') return null;
  try {
    const qs = new URLSearchParams(window.location.search || '');
    const room = qs.get('room') || qs.get('code') || '';
    return room.trim() || null;
  } catch {
    return null;
  }
}

export default function PokemonScalePage({ param = null, onNavigate }) {
  const { user, activeTrainer, isRegistered, continueAsGuest, guestSession } = useAuth();
  const { grantCrossModeReward } = usePokemonStorage();
  const { submitMatchResult } = useProgression();
  const rewardedScaleIdsRef = useRef(new Set());
  const [catalogue, setCatalogue] = useState([]);
  const [catalogueLoading, setCatalogueLoading] = useState(true);

  const [screen, setScreen] = useState(() => {
    if (!param && loadActiveLocalScaleMatch()) return 'local_play';
    return 'setup';
  }); // 'setup' | 'local_play' | 'online_lobby' | 'online_play' | 'results'
  const [localState, setLocalState] = useState(() => {
    if (param) return null;
    return loadActiveLocalScaleMatch();
  });
  const [localError, setLocalError] = useState(null);

  const [onlineRoomId, setOnlineRoomId] = useState(() => param || readScaleRoomQueryParam() || null);
  const [onlineState, setOnlineState] = useState(null);
  const [onlineBusy, setOnlineBusy] = useState(false);
  const [onlineError, setOnlineError] = useState(null);
  const [onlineRealtimeStatus, setOnlineRealtimeStatus] = useState('connecting');
  const [onlineRevealedClues, setOnlineRevealedClues] = useState(0);
  const [copiedInvite, setCopiedInvite] = useState(false);

  const [matchmakingState, setMatchmakingState] = useState({ status: 'idle', error: null });
  const [soloStats, setSoloStats] = useState(() => loadSoloScaleProgress());
  const [enabledAttrCount, setEnabledAttrCount] = useState(
    DEFAULT_SCALE_CONFIG.enabledAttributes.length
  );
  const soloRecordedRef = useRef(null);
  const advancingRoundRef = useRef(false);

  const unsubScaleRef = useRef(null);
  const mmPollRef = useRef(null);

  // Load full normalized Pokédex pool for search, filters & local play
  useEffect(() => {
    let alive = true;
    setCatalogueLoading(true);
    fetchScaleCatalogue()
      .then((list) => {
        if (alive) setCatalogue(list || []);
      })
      .finally(() => {
        if (alive) setCatalogueLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const syncScaleRoomUrl = useCallback(
    (roomId) => {
      if (typeof onNavigate === 'function') {
        onNavigate('scale', roomId || null, { replace: true });
      } else if (typeof window !== 'undefined' && window.history?.replaceState) {
        window.history.replaceState({}, '', roomId ? `/scale/${roomId}` : '/scale');
      }
    },
    [onNavigate]
  );

  const applyOnlineSnapshot = useCallback((next) => {
    if (!next) return;
    setOnlineState(next);
    const serverClues = Number(
      next?.roundMetadata?.revealedCluesCount ??
        next?.currentRound?.revealed_clues_count ??
        0
    );
    if (Number.isFinite(serverClues)) {
      setOnlineRevealedClues(serverClues);
    }
    if (next?.match?.phase === 'match_complete') {
      setScreen('results');
    } else if (next?.room?.status === 'active') {
      setScreen('online_play');
    } else if (next?.room?.id) {
      setScreen('online_lobby');
    }
  }, []);

  const attachRealtime = useCallback(
    (roomId) => {
      unsubScaleRef.current?.();
      unsubScaleRef.current = subscribeScaleRoom(roomId, {
        presence: user?.id
          ? {
              userId: user.id,
              displayName: activeTrainer?.displayName || 'Trainer',
              role: 'player',
            }
          : null,
        onStatusChange: (nextStatus) => {
          setOnlineRealtimeStatus(nextStatus);
        },
        onError: (msg) => {
          setOnlineError(msg);
        },
        onBroadcast: (event, payload) => {
          if (event === 'clue_revealed' && Number.isFinite(Number(payload?.count))) {
            setOnlineRevealedClues((prev) => Math.max(prev, Number(payload.count)));
          }
        },
        onStateRefresh: () => {
          fetchScaleMatchState(roomId)
            .then((next) => applyOnlineSnapshot(next))
            .catch((err) => {
              console.error('[ScaleRealtime] snapshot resync failed:', err);
            });
        },
      });
    },
    [user?.id, activeTrainer?.displayName, applyOnlineSnapshot]
  );

  const refreshOnlineState = useCallback(
    async (roomId, { attach = true } = {}) => {
      try {
        const next = await fetchScaleMatchState(roomId);
        applyOnlineSnapshot(next);
        if (attach) attachRealtime(roomId);
        setOnlineError(null);
      } catch (err) {
        setOnlineError(err.message);
      }
    },
    [applyOnlineSnapshot, attachRealtime]
  );

  // Reconnect into online room automatically when deep-linked `/scale/<roomId>` or `/scale?room=<id|code>`
  useEffect(() => {
    const deepParam = param || readScaleRoomQueryParam();
    if (!deepParam || !isSupabaseConfigured()) {
      return () => {
        unsubScaleRef.current?.();
        if (mmPollRef.current) clearInterval(mmPollRef.current);
      };
    }

    let cancelled = false;
    (async () => {
      try {
        await ensureOnlineSession();
        if (cancelled) return;
        if (SCALE_UUID_RE.test(deepParam)) {
          setOnlineRoomId(deepParam);
          await refreshOnlineState(deepParam);
        } else {
          // Invite code deep-link `/scale?room=AB12CD`
          const joined = await joinScaleRoom(deepParam);
          if (cancelled) return;
          const rId = joined?.room?.id;
          if (rId) {
            setOnlineRoomId(rId);
            syncScaleRoomUrl(rId);
            await refreshOnlineState(rId);
          }
        }
      } catch (err) {
        if (!cancelled) setOnlineError(err.message);
      }
    })();

    return () => {
      cancelled = true;
      unsubScaleRef.current?.();
      if (mmPollRef.current) clearInterval(mmPollRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [param]);

  // Safety fallback polling ONLY when Realtime is not yet connected during an active online room
  useEffect(() => {
    if (!onlineRoomId || (screen !== 'online_lobby' && screen !== 'online_play')) {
      return undefined;
    }
    if (onlineRealtimeStatus === 'connected') return undefined;
    const pollId = setInterval(() => {
      refreshOnlineState(onlineRoomId, { attach: false });
    }, 3000);
    return () => clearInterval(pollId);
  }, [onlineRoomId, screen, onlineRealtimeStatus, refreshOnlineState]);

  // Rehydrate eligible/searchable pools after page refresh when catalogue loads
  useEffect(() => {
    if (!catalogue || catalogue.length === 0) return;
    setLocalState((prev) => {
      if (!prev || (Array.isArray(prev.eligiblePool) && prev.eligiblePool.length > 0)) {
        return prev;
      }
      const cfg = mergeScaleConfig(prev.config || {});
      const eligiblePool = filterScalePool(catalogue, cfg);
      const searchablePool = cfg.restrictGuessesToPool ? eligiblePool : catalogue;
      return {
        ...prev,
        config: cfg,
        eligiblePool,
        searchablePool,
      };
    });
  }, [catalogue]);

  // Persist active Solo / 2P One-Device match cleanly across browser refreshes
  useEffect(() => {
    if (!localState) return;
    saveActiveLocalScaleMatch(localState);
  }, [localState]);

  // Start Solo or Two Players — One Device match
  const handleStartLocalGame = ({ mode, config, players }) => {
    setLocalError(null);
    soloRecordedRef.current = null;
    try {
      const created = createLocalScaleMatchState({
        mode,
        config,
        catalogue,
        players,
      });
      playSound('battleStart', { forceGesture: true });
      saveActiveLocalScaleMatch(created);
      setLocalState(created);
      setScreen('local_play');
    } catch (err) {
      setLocalError(err.message);
    }
  };

  const handleLocalGuess = (pokemon) => {
    if (!localState) return false;
    setLocalError(null);
    const res = submitLocalScaleGuess(localState, pokemon);
    if (!res.ok) {
      setLocalError(res.reason);
      return false;
    }
    if (res.entry?.isExactMatch) {
      playSound('matchVictory', { forceGesture: true });
    } else if ((res.entry?.heatScore || 0) >= 80) {
      playSound('auctionWin', { forceGesture: true });
    }
    setLocalState(res.nextState);
    return true;
  };

  const handleLocalTimeout = () => {
    if (!localState) return;
    const res = submitLocalScaleGuess(localState, null, { timedOut: true });
    if (res.ok) setLocalState(res.nextState);
  };

  const handleLocalNextRound = () => {
    if (!localState) return;
    const next = proceedToNextLocalRound(localState);
    setLocalState(next);
    if (next.phase === 'match_complete') {
      const p = next.players[0];
      if (next.mode === 'solo' && soloRecordedRef.current !== next.id) {
        soloRecordedRef.current = next.id;
        setSoloStats(
          recordSoloScaleProgress({
            score: p.score,
            correctCount: p.correctCount,
            totalRounds: next.totalRounds,
            bestHeatOverall: p.bestHeatOverall,
          })
        );
      }
      if (p) {
        const rewardKey = `scale-local:${next.id}`;
        if (!rewardedScaleIdsRef.current.has(rewardKey)) {
          rewardedScaleIdsRef.current.add(rewardKey);
          const scaleDrop = computePokeScaleCrossModeRewards({
            correctCount: Number(p.correctCount || 0),
            totalRounds: next.totalRounds,
            isOnline: false,
          });
          if (scaleDrop.coins > 0 || Object.keys(scaleDrop.items).length > 0) {
            grantCrossModeReward({
              coins: scaleDrop.coins,
              items: scaleDrop.items,
              title: scaleDrop.title,
              dailyStepId: 'step_3_battle',
            });
          }
        }
        submitMatchResult({
          mode: 'pokemon_scale',
          matchId: rewardKey,
          isCpu: next.mode === 'solo',
          isOneDevice: next.mode === 'pass_and_play',
          didWin: Number(p.correctCount || 0) > 0,
          scaleCorrectCount: Number(p.correctCount || 0),
        });
      }
      setScreen('results');
    }
  };

  // Online Room Create / Join / Ready / Start
  const ensureOnlineSession = async () => {
    if (!isSupabaseConfigured()) {
      throw new Error('Supabase is not configured in this environment. Try Solo Practice or 2P One-Device mode!');
    }
    if (user?.id) return user;
    const res = await continueAsGuest(activeTrainer?.displayName || guestSession?.displayName || 'ScaleGuest');
    if (res?.needsAuthForOnline || !res?.user?.id) {
      throw new Error(
        res?.message || 'Online multiplayer requires signing in or enabling Supabase Anonymous Auth.'
      );
    }
    return res.user;
  };

  const handleCreateOnlineRoom = async ({ roomName, config, multiplayerFormat, maxPlayers }) => {
    setOnlineError(null);
    setOnlineBusy(true);
    try {
      await ensureOnlineSession();
      const res = await createScaleRoom({
        roomName,
        config,
        multiplayerFormat,
        maxPlayers,
      });
      const rId = res?.room?.id;
      if (rId) {
        setOnlineRoomId(rId);
        syncScaleRoomUrl(rId);
        await refreshOnlineState(rId);
      }
    } catch (err) {
      setOnlineError(err.message);
    } finally {
      setOnlineBusy(false);
    }
  };

  const handleJoinOnlineRoom = async (code) => {
    setOnlineError(null);
    setOnlineBusy(true);
    try {
      await ensureOnlineSession();
      const res = await joinScaleRoom(code);
      const rId = res?.room?.id;
      if (rId) {
        setOnlineRoomId(rId);
        syncScaleRoomUrl(rId);
        await refreshOnlineState(rId);
      }
    } catch (err) {
      setOnlineError(err.message);
    } finally {
      setOnlineBusy(false);
    }
  };

  const handleStartMatchmaking = async (config) => {
    setMatchmakingState({ status: 'searching', error: null });
    setOnlineError(null);
    try {
      await ensureOnlineSession();
      const res = await joinScaleMatchmaking({
        multiplayerFormat: config.multiplayerFormat,
        difficulty: config.difficulty,
        config,
      });
      if (res?.status === 'matched' && res?.room_id) {
        setMatchmakingState({ status: 'matched', error: null });
        setOnlineRoomId(res.room_id);
        syncScaleRoomUrl(res.room_id);
        await refreshOnlineState(res.room_id);
        return;
      }
      if (mmPollRef.current) clearInterval(mmPollRef.current);
      mmPollRef.current = setInterval(async () => {
        try {
          const poll = await pollScaleMatchmaking();
          if (poll?.status === 'matched' && poll?.room_id) {
            clearInterval(mmPollRef.current);
            setMatchmakingState({ status: 'matched', error: null });
            setOnlineRoomId(poll.room_id);
            syncScaleRoomUrl(poll.room_id);
            await refreshOnlineState(poll.room_id);
          } else if (poll?.status === 'cancelled' || poll?.status === 'expired') {
            clearInterval(mmPollRef.current);
            setMatchmakingState({ status: 'idle', error: 'Matchmaking queue expired.' });
          }
        } catch {
          // Transient polling ignore
        }
      }, 2200);
    } catch (err) {
      setMatchmakingState({ status: 'idle', error: err.message });
    }
  };

  const handleCancelMatchmaking = async () => {
    if (mmPollRef.current) clearInterval(mmPollRef.current);
    setMatchmakingState({ status: 'idle', error: null });
    await cancelScaleMatchmaking().catch(() => {});
  };

  const handleOnlineGuess = async (mon) => {
    if (!onlineRoomId || onlineBusy) return false;
    setOnlineError(null);
    setOnlineBusy(true);
    try {
      const next = await submitScaleGuessOnline(onlineRoomId, mon.id, false);
      applyOnlineSnapshot(next);
      unsubScaleRef.current?.sendBroadcast?.('guess_submitted', {
        roomId: onlineRoomId,
        playerId: user?.id,
        round: next?.match?.current_round,
      });
      const myLatest = (next?.guesses || [])
        .filter((g) => g.player_id === user?.id)
        .sort((a, b) => (b.attempt_number || 0) - (a.attempt_number || 0))[0];
      if (myLatest?.is_exact_match) playSound('matchVictory', { forceGesture: true });
      else if ((myLatest?.heat_score || 0) >= 80) playSound('auctionWin', { forceGesture: true });
      return true;
    } catch (err) {
      setOnlineError(err.message);
      return false;
    } finally {
      setOnlineBusy(false);
    }
  };

  const handleOnlineRevealClue = async () => {
    if (!onlineRoomId) return;
    const optimisticNext = Math.min(3, onlineRevealedClues + 1);
    setOnlineRevealedClues(optimisticNext);
    try {
      const next = await revealScaleClueOnline(onlineRoomId);
      applyOnlineSnapshot(next);
      const count = Number(
        next?.roundMetadata?.revealedCluesCount ??
          next?.currentRound?.revealed_clues_count ??
          optimisticNext
      );
      unsubScaleRef.current?.sendBroadcast?.('clue_revealed', {
        roomId: onlineRoomId,
        count,
      });
    } catch (err) {
      // Keep local clue reveal smooth even if migration 058 hasn't been applied yet
      console.error('[ScaleRealtime] reveal_scale_clue fallback:', err);
      unsubScaleRef.current?.sendBroadcast?.('clue_revealed', {
        roomId: onlineRoomId,
        count: optimisticNext,
      });
    }
  };

  const handleOnlineTimeout = async () => {
    if (!onlineRoomId) return;
    try {
      const next = await submitScaleGuessOnline(onlineRoomId, 1, true);
      applyOnlineSnapshot(next);
      unsubScaleRef.current?.sendBroadcast?.('guess_submitted', {
        roomId: onlineRoomId,
        playerId: user?.id,
        timedOut: true,
      });
    } catch {
      // Ignore if round already resolved
    }
  };

  const handleOnlineNextRound = async () => {
    if (!onlineRoomId || advancingRoundRef.current) return;
    advancingRoundRef.current = true;
    setOnlineBusy(true);
    try {
      const next = await advanceScaleRoundOnline(onlineRoomId);
      setOnlineRevealedClues(0);
      applyOnlineSnapshot(next);
      unsubScaleRef.current?.sendBroadcast?.('round_advanced', {
        roomId: onlineRoomId,
        round: next?.match?.current_round,
      });
    } catch (err) {
      setOnlineError(err.message);
    } finally {
      setOnlineBusy(false);
      advancingRoundRef.current = false;
    }
  };

  useEffect(() => {
    if (onlineState?.match?.phase !== 'match_complete' || !onlineState?.match?.id) return;
    const me = (onlineState.players || []).find((p) => p.player_id === user?.id);
    const correctCount = Number(me?.correct_count || 0);
    const rewardKey = `scale-online:${onlineState.match.id}`;
    if (!rewardedScaleIdsRef.current.has(rewardKey)) {
      rewardedScaleIdsRef.current.add(rewardKey);
      const scaleDrop = computePokeScaleCrossModeRewards({
        correctCount,
        totalRounds: Number(onlineState.match.total_rounds || 1),
        isOnline: true,
      });
      if (scaleDrop.coins > 0 || Object.keys(scaleDrop.items).length > 0) {
        grantCrossModeReward({
          coins: scaleDrop.coins,
          items: scaleDrop.items,
          title: scaleDrop.title,
          dailyStepId: 'step_3_battle',
        });
      }
    }
    submitMatchResult({
      mode: 'pokemon_scale',
      matchId: rewardKey,
      roomId: onlineRoomId,
      isOnline: true,
      didWin: correctCount > 0,
      scaleCorrectCount: correctCount,
    });
  }, [onlineState?.match?.phase, onlineState?.match?.id, onlineState?.match?.total_rounds, onlineState?.players, onlineRoomId, user?.id, submitMatchResult, grantCrossModeReward]);

  // Build results for either local or online finished match
  const computedResults = useMemo(() => {
    if (screen !== 'results') return null;
    if (localState && localState.phase === 'match_complete') {
      return buildLocalMatchResults(localState);
    }
    if (onlineState?.match?.phase === 'match_complete') {
      const rankings = [...(onlineState.players || [])]
        .map((p) => ({
          id: p.player_id,
          name: p.display_name,
          score: p.score,
          correctCount: p.correct_count,
          totalAttempts: p.total_attempts,
          avgHeat: p.heat_count > 0 ? Math.round(p.heat_sum / p.heat_count) : 0,
          bestHeatOverall: p.best_heat_overall,
        }))
        .sort((a, b) => b.score - a.score || b.correctCount - a.correctCount);
      const tied = rankings.length > 1 && rankings[0].score === rankings[1].score;
      return {
        winner: tied ? null : rankings[0],
        isTie: tied,
        rankings,
        totalRounds: onlineState.match.total_rounds,
        roundSummaries: (onlineState.roundHistory || []).map((r) => ({
          roundNumber: r.round_number,
          secret: r.revealed_secret_json,
          playerResults: r.winner_player_id ? [{ found: true }] : [],
        })),
      };
    }
    return null;
  }, [screen, localState, onlineState]);

  const wrapWithScaleBackdrop = (content) => (
    <div className="relative min-h-dvh w-full flex-1 min-w-0 bg-transparent overflow-x-clip">
      <div className="relative z-10 w-full">{content}</div>
    </div>
  );

  // RESULTS SCREEN
  if (screen === 'results' && computedResults) {
    return wrapWithScaleBackdrop(
      <ScaleResultsView
        results={computedResults}
        onPlayAgain={() => {
          setLocalState(null);
          setOnlineState(null);
          setScreen('setup');
        }}
        onRematch={() => {
          if (localState) {
            handleStartLocalGame({
              mode: localState.mode,
              config: localState.config,
              players: localState.players.map((p) => ({ id: p.id, name: p.name })),
            });
          } else {
            setScreen('setup');
          }
        }}
        onReturnHome={() => onNavigate('home')}
      />
    );
  }

  // LOCAL GAMEPLAY (SOLO / 2P ONE-DEVICE)
  if (screen === 'local_play' && localState) {
    const activePlayer = localState.players[localState.activePlayerIndex];
    const pState = localState.playerStates[activePlayer.id];
    const currentRoundSummary =
      localState.phase === 'round_reveal'
        ? localState.roundSummaries[localState.roundSummaries.length - 1]
        : null;

    return wrapWithScaleBackdrop(
      <ScaleGameplayView
        mode={localState.mode}
        currentRound={localState.currentRound}
        totalRounds={localState.totalRounds}
        phase={localState.phase}
        players={localState.players}
        activePlayer={activePlayer}
        isYourTurn
        config={localState.config}
        searchablePool={localState.searchablePool}
        myGuesses={pState?.guesses || []}
        allRoundGuesses={
          currentRoundSummary
            ? (currentRoundSummary.playerResults || []).flatMap((pr) =>
                (pr.guesses || []).map((g) => ({ ...g, playerName: pr.playerName }))
              )
            : []
        }
        bestHeat={pState?.bestHeat || 0}
        maxAttempts={localState.config.maxAttempts}
        roundSecret={localState.roundSecret}
        revealedSecret={currentRoundSummary?.secret || null}
        roundSummaryPlayers={currentRoundSummary?.playerResults || []}
        error={localError}
        onNavigate={onNavigate}
        onSubmitGuess={handleLocalGuess}
        onTimedOut={handleLocalTimeout}
        onResumeHandoff={() => setLocalState((s) => resumeFromHandoff(s))}
        onNextRound={handleLocalNextRound}
        onExit={() => {
          clearActiveLocalScaleMatch();
          setLocalState(null);
          setScreen('setup');
        }}
      />
    );
  }

  // ONLINE LOBBY
  if (screen === 'online_lobby' && onlineState?.room) {
    const room = onlineState.room;
    const players = onlineState.players || [];
    const me = players.find((p) => p.player_id === user?.id);
    const isHost = room.host_id === user?.id;
    const allReady = players.length >= 2 && players.every((p) => p.is_ready);

    return wrapWithScaleBackdrop(
      <div className="w-full max-w-[1920px] mx-auto px-4 lg:px-6 py-8">
        <div className="max-w-3xl mx-auto rounded-3xl bg-[#0d1422]/60 backdrop-blur-md border border-white/15 p-6 space-y-5 shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <BackButton
                label="Back to Scale"
                onClick={() => {
                  unsubScaleRef.current?.();
                  setOnlineRoomId(null);
                  setOnlineState(null);
                  syncScaleRoomUrl(null);
                  setScreen('setup');
                }}
              />
              <div>
                <span className="text-[10px] font-black uppercase tracking-widest text-emerald-300">
                  Online Pokémon Scale Lobby · {room.multiplayer_format.replace('_', ' ')}
                </span>
                <h1 className="font-display text-2xl font-black text-white">{room.room_name}</h1>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <RealtimeStatusBadge
                status={onlineRealtimeStatus}
                onRetry={() => unsubScaleRef.current?.retry?.()}
              />
              <div className="hidden md:block">
                <AudioControls variant="compact" />
              </div>
              <button
                type="button"
                onClick={() => {
                  unsubScaleRef.current?.();
                  setOnlineRoomId(null);
                  setOnlineState(null);
                  syncScaleRoomUrl(null);
                  setScreen('setup');
                }}
                className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-slate-200 cursor-pointer"
              >
                Leave Lobby
              </button>
            </div>
          </div>

          <div className="rounded-2xl bg-[#0a101d]/55 backdrop-blur-md border border-white/15 p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[10px] font-bold uppercase text-slate-400">Room Invite Code</div>
              <div className="font-mono-num text-3xl font-black tracking-widest text-amber-300">
                {room.invite_code}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard?.writeText(room.invite_code);
                    setCopiedInvite(true);
                    setTimeout(() => setCopiedInvite(false), 1800);
                  } catch {}
                }}
                className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-cyan-300 inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedInvite ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedInvite ? 'Copied!' : 'Copy Code'}
              </button>
              <button
                type="button"
                onClick={() => refreshOnlineState(room.id)}
                className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-slate-200 inline-flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Sync
              </button>
            </div>
          </div>

          {/* Connected Players */}
          <div className="space-y-2">
            <div className="text-xs font-black uppercase text-slate-400 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5" /> Players ({players.length}/{room.max_players})
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {players.map((p) => (
                <div
                  key={p.player_id}
                  className="rounded-xl bg-[#0a101d]/55 backdrop-blur-sm border border-white/12 px-3.5 py-2.5 flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={getAvatarUrl(p.avatar_key)}
                      alt={p.display_name}
                      className="w-9 h-9 rounded-lg bg-slate-900 border border-slate-700 object-contain"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-white truncate">
                        {p.display_name}{p.player_id === room.host_id ? ' (Host)' : ''}
                      </div>
                      <div className="text-[10px] text-slate-400 capitalize">{p.status}</div>
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                      p.is_ready
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {p.is_ready ? 'Ready' : 'Waiting'}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {onlineError && <div className="text-xs text-rose-300">{onlineError}</div>}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
            <button
              type="button"
              disabled={onlineBusy}
              onClick={async () => {
                setOnlineBusy(true);
                try {
                  await setScalePlayerReady(room.id, !(me?.is_ready ?? false));
                  await refreshOnlineState(room.id);
                } catch (err) {
                  setOnlineError(err.message);
                } finally {
                  setOnlineBusy(false);
                }
              }}
              className="px-5 py-2.5 rounded-xl bg-cyan-400 text-slate-950 font-black text-xs uppercase cursor-pointer"
            >
              {me?.is_ready ? 'Unready' : 'Mark Ready'}
            </button>

            {isHost && (
              <button
                type="button"
                disabled={onlineBusy || !allReady}
                onClick={async () => {
                  setOnlineBusy(true);
                  setOnlineError(null);
                  try {
                    const started = await startScaleMatch(room.id);
                    setOnlineState(started);
                    setScreen('online_play');
                  } catch (err) {
                    setOnlineError(err.message);
                  } finally {
                    setOnlineBusy(false);
                  }
                }}
                className="px-6 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 disabled:opacity-45 text-slate-950 font-black text-xs uppercase cursor-pointer"
              >
                {allReady ? 'Start Online Match →' : 'Waiting for Players Ready...'}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ONLINE LIVE GAMEPLAY
  if (screen === 'online_play' && onlineState?.match) {
    const match = onlineState.match;
    const round = onlineState.currentRound;
    const players = onlineState.players || [];
    const cfg = mergeScaleConfig(match.config || {});
    // Align autocomplete pool strictly with server's authoritative match.eligible_ids
    const serverEligibleSet =
      Array.isArray(match.eligible_ids) && match.eligible_ids.length > 0
        ? new Set(match.eligible_ids.map(Number))
        : null;
    const allowedSearchPool = (() => {
      if (!cfg.restrictGuessesToPool) return catalogue;
      if (serverEligibleSet) {
        const matched = catalogue.filter((m) => serverEligibleSet.has(Number(m.id)));
        if (matched.length > 0) return matched;
      }
      const filtered = filterScalePool(catalogue, cfg);
      return filtered.length > 0 ? filtered : catalogue;
    })();

    const mappedGuesses = (onlineState.guesses || []).map((g, idx) => {
      const snap = g.pokemon_snapshot || {};
      const playerObj = players.find((p) => p.player_id === g.player_id);
      return {
        attemptNumber: g.attempt_number,
        sequence: Number(g.attempt_number || idx + 1),
        submittedAt: g.created_at ? Date.parse(g.created_at) : idx + 1,
        pokemonId: g.guess_pokemon_id,
        displayName: snap.displayName || `#${g.guess_pokemon_id}`,
        artworkUrl: snap.artworkUrl,
        spriteUrl: snap.spriteUrl,
        primaryType: snap.primaryType,
        secondaryType: snap.secondaryType,
        heatScore: g.heat_score,
        isExactMatch: g.is_exact_match,
        comparisons: g.comparison_json,
        playerId: g.player_id,
        playerName: playerObj?.display_name || 'Trainer',
      };
    });

    const myPlayerRow = players.find((p) => p.player_id === user?.id) || null;
    const myGuesses = mappedGuesses.filter((g) => g.playerId === user?.id);
    const bestHeat = myGuesses.reduce((mx, g) => Math.max(mx, g.heatScore || 0), 0);
    const isTurnBased = match.multiplayer_format === 'turn_based';
    const isYourTurn = !isTurnBased || match.active_turn_player_id === user?.id;
    const myRoundFinished =
      match.phase === 'playing' &&
      (Number(myPlayerRow?.round_finished_number || 0) >= Number(match.current_round || 1) ||
        myGuesses.some((g) => g.isExactMatch));
    const activeTurnPlayer = players.find((p) => p.player_id === match.active_turn_player_id) || players[0];

    return wrapWithScaleBackdrop(
      <ScaleGameplayView
        mode="online"
        currentRound={match.current_round}
        totalRounds={match.total_rounds}
        phase={match.phase}
        multiplayerFormat={match.multiplayer_format}
        players={players}
        activePlayer={activeTurnPlayer}
        currentUserId={user?.id}
        isYourTurn={isYourTurn}
        hasFinishedRound={myRoundFinished}
        config={cfg}
        roundMetadata={onlineState.roundMetadata || null}
        onlineRevealedCluesCount={onlineRevealedClues}
        searchablePool={allowedSearchPool}
        myGuesses={myGuesses}
        allRoundGuesses={mappedGuesses}
        bestHeat={bestHeat}
        maxAttempts={cfg.maxAttempts}
        revealedSecret={round?.revealed_secret_json || null}
        roundSummaryPlayers={players.map((p) => {
          const pGuesses = mappedGuesses.filter((g) => g.playerId === p.player_id);
          return {
            playerId: p.player_id,
            playerName: p.display_name,
            found: pGuesses.some((g) => g.isExactMatch),
            attempts: pGuesses.length,
            bestHeat: pGuesses.reduce((m, g) => Math.max(m, g.heatScore || 0), 0),
            pointsEarned: p.score,
          };
        })}
        busy={onlineBusy}
        error={onlineError}
        realtimeStatus={onlineRealtimeStatus}
        onRetryRealtime={() => unsubScaleRef.current?.retry?.()}
        onRevealClue={handleOnlineRevealClue}
        onNavigate={onNavigate}
        onSubmitGuess={handleOnlineGuess}
        onTimedOut={handleOnlineTimeout}
        onNextRound={handleOnlineNextRound}
        onExit={() => {
          unsubScaleRef.current?.();
          setOnlineRoomId(null);
          setOnlineState(null);
          syncScaleRoomUrl(null);
          setScreen('setup');
        }}
      />
    );
  }

  // MAIN SETUP / LANDING PAGE
  return wrapWithScaleBackdrop(
    <div className="w-full max-w-[1920px] mx-auto px-4 lg:px-6 pt-4 pb-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <BackButton
            label="Back to Hub"
            fallbackRoute="home"
            onNavigate={onNavigate}
          />
          <HowItWorksButton modeId="scale" onNavigate={onNavigate} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="hidden md:block">
            <AudioControls variant="compact" />
          </div>
          <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#0d1422]/60 backdrop-blur-md border border-white/15 text-[11px] font-black uppercase tracking-wider text-emerald-300 shadow-[0_8px_24px_rgba(0,0,0,0.35)]">
            <Shield className="w-3.5 h-3.5" />
            {isRegistered ? activeTrainer?.displayName : `Guest Play (${activeTrainer?.displayName || 'Trainer'})`}
          </span>
        </div>
      </div>

      {/* Hero Banner */}
      <section className="rounded-3xl bg-[#0d1422]/60 backdrop-blur-md border border-white/15 shadow-[0_8px_32px_rgba(0,0,0,0.45)] p-5 lg:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-2 max-w-3xl">
          <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-amber-400/15 border border-amber-400/40 text-[10px] font-black uppercase tracking-widest text-amber-300">
            <Flame className="w-3.5 h-3.5" />
            Logic &amp; Scale · Medium Deduction Arena
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-black tracking-tight text-white">
            POKÉMON <span className="text-emerald-300">SCALE</span> <span className="text-slate-400 font-bold text-xl sm:text-2xl">// MYSTERY CLUES</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-200/90 leading-relaxed">
            Analyze weights, heights, types, and stats. Narrow the mystery specimen through guided medium-difficulty clues and crisp scale comparisons.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs shrink-0">
          <div className="rounded-2xl bg-[#0a101d]/65 backdrop-blur-md border border-cyan-400/35 px-4 py-2.5 text-center shadow-[0_0_24px_rgba(32,230,240,0.14)]">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Pokédex Pool</div>
            <div className="font-mono-num text-xl font-black text-cyan-300">
              {catalogueLoading ? <Loader2 className="w-5 h-5 animate-spin mx-auto" /> : catalogue.length}
            </div>
          </div>
          <div className="rounded-2xl bg-[#0a101d]/65 backdrop-blur-md border border-amber-400/35 px-4 py-2.5 text-center shadow-[0_0_24px_rgba(251,191,36,0.14)]">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Best Streak</div>
            <div className="font-mono-num text-xl font-black text-amber-300">
              {soloStats?.bestStreak ?? 0}
            </div>
          </div>
          <div className="rounded-2xl bg-[#0a101d]/65 backdrop-blur-md border border-emerald-400/35 px-4 py-2.5 text-center shadow-[0_0_24px_rgba(16,185,129,0.14)]">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Attributes</div>
            <div className="font-mono-num text-xl font-black text-emerald-300">
              {enabledAttrCount}
            </div>
          </div>
        </div>
      </section>

      <ScaleSetupFlow
        catalogue={catalogue}
        catalogueLoading={catalogueLoading}
        initialMode="solo"
        activeTrainer={activeTrainer}
        isRegistered={isRegistered}
        onConfigChange={(nextCfg) =>
          setEnabledAttrCount(
            Array.isArray(nextCfg?.enabledAttributes)
              ? nextCfg.enabledAttributes.length
              : DEFAULT_SCALE_CONFIG.enabledAttributes.length
          )
        }
        onStartLocalGame={handleStartLocalGame}
        onCreateOnlineRoom={handleCreateOnlineRoom}
        onJoinOnlineRoom={handleJoinOnlineRoom}
        onStartMatchmaking={handleStartMatchmaking}
        onCancelMatchmaking={handleCancelMatchmaking}
        matchmakingState={matchmakingState}
        onlineBusy={onlineBusy}
        onlineError={onlineError || localError}
        soloStats={soloStats}
      />

      {/* Shared Bottom Community Dock */}
      <footer className="rounded-2xl bg-[#0d1422]/60 backdrop-blur-md border border-white/15 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
        <div className="flex items-center gap-3 text-slate-300 font-semibold">
          <span className="inline-flex items-center gap-1.5 text-amber-300 font-black">
            <Flame className="w-3.5 h-3.5" />
            Solved: {soloStats?.totalWins ?? 0}
          </span>
          <span className="text-slate-500">•</span>
          <span className="text-slate-300">Streak: {soloStats?.currentStreak ?? 0}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate?.('community')}
            className="px-5 min-h-[44px] rounded-xl bg-cyan-500/15 border border-cyan-400/45 text-cyan-200 hover:bg-cyan-500/25 font-bold uppercase tracking-wider shadow-[0_0_16px_rgba(34,211,238,0.18)] inline-flex items-center gap-2 cursor-pointer transition-colors"
          >
            <Users className="w-4 h-4 text-cyan-300" />
            FRIENDS HUB
          </button>
          <button
            type="button"
            onClick={() => onNavigate?.('home')}
            className="px-5 min-h-[44px] rounded-xl bg-[#0d1422]/70 backdrop-blur-md border border-amber-400/40 text-amber-300 hover:bg-amber-400/15 font-bold uppercase tracking-wider inline-flex items-center gap-2 cursor-pointer transition-colors"
          >
            <Settings className="w-4 h-4 text-amber-300" />
            SETTINGS
          </button>
        </div>
      </footer>
    </div>
  );
}
