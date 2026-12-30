/**
 * Translucent glowing spherical Protect barrier that follows the Pokémon,
 * pulses while active, and emits an outward ripple + PROTECTED! tag when blocking.
 */
export default function ProtectShieldEffect({
  active = false,
  rippling = false,
  showBadge = false,
  label = 'PROTECTED!',
}) {
  if (!active && !rippling && !showBadge) return null;

  return (
    <>
      {(active || rippling) && (
        <div
          aria-hidden="true"
          data-testid="protect-shield-effect"
          className="animate-battle-protect pointer-events-none absolute -inset-3 rounded-full border-2 border-cyan-300/90 bg-gradient-to-br from-cyan-400/20 via-sky-300/10 to-indigo-400/20 shadow-[0_0_26px_rgba(34,211,238,0.62)] z-25"
        >
          <div className="absolute inset-1 rounded-full border border-white/35" />
          {rippling && (
            <div
              data-testid="protect-shield-ripple"
              className="animate-battle-protect-ripple absolute -inset-1 rounded-full border-2 border-white/90 shadow-[0_0_22px_rgba(125,211,252,0.9)]"
            />
          )}
        </div>
      )}

      {(showBadge || rippling) && (
        <div
          data-testid="protect-blocked-badge"
          className="animate-battle-callout pointer-events-none absolute -top-7 left-1/2 -translate-x-1/2 z-40 px-2.5 py-0.5 rounded-full bg-cyan-500/90 border border-cyan-200 text-slate-950 font-display text-[10px] font-black uppercase tracking-wider whitespace-nowrap shadow-[0_0_16px_rgba(34,211,238,0.7)]"
        >
          {label}
        </div>
      )}
    </>
  );
}
