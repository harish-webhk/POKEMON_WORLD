import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  isComparisonSfxEnabled,
  playAttackHit,
  playDefeatCue,
  playRoundWinCue,
  resetComparisonSfxCooldownForTests,
} from '../src/audio/comparisonSfx.ts';
import {
  CLASSIC_SFX_COOLDOWN_MS,
  CLASSIC_SFX_GAIN_CAP,
  isBattleAudioMuted,
  playClassicCardReveal,
  playClassicRoundLoss,
  playClassicRoundWin,
  playClassicUiClick,
  resetClassicAudioCooldownsForTests,
  setBattleAudioMuted,
} from '../src/lib/battleAudio.ts';
import { audioEngine } from '../src/lib/audioEngine.ts';
import { getClashTimelineSteps } from '../src/components/battle/clash/CardClashAnimationController.js';

const readSrc = (rel) => readFileSync(resolve(process.cwd(), rel), 'utf8');

describe('PokéDraft Classic Battle (/comparison/*) — Game-Style Attack & Defeat SFX (No Blasts)', () => {
  beforeEach(() => {
    resetClassicAudioCooldownsForTests();
    resetComparisonSfxCooldownForTests();
    setBattleAudioMuted(false);
  });

  it('hooks src/audio/comparisonSfx.ts directly into CardClashAnimationController, battleAudio, and ClassicBattleView with zero blast triggers', () => {
    const compSfxSrc = readSrc('src/audio/comparisonSfx.ts');
    expect(compSfxSrc).toContain('export function playAttackHit(');
    expect(compSfxSrc).toContain('export function playDefeatCue(');
    expect(compSfxSrc).toContain('export function playRoundWinCue(');
    expect(compSfxSrc).not.toContain('createBufferSource');
    expect(compSfxSrc).not.toContain('voiceNoise');

    const controllerSrc = readSrc('src/components/battle/clash/CardClashAnimationController.js');
    expect(controllerSrc).toContain("from '../../../audio/comparisonSfx.ts'");
    expect(controllerSrc).toContain('playChargeTick(0.14)');
    expect(controllerSrc).toContain('playAttackHit(0.24)');
    expect(controllerSrc).toContain('playDefeatCue(0.2)');
    expect(controllerSrc).toContain('playRoundWinCue(0.18)');
    expect(controllerSrc).not.toContain('playBeamImpactCrash');
    expect(controllerSrc).not.toContain('playChargeWhoosh');
    expect(controllerSrc).not.toContain('clashShatter');
    expect(controllerSrc).not.toContain('clashCrack');
    expect(controllerSrc).not.toContain('clashImpact');
    expect(controllerSrc).not.toContain('clashSwoosh');

    const battleAudioSrc = readSrc('src/lib/battleAudio.ts');
    expect(battleAudioSrc).toContain("from '../audio/comparisonSfx.ts'");
    expect(battleAudioSrc).toContain('playAttackHit(0.22)');
    expect(battleAudioSrc).toContain('playDefeatCue(0.2)');
    expect(battleAudioSrc).toContain('playRoundWinCue(0.18)');
    expect(battleAudioSrc).not.toContain('beamClash');
    expect(battleAudioSrc).not.toContain('hitHeavy');
    expect(battleAudioSrc).not.toContain('elementalSpecial');
    expect(battleAudioSrc).not.toContain('roundIntro');
  });

  it('synthesizes clean Web Audio attack hit, low-pass defeat cue, and 2-note win cue with cooldown and header SFX toggle respect', () => {
    expect(CLASSIC_SFX_GAIN_CAP).toBeLessThanOrEqual(0.35);
    expect(CLASSIC_SFX_COOLDOWN_MS).toBeGreaterThanOrEqual(90);

    const oscCalls = [];
    const filterCalls = [];
    const fakeCtx = {
      state: 'running',
      currentTime: 1.0,
      destination: {},
      resume: vi.fn().mockResolvedValue(undefined),
      createOscillator: vi.fn(() => {
        const osc = {
          type: 'sine',
          frequency: {
            setValueAtTime: vi.fn(),
            exponentialRampToValueAtTime: vi.fn(),
          },
          connect: vi.fn(function (node) {
            return node;
          }),
          start: vi.fn(),
          stop: vi.fn(),
        };
        oscCalls.push(osc);
        return osc;
      }),
      createGain: vi.fn(() => ({
        gain: {
          setValueAtTime: vi.fn(),
          linearRampToValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn(),
        },
        connect: vi.fn(function (node) {
          return node;
        }),
      })),
      createBiquadFilter: vi.fn(() => {
        const f = {
          type: 'lowpass',
          frequency: { setValueAtTime: vi.fn() },
          connect: vi.fn(function (node) {
            return node;
          }),
        };
        filterCalls.push(f);
        return f;
      }),
    };

    const prevWindow = globalThis.window;
    globalThis.window = {
      AudioContext: function FakeAudioContext() {
        return fakeCtx;
      },
    };

    try {
      // Muted header SFX toggle immediately blocks all triggers
      setBattleAudioMuted(true);
      expect(isBattleAudioMuted()).toBe(true);
      expect(isComparisonSfxEnabled()).toBe(false);
      expect(playAttackHit(0.22)).toBe(false);
      expect(playDefeatCue(0.2)).toBe(false);
      expect(playRoundWinCue(0.18)).toBe(false);
      expect(oscCalls).toHaveLength(0);

      // Unmuted: attack hit plays triangle sweep (240 -> 92), immediate repeat blocked by 90ms cooldown
      setBattleAudioMuted(false);
      expect(isComparisonSfxEnabled()).toBe(true);
      expect(playAttackHit(0.22)).toBe(true);
      expect(playAttackHit(0.22)).toBe(false);
      expect(oscCalls).toHaveLength(1);
      expect(oscCalls[0].type).toBe('triangle');
      expect(oscCalls[0].frequency.setValueAtTime).toHaveBeenCalledWith(240, 1.0);
      expect(oscCalls[0].frequency.exponentialRampToValueAtTime).toHaveBeenCalledWith(92, 1.09);

      // Defeat cue plays low-pass (620Hz) sine (195 -> 140) with zero noise buffers
      resetComparisonSfxCooldownForTests();
      expect(playDefeatCue(0.2)).toBe(true);
      expect(playDefeatCue(0.2)).toBe(false);
      expect(filterCalls).toHaveLength(1);
      expect(filterCalls[0].frequency.setValueAtTime).toHaveBeenCalledWith(620, 1.0);
      expect(oscCalls[1].type).toBe('sine');
      expect(oscCalls[1].frequency.setValueAtTime).toHaveBeenCalledWith(195, 1.0);
      expect(oscCalls[1].frequency.setValueAtTime).toHaveBeenCalledWith(140, 1.11);

      // Round win cue plays 2-note ascending sine chime (523.25 -> 783.99)
      resetComparisonSfxCooldownForTests();
      expect(playRoundWinCue(0.18)).toBe(true);
      expect(playRoundWinCue(0.18)).toBe(false);
      expect(oscCalls).toHaveLength(4);
      expect(oscCalls[2].frequency.setValueAtTime).toHaveBeenCalledWith(523.25, 1.0);
      expect(oscCalls[3].frequency.setValueAtTime).toHaveBeenCalledWith(783.99, 1.075);

      // UI click respects cooldown and mute too
      const uiSpy = vi.spyOn(audioEngine, 'playSfx').mockReturnValue(true);
      try {
        expect(playClassicUiClick()).toBe(true);
        expect(playClassicUiClick()).toBe(false);
      } finally {
        uiSpy.mockRestore();
      }
    } finally {
      globalThis.window = prevWindow;
    }
  });

  it('emits only clean Classic cues across 1x and 3x timelines for wins, losses, ties, and reduced-motion', () => {
    const allowed = new Set([null, 'chargeTick', 'attackHit', 'classicWin', 'classicLoss']);
    const variants = [
      { winnerSide: 'left', speedMultiplier: 1, viewerLost: false, victoryTier: 'dominant' },
      { winnerSide: 'right', speedMultiplier: 3, viewerLost: true, victoryTier: 'normal' },
      { winnerSide: 'tie', speedMultiplier: 3, viewerLost: false, victoryTier: 'tie' },
      { winnerSide: 'left', speedMultiplier: 1, viewerLost: false, reducedMotion: true },
      { winnerSide: 'right', speedMultiplier: 1, viewerLost: true, reducedMotion: true },
    ];

    for (const opts of variants) {
      const steps = getClashTimelineSteps(opts);
      for (const step of steps) {
        expect(allowed.has(step.sound), `Unexpected sound "${step.sound}"`).toBe(true);
      }
      expect(steps[0].sound).toBe(opts.reducedMotion && opts.winnerSide !== 'tie' ? 'attackHit' : 'chargeTick');
    }

    // Smoke-check facade wrappers under SSR (window undefined)
    expect(() => playClassicCardReveal()).not.toThrow();
    expect(() => playClassicRoundWin()).not.toThrow();
    expect(() => playClassicRoundLoss()).not.toThrow();
  });
});
