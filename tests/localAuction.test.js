import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createInteractiveBattleState,
  selectInteractiveLead,
  simulateBattle,
  submitInteractiveAction,
} from '../src/battle/battleEngine.js';
import LocalAuctionSetupPanel from '../src/components/auction/LocalAuctionSetupPanel.jsx';
import {
  LOCAL_AUCTION_STORAGE_KEY,
  advanceAfterLocalLotResult,
  buildDefaultLocalAuctionPlayers,
  clearLocalAuctionState,
  confirmLocalAuctionHandoff,
  createLocalAuctionSession,
  createRematchLocalAuctionSession,
  getLocalAuctionBattleReadiness,
  handleLocalBidderTimeout,
  loadLocalAuctionState,
  saveLocalAuctionState,
  settleCurrentLocalAuctionLot,
  submitLocalAuctionBid,
  validateLocalAuctionBid,
  validateLocalAuctionSettings,
} from '../src/utils/localAuctionEngine.js';
import { LOCAL_DRAFT_STORAGE_KEY } from '../src/utils/localDraftEngine.js';
import { buildPathForRoute, parseHashRoute } from '../src/utils/routing.js';
import { buildTypeMatrix } from '../src/utils/typeEffectiveness.js';

function makePoke(id, name, primaryType = 'fire', stats = {}) {
  return {
    id,
    species_id: id,
    name: name.toLowerCase(),
    display_name: name,
    primary_type: primaryType,
    secondary_type: null,
    official_artwork_url: `https://example.com/${id}.png`,
    front_default_sprite: `https://example.com/${id}-s.png`,
    pokemon_stats: {
      hp: stats.hp ?? 90,
      attack: stats.attack ?? 100,
      defense: stats.defense ?? 85,
      special_attack: stats.special_attack ?? 105,
      special_defense: stats.special_defense ?? 85,
      speed: stats.speed ?? 100,
    },
    pokemon_abilities: [{ is_hidden: false, slot: 1, abilities: { name: 'blaze', display_name: 'Blaze' } }],
    pokemon_moves: [
      {
        move_id: 1,
        moves: {
          id: 53,
          name: 'flamethrower',
          display_name: 'Flamethrower',
          type_name: primaryType,
          damage_class: 'special',
          power: 90,
          accuracy: 100,
          pp: 15,
          priority: 0,
        },
      },
    ],
  };
}

const MATRIX = buildTypeMatrix([
  { attacking_type: 'fire', defending_type: 'grass', multiplier: 2 },
  { attacking_type: 'water', defending_type: 'fire', multiplier: 2 },
  { attacking_type: 'electric', defending_type: 'water', multiplier: 2 },
]);

describe('One-Device Multiplayer PokéAuction Engine & Routing', () => {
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

  it('routes /auction/local cleanly without disturbing online /auction/:roomId', () => {
    expect(parseHashRoute('/auction/local')).toEqual({
      route: 'auction-local',
      pokemonId: null,
      roomId: null,
    });
    expect(parseHashRoute('/auction/local/3')).toEqual({
      route: 'auction-local',
      pokemonId: null,
      roomId: '3',
    });
    expect(parseHashRoute('/auction/room-online-123')).toEqual({
      route: 'auction',
      pokemonId: null,
      roomId: 'room-online-123',
    });
    expect(buildPathForRoute('auction-local', '4')).toBe('/auction/local/4');
    expect(buildPathForRoute('auction', 'room-online-123')).toBe('/auction/room-online-123');
  });

  it('validates 2/3/4 player setup limits, minimum bids, increments, balances, and pool constraints', () => {
    expect(
      validateLocalAuctionSettings(
        {
          playerCount: 3,
          startingBalance: 5000,
          teamSize: 3,
          auctionCount: 12,
          lotDurationSeconds: 20,
          minStartingBid: 100,
          minBidIncrement: 50,
        },
        40
      ).valid
    ).toBe(true);

    // Fails if auctionCount < playerCount * teamSize
    const tooFewLots = validateLocalAuctionSettings(
      {
        playerCount: 4,
        startingBalance: 5000,
        teamSize: 3,
        auctionCount: 10,
        lotDurationSeconds: 20,
        minStartingBid: 100,
        minBidIncrement: 50,
      },
      40
    );
    expect(tooFewLots.valid).toBe(false);

    // Fails if pool has fewer eligible Pokémon than auctionCount
    const smallPool = validateLocalAuctionSettings(
      {
        playerCount: 2,
        startingBalance: 3000,
        teamSize: 3,
        auctionCount: 10,
        lotDurationSeconds: 20,
        minStartingBid: 100,
        minBidIncrement: 50,
      },
      7
    );
    expect(smallPool.valid).toBe(false);
  });

  it('enforces privacy handoff, independent wallets, min bid, over-budget rejection, and clean lot settlement across 3 players', () => {
    const players = buildDefaultLocalAuctionPlayers(3, ['Ash', 'Misty', 'Brock']);
    let session = createLocalAuctionSession({
      players,
      startingBalance: 1000,
      teamSize: 2,
      auctionCount: 8,
      lotDurationSeconds: 20,
      minStartingBid: 100,
      minBidIncrement: 50,
      rebidTies: true,
      shuffledPoolIds: [6, 9, 95, 25, 3, 143, 130, 59],
      initialLotPokemon: makePoke(6, 'Charizard', 'fire'),
    });

    // Cannot submit before handoff is confirmed
    expect(validateLocalAuctionBid(session, 'local-p1', 300).valid).toBe(false);

    session = confirmLocalAuctionHandoff(session);
    // Rejects below minimum starting bid or above available balance
    expect(validateLocalAuctionBid(session, 'local-p1', 50).valid).toBe(false);
    expect(validateLocalAuctionBid(session, 'local-p1', 1500).valid).toBe(false);

    session = submitLocalAuctionBid(session, { playerId: 'local-p1', amount: 400 });
    // Handoff immediately hides/locks after locking secret bid
    expect(session.handoffConfirmed).toBe(false);
    expect(session.currentLot.activeBidderId).toBe('local-p2');

    session = confirmLocalAuctionHandoff(session);
    session = submitLocalAuctionBid(session, { playerId: 'local-p2', amount: 650 });
    expect(session.handoffConfirmed).toBe(false);
    expect(session.currentLot.activeBidderId).toBe('local-p3');

    session = confirmLocalAuctionHandoff(session);
    session = submitLocalAuctionBid(session, { playerId: 'local-p3', isPass: true });

    // Lot 1 settles: Misty wins for 650
    expect(session.phase).toBe('lot_result');
    expect(session.lastSettledLot.status).toBe('sold');
    expect(session.lastSettledLot.winnerId).toBe('local-p2');
    expect(session.lastSettledLot.winningBid).toBe(650);
    expect(session.walletsByPlayer['local-p2'].availableBalance).toBe(350);
    expect(session.walletsByPlayer['local-p2'].spentBalance).toBe(650);
    // Ash & Brock wallets untouched
    expect(session.walletsByPlayer['local-p1'].availableBalance).toBe(1000);
    expect(session.walletsByPlayer['local-p3'].availableBalance).toBe(1000);

    // Double-settlement idempotency guard
    const resettled = settleCurrentLocalAuctionLot(session);
    expect(resettled.walletsByPlayer['local-p2'].availableBalance).toBe(350);
    expect(resettled.teamsByPlayer['local-p2']).toHaveLength(1);
  });

  it('handles tie rebids with increment enforcement, timer timeout passes, and unsold all-pass lots', () => {
    const players = buildDefaultLocalAuctionPlayers(2, ['P1', 'P2']);
    let session = createLocalAuctionSession({
      players,
      startingBalance: 1000,
      teamSize: 2,
      auctionCount: 6,
      lotDurationSeconds: 15,
      minStartingBid: 100,
      minBidIncrement: 50,
      rebidTies: true,
      shuffledPoolIds: [25, 3, 6, 9, 130, 143],
      initialLotPokemon: makePoke(25, 'Pikachu', 'electric'),
    });

    // Both bid 300 -> tie triggers rebid round requiring >= 350
    session = confirmLocalAuctionHandoff(session);
    session = submitLocalAuctionBid(session, { playerId: 'local-p1', amount: 300 });
    session = confirmLocalAuctionHandoff(session);
    session = submitLocalAuctionBid(session, { playerId: 'local-p2', amount: 300 });

    expect(session.phase).toBe('bidding');
    expect(session.currentLot.rebidRound).toBe(1);
    expect(session.currentLot.tieAmount).toBe(300);

    session = confirmLocalAuctionHandoff(session);
    // 320 is rejected because rebid increment requires >= 350
    expect(validateLocalAuctionBid(session, 'local-p1', 320).valid).toBe(false);
    session = submitLocalAuctionBid(session, { playerId: 'local-p1', amount: 350 });
    // P2 times out -> counted as pass -> P1 wins at 350
    session = confirmLocalAuctionHandoff(session);
    session = handleLocalBidderTimeout(session);

    expect(session.phase).toBe('lot_result');
    expect(session.lastSettledLot.winnerId).toBe('local-p1');
    expect(session.lastSettledLot.winningBid).toBe(350);

    // Advance to Lot 2 and test All-Pass -> Unsold
    session = advanceAfterLocalLotResult(session, makePoke(3, 'Venusaur', 'grass'));
    expect(session.phase).toBe('bidding');
    expect(session.currentLot.lotNumber).toBe(2);

    // Note turn rotates to P2 first on Lot 2
    expect(session.currentLot.activeBidderId).toBe('local-p2');
    session = confirmLocalAuctionHandoff(session);
    session = submitLocalAuctionBid(session, { playerId: 'local-p2', isPass: true });
    session = confirmLocalAuctionHandoff(session);
    session = submitLocalAuctionBid(session, { playerId: 'local-p1', isPass: true });

    expect(session.phase).toBe('lot_result');
    expect(session.lastSettledLot.status).toBe('unsold');
    expect(session.lastSettledLot.tieResolution).toBe('no_bids');
  });

  it('completes a full 4-player One-Device PokéAuction, persists independently in localStorage, launches Classic & Arena battles, and supports Rematch', () => {
    const players = buildDefaultLocalAuctionPlayers(4, ['Red', 'Blue', 'Green', 'Gold']);
    const pool = [
      makePoke(6, 'Charizard', 'fire', { attack: 110, speed: 110 }),
      makePoke(9, 'Blastoise', 'water', { defense: 110 }),
      makePoke(3, 'Venusaur', 'grass'),
      makePoke(25, 'Pikachu', 'electric', { speed: 120 }),
      makePoke(59, 'Arcanine', 'fire'),
      makePoke(130, 'Gyarados', 'water'),
      makePoke(143, 'Snorlax', 'normal'),
      makePoke(94, 'Gengar', 'ghost'),
    ];
    let session = createLocalAuctionSession({
      players,
      startingBalance: 2000,
      teamSize: 1,
      auctionCount: 6,
      minStartingBid: 100,
      minBidIncrement: 50,
      shuffledPoolIds: pool.map((p) => p.id),
      initialLotPokemon: pool[0],
    });

    // Lots 1..4 each won by P1, P2, P3, P4 respectively; full-team players automatically excluded from later lots
    for (let lotIdx = 0; lotIdx < 4; lotIdx++) {
      const winnerId = players[lotIdx].id;
      while (session.phase === 'bidding') {
        const activeId = session.currentLot.activeBidderId;
        session = confirmLocalAuctionHandoff(session);
        session = submitLocalAuctionBid(
          session,
          activeId === winnerId ? { playerId: activeId, amount: 200 } : { playerId: activeId, isPass: true }
        );
      }
      expect(session.phase).toBe('lot_result');
      expect(session.lastSettledLot.winnerId).toBe(winnerId);
      const nextMon = pool[lotIdx + 1] || null;
      session = advanceAfterLocalLotResult(session, nextMon);
    }

    expect(session.phase).toBe('auction_complete');
    const readiness = getLocalAuctionBattleReadiness(session);
    expect(readiness.allFull).toBe(true);
    expect(readiness.canBattle).toBe(true);
    expect(readiness.pairings).toHaveLength(6); // 4P Round-Robin = 6 matches

    // Persist & recover via pokeauction_local_session_v1 without touching LocalDraft key
    saveLocalAuctionState(session);
    const restored = loadLocalAuctionState();
    expect(restored.id).toBe(session.id);
    expect(window.localStorage.getItem(LOCAL_AUCTION_STORAGE_KEY)).toBeTruthy();
    expect(window.localStorage.getItem(LOCAL_DRAFT_STORAGE_KEY)).toBeNull();

    // Launch Classic Simulation & Interactive Arena Battle on auctioned teams
    const [pAIdx, pBIdx] = readiness.pairings[0];
    const teamA = restored.teamsByPlayer[players[pAIdx].id];
    const teamB = restored.teamsByPlayer[players[pBIdx].id];

    const classic = simulateBattle({
      teamA,
      teamB,
      teamAMeta: { playerId: players[pAIdx].id, trainerName: players[pAIdx].name },
      teamBMeta: { playerId: players[pBIdx].id, trainerName: players[pBIdx].name },
      typeMatrix: MATRIX,
      seed: 'local-auc-classic',
    });
    expect(classic.finalReport.winnerSide).toMatch(/^(A|B)$/);

    const arena = createInteractiveBattleState({
      teamA,
      teamB,
      teamAMeta: { playerId: players[pAIdx].id, trainerName: players[pAIdx].name },
      teamBMeta: { playerId: players[pBIdx].id, trainerName: players[pBIdx].name },
      typeMatrix: MATRIX,
      seed: 'local-auc-arena',
    });
    selectInteractiveLead(arena, 'A', 1, 'l-a');
    selectInteractiveLead(arena, 'B', 1, 'l-b');
    expect(arena.phase).toBe('battle');
    submitInteractiveAction(arena, {
      side: 'A',
      roundNumber: arena.currentRound,
      actionType: 'move',
      moveIndex: 0,
      clientRequestId: 'm-a',
    });
    submitInteractiveAction(arena, {
      side: 'B',
      roundNumber: arena.currentRound,
      actionType: 'move',
      moveIndex: 0,
      clientRequestId: 'm-b',
    });
    expect(arena.events.some((e) => e.type === 'move_use')).toBe(true);

    // Quick Rematch resets balances & teams cleanly
    const rematch = createRematchLocalAuctionSession(restored, pool[0]);
    expect(rematch.phase).toBe('bidding');
    expect(rematch.acquiredPokemonIds).toHaveLength(0);
    expect(rematch.walletsByPlayer['local-p1'].availableBalance).toBe(2000);
    expect(rematch.teamsByPlayer['local-p1']).toHaveLength(0);

    clearLocalAuctionState();
    expect(loadLocalAuctionState()).toBeNull();
  });

  it('renders LocalAuctionSetupPanel cleanly for Guest users without authentication prompts', () => {
    const html = renderToStaticMarkup(
      createElement(LocalAuctionSetupPanel, {
        initialPlayerCount: 3,
        onResumeSaved: vi.fn(),
        onClearSaved: vi.fn(),
        onStartAuction: vi.fn(),
        onBack: vi.fn(),
      })
    );
    expect(html).toContain('One-Device PokéAuction Setup');
    expect(html).toContain('3 Players');
    expect(html).toContain('Starting Bidding Points');
    expect(html).toContain('Filter Pool');
  });
});
