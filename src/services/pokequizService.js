import { fetchPokeApiJson } from '../lib/fastCache.ts';
import { getAvatarUrl } from '../data/avatars.js';
import { createRealtimeRoom } from '../lib/realtimeRoom.ts';
import { fetchMultiplePokemonDetails } from './pokemonService.js';
import { isSupabaseConfigured, supabase } from './supabaseClient.js';
import {
  FALLBACK_QUIZ_SPECIES,
  formatPokemonDisplayName,
  isPlaceholderPokemonName,
  pickSeededQuizPoolIds,
  saveLocalQuizBest,
} from '../quiz/pokequizEngine.js';

function isMigrationMissingError(error) {
  const msg = String(error?.message || error || '').toLowerCase();
  return (
    msg.includes('could not find the function') ||
    msg.includes('does not exist') ||
    msg.includes('42883') ||
    msg.includes('pgrst202')
  );
}

const SPECIES_NAME_MAP_CACHE_KEY = 'poke_quiz_species_names_v1';
let speciesNameMapMemory = null;

function loadCachedSpeciesNameMap() {
  if (speciesNameMapMemory) return speciesNameMapMemory;
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(SPECIES_NAME_MAP_CACHE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    speciesNameMapMemory = parsed && typeof parsed === 'object' ? parsed : {};
    return speciesNameMapMemory;
  } catch {
    return {};
  }
}

function saveCachedSpeciesNameMap(map) {
  speciesNameMapMemory = map;
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(SPECIES_NAME_MAP_CACHE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

async function fetchPokeApiSpeciesNameMap() {
  const existing = loadCachedSpeciesNameMap();
  if (Object.keys(existing).length >= 1000) return existing;
  try {
    const data = await fetchPokeApiJson('https://pokeapi.co/api/v2/pokemon-species?limit=1050');
    const next = { ...existing };
    for (const item of data?.results || []) {
      const m = String(item?.url || '').match(/\/pokemon-species\/(\d+)\/?$/);
      if (!m) continue;
      const id = Number(m[1]);
      const formatted = formatPokemonDisplayName(item.name);
      if (id > 0 && formatted) next[id] = formatted;
    }
    saveCachedSpeciesNameMap(next);
    return next;
  } catch {
    return existing;
  }
}

let fullQuizCatalogCache = null;
let fullQuizCatalogPromise = null;

/**
 * Fetches the complete default Pokédex species pool (1–1,025+) from Supabase `pokemon_catalogue_view`
 * with guaranteed real formatted Pokémon names (patched from cached PokéAPI species names if any
 * row is missing `display_name`).
 */
export async function fetchFullQuizCatalog() {
  if (Array.isArray(fullQuizCatalogCache) && fullQuizCatalogCache.length > 0) {
    return fullQuizCatalogCache;
  }
  if (fullQuizCatalogPromise) return fullQuizCatalogPromise;

  if (!isSupabaseConfigured() || !supabase) {
    fullQuizCatalogCache = FALLBACK_QUIZ_SPECIES;
    return fullQuizCatalogCache;
  }

  fullQuizCatalogPromise = (async () => {
    try {
      const cols =
        'id, species_id, name, display_name, species_name, species_display_name, primary_type, secondary_type, official_artwork_url, generation_id, is_legendary, is_mythical, base_stat_total, genus, is_default';
      const [page1, page2] = await Promise.all([
        supabase
          .from('pokemon_catalogue_view')
          .select(cols)
          .eq('is_default', true)
          .order('species_id', { ascending: true })
          .range(0, 999),
        supabase
          .from('pokemon_catalogue_view')
          .select(cols)
          .eq('is_default', true)
          .order('species_id', { ascending: true })
          .range(1000, 1499),
      ]);

      const merged = [
        ...(Array.isArray(page1?.data) ? page1.data : []),
        ...(Array.isArray(page2?.data) ? page2.data : []),
      ];

      if (merged.length >= 50) {
        // Resolve any missing or placeholder names from cached PokéAPI species map
        const needsLookup = merged.some((row) => {
          const best =
            formatPokemonDisplayName(row.display_name) ||
            formatPokemonDisplayName(row.species_display_name) ||
            formatPokemonDisplayName(row.name) ||
            formatPokemonDisplayName(row.species_name);
          return !best || isPlaceholderPokemonName(best);
        });

        const nameMap = needsLookup
          ? await fetchPokeApiSpeciesNameMap()
          : loadCachedSpeciesNameMap();

        const resolved = merged
          .map((row) => {
            const sid = Number(row.species_id || row.id || 0);
            const bestName =
              formatPokemonDisplayName(row.display_name) ||
              formatPokemonDisplayName(row.species_display_name) ||
              formatPokemonDisplayName(row.name) ||
              formatPokemonDisplayName(row.species_name) ||
              formatPokemonDisplayName(nameMap[sid]);
            return {
              ...row,
              display_name: bestName,
            };
          })
          .filter((row) => Boolean(row.display_name) && !isPlaceholderPokemonName(row.display_name));

        if (resolved.length >= 20) {
          fullQuizCatalogCache = resolved;
          return fullQuizCatalogCache;
        }
      }
    } catch {
      // Fall back cleanly
    } finally {
      fullQuizCatalogPromise = null;
    }

    fullQuizCatalogCache = FALLBACK_QUIZ_SPECIES;
    return fullQuizCatalogCache;
  })();

  return fullQuizCatalogPromise;
}

export async function fetchSeededQuizPool(seed, count = 48) {
  const full = await fetchFullQuizCatalog();
  if (Array.isArray(full) && full.length >= 20) {
    return full;
  }
  const ids = pickSeededQuizPoolIds(seed, count);
  if (isSupabaseConfigured()) {
    try {
      const details = await fetchMultiplePokemonDetails(ids);
      if (Array.isArray(details) && details.length >= 8) {
        return details;
      }
    } catch {
      // Fall back cleanly to built-in species list
    }
  }
  return FALLBACK_QUIZ_SPECIES;
}

export async function createPokequizRoom({ roundCount = 10, maxPlayers = 4 } = {}) {
  if (!isSupabaseConfigured() || !supabase) {
    throw new Error('Online PokéQuiz Party Rooms require Supabase authentication.');
  }
  const { data, error } = await supabase.rpc('create_pokequiz_room', {
    p_round_count: roundCount,
    p_max_players: maxPlayers,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function joinPokequizRoom(inviteCode) {
  if (!isSupabaseConfigured() || !supabase) {
    throw new Error('Online PokéQuiz Party Rooms require Supabase authentication.');
  }
  const { data, error } = await supabase.rpc('join_pokequiz_room', {
    p_invite_code: String(inviteCode || '').trim().toUpperCase(),
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function startPokequizRoom(roomId) {
  if (!isSupabaseConfigured() || !supabase) {
    throw new Error('Supabase is not configured.');
  }
  const { data, error } = await supabase.rpc('start_pokequiz_room', {
    p_room_id: roomId,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function fetchPokequizRoomSnapshot(roomId) {
  if (!isSupabaseConfigured() || !supabase || !roomId) return null;
  const [{ data: room }, { data: players }] = await Promise.all([
    supabase
      .from('pokequiz_rooms')
      .select('id, invite_code, seed, host_id, round_count, max_players, status, winner_id, created_at, updated_at')
      .eq('id', roomId)
      .maybeSingle(),
    supabase
      .from('pokequiz_room_players')
      .select('room_id, player_id, display_name, avatar_key, score, correct_count, best_streak, current_round, finished, joined_at')
      .eq('room_id', roomId)
      .order('score', { ascending: false })
      .limit(12),
  ]);
  if (!room) return null;
  return {
    room,
    players: (players || []).map((p) => ({
      ...p,
      avatarUrl: getAvatarUrl(p.avatar_key),
    })),
  };
}

export async function submitPokequizProgress({
  roomId,
  score,
  correctCount,
  bestStreak,
  currentRound,
  finished = false,
}) {
  if (!isSupabaseConfigured() || !supabase || !roomId) return null;
  const { data, error } = await supabase.rpc('submit_pokequiz_progress', {
    p_room_id: roomId,
    p_score: score,
    p_correct_count: correctCount,
    p_best_streak: bestStreak,
    p_current_round: currentRound,
    p_finished: finished,
  });
  if (error && !isMigrationMissingError(error)) throw new Error(error.message);
  return data || null;
}

export async function recordPokequizResult({
  mode = 'blitz',
  seed = 'solo',
  score = 0,
  correctCount = 0,
  totalRounds = 10,
  bestStreak = 0,
  wonParty = false,
  isRegistered = false,
}) {
  saveLocalQuizBest({ score, bestStreak, correctCount });
  if (!isRegistered || !isSupabaseConfigured() || !supabase) {
    return { synced: false, localOnly: true };
  }
  const { data, error } = await supabase.rpc('record_pokequiz_result', {
    p_mode: mode,
    p_seed: seed,
    p_score: score,
    p_correct_count: correctCount,
    p_total_rounds: totalRounds,
    p_best_streak: bestStreak,
    p_won_party: wonParty,
  });
  if (error) {
    if (isMigrationMissingError(error)) return { synced: false, migrationPending: true };
    throw new Error(error.message);
  }
  return { synced: true, id: data };
}

export async function fetchPokequizLeaderboard(limit = 10) {
  if (!isSupabaseConfigured() || !supabase) {
    return { entries: [], migrationPending: false };
  }
  const { data, error } = await supabase.rpc('get_pokequiz_leaderboard', {
    p_limit: limit,
  });
  if (error) {
    if (isMigrationMissingError(error)) return { entries: [], migrationPending: true };
    throw new Error(error.message);
  }
  return {
    entries: (data || []).map((row) => ({
      rankPos: Number(row.rank_pos || 1),
      trainerId: row.trainer_id,
      trainerCode: row.trainer_code,
      username: row.username,
      displayName: row.display_name || row.username || 'Trainer',
      avatarUrl: getAvatarUrl(row.avatar_key, row.avatar_url),
      level: Number(row.level || 1),
      bestScore: Number(row.best_score || 0),
      bestStreak: Number(row.best_streak || 0),
      totalCorrect: Number(row.total_correct || 0),
      partyWins: Number(row.party_wins || 0),
    })),
    migrationPending: false,
  };
}

export function subscribePokequizRoom(roomId, onChange, onStatusChange = null) {
  if (!isSupabaseConfigured() || !supabase || !roomId) return () => {};
  try {
    const controller = createRealtimeRoom({
      client: supabase,
      mode: 'pokequiz',
      roomId,
      tables: [
        { table: 'pokequiz_rooms', filter: `id=eq.${roomId}` },
        { table: 'pokequiz_room_players', filter: `room_id=eq.${roomId}` },
      ],
      onPostgresChange: (table) => {
        onChange?.(table === 'pokequiz_rooms' ? 'room' : 'players');
      },
      onSnapshotResync: () => onChange?.('resync'),
      onStatusChange: (state) => onStatusChange?.(state),
    });

    return () => controller.unsubscribe();
  } catch {
    return () => {};
  }
}
