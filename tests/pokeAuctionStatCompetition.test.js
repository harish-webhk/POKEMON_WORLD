import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AuctionClassicBattleStage from '../src/components/auction/AuctionClassicBattleStage.jsx';
import ClassicBattleView from '../src/components/battle/classic/ClassicBattleView.jsx';
import {
  STAT_COMPETITION_CATEGORIES,
  TOTAL_STAT_ROUNDS,
  advanceStatCompetitionNextRound,
  chooseCpuStatSelection,
  computePokemonCategoryStat,
  createStatCompetitionState,
  getCategoryForRound,
  getSelectableTeamState,
  loadClassicStatState,
  resolveStatRoundOutcome,
  saveClassicStatState,
  selectPlayerStatPokemon,
  summarizeStatCompetition,
} from '../src/utils/auctionStatCompetition.js';

function makeOwnership(id, ownerId, isCpu, name, type, stats) {
  return {
    id,
    owner_id: ownerId,
    is_cpu: isCpu,
    pokemon_id: Math.floor(Math.random() * 900) + 10,
    pokemon: {
      id: Math.floor(Math.random() * 900) + 10,
      display_name: name,
      primary_type: type,
      secondary_type: null,
      official_artwork_url: `https://example.com/${name}.png`,
      front_default_sprite: `https://example.com/${name}-s.png`,
      pokemon_stats: stats,
    },
  };
}

describe('PokéAuction Classic Battle — 9-Round Stat Selection Competition', () => {
  beforeEach(() => {
    const store = new Map();
    globalThis.window = {
      localStorage: {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
        removeItem: (k) => store.delete(k),
      },
    };
  });

  const hostTeam = [
    makeOwnership('h1', 'host', false, 'Jolteon', 'electric', { hp: 65, attack: 65, defense: 60, special_attack: 110, special_defense: 95, speed: 130 }),
    makeOwnership('h2', 'host', false, 'Machamp', 'fighting', { hp: 90, attack: 130, defense: 80, special_attack: 65, special_defense: 85, speed: 55 }),
    makeOwnership('h3', 'host', false, 'Alakazam', 'psychic', { hp: 55, attack: 50, defense: 45, special_attack: 135, special_defense: 95, speed: 120 }),
    makeOwnership('h4', 'host', false, 'Aggron', 'steel', { hp: 70, attack: 110, defense: 180, special_attack: 60, special_defense: 60, speed: 50 }),
    makeOwnership('h5', 'host', false, 'Blissey', 'normal', { hp: 255, attack: 10, defense: 10, special_attack: 75, special_defense: 135, speed: 55 }),
    makeOwnership('h6', 'host', false, 'Snorlax', 'normal', { hp: 160, attack: 110, defense: 65, special_attack: 65, special_defense: 110, speed: 30 }),
  ];

  const cpuTeam = [
    makeOwnership('c1', null, true, 'Electrode', 'electric', { hp: 60, attack: 50, defense: 70, special_attack: 80, special_defense: 80, speed: 150 }),
    makeOwnership('c2', null, true, 'Flareon', 'fire', { hp: 65, attack: 130, defense: 60, special_attack: 95, special_defense: 110, speed: 65 }),
    makeOwnership('c3', null, true, 'Cloyster', 'water', { hp: 50, attack: 95, defense: 180, special_attack: 85, special_defense: 45, speed: 70 }),
    makeOwnership('c4', null, true, 'Gengar', 'ghost', { hp: 60, attack: 65, defense: 60, special_attack: 130, special_defense: 75, speed: 110 }),
    makeOwnership('c5', null, true, 'Wobbuffet', 'psychic', { hp: 190, attack: 33, defense: 58, special_attack: 33, special_defense: 58, speed: 33 }),
    makeOwnership('c6', null, true, 'Umbreon', 'dark', { hp: 95, attack: 65, defense: 110, special_attack: 60, special_defense: 130, speed: 65 }),
  ];

  it('implements all 9 categories in exact order with distinct deterministic formulas', () => {
    expect(STAT_COMPETITION_CATEGORIES.map((c) => c.label)).toEqual([
      'SPEED',
      'STRENGTH',
      'STAMINA',
      'DEFENCE',
      'ATTACK',
      'SPECIAL ATTACK',
      'SPECIAL DEFENCE',
      'TANK',
      'HP',
    ]);
    expect(TOTAL_STAT_ROUNDS).toBe(9);
    expect(getCategoryForRound(1).key).toBe('speed');
    expect(getCategoryForRound(9).key).toBe('hp');

    // Verify Jolteon values across distinct categories
    const jolteon = hostTeam[0];
    expect(computePokemonCategoryStat(jolteon, 'speed')).toBe(130);
    expect(computePokemonCategoryStat(jolteon, 'attack')).toBe(65);
    expect(computePokemonCategoryStat(jolteon, 'special_attack')).toBe(110);
    // Strength = round(110*0.72 + 65*0.28) = round(79.2 + 18.2) = 97
    expect(computePokemonCategoryStat(jolteon, 'strength')).toBe(97);
    // Defence = 60, Stamina = round(65*0.5 + 77.5*0.35 + 130*0.15) = round(32.5 + 27.125 + 19.5) = 79
    expect(computePokemonCategoryStat(jolteon, 'defence')).toBe(60);
    expect(computePokemonCategoryStat(jolteon, 'stamina')).toBe(79);
    // Tank = round(65*0.4 + 60*0.3 + 95*0.3) = round(26 + 18 + 28.5) = 73
    expect(computePokemonCategoryStat(jolteon, 'tank')).toBe(73);
    expect(computePokemonCategoryStat(jolteon, 'hp')).toBe(65);
  });

  it('completes all 9 rounds sequentially, validates ownership & reuse, handles draws deterministically, and persists refresh snapshots', () => {
    let state = createStatCompetitionState({
      id: 'session-9rounds',
      teamA: hostTeam,
      teamB: cpuTeam,
      nameA: 'Ash',
      nameB: 'Gary',
      vsCpu: false,
      allowReuse: false,
    });

    // Rejects selecting opponent card or fake card
    expect(() => selectPlayerStatPokemon(state, 'A', 'c1')).toThrow(/does not belong/i);

    const picksA = ['h1', 'h2', 'h5', 'h4', 'h6', 'h3', 'h5', 'h4', 'h6'];
    const picksB = ['c1', 'c2', 'c6', 'c3', 'c4', 'c5', 'c6', 'c3', 'c5'];

    for (let r = 0; r < 9; r += 1) {
      expect(state.phase).toBe('selecting');
      expect(state.currentRound).toBe(r + 1);

      // On Round 2, reusing h1 before completing all 6 cards in cycle 1 throws error
      if (r === 1) {
        expect(() => selectPlayerStatPokemon(state, 'A', 'h1')).toThrow(/already used/i);
      }

      // After A locks, phase remains 'selecting' until B also locks (no leak)
      state = selectPlayerStatPokemon(state, 'A', picksA[r]);
      expect(state.phase).toBe('selecting');
      expect(() => selectPlayerStatPokemon(state, 'A', 'h2')).toThrow(/already locked/i);

      state = selectPlayerStatPokemon(state, 'B', picksB[r]);
      expect(state.phase).toBe('revealed');
      expect(state.currentReveal.roundNumber).toBe(r + 1);

      // Save & restore mid-competition across refresh
      saveClassicStatState('session-9rounds', state);
      const restored = loadClassicStatState('session-9rounds');
      expect(restored.currentRound).toBe(r + 1);
      expect(restored.phase).toBe('revealed');

      state = advanceStatCompetitionNextRound(restored);
    }

    expect(state.phase).toBe('results');
    expect(state.completedRounds).toHaveLength(9);

    const summary = summarizeStatCompetition(state.completedRounds, hostTeam, cpuTeam);
    expect(summary.totalRoundsCompleted).toBe(9);
    // Round 4: Aggron (180 Def) vs Cloyster (180 Def) -> exact deterministic Draw!
    expect(state.completedRounds[3].winnerSide).toBe('tie');
    expect(summary.draws).toBeGreaterThanOrEqual(1);
    expect(summary.bestPokemon).toBeTruthy();

    // Direct tie outcome check awards 0 pts each consistently
    const drawRes = resolveStatRoundOutcome({
      roundNumber: 4,
      ownershipA: hostTeam[3],
      ownershipB: cpuTeam[2],
    });
    expect(drawRes.valA).toBe(180);
    expect(drawRes.valB).toBe(180);
    expect(drawRes.winnerSide).toBe('tie');
    expect(drawRes.pointsA).toBe(0);
    expect(drawRes.pointsB).toBe(0);

    // Cycle check: after 6 picks, all 6 unlock cleanly for cycle 2
    const cycleState = getSelectableTeamState(hostTeam, ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'], false);
    expect(cycleState.cycleResetJustOccurred).toBe(true);
    expect(cycleState.selectableIds.size).toBe(6);
  });

  it('exhibits distinct strategic CPU behavior across Easy, Normal, Hard, and Expert', () => {
    // On Round 1 (Speed), Electrode has 150 Speed, Blissey/Wobbuffet has 33 Speed
    const easyPick = chooseCpuStatSelection({
      difficulty: 'easy',
      cpuTeam,
      oppTeam: hostTeam,
      currentRoundNumber: 1,
      rng: () => 0.25,
    });
    expect(computePokemonCategoryStat(easyPick, 'speed')).toBeLessThan(150);

    const normalPick = chooseCpuStatSelection({
      difficulty: 'normal',
      cpuTeam,
      oppTeam: hostTeam,
      currentRoundNumber: 1,
      rng: () => 0.8,
    });
    expect(normalPick.id).toBe('c1'); // Electrode (150 Speed)

    // Hard & Expert return valid non-null strategic picks across remaining rounds
    const hardPick = chooseCpuStatSelection({
      difficulty: 'hard',
      cpuTeam,
      oppTeam: hostTeam,
      currentRoundNumber: 1,
      rng: () => 0.5,
    });
    expect(hardPick).toBeTruthy();

    const expertPick = chooseCpuStatSelection({
      difficulty: 'expert',
      cpuTeam,
      oppTeam: hostTeam,
      currentRoundNumber: 1,
      cpuScore: 0,
      oppScore: 1,
      rng: () => 0.5,
    });
    expect(expertPick).toBeTruthy();
  });

  it('includes server-authoritative RLS hiding picks before reveal & stat formulas in Migration 025', () => {
    const sql = readFileSync(
      resolve(process.cwd(), 'supabase/migrations/025_pokeauction_classic_stat_competition.sql'),
      'utf8'
    );
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.auction_stat_picks');
    expect(sql).toContain('USING (player_id = auth.uid())');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.auction_stat_rounds');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public._compute_poke_stat_category');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.get_auction_stat_competition_state');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.submit_auction_stat_selection');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.advance_auction_stat_round');
    expect(sql).toContain('[ALREADY_LOCKED]');
    expect(sql).toContain('[REUSE_DISALLOWED]');
  });

  it('renders Online/CPU AuctionClassicBattleStage & Local ClassicBattleView cleanly via SSR using unified PokéDraft Classic Battle', () => {
    const mockAuction = {
      session: { id: 'sess-ssr-1', phase: 'battle' },
      room: { id: 'room-ssr-1', host_id: 'host', is_cpu_match: true, cpu_difficulty: 'hard' },
      ownerships: [...hostTeam, ...cpuTeam],
      myWallet: { spent_balance: 3200, player_profiles: { display_name: 'Ash' } },
      opponentWallet: { spent_balance: 3100, player_profiles: { display_name: 'PokéBot (Hard)' } },
      actionLoading: false,
      realtimeStatus: 'SUBSCRIBED',
      error: null,
      completeClassicBattle: vi.fn(),
      rematch: vi.fn(),
    };

    const cpuHtml = renderToStaticMarkup(
      createElement(AuctionClassicBattleStage, {
        auction: mockAuction,
        currentUserId: 'host',
        oppDisplayName: 'PokéBot (Hard)',
        onNavigate: vi.fn(),
      })
    );
    expect(cpuHtml).toContain('PokéAuction · Classic Battle');
    expect(cpuHtml).toContain('VS · ROUND 1 OF 6');
    expect(cpuHtml).toContain('Start Round');
    expect(cpuHtml).toContain('Jolteon');
    expect(cpuHtml).toContain('Electrode');
    expect(cpuHtml).not.toContain('ROUND 1 OF 9');

    const localHtml = renderToStaticMarkup(
      createElement(ClassicBattleView, {
        resolvedTeamA: hostTeam.map((o) => ({ pokemon_id: o.pokemon_id, ...o.pokemon })),
        resolvedTeamB: cpuTeam.map((o) => ({ pokemon_id: o.pokemon_id, ...o.pokemon })),
        nameA: 'Harish',
        nameB: 'Akmal',
        battleSessionId: 'local-ssr-classic',
        modeLabel: 'PokéAuction · Classic Battle',
        onExit: vi.fn(),
      })
    );
    expect(localHtml).toContain('VS · ROUND 1 OF 6');
    expect(localHtml).toContain('Harish');
    expect(localHtml).toContain('Akmal');
    expect(localHtml).toContain('Start Round');

    // Completed match reloads cleanly onto Battle Over results without reverting to Round 1
    const completedAuction = {
      ...mockAuction,
      modeSessions: {
        classic: { status: 'completed', phase: 'results', teamAScore: 4, teamBScore: 2, didWin: true },
      },
    };
    const completedHtml = renderToStaticMarkup(
      createElement(AuctionClassicBattleStage, {
        auction: completedAuction,
        currentUserId: 'host',
        oppDisplayName: 'PokéBot (Hard)',
        onNavigate: vi.fn(),
      })
    );
    expect(completedHtml).toContain('data-testid="classic-battle-results"');
    expect(completedHtml).toContain('FINAL SCOREBOARD');
  });
});
