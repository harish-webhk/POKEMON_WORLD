import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  findExistingOwnedMatch,
  isDuplicateConstraintError,
  normalizeOriginKey,
} from '../src/utils/pokemonDuplicateGuard.js';
import { buildSafeCaughtPokemonInsertRow } from '../src/utils/tradeStorageSync.js';

describe('/pokepacks/binder Duplicate Add Guard & Friendly Popup (Fezandipiti Fix)', () => {
  it('detects already-owned Fezandipiti by normalized origin_key, active squad membership, or pack-species fallback before mutation', () => {
    const ownedFezandipiti = {
      id: 'row-fez-1',
      species_id: 1016,
      pokemon_id: 1016,
      display_name: 'Fezandipiti',
      is_shiny: false,
      in_squad: true,
      source: 'pack',
      obtained_from: 'PokéPacks',
      origin_key: 'col-fezandipiti-99',
      tags: ['pack-card', 'secret_rare'],
    };

    // 1. Exact origin_key match (case-insensitive)
    const exactMatch = findExistingOwnedMatch(
      [ownedFezandipiti],
      { species_id: 1016, display_name: 'Fezandipiti', origin_key: 'COL-FEZANDIPITI-99', source: 'pack' },
      [ownedFezandipiti]
    );
    expect(exactMatch.duplicate).toBe(true);
    expect(exactMatch.reason).toBe('origin_key');
    expect(exactMatch.existing.id).toBe('row-fez-1');

    // 2. Fallback active-squad species match even with a different card copy ID
    const squadMatch = findExistingOwnedMatch(
      [ownedFezandipiti],
      { species_id: 1016, display_name: 'Fezandipiti', origin_key: 'col-fezandipiti-other', source: 'pack' },
      [ownedFezandipiti]
    );
    expect(squadMatch.duplicate).toBe(true);
    expect(squadMatch.reason).toBe('active_squad');

    // 3. Fallback pack-species match when in PokéBox (not currently in Active Squad)
    const boxOnlyFez = { ...ownedFezandipiti, in_squad: false };
    const packMatch = findExistingOwnedMatch(
      [boxOnlyFez],
      { species_id: 1016, display_name: 'Fezandipiti', origin_key: 'col-fez-new', source: 'pack' },
      []
    );
    expect(packMatch.duplicate).toBe(true);
    expect(packMatch.reason).toBe('pack_species');

    // 4. Genuine new Pokémon passes cleanly
    const brandNew = findExistingOwnedMatch(
      [ownedFezandipiti],
      { species_id: 1017, display_name: 'Ogerpon', origin_key: 'col-ogerpon-1', source: 'pack' },
      [ownedFezandipiti]
    );
    expect(brandNew.duplicate).toBe(false);
    expect(brandNew.existing).toBeNull();
  });

  it('recognizes Postgres 23505 and uq_caught_pokemon_user_origin_key constraint errors and sanitizes pack inserts', () => {
    expect(isDuplicateConstraintError({ code: '23505', message: 'duplicate key value violates unique constraint "uq_caught_pokemon_user_origin_key"' })).toBe(true);
    expect(isDuplicateConstraintError(new Error('uq_caught_pokemon_user_origin_key'))).toBe(true);
    expect(isDuplicateConstraintError({ code: '42703', message: 'column does not exist' })).toBe(false);

    expect(normalizeOriginKey('  Col-Fez-1  ')).toBe('col-fez-1');

    const safeRow = buildSafeCaughtPokemonInsertRow(
      {
        species_id: 1016,
        pokemon_id: 1016,
        display_name: 'Fezandipiti',
        source: 'pokepacks',
        rarity: 'secret_rare',
        ivs: { hp: 15 },
        moveset: ['Beat Up'],
        origin_key: 'col-fez-1',
      },
      'user-42',
      'full'
    );
    expect(safeRow.source).toBe('pack');
    expect('rarity' in safeRow).toBe(false);
    expect('ivs' in safeRow).toBe(false);
    expect('moveset' in safeRow).toBe(false);
  });

  it('wires pre-mutation duplicate blocking, 23505 reconciliation, and the friendly "Not possible — already added" popup into PokePacksPage and usePokemonStorage', () => {
    const pageSrc = fs.readFileSync(path.join(process.cwd(), 'src/pages/PokePacksPage.jsx'), 'utf8');
    const storageSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/hooks/usePokemonStorage.jsx'),
      'utf8'
    );

    expect(pageSrc).toContain('findExistingOwnedMatch(caughtList, candidate, activeSquad)');
    expect(pageSrc).toContain('Not possible — already added');
    expect(pageSrc).toContain('data-testid="pokepacks-duplicate-popup"');
    expect(pageSrc).toContain("playSfx('sfx-ui-error')");

    expect(storageSrc).toContain('isDuplicateConstraintError');
    expect(storageSrc).toContain('Not possible — already added');
    expect(storageSrc).not.toContain('subtitle: `${err?.message');
  });
});
