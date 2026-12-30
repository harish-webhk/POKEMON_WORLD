import fs from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  BATTLE_LIFECYCLE,
  CPU_DIFFICULTY_PROFILES,
  POKEGRID_BATTLE_MODES,
  POKEGRID_PROGRESSION_ORDER,
  advanceCpuRoundStep,
  buildBattleMatchSummary,
  buildBattleRoundPuzzles,
  computeCellBattlePoints,
  createCpuRoundState,
  getNextProgressionMode,
  loadBattleProgressionState,
  resetBattleProgressionTrack,
  resolveRemainingCpuRound,
  saveBattleProgressionAfterMatch,
  summarizeSingleRound,
} from '../src/pokegrid/pokegridBattleEngine.js';
import { FALLBACK_GRID_POKEMON, normalizeGridPokemon } from '../src/pokegrid/pokegridEngine.js';
import PokeGridModeSelection from '../src/components/pokegrid/PokeGridModeSelection.jsx';
import PokeGridOnlineLobby from '../src/components/pokegrid/PokeGridOnlineLobby.jsx';
import PokeGridPostMatchScreen from '../src/components/pokegrid/PokeGridPostMatchScreen.jsx';

vi.mock('../src/services/supabaseClient.js', () => ({
  isSupabaseConfigured: () => false,
  supabase: null,
}));

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

const CATALOG = FALLBACK_GRID_POKEMON.map(normalizeGridPokemon);

describe('PokéGrid Battle Progression, Post-Match Results, CPU AI & Online Rooms', () => {
  it('progresses deterministically from Normal Battle -> Long Battle -> Progression Complete without repeating Normal Battle', () => {
    expect(POKEGRID_PROGRESSION_ORDER).toEqual(['normal_battle', 'long_battle']);
    expect(getNextProgressionMode('normal_battle')).toBe('long_battle');
    expect(getNextProgressionMode('long_battle')).toBeNull();

    expect(POKEGRID_BATTLE_MODES.normal_battle.roundsCount).toBe(1);
    expect(POKEGRID_BATTLE_MODES.normal_battle.totalCells).toBe(9);
    expect(POKEGRID_BATTLE_MODES.long_battle.roundsCount).toBe(3);
    expect(POKEGRID_BATTLE_MODES.long_battle.totalCells).toBe(27);

    // Build real deterministic round puzzles for both modes
    const normalPuzzles = buildBattleRoundPuzzles({
      modeId: 'normal_battle',
      baseSeed: 'test-normal-1',
      pokemonPool: CATALOG,
    });
    const longPuzzles = buildBattleRoundPuzzles({
      modeId: 'long_battle',
      baseSeed: 'test-long-1',
      pokemonPool: CATALOG,
    });
    expect(normalPuzzles).toHaveLength(1);
    expect(longPuzzles).toHaveLength(3);
    expect(new Set(longPuzzles.map((p) => p.seed)).size).toBe(3);
  });

  it('prevents refresh repeats and duplicate reward grants after completing Normal Battle and Long Battle', () => {
    const storage = createMemoryStorage();

    // 1. Complete Normal Battle (Victory: 7/9 solved)
    const normalRound = summarizeSingleRound({
      roundIndex: 0,
      difficulty: 'tactical',
      cells: Array.from({ length: 9 }, (_, i) =>
        i < 7 ? { pokemon: CATALOG[i], rarityPct: 12 } : null
      ),
      guessesUsed: 9,
      puzzleSeed: 'normal-r1',
    });
    const normalSummary = buildBattleMatchSummary({
      matchId: 'match-normal-001',
      modeId: 'normal_battle',
      opponentType: 'solo',
      rounds: [normalRound],
    });
    expect(normalSummary.outcome).toBe('victory');
    expect(normalSummary.correctAnswers).toBe(7);
    expect(normalSummary.incorrectAnswers).toBe(2);
    expect(normalSummary.accuracyPct).toBe(78);
    expect(normalSummary.nextProgressionModeId).toBe('long_battle');
    expect(normalSummary.progressionCompleted).toBe(false);

    const firstSave = saveBattleProgressionAfterMatch(normalSummary, storage);
    expect(firstSave.alreadyAwarded).toBe(false);
    expect(firstSave.state.nextModeId).toBe('long_battle');

    // Duplicate submission guard for same matchId
    const dupSave = saveBattleProgressionAfterMatch(normalSummary, storage);
    expect(dupSave.alreadyAwarded).toBe(true);

    // Simulate page refresh: reload from storage -> MUST still point to long_battle (not normal_battle)
    const afterRefresh = loadBattleProgressionState(storage);
    expect(afterRefresh.completedModes).toContain('normal_battle');
    expect(afterRefresh.nextModeId).toBe('long_battle');

    // 2. Complete Long Battle (Defeat scenario tested too: 6/27 solved)
    const defeatLongSummary = buildBattleMatchSummary({
      matchId: 'match-long-002',
      modeId: 'long_battle',
      opponentType: 'solo',
      rounds: [
        { roundIndex: 0, difficulty: 'casual', correctAnswers: 2, incorrectAnswers: 7, totalAttempts: 9, accuracyPct: 22, rarityScore: 720, score: 240 },
        { roundIndex: 1, difficulty: 'tactical', correctAnswers: 2, incorrectAnswers: 7, totalAttempts: 9, accuracyPct: 22, rarityScore: 720, score: 250 },
        { roundIndex: 2, difficulty: 'master', correctAnswers: 2, incorrectAnswers: 7, totalAttempts: 9, accuracyPct: 22, rarityScore: 720, score: 260 },
      ],
    });
    expect(defeatLongSummary.outcome).toBe('defeat');
    expect(defeatLongSummary.nextProgressionModeId).toBeNull();
    expect(defeatLongSummary.progressionCompleted).toBe(true);

    const longSave = saveBattleProgressionAfterMatch(defeatLongSummary, storage);
    expect(longSave.state.nextModeId).toBeNull();

    // Resetting track restores Normal Battle cleanly
    const reset = resetBattleProgressionTrack(storage);
    expect(reset.nextModeId).toBe('normal_battle');
  });

  it('runs a real rules-driven CPU AI solver using the same validation and scoring formula', () => {
    const [puzzle] = buildBattleRoundPuzzles({
      modeId: 'normal_battle',
      baseSeed: 'cpu-real-seed',
      pokemonPool: CATALOG,
    });

    const cpuInit = createCpuRoundState({
      puzzle,
      catalog: CATALOG,
      difficulty: 'hard',
      seed: 'cpu-real-seed',
    });
    expect(cpuInit.finished).toBe(false);
    expect(cpuInit.score).toBe(0);

    const step1 = advanceCpuRoundStep(cpuInit, puzzle, CATALOG);
    expect(step1.guessesUsed).toBe(1);
    expect(step1.lastAction).not.toBeNull();

    const finishedCpu = resolveRemainingCpuRound(step1, puzzle, CATALOG);
    expect(finishedCpu.finished).toBe(true);
    expect(finishedCpu.guessesUsed).toBe(9);
    expect(finishedCpu.correctAnswers + finishedCpu.incorrectAnswers).toBe(9);

    // Verify CPU score matches exact sum of computeCellBattlePoints for solved cells
    const recomputedScore = finishedCpu.cells
      .filter((c) => Boolean(c?.pokemon))
      .reduce((sum, c) => sum + computeCellBattlePoints(c.rarityPct), 0);
    expect(finishedCpu.score).toBe(recomputedScore);

    // Verify CPU Victory & Defeat comparisons work properly
    const playerRound = summarizeSingleRound({
      roundIndex: 0,
      difficulty: 'tactical',
      cells: Array.from({ length: 9 }, (_, i) => ({ pokemon: CATALOG[i], rarityPct: 3 })),
      guessesUsed: 9,
      puzzleSeed: puzzle.seed,
    });
    const cpuWinCheck = buildBattleMatchSummary({
      matchId: 'cpu-vs-1',
      modeId: 'normal_battle',
      opponentType: 'cpu',
      cpuDifficulty: 'hard',
      rounds: [playerRound],
      opponentSummary: {
        name: CPU_DIFFICULTY_PROFILES.hard.trainerName,
        finalScore: finishedCpu.score,
        correctAnswers: finishedCpu.correctAnswers,
      },
    });
    expect(cpuWinCheck.outcome).toBe('victory');
    // CPU match does not mutate solo progression nextModeId
    expect(cpuWinCheck.nextProgressionModeId).toBeNull();
  });

  it('renders Mode Selection, Post-Match Action Screen (all 4 actions), and Online Lobby cleanly via SSR', () => {
    expect(Object.values(BATTLE_LIFECYCLE)).toEqual(
      expect.arrayContaining([
        'mode_selection',
        'match_initialization',
        'round_in_progress',
        'round_completed',
        'match_completed',
        'results',
        'next_round',
        'cpu_matchmaking',
        'online_matchmaking',
        'online_waiting',
        'match_cancelled',
      ])
    );

    const modeSelHtml = renderToStaticMarkup(
      createElement(PokeGridModeSelection, {
        progression: { completedModes: ['normal_battle'], nextModeId: 'long_battle' },
      })
    );
    expect(modeSelHtml).toContain('NORMAL BATTLE');
    expect(modeSelHtml).toContain('LONG BATTLE');
    expect(modeSelHtml).toContain('1 Round');
    expect(modeSelHtml).toContain('3 Rounds');
    expect(modeSelHtml).toContain('Play with CPU');
    expect(modeSelHtml).toContain('Play Online');

    const resultsSummary = buildBattleMatchSummary({
      matchId: 'ssr-res-1',
      modeId: 'normal_battle',
      opponentType: 'solo',
      rounds: [
        {
          roundIndex: 0,
          difficulty: 'tactical',
          correctAnswers: 8,
          incorrectAnswers: 1,
          totalAttempts: 9,
          accuracyPct: 89,
          rarityScore: 220,
          score: 1080,
        },
      ],
    });
    const resultsHtml = renderToStaticMarkup(
      createElement(PokeGridPostMatchScreen, { summary: resultsSummary })
    );
    expect(resultsHtml).toContain('MATCH COMPLETED');
    expect(resultsHtml).toContain('VICTORY');
    expect(resultsHtml).toContain('Play Next Round');
    expect(resultsHtml).toContain('Advance to Long Battle');
    expect(resultsHtml).toContain('Play with CPU');
    expect(resultsHtml).toContain('Play Online');
    expect(resultsHtml).toContain('Back to PokéGrid');

    const lobbyHtml = renderToStaticMarkup(
      createElement(PokeGridOnlineLobby, {
        isRegistered: true,
        userId: 'u-1',
        roomSnapshot: {
          room: { id: 'r-1', invite_code: 'GRID-7X9K', host_id: 'u-1', mode_id: 'long_battle', round_count: 3, status: 'waiting' },
          players: [{ user_id: 'u-1', display_name: 'HostAsh', is_host: true }],
        },
      })
    );
    expect(lobbyHtml).toContain('GRID-7X9K');
    expect(lobbyHtml).toContain('Waiting for opponent to join...');
    expect(lobbyHtml).toContain('Cancel &amp; Return');
  });

  it('ships valid sequential Migration 041 with RLS and REVOKE FROM PUBLIC syntax', () => {
    const sqlPath = path.resolve(
      process.cwd(),
      'supabase/migrations/041_pokegrid_battle_modes.sql'
    );
    expect(fs.existsSync(sqlPath)).toBe(true);
    const sql = fs.readFileSync(sqlPath, 'utf8');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.pokegrid_rooms');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.pokegrid_room_players');
    expect(sql).toContain('create_pokegrid_room');
    expect(sql).toContain('join_pokegrid_room');
    expect(sql).toContain('start_pokegrid_room');
    expect(sql).toContain('submit_pokegrid_room_progress');
    expect(sql).toContain('cancel_pokegrid_room');
    expect(sql).toContain('ENABLE ROW LEVEL SECURITY');
    expect(sql).toContain('FROM PUBLIC');
    expect(sql).not.toMatch(/REVOKE\s+ALL\s+ON\s+FUNCTION[^\n]*\bTO\s+PUBLIC/i);
  });
});
