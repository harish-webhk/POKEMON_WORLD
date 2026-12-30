import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { ACHIEVEMENT_DEFINITIONS } from '../src/progression/progressionConfig.js';
import AchievementMedal, {
  ACHIEVEMENT_MEDAL_REGISTRY,
  resolveAchievementMedalVisual,
} from '../src/components/achievements/AchievementMedal.tsx';
import AchievementsTrophyCase from '../src/components/achievements/AchievementsTrophyCase.tsx';

function readSrc(relPath) {
  return readFileSync(resolve(process.cwd(), relPath), 'utf8');
}

function buildRealAchievementRows(unlockedIds = [], progressById = {}) {
  const unlockedSet = new Set(unlockedIds);
  return ACHIEVEMENT_DEFINITIONS.map((def) => {
    const isUnlocked = unlockedSet.has(def.id);
    const prog = isUnlocked ? def.target : Number(progressById[def.id] || 0);
    return {
      id: def.id,
      name: def.name,
      description: def.description,
      condition_label: def.conditionLabel,
      tier: def.tier,
      progress: prog,
      target: def.target,
      xp_reward: def.xpReward,
      is_unlocked: isUnlocked,
      unlocked_at: isUnlocked ? '2026-12-20T12:00:00Z' : null,
    };
  });
}

describe('Collectible Medal & Gym-Badge Trophy Case (Achievements Tab)', () => {
  it('maps every single existing ACHIEVEMENT_DEFINITION dynamically to a unique crest visual with zero external PNGs', () => {
    expect(ACHIEVEMENT_DEFINITIONS.length).toBeGreaterThanOrEqual(14);
    const silhouettesUsed = new Set();

    for (const def of ACHIEVEMENT_DEFINITIONS) {
      expect(ACHIEVEMENT_MEDAL_REGISTRY[def.id], `Missing medal registry for ${def.id}`).toBeTruthy();
      const vis = resolveAchievementMedalVisual({ id: def.id, tier: def.tier });
      silhouettesUsed.add(vis.silhouette);
      expect(vis.enamelStart).toMatch(/^#/);
      expect(vis.enamelEnd).toMatch(/^#/);
    }

    // All 5 distinct collectible silhouettes are represented across the real achievement roster
    expect(Array.from(silhouettesUsed).sort()).toEqual([
      'crown',
      'octagon',
      'shield',
      'starburst',
      'winged',
    ]);
  });

  it('namespaces SVG gradient IDs uniquely via useId() so multiple medals never collide and adds lock chip only when locked', () => {
    const html = renderToStaticMarkup(
      React.createElement(
        'div',
        null,
        React.createElement(AchievementMedal, {
          id: 'first_victory',
          tier: 'bronze',
          unlocked: true,
          size: 'md',
        }),
        React.createElement(AchievementMedal, {
          id: 'first_online_match',
          tier: 'bronze',
          unlocked: true,
          size: 'md',
        }),
        React.createElement(AchievementMedal, {
          id: 'level_100_master',
          tier: 'mythic',
          unlocked: false,
          size: 'md',
        })
      )
    );

    // Zero external <img> fetches inside AchievementMedal (pure inline vector SVG!)
    expect(html).not.toContain('<img');

    // Collect every medal-rim-* gradient ID and verify strictly unique IDs (zero collisions!)
    const rimIds = [...html.matchAll(/id="(medal-rim-[^"]+)"/g)].map((m) => m[1]);
    expect(rimIds.length).toBe(3);
    expect(new Set(rimIds).size).toBe(3);

    // Exactly 1 lock chip (only on locked level_100_master)
    const lockChips = [...html.matchAll(/data-testid="medal-lock-chip"/g)];
    expect(lockChips.length).toBe(1);
  });

  it('renders frosted Trophy Case with dynamic counts, highlighted Unlocked Trophy Shelf, closest-progress locked order, and responsive grid', () => {
    const rows = buildRealAchievementRows(
      ['first_victory', 'first_online_match', 'arena_warrior'],
      {
        auction_champion: 4, // 80%
        draft_master: 7, // 70%
        pokedex_explorer: 15, // 60%
        level_50_trainer: 19, // 38%
      }
    );

    const html = renderToStaticMarkup(
      React.createElement(AchievementsTrophyCase, { achievements: rows })
    );

    expect(html).toContain('achievements-trophy-case');
    expect(html).toContain('achievements-trophy-shelf');
    expect(html).toContain('achievements-locked-grid');
    expect(html).toContain('Trainer Achievements &amp; Badges');

    // Dynamic counts strictly match real dataset (3 unlocked / 14 total, 11 locked)
    expect(html).toContain('3 / 14');
    expect(html).toContain('All');
    expect(html).toContain('(14)');
    expect(html).toContain('Unlocked');
    expect(html).toContain('(3)');
    expect(html).toContain('Locked');
    expect(html).toContain('(11)');
    expect(html).toContain('achievement-filter-bronze');
    expect(html).toContain('achievement-filter-silver');
    expect(html).toContain('achievement-filter-gold');
    expect(html).toContain('achievement-filter-platinum');
    expect(html).toContain('achievement-filter-mythic');

    // Responsive grid classes (mobile 2-col -> desktop 5-col)
    expect(html).toContain('grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5');

    // Closest-to-unlock sorting: Auction Champion (80%) appears BEFORE Draft Master (70%) BEFORE Level 50 Trainer (38%)
    const idxAuction = html.indexOf('achievement-card-auction_champion');
    const idxDraft = html.indexOf('achievement-card-draft_master');
    const idxLvl50 = html.indexOf('achievement-card-level_50_trainer');
    expect(idxAuction).toBeGreaterThan(-1);
    expect(idxDraft).toBeGreaterThan(idxAuction);
    expect(idxLvl50).toBeGreaterThan(idxDraft);

    // Zero hardcoded mockup labels or fake points
    expect(html).not.toContain('EMERALD CHAMPION');
    expect(html).not.toContain('WORLD EXPLORER');
  });

  it('wires AchievementMedal, AchievementsTrophyCase, and audio SFX into ProfilePage, TrainerProgressionHub, and PublicTrainerProfilePage', () => {
    const hubSrc = readSrc('src/components/progression/TrainerProgressionHub.jsx');
    expect(hubSrc).toContain('AchievementsTrophyCase');
    expect(hubSrc).toContain('trainer-header-mini-badges');
    expect(hubSrc).toContain('<AchievementMedal');

    const profileSrc = readSrc('src/pages/ProfilePage.jsx');
    expect(profileSrc).toContain('profile-hero-mini-badges');
    expect(profileSrc).toContain('<AchievementMedal');

    const publicSrc = readSrc('src/pages/PublicTrainerProfilePage.jsx');
    expect(publicSrc).toContain('<AchievementMedal');

    const caseSrc = readSrc('src/components/achievements/AchievementsTrophyCase.tsx');
    expect(caseSrc).toContain("playSfx('sfx-ui-select'");
    expect(caseSrc).toContain("playSfx('sfx-char-pick'");
    expect(caseSrc).toContain("playSfx('sfx-popup-close'");
    expect(caseSrc).toContain('achievement-inspect-modal');
    expect(caseSrc).toContain("e.key === 'Escape'");
  });
});
