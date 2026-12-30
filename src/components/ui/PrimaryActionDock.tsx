import React, { useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Loader2 } from 'lucide-react';
import { playSfx } from '../../lib/audioEngine.ts';

export type PrimaryActionVariant = 'amber' | 'emerald' | 'cyan' | 'violet' | 'crimson';

export interface CursorGlowButtonProps {
  label: string;
  disabledLabel?: string;
  loadingLabel?: string;
  sublabel?: string;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  disabled?: boolean;
  loading?: boolean;
  variant?: PrimaryActionVariant;
  icon?: React.ReactNode;
  trailingIcon?: React.ReactNode;
  testId?: string;
  ariaLabel?: string;
  title?: string;
  type?: 'button' | 'submit';
  className?: string;
}

export interface PrimaryActionDockProps extends CursorGlowButtonProps {
  secondaryActions?: React.ReactNode;
  statusText?: React.ReactNode;
  position?: 'fixed' | 'inline';
  dockTestId?: string;
  dockClassName?: string;
}

const VARIANT_CLASSES: Record<PrimaryActionVariant, string> = {
  amber: 'pl-cta-amber',
  emerald: 'pl-cta-emerald',
  cyan: 'pl-cta-cyan',
  violet: 'pl-cta-violet',
  crimson: 'pl-cta-crimson',
};

/**
 * Oversized rectangular primary action button with GPU-friendly pointer-tracking
 * cursor glow (`--glow-x`, `--glow-y`), crisp border bloom, high-contrast ready
 * states (>= 4.5:1), and explicit locked/disabled progress states.
 */
export function CursorGlowButton({
  label,
  disabledLabel,
  loadingLabel,
  sublabel,
  onClick,
  disabled = false,
  loading = false,
  variant = 'amber',
  icon = null,
  trailingIcon = null,
  testId,
  ariaLabel,
  title,
  type = 'button',
  className = '',
}: CursorGlowButtonProps) {
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const isLocked = Boolean(disabled || loading);

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      if (isLocked || !btnRef.current) return;
      const rect = btnRef.current.getBoundingClientRect();
      const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
      const y = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
      btnRef.current.style.setProperty('--glow-x', `${x.toFixed(1)}px`);
      btnRef.current.style.setProperty('--glow-y', `${y.toFixed(1)}px`);
      btnRef.current.style.setProperty('--glow-opacity', '1');
    },
    [isLocked]
  );

  const handlePointerLeave = useCallback(() => {
    if (!btnRef.current) return;
    btnRef.current.style.setProperty('--glow-opacity', '0');
  }, []);

  const handleClick = useCallback(
    (e: React.MouseEvent<HTMLButtonElement>) => {
      if (isLocked) return;
      try {
        playSfx('sfx-ui-select', { forceGesture: true });
      } catch {
        // Ignore audio errors in headless/SSR environments
      }
      onClick?.(e);
    },
    [isLocked, onClick]
  );

  const displayLabel = loading
    ? loadingLabel || label
    : disabled && disabledLabel
      ? disabledLabel
      : label;

  const variantClass = isLocked
    ? 'pl-cta-locked'
    : VARIANT_CLASSES[variant] || VARIANT_CLASSES.amber;

  return (
    <button
      ref={btnRef}
      type={type}
      data-testid={testId}
      data-cta-state={loading ? 'loading' : disabled ? 'locked' : 'ready'}
      aria-label={ariaLabel || displayLabel}
      aria-disabled={isLocked ? 'true' : undefined}
      disabled={isLocked}
      title={title}
      onClick={handleClick}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      onPointerCancel={handlePointerLeave}
      className={`pl-primary-cta ${variantClass} ${className}`.trim()}
    >
      <span aria-hidden="true" className="pl-primary-cta-glow" />
      <span aria-hidden="true" className="pl-primary-cta-border-bloom" />
      <span className="relative z-10 flex flex-col items-center justify-center leading-tight min-w-0 max-w-full">
        <span className="inline-flex items-center justify-center gap-2.5 max-w-full">
          {loading ? (
            <Loader2 className="w-4 h-4 sm:w-5 sm:h-5 animate-spin shrink-0" />
          ) : (
            icon && <span className="inline-flex items-center shrink-0">{icon}</span>
          )}
          <span className="truncate">{displayLabel}</span>
          {!loading && trailingIcon && (
            <span className="inline-flex items-center shrink-0 transition-transform duration-150 group-hover:translate-x-0.5">
              {trailingIcon}
            </span>
          )}
        </span>
        {sublabel && (
          <span className="text-[10px] sm:text-[11px] font-semibold tracking-normal normal-case opacity-85 truncate max-w-full mt-0.5">
            {sublabel}
          </span>
        )}
      </span>
    </button>
  );
}

/**
 * Unified bottom-anchored oversized rectangular CTA dock shared across
 * Pokémon Legends routes. Supports optional compact secondary actions
 * side-by-side without shrinking the primary CTA.
 */
export default function PrimaryActionDock({
  secondaryActions = null,
  statusText = null,
  position = 'fixed',
  dockTestId = 'primary-action-dock',
  dockClassName = '',
  ...buttonProps
}: PrimaryActionDockProps) {
  const isFixed = position === 'fixed';

  const dockContent = (
    <div
      data-testid={dockTestId}
      data-dock-position={position}
      role="region"
      aria-label="Primary action controls"
      className={`${
        isFixed ? 'pl-primary-action-dock' : 'pl-primary-action-dock-inline'
      } ${dockClassName}`.trim()}
    >
      <div className="pl-primary-action-dock-inner">
        {statusText && (
          <div className="w-full text-center text-[11px] font-semibold text-slate-200/95 tracking-wide px-2">
            {statusText}
          </div>
        )}
        <div className="w-full flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-center gap-2.5 sm:gap-3">
          {secondaryActions && (
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 shrink-0">
              {secondaryActions}
            </div>
          )}
          <CursorGlowButton {...buttonProps} />
        </div>
      </div>
    </div>
  );

  // Portal fixed bottom docks directly onto document.body in the browser so
  // parent `isolate`, `overflow-hidden`, `transform`, or sibling `backdrop-blur`
  // footers can NEVER trap or bury the primary CTA bar.
  if (isFixed && typeof document !== 'undefined' && document.body) {
    return createPortal(dockContent, document.body);
  }

  return dockContent;
}
