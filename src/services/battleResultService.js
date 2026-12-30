import { simulateBattle } from '../battle/battleEngine.js';
import { fetchMultiplePokemonDetails } from './pokemonService.js';
import { isSupabaseConfigured, supabase } from './supabaseClient.js';

function assertSupabase() {
  if (!isSupabaseConfigured() || !supabase) {
    throw new Error(
      'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.'
    );
  }
  return supabase;
}

export function parseBattleError(error) {
  const raw = String(error?.message || error || 'Unexpected battle error');
  const match = raw.match(/^\[([A-Z0-9_]+)\]\s*(.*)$/);
  if (match) {
    return { code: match[1], message: match[2] || raw };
  }
  return { code: 'BATTLE_ERROR', message: raw };
}

export async function startOrGetRoomBattleMatch({ roomId, opponentId = null }) {
  const client = assertSupabase();
  const payload = { p_room_id: roomId };
  if (opponentId) payload.p_opponent_id = opponentId;

  const { data, error } = await client.rpc('start_room_battle_match', payload);
  if (error) {
    const parsed = parseBattleError(error);
    const err = new Error(parsed.message);
    err.code = parsed.code;
    throw err;
  }
  return data;
}

export async function fetchRoomBattleMatch(roomId) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('get_room_battle_match', {
    p_room_id: roomId,
  });
  if (error) {
    const parsed = parseBattleError(error);
    const err = new Error(parsed.message);
    err.code = parsed.code;
    throw err;
  }
  return data?.id ? data : null;
}

export async function persistRoomBattleResult({
  roomId,
  battleId,
  simulation,
}) {
  const client = assertSupabase();
  const report = simulation.finalReport;

  const { data, error } = await client.rpc('finalize_room_battle_match', {
    p_room_id: roomId,
    p_battle_id: battleId,
    p_winner_side: report.winnerSide,
    p_winner_player_id: report.winnerPlayerId || null,
    p_team_a_remaining: report.teamA.survivingCount,
    p_team_b_remaining: report.teamB.survivingCount,
    p_total_turns: report.totalTurns,
    p_events_log: simulation.events,
    p_final_report: report,
  });

  if (error) {
    const parsed = parseBattleError(error);
    const err = new Error(parsed.message);
    err.code = parsed.code;
    throw err;
  }
  return data;
}

/**
 * Hydrate team snapshots stored in `battle_matches` with real PokéAPI stats,
 * moves, abilities, and trainer metadata, then resolve or return deterministic battle output.
 */
export async function resolveAndHydrateRoomBattle({
  roomId,
  battleMatch,
  typeMatrix,
  walletsByPlayer = new Map(),
  membersByPlayer = new Map(),
}) {
  if (!battleMatch) return null;

  // Always prefer server-persisted events & report if already finalized
  if (battleMatch.status === 'completed' && battleMatch.final_report) {
    return {
      battleMatch,
      events: Array.isArray(battleMatch.events_log) ? battleMatch.events_log : [],
      finalReport: battleMatch.final_report,
    };
  }

  const snapA = Array.isArray(battleMatch.team_a_snapshot) ? battleMatch.team_a_snapshot : [];
  const snapB = Array.isArray(battleMatch.team_b_snapshot) ? battleMatch.team_b_snapshot : [];

  const allIds = [...snapA, ...snapB]
    .map((s) => Number(s.pokemon_id))
    .filter((n) => Number.isInteger(n) && n > 0);
  const details = await fetchMultiplePokemonDetails(allIds);
  const detailById = new Map(details.map((d) => [d.id, d]));

  const teamA = snapA.map((s) => ({
    slot_number: s.slot_number,
    pokemon_id: s.pokemon_id,
    pokemon: detailById.get(Number(s.pokemon_id)) || null,
  }));
  const teamB = snapB.map((s) => ({
    slot_number: s.slot_number,
    pokemon_id: s.pokemon_id,
    pokemon: detailById.get(Number(s.pokemon_id)) || null,
  }));

  const profileA =
    walletsByPlayer.get(battleMatch.team_a_player_id)?.player_profiles ||
    membersByPlayer.get(battleMatch.team_a_player_id)?.player_profiles ||
    {};
  const profileB =
    walletsByPlayer.get(battleMatch.team_b_player_id)?.player_profiles ||
    membersByPlayer.get(battleMatch.team_b_player_id)?.player_profiles ||
    {};

  const simulation = simulateBattle({
    teamA,
    teamB,
    teamAMeta: {
      playerId: battleMatch.team_a_player_id,
      trainerName: profileA.display_name || profileA.username || 'Host',
      avatarKey: profileA.avatar_key || 'pikachu',
      avatarUrl: profileA.avatar_url || null,
    },
    teamBMeta: {
      playerId: battleMatch.team_b_player_id,
      trainerName: profileB.display_name || profileB.username || 'Opponent',
      avatarKey: profileB.avatar_key || 'charizard',
      avatarUrl: profileB.avatar_url || null,
    },
    typeMatrix,
    seed: battleMatch.battle_seed,
  });

  const saved = await persistRoomBattleResult({
    roomId,
    battleId: battleMatch.id,
    simulation,
  });

  return {
    battleMatch: saved,
    events: Array.isArray(saved.events_log) ? saved.events_log : simulation.events,
    finalReport: saved.final_report || simulation.finalReport,
  };
}

export function subscribeToRoomBattle({ roomId, onUpdate, onStatusChange }) {
  const client = assertSupabase();
  let lastVersion = '';

  const channel = client
    .channel(`room-battle:${roomId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'battle_matches',
        filter: `room_id=eq.${roomId}`,
      },
      (payload) => {
        const rec = payload?.new || payload?.old || {};
        const key = `${payload?.eventType}:${rec.id || ''}:${rec.status || ''}:${rec.updated_at || ''}`;
        if (key === lastVersion) return;
        lastVersion = key;
        onUpdate?.(rec, payload);
      }
    )
    .subscribe((status) => {
      onStatusChange?.(status);
    });

  return () => {
    client.removeChannel(channel);
  };
}
