import { memo } from 'react';
import { CheckCircle2, Crown, Sparkles } from 'lucide-react';
import { FORM_BADGE_STYLES, TYPE_STYLES, formatDexNumber } from '../data/pokemonMeta.js';
import { usePokemonStorage } from '../hooks/usePokemonStorage.jsx';
import { playSound } from '../services/soundManager.js';
import PokemonImage from './PokemonImage.jsx';
import PokemonStats from './PokemonStats.jsx';
import PokemonTypes from './PokemonTypes.jsx';

function getCardFrameTheme(pokemon, species) {
  if (species?.is_legendary) {
    return 'border-amber-400/50 hover:border-amber-300 shadow-[0_8px_28px_rgba(251,191,36,0.12)] hover:shadow-[0_14px_34px_-8px_rgba(251,191,36,0.28)]';
  }
  if (species?.is_mythical) {
    return 'border-pink-400/50 hover:border-pink-300 shadow-[0_8px_28px_rgba(244,114,182,0.12)] hover:shadow-[0_14px_34px_-8px_rgba(244,114,182,0.28)]';
  }
  if (pokemon?.form_classification === 'mega') {
    return 'border-fuchsia-400/50 hover:border-fuchsia-300 shadow-[0_8px_28px_rgba(217,70,239,0.12)] hover:shadow-[0_14px_34px_-8px_rgba(217,70,239,0.28)]';
  }
  if (pokemon?.form_classification === 'gmax') {
    return 'border-rose-400/50 hover:border-rose-300 shadow-[0_8px_28px_rgba(244,63,94,0.12)] hover:shadow-[0_14px_34px_-8px_rgba(244,63,94,0.28)]';
  }
  if (pokemon?.form_classification && pokemon.form_classification !== 'default') {
    return 'border-cyan-400/45 hover:border-[#20E6F0] shadow-[0_8px_24px_rgba(32,230,240,0.10)] hover:shadow-[0_14px_34px_-8px_rgba(32,230,240,0.25)]';
  }
  return 'border-slate-700/65 hover:border-[#20E6F0]/75 hover:shadow-[0_14px_34px_-10px_rgba(32,230,240,0.22)]';
}

function PokemonCard({ pokemon, onSelect }) {
  const { isSpeciesCaught } = usePokemonStorage();
  const isCaught = Boolean(isSpeciesCaught?.(pokemon.species_id));
  const species = pokemon.pokemon_species || {};
  const stats = pokemon.pokemon_stats || {};
  const formBadge =
    FORM_BADGE_STYLES[pokemon.form_classification] || FORM_BADGE_STYLES.default;
  const primaryHex =
    TYPE_STYLES[String(pokemon.primary_type || '').toLowerCase()]?.hex || '#20E6F0';
  const secondaryHex =
    TYPE_STYLES[String(pokemon.secondary_type || '').toLowerCase()]?.hex || primaryHex;
  const frameTheme = getCardFrameTheme(pokemon, species);

  const computedBst =
    pokemon.base_stat_total ??
    stats.base_stat_total ??
    (Number(stats.hp || 0) +
      Number(stats.attack || 0) +
      Number(stats.defense || 0) +
      Number(stats.special_attack || 0) +
      Number(stats.special_defense || 0) +
      Number(stats.speed || 0));

  return (
    <div
      onMouseEnter={() => playSound('hover')}
      className={`group relative rounded-xl sm:rounded-2xl bg-[#0d1422]/60 backdrop-blur-md border hover:bg-[#131d33]/70 ring-1 ring-inset ring-white/10 shadow-[0_10px_28px_rgba(0,0,0,0.35)] transition-all duration-200 p-2 sm:p-4 flex flex-col justify-between sm:hover:-translate-y-1 ${frameTheme}`}
    >
      <button
        type="button"
        onClick={() => {
          playSound('select', { forceGesture: true });
          onSelect?.(pokemon);
        }}
        className="text-left w-full focus:outline-none cursor-pointer"
      >
        <div className="flex items-center justify-between gap-2 mb-2">
          <span className="px-2 py-0.5 rounded-md bg-[#070b14]/55 backdrop-blur-sm border border-white/10 font-mono-num text-[11px] font-bold text-slate-200">
            {formatDexNumber(pokemon.species_id)}
          </span>

          <div className="flex items-center gap-1 flex-wrap justify-end">
            {isCaught && (
              <span
                title="Caught & Registered in your Catch Pokédex"
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-500/20 text-emerald-300 border border-emerald-400/50"
              >
                <CheckCircle2 className="w-2.5 h-2.5" />
                Caught
              </span>
            )}
            {species.is_legendary && (
              <span
                title="Legendary Pokémon"
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/40"
              >
                <Crown className="w-2.5 h-2.5" />
                Legendary
              </span>
            )}
            {species.is_mythical && (
              <span
                title="Mythical Pokémon"
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-pink-500/15 text-pink-300 border border-pink-500/40"
              >
                <Sparkles className="w-2.5 h-2.5" />
                Mythical
              </span>
            )}
            {pokemon.form_classification !== 'default' && (
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${formBadge.className}`}
              >
                {formBadge.label}
              </span>
            )}
          </div>
        </div>

        {/* Wide Elemental / Cosmic Spotlight Artwork Frame */}
        <div
          className="relative my-1 sm:my-1.5 h-24 sm:h-36 rounded-xl border border-white/10 flex items-center justify-center overflow-hidden"
          style={{
            background: `radial-gradient(circle at 50% 52%, ${primaryHex}38 0%, ${secondaryHex}24 44%, rgba(7, 11, 20, 0.96) 90%)`,
          }}
        >
          {/* Subtle conic elemental vortex shimmer */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-6 opacity-35 group-hover:opacity-55 transition-opacity duration-300"
            style={{
              background: `conic-gradient(from 40deg at 50% 50%, transparent 0deg, ${primaryHex}30 55deg, transparent 120deg, ${secondaryHex}28 210deg, transparent 280deg, ${primaryHex}28 335deg, transparent 360deg)`,
            }}
          />
          {/* Elemental energy halo ring */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute w-20 h-20 sm:w-28 sm:h-28 rounded-full border opacity-45 group-hover:scale-110 group-hover:opacity-75 transition-all duration-300"
            style={{
              borderColor: primaryHex,
              boxShadow: `0 0 26px ${primaryHex}45, inset 0 0 18px ${secondaryHex}28`,
            }}
          />
          <PokemonImage
            officialArtworkUrl={pokemon.official_artwork_url}
            officialArtworkShinyUrl={pokemon.official_artwork_shiny_url}
            frontSpriteUrl={pokemon.front_default_sprite}
            frontShinySpriteUrl={pokemon.front_shiny_sprite}
            alt={pokemon.display_name}
            isArtworkFallback={pokemon.is_artwork_fallback}
            showFallbackBadge
            className="relative z-10 w-20 h-20 sm:w-32 sm:h-32 drop-shadow-[0_10px_22px_rgba(0,0,0,0.75)] group-hover:scale-105 transition-transform duration-300"
          />
        </div>

        <div className="mt-1.5 sm:mt-2.5">
          <div className="flex items-baseline justify-between gap-1 sm:gap-2">
            <h3 className="font-display text-xs sm:text-base font-extrabold text-white truncate group-hover:text-[#20E6F0] transition-colors">
              {pokemon.display_name}
            </h3>
            <span className="font-mono-num text-[10px] sm:text-xs font-extrabold text-amber-300 shrink-0">
              {computedBst}
            </span>
          </div>

          <div className="mt-0.5 flex items-center justify-between text-[10px] sm:text-[11px] text-slate-400">
            <span className="truncate">{species.genus || 'Pokémon'}</span>
            <span className="shrink-0 ml-1 sm:ml-2 font-semibold text-slate-300">
              G{species.generation_id || 1}
            </span>
          </div>
        </div>
      </button>

      <div className="mt-2 sm:mt-2.5 pt-2 sm:pt-2.5 border-t border-slate-800/85 space-y-2 sm:space-y-2.5">
        <PokemonTypes
          primaryType={pokemon.primary_type}
          secondaryType={pokemon.secondary_type}
          size="xs"
        />

        <div className="hidden sm:block">
          <PokemonStats stats={stats} compact />
        </div>
      </div>
    </div>
  );
}

export default memo(PokemonCard);
