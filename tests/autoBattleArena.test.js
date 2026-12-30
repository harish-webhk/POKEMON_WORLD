import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import {
  TYPE_COLORS,
  buildFighterMoveset,
  clearSpriteCacheForTests,
  drawFighterSprite,
  getEffectiveness,
  getFallbackSpriteUrls,
  getPmdAnimDataUrl,
  getPmdSpriteUrl,
  getPokemonCryUrl,
  padDexId,
  parsePmdAnimDataXml,
  preloadSquadSprites,
  shouldSkipPmdSprite,
  waitForFightersReady,
} from '../src/lib/battleSprites.ts';
import BattleModeModal from '../src/components/draft/BattleModeModal.tsx';
import AutoBattleArena, {
  computeAutoBattleDamage,
  computeAutoBattleMaxHp,
  computeTeamSignature,
  normalizeDraftSlotToFighter,
} from '../src/components/draft/AutoBattleArena.tsx';
import BattleResultsScreen from '../src/components/draft/BattleResultsScreen.tsx';
import RoundIntroOverlay from '../src/components/draft/RoundIntroOverlay.tsx';
import RoundResultCard from '../src/components/draft/RoundResultCard.tsx';
import { playRoundGong, playRoundResultChime } from '../src/lib/battleAudio.ts';

function readWorkspaceFile(relPath) {
  return readFileSync(resolve(process.cwd(), relPath), 'utf8');
}

const SAMPLE_TEAM_A = [
  {
    slot_number: 1,
    pokemon_id: 448,
    pokemon: {
      id: 448,
      display_name: 'Lucario',
      primary_type: 'fighting',
      secondary_type: 'steel',
      official_artwork_url:
        'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/448.png',
      pokemon_stats: {
        hp: 70,
        attack: 110,
        defense: 70,
        special_attack: 115,
        special_defense: 70,
        speed: 90,
      },
    },
  },
  {
    slot_number: 2,
    pokemon_id: 6,
    pokemon: {
      id: 6,
      display_name: 'Charizard',
      primary_type: 'fire',
      secondary_type: 'flying',
      pokemon_stats: {
        hp: 78,
        attack: 84,
        defense: 78,
        special_attack: 109,
        special_defense: 85,
        speed: 100,
      },
    },
  },
];

const SAMPLE_TEAM_B = [
  {
    slot_number: 1,
    pokemon_id: 94,
    pokemon: {
      id: 94,
      display_name: 'Gengar',
      primary_type: 'ghost',
      secondary_type: 'poison',
      official_artwork_url:
        'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/94.png',
      pokemon_stats: {
        hp: 60,
        attack: 65,
        defense: 60,
        special_attack: 130,
        special_defense: 75,
        speed: 110,
      },
    },
  },
  {
    slot_number: 2,
    pokemon_id: 65,
    pokemon: {
      id: 65,
      display_name: 'Alakazam',
      primary_type: 'psychic',
      secondary_type: null,
      pokemon_stats: {
        hp: 55,
        attack: 50,
        defense: 45,
        special_attack: 135,
        special_defense: 95,
        speed: 120,
      },
    },
  },
];

describe('PokéDraft Live Auto-Battle Arena (2.5D Canvas + PMD Sprites + 3-Card Modal)', () => {
  it('builds PMD SpriteCollab URLs, fallbacks, AnimData XML parsing, and 18-type movesets', () => {
    expect(padDexId(6)).toBe('0006');
    expect(padDexId(448)).toBe('0448');
    expect(padDexId(1008)).toBe('1008');

    expect(getPmdSpriteUrl(448, 'Idle')).toBe(
      'https://cdn.jsdelivr.net/gh/PMDCollab/SpriteCollab@master/sprite/0448/Idle-Anim.png'
    );
    expect(getPmdSpriteUrl(94, 'Shoot')).toBe(
      'https://cdn.jsdelivr.net/gh/PMDCollab/SpriteCollab@master/sprite/0094/Shoot-Anim.png'
    );
    expect(getPmdAnimDataUrl(448)).toBe(
      'https://cdn.jsdelivr.net/gh/PMDCollab/SpriteCollab@master/sprite/0448/AnimData.xml'
    );
    expect(getPokemonCryUrl(448)).toContain('/cries/pokemon/latest/448.ogg');

    const fallbacks = getFallbackSpriteUrls(448);
    expect(fallbacks.length).toBeGreaterThanOrEqual(3);
    expect(fallbacks[0]).toContain('/showdown/448.gif');

    const parsed = parsePmdAnimDataXml(`
      <AnimData>
        <Anims>
          <Anim>
            <Name>Idle</Name>
            <FrameWidth>32</FrameWidth>
            <FrameHeight>40</FrameHeight>
            <Durations>
              <Duration>10</Duration>
              <Duration>12</Duration>
            </Durations>
          </Anim>
          <Anim>
            <Name>Attack</Name>
            <FrameWidth>48</FrameWidth>
            <FrameHeight>48</FrameHeight>
            <HitFrame>2</HitFrame>
            <Durations>
              <Duration>4</Duration>
              <Duration>4</Duration>
              <Duration>6</Duration>
            </Durations>
          </Anim>
        </Anims>
      </AnimData>
    `);
    expect(parsed.Idle.frameWidth).toBe(32);
    expect(parsed.Idle.frameHeight).toBe(40);
    expect(parsed.Idle.durations).toEqual([10, 12]);
    expect(parsed.Attack.hitFrame).toBe(2);

    // All 18 official Pokémon types registered with VFX color palettes
    const expectedTypes = [
      'fire',
      'water',
      'electric',
      'grass',
      'ice',
      'fighting',
      'poison',
      'ground',
      'flying',
      'psychic',
      'bug',
      'rock',
      'ghost',
      'dragon',
      'dark',
      'steel',
      'fairy',
      'normal',
    ];
    for (const t of expectedTypes) {
      expect(TYPE_COLORS[t]).toBeTruthy();
      expect(TYPE_COLORS[t].primary).toMatch(/^#/);
    }

    const lucarioMoves = buildFighterMoveset(448, 'fighting', 'steel');
    expect(lucarioMoves).toHaveLength(4);
    expect(lucarioMoves.map((m) => m.category)).toEqual(['fast', 'fast', 'special', 'ultimate']);
    expect(lucarioMoves[3].energyCost).toBe(100);

    // Type effectiveness checks
    expect(getEffectiveness('fire', 'grass', null)).toBe(2);
    expect(getEffectiveness('water', 'fire', 'rock')).toBe(4);
    expect(getEffectiveness('electric', 'ground', null)).toBeLessThan(0.5);
    expect(getEffectiveness('fighting', 'steel', null)).toBe(2);
  });

  it('renders the 3-column BattleModeModal with Auto Battle center card and preserves Arena + Classic cards', () => {
    expect(
      existsSync(resolve(process.cwd(), 'public/images/draft-auto-battle-portal.jpg'))
    ).toBe(true);

    const html = renderToStaticMarkup(
      React.createElement(BattleModeModal, {
        open: true,
        mySquad: SAMPLE_TEAM_A,
        oppSquad: SAMPLE_TEAM_B,
        myTotalCp: 9731,
        oppTotalCp: 12908,
        vsSizeLabel: '6V6',
        launchingWatchMode: null,
        onSelectMode: () => {},
        onClose: () => {},
      })
    );

    expect(html).toContain('HOW DO YOU WANT TO WATCH?');
    expect(html).toContain('grid-cols-1 md:grid-cols-3');
    // Card 1 — unchanged Arena card
    expect(html).toContain('WATCH IN THE ARENA');
    expect(html).toContain('ENTER 6V6 ARENA');
    // Card 2 — NEW Auto Battle center card
    expect(html).toContain('AUTO BATTLE');
    expect(html).toContain('LIVE 2.5D ACTION • NEW');
    expect(html).toContain('/images/draft-auto-battle-portal.jpg');
    expect(html).toContain('FULL BATTLE');
    expect(html).toContain('QUICK SIM 2X');
    expect(html).toContain('WATCH AUTO BATTLE');
    // Card 3 — unchanged Classic Sim card
    expect(html).toContain('CLASSIC BATTLE SIM');
    expect(html).toContain('OPEN CLASSIC SIM');
    // Squad CP strip
    expect(html).toContain('YOUR SQUAD');
    expect(html).toContain('OPPONENT SQUAD');
    expect(html).not.toContain('Arena 2D');
  });

  it('renders AutoBattleArena canvas, HUD plates, controls, and 4-move cooldown decks cleanly via SSR', () => {
    const normalized = normalizeDraftSlotToFighter(SAMPLE_TEAM_A[0], 0, ['ace', 'sweeper']);
    expect(normalized.pokemonId).toBe(448);
    expect(normalized.name).toBe('Lucario');
    expect(normalized.primaryType).toBe('fighting');
    expect(normalized.secondaryType).toBe('steel');

    const html = renderToStaticMarkup(
      React.createElement(AutoBattleArena, {
        teamA: SAMPLE_TEAM_A,
        teamB: SAMPLE_TEAM_B,
        player1Name: 'Harish',
        player2Name: 'PokéBot',
        selectedRoles: ['ace', 'sweeper'],
        initialSpeed: 1,
        trainerHandle: 'shenron',
        trainerLevel: 9,
        onNewDraft: () => {},
        onBack: () => {},
        onExit: () => {},
      })
    );

    expect(html).toContain('data-testid="auto-battle-arena"');
    expect(html).toContain('data-testid="auto-battle-canvas"');
    expect(html).toContain('Lucario');
    expect(html).toContain('Gengar');
    expect(html).toContain('ROUND 1/2 • ACE');
    expect(html).toContain('SKIP ROUND');
    expect(html).toContain('min-h-dvh');
    expect(html).toContain('overflow-x-hidden');
    expect(html).not.toContain('Arena 2D');
  });

  it('renders BattleResultsScreen matching the PokéDraft Match Summary design', () => {
    const html = renderToStaticMarkup(
      React.createElement(BattleResultsScreen, {
        results: {
          player1Name: 'Player 1',
          player2Name: 'PokéBot',
          p1Wins: 3,
          p2Wins: 1,
          playOfMatch: {
            fighter: 'Lucario',
            move: 'Aura Sphere',
            damage: 240,
            roundNumber: 1,
          },
          rounds: [
            {
              roundIndex: 0,
              roleLabel: 'ACE',
              p1Id: 448,
              p1Name: 'Lucario',
              p1Artwork:
                'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/448.png',
              p1HpPct: 62,
              p2Id: 94,
              p2Name: 'Gengar',
              p2Artwork:
                'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/94.png',
              p2HpPct: 0,
              winner: 'p1',
              scoreAfterP1: 1,
              scoreAfterP2: 0,
              mvpMove: 'Aura Sphere',
              mvpFighter: 'Lucario',
              mvpDamage: 240,
            },
          ],
        },
        trainerHandle: 'shenron',
        trainerLevel: 9,
        onReplayAll: () => {},
        onReplayRound: () => {},
        onNewDraft: () => {},
        onBack: () => {},
        onExit: () => {},
      })
    );

    expect(html).toContain('POKÉDRAFT');
    expect(html).toContain('MATCH SUMMARY');
    expect(html).toContain('PLAYER 1 WINS 3 - 1');
    expect(html).toContain('Aura Sphere');
    expect(html).toContain('REPLAY ROUNDS');
    expect(html).toContain('NEW DRAFT');
    expect(html).toContain('BACK TO HUB');
    expect(html).toContain('FRIENDS HUB');
    expect(html).toContain('SETTINGS');
    expect(html).not.toContain('COMMUNITY HUB');
    expect(html).not.toContain('GLOBAL CHAT');
    expect(html).not.toContain('Arena 2D');
  });

  it('wires auto-battle cleanly into DraftArenaView, RandomDraftStagePage, and LocalDraftPage without breaking Arena or Classic modes', () => {
    const draftArenaSrc = readWorkspaceFile('src/components/draft/DraftArenaView.jsx');
    const onlineDraftSrc = readWorkspaceFile('src/pages/RandomDraftStagePage.jsx');
    const localDraftSrc = readWorkspaceFile('src/pages/LocalDraftPage.jsx');

    expect(draftArenaSrc).toContain('BattleModeModal');
    expect(onlineDraftSrc).toContain('AutoBattleArena');
    expect(onlineDraftSrc).toContain("mode === 'auto-battle'");
    expect(onlineDraftSrc).toContain("mode === 'arena' ? 'battle' : 'comparison'");

    expect(localDraftSrc).toContain('AutoBattleArena');
    expect(localDraftSrc).toContain("modeChoice === 'auto-battle'");
    expect(localDraftSrc).toContain("subView === 'auto-battle'");
    expect(localDraftSrc).toContain("subView === 'arena'");
    expect(localDraftSrc).toContain("subView === 'classic'");
  });

  it('enforces 10–15s TTK HP/damage bands, stadium backdrop, Return & Switch Mode, and PokéAuction wiring', () => {
    expect(existsSync(resolve(process.cwd(), 'public/images/draft-stadium-bg.png'))).toBe(true);

    const tankFighter = normalizeDraftSlotToFighter(
      {
        pokemon_id: 143,
        pokemon: {
          id: 143,
          display_name: 'Snorlax',
          primary_type: 'normal',
          pokemon_stats: { hp: 160, attack: 110, defense: 65, special_attack: 65, special_defense: 110, speed: 30 },
        },
      },
      0,
      ['tank']
    );
    const sweeperFighter = normalizeDraftSlotToFighter(
      {
        pokemon_id: 65,
        pokemon: {
          id: 65,
          display_name: 'Alakazam',
          primary_type: 'psychic',
          pokemon_stats: { hp: 55, attack: 50, defense: 45, special_attack: 135, special_defense: 95, speed: 120 },
        },
      },
      0,
      ['sweeper']
    );

    const tankHp = computeAutoBattleMaxHp(tankFighter);
    const sweeperHp = computeAutoBattleMaxHp(sweeperFighter);
    expect(tankHp).toBeGreaterThanOrEqual(900);
    expect(tankHp).toBeLessThanOrEqual(1400);
    expect(sweeperHp).toBeGreaterThanOrEqual(900);
    expect(sweeperHp).toBeLessThanOrEqual(1400);
    expect(tankHp).toBeGreaterThan(sweeperHp);

    const moves = buildFighterMoveset({ id: 448, primary_type: 'fighting', secondary_type: 'steel' });
    const fastHit = computeAutoBattleDamage({
      attacker: tankFighter,
      defender: sweeperFighter,
      defenderMaxHp: sweeperHp,
      move: moves[0],
    });
    expect(fastHit.damage).toBeGreaterThanOrEqual(45);
    expect(fastHit.damage).toBeLessThanOrEqual(85);

    const specialHit = computeAutoBattleDamage({
      attacker: tankFighter,
      defender: sweeperFighter,
      defenderMaxHp: sweeperHp,
      move: moves[2],
    });
    expect(specialHit.damage).toBeGreaterThanOrEqual(115);
    expect(specialHit.damage).toBeLessThanOrEqual(Math.round(sweeperHp * 0.22));

    const guardedSpecial = computeAutoBattleDamage({
      attacker: tankFighter,
      defender: sweeperFighter,
      defenderMaxHp: sweeperHp,
      move: moves[2],
      isGuarded: true,
    });
    expect(guardedSpecial.damage).toBeLessThan(specialHit.damage);

    const ultHit = computeAutoBattleDamage({
      attacker: tankFighter,
      defender: sweeperFighter,
      defenderMaxHp: sweeperHp,
      move: moves[3],
    });
    expect(ultHit.damage).toBeGreaterThanOrEqual(240);
    expect(ultHit.damage).toBeLessThanOrEqual(320);

    // Stadium backdrop & Skip All in AutoBattleArena
    const arenaHtml = renderToStaticMarkup(
      React.createElement(AutoBattleArena, {
        teamA: SAMPLE_TEAM_A,
        teamB: SAMPLE_TEAM_B,
        sourceMode: 'auction',
        onReturnToSwitchMode: () => {},
        onNewDraft: () => {},
      })
    );
    expect(arenaHtml).toContain('/images/draft-stadium-bg.png');
    expect(arenaHtml).toContain('data-testid="auto-battle-skip-all-btn"');
    expect(arenaHtml).toContain('SKIP ALL');

    // Auction BattleModeModal & Auction Results Return & Switch Mode
    const auctionModalHtml = renderToStaticMarkup(
      React.createElement(BattleModeModal, {
        open: true,
        sourceMode: 'auction',
        mySquad: SAMPLE_TEAM_A,
        oppSquad: SAMPLE_TEAM_B,
        myTotalCp: 8500,
        oppTotalCp: 8200,
        onSelectMode: () => {},
        onClose: () => {},
      })
    );
    expect(auctionModalHtml).toContain('AUCTION COMPLETE • CHOOSE EXPERIENCE');

    const auctionResultsHtml = renderToStaticMarkup(
      React.createElement(BattleResultsScreen, {
        sourceMode: 'auction',
        results: {
          player1Name: 'Player 1',
          player2Name: 'PokéBot',
          p1Wins: 3,
          p2Wins: 2,
          playOfMatch: { fighter: 'Lucario', move: 'Aura Sphere', damage: 280 },
          rounds: [],
        },
        onReturnToSwitchMode: () => {},
        onReplayAll: () => {},
        onNewDraft: () => {},
      })
    );
    expect(auctionResultsHtml).toContain('POKÉAUCTION');
    expect(auctionResultsHtml).toContain('RETURN TO AUCTION &amp; SWITCH MODE');
    expect(auctionResultsHtml).toContain('NEW AUCTION');

    // Verify both Online & Local PokéAuction wire BattleModeModal + AutoBattleArena
    const localAuctionSrc = readWorkspaceFile('src/pages/LocalAuctionPage.jsx');
    const onlineAuctionSrc = readWorkspaceFile('src/pages/AuctionArenaPage.jsx');
    expect(localAuctionSrc).toContain('BattleModeModal');
    expect(localAuctionSrc).toContain('AutoBattleArena');
    expect(localAuctionSrc).toContain('sourceMode="auction"');
    expect(onlineAuctionSrc).toContain('BattleModeModal');
    expect(onlineAuctionSrc).toContain('AutoBattleArena');
    expect(onlineAuctionSrc).toContain('sourceMode="auction"');
  });

  it('renders Red & Yellow RoundIntroOverlay and Round Won / Round Lost overlay cards cleanly', () => {
    expect(() => playRoundGong()).not.toThrow();
    expect(() => playRoundResultChime(true)).not.toThrow();
    expect(() => playRoundResultChime(false)).not.toThrow();

    const introHtml = renderToStaticMarkup(
      React.createElement(RoundIntroOverlay, {
        roundNumber: 1,
        roleLabel: 'ACE',
        player1Label: 'PLAYER 1',
        player2Label: 'CPU',
        fighter1: {
          pokemonId: 448,
          name: 'Lucario',
          artworkUrl:
            'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/448.png',
        },
        fighter2: {
          pokemonId: 94,
          name: 'Gengar',
          artworkUrl:
            'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/94.png',
        },
        speed: 1,
        onComplete: () => {},
      })
    );
    expect(introHtml).toContain('data-testid="round-intro-overlay"');
    expect(introHtml).toContain('data-testid="round-intro-left-card"');
    expect(introHtml).toContain('data-testid="round-intro-right-card"');
    expect(introHtml).toContain('ACE MATCHUP');
    expect(introHtml).toContain('ROUND 1');
    expect(introHtml).toContain('Lucario');
    expect(introHtml).toContain('Gengar');
    expect(introHtml).toContain('w-[42%]');

    const wonHtml = renderToStaticMarkup(
      React.createElement(RoundResultCard, {
        roundNumber: 1,
        totalRounds: 6,
        didWin: true,
        player1Name: 'PLAYER 1',
        player2Name: 'CPU',
        p1PokemonName: 'Lucario',
        p1PokemonId: 448,
        p1ArtworkUrl:
          'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/448.png',
        p1HpPct: 62,
        p2PokemonName: 'Gengar',
        p1Score: 1,
        p2Score: 0,
        onContinue: () => {},
      })
    );
    expect(wonHtml).toContain('data-round-outcome="won"');
    expect(wonHtml).toContain('★ ROUND 1 COMPLETE ★');
    expect(wonHtml).toContain('ROUND WON!');
    expect(wonHtml).toContain('LUCARIO WINS BY K.O.');
    expect(wonHtml).toContain('62% HP LEFT');
    expect(wonHtml).toContain('1 — 0');

    const lostHtml = renderToStaticMarkup(
      React.createElement(RoundResultCard, {
        roundNumber: 1,
        totalRounds: 6,
        didWin: false,
        player1Name: 'PLAYER 1',
        player2Name: 'CPU',
        p1PokemonName: 'Lucario',
        p1PokemonId: 448,
        p1ArtworkUrl:
          'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/448.png',
        p1HpPct: 0,
        p2PokemonName: 'Gengar',
        p1Score: 0,
        p2Score: 1,
        onContinue: () => {},
      })
    );
    expect(lostHtml).toContain('data-round-outcome="lost"');
    expect(lostHtml).toContain('✦ ROUND 1 COMPLETE ✦');
    expect(lostHtml).toContain('ROUND LOST');
    expect(lostHtml).toContain('data-testid="round-lost-ko-stamp"');
    expect(lostHtml).toContain('DEFEATED BY GENGAR • NEXT FIGHTER READY');
    expect(lostHtml).toContain('0 — 1');

    // AutoBattleArena opens with RoundIntroOverlay active over the twilight stadium
    const arenaWithIntroHtml = renderToStaticMarkup(
      React.createElement(AutoBattleArena, {
        teamA: SAMPLE_TEAM_A,
        teamB: SAMPLE_TEAM_B,
        player1Name: 'Player 1',
        player2Name: 'CPU',
      })
    );
    expect(arenaWithIntroHtml).toContain('data-testid="round-intro-overlay"');
  });

  it('preloads sprites upfront, skips PMDCollab for Mega/special forms, removes solid placeholder balls, and uses HUD portrait fallback + 250ms summon flash', async () => {
    clearSpriteCacheForTests();

    // Skips PMDCollab cleanly for Megas, Gigantamax, regional forms, and IDs >= 10000
    expect(shouldSkipPmdSprite(10034, 'Mega Charizard X')).toBe(true);
    expect(shouldSkipPmdSprite(10048, 'Mega Houndoom')).toBe(true);
    expect(shouldSkipPmdSprite(6, 'Mega Charizard Y')).toBe(true);
    expect(shouldSkipPmdSprite(25, 'Pikachu Gigantamax')).toBe(true);
    expect(shouldSkipPmdSprite(37, 'Alolan Vulpix')).toBe(true);
    expect(shouldSkipPmdSprite(448, 'Lucario')).toBe(false);

    // Guaranteed customArtwork / official-artwork placed FIRST so fallback never waits behind slow GIFs
    const megaUrls = getFallbackSpriteUrls(
      10034,
      'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/10034.png'
    );
    expect(megaUrls[0]).toContain('official-artwork/10034.png');

    // drawFighterSprite NEVER draws a solid blue/red placeholder circle when sprite is null,
    // and draws the already-loaded HUD portrait fallback + 250ms summon beam instead
    const drawnImages = [];
    const filledCircleColors = [];
    const mockCtx = {
      save: () => {},
      restore: () => {},
      translate: () => {},
      scale: () => {},
      rotate: () => {},
      beginPath: () => {},
      arc: () => {},
      fill: function fill() {
        filledCircleColors.push(this.fillStyle);
      },
      stroke: () => {},
      fillRect: () => {},
      createRadialGradient: () => ({ addColorStop: () => {} }),
      createLinearGradient: () => ({ addColorStop: () => {} }),
      drawImage: (img) => drawnImages.push(img),
      fillStyle: '',
      strokeStyle: '',
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      lineWidth: 1,
      filter: 'none',
      imageSmoothingEnabled: true,
    };

    // 1. Even with null sprite and null hudFallbackImg, accentColor (#38bdf8 / #fb7185) is NEVER filled as a solid circle
    drawFighterSprite(mockCtx, null, 'Idle', {
      x: 255,
      y: 410,
      facing: 1,
      elapsedMs: 120,
      summonProgress: 0.5,
      accentColor: '#38bdf8',
    });
    expect(filledCircleColors).not.toContain('#38bdf8');
    expect(filledCircleColors).not.toContain('#fb7185');

    // 2. With already-loaded HUD portrait fallback, drawImage renders it immediately on frame 1
    const fakeHudImg = { complete: true, naturalWidth: 475, naturalHeight: 475 };
    drawFighterSprite(mockCtx, null, 'Idle', {
      x: 255,
      y: 410,
      facing: 1,
      elapsedMs: 16,
      summonProgress: 0.1,
      hudFallbackImg: fakeHudImg,
      accentColor: '#38bdf8',
    });
    expect(drawnImages).toContain(fakeHudImg);

    // 3. Preload helpers and AutoBattleArena wiring exist & settle cleanly in SSR/Node
    const preloaded = await preloadSquadSprites([
      { pokemonId: 10034, name: 'Mega Charizard X', artworkUrl: megaUrls[0] },
      { pokemonId: 10048, name: 'Mega Houndoom', artworkUrl: megaUrls[0] },
    ]);
    expect(preloaded).toHaveLength(2);

    const waited = await waitForFightersReady([
      { pokemonId: 10034, name: 'Mega Charizard X', artworkUrl: megaUrls[0] },
    ]);
    expect(waited).toHaveLength(1);

    const arenaSrc = readWorkspaceFile('src/components/draft/AutoBattleArena.tsx');
    expect(arenaSrc).toContain('preloadSquadSprites');
    expect(arenaSrc).toContain('waitForFightersReady');
    expect(arenaSrc).toContain('hudFallbackImg');
    expect(arenaSrc).toContain('summonProgress');

    const spriteSrc = readWorkspaceFile('src/lib/battleSprites.ts');
    expect(spriteSrc).toContain('failedPmdUrls');
    expect(spriteSrc).not.toContain('Minimal vector silhouette placeholder');
  });

  it('prevents PokéAuction Auto Battle spawn-beam freeze (stable default roles, content-keyed rosters, and memoized Auction teams)', () => {
    // 1. Identical cloned Auction teams (e.g. from useSealedAuction 2-4s polling refresh) produce identical signatures
    const fuecocoTeam1 = [
      { pokemon_id: 909, pokemon: { id: 909, display_name: 'Fuecoco', primary_type: 'fire' } },
      { pokemon_id: 705, pokemon: { id: 705, display_name: 'Sliggoo', primary_type: 'dragon' } },
    ];
    const fuecocoTeam2 = fuecocoTeam1.map((x) => ({ ...x, pokemon: { ...x.pokemon } }));
    expect(computeTeamSignature(fuecocoTeam1)).toBe(computeTeamSignature(fuecocoTeam2));

    // 2. AutoBattleArena must NEVER use inline `= []` default parameters (which broke Auction every 50ms on setHud)
    const arenaSrc = readWorkspaceFile('src/components/draft/AutoBattleArena.tsx');
    expect(arenaSrc).toContain('EMPTY_ROLES');
    expect(arenaSrc).toContain('EMPTY_TEAM');
    expect(arenaSrc).not.toMatch(/selectedRoles\s*=\s*\[\]/);
    expect(arenaSrc).not.toMatch(/teamA\s*=\s*\[\]/);
    expect(arenaSrc).not.toMatch(/teamB\s*=\s*\[\]/);
    expect(arenaSrc).toContain('[activeRoundSig, roundIdx, roundPhase, isFinalResultsActive, replaySingleRound, battleSeed]');

    // 3. AuctionArenaPage memoizes hostTeam, guestTeam, and battleSeed cleanly above early returns
    const auctionSrc = readWorkspaceFile('src/pages/AuctionArenaPage.jsx');
    expect(auctionSrc).toContain('EMPTY_AUCTION_ROLES');
    expect(auctionSrc).toContain('stableHostTeam');
    expect(auctionSrc).toContain('stableGuestTeam');
    expect(auctionSrc).toContain('autoBattleSeed');

    // 4. SSR renders Fuecoco vs Sliggoo Auction Auto Battle cleanly with omitted selectedRoles
    const html = renderToStaticMarkup(
      React.createElement(AutoBattleArena, {
        teamA: [fuecocoTeam1[0]],
        teamB: [fuecocoTeam1[1]],
        player1Name: 'Player 1',
        player2Name: 'PokéBot',
        sourceMode: 'auction',
        battleSeed: 'a4925203-f605-4265-a7c9-7ec300c1093a:s:autobattle',
      })
    );
    expect(html).toContain('Fuecoco');
    expect(html).toContain('Sliggoo');
    expect(html).toContain('ROUND 1/1 • ROUND 1');
  });
});
