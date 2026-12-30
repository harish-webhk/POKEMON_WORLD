import { getTypeEffectTheme } from './typeEffectConfig.js';

/**
 * Highlights and animates an attacking Pokémon with a directional lunge
 * plus a brief type-colored aura pulse before returning to its rest position.
 */
export default function PokemonAttackAnimation({
  active = false,
  side = 'A', // 'A' (left) | 'B' (right)
  moveType = 'normal',
  isChargeMove = false,
  children,
}) {
  const theme = getTypeEffectTheme(moveType);
  const lungeClass = active
    ? side === 'A'
      ? 'animate-battle-lunge-left'
      : 'animate-battle-lunge-right'
    : '';

  return (
    <div className={`relative inline-flex items-center justify-center ${lungeClass}`}>
      {active && (
        <div
          aria-hidden="true"
          data-testid="attack-aura-highlight"
          style={{
            background: `radial-gradient(circle, ${theme.glow} 0%, transparent 72%)`,
            boxShadow: isChargeMove ? `0 0 28px ${theme.glow}` : undefined,
          }}
          className="animate-battle-aura pointer-events-none absolute -inset-3 rounded-full opacity-75 blur-sm"
        />
      )}
      {children}
    </div>
  );
}
