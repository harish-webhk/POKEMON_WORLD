import React from 'react';

export const POKERAID_TIER_BG_URL = '/assets/raid/pokeraid-tier-bg.jpg';

/**
 * Permanent, non-swapping 12-column vertical segmented Legendary Raid Roster
 * background locked exclusively across all PokéRaid routes (`/raid`, `/raid/*`,
 * loading/Suspense fallbacks, lobbies, and results screens).
 */
export default function RaidBackdrop({
  imageUrl = POKERAID_TIER_BG_URL,
}: {
  imageUrl?: string;
}) {
  return (
    <>
      <div
        aria-hidden="true"
        data-testid="pokeraid-tier-backdrop"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 0,
          pointerEvents: 'none',
          backgroundColor: '#070b14',
          backgroundImage: `url('${imageUrl}')`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          backgroundRepeat: 'no-repeat',
        }}
      />
      <div
        aria-hidden="true"
        data-testid="pokeraid-tier-scrim"
        className="fixed inset-0 z-10 pointer-events-none select-none"
        style={{
          background: [
            'linear-gradient(180deg, rgba(10, 15, 28, 0.78) 0%, rgba(10, 15, 28, 0.68) 42%, rgba(10, 15, 28, 0.72) 72%, rgba(10, 15, 28, 0.84) 100%)',
            'radial-gradient(ellipse 84% 72% at 50% 45%, rgba(10, 15, 28, 0.14) 0%, rgba(10, 15, 28, 0.44) 100%)',
          ].join(', '),
        }}
      />
    </>
  );
}
