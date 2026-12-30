import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  computeDraftRemainingSeconds,
  executeCpuDraftStep,
  fetchPrivateDraftState,
  forfeitDraftMatch,
  passDraftPokemon,
  placeDraftPokemon,
  resolveDraftTimeout,
  startDraftBattle,
  subscribeToPrivateDraft,
} from '../services/draftService.js';
import { isSupabaseConfigured } from '../services/supabaseClient.js';

export function usePrivateDraft(roomId, currentUserId) {
  const [state, setState] = useState({
    draftSession: null,
    slots: [],
    passed: [],
    privateTurn: null,
    serverClockOffsetMs: 0,
  });
  const [loading, setLoading] = useState(Boolean(roomId));
  const [actionLoading, setActionLoading] = useState(false);
  const [actionType, setActionType] = useState(null);
  const [skipStatusMessage, setSkipStatusMessage] = useState(null);
  const [error, setError] = useState(null);
  const [realtimeStatus, setRealtimeStatus] = useState('CONNECTING');
  const [remainingSeconds, setRemainingSeconds] = useState(0);

  const resolvingTurnRef = useRef(null);
  const actionInFlightRef = useRef(false);
  const cpuStepRef = useRef(null);
  const skipNoticeTimerRef = useRef(null);
  const refreshSeqRef = useRef(0);
  const refreshInFlightRef = useRef(false);

  const refresh = useCallback(
    async ({ silent = false } = {}) => {
      if (!roomId || !isSupabaseConfigured()) return;
      if (silent && refreshInFlightRef.current) return;
      refreshInFlightRef.current = true;
      const reqSeq = ++refreshSeqRef.current;
      if (!silent) setLoading(true);
      try {
        const next = await fetchPrivateDraftState(roomId);
        if (reqSeq !== refreshSeqRef.current) return;
        setState(next);
        setError(null);
        setLoading(false);
      } catch (err) {
        if (reqSeq === refreshSeqRef.current) {
          setError(err.message);
        }
      } finally {
        refreshInFlightRef.current = false;
        if (reqSeq === refreshSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [roomId]
  );

  useEffect(() => {
    if (!roomId || !isSupabaseConfigured()) {
      setState({
        draftSession: null,
        slots: [],
        passed: [],
        privateTurn: null,
        serverClockOffsetMs: 0,
      });
      setLoading(false);
      return undefined;
    }

    refresh();

    const unsubscribe = subscribeToPrivateDraft({
      roomId,
      onEvent: () => {
        // Re-fetch role-filtered state from RPC so active player gets private reveal
        // and inactive player receives privateTurn: null
        refresh({ silent: true });
      },
      onStatusChange: (status) => {
        setRealtimeStatus((prev) => {
          if (status === 'SUBSCRIBED' && prev !== 'SUBSCRIBED') {
            refresh({ silent: true });
          }
          return status;
        });
      },
    });

    return () => {
      unsubscribe?.();
    };
  }, [roomId, refresh]);

  // Fast fallback polling only when Realtime is disconnected
  useEffect(() => {
    if (!roomId || !isSupabaseConfigured()) return undefined;
    if (realtimeStatus === 'SUBSCRIBED') return undefined;

    const timer = setInterval(() => {
      refresh({ silent: true });
    }, 1500);

    return () => clearInterval(timer);
  }, [roomId, realtimeStatus, refresh]);

  // Server-authoritative turn timer & timeout trigger
  useEffect(() => {
    const ds = state.draftSession;
    if (!ds || ds.status !== 'active') {
      setRemainingSeconds(0);
      resolvingTurnRef.current = null;
      return undefined;
    }

    const turnWindowKey = `${ds.current_turn_number}:${ds.current_turn_expires_at}`;

    const tick = () => {
      const secs = computeDraftRemainingSeconds(
        ds.current_turn_expires_at,
        state.serverClockOffsetMs,
        Date.now()
      );
      setRemainingSeconds(secs);

      if (secs === 0 && resolvingTurnRef.current !== turnWindowKey) {
        resolvingTurnRef.current = turnWindowKey;
        resolveDraftTimeout(roomId)
          .then(() => refresh({ silent: true }))
          .catch(() => {
            setTimeout(() => {
              if (resolvingTurnRef.current === turnWindowKey) {
                resolvingTurnRef.current = null;
              }
            }, 900);
          });
      }
    };

    tick();
    const interval = setInterval(tick, 250);
    return () => clearInterval(interval);
  }, [state.draftSession, state.serverClockOffsetMs, roomId, refresh]);

  useEffect(() => {
    return () => {
      if (skipNoticeTimerRef.current) {
        clearTimeout(skipNoticeTimerRef.current);
      }
    };
  }, []);

  const dsId = state.draftSession?.id || null;
  const dsStatus = state.draftSession?.status || null;
  const dsTurnIsCpu = Boolean(state.draftSession?.current_turn_is_cpu);
  const dsTurnNumber = state.draftSession?.current_turn_number ?? null;
  const dsPassedCount = state.draftSession?.passed_count ?? 0;

  // Automatically trigger server-authoritative CPU Draft turn
  useEffect(() => {
    if (!dsId || dsStatus !== 'active' || !dsTurnIsCpu || !roomId) {
      cpuStepRef.current = null;
      return undefined;
    }

    const cpuStepKey = `${dsId}:${dsTurnNumber}:${dsPassedCount}`;
    if (cpuStepRef.current === cpuStepKey) return undefined;
    cpuStepRef.current = cpuStepKey;

    let dispatched = false;
    const timer = setTimeout(() => {
      dispatched = true;
      executeCpuDraftStep(roomId)
        .then(() => refresh({ silent: true }))
        .catch(() => {
          setTimeout(() => {
            if (cpuStepRef.current === cpuStepKey) cpuStepRef.current = null;
          }, 900);
        });
    }, 380);

    return () => {
      clearTimeout(timer);
      if (!dispatched && cpuStepRef.current === cpuStepKey) {
        cpuStepRef.current = null;
      }
    };
  }, [dsId, dsStatus, dsTurnIsCpu, dsTurnNumber, dsPassedCount, roomId, refresh]);

  const slotsByPlayer = useMemo(() => {
    const map = new Map();
    for (const s of state.slots) {
      const ownerKey = s.is_cpu ? 'cpu' : s.player_id;
      if (!map.has(ownerKey)) map.set(ownerKey, new Map());
      map.get(ownerKey).set(s.slot_number, s);
    }
    return map;
  }, [state.slots]);

  const runAction = useCallback(
    async (type, fn) => {
      if (actionInFlightRef.current) return null;
      actionInFlightRef.current = true;
      setActionLoading(true);
      setActionType(type);
      setError(null);
      try {
        const res = await fn();
        await refresh({ silent: true });
        if (type === 'skip') {
          setSkipStatusMessage('Pokémon skipped — new Pokémon drawn');
          if (skipNoticeTimerRef.current) clearTimeout(skipNoticeTimerRef.current);
          skipNoticeTimerRef.current = setTimeout(() => {
            setSkipStatusMessage(null);
          }, 3500);
        } else {
          setSkipStatusMessage(null);
        }
        return res;
      } catch (err) {
        setError(err.message);
        await refresh({ silent: true }).catch(() => {});
        throw err;
      } finally {
        actionInFlightRef.current = false;
        setActionLoading(false);
        setActionType(null);
      }
    },
    [refresh]
  );

  const isMyTurn = Boolean(
    state.draftSession?.status === 'active' &&
      !state.draftSession?.current_turn_is_cpu &&
      currentUserId &&
      state.draftSession.current_player_id === currentUserId
  );

  return {
    ...state,
    slotsByPlayer,
    isMyTurn,
    remainingSeconds,
    loading,
    actionLoading,
    actionType,
    skipStatusMessage,
    clearSkipStatusMessage: () => setSkipStatusMessage(null),
    error,
    clearError: () => setError(null),
    realtimeStatus,
    refresh,
    placePokemon: ({ slotNumber }) =>
      runAction('place', () =>
        placeDraftPokemon({
          roomId,
          turnNumber: state.draftSession?.current_turn_number,
          slotNumber,
        })
      ),
    passPokemon: () =>
      runAction('skip', () =>
        passDraftPokemon({
          roomId,
          turnNumber: state.draftSession?.current_turn_number,
          expectedPokemonId: state.privateTurn?.pokemon?.id ?? null,
        })
      ),
    startBattle: () => runAction('battle', () => startDraftBattle(roomId)),
    forfeitMatch: () => runAction('forfeit', () => forfeitDraftMatch(roomId)),
  };
}
