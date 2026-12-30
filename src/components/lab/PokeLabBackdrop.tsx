import React from 'react';

export const POKELAB_THREE_PODS_BG_URL = '/assets/lab/pokelab-three-pods-bg.png';

/**
 * Permanent, non-swapping three-pod Pokémon containment lab background locked
 * exclusively across all PokéLab routes (`/lab`, `/pokelab`, `/lab/*`,
 * `/fusion`, and starter containment `/onboarding` views).
 */
export default function PokeLabBackdrop({
  imageUrl = POKELAB_THREE_PODS_BG_URL,
}: {
  imageUrl?: string;
}) {
  return (
    <>
      <div
        aria-hidden="true"
        data-testid="pokelab-three-pods-backdrop"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 0,
          pointerEvents: 'none',
          backgroundColor: '#0b0f17',
          backgroundImage: `url('${imageUrl}')`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          backgroundRepeat: 'no-repeat',
        }}
      />
      <div
        aria-hidden="true"
        data-testid="pokelab-three-pods-scrim"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 1,
          pointerEvents: 'none',
          background: [
            'linear-gradient(180deg, rgba(10, 15, 28, 0.72) 0%, rgba(10, 15, 28, 0.68) 46%, rgba(10, 15, 28, 0.78) 100%)',
            'radial-gradient(ellipse 84% 72% at 50% 46%, rgba(10, 15, 28, 0.14) 0%, rgba(10, 15, 28, 0.44) 100%)',
          ].join(', '),
        }}
      />
    </>
  );
}
