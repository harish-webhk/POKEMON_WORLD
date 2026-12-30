import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import DraftArenaView from '../src/components/draft/DraftArenaView.jsx';
import { forfeitDraftMatch } from '../src/services/draftService.js';
import {
  buildDefaultLocalPlayers,
  buildLocalCpuPlayers,
  createLocalDraftSession,
  forfeitLocalDraftSession,
} from '../src/utils/localDraftEngine.js';

vi.mock('../src/hooks/useNavigationHistory.jsx', () => ({
  NavigationHistoryContext: null,
  useNavigationHistory: () => null,
}));

describe('PokéDraft Give Up / Forfeit System', () => {
  it('defines server-authoritative, idempotent forfeit_draft_match RPC in Migration 033', () => {
    const sql = readFileSync(
      resolve('supabase/migrations/033_pokedraft_forfeit_system.sql'),
      'utf8'
    );
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.forfeit_draft_match');
    expect(sql).toContain("completion_reason IN ('normal', 'forfeit')");
    expect(sql).toContain("IF v_session.status <> 'active' THEN");
    expect(sql).toContain('forfeited_by_player_id = v_uid');
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.forfeit_draft_match(UUID) TO authenticated');
    expect(typeof forfeitDraftMatch).toBe('function');
  });

  it('handles 2-player local forfeit idempotently and declares remaining opponent winner', () => {
    const players = buildDefaultLocalPlayers(2);
    const session = createLocalDraftSession({
      players,
      teamSize: 3,
      vsCpu: false,
      shuffledPoolIds: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    });

    const forfeited = forfeitLocalDraftSession(session, players[0].id);
    expect(forfeited.phase).toBe('forfeited');
    expect(forfeited.completionReason).toBe('forfeit');
    expect(forfeited.forfeitedByPlayerId).toBe(players[0].id);
    expect(forfeited.winnerPlayerId).toBe(players[1].id);
    expect(forfeited.activePlayerId).toBeNull();

    // Duplicate forfeit call is idempotent
    const duplicate = forfeitLocalDraftSession(forfeited, players[1].id);
    expect(duplicate).toEqual(forfeited);
  });

  it('continues 3P/4P local draft when one player forfeits with >=2 remaining, then ends when 1 remains', () => {
    const players = buildDefaultLocalPlayers(3);
    const session = createLocalDraftSession({
      players,
      teamSize: 3,
      vsCpu: false,
      shuffledPoolIds: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    });

    const afterFirst = forfeitLocalDraftSession(session, players[0].id);
    expect(afterFirst.phase).toBe('drafting');
    expect(afterFirst.players[0].surrendered).toBe(true);
    expect(afterFirst.activePlayerId).not.toBe(players[0].id);

    const afterSecond = forfeitLocalDraftSession(afterFirst, players[1].id);
    expect(afterSecond.phase).toBe('forfeited');
    expect(afterSecond.winnerPlayerId).toBe(players[2].id);
  });

  it('handles CPU local draft forfeit cleanly', () => {
    const players = buildLocalCpuPlayers('Ash', 'normal');
    const session = createLocalDraftSession({
      players,
      teamSize: 3,
      vsCpu: true,
      shuffledPoolIds: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    });

    const forfeited = forfeitLocalDraftSession(session, players[0].id);
    expect(forfeited.phase).toBe('forfeited');
    expect(forfeited.winnerPlayerId).toBe(players[1].id);
    expect(forfeited.winnerName).toContain('PokéBot');
  });

  it('renders Give Up button when active and distinct Victory/Forfeit result screens when forfeited', () => {
    const participants = [
      {
        id: 'p1',
        member: { player_profiles: { display_name: 'Red' } },
        roleLabel: 'Host',
        accent: 'blue',
        slotsMap: new Map(),
        isActiveTurn: true,
        isSelf: true,
        passesUsed: 0,
      },
      {
        id: 'p2',
        member: { player_profiles: { display_name: 'Blue' } },
        roleLabel: 'Guest',
        accent: 'red',
        slotsMap: new Map(),
        isActiveTurn: false,
        isSelf: false,
        passesUsed: 0,
      },
    ];

    const activeHtml = renderToStaticMarkup(
      createElement(DraftArenaView, {
        mode: 'online',
        participants,
        draftSession: { status: 'active', current_turn_number: 1, team_size: 6 },
        onGiveUp: () => {},
        onExit: () => {},
      })
    );
    expect(activeHtml).toContain('data-testid="draft-give-up-btn"');
    expect(activeHtml).toContain('Give Up');

    const winnerHtml = renderToStaticMarkup(
      createElement(DraftArenaView, {
        mode: 'online',
        participants,
        draftSession: {
          status: 'completed',
          completion_reason: 'forfeit',
          forfeited_by_player_id: 'p2',
          winner_player_id: 'p1',
          winner_side: 'A',
          team_size: 6,
        },
        onReturnToLobby: () => {},
        onViewMatchDetails: () => {},
        onExit: () => {},
      })
    );
    expect(winnerHtml).toContain('Victory by Forfeit');
    expect(winnerHtml).toContain('Winner: Red');
    expect(winnerHtml).toContain('Your opponent has given up the match.');
    expect(winnerHtml).toContain('Return to Lobby');
    expect(winnerHtml).toContain('View Match Details');

    const forfeiterHtml = renderToStaticMarkup(
      createElement(DraftArenaView, {
        mode: 'online',
        participants,
        draftSession: {
          status: 'completed',
          completion_reason: 'forfeit',
          forfeited_by_player_id: 'p1',
          winner_player_id: 'p2',
          winner_side: 'B',
          team_size: 6,
        },
        onReturnToLobby: () => {},
        onExit: () => {},
      })
    );
    expect(forfeiterHtml).toContain('You Forfeited');
    expect(forfeiterHtml).toContain('You gave up this match.');
    expect(forfeiterHtml).toContain('Return to Lobby');
  });

  it('renders frosted-glass Draft Complete experience modal with live squad CP matchup and Arena/Classic portals', () => {
    const mySlots = new Map([
      [
        1,
        {
          slot_number: 1,
          pokemon_id: 6,
          pokemon: {
            id: 6,
            display_name: 'Charizard',
            official_artwork_url: 'https://example.com/6.png',
            pokemon_stats: { hp: 78, attack: 84, defense: 78, special_attack: 109, special_defense: 85, speed: 100 },
          },
        },
      ],
      [
        2,
        {
          slot_number: 2,
          pokemon_id: 94,
          pokemon: {
            id: 94,
            display_name: 'Gengar',
            official_artwork_url: 'https://example.com/94.png',
            pokemon_stats: { hp: 60, attack: 65, defense: 60, special_attack: 130, special_defense: 75, speed: 110 },
          },
        },
      ],
    ]);
    const oppSlots = new Map([
      [
        1,
        {
          slot_number: 1,
          pokemon_id: 9,
          pokemon: {
            id: 9,
            display_name: 'Blastoise',
            official_artwork_url: 'https://example.com/9.png',
            pokemon_stats: { hp: 79, attack: 83, defense: 100, special_attack: 85, special_defense: 105, speed: 78 },
          },
        },
      ],
    ]);

    const html = renderToStaticMarkup(
      createElement(DraftArenaView, {
        mode: 'online',
        teamSize: 6,
        canStartBattle: true,
        initialWatchModalOpen: true,
        participants: [
          {
            id: 'p1',
            member: { player_id: 'p1', player_profiles: { display_name: 'Ash' } },
            roleLabel: 'Host',
            accent: 'blue',
            slotsMap: mySlots,
            isActiveTurn: false,
            isSelf: true,
          },
          {
            id: 'p2',
            member: { player_id: 'p2', player_profiles: { display_name: 'Gary' } },
            roleLabel: 'Guest',
            accent: 'red',
            slotsMap: oppSlots,
            isActiveTurn: false,
            isSelf: false,
          },
        ],
        draftSession: { status: 'completed', team_size: 6, battle_started: true },
        onExit: () => {},
      })
    );

    expect(html).toContain('data-testid="draft-experience-modal"');
    expect(html).toContain('DRAFT COMPLETE • CHOOSE EXPERIENCE');
    expect(html).toContain('HOW DO YOU WANT TO WATCH?');
    expect(html).toContain('YOUR SQUAD');
    expect(html).toContain('OPPONENT SQUAD');
    expect(html).toContain('TOTAL CP');
    expect(html).toContain('RECOMMENDED • FULL TACTICAL');
    expect(html).toContain('FAST &amp; ANALYTICAL');
    expect(html).toContain('/images/draft-arena-portal.jpg');
    expect(html).toContain('/images/draft-classic-portal.jpg');
    expect(html).toContain('WATCH IN THE ARENA');
    expect(html).toContain('CLASSIC BATTLE SIM');
    expect(html).toContain('ENTER 6v6 ARENA ▶');
    expect(html).toContain('OPEN CLASSIC SIM ▶');
    expect(html).toContain('My Pokémon Collection');
    expect(html).toContain('Trainer XP (+250 XP)');
  });
});
