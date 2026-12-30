/**
 * PokéExchange Trading Engine & Trainer Care Formulas
 * Handles Classic Trade Evolutions, Power-Up CP/Level calculations, Release rewards,
 * Trade-Lock eligibility checks, and rich GTS/Wonder Trade community pools.
 */

import {
  GENERATION_RANGES,
  LEGENDARY_DEX_IDS,
  MYTHICAL_DEX_IDS,
  NATIONAL_DEX_MAX,
  PSEUDO_LEGENDARY_DEX_IDS,
  computeDiscoveryWeight,
  getGenerationForDexId,
  pickWeightedItem,
} from '../data/nationalDex1025.js';

export const PRESET_BOX_TAGS = [
  'PvP Ace',
  'Shiny Hunter',
  'Raid Carry',
  'For Trade',
  'Starter',
  'Legendary',
  'Fusion Fuel',
];

function art(id, shiny = false) {
  if (shiny) {
    return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/shiny/${id}.png`;
  }
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png`;
}

/**
 * Classic Trade Evolutions triggered automatically when receiving an eligible species via PokéExchange!
 */
export const TRADE_EVOLUTION_MAP = {
  63: { toId: 65, toName: 'alakazam', toDisplayName: 'Alakazam', primary_type: 'psychic', secondary_type: null, cpMultiplier: 1.48 },
  64: { toId: 65, toName: 'alakazam', toDisplayName: 'Alakazam', primary_type: 'psychic', secondary_type: null, cpMultiplier: 1.32 },
  66: { toId: 68, toName: 'machamp', toDisplayName: 'Machamp', primary_type: 'fighting', secondary_type: null, cpMultiplier: 1.46 },
  67: { toId: 68, toName: 'machamp', toDisplayName: 'Machamp', primary_type: 'fighting', secondary_type: null, cpMultiplier: 1.30 },
  75: { toId: 76, toName: 'golem', toDisplayName: 'Golem', primary_type: 'rock', secondary_type: 'ground', cpMultiplier: 1.30 },
  92: { toId: 94, toName: 'gengar', toDisplayName: 'Gengar', primary_type: 'ghost', secondary_type: 'poison', cpMultiplier: 1.52 },
  93: { toId: 94, toName: 'gengar', toDisplayName: 'Gengar', primary_type: 'ghost', secondary_type: 'poison', cpMultiplier: 1.34 },
  95: { toId: 208, toName: 'steelix', toDisplayName: 'Steelix', primary_type: 'steel', secondary_type: 'ground', cpMultiplier: 1.38 },
  117: { toId: 230, toName: 'kingdra', toDisplayName: 'Kingdra', primary_type: 'water', secondary_type: 'dragon', cpMultiplier: 1.34 },
  123: { toId: 212, toName: 'scizor', toDisplayName: 'Scizor', primary_type: 'bug', secondary_type: 'steel', cpMultiplier: 1.32 },
  137: { toId: 233, toName: 'porygon2', toDisplayName: 'Porygon2', primary_type: 'normal', secondary_type: null, cpMultiplier: 1.32 },
  349: { toId: 350, toName: 'milotic', toDisplayName: 'Milotic', primary_type: 'water', secondary_type: null, cpMultiplier: 1.65 },
};

export function getTradeEvolutionPreview(pokemon) {
  if (!pokemon || pokemon.is_fusion) return null;
  const sid = Number(pokemon.species_id || pokemon.pokemon_id || 0);
  return TRADE_EVOLUTION_MAP[sid] || null;
}

export function applyTradeEvolutionIfEligible(pokemon) {
  const evo = getTradeEvolutionPreview(pokemon);
  if (!evo) {
    return { pokemon, evolved: false, fromName: null, toName: null };
  }
  const isShiny = Boolean(pokemon.is_shiny || pokemon.isShiny);
  const nextCp = Math.round(Number(pokemon.cp || 400) * evo.cpMultiplier);
  const nextLevel = Math.min(100, Number(pokemon.level || 15) + 2);
  const evolvedPokemon = {
    ...pokemon,
    pokemon_id: evo.toId,
    species_id: evo.toId,
    name: evo.toName,
    display_name: isShiny ? `Shiny ${evo.toDisplayName}` : evo.toDisplayName,
    primary_type: evo.primary_type,
    secondary_type: evo.secondary_type,
    cp: nextCp,
    level: nextLevel,
    artwork_url: art(evo.toId, isShiny),
  };
  return {
    pokemon: evolvedPokemon,
    evolved: true,
    fromName: pokemon.display_name,
    toName: evolvedPokemon.display_name,
  };
}

export function getTradeEligibility(pokemon) {
  if (!pokemon) return { eligible: false, reason: 'No Pokémon selected.' };
  if (pokemon.in_squad) {
    return { eligible: false, reason: 'Remove from Active Squad before trading.' };
  }
  if (pokemon.trade_locked) {
    return { eligible: false, reason: 'Trade-Locked 🔒 — unlock in Inspector to trade.' };
  }
  if (pokemon.is_favorite) {
    return { eligible: false, reason: 'Favorited ★ — unfavorite before trading.' };
  }
  return { eligible: true, reason: 'Ready to trade!' };
}

export function calculatePowerUpPreview(pokemon) {
  const level = Math.max(1, Number(pokemon?.level || 10));
  const cp = Math.max(50, Number(pokemon?.cp || 200));
  if (level >= 100) {
    return { canPowerUp: false, costCoins: 0, nextLevel: 100, nextCp: cp, cpGain: 0 };
  }
  const costCoins = Math.round(35 + level * 4.5);
  const cpGain = Math.max(18, Math.round(24 + cp * 0.035));
  return {
    canPowerUp: true,
    costCoins,
    nextLevel: level + 1,
    nextCp: cp + cpGain,
    cpGain,
  };
}

export function calculateReleaseReward(pokemon) {
  const cp = Number(pokemon?.cp || 200);
  const level = Number(pokemon?.level || 10);
  const shinyBonus = pokemon?.is_shiny ? 120 : 0;
  const fusionBonus = pokemon?.is_fusion ? 100 : 0;
  return Math.max(25, Math.round(20 + level * 2.5 + cp * 0.04 + shinyBonus + fusionBonus));
}

export function createTradeRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 4; i += 1) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `TRADE-${suffix}`;
}

export function matchesGtsRequirements(listing, candidate) {
  if (!listing || !candidate) return false;
  const elig = getTradeEligibility(candidate);
  if (!elig.eligible) return false;

  if (listing.wanted_species_id && Number(candidate.species_id || candidate.pokemon_id) !== Number(listing.wanted_species_id)) {
    return false;
  }
  if (listing.wanted_type) {
    const wt = String(listing.wanted_type).toLowerCase();
    if (candidate.primary_type !== wt && candidate.secondary_type !== wt) {
      return false;
    }
  }
  if (Number(listing.wanted_min_cp || 0) > Number(candidate.cp || 0)) {
    return false;
  }
  return true;
}

/**
 * Curated Community GTS & Wonder Trade Pool so trainers can immediately experience
 * GTS swaps, Wonder Trades, and Trade Evolutions even when testing solo!
 */
export const COMMUNITY_GTS_SEED_LISTINGS = [
  {
    id: 'gts-seed-haunter-93',
    is_community_bot: true,
    seller_display_name: '@ShadowCynthia',
    offered_snapshot: {
      pokemon_id: 93,
      species_id: 93,
      name: 'haunter',
      display_name: 'Haunter',
      primary_type: 'ghost',
      secondary_type: 'poison',
      cp: 1180,
      level: 34,
      is_shiny: false,
      caught_biome: 'Mount Ember',
      artwork_url: art(93, false),
      weight_kg: 0.1,
      height_m: 1.6,
      gender: 'Male',
    },
    wanted_species_id: null,
    wanted_species_name: null,
    wanted_type: 'electric',
    wanted_min_cp: 300,
    note: 'Evolves into Gengar on trade! Looking for any Electric Pokémon.',
    status: 'open',
    created_at: new Date(Date.now() - 1000 * 60 * 18).toISOString(),
  },
  {
    id: 'gts-seed-scyther-123',
    is_community_bot: true,
    seller_display_name: '@SteelBrock',
    offered_snapshot: {
      pokemon_id: 123,
      species_id: 123,
      name: 'scyther',
      display_name: 'Scyther',
      primary_type: 'bug',
      secondary_type: 'flying',
      cp: 1420,
      level: 38,
      is_shiny: false,
      caught_biome: 'Viridian Meadow',
      artwork_url: art(123, false),
      weight_kg: 56.0,
      height_m: 1.5,
      gender: 'Male',
    },
    wanted_species_id: null,
    wanted_species_name: null,
    wanted_type: 'dragon',
    wanted_min_cp: 400,
    note: 'Metal Coat ready — evolves into Scizor upon arrival!',
    status: 'open',
    created_at: new Date(Date.now() - 1000 * 60 * 35).toISOString(),
  },
  {
    id: 'gts-seed-shiny-umbreon-197',
    is_community_bot: true,
    seller_display_name: '@MoonlightRed',
    offered_snapshot: {
      pokemon_id: 197,
      species_id: 197,
      name: 'umbreon',
      display_name: 'Shiny Umbreon',
      primary_type: 'dark',
      secondary_type: null,
      cp: 1860,
      level: 44,
      is_shiny: true,
      caught_biome: 'Real-World AR',
      artwork_url: art(197, true),
      weight_kg: 27.0,
      height_m: 1.0,
      gender: 'Female',
    },
    wanted_species_id: null,
    wanted_species_name: null,
    wanted_type: 'psychic',
    wanted_min_cp: 800,
    note: 'Rare Shiny Umbreon caught in Real-World AR! Seeking strong Psychic.',
    status: 'open',
    created_at: new Date(Date.now() - 1000 * 60 * 52).toISOString(),
  },
  {
    id: 'gts-seed-kadabra-64',
    is_community_bot: true,
    seller_display_name: '@SabrinaLab',
    offered_snapshot: {
      pokemon_id: 64,
      species_id: 64,
      name: 'kadabra',
      display_name: 'Kadabra',
      primary_type: 'psychic',
      secondary_type: null,
      cp: 1290,
      level: 36,
      is_shiny: false,
      caught_biome: 'Real-World AR',
      artwork_url: art(64, false),
      weight_kg: 56.5,
      height_m: 1.3,
      gender: 'Male',
    },
    wanted_species_id: null,
    wanted_species_name: null,
    wanted_type: null,
    wanted_min_cp: 200,
    note: 'Open swap! Evolves into Alakazam right after trade!',
    status: 'open',
    created_at: new Date(Date.now() - 1000 * 60 * 75).toISOString(),
  },
  {
    id: 'gts-seed-lucario-448',
    is_community_bot: true,
    seller_display_name: '@AuraRiley',
    offered_snapshot: {
      pokemon_id: 448,
      species_id: 448,
      name: 'lucario',
      display_name: 'Lucario',
      primary_type: 'fighting',
      secondary_type: 'steel',
      cp: 1940,
      level: 46,
      is_shiny: false,
      caught_biome: 'Mount Ember',
      artwork_url: art(448, false),
      weight_kg: 54.0,
      height_m: 1.2,
      gender: 'Male',
    },
    wanted_species_id: null,
    wanted_species_name: null,
    wanted_type: 'ghost',
    wanted_min_cp: 500,
    note: 'Battle-ready Lucario looking for a Ghost-type partner.',
    status: 'open',
    created_at: new Date(Date.now() - 1000 * 60 * 94).toISOString(),
  },
];

export const WONDER_REWARD_ODDS = Object.freeze({
  common: 0.55,
  rare: 0.30,
  epic: 0.12,
  legendary: 0.03,
});

export const WONDER_SHINY_CHANCE = 0.12;
export const WONDER_RECENT_WINDOW = 25;
export const WONDER_COOLDOWN_FACTOR = 0.15;
const WONDER_RECENT_STORAGE_KEY = 'pda_pokeexchange_wonder_recent_ids_v1';
let recentWonderMemory = [];

const GLOBAL_NPC_TRAINERS = [
  '@KantoAceRed', '@JohtoSilver', '@HoennSteven', '@SinnohCynthia', '@UnovaN',
  '@KalosDiantha', '@AlolaKukui', '@GalarLeon', '@PaldeaNemona', '@SkyPillarZinnia',
  '@CeruleanMisty', '@ShadowKoga', '@AuraRiley', '@MtSilverLance', '@BellTowerSage',
  '@AreaZeroArven', '@HisuiVolo', '@LumioseSycamore', '@AetherLusamine', '@DriftveilClay',
];

function seededRng(seedInput) {
  let a = Number(seedInput || 1) >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function loadRecentWonderSpeciesIds() {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = window.localStorage.getItem(WONDER_RECENT_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) {
        recentWonderMemory = parsed
          .map(Number)
          .filter((n) => Number.isFinite(n) && n >= 1 && n <= NATIONAL_DEX_MAX)
          .slice(0, WONDER_RECENT_WINDOW);
      }
    } catch {
      // ignore storage errors
    }
  }
  return [...recentWonderMemory];
}

export function recordRecentWonderSpeciesId(speciesId) {
  const num = Number(speciesId || 0);
  if (!Number.isFinite(num) || num < 1 || num > NATIONAL_DEX_MAX) {
    return loadRecentWonderSpeciesIds();
  }
  const current = loadRecentWonderSpeciesIds().filter((id) => id !== num);
  const next = [num, ...current].slice(0, WONDER_RECENT_WINDOW);
  recentWonderMemory = next;
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(WONDER_RECENT_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  }
  return next;
}

export function classifySpeciesExchangeTier(species) {
  const pid = Number(species?.species_id || species?.pokemon_id || species?.id || 0);
  const bst = Number(species?.base_stat_total || 440);
  if (species?.is_legendary || species?.is_mythical || LEGENDARY_DEX_IDS.has(pid) || MYTHICAL_DEX_IDS.has(pid)) {
    return 'legendary';
  }
  if (PSEUDO_LEGENDARY_DEX_IDS.has(pid) || bst >= 540) return 'epic';
  if (bst >= 460) return 'rare';
  return 'common';
}

function buildExchangeSpeciesSnapshot(species, tier, rng) {
  const pid = Number(species.species_id || species.pokemon_id || species.id);
  const baseName = species.display_name || species.name || `Pokemon #${pid}`;
  const isShiny = rng() < WONDER_SHINY_CHANCE;
  const bst = Number(species.base_stat_total || 440);
  const levelBase = tier === 'legendary' ? 56 : tier === 'epic' ? 48 : tier === 'rare' ? 38 : 24;
  const level = Math.min(85, Math.max(12, levelBase + Math.floor((rng() - 0.3) * 10)));
  const cpBase =
    tier === 'legendary'
      ? 2950
      : tier === 'epic'
        ? 2340
        : tier === 'rare'
          ? 1620
          : Math.max(580, Math.round(bst * 2.1));
  const cp = Math.max(280, Math.round(cpBase + (rng() - 0.5) * 240 + (isShiny ? 95 : 0)));
  const gen = getGenerationForDexId(pid);
  const partner = GLOBAL_NPC_TRAINERS[(pid + Math.floor(rng() * GLOBAL_NPC_TRAINERS.length)) % GLOBAL_NPC_TRAINERS.length];

  return {
    rarity: tier,
    partnerName: partner,
    pokemon: {
      pokemon_id: pid,
      species_id: pid,
      name: String(species.name || baseName).toLowerCase().replace(/\s+/g, '-'),
      display_name: isShiny ? `Shiny ${baseName}` : baseName,
      primary_type: String(species.primary_type || 'normal').toLowerCase(),
      secondary_type: species.secondary_type ? String(species.secondary_type).toLowerCase() : null,
      cp,
      level,
      rarity: tier,
      generation_id: gen.genNumber,
      is_shiny: isShiny,
      caught_biome: `Wonder Trade · ${gen.region}`,
      ball_used: 'Link Ball',
      original_trainer: partner,
      artwork_url: art(pid, isShiny),
      weight_kg: Number(species.weight_kg || 28.0),
      height_m: Number(species.height_m || 1.1),
      gender: rng() > 0.5 ? 'Male' : 'Female',
    },
  };
}

/**
 * Generates periodically rotating GTS NPC listings across ALL 9 generations (#0001–#1025)
 * so trainers regularly encounter fresh, unfamiliar species alongside classic trade evolutions.
 */
export function buildRotatingGtsNpcListings({
  catalog = [],
  count = 12,
  windowSlot = Math.floor(Date.now() / (30 * 60 * 1000)),
  claimedIds = new Set(),
} = {}) {
  const cleanPool = [];
  const seen = new Set();
  for (const row of catalog || []) {
    const pid = Number(row?.species_id || row?.pokemon_id || row?.id || 0);
    if (!Number.isFinite(pid) || pid < 1 || pid > NATIONAL_DEX_MAX || seen.has(pid)) continue;
    const nm = row?.display_name || row?.name;
    if (!nm) continue;
    seen.add(pid);
    cleanPool.push({ ...row, species_id: pid, display_name: nm });
  }

  if (cleanPool.length < 15) {
    return COMMUNITY_GTS_SEED_LISTINGS.filter((s) => !claimedIds.has(s.id));
  }

  const rng = seededRng(windowSlot * 2654435761 + 1025);
  const wantTypes = [null, 'fire', 'water', 'grass', 'electric', 'psychic', 'dragon', 'ghost', 'steel', 'fairy', 'dark', 'ice'];
  const listings = [];
  const pickedSpeciesIds = new Set();

  // Include 2 rotating classic trade-evolution listings from seed pool so evo fans always have targets
  const evoSeeds = COMMUNITY_GTS_SEED_LISTINGS.filter((s) => !claimedIds.has(s.id));
  for (let i = 0; i < Math.min(2, evoSeeds.length); i += 1) {
    const idx = (windowSlot + i) % evoSeeds.length;
    const seed = evoSeeds[idx];
    if (seed && !pickedSpeciesIds.has(seed.offered_snapshot.species_id)) {
      pickedSpeciesIds.add(seed.offered_snapshot.species_id);
      listings.push(seed);
    }
  }

  // Pick across all 9 generations in rotation order so every Gen 1–9 is represented
  const genOrder = [...GENERATION_RANGES];
  for (let i = genOrder.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = genOrder[i];
    genOrder[i] = genOrder[j];
    genOrder[j] = tmp;
  }

  let genCursor = 0;
  let guard = 0;
  while (listings.length < count && guard < count * 8) {
    guard += 1;
    const targetGen = genOrder[genCursor % genOrder.length];
    genCursor += 1;
    const genBucket = cleanPool.filter(
      (s) =>
        s.species_id >= targetGen.minDex &&
        s.species_id <= targetGen.maxDex &&
        !pickedSpeciesIds.has(s.species_id)
    );
    const pool = genBucket.length > 0 ? genBucket : cleanPool.filter((s) => !pickedSpeciesIds.has(s.species_id));
    if (!pool.length) break;

    const chosen = pool[Math.floor(rng() * pool.length)];
    pickedSpeciesIds.add(chosen.species_id);
    const tier = classifySpeciesExchangeTier(chosen);
    const built = buildExchangeSpeciesSnapshot(chosen, tier, rng);
    const id = `gts-rot-w${windowSlot}-${chosen.species_id}`;
    if (claimedIds.has(id)) continue;

    const wantedType = wantTypes[Math.floor(rng() * wantTypes.length)];
    const minCp = tier === 'legendary' ? 1200 : tier === 'epic' ? 750 : tier === 'rare' ? 400 : 150;
    const minsAgo = 4 + Math.floor(rng() * 55);

    listings.push({
      id,
      is_community_bot: true,
      is_rotating_npc: true,
      seller_display_name: built.partnerName,
      offered_snapshot: {
        ...built.pokemon,
        caught_biome: `${targetGen.region} GTS`,
      },
      wanted_species_id: null,
      wanted_species_name: null,
      wanted_type: wantedType,
      wanted_min_cp: minCp,
      note: wantedType
        ? `${targetGen.shortName} find! Looking for any ${wantedType.toUpperCase()} partner (CP ${minCp}+).`
        : `${targetGen.shortName} collector swap — open to any Pokémon with CP ${minCp}+!`,
      status: 'open',
      created_at: new Date(Date.now() - minsAgo * 60 * 1000).toISOString(),
    });
  }

  return listings;
}

const WONDER_POOLS_BY_RARITY = Object.freeze({
  common: [
    { id: 133, name: 'eevee', display_name: 'Eevee', primary_type: 'normal', secondary_type: null, cp: 740, level: 22, partner: '@EeveeBreeder' },
    { id: 93, name: 'haunter', display_name: 'Haunter', primary_type: 'ghost', secondary_type: 'poison', cp: 1120, level: 32, partner: '@PhantomKoga' },
    { id: 67, name: 'machoke', display_name: 'Machoke', primary_type: 'fighting', secondary_type: null, cp: 1240, level: 35, partner: '@BrunoChamp' },
    { id: 64, name: 'kadabra', display_name: 'Kadabra', primary_type: 'psychic', secondary_type: null, cp: 1190, level: 34, partner: '@SabrinaLab' },
    { id: 349, name: 'feebas', display_name: 'Feebas', primary_type: 'water', secondary_type: null, cp: 610, level: 25, partner: '@WallaceHoenn' },
    { id: 25, name: 'pikachu', display_name: 'Pikachu', primary_type: 'electric', secondary_type: null, cp: 780, level: 24, partner: '@PalletRed' },
    { id: 4, name: 'charmander', display_name: 'Charmander', primary_type: 'fire', secondary_type: null, cp: 720, level: 20, partner: '@BlazeTrainer' },
    { id: 7, name: 'squirtle', display_name: 'Squirtle', primary_type: 'water', secondary_type: null, cp: 710, level: 20, partner: '@CeruleanMisty' },
    { id: 1, name: 'bulbasaur', display_name: 'Bulbasaur', primary_type: 'grass', secondary_type: 'poison', cp: 715, level: 20, partner: '@CeladonErika' },
    { id: 679, name: 'honedge', display_name: 'Honedge', primary_type: 'steel', secondary_type: 'ghost', cp: 990, level: 28, partner: '@KalosBlade' },
  ],
  rare: [
    { id: 123, name: 'scyther', display_name: 'Scyther', primary_type: 'bug', secondary_type: 'flying', cp: 1380, level: 37, partner: '@BugsyAce' },
    { id: 137, name: 'porygon', display_name: 'Porygon', primary_type: 'normal', secondary_type: null, cp: 1260, level: 36, partner: '@SilphArchitect' },
    { id: 95, name: 'onix', display_name: 'Onix', primary_type: 'rock', secondary_type: 'ground', cp: 1180, level: 35, partner: '@PewterBrock' },
    { id: 117, name: 'seadra', display_name: 'Seadra', primary_type: 'water', secondary_type: null, cp: 1340, level: 37, partner: '@JohtoClair' },
    { id: 658, name: 'greninja', display_name: 'Greninja', primary_type: 'water', secondary_type: 'dark', cp: 1850, level: 42, partner: '@KalosAsh' },
    { id: 448, name: 'lucario', display_name: 'Lucario', primary_type: 'fighting', secondary_type: 'steel', cp: 1890, level: 44, partner: '@AuraRiley' },
    { id: 131, name: 'lapras', display_name: 'Lapras', primary_type: 'water', secondary_type: 'ice', cp: 1740, level: 40, partner: '@LoreleiIce' },
    { id: 282, name: 'gardevoir', display_name: 'Gardevoir', primary_type: 'psychic', secondary_type: 'fairy', cp: 1920, level: 44, partner: '@HoennWally' },
    { id: 197, name: 'umbreon', display_name: 'Umbreon', primary_type: 'dark', secondary_type: null, cp: 1780, level: 42, partner: '@MoonlightRed' },
  ],
  epic: [
    { id: 149, name: 'dragonite', display_name: 'Dragonite', primary_type: 'dragon', secondary_type: 'flying', cp: 2380, level: 50, partner: '@LanceMaster' },
    { id: 445, name: 'garchomp', display_name: 'Garchomp', primary_type: 'dragon', secondary_type: 'ground', cp: 2440, level: 50, partner: '@SinnohChampion' },
    { id: 248, name: 'tyranitar', display_name: 'Tyranitar', primary_type: 'rock', secondary_type: 'dark', cp: 2390, level: 49, partner: '@MtSilverAce' },
    { id: 376, name: 'metagross', display_name: 'Metagross', primary_type: 'steel', secondary_type: 'psychic', cp: 2410, level: 50, partner: '@StevenStone' },
    { id: 373, name: 'salamence', display_name: 'Salamence', primary_type: 'dragon', secondary_type: 'flying', cp: 2360, level: 49, partner: '@DrakeHoenn' },
    { id: 635, name: 'hydreigon', display_name: 'Hydreigon', primary_type: 'dark', secondary_type: 'dragon', cp: 2350, level: 49, partner: '@UnovaIris' },
    { id: 887, name: 'dragapult', display_name: 'Dragapult', primary_type: 'dragon', secondary_type: 'ghost', cp: 2420, level: 50, partner: '@GalarLeon' },
    { id: 637, name: 'volcarona', display_name: 'Volcarona', primary_type: 'bug', secondary_type: 'fire', cp: 2290, level: 48, partner: '@AlderUnova' },
  ],
  legendary: [
    { id: 487, name: 'giratina', display_name: 'Giratina', primary_type: 'ghost', secondary_type: 'dragon', cp: 3150, level: 60, partner: '@DistortionVault' },
    { id: 150, name: 'mewtwo', display_name: 'Mewtwo', primary_type: 'psychic', secondary_type: null, cp: 3080, level: 58, partner: '@CeruleanMystery' },
    { id: 384, name: 'rayquaza', display_name: 'Rayquaza', primary_type: 'dragon', secondary_type: 'flying', cp: 3120, level: 60, partner: '@SkyPillarZinnia' },
    { id: 249, name: 'lugia', display_name: 'Lugia', primary_type: 'psychic', secondary_type: 'flying', cp: 2980, level: 56, partner: '@WhirlIslands' },
    { id: 250, name: 'ho-oh', display_name: 'Ho-Oh', primary_type: 'fire', secondary_type: 'flying', cp: 2990, level: 56, partner: '@BellTowerSage' },
    { id: 791, name: 'solgaleo', display_name: 'Solgaleo', primary_type: 'psychic', secondary_type: 'steel', cp: 3040, level: 58, partner: '@AlolaSunAltar' },
    { id: 792, name: 'lunala', display_name: 'Lunala', primary_type: 'psychic', secondary_type: 'ghost', cp: 3040, level: 58, partner: '@AlolaMoonAltar' },
    { id: 245, name: 'suicune', display_name: 'Suicune', primary_type: 'water', secondary_type: null, cp: 2890, level: 55, partner: '@EusineSeeker' },
    { id: 888, name: 'zacian', display_name: 'Zacian', primary_type: 'fairy', secondary_type: 'steel', cp: 3110, level: 59, partner: '@SlumberingWeald' },
  ],
});

const LEGENDARY_SPECIES_SET = new Set([
  144, 145, 146, 150, 151, 243, 244, 245, 249, 250, 251,
  377, 378, 379, 380, 381, 382, 383, 384, 385, 386,
  480, 481, 482, 483, 484, 485, 486, 487, 488, 491, 493,
  643, 644, 646, 716, 717, 718, 720, 791, 792, 800, 888, 889, 890,
]);

export function inferWonderRarity(pokemon) {
  if (!pokemon) return 'common';
  const explicit = String(pokemon.rarity || '').toLowerCase();
  if (explicit === 'common' || explicit === 'rare' || explicit === 'epic' || explicit === 'legendary') {
    return explicit;
  }
  const sid = Number(pokemon.species_id || pokemon.pokemon_id || 0);
  const cp = Number(pokemon.cp || 0);
  if (LEGENDARY_SPECIES_SET.has(sid) || cp >= 2700) return 'legendary';
  if (cp >= 2150) return 'epic';
  if (cp >= 1250) return 'rare';
  return 'common';
}

export function rollWonderRarityTier(rng = Math.random) {
  const roll = Number(rng());
  if (roll < WONDER_REWARD_ODDS.legendary) return 'legendary';
  if (roll < WONDER_REWARD_ODDS.legendary + WONDER_REWARD_ODDS.epic) return 'epic';
  if (roll < WONDER_REWARD_ODDS.legendary + WONDER_REWARD_ODDS.epic + WONDER_REWARD_ODDS.rare) {
    return 'rare';
  }
  return 'common';
}

export function rollWonderTradePartnerPokemon(
  excludeSpeciesId = 0,
  rng = Math.random,
  options = {}
) {
  const rarity = rollWonderRarityTier(rng);
  const { catalog = null, recentIds = null, discoveredIds = null } = options || {};

  // Full #0001–#1025 National Pokédex Wonder Trade roll with 25-pull anti-repeat cooldown
  if (Array.isArray(catalog) && catalog.length >= 20) {
    const cleanPool = [];
    const seen = new Set();
    for (const row of catalog) {
      const pid = Number(row?.species_id || row?.pokemon_id || row?.id || 0);
      if (!Number.isFinite(pid) || pid < 1 || pid > NATIONAL_DEX_MAX || seen.has(pid)) continue;
      if (pid === Number(excludeSpeciesId)) continue;
      const nm = row?.display_name || row?.name;
      if (!nm) continue;
      seen.add(pid);
      cleanPool.push({ ...row, species_id: pid, display_name: nm });
    }

    if (cleanPool.length > 0) {
      let tierBucket = cleanPool.filter((s) => classifySpeciesExchangeTier(s) === rarity);
      if (tierBucket.length === 0) tierBucket = cleanPool;

      const recentList = Array.isArray(recentIds) ? recentIds : loadRecentWonderSpeciesIds();
      const recentGenSet = new Set(
        recentList.slice(0, 4).map((id) => getGenerationForDexId(id).genNumber)
      );
      const discoveredSet =
        discoveredIds instanceof Set
          ? discoveredIds
          : Array.isArray(discoveredIds)
            ? new Set(discoveredIds.map(Number).filter((n) => n > 0))
            : null;

      const weighted = tierBucket.map((species) => {
        let weight = computeDiscoveryWeight(species.species_id, {
          recentIds: recentList,
          cooldownWindow: WONDER_RECENT_WINDOW,
          cooldownFactor: WONDER_COOLDOWN_FACTOR,
          discoveredIds: discoveredSet,
          undiscoveredBoost: 1.4,
        });
        const genNum = getGenerationForDexId(species.species_id).genNumber;
        if (recentGenSet.size > 0 && !recentGenSet.has(genNum)) {
          weight *= 1.45;
        }
        return { item: species, weight };
      });

      const chosenSpecies = pickWeightedItem(weighted, rng) || tierBucket[0];
      return buildExchangeSpeciesSnapshot(chosenSpecies, rarity, rng);
    }
  }

  // Fallback when catalog is unavailable in synchronous/offline unit tests
  const tierPool = WONDER_POOLS_BY_RARITY[rarity] || WONDER_POOLS_BY_RARITY.common;
  const filtered = tierPool.filter((c) => c.id !== Number(excludeSpeciesId));
  const activePool = filtered.length > 0 ? filtered : tierPool;
  const idx = Math.min(activePool.length - 1, Math.floor(rng() * activePool.length));
  const chosen = activePool[Math.max(0, idx)] || tierPool[0];
  const isShiny = rng() < WONDER_SHINY_CHANCE;
  const cpJitter = Math.round((rng() - 0.5) * 160);
  const shinyBonus = isShiny ? 85 : 0;

  return {
    rarity,
    partnerName: chosen.partner,
    pokemon: {
      pokemon_id: chosen.id,
      species_id: chosen.id,
      name: chosen.name,
      display_name: isShiny ? `Shiny ${chosen.display_name}` : chosen.display_name,
      primary_type: chosen.primary_type,
      secondary_type: chosen.secondary_type,
      cp: Math.max(250, chosen.cp + cpJitter + shinyBonus),
      level: chosen.level,
      rarity,
      is_shiny: isShiny,
      caught_biome: 'Wonder Trade',
      ball_used: 'Link Ball',
      original_trainer: chosen.partner,
      artwork_url: art(chosen.id, isShiny),
      weight_kg: 32.0,
      height_m: 1.2,
      gender: rng() > 0.5 ? 'Male' : 'Female',
    },
  };
}
