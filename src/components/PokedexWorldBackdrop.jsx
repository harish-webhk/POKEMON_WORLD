import { useEffect, useRef, useState } from 'react';

export const POKEDEX_WORLD_BG_URL = '/assets/pokedex/pokedex-world-bg.jpg';
const MAX_PARALLAX_PX = 10;

/**
 * Full-bleed panoramic Pokémon World backdrop shared by Pokédex (`/pokedex`)
 * and Pokémon Details (`/pokemon` & `/pokemon/:id`).
 *
 * Renders at `z-0` with a balanced frosted-readability scrim at `z-[1]` so
 * Mew, Charizard, Rayquaza, Mewtwo, Pikachu, Eevee, and the legends remain
 * vivid while keeping white/cyan/gold HUD text and glass cards razor-sharp.
 */
export default function PokedexWorldBackdrop({
  imageUrl = POKEDEX_WORLD_BG_URL,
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
        layerRef.current.style.transform = `translate3d(${currentX.toFixed(2)}px, ${currentY.toFixed(2)}px, 0) scale(1.035)`;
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
      {/* z-0: Fixed Full-Viewport Panoramic Pokémon World Artwork */}
      <div
        aria-hidden="true"
        data-testid="pokedex-world-backdrop"
        className="fixed inset-0 z-0 overflow-hidden pointer-events-none select-none bg-gradient-to-br from-[#070b14] via-[#0e192f] to-[#08101e]"
      >
        {!imgFailed && imageUrl && (
          <div
            ref={layerRef}
            className="absolute inset-0 will-change-transform"
            style={{ transform: 'translate3d(0px, 0px, 0px) scale(1.035)' }}
          >
            <img
              src={imageUrl}
              alt=""
              decoding="async"
              fetchPriority="high"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover object-center"
            />
          </div>
        )}
      </div>

      {/* z-[1]: Balanced Readability Scrim preserving sky/sunset colors while ensuring high HUD contrast */}
      <div
        aria-hidden="true"
        data-testid="pokedex-world-scrim"
        className="fixed inset-0 z-[1] pointer-events-none select-none"
        style={{
          background: [
            'linear-gradient(180deg, rgba(7, 11, 20, 0.62) 0%, rgba(7, 11, 20, 0.36) 28%, rgba(7, 11, 20, 0.42) 68%, rgba(7, 11, 20, 0.68) 100%)',
            'radial-gradient(ellipse 85% 75% at 50% 42%, rgba(7, 11, 20, 0.14) 0%, rgba(7, 11, 20, 0.52) 100%)',
          ].join(', '),
        }}
      />
    </>
  );
}
