import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  Footprints,
  Glasses,
  Layers,
  Loader2,
  Redo2,
  RefreshCw,
  RotateCcw,
  Save,
  Shirt,
  Shuffle,
  Smile,
  Sparkles,
  Undo2,
  UserCheck,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { CUSTOMIZATION_CATEGORIES, GENDERS } from '../character/characterCatalog.js';
import {
  applyOutfitPreset,
  areCharacterConfigsEqual,
  createDefaultCharacterConfig,
  randomizeCharacterConfig,
  sanitizeCharacterConfig,
  summarizeTrainerOutfit,
} from '../character/characterValidation.js';
import BackButton from '../components/BackButton.jsx';
import CharacterStudioControls from '../components/character/CharacterStudioControls.jsx';
import TrainerCharacterPreview from '../components/character/TrainerCharacterPreview.jsx';
import { useAuth } from '../hooks/useAuth.jsx';
import { useTrainerCharacter } from '../hooks/useTrainerCharacter.js';
import { playSound } from '../services/soundManager.js';

const CATEGORY_ICONS = {
  hair: Sparkles,
  eyes: Eye,
  face: Smile,
  shirt: Shirt,
  outerwear: Layers,
  pants: Layers,
  shoes: Footprints,
  accessories: Glasses,
  presets: UserCheck,
};

export default function TrainerCreatorPage({ onNavigate }) {
  const { activeTrainer, isGuest } = useAuth();
  const {
    config: storedConfig,
    customPresets: storedPresets,
    activePresetId: storedPresetId,
    loading,
    saving,
    migrationPending,
    save,
  } = useTrainerCharacter();

  const [draft, setDraft] = useState(() => createDefaultCharacterConfig('male'));
  const [customPresets, setCustomPresets] = useState([]);
  const [activePresetId, setActivePresetId] = useState(null);
  const [undoStack, setUndoStack] = useState([]);
  const [redoStack, setRedoStack] = useState([]);
  const [category, setCategory] = useState('hair');
  const [previewView, setPreviewView] = useState('front');
  const [zoom, setZoom] = useState(1);
  const [feedback, setFeedback] = useState(null);
  const [saveError, setSaveError] = useState(null);

  // Sync loaded character state cleanly into editor once loaded
  useEffect(() => {
    if (!loading && storedConfig) {
      setDraft(sanitizeCharacterConfig(storedConfig));
      setCustomPresets(Array.isArray(storedPresets) ? storedPresets : []);
      setActivePresetId(storedPresetId || null);
      setUndoStack([]);
      setRedoStack([]);
    }
  }, [loading, storedConfig, storedPresets, storedPresetId]);

  const hasUnsavedChanges = useMemo(
    () => !areCharacterConfigsEqual(draft, storedConfig) || activePresetId !== storedPresetId,
    [draft, storedConfig, activePresetId, storedPresetId]
  );

  const outfitSummary = useMemo(() => summarizeTrainerOutfit(draft), [draft]);

  const commitDraftChange = (updater) => {
    setFeedback(null);
    setSaveError(null);
    setDraft((prev) => {
      const next = sanitizeCharacterConfig(typeof updater === 'function' ? updater(prev) : updater);
      if (areCharacterConfigsEqual(prev, next)) return prev;
      setUndoStack((stk) => [...stk.slice(-39), prev]);
      setRedoStack([]);
      return next;
    });
  };

  const handlePatchConfig = (patch) => {
    playSound('click', { forceGesture: true });
    setActivePresetId(null);
    commitDraftChange((prev) => ({ ...prev, ...patch }));
  };

  const handlePatchAccessory = (slotKey, value) => {
    playSound('click', { forceGesture: true });
    setActivePresetId(null);
    commitDraftChange((prev) => ({
      ...prev,
      accessories: {
        ...prev.accessories,
        [slotKey]: value,
      },
    }));
  };

  const handleGenderChange = (nextGender) => {
    if (draft.gender === nextGender) return;
    playSound('click', { forceGesture: true });
    commitDraftChange((prev) => ({
      ...prev,
      gender: nextGender,
    }));
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    playSound('click', { forceGesture: true });
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((stk) => stk.slice(0, -1));
    setRedoStack((stk) => [...stk.slice(-39), draft]);
    setDraft(previous);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    playSound('click', { forceGesture: true });
    const next = redoStack[redoStack.length - 1];
    setRedoStack((stk) => stk.slice(0, -1));
    setUndoStack((stk) => [...stk.slice(-39), draft]);
    setDraft(next);
  };

  const handleRandomize = () => {
    playSound('turnChange', { forceGesture: true });
    setActivePresetId(null);
    commitDraftChange((prev) => randomizeCharacterConfig(prev, { preserveGender: true }));
  };

  const handleReset = () => {
    playSound('click', { forceGesture: true });
    setActivePresetId(null);
    commitDraftChange(createDefaultCharacterConfig(draft.gender));
  };

  const handleApplyPreset = (preset) => {
    playSound('click', { forceGesture: true });
    setActivePresetId(preset.id);
    commitDraftChange((prev) => applyOutfitPreset(prev, preset));
  };

  const handleSaveCustomPreset = async (name) => {
    const entry = {
      id: `custom_${Date.now().toString(36)}`,
      name,
      config: sanitizeCharacterConfig(draft),
      createdAt: new Date().toISOString(),
    };
    const nextPresets = [...customPresets, entry].slice(0, 8);
    setCustomPresets(nextPresets);
    setActivePresetId(entry.id);
    try {
      await save({ config: draft, customPresets: nextPresets, activePresetId: entry.id });
      setFeedback(`Saved outfit preset "${entry.name}".`);
    } catch (err) {
      setSaveError(err.message || 'Could not save outfit preset.');
    }
  };

  const handleDeleteCustomPreset = async (presetId) => {
    const nextPresets = customPresets.filter((p) => p.id !== presetId);
    const nextActive = activePresetId === presetId ? null : activePresetId;
    setCustomPresets(nextPresets);
    setActivePresetId(nextActive);
    try {
      await save({ config: draft, customPresets: nextPresets, activePresetId: nextActive });
    } catch (err) {
      setSaveError(err.message || 'Could not update presets.');
    }
  };

  const handleSaveAppearance = async () => {
    setSaveError(null);
    setFeedback(null);
    try {
      const res = await save({ config: draft, customPresets, activePresetId });
      playSound('auctionWin', { forceGesture: true });
      if (res.warning) {
        setFeedback(res.warning);
      } else {
        setFeedback(
          isGuest
            ? 'Trainer character appearance saved for this Guest session.'
            : 'Trainer character appearance saved to your account!'
        );
      }
    } catch (err) {
      setSaveError(err.message || 'Unable to save trainer appearance.');
    }
  };

  return (
    <main className="min-h-dvh overflow-x-hidden bg-transparent text-slate-100 py-5 px-3 sm:px-6">
      <div className="max-w-[1440px] mx-auto space-y-4">
        {/* TOP STUDIO HEADER BAR */}
        <header className="pl-glass-card px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 shadow-2xl">
          <div className="flex flex-wrap items-center gap-3">
            <BackButton
              label="Back to Profile"
              fallbackRoute="profile"
              onNavigate={onNavigate}
            />
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#20E6F0]">
                POKÉMON LEGENDS · CHARACTER STUDIO
              </p>
              <h1 className="font-display text-lg sm:text-xl font-black text-white leading-tight">
                {activeTrainer?.displayName || 'Trainer'} — Character Appearance
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Gender Selector */}
            <div className="inline-flex rounded-xl bg-slate-950 border border-slate-800 p-1">
              {GENDERS.map((g) => {
                const active = draft.gender === g.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => handleGenderChange(g.id)}
                    aria-pressed={active}
                    className={`px-3 py-1.5 rounded-lg text-xs font-black uppercase tracking-wider transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#20E6F0] text-slate-950 shadow'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {g.id === 'male' ? '♂ Male' : '♀ Female'}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleUndo}
              disabled={undoStack.length === 0}
              aria-label="Undo appearance change"
              title="Undo"
              className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-200 hover:border-cyan-400/50 disabled:opacity-40 cursor-pointer"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              aria-label="Redo appearance change"
              title="Redo"
              className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-200 hover:border-cyan-400/50 disabled:opacity-40 cursor-pointer"
            >
              <Redo2 className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={handleRandomize}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-violet-500/20 border border-violet-400/50 hover:bg-violet-500/30 text-xs font-black uppercase text-violet-200 cursor-pointer"
            >
              <Shuffle className="w-3.5 h-3.5" />
              Randomize
            </button>

            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 hover:border-slate-500 text-xs font-bold uppercase text-slate-200 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>

            <button
              type="button"
              disabled={saving}
              onClick={handleSaveAppearance}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 font-black text-xs uppercase tracking-wider shadow-[0_0_20px_rgba(251,191,36,0.3)] cursor-pointer"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              {saving ? 'Saving...' : 'Save Appearance'}
            </button>
          </div>
        </header>

        {migrationPending && (
          <div className="rounded-xl bg-amber-500/12 border border-amber-400/40 px-4 py-2.5 text-xs text-amber-200">
            Database table <code>trainer_characters</code> not detected yet. Changes currently persist locally — run <code>supabase/migrations/031_trainer_character_creator.sql</code> for cross-device account sync.
          </div>
        )}

        {feedback && (
          <div className="rounded-xl bg-emerald-500/12 border border-emerald-400/45 px-4 py-2.5 text-xs font-semibold text-emerald-200 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{feedback}</span>
          </div>
        )}

        {saveError && (
          <div role="alert" className="rounded-xl bg-rose-500/12 border border-rose-500/45 px-4 py-2.5 text-xs font-semibold text-rose-200">
            {saveError}
          </div>
        )}

        {/* 3-COLUMN CHARACTER STUDIO WORKSPACE */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {/* LEFT: Category Navigation */}
          <nav
            aria-label="Customization Categories"
            className="lg:col-span-2 pl-glass-card p-2.5 flex lg:flex-col gap-1.5 overflow-x-auto"
          >
            {CUSTOMIZATION_CATEGORIES.map((cat) => {
              const Icon = CATEGORY_ICONS[cat.id] || Sparkles;
              const active = category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    playSound('click', { forceGesture: true });
                    setCategory(cat.id);
                  }}
                  aria-current={active ? 'true' : undefined}
                  className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl border text-xs font-black uppercase tracking-wider transition-all shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#10243C] border-[#20E6F0] text-[#20E6F0] shadow-[0_0_16px_rgba(32,230,240,0.2)]'
                      : 'bg-slate-950/70 border-slate-800/80 text-slate-300 hover:border-slate-600 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{cat.label}</span>
                </button>
              );
            })}
          </nav>

          {/* CENTER: Full-Body Live Layered Character Stage */}
          <section
            aria-label="Full-Body Trainer Character Preview"
            className="lg:col-span-5 pl-glass-card border-cyan-400/35 p-4 flex flex-col justify-between min-h-[540px] relative overflow-hidden shadow-[0_0_40px_rgba(32,230,240,0.08)]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 z-10">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-1 rounded-full bg-slate-900/90 border border-slate-700 text-[10px] font-black uppercase tracking-wider text-slate-200">
                  {outfitSummary.genderLabel}
                </span>
                {hasUnsavedChanges && (
                  <span className="px-2.5 py-1 rounded-full bg-amber-400/15 border border-amber-400/50 text-[10px] font-black uppercase text-amber-300">
                    Unsaved Changes
                  </span>
                )}
              </div>

              {/* Authentic Front / 3-4 / Back View Camera Snap Toggle + 100%-200% Zoom Controls */}
              <div className="flex items-center gap-1.5">
                <div className="inline-flex rounded-lg bg-slate-900 border border-slate-700 p-0.5">
                  {[
                    { id: 'front', label: 'Front View' },
                    { id: 'three_quarter', label: '3/4 View' },
                    { id: 'back', label: 'Back View' },
                  ].map((v) => {
                    const active = previewView === v.id;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => setPreviewView(v.id)}
                        className={`px-2 py-1 rounded-md text-[10px] font-bold transition-all cursor-pointer ${
                          active
                            ? 'bg-[#20E6F0] text-slate-950 font-black shadow-sm'
                            : 'text-cyan-200/80 hover:text-white'
                        }`}
                      >
                        {v.label}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(1, Number((z - 0.2).toFixed(2))))}
                  aria-label="Zoom out character"
                  className="p-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 hover:border-slate-500 cursor-pointer"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoom(1)}
                  className="px-2 py-1 rounded-lg bg-slate-950 border border-slate-800 text-[10px] font-mono-num font-bold text-slate-300 cursor-pointer"
                  title="Reset Zoom"
                >
                  {Math.round(zoom * 100)}%
                </button>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(2, Number((z + 0.2).toFixed(2))))}
                  aria-label="Zoom in character"
                  className="p-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 hover:border-slate-500 cursor-pointer"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Interactive 3D Character Studio Stage */}
            <div className="flex-1 flex items-center justify-center py-2">
              <TrainerCharacterPreview
                config={draft}
                category={category}
                view={previewView}
                zoom={zoom}
                variant="full"
                className="w-full h-[430px] sm:h-[465px]"
              />
            </div>

            {/* Equipped Look Footer Strip */}
            <div className="z-10 rounded-xl bg-slate-950/90 border border-slate-800 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="text-slate-400">
                Current Look: <strong className="text-white">{outfitSummary.summaryLine}</strong>
              </span>
              <span className="font-bold text-amber-300">{outfitSummary.presetName}</span>
            </div>
          </section>

          {/* RIGHT: Active Category Options & Colour Swatches */}
          <section
            aria-label="Customization Options"
            className="lg:col-span-5 pl-glass-card p-4 sm:p-5 flex flex-col gap-4 max-h-[600px] overflow-y-auto shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="font-display text-base font-black uppercase tracking-wider text-white">
                {CUSTOMIZATION_CATEGORIES.find((c) => c.id === category)?.label || 'Customize'}
              </h2>
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Modular Layering · Independent Slots
              </span>
            </div>

            <CharacterStudioControls
              category={category}
              config={draft}
              customPresets={customPresets}
              activePresetId={activePresetId}
              onPatchConfig={handlePatchConfig}
              onPatchAccessory={handlePatchAccessory}
              onApplyPreset={handleApplyPreset}
              onSaveCustomPreset={handleSaveCustomPreset}
              onDeleteCustomPreset={handleDeleteCustomPreset}
            />
          </section>
        </div>
      </div>
    </main>
  );
}
