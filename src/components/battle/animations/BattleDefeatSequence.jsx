import { ShieldAlert } from 'lucide-react';
import PokemonImage from '../../PokemonImage.jsx';

/**
 * Restrained darker battlefield finale overlay when the player is defeated.
 */
export default function BattleDefeatSequence({
  winnerName = 'Opponent',
  pokemon = null,
  subtitle = 'All team Pokémon have fainted.',
  onContinue = null,
}) {
  const displayPokemon = pokemon?.displayName || pokemon?.pokemon_name || null;

  return (
    <div
      data-testid="battle-defeat-sequence"
      className="absolute inset-0 z-40 rounded-2xl bg-gradient-to-b from-[#1a0d16]/85 via-[#0f0c18]/90 to-[#080a12]/95 backdrop-blur-[3px] flex flex-col items-center justify-center p-6 text-center overflow-hidden"
    >
      <div className="relative z-10 flex flex-col items-center gap-3 animate-victory-badge">
        <div className="inline-flex items-center gap-2 px-4 py-1 rounded-full bg-rose-500/20 border border-rose-400/50 text-rose-300 text-xs font-black uppercase tracking-[0.22em]">
          <ShieldAlert className="w-4 h-4" />
          MATCH CONCLUDED
        </div>

        <h2 className="font-display text-4xl sm:text-5xl font-black uppercase tracking-tight text-rose-400 drop-shadow-[0_4px_20px_rgba(244,63,94,0.45)]">
          DEFEAT
        </h2>

        {pokemon && (
          <div className="w-24 h-24 sm:w-28 sm:h-28 opacity-75 grayscale">
            <PokemonImage
              officialArtworkUrl={pokemon.artwork_url || pokemon.artworkUrl}
              frontSpriteUrl={pokemon.sprite_url || pokemon.spriteUrl}
              alt={displayPokemon || 'Defeated Pokémon'}
              className="w-full h-full"
            />
          </div>
        )}

        <p className="text-sm font-semibold text-slate-300">
          <strong className="text-rose-300">{winnerName}</strong> claims victory · {subtitle}
        </p>

        {onContinue && (
          <button
            type="button"
            onClick={onContinue}
            className="mt-1 px-5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-rose-400/40 text-rose-200 font-black text-xs uppercase tracking-wider cursor-pointer"
          >
            View Match Results ▶
          </button>
        )}
      </div>
    </div>
  );
}
