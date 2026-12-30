import React, { useState } from 'react';
import { AlertTriangle, Ban, CheckCircle2, LogOut, Mail, ShieldAlert } from 'lucide-react';
import { useAuth } from '../hooks/useAuth.jsx';
import {
  acknowledgeModerationNotice,
  formatModerationExpiry,
  isProfileCurrentlyBanned,
} from '../lib/moderationService.ts';
import { playSfx } from '../lib/audioEngine.ts';

const SUPPORT_EMAIL = 'support@pokemonlegends.app';

/**
 * Enforces active account suspensions/bans (full-screen lock) and displays
 * official admin warning notices that must be acknowledged by the trainer.
 */
export default function ModerationEnforcementOverlay() {
  const { user, profile, isRegistered, signOut, refreshProfile } = useAuth();
  const [acking, setAcking] = useState(false);
  const [dismissedLocalNotice, setDismissedLocalNotice] = useState<string | null>(null);

  if (!isRegistered || !user || !profile || profile.is_admin) {
    return null;
  }

  // 1. Active Suspension / Permanent Ban Screen
  if (isProfileCurrentlyBanned(profile)) {
    const isPermanent = Boolean(profile.is_banned);
    const expiryLabel = isPermanent
      ? 'Permanent Suspension'
      : `Suspended until ${formatModerationExpiry(profile.banned_until)}`;

    return (
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label="Account Suspended"
        data-testid="account-suspended-overlay"
        className="fixed inset-0 z-[90] bg-[#060a14]/96 backdrop-blur-xl flex items-center justify-center p-4 text-slate-100"
      >
        <div className="w-full max-w-lg rounded-2xl bg-slate-900/95 border border-rose-500/50 ring-1 ring-inset ring-white/10 p-6 sm:p-8 text-center shadow-[0_24px_70px_rgba(0,0,0,0.85)] space-y-5">
          <div className="w-14 h-14 rounded-2xl bg-rose-500/15 border border-rose-400/50 flex items-center justify-center mx-auto">
            <Ban className="w-7 h-7 text-rose-400" />
          </div>

          <div className="space-y-1.5">
            <span className="inline-block px-3 py-1 rounded-full bg-rose-500/20 border border-rose-400/45 text-[10px] font-black uppercase tracking-widest text-rose-200">
              {expiryLabel}
            </span>
            <h1 className="font-display text-2xl font-black uppercase tracking-wide text-white">
              Account Suspended
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              {profile.ban_reason ||
                'Your Trainer account has been suspended for violating the Pokémon Legends Community Guidelines.'}
            </p>
          </div>

          <div className="rounded-xl bg-slate-950/80 border border-white/10 p-3.5 text-xs text-slate-300 space-y-1">
            <div>
              Believe this was a mistake? You can appeal by emailing our moderation team:
            </div>
            <a
              href={`mailto:${SUPPORT_EMAIL}?subject=Moderation%20Appeal`}
              className="inline-flex items-center gap-1.5 text-cyan-300 hover:text-amber-300 font-bold underline underline-offset-2"
            >
              <Mail className="w-3.5 h-3.5" />
              {SUPPORT_EMAIL}
            </a>
          </div>

          <div className="pt-1 flex justify-center">
            <button
              type="button"
              onClick={() => signOut?.()}
              className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/15 text-xs font-black uppercase tracking-wider text-white cursor-pointer"
            >
              <LogOut className="w-4 h-4 text-rose-300" />
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 2. Unacknowledged Official Warning Modal
  const noticeText = String(profile.moderation_notice || '').trim();
  if (!noticeText || dismissedLocalNotice === noticeText) {
    return null;
  }

  const warningCount = Math.max(1, Number(profile.warning_count || 1));

  const handleAcknowledge = async () => {
    if (acking) return;
    setAcking(true);
    playSfx('sfx-ui-select', { forceGesture: true });
    try {
      await acknowledgeModerationNotice();
      setDismissedLocalNotice(noticeText);
      await refreshProfile?.();
    } catch {
      setDismissedLocalNotice(noticeText);
    } finally {
      setAcking(false);
    }
  };

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label="Community Guidelines Warning"
      data-testid="moderation-warning-modal"
      className="fixed inset-0 z-[75] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4 text-slate-100"
    >
      <div className="w-full max-w-md rounded-2xl bg-slate-900/95 border border-amber-400/55 ring-1 ring-inset ring-white/10 p-6 shadow-[0_24px_64px_rgba(0,0,0,0.8)] space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-amber-500/20 border border-amber-400/50 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-6 h-6 text-amber-300" />
          </div>
          <div>
            <span className="text-[10px] font-black uppercase tracking-widest text-amber-300">
              Moderation Notice • Strike #{warningCount}
            </span>
            <h2 className="font-display text-lg font-black uppercase tracking-wide text-white leading-tight">
              Community Guidelines Warning
            </h2>
          </div>
        </div>

        <div className="rounded-xl bg-slate-950/80 border border-amber-400/30 p-3.5 text-xs sm:text-sm text-slate-200 leading-relaxed flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
          <span>{noticeText}</span>
        </div>

        <p className="text-[11px] text-slate-400 leading-relaxed">
          Please keep Pokémon Legends fair and respectful. Repeated violations may lead to a Friends Chat mute or account suspension.
        </p>

        <button
          type="button"
          data-testid="acknowledge-warning-btn"
          disabled={acking}
          onClick={handleAcknowledge}
          className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-amber-400 via-yellow-400 to-cyan-300 hover:brightness-110 text-slate-950 font-display text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
        >
          <CheckCircle2 className="w-4 h-4" />
          <span>{acking ? 'Acknowledging...' : 'I Understand & Acknowledge'}</span>
        </button>
      </div>
    </div>
  );
}
