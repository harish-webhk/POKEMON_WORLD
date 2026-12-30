import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import GauntletBackdrop, {
  GAUNTLET_LEADERS_BG_URL,
} from '../src/components/gauntlet/GauntletBackdrop.jsx';

describe('Pokémon Gauntlet (/gauntlet) Single Unified Background', () => {
  it('ships the 2000x1125 HD Gym Leaders / Elite Four / Cynthia artwork in public/assets/gauntlet/gauntlet-leaders-bg.jpg', () => {
    const assetPath = resolve(
      process.cwd(),
      'public/assets/gauntlet/gauntlet-leaders-bg.jpg'
    );
    expect(existsSync(assetPath)).toBe(true);
    expect(statSync(assetPath).size).toBeGreaterThan(200_000);
    expect(GAUNTLET_LEADERS_BG_URL).toBe('/assets/gauntlet/gauntlet-leaders-bg.jpg');
  });

  it('renders a fixed z-0 roster backdrop and consistent z-10 dark-slate overlay scrim', () => {
    const html = renderToStaticMarkup(React.createElement(GauntletBackdrop));
    expect(html).toContain('data-testid="gauntlet-hd-backdrop"');
    expect(html).toContain('fixed inset-0 z-0');
    expect(html).toContain('src="/assets/gauntlet/gauntlet-leaders-bg.jpg"');
    expect(html).toContain('object-cover object-center');
    expect(html).toContain('data-testid="gauntlet-hd-scrim"');
    expect(html).toContain('fixed inset-0 z-10');
    expect(html).toContain('rgba(10, 15, 28, 0.72)');
  });

  it('locks one persistent route-level GauntletBackdrop across lobby, inspection, lead selection, and battles with zero secondary backgrounds', () => {
    const pageSrc = readFileSync(
      resolve(process.cwd(), 'src/pages/GymGauntletPage.jsx'),
      'utf8'
    );
    const prepSrc = readFileSync(
      resolve(process.cwd(), 'src/pages/BattlePreparationPage.jsx'),
      'utf8'
    );
    const arenaSrc = readFileSync(
      resolve(process.cwd(), 'src/pages/PokemonBattleArena.jsx'),
      'utf8'
    );

    // Mounted once at route level above battle vs lobby ternary
    expect(pageSrc.match(/<GauntletBackdrop \/>/g)?.length).toBe(1);

    // Zero secondary/card-level/per-stage background overrides in GymGauntletPage
    expect(pageSrc).not.toContain('activeStageBg');
    expect(pageSrc).not.toContain('getTypeBackgroundSpec');
    expect(pageSrc).not.toContain('card-draft-charizards.jpg');
    expect(pageSrc).not.toContain('gauntlet-race-banner.jpg');
    expect(pageSrc).not.toContain('bg-arena-ensemble.jpg');

    // BattlePreparationPage and PokemonBattleArena suppress their own backdrops when inside /gauntlet
    expect(pageSrc).toMatch(/<BattlePreparationPage[\s\S]*?hideBackdrop[\s\S]*?\/>/);
    expect(pageSrc).toMatch(/<PokemonBattleArena[\s\S]*?hideBackdrop[\s\S]*?\/>/);
    expect(prepSrc).toContain('hideBackdrop = false');
    expect(prepSrc).toContain('{!hideBackdrop && (');
    expect(arenaSrc).toContain('hideBackdrop = false');
    expect(arenaSrc.match(/\{!hideBackdrop && \(/g)?.length).toBe(2);
  });
});
