/**
 * PokéCatch 2.0 — central, data-driven world configuration.
 *
 * Single source of truth for destinations, seasons, weather, time of day,
 * rarity tiers, legendary/mythical special-encounter rules and research mission
 * templates. Migration 049 seeds the SAME data into Postgres (see
 * scripts/generate-catch-world-seed.js); tests/pokecatchWorld.test.js guards drift.
 *
 * Nothing in here lists individual Pokémon: the encounter pool is derived from the
 * full Pokémon catalogue through type affinities, so new Pokémon work automatically.
 */

export const POKEMON_TYPES = [
  'normal', 'fire', 'water', 'electric', 'grass', 'ice', 'fighting', 'poison', 'ground',
  'flying', 'psychic', 'bug', 'rock', 'ghost', 'dragon', 'dark', 'steel', 'fairy',
];

export const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
export const TIME_SLOTS = ['morning', 'afternoon', 'evening', 'night'];
export const WEATHERS = [
  'sunny', 'rain', 'thunderstorm', 'snow', 'fog', 'windy', 'aurora', 'sandstorm', 'ashfall',
];

/** World clock: every client AND the server derive state from UTC epoch only. */
export const WORLD_CLOCK = {
  /** One in-game season lasts this many real hours (cycle = 4 x this). */
  seasonLengthHours: 72,
  /** One in-game day (4 time slots) lasts this many real minutes. */
  dayLengthMinutes: 96,
  /** Weather re-rolls every N real minutes, per destination. */
  weatherWindowMinutes: 30,
  /** Reference epoch (UTC ms) — Monday 2024-01-01T00:00:00Z. */
  epochMs: Date.UTC(2024, 0, 1, 0, 0, 0),
};

export const SEASON_META = {
  spring: { label: 'Spring', icon: '🌸', accent: '#f9a8d4', blurb: 'Blossoms bloom — Grass, Bug and Fairy Pokémon roam.' },
  summer: { label: 'Summer', icon: '☀️', accent: '#fbbf24', blurb: 'Scorching heat — Fire and Water Pokémon thrive.' },
  autumn: { label: 'Autumn', icon: '🍂', accent: '#fb923c', blurb: 'Falling leaves — Bug, Ghost and Dark Pokémon stir.' },
  winter: { label: 'Winter', icon: '❄️', accent: '#7dd3fc', blurb: 'Deep frost — Ice and cold-climate Pokémon appear.' },
};

export const TIME_META = {
  morning: { label: 'Morning', icon: '🌅', blurb: 'Grass, Bug and Flying Pokémon are awake.' },
  afternoon: { label: 'Afternoon', icon: '🌞', blurb: 'Daytime Pokémon are at their most active.' },
  evening: { label: 'Evening', icon: '🌇', blurb: 'Psychic and Fairy Pokémon drift into view.' },
  night: { label: 'Night', icon: '🌙', blurb: 'Ghost, Dark and nocturnal Pokémon prowl.' },
};

export const WEATHER_META = {
  sunny: { label: 'Sunny', icon: '☀️', blurb: 'Fire and Grass Pokémon bask in the light.' },
  rain: { label: 'Rain', icon: '🌧️', blurb: 'Water and Electric Pokémon splash around.' },
  thunderstorm: { label: 'Thunderstorm', icon: '⛈️', blurb: 'Electric Pokémon surge — and legends may answer the storm.' },
  snow: { label: 'Snow', icon: '🌨️', blurb: 'Ice Pokémon wander through the drifts.' },
  fog: { label: 'Fog', icon: '🌫️', blurb: 'Ghost, Psychic and Fairy Pokémon slip through the mist.' },
  windy: { label: 'Windy', icon: '💨', blurb: 'Flying and Dragon Pokémon ride the gusts.' },
  aurora: { label: 'Aurora', icon: '🌌', blurb: 'Rare Ice, Psychic and Fairy Pokémon gather under the lights.' },
  sandstorm: { label: 'Sandstorm', icon: '🏜️', blurb: 'Ground, Rock and Steel Pokémon surface.' },
  ashfall: { label: 'Ashfall', icon: '🌋', blurb: 'Fire, Rock and Dragon Pokémon stir in the ash.' },
};

/**
 * Per-type multipliers. Missing type = 1. For dual types the BEST multiplier of the
 * two types is used (so a Water/Flying Pokémon benefits from either rain or wind).
 */
export const SEASON_MODIFIERS = {
  spring: { grass: 1.6, bug: 1.5, fairy: 1.5, flying: 1.2, fire: 0.9, ice: 0.6 },
  summer: { fire: 1.6, water: 1.5, ground: 1.2, bug: 1.1, ice: 0.5 },
  autumn: { ghost: 1.5, bug: 1.4, dark: 1.3, grass: 1.2, rock: 1.1, fairy: 0.9 },
  winter: { ice: 1.9, steel: 1.1, ghost: 1.1, water: 0.85, fire: 0.8, grass: 0.6, bug: 0.5 },
};

export const TIME_MODIFIERS = {
  morning: { bug: 1.4, flying: 1.4, grass: 1.3, normal: 1.1, ghost: 0.6, dark: 0.6 },
  afternoon: { fighting: 1.3, normal: 1.2, electric: 1.2, fire: 1.2, ground: 1.1, ghost: 0.5, dark: 0.6 },
  evening: { psychic: 1.5, fairy: 1.5, dragon: 1.2, fire: 1.1, flying: 1.1, ghost: 1.1 },
  night: { ghost: 2.2, dark: 2.2, psychic: 1.3, poison: 1.3, fairy: 1.2, grass: 0.8, flying: 0.7, fighting: 0.7, bug: 0.6 },
};

export const WEATHER_MODIFIERS = {
  sunny: { fire: 1.5, grass: 1.4, bug: 1.2, flying: 1.1, ground: 1.1, water: 0.9, ghost: 0.7, ice: 0.6 },
  rain: { water: 2.0, electric: 1.5, grass: 1.3, bug: 0.9, ground: 0.8, fire: 0.5 },
  thunderstorm: { electric: 2.8, water: 1.4, steel: 1.3, flying: 0.7, fire: 0.4 },
  snow: { ice: 2.8, water: 0.8, flying: 0.8, grass: 0.6, bug: 0.5, fire: 0.4 },
  fog: { ghost: 2.5, psychic: 1.4, dark: 1.4, fairy: 1.5, fire: 0.8, flying: 0.6 },
  windy: { flying: 2.2, dragon: 1.3, electric: 1.2, rock: 1.1, ground: 1.1, bug: 0.8 },
  aurora: { ice: 2.2, fairy: 2.0, psychic: 1.8, dragon: 1.3 },
  sandstorm: { ground: 2.5, rock: 2.0, steel: 1.6, flying: 0.6, water: 0.6, grass: 0.5 },
  ashfall: { fire: 2.2, rock: 1.6, dark: 1.5, dragon: 1.5, ground: 1.2, grass: 0.5, ice: 0.3 },
};

/** Season-driven multiplier applied to weather base weights. */
export const SEASON_WEATHER_SHIFT = {
  spring: { rain: 1.5, sunny: 1.1, fog: 1.1 },
  summer: { sunny: 1.5, thunderstorm: 1.6, snow: 0.1, aurora: 0.2 },
  autumn: { fog: 1.6, windy: 1.5, rain: 1.2 },
  winter: { snow: 3.0, aurora: 1.8, rain: 0.5, sunny: 0.6, thunderstorm: 0.3 },
};

export const RARITY_TIERS = ['common', 'uncommon', 'rare', 'very_rare', 'epic', 'legendary', 'mythical'];

export const RARITY_META = {
  common: { label: 'Common', short: 'COMMON', color: '#4ADE80', rank: 0, tierWeight: 50, baseCatchRate: 0.64, coinBonus: 0, xpBonus: 0, isRare: false },
  uncommon: { label: 'Uncommon', short: 'UNCOMMON', color: '#2DD4BF', rank: 1, tierWeight: 26, baseCatchRate: 0.52, coinBonus: 10, xpBonus: 5, isRare: false },
  rare: { label: 'Rare', short: 'RARE', color: '#38BDF8', rank: 2, tierWeight: 14, baseCatchRate: 0.42, coinBonus: 30, xpBonus: 15, isRare: true },
  very_rare: { label: 'Very Rare', short: 'VERY RARE', color: '#818CF8', rank: 3, tierWeight: 6.5, baseCatchRate: 0.32, coinBonus: 60, xpBonus: 30, isRare: true },
  epic: { label: 'Epic', short: 'EPIC', color: '#C084FC', rank: 4, tierWeight: 2.6, baseCatchRate: 0.24, coinBonus: 120, xpBonus: 60, isRare: true },
  legendary: { label: 'Legendary', short: 'LEGENDARY', color: '#FACC15', rank: 5, tierWeight: 0.7, baseCatchRate: 0.12, coinBonus: 300, xpBonus: 150, isRare: true },
  mythical: { label: 'Mythical', short: 'MYTHICAL', color: '#F472B6', rank: 6, tierWeight: 0.2, baseCatchRate: 0.08, coinBonus: 400, xpBonus: 200, isRare: true },
};

/** BST thresholds for classifying non-legendary species. */
export const RARITY_BST_THRESHOLDS = { uncommon: 330, rare: 430, very_rare: 500, epic: 580 };

/** Minimum exploration level required before a tier can appear at all. */
export const RARITY_MIN_EXPLORATION_LEVEL = { legendary: 2, mythical: 4 };

/** After a legendary/mythical encounter is issued, none can appear again for this long. */
export const LEGENDARY_COOLDOWN_MINUTES = 60;

/** Forms that never roll as wild encounters (battle-only / event forms). */
export const EXCLUDED_FORM_PATTERN = /(mega|gigantamax|gmax|primal|eternamax|totem|ultra-burst|battle-bond)/i;
/** Alternate (non-standard) forms are eligible but rarer so base species dominate. */
export const ALTERNATE_FORM_WEIGHT = 0.45;

export const DESTINATIONS = [
  {
    id: 'gen-1',
    genNumber: 1,
    region: 'Kanto',
    minDex: 1,
    maxDex: 151,
    totalSpecies: 151,
    name: 'Generation 1 — Kanto',
    shortLabel: 'Gen 1 · Kanto',
    dexRangeLabel: '#0001–#0151',
    tagline: 'Original 151 icons & Viridian trails',
    description: 'Begin your journey across Kanto (#0001–#0151) from Bulbasaur to Mew.',
    accent: '#ef4444',
    gradient: ['#7f1d1d', '#991b1b', '#0f172a'],
    backdropImage: '/images/card-pokemon-catch.jpg',
    emoji: '🔴',
    typeAffinity: { grass: 2, fire: 2, water: 2, electric: 2, normal: 2, poison: 2, psychic: 2, bug: 2, flying: 2, rock: 2, ground: 2, fighting: 2, ghost: 2, ice: 2, dragon: 2, fairy: 2, steel: 2, dark: 2 },
    weatherWeights: { sunny: 4, rain: 3, fog: 2, windy: 2, thunderstorm: 1 },
    discoveries: 'All 151 Kanto species (#0001–#0151)',
  },
  {
    id: 'gen-2',
    genNumber: 2,
    region: 'Johto',
    minDex: 152,
    maxDex: 251,
    totalSpecies: 100,
    name: 'Generation 2 — Johto',
    shortLabel: 'Gen 2 · Johto',
    dexRangeLabel: '#0152–#0251',
    tagline: 'Bell Tower legends & silver skies',
    description: 'Explore ancient Johto (#0152–#0251) featuring Lugia, Ho-Oh, Tyranitar, and Celebi.',
    accent: '#f59e0b',
    gradient: ['#78350f', '#92400e', '#0f172a'],
    backdropImage: '/images/habitats/ancient-ruins.jpg',
    emoji: '🟡',
    typeAffinity: { grass: 2, fire: 2, water: 2, electric: 2, normal: 2, poison: 2, psychic: 2, bug: 2, flying: 2, rock: 2, ground: 2, fighting: 2, ghost: 2, ice: 2, dragon: 2, fairy: 2, steel: 2, dark: 2 },
    weatherWeights: { sunny: 3, rain: 3, fog: 3, windy: 2, aurora: 1 },
    discoveries: 'All 100 Johto species (#0152–#0251)',
  },
  {
    id: 'gen-3',
    genNumber: 3,
    region: 'Hoenn',
    minDex: 252,
    maxDex: 386,
    totalSpecies: 135,
    name: 'Generation 3 — Hoenn',
    shortLabel: 'Gen 3 · Hoenn',
    dexRangeLabel: '#0252–#0386',
    tagline: 'Tropical seas, craters & sky pillars',
    description: 'Venture across Hoenn (#0252–#0386) from Treecko and Metagross to Rayquaza and Deoxys.',
    accent: '#10b981',
    gradient: ['#064e3b', '#065f46', '#0f172a'],
    backdropImage: '/images/catch/zone-cerulean-coast.jpg',
    emoji: '🟢',
    typeAffinity: { grass: 2, fire: 2, water: 2, electric: 2, normal: 2, poison: 2, psychic: 2, bug: 2, flying: 2, rock: 2, ground: 2, fighting: 2, ghost: 2, ice: 2, dragon: 2, fairy: 2, steel: 2, dark: 2 },
    weatherWeights: { sunny: 4, rain: 4, windy: 2, thunderstorm: 2, sandstorm: 1 },
    discoveries: 'All 135 Hoenn species (#0252–#0386)',
  },
  {
    id: 'gen-4',
    genNumber: 4,
    region: 'Sinnoh',
    minDex: 387,
    maxDex: 493,
    totalSpecies: 107,
    name: 'Generation 4 — Sinnoh',
    shortLabel: 'Gen 4 · Sinnoh',
    dexRangeLabel: '#0387–#0493',
    tagline: 'Mt. Coronet myths & distortion rifts',
    description: 'Ascend Sinnoh (#0387–#0493) home to Lucario, Garchomp, Dialga, Palkia, and Arceus.',
    accent: '#38bdf8',
    gradient: ['#0c4a6e', '#1e3a8a', '#0f172a'],
    backdropImage: '/images/catch/zone-frostpeak-cavern.jpg',
    emoji: '💎',
    typeAffinity: { grass: 2, fire: 2, water: 2, electric: 2, normal: 2, poison: 2, psychic: 2, bug: 2, flying: 2, rock: 2, ground: 2, fighting: 2, ghost: 2, ice: 2, dragon: 2, fairy: 2, steel: 2, dark: 2 },
    weatherWeights: { snow: 3, fog: 3, sunny: 3, aurora: 2, windy: 2 },
    discoveries: 'All 107 Sinnoh species (#0387–#0493)',
  },
  {
    id: 'gen-5',
    genNumber: 5,
    region: 'Unova',
    minDex: 494,
    maxDex: 649,
    totalSpecies: 156,
    name: 'Generation 5 — Unova',
    shortLabel: 'Gen 5 · Unova',
    dexRangeLabel: '#0494–#0649',
    tagline: 'Bustling skyline & dragon sanctuaries',
    description: 'Discover the largest regional roster in Unova (#0494–#0649) from Victini to Genesect.',
    accent: '#94a3b8',
    gradient: ['#1e293b', '#334155', '#0f172a'],
    backdropImage: '/images/habitats/neon-city.png',
    emoji: '⚡',
    typeAffinity: { grass: 2, fire: 2, water: 2, electric: 2, normal: 2, poison: 2, psychic: 2, bug: 2, flying: 2, rock: 2, ground: 2, fighting: 2, ghost: 2, ice: 2, dragon: 2, fairy: 2, steel: 2, dark: 2 },
    weatherWeights: { sunny: 3, rain: 3, thunderstorm: 3, sandstorm: 2, snow: 2 },
    discoveries: 'All 156 Unova species (#0494–#0649)',
  },
  {
    id: 'gen-6',
    genNumber: 6,
    region: 'Kalos',
    minDex: 650,
    maxDex: 721,
    totalSpecies: 72,
    name: 'Generation 6 — Kalos',
    shortLabel: 'Gen 6 · Kalos',
    dexRangeLabel: '#0650–#0721',
    tagline: 'Starlit boulevards & Fairy sanctuaries',
    description: 'Roam Kalos (#0650–#0721) alongside Greninja, Aegislash, Xerneas, Yveltal, and Hoopa.',
    accent: '#ec4899',
    gradient: ['#831843', '#4c1d95', '#0f172a'],
    backdropImage: '/images/habitats/crystal-cave.png',
    emoji: '🌸',
    typeAffinity: { grass: 2, fire: 2, water: 2, electric: 2, normal: 2, poison: 2, psychic: 2, bug: 2, flying: 2, rock: 2, ground: 2, fighting: 2, ghost: 2, ice: 2, dragon: 2, fairy: 2, steel: 2, dark: 2 },
    weatherWeights: { sunny: 4, fog: 3, rain: 2, aurora: 2, windy: 2 },
    discoveries: 'All 72 Kalos species (#0650–#0721)',
  },
  {
    id: 'gen-7',
    genNumber: 7,
    region: 'Alola',
    minDex: 722,
    maxDex: 809,
    totalSpecies: 88,
    name: 'Generation 7 — Alola',
    shortLabel: 'Gen 7 · Alola',
    dexRangeLabel: '#0722–#0809',
    tagline: 'Island trials, sun altars & ultra rifts',
    description: 'Explore sunlit Alola (#0722–#0809) with Mimikyu, Solgaleo, Lunala, and Ultra Beasts.',
    accent: '#fb923c',
    gradient: ['#9a3412', '#c2410c', '#0f172a'],
    backdropImage: '/images/catch/zone-mount-ember.jpg',
    emoji: '🌺',
    typeAffinity: { grass: 2, fire: 2, water: 2, electric: 2, normal: 2, poison: 2, psychic: 2, bug: 2, flying: 2, rock: 2, ground: 2, fighting: 2, ghost: 2, ice: 2, dragon: 2, fairy: 2, steel: 2, dark: 2 },
    weatherWeights: { sunny: 5, rain: 3, thunderstorm: 2, windy: 2, ashfall: 1 },
    discoveries: 'All 88 Alola species (#0722–#0809)',
  },
  {
    id: 'gen-8',
    genNumber: 8,
    region: 'Galar & Hisui',
    minDex: 810,
    maxDex: 905,
    totalSpecies: 96,
    name: 'Generation 8 — Galar & Hisui',
    shortLabel: 'Gen 8 · Galar & Hisui',
    dexRangeLabel: '#0810–#0905',
    tagline: 'Wild Area stadiums & ancient Hisui peaks',
    description: 'Track Galar & Hisui species (#0810–#0905) including Dragapult, Zacian, Eternatus, and Enamorus.',
    accent: '#a855f7',
    gradient: ['#581c87', '#312e81', '#0f172a'],
    backdropImage: '/images/habitats/misty-mountains.jpg',
    emoji: '⚔️',
    typeAffinity: { grass: 2, fire: 2, water: 2, electric: 2, normal: 2, poison: 2, psychic: 2, bug: 2, flying: 2, rock: 2, ground: 2, fighting: 2, ghost: 2, ice: 2, dragon: 2, fairy: 2, steel: 2, dark: 2 },
    weatherWeights: { fog: 3, rain: 3, snow: 2, windy: 3, sunny: 2, thunderstorm: 2 },
    discoveries: 'All 96 Galar & Hisui species (#0810–#0905)',
  },
  {
    id: 'gen-9',
    genNumber: 9,
    region: 'Paldea',
    minDex: 906,
    maxDex: 1025,
    totalSpecies: 120,
    name: 'Generation 9 — Paldea',
    shortLabel: 'Gen 9 · Paldea',
    dexRangeLabel: '#0906–#1025',
    tagline: 'Open-world horizons & Area Zero paradoxes',
    description: 'Hunt Paldea & Kitakami Pokémon (#0906–#1025) from Sprigatito to Koraidon, Miraidon, and Pecharunt.',
    accent: '#22d3ee',
    gradient: ['#155e75', '#4c1d95', '#0f172a'],
    backdropImage: '/images/habitats/mystic-lake.jpg',
    emoji: '✨',
    typeAffinity: { grass: 2, fire: 2, water: 2, electric: 2, normal: 2, poison: 2, psychic: 2, bug: 2, flying: 2, rock: 2, ground: 2, fighting: 2, ghost: 2, ice: 2, dragon: 2, fairy: 2, steel: 2, dark: 2 },
    weatherWeights: { sunny: 4, windy: 3, rain: 2, aurora: 2, sandstorm: 1 },
    discoveries: 'All 120 Paldea species (#0906–#1025)',
  },
];

export const DESTINATION_MAP = new Map(DESTINATIONS.map((d) => [d.id, d]));
export const DESTINATION_IDS = DESTINATIONS.map((d) => d.id);
export const DEFAULT_DESTINATION_ID = 'gen-1';

/**
 * Legendary / Mythical special-encounter rules across all 9 Generations.
 * Ensures every Generation's Legendaries & Mythicals remain discoverable for 100% completion.
 */
export const MAX_RULE_BOOST = 3;
export const SPECIAL_RULES = [
  { id: 'gen-legend-roam', types: null, destinations: null, weathers: null, seasons: null, times: null, boost: 1.5, label: 'A Legendary presence resonates in this region!' },
  { id: 'storm-legends', types: ['electric', 'water', 'flying'], destinations: null, weathers: ['thunderstorm', 'rain', 'windy'], seasons: null, times: null, boost: 2.4, label: 'A legend answers the storm!' },
  { id: 'aurora-legends', types: ['ice', 'psychic', 'fairy', 'dragon'], destinations: null, weathers: ['aurora', 'fog', 'snow'], seasons: null, times: null, boost: 2.8, label: 'The aurora calls a mystic guardian!' },
  { id: 'flame-legends', types: ['fire', 'rock', 'ground', 'steel'], destinations: null, weathers: ['sunny', 'ashfall', 'sandstorm'], seasons: null, times: null, boost: 2.2, label: 'An ancient titan awakens!' },
  { id: 'mythical-sanctum', types: null, destinations: null, weathers: null, seasons: null, times: null, boost: 1.6, label: 'A Mythical presence drifts nearby!', mythicalOnly: true },
];

/** Research mission templates (rotated deterministically per UTC day / ISO week). */
export const MISSION_TEMPLATES = [
  { key: 'discover_water', period: 'daily', event: 'seen', title: 'Water Surveyor', desc: 'Discover 5 different Water Pokémon', filter: { type: 'water' }, distinct: 'species', target: 5, coins: 120, xp: 80 },
  { key: 'discover_grass', period: 'daily', event: 'seen', title: 'Botanist', desc: 'Discover 5 different Grass Pokémon', filter: { type: 'grass' }, distinct: 'species', target: 5, coins: 120, xp: 80 },
  { key: 'catch_kanto', period: 'daily', event: 'caught', title: 'Kanto Ranger', desc: 'Catch 3 Pokémon in Generation 1 — Kanto', filter: { destination: 'gen-1' }, distinct: null, target: 3, coins: 150, xp: 100 },
  { key: 'night_discovery', period: 'daily', event: 'seen', title: 'Night Owl', desc: 'Discover a Pokémon at night', filter: { time: 'night' }, distinct: 'species', target: 1, coins: 100, xp: 70 },
  { key: 'rainy_discovery', period: 'daily', event: 'seen', title: 'Storm Chaser', desc: 'Find a Pokémon during rainy weather', filter: { weather: 'rain' }, distinct: 'species', target: 1, coins: 100, xp: 70 },
  { key: 'catch_any', period: 'daily', event: 'caught', title: 'Gotta Catch Some', desc: 'Catch 4 Pokémon in any generation', filter: {}, distinct: null, target: 4, coins: 130, xp: 90 },
  { key: 'discover_fire', period: 'daily', event: 'seen', title: 'Flame Seeker', desc: 'Discover 4 different Fire Pokémon', filter: { type: 'fire' }, distinct: 'species', target: 4, coins: 120, xp: 80 },
  { key: 'visit_three', period: 'weekly', event: 'visit', title: 'Globetrotter', desc: 'Explore 3 different generations', filter: {}, distinct: 'destination', target: 3, coins: 350, xp: 240 },
  { key: 'rare_discovery', period: 'weekly', event: 'seen', title: 'Rare Finder', desc: 'Discover a rare (or better) Pokémon', filter: { minRarityRank: 2 }, distinct: 'species', target: 1, coins: 400, xp: 260 },
  { key: 'weekly_catch', period: 'weekly', event: 'caught', title: 'Collector', desc: 'Catch 15 Pokémon', filter: {}, distinct: null, target: 15, coins: 450, xp: 300 },
  { key: 'visit_six', period: 'weekly', event: 'visit', title: 'Cartographer', desc: 'Explore 6 different generations', filter: {}, distinct: 'destination', target: 6, coins: 600, xp: 400 },
  { key: 'discover_new_20', period: 'weekly', event: 'seen', title: 'Field Researcher', desc: 'Discover 20 different Pokémon', filter: {}, distinct: 'species', target: 20, coins: 500, xp: 350 },
];

export const MISSIONS_PER_PERIOD = { daily: 3, weekly: 2 };

export const MILESTONES = [
  { key: 'discover_10', stat: 'discovered', target: 10, title: 'Novice Explorer', coins: 150, xp: 100 },
  { key: 'discover_25', stat: 'discovered', target: 25, title: 'Field Guide', coins: 300, xp: 200 },
  { key: 'discover_50', stat: 'discovered', target: 50, title: 'Seasoned Naturalist', coins: 600, xp: 400 },
  { key: 'discover_100', stat: 'discovered', target: 100, title: 'Pokédex Pioneer', coins: 1200, xp: 800 },
  { key: 'discover_250', stat: 'discovered', target: 250, title: 'Master Cataloguer', coins: 2500, xp: 1500 },
  { key: 'caught_10', stat: 'caught', target: 10, title: 'Apprentice Catcher', coins: 200, xp: 120 },
  { key: 'caught_50', stat: 'caught', target: 50, title: 'Expert Catcher', coins: 800, xp: 500 },
  { key: 'dest_3', stat: 'destinations', target: 3, title: 'Wayfarer', coins: 200, xp: 120 },
  { key: 'dest_9', stat: 'destinations', target: 9, title: 'World Traveller', coins: 1000, xp: 600 },
  { key: 'rare_1', stat: 'rare', target: 1, title: 'Lucky Find', coins: 250, xp: 150 },
  { key: 'rare_10', stat: 'rare', target: 10, title: 'Rarity Hunter', coins: 900, xp: 550 },
];

/** Exploration level = 1 + floor(discovered / 10). Gates legendary/mythical tiers. */
export function explorationLevelFromDiscovered(discoveredCount = 0) {
  return 1 + Math.floor(Math.max(0, Number(discoveredCount) || 0) / 10);
}

/** Exploration XP / coin awards (granted server-side, mirrored locally in fallback mode). */
export const EXPLORATION_REWARDS = {
  visitDaily: { xp: 10, coins: 0 },
  newDiscovery: { xp: 15, coins: 10 },
  rareDiscoveryXp: 25,
  newCatch: { xp: 25, coins: 25 },
  conditionBonus: { xp: 10, coins: 5 },
  maxCoinsPerCatch: 800,
};

export const ENCOUNTER_TTL_SECONDS = 20 * 60;
export const CAPTURE_THROW_MULTIPLIERS = { excellent: 1.6, great: 1.3, nice: 1.15, hit: 1.0 };
export const CAPTURE_BALL_MULTIPLIERS = {
  'poke-ball': 1.0,
  'premier-ball': 1.25,
  'great-ball': 1.5,
  'dusk-ball': 1.8,
  'ultra-ball': 2.0,
  'quick-ball': 2.4,
  'master-ball': 999,
};
export const CAPTURE_BERRY_MULTIPLIERS = {
  'razz-berry': 1.35,
  'nanab-berry': 1.1,
  'pinap-berry': 1.05,
  'silver-pinap-berry': 1.5,
  'golden-razz-berry': 1.85,
};
export const CAPTURE_CHANCE_MIN = 0.06;
export const CAPTURE_CHANCE_MAX = 0.97;
