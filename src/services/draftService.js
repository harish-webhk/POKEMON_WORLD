import { createRealtimeRoom, mapConnectionStateToLegacyStatus } from '../lib/realtimeRoom.ts';
import { isSupabaseConfigured, supabase } from './supabaseClient.js';

function assertSupabase() {
  if (!isSupabaseConfigured() || !supabase) {
    throw new Error(
      'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.'
    );
  }
  return supabase;
}

export function parseDraftError(error) {
  const raw = String(error?.message || error || 'Unexpected draft error');
  const match = raw.match(/^\[([A-Z0-9_]+)\]\s*(.*)$/);
  if (match) {
    return { code: match[1], message: match[2] || raw };
  }
  return { code: 'DRAFT_ERROR', message: raw };
}

export function computeDraftRemainingSeconds(
  expiresAt,
  serverClockOffsetMs = 0,
  nowMs = Date.now()
) {
  if (!expiresAt) return 0;
  const targetMs = new Date(expiresAt).getTime();
  const adjustedServerNow = nowMs + serverClockOffsetMs;
  return Math.max(0, Math.ceil((targetMs - adjustedServerNow) / 1000));
}

export async function saveRoomDraftRules(roomId, rules = {}) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('save_room_draft_rules', {
    p_room_id: roomId,
    p_draft_turn_duration_seconds: Number(rules.draft_turn_duration_seconds ?? 30),
    p_allow_pass: Boolean(rules.allow_pass ?? true),
    p_max_passes_per_player: Number(rules.max_passes_per_player ?? 5),
    p_timeout_behavior: String(rules.timeout_behavior || 'auto_place'),
  });

  if (error) {
    const parsed = parseDraftError(error);
    const err = new Error(parsed.message);
    err.code = parsed.code;
    throw err;
  }
  return data;
}

export async function saveRoomDraftOrder(roomId, draftOrder = 'alternating') {
  const client = assertSupabase();
  const normalized = draftOrder === 'snake' ? 'snake' : 'alternating';
  const { data, error } = await client.rpc('save_room_draft_order', {
    p_room_id: roomId,
    p_draft_order: normalized,
  });

  if (error) {
    const raw = String(error.message || '');
    if (error.code === 'PGRST202' || raw.includes('save_room_draft_order')) {
      throw new Error('Snake draft order requires Migration 015 in Supabase SQL Editor.');
    }
    const parsed = parseDraftError(error);
    const err = new Error(parsed.message);
    err.code = parsed.code;
    throw err;
  }
  return data;
}

export async function saveRoomRoleConfig(roomId, selectedRoles = [], teamSize = null) {
  const client = assertSupabase();
  const payload = {
    p_room_id: roomId,
    p_selected_roles: Array.isArray(selectedRoles) ? selectedRoles : [],
  };
  if (teamSize != null) {
    payload.p_team_size = Number(teamSize);
  }
  const { data, error } = await client.rpc('save_room_role_config', payload);

  if (error) {
    const raw = String(error.message || '');
    if (error.code === 'PGRST202' || raw.includes('save_room_role_config')) {
      throw new Error('Team Role Configuration requires Migration 022 in Supabase SQL Editor.');
    }
    const parsed = parseDraftError(error);
    const err = new Error(parsed.message);
    err.code = parsed.code;
    throw err;
  }
  return data;
}

export async function fetchPrivateDraftState(roomId) {
  const client = assertSupabase();
  const t0 = Date.now();
  const { data, error } = await client.rpc('get_private_draft_state', {
    p_room_id: roomId,
  });
  const t1 = Date.now();

  if (error) {
    const parsed = parseDraftError(error);
    const err = new Error(parsed.message);
    err.code = parsed.code;
    throw err;
  }

  let serverClockOffsetMs = 0;
  if (data?.server_time) {
    const serverMs = new Date(data.server_time).getTime();
    if (!Number.isNaN(serverMs)) {
      serverClockOffsetMs = serverMs - (t0 + t1) / 2;
    }
  }

  return {
    draftSession: data?.draft_session || null,
    slots: Array.isArray(data?.slots) ? data.slots : [],
    passed: Array.isArray(data?.passed) ? data.passed : [],
    privateTurn: data?.private_turn || null,
    serverClockOffsetMs,
  };
}

export async function placeDraftPokemon({
  roomId,
  turnNumber,
  slotNumber,
  clientRequestId = null,
}) {
  const client = assertSupabase();
  const reqId =
    clientRequestId ||
    (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : null);

  const { data, error } = await client.rpc('place_draft_pokemon', {
    p_room_id: roomId,
    p_turn_number: Number(turnNumber),
    p_slot_number: Number(slotNumber),
    p_client_request_id: reqId,
  });

  if (error) {
    const parsed = parseDraftError(error);
    const err = new Error(parsed.message);
    err.code = parsed.code;
    throw err;
  }
  return data;
}

export async function passDraftPokemon({
  roomId,
  turnNumber,
  expectedPokemonId = null,
  clientRequestId = null,
}) {
  const client = assertSupabase();
  const reqId =
    clientRequestId ||
    (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : null);

  const payload = {
    p_room_id: roomId,
    p_turn_number: Number(turnNumber),
    p_client_request_id: reqId,
  };
  if (expectedPokemonId != null) {
    payload.p_expected_pokemon_id = Number(expectedPokemonId);
  }

  const { data, error } = await client.rpc('pass_draft_pokemon', payload);

  if (error) {
    const parsed = parseDraftError(error);
    const err = new Error(parsed.message);
    err.code = parsed.code;
    throw err;
  }
  return data;
}

export async function resolveDraftTimeout(roomId) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('resolve_draft_timeout', {
    p_room_id: roomId,
  });

  if (error) {
    const parsed = parseDraftError(error);
    const err = new Error(parsed.message);
    err.code = parsed.code;
    throw err;
  }
  return data;
}

export async function startDraftBattle(roomId) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('start_draft_battle', {
    p_room_id: roomId,
  });

  if (error) {
    const parsed = parseDraftError(error);
    const err = new Error(parsed.message);
    err.code = parsed.code;
    throw err;
  }
  return data;
}

export async function executeCpuDraftStep(roomId) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('execute_cpu_draft_step', {
    p_room_id: roomId,
  });

  if (error) {
    const parsed = parseDraftError(error);
    const err = new Error(parsed.message);
    err.code = parsed.code;
    throw err;
  }
  return data;
}

export async function forfeitDraftMatch(roomId) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('forfeit_draft_match', {
    p_room_id: roomId,
  });

  if (error) {
    const parsed = parseDraftError(error);
    const err = new Error(parsed.message);
    err.code = parsed.code;
    throw err;
  }
  return data;
}

/**
 * Subscribe ONLY to public draft tables (`draft_sessions`, `draft_team_slots`,
 * `draft_passed_pokemon`). Never subscribes to `draft_private_turns`.
 */
export function subscribeToPrivateDraft({ roomId, onEvent, onStatusChange }) {
  const client = assertSupabase();
  const controller = createRealtimeRoom({
    client,
    mode: 'private-draft',
    roomId,
    tables: [
      { table: 'draft_sessions', filter: `room_id=eq.${roomId}` },
      { table: 'draft_team_slots', filter: `room_id=eq.${roomId}` },
      { table: 'draft_passed_pokemon', filter: `room_id=eq.${roomId}` },
    ],
    onPostgresChange: (table, payload) => {
      onEvent?.(table, payload);
    },
    onStatusChange: (state, raw) => {
      onStatusChange?.(raw || mapConnectionStateToLegacyStatus(state));
    },
    onSnapshotResync: () => {
      onEvent?.('resync', { eventType: 'RESYNC' });
    },
  });

  return () => controller.unsubscribe();
}
