/**
 * PokéGrid Victory & Defeat Audio Bridge
 * Routes PokéGrid outcome cues through the unified AAA Global Audio Engine
 * while preserving PokéGrid's persisted mute/volume preferences.
 */
import { playSfx } from '../lib/audioEngine.ts';

const STORAGE_KEY = 'pda_pokegrid_sfx_prefs_v1';
const DEFAULT_PREFS = { muted: false, volume: 0.65 };

export function getPokeGridAudioPrefs() {
  if (typeof window === 'undefined') return { ...DEFAULT_PREFS };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw);
    return {
      muted: Boolean(parsed?.muted),
      volume: Math.max(0, Math.min(1, Number(parsed?.volume ?? DEFAULT_PREFS.volume))),
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function savePokeGridAudioPrefs(next) {
  const safe = {
    muted: Boolean(next?.muted),
    volume: Math.max(0, Math.min(1, Number(next?.volume ?? DEFAULT_PREFS.volume))),
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(safe));
    } catch {
      // Ignore storage quota errors
    }
  }
  return safe;
}

export function playPokeGridOutcomeSound(tier = 'perfect', overridePrefs = null) {
  if (typeof window === 'undefined') return false;
  const prefs = overridePrefs || getPokeGridAudioPrefs();
  if (prefs.muted || prefs.volume <= 0.01) return false;

  const isDefeat = tier === 'defeat';
  return playSfx(isDefeat ? 'roundLost' : 'roundWon', {
    volumeScale: Math.max(0.2, Math.min(1, prefs.volume)),
    forceGesture: true,
  });
}
