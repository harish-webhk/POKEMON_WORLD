import React from 'react';
import {
  ArrowLeft,
  Baby,
  CreditCard,
  Database,
  FileText,
  Mail,
  Server,
  ShieldCheck,
} from 'lucide-react';
import { playSfx } from '../lib/audioEngine.ts';

const SUPPORT_EMAIL = 'support@pokemonlegends.app';

export default function PrivacyPolicyPage({
  onNavigate,
}: {
  onNavigate?: (route: string, param?: any) => void;
}) {
  const handleGo = (route: string) => {
    playSfx('sfx-ui-select', { forceGesture: true });
    onNavigate?.(route);
  };

  return (
    <main
      data-testid="privacy-policy-page"
      className="relative z-10 w-full min-h-[calc(100dvh-160px)] px-4 sm:px-6 pt-5 sm:pt-8 pb-24 text-slate-100"
    >
      <div className="max-w-3xl mx-auto space-y-5">
        {/* Top Utility Row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            data-testid="privacy-back-to-hub-btn"
            onClick={() => handleGo('home')}
            className="inline-flex items-center gap-2 px-4 py-2 min-h-[44px] rounded-xl bg-slate-900/85 hover:bg-slate-800/90 border border-white/15 hover:border-cyan-400/55 text-xs sm:text-sm font-bold text-slate-100 shadow-[0_8px_24px_rgba(0,0,0,0.35)] backdrop-blur-md transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 text-cyan-300 shrink-0" />
            <span>Back to Hub</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <span
              data-testid="privacy-last-updated-badge"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-cyan-500/15 border border-cyan-400/45 text-[11px] font-bold uppercase tracking-wider text-cyan-200"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
              Last Updated: December 2026
            </span>
            <button
              type="button"
              onClick={() => handleGo('terms')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-900/80 hover:bg-slate-800 border border-white/15 hover:border-amber-300/50 text-[11px] font-bold text-slate-200 hover:text-amber-200 transition-colors cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              Terms of Service
            </button>
          </div>
        </div>

        {/* Main Dark-Glass Content Card */}
        <article className="rounded-2xl bg-slate-900/85 backdrop-blur-xl border border-cyan-300/25 ring-1 ring-inset ring-white/10 p-6 sm:p-8 shadow-[0_20px_60px_rgba(0,0,0,0.55)] space-y-7">
          <header className="space-y-2 border-b border-white/10 pb-5">
            <div className="inline-flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.2em] text-cyan-300">
              <ShieldCheck className="w-4 h-4" />
              Legal &amp; Trust Center
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-black tracking-wide text-white">
              Privacy Policy
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              This Privacy Policy explains in plain English what information Pokémon Legends
              collects, how we use it to keep your Trainer profile and battles running smoothly,
              and how you can request access to or deletion of your data.
            </p>
          </header>

          {/* Section 1 */}
          <section className="space-y-2.5">
            <h2 className="flex items-center gap-2 font-display text-base sm:text-lg font-bold text-white">
              <Database className="w-4 h-4 text-cyan-300 shrink-0" />
              1. Information We Collect
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              We collect only the minimum information needed to provide gameplay features and
              save your progress across devices:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-slate-300 leading-relaxed">
              <li>
                <strong className="text-slate-100">Account Details:</strong> Your email address
                and chosen Trainer username when you create a registered account (or an anonymous
                session ID if playing as a guest).
              </li>
              <li>
                <strong className="text-slate-100">Gameplay Data:</strong> Your Pokédex
                discoveries, caught and traded Pokémon, active 6-Pokémon squad, Trainer XP,
                milestones, daily progress, and match history.
              </li>
              <li>
                <strong className="text-slate-100">Essential Local Storage &amp; Cookies:</strong>{' '}
                We use browser <code className="text-cyan-200">localStorage</code> and essential
                session cookies strictly to keep you signed in, remember your{' '}
                <code className="text-cyan-200">BGM</code> / <code className="text-cyan-200">SFX</code>{' '}
                audio preferences, and preserve local game state between visits. We do not run
                third-party ad trackers.
              </li>
            </ul>
          </section>

          {/* Section 2 */}
          <section className="space-y-2.5">
            <h2 className="flex items-center gap-2 font-display text-base sm:text-lg font-bold text-white">
              <CreditCard className="w-4 h-4 text-emerald-300 shrink-0" />
              2. Payments &amp; Donations
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Pokémon Legends is free to play. Any voluntary support donations are processed
              exclusively through external payment providers (such as{' '}
              <strong className="text-slate-100">UPI</strong>,{' '}
              <strong className="text-slate-100">Razorpay</strong>, or{' '}
              <strong className="text-slate-100">Ko-fi</strong>). This application{' '}
              <strong className="text-emerald-200">
                never collects, views, or stores your credit/debit card numbers, CVV codes, UPI
                PINs, or banking credentials
              </strong>
              . We only store non-sensitive order/payment confirmation IDs and aggregate monthly
              support totals to display the community server goal.
            </p>
          </section>

          {/* Section 3 */}
          <section className="space-y-2.5">
            <h2 className="flex items-center gap-2 font-display text-base sm:text-lg font-bold text-white">
              <Server className="w-4 h-4 text-amber-300 shrink-0" />
              3. Third-Party Infrastructure
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              We rely on trusted infrastructure providers to run the application reliably:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-slate-300 leading-relaxed">
              <li>
                <strong className="text-slate-100">Supabase:</strong> Provides user
                authentication, PostgreSQL database storage, Row-Level Security, and real-time
                multiplayer room synchronization.
              </li>
              <li>
                <strong className="text-slate-100">Vercel &amp; Netlify:</strong> Hosts and delivers the
                static web application and handles standard web traffic routing.
              </li>
              <li>
                <strong className="text-slate-100">PokéAPI:</strong> Supplies public Pokémon
                species metadata, moves, cries, and official artwork sprites. No personal user
                data is sent to PokéAPI.
              </li>
            </ul>
          </section>

          {/* Section 4 */}
          <section className="space-y-2.5">
            <h2 className="flex items-center gap-2 font-display text-base sm:text-lg font-bold text-white">
              <Mail className="w-4 h-4 text-sky-300 shrink-0" />
              4. Data Rights &amp; Account Deletion
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              <strong className="text-slate-100">
                We never sell, rent, or trade your personal information to anyone.
              </strong>{' '}
              You may request a copy of the data linked to your Trainer account, ask for
              corrections, or request permanent deletion of your account and associated records at
              any time by contacting us at{' '}
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="text-cyan-300 hover:text-amber-300 underline underline-offset-2 font-semibold transition-colors"
              >
                {SUPPORT_EMAIL}
              </a>
              . Please include your registered email or Trainer username so we can verify ownership
              and complete your request promptly.
            </p>
          </section>

          {/* Section 5 */}
          <section className="space-y-2.5">
            <h2 className="flex items-center gap-2 font-display text-base sm:text-lg font-bold text-white">
              <Baby className="w-4 h-4 text-rose-300 shrink-0" />
              5. Children&apos;s Privacy
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Users under the age of 13 should not create an account or submit personal
              information (such as an email address) without verifiable consent from a parent or
              legal guardian. If you believe a child under 13 has provided personal data without
              parental consent, please email{' '}
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="text-cyan-300 hover:text-amber-300 underline underline-offset-2 font-semibold transition-colors"
              >
                {SUPPORT_EMAIL}
              </a>{' '}
              and we will promptly remove the account and associated data.
            </p>
          </section>
        </article>
      </div>
    </main>
  );
}
