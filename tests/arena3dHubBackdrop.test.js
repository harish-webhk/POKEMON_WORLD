import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import Arena3DHubBackdrop, {
  ARENA_3D_BATTLE_BG_URL,
} from '../src/components/arena2d/Arena3DHubBackdrop.jsx';

describe('Arena 3D (/arena-3d) HD Battle Background & Parallax', () => {
  it('ships the remastered 16:9 HD battle artwork as a valid PNG in public/assets/arena', () => {
    const assetPath = resolve(
      process.cwd(),
      'public/assets/arena/arena-3d-battle-bg.png'
    );
    expect(existsSync(assetPath)).toBe(true);
    const stat = statSync(assetPath);
    expect(stat.size).toBeGreaterThan(100_000);

    // Verify PNG magic signature (89 50 4E 47 0D 0A 1A 0A)
    const buf = readFileSync(assetPath);
    expect(buf[0]).toBe(0x89);
    expect(buf[1]).toBe(0x50);
    expect(buf[2]).toBe(0x4e);
    expect(buf[3]).toBe(0x47);
    expect(ARENA_3D_BATTLE_BG_URL).toBe('/assets/arena/arena-3d-battle-bg.png');
  });

  it('renders z-0 full-bleed object-cover artwork with overscan transform, fallback gradient, and z-10 readability scrim', () => {
    const html = renderToStaticMarkup(React.createElement(Arena3DHubBackdrop));
    expect(html).toContain('data-testid="arena3d-hd-backdrop"');
    expect(html).toContain('fixed inset-0 z-0');
    expect(html).toContain('bg-gradient-to-br from-[#070b14]');
    expect(html).toContain('src="/assets/arena/arena-3d-battle-bg.png"');
    expect(html).toContain('object-cover object-center');
    expect(html).toContain('translate3d(0px, 0px, 0px) scale(1.045)');
    expect(html).toContain('data-testid="arena3d-hd-scrim"');
    expect(html).toContain('fixed inset-0 z-10');
  });

  it('clamps GPU-composited parallax to ±14px and disables motion under prefers-reduced-motion', () => {
    const src = readFileSync(
      resolve(process.cwd(), 'src/components/arena2d/Arena3DHubBackdrop.jsx'),
      'utf8'
    );
    expect(src).toContain('MAX_PARALLAX_PX = 14');
    expect(src).toContain('(prefers-reduced-motion: reduce)');
    expect(src).toContain('(hover: hover) and (pointer: fine)');
    expect(src).toContain('translate3d(');
    expect(src).toContain('onError={() => setImgFailed(true)}');
  });

  it('wires Arena3DHubBackdrop into /arena-3d without legacy backdrop overlays or mode-switch layout shifts', () => {
    const pageSrc = readFileSync(
      resolve(process.cwd(), 'src/pages/PokemonArena2DPage.jsx'),
      'utf8'
    );
    expect(pageSrc).toContain("import Arena3DHubBackdrop from '../components/arena2d/Arena3DHubBackdrop.jsx'");
    expect(pageSrc).toContain('<Arena3DHubBackdrop />');
    expect(pageSrc).not.toContain('ArenaHeroBackdrop');
    expect(pageSrc).not.toContain('card-arena-3d.jpg');
    expect(pageSrc).not.toContain('lobby-vignette');
    expect(pageSrc).not.toContain('esports-hex-grid');

    // Keep top bar above scrim (z-30) and main split stage above scrim (z-20)
    expect(pageSrc).toContain('relative z-30 max-w-[1520px]');
    expect(pageSrc).toContain('relative z-20 max-w-[1520px]');

    // Verify all core modes and HUD controls remain intact without vertical jump shift
    expect(pageSrc).toContain('Back to Main App');
    expect(pageSrc).toContain('How to Play');
    expect(pageSrc).toContain('Settings');
    expect(pageSrc).toContain('SELECT MODE');
    expect(pageSrc).toContain('POKÉMON');
    expect(pageSrc).toContain('ARENA 3D');
    expect(pageSrc).not.toMatch(/isSelected[\s\S]{0,160}-translate-y-0\.5/);
  });
});
