import React from 'react';

export const POKEPACKS_EX_GRID_BG_URL = '/assets/pokepacks/pokepacks-ex-grid-bg.png';

/**
 * Permanent, non-swapping 10-card Mega/Primal EX grid background locked
 * exclusively across all PokéPacks routes (`/pokepacks`, `/packs`, booster
 * pack opening lobbies, pull-rate drawers, binder/showcase views, and loading states).
 */
export default function PokePacksBackdrop({
  imageUrl = POKEPACKS_EX_GRID_BG_URL,
}: {
  imageUrl?: string;
}) {
  return (
    <>
      <div
        aria-hidden="true"
        data-testid="pokepacks-ex-grid-backdrop"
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
        data-testid="pokepacks-ex-grid-scrim"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 1,
          pointerEvents: 'none',
          background: [
            'linear-gradient(180deg, rgba(10, 15, 28, 0.74) 0%, rgba(10, 15, 28, 0.72) 48%, rgba(10, 15, 28, 0.80) 100%)',
            'radial-gradient(ellipse 84% 72% at 50% 44%, rgba(10, 15, 28, 0.14) 0%, rgba(10, 15, 28, 0.44) 100%)',
          ].join(', '),
        }}
      />
    </>
  );
}
