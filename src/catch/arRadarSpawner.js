/**
 * Real-World GPS & Compass AR Random Pokémon Spawner
 * Generates 4–6 wild Pokémon within 20m–150m around the player's real coordinates,
 * computes Haversine distances, compass bearings, rarity tiers, 1/64 Shiny rolls,
 * and enriches specimens live from PokéAPI with zero-delay local fallbacks.
 */

const EARTH_RADIUS_M = 6371000;
export const AR_SPAWN_MIN_RADIUS_M = 20;
export const AR_SPAWN_MAX_RADIUS_M = 150;
export const AR_RESPAWN_MOVE_THRESHOLD_M = 30;
export const AR_RESPAWN_INTERVAL_MS = 60000;

export const RARITY_TIERS = {
  common: { id: 'common', label: 'COMMON', color: '#4ADE80', badgeClass: 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200', baseRate: 0.62, weight: 55 },
  rare: { id: 'rare', label: 'RARE', color: '#38BDF8', badgeClass: 'bg-sky-500/20 border-sky-400/60 text-sky-200', baseRate: 0.44, weight: 28 },
  epic: { id: 'epic', label: 'EPIC', color: '#C084FC', badgeClass: 'bg-purple-500/20 border-purple-400/60 text-purple-200', baseRate: 0.30, weight: 13 },
  legendary: { id: 'legendary', label: 'LEGENDARY', color: '#FACC15', badgeClass: 'bg-amber-400/25 border-amber-300/75 text-amber-200', baseRate: 0.18, weight: 4 },
};

const SPAWN_POOL_BY_RARITY = {
  common: [
    { id: 25, name: 'pikachu', display_name: 'Pikachu', primary_type: 'electric', secondary_type: null, bst: 320, weight: 6.0, height: 0.4 },
    { id: 1, name: 'bulbasaur', display_name: 'Bulbasaur', primary_type: 'grass', secondary_type: 'poison', bst: 318, weight: 6.9, height: 0.7 },
    { id: 4, name: 'charmander', display_name: 'Charmander', primary_type: 'fire', secondary_type: null, bst: 309, weight: 8.5, height: 0.6 },
    { id: 7, name: 'squirtle', display_name: 'Squirtle', primary_type: 'water', secondary_type: null, bst: 314, weight: 9.0, height: 0.5 },
    { id: 133, name: 'eevee', display_name: 'Eevee', primary_type: 'normal', secondary_type: null, bst: 325, weight: 6.5, height: 0.3 },
    { id: 92, name: 'gastly', display_name: 'Gastly', primary_type: 'ghost', secondary_type: 'poison', bst: 310, weight: 0.1, height: 1.3 },
    { id: 37, name: 'vulpix', display_name: 'Vulpix', primary_type: 'fire', secondary_type: null, bst: 299, weight: 9.9, height: 0.6 },
    { id: 63, name: 'abra', display_name: 'Abra', primary_type: 'psychic', secondary_type: null, bst: 310, weight: 19.5, height: 0.9 },
    { id: 147, name: 'dratini', display_name: 'Dratini', primary_type: 'dragon', secondary_type: null, bst: 300, weight: 3.3, height: 1.8 },
    { id: 447, name: 'riolu', display_name: 'Riolu', primary_type: 'fighting', secondary_type: null, bst: 285, weight: 20.2, height: 0.7 },
    { id: 656, name: 'froakie', display_name: 'Froakie', primary_type: 'water', secondary_type: null, bst: 314, weight: 7.0, height: 0.3 },
    { id: 778, name: 'mimikyu', display_name: 'Mimikyu', primary_type: 'ghost', secondary_type: 'fairy', bst: 476, weight: 0.7, height: 0.2 },
  ],
  rare: [
    { id: 94, name: 'gengar', display_name: 'Gengar', primary_type: 'ghost', secondary_type: 'poison', bst: 500, weight: 40.5, height: 1.5 },
    { id: 131, name: 'lapras', display_name: 'Lapras', primary_type: 'water', secondary_type: 'ice', bst: 535, weight: 220.0, height: 2.5 },
    { id: 59, name: 'arcanine', display_name: 'Arcanine', primary_type: 'fire', secondary_type: null, bst: 555, weight: 155.0, height: 1.9 },
    { id: 123, name: 'scyther', display_name: 'Scyther', primary_type: 'bug', secondary_type: 'flying', bst: 500, weight: 56.0, height: 1.5 },
    { id: 197, name: 'umbreon', display_name: 'Umbreon', primary_type: 'dark', secondary_type: null, bst: 525, weight: 27.0, height: 1.0 },
    { id: 282, name: 'gardevoir', display_name: 'Gardevoir', primary_type: 'psychic', secondary_type: 'fairy', bst: 518, weight: 48.4, height: 1.6 },
    { id: 448, name: 'lucario', display_name: 'Lucario', primary_type: 'fighting', secondary_type: 'steel', bst: 525, weight: 54.0, height: 1.2 },
    { id: 571, name: 'zoroark', display_name: 'Zoroark', primary_type: 'dark', secondary_type: null, bst: 510, weight: 81.1, height: 1.6 },
    { id: 658, name: 'greninja', display_name: 'Greninja', primary_type: 'water', secondary_type: 'dark', bst: 530, weight: 40.0, height: 1.5 },
    { id: 937, name: 'ceruledge', display_name: 'Ceruledge', primary_type: 'fire', secondary_type: 'ghost', bst: 525, weight: 62.0, height: 1.6 },
  ],
  epic: [
    { id: 6, name: 'charizard', display_name: 'Charizard', primary_type: 'fire', secondary_type: 'flying', bst: 534, weight: 90.5, height: 1.7 },
    { id: 130, name: 'gyarados', display_name: 'Gyarados', primary_type: 'water', secondary_type: 'flying', bst: 540, weight: 235.0, height: 6.5 },
    { id: 149, name: 'dragonite', display_name: 'Dragonite', primary_type: 'dragon', secondary_type: 'flying', bst: 600, weight: 210.0, height: 2.2 },
    { id: 248, name: 'tyranitar', display_name: 'Tyranitar', primary_type: 'rock', secondary_type: 'dark', bst: 600, weight: 202.0, height: 2.0 },
    { id: 376, name: 'metagross', display_name: 'Metagross', primary_type: 'steel', secondary_type: 'psychic', bst: 600, weight: 550.0, height: 1.6 },
    { id: 445, name: 'garchomp', display_name: 'Garchomp', primary_type: 'dragon', secondary_type: 'ground', bst: 600, weight: 95.0, height: 1.9 },
    { id: 635, name: 'hydreigon', display_name: 'Hydreigon', primary_type: 'dark', secondary_type: 'dragon', bst: 600, weight: 160.0, height: 1.8 },
    { id: 887, name: 'dragapult', display_name: 'Dragapult', primary_type: 'dragon', secondary_type: 'ghost', bst: 600, weight: 50.0, height: 3.0 },
  ],
  legendary: [
    { id: 150, name: 'mewtwo', display_name: 'Mewtwo', primary_type: 'psychic', secondary_type: null, bst: 680, weight: 122.0, height: 2.0 },
    { id: 249, name: 'lugia', display_name: 'Lugia', primary_type: 'psychic', secondary_type: 'flying', bst: 680, weight: 216.0, height: 5.2 },
    { id: 384, name: 'rayquaza', display_name: 'Rayquaza', primary_type: 'dragon', secondary_type: 'flying', bst: 680, weight: 206.5, height: 7.0 },
    { id: 245, name: 'suicune', display_name: 'Suicune', primary_type: 'water', secondary_type: null, bst: 580, weight: 187.0, height: 2.0 },
    { id: 144, name: 'articuno', display_name: 'Articuno', primary_type: 'ice', secondary_type: 'flying', bst: 580, weight: 55.4, height: 1.7 },
    { id: 145, name: 'zapdos', display_name: 'Zapdos', primary_type: 'electric', secondary_type: 'flying', bst: 580, weight: 52.6, height: 1.6 },
  ],
};

/** Original hand-picked AR pool (kept for offline fallback & backward compatibility). */
export const LEGACY_SPAWN_POOL = SPAWN_POOL_BY_RARITY;

function toRad(deg) {
  return (deg * Math.PI) / 180;
}

function toDeg(rad) {
  return (rad * 180) / Math.PI;
}

export function normalizeHeading(deg) {
  return ((Number(deg) % 360) + 360) % 360;
}

/**
 * Signed angular difference from headingDeg to targetDeg in [-180, 180].
 * Positive means target is to the RIGHT (clockwise); negative means LEFT.
 */
export function normalizeAngleDelta(targetDeg, headingDeg) {
  let diff = normalizeHeading(targetDeg) - normalizeHeading(headingDeg);
  if (diff > 180) diff -= 360;
  if (diff < -180) diff += 360;
  return diff;
}

export function formatCompassCardinal(deg) {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = Math.round(normalizeHeading(deg) / 45) % 8;
  return dirs[idx];
}

export function computeDistanceMeters(lat1, lng1, lat2, lng2) {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function computeCompassBearing(lat1, lng1, lat2, lng2) {
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const dLng = toRad(lng2 - lng1);
  const y = Math.sin(dLng) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLng);
  return normalizeHeading(toDeg(Math.atan2(y, x)));
}

export function offsetCoordinates(lat, lng, distanceMeters, bearingDeg) {
  const angDist = distanceMeters / EARTH_RADIUS_M;
  const brng = toRad(bearingDeg);
  const phi1 = toRad(lat);
  const lam1 = toRad(lng);

  const phi2 = Math.asin(
    Math.sin(phi1) * Math.cos(angDist) +
      Math.cos(phi1) * Math.sin(angDist) * Math.cos(brng)
  );
  const lam2 =
    lam1 +
    Math.atan2(
      Math.sin(brng) * Math.sin(angDist) * Math.cos(phi1),
      Math.cos(angDist) - Math.sin(phi1) * Math.sin(phi2)
    );

  return {
    lat: Number(toDeg(phi2).toFixed(6)),
    lng: Number(toDeg(lam2).toFixed(6)),
  };
}

function rollWeightedRarity(rng = Math.random) {
  const roll = rng() * 100;
  if (roll < 55) return 'common';
  if (roll < 83) return 'rare';
  if (roll < 96) return 'epic';
  return 'legendary';
}

export function getOfficialArtworkForSpawn(id, isShiny = false) {
  if (isShiny) {
    return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/shiny/${id}.png`;
  }
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png`;
}

/**
 * Generates 4–6 random wild Pokémon encounters distributed around (lat, lng)
 * within a 20m–150m radius at distinct compass bearings.
 */
export function spawnNearbyPokemon(
  lat = 37.7749,
  lng = -122.4194,
  { count = null, currentHeadingDeg = 0, rng = Math.random } = {}
) {
  const spawnCount = count ?? (4 + Math.floor(rng() * 3)); // 4 to 6 spawns
  const usedIds = new Set();
  const spawns = [];

  for (let i = 0; i < spawnCount; i += 1) {
    const rarityKey = rollWeightedRarity(rng);
    const tierMeta = RARITY_TIERS[rarityKey];
    const pool = SPAWN_POOL_BY_RARITY[rarityKey];

    let chosen = pool[Math.floor(rng() * pool.length)];
    for (let retry = 0; retry < 5 && usedIds.has(chosen.id); retry += 1) {
      chosen = pool[Math.floor(rng() * pool.length)];
    }
    usedIds.add(chosen.id);

    // Ensure spawn #0 spawns near the user's current facing heading so something is immediately discoverable!
    const sectorBase = (360 / spawnCount) * i;
    const bearingDeg =
      i === 0
        ? normalizeHeading(currentHeadingDeg + (rng() - 0.5) * 28)
        : normalizeHeading(currentHeadingDeg + sectorBase + (rng() - 0.5) * 34);

    const distanceMeters = Math.round(
      AR_SPAWN_MIN_RADIUS_M + rng() * (AR_SPAWN_MAX_RADIUS_M - AR_SPAWN_MIN_RADIUS_M)
    );
    const coords = offsetCoordinates(lat, lng, distanceMeters, bearingDeg);
    const isShiny = rng() < 1 / 64;
    const level = Math.max(
      5,
      Math.min(60, Math.round(8 + (chosen.bst / 680) * 34 + rng() * 14))
    );
    const cp = Math.max(
      65,
      Math.round(chosen.bst * (0.5 + level * 0.068) * (0.9 + rng() * 0.2))
    );
    const statuses =
      rarityKey === 'legendary' || rarityKey === 'epic'
        ? ['Aggressive', 'Fierce']
        : ['Curious', 'Calm', 'Playful'];

    spawns.push({
      encounterUid: `ar-${Date.now()}-${i}-${Math.floor(rng() * 10000)}`,
      pokemon_id: chosen.id,
      species_id: chosen.id,
      name: chosen.name,
      display_name: isShiny ? `Shiny ${chosen.display_name}` : chosen.display_name,
      base_display_name: chosen.display_name,
      primary_type: chosen.primary_type,
      secondary_type: chosen.secondary_type,
      rarity: rarityKey,
      rarityMeta: tierMeta,
      isShiny,
      baseRate: tierMeta.baseRate,
      bst: chosen.bst,
      cp,
      level,
      lat: coords.lat,
      lng: coords.lng,
      bearingDeg: Math.round(bearingDeg),
      cardinal: formatCompassCardinal(bearingDeg),
      distanceMeters,
      distance: Number((distanceMeters / 10).toFixed(1)),
      status: statuses[Math.floor(rng() * statuses.length)],
      gender: rng() > 0.45 ? 'Male' : 'Female',
      weight_kg: chosen.weight,
      height_m: chosen.height,
      biomeId: 'real-world-ar',
      biomeName: 'Real-World AR',
      caught_biome: 'Real-World AR',
      artwork_url: getOfficialArtworkForSpawn(chosen.id, isShiny),
      fallback_artwork_url: getOfficialArtworkForSpawn(chosen.id, false),
      spawnedAt: Date.now(),
    });
  }

  return spawns;
}

import { fetchPokeApiJson } from '../lib/fastCache.ts';

const pokeApiCache = new Map();

/**
 * Enriches an AR spawn with live PokéAPI metadata (types, weight, height, stats)
 * while keeping zero blocking delay on initial spawn.
 */
export async function enrichSpawnFromPokeApi(spawn) {
  if (!spawn?.pokemon_id) return spawn;
  if (pokeApiCache.has(spawn.pokemon_id)) {
    const cached = pokeApiCache.get(spawn.pokemon_id);
    return { ...spawn, ...cached };
  }
  try {
    const data = await fetchPokeApiJson(`https://pokeapi.co/api/v2/pokemon/${spawn.pokemon_id}`);
    const types = (data.types || [])
      .sort((a, b) => a.slot - b.slot)
      .map((t) => String(t.type?.name || '').toLowerCase())
      .filter(Boolean);
    const bst = (data.stats || []).reduce((sum, s) => sum + Number(s.base_stat || 0), 0) || spawn.bst;
    const patch = {
      primary_type: types[0] || spawn.primary_type,
      secondary_type: types[1] || null,
      weight_kg: data.weight ? Number((data.weight / 10).toFixed(1)) : spawn.weight_kg,
      height_m: data.height ? Number((data.height / 10).toFixed(1)) : spawn.height_m,
      bst,
    };
    pokeApiCache.set(spawn.pokemon_id, patch);
    return { ...spawn, ...patch };
  } catch {
    return spawn;
  }
}

export function recalcSpawnsFromPosition(spawns, userLat, userLng) {
  return (spawns || []).map((s) => {
    const distM = Math.max(5, Math.round(computeDistanceMeters(userLat, userLng, s.lat, s.lng)));
    const bearing = Math.round(computeCompassBearing(userLat, userLng, s.lat, s.lng));
    return {
      ...s,
      distanceMeters: distM,
      distance: Number((distM / 10).toFixed(1)),
      bearingDeg: bearing,
      cardinal: formatCompassCardinal(bearing),
    };
  });
}
