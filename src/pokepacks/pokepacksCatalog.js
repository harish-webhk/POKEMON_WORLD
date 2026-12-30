/**
 * Configurable PokéPacks Trading Card System — Custom Pokémon Legends Edition.
 * Clearly marked as custom Pokémon Legends trading cards (not licensed official TCG releases).
 */
import {
  formatPokemonDisplayName,
  isPlaceholderPokemonName,
} from '../quiz/pokequizEngine.js';
import {
  LEGENDARY_DEX_IDS,
  MYTHICAL_DEX_IDS,
  NATIONAL_DEX_MAX,
  PSEUDO_LEGENDARY_DEX_IDS,
  STARTER_LINE_DEX_IDS,
  computeDiscoveryWeight,
  getGenerationForDexId,
  pickWeightedItem,
} from '../data/nationalDex1025.js';

const RECENT_PULLED_KEY = 'pda_pokepacks_recent_pulled_ids_v1';
export const POKEPACKS_COOLDOWN_WINDOW = 30;
export const POKEPACKS_COOLDOWN_FACTOR = 0.15;
export const POKEPACKS_UNDISCOVERED_BOOST = 1.6;
const RECENT_PULLED_LIMIT = 80;
let recentPulledMemory = [];

const TYPE_WEAKNESS_MAP = {
  fire: 'water',
  water: 'electric',
  grass: 'fire',
  electric: 'ground',
  psychic: 'dark',
  ghost: 'dark',
  dragon: 'fairy',
  dark: 'fighting',
  fighting: 'psychic',
  steel: 'fire',
  ground: 'grass',
  rock: 'water',
  ice: 'fire',
  bug: 'fire',
  poison: 'psychic',
  flying: 'electric',
  fairy: 'steel',
  normal: 'fighting',
};

const TYPE_RESISTANCE_MAP = {
  fire: 'grass',
  water: 'fire',
  grass: 'water',
  electric: 'steel',
  psychic: 'fighting',
  ghost: 'fighting',
  dark: 'psychic',
  steel: 'grass',
  fighting: 'dark',
  bug: 'grass',
  fairy: 'dark',
  flying: 'fighting',
};

const TYPE_MOVE_TEMPLATES = {
  fire: ['Blazing Burst', 'Solar Flare'],
  water: ['Hydro Pulse', 'Tidal Surge'],
  grass: ['Razor Bloom', 'Frenzy Whip'],
  electric: ['Volt Strike', 'Thunder Surge'],
  psychic: ['Psywave Nova', 'Astral Lance'],
  ghost: ['Shadow Claw', 'Phantom Surge'],
  dragon: ['Draco Pulse', 'Sky Ascent'],
  dark: ['Night Slash', 'Eclipse Fang'],
  fighting: ['Aura Strike', 'Meteor Smash'],
  steel: ['Flash Cannon', 'Iron Tempest'],
  ground: ['Earth Tremor', 'Sand Vortex'],
  rock: ['Stone Edge', 'Crystal Crusher'],
  ice: ['Frost Nova', 'Glacier Lance'],
  bug: ['X-Scissor', 'Swarm Rush'],
  poison: ['Venom Fang', 'Sludge Burst'],
  flying: ['Aero Slash', 'Hurricane Dive'],
  fairy: ['Moonblast', 'Starlight Gleam'],
  normal: ['Hyper Fang', 'Giga Impact'],
};

const BASE_RARITY_VALUE = {
  common: 35,
  uncommon: 95,
  rare: 260,
  holo_rare: 680,
  promo: 1350,
  shiny_vault: 2450,
  secret_rare: 3600,
};

export const POKEPACK_RARITIES = {
  common: {
    id: 'common',
    label: 'Common',
    rank: 1,
    foil: 'none',
    badgeClass: 'bg-slate-800/90 text-slate-300 border-slate-600/60',
    borderClass: 'border-slate-500/60',
    glowColor: 'rgba(148, 163, 184, 0.25)',
    starCount: 1,
  },
  uncommon: {
    id: 'uncommon',
    label: 'Uncommon',
    rank: 2,
    foil: 'subtle',
    badgeClass: 'bg-emerald-950/90 text-emerald-300 border-emerald-500/50',
    borderClass: 'border-emerald-400/65',
    glowColor: 'rgba(52, 211, 153, 0.35)',
    starCount: 2,
  },
  rare: {
    id: 'rare',
    label: 'Rare',
    rank: 3,
    foil: 'shimmer',
    badgeClass: 'bg-sky-950/90 text-sky-300 border-sky-400/55',
    borderClass: 'border-sky-400/75',
    glowColor: 'rgba(56, 189, 248, 0.45)',
    starCount: 3,
  },
  holo_rare: {
    id: 'holo_rare',
    label: 'Holo Rare',
    rank: 4,
    foil: 'holo',
    badgeClass: 'bg-indigo-950/90 text-cyan-200 border-cyan-400/60',
    borderClass: 'border-cyan-400/80',
    glowColor: 'rgba(34, 211, 238, 0.55)',
    starCount: 4,
  },
  promo: {
    id: 'promo',
    label: 'Special Promo',
    rank: 5,
    foil: 'promo',
    badgeClass: 'bg-fuchsia-950/90 text-fuchsia-200 border-fuchsia-400/65',
    borderClass: 'border-fuchsia-400/85',
    glowColor: 'rgba(232, 121, 249, 0.65)',
    starCount: 5,
  },
  shiny_vault: {
    id: 'shiny_vault',
    label: 'Shiny Vault',
    rank: 6,
    foil: 'shiny',
    badgeClass: 'bg-purple-950/95 text-amber-200 border-purple-400/75',
    borderClass: 'border-purple-400/90',
    glowColor: 'rgba(192, 132, 252, 0.72)',
    starCount: 6,
  },
  secret_rare: {
    id: 'secret_rare',
    label: 'Secret Rare',
    rank: 7,
    foil: 'secret',
    badgeClass: 'bg-amber-950/95 text-amber-200 border-amber-400/85',
    borderClass: 'border-amber-400',
    glowColor: 'rgba(251, 191, 36, 0.85)',
    starCount: 7,
  },
};

export const BOOSTER_PACKS = [
  {
    slug: 'kanto-classics',
    name: 'Kanto Classics',
    tagline: 'Original icons & classic holos',
    description:
      'Hunt timeless Kanto favorites including Holographic Charizard EX, Blastoise, Venusaur, Gengar, and Dragonite.',
    price_coins: 100,
    cards_per_pack: 5,
    badge_label: null,
    accent_theme: 'amber',
    coverPokemonId: 6,
    coverSecondaryId: 9,
    foilGradient: 'from-orange-600 via-amber-500 to-sky-600',
    borderAccent: 'border-amber-400/70',
    rarity_weights: {
      common: 42,
      uncommon: 28,
      rare: 16,
      holo_rare: 9.5,
      secret_rare: 2.5,
      shiny_vault: 1.2,
      promo: 0.8,
    },
  },
  {
    slug: 'legendary-clash',
    name: 'Legendary Clash',
    tagline: 'Mythic titans & secret gold rares',
    description:
      'Packed with apex Legendaries like Rayquaza, Mewtwo, Lugia, Giratina, Arceus VSTAR, and Secret Rare Shiny Charizard.',
    price_coins: 200,
    cards_per_pack: 5,
    badge_label: 'POPULAR',
    accent_theme: 'cyan',
    coverPokemonId: 384,
    coverSecondaryId: 150,
    foilGradient: 'from-cyan-500 via-emerald-500 to-amber-500',
    borderAccent: 'border-cyan-400/80',
    rarity_weights: {
      common: 30,
      uncommon: 25,
      rare: 19,
      holo_rare: 15,
      secret_rare: 6.5,
      shiny_vault: 3.0,
      promo: 1.5,
    },
  },
  {
    slug: 'shiny-vault',
    name: 'Shiny Vault',
    tagline: 'Elevated Shiny Vault & Secret odds',
    description:
      'High-stakes premium vault pack featuring boosted Shiny Vault Umbreon, Shiny Mewtwo, Shiny Greninja, and Shiny Mega Rayquaza.',
    price_coins: 500,
    cards_per_pack: 5,
    badge_label: 'HIGH ODDS',
    accent_theme: 'purple',
    coverPokemonId: 150,
    coverSecondaryId: 197,
    foilGradient: 'from-purple-600 via-fuchsia-500 to-amber-400',
    borderAccent: 'border-purple-400/80',
    rarity_weights: {
      common: 14,
      uncommon: 18,
      rare: 20,
      holo_rare: 22,
      secret_rare: 11,
      shiny_vault: 12.5,
      promo: 2.5,
    },
  },
];

export const POKEPACK_CARDS = [
  // KANTO CLASSICS
  { id: 'kc-001', set_slug: 'kanto-classics', pokemon_id: 1, name: 'Bulbasaur', card_number: '#001/150', set_name: 'Kanto Classics', rarity: 'common', is_holo: false, is_shiny: false, hp: 70, card_type: 'grass', ability_json: null, attacks_json: [{ name: 'Vine Lash', damage: '20', cost: ['grass'] }, { name: 'Razor Leaf', damage: '40', cost: ['grass', 'normal'] }], weakness: 'fire', resistance: null, retreat_cost: 1, market_value: 35 },
  { id: 'kc-004', set_slug: 'kanto-classics', pokemon_id: 4, name: 'Charmander', card_number: '#004/150', set_name: 'Kanto Classics', rarity: 'common', is_holo: false, is_shiny: false, hp: 70, card_type: 'fire', ability_json: null, attacks_json: [{ name: 'Ember Spark', damage: '20', cost: ['fire'] }, { name: 'Flame Tail', damage: '40', cost: ['fire', 'normal'] }], weakness: 'water', resistance: null, retreat_cost: 1, market_value: 45 },
  { id: 'kc-007', set_slug: 'kanto-classics', pokemon_id: 7, name: 'Squirtle', card_number: '#007/150', set_name: 'Kanto Classics', rarity: 'common', is_holo: false, is_shiny: false, hp: 70, card_type: 'water', ability_json: null, attacks_json: [{ name: 'Bubble Jet', damage: '20', cost: ['water'] }, { name: 'Water Pulse', damage: '40', cost: ['water', 'normal'] }], weakness: 'electric', resistance: null, retreat_cost: 1, market_value: 40 },
  { id: 'kc-025', set_slug: 'kanto-classics', pokemon_id: 25, name: 'Pikachu', card_number: '#025/150', set_name: 'Kanto Classics', rarity: 'uncommon', is_holo: false, is_shiny: false, hp: 70, card_type: 'electric', ability_json: { name: 'Static Charge', text: 'Attach 1 Electric energy when this Pokémon enters play.' }, attacks_json: [{ name: 'Thunder Jolt', damage: '40', cost: ['electric', 'normal'] }], weakness: 'ground', resistance: 'steel', retreat_cost: 1, market_value: 95 },
  { id: 'kc-133', set_slug: 'kanto-classics', pokemon_id: 133, name: 'Eevee', card_number: '#133/150', set_name: 'Kanto Classics', rarity: 'common', is_holo: false, is_shiny: false, hp: 60, card_type: 'normal', ability_json: null, attacks_json: [{ name: 'Quick Dash', damage: '30', cost: ['normal'] }], weakness: 'fighting', resistance: null, retreat_cost: 1, market_value: 40 },
  { id: 'kc-059', set_slug: 'kanto-classics', pokemon_id: 59, name: 'Arcanine', card_number: '#059/150', set_name: 'Kanto Classics', rarity: 'uncommon', is_holo: false, is_shiny: false, hp: 130, card_type: 'fire', ability_json: null, attacks_json: [{ name: 'Blazing Charge', damage: '90', cost: ['fire', 'fire', 'normal'] }], weakness: 'water', resistance: null, retreat_cost: 2, market_value: 110 },
  { id: 'kc-130', set_slug: 'kanto-classics', pokemon_id: 130, name: 'Gyarados', card_number: '#130/150', set_name: 'Kanto Classics', rarity: 'rare', is_holo: true, is_shiny: false, hp: 160, card_type: 'water', ability_json: null, attacks_json: [{ name: 'Hydro Tempest', damage: '120', cost: ['water', 'water', 'normal'] }], weakness: 'electric', resistance: null, retreat_cost: 3, market_value: 280 },
  { id: 'kc-143', set_slug: 'kanto-classics', pokemon_id: 143, name: 'Snorlax', card_number: '#143/150', set_name: 'Kanto Classics', rarity: 'rare', is_holo: false, is_shiny: false, hp: 170, card_type: 'normal', ability_json: { name: 'Heavy Slumber', text: 'Reduces incoming attack damage by 20.' }, attacks_json: [{ name: 'Body Crash', damage: '110', cost: ['normal', 'normal', 'normal'] }], weakness: 'fighting', resistance: null, retreat_cost: 4, market_value: 210 },
  { id: 'kc-003', set_slug: 'kanto-classics', pokemon_id: 3, name: 'Venusaur', card_number: '#003/150', set_name: 'Kanto Classics', rarity: 'holo_rare', is_holo: true, is_shiny: false, hp: 180, card_type: 'grass', ability_json: { name: 'Solar Bloom', text: 'Once per turn, heal 30 damage from your active Pokémon.' }, attacks_json: [{ name: 'Frenzy Plant', damage: '150', cost: ['grass', 'grass', 'normal'] }], weakness: 'fire', resistance: null, retreat_cost: 3, market_value: 620 },
  { id: 'kc-009', set_slug: 'kanto-classics', pokemon_id: 9, name: 'Blastoise', card_number: '#009/150', set_name: 'Kanto Classics', rarity: 'holo_rare', is_holo: true, is_shiny: false, hp: 180, card_type: 'water', ability_json: { name: 'Hydro Pump Drive', text: 'Attach an extra Water energy each turn.' }, attacks_json: [{ name: 'Cannon Surge', damage: '160', cost: ['water', 'water', 'normal'] }], weakness: 'electric', resistance: null, retreat_cost: 3, market_value: 680 },
  { id: 'kc-094', set_slug: 'kanto-classics', pokemon_id: 94, name: 'Gengar', card_number: '#010/150', set_name: 'Kanto Classics', rarity: 'holo_rare', is_holo: true, is_shiny: false, hp: 170, card_type: 'psychic', ability_json: { name: 'Shadow Veil', text: 'Once per turn, place 2 damage counters on any opponent.' }, attacks_json: [{ name: 'Poltergeist Shock', damage: '130', cost: ['psychic', 'psychic'] }], weakness: 'dark', resistance: 'fighting', retreat_cost: 1, market_value: 790 },
  { id: 'kc-149', set_slug: 'kanto-classics', pokemon_id: 149, name: 'Dragonite', card_number: '#002/150', set_name: 'Kanto Classics', rarity: 'holo_rare', is_holo: true, is_shiny: false, hp: 170, card_type: 'dragon', ability_json: { name: 'Jet Stream', text: 'Once per turn, attach 1 Lightning or Water energy from discard.' }, attacks_json: [{ name: 'Draco Gale', damage: '160', cost: ['dragon', 'electric', 'water'] }], weakness: 'fairy', resistance: null, retreat_cost: 2, market_value: 840 },
  { id: 'kc-006', set_slug: 'kanto-classics', pokemon_id: 6, name: 'Charizard EX', card_number: '#006/150', set_name: 'Kanto Classics', rarity: 'secret_rare', is_holo: true, is_shiny: false, hp: 220, card_type: 'fire', ability_json: { name: 'Infernal Reign', text: 'Search your deck for up to 3 Fire energy and attach them.' }, attacks_json: [{ name: 'Dragon Blast', damage: '220', cost: ['fire', 'fire', 'fire'] }], weakness: 'water', resistance: null, retreat_cost: 2, market_value: 2400 },
  { id: 'kc-151', set_slug: 'kanto-classics', pokemon_id: 151, name: 'Mew', card_number: '#151/150', set_name: 'Kanto Classics', rarity: 'promo', is_holo: true, is_shiny: false, hp: 120, card_type: 'psychic', ability_json: { name: 'Mysterious Tail', text: 'Look at the top 6 cards of your deck and draw 1.' }, attacks_json: [{ name: 'Psybeam Nova', damage: '90', cost: ['psychic', 'normal'] }], weakness: 'dark', resistance: 'fighting', retreat_cost: 0, market_value: 1250 },

  // LEGENDARY CLASH
  { id: 'lc-065', set_slug: 'legendary-clash', pokemon_id: 65, name: 'Alakazam', card_number: '#014/183', set_name: 'Legendary Clash', rarity: 'common', is_holo: false, is_shiny: false, hp: 120, card_type: 'psychic', ability_json: null, attacks_json: [{ name: 'Mind Bend', damage: '60', cost: ['psychic', 'normal'] }], weakness: 'dark', resistance: null, retreat_cost: 1, market_value: 50 },
  { id: 'lc-212', set_slug: 'legendary-clash', pokemon_id: 212, name: 'Scizor', card_number: '#032/183', set_name: 'Legendary Clash', rarity: 'common', is_holo: false, is_shiny: false, hp: 130, card_type: 'steel', ability_json: null, attacks_json: [{ name: 'Bullet Claw', damage: '70', cost: ['steel', 'normal'] }], weakness: 'fire', resistance: 'grass', retreat_cost: 1, market_value: 65 },
  { id: 'lc-248', set_slug: 'legendary-clash', pokemon_id: 248, name: 'Tyranitar', card_number: '#048/183', set_name: 'Legendary Clash', rarity: 'uncommon', is_holo: false, is_shiny: false, hp: 170, card_type: 'dark', ability_json: null, attacks_json: [{ name: 'Mountain Crusher', damage: '130', cost: ['dark', 'dark', 'normal'] }], weakness: 'fighting', resistance: null, retreat_cost: 3, market_value: 145 },
  { id: 'lc-448', set_slug: 'legendary-clash', pokemon_id: 448, name: 'Lucario', card_number: '#010/183', set_name: 'Legendary Clash', rarity: 'uncommon', is_holo: true, is_shiny: false, hp: 170, card_type: 'fighting', ability_json: { name: 'Aura Focus', text: 'Your Fighting attacks deal +20 damage.' }, attacks_json: [{ name: 'Aura Sphere', damage: '120', cost: ['fighting', 'fighting'] }], weakness: 'psychic', resistance: null, retreat_cost: 1, market_value: 290 },
  { id: 'lc-282', set_slug: 'legendary-clash', pokemon_id: 282, name: 'Gardevoir', card_number: '#062/183', set_name: 'Legendary Clash', rarity: 'rare', is_holo: true, is_shiny: false, hp: 150, card_type: 'psychic', ability_json: { name: 'Psychic Embrace', text: 'Accelerate Psychic energy from discard to your team.' }, attacks_json: [{ name: 'Moonblast Gleam', damage: '120', cost: ['psychic', 'psychic'] }], weakness: 'steel', resistance: null, retreat_cost: 2, market_value: 340 },
  { id: 'lc-445', set_slug: 'legendary-clash', pokemon_id: 445, name: 'Garchomp', card_number: '#088/183', set_name: 'Legendary Clash', rarity: 'rare', is_holo: true, is_shiny: false, hp: 180, card_type: 'dragon', ability_json: null, attacks_json: [{ name: 'Sonic Claw', damage: '150', cost: ['fighting', 'water', 'normal'] }], weakness: 'fairy', resistance: null, retreat_cost: 1, market_value: 390 },
  { id: 'lc-249', set_slug: 'legendary-clash', pokemon_id: 249, name: 'Lugia', card_number: '#112/183', set_name: 'Legendary Clash', rarity: 'holo_rare', is_holo: true, is_shiny: false, hp: 210, card_type: 'psychic', ability_json: { name: 'Tempest Summon', text: 'Draw 2 cards when Lugia enters the active spot.' }, attacks_json: [{ name: 'Aeroblast', damage: '180', cost: ['normal', 'normal', 'psychic'] }], weakness: 'electric', resistance: 'fighting', retreat_cost: 2, market_value: 920 },
  { id: 'lc-250', set_slug: 'legendary-clash', pokemon_id: 250, name: 'Ho-Oh', card_number: '#113/183', set_name: 'Legendary Clash', rarity: 'holo_rare', is_holo: true, is_shiny: false, hp: 210, card_type: 'fire', ability_json: { name: 'Sacred Revival', text: 'Recover 40 HP at the start of your turn.' }, attacks_json: [{ name: 'Sacred Fire', damage: '170', cost: ['fire', 'fire', 'normal'] }], weakness: 'water', resistance: null, retreat_cost: 2, market_value: 880 },
  { id: 'lc-150', set_slug: 'legendary-clash', pokemon_id: 150, name: 'Mewtwo', card_number: '#150/183', set_name: 'Legendary Clash', rarity: 'holo_rare', is_holo: true, is_shiny: false, hp: 220, card_type: 'psychic', ability_json: { name: 'Psionic Pressure', text: 'Opponent attacks cost 1 additional Colorless energy.' }, attacks_json: [{ name: 'Psystrike', damage: '190', cost: ['psychic', 'psychic', 'normal'] }], weakness: 'dark', resistance: 'fighting', retreat_cost: 2, market_value: 1150 },
  { id: 'lc-487', set_slug: 'legendary-clash', pokemon_id: 487, name: 'Giratina', card_number: '#144/183', set_name: 'Legendary Clash', rarity: 'holo_rare', is_holo: true, is_shiny: false, hp: 230, card_type: 'ghost', ability_json: null, attacks_json: [{ name: 'Shadow Force', damage: '210', cost: ['psychic', 'grass', 'normal'] }], weakness: 'dark', resistance: null, retreat_cost: 2, market_value: 1220 },
  { id: 'lc-384', set_slug: 'legendary-clash', pokemon_id: 384, name: 'Rayquaza', card_number: '#170/183', set_name: 'Legendary Clash', rarity: 'secret_rare', is_holo: true, is_shiny: false, hp: 240, card_type: 'dragon', ability_json: { name: 'Azure Pulse', text: 'Discard your hand and draw 4 cards once per turn.' }, attacks_json: [{ name: 'Dragon Ascent', damage: '240', cost: ['fire', 'electric', 'dragon'] }], weakness: 'fairy', resistance: null, retreat_cost: 2, market_value: 3400 },
  { id: 'lc-006s', set_slug: 'legendary-clash', pokemon_id: 6, name: 'Shiny Charizard', card_number: '#170/183', set_name: 'Legendary Clash', rarity: 'secret_rare', is_holo: true, is_shiny: true, hp: 250, card_type: 'fire', ability_json: { name: 'Blaze Overdrive', text: 'Deals +40 extra damage against Legendary foes.' }, attacks_json: [{ name: 'Burning Vortex', damage: '280', cost: ['fire', 'fire', 'fire'] }], weakness: 'water', resistance: null, retreat_cost: 2, market_value: 4800 },
  { id: 'lc-493', set_slug: 'legendary-clash', pokemon_id: 493, name: 'Arceus VSTAR', card_number: '#183/183', set_name: 'Legendary Clash', rarity: 'secret_rare', is_holo: true, is_shiny: false, hp: 280, card_type: 'normal', ability_json: { name: 'Starbirth', text: 'Search your deck for any 2 cards and put them into your hand.' }, attacks_json: [{ name: 'Trinity Nova', damage: '220', cost: ['normal', 'normal', 'normal'] }], weakness: 'fighting', resistance: null, retreat_cost: 2, market_value: 4200 },
  { id: 'lc-151p', set_slug: 'legendary-clash', pokemon_id: 151, name: 'Mew Radiant', card_number: '#PR-010', set_name: 'Legendary Clash', rarity: 'promo', is_holo: true, is_shiny: true, hp: 140, card_type: 'psychic', ability_json: { name: 'Holo Aura', text: 'All your bench Pokémon take 20 less damage.' }, attacks_json: [{ name: 'Starlight Nova', damage: '110', cost: ['psychic', 'psychic'] }], weakness: 'dark', resistance: null, retreat_cost: 0, market_value: 1650 },

  // SHINY VAULT
  { id: 'sv-131', set_slug: 'shiny-vault', pokemon_id: 131, name: 'Lapras', card_number: '#SV-004', set_name: 'Shiny Vault', rarity: 'common', is_holo: false, is_shiny: false, hp: 130, card_type: 'water', ability_json: null, attacks_json: [{ name: 'Frost Wave', damage: '60', cost: ['water', 'normal'] }], weakness: 'electric', resistance: null, retreat_cost: 2, market_value: 70 },
  { id: 'sv-350', set_slug: 'shiny-vault', pokemon_id: 350, name: 'Milotic', card_number: '#SV-008', set_name: 'Shiny Vault', rarity: 'uncommon', is_holo: true, is_shiny: false, hp: 140, card_type: 'water', ability_json: null, attacks_json: [{ name: 'Prism Tide', damage: '90', cost: ['water', 'water'] }], weakness: 'electric', resistance: null, retreat_cost: 2, market_value: 180 },
  { id: 'sv-376', set_slug: 'shiny-vault', pokemon_id: 376, name: 'Metagross', card_number: '#SV-012', set_name: 'Shiny Vault', rarity: 'rare', is_holo: true, is_shiny: false, hp: 180, card_type: 'steel', ability_json: { name: 'Magnetic Core', text: 'Reduce retreat cost of all Steel Pokémon by 2.' }, attacks_json: [{ name: 'Meteor Mash', damage: '150', cost: ['steel', 'steel', 'normal'] }], weakness: 'fire', resistance: 'grass', retreat_cost: 3, market_value: 460 },
  { id: 'sv-658', set_slug: 'shiny-vault', pokemon_id: 658, name: 'Greninja', card_number: '#SV-018', set_name: 'Shiny Vault', rarity: 'rare', is_holo: true, is_shiny: false, hp: 160, card_type: 'water', ability_json: { name: 'Concealed Cards', text: 'Discard 1 Energy to draw 2 cards.' }, attacks_json: [{ name: 'Water Shuriken', damage: '130', cost: ['water', 'dark'] }], weakness: 'electric', resistance: null, retreat_cost: 1, market_value: 520 },
  { id: 'sv-382', set_slug: 'shiny-vault', pokemon_id: 382, name: 'Kyogre', card_number: '#SV-022', set_name: 'Shiny Vault', rarity: 'holo_rare', is_holo: true, is_shiny: false, hp: 220, card_type: 'water', ability_json: null, attacks_json: [{ name: 'Origin Pulse', damage: '190', cost: ['water', 'water', 'water'] }], weakness: 'electric', resistance: null, retreat_cost: 3, market_value: 1080 },
  { id: 'sv-383', set_slug: 'shiny-vault', pokemon_id: 383, name: 'Groudon', card_number: '#SV-023', set_name: 'Shiny Vault', rarity: 'holo_rare', is_holo: true, is_shiny: false, hp: 230, card_type: 'ground', ability_json: null, attacks_json: [{ name: 'Precipice Blades', damage: '200', cost: ['fighting', 'fighting', 'normal'] }], weakness: 'grass', resistance: null, retreat_cost: 3, market_value: 1100 },
  { id: 'sv-483', set_slug: 'shiny-vault', pokemon_id: 483, name: 'Dialga', card_number: '#SV-029', set_name: 'Shiny Vault', rarity: 'holo_rare', is_holo: true, is_shiny: false, hp: 220, card_type: 'steel', ability_json: null, attacks_json: [{ name: 'Roar of Time', damage: '210', cost: ['steel', 'steel', 'normal'] }], weakness: 'fire', resistance: 'grass', retreat_cost: 2, market_value: 1290 },
  { id: 'sv-484', set_slug: 'shiny-vault', pokemon_id: 484, name: 'Palkia', card_number: '#SV-030', set_name: 'Shiny Vault', rarity: 'holo_rare', is_holo: true, is_shiny: false, hp: 220, card_type: 'water', ability_json: null, attacks_json: [{ name: 'Spacial Rend', damage: '200', cost: ['water', 'water', 'normal'] }], weakness: 'electric', resistance: null, retreat_cost: 2, market_value: 1260 },
  { id: 'sv-197s', set_slug: 'shiny-vault', pokemon_id: 197, name: 'Shiny Umbreon', card_number: '#SV-010', set_name: 'Shiny Vault', rarity: 'shiny_vault', is_holo: true, is_shiny: true, hp: 190, card_type: 'dark', ability_json: { name: 'Dark Signal', text: 'Switch one of your opponent\'s benched Pokémon to active.' }, attacks_json: [{ name: 'Moonlight Fang', damage: '160', cost: ['dark', 'dark'] }], weakness: 'grass', resistance: null, retreat_cost: 1, market_value: 2950 },
  { id: 'sv-448s', set_slug: 'shiny-vault', pokemon_id: 448, name: 'Shiny Lucario', card_number: '#SV-044', set_name: 'Shiny Vault', rarity: 'shiny_vault', is_holo: true, is_shiny: true, hp: 190, card_type: 'fighting', ability_json: { name: 'Golden Aura', text: 'Boosts attack power by +30 when below half HP.' }, attacks_json: [{ name: 'Aura Storm', damage: '170', cost: ['fighting', 'steel'] }], weakness: 'psychic', resistance: null, retreat_cost: 1, market_value: 2300 },
  { id: 'sv-658s', set_slug: 'shiny-vault', pokemon_id: 658, name: 'Shiny Greninja', card_number: '#SV-065', set_name: 'Shiny Vault', rarity: 'shiny_vault', is_holo: true, is_shiny: true, hp: 200, card_type: 'dark', ability_json: { name: 'Eclipse Veil', text: 'Prevent all effects of opponent abilities on this Pokémon.' }, attacks_json: [{ name: 'Night Shuriken', damage: '180', cost: ['dark', 'water'] }], weakness: 'grass', resistance: null, retreat_cost: 0, market_value: 2750 },
  { id: 'sv-150s', set_slug: 'shiny-vault', pokemon_id: 150, name: 'Shiny Mewtwo', card_number: '#SV-099', set_name: 'Shiny Vault', rarity: 'shiny_vault', is_holo: true, is_shiny: true, hp: 240, card_type: 'psychic', ability_json: { name: 'Emerald Mind', text: 'Draw until you have 6 cards in hand once per match.' }, attacks_json: [{ name: 'Psystrike EX', damage: '230', cost: ['psychic', 'psychic', 'normal'] }], weakness: 'dark', resistance: 'fighting', retreat_cost: 2, market_value: 3900 },
  { id: 'sv-384s', set_slug: 'shiny-vault', pokemon_id: 384, name: 'Shiny Mega Rayquaza', card_number: '#SV-100', set_name: 'Shiny Vault', rarity: 'secret_rare', is_holo: true, is_shiny: true, hp: 280, card_type: 'dragon', ability_json: { name: 'Delta Stream', text: 'Eliminates all weaknesses for your Dragon & Flying team.' }, attacks_json: [{ name: 'Emerald Ascent', damage: '300', cost: ['fire', 'electric', 'dragon'] }], weakness: null, resistance: null, retreat_cost: 1, market_value: 5600 },
  { id: 'sv-025p', set_slug: 'shiny-vault', pokemon_id: 25, name: 'Golden Crown Pikachu', card_number: '#PR-025', set_name: 'Shiny Vault', rarity: 'promo', is_holo: true, is_shiny: true, hp: 150, card_type: 'electric', ability_json: { name: 'Champion Spark', text: 'Grants +100 bonus PokéCoins on showcase flex.' }, attacks_json: [{ name: 'Volt Crown', damage: '140', cost: ['electric', 'electric'] }], weakness: 'ground', resistance: null, retreat_cost: 1, market_value: 2100 },
];

export const POKEPACK_CARD_MAP = new Map(POKEPACK_CARDS.map((c) => [c.id, c]));

export const POKEPACK_ACHIEVEMENT_DEFS = [
  { key: 'pack_pioneer', title: 'Pack Pioneer', description: 'Open your first PokéPack booster', icon: 'sparkles' },
  { key: 'fire_starter', title: 'Fire Starter', description: 'Pull Secret Rare Shiny Charizard', icon: 'flame' },
  { key: 'secret_hunter', title: 'Vault Breaker', description: 'Pull any Secret Rare or Shiny Vault card', icon: 'crown' },
  { key: 'master_collector', title: 'Master Collector', description: 'Collect 15+ unique trading cards', icon: 'trophy' },
];

export function getCardArtworkUrl(card) {
  const pid = Number(card?.pokemon_id || 25);
  if (card?.is_shiny) {
    if (card?.official_artwork_shiny_url) return card.official_artwork_shiny_url;
    return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/shiny/${pid}.png`;
  }
  if (card?.official_artwork_url) return card.official_artwork_url;
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${pid}.png`;
}

export function getFallbackCardArtworkUrl(card) {
  const pid = Number(card?.pokemon_id || 25);
  if (card?.official_artwork_url && card?.is_shiny) {
    return card.official_artwork_url;
  }
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${pid}.png`;
}

export function getSpriteFallbackCardArtworkUrl(card) {
  const pid = Number(card?.pokemon_id || 25);
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${pid}.png`;
}

export function getRarityMeta(rarity) {
  return POKEPACK_RARITIES[rarity] || POKEPACK_RARITIES.common;
}

export function fisherYatesShuffle(items = [], rng = Math.random) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function loadRecentPulledPokemonIds() {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = window.localStorage.getItem(RECENT_PULLED_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) {
        recentPulledMemory = parsed.map(Number).filter((n) => Number.isFinite(n) && n > 0);
      }
    } catch {
      // Ignore storage errors
    }
  }
  return [...recentPulledMemory];
}

export function recordRecentPulledPokemonIds(newPokemonIds = []) {
  const current = loadRecentPulledPokemonIds();
  const seen = new Set();
  const merged = [];
  for (const id of [...newPokemonIds, ...current]) {
    const num = Number(id);
    if (!Number.isFinite(num) || num <= 0 || seen.has(num)) continue;
    seen.add(num);
    merged.push(num);
    if (merged.length >= RECENT_PULLED_LIMIT) break;
  }
  recentPulledMemory = merged;
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(RECENT_PULLED_KEY, JSON.stringify(merged));
    } catch {
      // Ignore storage quota errors
    }
  }
  return merged;
}

export function buildTradingCardFromSpecies(
  species,
  {
    packSlug = 'legendary-clash',
    rarity = 'common',
    isShiny = false,
    totalCatalogSize = 1025,
  } = {}
) {
  if (!species) return null;
  const pid = Number(species.species_id || species.pokemon_id || species.id || 0);
  if (!Number.isFinite(pid) || pid <= 0) return null;

  const baseName =
    formatPokemonDisplayName(species.display_name) ||
    formatPokemonDisplayName(species.species_display_name) ||
    formatPokemonDisplayName(species.name) ||
    formatPokemonDisplayName(species.species_name);
  if (!baseName || isPlaceholderPokemonName(baseName)) return null;

  const pack = BOOSTER_PACKS.find((p) => p.slug === packSlug) || BOOSTER_PACKS[1];
  const rMeta = getRarityMeta(rarity);
  const rank = rMeta.rank || 1;
  const primaryType = String(species.primary_type || 'normal').toLowerCase();
  const secondaryType = species.secondary_type ? String(species.secondary_type).toLowerCase() : null;
  const bst = Number(species.base_stat_total || 440);
  const baseHp = Number(species.hp || 75);
  const hp = Math.min(310, Math.max(60, Math.round((baseHp + rank * 18) / 10) * 10));

  const titleName =
    isShiny && !baseName.startsWith('Shiny ')
      ? `Shiny ${baseName}`
      : rarity === 'secret_rare' && !baseName.endsWith(' EX')
        ? `${baseName} EX`
        : baseName;

  const moveNames = TYPE_MOVE_TEMPLATES[primaryType] || TYPE_MOVE_TEMPLATES.normal;
  const atkScale = Math.max(1, Math.round((bst / 420) * (1 + rank * 0.22) * 10) / 10);
  const dmg1 = Math.max(20, Math.round((25 * atkScale) / 10) * 10);
  const dmg2 = Math.max(40, Math.round((45 * atkScale) / 10) * 10);

  const attacks_json = [
    { name: moveNames[0], damage: String(dmg1), cost: [primaryType] },
    ...(rank >= 2
      ? [
          {
            name: moveNames[1],
            damage: String(dmg2),
            cost: [primaryType, secondaryType || primaryType],
          },
        ]
      : []),
  ];

  const ability_json =
    rank >= 3
      ? {
          name: `${baseName} Resonance`,
          text:
            rank >= 6
              ? `Ultra-rare aura boosts ${primaryType.toUpperCase()} attacks by +40 damage.`
              : `Once per turn, energize a ${primaryType.toUpperCase()} ally from your bench.`,
        }
      : null;

  const tierBase = BASE_RARITY_VALUE[rarity] || 35;
  const legendMult = species.is_legendary || species.is_mythical ? 1.4 : 1;
  const bstMult = Math.max(0.85, Math.min(1.6, bst / 460));
  const shinyMult = isShiny ? 1.35 : 1;
  const market_value = Math.max(
    20,
    Math.round((tierBase * legendMult * bstMult * shinyMult) / 5) * 5
  );

  return {
    id: `dex-${pack.slug}-${pid}-${rarity}${isShiny ? '-s' : ''}`,
    set_slug: pack.slug,
    pokemon_id: pid,
    name: titleName,
    card_number: `#${String(pid).padStart(4, '0')}/${Math.max(1025, totalCatalogSize)}`,
    set_name: pack.name,
    rarity,
    is_holo: rank >= 4,
    is_shiny: Boolean(isShiny),
    hp,
    cp: Math.round(bst * (1 + rank * 0.14)),
    card_type: primaryType,
    secondary_type: secondaryType,
    generation_id: Number(species.generation_id || 1),
    ability_json,
    attacks_json,
    weakness: TYPE_WEAKNESS_MAP[primaryType] || null,
    resistance: TYPE_RESISTANCE_MAP[primaryType] || null,
    retreat_cost: bst >= 580 ? 3 : bst >= 460 ? 2 : 1,
    market_value,
    official_artwork_url: species.official_artwork_url || null,
    official_artwork_shiny_url: species.official_artwork_shiny_url || null,
  };
}

function chooseWeightedRarity(pack, rng = Math.random) {
  const weights = Object.entries(pack?.rarity_weights || {});
  const roll = rng() * 100;
  let cum = 0;
  for (const [rKey, w] of weights) {
    cum += Number(w || 0);
    if (roll <= cum) {
      return rKey;
    }
  }
  return 'common';
}

export function rollFullCataloguePackCards({
  packSlug,
  catalog = [],
  recentIds = [],
  discoveredIds = null,
  rng = Math.random,
  count = null,
} = {}) {
  const pack = BOOSTER_PACKS.find((p) => p.slug === packSlug) || BOOSTER_PACKS[0];
  const cardsCount = Math.max(1, Number(count || pack.cards_per_pack || 5));
  const discoveredSet =
    discoveredIds instanceof Set
      ? discoveredIds
      : Array.isArray(discoveredIds)
        ? new Set(discoveredIds.map(Number).filter((n) => Number.isFinite(n) && n > 0))
        : null;

  // Deduplicate species across the full National Pokédex (#0001–#1025)
  const seenSpecies = new Set();
  const validSpecies = [];
  for (const row of catalog || []) {
    const pid = Number(row?.species_id || row?.pokemon_id || row?.id || 0);
    if (!Number.isFinite(pid) || pid < 1 || pid > NATIONAL_DEX_MAX || seenSpecies.has(pid)) continue;
    const nm =
      formatPokemonDisplayName(row.display_name) ||
      formatPokemonDisplayName(row.species_display_name) ||
      formatPokemonDisplayName(row.name) ||
      formatPokemonDisplayName(row.species_name);
    if (!nm || isPlaceholderPokemonName(nm)) continue;
    seenSpecies.add(pid);
    const gen = Number(row.generation_id || getGenerationForDexId(pid).genNumber);
    validSpecies.push({
      ...row,
      species_id: pid,
      display_name: nm,
      generation_id: gen,
      is_legendary: Boolean(row.is_legendary || LEGENDARY_DEX_IDS.has(pid)),
      is_mythical: Boolean(row.is_mythical || MYTHICAL_DEX_IDS.has(pid)),
      is_starter: Boolean(row.is_starter || STARTER_LINE_DEX_IDS.has(pid)),
      is_pseudo: Boolean(PSEUDO_LEGENDARY_DEX_IDS.has(pid)),
    });
  }

  if (validSpecies.length === 0) {
    const setCards = POKEPACK_CARDS.filter((c) => c.set_slug === pack.slug);
    return fisherYatesShuffle(setCards, rng).slice(0, cardsCount);
  }

  // Roll rarity per slot across the pack
  const slotRarities = Array.from({ length: cardsCount }, () => chooseWeightedRarity(pack, rng));

  // Guarantee at least one standout "wow" slot per pack (Rare+, Holo Rare, Promo, Shiny Vault, or Secret Rare)
  const hasStandoutSlot = slotRarities.some((r) => (POKEPACK_RARITIES[r]?.rank || 1) >= 3);
  if (!hasStandoutSlot && slotRarities.length > 0) {
    const wowRoll = rng();
    const guaranteedRarity =
      wowRoll < 0.08
        ? 'secret_rare'
        : wowRoll < 0.16
          ? 'shiny_vault'
          : wowRoll < 0.24
            ? 'promo'
            : wowRoll < 0.56
              ? 'holo_rare'
              : 'rare';
    slotRarities[slotRarities.length - 1] = guaranteedRarity;
  }

  // Place the highest-rarity card in the final reveal slot for dramatic climax pacing
  const rankedSlots = slotRarities
    .map((rarity, idx) => ({ rarity, idx, rank: POKEPACK_RARITIES[rarity]?.rank || 1 }))
    .sort((a, b) => a.rank - b.rank || a.idx - b.idx)
    .map((s) => s.rarity);

  const usedInPack = new Set();
  const usedGensInPack = new Set();
  const results = [];

  for (let i = 0; i < rankedSlots.length; i += 1) {
    const rarity = rankedSlots[i];
    const isFinalWowSlot = i === rankedSlots.length - 1;
    const isShiny =
      rarity === 'shiny_vault' ||
      (pack.slug === 'shiny-vault' && (rarity === 'secret_rare' || rng() < 0.25)) ||
      (rarity === 'secret_rare' && rng() < 0.22) ||
      (isFinalWowSlot && rng() < 0.08);

    // Filter eligible candidates by rarity tier across ALL 9 generations (#0001–#1025)
    let bucket = validSpecies.filter((s) => {
      if (usedInPack.has(s.species_id)) return false;
      const bst = Number(s.base_stat_total || 440);
      const isLegendOrMyth = Boolean(s.is_legendary || s.is_mythical);
      if (rarity === 'secret_rare') return isLegendOrMyth || s.is_pseudo || bst >= 540;
      if (rarity === 'shiny_vault' || rarity === 'promo') {
        return isLegendOrMyth || s.is_starter || s.is_pseudo || bst >= 450;
      }
      if (rarity === 'holo_rare') return isLegendOrMyth || s.is_pseudo || bst >= 480;
      if (rarity === 'rare') return bst >= 420 || s.is_starter || isLegendOrMyth;
      if (rarity === 'uncommon') return !isLegendOrMyth && bst >= 340 && bst < 520;
      return !isLegendOrMyth;
    });

    if (bucket.length === 0) {
      bucket = validSpecies.filter((s) => !usedInPack.has(s.species_id));
    }
    if (bucket.length === 0) {
      bucket = validSpecies;
    }

    // Weighted discovery sampling:
    // - Last 30 pulled species down-weighted to 0.15x (natural duplicates still possible!)
    // - Undiscovered Pokédex species boosted by 1.6x
    // - Gentle cross-generation freshness nudge inside the same pack
    const weighted = bucket.map((species) => {
      let weight = computeDiscoveryWeight(species.species_id, {
        recentIds,
        cooldownWindow: POKEPACKS_COOLDOWN_WINDOW,
        cooldownFactor: POKEPACKS_COOLDOWN_FACTOR,
        discoveredIds: discoveredSet,
        undiscoveredBoost: POKEPACKS_UNDISCOVERED_BOOST,
      });
      if (!usedGensInPack.has(species.generation_id)) {
        weight *= 1.25;
      }
      if (isFinalWowSlot && (species.is_legendary || species.is_mythical || species.is_starter || species.is_pseudo)) {
        weight *= 1.35;
      }
      return { item: species, weight };
    });

    const pickedSpecies = pickWeightedItem(weighted, rng) || validSpecies[0];
    usedInPack.add(pickedSpecies.species_id);
    usedGensInPack.add(pickedSpecies.generation_id);

    const built = buildTradingCardFromSpecies(pickedSpecies, {
      packSlug: pack.slug,
      rarity,
      isShiny,
      totalCatalogSize: NATIONAL_DEX_MAX,
    });
    if (built) {
      built.is_wow_slot = isFinalWowSlot && ((POKEPACK_RARITIES[rarity]?.rank || 1) >= 3 || isShiny);
      results.push(built);
    }
  }

  return results;
}

export function isDailyFreePackAvailable(claimedAt) {
  if (!claimedAt) return true;
  const claimed = new Date(claimedAt);
  if (Number.isNaN(claimed.getTime())) return true;
  const now = new Date();
  return (
    claimed.getUTCFullYear() !== now.getUTCFullYear() ||
    claimed.getUTCMonth() !== now.getUTCMonth() ||
    claimed.getUTCDate() !== now.getUTCDate()
  );
}

/**
 * Local fallback probability roll (mirroring server-side weighted RNG).
 * When `options.catalog` is supplied, pulls across the full Pokédex catalogue using
 * Fisher-Yates shuffling and recent-ID anti-repeat exclusion.
 */
export function rollPackCardsLocal(packSlug, rng = Math.random, options = null) {
  if (options?.catalog && options.catalog.length > 0) {
    return rollFullCataloguePackCards({
      packSlug,
      catalog: options.catalog,
      recentIds: options.recentIds || [],
      rng,
      count: options.count || null,
    });
  }

  const pack = BOOSTER_PACKS.find((p) => p.slug === packSlug) || BOOSTER_PACKS[0];
  const setCards = POKEPACK_CARDS.filter((c) => c.set_slug === pack.slug);
  const usedIds = new Set();
  const results = [];

  for (let i = 0; i < (pack.cards_per_pack || 5); i += 1) {
    const chosenRarity = chooseWeightedRarity(pack, rng);
    const bucket = setCards.filter((c) => c.rarity === chosenRarity && !usedIds.has(c.id));
    const fallbackUnused = setCards.filter((c) => !usedIds.has(c.id));
    const pool = bucket.length > 0 ? bucket : fallbackUnused.length > 0 ? fallbackUnused : setCards;
    const shuffled = fisherYatesShuffle(pool, rng);
    const picked = shuffled[0] || setCards[0];
    if (picked?.id) usedIds.add(picked.id);
    results.push(picked);
  }

  return results;
}

export function computeBinderMetrics(ownedEntries = [], unlockedAchievementKeys = []) {
  const totalCatalog = POKEPACK_CARDS.length;
  const secretCatalog = POKEPACK_CARDS.filter((c) => c.rarity === 'secret_rare').length;
  const holoCatalog = POKEPACK_CARDS.filter((c) => c.rarity === 'holo_rare').length;
  const shinyCatalog = POKEPACK_CARDS.filter((c) => c.rarity === 'shiny_vault').length;
  const promoCatalog = POKEPACK_CARDS.filter((c) => c.rarity === 'promo').length;

  const uniqueIds = new Set();
  const uniqueSecret = new Set();
  const uniqueHolo = new Set();
  const uniqueShiny = new Set();
  const uniquePromo = new Set();
  let binderValue = 0;

  for (const entry of ownedEntries) {
    const card = entry?.card || POKEPACK_CARD_MAP.get(entry?.card_id);
    if (!card) continue;
    uniqueIds.add(card.id);
    binderValue += Number(card.market_value || 0);
    if (card.rarity === 'secret_rare') uniqueSecret.add(card.id);
    if (card.rarity === 'holo_rare') uniqueHolo.add(card.id);
    if (card.rarity === 'shiny_vault') uniqueShiny.add(card.id);
    if (card.rarity === 'promo') uniquePromo.add(card.id);
  }

  const completionPct =
    totalCatalog > 0 ? Number(((uniqueIds.size / totalCatalog) * 100).toFixed(1)) : 0;

  const unlockedSet = new Set(unlockedAchievementKeys || []);
  const achievements = POKEPACK_ACHIEVEMENT_DEFS.map((def) => ({
    ...def,
    unlocked: unlockedSet.has(def.key),
    progressPct:
      def.key === 'master_collector'
        ? Math.min(100, Math.round((uniqueIds.size / 15) * 100))
        : unlockedSet.has(def.key)
          ? 100
          : 0,
  }));

  return {
    totalCardsOwned: ownedEntries.length,
    uniqueCardsOwned: uniqueIds.size,
    totalCatalog,
    completionPct,
    binderValue,
    rarityProgress: {
      secret_rare: { owned: uniqueSecret.size, total: secretCatalog },
      holo_rare: { owned: uniqueHolo.size, total: holoCatalog },
      shiny_vault: { owned: uniqueShiny.size, total: shinyCatalog },
      promo: { owned: uniquePromo.size, total: promoCatalog },
    },
    counts: {
      all: ownedEntries.length,
      secret_rare: ownedEntries.filter((e) => (e.card?.rarity || POKEPACK_CARD_MAP.get(e.card_id)?.rarity) === 'secret_rare').length,
      holo_rare: ownedEntries.filter((e) => (e.card?.rarity || POKEPACK_CARD_MAP.get(e.card_id)?.rarity) === 'holo_rare').length,
      shiny_vault: ownedEntries.filter((e) => (e.card?.rarity || POKEPACK_CARD_MAP.get(e.card_id)?.rarity) === 'shiny_vault').length,
      promo: ownedEntries.filter((e) => (e.card?.rarity || POKEPACK_CARD_MAP.get(e.card_id)?.rarity) === 'promo').length,
    },
    achievements,
  };
}
