import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Gauge,
  Music,
  RotateCcw,
  Search,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  COMPANION_PRESET_OPTIONS,
  CompanionMember,
  CompanionSettings,
  DEFAULT_COMPANION_SETTINGS,
  getCompanionArtwork,
  resolveActiveCompanions,
} from './PointerCompanion.tsx';
import { getCatalogSync, loadCatchCatalog } from '../../services/catchWorldService.js';
import { usePokemonStorage } from '../../hooks/usePokemonStorage.jsx';
import AudioControls from '../AudioControls.tsx';
import { useAudio } from '../../context/AudioContext.tsx';
import { playSound } from '../../services/soundManager.js';
import {
  CinematicKoMode,
  getCinematicKoMode,
  setCinematicKoMode,
} from '../../lib/finisherCinematic.ts';

const FEATURED_PICKS: CompanionMember[] = [
  { id: 448, name: 'Lucario', isShiny: false },
  { id: 6, name: 'Charizard', isShiny: false },
  { id: 94, name: 'Gengar', isShiny: false },
  { id: 150, name: 'Mewtwo', isShiny: false },
  { id: 384, name: 'Rayquaza', isShiny: false },
  { id: 658, name: 'Greninja', isShiny: true },
  { id: 197, name: 'Umbreon', isShiny: false },
  { id: 149, name: 'Dragonite', isShiny: false },
];

interface HubSettingsCompanionModalProps {
  open: boolean;
  settings: CompanionSettings;
  onSave: (next: CompanionSettings) => void;
  onClose: () => void;
}

export default function HubSettingsCompanionModal({
  open,
  settings,
  onSave,
  onClose,
}: HubSettingsCompanionModalProps) {
  const { activeSquad = [], caughtList = [] } = usePokemonStorage();
  const [draft, setDraft] = useState<CompanionSettings>(settings);
  const [cinematicKoMode, setCinematicKoModeState] = useState<CinematicKoMode>(() =>
    getCinematicKoMode()
  );
  const [query, setQuery] = useState('');
  const [editingSlot, setEditingSlot] = useState<'primary' | 'secondary'>('primary');
  const [pickShiny, setPickShiny] = useState(false);
  const [catalog, setCatalog] = useState<any[]>(() => getCatalogSync().items || []);

  // Global Audio synced live with unified AudioContext / audioEngine
  const {
    settings: audioSettings,
    activeTrackLabel,
    setMuted: setEngineMuted,
    setMasterVolume: setEngineMasterVolume,
    setMusicVolume: setEngineMusicVolume,
    setSfxVolume: setEngineSfxVolume,
    resetSettings: resetEngineAudioSettings,
    playSfx: playStudioSfx,
  } = useAudio();

  const audioMuted = Boolean(audioSettings.muted);
  const masterPct = Math.round(Number(audioSettings.masterVolume ?? 1) * 100);
  const musicPct = Math.round(Number(audioSettings.musicVolume ?? 0.45) * 100);
  const sfxPct = Math.round(Number(audioSettings.sfxVolume ?? 0.8) * 100);

  useEffect(() => {
    if (!open) return;
    playStudioSfx('sfx-popup-open', { forceGesture: true });
    setDraft(settings);
    setCinematicKoModeState(getCinematicKoMode());
    setQuery('');
    loadCatchCatalog().then((res) => {
      if (res?.items?.length) setCatalog(res.items);
    });
  }, [open, settings, playStudioSfx]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        playStudioSfx('sfx-popup-close', { forceGesture: true });
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, playStudioSfx]);

  const myCaughtPicks = useMemo<CompanionMember[]>(() => {
    const combined = [...(activeSquad || []), ...(caughtList || [])];
    const seen = new Set<string>();
    const out: CompanionMember[] = [];
    for (const p of combined) {
      if (!p || p.is_fusion) continue;
      const id = Number(p.species_id || p.pokemon_id || 0);
      if (!id) continue;
      const isShiny = Boolean(p.is_shiny || p.isShiny);
      const key = `${id}:${isShiny ? 1 : 0}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        id,
        name: String(p.nickname || p.display_name || p.name || `#${id}`).replace(/^Shiny\s+/i, ''),
        isShiny,
      });
      if (out.length >= 8) break;
    }
    return out;
  }, [activeSquad, caughtList]);

  const searchResults = useMemo<CompanionMember[]>(() => {
    const q = query.trim().toLowerCase().replace(/^#/, '');
    if (!q) {
      // Combine player's real Active Squad & PokéBox picks first, padded with featured favorites
      const merged: CompanionMember[] = [];
      const seen = new Set<string>();
      for (const m of [...myCaughtPicks, ...FEATURED_PICKS]) {
        const key = `${m.id}:${m.isShiny ? 1 : 0}`;
        if (seen.has(key)) continue;
        seen.add(key);
        merged.push(m);
        if (merged.length >= 8) break;
      }
      return merged;
    }
    const out: CompanionMember[] = [];
    const seen = new Set<number>();
    for (const p of catalog || []) {
      if (!p?.id || seen.has(Number(p.id))) continue;
      const name = String(p.display_name || p.name || '').toLowerCase();
      const idStr = String(p.id);
      if (name.includes(q) || idStr === q || idStr.startsWith(q)) {
        seen.add(Number(p.id));
        out.push({
          id: Number(p.id),
          name: p.display_name || p.name || `#${p.id}`,
          isShiny: pickShiny,
        });
        if (out.length >= 12) break;
      }
    }
    return out;
  }, [query, catalog, pickShiny]);

  if (!open) return null;

  const activeResolved = resolveActiveCompanions(draft);

  const handlePickPokemon = (member: CompanionMember) => {
    playSound('click', { forceGesture: true });
    const chosen: CompanionMember = {
      id: member.id,
      name: member.name,
      isShiny: query.trim() ? pickShiny : Boolean(member.isShiny || pickShiny),
    };
    setDraft((prev) => {
      const targetSlot = prev.customMode === 'single' ? 'primary' : editingSlot;
      const next: CompanionSettings = {
        ...prev,
        preset: 'custom',
        [targetSlot]: chosen,
      };
      return next;
    });
    if (draft.customMode === 'duo') {
      setEditingSlot((s) => (s === 'primary' ? 'secondary' : 'primary'));
    }
  };

  const handleMasterVolume = (pct: number) => {
    const clamped = Math.max(0, Math.min(100, pct));
    setEngineMasterVolume(clamped / 100);
    setEngineMuted(clamped === 0);
  };

  const handleMusicVolume = (pct: number) => {
    const clamped = Math.max(0, Math.min(100, pct));
    setEngineMusicVolume(clamped / 100);
    if (clamped > 0 && audioMuted) setEngineMuted(false);
  };

  const handleSfxVolume = (pct: number) => {
    const clamped = Math.max(0, Math.min(100, pct));
    setEngineSfxVolume(clamped / 100);
    if (clamped > 0 && audioMuted) setEngineMuted(false);
    playStudioSfx('uiClick', { forceGesture: true });
  };

  const handleAudioToggle = () => {
    const nextMuted = !audioMuted;
    setEngineMuted(nextMuted);
    if (!nextMuted && masterPct === 0) {
      setEngineMasterVolume(1);
    }
    if (!nextMuted) playStudioSfx('uiClick', { forceGesture: true });
  };

  const handleReset = () => {
    playStudioSfx('uiClick', { forceGesture: true });
    setDraft({ ...DEFAULT_COMPANION_SETTINGS });
    setCinematicKoModeState(setCinematicKoMode('full'));
    resetEngineAudioSettings();
    setQuery('');
    setPickShiny(false);
    setEditingSlot('primary');
  };

  const handleDone = () => {
    playSound('click', { forceGesture: true });
    setCinematicKoMode(cinematicKoMode);
    onSave(draft);
    onClose();
  };

  const activeSummaryText = (() => {
    if (!activeResolved.primary && !activeResolved.secondary) return 'Disabled (Off)';
    const fmt = (m: CompanionMember) => `${m.isShiny ? 'Shiny ' : ''}${m.name} #${m.id}`;
    if (activeResolved.primary && activeResolved.secondary) {
      return `${fmt(activeResolved.primary)} + ${fmt(activeResolved.secondary)} (Duo)`;
    }
    return `${fmt((activeResolved.primary || activeResolved.secondary)!)} (Single)`;
  })();

  return (
    <div
      data-testid="hub-settings-companion-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Hub Settings and Companion"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/78 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[660px] max-h-[92vh] overflow-y-auto rounded-2xl bg-[#0c1220]/96 backdrop-blur-xl border border-amber-400/45 shadow-[0_24px_80px_rgba(0,0,0,0.75),0_0_40px_rgba(251,191,36,0.12)] p-5 space-y-5 text-slate-100"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-400/15 border border-amber-400/50 flex items-center justify-center text-amber-300 shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-lg sm:text-xl font-black uppercase tracking-wide text-amber-100 leading-tight">
                HUB SETTINGS &amp; COMPANION
              </h2>
              <p className="text-xs text-slate-400">
                Configure interactive companions, audio, and visual preferences
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Settings"
            className="p-2 rounded-full bg-slate-900/90 hover:bg-slate-800 border border-white/10 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 1. CURSOR COMPANION (PRESETS) */}
        <section className="space-y-2">
          <div className="text-[11px] font-black uppercase tracking-[0.16em] text-amber-200/90">
            CURSOR COMPANION (PRESETS)
          </div>
          <div className="flex flex-wrap gap-2">
            {COMPANION_PRESET_OPTIONS.map((opt) => {
              const active = draft.preset === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`companion-preset-${opt.id}`}
                  onClick={() => {
                    playSound('click', { forceGesture: true });
                    setDraft((prev) => ({ ...prev, preset: opt.id }));
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                    active
                      ? 'bg-amber-400/20 border-amber-300 text-amber-100 shadow-[0_0_18px_rgba(251,191,36,0.22)]'
                      : 'bg-slate-900/80 border-white/12 text-slate-300 hover:text-white hover:border-white/25'
                  }`}
                >
                  <span>{opt.icon}</span>
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* 2. CHOOSE ANY POKÉMON */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[11px] font-black uppercase tracking-[0.16em] text-amber-200/90">
              CHOOSE ANY POKÉMON
            </div>

            {draft.customMode === 'duo' && (
              <div className="flex items-center gap-1.5 text-[11px]">
                <span className="text-slate-400">Editing:</span>
                <button
                  type="button"
                  onClick={() => setEditingSlot('primary')}
                  className={`px-2 py-0.5 rounded-lg border font-bold cursor-pointer ${
                    editingSlot === 'primary'
                      ? 'bg-amber-400/20 border-amber-300 text-amber-100'
                      : 'bg-slate-900 border-white/10 text-slate-400'
                  }`}
                >
                  Slot 1 ({draft.primary.name})
                </button>
                <button
                  type="button"
                  onClick={() => setEditingSlot('secondary')}
                  className={`px-2 py-0.5 rounded-lg border font-bold cursor-pointer ${
                    editingSlot === 'secondary'
                      ? 'bg-cyan-400/20 border-cyan-300 text-cyan-100'
                      : 'bg-slate-900 border-white/10 text-slate-400'
                  }`}
                >
                  Slot 2 ({draft.secondary.name})
                </button>
              </div>
            )}
          </div>

          {/* Search Input + Single/Duo + Shiny Toggle */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                data-testid="companion-search-input"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search any Pokémon by name or #ID..."
                className="w-full pl-9 pr-8 py-2 rounded-xl bg-slate-950/85 border border-white/15 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="inline-flex rounded-xl bg-slate-950/85 border border-white/15 p-0.5">
              {(['single', 'duo'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  data-testid={`companion-custom-mode-${m}`}
                  onClick={() =>
                    setDraft((prev) => ({ ...prev, preset: 'custom', customMode: m }))
                  }
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize cursor-pointer transition-colors ${
                    draft.customMode === m
                      ? 'bg-amber-400/25 text-amber-100 border border-amber-300/60'
                      : 'text-slate-400 hover:text-white border border-transparent'
                  }`}
                >
                  {m === 'duo' && draft.customMode === 'duo' ? 'Duo ✓' : m}
                </button>
              ))}
            </div>

            <button
              type="button"
              data-testid="companion-shiny-toggle"
              onClick={() => setPickShiny((s) => !s)}
              className={`inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                pickShiny
                  ? 'bg-yellow-400/20 border-yellow-300 text-yellow-200'
                  : 'bg-slate-950/85 border-white/15 text-slate-400 hover:text-white'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Shiny</span>
            </button>
          </div>

          {/* Quick-Pick / Live Search Results Chips */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 max-h-[154px] overflow-y-auto pr-0.5">
            {searchResults.map((mon) => {
              const isPrimary =
                draft.preset === 'custom' && draft.primary.id === mon.id;
              const isSecondary =
                draft.preset === 'custom' &&
                draft.customMode === 'duo' &&
                draft.secondary.id === mon.id;
              const selected = isPrimary || isSecondary;
              return (
                <button
                  key={`${mon.id}-${mon.isShiny ? 's' : 'n'}`}
                  type="button"
                  onClick={() => handlePickPokemon(mon)}
                  className={`flex items-center gap-2 px-2.5 py-2 rounded-xl border text-left transition-all cursor-pointer ${
                    selected
                      ? 'bg-amber-400/18 border-amber-300/80 shadow-[0_0_16px_rgba(251,191,36,0.18)]'
                      : 'bg-slate-900/75 border-white/10 hover:border-white/25'
                  }`}
                >
                  <img
                    src={getCompanionArtwork(mon)}
                    alt={mon.name}
                    loading="lazy"
                    className="w-8 h-8 object-contain shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-black text-white truncate">
                      {mon.isShiny ? `✨ ${mon.name}` : mon.name}
                    </div>
                    <div className="text-[10px] font-mono-num text-slate-400">#{mon.id}</div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active Companion Preview Pill */}
          <div className="inline-flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-amber-400/10 border border-amber-400/40 text-xs">
            <div className="flex items-center -space-x-1">
              {activeResolved.primary && (
                <img
                  src={getCompanionArtwork(activeResolved.primary)}
                  alt=""
                  className="w-6 h-6 object-contain"
                />
              )}
              {activeResolved.secondary && (
                <img
                  src={getCompanionArtwork(activeResolved.secondary)}
                  alt=""
                  className="w-6 h-6 object-contain"
                />
              )}
            </div>
            <span className="text-amber-100 font-semibold">
              <strong className="text-amber-300">Active Companion:</strong> {activeSummaryText}
            </span>
          </div>
        </section>

        {/* 3. BEHAVIOR, AUDIO & MOTION */}
        <section className="space-y-3 border-t border-white/10 pt-4">
          <div className="text-[11px] font-black uppercase tracking-[0.16em] text-amber-200/90">
            BEHAVIOR, AUDIO &amp; MOTION
          </div>

          {/* Trail & Hang Style */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-white">Trail &amp; Hang Style</div>
              <div className="text-[11px] text-slate-400">Companion Behavior</div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                data-testid="companion-behavior-hang"
                onClick={() => setDraft((prev) => ({ ...prev, behavior: 'hang' }))}
                className={`px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer ${
                  draft.behavior === 'hang'
                    ? 'bg-amber-400/20 border-amber-300 text-amber-100'
                    : 'bg-slate-900/80 border-white/12 text-slate-300 hover:text-white'
                }`}
              >
                🎪 Hang &amp; Sway
              </button>
              <button
                type="button"
                data-testid="companion-behavior-trail"
                onClick={() => setDraft((prev) => ({ ...prev, behavior: 'trail' }))}
                className={`px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer ${
                  draft.behavior === 'trail'
                    ? 'bg-sky-400/20 border-sky-300 text-sky-100'
                    : 'bg-slate-900/80 border-white/12 text-slate-300 hover:text-white'
                }`}
              >
                ✨ Starlight Trail
              </button>
            </div>
          </div>

          {/* Global Game Audio — Independent Master, Background Music & SFX + Cries */}
          <div className="space-y-3 rounded-xl bg-[#070b14]/60 border border-white/10 p-3.5">
            <AudioControls variant="settings" />
          </div>

          {/* Cinematic K.O. Finisher Mode (Full / Compact / Off) */}
          <div
            data-testid="cinematic-ko-setting-group"
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-[#070b14]/60 border border-white/10 p-3.5"
          >
            <div className="flex items-center gap-2.5">
              <Sparkles className="w-4 h-4 text-cyan-300 shrink-0" />
              <div>
                <div className="text-xs font-bold text-white">Cinematic K.O.</div>
                <div className="text-[11px] text-slate-400">
                  Anime cut-in, slow-mo impact &amp; spotlight pacing
                </div>
              </div>
            </div>
            <div
              role="radiogroup"
              aria-label="Cinematic K.O. mode"
              className="inline-flex items-center rounded-full bg-[#0d1422]/85 border border-white/15 p-1 gap-1 self-start sm:self-auto"
            >
              {(
                [
                  { id: 'full', label: 'Full' },
                  { id: 'compact', label: 'Compact' },
                  { id: 'off', label: 'Off' },
                ] as const
              ).map((opt) => {
                const active = cinematicKoMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    data-testid={`cinematic-ko-option-${opt.id}`}
                    onClick={() => {
                      playStudioSfx('sfx-ui-select', { forceGesture: true });
                      setCinematicKoModeState(setCinematicKoMode(opt.id));
                    }}
                    className={`min-h-[36px] px-3.5 py-1 rounded-full text-[11px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                      active
                        ? 'bg-gradient-to-r from-cyan-400/25 via-sky-400/20 to-amber-300/25 border border-cyan-300/65 text-white shadow-[0_0_16px_rgba(34,211,238,0.28)]'
                        : 'border border-transparent text-slate-400 hover:text-white hover:bg-white/[0.06]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Reduced Motion */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Gauge className="w-4 h-4 text-slate-300" />
              <div>
                <div className="text-xs font-bold text-white">Reduced Motion</div>
                <div className="text-[11px] text-slate-400">
                  Disable companion physics &amp; sway animations
                </div>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              data-testid="companion-reduced-motion-toggle"
              aria-checked={Boolean(draft.reducedMotion)}
              aria-label="Toggle Reduced Motion"
              onClick={() =>
                setDraft((prev) => ({ ...prev, reducedMotion: !prev.reducedMotion }))
              }
              className={`w-10 h-5 rounded-full transition-colors p-0.5 cursor-pointer ${
                draft.reducedMotion ? 'bg-amber-400' : 'bg-slate-700'
              }`}
            >
              <span
                className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                  draft.reducedMotion ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </section>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3.5">
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-white/12 text-xs font-bold text-slate-300 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Defaults
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="hub-settings-done-btn"
              onClick={handleDone}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-gradient-to-r from-amber-300 via-amber-400 to-orange-400 hover:brightness-110 text-slate-950 font-display text-xs font-black uppercase tracking-wider shadow-[0_0_20px_rgba(251,191,36,0.35)] cursor-pointer"
            >
              <Check className="w-4 h-4 stroke-[2.6]" />
              Done
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-white/12 text-xs font-bold text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
