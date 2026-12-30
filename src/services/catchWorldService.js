/**
 * PokéCatch 2.0 — data/service layer.
 * Server-authoritative when the Supabase migration (049/050) is deployed and the trainer is signed in;
 * transparently falls back to the deterministic local engine otherwise (offline / guest / unmigrated DB).
 */
import { FALLBACK_GRID_POKEMON, normalizeGridPokemon } from '../pokegrid/pokegridEngine.js';
import { LEGACY_SPAWN_POOL } from '../catch/arRadarSpawner.js';
import { createEncounterIndex, generateEncounters, rarityMetaForUi, artworkFor } from '../catch/world/habitatEngine.js';
import { explorationLevelFromDiscovered, RARITY_META, DESTINATION_MAP } from '../catch/world/worldConfig.js';
import { getWorldState } from '../catch/world/worldClock.js';
import { fetchPokeGridCatalog } from './pokegridService.js';
import { fetchFullPokePacksCatalogue } from './pokepacksService.js';
import { isSupabaseConfigured, supabase } from './supabaseClient.js';

const CATALOG_CACHE_KEY = 'pda_catch_catalog_v1';
const CATALOG_TTL_MS = 7 * 24 * 3600 * 1000;
const LEGACY_LEGENDARY_IDS = new Set([150, 249, 384, 245, 144, 145]);

let catalogMemory = null; // { items, source }
let catalogPromise = null;
let indexMemory = null; // { index, items }
let clockOffsetMs = 0;
let remoteDisabled = false;

/* ------------------------------ catalogue ------------------------------ */
function compact(p) {
  const sid = Number(p.species_id || p.id);
  return {
    id: Number(p.id || sid),
    species_id: sid,
    name: p.name || `pokemon-${sid}`,
    display_name: p.display_name || p.name || `Pokémon #${sid}`,
    primary_type: String(p.primary_type || 'normal').toLowerCase(),
    secondary_type: p.secondary_type ? String(p.secondary_type).toLowerCase() : null,
    is_legendary: Boolean(p.is_legendary),
    is_mythical: Boolean(p.is_mythical),
    form_classification: p.form_classification || 'default',
    base_stat_total: Number(p.base_stat_total || 420),
    official_artwork_url: p.official_artwork_url || p.artwork_url || null,
  };
}

/** Legacy hand-picked AR pool (the original ~50 Pokémon) expressed as catalogue rows. */
export function getLegacyCatalogRows() {
  const rows = [];
  for (const list of Object.values(LEGACY_SPAWN_POOL)) {
    for (const s of list) {
      rows.push({
        id: s.id,
        species_id: s.id,
        name: s.name,
        display_name: s.display_name,
        primary_type: s.primary_type,
        secondary_type: s.secondary_type,
        is_legendary: LEGACY_LEGENDARY_IDS.has(s.id),
        is_mythical: false,
        form_classification: 'standard',
        base_stat_total: s.bst,
        official_artwork_url: null,
      });
    }
  }
  return rows;
}

function mergeUnique(...lists) {
  const byId = new Map();
  for (const list of lists) for (const p of list) if (p && !byId.has(p.id)) byId.set(p.id, p);
  return Array.from(byId.values());
}

const OFFLINE_GEN_SEEDS = [
  // Extra offline fallback seeds ensuring Gen 5–9 always have >= 6 distinct species even offline
  { id: 495, name: 'snivy', display_name: 'Snivy', primary_type: 'grass', base_stat_total: 308 },
  { id: 498, name: 'tepig', display_name: 'Tepig', primary_type: 'fire', base_stat_total: 308 },
  { id: 501, name: 'oshawott', display_name: 'Oshawott', primary_type: 'water', base_stat_total: 308 },
  { id: 571, name: 'zoroark', display_name: 'Zoroark', primary_type: 'dark', base_stat_total: 510 },
  { id: 650, name: 'chespin', display_name: 'Chespin', primary_type: 'grass', base_stat_total: 313 },
  { id: 653, name: 'fennekin', display_name: 'Fennekin', primary_type: 'fire', base_stat_total: 307 },
  { id: 656, name: 'froakie', display_name: 'Froakie', primary_type: 'water', base_stat_total: 314 },
  { id: 700, name: 'sylveon', display_name: 'Sylveon', primary_type: 'fairy', base_stat_total: 525 },
  { id: 722, name: 'rowlet', display_name: 'Rowlet', primary_type: 'grass', secondary_type: 'flying', base_stat_total: 320 },
  { id: 725, name: 'litten', display_name: 'Litten', primary_type: 'fire', base_stat_total: 320 },
  { id: 728, name: 'popplio', display_name: 'Popplio', primary_type: 'water', base_stat_total: 320 },
  { id: 778, name: 'mimikyu', display_name: 'Mimikyu', primary_type: 'ghost', secondary_type: 'fairy', base_stat_total: 476 },
  { id: 791, name: 'solgaleo', display_name: 'Solgaleo', primary_type: 'psychic', secondary_type: 'steel', is_legendary: true, base_stat_total: 680 },
  { id: 810, name: 'grookey', display_name: 'Grookey', primary_type: 'grass', base_stat_total: 310 },
  { id: 813, name: 'scorbunny', display_name: 'Scorbunny', primary_type: 'fire', base_stat_total: 310 },
  { id: 816, name: 'sobble', display_name: 'Sobble', primary_type: 'water', base_stat_total: 310 },
  { id: 823, name: 'corviknight', display_name: 'Corviknight', primary_type: 'flying', secondary_type: 'steel', base_stat_total: 495 },
  { id: 887, name: 'dragapult', display_name: 'Dragapult', primary_type: 'dragon', secondary_type: 'ghost', base_stat_total: 600 },
  { id: 888, name: 'zacian', display_name: 'Zacian', primary_type: 'fairy', is_legendary: true, base_stat_total: 660 },
  { id: 906, name: 'sprigatito', display_name: 'Sprigatito', primary_type: 'grass', base_stat_total: 310 },
  { id: 909, name: 'fuecoco', display_name: 'Fuecoco', primary_type: 'fire', base_stat_total: 310 },
  { id: 912, name: 'quaxly', display_name: 'Quaxly', primary_type: 'water', base_stat_total: 310 },
  { id: 937, name: 'ceruledge', display_name: 'Ceruledge', primary_type: 'fire', secondary_type: 'ghost', base_stat_total: 525 },
  { id: 959, name: 'tinkaton', display_name: 'Tinkaton', primary_type: 'fairy', secondary_type: 'steel', base_stat_total: 506 },
  { id: 1007, name: 'koraidon', display_name: 'Koraidon', primary_type: 'fighting', secondary_type: 'dragon', is_legendary: true, base_stat_total: 670 },
];

export function getFallbackCatalog() {
  return mergeUnique(
    FALLBACK_GRID_POKEMON.map(normalizeGridPokemon).filter(Boolean).map(compact),
    getLegacyCatalogRows(),
    OFFLINE_GEN_SEEDS.map(compact)
  );
}

function readCatalogCache() {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(CATALOG_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.items?.length || Date.now() - Number(parsed.ts || 0) > CATALOG_TTL_MS) return null;
    return parsed.items;
  } catch {
    return null;
  }
}

function writeCatalogCache(items) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CATALOG_CACHE_KEY, JSON.stringify({ ts: Date.now(), items }));
  } catch {
    /* quota — ignore */
  }
}

/** Loads (and caches) the FULL #0001–#1025 Pokémon dataset across all 9 generations. */
export async function loadCatchCatalog() {
  if (catalogMemory && catalogMemory.items.length >= 900) return catalogMemory;
  if (catalogPromise) return catalogPromise;
  catalogPromise = (async () => {
    let baseItems = [];
    let source = 'fallback';
    try {
      const res = await fetchPokeGridCatalog();
      if (res?.source === 'supabase' && res.items?.length) {
        baseItems = mergeUnique(res.items.map(compact), getLegacyCatalogRows());
        source = 'supabase';
      }
    } catch {
      /* fall through to full catalogue / cache */
    }
    if (baseItems.length < 950) {
      try {
        const full1025 = await fetchFullPokePacksCatalogue();
        if (Array.isArray(full1025) && full1025.length > 0) {
          baseItems = mergeUnique(baseItems, full1025.map(compact), getLegacyCatalogRows());
          if (source === 'fallback') source = 'pokeapi';
        }
      } catch {
        /* fall through */
      }
    }
    if (baseItems.length > 0) {
      writeCatalogCache(baseItems);
      catalogMemory = { items: baseItems, source };
      indexMemory = null; // Force encounter index rebuild with full 1,025 species!
      return catalogMemory;
    }
    const cached = readCatalogCache();
    if (cached) {
      catalogMemory = { items: mergeUnique(cached, getLegacyCatalogRows()), source: 'cache' };
      indexMemory = null;
      return catalogMemory;
    }
    catalogMemory = { items: getFallbackCatalog(), source: 'fallback' };
    indexMemory = null;
    return catalogMemory;
  })().finally(() => {
    catalogPromise = null;
  });
  return catalogPromise;
}

export function getCatalogSync() {
  return catalogMemory || { items: getFallbackCatalog(), source: 'fallback' };
}

export function getEncounterIndex() {
  const cat = getCatalogSync();
  if (!indexMemory || indexMemory.items !== cat.items) {
    indexMemory = { index: createEncounterIndex(cat.items), items: cat.items };
  }
  return indexMemory.index;
}

/* ------------------------------ clock ------------------------------ */
export function worldNow() {
  return Date.now() + clockOffsetMs;
}

export function setClockOffsetForTests(ms) {
  clockOffsetMs = ms;
}

export function resetCatchServiceForTests() {
  catalogMemory = null;
  catalogPromise = null;
  indexMemory = null;
  clockOffsetMs = 0;
  remoteDisabled = false;
}

export function getWorld(destinationId) {
  return getWorldState(destinationId, worldNow());
}

function isMissingFunctionError(err) {
  const msg = String(err?.message || err || '').toLowerCase();
  const code = String(err?.code || '');
  return (
    code === 'PGRST202' || code === '42883' || code === '42P01' ||
    msg.includes('could not find the function') || msg.includes('does not exist') || msg.includes('schema cache')
  );
}

export function canUseRemote(userId) {
  return Boolean(userId) && !remoteDisabled && isSupabaseConfigured() && Boolean(supabase);
}

async function rpc(name, args) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) {
    if (isMissingFunctionError(error)) remoteDisabled = true;
    throw error;
  }
  return data;
}

/** Aligns every client with the server clock (consistent shared world). */
export async function syncServerClock() {
  if (!isSupabaseConfigured() || !supabase || remoteDisabled) return clockOffsetMs;
  try {
    const t0 = Date.now();
    const data = await rpc('catch_world_clock', {});
    const t1 = Date.now();
    const serverMs = new Date(data).getTime();
    if (Number.isFinite(serverMs)) clockOffsetMs = Math.round(serverMs - (t0 + t1) / 2);
  } catch {
    /* keep local clock */
  }
  return clockOffsetMs;
}

/* ------------------------------ encounters ------------------------------ */
function hydrateServerEncounter(row, world, destinationId) {
  const meta = RARITY_META[row.rarity] || RARITY_META.common;
  const base = row.display_name;
  const dest = DESTINATION_MAP.get(destinationId);
  const stub = { id: row.pokemon_id, official_artwork_url: row.artwork_url };
  return {
    encounterUid: `srv-${row.server_encounter_id}`,
    server_encounter_id: row.server_encounter_id,
    server_verified: true,
    pokemon_id: Number(row.pokemon_id),
    species_id: Number(row.species_id || row.pokemon_id),
    name: row.name,
    display_name: row.is_shiny ? `Shiny ${base}` : base,
    base_display_name: base,
    primary_type: row.primary_type,
    secondary_type: row.secondary_type || null,
    rarity: row.rarity,
    rarityMeta: rarityMetaForUi(row.rarity),
    isShiny: Boolean(row.is_shiny),
    baseRate: meta.baseCatchRate,
    bst: Number(row.bst),
    cp: Number(row.cp),
    level: Number(row.level),
    status: meta.rank >= 4 ? 'Aggressive' : 'Curious',
    gender: row.gender || 'Male',
    weight_kg: 10,
    height_m: 1,
    destinationId,
    biomeId: destinationId,
    biomeName: dest?.name || destinationId,
    caught_biome: dest?.name || destinationId,
    conditions: { season: world.season, weather: world.weather, timeSlot: world.time_slot || world.timeSlot },
    isRare: meta.isRare,
    isSpecial: row.rarity === 'legendary' || row.rarity === 'mythical',
    specialRuleId: row.special_rule_id || null,
    specialLabel: null,
    artwork_url: artworkFor(stub, Boolean(row.is_shiny)),
    fallback_artwork_url: artworkFor(stub, false),
    spawnedAt: Date.now(),
    expiresAt: row.expires_at ? new Date(row.expires_at).getTime() : null,
  };
}

/**
 * Issues a batch of encounters for a destination.
 * @returns {Promise<{encounters:any[], source:'server'|'local', explorationLevel:number, visit:{xp:number,coins:number,newToday:boolean}|null, world:any}>}
 */
export async function issueEncounters({
  destinationId,
  count = 5,
  userId = null,
  explorationState = null,
  caughtSpeciesIds = null,
  rng = Math.random,
}) {
  const dest = DESTINATION_MAP.get(destinationId);
  const isGenDest = Boolean(dest && dest.minDex != null && dest.maxDex != null);

  // For Gen 1–9 destinations, guarantee full #0001–#1025 catalog hydration + strict Dex range & uncaught prioritization
  if (!isGenDest && canUseRemote(userId)) {
    try {
      const data = await rpc('catch_issue_encounters', { p_destination: destinationId, p_count: count });
      const world = data.world || {};
      return {
        encounters: (data.encounters || []).map((r) => hydrateServerEncounter(r, world, destinationId)),
        source: 'server',
        explorationLevel: Number(data.exploration_level || 1),
        visit: data.visit ? { xp: Number(data.visit.xp || 0), coins: Number(data.visit.coins || 0), newToday: Boolean(data.visit.new_today) } : null,
        world,
      };
    } catch (err) {
      if (!isMissingFunctionError(err)) throw err;
    }
  }
  if (isGenDest) {
    await loadCatchCatalog().catch(() => {});
  }
  const nowMs = worldNow();
  const world = getWorldState(destinationId, nowMs);
  const discovered = Object.keys(explorationState?.discoveries || {}).length;
  const level = explorationLevelFromDiscovered(discovered);
  const cooldown = Number(explorationState?.legendaryCooldownUntil || 0) > nowMs;

  const caughtSet = new Set();
  if (caughtSpeciesIds instanceof Set) {
    caughtSpeciesIds.forEach((id) => caughtSet.add(Number(id)));
  } else if (Array.isArray(caughtSpeciesIds)) {
    caughtSpeciesIds.forEach((id) => caughtSet.add(Number(id)));
  }
  Object.values(explorationState?.discoveries || {}).forEach((rec) => {
    if (rec?.caught) {
      const sid = Number(rec.species_id || rec.pokemon_id || 0);
      if (sid > 0) caughtSet.add(sid);
    }
  });

  const encounters = generateEncounters(
    getEncounterIndex(),
    { destinationId, season: world.season, weather: world.weather, timeSlot: world.timeSlot },
    count,
    {
      rng,
      explorationLevel: level,
      legendaryCooldown: cooldown,
      caughtSpeciesIds: caughtSet,
    }
  );
  return { encounters, source: 'local', explorationLevel: level, visit: null, world };
}

/* ------------------------------ RPC wrappers ------------------------------ */
export async function rpcMarkSeen(serverEncounterId) {
  return rpc('catch_mark_seen', { p_encounter: serverEncounterId });
}

export async function rpcAttemptCatch({ serverEncounterId, ballId, berryId, throwTier }) {
  return rpc('catch_attempt', {
    p_encounter: serverEncounterId,
    p_ball: ballId,
    p_berry: berryId || null,
    p_throw: throwTier,
  });
}

export async function rpcMissionBoard() {
  return rpc('catch_mission_board', {});
}

export async function rpcClaimMission(key, periodStart) {
  return rpc('catch_claim_mission', { p_mission: key, p_period_start: periodStart });
}

export async function rpcSummary() {
  return rpc('catch_exploration_summary', {});
}

export async function rpcClaimMilestone(key) {
  return rpc('catch_claim_milestone', { p_key: key });
}

/** Hydrates the local-shaped exploration state from the server tables (RLS: own rows only). */
export async function fetchRemoteExplorationState(userId) {
  const [disc, visits, journal, profile] = await Promise.all([
    supabase.from('catch_discoveries').select('*').eq('user_id', userId).limit(3000),
    supabase.from('catch_destination_progress').select('*').eq('user_id', userId),
    supabase.from('catch_journal').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(300),
    supabase.from('catch_exploration_profile').select('*').eq('user_id', userId).maybeSingle(),
  ]);
  for (const r of [disc, visits, journal]) {
    if (r.error) {
      if (isMissingFunctionError(r.error)) remoteDisabled = true;
      throw r.error;
    }
  }
  const ms = (v) => (v ? new Date(v).getTime() : null);
  const discoveries = {};
  (disc.data || []).forEach((d) => {
    discoveries[d.pokemon_id] = { ...d, first_seen_at: ms(d.first_seen_at), first_caught_at: ms(d.first_caught_at) };
  });
  const visitMap = {};
  (visits.data || []).forEach((v) => {
    visitMap[v.destination_id] = { count: v.visit_count, first_at: ms(v.first_visit_at), last_at: ms(v.last_visit_at), lastDay: v.last_visit_day };
  });
  return {
    version: 1,
    discoveries,
    visits: visitMap,
    journal: (journal.data || []).map((j) => ({ ...j, created_at: ms(j.created_at) })),
    rareFound: Number(profile.data?.rare_found || 0),
    milestonesClaimed: {},
    missionClaims: {},
    legendaryCooldownUntil: ms(profile.data?.legendary_cooldown_until) || 0,
  };
}

/* ------------------------------ local persistence ------------------------------ */
const LOCAL_STATE_PREFIX = 'pda_catch_world_v1:';

export function readLocalExplorationState(userId, createEmpty) {
  if (typeof window === 'undefined') return createEmpty();
  try {
    const raw = window.localStorage.getItem(LOCAL_STATE_PREFIX + (userId || 'guest'));
    if (!raw) return createEmpty();
    const parsed = JSON.parse(raw);
    return parsed?.version === 1 ? { ...createEmpty(), ...parsed } : createEmpty();
  } catch {
    return createEmpty();
  }
}

export function writeLocalExplorationState(userId, state) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_STATE_PREFIX + (userId || 'guest'), JSON.stringify(state));
  } catch {
    /* quota — ignore */
  }
}
