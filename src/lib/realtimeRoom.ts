import { isSupabaseConfigured, supabase } from '../services/supabaseClient.js';

export type RealtimeConnectionState =
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'offline'
  | 'error';

export interface RealtimeTableBinding {
  table: string;
  filter?: string;
  event?: '*' | 'INSERT' | 'UPDATE' | 'DELETE';
  schema?: string;
}

export interface RealtimePresencePayload {
  userId: string;
  displayName?: string;
  role?: 'host' | 'guest' | 'player' | 'spectator';
  ready?: boolean;
  onlineAt?: string;
}

export interface RealtimeRoomOptions {
  mode: string;
  roomId: string;
  tables?: RealtimeTableBinding[];
  broadcastEvents?: string[];
  presence?: RealtimePresencePayload | null;
  dedupe?: boolean;
  maxRetries?: number;
  client?: any;
  onPostgresChange?: (table: string, payload: any) => void;
  onBroadcast?: (event: string, payload: any) => void;
  onPresenceChange?: (members: RealtimePresencePayload[]) => void;
  onStatusChange?: (state: RealtimeConnectionState, rawStatus?: string) => void;
  onSnapshotResync?: (reason: 'subscribed' | 'online' | 'visible' | 'manual_retry') => void;
  onError?: (message: string, detail?: any) => void;
}

export interface RealtimeRoomController {
  sendBroadcast: (event: string, payload: Record<string, any>) => Promise<boolean>;
  updatePresence: (patch: Partial<RealtimePresencePayload>) => Promise<void>;
  retry: () => void;
  getState: () => RealtimeConnectionState;
  unsubscribe: () => void;
}

const BACKOFF_SCHEDULE_MS = [1000, 2000, 4000, 4000, 4000];
let globalChannelSeq = 0;

/**
 * Ensures Supabase Realtime has the active authenticated JWT BEFORE subscribing
 * to any RLS-protected Postgres Changes channel.
 */
export async function ensureRealtimeAuthSession(client: any = supabase): Promise<{
  userId: string | null;
  accessToken: string | null;
}> {
  if (!client?.auth?.getSession) {
    return { userId: null, accessToken: null };
  }
  try {
    const { data, error } = await client.auth.getSession();
    if (error) {
      console.error('[RealtimeRoom] getSession error:', error.message || error);
      return { userId: null, accessToken: null };
    }
    const session = data?.session || null;
    const accessToken = session?.access_token || null;
    if (accessToken && typeof client?.realtime?.setAuth === 'function') {
      try {
        client.realtime.setAuth(accessToken);
      } catch (setAuthErr) {
        console.error('[RealtimeRoom] setAuth warning:', setAuthErr);
      }
    }
    return {
      userId: session?.user?.id ? String(session.user.id) : null,
      accessToken,
    };
  } catch (err) {
    console.error('[RealtimeRoom] ensureRealtimeAuthSession failed:', err);
    return { userId: null, accessToken: null };
  }
}

/**
 * Monotonic revision/timestamp guard to reject stale out-of-order snapshots.
 */
export function createRevisionGuard() {
  let lastRevision = 0;
  return {
    accept(nextRevision: number): boolean {
      const rev = Number(nextRevision);
      if (!Number.isFinite(rev) || rev <= 0) return true;
      if (rev < lastRevision) return false;
      lastRevision = rev;
      return true;
    },
    reset() {
      lastRevision = 0;
    },
    current() {
      return lastRevision;
    },
  };
}

/**
 * Strict role resolver — locks Host vs Guest strictly from server room IDs.
 */
export function resolveRoomRole({
  currentUserId,
  hostId,
  guestId,
}: {
  currentUserId?: string | null;
  hostId?: string | null;
  guestId?: string | null;
}): 'host' | 'guest' | 'spectator' {
  if (!currentUserId) return 'spectator';
  if (hostId && String(currentUserId) === String(hostId)) return 'host';
  if (guestId && String(currentUserId) === String(guestId)) return 'guest';
  return 'spectator';
}

/**
 * Hard guard against silent Bot/CPU takeover in online friend rooms.
 * Bot AI is ONLY allowed when `isCpuMatch === true` and NOT in a human online friend room.
 */
export function shouldAllowBotOpponent({
  isOnlineRoom = false,
  roomId = null,
  roomCode = null,
  isCpuMatch = false,
  explicitUserChoseBot = false,
}: {
  isOnlineRoom?: boolean;
  roomId?: string | null;
  roomCode?: string | null;
  isCpuMatch?: boolean;
  explicitUserChoseBot?: boolean;
}): boolean {
  if (explicitUserChoseBot) return true;
  if (isOnlineRoom) return false;
  if (isCpuMatch === true) return true;
  if (roomId || roomCode) return false;
  return false;
}

/**
 * Maps our normalized RealtimeConnectionState to legacy Supabase status strings
 * for backwards compatibility with existing hooks/tests.
 */
export function mapConnectionStateToLegacyStatus(state: RealtimeConnectionState): string {
  switch (state) {
    case 'connected':
      return 'SUBSCRIBED';
    case 'reconnecting':
      return 'RECONNECTING';
    case 'offline':
      return 'CLOSED';
    case 'error':
      return 'CHANNEL_ERROR';
    case 'connecting':
    default:
      return 'CONNECTING';
  }
}

function buildSafeTopic(client: any, mode: string, roomId: string): string {
  const baseTopic = `room:${String(mode || 'generic').toLowerCase()}:${String(roomId)}`;
  const existing = typeof client?.getChannels === 'function' ? client.getChannels() : [];
  const hasCollision =
    Array.isArray(existing) &&
    existing.some((ch: any) => ch?.topic === baseTopic || ch?.topic === `realtime:${baseTopic}`);
  return hasCollision ? `${baseTopic}:${++globalChannelSeq}` : baseTopic;
}

function extractPresenceList(channel: any): RealtimePresencePayload[] {
  try {
    const raw = typeof channel?.presenceState === 'function' ? channel.presenceState() : {};
    const list: RealtimePresencePayload[] = [];
    for (const [key, entries] of Object.entries(raw || {})) {
      const arr = Array.isArray(entries) ? entries : [];
      const latest: any = arr[arr.length - 1];
      if (latest) {
        list.push({
          userId: String(latest.userId || latest.user_id || key),
          displayName: latest.displayName || latest.display_name || 'Trainer',
          role: latest.role || 'player',
          ready: Boolean(latest.ready),
          onlineAt: latest.onlineAt || new Date().toISOString(),
        });
      }
    }
    return list;
  } catch {
    return [];
  }
}

/**
 * Shared, auth-first, StrictMode-safe Supabase Realtime room controller with:
 * - Postgres Changes + Broadcast (`self: false`) + Presence
 * - Exponential backoff reconnect (`1s -> 2s -> 4s`, max 5 tries + manual `retry()`)
 * - Automatic snapshot resync on `SUBSCRIBED`, `online`, and `visibilitychange`
 * - Zero silent error swallows (`console.error('[RealtimeRoom]', ...)`)
 */
export function createRealtimeRoom(options: RealtimeRoomOptions): RealtimeRoomController {
  const client = options.client || supabase;
  const maxRetries = Math.max(1, Number(options.maxRetries ?? 5));
  const useDedupe = options.dedupe !== false;

  let disposed = false;
  let state: RealtimeConnectionState = 'connecting';
  let activeChannel: any = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let retryCount = 0;
  let currentPresence: RealtimePresencePayload | null = options.presence || null;
  const seenKeys = new Set<string>();

  const setState = (next: RealtimeConnectionState, rawStatus?: string) => {
    if (disposed) return;
    state = next;
    options.onStatusChange?.(next, rawStatus || mapConnectionStateToLegacyStatus(next));
  };

  const isDuplicatePayload = (table: string, payload: any): boolean => {
    if (!useDedupe) return false;
    // IMPORTANT: Never read non-PK columns from payload.old (empty under RLS)
    const rec = payload?.new || {};
    const pk = rec.id ?? rec.room_id ?? payload?.old?.id ?? '';
    const stamp =
      rec.updated_at ||
      rec.locked_at ||
      rec.placed_at ||
      rec.passed_at ||
      rec.created_at ||
      payload?.commit_timestamp ||
      '';
    const key = `${table}:${payload?.eventType || '*'}:${pk}:${stamp}`;
    if (seenKeys.has(key)) return true;
    seenKeys.add(key);
    if (seenKeys.size > 400) {
      const oldest = seenKeys.values().next().value;
      if (oldest !== undefined) seenKeys.delete(oldest);
    }
    return false;
  };

  const cleanupChannel = () => {
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    if (activeChannel && client?.removeChannel) {
      const toRemove = activeChannel;
      activeChannel = null;
      try {
        const res = client.removeChannel(toRemove);
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      } catch {
        // Ignore channel removal race during teardown
      }
    } else {
      activeChannel = null;
    }
  };

  const scheduleReconnect = (reason: string) => {
    if (disposed) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setState('offline', 'OFFLINE');
      return;
    }
    if (retryCount >= maxRetries) {
      const msg = `Realtime connection lost (${reason}). Click Retry to resync.`;
      console.error('[RealtimeRoom]', options.mode, options.roomId, msg);
      setState('error', reason);
      options.onError?.(msg, { reason, retries: retryCount });
      return;
    }
    const delayMs = BACKOFF_SCHEDULE_MS[Math.min(retryCount, BACKOFF_SCHEDULE_MS.length - 1)];
    retryCount += 1;
    console.error(
      `[RealtimeRoom] ${options.mode}:${options.roomId} ${reason} — retrying (${retryCount}/${maxRetries}) in ${delayMs}ms`
    );
    setState('reconnecting', reason);
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = setTimeout(() => {
      if (!disposed) {
        void connect();
      }
    }, delayMs);
  };

  const connect = async () => {
    if (disposed) return;
    if ((!options.client && !isSupabaseConfigured()) || !client || !options.roomId) {
      setState('offline', 'UNCONFIGURED');
      return;
    }

    cleanupChannel();
    setState(retryCount > 0 ? 'reconnecting' : 'connecting');

    // Step 1: Ensure active auth session & Realtime JWT BEFORE subscribing
    const authInfo = await ensureRealtimeAuthSession(client);
    if (disposed) return;

    const topic = buildSafeTopic(client, options.mode, options.roomId);
    const presenceKey = currentPresence?.userId || authInfo.userId || undefined;

    let channel: any;
    try {
      channel = client.channel(topic, {
        config: {
          broadcast: { self: false },
          ...(presenceKey ? { presence: { key: presenceKey } } : {}),
        },
      });
    } catch (err: any) {
      console.error('[RealtimeRoom] Failed to create channel:', err);
      scheduleReconnect('CHANNEL_INIT_ERROR');
      return;
    }

    activeChannel = channel;

    // Step 2: Attach Postgres Changes bindings
    for (const binding of options.tables || []) {
      const pgConfig: Record<string, any> = {
        event: binding.event || '*',
        schema: binding.schema || 'public',
        table: binding.table,
      };
      if (binding.filter) {
        pgConfig.filter = binding.filter;
      }
      channel = channel.on('postgres_changes', pgConfig, (payload: any) => {
        if (disposed) return;
        if (isDuplicatePayload(binding.table, payload)) return;
        options.onPostgresChange?.(binding.table, payload);
      });
    }

    // Step 3: Attach Broadcast bindings
    const broadcastEvents = options.broadcastEvents?.length ? options.broadcastEvents : ['*'];
    for (const evt of broadcastEvents) {
      channel = channel.on('broadcast', { event: evt }, (msg: any) => {
        if (disposed) return;
        const eventName = String(msg?.event || evt);
        options.onBroadcast?.(eventName, msg?.payload ?? msg);
      });
    }

    // Step 4: Attach Presence bindings when requested
    if (currentPresence || options.onPresenceChange) {
      const emitPresence = () => {
        if (disposed || activeChannel !== channel) return;
        options.onPresenceChange?.(extractPresenceList(channel));
      };
      channel = channel
        .on('presence', { event: 'sync' }, emitPresence)
        .on('presence', { event: 'join' }, emitPresence)
        .on('presence', { event: 'leave' }, emitPresence);
    }

    // Step 5: Subscribe with lifecycle status & automatic snapshot resync
    channel.subscribe((status: string, err?: any) => {
      if (disposed || activeChannel !== channel) return;

      if (status === 'SUBSCRIBED') {
        retryCount = 0;
        setState('connected', status);
        if (currentPresence && typeof channel.track === 'function') {
          try {
            const p = channel.track({
              ...currentPresence,
              onlineAt: new Date().toISOString(),
            });
            if (p && typeof p.catch === 'function') p.catch(() => {});
          } catch {
            // Ignore transient presence track error
          }
        }
        options.onSnapshotResync?.('subscribed');
        return;
      }

      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        if (err) {
          console.error('[RealtimeRoom] Subscription error:', status, err);
        }
        scheduleReconnect(status);
        return;
      }

      if (status === 'CLOSED') {
        if (!disposed) {
          scheduleReconnect('CLOSED');
        }
      }
    });
  };

  // Browser online / offline / visibility recovery listeners
  const handleOnline = () => {
    if (disposed) return;
    retryCount = 0;
    if (state !== 'connected') {
      void connect();
    } else {
      options.onSnapshotResync?.('online');
    }
  };

  const handleOffline = () => {
    if (disposed) return;
    setState('offline', 'OFFLINE');
  };

  const handleVisibilityChange = () => {
    if (disposed || typeof document === 'undefined') return;
    if (document.visibilityState === 'visible') {
      if (state !== 'connected') {
        retryCount = 0;
        void connect();
      } else {
        options.onSnapshotResync?.('visible');
      }
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibilityChange);
  }

  void connect();

  return {
    async sendBroadcast(event: string, payload: Record<string, any>): Promise<boolean> {
      if (disposed || !activeChannel || typeof activeChannel.send !== 'function') {
        return false;
      }
      try {
        const res = await activeChannel.send({
          type: 'broadcast',
          event,
          payload: {
            ...payload,
            sentAt: Date.now(),
          },
        });
        return res === 'ok' || res === undefined;
      } catch (err) {
        console.error('[RealtimeRoom] Broadcast send failed:', event, err);
        return false;
      }
    },
    async updatePresence(patch: Partial<RealtimePresencePayload>): Promise<void> {
      if (disposed) return;
      currentPresence = {
        userId: currentPresence?.userId || patch.userId || '',
        ...(currentPresence || {}),
        ...patch,
        onlineAt: new Date().toISOString(),
      };
      if (activeChannel && state === 'connected' && typeof activeChannel.track === 'function') {
        try {
          await activeChannel.track(currentPresence);
        } catch (err) {
          console.error('[RealtimeRoom] Presence update failed:', err);
        }
      }
    },
    retry() {
      if (disposed) return;
      retryCount = 0;
      options.onSnapshotResync?.('manual_retry');
      void connect();
    },
    getState() {
      return state;
    },
    unsubscribe() {
      if (disposed) return;
      disposed = true;
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      cleanupChannel();
    },
  };
}
