import { useEffect, useRef, useState } from 'react';

export const ARENA_3D_BATTLE_BG_URL = '/assets/arena/arena-3d-battle-bg.png';
const MAX_PARALLAX_PX = 14;

/**
 * Full-bleed HD Battle Backdrop for `/arena-3d` with GPU-composited pointer/scroll
 * parallax (clamped to ±14px on desktop, disabled under `prefers-reduced-motion: reduce`),
 * safe dark-slate fallback gradient, and directional readability scrims so the Mega
 * Charizard X / Mewtwo / Trainer composition stays vivid while keeping HUD contrast >= 4.5:1.
 */
export default function Arena3DHubBackdrop({
  imageUrl = ARENA_3D_BATTLE_BG_URL,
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
        layerRef.current.style.transform = `translate3d(${currentX.toFixed(2)}px, ${currentY.toFixed(2)}px, 0) scale(1.045)`;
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
      targetY = clamp(-ny * (MAX_PARALLAX_PX * 0.85));
      schedule();
    };

    const onPointerLeave = () => {
      targetX = 0;
      targetY = 0;
      schedule();
    };

    const onScroll = () => {
      if (window.innerWidth < 1024) return;
      scrollYOffset = clamp(-(window.scrollY || 0) * 0.04);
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
      {/* z-0: Fixed Full-Viewport HD Remastered Artwork Layer with Overscan Parallax */}
      <div
        aria-hidden="true"
        data-testid="arena3d-hd-backdrop"
        className="fixed inset-0 z-0 overflow-hidden pointer-events-none select-none bg-gradient-to-br from-[#070b14] via-[#0d182d] to-[#08101e]"
      >
        {!imgFailed && imageUrl && (
          <div
            ref={layerRef}
            className="absolute inset-0 will-change-transform"
            style={{ transform: 'translate3d(0px, 0px, 0px) scale(1.045)' }}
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

      {/* z-10: Directional Dark-Slate Vignette & Radial Scrim for >= 4.5:1 HUD Contrast */}
      <div
        aria-hidden="true"
        data-testid="arena3d-hd-scrim"
        className="fixed inset-0 z-10 pointer-events-none select-none"
        style={{
          background: [
            // Soft top bar readability strip (keeps top controls razor sharp)
            'linear-gradient(180deg, rgba(6, 10, 20, 0.72) 0%, rgba(6, 10, 20, 0.24) 16%, rgba(6, 10, 20, 0.18) 62%, rgba(6, 10, 20, 0.68) 100%)',
            // Directional side scrims behind left radial roster ring and right SELECT MODE panel
            'linear-gradient(90deg, rgba(7, 11, 22, 0.62) 0%, rgba(7, 11, 22, 0.22) 32%, rgba(7, 11, 22, 0.14) 56%, rgba(7, 11, 22, 0.68) 100%)',
            // Subtle radial framing scrim preserving Mega Charizard X / Mewtwo / Trainer centerpiece
            'radial-gradient(ellipse 68% 64% at 48% 46%, rgba(7, 11, 22, 0.04) 0%, rgba(7, 11, 22, 0.48) 100%)',
          ].join(', '),
        }}
      />
    </>
  );
}
