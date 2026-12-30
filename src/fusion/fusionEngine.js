import {
  computeBattleHp,
  computeBattleStat,
  parseMoveMechanics,
} from '../battle/battleDamageCalculator.js';
import {
  fetchPokemonDetail,
  searchPokemonQuick,
} from '../services/pokemonService.js';
import {
  buildTypeMatrix,
  calculateOffensiveCoverage,
  calculateTypeEffectiveness,
} from '../utils/typeEffectiveness.js';

export const FUSION_VAULT_STORAGE_KEY = 'pda_fusion_vault_v1';
export const MAX_VAULT_FUSIONS = 30;
export const POKEAPI_BASE_URL = 'https://pokeapi.co/api/v2';

// Complete Gen 1–9 fallback type chart used when Supabase typeMatrix is not yet loaded
const STANDARD_TYPE_CHART = {
  normal: { rock: 0.5, ghost: 0, steel: 0.5 },
  fire: { fire: 0.5, water: 0.5, grass: 2, ice: 2, bug: 2, rock: 0.5, dragon: 0.5, steel: 2 },
  water: { fire: 2, water: 0.5, grass: 0.5, ground: 2, rock: 2, dragon: 0.5 },
  electric: { water: 2, electric: 0.5, grass: 0.5, ground: 0, flying: 2, dragon: 0.5 },
  grass: { fire: 0.5, water: 2, grass: 0.5, poison: 0.5, ground: 2, flying: 0.5, bug: 0.5, rock: 2, dragon: 0.5, steel: 0.5 },
  ice: { fire: 0.5, water: 0.5, grass: 2, ice: 0.5, ground: 2, flying: 2, dragon: 2, steel: 0.5 },
  fighting: { normal: 2, ice: 2, poison: 0.5, flying: 0.5, psychic: 0.5, bug: 0.5, rock: 2, ghost: 0, dark: 2, steel: 2, fairy: 0.5 },
  poison: { grass: 2, poison: 0.5, ground: 0.5, rock: 0.5, ghost: 0.5, steel: 0, fairy: 2 },
  ground: { fire: 2, electric: 2, grass: 0.5, poison: 2, flying: 0, bug: 0.5, rock: 2, steel: 2 },
  flying: { electric: 0.5, grass: 2, fighting: 2, bug: 2, rock: 0.5, steel: 0.5 },
  psychic: { fighting: 2, poison: 2, psychic: 0.5, dark: 0, steel: 0.5 },
  bug: { fire: 0.5, grass: 2, fighting: 0.5, poison: 0.5, flying: 0.5, psychic: 2, ghost: 0.5, dark: 2, steel: 0.5, fairy: 0.5 },
  rock: { fire: 2, ice: 2, fighting: 0.5, ground: 0.5, flying: 2, bug: 2, steel: 0.5 },
  ghost: { normal: 0, psychic: 2, ghost: 2, dark: 0.5 },
  dragon: { dragon: 2, steel: 0.5, fairy: 0 },
  dark: { fighting: 0.5, psychic: 2, ghost: 2, dark: 0.5, fairy: 0.5 },
  steel: { fire: 0.5, water: 0.5, electric: 0.5, ice: 2, rock: 2, steel: 0.5, fairy: 2 },
  fairy: { fire: 0.5, fighting: 2, poison: 0.5, dragon: 2, dark: 2, steel: 0.5 },
};

let fallbackTypeMatrixCache = null;
export function getFallbackTypeMatrix() {
  if (fallbackTypeMatrixCache) return fallbackTypeMatrixCache;
  const rows = [];
  for (const [atk, defs] of Object.entries(STANDARD_TYPE_CHART)) {
    for (const [def, mult] of Object.entries(defs)) {
      rows.push({ attacking_type: atk, defending_type: def, multiplier: mult });
    }
  }
  fallbackTypeMatrixCache = buildTypeMatrix(rows);
  return fallbackTypeMatrixCache;
}

export function resolveActiveTypeMatrix(typeMatrix) {
  if (typeMatrix?.matrix && typeMatrix.matrix.size > 0) return typeMatrix;
  if (Array.isArray(typeMatrix) && typeMatrix.length > 0) return buildTypeMatrix(typeMatrix);
  return getFallbackTypeMatrix();
}

export const FUSION_MODES = [
  {
    id: 'balanced',
    label: 'Gene Splicer (60/40)',
    shortLabel: '60/40 Bias',
    description: 'Head drives ATK & SP.ATK (67/33), Body drives DEF & SP.DEF (67/33), HP & SPD averaged.',
  },
  {
    id: 'apex',
    label: 'Apex Overdrive',
    shortLabel: 'Apex',
    description: 'Inherits the dominant stat from each parent with a subtle DNA synergy surge.',
  },
  {
    id: 'equalizer',
    label: 'DNA Equalizer',
    shortLabel: '50 / 50',
    description: 'Pure 50/50 equilibrium across all six base stats.',
  },
];

export const SPLICE_VISUAL_STYLES = [
  { id: 'composite', label: 'Hybrid Blend', description: 'Canvas palette-blended fusion specimen.' },
  { id: 'dual-core', label: 'Dual-Core Helix', description: 'Head & Body bonded across plasma energy.' },
  { id: 'chromatic-split', label: 'Chromatic Split', description: 'Split-plane splice through neon conduit.' },
];

export const FEATURED_FUSION_PRESETS = [
  { id: 'mewtwo-gengar', label: 'Mewtwo × Gengar', tag: 'Signature Hybrid', alphaId: 150, betaId: 94 },
  { id: 'charizard-lucario', label: 'Charizard × Lucario', tag: 'Aura Flame', alphaId: 6, betaId: 448 },
  { id: 'rayquaza-gardevoir', label: 'Rayquaza × Gardevoir', tag: 'Celestial Core', alphaId: 384, betaId: 282 },
  { id: 'garchomp-metagross', label: 'Garchomp × Metagross', tag: 'Titan Armor', alphaId: 445, betaId: 376 },
  { id: 'greninja-umbreon', label: 'Greninja × Umbreon', tag: 'Midnight Shinobi', alphaId: 658, betaId: 197 },
  { id: 'blastoise-tyranitar', label: 'Blastoise × Tyranitar', tag: 'Fortress Core', alphaId: 9, betaId: 248 },
];

export const META_CHALLENGERS = [
  { id: 150, label: 'Mewtwo', role: 'Psychic Titan' },
  { id: 384, label: 'Rayquaza', role: 'Sky Emperor' },
  { id: 445, label: 'Garchomp', role: 'Apex Sweeper' },
  { id: 6, label: 'Charizard', role: 'Flame Icon' },
  { id: 94, label: 'Gengar', role: 'Shadow Striker' },
  { id: 448, label: 'Lucario', role: 'Aura Duelist' },
  { id: 493, label: 'Arceus', role: 'Mythic Boss' },
  { id: 149, label: 'Dragonite', role: 'Multiscale Ace' },
];

const QUICK_POPULAR_LIST = [
  { id: 150, species_id: 150, name: 'mewtwo', display_name: 'Mewtwo', primary_type: 'psychic', secondary_type: null, base_stat_total: 680 },
  { id: 94, species_id: 94, name: 'gengar', display_name: 'Gengar', primary_type: 'ghost', secondary_type: 'poison', base_stat_total: 500 },
  { id: 6, species_id: 6, name: 'charizard', display_name: 'Charizard', primary_type: 'fire', secondary_type: 'flying', base_stat_total: 534 },
  { id: 9, species_id: 9, name: 'blastoise', display_name: 'Blastoise', primary_type: 'water', secondary_type: null, base_stat_total: 530 },
  { id: 3, species_id: 3, name: 'venusaur', display_name: 'Venusaur', primary_type: 'grass', secondary_type: 'poison', base_stat_total: 525 },
  { id: 25, species_id: 25, name: 'pikachu', display_name: 'Pikachu', primary_type: 'electric', secondary_type: null, base_stat_total: 320 },
  { id: 448, species_id: 448, name: 'lucario', display_name: 'Lucario', primary_type: 'fighting', secondary_type: 'steel', base_stat_total: 525 },
  { id: 384, species_id: 384, name: 'rayquaza', display_name: 'Rayquaza', primary_type: 'dragon', secondary_type: 'flying', base_stat_total: 680 },
  { id: 445, species_id: 445, name: 'garchomp', display_name: 'Garchomp', primary_type: 'dragon', secondary_type: 'ground', base_stat_total: 600 },
  { id: 658, species_id: 658, name: 'greninja', display_name: 'Greninja', primary_type: 'water', secondary_type: 'dark', base_stat_total: 530 },
  { id: 197, species_id: 197, name: 'umbreon', display_name: 'Umbreon', primary_type: 'dark', secondary_type: null, base_stat_total: 525 },
  { id: 282, species_id: 282, name: 'gardevoir', display_name: 'Gardevoir', primary_type: 'psychic', secondary_type: 'fairy', base_stat_total: 518 },
  { id: 376, species_id: 376, name: 'metagross', display_name: 'Metagross', primary_type: 'steel', secondary_type: 'psychic', base_stat_total: 600 },
  { id: 149, species_id: 149, name: 'dragonite', display_name: 'Dragonite', primary_type: 'dragon', secondary_type: 'flying', base_stat_total: 600 },
  { id: 248, species_id: 248, name: 'tyranitar', display_name: 'Tyranitar', primary_type: 'rock', secondary_type: 'dark', base_stat_total: 600 },
  { id: 493, species_id: 493, name: 'arceus', display_name: 'Arceus', primary_type: 'normal', secondary_type: null, base_stat_total: 720 },
].map((p) => ({
  ...p,
  official_artwork_url: `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${p.id}.png`,
}));

const TYPE_EPITHET_NOUN = {
  normal: 'Apex',
  fire: 'Inferno',
  water: 'Tidal',
  electric: 'Volt',
  grass: 'Verdant',
  ice: 'Cryo',
  fighting: 'Aura',
  poison: 'Venom',
  ground: 'Tectonic',
  flying: 'Tempest',
  psychic: 'Psionic',
  bug: 'Chitin',
  rock: 'Monolith',
  ghost: 'Phantom',
  dragon: 'Draconic',
  dark: 'Eclipse',
  steel: 'Chrome',
  fairy: 'Astral',
};

const TYPE_MOVE_PREFIX = {
  normal: 'Hyper',
  fire: 'Solar',
  water: 'Abyssal',
  electric: 'Plasma',
  grass: 'Sylvan',
  ice: 'Glacial',
  fighting: 'Aura',
  poison: 'Venom',
  ground: 'Seismic',
  flying: 'Aero',
  psychic: 'Psy',
  bug: 'Swarm',
  rock: 'Meteor',
  ghost: 'Spectral',
  dragon: 'Astral',
  dark: 'Void',
  steel: 'Iron',
  fairy: 'Starlight',
};

const TYPE_MOVE_SUFFIX = {
  normal: 'Pulse',
  fire: 'Flare',
  water: 'Surge',
  electric: 'Storm',
  grass: 'Bloom',
  ice: 'Tempest',
  fighting: 'Breaker',
  poison: 'Nova',
  ground: 'Rupture',
  flying: 'Vortex',
  psychic: 'Blast',
  bug: 'Rend',
  rock: 'Barrage',
  ghost: 'Rift',
  dragon: 'Cataclysm',
  dark: 'Eclipse',
  steel: 'Lance',
  fairy: 'Radiance',
};

const TYPE_ABILITY_PREFIX = {
  normal: 'Prime',
  fire: 'Blazing',
  water: 'Tidal',
  electric: 'Voltaic',
  grass: 'Overgrown',
  ice: 'Frost',
  fighting: 'Iron',
  poison: 'Toxic',
  ground: 'Terra',
  flying: 'Gale',
  psychic: 'Mind',
  bug: 'Swarm',
  rock: 'Granite',
  ghost: 'Shadow',
  dragon: 'Draco',
  dark: 'Umbral',
  steel: 'Aegis',
  fairy: 'Radiant',
};

const FALLBACK_MOVE_BY_TYPE = {
  normal: { name: 'hyper-voice', display_name: 'Hyper Voice', type_name: 'normal', damage_class: 'special', power: 90, accuracy: 100, pp: 10, priority: 0 },
  fire: { name: 'flamethrower', display_name: 'Flamethrower', type_name: 'fire', damage_class: 'special', power: 90, accuracy: 100, pp: 15, priority: 0 },
  water: { name: 'surf', display_name: 'Surf', type_name: 'water', damage_class: 'special', power: 90, accuracy: 100, pp: 15, priority: 0 },
  electric: { name: 'thunderbolt', display_name: 'Thunderbolt', type_name: 'electric', damage_class: 'special', power: 90, accuracy: 100, pp: 15, priority: 0 },
  grass: { name: 'energy-ball', display_name: 'Energy Ball', type_name: 'grass', damage_class: 'special', power: 90, accuracy: 100, pp: 10, priority: 0 },
  ice: { name: 'ice-beam', display_name: 'Ice Beam', type_name: 'ice', damage_class: 'special', power: 90, accuracy: 100, pp: 10, priority: 0 },
  fighting: { name: 'close-combat', display_name: 'Close Combat', type_name: 'fighting', damage_class: 'physical', power: 120, accuracy: 100, pp: 5, priority: 0 },
  poison: { name: 'sludge-bomb', display_name: 'Sludge Bomb', type_name: 'poison', damage_class: 'special', power: 90, accuracy: 100, pp: 10, priority: 0 },
  ground: { name: 'earthquake', display_name: 'Earthquake', type_name: 'ground', damage_class: 'physical', power: 100, accuracy: 100, pp: 10, priority: 0 },
  flying: { name: 'air-slash', display_name: 'Air Slash', type_name: 'flying', damage_class: 'special', power: 75, accuracy: 95, pp: 15, priority: 0 },
  psychic: { name: 'psystrike', display_name: 'Psystrike', type_name: 'psychic', damage_class: 'special', power: 100, accuracy: 100, pp: 10, priority: 0 },
  bug: { name: 'bug-buzz', display_name: 'Bug Buzz', type_name: 'bug', damage_class: 'special', power: 90, accuracy: 100, pp: 10, priority: 0 },
  rock: { name: 'stone-edge', display_name: 'Stone Edge', type_name: 'rock', damage_class: 'physical', power: 100, accuracy: 80, pp: 5, priority: 0 },
  ghost: { name: 'shadow-ball', display_name: 'Shadow Ball', type_name: 'ghost', damage_class: 'special', power: 80, accuracy: 100, pp: 15, priority: 0 },
  dragon: { name: 'dragon-pulse', display_name: 'Dragon Pulse', type_name: 'dragon', damage_class: 'special', power: 85, accuracy: 100, pp: 10, priority: 0 },
  dark: { name: 'nasty-plot', display_name: 'Nasty Plot', type_name: 'dark', damage_class: 'status', power: 0, accuracy: 100, pp: 20, priority: 0 },
  steel: { name: 'flash-cannon', display_name: 'Flash Cannon', type_name: 'steel', damage_class: 'special', power: 80, accuracy: 100, pp: 10, priority: 0 },
  fairy: { name: 'moonblast', display_name: 'Moonblast', type_name: 'fairy', damage_class: 'special', power: 95, accuracy: 100, pp: 15, priority: 0 },
};

const FORM_PREFIX_REGEX = /^(mega|primal|alolan|galarian|hisuian|paldean|gigantamax|origin|crowned|shadow|eternamax)\s+/i;

function formatSlugTitle(slug = '') {
  return String(slug || '')
    .split('-')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function stripFormDecorators(rawName = '') {
  const cleaned = String(rawName || '')
    .trim()
    .replace(FORM_PREFIX_REGEX, '')
    .replace(/\s+(X|Y|Forme?|Style|Mode)$/i, '')
    .trim();
  return cleaned || String(rawName || 'Specimen').trim();
}

export function generateFusionName(alphaName = 'Alpha', betaName = 'Beta') {
  const rawA = String(alphaName || 'Alpha').trim();
  const rawB = String(betaName || 'Beta').trim();
  const isMega = /^mega\s+/i.test(rawA) || /^mega\s+/i.test(rawB);

  const a = stripFormDecorators(rawA).replace(/[^a-zA-Z]/g, '') || 'Poke';
  const b = stripFormDecorators(rawB).replace(/[^a-zA-Z]/g, '') || 'Mon';

  if (a.toLowerCase() === b.toLowerCase()) {
    return `${isMega ? 'Mega ' : ''}Prime ${a}`;
  }

  // Iconic clean portmanteau overrides for classic pairs
  if (a.toLowerCase() === 'mewtwo' && b.toLowerCase() === 'gengar') {
    return `${isMega ? 'Mega ' : ''}Mewgar`;
  }
  if (a.toLowerCase() === 'gengar' && b.toLowerCase() === 'mewtwo') {
    return `${isMega ? 'Mega ' : ''}Gengtwo`;
  }

  const splitA = (() => {
    const mid = Math.max(2, Math.ceil(a.length * 0.52));
    for (let i = mid; i >= 2; i -= 1) {
      if (/[aeiouy]/i.test(a[i - 1]) && i < a.length) return i;
    }
    return Math.min(a.length - 1, mid);
  })();

  const splitB = (() => {
    const start = Math.max(1, Math.floor(b.length * 0.44));
    for (let i = start; i < b.length - 1; i += 1) {
      if (!/[aeiouy]/i.test(b[i]) && /[aeiouy]/i.test(b[i + 1] || '')) return i;
    }
    return Math.min(b.length - 2, start);
  })();

  let head = a.slice(0, Math.max(2, splitA));
  let tail = b.slice(Math.max(1, splitB)).toLowerCase();

  if (head.slice(-1).toLowerCase() === tail.slice(0, 1)) {
    tail = tail.slice(1);
  }

  const combined = `${head}${tail}`;
  const formatted = combined.charAt(0).toUpperCase() + combined.slice(1).toLowerCase();
  return `${isMega ? 'Mega ' : ''}${formatted}`;
}

export function extractStats(pokemon) {
  const s = pokemon?.pokemon_stats || pokemon?.stats || pokemon || {};
  const hp = Number(s.hp ?? 70);
  const attack = Number(s.attack ?? 70);
  const defense = Number(s.defense ?? 70);
  const special_attack = Number(s.special_attack ?? 70);
  const special_defense = Number(s.special_defense ?? 70);
  const speed = Number(s.speed ?? 70);
  return {
    hp,
    attack,
    defense,
    special_attack,
    special_defense,
    speed,
    base_stat_total: hp + attack + defense + special_attack + special_defense + speed,
  };
}

export function extractPokemonArtwork(pokemon) {
  return (
    pokemon?.official_artwork_url ||
    pokemon?.front_default_sprite ||
    pokemon?.artworkUrl ||
    (pokemon?.species_id || pokemon?.id
      ? `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${pokemon.species_id || pokemon.id}.png`
      : '')
  );
}

/**
 * Computes fused base stats using the Gene Splicer formula:
 *  - HP = (A.hp + B.hp) / 2
 *  - ATK = (A.atk * 0.67) + (B.atk * 0.33)
 *  - DEF = (A.def * 0.33) + (B.def * 0.67)
 *  - SP.ATK = (A.spAtk * 0.67) + (B.spAtk * 0.33)
 *  - SP.DEF = (A.spDef * 0.33) + (B.spDef * 0.67)
 *  - SPEED = (A.speed + B.speed) / 2
 * Also computes per-stat deltas vs Body/weaker parent baseline for green delta readouts.
 */
export function computeFusedStats(alpha, beta, mode = 'balanced') {
  const a = extractStats(alpha);
  const b = extractStats(beta);

  const calc = (valA, valB, alphaWeight) => {
    if (mode === 'equalizer') {
      return Math.round((valA + valB) / 2);
    }
    if (mode === 'apex') {
      const hi = Math.max(valA, valB);
      const lo = Math.min(valA, valB);
      return Math.min(255, Math.round(hi * 0.88 + lo * 0.12 + 4));
    }
    return Math.min(255, Math.round(valA * alphaWeight + valB * (1 - alphaWeight)));
  };

  const hp = calc(a.hp, b.hp, 0.5);
  const attack = calc(a.attack, b.attack, 0.67);
  const defense = calc(a.defense, b.defense, 0.33);
  const special_attack = calc(a.special_attack, b.special_attack, 0.67);
  const special_defense = calc(a.special_defense, b.special_defense, 0.33);
  const speed = calc(a.speed, b.speed, 0.5);
  const base_stat_total = hp + attack + defense + special_attack + special_defense + speed;

  const statDeltas = {
    hp: hp - Math.min(a.hp, b.hp),
    attack: attack - Math.min(a.attack, b.attack),
    defense: defense - Math.min(a.defense, b.defense),
    special_attack: special_attack - Math.min(a.special_attack, b.special_attack),
    special_defense: special_defense - Math.min(a.special_defense, b.special_defense),
    speed: speed - Math.min(a.speed, b.speed),
  };

  return {
    hp,
    attack,
    defense,
    special_attack,
    special_defense,
    speed,
    base_stat_total,
    statDeltas,
    alphaBst: a.base_stat_total,
    betaBst: b.base_stat_total,
    deltaVsAvg: Math.round(base_stat_total - (a.base_stat_total + b.base_stat_total) / 2),
  };
}

export function collectParentTypes(alpha, beta) {
  const raw = [
    alpha?.primary_type,
    alpha?.secondary_type,
    beta?.primary_type,
    beta?.secondary_type,
  ]
    .filter(Boolean)
    .map((t) => String(t).toLowerCase());
  return Array.from(new Set(raw));
}

export function resolveFusionTypes(alpha, beta, customTypes = null) {
  const pool = collectParentTypes(alpha, beta);

  if (Array.isArray(customTypes) && customTypes.length > 0) {
    const valid = Array.from(
      new Set(
        customTypes
          .filter(Boolean)
          .map((t) => String(t).toLowerCase())
          .filter((t) => pool.length === 0 || pool.includes(t))
      )
    ).slice(0, 2);
    if (valid.length > 0) {
      return {
        primary_type: valid[0],
        secondary_type: valid[1] || null,
        types: valid,
        availableTypes: pool,
      };
    }
  }

  // Head provides Primary Type; Body provides its Primary Type (or Secondary if identical)
  // e.g. Mewtwo (Psychic) + Gengar (Ghost/Poison) -> PSYCHIC / GHOST!
  const primary = String(alpha?.primary_type || pool[0] || 'normal').toLowerCase();
  const candidates = [
    beta?.primary_type,
    beta?.secondary_type,
    alpha?.secondary_type,
  ]
    .filter(Boolean)
    .map((t) => String(t).toLowerCase())
    .filter((t) => t !== primary);

  const secondary = candidates[0] || null;
  const types = secondary ? [primary, secondary] : [primary];

  return {
    primary_type: primary,
    secondary_type: secondary,
    types,
    availableTypes: pool,
  };
}

export function resolveFusionAbilities(alpha, beta) {
  const map = new Map();

  const ingest = (pokemon, sourceLabel) => {
    const list = Array.isArray(pokemon?.pokemon_abilities) ? pokemon.pokemon_abilities : [];
    for (const entry of list) {
      const ab = entry?.abilities || entry;
      const slug = String(ab?.name || ab?.slug || '').toLowerCase();
      if (!slug) continue;
      const displayName = ab?.display_name || formatSlugTitle(slug);
      if (map.has(slug)) {
        const existing = map.get(slug);
        if (existing.source !== sourceLabel) existing.source = 'Shared';
      } else {
        map.set(slug, {
          name: slug,
          display_name: displayName,
          short_effect:
            ab?.short_effect ||
            ab?.effect ||
            'Inherited genetic trait active during battle.',
          isHidden: Boolean(entry?.is_hidden || ab?.isHidden),
          source: sourceLabel,
        });
      }
    }
  };

  ingest(alpha, 'Head');
  ingest(beta, 'Body');

  if (map.size === 0) {
    return [
      {
        name: 'genetic-synergy',
        display_name: 'Genetic Synergy',
        short_effect: 'Stabilizes spliced DNA to maintain peak offensive and defensive output.',
        isHidden: false,
        source: 'Shared',
      },
    ];
  }

  return Array.from(map.values());
}

export function synthesizeSplicedAbility(alpha, beta, abilities, types) {
  const headAb = abilities.find((a) => a.source === 'Head' || a.source === 'Shared') || abilities[0];
  const bodyAb = abilities.find((a) => a.source === 'Body') || abilities[1] || headAb;
  const secondaryType = types[1] || types[0] || 'psychic';
  const prefix = TYPE_ABILITY_PREFIX[secondaryType] || 'Quantum';
  const headName = headAb?.display_name || 'Pressure';
  const bodyName = bodyAb?.display_name || 'Cursed Body';
  const alphaName = alpha?.display_name || 'Alpha';
  const betaName = beta?.display_name || 'Beta';

  const coreWord = headName.split(' ').pop() || 'Force';
  const splicedName = `${prefix} ${coreWord}`;
  return {
    name: splicedName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    display_name: splicedName,
    formula: `${alphaName}'s ${headName} + ${betaName}'s ${bodyName}`,
    short_effect: `Combines ${headName} and ${bodyName} into a unified spliced combat trait.`,
  };
}

export function synthesizeSignatureMove(types, stats) {
  const primary = types[0] || 'psychic';
  const secondary = types[1] || types[0] || 'ghost';
  const isPhysical = Number(stats?.attack || 80) > Number(stats?.special_attack || 80) + 12;

  let displayName;
  if (
    (primary === 'psychic' && secondary === 'ghost') ||
    (primary === 'ghost' && secondary === 'psychic')
  ) {
    displayName = 'Spectral Psy-Blast';
  } else {
    const p1 = TYPE_MOVE_PREFIX[secondary] || 'Hyper';
    const p2 = TYPE_MOVE_PREFIX[primary] || 'Nova';
    const suf = TYPE_MOVE_SUFFIX[primary] || 'Blast';
    displayName = p1 === p2 ? `${p1} ${suf}` : `${p1} ${p2}-${suf}`;
  }

  return {
    id: `sig-${primary}-${secondary}`,
    name: displayName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    display_name: displayName,
    type_name: primary,
    secondary_type_name: secondary,
    damage_class: isPhysical ? 'physical' : 'special',
    power: 110,
    accuracy: 95,
    pp: 5,
    priority: 0,
    isSignatureSpliced: true,
    short_effect: `Unique spliced signature attack channeling fused ${primary.toUpperCase()} & ${secondary.toUpperCase()} energy.`,
    source: 'Spliced Signature',
  };
}

export function generateFusionEpithet(types = []) {
  const secondary = types[1] || types[0] || 'psychic';
  const noun = TYPE_EPITHET_NOUN[secondary] || 'Hybrid';
  return `The Spliced ${noun} Pokémon`;
}

export function buildCombinedMovePool(alpha, beta, fusionTypes = []) {
  const bySlug = new Map();

  const ingest = (pokemon, sourceLabel) => {
    const list = Array.isArray(pokemon?.pokemon_moves) ? pokemon.pokemon_moves : [];
    for (const row of list) {
      const m = row?.moves || row;
      const slug = String(m?.name || '').toLowerCase();
      if (!slug) continue;
      const damageClass = String(m?.damage_class || 'physical').toLowerCase();
      const power = m?.power != null ? Number(m.power) : null;
      if (damageClass !== 'status' && (!power || power <= 0)) continue;
      if (bySlug.has(slug)) {
        const existing = bySlug.get(slug);
        if (existing.source !== sourceLabel) existing.source = 'Shared';
        continue;
      }
      bySlug.set(slug, {
        id: m?.id || slug,
        name: slug,
        display_name: m?.display_name || formatSlugTitle(slug),
        type_name: String(m?.type_name || 'normal').toLowerCase(),
        damage_class: damageClass,
        power: power || 0,
        accuracy: m?.accuracy != null ? Number(m.accuracy) : 100,
        pp: Math.max(1, Number(m?.pp || 15)),
        priority: Number(m?.priority || 0),
        short_effect: m?.short_effect || '',
        source: sourceLabel,
      });
    }
  };

  ingest(alpha, 'Head');
  ingest(beta, 'Body');

  const fallbackTypes = Array.from(
    new Set([...fusionTypes, 'ghost', 'psychic', 'poison', 'dark', 'fighting'])
  );
  for (const t of fallbackTypes) {
    if (bySlug.size >= 8) break;
    const fb = FALLBACK_MOVE_BY_TYPE[t];
    if (fb && !bySlug.has(fb.name)) {
      bySlug.set(fb.name, {
        ...fb,
        id: `fallback-${fb.name}`,
        short_effect: 'Lab-synthesized move derived from parent elemental DNA.',
        source: 'Lab Core',
      });
    }
  }

  return Array.from(bySlug.values()).sort(
    (x, y) =>
      (y.power || 0) - (x.power || 0) ||
      (y.priority || 0) - (x.priority || 0) ||
      x.display_name.localeCompare(y.display_name)
  );
}

export function recommendFusionMoveset(movePool = [], fusionTypes = [], stats = {}) {
  const atk = Number(stats.attack || 80);
  const spa = Number(stats.special_attack || 80);
  const typeSet = new Set((fusionTypes || []).map((t) => String(t).toLowerCase()));

  const damaging = movePool.filter((m) => m.damage_class !== 'status' && m.power > 0);
  const sourceList = damaging.length >= 4 ? damaging : movePool;

  const scoreMove = (m) => {
    const isStab = typeSet.has(m.type_name) ? 1.45 : 1.0;
    const statFit =
      m.damage_class === 'physical'
        ? atk >= spa
          ? 1.2
          : 0.82
        : m.damage_class === 'special'
          ? spa >= atk
            ? 1.2
            : 0.82
          : 0.5;
    const acc = (m.accuracy ?? 100) / 100;
    const prioBonus = m.priority > 0 ? 18 : 0;
    const powerCap = Math.min(130, m.power || 0);
    return powerCap * isStab * statFit * (0.65 + 0.35 * acc) + prioBonus;
  };

  const ranked = [...sourceList].sort((a, b) => scoreMove(b) - scoreMove(a));
  const picked = [];
  const usedTypes = new Set();

  for (const m of ranked) {
    if (picked.length >= 4) break;
    if (!usedTypes.has(m.type_name)) {
      picked.push(m);
      usedTypes.add(m.type_name);
    }
  }
  for (const m of ranked) {
    if (picked.length >= 4) break;
    if (!picked.some((p) => p.name === m.name)) {
      picked.push(m);
    }
  }

  return picked.slice(0, 4);
}

export function evaluateFusionSynergy({ stats, defensiveProfile, offensiveCoverage, alphaId, betaId }) {
  const bst = stats?.base_stat_total || 400;
  const bstScore = Math.min(48, Math.max(10, ((bst - 280) / 420) * 48));

  const weakCount =
    (defensiveProfile?.weaknesses?.length || 0) +
    (defensiveProfile?.doubleWeaknesses?.length || 0) * 2;
  const resistCount =
    (defensiveProfile?.resistances?.length || 0) +
    (defensiveProfile?.doubleResistances?.length || 0) * 1.5 +
    (defensiveProfile?.immunities?.length || 0) * 2.2;
  const defenseScore = Math.min(28, Math.max(4, 14 + resistCount * 1.6 - weakCount * 2.1));

  const seCount = offensiveCoverage?.superEffectiveAgainst?.length || 0;
  const offenseScore = Math.min(24, Math.max(6, seCount * 2.4));

  const score = Math.round(Math.min(100, Math.max(18, bstScore + defenseScore + offenseScore)));

  // Sync Rate (78%..99%) — deterministic per pair & synergy
  const pairSeed = ((Number(alphaId || 1) * 31 + Number(betaId || 2) * 17) % 9);
  const syncRate =
    Number(alphaId) === 150 && Number(betaId) === 94
      ? 94
      : Math.min(99, Math.max(78, Math.round(74 + score * 0.22 + pairSeed * 0.6)));

  const stabilityLabel =
    syncRate >= 92 ? 'PERFECT' : syncRate >= 85 ? 'Stable Fusion' : 'Volatile Sync';

  const combatPower = Math.round(bst * (syncRate / 100) * 22.3);

  let tier = 'B';
  let rankLabel = 'B-Rank';
  let classLabel = 'B-CLASS HYBRID';
  if (score >= 86 || bst >= 640) {
    tier = 'S+';
    rankLabel = 'S+-Rank';
    classLabel = 'S+-CLASS APEX HYBRID';
  } else if (score >= 74 || bst >= 575) {
    tier = 'S';
    rankLabel = 'S-Rank';
    classLabel = 'S-CLASS HYBRID';
  } else if (score >= 62 || bst >= 510) {
    tier = 'A';
    rankLabel = 'A-Rank';
    classLabel = 'A-CLASS HYBRID';
  } else if (score >= 48) {
    tier = 'B';
    rankLabel = 'B-Rank';
    classLabel = 'B-CLASS HYBRID';
  } else {
    tier = 'C';
    rankLabel = 'C-Rank';
    classLabel = 'C-CLASS HYBRID';
  }

  const maxOffense = Math.max(stats.attack, stats.special_attack);
  const bulk = stats.hp + Math.max(stats.defense, stats.special_defense);
  let role = 'Balanced Hybrid';
  if (stats.speed >= 105 && maxOffense >= 110) {
    role = stats.special_attack >= stats.attack ? 'Hyper Special Sweeper' : 'Hyper Physical Sweeper';
  } else if (maxOffense >= 120) {
    role = stats.special_attack >= stats.attack ? 'Special Wallbreaker' : 'Physical Breaker';
  } else if (bulk >= 210) {
    role = 'Fortress Tank';
  } else if (Math.abs(stats.attack - stats.special_attack) <= 12 && maxOffense >= 95) {
    role = 'Mixed Striker';
  } else if (stats.speed >= 100) {
    role = 'Speedster Skirmisher';
  }

  const highlights = [];
  if (defensiveProfile?.immunities?.length > 0) {
    highlights.push(`Immune to ${defensiveProfile.immunities.map((t) => t.toUpperCase()).join(', ')}`);
  }
  if (defensiveProfile?.doubleWeaknesses?.length === 0) {
    highlights.push('Zero 4× critical weaknesses');
  } else {
    highlights.push(
      `Watch out for 4× ${defensiveProfile.doubleWeaknesses.map((t) => t.toUpperCase()).join(', ')}`
    );
  }
  if (seCount >= 5) {
    highlights.push(`STAB hits ${seCount} types super-effectively`);
  }
  if (stats.deltaVsAvg > 0) {
    highlights.push(`+${stats.deltaVsAvg} BST over parent average`);
  }

  return {
    score,
    syncRate,
    stabilityLabel,
    combatPower,
    tier,
    rankLabel,
    classLabel,
    role,
    highlights: highlights.slice(0, 4),
  };
}

export function buildFusedPokemon(
  alpha,
  beta,
  {
    mode = 'balanced',
    customTypes = null,
    selectedAbilitySlug = null,
    selectedMoveSlugs = null,
    customName = '',
    spliceStyle = 'composite',
    typeMatrix = null,
  } = {}
) {
  if (!alpha || !beta) return null;

  const autoName = generateFusionName(alpha.display_name || alpha.name, beta.display_name || beta.name);
  const displayName = String(customName || '').trim() || autoName;
  const stats = computeFusedStats(alpha, beta, mode);
  const typeInfo = resolveFusionTypes(alpha, beta, customTypes);
  const abilities = resolveFusionAbilities(alpha, beta);
  const splicedAbility = synthesizeSplicedAbility(alpha, beta, abilities, typeInfo.types);
  const selectedAbility =
    abilities.find((ab) => ab.name === selectedAbilitySlug) || abilities[0];
  const signatureMove = synthesizeSignatureMove(typeInfo.types, stats);
  const movePool = buildCombinedMovePool(alpha, beta, typeInfo.types);

  let selectedMoves = [];
  if (Array.isArray(selectedMoveSlugs) && selectedMoveSlugs.length > 0) {
    selectedMoves = selectedMoveSlugs
      .map((slug) => movePool.find((m) => m.name === slug))
      .filter(Boolean)
      .slice(0, 4);
  }
  if (selectedMoves.length < 4) {
    const recommended = recommendFusionMoveset(movePool, typeInfo.types, stats);
    for (const m of recommended) {
      if (selectedMoves.length >= 4) break;
      if (!selectedMoves.some((sm) => sm.name === m.name)) {
        selectedMoves.push(m);
      }
    }
  }

  // Completed moveset replaces slot 3 with the unique spliced signature move for victory showcase & battle
  const completedMoves = [
    selectedMoves[0],
    selectedMoves[1],
    signatureMove,
    selectedMoves[2] || selectedMoves[3],
  ].filter(Boolean);

  const resolvedMatrix = resolveActiveTypeMatrix(typeMatrix);
  const defensiveProfile = calculateTypeEffectiveness(typeInfo.types, resolvedMatrix);
  const offensiveCoverage = calculateOffensiveCoverage(typeInfo.types, resolvedMatrix);
  const synergy = evaluateFusionSynergy({
    stats,
    defensiveProfile,
    offensiveCoverage,
    alphaId: alpha.species_id || alpha.id,
    betaId: beta.species_id || beta.id,
  });

  const dexA = String(alpha.species_id || alpha.id).padStart(3, '0');
  const dexB = String(beta.species_id || beta.id).padStart(3, '0');

  return {
    uid: `fusion-${alpha.id}-${beta.id}-${mode}-${typeInfo.types.join('-')}`,
    name: displayName,
    autoName,
    dexPair: `#${dexA}-${dexB}`,
    codename: `LAB #${dexA}×${dexB}`,
    epithet: generateFusionEpithet(typeInfo.types),
    mode,
    spliceStyle,
    primary_type: typeInfo.primary_type,
    secondary_type: typeInfo.secondary_type,
    types: typeInfo.types,
    availableTypes: typeInfo.availableTypes,
    stats,
    abilities,
    splicedAbility,
    selectedAbility,
    signatureMove,
    movePool,
    selectedMoves,
    completedMoves,
    defensiveProfile,
    offensiveCoverage,
    synergy,
    alpha: {
      id: alpha.id,
      species_id: alpha.species_id || alpha.id,
      name: alpha.name || '',
      display_name: alpha.display_name || alpha.name,
      form_classification: alpha.form_classification || 'default',
      primary_type: alpha.primary_type,
      secondary_type: alpha.secondary_type,
      artworkUrl: extractPokemonArtwork(alpha),
      stats: extractStats(alpha),
    },
    beta: {
      id: beta.id,
      species_id: beta.species_id || beta.id,
      name: beta.name || '',
      display_name: beta.display_name || beta.name,
      form_classification: beta.form_classification || 'default',
      primary_type: beta.primary_type,
      secondary_type: beta.secondary_type,
      artworkUrl: extractPokemonArtwork(beta),
      stats: extractStats(beta),
    },
  };
}

/**
 * Dual-source Pokémon loader: tries Supabase Pokédex first, then falls back cleanly
 * to live PokéAPI (`https://pokeapi.co/api/v2/pokemon/{idOrName}`) so every Gen 1–9
 * specimen always loads authentic stats, official artwork, types, abilities & moves.
 */
const pokeApiMemoryCache = new Map();

function normalizePokeApiPayload(data) {
  const statsMap = {};
  for (const st of data.stats || []) {
    const key = String(st?.stat?.name || '').replace(/-/g, '_');
    statsMap[key] = Number(st?.base_stat || 70);
  }
  const hp = statsMap.hp ?? 70;
  const attack = statsMap.attack ?? 70;
  const defense = statsMap.defense ?? 70;
  const special_attack = statsMap.special_attack ?? 70;
  const special_defense = statsMap.special_defense ?? 70;
  const speed = statsMap.speed ?? 70;
  const bst = hp + attack + defense + special_attack + special_defense + speed;

  const sortedTypes = [...(data.types || [])].sort((a, b) => (a.slot || 0) - (b.slot || 0));
  const primary_type = sortedTypes[0]?.type?.name || 'normal';
  const secondary_type = sortedTypes[1]?.type?.name || null;

  const artwork =
    data.sprites?.other?.['official-artwork']?.front_default ||
    data.sprites?.front_default ||
    `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${data.id}.png`;

  return {
    id: data.id,
    species_id: data.id,
    name: data.name,
    display_name: formatSlugTitle(data.name),
    primary_type,
    secondary_type,
    base_stat_total: bst,
    official_artwork_url: artwork,
    front_default_sprite: data.sprites?.front_default || artwork,
    pokemon_stats: {
      hp,
      attack,
      defense,
      special_attack,
      special_defense,
      speed,
      base_stat_total: bst,
    },
    pokemon_abilities: (data.abilities || []).map((ab) => ({
      slot: ab.slot,
      is_hidden: Boolean(ab.is_hidden),
      abilities: {
        name: ab.ability?.name || 'pressure',
        display_name: formatSlugTitle(ab.ability?.name || 'pressure'),
        short_effect: 'Authentic ability sourced from PokéAPI genome data.',
      },
    })),
    pokemon_moves: [],
  };
}

export async function fetchFusionSpecimen(idOrName) {
  const key = String(idOrName).trim().toLowerCase();
  if (!key) throw new Error('Invalid Pokémon identifier.');
  if (pokeApiMemoryCache.has(key)) return pokeApiMemoryCache.get(key);

  const numericId = Number(idOrName);
  if (Number.isInteger(numericId) && numericId > 0) {
    try {
      const dbRow = await fetchPokemonDetail(numericId);
      if (dbRow) {
        pokeApiMemoryCache.set(key, dbRow);
        return dbRow;
      }
    } catch {
      // Fall through to live PokéAPI
    }
  }

  const res = await fetch(`${POKEAPI_BASE_URL}/pokemon/${encodeURIComponent(key)}`);
  if (!res.ok) {
    throw new Error(`Could not load Pokémon "${idOrName}" from PokéAPI.`);
  }
  const json = await res.json();
  const normalized = normalizePokeApiPayload(json);
  pokeApiMemoryCache.set(key, normalized);
  pokeApiMemoryCache.set(String(normalized.id), normalized);
  return normalized;
}

export async function searchFusionSpecimens(query = '', limit = 14) {
  const trimmed = String(query || '').trim();
  try {
    const dbResults = await searchPokemonQuick(trimmed, limit);
    if (Array.isArray(dbResults) && dbResults.length > 0) {
      return dbResults;
    }
  } catch {
    // Fallback to quick curated list + live PokéAPI exact lookup
  }

  const lower = trimmed.toLowerCase();
  const localMatches = QUICK_POPULAR_LIST.filter(
    (p) =>
      !lower ||
      p.display_name.toLowerCase().includes(lower) ||
      p.name.includes(lower) ||
      String(p.id) === lower.replace(/^#/, '')
  );

  if (localMatches.length > 0 || !lower) {
    return localMatches.slice(0, limit);
  }

  // Try exact PokéAPI lookup for custom Gen 1-9 names/numbers
  try {
    const exact = await fetchFusionSpecimen(lower.replace(/^#/, ''));
    return exact ? [exact] : [];
  } catch {
    return [];
  }
}

export function buildOpponentFighter(pokemon) {
  if (!pokemon) return null;
  if (pokemon.isFusionFighter) return pokemon;
  const stats = extractStats(pokemon);
  const types = [pokemon.primary_type, pokemon.secondary_type]
    .filter(Boolean)
    .map((t) => String(t).toLowerCase());
  const pool = buildCombinedMovePool(pokemon, null, types);
  const moves = recommendFusionMoveset(pool, types, stats);
  const abilities = resolveFusionAbilities(pokemon, null);

  return {
    id: pokemon.id,
    isFusionFighter: false,
    name: pokemon.display_name || pokemon.name,
    types,
    stats,
    selectedMoves: moves,
    selectedAbility: abilities[0],
    artworkUrl: extractPokemonArtwork(pokemon),
  };
}

export function computeFusionMoveDamage(attacker, defender, move, typeMatrix, rng = Math.random) {
  const resolvedMatrix = resolveActiveTypeMatrix(typeMatrix);
  const safeMove = move || FALLBACK_MOVE_BY_TYPE.normal;
  const accuracy = safeMove.accuracy == null ? 100 : Number(safeMove.accuracy);
  if (accuracy < 100 && rng() * 100 > accuracy) {
    return {
      damage: 0,
      missed: true,
      critical: false,
      effectiveness: 1,
      stab: false,
      drainHeal: 0,
      recoilDamage: 0,
    };
  }

  if (safeMove.damage_class === 'status' || !safeMove.power || safeMove.power <= 0) {
    return {
      damage: 0,
      missed: false,
      critical: false,
      effectiveness: 1,
      stab: false,
      isStatus: true,
      drainHeal: 0,
      recoilDamage: 0,
    };
  }

  const moveType = String(safeMove.type_name || 'normal').toLowerCase();
  const defEff = calculateTypeEffectiveness(defender.types || ['normal'], resolvedMatrix);
  const effectiveness = defEff.multipliers?.[moveType] ?? 1;

  if (effectiveness === 0) {
    return {
      damage: 0,
      missed: false,
      critical: false,
      effectiveness: 0,
      stab: false,
      drainHeal: 0,
      recoilDamage: 0,
    };
  }

  const isPhysical = safeMove.damage_class === 'physical';
  const atkStat = computeBattleStat(
    isPhysical ? attacker.stats.attack : attacker.stats.special_attack
  );
  const defStat = Math.max(
    1,
    computeBattleStat(isPhysical ? defender.stats.defense : defender.stats.special_defense)
  );

  const stab = (attacker.types || []).includes(moveType);
  const critical = rng() < 0.0625;
  const randomRoll = 0.85 + rng() * 0.15;

  const baseDamage = (((2 * 50) / 5 + 2) * safeMove.power * (atkStat / defStat)) / 50 + 2;
  const rawDamage =
    baseDamage *
    (stab ? 1.5 : 1) *
    effectiveness *
    (critical ? 1.5 : 1) *
    randomRoll;

  const damage = Math.max(1, Math.floor(rawDamage));
  const mechanics = parseMoveMechanics(safeMove);
  const drainHeal = mechanics.drainFraction > 0 ? Math.max(1, Math.floor(damage * mechanics.drainFraction)) : 0;
  const recoilDamage = mechanics.recoilFraction > 0 ? Math.max(1, Math.floor(damage * mechanics.recoilFraction)) : 0;

  return {
    damage,
    missed: false,
    critical,
    effectiveness,
    stab,
    drainHeal,
    recoilDamage,
  };
}

export function pickBestCpuMove(cpuFighter, targetFighter, typeMatrix) {
  const moves = cpuFighter?.selectedMoves?.length ? cpuFighter.selectedMoves : [FALLBACK_MOVE_BY_TYPE.normal];
  let bestMove = moves[0];
  let bestScore = -1;
  for (const m of moves) {
    const sample = computeFusionMoveDamage(cpuFighter, targetFighter, m, typeMatrix, () => 0.5);
    const accFactor = (m.accuracy ?? 100) / 100;
    const score = sample.damage * accFactor + (m.priority > 0 ? 12 : 0);
    if (score > bestScore) {
      bestScore = score;
      bestMove = m;
    }
  }
  return bestMove;
}

export function createFusionDuelState(playerFusion, opponentFighter) {
  const playerMaxHp = computeBattleHp(playerFusion.stats.hp);
  const opponentMaxHp = computeBattleHp(opponentFighter.stats.hp);
  const activeMoves = playerFusion.completedMoves?.length
    ? playerFusion.completedMoves
    : playerFusion.selectedMoves;

  return {
    turn: 1,
    status: 'active',
    player: {
      name: playerFusion.name,
      types: playerFusion.types,
      stats: playerFusion.stats,
      moves: activeMoves,
      hp: playerMaxHp,
      maxHp: playerMaxHp,
      lastHit: null,
    },
    opponent: {
      name: opponentFighter.name,
      types: opponentFighter.types,
      stats: opponentFighter.stats,
      moves: opponentFighter.selectedMoves,
      hp: opponentMaxHp,
      maxHp: opponentMaxHp,
      lastHit: null,
    },
    log: [
      `Lab Battle initialized: ${playerFusion.name} vs ${opponentFighter.name}!`,
    ],
  };
}

function formatEffectivenessNote(mult) {
  if (mult === 0) return 'It had no effect!';
  if (mult >= 4) return 'Quadruple super effective!';
  if (mult >= 2) return 'Super effective!';
  if (mult <= 0.25) return 'Barely scratched...';
  if (mult < 1) return 'Not very effective.';
  return '';
}

export function resolveFusionDuelTurn(state, playerMove, typeMatrix, rng = Math.random) {
  if (!state || state.status !== 'active') return state;

  const next = {
    ...state,
    turn: state.turn + 1,
    player: { ...state.player, lastHit: null },
    opponent: { ...state.opponent, lastHit: null },
    log: [...state.log],
  };

  const oppMove = pickBestCpuMove(
    { ...next.opponent, selectedMoves: next.opponent.moves },
    next.player,
    typeMatrix
  );

  const pPrio = Number(playerMove?.priority || 0);
  const oPrio = Number(oppMove?.priority || 0);
  const pSpeed = computeBattleStat(next.player.stats.speed);
  const oSpeed = computeBattleStat(next.opponent.stats.speed);

  const playerFirst =
    pPrio !== oPrio
      ? pPrio > oPrio
      : pSpeed !== oSpeed
        ? pSpeed > oSpeed
        : rng() >= 0.5;

  const order = playerFirst
    ? [
        { side: 'player', attacker: next.player, defender: next.opponent, move: playerMove },
        { side: 'opponent', attacker: next.opponent, defender: next.player, move: oppMove },
      ]
    : [
        { side: 'opponent', attacker: next.opponent, defender: next.player, move: oppMove },
        { side: 'player', attacker: next.player, defender: next.opponent, move: playerMove },
      ];

  for (const action of order) {
    if (next.player.hp <= 0 || next.opponent.hp <= 0) break;

    const result = computeFusionMoveDamage(
      action.attacker,
      action.defender,
      action.move,
      typeMatrix,
      rng
    );

    if (result.missed) {
      next.log.push(`${action.attacker.name} used ${action.move.display_name}, but it missed!`);
      continue;
    }

    if (result.isStatus) {
      const heal = Math.floor(action.attacker.maxHp * 0.2);
      action.attacker.hp = Math.min(action.attacker.maxHp, action.attacker.hp + heal);
      next.log.push(`${action.attacker.name} used ${action.move.display_name} and surged power (+${heal} HP)!`);
      continue;
    }

    action.defender.hp = Math.max(0, action.defender.hp - result.damage);
    action.defender.lastHit = {
      damage: result.damage,
      effectiveness: result.effectiveness,
      critical: result.critical,
      moveName: action.move.display_name,
      moveType: action.move.type_name,
    };

    const effNote = formatEffectivenessNote(result.effectiveness);
    const critNote = result.critical ? ' CRITICAL HIT!' : '';
    next.log.push(
      `${action.attacker.name} used ${action.move.display_name} for ${result.damage} dmg.${critNote}${effNote ? ` ${effNote}` : ''}`
    );

    if (result.drainHeal > 0 && action.attacker.hp > 0) {
      action.attacker.hp = Math.min(action.attacker.maxHp, action.attacker.hp + result.drainHeal);
      next.log.push(`${action.attacker.name} drained ${result.drainHeal} HP!`);
    }
    if (result.recoilDamage > 0 && action.attacker.hp > 0) {
      action.attacker.hp = Math.max(0, action.attacker.hp - result.recoilDamage);
      next.log.push(`${action.attacker.name} took ${result.recoilDamage} recoil dmg!`);
    }
  }

  if (next.opponent.hp <= 0) {
    next.status = 'victory';
    next.log.push(`VICTORY! ${next.player.name} overpowered ${next.opponent.name}!`);
  } else if (next.player.hp <= 0) {
    next.status = 'defeat';
    next.log.push(`DEFEAT! ${next.opponent.name} knocked out ${next.player.name}.`);
  }

  next.log = next.log.slice(-14);
  return next;
}

export function simulateFusionMatchupBatch(playerFusion, opponentFighter, typeMatrix, runs = 20) {
  let wins = 0;
  let totalTurns = 0;
  let totalHpPct = 0;

  for (let i = 0; i < runs; i += 1) {
    let state = createFusionDuelState(playerFusion, opponentFighter);
    let safety = 0;
    while (state.status === 'active' && safety < 30) {
      const move = pickBestCpuMove(
        { ...state.player, selectedMoves: state.player.moves },
        state.opponent,
        typeMatrix
      );
      state = resolveFusionDuelTurn(state, move, typeMatrix);
      safety += 1;
    }
    if (state.status === 'victory') {
      wins += 1;
      totalHpPct += (state.player.hp / Math.max(1, state.player.maxHp)) * 100;
    }
    totalTurns += safety;
  }

  const winRate = Math.round((wins / Math.max(1, runs)) * 100);
  const avgRemainingHpPct = wins > 0 ? Math.round(totalHpPct / wins) : 0;
  const avgTurns = Number((totalTurns / Math.max(1, runs)).toFixed(1));

  let verdict = 'Even Clash';
  if (winRate >= 85) verdict = 'Dominant Matchup';
  else if (winRate >= 62) verdict = 'Favorable Matchup';
  else if (winRate <= 20) verdict = 'Hard Countered';
  else if (winRate <= 40) verdict = 'Underdog Matchup';

  return {
    runs,
    wins,
    losses: runs - wins,
    winRate,
    avgRemainingHpPct,
    avgTurns,
    verdict,
  };
}

function sanitizeHybridArtworkUrl(url) {
  if (!url || typeof url !== 'string') return null;
  if (url.includes('ifd-spaces.sfo2.cdn.digitaloceanspaces.com')) return null;
  return url;
}

export function loadFusionVault() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(FUSION_VAULT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item) => ({
      ...item,
      generatedArtworkUrl: sanitizeHybridArtworkUrl(item?.generatedArtworkUrl),
    }));
  } catch {
    return [];
  }
}

export function saveFusionToVault(fusion) {
  if (!fusion) return [];
  const snapshot = {
    id: `${fusion.uid}-${Date.now()}`,
    uid: fusion.uid,
    name: fusion.name,
    dexPair: fusion.dexPair,
    codename: fusion.codename,
    mode: fusion.mode,
    spliceStyle: fusion.spliceStyle,
    types: fusion.types,
    stats: fusion.stats,
    splicedAbility: fusion.splicedAbility,
    selectedAbility: fusion.selectedAbility,
    signatureMove: fusion.signatureMove,
    selectedMoves: fusion.selectedMoves,
    completedMoves: fusion.completedMoves,
    synergy: fusion.synergy,
    alpha: fusion.alpha,
    beta: fusion.beta,
    generatedArtworkUrl: sanitizeHybridArtworkUrl(fusion.generatedArtworkUrl),
    savedAt: new Date().toISOString(),
  };

  const existing = loadFusionVault().filter(
    (item) => item.uid !== fusion.uid || item.name !== fusion.name
  );
  const next = [snapshot, ...existing].slice(0, MAX_VAULT_FUSIONS);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(FUSION_VAULT_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  }
  return next;
}

export function deleteFusionFromVault(vaultItemId) {
  const next = loadFusionVault().filter((item) => item.id !== vaultItemId);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(FUSION_VAULT_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  }
  return next;
}
