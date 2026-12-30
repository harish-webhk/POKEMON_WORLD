import { getTypeEffectTheme } from './typeEffectConfig.js';

/**
 * Renders lightweight GPU-friendly SVG + CSS visual motifs for all 18 Pokémon types.
 * Used inside both turn-based Arena Battle projectiles/impacts and Pokémon Arena 3D.
 */
export default function TypeEffectRenderer({
  moveType = 'normal',
  motif = null,
  variant = 'projectile', // 'projectile' | 'impact' | 'beam' | 'slash' | 'wave' | 'charge' | 'heal'
  size = 44,
  direction = 'ltr', // 'ltr' | 'rtl'
  isCrit = false,
  className = '',
}) {
  const theme = getTypeEffectTheme(moveType);
  const resolvedMotif = motif || theme.motif;
  const flipX = direction === 'rtl' ? '-scale-x-100' : '';

  if (variant === 'beam') {
    return (
      <div
        aria-hidden="true"
        data-testid="type-effect-beam"
        data-type={theme.type}
        className={`relative flex items-center ${flipX} ${className}`}
        style={{ height: `${Math.max(18, size * 0.55)}px` }}
      >
        <div
          className="w-full h-full rounded-full"
          style={{
            background: `linear-gradient(90deg, ${theme.secondary} 0%, ${theme.primary} 48%, ${theme.core} 92%, #ffffff 100%)`,
            boxShadow: `0 0 22px ${theme.glow}, 0 0 8px ${theme.core}`,
          }}
        />
        <div
          className="w-4 h-4 -ml-2 rounded-full shrink-0"
          style={{
            background: `radial-gradient(circle, #ffffff 15%, ${theme.primary} 70%, transparent 100%)`,
            boxShadow: `0 0 18px ${theme.glow}`,
          }}
        />
      </div>
    );
  }

  if (variant === 'wave' || variant === 'impact') {
    const burstSize = isCrit ? Math.round(size * 1.45) : size;
    return (
      <svg
        viewBox="0 0 80 80"
        aria-hidden="true"
        data-testid={`type-effect-${variant}`}
        data-type={theme.type}
        className={`pointer-events-none ${className}`}
        style={{ width: `${burstSize}px`, height: `${burstSize}px` }}
      >
        <defs>
          <radialGradient id={`burst-${theme.type}-${variant}`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.95" />
            <stop offset="35%" stopColor={theme.core} stopOpacity="0.88" />
            <stop offset="72%" stopColor={theme.primary} stopOpacity="0.55" />
            <stop offset="100%" stopColor={theme.secondary} stopOpacity="0" />
          </radialGradient>
        </defs>

        <circle cx="40" cy="40" r="32" fill={`url(#burst-${theme.type}-${variant})`} />
        <circle
          cx="40"
          cy="40"
          r={isCrit ? 34 : 28}
          fill="none"
          stroke={theme.core}
          strokeWidth={isCrit ? '3.5' : '2.2'}
          strokeDasharray={variant === 'wave' ? '8 5' : undefined}
        />

        {/* Dynamic star/spark spikes scaled cleanly by type */}
        <path
          d="M40 4 L45 27 L67 16 L51 35 L76 40 L51 45 L67 64 L45 53 L40 76 L35 53 L13 64 L29 45 L4 40 L29 35 L13 16 L35 27 Z"
          fill={theme.core}
          fillOpacity={isCrit ? '0.92' : '0.68'}
        />

        {resolvedMotif === 'bolt' && (
          <path
            d="M44 10 L29 40 L41 40 L34 68 L54 34 L42 34 Z"
            fill="#fef08a"
            stroke="#facc15"
            strokeWidth="1.5"
          />
        )}
        {(resolvedMotif === 'fireball' || resolvedMotif === 'dragon_orb') && (
          <>
            <circle cx="16" cy="20" r="3" fill={theme.core} />
            <circle cx="65" cy="22" r="2.8" fill={theme.primary} />
            <circle cx="62" cy="60" r="3" fill={theme.core} />
            <circle cx="18" cy="58" r="2.5" fill={theme.primary} />
          </>
        )}
        {resolvedMotif === 'crystal' && (
          <polygon
            points="40,12 52,40 40,68 28,40"
            fill="rgba(236,254,255,0.75)"
            stroke="#67e8f9"
            strokeWidth="2"
          />
        )}
      </svg>
    );
  }

  if (variant === 'slash' || resolvedMotif === 'shadow_crescent' || resolvedMotif === 'steel_blade' || resolvedMotif === 'wind_blade') {
    return (
      <svg
        viewBox="0 0 64 64"
        aria-hidden="true"
        data-testid="type-effect-slash"
        data-type={theme.type}
        className={`pointer-events-none ${flipX} ${className}`}
        style={{ width: `${size}px`, height: `${size}px`, filter: `drop-shadow(0 0 10px ${theme.glow})` }}
      >
        <path
          d="M12 52 C22 22, 40 12, 56 8 C44 22, 34 38, 22 54 Z"
          fill={theme.core}
          stroke={theme.primary}
          strokeWidth="2"
        />
        <path
          d="M8 38 C20 18, 34 10, 48 6"
          fill="none"
          stroke={theme.secondary}
          strokeWidth="3"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (variant === 'heal') {
    return (
      <svg
        viewBox="0 0 64 64"
        aria-hidden="true"
        data-testid="type-effect-heal"
        className={`pointer-events-none ${className}`}
        style={{ width: `${size}px`, height: `${size}px`, filter: 'drop-shadow(0 0 10px rgba(52,211,153,0.85))' }}
      >
        <circle cx="32" cy="32" r="26" fill="rgba(16,185,129,0.22)" stroke="#6ee7b7" strokeWidth="2" />
        <path d="M27 16 H37 V27 H48 V37 H37 V48 H27 V37 H16 V27 H27 Z" fill="#a7f3d0" />
      </svg>
    );
  }

  // Distinct Projectile SVG by motif (covering all 18 Pokémon types)
  return (
    <svg
      viewBox="0 0 64 64"
      aria-hidden="true"
      data-testid="type-effect-projectile"
      data-type={theme.type}
      data-motif={resolvedMotif}
      className={`pointer-events-none ${flipX} ${className}`}
      style={{
        width: `${size}px`,
        height: `${size}px`,
        filter: `drop-shadow(0 0 12px ${theme.glow})`,
      }}
    >
      {resolvedMotif === 'shuriken' && (
        <g className="animate-battle-spin origin-center" style={{ transformOrigin: '32px 32px' }}>
          <path
            d="M32 4 L39 25 L60 32 L39 39 L32 60 L25 39 L4 32 L25 25 Z"
            fill={theme.core}
            stroke={theme.primary}
            strokeWidth="2.5"
          />
          <circle cx="32" cy="32" r="5" fill="#ffffff" stroke={theme.secondary} strokeWidth="2" />
        </g>
      )}

      {resolvedMotif === 'fireball' && (
        <g>
          <path
            d="M8 34 C16 14, 34 10, 56 32 C42 48, 22 50, 8 34 Z"
            fill={theme.secondary}
            opacity="0.88"
          />
          <path
            d="M18 33 C24 18, 40 16, 54 32 C42 44, 28 45, 18 33 Z"
            fill={theme.primary}
          />
          <circle cx="44" cy="32" r="9" fill={theme.core} />
        </g>
      )}

      {resolvedMotif === 'bolt' && (
        <g>
          <path
            d="M10 34 L28 16 L32 28 L54 14 L38 40 L33 30 L12 46 Z"
            fill={theme.core}
            stroke={theme.primary}
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          <circle cx="48" cy="20" r="4" fill="#ffffff" />
        </g>
      )}

      {resolvedMotif === 'leaf' && (
        <g className="animate-battle-spin" style={{ transformOrigin: '32px 32px' }}>
          <path
            d="M14 48 C14 22, 34 10, 52 14 C48 34, 36 48, 14 48 Z"
            fill={theme.primary}
            stroke={theme.core}
            strokeWidth="2"
          />
          <path d="M16 46 L48 16" stroke={theme.secondary} strokeWidth="2.5" strokeLinecap="round" />
        </g>
      )}

      {resolvedMotif === 'crystal' && (
        <g>
          <polygon
            points="8,32 32,12 58,32 32,52"
            fill={theme.primary}
            stroke={theme.core}
            strokeWidth="2.5"
          />
          <polygon points="20,32 34,20 50,32 34,44" fill="#ffffff" opacity="0.72" />
        </g>
      )}

      {resolvedMotif === 'dragon_orb' && (
        <g>
          <path
            d="M10 32 Q28 10 56 32 Q28 54 10 32 Z"
            fill={theme.primary}
            stroke={theme.secondary}
            strokeWidth="2.5"
          />
          <circle cx="42" cy="32" r="10" fill={theme.core} />
          <circle cx="45" cy="32" r="5" fill="#ffffff" />
        </g>
      )}

      {resolvedMotif === 'psy_ring' && (
        <g>
          <circle cx="32" cy="32" r="22" fill="none" stroke={theme.secondary} strokeWidth="3" strokeDasharray="7 4" />
          <circle cx="32" cy="32" r="14" fill="none" stroke={theme.primary} strokeWidth="3" />
          <circle cx="32" cy="32" r="7" fill={theme.core} />
        </g>
      )}

      {resolvedMotif === 'wisp' && (
        <g>
          <path
            d="M18 46 C14 26, 28 12, 46 18 C54 22, 52 38, 40 44 C30 48, 22 50, 18 46 Z"
            fill={theme.secondary}
            stroke={theme.primary}
            strokeWidth="2"
          />
          <circle cx="38" cy="29" r="6" fill={theme.core} />
        </g>
      )}

      {(resolvedMotif === 'boulder' || resolvedMotif === 'quake') && (
        <g>
          <polygon
            points="16,22 34,10 52,22 48,46 24,52 12,38"
            fill={theme.secondary}
            stroke={theme.primary}
            strokeWidth="3"
          />
          <polygon points="22,26 36,16 44,28 32,36" fill={theme.core} opacity="0.65" />
        </g>
      )}

      {(resolvedMotif === 'venom_orb' || resolvedMotif === 'swarm') && (
        <g>
          <circle cx="36" cy="32" r="14" fill={theme.primary} stroke={theme.core} strokeWidth="2" />
          <circle cx="18" cy="22" r="5" fill={theme.secondary} />
          <circle cx="20" cy="44" r="4" fill={theme.core} />
        </g>
      )}

      {(resolvedMotif === 'starlight' || resolvedMotif === 'fist_wave' || resolvedMotif === 'shockwave') && (
        <g>
          <circle cx="32" cy="32" r="20" fill={theme.primary} fillOpacity="0.35" stroke={theme.core} strokeWidth="2.5" />
          <path
            d="M32 12 L37 26 L52 32 L37 38 L32 52 L27 38 L12 32 L27 26 Z"
            fill="#ffffff"
          />
        </g>
      )}
    </svg>
  );
}
