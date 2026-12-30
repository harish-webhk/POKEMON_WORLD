import { useRef } from 'react';
import { ArrowLeft } from 'lucide-react';
import { useNavigationHistory } from '../hooks/useNavigationHistory.jsx';
import { playSound } from '../services/soundManager.js';

/**
 * Consistent global Back button used across all pages and nested views.
 * - Uses an explicit `onClick` handler when stepping back inside a local sub-view.
 * - Otherwise calls `NavigationHistoryContext.goBack(fallbackRoute, fallbackParam)`
 *   so internal navigation history & scroll state are preserved, falling back cleanly
 *   to `fallbackRoute` on direct URL access or browser refreshes.
 */
export default function BackButton({
  label = 'Back',
  ariaLabel = null,
  fallbackRoute = 'home',
  fallbackParam = null,
  onNavigate = null,
  onClick = null,
  className = '',
}) {
  const navHistory = useNavigationHistory();
  const lastPressAtRef = useRef(0);

  const handlePress = (e) => {
    const now = Date.now();
    if (now - lastPressAtRef.current < 160) return;
    lastPressAtRef.current = now;

    playSound('navigate', { forceGesture: true });
    if (typeof onClick === 'function') {
      onClick(e);
      return;
    }
    if (typeof navHistory?.goBack === 'function') {
      navHistory.goBack(fallbackRoute, fallbackParam);
      return;
    }
    if (typeof onNavigate === 'function') {
      onNavigate(fallbackRoute, fallbackParam);
    }
  };

  return (
    <button
      type="button"
      onClick={handlePress}
      aria-label={ariaLabel || (label === 'Back' ? 'Go back' : `Go back: ${label}`)}
      title="Go back"
      className={`inline-flex items-center gap-1.5 px-4 py-1.5 min-h-[44px] rounded-full bg-[#0d1422]/65 backdrop-blur-md border border-white/20 text-xs font-bold text-white/95 hover:text-white hover:bg-white/15 hover:border-cyan-300/45 hover:shadow-[0_0_20px_rgba(56,189,248,0.2)] active:scale-[0.98] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#20E6F0]/75 cursor-pointer group shrink-0 ${className}`}
    >
      <ArrowLeft className="w-3.5 h-3.5 text-[#20E6F0] transition-transform duration-150 group-hover:-translate-x-0.5 shrink-0" />
      <span>{label}</span>
    </button>
  );
}
