/**
 * PokéExchange Glass-Capsule Terminal — Dedicated Web Audio SFX Synthesizer
 *
 * Syncs with the global decoupled `SFX` toggle & volume in `audioEngine.ts`
 * (`muted`, `sfxEnabled`, `masterVolume`, `sfxVolume`). Unlocks cleanly on
 * first user gesture and uses pure sine / low-Q filtered tones with zero
 * metallic ringing.
 */

import { audioEngine } from '../lib/audioEngine.ts';

let sharedCtx: AudioContext | null = null;
const lastPlayedAt: Record<string, number> = {};

function getEffectiveGain(): number {
  try {
    const settings = audioEngine.getSettings();
    if (settings.muted || !settings.sfxEnabled) return 0;
    const gain = Number(settings.masterVolume ?? 0.8) * Number(settings.sfxVolume ?? 0.85);
    return Number.isFinite(gain) && gain > 0.001 ? Math.min(1, gain) : 0;
  } catch {
    return 0.7;
  }
}

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedCtx || sharedCtx.state === 'closed') {
    try {
      sharedCtx = new Ctx();
    } catch {
      return null;
    }
  }
  if (sharedCtx.state === 'suspended') {
    sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

function canFire(key: string, cooldownMs = 45): boolean {
  const now = Date.now();
  const prev = lastPlayedAt[key] || 0;
  if (now - prev < cooldownMs) return false;
  lastPlayedAt[key] = now;
  return true;
}

function createWarmFilter(ctx: AudioContext, cutoffHz = 2400): BiquadFilterNode {
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(cutoffHz, ctx.currentTime);
  filter.Q.setValueAtTime(0.707, ctx.currentTime);
  filter.connect(ctx.destination);
  return filter;
}

function schedulePureTone(
  ctx: AudioContext,
  dest: AudioNode,
  opts: {
    startOffset: number;
    duration: number;
    freqStart: number;
    freqEnd?: number;
    peakGain: number;
    type?: OscillatorType;
  }
): void {
  const now = ctx.currentTime + opts.startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = opts.type || 'sine';
  osc.frequency.setValueAtTime(opts.freqStart, now);
  if (opts.freqEnd && opts.freqEnd !== opts.freqStart) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.freqEnd), now + opts.duration);
  }
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(Math.max(0.0002, opts.peakGain), now + Math.min(0.012, opts.duration * 0.25));
  gain.gain.exponentialRampToValueAtTime(0.0001, now + opts.duration);
  osc.connect(gain);
  gain.connect(dest);
  osc.start(now);
  osc.stop(now + opts.duration + 0.02);
}

/**
 * 1. Crisp glass click on switching GTS / Link / Wonder / History tabs
 */
export function playTabSwitch(): boolean {
  const master = getEffectiveGain();
  if (master <= 0 || !canFire('tabSwitch', 55)) return false;
  const ctx = getContext();
  if (!ctx) return false;
  try {
    const bus = createWarmFilter(ctx, 2600);
    // Warm glass tap transient + soft harmonic ping
    schedulePureTone(ctx, bus, {
      startOffset: 0,
      duration: 0.055,
      freqStart: 620,
      freqEnd: 940,
      peakGain: 0.14 * master,
      type: 'sine',
    });
    schedulePureTone(ctx, bus, {
      startOffset: 0.028,
      duration: 0.095,
      freqStart: 1046.5,
      freqEnd: 1174.66,
      peakGain: 0.08 * master,
      type: 'sine',
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * 2. Soft resonant chime when selecting a Pokémon capsule or typing in TRADE-XXXX
 */
export function playCapsuleSelect(): boolean {
  const master = getEffectiveGain();
  if (master <= 0 || !canFire('capsuleSelect', 45)) return false;
  const ctx = getContext();
  if (!ctx) return false;
  try {
    const bus = createWarmFilter(ctx, 2100);
    schedulePureTone(ctx, bus, {
      startOffset: 0,
      duration: 0.08,
      freqStart: 523.25, // C5
      freqEnd: 587.33,
      peakGain: 0.12 * master,
      type: 'sine',
    });
    schedulePureTone(ctx, bus, {
      startOffset: 0.042,
      duration: 0.14,
      freqStart: 783.99, // G5
      peakGain: 0.09 * master,
      type: 'sine',
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * 3. Brief HUD confirmation tick on Copy / Paste invite room code
 */
export function playCodeCopy(): boolean {
  const master = getEffectiveGain();
  if (master <= 0 || !canFire('codeCopy', 55)) return false;
  const ctx = getContext();
  if (!ctx) return false;
  try {
    const bus = createWarmFilter(ctx, 2800);
    schedulePureTone(ctx, bus, {
      startOffset: 0,
      duration: 0.045,
      freqStart: 880,
      peakGain: 0.11 * master,
      type: 'sine',
    });
    schedulePureTone(ctx, bus, {
      startOffset: 0.048,
      duration: 0.075,
      freqStart: 1318.51, // E6
      peakGain: 0.1 * master,
      type: 'sine',
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * 4. Pressurized glass seal + energy pulse when locking/accepting a trade
 */
export function playSwapConfirm(): boolean {
  const master = getEffectiveGain();
  if (master <= 0 || !canFire('swapConfirm', 90)) return false;
  const ctx = getContext();
  if (!ctx) return false;
  try {
    const bus = createWarmFilter(ctx, 2200);
    // Low pneumatic capsule seal thump
    schedulePureTone(ctx, bus, {
      startOffset: 0,
      duration: 0.16,
      freqStart: 165,
      freqEnd: 72,
      peakGain: 0.18 * master,
      type: 'sine',
    });
    // Rising pressurized energy sweep
    schedulePureTone(ctx, bus, {
      startOffset: 0.035,
      duration: 0.28,
      freqStart: 280,
      freqEnd: 740,
      peakGain: 0.13 * master,
      type: 'sine',
    });
    // Clean C-major confirmation shimmer
    schedulePureTone(ctx, bus, {
      startOffset: 0.16,
      duration: 0.24,
      freqStart: 523.25,
      peakGain: 0.11 * master,
      type: 'sine',
    });
    schedulePureTone(ctx, bus, {
      startOffset: 0.22,
      duration: 0.28,
      freqStart: 783.99,
      peakGain: 0.1 * master,
      type: 'sine',
    });

    // Soft filtered air-hiss burst for pressurized capsule lock
    const bufLen = Math.floor(ctx.sampleRate * 0.14);
    const noiseBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufLen);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1100, ctx.currentTime);
    bp.Q.setValueAtTime(0.85, ctx.currentTime);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.055 * master, ctx.currentTime);
    ng.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.14);
    noise.connect(bp);
    bp.connect(ng);
    ng.connect(bus);
    noise.start(ctx.currentTime);
    return true;
  } catch {
    return false;
  }
}

/**
 * 5. Ascending harmonic arpeggio when a trade evolution fires
 */
export function playEvolutionChime(): boolean {
  const master = getEffectiveGain();
  if (master <= 0 || !canFire('evolutionChime', 180)) return false;
  const ctx = getContext();
  if (!ctx) return false;
  try {
    const bus = createWarmFilter(ctx, 3200);
    const notes = [392.0, 493.88, 587.33, 783.99, 987.77, 1174.66]; // G4 B4 D5 G5 B5 D6
    notes.forEach((freq, idx) => {
      schedulePureTone(ctx, bus, {
        startOffset: idx * 0.075,
        duration: idx === notes.length - 1 ? 0.52 : 0.24,
        freqStart: freq,
        peakGain: (idx === notes.length - 1 ? 0.14 : 0.105) * master,
        type: 'sine',
      });
    });
    // Warm supportive octave bass pad on peak
    schedulePureTone(ctx, bus, {
      startOffset: 0.34,
      duration: 0.56,
      freqStart: 196.0,
      peakGain: 0.11 * master,
      type: 'sine',
    });
    return true;
  } catch {
    return false;
  }
}

export const exchangeSfx = {
  playTabSwitch,
  playCapsuleSelect,
  playCodeCopy,
  playSwapConfirm,
  playEvolutionChime,
};

export default exchangeSfx;
