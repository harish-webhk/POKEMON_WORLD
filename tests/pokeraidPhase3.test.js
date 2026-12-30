import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  computeStreakBonusPct,
  getDailyFeaturedBossIds,
  getDailySpotlightBoss,
  getTimeUntilUtcReset,
  isBossDailyFeatured,
} from '../src/data/dailyRaidBoard.ts';
import { getRaidBoss } from '../src/data/raidBosses.ts';
import {
  buildCpuCompanionSlots,
  stepRaidCpuCompanion,
} from '../src/components/raid/raidAiCompanion.ts';
import { resolveBgmTrackForRoute, SFX_MANIFEST } from '../src/lib/audioEngine.ts';
import { RAID_BROADCAST_EVENTS } from '../src/hooks/useRaidRoom.ts';
import { ACHIEVEMENT_DEFINITIONS } from '../src/progression/progressionConfig.js';
import { ACHIEVEMENT_MEDAL_REGISTRY } from '../src/components/achievements/AchievementMedal.tsx';
import { evaluateAchievementProgressList } from '../src/progression/xpEngine.js';

const ROOT = path.resolve(process.cwd());

describe('PokéRaid Phase 3 — Sync Burst, Daily UTC Board, Opt-In [CPU], Pings, Medals & SQL', () => {
  it('computes deterministic Daily UTC featured bosses across Tiers 2–6 with zero Three.js dependency', () => {
    const fixedDate = new Date('2026-12-23T12:00:00Z');
    const a = getDailyFeaturedBossIds(fixedDate);
    const b = getDailyFeaturedBossIds(new Date('2026-12-23T23:59:59Z'));
    expect(a).toEqual(b);
    expect(Object.keys(a).length).toBe(5);
    expect(isBossDailyFeatured(a[2], fixedDate)).toBe(true);

    const spot = getDailySpotlightBoss(fixedDate);
    expect(spot.badgeText).toMatch(/^TODAY: .+\(T[2-6]\)$/);
    expect(getTimeUntilUtcReset(fixedDate).formatted).toMatch(/^\d{2}:\d{2}:\d{2}$/);
    expect(computeStreakBonusPct(0)).toBe(0);
    expect(computeStreakBonusPct(3)).toBe(15);
    expect(computeStreakBonusPct(10)).toBe(25);

    const dailySrc = fs.readFileSync(path.join(ROOT, 'src/data/dailyRaidBoard.ts'), 'utf8');
    expect(dailySrc).not.toContain('three');
  });

  it('builds opt-in [CPU] companions cleanly and auto-yields slots to real players', () => {
    const boss = getRaidBoss('groudon-primal');
    // 1 real player in slot 0 requesting 4P fill -> 3 [CPU] slots (1, 2, 3)
    const threeCpu = buildCpuCompanionSlots([0], 4, boss);
    expect(threeCpu.length).toBe(3);
    expect(threeCpu.map((c) => c.slotIndex)).toEqual([1, 2, 3]);
    for (const c of threeCpu) {
      expect(c.isCpu).toBe(true);
      expect(c.displayName.startsWith('[CPU]')).toBe(true);
      expect(c.squad.length).toBe(3);
      expect(c.squad.every((m) => m.isShiny === false)).toBe(true);
    }

    // 2nd real player joins slot 1 -> auto-yields down to 2 [CPU] slots (2, 3)
    const twoCpu = buildCpuCompanionSlots([0, 1], 4, boss);
    expect(twoCpu.length).toBe(2);
    expect(twoCpu.map((c) => c.slotIndex)).toEqual([2, 3]);

    // Step AI brain without throwing
    const cpuFighter = {
      userId: threeCpu[0].cpuId,
      slotIndex: 1,
      x: 9,
      z: 0,
      rotY: 0,
      allFainted: false,
      dodgeUntil: 0,
      iframeUntil: 0,
      dodgeCdUntil: 0,
      dodgeDirX: 0,
      dodgeDirZ: 0,
      protectUntil: 0,
      protectCdUntil: 0,
      moveCdUntil: [0, 0, 0, 0],
      activeIdx: 0,
      squad: threeCpu[0].squad,
    };
    const dec = stepRaidCpuCompanion(cpuFighter, 0.016, 5000, {
      hasThreatTelegraphSoon: false,
      isWipeBlastImminent: false,
      reviveTarget: null,
      playRadius: 16.2,
      bossCollisionRadius: 4.2,
    });
    expect(dec.castSlot).toBe(3);
  });

  it('registers all 3 Phase 3 zero-ring SFX and preserves zero BGM on /raid/*', () => {
    for (const key of ['sfx-raid-sync-ready', 'sfx-raid-sync-fire', 'sfx-raid-ping']) {
      expect(SFX_MANIFEST[key]).toBeDefined();
      expect(SFX_MANIFEST[key].proceduralOnly).toBe(true);
    }
    expect(resolveBgmTrackForRoute('/raid')).toBeNull();
    expect(resolveBgmTrackForRoute('/raid/results/abc')).toBeNull();
  });

  it('wires all 6 Raid Achievement Medals into ACHIEVEMENT_DEFINITIONS, ACHIEVEMENT_MEDAL_REGISTRY, and xpEngine', () => {
    const raidMedalIds = [
      'raid_first_clear',
      'raid_veteran',
      'raid_shield_breaker',
      'raid_team_medic',
      'raid_ace_dodger',
      'raid_calamity_slayer',
    ];
    for (const id of raidMedalIds) {
      expect(ACHIEVEMENT_DEFINITIONS.some((d) => d.id === id)).toBe(true);
      expect(ACHIEVEMENT_MEDAL_REGISTRY[id]).toBeDefined();
    }

    const evaluated = evaluateAchievementProgressList({
      progression: {
        raid_clears: 1,
        raid_shield_breaks: 5,
        raid_revives: 3,
        raid_perfect_dodges: 15,
        raid_tier6_clears: 1,
      },
      collection: [],
    });
    const byId = Object.fromEntries(evaluated.map((e) => [e.id, e]));
    expect(byId.raid_first_clear.isUnlocked).toBe(true);
    expect(byId.raid_veteran.isUnlocked).toBe(false);
    expect(byId.raid_shield_breaker.isUnlocked).toBe(true);
    expect(byId.raid_team_medic.isUnlocked).toBe(true);
    expect(byId.raid_ace_dodger.isUnlocked).toBe(true);
    expect(byId.raid_calamity_slayer.isUnlocked).toBe(true);
  });

  it('registers Phase 3 Broadcast events and keeps Presence out of combat', () => {
    for (const evt of ['sync_burst_gauge', 'sync_burst_request', 'sync_burst_fire', 'cpu_batch', 'raid_ping']) {
      expect(RAID_BROADCAST_EVENTS).toContain(evt);
    }
    const sceneSrc = fs.readFileSync(path.join(ROOT, 'src/components/raid/RaidBattleScene.tsx'), 'utf8');
    const codeOnly = sceneSrc.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(codeOnly).not.toContain('presence.track');
    expect(codeOnly).not.toContain('updatePresence(');
    expect(codeOnly).toContain('sfx-raid-sync-fire');
    expect(codeOnly).toContain('sfx-raid-ping');
  });

  it('verifies Migration 065_pokeraid_phase3.sql defaults ai_fill_enabled FALSE and never grants CPU catch rewards', () => {
    const sql = fs.readFileSync(
      path.join(ROOT, 'supabase/migrations/065_pokeraid_phase3.sql'),
      'utf8'
    );
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS ai_fill_enabled BOOLEAN NOT NULL DEFAULT FALSE');
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS ai_slots_json JSONB NOT NULL');
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS is_daily_featured BOOLEAN NOT NULL DEFAULT FALSE');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.raid_streaks');
    expect(sql).toContain('is_raid_boss_daily_featured');
    expect(sql).toContain('ON CONFLICT (user_id, origin_key) WHERE origin_key IS NOT NULL DO NOTHING');
    expect(sql).toContain('(SELECT auth.uid())');
  });
});
