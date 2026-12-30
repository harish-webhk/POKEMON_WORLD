import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  getOriginBadgeMeta,
  getSpriteFallbackUrl,
  inferObtainedFromLabel,
  inferPokemonSource,
  mergeUnifiedCollectionEntries,
} from '../src/utils/unifiedCollection.js';

const ROOT = path.resolve(process.cwd());
const MIGRATION_062_PATH = path.join(
  ROOT,
  'supabase',
  'migrations',
  '062_unify_all_received_pokemon_collection.sql'
);

describe('Unified Owned-Pokémon Collection & Storage Sync (Caught, Traded, Gift, Milestone, Fusion)', () => {
  it('accurately classifies every acquisition source (caught, traded, gift, milestone, fusion)', () => {
    expect(inferPokemonSource({ caught_biome: 'Viridian Meadow' })).toBe('caught');
    expect(
      inferPokemonSource({ original_trainer: '@pineapple_grave', caught_biome: 'Volcano' })
    ).toBe('traded');
    expect(inferPokemonSource({ tags: ['Traded'] })).toBe('traded');
    expect(inferPokemonSource({ caught_biome: 'Starter Partner' })).toBe('gift');
    expect(inferPokemonSource({ caught_biome: 'Mystery Vault Lv. 25' })).toBe('gift');
    expect(inferPokemonSource({ caught_biome: 'Milestone Lv. 20', milestone_sync_key: 'collection:638' })).toBe('milestone');
    expect(inferPokemonSource({ is_fusion: true, caught_biome: 'PokéFusion Lab' })).toBe('fusion');

    expect(inferObtainedFromLabel({ original_trainer: '@pineapple_grave' })).toBe(
      'Trade with @pineapple_grave'
    );
    expect(getOriginBadgeMeta('traded').label).toBe('Traded');
    expect(getOriginBadgeMeta('fusion').label).toBe('Fusion');
  });

  it('merges Caught, Traded, Gifted, Milestone (Cobalion), and Fused Pokémon into /profile COLLECTION with zero duplicates and zero mystery spoilers', () => {
    const caughtList = [
      {
        id: 'box-1',
        pokemon_id: 25,
        species_id: 25,
        name: 'pikachu',
        display_name: 'Pikachu',
        primary_type: 'electric',
        cp: 520,
        level: 18,
        is_shiny: true,
        caught_biome: 'Viridian Meadow',
        source: 'caught',
      },
      {
        id: 'box-2',
        pokemon_id: 94,
        species_id: 94,
        name: 'gengar',
        display_name: 'Gengar',
        primary_type: 'ghost',
        secondary_type: 'poison',
        cp: 1840,
        level: 42,
        original_trainer: '@pineapple_grave',
        source: 'traded',
        obtained_from: 'Trade with @pineapple_grave',
      },
      {
        id: 'box-3',
        pokemon_id: 638,
        species_id: 638,
        name: 'cobalion',
        display_name: 'Cobalion',
        primary_type: 'steel',
        secondary_type: 'fighting',
        cp: 1487,
        level: 30,
        caught_biome: 'Milestone Lv. 20',
        milestone_sync_key: 'collection:638',
        source: 'milestone',
      },
      {
        id: 'box-4',
        pokemon_id: 150,
        species_id: 150,
        name: 'mewgar',
        display_name: 'Mewgar',
        primary_type: 'psychic',
        secondary_type: 'ghost',
        cp: 2450,
        level: 50,
        is_fusion: true,
        caught_biome: 'PokéFusion Lab',
        source: 'fusion',
      },
    ];

    const progressionCollection = [
      { pokemon_id: 638, name: 'cobalion', display_name: 'Cobalion', unlock_source: 'milestone', milestone_level: 20 },
    ];

    const roadmapEntries = [
      {
        reward_id: 'ms_25_mystery',
        required_level: 25,
        is_mystery: true,
        is_ultimate_mystery: false,
        mystery_label: 'MYSTERY POKÉMON',
        mystery_subtitle: '???',
        pokemon_id: null,
        is_owned: false,
      },
    ];

    const merged = mergeUnifiedCollectionEntries({
      caughtList,
      progressionCollection,
      roadmapEntries,
      level: 20,
    });

    // All 4 owned Pokémon appear (Caught shiny Pikachu, Traded Gengar, Milestone Cobalion, Fused Mewgar)
    expect(merged.filter((m) => m.isOwned).length).toBe(4);
    // Cobalion appears strictly ONCE (never duplicated across caughtList + progressionCollection)
    expect(merged.filter((m) => m.pokemon_id === 638).length).toBe(1);
    const cobalion = merged.find((m) => m.pokemon_id === 638);
    expect(cobalion.originSource).toBe('milestone');
    expect(cobalion.cp).toBe(1487);

    const gengar = merged.find((m) => m.pokemon_id === 94);
    expect(gengar.originSource).toBe('traded');
    expect(gengar.obtainedFrom).toBe('Trade with @pineapple_grave');

    const mewgar = merged.find((m) => m.isFusion);
    expect(mewgar.originSource).toBe('fusion');
    expect(mewgar.display_name).toBe('Mewgar');

    const pikachu = merged.find((m) => m.pokemon_id === 25);
    expect(pikachu.isShiny).toBe(true);
    expect(pikachu.originSource).toBe('caught');

    // Sealed mystery card stays strictly masked (zero spoilers)
    const mystery = merged.find((m) => m.isMystery);
    expect(mystery.isLockedMystery).toBe(true);
    expect(mystery.pokemon_id).toBeNull();
  });

  it('provides clean sprite fallback URLs for Mega/Regional/custom IDs', () => {
    expect(getSpriteFallbackUrl(10035)).toContain('/pokemon/10035.png');
    expect(getSpriteFallbackUrl(null)).toContain('/pokemon/25.png');
  });

  it('ships idempotent Migration 062 with origin_key unique index, atomic trade source stamping, gift RPC, and safe backfill', () => {
    expect(fs.existsSync(MIGRATION_062_PATH)).toBe(true);
    const sql = fs.readFileSync(MIGRATION_062_PATH, 'utf8');

    expect(sql).toContain("ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'caught'");
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS obtained_from TEXT');
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS origin_key TEXT');
    expect(sql).toContain('uq_caught_pokemon_user_origin_key');
    expect(sql).toContain('idx_caught_pokemon_user_source_caught_at');
    expect(sql).toContain('idx_caught_pokemon_user_cp_desc');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.accept_pokeexchange_gts_listing');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.finalize_pokeexchange_direct_trade');
    expect(sql).toContain("source = 'traded'");
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.grant_gift_pokemon_atomic');
    expect(sql).toContain('ON CONFLICT (user_id, origin_key) WHERE origin_key IS NOT NULL DO NOTHING');
    expect(sql.toUpperCase()).not.toContain('DELETE FROM PUBLIC.CAUGHT_POKEMON');
    expect(sql.toUpperCase()).not.toContain('TRUNCATE');
  });

  it('wires [CollectionSync] error logging, cache invalidation, and origin filter chips across storage & UI', () => {
    const storageSrc = fs.readFileSync(
      path.join(ROOT, 'src', 'hooks', 'usePokemonStorage.jsx'),
      'utf8'
    );
    expect(storageSrc).toContain("console.error('[CollectionSync]'");
    expect(storageSrc).toContain('invalidateOwnedPokemonCache');
    expect(storageSrc).toContain('STORAGE_MAX_CAPACITY = 500');

    const squadSrc = fs.readFileSync(
      path.join(ROOT, 'src', 'pages', 'SquadStoragePage.jsx'),
      'utf8'
    );
    expect(squadSrc).toContain('squad-origin-filter-');
    expect(squadSrc).toContain('getOriginBadgeMeta');

    const hubSrc = fs.readFileSync(
      path.join(ROOT, 'src', 'components', 'progression', 'TrainerProgressionHub.jsx'),
      'utf8'
    );
    expect(hubSrc).toContain('mergeUnifiedCollectionEntries');
    expect(hubSrc).toContain('Math.max(caughtList.length, collection.length)');
  });
});
