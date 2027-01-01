import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCw, Shield, Smartphone, Wind } from 'lucide-react';

const TYPE_BUTTON_STYLES: Record<string, string> = {
  fire: 'from-orange-500/90 to-red-600/90 border-orange-300/80 shadow-[0_0_20px_rgba(249,115,22,0.45)]',
  water: 'from-sky-500/90 to-blue-600/90 border-sky-300/80 shadow-[0_0_20px_rgba(56,189,248,0.45)]',
  electric: 'from-amber-400/90 to-yellow-600/90 border-yellow-200/80 shadow-[0_0_20px_rgba(250,204,21,0.45)]',
  grass: 'from-emerald-500/90 to-green-600/90 border-emerald-300/80 shadow-[0_0_20px_rgba(16,185,129,0.45)]',
  ice: 'from-cyan-400/90 to-sky-600/90 border-cyan-200/80 shadow-[0_0_20px_rgba(34,211,238,0.45)]',
  psychic: 'from-fuchsia-500/90 to-purple-700/90 border-fuchsia-300/80 shadow-[0_0_20px_rgba(217,70,239,0.45)]',
  fighting: 'from-rose-500/90 to-red-700/90 border-rose-300/80 shadow-[0_0_20px_rgba(244,63,94,0.45)]',
  ghost: 'from-violet-600/90 to-indigo-800/90 border-violet-300/80 shadow-[0_0_20px_rgba(139,92,246,0.45)]',
  dragon: 'from-indigo-500/90 to-violet-700/90 border-indigo-300/80 shadow-[0_0_20px_rgba(99,102,241,0.45)]',
  steel: 'from-slate-400/90 to-cyan-700/90 border-slate-200/80 shadow-[0_0_20px_rgba(148,163,184,0.4)]',
  dark: 'from-zinc-600/90 to-slate-900/95 border-zinc-300/75 shadow-[0_0_20px_rgba(113,113,122,0.4)]',
  fairy: 'from-pink-400/90 to-rose-600/90 border-pink-200/80 shadow-[0_0_20px_rgba(244,114,182,0.45)]',
  poison: 'from-purple-500/90 to-fuchsia-800/90 border-purple-300/80 shadow-[0_0_20px_rgba(168,85,247,0.45)]',
  ground: 'from-amber-600/90 to-yellow-800/90 border-amber-300/80 shadow-[0_0_20px_rgba(217,119,6,0.45)]',
  flying: 'from-sky-500/90 to-indigo-600/90 border-sky-200/80 shadow-[0_0_20px_rgba(56,189,248,0.45)]',
  bug: 'from-lime-500/90 to-emerald-700/90 border-lime-300/80 shadow-[0_0_20px_rgba(132,204,22,0.45)]',
  rock: 'from-stone-500/90 to-amber-800/90 border-stone-300/80 shadow-[0_0_20px_rgba(168,162,158,0.4)]',
  normal: 'from-slate-500/90 to-slate-700/90 border-slate-300/80 shadow-[0_0_16px_rgba(148,163,184,0.35)]',
};

export interface GamepadMoveItem {
  id?: string | number;
  name: string;
  type: string;
  power?: number | null;
  pp?: number | null;
  cooldownSec?: number;
  disabled?: boolean;
}

/**
 * Detects mobile portrait orientation and prompts the user to rotate horizontally,
 * attempting Screen Orientation API lock('landscape') on tap.
 */
export function MobileRotatePromptOverlay({
  title = 'Please Rotate Your Phone',
  subtitle = 'Turn your phone horizontally into landscape mode for the full mobile battle experience.',
}: {
  title?: string;
  subtitle?: string;
}) {
  const [isMobilePortrait, setIsMobilePortrait] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mqPortrait = window.matchMedia('(orientation: portrait)');
    const check = () => {
      const narrowMobile = window.innerWidth <= 520;
      const portrait = mqPortrait.matches || window.innerHeight > window.innerWidth;
      setIsMobilePortrait(narrowMobile && portrait);
      if (!portrait) setDismissed(false);
    };
    check();
    window.addEventListener('resize', check);
    window.addEventListener('orientationchange', check);
    if (typeof mqPortrait.addEventListener === 'function') {
      mqPortrait.addEventListener('change', check);
    }
    return () => {
      window.removeEventListener('resize', check);
      window.removeEventListener('orientationchange', check);
      if (typeof mqPortrait.removeEventListener === 'function') {
        mqPortrait.removeEventListener('change', check);
      }
    };
  }, []);

  const handleRequestLandscape = async () => {
    try {
      if (typeof document !== 'undefined' && !document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen().catch(() => {});
      }
      const orientationApi = (window.screen as any)?.orientation;
      if (orientationApi && typeof orientationApi.lock === 'function') {
        await orientationApi.lock('landscape');
      }
    } catch {
      // Browsers like iOS Safari ignore orientation.lock; user rotates physically.
    }
  };

  if (!isMobilePortrait || dismissed) return null;

  return (
    <div
      data-testid="mobile-rotate-landscape-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Rotate device to landscape"
      className="fixed inset-0 z-[95] flex items-center justify-center bg-[#060b16]/94 backdrop-blur-xl p-6 text-center md:hidden"
    >
      <div className="w-full max-w-xs rounded-3xl bg-[#0d1629]/95 border border-cyan-400/45 p-6 space-y-4 shadow-[0_20px_60px_rgba(0,0,0,0.8)]">
        <div className="relative mx-auto w-20 h-20 flex items-center justify-center">
          <div className="absolute inset-0 rounded-full bg-cyan-400/15 border border-cyan-300/40 animate-ping" style={{ animationDuration: '2.4s' }} />
          <div className="relative w-16 h-16 rounded-2xl bg-slate-900/90 border border-cyan-400/50 flex items-center justify-center">
            <Smartphone className="w-8 h-8 text-cyan-300 animate-pulse rotate-90 transition-transform" />
            <RotateCw className="w-4 h-4 text-amber-300 absolute -top-1.5 -right-1.5 animate-spin" style={{ animationDuration: '3.2s' }} />
          </div>
        </div>

        <div className="space-y-1.5">
          <h2 className="font-display text-lg font-black uppercase tracking-wide text-white">
            🔄 {title}
          </h2>
          <p className="text-xs text-slate-300 leading-relaxed">{subtitle}</p>
        </div>

        <div className="flex flex-col gap-2 pt-1">
          <button
            type="button"
            onClick={handleRequestLandscape}
            className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-cyan-400 to-amber-300 text-slate-950 font-black text-xs uppercase tracking-wider shadow-lg cursor-pointer active:scale-95"
          >
            Switch to Landscape Mode
          </button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            className="w-full min-h-[38px] rounded-xl bg-slate-900/90 border border-white/15 text-[11px] font-bold text-slate-300 hover:text-white cursor-pointer"
          >
            Continue in Portrait
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Translucent virtual analog thumbstick for mobile landscape 3D movement.
 */
export function MobileAnalogJoystick({
  onMove,
  disabled = false,
}: {
  onMove: (dir: { x: number; y: number }) => void;
  disabled?: boolean;
}) {
  const padRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0, active: false });

  const updateFromPointer = useCallback(
    (clientX: number, clientY: number) => {
      const el = padRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const maxR = rect.width * 0.34;
      const dx = clientX - cx;
      const dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      const clampedDist = Math.min(dist, maxR);
      const angle = Math.atan2(dy, dx);
      const kx = clampedDist * Math.cos(angle);
      const ky = clampedDist * Math.sin(angle);
      setKnob({ x: kx, y: ky, active: true });

      const nx = maxR > 0 ? kx / maxR : 0;
      const ny = maxR > 0 ? ky / maxR : 0;
      const deadzone = 0.14;
      onMove({
        x: Math.abs(nx) < deadzone ? 0 : Math.max(-1, Math.min(1, nx)),
        y: Math.abs(ny) < deadzone ? 0 : Math.max(-1, Math.min(1, ny)),
      });
    },
    [onMove]
  );

  const resetStick = useCallback(() => {
    pointerIdRef.current = null;
    setKnob({ x: 0, y: 0, active: false });
    onMove({ x: 0, y: 0 });
  }, [onMove]);

  return (
    <div className="flex flex-col items-center gap-1 select-none touch-none">
      <div
        ref={padRef}
        data-testid="mobile-analog-joystick"
        onPointerDown={(e) => {
          if (disabled) return;
          e.stopPropagation();
          pointerIdRef.current = e.pointerId;
          e.currentTarget.setPointerCapture?.(e.pointerId);
          updateFromPointer(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (pointerIdRef.current !== e.pointerId) return;
          e.stopPropagation();
          updateFromPointer(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (pointerIdRef.current !== e.pointerId) return;
          e.stopPropagation();
          resetStick();
        }}
        onPointerCancel={resetStick}
        className="relative w-24 h-24 rounded-full bg-slate-900/50 border border-white/25 backdrop-blur-sm shadow-[0_0_24px_rgba(0,0,0,0.55)] flex items-center justify-center touch-none"
      >
        {/* Subtle directional guide pips */}
        <span aria-hidden="true" className="absolute top-1.5 text-[8px] text-white/45 font-black">▲</span>
        <span aria-hidden="true" className="absolute bottom-1.5 text-[8px] text-white/45 font-black">▼</span>
        <span aria-hidden="true" className="absolute left-2 text-[8px] text-white/45 font-black">◀</span>
        <span aria-hidden="true" className="absolute right-2 text-[8px] text-white/45 font-black">▶</span>

        {/* Inner guide ring */}
        <span aria-hidden="true" className="w-12 h-12 rounded-full border border-white/15 bg-slate-950/40" />

        {/* Draggable glowing thumb knob */}
        <span
          aria-hidden="true"
          style={{ transform: `translate3d(${knob.x.toFixed(1)}px, ${knob.y.toFixed(1)}px, 0)` }}
          className={`absolute w-10 h-10 rounded-full border-2 transition-colors ${
            knob.active
              ? 'bg-cyan-400/50 border-cyan-200 shadow-[0_0_18px_rgba(34,211,238,0.85)]'
              : 'bg-sky-400/30 border-cyan-300/70 shadow-[0_0_12px_rgba(56,189,248,0.45)]'
          }`}
        />
      </div>
      <span className="text-[9px] font-black uppercase tracking-[0.2em] text-slate-200/90 drop-shadow">
        MOVE
      </span>
    </div>
  );
}

/**
 * Xbox / PlayStation diamond 4-button attack cluster + Protect & Dodge circular controls.
 * Mapping: Left (▢) = Move 0, Top (△) = Move 1, Bottom (✕) = Move 2, Right (◯) = Move 3.
 */
export function MobileDiamondGamepad({
  moves = [],
  onAttack,
  onProtect,
  onDodge,
  protectCooldownSec = 0,
  dodgeCooldownSec = 0,
  disabled = false,
}: {
  moves: GamepadMoveItem[];
  onAttack: (index: number) => void;
  onProtect?: () => void;
  onDodge?: () => void;
  protectCooldownSec?: number;
  dodgeCooldownSec?: number;
  disabled?: boolean;
}) {
  const slots = [
    { idx: 1, symbol: '△', pos: 'top-0 left-1/2 -translate-x-1/2' },
    { idx: 0, symbol: '▢', pos: 'left-0 top-1/2 -translate-y-1/2' },
    { idx: 3, symbol: '◯', pos: 'right-0 top-1/2 -translate-y-1/2' },
    { idx: 2, symbol: '✕', pos: 'bottom-0 left-1/2 -translate-x-1/2' },
  ];

  return (
    <div
      data-testid="mobile-diamond-gamepad"
      className="flex items-end gap-2 select-none touch-none"
    >
      {/* Side Circular Utility Buttons: PROTECT + DODGE */}
      <div className="flex items-center gap-1.5 pb-1">
        {onProtect && (
          <button
            type="button"
            disabled={disabled || protectCooldownSec > 0}
            onPointerDown={(e) => {
              e.stopPropagation();
              if (!disabled && protectCooldownSec <= 0) onProtect();
            }}
            className="w-14 h-14 rounded-full bg-slate-900/80 border-2 border-cyan-300/80 shadow-[0_0_18px_rgba(34,211,238,0.45)] flex flex-col items-center justify-center text-center p-1 active:scale-90 disabled:opacity-50 cursor-pointer"
          >
            <Shield className="w-4 h-4 text-cyan-200" />
            <span className="text-[8px] font-black uppercase text-white leading-tight mt-0.5">
              PROTECT
            </span>
            <span className="text-[7px] font-mono-num font-bold text-cyan-200 leading-none">
              {protectCooldownSec > 0 ? `${protectCooldownSec.toFixed(1)}s` : 'READY'}
            </span>
          </button>
        )}

        {onDodge && (
          <button
            type="button"
            disabled={disabled || dodgeCooldownSec > 0}
            onPointerDown={(e) => {
              e.stopPropagation();
              if (!disabled && dodgeCooldownSec <= 0) onDodge();
            }}
            className="w-12 h-12 rounded-full bg-slate-900/80 border border-white/35 shadow-lg flex flex-col items-center justify-center text-center p-1 active:scale-90 disabled:opacity-50 cursor-pointer"
          >
            <Wind className="w-3.5 h-3.5 text-slate-200" />
            <span className="text-[8px] font-black uppercase text-slate-100 leading-tight mt-0.5">
              {dodgeCooldownSec > 0 ? `${dodgeCooldownSec.toFixed(1)}s` : 'DODGE'}
            </span>
          </button>
        )}
      </div>

      {/* Classic Diamond 4-Button Attack Cluster */}
      <div className="relative w-[178px] h-[178px] shrink-0">
        {slots.map(({ idx, symbol, pos }) => {
          const mv = moves[idx];
          if (!mv) return null;
          const typeKey = String(mv.type || 'normal').toLowerCase();
          const colorCls = TYPE_BUTTON_STYLES[typeKey] || TYPE_BUTTON_STYLES.normal;
          const isCooling = (mv.cooldownSec || 0) > 0;
          const isDisabled = disabled || Boolean(mv.disabled) || isCooling;

          return (
            <button
              key={`${mv.id ?? mv.name}-${idx}`}
              type="button"
              data-testid={`gamepad-move-${idx}`}
              disabled={isDisabled}
              onPointerDown={(e) => {
                e.stopPropagation();
                if (!isDisabled) onAttack(idx);
              }}
              className={`absolute ${pos} w-[66px] h-[66px] rounded-full border-2 bg-gradient-to-br ${colorCls} flex flex-col items-center justify-center text-center px-1 active:scale-90 transition-transform disabled:opacity-55 cursor-pointer`}
            >
              <span className="text-xs font-black text-white leading-none drop-shadow">{symbol}</span>
              <span className="text-[8px] font-black uppercase text-white leading-tight line-clamp-1 w-full mt-0.5">
                {mv.name}
              </span>
              <span className="text-[7px] font-mono-num font-bold text-white/90 leading-none">
                {isCooling
                  ? `${(mv.cooldownSec || 0).toFixed(1)}s`
                  : mv.pp != null
                    ? `${mv.pp} PP`
                    : mv.power
                      ? `${mv.power}P`
                      : typeKey.toUpperCase()}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Thin bottom strip listing the 4 attacks explicitly for instant readability in landscape.
 */
export function MobileAttacksStatusStrip({ moves = [] }: { moves: GamepadMoveItem[] }) {
  const symbols = ['▢', '△', '✕', '◯'];
  const colors = ['text-orange-300', 'text-sky-300', 'text-emerald-300', 'text-indigo-300'];
  return (
    <div
      data-testid="mobile-attacks-status-strip"
      className="w-full shrink-0 bg-[#070c17]/95 border-t border-white/10 px-3 py-1 flex items-center justify-center gap-2 text-[10px] font-bold text-slate-300 overflow-x-auto no-scrollbar whitespace-nowrap"
    >
      <span className="text-slate-400 font-black uppercase tracking-wider shrink-0">
        CURRENT ATTACKS:
      </span>
      {moves.slice(0, 4).map((mv, idx) => (
        <span key={`${mv.name}-${idx}`} className="inline-flex items-center gap-1 shrink-0">
          <span className={`font-black ${colors[idx]}`}>{symbols[idx]}</span>
          <span className="text-white">{mv.name}</span>
          {mv.power ? <span className="text-slate-400">({mv.power}P)</span> : null}
          {idx < Math.min(3, moves.length - 1) && <span className="text-slate-600 ml-1">|</span>}
        </span>
      ))}
    </div>
  );
}
