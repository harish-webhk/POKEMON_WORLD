/**
 * Deterministic, idempotent helpers for syncing claimed Trainer Progression /
 * Milestone / Starter / Evolution / Mystery Vault Pokémon into PokéBox Storage
 * (`public.caught_pokemon` and local storage fallback).
 */

const MILESTONE_BIOME_PREFIXES = [
  'Milestone',
  'Starter Partner',
  'Mystery Vault',
  'Ultimate Vault',
  'Evolution Lv.',
];

export const MILESTONE_SYNC_TAG_PREFIX = 'milestone_sync:';

export function buildMilestoneSyncKey(pokemonId) {
  const pid = Number(pokemonId);
  if (!Number.isFinite(pid) || pid <= 0) return null;
  return `collection:${Math.trunc(pid)}`;
}

export function buildMilestoneSyncTag(pokemonId) {
  const key = buildMilestoneSyncKey(pokemonId);
  return key ? `${MILESTONE_SYNC_TAG_PREFIX}${key}` : null;
}

export function extractMilestoneSyncKeyFromEntry(entry) {
  if (!entry || typeof entry !== 'object') return null;
  if (typeof entry.milestone_sync_key === 'string' && entry.milestone_sync_key.trim()) {
    return entry.milestone_sync_key.trim();
  }
  if (Array.isArray(entry.tags)) {
    const tag = entry.tags.find(
      (t) => typeof t === 'string' && t.startsWith(MILESTONE_SYNC_TAG_PREFIX)
    );
    if (tag) return tag.slice(MILESTONE_SYNC_TAG_PREFIX.length).trim() || null;
  }
  return null;
}

export function isMilestoneOriginBiome(biome) {
  if (typeof biome !== 'string' || !biome.trim()) return false;
  const normalized = biome.trim().toLowerCase();
  return MILESTONE_BIOME_PREFIXES.some((prefix) =>
    normalized.startsWith(prefix.toLowerCase())
  );
}

export function isCaughtEntryMatchingCollectionItem(caughtEntry, collectionItem) {
  if (!caughtEntry || !collectionItem) return false;
  const pid = Number(collectionItem.pokemon_id ?? collectionItem.id ?? 0);
  if (!Number.isFinite(pid) || pid <= 0) return false;

  const expectedKey = buildMilestoneSyncKey(pid);
  const entryKey = extractMilestoneSyncKeyFromEntry(caughtEntry);
  if (expectedKey && entryKey && entryKey === expectedKey) {
    return true;
  }

  const caughtPid = Number(caughtEntry.pokemon_id ?? caughtEntry.species_id ?? 0);
  if (caughtPid === pid && !caughtEntry.is_fusion) {
    if (isMilestoneOriginBiome(caughtEntry.caught_biome)) {
      return true;
    }
    if (
      Array.isArray(caughtEntry.tags) &&
      caughtEntry.tags.some(
        (t) =>
          typeof t === 'string' &&
          ['milestone', 'starter', 'mystery reward', 'level 100 vault', 'evolution'].includes(
            t.trim().toLowerCase()
          )
      )
    ) {
      return true;
    }
  }

  return false;
}

export function calculateMilestonePokemonLevel(unlockSource, milestoneLevel) {
  const source = String(unlockSource || 'milestone').trim().toLowerCase();
  const mLvl = Number(milestoneLevel);
  if (source === 'starter') return 10;
  if (Number.isFinite(mLvl) && mLvl > 0) {
    return Math.min(80, Math.max(15, Math.trunc(mLvl) + 10));
  }
  return 25;
}

export function calculateMilestonePokemonCp(baseStatTotal, level) {
  const safeBst = Number.isFinite(Number(baseStatTotal)) && Number(baseStatTotal) >= 150
    ? Number(baseStatTotal)
    : 480;
  const safeLevel = Number.isFinite(Number(level))
    ? Math.min(100, Math.max(1, Number(level)))
    : 25;
  return Math.max(100, Math.round(safeBst * (1.85 + safeLevel / 42)));
}

export function formatMilestoneOriginBiome(unlockSource, milestoneLevel) {
  const source = String(unlockSource || 'milestone').trim().toLowerCase();
  const lvl = Number.isFinite(Number(milestoneLevel)) && Number(milestoneLevel) > 0
    ? Math.trunc(Number(milestoneLevel))
    : null;
  if (source === 'starter') return 'Starter Partner';
  if (source === 'evolution') return `Evolution Lv. ${lvl ?? 14}`;
  if (source === 'mystery_reward') return `Mystery Vault Lv. ${lvl ?? 25}`;
  if (source === 'level_100') return 'Ultimate Vault Lv. 100';
  return `Milestone Lv. ${lvl ?? 10}`;
}

export function formatMilestoneOriginTag(unlockSource) {
  const source = String(unlockSource || 'milestone').trim().toLowerCase();
  if (source === 'starter') return 'Starter';
  if (source === 'evolution') return 'Evolution';
  if (source === 'mystery_reward') return 'Mystery Reward';
  if (source === 'level_100') return 'Level 100 Vault';
  return 'Milestone';
}

function titleCaseSlug(raw, pid) {
  const clean = String(raw || '').trim();
  if (!clean || /^pokemon-\d+$/i.test(clean)) return `Pokémon #${pid}`;
  return clean
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

/**
 * Builds a complete, playable `public.caught_pokemon` row payload from a
 * `trainer_pokemon_collection` / milestone reward entry.
 */
export function buildMilestoneCaughtPokemonPayload(
  collectionItem,
  { dbPokemonMeta = null, fallbackMeta = null } = {}
) {
  const pid = Number(collectionItem?.pokemon_id ?? collectionItem?.id ?? 0);
  if (!Number.isFinite(pid) || pid <= 0) return null;

  const meta = {
    ...(fallbackMeta || {}),
    ...(collectionItem || {}),
    ...(dbPokemonMeta || {}),
  };

  const speciesId = Number(meta.species_id || pid) || pid;
  const rawName = String(meta.name || '').trim().toLowerCase() || `pokemon-${pid}`;
  const rawDisplay = String(meta.display_name || '').trim();
  const displayName =
    rawDisplay && !/^pok[eé]mon\s*#\d+$/i.test(rawDisplay)
      ? rawDisplay
      : titleCaseSlug(rawName, pid);

  const primaryType = String(meta.primary_type || 'normal').trim().toLowerCase() || 'normal';
  const secondaryTypeRaw = meta.secondary_type
    ? String(meta.secondary_type).trim().toLowerCase()
    : null;
  const secondaryType = secondaryTypeRaw && secondaryTypeRaw !== 'none' ? secondaryTypeRaw : null;

  const unlockSource = String(collectionItem?.unlock_source || 'milestone').trim().toLowerCase();
  const milestoneLevel = collectionItem?.milestone_level ?? null;
  const level = calculateMilestonePokemonLevel(unlockSource, milestoneLevel);
  const bst = Number(meta.base_stat_total || meta.bst || 480);
  const cp = calculateMilestonePokemonCp(bst, level);

  const isLegendary = Boolean(meta.is_legendary || meta.isLegendary);
  const isMythical = Boolean(meta.is_mythical || meta.isMythical);
  const caughtBiome = formatMilestoneOriginBiome(unlockSource, milestoneLevel);
  const originTag = formatMilestoneOriginTag(unlockSource);
  const syncKey = buildMilestoneSyncKey(pid);
  const syncTag = buildMilestoneSyncTag(pid);

  const ballUsed =
    isLegendary || isMythical || unlockSource === 'mystery_reward' || unlockSource === 'level_100'
      ? 'Master Ball'
      : 'Cherish Ball';

  const artworkUrl =
    meta.official_artwork_url ||
    meta.artwork_url ||
    meta.front_default_sprite ||
    `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${pid}.png`;

  const rawWeightKg =
    meta.weight_kg != null
      ? Number(meta.weight_kg)
      : meta.weight != null
        ? Number(meta.weight) / 10
        : 10.0;
  const rawHeightM =
    meta.height_m != null
      ? Number(meta.height_m)
      : meta.height != null
        ? Number(meta.height) / 10
        : 0.8;

  const weightKg = Number.isFinite(rawWeightKg) && rawWeightKg > 0
    ? Number(rawWeightKg.toFixed(2))
    : 10.0;
  const heightM = Number.isFinite(rawHeightM) && rawHeightM > 0
    ? Number(rawHeightM.toFixed(2))
    : 0.8;

  return {
    pokemon_id: pid,
    species_id: speciesId,
    name: rawName,
    display_name: displayName,
    nickname: null,
    primary_type: primaryType,
    secondary_type: secondaryType,
    cp,
    level,
    is_favorite: false,
    in_squad: false,
    squad_slot: null,
    is_fusion: false,
    fusion_data: null,
    caught_biome: caughtBiome,
    ball_used: ballUsed,
    artwork_url: artworkUrl,
    weight_kg: weightKg,
    height_m: heightM,
    gender: isLegendary || isMythical ? 'Unknown' : 'Male',
    caught_at: collectionItem?.unlocked_at || collectionItem?.claimed_at || new Date().toISOString(),
    tags: [originTag, syncTag].filter(Boolean),
    notes: `Unlocked via ${caughtBiome}`,
    trade_locked: false,
    is_shiny: false,
    original_trainer: null,
    milestone_sync_key: syncKey,
  };
}

/**
 * Returns deduplicated progression collection entries that are missing from
 * `caughtList` and were not intentionally released by the user.
 */
export function findMissingMilestoneCollectionItems(
  collectionItems = [],
  caughtList = [],
  releasedSyncKeys = null
) {
  if (!Array.isArray(collectionItems) || collectionItems.length === 0) return [];
  const safeCaught = Array.isArray(caughtList) ? caughtList : [];
  const releasedSet =
    releasedSyncKeys instanceof Set
      ? releasedSyncKeys
      : new Set(Array.isArray(releasedSyncKeys) ? releasedSyncKeys : []);

  const seenPokemonIds = new Set();
  const missing = [];

  for (const item of collectionItems) {
    const pid = Number(item?.pokemon_id ?? item?.id ?? 0);
    if (!Number.isFinite(pid) || pid <= 0 || seenPokemonIds.has(pid)) continue;
    seenPokemonIds.add(pid);

    const syncKey = buildMilestoneSyncKey(pid);
    if (syncKey && releasedSet.has(syncKey)) continue;

    const alreadyInStorage = safeCaught.some((caught) =>
      isCaughtEntryMatchingCollectionItem(caught, item)
    );
    if (!alreadyInStorage) {
      missing.push(item);
    }
  }

  return missing;
}
