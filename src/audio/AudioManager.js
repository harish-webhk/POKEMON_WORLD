import { emitAudioEvent, onAudioEvent } from './AudioEventBus.js';
import {
  DEFAULT_AUDIO_SETTINGS,
  computeEffectiveMusicGain,
  computeEffectiveSfxGain,
  normalizeAudioSettings,
} from './AudioSettings.js';
import {
  BACKGROUND_MUSIC_SRC,
  BackgroundMusicEngine,
  resolveMusicThemeForRoute,
} from './BackgroundMusicEngine.js';
import { playSoundDefinition } from './SoundPlayer.js';
import {
  ALL_CANONICAL_SOUND_IDS,
  SOUND_REGISTRY,
  getBattleTypeSoundId,
  resolveSoundId,
} from './SoundRegistry.js';
import { audioEngine } from '../lib/audioEngine.ts';

export { BACKGROUND_MUSIC_SRC, ALL_CANONICAL_SOUND_IDS, SOUND_REGISTRY, getBattleTypeSoundId };

/**
 * Direct canonical ID -> AAA Studio SFX routing map so core UI, Draft, Auction,
 * Online Social, and Battle events use our organic multi-layered studio engine.
 */
const CANONICAL_TO_STUDIO_SFX = Object.freeze({
  'ui.hover': 'uiHover',
  'ui.click': 'sfx-ui-select',
  'ui.confirm': 'sfx-ui-select',
  'ui.toggle': 'sfx-ui-select',
  'ui.navigate': 'sfx-ui-select',
  'ui.sidebar.select': 'sfx-ui-select',
  'ui.modal.open': 'sfx-popup-open',
  'ui.modal.close': 'sfx-popup-close',
  'ui.back': 'sfx-popup-close',
  'ui.error': 'sfx-ui-error',
  'ui.warning': 'sfx-ui-error',
  'pokemon.select': 'sfx-char-pick',
  'pokemon.squad.add': 'sfx-char-pick',
  'draft.pick': 'sfx-role-lock',
  'draft.lock': 'sfx-role-lock',
  'draft.complete': 'sfx-role-lock',
  'draft.skip': 'sfx-popup-close',
  'draft.timer': 'timerTick',
  'auction.bid': 'sfx-role-lock',
  'auction.win': 'sfx-gavel-sold',
  'auction.sold': 'sfx-gavel-sold',
  'social.friend_request': 'sfx-chat-ping',
  'social.invite': 'sfx-chat-ping',
  'social.room_joined': 'sfx-chat-ping',
  'social.match_found': 'sfx-win-sting',
  'battle.start': 'sfx-card-intro',
  'battle.hit': 'sfx-move-slash',
  'battle.super_effective': 'hitHeavy',
  'battle.critical': 'hitHeavy',
  'battle.ko': 'sfx-ko-drop',
  'battle.victory': 'sfx-win-sting',
  'battle.defeat': 'sfx-defeat-sting',
  'battle.clash.impact': 'sfx-classic-loss',
  'battle.clash.shatter': 'sfx-classic-loss',
  'battle.clash.swoosh': 'sfx-classic-reveal',
  'battle.clash.powerup': 'sfx-classic-reveal',
  'battle.clash.crack': 'sfx-classic-loss',
  'battle.guard': 'sfx-guard-clash',
  'grid.correct': 'sfx-card-flip',
  'grid.rare': 'sfx-card-flip',
  'grid.immaculate': 'sfx-card-flip',
  'grid.incorrect': 'sfx-ui-error',
  'pack.card.flip': 'sfx-card-flip',
  'reward.level_up': 'sfx-reward-coins',
  'achievement.unlocked': 'sfx-reward-coins',
  'trade.completed': 'sfx-reward-coins',
});

class AudioManagerImpl {
  constructor() {
    this.settings = normalizeAudioSettings(audioEngine.getSettings());
    this.unlockedByGesture = false;
    this.lastPlayedMs = new Map();
    this.subscribers = new Set();
    this.bgm = new BackgroundMusicEngine();

    // Keep AudioManager synchronized whenever audioEngine settings change directly
    audioEngine.subscribe((engineSettings) => {
      this.settings = normalizeAudioSettings(engineSettings);
      this.notifySubscribers();
    });

    onAudioEvent(({ eventId, meta }) => {
      this.play(eventId, meta);
    });
  }

  notifySubscribers() {
    const snapshot = this.getSettings();
    for (const fn of this.subscribers) {
      try {
        fn(snapshot);
      } catch {
        // Ignore subscriber error
      }
    }
  }

  ensureAudioContext() {
    return audioEngine.ensureStudioBus();
  }

  initBackgroundMusic() {
    audioEngine.init();
    return this.syncMusic({ allowPlay: this.unlockedByGesture });
  }

  markUserGesture() {
    this.unlockedByGesture = true;
    const ctx = audioEngine.unlock();
    this.syncMusic({ allowPlay: true });
    return ctx;
  }

  getSettings() {
    const live = normalizeAudioSettings(audioEngine.getSettings());
    this.settings = live;
    return {
      ...live,
      enabled: !live.muted && Boolean(live.sfxEnabled),
      volume: live.masterVolume,
    };
  }

  resetDebounce() {
    this.lastPlayedMs.clear();
  }

  updateSettings(patch = {}) {
    const updated = audioEngine.updateSettings(patch);
    this.settings = normalizeAudioSettings(updated);
    this.syncMusic({ allowPlay: this.unlockedByGesture });
    return this.getSettings();
  }

  // Convenience helpers for modals/callers
  setVolume(channel, value) {
    if (channel === 'music') return this.updateSettings({ musicVolume: Number(value) });
    if (channel === 'sfx') return this.updateSettings({ sfxVolume: Number(value) });
    return this.updateSettings({ masterVolume: Number(value) });
  }

  setMuted(muted) {
    return this.updateSettings({ muted: Boolean(muted) });
  }

  resetSettings() {
    const restored = audioEngine.resetSettings();
    this.settings = normalizeAudioSettings(restored);
    this.syncMusic({ allowPlay: this.unlockedByGesture });
    return this.getSettings();
  }

  subscribe(listener) {
    this.subscribers.add(listener);
    return () => this.subscribers.delete(listener);
  }

  syncMusic({ allowPlay = false } = {}) {
    const effVol = computeEffectiveMusicGain(this.getSettings());
    return this.bgm.syncVolume(effVol, { allowPlay: allowPlay && effVol > 0 });
  }

  setMusicThemeForRoute(route) {
    const theme = resolveMusicThemeForRoute(route);
    const effVol = computeEffectiveMusicGain(this.getSettings());
    audioEngine.setRouteTrack(String(route || 'home'));
    return this.bgm.setTheme(theme, {
      effectiveVolume: effVol,
      allowPlay: this.unlockedByGesture && effVol > 0,
    });
  }

  getActiveMusicTheme() {
    return this.bgm.currentTheme;
  }

  duckBackgroundMusic(durationMs = 700) {
    audioEngine.duckBgm(0.35, durationMs);
  }

  play(rawSoundId, { forceGesture = false, volumeMultiplier = 1, dedupeKey = null, bidCount, secondsLeft, type } = {}) {
    const current = this.getSettings();
    const effGain = computeEffectiveSfxGain(current);
    if (effGain <= 0) return false;

    if (dedupeKey) {
      return emitAudioEvent(rawSoundId, {
        dedupeKey,
        meta: { forceGesture, volumeMultiplier, bidCount, secondsLeft, type },
      });
    }

    if (forceGesture) {
      this.unlockedByGesture = true;
      audioEngine.unlock();
    }

    const canonicalId = resolveSoundId(rawSoundId);

    // 1. Route elemental move types directly to sculpted elementalSpecial textures
    if (canonicalId && canonicalId.startsWith('battle.type.')) {
      const elemType = type || canonicalId.replace('battle.type.', '');
      return audioEngine.playSfx('elementalSpecial', {
        type: elemType,
        volumeScale: volumeMultiplier,
        forceGesture,
      });
    }

    // 2. Route core UI/Draft/Auction/Social/Battle events directly to AAA Studio SFX
    const studioName = CANONICAL_TO_STUDIO_SFX[canonicalId];
    if (studioName) {
      return audioEngine.playSfx(studioName, {
        volumeScale: volumeMultiplier,
        forceGesture,
        bidCount,
        secondsLeft,
        type,
      });
    }

    // 3. Fallback for specialized game-mode registry sounds (Packs, Catch, Grid)
    // played cleanly through audioEngine's warm compressed studio bus
    const def = SOUND_REGISTRY[canonicalId];
    if (!def) return false;

    const nowMs = Date.now();
    const minGap = def.cooldownMs ?? 55;
    const prevMs = this.lastPlayedMs.get(canonicalId) || 0;
    if (nowMs - prevMs < minGap) return false;
    this.lastPlayedMs.set(canonicalId, nowMs);

    const ctx = audioEngine.ensureStudioBus();
    const dest = audioEngine.getStudioDestination();
    if (!ctx || !dest) return false;
    if (!this.unlockedByGesture && ctx.state === 'suspended') return false;

    if (def.duckMusic) {
      audioEngine.duckBgm(0.35, 700);
    }

    const finalScale = Math.max(0.05, Math.min(1, effGain * Number(volumeMultiplier || 1)));
    return playSoundDefinition(ctx, dest, def, finalScale);
  }

  playMoveType(typeName, opts = {}) {
    return audioEngine.playSfx('elementalSpecial', {
      type: String(typeName || 'normal').toLowerCase(),
      volumeScale: opts.volumeMultiplier ?? 1,
      forceGesture: Boolean(opts.forceGesture),
    });
  }

  preview(soundId = 'pokemon.shiny.reveal') {
    this.markUserGesture();
    if (soundId === 'uiClick' || soundId === 'draftLock') {
      return audioEngine.playSfx(soundId, { forceGesture: true });
    }
    return this.play(soundId, { forceGesture: true });
  }
}

export const audioManager = new AudioManagerImpl();
export { DEFAULT_AUDIO_SETTINGS };
