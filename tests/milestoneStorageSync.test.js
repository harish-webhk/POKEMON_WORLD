import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { hydratePokemonSummary } from '../src/services/progressionService.js';
import {
  buildMilestoneCaughtPokemonPayload,
  buildMilestoneSyncKey,
  buildMilestoneSyncTag,
  calculateMilestonePokemonCp,
  calculateMilestonePokemonLevel,
  extractMilestoneSyncKeyFromEntry,
  findMissingMilestoneCollectionItems,
  formatMilestoneOriginBiome,
  isCaughtEntryMatchingCollectionItem,
} from '../src/utils/milestoneStorageSync.js';

const ROOT = path.resolve(process.cwd());
const MIGRATION_060_PATH = path.join(
  ROOT,
  'supabase',
  'migrations',
  '060_sync_milestone_rewards_to_storage.sql'
);

describe('Milestone Pokémon -> PokéBox Storage Sync (Cobalion & Backfill)', () => {
  it('hydrates Cobalion (#638) with authentic Steel/Fighting metadata, valid CP, and official artwork', () => {
    const summary = hydratePokemonSummary(638);
    expect(summary.display_name).toBe('Cobalion');
    expect(summary.primary_type).toBe('steel');
    expect(summary.secondary_type).toBe('fighting');
    expect(summary.base_stat_total).toBe(580);
    expect(summary.is_legendary).toBe(true);

    const payload = buildMilestoneCaughtPokemonPayload(
      {
        pokemon_id: 638,
        unlock_source: 'milestone',
        milestone_level: 20,
        unlocked_at: '2026-12-23T14:40:00.000Z',
      },
      { fallbackMeta: summary }
    );

    expect(payload).toBeTruthy();
    expect(payload.pokemon_id).toBe(638);
    expect(payload.species_id).toBe(638);
    expect(payload.display_name).toBe('Cobalion');
    expect(payload.primary_type).toBe('steel');
    expect(payload.secondary_type).toBe('fighting');
    expect(Number.isFinite(payload.cp)).toBe(true);
    expect(payload.cp).toBeGreaterThanOrEqual(1000);
    expect(payload.level).toBe(30);
    expect(payload.caught_biome).toBe('Milestone Lv. 20');
    expect(payload.ball_used).toBe('Master Ball');
    expect(payload.artwork_url).toContain('/638.png');
    expect(payload.milestone_sync_key).toBe('collection:638');
    expect(payload.tags).toContain('Milestone');
    expect(payload.tags).toContain('milestone_sync:collection:638');
  });

  it('never produces NaN CP or invalid levels even with sparse metadata', () => {
    const level = calculateMilestonePokemonLevel('milestone', null);
    const cp = calculateMilestonePokemonCp(undefined, level);
    expect(level).toBe(25);
    expect(Number.isFinite(cp)).toBe(true);
    expect(cp).toBeGreaterThanOrEqual(100);

    const payload = buildMilestoneCaughtPokemonPayload({
      pokemon_id: 999,
      unlock_source: 'mystery_reward',
      milestone_level: 50,
    });
    expect(payload.display_name).toBe('Pokémon #999');
    expect(Number.isFinite(payload.cp)).toBe(true);
    expect(payload.cp).toBeGreaterThanOrEqual(100);
    expect(payload.caught_biome).toBe('Mystery Vault Lv. 50');
    expect(payload.ball_used).toBe('Master Ball');
  });

  it('idempotently detects missing milestone rewards without duplicating existing caught Pokémon', () => {
    const existingCaught = [
      {
        id: 'wild-cobalion-1',
        pokemon_id: 25,
        species_id: 25,
        display_name: 'Pikachu',
        caught_biome: 'Viridian Meadow',
        tags: ['Starter'],
        milestone_sync_key: null,
      },
      {
        id: 'synced-lucario',
        pokemon_id: 448,
        species_id: 448,
        display_name: 'Lucario',
        caught_biome: 'Milestone Lv. 10',
        tags: ['Milestone', buildMilestoneSyncTag(448)],
        milestone_sync_key: buildMilestoneSyncKey(448),
      },
    ];

    const collection = [
      { pokemon_id: 25, unlock_source: 'starter', milestone_level: 1 },
      { pokemon_id: 448, unlock_source: 'milestone', milestone_level: 10 },
      { pokemon_id: 638, unlock_source: 'milestone', milestone_level: 20 },
      // Duplicate entry in input array should still be deduplicated
      { pokemon_id: 638, unlock_source: 'milestone', milestone_level: 20 },
    ];

    const missingFirstPass = findMissingMilestoneCollectionItems(collection, existingCaught);
    expect(missingFirstPass.map((m) => m.pokemon_id)).toEqual([638]);

    // After inserting Cobalion (even if milestone_sync_key column was absent and only tag/biome persisted)
    const cobalionWithoutColumn = buildMilestoneCaughtPokemonPayload(missingFirstPass[0], {
      fallbackMeta: hydratePokemonSummary(638),
    });
    const { milestone_sync_key: _dropped, ...preMigrationRow } = cobalionWithoutColumn;

    expect(extractMilestoneSyncKeyFromEntry(preMigrationRow)).toBe('collection:638');
    expect(isCaughtEntryMatchingCollectionItem(preMigrationRow, { pokemon_id: 638 })).toBe(true);

    // Re-running reconciliation produces zero duplicates
    const missingSecondPass = findMissingMilestoneCollectionItems(collection, [
      ...existingCaught,
      { id: 'cobalion-db-1', ...preMigrationRow },
    ]);
    expect(missingSecondPass).toEqual([]);
  });

  it('respects intentionally released milestone Pokémon so reconciliation does not resurrect them', () => {
    const collection = [
      { pokemon_id: 638, unlock_source: 'milestone', milestone_level: 20 },
      { pokemon_id: 639, unlock_source: 'milestone', milestone_level: 30 },
    ];
    const released = new Set(['collection:638']);
    const missing = findMissingMilestoneCollectionItems(collection, [], released);
    expect(missing.map((m) => m.pokemon_id)).toEqual([639]);
  });

  it('formats origin biomes cleanly for all progression sources', () => {
    expect(formatMilestoneOriginBiome('starter', 1)).toBe('Starter Partner');
    expect(formatMilestoneOriginBiome('milestone', 20)).toBe('Milestone Lv. 20');
    expect(formatMilestoneOriginBiome('evolution', 14)).toBe('Evolution Lv. 14');
    expect(formatMilestoneOriginBiome('mystery_reward', 25)).toBe('Mystery Vault Lv. 25');
    expect(formatMilestoneOriginBiome('level_100', 100)).toBe('Ultimate Vault Lv. 100');
  });

  it('ships idempotent Migration 060 with unique partial index, AFTER INSERT trigger, and backfill', () => {
    expect(fs.existsSync(MIGRATION_060_PATH)).toBe(true);
    const sql = fs.readFileSync(MIGRATION_060_PATH, 'utf8');

    expect(sql).toContain('ADD COLUMN IF NOT EXISTS milestone_sync_key TEXT');
    expect(sql).toContain('uq_caught_pokemon_user_milestone_sync');
    expect(sql).toContain('WHERE milestone_sync_key IS NOT NULL');
    expect(sql).toContain('_sync_collection_row_to_caught_pokemon');
    expect(sql).toContain('AFTER INSERT ON public.trainer_pokemon_collection');
    expect(sql).toContain('ON CONFLICT (user_id, milestone_sync_key)');
    expect(sql).toContain('DO NOTHING');
    expect(sql).toContain('FROM public.trainer_milestone_rewards');
    expect(sql).toContain('FROM public.trainer_pokemon_collection');
    // Must never delete or truncate user data
    expect(sql.toUpperCase()).not.toContain('DELETE FROM PUBLIC.CAUGHT_POKEMON');
    expect(sql.toUpperCase()).not.toContain('TRUNCATE');
  });

  it('wires usePokemonStorage and SquadStoragePage for instant sync, error surfacing, and origin display', () => {
    const storageSrc = fs.readFileSync(
      path.join(ROOT, 'src', 'hooks', 'usePokemonStorage.jsx'),
      'utf8'
    );
    expect(storageSrc).toContain('syncMilestoneCollectionToStorage');
    expect(storageSrc).toContain('[MilestoneStorageSync]');
    expect(storageSrc).toContain('pushProgressionToast');
    expect(storageSrc).toContain('milestoneSyncInFlightRef');
    expect(storageSrc).toContain('pendingMilestoneSyncRef');

    const squadSrc = fs.readFileSync(
      path.join(ROOT, 'src', 'pages', 'SquadStoragePage.jsx'),
      'utf8'
    );
    expect(squadSrc).toContain('p.caught_biome');
    expect(squadSrc).toContain('getOriginBadgeMeta');
    expect(squadSrc).toContain('inferObtainedFromLabel');
  });
});
