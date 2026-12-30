import { useState } from 'react';
import { ArrowLeftRight, ChevronDown, Sparkles, X, Zap } from 'lucide-react';
import { TYPE_STYLES } from '../../data/pokemonMeta.js';
import { getTradeEvolutionPreview } from '../../exchange/pokeexchangeEngine.js';
import { playSfx } from '../../lib/audioEngine.ts';
import GtsPokemonPickerModal, { resolveSpecimenSprite } from './GtsPokemonPickerModal.jsx';
import { handleGlowPointerLeave, handleGlowPointerMove } from './exchangeCapsuleHelpers.js';

const TYPE_DEFAULT_ABILITY = {
  dark: 'Synchronize',
  psychic: 'Synchronize',
  fire: 'Blaze',
  water: 'Torrent',
  grass: 'Overgrow',
  electric: 'Static',
  ghost: 'Levitate',
  dragon: 'Multiscale',
  steel: 'Clear Body',
  fighting: 'Inner Focus',
  bug: 'Technician',
  ice: 'Snow Cloak',
  rock: 'Sturdy',
  ground: 'Sand Force',
  flying: 'Keen Eye',
  fairy: 'Magic Guard',
  poison: 'Poison Point',
  normal: 'Adaptability',
};

function resolveDisplayAbility(pokemon) {
  if (!pokemon) return 'Synchronize';
  if (pokemon.ability) return pokemon.ability;
  if (Array.isArray(pokemon.abilities) && pokemon.abilities[0]) {
    const first = pokemon.abilities[0];
    return typeof first === 'string' ? first : first?.name || 'Synchronize';
  }
  const typeKey = String(pokemon.primary_type || 'normal').toLowerCase();
  return TYPE_DEFAULT_ABILITY[typeKey] || 'Synchronize';
}

export default function CreateGtsListingPanel({
  tradeablePokemon,
  allPokemon = null,
  activeListedKeys = null,
  postPokemonId,
  setPostPokemonId,
  postWantedType,
  setPostWantedType,
  postWantedName,
  setPostWantedName,
  postWantedMinCp,
  setPostWantedMinCp,
  postNote,
  setPostNote,
  busyAction,
  typeOptions,
  onSubmit,
  onClose,
  onNavigate,
}) {
  const [pickerOpen, setPickerOpen] = useState(false);

  const rosterForPicker =
    Array.isArray(allPokemon) && allPokemon.length > 0 ? allPokemon : tradeablePokemon;
  const selectedPokemon =
    tradeablePokemon.find((p) => p.id === postPokemonId) || tradeablePokemon[0] || null;

  const t1 = selectedPokemon
    ? TYPE_STYLES[selectedPokemon.primary_type] || TYPE_STYLES.normal
    : TYPE_STYLES.dark;
  const t2 = selectedPokemon?.secondary_type
    ? TYPE_STYLES[selectedPokemon.secondary_type] || TYPE_STYLES.normal
    : null;
  const glowHex = selectedPokemon?.is_shiny ? '#FACC15' : t1.hex || '#22D3EE';
  const evoPreview = selectedPokemon ? getTradeEvolutionPreview(selectedPokemon) : null;
  const abilityLabel = resolveDisplayAbility(selectedPokemon);
  const selectedSprite = selectedPokemon ? resolveSpecimenSprite(selectedPokemon) : null;
  const selectedDex = Number(selectedPokemon?.species_id || selectedPokemon?.pokemon_id || 25);
  const originTag = selectedPokemon?.origin_source || selectedPokemon?.origin || 'PokéBox';

  return (
    <form
      onSubmit={onSubmit}
      aria-label="Create New GTS Listing"
      data-testid="create-gts-listing-panel"
      className="relative overflow-hidden rounded-2xl border border-cyan-400/55 bg-gradient-to-br from-[#0B172C]/96 via-[#0C1327]/98 to-[#17122F]/96 p-4 sm:p-5 shadow-[0_20px_56px_rgba(0,0,0,0.58),0_0_32px_rgba(34,211,238,0.14)]"
    >
      {/* Subtle Ambient Corner Glows */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-16 -left-16 w-72 h-72 rounded-full bg-cyan-400/10 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-16 -right-12 w-72 h-72 rounded-full bg-fuchsia-500/14 blur-3xl"
      />

      {tradeablePokemon.length === 0 ? (
        <div className="relative z-10 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-black text-white">
                Create New GTS Listing
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Only unlocked, non-squad, non-favorite Pokémon can be listed for trade.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Create Listing Panel"
              className="p-1.5 rounded-lg bg-slate-900/80 hover:bg-slate-800 border border-slate-700 text-slate-400 hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="rounded-xl border border-amber-400/40 bg-amber-950/35 p-4 text-xs text-amber-200">
            You have 0 trade-eligible Pokémon right now. Open{' '}
            <button
              type="button"
              onClick={() => onNavigate?.('squad')}
              className="underline font-black cursor-pointer"
            >
              My Squad &amp; Box
            </button>{' '}
            to remove a Pokémon from Active Squad or unlock it first!
          </div>
        </div>
      ) : (
        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-[330px_1fr] xl:grid-cols-[370px_1fr] gap-5 items-stretch">
          {/* LEFT SIDE: LIVE HOLOGRAPHIC POKÉMON PREVIEW CARD */}
          <div
            data-testid="gts-live-preview-card"
            className="relative overflow-hidden rounded-2xl border border-cyan-400/45 bg-gradient-to-b from-[#0D233A]/92 via-[#091629]/96 to-[#071120]/98 flex flex-col justify-between min-h-[290px] shadow-[inset_0_0_32px_rgba(34,211,238,0.12)]"
          >
            {/* Volumetric Holographic Vertical Light Cone */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-6 top-6 bottom-12 opacity-40 blur-2xl"
              style={{
                background: `radial-gradient(ellipse at 50% 60%, ${glowHex} 0%, transparent 72%)`,
              }}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-10 top-0 bottom-14 opacity-25"
              style={{
                background: `linear-gradient(180deg, transparent 0%, ${glowHex}22 45%, ${glowHex}66 100%)`,
              }}
            />

            {/* Top Header Row: OFFERED POKÉMON Clipped Pill + Optional Evo Pill */}
            <div className="relative z-20 flex items-start justify-between gap-2">
              <span className="inline-flex items-center px-3.5 py-1.5 rounded-br-xl bg-[#0D1A2E]/95 border-r border-b border-cyan-400/45 text-[10px] font-black uppercase tracking-[0.16em] text-slate-100">
                OFFERED POKÉMON
              </span>

              {evoPreview && (
                <span className="m-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-violet-500/25 border border-violet-400/60 text-[9px] font-black uppercase tracking-wider text-amber-200">
                  <Zap className="w-3 h-3 text-amber-300 fill-amber-300" />
                  → {evoPreview.toDisplayName}
                </span>
              )}
            </div>

            {/* Center Artwork + Sparkles + 3D Technological Holographic Pedestal */}
            <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 pt-2 pb-1">
              {/* Decorative Floating Sparkle Stars */}
              <Sparkles
                aria-hidden="true"
                className="pointer-events-none absolute top-4 right-10 w-4 h-4 text-amber-300/80 animate-pulse"
              />
              <Sparkles
                aria-hidden="true"
                className="pointer-events-none absolute top-14 left-9 w-3 h-3 text-cyan-300/80 animate-pulse"
              />

              {selectedPokemon && (
                <img
                  src={selectedSprite}
                  alt={selectedPokemon.display_name}
                  onError={(e) => {
                    const el = e.currentTarget;
                    if (!el.dataset.fb) {
                      el.dataset.fb = '1';
                      el.src = `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${selectedDex}.png`;
                    }
                  }}
                  className="pokeexchange-float relative z-10 w-36 h-36 sm:w-40 sm:h-40 object-contain drop-shadow-[0_14px_24px_rgba(0,0,0,0.75)]"
                />
              )}

              {/* Technological Energy Pedestal */}
              <div
                aria-hidden="true"
                className="relative -mt-4 w-52 h-14 flex items-center justify-center pointer-events-none"
              >
                {/* Outer Tech Halo */}
                <div
                  className="absolute inset-0 rounded-[50%] border-2 opacity-85"
                  style={{
                    borderColor: glowHex,
                    background: `radial-gradient(ellipse at center, ${glowHex}44 0%, ${glowHex}18 55%, transparent 80%)`,
                    boxShadow: `0 0 32px ${glowHex}66, inset 0 0 18px ${glowHex}55`,
                  }}
                />
                {/* Inner Concentric Metallic Ring */}
                <div
                  className="absolute inset-x-5 inset-y-2 rounded-[50%] border border-dashed opacity-85"
                  style={{
                    borderColor: '#E0F2FE',
                    background: `radial-gradient(ellipse at center, ${glowHex}70 0%, transparent 72%)`,
                  }}
                />
                {/* Bright Core Disc */}
                <div
                  className="absolute inset-x-12 inset-y-4 rounded-[50%] opacity-90"
                  style={{ backgroundColor: `${glowHex}AA` }}
                />
              </div>
            </div>

            {/* Bottom Glassmorphic Metadata Overlay Bar */}
            {selectedPokemon && (
              <div className="relative z-20 mx-3 mb-3 rounded-xl border border-slate-700/80 bg-[#081020]/88 backdrop-blur-md px-3.5 py-2.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-display text-sm font-black text-white truncate">
                    {selectedPokemon.nickname || selectedPokemon.display_name}
                  </div>
                  <span className="font-mono-num text-[10px] font-bold text-slate-400 shrink-0">
                    #{String(selectedDex).padStart(3, '0')}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap text-xs font-mono-num font-black text-white">
                  {selectedPokemon.is_shiny && (
                    <span className="inline-flex items-center gap-1 text-amber-300">
                      <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                      ✦ SHINY
                    </span>
                  )}
                  {selectedPokemon.is_shiny && <span className="text-slate-500">•</span>}
                  <span>Lv.{selectedPokemon.level || 20}</span>
                  <span className="text-slate-500">•</span>
                  <span className="text-amber-200">
                    CP {Number(selectedPokemon.cp || 0).toLocaleString()}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`px-2 py-0.5 rounded text-[9px] font-black uppercase border ${t1.bg} ${t1.text} ${t1.border}`}
                    >
                      {t1.label}
                    </span>
                    {t2 && (
                      <span
                        className={`px-2 py-0.5 rounded text-[9px] font-black uppercase border ${t2.bg} ${t2.text} ${t2.border}`}
                      >
                        {t2.label}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] font-semibold text-slate-300 truncate">
                    {abilityLabel} • <strong className="text-cyan-200 uppercase text-[10px]">{originTag}</strong>
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* RIGHT SIDE: LISTING FORM INPUTS */}
          <div className="flex flex-col justify-between gap-4">
            <div className="space-y-4">
              {/* Panel Header */}
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg sm:text-xl font-black text-white leading-tight">
                    Create New GTS Listing
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Only unlocked, non-squad, non-favorite Pokémon can be listed for trade.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close Create Listing Panel"
                  className="p-1.5 rounded-lg bg-slate-900/80 hover:bg-slate-800 border border-slate-700/90 text-slate-400 hover:text-white transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* 2-Column Field Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5 text-xs">
                  <span className="font-bold text-slate-200 block">Offered Pokémon</span>
                  <button
                    type="button"
                    data-testid="gts-offered-pokemon-trigger"
                    onPointerMove={handleGlowPointerMove}
                    onPointerLeave={handleGlowPointerLeave}
                    onClick={() => {
                      playSfx('sfx-ui-select', { forceGesture: true });
                      setPickerOpen(true);
                    }}
                    style={{ '--glow-rgb': selectedPokemon?.is_shiny ? '250, 204, 21' : '34, 211, 238' }}
                    className="pl-exchange-glow-surface w-full px-3 py-2 rounded-xl bg-[#070E1C] border border-cyan-400/45 hover:border-cyan-300 text-left flex items-center justify-between gap-2.5 transition-all cursor-pointer"
                  >
                    {selectedPokemon ? (
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={selectedSprite}
                          alt={selectedPokemon.display_name}
                          onError={(e) => {
                            const el = e.currentTarget;
                            if (!el.dataset.fb) {
                              el.dataset.fb = '1';
                              el.src = `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${selectedDex}.png`;
                            }
                          }}
                          className="w-9 h-9 rounded-lg bg-slate-900/90 border border-white/10 p-0.5 object-contain shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-display text-xs sm:text-sm font-black text-white truncate">
                              {selectedPokemon.nickname || selectedPokemon.display_name}
                            </span>
                            {selectedPokemon.is_shiny && (
                              <span className="px-1 py-0.5 rounded bg-amber-400/25 border border-amber-300/70 text-[8px] font-black text-amber-200 shrink-0">
                                ✦ SHINY
                              </span>
                            )}
                          </div>
                          <div className="font-mono-num text-[10px] font-bold text-amber-200/95 truncate">
                            CP {Number(selectedPokemon.cp || 0).toLocaleString()} • Lv.{selectedPokemon.level || 20} • BOX
                          </div>
                        </div>
                      </div>
                    ) : (
                      <span className="text-slate-400 font-bold">Select Pokémon...</span>
                    )}
                    <ChevronDown className="w-4 h-4 text-cyan-300 shrink-0" />
                  </button>
                </div>

                <label className="space-y-1.5 text-xs">
                  <span className="font-bold text-slate-200 block">Wanted Type</span>
                  <select
                    value={postWantedType}
                    onChange={(e) => setPostWantedType(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#070E1C] border border-slate-700/90 focus:border-cyan-400 text-xs sm:text-sm text-white font-bold uppercase outline-none cursor-pointer"
                  >
                    {typeOptions.map((t) => (
                      <option key={t} value={t}>
                        {t === 'any' ? '🌈 ANY TYPE' : t.toUpperCase()}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1.5 text-xs">
                  <span className="font-bold text-slate-200 block">Target Pokémon (Optional)</span>
                  <input
                    type="text"
                    maxLength={40}
                    value={postWantedName}
                    onChange={(e) => setPostWantedName(e.target.value)}
                    placeholder="e.g., Gengar, Lucario, Espeon..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#070E1C] border border-slate-700/90 focus:border-cyan-400 text-xs sm:text-sm text-white placeholder-slate-500 outline-none"
                  />
                </label>

                <label className="space-y-1.5 text-xs">
                  <span className="font-bold text-slate-200 block">Minimum CP</span>
                  <div className="relative flex items-center">
                    <input
                      type="number"
                      min={0}
                      max={5000}
                      step={50}
                      value={postWantedMinCp}
                      onChange={(e) => setPostWantedMinCp(Number(e.target.value))}
                      className="w-full pl-3.5 pr-12 py-2.5 rounded-xl bg-[#070E1C] border border-slate-700/90 focus:border-cyan-400 text-xs sm:text-sm text-white font-mono-num font-bold outline-none"
                    />
                    <span className="pointer-events-none absolute right-3 text-xs font-mono-num font-black text-cyan-300">
                      CP
                    </span>
                  </div>
                </label>
              </div>

              {/* Trainer Note Textarea */}
              <label className="space-y-1.5 text-xs block">
                <span className="font-bold text-slate-200 block">Trainer Note</span>
                <textarea
                  rows={2}
                  maxLength={120}
                  value={postNote}
                  onChange={(e) => setPostNote(e.target.value)}
                  placeholder="Trade evo ready! Open to fair offers."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#070E1C] border border-slate-700/90 focus:border-cyan-400 text-xs sm:text-sm text-white placeholder-slate-500 outline-none resize-none"
                />
              </label>
            </div>

            {/* Bottom Footer Row: Safety Notice + Pulsing Neon-Gradient PUBLISH LISTING CTA */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <span className="text-[11px] text-slate-400">
                Only unlocked, non-squad, non-favorite Pokémon can be listed for trade.
              </span>

              <button
                type="submit"
                disabled={busyAction}
                className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-cyan-400 via-sky-400 to-fuchsia-500 hover:brightness-110 disabled:opacity-45 text-slate-950 font-black text-xs sm:text-sm uppercase tracking-[0.12em] inline-flex items-center gap-2 border border-cyan-200/70 shadow-[0_0_28px_rgba(34,211,238,0.4),0_0_22px_rgba(217,70,239,0.3)] transition-all cursor-pointer"
              >
                <ArrowLeftRight className="w-4 h-4 stroke-[2.6]" />
                PUBLISH LISTING
              </button>
            </div>
          </div>
        </div>
      )}
      <GtsPokemonPickerModal
        open={pickerOpen}
        roster={rosterForPicker}
        selectedPokemonId={selectedPokemon?.id || ''}
        activeListedKeys={activeListedKeys}
        onSelect={(picked) => setPostPokemonId(picked.id)}
        onClose={() => setPickerOpen(false)}
      />
    </form>
  );
}
