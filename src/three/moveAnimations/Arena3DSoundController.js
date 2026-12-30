import { getSoundSettings } from '../../services/soundManager.js';

let moveAudioCtx = null;

function getSafeAudioContext() {
  if (typeof window === 'undefined') return null;
  const settings = getSoundSettings();
  if (!settings.enabled || settings.volume <= 0) return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!moveAudioCtx) {
    try {
      moveAudioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  if (moveAudioCtx.state === 'suspended') {
    moveAudioCtx.resume().catch(() => {});
  }
  return { ctx: moveAudioCtx, volume: settings.volume };
}

const SOUND_PROFILES = {
  fire_stream: { type: 'sawtooth', startFreq: 210, endFreq: 95, dur: 0.36, gain: 0.22 },
  fire_blast: { type: 'sawtooth', startFreq: 320, endFreq: 55, dur: 0.45, gain: 0.28 },
  water_cannon: { type: 'triangle', startFreq: 520, endFreq: 160, dur: 0.35, gain: 0.26 },
  water_wave: { type: 'sine', startFreq: 360, endFreq: 120, dur: 0.42, gain: 0.24 },
  electric_bolt: { type: 'square', startFreq: 980, endFreq: 290, dur: 0.24, gain: 0.2 },
  ground_quake: { type: 'triangle', startFreq: 110, endFreq: 42, dur: 0.5, gain: 0.32 },
  ice_beam: { type: 'sine', startFreq: 1320, endFreq: 680, dur: 0.34, gain: 0.2 },
  grass_beam: { type: 'triangle', startFreq: 660, endFreq: 380, dur: 0.38, gain: 0.22 },
  grass_whip: { type: 'triangle', startFreq: 740, endFreq: 260, dur: 0.16, gain: 0.2 },
  psychic_wave: { type: 'sine', startFreq: 780, endFreq: 1140, dur: 0.32, gain: 0.2 },
  dragon_beam: { type: 'sawtooth', startFreq: 440, endFreq: 175, dur: 0.4, gain: 0.24 },
  rock_crash: { type: 'square', startFreq: 150, endFreq: 52, dur: 0.3, gain: 0.24 },
  steel_clang: { type: 'triangle', startFreq: 1480, endFreq: 920, dur: 0.26, gain: 0.22 },
  flying_slash: { type: 'sine', startFreq: 920, endFreq: 340, dur: 0.22, gain: 0.2 },
  dark_slash: { type: 'sawtooth', startFreq: 380, endFreq: 115, dur: 0.24, gain: 0.22 },
  ghost_wisp: { type: 'sine', startFreq: 480, endFreq: 640, dur: 0.34, gain: 0.2 },
  fairy_sparkle: { type: 'sine', startFreq: 1180, endFreq: 1580, dur: 0.28, gain: 0.18 },
  fighting_strike: { type: 'square', startFreq: 260, endFreq: 72, dur: 0.2, gain: 0.25 },
  poison_splash: { type: 'triangle', startFreq: 300, endFreq: 140, dur: 0.26, gain: 0.2 },
  bug_buzz: { type: 'sawtooth', startFreq: 680, endFreq: 540, dur: 0.28, gain: 0.16 },
  protect_shield: { type: 'sine', startFreq: 880, endFreq: 1320, dur: 0.24, gain: 0.2 },
  heal_chime: { type: 'sine', startFreq: 587, endFreq: 1174, dur: 0.36, gain: 0.22 },
  physical_impact: { type: 'triangle', startFreq: 200, endFreq: 68, dur: 0.18, gain: 0.24 },
};

/**
 * Plays synthesized move-specific SFX respecting the existing `soundManager` mute/volume state.
 */
export function playMoveAnimationSound(soundPreset = 'physical_impact') {
  const audio = getSafeAudioContext();
  if (!audio) return false;

  const spec = SOUND_PROFILES[soundPreset] || SOUND_PROFILES.physical_impact;
  try {
    const { ctx, volume } = audio;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = spec.type;
    osc.frequency.setValueAtTime(spec.startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, spec.endFreq), now + spec.dur);

    const effGain = Math.min(0.45, spec.gain * volume);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(effGain, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + spec.dur);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + spec.dur + 0.02);
    return true;
  } catch {
    return false;
  }
}
