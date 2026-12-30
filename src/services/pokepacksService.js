import { fetchPokeApiJson } from '../lib/fastCache.ts';
import { isSupabaseConfigured, supabase } from './supabaseClient.js';
import { POKECOINS_CHANGED_EVENT } from '../utils/crossModeEconomy.js';
import { markDailyLoopStepCompleted } from '../utils/dailyLoopTracker.js';
import { trackModeEvent } from '../lib/modeAnalytics.ts';
import {
  BOOSTER_PACKS,
  POKEPACK_CARD_MAP,
  getRarityMeta,
  isDailyFreePackAvailable,
  loadRecentPulledPokemonIds,
  recordRecentPulledPokemonIds,
  rollFullCataloguePackCards,
} from '../pokepacks/pokepacksCatalog.js';
import { FALLBACK_GRID_POKEMON } from '../pokegrid/pokegridEngine.js';
import {
  FALLBACK_QUIZ_SPECIES,
  formatPokemonDisplayName,
  isPlaceholderPokemonName,
} from '../quiz/pokequizEngine.js';

const LOCAL_STATE_KEY = 'pda_pokepacks_state_v1';
const LOCAL_DELETED_CARDS_KEY = 'pda_pokepacks_deleted_ids_v1';
const FULL_CATALOGUE_CACHE_KEY = 'pda_pokepacks_full_catalogue_v1';

let fullCatalogueMemory = null;
let fullCataloguePromise = null;

function getLocalStateStorageKey(userId = null) {
  return userId ? `${LOCAL_STATE_KEY}:${userId}` : LOCAL_STATE_KEY;
}

function buildOfflineFullPool() {
  const byId = new Map();
  for (const row of [...FALLBACK_GRID_POKEMON, ...FALLBACK_QUIZ_SPECIES]) {
    const pid = Number(row.species_id || row.id || 0);
    if (!Number.isFinite(pid) || pid <= 0) continue;
    const nm =
      formatPokemonDisplayName(row.display_name) ||
      formatPokemonDisplayName(row.name);
    if (!nm || isPlaceholderPokemonName(nm)) continue;
    byId.set(pid, {
      id: pid,
      species_id: pid,
      name: nm,
      display_name: nm,
      primary_type: row.primary_type || 'normal',
      secondary_type: row.secondary_type || null,
      generation_id: Number(row.generation_id || 1),
      is_legendary: Boolean(row.is_legendary),
      is_mythical: Boolean(row.is_mythical),
      base_stat_total: Number(row.base_stat_total || 440),
      hp: Number(row.hp || 78),
      official_artwork_url:
        row.official_artwork_url ||
        `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${pid}.png`,
      official_artwork_shiny_url:
        row.official_artwork_shiny_url ||
        `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/shiny/${pid}.png`,
    });
  }
  return Array.from(byId.values());
}

function inferGenerationFromDexId(id) {
  if (id <= 151) return 1;
  if (id <= 251) return 2;
  if (id <= 386) return 3;
  if (id <= 493) return 4;
  if (id <= 649) return 5;
  if (id <= 721) return 6;
  if (id <= 809) return 7;
  if (id <= 905) return 8;
  return 9;
}

const KNOWN_LEGENDARY_IDS = new Set([
  144, 145, 146, 150, 243, 244, 245, 249, 250, 377, 378, 379, 380, 381, 382, 383, 384,
  480, 481, 482, 483, 484, 485, 486, 487, 488, 638, 639, 640, 641, 642, 643, 644, 645, 646,
  716, 717, 718, 772, 773, 785, 786, 787, 788, 789, 790, 791, 792, 800, 888, 889, 890, 891,
  892, 894, 895, 896, 897, 898, 905, 1001, 1002, 1003, 1004, 1007, 1008, 1014, 1015, 1016,
  1017, 1024,
]);
const KNOWN_MYTHICAL_IDS = new Set([
  151, 251, 385, 386, 489, 490, 491, 492, 493, 494, 647, 648, 649, 719, 720, 721, 801, 802,
  807, 808, 809, 893, 1025,
]);
const FALLBACK_TYPES = [
  'fire', 'water', 'grass', 'electric', 'psychic', 'dragon', 'dark', 'steel', 'fighting',
  'ghost', 'fairy', 'ground', 'rock', 'ice', 'bug', 'poison', 'flying', 'normal',
];

/**
 * Fetches and normalizes the complete Pokédex species catalogue (1,025+ / 1,351+ Pokémon)
 * across Supabase `pokemon_catalogue_view` and PokéAPI `/pokemon-species`, ensuring
 * every PokéPacks pull spans Generations I–IX rather than a 40-card subset.
 */
export async function fetchFullPokePacksCatalogue() {
  if (Array.isArray(fullCatalogueMemory) && fullCatalogueMemory.length >= 250) {
    return fullCatalogueMemory;
  }
  if (fullCataloguePromise) return fullCataloguePromise;

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const cachedRaw = window.localStorage.getItem(FULL_CATALOGUE_CACHE_KEY);
      const cached = cachedRaw ? JSON.parse(cachedRaw) : null;
      if (Array.isArray(cached) && cached.length >= 250) {
        fullCatalogueMemory = cached;
        return cached;
      }
    } catch {
      // Ignore parse errors
    }
  }

  fullCataloguePromise = (async () => {
    const offlineSeed = buildOfflineFullPool();
    const byId = new Map(offlineSeed.map((s) => [Number(s.species_id), s]));

    if (isSupabaseConfigured() && supabase) {
      try {
        const cols =
          'id, species_id, name, display_name, species_name, species_display_name, primary_type, secondary_type, official_artwork_url, official_artwork_shiny_url, generation_id, is_legendary, is_mythical, base_stat_total, hp, is_default';
        const [p1, p2] = await Promise.all([
          supabase
            .from('pokemon_catalogue_view')
            .select(cols)
            .order('species_id', { ascending: true })
            .range(0, 999),
          supabase
            .from('pokemon_catalogue_view')
            .select(cols)
            .order('species_id', { ascending: true })
            .range(1000, 1999),
        ]);

        const rows = [
          ...(Array.isArray(p1?.data) ? p1.data : []),
          ...(Array.isArray(p2?.data) ? p2.data : []),
        ];
        for (const r of rows) {
          const pid = Number(r.species_id || r.id || 0);
          if (!Number.isFinite(pid) || pid <= 0) continue;
          const nm =
            formatPokemonDisplayName(r.display_name) ||
            formatPokemonDisplayName(r.species_display_name) ||
            formatPokemonDisplayName(r.name) ||
            formatPokemonDisplayName(r.species_name);
          if (!nm || isPlaceholderPokemonName(nm)) continue;
          if (!byId.has(pid) || r.is_default !== false) {
            byId.set(pid, {
              id: Number(r.id || pid),
              species_id: pid,
              name: nm,
              display_name: nm,
              primary_type: r.primary_type || byId.get(pid)?.primary_type || 'normal',
              secondary_type: r.secondary_type || byId.get(pid)?.secondary_type || null,
              generation_id: Number(r.generation_id || inferGenerationFromDexId(pid)),
              is_legendary: Boolean(r.is_legendary || KNOWN_LEGENDARY_IDS.has(pid)),
              is_mythical: Boolean(r.is_mythical || KNOWN_MYTHICAL_IDS.has(pid)),
              base_stat_total: Number(r.base_stat_total || byId.get(pid)?.base_stat_total || 440),
              hp: Number(r.hp || byId.get(pid)?.hp || 78),
              official_artwork_url:
                r.official_artwork_url ||
                `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${pid}.png`,
              official_artwork_shiny_url:
                r.official_artwork_shiny_url ||
                `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/shiny/${pid}.png`,
            });
          }
        }
      } catch {
        // Fall through to PokéAPI species supplement
      }
    }

    if (byId.size < 900 && typeof fetch === 'function') {
      try {
        const json = await fetchPokeApiJson('https://pokeapi.co/api/v2/pokemon-species?limit=1050');
        for (const item of json?.results || []) {
          const match = String(item?.url || '').match(/\/pokemon-species\/(\d+)\/?$/);
          if (!match) continue;
          const pid = Number(match[1]);
          if (!Number.isFinite(pid) || pid <= 0 || byId.has(pid)) continue;
          const nm = formatPokemonDisplayName(item.name);
          if (!nm || isPlaceholderPokemonName(nm)) continue;
          const isLeg = KNOWN_LEGENDARY_IDS.has(pid);
          const isMyth = KNOWN_MYTHICAL_IDS.has(pid);
          byId.set(pid, {
            id: pid,
            species_id: pid,
            name: nm,
            display_name: nm,
            primary_type: FALLBACK_TYPES[pid % FALLBACK_TYPES.length],
            secondary_type: null,
            generation_id: inferGenerationFromDexId(pid),
            is_legendary: isLeg,
            is_mythical: isMyth,
            base_stat_total: isLeg || isMyth ? 620 : 410 + ((pid * 17) % 160),
            hp: isLeg || isMyth ? 105 : 65 + ((pid * 7) % 55),
            official_artwork_url: `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${pid}.png`,
            official_artwork_shiny_url: `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/shiny/${pid}.png`,
          });
        }
      } catch {
        // Offline / test env keeps merged offlineSeed
      }
    }

    const finalPool = Array.from(byId.values()).sort((a, b) => a.species_id - b.species_id);
    fullCatalogueMemory = finalPool;
    if (finalPool.length >= 250 && typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem(FULL_CATALOGUE_CACHE_KEY, JSON.stringify(finalPool));
      } catch {
        // Ignore storage quota errors
      }
    }
    fullCataloguePromise = null;
    return finalPool;
  })();

  return fullCataloguePromise;
}

function readLocalDeletedIds() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_DELETED_CARDS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function addLocalDeletedId(id) {
  if (typeof window === 'undefined' || !id) return;
  try {
    const set = new Set(readLocalDeletedIds());
    set.add(id);
    window.localStorage.setItem(LOCAL_DELETED_CARDS_KEY, JSON.stringify(Array.from(set)));
  } catch {
    // Ignore
  }
}

export function computeCardSalvageValue(card) {
  return Math.max(10, Math.round(Number(card?.market_value || 40) * 0.4));
}

function createInitialLocalState() {
  return {
    wallet: {
      pokecoins: 2450,
      pack_tickets: 3,
      daily_free_pack_claimed_at: null,
      total_packs_opened: 0,
    },
    collection: [],
    binder: {
      featured_collection_id: null,
      show_on_profile: true,
      is_public: true,
    },
    listings: [],
    achievements: [],
    activity: [],
    usedIdempotencyKeys: [],
  };
}

function readLocalState(userId = null) {
  if (typeof window === 'undefined') return createInitialLocalState();
  try {
    const raw = window.localStorage.getItem(getLocalStateStorageKey(userId));
    if (!raw) return createInitialLocalState();
    const parsed = JSON.parse(raw);
    return {
      ...createInitialLocalState(),
      ...parsed,
      wallet: { ...createInitialLocalState().wallet, ...(parsed?.wallet || {}) },
      binder: { ...createInitialLocalState().binder, ...(parsed?.binder || {}) },
    };
  } catch {
    return createInitialLocalState();
  }
}

function writeLocalState(next, userId = null) {
  if (typeof window === 'undefined') return;
  try {
    const serialized = JSON.stringify(next);
    window.localStorage.setItem(getLocalStateStorageKey(userId), serialized);
    if (userId) {
      // Keep default key wallet in sync so top-bar PokéCoins stays authoritative across sessions
      const rawDefault = window.localStorage.getItem(LOCAL_STATE_KEY);
      const parsedDefault = rawDefault ? JSON.parse(rawDefault) : createInitialLocalState();
      parsedDefault.wallet = { ...(parsedDefault.wallet || {}), ...(next?.wallet || {}) };
      window.localStorage.setItem(LOCAL_STATE_KEY, JSON.stringify(parsedDefault));
    }
    window.dispatchEvent(
      new CustomEvent(POKECOINS_CHANGED_EVENT, {
        detail: { pokecoins: Number(next?.wallet?.pokecoins ?? 2450) },
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}

function isMissingMigrationError(error) {
  const msg = String(error?.message || error || '').toLowerCase();
  return (
    msg.includes('does not exist') ||
    msg.includes('could not find the function') ||
    msg.includes('relation') ||
    msg.includes('schema cache')
  );
}

function hydrateCollectionEntry(row) {
  const card = row?.card || row?.pokepack_cards || POKEPACK_CARD_MAP.get(row?.card_id) || null;
  return {
    id: row.id || row.collection_id,
    card_id: row.card_id || card?.id,
    pulled_at: row.pulled_at || new Date().toISOString(),
    is_listed: Boolean(row.is_listed),
    listing_type: row.listing_type || null,
    card,
  };
}

export async function fetchPokePacksDashboard({ userId = null, isRegistered = false } = {}) {
  if (isRegistered && userId && isSupabaseConfigured() && supabase) {
    try {
      const { data: walletData, error: walletErr } = await supabase.rpc('get_or_init_pokepacks_wallet');
      if (walletErr) {
        if (isMissingMigrationError(walletErr)) {
          return { ...formatLocalDashboard(), migrationPending: true };
        }
        throw walletErr;
      }

      const [colRes, binderRes, achRes, listingsRes, openingsRes] = await Promise.all([
        supabase
          .from('player_card_collection')
          .select('id, card_id, pulled_at, is_listed, listing_type, pokepack_cards (*)')
          .eq('user_id', userId)
          .order('pulled_at', { ascending: false })
          .limit(300),
        supabase
          .from('trainer_showcase_binders')
          .select('*')
          .eq('user_id', userId)
          .maybeSingle(),
        supabase
          .from('pokepack_achievements')
          .select('achievement_key, unlocked_at')
          .eq('user_id', userId),
        supabase
          .from('pokepack_card_listings')
          .select('id, collection_id, card_id, seller_id, listing_type, asking_price, status, created_at, pokepack_cards (*)')
          .eq('status', 'active')
          .order('created_at', { ascending: false })
          .limit(40),
        supabase
          .from('pokepack_openings')
          .select('id, user_id, pack_slug, highest_rarity, pulled_card_ids, created_at')
          .order('created_at', { ascending: false })
          .limit(12),
      ]);

      const localDeletedSet = new Set(readLocalDeletedIds());
      const userLocal = readLocalState(userId);
      const localPulls = (userLocal.collection || [])
        .map(hydrateCollectionEntry)
        .filter((e) => Boolean(e.card) && !localDeletedSet.has(e.id));
      const cloudPulls = (colRes.data || [])
        .map(hydrateCollectionEntry)
        .filter((e) => Boolean(e.card) && !localDeletedSet.has(e.id));
      const seenColIds = new Set();
      const collection = [...localPulls, ...cloudPulls]
        .filter((e) => {
          if (!e?.id || seenColIds.has(e.id)) return false;
          seenColIds.add(e.id);
          return true;
        })
        .sort((a, b) => String(b.pulled_at || '').localeCompare(String(a.pulled_at || '')));
      const binder = binderRes.data || {
        featured_collection_id: userLocal.binder?.featured_collection_id || collection[0]?.id || null,
        show_on_profile: true,
        is_public: true,
      };
      const achievements = Array.from(
        new Set([
          ...(achRes.data || []).map((a) => a.achievement_key),
          ...(userLocal.achievements || []),
        ])
      );
      const listings = (listingsRes.data || []).map((l) => ({
        ...l,
        card: l.pokepack_cards || POKEPACK_CARD_MAP.get(l.card_id),
      }));
      const cloudActivity = (openingsRes.data || []).map((o) => {
        const ids = Array.isArray(o.pulled_card_ids) ? o.pulled_card_ids : [];
        const topCard = ids
          .map((cid) => POKEPACK_CARD_MAP.get(cid))
          .filter(Boolean)
          .sort((a, b) => getRarityMeta(b.rarity).rank - getRarityMeta(a.rarity).rank)[0];
        return {
          id: o.id,
          pack_slug: o.pack_slug,
          highest_rarity: o.highest_rarity,
          cardName: topCard?.name || 'Rare Pull',
          isOwn: o.user_id === userId,
          created_at: o.created_at,
        };
      });
      const activity = [...(userLocal.activity || []), ...cloudActivity].slice(0, 14);
      const mergedWallet = {
        ...walletData,
        total_packs_opened: Math.max(
          Number(walletData?.total_packs_opened || 0),
          Number(userLocal.wallet?.total_packs_opened || 0)
        ),
      };

      return {
        source: 'supabase',
        migrationPending: false,
        wallet: mergedWallet,
        collection,
        binder,
        achievements,
        listings,
        activity,
      };
    } catch (err) {
      if (isMissingMigrationError(err)) {
        return { ...formatLocalDashboard(), migrationPending: true };
      }
      throw err;
    }
  }

  return { ...formatLocalDashboard(), migrationPending: false };
}

function formatLocalDashboard() {
  const local = readLocalState();
  const collection = (local.collection || []).map(hydrateCollectionEntry).filter((e) => Boolean(e.card));
  const listings = (local.listings || [])
    .filter((l) => l.status === 'active')
    .map((l) => ({ ...l, card: POKEPACK_CARD_MAP.get(l.card_id) }));
  return {
    source: 'local',
    wallet: local.wallet,
    collection,
    binder: local.binder,
    achievements: local.achievements || [],
    listings,
    activity: local.activity || [],
  };
}

export async function openBoosterPack({
  packSlug,
  paymentMethod = 'coins',
  idempotencyKey = `pack-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  userId = null,
  isRegistered = false,
  discoveredIds = null,
}) {
  // Always load the full #0001–#1025 National Pokédex catalogue + recent IDs for weighted anti-stale discovery
  const catalog = await fetchFullPokePacksCatalogue();
  const recentIds = loadRecentPulledPokemonIds();

  if (isRegistered && userId && isSupabaseConfigured() && supabase) {
    try {
      const { data, error } = await supabase.rpc('open_pokepack_full_catalogue', {
        p_pack_slug: packSlug,
        p_payment_method: paymentMethod,
        p_idempotency_key: idempotencyKey,
        p_exclude_pokemon_ids: recentIds,
      });
      if (error) {
        if (!isMissingMigrationError(error)) {
          throw new Error(error.message || 'Unable to open booster pack.');
        }
      } else if (data) {
        const pulls = (data.pulls || []).map((p) =>
          hydrateCollectionEntry({
            id: p.collection_id,
            card_id: p.card?.id,
            pulled_at: p.pulled_at,
            card: p.card,
          })
        );
        recordRecentPulledPokemonIds(pulls.map((p) => p.card?.pokemon_id));
        markDailyLoopStepCompleted('step_1_collect', isRegistered && userId ? userId : null);
        trackModeEvent('pack_opened', packSlug || 'pokepacks');
        return {
          source: 'supabase',
          openingId: data.opening_id,
          highestRarity: data.highest_rarity,
          wallet: data.wallet,
          pulls,
        };
      }
    } catch (err) {
      if (!isMissingMigrationError(err)) throw err;
    }
  }

  // Full-catalogue Fisher-Yates roll + user-scoped persistence (Guest or pre-Migration-051)
  const storageUid = isRegistered && userId ? userId : null;
  const state = readLocalState(storageUid);
  if (state.usedIdempotencyKeys.includes(idempotencyKey)) {
    throw new Error('Duplicate pack-opening request prevented.');
  }

  const pack = BOOSTER_PACKS.find((p) => p.slug === packSlug);
  if (!pack) throw new Error(`Unknown booster pack: ${packSlug}`);

  // If user is registered and Postgres wallet is initialized, sync base balance before local debit
  if (storageUid && isSupabaseConfigured() && supabase && state.wallet.total_packs_opened === 0) {
    try {
      const { data: sbWallet } = await supabase.rpc('get_or_init_pokepacks_wallet');
      if (sbWallet) {
        state.wallet = { ...state.wallet, ...sbWallet };
      }
    } catch {
      // Keep local wallet if wallet RPC unavailable
    }
  }

  if (paymentMethod === 'daily_free') {
    if (!isDailyFreePackAvailable(state.wallet.daily_free_pack_claimed_at)) {
      throw new Error('Daily Free Pack already claimed today.');
    }
    state.wallet.daily_free_pack_claimed_at = new Date().toISOString();
  } else if (paymentMethod === 'ticket') {
    if (state.wallet.pack_tickets < 1) {
      throw new Error('No Pack Tickets available.');
    }
    state.wallet.pack_tickets -= 1;
  } else {
    if (state.wallet.pokecoins < pack.price_coins) {
      throw new Error(`Insufficient PokéCoins (need ${pack.price_coins}, have ${state.wallet.pokecoins}).`);
    }
    state.wallet.pokecoins -= pack.price_coins;
  }

  state.wallet.total_packs_opened += 1;
  const rolledCards = rollFullCataloguePackCards({
    packSlug: pack.slug,
    catalog,
    recentIds,
    discoveredIds,
  });
  recordRecentPulledPokemonIds(rolledCards.map((c) => c.pokemon_id));
  const nowIso = new Date().toISOString();

  const pulls = rolledCards.map((card, idx) => ({
    id: `local-pull-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
    card_id: card.id,
    pulled_at: nowIso,
    is_listed: false,
    listing_type: null,
    card,
  }));

  const sortedByRank = [...pulls].sort(
    (a, b) => getRarityMeta(b.card.rarity).rank - getRarityMeta(a.card.rarity).rank
  );
  const topPull = sortedByRank[0];
  const highestRarity = topPull?.card?.rarity || 'common';

  state.collection = [...pulls, ...state.collection];
  if (!state.binder.featured_collection_id && topPull) {
    state.binder.featured_collection_id = topPull.id;
  }

  const achSet = new Set(state.achievements || []);
  achSet.add('pack_pioneer');
  if (['secret_rare', 'shiny_vault'].includes(highestRarity)) achSet.add('secret_hunter');
  if (pulls.some((p) => p.card.pokemon_id === 6 && p.card.is_shiny)) achSet.add('fire_starter');
  const uniqueCount = new Set(state.collection.map((e) => e.card_id)).size;
  if (uniqueCount >= 15) achSet.add('master_collector');
  state.achievements = Array.from(achSet);

  state.activity = [
    {
      id: idempotencyKey,
      pack_slug: pack.slug,
      highest_rarity: highestRarity,
      cardName: topPull?.card?.name || 'Card',
      isOwn: true,
      created_at: nowIso,
    },
    ...(state.activity || []),
  ].slice(0, 20);
  state.usedIdempotencyKeys = [idempotencyKey, ...(state.usedIdempotencyKeys || [])].slice(0, 40);

  writeLocalState(state, storageUid);
  markDailyLoopStepCompleted('step_1_collect', storageUid);
  trackModeEvent('pack_opened', pack.slug || 'pokepacks');

  return {
    source: storageUid ? 'local-sync' : 'local',
    openingId: idempotencyKey,
    highestRarity,
    wallet: state.wallet,
    pulls,
  };
}

export async function updateShowcaseBinder({
  featuredCollectionId = null,
  showOnProfile = null,
  isPublic = null,
  userId = null,
  isRegistered = false,
}) {
  if (isRegistered && userId && isSupabaseConfigured() && supabase) {
    try {
      const { data, error } = await supabase.rpc('set_showcase_binder_settings', {
        p_featured_collection_id: featuredCollectionId,
        p_show_on_profile: showOnProfile,
        p_is_public: isPublic,
      });
      if (!error && data) return data;
      if (error && !isMissingMigrationError(error)) throw new Error(error.message);
    } catch (err) {
      if (!isMissingMigrationError(err)) throw err;
    }
  }

  const storageUid = isRegistered && userId ? userId : null;
  const state = readLocalState(storageUid);
  if (featuredCollectionId) {
    const owned = state.collection.some((c) => c.id === featuredCollectionId);
    if (!owned) throw new Error('Cannot feature a card you do not own.');
    state.binder.featured_collection_id = featuredCollectionId;
  }
  if (typeof showOnProfile === 'boolean') state.binder.show_on_profile = showOnProfile;
  if (typeof isPublic === 'boolean') state.binder.is_public = isPublic;
  writeLocalState(state, storageUid);
  return state.binder;
}

export async function listOwnedCardOnMarket({
  collectionId,
  listingType = 'auction',
  askingPrice,
  userId = null,
  isRegistered = false,
}) {
  const safePrice = Math.max(10, Math.round(Number(askingPrice || 100)));
  if (isRegistered && userId && isSupabaseConfigured() && supabase) {
    try {
      const { data, error } = await supabase.rpc('list_pokepack_card_market', {
        p_collection_id: collectionId,
        p_listing_type: listingType,
        p_asking_price: safePrice,
      });
      if (!error && data) return data;
      if (error && !isMissingMigrationError(error)) throw new Error(error.message);
    } catch (err) {
      if (!isMissingMigrationError(err)) throw err;
    }
  }

  const storageUid = isRegistered && userId ? userId : null;
  const state = readLocalState(storageUid);
  const target = state.collection.find((c) => c.id === collectionId);
  if (!target) throw new Error('Card not found in your collection.');
  if (target.is_listed) throw new Error('This card is already listed.');

  target.is_listed = true;
  target.listing_type = listingType;
  const listing = {
    id: `local-list-${Date.now()}`,
    collection_id: target.id,
    card_id: target.card_id,
    seller_id: userId || 'guest',
    listing_type: listingType,
    asking_price: safePrice,
    status: 'active',
    created_at: new Date().toISOString(),
  };
  state.listings = [listing, ...(state.listings || [])];
  writeLocalState(state, storageUid);
  return listing;
}

export async function fetchProfileFeaturedCard({ userId = null, isRegistered = false } = {}) {
  if (isRegistered && userId && isSupabaseConfigured() && supabase) {
    try {
      const { data: binder, error } = await supabase
        .from('trainer_showcase_binders')
        .select('featured_collection_id, show_on_profile, is_public')
        .eq('user_id', userId)
        .maybeSingle();

      if (!error && binder?.show_on_profile && binder?.featured_collection_id) {
        const { data: owned } = await supabase
          .from('player_card_collection')
          .select('id, card_id, pulled_at, pokepack_cards (*)')
          .eq('id', binder.featured_collection_id)
          .maybeSingle();
        if (owned) {
          return {
            enabled: true,
            entry: hydrateCollectionEntry(owned),
          };
        }
      }
      if (error && !isMissingMigrationError(error)) return null;
    } catch {
      // Fallback to local
    }
  }

  const local = readLocalState(isRegistered && userId ? userId : null);
  if (!local.binder?.show_on_profile) return null;
  const entry =
    local.collection.find((c) => c.id === local.binder.featured_collection_id) ||
    local.collection[0] ||
    null;
  if (!entry) return null;
  return {
    enabled: true,
    entry: hydrateCollectionEntry(entry),
  };
}

export async function fetchPublicBinderByUserId(targetUserId) {
  if (!targetUserId) return null;
  if (isSupabaseConfigured() && supabase) {
    try {
      const [binderRes, profileRes, colRes, achRes] = await Promise.all([
        supabase
          .from('trainer_showcase_binders')
          .select('*')
          .eq('user_id', targetUserId)
          .maybeSingle(),
        supabase
          .from('player_profiles')
          .select('user_id, username, display_name, avatar_key')
          .eq('user_id', targetUserId)
          .maybeSingle(),
        supabase
          .from('player_card_collection')
          .select('id, card_id, pulled_at, is_listed, listing_type, pokepack_cards (*)')
          .eq('user_id', targetUserId)
          .order('pulled_at', { ascending: false })
          .limit(200),
        supabase
          .from('pokepack_achievements')
          .select('achievement_key')
          .eq('user_id', targetUserId),
      ]);

      if (!binderRes.error && binderRes.data) {
        if (!binderRes.data.is_public) {
          return { isPrivate: true, owner: profileRes.data || null };
        }
        return {
          isPrivate: false,
          owner: profileRes.data || { display_name: 'Trainer', username: targetUserId.slice(0, 8) },
          binder: binderRes.data,
          collection: (colRes.data || []).map(hydrateCollectionEntry).filter((e) => Boolean(e.card)),
          achievements: (achRes.data || []).map((a) => a.achievement_key),
        };
      }
    } catch {
      // Fall back below
    }
  }

  // Fallback for local/guest shared preview
  const local = formatLocalDashboard();
  return {
    isPrivate: !local.binder.is_public,
    owner: { display_name: 'Trainer Showcase', username: targetUserId },
    binder: local.binder,
    collection: local.collection,
    achievements: local.achievements,
  };
}

export async function deleteOwnedCard({
  collectionId,
  card = null,
  userId = null,
  isRegistered = false,
} = {}) {
  if (!collectionId) throw new Error('Card ID is required.');
  const fallbackSalvage = computeCardSalvageValue(card);

  if (isRegistered && userId && isSupabaseConfigured() && supabase) {
    try {
      const { data, error } = await supabase.rpc('delete_pokepack_owned_card', {
        p_collection_id: collectionId,
      });
      if (!error && data) {
        return {
          source: 'supabase',
          deleted: true,
          collectionId,
          coinsAwarded: Number(data.coins_awarded ?? fallbackSalvage),
          newBalance: typeof data.pokecoins === 'number' ? data.pokecoins : null,
        };
      }
      if (error && !isMissingMigrationError(error)) {
        throw new Error(error.message || 'Unable to delete card.');
      }
    } catch (err) {
      if (!isMissingMigrationError(err)) {
        // Fall back to direct delete if RPC missing or network issue
      }
    }
  }

  // Local persistence + immediate UI deletion fallback
  addLocalDeletedId(collectionId);
  const storageUid = isRegistered && userId ? userId : null;
  const local = readLocalState(storageUid);
  const target = (local.collection || []).find((c) => c.id === collectionId);
  const resolvedCard = target?.card || POKEPACK_CARD_MAP.get(target?.card_id) || card;
  const coinsAwarded = computeCardSalvageValue(resolvedCard);

  const nextCollection = (local.collection || []).filter((c) => c.id !== collectionId);
  const nextListings = (local.listings || []).filter((l) => l.collection_id !== collectionId);
  const nextFeatured =
    local.binder?.featured_collection_id === collectionId
      ? nextCollection[0]?.id || null
      : local.binder?.featured_collection_id || null;

  const nextWallet = {
    ...local.wallet,
    pokecoins: Number(local.wallet?.pokecoins || 0) + coinsAwarded,
  };

  writeLocalState(
    {
      ...local,
      wallet: nextWallet,
      collection: nextCollection,
      listings: nextListings,
      binder: {
        ...local.binder,
        featured_collection_id: nextFeatured,
      },
    },
    storageUid
  );

  return {
    source: 'local',
    deleted: true,
    collectionId,
    coinsAwarded,
    newBalance: nextWallet.pokecoins,
  };
}
