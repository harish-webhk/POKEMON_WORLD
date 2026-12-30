export const SOUND_SETTINGS_STORAGE_KEY = 'pokedraft_sound_settings_v1';

export const DEFAULT_AUDIO_SETTINGS = Object.freeze({
  muted: false,
  masterVolume: 1.0,
  sfxEnabled: true,
  sfxVolume: 0.8,
  musicEnabled: true,
  musicVolume: 0.45,
  // Legacy-compatible fields kept synchronized
  enabled: true,
  volume: 1.0,
});

function clampUnit(val, fallback) {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.round(Math.max(0, Math.min(1, num)) * 100) / 100;
}

export function normalizeAudioSettings(raw = {}) {
  const masterVolume = clampUnit(
    raw.masterVolume ?? raw.volume,
    DEFAULT_AUDIO_SETTINGS.masterVolume
  );
  const sfxVolume = clampUnit(raw.sfxVolume, DEFAULT_AUDIO_SETTINGS.sfxVolume);
  const musicVolume = clampUnit(raw.musicVolume, DEFAULT_AUDIO_SETTINGS.musicVolume);

  // Backwards compatibility: if old storage only had `enabled: false`, treat as muted
  const muted =
    typeof raw.muted === 'boolean'
      ? raw.muted
      : typeof raw.enabled === 'boolean' && raw.sfxEnabled === undefined
        ? !raw.enabled
        : DEFAULT_AUDIO_SETTINGS.muted;

  const sfxEnabled =
    typeof raw.sfxEnabled === 'boolean'
      ? raw.sfxEnabled
      : typeof raw.enabled === 'boolean'
        ? raw.enabled
        : DEFAULT_AUDIO_SETTINGS.sfxEnabled;

  const musicEnabled =
    typeof raw.musicEnabled === 'boolean'
      ? raw.musicEnabled
      : DEFAULT_AUDIO_SETTINGS.musicEnabled;

  return {
    muted,
    masterVolume,
    sfxEnabled,
    sfxVolume,
    musicEnabled,
    musicVolume,
    enabled: !muted && sfxEnabled,
    volume: masterVolume,
  };
}

export function loadAudioSettings() {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ...DEFAULT_AUDIO_SETTINGS };
  }
  try {
    const raw =
      window.localStorage.getItem('poke_legends_audio_settings_v2') ||
      window.localStorage.getItem(SOUND_SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_AUDIO_SETTINGS };
    return normalizeAudioSettings(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_AUDIO_SETTINGS };
  }
}

export function persistAudioSettings(settings) {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const normalized = normalizeAudioSettings(settings);
    window.localStorage.setItem(SOUND_SETTINGS_STORAGE_KEY, JSON.stringify(normalized));
    window.localStorage.setItem('poke_legends_audio_settings_v2', JSON.stringify(normalized));
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export function computeEffectiveSfxGain(settings) {
  if (!settings || settings.muted || !settings.sfxEnabled) return 0;
  return Math.max(0, Math.min(1, settings.masterVolume * settings.sfxVolume));
}

export function computeEffectiveMusicGain(settings, duckFactor = 1) {
  if (!settings || settings.muted || !settings.musicEnabled) return 0;
  return Math.max(
    0,
    Math.min(1, settings.masterVolume * settings.musicVolume * duckFactor)
  );
}
