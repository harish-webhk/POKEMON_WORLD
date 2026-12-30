import React from 'react';

export const POKEQUIZ_DYNAMIC_BG_URL = '/assets/quiz/pokequiz-dynamic-bg.jpg';

/**
 * Permanent, non-swapping dynamic "Who's That Pokémon?" arcade background locked
 * exclusively across all PokéQuiz routes (`/pokequiz`, `/quiz`, `/quiz/*`,
 * lobby, Silhouette Blitz, Endless Streak, Live Speed Party, and results views).
 */
export default function PokeQuizBackdrop({
  imageUrl = POKEQUIZ_DYNAMIC_BG_URL,
}: {
  imageUrl?: string;
}) {
  return (
    <>
      <div
        aria-hidden="true"
        data-testid="pokequiz-dynamic-backdrop"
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
        data-testid="pokequiz-dynamic-scrim"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 1,
          pointerEvents: 'none',
          background: [
            'linear-gradient(180deg, rgba(10, 15, 28, 0.72) 0%, rgba(10, 15, 28, 0.68) 46%, rgba(10, 15, 28, 0.78) 100%)',
            'radial-gradient(ellipse 84% 72% at 50% 45%, rgba(10, 15, 28, 0.14) 0%, rgba(10, 15, 28, 0.44) 100%)',
          ].join(', '),
        }}
      />
    </>
  );
}
