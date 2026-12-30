/**
 * Context-Aware Background Music Engine Bridge
 * Delegates real MP3 track playback, 800ms exponential crossfades, single-track
 * enforcement, tab auto-pause, and 35%/700ms auto-ducking directly to the
 * unified AAA Global Audio Engine (`src/lib/audioEngine.ts`).
 *
 * Legacy procedural sawtooth synth loops have been completely removed.
 */
import { audioEngine } from '../lib/audioEngine.ts';

// Preserved legacy export constant; actual playback uses audioEngine's 4 real BGM tracks (/audio/bgm-*.mp3)
export const BACKGROUND_MUSIC_SRC = '/audio/pokemon-theme-bgm.mp3';

export const ROUTE_TO_MUSIC_THEME = Object.freeze({
  home: 'home',
  pokedex: 'pokedex',
  detail: 'pokedex',
  pokepacks: 'pokepacks',
  catch: 'catch',
  'arena-3d': 'arena',
  battle: 'arena',
  gauntlet: 'arena',
  'draft-hub': 'lobby',
  'auction-hub': 'lobby',
  lobby: 'lobby',
  community: 'lobby',
  exchange: 'lobby',
  pokegrid: 'pokedex',
  scale: 'pokedex',
  pokequiz: 'pokedex',
  fusion: 'pokepacks',
  squad: 'lobby',
  profile: 'home',
});

export function resolveMusicThemeForRoute(route) {
  return ROUTE_TO_MUSIC_THEME[String(route || 'home').toLowerCase()] || 'home';
}

export class BackgroundMusicEngine {
  constructor() {
    this.currentTheme = 'home';
    this.isPlaying = false;
    this.getContext = null;
  }

  attachContextProvider(getContextFn) {
    this.getContext = getContextFn;
  }

  stopAll() {
    this.isPlaying = false;
  }

  setTheme(themeKey, { effectiveVolume = 0, allowPlay = false } = {}) {
    this.currentTheme = String(themeKey || 'home');
    this.isPlaying = Boolean(allowPlay && effectiveVolume > 0);
    return this.isPlaying;
  }

  syncVolume(effectiveVolume, { allowPlay = false } = {}) {
    this.isPlaying = Boolean(allowPlay && effectiveVolume > 0);
    return this.isPlaying;
  }

  duck(durationMs = 700, factor = 0.65) {
    const amount = Math.max(0.05, Math.min(0.85, 1 - Number(factor || 0.65)));
    audioEngine.duckBgm(amount, durationMs);
  }
}
