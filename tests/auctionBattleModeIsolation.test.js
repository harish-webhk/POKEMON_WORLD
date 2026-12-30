import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  computePointsScoreFromRounds,
  resolveAuctionModeSessions,
} from '../src/utils/auctionBattleIsolation.js';
import AuctionBattleModeSelection from '../src/components/auction/AuctionBattleModeSelection.jsx';
import AuctionBattleStage from '../src/components/auction/AuctionBattleStage.jsx';
import AuctionClassicBattleStage from '../src/components/auction/AuctionClassicBattleStage.jsx';
import AuctionResultsStage from '../src/components/auction/AuctionResultsStage.jsx';

vi.mock('../src/hooks/useProgression.jsx', () => ({
  useProgression: () => ({
    submitMatchResult: vi.fn(),
  }),
}));

const HOST_ID = 'user-host-1';
const GUEST_ID = 'user-guest-2';

function makeOwned(id, pokemonId, name, type, speed = 90) {
  return {
    id,
    owner_id: id.startsWith('a-') ? HOST_ID : GUEST_ID,
    is_cpu: id.startsWith('cpu-'),
    pokemon_id: pokemonId,
    purchase_price: 200,
    base_battle_power: 420,
    pokemon: {
      id: pokemonId,
      species_id: pokemonId,
      display_name: name,
      primary_type: type,
      secondary_type: null,
      official_artwork_url: `https://example.com/${pokemonId}.png`,
      front_default_sprite: `https://example.com/sprite/${pokemonId}.png`,
      pokemon_stats: {
        hp: 85,
        attack: 95,
        defense: 80,
        special_attack: 100,
        special_defense: 85,
        speed,
      },
    },
  };
}

function buildAuctionFixture({
  selectedBattleMode = 'arena',
  sessionPhase = 'battle_select',
  sessionStatus = 'active',
  teamAScore = 0,
  teamBScore = 0,
  winnerPlayerId = null,
  winnerIsCpu = false,
  isCpuMatch = true,
  modeSessions = {},
  battleRounds = [],
} = {}) {
  const myTeam = [
    makeOwned('a-1', 6, 'Charizard', 'fire', 100),
    makeOwned('a-2', 9, 'Blastoise', 'water', 78),
    makeOwned('a-3', 3, 'Venusaur', 'grass', 80),
  ];
  const oppTeam = [
    makeOwned(isCpuMatch ? 'cpu-1' : 'b-1', 150, 'Mewtwo', 'psychic', 130),
    makeOwned(isCpuMatch ? 'cpu-2' : 'b-2', 149, 'Dragonite', 'dragon', 80),
    makeOwned(isCpuMatch ? 'cpu-3' : 'b-3', 94, 'Gengar', 'ghost', 110),
  ];

  return {
    room: {
      id: 'room-iso-1',
      host_id: HOST_ID,
      is_cpu_match: isCpuMatch,
      cpu_difficulty: 'normal',
      status: 'in_battle',
    },
    session: {
      id: 'session-iso-1',
      phase: sessionPhase,
      status: sessionStatus,
      selected_battle_mode: selectedBattleMode,
      team_a_score: teamAScore,
      team_b_score: teamBScore,
      winner_player_id: winnerPlayerId,
      winner_is_cpu: winnerIsCpu,
      max_pokemon_per_player: 3,
      battle_first_to: 3,
    },
    modeSessions,
    myWallet: {
      player_id: HOST_ID,
      spent_balance: 600,
      available_balance: 1400,
      pokemon_count: 3,
      player_profiles: { display_name: 'HostAsh', username: 'hostash' },
    },
    opponentWallet: {
      player_id: isCpuMatch ? null : GUEST_ID,
      is_cpu: isCpuMatch,
      spent_balance: 700,
      available_balance: 1300,
      pokemon_count: 3,
      player_profiles: isCpuMatch ? null : { display_name: 'RivalGary', username: 'gary' },
    },
    ownerships: [...myTeam, ...oppTeam],
    myTeam,
    opponentTeam: oppTeam,
    supportBonuses: {},
    battleRounds,
    currentBattleRound: battleRounds[battleRounds.length - 1] || null,
    battleSecondsLeft: 25,
    lots: [],
    requiredTeamSize: 3,
    bothTeamsFull: true,
    actionLoading: false,
    realtimeStatus: 'SUBSCRIBED',
    error: null,
    selectedBattleMode,
    selectBattleMode: vi.fn(async (m) => ({ phase: 'battle', selected_battle_mode: m })),
    completeClassicBattle: vi.fn(async () => ({ phase: 'results' })),
    commitBattleSelection: vi.fn(),
    rematch: vi.fn(),
  };
}

describe('PokéAuction 3-Mode Battle State & Result Isolation', () => {
  beforeEach(() => {
    const store = new Map();
    globalThis.window = {
      localStorage: {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
        removeItem: (k) => store.delete(k),
      },
      matchMedia: () => ({ matches: false }),
    };
  });

  it('TEST A & B: keeps Classic & Points unlocked and clean after losing Arena Battle', () => {
    const modeSessions = resolveAuctionModeSessions({
      session: {
        phase: 'results',
        status: 'completed',
        selected_battle_mode: 'arena',
        team_a_score: 0,
        team_b_score: 2,
        winner_player_id: null,
        winner_is_cpu: true,
      },
      modeSessionsMap: {
        arena: {
          battle_mode: 'arena',
          status: 'completed',
          phase: 'results',
          team_a_score: 0,
          team_b_score: 2,
          winner_side: 'B',
          winner_is_cpu: true,
        },
      },
      currentUserId: HOST_ID,
      hostId: HOST_ID,
    });

    expect(modeSessions.arena.status).toBe('completed');
    expect(modeSessions.arena.didWin).toBe(false);
    expect(modeSessions.classic).toBeNull();
    expect(modeSessions.points).toBeNull();

    const auction = buildAuctionFixture({
      selectedBattleMode: 'arena',
      sessionPhase: 'results',
      sessionStatus: 'completed',
      teamAScore: 0,
      teamBScore: 2,
      winnerIsCpu: true,
      modeSessions,
    });

    const selectionHtml = renderToStaticMarkup(
      createElement(AuctionBattleModeSelection, {
        auction,
        currentUserId: HOST_ID,
        oppDisplayName: 'PokéBot',
        activeBattleMode: 'arena',
        activeBattlePhase: 'results',
        onResumeActiveBattle: vi.fn(),
      })
    );

    // Must NOT show global Active Battle Locked on Classic or Auto Battle
    expect(selectionHtml).not.toContain('Active Battle Locked');
    expect(selectionHtml).not.toContain('POINTS BATTLE');
    expect(selectionHtml).not.toContain('Resume Active Points Battle');
    // Arena shows completed Defeat status and View Results CTA
    expect(selectionHtml).toContain('Defeat · 0–2');
    expect(selectionHtml).toContain('View ARENA BATTLE Results');
    // Header must NOT call completed Arena an "Active" resume banner
    expect(selectionHtml).not.toContain('Resume Active Arena Battle');
    // Classic & Auto Battle remain selectable!
    expect(selectionHtml).toContain('data-testid="select-battle-mode-classic"');
    expect(selectionHtml).toContain('data-testid="select-battle-mode-autobattle"');
    expect(selectionHtml).toContain('AUTO BATTLE');
    expect(selectionHtml).toContain('FAST 2.5D ANIMATED SHOWDOWN');
    expect(selectionHtml).toContain('2.5D Auto Combat');
    expect(selectionHtml).toContain('10–15s Rounds');
    expect(selectionHtml).toContain('Live Moves &amp; K.O.');
    expect(selectionHtml).not.toMatch(/data-testid="select-battle-mode-classic"[^>]*disabled=""/);
    expect(selectionHtml).not.toMatch(/data-testid="select-battle-mode-autobattle"[^>]*disabled=""/);
  });

  it('TEST A2: Classic Battle starts fresh Round 1/9 even after Arena lost globally', () => {
    const modeSessions = resolveAuctionModeSessions({
      session: {
        phase: 'results',
        status: 'completed',
        selected_battle_mode: 'arena',
        team_a_score: 0,
        team_b_score: 2,
        winner_is_cpu: true,
      },
      modeSessionsMap: {
        arena: {
          battle_mode: 'arena',
          status: 'completed',
          phase: 'results',
          team_a_score: 0,
          team_b_score: 2,
          winner_side: 'B',
          winner_is_cpu: true,
        },
        classic: {
          battle_mode: 'classic',
          status: 'active',
          phase: 'battle',
          team_a_score: 0,
          team_b_score: 0,
        },
      },
      currentUserId: HOST_ID,
      hostId: HOST_ID,
    });

    const auction = buildAuctionFixture({
      selectedBattleMode: 'classic',
      sessionPhase: 'results',
      sessionStatus: 'completed',
      teamAScore: 0,
      teamBScore: 2,
      winnerIsCpu: true,
      modeSessions,
    });

    const classicHtml = renderToStaticMarkup(
      createElement(AuctionClassicBattleStage, {
        auction,
        currentUserId: HOST_ID,
        oppDisplayName: 'PokéBot',
        onNavigate: vi.fn(),
        onBackToBattleSelect: vi.fn(),
      })
    );

    // Classic must open Round 1 of shared Classic Battle (Charizard vs Mewtwo), NOT Arena's defeat screen!
    expect(classicHtml).toContain('PokéAuction · Classic Battle');
    expect(classicHtml).toContain('VS · ROUND 1 OF 3');
    expect(classicHtml).toContain('Start Round');
    expect(classicHtml).toContain('Charizard');
    expect(classicHtml).toContain('Mewtwo');
    expect(classicHtml).not.toContain('classic-battle-results');
  });

  it('TEST B2: Points Battle starts at 0-0 and computes scores solely from Points rounds', () => {
    const round1Selecting = [
      {
        id: 'pr-1',
        round_number: 1,
        status: 'selecting',
        side_a_player_id: HOST_ID,
        side_b_player_id: null,
        side_b_is_cpu: true,
        side_a_locked: false,
        side_b_locked: false,
      },
    ];

    const modeSessions = resolveAuctionModeSessions({
      session: {
        phase: 'results',
        status: 'completed',
        selected_battle_mode: 'arena',
        team_a_score: 0,
        team_b_score: 2,
        winner_is_cpu: true,
      },
      modeSessionsMap: {
        arena: {
          battle_mode: 'arena',
          status: 'completed',
          phase: 'results',
          team_a_score: 0,
          team_b_score: 2,
          winner_side: 'B',
          winner_is_cpu: true,
        },
        points: {
          battle_mode: 'points',
          status: 'active',
          phase: 'battle',
          team_a_score: 0,
          team_b_score: 0,
        },
      },
      battleRounds: round1Selecting,
      currentUserId: HOST_ID,
      hostId: HOST_ID,
    });

    const auction = buildAuctionFixture({
      selectedBattleMode: 'points',
      sessionPhase: 'battle',
      teamAScore: 0,
      teamBScore: 2, // Stale Arena score on global session
      winnerIsCpu: true,
      modeSessions,
      battleRounds: round1Selecting,
    });

    const pointsHtml = renderToStaticMarkup(
      createElement(AuctionBattleStage, {
        auction,
        currentUserId: HOST_ID,
        oppDisplayName: 'PokéBot',
      })
    );
    expect(pointsHtml).toContain('Round 1 · First to 3');
    // Scoreboard must show 0 : 0, NOT Arena's 0 : 2!
    expect(computePointsScoreFromRounds(round1Selecting)).toEqual({ scoreA: 0, scoreB: 0 });
    expect(pointsHtml).toContain('<span class="text-amber-300">0</span> : <span class="text-rose-400">0</span>');
    expect(pointsHtml).not.toContain('>2<');

    // Completing Points Battle as a victory uses Points winner (host win), ignoring Arena defeat
    const pointsDoneModes = resolveAuctionModeSessions({
      session: { winner_is_cpu: true },
      modeSessionsMap: {
        arena: { battle_mode: 'arena', status: 'completed', phase: 'results', team_a_score: 0, team_b_score: 2, winner_side: 'B', winner_is_cpu: true },
        points: { battle_mode: 'points', status: 'completed', phase: 'results', team_a_score: 3, team_b_score: 1, winner_side: 'A', winner_player_id: HOST_ID, winner_is_cpu: false },
      },
      currentUserId: HOST_ID,
      hostId: HOST_ID,
    });
    const pointsDoneAuction = buildAuctionFixture({
      selectedBattleMode: 'points',
      winnerIsCpu: true, // Stale Arena flag
      modeSessions: pointsDoneModes,
    });
    const ptsResultsHtml = renderToStaticMarkup(
      createElement(AuctionResultsStage, {
        auction: pointsDoneAuction,
        currentUserId: HOST_ID,
        oppDisplayName: 'PokéBot',
        onNavigate: vi.fn(),
        onBackToBattleSelect: vi.fn(),
      })
    );
    expect(ptsResultsHtml).toContain('data-defeat="false"');
    expect(ptsResultsHtml).toContain('data-winner-name="HostAsh"');
    expect(ptsResultsHtml).toContain('data-celebration-key="session-iso-1:points:3-1:win"');
    expect(ptsResultsHtml).toContain('Choose Battle Mode');
  });

  it('TEST C & D: records distinct result combinations (Win/Defeat/Win) across Arena, Classic & Auto Battle and ignores legacy Points banner', () => {
    const combo1 = resolveAuctionModeSessions({
      modeSessionsMap: {
        arena: { battle_mode: 'arena', status: 'completed', phase: 'results', team_a_score: 0, team_b_score: 3, winner_side: 'B', winner_is_cpu: true },
        classic: { battle_mode: 'classic', status: 'completed', phase: 'results', team_a_score: 6, team_b_score: 3, winner_side: 'A', winner_player_id: HOST_ID },
        autobattle: { battle_mode: 'autobattle', status: 'completed', phase: 'results', team_a_score: 3, team_b_score: 1, winner_side: 'A', winner_player_id: HOST_ID },
        points: { battle_mode: 'points', status: 'active', phase: 'battle', team_a_score: 1, team_b_score: 0 },
      },
      currentUserId: HOST_ID,
      hostId: HOST_ID,
    });
    expect(combo1.arena.didWin).toBe(false);
    expect(combo1.classic.didWin).toBe(true);
    expect(combo1.autobattle.didWin).toBe(true);

    const combo2 = resolveAuctionModeSessions({
      modeSessionsMap: {
        arena: { battle_mode: 'arena', status: 'completed', phase: 'results', team_a_score: 2, team_b_score: 0, winner_side: 'A', winner_player_id: HOST_ID },
        classic: { battle_mode: 'classic', status: 'completed', phase: 'results', team_a_score: 2, team_b_score: 6, winner_side: 'B', winner_player_id: GUEST_ID },
        autobattle: { battle_mode: 'autobattle', status: 'completed', phase: 'results', team_a_score: 3, team_b_score: 2, winner_side: 'A', winner_player_id: HOST_ID },
      },
      currentUserId: HOST_ID,
      hostId: HOST_ID,
    });
    expect(combo2.arena.didWin).toBe(true);
    expect(combo2.classic.didWin).toBe(false);
    expect(combo2.autobattle.didWin).toBe(true);

    // Passing legacy activeBattleMode='points' must NEVER render the stale Resume Active Points Battle banner
    const htmlAllDone = renderToStaticMarkup(
      createElement(AuctionBattleModeSelection, {
        auction: buildAuctionFixture({ modeSessions: combo1, isCpuMatch: false }),
        currentUserId: HOST_ID,
        oppDisplayName: 'RivalGary',
        activeBattleMode: 'points',
        activeBattlePhase: 'battle',
        onResumeActiveBattle: vi.fn(),
        onLaunchAutoBattle: vi.fn(),
      })
    );
    expect(htmlAllDone).toContain('Defeat · 0–3');
    expect(htmlAllDone).toContain('Victory · 6–3');
    expect(htmlAllDone).toContain('Victory · 3–1');
    expect(htmlAllDone).toContain('View AUTO BATTLE Results');
    expect(htmlAllDone).not.toContain('Resume Active Points Battle');
    expect(htmlAllDone).not.toContain('POINTS BATTLE');
  });

  it('TEST E & F: verifies Migration 030 isolates RPCs and preserves Arena/Classic/Points independently', () => {
    const sql = fs.readFileSync(
      path.resolve('supabase/migrations/030_isolate_auction_battle_modes.sql'),
      'utf8'
    );
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.auction_battle_mode_sessions');
    expect(sql).toContain("'mode_sessions', v_mode_sessions");
    expect(sql).toContain('ON CONFLICT (auction_session_id, battle_mode) DO UPDATE');
    expect(sql).toContain('public.select_auction_battle_mode(UUID, TEXT)');
    expect(sql).toContain('public.complete_auction_classic_battle(UUID, JSONB)');
    expect(sql).toContain('GRANT SELECT ON public.auction_battle_mode_sessions TO authenticated');
    expect(sql).toContain("pg_publication WHERE pubname = 'supabase_realtime'");
    expect(sql).toContain("COALESCE(bm.winner_side = 'B' AND bm.team_b_is_cpu, FALSE)");
    expect(sql).not.toContain("(bm.winner_side = 'B' AND COALESCE(bm.team_b_is_cpu, FALSE))");
    expect(sql).not.toContain("(NEW.winner_side = 'B' AND COALESCE(NEW.team_b_is_cpu, FALSE))");

    const arenaStageSrc = fs.readFileSync(
      path.resolve('src/components/auction/AuctionArenaBattleStage.jsx'),
      'utf8'
    );
    expect(arenaStageSrc).not.toContain("auction.session?.phase === 'results'");
  });
});
