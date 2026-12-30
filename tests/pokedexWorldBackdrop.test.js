import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import PokedexWorldBackdrop, {
  POKEDEX_WORLD_BG_URL,
} from '../src/components/PokedexWorldBackdrop.jsx';

describe('Pokédex & Pokémon Details Panoramic World Background', () => {
  it('ships the uploaded Pokémon world artwork in public/assets/pokedex/pokedex-world-bg.jpg', () => {
    const assetPath = resolve(
      process.cwd(),
      'public/assets/pokedex/pokedex-world-bg.jpg'
    );
    expect(existsSync(assetPath)).toBe(true);
    expect(statSync(assetPath).size).toBeGreaterThan(50_000);
    expect(POKEDEX_WORLD_BG_URL).toBe('/assets/pokedex/pokedex-world-bg.jpg');
  });

  it('renders full-bleed z-0 artwork with object-cover, fallback gradient, and z-[1] readability scrim', () => {
    const html = renderToStaticMarkup(React.createElement(PokedexWorldBackdrop));
    expect(html).toContain('data-testid="pokedex-world-backdrop"');
    expect(html).toContain('fixed inset-0 z-0');
    expect(html).toContain('src="/assets/pokedex/pokedex-world-bg.jpg"');
    expect(html).toContain('object-cover object-center');
    expect(html).toContain('data-testid="pokedex-world-scrim"');
    expect(html).toContain('fixed inset-0 z-[1]');
  });

  it('wires PokedexWorldBackdrop into both Pokédex (/pokedex) and Pokémon Details (/pokemon & /pokemon/:id)', () => {
    const catalogueSrc = readFileSync(
      resolve(process.cwd(), 'src/pages/PokemonCataloguePage.jsx'),
      'utf8'
    );
    const detailSrc = readFileSync(
      resolve(process.cwd(), 'src/pages/PokemonDetailPage.jsx'),
      'utf8'
    );
    const cssSrc = readFileSync(
      resolve(process.cwd(), 'src/styles/index.css'),
      'utf8'
    );

    expect(catalogueSrc).toContain("import PokedexWorldBackdrop from '../components/PokedexWorldBackdrop.jsx'");
    expect(catalogueSrc).toContain('<PokedexWorldBackdrop />');
    expect(catalogueSrc).not.toContain('ArenaHeroBackdrop');

    expect(detailSrc).toContain("import PokedexWorldBackdrop from '../components/PokedexWorldBackdrop.jsx'");
    expect(detailSrc.match(/<PokedexWorldBackdrop \/>/g)?.length).toBe(2);
    expect(detailSrc).not.toContain('ArenaHeroBackdrop');

    // Ensure legacy .details-page dimming override is removed
    expect(cssSrc).not.toContain('.details-page > .pointer-events-none img { opacity:.24 !important; }');
  });
});
