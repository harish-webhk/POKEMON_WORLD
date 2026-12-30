import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchServerTimeOffsetMs } from '../services/auctionService.js';
import {
  advanceSealedAuction,
  completeAuctionAutoBattle,
  completeAuctionClassicBattle,
  getSealedAuctionState,
  rematchAuctionSession,
  resolveSealedAuctionLot,
  selectAuctionBattleMode,
  startSealedAuctionMatch,
  submitAuctionBattleSelection,
  submitSealedBid,
  subscribeToSealedAuctionRoom,
  triggerCpuAuctionBid,
  updateAuctionLobbyConfig,
} from '../services/sealedAuctionService.js';
import { isSupabaseConfigured } from '../services/supabaseClient.js';
import { computeRemainingSeconds } from '../utils/auctionMath.js';
import { resolveAuctionModeSessions } from '../utils/auctionBattleIsolation.js';

export function useSealedAuction(roomId, currentUserId) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(Boolean(roomId));
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState(null);
  const [realtimeStatus, setRealtimeStatus] = useState('CONNECTING');
  const [serverClockOffsetMs, setServerClockOffsetMs] = useState(0);
  const [lotSecondsLeft, setLotSecondsLeft] = useState(0);
  const [battleSecondsLeft, setBattleSecondsLeft] = useState(0);

  const settlingLotKeyRef = useRef(null);
  const settlingRoundKeyRef = useRef(null);
  const cpuBidTriggeredKeyRef = useRef(null);
  const actionInFlightRef = useRef(false);

  const syncServerClock = useCallback(async () => {
    if (!isSupabaseConfigured()) return;
    try {
      const offset = await fetchServerTimeOffsetMs();
      setServerClockOffsetMs(offset);
    } catch {
      // Retain prior offset on transient errors
    }
  }, []);

  const refresh = useCallback(
    async ({ silent = false } = {}) => {
      if (!roomId || !isSupabaseConfigured()) return;
      if (!silent) setLoading(true);
      try {
        const next = await getSealedAuctionState(roomId);
        setData(next);
        if (next?.server_time) {
          const offset = new Date(next.server_time).getTime() - Date.now();
          if (Number.isFinite(offset)) {
            setServerClockOffsetMs(offset);
          }
        }
        setError(null);
      } catch (err) {
        setError(err.message);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [roomId]
  );

  useEffect(() => {
    if (!roomId || !isSupabaseConfigured()) {
      setData(null);
      setLoading(false);
      return undefined;
    }

    syncServerClock();
    refresh();

    const clockInterval = setInterval(syncServerClock, 30000);
    const unsub = subscribeToSealedAuctionRoom({
      roomId,
      onEvent: () => {
        refresh({ silent: true });
      },
      onStatusChange: (status) => {
        setRealtimeStatus(status);
      },
    });

    return () => {
      clearInterval(clockInterval);
      unsub?.();
    };
  }, [roomId, refresh, syncServerClock]);

  // Safety polling fallback during active phases or if Realtime disconnects
  useEffect(() => {
    if (!roomId || !isSupabaseConfigured()) return undefined;
    const isActive =
      data?.session?.status === 'active' ||
      data?.room?.status === 'waiting' ||
      data?.room?.status === 'in_battle';
    if (realtimeStatus === 'SUBSCRIBED' && !isActive) return undefined;

    const timer = setInterval(() => {
      refresh({ silent: true });
    }, realtimeStatus === 'SUBSCRIBED' ? 4000 : 2000);
    return () => clearInterval(timer);
  }, [roomId, realtimeStatus, data?.session?.status, data?.room?.status, refresh]);

  // Active auction lot countdown + automatic server settlement on deadline
  const activeLot = data?.active_lot || null;
  const activeLotId = activeLot?.id || null;
  const activeLotStatus = activeLot?.status || null;
  const activeLotExpiresAt = activeLot?.expires_at || null;
  const activeLotRebid = activeLot?.rebid_round ?? 0;

  useEffect(() => {
    if (!activeLotId || activeLotStatus !== 'active' || !activeLotExpiresAt) {
      setLotSecondsLeft(0);
      settlingLotKeyRef.current = null;
      return undefined;
    }

    const tick = () => {
      const secs = computeRemainingSeconds(activeLotExpiresAt, serverClockOffsetMs, Date.now());
      setLotSecondsLeft(secs);
      const lockKey = `${activeLotId}:${activeLotRebid}`;
      if (secs === 0 && settlingLotKeyRef.current !== lockKey) {
        settlingLotKeyRef.current = lockKey;
        resolveSealedAuctionLot(activeLotId)
          .then(() => refresh({ silent: true }))
          .catch(() => {
            settlingLotKeyRef.current = null;
          });
      }
    };

    tick();
    const timer = setInterval(tick, 300);
    return () => clearInterval(timer);
  }, [activeLotId, activeLotStatus, activeLotExpiresAt, activeLotRebid, serverClockOffsetMs, refresh]);

  // Trigger CPU sealed bid after a realistic delay (never pre-locked at t=0; StrictMode-safe & poll-safe)
  const isCpuMatch = Boolean(data?.room?.is_cpu_match);
  const sessionId = data?.session?.id || null;
  const sessionPhase = data?.session?.phase || null;
  const cpuLockedFlag = Boolean(data?.opponent_locked);
  useEffect(() => {
    if (!isCpuMatch || !sessionId || sessionPhase !== 'auction') return undefined;
    if (!activeLotId || activeLotStatus !== 'active' || cpuLockedFlag) return undefined;

    const lotKey = `${activeLotId}:${activeLotRebid}`;
    if (cpuBidTriggeredKeyRef.current === lotKey) return undefined;

    const timer = setTimeout(() => {
      cpuBidTriggeredKeyRef.current = lotKey;
      triggerCpuAuctionBid(activeLotId)
        .then(() => refresh({ silent: true }))
        .catch(() => {
          cpuBidTriggeredKeyRef.current = null;
        });
    }, 2200);

    return () => clearTimeout(timer);
  }, [isCpuMatch, sessionId, sessionPhase, activeLotId, activeLotStatus, activeLotRebid, cpuLockedFlag, refresh]);

  // Active Battle round countdown + automatic server resolution on deadline
  const battleRounds = useMemo(
    () => (Array.isArray(data?.battle_rounds) ? data.battle_rounds : []),
    [data?.battle_rounds]
  );
  const currentBattleRound = useMemo(
    () => battleRounds.find((r) => r.status === 'selecting') || battleRounds[battleRounds.length - 1] || null,
    [battleRounds]
  );

  // Legacy Points Battle is replaced by Auto Battle on /auction/:id — ignore stale
  // Points Battle countdowns cleanly so old rooms never trigger background RPC loops.
  useEffect(() => {
    setBattleSecondsLeft(0);
    settlingRoundKeyRef.current = null;
  }, [roomId]);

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
        throw err;
      } finally {
        actionInFlightRef.current = false;
        setActionLoading(false);
      }
    },
    [refresh]
  );

  const wallets = useMemo(() => (Array.isArray(data?.wallets) ? data.wallets : []), [data?.wallets]);
  const myWallet = useMemo(
    () => wallets.find((w) => !w.is_cpu && w.player_id === currentUserId) || null,
    [wallets, currentUserId]
  );
  const opponentWallet = useMemo(
    () => wallets.find((w) => w.is_cpu || (w.player_id && w.player_id !== currentUserId)) || null,
    [wallets, currentUserId]
  );

  const ownerships = useMemo(
    () => (Array.isArray(data?.ownerships) ? data.ownerships : []),
    [data?.ownerships]
  );
  const myTeam = useMemo(
    () => ownerships.filter((o) => !o.is_cpu && o.owner_id === currentUserId),
    [ownerships, currentUserId]
  );
  const opponentTeam = useMemo(
    () => ownerships.filter((o) => o.is_cpu || (o.owner_id && o.owner_id !== currentUserId)),
    [ownerships, currentUserId]
  );

  const lots = useMemo(() => (Array.isArray(data?.lots) ? data.lots : []), [data?.lots]);
  const settledLots = useMemo(
    () => lots.filter((l) => l.status === 'sold' || l.status === 'unsold'),
    [lots]
  );
  const lastSettledLot = settledLots[0] || null;

  const myLockedBid = data?.my_locked_bid?.id ? data.my_locked_bid : null;
  const myBidState = data?.my_bid_state || (myLockedBid ? 'LOCKED' : 'NOT_SUBMITTED');
  const opponentLocked = Boolean(data?.opponent_locked);
  const opponentBidState = data?.opponent_bid_state || (opponentLocked ? 'LOCKED' : 'NOT_SUBMITTED');

  const requiredTeamSize = Number(
    data?.session?.max_pokemon_per_player ?? data?.match_config?.team_size ?? 3
  );
  const myTeamFull = (myWallet?.pokemon_count ?? myTeam.length) >= requiredTeamSize;
  const opponentTeamFull =
    (opponentWallet?.pokemon_count ?? opponentTeam.length) >= requiredTeamSize;
  const bothTeamsFull = myTeamFull && opponentTeamFull;

  const modeSessions = useMemo(
    () =>
      resolveAuctionModeSessions({
        session: data?.session?.id ? data.session : null,
        modeSessionsMap: data?.mode_sessions || null,
        battleRounds,
        currentUserId,
        hostId: data?.room?.host_id || null,
      }),
    [data?.session, data?.mode_sessions, battleRounds, currentUserId, data?.room?.host_id]
  );

  return {
    data,
    room: data?.room?.id ? data.room : null,
    matchConfig: data?.match_config?.room_id ? data.match_config : null,
    members: Array.isArray(data?.members) ? data.members : [],
    session: data?.session?.id ? data.session : null,
    modeSessions,
    wallets,
    myWallet,
    opponentWallet,
    lots,
    settledLots,
    lastSettledLot,
    activeLot: activeLot?.id ? activeLot : null,
    myLockedBid,
    myBidState,
    opponentLocked,
    opponentBidState,
    requiredTeamSize,
    myTeamFull,
    opponentTeamFull,
    bothTeamsFull,
    statsHidden: Boolean(data?.stats_hidden),
    ownerships,
    supportBonuses: data?.support_bonuses || {},
    myTeam,
    opponentTeam,
    selectedBattleMode: data?.session?.selected_battle_mode || null,
    battleRounds,
    currentBattleRound,
    transactions: Array.isArray(data?.transactions) ? data.transactions : [],
    loading,
    actionLoading,
    error,
    realtimeStatus,
    lotSecondsLeft,
    battleSecondsLeft,
    refresh,
    clearError: () => setError(null),
    updateLobbyConfig: (payload) => runAction(() => updateAuctionLobbyConfig(roomId, payload)),
    startMatch: () => runAction(() => startSealedAuctionMatch(roomId)),
    submitBid: (lotId, amount) => runAction(() => submitSealedBid({ lotId, amount })),
    advanceAuction: () => runAction(() => advanceSealedAuction(roomId)),
    selectBattleMode: (battleMode) =>
      runAction(() => selectAuctionBattleMode({ roomId, battleMode })),
    completeClassicBattle: (report) =>
      runAction(() => completeAuctionClassicBattle({ roomId, report })),
    completeAutoBattle: (report) =>
      runAction(() => completeAuctionAutoBattle({ roomId, report })),
    commitBattleSelection: (roundId, fighterOwnershipId, supportOwnershipId) =>
      runAction(() =>
        submitAuctionBattleSelection({ roundId, fighterOwnershipId, supportOwnershipId })
      ),
    rematch: () => runAction(() => rematchAuctionSession(roomId)),
  };
}
