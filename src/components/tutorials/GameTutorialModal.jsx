import { useEffect, useState } from 'react';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Play,
  RotateCcw,
  SkipForward,
  X,
} from 'lucide-react';
import { getGameTutorialById } from '../../data/gameTutorials/index.js';
import { playSound } from '../../services/soundManager.js';
import TutorialProgress from './TutorialProgress.jsx';
import TutorialStep from './TutorialStep.jsx';

const COMPLETED_TUTORIALS_KEY = 'pda_tutorials_completed_v1';

export function markTutorialCompleted(modeId) {
  if (typeof window === 'undefined' || !modeId) return;
  try {
    const raw = window.localStorage.getItem(COMPLETED_TUTORIALS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    parsed[modeId] = new Date().toISOString();
    window.localStorage.setItem(COMPLETED_TUTORIALS_KEY, JSON.stringify(parsed));
  } catch {
    // Ignore storage issues
  }
}

export default function GameTutorialModal({
  open = false,
  modeId,
  onClose,
  onStartPlaying = null,
}) {
  const tutorial = getGameTutorialById(modeId);
  const [stepIdx, setStepIdx] = useState(0);

  useEffect(() => {
    if (open) setStepIdx(0);
  }, [open, modeId]);

  useEffect(() => {
    if (!open || !tutorial) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
      if (e.key === 'ArrowRight') {
        setStepIdx((prev) => Math.min(tutorial.steps.length - 1, prev + 1));
      }
      if (e.key === 'ArrowLeft') {
        setStepIdx((prev) => Math.max(0, prev - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, tutorial, onClose]);

  if (!open || !tutorial) return null;

  const totalSteps = tutorial.steps.length;
  const isFirst = stepIdx === 0;
  const isLast = stepIdx === totalSteps - 1;

  const handleFinish = () => {
    markTutorialCompleted(tutorial.id);
    if (typeof onStartPlaying === 'function') {
      onStartPlaying(tutorial.route);
    }
    onClose?.();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${tutorial.title} — How It Works`}
      data-testid={`tutorial-modal-${tutorial.id}`}
      className="fixed inset-0 z-[70] bg-black/82 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
    >
      <div className="w-full max-w-3xl rounded-3xl border border-cyan-400/50 bg-[#080F1E]/98 shadow-[0_28px_90px_rgba(0,0,0,0.88),0_0_40px_rgba(34,211,238,0.16)] overflow-hidden my-auto">
        {/* Top Modal Header */}
        <div className="px-5 py-4 border-b border-slate-800 bg-gradient-to-r from-[#0C1D35] via-[#0F182E] to-[#1D1433] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-400 to-amber-400 text-slate-950 flex items-center justify-center shrink-0 shadow">
              <BookOpen className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <div className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-300">
                HOW IT WORKS · VISUAL GUIDE
              </div>
              <h2 className="font-display text-lg sm:text-xl font-black text-white truncate">
                {tutorial.title}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setStepIdx(0)}
              title="Replay Tutorial from Step 1"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-bold text-slate-300 hover:text-white cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Replay</span>
            </button>
            <button
              type="button"
              onClick={handleFinish}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-bold text-slate-300 hover:text-white cursor-pointer"
            >
              <SkipForward className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Skip</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close How It Works Tutorial"
              className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 max-h-[76vh] overflow-y-auto space-y-4">
          <TutorialProgress
            steps={tutorial.steps}
            currentStep={stepIdx}
            onSelectStep={setStepIdx}
          />

          <TutorialStep
            tutorial={tutorial}
            step={tutorial.steps[stepIdx]}
            stepIndex={stepIdx}
          />
        </div>

        {/* Bottom Navigation Footer */}
        <div className="px-5 py-3.5 border-t border-slate-800 bg-[#070D19] flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            disabled={isFirst}
            onClick={() => {
              playSound('ui.tab.switch', { forceGesture: true });
              setStepIdx((i) => Math.max(0, i - 1));
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 disabled:opacity-35 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
            Previous
          </button>

          <div className="flex items-center gap-2">
            {!isLast ? (
              <button
                type="button"
                data-testid="tutorial-next-btn"
                onClick={() => {
                  playSound('ui.tab.switch', { forceGesture: true });
                  setStepIdx((i) => Math.min(totalSteps - 1, i + 1));
                }}
                className="inline-flex items-center gap-1.5 px-6 py-2.5 rounded-xl bg-gradient-to-r from-cyan-400 to-sky-400 hover:brightness-110 text-slate-950 text-xs font-black uppercase tracking-wider cursor-pointer"
              >
                Next Step
                <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                data-testid="tutorial-start-playing-btn"
                onClick={() => {
                  playSound('ui.confirm', { forceGesture: true });
                  handleFinish();
                }}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 via-orange-400 to-rose-500 hover:brightness-110 text-slate-950 font-display text-xs font-black uppercase tracking-wider shadow-[0_0_24px_rgba(251,146,60,0.4)] cursor-pointer"
              >
                <Play className="w-4 h-4" fill="currentColor" />
                START PLAYING
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
