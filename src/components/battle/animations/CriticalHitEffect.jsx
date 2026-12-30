/**
 * Short-lived critical hit star-flash & crisp badge indicator.
 * Never overrides underlying battle calculations.
 */
export default function CriticalHitEffect({ active = false, triggerKey = '' }) {
  if (!active) return null;

  return (
    <div
      key={`crit-${triggerKey}`}
      aria-hidden="true"
      data-testid="critical-hit-effect"
      className="pointer-events-none absolute inset-0 z-35 flex items-center justify-center overflow-hidden"
    >
      <div
        className="w-56 h-56 rounded-full animate-battle-burst opacity-80"
        style={{
          background:
            'radial-gradient(circle, rgba(254,240,138,0.45) 0%, rgba(244,63,94,0.28) 45%, transparent 72%)',
        }}
      />
    </div>
  );
}
