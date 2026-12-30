import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('../src/services/supabaseClient.js', () => ({
  isSupabaseConfigured: () => false,
  supabase: null,
}));

const { AuthProvider } = await import('../src/hooks/useAuth.jsx');
const { ProgressionProvider } = await import('../src/hooks/useProgression.jsx');
const { default: GameHomePage } = await import('../src/pages/GameHomePage.jsx');

describe('Homepage Command Hub Redesign', () => {
  it('renders sidebar-free widescreen Command Hub, featured hero cards, 12-card grid, and bottom dock via SSR cleanly', () => {
    const html = renderToStaticMarkup(
      createElement(
        AuthProvider,
        null,
        createElement(
          ProgressionProvider,
          null,
          createElement(GameHomePage, { onNavigate: () => {} })
        )
      )
    );

    // 1. Sidebar-free widescreen command hub header
    expect(html).toContain('data-testid="home-command-hub"');
    expect(html).not.toContain('esports-sidebar');
    expect(html).toContain('WELCOME BACK, TRAINER');
    expect(html).toContain('TRAINER PROFILE');
    expect(html).toContain('QUICK LAUNCH');

    // 2. Featured Hero Row (Pokémon Catch, PokéFusion Lab)
    expect(html).toContain('POKÉMON CATCH // 3D EXPEDITION');
    expect(html).toContain('POKÉFUSION LAB // GENE SPLICER');

    // 3. Responsive All-Modes Grid with active cards
    expect(html).toContain('data-testid="home-all-modes-grid"');
    expect(html).toContain('grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4');
    for (const title of [
      'POKÉGRID // LOGIC MATRIX',
      'POKÉEXCHANGE // GLOBAL TRADE',
      'POKÉMON ARENA 3D // BATTLE',
      'POKÉQUIZ // TRIVIA CHALLENGE',
      'POKÉDEX // WORLD CATALOGUE',
      'POKÉMON DETAILS // ANALYTICS',
      'POKÉMON SCALE // MYSTERY',
      'GAUNTLET // ENDLESS SURVIVAL',
      'POKÉDRAFT // COMPETITIVE',
      'POKÉAUCTION // LIVE BIDDING',
      'POKÉPACKS // CARD SHOP',
      'DRAFT HISTORY // ARCHIVE',
    ]) {
      expect(html).toContain(title);
    }

    // 4. Bottom Trainer & Simplified 2-Pill Dock
    expect(html).toContain('ACTIVE SQUAD');
    expect(html).toContain('FRIENDS HUB');
    expect(html).toContain('SETTINGS');
    expect(html).not.toContain('COMMUNITY HUB');
    expect(html).not.toContain('GLOBAL CHAT');
  });

  it('includes layered hex background, cyan/magenta lighting tokens, reduced-motion support, and responsive rules in CSS', () => {
    const css = fs.readFileSync(path.resolve('src/styles/index.css'), 'utf8');
    expect(css).toContain('#20E6F0');
    expect(css).toContain('#F02B9B');
    expect(css).toContain('.esports-sidebar');
    expect(css).toContain('.esports-lobby-shell');
    expect(css).toContain('.esports-game-card');
    expect(css).toContain('.esports-hex-grid');
    expect(css).toContain('prefers-reduced-motion: reduce');
  });
});
