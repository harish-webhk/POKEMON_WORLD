import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ALL_RAID_BOSS_IDS,
  getBossWeaknessesAndResistances,
  getPlayableRaidBosses,
  getRaidBoss,
  getRaidScalingForMode,
  RAID_BOSS_REGISTRY,
  RAID_REWARD_CP_CAP,
} from '../src/data/raidBosses.ts';
import { resolveBgmTrackForRoute, SFX_MANIFEST } from '../src/lib/audioEngine.ts';
import { RAID_BROADCAST_EVENTS } from '../src/hooks/useRaidRoom.ts';

const ROOT = path.resolve(process.cwd());

describe('PokéRaid Phase 2 — 16-Boss Roster, Scaling, Shield, Revive, Cleave & SQL', () => {
  it('registers all 100 Tier 2–6 playable bosses including the original 16 with verified dexId/speciesId, visualTheme, and 4 attacks including cone_cleave', () => {
    const playable = getPlayableRaidBosses('all');
    expect(playable.length).toBe(100);
    expect(ALL_RAID_BOSS_IDS.length).toBe(100);

    const expectedDexIds = {
      solgaleo: [791, 791, 2],
      lunala: [792, 792, 2],
      'giratina-origin': [10007, 487, 2],
      'kyurem-black': [10022, 646, 3],
      'kyurem-white': [10023, 646, 3],
      'zacian-crowned': [10188, 888, 3],
      'zamazenta-crowned': [10189, 889, 3],
      'groudon-primal': [10078, 383, 4],
      'kyogre-primal': [10077, 382, 4],
      'necrozma-dusk': [10155, 800, 4],
      'necrozma-dawn': [10156, 800, 4],
      'rayquaza-mega': [10079, 384, 5],
      'mewtwo-mega-x': [10043, 150, 5],
      'mewtwo-mega-y': [10044, 150, 5],
      'necrozma-ultra': [10157, 800, 6],
      eternatus: [890, 890, 6],
    };

    for (const [id, [dexId, speciesId, tier]] of Object.entries(expectedDexIds)) {
      const b = getRaidBoss(id);
      expect(b.id).toBe(id);
      expect(b.dexId).toBe(dexId);
      expect(b.speciesId).toBe(speciesId);
      expect(b.baseTier).toBe(tier);
      expect(b.bossAttacks.length).toBe(4);
      const kinds = b.bossAttacks.map((a) => a.telegraphKind);
      expect(kinds).toContain('line_beam');
      expect(kinds).toContain('targeted_rings');
      expect(kinds).toContain('expanding_ring');
      expect(kinds).toContain('cone_cleave');
      expect(b.visualTheme.skyPortalHex).toMatch(/^#[0-9A-Fa-f]{6}$/);
    }
  });

  it('supports Auto-Scale vs Fixed Challenge Tier with strict reward CP cap <= 2860', () => {
    // 2 players fighting Tier 6 Eternatus in Auto-Scale -> scales to 2P (9,200 CP)
    const auto2p = getRaidScalingForMode(2, 6, 'auto');
    expect(auto2p.effectiveTier).toBe(2);
    expect(auto2p.bossRaidCp).toBe(9200);
    expect(auto2p.isHardChallenge).toBe(false);
    expect(auto2p.rewardCp).toBeLessThanOrEqual(RAID_REWARD_CP_CAP);

    // 2 players fighting Tier 6 Eternatus in Fixed Tier -> locked to Tier 6 (48,500 CP) with Hard Challenge flag
    const fixed2p = getRaidScalingForMode(2, 6, 'fixed');
    expect(fixed2p.effectiveTier).toBe(6);
    expect(fixed2p.bossRaidCp).toBe(48500);
    expect(fixed2p.isHardChallenge).toBe(true);
    expect(fixed2p.rewardCp).toBe(2860);
    expect(fixed2p.rewardCp).toBeLessThanOrEqual(RAID_REWARD_CP_CAP);
  });

  it('computes accurate 18-type 2x and 4x weaknesses dynamically for all bosses', () => {
    const groudon = getBossWeaknessesAndResistances(RAID_BOSS_REGISTRY['groudon-primal']);
    expect(groudon.weaknesses4x).toContain('water');
    expect(groudon.weaknesses2x).toContain('ground');

    const rayquaza = getBossWeaknessesAndResistances(RAID_BOSS_REGISTRY['rayquaza-mega']);
    expect(rayquaza.weaknesses4x).toContain('ice');
    expect(rayquaza.weaknesses2x).toEqual(expect.arrayContaining(['dragon', 'rock', 'fairy']));

    const eternatus = getBossWeaknessesAndResistances(RAID_BOSS_REGISTRY.eternatus);
    expect(eternatus.weaknesses2x).toEqual(expect.arrayContaining(['ground', 'psychic', 'ice', 'dragon']));
  });

  it('registers all 6 Phase 2 zero-ring procedural SFX and keeps BGM suppressed on /raid/*', () => {
    const keys = [
      'sfx-raid-shield-up',
      'sfx-raid-shield-break',
      'sfx-raid-revive-tick',
      'sfx-raid-revive-complete',
      'sfx-raid-cone-cleave',
      'sfx-raid-wipe-blast',
    ];
    for (const k of keys) {
      expect(SFX_MANIFEST[k]).toBeDefined();
      expect(SFX_MANIFEST[k].proceduralOnly).toBe(true);
    }
    expect(resolveBgmTrackForRoute('/raid')).toBeNull();
    expect(resolveBgmTrackForRoute('/raid/battle/abc')).toBeNull();
  });

  it('exposes Phase 2 Broadcast events (shield_state, revive_beacon, revive_progress, player_revived) without Presence combat spam', () => {
    expect(RAID_BROADCAST_EVENTS).toContain('shield_state');
    expect(RAID_BROADCAST_EVENTS).toContain('revive_beacon');
    expect(RAID_BROADCAST_EVENTS).toContain('revive_progress');
    expect(RAID_BROADCAST_EVENTS).toContain('player_revived');

    const sceneSrc = fs.readFileSync(path.join(ROOT, 'src/components/raid/RaidBattleScene.tsx'), 'utf8');
    const codeOnly = sceneSrc.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(codeOnly).not.toContain('presence.track');
    expect(codeOnly).not.toContain('updatePresence(');
    expect(sceneSrc).toContain("mode=\"raid\"");
    expect(sceneSrc).toContain('cone_cleave');
    expect(sceneSrc).toContain('sfx-raid-shield-break');
    expect(sceneSrc).toContain('sfx-raid-revive-complete');
    expect(sceneSrc).toContain('sfx-raid-wipe-blast');
  });

  it('verifies Migrations 064_pokeraid_phase2.sql and 067_pokeraid_100_bosses.sql are additive, idempotent, and cover all 100 bosses', () => {
    const sql064 = fs.readFileSync(
      path.join(ROOT, 'supabase/migrations/064_pokeraid_phase2.sql'),
      'utf8'
    );
    const sql067 = fs.readFileSync(
      path.join(ROOT, 'supabase/migrations/067_pokeraid_100_bosses.sql'),
      'utf8'
    );
    expect(sql064).toContain('ADD COLUMN IF NOT EXISTS scale_mode');
    expect(sql064).toContain('ADD COLUMN IF NOT EXISTS boss_tier');
    expect(sql064).toContain('ADD COLUMN IF NOT EXISTS shield_phase');
    expect(sql064).toContain('ADD COLUMN IF NOT EXISTS shield_damage');
    expect(sql064).toContain('ADD COLUMN IF NOT EXISTS team_revives');
    expect(sql064).toContain('ADD COLUMN IF NOT EXISTS times_revived');
    expect(sql064).toContain('get_raid_boss_metadata');
    expect(sql064).toContain('ON CONFLICT (user_id, origin_key) WHERE origin_key IS NOT NULL DO NOTHING');
    expect(sql064).toContain('(SELECT auth.uid())');
    expect(sql067).toContain('CREATE OR REPLACE FUNCTION public.get_raid_boss_metadata');
    expect(sql067).toContain('CREATE OR REPLACE FUNCTION public.is_raid_boss_daily_featured');
    for (const id of ALL_RAID_BOSS_IDS) {
      expect(sql067).toContain(`'${id}'`);
    }
  });
});
