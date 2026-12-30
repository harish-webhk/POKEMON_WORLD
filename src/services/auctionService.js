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

export const AUCTION_RULES = {
  STARTING_BALANCE: 100,
  MAX_POKEMON_PER_PLAYER: 6,
  MIN_STARTING_BID: 1,
  MIN_BID_INCREMENT: 1,
  LOT_DURATION_SECONDS: 30,
  LATE_BID_WINDOW_SECONDS: 10,
  LATE_BID_EXTENSION_SECONDS: 10,
};

export function parseAuctionError(error) {
  const raw = String(error?.message || error || 'Unexpected auction error');
  const match = raw.match(/^\[([A-Z0-9_]+)\]\s*(.*)$/);
  if (match) {
    return { code: match[1], message: match[2] || raw };
  }
  return { code: 'AUCTION_ERROR', message: raw };
}

export function getMinimumValidBid(lot, session = null) {
  if (!lot) return AUCTION_RULES.MIN_STARTING_BID;
  const minStart = session?.min_starting_bid ?? AUCTION_RULES.MIN_STARTING_BID;
  const minInc = session?.min_bid_increment ?? AUCTION_RULES.MIN_BID_INCREMENT;
  if (!lot.highest_bidder_id && !lot.highest_bidder_is_cpu) {
    return Math.max(lot.starting_price ?? 1, minStart);
  }
  return (lot.current_bid ?? 0) + minInc;
}

export function validateBidPrecheck({
  lot,
  session,
  wallet,
  playerId,
  amount,
  serverNowMs = Date.now(),
}) {
  if (!session || session.status !== 'active') {
    return { valid: false, code: 'AUCTION_NOT_ACTIVE', message: 'Auction is not active.' };
  }
  if (!lot || lot.status !== 'active') {
    return { valid: false, code: 'LOT_NOT_ACTIVE', message: 'No active lot is open for bidding.' };
  }
  const expiresMs = new Date(lot.expires_at).getTime();
  if (serverNowMs >= expiresMs) {
    return { valid: false, code: 'AUCTION_EXPIRED', message: 'Auction timer has expired.' };
  }
  if (!lot.highest_bidder_is_cpu && lot.highest_bidder_id && lot.highest_bidder_id === playerId) {
    return { valid: false, code: 'SELF_OUTBID', message: 'You already hold the highest bid.' };
  }
  if (!wallet) {
    return { valid: false, code: 'WALLET_NOT_FOUND', message: 'Wallet not initialized.' };
  }
  if (wallet.pokemon_count >= (session.max_pokemon_per_player ?? 6)) {
    return { valid: false, code: 'TEAM_FULL', message: 'Your 6-Pokémon roster is already full.' };
  }
  const parsedAmount = Number(amount);
  if (!Number.isInteger(parsedAmount)) {
    return { valid: false, code: 'INVALID_AMOUNT', message: 'Bid must be a whole integer.' };
  }
  const minBid = getMinimumValidBid(lot, session);
  if (parsedAmount < minBid) {
    return {
      valid: false,
      code: 'BID_TOO_LOW',
      message: `Minimum valid bid is ${minBid} point(s).`,
    };
  }
  if (parsedAmount > wallet.available_balance) {
    return {
      valid: false,
      code: 'INSUFFICIENT_BALANCE',
      message: `Insufficient points: you have ${wallet.available_balance} point(s) available.`,
    };
  }
  return { valid: true, code: null, message: null };
}

export function computeRemainingSeconds(expiresAt, serverClockOffsetMs = 0, nowMs = Date.now()) {
  if (!expiresAt) return 0;
  const targetMs = new Date(expiresAt).getTime();
  const adjustedServerNow = nowMs + serverClockOffsetMs;
  return Math.max(0, Math.ceil((targetMs - adjustedServerNow) / 1000));
}

export function calculateQuickBidAmounts(minValidBid, availableBalance) {
  const offsets = [0, 1, 2, 5, 10];
  return offsets
    .map((delta) => minValidBid + delta)
    .filter((val) => val <= availableBalance);
}

export async function fetchServerTimeOffsetMs() {
  const client = assertSupabase();
  const t0 = Date.now();
  const { data, error } = await client.rpc('get_server_time');
  const t1 = Date.now();
  if (error || !data) return 0;
  const serverMs = new Date(data).getTime();
  const midpoint = (t0 + t1) / 2;
  return serverMs - midpoint;
}

export async function startAuctionSession(roomId) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('start_auction_session', {
    p_room_id: roomId,
  });
  if (error) {
    const parsed = parseAuctionError(error);
    const err = new Error(parsed.message);
    err.code = parsed.code;
    throw err;
  }
  return data;
}

export async function nominatePokemonLot({ roomId, pokemonId, startingPrice = 1 }) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('nominate_pokemon_lot', {
    p_room_id: roomId,
    p_pokemon_id: Number(pokemonId),
    p_starting_price: Number(startingPrice),
  });
  if (error) {
    const parsed = parseAuctionError(error);
    const err = new Error(parsed.message);
    err.code = parsed.code;
    throw err;
  }
  return data;
}

export async function placeBid({ lotId, amount, clientRequestId = null }) {
  const client = assertSupabase();
  const reqId =
    clientRequestId ||
    (typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : null);

  const { data, error } = await client.rpc('place_bid', {
    p_lot_id: lotId,
    p_amount: Number(amount),
    p_client_request_id: reqId,
  });
  if (error) {
    const parsed = parseAuctionError(error);
    const err = new Error(parsed.message);
    err.code = parsed.code;
    throw err;
  }
  return data;
}

export async function settleExpiredLot(lotId) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('settle_expired_lot', {
    p_lot_id: lotId,
  });
  if (error) {
    const parsed = parseAuctionError(error);
    const err = new Error(parsed.message);
    err.code = parsed.code;
    throw err;
  }
  return data;
}

export async function endAuctionSession(roomId) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('end_auction_session', {
    p_room_id: roomId,
  });
  if (error) {
    const parsed = parseAuctionError(error);
    const err = new Error(parsed.message);
    err.code = parsed.code;
    throw err;
  }
  return data;
}

export async function executeCpuAuctionStep(roomId, lotId) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('execute_cpu_auction_step', {
    p_room_id: roomId,
    p_lot_id: lotId,
  });
  if (error) {
    const parsed = parseAuctionError(error);
    const err = new Error(parsed.message);
    err.code = parsed.code;
    throw err;
  }
  return data;
}

export async function fetchAuctionSnapshot(roomId, currentUserId = null) {
  const client = assertSupabase();

  const { data: session, error: sessionErr } = await client
    .from('auction_sessions')
    .select('*')
    .eq('room_id', roomId)
    .maybeSingle();

  if (sessionErr) throw new Error(sessionErr.message);
  if (!session) {
    return {
      session: null,
      wallets: [],
      lots: [],
      activeLot: null,
      activeBids: [],
      ownerships: [],
      myTransactions: [],
    };
  }

  const [walletsRes, lotsRes, ownershipsRes, txRes] = await Promise.all([
    client
      .from('player_wallets')
      .select(
        `
        *,
        player_profiles (
          id,
          username,
          display_name,
          avatar_key,
          avatar_url
        )
      `
      )
      .eq('auction_session_id', session.id)
      .order('created_at', { ascending: true }),
    client
      .from('auction_lots')
      .select(
        `
        *,
        pokemon (
          id,
          species_id,
          name,
          display_name,
          form_classification,
          primary_type,
          secondary_type,
          base_stat_total,
          official_artwork_url,
          front_default_sprite,
          pokemon_species (
            generation_id,
            is_legendary,
            is_mythical
          ),
          pokemon_stats (
            hp,
            attack,
            defense,
            special_attack,
            special_defense,
            speed,
            base_stat_total
          )
        )
      `
      )
      .eq('auction_session_id', session.id)
      .order('lot_number', { ascending: false }),
    client
      .from('player_pokemon_ownership')
      .select(
        `
        *,
        pokemon (
          id,
          species_id,
          name,
          display_name,
          primary_type,
          secondary_type,
          base_stat_total,
          official_artwork_url,
          front_default_sprite,
          pokemon_stats (
            hp,
            attack,
            defense,
            special_attack,
            special_defense,
            speed
          )
        )
      `
      )
      .eq('auction_session_id', session.id)
      .order('acquired_at', { ascending: true }),
    currentUserId
      ? client
          .from('wallet_transactions')
          .select('*')
          .eq('auction_session_id', session.id)
          .eq('player_id', currentUserId)
          .order('created_at', { ascending: false })
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (walletsRes.error) throw new Error(walletsRes.error.message);
  if (lotsRes.error) throw new Error(lotsRes.error.message);
  if (ownershipsRes.error) throw new Error(ownershipsRes.error.message);
  if (txRes.error) throw new Error(txRes.error.message);

  const lots = lotsRes.data || [];
  const activeLot = lots.find((l) => l.status === 'active') || null;

  let activeBids = [];
  if (activeLot) {
    const { data: bidsData, error: bidsErr } = await client
      .from('auction_bids')
      .select(
        `
        *,
        player_profiles (
          id,
          username,
          display_name,
          avatar_key,
          avatar_url
        )
      `
      )
      .eq('lot_id', activeLot.id)
      .order('created_at', { ascending: false })
      .limit(30);

    if (bidsErr) throw new Error(bidsErr.message);
    activeBids = bidsData || [];
  }

  return {
    session,
    wallets: walletsRes.data || [],
    lots,
    activeLot,
    activeBids,
    ownerships: ownershipsRes.data || [],
    myTransactions: txRes.data || [],
  };
}

/**
 * Subscribe to Realtime auction updates for a specific room.
 */
export function subscribeToAuctionRoom({ roomId, onEvent, onStatusChange }) {
  const client = assertSupabase();
  const controller = createRealtimeRoom({
    client,
    mode: 'auction-room',
    roomId,
    tables: [
      { table: 'auction_sessions', filter: `room_id=eq.${roomId}` },
      { table: 'player_wallets', filter: `room_id=eq.${roomId}` },
      { table: 'auction_lots', filter: `room_id=eq.${roomId}` },
      { table: 'auction_bids', filter: `room_id=eq.${roomId}` },
      { table: 'player_pokemon_ownership', filter: `room_id=eq.${roomId}` },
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
