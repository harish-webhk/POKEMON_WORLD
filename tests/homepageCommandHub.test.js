import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AuthProvider } from '../src/hooks/useAuth.jsx';
import { PokemonStorageProvider } from '../src/hooks/usePokemonStorage.jsx';
import { ProgressionProvider } from '../src/hooks/useProgression.jsx';
import GameHomePage from '../src/pages/GameHomePage.jsx';
import HubSettingsCompanionModal from '../src/components/home/HubSettingsCompanionModal.tsx';
import PointerCompanion, {
  DEFAULT_COMPANION_SETTINGS,
  getCompanionArtwork,
  resolveActiveCompanions,
} from '../src/components/home/PointerCompanion.tsx';

describe('Poké Legends Homepage Command Hub & PointerCompanion', () => {
  it('renders full-bleed widescreen hub without left sidebar, all 3 hero cards, 12 grid modes, and bottom dock', () => {
    const html = renderToStaticMarkup(
      React.createElement(
        AuthProvider,
        null,
        React.createElement(
          ProgressionProvider,
          null,
          React.createElement(
            PokemonStorageProvider,
            null,
            React.createElement(GameHomePage, { onNavigate: () => {} })
          )
        )
      )
    );

    // Viewport fit & no left sidebar on homepage
    expect(html).toContain('data-testid="home-command-hub"');
    expect(html).toContain('min-h-dvh');
    expect(html).toContain('xl:h-dvh');
    expect(html).not.toContain('esports-sidebar');

    // Top command header
    expect(html).toContain('WELCOME BACK, TRAINER');
    expect(html).toContain('TRAINER PROFILE');
    expect(html).toContain('QUICK LAUNCH');

    // Featured spotlight row
    expect(html).toContain('POKÉMON CATCH // 3D EXPEDITION');
    expect(html).toContain('POKÉFUSION LAB // GENE SPLICER');

    // All 12 grid cards
    [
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
    ].forEach((title) => expect(html).toContain(title));

    // Bottom trainer & simplified 2-pill dock (Friends Hub + Settings only)
    expect(html).toContain('ACTIVE SQUAD');
    expect(html).toContain('FRIENDS HUB');
    expect(html).toContain('SETTINGS');
    expect(html).not.toContain('COMMUNITY HUB');
    expect(html).not.toContain('GLOBAL CHAT');

    // Cursor companion rendered with pointer-events-none
    expect(html).toContain('data-testid="pointer-companion-layer"');
    expect(html).toContain('pointer-events-none');
  });

  it('supports Pikachu + Jirachi, Pikachu Only, Jirachi Only, and Off companion modes', () => {
    const bothHtml = renderToStaticMarkup(React.createElement(PointerCompanion, { mode: 'both' }));
    expect(bothHtml).toContain('data-testid="companion-pikachu"');
    expect(bothHtml).toContain('data-testid="companion-jirachi"');

    const pikaHtml = renderToStaticMarkup(React.createElement(PointerCompanion, { mode: 'pikachu' }));
    expect(pikaHtml).toContain('data-testid="companion-pikachu"');
    expect(pikaHtml).not.toContain('data-testid="companion-jirachi"');

    const jiraHtml = renderToStaticMarkup(React.createElement(PointerCompanion, { mode: 'jirachi' }));
    expect(jiraHtml).not.toContain('data-testid="companion-pikachu"');
    expect(jiraHtml).toContain('data-testid="companion-jirachi"');

    const offHtml = renderToStaticMarkup(React.createElement(PointerCompanion, { mode: 'off' }));
    expect(offHtml).toBe('');
  });

  it('supports any custom Pokémon (normal or shiny), Single/Duo mode, Hang/Trail behavior, and HubSettingsCompanionModal', () => {
    const customDuo = {
      ...DEFAULT_COMPANION_SETTINGS,
      preset: 'custom',
      customMode: 'duo',
      primary: { id: 448, name: 'Lucario', isShiny: false },
      secondary: { id: 658, name: 'Greninja', isShiny: true },
      behavior: 'hang',
    };
    const resolved = resolveActiveCompanions(customDuo);
    expect(resolved.primary?.id).toBe(448);
    expect(resolved.secondary?.id).toBe(658);
    expect(getCompanionArtwork(resolved.primary)).toContain('/official-artwork/448.png');
    expect(getCompanionArtwork(resolved.secondary)).toContain('/official-artwork/shiny/658.png');

    const customHtml = renderToStaticMarkup(
      React.createElement(PointerCompanion, { settings: customDuo })
    );
    expect(customHtml).toContain('data-companion-id="448"');
    expect(customHtml).toContain('data-companion-id="658"');
    expect(customHtml).toContain('/official-artwork/shiny/658.png');

    const modalHtml = renderToStaticMarkup(
      React.createElement(HubSettingsCompanionModal, {
        open: true,
        settings: customDuo,
        onSave: () => {},
        onClose: () => {},
      })
    );
    expect(modalHtml).toContain('HUB SETTINGS &amp; COMPANION');
    expect(modalHtml).toContain('CURSOR COMPANION (PRESETS)');
    expect(modalHtml).toContain('CHOOSE ANY POKÉMON');
    expect(modalHtml).toContain('Lucario #448 + Shiny Greninja #658 (Duo)');
    expect(modalHtml).toContain('Hang &amp; Sway');
    expect(modalHtml).toContain('Starlight Trail');
    expect(modalHtml).toContain('Global Game Audio');
    expect(modalHtml).toContain('Reduced Motion');
    expect(modalHtml).toContain('Reset Defaults');
  });
});
