import { useId } from 'react';

interface PokeDropInCrestProps {
  className?: string;
  size?: number;
  title?: string;
}

/**
 * Clean, text-free PokéDropIn esports crest emblem.
 * Dark-glass faceted shield with glowing cyan-to-amber gaming trim and Poké-portal core.
 */
export default function PokeDropInCrest({
  className = 'w-10 h-10',
  size,
  title = 'PokéDropIn',
}: PokeDropInCrestProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const rimGrad = `pdi-rim-${uid}`;
  const glassGrad = `pdi-glass-${uid}`;
  const coreGrad = `pdi-core-${uid}`;
  const topBallGrad = `pdi-top-${uid}`;
  const sheenGrad = `pdi-sheen-${uid}`;
  const glowFilter = `pdi-glow-${uid}`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 72"
      width={size}
      height={size ? Math.round((size * 72) / 64) : undefined}
      role="img"
      aria-label={title}
      data-testid="pokedropin-crest-svg"
      className={`select-none shrink-0 ${className}`}
    >
      <title>{title}</title>
      <defs>
        <linearGradient id={rimGrad} x1="8" y1="4" x2="56" y2="68" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#22d3ee" />
          <stop offset="48%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#fbbf24" />
        </linearGradient>
        <linearGradient id={glassGrad} x1="12" y1="6" x2="52" y2="66" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#16233d" />
          <stop offset="55%" stopColor="#0b1222" />
          <stop offset="100%" stopColor="#070c17" />
        </linearGradient>
        <linearGradient id={topBallGrad} x1="20" y1="18" x2="46" y2="36" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#0284c7" />
        </linearGradient>
        <radialGradient id={coreGrad} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#fef08a" />
          <stop offset="55%" stopColor="#fbbf24" />
          <stop offset="100%" stopColor="#f59e0b" />
        </radialGradient>
        <linearGradient id={sheenGrad} x1="8" y1="6" x2="42" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.28" />
          <stop offset="60%" stopColor="#22d3ee" stopOpacity="0.06" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
        <filter id={glowFilter} x="-25%" y="-25%" width="150%" height="150%">
          <feGaussianBlur stdDeviation="1.6" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Outer Faceted Gaming Shield */}
      <path
        d="M32 3L57 12.5V35.5C57 50.8 46.4 62.3 32 69C17.6 62.3 7 50.8 7 35.5V12.5L32 3Z"
        fill={`url(#${glassGrad})`}
        stroke={`url(#${rimGrad})`}
        strokeWidth="2.6"
        strokeLinejoin="round"
      />

      {/* Inner Dark-Glass Bevel */}
      <path
        d="M32 7.2L52.8 15.2V35.2C52.8 48.2 43.8 58.1 32 64.1C20.2 58.1 11.2 48.2 11.2 35.2V15.2L32 7.2Z"
        fill="none"
        stroke="#22d3ee"
        strokeOpacity="0.22"
        strokeWidth="1"
      />

      {/* Subtle Glass Diagonal Sheen */}
      <path
        d="M32 5.4L54.8 14.1V28.5C43 26.5 23 32 9.2 40.5V14.1L32 5.4Z"
        fill={`url(#${sheenGrad})`}
      />

      {/* Drop-In Energy Chevron Crown */}
      <path
        d="M21 15.5L32 21.5L43 15.5"
        fill="none"
        stroke="#fbbf24"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        filter={`url(#${glowFilter})`}
      />

      {/* Poké-Portal Emblem: Top Hemisphere */}
      <path
        d="M17.5 36.5A14.5 14.5 0 0 1 46.5 36.5H37.8A6 6 0 0 0 26.2 36.5H17.5Z"
        fill={`url(#${topBallGrad})`}
      />

      {/* Poké-Portal Emblem: Bottom Hemisphere */}
      <path
        d="M46.5 39.5A14.5 14.5 0 0 1 17.5 39.5H26.2A6 6 0 0 0 37.8 39.5H46.5Z"
        fill="#e2e8f0"
        fillOpacity="0.92"
      />

      {/* Energy Ring Trim */}
      <circle
        cx="32"
        cy="38"
        r="14.6"
        fill="none"
        stroke={`url(#${rimGrad})`}
        strokeWidth="1.6"
      />

      {/* Glowing Amber Core Button */}
      <circle cx="32" cy="38" r="5.6" fill="#0b1222" stroke="#22d3ee" strokeWidth="1.6" />
      <circle
        cx="32"
        cy="38"
        r="3.2"
        fill={`url(#${coreGrad})`}
        filter={`url(#${glowFilter})`}
      />

      {/* Bottom Apex Drop-In Chevron */}
      <path
        d="M24 55.5L32 60.2L40 55.5"
        fill="none"
        stroke="#22d3ee"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeOpacity="0.85"
      />
    </svg>
  );
}
