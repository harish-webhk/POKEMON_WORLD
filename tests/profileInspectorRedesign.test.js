import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const mockDetailState = {
  detail: null,
  loading: false,
  error: null,
};

vi.mock('../src/services/supabaseClient.js', () => ({
  isSupabaseConfigured: () => true,
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: null }, error: null })),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: () => {} } } })),
    },
    from: vi.fn(() => {
      const chain = {
        select: vi.fn(() => chain),
        or: vi.fn(() => chain),
        eq: vi.fn(() => chain),
        is: vi.fn(() => chain),
        order: vi.fn(() => chain),
        limit: vi.fn(() => chain),
        range: vi.fn(async () => ({ data: [], count: 0, error: null })),
      };
      return chain;
    }),
  },
}));

vi.mock('../src/hooks/usePokemonDetail.js', () => ({
  usePokemonDetail: () => mockDetailState,
}));

const { AuthProvider } = await import('../src/hooks/useAuth.jsx');
const { ProgressionProvider } = await import('../src/hooks/useProgression.jsx');
const { buildTypeMatrix } = await import('../src/utils/typeEffectiveness.js');
const { default: PokemonDetailPage } = await import('../src/pages/PokemonDetailPage.jsx');
const { default: PokemonCataloguePage } = await import('../src/pages/PokemonCataloguePage.jsx');

const SIX_FEATURED = [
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
    pokemon_species: { id: 1, genus: 'Seed Pokémon', generation_id: 1 },
    pokemon_stats: { hp: 45, attack: 49, defense: 49, special_attack: 65, special_defense: 65, speed: 45, base_stat_total: 318 },
  },
  {
    id: 2,
    species_id: 2,
    name: 'ivysaur',
    display_name: 'Ivysaur',
    form_classification: 'default',
    primary_type: 'grass',
    secondary_type: 'poison',
    base_stat_total: 405,
    official_artwork_url: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/2.png',
    pokemon_species: { id: 2, genus: 'Seed Pokémon', generation_id: 1 },
    pokemon_stats: { hp: 60, attack: 62, defense: 63, special_attack: 80, special_defense: 80, speed: 60, base_stat_total: 405 },
  },
  {
    id: 3,
    species_id: 3,
    name: 'venusaur',
    display_name: 'Venusaur',
    form_classification: 'default',
    primary_type: 'grass',
    secondary_type: 'poison',
    base_stat_total: 525,
    official_artwork_url: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/3.png',
    pokemon_species: { id: 3, genus: 'Seed Pokémon', generation_id: 1 },
    pokemon_stats: { hp: 80, attack: 82, defense: 83, special_attack: 100, special_defense: 100, speed: 80, base_stat_total: 525 },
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
    pokemon_species: { id: 3, genus: 'Seed Pokémon', generation_id: 1 },
    pokemon_stats: { hp: 80, attack: 100, defense: 123, special_attack: 122, special_defense: 120, speed: 80, base_stat_total: 625 },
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
    pokemon_species: { id: 3, genus: 'Seed Pokémon', generation_id: 1 },
    pokemon_stats: { hp: 80, attack: 82, defense: 83, special_attack: 100, special_defense: 100, speed: 80, base_stat_total: 525 },
  },
  {
    id: 4,
    species_id: 4,
    name: 'charmander',
    display_name: 'Charmander',
    form_classification: 'default',
    primary_type: 'fire',
    secondary_type: null,
    base_stat_total: 309,
    official_artwork_url: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/4.png',
    pokemon_species: { id: 4, genus: 'Lizard Pokémon', generation_id: 1 },
    pokemon_stats: { hp: 39, attack: 52, defense: 43, special_attack: 60, special_defense: 50, speed: 65, base_stat_total: 309 },
  },
];

describe('Pokémon Profile Inspector / Discovery Lab redesign', () => {
  it('renders Discovery Lab landing page with shared sidebar, toolbar, 6 featured cards, all 18 types, and knowledge panel', () => {
    mockDetailState.detail = null;
    mockDetailState.loading = false;
    mockDetailState.error = null;

    const html = renderToStaticMarkup(
      createElement(
        AuthProvider,
        null,
        createElement(
          ProgressionProvider,
          null,
          createElement(PokemonDetailPage, {
            pokemonId: null,
            typeMatrix: [],
            onNavigate: () => {},
            catalogue: {
              items: SIX_FEATURED,
              totalCount: 1351,
              loading: false,
              error: null,
            },
          })
        )
      )
    );

    // Sidebar-free Discovery Lab renders cleanly without legacy left sidebar
    expect(html).not.toContain('esports-sidebar');

    // Header & real connection state + exit
    expect(html).toContain('POKÉMON DRAFT ARENA · DISCOVERY LAB');
    expect(html).toContain('Pokémon Profile');
    expect(html).toContain('Inspector');
    expect(html).toContain('Discover, explore and analyze every Pokémon.');
    expect(html).toContain('LIVE DATA');
    expect(html).toContain('Connected');
    expect(html).toContain('Exit');

    // Search & Discovery Toolbar
    expect(html).toContain('Search Pokémon by name, Pokédex number or form...');
    expect(html).toContain('Random Pokémon');
    expect(html).toContain('Browse Pokédex');

    // Featured Pokémon showcase using real catalogue entries
    expect(html).toContain('CURATED FROM YOUR CATALOGUE');
    expect(html).toContain('Featured Pokémon');
    expect(html).toContain('View full catalogue');
    expect(html).toContain('xl:grid-cols-6');
    for (const name of ['Bulbasaur', 'Ivysaur', 'Venusaur', 'Mega Venusaur', 'Gigantamax Venusaur', 'Charmander']) {
      expect(html).toContain(name);
    }
    expect(html).toContain('>Mega<');
    expect(html).toContain('>G-Max<');

    // Explore by Type (all 18 standard Pokémon types)
    expect(html).toContain('FIND YOUR BATTLE STYLE');
    expect(html).toContain('Explore by Type');
    for (const typeName of [
      'Fire', 'Water', 'Grass', 'Electric', 'Psychic', 'Dragon',
      'Dark', 'Ice', 'Fighting', 'Ghost', 'Ground', 'Flying',
      'Normal', 'Poison', 'Bug', 'Rock', 'Steel', 'Fairy',
    ]) {
      expect(html).toContain(`>${typeName}<`);
    }

    // Right-Side Knowledge Base Panel
    expect(html).toContain('THE WORLD OF POKÉMON IS WAITING');
    expect(html).toContain('Every Pokémon Has a Story');
    expect(html).toContain('Explore Pokémon');
    expect(html).toContain('DISCOVER MORE');
    expect(html).toContain('Build your knowledge base');
    expect(html).toContain('LEGENDARY');
    expect(html).toContain('MYTHICAL');
    expect(html).toContain('MEGA FORMS');
  });

  it('shows Offline and Disconnected when catalogue reports a connection error', () => {
    const html = renderToStaticMarkup(
      createElement(
        AuthProvider,
        null,
        createElement(
          ProgressionProvider,
          null,
          createElement(PokemonDetailPage, {
            pokemonId: null,
            typeMatrix: [],
            onNavigate: () => {},
            catalogue: {
              items: [],
              totalCount: 0,
              loading: false,
              error: 'Network unreachable',
            },
          })
        )
      )
    );

    expect(html).toContain('Offline');
    expect(html).toContain('Disconnected');
    expect(html).not.toContain('LIVE DATA');
  });

  it('preserves full detail inspector UI when a pokemonId is selected', () => {
    mockDetailState.detail = {
      id: 6,
      species_id: 6,
      name: 'charizard',
      display_name: 'Charizard',
      form_classification: 'default',
      primary_type: 'fire',
      secondary_type: 'flying',
      height: 17,
      weight: 905,
      base_stat_total: 534,
      official_artwork_url: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/6.png',
      siblingVarieties: [
        { id: 6, name: 'charizard', display_name: 'Charizard', form_classification: 'default' },
        { id: 10034, name: 'charizard-mega-x', display_name: 'Mega Charizard X', form_classification: 'mega' },
      ],
      pokemon_species: {
        id: 6,
        genus: 'Flame Pokémon',
        generation_id: 1,
        flavor_text: 'Spits fire that is hot enough to melt boulders.',
        previous_evolution: { id: 5, display_name: 'Charmeleon' },
        next_evolutions: [],
      },
      pokemon_forms: [],
      pokemon_stats: {
        hp: 78,
        attack: 84,
        defense: 78,
        special_attack: 109,
        special_defense: 85,
        speed: 100,
        base_stat_total: 534,
      },
      pokemon_abilities: [
        { slot: 1, is_hidden: false, abilities: { display_name: 'Blaze', effect_short: 'Boosts Fire moves in a pinch.' } },
      ],
      pokemon_moves: [
        { learn_method: 'level-up', level_learned: 1, moves: { display_name: 'Flamethrower', type_name: 'fire', damage_class: 'special', power: 90, accuracy: 100, pp: 15 } },
      ],
    };

    const html = renderToStaticMarkup(
      createElement(
        AuthProvider,
        null,
        createElement(
          ProgressionProvider,
          null,
          createElement(PokemonDetailPage, {
            pokemonId: 6,
            typeMatrix: buildTypeMatrix([]),
            onNavigate: () => {},
            catalogue: { items: SIX_FEATURED, totalCount: 1351, loading: false, error: null },
          })
        )
      )
    );

    expect(html).toContain('Charizard');
    expect(html).toContain('Back to Pokédex');
    expect(html).toContain('Exit');
    expect(html).toContain('Normal Artwork');
    expect(html).toContain('Base Statistics');
    expect(html).toContain('Abilities');
    expect(html).toContain('Alternate Battle Varieties');
    expect(html).toContain('Type Matchups');
    expect(html).toContain('Evolution Chain');
    expect(html).toContain('Battle Summary');
    expect(html).toContain('Complete Learnable Movepool');
  });

  it('wires App.jsx and PokemonCataloguePage preset filters for Type, Legendary, Mythical, and Mega discovery', () => {
    const appSource = readFileSync(resolve(process.cwd(), 'src/App.jsx'), 'utf8');
    const catalogueSource = readFileSync(resolve(process.cwd(), 'src/pages/PokemonCataloguePage.jsx'), 'utf8');

    expect(appSource).toContain("if (nextRoute === 'detail') setActivePokemonId(param ?? null);");
    expect(appSource).toContain('initialPreset={cataloguePreset}');
    expect(appSource).toContain('SIDEBAR_ROUTES');

    expect(catalogueSource).toContain("if (initialPreset.legendaryStatus !== undefined) updateFilter('legendaryStatus', initialPreset.legendaryStatus);");
    expect(catalogueSource).toContain("if (initialPreset.mythicalStatus !== undefined) updateFilter('mythicalStatus', initialPreset.mythicalStatus);");
    expect(catalogueSource).toContain("if (initialPreset.formClassification !== undefined) updateFilter('formClassification', initialPreset.formClassification);");
    expect(catalogueSource).toContain("if (initialPreset.primaryType !== undefined) updateFilter('primaryType', initialPreset.primaryType);");

    const html = renderToStaticMarkup(
      createElement(
        AuthProvider,
        null,
        createElement(
          ProgressionProvider,
          null,
          createElement(PokemonCataloguePage, {
            onSelectPokemon: () => {},
            onNavigate: () => {},
            initialPreset: { legendaryStatus: 'legendary' },
            catalogue: {
              items: SIX_FEATURED,
              totalCount: 1351,
              page: 1,
              totalPages: 57,
              setPage: () => {},
              filters: {
                search: '',
                generation: 'all',
                primaryType: 'all',
                secondaryType: 'all',
                legendaryStatus: 'legendary',
                mythicalStatus: 'all',
                formClassification: 'all',
                sortBy: 'dex',
                sortDirection: 'asc',
              },
              updateFilter: () => {},
              resetFilters: () => {},
              stats: { totalMatching: 80, activeFilterCount: 1 },
              loading: false,
              error: null,
            },
          })
        )
      )
    );

    expect(html).toContain('Pokédex Catalogue');
    expect(html).toContain('80');
  });
});
