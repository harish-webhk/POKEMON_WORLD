/**
 * PokéRaid — Dedicated Layered RaidAudioEngine (Web Audio API + Limiter Bus)
 *
 * Tied directly to `audioEngine`'s decoupled `sfxEnabled` / `sfxVolume` / `masterVolume`
 * settings (never overrides BGM suppression in `/raid/*`). Routes all stacked explosions,
 * laser sweeps, psychic blasts, Pokéball mechanics, and victory shrink fanfare through a
 * DynamicsCompressorNode limiter so layered combat hits NEVER clip.
 */

import { audioEngine, playPokemonCry } from '../../lib/audioEngine.ts';

class RaidAudioEngineImpl {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;

  private getVolume(): number {
    try {
      const s = audioEngine.getSettings();
      if (!s.sfxEnabled || s.muted) return 0;
      return Math.max(0, Math.min(1, (s.masterVolume ?? 1) * (s.sfxVolume ?? 0.85)));
    } catch {
      return 0.75;
    }
  }

  private ensureBus(): { ctx: AudioContext; out: AudioNode; vol: number } | null {
    const vol = this.getVolume();
    if (vol <= 0.002 || typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.setValueAtTime(-14, this.ctx.currentTime);
      this.compressor.knee.setValueAtTime(18, this.ctx.currentTime);
      this.compressor.ratio.setValueAtTime(6, this.ctx.currentTime);
      this.compressor.attack.setValueAtTime(0.003, this.ctx.currentTime);
      this.compressor.release.setValueAtTime(0.18, this.ctx.currentTime);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(0.9, this.ctx.currentTime);

      this.compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }

    return { ctx: this.ctx, out: this.compressor!, vol };
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuf && this.noiseBuf.sampleRate === ctx.sampleRate) return this.noiseBuf;
    const len = Math.floor(ctx.sampleRate * 1.4);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < len; i += 1) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.18) * 1.6));
    }
    this.noiseBuf = buf;
    return buf;
  }

  private playTone(
    ctx: AudioContext,
    out: AudioNode,
    opts: {
      type?: OscillatorType;
      f0: number;
      f1?: number;
      start?: number;
      dur: number;
      peak: number;
      lpHz?: number;
      q?: number;
      attack?: number;
      pan?: number;
    }
  ) {
    const t0 = opts.start ?? ctx.currentTime + 0.004;
    const t1 = t0 + opts.dur;
    const osc = ctx.createOscillator();
    osc.type = opts.type ?? 'sine';
    osc.frequency.setValueAtTime(Math.max(24, opts.f0), t0);
    if (opts.f1 && opts.f1 !== opts.f0) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(24, opts.f1), t1);
    }

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(3800, opts.lpHz ?? 2600), t0);
    filter.Q.setValueAtTime(Math.min(0.85, opts.q ?? 0.707), t0);

    const gain = ctx.createGain();
    const atk = Math.min(opts.dur * 0.4, opts.attack ?? 0.008);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(Math.max(0.001, opts.peak), t0 + atk);
    gain.gain.exponentialRampToValueAtTime(0.0001, t1);

    osc.connect(filter);
    filter.connect(gain);

    if (typeof ctx.createStereoPanner === 'function' && opts.pan) {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(Math.max(-0.85, Math.min(0.85, opts.pan)), t0);
      gain.connect(panner);
      panner.connect(out);
      osc.onended = () => {
        osc.disconnect();
        filter.disconnect();
        gain.disconnect();
        panner.disconnect();
      };
    } else {
      gain.connect(out);
      osc.onended = () => {
        osc.disconnect();
        filter.disconnect();
        gain.disconnect();
      };
    }

    osc.start(t0);
    osc.stop(t1 + 0.02);
  }

  private playNoise(
    ctx: AudioContext,
    out: AudioNode,
    opts: {
      filterType?: BiquadFilterType;
      f0: number;
      f1?: number;
      q?: number;
      start?: number;
      dur: number;
      peak: number;
      attack?: number;
      pan?: number;
    }
  ) {
    const t0 = opts.start ?? ctx.currentTime + 0.004;
    const t1 = t0 + opts.dur;
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = opts.filterType ?? 'lowpass';
    filter.frequency.setValueAtTime(Math.min(3800, opts.f0), t0);
    if (opts.f1 && opts.f1 !== opts.f0) {
      filter.frequency.exponentialRampToValueAtTime(Math.min(3800, opts.f1), t1);
    }
    filter.Q.setValueAtTime(Math.min(0.85, opts.q ?? 0.707), t0);

    const gain = ctx.createGain();
    const atk = Math.min(opts.dur * 0.4, opts.attack ?? 0.012);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(Math.max(0.001, opts.peak), t0 + atk);
    gain.gain.exponentialRampToValueAtTime(0.0001, t1);

    src.connect(filter);
    filter.connect(gain);

    if (typeof ctx.createStereoPanner === 'function' && opts.pan) {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(Math.max(-0.85, Math.min(0.85, opts.pan)), t0);
      gain.connect(panner);
      panner.connect(out);
      src.onended = () => {
        src.disconnect();
        filter.disconnect();
        gain.disconnect();
        panner.disconnect();
      };
    } else {
      gain.connect(out);
      src.onended = () => {
        src.disconnect();
        filter.disconnect();
        gain.disconnect();
      };
    }

    src.start(t0);
    src.stop(t1 + 0.02);
  }

  /** Mechanical clack-pop + high-energy cyan plasma materialize sweep. */
  playPokeballRelease() {
    const bus = this.ensureBus();
    if (!bus) return;
    const { ctx, out, vol } = bus;
    const t0 = ctx.currentTime + 0.004;
    // Crisp mechanical clack-pop
    this.playTone(ctx, out, { start: t0, dur: 0.05, f0: 540, f1: 190, peak: 0.24 * vol, lpHz: 2200, attack: 0.003 });
    this.playNoise(ctx, out, { start: t0, dur: 0.045, filterType: 'bandpass', f0: 1800, f1: 900, peak: 0.16 * vol, attack: 0.002 });
    // High-energy digital plasma materialize sweep
    this.playTone(ctx, out, { start: t0 + 0.03, dur: 0.34, f0: 260, f1: 1180, peak: 0.19 * vol, lpHz: 2800, attack: 0.015 });
    this.playTone(ctx, out, { start: t0 + 0.06, dur: 0.32, f0: 523.25, f1: 1046.5, peak: 0.12 * vol, lpHz: 2600, attack: 0.02 });
    this.playNoise(ctx, out, { start: t0 + 0.03, dur: 0.28, filterType: 'lowpass', f0: 800, f1: 2800, peak: 0.14 * vol, attack: 0.02 });
  }

  /** Reverse digital swish-whoosh + crisp mechanical click-ping. */
  playPokeballCallback() {
    const bus = this.ensureBus();
    if (!bus) return;
    const { ctx, out, vol } = bus;
    const t0 = ctx.currentTime + 0.004;
    this.playTone(ctx, out, { start: t0, dur: 0.36, f0: 960, f1: 240, peak: 0.16 * vol, lpHz: 2200, attack: 0.03 });
    this.playNoise(ctx, out, { start: t0, dur: 0.34, filterType: 'bandpass', f0: 2200, f1: 520, peak: 0.14 * vol, attack: 0.04 });
    // Mechanical snap click-ping on close
    this.playTone(ctx, out, { start: t0 + 0.34, dur: 0.09, f0: 780, f1: 1120, peak: 0.18 * vol, lpHz: 2400, attack: 0.004 });
  }

  /** Charge & Cast layers pitched by move type (Psychic, Fire, Electric, Dragon, etc.). */
  playMoveCast(moveType: string, isHeavy = false) {
    const bus = this.ensureBus();
    if (!bus) return;
    const { ctx, out, vol } = bus;
    const t0 = ctx.currentTime + 0.004;
    const type = String(moveType || 'normal').toLowerCase();
    const scale = isHeavy ? 1.18 : 0.9;

    // Sub-bass riser
    this.playTone(ctx, out, { start: t0, dur: isHeavy ? 0.34 : 0.2, f0: 70, f1: 150, peak: 0.22 * vol * scale, lpHz: 420 });

    if (type === 'psychic' || type === 'fairy' || type === 'ghost') {
      this.playPsychicWarble(isHeavy);
    } else if (type === 'steel') {
      this.playMetallicClang(isHeavy);
    } else if (type === 'fire' || type === 'ground') {
      // Roaring filtered noise + warm low flare
      this.playNoise(ctx, out, { start: t0, dur: 0.36, filterType: 'lowpass', f0: 650, f1: 2100, peak: 0.24 * vol * scale });
      this.playTone(ctx, out, { start: t0, dur: 0.3, f0: 145, f1: 95, peak: 0.18 * vol * scale, lpHz: 560 });
    } else if (type === 'water' || type === 'ice') {
      // Surging aqueous splash + crystalline shimmer
      this.playNoise(ctx, out, { start: t0, dur: 0.32, filterType: 'bandpass', f0: 780, f1: 2400, peak: 0.2 * vol * scale });
      this.playTone(ctx, out, { start: t0, dur: 0.24, f0: 360, f1: 680, peak: 0.14 * vol * scale, lpHz: 2400 });
    } else if (type === 'electric') {
      // Snappy crackle burst
      this.playTone(ctx, out, { start: t0, dur: 0.18, f0: 880, f1: 320, peak: 0.16 * vol * scale, lpHz: 3200 });
      this.playNoise(ctx, out, { start: t0, dur: 0.22, filterType: 'bandpass', f0: 2800, f1: 1100, peak: 0.2 * vol * scale });
    } else if (type === 'dragon' || type === 'dark') {
      // Deep resonant low growl
      this.playTone(ctx, out, { start: t0, dur: 0.36, f0: 120, f1: 64, peak: 0.28 * vol * scale, lpHz: 540 });
      this.playTone(ctx, out, { start: t0 + 0.02, dur: 0.3, f0: 240, f1: 180, peak: 0.14 * vol * scale, lpHz: 1100 });
    } else {
      this.playTone(ctx, out, { start: t0, dur: 0.24, f0: 320, f1: 520, peak: 0.15 * vol * scale, lpHz: 1900 });
      this.playNoise(ctx, out, { start: t0, dur: 0.2, filterType: 'bandpass', f0: 900, f1: 1900, peak: 0.13 * vol });
    }
  }

  /**
   * Colossal Boss Growl / Roar: layers authentic PokéAPI cry (deep-pitched for boss scale)
   * with a Web Audio chest-rumble growl + soft crowd reaction swell (works offline too!).
   */
  playBossRoar(
    dexId: number,
    speciesId?: number | null,
    kind: 'entrance' | 'phase' | 'signature' = 'signature'
  ) {
    const pitchRate = kind === 'entrance' ? 0.74 : kind === 'phase' ? 0.78 : 0.84;
    const cryScale = kind === 'entrance' ? 0.96 : 0.9;
    playPokemonCry(dexId, cryScale, speciesId ?? null, pitchRate);

    const bus = this.ensureBus();
    if (!bus) return;
    const { ctx, out, vol } = bus;
    const t0 = ctx.currentTime + 0.006;
    const dur = kind === 'entrance' ? 0.95 : kind === 'phase' ? 0.78 : 0.62;

    // Deep chest rumble growl
    this.playTone(ctx, out, {
      type: 'sawtooth',
      start: t0,
      dur,
      f0: kind === 'entrance' ? 92 : 108,
      f1: 46,
      peak: 0.24 * vol,
      lpHz: 340,
      attack: 0.04,
    });
    // Harmonic throat roar formant
    this.playTone(ctx, out, {
      type: 'triangle',
      start: t0 + 0.03,
      dur: dur * 0.85,
      f0: kind === 'signature' ? 240 : 195,
      f1: 112,
      peak: 0.16 * vol,
      lpHz: 960,
      attack: 0.05,
    });
    // Breathy air roar burst
    this.playNoise(ctx, out, {
      start: t0 + 0.02,
      dur: dur * 0.9,
      filterType: 'bandpass',
      f0: 520,
      f1: 240,
      peak: 0.2 * vol,
      attack: 0.05,
    });
    if (kind === 'entrance' || kind === 'phase') {
      this.playCrowdRoarSwell(0.75);
    }
  }

  /** Heavy boss footstep / ground stomp thud. */
  playHeavyFootstep(pan = 0) {
    const bus = this.ensureBus();
    if (!bus) return;
    const { ctx, out, vol } = bus;
    const t0 = ctx.currentTime + 0.004;
    this.playTone(ctx, out, {
      start: t0,
      dur: 0.24,
      f0: 66,
      f1: 34,
      peak: 0.32 * vol,
      lpHz: 210,
      attack: 0.006,
      pan,
    });
    this.playNoise(ctx, out, {
      start: t0,
      dur: 0.14,
      filterType: 'lowpass',
      f0: 460,
      f1: 160,
      peak: 0.16 * vol,
      attack: 0.004,
      pan,
    });
  }

  /** Forged-steel metallic clang + solar chime (Sunsteel Strike, Iron Head). */
  playMetallicClang(isHeavy = false) {
    const bus = this.ensureBus();
    if (!bus) return;
    const { ctx, out, vol } = bus;
    const t0 = ctx.currentTime + 0.004;
    const s = isHeavy ? 1.15 : 0.92;
    this.playTone(ctx, out, { type: 'triangle', start: t0, dur: 0.26, f0: 740, f1: 520, peak: 0.2 * vol * s, lpHz: 2600, attack: 0.003 });
    this.playTone(ctx, out, { type: 'sine', start: t0 + 0.01, dur: 0.34, f0: 1180, f1: 1040, peak: 0.14 * vol * s, lpHz: 3000, attack: 0.004 });
    this.playTone(ctx, out, { type: 'sine', start: t0, dur: 0.22, f0: 110, f1: 58, peak: 0.24 * vol * s, lpHz: 360, attack: 0.005 });
    this.playNoise(ctx, out, { start: t0, dur: 0.1, filterType: 'bandpass', f0: 2100, f1: 980, peak: 0.18 * vol * s, attack: 0.002 });
  }

  /** Translucent stereo psychic warble (Psybeam, Zen Headbutt, Psystrike). */
  playPsychicWarble(isHeavy = false) {
    const bus = this.ensureBus();
    if (!bus) return;
    const { ctx, out, vol } = bus;
    const t0 = ctx.currentTime + 0.004;
    const s = isHeavy ? 1.15 : 0.9;
    this.playTone(ctx, out, { start: t0, dur: 0.34, f0: 420, f1: 710, peak: 0.15 * vol * s, lpHz: 2600, pan: -0.28 });
    this.playTone(ctx, out, { start: t0 + 0.035, dur: 0.34, f0: 630, f1: 990, peak: 0.12 * vol * s, lpHz: 2900, pan: 0.28 });
    this.playTone(ctx, out, { start: t0 + 0.08, dur: 0.28, f0: 840, f1: 580, peak: 0.1 * vol * s, lpHz: 2500 });
    this.playNoise(ctx, out, { start: t0, dur: 0.24, filterType: 'bandpass', f0: 1300, f1: 2400, peak: 0.09 * vol });
  }

  /** Warm stadium crowd roar swell through limiter. */
  playCrowdRoarSwell(intensity = 0.8) {
    const bus = this.ensureBus();
    if (!bus) return;
    const { ctx, out, vol } = bus;
    const t0 = ctx.currentTime + 0.01;
    const k = Math.max(0.25, Math.min(1, intensity));
    this.playNoise(ctx, out, {
      start: t0,
      dur: 1.15,
      filterType: 'bandpass',
      f0: 520,
      f1: 1180,
      q: 0.72,
      peak: 0.15 * vol * k,
      attack: 0.26,
      pan: -0.25,
    });
    this.playNoise(ctx, out, {
      start: t0 + 0.06,
      dur: 1.15,
      filterType: 'bandpass',
      f0: 640,
      f1: 1320,
      q: 0.72,
      peak: 0.14 * vol * k,
      attack: 0.28,
      pan: 0.25,
    });
  }

  /** Punchy sub-drop (45–70Hz) + transient crack + stereo-panned debris/rumble tail. */
  playImpactExplosion(opts: { heavy?: boolean; crit?: boolean; pan?: number } = {}) {
    const bus = this.ensureBus();
    if (!bus) return;
    const { ctx, out, vol } = bus;
    const t0 = ctx.currentTime + 0.004;
    const intensity = opts.crit ? 1.2 : opts.heavy ? 1.05 : 0.8;
    const pan = opts.pan ?? 0;

    // 45–70 Hz sub-drop
    this.playTone(ctx, out, {
      start: t0,
      dur: opts.heavy ? 0.52 : 0.32,
      f0: opts.heavy ? 70 : 95,
      f1: 45,
      peak: 0.36 * vol * intensity,
      lpHz: 260,
      attack: 0.005,
    });
    // Transient crack
    this.playNoise(ctx, out, {
      start: t0,
      dur: 0.09,
      filterType: 'bandpass',
      f0: 2400,
      f1: 720,
      peak: 0.24 * vol * intensity,
      attack: 0.002,
      pan,
    });
    // Stereo debris/rumble tail
    this.playNoise(ctx, out, {
      start: t0 + 0.04,
      dur: opts.heavy ? 0.58 : 0.32,
      filterType: 'lowpass',
      f0: 1100,
      f1: 210,
      peak: 0.2 * vol * intensity,
      attack: 0.015,
      pan: pan * 0.6,
    });
    if (opts.crit) {
      this.playTone(ctx, out, { start: t0 + 0.02, dur: 0.22, f0: 659.25, f1: 880, peak: 0.13 * vol, lpHz: 2400 });
    }
  }

  /** Boss solar laser charge + tearing beam + thunderous explosion. */
  playBossLaserBlast() {
    const bus = this.ensureBus();
    if (!bus) return;
    const { ctx, out, vol } = bus;
    const t0 = ctx.currentTime + 0.004;
    this.playTone(ctx, out, { start: t0, dur: 0.65, f0: 110, f1: 44, peak: 0.38 * vol, lpHz: 320, attack: 0.01 });
    this.playTone(ctx, out, { start: t0, dur: 0.45, f0: 740, f1: 280, peak: 0.16 * vol, lpHz: 2600 });
    this.playNoise(ctx, out, { start: t0, dur: 0.72, filterType: 'lowpass', f0: 2200, f1: 260, peak: 0.26 * vol, attack: 0.015 });
  }

  /** Tight aerodynamic whoosh on dodge. */
  playDodgeWhoosh() {
    const bus = this.ensureBus();
    if (!bus) return;
    const { ctx, out, vol } = bus;
    const t0 = ctx.currentTime + 0.004;
    this.playNoise(ctx, out, { start: t0, dur: 0.22, filterType: 'bandpass', f0: 620, f1: 2100, peak: 0.2 * vol, attack: 0.015 });
    this.playTone(ctx, out, { start: t0, dur: 0.16, f0: 360, f1: 180, peak: 0.1 * vol, lpHz: 1100 });
  }

  /** Resonant forcefield chime/deflect (or glass crack on guard break). */
  playProtectBarrier(shattered = false) {
    const bus = this.ensureBus();
    if (!bus) return;
    const { ctx, out, vol } = bus;
    const t0 = ctx.currentTime + 0.004;
    if (shattered) {
      this.playNoise(ctx, out, { start: t0, dur: 0.26, filterType: 'bandpass', f0: 2900, f1: 950, peak: 0.22 * vol, attack: 0.004 });
      this.playTone(ctx, out, { start: t0, dur: 0.22, f0: 640, f1: 220, peak: 0.18 * vol, lpHz: 2200 });
    } else {
      this.playTone(ctx, out, { start: t0, dur: 0.28, f0: 523.25, f1: 783.99, peak: 0.15 * vol, lpHz: 2400 });
      this.playTone(ctx, out, { start: t0 + 0.03, dur: 0.26, f0: 783.99, f1: 1046.5, peak: 0.11 * vol, lpHz: 2600 });
    }
  }

  /** Dramatic shatter boom -> rising crystalline shrink sweep -> upbeat raid victory fanfare. */
  playVictoryShrinkSequence() {
    const bus = this.ensureBus();
    if (!bus) return;
    const { ctx, out, vol } = bus;
    const t0 = ctx.currentTime + 0.004;
    // 1. Boss shatter boom
    this.playTone(ctx, out, { start: t0, dur: 0.65, f0: 115, f1: 42, peak: 0.36 * vol, lpHz: 280 });
    this.playNoise(ctx, out, { start: t0, dur: 0.5, filterType: 'lowpass', f0: 1900, f1: 260, peak: 0.22 * vol });
    // 2. Rising crystalline shrink sweep (~1.4s)
    this.playTone(ctx, out, { start: t0 + 0.35, dur: 1.25, f0: 329.63, f1: 1046.5, peak: 0.14 * vol, lpHz: 2800, attack: 0.12 });
    this.playTone(ctx, out, { start: t0 + 0.5, dur: 1.1, f0: 523.25, f1: 1318.5, peak: 0.11 * vol, lpHz: 3100, attack: 0.1 });
    // 3. Upbeat C-major victory fanfare
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      this.playTone(ctx, out, {
        start: t0 + 1.55 + idx * 0.11,
        dur: idx === 3 ? 0.65 : 0.22,
        f0: f,
        f1: f,
        peak: 0.16 * vol,
        lpHz: 2600,
        attack: 0.012,
      });
    });
  }

  dispose() {
    if (this.ctx) {
      try {
        void this.ctx.close();
      } catch {
        // Ignore
      }
      this.ctx = null;
      this.compressor = null;
      this.masterGain = null;
      this.noiseBuf = null;
    }
  }
}

export const raidAudioEngine = new RaidAudioEngineImpl();
