import { useState } from 'react';
import { HelpCircle } from 'lucide-react';
import { playSound } from '../../services/soundManager.js';
import GameTutorialModal from './GameTutorialModal.jsx';

export default function HowItWorksButton({
  modeId,
  label = 'How It Works',
  size = 'sm',
  className = '',
  onNavigate = null,
  onStartPlaying = null,
}) {
  const [open, setOpen] = useState(false);

  const sizeClasses =
    size === 'md'
      ? 'px-3.5 py-2 text-xs rounded-xl'
      : 'px-3 py-1.5 text-[11px] rounded-xl';

  return (
    <>
      <button
        type="button"
        data-testid={`how-it-works-btn-${modeId}`}
        onClick={() => {
          playSound('ui.modal.open', { forceGesture: true });
          setOpen(true);
        }}
        className={`inline-flex items-center gap-1.5 border border-cyan-400/55 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 hover:text-white font-black uppercase tracking-wider shadow-[0_0_16px_rgba(34,211,238,0.16)] transition-all cursor-pointer shrink-0 ${sizeClasses} ${className}`}
      >
        <HelpCircle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
        <span>{label}</span>
      </button>

      <GameTutorialModal
        open={open}
        modeId={modeId}
        onClose={() => setOpen(false)}
        onStartPlaying={(route) => {
          if (typeof onStartPlaying === 'function') {
            onStartPlaying(route);
          } else if (typeof onNavigate === 'function' && route) {
            onNavigate(route);
          }
        }}
      />
    </>
  );
}
