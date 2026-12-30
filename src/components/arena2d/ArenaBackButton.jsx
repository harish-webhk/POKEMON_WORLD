import BackButton from '../BackButton.jsx';

/**
 * Shared Arena 3D Back button matching the futuristic esports design system.
 * Delegates context-aware step-back navigation cleanly while maintaining a
 * distinct secondary visual hierarchy from Continue and Arena Home.
 */
export default function ArenaBackButton({
  label = 'Back',
  ariaLabel = null,
  fallbackRoute = 'arena-3d',
  fallbackParam = null,
  onClick = null,
  onNavigate = null,
  className = '',
}) {
  return (
    <BackButton
      label={label}
      ariaLabel={ariaLabel || (label === 'Back' ? 'Go back to previous Arena 3D screen' : `Go back: ${label}`)}
      fallbackRoute={fallbackRoute}
      fallbackParam={fallbackParam}
      onClick={onClick}
      onNavigate={onNavigate}
      className={`px-4 py-2.5 text-xs font-bold rounded-xl ${className}`}
    />
  );
}
