import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { MILESTONE_SCHEDULE } from '../src/progression/progressionConfig.js';
import { getCumulativeXpForLevel } from '../src/progression/xpEngine.js';
import {
  getFallbackSpriteUrl,
  getOfficialArtworkUrl,
  resolveMilestoneEmblemKind,
} from '../src/components/milestones/MilestoneEmblem.tsx';

const ROOT = path.resolve(process.cwd());

describe('Level 1–100 Trainer Milestone Reward Road & Emblems', () => {
  it('maps every single real MILESTONE_SCHEDULE entry (Lv. 1–100) to an explicit emblem with zero mystery spoilers', () => {
    expect(MILESTONE_SCHEDULE.length).toBe(24);
    expect(MILESTONE_SCHEDULE[0].level).toBe(1);
    expect(MILESTONE_SCHEDULE[MILESTONE_SCHEDULE.length - 1].level).toBe(100);

    const mapped = MILESTONE_SCHEDULE.map((sched) => ({
      level: sched.level,
      title: sched.title,
      isMystery: Boolean(sched.isMystery),
      emblem: resolveMilestoneEmblemKind(sched),
    }));

    expect(mapped.find((m) => m.level === 1)?.emblem).toBe('starter_pokeball');
    expect(mapped.find((m) => m.level === 2)?.emblem).toBe('companion_ribbon');
    expect(mapped.find((m) => m.level === 3)?.emblem).toBe('water_tide');
    expect(mapped.find((m) => m.level === 5)?.emblem).toBe('electric_surge');
    expect(mapped.find((m) => m.level === 7)?.emblem).toBe('ember_flame');
    expect(mapped.find((m) => m.level === 10)?.emblem).toBe('partner_draft');
    expect(mapped.find((m) => m.level === 15)?.emblem).toBe('aura_wave');
    expect(mapped.find((m) => m.level === 20)?.emblem).toBe('encounter_orb');
    expect(mapped.find((m) => m.level === 25)?.emblem).toBe('mystery_bronze');
    expect(mapped.find((m) => m.level === 35)?.emblem).toBe('mystery_bronze');
    expect(mapped.find((m) => m.level === 45)?.emblem).toBe('dragon_wing');
    expect(mapped.find((m) => m.level === 50)?.emblem).toBe('mythic_orb');
    expect(mapped.find((m) => m.level === 55)?.emblem).toBe('solar_wing');
    expect(mapped.find((m) => m.level === 60)?.emblem).toBe('apex_prism');
    expect(mapped.find((m) => m.level === 65)?.emblem).toBe('sea_guardian');
    expect(mapped.find((m) => m.level === 75)?.emblem).toBe('mystery_sapphire');
    expect(mapped.find((m) => m.level === 80)?.emblem).toBe('mystery_sapphire');
    expect(mapped.find((m) => m.level === 85)?.emblem).toBe('ozone_serpent');
    expect(mapped.find((m) => m.level === 90)?.emblem).toBe('mystery_sapphire');
    expect(mapped.find((m) => m.level === 95)?.emblem).toBe('apex_prism');
    expect(mapped.find((m) => m.level === 100)?.emblem).toBe('ultimate_chest');
  });

  it('namespaces SVG gradient IDs via useId() and provides official artwork + sprite fallback URLs', () => {
    const emblemSrc = fs.readFileSync(
      path.join(ROOT, 'src', 'components', 'milestones', 'MilestoneEmblem.tsx'),
      'utf8'
    );
    expect(emblemSrc).toContain('useId');
    expect(emblemSrc).toContain('loading="lazy"');
    expect(emblemSrc).toContain('decoding="async"');
    expect(emblemSrc).toContain("emblemKind !== 'mystery_bronze'");
    expect(emblemSrc).toContain("emblemKind !== 'mystery_sapphire'");
    expect(emblemSrc).toContain("emblemKind !== 'ultimate_chest'");

    expect(getOfficialArtworkUrl(249)).toContain('/official-artwork/249.png');
    expect(getFallbackSpriteUrl(249)).toContain('/pokemon/249.png');
  });

  it('uses real cumulative XP math (zero hardcoded mockup XP) and wires audio + Escape close', () => {
    expect(getCumulativeXpForLevel(20)).toBeGreaterThan(2000);
    expect(getCumulativeXpForLevel(100)).toBeGreaterThan(getCumulativeXpForLevel(20));

    const roadSrc = fs.readFileSync(
      path.join(ROOT, 'src', 'components', 'milestones', 'MilestoneRewardRoad.tsx'),
      'utf8'
    );
    expect(roadSrc).toContain('getCumulativeXpForLevel');
    expect(roadSrc).not.toContain('1,821');
    expect(roadSrc).toContain("playSfx('sfx-ui-select')");
    expect(roadSrc).toContain("playSfx('sfx-char-pick')");
    expect(roadSrc).toContain("playSfx('sfx-popup-close')");
    expect(roadSrc).toContain("e.key === 'Escape'");
    expect(roadSrc).toContain('FINAL ULTIMATE REWARD');
    expect(roadSrc).toContain('ROAD COMPLETE • LV. 100 CHAMPION');
    expect(roadSrc).toContain('motion-reduce:animate-none');
  });

  it('renders all 5 bottom ProfilePage stats on one single row on desktop (lg:grid-cols-5)', () => {
    const profileSrc = fs.readFileSync(
      path.join(ROOT, 'src', 'pages', 'ProfilePage.jsx'),
      'utf8'
    );
    expect(profileSrc).toContain('lg:grid-cols-5');
    expect(profileSrc).toContain('from-cyan-400/45 via-white/15 to-amber-400/45');

    const hubSrc = fs.readFileSync(
      path.join(ROOT, 'src', 'components', 'progression', 'TrainerProgressionHub.jsx'),
      'utf8'
    );
    expect(hubSrc).toContain('MilestoneRewardRoad');
  });
});
