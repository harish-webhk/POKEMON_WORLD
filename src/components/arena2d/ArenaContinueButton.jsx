import { useRef } from 'react';
import { ArrowRight } from 'lucide-react';
import { playSound } from '../../services/soundManager.js';
import { CursorGlowButton } from '../ui/PrimaryActionDock.tsx';

/**
 * Prominent primary Arena 3D Continue button upgraded to the shared
 * cursor-glow rectangular CTA system.
 */
export default function ArenaContinueButton({
  label = 'Continue',
  ariaLabel = null,
  disabled = false,
  onClick = null,
  className = '',
  title = null,
}) {
  const lastPressAtRef = useRef(0);

  const handlePress = (e) => {
    if (disabled) return;
    const now = Date.now();
    if (now - lastPressAtRef.current < 160) return;
    lastPressAtRef.current = now;

    playSound('click', { forceGesture: true });
    onClick?.(e);
  };

  return (
    <CursorGlowButton
      variant="cyan"
      label={label}
      ariaLabel={ariaLabel || label}
      title={title || label}
      disabled={disabled}
      onClick={handlePress}
      trailingIcon={<ArrowRight className="w-4 h-4 shrink-0" />}
      className={`!min-w-0 ${className}`.trim()}
    />
  );
}
