import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Heart,
  Loader2,
  Lock,
  MessageSquare,
  QrCode,
  Settings,
  Sparkles,
  Star,
  User,
  Users,
  X,
} from 'lucide-react';
import BackButton from '../components/BackButton.jsx';
import DonationThankYou from '../components/DonationThankYou.tsx';
import SupportGoalWidget from '../components/SupportGoalWidget.tsx';
import { useAuth } from '../hooks/useAuth.jsx';
import { useProgression } from '../hooks/useProgression.jsx';
import {
  PAYEE_NAME,
  QR_IMAGE_PATH,
  UPI_ID,
  useProPass,
} from '../context/ProPassContext.tsx';
import {
  MIN_DONATION_INR,
  type VerifiedDonation,
  startDonationCheckout,
  verifyDonationByPaymentId,
} from '../lib/razorpay.ts';
import { playWonderCelebrateSfx } from '../lib/audioEngine.ts';
import { playSound } from '../services/soundManager.js';

const GENGAR_ART =
  'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/94.png';
const LUCARIO_ART =
  'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/448.png';

export const DONATION_PRESETS = [
  { amount: 20, popular: false },
  { amount: 30, popular: false },
  { amount: 40, popular: false },
  { amount: 50, popular: true },
  { amount: 100, popular: false },
  { amount: 150, popular: false },
];

const FREE_FOREVER_FEATURES = [
  'All 12+ Game Modes',
  'PokéDraft & PokéAuction',
  'Trainer Profile & Levels',
  'Friends Hub & Direct Challenges',
  'Online Matches with Friends',
  'Arena 3D & Gauntlet',
];

function buildDonationUpiDeepLink(amountInr: number): string {
  const safeAmt = Number.isInteger(amountInr) && amountInr >= MIN_DONATION_INR ? amountInr : 50;
  return `upi://pay?pa=${encodeURIComponent(UPI_ID)}&pn=${encodeURIComponent(
    PAYEE_NAME
  )}&am=${safeAmt}&cu=INR&tn=${encodeURIComponent('PokeLegends Voluntary Support Donation')}`;
}

function formatSupporterLabel(tier: string | null | undefined): string | null {
  if (tier === 'founder') return '★ Founder Supporter';
  if (tier === 'patron') return '★ Patron Supporter';
  if (tier === 'supporter') return '♥ Community Supporter';
  return null;
}

export default function DonatePage({
  onNavigate,
  initialVerifiedDonation = null,
}: {
  onNavigate?: (route: string, param?: any) => void;
  initialVerifiedDonation?: VerifiedDonation | null;
}) {
  const { user, activeTrainer, profile } = useAuth();
  const { progression } = useProgression();
  const { supporterTier, totalDonatedInr, refreshProStatus } = useProPass();

  const [selectedAmount, setSelectedAmount] = useState<number>(50);
  const [customInput, setCustomInput] = useState<string>('50');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [celebrationToast, setCelebrationToast] = useState<string | null>(null);
  const [goalRefreshKey, setGoalRefreshKey] = useState(0);
  const [liveGoalOverride, setLiveGoalOverride] = useState<{
    totalInr: number | null;
    donorCount: number | null;
  }>({ totalInr: null, donorCount: null });
  const [upiModalOpen, setUpiModalOpen] = useState(false);
  const [copiedUpi, setCopiedUpi] = useState(false);

  // Strictly verified server-confirmed donation state (anti-spoofing guard)
  const [verifiedDonation, setVerifiedDonation] = useState<VerifiedDonation | null>(() => {
    if (
      initialVerifiedDonation &&
      initialVerifiedDonation.verified === true &&
      initialVerifiedDonation.status === 'paid' &&
      Boolean(initialVerifiedDonation.razorpay_payment_id)
    ) {
      return initialVerifiedDonation;
    }
    return null;
  });
  const [verifyingThanks, setVerifyingThanks] = useState(false);

  // Strict server-side verification guard for /donate?thanks=true&payment_id=...
  useEffect(() => {
    if (verifiedDonation || typeof window === 'undefined') return;

    const params = new URLSearchParams(window.location.search || '');
    const wantsThanks = params.get('thanks') === 'true';
    const paymentId = (params.get('payment_id') || '').trim();

    if (!wantsThanks) return;

    const clearToDonateUrl = () => {
      if (window.history?.replaceState) {
        window.history.replaceState({}, '', '/donate');
      }
    };

    // Never show Thank You without a valid payment_id
    if (!paymentId) {
      clearToDonateUrl();
      return;
    }

    // Instant render ONLY if verifiedDonation was just passed via verified Razorpay callback state
    const navStateDonation = window.history?.state?.verifiedDonation;
    if (
      navStateDonation &&
      navStateDonation.verified === true &&
      navStateDonation.status === 'paid' &&
      navStateDonation.razorpay_payment_id === paymentId
    ) {
      setVerifiedDonation(navStateDonation);
      return;
    }

    let cancelled = false;
    setVerifyingThanks(true);

    verifyDonationByPaymentId(paymentId)
      .then((res) => {
        if (cancelled) return;
        if (
          res.verified &&
          res.donation &&
          res.donation.status === 'paid' &&
          res.donation.razorpay_payment_id === paymentId
        ) {
          setVerifiedDonation(res.donation);
        } else {
          // Missing, 'created', 'failed', or spoofed URL → redirect cleanly to /donate
          clearToDonateUrl();
        }
      })
      .catch(() => {
        if (!cancelled) clearToDonateUrl();
      })
      .finally(() => {
        if (!cancelled) setVerifyingThanks(false);
      });

    return () => {
      cancelled = true;
    };
  }, [verifiedDonation]);

  const trainerHandle = useMemo(() => {
    const raw =
      profile?.username || activeTrainer?.username || activeTrainer?.displayName || 'trainer';
    return String(raw).replace(/^@+/, '');
  }, [profile?.username, activeTrainer?.username, activeTrainer?.displayName]);

  const trainerLevel = Number(progression?.level || 1);
  const parsedAmount = Number(customInput);
  const isValidAmount =
    customInput.trim() !== '' &&
    Number.isInteger(parsedAmount) &&
    parsedAmount >= MIN_DONATION_INR;
  const effectiveAmount = isValidAmount ? parsedAmount : selectedAmount;
  const dynamicUpiLink = buildDonationUpiDeepLink(effectiveAmount);
  const supporterBadge = formatSupporterLabel(supporterTier);

  const handleSelectPreset = (amount: number) => {
    playSound('click', { forceGesture: true });
    setSelectedAmount(amount);
    setCustomInput(String(amount));
    setNotice(null);
  };

  const handleCustomChange = (raw: string) => {
    const digitsOnly = raw.replace(/[^0-9]/g, '').slice(0, 6);
    setCustomInput(digitsOnly);
    setNotice(null);
    const num = Number(digitsOnly);
    if (Number.isInteger(num) && num >= MIN_DONATION_INR) {
      setSelectedAmount(num);
    }
  };

  const handleCopyUpi = async () => {
    playSound('click', { forceGesture: true });
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(UPI_ID);
      }
    } catch {
      // Ignore clipboard permission errors
    }
    setCopiedUpi(true);
    setTimeout(() => setCopiedUpi(false), 2200);
  };

  const handleDonateClick = async () => {
    if (!isValidAmount || busy) return;
    playSound('click', { forceGesture: true });
    setNotice(null);
    setBusy(true);

    try {
      const result = await startDonationCheckout({
        amountInr: parsedAmount,
        donorName: profile?.display_name || activeTrainer?.displayName || trainerHandle,
        userEmail: user?.email || undefined,
        onSuccess: async (verified) => {
          await refreshProStatus().catch(() => {});
          if (
            typeof verified.updatedTotal === 'number' ||
            typeof verified.supporterCount === 'number'
          ) {
            setLiveGoalOverride({
              totalInr: typeof verified.updatedTotal === 'number' ? verified.updatedTotal : null,
              donorCount:
                typeof verified.supporterCount === 'number' ? verified.supporterCount : null,
            });
          }
          setGoalRefreshKey((k) => k + 1);
          setCelebrationToast(`🎉 Thank you! ₹${verified.amount_inr} verified — goal updated!`);
          window.setTimeout(() => setCelebrationToast(null), 4000);
          try {
            playWonderCelebrateSfx();
            playSound('reward', { forceGesture: true });
          } catch {
            // Ignore audio errors
          }
          setVerifiedDonation(verified);
        },
        onDismiss: () => {
          setNotice(
            `Payment window closed — your ₹${effectiveAmount} selection is still ready whenever you'd like to support.`
          );
        },
        onError: (errMsg) => {
          setNotice(errMsg);
        },
      });

      if (!result.ok) {
        if (result.cancelled) {
          // User closed Razorpay Checkout — preserve selected amount & stay cleanly on /donate
        } else if (result.fallbackToUpi) {
          setUpiModalOpen(true);
        } else if (result.error) {
          setNotice(result.error);
        }
      }
    } finally {
      setBusy(false);
    }
  };

  // Show verifying state while checking server-side donation status
  if (verifyingThanks) {
    return (
      <main
        data-testid="donation-verifying-state"
        className="min-h-dvh w-full flex items-center justify-center p-6 bg-transparent text-white"
      >
        <div className="rounded-2xl bg-[#0d1422]/75 backdrop-blur-md border border-amber-400/40 p-6 text-center space-y-3 max-w-sm w-full">
          <Loader2 className="w-7 h-7 animate-spin text-amber-300 mx-auto" />
          <div className="font-display text-sm font-black uppercase tracking-wider text-white">
            Verifying Payment Receipt...
          </div>
          <p className="text-xs text-slate-300">
            Confirming your Razorpay donation with Supabase.
          </p>
        </div>
      </main>
    );
  }

  // Only render the celebration screen when server-verified `status === 'paid'`
  if (
    verifiedDonation &&
    verifiedDonation.verified === true &&
    verifiedDonation.status === 'paid' &&
    verifiedDonation.razorpay_payment_id
  ) {
    return (
      <DonationThankYou
        verifiedDonation={verifiedDonation}
        isLoggedIn={Boolean(user)}
        trainerHandle={trainerHandle}
        trainerLevel={trainerLevel}
        onNavigate={onNavigate}
      />
    );
  }

  return (
    <main
      data-testid="donate-page"
      className="relative min-h-dvh w-full flex-1 min-w-0 bg-transparent text-white overflow-x-hidden flex flex-col justify-between"
    >
      {/* Celebration Confetti Toast */}
      {celebrationToast && (
        <div
          role="status"
          data-testid="donate-celebration-toast"
          className="fixed top-5 left-1/2 -translate-x-1/2 z-[125] inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-amber-500/95 via-yellow-400/95 to-emerald-400/95 px-5 py-3 text-xs sm:text-sm font-black text-slate-950 shadow-[0_14px_40px_rgba(250,204,21,0.45)]"
        >
          <Sparkles className="w-4 h-4 text-slate-950 shrink-0" />
          <span>{celebrationToast}</span>
        </div>
      )}

      {/* Copy UPI Toast */}
      {copiedUpi && (
        <div
          role="status"
          data-testid="donate-upi-copied-toast"
          className="fixed top-5 right-5 z-[120] inline-flex items-center gap-2 rounded-xl bg-emerald-950/90 backdrop-blur-md border border-emerald-400/60 px-4 py-2.5 text-xs font-bold text-emerald-100 shadow-[0_12px_32px_rgba(0,0,0,0.55)]"
        >
          <Check className="w-4 h-4 text-emerald-400" />
          <span>UPI ID copied: {UPI_ID}</span>
        </div>
      )}

      <div className="relative z-10 w-full max-w-[1520px] mx-auto px-3 sm:px-6 lg:px-8 pt-3 sm:pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] flex-1 flex flex-col justify-between gap-4 sm:gap-5">
        {/* TOP COMMAND BAR */}
        <header className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <BackButton
              fallbackRoute="home"
              label="Back to Hub"
              onNavigate={onNavigate}
              className="!rounded-xl !bg-[#0d1422]/65 !backdrop-blur-md !border-white/15 hover:!border-amber-400/50 !px-3 !py-1.5 !min-h-[40px] !text-xs sm:!text-sm !font-bold !text-slate-100 !flex-shrink-0 !whitespace-nowrap !shadow-[0_8px_24px_rgba(0,0,0,0.35)]"
            />
            <button
              type="button"
              data-testid="donate-exit-btn"
              onClick={() => {
                playSound('click', { forceGesture: true });
                onNavigate?.('home');
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0d1422]/65 backdrop-blur-md border border-white/15 hover:border-rose-400/55 hover:text-white px-3 py-1.5 min-h-[40px] text-xs sm:text-sm font-bold text-slate-200 flex-shrink-0 whitespace-nowrap shadow-[0_8px_24px_rgba(0,0,0,0.35)] transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Exit</span>
            </button>
            <button
              type="button"
              data-testid="donate-about-dev-btn"
              onClick={() => {
                playSound('click', { forceGesture: true });
                onNavigate?.('about');
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 backdrop-blur-md border border-cyan-400/45 px-3 py-1.5 min-h-[40px] text-xs font-bold text-cyan-200 flex-shrink-0 whitespace-nowrap transition-colors cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span>About Dev</span>
            </button>
          </div>

          <div className="inline-flex items-center gap-2 rounded-xl bg-[#0d1422]/65 backdrop-blur-md border border-white/15 px-3 py-1.5 min-h-[40px] shadow-[0_8px_24px_rgba(0,0,0,0.35)] max-w-full">
            <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-white/10 border border-white/15 flex items-center justify-center text-slate-200 shrink-0">
              <User className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </div>
            <div className="leading-tight text-left min-w-0">
              <div className="text-[11px] sm:text-xs font-bold text-white flex items-center gap-1.5 truncate">
                <span className="truncate">
                  @{trainerHandle} (Lv. {trainerLevel})
                </span>
                {supporterBadge && (
                  <span className="hidden sm:inline px-1.5 py-0.5 rounded bg-amber-400/20 border border-amber-400/50 text-[9px] font-black text-amber-300 uppercase shrink-0">
                    {supporterBadge}
                  </span>
                )}
              </div>
              <div className="text-[10px] font-semibold text-emerald-300 inline-flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span>
                  Online: 2,415
                  {totalDonatedInr > 0 ? ` • Supported ₹${totalDonatedInr}` : ''}
                </span>
              </div>
            </div>
          </div>
        </header>

        {/* CENTER HERO HEADER */}
        <section className="text-center space-y-2 max-w-2xl mx-auto px-1">
          <h1 className="font-display text-xl sm:text-3xl lg:text-[42px] font-black uppercase tracking-wide text-white drop-shadow-[0_4px_24px_rgba(0,0,0,0.65)] leading-tight">
            SUPPORT POKÉMON LEGENDS
          </h1>

          <div>
            <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-[#0d1422]/70 backdrop-blur-md border border-amber-400/50 text-[10px] sm:text-[11px] font-black uppercase tracking-[0.16em] text-amber-300 shadow-[0_0_20px_rgba(251,191,36,0.22)]">
              <Heart className="w-3.5 h-3.5 fill-rose-400 text-rose-300" />
              <span>COMMUNITY SUPPORTED</span>
            </span>
          </div>

          <p className="text-xs sm:text-sm text-slate-200/90 leading-relaxed max-w-xl mx-auto">
            Select your contribution to help keep the game alive, or enjoy everything completely free!
          </p>
        </section>

        {/* SINGLE CENTERED FROSTED-GLASS DONATION CARD WITH RESPONSIVE PEEKING GENGAR & LUCARIO */}
        <section
          aria-label="Voluntary Support Donation"
          className="relative w-full max-w-xl lg:max-w-[780px] mx-auto px-1 sm:px-4 lg:px-0 my-auto pt-1"
        >
          {/* Mobile & Tablet (< 1024px) Subtle Centered Mini Header Peek Behind Card */}
          <div
            aria-hidden="true"
            className="lg:hidden pointer-events-none select-none flex items-end justify-center gap-8 -mb-5 relative z-0 opacity-90 overflow-hidden"
          >
            <img
              src={GENGAR_ART}
              alt=""
              className="w-20 h-20 sm:w-24 sm:h-24 object-contain -rotate-6 drop-shadow-[0_10px_22px_rgba(124,58,237,0.45)]"
            />
            <img
              src={LUCARIO_ART}
              alt=""
              className="w-20 h-20 sm:w-24 sm:h-24 object-contain rotate-6 drop-shadow-[0_10px_22px_rgba(56,189,248,0.45)]"
            />
          </div>

          {/* Desktop (1024px+) Peeking Gengar on Left Edge */}
          <div
            aria-hidden="true"
            className="hidden lg:block pointer-events-none select-none absolute -left-40 xl:-left-44 top-6 w-56 xl:w-64 z-0"
          >
            <img
              src={GENGAR_ART}
              alt=""
              className="w-full h-auto object-contain -rotate-6 drop-shadow-[0_18px_36px_rgba(124,58,237,0.55)]"
            />
            <Heart className="w-5 h-5 fill-rose-400 text-rose-300 absolute top-2 right-12 animate-pulse drop-shadow-[0_0_10px_rgba(251,113,133,0.75)]" />
            <Heart className="w-3.5 h-3.5 fill-pink-400 text-pink-200 absolute -top-2 right-6 opacity-90" />
            <Heart className="w-4 h-4 fill-rose-400 text-rose-200 absolute top-28 left-2 opacity-85" />
          </div>

          {/* Desktop (1024px+) Peeking Lucario on Right Edge */}
          <div
            aria-hidden="true"
            className="hidden lg:block pointer-events-none select-none absolute -right-40 xl:-right-44 top-4 w-56 xl:w-64 z-0"
          >
            <img
              src={LUCARIO_ART}
              alt=""
              className="w-full h-auto object-contain rotate-6 drop-shadow-[0_18px_36px_rgba(56,189,248,0.5)]"
            />
            <Sparkles className="w-6 h-6 text-amber-300 absolute top-2 left-8 animate-pulse drop-shadow-[0_0_12px_rgba(251,191,36,0.8)]" />
            <Sparkles className="w-4 h-4 text-yellow-200 absolute top-16 right-4 opacity-90" />
          </div>

          <article
            data-testid="donate-card"
            className="relative z-10 rounded-2xl bg-[#0d1422]/60 backdrop-blur-md border-2 border-amber-400/65 ring-1 ring-inset ring-white/10 shadow-[0_0_48px_rgba(251,191,36,0.18),0_12px_40px_rgba(0,0,0,0.45)] p-5 sm:p-8 text-center space-y-5"
          >
            {/* Support & Donate Pill */}
            <div className="space-y-2.5">
              <div className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-1 rounded-full bg-gradient-to-r from-rose-400/25 via-amber-300/25 to-rose-400/25 border border-rose-300/50 text-[10px] sm:text-[11px] font-black uppercase tracking-[0.12em] text-rose-100">
                <Heart className="w-3.5 h-3.5 fill-rose-400 text-rose-300 shrink-0" />
                <span>SUPPORT &amp; DONATE • PAY WHAT YOU WANT</span>
              </div>

              <h2 className="font-display text-xl sm:text-3xl font-black uppercase tracking-wide text-white leading-tight">
                EVERYTHING IS{' '}
                <span className="bg-gradient-to-r from-amber-200 via-yellow-300 to-amber-400 bg-clip-text text-transparent">
                  100% FREE
                </span>
              </h2>

              <p className="text-xs sm:text-[13px] text-slate-200/90 max-w-xl mx-auto leading-relaxed">
                PokéDraft, PokéAuction, Trainer Profile, Friends Hub &amp; Online Matches with Friends are all unlocked for everyone. Donate if you love the game!
              </p>
            </div>

            {/* Responsive Green Checkmarks (1-col mobile, 2-col tablet, 3-col desktop) */}
            <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-2 text-left text-xs text-slate-100 max-w-2xl mx-auto">
              {FREE_FOREVER_FEATURES.map((feat) => (
                <li key={feat} className="flex items-center gap-2 font-medium">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{feat}</span>
                </li>
              ))}
            </ul>

            {/* Reusable Live ₹2,000 Monthly Server Goal Widget */}
            <div className="max-w-xl mx-auto">
              <SupportGoalWidget
                compact
                overrideTotalInr={liveGoalOverride.totalInr}
                overrideDonorCount={liveGoalOverride.donorCount}
                refreshKey={goalRefreshKey}
                onDonateClick={() => {
                  document.getElementById('custom-donation-amount')?.focus();
                }}
                onNavigate={onNavigate}
              />
            </div>

            {/* Preset Amount Pills (3-col mobile grid, 6-col desktop grid, min-h-[44px]) */}
            <div className="space-y-2.5 pt-1">
              <div className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-300">
                SELECT DONATION AMOUNT
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 max-w-xl mx-auto">
                {DONATION_PRESETS.map(({ amount, popular }) => {
                  const isActive = isValidAmount && parsedAmount === amount;
                  return (
                    <button
                      key={amount}
                      type="button"
                      data-testid={`donate-preset-${amount}`}
                      onClick={() => handleSelectPreset(amount)}
                      className={`relative min-h-[44px] px-2 py-2 rounded-xl border font-mono-num text-sm font-black transition-all cursor-pointer flex flex-col items-center justify-center ${
                        isActive
                          ? 'bg-gradient-to-b from-amber-300 via-amber-400 to-amber-500 border-yellow-200 text-slate-950 shadow-[0_0_24px_rgba(251,191,36,0.5)] scale-[1.03]'
                          : 'bg-[#070b14]/70 hover:bg-white/10 border-white/15 hover:border-amber-400/50 text-white'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1 leading-none">
                        {popular && (
                          <Star
                            className={`w-3 h-3 ${
                              isActive
                                ? 'fill-slate-950 text-slate-950'
                                : 'fill-amber-300 text-amber-300'
                            }`}
                          />
                        )}
                        <span>₹{amount}</span>
                      </span>
                      {popular && (
                        <span
                          className={`block text-[8px] font-black uppercase tracking-widest leading-none mt-1 ${
                            isActive ? 'text-slate-900' : 'text-amber-300'
                          }`}
                        >
                          POPULAR
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Custom Amount Input (text-base prevents iOS zoom) */}
            <div className="max-w-md mx-auto text-left space-y-1.5">
              <label
                htmlFor="custom-donation-amount"
                className="block text-xs font-bold text-slate-300"
              >
                Custom Amount (min ₹{MIN_DONATION_INR})
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-mono-num font-black text-amber-300 text-base">
                  ₹
                </span>
                <input
                  id="custom-donation-amount"
                  data-testid="custom-donation-input"
                  type="text"
                  inputMode="numeric"
                  value={customInput}
                  onChange={(e) => handleCustomChange(e.target.value)}
                  placeholder={`Enter Amount (min ₹${MIN_DONATION_INR})`}
                  className="w-full min-h-[46px] pl-8 pr-4 py-2.5 rounded-xl bg-[#070b14]/75 border border-white/20 focus:border-amber-400/75 text-base font-mono-num font-bold text-white placeholder:text-slate-500 focus:outline-none"
                />
              </div>
              {!isValidAmount && (
                <p
                  role="alert"
                  data-testid="donation-min-hint"
                  className="text-xs text-amber-300 font-medium"
                >
                  Minimum voluntary donation is ₹{MIN_DONATION_INR} (whole rupees).
                </p>
              )}
            </div>

            {/* UPI Strip (wraps cleanly on mobile) */}
            <div
              data-testid="donate-upi-strip"
              className="max-w-md mx-auto rounded-xl bg-[#070b14]/75 border border-white/15 px-3.5 py-2.5 flex flex-wrap items-center justify-center sm:justify-between gap-2.5"
            >
              <button
                type="button"
                onClick={() => setUpiModalOpen(true)}
                className="flex items-center gap-2.5 text-left hover:opacity-90 cursor-pointer min-h-[36px]"
              >
                <div className="w-8 h-8 rounded-lg bg-amber-400/15 border border-amber-400/40 flex items-center justify-center text-amber-300 shrink-0">
                  <QrCode className="w-4 h-4" />
                </div>
                <div className="leading-tight">
                  <div className="text-[11px] font-black uppercase tracking-wider text-white">
                    SCAN TO PAY VIA UPI • ₹{effectiveAmount}
                  </div>
                  <div className="text-[10px] text-slate-300">
                    (GPay, PhonePe, Paytm, BHIM)
                  </div>
                </div>
              </button>

              <div className="flex flex-wrap items-center justify-center gap-1.5">
                <span className="px-2 py-1 rounded-md bg-white text-[10px] font-black text-slate-900 shadow-sm">
                  GPay
                </span>
                <span className="px-2 py-1 rounded-md bg-purple-600 text-[10px] font-black text-white shadow-sm">
                  PhonePe
                </span>
                <span className="px-2 py-1 rounded-md bg-sky-500 text-[10px] font-black text-white shadow-sm">
                  Paytm
                </span>
                <span className="px-2 py-1 rounded-md bg-gradient-to-r from-orange-500 to-emerald-600 text-[10px] font-black text-white shadow-sm">
                  BHIM
                </span>
              </div>
            </div>

            {notice && (
              <div className="max-w-md mx-auto rounded-xl bg-amber-500/12 border border-amber-400/40 px-3.5 py-2 text-xs text-amber-200">
                {notice}
              </div>
            )}

            {/* Primary Glowing Gold CTA Button */}
            <div className="max-w-md mx-auto">
              <button
                type="button"
                disabled={!isValidAmount || busy}
                onClick={handleDonateClick}
                data-testid="donate-submit-btn"
                className="w-full min-h-[48px] py-3.5 rounded-xl bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 font-display text-base font-black uppercase tracking-[0.1em] inline-flex items-center justify-center gap-2 shadow-[0_0_28px_rgba(251,191,36,0.48)] transition-all cursor-pointer"
              >
                {busy ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>OPENING PAYMENT...</span>
                  </>
                ) : (
                  <>
                    <Heart className="w-4 h-4 fill-slate-950" />
                    <span>DONATE ₹{effectiveAmount} NOW</span>
                  </>
                )}
              </button>
            </div>
          </article>

          {/* TRUST FOOTER LINE */}
          <p className="mt-4 text-center text-[11px] sm:text-xs text-slate-300/95 flex items-center justify-center gap-1.5 flex-wrap px-2">
            <Lock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span>
              100% Voluntary Donation • Secure via Razorpay / UPI • Supports Server Hosting &amp; Future Updates
            </span>
          </p>
        </section>

        {/* SIMPLIFIED 2-PILL FROSTED BOTTOM DOCK */}
        <footer className="w-full max-w-2xl mx-auto pt-1 pb-[env(safe-area-inset-bottom)]">
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center sm:justify-center gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate?.('community')}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-500/15 border border-cyan-400/45 text-cyan-200 hover:bg-cyan-500/25 px-5 min-h-[44px] text-xs font-bold uppercase tracking-wider shadow-[0_0_16px_rgba(34,211,238,0.18)] transition-colors cursor-pointer"
            >
              <Users className="w-4 h-4 text-cyan-300 shrink-0" />
              <span className="truncate">FRIENDS HUB</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate?.('home')}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0d1422]/70 backdrop-blur-md border border-amber-400/40 text-amber-300 hover:bg-amber-400/15 px-5 min-h-[44px] text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer"
            >
              <Settings className="w-4 h-4 text-amber-300 shrink-0" />
              <span className="truncate">SETTINGS</span>
            </button>
          </div>
        </footer>
      </div>

      {/* DIRECT UPI QR FALLBACK MODAL */}
      {upiModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="donate-upi-qr-modal"
          className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-[#050912]/80 backdrop-blur-md"
          onClick={(e) => {
            if (e.target === e.currentTarget) setUpiModalOpen(false);
          }}
        >
          <div className="relative w-full max-w-md rounded-2xl bg-[#0d1422]/95 border border-amber-400/60 p-6 text-center space-y-4 shadow-[0_24px_80px_rgba(0,0,0,0.75)]">
            <button
              type="button"
              onClick={() => setUpiModalOpen(false)}
              aria-label="Close UPI QR modal"
              className="absolute top-3.5 right-3.5 w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-slate-200 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/15 border border-amber-400/45 text-[10px] font-black uppercase tracking-widest text-amber-300">
                <Heart className="w-3 h-3 fill-rose-400 text-rose-300" />
                <span>VOLUNTARY SUPPORT • ₹{effectiveAmount}</span>
              </div>
              <h3 className="font-display text-xl font-black text-white">{PAYEE_NAME}</h3>
              <p className="text-xs font-mono text-sky-300">UPI ID: {UPI_ID}</p>
            </div>

            <div className="inline-block rounded-2xl bg-white p-3 shadow-xl">
              <img
                src={QR_IMAGE_PATH}
                alt={`${PAYEE_NAME} UPI QR Code`}
                className="w-52 h-52 object-contain rounded-xl"
              />
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={handleCopyUpi}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold text-white cursor-pointer"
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
                href={dynamicUpiLink}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 text-xs font-black uppercase tracking-wider"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Pay ₹{effectiveAmount} via UPI App</span>
              </a>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
