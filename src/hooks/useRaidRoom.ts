/**
 * PokéRaid — Shared Auth-First Supabase Realtime Hook
 *
 * Strict Free-Tier Realtime Guardrails:
 *   - Presence (`presence.track()`) is used ONLY for Lobby slots (`userId`, `displayName`,
 *     `ready`, `role`, `onlineAt`). NEVER called on player movement or combat ticks!
 *   - Broadcast (`self: false`) carries all live combat events (`pos` throttled <= 12 Hz,
 *     `move_cast`, `dodge`, `perfect_dodge`, `protect`, `switch_mon`, `hit_claim`,
 *     `player_hp`, `boss_telegraph`, `boss_hp`, `raid_end`).
 *   - Deterministic Host Migration: if the Host leaves Presence mid-battle, the lowest
 *     `slot_index` connected participant seamlessly takes over boss AI authority.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createRealtimeRoom,
  type RealtimeConnectionState,
  type RealtimePresencePayload,
  type RealtimeRoomController,
} from '../lib/realtimeRoom.ts';
import {
  fetchRaidSnapshot,
  type RaidParticipantRecord,
  type RaidRoomRecord,
} from '../services/raidService.ts';

export const RAID_BROADCAST_EVENTS = [
  'pos',
  'move_cast',
  'dodge',
  'perfect_dodge',
  'protect',
  'switch_mon',
  'hit_claim',
  'player_hp',
  'boss_telegraph',
  'boss_hp',
  'shield_state',
  'revive_beacon',
  'revive_progress',
  'player_revived',
  'sync_burst_gauge',
  'sync_burst_request',
  'sync_burst_fire',
  'cpu_batch',
  'raid_ping',
  'raid_end',
] as const;

export type RaidBroadcastEventName = (typeof RAID_BROADCAST_EVENTS)[number];

export interface UseRaidRoomOptions {
  raidId: string | null;
  userId: string | null;
  displayName: string;
  isPractice?: boolean;
  initialRoom?: RaidRoomRecord | null;
  initialParticipants?: RaidParticipantRecord[];
  onBroadcastEvent?: (event: RaidBroadcastEventName, payload: any) => void;
}

export function useRaidRoom({
  raidId,
  userId,
  displayName,
  isPractice = false,
  initialRoom = null,
  initialParticipants = [],
  onBroadcastEvent,
}: UseRaidRoomOptions) {
  const [room, setRoom] = useState<RaidRoomRecord | null>(initialRoom);
  const [participants, setParticipants] = useState<RaidParticipantRecord[]>(initialParticipants);
  const [presenceMembers, setPresenceMembers] = useState<RealtimePresencePayload[]>([]);
  const [connectionState, setConnectionState] = useState<RealtimeConnectionState>(
    isPractice ? 'connected' : 'connecting'
  );
  const [loading, setLoading] = useState(!initialRoom && !isPractice && Boolean(raidId));
  const [error, setError] = useState<string | null>(null);

  const controllerRef = useRef<RealtimeRoomController | null>(null);
  const onBroadcastRef = useRef(onBroadcastEvent);
  onBroadcastRef.current = onBroadcastEvent;

  const lastPosBroadcastTsRef = useRef(0);
  const lastReviveBroadcastTsRef = useRef(0);
  const lastSyncGaugeBroadcastTsRef = useRef(0);
  const lastPingBroadcastTsRef = useRef(0);

  const syncSnapshot = useCallback(async () => {
    if (!raidId || isPractice) return null;
    try {
      const snap = await fetchRaidSnapshot(raidId);
      if (snap.room) {
        setRoom(snap.room);
        setParticipants(snap.participants);
        setError(null);
      }
      return snap;
    } catch (err: any) {
      setError(err?.message || 'Unable to load raid room.');
      return null;
    } finally {
      setLoading(false);
    }
  }, [raidId, isPractice]);

  useEffect(() => {
    if (!raidId || isPractice) {
      setLoading(false);
      setConnectionState('connected');
      return undefined;
    }

    let active = true;
    void syncSnapshot();

    const ctrl = createRealtimeRoom({
      mode: 'pokeraid',
      roomId: raidId,
      tables: [
        { table: 'raid_rooms', filter: `id=eq.${raidId}`, event: '*' },
        { table: 'raid_participants', filter: `raid_id=eq.${raidId}`, event: '*' },
      ],
      broadcastEvents: [...RAID_BROADCAST_EVENTS],
      presence: userId
        ? {
            userId,
            displayName: displayName || 'Trainer',
            role: 'player',
            ready: false,
          }
        : null,
      onPostgresChange: () => {
        if (!active) return;
        void syncSnapshot();
      },
      onBroadcast: (evt, payload) => {
        if (!active) return;
        onBroadcastRef.current?.(evt as RaidBroadcastEventName, payload);
      },
      onPresenceChange: (members) => {
        if (!active) return;
        setPresenceMembers(members);
      },
      onStatusChange: (st) => {
        if (!active) return;
        setConnectionState(st);
      },
      onSnapshotResync: () => {
        if (!active) return;
        void syncSnapshot();
      },
      onError: (msg) => {
        if (!active) return;
        setError(msg);
      },
    });

    controllerRef.current = ctrl;

    return () => {
      active = false;
      ctrl.unsubscribe();
      controllerRef.current = null;
    };
  }, [raidId, userId, displayName, isPractice, syncSnapshot]);

  const sendBroadcast = useCallback(
    async (event: RaidBroadcastEventName, payload: Record<string, any>): Promise<boolean> => {
      if (isPractice || !controllerRef.current) return false;
      // Enforce strict 12 Hz cap on movement snapshots (83ms minimum interval)
      if (event === 'pos') {
        const now = performance.now();
        if (now - lastPosBroadcastTsRef.current < 83) {
          return false;
        }
        lastPosBroadcastTsRef.current = now;
      }
      // Cap revive_progress broadcasts to ~8 Hz (125ms minimum interval)
      if (event === 'revive_progress') {
        const now = performance.now();
        if (now - lastReviveBroadcastTsRef.current < 125) {
          return false;
        }
        lastReviveBroadcastTsRef.current = now;
      }
      // Cap sync_burst_gauge broadcasts to <= 4 Hz (250ms minimum interval)
      if (event === 'sync_burst_gauge') {
        const now = performance.now();
        if (now - lastSyncGaugeBroadcastTsRef.current < 250) {
          return false;
        }
        lastSyncGaugeBroadcastTsRef.current = now;
      }
      // Enforce 2.5s anti-spam cooldown on tactical quick-callout pings
      if (event === 'raid_ping') {
        const now = performance.now();
        if (now - lastPingBroadcastTsRef.current < 2500) {
          return false;
        }
        lastPingBroadcastTsRef.current = now;
      }
      return controllerRef.current.sendBroadcast(event, payload);
    },
    [isPractice]
  );

  // Lobby-only presence ready toggle (NEVER called during battle!)
  const updateLobbyPresenceReady = useCallback(
    async (ready: boolean) => {
      if (isPractice || !controllerRef.current || room?.status !== 'waiting') return;
      await controllerRef.current.updatePresence({ ready });
    },
    [isPractice, room?.status]
  );

  const retryConnection = useCallback(() => {
    controllerRef.current?.retry();
    void syncSnapshot();
  }, [syncSnapshot]);

  const onlineUserIdSet = useMemo(() => {
    const s = new Set<string>();
    for (const m of presenceMembers) {
      if (m.userId) s.add(String(m.userId));
    }
    if (userId) s.add(String(userId));
    return s;
  }, [presenceMembers, userId]);

  // Deterministic Host Authority with automatic host migration if host disconnects
  const effectiveAuthorityUserId = useMemo(() => {
    if (!room) return userId;
    if (isPractice) return userId;
    if (onlineUserIdSet.has(String(room.host_id))) {
      return String(room.host_id);
    }
    const sortedOnline = [...participants]
      .filter((p) => onlineUserIdSet.has(String(p.user_id)))
      .sort((a, b) => a.slot_index - b.slot_index);
    return sortedOnline[0]?.user_id || String(room.host_id);
  }, [room, isPractice, userId, onlineUserIdSet, participants]);

  const isEffectiveAuthority = Boolean(
    userId && effectiveAuthorityUserId && String(userId) === String(effectiveAuthorityUserId)
  );

  return {
    room,
    setRoom,
    participants,
    setParticipants,
    presenceMembers,
    onlineUserIdSet,
    connectionState,
    loading,
    error,
    isEffectiveAuthority,
    effectiveAuthorityUserId,
    sendBroadcast,
    updateLobbyPresenceReady,
    syncSnapshot,
    retryConnection,
  };
}
