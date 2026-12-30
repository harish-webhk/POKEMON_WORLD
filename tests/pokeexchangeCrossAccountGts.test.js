import fs from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const ACCOUNT_A = '11111111-1111-4111-8111-111111111111';
const ACCOUNT_B = '22222222-2222-4222-8222-222222222222';
const ACCOUNT_C = '33333333-3333-4333-8333-333333333333';
const CERULEDGE_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const RAICHU_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

// Shared in-memory Supabase simulation enforcing exact Migration 040/043 schema + RLS semantics
const db = {
  caught_pokemon: [],
  pokeexchange_gts_listings: [],
  pokeexchange_rooms: [],
  pokeexchange_history: [],
  rpcCalls: [],
};

function createQueryBuilder(table) {
  let op = 'select';
  let payload = null;
  const filters = [];

  const execute = () => {
    const rows = db[table];
    if (!rows) return { data: null, error: { message: `Unknown table ${table}` } };

    if (op === 'insert') {
      if (table === 'pokeexchange_gts_listings') {
        // Enforce exact DB schema: `seller_id` column does NOT exist in PostgreSQL
        if ('seller_id' in payload) {
          return {
            data: null,
            error: { message: 'Could not find the seller_id column of pokeexchange_gts_listings' },
          };
        }
        const owned = db.caught_pokemon.find(
          (cp) => cp.id === payload.offered_caught_id && cp.user_id === payload.seller_user_id
        );
        if (!owned) {
          return { data: null, error: { message: 'RLS violation: offered_caught_id not owned by seller_user_id' } };
        }
      }
      const inserted = {
        id: payload.id || `99999999-9999-4999-8999-${String(rows.length + 1).padStart(12, '0')}`,
        created_at: new Date().toISOString(),
        ...payload,
      };
      rows.push(inserted);
      return { data: inserted, error: null };
    }

    const matches = (row) =>
      filters.every(([col, val, opType]) =>
        opType === 'in' ? Array.isArray(val) && val.includes(row[col]) : row[col] === val
      );

    if (op === 'update') {
      const updated = [];
      for (const row of rows) {
        if (matches(row)) {
          Object.assign(row, payload);
          updated.push({ ...row });
        }
      }
      return { data: updated, error: null };
    }

    const filtered = rows.filter(matches).map((r) => ({ ...r }));
    return { data: filtered, error: null };
  };

  const builder = {
    select() {
      return builder;
    },
    insert(row) {
      op = 'insert';
      payload = row;
      return builder;
    },
    update(patch) {
      op = 'update';
      payload = patch;
      return builder;
    },
    eq(col, val) {
      filters.push([col, val, 'eq']);
      return builder;
    },
    in(col, vals) {
      filters.push([col, vals, 'in']);
      return builder;
    },
    order() {
      return builder;
    },
    limit() {
      return builder;
    },
    single() {
      const res = execute();
      if (res.error) return Promise.resolve(res);
      const item = Array.isArray(res.data) ? res.data[0] || null : res.data;
      return Promise.resolve({ data: item, error: item ? null : { message: 'No row found' } });
    },
    maybeSingle() {
      const res = execute();
      if (res.error) return Promise.resolve(res);
      const item = Array.isArray(res.data) ? res.data[0] || null : res.data;
      return Promise.resolve({ data: item, error: null });
    },
    then(resolve, reject) {
      return Promise.resolve(execute()).then(resolve, reject);
    },
  };

  return builder;
}

const mockSupabase = {
  from: (table) => createQueryBuilder(table),
  rpc: vi.fn(async (fnName, params) => {
    db.rpcCalls.push({ fnName, params });
    if (fnName === 'join_pokeexchange_direct_room') {
      // Simulate pre-044 DB so fallback direct-table join path is exercised too
      return { data: null, error: { message: 'Could not find the function public.join_pokeexchange_direct_room in the schema cache' } };
    }
    if (fnName !== 'accept_pokeexchange_gts_listing') {
      return { data: null, error: { message: `Unknown RPC ${fnName}` } };
    }
    if (!('p_buyer_name' in params) || 'p_buyer_display_name' in params) {
      return { data: null, error: { message: 'Function parameter mismatch: expected p_buyer_name' } };
    }
    const listing = db.pokeexchange_gts_listings.find(
      (l) => l.id === params.p_listing_id && l.status === 'open'
    );
    if (!listing) return { data: null, error: { message: 'Listing no longer open' } };
    listing.status = 'completed';
    listing.completed_at = new Date().toISOString();
    return { data: { ok: true }, error: null };
  }),
  channel: vi.fn(() => ({
    on() {
      return this;
    },
    subscribe() {
      return this;
    },
  })),
  removeChannel: vi.fn(),
};

vi.mock('../src/services/supabaseClient.js', () => ({
  isSupabaseConfigured: () => true,
  supabase: mockSupabase,
}));

const {
  cancelGtsListing,
  createDirectTradeRoom,
  createGtsListing,
  executeGtsTrade,
  fetchGtsListings,
  joinDirectTradeRoom,
  normalizeTradeRoomCode,
} = await import('../src/services/pokeexchangeService.js');
const { default: DirectLinkTradeTab } = await import('../src/components/exchange/DirectLinkTradeTab.jsx');

describe('PokéExchange Cross-Account Global Trade Station Visibility & Ownership', () => {
  beforeEach(() => {
    db.caught_pokemon = [
      {
        id: CERULEDGE_ID,
        user_id: ACCOUNT_A,
        pokemon_id: 937,
        species_id: 937,
        name: 'ceruledge',
        display_name: 'Ceruledge',
        primary_type: 'fire',
        secondary_type: 'ghost',
        cp: 1503,
        level: 36,
        in_squad: false,
        is_favorite: false,
        trade_locked: false,
      },
      {
        id: RAICHU_ID,
        user_id: ACCOUNT_B,
        pokemon_id: 26,
        species_id: 26,
        name: 'raichu',
        display_name: 'Raichu',
        primary_type: 'electric',
        secondary_type: null,
        cp: 1750,
        level: 40,
        in_squad: false,
        is_favorite: false,
        trade_locked: false,
      },
    ];
    db.pokeexchange_gts_listings = [];
    db.pokeexchange_rooms = [];
    db.pokeexchange_history = [];
    db.rpcCalls = [];
    mockSupabase.rpc.mockClear();
  });

  it('persists Account A Ceruledge listing in shared DB and makes it visible to Account B and Account C', async () => {
    const ceruledge = db.caught_pokemon[0];

    // 1. Account A creates Ceruledge GTS listing
    const created = await createGtsListing({
      offeredPokemon: ceruledge,
      wantedType: 'electric',
      wantedMinCp: 1600,
      userId: ACCOUNT_A,
      sellerName: 'King of monsters',
      isRegistered: true,
    });

    expect(created.id).toBeTruthy();
    expect(created.seller_user_id).toBe(ACCOUNT_A);
    expect(created.offered_caught_id).toBe(CERULEDGE_ID);
    expect(created.status).toBe('open');
    expect(db.pokeexchange_gts_listings).toHaveLength(1);

    // 2. Account B queries shared Global Trade Station and sees exact same Ceruledge listing
    const accountBFeed = await fetchGtsListings({ isRegistered: true });
    const seenByB = accountBFeed.find((l) => l.id === created.id);
    expect(seenByB).toBeTruthy();
    expect(seenByB.seller_user_id).toBe(ACCOUNT_A);
    expect(seenByB.offered_snapshot.display_name).toBe('Ceruledge');
    expect(seenByB.offered_snapshot.cp).toBe(1503);

    // 3. Account C also sees the exact same listing
    const accountCFeed = await fetchGtsListings({ isRegistered: true });
    expect(accountCFeed.some((l) => l.id === created.id)).toBe(true);

    // 4. Account B CANNOT cancel Account A's listing
    await expect(
      cancelGtsListing({ listingId: created.id, userId: ACCOUNT_B, isRegistered: true })
    ).rejects.toThrow(/Only the listing owner/i);
    expect(db.pokeexchange_gts_listings[0].status).toBe('open');

    // 5. Account B can accept & complete an eligible trade via atomic RPC
    const raichu = db.caught_pokemon[1];
    const tradeRes = await executeGtsTrade({
      listing: seenByB,
      myOfferedPokemon: raichu,
      buyerName: 'God of monsters',
      userId: ACCOUNT_B,
      isRegistered: true,
    });
    expect(tradeRes.persistedViaRpc).toBe(true);
    expect(db.rpcCalls[0].fnName).toBe('accept_pokeexchange_gts_listing');
    expect(db.rpcCalls[0].params.p_buyer_name).toBe('God of monsters');

    // 6. Completed listing disappears from active marketplace for all accounts
    const feedAfterTrade = await fetchGtsListings({ isRegistered: true });
    expect(feedAfterTrade.some((l) => l.id === created.id)).toBe(false);
  });

  it('removes cancelled listing from Account B marketplace when Account A cancels it', async () => {
    const created = await createGtsListing({
      offeredPokemon: db.caught_pokemon[0],
      wantedType: 'any',
      wantedMinCp: 0,
      userId: ACCOUNT_A,
      sellerName: 'King of monsters',
      isRegistered: true,
    });

    expect((await fetchGtsListings({ isRegistered: true })).some((l) => l.id === created.id)).toBe(
      true
    );

    await cancelGtsListing({ listingId: created.id, userId: ACCOUNT_A, isRegistered: true });

    expect((await fetchGtsListings({ isRegistered: true })).some((l) => l.id === created.id)).toBe(
      false
    );
  });

  it('normalizes 1v1 trade codes, allows Account B to join Account A room, and reports clear errors', async () => {
    expect(normalizeTradeRoomCode('9kvy')).toBe('TRADE-9KVY');
    expect(normalizeTradeRoomCode('  trade-9kvy  ')).toBe('TRADE-9KVY');
    expect(normalizeTradeRoomCode('#LINK-9KVY')).toBe('TRADE-9KVY');
    expect(normalizeTradeRoomCode('AB')).toBe('');

    const hosted = await createDirectTradeRoom({
      hostUserId: ACCOUNT_A,
      hostName: 'King of monsters',
      isRegistered: true,
    });
    expect(hosted.is_local).toBe(false);
    expect(hosted.invite_code).toMatch(/^TRADE-[A-Z0-9]{4}$/);
    expect(db.pokeexchange_rooms).toHaveLength(1);

    // Account B enters ONLY the 4-character suffix (as displayed after TRADE-)
    const suffixOnly = hosted.invite_code.replace('TRADE-', '');
    const joined = await joinDirectTradeRoom({
      inviteCode: suffixOnly.toLowerCase(),
      guestUserId: ACCOUNT_B,
      guestName: 'God of monsters',
      isRegistered: true,
    });
    expect(joined.id).toBe(hosted.id);
    expect(joined.guest_user_id).toBe(ACCOUNT_B);
    expect(joined.status).toBe('negotiating');

    // Account C attempting to join full room receives clear ROOM FULL error
    await expect(
      joinDirectTradeRoom({
        inviteCode: hosted.invite_code,
        guestUserId: ACCOUNT_C,
        guestName: 'TrainerC',
        isRegistered: true,
      })
    ).rejects.toThrow(/already full/i);

    // Nonexistent code produces clear NOT FOUND error
    await expect(
      joinDirectTradeRoom({
        inviteCode: 'TRADE-ZZZZ',
        guestUserId: ACCOUNT_C,
        guestName: 'TrainerC',
        isRegistered: true,
      })
    ).rejects.toThrow(/does not exist/i);
  });

  it('renders 3-phase 1v1 link trade beam & GOTCHA! TRADED! celebration overlay + valid migration 044', () => {
    const suicune = {
      id: 's1',
      species_id: 245,
      display_name: 'Suicune',
      primary_type: 'water',
      cp: 1982,
      level: 37,
      artwork_url: 'https://example.com/245.png',
    };
    const dragonite = {
      id: 'd1',
      species_id: 149,
      display_name: 'Dragonite',
      primary_type: 'dragon',
      secondary_type: 'flying',
      cp: 2237,
      level: 58,
      artwork_url: 'https://example.com/149.png',
    };

    const beamHtml = renderToStaticMarkup(
      createElement(DirectLinkTradeTab, {
        room: { id: 'r1', invite_code: 'TRADE-9KVY', host_confirmed: true, guest_confirmed: true },
        myRoomRole: 'host',
        trainerName: 'King of monsters',
        tradeablePokemon: [suicune],
        myDirectOffer: suicune,
        partnerDirectOffer: dragonite,
        joinCodeInput: '',
        setJoinCodeInput: () => {},
        copiedCode: false,
        setCopiedCode: () => {},
        busyAction: false,
        linkTradeAnim: {
          phase: 'beam',
          mySent: suicune,
          myReceived: dragonite,
          partnerName: '@LanceMaster',
          evolved: false,
        },
        onDismissTradeAnim: () => {},
        onHostRoom: () => {},
        onJoinRoom: () => {},
        onInvitePracticePartner: () => {},
        onSelectOffer: () => {},
        onToggleReady: () => {},
        onConfirmTrade: () => {},
        onCancelRoom: () => {},
        showToast: () => {},
      })
    );
    expect(beamHtml).toContain('data-testid="trade-beam-phase"');
    expect(beamHtml).toContain('trade-anim-orb-right');
    expect(beamHtml).toContain('trade-anim-orb-left');

    const celebrateHtml = renderToStaticMarkup(
      createElement(DirectLinkTradeTab, {
        room: { id: 'r1', invite_code: 'TRADE-9KVY', host_confirmed: true, guest_confirmed: true },
        myRoomRole: 'host',
        trainerName: 'King of monsters',
        tradeablePokemon: [suicune],
        myDirectOffer: suicune,
        partnerDirectOffer: dragonite,
        joinCodeInput: '',
        setJoinCodeInput: () => {},
        copiedCode: false,
        setCopiedCode: () => {},
        busyAction: false,
        linkTradeAnim: {
          phase: 'celebrate',
          mySent: suicune,
          myReceived: dragonite,
          partnerName: '@LanceMaster',
          evolved: false,
        },
        onDismissTradeAnim: () => {},
        onHostRoom: () => {},
        onJoinRoom: () => {},
        onInvitePracticePartner: () => {},
        onSelectOffer: () => {},
        onToggleReady: () => {},
        onConfirmTrade: () => {},
        onCancelRoom: () => {},
        showToast: () => {},
      })
    );
    expect(celebrateHtml).toContain('GOTCHA!');
    expect(celebrateHtml).toContain('TRADED!');
    expect(celebrateHtml).toContain('TRADE COMPLETE');
    expect(celebrateHtml).toContain('NEWLY RECEIVED POKÉMON');
    expect(celebrateHtml).toContain('COLLECT POKÉMON &amp; CONTINUE');

    const sql044 = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/044_pokeexchange_direct_room_join_and_rls.sql'),
      'utf8'
    );
    expect(sql044).toContain('join_pokeexchange_direct_room');
    expect(sql044).toContain('FROM PUBLIC');
    expect(sql044).not.toMatch(/REVOKE\s+ALL\s+ON\s+FUNCTION[^\n]*\bTO\s+PUBLIC/i);
  });
});
