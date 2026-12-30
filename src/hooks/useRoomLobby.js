import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  closeRoom,
  evaluateRoomStartReadiness,
  fetchRoomLobby,
  leaveRoom,
  removeRoomMember,
  startRoom,
  subscribeToRoomLobby,
  toggleReadyStatus,
  updateRoomSettings,
} from '../services/roomService.js';
import { isSupabaseConfigured } from '../services/supabaseClient.js';

export function useRoomLobby(roomId, currentUserId) {
  const [room, setRoom] = useState(null);
  const [activeMembers, setActiveMembers] = useState([]);
  const [myMembership, setMyMembership] = useState(null);
  const [loading, setLoading] = useState(Boolean(roomId));
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState(null);
  const [realtimeStatus, setRealtimeStatus] = useState('CONNECTING');

  const refreshLobby = useCallback(async ({ silent = false } = {}) => {
    if (!roomId || !isSupabaseConfigured()) return;
    if (!silent) setLoading(true);
    try {
      const data = await fetchRoomLobby(roomId, currentUserId);
      setRoom(data.room);
      setActiveMembers(data.activeMembers);
      setMyMembership(data.myMembership);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [roomId, currentUserId]);

  useEffect(() => {
    if (!roomId || !isSupabaseConfigured()) {
      setRoom(null);
      setActiveMembers([]);
      setMyMembership(null);
      setLoading(false);
      return;
    }

    refreshLobby();

    const unsubscribe = subscribeToRoomLobby({
      roomId,
      onRoomEvent: (payload) => {
        if (payload?.new) {
          setRoom((prev) => ({ ...(prev || {}), ...payload.new }));
        }
        // Re-sync cleanly in case membership/host changed simultaneously
        refreshLobby({ silent: true });
      },
      onMemberEvent: () => {
        // Fetch hydrated member + player_profiles rows cleanly from DB source of truth
        refreshLobby({ silent: true });
      },
      onStatusChange: (status) => {
        setRealtimeStatus((prev) => {
          if (status === 'SUBSCRIBED' && prev !== 'SUBSCRIBED') {
            refreshLobby({ silent: true });
          }
          return status;
        });
      },
    });

    return () => {
      unsubscribe?.();
    };
  }, [roomId, refreshLobby]);

  // Fallback polling when Realtime disconnects or times out
  useEffect(() => {
    if (!roomId || !isSupabaseConfigured()) return;
    if (realtimeStatus === 'SUBSCRIBED') return;

    const interval = setInterval(() => {
      refreshLobby({ silent: true });
    }, 5000);

    return () => clearInterval(interval);
  }, [roomId, realtimeStatus, refreshLobby]);

  const isHost = Boolean(room && currentUserId && room.host_id === currentUserId);
  const wasRemoved = myMembership?.status === 'removed';

  const startReadiness = useMemo(
    () => evaluateRoomStartReadiness(room, activeMembers),
    [room, activeMembers]
  );

  const runAction = useCallback(
    async (fn) => {
      setActionLoading(true);
      setError(null);
      try {
        const res = await fn();
        await refreshLobby({ silent: true });
        return res;
      } catch (err) {
        setError(err.message);
        throw err;
      } finally {
        setActionLoading(false);
      }
    },
    [refreshLobby]
  );

  return {
    room,
    activeMembers,
    myMembership,
    isHost,
    wasRemoved,
    startReadiness,
    loading,
    actionLoading,
    error,
    realtimeStatus,
    refreshLobby,
    toggleReady: (nextReady) =>
      runAction(() => toggleReadyStatus(roomId, nextReady)),
    updateSettings: (payload) =>
      runAction(() => updateRoomSettings({ roomId, ...payload })),
    removeMember: (targetPlayerId) =>
      runAction(() => removeRoomMember(roomId, targetPlayerId)),
    leave: () => runAction(() => leaveRoom(roomId)),
    close: () => runAction(() => closeRoom(roomId)),
    start: () => runAction(() => startRoom(roomId)),
  };
}
