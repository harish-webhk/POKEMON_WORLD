import React, { useEffect, useRef, useState } from 'react';
import { Music, Play, Sparkles, Volume2, VolumeX } from 'lucide-react';
import { useAudioSettings } from '../hooks/useAudioSettings.ts';
import { playSfx } from '../lib/audioEngine.ts';

export type AudioControlsVariant = 'header' | 'dropdown' | 'icon-dropdown' | 'compact' | 'settings';

export interface AudioControlsProps {
  variant?: AudioControlsVariant;
  className?: string;
  /** Compact icon-only mode for tight top bars (e.g., Arena 3D Live HUD or Friends Chat header). */
  iconsOnly?: boolean;
}

const SUPPRESSED_MUSIC_TOOLTIP =
  'No music in Draft / Auction / Battle — click to toggle global hub music preference';

/**
 * Reusable Cyan-to-Gold Frosted Glassmorphism Audio Controls with strictly
 * independent Background Music (BGM) and Sound Effects (SFX & Cries) toggles.
 *
 * Variants:
 *  - "header": Frosted-glass pill pair for Homepage, Friends Hub & main headers
 *  - "compact": Sleek tight pair for Draft, Auction, Auto Battle, Arena 3D, Chat & fallback bar
 *  - "settings": Full Master / Music / SFX rows with independent toggles & sliders
 */
export default function AudioControls({
  variant = 'compact',
  className = '',
  iconsOnly = false,
}: AudioControlsProps) {
  const {
    masterVolume,
    musicVolume,
    sfxVolume,
    musicEnabled,
    sfxEnabled,
    bgmSuppressed,
    activeTrackLabel,
    toggleMusic,
    toggleSfx,
    setMasterVolume,
    setMusicVolume,
    setSfxVolume,
  } = useAudioSettings();

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if ((variant !== 'dropdown' && variant !== 'icon-dropdown') || !dropdownOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDropdownOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [variant, dropdownOpen]);

  if (variant === 'dropdown' || variant === 'icon-dropdown') {
    const isIconOnly = variant === 'icon-dropdown';
    const musicActiveVisual = musicEnabled && !bgmSuppressed;
    const anyAudioOn = musicActiveVisual || sfxEnabled;
    return (
      <div
        ref={dropdownRef}
        data-testid="audio-controls"
        data-variant={variant}
        className={`relative shrink-0 ${className}`}
      >
        <button
          type="button"
          data-testid="audio-dropdown-trigger"
          aria-haspopup="true"
          aria-expanded={dropdownOpen}
          aria-label="Music and SFX controls"
          onClick={() => {
            playSfx('sfx-ui-select', { forceGesture: true });
            setDropdownOpen((prev) => !prev);
          }}
          className={
            isIconOnly
              ? `inline-flex items-center justify-center w-9 h-9 rounded-lg backdrop-blur-md border transition-all cursor-pointer shrink-0 ${
                  dropdownOpen
                    ? 'bg-slate-900/95 border-cyan-400/60 text-cyan-200 shadow-[0_0_14px_rgba(34,211,238,0.25)]'
                    : anyAudioOn
                      ? 'bg-[#162033]/85 hover:bg-slate-800/90 border-cyan-400/35 text-cyan-200'
                      : 'bg-[#162033]/85 hover:bg-slate-800/90 border-white/15 text-slate-400'
                }`
              : `inline-flex items-center justify-center gap-2 min-h-[38px] px-3.5 py-1.5 rounded-xl backdrop-blur-md border font-display text-[11px] sm:text-xs font-bold uppercase tracking-wider transition-all cursor-pointer whitespace-nowrap ${
                  dropdownOpen
                    ? 'bg-slate-900/95 border-cyan-400/55 text-white shadow-[0_0_18px_rgba(34,211,238,0.2)]'
                    : 'bg-[#162033]/85 hover:bg-slate-800/90 border-white/15 hover:border-cyan-300/40 text-slate-200'
                }`
          }
        >
          {isIconOnly ? (
            anyAudioOn ? (
              <Volume2 className="w-4 h-4 text-cyan-300 shrink-0" />
            ) : (
              <VolumeX className="w-4 h-4 text-slate-400 shrink-0" />
            )
          ) : (
            <>
              <Music
                className={`w-3.5 h-3.5 shrink-0 ${
                  anyAudioOn ? 'text-fuchsia-300' : 'text-slate-500'
                }`}
              />
              <span>MUSIC &amp; SFX</span>
            </>
          )}
        </button>

        {dropdownOpen && (
          <div
            role="menu"
            data-testid="audio-dropdown-menu"
            aria-label="Music and SFX toggles"
            className="absolute right-0 top-[calc(100%+8px)] z-50 w-44 rounded-xl bg-[#0d1422]/95 backdrop-blur-xl border border-white/15 ring-1 ring-inset ring-white/10 p-2 shadow-[0_18px_44px_rgba(0,0,0,0.72)] space-y-1.5"
          >
            {/* Music Row */}
            <div className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg hover:bg-white/[0.04] transition-colors">
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-200">
                <Music className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                <span>Music</span>
              </span>
              <button
                type="button"
                role="switch"
                data-testid="audio-toggle-music"
                data-music-enabled={musicEnabled ? 'true' : 'false'}
                aria-checked={musicEnabled}
                aria-label="Toggle background music"
                onClick={toggleMusic}
                className={`relative inline-flex items-center w-9 h-5 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
                  musicEnabled ? 'bg-cyan-400/85' : 'bg-slate-600/80'
                }`}
              >
                <span
                  className={`block w-4 h-4 rounded-full bg-white shadow transition-transform duration-200 ${
                    musicEnabled ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {/* SFX Row */}
            <div className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg hover:bg-white/[0.04] transition-colors">
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-200">
                {sfxEnabled ? (
                  <Volume2 className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                )}
                <span>SFX</span>
              </span>
              <button
                type="button"
                role="switch"
                data-testid="audio-toggle-sfx"
                data-sfx-enabled={sfxEnabled ? 'true' : 'false'}
                aria-checked={sfxEnabled}
                aria-label="Toggle sound effects"
                onClick={toggleSfx}
                className={`relative inline-flex items-center w-9 h-5 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
                  sfxEnabled ? 'bg-cyan-400/85' : 'bg-slate-600/80'
                }`}
              >
                <span
                  className={`block w-4 h-4 rounded-full bg-white shadow transition-transform duration-200 ${
                    sfxEnabled ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (variant === 'settings') {
    const masterPct = Math.round(masterVolume * 100);
    const musicPct = Math.round(musicVolume * 100);
    const sfxPct = Math.round(sfxVolume * 100);

    return (
      <div data-testid="audio-controls-settings" className={`space-y-3.5 ${className}`}>
        {/* 1. Master Volume */}
        <label className="block space-y-1.5 rounded-xl bg-white/[0.03] border border-white/10 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-white inline-flex items-center gap-1.5">
              <Volume2 className="w-3.5 h-3.5 text-cyan-300" />
              Master Volume
            </span>
            <span className="font-mono-num font-black text-cyan-300">{masterPct}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={masterPct}
            onChange={(e) => setMasterVolume(Number(e.target.value) / 100)}
            aria-label="Master Volume"
            className="w-full accent-cyan-400 cursor-pointer"
          />
        </label>

        {/* 2. Background Music (Independent Toggle + Slider) */}
        <div className="space-y-2 rounded-xl bg-white/[0.03] border border-white/10 p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-bold text-amber-200 inline-flex items-center gap-1.5">
                <Music className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span>Background Music</span>
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                {bgmSuppressed
                  ? 'Silent in Draft / Auction / Battle'
                  : musicEnabled
                    ? `Now Playing: ${activeTrackLabel}`
                    : 'Music Off (SFX & Cries unaffected)'}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              data-testid="audio-toggle-music"
              aria-checked={musicEnabled}
              aria-label="Toggle background music"
              aria-pressed={musicEnabled}
              title={bgmSuppressed ? SUPPRESSED_MUSIC_TOOLTIP : musicEnabled ? 'Mute background music' : 'Enable background music'}
              onClick={toggleMusic}
              className={`relative w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 ${
                musicEnabled
                  ? bgmSuppressed
                    ? 'bg-amber-500/45 border border-amber-300/40'
                    : 'bg-amber-400'
                  : 'bg-slate-700 border border-white/10'
              }`}
            >
              <span
                className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                  musicEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-300 font-semibold">Music Volume</span>
              <span className="font-mono-num font-bold text-amber-300">
                {musicEnabled ? `${musicPct}%` : 'OFF'}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              disabled={!musicEnabled}
              value={musicPct}
              onChange={(e) => setMusicVolume(Number(e.target.value) / 100)}
              aria-label="Background Music Volume"
              className="w-full accent-amber-400 cursor-pointer disabled:opacity-40"
            />
          </div>
        </div>

        {/* 3. Sound Effects & PokéAPI Cries (Independent Toggle + Slider) */}
        <div className="space-y-2 rounded-xl bg-white/[0.03] border border-white/10 p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-bold text-cyan-200 inline-flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                <span>Sound Effects &amp; Cries</span>
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                {sfxEnabled
                  ? 'UI clicks, battle impacts & Pokémon cries ON'
                  : 'Sound Effects & Pokémon cries OFF'}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              data-testid="audio-toggle-sfx"
              aria-checked={sfxEnabled}
              aria-label="Toggle sound effects"
              aria-pressed={sfxEnabled}
              title={sfxEnabled ? 'Mute sound effects & cries' : 'Enable sound effects & cries'}
              onClick={toggleSfx}
              className={`relative w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 ${
                sfxEnabled ? 'bg-cyan-400' : 'bg-slate-700 border border-white/10'
              }`}
            >
              <span
                className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                  sfxEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-300 font-semibold">SFX &amp; Cries Volume</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!sfxEnabled}
                  onClick={() => playSfx('sfx-role-lock', { forceGesture: true })}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/40 text-[10px] font-bold text-cyan-200 cursor-pointer disabled:opacity-40"
                >
                  <Play className="w-2.5 h-2.5" fill="currentColor" />
                  Test
                </button>
                <span className="font-mono-num font-bold text-cyan-300">
                  {sfxEnabled ? `${sfxPct}%` : 'OFF'}
                </span>
              </div>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              disabled={!sfxEnabled}
              value={sfxPct}
              onChange={(e) => setSfxVolume(Number(e.target.value) / 100)}
              aria-label="Sound Effects & Cries Volume"
              className="w-full accent-cyan-400 cursor-pointer disabled:opacity-40"
            />
          </div>
        </div>
      </div>
    );
  }

  const isHeader = variant === 'header';
  const showLabels = !iconsOnly;

  const musicActiveVisual = musicEnabled && !bgmSuppressed;
  const musicTitle = bgmSuppressed
    ? SUPPRESSED_MUSIC_TOOLTIP
    : musicEnabled
      ? 'Background Music: ON (Click to mute music only)'
      : 'Background Music: OFF (Click to enable music)';

  const sfxTitle = sfxEnabled
    ? 'Sound Effects & Cries: ON (Click to mute SFX only)'
    : 'Sound Effects & Cries: OFF (Click to enable SFX & cries)';

  const basePill = isHeader
    ? 'inline-flex items-center justify-center gap-1.5 min-h-[40px] sm:min-h-[44px] min-w-[40px] sm:min-w-[44px] px-2.5 sm:px-3 rounded-xl bg-[#0d1422]/75 backdrop-blur-md border text-[11px] sm:text-xs font-extrabold tracking-wide transition-all shadow-[0_8px_24px_rgba(0,0,0,0.38)] cursor-pointer shrink-0 whitespace-nowrap'
    : iconsOnly
      ? 'inline-flex items-center justify-center min-h-[34px] min-w-[34px] sm:min-h-[36px] sm:min-w-[36px] px-2 rounded-lg bg-[#0d1422]/80 backdrop-blur-md border text-[11px] font-bold transition-all cursor-pointer shrink-0'
      : 'inline-flex items-center justify-center gap-1.5 min-h-[38px] min-w-[38px] sm:min-h-[40px] px-2.5 rounded-xl bg-[#0d1422]/75 backdrop-blur-md border text-[11px] font-extrabold tracking-wide transition-all shadow-[0_6px_18px_rgba(0,0,0,0.35)] cursor-pointer shrink-0 whitespace-nowrap';

  return (
    <div
      data-testid="audio-controls"
      data-variant={variant}
      role="group"
      aria-label="Audio controls"
      className={`inline-flex items-center gap-1.5 shrink-0 ${className}`}
    >
      {/* Independent Music (BGM) Toggle */}
      <button
        type="button"
        data-testid="audio-toggle-music"
        data-music-enabled={musicEnabled ? 'true' : 'false'}
        data-bgm-suppressed={bgmSuppressed ? 'true' : 'false'}
        onClick={toggleMusic}
        aria-label="Toggle background music"
        aria-pressed={musicEnabled}
        title={musicTitle}
        className={`${basePill} ${
          musicActiveVisual
            ? 'border-amber-400/55 bg-amber-500/15 text-amber-200 hover:border-amber-300 hover:bg-amber-500/20 shadow-[0_0_14px_rgba(251,191,36,0.18)]'
            : bgmSuppressed
              ? 'border-white/12 bg-[#0d1422]/65 text-slate-400/80 hover:border-amber-400/35 hover:text-amber-200/80 opacity-80'
              : 'border-white/15 bg-[#0d1422]/70 text-slate-400 hover:border-amber-400/45 hover:text-amber-200'
        }`}
      >
        <span className="relative inline-flex items-center justify-center">
          <Music
            className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${
              musicActiveVisual
                ? 'text-amber-300'
                : bgmSuppressed
                  ? 'text-slate-500'
                  : 'text-slate-400'
            }`}
          />
          {(!musicEnabled || bgmSuppressed) && (
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute w-4 sm:w-[18px] h-[1.5px] -rotate-45 rounded-full ${
                bgmSuppressed ? 'bg-slate-400/80' : 'bg-rose-400'
              }`}
            />
          )}
        </span>
        {showLabels && (
          <span className="hidden md:inline">
            {isHeader ? 'Music' : 'BGM'}
          </span>
        )}
      </button>

      {/* Independent Sound Effects (SFX & PokéAPI Cries) Toggle */}
      <button
        type="button"
        data-testid="audio-toggle-sfx"
        data-sfx-enabled={sfxEnabled ? 'true' : 'false'}
        onClick={toggleSfx}
        aria-label="Toggle sound effects"
        aria-pressed={sfxEnabled}
        title={sfxTitle}
        className={`${basePill} ${
          sfxEnabled
            ? 'border-cyan-400/55 bg-cyan-500/15 text-cyan-200 hover:border-cyan-300 hover:bg-cyan-500/20 shadow-[0_0_14px_rgba(34,211,238,0.18)]'
            : 'border-rose-400/45 bg-rose-500/10 text-rose-300 hover:border-rose-300'
        }`}
      >
        {sfxEnabled ? (
          <Volume2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-cyan-300" />
        ) : (
          <VolumeX className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-rose-400" />
        )}
        {showLabels && <span className="hidden md:inline">SFX</span>}
      </button>
    </div>
  );
}
