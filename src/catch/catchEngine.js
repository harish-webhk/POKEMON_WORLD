/**
 * Pokémon Catch — 3D Virtual Expedition Engine
 * Manages the 4 switchable biomes, encounter spawning, shrinking target ring accuracy,
 * Poké Ball / Berry modifiers, and catch probability math.
 */

export const STORAGE_MAX_CAPACITY = 200;
export const ACTIVE_SQUAD_LIMIT = 6;
export const EXPEDITION_DEX_TARGET = 450;

export const CATCH_BALLS = [
  {
    id: 'poke-ball',
    name: 'Poké Ball',
    shortName: 'Poké Ball',
    multiplier: 1.0,
    rateLabel: '1.0×',
    blurb: 'Classic everyday trainer capsule',
    topColor: '#EF4444',
    bandColor: '#111827',
    bottomColor: '#F8FAFC',
    accentHex: '#EF4444',
    defaultQty: 124,
  },
  {
    id: 'great-ball',
    name: 'Great Ball',
    shortName: 'Great Ball',
    multiplier: 1.5,
    rateLabel: '1.5×',
    blurb: 'Reliable boosted capture shell',
    topColor: '#2563EB',
    bandColor: '#111827',
    bottomColor: '#F8FAFC',
    accentHex: '#38BDF8',
    defaultQty: 32,
  },
  {
    id: 'ultra-ball',
    name: 'Ultra Ball',
    shortName: 'Ultra Ball',
    multiplier: 2.0,
    rateLabel: '2.0×',
    blurb: 'High-performance pro capsule',
    topColor: '#1E293B',
    bandColor: '#FACC15',
    bottomColor: '#F8FAFC',
    accentHex: '#FACC15',
    defaultQty: 15,
  },
  {
    id: 'quick-ball',
    name: 'Quick Ball',
    shortName: 'Quick Ball',
    multiplier: 2.4,
    rateLabel: '2.4×',
    blurb: 'Lightning-fast first-throw burst',
    topColor: '#0284C7',
    bandColor: '#FACC15',
    bottomColor: '#38BDF8',
    accentHex: '#38BDF8',
    defaultQty: 8,
  },
  {
    id: 'dusk-ball',
    name: 'Dusk Ball',
    shortName: 'Dusk Ball',
    multiplier: 1.8,
    rateLabel: '1.8×',
    blurb: 'Shines in twilight, fog & night',
    topColor: '#15803D',
    bandColor: '#111827',
    bottomColor: '#1E293B',
    accentHex: '#4ADE80',
    defaultQty: 8,
  },
  {
    id: 'premier-ball',
    name: 'Premier Ball',
    shortName: 'Premier Ball',
    multiplier: 1.25,
    rateLabel: '1.25×',
    blurb: 'Sleek collector’s commemorative ball',
    topColor: '#F8FAFC',
    bandColor: '#EF4444',
    bottomColor: '#F1F5F9',
    accentHex: '#FB7185',
    defaultQty: 6,
  },
  {
    id: 'master-ball',
    name: 'Master Ball',
    shortName: 'Master Ball',
    multiplier: 999,
    rateLabel: '100%',
    blurb: 'Never fails — save for legends!',
    topColor: '#7E22CE',
    bandColor: '#EC4899',
    bottomColor: '#F8FAFC',
    accentHex: '#E879F9',
    defaultQty: 2,
  },
];

export const CATCH_BERRIES = [
  {
    id: 'razz-berry',
    name: 'Razz Berry',
    effect: 'Sweet & soothing · +35% Catch Rate',
    shortEffect: '+35% Catch Rate',
    catchMultiplier: 1.35,
    ringSlowFactor: 1.0,
    doubleRewards: false,
    accentHex: '#EC4899',
    bgTone: 'from-pink-500/20 to-rose-500/10',
    defaultQty: 6,
  },
  {
    id: 'nanab-berry',
    name: 'Nanab Berry',
    effect: 'Gentle tropical treat · Calms & Slows Ring',
    shortEffect: 'Slows Ring',
    catchMultiplier: 1.1,
    ringSlowFactor: 0.45,
    doubleRewards: false,
    accentHex: '#F472B6',
    bgTone: 'from-rose-400/20 to-amber-400/10',
    defaultQty: 4,
  },
  {
    id: 'pinap-berry',
    name: 'Pinap Berry',
    effect: 'Tangy golden fruit · Double Candy & XP',
    shortEffect: '2× Candy/XP',
    catchMultiplier: 1.05,
    ringSlowFactor: 1.0,
    doubleRewards: true,
    accentHex: '#FACC15',
    bgTone: 'from-amber-400/22 to-yellow-500/10',
    defaultQty: 5,
  },
  {
    id: 'golden-razz-berry',
    name: 'Golden Razz Berry',
    effect: 'Radiant delicacy · +85% Catch Rate',
    shortEffect: '+85% Catch Rate',
    catchMultiplier: 1.85,
    ringSlowFactor: 0.85,
    doubleRewards: false,
    accentHex: '#FBBF24',
    bgTone: 'from-amber-300/25 to-orange-500/12',
    defaultQty: 3,
  },
  {
    id: 'silver-pinap-berry',
    name: 'Silver Pinap Berry',
    effect: 'Sparkling rare fruit · +50% Catch & 2× Candy/XP',
    shortEffect: '+50% & 2× Candy/XP',
    catchMultiplier: 1.5,
    ringSlowFactor: 0.9,
    doubleRewards: true,
    accentHex: '#67E8F9',
    bgTone: 'from-cyan-400/22 to-indigo-400/12',
    defaultQty: 2,
  },
];

export const DEFAULT_CATCH_INVENTORY = {
  'poke-ball': 124,
  'great-ball': 32,
  'ultra-ball': 15,
  'quick-ball': 8,
  'dusk-ball': 8,
  'premier-ball': 6,
  'master-ball': 2,
  'razz-berry': 6,
  'nanab-berry': 4,
  'pinap-berry': 5,
  'golden-razz-berry': 3,
  'silver-pinap-berry': 2,
};

function artUrl(id) {
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png`;
}

export const EXPEDITION_BIOMES = [
  {
    id: 'viridian-meadow',
    name: 'Viridian Meadow',
    subtitle: 'Grasslands',
    headerLabel: 'VIRIDIAN MEADOW // GRASSLANDS',
    areaTimeLabel: 'Viridian Meadow • Day',
    previewImage: '/images/catch/zone-viridian-meadow.jpg',
    backdropImage: '/images/card-pokemon-catch.jpg',
    skyTop: '#2E6F40',
    skyBottom: '#0B1D13',
    groundColor: '#2D5A27',
    fogColor: '#1A3B23',
    ambientColor: '#BBF7D0',
    sunColor: '#FEF08A',
    accentClass: 'text-emerald-300 border-emerald-400/60 bg-emerald-950/75',
    ringHex: '#4ADE80',
    types: ['Electric', 'Grass', 'Bug', 'Flying', 'Normal'],
    spawns: [
      { id: 25, name: 'pikachu', display_name: 'Pikachu', primary_type: 'electric', secondary_type: null, baseRate: 0.56, bst: 320, weight: 6.0, height: 0.4 },
      { id: 1, name: 'bulbasaur', display_name: 'Bulbasaur', primary_type: 'grass', secondary_type: 'poison', baseRate: 0.52, bst: 318, weight: 6.9, height: 0.7 },
      { id: 133, name: 'eevee', display_name: 'Eevee', primary_type: 'normal', secondary_type: null, baseRate: 0.54, bst: 325, weight: 6.5, height: 0.3 },
      { id: 10, name: 'caterpie', display_name: 'Caterpie', primary_type: 'bug', secondary_type: null, baseRate: 0.76, bst: 195, weight: 2.9, height: 0.3 },
      { id: 16, name: 'pidgey', display_name: 'Pidgey', primary_type: 'normal', secondary_type: 'flying', baseRate: 0.72, bst: 251, weight: 1.8, height: 0.3 },
      { id: 43, name: 'oddish', display_name: 'Oddish', primary_type: 'grass', secondary_type: 'poison', baseRate: 0.68, bst: 320, weight: 5.4, height: 0.5 },
      { id: 123, name: 'scyther', display_name: 'Scyther', primary_type: 'bug', secondary_type: 'flying', baseRate: 0.34, bst: 500, weight: 56.0, height: 1.5 },
      { id: 6, name: 'charizard', display_name: 'Charizard', primary_type: 'fire', secondary_type: 'flying', baseRate: 0.24, bst: 534, weight: 90.5, height: 1.7 },
      { id: 143, name: 'snorlax', display_name: 'Snorlax', primary_type: 'normal', secondary_type: null, baseRate: 0.26, bst: 540, weight: 460.0, height: 2.1 },
    ],
  },
  {
    id: 'cerulean-coast',
    name: 'Cerulean Coast',
    subtitle: 'Waterfront',
    headerLabel: 'CERULEAN COAST // WATERFRONT',
    areaTimeLabel: 'Cerulean Coast • Sunny',
    previewImage: '/images/catch/zone-cerulean-coast.jpg',
    backdropImage: '/images/catch/zone-cerulean-coast.jpg',
    skyTop: '#0369A1',
    skyBottom: '#082F49',
    groundColor: '#0E7490',
    fogColor: '#0C4A6E',
    ambientColor: '#BAE6FD',
    sunColor: '#E0F2FE',
    accentClass: 'text-sky-200 border-sky-400/60 bg-sky-950/75',
    ringHex: '#38BDF8',
    types: ['Water', 'Flying'],
    spawns: [
      { id: 7, name: 'squirtle', display_name: 'Squirtle', primary_type: 'water', secondary_type: null, baseRate: 0.54, bst: 314, weight: 9.0, height: 0.5 },
      { id: 130, name: 'gyarados', display_name: 'Gyarados', primary_type: 'water', secondary_type: 'flying', baseRate: 0.28, bst: 540, weight: 235.0, height: 6.5 },
      { id: 129, name: 'magikarp', display_name: 'Magikarp', primary_type: 'water', secondary_type: null, baseRate: 0.82, bst: 200, weight: 10.0, height: 0.9 },
      { id: 121, name: 'starmie', display_name: 'Starmie', primary_type: 'water', secondary_type: 'psychic', baseRate: 0.42, bst: 520, weight: 80.0, height: 1.1 },
      { id: 9, name: 'blastoise', display_name: 'Blastoise', primary_type: 'water', secondary_type: null, baseRate: 0.25, bst: 530, weight: 85.5, height: 1.6 },
      { id: 658, name: 'greninja', display_name: 'Greninja', primary_type: 'water', secondary_type: 'dark', baseRate: 0.29, bst: 530, weight: 40.0, height: 1.5 },
      { id: 350, name: 'milotic', display_name: 'Milotic', primary_type: 'water', secondary_type: null, baseRate: 0.30, bst: 540, weight: 162.0, height: 6.2 },
    ],
  },
  {
    id: 'mount-ember',
    name: 'Mount Ember',
    subtitle: 'Volcanic Crater',
    headerLabel: 'MOUNT EMBER // VOLCANIC CRATER',
    areaTimeLabel: 'Mount Ember • Dusk',
    previewImage: '/images/catch/zone-mount-ember.jpg',
    backdropImage: '/images/catch/zone-mount-ember.jpg',
    skyTop: '#7C2D12',
    skyBottom: '#1C0A05',
    groundColor: '#451A03',
    fogColor: '#2A0F07',
    ambientColor: '#FDBA74',
    sunColor: '#FB923C',
    accentClass: 'text-orange-200 border-orange-400/60 bg-orange-950/75',
    ringHex: '#C084FC',
    types: ['Fire', 'Ghost', 'Poison', 'Rock'],
    spawns: [
      { id: 94, name: 'gengar', display_name: 'Gengar', primary_type: 'ghost', secondary_type: 'poison', baseRate: 0.32, bst: 500, weight: 40.5, height: 1.5 },
      { id: 4, name: 'charmander', display_name: 'Charmander', primary_type: 'fire', secondary_type: null, baseRate: 0.54, bst: 309, weight: 8.5, height: 0.6 },
      { id: 92, name: 'gastly', display_name: 'Gastly', primary_type: 'ghost', secondary_type: 'poison', baseRate: 0.64, bst: 310, weight: 0.1, height: 1.3 },
      { id: 59, name: 'arcanine', display_name: 'Arcanine', primary_type: 'fire', secondary_type: null, baseRate: 0.34, bst: 555, weight: 155.0, height: 1.9 },
      { id: 37, name: 'vulpix', display_name: 'Vulpix', primary_type: 'fire', secondary_type: null, baseRate: 0.62, bst: 299, weight: 9.9, height: 0.6 },
      { id: 74, name: 'geodude', display_name: 'Geodude', primary_type: 'rock', secondary_type: 'ground', baseRate: 0.70, bst: 300, weight: 20.0, height: 0.4 },
      { id: 6, name: 'charizard', display_name: 'Charizard', primary_type: 'fire', secondary_type: 'flying', baseRate: 0.24, bst: 534, weight: 90.5, height: 1.7 },
      { id: 448, name: 'lucario', display_name: 'Lucario', primary_type: 'fighting', secondary_type: 'steel', baseRate: 0.31, bst: 525, weight: 54.0, height: 1.2 },
    ],
  },
  {
    id: 'frostpeak-cavern',
    name: 'Frostpeak Cavern',
    subtitle: 'Snowy Summit',
    headerLabel: 'FROSTPEAK CAVERN // SNOWY SUMMIT',
    areaTimeLabel: 'Frostpeak Cavern • Aurora',
    previewImage: '/images/catch/zone-frostpeak-cavern.jpg',
    backdropImage: '/images/catch/zone-frostpeak-cavern.jpg',
    skyTop: '#0E7490',
    skyBottom: '#081826',
    groundColor: '#164E63',
    fogColor: '#0B273A',
    ambientColor: '#CFFAFE',
    sunColor: '#67E8F9',
    accentClass: 'text-cyan-200 border-cyan-300/60 bg-cyan-950/75',
    ringHex: '#22D3EE',
    types: ['Ice', 'Water', 'Dragon'],
    spawns: [
      { id: 131, name: 'lapras', display_name: 'Lapras', primary_type: 'water', secondary_type: 'ice', baseRate: 0.36, bst: 535, weight: 220.0, height: 2.5 },
      { id: 147, name: 'dratini', display_name: 'Dratini', primary_type: 'dragon', secondary_type: null, baseRate: 0.46, bst: 300, weight: 3.3, height: 1.8 },
      { id: 461, name: 'weavile', display_name: 'Weavile', primary_type: 'dark', secondary_type: 'ice', baseRate: 0.35, bst: 510, weight: 34.0, height: 1.1 },
      { id: 149, name: 'dragonite', display_name: 'Dragonite', primary_type: 'dragon', secondary_type: 'flying', baseRate: 0.24, bst: 600, weight: 210.0, height: 2.2 },
      { id: 445, name: 'garchomp', display_name: 'Garchomp', primary_type: 'dragon', secondary_type: 'ground', baseRate: 0.24, bst: 600, weight: 95.0, height: 1.9 },
      { id: 144, name: 'articuno', display_name: 'Articuno', primary_type: 'ice', secondary_type: 'flying', baseRate: 0.18, bst: 580, weight: 55.4, height: 1.7 },
      { id: 384, name: 'rayquaza', display_name: 'Rayquaza', primary_type: 'dragon', secondary_type: 'flying', baseRate: 0.16, bst: 680, weight: 206.5, height: 7.0 },
    ],
  },
];

export const EXPEDITION_BIOME_MAP = new Map(EXPEDITION_BIOMES.map((b) => [b.id, b]));

export function evaluateThrowAccuracy(ringRatio = 0.5) {
  const r = Math.max(0.15, Math.min(1.0, Number(ringRatio) || 0.5));
  if (r <= 0.38) {
    return { tier: 'excellent', label: 'EXCELLENT THROW!', multiplier: 1.6, bonusXp: 100 };
  }
  if (r <= 0.64) {
    return { tier: 'great', label: 'GREAT THROW!', multiplier: 1.3, bonusXp: 50 };
  }
  if (r <= 0.88) {
    return { tier: 'nice', label: 'NICE THROW!', multiplier: 1.15, bonusXp: 25 };
  }
  return { tier: 'hit', label: 'SOLID HIT', multiplier: 1.0, bonusXp: 10 };
}

export function computeCatchProbability({
  baseRate = 0.5,
  ballId = 'poke-ball',
  activeBerryId = null,
  throwMultiplier = 1.0,
}) {
  const ball = CATCH_BALLS.find((b) => b.id === ballId) || CATCH_BALLS[0];
  const berry = CATCH_BERRIES.find((b) => b.id === activeBerryId) || null;
  const raw =
    Number(baseRate || 0.4) *
    ball.multiplier *
    (berry ? berry.catchMultiplier : 1.0) *
    Number(throwMultiplier || 1.0);
  return Math.max(0.12, Math.min(0.97, Number(raw.toFixed(3))));
}

export function getDifficultyMeta(catchChance) {
  const pct = Math.round(catchChance * 100);
  if (pct >= 62) {
    return { label: 'EASY', pct, colorClass: 'text-emerald-300', ringHex: '#4ADE80' };
  }
  if (pct >= 36) {
    return { label: 'MEDIUM', pct, colorClass: 'text-amber-300', ringHex: '#FACC15' };
  }
  return { label: 'HARD', pct, colorClass: 'text-rose-400', ringHex: '#F87171' };
}

export function generateWildEncounter(biomeId = 'viridian-meadow', preferredPokemonId = null) {
  const biome = EXPEDITION_BIOME_MAP.get(biomeId) || EXPEDITION_BIOMES[0];
  const pool = biome.spawns;
  const chosen =
    (preferredPokemonId && pool.find((p) => p.id === preferredPokemonId)) ||
    pool[Math.floor(Math.random() * pool.length)];

  const level = Math.max(4, Math.min(52, Math.round(6 + (chosen.bst / 680) * 32 + Math.random() * 14)));
  const cp = Math.max(
    45,
    Math.round((chosen.bst * (0.48 + level * 0.068)) * (0.9 + Math.random() * 0.2))
  );
  const distance = Number((7.2 + Math.random() * 8.4).toFixed(1));
  const statuses = chosen.baseRate < 0.3 ? ['Aggressive', 'Focused'] : ['Curious', 'Calm', 'Playful'];
  const status = statuses[Math.floor(Math.random() * statuses.length)];
  const gender = Math.random() > 0.45 ? 'Male' : 'Female';

  return {
    encounterUid: `enc-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
    biomeId: biome.id,
    biomeName: biome.name,
    pokemon_id: chosen.id,
    species_id: chosen.id,
    name: chosen.name,
    display_name: chosen.display_name,
    primary_type: chosen.primary_type,
    secondary_type: chosen.secondary_type,
    baseRate: chosen.baseRate,
    bst: chosen.bst,
    cp,
    level,
    distance,
    status,
    gender,
    weight_kg: chosen.weight,
    height_m: chosen.height,
    artwork_url: artUrl(chosen.id),
  };
}

export function computeCatchRewards(encounter, throwResult, isNewSpecies = false) {
  const baseXp = 100 + Math.round((encounter?.level || 10) * 2);
  const newBonusXp = isNewSpecies ? 75 : 0;
  const throwXp = throwResult?.bonusXp || 25;
  const coins = 60 + Math.round((encounter?.bst || 300) / 10) + (isNewSpecies ? 40 : 0);
  const candy = encounter?.baseRate < 0.3 ? 5 : 3;
  return {
    totalXp: baseXp + throwXp + newBonusXp,
    throwXp,
    coins,
    candy,
    isNewSpecies,
  };
}
