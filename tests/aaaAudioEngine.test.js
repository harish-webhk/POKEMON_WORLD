import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  BGM_CROSSFADE_MS,
  BGM_TRACK_URLS,
  CHAR_PICK_FILE,
  DEFAULT_DUCK_AMOUNT,
  DEFAULT_DUCK_DURATION_MS,
  DEFAULT_ENGINE_SETTINGS,
  MATCH_START_FILE,
  SFX_FILE_URLS,
  SFX_MANIFEST,
  SILENCE_TRIM_PREROLL_SEC,
  SILENCE_TRIM_THRESHOLD,
  UI_ATTACK_SEC,
  UI_BUTTERWORTH_LP_HZ,
  UI_BUTTERWORTH_LP_Q,
  UI_CLICK_PRESET,
  UI_CLICK_RECIPES,
  UI_CONFIRM_RECIPE,
  audioEngine,
  detectLeadingSilenceOffset,
  enterBattleMode,
  exitBattleMode,
  isNoBgmRoute,
  playMatchStartOnce,
  resolveBgmTrackForRoute,
  resolveCanonicalSfxKey,
} from '../src/lib/audioEngine.ts';
import { AudioProvider } from '../src/context/AudioContext.tsx';
import AudioControls from '../src/components/AudioControls.tsx';
import { QuickMutePill } from '../src/components/GlobalSoundControl.jsx';

describe('AAA Global Audio Engine — Real BGM Crossfades, Studio SFX & Cries', () => {
  beforeEach(() => {
    audioEngine.resetForTests();
  });

  it('keeps all 4 BGM files untouched on disk while routing only active hub/victory BGM tracks (never bgm-draft or bgm-battle)', () => {
    const audioDir = path.resolve(process.cwd(), 'public', 'audio');
    // Files remain untouched on disk
    for (const filename of ['bgm-hub.mp3', 'bgm-draft.mp3', 'bgm-battle.mp3', 'bgm-victory.mp3']) {
      const fullPath = path.join(audioDir, filename);
      expect(fs.existsSync(fullPath), `Missing audio asset on disk at ${fullPath}`).toBe(true);
      expect(fs.statSync(fullPath).size).toBeGreaterThan(100_000);
    }
    // Active BGM router excludes bgm-draft and bgm-battle so they are never fetched or played
    expect(BGM_TRACK_URLS).toEqual({
      hub: '/audio/bgm-hub.mp3',
      victory: '/audio/bgm-victory.mp3',
    });
  });

  it('uses zero-ring Warm Triad Bounce & Soft Major Triad synthesis for UI clicks/confirms and ships all 16 file-backed SFX clips (14 mp3 + 2 wav)', () => {
    const sfxDir = path.resolve(process.cwd(), 'public', 'audio', 'sfx');
    const keys = Object.keys(SFX_FILE_URLS);
    expect(keys.length).toBe(23);
    const fileBackedKeys = keys.filter((k) => !SFX_MANIFEST[k].proceduralOnly);
    expect(fileBackedKeys.length).toBe(16);

    // Verify new match-start & char-pick preset switches + all 4 WAV assets on disk
    expect(MATCH_START_FILE).toBe('sfx-match-start.wav');
    expect(CHAR_PICK_FILE).toBe('sfx-char-pick.wav');
    for (const wavName of [
      'sfx-match-start.wav',
      'sfx-match-start-snappy.wav',
      'sfx-char-pick.wav',
      'sfx-char-pick-soft.wav',
    ]) {
      const wavPath = path.join(sfxDir, wavName);
      expect(fs.existsSync(wavPath), `Missing ${wavName}`).toBe(true);
      expect(fs.statSync(wavPath).size).toBeGreaterThan(8_000);
    }

    expect(SFX_MANIFEST['sfx-match-start'].pitchJitter).toBe(0);
    expect(SFX_MANIFEST['sfx-match-start'].dryBus).toBe(true);
    expect(SFX_MANIFEST['sfx-char-pick'].pitchJitter).toBe(0.04);
    expect(SFX_MANIFEST['sfx-char-pick'].cooldownMs).toBe(65);
    expect(SFX_MANIFEST['sfx-char-pick'].dryBus).toBe(true);
    expect(resolveCanonicalSfxKey('matchStart')).toBe('sfx-match-start');
    expect(resolveCanonicalSfxKey('charPick')).toBe('sfx-char-pick');

    // playMatchStartOnce guards against duplicate replay for the same match key (StrictMode/Realtime-safe)
    playMatchStartOnce('test-match-key-1');
    expect(playMatchStartOnce('test-match-key-1')).toBe(false);

    // 1. Verify Warm Triad Bounce ('hybrid') & Warm Octave Bounce ('octave') + Soft Major Triad recipes
    expect(UI_CLICK_PRESET).toBe('hybrid');
    expect(UI_BUTTERWORTH_LP_HZ).toBe(1150);
    expect(UI_BUTTERWORTH_LP_Q).toBe(0.707);
    expect(UI_ATTACK_SEC).toBe(0.0045);

    expect(UI_CLICK_RECIPES.hybrid).toEqual([
      { freq: 261.63, startMs: 0, durMs: 95, gain: 0.18 },
      { freq: 329.63, startMs: 38, durMs: 90, gain: 0.125 },
      { freq: 523.25, startMs: 76, durMs: 130, gain: 0.085 },
    ]);
    expect(UI_CLICK_RECIPES.octave).toEqual([
      { freq: 246.94, startMs: 0, durMs: 110, gain: 0.18 },
      { freq: 493.88, startMs: 58, durMs: 135, gain: 0.11 },
    ]);
    expect(UI_CONFIRM_RECIPE).toEqual([
      { freq: 261.63, startMs: 0, durMs: 110, gain: 0.18 },
      { freq: 329.63, startMs: 50, durMs: 110, gain: 0.15 },
      { freq: 392.0, startMs: 100, durMs: 150, gain: 0.105 },
    ]);

    // 2. Old harsh UI mp3s are removed & marked proceduralOnly (zero 404 fetches, 55ms cooldown)
    for (const procKey of ['sfx-ui-select', 'sfx-role-lock']) {
      expect(SFX_MANIFEST[procKey].proceduralOnly).toBe(true);
      expect(SFX_MANIFEST[procKey].url).toBe('');
      expect(SFX_MANIFEST[procKey].cooldownMs).toBe(55);
      expect(fs.existsSync(path.join(sfxDir, `${procKey}.mp3`))).toBe(false);
    }

    // 3. All 14 combat/error/card/social/reward SFX clips exist on disk with valid bounds
    for (const key of keys) {
      const url = SFX_FILE_URLS[key];
      const spec = SFX_MANIFEST[key];
      expect(resolveCanonicalSfxKey(key)).toBe(key);
      if (spec.proceduralOnly) continue;
      const filename = path.basename(url);
      const fullPath = path.join(sfxDir, filename);
      expect(fs.existsSync(fullPath), `Missing SFX ${key} at ${fullPath}`).toBe(true);
      expect(fs.statSync(fullPath).size).toBeGreaterThan(8_000);
      expect(spec.maxDurationSec).toBeGreaterThan(0.2);
      expect(spec.maxDurationSec).toBeLessThanOrEqual(3.0);
      expect(spec.fadeOutSec).toBeGreaterThanOrEqual(0.02);
    }

    // Legacy StudioSfxName aliases resolve cleanly to canonical 16 SFX keys
    expect(resolveCanonicalSfxKey('uiClick')).toBe('sfx-ui-select');
    expect(resolveCanonicalSfxKey('draftLock')).toBe('sfx-role-lock');
    expect(resolveCanonicalSfxKey('uiError')).toBe('sfx-ui-error');
    expect(resolveCanonicalSfxKey('hitLight')).toBe('sfx-move-slash');
    expect(resolveCanonicalSfxKey('elementalSpecial')).toBe('sfx-move-elemental');
    expect(resolveCanonicalSfxKey('protectGuard')).toBe('sfx-guard-clash');
    expect(resolveCanonicalSfxKey('roundWon')).toBe('sfx-win-sting');
    expect(resolveCanonicalSfxKey('roundLost')).toBe('sfx-defeat-sting');
    expect(resolveCanonicalSfxKey('roundIntro')).toBe('sfx-card-intro');
    expect(resolveCanonicalSfxKey('cardFlip')).toBe('sfx-card-flip');
    expect(resolveCanonicalSfxKey('modalOpen')).toBe('sfx-popup-open');
    expect(resolveCanonicalSfxKey('modalClose')).toBe('sfx-popup-close');
    expect(resolveCanonicalSfxKey('friendJoined')).toBe('sfx-chat-ping');
    expect(resolveCanonicalSfxKey('rewardCoins')).toBe('sfx-reward-coins');
    expect(resolveCanonicalSfxKey('auctionSold')).toBe('sfx-gavel-sold');
    expect(resolveCanonicalSfxKey('koDrop')).toBe('sfx-ko-drop');
  });

  it('auto-trims leading silence in decoded AudioBuffers with 5ms pre-roll', () => {
    const sampleRate = 48000;
    const totalSamples = sampleRate; // 1.0s buffer
    const silentSamples = Math.floor(sampleRate * 0.18); // 180ms leading silence
    const channelData = new Float32Array(totalSamples);
    channelData.fill(0.001, 0, silentSamples); // below 0.008 threshold
    channelData.fill(0.42, silentSamples); // crisp transient at 180ms

    const mockBuffer = {
      sampleRate,
      length: totalSamples,
      numberOfChannels: 1,
      getChannelData: () => channelData,
    };

    const offset = detectLeadingSilenceOffset(
      mockBuffer,
      SILENCE_TRIM_THRESHOLD,
      SILENCE_TRIM_PREROLL_SEC
    );
    expect(offset).toBeCloseTo(0.175, 3); // 180ms - 5ms pre-roll = 175ms

    // Buffer starting immediately loud returns 0
    const immediateData = new Float32Array(1000).fill(0.5);
    const immediateOffset = detectLeadingSilenceOffset({
      sampleRate,
      length: 1000,
      numberOfChannels: 1,
      getChannelData: () => immediateData,
    });
    expect(immediateOffset).toBe(0);
  });

  it('suppresses BGM completely on all PokéDraft, PokéAuction, Arena 3D, and Battle routes (segment-safe, never falls back to bgm-hub)', () => {
    // Non-suppressed hub routes keep 'hub'
    for (const r of [
      '/',
      'home',
      '/squad',
      '/about',
      '/donate',
      '/settings',
      '/friends',
      '/friends/chat',
      'community',
      '/pokegrid',
      '/pokefusion',
      '/pokepacks',
      '/pokequiz',
      '/my-drafting-notes',
      '/auctioneer-guide',
    ]) {
      expect(isNoBgmRoute(r), `Should NOT suppress ${r}`).toBe(false);
      expect(resolveBgmTrackForRoute(r), `Route ${r}`).toBe('hub');
    }

    // All PokéDraft, PokéAuction, Arena 3D, lobby/setup, comparison, and battle routes return null (zero BGM)
    for (const r of [
      '/pokedraft',
      '/draft',
      '/draft/fe22670e-d393-4f93-857e-609640da4d43',
      'draft',
      'draft-local',
      'draft-hub',
      '/pokeauction',
      '/auction',
      '/auction/a4925203-f605-4265-a7c9-7ec300c1093a',
      'auction',
      'auction-local',
      'auction-hub',
      '/arena-3d',
      '/arena-3d/online',
      '/arena-3d/battle',
      'arena-3d/battle',
      '/matchup/room-42',
      'matchup',
      '/lobby/room-42',
      '/comparison/room-42',
      'battle',
      '/auto-battle',
      'battle-results',
      'results',
    ]) {
      expect(isNoBgmRoute(r), `Must suppress ${r}`).toBe(true);
      expect(resolveBgmTrackForRoute(r), `Route ${r} must have null BGM`).toBeNull();
    }
  });

  it('uses studio volume defaults (Master 100%, BGM 45%, SFX 80%) and 800ms crossfade + 35%/700ms ducking', () => {
    expect(DEFAULT_ENGINE_SETTINGS.masterVolume).toBe(1.0);
    expect(DEFAULT_ENGINE_SETTINGS.musicVolume).toBe(0.45);
    expect(DEFAULT_ENGINE_SETTINGS.sfxVolume).toBe(0.8);
    expect(BGM_CROSSFADE_MS).toBe(800);
    expect(DEFAULT_DUCK_AMOUNT).toBe(0.35);
    expect(DEFAULT_DUCK_DURATION_MS).toBe(700);

    const baseMusicGain = audioEngine.getEffectiveMusicGain();
    expect(baseMusicGain).toBeCloseTo(0.45, 2);

    // Safe ducking is a clean no-op when no BGM is actively playing (SFX gain never reduced)
    audioEngine.duckBgm(0.35, 700);
    expect(audioEngine.getEffectiveSfxGain()).toBeCloseTo(0.8, 2);

    // Muting immediately silences both BGM and SFX
    audioEngine.setMuted(true);
    expect(audioEngine.getEffectiveMusicGain()).toBe(0);
    expect(audioEngine.getEffectiveSfxGain()).toBe(0);

    // Independent sliders update channels cleanly
    audioEngine.setMuted(false);
    audioEngine.setMasterVolume(0.8);
    audioEngine.setMusicVolume(0.5);
    audioEngine.setSfxVolume(0.75);
    expect(audioEngine.getEffectiveSfxGain()).toBeCloseTo(0.6, 2);
  });

  it('keeps BGM locked off across Draft/Auction battle entry, exit, and mute toggles while allowing Hub/PokéGrid BGM on return', () => {
    // On Draft route -> strictly suppressed, SFX stays full quality
    audioEngine.setRouteTrack('/draft/fe22670e-d393-4f93-857e-609640da4d43');
    expect(audioEngine.isBgmSuppressed()).toBe(true);
    expect(audioEngine.getDesiredTrack()).toBeNull();
    expect(audioEngine.getEffectiveSfxGain()).toBeCloseTo(0.8, 2);

    // Entering and exiting battle mode while still on Draft keeps BGM strictly OFF
    enterBattleMode('auto-battle-arena');
    expect(audioEngine.isBgmSuppressed()).toBe(true);
    expect(audioEngine.getDesiredTrack()).toBeNull();

    exitBattleMode('auto-battle-arena');
    expect(audioEngine.isBgmSuppressed()).toBe(true);
    expect(audioEngine.getDesiredTrack()).toBeNull();

    // Toggling mute OFF -> ON on Draft unmutes SFX cleanly without starting BGM
    audioEngine.setMuted(true);
    audioEngine.setMuted(false);
    expect(audioEngine.getDesiredTrack()).toBeNull();
    expect(audioEngine.getEffectiveSfxGain()).toBeCloseTo(0.8, 2);

    // Navigating away to Homepage resumes 'hub' cleanly
    audioEngine.setRouteTrack('/');
    expect(audioEngine.isBgmSuppressed()).toBe(false);
    expect(audioEngine.getDesiredTrack()).toBe('hub');

    // Battle lock on non-suppressed route still suppresses BGM until exited
    enterBattleMode('arena3d-live-battle');
    expect(audioEngine.isBgmSuppressed()).toBe(true);
    expect(audioEngine.getDesiredTrack()).toBeNull();
    exitBattleMode('arena3d-live-battle');
    expect(audioEngine.getDesiredTrack()).toBe('hub');

    // PokéGrid victory override still works cleanly on non-Draft/Auction route
    audioEngine.setRouteTrack('/pokegrid');
    audioEngine.pushBgmOverride('pokegrid-standalone-result', 'victory');
    expect(audioEngine.getDesiredTrack()).toBe('victory');
    audioEngine.popBgmOverride('pokegrid-standalone-result');
    expect(audioEngine.getDesiredTrack()).toBe('hub');
  });

  it('silently tracks failed optional BGM tracks and formats official PokéAPI cry URLs', () => {
    audioEngine.markTrackFailedForTests('draft');
    expect(audioEngine.isTrackFailed('draft')).toBe(true);
    expect(() => audioEngine.setRouteTrack('/draft')).not.toThrow();

    expect(audioEngine.getPokemonCryUrl(25)).toBe(
      'https://raw.githubusercontent.com/PokeAPI/cries/main/cries/pokemon/latest/25.ogg'
    );
    expect(audioEngine.getPokemonCryUrl('448')).toBe(
      'https://raw.githubusercontent.com/PokeAPI/cries/main/cries/pokemon/latest/448.ogg'
    );
  });

  it('strictly decouples Music (BGM) and SFX (Sound Effects & Cries) toggles across Hub and Battle routes', () => {
    // 1. On Homepage: Music OFF + SFX ON -> Music silent, SFX stays full volume
    audioEngine.setRouteTrack('/');
    audioEngine.setMusicEnabled(false);
    audioEngine.setSfxEnabled(true);
    expect(audioEngine.getEffectiveMusicGain()).toBe(0);
    expect(audioEngine.getEffectiveSfxGain()).toBeCloseTo(0.8, 2);

    // 2. On Homepage: Music ON + SFX OFF -> Music audible, SFX silent
    audioEngine.setMusicEnabled(true);
    audioEngine.setSfxEnabled(false);
    expect(audioEngine.getEffectiveMusicGain()).toBeCloseTo(0.45, 2);
    expect(audioEngine.getEffectiveSfxGain()).toBe(0);

    // 3. On Draft Auto Battle (/draft/fe22670e-d393-4f93-857e-609640da4d43):
    // Even with Music ON + SFX ON, BGM gain is strictly 0 while SFX stays full volume
    audioEngine.setSfxEnabled(true);
    audioEngine.setRouteTrack('/draft/fe22670e-d393-4f93-857e-609640da4d43');
    expect(audioEngine.isBgmSuppressed()).toBe(true);
    expect(audioEngine.getEffectiveMusicGain()).toBe(0);
    expect(audioEngine.getEffectiveSfxGain()).toBeCloseTo(0.8, 2);

    // 4. Legacy toggleMute() maps ONLY to Music — never silences SFX or cries
    audioEngine.setRouteTrack('/');
    audioEngine.setMusicEnabled(true);
    audioEngine.setSfxEnabled(true);
    audioEngine.toggleMute();
    expect(audioEngine.getSettings().musicEnabled).toBe(false);
    expect(audioEngine.getSettings().sfxEnabled).toBe(true);
    expect(audioEngine.getEffectiveMusicGain()).toBe(0);
    expect(audioEngine.getEffectiveSfxGain()).toBeCloseTo(0.8, 2);

    // 5. toggleSfx() toggles SFX ONLY without changing musicEnabled
    audioEngine.toggleSfx();
    expect(audioEngine.getSettings().sfxEnabled).toBe(false);
    expect(audioEngine.getSettings().musicEnabled).toBe(false);
    audioEngine.toggleSfx();
    expect(audioEngine.getSettings().sfxEnabled).toBe(true);
    expect(audioEngine.getSettings().musicEnabled).toBe(false);
  });

  it('renders AudioProvider, QuickMutePill, and AudioControls (header/compact/settings) via SSR', () => {
    const html = renderToStaticMarkup(
      React.createElement(AudioProvider, null, React.createElement(QuickMutePill))
    );
    expect(html).toContain('global-quick-mute-pill');
    expect(html).toContain('min-h-[44px]');
    expect(html).toContain('min-w-[44px]');

    for (const variant of ['header', 'compact', 'settings']) {
      const ctrlHtml = renderToStaticMarkup(
        React.createElement(
          AudioProvider,
          null,
          React.createElement(AudioControls, { variant })
        )
      );
      expect(ctrlHtml, `AudioControls variant=${variant} music toggle`).toContain(
        'aria-label="Toggle background music"'
      );
      expect(ctrlHtml, `AudioControls variant=${variant} sfx toggle`).toContain(
        'aria-label="Toggle sound effects"'
      );
    }
  });

  it('eliminates duplicate AudioContext / new Audio() calls outside src/lib/audioEngine.ts', () => {
    const legacyFiles = [
      'src/audio/AudioManager.js',
      'src/audio/BackgroundMusicEngine.js',
      'src/lib/battleAudio.ts',
      'src/pokegrid/pokegridResultAudio.js',
      'src/components/draft/AutoBattleArena.tsx',
    ];
    for (const rel of legacyFiles) {
      const content = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
      expect(content, `${rel} should not instantiate its own AudioContext`).not.toMatch(
        /new\s+(window\.)?(AudioContext|webkitAudioContext)\s*\(/
      );
      expect(content, `${rel} should not instantiate raw new Audio()`).not.toMatch(
        /new\s+(window\.)?Audio\s*\(/
      );
    }
  });
});
