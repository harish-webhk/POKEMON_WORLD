import { CLASH_PHASES } from './CardClashAnimationController.js';

/**
 * Shared directional Impact Strike Beam + Starburst + Draw Dual-Lightning Clash FX.
 * - For decisive wins (`left` / `right`), fires an energy beam from the winning
 *   card directly into the losing card with expanding shockwave & impact flash.
 * - For equal-stat draws (`tie`), fires symmetrical cyan & violet lightning arcs
 *   into a balanced central VS vortex without harming either card.
 */
export default function ImpactShockwave({
  phase,
  winnerSide = 'tie',
  attackTheme = {},
  reducedMotion = false,
}) {
  const beamColor = attackTheme.primary || '#F97316';
  const beamCore = attackTheme.core || '#FEF08A';

  const isDrawCollision =
    winnerSide === 'tie' &&
    (phase === CLASH_PHASES.DRAW_ATTACK ||
      phase === CLASH_PHASES.DRAW_COLLISION ||
      phase === CLASH_PHASES.DRAW_ENERGY_CLASH ||
      phase === CLASH_PHASES.DRAW_RETURN);

  const isWinnerStrike =
    winnerSide !== 'tie' &&
    (phase === CLASH_PHASES.WINNER_ATTACK ||
      phase === CLASH_PHASES.IMPACT ||
      phase === CLASH_PHASES.LOSER_SHATTER);

  const impactX = winnerSide === 'left' ? '74%' : winnerSide === 'right' ? '26%' : '50%';
  const showFlash =
    phase === CLASH_PHASES.IMPACT ||
    phase === CLASH_PHASES.DRAW_COLLISION ||
    phase === CLASH_PHASES.DRAW_ENERGY_CLASH;

  if (!isDrawCollision && !isWinnerStrike) return null;

  return (
    <div
      aria-hidden="true"
      data-testid="clash-impact-shockwave"
      className={`pointer-events-none absolute inset-0 overflow-hidden ${
        isWinnerStrike ? 'z-30' : 'z-20'
      }`}
    >
      {/* Winner Directional Energy Strike Beam (from winner -> loser chest) */}
      {isWinnerStrike && (
        <svg
          viewBox="0 0 800 260"
          preserveAspectRatio="none"
          className={`absolute inset-0 w-full h-full ${reducedMotion ? '' : 'animate-clash-beam'}`}
        >
          <defs>
            <linearGradient id="clash-strike-beam" x1="0%" y1="50%" x2="100%" y2="50%">
              <stop offset="0%" stopColor={beamCore} stopOpacity={winnerSide === 'left' ? 0.95 : 0.45} />
              <stop offset="50%" stopColor={beamColor} stopOpacity="1" />
              <stop offset="100%" stopColor={beamCore} stopOpacity={winnerSide === 'right' ? 0.95 : 0.45} />
            </linearGradient>
          </defs>
          <path
            d={
              winnerSide === 'left'
                ? 'M 210 130 C 330 122, 460 136, 595 128'
                : 'M 590 130 C 470 122, 340 136, 205 128'
            }
            stroke={beamColor}
            strokeWidth="22"
            strokeLinecap="round"
            fill="none"
            opacity="0.34"
          />
          <path
            d={
              winnerSide === 'left'
                ? 'M 210 130 Q 395 118 595 128'
                : 'M 590 130 Q 405 118 205 128'
            }
            stroke="url(#clash-strike-beam)"
            strokeWidth="9"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M 210 130 L 315 117 L 395 139 L 490 119 L 595 128"
            stroke={beamCore}
            strokeWidth="3.2"
            strokeLinecap="round"
            fill="none"
            opacity="0.95"
          />
        </svg>
      )}

      {/* Draw Symmetrical Dual-Lightning Opposing Energy Clash */}
      {isDrawCollision && (
        <svg
          viewBox="0 0 800 260"
          preserveAspectRatio="none"
          className={`absolute inset-0 w-full h-full ${reducedMotion ? '' : 'animate-clash-beam'}`}
        >
          {/* Left Cyan Stream */}
          <path
            d="M 200 130 Q 300 120 400 130"
            stroke="#20E6F0"
            strokeWidth="16"
            strokeLinecap="round"
            fill="none"
            opacity="0.32"
          />
          <path
            d="M 200 130 L 255 118 L 302 140 L 352 121 L 400 130"
            stroke="#67E8F9"
            strokeWidth="4"
            strokeLinecap="round"
            fill="none"
          />
          {/* Right Violet/Gold Stream */}
          <path
            d="M 600 130 Q 500 120 400 130"
            stroke="#8B5CF6"
            strokeWidth="16"
            strokeLinecap="round"
            fill="none"
            opacity="0.32"
          />
          <path
            d="M 600 130 L 545 118 L 498 140 L 448 121 L 400 130"
            stroke="#DDD6FE"
            strokeWidth="4"
            strokeLinecap="round"
            fill="none"
          />
        </svg>
      )}

      {/* Expanding One-Shot Impact Ring, Flash & 8 Directional Sparks/Streaks over Loser Card */}
      {showFlash && (
        <div
          data-testid="duel-impact-burst"
          style={{ left: impactX, top: '50%' }}
          className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none"
        >
          <div
            style={{
              background: isDrawCollision
                ? 'radial-gradient(circle, rgba(224,242,254,0.92) 0%, rgba(32,230,240,0.55) 42%, rgba(139,92,246,0) 74%)'
                : `radial-gradient(circle, ${beamCore} 0%, ${beamColor} 40%, rgba(0,0,0,0) 75%)`,
            }}
            className={`w-40 h-40 rounded-full ${reducedMotion ? 'opacity-60' : 'animate-clash-flash'}`}
          />
          <div
            style={{
              borderColor: isDrawCollision ? '#20E6F0' : beamCore,
              boxShadow: isDrawCollision
                ? '0 0 32px rgba(32,230,240,0.7)'
                : `0 0 28px ${beamColor}`,
            }}
            className={`absolute left-1/2 top-1/2 w-44 h-44 rounded-full border-[3px] ${
              reducedMotion ? '-translate-x-1/2 -translate-y-1/2 opacity-60' : 'animate-duel-impact-ring'
            }`}
          />
          {!reducedMotion &&
            [0, 45, 90, 135, 180, 225, 270, 315].map((angle) => (
              <span
                key={angle}
                style={{
                  '--spark-angle': `${angle}deg`,
                  background: `linear-gradient(90deg, ${beamCore}, ${beamColor}, transparent)`,
                }}
                className="animate-duel-impact-spark absolute left-1/2 top-1/2 -mt-[1.5px] h-[3px] w-10 origin-left rounded-full pointer-events-none"
              />
            ))}
        </div>
      )}
    </div>
  );
}
