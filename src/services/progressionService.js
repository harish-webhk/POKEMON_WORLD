import {
  ACHIEVEMENT_DEFINITIONS,
  COLLECTION_REWARD_SCHEDULE,
  LEVEL_1_STARTERS,
  MILESTONE_SCHEDULE,
  XP_REWARD_TABLE,
} from '../progression/progressionConfig.js';
import {
  applyXpDelta,
  calculateLevelProgress,
  computeMatchXpBreakdown,
  evaluateAchievementProgressList,
  getUtcDayKey,
  getUtcWeekStartKey,
  resolveUnlockedStarterEvolutions,
  selectDeterministicDailyMissions,
  selectDeterministicWeeklyChallenges,
  selectMilestoneRewardChoices,
} from '../progression/xpEngine.js';
import { getAvatarUrl } from '../data/avatars.js';
import { getOrCreateGuestSession, loadGuestSession, updateGuestProfile } from './guestSession.js';
import { isSupabaseConfigured, supabase } from './supabaseClient.js';

export const GUEST_PROGRESSION_STORAGE_KEY = 'pokedraft_guest_progression_v1';
const memoryFallbackStore = new Map();

function getStorage() {
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return {
    getItem: (k) => (memoryFallbackStore.has(k) ? memoryFallbackStore.get(k) : null),
    setItem: (k, v) => memoryFallbackStore.set(k, String(v)),
    removeItem: (k) => memoryFallbackStore.delete(k),
  };
}

function isMissingRpcOrTableError(error) {
  const code = String(error?.code || '');
  const msg = String(error?.message || '').toLowerCase();
  return (
    code === '42883' ||
    code === '42P01' ||
    code === 'PGRST202' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the function')
  );
}

function parseProgressionError(error) {
  const raw = String(error?.message || error || 'Progression error');
  const m = raw.match(/^\[([A-Z0-9_]+)\]\s*(.*)$/);
  if (m) {
    const err = new Error(m[2] || raw);
    err.code = m[1];
    return err;
  }
  const err = new Error(raw);
  if (error?.code) err.code = error.code;
  return err;
}

const KNOWN_POKEMON_LOOKUP = new Map([
  [1, { id: 1, species_id: 1, name: 'bulbasaur', display_name: 'Bulbasaur', primary_type: 'grass', secondary_type: 'poison', base_stat_total: 318, is_legendary: false, is_mythical: false }],
  [2, { id: 2, species_id: 2, name: 'ivysaur', display_name: 'Ivysaur', primary_type: 'grass', secondary_type: 'poison', base_stat_total: 405, is_legendary: false, is_mythical: false }],
  [3, { id: 3, species_id: 3, name: 'venusaur', display_name: 'Venusaur', primary_type: 'grass', secondary_type: 'poison', base_stat_total: 525, is_legendary: false, is_mythical: false }],
  [4, { id: 4, species_id: 4, name: 'charmander', display_name: 'Charmander', primary_type: 'fire', secondary_type: null, base_stat_total: 309, is_legendary: false, is_mythical: false }],
  [5, { id: 5, species_id: 5, name: 'charmeleon', display_name: 'Charmeleon', primary_type: 'fire', secondary_type: null, base_stat_total: 405, is_legendary: false, is_mythical: false }],
  [6, { id: 6, species_id: 6, name: 'charizard', display_name: 'Charizard', primary_type: 'fire', secondary_type: 'flying', base_stat_total: 534, is_legendary: false, is_mythical: false }],
  [7, { id: 7, species_id: 7, name: 'squirtle', display_name: 'Squirtle', primary_type: 'water', secondary_type: null, base_stat_total: 314, is_legendary: false, is_mythical: false }],
  [8, { id: 8, species_id: 8, name: 'wartortle', display_name: 'Wartortle', primary_type: 'water', secondary_type: null, base_stat_total: 405, is_legendary: false, is_mythical: false }],
  [9, { id: 9, species_id: 9, name: 'blastoise', display_name: 'Blastoise', primary_type: 'water', secondary_type: null, base_stat_total: 530, is_legendary: false, is_mythical: false }],
  [25, { id: 25, species_id: 25, name: 'pikachu', display_name: 'Pikachu', primary_type: 'electric', secondary_type: null, base_stat_total: 320, is_legendary: false, is_mythical: false }],
  [26, { id: 26, species_id: 26, name: 'raichu', display_name: 'Raichu', primary_type: 'electric', secondary_type: null, base_stat_total: 485, is_legendary: false, is_mythical: false }],
  [59, { id: 59, species_id: 59, name: 'arcanine', display_name: 'Arcanine', primary_type: 'fire', secondary_type: null, base_stat_total: 555, is_legendary: false, is_mythical: false }],
  [65, { id: 65, species_id: 65, name: 'alakazam', display_name: 'Alakazam', primary_type: 'psychic', secondary_type: null, base_stat_total: 500, is_legendary: false, is_mythical: false }],
  [94, { id: 94, species_id: 94, name: 'gengar', display_name: 'Gengar', primary_type: 'ghost', secondary_type: 'poison', base_stat_total: 500, is_legendary: false, is_mythical: false }],
  [130, { id: 130, species_id: 130, name: 'gyarados', display_name: 'Gyarados', primary_type: 'water', secondary_type: 'flying', base_stat_total: 540, is_legendary: false, is_mythical: false }],
  [133, { id: 133, species_id: 133, name: 'eevee', display_name: 'Eevee', primary_type: 'normal', secondary_type: null, base_stat_total: 325, is_legendary: false, is_mythical: false }],
  [134, { id: 134, species_id: 134, name: 'vaporeon', display_name: 'Vaporeon', primary_type: 'water', secondary_type: null, base_stat_total: 525, is_legendary: false, is_mythical: false }],
  [135, { id: 135, species_id: 135, name: 'jolteon', display_name: 'Jolteon', primary_type: 'electric', secondary_type: null, base_stat_total: 525, is_legendary: false, is_mythical: false }],
  [136, { id: 136, species_id: 136, name: 'flareon', display_name: 'Flareon', primary_type: 'fire', secondary_type: null, base_stat_total: 525, is_legendary: false, is_mythical: false }],
  [143, { id: 143, species_id: 143, name: 'snorlax', display_name: 'Snorlax', primary_type: 'normal', secondary_type: null, base_stat_total: 540, is_legendary: false, is_mythical: false }],
  [144, { id: 144, species_id: 144, name: 'articuno', display_name: 'Articuno', primary_type: 'ice', secondary_type: 'flying', base_stat_total: 580, is_legendary: true, is_mythical: false }],
  [145, { id: 145, species_id: 145, name: 'zapdos', display_name: 'Zapdos', primary_type: 'electric', secondary_type: 'flying', base_stat_total: 580, is_legendary: true, is_mythical: false }],
  [146, { id: 146, species_id: 146, name: 'moltres', display_name: 'Moltres', primary_type: 'fire', secondary_type: 'flying', base_stat_total: 580, is_legendary: true, is_mythical: false }],
  [149, { id: 149, species_id: 149, name: 'dragonite', display_name: 'Dragonite', primary_type: 'dragon', secondary_type: 'flying', base_stat_total: 600, is_legendary: false, is_mythical: false }],
  [150, { id: 150, species_id: 150, name: 'mewtwo', display_name: 'Mewtwo', primary_type: 'psychic', secondary_type: null, base_stat_total: 680, is_legendary: true, is_mythical: false }],
  [151, { id: 151, species_id: 151, name: 'mew', display_name: 'Mew', primary_type: 'psychic', secondary_type: null, base_stat_total: 600, is_legendary: false, is_mythical: true }],
  [212, { id: 212, species_id: 212, name: 'scizor', display_name: 'Scizor', primary_type: 'bug', secondary_type: 'steel', base_stat_total: 500, is_legendary: false, is_mythical: false }],
  [243, { id: 243, species_id: 243, name: 'raikou', display_name: 'Raikou', primary_type: 'electric', secondary_type: null, base_stat_total: 580, is_legendary: true, is_mythical: false }],
  [244, { id: 244, species_id: 244, name: 'entei', display_name: 'Entei', primary_type: 'fire', secondary_type: null, base_stat_total: 580, is_legendary: true, is_mythical: false }],
  [245, { id: 245, species_id: 245, name: 'suicune', display_name: 'Suicune', primary_type: 'water', secondary_type: null, base_stat_total: 580, is_legendary: true, is_mythical: false }],
  [248, { id: 248, species_id: 248, name: 'tyranitar', display_name: 'Tyranitar', primary_type: 'rock', secondary_type: 'dark', base_stat_total: 600, is_legendary: false, is_mythical: false }],
  [249, { id: 249, species_id: 249, name: 'lugia', display_name: 'Lugia', primary_type: 'psychic', secondary_type: 'flying', base_stat_total: 680, is_legendary: true, is_mythical: false }],
  [250, { id: 250, species_id: 250, name: 'ho-oh', display_name: 'Ho-Oh', primary_type: 'fire', secondary_type: 'flying', base_stat_total: 680, is_legendary: true, is_mythical: false }],
  [251, { id: 251, species_id: 251, name: 'celebi', display_name: 'Celebi', primary_type: 'psychic', secondary_type: 'grass', base_stat_total: 600, is_legendary: false, is_mythical: true }],
  [282, { id: 282, species_id: 282, name: 'gardevoir', display_name: 'Gardevoir', primary_type: 'psychic', secondary_type: 'fairy', base_stat_total: 518, is_legendary: false, is_mythical: false }],
  [373, { id: 373, species_id: 373, name: 'salamence', display_name: 'Salamence', primary_type: 'dragon', secondary_type: 'flying', base_stat_total: 600, is_legendary: false, is_mythical: false }],
  [376, { id: 376, species_id: 376, name: 'metagross', display_name: 'Metagross', primary_type: 'steel', secondary_type: 'psychic', base_stat_total: 600, is_legendary: false, is_mythical: false }],
  [377, { id: 377, species_id: 377, name: 'regirock', display_name: 'Regirock', primary_type: 'rock', secondary_type: null, base_stat_total: 580, is_legendary: true, is_mythical: false }],
  [378, { id: 378, species_id: 378, name: 'regice', display_name: 'Regice', primary_type: 'ice', secondary_type: null, base_stat_total: 580, is_legendary: true, is_mythical: false }],
  [379, { id: 379, species_id: 379, name: 'registeel', display_name: 'Registeel', primary_type: 'steel', secondary_type: null, base_stat_total: 580, is_legendary: true, is_mythical: false }],
  [380, { id: 380, species_id: 380, name: 'latias', display_name: 'Latias', primary_type: 'dragon', secondary_type: 'psychic', base_stat_total: 600, is_legendary: true, is_mythical: false }],
  [381, { id: 381, species_id: 381, name: 'latios', display_name: 'Latios', primary_type: 'dragon', secondary_type: 'psychic', base_stat_total: 600, is_legendary: true, is_mythical: false }],
  [382, { id: 382, species_id: 382, name: 'kyogre', display_name: 'Kyogre', primary_type: 'water', secondary_type: null, base_stat_total: 670, is_legendary: true, is_mythical: false }],
  [383, { id: 383, species_id: 383, name: 'groudon', display_name: 'Groudon', primary_type: 'ground', secondary_type: null, base_stat_total: 670, is_legendary: true, is_mythical: false }],
  [384, { id: 384, species_id: 384, name: 'rayquaza', display_name: 'Rayquaza', primary_type: 'dragon', secondary_type: 'flying', base_stat_total: 680, is_legendary: true, is_mythical: false }],
  [448, { id: 448, species_id: 448, name: 'lucario', display_name: 'Lucario', primary_type: 'fighting', secondary_type: 'steel', base_stat_total: 525, is_legendary: false, is_mythical: false }],
  [480, { id: 480, species_id: 480, name: 'uxie', display_name: 'Uxie', primary_type: 'psychic', secondary_type: null, base_stat_total: 580, is_legendary: true, is_mythical: false }],
  [481, { id: 481, species_id: 481, name: 'mesprit', display_name: 'Mesprit', primary_type: 'psychic', secondary_type: null, base_stat_total: 580, is_legendary: true, is_mythical: false }],
  [482, { id: 482, species_id: 482, name: 'azelf', display_name: 'Azelf', primary_type: 'psychic', secondary_type: null, base_stat_total: 580, is_legendary: true, is_mythical: false }],
  [483, { id: 483, species_id: 483, name: 'dialga', display_name: 'Dialga', primary_type: 'steel', secondary_type: 'dragon', base_stat_total: 680, is_legendary: true, is_mythical: false }],
  [484, { id: 484, species_id: 484, name: 'palkia', display_name: 'Palkia', primary_type: 'water', secondary_type: 'dragon', base_stat_total: 680, is_legendary: true, is_mythical: false }],
  [485, { id: 485, species_id: 485, name: 'heatran', display_name: 'Heatran', primary_type: 'fire', secondary_type: 'steel', base_stat_total: 600, is_legendary: true, is_mythical: false }],
  [487, { id: 487, species_id: 487, name: 'giratina-altered', display_name: 'Giratina', primary_type: 'ghost', secondary_type: 'dragon', base_stat_total: 680, is_legendary: true, is_mythical: false }],
  [488, { id: 488, species_id: 488, name: 'cresselia', display_name: 'Cresselia', primary_type: 'psychic', secondary_type: null, base_stat_total: 580, is_legendary: true, is_mythical: false }],
  [493, { id: 493, species_id: 493, name: 'arceus', display_name: 'Arceus', primary_type: 'normal', secondary_type: null, base_stat_total: 720, is_legendary: false, is_mythical: true }],
  [571, { id: 571, species_id: 571, name: 'zoroark', display_name: 'Zoroark', primary_type: 'dark', secondary_type: null, base_stat_total: 510, is_legendary: false, is_mythical: false }],
  [612, { id: 612, species_id: 612, name: 'haxorus', display_name: 'Haxorus', primary_type: 'dragon', secondary_type: null, base_stat_total: 540, is_legendary: false, is_mythical: false }],
  [635, { id: 635, species_id: 635, name: 'hydreigon', display_name: 'Hydreigon', primary_type: 'dark', secondary_type: 'dragon', base_stat_total: 600, is_legendary: false, is_mythical: false }],
  [637, { id: 637, species_id: 637, name: 'volcarona', display_name: 'Volcarona', primary_type: 'bug', secondary_type: 'fire', base_stat_total: 550, is_legendary: false, is_mythical: false }],
  [638, { id: 638, species_id: 638, name: 'cobalion', display_name: 'Cobalion', primary_type: 'steel', secondary_type: 'fighting', base_stat_total: 580, weight_kg: 250.0, height_m: 2.1, is_legendary: true, is_mythical: false }],
  [639, { id: 639, species_id: 639, name: 'terrakion', display_name: 'Terrakion', primary_type: 'rock', secondary_type: 'fighting', base_stat_total: 580, weight_kg: 260.0, height_m: 1.9, is_legendary: true, is_mythical: false }],
  [640, { id: 640, species_id: 640, name: 'virizion', display_name: 'Virizion', primary_type: 'grass', secondary_type: 'fighting', base_stat_total: 580, weight_kg: 200.0, height_m: 2.0, is_legendary: true, is_mythical: false }],
  [641, { id: 641, species_id: 641, name: 'tornadus-incarnate', display_name: 'Tornadus', primary_type: 'flying', secondary_type: null, base_stat_total: 580, is_legendary: true, is_mythical: false }],
  [642, { id: 642, species_id: 642, name: 'thundurus-incarnate', display_name: 'Thundurus', primary_type: 'electric', secondary_type: 'flying', base_stat_total: 580, is_legendary: true, is_mythical: false }],
  [643, { id: 643, species_id: 643, name: 'reshiram', display_name: 'Reshiram', primary_type: 'dragon', secondary_type: 'fire', base_stat_total: 680, is_legendary: true, is_mythical: false }],
  [644, { id: 644, species_id: 644, name: 'zekrom', display_name: 'Zekrom', primary_type: 'dragon', secondary_type: 'electric', base_stat_total: 680, is_legendary: true, is_mythical: false }],
  [645, { id: 645, species_id: 645, name: 'landorus-incarnate', display_name: 'Landorus', primary_type: 'ground', secondary_type: 'flying', base_stat_total: 600, is_legendary: true, is_mythical: false }],
  [647, { id: 647, species_id: 647, name: 'keldeo-ordinary', display_name: 'Keldeo', primary_type: 'water', secondary_type: 'fighting', base_stat_total: 580, is_legendary: false, is_mythical: true }],
  [646, { id: 646, species_id: 646, name: 'kyurem', display_name: 'Kyurem', primary_type: 'dragon', secondary_type: 'ice', base_stat_total: 660, is_legendary: true, is_mythical: false }],
  [658, { id: 658, species_id: 658, name: 'greninja', display_name: 'Greninja', primary_type: 'water', secondary_type: 'dark', base_stat_total: 530, is_legendary: false, is_mythical: false }],
  [681, { id: 681, species_id: 681, name: 'aegislash-shield', display_name: 'Shield Aegislash', primary_type: 'steel', secondary_type: 'ghost', base_stat_total: 500, is_legendary: false, is_mythical: false }],
  [706, { id: 706, species_id: 706, name: 'goodra', display_name: 'Goodra', primary_type: 'dragon', secondary_type: null, base_stat_total: 600, is_legendary: false, is_mythical: false }],
  [716, { id: 716, species_id: 716, name: 'xerneas', display_name: 'Active Xerneas', primary_type: 'fairy', secondary_type: null, base_stat_total: 680, is_legendary: true, is_mythical: false }],
  [717, { id: 717, species_id: 717, name: 'yveltal', display_name: 'Yveltal', primary_type: 'dark', secondary_type: 'flying', base_stat_total: 680, is_legendary: true, is_mythical: false }],
  [718, { id: 718, species_id: 718, name: 'zygarde-50', display_name: 'Zygarde (50% Forme)', primary_type: 'dragon', secondary_type: 'ground', base_stat_total: 600, is_legendary: true, is_mythical: false }],
  [719, { id: 719, species_id: 719, name: 'diancie', display_name: 'Diancie', primary_type: 'rock', secondary_type: 'fairy', base_stat_total: 600, is_legendary: false, is_mythical: true }],
  [784, { id: 784, species_id: 784, name: 'kommo-o', display_name: 'Kommo-o', primary_type: 'dragon', secondary_type: 'fighting', base_stat_total: 600, is_legendary: false, is_mythical: false }],
  [791, { id: 791, species_id: 791, name: 'solgaleo', display_name: 'Solgaleo', primary_type: 'psychic', secondary_type: 'steel', base_stat_total: 680, is_legendary: true, is_mythical: false }],
  [792, { id: 792, species_id: 792, name: 'lunala', display_name: 'Lunala', primary_type: 'psychic', secondary_type: 'ghost', base_stat_total: 680, is_legendary: true, is_mythical: false }],
  [800, { id: 800, species_id: 800, name: 'necrozma', display_name: 'Necrozma', primary_type: 'psychic', secondary_type: null, base_stat_total: 600, is_legendary: true, is_mythical: false }],
  [887, { id: 887, species_id: 887, name: 'dragapult', display_name: 'Dragapult', primary_type: 'dragon', secondary_type: 'ghost', base_stat_total: 600, is_legendary: false, is_mythical: false }],
  [10007, { id: 10007, species_id: 487, name: 'giratina-origin', display_name: 'Origin Giratina', primary_type: 'ghost', secondary_type: 'dragon', base_stat_total: 680, form_classification: 'alternate', is_legendary: true, is_mythical: false }],
  [10022, { id: 10022, species_id: 646, name: 'kyurem-black', display_name: 'Black Kyurem', primary_type: 'dragon', secondary_type: 'ice', base_stat_total: 700, form_classification: 'alternate', is_legendary: true, is_mythical: false }],
  [10023, { id: 10023, species_id: 646, name: 'kyurem-white', display_name: 'White Kyurem', primary_type: 'dragon', secondary_type: 'ice', base_stat_total: 700, form_classification: 'alternate', is_legendary: true, is_mythical: false }],
  [10033, { id: 10033, species_id: 3, name: 'venusaur-mega', display_name: 'Mega Venusaur', primary_type: 'grass', secondary_type: 'poison', base_stat_total: 625, form_classification: 'mega', is_legendary: false, is_mythical: false }],
  [10034, { id: 10034, species_id: 6, name: 'charizard-mega-x', display_name: 'Mega Charizard X', primary_type: 'fire', secondary_type: 'dragon', base_stat_total: 634, form_classification: 'mega', is_legendary: false, is_mythical: false }],
  [10035, { id: 10035, species_id: 6, name: 'charizard-mega-y', display_name: 'Mega Charizard Y', primary_type: 'fire', secondary_type: 'flying', base_stat_total: 634, form_classification: 'mega', is_legendary: false, is_mythical: false }],
  [10036, { id: 10036, species_id: 9, name: 'blastoise-mega', display_name: 'Mega Blastoise', primary_type: 'water', secondary_type: null, base_stat_total: 630, form_classification: 'mega', is_legendary: false, is_mythical: false }],
  [10041, { id: 10041, species_id: 130, name: 'gyarados-mega', display_name: 'Mega Gyarados', primary_type: 'water', secondary_type: 'dark', base_stat_total: 640, form_classification: 'mega', is_legendary: false, is_mythical: false }],
  [10049, { id: 10049, species_id: 248, name: 'tyranitar-mega', display_name: 'Mega Tyranitar', primary_type: 'rock', secondary_type: 'dark', base_stat_total: 700, form_classification: 'mega', is_legendary: false, is_mythical: false }],
  [10058, { id: 10058, species_id: 445, name: 'garchomp-mega', display_name: 'Mega Garchomp', primary_type: 'dragon', secondary_type: 'ground', base_stat_total: 700, form_classification: 'mega', is_legendary: false, is_mythical: false }],
  [10059, { id: 10059, species_id: 448, name: 'lucario-mega', display_name: 'Mega Lucario', primary_type: 'fighting', secondary_type: 'steel', base_stat_total: 625, form_classification: 'mega', is_legendary: false, is_mythical: false }],
  [10076, { id: 10076, species_id: 376, name: 'metagross-mega', display_name: 'Mega Metagross', primary_type: 'steel', secondary_type: 'psychic', base_stat_total: 700, form_classification: 'mega', is_legendary: false, is_mythical: false }],
  [10078, { id: 10078, species_id: 383, name: 'groudon-primal', display_name: 'Primal Groudon', primary_type: 'ground', secondary_type: 'fire', base_stat_total: 770, form_classification: 'battle-only', is_legendary: true, is_mythical: false }],
  [10089, { id: 10089, species_id: 373, name: 'salamence-mega', display_name: 'Mega Salamence', primary_type: 'dragon', secondary_type: 'flying', base_stat_total: 700, form_classification: 'mega', is_legendary: false, is_mythical: false }],
  [10100, { id: 10100, species_id: 26, name: 'raichu-alola', display_name: 'Alolan Raichu', primary_type: 'electric', secondary_type: 'psychic', base_stat_total: 485, form_classification: 'regional', is_legendary: false, is_mythical: false }],
  [10120, { id: 10120, species_id: 718, name: 'zygarde-complete', display_name: 'Complete Zygarde', primary_type: 'dragon', secondary_type: 'ground', base_stat_total: 708, form_classification: 'battle-only', is_legendary: true, is_mythical: false }],
  [10155, { id: 10155, species_id: 800, name: 'necrozma-dusk', display_name: 'Dusk Mane Necrozma', primary_type: 'psychic', secondary_type: 'steel', base_stat_total: 680, form_classification: 'alternate', is_legendary: true, is_mythical: false }],
  [10156, { id: 10156, species_id: 800, name: 'necrozma-dawn', display_name: 'Dawn Wings Necrozma', primary_type: 'psychic', secondary_type: 'ghost', base_stat_total: 680, form_classification: 'alternate', is_legendary: true, is_mythical: false }],
  [10157, { id: 10157, species_id: 800, name: 'necrozma-ultra', display_name: 'Ultra Necrozma', primary_type: 'psychic', secondary_type: 'dragon', base_stat_total: 754, form_classification: 'battle-only', is_legendary: true, is_mythical: false }],
  [10181, { id: 10181, species_id: 718, name: 'zygarde-10', display_name: '10% Zygarde', primary_type: 'dragon', secondary_type: 'ground', base_stat_total: 486, form_classification: 'alternate', is_legendary: true, is_mythical: false }],
  [10188, { id: 10188, species_id: 888, name: 'zacian-crowned', display_name: 'Crowned Zacian', primary_type: 'fairy', secondary_type: 'steel', base_stat_total: 700, form_classification: 'battle-only', is_legendary: true, is_mythical: false }],
]);

function artworkUrlForId(id) {
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png`;
}

export function hydratePokemonSummary(pokemonId, override = null) {
  const numId = Number(pokemonId);
  const base = KNOWN_POKEMON_LOOKUP.get(numId) || override || {
    id: numId,
    species_id: numId,
    name: `pokemon-${numId}`,
    display_name: `Pokémon #${numId}`,
    primary_type: 'normal',
    secondary_type: null,
    base_stat_total: 480,
    is_legendary: false,
    is_mythical: false,
  };
  return {
    ...base,
    official_artwork_url: base.official_artwork_url || artworkUrlForId(numId),
    front_default_sprite:
      base.front_default_sprite ||
      `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${numId}.png`,
  };
}

function createInitialGuestProgressionState(guestId) {
  const trainerCode = `TRN-${String(guestId || 'GUEST')
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(-6)
    .toUpperCase()
    .padStart(6, '0')}`;

  return {
    guestId,
    trainer_code: trainerCode,
    level: 1,
    total_xp: 0,
    starter_pokemon_id: null,
    starter_selected_at: null,
    wins: 0,
    losses: 0,
    draws: 0,
    matches_played: 0,
    online_matches: 0,
    pokedraft_matches: 0,
    pokeauction_wins: 0,
    arena2d_matches: 0,
    pokedex_inspections_count: 0,
    scale_correct_total: 0,
    last_match_at: null,
    collection: [],
    milestones: [],
    dailyByDay: {},
    weeklyByWeek: {},
    distinctEvents: {},
    achievements: {},
    ledger: [],
    abuseLogs: [],
  };
}

export function loadGuestProgressionStore() {
  const guest = loadGuestSession() || getOrCreateGuestSession();
  const guestId = guest.id;
  const storage = getStorage();
  try {
    const raw = storage.getItem(GUEST_PROGRESSION_STORAGE_KEY);
    if (!raw) {
      const created = createInitialGuestProgressionState(guestId);
      saveGuestProgressionStore(created);
      return created;
    }
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.guestId !== guestId) {
      const fresh = createInitialGuestProgressionState(guestId);
      saveGuestProgressionStore(fresh);
      return fresh;
    }
    return parsed;
  } catch {
    return createInitialGuestProgressionState(guestId);
  }
}

export function saveGuestProgressionStore(state) {
  const storage = getStorage();
  try {
    storage.setItem(GUEST_PROGRESSION_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
  return state;
}

export function clearGuestProgressionStore() {
  const storage = getStorage();
  try {
    storage.removeItem(GUEST_PROGRESSION_STORAGE_KEY);
  } catch {
    // ignore
  }
}

function ensurePeriodMissionsLocal(store) {
  const utcDay = getUtcDayKey();
  const utcWeek = getUtcWeekStartKey();

  if (!Array.isArray(store.dailyByDay[utcDay]) || store.dailyByDay[utcDay].length < 3) {
    store.dailyByDay[utcDay] = selectDeterministicDailyMissions(store.guestId, utcDay).map((m) => ({
      mission_key: m.missionKey,
      utc_day: m.utcDay,
      title: m.title,
      description: m.description,
      metric: m.metric,
      target: m.target,
      xp_reward: m.xpReward,
      progress: 0,
      is_completed: false,
      completed_at: null,
      claimed_at: null,
    }));
  }

  if (!Array.isArray(store.weeklyByWeek[utcWeek]) || store.weeklyByWeek[utcWeek].length < 3) {
    store.weeklyByWeek[utcWeek] = selectDeterministicWeeklyChallenges(store.guestId, utcWeek).map((c) => ({
      challenge_key: c.challengeKey,
      utc_week_start: c.utcWeekStart,
      title: c.title,
      description: c.description,
      metric: c.metric,
      target: c.target,
      xp_reward: c.xpReward,
      progress: 0,
      is_completed: false,
      completed_at: null,
      claimed_at: null,
    }));
  }
}

async function syncMilestonesAndEvolutionsLocal(store) {
  const ownedIds = new Set(store.collection.map((c) => Number(c.pokemon_id)));

  // 1. Unlock canonical starter evolutions matching trainer level
  if (store.starter_pokemon_id) {
    const unlockedStages = resolveUnlockedStarterEvolutions({
      starterPokemonId: store.starter_pokemon_id,
      level: store.level,
    });
    for (const stage of unlockedStages) {
      if (!ownedIds.has(stage.pokemonId)) {
        const meta = hydratePokemonSummary(stage.pokemonId);
        store.collection.unshift({
          pokemon_id: stage.pokemonId,
          unlock_source: 'evolution',
          is_starter: false,
          milestone_level: stage.unlockLevel,
          unlocked_at: new Date().toISOString(),
          ...meta,
        });
        ownedIds.add(stage.pokemonId);
      }
    }
  }

  // 2. Unlock non-mystery Collection Roadmap rewards earned by current level
  for (const item of COLLECTION_REWARD_SCHEDULE) {
    if (item.isMystery || !Number.isInteger(item.pokemonId) || store.level < item.requiredLevel) {
      continue;
    }
    if (!ownedIds.has(item.pokemonId)) {
      store.collection.unshift({
        pokemon_id: item.pokemonId,
        species_id: item.speciesId,
        name: item.name,
        display_name: item.displayName,
        primary_type: item.primaryType,
        secondary_type: item.secondaryType,
        base_stat_total: item.bst,
        form_classification: item.formClassification || 'default',
        is_legendary: Boolean(item.isLegendary),
        is_mythical: Boolean(item.isMythical),
        official_artwork_url: item.artworkUrl,
        front_default_sprite: `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${item.pokemonId}.png`,
        unlock_source: 'collection_roadmap',
        is_starter: false,
        milestone_level: item.requiredLevel,
        rarity_tier: item.rarityTier,
        metadata: { reward_id: item.rewardId, category: item.category },
        unlocked_at: new Date().toISOString(),
      });
      ownedIds.add(item.pokemonId);
    }
  }

  // 3. Process Milestone Schedule (levels 2..100)
  for (const ms of MILESTONE_SCHEDULE) {
    if (ms.level === 1 || store.level < ms.level) continue;
    const existing = store.milestones.find((m) => m.milestone_level === ms.level);
    if (existing) continue;

    if (ms.kind === 'ultimate_mystery' || ms.level === 100) {
      const { resolveVaultRewardForUnlockedLevel } = await import('../progression/mysteryVaultResolver.js');
      const revealed = resolveVaultRewardForUnlockedLevel(100, store.level);
      if (revealed) {
        store.milestones.push({
          milestone_level: 100,
          tier_key: 'ultimate_mystery',
          option_pokemon_ids: [revealed.pokemonId],
          selected_pokemon_id: revealed.pokemonId,
          status: 'claimed',
          unlocked_at: new Date().toISOString(),
          claimed_at: new Date().toISOString(),
          options_detail: [{
            id: revealed.pokemonId,
            display_name: revealed.displayName,
            primary_type: revealed.primaryType,
            secondary_type: revealed.secondaryType,
            base_stat_total: revealed.bst,
            official_artwork_url: revealed.artworkUrl,
            is_legendary: revealed.isLegendary,
            is_mythical: revealed.isMythical,
          }],
        });
        if (!ownedIds.has(revealed.pokemonId)) {
          store.collection.unshift({
            pokemon_id: revealed.pokemonId,
            species_id: revealed.speciesId,
            name: revealed.name,
            display_name: revealed.displayName,
            primary_type: revealed.primaryType,
            secondary_type: revealed.secondaryType,
            base_stat_total: revealed.bst,
            form_classification: revealed.formClassification,
            is_legendary: revealed.isLegendary,
            is_mythical: revealed.isMythical,
            official_artwork_url: revealed.artworkUrl,
            front_default_sprite: revealed.spriteUrl,
            unlock_source: 'level_100',
            is_starter: false,
            milestone_level: 100,
            rarity_tier: revealed.rarityTier,
            metadata: { reward_id: revealed.rewardId, title_tag: revealed.titleTag },
            unlocked_at: new Date().toISOString(),
          });
          ownedIds.add(revealed.pokemonId);
        }
      }
    } else if (ms.kind === 'mystery') {
      store.milestones.push({
        milestone_level: ms.level,
        tier_key: 'mystery',
        option_pokemon_ids: [],
        selected_pokemon_id: null,
        status: 'pending',
        unlocked_at: new Date().toISOString(),
        claimed_at: null,
        options_detail: [],
      });
    } else if (ms.kind === 'direct_collection') {
      const targetId = ms.fallbackIds?.[0] || null;
      store.milestones.push({
        milestone_level: ms.level,
        tier_key: 'direct_collection',
        option_pokemon_ids: targetId ? [targetId] : [],
        selected_pokemon_id: targetId,
        status: 'claimed',
        unlocked_at: new Date().toISOString(),
        claimed_at: new Date().toISOString(),
        options_detail: targetId ? [hydratePokemonSummary(targetId)] : [],
      });
    } else {
      const choices = selectMilestoneRewardChoices({
        milestoneLevel: ms.level,
        ownedIds: [...ownedIds],
        excludeIds: [493, 10117, 445, 10075, 10077, 10079],
        catalogue: [...KNOWN_POKEMON_LOOKUP.values()],
        seed: store.guestId,
      });
      store.milestones.push({
        milestone_level: ms.level,
        tier_key: ms.tier,
        option_pokemon_ids: choices,
        selected_pokemon_id: null,
        status: 'pending',
        unlocked_at: new Date().toISOString(),
        claimed_at: null,
        options_detail: choices.map((id) => hydratePokemonSummary(id)),
      });
    }
  }
}

async function grantLocalXpInternal(store, { eventType, sourceMode, matchRef, idempotencyKey, xpAmount, metadata = {} }) {
  if (store.ledger.some((l) => l.idempotency_key === idempotencyKey)) {
    return { duplicate: true, xp_awarded: 0, level_before: store.level, level_after: store.level };
  }

  const delta = applyXpDelta(store.total_xp, xpAmount);
  store.total_xp += delta.xpAwarded;
  store.level = delta.levelAfter;
  store.ledger.unshift({
    id: `gl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    event_type: eventType,
    source_mode: sourceMode,
    match_ref: matchRef,
    idempotency_key: idempotencyKey,
    xp_amount: delta.xpAwarded,
    level_before: delta.levelBefore,
    level_after: delta.levelAfter,
    metadata,
    created_at: new Date().toISOString(),
  });
  store.ledger = store.ledger.slice(0, 50);

  if (delta.leveledUp) {
    await syncMilestonesAndEvolutionsLocal(store);
  }

  return {
    duplicate: false,
    xp_awarded: delta.xpAwarded,
    level_before: delta.levelBefore,
    level_after: delta.levelAfter,
    leveled_up: delta.leveledUp,
    crossed_milestones: delta.crossedMilestones,
  };
}

async function syncAchievementsLocal(store) {
  const unlockedNow = [];
  const prevMap = new Map(Object.entries(store.achievements || {}));
  const evaluated = evaluateAchievementProgressList({
    progression: store,
    collection: store.collection,
    unlockedMap: prevMap,
  });

  for (const item of evaluated) {
    const prev = prevMap.get(item.id);
    if (item.isUnlocked && !prev?.unlocked_at) {
      store.achievements[item.id] = {
        progress: item.target,
        xp_awarded: item.xpReward,
        unlocked_at: new Date().toISOString(),
      };
      await grantLocalXpInternal(store, {
        eventType: 'achievement',
        sourceMode: 'achievement',
        matchRef: item.id,
        idempotencyKey: `ach:${item.id}`,
        xpAmount: item.xpReward,
        metadata: { achievement_name: item.name },
      });
      unlockedNow.push({ id: item.id, name: item.name, xp_reward: item.xpReward });
    } else {
      store.achievements[item.id] = {
        progress: item.progress,
        xp_awarded: prev?.xp_awarded || 0,
        unlocked_at: prev?.unlocked_at || null,
      };
    }
  }
  return unlockedNow;
}

function buildMaskedCollectionRoadmap(store) {
  const level = Number(store.level || 1);
  const byId = new Map((store.collection || []).map((c) => [Number(c.pokemon_id), c]));

  return COLLECTION_REWARD_SCHEDULE.map((item) => {
    const msRow = (store.milestones || []).find((m) => m.milestone_level === item.requiredLevel);
    if (!item.isMystery) {
      const ownedEntry = byId.get(Number(item.pokemonId));
      return {
        reward_id: item.rewardId,
        required_level: item.requiredLevel,
        reward_category: item.category,
        rarity_tier: item.rarityTier,
        is_mystery: false,
        is_ultimate_mystery: false,
        pokemon_id: item.pokemonId,
        species_id: item.speciesId,
        name: item.name,
        display_name: item.displayName,
        primary_type: item.primaryType,
        secondary_type: item.secondaryType,
        base_stat_total: item.bst,
        form_classification: item.formClassification || 'default',
        official_artwork_url: item.artworkUrl,
        is_legendary: Boolean(item.isLegendary),
        is_mythical: Boolean(item.isMythical),
        is_owned: Boolean(ownedEntry),
        level_reached: level >= item.requiredLevel,
        milestone_status: ownedEntry ? 'claimed' : msRow?.status || 'locked',
      };
    }

    const claimedPid = msRow?.status === 'claimed' ? Number(msRow.selected_pokemon_id) : null;
    const unlockedEntry = claimedPid ? byId.get(claimedPid) : null;
    if (unlockedEntry) {
      return {
        reward_id: item.rewardId,
        required_level: item.requiredLevel,
        reward_category: unlockedEntry.metadata?.title_tag || item.category,
        rarity_tier: unlockedEntry.rarity_tier || item.rarityTier,
        is_mystery: true,
        is_ultimate_mystery: Boolean(item.isUltimateMystery),
        pokemon_id: unlockedEntry.pokemon_id,
        species_id: unlockedEntry.species_id,
        name: unlockedEntry.name,
        display_name: unlockedEntry.display_name,
        primary_type: unlockedEntry.primary_type,
        secondary_type: unlockedEntry.secondary_type,
        base_stat_total: unlockedEntry.base_stat_total,
        form_classification: unlockedEntry.form_classification || 'default',
        official_artwork_url: unlockedEntry.official_artwork_url,
        is_legendary: Boolean(unlockedEntry.is_legendary),
        is_mythical: Boolean(unlockedEntry.is_mythical),
        is_owned: true,
        level_reached: level >= item.requiredLevel,
        milestone_status: 'claimed',
      };
    }

    return {
      reward_id: item.rewardId,
      required_level: item.requiredLevel,
      reward_category: item.category,
      rarity_tier: 'mystery',
      is_mystery: true,
      is_ultimate_mystery: Boolean(item.isUltimateMystery),
      mystery_label: item.mysteryLabel || 'MYSTERY POKÉMON',
      mystery_subtitle: item.mysterySubtitle || '???',
      pokemon_id: null,
      species_id: null,
      name: null,
      display_name: item.mysteryLabel || 'MYSTERY POKÉMON',
      primary_type: null,
      secondary_type: null,
      base_stat_total: null,
      form_classification: null,
      official_artwork_url: null,
      is_legendary: false,
      is_mythical: false,
      is_owned: false,
      level_reached: level >= item.requiredLevel,
      milestone_status: level >= item.requiredLevel ? msRow?.status || 'pending' : 'locked',
    };
  });
}

async function buildGuestProgressionBundle(store) {
  const utcDay = getUtcDayKey();
  const utcWeek = getUtcWeekStartKey();
  ensurePeriodMissionsLocal(store);
  await syncMilestonesAndEvolutionsLocal(store);
  await syncAchievementsLocal(store);
  saveGuestProgressionStore(store);

  const guest = loadGuestSession();
  const levelStats = calculateLevelProgress(store.total_xp);
  store.level = levelStats.level;
  const achievementsList = ACHIEVEMENT_DEFINITIONS.map((def) => {
    const rec = store.achievements[def.id] || {};
    return {
      ...def,
      condition_label: def.conditionLabel,
      xp_reward: def.xpReward,
      progress: rec.progress ?? 0,
      xp_awarded: rec.xp_awarded ?? 0,
      unlocked_at: rec.unlocked_at || null,
      is_unlocked: Boolean(rec.unlocked_at),
    };
  });

  return {
    isGuestLocal: true,
    serverMigrationMissing: false,
    profile: {
      id: guest?.id || store.guestId,
      display_name: guest?.displayName || 'Trainer_4821',
      username: null,
      avatar_key: guest?.avatarKey || 'pikachu',
      avatar_url: guest?.avatarUrl || getAvatarUrl('pikachu'),
    },
    progression: {
      ...store,
      level: levelStats.level,
      total_xp: levelStats.totalXp,
    },
    collection: store.collection,
    collectionRoadmap: buildMaskedCollectionRoadmap(store),
    milestones: [...store.milestones].sort((a, b) => a.milestone_level - b.milestone_level),
    dailyMissions: store.dailyByDay[utcDay] || [],
    weeklyChallenges: store.weeklyByWeek[utcWeek] || [],
    achievements: achievementsList,
    recentLedger: store.ledger.slice(0, 30),
    serverUtcNow: new Date().toISOString(),
  };
}

/**
 * Normalizes Supabase or local guest bundle into consistent UI shape.
 */
export function normalizeProgressionBundle(raw) {
  if (!raw) return null;
  const prog = raw.progression || {};
  const levelInfo = calculateLevelProgress(prog.total_xp ?? prog.totalXp ?? 0);
  return {
    ...raw,
    progression: {
      ...prog,
      level: levelInfo.level,
      total_xp: levelInfo.totalXp,
      xpIntoLevel: levelInfo.xpIntoLevel,
      xpForNextLevel: levelInfo.xpForNextLevel,
      xpToNextLevel: levelInfo.xpToNextLevel,
      progressPercent: levelInfo.progressPercent,
      isMaxLevel: levelInfo.isMaxLevel,
    },
    collection: Array.isArray(raw.collection) ? raw.collection : [],
    collectionRoadmap: Array.isArray(raw.collectionRoadmap) ? raw.collectionRoadmap : [],
    milestones: Array.isArray(raw.milestones) ? raw.milestones : [],
    dailyMissions: Array.isArray(raw.dailyMissions) ? raw.dailyMissions : [],
    weeklyChallenges: Array.isArray(raw.weeklyChallenges) ? raw.weeklyChallenges : [],
    achievements: Array.isArray(raw.achievements) ? raw.achievements : [],
    recentLedger: Array.isArray(raw.recentLedger) ? raw.recentLedger : [],
  };
}

export async function fetchTrainerProgressionBundle({ isAuthenticated = false } = {}) {
  if (isAuthenticated && isSupabaseConfigured() && supabase) {
    const { data, error } = await supabase.rpc('get_trainer_progression_bundle');
    if (!error && data) {
      return normalizeProgressionBundle({ ...data, isGuestLocal: false });
    }
    if (error && !isMissingRpcOrTableError(error)) {
      throw parseProgressionError(error);
    }
    if (error && isMissingRpcOrTableError(error)) {
      const store = loadGuestProgressionStore();
      return normalizeProgressionBundle({
        ...(await buildGuestProgressionBundle(store)),
        isGuestLocal: false,
        serverMigrationMissing: true,
      });
    }
  }
  const store = loadGuestProgressionStore();
  return normalizeProgressionBundle(await buildGuestProgressionBundle(store));
}

export async function selectStarterPokemon({ pokemonId, isAuthenticated = false } = {}) {
  const pid = Number(pokemonId);
  if (isAuthenticated && isSupabaseConfigured() && supabase) {
    const { data, error } = await supabase.rpc('select_starter_pokemon', { p_pokemon_id: pid });
    if (!error && data) {
      return normalizeProgressionBundle({ ...data, isGuestLocal: false });
    }
    if (error && !isMissingRpcOrTableError(error)) {
      throw parseProgressionError(error);
    }
  }

  const starter = LEVEL_1_STARTERS.find((s) => s.id === pid);
  if (!starter) {
    throw new Error('Only Charmander, Squirtle, Bulbasaur, or Pikachu may be chosen as starter.');
  }
  const store = loadGuestProgressionStore();
  if (store.starter_pokemon_id) {
    throw new Error('Starter Pokémon has already been permanently selected.');
  }
  store.starter_pokemon_id = pid;
  store.starter_selected_at = new Date().toISOString();
  const meta = hydratePokemonSummary(pid);
  if (!store.collection.some((c) => Number(c.pokemon_id) === pid)) {
    store.collection.unshift({
      pokemon_id: pid,
      unlock_source: 'starter',
      is_starter: true,
      milestone_level: 1,
      unlocked_at: new Date().toISOString(),
      ...meta,
    });
  }
  store.milestones.push({
    milestone_level: 1,
    tier_key: 'starter',
    option_pokemon_ids: [4, 7, 1, 25],
    selected_pokemon_id: pid,
    status: 'claimed',
    unlocked_at: new Date().toISOString(),
    claimed_at: new Date().toISOString(),
  });
  updateGuestProfile({
    avatarKey: starter.avatarKey,
    avatarUrl: starter.artworkUrl,
  });
  return normalizeProgressionBundle(await buildGuestProgressionBundle(store));
}

export async function claimMilestoneReward({ milestoneLevel, chosenPokemonId, isAuthenticated = false } = {}) {
  const mLvl = Number(milestoneLevel);
  const chosenId = Number(chosenPokemonId);
  if (isAuthenticated && isSupabaseConfigured() && supabase) {
    // Fast path (Migration 061): lightweight delta RPC (~500 bytes, single DB transaction)
    const fastRes = await supabase.rpc('claim_milestone_fast', {
      p_milestone_level: mLvl,
      p_chosen_pokemon_id: chosenId,
    });
    if (!fastRes.error && fastRes.data) {
      return {
        fastDelta: true,
        duplicate: Boolean(fastRes.data.duplicate),
        milestone_level: Number(fastRes.data.milestone_level ?? mLvl),
        selected_pokemon_id: Number(fastRes.data.selected_pokemon_id ?? chosenId),
        claimed_at: fastRes.data.claimed_at || new Date().toISOString(),
        unlocked_pokemon: fastRes.data.unlocked_pokemon || null,
      };
    }
    if (fastRes.error && !isMissingRpcOrTableError(fastRes.error)) {
      throw parseProgressionError(fastRes.error);
    }

    // Backwards-compatible fallback if Migration 061 has not been run yet
    const { data, error } = await supabase.rpc('claim_milestone_reward', {
      p_milestone_level: mLvl,
      p_chosen_pokemon_id: chosenId,
    });
    if (!error && data) {
      return normalizeProgressionBundle({ ...data, isGuestLocal: false });
    }
    if (error && !isMissingRpcOrTableError(error)) {
      throw parseProgressionError(error);
    }
  }

  const store = loadGuestProgressionStore();
  const ms = store.milestones.find((m) => m.milestone_level === mLvl);
  if (!ms) throw new Error(`Milestone level ${mLvl} is not unlocked yet.`);
  if (ms.status === 'claimed') throw new Error(`Milestone level ${mLvl} has already been claimed.`);
  if (!ms.option_pokemon_ids.includes(chosenId)) {
    throw new Error('Chosen Pokémon is not one of the 3 unlocked milestone options.');
  }

  ms.selected_pokemon_id = chosenId;
  ms.status = 'claimed';
  ms.claimed_at = new Date().toISOString();

  if (!store.collection.some((c) => Number(c.pokemon_id) === chosenId)) {
    const meta = hydratePokemonSummary(chosenId);
    store.collection.unshift({
      pokemon_id: chosenId,
      unlock_source: 'milestone',
      is_starter: false,
      milestone_level: mLvl,
      unlocked_at: new Date().toISOString(),
      ...meta,
    });
  }

  return normalizeProgressionBundle(await buildGuestProgressionBundle(store));
}

export async function revealMysteryMilestoneReward({ milestoneLevel, isAuthenticated = false } = {}) {
  const mLvl = Number(milestoneLevel);
  if (isAuthenticated && isSupabaseConfigured() && supabase) {
    const { data, error } = await supabase.rpc('reveal_mystery_milestone', {
      p_milestone_level: mLvl,
    });
    if (!error && data) {
      return {
        ...data,
        bundle: data.bundle ? normalizeProgressionBundle({ ...data.bundle, isGuestLocal: false }) : null,
      };
    }
    if (error && !isMissingRpcOrTableError(error)) {
      throw parseProgressionError(error);
    }
  }

  const store = loadGuestProgressionStore();
  const levelStats = calculateLevelProgress(store.total_xp);
  store.level = levelStats.level;
  if (store.level < mLvl) {
    throw new Error(`Reach Trainer Level ${mLvl} before unlocking this mystery reward.`);
  }

  const { resolveVaultRewardForUnlockedLevel } = await import('../progression/mysteryVaultResolver.js');
  const revealed = resolveVaultRewardForUnlockedLevel(mLvl, store.level);
  if (!revealed) {
    throw new Error(`Level ${mLvl} is not a configured mystery milestone.`);
  }

  await syncMilestonesAndEvolutionsLocal(store);
  let ms = store.milestones.find((m) => m.milestone_level === mLvl);
  const alreadyRevealed = Boolean(ms?.status === 'claimed' && ms?.selected_pokemon_id);

  if (!ms) {
    ms = {
      milestone_level: mLvl,
      tier_key: mLvl === 100 ? 'ultimate_mystery' : 'mystery',
      option_pokemon_ids: [revealed.pokemonId],
      selected_pokemon_id: revealed.pokemonId,
      status: 'claimed',
      unlocked_at: new Date().toISOString(),
      claimed_at: new Date().toISOString(),
    };
    store.milestones.push(ms);
  } else {
    ms.option_pokemon_ids = [revealed.pokemonId];
    ms.selected_pokemon_id = revealed.pokemonId;
    ms.status = 'claimed';
    ms.claimed_at = ms.claimed_at || new Date().toISOString();
  }

  if (!store.collection.some((c) => Number(c.pokemon_id) === revealed.pokemonId)) {
    store.collection.unshift({
      pokemon_id: revealed.pokemonId,
      species_id: revealed.speciesId,
      name: revealed.name,
      display_name: revealed.displayName,
      primary_type: revealed.primaryType,
      secondary_type: revealed.secondaryType,
      base_stat_total: revealed.bst,
      form_classification: revealed.formClassification,
      is_legendary: revealed.isLegendary,
      is_mythical: revealed.isMythical,
      official_artwork_url: revealed.artworkUrl,
      front_default_sprite: revealed.spriteUrl,
      unlock_source: mLvl === 100 ? 'level_100' : 'mystery_reward',
      is_starter: false,
      milestone_level: mLvl,
      rarity_tier: revealed.rarityTier,
      metadata: { reward_id: revealed.rewardId, title_tag: revealed.titleTag },
      unlocked_at: new Date().toISOString(),
    });
  }

  const bundle = normalizeProgressionBundle(await buildGuestProgressionBundle(store));
  return {
    revealed: true,
    already_revealed: alreadyRevealed,
    revealed_pokemon: {
      reward_id: revealed.rewardId,
      required_level: mLvl,
      pokemon_id: revealed.pokemonId,
      species_id: revealed.speciesId,
      name: revealed.name,
      display_name: revealed.displayName,
      primary_type: revealed.primaryType,
      secondary_type: revealed.secondaryType,
      base_stat_total: revealed.bst,
      form_classification: revealed.formClassification,
      official_artwork_url: revealed.artworkUrl,
      front_default_sprite: revealed.spriteUrl,
      is_legendary: revealed.isLegendary,
      is_mythical: revealed.isMythical,
      rarity_tier: revealed.rarityTier,
      category_label: revealed.category,
      title_tag: revealed.titleTag,
    },
    bundle,
  };
}

export async function equipCollectionAvatar({ pokemonId, pokemonName = null, isAuthenticated = false } = {}) {
  const pid = Number(pokemonId);
  if (!Number.isInteger(pid) || pid <= 0) {
    throw new Error('Select a valid unlocked Pokémon from your collection.');
  }

  if (isAuthenticated && isSupabaseConfigured() && supabase) {
    const { data, error } = await supabase.rpc('equip_collection_avatar', {
      p_pokemon_id: pid,
    });
    if (!error && data) return data;
    if (error && !isMissingRpcOrTableError(error)) {
      throw parseProgressionError(error);
    }
  }

  const store = loadGuestProgressionStore();
  const owned = store.collection.find((c) => Number(c.pokemon_id) === pid);
  if (!owned) {
    throw new Error('Unlock this Pokémon before equipping it as your avatar.');
  }
  const currentLvl = calculateLevelProgress(store.total_xp).level;
  if (owned.milestone_level && currentLvl < Number(owned.milestone_level)) {
    throw new Error(`Reach Trainer Level ${owned.milestone_level} before equipping this Pokémon.`);
  }
  if (owned.unlock_source === 'mystery_reward' || owned.unlock_source === 'level_100') {
    const reqLvl = Number(owned.milestone_level || (owned.unlock_source === 'level_100' ? 100 : 0));
    const claimedMystery = store.milestones.find(
      (m) => Number(m.milestone_level) === reqLvl && m.status === 'claimed' && Number(m.selected_pokemon_id) === pid
    );
    if (!claimedMystery) {
      throw new Error('Reveal and unlock this Mystery Pokémon reward before equipping it.');
    }
  }
  const key = owned.name || pokemonName || 'pikachu';
  const nextAvatarUrl = owned.official_artwork_url || artworkUrlForId(pid);
  updateGuestProfile({
    avatarKey: key,
    avatarUrl: nextAvatarUrl,
  });
  return {
    avatar_key: key,
    avatar_url: nextAvatarUrl,
  };
}

export async function claimDailyMissionReward({ missionKey, isAuthenticated = false } = {}) {
  if (isAuthenticated && isSupabaseConfigured() && supabase) {
    // Fast path (Migration 061): atomic single-transaction delta RPC (~250 bytes)
    const fastRes = await supabase.rpc('claim_daily_mission_fast', {
      p_mission_key: missionKey,
    });
    if (!fastRes.error && fastRes.data) {
      return {
        fastDelta: true,
        duplicate: Boolean(fastRes.data.duplicate),
        mission_key: fastRes.data.mission_key || missionKey,
        claimed_at: fastRes.data.claimed_at || new Date().toISOString(),
        grant: {
          duplicate: Boolean(fastRes.data.duplicate),
          xp_awarded: Number(fastRes.data.granted_xp ?? fastRes.data.xp_award?.xp_awarded ?? 0),
          total_xp: Number(fastRes.data.total_xp ?? fastRes.data.xp_award?.total_xp ?? 0),
          level_before: Number(fastRes.data.level_before ?? 1),
          level_after: Number(fastRes.data.level_after ?? fastRes.data.level ?? 1),
        },
      };
    }
    if (fastRes.error && !isMissingRpcOrTableError(fastRes.error)) {
      throw parseProgressionError(fastRes.error);
    }

    // Backwards-compatible fallback before Migration 061
    const { data, error } = await supabase.rpc('claim_daily_mission_reward', {
      p_mission_key: missionKey,
    });
    if (!error && data) {
      return {
        duplicate: Boolean(data.duplicate),
        grant: data.xp_award || data.grant,
        bundle: normalizeProgressionBundle({ ...data.bundle, isGuestLocal: false }),
      };
    }
    if (error && !isMissingRpcOrTableError(error)) {
      throw parseProgressionError(error);
    }
  }

  const store = loadGuestProgressionStore();
  const utcDay = getUtcDayKey();
  ensurePeriodMissionsLocal(store);
  const mission = (store.dailyByDay[utcDay] || []).find((m) => m.mission_key === missionKey);
  if (!mission) throw new Error('Daily mission not found.');
  if (!mission.is_completed) throw new Error('Complete the mission objective first.');
  if (mission.claimed_at) {
    return {
      grant: { duplicate: true, xp_awarded: 0 },
      bundle: normalizeProgressionBundle(await buildGuestProgressionBundle(store)),
    };
  }
  mission.claimed_at = new Date().toISOString();
  const grant = await grantLocalXpInternal(store, {
    eventType: 'daily_mission',
    sourceMode: 'mission',
    matchRef: missionKey,
    idempotencyKey: `daily:${utcDay}:${missionKey}`,
    xpAmount: mission.xp_reward,
    metadata: { title: mission.title },
  });
  return {
    grant,
    bundle: normalizeProgressionBundle(await buildGuestProgressionBundle(store)),
  };
}

export async function claimWeeklyChallengeReward({ challengeKey, isAuthenticated = false } = {}) {
  if (isAuthenticated && isSupabaseConfigured() && supabase) {
    // Fast path (Migration 061): atomic single-transaction delta RPC (~250 bytes)
    const fastRes = await supabase.rpc('claim_weekly_challenge_fast', {
      p_challenge_key: challengeKey,
    });
    if (!fastRes.error && fastRes.data) {
      return {
        fastDelta: true,
        duplicate: Boolean(fastRes.data.duplicate),
        challenge_key: fastRes.data.challenge_key || challengeKey,
        claimed_at: fastRes.data.claimed_at || new Date().toISOString(),
        grant: {
          duplicate: Boolean(fastRes.data.duplicate),
          xp_awarded: Number(fastRes.data.granted_xp ?? fastRes.data.xp_award?.xp_awarded ?? 0),
          total_xp: Number(fastRes.data.total_xp ?? fastRes.data.xp_award?.total_xp ?? 0),
          level_before: Number(fastRes.data.level_before ?? 1),
          level_after: Number(fastRes.data.level_after ?? fastRes.data.level ?? 1),
        },
      };
    }
    if (fastRes.error && !isMissingRpcOrTableError(fastRes.error)) {
      throw parseProgressionError(fastRes.error);
    }

    // Backwards-compatible fallback before Migration 061
    const { data, error } = await supabase.rpc('claim_weekly_challenge_reward', {
      p_challenge_key: challengeKey,
    });
    if (!error && data) {
      return {
        duplicate: Boolean(data.duplicate),
        grant: data.xp_award || data.grant,
        bundle: normalizeProgressionBundle({ ...data.bundle, isGuestLocal: false }),
      };
    }
    if (error && !isMissingRpcOrTableError(error)) {
      throw parseProgressionError(error);
    }
  }

  const store = loadGuestProgressionStore();
  const utcWeek = getUtcWeekStartKey();
  ensurePeriodMissionsLocal(store);
  const challenge = (store.weeklyByWeek[utcWeek] || []).find((c) => c.challenge_key === challengeKey);
  if (!challenge) throw new Error('Weekly challenge not found.');
  if (!challenge.is_completed) throw new Error('Complete the weekly challenge objective first.');
  if (challenge.claimed_at) {
    return {
      grant: { duplicate: true, xp_awarded: 0 },
      bundle: normalizeProgressionBundle(await buildGuestProgressionBundle(store)),
    };
  }
  challenge.claimed_at = new Date().toISOString();
  const grant = await grantLocalXpInternal(store, {
    eventType: 'weekly_challenge',
    sourceMode: 'challenge',
    matchRef: challengeKey,
    idempotencyKey: `weekly:${utcWeek}:${challengeKey}`,
    xpAmount: challenge.xp_reward,
    metadata: { title: challenge.title },
  });
  return {
    grant,
    bundle: normalizeProgressionBundle(await buildGuestProgressionBundle(store)),
  };
}

/**
 * Claims all completed unclaimed Daily and/or Weekly missions in ONE single
 * batched RPC (`claim_all_ready_missions_fast`), falling back to parallel
 * `Promise.all` if Migration 061 has not been applied yet.
 */
export async function claimAllReadyMissionsReward({
  scope = 'all',
  dailyKeys = [],
  weeklyKeys = [],
  isAuthenticated = false,
} = {}) {
  const normalizedScope = ['daily', 'weekly', 'all'].includes(String(scope).toLowerCase())
    ? String(scope).toLowerCase()
    : 'all';

  if (isAuthenticated && isSupabaseConfigured() && supabase) {
    const fastRes = await supabase.rpc('claim_all_ready_missions_fast', {
      p_scope: normalizedScope,
    });
    if (!fastRes.error && fastRes.data) {
      return {
        fastDelta: true,
        claimed_daily_keys: Array.isArray(fastRes.data.claimed_daily_keys)
          ? fastRes.data.claimed_daily_keys
          : [],
        claimed_weekly_keys: Array.isArray(fastRes.data.claimed_weekly_keys)
          ? fastRes.data.claimed_weekly_keys
          : [],
        claimed_at: fastRes.data.claimed_at || new Date().toISOString(),
        grant: {
          xp_awarded: Number(fastRes.data.granted_xp ?? 0),
          total_xp: Number(fastRes.data.total_xp ?? 0),
          level_before: Number(fastRes.data.level_before ?? 1),
          level_after: Number(fastRes.data.level_after ?? fastRes.data.level ?? 1),
        },
      };
    }
    if (fastRes.error && !isMissingRpcOrTableError(fastRes.error)) {
      throw parseProgressionError(fastRes.error);
    }

    // Fallback before Migration 061: run all ready claims in parallel Promise.all (never sequential)
    const tasks = [
      ...(normalizedScope === 'all' || normalizedScope === 'daily'
        ? dailyKeys.map((missionKey) =>
            claimDailyMissionReward({ missionKey, isAuthenticated: true }).then((r) => ({
              kind: 'daily',
              key: missionKey,
              res: r,
            }))
          )
        : []),
      ...(normalizedScope === 'all' || normalizedScope === 'weekly'
        ? weeklyKeys.map((challengeKey) =>
            claimWeeklyChallengeReward({ challengeKey, isAuthenticated: true }).then((r) => ({
              kind: 'weekly',
              key: challengeKey,
              res: r,
            }))
          )
        : []),
    ];
    const settled = await Promise.all(tasks);
    let totalAwarded = 0;
    let latestBundle = null;
    let highestTotalXp = 0;
    let levelBefore = Infinity;
    let levelAfter = 1;
    const claimedDaily = [];
    const claimedWeekly = [];

    for (const item of settled) {
      const g = item.res?.grant || {};
      totalAwarded += Number(g.xp_awarded || 0);
      const tXp = Number(g.total_xp ?? item.res?.bundle?.progression?.total_xp ?? 0);
      if (tXp >= highestTotalXp) {
        highestTotalXp = tXp;
        if (item.res?.bundle) latestBundle = item.res.bundle;
      }
      if (g.level_before != null) levelBefore = Math.min(levelBefore, Number(g.level_before));
      if (g.level_after != null) levelAfter = Math.max(levelAfter, Number(g.level_after));
      if (item.kind === 'daily') claimedDaily.push(item.key);
      else claimedWeekly.push(item.key);
    }

    return {
      fastDelta: !latestBundle,
      claimed_daily_keys: claimedDaily,
      claimed_weekly_keys: claimedWeekly,
      claimed_at: new Date().toISOString(),
      grant: {
        xp_awarded: totalAwarded,
        total_xp: highestTotalXp,
        level_before: Number.isFinite(levelBefore) ? levelBefore : 1,
        level_after: levelAfter,
      },
      bundle: latestBundle,
    };
  }

  // Guest / local mode: claim all eligible missions in one synchronous pass
  const store = loadGuestProgressionStore();
  const utcDay = getUtcDayKey();
  const utcWeek = getUtcWeekStartKey();
  ensurePeriodMissionsLocal(store);
  const nowIso = new Date().toISOString();
  const levelBefore = calculateLevelProgress(store.total_xp).level;
  let totalAwarded = 0;
  const claimedDaily = [];
  const claimedWeekly = [];

  if (normalizedScope === 'all' || normalizedScope === 'daily') {
    for (const m of store.dailyByDay[utcDay] || []) {
      if (m.is_completed && !m.claimed_at) {
        m.claimed_at = nowIso;
        const g = await grantLocalXpInternal(store, {
          eventType: 'daily_mission',
          sourceMode: 'mission',
          matchRef: m.mission_key,
          idempotencyKey: `daily:${utcDay}:${m.mission_key}`,
          xpAmount: m.xp_reward,
          metadata: { title: m.title },
        });
        totalAwarded += Number(g?.xp_awarded || 0);
        claimedDaily.push(m.mission_key);
      }
    }
  }

  if (normalizedScope === 'all' || normalizedScope === 'weekly') {
    for (const c of store.weeklyByWeek[utcWeek] || []) {
      if (c.is_completed && !c.claimed_at) {
        c.claimed_at = nowIso;
        const g = await grantLocalXpInternal(store, {
          eventType: 'weekly_challenge',
          sourceMode: 'challenge',
          matchRef: c.challenge_key,
          idempotencyKey: `weekly:${utcWeek}:${c.challenge_key}`,
          xpAmount: c.xp_reward,
          metadata: { title: c.title },
        });
        totalAwarded += Number(g?.xp_awarded || 0);
        claimedWeekly.push(c.challenge_key);
      }
    }
  }

  const nextBundle = normalizeProgressionBundle(await buildGuestProgressionBundle(store));
  return {
    claimed_daily_keys: claimedDaily,
    claimed_weekly_keys: claimedWeekly,
    claimed_at: nowIso,
    grant: {
      xp_awarded: totalAwarded,
      total_xp: Number(nextBundle?.progression?.total_xp || store.total_xp || 0),
      level_before: levelBefore,
      level_after: Number(nextBundle?.progression?.level || levelBefore),
    },
    bundle: nextBundle,
  };
}

export async function recordPokedexInspectionEvent({ pokemonId, isAuthenticated = false } = {}) {
  const pid = Number(pokemonId);
  if (!Number.isInteger(pid) || pid <= 0) return { recorded: false };

  if (isAuthenticated && isSupabaseConfigured() && supabase) {
    const { data, error } = await supabase.rpc('record_pokedex_inspection_event', {
      p_pokemon_id: pid,
    });
    if (!error) return data;
    if (!isMissingRpcOrTableError(error)) {
      throw parseProgressionError(error);
    }
  }

  const store = loadGuestProgressionStore();
  const utcDay = getUtcDayKey();
  ensurePeriodMissionsLocal(store);

  const dayKey = `pokedex_day:${utcDay}`;
  const allKey = 'pokedex_all';
  const dayArr = Array.isArray(store.distinctEvents[dayKey]) ? store.distinctEvents[dayKey] : [];
  const allArr = Array.isArray(store.distinctEvents[allKey]) ? store.distinctEvents[allKey] : [];
  const isNewToday = !dayArr.includes(pid);
  if (isNewToday) dayArr.push(pid);
  if (!allArr.includes(pid)) allArr.push(pid);
  store.distinctEvents[dayKey] = dayArr;
  store.distinctEvents[allKey] = allArr;
  store.pokedex_inspections_count = allArr.length;

  for (const m of store.dailyByDay[utcDay] || []) {
    if (m.metric === 'pokedex_distinct_inspected') {
      m.progress = Math.min(m.target, dayArr.length);
      if (dayArr.length >= m.target && !m.is_completed) {
        m.is_completed = true;
        m.completed_at = new Date().toISOString();
      }
    }
  }

  await buildGuestProgressionBundle(store);
  return { recorded: isNewToday, dailyCount: dayArr.length, totalDistinct: allArr.length };
}

export async function submitProgressionMatchEvent({
  mode,
  matchId,
  roomId = null,
  isOnline = false,
  isCpu = false,
  isOneDevice = false,
  didWin = false,
  isDraw = false,
  isAbandoned = false,
  scaleCorrectCount = 0,
  opponentId = null,
  typesUsed = [],
  isAuthenticated = false,
} = {}) {
  const cleanTypes = Array.from(
    new Set((typesUsed || []).map((t) => String(t || '').trim().toLowerCase()).filter(Boolean))
  );

  if (isAuthenticated && isSupabaseConfigured() && supabase) {
    const { data, error } = await supabase.rpc('submit_progression_match_event', {
      p_mode: String(mode || '').toLowerCase(),
      p_match_id: String(matchId || ''),
      p_room_id: roomId || null,
      p_is_online: Boolean(isOnline),
      p_is_cpu: Boolean(isCpu),
      p_is_one_device: Boolean(isOneDevice),
      p_did_win: Boolean(didWin),
      p_is_draw: Boolean(isDraw),
      p_is_abandoned: Boolean(isAbandoned),
      p_scale_correct_count: Math.max(0, Math.floor(Number(scaleCorrectCount) || 0)),
      p_opponent_id: opponentId ? String(opponentId) : null,
      p_types_used: cleanTypes,
    });
    if (!error && data) {
      return {
        ...data,
        grant: data.xp_award || data.grant,
        bundle: data.bundle ? normalizeProgressionBundle({ ...data.bundle, isGuestLocal: false }) : null,
      };
    }
    if (error && !isMissingRpcOrTableError(error)) {
      throw parseProgressionError(error);
    }
  }

  // Local / guest authoritative fallback matching server rules identically
  const store = loadGuestProgressionStore();
  if (isAbandoned) {
    store.abuseLogs.push({ reason: 'abandoned_match_rejected', mode, matchId, at: new Date().toISOString() });
    saveGuestProgressionStore(store);
    return { awarded: false, reason: 'abandoned_match', xp_awarded: 0 };
  }

  const normalizedMode = String(mode || '').toLowerCase();
  const idemp = `match:${normalizedMode}:${matchId}`;
  if (store.ledger.some((l) => l.idempotency_key === idemp)) {
    return {
      duplicate: true,
      awarded: false,
      xp_awarded: 0,
      bundle: normalizeProgressionBundle(await buildGuestProgressionBundle(store)),
    };
  }

  const utcDay = getUtcDayKey();
  const utcWeek = getUtcWeekStartKey();
  ensurePeriodMissionsLocal(store);

  const cpuRewardsToday = store.ledger.filter(
    (l) => l.event_type === 'match' && l.metadata?.is_cpu && String(l.created_at).slice(0, 10) === utcDay
  ).length;
  const oneDeviceRewardsToday = store.ledger.filter(
    (l) => l.event_type === 'match' && l.metadata?.is_one_device && String(l.created_at).slice(0, 10) === utcDay
  ).length;
  const sameOppToday = opponentId
    ? store.ledger.filter(
        (l) => l.metadata?.opponent_id === String(opponentId) && String(l.created_at).slice(0, 10) === utcDay
      ).length
    : 0;

  const breakdown = computeMatchXpBreakdown({
    mode: normalizedMode,
    didWin,
    isDraw,
    isAbandoned,
    scaleCorrectCount,
    isCpu,
    isOneDevice,
    isOnline,
    cpuRewardsToday,
    oneDeviceRewardsToday,
    sameOpponentMatchesToday: sameOppToday,
  });

  const grant = await grantLocalXpInternal(store, {
    eventType: 'match',
    sourceMode: normalizedMode,
    matchRef: String(matchId),
    idempotencyKey: idemp,
    xpAmount: breakdown.finalXp,
    metadata: {
      is_cpu: Boolean(isCpu),
      is_online: Boolean(isOnline),
      is_one_device: Boolean(isOneDevice),
      did_win: Boolean(didWin),
      is_draw: Boolean(isDraw),
      opponent_id: opponentId ? String(opponentId) : null,
      scale_correct: Math.max(0, Math.floor(Number(scaleCorrectCount) || 0)),
      multiplier: breakdown.multiplier,
      note: breakdown.antiAbuseNote,
    },
  });

  store.matches_played += 1;
  if (didWin && !isDraw) store.wins += 1;
  else if (!didWin && !isDraw && normalizedMode !== 'pokemon_scale') store.losses += 1;
  else if (isDraw) store.draws += 1;

  if (isOnline) store.online_matches += 1;
  if (normalizedMode === 'pokedraft') store.pokedraft_matches += 1;
  if (normalizedMode === 'pokeauction' && didWin) store.pokeauction_wins += 1;
  if (normalizedMode === 'arena_2d') store.arena2d_matches += 1;
  store.scale_correct_total += Math.max(0, Math.floor(Number(scaleCorrectCount) || 0));
  store.last_match_at = new Date().toISOString();

  // Distinct daily types & weekly modes
  const typeScope = `types_day:${utcDay}`;
  const modeScope = `modes_week:${utcWeek}`;
  const dayTypes = Array.isArray(store.distinctEvents[typeScope]) ? store.distinctEvents[typeScope] : [];
  for (const t of cleanTypes) {
    if (!dayTypes.includes(t)) dayTypes.push(t);
  }
  store.distinctEvents[typeScope] = dayTypes;

  const weekModes = Array.isArray(store.distinctEvents[modeScope]) ? store.distinctEvents[modeScope] : [];
  if (!weekModes.includes(normalizedMode)) weekModes.push(normalizedMode);
  store.distinctEvents[modeScope] = weekModes;

  for (const m of store.dailyByDay[utcDay] || []) {
    if (m.metric === 'matches_completed') m.progress = Math.min(m.target, m.progress + 1);
    else if (m.metric === 'matches_won' && didWin && !isDraw) m.progress = Math.min(m.target, m.progress + 1);
    else if (m.metric === 'pokedraft_completed' && normalizedMode === 'pokedraft') m.progress = Math.min(m.target, m.progress + 1);
    else if (m.metric === 'pokeauction_completed' && normalizedMode === 'pokeauction') m.progress = Math.min(m.target, m.progress + 1);
    else if (m.metric === 'arena2d_completed' && normalizedMode === 'arena_2d') m.progress = Math.min(m.target, m.progress + 1);
    else if (m.metric === 'scale_mystery_identified' && normalizedMode === 'pokemon_scale' && scaleCorrectCount > 0) {
      m.progress = Math.min(m.target, m.progress + scaleCorrectCount);
    } else if (m.metric === 'battle_distinct_types') {
      m.progress = Math.min(m.target, dayTypes.length);
    }
    if (m.progress >= m.target && !m.is_completed) {
      m.is_completed = true;
      m.completed_at = new Date().toISOString();
    }
  }

  for (const c of store.weeklyByWeek[utcWeek] || []) {
    if (c.metric === 'matches_won' && didWin && !isDraw) c.progress = Math.min(c.target, c.progress + 1);
    else if (c.metric === 'pokedraft_completed' && normalizedMode === 'pokedraft') c.progress = Math.min(c.target, c.progress + 1);
    else if (c.metric === 'pokeauction_completed' && normalizedMode === 'pokeauction') c.progress = Math.min(c.target, c.progress + 1);
    else if (c.metric === 'scale_mystery_identified' && normalizedMode === 'pokemon_scale' && scaleCorrectCount > 0) {
      c.progress = Math.min(c.target, c.progress + scaleCorrectCount);
    } else if (c.metric === 'distinct_modes_completed') {
      c.progress = Math.min(c.target, weekModes.length);
    } else if (c.metric === 'win_with_type_diversity' && didWin && cleanTypes.length >= 5) {
      c.progress = Math.min(c.target, c.progress + 1);
    } else if (c.metric === 'online_matches_completed' && isOnline) {
      c.progress = Math.min(c.target, c.progress + 1);
    }
    if (c.progress >= c.target && !c.is_completed) {
      c.is_completed = true;
      c.completed_at = new Date().toISOString();
    }
  }

  const achievementsUnlocked = await syncAchievementsLocal(store);
  const bundle = normalizeProgressionBundle(await buildGuestProgressionBundle(store));

  return {
    awarded: breakdown.finalXp > 0,
    xp_awarded: breakdown.finalXp,
    anti_abuse_note: breakdown.antiAbuseNote,
    grant,
    achievements_unlocked: achievementsUnlocked,
    bundle,
  };
}

export async function linkGuestProgressionToServerAccount() {
  if (!isSupabaseConfigured() || !supabase) return null;
  const guest = loadGuestSession();
  const store = loadGuestProgressionStore();
  if (!guest?.id || guest.id !== store.guestId) return null;
  const hasProgress =
    Boolean(store.starter_pokemon_id) ||
    Number(store.total_xp || 0) > 0 ||
    Number(store.matches_played || 0) > 0 ||
    (store.collection || []).length > 0;
  if (!hasProgress) return null;

  const payload = {
    starterPokemonId: store.starter_pokemon_id,
    totalXp: Math.min(5000, Number(store.total_xp || 0)),
    wins: Math.min(100, Number(store.wins || 0)),
    losses: Math.min(100, Number(store.losses || 0)),
    draws: Math.min(50, Number(store.draws || 0)),
    matchesPlayed: Math.min(XP_REWARD_TABLE.antiAbuse.guestLinkMaxMatches, Number(store.matches_played || 0)),
    ownedPokemonIds: (store.collection || [])
      .filter((c) => Number(c.milestone_level) !== 100 && c.unlock_source !== 'level_100')
      .map((c) => Number(c.pokemon_id))
      .filter((id) => Number.isInteger(id) && id > 0),
  };

  const { data, error } = await supabase.rpc('link_guest_progression_to_account', {
    p_guest_id: guest.id,
    p_guest_payload: payload,
  });
  if (error) {
    if (isMissingRpcOrTableError(error)) return null;
    throw parseProgressionError(error);
  }
  clearGuestProgressionStore();
  return {
    ...data,
    bundle: data?.bundle ? normalizeProgressionBundle({ ...data.bundle, isGuestLocal: false }) : null,
  };
}

export function getGuestProgressionSummaryForBanner() {
  const store = loadGuestProgressionStore();
  return {
    hasProgress:
      Boolean(store.starter_pokemon_id) ||
      Number(store.total_xp || 0) > 0 ||
      Number(store.matches_played || 0) > 0,
    level: store.level || 1,
    totalXp: store.total_xp || 0,
    matchesPlayed: store.matches_played || 0,
    collectionCount: (store.collection || []).length,
  };
}
