import { useEffect, useRef, useState } from 'react';
import { Music, Play, RotateCcw, Sliders, Sparkles, Volume2, VolumeX } from 'lucide-react';
import { BGM_TRACK_LABELS, audioEngine, playSfx } from '../lib/audioEngine.ts';
import {
  getSoundSettings,
  markUserAudioGesture,
  playSound,
  previewSound,
  resetSoundSettings,
  setMasterVolume,
  setMusicEnabled,
  setMusicVolume,
  setMuted,
  setSfxVolume,
  setSoundEnabled,
  subscribeSoundSettings,
} from '../services/soundManager.js';

/**
 * Compact 1-tap frosted-glass quick mute toggle pill (🔊 / 🔇, min-h-[44px] min-w-[44px]).
 */
export function QuickMutePill({ className = '' }) {
  const [settings, setSettings] = useState(() => getSoundSettings());

  useEffect(() => {
    return subscribeSoundSettings(setSettings);
  }, []);

  const isAudible = !settings.muted && (settings.sfxEnabled || settings.musicEnabled);

  const handleToggle = () => {
    markUserAudioGesture();
    const next = setMuted(!settings.muted);
    if (!next.muted) {
      playSfx('uiClick', { forceGesture: true });
    }
  };

  return (
    <button
      type="button"
      data-testid="global-quick-mute-pill"
      onClick={handleToggle}
      aria-label={isAudible ? 'Mute global audio' : 'Unmute global audio'}
      aria-pressed={!isAudible}
      title={isAudible ? 'Mute Audio' : 'Unmute Audio'}
      className={`inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-2.5 rounded-xl bg-[#0d1422]/75 backdrop-blur-md border transition-all shadow-[0_8px_24px_rgba(0,0,0,0.4)] cursor-pointer flex-shrink-0 ${
        isAudible
          ? 'border-cyan-400/45 text-cyan-200 hover:border-amber-400/60 hover:text-amber-200'
          : 'border-rose-400/45 text-rose-300 hover:border-rose-300'
      } ${className}`}
    >
      {isAudible ? (
        <Volume2 className="w-4 h-4 text-cyan-300" />
      ) : (
        <VolumeX className="w-4 h-4 text-rose-400" />
      )}
    </button>
  );
}

export default function GlobalSoundControl({ compact = false }) {
  const [settings, setSettings] = useState(() => getSoundSettings());
  const [activeTrack, setActiveTrack] = useState(() => audioEngine.getDesiredTrack());
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    const unsubSettings = subscribeSoundSettings(setSettings);
    const unsubTrack = audioEngine.subscribeTrack(setActiveTrack);
    return () => {
      unsubSettings?.();
      unsubTrack?.();
    };
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const handleOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const isAudible = !settings.muted && (settings.sfxEnabled || settings.musicEnabled);
  const activeTheme = BGM_TRACK_LABELS[activeTrack] || 'Twilight Hub';

  const toggleMenu = () => {
    markUserAudioGesture();
    if (!open) {
      playSound('ui.modal.open', { forceGesture: true });
    } else {
      playSound('ui.modal.close', { forceGesture: true });
    }
    setOpen((prev) => !prev);
  };

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        data-testid="global-sound-btn"
        onClick={toggleMenu}
        aria-label="Global sound settings"
        aria-expanded={open}
        title="Global Sound Settings"
        className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] px-3 py-1.5 rounded-xl bg-[#0d1422]/75 backdrop-blur-md border text-xs font-semibold transition-colors cursor-pointer ${
          isAudible
            ? 'border-cyan-400/45 text-cyan-200 hover:border-amber-400/60'
            : 'border-white/15 text-slate-400 hover:border-rose-400/50'
        }`}
      >
        {isAudible ? (
          <Volume2 className="w-4 h-4 text-cyan-300" />
        ) : (
          <VolumeX className="w-4 h-4 text-rose-400" />
        )}
        {!compact && (
          <span className="hidden sm:inline font-mono-num">
            {isAudible ? `${Math.round((settings.masterVolume ?? settings.volume) * 100)}%` : 'Muted'}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Sound settings"
          data-testid="global-sound-panel"
          className="absolute right-0 mt-2 w-80 rounded-2xl bg-[#0d1422]/90 backdrop-blur-xl border border-white/15 p-4 shadow-[0_24px_70px_rgba(0,0,0,0.85)] z-[80] space-y-3.5 text-left"
        >
          {/* Header + Global Mute All */}
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/10">
            <div className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-white">
              <Sliders className="w-3.5 h-3.5 text-cyan-300" />
              Sound Settings
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={!settings.muted}
              aria-label="Mute all audio"
              onClick={() => {
                markUserAudioGesture();
                const next = setMuted(!settings.muted);
                if (!next.muted) playSfx('uiClick', { forceGesture: true });
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[10px] font-black uppercase cursor-pointer transition-colors ${
                settings.muted
                  ? 'bg-rose-500/20 border-rose-400/60 text-rose-200'
                  : 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200'
              }`}
            >
              {settings.muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
              {settings.muted ? 'Muted All' : 'Audio On'}
            </button>
          </div>

          {/* 1. Master Volume */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-200 font-bold">Master Volume</span>
              <span className="font-mono-num font-black text-cyan-300">
                {Math.round((settings.masterVolume ?? 1) * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              aria-label="Master sound volume"
              value={Math.round((settings.masterVolume ?? 1) * 100)}
              onChange={(e) => {
                markUserAudioGesture();
                setMasterVolume(Number(e.target.value) / 100);
              }}
              className="w-full accent-cyan-400 cursor-pointer"
            />
          </div>

          {/* 2. Background Music Toggle + Volume */}
          <div className="space-y-1.5 pt-2 border-t border-white/10">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-300">
                <Music className="w-3.5 h-3.5" />
                Background Music
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(settings.musicEnabled && !settings.muted)}
                aria-label="Toggle background music"
                onClick={() => {
                  markUserAudioGesture();
                  setMusicEnabled(!settings.musicEnabled);
                }}
                className={`relative w-10 h-5 rounded-full transition-colors cursor-pointer ${
                  settings.musicEnabled && !settings.muted
                    ? 'bg-amber-400'
                    : 'bg-slate-800 border border-slate-700'
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${
                    settings.musicEnabled && !settings.muted ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
            <div className="flex items-center justify-between text-[10px]">
              <span className="text-slate-400 truncate">Now Playing: {activeTheme}</span>
              <span className="font-mono-num font-bold text-amber-300">
                {Math.round((settings.musicVolume ?? 0.45) * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              aria-label="Background music volume"
              disabled={!settings.musicEnabled || settings.muted}
              value={Math.round((settings.musicVolume ?? 0.45) * 100)}
              onChange={(e) => {
                markUserAudioGesture();
                setMusicVolume(Number(e.target.value) / 100);
              }}
              className="w-full accent-amber-400 cursor-pointer disabled:opacity-40"
            />
          </div>

          {/* 3. Sound Effects & Cries Toggle + Volume */}
          <div className="space-y-1.5 pt-2 border-t border-white/10">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-cyan-200">
                <Sparkles className="w-3.5 h-3.5 text-cyan-300" />
                Sound Effects &amp; Cries
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(settings.sfxEnabled && !settings.muted)}
                aria-label="Toggle sound effects"
                onClick={() => {
                  markUserAudioGesture();
                  const next = setSoundEnabled(!settings.sfxEnabled);
                  if (next.sfxEnabled && !next.muted) {
                    playSfx('uiClick', { forceGesture: true });
                  }
                }}
                className={`relative w-10 h-5 rounded-full transition-colors cursor-pointer ${
                  settings.sfxEnabled && !settings.muted
                    ? 'bg-cyan-400'
                    : 'bg-slate-800 border border-slate-700'
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${
                    settings.sfxEnabled && !settings.muted ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
            <div className="flex items-center justify-between text-[10px]">
              <span className="text-slate-400">Effects &amp; Cries Level</span>
              <span className="font-mono-num font-bold text-cyan-300">
                {Math.round((settings.sfxVolume ?? 0.8) * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              aria-label="Sound effects volume"
              disabled={!settings.sfxEnabled || settings.muted}
              value={Math.round((settings.sfxVolume ?? 0.8) * 100)}
              onChange={(e) => {
                markUserAudioGesture();
                setSfxVolume(Number(e.target.value) / 100);
                playSfx('uiClick', { forceGesture: true });
              }}
              className="w-full accent-cyan-400 cursor-pointer disabled:opacity-40"
            />
          </div>

          {/* 4. Preview Sound + Restore Default Settings */}
          <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-white/10">
            <button
              type="button"
              data-testid="sound-preview-btn"
              onClick={() => previewSound('draftLock')}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl bg-cyan-500/18 hover:bg-cyan-500/28 border border-cyan-400/50 text-[11px] font-black text-cyan-200 cursor-pointer"
            >
              <Play className="w-3 h-3" fill="currentColor" />
              Preview Sound
            </button>
            <button
              type="button"
              data-testid="sound-reset-btn"
              onClick={() => {
                markUserAudioGesture();
                resetSoundSettings();
                playSfx('uiClick', { forceGesture: true });
              }}
              title="Restore default audio settings"
              className="inline-flex items-center gap-1 px-2.5 py-2 min-h-[40px] rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-white/15 text-[11px] font-bold text-slate-300 hover:text-white cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
