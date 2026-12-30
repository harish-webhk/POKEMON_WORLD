// PMDCollab/SpriteCollab Multi-Action Sprite Pipeline + Showdown/PokeAPI Fallback
// + 18-Type Effectiveness & Authentic 4-Move Kit Builder for 2.5D Canvas Auto-Battle Arena

export type SpriteAction =
  | 'Idle'
  | 'Walk'
  | 'Attack'
  | 'Shoot'
  | 'Charge'
  | 'Hurt'
  | 'Sleep';

export interface PmdAnimMeta {
  name: string;
  frameWidth: number;
  frameHeight: number;
  durations: number[];
  hitFrame?: number;
}

export interface LoadedFighterSprite {
  pokemonId: number;
  source: 'pmd' | 'fallback';
  sheets: Partial<Record<SpriteAction, HTMLImageElement>>;
  anims: Record<string, PmdAnimMeta>;
  fallbackImg: HTMLImageElement | null;
  ready: boolean;
}

export interface AutoBattleMove {
  id: string;
  name: string;
  type: string;
  category: 'fast' | 'special' | 'ultimate';
  range: 'melee' | 'ranged';
  power: number;
  cooldownMs: number;
  energyGain: number;
  energyCost: number;
}

export const PMD_CDN_BASE =
  'https://cdn.jsdelivr.net/gh/PMDCollab/SpriteCollab@master/sprite';

export const PMD_ACTIONS: SpriteAction[] = [
  'Idle',
  'Walk',
  'Attack',
  'Shoot',
  'Charge',
  'Hurt',
  'Sleep',
];

export const TYPE_COLORS: Record<
  string,
  { primary: string; glow: string; bg: string; text: string }
> = {
  fire: { primary: '#f97316', glow: '#fb923c', bg: 'rgba(249,115,22,0.22)', text: '#fed7aa' },
  water: { primary: '#38bdf8', glow: '#0ea5e9', bg: 'rgba(56,189,248,0.22)', text: '#bae6fd' },
  grass: { primary: '#22c55e', glow: '#4ade80', bg: 'rgba(34,197,94,0.22)', text: '#bbf7d0' },
  electric: { primary: '#facc15', glow: '#fde047', bg: 'rgba(250,204,21,0.24)', text: '#fef08a' },
  ice: { primary: '#67e8f9', glow: '#a5f3fc', bg: 'rgba(103,232,249,0.22)', text: '#cffafe' },
  fighting: { primary: '#ef4444', glow: '#f87171', bg: 'rgba(239,68,68,0.22)', text: '#fecaca' },
  poison: { primary: '#a855f7', glow: '#c084fc', bg: 'rgba(168,85,247,0.22)', text: '#e9d5ff' },
  ground: { primary: '#d97706', glow: '#f59e0b', bg: 'rgba(217,119,6,0.22)', text: '#fde68a' },
  flying: { primary: '#818cf8', glow: '#a5b4fc', bg: 'rgba(129,140,248,0.22)', text: '#e0e7ff' },
  psychic: { primary: '#ec4899', glow: '#f472b6', bg: 'rgba(236,72,153,0.22)', text: '#fbcfe8' },
  bug: { primary: '#84cc16', glow: '#a3e635', bg: 'rgba(132,204,22,0.22)', text: '#ecfccb' },
  rock: { primary: '#b45309', glow: '#d97706', bg: 'rgba(180,83,9,0.24)', text: '#fde68a' },
  ghost: { primary: '#7c3aed', glow: '#a78bfa', bg: 'rgba(124,58,237,0.26)', text: '#ddd6fe' },
  dragon: { primary: '#6366f1', glow: '#818cf8', bg: 'rgba(99,102,241,0.24)', text: '#c7d2fe' },
  dark: { primary: '#475569', glow: '#94a3b8', bg: 'rgba(71,85,105,0.34)', text: '#e2e8f0' },
  steel: { primary: '#94a3b8', glow: '#cbd5e1', bg: 'rgba(148,163,184,0.24)', text: '#f1f5f9' },
  fairy: { primary: '#f472b6', glow: '#f9a8d4', bg: 'rgba(244,114,182,0.24)', text: '#fce7f3' },
  normal: { primary: '#cbd5e1', glow: '#e2e8f0', bg: 'rgba(203,213,225,0.2)', text: '#f8fafc' },
};

export function getTypeVisual(type?: string | null) {
  const key = String(type || 'normal').toLowerCase().trim();
  return TYPE_COLORS[key] || TYPE_COLORS.normal;
}

export const TYPE_CHART: Record<string, Record<string, number>> = {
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

export function getEffectiveness(
  moveType: string,
  defPrimary?: string | null,
  defSecondary?: string | null
): number {
  const atk = String(moveType || 'normal').toLowerCase();
  const row = TYPE_CHART[atk] || {};
  const m1 = defPrimary ? (row[String(defPrimary).toLowerCase()] ?? 1) : 1;
  const m2 = defSecondary ? (row[String(defSecondary).toLowerCase()] ?? 1) : 1;
  // Cap immunity at 0.35 in auto-battle so matches never stall indefinitely
  const raw = m1 * m2;
  return raw === 0 ? 0.35 : raw;
}

const TYPE_MOVESETS: Record<
  string,
  {
    fastMelee: string;
    fastRanged: string;
    special: { name: string; range: 'melee' | 'ranged' };
    ultimate: { name: string; range: 'melee' | 'ranged' };
  }
> = {
  fire: {
    fastMelee: 'Flame Charge',
    fastRanged: 'Ember Burst',
    special: { name: 'Flamethrower', range: 'ranged' },
    ultimate: { name: 'Blast Burn', range: 'ranged' },
  },
  water: {
    fastMelee: 'Aqua Jet',
    fastRanged: 'Water Pulse',
    special: { name: 'Surf', range: 'ranged' },
    ultimate: { name: 'Hydro Cannon', range: 'ranged' },
  },
  grass: {
    fastMelee: 'Leaf Blade',
    fastRanged: 'Razor Leaf',
    special: { name: 'Energy Ball', range: 'ranged' },
    ultimate: { name: 'Frenzy Plant', range: 'ranged' },
  },
  electric: {
    fastMelee: 'Spark Dash',
    fastRanged: 'Shock Wave',
    special: { name: 'Thunderbolt', range: 'ranged' },
    ultimate: { name: 'Volt Tackle', range: 'melee' },
  },
  ice: {
    fastMelee: 'Ice Shard',
    fastRanged: 'Icy Wind',
    special: { name: 'Ice Beam', range: 'ranged' },
    ultimate: { name: 'Blizzard', range: 'ranged' },
  },
  fighting: {
    fastMelee: 'Mach Punch',
    fastRanged: 'Vacuum Wave',
    special: { name: 'Aura Sphere', range: 'ranged' },
    ultimate: { name: 'Close Combat', range: 'melee' },
  },
  poison: {
    fastMelee: 'Poison Jab',
    fastRanged: 'Venoshock',
    special: { name: 'Sludge Bomb', range: 'ranged' },
    ultimate: { name: 'Gunk Shot', range: 'ranged' },
  },
  ground: {
    fastMelee: 'Bulldoze',
    fastRanged: 'Mud Shot',
    special: { name: 'Earth Power', range: 'ranged' },
    ultimate: { name: 'Earthquake', range: 'melee' },
  },
  flying: {
    fastMelee: 'Aerial Ace',
    fastRanged: 'Air Cutter',
    special: { name: 'Air Slash', range: 'ranged' },
    ultimate: { name: 'Brave Bird', range: 'melee' },
  },
  psychic: {
    fastMelee: 'Zen Headbutt',
    fastRanged: 'Psybeam',
    special: { name: 'Psychic', range: 'ranged' },
    ultimate: { name: 'Psystrike', range: 'ranged' },
  },
  bug: {
    fastMelee: 'X-Scissor',
    fastRanged: 'Silver Wind',
    special: { name: 'Bug Buzz', range: 'ranged' },
    ultimate: { name: 'Megahorn', range: 'melee' },
  },
  rock: {
    fastMelee: 'Rock Slide',
    fastRanged: 'Power Gem',
    special: { name: 'Stone Edge', range: 'ranged' },
    ultimate: { name: 'Rock Wrecker', range: 'ranged' },
  },
  ghost: {
    fastMelee: 'Shadow Claw',
    fastRanged: 'Hex',
    special: { name: 'Shadow Ball', range: 'ranged' },
    ultimate: { name: 'Phantom Force', range: 'melee' },
  },
  dragon: {
    fastMelee: 'Dragon Claw',
    fastRanged: 'Dragon Breath',
    special: { name: 'Dragon Pulse', range: 'ranged' },
    ultimate: { name: 'Draco Meteor', range: 'ranged' },
  },
  dark: {
    fastMelee: 'Night Slash',
    fastRanged: 'Snarl',
    special: { name: 'Dark Pulse', range: 'ranged' },
    ultimate: { name: 'Foul Play', range: 'melee' },
  },
  steel: {
    fastMelee: 'Bullet Punch',
    fastRanged: 'Mirror Shot',
    special: { name: 'Flash Cannon', range: 'ranged' },
    ultimate: { name: 'Meteor Mash', range: 'melee' },
  },
  fairy: {
    fastMelee: 'Play Rough',
    fastRanged: 'Fairy Wind',
    special: { name: 'Dazzling Gleam', range: 'ranged' },
    ultimate: { name: 'Moonblast', range: 'ranged' },
  },
  normal: {
    fastMelee: 'Quick Attack',
    fastRanged: 'Swift',
    special: { name: 'Body Slam', range: 'melee' },
    ultimate: { name: 'Hyper Beam', range: 'ranged' },
  },
};

const SIGNATURE_OVERRIDES: Record<
  number,
  { special?: { name: string; type: string; range: 'melee' | 'ranged' }; ultimate?: { name: string; type: string; range: 'melee' | 'ranged' } }
> = {
  6: { special: { name: 'Flamethrower', type: 'fire', range: 'ranged' }, ultimate: { name: 'Blast Burn', type: 'fire', range: 'ranged' } },
  9: { special: { name: 'Hydro Pump', type: 'water', range: 'ranged' }, ultimate: { name: 'Hydro Cannon', type: 'water', range: 'ranged' } },
  25: { special: { name: 'Thunderbolt', type: 'electric', range: 'ranged' }, ultimate: { name: 'Volt Tackle', type: 'electric', range: 'melee' } },
  94: { special: { name: 'Shadow Ball', type: 'ghost', range: 'ranged' }, ultimate: { name: 'Sludge Bomb', type: 'poison', range: 'ranged' } },
  149: { special: { name: 'Outrage', type: 'dragon', range: 'melee' }, ultimate: { name: 'Draco Meteor', type: 'dragon', range: 'ranged' } },
  150: { special: { name: 'Psychic', type: 'psychic', range: 'ranged' }, ultimate: { name: 'Psystrike', type: 'psychic', range: 'ranged' } },
  248: { special: { name: 'Stone Edge', type: 'rock', range: 'ranged' }, ultimate: { name: 'Crunch', type: 'dark', range: 'melee' } },
  384: { special: { name: 'Dragon Ascent', type: 'flying', range: 'melee' }, ultimate: { name: 'Draco Meteor', type: 'dragon', range: 'ranged' } },
  445: { special: { name: 'Dragon Claw', type: 'dragon', range: 'melee' }, ultimate: { name: 'Earthquake', type: 'ground', range: 'melee' } },
  448: { special: { name: 'Aura Sphere', type: 'fighting', range: 'ranged' }, ultimate: { name: 'Close Combat', type: 'fighting', range: 'melee' } },
  658: { special: { name: 'Water Shuriken', type: 'water', range: 'ranged' }, ultimate: { name: 'Night Slash', type: 'dark', range: 'melee' } },
  700: { special: { name: 'Dazzling Gleam', type: 'fairy', range: 'ranged' }, ultimate: { name: 'Moonblast', type: 'fairy', range: 'ranged' } },
  908: { special: { name: 'Flower Trick', type: 'grass', range: 'ranged' }, ultimate: { name: 'Night Slash', type: 'dark', range: 'melee' } },
};

export function buildFighterMoveset(
  pokemonOrId:
    | number
    | {
        id?: number;
        species_id?: number;
        primary_type?: string | null;
        secondary_type?: string | null;
      },
  positionalPrimary?: string | null,
  positionalSecondary?: string | null
): AutoBattleMove[] {
  const isObj = typeof pokemonOrId === 'object' && pokemonOrId !== null;
  const dexId = Number(
    isObj ? pokemonOrId.species_id || pokemonOrId.id || 25 : pokemonOrId || 25
  );
  const pType = String(
    (isObj ? pokemonOrId.primary_type : positionalPrimary) || 'normal'
  ).toLowerCase();
  const rawSec = isObj ? pokemonOrId.secondary_type : positionalSecondary;
  const sType = rawSec ? String(rawSec).toLowerCase() : pType;

  const primaryKit = TYPE_MOVESETS[pType] || TYPE_MOVESETS.normal;
  const secondaryKit = TYPE_MOVESETS[sType] || primaryKit;
  const sig = SIGNATURE_OVERRIDES[dexId];

  const specialMove = sig?.special || {
    name: primaryKit.special.name,
    type: pType,
    range: primaryKit.special.range,
  };
  const ultMove = sig?.ultimate || {
    name: primaryKit.ultimate.name,
    type: pType,
    range: primaryKit.ultimate.range,
  };

  return [
    {
      id: `fast-1-${dexId}`,
      name: primaryKit.fastMelee,
      type: pType,
      category: 'fast',
      range: 'melee',
      power: 58,
      cooldownMs: 1180,
      energyGain: 14,
      energyCost: 0,
    },
    {
      id: `fast-2-${dexId}`,
      name: secondaryKit.fastRanged,
      type: sType,
      category: 'fast',
      range: 'ranged',
      power: 54,
      cooldownMs: 1480,
      energyGain: 13,
      energyCost: 0,
    },
    {
      id: `special-${dexId}`,
      name: specialMove.name,
      type: specialMove.type,
      category: 'special',
      range: specialMove.range,
      power: 135,
      cooldownMs: 3650,
      energyGain: 24,
      energyCost: 0,
    },
    {
      id: `ult-${dexId}`,
      name: ultMove.name,
      type: ultMove.type,
      category: 'ultimate',
      range: ultMove.range,
      power: 280,
      cooldownMs: 6200,
      energyGain: 0,
      energyCost: 100,
    },
  ];
}

export function padDexId(id: number | string): string {
  const numeric = Math.max(1, Math.floor(Number(id) || 25));
  return String(numeric).padStart(4, '0');
}

export function getPmdSpriteUrl(dexId: number | string, action: SpriteAction): string {
  return `${PMD_CDN_BASE}/${padDexId(dexId)}/${action}-Anim.png`;
}

export function getPmdAnimDataUrl(dexId: number | string): string {
  return `${PMD_CDN_BASE}/${padDexId(dexId)}/AnimData.xml`;
}

export function shouldSkipPmdSprite(
  dexId: number | string,
  fighterName?: string | null
): boolean {
  const numericId = Math.max(1, Math.floor(Number(dexId) || 25));
  if (numericId >= 10000) return true;
  const lower = String(fighterName || '').toLowerCase();
  if (
    /\b(mega|gmax|gigantamax|alolan?|galarian?|hisuian?|paldean?|primal|origin|crowned|eternamax|fusion)\b/.test(
      lower
    )
  ) {
    return true;
  }
  return false;
}

export function getFallbackSpriteUrls(
  dexId: number | string,
  customArtwork?: string | null,
  baseSpeciesId?: number | string | null
): string[] {
  const id = Math.max(1, Math.floor(Number(dexId) || 25));
  const baseId = Math.floor(Number(baseSpeciesId || 0));
  const officialUrl = `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png`;
  const showdownUrl = `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/showdown/${id}.gif`;
  const bwAnimUrl = `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/versions/generation-v/black-white/animated/${id}.gif`;

  const urls: string[] = [];
  if (customArtwork && customArtwork.trim().length > 0) {
    urls.push(customArtwork.trim());
  }
  const orderedDefaults =
    id >= 10000
      ? [officialUrl, showdownUrl, bwAnimUrl]
      : [showdownUrl, officialUrl, bwAnimUrl];

  if (Number.isFinite(baseId) && baseId > 0 && baseId !== id) {
    orderedDefaults.push(
      `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${baseId}.png`,
      `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/showdown/${baseId}.gif`,
      `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/versions/generation-v/black-white/animated/${baseId}.gif`
    );
  }

  for (const candidate of orderedDefaults) {
    if (!urls.includes(candidate)) urls.push(candidate);
  }
  return urls;
}

export function getPokemonCryUrl(dexId: number | string): string {
  const id = Math.max(1, Math.floor(Number(dexId) || 25));
  return `https://raw.githubusercontent.com/PokeAPI/cries/main/cries/pokemon/latest/${id}.ogg`;
}

export function parsePmdAnimDataXml(xmlText: string): Record<string, PmdAnimMeta> {
  const result: Record<string, PmdAnimMeta> = {};
  if (!xmlText || typeof xmlText !== 'string') return result;

  const animBlocks = xmlText.match(/<Anim>[\s\S]*?<\/Anim>/g) || [];
  for (const block of animBlocks) {
    const nameMatch = block.match(/<Name>([^<]+)<\/Name>/);
    const widthMatch = block.match(/<FrameWidth>(\d+)<\/FrameWidth>/);
    const heightMatch = block.match(/<FrameHeight>(\d+)<\/FrameHeight>/);
    if (!nameMatch || !widthMatch || !heightMatch) continue;

    const name = nameMatch[1].trim();
    const frameWidth = Number(widthMatch[1]);
    const frameHeight = Number(heightMatch[1]);
    const durationMatches = Array.from(block.matchAll(/<Duration>(\d+)<\/Duration>/g));
    const durations = durationMatches.map((m) => Math.max(1, Number(m[1])));
    const hitMatch = block.match(/<HitFrame>(\d+)<\/HitFrame>/);
    const hitFrame = hitMatch ? Number(hitMatch[1]) : undefined;

    if (frameWidth > 0 && frameHeight > 0) {
      result[name] = {
        name,
        frameWidth,
        frameHeight,
        durations: durations.length > 0 ? durations : [4, 4, 4, 4],
        ...(hitFrame !== undefined ? { hitFrame } : {}),
      };
    }
  }
  return result;
}

function loadImage(url: string, timeoutMs = 4500): Promise<HTMLImageElement | null> {
  if (typeof window === 'undefined' || typeof Image === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    let settled = false;
    const finish = (val: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(val);
    };
    const timer = window.setTimeout(() => finish(null), timeoutMs);
    img.onload = () => {
      if (img.naturalWidth <= 0) {
        finish(null);
        return;
      }
      if (typeof img.decode === 'function') {
        img
          .decode()
          .catch(() => {})
          .finally(() => finish(img));
      } else {
        finish(img);
      }
    };
    img.onerror = () => finish(null);
    img.src = url;
  });
}

const spriteMemoryCache = new Map<string, Promise<LoadedFighterSprite>>();
const spriteObjectCache = new Map<string, LoadedFighterSprite>();
const failedPmdUrls = new Set<string>();

export function clearSpriteCacheForTests(): void {
  spriteMemoryCache.clear();
  spriteObjectCache.clear();
  failedPmdUrls.clear();
}

export function getFailedPmdUrlsCountForTests(): number {
  return failedPmdUrls.size;
}

export function getCachedFighterSprite(
  dexId: number | string,
  customArtwork?: string | null
): LoadedFighterSprite | null {
  const numericId = Math.max(1, Math.floor(Number(dexId) || 25));
  const cacheKey = `${numericId}:${customArtwork || ''}`;
  return spriteObjectCache.get(cacheKey) || null;
}

export async function loadFighterSprites(
  dexId: number | string,
  customArtwork?: string | null,
  fighterName?: string | null,
  baseSpeciesId?: number | string | null
): Promise<LoadedFighterSprite> {
  const numericId = Math.max(1, Math.floor(Number(dexId) || 25));
  const cacheKey = `${numericId}:${customArtwork || ''}`;

  const existing = spriteMemoryCache.get(cacheKey);
  if (existing) return existing;

  const spriteObj: LoadedFighterSprite = {
    pokemonId: numericId,
    source: 'fallback',
    sheets: {},
    anims: {},
    fallbackImg: null,
    ready: false,
  };
  spriteObjectCache.set(cacheKey, spriteObj);

  const task = (async (): Promise<LoadedFighterSprite> => {
    // 1. Launch guaranteed fast fallback immediately in parallel (never wait on PMD 404 waterfall!)
    const fallbackPromise = (async (): Promise<boolean> => {
      for (const fallbackUrl of getFallbackSpriteUrls(numericId, customArtwork, baseSpeciesId)) {
        const img = await loadImage(fallbackUrl, 3200);
        if (img) {
          spriteObj.fallbackImg = img;
          spriteObj.ready = true;
          return true;
        }
      }
      return false;
    })();

    // 2. Launch PMDCollab multi-action sheet fetch in parallel ONLY for standard National Dex forms
    //    that have not already 404'd in this session. Hot-swaps seamlessly once loaded!
    const xmlUrl = getPmdAnimDataUrl(numericId);
    const skipPmd =
      shouldSkipPmdSprite(numericId, fighterName) ||
      failedPmdUrls.has(xmlUrl) ||
      typeof fetch !== 'function';

    const pmdPromise = skipPmd
      ? Promise.resolve(false)
      : (async (): Promise<boolean> => {
          try {
            const xmlRes = await fetch(xmlUrl);
            if (!xmlRes.ok) {
              failedPmdUrls.add(xmlUrl);
              return false;
            }
            const xmlText = await xmlRes.text();
            const parsedAnims = parsePmdAnimDataXml(xmlText);
            if (Object.keys(parsedAnims).length === 0) {
              failedPmdUrls.add(xmlUrl);
              return false;
            }
            const loadedEntries = await Promise.all(
              PMD_ACTIONS.map(async (act) => {
                if (!parsedAnims[act]) return [act, null] as const;
                const sheetUrl = getPmdSpriteUrl(numericId, act);
                if (failedPmdUrls.has(sheetUrl)) return [act, null] as const;
                const img = await loadImage(sheetUrl, 3500);
                if (!img) failedPmdUrls.add(sheetUrl);
                return [act, img] as const;
              })
            );
            const nextSheets: Partial<Record<SpriteAction, HTMLImageElement>> = {};
            for (const [act, img] of loadedEntries) {
              if (img) nextSheets[act] = img;
            }
            if (nextSheets.Idle || nextSheets.Walk || nextSheets.Attack) {
              spriteObj.anims = parsedAnims;
              spriteObj.sheets = nextSheets;
              spriteObj.source = 'pmd';
              spriteObj.ready = true;
              return true;
            }
            failedPmdUrls.add(xmlUrl);
            return false;
          } catch {
            failedPmdUrls.add(xmlUrl);
            return false;
          }
        })();

    // Resolve as soon as the guaranteed fast fallback OR PMD is ready (whichever comes first),
    // letting PMD hot-swap cleanly in the background if fallback wins the race.
    const firstReady = await Promise.race([
      fallbackPromise.then((ok) => (ok ? 'fallback' : null)),
      pmdPromise.then((ok) => (ok ? 'pmd' : null)),
    ]);

    if (!firstReady) {
      await Promise.allSettled([fallbackPromise, pmdPromise]);
    } else {
      // Keep PMD promise attached without unhandled rejection so it can hot-swap seamlessly
      pmdPromise.catch(() => {});
    }

    return spriteObj;
  })();

  spriteMemoryCache.set(cacheKey, task);
  return task;
}

export interface SquadSpriteTarget {
  pokemonId: number | string;
  baseSpeciesId?: number | string | null;
  artworkUrl?: string | null;
  name?: string | null;
}

/**
 * Preloads and decodes sprites for an entire match squad in the background using Promise.allSettled
 * so every round starts with cached, ready-to-render artwork.
 */
export async function preloadSquadSprites(
  fighters: SquadSpriteTarget[]
): Promise<LoadedFighterSprite[]> {
  if (!Array.isArray(fighters) || fighters.length === 0) return [];
  const results = await Promise.allSettled(
    fighters.map((f) => loadFighterSprites(f.pokemonId, f.artworkUrl, f.name, f.baseSpeciesId))
  );
  return results
    .filter((r): r is PromiseFulfilledResult<LoadedFighterSprite> => r.status === 'fulfilled')
    .map((r) => r.value);
}

/**
 * Waits until all active round fighters have at least one ready image, bounded by a 1200ms
 * safety timeout so slow connections never stall combat.
 */
export async function waitForFightersReady(
  fighters: SquadSpriteTarget[],
  maxWaitMs = 1200
): Promise<LoadedFighterSprite[]> {
  const loadPromise = preloadSquadSprites(fighters);
  if (typeof window === 'undefined') {
    return loadPromise;
  }
  const timeoutPromise = new Promise<LoadedFighterSprite[]>((resolve) => {
    window.setTimeout(() => {
      resolve(
        fighters.map(
          (f) =>
            getCachedFighterSprite(f.pokemonId, f.artworkUrl) || {
              pokemonId: Math.max(1, Math.floor(Number(f.pokemonId) || 25)),
              source: 'fallback',
              sheets: {},
              anims: {},
              fallbackImg: null,
              ready: false,
            }
        )
      );
    }, maxWaitMs);
  });
  return Promise.race([loadPromise, timeoutPromise]);
}

export function drawFighterSprite(
  ctx: CanvasRenderingContext2D,
  sprite: LoadedFighterSprite | null,
  action: SpriteAction,
  opts: {
    x: number;
    y: number;
    facing: 1 | -1; // 1 = facing right (P1), -1 = facing left (P2)
    elapsedMs: number;
    scale?: number;
    hitFlash?: number; // 0..1
    koProgress?: number; // 0..1
    chargePulse?: number; // 0..1
    summonProgress?: number; // 0..1 (first 250ms Pokéball-beam entrance)
    hudFallbackImg?: HTMLImageElement | null;
    accentColor?: string;
  }
): void {
  const {
    x,
    y,
    facing,
    elapsedMs,
    scale = 1,
    hitFlash = 0,
    koProgress = 0,
    chargePulse = 0,
    summonProgress = 1,
    hudFallbackImg = null,
    accentColor = '#38bdf8',
  } = opts;

  const clampedSummon = Math.max(0, Math.min(1, summonProgress));
  const summonScale = clampedSummon < 1 ? 0.55 + clampedSummon * 0.45 : 1;
  const effectiveScale = scale * summonScale;
  const effectiveHitFlash =
    clampedSummon < 1 ? Math.max(hitFlash, (1 - clampedSummon) * 0.9) : hitFlash;

  ctx.save();
  ctx.translate(x, y);

  // Subtle ground shadow
  ctx.save();
  ctx.scale(1, 0.34);
  const shadowAlpha = Math.max(0.15, 0.48 * (1 - koProgress * 0.4) * Math.max(0.35, clampedSummon));
  ctx.fillStyle = `rgba(2, 6, 23, ${shadowAlpha})`;
  ctx.beginPath();
  ctx.arc(0, 14, 34 * effectiveScale, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Snappy 250ms Pokéball-beam / white-flash summon entrance effect
  if (clampedSummon < 1) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const beamAlpha = Math.sin(clampedSummon * Math.PI) * 0.85;
    const beamWidth = (36 - clampedSummon * 18) * scale;
    const beamGrad = ctx.createLinearGradient(0, -180, 0, 10);
    beamGrad.addColorStop(0, 'rgba(255,255,255,0)');
    beamGrad.addColorStop(0.55, accentColor);
    beamGrad.addColorStop(1, '#ffffff');
    ctx.globalAlpha = beamAlpha;
    ctx.fillStyle = beamGrad;
    ctx.fillRect(-beamWidth / 2, -180, beamWidth, 190);

    // Expanding summon energy ring on floor
    ctx.save();
    ctx.scale(1, 0.36);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.globalAlpha = (1 - clampedSummon) * 0.9;
    ctx.beginPath();
    ctx.arc(0, 0, (18 + clampedSummon * 48) * scale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    ctx.restore();
  }

  // Ultimate charge aura glow underneath
  if (chargePulse > 0.05 && koProgress < 0.2) {
    ctx.save();
    ctx.globalAlpha = 0.35 + 0.3 * Math.sin(elapsedMs * 0.012);
    const grad = ctx.createRadialGradient(0, -18, 6, 0, -18, 56 * effectiveScale);
    grad.addColorStop(0, accentColor);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, -18, 56 * effectiveScale, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Try PMD multi-action sprite sheet first
  const resolvedAction: SpriteAction =
    sprite?.sheets[action]
      ? action
      : sprite?.sheets.Idle
        ? 'Idle'
        : sprite?.sheets.Walk
          ? 'Walk'
          : action;
  const pmdImg = sprite?.source === 'pmd' ? sprite.sheets[resolvedAction] : null;
  const pmdMeta = pmdImg ? sprite?.anims[resolvedAction] : null;

  if (pmdImg && pmdMeta && pmdMeta.frameWidth > 0 && pmdMeta.frameHeight > 0) {
    const cols = Math.max(1, Math.floor(pmdImg.naturalWidth / pmdMeta.frameWidth));
    const rows = Math.max(1, Math.floor(pmdImg.naturalHeight / pmdMeta.frameHeight));
    const frameSpeedMs = action === 'Attack' || action === 'Shoot' ? 70 : 120;
    const frameIdx =
      action === 'Sleep'
        ? Math.min(cols - 1, Math.floor(elapsedMs / 240) % cols)
        : Math.floor(elapsedMs / frameSpeedMs) % cols;

    // PMD 8-direction sheets: row 2 = right, row 6 = left
    let rowIdx = 0;
    let flipX = false;
    if (rows >= 8) {
      rowIdx = facing === 1 ? 2 : 6;
    } else if (rows >= 4) {
      rowIdx = facing === 1 ? 1 : 3;
    } else {
      rowIdx = 0;
      flipX = facing === -1;
    }

    const drawScale = (88 / Math.max(pmdMeta.frameWidth, pmdMeta.frameHeight)) * effectiveScale;
    const drawW = pmdMeta.frameWidth * drawScale;
    const drawH = pmdMeta.frameHeight * drawScale;

    if (koProgress > 0 && !sprite?.sheets.Sleep) {
      ctx.rotate(facing * -Math.PI * 0.48 * koProgress);
      ctx.globalAlpha = Math.max(0.28, 1 - koProgress * 0.55);
    }

    if (flipX) ctx.scale(-1, 1);

    // Subtle squash & stretch on melee/hurt
    if (action === 'Attack') {
      const lunge = Math.sin(elapsedMs * 0.025);
      ctx.scale(1 + lunge * 0.09, 1 - lunge * 0.07);
    } else if (action === 'Hurt') {
      ctx.translate(Math.sin(elapsedMs * 0.08) * 5, 0);
    }

    if (effectiveHitFlash > 0.05) {
      ctx.filter = `brightness(${1 + effectiveHitFlash * 2.4})`;
    }

    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      pmdImg,
      frameIdx * pmdMeta.frameWidth,
      rowIdx * pmdMeta.frameHeight,
      pmdMeta.frameWidth,
      pmdMeta.frameHeight,
      -drawW / 2,
      -drawH + 10,
      drawW,
      drawH
    );
    ctx.restore();
    return;
  }

  // Procedural Fallback Animation — uses loaded fallback OR already-rendered HUD portrait (NEVER solid circles)
  const fallback =
    (sprite?.fallbackImg && sprite.fallbackImg.naturalWidth > 0 ? sprite.fallbackImg : null) ||
    (hudFallbackImg && hudFallbackImg.complete && hudFallbackImg.naturalWidth > 0
      ? hudFallbackImg
      : null);

  if (fallback) {
    const bob = action === 'Sleep' ? 0 : Math.sin(elapsedMs * (action === 'Walk' ? 0.018 : 0.008)) * 4;
    let stretchX = 1;
    let stretchY = 1;
    let tilt = 0;

    if (action === 'Attack') {
      stretchX = 1.14;
      stretchY = 0.88;
      tilt = 0.14 * facing;
    } else if (action === 'Shoot' || action === 'Charge') {
      stretchX = 0.94 + Math.sin(elapsedMs * 0.025) * 0.08;
      stretchY = 1.08;
    } else if (action === 'Hurt') {
      ctx.translate(Math.sin(elapsedMs * 0.09) * 6, 0);
      tilt = -0.18 * facing;
    } else if (action === 'Sleep' || koProgress > 0) {
      tilt = -Math.PI * 0.48 * Math.max(koProgress, action === 'Sleep' ? 1 : 0);
      ctx.globalAlpha = Math.max(0.3, 1 - Math.max(koProgress, 0.4) * 0.55);
    }

    ctx.translate(0, bob);
    ctx.rotate(tilt);
    ctx.scale(stretchX * (facing === 1 ? -1 : 1), stretchY);

    if (effectiveHitFlash > 0.05) {
      ctx.filter = `brightness(${1 + effectiveHitFlash * 2.5})`;
    }

    const size = 96 * effectiveScale;
    const aspect = fallback.naturalWidth / Math.max(1, fallback.naturalHeight);
    const drawW = aspect >= 1 ? size : size * aspect;
    const drawH = aspect >= 1 ? size / aspect : size;
    ctx.drawImage(fallback, -drawW / 2, -drawH + 10, drawW, drawH);
  }

  ctx.restore();
}
