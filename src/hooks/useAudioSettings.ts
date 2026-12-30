import { useCallback, useEffect, useState } from 'react';
import {
  type AudioEngineSettings,
  type BgmTrackKey,
  BGM_TRACK_LABELS,
  audioEngine,
} from '../lib/audioEngine.ts';

export interface UseAudioSettingsResult {
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  musicEnabled: boolean;
  sfxEnabled: boolean;
  muted: boolean;
  bgmSuppressed: boolean;
  activeTrack: BgmTrackKey | null;
  activeTrackLabel: string;
  toggleMusic: () => void;
  toggleSfx: () => void;
  setMusicEnabled: (enabled: boolean) => void;
  setSfxEnabled: (enabled: boolean) => void;
  setMasterVolume: (volume: number) => void;
  setMusicVolume: (volume: number) => void;
  setSfxVolume: (volume: number) => void;
  resetSettings: () => void;
}

interface CombinedAudioSnapshot {
  settings: AudioEngineSettings;
  activeTrack: BgmTrackKey | null;
  bgmSuppressed: boolean;
}

function readSnapshot(): CombinedAudioSnapshot {
  return {
    settings: audioEngine.getSettings(),
    activeTrack: audioEngine.getDesiredTrack(),
    bgmSuppressed: audioEngine.isBgmSuppressed(),
  };
}

/**
 * Shared reactive hook exposing decoupled Music (BGM) & SFX controls synchronized
 * globally across all screens and browser tabs via `audioEngine`.
 */
export function useAudioSettings(): UseAudioSettingsResult {
  const [snap, setSnap] = useState<CombinedAudioSnapshot>(readSnapshot);

  useEffect(() => {
    setSnap(readSnapshot());
    const unsubSettings = audioEngine.subscribe(() => {
      setSnap(readSnapshot());
    });
    const unsubTrack = audioEngine.subscribeTrack(() => {
      setSnap(readSnapshot());
    });
    return () => {
      unsubSettings();
      unsubTrack();
    };
  }, []);

  const toggleMusic = useCallback(() => {
    audioEngine.toggleMusic();
  }, []);

  const toggleSfx = useCallback(() => {
    audioEngine.toggleSfx();
  }, []);

  const setMusicEnabled = useCallback((enabled: boolean) => {
    audioEngine.setMusicEnabled(enabled);
  }, []);

  const setSfxEnabled = useCallback((enabled: boolean) => {
    audioEngine.setSfxEnabled(enabled);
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

  const resetSettings = useCallback(() => {
    audioEngine.resetSettings();
  }, []);

  const { settings, activeTrack, bgmSuppressed } = snap;
  const musicEnabled = !settings.muted && Boolean(settings.musicEnabled);
  const sfxEnabled = !settings.muted && Boolean(settings.sfxEnabled);

  return {
    masterVolume: settings.masterVolume,
    musicVolume: settings.musicVolume,
    sfxVolume: settings.sfxVolume,
    musicEnabled,
    sfxEnabled,
    muted: Boolean(settings.muted),
    bgmSuppressed,
    activeTrack,
    activeTrackLabel: activeTrack
      ? BGM_TRACK_LABELS[activeTrack] || 'Twilight Hub'
      : 'Silent (SFX Only)',
    toggleMusic,
    toggleSfx,
    setMusicEnabled,
    setSfxEnabled,
    setMasterVolume,
    setMusicVolume,
    setSfxVolume,
    resetSettings,
  };
}

export default useAudioSettings;
