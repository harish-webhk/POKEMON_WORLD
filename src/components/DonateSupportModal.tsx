import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Coffee,
  Copy,
  ExternalLink,
  Globe2,
  Heart,
  IndianRupee,
  QrCode,
  Smartphone,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import {
  SERVER_GOAL_INR,
  buildUpiDeepLink,
  getDonationConfig,
  isValidDonationAmount,
} from '../config/donations.js';
import {
  fetchRecentSupporters,
  fetchServerGoalRaised,
  formatSupporterName,
  getServerGoalProgress,
  submitPendingDonation,
} from '../services/donationService.js';
import { playSfx } from '../lib/audioEngine.ts';
import {
  AmountButtons,
  CustomAmount,
  FreePitch,
  PanelArt,
  POPULAR_AMOUNT,
  SceneBackdrop,
  SceneHeading,
  UpiAppTiles,
  useSceneParallax,
} from './donate/TrainerEditionScene.tsx';

export const DONATE_MODAL_OPEN_EVENT = 'pda:open-donate-modal';

const USD_TIERS = [2, 5, 10];
const GOAL_LABEL = `₹${SERVER_GOAL_INR.toLocaleString('en-IN')}`;

const INPUT_CLASS =
  'w-full min-h-[40px] rounded-xl bg-slate-950/60 border border-white/10 px-3 text-sm text-white placeholder:text-slate-500 outline-none focus:border-cyan-300/60';

type RegionTab = 'india' | 'international';

interface Supporter {
  id: string;
  trainer_name: string | null;
  amount_inr: number;
}

interface DonateSupportModalProps {
  open: boolean;
  onClose: () => void;
  onNavigate?: (route: string) => void;
}

export function openDonateSupportModal() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(DONATE_MODAL_OPEN_EVENT));
  }
}

const tap = () => playSfx('sfx-ui-select', { forceGesture: true });

function chipClass(active: boolean) {
  return `rounded-xl font-mono-num font-black border transition-all cursor-pointer ${
    active
      ? 'bg-amber-400/20 border-amber-300 text-amber-200 shadow-[0_0_14px_rgba(251,191,36,0.25)]'
      : 'bg-white/[0.04] border-white/10 text-slate-300 hover:border-white/25'
  }`;
}

function PlaceholderNote({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-lg bg-amber-400/10 border border-amber-300/30 px-2.5 py-1.5 text-[11px] font-semibold text-amber-200">
      {children}
    </p>
  );
}

function ServerGoal({ raised }: { raised: number | null | undefined }) {
  const progress = getServerGoalProgress(raised);
  const [barWidth, setBarWidth] = useState(0);

  // Start at 0 so the bar visibly fills once the total arrives
  useEffect(() => {
    const frame = requestAnimationFrame(() => setBarWidth(progress.barPercent));
    return () => cancelAnimationFrame(frame);
  }, [progress.barPercent]);

  const ready = typeof raised === 'number';
  const message = ready
    ? progress.message
    : raised === null
      ? "Couldn't load the live total right now."
      : 'Loading the live total…';

  return (
    <section
      aria-label="Monthly server goal"
      className="rounded-2xl bg-white/[0.04] border border-white/10 p-3.5 space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <div data-testid="donate-goal-amount" className="font-mono-num font-black text-white">
          <span className="text-2xl sm:text-3xl">
            ₹{ready ? progress.raised.toLocaleString('en-IN') : '—'}
          </span>
          <span className="text-sm sm:text-base text-slate-400"> / {GOAL_LABEL}</span>
        </div>
        {ready && (
          <span
            data-testid="donate-goal-percent"
            className="rounded-full bg-amber-400/15 border border-amber-300/50 px-2.5 py-1 text-[11px] font-black text-amber-200 shadow-[0_0_16px_rgba(251,191,36,0.35)]"
          >
            {progress.percent}% Funded
          </span>
        )}
      </div>

      <div
        role="progressbar"
        aria-label="Monthly server goal progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress.barPercent}
        className="h-3.5 rounded-full bg-slate-950/70 border border-white/10 p-0.5 backdrop-blur-sm"
      >
        <div
          data-testid="donate-goal-bar"
          style={{ width: `${barWidth}%` }}
          className="relative h-full overflow-hidden rounded-full bg-gradient-to-r from-amber-400 via-yellow-300 to-emerald-400 shadow-[0_0_16px_rgba(251,191,36,0.5)] transition-all duration-700"
        >
          <span
            aria-hidden="true"
            className="donate-shimmer absolute inset-y-0 left-0 w-2/5 bg-gradient-to-r from-transparent via-white/50 to-transparent"
          />
        </div>
      </div>

      <p data-testid="donate-goal-message" className="text-xs font-semibold text-slate-300">
        {message}
      </p>
    </section>
  );
}

function PaidForm({ defaultAmount }: { defaultAmount: string }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState(defaultAmount);
  const [utr, setUtr] = useState('');
  const [status, setStatus] = useState<'idle' | 'saving' | 'done'>('idle');
  const [error, setError] = useState('');

  // Follow the chosen amount until the form is opened
  useEffect(() => {
    if (!open) setAmount(defaultAmount);
  }, [defaultAmount, open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (status === 'saving') return;
    setStatus('saving');
    setError('');
    try {
      await submitPendingDonation({ trainerName: name, amountInr: amount, utrLast4: utr });
      setStatus('done');
    } catch (err: any) {
      setError(err?.message || 'Could not save that right now. Please try again.');
      setStatus('idle');
    }
  };

  if (status === 'done') {
    return (
      <div
        role="status"
        data-testid="donate-paid-success"
        className="rounded-2xl bg-emerald-400/10 border border-emerald-300/40 p-3.5 flex items-start gap-2.5 text-xs text-emerald-100"
      >
        <Check className="w-4 h-4 shrink-0 text-emerald-300" />
        <span>
          <strong>Thank you, trainer!</strong> Your donation joins the bar once it has been checked.
        </span>
      </div>
    );
  }

  return (
    <div className="rounded-2xl bg-white/[0.04] border border-white/10">
      <button
        type="button"
        data-testid="donate-paid-toggle"
        aria-expanded={open}
        aria-controls="donate-paid-form"
        onClick={() => {
          tap();
          setOpen((prev) => !prev);
        }}
        className="w-full min-h-[44px] px-3.5 flex items-center justify-between gap-2 text-left text-xs font-bold text-cyan-100 cursor-pointer"
      >
        <span>I&apos;ve Paid — Add Me to the Bar</span>
        <ChevronDown
          className={`w-4 h-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <form id="donate-paid-form" noValidate onSubmit={handleSubmit} className="px-3.5 pb-3.5 space-y-2.5">
          <label className="block space-y-1 text-[11px] font-semibold text-slate-400">
            <span>Trainer name</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={40}
              autoComplete="nickname"
              placeholder="Anonymous Trainer"
              className={INPUT_CLASS}
            />
          </label>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="block space-y-1 text-[11px] font-semibold text-slate-400">
              <span>Amount (₹)</span>
              <input
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').slice(0, 6))}
                inputMode="numeric"
                placeholder="100"
                className={INPUT_CLASS}
              />
            </label>
            <label className="block space-y-1 text-[11px] font-semibold text-slate-400">
              <span>UTR last 4 (optional)</span>
              <input
                value={utr}
                onChange={(e) => setUtr(e.target.value.replace(/\D/g, '').slice(0, 4))}
                inputMode="numeric"
                autoComplete="off"
                placeholder="1234"
                className={INPUT_CLASS}
              />
            </label>
          </div>
          {error && (
            <p role="alert" className="text-xs font-semibold text-rose-300">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={status === 'saving'}
            className="w-full min-h-[42px] rounded-xl bg-cyan-400/15 hover:bg-cyan-400/25 border border-cyan-300/50 text-xs font-black text-cyan-100 disabled:opacity-60 cursor-pointer"
          >
            {status === 'saving' ? 'Sending…' : 'Send for verification'}
          </button>
        </form>
      )}
    </div>
  );
}

function IndiaPanel({ cfg, onClose, onNavigate }: {
  cfg: ReturnType<typeof getDonationConfig>;
  onClose: () => void;
  onNavigate?: (route: string) => void;
}) {
  const [preset, setPreset] = useState(POPULAR_AMOUNT);
  const [customAmount, setCustomAmount] = useState('');
  const [qrOpen, setQrOpen] = useState(false);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const copyTimer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(copyTimer.current), []);

  const amount = customAmount || String(preset);
  const amountValid = isValidDonationAmount(amount);
  const upiLink = buildUpiDeepLink({
    upiId: cfg.upiId,
    payeeName: cfg.payeeName,
    amountInr: amount,
  });
  const amountLabel = amountValid ? ` ₹${Number(amount).toLocaleString('en-IN')}` : '';

  const copyUpiId = async () => {
    tap();
    try {
      await navigator.clipboard.writeText(cfg.upiId);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
    window.clearTimeout(copyTimer.current);
    copyTimer.current = window.setTimeout(() => setCopyState('idle'), 2200);
  };

  // Razorpay when it is set up, otherwise the UPI QR code
  const donate = () => {
    tap();
    if (cfg.razorpayUrl) {
      window.open(cfg.razorpayUrl, '_blank', 'noopener,noreferrer');
    } else if (cfg.razorpayCheckoutReady && onNavigate) {
      onClose();
      onNavigate('upgrade');
    } else {
      setQrOpen(true);
    }
  };

  return (
    <div className="upg-pay">
      <AmountButtons
        amount={Number(amount)}
        onPick={(value) => {
          tap();
          setPreset(value);
          setCustomAmount('');
        }}
      />
      <div className="upg-form">
        <CustomAmount value={customAmount} valid={amountValid} onChange={setCustomAmount} />
        <button
          type="button"
          className="upg-upi"
          data-testid="donate-upi-toggle"
          aria-expanded={qrOpen}
          aria-controls="donate-upi-details"
          onClick={() => {
            tap();
            setQrOpen((prev) => !prev);
          }}
        >
          <QrCode />
          <span>
            <b>SCAN TO PAY VIA UPI</b>
            <small>(GPay, PhonePe, Paytm, BHIM)</small>
          </span>
          <UpiAppTiles />
        </button>

      <div
        id="donate-upi-details"
        hidden={!qrOpen}
        className="mt-3 rounded-2xl bg-white/[0.06] border border-white/15 p-3.5 space-y-3"
      >
        <div className="flex items-center gap-3.5">
          <div className="shrink-0 rounded-xl bg-white p-2.5 shadow-[0_0_24px_rgba(34,211,238,0.2)]">
            {cfg.gpayQrSrc ? (
              <img src={cfg.gpayQrSrc} alt="UPI QR code" className="w-32 h-32 object-contain" />
            ) : (
              <QRCodeSVG
                value={upiLink || ''}
                size={128}
                level="L"
                title={`UPI QR code for ${cfg.upiId}`}
                data-testid="donate-upi-qr"
              />
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-2">
            <p className="text-xs text-slate-300">
              Scan{amountLabel && ` to pay${amountLabel}`} with GPay, PhonePe, Paytm or any UPI app.
            </p>
            <p
              data-testid="donate-upi-id"
              className="font-mono-num text-xs sm:text-sm font-bold text-white break-all"
            >
              {cfg.upiId}
            </p>
            <button
              type="button"
              data-testid="copy-upi-id-btn"
              onClick={copyUpiId}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 min-h-[38px] whitespace-nowrap rounded-xl bg-cyan-400/15 hover:bg-cyan-400/25 border border-cyan-300/45 text-xs font-bold text-cyan-100 cursor-pointer"
            >
              {copyState === 'copied' ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span aria-live="polite">
                {copyState === 'copied'
                  ? 'Copied!'
                  : copyState === 'failed'
                    ? 'Copy failed'
                    : 'Copy UPI ID'}
              </span>
            </button>
          </div>
        </div>

        {cfg.upiIsPlaceholder && (
          <PlaceholderNote>Demo UPI ID. Please don&apos;t send money to it yet.</PlaceholderNote>
        )}

        {upiLink && (
          <a
            href={upiLink}
            className="md:hidden w-full min-h-[44px] rounded-xl bg-gradient-to-r from-amber-400 to-emerald-400 text-slate-950 text-xs font-black inline-flex items-center justify-center gap-2"
          >
            <Smartphone className="w-4 h-4" />
            <span>Pay{amountLabel} in UPI app</span>
          </a>
        )}
      </div>

        <button
          type="button"
          className="upg-cta"
          data-testid="donate-now-btn"
          disabled={!amountValid}
          onClick={donate}
        >
          <Heart />
          DONATE{amountLabel} NOW
        </button>

        <div className="mt-3">
          <PaidForm defaultAmount={amount} />
        </div>
      </div>
    </div>
  );
}

function InternationalPanel({ cfg }: { cfg: ReturnType<typeof getDonationConfig> }) {
  const [tier, setTier] = useState(5);

  return (
    <div className="space-y-3">
      <div role="group" aria-label="Amount in US dollars" className="grid grid-cols-3 gap-2">
        {USD_TIERS.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={tier === value}
            onClick={() => {
              tap();
              setTier(value);
            }}
            className={`${chipClass(tier === value)} min-h-[56px] text-lg`}
          >
            ${value}
          </button>
        ))}
      </div>
      <p className="text-xs text-slate-300">
        Every tier counts toward the {GOAL_LABEL} server goal. You&apos;ll confirm the amount on
        Ko-fi.
      </p>

      {cfg.kofiUrl && (
        <a
          href={cfg.kofiUrl}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="donate-kofi-link"
          className="w-full min-h-[48px] rounded-xl bg-gradient-to-r from-cyan-400 via-sky-300 to-amber-300 hover:brightness-110 text-slate-950 text-sm font-black inline-flex items-center justify-center gap-2 shadow-[0_0_28px_rgba(34,211,238,0.4)] transition-all"
        >
          <Coffee className="w-4 h-4" />
          <span>Support with ${tier} on Ko-fi</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      )}
      {cfg.kofiIsPlaceholder && (
        <PlaceholderNote>Demo Ko-fi link. Please don&apos;t send money to it yet.</PlaceholderNote>
      )}

      {cfg.itchUrl && (
        <a
          href={cfg.itchUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="w-full min-h-[44px] rounded-xl bg-white/[0.04] border border-white/10 hover:border-white/25 text-xs font-bold text-slate-200 inline-flex items-center justify-center gap-2"
        >
          <Heart className="w-4 h-4 text-rose-300" />
          <span>Tip on itch.io</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      )}
    </div>
  );
}

function DonateSupportPanel({ onClose, onNavigate }: Omit<DonateSupportModalProps, 'open'>) {
  const [cfg] = useState(getDonationConfig);
  const [tab, setTab] = useState<RegionTab>('india');
  // undefined = loading, null = failed
  const [raised, setRaised] = useState<number | null | undefined>(undefined);
  const [supporters, setSupporters] = useState<Supporter[]>([]);

  const panelRef = useSceneParallax<HTMLDivElement>();
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    let active = true;
    fetchServerGoalRaised().then((total) => active && setRaised(total));
    fetchRecentSupporters(5).then((rows) => active && setSupporters(rows));
    return () => {
      active = false;
    };
  }, []);

  // Scroll lock, Escape, and keyboard focus kept inside the dialog
  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab' || !panelRef.current) return;
      const items = Array.from(
        panelRef.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input')
      ).filter((el) => el.offsetParent !== null);
      const first = items[0];
      const last = items[items.length - 1];
      if (!panelRef.current.contains(document.activeElement)) {
        // e.g. the form's submit button was just replaced by the thank-you message
        e.preventDefault();
        first?.focus();
      } else if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus?.();
    };
  }, []);

  const tabs: { id: RegionTab; label: string; Icon: typeof Globe2 }[] = [
    { id: 'india', label: 'India (UPI)', Icon: IndianRupee },
    { id: 'international', label: 'International', Icon: Globe2 },
  ];

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="donate-modal-title"
      data-testid="donate-support-modal"
      className="upg upg-dialog"
    >
      <SceneBackdrop />
      <button
        ref={closeRef}
        type="button"
        onClick={onClose}
        aria-label="Close support modal"
        className="upg-glassbtn upg-close"
      >
        <X />
        Close
      </button>

      <SceneHeading id="donate-modal-title" />

      <section className="upg-panel" aria-label="Support and donate">
        <PanelArt />
        <div className="upg-body">
          <FreePitch />

          <div className="upg-goal">
            <ServerGoal raised={raised} />
          </div>

          <div
            role="group"
            aria-label="Payment region"
            className="upg-tabs grid grid-cols-2 gap-1 p-1 rounded-full bg-slate-950/50 border border-white/10"
          >
            {tabs.map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                aria-pressed={tab === id}
                data-testid={`donate-tab-${id}`}
                onClick={() => {
                  tap();
                  setTab(id);
                }}
                className={`min-h-[40px] rounded-full px-3 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                  tab === id
                    ? 'bg-gradient-to-b from-[#f7d27c] to-[#d29a35] text-[#33220a] shadow-[0_0_18px_rgba(246,190,70,0.45)]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {/* Both stay mounted so a half-filled form survives a tab switch */}
          <div hidden={tab !== 'india'} className="w-full">
            <IndiaPanel cfg={cfg} onClose={onClose} onNavigate={onNavigate} />
          </div>
          <div hidden={tab !== 'international'} className="upg-form">
            <InternationalPanel cfg={cfg} />
          </div>

          {supporters.length > 0 && (
            <section aria-label="Recent supporters" data-testid="donate-supporters" className="mt-4 max-w-full">
              <ul className="no-scrollbar flex gap-2 overflow-x-auto">
                {supporters.map((s) => (
                  <li
                    key={s.id}
                    className="shrink-0 rounded-full bg-amber-400/10 border border-amber-300/25 px-3 py-1.5 text-[11px] font-bold text-amber-100 whitespace-nowrap"
                  >
                    💛 {formatSupporterName(s.trainer_name)} — ₹
                    {Number(s.amount_inr).toLocaleString('en-IN')}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </section>

      <p className="upg-trust">
        100% Voluntary Donation • Secure via Razorpay / UPI • Supports Server Hosting, Updates &amp;
        Developer Coffee
      </p>
    </div>
  );
}

export default function DonateSupportModal({ open, onClose, onNavigate }: DonateSupportModalProps) {
  if (!open) return null;
  return <DonateSupportPanel onClose={onClose} onNavigate={onNavigate} />;
}
