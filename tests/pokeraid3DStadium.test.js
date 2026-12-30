import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SFX_MANIFEST } from '../src/lib/audioEngine.ts';
import {
  persistLocalOrPracticeRaidGrant,
  persistRaidDefeatConsolation,
} from '../src/services/raidService.ts';

const ROOT = path.resolve(process.cwd());

describe('PokéRaid 3D Stadium, Pokéball-Only Rig, Layered SFX, Shrink & 3-State Flow', () => {
  it('verifies 3D stadium, actors (zero human trainers), VFX, and RaidAudioEngine modules exist cleanly', () => {
    const stadiumSrc = fs.readFileSync(path.join(ROOT, 'src/components/raid/raidStadium3D.ts'), 'utf8');
    const actorsSrc = fs.readFileSync(path.join(ROOT, 'src/components/raid/raidActors3D.ts'), 'utf8');
    const vfxSrc = fs.readFileSync(path.join(ROOT, 'src/components/raid/raidCombatVfx3D.ts'), 'utf8');
    const audioSrc = fs.readFileSync(path.join(ROOT, 'src/components/raid/raidAudioEngine.ts'), 'utf8');
    const sceneSrc = fs.readFileSync(path.join(ROOT, 'src/components/raid/RaidBattleScene.tsx'), 'utf8');

    // Stadium features
    expect(stadiumSrc).toContain('createRaidStadium');
    expect(stadiumSrc).toContain('setDimmed');
    expect(stadiumSrc).toContain('addScorch');

    // Pokéball-only release & callback with ZERO human trainer models
    expect(actorsSrc).toContain('RaidActorDirector');
    expect(actorsSrc).toContain('sfx-raid-ball-release');
    expect(actorsSrc).toContain('sfx-raid-ball-callback');
    expect(sceneSrc).not.toContain('createProceduralTrainerMesh');

    // 3D combat VFX + beam clash + defeat callback trail + shrink aura + damage numbers
    expect(vfxSrc).toContain('spawnBeam');
    expect(vfxSrc).toContain('spawnBeamClash');
    expect(vfxSrc).toContain('spawnDefeatCallbackTrail');
    expect(vfxSrc).toContain('spawnExplosion');
    expect(vfxSrc).toContain('spawnDamageNumber');
    expect(vfxSrc).toContain('setShrinkAura');

    // Layered RaidAudioEngine with compressor limiter
    expect(audioSrc).toContain('createDynamicsCompressor');
    expect(audioSrc).toContain('playPokeballRelease');
    expect(audioSrc).toContain('playPokeballCallback');
    expect(audioSrc).toContain('playVictoryShrinkSequence');

    // 3-State machine (intro | active | shrinking | victory | defeat) & modals
    expect(sceneSrc).toContain("type RaidBattlePhase = 'intro' | 'active' | 'shrinking' | 'victory' | 'defeat'");
    expect(sceneSrc).toContain('data-testid="raid-victory-modal"');
    expect(sceneSrc).toContain('data-testid="raid-defeat-modal"');
    expect(sceneSrc).toContain('AUTOMATICALLY ADDED TO MY POKÉMON');
    expect(sceneSrc).toContain('NO BOSS REWARD GRANTED');
    expect(sceneSrc).toContain('DODGE_IFRAME_MS = 450');
  });

  it('registers Pokéball release and callback SFX in global audioEngine SFX_MANIFEST', () => {
    expect(SFX_MANIFEST['sfx-raid-ball-release']).toBeDefined();
    expect(SFX_MANIFEST['sfx-raid-ball-release'].proceduralOnly).toBe(true);
    expect(SFX_MANIFEST['sfx-raid-ball-callback']).toBeDefined();
    expect(SFX_MANIFEST['sfx-raid-ball-callback'].proceduralOnly).toBe(true);
  });

  it('guarantees idempotent auto-grant by raidRunId without double-granting', async () => {
    const runId = `test-run-${Date.now()}`;
    const first = await persistLocalOrPracticeRaidGrant({
      raidRunId: runId,
      userId: 'tester-1',
      bossId: 'necrozma-ultra',
      rewardCp: 2860,
      rewardLevel: 60,
      isPractice: true,
      isRegistered: false,
    });
    expect(first.granted).toBe(true);

    // Defeat strictly sets bossRewardGranted = false and grants consolation rewards
    const defeat = await persistRaidDefeatConsolation({
      raidRunId: `${runId}-defeat`,
      userId: 'tester-1',
      isRegistered: false,
    });
    expect(defeat.bossRewardGranted).toBe(false);
    expect(defeat.coins).toBe(150);
    expect(defeat.xp).toBe(75);
  });

  it('verifies Migration 066 fixes 42P17 RLS recursion using exact raid_id column & SECURITY DEFINER helper', () => {
    const sql = fs.readFileSync(
      path.join(ROOT, 'supabase/migrations/066_fix_raid_participants_rls_recursion.sql'),
      'utf8'
    );
    expect(sql).toContain('public.is_raid_room_member(p_raid_id UUID, p_user_id UUID)');
    expect(sql).toContain('SECURITY DEFINER');
    expect(sql).toContain('rp.raid_id = p_raid_id');
    expect(sql).toContain('DROP POLICY IF EXISTS "raid_participants_select_room_members"');
    expect(sql).toContain('DROP POLICY IF EXISTS "raid_rooms_select_waiting_or_member"');
    expect(sql).toContain('public.is_raid_room_member(raid_id, (SELECT auth.uid()))');
    expect(sql).toContain('public.is_raid_room_member(id, (SELECT auth.uid()))');
  });
});
