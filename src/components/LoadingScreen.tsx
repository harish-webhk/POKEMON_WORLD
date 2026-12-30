import React, { useEffect, useRef, useState } from 'react';

export interface LoadingScreenProps {
  authLoading?: boolean;
  profileLoading?: boolean;
  progressionLoading?: boolean;
  databaseLoading?: boolean;
  lockedBackgroundUrl?: string | null;
  onComplete: () => void;
}

/**
 * Full-screen Legendary startup loading screen (Arceus, Rayquaza, Lugia & holographic Poké Ball core),
 * or pixel-locked route background when `lockedBackgroundUrl` is supplied (e.g. PokéDraft).
 * Animates smoothly from 0% to 100% as initial app hydration finishes, then fades out cleanly.
 */
export default function LoadingScreen({
  authLoading = false,
  profileLoading = false,
  progressionLoading = false,
  databaseLoading = false,
  lockedBackgroundUrl = null,
  onComplete,
}: LoadingScreenProps) {
  const [progress, setProgress] = useState(0);
  const [isExiting, setIsExiting] = useState(false);
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const isCoreReady = !authLoading && !profileLoading && !progressionLoading && !databaseLoading;

  useEffect(() => {
    const startTs = performance.now();
    const minDisplayMs = 850;
    const maxWaitMs = 2600;

    const intervalId = window.setInterval(() => {
      if (completedRef.current) return;
      const elapsed = performance.now() - startTs;
      const readyToFinish = (isCoreReady && elapsed >= minDisplayMs) || elapsed >= maxWaitMs;

      setProgress((prev) => {
        if (readyToFinish) {
          const next = Math.min(100, prev + Math.max(8, Math.ceil((100 - prev) * 0.45)));
          if (next >= 100 && !completedRef.current) {
            completedRef.current = true;
            window.clearInterval(intervalId);
            setIsExiting(true);
            window.setTimeout(() => {
              onCompleteRef.current?.();
            }, 310);
          }
          return next;
        }
        // Smooth eased climb up to 92% while waiting for hydration
        const target = Math.min(92, Math.round((elapsed / minDisplayMs) * 88));
        if (prev >= target) return Math.min(92, prev + 1);
        return Math.min(92, prev + Math.max(2, Math.ceil((target - prev) * 0.32)));
      });
    }, 45);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [isCoreReady]);

  return (
    <div
      data-testid="legendary-loading-screen"
      role="status"
      aria-live="polite"
      aria-label={`Loading Pokémon Legends ${progress}%`}
      className={`fixed inset-0 z-50 flex flex-col items-center justify-end bg-[#070d19] overflow-hidden transition-opacity duration-300 ${
        isExiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {lockedBackgroundUrl ? (
        <>
          <div
            aria-hidden="true"
            data-testid="loading-locked-background"
            className="fixed inset-0 pointer-events-none select-none"
            style={{
              backgroundColor: '#070b14',
              backgroundImage: `url('${lockedBackgroundUrl}')`,
              backgroundSize: 'cover',
              backgroundPosition: 'center center',
              backgroundRepeat: 'no-repeat',
              backgroundAttachment: 'fixed',
              transform: 'none',
            }}
          />
          <div
            aria-hidden="true"
            className="fixed inset-0 pointer-events-none select-none"
            style={{ backgroundColor: 'rgba(10, 15, 28, 0.72)' }}
          />
        </>
      ) : (
        <>
          {/* Full-Screen Symmetrical Legendary Triangle Artwork (centered & unclipped on desktop & 360x800 mobile) */}
          <img
            src="/assets/loading-screen-bg.png"
            alt="Arceus, Rayquaza, and Lugia surrounding a holographic Poké Ball core"
            decoding="async"
            className="absolute inset-0 w-full h-full object-contain sm:object-cover object-center pointer-events-none select-none"
          />

          {/* Seamless Bottom Scrim so the live animated progress bar sits cleanly over the lower floor */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-40 sm:h-44 bg-gradient-to-t from-[#070d19] via-[#070d19]/98 to-transparent"
          />
        </>
      )}

      {/* Dynamic Progress Bar & Live Percentage (Bottom Center) */}
      <div className="relative z-10 w-full max-w-md px-6 pb-10 flex flex-col items-center gap-2">
        <span className="font-mono-num text-cyan-300 font-semibold tracking-wider text-sm md:text-base drop-shadow-[0_0_8px_rgba(34,211,238,0.65)]">
          {progress}%
        </span>

        <div className="w-full h-2 rounded-full bg-slate-900/80 border border-cyan-500/35 overflow-hidden backdrop-blur-sm">
          <div
            className="h-full bg-gradient-to-r from-cyan-500 via-sky-300 to-cyan-200 shadow-[0_0_12px_rgba(34,211,238,0.85)] transition-[width] duration-200 ease-out"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>
    </div>
  );
}
