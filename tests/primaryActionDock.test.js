import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import PrimaryActionDock, {
  CursorGlowButton,
} from '../src/components/ui/PrimaryActionDock.tsx';

describe('Site-Wide PrimaryActionDock & Cursor-Glow Rectangular CTA System', () => {
  it('renders fixed bottom-anchored PrimaryActionDock with ready & locked semantics and secondary actions', () => {
    const readyHtml = renderToStaticMarkup(
      React.createElement(PrimaryActionDock, {
        label: 'START DRAFT',
        variant: 'emerald',
        testId: 'test-cta-ready',
        secondaryActions: React.createElement('button', { type: 'button' }, 'Cancel'),
      })
    );
    expect(readyHtml).toContain('data-testid="primary-action-dock"');
    expect(readyHtml).toContain('pl-primary-action-dock');
    expect(readyHtml).toContain('data-testid="test-cta-ready"');
    expect(readyHtml).toContain('data-cta-state="ready"');
    expect(readyHtml).toContain('pl-primary-cta pl-cta-emerald');
    expect(readyHtml).toContain('pl-primary-cta-glow');
    expect(readyHtml).toContain('pl-primary-cta-border-bloom');
    expect(readyHtml).toContain('START DRAFT');
    expect(readyHtml).toContain('Cancel');

    const lockedHtml = renderToStaticMarkup(
      React.createElement(CursorGlowButton, {
        label: 'ENTER GYM 1 (3/6)',
        disabledLabel: 'SELECT 6 POKÉMON TO ENTER GYM 1 (3/6)',
        disabled: true,
        testId: 'test-cta-locked',
      })
    );
    expect(lockedHtml).toContain('data-cta-state="locked"');
    expect(lockedHtml).toContain('aria-disabled="true"');
    expect(lockedHtml).toContain('pl-cta-locked');
    expect(lockedHtml).toContain('SELECT 6 POKÉMON TO ENTER GYM 1 (3/6)');
  });

  it('defines exact oversized rectangular geometry, safe-area dock positioning, pointer-tracking radial glow, and reduced-motion guards in index.css', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/styles/index.css'), 'utf8');
    expect(css).toContain('.pl-primary-action-dock {');
    expect(css).toContain('position: fixed;');
    expect(css).toContain('env(safe-area-inset-bottom');
    expect(css).toContain('z-index: var(--z-dock, 30);');
    expect(css).toContain('min-height: 60px;');
    expect(css).toContain('min-width: 340px;');
    expect(css).toContain('max-width: 560px;');
    expect(css).toContain('transform: scale(0.98);');
    expect(css).toContain('border-radius: 10px;');
    expect(css).toContain('font-weight: 800;');
    expect(css).toContain('letter-spacing: 0.06em;');
    expect(css).toContain('radial-gradient(\n    220px circle at var(--glow-x, 50%) var(--glow-y, 50%)');
    expect(css).toContain('.pl-dock-clearance');
    expect(css).toContain('prefers-reduced-motion: reduce');

    const compSrc = readFileSync(
      resolve(process.cwd(), 'src/components/ui/PrimaryActionDock.tsx'),
      'utf8'
    );
    expect(compSrc).toContain('onPointerMove={handlePointerMove}');
    expect(compSrc).toContain("setProperty('--glow-x'");
    expect(compSrc).toContain("setProperty('--glow-y'");
    expect(compSrc).toContain('onPointerLeave={handlePointerLeave}');
  });

  it('migrates primary match-entry, launch, confirm, and progression CTAs across all target routes', () => {
    const expectedHostFiles = [
      'src/pages/GymGauntletPage.jsx',
      'src/pages/BattlePreparationPage.jsx',
      'src/pages/TrainerMatchupPage.jsx',
      'src/components/draft/LocalDraftSetupPanel.jsx',
      'src/pages/RoomLobbyPage.jsx',
      'src/pages/PokeRaidPage.tsx',
      'src/pages/PokemonArena2DPage.jsx',
      'src/components/arena2d/Arena2DBattlePrep.jsx',
      'src/pages/AuctionEntryPage.jsx',
      'src/components/pokepacks/BoosterPackSimulatorView.jsx',
      'src/pages/PokeQuizPage.jsx',
      'src/components/exchange/WonderTradePortalTab.jsx',
      'src/components/pokegrid/PokeGridModeSelection.jsx',
    ];
    for (const rel of expectedHostFiles) {
      const src = readFileSync(resolve(process.cwd(), rel), 'utf8');
      expect(src, `Missing PrimaryActionDock in ${rel}`).toContain('<PrimaryActionDock');
    }

    // Verify specific required labels & clearance across flagship routes
    const gauntletSrc = readFileSync(resolve(process.cwd(), 'src/pages/GymGauntletPage.jsx'), 'utf8');
    expect(gauntletSrc).toContain('SELECT 6 POKÉMON TO ENTER GYM 1');
    expect(gauntletSrc).toContain('RESUME RUN');
    expect(gauntletSrc).toContain('START SOLO GAUNTLET RUN');
    expect(gauntletSrc).toContain('pl-dock-clearance');

    const prepSrc = readFileSync(resolve(process.cwd(), 'src/pages/BattlePreparationPage.jsx'), 'utf8');
    expect(prepSrc).toContain('PROCEED TO LEAD SELECTION ▶');
    expect(prepSrc).toContain('pl-dock-clearance');

    const matchupSrc = readFileSync(resolve(process.cwd(), 'src/pages/TrainerMatchupPage.jsx'), 'utf8');
    expect(matchupSrc).toContain('label="START DRAFT"');
    expect(matchupSrc).toContain('pl-dock-clearance');

    const raidSrc = readFileSync(resolve(process.cwd(), 'src/pages/PokeRaidPage.tsx'), 'utf8');
    expect(raidSrc).toContain('ENTER RAID');
    expect(raidSrc).toContain('pl-dock-clearance');

    const arenaSrc = readFileSync(resolve(process.cwd(), 'src/pages/PokemonArena2DPage.jsx'), 'utf8');
    expect(arenaSrc).toContain('CONTINUE · ${activeMenuObj.label}');
    expect(arenaSrc).toContain('pl-dock-clearance');
  });
});
