import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  advanceBattleToLeadSelection,
  fetchInteractiveBattleState,
  initializeInteractiveBattle,
  selectBattleLead,
  submitBattleAction,
  subscribeToInteractiveBattle,
} from '../services/battleService.js';
import { isSupabaseConfigured } from '../services/supabaseClient.js';

export function usePokemonBattle(roomId, currentUserId, { hostId = null, autoInit = true } = {}) {
  const [state, setState] = useState({
    battleMatch: null,
    slots: [],
    events: [],
    history: [],
    myAction: null,
    opponentSubmitted: false,
    serverTime: null,
  });
  const [loading, setLoading] = useState(Boolean(roomId));
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState(null);
  const [realtimeStatus, setRealtimeStatus] = useState('CONNECTING');

  const actionInFlightRef = useRef(false);
  const autoInitRef = useRef(false);

  const refresh = useCallback(
    async ({ silent = false } = {}) => {
      if (!roomId || !isSupabaseConfigured()) return;
      if (!silent) setLoading(true);
      try {
        const next = await fetchInteractiveBattleState(roomId);
        if (autoInit && !next.battleMatch && hostId && currentUserId === hostId && !autoInitRef.current) {
          autoInitRef.current = true;
          await initializeInteractiveBattle({ roomId });
          const created = await fetchInteractiveBattleState(roomId);
          setState(created);
        } else {
          setState(next);
        }
        setError(null);
        setLoading(false);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    },
    [roomId, hostId, currentUserId, autoInit]
  );

  useEffect(() => {
    if (!roomId || !isSupabaseConfigured()) {
      setLoading(false);
      return undefined;
    }

    autoInitRef.current = false;
    refresh();

    const unsub = subscribeToInteractiveBattle({
      roomId,
      onEvent: () => {
        // Avoid mid-submission race overwriting state before the RPC response settles
        if (actionInFlightRef.current) return;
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

    return () => unsub?.();
  }, [roomId, refresh]);

  // Polling fallback if Realtime disconnects
  useEffect(() => {
    if (!roomId || !isSupabaseConfigured()) return undefined;
    if (realtimeStatus === 'SUBSCRIBED') return undefined;

    const timer = setInterval(() => {
      refresh({ silent: true });
    }, 2500);
    return () => clearInterval(timer);
  }, [roomId, realtimeStatus, refresh]);

  const runAction = useCallback(
    async (fn) => {
      if (actionInFlightRef.current) return null;
      actionInFlightRef.current = true;
      setActionLoading(true);
      setError(null);
      try {
        const res = await fn();
        await refresh({ silent: true });
        return res;
      } catch (err) {
        setError(err.message);
        await refresh({ silent: true }).catch(() => {});
        throw err;
      } finally {
        actionInFlightRef.current = false;
        setActionLoading(false);
      }
    },
    [refresh]
  );

  const bm = state.battleMatch;
  const mySide = useMemo(() => {
    if (!bm || !currentUserId) return null;
    if (bm.team_a_player_id === currentUserId) return 'A';
    if (bm.team_b_player_id === currentUserId) return 'B';
    return null;
  }, [bm, currentUserId]);

  const oppSide = mySide === 'A' ? 'B' : mySide === 'B' ? 'A' : null;

  const teamASlots = useMemo(
    () => state.slots.filter((s) => s.side === 'A').sort((a, b) => a.slot_number - b.slot_number),
    [state.slots]
  );
  const teamBSlots = useMemo(
    () => state.slots.filter((s) => s.side === 'B').sort((a, b) => a.slot_number - b.slot_number),
    [state.slots]
  );

  const mySlots = mySide === 'B' ? teamBSlots : teamASlots;
  const oppSlots = mySide === 'B' ? teamASlots : teamBSlots;

  const activeSlotA = useMemo(
    () => teamASlots.find((s) => s.slot_number === bm?.team_a_active_slot) || null,
    [teamASlots, bm?.team_a_active_slot]
  );
  const activeSlotB = useMemo(
    () => teamBSlots.find((s) => s.slot_number === bm?.team_b_active_slot) || null,
    [teamBSlots, bm?.team_b_active_slot]
  );

  const myActiveSlot = mySide === 'B' ? activeSlotB : activeSlotA;
  const oppActiveSlot = mySide === 'B' ? activeSlotA : activeSlotB;

  const isForcedSwitchForMe = Boolean(
    bm?.phase === 'forced_switch' &&
      currentUserId &&
      Array.isArray(bm.forced_switch_players) &&
      bm.forced_switch_players.includes(currentUserId)
  );

  return {
    ...state,
    mySide,
    oppSide,
    teamASlots,
    teamBSlots,
    mySlots,
    oppSlots,
    activeSlotA,
    activeSlotB,
    myActiveSlot,
    oppActiveSlot,
    isForcedSwitchForMe,
    loading,
    actionLoading,
    error,
    clearError: () => setError(null),
    realtimeStatus,
    refresh,
    initializeBattle: ({ rematch = false } = {}) =>
      runAction(async () => {
        if (rematch) {
          // Clear previous completed battle snapshot cleanly so stale Results never flash on Rematch
          setState((prev) => ({
            ...prev,
            battleMatch: null,
            slots: [],
            events: [],
            myAction: null,
            opponentSubmitted: false,
          }));
        }
        return initializeInteractiveBattle({ roomId, rematch });
      }),
    enterLeadSelection: () =>
      runAction(() => advanceBattleToLeadSelection({ roomId, battleId: bm?.id })),
    chooseLead: (slotNumber) =>
      runAction(() => selectBattleLead({ roomId, battleId: bm?.id, slotNumber })),
    useMove: (moveIndex) =>
      runAction(() =>
        submitBattleAction({
          roomId,
          battleId: bm?.id,
          roundNumber: bm?.current_round,
          actionType: 'move',
          moveIndex,
        })
      ),
    switchPokemon: (slotNumber) =>
      runAction(() =>
        submitBattleAction({
          roomId,
          battleId: bm?.id,
          roundNumber: bm?.current_round,
          actionType: bm?.phase === 'forced_switch' ? 'forced_switch' : 'switch',
          switchSlotNumber: slotNumber,
        })
      ),
  };
}
