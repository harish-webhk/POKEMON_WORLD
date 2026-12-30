import { createRealtimeRoom, mapConnectionStateToLegacyStatus } from '../lib/realtimeRoom.ts';
import { isSupabaseConfigured, supabase } from './supabaseClient.js';
import {
  filterActiveRooms,
  filterCompletedRooms,
  isRoomStatusActive,
  normalizeCpuDifficulty,
} from '../battle/cpuDecisionEngine.js';
import { loadLocalDraftHistory } from '../utils/localDraftEngine.js';

function assertSupabase() {
  if (!isSupabaseConfigured() || !supabase) {
    throw new Error(
      'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.'
    );
  }
  return supabase;
}

export function validateRoomName(name) {
  const trimmed = String(name || '').trim();
  if (!trimmed) return 'Room name is required.';
  if (trimmed.length < 2) return 'Room name must be at least 2 characters.';
  if (trimmed.length > 60) return 'Room name must be 60 characters or fewer.';
  return null;
}

export function validateMaxPlayers(maxPlayers) {
  const num = Number(maxPlayers);
  if (!Number.isInteger(num) || num < 2 || num > 8) {
    return 'Maximum players must be a whole number between 2 and 8.';
  }
  return null;
}

export const INVITE_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function normalizeInviteCode(code) {
  return String(code || '').replace(/\s+/g, '').toUpperCase();
}

export function validateInviteCode(code) {
  const clean = normalizeInviteCode(code);
  if (!clean) return 'Invitation code is required.';
  if (!/^[A-Z0-9]{4,16}$/.test(clean)) {
    return 'Invitation code must contain only letters and numbers.';
  }
  return null;
}

/**
 * Pure helper evaluating whether a waiting lobby meets start requirements:
 * - Room is in 'waiting' status
 * - At least 2 active players (or room.min_players)
 * - Every active player is marked ready
 */
export function evaluateRoomStartReadiness(room, activeMembers = []) {
  if (!room) {
    return { canStart: false, reason: 'Room not loaded.' };
  }
  if (room.status !== 'waiting') {
    return {
      canStart: false,
      reason: `Room cannot start while status is "${room.status}".`,
    };
  }
  const minPlayers = room.min_players ?? 2;
  if (activeMembers.length < minPlayers) {
    return {
      canStart: false,
      reason: `At least ${minPlayers} players are required to start (${activeMembers.length} joined).`,
    };
  }
  const unreadyCount = activeMembers.filter((m) => !m.is_ready).length;
  if (unreadyCount > 0) {
    return {
      canStart: false,
      reason: `${unreadyCount} player${unreadyCount === 1 ? ' is' : 's are'} not ready yet.`,
    };
  }
  return { canStart: true, reason: 'All players are ready. Host may start the game.' };
}

export async function createPrivateRoom({
  roomName,
  maxPlayers = 8,
  gameMode = 'draft',
  clientRequestId = null,
}) {
  const client = assertSupabase();
  const nameErr = validateRoomName(roomName);
  if (nameErr) throw new Error(nameErr);
  const maxErr = validateMaxPlayers(maxPlayers);
  if (maxErr) throw new Error(maxErr);

  const reqId =
    clientRequestId ||
    (typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : null);

  const rpcPayload = {
    p_room_name: String(roomName).trim(),
    p_max_players: Number(maxPlayers),
    p_client_request_id: reqId,
  };
  if (gameMode === 'auction') {
    rpcPayload.p_game_mode = 'auction';
  }

  const { data, error } = await client.rpc('create_private_room', rpcPayload);
  if (error) throw new Error(error.message);
  return data;
}

export async function createCpuRoom({
  roomName = 'Solo CPU Match',
  gameMode = 'draft',
  difficulty = 'normal',
  draftOrder = 'alternating',
  clientRequestId = null,
}) {
  const client = assertSupabase();
  const reqId =
    clientRequestId ||
    (typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : null);

  const normalizedDiff = normalizeCpuDifficulty(difficulty);
  const normalizedOrder = draftOrder === 'snake' ? 'snake' : 'alternating';

  const params = {
    p_room_name: String(roomName || 'Solo CPU Match').trim(),
    p_game_mode: gameMode === 'auction' ? 'auction' : 'draft',
    p_cpu_difficulty: normalizedDiff,
    p_client_request_id: reqId,
  };
  if (normalizedOrder === 'snake') {
    params.p_draft_order = 'snake';
  }

  let { data, error } = await client.rpc('create_cpu_room', params);
  if (
    error &&
    params.p_draft_order &&
    (error.code === 'PGRST202' || String(error.message || '').includes('p_draft_order'))
  ) {
    delete params.p_draft_order;
    ({ data, error } = await client.rpc('create_cpu_room', params));
  }
  if (error) throw new Error(error.message);
  return data;
}

export async function updateCpuDifficulty(roomId, difficulty) {
  const client = assertSupabase();
  const normalizedDiff = normalizeCpuDifficulty(difficulty);
  const { data, error } = await client.rpc('update_cpu_difficulty', {
    p_room_id: roomId,
    p_cpu_difficulty: normalizedDiff,
  });
  if (error) {
    const raw = String(error.message || '');
    if (error.code === 'PGRST202' || raw.includes('update_cpu_difficulty')) {
      throw new Error('Expert/live CPU difficulty switcher requires Migration 015 in Supabase SQL Editor.');
    }
    throw new Error(raw);
  }
  return data;
}

export async function cancelRoom(roomId) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('cancel_room', { p_room_id: roomId });
  if (error) throw new Error(error.message);
  return data;
}

export async function joinHumanMatchmaking({
  gameMode = 'draft',
  preferences = {},
}) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('join_human_matchmaking', {
    p_game_mode: gameMode === 'auction' ? 'auction' : 'draft',
    p_preferences: preferences || {},
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function pollHumanMatchmaking() {
  const client = assertSupabase();
  const { data, error } = await client.rpc('poll_human_matchmaking');
  if (error) throw new Error(error.message);
  return data;
}

export async function cancelHumanMatchmaking() {
  const client = assertSupabase();
  const { data, error } = await client.rpc('cancel_human_matchmaking');
  if (error) throw new Error(error.message);
  return data;
}

export async function createConfiguredRoom(payload = {}) {
  const client = assertSupabase();
  const reqId =
    payload.client_request_id ||
    (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : null);

  const fullPayload = {
    ...payload,
    client_request_id: reqId,
  };

  const { data, error } = await client.rpc('create_configured_room', {
    p_payload: fullPayload,
  });

  if (error) {
    const raw = String(error.message || '');
    const missingRpc =
      error.code === 'PGRST202' ||
      raw.includes('create_configured_room') ||
      raw.includes('schema cache');

    // Graceful fallback if Migration 013 hasn't been applied yet in Supabase
    if (missingRpc) {
      const room = payload.is_cpu_match
        ? await createCpuRoom({
            roomName: payload.room_name || 'Solo CPU Match',
            gameMode: payload.game_mode || 'draft',
            difficulty: payload.cpu_difficulty || 'normal',
            clientRequestId: reqId,
          })
        : await createPrivateRoom({
            roomName: payload.room_name || 'Indigo PokéDraft Cup',
            maxPlayers: Number(payload.max_players || 2),
            gameMode: payload.game_mode || 'draft',
            clientRequestId: reqId,
          });
      return {
        room,
        matchConfig: null,
        member: null,
        idempotentReplay: false,
      };
    }

    const match = raw.match(/^\[([A-Z0-9_]+)\]\s*(.*)$/);
    const err = new Error(match ? match[2] || raw : raw);
    if (match) err.code = match[1];
    throw err;
  }

  return {
    room: data?.room || null,
    matchConfig: data?.match_config || null,
    member: data?.member || null,
    idempotentReplay: Boolean(data?.idempotent_replay),
  };
}

export async function updateMyRoomDisplayName(roomId, displayName) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('update_my_room_display_name', {
    p_room_id: roomId,
    p_display_name: displayName || '',
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function joinRoomByCode(inviteCode) {
  const client = assertSupabase();
  const cleanCode = normalizeInviteCode(inviteCode);
  const codeErr = validateInviteCode(cleanCode);
  if (codeErr) throw new Error(codeErr);

  const { data, error } = await client.rpc('join_room_by_code', {
    p_invite_code: cleanCode,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function leaveRoom(roomId) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('leave_room', { p_room_id: roomId });
  if (error) throw new Error(error.message);
  return data;
}

export async function toggleReadyStatus(roomId, isReady = null) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('toggle_ready_status', {
    p_room_id: roomId,
    p_is_ready: isReady,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function updateRoomSettings({ roomId, roomName, maxPlayers = null }) {
  const client = assertSupabase();
  const nameErr = validateRoomName(roomName);
  if (nameErr) throw new Error(nameErr);
  if (maxPlayers !== null) {
    const maxErr = validateMaxPlayers(maxPlayers);
    if (maxErr) throw new Error(maxErr);
  }

  const { data, error } = await client.rpc('update_room_settings', {
    p_room_id: roomId,
    p_room_name: String(roomName).trim(),
    p_max_players: maxPlayers !== null ? Number(maxPlayers) : null,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function removeRoomMember(roomId, targetPlayerId) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('remove_room_member', {
    p_room_id: roomId,
    p_target_player_id: targetPlayerId,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function closeRoom(roomId) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('close_room', { p_room_id: roomId });
  if (error) throw new Error(error.message);
  return data;
}

export async function startRoom(roomId) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('start_room', { p_room_id: roomId });
  if (error) throw new Error(error.message);
  return data;
}

export async function fetchRoomLobby(roomId, currentUserId = null) {
  const client = assertSupabase();

  const { data: room, error: roomErr } = await client
    .from('rooms')
    .select('*')
    .eq('id', roomId)
    .maybeSingle();

  if (roomErr) throw new Error(roomErr.message);

  const { data: members, error: membersErr } = await client
    .from('room_members')
    .select(
      `
      id,
      room_id,
      player_id,
      role,
      is_ready,
      status,
      room_display_name,
      joined_at,
      updated_at,
      player_profiles (
        id,
        username,
        display_name,
        avatar_key,
        avatar_url
      )
    `
    )
    .eq('room_id', roomId)
    .order('joined_at', { ascending: true });

  if (membersErr) throw new Error(membersErr.message);

  const allMembers = members || [];
  const activeMembers = allMembers.filter((m) => m.status === 'active');
  const myMembership = currentUserId
    ? allMembers.find((m) => m.player_id === currentUserId) || null
    : null;

  return {
    room,
    activeMembers,
    myMembership,
  };
}

/**
 * Server-enforced active room fetch (NEVER includes completed/closed/cancelled/expired/archived rooms).
 * Falls back cleanly to a strict active-status table filter only if the Migration 012 RPC is not yet deployed.
 */
export async function fetchMyActiveRooms(userId, gameMode = null) {
  const client = assertSupabase();
  const { data: rpcData, error: rpcErr } = await client.rpc('get_my_active_rooms', {
    p_game_mode: gameMode || null,
  });

  if (!rpcErr && Array.isArray(rpcData)) {
    return filterActiveRooms(
      rpcData.map((r) => ({
        ...r,
        myRole: r.my_role,
        myReady: r.my_ready,
      })),
      gameMode
    );
  }

  const { data, error } = await client
    .from('room_members')
    .select(
      `
      room_id,
      role,
      is_ready,
      status,
      rooms (
        id,
        room_name,
        invite_code,
        host_id,
        max_players,
        min_players,
        status,
        game_mode,
        is_cpu_match,
        cpu_difficulty,
        cpu_trainer_name,
        created_at
      )
    `
    )
    .eq('player_id', userId)
    .eq('status', 'active')
    .order('joined_at', { ascending: false });

  if (error) throw new Error(error.message);
  return filterActiveRooms(
    (data || [])
      .filter((entry) => entry.rooms && isRoomStatusActive(entry.rooms.status))
      .map((entry) => ({
        ...entry.rooms,
        myRole: entry.role,
        myReady: entry.is_ready,
      })),
    gameMode
  );
}

/**
 * Fetch paginated read-only completed/closed/cancelled rooms for history.
 */
export async function fetchMyCompletedRooms(userId, { gameMode = null, limit = 15, offset = 0 } = {}) {
  const client = assertSupabase();
  const { data: rpcData, error: rpcErr } = await client.rpc('get_my_completed_rooms', {
    p_game_mode: gameMode || null,
    p_limit: Number(limit),
    p_offset: Number(offset),
  });

  if (!rpcErr && Array.isArray(rpcData)) {
    return filterCompletedRooms(rpcData, gameMode);
  }

  const { data, error } = await client
    .from('room_members')
    .select(
      `
      room_id,
      rooms (
        id,
        room_name,
        invite_code,
        host_id,
        status,
        game_mode,
        is_cpu_match,
        cpu_difficulty,
        cpu_trainer_name,
        created_at,
        completed_at,
        closed_at
      )
    `
    )
    .eq('player_id', userId)
    .limit(limit);

  if (error) throw new Error(error.message);
  return filterCompletedRooms(
    (data || []).map((entry) => entry.rooms).filter(Boolean),
    gameMode
  );
}

/**
 * Fetch both closed/completed rooms AND rooms with a completed PokéDraft session
 * so Draft History reflects finished CPU and online drafts immediately.
 */
export async function fetchMyDraftHistory(userId, { limit = 15 } = {}) {
  const client = assertSupabase();
  if (!userId) return [];

  const [roomsSettled, draftsSettled] = await Promise.allSettled([
    fetchMyCompletedRooms(userId, { limit }),
    client
      .from('draft_sessions')
      .select(
        `
        room_id,
        status,
        team_size,
        draft_order,
        completed_at,
        created_at,
        rooms!inner (
          id,
          room_name,
          invite_code,
          host_id,
          status,
          game_mode,
          is_cpu_match,
          cpu_difficulty,
          cpu_trainer_name,
          created_at,
          completed_at,
          closed_at
        )
      `
      )
      .eq('status', 'completed')
      .or(`host_id.eq.${userId},guest_id.eq.${userId}`)
      .order('completed_at', { ascending: false, nullsFirst: false })
      .limit(limit),
  ]);

  const completedList = roomsSettled.status === 'fulfilled' ? roomsSettled.value || [] : [];
  const draftsRes = draftsSettled.status === 'fulfilled' ? draftsSettled.value : null;

  if (
    roomsSettled.status === 'rejected' &&
    (draftsSettled.status === 'rejected' || draftsRes?.error)
  ) {
    throw new Error(
      roomsSettled.reason?.message ||
        draftsRes?.error?.message ||
        'Unable to load Supabase draft history.'
    );
  }

  const byId = new Map();
  for (const r of completedList) {
    if (r?.id) byId.set(r.id, { ...r, source: 'remote' });
  }
  for (const d of draftsRes?.data || []) {
    if (d?.rooms?.id && !byId.has(d.rooms.id)) {
      byId.set(d.rooms.id, {
        ...d.rooms,
        source: 'remote',
        team_size: d.team_size,
        draft_order: d.draft_order,
        completed_at: d.completed_at || d.rooms.completed_at || d.created_at || d.rooms.created_at,
      });
    }
  }

  return Array.from(byId.values())
    .sort(
      (a, b) =>
        new Date(b.completed_at || b.closed_at || b.created_at || 0) -
        new Date(a.completed_at || a.closed_at || a.created_at || 0)
    )
    .slice(0, limit);
}

/**
 * Combined Draft & Match History loader:
 * merges remote Supabase room/draft records (when signed in) with local/CPU
 * drafts saved in localStorage and guest session results so Draft History
 * works consistently across online, CPU, local pass-and-play, and offline play.
 */
export async function fetchCombinedDraftHistory({
  userId = null,
  isRegistered = false,
  guestSession = null,
  limit = 25,
} = {}) {
  let remoteItems = [];
  let remoteError = null;

  if (isRegistered && userId && isSupabaseConfigured()) {
    try {
      remoteItems = await fetchMyDraftHistory(userId, { limit });
    } catch (err) {
      remoteError = err?.message || 'Unable to load online draft history from Supabase.';
    }
  }

  const localDrafts = loadLocalDraftHistory();
  const byKey = new Map();

  for (const r of remoteItems) {
    if (r?.id) byKey.set(`remote:${r.id}`, { ...r, source: 'remote' });
  }
  for (const loc of localDrafts) {
    if (loc?.id) byKey.set(`local:${loc.id}`, { ...loc, source: 'local' });
  }

  // Merge any legacy guest match records whose base session id isn't already represented
  const recentGuestMatches = Array.isArray(guestSession?.stats?.recentResults)
    ? guestSession.stats.recentResults
    : [];
  for (const gm of recentGuestMatches) {
    if (!gm?.id) continue;
    const baseLocalId = String(gm.id).replace(/-(classic|arena)-\d+.*$/, '');
    if (byKey.has(`local:${baseLocalId}`)) continue;
    byKey.set(`guest:${gm.id}`, {
      id: gm.id,
      source: 'guest_match',
      room_name: `${guestSession?.displayName || 'Guest'} vs ${gm.opponentName || 'Rival'}`,
      game_mode: String(gm.mode || '').includes('auction') ? 'auction' : 'draft',
      is_cpu_match: Boolean(gm.vsCpu),
      cpu_difficulty: gm.difficulty || null,
      team_size: gm.teamSize || 6,
      winner_name: gm.didWin ? guestSession?.displayName || 'You' : gm.opponentName || 'Opponent',
      score_text:
        gm.playerScore !== undefined && gm.oppScore !== undefined
          ? `${gm.playerScore}–${gm.oppScore}`
          : null,
      did_win: Boolean(gm.didWin),
      completed_at: gm.completedAt || gm.createdAt || new Date().toISOString(),
    });
  }

  const items = Array.from(byKey.values())
    .sort(
      (a, b) =>
        new Date(b.completed_at || b.closed_at || b.created_at || 0) -
        new Date(a.completed_at || a.closed_at || a.created_at || 0)
    )
    .slice(0, limit);

  return { items, remoteError };
}

/**
 * Subscribe to Realtime lobby changes (rooms + room_members) with deduplication
 * and explicit cleanup.
 */
export function subscribeToRoomLobby({
  roomId,
  onRoomEvent,
  onMemberEvent,
  onStatusChange,
}) {
  const client = assertSupabase();
  const controller = createRealtimeRoom({
    client,
    mode: 'room-lobby',
    roomId,
    tables: [
      { table: 'rooms', filter: `id=eq.${roomId}` },
      { table: 'room_members', filter: `room_id=eq.${roomId}` },
    ],
    onPostgresChange: (table, payload) => {
      if (table === 'rooms') onRoomEvent?.(payload);
      else if (table === 'room_members') onMemberEvent?.(payload);
    },
    onStatusChange: (state, raw) => {
      onStatusChange?.(raw || mapConnectionStateToLegacyStatus(state));
    },
    onSnapshotResync: () => {
      onRoomEvent?.({ eventType: 'RESYNC', new: null });
    },
  });

  return () => controller.unsubscribe();
}
