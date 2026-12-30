import { createRealtimeRoom, mapConnectionStateToLegacyStatus } from '../lib/realtimeRoom.ts';
import { isSupabaseConfigured, supabase } from './supabaseClient.js';
import { validateMatchConfig } from '../utils/matchConfig.js';

function assertSupabase() {
  if (!isSupabaseConfigured() || !supabase) {
    throw new Error(
      'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.'
    );
  }
  return supabase;
}

export function parseMatchSetupError(error) {
  const raw = String(error?.message || error || 'Unexpected match setup error');
  const match = raw.match(/^\[([A-Z0-9_]+)\]\s*(.*)$/);
  if (match) {
    return { code: match[1], message: match[2] || raw };
  }
  return { code: 'MATCH_SETUP_ERROR', message: raw };
}

export async function fetchOnlineMultiplayerSummary() {
  if (!isSupabaseConfigured() || !supabase) {
    return { waiting_rooms_count: 0, active_rooms_count: 0, active_trainers_count: 0 };
  }
  const { data, error } = await supabase.rpc('get_online_multiplayer_summary');
  if (error) {
    return { waiting_rooms_count: 0, active_rooms_count: 0, active_trainers_count: 0 };
  }
  return {
    waiting_rooms_count: data?.waiting_rooms_count ?? 0,
    active_rooms_count: data?.active_rooms_count ?? 0,
    active_trainers_count: data?.active_trainers_count ?? 0,
  };
}

export async function fetchRoomMatchConfig(roomId) {
  const client = assertSupabase();
  const { data, error } = await client
    .from('room_match_configs')
    .select('*')
    .eq('room_id', roomId)
    .maybeSingle();

  if (error) {
    // Allow graceful fallback if migration 006 hasn't been applied on remote DB yet
    if (error.message?.includes('room_match_configs')) {
      return null;
    }
    const parsed = parseMatchSetupError(error);
    const err = new Error(parsed.message);
    err.code = parsed.code;
    throw err;
  }
  return data;
}

export async function saveRoomMatchConfig(roomId, config, activeMemberCount = 1) {
  const client = assertSupabase();
  const validation = validateMatchConfig(config, activeMemberCount);
  if (!validation.valid) {
    const err = new Error(validation.errors[0]);
    err.code = 'VALIDATION_ERROR';
    throw err;
  }

  const { data, error } = await client.rpc('save_room_match_config', {
    p_room_id: roomId,
    p_max_players: Number(config.max_players),
    p_team_size: Number(config.team_size),
    p_match_format: String(config.match_format || '1v1_draft'),
    p_battle_rounds: Number(config.battle_rounds),
    p_starting_budget: Number(config.starting_budget),
    p_min_starting_bid: Number(config.min_starting_bid),
    p_min_bid_increment: Number(config.min_bid_increment),
    p_bid_duration_seconds: Number(config.bid_duration_seconds),
    p_late_bid_window_seconds: Number(config.late_bid_window_seconds),
    p_late_bid_extension_seconds: Number(config.late_bid_extension_seconds),
  });

  if (error) {
    const parsed = parseMatchSetupError(error);
    const err = new Error(parsed.message);
    err.code = parsed.code;
    throw err;
  }
  return data;
}

export async function saveRoomBattleRules(roomId, rules = {}) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('save_room_battle_rules', {
    p_room_id: roomId,
    p_rules: rules,
  });

  if (error) {
    const parsed = parseMatchSetupError(error);
    const err = new Error(parsed.message);
    err.code = parsed.code;
    throw err;
  }
  return data;
}

/**
 * Subscribe to room-scoped Realtime changes across rooms, room_members,
 * room_match_configs, and trainer profile updates so Match Setup stays synchronized.
 */
export function subscribeToMatchSetup({
  roomId,
  onRoomEvent,
  onMemberEvent,
  onConfigEvent,
  onProfileEvent,
  onStatusChange,
}) {
  const client = assertSupabase();
  const controller = createRealtimeRoom({
    client,
    mode: 'match-setup',
    roomId,
    tables: [
      { table: 'rooms', filter: `id=eq.${roomId}` },
      { table: 'room_members', filter: `room_id=eq.${roomId}` },
      { table: 'room_match_configs', filter: `room_id=eq.${roomId}` },
      { table: 'player_profiles', event: 'UPDATE' },
    ],
    onPostgresChange: (table, payload) => {
      if (table === 'rooms') onRoomEvent?.(payload);
      else if (table === 'room_members') onMemberEvent?.(payload);
      else if (table === 'room_match_configs') onConfigEvent?.(payload);
      else if (table === 'player_profiles') onProfileEvent?.(payload);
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
