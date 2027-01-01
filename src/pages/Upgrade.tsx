import React, { Suspense, lazy, useEffect, useState } from 'react';
import {
  Handshake,
  Heart,
  Loader2,
  Lock,
  MessageSquare,
  QrCode,
  Settings,
  User,
  Users,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import BackButton from '../components/BackButton.jsx';
import DonationThankYou from '../components/DonationThankYou.tsx';
import {
  getSavedCompanionSettings,
  saveCompanionSettings,
} from '../components/home/PointerCompanion.tsx';
import { PAYEE_NAME, UPI_ID, useProPass } from '../context/ProPassContext.tsx';
import { useAuth } from '../hooks/useAuth.jsx';
import { useProgression } from '../hooks/useProgression.jsx';
import {
  MAX_DONATION_INR,
  MIN_DONATION_INR,
  type VerifiedDonation,
  startDonationCheckout,
} from '../lib/razorpay.ts';
import { buildUpiDeepLink } from '../config/donations.js';
import { fetchOnlineTrainerCount } from '../services/presenceService.js';
import { playSound } from '../services/soundManager.js';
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
} from '../components/donate/TrainerEditionScene.tsx';

const HubSettingsModal = lazy(() => import('../components/home/HubSettingsCompanionModal.tsx'));

const click = () => playSound('click', { forceGesture: true });

export default function UpgradePage({
  onNavigate,
}: {
  onNavigate?: (route: string, param?: any) => void;
}) {
  const { user, activeTrainer, profile } = useAuth();
  const { progression } = useProgression();
  const { refreshProStatus } = useProPass();

  const sceneRef = useSceneParallax<HTMLElement>();
  const [preset, setPreset] = useState(POPULAR_AMOUNT);
  const [custom, setCustom] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [upiOpen, setUpiOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [online, setOnline] = useState<number | null>(null);
  const [settings, setSettings] = useState(getSavedCompanionSettings);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [paid, setPaid] = useState<VerifiedDonation | null>(null);

  useEffect(() => {
    if (!user?.id) {
      setOnline(null);
      return undefined;
    }
    let live = true;
    const load = () =>
      fetchOnlineTrainerCount().then((n) => {
        if (live) setOnline(n);
      });
    load();
    const timer = window.setInterval(load, 60000);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, [user?.id]);

  useEffect(() => {
    if (!upiOpen) return undefined;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setUpiOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [upiOpen]);

  const handle = String(
    profile?.username || activeTrainer?.username || activeTrainer?.displayName || 'trainer'
  ).replace(/^@+/, '');
  const level = Number(progression?.level || 1);

  const amount = custom ? Number(custom) : preset;
  const valid = amount >= MIN_DONATION_INR && amount <= MAX_DONATION_INR;
  // Same payee as the rest of the upgrade flow (src/config/proPass.ts)
  const upiLink =
    buildUpiDeepLink({ upiId: UPI_ID, payeeName: PAYEE_NAME, amountInr: amount }) || '';

  const openUpi = () => {
    click();
    setCopied(false);
    setUpiOpen(true);
  };

  const copyUpi = async () => {
    try {
      await navigator.clipboard.writeText(UPI_ID);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const donate = async () => {
    if (!valid || busy) return;
    click();
    setNotice(null);
    setBusy(true);
    try {
      const result = await startDonationCheckout({
        amountInr: amount,
        donorName: profile?.display_name || activeTrainer?.displayName || handle,
        userEmail: user?.email || undefined,
        onSuccess: async (verified) => {
          await refreshProStatus().catch(() => {});
          setPaid(verified);
        },
        onDismiss: () => setNotice(`Payment window closed. ₹${amount} is still selected.`),
        onError: (message) => setNotice(message),
      });
      if (!result.ok && !result.cancelled) {
        if (result.fallbackToUpi) setUpiOpen(true);
        else if (result.error) setNotice(result.error);
      }
    } finally {
      setBusy(false);
    }
  };

  // startDonationCheckout only calls onSuccess after the server has verified the payment
  if (paid?.verified === true && paid.status === 'paid' && paid.razorpay_payment_id) {
    return (
      <DonationThankYou
        verifiedDonation={paid}
        isLoggedIn={Boolean(user)}
        trainerHandle={handle}
        trainerLevel={level}
        onNavigate={onNavigate}
      />
    );
  }

  const go = (route: string) => () => {
    click();
    onNavigate?.(route);
  };

  return (
    <main ref={sceneRef} className="upg" data-testid="upgrade-page">
      <SceneBackdrop />

      <header className="upg-top">
        <div>
          <BackButton
            fallbackRoute="home"
            label="Back to Hub"
            onNavigate={onNavigate}
            className="upg-glassbtn"
          />
          <button type="button" className="upg-glassbtn" onClick={go('home')}>
            <X />
            Exit
          </button>
        </div>
        <div className="upg-user" data-testid="upgrade-user">
          <span className="upg-avatar">
            <User />
          </span>
          <div>
            <b>
              @{handle} (Lv. {level})
            </b>
            <small>
              <i className={user ? '' : 'off'} />
              {!user
                ? 'Playing as guest'
                : online === null
                  ? 'Online'
                  : `Online: ${online.toLocaleString('en-IN')}`}
            </small>
          </div>
        </div>
      </header>

      <SceneHeading />

      <section className="upg-panel" aria-label="Support and donate">
        <PanelArt />
        <div className="upg-body">
          <FreePitch />
          <AmountButtons
            amount={amount}
            onPick={(a) => {
              click();
              setPreset(a);
              setCustom('');
              setNotice(null);
            }}
          />

          <div className="upg-form">
            <CustomAmount
              value={custom}
              valid={valid}
              onChange={(digits) => {
                setCustom(digits);
                setNotice(null);
              }}
            />

            <button type="button" className="upg-upi" disabled={!valid} onClick={openUpi}>
              <QrCode />
              <span>
                <b>SCAN TO PAY VIA UPI</b>
                <small>(GPay, PhonePe, Paytm, BHIM)</small>
              </span>
              <UpiAppTiles />
            </button>

            <button
              type="button"
              className="upg-cta"
              data-testid="upgrade-donate-btn"
              disabled={!valid || busy}
              onClick={donate}
            >
              {busy ? <Loader2 className="animate-spin" /> : <Heart />}
              {busy ? 'OPENING PAYMENT...' : valid ? `DONATE ₹${amount} NOW` : 'DONATE NOW'}
            </button>
            {notice && (
              <p className="upg-hint" role="status">
                {notice}
              </p>
            )}
          </div>
        </div>
      </section>

      <p className="upg-trust">
        <Lock />
        100% Voluntary Donation • Secure via Razorpay / UPI • Supports Server Hosting, Updates &amp;
        Developer Coffee
      </p>

      <nav className="upg-dock" aria-label="Quick links">
        <button type="button" className="upg-glassbtn" onClick={go('community')}>
          <Users />
          Community Hub
        </button>
        <button type="button" className="upg-glassbtn" onClick={go('friends-chat')}>
          <MessageSquare />
          Global Chat
        </button>
        <button type="button" className="upg-glassbtn" onClick={go('community')}>
          <Handshake />
          Friends
        </button>
        <button
          type="button"
          className="upg-glassbtn"
          onClick={() => {
            click();
            setSettingsOpen(true);
          }}
        >
          <Settings />
          Settings
        </button>
      </nav>

      {settingsOpen && (
        <Suspense fallback={null}>
          <HubSettingsModal
            open
            settings={settings}
            onSave={(next) => setSettings(saveCompanionSettings(next))}
            onClose={() => setSettingsOpen(false)}
          />
        </Suspense>
      )}

      {upiOpen && (
        <div
          className="upg-modal"
          role="dialog"
          aria-modal="true"
          aria-label="Pay by UPI"
          onClick={(e) => e.target === e.currentTarget && setUpiOpen(false)}
        >
          <div>
            <button
              type="button"
              className="upg-modal-x"
              aria-label="Close"
              autoFocus
              onClick={() => setUpiOpen(false)}
            >
              <X size={18} />
            </button>
            <h3>Pay ₹{amount}</h3>
            <p>
              {PAYEE_NAME} • {UPI_ID}
            </p>
            <span className="upg-qr">
              <QRCodeSVG value={upiLink} size={208} level="M" />
            </span>
            <div className="upg-modal-actions">
              <button type="button" onClick={copyUpi}>
                {copied ? 'Copied' : 'Copy UPI ID'}
              </button>
              <a href={upiLink}>Open UPI app</a>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
