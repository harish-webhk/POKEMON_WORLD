import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  evaluateRoomStartReadiness,
  fetchRoomLobby,
  startRoom,
  toggleReadyStatus,
  updateCpuDifficulty,
  updateRoomSettings,
} from '../services/roomService.js';
import {
  fetchRoomMatchConfig,
  saveRoomMatchConfig,
  subscribeToMatchSetup,
} from '../services/matchSetupService.js';
import { saveRoomSelectionFilters } from '../services/randomSelectionService.js';
import {
  saveRoomDraftOrder,
  saveRoomDraftRules,
  saveRoomRoleConfig,
} from '../services/draftService.js';
import { normalizeMatchConfig } from '../utils/matchConfig.js';
import { normalizeSelectionFilters } from '../utils/pokemonSelectionFilters.js';
import { isSupabaseConfigured } from '../services/supabaseClient.js';

export function useMatchSetup(roomId, currentUserId) {
  const [room, setRoom] = useState(null);
  const [activeMembers, setActiveMembers] = useState([]);
  const [myMembership, setMyMembership] = useState(null);
  const [rawConfig, setRawConfig] = useState(null);
  const [loading, setLoading] = useState(Boolean(roomId));
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState(null);
  const [realtimeStatus, setRealtimeStatus] = useState('CONNECTING');
  const refreshSeqRef = useRef(0);
  const refreshInFlightRef = useRef(false);
  const roleMutationSeqRef = useRef(0);
  const lastRoleMutationAtRef = useRef(0);
  const roleSyncInFlightRef = useRef(false);
  const lastConfirmedConfigRef = useRef(null);

  const isStaleConfigEcho = useCallback((incomingConfig) => {
    if (!incomingConfig) return false;
    if (roleSyncInFlightRef.current) return true;
    const localMutAt = lastRoleMutationAtRef.current;
    if (!localMutAt) return false;
    const rawTs = incomingConfig.updated_at || incomingConfig.updatedAt;
    if (!rawTs) {
      // Protect recently mutated local state during brief realtime echo window
      return Date.now() - localMutAt < 1500;
    }
    const incomingMs = Date.parse(rawTs);
    if (!Number.isFinite(incomingMs)) {
      return Date.now() - localMutAt < 1500;
    }
    return incomingMs < localMutAt - 150;
  }, []);

  const refreshAll = useCallback(
    async ({ silent = false } = {}) => {
      if (!roomId || !isSupabaseConfigured()) return;
      if (silent && refreshInFlightRef.current) return;
      refreshInFlightRef.current = true;
      const reqSeq = ++refreshSeqRef.current;
      if (!silent) setLoading(true);
      try {
        const [lobbyData, configData] = await Promise.all([
          fetchRoomLobby(roomId, currentUserId),
          fetchRoomMatchConfig(roomId),
        ]);
        if (reqSeq !== refreshSeqRef.current) return;
        setRoom(lobbyData.room);
        setActiveMembers(lobbyData.activeMembers);
        setMyMembership(lobbyData.myMembership);
        if (!isStaleConfigEcho(configData)) {
          setRawConfig(configData);
          if (configData) {
            lastConfirmedConfigRef.current = configData;
          }
        }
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
    [roomId, currentUserId, isStaleConfigEcho]
  );

  useEffect(() => {
    if (!roomId || !isSupabaseConfigured()) {
      setRoom(null);
      setActiveMembers([]);
      setMyMembership(null);
      setRawConfig(null);
      setLoading(false);
      return undefined;
    }

    refreshAll();

    const unsubscribe = subscribeToMatchSetup({
      roomId,
      onRoomEvent: (payload) => {
        if (payload?.new) {
          setRoom((prev) => ({ ...(prev || {}), ...payload.new }));
        }
        refreshAll({ silent: true });
      },
      onMemberEvent: () => {
        refreshAll({ silent: true });
      },
      onConfigEvent: (payload) => {
        if (payload?.new) {
          if (isStaleConfigEcho(payload.new)) return;
          setRawConfig(payload.new);
          lastConfirmedConfigRef.current = payload.new;
        } else {
          refreshAll({ silent: true });
        }
      },
      onProfileEvent: () => {
        refreshAll({ silent: true });
      },
      onStatusChange: (status) => {
        setRealtimeStatus((prev) => {
          if (status === 'SUBSCRIBED' && prev !== 'SUBSCRIBED') {
            refreshAll({ silent: true });
          }
          return status;
        });
      },
    });

    return () => {
      unsubscribe?.();
    };
  }, [roomId, refreshAll, isStaleConfigEcho]);

  // Keep a lightweight sync pulse while waiting for opponent or when Realtime is disconnected
  useEffect(() => {
    if (!roomId || !isSupabaseConfigured()) return undefined;
    const waitingRoom = room?.status === 'waiting';
    if (realtimeStatus === 'SUBSCRIBED' && !waitingRoom) return undefined;

    const timer = setInterval(() => {
      refreshAll({ silent: true });
    }, realtimeStatus === 'SUBSCRIBED' ? 3000 : 2500);

    return () => clearInterval(timer);
  }, [roomId, realtimeStatus, room?.status, refreshAll]);

  const isHost = Boolean(room && currentUserId && room.host_id === currentUserId);
  const isActiveMember = myMembership?.status === 'active';
  const wasRemoved = myMembership?.status === 'removed';

  const matchConfig = useMemo(
    () => normalizeMatchConfig(rawConfig, room),
    [rawConfig, room]
  );

  const selectionFilters = useMemo(
    () => normalizeSelectionFilters(rawConfig),
    [rawConfig]
  );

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
        await refreshAll({ silent: true });
        return res;
      } catch (err) {
        setError(err.message);
        throw err;
      } finally {
        setActionLoading(false);
      }
    },
    [refreshAll]
  );

  /**
   * Optimistic, non-blocking role config persistence:
   * - Never flips global `actionLoading` (zero card disabling or START DRAFT flicker)
   * - Uses monotonic sequence IDs so stale responses never overwrite newer clicks
   * - Rolls back to last confirmed snapshot on real network failure
   */
  const saveRoleConfigOptimistic = useCallback(
    async (selectedRoles, teamSize = null) => {
      const cleanRoles = Array.isArray(selectedRoles) ? [...selectedRoles] : [];
      const nextSize = Number(teamSize ?? cleanRoles.length);
      const mySeq = ++roleMutationSeqRef.current;
      const mutatedAt = Date.now();
      lastRoleMutationAtRef.current = mutatedAt;
      roleSyncInFlightRef.current = true;

      // Capture last confirmed config for safe rollback before mutating rawConfig
      let snapshotForRollback = lastConfirmedConfigRef.current;
      setRawConfig((prev) => {
        if (!snapshotForRollback && prev) {
          snapshotForRollback = prev;
          lastConfirmedConfigRef.current = prev;
        }
        return {
          ...(prev || {}),
          selected_roles: cleanRoles,
          team_size: nextSize,
          updated_at: new Date(mutatedAt).toISOString(),
        };
      });

      try {
        const updated = await saveRoomRoleConfig(roomId, cleanRoles, nextSize);
        if (mySeq !== roleMutationSeqRef.current) {
          return { ok: true, stale: true };
        }
        const confirmed =
          updated && typeof updated === 'object'
            ? updated
            : {
                ...(lastConfirmedConfigRef.current || {}),
                selected_roles: cleanRoles,
                team_size: nextSize,
                updated_at: new Date().toISOString(),
              };
        lastConfirmedConfigRef.current = confirmed;
        setRawConfig(confirmed);
        return { ok: true, stale: false, config: confirmed };
      } catch (err) {
        if (mySeq !== roleMutationSeqRef.current) {
          return { ok: false, stale: true, error: err };
        }
        const rollbackConfig = lastConfirmedConfigRef.current || snapshotForRollback || null;
        if (rollbackConfig) {
          setRawConfig(rollbackConfig);
        }
        return {
          ok: false,
          stale: false,
          error: err,
          revertedRoles: Array.isArray(rollbackConfig?.selected_roles)
            ? rollbackConfig.selected_roles
            : null,
        };
      } finally {
        if (mySeq === roleMutationSeqRef.current) {
          roleSyncInFlightRef.current = false;
        }
      }
    },
    [roomId]
  );

  return {
    room,
    activeMembers,
    myMembership,
    isHost,
    isActiveMember,
    wasRemoved,
    matchConfig,
    selectionFilters,
    startReadiness,
    loading,
    actionLoading,
    error,
    clearError: () => setError(null),
    realtimeStatus,
    refreshAll,
    saveConfig: (nextConfig) =>
      runAction(() => saveRoomMatchConfig(roomId, nextConfig, activeMembers.length)),
    saveFilters: (nextFilters) =>
      runAction(async () => {
        const updated = await saveRoomSelectionFilters(roomId, nextFilters);
        if (updated && typeof updated === 'object') {
          setRawConfig(updated);
          lastConfirmedConfigRef.current = updated;
        }
        return updated;
      }),
    saveDraftRules: (nextRules) =>
      runAction(() => saveRoomDraftRules(roomId, nextRules)),
    saveDraftOrder: (draftOrder) =>
      runAction(() => saveRoomDraftOrder(roomId, draftOrder)),
    saveRoleConfig: saveRoleConfigOptimistic,
    updateDifficulty: (difficulty) =>
      runAction(() => updateCpuDifficulty(roomId, difficulty)),
    updateRoom: (payload) =>
      runAction(() => updateRoomSettings({ roomId, ...payload })),
    toggleReady: (nextReady) =>
      runAction(() => toggleReadyStatus(roomId, nextReady)),
    startMatch: () => runAction(() => startRoom(roomId)),
  };
}
