import { isSupabaseConfigured, supabase } from './supabaseClient.js';

const detailCache = new Map();
const MAX_DETAIL_CACHE = 100;
const catalogueCache = new Map();
const MAX_CATALOGUE_CACHE = 40;
let typeMatrixCache = null;
let catalogueStatsCache = null;
let catalogueStatsPromise = null;

function assertSupabase() {
  if (!isSupabaseConfigured() || !supabase) {
    throw new Error(
      'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.'
    );
  }
  return supabase;
}

function normalizeCatalogueRow(row) {
  // Support both pokemon_catalogue_view (flat) and fallback pokemon (nested)
  if (row.pokemon_species) return row;
  return {
    ...row,
    pokemon_species: {
      id: row.species_id,
      name: row.species_name,
      display_name: row.species_display_name,
      genus: row.genus,
      generation_id: row.generation_id,
      generation_name: row.generation_name,
      is_legendary: row.is_legendary,
      is_mythical: row.is_mythical,
      is_baby: row.is_baby,
    },
    pokemon_stats: {
      hp: row.hp ?? 0,
      attack: row.attack ?? 0,
      defense: row.defense ?? 0,
      special_attack: row.special_attack ?? 0,
      special_defense: row.special_defense ?? 0,
      speed: row.speed ?? 0,
      base_stat_total: row.base_stat_total ?? 0,
    },
  };
}

export async function fetchTypeEffectivenessMatrix() {
  if (typeMatrixCache) return typeMatrixCache;
  const client = assertSupabase();
  const { data, error } = await client
    .from('type_effectiveness')
    .select('attacking_type, defending_type, multiplier');

  if (error) throw new Error(`Failed to fetch type effectiveness: ${error.message}`);
  typeMatrixCache = data || [];
  return typeMatrixCache;
}

export async function fetchCatalogueStats() {
  if (catalogueStatsCache) return catalogueStatsCache;
  if (catalogueStatsPromise) return catalogueStatsPromise;

  const client = assertSupabase();
  const tables = ['pokemon_species', 'pokemon', 'pokemon_forms', 'abilities', 'moves'];

  catalogueStatsPromise = Promise.all(
    tables.map(async (table) => {
      const { count, error } = await client
        .from(table)
        .select('*', { count: 'exact', head: true });
      if (error) throw new Error(`Failed counting ${table}: ${error.message}`);
      return [table, count ?? 0];
    })
  )
    .then((results) => {
      catalogueStatsCache = Object.fromEntries(results);
      catalogueStatsPromise = null;
      return catalogueStatsCache;
    })
    .catch((err) => {
      catalogueStatsPromise = null;
      throw err;
    });

  return catalogueStatsPromise;
}

const STAT_SORT_COLUMNS = new Set([
  'hp',
  'attack',
  'defense',
  'special_attack',
  'special_defense',
  'speed',
]);

export async function fetchPokemonCatalogue({
  page = 1,
  pageSize = 24,
  search = '',
  generation = 'all',
  primaryType = 'all',
  secondaryType = 'all',
  legendaryStatus = 'all',
  mythicalStatus = 'all',
  babyStatus = 'all',
  minBst = '',
  maxBst = '',
  formClassification = 'all',
  sortBy = 'dex',
  sortDirection = 'asc',
} = {}) {
  const cacheKey = JSON.stringify([
    page,
    pageSize,
    search.trim().toLowerCase(),
    generation,
    primaryType,
    secondaryType,
    legendaryStatus,
    mythicalStatus,
    babyStatus,
    minBst ?? '',
    maxBst ?? '',
    formClassification,
    sortBy,
    sortDirection,
  ]);
  if (catalogueCache.has(cacheKey)) {
    return catalogueCache.get(cacheKey);
  }

  const client = assertSupabase();

  let query = client
    .from('pokemon_catalogue_view')
    .select('*', { count: 'exact' });

  const trimmedSearch = search.trim();
  if (trimmedSearch) {
    const numericId = Number.parseInt(trimmedSearch.replace(/^#/, ''), 10);
    if (/^#?\d+$/.test(trimmedSearch) && !Number.isNaN(numericId)) {
      query = query.or(
        `species_id.eq.${numericId},id.eq.${numericId},display_name.ilike.%${trimmedSearch}%`
      );
    } else {
      query = query.or(
        `display_name.ilike.%${trimmedSearch}%,name.ilike.%${trimmedSearch}%,form_name.ilike.%${trimmedSearch}%`
      );
    }
  }

  if (generation && generation !== 'all') {
    query = query.eq('generation_id', Number(generation));
  }

  if (primaryType && primaryType !== 'all') {
    query = query.eq('primary_type', primaryType);
  }

  if (secondaryType && secondaryType !== 'all') {
    if (secondaryType === 'none') {
      query = query.is('secondary_type', null);
    } else {
      query = query.eq('secondary_type', secondaryType);
    }
  }

  if (legendaryStatus === 'legendary') {
    query = query.eq('is_legendary', true);
  } else if (legendaryStatus === 'non-legendary') {
    query = query.eq('is_legendary', false);
  }

  if (mythicalStatus === 'mythical') {
    query = query.eq('is_mythical', true);
  } else if (mythicalStatus === 'non-mythical') {
    query = query.eq('is_mythical', false);
  }

  if (babyStatus === 'baby') {
    query = query.eq('is_baby', true);
  } else if (babyStatus === 'non-baby') {
    query = query.eq('is_baby', false);
  }

  const parsedMinBst = minBst !== '' && minBst != null ? Number(minBst) : null;
  if (Number.isFinite(parsedMinBst) && parsedMinBst > 0) {
    query = query.gte('base_stat_total', parsedMinBst);
  }

  const parsedMaxBst = maxBst !== '' && maxBst != null ? Number(maxBst) : null;
  if (Number.isFinite(parsedMaxBst) && parsedMaxBst > 0) {
    query = query.lte('base_stat_total', parsedMaxBst);
  }

  if (formClassification && formClassification !== 'all') {
    if (formClassification === 'cosmetic') {
      query = query.eq('has_cosmetic_forms', true);
    } else {
      query = query.eq('form_classification', formClassification);
    }
  }

  const ascending = sortDirection === 'asc';
  if (sortBy === 'bst') {
    query = query
      .order('base_stat_total', { ascending })
      .order('species_id', { ascending: true })
      .order('id', { ascending: true });
  } else if (sortBy === 'name') {
    query = query
      .order('display_name', { ascending })
      .order('species_id', { ascending: true })
      .order('id', { ascending: true });
  } else if (sortBy === 'generation') {
    query = query
      .order('generation_id', { ascending })
      .order('species_id', { ascending: true })
      .order('is_default', { ascending: false })
      .order('id', { ascending: true });
  } else if (STAT_SORT_COLUMNS.has(sortBy)) {
    query = query
      .order(sortBy, { ascending, nullsFirst: false })
      .order('species_id', { ascending: true })
      .order('id', { ascending: true });
  } else {
    query = query
      .order('species_id', { ascending })
      .order('is_default', { ascending: false })
      .order('id', { ascending: true });
  }

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  query = query.range(from, to);

  const { data, count, error } = await query;
  if (error) throw new Error(`Failed loading Pokémon catalogue: ${error.message}`);

  const result = {
    items: (data || []).map(normalizeCatalogueRow),
    totalCount: count ?? 0,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil((count ?? 0) / pageSize)),
  };

  if (catalogueCache.size >= MAX_CATALOGUE_CACHE) {
    const oldestKey = catalogueCache.keys().next().value;
    catalogueCache.delete(oldestKey);
  }
  catalogueCache.set(cacheKey, result);

  return result;
}

export async function searchPokemonQuick(queryText = '', limit = 12) {
  const client = assertSupabase();
  let query = client
    .from('pokemon')
    .select(
      'id, species_id, name, display_name, primary_type, secondary_type, base_stat_total, form_classification, official_artwork_url, front_default_sprite'
    )
    .order('species_id', { ascending: true })
    .order('is_default', { ascending: false })
    .limit(limit);

  const trimmed = queryText.trim();
  if (trimmed) {
    const numericId = Number.parseInt(trimmed.replace(/^#/, ''), 10);
    if (/^#?\d+$/.test(trimmed) && !Number.isNaN(numericId)) {
      query = query.or(
        `species_id.eq.${numericId},id.eq.${numericId},display_name.ilike.%${trimmed}%`
      );
    } else {
      query = query.or(
        `display_name.ilike.%${trimmed}%,name.ilike.%${trimmed}%`
      );
    }
  }

  const { data, error } = await query;
  if (error) throw new Error(`Failed searching Pokémon: ${error.message}`);
  return data || [];
}

export async function fetchPokemonDetail(pokemonId) {
  const numericId = Number(pokemonId);
  if (detailCache.has(numericId)) {
    return detailCache.get(numericId);
  }

  const client = assertSupabase();

  const { data: pokemon, error } = await client
    .from('pokemon')
    .select(
      `
      *,
      pokemon_species (*),
      pokemon_stats (*),
      pokemon_types (*),
      pokemon_forms (*),
      pokemon_abilities (
        slot,
        is_hidden,
        abilities (*)
      ),
      pokemon_moves (
        primary_learn_method,
        learn_methods,
        level_learned_at,
        version_groups,
        moves (*)
      )
    `
    )
    .eq('id', numericId)
    .single();

  if (error) throw new Error(`Failed loading Pokémon #${numericId}: ${error.message}`);

  const { data: varieties } = await client
    .from('pokemon')
    .select(
      'id, name, display_name, form_name, form_classification, is_default, official_artwork_url, front_default_sprite, primary_type, secondary_type, base_stat_total'
    )
    .eq('species_id', pokemon.species_id)
    .order('is_default', { ascending: false })
    .order('id', { ascending: true });

  const fullDetail = {
    ...pokemon,
    siblingVarieties: varieties || [],
  };

  if (detailCache.size >= MAX_DETAIL_CACHE) {
    const oldestKey = detailCache.keys().next().value;
    detailCache.delete(oldestKey);
  }
  detailCache.set(numericId, fullDetail);

  return fullDetail;
}

export async function fetchMultiplePokemonDetails(pokemonIds = []) {
  const uniqueIds = Array.from(
    new Set(pokemonIds.map((id) => Number(id)).filter((id) => !Number.isNaN(id) && id > 0))
  );
  if (uniqueIds.length === 0) return [];
  return Promise.all(uniqueIds.map((id) => fetchPokemonDetail(id)));
}

export async function searchMovesCatalogue({
  search = '',
  type = 'all',
  damageClass = 'all',
  limit = 30,
} = {}) {
  const client = assertSupabase();
  let query = client
    .from('moves')
    .select('*')
    .order('power', { ascending: false, nullsFirst: false })
    .order('display_name', { ascending: true })
    .limit(limit);

  const trimmed = search.trim();
  if (trimmed) {
    query = query.or(
      `display_name.ilike.%${trimmed}%,name.ilike.%${trimmed}%`
    );
  }
  if (type && type !== 'all') {
    query = query.eq('type_name', type);
  }
  if (damageClass && damageClass !== 'all') {
    query = query.eq('damage_class', damageClass);
  }

  const { data, error } = await query;
  if (error) throw new Error(`Failed searching moves: ${error.message}`);
  return data || [];
}
