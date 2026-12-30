import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  SFX_MANIFEST,
  audioEngine,
  playPowerUpErrorSfx,
  playPowerUpSfx,
} from '../src/lib/audioEngine.ts';

function createMockAudioParam(initial = 0) {
  const calls = [];
  return {
    value: initial,
    calls,
    setValueAtTime: vi.fn((val, t) => calls.push(['set', val, t])),
    linearRampToValueAtTime: vi.fn((val, t) => calls.push(['linear', val, t])),
    exponentialRampToValueAtTime: vi.fn((val, t) => calls.push(['exp', val, t])),
  };
}

function createMockAudioContext() {
  const oscillators = [];
  const filters = [];
  const compressors = [];
  const delays = [];
  const gains = [];

  class MockAudioContext {
    constructor() {
      this.currentTime = 1.0;
      this.sampleRate = 44100;
      this.state = 'running';
      this.destination = { connect: vi.fn(), disconnect: vi.fn() };
    }

    resume = vi.fn(() => Promise.resolve());

    createOscillator = vi.fn(() => {
      const osc = {
        type: 'sine',
        frequency: createMockAudioParam(440),
        connect: vi.fn(),
        disconnect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
        onended: null,
      };
      oscillators.push(osc);
      return osc;
    });

    createGain = vi.fn(() => {
      const node = {
        gain: createMockAudioParam(1),
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      gains.push(node);
      return node;
    });

    createBiquadFilter = vi.fn(() => {
      const node = {
        type: 'lowpass',
        frequency: createMockAudioParam(1000),
        Q: createMockAudioParam(1),
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      filters.push(node);
      return node;
    });

    createDynamicsCompressor = vi.fn(() => {
      const node = {
        threshold: createMockAudioParam(-12),
        knee: createMockAudioParam(12),
        ratio: createMockAudioParam(6),
        attack: createMockAudioParam(0.003),
        release: createMockAudioParam(0.15),
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      compressors.push(node);
      return node;
    });

    createDelay = vi.fn(() => {
      const node = {
        delayTime: createMockAudioParam(0.02),
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      delays.push(node);
      return node;
    });

    createStereoPanner = vi.fn(() => ({
      pan: createMockAudioParam(0),
      connect: vi.fn(),
      disconnect: vi.fn(),
    }));
  }

  return { MockAudioContext, oscillators, filters, compressors, delays, gains };
}

describe('Power-Up Web Audio SFX & /squad Inspector Integration', () => {
  let mockAudio;
  const originalWindow = globalThis.window;

  beforeEach(() => {
    vi.useFakeTimers();
    mockAudio = createMockAudioContext();
    globalThis.window = {
      AudioContext: mockAudio.MockAudioContext,
      localStorage: {
        getItem: () => null,
        setItem: () => {},
        removeItem: () => {},
      },
      addEventListener: () => {},
      removeEventListener: () => {},
    };
    // Reset engine internal Web Audio cache & settings between tests
    audioEngine.ctx = null;
    audioEngine.sfxInput = null;
    audioEngine.compressor = null;
    audioEngine.masterGain = null;
    audioEngine.lastSfxMs.clear();
    audioEngine.setMuted(false);
    audioEngine.setSfxEnabled(true);
    audioEngine.setSfxVolume(1);
    audioEngine.setMasterVolume(1);
  });

  afterEach(() => {
    vi.useRealTimers();
    globalThis.window = originalWindow;
  });

  it('registers sfx-power-up and sfx-power-up-error as offline procedural Web Audio cues', () => {
    expect(SFX_MANIFEST['sfx-power-up'].proceduralOnly).toBe(true);
    expect(SFX_MANIFEST['sfx-power-up-error'].proceduralOnly).toBe(true);
    expect(SFX_MANIFEST['sfx-power-up'].url).toBe('');
  });

  it('synthesizes all 4 layered Power-Up voices routed through a compressor guard', () => {
    const played = playPowerUpSfx();
    expect(played).toBe(true);

    // Master studio bus compressor + dedicated burst compressor guard
    expect(mockAudio.compressors.length).toBeGreaterThanOrEqual(2);

    // Layer 1 (click triangle + ping), Layer 2 (sine + saw sweep),
    // Layer 3 (4 arpeggio notes × 2 oscillators = 8), Layer 4 (sub-bass sine) => 13 oscillators
    expect(mockAudio.oscillators.length).toBe(13);

    // Layer 1: triangle 1400 -> 2200 Hz
    const clickOsc = mockAudio.oscillators[0];
    expect(clickOsc.type).toBe('triangle');
    expect(clickOsc.frequency.setValueAtTime).toHaveBeenCalledWith(expect.closeTo(1400, 0), 1.0);
    expect(clickOsc.frequency.exponentialRampToValueAtTime).toHaveBeenCalledWith(
      expect.closeTo(2200, 0),
      expect.closeTo(1.04, 3)
    );

    // Layer 2: rising 220 -> 880 Hz sweep over 0.28s with resonant LP filter sweep
    const sweepSine = mockAudio.oscillators[2];
    const sweepSaw = mockAudio.oscillators[3];
    expect(sweepSine.type).toBe('sine');
    expect(sweepSaw.type).toBe('sawtooth');
    expect(sweepSine.frequency.setValueAtTime).toHaveBeenCalledWith(expect.closeTo(220, 0), expect.closeTo(1.015, 3));
    expect(sweepSine.frequency.exponentialRampToValueAtTime).toHaveBeenCalledWith(
      expect.closeTo(880, 0),
      expect.closeTo(1.295, 3)
    );
    const resonantLp = mockAudio.filters.find((f) =>
      f.frequency.exponentialRampToValueAtTime.mock.calls.some(([val]) => val === 3400)
    );
    expect(resonantLp).toBeTruthy();

    // Layer 3: C5 -> E5 -> G5 -> C6 ascending arpeggio notes spaced 45ms apart
    const arpBodyFreqs = [4, 6, 8, 10].map((idx) => mockAudio.oscillators[idx].frequency.calls[0][1]);
    expect(arpBodyFreqs[0]).toBeCloseTo(523.25, 1);
    expect(arpBodyFreqs[1]).toBeCloseTo(659.25, 1);
    expect(arpBodyFreqs[2]).toBeCloseTo(783.99, 1);
    expect(arpBodyFreqs[3]).toBeCloseTo(1046.5, 1);

    // Layer 4: soft sub-bass thump 75 -> 45 Hz over 0.12s on final peak
    const subOsc = mockAudio.oscillators[12];
    expect(subOsc.type).toBe('sine');
    expect(subOsc.frequency.setValueAtTime).toHaveBeenCalledWith(75, expect.closeTo(1.295, 3));
    expect(subOsc.frequency.exponentialRampToValueAtTime).toHaveBeenCalledWith(45, expect.closeTo(1.415, 3));
  });

  it('respects SFX mute toggle while continuing to play when only BGM is disabled', () => {
    audioEngine.setMusicEnabled(false);
    expect(playPowerUpSfx()).toBe(true);

    vi.advanceTimersByTime(100);
    const countBeforeMute = mockAudio.oscillators.length;

    audioEngine.setSfxEnabled(false);
    expect(playPowerUpSfx()).toBe(false);
    expect(playPowerUpErrorSfx()).toBe(false);
    expect(mockAudio.oscillators.length).toBe(countBeforeMute);
  });

  it('handles rapid spam-clicking cleanly with headroom guard and plays error thud on insufficient coins', () => {
    expect(playPowerUpSfx()).toBe(true);
    // Inside 45ms cooldown guard -> gracefully skipped without error
    expect(playPowerUpSfx()).toBe(false);

    // Rapid consecutive clicks after cooldown
    vi.advanceTimersByTime(60);
    expect(playPowerUpSfx()).toBe(true);
    vi.advanceTimersByTime(60);
    expect(playPowerUpSfx()).toBe(true);

    const oscBeforeError = mockAudio.oscillators.length;
    expect(playPowerUpErrorSfx()).toBe(true);
    // 2 dull beats × (triangle + sawtooth) = 4 oscillators
    expect(mockAudio.oscillators.length - oscBeforeError).toBe(4);
  });

  it('wires Power-Up SFX, error SFX, CP/Lv pulse, and sparkle burst in PokemonModifyModal', () => {
    const modalSource = readFileSync(
      resolve(process.cwd(), 'src/components/squad/PokemonModifyModal.jsx'),
      'utf8'
    );
    expect(modalSource).toContain('playPowerUpSfx');
    expect(modalSource).toContain('playPowerUpErrorSfx');
    expect(modalSource).toContain('powerup-sparkle-burst');
    expect(modalSource).toContain('pl-powerup-cp-pop');
    expect(modalSource).toContain('pl-powerup-lv-pop');
    expect(modalSource).toContain('aria-disabled={!powerUp.canPowerUp || pokecoins < powerUp.costCoins}');
  });
});
