import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { AuthProvider } from '../src/hooks/useAuth.jsx';
import { ProgressionProvider } from '../src/hooks/useProgression.jsx';
import SupportGoalWidget, {
  MONTHLY_SUPPORT_GOAL_INR,
  computeMonthlyFundingPercent,
} from '../src/components/SupportGoalWidget.tsx';
import AboutDevPage from '../src/pages/AboutDev.tsx';
import { buildPathForRoute, parseAppLocation } from '../src/utils/routing.js';
import { buildRouteSeo } from '../src/utils/seo.js';

function readWorkspaceFile(relPath) {
  return readFileSync(resolve(process.cwd(), relPath), 'utf8');
}

describe('About the Dev (/about) & Live ₹2,000 Monthly Support Widget', () => {
  it('defines a secure SECURITY DEFINER monthly donation RPC migration for anon and authenticated users', () => {
    const sql = readWorkspaceFile('supabase/migrations/055_monthly_donation_total.sql');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.get_monthly_donation_total()');
    expect(sql).toContain('SECURITY DEFINER');
    expect(sql).toContain("WHERE status = 'paid'");
    expect(sql).toContain('Asia/Kolkata');
    expect(sql).toContain(
      'GRANT EXECUTE ON FUNCTION public.get_monthly_donation_total() TO anon, authenticated;'
    );
  });

  it('routes /about cleanly and defines About Dev SEO metadata', () => {
    expect(parseAppLocation('/about', '').route).toBe('about');
    expect(parseAppLocation('/about-dev', '').route).toBe('about');
    expect(parseAppLocation('/dev', '').route).toBe('about');
    expect(buildPathForRoute('about')).toBe('/about');

    const seo = buildRouteSeo('about');
    expect(seo.title).toContain('Harish Dev');
    expect(seo.canonicalUrl).toContain('/about');
  });

  it('computes funding percentages accurately and renders the Cyan-to-Gold SupportGoalWidget', () => {
    expect(MONTHLY_SUPPORT_GOAL_INR).toBe(2000);
    expect(computeMonthlyFundingPercent(0)).toBe(0);
    expect(computeMonthlyFundingPercent(1320)).toBe(66);
    expect(computeMonthlyFundingPercent(2000)).toBe(100);
    expect(computeMonthlyFundingPercent(3500)).toBe(100);

    const html = renderToStaticMarkup(
      React.createElement(SupportGoalWidget, {
        initialTotalInr: 1320,
        initialDonorCount: 14,
        initialMonthLabel: 'December',
        onNavigate: () => {},
      })
    );

    expect(html).toContain('data-testid="support-goal-widget"');
    expect(html).toContain('Help keep Pokémon Legends free');
    expect(html).toContain('Built solo by an 18-year-old dev. I cover the servers myself.');
    expect(html).toContain('December');
    expect(html).toContain('₹1,320');
    expect(html).toContain('₹2,000');
    expect(html).toContain('66% Funded');
    expect(html).toContain('Fast Online Servers &amp; Friends Hub');
    expect(html).toContain('Arena 3D &amp; Auto Battle Upgrades');
    expect(html).toContain('More Free Games');
    expect(html).toContain('Donate');
    expect(html).not.toContain('Arena 2D');
  });

  it('renders AboutDevPage matching the Cyan-to-Gold Aurora design with zero paywalls', () => {
    const html = renderToStaticMarkup(
      React.createElement(
        AuthProvider,
        null,
        React.createElement(
          ProgressionProvider,
          null,
          React.createElement(AboutDevPage, {
            initialTotalInr: 1320,
            initialDonorCount: 14,
            initialMonthLabel: 'December',
            onNavigate: () => {},
          })
        )
      )
    );

    expect(html).toContain('data-testid="about-dev-page"');
    expect(html).toContain('min-h-dvh');
    expect(html).toContain('overflow-x-hidden');
    expect(html).toContain('POKÉMON LEGENDS — ABOUT THE DEV');
    expect(html).toContain('SOLO INDIE DEVELOPER • AGE 18');
    expect(html).toContain('Harish Dev!');
    expect(html).toContain('SUPPORT WITH A DONATION (FROM ₹20)');
    expect(html).toContain('BACK TO GAMES');
    expect(html).toContain('FRIENDS HUB');
    expect(html).toContain('SETTINGS');
    expect(html).not.toContain('COMMUNITY HUB');
    expect(html).not.toContain('GLOBAL CHAT');
    expect(html).toContain('data-testid="support-goal-widget"');
    expect(html).not.toContain('Arena 2D');
  });

  it('wires /about into App.jsx, Donate.tsx, and GameHomePage.jsx cleanly', () => {
    const appSrc = readWorkspaceFile('src/App.jsx');
    const prefetchSrc = readWorkspaceFile('src/lib/routePrefetch.ts');
    const donateSrc = readWorkspaceFile('src/pages/Donate.tsx');
    const homeSrc = readWorkspaceFile('src/pages/GameHomePage.jsx');

    expect(prefetchSrc).toContain("import('../pages/AboutDev.tsx')");
    expect(appSrc).toContain('ROUTE_LOADERS.about');
    expect(appSrc).toContain("route === 'about'");
    expect(donateSrc).toContain('SupportGoalWidget');
    expect(donateSrc).toContain("onNavigate?.('about')");
    expect(homeSrc).toContain('home-about-dev-btn');
    expect(homeSrc).toContain("launch('about')");
  });
});
