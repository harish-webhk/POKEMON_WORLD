import { useState } from 'react';
import { Check, Crown, Loader2, Sparkles, Trophy, X } from 'lucide-react';
import { MILESTONE_SCHEDULE } from '../../progression/progressionConfig.js';
import PokemonTypes from '../PokemonTypes.jsx';

export default function MilestoneRewardModal({
  milestone,
  onClose,
  onClaimMilestone,
  busy = false,
}) {
  const [selectedId, setSelectedId] = useState(
    () => milestone?.option_pokemon_ids?.[0] || null
  );
  const [error, setError] = useState(null);

  if (!milestone) return null;

  const scheduleMeta =
    MILESTONE_SCHEDULE.find((m) => m.level === milestone.milestone_level) || {};
  const options =
    Array.isArray(milestone.options_detail) && milestone.options_detail.length > 0
      ? milestone.options_detail
      : (milestone.option_pokemon_ids || []).map((id) => ({
          id,
          display_name: `Pokémon #${id}`,
          primary_type: 'normal',
          secondary_type: null,
          base_stat_total: 520,
          official_artwork_url: `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png`,
        }));

  const currentChoice = selectedId || options[0]?.id || null;

  const handleConfirm = async () => {
    if (!currentChoice) return;
    setError(null);
    try {
      await onClaimMilestone(milestone.milestone_level, currentChoice);
    } catch (err) {
      setError(err.message || 'Unable to claim milestone reward.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="milestone-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-5 overflow-y-auto"
    >
      <div className="w-full max-w-3xl rounded-3xl bg-[#0D1322] border border-amber-400/50 shadow-2xl overflow-hidden my-auto">
        <div className="p-5 sm:p-6 border-b border-slate-800 flex items-start justify-between gap-4 bg-gradient-to-r from-amber-500/15 via-[#0D1322] to-violet-500/10">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-widest text-amber-300">
              <Trophy className="w-3.5 h-3.5" />
              Level {milestone.milestone_level} Milestone Reward
            </div>
            <h2 id="milestone-modal-title" className="font-display text-2xl font-black text-white">
              {scheduleMeta.title || `Level ${milestone.milestone_level} Reward`}
            </h2>
            <p className="text-xs sm:text-sm text-slate-300">
              {scheduleMeta.description || 'Choose one Pokémon to permanently add to your collection.'} Only the selected Pokémon is granted.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close milestone modal"
            className="p-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          {error && (
            <div role="alert" className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-4 py-2.5 text-xs text-rose-200">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            {options.map((opt) => {
              const isSelected = Number(currentChoice) === Number(opt.id);
              const rarityLabel = opt.is_mythical
                ? 'MYTHICAL'
                : opt.is_legendary
                  ? 'LEGENDARY'
                  : 'SPECIAL';

              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSelectedId(opt.id)}
                  className={`relative rounded-2xl p-4 border-2 text-left transition-all cursor-pointer flex flex-col justify-between ${
                    isSelected
                      ? 'bg-amber-400/12 border-amber-400 shadow-[0_0_26px_rgba(251,191,36,0.25)] scale-[1.01]'
                      : 'bg-[#080C15] border-slate-800 hover:border-slate-600'
                  }`}
                >
                  {isSelected && (
                    <span className="absolute top-3 right-3 w-6 h-6 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center">
                      <Check className="w-3.5 h-3.5 stroke-[3]" />
                    </span>
                  )}

                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between text-[10px] font-bold">
                      <span className="font-mono-num text-slate-400">#{opt.id}</span>
                      {(opt.is_legendary || opt.is_mythical) && (
                        <span className="px-2 py-0.5 rounded bg-amber-400/20 text-amber-300 border border-amber-400/40 text-[9px] font-black tracking-wider">
                          {rarityLabel}
                        </span>
                      )}
                    </div>

                    <div className="h-28 flex items-center justify-center">
                      <img
                        src={
                          opt.official_artwork_url ||
                          `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${opt.id}.png`
                        }
                        alt={opt.display_name}
                        className="w-24 h-24 object-contain drop-shadow-[0_10px_20px_rgba(0,0,0,0.65)]"
                      />
                    </div>

                    <div className="font-display text-base font-black text-white">
                      {opt.display_name}
                    </div>
                    <PokemonTypes
                      primaryType={opt.primary_type}
                      secondaryType={opt.secondary_type}
                      size="xs"
                    />
                  </div>

                  <div className="mt-3 pt-2.5 border-t border-slate-800 flex items-center justify-between text-xs">
                    <span className="text-slate-400">Base Stat Total</span>
                    <span className="font-mono-num font-black text-amber-300">
                      {opt.base_stat_total ?? '—'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-700 text-xs font-bold text-slate-300 hover:text-white cursor-pointer"
            >
              Decide Later
            </button>
            <button
              type="button"
              disabled={busy || !currentChoice}
              onClick={handleConfirm}
              className="min-h-[44px] px-6 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 font-black text-xs sm:text-sm uppercase tracking-wider inline-flex items-center gap-2 cursor-pointer transition-transform active:scale-95"
            >
              {busy ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Claiming...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  Claim Selected Pokémon
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ArceusRevealModal({ open, rewardEntry = null, onClose, onEquipReward }) {
  if (!open || !rewardEntry) return null;
  const displayName = rewardEntry.display_name || 'Ultimate Champion';
  const artworkUrl =
    rewardEntry.official_artwork_url ||
    `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${rewardEntry.pokemon_id}.png`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ultimate-reveal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4"
    >
      <div className="animate-reward-reveal w-full max-w-lg rounded-3xl bg-gradient-to-b from-[#1A1308] via-[#0D1322] to-[#080C17] border-2 border-amber-300/85 shadow-[0_0_90px_rgba(251,191,36,0.4)] p-6 sm:p-8 text-center space-y-5 relative overflow-hidden">
        <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-amber-400/20 border border-amber-300/60 text-xs font-black uppercase tracking-widest text-amber-200">
          <Crown className="w-4 h-4 text-amber-300" />
          Trainer Level 100 Summit · The Ultimate Pokémon
        </div>

        <div className="space-y-1">
          <div className="text-[11px] font-black uppercase tracking-[0.28em] text-amber-300">
            THE ULTIMATE POKÉMON
          </div>
          <h2 id="ultimate-reveal-title" className="font-display text-3xl sm:text-4xl font-black uppercase tracking-tight text-white">
            {displayName} Unlocked!
          </h2>
          <p className="text-xs sm:text-sm text-amber-100/85">
            Conquering Trainer Level 100 has permanently unlocked #{rewardEntry.pokemon_id} {displayName} in your collection.
          </p>
        </div>

        <div className="relative py-2 flex justify-center">
          <div className="w-48 h-48 rounded-full bg-gradient-to-br from-amber-300/25 via-yellow-400/10 to-cyan-400/15 border-2 border-amber-300/60 flex items-center justify-center shadow-[0_0_60px_rgba(251,191,36,0.35)]">
            <img
              src={artworkUrl}
              alt={displayName}
              className="w-40 h-40 object-contain drop-shadow-[0_16px_28px_rgba(0,0,0,0.88)]"
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 text-xs">
          <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-2.5">
            <div className="text-slate-400 text-[10px] uppercase">Tier</div>
            <div className="font-black text-amber-300">
              {rewardEntry.is_mythical ? 'Mythical' : 'Ultimate'}
            </div>
          </div>
          <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-2.5">
            <div className="text-slate-400 text-[10px] uppercase">Type</div>
            <div className="font-black text-slate-100 uppercase">
              {rewardEntry.primary_type || 'Normal'}
            </div>
          </div>
          <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-2.5">
            <div className="text-slate-400 text-[10px] uppercase">BST</div>
            <div className="font-mono-num font-black text-emerald-300">
              {rewardEntry.base_stat_total ?? '—'}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
          {onEquipReward && (
            <button
              type="button"
              onClick={async () => {
                await onEquipReward({
                  pokemon_id: rewardEntry.pokemon_id,
                  name: rewardEntry.name,
                  display_name: displayName,
                  official_artwork_url: artworkUrl,
                });
                onClose();
              }}
              className="px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs uppercase tracking-wider cursor-pointer"
            >
              Equip {displayName}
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
    </div>
  );
}
