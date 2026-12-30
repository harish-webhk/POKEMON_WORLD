import fs from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  FALLBACK_GRID_POKEMON,
  buildShareableGridText,
  calculateGridRewards,
  computeDeterministicRarityPct,
  computeLiveRarityPct,
  computeRarityScore,
  generatePokeGridPuzzle,
  getDailyGridSeed,
  getValidPokemonForCell,
  hasDistinctNineSolution,
  validateCellGuess,
} from '../src/pokegrid/pokegridEngine.js';
import { buildPathForRoute, parseHashRoute } from '../src/utils/routing.js';
import { buildIneligibleExplanation } from '../src/components/pokegrid/PokeGridSelectionPanel.jsx';
import PokeGridResultPanel, {
  buildMissedCellHints,
  derivePokeGridAchievements,
  formatElapsedMMSS,
  getCelebrationTier,
} from '../src/components/pokegrid/PokeGridResultPanel.jsx';
import PokeGridStandaloneResult from '../src/components/pokegrid/PokeGridStandaloneResult.tsx';

vi.mock('../src/services/supabaseClient.js', () => ({
  isSupabaseConfigured: () => false,
  supabase: null,
}));

const { AuthProvider } = await import('../src/hooks/useAuth.jsx');
const { ProgressionProvider } = await import('../src/hooks/useProgression.jsx');
const { default: PokeGridPage } = await import('../src/pages/PokeGridPage.jsx');

describe('PokéGrid — 3×3 Pokémon Logic Matrix Mode', () => {
  it('generates deterministic Daily UTC matrices with 9 distinct valid solutions across all difficulty tiers', () => {
    const seed = getDailyGridSeed('2026-12-13');
    const dailyA = generatePokeGridPuzzle({
      seed,
      dateKey: '2026-12-13',
      difficulty: 'tactical',
      pokemonPool: FALLBACK_GRID_POKEMON,
      minMatchesPerCell: 2,
    });
    const dailyB = generatePokeGridPuzzle({
      seed,
      dateKey: '2026-12-13',
      difficulty: 'tactical',
      pokemonPool: FALLBACK_GRID_POKEMON,
      minMatchesPerCell: 2,
    });

    expect(dailyA.rows.map((r) => r.id)).toEqual(dailyB.rows.map((r) => r.id));
    expect(dailyA.cols.map((c) => c.id)).toEqual(dailyB.cols.map((c) => c.id));

    for (const difficulty of ['casual', 'tactical', 'master']) {
      const puz = generatePokeGridPuzzle({
        seed: `test-seed-${difficulty}`,
        difficulty,
        pokemonPool: FALLBACK_GRID_POKEMON,
        minMatchesPerCell: 2,
      });
      expect(puz.rows).toHaveLength(3);
      expect(puz.cols).toHaveLength(3);

      const cellIdLists = [];
      for (let r = 0; r < 3; r += 1) {
        for (let c = 0; c < 3; c += 1) {
          const valid = getValidPokemonForCell(puz, r, c, FALLBACK_GRID_POKEMON);
          expect(valid.length).toBeGreaterThanOrEqual(1);
          cellIdLists.push(valid.map((p) => p.id));
        }
      }
      expect(hasDistinctNineSolution(cellIdLists)).toBe(true);
    }
  });

  it('validates cell guesses, rejects duplicates and mismatches, and computes rarity & rewards', () => {
    const puz = generatePokeGridPuzzle({
      seed: 'validate-seed-1',
      difficulty: 'tactical',
      pokemonPool: FALLBACK_GRID_POKEMON,
      minMatchesPerCell: 2,
    });

    const validCell0 = getValidPokemonForCell(puz, 0, 0, FALLBACK_GRID_POKEMON);
    const chosen = validCell0[0];

    const ok = validateCellGuess({
      puzzle: puz,
      rowIdx: 0,
      colIdx: 0,
      pokemon: chosen,
      usedPokemonIds: [],
    });
    expect(ok.valid).toBe(true);

    const dup = validateCellGuess({
      puzzle: puz,
      rowIdx: 0,
      colIdx: 0,
      pokemon: chosen,
      usedPokemonIds: [chosen.id],
    });
    expect(dup.valid).toBe(false);
    expect(dup.duplicate).toBe(true);

    const detPct = computeDeterministicRarityPct({ pokemon: chosen, validPool: validCell0 });
    expect(detPct).toBeGreaterThan(0);
    expect(detPct).toBeLessThanOrEqual(48);

    const livePct = computeLiveRarityPct({
      pokemonId: chosen.id,
      cellTallies: { [String(chosen.id)]: 2 },
      totalSubmissions: 20,
      fallbackPct: detPct,
    });
    expect(livePct).toBeGreaterThan(0);
    expect(livePct).toBeLessThan(50);

    const cells = Array.from({ length: 9 }, (_, idx) =>
      idx === 0 ? { pokemon: chosen, rarityPct: 4.0 } : null
    );
    expect(computeRarityScore(cells)).toBe(804);

    const share = buildShareableGridText({
      puzzle: { ...puz, dateKey: '2026-12-13' },
      cells,
      guessesUsed: 1,
      rarityScore: 804,
      streak: 3,
      mode: 'daily',
    });
    expect(share).toContain('PokéGrid Daily (2026-12-13)');
    expect(share).toContain('💎');
    expect(share).toContain('⬛');

    const dailyImmaculate = calculateGridRewards({ solvedCount: 9, rarityScore: 85, mode: 'daily' });
    expect(dailyImmaculate.immaculate).toBe(true);
    expect(dailyImmaculate.pokecoins).toBe(250);
    expect(dailyImmaculate.xp).toBeGreaterThan(200);

    const endlessReward = calculateGridRewards({ solvedCount: 9, rarityScore: 85, mode: 'endless' });
    expect(endlessReward.pokecoins).toBe(0);
    expect(endlessReward.xp).toBeGreaterThan(0);
  });

  it('renders PokeGridPage cleanly via SSR and wires /pokegrid routing & migration 038', () => {
    const html = renderToStaticMarkup(
      createElement(
        AuthProvider,
        null,
        createElement(
          ProgressionProvider,
          null,
          createElement(PokeGridPage, { onNavigate: () => {} })
        )
      )
    );

    expect(html).toContain('bg-transparent');
    expect(html).toContain('bg-[#0d1422]/60');
    expect(html).toContain('backdrop-blur-md');
    expect(html).toContain('PokéGrid');
    expect(html).toContain('POKÉGRID');
    expect(html).toContain('LOGIC MATRIX');
    expect(html).toContain('THE ULTIMATE POKÉMON LOGIC CHALLENGE');
    expect(html).toContain('Back to Hub');
    expect(html).toContain('Daily Matrix');
    expect(html).toContain('Endless Practice');
    expect(html).toContain('Rarity Score');
    expect(html).toContain('Guesses Left');
    expect(html).toContain('SELECT POKÉMON FOR CELL');
    expect(html).toContain('Blind Mode');
    expect(html).toContain('Think &amp; Guess From Memory');
    expect(html).not.toContain('Pick Rate:');
    expect(html).not.toContain('Ineligible (');
    expect(html).toContain('IMMACULATE CLEAR PROGRESS:');
    expect(html).toContain('Inspect Solutions');
    expect(html).toContain('Share Result');
    expect(html).toContain('Give Up &amp; Reveal Solutions');
    expect(html).toContain('data-grid-cell="0"');
    expect(html).toContain('data-grid-cell="8"');

    const speedFail = buildIneligibleExplanation(
      { valid: false, matchedRow: true, matchedCol: false },
      { id: 'type_water', kind: 'type', typeKey: 'water', label: 'Water Type' },
      { id: 'stat_speed_100', kind: 'stat', statKey: 'speed', label: 'Speed 100+' }
    );
    expect(speedFail).toBe('Ineligible (Speed < 100)');

    expect(parseHashRoute('/pokegrid').route).toBe('pokegrid');
    expect(buildPathForRoute('pokegrid')).toBe('/pokegrid');

    const sqlPath = path.resolve(process.cwd(), 'supabase/migrations/038_pokegrid_matrix_mode.sql');
    expect(fs.existsSync(sqlPath)).toBe(true);
    const sql = fs.readFileSync(sqlPath, 'utf8');
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.get_pokegrid_daily_stats(TEXT) FROM PUBLIC;');
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.submit_pokegrid_daily_result');
    expect(sql).not.toMatch(/REVOKE ALL ON FUNCTION[^\n]+TO PUBLIC/i);
  });

  it('derives dynamic achievements, missed-cell hints, and renders Victory & Defeat ResultPanel cleanly', () => {
    const puzzle = generatePokeGridPuzzle({
      seed: getDailyGridSeed('2026-12-16'),
      dateKey: '2026-12-16',
      difficulty: 'tactical',
      pokemonPool: FALLBACK_GRID_POKEMON,
      minMatchesPerCell: 2,
    });

    const solvedCells = Array.from({ length: 9 }, (_, i) => ({
      pokemon: FALLBACK_GRID_POKEMON[i],
      rarityPct: i === 0 ? 2.4 : 12.0,
    }));

    expect(getCelebrationTier({ solvedCount: 9, rarityScore: 110 })).toBe('legendary');
    expect(getCelebrationTier({ solvedCount: 9, rarityScore: 220 })).toBe('perfect');
    expect(getCelebrationTier({ solvedCount: 7, rarityScore: 258 })).toBe('defeat');
    expect(formatElapsedMMSS(222)).toBe('03:42');

    const badges = derivePokeGridAchievements({
      solvedCount: 9,
      rarityScore: 110,
      cells: solvedCells,
      stats: { currentStreak: 5, totalGames: 1 },
      mode: 'daily',
    }).map((b) => b.text);
    expect(badges).toContain('LEGENDARY KNOWLEDGE!');
    expect(badges).toContain('PERFECT MATRIX!');
    expect(badges).toContain('RARE FIND MASTER!');
    expect(badges).toContain('YOUR STREAK IS GROWING!');
    expect(badges).toContain('YOUR JOURNEY BEGINS!');

    const victoryHtml = renderToStaticMarkup(
      createElement(PokeGridResultPanel, {
        puzzle,
        cells: solvedCells,
        catalog: FALLBACK_GRID_POKEMON,
        mode: 'daily',
        solvedCount: 9,
        rarityScore: 110,
        elapsedSeconds: 222,
        rewards: { xp: 320, pokecoins: 250, immaculate: true },
        stats: { currentStreak: 14, bestStreak: 14, totalGames: 12 },
      })
    );
    expect(victoryHtml).toContain('data-outcome="victory"');
    expect(victoryHtml).toContain('MATRIX MASTERED!');
    expect(victoryHtml).toContain('PERFECT 9/9 MATCH • VICTORY!');
    expect(victoryHtml).toContain('LEGENDARY KNOWLEDGE!');
    expect(victoryHtml).toContain('03:42');
    expect(victoryHtml).toContain('Play Again');
    expect(victoryHtml).toContain('Play Endless');
    expect(victoryHtml).toContain('Inspect Solutions');
    expect(victoryHtml).toContain('Share Result');
    expect(victoryHtml).toContain('Battle Modes');
    expect(victoryHtml).toContain('Back to PokéGrid');
    expect(victoryHtml).toContain('Sound ON');

    const partialCells = [...solvedCells.slice(0, 7), null, null];
    const hints = buildMissedCellHints({ puzzle, cells: partialCells, catalog: FALLBACK_GRID_POKEMON });
    expect(hints).toHaveLength(2);
    expect(hints[0].totalValid).toBeGreaterThan(0);

    const defeatHtml = renderToStaticMarkup(
      createElement(PokeGridResultPanel, {
        puzzle,
        cells: partialCells,
        catalog: FALLBACK_GRID_POKEMON,
        mode: 'daily',
        solvedCount: 7,
        rarityScore: 258,
        elapsedSeconds: 185,
        rewards: { xp: 155, pokecoins: 120, immaculate: false },
        stats: { currentStreak: 0, bestStreak: 3, totalGames: 4 },
      })
    );
    expect(defeatHtml).toContain('data-outcome="defeat"');
    expect(defeatHtml).toContain('NOT THIS TIME! KEEP GOING!');
    expect(defeatHtml).toContain('Every attempt makes you a better Trainer');
    expect(defeatHtml).toContain('7 / 9');
    expect(defeatHtml).toContain('Learning Summary &amp; Hints (2 Missed)');
    expect(defeatHtml).toContain('Try Again');
    expect(defeatHtml).toContain('Inspect Solutions');
    expect(defeatHtml).toContain('Back to PokéGrid');
  });

  it('renders standalone full-screen Victory and Defeat screens with zero 3x3 grid behind them and Win-Only rewards', () => {
    const puzzle = generatePokeGridPuzzle({
      seed: getDailyGridSeed('2026-12-21'),
      dateKey: '2026-12-21',
      difficulty: 'tactical',
      pokemonPool: FALLBACK_GRID_POKEMON,
      minMatchesPerCell: 2,
    });
    const solvedCells = Array.from({ length: 9 }, (_, i) => ({
      pokemon: FALLBACK_GRID_POKEMON[i],
      rarityPct: i === 0 ? 2.1 : 11.4,
    }));

    const standaloneVictory = renderToStaticMarkup(
      createElement(PokeGridStandaloneResult, {
        outcome: 'victory',
        puzzle,
        cells: solvedCells,
        catalog: FALLBACK_GRID_POKEMON,
        mode: 'daily',
        solvedCount: 9,
        guessesUsed: 9,
        rarityScore: 96,
        elapsedSeconds: 108,
        rewards: { xp: 320, pokecoins: 250, immaculate: true },
        stats: { currentStreak: 1, bestStreak: 1, totalGames: 1 },
        trainerHandle: 'shenron',
        trainerLevel: 14,
        onBackToHub: () => {},
        onPlayAgain: () => {},
        onPlayEndless: () => {},
        onInspectSolutions: () => {},
        onShareResult: () => {},
      })
    );
    expect(standaloneVictory).toContain('pokegrid-standalone-victory');
    expect(standaloneVictory).toContain('MATRIX MASTERED!');
    expect(standaloneVictory).toContain('PERFECT 9/9 MATCH • VICTORY!');
    expect(standaloneVictory).toContain('Back to Hub');
    expect(standaloneVictory).toContain('@shenron');
    expect(standaloneVictory).toContain('+250 PokéCoins');
    expect(standaloneVictory).toContain('+320 Trainer XP');
    expect(standaloneVictory).toContain('PLAY AGAIN');
    expect(standaloneVictory).toContain('PLAY ENDLESS');
    expect(standaloneVictory).toContain('INSPECT SOLUTIONS');
    expect(standaloneVictory).toContain('SHARE RESULT');
    // Zero 3x3 grid cells & zero bottom dock behind standalone Victory card
    expect(standaloneVictory).not.toContain('data-grid-cell=');
    expect(standaloneVictory).not.toContain('FRIENDS HUB');

    // Defeat must show 0 PokéCoins & 0 Trainer XP even if a stale rewards object were passed
    const partialCells = [...solvedCells.slice(0, 7), null, null];
    const standaloneDefeat = renderToStaticMarkup(
      createElement(PokeGridStandaloneResult, {
        outcome: 'defeat',
        puzzle,
        cells: partialCells,
        catalog: FALLBACK_GRID_POKEMON,
        mode: 'daily',
        solvedCount: 7,
        guessesUsed: 9,
        rarityScore: 250,
        elapsedSeconds: 142,
        rewards: { xp: 999, pokecoins: 999, immaculate: false },
        stats: { currentStreak: 0, bestStreak: 3, totalGames: 4 },
        trainerHandle: 'shenron',
        trainerLevel: 14,
        onBackToHub: () => {},
        onPlayAgain: () => {},
        onPlayEndless: () => {},
        onInspectSolutions: () => {},
        onShareResult: () => {},
      })
    );
    expect(standaloneDefeat).toContain('pokegrid-standalone-defeat');
    expect(standaloneDefeat).toContain('MATRIX FAILED');
    expect(standaloneDefeat).toContain('OUT OF GUESSES');
    expect(standaloneDefeat).toContain('7/9 CELLS CLEARED • DEFEAT');
    expect(standaloneDefeat).toContain('0 PokéCoins • 0 Trainer XP');
    expect(standaloneDefeat).toContain('Clear all 9/9 cells to unlock victory rewards.');
    expect(standaloneDefeat).toContain('TRY AGAIN');
    expect(standaloneDefeat).not.toContain('+999 PokéCoins');
    expect(standaloneDefeat).not.toContain('data-grid-cell=');
    expect(standaloneDefeat).not.toContain('FRIENDS HUB');

    // Verify PokeGridPage enforces resultView early return and Win-Only submitMatchResult
    const pageSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/PokeGridPage.jsx'), 'utf8');
    expect(pageSrc).toContain("resultView === 'victory' || resultView === 'defeat'");
    expect(pageSrc).toContain('Back to Victory Summary');
    expect(pageSrc).toContain('Back to Results');
    expect(pageSrc).toContain("if (isWin && typeof submitMatchResult === 'function')");
  });
});
