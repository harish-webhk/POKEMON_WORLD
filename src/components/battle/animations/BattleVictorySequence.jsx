import { Sparkles, Trophy } from 'lucide-react';
import PokemonImage from '../../PokemonImage.jsx';

/**
 * Battlefield spotlight finale overlay when the player wins a battle.
 */
export default function BattleVictorySequence({
  winnerName = 'Trainer',
  pokemon = null, // { pokemon_name, displayName, artwork_url, artworkUrl, sprite_url, spriteUrl }
  subtitle = 'Opposing squad defeated!',
  onContinue = null,
}) {
  const displayPokemon = pokemon?.displayName || pokemon?.pokemon_name || null;

  return (
    <div
      data-testid="battle-victory-sequence"
      className="absolute inset-0 z-40 rounded-2xl bg-gradient-to-b from-slate-950/75 via-[#131b2e]/85 to-slate-950/90 backdrop-blur-[3px] flex flex-col items-center justify-center p-6 text-center overflow-hidden"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute w-80 h-80 rounded-full blur-2xl opacity-65 animate-victory-rays"
        style={{
          background:
            'radial-gradient(circle, rgba(251,191,36,0.42) 0%, rgba(34,211,238,0.16) 55%, transparent 78%)',
        }}
      />

      <div className="relative z-10 flex flex-col items-center gap-3 animate-victory-badge">
        <div className="inline-flex items-center gap-2 px-4 py-1 rounded-full bg-amber-400/20 border border-amber-300/60 text-amber-200 text-xs font-black uppercase tracking-[0.22em] shadow-[0_0_24px_rgba(251,191,36,0.45)]">
          <Trophy className="w-4 h-4 text-amber-300" />
          BATTLE VICTORY
          <Sparkles className="w-4 h-4 text-amber-300" />
        </div>

        <h2 className="font-display text-4xl sm:text-5xl font-black uppercase tracking-tight text-amber-300 drop-shadow-[0_4px_24px_rgba(251,191,36,0.6)]">
          VICTORY!
        </h2>

        {pokemon && (
          <div className="relative flex flex-col items-center py-1">
            <div className="w-28 h-28 sm:w-32 sm:h-32 drop-shadow-[0_0_24px_rgba(251,191,36,0.5)]">
              <PokemonImage
                officialArtworkUrl={pokemon.artwork_url || pokemon.artworkUrl}
                frontSpriteUrl={pokemon.sprite_url || pokemon.spriteUrl}
                alt={displayPokemon || winnerName}
                className="w-full h-full"
              />
            </div>
            {displayPokemon && (
              <span className="mt-1 text-xs font-bold text-cyan-200">
                {displayPokemon} stands triumphant!
              </span>
            )}
          </div>
        )}

        <p className="text-sm font-semibold text-slate-200">
          <strong className="text-white">{winnerName}</strong> · {subtitle}
        </p>

        {onContinue && (
          <button
            type="button"
            onClick={onContinue}
            className="mt-1 px-5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs uppercase tracking-wider shadow-lg cursor-pointer"
          >
            Continue to Results ▶
          </button>
        )}
      </div>
    </div>
  );
}
