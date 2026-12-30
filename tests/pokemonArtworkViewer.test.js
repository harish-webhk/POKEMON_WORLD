import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const { default: PokemonArtworkViewer } = await import('../src/components/PokemonArtworkViewer.jsx');
const { default: PokemonDetailPage } = await import('../src/pages/PokemonDetailPage.jsx');

describe('Click-to-Expand Pokémon Artwork Viewer', () => {
  it('renders nothing when closed and renders full cinematic modal for Normal artwork when open', () => {
    const closedHtml = renderToStaticMarkup(
      createElement(PokemonArtworkViewer, {
        open: false,
        onClose: () => {},
        name: 'Charizard',
        dexNumber: '#0006',
        officialArtworkUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/6.png',
      })
    );
    expect(closedHtml).toBe('');

    const openHtml = renderToStaticMarkup(
      createElement(PokemonArtworkViewer, {
        open: true,
        onClose: () => {},
        name: 'Charizard',
        dexNumber: '#0006',
        shiny: false,
        officialArtworkUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/6.png',
        officialArtworkShinyUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/shiny/6.png',
      })
    );

    expect(openHtml).toContain('role="dialog"');
    expect(openHtml).toContain('aria-modal="true"');
    expect(openHtml).toContain('#0006');
    expect(openHtml).toContain('Charizard');
    expect(openHtml).toContain('aria-label="Close artwork viewer"');
    expect(openHtml).toContain('/official-artwork/6.png');
    expect(openHtml).not.toContain('/official-artwork/shiny/6.png');
    expect(openHtml).not.toContain('>Shiny<');
  });

  it('displays Shiny official artwork and Mega/Alternate form badge accurately when active', () => {
    const shinyMegaHtml = renderToStaticMarkup(
      createElement(PokemonArtworkViewer, {
        open: true,
        onClose: () => {},
        name: 'Mega Charizard X',
        dexNumber: '#0006',
        formLabel: 'Mega',
        shiny: true,
        officialArtworkUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/10034.png',
        officialArtworkShinyUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/shiny/10034.png',
      })
    );

    expect(shinyMegaHtml).toContain('Mega Charizard X');
    expect(shinyMegaHtml).toContain('Mega');
    expect(shinyMegaHtml).toContain('Shiny');
    expect(shinyMegaHtml).toContain('/official-artwork/shiny/10034.png');
    expect(shinyMegaHtml).toContain('Mega Charizard X (Shiny)');
  });

  it('renders graceful placeholder when no artwork URLs exist', () => {
    const emptyArtHtml = renderToStaticMarkup(
      createElement(PokemonArtworkViewer, {
        open: true,
        onClose: () => {},
        name: 'MissingNo',
        dexNumber: '#0000',
      })
    );

    expect(emptyArtHtml).toContain('MissingNo artwork unavailable');
    expect(emptyArtHtml).toContain('No Artwork');
  });

  it('integrates clickable artwork trigger, Escape/backdrop/scroll-lock, and reduced-motion rules properly', () => {
    const detailSrc = readFileSync(resolve('src/pages/PokemonDetailPage.jsx'), 'utf8');
    const viewerSrc = readFileSync(resolve('src/components/PokemonArtworkViewer.jsx'), 'utf8');
    const cssSrc = readFileSync(resolve('src/styles/index.css'), 'utf8');

    expect(typeof PokemonDetailPage).toBe('function');
    expect(detailSrc).toContain('setArtworkViewerOpen(true)');
    expect(detailSrc).toContain('<PokemonArtworkViewer');
    expect(detailSrc).toContain('activeArtworkFormLabel');
    expect(detailSrc).toContain('Expand');
    expect(detailSrc).toContain('cursor-zoom-in');
    expect(detailSrc).toContain('shiny={shiny}');

    // Keyboard Escape, backdrop click, body scroll lock, zoom & pan, reduced motion
    expect(viewerSrc).toContain("event.key === 'Escape'");
    expect(viewerSrc).toContain("document.body.style.overflow = 'hidden'");
    expect(viewerSrc).toContain('document.body.style.overflow = previousOverflow');
    expect(viewerSrc).toContain('onClick={() => onClose?.()}');
    expect(viewerSrc).toContain('onWheel={handleWheel}');
    expect(viewerSrc).toContain('onPointerMove={handlePointerMove}');
    expect(viewerSrc).toContain('prefers-reduced-motion: reduce');
    expect(cssSrc).toContain('.artwork-viewer-overlay');
    expect(cssSrc).toContain('.artwork-viewer-stage');
  });
});
