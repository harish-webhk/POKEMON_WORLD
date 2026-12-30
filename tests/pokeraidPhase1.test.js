import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  getMoveEffectivenessVsBoss,
  getRaidBoss,
  getRaidScalingForPartySize,
  isCounterPokemonForBoss,
  RAID_SCALING_TABLE,
  RAID_SHINY_ODDS_DENOMINATOR,
} from '../src/data/raidBosses.ts';
import { isNoBgmRoute, SFX_MANIFEST } from '../src/lib/audioEngine.ts';
import { buildPathForRoute, parseHashRoute } from '../src/utils/routing.js';

const ROOT = path.resolve(process.cwd());
const MIGRATION_063_PATH = path.join(ROOT, 'supabase', 'migrations', '063_pokeraid_phase1.sql');

describe('PokéRaid Phase 1 — Scaling, Boss Registry, Audio, Realtime & SQL Guardrails', () => {
  it('enforces exact 2P–6P dynamic party-size scaling table and 1/64 per-player shiny odds', () => {
    expect(RAID_SHINY_ODDS_DENOMINATOR).toBe(64);

    const expected = [
      { n: 2, cp: 9200, hp: 7600, scale: 2.4, timer: 150, rewardCp: 2350, rewardLevel: 50 },
      { n: 3, cp: 15500, hp: 12500, scale: 2.7, timer: 180, rewardCp: 2480, rewardLevel: 52 },
      { n: 4, cp: 23500, hp: 18200, scale: 3.0, timer: 210, rewardCp: 2610, rewardLevel: 55 },
      { n: 5, cp: 34000, hp: 24800, scale: 3.3, timer: 240, rewardCp: 2740, rewardLevel: 58 },
      { n: 6, cp: 48500, hp: 32400, scale: 3.7, timer: 270, rewardCp: 2860, rewardLevel: 60 },
    ];

    for (const row of expected) {
      const s = getRaidScalingForPartySize(row.n);
      expect(s.bossRaidCp).toBe(row.cp);
      expect(s.bossMaxHp).toBe(row.hp);
      expect(s.scaleMultiplier).toBe(row.scale);
      expect(s.timerSeconds).toBe(row.timer);
      expect(s.rewardCp).toBe(row.rewardCp);
      expect(s.rewardLevel).toBe(row.rewardLevel);
      expect(RAID_SCALING_TABLE[row.n]).toEqual(s);
    }

    // Clamps out-of-range values safely
    expect(getRaidScalingForPartySize(1).partySize).toBe(2);
    expect(getRaidScalingForPartySize(9).partySize).toBe(6);
  });

  it('computes real Solgaleo (#791 Psychic/Steel) 2x weaknesses and counter detection', () => {
    const solgaleo = getRaidBoss('solgaleo');
    expect(solgaleo.dexId).toBe(791);
    expect(solgaleo.types).toEqual(['psychic', 'steel']);

    expect(getMoveEffectivenessVsBoss('fire', solgaleo)).toBe(2);
    expect(getMoveEffectivenessVsBoss('ground', solgaleo)).toBe(2);
    expect(getMoveEffectivenessVsBoss('ghost', solgaleo)).toBe(2);
    expect(getMoveEffectivenessVsBoss('dark', solgaleo)).toBe(2);
    expect(getMoveEffectivenessVsBoss('psychic', solgaleo)).toBe(0.25);
    expect(getMoveEffectivenessVsBoss('steel', solgaleo)).toBe(0.5);

    expect(isCounterPokemonForBoss({ primary_type: 'fire', secondary_type: 'flying' }, solgaleo).isCounter).toBe(true);
    expect(isCounterPokemonForBoss({ primary_type: 'ghost', secondary_type: 'poison' }, solgaleo).isCounter).toBe(true);
    expect(isCounterPokemonForBoss({ primary_type: 'psychic', secondary_type: 'fairy' }, solgaleo).isCounter).toBe(false);
  });

  it('suppresses BGM on all /raid* routes and registers all 6 zero-ring procedural Raid SFX', () => {
    expect(isNoBgmRoute('/raid')).toBe(true);
    expect(isNoBgmRoute('/raid/lobby/abc-123')).toBe(true);
    expect(isNoBgmRoute('/raid/battle/abc-123')).toBe(true);
    expect(isNoBgmRoute('/raid/results/abc-123')).toBe(true);
    expect(isNoBgmRoute('raid')).toBe(true);

    const requiredSfx = [
      'sfx-raid-boss-spawn',
      'sfx-raid-dodge',
      'sfx-raid-perfect-dodge',
      'sfx-raid-telegraph',
      'sfx-raid-beam-charge',
      'sfx-raid-boss-enrage',
    ];
    for (const key of requiredSfx) {
      expect(SFX_MANIFEST[key]).toBeTruthy();
      expect(SFX_MANIFEST[key].proceduralOnly).toBe(true);
    }
  });

  it('parses and builds /raid, /raid/lobby/:id, /raid/battle/:id, and /raid/results/:id routes', () => {
    expect(parseHashRoute('/raid')).toEqual({ route: 'raid', pokemonId: null, roomId: null });
    expect(parseHashRoute('/raid/lobby/room-42')).toEqual({ route: 'raid', pokemonId: null, roomId: 'lobby/room-42' });
    expect(parseHashRoute('/raid/battle/room-42')).toEqual({ route: 'raid', pokemonId: null, roomId: 'battle/room-42' });
    expect(parseHashRoute('/raid/results/room-42')).toEqual({ route: 'raid', pokemonId: null, roomId: 'results/room-42' });
    expect(buildPathForRoute('raid', 'lobby/room-42')).toBe('/raid/lobby/room-42');
  });

  it('ships idempotent Migration 063 with InitPlan RLS, supabase_realtime, and 3 atomic RPCs', () => {
    expect(fs.existsSync(MIGRATION_063_PATH)).toBe(true);
    const sql = fs.readFileSync(MIGRATION_063_PATH, 'utf8');

    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.raid_rooms');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.raid_participants');
    expect(sql).toContain('(SELECT auth.uid())');
    expect(sql).toContain('ALTER PUBLICATION supabase_realtime ADD TABLE public.raid_rooms');
    expect(sql).toContain('ALTER PUBLICATION supabase_realtime ADD TABLE public.raid_participants');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.join_raid_room');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.start_raid_battle');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.complete_raid_battle');
    expect(sql).toContain("v_origin_key := 'raid:' || v_room.id::TEXT || ':' || v_rp.user_id::TEXT");
    expect(sql).toContain('ON CONFLICT (user_id, origin_key) WHERE origin_key IS NOT NULL DO NOTHING');
    expect(sql).toContain('random() < (1.0 / 64.0)');
  });

  it('enforces Presence lobby-only guardrail and 12 Hz pos throttle in useRaidRoom.ts', () => {
    const hookSrc = fs.readFileSync(path.join(ROOT, 'src', 'hooks', 'useRaidRoom.ts'), 'utf8');
    expect(hookSrc).toContain("if (event === 'pos')");
    expect(hookSrc).toContain('< 83');
    expect(hookSrc).toContain("room?.status !== 'waiting'");
    expect(hookSrc).toContain('effectiveAuthorityUserId');
  });
});
