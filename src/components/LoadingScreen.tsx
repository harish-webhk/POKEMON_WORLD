import React, { useEffect, useRef, useState } from 'react';

export interface LoadingScreenProps {
  authLoading?: boolean;
  profileLoading?: boolean;
  progressionLoading?: boolean;
  databaseLoading?: boolean;
  lockedBackgroundUrl?: string | null;
  message?: string;
  inline?: boolean;
  onComplete?: () => void;
}

const DEFAULT_STATUS_MESSAGES = [
  'ENTERING ARENA...',
  'LOADING POKÉDEX DATA...',
  'PREPARING BATTLEFIELD...',
];

/**
 * Unified animated PokéDropIn Loading / Splash Screen.
 * Supports:
 * 1. Initial app boot / hydration splash (when `onComplete` is provided)
 * 2. React.Suspense fallback for lazy-loaded routes (no `onComplete`)
 * 3. Heavy 3D battle / raid asset initialization (with optional custom `message`)
 */
export default function LoadingScreen({
  authLoading = false,
  profileLoading = false,
  progressionLoading = false,
  databaseLoading = false,
  lockedBackgroundUrl = null,
  message,
  inline = false,
  onComplete,
}: LoadingScreenProps) {
  const [isExiting, setIsExiting] = useState(false);
  const [msgIndex, setMsgIndex] = useState(0);
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const isBootSplash = typeof onComplete === 'function';
  const isCoreReady = !authLoading && !profileLoading && !progressionLoading && !databaseLoading;

  // Cycle concise status messages when no fixed `message` is provided
  useEffect(() => {
    if (message) return undefined;
    const tid = window.setInterval(() => {
      setMsgIndex((prev) => (prev + 1) % DEFAULT_STATUS_MESSAGES.length);
    }, 1500);
    return () => window.clearInterval(tid);
  }, [message]);

  // Smooth boot splash exit once core hydration finishes
  useEffect(() => {
    if (!isBootSplash) return undefined;

    const startTs = performance.now();
    const minDisplayMs = 750;
    const maxWaitMs = 2400;

    const intervalId = window.setInterval(() => {
      if (completedRef.current) return;
      const elapsed = performance.now() - startTs;
      const readyToFinish = (isCoreReady && elapsed >= minDisplayMs) || elapsed >= maxWaitMs;

      if (readyToFinish && !completedRef.current) {
        completedRef.current = true;
        window.clearInterval(intervalId);
        setIsExiting(true);
        window.setTimeout(() => {
          onCompleteRef.current?.();
        }, 300);
      }
    }, 60);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [isBootSplash, isCoreReady]);

  const activeMessage = message || DEFAULT_STATUS_MESSAGES[msgIndex];

  return (
    <div
      data-testid="legendary-loading-screen"
      role="status"
      aria-live="polite"
      aria-label={activeMessage}
      className={`${
        inline ? 'absolute inset-0 z-40 h-full' : 'fixed inset-0 z-[100] h-[100dvh]'
      } w-full overflow-hidden flex flex-col items-center justify-center bg-[#060b14] px-6 transition-opacity duration-300 ${
        isExiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Optional locked route wallpaper scrim */}
      {lockedBackgroundUrl && (
        <>
          <div
            aria-hidden="true"
            data-testid="loading-locked-background"
            className="fixed inset-0 pointer-events-none select-none opacity-25"
            style={{
              backgroundColor: '#060b14',
              backgroundImage: `url('${lockedBackgroundUrl}')`,
              backgroundSize: 'cover',
              backgroundPosition: 'center center',
              backgroundRepeat: 'no-repeat',
              backgroundAttachment: 'fixed',
            }}
          />
          <div
            aria-hidden="true"
            className="fixed inset-0 pointer-events-none select-none bg-[#060b14]/80"
          />
        </>
      )}

      {/* Subtle Dual Radial Ambient Glow (Electric Cyan left + Championship Gold right) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden select-none"
      >
        <div
          className="absolute top-1/2 left-1/2 -translate-x-[72%] -translate-y-1/2 w-[26rem] h-[26rem] sm:w-[36rem] sm:h-[36rem] rounded-full blur-3xl"
          style={{ background: 'radial-gradient(circle, rgba(34,211,238,0.16) 0%, rgba(34,211,238,0) 70%)' }}
        />
        <div
          className="absolute top-1/2 left-1/2 -translate-x-[28%] -translate-y-1/2 w-[26rem] h-[26rem] sm:w-[36rem] sm:h-[36rem] rounded-full blur-3xl"
          style={{ background: 'radial-gradient(circle, rgba(245,158,11,0.13) 0%, rgba(245,158,11,0) 70%)' }}
        />
      </div>

      {/* Centered Animated Brand Wordmark + Shimmer Bar + Status Line */}
      <div className="relative z-10 flex flex-col items-center justify-center text-center max-w-full">
        <img
          src="/pokedropin-logo.png"
          alt="PokéDropIn"
          decoding="async"
          className="pokedropin-loading-logo w-56 sm:w-72 max-w-[78vw] max-h-[28dvh] h-auto object-contain select-none pointer-events-none"
        />

        {/* Glowing Indeterminate Shimmer Bar */}
        <div className="relative w-48 sm:w-64 h-1.5 rounded-full bg-slate-800/80 overflow-hidden mt-5 border border-white/10 shadow-[0_0_16px_rgba(34,211,238,0.18)]">
          <div className="pokedropin-loading-shimmer absolute inset-y-0 left-0 w-1/2 rounded-full bg-gradient-to-r from-cyan-400 via-sky-200 to-amber-400 shadow-[0_0_14px_rgba(34,211,238,0.75)]" />
        </div>

        {/* Dynamic Status Line */}
        <p className="text-[11px] font-semibold tracking-[0.18em] text-slate-400 uppercase mt-3 select-none">
          {activeMessage}
        </p>
      </div>
    </div>
  );
}
