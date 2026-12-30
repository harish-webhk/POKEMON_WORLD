import { AVATAR_PRESETS, getAvatarUrl } from '../data/avatars.js';
import pokemon3dManifest from './pokemon3dManifest.json';

/**
 * Authoritative Partner Pokémon 3D Metadata & Verified GLB Asset Registry.
 * Maps equipped partner Pokémon (`avatarKey` + progression collection entry)
 * to proportional real-world heights beside a ~1.72m human Trainer, type accent,
 * and verified Draco/WebP `.glb` model URLs from Pokemon-3D-api/assets (or an
 * optional `VITE_POKEMON_3D_BASE_URL` mirror).
 */

const POKEMON_3D_CDN_BASE =
  'https://raw.githubusercontent.com/Pokemon-3D-api/assets/main/models/opt';

const REGULAR_GLB_ID_SET = new Set(pokemon3dManifest?.regularIds || []);
const FORM_GLB_PATH_SET = new Set(pokemon3dManifest?.formPaths || []);

/**
 * Unified Species Scale Configuration (base values in Showcase meters beside a ~1.72m Trainer).
 * - `targetHeight`: Desired vertical visual height in Showcase meters.
 * - `maxExtent`: Maximum horizontal (X/Z) footprint cap in Showcase meters so long/wide-winged
 *   models (e.g., Rayquaza, Mega Rayquaza, Kyogre, Ho-Oh, Gyarados, Eternatus) never inflate
 *   excessively when scaled by height alone.
 * - `hoverY`: Subtle idle ground clearance for floating/serpentine Pokémon.
 */
export const ARENA_STAGE_SCALE_MULTIPLIER = 1.12;

export const POKEMON_ARCHETYPES = Object.freeze({
  BIPEDAL: 'bipedal',
  QUADRUPED: 'quadruped',
  SERPENTINE: 'serpentine',
  FLYER: 'flyer',
});

export const SERPENTINE_SPECIES_SET = new Set([
  'rayquaza',
  'rayquaza-mega',
  'gyarados',
  'gyarados-mega',
  'milotic',
  'dragonair',
  'dratini',
  'onix',
  'steelix',
  'steelix-mega',
  'serperior',
  'servine',
  'ekans',
  'arbok',
  'seviper',
  'huntail',
  'gorebyss',
  'eelektross',
  'giratina-origin',
  'eternatus',
  'eternatus-eternamax',
  'zygarde',
  'zygarde-50',
]);

export const QUADRUPED_SPECIES_SET = new Set([
  'bulbasaur',
  'ivysaur',
  'venusaur',
  'venusaur-mega',
  'eevee',
  'vaporeon',
  'jolteon',
  'flareon',
  'espeon',
  'umbreon',
  'metagross',
  'metagross-mega',
  'dialga',
  'arceus',
  'xerneas',
  'solgaleo',
  'suicune',
  'entei',
  'raikou',
  'kyogre',
  'kyogre-primal',
  'zygarde-10',
]);

export const FLYER_SPECIES_SET = new Set([
  'raichu-alola',
  'mewtwo',
  'mewtwo-mega-y',
  'lugia',
  'ho-oh',
  'yveltal',
  'lunala',
  'necrozma-ultra',
  'necrozma-dawn',
  'hydreigon',
  'volcarona',
  'aegislash',
  'dragapult',
  'latias',
  'latios',
  'articuno',
  'zapdos',
  'moltres',
  'uxie',
  'mesprit',
  'azelf',
  'hoopa',
  'hoopa-unbound',
  'deoxys',
  'deoxys-attack',
  'darkrai',
  'cresselia',
  'nihilego',
  'xurkitree',
  'kartana',
  'thundurus',
  'thundurus-therian',
  'tornadus-therian',
  'landorus-therian',
  'calyrex-shadow',
  'terapagos',
  'marshadow',
  'zeraora',
]);

export function resolvePokemonArchetype(speciesKey = '', types = []) {
  const cleanKey = String(speciesKey || '').trim().toLowerCase();
  if (SERPENTINE_SPECIES_SET.has(cleanKey)) return POKEMON_ARCHETYPES.SERPENTINE;
  if (FLYER_SPECIES_SET.has(cleanKey)) return POKEMON_ARCHETYPES.FLYER;
  if (QUADRUPED_SPECIES_SET.has(cleanKey)) return POKEMON_ARCHETYPES.QUADRUPED;
  // Pure flying-primary flyers (outside grounded wing-walkers like Charizard/Dragonite) hover gently
  const normalizedTypes = (types || []).map((t) => String(t || '').toLowerCase());
  if (normalizedTypes[0] === 'flying') return POKEMON_ARCHETYPES.FLYER;
  return POKEMON_ARCHETYPES.BIPEDAL;
}

export const SPECIES_SCALE_MAP = {
  pikachu: { targetHeight: 0.66, maxExtent: 1.1, arenaMaxDim: 1.45, primaryType: 'electric', dexId: 25 },
  raichu: { targetHeight: 0.94, maxExtent: 1.45, arenaMaxDim: 1.85, primaryType: 'electric', dexId: 26 },
  'raichu-alola': { targetHeight: 0.9, maxExtent: 1.45, arenaMaxDim: 1.85, primaryType: 'electric', dexId: 10100, hoverY: 0.6 },
  charmander: { targetHeight: 0.72, maxExtent: 1.15, arenaMaxDim: 1.5, primaryType: 'fire', dexId: 4 },
  charmeleon: { targetHeight: 1.08, maxExtent: 1.55, arenaMaxDim: 1.95, primaryType: 'fire', dexId: 5 },
  charizard: { targetHeight: 1.56, maxExtent: 2.55, arenaMaxDim: 2.45, primaryType: 'fire', dexId: 6 },
  'charizard-mega-x': { targetHeight: 1.62, maxExtent: 2.65, arenaMaxDim: 2.55, primaryType: 'dragon', dexId: 10034 },
  'charizard-mega-y': { targetHeight: 1.62, maxExtent: 2.65, arenaMaxDim: 2.55, primaryType: 'fire', dexId: 10035 },
  'charizard-gmax': { targetHeight: 1.84, maxExtent: 2.95, arenaMaxDim: 2.75, primaryType: 'fire', dexId: 10196 },
  squirtle: { targetHeight: 0.68, maxExtent: 1.1, arenaMaxDim: 1.45, primaryType: 'water', dexId: 7 },
  wartortle: { targetHeight: 1.02, maxExtent: 1.5, arenaMaxDim: 1.9, primaryType: 'water', dexId: 8 },
  blastoise: { targetHeight: 1.48, maxExtent: 2.25, arenaMaxDim: 2.35, primaryType: 'water', dexId: 9 },
  'blastoise-mega': { targetHeight: 1.56, maxExtent: 2.35, arenaMaxDim: 2.45, primaryType: 'water', dexId: 10036 },
  bulbasaur: { targetHeight: 0.68, maxExtent: 1.15, arenaMaxDim: 1.5, primaryType: 'grass', dexId: 1 },
  ivysaur: { targetHeight: 0.98, maxExtent: 1.55, arenaMaxDim: 1.95, primaryType: 'grass', dexId: 2 },
  venusaur: { targetHeight: 1.46, maxExtent: 2.35, arenaMaxDim: 2.45, primaryType: 'grass', dexId: 3 },
  'venusaur-mega': { targetHeight: 1.54, maxExtent: 2.45, arenaMaxDim: 2.55, primaryType: 'grass', dexId: 10033 },
  eevee: { targetHeight: 0.6, maxExtent: 1.05, arenaMaxDim: 1.4, primaryType: 'normal', dexId: 133 },
  vaporeon: { targetHeight: 0.96, maxExtent: 1.55, arenaMaxDim: 1.85, primaryType: 'water', dexId: 134 },
  jolteon: { targetHeight: 0.92, maxExtent: 1.5, arenaMaxDim: 1.85, primaryType: 'electric', dexId: 135 },
  flareon: { targetHeight: 0.94, maxExtent: 1.5, arenaMaxDim: 1.85, primaryType: 'fire', dexId: 136 },
  espeon: { targetHeight: 0.94, maxExtent: 1.5, arenaMaxDim: 1.85, primaryType: 'psychic', dexId: 196 },
  umbreon: { targetHeight: 0.96, maxExtent: 1.5, arenaMaxDim: 1.85, primaryType: 'dark', dexId: 197 },
  gengar: { targetHeight: 1.06, maxExtent: 1.28, arenaMaxDim: 2.0, primaryType: 'ghost', dexId: 94 },
  'gengar-mega': { targetHeight: 1.22, maxExtent: 1.44, arenaMaxDim: 2.15, primaryType: 'ghost', dexId: 10038 },
  gyarados: { targetHeight: 1.68, maxExtent: 2.65, arenaMaxDim: 2.65, primaryType: 'water', dexId: 130, hoverY: 0.6 },
  'gyarados-mega': { targetHeight: 1.74, maxExtent: 2.75, arenaMaxDim: 2.7, primaryType: 'dark', dexId: 10041, hoverY: 0.6 },
  snorlax: { targetHeight: 1.62, maxExtent: 2.45, arenaMaxDim: 2.55, primaryType: 'normal', dexId: 143 },
  dragonite: { targetHeight: 1.64, maxExtent: 2.45, arenaMaxDim: 2.45, primaryType: 'dragon', dexId: 149 },
  mewtwo: { targetHeight: 1.6, maxExtent: 2.2, arenaMaxDim: 2.35, primaryType: 'psychic', dexId: 150 },
  'mewtwo-mega-x': { targetHeight: 1.66, maxExtent: 2.3, arenaMaxDim: 2.45, primaryType: 'psychic', dexId: 10043 },
  'mewtwo-mega-y': { targetHeight: 1.54, maxExtent: 2.15, arenaMaxDim: 2.3, primaryType: 'psychic', dexId: 10044, hoverY: 0.6 },
  suicune: { targetHeight: 1.48, maxExtent: 2.4, arenaMaxDim: 2.4, primaryType: 'water', dexId: 245 },
  lugia: { targetHeight: 1.74, maxExtent: 2.75, arenaMaxDim: 2.7, primaryType: 'psychic', dexId: 249, hoverY: 0.6 },
  'ho-oh': { targetHeight: 1.72, maxExtent: 2.75, arenaMaxDim: 2.7, primaryType: 'fire', dexId: 250, hoverY: 0.6 },
  tyranitar: { targetHeight: 1.64, maxExtent: 2.35, arenaMaxDim: 2.45, primaryType: 'rock', dexId: 248 },
  'tyranitar-mega': { targetHeight: 1.7, maxExtent: 2.45, arenaMaxDim: 2.55, primaryType: 'rock', dexId: 10049 },
  blaziken: { targetHeight: 1.52, maxExtent: 2.15, arenaMaxDim: 2.3, primaryType: 'fire', dexId: 257 },
  gardevoir: { targetHeight: 1.46, maxExtent: 1.85, arenaMaxDim: 2.2, primaryType: 'psychic', dexId: 282 },
  'gardevoir-mega': { targetHeight: 1.52, maxExtent: 1.95, arenaMaxDim: 2.25, primaryType: 'psychic', dexId: 10051 },
  milotic: { targetHeight: 1.62, maxExtent: 2.35, arenaMaxDim: 2.45, primaryType: 'water', dexId: 350, hoverY: 0.6 },
  salamence: { targetHeight: 1.52, maxExtent: 2.55, arenaMaxDim: 2.5, primaryType: 'dragon', dexId: 373 },
  'salamence-mega': { targetHeight: 1.58, maxExtent: 2.65, arenaMaxDim: 2.6, primaryType: 'dragon', dexId: 10089 },
  metagross: { targetHeight: 1.46, maxExtent: 2.55, arenaMaxDim: 2.5, primaryType: 'steel', dexId: 376 },
  'metagross-mega': { targetHeight: 1.54, maxExtent: 2.65, arenaMaxDim: 2.6, primaryType: 'steel', dexId: 10076 },
  kyogre: { targetHeight: 1.55, maxExtent: 2.65, arenaMaxDim: 2.6, primaryType: 'water', dexId: 382 },
  'kyogre-primal': { targetHeight: 1.62, maxExtent: 2.75, arenaMaxDim: 2.7, primaryType: 'water', dexId: 10077 },
  groudon: { targetHeight: 1.72, maxExtent: 2.65, arenaMaxDim: 2.65, primaryType: 'ground', dexId: 383 },
  'groudon-primal': { targetHeight: 1.78, maxExtent: 2.75, arenaMaxDim: 2.75, primaryType: 'ground', dexId: 10078 },
  rayquaza: { targetHeight: 1.8, maxExtent: 2.25, arenaMaxDim: 2.4, primaryType: 'dragon', dexId: 384, hoverY: 0.35 },
  'rayquaza-mega': { targetHeight: 1.82, maxExtent: 2.25, arenaMaxDim: 2.42, primaryType: 'dragon', dexId: 10079, hoverY: 0.35 },
  garchomp: { targetHeight: 1.6, maxExtent: 2.3, arenaMaxDim: 2.4, primaryType: 'dragon', dexId: 445 },
  'garchomp-mega': { targetHeight: 1.66, maxExtent: 2.4, arenaMaxDim: 2.5, primaryType: 'dragon', dexId: 10058 },
  lucario: { targetHeight: 1.24, maxExtent: 1.65, arenaMaxDim: 2.2, primaryType: 'fighting', dexId: 448 },
  'lucario-mega': { targetHeight: 1.32, maxExtent: 1.75, arenaMaxDim: 2.25, primaryType: 'fighting', dexId: 10059 },
  dialga: { targetHeight: 1.78, maxExtent: 2.65, arenaMaxDim: 2.65, primaryType: 'steel', dexId: 483 },
  palkia: { targetHeight: 1.78, maxExtent: 2.65, arenaMaxDim: 2.65, primaryType: 'water', dexId: 484 },
  giratina: { targetHeight: 1.78, maxExtent: 2.7, arenaMaxDim: 2.7, primaryType: 'ghost', dexId: 487 },
  'giratina-origin': { targetHeight: 1.8, maxExtent: 2.75, arenaMaxDim: 2.7, primaryType: 'ghost', dexId: 10007, hoverY: 0.6 },
  arceus: { targetHeight: 1.78, maxExtent: 2.65, arenaMaxDim: 2.65, primaryType: 'normal', dexId: 493 },
  hydreigon: { targetHeight: 1.54, maxExtent: 2.5, arenaMaxDim: 2.45, primaryType: 'dark', dexId: 635, hoverY: 0.6 },
  volcarona: { targetHeight: 1.4, maxExtent: 2.45, arenaMaxDim: 2.35, primaryType: 'bug', dexId: 637, hoverY: 0.6 },
  reshiram: { targetHeight: 1.74, maxExtent: 2.7, arenaMaxDim: 2.65, primaryType: 'dragon', dexId: 643 },
  zekrom: { targetHeight: 1.74, maxExtent: 2.7, arenaMaxDim: 2.65, primaryType: 'dragon', dexId: 644 },
  kyurem: { targetHeight: 1.7, maxExtent: 2.65, arenaMaxDim: 2.6, primaryType: 'dragon', dexId: 646 },
  'kyurem-black': { targetHeight: 1.78, maxExtent: 2.75, arenaMaxDim: 2.7, primaryType: 'dragon', dexId: 10022 },
  'kyurem-white': { targetHeight: 1.78, maxExtent: 2.75, arenaMaxDim: 2.7, primaryType: 'dragon', dexId: 10023 },
  greninja: { targetHeight: 1.36, maxExtent: 1.85, arenaMaxDim: 2.2, primaryType: 'water', dexId: 658 },
  'greninja-ash': { targetHeight: 1.42, maxExtent: 1.95, arenaMaxDim: 2.25, primaryType: 'water', dexId: 10117 },
  aegislash: { targetHeight: 1.32, maxExtent: 1.85, arenaMaxDim: 2.2, primaryType: 'steel', dexId: 681, hoverY: 0.6 },
  xerneas: { targetHeight: 1.74, maxExtent: 2.65, arenaMaxDim: 2.6, primaryType: 'fairy', dexId: 716 },
  yveltal: { targetHeight: 1.74, maxExtent: 2.75, arenaMaxDim: 2.65, primaryType: 'dark', dexId: 717, hoverY: 0.6 },
  zygarde: { targetHeight: 1.72, maxExtent: 2.65, arenaMaxDim: 2.6, primaryType: 'dragon', dexId: 718, hoverY: 0.6 },
  'zygarde-50': { targetHeight: 1.72, maxExtent: 2.65, arenaMaxDim: 2.6, primaryType: 'dragon', dexId: 718, hoverY: 0.6 },
  'zygarde-10': { targetHeight: 1.02, maxExtent: 1.75, arenaMaxDim: 2.0, primaryType: 'dragon', dexId: 10118 },
  diancie: { targetHeight: 0.94, maxExtent: 1.5, arenaMaxDim: 1.85, primaryType: 'rock', dexId: 719 },
  'diancie-mega': { targetHeight: 1.24, maxExtent: 1.85, arenaMaxDim: 2.15, primaryType: 'rock', dexId: 10075 },
  solgaleo: { targetHeight: 1.68, maxExtent: 2.65, arenaMaxDim: 2.55, primaryType: 'psychic', dexId: 791 },
  lunala: { targetHeight: 1.72, maxExtent: 2.75, arenaMaxDim: 2.65, primaryType: 'psychic', dexId: 792, hoverY: 0.6 },
  necrozma: { targetHeight: 1.62, maxExtent: 2.6, arenaMaxDim: 2.5, primaryType: 'psychic', dexId: 800 },
  'necrozma-ultra': { targetHeight: 1.8, maxExtent: 2.75, arenaMaxDim: 2.7, primaryType: 'psychic', dexId: 10157, hoverY: 0.6 },
  dragapult: { targetHeight: 1.54, maxExtent: 2.5, arenaMaxDim: 2.45, primaryType: 'dragon', dexId: 887, hoverY: 0.6 },
  eternatus: { targetHeight: 1.78, maxExtent: 2.75, arenaMaxDim: 2.7, primaryType: 'poison', dexId: 890, hoverY: 0.6 },
  'eternatus-eternamax': { targetHeight: 1.84, maxExtent: 2.8, arenaMaxDim: 2.8, primaryType: 'poison', dexId: 10190, hoverY: 0.6 },
};

/**
 * Resolve calibrated scale envelope `{ targetHeight, maxExtent, targetMaxDim, hoverY, archetype }`
 * from the single centralized species scale map for either `'showcase'` or `'arena'` contexts.
 */
export function resolvePokemon3DScaleSpec(speciesKey, context = 'showcase', types = []) {
  const cleanKey = String(speciesKey || '').trim().toLowerCase();
  const known = SPECIES_SCALE_MAP[cleanKey] || null;
  const archetype = resolvePokemonArchetype(cleanKey, types);
  const mult = context === 'arena' ? ARENA_STAGE_SCALE_MULTIPLIER : 1.0;

  const baseHeight = known?.targetHeight || 1.24;
  const baseMaxExtent = known?.maxExtent || Math.max(1.85, baseHeight * 1.75);
  const isAerial =
    archetype === POKEMON_ARCHETYPES.SERPENTINE || archetype === POKEMON_ARCHETYPES.FLYER;
  const arenaHover =
    context === 'arena' && known?.hoverY != null
      ? known.hoverY
      : context === 'arena' && isAerial
        ? 0.6
        : (known?.hoverY || 0) * mult;
  const targetMaxDim = known?.arenaMaxDim || 2.35;

  return {
    archetype,
    isAerial,
    targetHeight: Number((baseHeight * mult).toFixed(3)),
    maxExtent: Number((baseMaxExtent * mult).toFixed(3)),
    targetMaxDim: Number((context === 'arena' ? targetMaxDim : baseMaxExtent).toFixed(3)),
    hoverY: Number(arenaHover.toFixed(3)),
  };
}

/**
 * Compute uniform scale factor & grounding offset using full 3D bounding box `(x, y, z)`
 * rather than vertical Y alone — prevents flat, wide-winged, or serpentine Pokémon (e.g.
 * Rayquaza, Mega Rayquaza, Kyogre, Ho-Oh, Gyarados, Eternatus) from blowing up horizontally.
 */
export function computeCalibratedScaleFactor(rawSize, scaleSpec = {}) {
  const rx = Math.max(Number(rawSize?.x) || 0.001, 0.001);
  const ry = Math.max(Number(rawSize?.y) || 0.001, 0.001);
  const rz = Math.max(Number(rawSize?.z) || 0.001, 0.001);

  const targetHeight = Math.max(0.35, Number(scaleSpec?.targetHeight) || 1.2);
  const maxExtent = Math.max(targetHeight, Number(scaleSpec?.maxExtent) || targetHeight * 1.85);

  const scaleByHeight = targetHeight / ry;
  const rawMaxHoriz = Math.max(rx, rz);
  const scaleByHoriz = maxExtent / rawMaxHoriz;

  const scaleFactor = Math.min(scaleByHeight, scaleByHoriz);
  return {
    scaleFactor,
    constrainedBy: scaleByHoriz < scaleByHeight ? 'horizontal_extent' : 'vertical_height',
    renderedWidth: rx * scaleFactor,
    renderedHeight: ry * scaleFactor,
    renderedDepth: rz * scaleFactor,
  };
}

const SPECIAL_FORM_KEY_TO_PATH = {
  'charizard-mega-x': 'x/6.glb',
  'charizard-mega-y': 'y/6.glb',
  'mewtwo-mega-x': 'x/150.glb',
  'mewtwo-mega-y': 'y/150.glb',
  'raichu-mega-x': 'x/26.glb',
  'raichu-mega-y': 'y/26.glb',
  'blastoise-mega': 'y/9.glb',
  'venusaur-mega': 'mega/3.glb',
  'gengar-mega': 'mega/94.glb',
  'gyarados-mega': 'mega/130.glb',
  'scizor-mega': 'mega/212.glb',
  'tyranitar-mega': 'mega/248.glb',
  'sceptile-mega': 'mega/254.glb',
  'blaziken-mega': 'mega/257.glb',
  'swampert-mega': 'mega/260.glb',
  'gardevoir-mega': 'mega/282.glb',
  'salamence-mega': 'mega/373.glb',
  'metagross-mega': 'mega/376.glb',
  'rayquaza-mega': 'mega/384.glb',
  'garchomp-mega': 'mega/445.glb',
  'lucario-mega': 'mega/448.glb',
  'diancie-mega': 'mega/719.glb',
  'hoopa-unbound': 'mega/720.glb',
  'deoxys-attack': 'multiform/386-1.glb',
  'koraidon': 'multiform/Koraidon_Combat.glb',
  'kyogre-primal': 'primal/382.glb',
  'groudon-primal': 'primal/383.glb',
  'dialga-origin': 'origin/483.glb',
  'palkia-origin': 'origin/484.glb',
  'giratina-origin': 'origin/487.glb',
  'kyurem-black': 'fusion/Black_Kyurem.glb',
  'kyurem-white': 'fusion/White_Kyurem.glb',
  'necrozma-dusk': 'fusion/Dusk_Mane.glb',
  'necrozma-dawn': 'fusion/Dawn_Wings.glb',
  'calyrex-ice': 'fusion/Ice_Rider.glb',
  'calyrex-shadow': 'fusion/Shadow_Rider.glb',
  'greninja-ash': 'unique/658.glb',
  'necrozma-ultra': 'unique/800.glb',
  'eternatus-eternamax': 'unique/890.glb',
  'mewtwo-armored': 'unique/150.glb',
  'zygarde-10': 'multiform/718_1.glb',
  'zygarde-10-power-construct': 'multiform/718_1.glb',
  'zygarde-50': 'regular/718.glb',
  'zygarde-complete': 'multiform/718_3.glb',
  'rotom-heat': 'multiform/RotomHeat.glb',
  'rotom-wash': 'multiform/RotomWash.glb',
  'rotom-frost': 'multiform/RotomFrost.glb',
  'rotom-fan': 'multiform/RotomFan.glb',
  'rotom-mow': 'multiform/RotomMow.glb',
  'shaymin-sky': 'multiform/ShayminSky.glb',
  'lycanroc-midnight': 'multiform/LycanrocMidnightForm.glb',
  'lycanroc-dusk': 'multiform/LycanrocDuskForm.glb',
};

export const TYPE_ACCENT_HEX = {
  electric: '#FACC15',
  fire: '#F97316',
  water: '#38BDF8',
  grass: '#34D399',
  psychic: '#EC4899',
  dragon: '#6366F1',
  dark: '#8B5CF6',
  ghost: '#A855F7',
  fighting: '#F43F5E',
  steel: '#94A3B8',
  ice: '#22D3EE',
  fairy: '#F472B6',
  rock: '#D97706',
  ground: '#EAB308',
  bug: '#84CC16',
  poison: '#C084FC',
  normal: '#E2E8F0',
};

function extractDexIdFromArtworkUrl(url) {
  if (!url) return null;
  const match = String(url).match(/\/(\d+)(?:\.[a-z0-9]+)?(?:\?.*)?$/i);
  if (!match) return null;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export function resolveConfiguredGlbUrl(speciesKey) {
  try {
    const base =
      (typeof import.meta !== 'undefined' && import.meta.env?.VITE_POKEMON_3D_BASE_URL) || '';
    if (!base) return null;
    const trimmed = String(base).replace(/\/+$/, '');
    return `${trimmed}/${encodeURIComponent(speciesKey)}.glb`;
  } catch {
    return null;
  }
}

function resolveBaseSpeciesKey(cleanKey) {
  return cleanKey
    .replace(/-(mega(-[xy])?|gmax|primal|origin|alola|galar|hisui|paldea|ash|ultra|eternamax|black|white|crowned|therian|unbound|attack|ice|shadow|dusk|dawn|10|50|complete)$/i, '');
}

export function resolveManifestGlbPath(speciesKey, baseDexId = null) {
  const cleanKey = String(speciesKey || '').trim().toLowerCase();
  if (!cleanKey) return null;

  if (SPECIAL_FORM_KEY_TO_PATH[cleanKey]) {
    const mapped = SPECIAL_FORM_KEY_TO_PATH[cleanKey];
    const [folder, file] = mapped.split('/');
    if (folder === 'regular') {
      const id = Number(file.replace('.glb', ''));
      if (REGULAR_GLB_ID_SET.has(id)) return mapped;
    } else if (FORM_GLB_PATH_SET.has(mapped)) {
      return mapped;
    }
  }

  const baseKey = resolveBaseSpeciesKey(cleanKey);
  const resolvedBaseDex =
    SPECIES_SCALE_MAP[baseKey]?.dexId ||
    (Number.isFinite(baseDexId) && baseDexId < 10000 ? baseDexId : null);

  if (resolvedBaseDex) {
    if (cleanKey.endsWith('-mega') && FORM_GLB_PATH_SET.has(`mega/${resolvedBaseDex}.glb`)) {
      return `mega/${resolvedBaseDex}.glb`;
    }
    if (cleanKey.endsWith('-gmax') && FORM_GLB_PATH_SET.has(`gmax/${resolvedBaseDex}.glb`)) {
      return `gmax/${resolvedBaseDex}.glb`;
    }
    if (cleanKey.endsWith('-alola') && FORM_GLB_PATH_SET.has(`alolan/${resolvedBaseDex}.glb`)) {
      return `alolan/${resolvedBaseDex}.glb`;
    }
    if (cleanKey.endsWith('-galar') && FORM_GLB_PATH_SET.has(`galar/${resolvedBaseDex}.glb`)) {
      return `galar/${resolvedBaseDex}.glb`;
    }
    if (cleanKey.endsWith('-hisui') && FORM_GLB_PATH_SET.has(`hisuian/${resolvedBaseDex}.glb`)) {
      return `hisuian/${resolvedBaseDex}.glb`;
    }
    if (REGULAR_GLB_ID_SET.has(resolvedBaseDex)) {
      return `regular/${resolvedBaseDex}.glb`;
    }
  }

  if (Number.isFinite(baseDexId) && REGULAR_GLB_ID_SET.has(baseDexId)) {
    return `regular/${baseDexId}.glb`;
  }

  return null;
}

export function resolvePartnerPokemonMeta({
  avatarKey = 'pikachu',
  avatarUrl = null,
  collection = [],
  isShiny = false,
  dexId: explicitDexId = null,
  speciesId: explicitSpeciesId = null,
} = {}) {
  if (avatarKey === null || (typeof avatarKey === 'string' && avatarKey.trim() === '')) {
    return {
      hasEquippedPartner: false,
      speciesKey: null,
      pokemonId: null,
      dexId: null,
      isShiny: false,
      displayName: 'No Pokémon Equipped',
      primaryType: 'normal',
      secondaryType: null,
      accentHex: '#64748B',
      targetHeight: 1.0,
      maxExtent: 1.4,
      hoverY: 0,
      artworkUrl: null,
      manifestPath: null,
      hasVerifiedGlb: false,
      configuredGlbUrl: null,
      shinyGlbUrl: null,
    };
  }

  const cleanKey = String(avatarKey).trim().toLowerCase();
  const matched = Array.isArray(collection)
    ? collection.find((c) => String(c?.name || '').toLowerCase() === cleanKey)
    : null;

  const shinyFlag = Boolean(isShiny || matched?.is_shiny || /-shiny$/i.test(cleanKey));
  const lookupKey = cleanKey.replace(/-shiny$/i, '');

  const known = SPECIES_SCALE_MAP[lookupKey] || null;
  const exactPreset = AVATAR_PRESETS.find((p) => p.key === lookupKey) || null;
  const displayName =
    matched?.display_name ||
    lookupKey
      .split('-')
      .filter(Boolean)
      .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
      .join(' ');

  const primaryType = String(
    matched?.primary_type || known?.primaryType || 'normal'
  ).toLowerCase();
  const secondaryTypeRaw = matched?.secondary_type || known?.secondaryType || null;
  const secondaryType = secondaryTypeRaw ? String(secondaryTypeRaw).toLowerCase() : null;

  const customAvatarUrl =
    avatarUrl && /^https?:\/\//i.test(String(avatarUrl)) ? String(avatarUrl) : null;
  const explicitNumDex = Number(explicitDexId || 0) || null;
  const explicitNumSpecies = Number(explicitSpeciesId || 0) || null;

  const extractedFromCustom = extractDexIdFromArtworkUrl(
    matched?.official_artwork_url || customAvatarUrl || exactPreset?.url || null
  );

  // NEVER silently fall back to Pikachu (25) when lookupKey is a different Pokémon!
  const dexId =
    explicitNumDex ||
    explicitNumSpecies ||
    Number(matched?.dex_number || matched?.pokemon_id || known?.dexId || extractedFromCustom || 0) ||
    (lookupKey === 'pikachu' ? 25 : null);

  const baseSpeciesForGlb =
    explicitNumSpecies ||
    (dexId && dexId < 10000 ? dexId : null) ||
    (known?.dexId && known.dexId < 10000 ? known.dexId : null);

  const resolvedArtworkUrl =
    matched?.official_artwork_url ||
    customAvatarUrl ||
    exactPreset?.url ||
    (dexId
      ? `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${dexId}.png`
      : lookupKey === 'pikachu'
        ? getAvatarUrl('pikachu', null)
        : null);

  const envGlbUrl = resolveConfiguredGlbUrl(lookupKey);
  const manifestPath = resolveManifestGlbPath(lookupKey, baseSpeciesForGlb || dexId);
  const cdnGlbUrl = manifestPath ? `${POKEMON_3D_CDN_BASE}/${manifestPath}` : null;
  const configuredGlbUrl = envGlbUrl || cdnGlbUrl;
  const shinyGlbUrl =
    shinyFlag && manifestPath
      ? `${POKEMON_3D_CDN_BASE}/${manifestPath.replace(/^regular\//, 'shiny/')}`
      : shinyFlag && (baseSpeciesForGlb || dexId) && REGULAR_GLB_ID_SET.has(baseSpeciesForGlb || dexId)
        ? `${POKEMON_3D_CDN_BASE}/shiny/${baseSpeciesForGlb || dexId}.glb`
        : null;

  const scaleSpec = resolvePokemon3DScaleSpec(lookupKey, 'showcase');

  return {
    hasEquippedPartner: true,
    speciesKey: lookupKey,
    pokemonId: matched?.pokemon_id || matched?.id || dexId,
    dexId,
    isShiny: shinyFlag,
    displayName,
    primaryType,
    secondaryType,
    accentHex: TYPE_ACCENT_HEX[primaryType] || '#20E6F0',
    targetHeight: scaleSpec.targetHeight,
    maxExtent: scaleSpec.maxExtent,
    hoverY: scaleSpec.hoverY,
    artworkUrl: resolvedArtworkUrl,
    manifestPath,
    hasVerifiedGlb: Boolean(configuredGlbUrl),
    configuredGlbUrl,
    shinyGlbUrl,
  };
}

/**
 * Authoritative 100-Boss PokéRaid 3D Model & Posture Resolver.
 * Guarantees EVERY raid boss resolves to its own true 3D GLB (or volumetric boss rig)
 * and NEVER defaults or falls back to Pikachu (`regular/25.glb`).
 */
export function resolveRaidBoss3DModel(boss) {
  const id = String(boss?.id || boss?.name || '').trim().toLowerCase();
  const dexId = Number(boss?.dexId || boss?.speciesId || 0) || null;
  const speciesId = Number(boss?.speciesId || boss?.dexId || 0) || null;
  const types = Array.isArray(boss?.types) ? boss.types : [];

  const envGlbUrl = id ? resolveConfiguredGlbUrl(id) : null;
  const manifestPath = resolveManifestGlbPath(id, speciesId || dexId);
  const safeManifestPath =
    manifestPath && !(manifestPath === 'regular/25.glb' && id !== 'pikachu' && speciesId !== 25)
      ? manifestPath
      : null;

  const glbUrl =
    envGlbUrl || (safeManifestPath ? `${POKEMON_3D_CDN_BASE}/${safeManifestPath}` : null);

  const archetype = resolvePokemonArchetype(id, types);
  const posture =
    archetype === POKEMON_ARCHETYPES.SERPENTINE
      ? 'serpentine'
      : archetype === POKEMON_ARCHETYPES.FLYER
        ? 'floating'
        : 'grounded';

  // Calibrated pedestal clearance so Azelf/Lunala/Necrozma float, Rayquaza/Eternatus hover serpentine,
  // and Solgaleo/Groudon/Zacian stand planted firmly on the arena pedestal.
  const hoverY =
    posture === 'floating' ? 1.15 : posture === 'serpentine' ? 0.85 : 0.06;

  const speciesFallbackArtUrl = speciesId
    ? `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${speciesId}.png`
    : boss?.artworkUrl || '';

  return {
    bossId: id,
    dexId,
    speciesId,
    manifestPath: safeManifestPath,
    glbUrl,
    posture,
    hoverY,
    artworkUrl: boss?.artworkUrl || speciesFallbackArtUrl,
    speciesFallbackArtUrl,
  };
}
