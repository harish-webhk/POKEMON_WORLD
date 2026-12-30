import { useMemo, useRef, useState } from 'react';

/**
 * Displays official artwork with graceful multi-step fallback:
 * 1. Official artwork (or shiny official artwork when `shiny` is true)
 * 2. Front sprite (or shiny front sprite)
 * 3. Built-in Pokéball SVG placeholder (never fabricates unverified URLs)
 */
export default function PokemonImage({
  officialArtworkUrl,
  officialArtworkShinyUrl,
  frontSpriteUrl,
  frontShinySpriteUrl,
  alt = 'Pokémon',
  shiny = false,
  className = 'w-28 h-28',
  showFallbackBadge = false,
  isArtworkFallback = false,
  eager = false,
  fillContainer = false,
}) {
  const candidates = useMemo(() => {
    const list = [];
    if (shiny) {
      if (officialArtworkShinyUrl) list.push(officialArtworkShinyUrl);
      if (frontShinySpriteUrl) list.push(frontShinySpriteUrl);
    }
    if (officialArtworkUrl) list.push(officialArtworkUrl);
    if (frontSpriteUrl) list.push(frontSpriteUrl);
    return Array.from(new Set(list));
  }, [
    officialArtworkUrl,
    officialArtworkShinyUrl,
    frontSpriteUrl,
    frontShinySpriteUrl,
    shiny,
  ]);

  const candidatesKey = candidates.join('|');
  const [candidateIndex, setCandidateIndex] = useState(0);
  const [loadedSrc, setLoadedSrc] = useState(null);
  const prevKeyRef = useRef(candidatesKey);

  // Reset candidate index synchronously when switching species/sprites to avoid stale index
  if (prevKeyRef.current !== candidatesKey) {
    prevKeyRef.current = candidatesKey;
    if (candidateIndex !== 0) {
      setCandidateIndex(0);
    }
  }

  const currentSrc = candidates[candidateIndex] || null;
  const loaded = Boolean(currentSrc && loadedSrc === currentSrc);

  const handleImgRef = (el) => {
    if (el && currentSrc && el.complete && el.naturalWidth > 0 && loadedSrc !== currentSrc) {
      setLoadedSrc(currentSrc);
    }
  };

  const handleImageError = () => {
    setCandidateIndex((prev) => prev + 1);
  };

  return (
    <div className={`relative flex items-center justify-center select-none ${className}`}>
      {currentSrc ? (
        <>
          {!loaded && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-4 rounded-full bg-slate-800/45 animate-pulse"
            />
          )}
          <img
            key={currentSrc}
            ref={handleImgRef}
            src={currentSrc}
            alt={alt}
            loading={eager ? 'eager' : 'lazy'}
            decoding="async"
            onLoad={() => setLoadedSrc(currentSrc)}
            onError={handleImageError}
            className={`relative z-10 ${
              fillContainer ? 'w-full h-full' : 'max-h-full max-w-full'
            } object-contain drop-shadow-[0_8px_16px_rgba(0,0,0,0.45)] transition-transform duration-200 opacity-100 scale-100`}
          />
        </>
      ) : (
        <div
          role="img"
          aria-label={`${alt} artwork unavailable`}
          className="flex flex-col items-center justify-center w-full h-full rounded-xl bg-slate-900/70 border border-slate-800 text-slate-500 p-2"
        >
          <svg
            viewBox="0 0 64 64"
            className="w-12 h-12 opacity-60"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <circle cx="32" cy="32" r="26" stroke="currentColor" strokeWidth="3" />
            <path d="M6 32H23M41 32H58" stroke="currentColor" strokeWidth="3" />
            <circle cx="32" cy="32" r="9" stroke="currentColor" strokeWidth="3" />
            <circle cx="32" cy="32" r="4" fill="currentColor" />
          </svg>
          <span className="mt-1 text-[10px] font-medium uppercase tracking-wider">
            No Artwork
          </span>
        </div>
      )}

      {showFallbackBadge && isArtworkFallback && currentSrc && (
        <span
          title="Using default species artwork because alternate form artwork is unavailable"
          className="absolute bottom-0 right-0 px-1.5 py-0.5 text-[10px] font-medium rounded bg-slate-900/90 text-slate-400 border border-slate-700/80"
        >
          Base Art
        </span>
      )}
    </div>
  );
}
