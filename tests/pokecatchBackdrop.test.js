import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import PokeCatchBackdrop, {
  POKECATCH_FOREST_BG_URL,
} from '../src/components/catch/PokeCatchBackdrop.jsx';

describe('PokéCatch (/catch) Ash & Pikachu Forest HD Background', () => {
  it('ships the 2000x1125 HD forest artwork in public/assets/catch/pokecatch-forest-bg.jpg', () => {
    const assetPath = resolve(
      process.cwd(),
      'public/assets/catch/pokecatch-forest-bg.jpg'
    );
    expect(existsSync(assetPath)).toBe(true);
    expect(statSync(assetPath).size).toBeGreaterThan(200_000);
    expect(POKECATCH_FOREST_BG_URL).toBe('/assets/catch/pokecatch-forest-bg.jpg');
  });

  it('renders full-bleed z-0 forest backdrop and z-[1] readability scrim', () => {
    const html = renderToStaticMarkup(React.createElement(PokeCatchBackdrop));
    expect(html).toContain('data-testid="pokecatch-hd-backdrop"');
    expect(html).toContain('fixed inset-0 z-0');
    expect(html).toContain('src="/assets/catch/pokecatch-forest-bg.jpg"');
    expect(html).toContain('object-cover object-center');
    expect(html).toContain('data-testid="pokecatch-hd-scrim"');
    expect(html).toContain('fixed inset-0 z-[1]');
  });

  it('wires PokeCatchBackdrop into CatchWorldHub and locks /catch wallpaper in App.jsx', () => {
    const hubSrc = readFileSync(
      resolve(process.cwd(), 'src/components/catch/CatchWorldHub.jsx'),
      'utf8'
    );
    const appSrc = readFileSync(resolve(process.cwd(), 'src/App.jsx'), 'utf8');
    expect(hubSrc).toContain('<PokeCatchBackdrop />');
    expect(appSrc).toContain("url('/assets/catch/pokecatch-forest-bg.jpg')");
  });
});
