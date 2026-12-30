import { describe, expect, it } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import {
  isBattleAudioMuted,
  playBeamImpactCrash,
  playChargeWhoosh,
  playDefeatSting,
  playVictoryFanfare,
  setBattleAudioMuted,
  toggleBattleAudioMuted,
} from '../src/lib/battleAudio.ts';
import ProMaxClashCanvas from '../src/components/battle/clash/ProMaxClashCanvas.tsx';
import CardClashArena from '../src/components/battle/clash/CardClashArena.jsx';
import {
  CLASH_PHASES,
  buildClashSequenceKey,
  markClashPlayed,
} from '../src/components/battle/clash/CardClashAnimationController.js';
import ClassicVictoryScreen from '../src/components/draft/ClassicVictoryScreen.tsx';
import ClassicDefeatScreen from '../src/components/draft/ClassicDefeatScreen.tsx';
import ClassicBattleView from '../src/components/battle/classic/ClassicBattleView.jsx';

const SAMPLE_MATCHUPS = [
  {
    role: 'ACE',
    pokemonA: { pokemon_id: 6, pokemon_name: 'Charizard', primary_type: 'fire' },
    pokemonB: { pokemon_id: 94, pokemon_name: 'Gengar', primary_type: 'ghost' },
    scoreA: 142,
    scoreB: 100,
    winner: 'A',
  },
  {
    role: 'SWEEPER',
    pokemonA: { pokemon_id: 448, pokemon_name: 'Lucario', primary_type: 'fighting' },
    pokemonB: { pokemon_id: 65, pokemon_name: 'Alakazam', primary_type: 'psychic' },
    scoreA: 128,
    scoreB: 112,
    winner: 'A',
  },
  {
    role: 'TANK',
    pokemonA: { pokemon_id: 143, pokemon_name: 'Snorlax', primary_type: 'normal' },
    pokemonB: { pokemon_id: 242, pokemon_name: 'Blissey', primary_type: 'normal' },
    scoreA: 115,
    scoreB: 132,
    winner: 'B',
  },
  {
    role: 'SUPPORT',
    pokemonA: { pokemon_id: 700, pokemon_name: 'Sylveon', primary_type: 'fairy' },
    pokemonB: { pokemon_id: 908, pokemon_name: 'Meowscarada', primary_type: 'grass' },
    scoreA: 120,
    scoreB: 108,
    winner: 'A',
  },
];

describe('PokéDraft // Classic Battle — Pro Max Cinematic Upgrade', () => {
  it('provides safe Web Audio Pro Max SFX synthesis and mute state helpers', () => {
    setBattleAudioMuted(false);
    expect(isBattleAudioMuted()).toBe(false);
    expect(toggleBattleAudioMuted()).toBe(true);
    expect(isBattleAudioMuted()).toBe(true);
    expect(playChargeWhoosh(1)).toBe(false);
    expect(playBeamImpactCrash(1.2)).toBe(false);
    expect(playVictoryFanfare()).toBe(false);
    expect(playDefeatSting()).toBe(false);
    setBattleAudioMuted(false);
    // Safe in Node/SSR environment where window.AudioContext is undefined
    expect(() => playChargeWhoosh(1)).not.toThrow();
    expect(() => playBeamImpactCrash(1.3)).not.toThrow();
    expect(() => playVictoryFanfare()).not.toThrow();
    expect(() => playDefeatSting()).not.toThrow();
  });

  it('renders ProMaxClashCanvas cleanly and respects prefers-reduced-motion', () => {
    const activeHtml = renderToStaticMarkup(
      React.createElement(ProMaxClashCanvas, {
        phase: CLASH_PHASES.IMPACT,
        winnerSide: 'left',
        attackColor: '#f97316',
        coreColor: '#fef08a',
        reducedMotion: false,
      })
    );
    expect(activeHtml).toContain('data-testid="promax-clash-canvas"');

    const reducedHtml = renderToStaticMarkup(
      React.createElement(ProMaxClashCanvas, {
        phase: CLASH_PHASES.IMPACT,
        winnerSide: 'left',
        reducedMotion: true,
      })
    );
    expect(reducedHtml).toBe('');
  });

  it('renders 3D perspective stage, ProMaxClashCanvas, and margin delta badge inside CardClashArena', () => {
    const key = buildClashSequenceKey({
      battleSessionId: 'promax-ssr-test',
      roundId: 4,
      leftName: 'Charizard',
      rightName: 'Gengar',
      leftStat: 142,
      rightStat: 100,
      winnerSide: 'left',
    });
    markClashPlayed(key);

    const html = renderToStaticMarkup(
      React.createElement(CardClashArena, {
        battleSessionId: 'promax-ssr-test',
        roundId: 4,
        roundLabel: 'Round 4 of 6 · Attack',
        statLabel: 'ATK',
        leftPlayer: {
          name: 'Player 1',
          pokemon: { display_name: 'Charizard', primary_type: 'fire' },
          statValue: 142,
        },
        rightPlayer: {
          name: 'PokéBot',
          pokemon: { display_name: 'Gengar', primary_type: 'ghost' },
          statValue: 100,
        },
        winnerSide: 'left',
        isRevealed: true,
        actionButton: { label: 'Next Round', onClick: () => {} },
      })
    );

    expect(html).toContain('perspective:1200px');
    expect(html).toContain('transform-style:preserve-3d');
    expect(html).toContain('data-testid="promax-clash-canvas"');
    expect(html).toContain('data-testid="clash-delta-pill"');
    expect(html).toContain('OVERPOWERED! +42');
    expect(html).not.toContain('Arena 2D');
  });

  it('renders Pro Max ClassicVictoryScreen matching the gold celebration reference', () => {
    const html = renderToStaticMarkup(
      React.createElement(ClassicVictoryScreen, {
        nameA: 'Player 1',
        nameB: 'PokéBot',
        scoreA: 4,
        scoreB: 2,
        stars: 3,
        matchups: SAMPLE_MATCHUPS,
        mvpDuel: {
          pokemonName: 'Charizard',
          role: 'ACE',
          score: 142,
          diff: 42,
          trainer: 'Player 1',
          pokemon: SAMPLE_MATCHUPS[0].pokemonA,
        },
        xpEarned: 250,
        coinsEarned: 150,
        onRematch: () => {},
        onBackToDraft: () => {},
        onReplay: () => {},
        onExit: () => {},
      })
    );

    expect(html).toContain('data-testid="classic-battle-results"');
    expect(html).toContain('data-result-theme="victory"');
    expect(html).toContain('data-testid="victory-fireworks-canvas"');
    expect(html).toContain('VICTORY • 3 / 3 STARS');
    expect(html).toContain('PLAYER 1 WINS! 4 — 2');
    expect(html).toContain('MATCH MVP: CHARIZARD');
    expect(html).toContain('REWARDS UNLOCKED: +250 TRAINER XP • +150 POKÉCOINS');
    expect(html).toContain('PLAY AGAIN');
    expect(html).toContain('BACK TO DRAFT');
    expect(html).not.toContain('Arena 2D');
  });

  it('renders Pro Max ClassicDefeatScreen matching the moody crimson storm reference', () => {
    const html = renderToStaticMarkup(
      React.createElement(ClassicDefeatScreen, {
        nameA: 'Player 1',
        nameB: 'PokéBot (Normal)',
        scoreA: 2,
        scoreB: 4,
        stars: 1,
        matchups: SAMPLE_MATCHUPS,
        xpEarned: 50,
        onRematch: () => {},
        onBackToDraft: () => {},
        onReplay: () => {},
        onExit: () => {},
      })
    );

    expect(html).toContain('data-testid="classic-battle-results"');
    expect(html).toContain('data-result-theme="defeat"');
    expect(html).toContain('data-testid="defeat-storm-canvas"');
    expect(html).toContain('DEFEAT • 1 / 3 STARS');
    expect(html).toContain('POKÉBOT (NORMAL) WINS • 2 — 4');
    expect(html).toContain('Close battle! Adjust your draft lineup and strike back stronger.');
    expect(html).toContain('+50 PARTICIPATION XP');
    expect(html).toContain('REMATCH NOW');
    expect(html).toContain('NEW DRAFT');
    expect(html).not.toContain('Arena 2D');
  });

  it('integrates mobile-safe responsive strips and switches Victory vs Defeat screens inside ClassicBattleView', () => {
    const strongTeam = [
      {
        pokemon_id: 6,
        pokemon_name: 'Charizard',
        primary_type: 'fire',
        base_stats: { hp: 120, attack: 140, defense: 110, special_attack: 145, special_defense: 110, speed: 130 },
      },
      {
        pokemon_id: 448,
        pokemon_name: 'Lucario',
        primary_type: 'fighting',
        base_stats: { hp: 110, attack: 145, defense: 100, special_attack: 140, special_defense: 100, speed: 125 },
      },
    ];
    const weakTeam = [
      {
        pokemon_id: 10,
        pokemon_name: 'Caterpie',
        primary_type: 'bug',
        base_stats: { hp: 45, attack: 30, defense: 35, special_attack: 20, special_defense: 20, speed: 45 },
      },
      {
        pokemon_id: 13,
        pokemon_name: 'Weedle',
        primary_type: 'bug',
        base_stats: { hp: 40, attack: 35, defense: 30, special_attack: 20, special_defense: 20, speed: 50 },
      },
    ];

    const activeHtml = renderToStaticMarkup(
      React.createElement(ClassicBattleView, {
        resolvedTeamA: strongTeam,
        resolvedTeamB: weakTeam,
        nameA: 'Player 1',
        nameB: 'PokéBot',
        battleSessionId: 'promax-active-ssr',
        onBackToDraft: () => {},
        onExit: () => {},
      })
    );
    expect(activeHtml).toContain('min-h-dvh');
    expect(activeHtml).toContain('overflow-x-hidden');
    expect(activeHtml).toContain('POKÉDRAFT // CLASSIC BATTLE');
    expect(activeHtml).toContain('lg:hidden');

    const victoryHtml = renderToStaticMarkup(
      React.createElement(ClassicBattleView, {
        resolvedTeamA: strongTeam,
        resolvedTeamB: weakTeam,
        nameA: 'Player 1',
        nameB: 'PokéBot',
        isCpuMatch: true,
        initialComplete: true,
        onRematch: () => {},
        onExit: () => {},
      })
    );
    expect(victoryHtml).toContain('data-result-theme="victory"');

    const defeatHtml = renderToStaticMarkup(
      React.createElement(ClassicBattleView, {
        resolvedTeamA: weakTeam,
        resolvedTeamB: strongTeam,
        nameA: 'Player 1',
        nameB: 'PokéBot',
        isCpuMatch: true,
        initialComplete: true,
        onRematch: () => {},
        onExit: () => {},
      })
    );
    expect(defeatHtml).toContain('data-result-theme="defeat"');
  });
});
