import TypeEffectRenderer from './TypeEffectRenderer.jsx';

/**
 * Wraps the receiving Pokémon sprite with directional knockback, flash,
 * and a typed impact burst when hit.
 */
export default function PokemonHitReaction({
  hitEvent = null, // { id, moveType, isCrit, side }
  side = 'B',
  children,
}) {
  const isHit = Boolean(hitEvent);
  const knockClass = isHit
    ? side === 'A'
      ? 'animate-battle-knock-left'
      : 'animate-battle-knock-right'
    : '';

  return (
    <div
      key={isHit ? `hit-${hitEvent.id}` : 'idle'}
      data-testid={isHit ? 'pokemon-hit-reaction' : undefined}
      className={`relative inline-flex items-center justify-center ${knockClass}`}
    >
      {children}
      {isHit && (
        <div
          aria-hidden="true"
          className="animate-battle-burst pointer-events-none absolute left-1/2 top-1/2 z-30"
        >
          <TypeEffectRenderer
            moveType={hitEvent.moveType || 'normal'}
            variant="impact"
            size={hitEvent.isCrit ? 108 : 84}
            isCrit={Boolean(hitEvent.isCrit)}
          />
        </div>
      )}
    </div>
  );
}
