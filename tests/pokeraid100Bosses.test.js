import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ALL_18_TYPES,
  ALL_RAID_BOSS_IDS,
  getBossWeaknessesAndResistances,
  getPlayableRaidBosses,
  getRaidBoss,
  getRaidScalingForMode,
  isCounterPokemonForBoss,
  RAID_BOSSES,
  RAID_BOSS_REGISTRY,
  RAID_REWARD_CP_CAP,
} from '../src/data/raidBosses.ts';
import {
  getDailyFeaturedBossIds,
  getDailySpotlightBoss,
  isBossDailyFeatured,
} from '../src/data/dailyRaidBoard.ts';

const ROOT = path.resolve(process.cwd());

describe('PokéRaid — 100-Boss Registry, Filtering, Scaling, Daily Board & SQL Sync', () => {
  it('defines exactly 100 unique raid bosses with 20 per tier (Tiers 2–6) and all required fields', () => {
    expect(RAID_BOSSES.length).toBe(100);
    expect(ALL_RAID_BOSS_IDS.length).toBe(100);
    expect(new Set(ALL_RAID_BOSS_IDS).size).toBe(100);

    for (const tier of [2, 3, 4, 5, 6]) {
      const tierBosses = getPlayableRaidBosses(tier);
      expect(tierBosses.length).toBe(20);
      for (const b of tierBosses) {
        expect(b.tier).toBe(tier);
        expect(b.baseTier).toBe(tier);
        expect(b.recommendedPlayers).toBe(tier);
        expect(b.dexId).toBeGreaterThan(0);
        expect(b.speciesId).toBeGreaterThan(0);
        expect(b.name.length).toBeGreaterThan(0);
        expect(b.displayName.length).toBeGreaterThan(0);
        expect(b.title.length).toBeGreaterThan(0);
        expect(b.signatureMove.length).toBeGreaterThan(0);
        expect(b.types.length).toBeGreaterThanOrEqual(1);
        expect(b.baseCp).toBeGreaterThan(0);
        expect(b.raidHp).toBeGreaterThan(0);
        expect(b.rewardCp).toBeLessThanOrEqual(RAID_REWARD_CP_CAP);
        expect(b.scaleMultiplier).toBeGreaterThan(1);
        expect(Array.isArray(b.weaknesses)).toBe(true);
        expect(b.weaknesses.length).toBeGreaterThan(0);
        expect(b.artworkUrl).toMatch(/^https:\/\/raw\.githubusercontent\.com\/PokeAPI\//);
        expect(b.bossAttacks.length).toBe(4);
      }
    }
  });

  it('escalates raid CP, raid HP, and telegraph speed smoothly from Tier 2 to Tier 6', () => {
    const avgByTier = [2, 3, 4, 5, 6].map((tier) => {
      const list = getPlayableRaidBosses(tier);
      const avgCp = list.reduce((acc, b) => acc + b.baseCp, 0) / list.length;
      const avgHp = list.reduce((acc, b) => acc + b.raidHp, 0) / list.length;
      const avgWarn =
        list.reduce(
          (acc, b) =>
            acc + b.bossAttacks.reduce((a2, atk) => a2 + atk.warnMs, 0) / b.bossAttacks.length,
          0
        ) / list.length;
      return { tier, avgCp, avgHp, avgWarn };
    });

    for (let i = 1; i < avgByTier.length; i += 1) {
      expect(avgByTier[i].avgCp).toBeGreaterThan(avgByTier[i - 1].avgCp);
      expect(avgByTier[i].avgHp).toBeGreaterThan(avgByTier[i - 1].avgHp);
      expect(avgByTier[i].avgWarn).toBeLessThanOrEqual(avgByTier[i - 1].avgWarn);
    }
  });

  it('includes every requested fan-favorite boss across Tiers 2–6', () => {
    const requiredIds = [
      'charizard',
      'charizard-mega-x',
      'charizard-mega-y',
      'groudon-primal',
      'kyogre-primal',
      'greninja',
      'uxie',
      'mesprit',
      'azelf',
      'hoopa',
      'hoopa-unbound',
      'thundurus',
      'thundurus-therian',
      'sceptile',
      'sceptile-mega',
      'lunala',
      'zacian',
      'zacian-crowned',
      'deoxys',
      'deoxys-attack',
      'gengar',
      'gengar-mega',
      'dragonite',
      'scizor',
      'scizor-mega',
      'suicune',
      'eternatus',
      'necrozma-ultra',
    ];
    for (const id of requiredIds) {
      expect(RAID_BOSS_REGISTRY[id]).toBeDefined();
      expect(getRaidBoss(id).id).toBe(id);
    }
  });

  it('filters accurately by tier, search query (name/title/move/type), and element type', () => {
    const charizards = getPlayableRaidBosses('all', 'charizard');
    expect(charizards.map((b) => b.id)).toEqual(
      expect.arrayContaining(['charizard', 'charizard-mega-x', 'charizard-mega-y'])
    );

    const dragons = getPlayableRaidBosses('all', '', 'dragon');
    expect(dragons.length).toBeGreaterThan(10);
    expect(dragons.every((b) => b.types.includes('dragon'))).toBe(true);

    const tier6Dragons = getPlayableRaidBosses(6, '', 'dragon');
    expect(tier6Dragons.length).toBeGreaterThan(0);
    expect(tier6Dragons.every((b) => b.tier === 6 && b.types.includes('dragon'))).toBe(true);

    expect(ALL_18_TYPES.length).toBe(18);
  });

  it('recalculates 2x/4x counters and Auto-Scale vs Fixed Tier Challenge dynamically across bosses', () => {
    const scizor = getRaidBoss('scizor');
    const scizorWeak = getBossWeaknessesAndResistances(scizor);
    expect(scizorWeak.weaknesses4x).toContain('fire');
    expect(isCounterPokemonForBoss({ types: ['fire', 'flying'] }, scizor)).toEqual({
      isCounter: true,
      bestMultiplier: 4,
    });
    expect(isCounterPokemonForBoss({ types: ['grass'] }, scizor).isCounter).toBe(false);

    const charizard = getRaidBoss('charizard');
    const charWeak = getBossWeaknessesAndResistances(charizard);
    expect(charWeak.weaknesses4x).toContain('rock');
    expect(isCounterPokemonForBoss({ types: ['rock', 'ground'] }, charizard)).toEqual({
      isCounter: true,
      bestMultiplier: 4,
    });

    const autoMode = getRaidScalingForMode(2, 5, 'auto');
    const fixedMode = getRaidScalingForMode(2, 5, 'fixed');
    expect(autoMode.effectiveTier).toBe(2);
    expect(fixedMode.effectiveTier).toBe(5);
    expect(fixedMode.bossRaidCp).toBeGreaterThan(autoMode.bossRaidCp);
    expect(fixedMode.isHardChallenge).toBe(true);
  });

  it('rotates Daily UTC Raid Board across all 100 bosses without importing Three.js', () => {
    const seenIds = new Set();
    for (let dayOffset = 0; dayOffset < 25; dayOffset += 1) {
      const date = new Date(Date.UTC(2026, 0, 1 + dayOffset, 12, 0, 0));
      const featured = getDailyFeaturedBossIds(date);
      for (const tier of [2, 3, 4, 5, 6]) {
        const id = featured[tier];
        expect(RAID_BOSS_REGISTRY[id]).toBeDefined();
        expect(RAID_BOSS_REGISTRY[id].tier).toBe(tier);
        expect(isBossDailyFeatured(id, date)).toBe(true);
        seenIds.add(id);
      }
      const spot = getDailySpotlightBoss(date);
      expect(RAID_BOSS_REGISTRY[spot.id]).toBeDefined();
    }
    // 25 consecutive days should cover all 100 bosses (20 per tier -> full cycle every 20 days)
    expect(seenIds.size).toBe(100);

    const dailySrc = fs.readFileSync(path.join(ROOT, 'src/data/dailyRaidBoard.ts'), 'utf8');
    expect(dailySrc).not.toMatch(/from\s+['"]three/);
    expect(dailySrc).not.toMatch(/^\s*import\s+/m);
  });

  it('keeps Migration 067_pokeraid_100_bosses.sql synchronized 1:1 with all 100 boss IDs and preserves RLS recursion fix', () => {
    const sql067 = fs.readFileSync(
      path.join(ROOT, 'supabase/migrations/067_pokeraid_100_bosses.sql'),
      'utf8'
    );
    const sql066 = fs.readFileSync(
      path.join(ROOT, 'supabase/migrations/066_fix_raid_participants_rls_recursion.sql'),
      'utf8'
    );
    expect(sql066).toContain('is_raid_room_member');
    for (const id of ALL_RAID_BOSS_IDS) {
      expect(sql067).toContain(`'${id}'`);
    }
    const pageSrc = fs.readFileSync(path.join(ROOT, 'src/pages/PokeRaidPage.tsx'), 'utf8');
    expect(pageSrc).toContain('Select Giant Raid Boss ({RAID_BOSSES.length} Tier 2–6 Bosses)');
    expect(pageSrc).toContain('All ({RAID_BOSSES.length})');
  });
});
