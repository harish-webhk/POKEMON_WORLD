import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  CHAT_COOLDOWN_MS,
  CHAT_MAX_LENGTH,
  COMMUNITY_RULES,
  REPORT_REASONS,
  sanitizeChatMessage,
  validateChatMessage,
} from '../src/lib/chatSafety.ts';
import { readLocalModeAnalytics, trackModeEvent } from '../src/lib/modeAnalytics.ts';
import { parseAppLocation, parseHashRoute } from '../src/utils/routing.js';

describe('Launch Security, RLS Migration & Frontend Key Hygiene', () => {
  it('verifies launch security migration 071 enforces RLS, anti-cheat RPCs, moderation, feedback & analytics', () => {
    const sql = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/071_launch_security_rls_and_safety.sql'),
      'utf8'
    );
    expect(sql).toContain('ENABLE ROW LEVEL SECURITY');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.blocked_users');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.user_reports');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.feedback_submissions');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.mode_analytics');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.award_cross_mode_reward_rpc');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.consume_trainer_bag_item_rpc');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.enforce_friend_message_safety');
    expect(sql).toContain("INTERVAL '2 seconds'");
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.submit_feedback_rpc');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.track_mode_event_rpc');
    expect(sql).toContain('SECURITY DEFINER');
  });

  it('confirms zero service_role keys or Razorpay private secrets exist in src/', () => {
    const srcRoot = path.resolve(process.cwd(), 'src');
    const forbidden = [
      /VITE_SUPABASE_SERVICE_ROLE/i,
      /VITE_RAZORPAY_KEY_SECRET/i,
      /import\.meta\.env\.[A-Z0-9_]*SECRET/i,
      /import\.meta\.env\.[A-Z0-9_]*SERVICE_ROLE/i,
      /['"]service_role['"]/i,
      /sk_live_[A-Za-z0-9]{10,}/,
      /rzp_live_[A-Za-z0-9]{10,}/,
    ];

    function walk(dir) {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full);
        } else if (/\.(js|jsx|ts|tsx)$/.test(entry.name)) {
          const text = fs.readFileSync(full, 'utf8');
          for (const rx of forbidden) {
            expect(text, `Secret leak in ${full}`).not.toMatch(rx);
          }
        }
      }
    }
    walk(srcRoot);
  });
});

describe('Friends Chat Safety, Rate Limiting & Moderation', () => {
  it('enforces 2,000ms cooldown, 1..300 char validation, profanity masking & XSS stripping', () => {
    expect(CHAT_COOLDOWN_MS).toBe(2000);
    expect(CHAT_MAX_LENGTH).toBe(300);
    expect(COMMUNITY_RULES).toHaveLength(3);
    expect(REPORT_REASONS).toEqual(['Spam', 'Harassment', 'Cheating/Exploit', 'Other']);

    // XSS & script tags stripped completely
    expect(sanitizeChatMessage('<script>alert(1)</script>Hello <b>Trainer</b>!')).toBe(
      'Hello Trainer!'
    );
    expect(sanitizeChatMessage('Click javascript:alert(1) now')).toContain('[blocked-link]:');

    // Profanity masked
    expect(sanitizeChatMessage('What the fuck is this shit')).toBe('What the *** is this ***');

    // Validation bounds
    expect(validateChatMessage('   ').ok).toBe(false);
    expect(validateChatMessage('a'.repeat(301)).ok).toBe(false);
    expect(validateChatMessage('Ready for PokéDraft!').ok).toBe(true);
  });
});

describe('Social Share OG Tags, PWA Manifest, Custom 404 & ErrorBoundary', () => {
  it('validates index.html OG/Twitter tags, theme-color #0b1120, and manifest.webmanifest with 192 & 512 icons', () => {
    const html = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
    expect(html).toContain('content="#0b1120"');
    expect(html).toContain('property="og:image" content="/og-banner.png"');
    expect(html).toContain('property="og:type" content="website"');
    expect(html).toContain('name="twitter:card" content="summary_large_image"');
    expect(html).toContain('rel="manifest" href="/manifest.webmanifest"');

    const manifest = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'public/manifest.webmanifest'), 'utf8')
    );
    expect(manifest.start_url).toBe('/');
    expect(manifest.display).toBe('standalone');
    expect(manifest.background_color).toBe('#0b1120');
    expect(manifest.theme_color).toBe('#0b1120');
    const sizes = manifest.icons.map((i) => i.sizes);
    expect(sizes).toContain('192x192');
    expect(sizes).toContain('512x512');

    expect(fs.existsSync(path.resolve(process.cwd(), 'public/og-banner.png'))).toBe(true);
    expect(fs.existsSync(path.resolve(process.cwd(), 'public/icons/icon-192.png'))).toBe(true);
    expect(fs.existsSync(path.resolve(process.cwd(), 'public/icons/icon-512.png'))).toBe(true);
  });

  it('routes unknown paths to custom 404 while preserving legacy redirects and ErrorBoundary copy', () => {
    expect(parseHashRoute('/this-route-does-not-exist').route).toBe('not-found');
    expect(parseAppLocation('/this-route-does-not-exist', '').route).toBe('not-found');
    expect(parseHashRoute('#/compare').route).toBe('home');

    const notFoundSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/pages/NotFoundPage.tsx'),
      'utf8'
    );
    expect(notFoundSrc).toContain('404 — Wild Page Fled!');
    expect(notFoundSrc).toContain('Back to Hub');

    const ebSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/RouteErrorBoundary.jsx'),
      'utf8'
    );
    expect(ebSrc).toContain('Something went wrong');
    expect(ebSrc).toContain('Back to Hub');
    expect(ebSrc).toContain('import.meta.env?.DEV');
  });
});

describe('Feedback Modal & Privacy-Friendly Mode Analytics', () => {
  beforeEach(() => {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.clear();
    }
  });

  it('tracks whitelisted anonymous mode events cleanly without PII', () => {
    expect(trackModeEvent('mode_opened', 'pokegrid')).toBe(true);
    expect(trackModeEvent('pack_opened', 'legendary-pack')).toBe(true);
    expect(trackModeEvent('catch_completed', 'catch')).toBe(true);
    expect(trackModeEvent('battle_finished', 'pokedraft')).toBe(true);
    // Rejects unknown event names
    expect(trackModeEvent('invalid_event', 'pokegrid')).toBe(false);

    if (typeof window !== 'undefined') {
      const counts = readLocalModeAnalytics();
      expect(Object.keys(counts).length).toBeGreaterThanOrEqual(4);
    }
  });

  it('wires FeedbackReportModal into App.jsx footer, AboutDev.tsx & GameHomePage.jsx', () => {
    const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.jsx'), 'utf8');
    const aboutSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/AboutDev.tsx'), 'utf8');
    const modalSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/FeedbackReportModal.tsx'),
      'utf8'
    );

    expect(appSrc).toContain('FeedbackReportModal');
    expect(appSrc).toContain('Report Bug / Feedback');
    expect(aboutSrc).toContain('REPORT BUG / FEEDBACK');
    expect(modalSrc).toContain('submit_feedback_rpc');
    expect(modalSrc).toContain("'Account/Data Request'");

    const adminSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/AdminPanel.tsx'), 'utf8');
    const adminTabSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/admin/AdminReportsAndAnalyticsTab.tsx'),
      'utf8'
    );
    expect(adminSrc).toContain('AdminReportsAndAnalyticsTab');
    expect(adminSrc).toContain("id: 'feedback'");
    expect(adminSrc).toContain("id: 'user_reports'");
    expect(adminSrc).toContain("id: 'analytics'");
    expect(adminTabSrc).toContain("from('feedback_submissions')");
    expect(adminTabSrc).toContain("from('user_reports')");
    expect(adminTabSrc).toContain("from('mode_analytics')");
  });
});
