import {
  applyTradeEvolutionIfEligible,
  buildRotatingGtsNpcListings,
  createTradeRoomCode,
  getTradeEligibility,
  inferWonderRarity,
  loadRecentWonderSpeciesIds,
  matchesGtsRequirements,
  recordRecentWonderSpeciesId,
  rollWonderTradePartnerPokemon,
} from '../exchange/pokeexchangeEngine.js';
import { fetchFullPokePacksCatalogue } from './pokepacksService.js';
import { isSupabaseConfigured, supabase } from './supabaseClient.js';

const LOCAL_GTS_KEY = 'pda_pokeexchange_local_gts_v1';
const LOCAL_CLAIMED_SEEDS_KEY = 'pda_pokeexchange_claimed_seeds_v1';
const LOCAL_HISTORY_KEY = 'pda_pokeexchange_history_v1';
const LOCAL_NOTIFICATIONS_KEY = 'pda_pokeexchange_notifications_v1';
const LOCAL_WONDER_IDS_KEY = 'pda_pokeexchange_wonder_tx_v1';
const COMPLETED_WONDER_TRADES = new Map();
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isUuid(value) {
  return UUID_RE.test(String(value || ''));
}

function readJson(key, fallback) {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota issues
  }
}

function makeUuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `exch-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
}

export function buildPokemonSnapshot(p) {
  if (!p) return null;
  return {
    id: p.id,
    pokemon_id: Number(p.pokemon_id || p.species_id || 25),
    species_id: Number(p.species_id || p.pokemon_id || 25),
    name: p.name || String(p.display_name || 'pokemon').toLowerCase(),
    display_name: p.display_name || p.name || 'Pokémon',
    nickname: p.nickname || null,
    primary_type: String(p.primary_type || 'normal').toLowerCase(),
    secondary_type: p.secondary_type ? String(p.secondary_type).toLowerCase() : null,
    cp: Number(p.cp || 400),
    level: Number(p.level || 15),
    is_shiny: Boolean(p.is_shiny || p.isShiny),
    is_fusion: Boolean(p.is_fusion),
    fusion_data: p.fusion_data || null,
    caught_biome: p.caught_biome || 'PokéExchange',
    ball_used: p.ball_used || 'Link Ball',
    artwork_url:
      p.artwork_url ||
      `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${p.species_id || p.pokemon_id || 25}.png`,
    weight_kg: Number(p.weight_kg || 20),
    height_m: Number(p.height_m || 1.0),
    gender: p.gender || 'Male',
    original_trainer: p.original_trainer || null,
    origin_key: p.origin_key || null,
    source: p.source || null,
    obtained_from: p.obtained_from || null,
  };
}

export function normalizeGtsListing(row) {
  if (!row) return null;
  const ownerId = row.seller_user_id || row.seller_id || null;
  return {
    ...row,
    seller_user_id: ownerId,
    seller_id: ownerId,
  };
}

export function normalizeDirectRoom(row, isLocal = false) {
  if (!row) return null;
  const hostUserId = row.host_user_id || row.host_id || null;
  const guestUserId = row.guest_user_id || row.guest_id || null;
  const hostPokemonId = row.host_pokemon_id ?? row.host_offer_caught_id ?? null;
  const guestPokemonId = row.guest_pokemon_id ?? row.guest_offer_caught_id ?? null;
  const hostSnapshot = row.host_pokemon_snapshot ?? row.host_offer_snapshot ?? null;
  const guestSnapshot = row.guest_pokemon_snapshot ?? row.guest_offer_snapshot ?? null;

  return {
    ...row,
    host_user_id: hostUserId,
    guest_user_id: guestUserId,
    host_id: hostUserId,
    guest_id: guestUserId,
    host_pokemon_id: hostPokemonId,
    guest_pokemon_id: guestPokemonId,
    host_offer_caught_id: hostPokemonId,
    guest_offer_caught_id: guestPokemonId,
    host_pokemon_snapshot: hostSnapshot,
    guest_pokemon_snapshot: guestSnapshot,
    host_offer_snapshot: hostSnapshot,
    guest_offer_snapshot: guestSnapshot,
    host_locked: Boolean(row.host_locked ?? row.host_confirmed),
    guest_locked: Boolean(row.guest_locked ?? row.guest_confirmed),
    is_local: Boolean(isLocal),
  };
}

/**
 * Ensures an owned caught_pokemon row exists in Supabase with a real UUID before
 * referencing it via foreign key in pokeexchange_gts_listings or pokeexchange_rooms.
 */
async function ensurePokemonSyncedInSupabase(pokemon, userId) {
  if (!pokemon || !userId || !isSupabaseConfigured() || !supabase) {
    return pokemon?.id || null;
  }

  if (isUuid(pokemon.id)) {
    const { data: existing } = await supabase
      .from('caught_pokemon')
      .select('id, user_id')
      .eq('id', pokemon.id)
      .eq('user_id', userId)
      .maybeSingle();

    if (existing?.id) {
      return existing.id;
    }
  }

  const candidateId = isUuid(pokemon.id) ? pokemon.id : makeUuid();
  const insertRow = {
    id: candidateId,
    user_id: userId,
    pokemon_id: Number(pokemon.pokemon_id || pokemon.species_id || 25),
    species_id: Number(pokemon.species_id || pokemon.pokemon_id || 25),
    name: pokemon.name || String(pokemon.display_name || 'pokemon').toLowerCase(),
    display_name: pokemon.display_name || pokemon.name || 'Pokémon',
    nickname: pokemon.nickname || null,
    primary_type: String(pokemon.primary_type || 'normal').toLowerCase(),
    secondary_type: pokemon.secondary_type ? String(pokemon.secondary_type).toLowerCase() : null,
    cp: Math.max(10, Number(pokemon.cp || 400)),
    level: Math.min(100, Math.max(1, Number(pokemon.level || 15))),
    is_favorite: Boolean(pokemon.is_favorite),
    trade_locked: Boolean(pokemon.trade_locked),
    is_shiny: Boolean(pokemon.is_shiny || pokemon.isShiny),
    tags: Array.isArray(pokemon.tags) ? pokemon.tags : [],
    notes: typeof pokemon.notes === 'string' ? pokemon.notes : '',
    original_trainer: pokemon.original_trainer || null,
    in_squad: Boolean(pokemon.in_squad),
    squad_slot: pokemon.in_squad ? Number(pokemon.squad_slot || 1) : null,
    is_fusion: Boolean(pokemon.is_fusion),
    fusion_data: pokemon.fusion_data || null,
    caught_biome: pokemon.caught_biome || 'Viridian Meadow',
    ball_used: pokemon.ball_used || 'Poké Ball',
    artwork_url:
      pokemon.artwork_url ||
      `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${pokemon.species_id || pokemon.pokemon_id || 25}.png`,
    weight_kg: Number(pokemon.weight_kg || 6.0),
    height_m: Number(pokemon.height_m || 0.4),
    gender: pokemon.gender || 'Male',
  };

  const { data: inserted, error: insertErr } = await supabase
    .from('caught_pokemon')
    .insert(insertRow)
    .select('id')
    .single();

  if (insertErr || !inserted?.id) {
    throw new Error(
      insertErr?.message ||
        'Could not verify ownership of this Pokémon in Supabase before listing.'
    );
  }

  return inserted.id;
}

export function normalizeTradeReceipt(row) {
  if (!row) return null;
  const sent = row.sent_pokemon || row.sentPokemon || null;
  const received = row.received_pokemon || row.receivedPokemon || null;
  return {
    id: row.id,
    transactionId: row.transaction_id || row.transactionId || row.id,
    sourceTradeRef: row.source_trade_ref || row.sourceTradeRef || null,
    mode: row.trade_mode || row.mode || 'gts',
    trainerName: row.trainer_name || row.trainerName || 'Trainer',
    partnerUserId: row.partner_user_id || row.partnerUserId || null,
    partnerName: row.partner_name || row.partnerName || 'Global Trainer',
    sentPokemonId: row.sent_pokemon_id || row.sentPokemonId || sent?.id || null,
    receivedPokemonId: row.received_pokemon_id || row.receivedPokemonId || received?.id || null,
    sentPokemon: sent,
    receivedPokemon: received,
    evolvedFrom: row.evolved_from || row.evolvedFrom || (row.evolved_into ? sent?.display_name : null),
    evolvedTo: row.evolved_into || row.evolvedTo || null,
    status: row.status || 'completed',
    created_at: row.created_at || new Date().toISOString(),
  };
}

export function normalizeTradeNotification(row) {
  if (!row) return null;
  const sent = row.sent_pokemon || row.sentPokemon || null;
  const received = row.received_pokemon || row.receivedPokemon || null;
  return {
    id: row.id,
    receiptId: row.receipt_id || row.receiptId || row.transaction_id || row.id,
    transactionId: row.transaction_id || row.transactionId || row.id,
    sourceTradeRef: row.source_trade_ref || row.sourceTradeRef || row.id,
    type: row.notification_type || row.type || 'trade_completed',
    mode: row.trade_mode || row.mode || 'gts',
    trainerName: row.trainer_name || row.trainerName || 'Trainer',
    partnerUserId: row.partner_user_id || row.partnerUserId || null,
    partnerName: row.partner_name || row.partnerName || 'Global Trainer',
    sentPokemonId: row.sent_pokemon_id || row.sentPokemonId || sent?.id || null,
    receivedPokemonId: row.received_pokemon_id || row.receivedPokemonId || received?.id || null,
    sentPokemon: sent,
    receivedPokemon: received,
    evolvedFrom: row.evolved_from || row.evolvedFrom || null,
    evolvedTo: row.evolved_into || row.evolvedTo || null,
    isRead: Boolean(row.is_read ?? row.isRead),
    readAt: row.read_at || row.readAt || null,
    created_at: row.created_at || new Date().toISOString(),
  };
}

export function deduplicateNotifications(list = []) {
  const seenIds = new Set();
  const seenRefs = new Set();
  const result = [];
  for (const raw of list) {
    const item = normalizeTradeNotification(raw);
    if (!item || !item.id) continue;
    if (seenIds.has(item.id)) continue;
    if (item.sourceTradeRef && seenRefs.has(item.sourceTradeRef)) continue;
    seenIds.add(item.id);
    if (item.sourceTradeRef) seenRefs.add(item.sourceTradeRef);
    result.push(item);
  }
  return result.sort(
    (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
  );
}

export function appendLocalTradeHistory(entry) {
  const normalized = normalizeTradeReceipt(entry);
  const existing = (readJson(LOCAL_HISTORY_KEY, []) || []).map(normalizeTradeReceipt).filter(Boolean);
  const deduped = existing.filter(
    (e) =>
      e.id !== normalized.id &&
      (!normalized.sourceTradeRef || e.sourceTradeRef !== normalized.sourceTradeRef)
  );
  const next = [normalized, ...deduped].slice(0, 80);
  writeJson(LOCAL_HISTORY_KEY, next);
  return next;
}

export function appendLocalTradeNotification(entry) {
  const normalized = normalizeTradeNotification(entry);
  const existing = readJson(LOCAL_NOTIFICATIONS_KEY, []);
  const next = deduplicateNotifications([normalized, ...(Array.isArray(existing) ? existing : [])]).slice(
    0,
    80
  );
  writeJson(LOCAL_NOTIFICATIONS_KEY, next);
  return normalized;
}

export async function loadTradeHistory({ userId, isRegistered } = {}) {
  const local = (readJson(LOCAL_HISTORY_KEY, []) || []).map(normalizeTradeReceipt).filter(Boolean);
  if (!isRegistered || !userId || !isSupabaseConfigured() || !supabase) {
    return local;
  }
  try {
    const { data, error } = await supabase
      .from('pokeexchange_history')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(80);

    if (error || !Array.isArray(data)) {
      return local;
    }

    const mapped = data.map(normalizeTradeReceipt).filter(Boolean);
    const mergedIds = new Set(mapped.map((m) => m.id));
    const mergedRefs = new Set(mapped.map((m) => m.sourceTradeRef).filter(Boolean));
    const localOnly = local.filter(
      (item) => !mergedIds.has(item.id) && (!item.sourceTradeRef || !mergedRefs.has(item.sourceTradeRef))
    );
    return [...mapped, ...localOnly].sort(
      (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
    );
  } catch {
    return local;
  }
}

export async function fetchTradeReceiptById({ receiptId, userId, isRegistered } = {}) {
  if (!receiptId) return null;
  if (isRegistered && userId && isSupabaseConfigured() && supabase && isUuid(receiptId)) {
    try {
      const { data, error } = await supabase
        .from('pokeexchange_history')
        .select('*')
        .eq('user_id', userId)
        .or(`id.eq.${receiptId},transaction_id.eq.${receiptId}`)
        .limit(1)
        .maybeSingle();

      if (!error && data) {
        return normalizeTradeReceipt(data);
      }
    } catch {
      // Fall back to local cache
    }
  }

  const local = (readJson(LOCAL_HISTORY_KEY, []) || []).map(normalizeTradeReceipt).filter(Boolean);
  return (
    local.find((item) => item.id === receiptId || item.transactionId === receiptId) || null
  );
}

export async function loadTradeNotifications({ userId, isRegistered } = {}) {
  const local = deduplicateNotifications(readJson(LOCAL_NOTIFICATIONS_KEY, []) || []);
  if (!isRegistered || !userId || !isSupabaseConfigured() || !supabase) {
    return local;
  }
  try {
    const { data, error } = await supabase
      .from('pokeexchange_notifications')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(60);

    if (error || !Array.isArray(data)) {
      return local;
    }

    const remote = data.map(normalizeTradeNotification).filter(Boolean);
    return deduplicateNotifications([...remote, ...local]);
  } catch {
    return local;
  }
}

export async function markTradeNotificationRead({ notificationId, userId, isRegistered } = {}) {
  if (!notificationId) return;
  const nowIso = new Date().toISOString();
  const local = readJson(LOCAL_NOTIFICATIONS_KEY, []);
  if (Array.isArray(local)) {
    writeJson(
      LOCAL_NOTIFICATIONS_KEY,
      local.map((n) =>
        n.id === notificationId ? { ...n, isRead: true, is_read: true, readAt: nowIso, read_at: nowIso } : n
      )
    );
  }

  if (isRegistered && userId && isSupabaseConfigured() && supabase && isUuid(notificationId)) {
    try {
      await supabase
        .from('pokeexchange_notifications')
        .update({ is_read: true, read_at: nowIso })
        .eq('id', notificationId)
        .eq('user_id', userId);
    } catch {
      // Local state already updated
    }
  }
}

export async function markAllTradeNotificationsRead({ userId, isRegistered } = {}) {
  const nowIso = new Date().toISOString();
  const local = readJson(LOCAL_NOTIFICATIONS_KEY, []);
  if (Array.isArray(local)) {
    writeJson(
      LOCAL_NOTIFICATIONS_KEY,
      local.map((n) => ({ ...n, isRead: true, is_read: true, readAt: nowIso, read_at: nowIso }))
    );
  }

  if (isRegistered && userId && isSupabaseConfigured() && supabase) {
    try {
      await supabase
        .from('pokeexchange_notifications')
        .update({ is_read: true, read_at: nowIso })
        .eq('user_id', userId)
        .eq('is_read', false);
    } catch {
      // Local state already updated
    }
  }
}

export function subscribeTradeNotifications(userId, onNewNotification) {
  if (!userId || !isSupabaseConfigured() || !supabase) return () => {};
  const channel = supabase
    .channel(`pokeexchange-notifications-${userId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'pokeexchange_notifications',
        filter: `user_id=eq.${userId}`,
      },
      (payload) => {
        if (payload?.new) {
          onNewNotification?.(normalizeTradeNotification(payload.new));
        }
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

async function persistHistoryRecord({
  mode,
  userId,
  trainerName = 'Trainer',
  partnerName,
  sentPokemon,
  receivedPokemon,
  evolvedFrom = null,
  evolvedTo = null,
  isRegistered = false,
  receiptId = null,
  transactionId = null,
  sourceTradeRef = null,
  emitClientNotification = false,
}) {
  const txId = transactionId || makeUuid();
  const id = receiptId || makeUuid();
  const ref = sourceTradeRef || `${mode}:${txId}`;
  const sentSnap = buildPokemonSnapshot(sentPokemon);
  const recvSnap = buildPokemonSnapshot(receivedPokemon);

  const historyEntry = normalizeTradeReceipt({
    id,
    transaction_id: txId,
    source_trade_ref: ref,
    trade_mode: mode,
    trainer_name: trainerName || 'Trainer',
    partner_name: partnerName || 'Global Trainer',
    sent_pokemon_id: sentPokemon?.id || sentSnap?.id || null,
    received_pokemon_id: receivedPokemon?.id || recvSnap?.id || null,
    sent_pokemon: sentSnap,
    received_pokemon: recvSnap,
    evolved_from: evolvedFrom,
    evolved_into: evolvedTo,
    status: 'completed',
    created_at: new Date().toISOString(),
  });

  appendLocalTradeHistory(historyEntry);

  let resolvedReceiptId = historyEntry.id;

  if (isRegistered && userId && isSupabaseConfigured() && supabase) {
    try {
      const { data } = await supabase
        .from('pokeexchange_history')
        .insert({
          id: isUuid(historyEntry.id) ? historyEntry.id : makeUuid(),
          user_id: userId,
          transaction_id: txId,
          source_trade_ref: ref,
          trainer_name: trainerName || 'Trainer',
          partner_name: partnerName || 'Global Trainer',
          trade_mode: mode,
          sent_pokemon_id: isUuid(historyEntry.sentPokemonId) ? historyEntry.sentPokemonId : null,
          received_pokemon_id: isUuid(historyEntry.receivedPokemonId) ? historyEntry.receivedPokemonId : null,
          sent_pokemon: sentSnap,
          received_pokemon: recvSnap,
          evolved_from: evolvedFrom,
          evolved_into: evolvedTo,
          status: 'completed',
        })
        .select('id')
        .maybeSingle();
      if (data?.id) {
        resolvedReceiptId = data.id;
        historyEntry.id = data.id;
      }
    } catch {
      // Local ledger already persisted
    }
  }

  let notification = null;
  if (emitClientNotification) {
    notification = appendLocalTradeNotification({
      id: makeUuid(),
      receipt_id: resolvedReceiptId,
      transaction_id: txId,
      source_trade_ref: ref,
      notification_type: 'trade_completed',
      trade_mode: mode,
      trainer_name: trainerName || 'Trainer',
      partner_name: partnerName || 'Global Trainer',
      sent_pokemon_id: historyEntry.sentPokemonId,
      received_pokemon_id: historyEntry.receivedPokemonId,
      sent_pokemon: sentSnap,
      received_pokemon: recvSnap,
      evolved_from: evolvedFrom,
      evolved_into: evolvedTo,
      is_read: false,
      created_at: historyEntry.created_at,
    });

    if (mode === 'wonder' && isRegistered && userId && isSupabaseConfigured() && supabase) {
      try {
        await supabase.from('pokeexchange_notifications').insert({
          user_id: userId,
          receipt_id: isUuid(resolvedReceiptId) ? resolvedReceiptId : null,
          transaction_id: txId,
          source_trade_ref: ref,
          notification_type: 'trade_completed',
          trade_mode: 'wonder',
          trainer_name: trainerName || 'Trainer',
          partner_name: partnerName || 'Global Trainer',
          sent_pokemon_id: isUuid(historyEntry.sentPokemonId) ? historyEntry.sentPokemonId : null,
          received_pokemon_id: isUuid(historyEntry.receivedPokemonId) ? historyEntry.receivedPokemonId : null,
          sent_pokemon: sentSnap,
          received_pokemon: recvSnap,
          evolved_from: evolvedFrom,
          evolved_into: evolvedTo,
        });
      } catch {
        // Local notification already saved
      }
    }
  }

  return { historyEntry, notification };
}

// ============================================================
// GLOBAL TRADE STATION (GTS) — SHARED CROSS-ACCOUNT MARKETPLACE
// ============================================================

export async function fetchGtsListings({ isRegistered = false, rotationNonce = 0 } = {}) {
  const claimedSeeds = new Set(readJson(LOCAL_CLAIMED_SEEDS_KEY, []));
  let fullCatalog = [];
  try {
    fullCatalog = await fetchFullPokePacksCatalogue();
  } catch {
    fullCatalog = [];
  }
  const windowSlot = Math.floor(Date.now() / (30 * 60 * 1000)) + Number(rotationNonce || 0);
  const activeSeeds = buildRotatingGtsNpcListings({
    catalog: fullCatalog,
    count: 12,
    windowSlot,
    claimedIds: claimedSeeds,
  }).map(normalizeGtsListing);

  if (isSupabaseConfigured() && supabase) {
    try {
      // Shared public marketplace query: returns ALL active open listings across ALL accounts.
      // NEVER filter by seller_user_id here.
      const { data, error } = await supabase
        .from('pokeexchange_gts_listings')
        .select('*')
        .eq('status', 'open')
        .order('created_at', { ascending: false })
        .limit(100);

      if (!error && Array.isArray(data)) {
        const remoteListings = data.map(normalizeGtsListing);
        if (isRegistered) {
          // For authenticated Supabase sessions, show authoritative shared DB listings + community seeds
          // so stale local-only drafts never masquerade as global listings.
          return [...remoteListings, ...activeSeeds];
        }
        const localListings = (readJson(LOCAL_GTS_KEY, []) || [])
          .filter((l) => l.status === 'open')
          .map(normalizeGtsListing);
        const remoteIds = new Set(remoteListings.map((r) => r.id));
        const mergedLocal = localListings.filter((l) => !remoteIds.has(l.id));
        return [...remoteListings, ...mergedLocal, ...activeSeeds];
      }
    } catch {
      // Fall through to local/seed fallback only when Supabase is unreachable
    }
  }

  const localListings = (readJson(LOCAL_GTS_KEY, []) || [])
    .filter((l) => l.status === 'open')
    .map(normalizeGtsListing);
  return [...localListings, ...activeSeeds];
}

export function subscribeGtsListings(onChange) {
  if (!isSupabaseConfigured() || !supabase) return () => {};
  const channel = supabase
    .channel('pokeexchange-gts-global')
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'pokeexchange_gts_listings',
      },
      (payload) => {
        onChange?.(payload);
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

export async function createGtsListing({
  offeredPokemon,
  wantedSpeciesId = null,
  wantedSpeciesName = null,
  wantedType = null,
  wantedMinCp = 0,
  note = '',
  userId = null,
  sellerName = 'Trainer',
  isRegistered = false,
}) {
  const elig = getTradeEligibility(offeredPokemon);
  if (!elig.eligible) {
    throw new Error(elig.reason);
  }

  const snapshot = buildPokemonSnapshot(offeredPokemon);

  if (isRegistered && userId && isSupabaseConfigured() && supabase) {
    const syncedCaughtId = await ensurePokemonSyncedInSupabase(offeredPokemon, userId);
    const dbPayload = {
      seller_user_id: userId,
      seller_display_name: sellerName || 'Trainer',
      offered_caught_id: syncedCaughtId,
      offered_snapshot: { ...snapshot, id: syncedCaughtId },
      wanted_species_id: wantedSpeciesId ? Number(wantedSpeciesId) : null,
      wanted_species_name: wantedSpeciesName ? String(wantedSpeciesName).trim() : null,
      wanted_type: wantedType && wantedType !== 'any' ? String(wantedType).toLowerCase() : null,
      wanted_min_cp: Math.max(0, Number(wantedMinCp || 0)),
      note: String(note || '').trim().slice(0, 140),
      status: 'open',
    };

    const { data, error } = await supabase
      .from('pokeexchange_gts_listings')
      .insert(dbPayload)
      .select()
      .single();

    if (error || !data) {
      throw new Error(
        error?.message ||
          'Failed to publish GTS listing to the shared database. Please ensure migration 040/043 is applied.'
      );
    }

    return normalizeGtsListing(data);
  }

  // Guest / offline local-only mode
  const localEntry = normalizeGtsListing({
    id: makeUuid(),
    seller_user_id: userId || 'local-trainer',
    seller_display_name: sellerName || 'Trainer',
    offered_caught_id: offeredPokemon.id,
    offered_snapshot: snapshot,
    wanted_species_id: wantedSpeciesId ? Number(wantedSpeciesId) : null,
    wanted_species_name: wantedSpeciesName ? String(wantedSpeciesName).trim() : null,
    wanted_type: wantedType && wantedType !== 'any' ? String(wantedType).toLowerCase() : null,
    wanted_min_cp: Math.max(0, Number(wantedMinCp || 0)),
    note: String(note || '').trim().slice(0, 140),
    status: 'open',
    is_local_only: true,
    created_at: new Date().toISOString(),
  });
  const existing = readJson(LOCAL_GTS_KEY, []);
  writeJson(LOCAL_GTS_KEY, [localEntry, ...(Array.isArray(existing) ? existing : [])]);
  return localEntry;
}

export async function cancelGtsListing({ listingId, userId, isRegistered } = {}) {
  const existing = readJson(LOCAL_GTS_KEY, []);
  const nextLocal = (Array.isArray(existing) ? existing : []).filter((l) => l.id !== listingId);
  writeJson(LOCAL_GTS_KEY, nextLocal);

  if (isRegistered && userId && isSupabaseConfigured() && supabase && isUuid(listingId)) {
    const { data, error } = await supabase
      .from('pokeexchange_gts_listings')
      .update({ status: 'cancelled' })
      .eq('id', listingId)
      .eq('seller_user_id', userId)
      .select('id, status');

    if (error) {
      throw new Error(error.message || 'Could not cancel this GTS listing.');
    }
    if (!Array.isArray(data) || data.length === 0) {
      throw new Error('Only the listing owner can cancel this active listing.');
    }
  }
}

export async function executeGtsTrade({
  listing,
  myOfferedPokemon,
  buyerName = 'Trainer',
  userId = null,
  isRegistered = false,
}) {
  if (!listing) throw new Error('Listing not found.');
  const ownerId = listing.seller_user_id || listing.seller_id;
  if (userId && ownerId && ownerId === userId) {
    throw new Error('You cannot trade with your own GTS listing.');
  }
  if (!matchesGtsRequirements(listing, myOfferedPokemon)) {
    throw new Error('Selected Pokémon does not match this GTS listing requirements or is locked.');
  }

  let persistedViaRpc = false;
  let rpcReceiptId = null;
  let rpcTransactionId = null;
  if (
    !listing.is_community_bot &&
    !listing.is_local_only &&
    isRegistered &&
    userId &&
    isSupabaseConfigured() &&
    supabase
  ) {
    const syncedBuyerCaughtId = await ensurePokemonSyncedInSupabase(myOfferedPokemon, userId);
    const { data: rpcData, error } = await supabase.rpc('accept_pokeexchange_gts_listing', {
      p_listing_id: listing.id,
      p_buyer_caught_id: syncedBuyerCaughtId,
      p_buyer_name: buyerName || 'Trainer',
    });
    if (error) {
      throw new Error(error.message || 'Could not complete GTS trade on the server.');
    }
    persistedViaRpc = true;
    rpcReceiptId = rpcData?.receipt_id || null;
    rpcTransactionId = rpcData?.transaction_id || null;
  }

  if (listing.is_community_bot) {
    const claimed = readJson(LOCAL_CLAIMED_SEEDS_KEY, []);
    writeJson(LOCAL_CLAIMED_SEEDS_KEY, [...new Set([...claimed, listing.id])]);
  } else if (listing.is_local_only) {
    const existing = readJson(LOCAL_GTS_KEY, []);
    writeJson(
      LOCAL_GTS_KEY,
      (Array.isArray(existing) ? existing : []).filter((l) => l.id !== listing.id)
    );
  }

  const incomingBase = {
    ...listing.offered_snapshot,
    original_trainer: listing.seller_display_name || 'Global Trainer',
    caught_biome: 'PokéExchange GTS',
    ball_used: 'Link Ball',
    source: 'traded',
    obtained_from: `Trade with ${listing.seller_display_name || 'Global Trainer'}`,
    origin_key: `gts:${listing.id}`,
    in_squad: false,
    squad_slot: null,
    is_favorite: false,
    trade_locked: false,
  };

  const evoResult = applyTradeEvolutionIfEligible(incomingBase);

  // If persisted via Supabase RPC and it evolved on arrival, update the evolved species on the received row & receipt
  if (persistedViaRpc && evoResult.evolved && listing.offered_caught_id && supabase) {
    supabase
      .from('caught_pokemon')
      .update({
        pokemon_id: evoResult.pokemon.pokemon_id,
        species_id: evoResult.pokemon.species_id,
        name: evoResult.pokemon.name,
        display_name: evoResult.pokemon.display_name,
        primary_type: evoResult.pokemon.primary_type,
        secondary_type: evoResult.pokemon.secondary_type,
        cp: evoResult.pokemon.cp,
        level: evoResult.pokemon.level,
        artwork_url: evoResult.pokemon.artwork_url,
      })
      .eq('id', listing.offered_caught_id)
      .then(() => {})
      .catch(() => {});

    if (rpcReceiptId) {
      supabase
        .rpc('sync_trade_receipt_evolution', {
          p_receipt_id: rpcReceiptId,
          p_evolved_from: evoResult.fromName,
          p_evolved_into: evoResult.toName,
          p_evolved_snapshot: buildPokemonSnapshot(evoResult.pokemon),
        })
        .then(() => {})
        .catch(() => {});
    }
  }

  const { historyEntry, notification } = await persistHistoryRecord({
    mode: 'gts',
    userId,
    trainerName: buyerName,
    partnerName: listing.seller_display_name || 'Global Trainer',
    sentPokemon: myOfferedPokemon,
    receivedPokemon: evoResult.pokemon,
    evolvedFrom: evoResult.fromName,
    evolvedTo: evoResult.toName,
    isRegistered: !persistedViaRpc && isRegistered,
    receiptId: rpcReceiptId,
    transactionId: rpcTransactionId,
    sourceTradeRef: `gts:${listing.id}`,
    emitClientNotification: !persistedViaRpc,
  });

  return {
    receivedPokemon: evoResult.pokemon,
    evolved: evoResult.evolved,
    fromName: evoResult.fromName,
    toName: evoResult.toName,
    partnerName: listing.seller_display_name || 'Global Trainer',
    historyEntry,
    notification,
    receiptId: rpcReceiptId || historyEntry.id,
    transactionId: rpcTransactionId || historyEntry.transactionId,
    persistedViaRpc,
  };
}

// ============================================================
// WONDER TRADE (IDEMPOTENT ATOMIC SWAP)
// ============================================================

export async function executeWonderTrade({
  myOfferedPokemon,
  tradeId = null,
  userId = null,
  trainerName = 'Trainer',
  isRegistered = false,
}) {
  const elig = getTradeEligibility(myOfferedPokemon);
  if (!elig.eligible) {
    throw new Error(elig.reason);
  }

  const resolvedTradeId = String(tradeId || makeUuid());
  if (COMPLETED_WONDER_TRADES.has(resolvedTradeId)) {
    return COMPLETED_WONDER_TRADES.get(resolvedTradeId);
  }

  // Check local persisted idempotency ledger in case of rapid replay/re-entry
  const persistedIds = readJson(LOCAL_WONDER_IDS_KEY, {});
  if (persistedIds && typeof persistedIds === 'object' && persistedIds[resolvedTradeId]) {
    const cached = persistedIds[resolvedTradeId];
    COMPLETED_WONDER_TRADES.set(resolvedTradeId, cached);
    return cached;
  }

  let partnerName = '@GlobalWonder';
  let incomingRaw = null;
  let rarity = null;

  // Try matching a real trainer's queued Wonder Trade entry from Supabase if available
  if (isRegistered && userId && isSupabaseConfigured() && supabase) {
    try {
      const { data: match } = await supabase
        .from('pokeexchange_wonder_pool')
        .select('*')
        .eq('status', 'available')
        .neq('depositor_user_id', userId)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();

      if (match?.pokemon_snapshot) {
        partnerName = match.depositor_name || '@GlobalTrainer';
        incomingRaw = {
          ...match.pokemon_snapshot,
          original_trainer: partnerName,
          caught_biome: 'Wonder Trade',
          ball_used: 'Link Ball',
        };
        rarity = inferWonderRarity(incomingRaw);
        await supabase
          .from('pokeexchange_wonder_pool')
          .update({ status: 'claimed', claimed_by: userId })
          .eq('id', match.id)
          .eq('status', 'available');
      } else {
        await supabase.from('pokeexchange_wonder_pool').insert({
          depositor_user_id: userId,
          depositor_name: trainerName || 'Trainer',
          pokemon_snapshot: buildPokemonSnapshot(myOfferedPokemon),
          status: 'available',
        });
      }
    } catch {
      // Fallback to Wonder Pool generator
    }
  }

  if (!incomingRaw) {
    let fullCatalog = [];
    try {
      fullCatalog = await fetchFullPokePacksCatalogue();
    } catch {
      fullCatalog = [];
    }
    const recentIds = loadRecentWonderSpeciesIds();
    const rolled = rollWonderTradePartnerPokemon(
      myOfferedPokemon.species_id || myOfferedPokemon.pokemon_id,
      Math.random,
      { catalog: fullCatalog, recentIds }
    );
    partnerName = rolled.partnerName;
    incomingRaw = rolled.pokemon;
    rarity = rolled.rarity;
    recordRecentWonderSpeciesId(rolled.pokemon?.species_id || rolled.pokemon?.pokemon_id);
  }

  const evoResult = applyTradeEvolutionIfEligible({
    ...incomingRaw,
    rarity: rarity || inferWonderRarity(incomingRaw),
    origin_key: `wonder:${resolvedTradeId}`,
    obtained_from: `Wonder Trade with ${partnerName}`,
    in_squad: false,
    squad_slot: null,
    is_favorite: false,
    trade_locked: false,
  });

  const resolvedRarity = rarity || inferWonderRarity(evoResult.pokemon);
  const finalPokemon = {
    ...evoResult.pokemon,
    rarity: resolvedRarity,
    origin_key: `wonder:${resolvedTradeId}`,
    obtained_from: `Wonder Trade with ${partnerName}`,
  };

  const { historyEntry, notification } = await persistHistoryRecord({
    mode: 'wonder',
    userId,
    trainerName,
    partnerName,
    sentPokemon: myOfferedPokemon,
    receivedPokemon: finalPokemon,
    evolvedFrom: evoResult.fromName,
    evolvedTo: evoResult.toName,
    isRegistered,
    transactionId: resolvedTradeId,
    sourceTradeRef: `wonder:${resolvedTradeId}`,
    emitClientNotification: true,
  });

  const result = {
    tradeId: resolvedTradeId,
    rarity: resolvedRarity,
    receivedPokemon: finalPokemon,
    evolved: evoResult.evolved,
    fromName: evoResult.fromName,
    toName: evoResult.toName,
    partnerName,
    historyEntry,
    notification,
    receiptId: historyEntry.id,
    transactionId: historyEntry.transactionId,
  };

  COMPLETED_WONDER_TRADES.set(resolvedTradeId, result);
  try {
    const map = readJson(LOCAL_WONDER_IDS_KEY, {});
    const safeMap = map && typeof map === 'object' ? { ...map } : {};
    safeMap[resolvedTradeId] = result;
    const keys = Object.keys(safeMap);
    if (keys.length > 40) {
      keys.slice(0, keys.length - 40).forEach((k) => delete safeMap[k]);
    }
    writeJson(LOCAL_WONDER_IDS_KEY, safeMap);
  } catch {
    // Ignore storage quota issues
  }

  return result;
}

// ============================================================
// DIRECT 1v1 FRIEND TRADE ROOMS (Supabase Realtime + Solo Sim)
// ============================================================

const ROOM_EXPIRY_MS = 30 * 60 * 1000;

export function normalizeTradeRoomCode(raw) {
  let clean = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (!clean) return '';
  if (clean.startsWith('TRADE')) {
    clean = clean.slice(5);
  } else if (clean.startsWith('LINK')) {
    clean = clean.slice(4);
  }
  const suffix = clean.slice(0, 4);
  if (suffix.length < 4) return '';
  return `TRADE-${suffix}`;
}

export async function createDirectTradeRoom({
  hostUserId,
  hostName = 'Trainer',
  isRegistered = false,
}) {
  const inviteCode = normalizeTradeRoomCode(createTradeRoomCode()) || createTradeRoomCode();

  if (isRegistered && hostUserId && isSupabaseConfigured() && supabase) {
    const { data, error } = await supabase
      .from('pokeexchange_rooms')
      .insert({
        invite_code: inviteCode,
        host_user_id: hostUserId,
        host_display_name: hostName || 'Trainer',
        status: 'waiting',
      })
      .select()
      .single();

    if (error || !data) {
      throw new Error(
        error?.message ||
          'Could not create shared 1v1 trade room in Supabase. Please check your connection and migrations 040/044.'
      );
    }

    return normalizeDirectRoom(data, false);
  }

  // Guest / offline practice-only room
  return normalizeDirectRoom(
    {
      id: makeUuid(),
      invite_code: inviteCode,
      host_user_id: hostUserId || 'local-host',
      host_display_name: hostName || 'Trainer',
      guest_user_id: null,
      guest_display_name: null,
      host_pokemon_id: null,
      host_pokemon_snapshot: null,
      guest_pokemon_id: null,
      guest_pokemon_snapshot: null,
      host_locked: false,
      guest_locked: false,
      host_confirmed: false,
      guest_confirmed: false,
      status: 'waiting',
      created_at: new Date().toISOString(),
    },
    true
  );
}

export async function fetchDirectTradeRoom(roomId) {
  if (!roomId || !isSupabaseConfigured() || !supabase) return null;
  try {
    const { data, error } = await supabase
      .from('pokeexchange_rooms')
      .select('*')
      .eq('id', roomId)
      .maybeSingle();
    if (error || !data) return null;
    return normalizeDirectRoom(data, false);
  } catch {
    return null;
  }
}

export async function cancelDirectTradeRoom({ room, userId } = {}) {
  if (!room || room.is_local || !userId || !isSupabaseConfigured() || !supabase) return;
  try {
    await supabase
      .from('pokeexchange_rooms')
      .update({
        status: 'cancelled',
        updated_at: new Date().toISOString(),
      })
      .eq('id', room.id);
  } catch {
    // Non-fatal cleanup
  }
}

export async function joinDirectTradeRoom({
  inviteCode,
  guestUserId,
  guestName = 'Trainer',
  isRegistered = false,
}) {
  const canonical = normalizeTradeRoomCode(inviteCode);
  if (!canonical) {
    throw new Error('Enter a valid 4-character room code (e.g. TRADE-9KVY).');
  }

  if (!isRegistered || !guestUserId || !isSupabaseConfigured() || !supabase) {
    throw new Error(
      'Sign in with a registered Trainer account to join a live friend room by code.'
    );
  }

  // 1. Prefer atomic SECURITY DEFINER RPC from Migration 044 (handles normalization, RLS & exact error codes)
  try {
    const { data: rpcRes, error: rpcErr } = await supabase.rpc('join_pokeexchange_direct_room', {
      p_invite_code: canonical,
      p_guest_name: guestName || 'Trainer',
    });

    if (!rpcErr && rpcRes && typeof rpcRes === 'object') {
      if (rpcRes.ok && rpcRes.room) {
        return normalizeDirectRoom(rpcRes.room, false);
      }
      if (rpcRes.ok === false && rpcRes.error) {
        throw new Error(rpcRes.error);
      }
    }
    // If RPC failed for a non-missing-function reason, fall through cleanly to direct lookup
    if (
      rpcErr &&
      !String(rpcErr.message || '').toLowerCase().includes('does not exist') &&
      !String(rpcErr.message || '').toLowerCase().includes('schema cache') &&
      !String(rpcErr.message || '').toLowerCase().includes('could not find the function')
    ) {
      throw new Error(rpcErr.message);
    }
  } catch (err) {
    if (
      err instanceof Error &&
      !err.message.toLowerCase().includes('does not exist') &&
      !err.message.toLowerCase().includes('schema cache') &&
      !err.message.toLowerCase().includes('could not find the function')
    ) {
      throw err;
    }
  }

  // 2. Direct table lookup fallback (works immediately with Migration 040)
  const suffix = canonical.slice(6);
  const { data: rows, error } = await supabase
    .from('pokeexchange_rooms')
    .select('*')
    .in('invite_code', [canonical, suffix])
    .order('created_at', { ascending: false })
    .limit(1);

  if (error) {
    throw new Error(error.message || 'Unable to reach PokéExchange rooms right now.');
  }

  const room = Array.isArray(rows) ? rows[0] : null;
  if (!room) {
    throw new Error(
      `Room code ${canonical} does not exist. Make sure your partner clicked "Generate New Trade Room Code" while signed in.`
    );
  }

  if (room.status === 'cancelled') {
    throw new Error(`Room ${room.invite_code} was cancelled by the host.`);
  }
  if (room.status === 'completed') {
    throw new Error(`Room ${room.invite_code} has already completed its trade.`);
  }

  if (room.host_user_id === guestUserId) {
    return normalizeDirectRoom(room, false);
  }

  if (room.guest_user_id && room.guest_user_id !== guestUserId) {
    throw new Error(`Room ${room.invite_code} is already full (2/2 trainers connected).`);
  }

  if (
    room.status === 'waiting' &&
    room.created_at &&
    Date.now() - new Date(room.created_at).getTime() > ROOM_EXPIRY_MS
  ) {
    throw new Error(`Room ${room.invite_code} has expired. Ask the host to generate a fresh code.`);
  }

  const { data: updated, error: updateErr } = await supabase
    .from('pokeexchange_rooms')
    .update({
      guest_user_id: guestUserId,
      guest_display_name: guestName || 'Trainer',
      status: 'negotiating',
      updated_at: new Date().toISOString(),
    })
    .eq('id', room.id)
    .select()
    .single();

  if (updateErr || !updated) {
    throw new Error(
      updateErr?.message || 'Unable to join trade room right now. It may have just closed.'
    );
  }

  return normalizeDirectRoom(updated, false);
}

export async function updateDirectTradeOffer({ room, role, pokemon, confirmed = false, userId = null }) {
  if (!room) return null;
  let pokemonId = pokemon?.id || null;
  if (!room.is_local && pokemon && userId && isSupabaseConfigured() && supabase) {
    try {
      pokemonId = await ensurePokemonSyncedInSupabase(pokemon, userId);
    } catch {
      // Keep original ID if sync fails
    }
  }

  const snapshot = pokemon ? { ...buildPokemonSnapshot(pokemon), id: pokemonId } : null;
  const prevHostId = room.host_pokemon_id ?? room.host_offer_caught_id;
  const prevGuestId = room.guest_pokemon_id ?? room.guest_offer_caught_id;

  const patch =
    role === 'host'
      ? {
          host_pokemon_id: pokemonId,
          host_pokemon_snapshot: snapshot,
          host_locked: Boolean(confirmed),
          host_confirmed: Boolean(confirmed),
          guest_confirmed: pokemonId !== prevHostId ? false : Boolean(room.guest_confirmed),
          guest_locked: pokemonId !== prevHostId ? false : Boolean(room.guest_locked),
          updated_at: new Date().toISOString(),
        }
      : {
          guest_pokemon_id: pokemonId,
          guest_pokemon_snapshot: snapshot,
          guest_locked: Boolean(confirmed),
          guest_confirmed: Boolean(confirmed),
          host_confirmed: pokemonId !== prevGuestId ? false : Boolean(room.host_confirmed),
          host_locked: pokemonId !== prevGuestId ? false : Boolean(room.host_locked),
          updated_at: new Date().toISOString(),
        };

  if (!room.is_local && isSupabaseConfigured() && supabase) {
    try {
      const { data, error } = await supabase
        .from('pokeexchange_rooms')
        .update(patch)
        .eq('id', room.id)
        .select()
        .single();
      if (!error && data) return normalizeDirectRoom(data, false);
    } catch {
      // Fallback
    }
  }

  return normalizeDirectRoom({ ...room, ...patch }, room.is_local);
}

export function subscribeDirectTradeRoom(roomId, onUpdate) {
  if (!roomId || !isSupabaseConfigured() || !supabase) return () => {};
  const channel = supabase
    .channel(`pokeexchange-room-${roomId}`)
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'pokeexchange_rooms',
        filter: `id=eq.${roomId}`,
      },
      (payload) => {
        if (payload?.new) {
          onUpdate?.(normalizeDirectRoom(payload.new, false));
        }
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

export async function finalizeDirectTradeRoom({
  room,
  myRole = 'host',
  userId = null,
  trainerName = 'Trainer',
  isRegistered = false,
}) {
  const hostSnap = room?.host_pokemon_snapshot || room?.host_offer_snapshot;
  const guestSnap = room?.guest_pokemon_snapshot || room?.guest_offer_snapshot;
  if (!hostSnap || !guestSnap) {
    throw new Error('Both trainers must select a Pokémon to exchange.');
  }

  let persistedViaRpc = false;
  let rpcReceiptId = null;
  let rpcTransactionId = null;
  if (!room.is_local && isRegistered && userId && isSupabaseConfigured() && supabase) {
    const { data: rpcData, error } = await supabase.rpc('finalize_pokeexchange_direct_trade', {
      p_room_id: room.id,
    });
    if (error) {
      throw new Error(error.message || 'Could not finalize 1v1 link trade.');
    }
    persistedViaRpc = true;
    rpcReceiptId = rpcData?.receipt_id || null;
    rpcTransactionId = rpcData?.transaction_id || null;
  }

  const mySent = myRole === 'host' ? hostSnap : guestSnap;
  const incomingRaw = myRole === 'host' ? guestSnap : hostSnap;
  const partnerName =
    myRole === 'host'
      ? room.guest_display_name || 'Link Partner'
      : room.host_display_name || 'Link Host';

  const evoResult = applyTradeEvolutionIfEligible({
    ...incomingRaw,
    original_trainer: partnerName,
    caught_biome: 'Direct Link Trade',
    ball_used: 'Link Ball',
    source: 'traded',
    obtained_from: `Trade with ${partnerName}`,
    origin_key: `direct:${room.id}`,
    in_squad: false,
    squad_slot: null,
    is_favorite: false,
    trade_locked: false,
  });

  if (persistedViaRpc && evoResult.evolved && rpcReceiptId && supabase) {
    supabase
      .rpc('sync_trade_receipt_evolution', {
        p_receipt_id: rpcReceiptId,
        p_evolved_from: evoResult.fromName,
        p_evolved_into: evoResult.toName,
        p_evolved_snapshot: buildPokemonSnapshot(evoResult.pokemon),
      })
      .then(() => {})
      .catch(() => {});
  }

  const { historyEntry, notification } = await persistHistoryRecord({
    mode: 'direct',
    userId,
    trainerName,
    partnerName,
    sentPokemon: mySent,
    receivedPokemon: evoResult.pokemon,
    evolvedFrom: evoResult.fromName,
    evolvedTo: evoResult.toName,
    isRegistered: !persistedViaRpc && isRegistered,
    receiptId: rpcReceiptId,
    transactionId: rpcTransactionId,
    sourceTradeRef: `direct:${room.id}`,
    emitClientNotification: !persistedViaRpc,
  });

  return {
    receivedPokemon: evoResult.pokemon,
    evolved: evoResult.evolved,
    fromName: evoResult.fromName,
    toName: evoResult.toName,
    partnerName,
    historyEntry,
    notification,
    receiptId: rpcReceiptId || historyEntry.id,
    transactionId: rpcTransactionId || historyEntry.transactionId,
    persistedViaRpc,
  };
}

export function rollSoloPracticePartnerOffer(excludeSpeciesId = 0) {
  return rollWonderTradePartnerPokemon(excludeSpeciesId);
}
