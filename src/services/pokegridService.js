import { isSupabaseConfigured, supabase } from './supabaseClient.js';
import { createRealtimeRoom } from '../lib/realtimeRoom.ts';
import { getAvatarUrl } from '../data/avatars.js';
import { createRealtimeChannel } from '../utils/realtimeChannel.js';
import {
  FALLBACK_GRID_POKEMON,
  calculateGridRewards,
  getUtcDateKey,
  normalizeGridPokemon,
} from '../pokegrid/pokegridEngine.js';

const LOCAL_DAILY_PREFIX = 'pda_pokegrid_daily_v1_';
const LOCAL_STATS_KEY = 'pda_pokegrid_stats_v1';
const LOCAL_POKEPACKS_STATE_KEY = 'pda_pokepacks_state_v1';

let catalogCache = null;
let catalogPromise = null;

function isMigrationMissingError(error) {
  const msg = String(error?.message || error || '').toLowerCase();
  return (
    msg.includes('could not find the function') ||
    msg.includes('does not exist') ||
    msg.includes('relation') ||
    msg.includes('schema cache') ||
    msg.includes('42883') ||
    msg.includes('pgrst202')
  );
}

/**
 * Loads the complete lightweight Pokédex catalog (1,351+ Pokémon varieties)
 * from `pokemon_catalogue_view` with in-memory caching and offline fallback.
 */
export async function fetchPokeGridCatalog() {
  if (Array.isArray(catalogCache) && catalogCache.length >= 60) {
    return { items: catalogCache, source: 'supabase' };
  }
  if (!isSupabaseConfigured() || !supabase) {
    return {
      items: FALLBACK_GRID_POKEMON.map(normalizeGridPokemon),
      source: 'fallback',
    };
  }
  if (catalogPromise) return catalogPromise;

  catalogPromise = (async () => {
    try {
      const cols =
        'id,species_id,name,display_name,primary_type,secondary_type,generation_id,is_legendary,is_mythical,form_classification,official_artwork_url,front_default_sprite,hp,attack,defense,special_attack,special_defense,speed,base_stat_total';

      const [page1, page2] = await Promise.all([
        supabase.from('pokemon_catalogue_view').select(cols).order('id', { ascending: true }).range(0, 999),
        supabase.from('pokemon_catalogue_view').select(cols).order('id', { ascending: true }).range(1000, 1999),
      ]);

      if (page1.error) throw page1.error;
      const merged = [...(page1.data || []), ...(page2.data || [])]
        .map(normalizeGridPokemon)
        .filter((p) => p && p.primary_type);

      if (merged.length >= 60) {
        catalogCache = merged;
        return { items: merged, source: 'supabase' };
      }
      return {
        items: FALLBACK_GRID_POKEMON.map(normalizeGridPokemon),
        source: 'fallback',
      };
    } catch {
      return {
        items: FALLBACK_GRID_POKEMON.map(normalizeGridPokemon),
        source: 'fallback',
      };
    } finally {
      catalogPromise = null;
    }
  })();

  return catalogPromise;
}

export function loadLocalDailyState(dateKey = getUtcDateKey()) {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${LOCAL_DAILY_PREFIX}${dateKey}`);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function saveLocalDailyState(dateKey, state) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${LOCAL_DAILY_PREFIX}${dateKey}`, JSON.stringify(state));
  } catch {
    // Ignore storage quota issues
  }
}

export function loadLocalGridStats() {
  const defaults = {
    currentStreak: 0,
    bestStreak: 0,
    lastCompletedDate: null,
    dailyPlayed: 0,
    immaculateClears: 0,
    bestRarityScore: null,
    endlessSolvedTotal: 0,
  };
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(LOCAL_STATS_KEY);
    if (!raw) return defaults;
    return { ...defaults, ...JSON.parse(raw) };
  } catch {
    return defaults;
  }
}

function getPreviousUtcDateKey(dateKey) {
  const [y, m, d] = String(dateKey || getUtcDateKey()).split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) - 1));
  return getUtcDateKey(dt);
}

export function recordLocalGridStats({
  mode = 'daily',
  dateKey = getUtcDateKey(),
  solvedCount = 0,
  rarityScore = 900,
}) {
  const current = loadLocalGridStats();
  if (mode === 'daily') {
    if (current.lastCompletedDate === dateKey) {
      return current;
    }
    const prevDate = getPreviousUtcDateKey(dateKey);
    const nextStreak =
      solvedCount > 0
        ? current.lastCompletedDate === prevDate
          ? current.currentStreak + 1
          : 1
        : 0;
    const next = {
      ...current,
      currentStreak: nextStreak,
      bestStreak: Math.max(current.bestStreak, nextStreak),
      lastCompletedDate: dateKey,
      dailyPlayed: current.dailyPlayed + 1,
      immaculateClears: current.immaculateClears + (solvedCount === 9 ? 1 : 0),
      bestRarityScore:
        solvedCount === 9
          ? current.bestRarityScore == null
            ? rarityScore
            : Math.min(current.bestRarityScore, rarityScore)
          : current.bestRarityScore,
    };
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(LOCAL_STATS_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
    }
    return next;
  }

  const next = {
    ...current,
    endlessSolvedTotal: current.endlessSolvedTotal + solvedCount,
    immaculateClears: current.immaculateClears + (solvedCount === 9 ? 1 : 0),
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(LOCAL_STATS_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  }
  return next;
}

function creditLocalPokeCoins(coinsDelta) {
  if (typeof window === 'undefined' || !coinsDelta || coinsDelta <= 0) return;
  try {
    const raw = window.localStorage.getItem(LOCAL_POKEPACKS_STATE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (parsed?.wallet && typeof parsed.wallet.pokecoins === 'number') {
      parsed.wallet.pokecoins += coinsDelta;
      window.localStorage.setItem(LOCAL_POKEPACKS_STATE_KEY, JSON.stringify(parsed));
    }
  } catch {
    // Ignore local wallet sync issues
  }
}

export async function fetchDailyGridCommunityStats(dateKey = getUtcDateKey()) {
  if (!isSupabaseConfigured() || !supabase) {
    return { totalSubmissions: 0, cellTallies: {}, source: 'local', migrationPending: false };
  }
  try {
    const { data, error } = await supabase.rpc('get_pokegrid_daily_stats', {
      p_date_key: dateKey,
    });
    if (error) {
      if (isMigrationMissingError(error)) {
        return { totalSubmissions: 0, cellTallies: {}, source: 'local', migrationPending: true };
      }
      throw error;
    }
    return {
      totalSubmissions: Number(data?.total_submissions || 0),
      cellTallies: data?.cell_tallies || {},
      source: 'supabase',
      migrationPending: false,
    };
  } catch {
    return { totalSubmissions: 0, cellTallies: {}, source: 'local', migrationPending: false };
  }
}

export async function submitDailyGridCompletion({
  dateKey = getUtcDateKey(),
  puzzleSeed,
  cells = [],
  guessesUsed = 0,
  solvedCount = 0,
  rarityScore = 900,
  isRegistered = false,
}) {
  const rewards = calculateGridRewards({ solvedCount, rarityScore, mode: 'daily' });
  const localStats = recordLocalGridStats({
    mode: 'daily',
    dateKey,
    solvedCount,
    rarityScore,
  });

  const cellPicks = cells.map((cell, idx) => ({
    cell_index: idx,
    pokemon_id: cell?.pokemon?.id ?? null,
    pokemon_name: cell?.pokemon?.display_name ?? null,
  }));

  if (isRegistered && isSupabaseConfigured() && supabase) {
    try {
      const { data, error } = await supabase.rpc('submit_pokegrid_daily_result', {
        p_date_key: dateKey,
        p_puzzle_seed: puzzleSeed,
        p_solved_count: solvedCount,
        p_guesses_used: guessesUsed,
        p_rarity_score: rarityScore,
        p_cell_picks: cellPicks,
        p_coins_reward: rewards.pokecoins,
      });

      if (error) {
        if (isMigrationMissingError(error)) {
          creditLocalPokeCoins(rewards.pokecoins);
          return {
            source: 'local',
            migrationPending: true,
            rewards,
            stats: localStats,
            communityStats: null,
          };
        }
        throw error;
      }

      return {
        source: 'supabase',
        migrationPending: false,
        rewards: {
          ...rewards,
          pokecoins: Number(data?.coins_credited ?? rewards.pokecoins),
        },
        stats: {
          ...localStats,
          currentStreak: Number(data?.current_streak ?? localStats.currentStreak),
          bestStreak: Number(data?.best_streak ?? localStats.bestStreak),
        },
        communityStats: data?.community_stats
          ? {
              totalSubmissions: Number(data.community_stats.total_submissions || 0),
              cellTallies: data.community_stats.cell_tallies || {},
            }
          : null,
      };
    } catch {
      creditLocalPokeCoins(rewards.pokecoins);
      return {
        source: 'local',
        migrationPending: false,
        rewards,
        stats: localStats,
        communityStats: null,
      };
    }
  }

  creditLocalPokeCoins(rewards.pokecoins);
  return {
    source: 'local',
    migrationPending: false,
    rewards,
    stats: localStats,
    communityStats: null,
  };
}

export function creditLocalBattlePokeCoins(coinsDelta) {
  creditLocalPokeCoins(coinsDelta);
}

// ============================================================================
// POKÉGRID ONLINE 1v1 MULTIPLAYER ROOMS (HONEST SUPABASE REALTIME — NEVER FAKED)
// ============================================================================

export async function createPokegridOnlineRoom({ modeId = 'normal_battle' } = {}) {
  if (!isSupabaseConfigured() || !supabase) {
    throw new Error('Online PokéGrid rooms require a connected Supabase backend.');
  }
  const { data, error } = await supabase.rpc('create_pokegrid_room', {
    p_mode_id: modeId === 'long_battle' ? 'long_battle' : 'normal_battle',
  });
  if (error) {
    if (isMigrationMissingError(error)) {
      throw new Error(
        'Online PokéGrid database migration (041_pokegrid_battle_modes.sql) has not been run in Supabase yet.'
      );
    }
    throw new Error(error.message || 'Unable to create Online PokéGrid room.');
  }
  return data;
}

export async function joinPokegridOnlineRoom(inviteCode) {
  const normalized = String(inviteCode || '').trim().toUpperCase();
  if (!normalized) {
    throw new Error('Please enter a valid GRID-XXXX room code.');
  }
  if (!isSupabaseConfigured() || !supabase) {
    throw new Error('Online PokéGrid rooms require a connected Supabase backend.');
  }
  const { data, error } = await supabase.rpc('join_pokegrid_room', {
    p_invite_code: normalized,
  });
  if (error) {
    if (isMigrationMissingError(error)) {
      throw new Error(
        'Online PokéGrid database migration (041_pokegrid_battle_modes.sql) has not been run in Supabase yet.'
      );
    }
    throw new Error(error.message || `No open PokéGrid room found for ${normalized}.`);
  }
  return data;
}

export async function startPokegridOnlineRoom(roomId) {
  if (!isSupabaseConfigured() || !supabase || !roomId) {
    throw new Error('Cannot start online room without an active Supabase connection.');
  }
  const { data, error } = await supabase.rpc('start_pokegrid_room', {
    p_room_id: roomId,
  });
  if (error) {
    throw new Error(error.message || 'Waiting for an opponent before starting.');
  }
  return data;
}

export async function fetchPokegridRoomSnapshot(roomId) {
  if (!isSupabaseConfigured() || !supabase || !roomId) return null;
  const [{ data: room }, { data: players }] = await Promise.all([
    supabase
      .from('pokegrid_rooms')
      .select('id, invite_code, host_id, mode, seed, total_rounds, max_players, status, winner_id, created_at, updated_at')
      .eq('id', roomId)
      .maybeSingle(),
    supabase
      .from('pokegrid_room_players')
      .select('room_id, player_id, display_name, avatar_key, current_round, solved_count, incorrect_count, score, finished, joined_at')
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

export async function submitPokegridRoomProgress({
  roomId,
  currentRound = 1,
  solvedCount = 0,
  incorrectCount = 0,
  score = 0,
  finished = false,
}) {
  if (!isSupabaseConfigured() || !supabase || !roomId) return null;
  const { data, error } = await supabase.rpc('submit_pokegrid_room_progress', {
    p_room_id: roomId,
    p_current_round: currentRound,
    p_solved_count: solvedCount,
    p_incorrect_count: incorrectCount,
    p_score: score,
    p_finished: finished,
  });
  if (error && !isMigrationMissingError(error)) {
    throw new Error(error.message);
  }
  return data || null;
}

export async function cancelPokegridOnlineRoom(roomId) {
  if (!isSupabaseConfigured() || !supabase || !roomId) return { cancelled: true };
  try {
    const { data } = await supabase.rpc('cancel_pokegrid_room', {
      p_room_id: roomId,
    });
    return data || { cancelled: true };
  } catch {
    return { cancelled: true };
  }
}

export function subscribePokegridRoom(roomId, onRefresh, onStatusChange = null) {
  if (!isSupabaseConfigured() || !supabase || !roomId) return () => {};
  const controller = createRealtimeRoom({
    client: supabase,
    mode: 'pokegrid',
    roomId,
    tables: [
      { table: 'pokegrid_rooms', filter: `id=eq.${roomId}` },
      { table: 'pokegrid_room_players', filter: `room_id=eq.${roomId}` },
    ],
    onPostgresChange: () => onRefresh?.(),
    onSnapshotResync: () => onRefresh?.(),
    onStatusChange: (state) => onStatusChange?.(state),
  });

  return () => controller.unsubscribe();
}
