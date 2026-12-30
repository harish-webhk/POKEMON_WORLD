import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import VictoryCelebration, {
  DEFAULT_BADGE_DELAY_MS,
  DEFAULT_STAR_DELAYS_MS,
} from '../src/components/VictoryCelebration.jsx';
import {
  VICTORY_RATING_THRESHOLDS,
  calculateVictoryDifficultyRating,
} from '../src/utils/victoryRating.js';

function makeArenaRoster({ aliveCount, totalCount, hpRatioEach = 0.8 }) {
  return Array.from({ length: totalCount }, (_, idx) => {
    const alive = idx < aliveCount;
    return {
      slot_number: idx + 1,
      max_hp: 200,
      current_hp: alive ? Math.round(200 * hpRatioEach) : 0,
      fainted: !alive,
    };
  });
}

describe('PokéDraft & PokéAuction — Performance-Based 3-Star Victory Celebration', () => {
  it('awards 3 (Dominant), 2 (Hard-Fought), 1 (Narrow), and 0 (Defeat) stars deterministically', () => {
    expect(VICTORY_RATING_THRESHOLDS.threeStarsMinDominance).toBe(0.6);
    expect(VICTORY_RATING_THRESHOLDS.twoStarsMinDominance).toBe(0.28);

    // 3 Stars — Dominant Victory (e.g. 5–1 Classic, 6–0 sweep, or 5/6 surviving at high HP)
    const threeStarClassic5to1 = calculateVictoryDifficultyRating({
      winnerScore: 5,
      loserScore: 1,
      totalRounds: 6,
      roundResults: Array.from({ length: 6 }, (_, idx) => ({
        loserWonRound: idx === 5,
      })),
    });
    expect(threeStarClassic5to1.stars).toBe(3);
    expect(threeStarClassic5to1.difficultyKey).toBe('dominant');
    expect(threeStarClassic5to1.difficultyLabel).toBe('DOMINANT VICTORY');

    const threeStarArena = calculateVictoryDifficultyRating({
      winnerSlots: makeArenaRoster({ aliveCount: 5, totalCount: 6, hpRatioEach: 0.85 }),
      loserSlots: makeArenaRoster({ aliveCount: 0, totalCount: 6 }),
      totalRounds: 7,
      durationSeconds: 35,
    });
    expect(threeStarArena.stars).toBe(3);
    expect(threeStarArena.difficultyLabel).toBe('DOMINANT VICTORY');

    // 2 Stars — Hard-Fought Victory (e.g. 4–2 Classic or 3/6 surviving at moderate HP)
    const twoStarClassic = calculateVictoryDifficultyRating({
      winnerScore: 4,
      loserScore: 2,
      totalRounds: 6,
    });
    expect(twoStarClassic.stars).toBe(2);
    expect(twoStarClassic.difficultyKey).toBe('hard_fought');
    expect(twoStarClassic.difficultyLabel).toBe('HARD-FOUGHT VICTORY');

    const twoStarArena = calculateVictoryDifficultyRating({
      winnerSlots: makeArenaRoster({ aliveCount: 3, totalCount: 6, hpRatioEach: 0.6 }),
      loserSlots: makeArenaRoster({ aliveCount: 0, totalCount: 6 }),
      totalRounds: 10,
    });
    expect(twoStarArena.stars).toBe(2);
    expect(twoStarArena.difficultyLabel).toBe('HARD-FOUGHT VICTORY');

    // 1 Star — Narrow Victory (e.g. 7–6 in 13v13 or 1/6 low-HP survivor)
    const oneStar13v13 = calculateVictoryDifficultyRating({
      winnerScore: 7,
      loserScore: 6,
      totalRounds: 13,
      roundResults: Array.from({ length: 13 }, (_, idx) => ({
        loserWonRound: idx < 6,
      })),
    });
    expect(oneStar13v13.stars).toBe(1);
    expect(oneStar13v13.difficultyKey).toBe('narrow');
    expect(oneStar13v13.difficultyLabel).toBe('NARROW VICTORY');

    const oneStarArena = calculateVictoryDifficultyRating({
      winnerSlots: makeArenaRoster({ aliveCount: 1, totalCount: 6, hpRatioEach: 0.3 }),
      loserSlots: makeArenaRoster({ aliveCount: 0, totalCount: 6 }),
      totalRounds: 14,
      durationSeconds: 130,
    });
    expect(oneStarArena.stars).toBe(1);
    expect(oneStarArena.difficultyLabel).toBe('NARROW VICTORY');

    // 0 Stars — Defeat
    const defeatResult = calculateVictoryDifficultyRating({
      isDefeat: true,
      winnerScore: 5,
      loserScore: 1,
    });
    expect(defeatResult.stars).toBe(0);
    expect(defeatResult.difficultyKey).toBe('defeat');
    expect(defeatResult.difficultyLabel).toBe('DEFEAT');
  });

  it('starts with all 3 stars hidden and schedules sequential activation after mount', () => {
    expect(DEFAULT_STAR_DELAYS_MS).toHaveLength(3);
    expect(DEFAULT_STAR_DELAYS_MS[0]).toBeLessThan(DEFAULT_STAR_DELAYS_MS[1]);
    expect(DEFAULT_STAR_DELAYS_MS[1]).toBeLessThan(DEFAULT_STAR_DELAYS_MS[2]);
    expect(DEFAULT_BADGE_DELAY_MS).toBeGreaterThan(DEFAULT_STAR_DELAYS_MS[2]);

    const initialHtml = renderToStaticMarkup(
      React.createElement(VictoryCelebration, {
        celebrationKey: 'battle-1:A:KING OF MONSTERS',
        winnerName: 'KING OF MONSTERS',
        winnerIsCpu: false,
        earnedStars: 3,
        difficultyLabel: 'DOMINANT VICTORY',
        finalScoreLabel: 'King of monsters 5 – 1 PokéBot (Normal)',
      })
    );
    expect(initialHtml).toContain('data-revealed-stars="0"');
    expect(initialHtml).toContain('data-lit-stars="0"');
    expect(initialHtml).toContain('data-badge-visible="false"');
    expect(initialHtml).not.toContain('data-testid="victory-champion-badge"');
  });

  it('renders 3, 2, 1 gold stars with trophy/banner and 0 gold stars on defeat cleanly', () => {
    const originalWindow = globalThis.window;
    globalThis.window = {
      matchMedia: vi.fn(() => ({ matches: true })),
    };

    try {
      // 3-Star Dominant Human Win
      const win3 = renderToStaticMarkup(
        React.createElement(VictoryCelebration, {
          celebrationKey: 'b-3:A:KING OF MONSTERS',
          winnerName: 'KING OF MONSTERS',
          winnerIsCpu: false,
          earnedStars: 3,
          difficultyLabel: 'DOMINANT VICTORY',
          finalScoreLabel: 'King of monsters 5 – 1 PokéBot (Normal)',
        })
      );
      expect(win3).toContain('data-lit-stars="3"');
      expect(win3).toContain('data-badge-visible="true"');
      expect(win3).toContain('3 / 3 STARS');
      expect(win3).toContain('DOMINANT VICTORY');
      expect(win3).toContain('KING OF MONSTERS WINS!');
      expect(win3).toContain('VICTORY · CHAMPION!');
      expect(win3).toContain('WINNER');

      // 2-Star Hard-Fought Win -> Star 3 unlit
      const win2 = renderToStaticMarkup(
        React.createElement(VictoryCelebration, {
          celebrationKey: 'b-2:A:Trainer',
          winnerName: 'Trainer',
          winnerIsCpu: false,
          earnedStars: 2,
          difficultyLabel: 'HARD-FOUGHT VICTORY',
          finalScoreLabel: '4 – 2',
        })
      );
      expect(win2).toContain('data-lit-stars="2"');
      expect(win2).toContain('2 / 3 STARS');
      expect(win2).toContain('HARD-FOUGHT VICTORY');
      expect(win2).toContain('data-testid="victory-star-2" data-lit="true"');
      expect(win2).toContain('data-testid="victory-star-3" data-lit="false"');

      // 1-Star Narrow Win -> Only Star 1 lit
      const win1 = renderToStaticMarkup(
        React.createElement(VictoryCelebration, {
          celebrationKey: 'b-1:A:Trainer',
          winnerName: 'Trainer',
          winnerIsCpu: false,
          earnedStars: 1,
          difficultyLabel: 'NARROW VICTORY',
          finalScoreLabel: '7 – 6',
        })
      );
      expect(win1).toContain('data-lit-stars="1"');
      expect(win1).toContain('1 / 3 STARS');
      expect(win1).toContain('NARROW VICTORY');
      expect(win1).toContain('data-testid="victory-star-1" data-lit="true"');
      expect(win1).toContain('data-testid="victory-star-2" data-lit="false"');

      // Defeat -> 0 Gold Stars, NO victory banner or champion trophy badge
      const defeatHtml = renderToStaticMarkup(
        React.createElement(VictoryCelebration, {
          celebrationKey: 'b-0:B:PokéBot (Normal):defeat',
          winnerName: 'PokéBot (Normal)',
          loserName: 'KING OF MONSTERS',
          winnerIsCpu: true,
          isDefeat: true,
          earnedStars: 0,
          difficultyLabel: 'DEFEAT',
          finalScoreLabel: 'KING OF MONSTERS 1 – 5 PokéBot (Normal)',
        })
      );
      expect(defeatHtml).toContain('data-lit-stars="0"');
      expect(defeatHtml).toContain('data-defeat="true"');
      expect(defeatHtml).toContain('0 / 3 STARS');
      expect(defeatHtml).toContain('DEFEAT');
      expect(defeatHtml).not.toContain('VICTORY!');
      expect(defeatHtml).not.toContain('CHAMPION!');
      expect(defeatHtml).not.toContain('data-testid="victory-champion-badge"');
    } finally {
      globalThis.window = originalWindow;
    }
  });

  it('keeps StrictMode timer scheduling safe and wires results screens cleanly', () => {
    const css = fs.readFileSync(path.resolve(process.cwd(), 'src/styles/index.css'), 'utf8');
    expect(css).toContain('@keyframes victoryStarPop');
    expect(css).toContain('@keyframes victoryStarGlowPulse');
    expect(css).toContain('@keyframes victorySparkleBurst');
    expect(css).toContain('@keyframes victoryBadgeReveal');
    expect(css).toContain('@keyframes victoryWinnerReveal');
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');

    const compSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/VictoryCelebration.jsx'),
      'utf8'
    );
    // StrictMode guard: only latch completedKeyRef inside completion callback, NOT before setTimeout
    expect(compSrc).toContain('completedKeyRef');
    expect(compSrc).not.toContain('playedKeyRef.current = celebrationKey;\n\n    if (prefersReducedMotion())');
    expect(compSrc).toContain('clearTimeout(id)');

    const arenaResultsSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/pages/BattleResultsPage.jsx'),
      'utf8'
    );
    expect(arenaResultsSrc).toContain('isDefeat={isDefeatView}');
    expect(arenaResultsSrc).toContain('calculateVictoryDifficultyRating');

    const classicPageSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/pages/PokemonComparisonPage.jsx'),
      'utf8'
    );
    expect(classicPageSrc).toContain('ClassicBattleView');

    const classicViewSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/battle/classic/ClassicBattleView.jsx'),
      'utf8'
    );
    expect(classicViewSrc).toContain('playerLost');
    expect(classicViewSrc).toContain('calculateVictoryDifficultyRating');

    const auctionResultsSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/auction/AuctionResultsStage.jsx'),
      'utf8'
    );
    expect(auctionResultsSrc).toContain('isDefeat={!didWin}');
    expect(auctionResultsSrc).toContain('calculateVictoryDifficultyRating');
  });
});
