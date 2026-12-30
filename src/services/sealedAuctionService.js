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

export function parseSealedAuctionError(error) {
  const raw = String(error?.message || error || 'Unexpected auction error');
  const match = raw.match(/^\[([A-Z0-9_]+)\]\s*(.*)$/);
  if (match) {
    return { code: match[1], message: match[2] || raw };
  }
  return { code: 'AUCTION_ERROR', message: raw };
}

async function callAuctionRpc(fnName, params) {
  const client = assertSupabase();
  const { data, error } = await client.rpc(fnName, params);
  if (error) {
    const parsed = parseSealedAuctionError(error);
    const err = new Error(parsed.message);
    err.code = parsed.code;
    throw err;
  }
  return data;
}

export async function fetchAuctionShowcasePokemon(ids = []) {
  if (!isSupabaseConfigured() || !supabase || !ids.length) return [];
  const { data, error } = await supabase
    .from('pokemon')
    .select('id, display_name, primary_type, secondary_type, official_artwork_url, front_default_sprite, base_stat_total')
    .in('id', ids);
  if (error) return [];
  return data || [];
}

export async function createAuctionRoom(payload) {
  return callAuctionRpc('create_auction_room', { p_payload: payload });
}

export async function updateAuctionLobbyConfig(roomId, payload) {
  return callAuctionRpc('update_auction_lobby_config', {
    p_room_id: roomId,
    p_payload: payload,
  });
}

export async function startSealedAuctionMatch(roomId) {
  return callAuctionRpc('start_sealed_auction_match', { p_room_id: roomId });
}

export async function submitSealedBid({ lotId, amount, clientRequestId = null }) {
  const reqId =
    clientRequestId ||
    (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : null);
  return callAuctionRpc('submit_sealed_bid', {
    p_lot_id: lotId,
    p_amount: Number(amount),
    p_client_request_id: reqId,
  });
}

export async function triggerCpuAuctionBid(lotId) {
  return callAuctionRpc('trigger_cpu_auction_bid', { p_lot_id: lotId });
}

export async function resolveSealedAuctionLot(lotId) {
  return callAuctionRpc('resolve_sealed_auction_lot', { p_lot_id: lotId });
}

export async function advanceSealedAuction(roomId) {
  return callAuctionRpc('advance_sealed_auction', { p_room_id: roomId });
}

export async function submitAuctionBattleSelection({
  roundId,
  fighterOwnershipId = null,
  supportOwnershipId = null,
}) {
  return callAuctionRpc('submit_auction_battle_selection', {
    p_round_id: roundId,
    p_fighter_ownership_id: fighterOwnershipId,
    p_support_ownership_id: supportOwnershipId,
  });
}

export async function resolveAuctionBattleRound(roundId) {
  return callAuctionRpc('resolve_auction_battle_round', { p_round_id: roundId });
}

export async function getSealedAuctionState(roomId) {
  return callAuctionRpc('get_sealed_auction_state', { p_room_id: roomId });
}

export async function selectAuctionBattleMode({ roomId, battleMode }) {
  return callAuctionRpc('select_auction_battle_mode', {
    p_room_id: roomId,
    p_battle_mode: battleMode,
  });
}

export async function completeAuctionClassicBattle({ roomId, report }) {
  return callAuctionRpc('complete_auction_classic_battle', {
    p_room_id: roomId,
    p_report: report,
  });
}

export async function completeAuctionAutoBattle({ roomId, report }) {
  return callAuctionRpc('complete_auction_auto_battle', {
    p_room_id: roomId,
    p_report: report,
  });
}

export async function getAuctionStatCompetitionState(roomId) {
  return callAuctionRpc('get_auction_stat_competition_state', {
    p_room_id: roomId,
  });
}

export async function submitAuctionStatSelection({ roomId, roundNumber, ownershipId }) {
  return callAuctionRpc('submit_auction_stat_selection', {
    p_room_id: roomId,
    p_round_number: roundNumber,
    p_ownership_id: ownershipId,
  });
}

export async function advanceAuctionStatRound({ roomId, fromRound }) {
  return callAuctionRpc('advance_auction_stat_round', {
    p_room_id: roomId,
    p_from_round: fromRound,
  });
}

export async function rematchAuctionSession(roomId) {
  return callAuctionRpc('rematch_auction_session', { p_room_id: roomId });
}

export function subscribeToSealedAuctionRoom({ roomId, onEvent, onStatusChange }) {
  const client = assertSupabase();
  const tables = [
    'rooms',
    'room_members',
    'room_match_configs',
    'auction_sessions',
    'player_wallets',
    'auction_lots',
    'auction_sealed_bids',
    'player_pokemon_ownership',
    'auction_battle_rounds',
    'auction_battle_mode_sessions',
    'auction_stat_rounds',
  ];

  const controller = createRealtimeRoom({
    client,
    mode: 'sealed-auction',
    roomId,
    tables: tables.map((tbl) => ({
      table: tbl,
      filter: `${tbl === 'rooms' ? 'id' : 'room_id'}=eq.${roomId}`,
    })),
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
