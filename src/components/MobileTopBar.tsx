import React from 'react';
import { ArrowLeft, Heart, X } from 'lucide-react';
import AudioControls from './AudioControls.tsx';
import PokeDropInCrest from './PokeDropInCrest.tsx';
import { openDonateSupportModal } from './DonateSupportModal.tsx';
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
  const isHome = route === 'home';
  const isTightHud = TIGHT_HUD_ROUTES.has(route);
  const title = ROUTE_TITLES[route] || 'PokéDropIn';

  return (
    <div
      data-testid="mobile-top-bar"
      className="fixed top-0 left-0 right-0 z-40 md:hidden bg-[#09101f]/92 backdrop-blur-md border-b border-cyan-400/20 shadow-[0_6px_24px_rgba(0,0,0,0.45)] pt-[env(safe-area-inset-top)]"
    >
      <div className="h-12 px-2.5 flex items-center justify-between gap-2">
        {/* LEFT: Eye-Catching Compact Donate / Support Pill */}
        <button
          type="button"
          data-testid="mobile-top-donate-btn"
          aria-label="Donate or Support PokéDropIn"
          onClick={() => {
            playSfx('sfx-ui-select', { forceGesture: true });
            openDonateSupportModal();
          }}
          className={`inline-flex items-center justify-center gap-1.5 min-h-[36px] rounded-full border border-amber-400/65 bg-gradient-to-r from-amber-500/20 via-amber-400/15 to-emerald-500/20 hover:bg-amber-400/25 text-amber-200 font-display text-[11px] font-black uppercase tracking-wider shadow-[0_0_14px_rgba(251,191,36,0.22)] transition-all cursor-pointer shrink-0 ${
            isTightHud ? 'w-9 px-0' : 'px-3'
          }`}
        >
          <Heart className="w-3.5 h-3.5 fill-amber-300 text-amber-300 shrink-0" />
          {!isTightHud && <span>Donate</span>}
        </button>

        {/* CENTER: Brand Crest / Truncated Mode Title */}
        <button
          type="button"
          onClick={() => {
            playSfx('sfx-ui-select', { forceGesture: true });
            onNavigate('home');
          }}
          className="min-w-0 flex items-center justify-center gap-1.5 px-1 text-center cursor-pointer"
        >
          <PokeDropInCrest title="PokéDropIn" className="w-5 h-6 shrink-0" />
          <span className="font-display text-xs font-black uppercase tracking-wide text-white truncate">
            {title}
          </span>
        </button>

        {/* RIGHT: Music & SFX (36x36 touch targets) + Compact Exit on Sub-Pages */}
        <div className="flex items-center gap-1.5 shrink-0">
          <AudioControls variant="compact" iconsOnly />
          {!isHome && (
            <button
              type="button"
              data-testid="mobile-top-exit-btn"
              aria-label={isTightHud ? 'Exit to Home' : 'Back to Home'}
              onClick={() => {
                playSfx('sfx-ui-select', { forceGesture: true });
                onNavigate('home');
              }}
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/45 text-rose-200 transition-colors cursor-pointer shrink-0"
            >
              {isTightHud ? <X className="w-4 h-4" /> : <ArrowLeft className="w-4 h-4" />}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
