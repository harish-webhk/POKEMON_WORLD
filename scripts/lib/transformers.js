import { extractIdFromUrl } from './pokeapi.js';

export const STANDARD_BATTLE_TYPES = [
  'normal',
  'fighting',
  'flying',
  'poison',
  'ground',
  'rock',
  'bug',
  'ghost',
  'steel',
  'fire',
  'water',
  'grass',
  'electric',
  'psychic',
  'ice',
  'dragon',
  'dark',
  'fairy',
];

const ROMAN_GENERATION_MAP = {
  'generation-i': 1,
  'generation-ii': 2,
  'generation-iii': 3,
  'generation-iv': 4,
  'generation-v': 5,
  'generation-vi': 6,
  'generation-vii': 7,
  'generation-viii': 8,
  'generation-ix': 9,
};

const REGIONAL_TOKENS = ['alola', 'galar', 'hisui', 'paldea'];

export function formatSlug(slug) {
  if (!slug) return '';
  return String(slug)
    .split('-')
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ''))
    .join(' ');
}

export function pickEnglishEntry(entries, field = 'name') {
  if (!Array.isArray(entries)) return null;
  const match = entries.find((entry) => entry?.language?.name === 'en');
  return match ? match[field] : null;
}

export function cleanFlavorText(text) {
  if (!text) return null;
  return String(text)
    .replace(/[\n\f\r]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseGenerationId(generationName) {
  if (!generationName) return 1;
  return ROMAN_GENERATION_MAP[generationName] || 1;
}

export function classifyVarietyForm({ name, formName, isDefault, isMega, isBattleOnly }) {
  if (isDefault) return 'default';

  const normalizedName = String(name || '').toLowerCase();
  const normalizedForm = String(formName || '').toLowerCase();

  if (
    isMega ||
    normalizedForm === 'mega' ||
    normalizedForm.startsWith('mega-') ||
    /-mega(-[xy])?$/.test(normalizedName)
  ) {
    return 'mega';
  }

  if (normalizedForm === 'gmax' || normalizedName.endsWith('-gmax')) {
    return 'gmax';
  }

  if (
    REGIONAL_TOKENS.some(
      (region) =>
        normalizedForm === region ||
        normalizedForm.startsWith(`${region}-`) ||
        normalizedName.includes(`-${region}`)
    )
  ) {
    return 'regional';
  }

  if (isBattleOnly) {
    return 'battle-only';
  }

  return 'alternate';
}

export function classifyFormRecord({
  name,
  formName,
  isDefault,
  isMega,
  isBattleOnly,
  varietyIsDefault,
}) {
  const normalizedName = String(name || '').toLowerCase();
  const normalizedForm = String(formName || '').toLowerCase();

  if (
    isMega ||
    normalizedForm === 'mega' ||
    normalizedForm.startsWith('mega-') ||
    /-mega(-[xy])?$/.test(normalizedName)
  ) {
    return 'mega';
  }

  if (normalizedForm === 'gmax' || normalizedName.endsWith('-gmax')) {
    return 'gmax';
  }

  if (
    REGIONAL_TOKENS.some(
      (region) =>
        normalizedForm === region ||
        normalizedForm.startsWith(`${region}-`) ||
        normalizedName.includes(`-${region}`)
    )
  ) {
    return 'regional';
  }

  if (isBattleOnly) {
    return 'battle-only';
  }

  if (isDefault && varietyIsDefault) {
    return 'default';
  }

  if (!isDefault) {
    return 'cosmetic';
  }

  return 'alternate';
}

/**
 * Transform a PokéAPI /type/{id} response into type_effectiveness rows.
 */
export function transformTypeEffectiveness(typeJson) {
  const attackingType = typeJson?.name;
  if (!STANDARD_BATTLE_TYPES.includes(attackingType)) {
    return [];
  }

  const relations = typeJson.damage_relations || {};
  const multiplierMap = new Map();

  for (const defType of STANDARD_BATTLE_TYPES) {
    multiplierMap.set(defType, 1);
  }
  for (const t of relations.double_damage_to || []) {
    if (multiplierMap.has(t.name)) multiplierMap.set(t.name, 2);
  }
  for (const t of relations.half_damage_to || []) {
    if (multiplierMap.has(t.name)) multiplierMap.set(t.name, 0.5);
  }
  for (const t of relations.no_damage_to || []) {
    if (multiplierMap.has(t.name)) multiplierMap.set(t.name, 0);
  }

  return Array.from(multiplierMap.entries()).map(([defendingType, multiplier]) => ({
    attacking_type: attackingType,
    defending_type: defendingType,
    multiplier,
    type_id: typeJson.id,
  }));
}

/**
 * Build simplified evolution tree from PokéAPI /evolution-chain/{id}.
 */
export function buildEvolutionTree(chainNode, displayNamesById = new Map()) {
  if (!chainNode) return null;

  const speciesId = extractIdFromUrl(chainNode.species?.url);
  const speciesName = chainNode.species?.name || '';
  const displayName = displayNamesById.get(speciesId) || formatSlug(speciesName);

  const details = (chainNode.evolution_details || []).map((d) => ({
    trigger: d.trigger?.name || null,
    min_level: d.min_level ?? null,
    item: d.item?.name || null,
    held_item: d.held_item?.name || null,
    known_move: d.known_move?.name || null,
    time_of_day: d.time_of_day || null,
    min_happiness: d.min_happiness ?? null,
    location: d.location?.name || null,
  }));

  return {
    species_id: speciesId,
    species_name: speciesName,
    display_name: displayName,
    evolution_details: details,
    evolves_to: (chainNode.evolves_to || []).map((child) =>
      buildEvolutionTree(child, displayNamesById)
    ),
  };
}

export function findNextEvolutions(treeNode, targetSpeciesId) {
  if (!treeNode) return [];
  if (treeNode.species_id === targetSpeciesId) {
    return (treeNode.evolves_to || []).map((child) => ({
      id: child.species_id,
      name: child.species_name,
      display_name: child.display_name,
      details: child.evolution_details,
    }));
  }
  for (const child of treeNode.evolves_to || []) {
    const found = findNextEvolutions(child, targetSpeciesId);
    if (found.length > 0) return found;
  }
  return [];
}

export function transformSpecies(speciesJson, chainTree = null, displayNamesById = new Map()) {
  const displayName =
    pickEnglishEntry(speciesJson.names, 'name') || formatSlug(speciesJson.name);
  const genus = pickEnglishEntry(speciesJson.genera, 'genus');
  const flavorEntry = (speciesJson.flavor_text_entries || [])
    .slice()
    .reverse()
    .find((entry) => entry?.language?.name === 'en');

  const prevId = extractIdFromUrl(speciesJson.evolves_from_species?.url);
  const prevName = speciesJson.evolves_from_species?.name || null;

  const previousEvolution = prevId
    ? {
        id: prevId,
        name: prevName,
        display_name: displayNamesById.get(prevId) || formatSlug(prevName),
      }
    : null;

  const nextEvolutions = chainTree ? findNextEvolutions(chainTree, speciesJson.id) : [];

  return {
    id: speciesJson.id,
    name: speciesJson.name,
    display_name: displayName,
    genus: genus || null,
    generation_id: parseGenerationId(speciesJson.generation?.name),
    generation_name: speciesJson.generation?.name || 'generation-i',
    is_legendary: Boolean(speciesJson.is_legendary),
    is_mythical: Boolean(speciesJson.is_mythical),
    is_baby: Boolean(speciesJson.is_baby),
    evolution_chain_id: extractIdFromUrl(speciesJson.evolution_chain?.url),
    evolves_from_species_id: prevId,
    previous_evolution: previousEvolution,
    next_evolutions: nextEvolutions,
    evolution_chain: chainTree,
    flavor_text: cleanFlavorText(flavorEntry?.flavor_text),
    color: speciesJson.color?.name || null,
    habitat: speciesJson.habitat?.name || null,
    capture_rate: speciesJson.capture_rate ?? null,
    base_happiness: speciesJson.base_happiness ?? null,
    growth_rate: speciesJson.growth_rate?.name || null,
    egg_groups: (speciesJson.egg_groups || []).map((eg) => eg.name),
  };
}

export function transformAbility(abilityJson) {
  const displayName =
    pickEnglishEntry(abilityJson.names, 'name') || formatSlug(abilityJson.name);
  const effectEntry = (abilityJson.effect_entries || []).find(
    (entry) => entry?.language?.name === 'en'
  );
  const flavorEntry = (abilityJson.flavor_text_entries || [])
    .slice()
    .reverse()
    .find((entry) => entry?.language?.name === 'en');

  return {
    id: abilityJson.id,
    name: abilityJson.name,
    display_name: displayName,
    generation_id: parseGenerationId(abilityJson.generation?.name),
    is_main_series: Boolean(abilityJson.is_main_series),
    short_effect: cleanFlavorText(effectEntry?.short_effect),
    effect: cleanFlavorText(effectEntry?.effect),
    flavor_text: cleanFlavorText(flavorEntry?.flavor_text),
  };
}

export function transformMove(moveJson) {
  const displayName = pickEnglishEntry(moveJson.names, 'name') || formatSlug(moveJson.name);
  const effectEntry = (moveJson.effect_entries || []).find(
    (entry) => entry?.language?.name === 'en'
  );
  const flavorEntry = (moveJson.flavor_text_entries || [])
    .slice()
    .reverse()
    .find((entry) => entry?.language?.name === 'en');

  const shortEffectRaw = effectEntry?.short_effect
    ? effectEntry.short_effect.replace(/\$effect_chance/g, String(moveJson.effect_chance ?? ''))
    : null;
  const effectRaw = effectEntry?.effect
    ? effectEntry.effect.replace(/\$effect_chance/g, String(moveJson.effect_chance ?? ''))
    : null;

  return {
    id: moveJson.id,
    name: moveJson.name,
    display_name: displayName,
    type_name: moveJson.type?.name || 'normal',
    damage_class: moveJson.damage_class?.name || 'status',
    power: moveJson.power ?? null,
    accuracy: moveJson.accuracy ?? null,
    pp: moveJson.pp ?? null,
    priority: moveJson.priority ?? 0,
    effect_chance: moveJson.effect_chance ?? null,
    short_effect: cleanFlavorText(shortEffectRaw),
    effect: cleanFlavorText(effectRaw),
    flavor_text: cleanFlavorText(flavorEntry?.flavor_text),
    generation_id: parseGenerationId(moveJson.generation?.name),
    target: moveJson.target?.name || null,
  };
}

export function transformPokemonVariety({
  pokemonJson,
  defaultFormJson = null,
  speciesDisplayName = null,
  artwork = {},
}) {
  const speciesId = extractIdFromUrl(pokemonJson.species?.url);
  const sortedTypes = (pokemonJson.types || [])
    .slice()
    .sort((a, b) => a.slot - b.slot);

  const primaryType = sortedTypes[0]?.type?.name || 'normal';
  const secondaryType = sortedTypes[1]?.type?.name || null;

  const statsMap = {};
  for (const s of pokemonJson.stats || []) {
    statsMap[s.stat?.name] = s.base_stat ?? 0;
  }

  const statsRow = {
    pokemon_id: pokemonJson.id,
    hp: statsMap.hp ?? 0,
    attack: statsMap.attack ?? 0,
    defense: statsMap.defense ?? 0,
    special_attack: statsMap['special-attack'] ?? 0,
    special_defense: statsMap['special-defense'] ?? 0,
    speed: statsMap.speed ?? 0,
  };

  const baseStatTotal =
    statsRow.hp +
    statsRow.attack +
    statsRow.defense +
    statsRow.special_attack +
    statsRow.special_defense +
    statsRow.speed;

  const formName = defaultFormJson?.form_name || null;
  const formEnglishName = pickEnglishEntry(defaultFormJson?.names, 'name');
  const displayName =
    formEnglishName ||
    (pokemonJson.is_default
      ? speciesDisplayName || formatSlug(pokemonJson.name)
      : speciesDisplayName && formName
        ? `${speciesDisplayName} (${formatSlug(formName)})`
        : formatSlug(pokemonJson.name));

  const formClassification = classifyVarietyForm({
    name: pokemonJson.name,
    formName,
    isDefault: pokemonJson.is_default,
    isMega: Boolean(defaultFormJson?.is_mega),
    isBattleOnly: Boolean(defaultFormJson?.is_battle_only),
  });

  const typeRows = sortedTypes.map((t) => ({
    pokemon_id: pokemonJson.id,
    slot: t.slot,
    type_name: t.type.name,
  }));

  // Deduplicate by slot in case PokéAPI lists any duplicate slot
  const abilitiesBySlot = new Map();
  for (const ab of pokemonJson.abilities || []) {
    const abilityId = extractIdFromUrl(ab.ability?.url);
    if (!abilityId) continue;
    abilitiesBySlot.set(ab.slot, {
      pokemon_id: pokemonJson.id,
      ability_id: abilityId,
      slot: ab.slot,
      is_hidden: Boolean(ab.is_hidden),
    });
  }
  const abilityRows = Array.from(abilitiesBySlot.values());

  // Compact pokemon_moves by move_id across version groups
  const movesById = new Map();
  for (const m of pokemonJson.moves || []) {
    const moveId = extractIdFromUrl(m.move?.url);
    if (!moveId) continue;

    const methodsSet = new Set();
    const versionGroupsSet = new Set();
    let minLevel = null;

    for (const vgd of m.version_group_details || []) {
      const method = vgd.move_learn_method?.name;
      const vg = vgd.version_group?.name;
      if (method) methodsSet.add(method);
      if (vg) versionGroupsSet.add(vg);
      if (method === 'level-up' && typeof vgd.level_learned_at === 'number') {
        if (minLevel === null || vgd.level_learned_at < minLevel) {
          minLevel = vgd.level_learned_at;
        }
      }
    }

    const learnMethods = Array.from(methodsSet).sort();
    const primaryMethod = learnMethods.includes('level-up')
      ? 'level-up'
      : learnMethods[0] || 'other';

    movesById.set(moveId, {
      pokemon_id: pokemonJson.id,
      move_id: moveId,
      primary_learn_method: primaryMethod,
      learn_methods: learnMethods,
      level_learned_at: minLevel ?? 0,
      version_groups: Array.from(versionGroupsSet).sort(),
    });
  }
  const moveRows = Array.from(movesById.values());

  const pokemonRow = {
    id: pokemonJson.id,
    species_id: speciesId,
    name: pokemonJson.name,
    display_name: displayName,
    form_name: formName || null,
    form_classification: formClassification,
    is_default: Boolean(pokemonJson.is_default),
    height: pokemonJson.height ?? 0,
    weight: pokemonJson.weight ?? 0,
    base_experience: pokemonJson.base_experience ?? null,
    sort_order: pokemonJson.order ?? null,
    primary_type: primaryType,
    secondary_type: secondaryType,
    base_stat_total: baseStatTotal,
    has_cosmetic_forms: (pokemonJson.forms || []).length > 1,
    official_artwork_url: artwork.officialArtworkUrl || null,
    official_artwork_shiny_url: artwork.officialArtworkShinyUrl || null,
    is_artwork_fallback: Boolean(artwork.isArtworkFallback),
    has_official_artwork: Boolean(artwork.officialArtworkUrl),
    front_default_sprite: pokemonJson.sprites?.front_default || null,
    front_shiny_sprite: pokemonJson.sprites?.front_shiny || null,
    back_default_sprite: pokemonJson.sprites?.back_default || null,
    back_shiny_sprite: pokemonJson.sprites?.back_shiny || null,
    cries_latest: pokemonJson.cries?.latest || null,
  };

  return {
    pokemonRow,
    typeRows,
    statsRow,
    abilityRows,
    moveRows,
  };
}

export function transformPokemonForm({
  formJson,
  varietyInfo = null,
  verifiedArtworkUrl = null,
  verifiedShinyArtworkUrl = null,
}) {
  const pokemonId = extractIdFromUrl(formJson.pokemon?.url);
  const displayName =
    pickEnglishEntry(formJson.names, 'name') ||
    pickEnglishEntry(formJson.form_names, 'name') ||
    formatSlug(formJson.name);

  const classification = classifyFormRecord({
    name: formJson.name,
    formName: formJson.form_name,
    isDefault: Boolean(formJson.is_default),
    isMega: Boolean(formJson.is_mega),
    isBattleOnly: Boolean(formJson.is_battle_only),
    varietyIsDefault: Boolean(varietyInfo?.is_default),
  });

  return {
    id: formJson.id,
    pokemon_id: pokemonId,
    name: formJson.name,
    form_name: formJson.form_name || null,
    display_name: displayName,
    form_classification: classification,
    is_default: Boolean(formJson.is_default),
    is_battle_only: Boolean(formJson.is_battle_only),
    is_mega: Boolean(formJson.is_mega),
    form_order: formJson.form_order ?? null,
    sort_order: formJson.order ?? null,
    version_group: formJson.version_group?.name || null,
    official_artwork_url:
      verifiedArtworkUrl || varietyInfo?.official_artwork_url || null,
    official_artwork_shiny_url:
      verifiedShinyArtworkUrl || varietyInfo?.official_artwork_shiny_url || null,
    front_default_sprite: formJson.sprites?.front_default || null,
    front_shiny_sprite: formJson.sprites?.front_shiny || null,
    back_default_sprite: formJson.sprites?.back_default || null,
    back_shiny_sprite: formJson.sprites?.back_shiny || null,
    types: (formJson.types || [])
      .slice()
      .sort((a, b) => a.slot - b.slot)
      .map((t) => t.type?.name)
      .filter(Boolean),
  };
}
