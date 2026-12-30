import { ALL_TYPES, GENERATIONS } from '../data/pokemonMeta.js';

export const SELECTION_CATEGORIES = [
  { value: 'all', label: 'All Pokémon', description: 'Entire imported Pokédex pool' },
  { value: 'powerful', label: 'Powerful Pokémon', description: 'High base stat total (default BST ≥ 500)' },
  { value: 'mega', label: 'Mega Evolution', description: 'Mega Evolution forms' },
  { value: 'legendary', label: 'Legendary Pokémon', description: 'Official Legendary species' },
  { value: 'mythical', label: 'Mythical Pokémon', description: 'Official Mythical species' },
  { value: 'regional', label: 'Regional Forms', description: 'Alola, Galar, Hisui & Paldea forms' },
  { value: 'alternate', label: 'Alternate Forms', description: 'Alternate, Gigantamax & battle forms' },
];

export const TYPE_MATCH_MODES = [
  { value: 'any', label: 'Any Selected Type', hint: 'Matches Pokémon having at least one selected type' },
  { value: 'all', label: 'All Selected Types', hint: 'Matches dual-type Pokémon having every selected type' },
];

export const GENERATION_OPTIONS = GENERATIONS;

export const POWER_PRESETS = [
  { value: 'none', label: 'No BST Limit', minBst: '' },
  { value: 'strong', label: 'Strong (BST ≥ 500)', minBst: 500 },
  { value: 'very_strong', label: 'Very Strong (BST ≥ 550)', minBst: 550 },
  { value: 'elite', label: 'Elite (BST ≥ 600)', minBst: 600 },
];

export const INDIVIDUAL_STAT_TARGETS = [
  { value: 'any', label: 'Any Single Base Stat' },
  { value: 'attack', label: 'Attack' },
  { value: 'defense', label: 'Defense' },
  { value: 'special_attack', label: 'Special Attack' },
  { value: 'special_defense', label: 'Special Defense' },
];

export const DEFAULT_SELECTION_FILTERS = {
  filter_categories: ['all'],
  filter_types: [],
  type_match_mode: 'any',
  filter_generations: [],
  power_min_bst: '',
  power_min_stat: '',
  power_min_stat_key: 'any',
  power_min_speed: '',
  power_min_hp: '',
};

function toNullableInt(val) {
  if (val === '' || val === null || val === undefined) return null;
  const parsed = Number(val);
  return Number.isFinite(parsed) ? parsed : NaN;
}

export function normalizeSelectionFilters(raw = null) {
  if (!raw) return { ...DEFAULT_SELECTION_FILTERS };

  const cats = Array.isArray(raw.filter_categories) && raw.filter_categories.length > 0
    ? raw.filter_categories
    : ['all'];

  return {
    filter_categories: cats,
    filter_types: Array.isArray(raw.filter_types)
      ? raw.filter_types.filter((t) => ALL_TYPES.includes(t))
      : [],
    type_match_mode: raw.type_match_mode === 'all' ? 'all' : 'any',
    filter_generations: Array.isArray(raw.filter_generations)
      ? raw.filter_generations.map(Number).filter((g) => Number.isInteger(g) && g >= 1 && g <= 9)
      : [],
    power_min_bst: raw.power_min_bst ?? '',
    ...(raw.power_max_bst !== undefined && raw.power_max_bst !== '' ? { power_max_bst: raw.power_max_bst } : {}),
    power_min_stat: raw.power_min_stat ?? '',
    power_min_stat_key: raw.power_min_stat_key || 'any',
    power_min_speed: raw.power_min_speed ?? '',
    power_min_hp: raw.power_min_hp ?? '',
  };
}

export function validateSelectionFilters(filters = {}, requiredSlots = 12, eligibleCount = null) {
  const errors = [];

  const minBst = toNullableInt(filters.power_min_bst);
  if (minBst !== null && (!Number.isInteger(minBst) || minBst < 0 || minBst > 1500)) {
    errors.push('Minimum Base Stat Total must be a whole number between 0 and 1500.');
  }

  const maxBst = toNullableInt(filters.power_max_bst);
  if (maxBst !== null && (!Number.isInteger(maxBst) || maxBst < 0 || maxBst > 1500)) {
    errors.push('Maximum Base Stat Total must be a whole number between 0 and 1500.');
  } else if (minBst !== null && maxBst !== null && !Number.isNaN(minBst) && !Number.isNaN(maxBst) && maxBst < minBst) {
    errors.push('Maximum Base Stat Total must be greater than or equal to Minimum Base Stat Total.');
  }

  const minStat = toNullableInt(filters.power_min_stat);
  if (minStat !== null && (!Number.isInteger(minStat) || minStat < 0 || minStat > 255)) {
    errors.push('Minimum individual stat must be a whole number between 0 and 255.');
  }

  const minSpeed = toNullableInt(filters.power_min_speed);
  if (minSpeed !== null && (!Number.isInteger(minSpeed) || minSpeed < 0 || minSpeed > 255)) {
    errors.push('Minimum Speed must be a whole number between 0 and 255.');
  }

  const minHp = toNullableInt(filters.power_min_hp);
  if (minHp !== null && (!Number.isInteger(minHp) || minHp < 0 || minHp > 255)) {
    errors.push('Minimum HP must be a whole number between 0 and 255.');
  }

  if (eligibleCount !== null) {
    if (eligibleCount === 0) {
      errors.push(
        'No Pokémon match your current selection filters. Reset or relax categories, types, generations, or stat thresholds.'
      );
    } else if (eligibleCount < requiredSlots) {
      errors.push(
        `Eligible pool (${eligibleCount}) is smaller than required draft slots (${requiredSlots}). Relax filters or lower team size/players before starting.`
      );
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Pure filter matcher mirroring PostgreSQL `_query_eligible_pokemon_ids` for tests.
 */
export function matchesSelectionFilters(pokemon, filters = DEFAULT_SELECTION_FILTERS) {
  if (!pokemon) return false;

  const cats = (filters.filter_categories || ['all']).filter((c) => c !== 'all');
  const minBstVal = toNullableInt(filters.power_min_bst);
  const effectiveMinBst = cats.includes('powerful')
    ? (minBstVal !== null ? minBstVal : 500)
    : minBstVal;

  if (cats.includes('mega') && pokemon.form_classification !== 'mega') return false;
  if (cats.includes('legendary') && !pokemon.is_legendary) return false;
  if (cats.includes('mythical') && !pokemon.is_mythical) return false;
  if (cats.includes('regional') && pokemon.form_classification !== 'regional') return false;
  if (
    cats.includes('alternate') &&
    !['alternate', 'battle-only', 'gmax'].includes(pokemon.form_classification)
  ) {
    return false;
  }

  const types = (filters.filter_types || []).filter(Boolean);
  if (types.length > 0) {
    const pokeTypes = [pokemon.primary_type, pokemon.secondary_type].filter(Boolean);
    if (filters.type_match_mode === 'all') {
      if (!types.every((t) => pokeTypes.includes(t))) return false;
    } else {
      if (!types.some((t) => pokeTypes.includes(t))) return false;
    }
  }

  const gens = filters.filter_generations || [];
  if (gens.length > 0) {
    const genId = Number(pokemon.generation_id ?? pokemon.pokemon_species?.generation_id);
    if (!gens.includes(genId)) return false;
  }

  const bst = Number(pokemon.base_stat_total ?? 0);
  if (effectiveMinBst !== null && !Number.isNaN(effectiveMinBst) && bst < effectiveMinBst) {
    return false;
  }

  const maxBstVal = toNullableInt(filters.power_max_bst);
  if (maxBstVal !== null && !Number.isNaN(maxBstVal) && bst > maxBstVal) {
    return false;
  }

  const stats = pokemon.pokemon_stats || pokemon;
  const minHp = toNullableInt(filters.power_min_hp);
  if (minHp !== null && !Number.isNaN(minHp) && Number(stats.hp ?? 0) < minHp) {
    return false;
  }

  const minSpeed = toNullableInt(filters.power_min_speed);
  if (minSpeed !== null && !Number.isNaN(minSpeed) && Number(stats.speed ?? 0) < minSpeed) {
    return false;
  }

  const minStat = toNullableInt(filters.power_min_stat);
  if (minStat !== null && !Number.isNaN(minStat)) {
    const key = filters.power_min_stat_key || 'any';
    const val =
      key === 'any'
        ? Math.max(
            Number(stats.hp ?? 0),
            Number(stats.attack ?? 0),
            Number(stats.defense ?? 0),
            Number(stats.special_attack ?? 0),
            Number(stats.special_defense ?? 0),
            Number(stats.speed ?? 0)
          )
        : Number(stats[key] ?? 0);
    if (val < minStat) return false;
  }

  return true;
}
