import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const readSource = (relPath) => fs.readFileSync(path.join(ROOT, relPath), 'utf8');

describe('Cozy Pokémon Aurora Wallpaper & Global Frosted-Glassmorphism Design System', () => {
  it('ships the high-res cozy-pokemon-bg.png wallpaper in public/images/', () => {
    const wallpaperPath = path.join(ROOT, 'public', 'images', 'cozy-pokemon-bg.png');
    expect(fs.existsSync(wallpaperPath)).toBe(true);
    const stat = fs.statSync(wallpaperPath);
    expect(stat.size).toBeGreaterThan(100_000);
  });

  it('defines reusable frosted-glassmorphism utility tokens in src/styles/index.css', () => {
    const css = readSource('src/styles/index.css');
    expect(css).toContain('.glass-panel');
    expect(css).toContain('.glass-interactive');
    expect(css).toContain('.glass-inset');
    expect(css).toContain('.glass-pill');
    expect(css).toContain('.btn-aurora-cta');
    expect(css).toContain('.pl-glass-card');
    expect(css).toContain('.pl-glass-card-hover');
    expect(css).toContain('.pl-glass-inset');
    expect(css).toContain('.pl-glass-pill');
    expect(css).toContain('.pl-title-gradient');
    expect(css).toContain('.pl-btn-primary');
    expect(css).toContain('.pl-btn-cyan');
    expect(css).toContain('.pl-btn-gold');
    expect(css).toContain('.pl-input');
    expect(css).toContain('backdrop-filter: blur(12px)');
  });

  it('applies cozy-pokemon-bg.png, mobile-safe bg-scroll md:bg-fixed, and readability scrim globally in App.jsx', () => {
    const appSrc = readSource('src/App.jsx');
    expect(appSrc).toContain('data-testid="global-wallpaper-layer"');
    expect(appSrc).toContain("url('/images/cozy-pokemon-bg.png')");
    expect(appSrc).toContain('bg-scroll md:bg-fixed');
    expect(appSrc).toContain('data-testid="global-readability-scrim"');
    expect(appSrc).toContain('from-[#070b14]/45 via-[#070b14]/25 to-[#070b14]/55');
    expect(appSrc).toContain('min-h-dvh overflow-x-hidden');
  });

  it('applies cozy-pokemon-bg.png and frosted translucent cards to GameHomePage.jsx', () => {
    const homeSrc = readSource('src/pages/GameHomePage.jsx');
    expect(homeSrc).toContain("url('/images/cozy-pokemon-bg.png')");
    expect(homeSrc).toContain('bg-scroll md:bg-fixed');
    expect(homeSrc).toContain('from-[#070b14]/45 via-[#070b14]/25 to-[#070b14]/55');
    expect(homeSrc).toContain('backdrop-blur-md');
    expect(homeSrc).toContain('ring-1 ring-inset ring-white/10');
  });

  it('styles global BackButton as a frosted-glass pill with 44px minimum touch target', () => {
    const backBtnSrc = readSource('src/components/BackButton.jsx');
    expect(backBtnSrc).toContain('min-h-[44px]');
    expect(backBtnSrc).toContain('rounded-full');
    expect(backBtnSrc).toContain('bg-[#0d1422]/65');
    expect(backBtnSrc).toContain('backdrop-blur-md');
    expect(backBtnSrc).toContain('border-white/20');
  });

  it('keeps Arena 3D views transparent over the global wallpaper with zero opaque dark root wrappers', () => {
    const arenaSrc = readSource('src/pages/PokemonArena2DPage.jsx');
    expect(arenaSrc).toContain('min-h-dvh bg-transparent');
    expect(arenaSrc).not.toMatch(/min-h-(?:screen|dvh)\s+bg-\[#070B12\]/);
    expect(arenaSrc).not.toMatch(/min-h-(?:screen|dvh)\s+bg-\[#060a12\]/);
    expect(arenaSrc).not.toMatch(/min-h-(?:screen|dvh)\s+bg-\[#0B0F17\]/);
    expect(arenaSrc).not.toMatch(/min-h-(?:screen|dvh)\s+bg-\[#0A0E17\]/);
  });

  it('applies consistent frosted-glass cards to AboutDev.tsx and Donate.tsx', () => {
    const aboutSrc = readSource('src/pages/AboutDev.tsx');
    const donateSrc = readSource('src/pages/Donate.tsx');
    expect(aboutSrc).toContain('bg-[#0d1422]/60');
    expect(aboutSrc).toContain('ring-1 ring-inset ring-white/10');
    expect(donateSrc).toContain('bg-[#0d1422]/60');
    expect(donateSrc).toContain('ring-1 ring-inset ring-white/10');
  });
});
