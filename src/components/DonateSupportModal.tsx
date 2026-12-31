import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Coffee,
  Copy,
  CreditCard,
  ExternalLink,
  Globe2,
  Heart,
  IndianRupee,
  QrCode,
  Sparkles,
  X,
} from 'lucide-react';
import {
  buildUpiDeepLink,
  getDonationConfig,
  hasAnyDonationMethod,
  hasIndiaDonationMethods,
  hasInternationalDonationMethods,
} from '../config/donations.js';
import { playSfx } from '../lib/audioEngine.ts';

export const DONATE_MODAL_OPEN_EVENT = 'pda:open-donate-modal';

export function openDonateSupportModal() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(DONATE_MODAL_OPEN_EVENT));
  }
}

export default function DonateSupportModal({
  open,
  onClose,
  onNavigate,
}: {
  open: boolean;
  onClose: () => void;
  onNavigate?: (route: string) => void;
}) {
  const cfg = useMemo(() => getDonationConfig(), []);
  const indiaAvailable = hasIndiaDonationMethods(cfg);
  const intlAvailable = hasInternationalDonationMethods(cfg);
  const anyAvailable = hasAnyDonationMethod(cfg);

  const [regionTab, setRegionTab] = useState<'india' | 'international'>(() =>
    indiaAvailable ? 'india' : 'international'
  );
  const [selectedInr, setSelectedInr] = useState<number>(50);
  const [copiedToast, setCopiedToast] = useState(false);
  const [qrFailed, setQrFailed] = useState(false);

  // Body scroll lock & Escape handler (always restored on unmount/close)
  useEffect(() => {
    if (!open || typeof document === 'undefined') return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const upiDeepLink = buildUpiDeepLink({
    upiId: cfg.upiId,
    payeeName: cfg.payeeName,
    amountInr: selectedInr,
  });

  const handleCopyUpi = async () => {
    if (!cfg.upiId) return;
    playSfx('sfx-ui-select', { forceGesture: true });
    try {
      await navigator.clipboard.writeText(cfg.upiId);
    } catch {
      // Fallback textarea copy
      try {
        const ta = document.createElement('textarea');
        ta.value = cfg.upiId;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        // Ignore clipboard unavailability
      }
    }
    setCopiedToast(true);
    window.setTimeout(() => setCopiedToast(false), 2200);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Support PokéDropIn"
      data-testid="donate-support-modal"
      onClick={onClose}
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-md p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md max-h-[85dvh] overflow-y-auto overscroll-contain rounded-t-3xl sm:rounded-2xl bg-[#0b1222]/98 border border-amber-400/40 ring-1 ring-inset ring-white/10 shadow-[0_24px_64px_rgba(0,0,0,0.85)] p-4 sm:p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] space-y-4 text-slate-100"
      >
        {/* Mobile Sheet Grabber */}
        <div className="sm:hidden flex justify-center -mt-1 mb-1">
          <span className="w-10 h-1 rounded-full bg-white/20" aria-hidden="true" />
        </div>

        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/45 text-[10px] font-black uppercase tracking-wider text-amber-200">
              <Heart className="w-3 h-3 fill-amber-300 text-amber-300" />
              100% Free • Voluntary Support
            </div>
            <h2 className="font-display text-lg sm:text-xl font-black text-white leading-tight">
              Support PokéDropIn
            </h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              Every game mode is free forever. Tips help cover Supabase, servers &amp; indie dev time.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close support modal"
            className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-slate-900/90 border border-white/15 text-slate-300 hover:text-white hover:border-amber-400/50 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Region Tabs: India (INR) | International (USD) */}
        <div
          role="tablist"
          aria-label="Support payment regions"
          className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-950/80 border border-white/10"
        >
          <button
            type="button"
            role="tab"
            aria-selected={regionTab === 'india'}
            onClick={() => {
              playSfx('sfx-ui-select', { forceGesture: true });
              setRegionTab('india');
            }}
            className={`min-h-[40px] rounded-lg px-2.5 py-1.5 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              regionTab === 'india'
                ? 'bg-gradient-to-r from-amber-400 to-emerald-400 text-slate-950 shadow-[0_0_16px_rgba(251,191,36,0.3)]'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <IndianRupee className="w-3.5 h-3.5 shrink-0" />
            <span>India (UPI / INR)</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={regionTab === 'international'}
            onClick={() => {
              playSfx('sfx-ui-select', { forceGesture: true });
              setRegionTab('international');
            }}
            className={`min-h-[40px] rounded-lg px-2.5 py-1.5 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              regionTab === 'international'
                ? 'bg-gradient-to-r from-cyan-400 to-amber-300 text-slate-950 shadow-[0_0_16px_rgba(34,211,238,0.3)]'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Globe2 className="w-3.5 h-3.5 shrink-0" />
            <span>International (USD)</span>
          </button>
        </div>

        {/* Copied Toast */}
        {copiedToast && (
          <div
            role="status"
            data-testid="upi-copied-toast"
            className="rounded-xl bg-emerald-500/20 border border-emerald-400/50 px-3 py-2 text-xs font-bold text-emerald-200 flex items-center gap-2"
          >
            <Check className="w-4 h-4 shrink-0" />
            <span>UPI ID copied!</span>
          </div>
        )}

        {!anyAvailable ? (
          <div className="rounded-2xl bg-slate-900/75 border border-white/10 p-5 text-center space-y-2">
            <Sparkles className="w-6 h-6 text-amber-300 mx-auto" />
            <p className="text-sm font-bold text-white">
              Support options coming soon — check back shortly
            </p>
            <p className="text-xs text-slate-400">
              Thanks for playing PokéDropIn and sharing it with friends!
            </p>
          </div>
        ) : regionTab === 'india' ? (
          indiaAvailable ? (
            <div className="space-y-3">
              {/* Quick INR Amount Chips */}
              <div className="grid grid-cols-4 gap-1.5">
                {[20, 50, 100, 150].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => {
                      playSfx('sfx-ui-select', { forceGesture: true });
                      setSelectedInr(amt);
                    }}
                    className={`min-h-[38px] rounded-xl font-mono-num text-xs font-black border transition-all cursor-pointer ${
                      selectedInr === amt
                        ? 'bg-amber-400/20 border-amber-300 text-amber-200 shadow-[0_0_12px_rgba(251,191,36,0.22)]'
                        : 'bg-slate-900/75 border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    ₹{amt}
                  </button>
                ))}
              </div>

              {/* Direct UPI Card + Copy + Deep Link + Optional QR */}
              {cfg.upiId && (
                <div className="rounded-2xl bg-slate-900/80 border border-emerald-400/35 p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[10px] font-black uppercase tracking-wider text-emerald-300">
                        Direct UPI (GPay / PhonePe / Paytm)
                      </div>
                      <div className="font-mono-num text-xs sm:text-sm font-bold text-white truncate mt-0.5">
                        {cfg.upiId}
                      </div>
                    </div>
                    <button
                      type="button"
                      data-testid="copy-upi-id-btn"
                      onClick={handleCopyUpi}
                      className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-xs font-bold text-emerald-200 shrink-0 cursor-pointer"
                    >
                      {copiedToast ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedToast ? 'Copied' : 'Copy UPI'}</span>
                    </button>
                  </div>

                  {cfg.gpayQrSrc && !qrFailed && (
                    <div className="flex items-center justify-center rounded-xl bg-white p-2.5 w-40 mx-auto">
                      <img
                        src={cfg.gpayQrSrc}
                        alt="UPI QR Code"
                        onError={() => setQrFailed(true)}
                        className="w-36 h-36 object-contain rounded-lg"
                      />
                    </div>
                  )}

                  {upiDeepLink && (
                    <a
                      href={upiDeepLink}
                      className="w-full min-h-[42px] rounded-xl bg-gradient-to-r from-emerald-400 via-teal-300 to-cyan-300 hover:brightness-110 text-slate-950 font-display text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-[0_0_18px_rgba(52,211,153,0.3)]"
                    >
                      <QrCode className="w-4 h-4" />
                      <span>Pay ₹{selectedInr} via UPI App</span>
                    </a>
                  )}
                </div>
              )}

              {/* Razorpay External Link or Full /donate Razorpay Checkout */}
              {cfg.razorpayUrl ? (
                <a
                  href={cfg.razorpayUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[42px] rounded-xl bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/55 text-amber-100 font-display text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2"
                >
                  <CreditCard className="w-4 h-4 text-amber-300" />
                  <span>Open Razorpay Support Page</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              ) : cfg.razorpayCheckoutReady && onNavigate ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onNavigate('donate');
                  }}
                  className="w-full min-h-[42px] rounded-xl bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/55 text-amber-100 font-display text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <CreditCard className="w-4 h-4 text-amber-300" />
                  <span>Open Full Razorpay Checkout (/donate)</span>
                </button>
              ) : null}
            </div>
          ) : (
            <div className="rounded-2xl bg-slate-900/75 border border-white/10 p-4 text-center text-xs text-slate-300">
              India UPI / Razorpay options coming soon — check back shortly!
            </div>
          )
        ) : intlAvailable ? (
          <div className="space-y-2.5">
            {cfg.kofiUrl && (
              <a
                href={cfg.kofiUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-cyan-400 via-sky-300 to-amber-300 hover:brightness-110 text-slate-950 font-display text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(34,211,238,0.3)]"
              >
                <Coffee className="w-4 h-4" />
                <span>Support on Ko-fi (USD / Card / PayPal)</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
            {cfg.itchUrl && (
              <a
                href={cfg.itchUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[44px] rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/50 text-rose-100 font-display text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2"
              >
                <Heart className="w-4 h-4 text-rose-300" />
                <span>Tip on itch.io</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        ) : (
          <div className="rounded-2xl bg-slate-900/75 border border-white/10 p-4 text-center space-y-1.5">
            <Globe2 className="w-5 h-5 text-cyan-300 mx-auto" />
            <p className="text-xs font-bold text-white">
              International USD / Ko-fi support coming soon — check back shortly!
            </p>
            <p className="text-[11px] text-slate-400">
              In India? Switch to the India (UPI / INR) tab above.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
