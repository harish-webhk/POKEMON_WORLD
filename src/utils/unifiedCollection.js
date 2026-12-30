/**
 * Unified Owned-Pokémon Origin Classification, Merging & Cache Invalidation
 *
 * Ensures every received Pokémon (Caught, Traded, Gift/Starter, Milestone,
 * Fusion) renders consistently across BOTH `/squad` (`POKÉBOX / CAUGHT STORAGE`)
 * and `/profile → COLLECTION` with zero duplicates, zero broken images, and
 * instant cross-tab cache invalidation.
 */

import { invalidateCachedKey, PROFILE_CACHE_KEY } from '../lib/fastCache.ts';
import { extractMilestoneSyncKeyFromEntry } from './milestoneStorageSync.js';

export const OWNED_POKEMON_SOURCES = ['caught', 'traded', 'milestone', 'gift', 'fusion', 'raid'];

export const ORIGIN_BADGE_META = {
  caught: {
    key: 'caught',
    label: 'Caught',
    pillClass: 'bg-emerald-500/15 text-emerald-200 border-emerald-400/40',
  },
  raid: {
    key: 'raid',
    label: 'Raid',
    pillClass: 'bg-amber-400/20 text-yellow-200 border-amber-300/60',
  },
  traded: {
    key: 'traded',
    label: 'Traded',
    pillClass: 'bg-cyan-500/15 text-cyan-200 border-cyan-400/45',
  },
  milestone: {
    key: 'milestone',
    label: 'Milestone',
    pillClass: 'bg-amber-500/18 text-amber-200 border-amber-400/45',
  },
  gift: {
    key: 'gift',
    label: 'Gift',
    pillClass: 'bg-pink-500/18 text-pink-200 border-pink-400/45',
  },
  fusion: {
    key: 'fusion',
    label: 'Fusion',
    pillClass: 'bg-fuchsia-500/18 text-fuchsia-200 border-fuchsia-400/45',
  },
};

export function inferPokemonSource(entry) {
  if (!entry || typeof entry !== 'object') return 'caught';

  const explicit = String(entry.source || '').trim().toLowerCase();
  if (explicit === 'fusion' || entry.is_fusion) return 'fusion';
  if (explicit === 'raid') return 'raid';
  if (explicit === 'traded') return 'traded';
  if (explicit === 'milestone') return 'milestone';
  if (explicit === 'gift') return 'gift';

  const biome = String(entry.caught_biome || entry.obtained_from || '').trim().toLowerCase();
  const tags = Array.isArray(entry.tags)
    ? entry.tags.map((t) => String(t || '').trim().toLowerCase())
    : [];

  if (tags.includes('pokéraid') || tags.includes('pokeraid') || biome.includes('pokéraid') || biome.includes('pokeraid')) {
    return 'raid';
  }

  if (
    tags.includes('traded') ||
    biome.startsWith('trade with') ||
    biome.includes('pokéexchange') ||
    biome.includes('pokeexchange') ||
    biome.includes('wonder trade') ||
    (entry.original_trainer && String(entry.original_trainer).trim().length > 0)
  ) {
    return 'traded';
  }

  if (
    biome.startsWith('starter') ||
    biome.startsWith('mystery vault') ||
    biome.startsWith('ultimate vault') ||
    biome.includes('gift') ||
    tags.includes('starter') ||
    tags.includes('gift') ||
    tags.includes('mystery reward') ||
    tags.includes('level 100 vault')
  ) {
    return 'gift';
  }

  if (
    Boolean(entry.milestone_sync_key) ||
    Boolean(extractMilestoneSyncKeyFromEntry(entry)) ||
    biome.startsWith('milestone') ||
    biome.startsWith('evolution lv.') ||
    tags.includes('milestone') ||
    tags.includes('evolution')
  ) {
    return 'milestone';
  }

  return 'caught';
}

export function inferObtainedFromLabel(entry) {
  if (!entry || typeof entry !== 'object') return 'Pokémon Catch';
  if (typeof entry.obtained_from === 'string' && entry.obtained_from.trim()) {
    return entry.obtained_from.trim();
  }
  const source = inferPokemonSource(entry);
  if (source === 'fusion') return 'PokéFusion Lab';
  if (source === 'traded') {
    const ot = String(entry.original_trainer || '').trim();
    return ot ? `Trade with ${ot}` : 'PokéExchange Trade';
  }
  if (typeof entry.caught_biome === 'string' && entry.caught_biome.trim()) {
    return entry.caught_biome.trim();
  }
  if (source === 'gift') return 'Gift Reward';
  if (source === 'milestone') return 'Milestone Reward';
  return 'Pokémon Catch';
}

export function getOriginBadgeMeta(entryOrSource) {
  const src =
    typeof entryOrSource === 'string'
      ? entryOrSource.toLowerCase()
      : inferPokemonSource(entryOrSource);
  return ORIGIN_BADGE_META[src] || ORIGIN_BADGE_META.caught;
}

export function getSpriteFallbackUrl(pokemonId) {
  const pid = Number(pokemonId);
  if (!Number.isFinite(pid) || pid <= 0) {
    return 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/25.png';
  }
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${Math.trunc(pid)}.png`;
}

/**
 * Shared cache invalidator called immediately after every catch, trade,
 * gift, milestone, fusion, or release mutation so `/squad` and `/profile`
 * always reflect fresh owned Pokémon with zero stale flicker.
 */
export function invalidateOwnedPokemonCache(userId = null) {
  try {
    invalidateCachedKey(PROFILE_CACHE_KEY);
    if (userId) {
      invalidateCachedKey(`owned_pokemon:${userId}`);
      invalidateCachedKey(`progression:${userId}`);
    } else {
      invalidateCachedKey('owned_pokemon:guest');
    }
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(
        new CustomEvent('pl:owned-pokemon-changed', {
          detail: { userId: userId || 'guest', ts: Date.now() },
        })
      );
    }
  } catch {
    // Non-blocking cache invalidation
  }
}

/**
 * Merges PokéBox Storage (`caughtList` — Caught, Traded, Gifted, Milestone,
 * Fused) with the 100-Level Progression Roadmap so `/profile → COLLECTION`
 * displays 100% of owned Pokémon AND locked progression/mystery targets with
 * zero duplicates and zero spoilers on sealed mystery vaults.
 */
export function mergeUnifiedCollectionEntries({
  caughtList = [],
  progressionCollection = [],
  roadmapEntries = [],
  starterFamily = [],
  starterInfo = null,
  level = 1,
  activeAvatarKey = null,
}) {
  const safeCaught = Array.isArray(caughtList) ? caughtList : [];
  const safeProg = Array.isArray(progressionCollection) ? progressionCollection : [];
  const progByPokemonId = new Map(safeProg.map((c) => [Number(c.pokemon_id ?? c.id), c]));

  // Index PokéBox entries by pokemon_id (non-fusion) for enriching roadmap nodes
  const boxByPokemonId = new Map();
  for (const boxMon of safeCaught) {
    if (boxMon?.is_fusion) continue;
    const pid = Number(boxMon?.pokemon_id ?? boxMon?.species_id ?? 0);
    if (pid > 0 && !boxByPokemonId.has(pid)) {
      boxByPokemonId.set(pid, boxMon);
    }
  }

  const entries = [];
  const consumedBoxIds = new Set();
  const seenRoadmapPokemonIds = new Set();

  // 1. All 100-Level Roadmap entries (including sealed Mystery Vault cards)
  for (const r of roadmapEntries) {
    const pid =
      Number.isInteger(Number(r.pokemon_id)) && r.pokemon_id !== null
        ? Number(r.pokemon_id)
        : null;
    const progMatch = pid ? progByPokemonId.get(pid) : null;
    const boxMatch = pid ? boxByPokemonId.get(pid) : null;
    const isOwned = Boolean(progMatch || boxMatch || (r.is_owned && pid));
    const isLockedMystery = Boolean(r.is_mystery && !progMatch && !r.is_owned);

    if (isOwned && pid && !isLockedMystery) {
      seenRoadmapPokemonIds.add(pid);
      if (boxMatch?.id) consumedBoxIds.add(boxMatch.id);
    }

    const effectiveMeta = progMatch || r;
    const originSource = isOwned
      ? boxMatch
        ? inferPokemonSource(boxMatch)
        : progMatch?.is_starter || r.is_mystery
          ? 'gift'
          : 'milestone'
      : null;

    entries.push({
      key: r.reward_id || `rm-${r.required_level}`,
      id: isLockedMystery ? null : pid,
      pokemon_id: isLockedMystery ? null : pid,
      boxId: boxMatch?.id || null,
      requiredLevel: Number(r.required_level || 1),
      display_name: isLockedMystery
        ? r.mystery_label || (r.is_ultimate_mystery ? 'ULTIMATE MYSTERY REWARD' : 'MYSTERY POKÉMON')
        : boxMatch?.nickname || effectiveMeta.display_name || r.display_name,
      name: isLockedMystery ? null : effectiveMeta.name || r.name,
      primary_type: isLockedMystery ? null : boxMatch?.primary_type || effectiveMeta.primary_type || r.primary_type,
      secondary_type: isLockedMystery ? null : boxMatch?.secondary_type ?? effectiveMeta.secondary_type ?? r.secondary_type ?? null,
      base_stat_total: isLockedMystery ? null : effectiveMeta.base_stat_total ?? r.base_stat_total ?? null,
      cp: isOwned && boxMatch ? Number(boxMatch.cp || 0) : null,
      pokemonLevel: isOwned && boxMatch ? Number(boxMatch.level || 1) : null,
      isShiny: Boolean(boxMatch?.is_shiny),
      isFusion: false,
      originSource,
      obtainedFrom: isOwned && boxMatch ? inferObtainedFromLabel(boxMatch) : r.reward_category || 'Milestone',
      form_classification: isLockedMystery ? null : effectiveMeta.form_classification || r.form_classification,
      official_artwork_url: isLockedMystery
        ? null
        : boxMatch?.artwork_url || effectiveMeta.official_artwork_url || r.official_artwork_url,
      rarityTier: isLockedMystery ? 'mystery' : effectiveMeta.rarity_tier || r.rarity_tier || 'basic',
      rewardCategory: r.reward_category || 'Milestone',
      unlock_source: isOwned
        ? progMatch?.unlock_source || originSource || 'collection_roadmap'
        : `Unlocks at Lv.${r.required_level}`,
      unlocked_at: boxMatch?.caught_at || progMatch?.unlocked_at || null,
      isOwned,
      canEquipAvatar: Boolean(progMatch),
      isMystery: Boolean(r.is_mystery),
      isLockedMystery,
      isUltimateMystery: Boolean(r.is_ultimate_mystery),
      mysterySubtitle:
        r.mystery_subtitle || (r.is_ultimate_mystery ? 'THE FINAL DISCOVERY AWAITS' : '???'),
      levelReached: level >= Number(r.required_level || 1),
      is_starter: Boolean(progMatch?.is_starter),
      isEquipped: Boolean(
        isOwned &&
          activeAvatarKey &&
          String(effectiveMeta.name || '').toLowerCase() === String(activeAvatarKey).toLowerCase()
      ),
    });
  }

  // 2. Every remaining owned Pokémon in PokéBox (`caughtList`: Caught, Traded, Gifted, Milestone, Fused!)
  for (const boxMon of safeCaught) {
    if (!boxMon || consumedBoxIds.has(boxMon.id)) continue;
    consumedBoxIds.add(boxMon.id);

    const pid = Number(boxMon.pokemon_id ?? boxMon.species_id ?? 0);
    const progMatch = !boxMon.is_fusion && pid > 0 ? progByPokemonId.get(pid) : null;
    const originSource = inferPokemonSource(boxMon);
    const obtainedFrom = inferObtainedFromLabel(boxMon);

    if (!boxMon.is_fusion && pid > 0) {
      seenRoadmapPokemonIds.add(pid);
    }

    entries.push({
      key: `box-${boxMon.id || `${pid}-${entries.length}`}`,
      id: pid || null,
      pokemon_id: pid || null,
      boxId: boxMon.id,
      requiredLevel: Number(progMatch?.milestone_level || boxMon.level || 1),
      display_name: boxMon.nickname || boxMon.display_name || boxMon.name || `Pokémon #${pid}`,
      name: boxMon.name || String(boxMon.display_name || '').toLowerCase(),
      primary_type: String(boxMon.primary_type || 'normal').toLowerCase(),
      secondary_type: boxMon.secondary_type ? String(boxMon.secondary_type).toLowerCase() : null,
      base_stat_total: boxMon.fusion_data?.bst ?? progMatch?.base_stat_total ?? null,
      cp: Number.isFinite(Number(boxMon.cp)) ? Number(boxMon.cp) : 300,
      pokemonLevel: Number.isFinite(Number(boxMon.level)) ? Number(boxMon.level) : 15,
      isShiny: Boolean(boxMon.is_shiny),
      isFusion: Boolean(boxMon.is_fusion),
      originSource,
      obtainedFrom,
      official_artwork_url:
        boxMon.artwork_url ||
        (pid > 0
          ? `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${pid}.png`
          : null),
      rarityTier: boxMon.is_fusion
        ? 'special_form'
        : progMatch?.rarity_tier ||
          (progMatch?.is_mythical
            ? 'mythical'
            : progMatch?.is_legendary
              ? 'legendary'
              : originSource === 'traded'
                ? 'powerful'
                : 'evolved'),
      rewardCategory: getOriginBadgeMeta(originSource).label,
      unlock_source: originSource,
      unlocked_at: boxMon.caught_at || progMatch?.unlocked_at || null,
      isOwned: true,
      canEquipAvatar: Boolean(progMatch),
      isMystery: false,
      isLockedMystery: false,
      isUltimateMystery: false,
      levelReached: true,
      is_starter: Boolean(progMatch?.is_starter),
      isEquipped: Boolean(
        progMatch &&
          activeAvatarKey &&
          String(progMatch.name || boxMon.name || '').toLowerCase() ===
            String(activeAvatarKey).toLowerCase()
      ),
    });
  }

  // 3. Any progression-collection Pokémon not yet represented (e.g. brand-new guest unlock before storage mount)
  for (const c of safeProg) {
    const pid = Number(c.pokemon_id ?? c.id ?? 0);
    if (!pid || seenRoadmapPokemonIds.has(pid)) continue;
    seenRoadmapPokemonIds.add(pid);

    const originSource =
      c.is_starter || c.unlock_source === 'mystery_reward' || c.unlock_source === 'level_100'
        ? 'gift'
        : 'milestone';

    entries.push({
      ...c,
      key: `owned-${pid}`,
      id: pid,
      pokemon_id: pid,
      requiredLevel: Number(c.milestone_level || 1),
      cp: null,
      pokemonLevel: null,
      isShiny: false,
      isFusion: false,
      originSource,
      obtainedFrom: c.is_starter ? 'Starter Partner' : `Milestone Lv. ${c.milestone_level || 1}`,
      rarityTier:
        c.rarity_tier ||
        (c.is_mythical ? 'mythical' : c.is_legendary ? 'legendary' : c.is_starter ? 'starter' : 'evolved'),
      rewardCategory: c.is_starter ? 'Starter' : c.unlock_source === 'evolution' ? 'Evolution' : 'Milestone',
      isOwned: true,
      canEquipAvatar: true,
      isMystery: false,
      isLockedMystery: false,
      isUltimateMystery: false,
      levelReached: true,
      isEquipped: Boolean(
        activeAvatarKey &&
          String(c.name || '').toLowerCase() === String(activeAvatarKey).toLowerCase()
      ),
    });
  }

  // 4. Unowned starter family evolution targets
  for (const st of starterFamily) {
    if (!seenRoadmapPokemonIds.has(st.pokemonId)) {
      seenRoadmapPokemonIds.add(st.pokemonId);
      entries.push({
        key: `starter-fam-${st.pokemonId}`,
        pokemon_id: st.pokemonId,
        id: st.pokemonId,
        requiredLevel: st.unlockLevel,
        display_name: st.displayName,
        primary_type: starterInfo?.primaryType || 'normal',
        secondary_type: starterInfo?.secondaryType || null,
        base_stat_total: null,
        cp: null,
        pokemonLevel: null,
        isShiny: false,
        isFusion: false,
        originSource: null,
        obtainedFrom: `Unlocks at Lv.${st.unlockLevel}`,
        official_artwork_url: `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${st.pokemonId}.png`,
        unlock_source: `Unlocks at Lv.${st.unlockLevel}`,
        rewardCategory: st.stageLabel,
        rarityTier: st.isForm ? 'mega_evolution' : 'evolution',
        isOwned: false,
        canEquipAvatar: false,
        isMystery: false,
        isLockedMystery: false,
        isUltimateMystery: false,
        levelReached: level >= st.unlockLevel,
        unlocked_at: null,
        isEquipped: false,
      });
    }
  }

  return entries;
}
