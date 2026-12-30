import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import CreateGtsListingPanel from '../src/components/exchange/CreateGtsListingPanel.jsx';
import GtsPokemonPickerModal, {
  getSpecimenLockInfo,
  resolveSpecimenSprite,
} from '../src/components/exchange/GtsPokemonPickerModal.jsx';

const SAMPLE_ROSTER = [
  {
    id: 'mon-1',
    origin_key: 'catch:248:1',
    species_id: 248,
    display_name: 'Tyranitar',
    primary_type: 'rock',
    secondary_type: 'dark',
    cp: 2840,
    level: 40,
    is_shiny: true,
    in_squad: false,
    is_favorite: false,
    origin_source: 'PokéBox',
    artwork_url: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/248.png',
  },
  {
    id: 'mon-2',
    origin_key: 'catch:93:1',
    species_id: 93,
    display_name: 'Haunter',
    primary_type: 'ghost',
    secondary_type: 'poison',
    cp: 1620,
    level: 28,
    is_shiny: false,
    in_squad: false,
    is_favorite: false,
    artwork_url: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/93.png',
  },
  {
    id: 'mon-3',
    origin_key: 'catch:6:1',
    species_id: 6,
    display_name: 'Charizard',
    primary_type: 'fire',
    secondary_type: 'flying',
    cp: 3120,
    level: 45,
    is_shiny: false,
    in_squad: true,
    is_favorite: false,
    artwork_url: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/6.png',
  },
];

describe('PokéExchange (/exchange) — Visual Pokémon Picker & GTS Listing by Pokémon', () => {
  it('replaces text-only Offered Pokémon dropdown with visual sprite trigger and live holographic preview', () => {
    const html = renderToStaticMarkup(
      createElement(CreateGtsListingPanel, {
        tradeablePokemon: SAMPLE_ROSTER.slice(0, 2),
        allPokemon: SAMPLE_ROSTER,
        activeListedKeys: new Set(['mon-2']),
        postPokemonId: 'mon-1',
        setPostPokemonId: () => {},
        postWantedType: 'any',
        setPostWantedType: () => {},
        postWantedName: '',
        setPostWantedName: () => {},
        postWantedMinCp: 0,
        setPostWantedMinCp: () => {},
        postNote: '',
        setPostNote: () => {},
        busyAction: false,
        typeOptions: ['any', 'fire', 'water', 'dragon'],
        onSubmit: () => {},
        onClose: () => {},
        onNavigate: () => {},
      })
    );

    expect(html).toContain('data-testid="gts-offered-pokemon-trigger"');
    expect(html).toContain('data-testid="gts-live-preview-card"');
    expect(html).toContain('Tyranitar');
    expect(html).toContain('✦ SHINY');
    expect(html).toContain('CP 2,840');
    expect(html).toContain('Lv.40');
    expect(html).toContain('official-artwork/248.png');
    expect(html).toContain('PUBLISH LISTING');
    // Only Wanted Type remains a <select>; Offered Pokémon uses the visual picker trigger
    expect(html.match(/<select\b/g)?.length).toBe(1);
  });

  it('renders visual Pokémon picker modal at z-50 with search, All/Shiny/In Squad/In Box filters, 2-col desktop grid, and lock badges', () => {
    const activeKeys = new Set(['mon-2']);
    expect(getSpecimenLockInfo(SAMPLE_ROSTER[0], activeKeys).locked).toBe(false);
    expect(getSpecimenLockInfo(SAMPLE_ROSTER[1], activeKeys)).toMatchObject({
      locked: true,
      badge: 'ALREADY LISTED',
    });
    expect(getSpecimenLockInfo(SAMPLE_ROSTER[2], activeKeys)).toMatchObject({
      locked: true,
      badge: 'IN SQUAD',
    });
    expect(resolveSpecimenSprite({ species_id: 150 })).toContain('official-artwork/150.png');

    const modalHtml = renderToStaticMarkup(
      createElement(GtsPokemonPickerModal, {
        open: true,
        roster: SAMPLE_ROSTER,
        selectedPokemonId: 'mon-1',
        activeListedKeys: activeKeys,
        onSelect: () => {},
        onClose: () => {},
      })
    );

    expect(modalHtml).toContain('data-testid="gts-pokemon-picker-modal"');
    expect(modalHtml).toContain('fixed inset-0 z-50');
    expect(modalHtml).toContain('grid-cols-1 sm:grid-cols-2');
    expect(modalHtml).toContain('data-testid="gts-picker-search-input"');
    expect(modalHtml).toContain('All (3)');
    expect(modalHtml).toContain('✦ Shiny (1)');
    expect(modalHtml).toContain('In Squad (1)');
    expect(modalHtml).toContain('In Box (2)');
    expect(modalHtml).toContain('ALREADY LISTED');
    expect(modalHtml).toContain('IN SQUAD');
    expect(modalHtml).toContain('✦ SHINY');
    expect(modalHtml).toContain('BOX');
    expect(modalHtml).toContain('SQUAD');
    expect(modalHtml).toContain('pl-exchange-glow-surface');
  });

  it('wires Pokémon species filter strip, Group by Pokémon toggle, and keyboard Escape/Enter handling in /exchange', () => {
    const exchangeSrc = readFileSync(
      resolve(process.cwd(), 'src/pages/PokeExchangePage.jsx'),
      'utf8'
    );
    expect(exchangeSrc).toContain('data-testid="gts-species-filter-strip"');
    expect(exchangeSrc).toContain('data-testid="gts-group-by-pokemon-toggle"');
    expect(exchangeSrc).toContain('data-testid="gts-grouped-listings"');
    expect(exchangeSrc).toContain('All Pokémon');
    expect(exchangeSrc).toContain('Group by Pokémon');
    expect(exchangeSrc).toContain('allPokemon={caughtList}');
    expect(exchangeSrc).toContain('activeListedKeys={activeListedKeys}');

    const pickerSrc = readFileSync(
      resolve(process.cwd(), 'src/components/exchange/GtsPokemonPickerModal.jsx'),
      'utf8'
    );
    expect(pickerSrc).toContain("e.key === 'Escape'");
    expect(pickerSrc).toContain("e.key === 'Enter'");
    expect(pickerSrc).toContain("playSfx('sfx-char-pick'");
  });
});
