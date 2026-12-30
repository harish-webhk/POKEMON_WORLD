import { useEffect, useState } from 'react';
import { HelpCircle, Loader2, Sparkles, X } from 'lucide-react';
import PokemonTypes from '../PokemonTypes.jsx';

export default function MysteryRevealModal({
  milestoneLevel,
  revealedPokemon = null,
  onReveal,
  onEquip,
  onClose,
  busy = false,
}) {
  const [error, setError] = useState(null);
  const [revealedNow, setRevealedNow] = useState(false);

  useEffect(() => {
    setError(null);
    setRevealedNow(Boolean(revealedPokemon));
  }, [milestoneLevel, revealedPokemon]);

  if (!milestoneLevel && !revealedPokemon) return null;

  const isRevealed = Boolean(revealedPokemon);
  const displayLevel = revealedPokemon?.required_level || milestoneLevel;

  const handleTriggerReveal = async () => {
    setError(null);
    try {
      await onReveal(milestoneLevel);
      setRevealedNow(true);
    } catch (err) {
      setError(err.message || 'Unable to unlock mystery reward.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="mystery-reveal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4"
    >
      <div className="w-full max-w-md rounded-3xl bg-gradient-to-b from-[#0E1629] via-[#0A101E] to-[#080C17] border-2 border-[#20E6F0]/60 shadow-[0_0_70px_rgba(32,230,240,0.24)] p-6 sm:p-7 text-center space-y-5 relative overflow-hidden">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close mystery modal"
          className="absolute top-4 right-4 p-2 rounded-xl bg-slate-900/90 border border-slate-700 text-slate-300 hover:text-white cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-500/15 border border-[#20E6F0]/45 text-[11px] font-black uppercase tracking-widest text-[#20E6F0]">
          <Sparkles className="w-3.5 h-3.5" />
          Trainer Level {displayLevel} · Mystery Reward
        </div>

        {!isRevealed ? (
          <>
            <div className="space-y-1">
              <h2 id="mystery-reveal-title" className="font-display text-2xl sm:text-3xl font-black text-white">
                MYSTERY POKÉMON
              </h2>
              <p className="text-xs text-slate-300">
                Level {displayLevel} unlocked! Reveal your concealed Pokémon to add it permanently to your collection.
              </p>
            </div>

            <div className="py-4 flex justify-center">
              <div className="w-40 h-40 rounded-full bg-gradient-to-br from-[#20E6F0]/20 via-violet-500/15 to-[#070B14] border-2 border-dashed border-[#20E6F0]/60 flex flex-col items-center justify-center shadow-[0_0_40px_rgba(32,230,240,0.22)] animate-pulse">
                <HelpCircle className="w-16 h-16 text-[#20E6F0] drop-shadow-[0_0_16px_rgba(32,230,240,0.5)]" />
                <span className="mt-1 font-mono-num text-sm font-black tracking-[0.25em] text-cyan-200">
                  ???
                </span>
              </div>
            </div>

            {error && (
              <div role="alert" className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-4 py-2 text-xs text-rose-200">
                {error}
              </div>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={handleTriggerReveal}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-[#20E6F0] to-cyan-300 hover:brightness-110 disabled:opacity-50 text-slate-950 font-black text-sm uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-lg cursor-pointer"
            >
              {busy ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Decrypting Reward...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" /> Reveal Mystery Pokémon
                </>
              )}
            </button>
          </>
        ) : (
          <div className={`space-y-4 ${revealedNow ? 'animate-reward-reveal' : ''}`}>
            <div className="space-y-1">
              <div className="text-[11px] font-black uppercase tracking-[0.2em] text-amber-300">
                {revealedPokemon.category_label || revealedPokemon.title_tag || 'DISCOVERY COMPLETE'}
              </div>
              <h2 id="mystery-reveal-title" className="font-display text-3xl font-black text-white">
                {revealedPokemon.display_name}
              </h2>
              <div className="text-xs font-mono-num text-slate-400">
                Pokédex #{revealedPokemon.pokemon_id}
              </div>
            </div>

            <div className="py-2 flex justify-center">
              <div className="w-40 h-40 rounded-full bg-amber-400/15 border border-amber-300/50 flex items-center justify-center shadow-[0_0_45px_rgba(251,191,36,0.28)]">
                <img
                  src={revealedPokemon.official_artwork_url}
                  alt={revealedPokemon.display_name}
                  className="w-32 h-32 object-contain drop-shadow-[0_14px_22px_rgba(0,0,0,0.8)]"
                />
              </div>
            </div>

            <div className="flex flex-col items-center gap-2">
              <PokemonTypes
                primaryType={revealedPokemon.primary_type}
                secondaryType={revealedPokemon.secondary_type}
                size="sm"
              />
              <span className="text-xs text-slate-300">
                Base Stat Total:{' '}
                <strong className="font-mono-num text-amber-300">{revealedPokemon.base_stat_total}</strong>
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
              {onEquip && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    await onEquip(revealedPokemon);
                    onClose();
                  }}
                  className="px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs uppercase tracking-wider cursor-pointer"
                >
                  Equip Avatar
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-slate-200 hover:text-white font-bold text-xs uppercase tracking-wider cursor-pointer"
              >
                Continue
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
