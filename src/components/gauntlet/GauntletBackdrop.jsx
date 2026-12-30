import { useEffect, useRef, useState } from 'react';

export const GAUNTLET_LEADERS_BG_URL = '/assets/gauntlet/gauntlet-leaders-bg.jpg';
const MAX_PARALLAX_PX = 12;

/**
 * Full-bleed 2000x1125 16:9 HD Gym Leaders, Elite Four & Champion Cynthia
 * backdrop for Pokémon Gauntlet (`/gauntlet`).
 */
export default function GauntletBackdrop({
  imageUrl = GAUNTLET_LEADERS_BG_URL,
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const layerRef = useRef(null);

  useEffect(() => {
    setImgFailed(false);
  }, [imageUrl]);

  useEffect(() => {
    if (typeof window === 'undefined' || !layerRef.current) return undefined;

    const reducedMq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const hoverFineMq = window.matchMedia?.('(hover: hover) and (pointer: fine)');
    if (reducedMq?.matches || (hoverFineMq && !hoverFineMq.matches)) {
      return undefined;
    }

    let targetX = 0;
    let targetY = 0;
    let scrollYOffset = 0;
    let currentX = 0;
    let currentY = 0;
    let rafId = 0;

    const clamp = (v) => Math.max(-MAX_PARALLAX_PX, Math.min(MAX_PARALLAX_PX, v));

    const tick = () => {
      rafId = 0;
      const goalY = clamp(targetY + scrollYOffset);
      currentX += (targetX - currentX) * 0.1;
      currentY += (goalY - currentY) * 0.1;

      if (layerRef.current) {
        layerRef.current.style.transform = `translate3d(${currentX.toFixed(2)}px, ${currentY.toFixed(2)}px, 0) scale(1.04)`;
      }

      if (Math.abs(targetX - currentX) > 0.08 || Math.abs(goalY - currentY) > 0.08) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const schedule = () => {
      if (!rafId) rafId = window.requestAnimationFrame(tick);
    };

    const onPointerMove = (e) => {
      if (window.innerWidth < 1024) return;
      const nx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      const ny = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
      targetX = clamp(-nx * MAX_PARALLAX_PX);
      targetY = clamp(-ny * (MAX_PARALLAX_PX * 0.8));
      schedule();
    };

    const onPointerLeave = () => {
      targetX = 0;
      targetY = 0;
      schedule();
    };

    const onScroll = () => {
      if (window.innerWidth < 1024) return;
      scrollYOffset = clamp(-(window.scrollY || 0) * 0.025);
      schedule();
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerleave', onPointerLeave, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true });

    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerleave', onPointerLeave);
      window.removeEventListener('scroll', onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <>
      <div
        aria-hidden="true"
        data-testid="gauntlet-hd-backdrop"
        className="fixed inset-0 z-0 overflow-hidden pointer-events-none select-none bg-gradient-to-br from-[#070b14] via-[#101829] to-[#08101e]"
      >
        {!imgFailed && imageUrl && (
          <div
            ref={layerRef}
            className="absolute inset-0 will-change-transform"
            style={{ transform: 'translate3d(0px, 0px, 0px) scale(1.04)' }}
          >
            <img
              src={imageUrl}
              alt=""
              decoding="async"
              fetchPriority="high"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover object-center brightness-[0.88] contrast-[1.04]"
            />
          </div>
        )}
      </div>

      {/* z-10: Consistent Dark-Slate Readability Scrim across Lobby, Team Inspection, Lead Selection & Battles */}
      <div
        aria-hidden="true"
        data-testid="gauntlet-hd-scrim"
        className="fixed inset-0 z-10 pointer-events-none select-none"
        style={{
          background: [
            'linear-gradient(180deg, rgba(10, 15, 28, 0.78) 0%, rgba(10, 15, 28, 0.68) 42%, rgba(10, 15, 28, 0.72) 72%, rgba(10, 15, 28, 0.84) 100%)',
            'radial-gradient(ellipse 84% 72% at 50% 45%, rgba(10, 15, 28, 0.12) 0%, rgba(10, 15, 28, 0.42) 100%)',
          ].join(', '),
        }}
      />
    </>
  );
}
