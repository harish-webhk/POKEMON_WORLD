import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  resolveFallbackDestination,
  pushHistoryEntry,
  popHistoryEntry,
  trimHistoryOnBrowserBack,
} from '../src/hooks/useNavigationHistory.jsx';

const ROOT = path.resolve(process.cwd());

function readSrc(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('Context-aware navigation history helpers', () => {
  it('resolves fallback destinations for PokéDraft vs PokéAuction modes', () => {
    expect(resolveFallbackDestination('comparison', { roomId: 'room-1', roomMode: 'draft' })).toEqual({
      route: 'draft',
      param: 'room-1',
    });
    expect(resolveFallbackDestination('comparison', { roomId: 'room-1', roomMode: 'auction' })).toEqual({
      route: 'auction',
      param: 'room-1',
    });

    expect(resolveFallbackDestination('battle', { roomId: 'room-1', roomMode: 'draft' })).toEqual({
      route: 'comparison',
      param: 'room-1',
    });
    expect(resolveFallbackDestination('battle', { roomId: 'room-1', roomMode: 'auction' })).toEqual({
      route: 'auction',
      param: 'room-1',
    });

    expect(resolveFallbackDestination('battle-results', { roomId: 'room-1', roomMode: 'draft' })).toEqual({
      route: 'comparison',
      param: 'room-1',
    });
    expect(resolveFallbackDestination('battle-results', { roomId: 'room-1', roomMode: 'auction' })).toEqual({
      route: 'auction',
      param: 'room-1',
    });
    expect(resolveFallbackDestination('results', { roomId: 'room-2', roomMode: 'auction' })).toEqual({
      route: 'auction',
      param: 'room-2',
    });

    expect(resolveFallbackDestination('team-compare', { roomId: 'room-1' })).toEqual({
      route: 'draft',
      param: 'room-1',
    });
    expect(resolveFallbackDestination('battle-results')).toEqual({
      route: 'profile',
      param: null,
    });
  });

  it('pushes history entries with scroll position and skips no-op duplicates', () => {
    const step1 = pushHistoryEntry([], { route: 'pokedex', param: null }, 'pokemon', '25', 420);
    expect(step1).toEqual([{ route: 'pokedex', param: null, scrollY: 420 }]);

    const dup = pushHistoryEntry(step1, { route: 'pokedex', param: null }, 'pokedex', null, 100);
    expect(dup).toBe(step1);

    const step2 = pushHistoryEntry(step1, { route: 'pokemon', param: '25' }, 'pokemon-compare', null, 150);
    expect(step2).toEqual([
      { route: 'pokedex', param: null, scrollY: 420 },
      { route: 'pokemon', param: '25', scrollY: 150 },
    ]);
  });

  it('pops immediately previous entry and avoids returning the same screen', () => {
    const stack = [
      { route: 'pokedex', param: null, scrollY: 300 },
      { route: 'pokemon', param: '6', scrollY: 80 },
    ];
    const popped = popHistoryEntry(stack, { route: 'pokemon', param: '6' });
    expect(popped.entry).toEqual({ route: 'pokedex', param: null, scrollY: 300 });
    expect(popped.remaining).toEqual([]);
  });

  it('trims history stack cleanly when browser popstate fires', () => {
    const stack = [
      { route: 'home', param: null, scrollY: 0 },
      { route: 'pokedex', param: null, scrollY: 640 },
      { route: 'pokemon', param: '150', scrollY: 120 },
    ];

    const backToPokedex = trimHistoryOnBrowserBack(stack, 'pokedex', null);
    expect(backToPokedex.entry).toEqual({ route: 'pokedex', param: null, scrollY: 640 });
    expect(backToPokedex.remaining).toEqual([{ route: 'home', param: null, scrollY: 0 }]);

    const unknownTarget = trimHistoryOnBrowserBack(stack, 'scale', null);
    expect(unknownTarget.entry).toBeNull();
    expect(unknownTarget.remaining).toEqual(stack);
  });
});

describe('Router, BackButton, and multi-step workflow wiring', () => {
  it('syncs browser history via replaceState onBack, popstate trimming, and explicit non-home fallbacks in App.jsx', () => {
    const appSrc = readSrc('src/App.jsx');
    expect(appSrc).toContain('replaceState');
    expect(appSrc).toContain('options?.fromBack');
    expect(appSrc).toContain('trimHistoryOnBrowserBack');
    expect(appSrc).toContain('isReturningBack');
    expect(appSrc).toContain('lastNavFromBackRef');
    expect(appSrc).toContain("explicitFallbackRoute !== 'home'");
  });

  it('guards BackButton against rapid double clicks', () => {
    const btnSrc = readSrc('src/components/BackButton.jsx');
    expect(btnSrc).toContain('lastPressAtRef');
  });

  it('implements multi-step back navigation across PokéAuction CPU & online workflows', () => {
    const auctionArena = readSrc('src/pages/AuctionArenaPage.jsx');
    expect(auctionArena).toContain('navStepOverride');
    expect(auctionArena).toContain("'battle_select'");
    expect(auctionArena).toContain("'team_summary'");
    expect(auctionArena).toContain('handleStepBack');
    expect(auctionArena).toContain('onResumeActiveBattle');
    expect(auctionArena).toContain('onBackToBattleSelect');

    const modeSelect = readSrc('src/components/auction/AuctionBattleModeSelection.jsx');
    expect(modeSelect).toContain('activeBattleMode');
    expect(modeSelect).toContain('activeBattlePhase');
    expect(modeSelect).toContain('onResumeActiveBattle');

    const arenaStage = readSrc('src/components/auction/AuctionArenaBattleStage.jsx');
    expect(arenaStage).toContain('onBackToBattleSelect');
    expect(arenaStage).toContain('hideBackButton');

    const classicStage = readSrc('src/components/auction/AuctionClassicBattleStage.jsx');
    expect(classicStage).toContain('onBackToBattleSelect');
    expect(classicStage).toContain('Choose Battle Mode');

    const entryPage = readSrc('src/pages/AuctionEntryPage.jsx');
    expect(entryPage).toContain('pokedraft_auction_entry_draft_v1');
    expect(entryPage).toContain('isReturningBack');

    const localAuction = readSrc('src/pages/LocalAuctionPage.jsx');
    expect(localAuction).toContain('onBackToSummary');
    expect(localAuction).toContain("goBack('auction-hub')");
  });

  it('separates Back-to-Draft from Exit in PokéDraft, Comparison, and Classic Battle screens', () => {
    const comparisonPage = readSrc('src/pages/PokemonComparisonPage.jsx');
    expect(comparisonPage).toContain('ClassicBattleView');
    const classicView = readSrc('src/components/battle/classic/ClassicBattleView.jsx');
    expect(classicView).toContain('onBackToDraft || onExit');
    expect(classicView).toContain('Back to Draft');

    const draftArena = readSrc('src/components/draft/DraftArenaView.jsx');
    expect(draftArena).toContain('onBack = null');
    expect(draftArena).toContain('onBack || onExit');

    const localDraft = readSrc('src/pages/LocalDraftPage.jsx');
    expect(localDraft).toContain("goBack('draft-hub')");
    expect(localDraft).toContain('onBack={onBackToDraft}');

    const battlePrep = readSrc('src/pages/BattlePreparationPage.jsx');
    expect(battlePrep).toContain('<BackButton');
    expect(battlePrep).toContain('hideBackButton');

    const pokeArena = readSrc('src/pages/PokemonBattleArena.jsx');
    expect(pokeArena).toContain('<BackButton');
    expect(pokeArena).toContain('hideBackButton');

    const battleArena = readSrc('src/pages/BattleArenaPage.jsx');
    expect(battleArena).toContain("(room?.game_mode || setup.room?.game_mode) === 'auction' ? 'auction' : 'comparison'");

    const battleResults = readSrc('src/pages/BattleResultsPage.jsx');
    expect(battleResults).toContain('hideBackButton');
  });

  it('supports Arena 2D internal screenStack step-back and online room non-destructive back navigation', () => {
    const arena2d = readSrc('src/pages/PokemonArena2DPage.jsx');
    expect(arena2d).toContain('screenStack');
    expect(arena2d).toContain('pushArenaScreen');
    expect(arena2d).toContain('goBackArenaScreen');
    expect(arena2d).toContain('exitToArenaHome');

    const live2d = readSrc('src/components/arena2d/Arena2DLiveBattle.jsx');
    expect(live2d).toContain('onBack');
    expect(live2d).toContain('onReturnHome');

    const flowHeader = readSrc('src/components/MatchFlowHeader.jsx');
    expect(flowHeader).toContain('stepFallbackRoute');
    expect(flowHeader).toContain('stepFallbackParam');

    const roomLobby = readSrc('src/pages/RoomLobbyPage.jsx');
    expect(roomLobby).toContain('isReturningBack');

    const matchup = readSrc('src/pages/TrainerMatchupPage.jsx');
    expect(matchup).toContain('isReturningBack');
    expect(matchup).toContain('<BackButton');
    expect(matchup).not.toContain("onNavigate('draft-hub')}>\n");

    const detail = readSrc('src/pages/PokemonDetailPage.jsx');
    expect(detail).toContain('fallbackRoute="pokedex"');
    expect(detail).toContain('canGoBack');
  });
});
