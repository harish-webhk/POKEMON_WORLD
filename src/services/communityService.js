import { createRealtimeRoom } from '../lib/realtimeRoom.ts';
import { getAvatarUrl } from '../data/avatars.js';
import { createArena2DRoom, joinArena2DRoom } from './arena2dService.js';
import { createPrivateRoom, joinRoomByCode } from './roomService.js';
import { createScaleRoom, joinScaleRoom } from './scaleService.js';
import { isSupabaseConfigured, supabase } from './supabaseClient.js';

export const COMMUNITY_GAME_MODES = [
  { id: 'pokedraft', label: 'PokéDraft', badge: 'In Game: PokéDraft' },
  { id: 'pokeauction', label: 'PokéAuction', badge: 'In Game: Auction' },
  { id: 'arena', label: 'Arena 3D', badge: 'In Game: Arena 3D' },
  { id: 'scale', label: 'Scale', badge: 'In Game: Scale' },
];

export function formatPartnerName(avatarKey = 'pikachu') {
  const clean = String(avatarKey || 'pikachu').trim().toLowerCase().replace(/-shiny$/i, '');
  if (!clean) return 'Pikachu';
  return clean
    .split('-')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function formatGameModeBadge(gameMode) {
  const found = COMMUNITY_GAME_MODES.find((m) => m.id === String(gameMode || '').toLowerCase());
  return found ? found.badge : 'In Game';
}

export function formatGameModeLabel(gameMode) {
  const found = COMMUNITY_GAME_MODES.find((m) => m.id === String(gameMode || '').toLowerCase());
  return found ? found.label : 'Match';
}

function isMigrationMissingError(error) {
  const msg = String(error?.message || error || '').toLowerCase();
  return (
    msg.includes('could not find the function') ||
    msg.includes('does not exist') ||
    msg.includes('42883') ||
    msg.includes('pgrst202')
  );
}

function assertSupabase() {
  if (!isSupabaseConfigured() || !supabase) {
    throw new Error('Supabase is not configured. Community features require Supabase.');
  }
  return supabase;
}

function normalizeTrainerRecord(row = {}) {
  return {
    trainerId: row.trainer_id,
    trainerCode: row.trainer_code || 'TRN-000000',
    username: row.username || null,
    displayName: row.display_name || row.username || 'Trainer',
    avatarKey: row.avatar_key || 'pikachu',
    avatarUrl: getAvatarUrl(row.avatar_key, row.avatar_url),
    partnerName: formatPartnerName(row.avatar_key),
    level: Number(row.level || 1),
    rankTitle: row.rank_title || 'Rookie Trainer',
    presenceStatus: row.presence_status || 'offline',
    currentGameMode: row.current_game_mode || null,
    isFriend: Boolean(row.is_friend),
    requestDirection: row.request_direction || null,
    pendingRequestId: row.pending_request_id || null,
    requestId: row.request_id || null,
    status: row.status || null,
    createdAt: row.created_at || null,
  };
}

export async function searchTrainers(query, limit = 12) {
  const clean = String(query || '').trim();
  if (!clean || !isSupabaseConfigured() || !supabase) {
    return { results: [], migrationPending: false };
  }

  const { data, error } = await supabase.rpc('search_public_trainers', {
    p_query: clean,
    p_limit: limit,
  });

  if (error) {
    if (isMigrationMissingError(error)) {
      return { results: [], migrationPending: true };
    }
    throw new Error(error.message);
  }

  return {
    results: (data || []).map(normalizeTrainerRecord),
    migrationPending: false,
  };
}

export async function fetchCommunitySocialBundle() {
  if (!isSupabaseConfigured() || !supabase) {
    return {
      friends: [],
      incomingRequests: [],
      outgoingRequests: [],
      incomingInvitations: [],
      migrationPending: false,
    };
  }

  const { data, error } = await supabase.rpc('get_community_social_bundle');
  if (error) {
    if (isMigrationMissingError(error)) {
      return {
        friends: [],
        incomingRequests: [],
        outgoingRequests: [],
        incomingInvitations: [],
        migrationPending: true,
      };
    }
    throw new Error(error.message);
  }

  return {
    friends: (data?.friends || []).map((row) => ({ ...normalizeTrainerRecord(row), isFriend: true })),
    incomingRequests: (data?.incoming_requests || []).map(normalizeTrainerRecord),
    outgoingRequests: (data?.outgoing_requests || []).map(normalizeTrainerRecord),
    incomingInvitations: (data?.incoming_invitations || []).map((inv) => ({
      invitationId: inv.invitation_id,
      senderId: inv.sender_id,
      senderUsername: inv.sender_username || null,
      senderDisplayName: inv.sender_display_name || inv.sender_username || 'Trainer',
      senderAvatarUrl: getAvatarUrl(inv.sender_avatar_key, inv.sender_avatar_url),
      gameMode: inv.game_mode,
      roomId: inv.room_id || null,
      roomCode: inv.room_code,
      status: inv.status,
      createdAt: inv.created_at,
    })),
    migrationPending: false,
  };
}

export async function sendFriendRequest(targetTrainerId) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('send_friend_request', {
    p_target_trainer_id: targetTrainerId,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function respondFriendRequest(requestId, action) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('respond_friend_request', {
    p_request_id: requestId,
    p_action: action,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function removeFriendship(friendId) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('remove_friendship', {
    p_friend_id: friendId,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function createAndSendGameInvitation({
  recipientId,
  gameMode = 'pokedraft',
  displayName = 'Trainer',
}) {
  const client = assertSupabase();
  const cleanMode = String(gameMode || 'pokedraft').toLowerCase();

  let room = null;
  if (cleanMode === 'pokedraft') {
    room = await createPrivateRoom({
      roomName: `${displayName}'s PokéDraft`,
      maxPlayers: 2,
      gameMode: 'draft',
    });
  } else if (cleanMode === 'pokeauction') {
    room = await createPrivateRoom({
      roomName: `${displayName}'s PokéAuction`,
      maxPlayers: 2,
      gameMode: 'auction',
    });
  } else if (cleanMode === 'arena') {
    room = await createArena2DRoom({
      roomName: `${displayName}'s Arena`,
    });
  } else if (cleanMode === 'scale') {
    room = await createScaleRoom({
      roomName: `${displayName}'s Scale`,
      maxPlayers: 2,
    });
  } else {
    throw new Error(`Unsupported game mode: ${gameMode}`);
  }

  const resolvedRoomObj = room?.room || room;
  const roomId = resolvedRoomObj?.id || room?.id || room?.room_id || null;
  const roomCode =
    resolvedRoomObj?.invite_code || room?.invite_code || room?.room_code || '';
  if (!roomCode) {
    throw new Error('Failed to create multiplayer room for invitation.');
  }

  const { data, error } = await client.rpc('send_game_invitation', {
    p_recipient_id: recipientId,
    p_game_mode: cleanMode,
    p_room_id: roomId,
    p_room_code: roomCode,
  });
  if (error) throw new Error(error.message);

  return {
    invitation: data,
    roomId,
    roomCode,
    gameMode: cleanMode,
    targetRoute:
      cleanMode === 'arena'
        ? 'arena-3d'
        : cleanMode === 'scale'
          ? 'scale'
          : 'lobby',
  };
}

export async function respondToGameInvitation(invitation, action) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('respond_game_invitation', {
    p_invitation_id: invitation.invitationId,
    p_action: action,
  });
  if (error) throw new Error(error.message);

  if (action !== 'accept') {
    return { ...data, targetRoute: null, roomId: null };
  }

  const mode = String(data?.game_mode || invitation.gameMode || 'pokedraft').toLowerCase();
  const code = data?.room_code || invitation.roomCode;

  if (mode === 'arena') {
    const joined = await joinArena2DRoom(code);
    return {
      ...data,
      targetRoute: 'arena-3d',
      roomId: joined?.id || joined?.room_id || data?.room_id || invitation.roomId,
    };
  }
  if (mode === 'scale') {
    const joined = await joinScaleRoom(code);
    const joinedRoom = joined?.room || joined;
    return {
      ...data,
      targetRoute: 'scale',
      roomId: joinedRoom?.id || joined?.room_id || data?.room_id || invitation.roomId,
    };
  }

  const joined = await joinRoomByCode(code);
  return {
    ...data,
    targetRoute: 'lobby',
    roomId: joined?.id || joined?.room_id || data?.room_id || invitation.roomId,
  };
}

export async function updateTrainerPresence(status = 'online', gameMode = null, roomCode = null) {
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

export async function fetchCommunityLeaderboard(category = 'top_trainers', limit = 10) {
  if (!isSupabaseConfigured() || !supabase) {
    return { entries: [], migrationPending: false };
  }

  const { data, error } = await supabase.rpc('get_community_leaderboard', {
    p_category: category,
    p_limit: limit,
  });

  if (error) {
    if (isMigrationMissingError(error)) {
      return { entries: [], migrationPending: true };
    }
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
      wins: Number(row.wins || 0),
      matchesPlayed: Number(row.matches_played || 0),
      winRate: Number(row.win_rate || 0),
      points: Number(row.points || 0),
    })),
    migrationPending: false,
  };
}

export async function fetchPublicTrainerProfile(identifier) {
  if (!isSupabaseConfigured() || !supabase || !identifier) {
    return null;
  }

  const { data, error } = await supabase.rpc('get_public_trainer_profile', {
    p_identifier: String(identifier).trim(),
  });

  if (error) {
    if (isMigrationMissingError(error)) return null;
    throw new Error(error.message);
  }
  if (!data) return null;

  return {
    trainerId: data.trainer_id,
    trainerCode: data.trainer_code,
    username: data.username,
    displayName: data.display_name || data.username || 'Trainer',
    avatarKey: data.avatar_key || 'pikachu',
    avatarUrl: getAvatarUrl(data.avatar_key, data.avatar_url),
    partnerName: formatPartnerName(data.avatar_key),
    createdAt: data.created_at,
    level: Number(data.level || 1),
    totalXp: Number(data.total_xp || 0),
    rankTitle: data.rank_title || 'Rookie Trainer',
    wins: Number(data.wins || 0),
    losses: Number(data.losses || 0),
    draws: Number(data.draws || 0),
    matchesPlayed: Number(data.matches_played || 0),
    pokedraftMatches: Number(data.pokedraft_matches || 0),
    pokeauctionWins: Number(data.pokeauction_wins || 0),
    arena2dMatches: Number(data.arena2d_matches || 0),
    collectionCount: Number(data.collection_count || 0),
    presenceStatus: data.presence_status || 'offline',
    currentGameMode: data.current_game_mode || null,
    isSelf: Boolean(data.is_self),
    isFriend: Boolean(data.is_friend),
    requestDirection: data.request_direction || null,
    pendingRequestId: data.pending_request_id || null,
    badges: Array.isArray(data.badges) ? data.badges : [],
  };
}

export async function reportTrainer(targetTrainerId, reason) {
  const client = assertSupabase();
  const { data, error } = await client.rpc('submit_player_report', {
    p_target_trainer_id: targetTrainerId,
    p_reason: reason,
  });
  if (error) throw new Error(error.message);
  return data;
}

export function subscribeCommunityRealtime(userId, onSocialChange) {
  if (!isSupabaseConfigured() || !supabase || !userId) {
    return () => {};
  }

  try {
    const controller = createRealtimeRoom({
      client: supabase,
      mode: 'community-social',
      roomId: userId,
      tables: [
        { table: 'friend_requests' },
        { table: 'friendships' },
        { table: 'game_invitations' },
        { table: 'trainer_presence' },
      ],
      onPostgresChange: (table) => onSocialChange?.(table),
      onSnapshotResync: () => onSocialChange?.('resync'),
    });

    return () => controller.unsubscribe();
  } catch {
    return () => {};
  }
}
