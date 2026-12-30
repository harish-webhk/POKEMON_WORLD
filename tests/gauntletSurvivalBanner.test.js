import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AuthProvider } from '../src/hooks/useAuth.jsx';
import { PokemonStorageProvider } from '../src/hooks/usePokemonStorage.jsx';
import { ProgressionProvider } from '../src/hooks/useProgression.jsx';
import { ProPassProvider } from '../src/context/ProPassContext.tsx';
import GameHomePage from '../src/pages/GameHomePage.jsx';

const ROOT = process.cwd();

describe('GAUNTLET // ENDLESS SURVIVAL Banner (Zamazenta Left & Top-Right SURVIVAL Pill)', () => {
  it('ships the high-res Crowned Shield Zamazenta Gauntlet banner at public/assets/banners/gauntlet-survival-zamazenta-bg.png', () => {
    const assetPath = path.join(ROOT, 'public/assets/banners/gauntlet-survival-zamazenta-bg.png');
    expect(fs.existsSync(assetPath)).toBe(true);
    expect(fs.statSync(assetPath).size).toBeGreaterThan(200_000);
  });

  it('renders the Gauntlet card with responsive focal framing, dark bottom scrim, no duplicate floating mascot, and top-right frosted SURVIVAL pill', () => {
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
            React.createElement(
              ProPassProvider,
              null,
              React.createElement(GameHomePage, { onNavigate: () => {} })
            )
          )
        )
      )
    );

    expect(html).toContain('/assets/banners/gauntlet-survival-zamazenta-bg.png');
    expect(html).toContain('object-[12%_center] md:object-center');
    expect(html).toContain('linear-gradient(to top, rgba(10, 15, 28, 0.90), transparent 65%)');
    expect(html).toContain('data-testid="gauntlet-survival-badge"');
    expect(html).toContain('top:12px;right:12px;z-index:20');
    expect(html).toContain('rgba(10, 15, 28, 0.82)');
    expect(html).toContain('GAUNTLET // ENDLESS SURVIVAL');
    expect(html).toContain('Face escalating waves of trainer challenges.');
    expect(html).not.toContain('/assets/mascots/zacian-crowned.png');
  });
});
