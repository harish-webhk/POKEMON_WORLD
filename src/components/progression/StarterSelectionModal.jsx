import { useState } from 'react';
import { Check, Loader2, Sparkles, X } from 'lucide-react';
import {
  LEVEL_1_STARTERS,
  STARTER_EVOLUTION_MILESTONES,
} from '../../progression/progressionConfig.js';
import PokemonTypes from '../PokemonTypes.jsx';

export default function StarterSelectionModal({
  open,
  onClose,
  onSelectStarter,
  busy = false,
  allowDismiss = true,
}) {
  const [selectedId, setSelectedId] = useState(4);
  const [error, setError] = useState(null);

  if (!open) return null;

  const activeStarter =
    LEVEL_1_STARTERS.find((s) => s.id === selectedId) || LEVEL_1_STARTERS[0];
  const evolutionLine = STARTER_EVOLUTION_MILESTONES[activeStarter.id] || [];

  const handleConfirm = async () => {
    setError(null);
    try {
      await onSelectStarter(activeStarter.id);
    } catch (err) {
      setError(err.message || 'Unable to select starter Pokémon.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="starter-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-5 overflow-y-auto"
    >
      <div className="w-full max-w-4xl rounded-3xl bg-[#0D1322] border border-amber-400/40 shadow-2xl overflow-hidden my-auto">
        <div className="p-5 sm:p-7 border-b border-slate-800/90 flex items-start justify-between gap-4 bg-gradient-to-r from-amber-500/10 via-[#0D1322] to-cyan-500/10">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-widest text-amber-300">
              <Sparkles className="w-3.5 h-3.5" />
              Level 1 Partner Selection
            </div>
            <h2 id="starter-modal-title" className="font-display text-2xl sm:text-3xl font-black text-white">
              Choose Your Partner Pokémon
            </h2>
            <p className="text-xs sm:text-sm text-slate-300">
              Select <strong className="text-amber-300">exactly one</strong> Level 1 starter. Your partner joins your permanent collection, becomes your default avatar, and unlocks its evolution family as you level up.
            </p>
          </div>
          {allowDismiss && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close starter selection"
              className="p-2 rounded-xl bg-slate-900/90 border border-slate-700 text-slate-300 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="p-5 sm:p-7 space-y-5">
          {error && (
            <div role="alert" className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-4 py-2.5 text-xs text-rose-200">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {LEVEL_1_STARTERS.map((starter) => {
              const isSelected = selectedId === starter.id;
              return (
                <button
                  key={starter.id}
                  type="button"
                  onClick={() => setSelectedId(starter.id)}
                  className={`group relative rounded-2xl p-4 border-2 text-left transition-all cursor-pointer flex flex-col justify-between ${
                    isSelected
                      ? 'bg-amber-400/12 border-amber-400 shadow-[0_0_28px_rgba(251,191,36,0.2)] scale-[1.01]'
                      : 'bg-[#080C15] border-slate-800 hover:border-slate-600'
                  }`}
                >
                  {isSelected && (
                    <span className="absolute top-3 right-3 w-6 h-6 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center shadow">
                      <Check className="w-3.5 h-3.5 stroke-[3]" />
                    </span>
                  )}

                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between text-[10px] font-mono-num font-bold text-slate-400">
                      <span>#{String(starter.id).padStart(3, '0')}</span>
                      <span>BST {starter.baseStats.bst}</span>
                    </div>

                    <div className="h-28 flex items-center justify-center">
                      <img
                        src={starter.artworkUrl}
                        alt={starter.displayName}
                        className="w-24 h-24 object-contain drop-shadow-[0_10px_18px_rgba(0,0,0,0.65)] group-hover:scale-105 transition-transform"
                      />
                    </div>

                    <div>
                      <div className="font-display text-lg font-black text-white">
                        {starter.displayName}
                      </div>
                      <PokemonTypes
                        primaryType={starter.primaryType}
                        secondaryType={starter.secondaryType}
                        size="xs"
                        className="mt-1"
                      />
                    </div>

                    <p className="text-[11px] leading-relaxed text-slate-300">
                      {starter.description}
                    </p>
                  </div>

                  <div className="mt-3 pt-2.5 border-t border-slate-800/80 grid grid-cols-3 gap-1.5 text-center text-[10px]">
                    <div className="rounded bg-slate-900/90 py-1">
                      <div className="text-slate-500">HP</div>
                      <div className="font-mono-num font-bold text-slate-100">{starter.baseStats.hp}</div>
                    </div>
                    <div className="rounded bg-slate-900/90 py-1">
                      <div className="text-slate-500">ATK</div>
                      <div className="font-mono-num font-bold text-slate-100">{starter.baseStats.attack}</div>
                    </div>
                    <div className="rounded bg-slate-900/90 py-1">
                      <div className="text-slate-500">SPE</div>
                      <div className="font-mono-num font-bold text-slate-100">{starter.baseStats.speed}</div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Evolution Family Preview */}
          <div className="rounded-2xl bg-[#080C15] border border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="text-[10px] font-black uppercase tracking-widest text-cyan-300">
                Canonical Starter Evolution Family
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-200">
                {evolutionLine.map((stage, idx) => (
                  <span key={stage.pokemonId} className="inline-flex items-center gap-2">
                    {idx > 0 && <span className="text-slate-500">→</span>}
                    <span className="px-2 py-0.5 rounded-lg bg-slate-900 border border-slate-800 font-semibold">
                      {stage.displayName}{' '}
                      <span className="text-[10px] text-amber-300">Lv.{stage.unlockLevel}</span>
                    </span>
                  </span>
                ))}
              </div>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={handleConfirm}
              className="px-6 py-3 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 font-black text-xs sm:text-sm uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-lg cursor-pointer shrink-0"
            >
              {busy ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Confirming...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  Select {activeStarter.displayName}
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
