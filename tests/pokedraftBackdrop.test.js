import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import PokeDraftBackdrop, {
  POKEDRAFT_HD_BG_URL,
} from '../src/components/draft/PokeDraftBackdrop.jsx';

describe('PokéDraft Locked Static Ash & Signature Pokémon Roster Backdrop', () => {
  it('ships the locked Ash roster artwork in public/assets/pokedraft/pokedraft-ash-roster-bg.jpg and removes old starters asset', () => {
    const assetPath = path.resolve(
      process.cwd(),
      'public/assets/pokedraft/pokedraft-ash-roster-bg.jpg'
    );
    const oldAssetPath = path.resolve(
      process.cwd(),
      'public/assets/pokedraft/pokedraft-starters-bg.jpg'
    );
    expect(fs.existsSync(assetPath)).toBe(true);
    expect(fs.statSync(assetPath).size).toBeGreaterThan(500_000);
    expect(fs.existsSync(oldAssetPath)).toBe(false);
  });

  it('renders a strictly locked static backdrop with zero parallax, zero scroll movement, and zero scale jump', () => {
    expect(POKEDRAFT_HD_BG_URL).toBe('/assets/pokedraft/pokedraft-ash-roster-bg.jpg');
    const html = renderToStaticMarkup(React.createElement(PokeDraftBackdrop));
    expect(html).toContain('data-testid="pokedraft-hd-backdrop"');
    expect(html).toContain('data-testid="pokedraft-hd-scrim"');
    expect(html).toContain('/assets/pokedraft/pokedraft-ash-roster-bg.jpg');
    expect(html).toContain('background-attachment:fixed');
    expect(html).toContain('transform:none');

    const backdropSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/draft/PokeDraftBackdrop.jsx'),
      'utf8'
    );
    expect(backdropSrc).not.toContain('pointermove');
    expect(backdropSrc).not.toContain('scrollY');
    expect(backdropSrc).not.toContain('scale(1.04)');
    expect(backdropSrc).not.toContain('will-change-transform');
  });

  it('locks the identical static image across index.html, LoadingScreen.tsx, and App.jsx during loading & hydration', () => {
    const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.jsx'), 'utf8');
    const htmlSrc = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
    const loadingSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/LoadingScreen.tsx'),
      'utf8'
    );

    expect(appSrc).toContain("url('/assets/pokedraft/pokedraft-ash-roster-bg.jpg')");
    expect(appSrc).toContain(
      "lockedBackgroundUrl={isPokeDraftWallpaperRoute ? '/assets/pokedraft/pokedraft-ash-roster-bg.jpg' : null}"
    );
    expect(htmlSrc).toContain('/assets/pokedraft/pokedraft-ash-roster-bg.jpg');
    expect(loadingSrc).toContain('lockedBackgroundUrl');
    expect(loadingSrc).toContain("backgroundAttachment: 'fixed'");
    expect(loadingSrc).toContain("transform: 'none'");
  });

  it('mounts PokeDraftBackdrop across all loading, error, setup, draft, and local draft states', () => {
    const matchupSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/pages/TrainerMatchupPage.jsx'),
      'utf8'
    );
    const randomDraftSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/pages/RandomDraftStagePage.jsx'),
      'utf8'
    );
    const localDraftSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/pages/LocalDraftPage.jsx'),
      'utf8'
    );
    const landingSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/draft/PokeDraftLanding.jsx'),
      'utf8'
    );
    const arenaSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/draft/DraftArenaView.jsx'),
      'utf8'
    );

    expect(matchupSrc.match(/<PokeDraftBackdrop \/>/g)?.length).toBeGreaterThanOrEqual(5);
    expect(randomDraftSrc.match(/<PokeDraftBackdrop \/>/g)?.length).toBeGreaterThanOrEqual(5);
    expect(localDraftSrc.match(/<PokeDraftBackdrop \/>/g)?.length).toBeGreaterThanOrEqual(4);
    expect(landingSrc).toContain('<PokeDraftBackdrop />');
    expect(arenaSrc).toContain('<PokeDraftBackdrop />');
  });
});
