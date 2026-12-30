/**
 * Pokémon Legends — Real-Time 1-on-1 Friends Chat Service (Supabase Realtime)
 * Strictly Friends-Only DMs (public.friend_messages), Free-Tier disciplined:
 *  - Cursor-paginated latest 50 messages per thread
 *  - Postgres Changes for live incoming messages & live ✓ -> ✓✓ read receipts
 *  - Ephemeral Broadcast typing indicators (zero DB writes)
 *  - Lightweight Presence channel for Online / In-Game status
 *  - Reuses existing PokéDraft, PokéAuction, and Arena 3D room invite flows
 */
import { createAndSendGameInvitation } from '../services/communityService.js';
import { createRaidRoom, joinRaidRoomByCode } from '../services/raidService.ts';
import { joinArena2DRoom } from '../services/arena2dService.js';
import { joinRoomByCode } from '../services/roomService.js';
import { isSupabaseConfigured, supabase } from '../services/supabaseClient.js';
import {
  CHAT_COOLDOWN_MS,
  CHAT_MAX_LENGTH,
  sanitizeChatMessage,
  type ReportReason,
} from './chatSafety.ts';

export type ChatInviteMode = 'pokedraft' | 'pokeauction' | 'arena3d' | 'raid';

export interface RoomInvitePayload {
  mode: ChatInviteMode;
  room_code: string;
  room_id?: string | null;
  label: string;
  host_handle: string;
  host_id?: string | null;
}

export const CHAT_READ_UPDATED_EVENT = 'poke:chat-read-updated';

export function isInviteHost(
  message: Pick<FriendMessage, 'sender_id' | 'invite_payload'> | null | undefined,
  currentUserId: string | null | undefined
): boolean {
  if (!message || !currentUserId) return false;
  if (String(message.sender_id || '') === String(currentUserId)) return true;
  if (
    message.invite_payload?.host_id &&
    String(message.invite_payload.host_id) === String(currentUserId)
  ) {
    return true;
  }
  return false;
}

export function resolveHostRouteForMode(
  mode: ChatInviteMode | string,
  roomId: string | null,
  roomStatus?: string | null
): { targetRoute: string; roomId: string | null } {
  const cleanMode = String(mode || 'pokedraft').toLowerCase();
  if (cleanMode === 'raid' || cleanMode === 'pokeraid') {
    if (roomStatus === 'active') return { targetRoute: 'raid', roomId: roomId ? `battle/${roomId}` : null };
    if (roomStatus === 'completed' || roomStatus === 'failed') {
      return { targetRoute: 'raid', roomId: roomId ? `results/${roomId}` : null };
    }
    return { targetRoute: 'raid', roomId: roomId ? `lobby/${roomId}` : null };
  }
  if (cleanMode === 'arena3d' || cleanMode === 'arena') {
    return { targetRoute: 'arena-3d', roomId };
  }
  if (cleanMode === 'pokeauction' || cleanMode === 'auction') {
    if (roomStatus === 'in_battle') return { targetRoute: 'battle', roomId };
    return { targetRoute: 'auction', roomId };
  }
  if (roomStatus === 'in_draft') return { targetRoute: 'draft', roomId };
  if (roomStatus === 'in_battle') return { targetRoute: 'battle', roomId };
  return { targetRoute: 'lobby', roomId };
}

export interface FriendMessage {
  id: string;
  conversation_key: string;
  sender_id: string;
  receiver_id: string;
  message_type: 'text' | 'room_invite';
  body: string;
  invite_payload: RoomInvitePayload | null;
  created_at: string;
  read_at: string | null;
  optimistic?: boolean;
  failed?: boolean;
}

export interface FriendConversationSummary {
  friend_id: string;
  conversation_key: string;
  last_message_id: string | null;
  last_message_type: 'text' | 'room_invite' | null;
  last_message_body: string | null;
  last_invite_payload: RoomInvitePayload | null;
  last_sender_id: string | null;
  last_created_at: string | null;
  unread_count: number;
}

export interface PresenceRecord {
  user_id: string;
  status: 'online' | 'in_game' | 'offline';
  activity?: string | null;
}

export const CHAT_PAGE_SIZE = 50;
export const MAX_MESSAGE_LENGTH = CHAT_MAX_LENGTH;
export const SEND_COOLDOWN_MS = CHAT_COOLDOWN_MS;

export const CHALLENGE_MODES: ReadonlyArray<{
  id: ChatInviteMode;
  serviceMode: 'pokedraft' | 'pokeauction' | 'arena' | 'raid';
  title: string;
  defaultLabel: string;
}> = Object.freeze([
  {
    id: 'pokedraft',
    serviceMode: 'pokedraft',
    title: 'POKÉDRAFT INVITE',
    defaultLabel: '5-Slot Role Draft',
  },
  {
    id: 'pokeauction',
    serviceMode: 'pokeauction',
    title: 'POKÉAUCTION INVITE',
    defaultLabel: 'Live 100-Coin Auction',
  },
  {
    id: 'arena3d',
    serviceMode: 'arena',
    title: 'ARENA 3D INVITE',
    defaultLabel: 'Real-Time 3D Battle',
  },
  {
    id: 'raid',
    serviceMode: 'raid',
    title: 'POKÉRAID INVITE',
    defaultLabel: 'Giant Solgaleo Co-op Raid (2–6P)',
  },
]);

export function buildConversationKey(userA: string, userB: string): string {
  const a = String(userA || '').trim();
  const b = String(userB || '').trim();
  return a <= b ? `${a}:${b}` : `${b}:${a}`;
}

export function isChatMigrationMissingError(error: unknown): boolean {
  const msg = String((error as { message?: string } | null)?.message || error || '').toLowerCase();
  return (
    msg.includes('friend_messages') &&
    (msg.includes('does not exist') || msg.includes('could not find') || msg.includes('42p01'))
  ) ||
    msg.includes('get_friend_conversations_summary') ||
    msg.includes('mark_conversation_read') ||
    msg.includes('42p01') ||
    msg.includes('42883') ||
    msg.includes('pgrst202') ||
    msg.includes('pgrst205');
}

export function sanitizeMessageBody(raw: string): string {
  return sanitizeChatMessage(raw);
}

const LOCAL_BLOCKED_KEY_PREFIX = 'pda_blocked_users_v1_';

function readLocalBlockedIds(userId: string): string[] {
  if (typeof window === 'undefined' || !userId) return [];
  try {
    const raw = window.localStorage.getItem(`${LOCAL_BLOCKED_KEY_PREFIX}${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function writeLocalBlockedIds(userId: string, ids: string[]): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    window.localStorage.setItem(
      `${LOCAL_BLOCKED_KEY_PREFIX}${userId}`,
      JSON.stringify(Array.from(new Set(ids)))
    );
  } catch {
    // Ignore storage quota issues
  }
}

export async function fetchBlockedUserIds(userId: string): Promise<string[]> {
  const localIds = readLocalBlockedIds(userId);
  if (!isSupabaseConfigured() || !supabase || !userId) return localIds;
  try {
    const { data, error } = await supabase
      .from('blocked_users')
      .select('blocked_id')
      .eq('blocker_id', userId);
    if (error) return localIds;
    const remoteIds = (data || []).map((r: any) => String(r.blocked_id));
    const merged = Array.from(new Set([...localIds, ...remoteIds]));
    writeLocalBlockedIds(userId, merged);
    return merged;
  } catch {
    return localIds;
  }
}

export async function blockTrainer(blockerId: string, blockedId: string): Promise<void> {
  if (!blockerId || !blockedId || blockerId === blockedId) return;
  const next = Array.from(new Set([...readLocalBlockedIds(blockerId), blockedId]));
  writeLocalBlockedIds(blockerId, next);
  if (!isSupabaseConfigured() || !supabase) return;
  try {
    await supabase
      .from('blocked_users')
      .upsert(
        { blocker_id: blockerId, blocked_id: blockedId },
        { onConflict: 'blocker_id,blocked_id', ignoreDuplicates: true }
      );
  } catch {
    // Local block remains active immediately
  }
}

export async function submitUserReport({
  reporterId,
  reportedUserId,
  messageId = null,
  reason,
  details = '',
}: {
  reporterId: string;
  reportedUserId: string;
  messageId?: string | null;
  reason: ReportReason;
  details?: string;
}): Promise<{ ok: boolean }> {
  if (!reporterId || !reportedUserId || reporterId === reportedUserId) {
    throw new Error('Invalid report target.');
  }
  const cleanDetails = sanitizeChatMessage(details || '').slice(0, 500) || null;
  if (!isSupabaseConfigured() || !supabase) {
    return { ok: true };
  }
  const { error } = await supabase.from('user_reports').insert({
    reporter_id: reporterId,
    reported_user_id: reportedUserId,
    message_id: messageId && /^[0-9a-f-]{36}$/i.test(messageId) ? messageId : null,
    reason,
    details: cleanDetails,
  });
  if (error) {
    throw new Error(error.message || 'Unable to submit report right now.');
  }
  return { ok: true };
}

export function normalizeMessageRow(row: any): FriendMessage {
  return {
    id: String(row.id),
    conversation_key: String(
      row.conversation_key || buildConversationKey(row.sender_id, row.receiver_id)
    ),
    sender_id: String(row.sender_id),
    receiver_id: String(row.receiver_id),
    message_type: row.message_type === 'room_invite' ? 'room_invite' : 'text',
    body: String(row.body ?? ''),
    invite_payload: row.invite_payload || null,
    created_at: String(row.created_at || new Date().toISOString()),
    read_at: row.read_at ? String(row.read_at) : null,
  };
}

export async function fetchFriendConversationsSummary(): Promise<{
  summaries: FriendConversationSummary[];
  migrationPending: boolean;
}> {
  if (!isSupabaseConfigured() || !supabase) {
    return { summaries: [], migrationPending: false };
  }

  const { data, error } = await supabase.rpc('get_friend_conversations_summary');
  if (error) {
    if (isChatMigrationMissingError(error)) {
      return { summaries: [], migrationPending: true };
    }
    throw new Error(error.message);
  }

  const summaries: FriendConversationSummary[] = (data || []).map((row: any) => ({
    friend_id: String(row.friend_id),
    conversation_key: String(row.conversation_key),
    last_message_id: row.last_message_id ? String(row.last_message_id) : null,
    last_message_type: row.last_message_type || null,
    last_message_body: row.last_message_body ?? null,
    last_invite_payload: row.last_invite_payload || null,
    last_sender_id: row.last_sender_id ? String(row.last_sender_id) : null,
    last_created_at: row.last_created_at ? String(row.last_created_at) : null,
    unread_count: Number(row.unread_count || 0),
  }));

  return { summaries, migrationPending: false };
}

export async function fetchThreadMessages({
  userId,
  friendId,
  limit = CHAT_PAGE_SIZE,
  beforeCreatedAt = null,
}: {
  userId: string;
  friendId: string;
  limit?: number;
  beforeCreatedAt?: string | null;
}): Promise<{
  messages: FriendMessage[];
  hasMore: boolean;
  migrationPending: boolean;
}> {
  if (!isSupabaseConfigured() || !supabase || !userId || !friendId) {
    return { messages: [], hasMore: false, migrationPending: false };
  }

  const convKey = buildConversationKey(userId, friendId);
  let query = supabase
    .from('friend_messages')
    .select(
      'id, conversation_key, sender_id, receiver_id, message_type, body, invite_payload, created_at, read_at'
    )
    .eq('conversation_key', convKey)
    .order('created_at', { ascending: false })
    .limit(limit + 1);

  if (beforeCreatedAt) {
    query = query.lt('created_at', beforeCreatedAt);
  }

  const { data, error } = await query;
  if (error) {
    if (isChatMigrationMissingError(error)) {
      return { messages: [], hasMore: false, migrationPending: true };
    }
    throw new Error(error.message);
  }

  const rows = Array.isArray(data) ? data : [];
  const hasMore = rows.length > limit;
  const trimmed = hasMore ? rows.slice(0, limit) : rows;
  // Reverse into chronological order (oldest -> newest)
  const messages = trimmed.map(normalizeMessageRow).reverse();

  return { messages, hasMore, migrationPending: false };
}

export async function sendTextMessage({
  senderId,
  receiverId,
  body,
}: {
  senderId: string;
  receiverId: string;
  body: string;
}): Promise<FriendMessage> {
  if (!isSupabaseConfigured() || !supabase) {
    throw new Error('Supabase is required for real-time Friends Chat.');
  }
  const cleanBody = sanitizeMessageBody(body);
  if (!cleanBody) {
    throw new Error('Message cannot be empty.');
  }

  const convKey = buildConversationKey(senderId, receiverId);
  const { data, error } = await supabase
    .from('friend_messages')
    .insert({
      conversation_key: convKey,
      sender_id: senderId,
      receiver_id: receiverId,
      message_type: 'text',
      body: cleanBody,
      invite_payload: null,
    })
    .select(
      'id, conversation_key, sender_id, receiver_id, message_type, body, invite_payload, created_at, read_at'
    )
    .single();

  if (error) {
    if (error.message?.toLowerCase().includes('row-level security')) {
      throw new Error('You can only message mutually accepted friends.');
    }
    throw new Error(error.message);
  }

  return normalizeMessageRow(data);
}

export async function sendRoomInviteMessage({
  senderId,
  receiverId,
  mode,
  hostHandle,
  displayName,
  label,
}: {
  senderId: string;
  receiverId: string;
  mode: ChatInviteMode;
  hostHandle: string;
  displayName: string;
  label?: string;
}): Promise<{
  message: FriendMessage;
  roomId: string | null;
  roomCode: string;
  targetRoute: string;
}> {
  if (!isSupabaseConfigured() || !supabase) {
    throw new Error('Supabase is required to send live room invites.');
  }

  const modeMeta = CHALLENGE_MODES.find((m) => m.id === mode) || CHALLENGE_MODES[0];

  // Reuse existing room creation + game_invitations pipeline (or PokéRaid room creation)
  let roomCode = '';
  let roomId: string | null = null;
  if (modeMeta.id === 'raid') {
    const raidCreated = await createRaidRoom({
      hostId: senderId,
      displayName: displayName || hostHandle || 'Trainer',
      squad: [],
      bossId: 'solgaleo',
      arenaTheme: 'grass',
    });
    roomCode = raidCreated.room.room_code;
    roomId = raidCreated.room.id;
  } else {
    const inviteRes = await createAndSendGameInvitation({
      recipientId: receiverId,
      gameMode: modeMeta.serviceMode,
      displayName: displayName || hostHandle || 'Trainer',
    });
    roomCode = inviteRes.roomCode;
    roomId = inviteRes.roomId || null;
  }

  const payload: RoomInvitePayload = {
    mode: modeMeta.id,
    room_code: roomCode,
    room_id: roomId,
    label: label || modeMeta.defaultLabel,
    host_handle: String(hostHandle || displayName || 'trainer').replace(/^@+/, ''),
    host_id: senderId,
  };

  if (!payload.room_id) {
    throw new Error('Room was created without a valid room ID.');
  }

  const convKey = buildConversationKey(senderId, receiverId);
  const { data, error } = await supabase
    .from('friend_messages')
    .insert({
      conversation_key: convKey,
      sender_id: senderId,
      receiver_id: receiverId,
      message_type: 'room_invite',
      body: `${modeMeta.title} • ${payload.label} (#${payload.room_code})`,
      invite_payload: payload,
    })
    .select(
      'id, conversation_key, sender_id, receiver_id, message_type, body, invite_payload, created_at, read_at'
    )
    .single();

  if (error) {
    throw new Error(error.message);
  }

  const hostDest = resolveHostRouteForMode(modeMeta.id, payload.room_id, 'waiting');

  return {
    message: normalizeMessageRow(data),
    roomId: hostDest.roomId,
    roomCode,
    targetRoute: hostDest.targetRoute,
  };
}

/**
 * Re-enter an existing room directly as the seated Host (NEVER calls guest-join RPCs,
 * never duplicates the host's seat, and verifies the room has not ended/expired).
 */
export async function enterHostChatRoomInvite(
  payload: RoomInvitePayload
): Promise<{ targetRoute: string; roomId: string | null }> {
  const mode = String(payload?.mode || 'pokedraft').toLowerCase();
  let roomId = payload?.room_id ? String(payload.room_id) : null;
  const code = String(payload?.room_code || '').trim().toUpperCase();

  if (!isSupabaseConfigured() || !supabase) {
    return resolveHostRouteForMode(mode, roomId);
  }

  if (mode === 'raid' || mode === 'pokeraid') {
    return resolveHostRouteForMode('raid', roomId, 'waiting');
  }

  if (mode === 'arena3d' || mode === 'arena') {
    let session: any = null;
    if (roomId) {
      const { data } = await supabase
        .from('arena_2d_sessions')
        .select('room_id, status')
        .eq('room_id', roomId)
        .maybeSingle();
      session = data;
    } else if (code) {
      const { data: roomRow } = await supabase
        .from('rooms')
        .select('id, status')
        .eq('invite_code', code)
        .maybeSingle();
      if (roomRow?.id) {
        roomId = String(roomRow.id);
        const { data } = await supabase
          .from('arena_2d_sessions')
          .select('room_id, status')
          .eq('room_id', roomId)
          .maybeSingle();
        session = data;
      }
    }

    if (!roomId) {
      throw new Error('This Arena 3D room could not be found or has expired.');
    }
    if (session?.status === 'completed' || session?.status === 'cancelled') {
      throw new Error('This Arena 3D match has already ended.');
    }
    return { targetRoute: 'arena-3d', roomId };
  }

  // PokéDraft & PokéAuction host re-entry
  let roomRow: any = null;
  if (roomId) {
    const { data } = await supabase
      .from('rooms')
      .select('id, status, game_mode')
      .eq('id', roomId)
      .maybeSingle();
    roomRow = data;
  } else if (code) {
    const { data } = await supabase
      .from('rooms')
      .select('id, status, game_mode')
      .eq('invite_code', code)
      .maybeSingle();
    roomRow = data;
  }

  if (!roomRow?.id) {
    throw new Error('This match room has expired or was closed.');
  }

  const status = String(roomRow.status || '').toLowerCase();
  if (status === 'closed' || status === 'cancelled' || status === 'expired') {
    throw new Error('This match room has been closed or expired.');
  }

  return resolveHostRouteForMode(
    roomRow.game_mode === 'auction' ? 'pokeauction' : mode,
    String(roomRow.id),
    status
  );
}

export async function joinChatRoomInvite(
  payload: RoomInvitePayload,
  currentUserId?: string | null
): Promise<{ targetRoute: string; roomId: string | null }> {
  const code = String(payload?.room_code || '').trim();
  if (!code) {
    throw new Error('Invalid room invite code.');
  }
  const mode = String(payload?.mode || 'pokedraft').toLowerCase();

  if (mode === 'raid' || mode === 'pokeraid') {
    const joined = await joinRaidRoomByCode({
      roomCode: code,
      displayName: 'Trainer',
      squad: [],
    });
    return {
      targetRoute: 'raid',
      roomId: `lobby/${joined.room.id}`,
    };
  }

  if (mode === 'arena3d' || mode === 'arena') {
    try {
      const joined = await joinArena2DRoom(code);
      return {
        targetRoute: 'arena-3d',
        roomId: joined?.room_id || joined?.id || payload.room_id || null,
      };
    } catch (err: any) {
      // If guest already joined this live Arena 3D room, re-enter cleanly
      if (isSupabaseConfigured() && supabase && currentUserId && payload.room_id) {
        const { data: existing } = await supabase
          .from('arena_2d_sessions')
          .select('room_id, host_id, guest_id, status')
          .eq('room_id', payload.room_id)
          .maybeSingle();
        if (
          existing &&
          (existing.host_id === currentUserId || existing.guest_id === currentUserId) &&
          existing.status !== 'completed' &&
          existing.status !== 'cancelled'
        ) {
          return { targetRoute: 'arena-3d', roomId: String(existing.room_id) };
        }
      }
      const msg = String(err?.message || '').toLowerCase();
      if (msg.includes('full') || msg.includes('completed') || msg.includes('not found') || msg.includes('expired')) {
        throw new Error('This Arena 3D room is already full, finished, or expired.');
      }
      throw new Error(err?.message || 'Unable to join Arena 3D room right now.');
    }
  }

  try {
    const joined = await joinRoomByCode(code);
    const joinedRoomId = joined?.id || joined?.room_id || payload.room_id || null;
    const targetRoute = mode === 'pokeauction' || mode === 'auction' ? 'auction' : 'lobby';
    return {
      targetRoute,
      roomId: joinedRoomId ? String(joinedRoomId) : null,
    };
  } catch (err: any) {
    // If guest is already a member of this active room, route them directly back in
    if (isSupabaseConfigured() && supabase && currentUserId && payload.room_id) {
      const { data: roomRow } = await supabase
        .from('rooms')
        .select('id, status, game_mode')
        .eq('id', payload.room_id)
        .maybeSingle();
      const status = String(roomRow?.status || '').toLowerCase();
      if (roomRow?.id && !['closed', 'cancelled', 'expired'].includes(status)) {
        const { data: member } = await supabase
          .from('room_members')
          .select('player_id, status')
          .eq('room_id', roomRow.id)
          .eq('player_id', currentUserId)
          .maybeSingle();
        if (member && member.status !== 'left' && member.status !== 'removed') {
          return resolveHostRouteForMode(
            roomRow.game_mode === 'auction' ? 'pokeauction' : mode,
            String(roomRow.id),
            status
          );
        }
      }
    }
    const msg = String(err?.message || '').toLowerCase();
    if (
      msg.includes('full') ||
      msg.includes('waiting') ||
      msg.includes('closed') ||
      msg.includes('expired') ||
      msg.includes('not found')
    ) {
      throw new Error('This match room has already started, is full, or has expired.');
    }
    throw new Error(err?.message || 'Unable to join room right now.');
  }
}

export async function markConversationRead(friendId: string): Promise<number> {
  if (!isSupabaseConfigured() || !supabase || !friendId) return 0;
  try {
    const { data, error } = await supabase.rpc('mark_conversation_read', {
      p_friend_id: friendId,
    });
    if (!error) {
      const updated = Number(data || 0);
      if (updated > 0 && typeof window !== 'undefined') {
        try {
          window.dispatchEvent(
            new CustomEvent(CHAT_READ_UPDATED_EVENT, { detail: { friendId, updated } })
          );
        } catch {
          // Ignore event dispatch failure
        }
      }
      return updated;
    }
    return 0;
  } catch {
    return 0;
  }
}

export function subscribeUserFriendMessages(
  userId: string,
  {
    onIncomingInsert,
    onOutgoingReadUpdate,
  }: {
    onIncomingInsert: (msg: FriendMessage) => void;
    onOutgoingReadUpdate: (msg: FriendMessage) => void;
  }
): () => void {
  if (!isSupabaseConfigured() || !supabase || !userId) {
    return () => {};
  }

  let active = true;
  let channel: any = null;

  (async () => {
    try {
      const { data } = await supabase.auth.getSession();
      if (data?.session?.access_token && typeof (supabase as any)?.realtime?.setAuth === 'function') {
        (supabase as any).realtime.setAuth(data.session.access_token);
      }
    } catch {
      // Proceed with current client auth token
    }
    if (!active) return;

    channel = supabase
      .channel(`friends-dm-pg:${userId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'friend_messages',
          filter: `receiver_id=eq.${userId}`,
        },
        (payload: any) => {
          if (payload?.new) {
            onIncomingInsert(normalizeMessageRow(payload.new));
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'friend_messages',
          filter: `sender_id=eq.${userId}`,
        },
        (payload: any) => {
          if (payload?.new) {
            onOutgoingReadUpdate(normalizeMessageRow(payload.new));
          }
        }
      )
      .subscribe();
  })();

  return () => {
    active = false;
    try {
      if (channel) supabase.removeChannel(channel);
    } catch {
      // Ignore cleanup errors
    }
  };
}

export function subscribeConversationTyping(
  conversationKey: string,
  userId: string,
  onTypingEvent: (payload: { userId: string; isTyping: boolean }) => void
): {
  sendTyping: (isTyping: boolean) => void;
  unsubscribe: () => void;
} {
  if (!isSupabaseConfigured() || !supabase || !conversationKey || !userId) {
    return {
      sendTyping: () => {},
      unsubscribe: () => {},
    };
  }

  const channel = supabase
    .channel(`friends-dm:${conversationKey}`, {
      config: { broadcast: { self: false } },
    })
    .on('broadcast', { event: 'typing' }, (msg: any) => {
      const p = msg?.payload;
      if (!p || String(p.userId) === userId) return;
      onTypingEvent({
        userId: String(p.userId),
        isTyping: Boolean(p.isTyping),
      });
    })
    .subscribe();

  const sendTyping = (isTyping: boolean) => {
    try {
      channel.send({
        type: 'broadcast',
        event: 'typing',
        payload: { type: 'typing', userId, isTyping: Boolean(isTyping) },
      });
    } catch {
      // Ephemeral typing event — fail silently
    }
  };

  return {
    sendTyping,
    unsubscribe: () => {
      try {
        supabase.removeChannel(channel);
      } catch {
        // Ignore cleanup errors
      }
    },
  };
}

export type InviteRoomLifecycleState = 'open' | 'in_progress' | 'closed';

export interface InviteRoomStatusInfo {
  state: InviteRoomLifecycleState;
  rawStatus: string;
}

const CLOSED_ROOM_STATUSES = new Set([
  'missing',
  'closed',
  'cancelled',
  'expired',
  'completed',
  'finished',
  'failed',
  'abandoned',
]);

const IN_PROGRESS_ROOM_STATUSES = new Set([
  'active',
  'in_draft',
  'in_auction',
  'in_battle',
  'pre_auction',
  'playing',
]);

export const INVITE_STALE_EXPIRY_MS = 2 * 60 * 60 * 1000; // 2 hours

/**
 * Pure helper classifying an invite card's live room status into
 * `'open' | 'in_progress' | 'closed'`.
 */
export function resolveInviteRoomLifecycle(
  rawStatus: string | null | undefined,
  createdAtIso: string | null | undefined,
  nowMs: number = Date.now()
): InviteRoomStatusInfo {
  const clean = String(rawStatus || '').trim().toLowerCase();
  if (clean && CLOSED_ROOM_STATUSES.has(clean)) {
    return { state: 'closed', rawStatus: clean };
  }
  const createdMs = createdAtIso ? new Date(createdAtIso).getTime() : NaN;
  const isStale = Number.isFinite(createdMs) && nowMs - createdMs > INVITE_STALE_EXPIRY_MS;

  if (!clean) {
    return isStale
      ? { state: 'closed', rawStatus: 'expired' }
      : { state: 'open', rawStatus: 'unknown' };
  }
  if (clean === 'waiting' && isStale) {
    return { state: 'closed', rawStatus: 'expired' };
  }
  if (IN_PROGRESS_ROOM_STATUSES.has(clean)) {
    return { state: 'in_progress', rawStatus: clean };
  }
  return { state: 'open', rawStatus: clean };
}

export function isRoomClosedErrorMessage(errMsg: string | null | undefined): boolean {
  const msg = String(errMsg || '').toLowerCase();
  return (
    msg.includes('closed') ||
    msg.includes('expired') ||
    msg.includes('ended') ||
    msg.includes('cancelled') ||
    msg.includes('canceled') ||
    msg.includes('completed') ||
    msg.includes('finished') ||
    msg.includes('not found') ||
    msg.includes('could not be found') ||
    msg.includes('no longer')
  );
}

/**
 * Batch-resolves live room statuses for all `room_invite` messages in a chat thread.
 * Prefers server-side `get_chat_invite_room_statuses_rpc` (migration 073, RLS-safe),
 * and transparently falls back to direct table reads + 2h stale expiry check.
 */
export async function fetchChatInviteRoomStatuses(
  messages: FriendMessage[]
): Promise<Record<string, InviteRoomStatusInfo>> {
  const inviteMessages = (messages || []).filter(
    (m) => m?.message_type === 'room_invite' && m?.invite_payload
  );
  if (inviteMessages.length === 0) return {};

  const out: Record<string, InviteRoomStatusInfo> = {};
  const nowMs = Date.now();

  if (!isSupabaseConfigured() || !supabase) {
    for (const m of inviteMessages) {
      out[m.id] = resolveInviteRoomLifecycle(null, m.created_at, nowMs);
    }
    return out;
  }

  // 1. Primary path: Authoritative server-side RPC (handles RLS for both host & guest)
  const uuidIds = inviteMessages
    .map((m) => m.id)
    .filter((id) => /^[0-9a-f-]{36}$/i.test(id));

  if (uuidIds.length > 0) {
    try {
      const { data, error } = await supabase.rpc('get_chat_invite_room_statuses_rpc', {
        p_message_ids: uuidIds,
      });
      if (!error && data && typeof data === 'object') {
        for (const m of inviteMessages) {
          const entry = (data as Record<string, any>)[m.id];
          if (entry && typeof entry.state === 'string') {
            out[m.id] = {
              state:
                entry.state === 'closed'
                  ? 'closed'
                  : entry.state === 'in_progress'
                    ? 'in_progress'
                    : 'open',
              rawStatus: String(entry.raw_status || entry.state),
            };
          } else {
            out[m.id] = resolveInviteRoomLifecycle(null, m.created_at, nowMs);
          }
        }
        return out;
      }
    } catch {
      // Fall through to direct fallback below
    }
  }

  // 2. Fallback when migration 073 is not yet applied: query visible rows + 2h stale check
  const regularRoomIds: string[] = [];
  const raidRoomIds: string[] = [];
  for (const m of inviteMessages) {
    const rid = m.invite_payload?.room_id;
    if (!rid || !/^[0-9a-f-]{36}$/i.test(rid)) continue;
    const mode = String(m.invite_payload?.mode || '').toLowerCase();
    if (mode === 'raid' || mode === 'pokeraid') raidRoomIds.push(rid);
    else regularRoomIds.push(rid);
  }

  const roomStatusById: Record<string, { status: string; created_at?: string }> = {};
  const raidStatusById: Record<string, { status: string; created_at?: string }> = {};

  try {
    const [roomsRes, raidsRes] = await Promise.all([
      regularRoomIds.length > 0
        ? supabase.from('rooms').select('id, status, created_at').in('id', regularRoomIds)
        : Promise.resolve({ data: [] }),
      raidRoomIds.length > 0
        ? supabase.from('raid_rooms').select('id, status, created_at').in('id', raidRoomIds)
        : Promise.resolve({ data: [] }),
    ]);
    for (const r of (roomsRes?.data || []) as any[]) {
      roomStatusById[String(r.id)] = { status: r.status, created_at: r.created_at };
    }
    for (const r of (raidsRes?.data || []) as any[]) {
      raidStatusById[String(r.id)] = { status: r.status, created_at: r.created_at };
    }
  } catch {
    // Keep stale-age fallback
  }

  for (const m of inviteMessages) {
    const rid = m.invite_payload?.room_id ? String(m.invite_payload.room_id) : '';
    const mode = String(m.invite_payload?.mode || '').toLowerCase();
    const hit =
      mode === 'raid' || mode === 'pokeraid'
        ? raidStatusById[rid]
        : roomStatusById[rid];
    out[m.id] = resolveInviteRoomLifecycle(
      hit?.status || null,
      hit?.created_at || m.created_at,
      nowMs
    );
  }

  return out;
}

export function subscribeFriendsPresence(
  userId: string,
  initialMeta: { status: 'online' | 'in_game'; activity?: string | null },
  onSync: (presenceMap: Record<string, PresenceRecord>) => void
): () => void {
  if (!isSupabaseConfigured() || !supabase || !userId) {
    return () => {};
  }

  const channel = supabase.channel('friends-chat-presence', {
    config: { presence: { key: userId } },
  });

  const emitState = () => {
    try {
      const state = channel.presenceState() || {};
      const next: Record<string, PresenceRecord> = {};
      for (const [key, entries] of Object.entries(state)) {
        const list = Array.isArray(entries) ? entries : [];
        const latest: any = list[list.length - 1];
        if (latest) {
          next[key] = {
            user_id: String(latest.user_id || key),
            status: latest.status === 'in_game' ? 'in_game' : 'online',
            activity: latest.activity || null,
          };
        }
      }
      onSync(next);
    } catch {
      // Ignore sync error
    }
  };

  channel
    .on('presence', { event: 'sync' }, emitState)
    .on('presence', { event: 'join' }, emitState)
    .on('presence', { event: 'leave' }, emitState)
    .subscribe(async (status: string) => {
      if (status === 'SUBSCRIBED') {
        try {
          await channel.track({
            user_id: userId,
            status: initialMeta.status || 'online',
            activity: initialMeta.activity || null,
          });
        } catch {
          // Ignore track failure
        }
      }
    });

  return () => {
    try {
      supabase.removeChannel(channel);
    } catch {
      // Ignore cleanup errors
    }
  };
}
