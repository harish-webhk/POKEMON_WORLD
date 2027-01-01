import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AuthProvider } from '../src/hooks/useAuth.jsx';
import { PokemonStorageProvider } from '../src/hooks/usePokemonStorage.jsx';
import { ProgressionProvider } from '../src/hooks/useProgression.jsx';
import { ProPassProvider } from '../src/context/ProPassContext.tsx';
import GameHomePage from '../src/pages/GameHomePage.jsx';
import DonatePage, { DONATION_PRESETS } from '../src/pages/Donate.tsx';
import DonationThankYou, { resolveSupporterBadge } from '../src/components/DonationThankYou.tsx';
import UpgradePage from '../src/pages/Upgrade.tsx';
import AdminPanel from '../src/pages/AdminPanel.tsx';
import GlobalRouteNavGuard from '../src/components/GlobalRouteNavGuard.tsx';
import {
  MIN_DONATION_INR,
  RAZORPAY_CHECKOUT_SCRIPT_URL,
  startDonationCheckout,
  verifyDonationByPaymentId,
} from '../src/lib/razorpay.ts';
import { buildPathForRoute, parseHashRoute } from '../src/utils/routing.js';
import { buildRouteSeo } from '../src/utils/seo.js';
import { resolveFallbackDestination } from '../src/hooks/useNavigationHistory.jsx';

function wrapWithProviders(node, { initialAdmin = false } = {}) {
  return React.createElement(
    AuthProvider,
    null,
    React.createElement(
      ProgressionProvider,
      null,
      React.createElement(
        PokemonStorageProvider,
        null,
        React.createElement(ProPassProvider, { initialAdmin }, node)
      )
    )
  );
}

describe('Pokémon Legends — 100% Free Edition + Voluntary Donation (/donate) & Global Navigation', () => {
  it('routes /donate and /upgrade to their own screens', () => {
    expect(parseHashRoute('/donate')).toEqual({
      route: 'donate',
      pokemonId: null,
      roomId: null,
    });
    expect(parseHashRoute('/upgrade')).toEqual({
      route: 'upgrade',
      pokemonId: null,
      roomId: null,
    });
    expect(buildPathForRoute('donate')).toBe('/donate');
    expect(buildPathForRoute('upgrade')).toBe('/upgrade');
    expect(resolveFallbackDestination('donate')).toEqual({ route: 'home', param: null });

    const seo = buildRouteSeo('donate');
    expect(seo.title).toContain('Support PokéDropIn');
    expect(seo.canonicalUrl).toContain('/donate');
  });

  it('removes all paywalls and PRO lock badges from Homepage Hub and shows glowing ♥ DONATE pill', () => {
    const homeHtml = renderToStaticMarkup(
      wrapWithProviders(React.createElement(GameHomePage, { onNavigate: () => {} }))
    );

    expect(homeHtml).toContain('data-testid="home-donate-btn"');
    expect(homeHtml).toContain('DONATE');
    expect(homeHtml).not.toContain('GO PRO');
    expect(homeHtml).not.toContain('Requires Pro Pass');
    expect(homeHtml).not.toContain('profile-pro-lock-badge');
    expect(homeHtml).not.toContain('data-pro-locked="true"');

    // All modes remain openly accessible
    expect(homeHtml).toContain('POKÉDRAFT // COMPETITIVE');
    expect(homeHtml).toContain('POKÉAUCTION // LIVE BIDDING');
    expect(homeHtml).toContain('data-testid="home-trainer-profile-btn"');
    expect(homeHtml).toContain('MUSIC &amp; SFX');
    expect(homeHtml).toContain('FRIENDS HUB');
    expect(homeHtml).toContain('SETTINGS');
    expect(homeHtml).not.toContain('COMMUNITY HUB');
    expect(homeHtml).not.toContain('GLOBAL CHAT');
  });

  it('renders dedicated /donate page with peeking Gengar & Lucario, 100% FREE checkmarks, ₹20–₹150 presets (₹50 popular default), custom input, UPI strip, and Back/Exit controls', () => {
    expect(DONATION_PRESETS.map((p) => p.amount)).toEqual([20, 30, 40, 50, 100, 150]);
    expect(DONATION_PRESETS.find((p) => p.popular)?.amount).toBe(50);

    const html = renderToStaticMarkup(
      wrapWithProviders(React.createElement(DonatePage, { onNavigate: () => {} }))
    );

    expect(html).toContain('data-testid="donate-page"');
    expect(html).toContain('Back to Hub');
    expect(html).toContain('Exit');
    expect(html).toContain('SUPPORT POKÉDROPIN');
    expect(html).toContain('COMMUNITY SUPPORTED');

    // Peeking Gengar (#94) and Lucario (#448) with pointer-events-none
    expect(html).toContain('/official-artwork/94.png');
    expect(html).toContain('/official-artwork/448.png');
    expect(html).toContain('pointer-events-none');

    // Centered card content
    expect(html).toContain('SUPPORT &amp; DONATE • PAY WHAT YOU WANT');
    expect(html).toContain('EVERYTHING IS');
    expect(html).toContain('100% FREE');
    expect(html).toContain('All 12+ Game Modes');
    expect(html).toContain('PokéDraft &amp; PokéAuction');
    expect(html).toContain('Trainer Profile &amp; Levels');
    expect(html).toContain('Friends Hub &amp; Direct Challenges');
    expect(html).toContain('Online Matches with Friends');
    expect(html).toContain('Arena 3D &amp; Gauntlet');

    // Preset pills & default ₹50 selection
    for (const amt of [20, 30, 40, 50, 100, 150]) {
      expect(html).toContain(`data-testid="donate-preset-${amt}"`);
      expect(html).toContain(`₹${amt}`);
    }
    expect(html).toContain('POPULAR');
    expect(html).toContain('Custom Amount (min ₹20)');
    expect(html).toContain('SCAN TO PAY VIA UPI');
    expect(html).toContain('GPay');
    expect(html).toContain('PhonePe');
    expect(html).toContain('Paytm');
    expect(html).toContain('BHIM');
    expect(html).toContain('DONATE ₹50 NOW');
    expect(html).toContain('100% Voluntary Donation');

    // Mobile responsiveness checks
    expect(html).toContain('min-h-dvh');
    expect(html).toContain('overflow-x-hidden');
    expect(html).toContain('grid-cols-3 sm:grid-cols-6');
    expect(html).toContain('min-h-[44px]');
    expect(html).toContain('hidden lg:block');
    expect(html).toContain('text-base');
    expect(html).toContain('grid-cols-2');
    expect(html).toContain('safe-area-inset-bottom');
  });

  it('renders /upgrade with the amounts, ₹50 chosen, and no made-up online count', () => {
    const html = renderToStaticMarkup(
      wrapWithProviders(React.createElement(UpgradePage, { onNavigate: () => {} }))
    );
    expect(html).toContain('CHOOSE YOUR TRAINER EDITION');
    for (const amt of [20, 30, 40, 50, 100, 150]) {
      expect(html).toContain(`data-testid="upgrade-amount-${amt}"`);
    }
    expect(html).toContain('DONATE ₹50 NOW');
    expect(html).not.toContain('2,415');
  });

  it('enforces minimum ₹20 voluntary donation in startDonationCheckout helper', async () => {
    expect(MIN_DONATION_INR).toBe(20);
    expect(RAZORPAY_CHECKOUT_SCRIPT_URL).toBe('https://checkout.razorpay.com/v1/checkout.js');

    const tooLow = await startDonationCheckout({ amountInr: 10 });
    expect(tooLow.ok).toBe(false);
    expect(tooLow.error).toContain('₹20');

    const nonInt = await startDonationCheckout({ amountInr: 25.5 });
    expect(nonInt.ok).toBe(false);
  });

  it('renders GlobalRouteNavGuard only for missing Back/Exit controls without duplicating on Home or Donate', () => {
    expect(
      renderToStaticMarkup(
        React.createElement(GlobalRouteNavGuard, { route: 'home', onNavigate: () => {} })
      )
    ).toBe('');
    expect(
      renderToStaticMarkup(
        React.createElement(GlobalRouteNavGuard, { route: 'donate', onNavigate: () => {} })
      )
    ).toBe('');

    const pokedexGuard = renderToStaticMarkup(
      React.createElement(GlobalRouteNavGuard, { route: 'pokedex', onNavigate: () => {} })
    );
    expect(pokedexGuard).toContain('data-testid="global-exit-btn"');
    expect(pokedexGuard).not.toContain('Back');

    const setupGuard = renderToStaticMarkup(
      React.createElement(GlobalRouteNavGuard, { route: 'setup', onNavigate: () => {} })
    );
    expect(setupGuard).toContain('Back');
    expect(setupGuard).toContain('Exit');
  });

  it('keeps /admin protected for non-admins and renders ★ ADMIN pill only for creator admins', () => {
    const deniedHtml = renderToStaticMarkup(
      wrapWithProviders(React.createElement(AdminPanel, { onNavigate: () => {} }), {
        initialAdmin: false,
      })
    );
    expect(deniedHtml).toContain('data-testid="admin-access-denied"');

    const regularHome = renderToStaticMarkup(
      wrapWithProviders(React.createElement(GameHomePage, { onNavigate: () => {} }), {
        initialAdmin: false,
      })
    );
    expect(regularHome).not.toContain('data-testid="home-admin-pill"');

    const adminHome = renderToStaticMarkup(
      wrapWithProviders(React.createElement(GameHomePage, { onNavigate: () => {} }), {
        initialAdmin: true,
      })
    );
    expect(adminHome).toContain('data-testid="home-admin-pill"');
    expect(adminHome).toContain('data-testid="home-donate-btn"');
  });

  it('includes Migration 054 (public.donations + player_profiles supporter flair) and Donation Edge Functions with ₹20+ validation & HMAC checks', () => {
    const sql054 = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/054_donations.sql'),
      'utf8'
    );
    expect(sql054).toContain('CREATE TABLE IF NOT EXISTS public.donations');
    expect(sql054).toContain('amount_inr INTEGER NOT NULL CHECK (amount_inr >= 20)');
    expect(sql054).toContain('Users can view own donations');
    expect(sql054).toContain('ALTER TABLE public.player_profiles');
    expect(sql054).toContain('supporter_tier');
    expect(sql054).toContain('total_donated_inr');
    expect(sql054).not.toMatch(/public\.profiles\b/);

    const createFn = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/functions/create-donation-order/index.ts'),
      'utf8'
    );
    expect(createFn).toContain('Number.isInteger(amountInr)');
    expect(createFn).toContain('https://api.razorpay.com/v1/orders');
    expect(createFn).toContain('voluntary_donation');
    expect(createFn).toContain("'donations'");

    const verifyFn = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/functions/verify-donation-payment/index.ts'),
      'utf8'
    );
    expect(verifyFn).toContain('x-razorpay-signature');
    expect(verifyFn).toContain('RAZORPAY_WEBHOOK_SECRET');
    expect(verifyFn).toContain('RAZORPAY_KEY_SECRET');
    expect(verifyFn).toContain('SHA-256');
    expect(verifyFn).toContain('order.paid');
    expect(verifyFn).toContain('supporter_tier');
    expect(verifyFn).toContain('player_profiles');

    const lookupFn = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/functions/get-verified-donation/index.ts'),
      'utf8'
    );
    expect(lookupFn).toContain(".eq('razorpay_payment_id', paymentId)");
    expect(lookupFn).toContain(".eq('status', 'paid')");
    expect(lookupFn).toContain('verified: true');
  });

  it('enforces strict anti-spoofing on /donate?thanks=true and renders verified DonationThankYou screen with badge tiers & confetti', async () => {
    expect(resolveSupporterBadge(20).label).toBe('★ SUPPORTER BADGE');
    expect(resolveSupporterBadge(49).label).toBe('★ SUPPORTER BADGE');
    expect(resolveSupporterBadge(50).label).toBe('★ PATRON SUPPORTER BADGE');
    expect(resolveSupporterBadge(99).label).toBe('★ PATRON SUPPORTER BADGE');
    expect(resolveSupporterBadge(100).label).toBe('★ FOUNDER SUPPORTER BADGE');

    // Empty / invalid payment IDs are always rejected
    expect((await verifyDonationByPaymentId('')).verified).toBe(false);
    expect((await verifyDonationByPaymentId('fake')).verified).toBe(false);

    // Unpaid ('created' or 'failed') donation is strictly blocked from showing Thank You screen
    const unpaidHtml = renderToStaticMarkup(
      wrapWithProviders(
        React.createElement(DonatePage, {
          onNavigate: () => {},
          initialVerifiedDonation: {
            verified: true,
            status: 'created',
            razorpay_payment_id: 'pay_spoof123',
            amount_inr: 50,
          },
        })
      )
    );
    expect(unpaidHtml).toContain('data-testid="donate-page"');
    expect(unpaidHtml).not.toContain('data-testid="donation-thank-you-screen"');

    // Verified paid donation renders full Thank You screen cleanly
    const verifiedPaid = {
      verified: true,
      status: 'paid',
      razorpay_payment_id: 'pay_verified9988',
      razorpay_order_id: 'order_verified1122',
      amount_inr: 50,
      supporter_tier: 'patron',
    };
    const verifiedHtml = renderToStaticMarkup(
      wrapWithProviders(
        React.createElement(DonatePage, {
          onNavigate: () => {},
          initialVerifiedDonation: verifiedPaid,
        })
      )
    );
    expect(verifiedHtml).toContain('data-testid="donation-thank-you-screen"');
    expect(verifiedHtml).toContain('SUPPORTER UNLOCKED');
    expect(verifiedHtml).toContain('THANK YOU, TRAINER! ♥');
    expect(verifiedHtml).toContain('Harish Dev &amp; the PokéDropIn crew appreciate your');
    expect(verifiedHtml).toContain('₹50');
    expect(verifiedHtml).toContain('★ PATRON SUPPORTER BADGE');
    expect(verifiedHtml).toContain('Thank you for fueling our servers!');
    expect(verifiedHtml).toContain('pay_verified9988');
    expect(verifiedHtml).toContain('PLAY ARENA 3D NOW');
    expect(verifiedHtml).toContain('BACK TO HUB');
    expect(verifiedHtml).toContain('Hosted with love by Harish Dev');
    expect(verifiedHtml).toContain('hidden lg:block pointer-events-none select-none');

    // Logged-in trainer sees profile & chat badge equipped caption
    const loggedInHtml = renderToStaticMarkup(
      React.createElement(DonationThankYou, {
        verifiedDonation: { ...verifiedPaid, amount_inr: 150 },
        isLoggedIn: true,
        trainerHandle: 'shenron',
        trainerLevel: 9,
        onNavigate: () => {},
      })
    );
    expect(loggedInHtml).toContain('★ FOUNDER SUPPORTER BADGE');
    expect(loggedInHtml).toContain('Equipped to your Trainer Profile &amp; Friends Hub!');
  });
});
