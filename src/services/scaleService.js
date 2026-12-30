import { getStarterPokemonRoster } from '../arena2d/arena2dProgression.js';
import { createRealtimeRoom } from '../lib/realtimeRoom.ts';
import { normalizeScalePokemon } from '../scale/scaleEngine.js';
import { isSupabaseConfigured, supabase } from './supabaseClient.js';

let cachedScaleCatalogue = null;
let catalogueLoadPromise = null;

function assertSupabase() {
  if (!isSupabaseConfigured() || !supabase) {
    throw new Error('Supabase is not configured. Connect Supabase to use online Pokémon Scale multiplayer.');
  }
  return supabase;
}

function parseRpcError(error) {
  const raw = String(error?.message || error || 'Unexpected Pokémon Scale error');
  const m = raw.match(/^\[([A-Z0-9_]+)\]\s*(.*)$/);
  if (m) {
    const err = new Error(m[2] || raw);
    err.code = m[1];
    return err;
  }
  return new Error(raw);
}

/**
 * Load the full normalized Pokédex pool for Pokémon Scale (cached in memory).
 * Falls back cleanly to built-in offline roster when Supabase is offline/unconfigured.
 */
export async function fetchScaleCatalogue({ forceRefresh = false } = {}) {
  if (cachedScaleCatalogue && !forceRefresh) return cachedScaleCatalogue;
  if (catalogueLoadPromise && !forceRefresh) return catalogueLoadPromise;

  if (!isSupabaseConfigured() || !supabase) {
    cachedScaleCatalogue = getStarterPokemonRoster().map(normalizeScalePokemon).filter(Boolean);
    return cachedScaleCatalogue;
  }

  catalogueLoadPromise = (async () => {
    try {
      const client = supabase;
      const [page1, page2, speciesRes, abilitiesRes] = await Promise.all([
        client.from('pokemon_catalogue_view').select('*').order('species_id', { ascending: true }).order('id', { ascending: true }).range(0, 999),
        client.from('pokemon_catalogue_view').select('*').order('species_id', { ascending: true }).order('id', { ascending: true }).range(1000, 1999),
        client.from('pokemon_species').select('id, evolves_from_species_id, next_evolutions, evolution_chain'),
        client.from('pokemon_abilities').select('pokemon_id, slot, abilities(name, display_name)').eq('slot', 1),
      ]);

      const rows = [...(page1.data || []), ...(page2.data || [])];
      if (rows.length === 0) {
        cachedScaleCatalogue = getStarterPokemonRoster().map(normalizeScalePokemon).filter(Boolean);
        return cachedScaleCatalogue;
      }

      const speciesMap = new Map((speciesRes.data || []).map((s) => [Number(s.id), s]));
      const abilityMap = new Map();
      for (const ab of abilitiesRes.data || []) {
        if (!abilityMap.has(Number(ab.pokemon_id))) {
          abilityMap.set(Number(ab.pokemon_id), ab.abilities?.display_name || ab.abilities?.name || 'Unknown');
        }
      }

      const normalized = rows.map((row) => {
        const sp = speciesMap.get(Number(row.species_id));
        const primaryAbility = abilityMap.get(Number(row.id)) || 'Unknown';
        return normalizeScalePokemon({
          ...row,
          evolves_from_species_id: sp?.evolves_from_species_id ?? null,
          next_evolutions: sp?.next_evolutions ?? [],
          evolution_chain: sp?.evolution_chain ?? null,
          primary_ability: primaryAbility,
        });
      });

      cachedScaleCatalogue = normalized;
      return normalized;
    } catch {
      cachedScaleCatalogue = getStarterPokemonRoster().map(normalizeScalePokemon).filter(Boolean);
      return cachedScaleCatalogue;
    } finally {
      catalogueLoadPromise = null;
    }
  })();

  return catalogueLoadPromise;
}

export async function createScaleRoom({
  roomName = 'Pokémon Scale Match',
  config = {},
  multiplayerFormat = 'simultaneous',
  maxPlayers = 2,
} = {}) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('create_scale_room', {
    p_room_name: roomName,
    p_config: config,
    p_multiplayer_format: multiplayerFormat,
    p_max_players: maxPlayers,
  });
  if (error) throw parseRpcError(error);
  return data;
}

export async function joinScaleRoom(inviteCode) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('join_scale_room', {
    p_invite_code: inviteCode,
  });
  if (error) throw parseRpcError(error);
  return data;
}

export async function setScalePlayerReady(roomId, ready = true) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('set_scale_player_ready', {
    p_room_id: roomId,
    p_ready: Boolean(ready),
  });
  if (error) throw parseRpcError(error);
  return data;
}

export async function startScaleMatch(roomId) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('start_scale_match', {
    p_room_id: roomId,
  });
  if (error) throw parseRpcError(error);
  return data;
}

export async function fetchScaleMatchState(roomId) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('get_scale_match_state', {
    p_room_id: roomId,
  });
  if (error) throw parseRpcError(error);
  return data;
}

export async function submitScaleGuessOnline(roomId, pokemonId, timedOut = false) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('submit_scale_guess', {
    p_room_id: roomId,
    p_pokemon_id: Number(pokemonId || 1),
    p_timed_out: Boolean(timedOut),
  });
  if (error) throw parseRpcError(error);
  return data;
}

export async function advanceScaleRoundOnline(roomId) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('advance_scale_round', {
    p_room_id: roomId,
  });
  if (error) throw parseRpcError(error);
  return data;
}

export async function revealScaleClueOnline(roomId) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('reveal_scale_clue', {
    p_room_id: roomId,
  });
  if (error) throw parseRpcError(error);
  return data;
}

export async function joinScaleMatchmaking({
  multiplayerFormat = 'simultaneous',
  difficulty = 'normal',
  config = {},
} = {}) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('join_scale_matchmaking', {
    p_multiplayer_format: multiplayerFormat,
    p_difficulty: difficulty,
    p_config: config,
  });
  if (error) throw parseRpcError(error);
  return data;
}

export async function pollScaleMatchmaking() {
  const client = assertSupabase();
  const { data, error } = await client.rpc('poll_scale_matchmaking');
  if (error) throw parseRpcError(error);
  return data;
}

export async function cancelScaleMatchmaking() {
  if (!isSupabaseConfigured() || !supabase) return { ok: true };
  const { data, error } = await supabase.rpc('cancel_scale_matchmaking');
  if (error) throw parseRpcError(error);
  return data;
}

export async function saveCloudScalePreset({ name, description = '', config = {} }) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('save_scale_preset', {
    p_name: name,
    p_description: description,
    p_config: config,
  });
  if (error) throw parseRpcError(error);
  return data;
}

export async function fetchCloudScalePresetByCode(shareCode) {
  const client = assertSupabase();
  const { data, error } = await client
    .from('scale_custom_presets')
    .select('*')
    .eq('share_code', String(shareCode || '').trim().toUpperCase())
    .maybeSingle();
  if (error) throw parseRpcError(error);
  return data;
}

export function subscribeScaleRoom(roomId, onStateRefreshOrOptions) {
  if (!isSupabaseConfigured() || !supabase || !roomId) {
    const noop = () => {};
    noop.sendBroadcast = async () => false;
    noop.retry = () => {};
    noop.unsubscribe = noop;
    return noop;
  }

  const opts =
    typeof onStateRefreshOrOptions === 'function'
      ? { onStateRefresh: onStateRefreshOrOptions }
      : onStateRefreshOrOptions || {};

  const controller = createRealtimeRoom({
    mode: 'scale',
    roomId,
    tables: [
      { table: 'scale_rooms', filter: `id=eq.${roomId}` },
      { table: 'scale_room_players', filter: `room_id=eq.${roomId}` },
      { table: 'scale_matches', filter: `room_id=eq.${roomId}` },
      { table: 'scale_rounds', filter: `room_id=eq.${roomId}` },
      { table: 'scale_guesses', filter: `room_id=eq.${roomId}` },
    ],
    broadcastEvents: ['scale_sync', 'clue_revealed', 'guess_submitted', 'round_advanced'],
    presence: opts.presence || null,
    onPostgresChange: (table, payload) => {
      opts.onStateRefresh?.('postgres', table, payload);
    },
    onBroadcast: (event, payload) => {
      opts.onBroadcast?.(event, payload);
      opts.onStateRefresh?.('broadcast', event, payload);
    },
    onPresenceChange: opts.onPresenceChange,
    onStatusChange: opts.onStatusChange,
    onSnapshotResync: (reason) => {
      opts.onStateRefresh?.(reason);
    },
    onError: opts.onError,
  });

  const cleanup = () => controller.unsubscribe();
  cleanup.sendBroadcast = controller.sendBroadcast;
  cleanup.updatePresence = controller.updatePresence;
  cleanup.retry = controller.retry;
  cleanup.unsubscribe = controller.unsubscribe;
  return cleanup;
}
