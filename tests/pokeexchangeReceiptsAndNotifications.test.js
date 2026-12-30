import fs from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildPathForRoute, parseHashRoute } from '../src/utils/routing.js';

const TRAINER_A = 'aaaaaaaa-1111-4111-8111-111111111111';
const TRAINER_B = 'bbbbbbbb-2222-4222-8222-222222222222';
const CERULEDGE_ID = 'cccccccc-1111-4111-8111-111111111111';
const MACHAMP_ID = 'dddddddd-2222-4222-8222-222222222222';

// Authoritative shared DB simulation mirroring Migration 045 atomic RPC + RLS
const db = {
  caught_pokemon: [],
  pokeexchange_gts_listings: [],
  pokeexchange_history: [],
  pokeexchange_notifications: [],
};

function createQueryBuilder(table) {
  let op = 'select';
  let payload = null;
  const filters = [];
  let orFilter = null;

  const matches = (row) => {
    const eqOk = filters.every(([col, val]) => row[col] === val);
    if (!eqOk) return false;
    if (orFilter) {
      return orFilter.some(([col, val]) => row[col] === val);
    }
    return true;
  };

  const execute = () => {
    const rows = db[table];
    if (!rows) return { data: null, error: { message: `Unknown table ${table}` } };

    if (op === 'insert') {
      const inserted = {
        id: payload.id || `99999999-9999-4999-8999-${String(rows.length + 1).padStart(12, '0')}`,
        created_at: new Date().toISOString(),
        ...payload,
      };
      rows.push(inserted);
      return { data: inserted, error: null };
    }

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

    return { data: rows.filter(matches).map((r) => ({ ...r })), error: null };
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
      filters.push([col, val]);
      return builder;
    },
    or(expr) {
      orFilter = expr.split(',').map((part) => {
        const [col, , ...rest] = part.split('.');
        return [col, rest.join('.')];
      });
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
      return Promise.resolve({ data: item, error: item ? null : { message: 'Not found' } });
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

let activeAuthUid = TRAINER_B;

const mockSupabase = {
  from: (table) => createQueryBuilder(table),
  rpc: vi.fn(async (fnName, params) => {
    if (fnName !== 'accept_pokeexchange_gts_listing') {
      return { data: null, error: null };
    }
    const listing = db.pokeexchange_gts_listings.find((l) => l.id === params.p_listing_id);
    if (!listing || listing.status !== 'open') {
      return { data: null, error: { message: 'This GTS listing is no longer available.' } };
    }
    const sellerMon = db.caught_pokemon.find(
      (p) => p.id === listing.offered_caught_id && p.user_id === listing.seller_user_id
    );
    const buyerMon = db.caught_pokemon.find(
      (p) => p.id === params.p_buyer_caught_id && p.user_id === activeAuthUid
    );
    if (!sellerMon || !buyerMon) {
      return { data: null, error: { message: 'Ownership validation failed.' } };
    }

    // Atomic ownership transfer
    sellerMon.user_id = activeAuthUid;
    buyerMon.user_id = listing.seller_user_id;
    listing.status = 'completed';
    listing.buyer_user_id = activeAuthUid;

    const txId = 'eeeeeeee-1111-4111-8111-111111111111';
    const ref = `gts:${listing.id}`;
    const buyerReceiptId = 'ffffffff-2222-4222-8222-222222222222';
    const sellerReceiptId = 'ffffffff-1111-4111-8111-111111111111';
    const now = new Date().toISOString();

    // Idempotent receipts for BOTH trainers
    if (!db.pokeexchange_history.some((h) => h.user_id === activeAuthUid && h.source_trade_ref === ref)) {
      db.pokeexchange_history.push({
        id: buyerReceiptId,
        user_id: activeAuthUid,
        transaction_id: txId,
        source_trade_ref: ref,
        trainer_name: params.p_buyer_name,
        partner_user_id: listing.seller_user_id,
        partner_name: listing.seller_display_name,
        trade_mode: 'gts',
        sent_pokemon_id: buyerMon.id,
        received_pokemon_id: sellerMon.id,
        sent_pokemon: { ...buyerMon },
        received_pokemon: { ...sellerMon },
        status: 'completed',
        created_at: now,
      });
    }
    if (!db.pokeexchange_history.some((h) => h.user_id === listing.seller_user_id && h.source_trade_ref === ref)) {
      db.pokeexchange_history.push({
        id: sellerReceiptId,
        user_id: listing.seller_user_id,
        transaction_id: txId,
        source_trade_ref: ref,
        trainer_name: listing.seller_display_name,
        partner_user_id: activeAuthUid,
        partner_name: params.p_buyer_name,
        trade_mode: 'gts',
        sent_pokemon_id: sellerMon.id,
        received_pokemon_id: buyerMon.id,
        sent_pokemon: { ...sellerMon },
        received_pokemon: { ...buyerMon },
        status: 'completed',
        created_at: now,
      });
    }

    // Idempotent notifications for BOTH trainers
    if (!db.pokeexchange_notifications.some((n) => n.user_id === activeAuthUid && n.source_trade_ref === ref)) {
      db.pokeexchange_notifications.push({
        id: '10101010-2222-4222-8222-222222222222',
        user_id: activeAuthUid,
        receipt_id: buyerReceiptId,
        transaction_id: txId,
        source_trade_ref: ref,
        notification_type: 'trade_completed',
        trade_mode: 'gts',
        trainer_name: params.p_buyer_name,
        partner_user_id: listing.seller_user_id,
        partner_name: listing.seller_display_name,
        sent_pokemon_id: buyerMon.id,
        received_pokemon_id: sellerMon.id,
        sent_pokemon: { ...buyerMon },
        received_pokemon: { ...sellerMon },
        is_read: false,
        created_at: now,
      });
    }
    if (!db.pokeexchange_notifications.some((n) => n.user_id === listing.seller_user_id && n.source_trade_ref === ref)) {
      db.pokeexchange_notifications.push({
        id: '10101010-1111-4111-8111-111111111111',
        user_id: listing.seller_user_id,
        receipt_id: sellerReceiptId,
        transaction_id: txId,
        source_trade_ref: ref,
        notification_type: 'trade_completed',
        trade_mode: 'gts',
        trainer_name: listing.seller_display_name,
        partner_user_id: activeAuthUid,
        partner_name: params.p_buyer_name,
        sent_pokemon_id: sellerMon.id,
        received_pokemon_id: buyerMon.id,
        sent_pokemon: { ...sellerMon },
        received_pokemon: { ...buyerMon },
        is_read: false,
        created_at: now,
      });
    }

    return {
      data: {
        ok: true,
        transaction_id: txId,
        receipt_id: buyerReceiptId,
      },
      error: null,
    };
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
  createGtsListing,
  deduplicateNotifications,
  executeGtsTrade,
  fetchTradeReceiptById,
  loadTradeNotifications,
  markAllTradeNotificationsRead,
  markTradeNotificationRead,
} = await import('../src/services/pokeexchangeService.js');
const { default: TradeReceiptView } = await import('../src/components/exchange/TradeReceiptView.jsx');
const { default: TradeNotificationBell } = await import('../src/components/exchange/TradeNotificationBell.jsx');

describe('PokéExchange Trade Receipts & Realtime Notifications (Two-Account E2E)', () => {
  beforeEach(() => {
    db.caught_pokemon = [
      {
        id: CERULEDGE_ID,
        user_id: TRAINER_A,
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
        artwork_url: 'https://example.com/937.png',
      },
      {
        id: MACHAMP_ID,
        user_id: TRAINER_B,
        pokemon_id: 68,
        species_id: 68,
        name: 'machamp',
        display_name: 'Machamp',
        primary_type: 'fighting',
        secondary_type: null,
        cp: 2180,
        level: 44,
        in_squad: false,
        is_favorite: false,
        trade_locked: false,
        artwork_url: 'https://example.com/68.png',
      },
    ];
    db.pokeexchange_gts_listings = [];
    db.pokeexchange_history = [];
    db.pokeexchange_notifications = [];
    activeAuthUid = TRAINER_B;
  });

  it('routes /exchange/receipt/:id cleanly', () => {
    const parsed = parseHashRoute('/exchange/receipt/ffffffff-1111-4111-8111-111111111111');
    expect(parsed.route).toBe('exchange');
    expect(parsed.roomId).toBe('receipt/ffffffff-1111-4111-8111-111111111111');
    expect(buildPathForRoute('exchange', 'receipt/ffffffff-1111-4111-8111-111111111111')).toBe(
      '/exchange/receipt/ffffffff-1111-4111-8111-111111111111'
    );
  });

  it('delivers atomic receipts & notifications to BOTH Trainer A (offline) and Trainer B, prevents double transfer & duplicate notifications', async () => {
    // 1. Trainer A lists Ceruledge
    const listing = await createGtsListing({
      offeredPokemon: db.caught_pokemon[0],
      wantedType: 'fighting',
      wantedMinCp: 1000,
      userId: TRAINER_A,
      sellerName: 'TrainerA',
      isRegistered: true,
    });

    // 2. Trainer B accepts with Machamp while Trainer A is offline
    activeAuthUid = TRAINER_B;
    const res = await executeGtsTrade({
      listing,
      myOfferedPokemon: db.caught_pokemon[1],
      buyerName: 'TrainerB',
      userId: TRAINER_B,
      isRegistered: true,
    });
    expect(res.persistedViaRpc).toBe(true);
    expect(res.receiptId).toBe('ffffffff-2222-4222-8222-222222222222');

    // 3. Ownership transferred atomically
    expect(db.caught_pokemon.find((p) => p.id === CERULEDGE_ID).user_id).toBe(TRAINER_B);
    expect(db.caught_pokemon.find((p) => p.id === MACHAMP_ID).user_id).toBe(TRAINER_A);

    // 4. Duplicate trade attempt on same listing is rejected
    await expect(
      executeGtsTrade({
        listing,
        myOfferedPokemon: db.caught_pokemon[1],
        buyerName: 'TrainerB',
        userId: TRAINER_B,
        isRegistered: true,
      })
    ).rejects.toThrow(/no longer available/i);

    // 5. Trainer A logs back in (offline delivery) and sees unread notification + exact receipt
    const notifsA = await loadTradeNotifications({ userId: TRAINER_A, isRegistered: true });
    expect(notifsA).toHaveLength(1);
    expect(notifsA[0].isRead).toBe(false);
    expect(notifsA[0].sentPokemon.display_name).toBe('Ceruledge');
    expect(notifsA[0].receivedPokemon.display_name).toBe('Machamp');
    expect(notifsA[0].partnerName).toBe('TrainerB');

    const receiptA = await fetchTradeReceiptById({
      receiptId: notifsA[0].receiptId,
      userId: TRAINER_A,
      isRegistered: true,
    });
    expect(receiptA).toBeTruthy();
    expect(receiptA.sentPokemonId).toBe(CERULEDGE_ID);
    expect(receiptA.receivedPokemonId).toBe(MACHAMP_ID);
    expect(receiptA.sentPokemon.display_name).toBe('Ceruledge');
    expect(receiptA.receivedPokemon.display_name).toBe('Machamp');

    // 6. Trainer B sees their own inverse notification & receipt (same shared transactionId!)
    const notifsB = await loadTradeNotifications({ userId: TRAINER_B, isRegistered: true });
    expect(notifsB).toHaveLength(1);
    expect(notifsB[0].sentPokemon.display_name).toBe('Machamp');
    expect(notifsB[0].receivedPokemon.display_name).toBe('Ceruledge');

    const receiptB = await fetchTradeReceiptById({
      receiptId: notifsB[0].receiptId,
      userId: TRAINER_B,
      isRegistered: true,
    });
    expect(receiptB.transactionId).toBe(receiptA.transactionId);

    // 7. Mark as read + Mark all read persist
    await markTradeNotificationRead({
      notificationId: notifsA[0].id,
      userId: TRAINER_A,
      isRegistered: true,
    });
    const afterReadA = await loadTradeNotifications({ userId: TRAINER_A, isRegistered: true });
    expect(afterReadA[0].isRead).toBe(true);

    await markAllTradeNotificationsRead({ userId: TRAINER_B, isRegistered: true });
    const afterReadB = await loadTradeNotifications({ userId: TRAINER_B, isRegistered: true });
    expect(afterReadB[0].isRead).toBe(true);

    // 8. Deduplication guard prevents duplicate notifications by id or sourceTradeRef
    const deduped = deduplicateNotifications([notifsA[0], { ...notifsA[0], id: 'dup-id' }]);
    expect(deduped).toHaveLength(1);
  });

  it('SSR-renders TradeReceiptView, TradeNotificationBell, and ships valid Migration 045', () => {
    const receiptHtml = renderToStaticMarkup(
      createElement(TradeReceiptView, {
        receipt: {
          id: 'ffffffff-1111-4111-8111-111111111111',
          transactionId: 'eeeeeeee-1111-4111-8111-111111111111',
          mode: 'gts',
          trainerName: 'TrainerA',
          partnerName: 'TrainerB',
          sentPokemonId: CERULEDGE_ID,
          receivedPokemonId: MACHAMP_ID,
          sentPokemon: {
            display_name: 'Ceruledge',
            species_id: 937,
            primary_type: 'fire',
            secondary_type: 'ghost',
            cp: 1503,
            level: 36,
            artwork_url: 'https://example.com/937.png',
          },
          receivedPokemon: {
            display_name: 'Machamp',
            species_id: 68,
            primary_type: 'fighting',
            cp: 2180,
            level: 44,
            artwork_url: 'https://example.com/68.png',
          },
          status: 'completed',
          created_at: new Date().toISOString(),
        },
        currentTrainerName: 'TrainerA',
        onBackToHistory: () => {},
        onNavigateSquad: () => {},
      })
    );
    expect(receiptHtml).toContain('Official PokéExchange Trade Receipt');
    expect(receiptHtml).toContain('POKÉMON YOU GAVE AWAY');
    expect(receiptHtml).toContain('POKÉMON YOU RECEIVED');
    expect(receiptHtml).toContain('Ceruledge');
    expect(receiptHtml).toContain('Machamp');
    expect(receiptHtml).toContain('Global Trade Station');
    expect(receiptHtml).toContain('eeeeeeee-1111-4111-8111-111111111111');
    expect(receiptHtml).toContain(CERULEDGE_ID);
    expect(receiptHtml).toContain(MACHAMP_ID);

    const bellHtml = renderToStaticMarkup(
      createElement(TradeNotificationBell, { onOpenReceipt: () => {} })
    );
    expect(bellHtml).toContain('data-testid="notification-centre-trigger"');

    const sql045 = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/045_pokeexchange_receipts_and_notifications.sql'),
      'utf8'
    );
    expect(sql045).toContain('pokeexchange_notifications');
    expect(sql045).toContain('uq_pokeexchange_notif_user_ref');
    expect(sql045).toContain('idx_pokeexchange_history_idempotent');
    expect(sql045).toContain('accept_pokeexchange_gts_listing');
    expect(sql045).toContain('finalize_pokeexchange_direct_trade');
    expect(sql045).toContain('sync_trade_receipt_evolution');
    expect(sql045).toContain('ALTER PUBLICATION supabase_realtime ADD TABLE public.pokeexchange_notifications');
    expect(sql045).toContain('FROM PUBLIC');
    expect(sql045).not.toMatch(/REVOKE\s+ALL\s+ON\s+FUNCTION[^\n]*\bTO\s+PUBLIC/i);
  });
});
