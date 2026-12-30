import { useCallback, useEffect, useState } from 'react';
import { subscribeToAuctionRoom } from '../services/auctionService.js';
import { subscribeToPrivateDraft } from '../services/draftService.js';
import { isSupabaseConfigured } from '../services/supabaseClient.js';
import { fetchRoomTeamsSnapshot } from '../services/teamService.js';

export function useRoomTeams(roomId) {
  const [snapshot, setSnapshot] = useState({
    room: null,
    session: null,
    wallets: [],
    ownerships: [],
    lots: [],
    teamsByPlayer: new Map(),
    walletsByPlayer: new Map(),
    reconciliationByPlayer: new Map(),
  });
  const [loading, setLoading] = useState(Boolean(roomId));
  const [error, setError] = useState(null);
  const [realtimeStatus, setRealtimeStatus] = useState('CONNECTING');

  const refreshTeams = useCallback(
    async ({ silent = false } = {}) => {
      if (!roomId || !isSupabaseConfigured()) return;
      if (!silent) setLoading(true);
      try {
        const next = await fetchRoomTeamsSnapshot(roomId);
        setSnapshot(next);
        setError(null);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    },
    [roomId]
  );

  useEffect(() => {
    if (!roomId || !isSupabaseConfigured()) {
      setLoading(false);
      return;
    }

    refreshTeams();

    const unsubscribe = subscribeToAuctionRoom({
      roomId,
      onEvent: (table) => {
        if (
          table === 'player_pokemon_ownership' ||
          table === 'player_wallets' ||
          table === 'auction_lots' ||
          table === 'auction_sessions'
        ) {
          refreshTeams({ silent: true });
        }
      },
      onStatusChange: (status) => {
        setRealtimeStatus(status);
      },
    });

    const unsubDraft = subscribeToPrivateDraft({
      roomId,
      onEvent: () => {
        refreshTeams({ silent: true });
      },
    });

    return () => {
      unsubscribe?.();
      unsubDraft?.();
    };
  }, [roomId, refreshTeams]);

  // Polling fallback when Realtime disconnects
  useEffect(() => {
    if (!roomId || !isSupabaseConfigured()) return;
    if (realtimeStatus === 'SUBSCRIBED') return;

    const interval = setInterval(() => {
      refreshTeams({ silent: true });
    }, 5000);

    return () => clearInterval(interval);
  }, [roomId, realtimeStatus, refreshTeams]);

  return {
    ...snapshot,
    loading,
    error,
    realtimeStatus,
    refreshTeams,
  };
}
