import { createRealtimeRoom } from '../lib/realtimeRoom.ts';
import { isSupabaseConfigured, supabase } from './supabaseClient.js';

function assertSupabase() {
  if (!isSupabaseConfigured() || !supabase) {
    throw new Error('Supabase is not configured. Online Arena 3D requires Supabase credentials.');
  }
  return supabase;
}

export async function createArena2DRoom({
  roomName = 'Pokémon Arena 3D',
  arenaKey = 'grass',
  teamSize = 3,
  envEffects = true,
} = {}) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('create_arena2d_room', {
    p_room_name: roomName,
    p_arena_key: arenaKey,
    p_team_size: teamSize,
    p_env_effects: envEffects,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function joinArena2DRoom(inviteCode) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('join_arena2d_room', {
    p_invite_code: inviteCode,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function fetchArena2DSession(roomId) {
  const client = assertSupabase();
  const { data, error } = await client
    .from('arena_2d_sessions')
    .select('*')
    .eq('room_id', roomId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

export async function fetchArena2DRoomSummary(roomId) {
  const client = assertSupabase();
  const [sessionRes, roomRes, membersRes] = await Promise.all([
    client.from('arena_2d_sessions').select('*').eq('room_id', roomId).maybeSingle(),
    client
      .from('rooms')
      .select('id, room_name, invite_code, status, host_id')
      .eq('id', roomId)
      .maybeSingle(),
    client
      .from('room_members')
      .select('player_id, role, player_profiles(display_name, username, avatar_key)')
      .eq('room_id', roomId)
      .eq('status', 'active'),
  ]);
  if (sessionRes.error) throw new Error(sessionRes.error.message);
  const sess = sessionRes.data || null;
  const members = Array.isArray(membersRes?.data) ? membersRes.data : [];
  const hostMem = members.find((m) => m.player_id === sess?.host_id || m.role === 'host');
  const guestMem = members.find((m) => m.player_id === sess?.guest_id || (m.player_id && m.player_id !== sess?.host_id));
  const hostProfile = hostMem?.player_profiles || null;
  const guestProfile = guestMem?.player_profiles || null;
  return {
    roomId,
    session: sess,
    inviteCode: roomRes.data?.invite_code || '',
    roomName: roomRes.data?.room_name || 'Arena 3D Match',
    roomStatus: roomRes.data?.status || sess?.status || null,
    hostName: hostProfile?.display_name || hostProfile?.username || 'Host Trainer',
    guestName: guestProfile?.display_name || guestProfile?.username || 'Challenger',
    hostAvatarKey: hostProfile?.avatar_key || 'pikachu',
    guestAvatarKey: guestProfile?.avatar_key || 'charizard',
  };
}

export async function setArena2DPlayerSetup({
  roomId,
  team,
  ready = false,
  arenaKey = null,
}) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('set_arena2d_player_setup', {
    p_room_id: roomId,
    p_team_json: team || [],
    p_ready: ready,
    p_arena_key: arenaKey,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function startArena2DOnlineMatch(roomId, initialSnapshot = {}) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('start_arena2d_online_match', {
    p_room_id: roomId,
    p_initial_snapshot: initialSnapshot,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function syncArena2DOnlineState(roomId, snapshot, winnerSide = null) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('sync_arena2d_online_state', {
    p_room_id: roomId,
    p_snapshot: snapshot,
    p_winner_side: winnerSide,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function submitArena2DAction({
  roomId,
  actionType,
  moveIndex = null,
  targetSlot = null,
  dirX = 0,
  dirY = 0,
  paused = null,
}) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('submit_arena2d_action', {
    p_room_id: roomId,
    p_action_type: actionType,
    p_move_index: moveIndex != null ? Number(moveIndex) : null,
    p_target_slot: targetSlot != null ? Number(targetSlot) : null,
    p_dir_x: Number(dirX) || 0,
    p_dir_y: Number(dirY) || 0,
    p_paused: paused != null ? Boolean(paused) : null,
  });
  if (error) throw new Error(error.message);
  return data;
}

export function subscribeArena2DSession(roomId, onSessionChange, onStatusChange = null) {
  if (!isSupabaseConfigured() || !supabase || !roomId) {
    const noop = () => {};
    noop.retry = () => {};
    return noop;
  }
  const controller = createRealtimeRoom({
    client: supabase,
    mode: 'arena3d-session',
    roomId,
    tables: [{ table: 'arena_2d_sessions', filter: `room_id=eq.${roomId}` }],
    onPostgresChange: (_table, payload) => {
      if (payload?.new) onSessionChange?.(payload.new);
    },
    onStatusChange: (state) => {
      onStatusChange?.(state);
    },
    onSnapshotResync: () => {
      fetchArena2DSession(roomId)
        .then((latest) => {
          if (latest) onSessionChange?.(latest);
        })
        .catch(() => {});
    },
  });

  const cleanup = () => controller.unsubscribe();
  cleanup.retry = controller.retry;
  return cleanup;
}

export function subscribeArena2DActions(roomId, onActionReceived, onStatusChange = null) {
  if (!isSupabaseConfigured() || !supabase || !roomId) {
    const noop = () => {};
    noop.sendBroadcast = async () => false;
    noop.retry = () => {};
    return noop;
  }
  const controller = createRealtimeRoom({
    client: supabase,
    mode: 'arena3d-combat',
    roomId,
    dedupe: false,
    tables: [{ table: 'arena_2d_actions', event: 'INSERT', filter: `room_id=eq.${roomId}` }],
    broadcastEvents: ['arena_action', 'arena_state_sync'],
    onPostgresChange: (_table, payload) => {
      if (payload?.new) onActionReceived?.(payload.new, 'postgres');
    },
    onBroadcast: (event, payload) => {
      if (payload) onActionReceived?.({ ...payload, _broadcastEvent: event }, 'broadcast');
    },
    onStatusChange: (state) => {
      onStatusChange?.(state);
    },
  });

  const cleanup = () => controller.unsubscribe();
  cleanup.sendBroadcast = controller.sendBroadcast;
  cleanup.retry = controller.retry;
  return cleanup;
}
