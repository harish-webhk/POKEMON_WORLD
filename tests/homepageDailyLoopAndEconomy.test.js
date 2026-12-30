import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  formatRaidSpotlightBadge,
  getDailySpotlightBoss,
} from '../src/data/dailyRaidBoard.ts';
import {
  DAILY_LOOP_STEPS,
  markDailyLoopStepCompleted,
  readDailyLoopState,
} from '../src/utils/dailyLoopTracker.js';
import {
  computeBattleCrossModeRewards,
  computePokeGridCrossModeRewards,
  computePokeQuizCrossModeRewards,
  computePokeScaleCrossModeRewards,
  formatRewardToastSubtitle,
} from '../src/utils/crossModeEconomy.js';
import { NATIONAL_DEX_MAX } from '../src/data/nationalDex1025.js';

describe('Homepage UI Fixes, 1,025 Dex Counter & Fan-Project Disclaimer', () => {
  it('never duplicates TODAY: prefix on the Raid spotlight badge', () => {
    expect(formatRaidSpotlightBadge('MOLTRES (T3)')).toBe('TODAY: MOLTRES (T3)');
    expect(formatRaidSpotlightBadge('TODAY: MOLTRES (T3)')).toBe('TODAY: MOLTRES (T3)');
    expect(formatRaidSpotlightBadge('TODAY: TODAY: MOLTRES (T3)')).toBe('TODAY: MOLTRES (T3)');

    const spotlight = getDailySpotlightBoss(new Date('2026-12-30T12:00:00Z'));
    expect(spotlight.badgeText).toMatch(/^TODAY: [A-Z0-9 ()'-]+ \(T[2-6]\)$/);
    expect(spotlight.badgeText).not.toMatch(/TODAY:\s*TODAY:/i);
  });

  it('replaces hardcoded 450 Dex denominator with live NATIONAL_DEX_MAX (1,025) and strips duplicate TODAY: in GameHomePage.jsx', () => {
    const homeSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/pages/GameHomePage.jsx'),
      'utf8'
    );
    expect(NATIONAL_DEX_MAX).toBe(1025);
    expect(homeSrc).not.toContain('EXPEDITION_DEX_TARGET = 450');
    expect(homeSrc).toContain('NATIONAL_DEX_MAX');
    expect(homeSrc).toContain('data-testid="home-dex-counter"');
    expect(homeSrc).not.toContain('◉ TODAY: {raidBadge}');
    expect(homeSrc).toContain('formatRaidSpotlightBadge');
    // Keep only ONE Start Here badge across all homepage cards
    const startHereMatches = homeSrc.match(/spotlightTag:\s*['"]Start Here['"]/g) || [];
    expect(startHereMatches.length).toBe(1);
  });

  it('includes the muted unofficial fan-project legal disclaimer in both global footer and homepage', () => {
    const disclaimer =
      'Unofficial fan project. Pokémon and all related names/characters are trademarks of Nintendo, Game Freak, and The Pokémon Company.';
    const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.jsx'), 'utf8');
    const homeSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/pages/GameHomePage.jsx'),
      'utf8'
    );
    expect(appSrc).toContain(disclaimer);
    expect(homeSrc).toContain(disclaimer);
  });
});

describe('Daily Loop Onboarding Strip & Cross-Mode Shared Economy', () => {
  beforeEach(() => {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.clear();
    }
  });

  it('defines the 3 core Daily Loop steps and tracks daily completion per user', () => {
    expect(DAILY_LOOP_STEPS).toHaveLength(3);
    expect(DAILY_LOOP_STEPS.map((s) => s.title)).toEqual([
      'Catch or Pull',
      'Build Squad',
      'Battle & Earn',
    ]);

    const day = new Date('2026-12-30T10:00:00Z');
    const before = readDailyLoopState('trainer-1', day);
    expect(Object.keys(before.completed)).toHaveLength(0);

    const after = markDailyLoopStepCompleted('step_1_collect', 'trainer-1', day);
    expect(Boolean(after.completed.step_1_collect)).toBe(true);
  });

  it('computes PokéCoins + Trainer Bag item drops for Puzzles, Trivia & Battles with crisp reward toast copy', () => {
    const gridDaily = computePokeGridCrossModeRewards({
      didWin: true,
      coinsEarned: 150,
      mode: 'daily',
      immaculate: true,
    });
    expect(gridDaily.coins).toBe(150);
    expect(gridDaily.items['great-ball']).toBe(2);
    expect(gridDaily.items['razz-berry']).toBe(2);

    const quizDrop = computePokeQuizCrossModeRewards({
      mode: 'blitz',
      correctCount: 8,
      totalRounds: 10,
      bestStreak: 5,
    });
    expect(quizDrop.coins).toBeGreaterThan(0);
    expect(quizDrop.items['great-ball']).toBe(2);

    const scaleDrop = computePokeScaleCrossModeRewards({
      correctCount: 2,
      totalRounds: 3,
    });
    expect(scaleDrop.coins).toBe(120);
    expect(scaleDrop.items['razz-berry']).toBe(2);
    expect(scaleDrop.items['great-ball']).toBe(2);

    const raidDrop = computeBattleCrossModeRewards({
      mode: 'pokeraid',
      didWin: true,
      isOnline: true,
    });
    expect(raidDrop.coins).toBeGreaterThanOrEqual(240);
    expect(raidDrop.items['ultra-ball']).toBe(2);

    const subtitle = formatRewardToastSubtitle({
      coins: 150,
      items: { 'great-ball': 2 },
    });
    expect(subtitle).toBe("+150 Coins · +2 Great Balls added to Trainer's Bag");
  });

  it('wires shared grantCrossModeReward into PokéGrid, PokéQuiz, PokéScale, Gauntlet, PokéRaid, BattleResults & Arena 3D', () => {
    const files = [
      'src/pages/PokeGridPage.jsx',
      'src/pages/PokeQuizPage.jsx',
      'src/pages/PokemonScalePage.jsx',
      'src/pages/GymGauntletPage.jsx',
      'src/pages/PokeRaidPage.tsx',
      'src/pages/BattleResultsPage.jsx',
      'src/pages/PokemonArena2DPage.jsx',
    ];
    for (const rel of files) {
      const src = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
      expect(src).toContain('grantCrossModeReward');
    }
  });
});
