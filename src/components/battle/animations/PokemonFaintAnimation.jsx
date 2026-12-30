/**
 * Smooth fainting presentation + clear FAINTED badge when HP reaches 0.
 * Never alters underlying faint confirmation state.
 */
export default function PokemonFaintAnimation({
  fainted = false,
  pokemonName = 'Pokémon',
  children,
}) {
  return (
    <div className="relative inline-flex flex-col items-center">
      <div
        data-testid={fainted ? 'pokemon-faint-animation' : undefined}
        className={fainted ? 'animate-battle-faint-seq' : ''}
      >
        {children}
      </div>
      {fainted && (
        <span
          data-testid="pokemon-fainted-badge"
          className="mt-1 px-2.5 py-0.5 rounded-full bg-rose-500/20 border border-rose-400/55 text-[10px] font-black uppercase tracking-wider text-rose-300 shadow"
        >
          {pokemonName} Fainted
        </span>
      )}
    </div>
  );
}
