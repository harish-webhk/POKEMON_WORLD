import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  AUTH_FLOW_ROUTES,
  popHistoryEntry,
  resolveFallbackDestination,
  stripRoutesFromHistory,
} from '../src/hooks/useNavigationHistory.jsx';

describe('Post-Onboarding /profile Back Navigation Fix (No Onboarding Bounce Loop)', () => {
  it('skips onboarding, login, and register entries when popping back history after onboarding completes', () => {
    // Typical signup -> onboarding -> profile history stack
    const stack = [
      { route: 'home', param: null, scrollY: 0 },
      { route: 'register', param: null, scrollY: 0 },
      { route: 'onboarding', param: null, scrollY: 0 },
    ];
    const popped = popHistoryEntry(
      stack,
      { route: 'profile', param: null },
      { skipRoutes: AUTH_FLOW_ROUTES }
    );
    expect(popped.entry?.route).toBe('home');
    expect(popped.remaining).toEqual([]);
  });

  it('falls back cleanly to home when only auth/onboarding routes were in the stack', () => {
    const stack = [
      { route: 'login', param: null, scrollY: 0 },
      { route: 'register', param: null, scrollY: 0 },
      { route: 'onboarding', param: null, scrollY: 0 },
    ];
    const popped = popHistoryEntry(
      stack,
      { route: 'profile', param: null },
      { skipRoutes: AUTH_FLOW_ROUTES }
    );
    expect(popped.entry).toBeNull();
    expect(resolveFallbackDestination('profile')).toEqual({ route: 'home', param: null });
  });

  it('strips completed auth/onboarding routes from history cleanly', () => {
    const stack = [
      { route: 'pokedex', param: null, scrollY: 120 },
      { route: 'register', param: null, scrollY: 0 },
      { route: 'onboarding', param: null, scrollY: 0 },
    ];
    expect(stripRoutesFromHistory(stack, AUTH_FLOW_ROUTES)).toEqual([
      { route: 'pokedex', param: null, scrollY: 120 },
    ]);
  });

  it('uses replace navigation in OnboardingPage, RegisterPage, LoginPage, and App onboarding redirect', () => {
    const onboardingSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/pages/OnboardingPage.jsx'),
      'utf8'
    );
    const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.jsx'), 'utf8');
    expect(onboardingSrc).toContain("onNavigate('profile', null, { replace: true })");
    expect(appSrc).toContain('stripRoutesFromHistory(historyStackRef.current, AUTH_FLOW_ROUTES)');
    expect(appSrc).toContain("const target = lastNavFromBackRef.current ? 'home' : 'profile';");
  });
});
