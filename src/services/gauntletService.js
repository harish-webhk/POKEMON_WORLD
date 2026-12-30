import { getAvatarUrl } from '../data/avatars.js';
import { fetchMultiplePokemonDetails } from './pokemonService.js';
import { createRealtimeRoom } from '../lib/realtimeRoom.ts';
import { isSupabaseConfigured, supabase } from './supabaseClient.js';
import { loadLocalGymBadges, saveLocalGymBadge } from '../gauntlet/gauntletEngine.js';

function isMigrationMissingError(error) {
  const msg = String(error?.message || error || '').toLowerCase();
  return (
    msg.includes('could not find the function') ||
    msg.includes('does not exist') ||
    msg.includes('42883') ||
    msg.includes('pgrst202')
  );
}

function buildFallbackPokemonDetail(pokemonId) {
  const id = Number(pokemonId) || 25;
  return {
    id,
    species_id: id,
    name: `pokemon-${id}`,
    display_name: `Pokémon #${id}`,
    primary_type: 'normal',
    secondary_type: null,
    base_stat_total: 480,
    official_artwork_url: `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png`,
    front_default_sprite: `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${id}.png`,
    pokemon_stats: {
      hp: 80,
      attack: 85,
      defense: 75,
      special_attack: 85,
      special_defense: 75,
      speed: 80,
      base_stat_total: 480,
    },
    pokemon_abilities: [],
    pokemon_moves: [],
  };
}

export async function hydratePokemonEntriesByIds(pokemonIds = []) {
  const uniqueIds = Array.from(
    new Set((pokemonIds || []).map(Number).filter((n) => Number.isInteger(n) && n > 0))
  );
  if (!uniqueIds.length) return [];

  let details = [];
  if (isSupabaseConfigured()) {
    try {
      details = await fetchMultiplePokemonDetails(uniqueIds);
    } catch {
      details = [];
    }
  }
  const byId = new Map((details || []).map((d) => [Number(d.id), d]));
  return uniqueIds.map((id, idx) => {
    const pokemon = byId.get(id) || buildFallbackPokemonDetail(id);
    return {
      slot_number: idx + 1,
      pokemon_id: pokemon.id,
      pokemon,
    };
  });
}

export async function recordGauntletStageClear({
  runId,
  seed,
  stageIndex,
  badgeKey = null,
  score = 0,
  elapsedSeconds = 0,
  isChampion = false,
  teamSnapshot = [],
  raceRoomId = null,
  isRegistered = false,
}) {
  if (badgeKey) {
    saveLocalGymBadge(badgeKey, stageIndex);
  }
  if (isChampion || stageIndex >= 13) {
    saveLocalGymBadge('champion_crown', 13);
  }

  if (!isRegistered || !isSupabaseConfigured() || !supabase) {
    return { synced: false, localOnly: true };
  }

  const { data, error } = await supabase.rpc('record_gauntlet_stage_clear', {
    p_run_id: runId,
    p_seed: seed,
    p_stage_index: stageIndex,
    p_badge_key: badgeKey,
    p_score: score,
    p_elapsed_seconds: elapsedSeconds,
    p_is_champion: isChampion,
    p_team_snapshot: teamSnapshot,
    p_race_room_id: raceRoomId,
  });

  if (error) {
    if (isMigrationMissingError(error)) {
      return { synced: false, migrationPending: true };
    }
    throw new Error(error.message);
  }
  return { synced: true, data };
}

export async function recordGauntletRunFailed({
  runId,
  stageIndex,
  score = 0,
  elapsedSeconds = 0,
  raceRoomId = null,
  isRegistered = false,
}) {
  if (!isRegistered || !isSupabaseConfigured() || !supabase) {
    return { synced: false };
  }

  const { data, error } = await supabase.rpc('record_gauntlet_run_failed', {
    p_run_id: runId,
    p_stage_index: stageIndex,
    p_score: score,
    p_elapsed_seconds: elapsedSeconds,
    p_race_room_id: raceRoomId,
  });

  if (error) {
    if (isMigrationMissingError(error)) return { synced: false, migrationPending: true };
    throw new Error(error.message);
  }
  return { synced: true, data };
}

export async function fetchTrainerGymBadges(trainerId = null, { includeLocalFallback = false } = {}) {
  const localBadges = includeLocalFallback ? loadLocalGymBadges() : [];
  if (!isSupabaseConfigured() || !supabase) {
    return localBadges;
  }

  try {
    const { data, error } = await supabase.rpc('get_trainer_gym_badges', {
      p_trainer_id: trainerId || null,
    });
    if (error) {
      return localBadges;
    }
    const merged = new Map();
    for (const b of localBadges) merged.set(b.badge_key, b);
    for (const b of data || []) merged.set(b.badge_key, b);
    return Array.from(merged.values()).sort((a, b) => Number(a.stage_index) - Number(b.stage_index));
  } catch {
    return localBadges;
  }
}

export async function createGauntletRaceRoom(seed = null) {
  if (!isSupabaseConfigured() || !supabase) {
    throw new Error('Online Gauntlet Race requires Supabase authentication.');
  }
  const { data, error } = await supabase.rpc('create_gauntlet_race_room', {
    p_seed: seed,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function joinGauntletRaceRoom(inviteCode) {
  if (!isSupabaseConfigured() || !supabase) {
    throw new Error('Online Gauntlet Race requires Supabase authentication.');
  }
  const { data, error } = await supabase.rpc('join_gauntlet_race_room', {
    p_invite_code: String(inviteCode || '').trim().toUpperCase(),
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function fetchGauntletRaceRoom(roomId) {
  if (!isSupabaseConfigured() || !supabase || !roomId) return null;
  const { data, error } = await supabase
    .from('gauntlet_race_rooms')
    .select('*')
    .eq('id', roomId)
    .maybeSingle();
  if (error) return null;
  return data;
}

export function subscribeGauntletRaceRoom(roomId, onUpdate) {
  if (!isSupabaseConfigured() || !supabase || !roomId) return () => {};
  try {
    const controller = createRealtimeRoom({
      client: supabase,
      mode: 'gauntlet-race',
      roomId,
      tables: [{ table: 'gauntlet_race_rooms', filter: `id=eq.${roomId}` }],
      onPostgresChange: (_table, payload) => {
        if (payload?.new) onUpdate?.(payload.new);
      },
      onSnapshotResync: () => {
        fetchGauntletRaceRoom(roomId)
          .then((row) => {
            if (row) onUpdate?.(row);
          })
          .catch(() => {});
      },
    });
    return () => controller.unsubscribe();
  } catch {
    return () => {};
  }
}

export async function fetchGauntletLeaderboard(limit = 10) {
  if (!isSupabaseConfigured() || !supabase) {
    return { entries: [], migrationPending: false };
  }
  const { data, error } = await supabase.rpc('get_gauntlet_leaderboard', {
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
      badgesCount: Number(row.badges_count || 0),
      bestStage: Number(row.best_stage || 0),
      bestScore: Number(row.best_score || 0),
      championClears: Number(row.champion_clears || 0),
    })),
    migrationPending: false,
  };
}
