import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const queryOrders = [];
const mockChain = {
  select: vi.fn(() => mockChain),
  or: vi.fn(() => mockChain),
  eq: vi.fn(() => mockChain),
  is: vi.fn(() => mockChain),
  order: vi.fn((col, opts) => {
    queryOrders.push([col, opts]);
    return mockChain;
  }),
  range: vi.fn(async () => ({
    data: [],
    count: 0,
    error: null,
  })),
};

vi.mock('../src/services/supabaseClient.js', () => ({
  isSupabaseConfigured: () => true,
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: null }, error: null })),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: () => {} } } })),
    },
    from: vi.fn(() => mockChain),
  },
}));

const { AuthProvider } = await import('../src/hooks/useAuth.jsx');
const { ProgressionProvider } = await import('../src/hooks/useProgression.jsx');
const { fetchPokemonCatalogue } = await import('../src/services/pokemonService.js');
const { default: PokemonCataloguePage } = await import('../src/pages/PokemonCataloguePage.jsx');
const { default: PokemonCard } = await import('../src/components/PokemonCard.jsx');

const SAMPLE_POKEMON = [
  {
    id: 1,
    species_id: 1,
    name: 'bulbasaur',
    display_name: 'Bulbasaur',
    form_classification: 'default',
    primary_type: 'grass',
    secondary_type: 'poison',
    base_stat_total: 318,
    official_artwork_url: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/1.png',
    pokemon_species: {
      id: 1,
      genus: 'Seed Pokémon',
      generation_id: 1,
      is_legendary: false,
      is_mythical: false,
    },
    pokemon_stats: {
      hp: 45,
      attack: 49,
      defense: 49,
      special_attack: 65,
      special_defense: 65,
      speed: 45,
      base_stat_total: 318,
    },
  },
  {
    id: 10033,
    species_id: 3,
    name: 'venusaur-mega',
    display_name: 'Mega Venusaur',
    form_classification: 'mega',
    primary_type: 'grass',
    secondary_type: 'poison',
    base_stat_total: 625,
    official_artwork_url: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/10033.png',
    pokemon_species: {
      id: 3,
      genus: 'Seed Pokémon',
      generation_id: 1,
      is_legendary: false,
      is_mythical: false,
    },
    pokemon_stats: {
      hp: 80,
      attack: 100,
      defense: 123,
      special_attack: 122,
      special_defense: 120,
      speed: 80,
      base_stat_total: 625,
    },
  },
  {
    id: 10195,
    species_id: 3,
    name: 'venusaur-gmax',
    display_name: 'Gigantamax Venusaur',
    form_classification: 'gmax',
    primary_type: 'grass',
    secondary_type: 'poison',
    base_stat_total: 525,
    official_artwork_url: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/10195.png',
    pokemon_species: {
      id: 3,
      genus: 'Seed Pokémon',
      generation_id: 1,
      is_legendary: false,
      is_mythical: false,
    },
    pokemon_stats: {
      hp: 80,
      attack: 82,
      defense: 83,
      special_attack: 100,
      special_defense: 100,
      speed: 80,
      base_stat_total: 525,
    },
  },
];

describe('Pokédex Catalogue Esports Redesign & Filters', () => {
  it('renders shared sidebar, header, filter toolbar, 4-column grid, and genuine counts cleanly via SSR', () => {
    const html = renderToStaticMarkup(
      createElement(
        AuthProvider,
        null,
        createElement(
          ProgressionProvider,
          null,
          createElement(PokemonCataloguePage, {
            onNavigate: () => {},
            onSelectPokemon: () => {},
            catalogue: {
              filters: {
                search: '',
                generation: 'all',
                primaryType: 'all',
                secondaryType: 'all',
                legendaryStatus: 'all',
                mythicalStatus: 'all',
                formClassification: 'all',
                sortBy: 'dex',
                sortDirection: 'asc',
                page: 1,
                pageSize: 24,
              },
              updateFilter: () => {},
              resetFilters: () => {},
              items: SAMPLE_POKEMON,
              totalCount: 1351,
              totalPages: 57,
              stats: { pokemon: 1351 },
              loading: false,
              error: null,
            },
          })
        )
      )
    );

    expect(html).toContain('POKÉMON · NATIONAL CATALOGUE');
    expect(html).toContain('Pokédex Catalogue');
    expect(html).toContain('LIVE DATA');
    expect(html).toContain('Connected');
    expect(html).toContain('More Filters');
    expect(html).toContain('Name (A–Z)');
    expect(html).toContain('Name (Z–A)');
    expect(html).toContain('Generation');
    expect(html).toContain('xl:grid-cols-4');
    expect(html).toContain('Showing');
    expect(html).toContain('1351');
    expect(html).toContain('varieties');

    // Card badges & 6-stat visualization
    expect(html).toContain('#0001');
    expect(html).toContain('Bulbasaur');
    expect(html).toContain('Mega Venusaur');
    expect(html).toContain('Gigantamax Venusaur');
    expect(html).toContain('>Mega<');
    expect(html).toContain('>G-Max<');
    expect(html).toContain('BST 318');
    expect(html).toContain('BST 625');
    for (const stat of ['HP', 'ATK', 'DEF', 'SPA', 'SPD', 'SPE']) {
      expect(html).toContain(stat);
    }
  });

  it('supports sorting Pokédex catalogue by display_name and generation ascending and descending', async () => {
    queryOrders.length = 0;
    await fetchPokemonCatalogue({ sortBy: 'name', sortDirection: 'asc', page: 1, pageSize: 24 });
    expect(queryOrders[0]).toEqual(['display_name', { ascending: true }]);

    queryOrders.length = 0;
    await fetchPokemonCatalogue({ sortBy: 'name', sortDirection: 'desc', page: 2, pageSize: 24 });
    expect(queryOrders[0]).toEqual(['display_name', { ascending: false }]);

    queryOrders.length = 0;
    await fetchPokemonCatalogue({ sortBy: 'generation', sortDirection: 'desc', page: 1, pageSize: 24 });
    expect(queryOrders[0]).toEqual(['generation_id', { ascending: false }]);
  });

  it('renders PokemonCard stats accurately when passed custom Pokémon variety', () => {
    const html = renderToStaticMarkup(
      createElement(PokemonCard, {
        pokemon: SAMPLE_POKEMON[1],
        onSelect: () => {},
      })
    );
    expect(html).toContain('Mega Venusaur');
    expect(html).toContain('#0003');
    expect(html).toContain('123');
    expect(html).toContain('BST 625');
  });
});
