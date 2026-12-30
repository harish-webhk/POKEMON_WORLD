import { beforeEach, describe, expect, it, vi } from 'vitest';

const recordedCalls = [];
let mockResponse = {
  data: [
    {
      id: 6,
      species_id: 6,
      name: 'charizard',
      display_name: 'Charizard',
      primary_type: 'fire',
      secondary_type: 'flying',
      base_stat_total: 534,
      hp: 78,
      attack: 84,
      defense: 78,
      special_attack: 109,
      special_defense: 85,
      speed: 100,
      generation_id: 1,
      is_legendary: false,
      is_mythical: false,
    },
  ],
  count: 1,
  error: null,
};

function makeQueryBuilder() {
  const builder = {
    select: (...args) => { recordedCalls.push(['select', ...args]); return builder; },
    or: (...args) => { recordedCalls.push(['or', ...args]); return builder; },
    eq: (...args) => { recordedCalls.push(['eq', ...args]); return builder; },
    is: (...args) => { recordedCalls.push(['is', ...args]); return builder; },
    order: (...args) => { recordedCalls.push(['order', ...args]); return builder; },
    range: (...args) => { recordedCalls.push(['range', ...args]); return builder; },
    then: (resolve) => resolve(mockResponse),
  };
  return builder;
}

vi.mock('../src/services/supabaseClient.js', () => ({
  isSupabaseConfigured: () => true,
  supabase: {
    from: (table) => {
      recordedCalls.push(['from', table]);
      return makeQueryBuilder();
    },
  },
}));

const { fetchPokemonCatalogue } = await import('../src/services/pokemonService.js');

describe('Catalogue Query Builder (Search, Filters, Stat Sorting, Pagination)', () => {
  beforeEach(() => {
    recordedCalls.length = 0;
  });

  it('queries pokemon_catalogue_view with pagination and normalizes rows', async () => {
    const res = await fetchPokemonCatalogue({ page: 2, pageSize: 24 });

    expect(recordedCalls).toContainEqual(['from', 'pokemon_catalogue_view']);
    expect(recordedCalls).toContainEqual(['range', 24, 47]);
    expect(res.items[0].pokemon_stats.special_attack).toBe(109);
    expect(res.items[0].pokemon_species.generation_id).toBe(1);
    expect(res.totalCount).toBe(1);
  });

  it('applies name search, #Dex search, primary/secondary type, generation, legendary, mythical, and form filters', async () => {
    await fetchPokemonCatalogue({
      search: '#6',
      generation: '1',
      primaryType: 'fire',
      secondaryType: 'flying',
      legendaryStatus: 'non-legendary',
      mythicalStatus: 'non-mythical',
      formClassification: 'mega',
      sortBy: 'special_attack',
      sortDirection: 'desc',
    });

    expect(recordedCalls).toContainEqual([
      'or',
      'species_id.eq.6,id.eq.6,display_name.ilike.%#6%',
    ]);
    expect(recordedCalls).toContainEqual(['eq', 'generation_id', 1]);
    expect(recordedCalls).toContainEqual(['eq', 'primary_type', 'fire']);
    expect(recordedCalls).toContainEqual(['eq', 'secondary_type', 'flying']);
    expect(recordedCalls).toContainEqual(['eq', 'is_legendary', false]);
    expect(recordedCalls).toContainEqual(['eq', 'is_mythical', false]);
    expect(recordedCalls).toContainEqual(['eq', 'form_classification', 'mega']);
    expect(recordedCalls).toContainEqual([
      'order',
      'special_attack',
      { ascending: false, nullsFirst: false },
    ]);
  });

  it('supports mono-type secondary filter and cosmetic form filter', async () => {
    await fetchPokemonCatalogue({
      secondaryType: 'none',
      formClassification: 'cosmetic',
      sortBy: 'speed',
      sortDirection: 'desc',
    });

    expect(recordedCalls).toContainEqual(['is', 'secondary_type', null]);
    expect(recordedCalls).toContainEqual(['eq', 'has_cosmetic_forms', true]);
    expect(recordedCalls).toContainEqual([
      'order',
      'speed',
      { ascending: false, nullsFirst: false },
    ]);
  });
});
