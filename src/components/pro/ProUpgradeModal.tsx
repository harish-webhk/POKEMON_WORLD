import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  ExternalLink,
  Lock,
  ShieldCheck,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import {
  PAYEE_NAME,
  PRO_PASS_PRICE_INR,
  QR_IMAGE_PATH,
  UPI_DEEP_LINK,
  UPI_ID,
  isValidUtrNumber,
  normalizeUtrNumber,
  useProPass,
} from '../../context/ProPassContext.tsx';
import { useAuth } from '../../hooks/useAuth.jsx';
import { playSound } from '../../services/soundManager.js';

const GENGAR_ART =
  'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/94.png';
const LUCARIO_ART =
  'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/448.png';

export default function ProUpgradeModal({
  onNavigate,
}: {
  onNavigate?: (route: string, param?: any) => void;
}) {
  const { activeTrainer, profile } = useAuth();
  const {
    isProUser,
    pendingRequest,
    devBypassEnabled,
    upgradeModalState,
    closeUpgradeModal,
    submitUpiVerification,
    unlockProPass,
    unlocking,
    submittingUtr,
  } = useProPass();

  const defaultHandle =
    profile?.username || activeTrainer?.username || activeTrainer?.displayName || '';

  const [step, setStep] = useState<'gate' | 'checkout' | 'submitted' | 'success'>(() =>
    isProUser ? 'success' : upgradeModalState.mode === 'checkout' ? 'checkout' : 'gate'
  );
  const [utrInput, setUtrInput] = useState('');
  const [trainerHandleInput, setTrainerHandleInput] = useState(defaultHandle);
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submittedRecord, setSubmittedRecord] = useState<any>(null);

  useEffect(() => {
    if (upgradeModalState.open) {
      if (isProUser) {
        setStep('success');
      } else if (upgradeModalState.mode === 'checkout') {
        setStep('checkout');
      } else {
        setStep('gate');
      }
      setFormError(null);
      setCopiedUpi(false);
      if (!trainerHandleInput && defaultHandle) {
        setTrainerHandleInput(defaultHandle);
      }
    }
  }, [upgradeModalState.open, upgradeModalState.mode, isProUser, defaultHandle]);

  if (!upgradeModalState.open) return null;

  const featureName = upgradeModalState.featureName || 'Pro Trainer Features';
  const cleanUtr = normalizeUtrNumber(utrInput);
  const utrReady = isValidUtrNumber(cleanUtr);

  const handleCopyUpi = async () => {
    playSound('click', { forceGesture: true });
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(UPI_ID);
      }
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 2200);
    } catch {
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 2200);
    }
  };

  const handleSubmitUtr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingUtr) return;
    setFormError(null);

    if (!utrReady) {
      setFormError('Please enter the exact 12-digit UPI UTR / Reference number.');
      return;
    }

    playSound('click', { forceGesture: true });
    const res = await submitUpiVerification({
      utrNumber: cleanUtr,
      trainerHandle: trainerHandleInput.trim() || defaultHandle,
    });

    if (!res.ok) {
      setFormError(res.error || 'Could not submit verification request. Please try again.');
      return;
    }

    setSubmittedRecord(res.request);
    setUtrInput('');
    setStep('submitted');
  };

  const handleDevBypassUnlock = async () => {
    if (!devBypassEnabled || unlocking) return;
    await unlockProPass({ paymentRef: 'DEV_QA_LOCALHOST' });
    setStep('success');
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-[#050912]/78 backdrop-blur-md overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Pro Trainer Pass UPI Checkout"
      data-testid="pro-upgrade-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submittingUtr && !unlocking) {
          closeUpgradeModal();
        }
      }}
    >
      <div className="relative w-full max-w-lg rounded-2xl bg-[#0d1422]/92 backdrop-blur-xl border border-amber-400/55 shadow-[0_24px_80px_rgba(0,0,0,0.78),0_0_40px_rgba(251,191,36,0.2)] overflow-hidden text-white my-auto">
        {/* Decorative peeking artwork header strip */}
        <div className="relative px-6 pt-5 pb-4 border-b border-white/10 bg-gradient-to-r from-purple-950/50 via-[#0d1422]/85 to-sky-950/50">
          <img
            src={GENGAR_ART}
            alt=""
            aria-hidden="true"
            className="pointer-events-none select-none absolute -left-3 -bottom-2 w-20 h-20 object-contain opacity-90 drop-shadow-[0_6px_14px_rgba(168,85,247,0.45)]"
          />
          <img
            src={LUCARIO_ART}
            alt=""
            aria-hidden="true"
            className="pointer-events-none select-none absolute -right-2 -bottom-2 w-20 h-20 object-contain opacity-95 drop-shadow-[0_6px_14px_rgba(56,189,248,0.45)]"
          />

          <button
            type="button"
            onClick={closeUpgradeModal}
            aria-label="Close upgrade modal"
            className="absolute top-3.5 right-3.5 w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 flex items-center justify-center text-slate-200 transition-colors cursor-pointer z-20"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="relative z-10 text-center px-12">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/15 border border-amber-400/50 text-[10px] font-black uppercase tracking-widest text-amber-300 mb-2">
              <Crown className="w-3.5 h-3.5" />
              <span>PRO TRAINER PASS • ₹{PRO_PASS_PRICE_INR} LIFETIME</span>
            </div>
            <h2 className="font-display text-lg sm:text-xl font-black tracking-tight text-white">
              {step === 'success'
                ? 'PRO PASS ACTIVATED!'
                : step === 'submitted'
                  ? 'UTR VERIFICATION SUBMITTED'
                  : step === 'checkout'
                    ? 'SCAN UPI QR & VERIFY UTR'
                    : 'UNLOCK PRO TRAINER PASS'}
            </h2>
          </div>
        </div>

        <div className="p-5 sm:p-6 space-y-4">
          {step === 'success' || isProUser ? (
            <div className="text-center space-y-4 py-2">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-500/20 border border-emerald-400/50 flex items-center justify-center shadow-[0_0_24px_rgba(16,185,129,0.35)]">
                <CheckCircle2 className="w-8 h-8 text-emerald-300" />
              </div>
              <div className="space-y-1">
                <p className="text-base font-black text-amber-300">
                  Welcome to the Pro Trainer Edition!
                </p>
                <p className="text-xs text-slate-300">
                  All 12+ modes, PokéDraft, PokéAuction, Trainer Profile, Community Hub, and Online Matches with Friends are now permanently unlocked.
                </p>
              </div>
              <button
                type="button"
                onClick={closeUpgradeModal}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 text-slate-950 font-black text-xs uppercase tracking-wider shadow-[0_0_20px_rgba(251,191,36,0.35)] cursor-pointer"
              >
                Continue Playing
              </button>
            </div>
          ) : step === 'submitted' ? (
            <div className="text-center space-y-4 py-1" data-testid="utr-submitted-confirmation">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-400/15 border border-amber-400/50 flex items-center justify-center shadow-[0_0_24px_rgba(251,191,36,0.3)]">
                <Clock className="w-7 h-7 text-amber-300" />
              </div>
              <div className="space-y-1">
                <p className="text-base font-black text-amber-300">
                  Payment Submitted for Verification!
                </p>
                <p className="text-xs text-slate-300">
                  Your 12-digit UPI UTR has been recorded. Once verified by {PAYEE_NAME}, your Pro Trainer Pass unlocks permanently across all devices.
                </p>
              </div>

              <div className="rounded-xl bg-[#070b14]/85 border border-white/12 p-3.5 text-left text-xs space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-400">UTR / Ref No.</span>
                  <span className="font-mono font-black text-amber-300">
                    {submittedRecord?.utrNumber || pendingRequest?.utrNumber}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Amount</span>
                  <span className="font-mono font-bold text-white">₹{PRO_PASS_PRICE_INR}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Payee UPI</span>
                  <span className="font-mono text-slate-200">{UPI_ID}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Status</span>
                  <span className="px-2 py-0.5 rounded bg-amber-400/20 border border-amber-400/40 text-[10px] font-black uppercase text-amber-300">
                    Pending Approval
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={closeUpgradeModal}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 text-slate-950 font-black text-xs uppercase tracking-wider cursor-pointer"
              >
                Done
              </button>
            </div>
          ) : step === 'gate' ? (
            <>
              <div className="rounded-xl bg-amber-500/10 border border-amber-400/35 px-4 py-3 flex items-start gap-3">
                <Lock className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                <div className="text-xs text-slate-200 leading-relaxed">
                  <span className="font-black text-amber-300">{featureName}</span> is included in the{' '}
                  <span className="font-bold text-white">Pro Trainer Pass</span>. Pay{' '}
                  <span className="font-black text-amber-300">₹{PRO_PASS_PRICE_INR} once</span> via UPI to unlock everything forever.
                </div>
              </div>

              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-200">
                {[
                  'Full PokéDraft & PokéAuction',
                  'Trainer Profile, Levels & Badges',
                  'Community Hub, Chat & Friends',
                  'Online Matches & 1v1 Seed Races',
                ].map((perk) => (
                  <li
                    key={perk}
                    className="flex items-center gap-2 rounded-lg bg-white/[0.04] border border-white/10 px-3 py-2"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>{perk}</span>
                  </li>
                ))}
              </ul>

              <div className="space-y-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    playSound('click', { forceGesture: true });
                    setStep('checkout');
                  }}
                  className="w-full py-3.5 rounded-xl bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 hover:brightness-110 text-slate-950 font-black text-xs sm:text-sm uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-[0_0_24px_rgba(251,191,36,0.4)] transition-all cursor-pointer"
                >
                  <Zap className="w-4 h-4 fill-slate-950" />
                  <span>UNLOCK PRO PASS — ₹{PRO_PASS_PRICE_INR}</span>
                </button>

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      closeUpgradeModal();
                      onNavigate?.('upgrade');
                    }}
                    className="py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-xs font-bold text-sky-200 transition-colors cursor-pointer"
                  >
                    Compare Editions
                  </button>
                  <button
                    type="button"
                    onClick={closeUpgradeModal}
                    className="py-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 text-xs font-semibold text-slate-300 transition-colors cursor-pointer"
                  >
                    Stay on Free
                  </button>
                </div>
              </div>
            </>
          ) : (
            <form onSubmit={handleSubmitUtr} className="space-y-4">
              {/* Step 1: Real UPI QR Preview & Actions */}
              <div className="flex flex-col sm:flex-row items-center gap-4 rounded-xl bg-[#070b14]/85 border border-white/15 p-3.5">
                <div className="shrink-0 rounded-xl bg-white p-2 shadow-lg">
                  <img
                    src={QR_IMAGE_PATH}
                    alt={`${PAYEE_NAME} UPI QR Code`}
                    data-testid="modal-upi-qr-image"
                    className="w-36 h-36 object-contain rounded-lg"
                  />
                </div>

                <div className="flex-1 w-full space-y-2.5 text-left">
                  <div>
                    <div className="text-[10px] font-black uppercase tracking-wider text-amber-300">
                      Step 1 • Pay ₹{PRO_PASS_PRICE_INR} via Any UPI App
                    </div>
                    <div className="text-sm font-black text-white mt-0.5">{PAYEE_NAME}</div>
                    <div className="text-[11px] font-mono text-sky-300 break-all">
                      UPI ID: {UPI_ID}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleCopyUpi}
                      data-testid="modal-copy-upi-btn"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-[11px] font-bold text-white transition-colors cursor-pointer"
                    >
                      {copiedUpi ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          <span className="text-emerald-300">Copied!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-amber-300" />
                          <span>Copy UPI ID</span>
                        </>
                      )}
                    </button>

                    <a
                      href={UPI_DEEP_LINK}
                      data-testid="modal-upi-deeplink-btn"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-[11px] font-bold text-emerald-200 transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Pay via UPI App</span>
                    </a>
                  </div>
                </div>
              </div>

              {/* Step 2: 12-Digit UTR + Optional Trainer Handle */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="pro-pass-utr-input"
                    className="text-[11px] font-black uppercase tracking-wider text-amber-300"
                  >
                    Step 2 • Enter 12-Digit UPI UTR / Ref No.
                  </label>
                  <span
                    className={`text-[10px] font-mono font-bold ${
                      utrReady ? 'text-emerald-400' : 'text-slate-400'
                    }`}
                  >
                    {cleanUtr.length} / 12 digits
                  </span>
                </div>

                <input
                  id="pro-pass-utr-input"
                  data-testid="upi-utr-input"
                  type="text"
                  inputMode="numeric"
                  maxLength={12}
                  value={cleanUtr}
                  onChange={(e) => {
                    setUtrInput(normalizeUtrNumber(e.target.value));
                    if (formError) setFormError(null);
                  }}
                  placeholder="e.g. 428910384721"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#070b14] border border-white/20 focus:border-amber-400/75 text-sm font-mono tracking-widest text-white placeholder:text-slate-500 focus:outline-none"
                />

                <input
                  type="text"
                  data-testid="upi-trainer-handle-input"
                  value={trainerHandleInput}
                  onChange={(e) => setTrainerHandleInput(e.target.value)}
                  placeholder="Optional Trainer Handle (e.g. @ash_ketchum)"
                  className="w-full px-3.5 py-2 rounded-xl bg-[#070b14] border border-white/15 focus:border-sky-400/60 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
                />

                {formError && (
                  <p role="alert" className="text-xs text-rose-300 font-medium">
                    {formError}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <button
                  type="submit"
                  disabled={submittingUtr}
                  data-testid="submit-utr-verification-btn"
                  className="w-full py-3.5 rounded-xl bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 hover:brightness-110 disabled:opacity-60 text-slate-950 font-black text-xs sm:text-sm uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-[0_0_24px_rgba(251,191,36,0.45)] transition-all cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>
                    {submittingUtr
                      ? 'SUBMITTING UTR...'
                      : `SUBMIT UTR FOR VERIFICATION — ₹${PRO_PASS_PRICE_INR}`}
                  </span>
                </button>

                {devBypassEnabled && (
                  <button
                    type="button"
                    disabled={unlocking}
                    onClick={handleDevBypassUnlock}
                    data-testid="dev-pro-bypass-btn"
                    className="w-full py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/45 text-[11px] font-black uppercase tracking-wider text-emerald-300 cursor-pointer"
                  >
                    [DEV QA] Localhost Instant Pro Unlock
                  </button>
                )}

                <div className="flex items-center justify-between text-[11px] text-slate-400 pt-0.5">
                  <span className="inline-flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                    Direct UPI to {PAYEE_NAME} • Verified Lifetime Pass
                  </span>
                  <button
                    type="button"
                    onClick={() => setStep('gate')}
                    className="text-slate-300 hover:text-white underline cursor-pointer"
                  >
                    Back
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
