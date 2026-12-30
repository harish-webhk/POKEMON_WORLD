import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ExchangeBackdrop, {
  POKEEXCHANGE_CAPSULE_BG_URL,
} from '../src/components/exchange/ExchangeBackdrop.tsx';
import {
  getCapsuleAccent,
  handleGlowPointerLeave,
  handleGlowPointerMove,
} from '../src/components/exchange/exchangeCapsuleHelpers.js';
import {
  playTabSwitch,
  playCapsuleSelect,
  playCodeCopy,
  playSwapConfirm,
  playEvolutionChime,
} from '../src/audio/exchangeSfx.ts';
import { audioEngine } from '../src/lib/audioEngine.ts';

const ROOT = process.cwd();

describe('PokéExchange (/exchange) Video-Match Glass-Capsule Rebuild', () => {
  beforeEach(() => {
    audioEngine.updateSettings({ muted: false, sfxEnabled: true, masterVolume: 0.8, sfxVolume: 0.85 });
  });

  it('ships the HD 12-column glass-capsule PNG asset at public/assets/exchange/exchange-capsule-grid.png', () => {
    const assetPath = path.join(ROOT, 'public/assets/exchange/exchange-capsule-grid.png');
    expect(fs.existsSync(assetPath)).toBe(true);
    const stat = fs.statSync(assetPath);
    expect(stat.size).toBeGreaterThan(100_000);
  });

  it('renders ExchangeBackdrop with fixed z-0 full-bleed capsule grid, dark-slate scrim, and ambient bubbles', () => {
    const html = renderToStaticMarkup(React.createElement(ExchangeBackdrop));
    expect(html).toContain('data-testid="pokeexchange-capsule-backdrop"');
    expect(html).toContain('data-testid="pokeexchange-capsule-scrim"');
    expect(html).toContain('data-testid="pokeexchange-ambient-bubbles"');
    expect(html).toMatch(/background-image:url\((?:&#x27;|')?\/assets\/exchange\/exchange-capsule-grid\.png/);
    expect(html).toContain('z-index:0');
    expect(html).toContain('rgba(10, 15, 28, 0.72)');
    expect(POKEEXCHANGE_CAPSULE_BG_URL).toBe('/assets/exchange/exchange-capsule-grid.png');
  });

  it('locks /exchange in index.html reload guard and App.jsx without cozy-pokemon-bg flash or duplicate AudioControls', () => {
    const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const appJsx = fs.readFileSync(path.join(ROOT, 'src/App.jsx'), 'utf8');
    const exchangePage = fs.readFileSync(path.join(ROOT, 'src/pages/PokeExchangePage.jsx'), 'utf8');

    expect(indexHtml).toContain("/assets/exchange/exchange-capsule-grid.png");
    expect(indexHtml).toMatch(/\/exchange\(/);
    expect(appJsx).toContain("route === 'exchange'");
    expect(appJsx).toContain("url('/assets/exchange/exchange-capsule-grid.png')");
    expect(appJsx).toMatch(/'raid',\s*\r?\n\s*'exchange',/);
    expect(exchangePage).toContain('<ExchangeBackdrop />');
    expect(exchangePage).toContain('<AudioControls variant="compact" />');
    expect(exchangePage).toContain('pl-dock-clearance');
  });

  it('provides all 5 Web Audio SFX cues in exchangeSfx.ts and strictly respects the global SFX mute toggle', () => {
    expect(typeof playTabSwitch).toBe('function');
    expect(typeof playCapsuleSelect).toBe('function');
    expect(typeof playCodeCopy).toBe('function');
    expect(typeof playSwapConfirm).toBe('function');
    expect(typeof playEvolutionChime).toBe('function');

    // When SFX toggle is disabled globally, every exchange SFX must stay silent (return false)
    audioEngine.updateSettings({ sfxEnabled: false });
    expect(playTabSwitch()).toBe(false);
    expect(playCapsuleSelect()).toBe(false);
    expect(playCodeCopy()).toBe(false);
    expect(playSwapConfirm()).toBe(false);
    expect(playEvolutionChime()).toBe(false);
  });

  it('maps all signature 12-column evolution & species capsule colors and pointer-tracking glow vars', () => {
    expect(getCapsuleAccent({ name: 'scyther' }).hex).toBe('#10b981');
    expect(getCapsuleAccent({ name: 'kadabra' }).hex).toBe('#a855f7');
    expect(getCapsuleAccent({ name: 'onix' }).hex).toBe('#94a3b8');
    expect(getCapsuleAccent({ name: 'feebas' }).hex).toBe('#06b6d4');
    expect(getCapsuleAccent({ name: 'electabuzz' }).hex).toBe('#facc15');
    expect(getCapsuleAccent({ name: 'porygon' }).hex).toBe('#e879f9');
    expect(getCapsuleAccent({ name: 'gyarados' }).hex).toBe('#0284c7');
    expect(getCapsuleAccent({ name: 'charizard' }).hex).toBe('#ef4444');

    const props = {};
    const fakeEl = {
      getBoundingClientRect: () => ({ left: 100, top: 200 }),
      style: {
        setProperty: (k, v) => {
          props[k] = v;
        },
      },
    };
    handleGlowPointerMove({ currentTarget: fakeEl, clientX: 145, clientY: 230 });
    expect(props['--glow-x']).toBe('45px');
    expect(props['--glow-y']).toBe('30px');
    expect(props['--glow-opacity']).toBe('1');

    handleGlowPointerLeave({ currentTarget: fakeEl });
    expect(props['--glow-opacity']).toBe('0');
  });

  it('wires color-coded glass lanes, layered capsule cylinders, and PrimaryActionDock across exchange tabs', () => {
    const pageSrc = fs.readFileSync(path.join(ROOT, 'src/pages/PokeExchangePage.jsx'), 'utf8');
    const directSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/exchange/DirectLinkTradeTab.jsx'),
      'utf8'
    );
    const wonderSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/exchange/WonderTradePortalTab.jsx'),
      'utf8'
    );
    const cssSrc = fs.readFileSync(path.join(ROOT, 'src/styles/index.css'), 'utf8');

    expect(pageSrc).toContain('pl-lane-gts');
    expect(pageSrc).toContain('pl-lane-link');
    expect(pageSrc).toContain('pl-lane-wonder');
    expect(pageSrc).toContain('pl-glass-capsule');
    expect(pageSrc).toContain('exchange-gts-dock');

    expect(directSrc).toContain('pl-glass-capsule');
    expect(directSrc).toContain('exchange-direct-trade-dock');
    expect(directSrc).toContain('playCodeCopy');
    expect(directSrc).not.toContain('function playTradeAudioCue');

    expect(wonderSrc).toContain('pl-lane-wonder');
    expect(wonderSrc).toContain('exchange-wonder-trade-dock');

    expect(cssSrc).toContain('.pl-glass-capsule-cap-top');
    expect(cssSrc).toContain('.pl-exchange-glow-surface');
    expect(cssSrc).toContain('220px circle at var(--glow-x');
  });
});
