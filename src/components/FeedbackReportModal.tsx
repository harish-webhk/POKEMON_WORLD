import React, { useEffect, useState } from 'react';
import { Bug, Loader2, Send, X } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../services/supabaseClient.js';
import { useProgression } from '../hooks/useProgression.jsx';
import { playSfx } from '../lib/audioEngine.ts';

export const OPEN_FEEDBACK_MODAL_EVENT = 'pda:open-feedback-modal';

export const FEEDBACK_CATEGORIES = [
  'Bug',
  'Balance',
  'Feature Idea',
  'Account/Data Request',
] as const;

export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number];

const FEEDBACK_COOLDOWN_MS = 60_000;
const FEEDBACK_LAST_SENT_KEY = 'pda_feedback_last_sent_ms_v1';

export function openFeedbackModal(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(OPEN_FEEDBACK_MODAL_EVENT));
}

export default function FeedbackReportModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { pushToast } = useProgression();
  const [category, setCategory] = useState<FeedbackCategory>('Bug');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [routePath, setRoutePath] = useState('/');

  useEffect(() => {
    if (open && typeof window !== 'undefined') {
      setRoutePath(window.location.pathname || '/');
      setErrorMsg(null);
    }
  }, [open]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const cleanDesc = description.trim();
    if (cleanDesc.length < 5) {
      setErrorMsg('Please share at least 5 characters so we can look into it.');
      return;
    }

    // Client-side 60s rate limit guard
    if (typeof window !== 'undefined') {
      const lastSent = Number(window.localStorage.getItem(FEEDBACK_LAST_SENT_KEY) || 0);
      const elapsed = Date.now() - lastSent;
      if (lastSent > 0 && elapsed < FEEDBACK_COOLDOWN_MS) {
        const waitSec = Math.ceil((FEEDBACK_COOLDOWN_MS - elapsed) / 1000);
        setErrorMsg(`Please wait ${waitSec}s before sending another report.`);
        return;
      }
    }

    setSubmitting(true);
    setErrorMsg(null);

    try {
      if (isSupabaseConfigured() && supabase) {
        const { error } = await supabase.rpc('submit_feedback_rpc', {
          p_category: category,
          p_route_path: routePath,
          p_description: cleanDesc,
        });
        if (error) {
          const msg = String(error.message || '').toLowerCase();
          const missingRpc =
            error.code === 'PGRST202' ||
            error.code === '42883' ||
            msg.includes('could not find the function') ||
            msg.includes('does not exist');
          if (!missingRpc) {
            throw new Error(error.message || 'Unable to submit feedback right now.');
          }
        }
      }

      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(FEEDBACK_LAST_SENT_KEY, String(Date.now()));
        } catch {
          // Ignore quota error
        }
      }

      playSfx('sfx-reward-coins', { forceGesture: true, volumeScale: 0.65 });
      pushToast?.({
        kind: 'reward',
        title: 'Feedback Sent — Thank You!',
        subtitle: `${category} logged for ${routePath}. We appreciate your help improving Pokémon Legends!`,
      });
      setDescription('');
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not send feedback right now. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Report Bug or Share Feedback"
      data-testid="feedback-report-modal"
      onClick={() => !submitting && onClose()}
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl bg-slate-900/95 border border-cyan-400/40 ring-1 ring-inset ring-white/10 p-5 sm:p-6 shadow-[0_24px_64px_rgba(0,0,0,0.75)] space-y-4 text-slate-100"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-cyan-500/15 border border-cyan-400/40 flex items-center justify-center">
              <Bug className="w-4 h-4 text-cyan-300" />
            </div>
            <div>
              <h2 className="font-display text-base font-black uppercase tracking-wide text-white">
                Report Bug / Feedback
              </h2>
              <p className="text-[11px] text-slate-400">
                Help improve Pokémon Legends — no personal trackers attached.
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close feedback modal"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Category Pills */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
            Category
          </div>
          <div className="flex flex-wrap gap-2">
            {FEEDBACK_CATEGORIES.map((cat) => {
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  data-testid={`feedback-cat-${cat.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                  onClick={() => setCategory(cat)}
                  className={`px-3 py-1.5 rounded-full border text-xs font-bold transition-colors cursor-pointer ${
                    active
                      ? 'bg-cyan-400/20 border-cyan-300 text-cyan-100 shadow-[0_0_12px_rgba(34,211,238,0.22)]'
                      : 'bg-slate-950/75 border-white/15 text-slate-300 hover:border-white/35'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>

        {/* Auto-Captured Route */}
        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-[11px]">
          <span className="text-slate-400 font-semibold">Current Page (Auto-Captured)</span>
          <code data-testid="feedback-route-path" className="text-cyan-200 font-mono-num font-bold truncate max-w-[60%]">
            {routePath}
          </code>
        </div>

        {/* Description */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="feedback-description-input"
              className="text-[11px] font-bold uppercase tracking-wider text-slate-300"
            >
              Details
            </label>
            <span className="font-mono-num text-[10px] text-slate-400">
              {description.length}/1500
            </span>
          </div>
          <textarea
            id="feedback-description-input"
            data-testid="feedback-description-input"
            rows={4}
            maxLength={1500}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What happened, what did you expect, or what feature would make this mode awesome?"
            className="w-full rounded-xl bg-slate-950/85 border border-white/15 focus:border-cyan-400/60 p-3 text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none resize-none"
          />
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl bg-rose-500/15 border border-rose-400/45 px-3 py-2 text-xs text-rose-200"
          >
            {errorMsg}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 min-h-[42px] rounded-xl bg-slate-800 border border-white/10 text-xs font-bold text-slate-200 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting || description.trim().length < 5}
            data-testid="feedback-submit-btn"
            className="inline-flex items-center gap-1.5 px-5 py-2 min-h-[42px] rounded-xl bg-gradient-to-r from-cyan-400 via-sky-300 to-amber-300 hover:brightness-110 disabled:opacity-45 text-slate-950 font-display text-xs font-black uppercase tracking-wider shadow-[0_0_20px_rgba(34,211,238,0.3)] cursor-pointer"
          >
            {submitting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
            <span>{submitting ? 'Sending...' : 'Send Report'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
