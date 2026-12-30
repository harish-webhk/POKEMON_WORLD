import React from 'react';
import {
  ArrowLeft,
  Bug,
  Heart,
  MessageSquare,
  Settings,
  Sparkles,
  Star,
  User,
  Users,
  X,
  Zap,
} from 'lucide-react';
import BackButton from '../components/BackButton.jsx';
import SupportGoalWidget from '../components/SupportGoalWidget.tsx';
import { openFeedbackModal } from '../components/FeedbackReportModal.tsx';
import { useAuth } from '../hooks/useAuth.jsx';
import { useProgression } from '../hooks/useProgression.jsx';
import { playSound } from '../services/soundManager.js';

/**
 * Dedicated "About the Dev" Page (/about) — Cyan-to-Gold Aurora Frosted-Glass Theme.
 * Introduces Harish Dev (solo indie developer, age 18) and displays the live
 * ₹2,000 monthly server support goal widget with voluntary ₹20+ Razorpay donations.
 */
export default function AboutDevPage({
  onNavigate,
  initialTotalInr = null,
  initialDonorCount = null,
  initialMonthLabel = null,
}: {
  onNavigate?: (route: string, param?: any) => void;
  initialTotalInr?: number | null;
  initialDonorCount?: number | null;
  initialMonthLabel?: string | null;
}) {
  const { activeTrainer, profile } = useAuth();
  const { progression } = useProgression();

  const rawHandle =
    profile?.username || activeTrainer?.username || activeTrainer?.displayName || 'trainer';
  const cleanHandle = String(rawHandle).replace(/^@+/, '');
  const trainerLevel = Number(progression?.level ?? profile?.level ?? activeTrainer?.level ?? 1);

  return (
    <main
      data-testid="about-dev-page"
      className="relative min-h-dvh w-full flex-1 min-w-0 bg-transparent text-white overflow-x-hidden flex flex-col justify-between"
    >
      {/* Subtle Cyan-to-Gold Aurora Top Ambient Wash */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-5"
        style={{
          background:
            'radial-gradient(ellipse at 32% 14%, rgba(34, 211, 238, 0.14), transparent 48%), radial-gradient(ellipse at 68% 18%, rgba(251, 191, 36, 0.14), transparent 50%)',
        }}
      />

      <div className="relative z-10 w-full max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 pt-3 sm:pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] flex-1 flex flex-col justify-between gap-6">
        {/* TOP COMMAND BAR */}
        <header className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Left: Global ← Back and ✕ Exit Pills */}
          <div className="flex items-center gap-2">
            <BackButton
              fallbackRoute="home"
              label="Back"
              onNavigate={onNavigate}
              className="!rounded-xl !bg-[#0d1422]/75 !backdrop-blur-md !border-white/15 hover:!border-cyan-400/50 !px-3.5 !py-2 !min-h-[44px] !text-xs sm:!text-sm !font-bold !text-slate-100 !flex-shrink-0 !whitespace-nowrap !shadow-[0_8px_24px_rgba(0,0,0,0.35)]"
            />
            <button
              type="button"
              data-testid="about-exit-btn"
              onClick={() => {
                playSound('click', { forceGesture: true });
                onNavigate?.('home');
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0d1422]/75 backdrop-blur-md border border-white/15 hover:border-rose-400/55 px-3.5 py-2 min-h-[44px] text-xs sm:text-sm font-bold text-slate-200 hover:text-white flex-shrink-0 whitespace-nowrap shadow-[0_8px_24px_rgba(0,0,0,0.35)] transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5 text-rose-300" />
              <span>Exit</span>
            </button>
          </div>

          {/* Center: Cyan-to-Gold Aurora Title */}
          <div className="hidden lg:flex items-center gap-2 font-display text-sm xl:text-base font-black uppercase tracking-[0.2em]">
            <span className="bg-gradient-to-r from-cyan-300 via-teal-200 to-amber-300 bg-clip-text text-transparent">
              POKÉMON LEGENDS — ABOUT THE DEV
            </span>
          </div>

          {/* Right: Trainer Pill, Online Status & ♥ DONATE */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[#0d1422]/75 backdrop-blur-md border border-cyan-400/45 px-3 py-1.5 min-h-[40px] shadow-[0_0_18px_rgba(34,211,238,0.18)]">
              <User className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
              <span className="text-xs font-bold text-white">
                @{cleanHandle} (Lv. {trainerLevel})
              </span>
              <Star className="w-3.5 h-3.5 fill-amber-300 text-amber-300 shrink-0" />
            </div>

            <div className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-[#0d1422]/65 backdrop-blur-md border border-white/15 px-3 py-1.5 min-h-[40px] text-xs font-bold text-slate-200">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>Online: 2,415</span>
            </div>

            <button
              type="button"
              data-testid="about-header-donate-btn"
              onClick={() => {
                playSound('click', { forceGesture: true });
                onNavigate?.('donate');
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0d1422]/75 hover:bg-rose-500/20 backdrop-blur-md border border-white/20 hover:border-rose-400/55 px-3.5 py-2 min-h-[44px] text-xs font-black uppercase tracking-wider text-white transition-colors cursor-pointer"
            >
              <Heart className="w-3.5 h-3.5 fill-rose-400 text-rose-400" />
              <span>DONATE</span>
            </button>
          </div>
        </header>

        {/* CENTER FROSTED-GLASS CYAN-TO-GOLD AURORA DEV CARD */}
        <section className="w-full max-w-2xl mx-auto my-auto">
          <article
            data-testid="about-dev-card"
            className="relative overflow-hidden rounded-3xl bg-[#0d1422]/60 backdrop-blur-md border border-white/15 ring-1 ring-inset ring-white/10 p-5 sm:p-8 text-center space-y-6 shadow-[0_12px_40px_rgba(0,0,0,0.45)]"
          >
            {/* Subtle Inner Aurora Glow */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[90%] h-44 rounded-full blur-3xl opacity-45"
              style={{
                background:
                  'linear-gradient(90deg, rgba(34,211,238,0.45) 0%, rgba(251,191,36,0.45) 100%)',
              }}
            />

            {/* Badge + Headline + Solo Dev Intro */}
            <div className="relative z-10 space-y-3.5">
              <div className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-gradient-to-r from-cyan-500/18 via-teal-400/15 to-amber-400/20 border border-cyan-300/60 shadow-[0_0_24px_rgba(34,211,238,0.22)]">
                <Zap className="w-3.5 h-3.5 text-cyan-300 fill-cyan-300/40 shrink-0" />
                <span className="text-[10px] sm:text-xs font-black uppercase tracking-[0.2em] text-amber-100">
                  SOLO INDIE DEVELOPER • AGE 18
                </span>
              </div>

              <h1 className="font-display text-3xl sm:text-5xl font-black tracking-tight text-white leading-tight inline-flex flex-wrap items-center justify-center gap-x-2">
                <span>Hey Trainers, I&apos;m</span>
                <span className="bg-gradient-to-r from-amber-200 via-yellow-300 to-amber-400 bg-clip-text text-transparent">
                  Harish Dev!
                </span>
                <Sparkles className="w-6 h-6 sm:w-7 sm:h-7 text-amber-300 inline-block -mt-3" />
              </h1>

              <p className="text-xs sm:text-[15px] text-slate-200/95 max-w-xl mx-auto leading-relaxed">
                I&apos;m an 18-year-old solo developer building Pokémon Legends from scratch—100%
                free for everyone to draft, battle, and hang out. I cover the servers and hosting
                myself, and your support helps me keep it fast and build more games like this!
              </p>
            </div>

            {/* Live ₹2,000 Monthly Support Goal Widget */}
            <div className="relative z-10">
              <SupportGoalWidget
                initialTotalInr={initialTotalInr}
                initialDonorCount={initialDonorCount}
                initialMonthLabel={initialMonthLabel}
                onNavigate={onNavigate}
              />
            </div>

            {/* Primary CTA Buttons (min-h-[46px] touch-safe) */}
            <div className="relative z-10 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-1">
              <button
                type="button"
                data-testid="about-support-cta-btn"
                onClick={() => {
                  playSound('confirm', { forceGesture: true });
                  onNavigate?.('donate');
                }}
                className="min-h-[46px] px-6 py-3 rounded-xl bg-gradient-to-r from-amber-300 via-yellow-300 to-cyan-300 hover:brightness-110 text-slate-950 font-display text-xs sm:text-sm font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-[0_0_30px_rgba(34,211,238,0.35),0_0_24px_rgba(251,191,36,0.3)] transition-all cursor-pointer"
              >
                <Heart className="w-4 h-4 fill-white text-white shrink-0" />
                <span>SUPPORT WITH A DONATION (FROM ₹20)</span>
              </button>

              <button
                type="button"
                data-testid="about-report-feedback-btn"
                onClick={() => {
                  playSound('click', { forceGesture: true });
                  openFeedbackModal();
                }}
                className="min-h-[46px] px-5 py-3 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/45 text-cyan-100 font-display text-xs sm:text-sm font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Bug className="w-4 h-4 text-cyan-300 shrink-0" />
                <span>REPORT BUG / FEEDBACK</span>
              </button>

              <button
                type="button"
                data-testid="about-back-games-btn"
                onClick={() => {
                  playSound('navigate', { forceGesture: true });
                  onNavigate?.('home');
                }}
                className="min-h-[46px] px-5 py-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/20 text-white font-display text-xs sm:text-sm font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4 text-slate-200 shrink-0" />
                <span>BACK TO GAMES</span>
              </button>
            </div>
          </article>
        </section>

        {/* SIMPLIFIED 2-PILL FROSTED BOTTOM DOCK + CREDIT FOOTER */}
        <footer className="w-full max-w-2xl mx-auto space-y-2.5 pt-1 pb-[env(safe-area-inset-bottom)]">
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
          <p className="text-center text-[11px] text-slate-400">
            Thank you for supporting independent fan game development • Harish Dev (2026)
          </p>
        </footer>
      </div>
    </main>
  );
}
