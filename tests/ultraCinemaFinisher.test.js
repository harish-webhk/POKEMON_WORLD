import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import {
  CINEMATIC_KO_STORAGE_KEY,
  FinisherParticlePool,
  MAX_IMPACT_FLASH_MS,
  ULTRA_FINISHER_TIMINGS,
  advanceUltraFinisherState,
  beginUltraFinisherSkip,
  computeStageCameraTransform,
  createUltraFinisherState,
  getCinematicKoMode,
  normalizeCinematicKoMode,
  resolveAdaptiveCallout,
  resolveTypeVfxProfile,
  setCinematicKoMode,
  subscribeCinematicKoMode,
} from '../src/lib/finisherCinematic.ts';
import FinisherCinematicOverlay from '../src/components/FinisherCinematicOverlay.tsx';
import Arena3DFinisherOverlay from '../src/components/Arena3DFinisherOverlay.tsx';
import BattleResultsScreen from '../src/components/draft/BattleResultsScreen.tsx';
import {
  SFX_MANIFEST,
  isNoBgmRoute,
  resolveCanonicalSfxKey,
} from '../src/lib/audioEngine.ts';
import {
  advanceKoFinisherState,
  createKoFinisherState,
} from '../src/three/arena3d/Arena3DKoFinisher.ts';

function readSrc(relPath) {
  return readFileSync(resolve(process.cwd(), relPath), 'utf8');
}

const WINNER_ACTOR = {
  side: 'p1',
  name: 'Mega Charizard X',
  pokemonId: 10034,
  baseSpeciesId: 6,
  artworkUrl:
    'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/10034.png',
  primaryType: 'fire',
  hpPct: 12,
  normX: 0.28,
  normY: 0.68,
};

const LOSER_ACTOR = {
  side: 'p2',
  name: 'Mewtwo',
  pokemonId: 150,
  baseSpeciesId: 150,
  artworkUrl:
    'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/150.png',
  primaryType: 'psychic',
  hpPct: 0,
  normX: 0.74,
  normY: 0.68,
};

describe('V2 "Ultra Cinema" Shared K.O. Finisher System (Auto Battle + Arena 3D)', () => {
  it('persists Cinematic K.O. preference in pl_cinematic_ko_mode with subscriber notifications', () => {
    expect(CINEMATIC_KO_STORAGE_KEY).toBe('pl_cinematic_ko_mode');
    expect(normalizeCinematicKoMode('full')).toBe('full');
    expect(normalizeCinematicKoMode('COMPACT')).toBe('compact');
    expect(normalizeCinematicKoMode('off')).toBe('off');
    expect(normalizeCinematicKoMode('invalid')).toBe('full');

    const store = new Map();
    const prevWindow = globalThis.window;
    globalThis.window = {
      localStorage: {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
      },
    };

    try {
      expect(getCinematicKoMode()).toBe('full');
      const seen = [];
      const unsub = subscribeCinematicKoMode((m) => seen.push(m));
      setCinematicKoMode('compact');
      expect(store.get('pl_cinematic_ko_mode')).toBe('compact');
      expect(getCinematicKoMode()).toBe('compact');
      setCinematicKoMode('off');
      expect(getCinematicKoMode()).toBe('off');
      unsub();
      setCinematicKoMode('full');
      expect(seen).toEqual(['compact', 'off']);
    } finally {
      globalThis.window = prevWindow;
    }
  });

  it('runs the full ~5.85s Match-End timeline with single <=65ms impact flash & reduced-motion safety', () => {
    expect(MAX_IMPACT_FLASH_MS).toBe(65);
    expect(ULTRA_FINISHER_TIMINGS.full.matchEnd.totalDuration).toBe(5.85);
    expect(ULTRA_FINISHER_TIMINGS.full.midRound.totalDuration).toBe(1.35);
    expect(ULTRA_FINISHER_TIMINGS.compact.matchEnd.totalDuration).toBe(2.9);
    expect(ULTRA_FINISHER_TIMINGS.compact.midRound.totalDuration).toBe(0.85);
    expect(ULTRA_FINISHER_TIMINGS.off.matchEnd.totalDuration).toBe(0.4);

    let st = createUltraFinisherState({
      koKey: 'match-1:2:ko',
      mode: 'full',
      isMatchEnd: true,
      reducedMotion: false,
      winner: WINNER_ACTOR,
      loser: LOSER_ACTOR,
      finishingMoveName: 'Blast Burn',
      finishingMoveType: 'fire',
      scoreLabel: '3 - 0',
      isPlayerWinner: true,
      isFlawlessSweep: true,
      isCritical: true,
    });

    expect(st.phase).toBe('anticipation_cutin');
    expect(st.timeScale).toBeCloseTo(0.55, 2);
    expect(st.canSkip).toBe(false);
    expect(st.impactFlashActive).toBe(false);

    // Step in 10ms increments across full 5.85s and verify exact phase sequence & flash duration
    const phasesSeen = [st.phase];
    let flashActiveSteps = 0;
    let flashTransitionsOn = 0;
    let prevFlash = false;

    for (let i = 0; i < 600 && !st.completed; i += 1) {
      st = advanceUltraFinisherState(st, 0.01, 1);
      if (phasesSeen[phasesSeen.length - 1] !== st.phase) {
        phasesSeen.push(st.phase);
      }
      if (st.impactFlashActive) {
        flashActiveSteps += 1;
        if (!prevFlash) flashTransitionsOn += 1;
      }
      prevFlash = st.impactFlashActive;
    }

    expect(st.completed).toBe(true);
    expect(phasesSeen).toEqual([
      'anticipation_cutin',
      'hitstop_impact',
      'slowmo_impact',
      'ko_recall',
      'dramatic_breath',
      'winner_spotlight',
      'fade_out',
    ]);
    // Photosensitivity guardrail: exactly ONE non-strobing flash window, <= 65ms!
    expect(flashTransitionsOn).toBe(1);
    expect(flashActiveSteps * 10).toBeLessThanOrEqual(70);

    // Reduced-motion mode NEVER triggers impactFlashActive or shakeAmount
    let rm = createUltraFinisherState({
      koKey: 'match-rm:2:ko',
      mode: 'full',
      isMatchEnd: true,
      reducedMotion: true,
      winner: WINNER_ACTOR,
      loser: LOSER_ACTOR,
    });
    for (let i = 0; i < 150; i += 1) {
      rm = advanceUltraFinisherState(rm, 0.02, 1);
      expect(rm.impactFlashActive).toBe(false);
      expect(rm.shakeAmount).toBe(0);
    }

    // Compact mode skips anticipation_cutin and impact flash completely (~2.9s)
    let cmp = createUltraFinisherState({
      koKey: 'match-cmp:2:ko',
      mode: 'compact',
      isMatchEnd: true,
      winner: WINNER_ACTOR,
      loser: LOSER_ACTOR,
    });
    expect(cmp.phase).toBe('hitstop_impact');
    for (let i = 0; i < 80 && !cmp.completed; i += 1) {
      cmp = advanceUltraFinisherState(cmp, 0.04, 1);
      expect(cmp.phase).not.toBe('anticipation_cutin');
      expect(cmp.impactFlashActive).toBe(false);
    }
    expect(cmp.completed).toBe(true);

    // Mid-round 'full' (~1.35s) skips cut-in, flash & winner_spotlight and settles cleanly
    let mid = createUltraFinisherState({
      koKey: 'match-mid:0:ko',
      mode: 'full',
      isMatchEnd: false,
      winner: WINNER_ACTOR,
      loser: LOSER_ACTOR,
    });
    expect(mid.phase).toBe('hitstop_impact');
    const midPhases = [mid.phase];
    for (let i = 0; i < 60 && !mid.completed; i += 1) {
      mid = advanceUltraFinisherState(mid, 0.03, 1);
      if (midPhases[midPhases.length - 1] !== mid.phase) midPhases.push(mid.phase);
      expect(mid.impactFlashActive).toBe(false);
    }
    expect(mid.completed).toBe(true);
    expect(midPhases).toEqual(['hitstop_impact', 'slowmo_impact', 'ko_recall', 'round_settle']);

    // 2x speed caps 'full' finisher pacing to <= 1.15x so cinema stays weighty
    let paced = createUltraFinisherState({
      koKey: 'match-pace:2:ko',
      mode: 'full',
      isMatchEnd: true,
      winner: WINNER_ACTOR,
      loser: LOSER_ACTOR,
    });
    paced = advanceUltraFinisherState(paced, 0.05, 2);
    expect(paced.elapsed).toBeCloseTo(0.05 * 1.15, 4);

    // Skip transitions Match-End cleanly through fade_out
    let skipSt = beginUltraFinisherSkip(paced);
    expect(skipSt.phase).toBe('fade_out');
    expect(skipSt.skippingOut).toBe(true);
    for (let i = 0; i < 10; i += 1) skipSt = advanceUltraFinisherState(skipSt, 0.04, 1);
    expect(skipSt.completed).toBe(true);
  });

  it('resolves adaptive callouts, viewport-clamped stage transforms, and bounded particle pools', () => {
    expect(
      resolveAdaptiveCallout({ isPlayerWinner: true, isMatchEnd: true, isFlawlessSweep: true })
        .eyebrow
    ).toBe('FLAWLESS SWEEP');
    expect(
      resolveAdaptiveCallout({ isPlayerWinner: true, isMatchEnd: true, winnerHpPct: 9 }).eyebrow
    ).toBe('CLUTCH FINISH');
    expect(
      resolveAdaptiveCallout({ isPlayerWinner: true, isMatchEnd: true, isCritical: true }).eyebrow
    ).toBe('CRITICAL K.O.');
    expect(
      resolveAdaptiveCallout({ isPlayerWinner: true, isMatchEnd: true, isSuperEffective: true })
        .eyebrow
    ).toBe('SUPER EFFECTIVE FINISH');
    expect(resolveAdaptiveCallout({ isPlayerWinner: true, isMatchEnd: true }).eyebrow).toBe(
      'MATCH VICTORY • CHAMPION'
    );
    expect(resolveAdaptiveCallout({ isPlayerWinner: false, isMatchEnd: true }).eyebrow).toBe(
      'DEFEAT'
    );

    // Viewport clamping prevents Mega/large sprites from clipping at 360x800 and 1280x720
    const spotlightState = {
      ...createUltraFinisherState({
        koKey: 'cam-1',
        mode: 'full',
        isMatchEnd: true,
        winner: { ...WINNER_ACTOR, normX: 0.05, normY: 0.9 },
        loser: LOSER_ACTOR,
      }),
      phase: 'winner_spotlight',
    };
    const mobileCam = computeStageCameraTransform(spotlightState, {
      stageW: 360,
      stageH: 225,
      isMobile: true,
    });
    expect(mobileCam.scale).toBeGreaterThan(1.1);
    expect(Math.abs(mobileCam.translateX)).toBeLessThanOrEqual(
      ((mobileCam.scale - 1) * 360) / 2
    );
    expect(mobileCam.hudOpacity).toBeLessThan(0.3);

    const rmCam = computeStageCameraTransform(
      { ...spotlightState, reducedMotion: true },
      { stageW: 1280, stageH: 720, isMobile: false }
    );
    expect(rmCam.scale).toBe(1);
    expect(rmCam.translateX).toBe(0);
    expect(rmCam.translateY).toBe(0);

    // Particle pool caps strictly <= 45 on mobile and <= 110 on desktop
    expect(new FinisherParticlePool(true).maxParticles).toBe(45);
    expect(new FinisherParticlePool(false).maxParticles).toBe(110);

    // Type VFX families resolve cleanly
    expect(resolveTypeVfxProfile('fire').family).toBe('fire');
    expect(resolveTypeVfxProfile('ice').family).toBe('water');
    expect(resolveTypeVfxProfile('electric').family).toBe('electric');
    expect(resolveTypeVfxProfile('ghost').family).toBe('psychic');
    expect(resolveTypeVfxProfile('fighting').family).toBe('fighting');
    expect(resolveTypeVfxProfile('grass').family).toBe('grass');
  });

  it('registers zero-ring procedural audio SFX without re-enabling BGM in Draft, Auction, or Arena 3D', () => {
    for (const key of ['sfx-slowmo-bass-drop', 'sfx-pokeball-recall', 'sfx-crowd-swell']) {
      const entry = SFX_MANIFEST[key];
      expect(entry).toBeTruthy();
      expect(entry.proceduralOnly).toBe(true);
      expect(entry.dryBus).toBe(true);
      expect(entry.url).toBe('');
      expect(resolveCanonicalSfxKey(key)).toBe(key);
    }

    // Strict BGM suppression lock remains intact on every draft/auction/battle route
    expect(isNoBgmRoute('/draft/abc-123')).toBe(true);
    expect(isNoBgmRoute('/auction/xyz-789')).toBe(true);
    expect(isNoBgmRoute('/arena-3d/battle')).toBe(true);
    expect(isNoBgmRoute('/arena-3d/results')).toBe(true);
  });

  it('renders FinisherCinematicOverlay, Arena3DFinisherOverlay, and BattleResultsScreen cleanly via SSR', () => {
    // 1. Cut-in banner
    const cutinHtml = renderToStaticMarkup(
      React.createElement(FinisherCinematicOverlay, {
        mode: 'auto-battle',
        cinematicMode: 'full',
        phase: 'anticipation_cutin',
        isMatchEnd: true,
        canSkip: false,
        winnerName: 'Mega Charizard X',
        winnerPokemonId: 10034,
        winnerBaseSpeciesId: 6,
        finishingMoveName: 'Blast Burn',
        finishingMoveType: 'fire',
        isPlayerWinner: true,
        winnerSide: 'p1',
      })
    );
    expect(cutinHtml).toContain('finisher-cutin-banner');
    expect(cutinHtml).toContain('MEGA CHARIZARD X — BLAST BURN!');

    // 2. Single impact frame (present when impactFlashActive && !reducedMotion, omitted under reducedMotion)
    const impactHtml = renderToStaticMarkup(
      React.createElement(FinisherCinematicOverlay, {
        mode: 'auto-battle',
        cinematicMode: 'full',
        phase: 'hitstop_impact',
        isMatchEnd: true,
        canSkip: false,
        impactFlashActive: true,
        reducedMotion: false,
        winnerName: 'Mega Charizard X',
        finishingMoveName: 'Blast Burn',
        finishingMoveType: 'fire',
        calloutTag: 'CRITICAL HIT',
        isPlayerWinner: true,
      })
    );
    expect(impactHtml).toContain('finisher-impact-frame');
    expect(impactHtml).toContain('CRITICAL HIT');

    const impactReducedHtml = renderToStaticMarkup(
      React.createElement(FinisherCinematicOverlay, {
        mode: 'auto-battle',
        cinematicMode: 'full',
        phase: 'hitstop_impact',
        isMatchEnd: true,
        canSkip: false,
        impactFlashActive: true,
        reducedMotion: true,
        winnerName: 'Mega Charizard X',
        finishingMoveName: 'Blast Burn',
        isPlayerWinner: true,
      })
    );
    expect(impactReducedHtml).not.toContain('finisher-impact-frame');
    expect(impactReducedHtml).not.toContain('finisher-speedlines');

    // 3. Auto Battle Recall Vortex + K.O.! stamp + Skip button
    const recallHtml = renderToStaticMarkup(
      React.createElement(FinisherCinematicOverlay, {
        mode: 'auto-battle',
        cinematicMode: 'full',
        phase: 'ko_recall',
        isMatchEnd: true,
        canSkip: true,
        recallProgress: 0.5,
        winnerName: 'Mega Charizard X',
        loserName: 'Mewtwo',
        isPlayerWinner: true,
        onSkip: vi.fn(),
      })
    );
    expect(recallHtml).toContain('finisher-recall-vortex');
    expect(recallHtml).toContain('K.O.!');
    expect(recallHtml).toContain('MEWTWO RECALLED');
    expect(recallHtml).toContain('Tap / SPACE to Skip');

    // 4. Winner Spotlight with Adaptive Eyebrow & HP% ribbon + Arena3DFinisherOverlay delegation
    const arenaWinHtml = renderToStaticMarkup(
      React.createElement(Arena3DFinisherOverlay, {
        phase: 'winner_spotlight',
        isMatchEnd: true,
        canSkip: true,
        winnerName: 'Lugia',
        winnerHpPct: 12,
        finishingMoveName: 'Aeroblast',
        finishingMoveType: 'flying',
        scoreLabel: '3 - 0',
        eyebrowLabel: 'FLAWLESS SWEEP',
        isPlayerWinner: true,
        winnerSide: 'A',
        onSkip: vi.fn(),
      })
    );
    expect(arenaWinHtml).toContain('arena-3d-finisher-overlay');
    expect(arenaWinHtml).toContain('FLAWLESS SWEEP');
    expect(arenaWinHtml).toContain('LUGIA WINS!');
    expect(arenaWinHtml).toContain('FINISH: AEROBLAST • 3 - 0 • 12% HP LEFT');

    // 5. Arena 3D compact & off modes work in Arena3DKoFinisher
    let a3Compact = createKoFinisherState({
      koId: 'a3-compact',
      isMatchEnd: true,
      cinematicMode: 'compact',
      winner: { side: 'A', displayName: 'Lugia', pokemonId: 249, position: { x: 260, y: 290 } },
      loser: { side: 'B', displayName: 'Gengar', pokemonId: 94, position: { x: 740, y: 290 } },
      isPlayerWinner: true,
    });
    expect(a3Compact.impactFlashActive).toBe(false);
    for (let i = 0; i < 70 && !a3Compact.completed; i += 1) {
      a3Compact = advanceKoFinisherState(a3Compact, 0.05);
    }
    expect(a3Compact.completed).toBe(true);

    // 6. BattleResultsScreen renders finishing move, last defeated & adaptive callout badge
    const resultsHtml = renderToStaticMarkup(
      React.createElement(BattleResultsScreen, {
        results: {
          player1Name: 'Ash',
          player2Name: 'Gary',
          p1Wins: 3,
          p2Wins: 0,
          rounds: [],
          playOfMatch: { fighter: 'Charizard', move: 'Blast Burn', damage: 340 },
          finishingMoveName: 'Blast Burn',
          finishingMoveType: 'fire',
          lastDefeatedName: 'Blastoise',
          calloutBadge: 'FLAWLESS SWEEP',
        },
        onReplayAll: vi.fn(),
        onNewDraft: vi.fn(),
      })
    );
    expect(resultsHtml).toContain('FLAWLESS SWEEP');
    expect(resultsHtml).toContain('results-finishing-blow-pill');
    expect(resultsHtml).toContain('Blast Burn');
    expect(resultsHtml).toContain('Blastoise');
  });

  it('wires Settings pill, AutoBattleArena pendingMatchResultRef lock, and shared overlay cleanly', () => {
    const settingsSrc = readSrc('src/components/home/HubSettingsCompanionModal.tsx');
    expect(settingsSrc).toContain('Cinematic K.O.');
    expect(settingsSrc).toContain('cinematic-ko-option-');

    const autoSrc = readSrc('src/components/draft/AutoBattleArena.tsx');
    expect(autoSrc).toContain('FinisherCinematicOverlay');
    expect(autoSrc).toContain('pendingMatchResultRef');
    expect(autoSrc).toContain('sfx-slowmo-bass-drop');
    expect(autoSrc).toContain('sfx-pokeball-recall');
    expect(autoSrc).toContain('sfx-crowd-swell');

    const arena3dSrc = readSrc('src/components/arena2d/Arena2DLiveBattle.jsx');
    expect(arena3dSrc).toContain('sfx-slowmo-bass-drop');
    expect(arena3dSrc).toContain('sfx-pokeball-recall');
    expect(arena3dSrc).toContain('sfx-crowd-swell');
    expect(arena3dSrc).toContain('getCinematicKoMode');
  });
});
