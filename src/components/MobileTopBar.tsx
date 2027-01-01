import React from 'react';
import { ArrowLeft, Heart } from 'lucide-react';
import AudioControls from './AudioControls.tsx';
import { openDonateSupportModal } from './DonateSupportModal.tsx';
import { useNavigationHistory } from '../hooks/useNavigationHistory.jsx';
import { playSfx } from '../lib/audioEngine.ts';

const ROUTE_TITLES: Record<string, string> = {
  home: 'PokéDropIn',
  pokedex: 'Pokédex',
  detail: 'Pokémon Details',
  squad: 'My Pokémon',
  profile: 'Trainer Profile',
  'public-profile': 'Trainer Profile',
  community: 'Friends Hub',
  'friends-chat': 'Friends Chat',
  'draft-hub': 'PokéDraft',
  'draft-local': 'PokéDraft',
  draft: 'PokéDraft',
  comparison: 'PokéDraft Clash',
  matchup: 'Match Setup',
  'auction-hub': 'PokéAuction',
  'auction-local': 'PokéAuction',
  auction: 'PokéAuction',
  'arena-3d': 'Arena 3D',
  'arena-2d': 'Arena 3D',
  battle: '6v6 Battle',
  raid: 'PokéRaid',
  catch: 'PokéCatch',
  gauntlet: 'Gauntlet',
  exchange: 'PokéExchange',
  pokepacks: 'PokéPacks',
  pokegrid: 'PokéGrid',
  fusion: 'PokéFusion',
  pokequiz: 'PokéQuiz',
  scale: 'PokéScale',
  donate: 'Support',
  upgrade: 'Support',
  about: 'About Dev',
  'character-creator': 'Character Studio',
  privacy: 'Privacy Policy',
  terms: 'Terms of Service',
  admin: 'Admin Panel',
};

const TIGHT_HUD_ROUTES = new Set(['catch', 'battle', 'arena-3d', 'raid', 'gauntlet']);

export default function MobileTopBar({
  route,
  onNavigate,
}: {
  route: string;
  onNavigate: (route: string, param?: any) => void;
}) {
  const navHistory = useNavigationHistory();
  const isHome = route === 'home';
  const isTightHud = TIGHT_HUD_ROUTES.has(route);
  const hideInBattleLandscape = route === 'battle' || route === 'arena-3d' || route === 'raid';
  const title = ROUTE_TITLES[route] || 'PokéDropIn';

  const handleBack = () => {
    playSfx('sfx-ui-select', { forceGesture: true });
    if (typeof navHistory?.goBack === 'function') {
      navHistory.goBack('home', null);
      return;
    }
    onNavigate('home');
  };

  return (
    <div
      data-testid="mobile-top-bar"
      className={`fixed top-0 left-0 right-0 z-40 w-full max-w-[100vw] md:hidden bg-[#09101f]/94 backdrop-blur-md border-b border-cyan-400/20 shadow-[0_6px_24px_rgba(0,0,0,0.45)] pt-[env(safe-area-inset-top)] ${
        hideInBattleLandscape ? 'hide-mobile-landscape' : ''
      }`}
    >
      <div className="h-12 w-full max-w-[100vw] px-2.5 flex items-center justify-between gap-1.5 overflow-x-clip">
        {/* LEFT: Compact Back (on sub-pages) + Logo + Truncated Mode Title */}
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          {!isHome && (
            <button
              type="button"
              data-testid="mobile-top-back-btn"
              aria-label="Go back"
              onClick={handleBack}
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-white/15 text-cyan-200 transition-colors cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              playSfx('sfx-ui-select', { forceGesture: true });
              onNavigate('home');
            }}
            aria-label="PokéDropIn Home"
            className="min-w-0 flex items-center gap-1.5 text-left cursor-pointer"
          >
            {isHome ? (
              <img
                src="/pokedropin-logo.png"
                alt="PokéDropIn"
                className="h-7 w-auto max-w-[140px] object-contain select-none pointer-events-none shrink-0"
              />
            ) : (
              <>
                <img
                  src="/pokedropin-favicon.png"
                  alt="PokéDropIn"
                  className="w-6 h-6 rounded-md object-contain select-none pointer-events-none shrink-0"
                />
                <span className="font-display text-xs font-black uppercase tracking-wide text-white truncate">
                  {title}
                </span>
              </>
            )}
          </button>
        </div>

        {/* RIGHT: Compact Donate Pill + Single Merged Audio Toggle (w-9 h-9) */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-testid="mobile-top-donate-btn"
            aria-label="Donate or Support PokéDropIn"
            onClick={() => {
              playSfx('sfx-ui-select', { forceGesture: true });
              openDonateSupportModal();
            }}
            className={`inline-flex items-center justify-center gap-1 h-9 rounded-full border border-amber-400/65 bg-gradient-to-r from-amber-500/20 via-amber-400/15 to-emerald-500/20 hover:bg-amber-400/25 text-amber-200 font-display text-[10px] font-black uppercase tracking-wider shadow-[0_0_12px_rgba(251,191,36,0.2)] transition-all cursor-pointer shrink-0 ${
              isTightHud ? 'w-9 px-0' : 'px-2.5'
            }`}
          >
            <Heart className="w-3.5 h-3.5 fill-amber-300 text-amber-300 shrink-0" />
            {!isTightHud && <span>Donate</span>}
          </button>

          <AudioControls variant="icon-dropdown" />
        </div>
      </div>
    </div>
  );
}
