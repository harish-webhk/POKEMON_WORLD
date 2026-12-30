import {
  ALL_CANONICAL_SOUND_IDS,
  BACKGROUND_MUSIC_SRC,
  SOUND_REGISTRY,
  audioManager,
  getBattleTypeSoundId,
} from '../audio/AudioManager.js';

export {
  ALL_CANONICAL_SOUND_IDS,
  BACKGROUND_MUSIC_SRC,
  SOUND_REGISTRY,
  audioManager,
  getBattleTypeSoundId,
};

export const SOUND_EFFECT_CATALOG = Object.freeze([
  ...ALL_CANONICAL_SOUND_IDS,
  'click',
  'confirm',
  'navigate',
  'select',
  'teamAdd',
  'success',
  'error',
  'warning',
  'countdown',
  'turnChange',
  'handoff',
  'draftComplete',
  'bidSubmit',
  'auctionWin',
  'battleStart',
  'roundVictory',
  'matchVictory',
  'matchComplete',
  'clashPowerUp',
  'clashSwoosh',
  'clashImpact',
  'clashCrack',
  'clashShatter',
]);

export function initBackgroundMusic() {
  return audioManager.initBackgroundMusic();
}

export function markUserAudioGesture() {
  return audioManager.markUserGesture();
}

export function getSoundSettings() {
  return audioManager.getSettings();
}

export function setMuted(muted) {
  return audioManager.updateSettings({ muted: Boolean(muted) });
}

export function setSoundEnabled(enabled) {
  const on = Boolean(enabled);
  return audioManager.updateSettings({
    sfxEnabled: on,
    muted: on ? false : audioManager.getSettings().muted,
  });
}

export function setMasterVolume(volume) {
  return audioManager.updateSettings({ masterVolume: Number(volume) });
}

export function setSoundVolume(volume) {
  return audioManager.updateSettings({ masterVolume: Number(volume) });
}

export function setSfxVolume(volume) {
  return audioManager.updateSettings({ sfxVolume: Number(volume) });
}

export function setMusicEnabled(musicEnabled) {
  return audioManager.updateSettings({ musicEnabled: Boolean(musicEnabled) });
}

export function setMusicVolume(volume) {
  return audioManager.updateSettings({ musicVolume: Number(volume) });
}

export function resetSoundSettings() {
  return audioManager.resetSettings();
}

export function subscribeSoundSettings(listener) {
  return audioManager.subscribe(listener);
}

export function setMusicThemeForRoute(route) {
  return audioManager.setMusicThemeForRoute(route);
}

export function getActiveMusicTheme() {
  return audioManager.getActiveMusicTheme();
}

export function duckBackgroundMusic(durationMs = 1100) {
  return audioManager.duckBackgroundMusic(durationMs);
}

export function playSound(soundId, options = {}) {
  return audioManager.play(soundId, options);
}

export function playMoveTypeSound(typeName, options = {}) {
  return audioManager.playMoveType(typeName, options);
}

export function previewSound(soundId = 'pokemon.shiny.reveal') {
  return audioManager.preview(soundId);
}

export function resetSoundDebounceForTests() {
  audioManager.resetDebounce();
}
