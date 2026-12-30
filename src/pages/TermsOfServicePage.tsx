import React from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Coins,
  FileText,
  Heart,
  Scale,
  ServerCrash,
  ShieldCheck,
} from 'lucide-react';
import { playSfx } from '../lib/audioEngine.ts';

export default function TermsOfServicePage({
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
      data-testid="terms-of-service-page"
      className="relative z-10 w-full min-h-[calc(100dvh-160px)] px-4 sm:px-6 pt-5 sm:pt-8 pb-24 text-slate-100"
    >
      <div className="max-w-3xl mx-auto space-y-5">
        {/* Top Utility Row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            data-testid="terms-back-to-hub-btn"
            onClick={() => handleGo('home')}
            className="inline-flex items-center gap-2 px-4 py-2 min-h-[44px] rounded-xl bg-slate-900/85 hover:bg-slate-800/90 border border-white/15 hover:border-amber-400/55 text-xs sm:text-sm font-bold text-slate-100 shadow-[0_8px_24px_rgba(0,0,0,0.35)] backdrop-blur-md transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 text-amber-300 shrink-0" />
            <span>Back to Hub</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <span
              data-testid="terms-last-updated-badge"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-500/15 border border-amber-400/45 text-[11px] font-bold uppercase tracking-wider text-amber-200"
            >
              <FileText className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              Last Updated: December 2026
            </span>
            <button
              type="button"
              onClick={() => handleGo('privacy')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-900/80 hover:bg-slate-800 border border-white/15 hover:border-cyan-300/50 text-[11px] font-bold text-slate-200 hover:text-cyan-200 transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
              Privacy Policy
            </button>
          </div>
        </div>

        {/* Main Dark-Glass Content Card */}
        <article className="rounded-2xl bg-slate-900/85 backdrop-blur-xl border border-amber-300/25 ring-1 ring-inset ring-white/10 p-6 sm:p-8 shadow-[0_20px_60px_rgba(0,0,0,0.55)] space-y-7">
          <header className="space-y-2 border-b border-white/10 pb-5">
            <div className="inline-flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.2em] text-amber-300">
              <Scale className="w-4 h-4" />
              Legal &amp; Community Guidelines
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-black tracking-wide text-white">
              Terms of Service
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              By accessing or playing Pokémon Legends, you agree to these straightforward community
              terms designed to keep the game fair, respectful, and transparent for all Trainers.
            </p>
          </header>

          {/* Section 1 */}
          <section className="space-y-2.5">
            <h2 className="flex items-center gap-2 font-display text-base sm:text-lg font-bold text-white">
              <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
              1. Unofficial Fan Project Disclaimer
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Pokémon Legends (Pokémon Draft Arena) is an independent, unofficial fan project built
              strictly for entertainment and community play. It is{' '}
              <strong className="text-slate-100">
                not affiliated with, endorsed by, sponsored by, or officially connected to Nintendo,
                Game Freak, Creatures Inc., or The Pokémon Company
              </strong>
              . All Pokémon names, characters, artwork, cries, and related trademarks remain the
              property of their respective copyright holders.
            </p>
          </section>

          {/* Section 2 */}
          <section className="space-y-2.5">
            <h2 className="flex items-center gap-2 font-display text-base sm:text-lg font-bold text-white">
              <Scale className="w-4 h-4 text-cyan-300 shrink-0" />
              2. User Conduct &amp; Fair Play
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Every Trainer is expected to play fairly and treat fellow players with respect:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-slate-300 leading-relaxed">
              <li>
                No cheating, scripting, automated bots, packet tampering, or exploiting bugs to
                manipulate battles, trades, auctions, or leaderboards.
              </li>
              <li>
                No harassment, hate speech, spam, impersonation, or abusive behavior in Friends
                Chat, public profiles, room names, or Pokémon nicknames.
              </li>
              <li>
                Accounts found violating these fair-play or community rules may have their
                multiplayer privileges restricted or their accounts suspended without prior notice.
              </li>
            </ul>
          </section>

          {/* Section 3 */}
          <section className="space-y-2.5">
            <h2 className="flex items-center gap-2 font-display text-base sm:text-lg font-bold text-white">
              <Coins className="w-4 h-4 text-yellow-300 shrink-0" />
              3. Virtual Items &amp; Progression
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              All in-game PokéCoins, Trainer XP, Poké Balls, berries, booster pack cards, badges,
              and Pokémon collected or traded within the app are virtual gameplay items with{' '}
              <strong className="text-slate-100">no real-world monetary value</strong>. Virtual
              items cannot be redeemed, sold, or exchanged for real currency, and game balance or
              progression systems may be adjusted over time to keep play enjoyable.
            </p>
          </section>

          {/* Section 4 */}
          <section className="space-y-2.5">
            <h2 className="flex items-center gap-2 font-display text-base sm:text-lg font-bold text-white">
              <Heart className="w-4 h-4 text-rose-300 shrink-0" />
              4. Voluntary Support &amp; Donations
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              All game modes in Pokémon Legends are free to play. Any contribution made through the
              Support / Donate page is completely{' '}
              <strong className="text-slate-100">optional and non-refundable</strong>, and goes
              directly toward server hosting, database costs, and ongoing indie development.
              Donations are not purchases of virtual goods and do not grant pay-to-win battle
              advantages.
            </p>
          </section>

          {/* Section 5 */}
          <section className="space-y-2.5">
            <h2 className="flex items-center gap-2 font-display text-base sm:text-lg font-bold text-white">
              <ServerCrash className="w-4 h-4 text-sky-300 shrink-0" />
              5. Service Availability
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Pokémon Legends is provided on an <strong className="text-slate-100">&ldquo;as is&rdquo;</strong>{' '}
              and <strong className="text-slate-100">&ldquo;as available&rdquo;</strong> basis
              without warranties of any kind. While we work hard to keep servers fast and stable,
              we cannot guarantee uninterrupted uptime, permanent preservation of every season or
              feature, or error-free operation across all browsers and devices.
            </p>
          </section>
        </article>
      </div>
    </main>
  );
}
