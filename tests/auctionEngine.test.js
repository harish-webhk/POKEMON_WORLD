import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpcMock = vi.fn();
const removeChannelMock = vi.fn();
const registeredHandlers = [];

const channelMock = {
  on: vi.fn((type, filter, handler) => {
    registeredHandlers.push({ type, filter, handler });
    return channelMock;
  }),
  subscribe: vi.fn((cb) => {
    cb?.('SUBSCRIBED');
    return channelMock;
  }),
};

const mockSupabase = {
  rpc: rpcMock,
  channel: vi.fn(() => channelMock),
  removeChannel: removeChannelMock,
  from: vi.fn(),
};

vi.mock('../src/services/supabaseClient.js', () => ({
  isSupabaseConfigured: () => true,
  supabase: mockSupabase,
}));

const {
  AUCTION_RULES,
  calculateQuickBidAmounts,
  computeRemainingSeconds,
  endAuctionSession,
  getMinimumValidBid,
  nominatePokemonLot,
  parseAuctionError,
  placeBid,
  settleExpiredLot,
  startAuctionSession,
  subscribeToAuctionRoom,
  validateBidPrecheck,
} = await import('../src/services/auctionService.js');

describe('Phase 4 Auction Engine, Wallets, Bidding, Security & Realtime', () => {
  beforeEach(() => {
    rpcMock.mockReset();
    removeChannelMock.mockReset();
    channelMock.on.mockClear();
    channelMock.subscribe.mockClear();
    mockSupabase.channel.mockClear();
    registeredHandlers.length = 0;
  });

  it('enforces default auction rules (100 pts, 6 slots, min 1 bid/increment, 30s/10s timer)', () => {
    expect(AUCTION_RULES.STARTING_BALANCE).toBe(100);
    expect(AUCTION_RULES.MAX_POKEMON_PER_PLAYER).toBe(6);
    expect(AUCTION_RULES.MIN_STARTING_BID).toBe(1);
    expect(AUCTION_RULES.MIN_BID_INCREMENT).toBe(1);
    expect(AUCTION_RULES.LOT_DURATION_SECONDS).toBe(30);
    expect(AUCTION_RULES.LATE_BID_WINDOW_SECONDS).toBe(10);
    expect(AUCTION_RULES.LATE_BID_EXTENSION_SECONDS).toBe(10);
  });

  it('computes minimum valid bid and quick bid amounts cleanly', () => {
    const freshLot = { id: 'lot-1', starting_price: 1, current_bid: 0, highest_bidder_id: null };
    expect(getMinimumValidBid(freshLot)).toBe(1);

    const activeLot = { id: 'lot-1', starting_price: 1, current_bid: 14, highest_bidder_id: 'u-2' };
    expect(getMinimumValidBid(activeLot)).toBe(15);

    expect(calculateQuickBidAmounts(15, 18)).toEqual([15, 16, 17]);
    expect(calculateQuickBidAmounts(15, 10)).toEqual([]);
  });

  it('validates bid prechecks (expired, self-outbid, team full, insufficient balance, non-integer, bid too low)', () => {
    const nowMs = 1_700_000_000_000;
    const session = { status: 'active', max_pokemon_per_player: 6, min_starting_bid: 1, min_bid_increment: 1 };
    const lot = {
      id: 'lot-1',
      status: 'active',
      starting_price: 1,
      current_bid: 20,
      highest_bidder_id: 'u-other',
      expires_at: new Date(nowMs + 15000).toISOString(),
    };
    const wallet = { available_balance: 50, pokemon_count: 2 };

    expect(
      validateBidPrecheck({ lot, session, wallet, playerId: 'u-me', amount: 21, serverNowMs: nowMs }).valid
    ).toBe(true);

    // Self-outbid rejected
    expect(
      validateBidPrecheck({
        lot: { ...lot, highest_bidder_id: 'u-me' },
        session,
        wallet,
        playerId: 'u-me',
        amount: 21,
        serverNowMs: nowMs,
      }).code
    ).toBe('SELF_OUTBID');

    // Full 6-Pokémon roster rejected
    expect(
      validateBidPrecheck({
        lot,
        session,
        wallet: { available_balance: 50, pokemon_count: 6 },
        playerId: 'u-me',
        amount: 21,
        serverNowMs: nowMs,
      }).code
    ).toBe('TEAM_FULL');

    // Insufficient balance rejected (prevents negative balance)
    expect(
      validateBidPrecheck({
        lot,
        session,
        wallet: { available_balance: 20, pokemon_count: 2 },
        playerId: 'u-me',
        amount: 21,
        serverNowMs: nowMs,
      }).code
    ).toBe('INSUFFICIENT_BALANCE');

    // Floating-point / non-integer bid rejected
    expect(
      validateBidPrecheck({
        lot,
        session,
        wallet,
        playerId: 'u-me',
        amount: 21.5,
        serverNowMs: nowMs,
      }).code
    ).toBe('INVALID_AMOUNT');

    // Bid too low rejected
    expect(
      validateBidPrecheck({
        lot,
        session,
        wallet,
        playerId: 'u-me',
        amount: 20,
        serverNowMs: nowMs,
      }).code
    ).toBe('BID_TOO_LOW');

    // Expired lot rejected
    expect(
      validateBidPrecheck({
        lot,
        session,
        wallet,
        playerId: 'u-me',
        amount: 21,
        serverNowMs: nowMs + 20000,
      }).code
    ).toBe('AUCTION_EXPIRED');
  });

  it('computes server-adjusted countdown timer accurately across clock skew', () => {
    const clientNow = 1_700_000_000_000;
    const serverOffsetMs = 5000; // server is 5s ahead of client
    const expiresAt = new Date(clientNow + 25000).toISOString();
    expect(computeRemainingSeconds(expiresAt, serverOffsetMs, clientNow)).toBe(20);
    expect(computeRemainingSeconds(expiresAt, serverOffsetMs, clientNow + 25000)).toBe(0);
  });

  it('executes startAuctionSession, nominatePokemonLot, placeBid (with idempotency & late-bid extension), settleExpiredLot, and endAuctionSession via RPCs', async () => {
    rpcMock.mockResolvedValueOnce({
      data: { id: 'sess-1', status: 'active', starting_balance: 100 },
      error: null,
    });
    const session = await startAuctionSession('room-1');
    expect(session.starting_balance).toBe(100);

    rpcMock.mockResolvedValueOnce({
      data: { id: 'lot-1', pokemon_id: 6, status: 'active', starting_price: 1 },
      error: null,
    });
    const lot = await nominatePokemonLot({ roomId: 'room-1', pokemonId: 6, startingPrice: 1 });
    expect(lot.pokemon_id).toBe(6);

    // Late-bid extension response
    rpcMock.mockResolvedValueOnce({
      data: {
        bid: { id: 'bid-1', amount: 15, extended_timer: true },
        lot: { id: 'lot-1', current_bid: 15, highest_bidder_id: 'u-2' },
        idempotent_replay: false,
      },
      error: null,
    });
    const bidRes = await placeBid({ lotId: 'lot-1', amount: 15, clientRequestId: 'req-1' });
    expect(bidRes.bid.extended_timer).toBe(true);
    expect(rpcMock).toHaveBeenLastCalledWith('place_bid', {
      p_lot_id: 'lot-1',
      p_amount: 15,
      p_client_request_id: 'req-1',
    });

    // Settlement
    rpcMock.mockResolvedValueOnce({
      data: { id: 'lot-1', status: 'sold', winner_id: 'u-2', final_price: 15 },
      error: null,
    });
    const settled = await settleExpiredLot('lot-1');
    expect(settled.status).toBe('sold');
    expect(settled.final_price).toBe(15);

    // End auction
    rpcMock.mockResolvedValueOnce({
      data: { id: 'sess-1', status: 'completed' },
      error: null,
    });
    const ended = await endAuctionSession('room-1');
    expect(ended.status).toBe('completed');
  });

  it('propagates structured server security & validation errors cleanly', async () => {
    rpcMock.mockResolvedValueOnce({
      data: null,
      error: { message: '[NOT_ROOM_MEMBER] Only active members of this room may bid' },
    });
    await expect(placeBid({ lotId: 'lot-1', amount: 5 })).rejects.toMatchObject({
      code: 'NOT_ROOM_MEMBER',
    });

    rpcMock.mockResolvedValueOnce({
      data: null,
      error: { message: '[NOT_HOST] Only the room host can nominate Pokémon' },
    });
    await expect(nominatePokemonLot({ roomId: 'room-1', pokemonId: 25 })).rejects.toMatchObject({
      code: 'NOT_HOST',
    });

    rpcMock.mockResolvedValueOnce({
      data: null,
      error: { message: '[POKEMON_ALREADY_SOLD] This Pokémon has already been sold in this room' },
    });
    await expect(nominatePokemonLot({ roomId: 'room-1', pokemonId: 6 })).rejects.toMatchObject({
      code: 'POKEMON_ALREADY_SOLD',
    });

    expect(parseAuctionError({ message: '[AUCTION_EXPIRED] Time expired' })).toEqual({
      code: 'AUCTION_EXPIRED',
      message: 'Time expired',
    });
  });

  it('subscribes to all 5 auction Realtime tables, deduplicates events, and cleans up channel', () => {
    const onEvent = vi.fn();
    const onStatusChange = vi.fn();

    const unsubscribe = subscribeToAuctionRoom({
      roomId: 'room-1',
      onEvent,
      onStatusChange,
    });

    expect(mockSupabase.channel).toHaveBeenCalledWith('auction-room:room-1');
    expect(onStatusChange).toHaveBeenCalledWith('SUBSCRIBED');
    expect(registeredHandlers).toHaveLength(5);

    const lotHandler = registeredHandlers.find((h) => h.filter.table === 'auction_lots').handler;
    const dupPayload = {
      eventType: 'UPDATE',
      new: { id: 'lot-1', current_bid: 22, updated_at: '2026-12-01T15:00:00Z' },
    };
    lotHandler(dupPayload);
    lotHandler(dupPayload);
    expect(onEvent).toHaveBeenCalledTimes(1);

    unsubscribe();
    expect(removeChannelMock).toHaveBeenCalledWith(channelMock);
  });

  it('enforces database-level wallet, ownership, append-only ledger, and RLS invariants in migration 004', () => {
    const sqlPath = path.resolve(
      process.cwd(),
      'supabase/migrations/004_phase4_auction_engine.sql'
    );
    const sql = fs.readFileSync(sqlPath, 'utf8');

    expect(sql).toContain('CHECK (available_balance >= 0 AND available_balance <= initial_balance)');
    expect(sql).toContain('CHECK (spent_balance >= 0 AND available_balance + spent_balance = initial_balance)');
    expect(sql).toContain('CHECK (pokemon_count >= 0 AND pokemon_count <= 6)');
    expect(sql).toContain('CREATE UNIQUE INDEX IF NOT EXISTS idx_auction_lots_one_active_per_session');
    expect(sql).toContain('CREATE UNIQUE INDEX IF NOT EXISTS idx_auction_lots_sold_once_per_room');
    expect(sql).toContain('CREATE UNIQUE INDEX IF NOT EXISTS idx_wallet_tx_one_init_per_wallet');
    expect(sql).toContain('CREATE UNIQUE INDEX IF NOT EXISTS idx_wallet_tx_one_debit_per_lot');
    expect(sql).toContain('BEFORE UPDATE OR DELETE ON public.wallet_transactions');
    expect(sql).toContain('UNIQUE (room_id, pokemon_id)');
    expect(sql).toContain('FROM PUBLIC, anon');
    expect(sql).toContain('ENABLE ROW LEVEL SECURITY');
  });
});
