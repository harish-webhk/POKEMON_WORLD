import { selectCompetitiveMoveset } from '../battle/battleDamageCalculator.js';
import { hydrateArena4MoveKit } from '../lib/arenaMoveHydrator.ts';

const OFFICIAL_ARTWORK = (id) =>
  `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png`;

const SHINY_OFFICIAL_ARTWORK = (id) =>
  `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/shiny/${id}.png`;

/**
 * Full 18-type effectiveness lookup table (attacking type -> defending type multiplier).
 * Matches mainline Gen-9 chart for accurate Squad vs. Squad combat calculations.
 */
const TYPE_CHART = {
  normal: { rock: 0.5, ghost: 0, steel: 0.5 },
  fire: { fire: 0.5, water: 0.5, grass: 2, ice: 2, bug: 2, rock: 0.5, dragon: 0.5, steel: 2 },
  water: { fire: 2, water: 0.5, grass: 0.5, ground: 2, rock: 2, dragon: 0.5 },
  electric: { water: 2, electric: 0.5, grass: 0.5, ground: 0, flying: 2, dragon: 0.5 },
  grass: {
    fire: 0.5,
    water: 2,
    grass: 0.5,
    poison: 0.5,
    ground: 2,
    flying: 0.5,
    bug: 0.5,
    rock: 2,
    dragon: 0.5,
    steel: 0.5,
  },
  ice: { fire: 0.5, water: 0.5, grass: 2, ice: 0.5, ground: 2, flying: 2, dragon: 2, steel: 0.5 },
  fighting: {
    normal: 2,
    ice: 2,
    poison: 0.5,
    flying: 0.5,
    psychic: 0.5,
    bug: 0.5,
    rock: 2,
    ghost: 0,
    dark: 2,
    steel: 2,
    fairy: 0.5,
  },
  poison: { grass: 2, poison: 0.5, ground: 0.5, rock: 0.5, ghost: 0.5, steel: 0, fairy: 2 },
  ground: { fire: 2, electric: 2, grass: 0.5, poison: 2, flying: 0, bug: 0.5, rock: 2, steel: 2 },
  flying: { electric: 0.5, grass: 2, fighting: 2, bug: 2, rock: 0.5, steel: 0.5 },
  psychic: { fighting: 2, poison: 2, psychic: 0.5, dark: 0, steel: 0.5 },
  bug: {
    fire: 0.5,
    grass: 2,
    fighting: 0.5,
    poison: 0.5,
    flying: 0.5,
    psychic: 2,
    ghost: 0.5,
    dark: 2,
    steel: 0.5,
    fairy: 0.5,
  },
  rock: { fire: 2, ice: 2, fighting: 0.5, ground: 0.5, flying: 2, bug: 2, steel: 0.5 },
  ghost: { normal: 0, psychic: 2, ghost: 2, dark: 0.5 },
  dragon: { dragon: 2, steel: 0.5, fairy: 0 },
  dark: { fighting: 0.5, psychic: 2, ghost: 2, dark: 0.5, fairy: 0.5 },
  steel: { fire: 0.5, water: 0.5, electric: 0.5, ice: 2, rock: 2, steel: 0.5, fairy: 2 },
  fairy: { fire: 0.5, fighting: 2, poison: 0.5, dragon: 2, dark: 2, steel: 0.5 },
};

const SIGNATURE_MOVE_BY_TYPE = {
  fire: 'Flamethrower',
  water: 'Hydro Pump',
  electric: 'Thunderbolt',
  grass: 'Solar Beam',
  ice: 'Ice Beam',
  fighting: 'Aura Sphere',
  poison: 'Sludge Bomb',
  ground: 'Earthquake',
  flying: 'Hurricane',
  psychic: 'Psystrike',
  bug: 'Bug Buzz',
  rock: 'Stone Edge',
  ghost: 'Shadow Ball',
  dragon: 'Draco Meteor',
  dark: 'Dark Pulse',
  steel: 'Flash Cannon',
  fairy: 'Moonblast',
  normal: 'Hyper Beam',
};

const FALLBACK_TYPE_MOVES = {
  fire: [
    { name: 'flamethrower', display_name: 'Flamethrower', power: 90, accuracy: 100, damage_class: 'special', type_name: 'fire', pp: 15 },
    { name: 'flare-blitz', display_name: 'Flare Blitz', power: 120, accuracy: 100, damage_class: 'physical', type_name: 'fire', pp: 15 },
  ],
  water: [
    { name: 'surf', display_name: 'Surf', power: 90, accuracy: 100, damage_class: 'special', type_name: 'water', pp: 15 },
    { name: 'hydro-pump', display_name: 'Hydro Pump', power: 110, accuracy: 85, damage_class: 'special', type_name: 'water', pp: 5 },
  ],
  electric: [
    { name: 'thunderbolt', display_name: 'Thunderbolt', power: 90, accuracy: 100, damage_class: 'special', type_name: 'electric', pp: 15 },
    { name: 'thunder', display_name: 'Thunder', power: 110, accuracy: 80, damage_class: 'special', type_name: 'electric', pp: 10 },
  ],
  grass: [
    { name: 'energy-ball', display_name: 'Energy Ball', power: 90, accuracy: 100, damage_class: 'special', type_name: 'grass', pp: 10 },
    { name: 'leaf-storm', display_name: 'Leaf Storm', power: 130, accuracy: 90, damage_class: 'special', type_name: 'grass', pp: 5 },
  ],
  ice: [
    { name: 'ice-beam', display_name: 'Ice Beam', power: 90, accuracy: 100, damage_class: 'special', type_name: 'ice', pp: 10 },
    { name: 'blizzard', display_name: 'Blizzard', power: 110, accuracy: 80, damage_class: 'special', type_name: 'ice', pp: 5 },
  ],
  fighting: [
    { name: 'aura-sphere', display_name: 'Aura Sphere', power: 80, accuracy: 100, damage_class: 'special', type_name: 'fighting', pp: 20 },
    { name: 'close-combat', display_name: 'Close Combat', power: 120, accuracy: 100, damage_class: 'physical', type_name: 'fighting', pp: 5 },
  ],
  poison: [
    { name: 'sludge-bomb', display_name: 'Sludge Bomb', power: 90, accuracy: 100, damage_class: 'special', type_name: 'poison', pp: 10 },
    { name: 'gunk-shot', display_name: 'Gunk Shot', power: 120, accuracy: 80, damage_class: 'physical', type_name: 'poison', pp: 5 },
  ],
  ground: [
    { name: 'earthquake', display_name: 'Earthquake', power: 100, accuracy: 100, damage_class: 'physical', type_name: 'ground', pp: 10 },
    { name: 'earth-power', display_name: 'Earth Power', power: 90, accuracy: 100, damage_class: 'special', type_name: 'ground', pp: 10 },
  ],
  flying: [
    { name: 'air-slash', display_name: 'Air Slash', power: 75, accuracy: 95, damage_class: 'special', type_name: 'flying', pp: 15 },
    { name: 'hurricane', display_name: 'Hurricane', power: 110, accuracy: 80, damage_class: 'special', type_name: 'flying', pp: 10 },
  ],
  psychic: [
    { name: 'psychic', display_name: 'Psychic', power: 90, accuracy: 100, damage_class: 'special', type_name: 'psychic', pp: 10 },
    { name: 'psystrike', display_name: 'Psystrike', power: 100, accuracy: 100, damage_class: 'special', type_name: 'psychic', pp: 10 },
  ],
  bug: [
    { name: 'bug-buzz', display_name: 'Bug Buzz', power: 90, accuracy: 100, damage_class: 'special', type_name: 'bug', pp: 10 },
    { name: 'x-scissor', display_name: 'X-Scissor', power: 80, accuracy: 100, damage_class: 'physical', type_name: 'bug', pp: 15 },
  ],
  rock: [
    { name: 'rock-slide', display_name: 'Rock Slide', power: 75, accuracy: 90, damage_class: 'physical', type_name: 'rock', pp: 10 },
    { name: 'stone-edge', display_name: 'Stone Edge', power: 100, accuracy: 85, damage_class: 'physical', type_name: 'rock', pp: 5 },
  ],
  ghost: [
    { name: 'shadow-ball', display_name: 'Shadow Ball', power: 80, accuracy: 100, damage_class: 'special', type_name: 'ghost', pp: 15 },
    { name: 'phantom-force', display_name: 'Phantom Force', power: 90, accuracy: 100, damage_class: 'physical', type_name: 'ghost', pp: 10 },
  ],
  dragon: [
    { name: 'dragon-pulse', display_name: 'Dragon Pulse', power: 85, accuracy: 100, damage_class: 'special', type_name: 'dragon', pp: 10 },
    { name: 'draco-meteor', display_name: 'Draco Meteor', power: 130, accuracy: 90, damage_class: 'special', type_name: 'dragon', pp: 5 },
  ],
  dark: [
    { name: 'dark-pulse', display_name: 'Dark Pulse', power: 80, accuracy: 100, damage_class: 'special', type_name: 'dark', pp: 15 },
    { name: 'crunch', display_name: 'Crunch', power: 80, accuracy: 100, damage_class: 'physical', type_name: 'dark', pp: 15 },
  ],
  steel: [
    { name: 'flash-cannon', display_name: 'Flash Cannon', power: 80, accuracy: 100, damage_class: 'special', type_name: 'steel', pp: 10 },
    { name: 'iron-head', display_name: 'Iron Head', power: 80, accuracy: 100, damage_class: 'physical', type_name: 'steel', pp: 15 },
  ],
  fairy: [
    { name: 'moonblast', display_name: 'Moonblast', power: 95, accuracy: 100, damage_class: 'special', type_name: 'fairy', pp: 15 },
    { name: 'dazzling-gleam', display_name: 'Dazzling Gleam', power: 80, accuracy: 100, damage_class: 'special', type_name: 'fairy', pp: 10 },
  ],
  normal: [
    { name: 'body-slam', display_name: 'Body Slam', power: 85, accuracy: 100, damage_class: 'physical', type_name: 'normal', pp: 15 },
    { name: 'hyper-beam', display_name: 'Hyper Beam', power: 120, accuracy: 90, damage_class: 'special', type_name: 'normal', pp: 5 },
  ],
};

function buildTypeFallbackMoves(primaryType, secondaryType = null) {
  const pMoves = FALLBACK_TYPE_MOVES[primaryType] || FALLBACK_TYPE_MOVES.normal;
  const sMoves = secondaryType ? FALLBACK_TYPE_MOVES[secondaryType] || [] : [];
  const rawList = [
    pMoves[0],
    sMoves[0] || pMoves[1] || FALLBACK_TYPE_MOVES.normal[0],
    pMoves[1] || FALLBACK_TYPE_MOVES.normal[1],
    { name: 'protect', display_name: 'Protect', power: 0, accuracy: 100, damage_class: 'status', type_name: 'normal', pp: 10 },
  ];
  const seen = new Set();
  const unique = [];
  for (const m of rawList) {
    if (!m || seen.has(m.name)) continue;
    seen.add(m.name);
    unique.push({
      id: unique.length + 9001,
      ...m,
      priority: m.name === 'protect' ? 4 : 0,
      effect_chance: null,
      effect_text: '',
    });
  }
  while (unique.length < 4) {
    unique.push({
      id: unique.length + 9101,
      name: `quick-strike-${unique.length}`,
      display_name: 'Quick Attack',
      power: 60,
      accuracy: 100,
      damage_class: 'physical',
      type_name: 'normal',
      pp: 30,
      priority: 1,
      effect_chance: null,
      effect_text: '',
    });
  }
  return unique.slice(0, 4);
}

export function getTypeEffectivenessMultiplier(attackType, defPrimary, defSecondary = null) {
  const atk = String(attackType || 'normal').toLowerCase();
  const row = TYPE_CHART[atk] || {};
  const m1 = defPrimary ? (row[String(defPrimary).toLowerCase()] ?? 1) : 1;
  const m2 = defSecondary ? (row[String(defSecondary).toLowerCase()] ?? 1) : 1;
  return Number((m1 * m2).toFixed(2));
}

/**
 * Computes realistic combat stats from a caught Pokémon's real CP, Level, and Shiny bonus,
 * blending with hydrated Pokédex base stats when available.
 */
export function deriveBattleStatsFromCaught(caughtMon, hydratedBase = null) {
  const cp = Math.max(150, Number(caughtMon?.cp || 600));
  const level = Math.max(5, Math.min(100, Number(caughtMon?.level || 25)));
  const shinyBoost = caughtMon?.is_shiny ? 1.04 : 1.0;

  // Scale factor centered around CP ~1,500 => ~1.0x base stats, capping cleanly so battles stay tactical
  const cpRatio = Math.max(0.78, Math.min(1.38, 0.72 + (cp / 3200) * 0.52 + (level / 100) * 0.14));
  const mult = cpRatio * shinyBoost;

  const baseStats = hydratedBase?.pokemon_stats || hydratedBase || {};
  const hp = Math.round(Math.max(55, Math.min(220, Number(baseStats.hp || 82) * mult)));
  const attack = Math.round(Math.max(50, Math.min(215, Number(baseStats.attack || 88) * mult)));
  const defense = Math.round(Math.max(48, Math.min(210, Number(baseStats.defense || 82) * mult)));
  const special_attack = Math.round(
    Math.max(50, Math.min(220, Number(baseStats.special_attack || 90) * mult))
  );
  const special_defense = Math.round(
    Math.max(48, Math.min(210, Number(baseStats.special_defense || 84) * mult))
  );
  const speed = Math.round(Math.max(45, Math.min(200, Number(baseStats.speed || 85) * mult)));
  const base_stat_total = hp + attack + defense + special_attack + special_defense + speed;

  return { hp, attack, defense, special_attack, special_defense, speed, base_stat_total };
}

/**
 * Converts a caught Pokémon entry from `usePokemonStorage()` into an Arena 3D/3D roster slot,
 * preserving nickname, shiny artwork, CP-scaled stats, level badge, and a valid 4-move competitive moveset.
 */
export function caughtToArena2DSlot(caughtMon, hydratedDetail = null) {
  const speciesId = Number(caughtMon?.species_id || caughtMon?.pokemon_id || hydratedDetail?.id || 25);
  const cleanBaseName =
    String(caughtMon?.display_name || hydratedDetail?.display_name || caughtMon?.name || `Pokémon #${speciesId}`).replace(
      /^Shiny\s+/i,
      ''
    );
  const displayLabel = caughtMon?.nickname
    ? `${caughtMon.nickname} (${cleanBaseName})`
    : caughtMon?.is_shiny
      ? `★ ${cleanBaseName}`
      : cleanBaseName;

  const primaryType = String(
    caughtMon?.primary_type || hydratedDetail?.primary_type || 'normal'
  ).toLowerCase();
  const secondaryType =
    caughtMon?.secondary_type ?? hydratedDetail?.secondary_type ?? null;

  const artwork =
    caughtMon?.artwork_url ||
    (caughtMon?.is_shiny ? SHINY_OFFICIAL_ARTWORK(speciesId) : OFFICIAL_ARTWORK(speciesId));

  const scaledStats = deriveBattleStatsFromCaught(caughtMon, hydratedDetail);

  const pokemonObj = {
    ...(hydratedDetail || {}),
    id: speciesId,
    species_id: speciesId,
    name: String(caughtMon?.name || hydratedDetail?.name || cleanBaseName.toLowerCase()),
    display_name: displayLabel,
    primary_type: primaryType,
    secondary_type: secondaryType,
    official_artwork_url: artwork,
    front_default_sprite: hydratedDetail?.front_default_sprite || artwork,
    hp: scaledStats.hp,
    attack: scaledStats.attack,
    defense: scaledStats.defense,
    special_attack: scaledStats.special_attack,
    special_defense: scaledStats.special_defense,
    speed: scaledStats.speed,
    base_stat_total: scaledStats.base_stat_total,
    pokemon_stats: scaledStats,
    caught_meta: {
      storageId: caughtMon?.id || null,
      cp: Number(caughtMon?.cp || 500),
      level: Number(caughtMon?.level || 20),
      isShiny: Boolean(caughtMon?.is_shiny),
      nickname: caughtMon?.nickname || null,
      caughtBiome: caughtMon?.caught_biome || null,
    },
  };

  const selected = selectCompetitiveMoveset(pokemonObj).slice(0, 4);
  const customMoves = hydrateArena4MoveKit(pokemonObj, selected, scaledStats.speed);
  // Ensure pokemon_moves is populated too so downstream hydrators & UI always see all 4 moves
  if (!Array.isArray(pokemonObj.pokemon_moves) || pokemonObj.pokemon_moves.length < 4) {
    pokemonObj.pokemon_moves = customMoves.map((mv, idx) => ({
      move_id: mv.id || idx + 9001,
      moves: mv,
    }));
  }
  const abilityName =
    caughtMon?.ability ||
    hydratedDetail?.pokemon_abilities?.[0]?.abilities?.name ||
    null;

  return {
    id: `squad-${caughtMon?.id || speciesId}-${Math.random().toString(36).slice(2, 6)}`,
    pokemon_id: speciesId,
    pokemon: pokemonObj,
    customMoves,
    selectedAbilityName: abilityName,
  };
}

/**
 * Converts a caught Pokémon entry into a Gym Gauntlet team entry ready for `createGauntletRunState`.
 */
export function caughtToGauntletEntry(caughtMon, hydratedDetail = null) {
  const arenaSlot = caughtToArena2DSlot(caughtMon, hydratedDetail);
  return {
    pokemon_id: arenaSlot.pokemon_id,
    pokemon: arenaSlot.pokemon,
  };
}

/**
 * 5 Iconic CPU Boss 6-Pokémon Squads for Squad vs. Squad Challenge Mode,
 * scaling cleanly from Challenger (~7,800 CP) to Apex Legend (~21,500 CP).
 */
export const BOSS_SQUAD_PRESETS = [
  {
    id: 'boss-brock-kanto',
    key: 'boss:brock-kanto',
    name: 'Gym Titan Brock',
    title: 'Pewter Iron Wall · Tier 1',
    tier: 'Tier 1',
    accent: 'amber',
    rewardCoins: 350,
    rewardXp: 90,
    avatarUrl: OFFICIAL_ARTWORK(95),
    quote: 'My rock-solid defense has shattered countless rookie squads!',
    squad: [
      { species_id: 95, display_name: 'Onix', primary_type: 'rock', secondary_type: 'ground', cp: 1180, level: 34, is_shiny: false },
      { species_id: 76, display_name: 'Golem', primary_type: 'rock', secondary_type: 'ground', cp: 1360, level: 38, is_shiny: false },
      { species_id: 208, display_name: 'Steelix', primary_type: 'steel', secondary_type: 'ground', cp: 1520, level: 42, is_shiny: false },
      { species_id: 141, display_name: 'Kabutops', primary_type: 'rock', secondary_type: 'water', cp: 1390, level: 39, is_shiny: false },
      { species_id: 142, display_name: 'Aerodactyl', primary_type: 'rock', secondary_type: 'flying', cp: 1490, level: 41, is_shiny: false },
      { species_id: 248, display_name: 'Tyranitar', primary_type: 'rock', secondary_type: 'dark', cp: 1710, level: 45, is_shiny: false },
    ],
  },
  {
    id: 'boss-lance-dragon',
    key: 'boss:lance-dragon',
    name: 'Dragon Master Lance',
    title: 'Indigo Elite Ace · Tier 2',
    tier: 'Tier 2',
    accent: 'cyan',
    rewardCoins: 600,
    rewardXp: 150,
    avatarUrl: OFFICIAL_ARTWORK(149),
    quote: 'You dare face the fury of Kanto and Johto’s supreme dragons?',
    squad: [
      { species_id: 130, display_name: 'Gyarados', primary_type: 'water', secondary_type: 'flying', cp: 1920, level: 50, is_shiny: true },
      { species_id: 6, display_name: 'Charizard', primary_type: 'fire', secondary_type: 'flying', cp: 1980, level: 52, is_shiny: false },
      { species_id: 142, display_name: 'Aerodactyl', primary_type: 'rock', secondary_type: 'flying', cp: 1890, level: 50, is_shiny: false },
      { species_id: 230, display_name: 'Kingdra', primary_type: 'water', secondary_type: 'dragon', cp: 2050, level: 54, is_shiny: false },
      { species_id: 373, display_name: 'Salamence', primary_type: 'dragon', secondary_type: 'flying', cp: 2240, level: 57, is_shiny: false },
      { species_id: 149, display_name: 'Dragonite', primary_type: 'dragon', secondary_type: 'flying', cp: 2420, level: 60, is_shiny: false },
    ],
  },
  {
    id: 'boss-steven-hoenn',
    key: 'boss:steven-hoenn',
    name: 'Champion Steven',
    title: 'Hoenn Steel Sovereign · Tier 3',
    tier: 'Tier 3',
    accent: 'violet',
    rewardCoins: 850,
    rewardXp: 220,
    avatarUrl: OFFICIAL_ARTWORK(376),
    quote: 'Let us test the steel and brilliance of your Active Squad.',
    squad: [
      { species_id: 227, display_name: 'Skarmory', primary_type: 'steel', secondary_type: 'flying', cp: 2150, level: 58, is_shiny: false },
      { species_id: 306, display_name: 'Aggron', primary_type: 'steel', secondary_type: 'rock', cp: 2380, level: 61, is_shiny: false },
      { species_id: 348, display_name: 'Armaldo', primary_type: 'rock', secondary_type: 'bug', cp: 2210, level: 59, is_shiny: false },
      { species_id: 346, display_name: 'Cradily', primary_type: 'rock', secondary_type: 'grass', cp: 2190, level: 59, is_shiny: false },
      { species_id: 212, display_name: 'Scizor', primary_type: 'bug', secondary_type: 'steel', cp: 2460, level: 63, is_shiny: false },
      { species_id: 376, display_name: 'Metagross', primary_type: 'steel', secondary_type: 'psychic', cp: 2890, level: 68, is_shiny: true },
    ],
  },
  {
    id: 'boss-cynthia-sinnoh',
    key: 'boss:cynthia-sinnoh',
    name: 'Champion Cynthia',
    title: 'Sinnoh Mythic Champion · Tier 4',
    tier: 'Tier 4',
    accent: 'fuchsia',
    rewardCoins: 1200,
    rewardXp: 320,
    avatarUrl: OFFICIAL_ARTWORK(445),
    quote: 'Show me the bond you forged with every single Pokémon in your squad.',
    squad: [
      { species_id: 442, display_name: 'Spiritomb', primary_type: 'ghost', secondary_type: 'dark', cp: 2540, level: 66, is_shiny: false },
      { species_id: 407, display_name: 'Roserade', primary_type: 'grass', secondary_type: 'poison', cp: 2610, level: 67, is_shiny: false },
      { species_id: 468, display_name: 'Togekiss', primary_type: 'fairy', secondary_type: 'flying', cp: 2780, level: 69, is_shiny: false },
      { species_id: 350, display_name: 'Milotic', primary_type: 'water', secondary_type: null, cp: 2840, level: 70, is_shiny: false },
      { species_id: 448, display_name: 'Lucario', primary_type: 'fighting', secondary_type: 'steel', cp: 2960, level: 72, is_shiny: false },
      { species_id: 445, display_name: 'Garchomp', primary_type: 'dragon', secondary_type: 'ground', cp: 3420, level: 76, is_shiny: true },
    ],
  },
  {
    id: 'boss-red-apex',
    key: 'boss:red-apex',
    name: 'Apex Legend Red',
    title: 'Mt. Silver Final Boss · Tier 5',
    tier: 'Apex',
    accent: 'rose',
    rewardCoins: 1800,
    rewardXp: 480,
    avatarUrl: OFFICIAL_ARTWORK(150),
    quote: '...',
    squad: [
      { species_id: 25, display_name: 'Pikachu', primary_type: 'electric', secondary_type: null, cp: 2950, level: 82, is_shiny: false },
      { species_id: 143, display_name: 'Snorlax', primary_type: 'normal', secondary_type: null, cp: 3240, level: 80, is_shiny: false },
      { species_id: 131, display_name: 'Lapras', primary_type: 'water', secondary_type: 'ice', cp: 3180, level: 79, is_shiny: false },
      { species_id: 6, display_name: 'Charizard', primary_type: 'fire', secondary_type: 'flying', cp: 3490, level: 84, is_shiny: true },
      { species_id: 384, display_name: 'Rayquaza', primary_type: 'dragon', secondary_type: 'flying', cp: 3880, level: 86, is_shiny: false },
      { species_id: 150, display_name: 'Mewtwo', primary_type: 'psychic', secondary_type: null, cp: 4120, level: 88, is_shiny: true },
    ],
  },
].map((boss) => ({
  ...boss,
  squad: boss.squad.map((m, idx) => ({
    id: `${boss.id}-slot-${idx + 1}`,
    pokemon_id: m.species_id,
    ...m,
    artwork_url: m.is_shiny ? SHINY_OFFICIAL_ARTWORK(m.species_id) : OFFICIAL_ARTWORK(m.species_id),
    squad_slot: idx + 1,
  })),
  squadPower: boss.squad.reduce((acc, m) => acc + Number(m.cp || 0), 0),
}));

function normalizeSquadFighter(entry, side, slotIndex) {
  const speciesId = Number(entry?.species_id || entry?.pokemon_id || 25);
  const cp = Math.max(150, Number(entry?.cp || 500));
  const level = Math.max(1, Number(entry?.level || 20));
  const isShiny = Boolean(entry?.is_shiny);
  const maxHp = Math.round(140 + cp * 0.14 + level * 2.2 + (isShiny ? 18 : 0));
  const power = Math.round(38 + cp * 0.042 + level * 0.9 + (isShiny ? 8 : 0));
  const defense = Math.round(28 + cp * 0.024 + level * 0.65);
  const speed = Math.round(40 + (cp % 90) * 0.4 + level * 1.1 + (isShiny ? 6 : 0));
  const primaryType = String(entry?.primary_type || 'normal').toLowerCase();
  const secondaryType = entry?.secondary_type ? String(entry.secondary_type).toLowerCase() : null;
  const label = entry?.nickname || entry?.display_name || entry?.name || `Pokémon #${speciesId}`;

  return {
    id: entry?.id || `${side}-${speciesId}-${slotIndex}`,
    side,
    slotIndex,
    species_id: speciesId,
    display_name: entry?.display_name || label,
    label,
    primary_type: primaryType,
    secondary_type: secondaryType,
    cp,
    level,
    is_shiny: isShiny,
    artwork_url:
      entry?.artwork_url ||
      (isShiny ? SHINY_OFFICIAL_ARTWORK(speciesId) : OFFICIAL_ARTWORK(speciesId)),
    maxHp,
    currentHp: maxHp,
    power,
    defense,
    speed,
    fainted: false,
  };
}

function createDeterministicRng(seedText) {
  let h = 2166136261;
  const str = String(seedText || 'squad-battle');
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h += 0x6d2b79f5;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Simulates a complete 6v6 (or NxM) Squad vs. Squad battle using real CP, levels,
 * dual-type effectiveness, STAB, shiny critical strike bonus, and produces a step-by-step
 * turn timeline that the SquadVsSquadModal animates live!
 */
export function simulateSquadVsSquadMatch(
  playerSquadRaw = [],
  opponentSquadRaw = [],
  {
    opponentName = 'Rival Squad',
    opponentKey = 'custom',
    opponentType = 'boss',
    rewardCoins = null,
    rewardXp = null,
    seed = null,
  } = {}
) {
  const playerFighters = (playerSquadRaw || [])
    .slice(0, 6)
    .map((m, idx) => normalizeSquadFighter(m, 'player', idx));
  const opponentFighters = (opponentSquadRaw || [])
    .slice(0, 6)
    .map((m, idx) => normalizeSquadFighter(m, 'opponent', idx));

  const playerSquadPower = playerFighters.reduce((sum, f) => sum + f.cp, 0);
  const opponentSquadPower = opponentFighters.reduce((sum, f) => sum + f.cp, 0);

  if (playerFighters.length === 0 || opponentFighters.length === 0) {
    return {
      winner: playerFighters.length > 0 ? 'player' : 'opponent',
      opponentName,
      opponentKey,
      opponentType,
      playerSquadPower,
      opponentSquadPower,
      playerRemaining: playerFighters.length,
      opponentRemaining: opponentFighters.length,
      coinsEarned: 0,
      xpEarned: 0,
      turns: [],
      playerRoster: playerFighters,
      opponentRoster: opponentFighters,
    };
  }

  const rng = createDeterministicRng(
    seed || `${opponentKey}:${playerSquadPower}:${opponentSquadPower}:${playerFighters[0].species_id}`
  );

  // Clone mutable working arrays while keeping initial snapshots for playback
  const pTeam = playerFighters.map((f) => ({ ...f }));
  const oTeam = opponentFighters.map((f) => ({ ...f }));

  let pIdx = 0;
  let oIdx = 0;
  let turnNumber = 0;
  const turns = [];
  const MAX_TURNS = 80;

  while (pIdx < pTeam.length && oIdx < oTeam.length && turnNumber < MAX_TURNS) {
    const pMon = pTeam[pIdx];
    const oMon = oTeam[oIdx];

    // Faster Pokémon attacks first in each exchange
    const order =
      pMon.speed >= oMon.speed
        ? [
            { attacker: pMon, defender: oMon, side: 'player' },
            { attacker: oMon, defender: pMon, side: 'opponent' },
          ]
        : [
            { attacker: oMon, defender: pMon, side: 'opponent' },
            { attacker: pMon, defender: oMon, side: 'player' },
          ];

    for (const strike of order) {
      if (strike.attacker.fainted || strike.defender.fainted) continue;
      turnNumber += 1;

      // Pick best attacking STAB type between primary & secondary
      const mPrimary = getTypeEffectivenessMultiplier(
        strike.attacker.primary_type,
        strike.defender.primary_type,
        strike.defender.secondary_type
      );
      const mSecondary = strike.attacker.secondary_type
        ? getTypeEffectivenessMultiplier(
            strike.attacker.secondary_type,
            strike.defender.primary_type,
            strike.defender.secondary_type
          )
        : 0;
      const usedType =
        strike.attacker.secondary_type && mSecondary > mPrimary
          ? strike.attacker.secondary_type
          : strike.attacker.primary_type;
      const effectiveness = Math.max(0.25, usedType === strike.attacker.primary_type ? mPrimary : mSecondary);
      const moveName = SIGNATURE_MOVE_BY_TYPE[usedType] || 'Tackle';

      // Shiny Pokémon have boosted critical hit rate (20% vs 10%)
      const critChance = strike.attacker.is_shiny ? 0.2 : 0.1;
      const isCrit = rng() < critChance;
      const variance = 0.9 + rng() * 0.2;
      const stab = 1.15;

      const rawDmg =
        ((strike.attacker.power * 1.45) / Math.max(24, strike.defender.defense * 0.65)) *
        28 *
        stab *
        effectiveness *
        (isCrit ? 1.45 : 1) *
        variance;
      const damage = Math.max(18, Math.round(rawDmg));

      strike.defender.currentHp = Math.max(0, strike.defender.currentHp - damage);
      const ko = strike.defender.currentHp <= 0;
      if (ko) strike.defender.fainted = true;

      turns.push({
        turn: turnNumber,
        attackerSide: strike.side,
        attackerSlot: strike.attacker.slotIndex,
        defenderSlot: strike.defender.slotIndex,
        attackerName: strike.attacker.label,
        defenderName: strike.defender.label,
        moveName,
        moveType: usedType,
        damage,
        effectiveness,
        isCrit,
        ko,
        playerActiveIdx: pIdx,
        opponentActiveIdx: oIdx,
        playerHpSnapshot: pTeam.map((m) => ({
          slotIndex: m.slotIndex,
          currentHp: m.currentHp,
          maxHp: m.maxHp,
          fainted: m.fainted,
        })),
        opponentHpSnapshot: oTeam.map((m) => ({
          slotIndex: m.slotIndex,
          currentHp: m.currentHp,
          maxHp: m.maxHp,
          fainted: m.fainted,
        })),
      });

      if (ko) {
        if (strike.side === 'player') {
          oIdx += 1;
        } else {
          pIdx += 1;
        }
        break;
      }
    }
  }

  const playerRemaining = pTeam.filter((m) => !m.fainted).length;
  const opponentRemaining = oTeam.filter((m) => !m.fainted).length;
  const winner = playerRemaining > opponentRemaining ? 'player' : 'opponent';

  // Compute balanced PokéCoins & XP rewards
  const computedBaseCoins =
    rewardCoins != null
      ? Number(rewardCoins)
      : Math.max(220, Math.min(1400, Math.round(opponentSquadPower * 0.065)));
  const computedBaseXp =
    rewardXp != null
      ? Number(rewardXp)
      : Math.max(60, Math.min(360, Math.round(opponentSquadPower * 0.018)));

  const coinsEarned = winner === 'player' ? computedBaseCoins : Math.round(computedBaseCoins * 0.25);
  const xpEarned = winner === 'player' ? computedBaseXp : Math.round(computedBaseXp * 0.3);

  return {
    winner,
    opponentName,
    opponentKey,
    opponentType,
    playerSquadPower,
    opponentSquadPower,
    playerRemaining,
    opponentRemaining,
    coinsEarned,
    xpEarned,
    turns,
    playerRoster: playerFighters,
    opponentRoster: opponentFighters,
  };
}
