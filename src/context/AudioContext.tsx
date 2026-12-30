import React, { createContext, useCallback, useContext, useEffect, useId, useMemo, useState } from 'react';
import {
  type AudioEngineSettings,
  type BgmTrackKey,
  type PlaySfxOptions,
  type StudioSfxName,
  BGM_TRACK_LABELS,
  audioEngine,
} from '../lib/audioEngine.ts';

export interface AudioContextValue {
  settings: AudioEngineSettings;
  activeTrack: BgmTrackKey | null;
  activeTrackLabel: string;
  bgmSuppressed: boolean;
  musicEnabled: boolean;
  sfxEnabled: boolean;
  isMuted: boolean;
  setMuted: (muted: boolean) => void;
  toggleMute: () => void;
  toggleMusic: () => void;
  toggleSfx: () => void;
  setMasterVolume: (volume: number) => void;
  setMusicVolume: (volume: number) => void;
  setSfxVolume: (volume: number) => void;
  setMusicEnabled: (enabled: boolean) => void;
  setSfxEnabled: (enabled: boolean) => void;
  resetSettings: () => void;
  setRouteTrack: (routeOrPath: string) => BgmTrackKey | null;
  setBgmTrack: (track: BgmTrackKey | null) => BgmTrackKey | null;
  pushBgmOverride: (id: string, track: BgmTrackKey) => void;
  popBgmOverride: (id: string) => void;
  enterBattleMode: (lockId?: string) => void;
  exitBattleMode: (lockId?: string) => void;
  duckBgm: (amount?: number, durationMs?: number) => void;
  playSfx: (name: StudioSfxName, options?: PlaySfxOptions) => boolean;
  playPokemonCry: (pokemonId: number | string, volumeScale?: number) => boolean;
  unlock: () => void;
}

const AudioReactContext = createContext<AudioContextValue | null>(null);

export function AudioProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<AudioEngineSettings>(() => audioEngine.getSettings());
  const [activeTrack, setActiveTrack] = useState<BgmTrackKey | null>(() =>
    audioEngine.getDesiredTrack()
  );

  useEffect(() => {
    audioEngine.init();
    const unsubSettings = audioEngine.subscribe(setSettings);
    const unsubTrack = audioEngine.subscribeTrack(setActiveTrack);
    return () => {
      unsubSettings();
      unsubTrack();
    };
  }, []);

  const setMuted = useCallback((muted: boolean) => {
    audioEngine.setMuted(muted);
  }, []);

  const toggleMute = useCallback(() => {
    audioEngine.toggleMute();
  }, []);

  const toggleMusic = useCallback(() => {
    audioEngine.toggleMusic();
  }, []);

  const toggleSfx = useCallback(() => {
    audioEngine.toggleSfx();
  }, []);

  const setMasterVolume = useCallback((volume: number) => {
    audioEngine.unlock();
    audioEngine.setMasterVolume(volume);
  }, []);

  const setMusicVolume = useCallback((volume: number) => {
    audioEngine.unlock();
    audioEngine.setMusicVolume(volume);
  }, []);

  const setSfxVolume = useCallback((volume: number) => {
    audioEngine.unlock();
    audioEngine.setSfxVolume(volume);
  }, []);

  const setMusicEnabled = useCallback((enabled: boolean) => {
    audioEngine.unlock();
    audioEngine.setMusicEnabled(enabled);
  }, []);

  const setSfxEnabled = useCallback((enabled: boolean) => {
    audioEngine.unlock();
    audioEngine.setSfxEnabled(enabled);
  }, []);

  const resetSettings = useCallback(() => {
    audioEngine.resetSettings();
  }, []);

  const setRouteTrack = useCallback((routeOrPath: string) => {
    return audioEngine.setRouteTrack(routeOrPath);
  }, []);

  const setBgmTrack = useCallback((track: BgmTrackKey | null) => {
    return audioEngine.setBgmTrack(track);
  }, []);

  const pushBgmOverride = useCallback((id: string, track: BgmTrackKey) => {
    audioEngine.pushBgmOverride(id, track);
  }, []);

  const popBgmOverride = useCallback((id: string) => {
    audioEngine.popBgmOverride(id);
  }, []);

  const enterBattleMode = useCallback((lockId?: string) => {
    audioEngine.enterBattleMode(lockId);
  }, []);

  const exitBattleMode = useCallback((lockId?: string) => {
    audioEngine.exitBattleMode(lockId);
  }, []);

  const duckBgm = useCallback((amount?: number, durationMs?: number) => {
    audioEngine.duckBgm(amount, durationMs);
  }, []);

  const playSfx = useCallback((name: StudioSfxName, options?: PlaySfxOptions) => {
    return audioEngine.playSfx(name, options);
  }, []);

  const playPokemonCry = useCallback((pokemonId: number | string, volumeScale?: number) => {
    return audioEngine.playPokemonCry(pokemonId, volumeScale);
  }, []);

  const unlock = useCallback(() => {
    audioEngine.unlock();
  }, []);

  const bgmSuppressed = audioEngine.isBgmSuppressed();
  const musicEnabled = !settings.muted && Boolean(settings.musicEnabled);
  const sfxEnabled = !settings.muted && Boolean(settings.sfxEnabled);

  const value = useMemo<AudioContextValue>(
    () => ({
      settings,
      activeTrack,
      activeTrackLabel: activeTrack ? BGM_TRACK_LABELS[activeTrack] || 'Twilight Hub' : 'Silent (SFX Only)',
      bgmSuppressed,
      musicEnabled,
      sfxEnabled,
      isMuted: settings.muted || (!settings.musicEnabled && !settings.sfxEnabled),
      setMuted,
      toggleMute,
      toggleMusic,
      toggleSfx,
      setMasterVolume,
      setMusicVolume,
      setSfxVolume,
      setMusicEnabled,
      setSfxEnabled,
      resetSettings,
      setRouteTrack,
      setBgmTrack,
      pushBgmOverride,
      popBgmOverride,
      enterBattleMode,
      exitBattleMode,
      duckBgm,
      playSfx,
      playPokemonCry,
      unlock,
    }),
    [
      settings,
      activeTrack,
      bgmSuppressed,
      musicEnabled,
      sfxEnabled,
      setMuted,
      toggleMute,
      toggleMusic,
      toggleSfx,
      setMasterVolume,
      setMusicVolume,
      setSfxVolume,
      setMusicEnabled,
      setSfxEnabled,
      resetSettings,
      setRouteTrack,
      setBgmTrack,
      pushBgmOverride,
      popBgmOverride,
      enterBattleMode,
      exitBattleMode,
      duckBgm,
      playSfx,
      playPokemonCry,
      unlock,
    ]
  );

  return <AudioReactContext.Provider value={value}>{children}</AudioReactContext.Provider>;
}

/**
 * Access global audio controls anywhere in the component tree.
 * Safe to call outside AudioProvider (e.g. isolated SSR/unit tests) via direct engine fallback.
 */
export function useAudio(): AudioContextValue {
  const ctx = useContext(AudioReactContext);
  if (ctx) return ctx;
  const snap = audioEngine.getSettings();
  const track = audioEngine.getDesiredTrack();
  return {
    settings: snap,
    activeTrack: track,
    activeTrackLabel: track ? BGM_TRACK_LABELS[track] || 'Twilight Hub' : 'Silent (SFX Only)',
    bgmSuppressed: audioEngine.isBgmSuppressed(),
    musicEnabled: !snap.muted && Boolean(snap.musicEnabled),
    sfxEnabled: !snap.muted && Boolean(snap.sfxEnabled),
    isMuted: snap.muted || (!snap.musicEnabled && !snap.sfxEnabled),
    setMuted: (m) => audioEngine.setMuted(m),
    toggleMute: () => {
      audioEngine.toggleMute();
    },
    toggleMusic: () => {
      audioEngine.toggleMusic();
    },
    toggleSfx: () => {
      audioEngine.toggleSfx();
    },
    setMasterVolume: (v) => audioEngine.setMasterVolume(v),
    setMusicVolume: (v) => audioEngine.setMusicVolume(v),
    setSfxVolume: (v) => audioEngine.setSfxVolume(v),
    setMusicEnabled: (e) => audioEngine.setMusicEnabled(e),
    setSfxEnabled: (e) => audioEngine.setSfxEnabled(e),
    resetSettings: () => audioEngine.resetSettings(),
    setRouteTrack: (r) => audioEngine.setRouteTrack(r),
    setBgmTrack: (t) => audioEngine.setBgmTrack(t),
    pushBgmOverride: (id, t) => audioEngine.pushBgmOverride(id, t),
    popBgmOverride: (id) => audioEngine.popBgmOverride(id),
    enterBattleMode: (id) => audioEngine.enterBattleMode(id),
    exitBattleMode: (id) => audioEngine.exitBattleMode(id),
    duckBgm: (a, d) => audioEngine.duckBgm(a, d),
    playSfx: (n, o) => audioEngine.playSfx(n, o),
    playPokemonCry: (id, v) => audioEngine.playPokemonCry(id, v),
    unlock: () => {
      audioEngine.unlock();
    },
  };
}

/**
 * Declaratively hold the battle BGM suppression lock while a battle view is mounted.
 * Releases cleanly on unmount; if the active route is a no-BGM route (Draft/Auction),
 * BGM remains strictly off.
 */
export function useBattleBgmLock(active = true, customId?: string): void {
  const reactId = useId();
  const lockId = customId || `battle-bgm-lock-${reactId}`;

  useEffect(() => {
    if (!active) {
      audioEngine.exitBattleMode(lockId);
      return undefined;
    }
    audioEngine.enterBattleMode(lockId);
    return () => {
      audioEngine.exitBattleMode(lockId);
    };
  }, [lockId, active]);
}

/**
 * Declaratively switch BGM to a specific track while a view/overlay is mounted
 * (e.g., AutoBattleArena -> 'battle', BattleResultsScreen -> 'victory') and
 * automatically crossfade back when unmounted.
 */
export function useBgmTrackOverride(track: BgmTrackKey | null | undefined, customId?: string): void {
  const reactId = useId();
  const overrideId = customId || `bgm-override-${reactId}`;

  useEffect(() => {
    if (!track) {
      audioEngine.popBgmOverride(overrideId);
      return undefined;
    }
    audioEngine.pushBgmOverride(overrideId, track);
    return () => {
      audioEngine.popBgmOverride(overrideId);
    };
  }, [overrideId, track]);
}
