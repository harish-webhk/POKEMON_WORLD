import { audioEngine } from '../lib/audioEngine.ts';

let audioCtx: AudioContext | null = null;
let masterBus: AudioNode | null = null;
const lastPlayByCue = new Map<string, number>();

function getAudioBus(): { ctx: AudioContext; dest: AudioNode } | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
    masterBus = null;
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  if (!masterBus) {
    try {
      if (typeof audioCtx.createDynamicsCompressor === 'function') {
        const comp = audioCtx.createDynamicsCompressor();
        comp.threshold.setValueAtTime(-14, audioCtx.currentTime);
        comp.knee.setValueAtTime(18, audioCtx.currentTime);
        comp.ratio.setValueAtTime(5, audioCtx.currentTime);
        comp.attack.setValueAtTime(0.004, audioCtx.currentTime);
        comp.release.setValueAtTime(0.16, audioCtx.currentTime);
        comp.connect(audioCtx.destination);
        masterBus = comp;
      } else {
        masterBus = audioCtx.destination;
      }
    } catch {
      masterBus = audioCtx.destination;
    }
  }
  return { ctx: audioCtx, dest: masterBus };
}

function getEffectiveScale(): number {
  try {
    const s = audioEngine.getSettings();
    if (s && (s.muted || !s.sfxEnabled)) return 0;
    const master = typeof s?.masterVolume === 'number' ? s.masterVolume : 1;
    const sfx = typeof s?.sfxVolume === 'number' ? s.sfxVolume : 1;
    return Math.max(0, Math.min(1, master * sfx));
  } catch {
    return 1;
  }
}

export function isComparisonSfxEnabled(): boolean {
  return getEffectiveScale() > 0.001;
}

function canPlay(cueKey: string, cooldownMs = 95): boolean {
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const prev = lastPlayByCue.get(cueKey) || 0;
  if (now - prev < cooldownMs) return false;
  lastPlayByCue.set(cueKey, now);
  return true;
}

export function resetComparisonSfxCooldownForTests(): void {
  lastPlayByCue.clear();
  audioCtx = null;
  masterBus = null;
}

/**
 * Charge start: subtle low-volume rising pure-sine UI tick (zero noise).
 */
export function playChargeTick(volume = 0.14): boolean {
  const scale = getEffectiveScale();
  if (scale <= 0.001) return false;
  if (!canPlay('chargeTick', 75)) return false;
  const bus = getAudioBus();
  if (!bus) return false;

  const { ctx, dest } = bus;
  const peak = Math.max(0.001, Math.min(0.24, volume * scale));
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(580, now);
  osc.frequency.exponentialRampToValueAtTime(860, now + 0.055);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(peak, now + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);

  osc.connect(gain).connect(dest);
  osc.start(now);
  osc.stop(now + 0.075);
  return true;
}

/**
 * Strike contact frame: crisp pitched triangle sweep (240Hz -> 92Hz), no white-noise blast.
 */
export function playAttackHit(volume = 0.24): boolean {
  const scale = getEffectiveScale();
  if (scale <= 0.001) return false;
  if (!canPlay('attackHit', 90)) return false;
  const bus = getAudioBus();
  if (!bus) return false;

  const { ctx, dest } = bus;
  const peak = Math.max(0.001, Math.min(0.35, volume * scale));
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(240, now);
  osc.frequency.exponentialRampToValueAtTime(92, now + 0.09);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(peak, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);

  osc.connect(gain).connect(dest);
  osc.start(now);
  osc.stop(now + 0.12);
  return true;
}

/**
 * Loser shatter / Round lost: warm low-pass (620Hz) sine drop (195Hz -> 140Hz), zero noise.
 */
export function playDefeatCue(volume = 0.2): boolean {
  const scale = getEffectiveScale();
  if (scale <= 0.001) return false;
  if (!canPlay('defeatCue', 140)) return false;
  const bus = getAudioBus();
  if (!bus) return false;

  const { ctx, dest } = bus;
  const peak = Math.max(0.001, Math.min(0.35, volume * scale));
  const now = ctx.currentTime;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(620, now);

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(195, now);
  osc.frequency.setValueAtTime(140, now + 0.11);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(peak, now + 0.018);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);

  osc.connect(filter).connect(gain).connect(dest);
  osc.start(now);
  osc.stop(now + 0.3);
  return true;
}

/**
 * Clash victor / Round won: clean two-note ascending sine chime (523.25Hz -> 783.99Hz).
 */
export function playRoundWinCue(volume = 0.18): boolean {
  const scale = getEffectiveScale();
  if (scale <= 0.001) return false;
  if (!canPlay('roundWinCue', 120)) return false;
  const bus = getAudioBus();
  if (!bus) return false;

  const { ctx, dest } = bus;
  const peak = Math.max(0.001, Math.min(0.35, volume * scale));
  const now = ctx.currentTime;
  [523.25, 783.99].forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const t = now + i * 0.075;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(peak, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);

    osc.connect(gain).connect(dest);
    osc.start(t);
    osc.stop(t + 0.2);
  });
  return true;
}
