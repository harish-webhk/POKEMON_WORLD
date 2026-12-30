import React from 'react';

export const POKEEXCHANGE_CAPSULE_BG_URL = '/assets/exchange/exchange-capsule-grid.png';

const AMBIENT_BUBBLES = [
  { left: '6%', size: 6, delay: '0s', dur: '11s', color: 'rgba(20, 184, 166, 0.45)' },
  { left: '15%', size: 5, delay: '2.2s', dur: '13s', color: 'rgba(139, 92, 246, 0.42)' },
  { left: '24%', size: 7, delay: '1.1s', dur: '10.5s', color: 'rgba(245, 158, 11, 0.4)' },
  { left: '33%', size: 5, delay: '3.6s', dur: '12.5s', color: 'rgba(16, 185, 129, 0.42)' },
  { left: '43%', size: 6, delay: '0.8s', dur: '11.8s', color: 'rgba(168, 85, 247, 0.42)' },
  { left: '54%', size: 8, delay: '2.9s', dur: '14s', color: 'rgba(56, 189, 248, 0.4)' },
  { left: '65%', size: 5, delay: '1.7s', dur: '10.8s', color: 'rgba(6, 182, 212, 0.45)' },
  { left: '75%', size: 6, delay: '4.1s', dur: '12.2s', color: 'rgba(250, 204, 21, 0.42)' },
  { left: '84%', size: 5, delay: '0.5s', dur: '11.4s', color: 'rgba(232, 121, 249, 0.4)' },
  { left: '93%', size: 7, delay: '2.5s', dur: '13.2s', color: 'rgba(249, 115, 22, 0.42)' },
];

/**
 * Permanent, non-swapping 12-column vertical segmented glass-capsule background
 * locked exclusively across all PokéExchange routes (`/exchange`, `/exchange/*`,
 * GTS, Direct 1v1 Link Trade, Wonder Trade Portal, History, and Receipt views).
 */
export default function ExchangeBackdrop({
  imageUrl = POKEEXCHANGE_CAPSULE_BG_URL,
}: {
  imageUrl?: string;
}) {
  return (
    <>
      <div
        aria-hidden="true"
        data-testid="pokeexchange-capsule-backdrop"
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
        data-testid="pokeexchange-capsule-scrim"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 1,
          pointerEvents: 'none',
          background: [
            'linear-gradient(180deg, rgba(10, 15, 28, 0.74) 0%, rgba(10, 15, 28, 0.72) 48%, rgba(10, 15, 28, 0.80) 100%)',
            'radial-gradient(ellipse 86% 74% at 50% 45%, rgba(10, 15, 28, 0.14) 0%, rgba(10, 15, 28, 0.44) 100%)',
          ].join(', '),
        }}
      />
      {/* Subtle Rising Glass-Tube Ambient Micro-Bubbles (disabled under prefers-reduced-motion) */}
      <div
        aria-hidden="true"
        data-testid="pokeexchange-ambient-bubbles"
        className="pl-exchange-ambient-bubbles fixed inset-0 z-[2] pointer-events-none overflow-hidden"
      >
        {AMBIENT_BUBBLES.map((b, idx) => (
          <span
            key={idx}
            className="pl-exchange-ambient-bubble"
            style={{
              left: b.left,
              width: `${b.size}px`,
              height: `${b.size}px`,
              animationDelay: b.delay,
              animationDuration: b.dur,
              borderColor: b.color,
              boxShadow: `0 0 8px ${b.color}`,
            }}
          />
        ))}
      </div>
    </>
  );
}
