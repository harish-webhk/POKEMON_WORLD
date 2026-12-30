import React from 'react';
import { X } from 'lucide-react';
import BackButton from './BackButton.jsx';
import { playSound } from '../services/soundManager.js';

/**
 * Routes that already render an in-page BackButton / ← Back control.
 */
const ROUTES_WITH_INPAGE_BACK = new Set([
  'home',
  'donate',
  'upgrade',
  'admin',
  'pokedex',
  'detail',
  'draft-hub',
  'auction-hub',
  'auction-local',
  'arena-3d',
  'arena-2d',
  'scale',
  'gauntlet',
  'pokequiz',
  'fusion',
  'catch',
  'squad',
  'exchange',
  'raid',
  'pokepacks',
  'pokegrid',
  'profile',
  'community',
  'friends-chat',
  'public-profile',
  'character-creator',
  'login',
  'register',
  'onboarding',
  'create-room',
  'join-room',
  'lobby',
  'matchup',
  'auction',
  'team',
  'team-compare',
  'battle-results',
  'results',
  'friends-chat',
]);

/**
 * Routes that already render an in-page Exit control or full-screen HUD where
 * a floating exit pill would overlap native controls.
 */
const ROUTES_WITH_INPAGE_EXIT = new Set([
  'home',
  'donate',
  'upgrade',
  'admin',
  'community',
  'catch',
  'gauntlet',
  'scale',
  'draft-hub',
  'draft-local',
  'auction-hub',
  'auction-local',
  'draft',
  'comparison',
  'battle',
  'battle-results',
  'results',
  'friends-chat',
  'pokepacks',
  'pokequiz',
  'exchange',
  'raid',
  'fusion',
  'onboarding',
  'pokegrid',
]);

export default function GlobalRouteNavGuard({
  route,
  onNavigate,
}: {
  route: string;
  onNavigate: (route: string, param?: any) => void;
}) {
  if (!route || route === 'home') return null;

  const needsBack = !ROUTES_WITH_INPAGE_BACK.has(route);
  const needsExit = !ROUTES_WITH_INPAGE_EXIT.has(route);

  if (!needsBack && !needsExit) return null;

  return (
    <div
      data-testid="global-route-nav-guard"
      className={`fixed right-3 sm:right-4 z-30 items-center gap-2 pointer-events-auto ${
        needsBack
          ? 'flex bottom-[calc(4.75rem+env(safe-area-inset-bottom))] min-[1060px]:bottom-[max(1rem,env(safe-area-inset-bottom))]'
          : 'hidden min-[1060px]:flex bottom-[max(1rem,env(safe-area-inset-bottom))]'
      }`}
    >
      {needsBack && (
        <BackButton
          fallbackRoute="home"
          label="Back"
          onNavigate={onNavigate}
          className="!rounded-xl !bg-[#0d1422]/85 !backdrop-blur-md !border-white/15 hover:!border-amber-400/50 !px-3 !py-1.5 !min-h-[44px] !text-xs sm:!text-sm !font-bold !text-slate-100 !flex-shrink-0 !whitespace-nowrap !shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
        />
      )}
      {needsExit && (
        <button
          type="button"
          data-testid="global-exit-btn"
          onClick={() => {
            playSound('click', { forceGesture: true });
            onNavigate?.('home');
          }}
          className="hidden min-[1060px]:inline-flex items-center gap-1.5 rounded-xl bg-[#0d1422]/85 backdrop-blur-md border border-white/15 hover:border-rose-400/55 hover:text-white px-3 py-1.5 min-h-[44px] text-xs sm:text-sm font-bold text-slate-200 flex-shrink-0 whitespace-nowrap shadow-[0_8px_24px_rgba(0,0,0,0.45)] transition-colors cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
          <span>Exit</span>
        </button>
      )}
    </div>
  );
}
