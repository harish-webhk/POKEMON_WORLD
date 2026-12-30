import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  CAUGHT_POKEMON_CORE_COLUMNS,
  CAUGHT_POKEMON_FULL_COLUMNS,
  CAUGHT_POKEMON_MIG040_COLUMNS,
  buildSafeCaughtPokemonInsertRow,
  buildTradedCaughtPokemonPayload,
  extractTradeOriginKey,
  findMissingTradedPokemonFromHistory,
} from '../src/utils/tradeStorageSync.js';

describe('PokéExchange -> My Pokémon Storage Sync & Reconciliation (Tyranitar Fix)', () => {
  it('strips non-schema fields like `rarity` and normalizes Tyranitar (#248) cleanly for Supabase caught_pokemon inserts', () => {
    const wonderTyranitar = {
      id: '3db2b774-5a85-463a-94f2-25a5289b9651',
      pokemon_id: 248,
      species_id: 248,
      name: 'Tyranitar',
      display_name: 'Tyranitar',
      primary_type: 'ROCK',
      secondary_type: 'DARK',
      cp: 2390,
      level: 49,
      rarity: 'epic', // Non-schema field that previously broke PostgREST INSERT with PGRST204!
      partner: '@MtSilverAce', // Extra UI field
      held_item: 'Leftovers', // Extra UI field
      isShiny: false,
      is_shiny: false,
      original_trainer: '@MtSilverAce',
      caught_biome: 'Wonder Trade',
      ball_used: 'Link Ball',
      origin_key: 'wonder:tx-tyranitar-001',
      source: 'traded',
      obtained_from: 'Wonder Trade with @MtSilverAce',
    };

    const fullRow = buildSafeCaughtPokemonInsertRow(wonderTyranitar, 'user-123', 'full');
    expect(fullRow.user_id).toBe('user-123');
    expect(fullRow.species_id).toBe(248);
    expect(fullRow.pokemon_id).toBe(248);
    expect(fullRow.name).toBe('tyranitar');
    expect(fullRow.display_name).toBe('Tyranitar');
    expect(fullRow.primary_type).toBe('rock');
    expect(fullRow.secondary_type).toBe('dark');
    expect(fullRow.in_squad).toBe(false);
    expect(fullRow.squad_slot).toBeNull();
    expect(fullRow.trade_locked).toBe(false);
    expect(fullRow.is_favorite).toBe(false);
    expect(fullRow.source).toBe('traded');
    expect(fullRow.origin_key).toBe('wonder:tx-tyranitar-001');
    expect('rarity' in fullRow).toBe(false);
    expect('partner' in fullRow).toBe(false);
    expect('held_item' in fullRow).toBe(false);
    expect('isShiny' in fullRow).toBe(false);
    for (const k of Object.keys(fullRow)) {
      expect(CAUGHT_POKEMON_FULL_COLUMNS).toContain(k);
    }

    const mig040Row = buildSafeCaughtPokemonInsertRow(wonderTyranitar, 'user-123', 'mig040');
    expect('rarity' in mig040Row).toBe(false);
    expect('origin_key' in mig040Row).toBe(false);
    for (const k of Object.keys(mig040Row)) {
      expect(CAUGHT_POKEMON_MIG040_COLUMNS).toContain(k);
    }

    const coreRow = buildSafeCaughtPokemonInsertRow(wonderTyranitar, 'user-123', 'core');
    expect('tags' in coreRow).toBe(false);
    expect('rarity' in coreRow).toBe(false);
    for (const k of Object.keys(coreRow)) {
      expect(CAUGHT_POKEMON_CORE_COLUMNS).toContain(k);
    }
  });

  it('reconciles a missing Wonder Trade Tyranitar from trade history idempotently with zero duplicates', () => {
    const history = [
      {
        id: 'hist-1',
        transactionId: 'tx-tyranitar-001',
        sourceTradeRef: 'wonder:tx-tyranitar-001',
        mode: 'wonder',
        partnerName: '@MtSilverAce',
        status: 'completed',
        created_at: '2026-12-28T18:00:00.000Z',
        sentPokemon: { id: 'sent-1', species_id: 25, display_name: 'Pikachu', cp: 485 },
        receivedPokemon: {
          species_id: 248,
          pokemon_id: 248,
          name: 'tyranitar',
          display_name: 'Tyranitar',
          primary_type: 'rock',
          secondary_type: 'dark',
          cp: 2390,
          level: 49,
          rarity: 'epic',
        },
      },
    ];

    const boxWithoutTyranitar = [
      { id: 'box-1', species_id: 6, display_name: 'Charizard', cp: 2100, source: 'caught' },
    ];

    // First pass finds the missing Tyranitar receipt
    const missing = findMissingTradedPokemonFromHistory(history, boxWithoutTyranitar, new Set());
    expect(missing).toHaveLength(1);
    expect(extractTradeOriginKey(missing[0])).toBe('wonder:tx-tyranitar-001');

    const payload = buildTradedCaughtPokemonPayload(missing[0]);
    expect(payload.species_id).toBe(248);
    expect(payload.display_name).toBe('Tyranitar');
    expect(payload.origin_key).toBe('wonder:tx-tyranitar-001');
    expect(payload.source).toBe('traded');
    expect(payload.in_squad).toBe(false);
    expect(payload.trade_locked).toBe(false);

    // Second pass after adding Tyranitar to the box returns ZERO missing items (idempotent!)
    const boxWithTyranitar = [
      { ...payload, id: 'box-tyranitar-1' },
      ...boxWithoutTyranitar,
    ];
    expect(findMissingTradedPokemonFromHistory(history, boxWithTyranitar, new Set())).toHaveLength(0);
  });

  it('never resurrects released or subsequently re-traded Pokémon during reconciliation', () => {
    const history = [
      {
        id: 'hist-1',
        transactionId: 'tx-1',
        sourceTradeRef: 'wonder:tx-1',
        mode: 'wonder',
        partnerName: '@MtSilverAce',
        status: 'completed',
        created_at: '2026-12-28T18:00:00.000Z',
        sentPokemon: { id: 'sent-1', species_id: 25, display_name: 'Pikachu', cp: 485 },
        receivedPokemon: { id: 'recv-1', species_id: 248, display_name: 'Tyranitar', cp: 2390 },
      },
      {
        id: 'hist-2',
        transactionId: 'tx-2',
        sourceTradeRef: 'wonder:tx-2',
        mode: 'wonder',
        partnerName: '@LanceMaster',
        status: 'completed',
        created_at: '2026-12-28T18:05:00.000Z',
        sentPokemon: { id: 'recv-1', species_id: 248, display_name: 'Tyranitar', cp: 2390 },
        receivedPokemon: { id: 'recv-2', species_id: 149, display_name: 'Dragonite', cp: 2410 },
      },
    ];

    // Tyranitar was re-traded in hist-2, so ONLY Dragonite (hist-2) should be reconciled
    const missing = findMissingTradedPokemonFromHistory(history, [], new Set());
    expect(missing).toHaveLength(1);
    expect(extractTradeOriginKey(missing[0])).toBe('wonder:tx-2');

    // If Dragonite was intentionally released, nothing is resurrected
    const released = new Set(['wonder:tx-2']);
    expect(findMissingTradedPokemonFromHistory(history, [], released)).toHaveLength(0);
  });

  it('wires schema-safe insert, incoming-first write order, and auto-reconciliation into usePokemonStorage & SquadStoragePage', () => {
    const storageSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/hooks/usePokemonStorage.jsx'),
      'utf8'
    );
    const squadSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/pages/SquadStoragePage.jsx'),
      'utf8'
    );

    expect(storageSrc).toContain('buildSafeCaughtPokemonInsertRow(storedIncoming, user.id');
    expect(storageSrc).toContain('reconcileTradedPokemonFromHistory');
    expect(storageSrc).toContain('recordReleasedTradeOriginKey');
    expect(squadSrc).toContain('reconcileTradedPokemonFromHistory');
  });
});
