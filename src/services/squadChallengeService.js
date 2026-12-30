import { isSupabaseConfigured, supabase } from './supabaseClient.js';

const LOCAL_SQUAD_CHALLENGE_HISTORY_KEY = 'pda_squad_battle_history_v1';

function readLocalHistory() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_SQUAD_CHALLENGE_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalHistory(rows) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      LOCAL_SQUAD_CHALLENGE_HISTORY_KEY,
      JSON.stringify((rows || []).slice(0, 30))
    );
  } catch {
    // Ignore storage quota issues
  }
}

function normalizePublicMember(row, idx = 0) {
  const speciesId = Number(row?.species_id || row?.pokemon_id || 25);
  const isShiny = Boolean(row?.is_shiny);
  const fallbackArt = isShiny
    ? `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/shiny/${speciesId}.png`
    : `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${speciesId}.png`;
  return {
    id: row?.id || `pub-${speciesId}-${idx}`,
    pokemon_id: Number(row?.pokemon_id || speciesId),
    species_id: speciesId,
    name: row?.name || String(row?.display_name || `pokemon-${speciesId}`).toLowerCase(),
    display_name: row?.display_name || `Pokémon #${speciesId}`,
    nickname: row?.nickname || null,
    primary_type: String(row?.primary_type || 'normal').toLowerCase(),
    secondary_type: row?.secondary_type ? String(row.secondary_type).toLowerCase() : null,
    cp: Number(row?.cp || 500),
    level: Number(row?.level || 20),
    is_shiny: isShiny,
    is_fusion: Boolean(row?.is_fusion),
    artwork_url: row?.artwork_url || fallbackArt,
    squad_slot: Number(row?.squad_slot ?? idx + 1),
  };
}

/**
 * Fetches another trainer's public 6-Pokémon Active Squad via the safe
 * `get_public_trainer_active_squad` SECURITY DEFINER RPC (migration 046).
 */
export async function fetchPublicTrainerActiveSquad(userId) {
  if (!userId || !isSupabaseConfigured() || !supabase) {
    return { squad: [], squadPower: 0, migrationPending: false };
  }

  try {
    const { data, error } = await supabase.rpc('get_public_trainer_active_squad', {
      p_user_id: userId,
    });
    if (error) {
      const msg = String(error.message || '').toLowerCase();
      const migrationPending = msg.includes('does not exist') || msg.includes('schema cache');
      return { squad: [], squadPower: 0, migrationPending };
    }
    const squad = (Array.isArray(data) ? data : []).map((row, idx) =>
      normalizePublicMember(row, idx)
    );
    const squadPower = squad.reduce((sum, m) => sum + Number(m.cp || 0), 0);
    return { squad, squadPower, migrationPending: false };
  } catch {
    return { squad: [], squadPower: 0, migrationPending: false };
  }
}

/**
 * Fetches featured Community Hub trainers who have built an Active Squad,
 * ordered by total Squad Power so any player can inspect or challenge their team.
 */
export async function fetchCommunityFeaturedSquads(limit = 8) {
  if (!isSupabaseConfigured() || !supabase) {
    return { squads: [], migrationPending: false };
  }

  try {
    const { data, error } = await supabase.rpc('get_community_featured_squads', {
      p_limit: limit,
    });
    if (error) {
      const msg = String(error.message || '').toLowerCase();
      const migrationPending = msg.includes('does not exist') || msg.includes('schema cache');
      return { squads: [], migrationPending };
    }

    const squads = (Array.isArray(data) ? data : []).map((row) => {
      const members = (Array.isArray(row.squad_members) ? row.squad_members : [])
        .slice(0, 6)
        .map((m, idx) => normalizePublicMember(m, idx));
      return {
        trainerId: row.trainer_id,
        displayName: row.display_name || 'Trainer',
        username: row.username || null,
        avatarKey: row.avatar_key || 'pikachu',
        avatarUrl: row.avatar_url || null,
        level: Number(row.trainer_level || 1),
        squadCount: members.length,
        squadPower: Number(row.squad_power || members.reduce((s, m) => s + m.cp, 0)),
        squad: members,
      };
    });

    return { squads, migrationPending: false };
  } catch {
    return { squads: [], migrationPending: false };
  }
}

/**
 * Persists a completed Squad vs. Squad Challenge match to localStorage and
 * Supabase `public.squad_battle_challenges` when signed in.
 */
export async function recordSquadChallengeResult({
  userId = null,
  isRegistered = false,
  opponentUserId = null,
  result,
}) {
  if (!result) return null;

  const entry = {
    id: `sbc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    opponent_user_id: opponentUserId || null,
    opponent_key: result.opponentKey || 'custom',
    opponent_name: result.opponentName || 'Rival Squad',
    opponent_type: result.opponentType || 'boss',
    player_squad_power: Number(result.playerSquadPower || 0),
    opponent_squad_power: Number(result.opponentSquadPower || 0),
    player_remaining: Number(result.playerRemaining || 0),
    opponent_remaining: Number(result.opponentRemaining || 0),
    winner: result.winner === 'player' ? 'player' : 'opponent',
    coins_earned: Number(result.coinsEarned || 0),
    xp_earned: Number(result.xpEarned || 0),
    created_at: new Date().toISOString(),
  };

  const nextLocal = [entry, ...readLocalHistory()].slice(0, 30);
  writeLocalHistory(nextLocal);

  if (isRegistered && userId && isSupabaseConfigured() && supabase) {
    try {
      await supabase.from('squad_battle_challenges').insert({
        challenger_id: userId,
        opponent_user_id: opponentUserId || null,
        opponent_key: entry.opponent_key,
        opponent_name: entry.opponent_name,
        opponent_type: entry.opponent_type,
        player_squad_power: entry.player_squad_power,
        opponent_squad_power: entry.opponent_squad_power,
        player_remaining: entry.player_remaining,
        opponent_remaining: entry.opponent_remaining,
        winner: entry.winner,
        coins_earned: entry.coins_earned,
        xp_earned: entry.xp_earned,
        summary: {
          turns: Array.isArray(result.turns) ? result.turns.length : 0,
        },
      });
    } catch {
      // Non-blocking fallback if migration 046 not yet applied
    }
  }

  return entry;
}

export async function loadSquadChallengeHistory({ userId = null, isRegistered = false, limit = 15 } = {}) {
  const localRows = readLocalHistory();
  if (!isRegistered || !userId || !isSupabaseConfigured() || !supabase) {
    return localRows.slice(0, limit);
  }
  try {
    const { data, error } = await supabase
      .from('squad_battle_challenges')
      .select('*')
      .eq('challenger_id', userId)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error || !Array.isArray(data) || data.length === 0) {
      return localRows.slice(0, limit);
    }
    return data;
  } catch {
    return localRows.slice(0, limit);
  }
}
