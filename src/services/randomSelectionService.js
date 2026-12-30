import { isSupabaseConfigured, supabase } from './supabaseClient.js';
import { fetchPokemonDetail } from './pokemonService.js';
import { matchesSelectionFilters } from '../utils/pokemonSelectionFilters.js';

const previewCache = new Map();
const MAX_PREVIEW_CACHE = 80;
let anonCatalogueCache = null;
let anonCataloguePromise = null;

function assertSupabase() {
  if (!isSupabaseConfigured() || !supabase) {
    throw new Error(
      'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.'
    );
  }
  return supabase;
}

export function parseRandomSelectionError(error) {
  const raw = String(error?.message || error || 'Unexpected random selection error');
  const match = raw.match(/^\[([A-Z0-9_]+)\]\s*(.*)$/);
  if (match) {
    return { code: match[1], message: match[2] || raw };
  }
  return { code: 'SELECTION_ERROR', message: raw };
}

function normalizeFilterRpcArgs(filters = {}) {
  const toNullable = (v) =>
    v === '' || v === null || v === undefined ? null : Number(v);

  return {
    p_categories:
      Array.isArray(filters.filter_categories) && filters.filter_categories.length > 0
        ? filters.filter_categories
        : ['all'],
    p_types: Array.isArray(filters.filter_types) ? filters.filter_types : [],
    p_type_match_mode: filters.type_match_mode === 'all' ? 'all' : 'any',
    p_generations: Array.isArray(filters.filter_generations)
      ? filters.filter_generations.map(Number)
      : [],
    p_min_bst: toNullable(filters.power_min_bst),
    p_min_stat: toNullable(filters.power_min_stat),
    p_min_stat_key: filters.power_min_stat_key || 'any',
    p_min_speed: toNullable(filters.power_min_speed),
    p_min_hp: toNullable(filters.power_min_hp),
  };
}

export function clearSelectionPreviewCache() {
  previewCache.clear();
}

async function getAnonCataloguePool(client) {
  if (anonCatalogueCache) return anonCatalogueCache;
  if (anonCataloguePromise) return anonCataloguePromise;
  anonCataloguePromise = Promise.all([
    client
      .from('pokemon_catalogue_view')
      .select(
        'id,species_id,name,display_name,form_classification,primary_type,secondary_type,base_stat_total,official_artwork_url,front_default_sprite,generation_id,is_legendary,is_mythical,hp,attack,defense,special_attack,special_defense,speed'
      )
      .order('species_id', { ascending: true })
      .order('id', { ascending: true })
      .range(0, 999),
    client
      .from('pokemon_catalogue_view')
      .select(
        'id,species_id,name,display_name,form_classification,primary_type,secondary_type,base_stat_total,official_artwork_url,front_default_sprite,generation_id,is_legendary,is_mythical,hp,attack,defense,special_attack,special_defense,speed'
      )
      .order('species_id', { ascending: true })
      .order('id', { ascending: true })
      .range(1000, 1999),
  ])
    .then(([p1, p2]) => {
      if (p1.error) throw new Error(p1.error.message);
      if (p2.error) throw new Error(p2.error.message);
      anonCatalogueCache = [...(p1.data || []), ...(p2.data || [])];
      anonCataloguePromise = null;
      return anonCatalogueCache;
    })
    .catch((err) => {
      anonCataloguePromise = null;
      throw err;
    });
  return anonCataloguePromise;
}

/**
 * Generates an eligible shuffled list of integer Pokémon IDs for Local Multiplayer
 * surprise draws without exposing the Pokémon catalogue or upcoming names/artwork to draft UI.
 */
export async function fetchEligibleLocalPokemonIds(filters = {}) {
  const client = assertSupabase();
  const rows = await getAnonCataloguePool(client);
  const ids = rows
    .filter((row) => matchesSelectionFilters(row, filters))
    .map((row) => Number(row.id))
    .filter((id) => Number.isInteger(id) && id > 0);

  // Fisher-Yates shuffle
  const shuffled = ids.slice();
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = shuffled[i];
    shuffled[i] = shuffled[j];
    shuffled[j] = tmp;
  }
  return { totalCount: shuffled.length, shuffledIds: shuffled };
}

/**
 * Fetches ONE revealed Pokémon by ID with full Normal PokéDraft details
 * (pokemon_species, pokemon_stats, pokemon_abilities, pokemon_moves) for surprise reveal.
 */
export async function fetchSinglePokemonForLocalReveal(pokemonId) {
  const numericId = Number(pokemonId);
  if (!Number.isInteger(numericId) || numericId <= 0) {
    throw new Error('Invalid Pokémon reveal ID.');
  }

  try {
    const detail = await fetchPokemonDetail(numericId);
    if (detail?.id) {
      return detail;
    }
  } catch {
    // Fall back to catalogue view if relational detail tables are unavailable
  }

  const client = assertSupabase();
  const { data, error } = await client
    .from('pokemon_catalogue_view')
    .select('*')
    .eq('id', numericId)
    .single();
  if (error || !data) {
    throw new Error(error?.message || `Unable to load Pokémon #${numericId}`);
  }
  return data;
}

export async function previewEligiblePokemonPool(
  filters = {},
  { limit = 12, offset = 0 } = {}
) {
  const client = assertSupabase();
  const rpcArgs = {
    ...normalizeFilterRpcArgs(filters),
    p_limit: Number(limit),
    p_offset: Number(offset),
  };

  const cacheKey = JSON.stringify(rpcArgs);
  if (previewCache.has(cacheKey)) {
    return previewCache.get(cacheKey);
  }

  let hasAuthenticatedSession = true;
  if (typeof client.auth?.getSession === 'function') {
    const { data: sessionData } = await client.auth.getSession();
    hasAuthenticatedSession = Boolean(sessionData?.session?.user);
  }

  const hasClientSideOnlyFilter =
    filters?.power_max_bst !== undefined &&
    filters?.power_max_bst !== null &&
    filters?.power_max_bst !== '';

  let result;
  if ((!hasAuthenticatedSession || hasClientSideOnlyFilter) && typeof client.from === 'function') {
    const allRows = await getAnonCataloguePool(client);
    const matched = allRows.filter((row) => matchesSelectionFilters(row, filters));
    const safeLimit = Math.max(1, Math.min(Number(limit) || 12, 48));
    const safeOffset = Math.max(0, Number(offset) || 0);
    result = {
      totalCount: matched.length,
      limit: safeLimit,
      offset: safeOffset,
      items: matched.slice(safeOffset, safeOffset + safeLimit),
    };
  } else {
    const { data, error } = await client.rpc('preview_eligible_pokemon_pool', rpcArgs);
    if (error) {
      const msg = String(error.message || '');
      const isRpcUnavailableOrDenied =
        error.code === '42501' ||
        error.code === 'PGRST202' ||
        /permission denied/i.test(msg);

      if (isRpcUnavailableOrDenied && typeof client.from === 'function') {
        const allRows = await getAnonCataloguePool(client);
        const matched = allRows.filter((row) => matchesSelectionFilters(row, filters));
        const safeLimit = Math.max(1, Math.min(Number(limit) || 12, 48));
        const safeOffset = Math.max(0, Number(offset) || 0);
        result = {
          totalCount: matched.length,
          limit: safeLimit,
          offset: safeOffset,
          items: matched.slice(safeOffset, safeOffset + safeLimit),
        };
      } else {
        const parsed = parseRandomSelectionError(error);
        const err = new Error(parsed.message);
        err.code = parsed.code;
        throw err;
      }
    } else {
      result = {
        totalCount: Number(data?.total_count ?? 0),
        limit: Number(data?.limit ?? limit),
        offset: Number(data?.offset ?? offset),
        items: Array.isArray(data?.items) ? data.items : [],
      };
    }
  }

  previewCache.set(cacheKey, result);
  if (previewCache.size > MAX_PREVIEW_CACHE) {
    const oldestKey = previewCache.keys().next().value;
    previewCache.delete(oldestKey);
  }

  return result;
}

export async function saveRoomSelectionFilters(roomId, filters = {}) {
  const client = assertSupabase();
  const rpcArgs = {
    p_room_id: roomId,
    ...normalizeFilterRpcArgs(filters),
  };

  const { data, error } = await client.rpc('save_room_selection_filters', rpcArgs);
  if (error) {
    const parsed = parseRandomSelectionError(error);
    const err = new Error(parsed.message);
    err.code = parsed.code;
    throw err;
  }
  return data;
}

export async function initializeMatchSelection(roomId) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('initialize_match_selection', {
    p_room_id: roomId,
  });
  if (error) {
    const parsed = parseRandomSelectionError(error);
    const err = new Error(parsed.message);
    err.code = parsed.code;
    throw err;
  }
  return data;
}

export async function drawNextRandomPokemon(roomId, clientRequestId = null) {
  const client = assertSupabase();
  const reqId =
    clientRequestId ||
    (typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : null);

  const { data, error } = await client.rpc('draw_next_random_pokemon', {
    p_room_id: roomId,
    p_client_request_id: reqId,
  });
  if (error) {
    const parsed = parseRandomSelectionError(error);
    const err = new Error(parsed.message);
    err.code = parsed.code;
    throw err;
  }
  return data;
}

export async function fetchMatchSelectionState(roomId) {
  const client = assertSupabase();

  const { data: session, error: sessionErr } = await client
    .from('match_selection_sessions')
    .select('*')
    .eq('room_id', roomId)
    .maybeSingle();

  if (sessionErr) {
    const parsed = parseRandomSelectionError(sessionErr);
    const err = new Error(parsed.message);
    err.code = parsed.code;
    throw err;
  }

  if (!session) {
    return {
      session: null,
      draws: [],
      currentDraw: null,
      currentPokemon: null,
    };
  }

  const { data: draws, error: drawsErr } = await client
    .from('match_random_draws')
    .select(
      `
      *,
      pokemon (
        id,
        species_id,
        name,
        display_name,
        form_name,
        form_classification,
        primary_type,
        secondary_type,
        base_stat_total,
        official_artwork_url,
        front_default_sprite,
        pokemon_species (
          generation_id,
          generation_name,
          is_legendary,
          is_mythical
        ),
        pokemon_stats (
          hp,
          attack,
          defense,
          special_attack,
          special_defense,
          speed,
          base_stat_total
        ),
        pokemon_abilities (
          is_hidden,
          slot,
          abilities (
            id,
            name,
            display_name
          )
        )
      )
    `
    )
    .eq('selection_session_id', session.id)
    .order('draw_number', { ascending: false });

  if (drawsErr) {
    const parsed = parseRandomSelectionError(drawsErr);
    const err = new Error(parsed.message);
    err.code = parsed.code;
    throw err;
  }

  const drawList = draws || [];
  const currentDraw = drawList[0] || null;

  return {
    session,
    draws: drawList,
    currentDraw,
    currentPokemon: currentDraw?.pokemon || null,
  };
}

/**
 * Subscribe to server-authoritative random selection updates for a room,
 * deduplicating events and cleaning up the channel cleanly on unmount.
 */
export function subscribeToRandomSelection({
  roomId,
  onSessionEvent,
  onDrawEvent,
  onStatusChange,
}) {
  const client = assertSupabase();
  const seen = new Set();

  const isDuplicate = (prefix, payload) => {
    const rec = payload?.new || payload?.old || {};
    const stamp = rec.updated_at || rec.selected_at || payload?.commit_timestamp || '';
    const key = `${prefix}:${payload?.eventType}:${rec.id || ''}:${stamp}`;
    if (seen.has(key)) return true;
    seen.add(key);
    if (seen.size > 300) {
      const oldest = seen.values().next().value;
      seen.delete(oldest);
    }
    return false;
  };

  const channel = client
    .channel(`random-selection:${roomId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'match_selection_sessions',
        filter: `room_id=eq.${roomId}`,
      },
      (payload) => {
        if (!isDuplicate('match_selection_sessions', payload)) {
          onSessionEvent?.(payload);
        }
      }
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'match_random_draws',
        filter: `room_id=eq.${roomId}`,
      },
      (payload) => {
        if (!isDuplicate('match_random_draws', payload)) {
          onDrawEvent?.(payload);
        }
      }
    )
    .subscribe((status) => {
      onStatusChange?.(status);
    });

  return () => {
    client.removeChannel(channel);
  };
}
