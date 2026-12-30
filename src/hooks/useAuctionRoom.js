import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  computeRemainingSeconds,
  endAuctionSession,
  executeCpuAuctionStep,
  fetchAuctionSnapshot,
  fetchServerTimeOffsetMs,
  getMinimumValidBid,
  nominatePokemonLot,
  placeBid,
  settleExpiredLot,
  startAuctionSession,
  subscribeToAuctionRoom,
} from '../services/auctionService.js';
import { isSupabaseConfigured } from '../services/supabaseClient.js';

export function useAuctionRoom(roomId, currentUserId) {
  const [snapshot, setSnapshot] = useState({
    session: null,
    wallets: [],
    lots: [],
    activeLot: null,
    activeBids: [],
    ownerships: [],
    myTransactions: [],
  });
  const [loading, setLoading] = useState(Boolean(roomId));
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState(null);
  const [outbidNotice, setOutbidNotice] = useState(null);
  const [lastSettledLot, setLastSettledLot] = useState(null);
  const [realtimeStatus, setRealtimeStatus] = useState('CONNECTING');
  const [serverClockOffsetMs, setServerClockOffsetMs] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState(0);

  const prevHighestBidderRef = useRef(null);
  const prevActiveLotIdRef = useRef(null);
  const settlingLotIdRef = useRef(null);
  const cpuBidAttemptKeyRef = useRef(null);

  const syncServerClock = useCallback(async () => {
    if (!isSupabaseConfigured()) return;
    try {
      const offset = await fetchServerTimeOffsetMs();
      setServerClockOffsetMs(offset);
    } catch {
      // Keep previous offset if clock sync fails transiently
    }
  }, []);

  const refreshSnapshot = useCallback(
    async ({ silent = false } = {}) => {
      if (!roomId || !isSupabaseConfigured()) return;
      if (!silent) setLoading(true);
      try {
        const next = await fetchAuctionSnapshot(roomId, currentUserId);

        // Detect outbid event for current user (including CPU outbids)
        if (
          next.activeLot &&
          prevActiveLotIdRef.current === next.activeLot.id &&
          prevHighestBidderRef.current === currentUserId &&
          (next.activeLot.highest_bidder_is_cpu ||
            (next.activeLot.highest_bidder_id && next.activeLot.highest_bidder_id !== currentUserId))
        ) {
          setOutbidNotice({
            pokemonName: next.activeLot.pokemon?.display_name || 'Pokémon',
            amount: next.activeLot.current_bid,
          });
        }

        // Detect lot settlement transition
        if (
          prevActiveLotIdRef.current &&
          (!next.activeLot || next.activeLot.id !== prevActiveLotIdRef.current)
        ) {
          const settled = next.lots.find(
            (l) => l.id === prevActiveLotIdRef.current && (l.status === 'sold' || l.status === 'unsold')
          );
          if (settled) {
            setLastSettledLot(settled);
          }
        }

        prevActiveLotIdRef.current = next.activeLot?.id || null;
        prevHighestBidderRef.current = next.activeLot?.highest_bidder_id || null;

        setSnapshot(next);
        setError(null);
      } catch (err) {
        setError(err.message);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [roomId, currentUserId]
  );

  // Initial load + clock sync + Realtime subscription
  useEffect(() => {
    if (!roomId || !isSupabaseConfigured()) {
      setLoading(false);
      return;
    }

    syncServerClock();
    refreshSnapshot();

    const clockInterval = setInterval(syncServerClock, 30000);
    const unsubscribe = subscribeToAuctionRoom({
      roomId,
      onEvent: () => {
        refreshSnapshot({ silent: true });
      },
      onStatusChange: (status) => {
        setRealtimeStatus(status);
      },
    });

    return () => {
      clearInterval(clockInterval);
      unsubscribe?.();
    };
  }, [roomId, refreshSnapshot, syncServerClock]);

  // Polling fallback when Realtime disconnects
  useEffect(() => {
    if (!roomId || !isSupabaseConfigured()) return;
    if (realtimeStatus === 'SUBSCRIBED') return;

    const interval = setInterval(() => {
      refreshSnapshot({ silent: true });
    }, 3000);

    return () => clearInterval(interval);
  }, [roomId, realtimeStatus, refreshSnapshot]);

  // Display countdown derived strictly from server expires_at + serverClockOffsetMs
  useEffect(() => {
    const activeLot = snapshot.activeLot;
    if (!activeLot || activeLot.status !== 'active') {
      setRemainingSeconds(0);
      settlingLotIdRef.current = null;
      return;
    }

    const updateTimer = () => {
      const secs = computeRemainingSeconds(
        activeLot.expires_at,
        serverClockOffsetMs,
        Date.now()
      );
      setRemainingSeconds(secs);

      // When server-adjusted timer reaches 0, any connected client may trigger
      // server-authoritative settlement (server verifies clock_timestamp() >= expires_at)
      if (secs === 0 && settlingLotIdRef.current !== activeLot.id) {
        settlingLotIdRef.current = activeLot.id;
        settleExpiredLot(activeLot.id)
          .then(() => refreshSnapshot({ silent: true }))
          .catch(() => {
            // Allow retry on next tick if clock differed by a few milliseconds
            setTimeout(() => {
              if (settlingLotIdRef.current === activeLot.id) {
                settlingLotIdRef.current = null;
              }
            }, 800);
          });
      }
    };

    updateTimer();
    const tick = setInterval(updateTimer, 250);
    return () => clearInterval(tick);
  }, [snapshot.activeLot, serverClockOffsetMs, refreshSnapshot]);

  // Server-authoritative CPU auction bidder when playing Solo CPU Auction
  useEffect(() => {
    const activeLot = snapshot.activeLot;
    const isCpuMatch = Boolean(snapshot.session?.config_snapshot?.is_cpu_match);
    if (
      !isCpuMatch ||
      !activeLot ||
      activeLot.status !== 'active' ||
      activeLot.highest_bidder_is_cpu ||
      snapshot.session?.status !== 'active'
    ) {
      return undefined;
    }

    const bidKey = `${activeLot.id}:${activeLot.current_bid ?? 0}:${activeLot.highest_bidder_id || 'none'}`;
    if (cpuBidAttemptKeyRef.current === bidKey) return undefined;
    cpuBidAttemptKeyRef.current = bidKey;

    const timer = setTimeout(() => {
      executeCpuAuctionStep(roomId, activeLot.id)
        .then((res) => {
          if (res?.bid_placed) refreshSnapshot({ silent: true });
        })
        .catch(() => {
          // Ignore transient race errors
        });
    }, 650);

    return () => clearTimeout(timer);
  }, [roomId, snapshot.activeLot, snapshot.session, refreshSnapshot]);

  const myWallet = useMemo(
    () => snapshot.wallets.find((w) => w.player_id === currentUserId) || null,
    [snapshot.wallets, currentUserId]
  );

  const soldPokemonIds = useMemo(
    () => new Set(snapshot.ownerships.map((o) => o.pokemon_id)),
    [snapshot.ownerships]
  );

  const minimumValidBid = useMemo(
    () => getMinimumValidBid(snapshot.activeLot, snapshot.session),
    [snapshot.activeLot, snapshot.session]
  );

  const ownershipsByOwner = useMemo(() => {
    const map = new Map();
    for (const row of snapshot.ownerships) {
      const key = row.is_cpu ? 'cpu' : row.owner_id;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(row);
    }
    return map;
  }, [snapshot.ownerships]);

  const runAction = useCallback(
    async (fn) => {
      setActionLoading(true);
      setError(null);
      try {
        const res = await fn();
        await refreshSnapshot({ silent: true });
        return res;
      } catch (err) {
        setError(err.message);
        throw err;
      } finally {
        setActionLoading(false);
      }
    },
    [refreshSnapshot]
  );

  return {
    ...snapshot,
    myWallet,
    soldPokemonIds,
    minimumValidBid,
    ownershipsByOwner,
    remainingSeconds,
    serverClockOffsetMs,
    realtimeStatus,
    loading,
    actionLoading,
    error,
    clearError: () => setError(null),
    outbidNotice,
    dismissOutbidNotice: () => setOutbidNotice(null),
    lastSettledLot,
    dismissLastSettledLot: () => setLastSettledLot(null),
    refreshSnapshot,
    startAuction: () => runAction(() => startAuctionSession(roomId)),
    nominatePokemon: (pokemonId, startingPrice = 1) =>
      runAction(() => nominatePokemonLot({ roomId, pokemonId, startingPrice })),
    submitBid: (amount) =>
      runAction(() => {
        setOutbidNotice(null);
        return placeBid({ lotId: snapshot.activeLot?.id, amount });
      }),
    settleLot: (lotId) => runAction(() => settleExpiredLot(lotId)),
    endAuction: () => runAction(() => endAuctionSession(roomId)),
  };
}
