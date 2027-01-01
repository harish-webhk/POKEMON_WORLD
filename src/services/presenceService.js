import { isSupabaseConfigured, supabase } from './supabaseClient.js';

/**
 * Lightweight standalone presence heartbeat so App.jsx never pulls
 * communityService + arena/scale/room engines into the initial homepage bundle.
 */
export async function updateTrainerPresence(
  status = 'online',
  gameMode = null,
  roomCode = null
) {
  if (!isSupabaseConfigured() || !supabase) return { ok: false };
  try {
    const { data, error } = await supabase.rpc('upsert_trainer_presence', {
      p_status: status,
      p_game_mode: gameMode,
      p_room_code: roomCode,
    });
    if (error) return { ok: false };
    return data || { ok: true };
  } catch {
    return { ok: false };
  }
}

/** Trainers whose 35-second heartbeat arrived in the last two minutes, or null if unknown. */
export async function fetchOnlineTrainerCount() {
  if (!isSupabaseConfigured() || !supabase) return null;
  try {
    const { count, error } = await supabase
      .from('trainer_presence')
      .select('trainer_id', { count: 'exact', head: true })
      .neq('status', 'offline')
      .gte('last_seen_at', new Date(Date.now() - 120000).toISOString());
    return error || typeof count !== 'number' ? null : count;
  } catch {
    return null;
  }
}
