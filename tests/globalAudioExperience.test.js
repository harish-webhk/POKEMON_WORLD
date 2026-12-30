import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_AUDIO_SETTINGS,
  computeEffectiveMusicGain,
  computeEffectiveSfxGain,
  normalizeAudioSettings,
} from '../src/audio/AudioSettings.js';
import {
  ALL_CANONICAL_SOUND_IDS,
  SOUND_REGISTRY,
  getBattleTypeSoundId,
  resolveSoundId,
} from '../src/audio/SoundRegistry.js';
import { resolveMusicThemeForRoute } from '../src/audio/BackgroundMusicEngine.js';
import { clearAudioEventDedupe, emitAudioEvent } from '../src/audio/AudioEventBus.js';
import {
  getActiveMusicTheme,
  getSoundSettings,
  resetSoundSettings,
  setMasterVolume,
  setMusicEnabled,
  setMusicThemeForRoute,
  setMusicVolume,
  setMuted,
  setSfxVolume,
  setSoundEnabled,
} from '../src/services/soundManager.js';
import GlobalSoundControl from '../src/components/GlobalSoundControl.jsx';

describe('Global Audio Architecture — Registry, Settings & Priorities', () => {
  it('registers complete canonical sound categories across UI, Pokémon, Packs, Catch, Battles, Exchange, Grid, Rewards, and Social', () => {
    const requiredIds = [
      'ui.navigate',
      'ui.sidebar.select',
      'ui.modal.open',
      'ui.modal.close',
      'pokemon.select',
      'pokemon.shiny.reveal',
      'pokemon.legendary.reveal',
      'pack.open',
      'pack.card.flip',
      'pack.legendary.reveal',
      'pack.shiny.reveal',
      'catch.ball.throw',
      'catch.ball.impact',
      'catch.ball.shake',
      'catch.success',
      'catch.escape',
      'battle.start',
      'battle.super_effective',
      'battle.victory',
      'battle.type.fire',
      'battle.type.water',
      'battle.type.electric',
      'battle.type.dragon',
      'trade.completed',
      'trade.evolution',
      'grid.correct',
      'grid.immaculate',
      'reward.level_up',
      'achievement.unlocked',
      'social.friend_request',
      'social.invite',
    ];

    for (const id of requiredIds) {
      expect(ALL_CANONICAL_SOUND_IDS).toContain(id);
      expect(SOUND_REGISTRY[id].layers.length).toBeGreaterThan(0);
    }

    // Priority 1 reveals and victories duck background music
    expect(SOUND_REGISTRY['pokemon.shiny.reveal'].priority).toBe(1);
    expect(SOUND_REGISTRY['pokemon.shiny.reveal'].duckMusic).toBe(true);
    expect(SOUND_REGISTRY['reward.level_up'].priority).toBe(1);
    expect(SOUND_REGISTRY['reward.level_up'].duckMusic).toBe(true);
    expect(SOUND_REGISTRY['trade.completed'].priority).toBe(1);

    // Backwards-compatible legacy aliases resolve cleanly
    expect(resolveSoundId('click')).toBe('ui.click');
    expect(resolveSoundId('matchVictory')).toBe('battle.victory');
    expect(resolveSoundId('auctionWin')).toBe('auction.win');
    expect(getBattleTypeSoundId('fire')).toBe('battle.type.fire');
    expect(getBattleTypeSoundId('electric')).toBe('battle.type.electric');
  });

  it('computes independent Master, SFX, Music, and Mute gains accurately and restores defaults', () => {
    const base = normalizeAudioSettings(DEFAULT_AUDIO_SETTINGS);
    expect(computeEffectiveSfxGain(base)).toBeGreaterThan(0);
    expect(computeEffectiveMusicGain(base)).toBeGreaterThan(0);

    // Muting silences both SFX and Music immediately
    setMuted(true);
    expect(computeEffectiveSfxGain(getSoundSettings())).toBe(0);
    expect(computeEffectiveMusicGain(getSoundSettings())).toBe(0);

    // Unmute & adjust individual channels independently
    setMuted(false);
    setMasterVolume(0.8);
    setSfxVolume(0.5);
    setMusicEnabled(true);
    setMusicVolume(0.25);
    const updated = getSoundSettings();
    expect(updated.masterVolume).toBe(0.8);
    expect(updated.sfxVolume).toBe(0.5);
    expect(updated.musicVolume).toBe(0.25);

    // Disable SFX while leaving Music active
    setSoundEnabled(false);
    expect(computeEffectiveSfxGain(getSoundSettings())).toBe(0);
    expect(computeEffectiveMusicGain(getSoundSettings())).toBeGreaterThan(0);

    // Reset restores clean defaults
    const restored = resetSoundSettings();
    expect(restored.muted).toBe(false);
    expect(restored.masterVolume).toBe(DEFAULT_AUDIO_SETTINGS.masterVolume);
    expect(restored.sfxVolume).toBe(DEFAULT_AUDIO_SETTINGS.sfxVolume);
    expect(restored.musicVolume).toBe(DEFAULT_AUDIO_SETTINGS.musicVolume);
  });

  it('maps application routes to context-aware background music themes', () => {
    expect(resolveMusicThemeForRoute('home')).toBe('home');
    expect(resolveMusicThemeForRoute('pokedex')).toBe('pokedex');
    expect(resolveMusicThemeForRoute('pokepacks')).toBe('pokepacks');
    expect(resolveMusicThemeForRoute('catch')).toBe('catch');
    expect(resolveMusicThemeForRoute('arena-3d')).toBe('arena');
    expect(resolveMusicThemeForRoute('community')).toBe('lobby');

    setMusicThemeForRoute('home');
    expect(getActiveMusicTheme()).toBe('home');
  });

  it('deduplicates rapid realtime audio events by dedupeKey', () => {
    clearAudioEventDedupe();
    const first = emitAudioEvent('trade.completed', {
      dedupeKey: 'rt-trade-123',
      dedupeWindowMs: 5000,
    });
    const duplicate = emitAudioEvent('trade.completed', {
      dedupeKey: 'rt-trade-123',
      dedupeWindowMs: 5000,
    });
    expect(first).toBe(true);
    expect(duplicate).toBe(false);
  });

  it('renders GlobalSoundControl cleanly via SSR', () => {
    const html = renderToStaticMarkup(React.createElement(GlobalSoundControl));
    expect(html).toContain('Global sound settings');
    expect(html).toContain('global-sound-btn');
  });
});
