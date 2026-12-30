import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { buildPathForRoute, parseAppLocation, parseHashRoute } from '../src/utils/routing.js';
import { buildRouteSeo } from '../src/utils/seo.js';

describe('Legal & Trust Pages (/privacy & /terms)', () => {
  it('parses and builds canonical paths for /privacy and /terms cleanly', () => {
    expect(parseHashRoute('/privacy').route).toBe('privacy');
    expect(parseHashRoute('/privacy-policy').route).toBe('privacy');
    expect(parseAppLocation('/privacy', '').route).toBe('privacy');
    expect(buildPathForRoute('privacy')).toBe('/privacy');

    expect(parseHashRoute('/terms').route).toBe('terms');
    expect(parseHashRoute('/terms-of-service').route).toBe('terms');
    expect(parseHashRoute('/tos').route).toBe('terms');
    expect(parseAppLocation('/terms', '').route).toBe('terms');
    expect(buildPathForRoute('terms')).toBe('/terms');

    expect(buildRouteSeo('privacy').title).toMatch(/Privacy Policy/i);
    expect(buildRouteSeo('terms').title).toMatch(/Terms of Service/i);
  });

  it('implements all required Privacy Policy sections, layout classes, and Back to Hub button', () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), 'src/pages/PrivacyPolicyPage.tsx'),
      'utf8'
    );
    expect(src).toContain('max-w-3xl');
    expect(src).toContain('bg-slate-900/85');
    expect(src).toContain('rounded-2xl');
    expect(src).toContain('pb-24');
    expect(src).toContain('Back to Hub');
    expect(src).toContain('Last Updated: December 2026');
    expect(src).toContain('Information We Collect');
    expect(src).toContain('Payments &amp; Donations');
    expect(src).toContain('Razorpay');
    expect(src).toContain('Ko-fi');
    expect(src).toContain('Third-Party Infrastructure');
    expect(src).toContain('Supabase');
    expect(src).toContain('Netlify');
    expect(src).toContain('PokéAPI');
    expect(src).toContain('Data Rights &amp; Account Deletion');
    expect(src).toContain('never sell');
    expect(src).toContain('mailto:');
    expect(src).toContain("Children&apos;s Privacy");
    expect(src).toContain('under the age of 13');
  });

  it('implements all required Terms of Service sections, layout classes, and Back to Hub button', () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), 'src/pages/TermsOfServicePage.tsx'),
      'utf8'
    );
    expect(src).toContain('max-w-3xl');
    expect(src).toContain('bg-slate-900/85');
    expect(src).toContain('rounded-2xl');
    expect(src).toContain('pb-24');
    expect(src).toContain('Back to Hub');
    expect(src).toContain('Last Updated: December 2026');
    expect(src).toContain('Unofficial Fan Project Disclaimer');
    expect(src).toContain('Nintendo');
    expect(src).toContain('Game Freak');
    expect(src).toContain('The Pokémon Company');
    expect(src).toContain('User Conduct &amp; Fair Play');
    expect(src).toContain('Virtual Items &amp; Progression');
    expect(src).toContain('no real-world monetary value');
    expect(src).toContain('Voluntary Support &amp; Donations');
    expect(src).toContain('non-refundable');
    expect(src).toContain('Service Availability');
    expect(src).toContain('as is');
  });

  it('wires /privacy and /terms into App.jsx routes, global footer next to About Dev, and GameHomePage.jsx', () => {
    const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.jsx'), 'utf8');
    const homeSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/pages/GameHomePage.jsx'),
      'utf8'
    );

    expect(appSrc).toContain("route === 'privacy'");
    expect(appSrc).toContain("route === 'terms'");
    expect(appSrc).toContain("{ href: '/about', route: 'about', label: 'About Dev' }");
    expect(appSrc).toContain("{ href: '/privacy', route: 'privacy', label: 'Privacy Policy' }");
    expect(appSrc).toContain("{ href: '/terms', route: 'terms', label: 'Terms of Service' }");

    // Verify Privacy Policy & Terms of Service appear ABOVE the fan-project disclaimer in App.jsx footer
    const privacyIdx = appSrc.indexOf("label: 'Privacy Policy'");
    const termsIdx = appSrc.indexOf("label: 'Terms of Service'");
    const disclaimerIdx = appSrc.indexOf('data-testid="fan-project-disclaimer"');
    expect(privacyIdx).toBeGreaterThan(-1);
    expect(termsIdx).toBeGreaterThan(privacyIdx);
    expect(disclaimerIdx).toBeGreaterThan(termsIdx);

    expect(homeSrc).toContain('Privacy Policy');
    expect(homeSrc).toContain('Terms of Service');
  });
});
