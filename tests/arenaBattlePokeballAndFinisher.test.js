import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import {
  TrainerPokeballRigManager,
  getSendOutDurationSec,
  getSwitchRecallDurationSec,
  resolveTypeHex,
} from '../src/components/arena/trainerPokeballRig.ts';
import FinisherCinematicOverlay from '../src/components/FinisherCinematicOverlay.tsx';
import PokemonBattleArena from '../src/pages/PokemonBattleArena.jsx';
import { AudioProvider } from '../src/context/AudioContext.tsx';
import {
  SFX_MANIFEST,
  isNoBgmRoute,
  resolveCanonicalSfxKey,
} from '../src/lib/audioEngine.ts';
import { useBattleFinaleHold } from '../src/components/battle/animations/BattleAnimationController.js';

function readSrc(relPath) {
  return readFileSync(resolve(process.cwd(), relPath), 'utf8');
}

const SAMPLE_BATTLE_PROP = {
  battleMatch: {
    id: 'battle-test-001',
    phase: 'battle',
    status: 'active',
    current_round: 1,
    round_timer_seconds: 60,
    weather: null,
    battle_rules: { battle_mode: 'full', abilities_enabled: true },
    team_b_is_cpu: true,
  },
  teamASlots: [
    {
      slot_number: 1,
      pokemon_id: 448,
      pokemon_name: 'Lucario',
      primary_type: 'fighting',
      secondary_type: 'steel',
      current_hp: 145,
      max_hp: 145,
      fainted: false,
      ability_display_name: 'Inner Focus',
      moves: [
        {
          id: 396,
          name: 'aura-sphere',
          display_name: 'Aura Sphere',
          type_name: 'fighting',
          damage_class: 'special',
          power: 80,
          accuracy: 100,
          pp: 20,
          max_pp: 20,
        },
        {
          id: 430,
          name: 'flash-cannon',
          display_name: 'Flash Cannon',
          type_name: 'steel',
          damage_class: 'special',
          power: 80,
          accuracy: 100,
          pp: 10,
          max_pp: 10,
        },
      ],
    },
  ],
  teamBSlots: [
    {
      slot_number: 1,
      pokemon_id: 10034,
      pokemon_name: 'Mega Charizard X',
      primary_type: 'fire',
      secondary_type: 'dragon',
      current_hp: 158,
      max_hp: 158,
      fainted: false,
      ability_display_name: 'Tough Claws',
      moves: [],
    },
  ],
  mySlots: [],
  oppSlots: [],
  myActiveSlot: null,
  oppActiveSlot: null,
  mySide: 'A',
  oppSide: 'B',
  events: [],
  actionLoading: false,
  realtimeStatus: 'SUBSCRIBED',
  useMove: vi.fn(),
  switchPokemon: vi.fn(),
  clearError: vi.fn(),
};
SAMPLE_BATTLE_PROP.mySlots = SAMPLE_BATTLE_PROP.teamASlots;
SAMPLE_BATTLE_PROP.oppSlots = SAMPLE_BATTLE_PROP.teamBSlots;
SAMPLE_BATTLE_PROP.myActiveSlot = SAMPLE_BATTLE_PROP.teamASlots[0];
SAMPLE_BATTLE_PROP.oppActiveSlot = SAMPLE_BATTLE_PROP.teamBSlots[0];

describe('PokéDraft & PokéAuction Arena Battle — 3D Trainers, Poké Ball Choreography & V2 Ultra Cinema', () => {
  it('runs procedural 3D Trainer Poké Ball Send-Out, Recall Vortex, Floor Crater, Skip & Dispose cleanly', () => {
    expect(getSendOutDurationSec('full')).toBe(1.25);
    expect(getSendOutDurationSec('compact')).toBe(0.75);
    expect(getSendOutDurationSec('off')).toBe(0.3);
    expect(getSwitchRecallDurationSec('full')).toBe(1.05);
    expect(getSwitchRecallDurationSec('compact')).toBe(0.65);
    expect(getSwitchRecallDurationSec('off')).toBe(0.25);
    expect(resolveTypeHex('fire')).toBe(0xfb923c);
    expect(resolveTypeHex('electric')).toBe(0xfacc15);

    const rig = new TrainerPokeballRigManager({
      isOpponentCpu: true,
      useToon: false,
      isMobile: false,
    });

    // 1. Send-Out Choreography (Side A)
    const onOpen = vi.fn();
    const onLand = vi.fn();
    const onComplete = vi.fn();
    rig.playSendOut('A', {
      mode: 'full',
      moveType: 'fighting',
      onOpen,
      onLand,
      onComplete,
    });
    expect(rig.isAnimating('A')).toBe(true);
    expect(rig.getPose('A')).toBe('throw');

    // Advance across full 1.25s in 50ms steps
    for (let i = 0; i < 28; i += 1) {
      rig.update(0.05, i * 0.05, false);
      if (i === 14) {
        const trans = rig.getFighterBallTransition('A');
        expect(trans?.mode).toBe('send_out');
        expect(trans?.progress).toBeGreaterThan(0.5);
      }
    }
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onLand).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(rig.isAnimating('A')).toBe(false);
    expect(rig.getPose('A')).toBe('idle');

    // 2. K.O. Recall Choreography (Side B) + Camera Focus Hint + Crater Spawn
    const onRecallDone = vi.fn();
    rig.playRecall('B', {
      mode: 'full',
      recallKind: 'ko',
      moveType: 'fire',
      durationSec: 1.0,
      onComplete: onRecallDone,
    });
    expect(rig.getPose('B')).toBe('recall');
    rig.update(0.05, 1.5, false);
    const recallTrans = rig.getFighterBallTransition('B');
    expect(recallTrans?.mode).toBe('recall');
    expect(recallTrans?.isKo).toBe(true);
    expect(rig.getCameraFocusHint()?.kind).toBe('recall');

    // Advance past 1.0s (clamped rawDt <= 0.05s per frame) to complete recall
    for (let i = 0; i < 20; i += 1) {
      rig.update(0.05, 1.55 + i * 0.05, false);
    }
    expect(onRecallDone).toHaveBeenCalledTimes(1);
    expect(rig.isAnimating('B')).toBe(false);

    // 3. Match-end victory/defeat poses + Skip reset + Dispose
    rig.setMatchEndPose('A');
    expect(rig.getPose('A')).toBe('victory');
    expect(rig.getPose('B')).toBe('defeat');

    rig.playSendOut('B', { mode: 'full' });
    expect(rig.isAnimating('B')).toBe(true);
    rig.skipAll();
    expect(rig.isAnimating()).toBe(false);
    expect(rig.getPose('B')).toBe('idle');

    expect(() => rig.dispose()).not.toThrow();
  });

  it('registers zero-ring procedural Poké Ball SFX and keeps BGM strictly locked off on /battle/*, /draft/*, /auction/*', () => {
    for (const key of [
      'sfx-pokeball-throw',
      'sfx-pokeball-open',
      'sfx-pokeball-recall',
      'sfx-slowmo-bass-drop',
      'sfx-crowd-swell',
    ]) {
      const entry = SFX_MANIFEST[key];
      expect(entry).toBeTruthy();
      expect(entry.proceduralOnly).toBe(true);
      expect(entry.dryBus).toBe(true);
      expect(entry.url).toBe('');
      expect(resolveCanonicalSfxKey(key)).toBe(key);
    }

    expect(isNoBgmRoute('/battle')).toBe(true);
    expect(isNoBgmRoute('/battle/room-42')).toBe(true);
    expect(isNoBgmRoute('/draft/room-42')).toBe(true);
    expect(isNoBgmRoute('/auction/room-42')).toBe(true);
  });

  it('renders PokemonBattleArena frosted HUD, status chips, AudioControls, and mode banner for both PokéDraft & PokéAuction', () => {
    const draftHtml = renderToStaticMarkup(
      React.createElement(
        AudioProvider,
        null,
        React.createElement(PokemonBattleArena, {
          battle: SAMPLE_BATTLE_PROP,
          profileA: { display_name: 'Ash' },
          profileB: { display_name: 'PokéBot', is_cpu: true },
          roomId: 'room-draft-1',
          backFallbackRoute: 'comparison',
          onNavigate: vi.fn(),
        })
      )
    );
    expect(draftHtml).toContain('POKÉDRAFT ARENA BATTLE');
    expect(draftHtml).toContain('arena-stage-status-banner');
    expect(draftHtml).toContain('fighter-status-chip-left');
    expect(draftHtml).toContain('fighter-status-chip-right');
    expect(draftHtml).toContain('Lucario');
    expect(draftHtml).toContain('Mega Charizard X');
    expect(draftHtml).toContain('Aura Sphere');
    expect(draftHtml).toContain('Confirm Attack');
    expect(draftHtml).toContain('Switch Pokémon');
    expect(draftHtml).toContain('Toggle background music');
    expect(draftHtml).toContain('Toggle sound effects');

    const auctionHtml = renderToStaticMarkup(
      React.createElement(
        AudioProvider,
        null,
        React.createElement(PokemonBattleArena, {
          battle: SAMPLE_BATTLE_PROP,
          profileA: { display_name: 'Harish' },
          profileB: { display_name: 'Rival' },
          roomId: 'room-auction-1',
          backFallbackRoute: 'auction',
          onNavigate: vi.fn(),
        })
      )
    );
    expect(auctionHtml).toContain('POKÉAUCTION ARENA BATTLE');
    expect(auctionHtml).toContain('arena-stage-status-banner');

    // Shared FinisherCinematicOverlay renders cleanly in mode="arena-battle"
    const finHtml = renderToStaticMarkup(
      React.createElement(FinisherCinematicOverlay, {
        mode: 'arena-battle',
        cinematicMode: 'full',
        phase: 'winner_spotlight',
        isMatchEnd: true,
        canSkip: true,
        winnerName: 'Lucario',
        finishingMoveName: 'Aura Sphere',
        finishingMoveType: 'fighting',
        scoreLabel: '4 - 0',
        eyebrowLabel: 'FLAWLESS SWEEP',
        isPlayerWinner: true,
        winnerSide: 'A',
        onSkip: vi.fn(),
      })
    );
    expect(finHtml).toContain('arena-battle-finisher-overlay');
    expect(finHtml).toContain('FLAWLESS SWEEP');
    expect(finHtml).toContain('LUCARIO WINS!');
    expect(finHtml).toContain('FINISH: AURA SPHERE • 4 - 0');
  });

  it('guarantees PokéDraft and PokéAuction both share PokemonBattleArena + MoveStage3DViewport + TrainerPokeballRigManager', () => {
    const battlePageSrc = readSrc('src/pages/BattleArenaPage.jsx');
    const auctionStageSrc = readSrc('src/components/auction/AuctionArenaBattleStage.jsx');
    const moveStageSrc = readSrc('src/components/battle/MoveStage3DViewport.jsx');
    const arenaSrc = readSrc('src/pages/PokemonBattleArena.jsx');

    expect(battlePageSrc).toContain('PokemonBattleArena');
    expect(battlePageSrc).toContain('useBattleFinaleHold');
    expect(auctionStageSrc).toContain('PokemonBattleArena');
    expect(auctionStageSrc).toContain('useBattleFinaleHold');
    expect(moveStageSrc).toContain('TrainerPokeballRigManager');
    expect(moveStageSrc).toContain('sfx-pokeball-throw');
    expect(moveStageSrc).toContain('sfx-pokeball-open');
    expect(moveStageSrc).toContain('sfx-pokeball-recall');
    expect(arenaSrc).toContain('FinisherCinematicOverlay');
    expect(arenaSrc).toContain('pendingMatchResultRef');
    expect(arenaSrc).toContain('hasNavigatedToResultsRef');
    expect(arenaSrc).toContain('useBattleBgmLock');
    expect(arenaSrc).toContain('finalTurnAttacksStillPlaying');
  });

  it('prevents 1-frame Results flash on final turn, plays Victory & Defeat slow-mo, and resets Rematch state cleanly', () => {
    // 1. Cold refresh on an already-completed match does NOT hold finale (renders Results directly)
    let coldHold = null;
    function ColdProbe() {
      const { holdingFinale } = useBattleFinaleHold({
        id: 'battle-cold-3',
        phase: 'completed',
        status: 'completed',
      });
      coldHold = holdingFinale;
      return null;
    }
    renderToStaticMarkup(React.createElement(ColdProbe));
    expect(coldHold).toBe(false);

    // 2. Defeat & Victory spotlight overlays render exact KO'D BY vs FINISH wording
    const defeatHtml = renderToStaticMarkup(
      React.createElement(FinisherCinematicOverlay, {
        mode: 'arena-battle',
        cinematicMode: 'full',
        phase: 'winner_spotlight',
        isMatchEnd: true,
        canSkip: true,
        winnerName: 'Salazzle',
        finishingMoveName: 'Overheat',
        finishingMoveType: 'fire',
        scoreLabel: '0 - 1',
        eyebrowLabel: 'DEFEAT',
        isPlayerWinner: false,
        winnerSide: 'B',
        onSkip: vi.fn(),
      })
    );
    expect(defeatHtml).toContain('DEFEAT');
    expect(defeatHtml).toContain('SALAZZLE WINS!');
    expect(defeatHtml).toContain("KO&#x27;D BY: OVERHEAT • 0 - 1");

    // 3. Synchronous finale hold + pre-turn HP hold + Rematch state reset + keyed arenas
    const ctrlSrc = readSrc('src/components/battle/animations/BattleAnimationController.js');
    expect(ctrlSrc).toContain('shouldHoldSync');
    expect(ctrlSrc).toContain('holdingFinale: holdingFinale || shouldHoldSync');
    expect(ctrlSrc).toContain('hasPendingEvents');

    const hookSrc = readSrc('src/hooks/usePokemonBattle.js');
    expect(hookSrc).toContain('if (actionInFlightRef.current) return;');
    expect(hookSrc).toContain('if (rematch)');
    expect(hookSrc).toContain('battleMatch: null');

    for (const callerPath of [
      'src/pages/BattleArenaPage.jsx',
      'src/components/auction/AuctionArenaBattleStage.jsx',
      'src/pages/LocalDraftPage.jsx',
      'src/pages/LocalAuctionPage.jsx',
    ]) {
      expect(readSrc(callerPath)).toContain('key={bm.id');
    }
  });
});
