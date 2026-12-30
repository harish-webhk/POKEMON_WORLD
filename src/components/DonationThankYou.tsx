import React, { useEffect, useRef } from 'react';
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  Heart,
  MessageSquare,
  Settings,
  Sparkles,
  User,
  Users,
  X,
  Zap,
} from 'lucide-react';
import BackButton from './BackButton.jsx';
import type { VerifiedDonation } from '../lib/razorpay.ts';
import { playSound } from '../services/soundManager.js';

const GENGAR_ART =
  'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/94.png';
const LUCARIO_ART =
  'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/448.png';

const CONFIRMATION_FEATURES = [
  'All 12+ Game Modes Active',
  'PokéDraft & PokéAuction',
  'Arena 3D & Gauntlet',
  'Friends Hub & Direct Challenges',
];

export function resolveSupporterBadge(amountInr: number): {
  tier: 'supporter' | 'patron' | 'founder';
  label: string;
  accentClass: string;
} {
  const amt = Number(amountInr || 0);
  if (amt >= 100) {
    return {
      tier: 'founder',
      label: '★ FOUNDER SUPPORTER BADGE',
      accentClass:
        'from-amber-300/25 via-yellow-400/20 to-rose-400/25 border-amber-300/75 text-amber-200',
    };
  }
  if (amt >= 50) {
    return {
      tier: 'patron',
      label: '★ PATRON SUPPORTER BADGE',
      accentClass:
        'from-amber-400/20 via-yellow-300/15 to-cyan-400/20 border-amber-400/65 text-amber-200',
    };
  }
  return {
    tier: 'supporter',
    label: '★ SUPPORTER BADGE',
    accentClass:
      'from-emerald-400/20 via-teal-400/15 to-amber-300/20 border-emerald-400/60 text-emerald-200',
  };
}

export default function DonationThankYou({
  verifiedDonation,
  isLoggedIn = false,
  trainerHandle = 'trainer',
  trainerLevel = 1,
  onNavigate,
}: {
  verifiedDonation: VerifiedDonation;
  isLoggedIn?: boolean;
  trainerHandle?: string;
  trainerLevel?: number;
  onNavigate?: (route: string, param?: any) => void;
}) {
  const confettiFiredRef = useRef(false);

  // One-shot celebratory confetti burst (respects reduced motion & safe in SSR)
  useEffect(() => {
    if (confettiFiredRef.current || typeof window === 'undefined') return;
    if (
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    confettiFiredRef.current = true;
    import('canvas-confetti')
      .then((mod) => {
        const fire = mod?.default || mod;
        if (typeof fire !== 'function') return;
        fire({
          particleCount: 90,
          spread: 78,
          origin: { y: 0.58 },
          colors: ['#F59E0B', '#FDE047', '#FB7185', '#38BDF8', '#34D399'],
        });
        setTimeout(() => {
          fire({
            particleCount: 45,
            angle: 60,
            spread: 55,
            origin: { x: 0.15, y: 0.65 },
            colors: ['#F59E0B', '#FDE047', '#FB7185'],
          });
          fire({
            particleCount: 45,
            angle: 120,
            spread: 55,
            origin: { x: 0.85, y: 0.65 },
            colors: ['#38BDF8', '#34D399', '#FDE047'],
          });
        }, 260);
      })
      .catch(() => {});
  }, []);

  const amountInr = Number(verifiedDonation.amount_inr || 50);
  const badge = resolveSupporterBadge(amountInr);
  const cleanHandle = String(trainerHandle || 'trainer').replace(/^@+/, '');

  return (
    <main
      data-testid="donation-thank-you-screen"
      className="relative min-h-dvh w-full flex-1 min-w-0 bg-transparent text-white overflow-x-hidden flex flex-col justify-between"
    >
      <div className="relative z-10 w-full max-w-[1520px] mx-auto px-3 sm:px-6 lg:px-8 pt-3 sm:pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] flex-1 flex flex-col justify-between gap-5">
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
              data-testid="thankyou-exit-btn"
              onClick={() => {
                playSound('click', { forceGesture: true });
                onNavigate?.('home');
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0d1422]/65 backdrop-blur-md border border-white/15 hover:border-rose-400/55 hover:text-white px-3 py-1.5 min-h-[40px] text-xs sm:text-sm font-bold text-slate-200 flex-shrink-0 whitespace-nowrap shadow-[0_8px_24px_rgba(0,0,0,0.35)] transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Exit</span>
            </button>
          </div>

          <div className="inline-flex items-center gap-2 rounded-xl bg-[#0d1422]/65 backdrop-blur-md border border-white/15 px-3 py-1.5 min-h-[40px] shadow-[0_8px_24px_rgba(0,0,0,0.35)]">
            <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-white/10 border border-white/15 flex items-center justify-center text-slate-200 shrink-0">
              <User className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </div>
            <div className="leading-tight text-left">
              <div className="text-[11px] sm:text-xs font-bold text-white">
                @{cleanHandle} (Lv. {trainerLevel})
              </div>
              <div className="text-[10px] font-semibold text-emerald-300 inline-flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span>Online: 2,415</span>
              </div>
            </div>
          </div>
        </header>

        {/* CENTER CELEBRATION STAGE WITH CHEERING GENGAR & LUCARIO */}
        <section
          aria-label="Donation Verified Celebration"
          className="relative w-full max-w-xl mx-auto px-1 sm:px-0 my-auto pt-2"
        >
          {/* Mobile & Tablet (< 1024px) Tucked Mini Cheering Peek Behind Card */}
          <div
            aria-hidden="true"
            className="lg:hidden pointer-events-none select-none flex items-end justify-center gap-8 -mb-5 relative z-0 opacity-90 overflow-hidden"
          >
            <img
              src={GENGAR_ART}
              alt=""
              className="w-20 h-20 sm:w-24 sm:h-24 object-contain -rotate-6 drop-shadow-[0_10px_22px_rgba(124,58,237,0.5)]"
            />
            <img
              src={LUCARIO_ART}
              alt=""
              className="w-20 h-20 sm:w-24 sm:h-24 object-contain rotate-6 drop-shadow-[0_10px_22px_rgba(56,189,248,0.5)]"
            />
          </div>

          {/* Desktop (1024px+) Cheering Gengar on Left Edge */}
          <div
            aria-hidden="true"
            className="hidden lg:block pointer-events-none select-none absolute -left-48 xl:-left-52 top-4 w-56 xl:w-64 z-0"
          >
            <img
              src={GENGAR_ART}
              alt=""
              className="w-full h-auto object-contain -rotate-6 drop-shadow-[0_18px_36px_rgba(124,58,237,0.6)]"
            />
            <Heart className="w-5 h-5 fill-rose-400 text-rose-300 absolute top-1 right-10 animate-bounce drop-shadow-[0_0_12px_rgba(251,113,133,0.85)]" />
            <Sparkles className="w-5 h-5 text-amber-300 absolute top-12 left-4 animate-pulse" />
          </div>

          {/* Desktop (1024px+) Cheering Lucario on Right Edge */}
          <div
            aria-hidden="true"
            className="hidden lg:block pointer-events-none select-none absolute -right-48 xl:-right-52 top-2 w-56 xl:w-64 z-0"
          >
            <img
              src={LUCARIO_ART}
              alt=""
              className="w-full h-auto object-contain rotate-6 drop-shadow-[0_18px_36px_rgba(56,189,248,0.55)]"
            />
            <Sparkles className="w-6 h-6 text-amber-300 absolute top-2 left-6 animate-pulse drop-shadow-[0_0_14px_rgba(251,191,36,0.9)]" />
            <Sparkles className="w-4 h-4 text-yellow-200 absolute top-16 right-4 opacity-90" />
          </div>

          {/* Center Frosted-Glass Celebration Card */}
          <article
            data-testid="donation-thank-you-card"
            className="relative z-10 rounded-2xl bg-[#0d1422]/75 backdrop-blur-md border border-amber-400/50 max-w-xl w-full mx-auto p-6 sm:p-8 text-center space-y-5 shadow-[0_0_54px_rgba(251,191,36,0.24),0_20px_60px_rgba(0,0,0,0.62)]"
          >
            {/* Floating Top Pill */}
            <div className="flex justify-center">
              <span className="inline-flex items-center gap-1.5 px-4 py-1 rounded-full bg-gradient-to-r from-rose-500/25 via-amber-400/25 to-rose-500/25 border border-amber-300/60 text-[11px] font-black uppercase tracking-[0.16em] text-amber-200 shadow-[0_0_20px_rgba(251,191,36,0.3)]">
                <Heart className="w-3.5 h-3.5 fill-rose-400 text-rose-300" />
                <span>SUPPORTER UNLOCKED</span>
              </span>
            </div>

            {/* Headline & Verified Subtitle */}
            <div className="space-y-2.5">
              <h1 className="font-display text-2xl sm:text-4xl font-black uppercase tracking-wide bg-gradient-to-r from-amber-200 via-yellow-300 to-amber-400 bg-clip-text text-transparent drop-shadow-[0_4px_20px_rgba(251,191,36,0.28)] leading-tight">
                THANK YOU, TRAINER! ♥
              </h1>

              <p className="text-xs sm:text-sm text-slate-200/95 leading-relaxed max-w-lg mx-auto">
                Harish Dev &amp; the Pokémon Legends crew appreciate your{' '}
                <strong className="font-mono-num text-amber-300 font-black">
                  ₹{amountInr}
                </strong>{' '}
                support! Every mode is already 100% free—now go tear up the lobby!
              </p>
            </div>

            {/* Cosmetic Supporter Badge Preview Card */}
            <div
              data-testid="supporter-badge-preview"
              className={`rounded-2xl bg-gradient-to-r ${badge.accentClass} border p-4 space-y-1.5 shadow-[0_0_24px_rgba(251,191,36,0.16)]`}
            >
              <div className="inline-flex items-center justify-center gap-2 font-display text-sm sm:text-base font-black uppercase tracking-wider">
                <Award className="w-5 h-5 text-amber-300 shrink-0" />
                <span>{badge.label}</span>
              </div>
              <p
                data-testid="supporter-badge-caption"
                className="text-xs text-slate-200 font-medium"
              >
                {isLoggedIn
                  ? 'Equipped to your Trainer Profile & Friends Hub!'
                  : 'Thank you for fueling our servers!'}
              </p>
              <div className="text-[10px] font-mono text-slate-300/90 pt-0.5">
                Verified Payment ID: {verifiedDonation.razorpay_payment_id}
              </div>
            </div>

            {/* Feature Confirmation Row */}
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-left text-xs text-slate-100">
              {CONFIRMATION_FEATURES.map((feat) => (
                <li
                  key={feat}
                  className="flex items-center gap-2 rounded-xl bg-white/[0.04] border border-white/10 px-3 py-2 font-medium"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{feat}</span>
                </li>
              ))}
            </ul>

            {/* Two Energetic CTA Buttons */}
            <div className="flex flex-col sm:flex-row gap-3 w-full pt-1">
              <button
                type="button"
                data-testid="thankyou-play-arena-btn"
                onClick={() => {
                  playSound('navigate', { forceGesture: true });
                  onNavigate?.('arena-3d');
                }}
                className="flex-1 min-h-[48px] px-5 py-3 rounded-xl bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 hover:brightness-110 text-slate-950 font-display text-xs sm:text-sm font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-[0_0_26px_rgba(251,191,36,0.48)] transition-all cursor-pointer"
              >
                <Zap className="w-4 h-4 fill-slate-950 shrink-0" />
                <span>PLAY ARENA 3D NOW</span>
              </button>

              <button
                type="button"
                data-testid="thankyou-back-hub-btn"
                onClick={() => {
                  playSound('navigate', { forceGesture: true });
                  onNavigate?.('home');
                }}
                className="flex-1 min-h-[48px] px-5 py-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/20 text-white font-display text-xs sm:text-sm font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4 shrink-0" />
                <span>BACK TO HUB</span>
              </button>
            </div>
          </article>

          {/* Footer Line */}
          <p className="mt-4 text-center text-[11px] sm:text-xs text-slate-300/95 px-2">
            Thank you for supporting independent fan game development • Hosted with love by Harish Dev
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
    </main>
  );
}
