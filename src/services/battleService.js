import { isSupabaseConfigured, supabase } from './supabaseClient.js';
import { createRealtimeChannel } from '../utils/realtimeChannel.js';

function assertSupabase() {
  if (!isSupabaseConfigured() || !supabase) {
    throw new Error(
      'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.'
    );
  }
  return supabase;
}

export function parseBattleServiceError(error) {
  const raw = String(error?.message || error || 'Unexpected battle error');
  const match = raw.match(/^\[([A-Z0-9_]+)\]\s*(.*)$/);
  if (match) {
    return { code: match[1], message: match[2] || raw };
  }
  return { code: 'BATTLE_ERROR', message: raw };
}

export async function initializeInteractiveBattle({
  roomId,
  rematch = false,
  opponentId = null,
}) {
  const client = assertSupabase();
  const payload = {
    p_room_id: roomId,
    p_rematch: Boolean(rematch),
  };
  if (opponentId) payload.p_opponent_id = opponentId;

  const { data, error } = await client.rpc('initialize_interactive_battle', payload);
  if (error) {
    const parsed = parseBattleServiceError(error);
    const err = new Error(parsed.message);
    err.code = parsed.code;
    throw err;
  }
  return data;
}

export async function advanceBattleToLeadSelection({ roomId, battleId }) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('advance_battle_to_lead_selection', {
    p_room_id: roomId,
    p_battle_id: battleId,
  });
  if (error) {
    const parsed = parseBattleServiceError(error);
    const err = new Error(parsed.message);
    err.code = parsed.code;
    throw err;
  }
  return data;
}

export async function selectBattleLead({
  roomId,
  battleId,
  slotNumber,
  clientRequestId = null,
}) {
  const client = assertSupabase();
  const reqId =
    clientRequestId ||
    (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : null);

  const { data, error } = await client.rpc('select_battle_lead', {
    p_room_id: roomId,
    p_battle_id: battleId,
    p_slot_number: Number(slotNumber),
    p_client_request_id: reqId,
  });

  if (error) {
    const parsed = parseBattleServiceError(error);
    const err = new Error(parsed.message);
    err.code = parsed.code;
    throw err;
  }
  return data;
}

export async function submitBattleAction({
  roomId,
  battleId,
  roundNumber,
  actionType,
  moveIndex = null,
  switchSlotNumber = null,
  clientRequestId = null,
}) {
  const client = assertSupabase();
  const reqId =
    clientRequestId ||
    (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : null);

  const { data, error } = await client.rpc('submit_battle_action', {
    p_room_id: roomId,
    p_battle_id: battleId,
    p_round_number: Number(roundNumber),
    p_action_type: actionType,
    p_move_index: moveIndex != null ? Number(moveIndex) : null,
    p_switch_slot_number: switchSlotNumber != null ? Number(switchSlotNumber) : null,
    p_client_request_id: reqId,
  });

  if (error) {
    const parsed = parseBattleServiceError(error);
    const err = new Error(parsed.message);
    err.code = parsed.code;
    throw err;
  }
  return data;
}

export async function fetchInteractiveBattleState(roomId, battleId = null) {
  const client = assertSupabase();
  const payload = { p_room_id: roomId };
  if (battleId) payload.p_battle_id = battleId;

  const { data, error } = await client.rpc('get_interactive_battle_state', payload);
  if (error) {
    const parsed = parseBattleServiceError(error);
    const err = new Error(parsed.message);
    err.code = parsed.code;
    throw err;
  }

  return {
    battleMatch: data?.battle_match || null,
    slots: Array.isArray(data?.slots) ? data.slots : [],
    events: Array.isArray(data?.events) ? data.events : [],
    history: Array.isArray(data?.history) ? data.history : [],
    myAction: data?.my_action || null,
    opponentSubmitted: Boolean(data?.opponent_submitted),
    serverTime: data?.server_time || null,
  };
}

/**
 * Subscribe to authoritative live battle tables via Supabase Realtime.
 * Note: RLS on `battle_turn_actions` ensures opponents cannot view unresolved actions.
 */
export function subscribeToInteractiveBattle({ roomId, onEvent, onStatusChange }) {
  const client = assertSupabase();
  const seen = new Set();

  const handlePayload = (table, payload) => {
    const rec = payload?.new || payload?.old || {};
    const stamp =
      rec.updated_at || rec.created_at || rec.seq || payload?.commit_timestamp || '';
    const key = `${table}:${payload?.eventType}:${rec.id || ''}:${stamp}`;
    if (seen.has(key)) return;
    seen.add(key);
    if (seen.size > 400) {
      const oldest = seen.values().next().value;
      seen.delete(oldest);
    }
    onEvent?.(table, payload);
  };

  const tables = ['battle_matches', 'battle_slots', 'battle_turn_actions', 'battle_events'];
  let channel = createRealtimeChannel(client, `interactive-battle:${roomId}`);
  for (const table of tables) {
    channel = channel.on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table,
        filter: `room_id=eq.${roomId}`,
      },
      (payload) => handlePayload(table, payload)
    );
  }

  channel.subscribe((status) => {
    onStatusChange?.(status);
  });

  return () => {
    client.removeChannel(channel);
  };
}
