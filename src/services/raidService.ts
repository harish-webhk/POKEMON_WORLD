/**
 * PokéRaid — Supabase Service, Atomic RPC Wrappers & Squad Snapshot Hydrator
 */

import { isSupabaseConfigured, supabase } from './supabaseClient.js';
import { computeArena3DMaxHp, hydrateArena4MoveKit } from '../lib/arenaMoveHydrator.ts';
import {
  getRaidBoss,
  getRaidScalingForMode,
  type RaidArenaThemeId,
  type RaidScaleMode,
  type RaidTierNumber,
} from '../data/raidBosses.ts';
import { invalidateOwnedPokemonCache } from '../utils/unifiedCollection.js';

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRaidRoomCode(): string {
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    const idx = Math.floor(Math.random() * ROOM_CODE_ALPHABET.length);
    code += ROOM_CODE_ALPHABET[idx];
  }
  return code;
}

export interface RaidMoveSnapshot {
  id: string | number;
  name: string;
  display_name: string;
  type_name: string;
  damage_class: 'physical' | 'special' | 'status';
  power: number;
  cooldownDurationMs: number;
  slotIndex: number;
  keyHint: 'I' | 'J' | 'K' | 'L';
}

export interface RaidPokemonSnapshot {
  ownedId: string;
  speciesId: number;
  pokemonId: number;
  name: string;
  displayName: string;
  isShiny: boolean;
  isFusion: boolean;
  level: number;
  cp: number;
  maxHp: number;
  types: string[];
  artworkUrl: string;
  moves: RaidMoveSnapshot[];
}

export interface RaidRoomRecord {
  id: string;
  room_code: string;
  host_id: string;
  boss_id: string;
  arena_theme: RaidArenaThemeId;
  scale_mode?: RaidScaleMode;
  boss_tier?: RaidTierNumber;
  shield_phase?: number;
  ai_fill_enabled?: boolean;
  ai_slots_json?: any[];
  is_daily_featured?: boolean;
  clear_duration_ms?: number | null;
  status: 'waiting' | 'starting' | 'active' | 'completed' | 'failed' | 'cancelled';
  party_size: number;
  boss_raid_cp: number | null;
  boss_max_hp: number | null;
  boss_current_hp: number | null;
  reward_cp: number | null;
  reward_level: number | null;
  timer_seconds: number | null;
  started_at: string | null;
  ends_at: string | null;
  completed_at: string | null;
  winner_user_id: string | null;
  version: number;
  isPractice?: boolean;
}

export interface RaidParticipantRecord {
  id: string;
  raid_id: string;
  user_id: string;
  slot_index: number;
  display_name: string;
  is_ready: boolean;
  squad_json: RaidPokemonSnapshot[];
  damage_dealt: number;
  perfect_dodges: number;
  damage_taken: number;
  fainted_count: number;
  shield_damage?: number;
  team_revives?: number;
  times_revived?: number;
  sync_bursts_triggered?: number;
  is_cpu?: boolean;
  reward_granted: boolean;
  reward_is_shiny: boolean;
}

export interface RaidParticipantBattleStats {
  userId: string;
  damageDealt: number;
  perfectDodges: number;
  damageTaken: number;
  faintedCount: number;
  shieldDamage?: number;
  teamRevives?: number;
  timesRevived?: number;
  syncBurstsTriggered?: number;
  isCpu?: boolean;
}

export interface RaidStreakStats {
  current_streak: number;
  best_streak: number;
  last_clear_utc_date: string | null;
  total_clears: number;
  total_shield_breaks: number;
  total_revives: number;
  total_perfect_dodges: number;
  tier6_clears: number;
  fastest_clear_ms: number | null;
}

export interface RaidHistoryEntry {
  raidId: string;
  bossId: string;
  bossTier: number;
  partySize: number;
  aiAssisted: boolean;
  status: 'completed' | 'failed';
  completedAt: string | null;
  clearDurationMs: number | null;
  rewardCp: number;
  rewardIsShiny: boolean;
  damageDealt: number;
  shieldDamage: number;
  teamRevives: number;
}

/**
 * Converts up to 3 owned PokéBox entries into validated, move-hydrated
 * RaidPokemonSnapshots ready for 3D combat and JSONB storage.
 */
export function buildRaidSquadSnapshotFromOwned(ownedEntries: any[]): RaidPokemonSnapshot[] {
  const safeList = Array.isArray(ownedEntries) ? ownedEntries.slice(0, 3) : [];
  return safeList
    .filter(Boolean)
    .map((mon, idx) => {
      const pid = Number(mon.pokemon_id || mon.species_id || 25);
      const sid = Number(mon.species_id || pid || 25);
      const types = [mon.primary_type || 'normal', mon.secondary_type]
        .filter(Boolean)
        .map((t) => String(t).toLowerCase());
      const hydrated = hydrateArena4MoveKit(mon, Array.isArray(mon.moves) ? mon.moves : [], 90);
      const maxHp = computeArena3DMaxHp(mon, mon);
      const artworkUrl =
        mon.artwork_url ||
        (mon.is_shiny
          ? `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/shiny/${pid}.png`
          : `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${pid}.png`);

      return {
        ownedId: String(mon.id || `raid-mon-${pid}-${idx}`),
        speciesId: sid,
        pokemonId: pid,
        name: String(mon.name || mon.display_name || `pokemon-${pid}`).toLowerCase(),
        displayName: String(mon.nickname || mon.display_name || mon.name || `Pokémon #${pid}`),
        isShiny: Boolean(mon.is_shiny),
        isFusion: Boolean(mon.is_fusion),
        level: Math.min(100, Math.max(1, Number(mon.level || 35))),
        cp: Math.max(100, Math.round(Number(mon.cp || 900))),
        maxHp,
        types: types.length > 0 ? types : ['normal'],
        artworkUrl,
        moves: hydrated.map((m) => ({
          id: m.id,
          name: m.name,
          display_name: m.display_name,
          type_name: m.type_name,
          damage_class: m.damage_class,
          power: m.power,
          cooldownDurationMs: m.cooldownDurationMs,
          slotIndex: m.slotIndex,
          keyHint: m.keyHint,
        })),
      };
    });
}

function parseRpcError(err: any, fallback: string): Error {
  const raw = String(err?.message || err || fallback);
  const clean = raw.replace(/^\[[A-Z0-9_]+\]\s*/, '').trim();
  const out = new Error(clean || fallback);
  if (err?.code) (out as any).code = err.code;
  return out;
}

export async function createRaidRoom({
  hostId,
  displayName,
  squad,
  bossId = 'solgaleo',
  arenaTheme,
  scaleMode = 'auto',
}: {
  hostId: string;
  displayName: string;
  squad: RaidPokemonSnapshot[];
  bossId?: string;
  arenaTheme?: RaidArenaThemeId;
  scaleMode?: RaidScaleMode;
}): Promise<{ room: RaidRoomRecord; participant: RaidParticipantRecord }> {
  if (!isSupabaseConfigured() || !supabase) {
    throw new Error('Online PokéRaid requires Supabase connection. Use Solo Practice to test offline.');
  }
  const boss = getRaidBoss(bossId);
  const scaling = getRaidScalingForMode(2, boss.baseTier, scaleMode);

  let createdRoom: RaidRoomRecord | null = null;
  let lastError: any = null;

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const code = generateRaidRoomCode();
    const { data, error } = await supabase
      .from('raid_rooms')
      .insert({
        room_code: code,
        host_id: hostId,
        boss_id: boss.id,
        arena_theme: arenaTheme || boss.defaultArenaTheme,
        scale_mode: scaleMode,
        boss_tier: scaling.effectiveTier,
        status: 'waiting',
        party_size: 2,
        boss_raid_cp: scaling.bossRaidCp,
        boss_max_hp: scaling.bossMaxHp,
        boss_current_hp: scaling.bossMaxHp,
        reward_cp: scaling.rewardCp,
        reward_level: scaling.rewardLevel,
        timer_seconds: scaling.timerSeconds,
      })
      .select()
      .single();

    if (!error && data) {
      createdRoom = data as RaidRoomRecord;
      break;
    }
    lastError = error;
    if (!String(error?.message || '').toLowerCase().includes('duplicate')) {
      break;
    }
  }

  if (!createdRoom) {
    throw parseRpcError(lastError, 'Could not create PokéRaid room.');
  }

  // Seat host atomically into slot 0 via join_raid_room RPC
  const joinRes = await joinRaidRoomByCode({
    roomCode: createdRoom.room_code,
    displayName,
    squad,
  });

  // Mark host ready by default
  await setRaidParticipantReady({
    raidId: createdRoom.id,
    userId: hostId,
    isReady: true,
  });

  return {
    room: joinRes.room,
    participant: { ...joinRes.participant, is_ready: true },
  };
}

export async function joinRaidRoomByCode({
  roomCode,
  displayName,
  squad = [],
}: {
  roomCode: string;
  displayName: string;
  squad?: RaidPokemonSnapshot[];
}): Promise<{ room: RaidRoomRecord; participant: RaidParticipantRecord; alreadyJoined: boolean }> {
  if (!isSupabaseConfigured() || !supabase) {
    throw new Error('Supabase is not configured.');
  }
  const cleanCode = String(roomCode || '').trim().toUpperCase();
  if (cleanCode.length < 4) {
    throw new Error('Enter a valid 6-character Raid Room Code.');
  }

  const { data, error } = await supabase.rpc('join_raid_room', {
    p_room_code: cleanCode,
    p_display_name: displayName || 'Trainer',
    p_squad: squad,
  });

  if (error || !data?.room) {
    throw parseRpcError(error, 'Unable to join PokéRaid room.');
  }

  return {
    room: data.room as RaidRoomRecord,
    participant: data.participant as RaidParticipantRecord,
    alreadyJoined: Boolean(data.already_joined),
  };
}

export async function fetchRaidSnapshot(
  raidIdOrCode: string
): Promise<{ room: RaidRoomRecord | null; participants: RaidParticipantRecord[] }> {
  if (!isSupabaseConfigured() || !supabase || !raidIdOrCode) {
    return { room: null, participants: [] };
  }
  const clean = String(raidIdOrCode).trim();
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clean);

  const roomQuery = isUuid
    ? supabase.from('raid_rooms').select('*').eq('id', clean).maybeSingle()
    : supabase.from('raid_rooms').select('*').eq('room_code', clean.toUpperCase()).maybeSingle();

  const { data: room, error: roomErr } = await roomQuery;
  if (roomErr || !room) {
    return { room: null, participants: [] };
  }

  const { data: participants } = await supabase
    .from('raid_participants')
    .select('*')
    .eq('raid_id', room.id)
    .order('slot_index', { ascending: true });

  return {
    room: room as RaidRoomRecord,
    participants: (Array.isArray(participants) ? participants : []) as RaidParticipantRecord[],
  };
}

export async function updateRaidParticipantSquad({
  raidId,
  userId,
  squad,
}: {
  raidId: string;
  userId: string;
  squad: RaidPokemonSnapshot[];
}): Promise<void> {
  if (!isSupabaseConfigured() || !supabase) return;
  const { error } = await supabase
    .from('raid_participants')
    .update({ squad_json: squad, updated_at: new Date().toISOString() })
    .eq('raid_id', raidId)
    .eq('user_id', userId);
  if (error) {
    console.error('[PokeRaid] updateRaidParticipantSquad failed:', error);
    throw parseRpcError(error, 'Could not save raid squad.');
  }
}

export async function setRaidParticipantReady({
  raidId,
  userId,
  isReady,
}: {
  raidId: string;
  userId: string;
  isReady: boolean;
}): Promise<void> {
  if (!isSupabaseConfigured() || !supabase) return;
  const { error } = await supabase
    .from('raid_participants')
    .update({ is_ready: Boolean(isReady), updated_at: new Date().toISOString() })
    .eq('raid_id', raidId)
    .eq('user_id', userId);
  if (error) {
    console.error('[PokeRaid] setRaidParticipantReady failed:', error);
    throw parseRpcError(error, 'Could not update ready status.');
  }
}

export async function updateRaidLobbySettings({
  raidId,
  arenaTheme,
  bossId,
  scaleMode,
  bossTier,
  aiFillEnabled,
  aiSlotsJson,
}: {
  raidId: string;
  arenaTheme?: RaidArenaThemeId;
  bossId?: string;
  scaleMode?: RaidScaleMode;
  bossTier?: RaidTierNumber;
  aiFillEnabled?: boolean;
  aiSlotsJson?: any[];
}): Promise<void> {
  if (!isSupabaseConfigured() || !supabase) return;
  const patch: Record<string, any> = { updated_at: new Date().toISOString() };
  if (arenaTheme) patch.arena_theme = arenaTheme;
  if (bossId) patch.boss_id = bossId;
  if (scaleMode) patch.scale_mode = scaleMode;
  if (bossTier) patch.boss_tier = bossTier;
  if (typeof aiFillEnabled === 'boolean') patch.ai_fill_enabled = aiFillEnabled;
  if (Array.isArray(aiSlotsJson)) patch.ai_slots_json = aiSlotsJson;
  const { error } = await supabase.from('raid_rooms').update(patch).eq('id', raidId);
  if (error) {
    console.error('[PokeRaid] updateRaidLobbySettings failed:', error);
  }
}

export async function startRaidBattleRpc(
  raidId: string
): Promise<{ room: RaidRoomRecord; participants: RaidParticipantRecord[] }> {
  if (!isSupabaseConfigured() || !supabase) {
    throw new Error('Supabase is not configured.');
  }
  const { data, error } = await supabase.rpc('start_raid_battle', {
    p_raid_id: raidId,
  });
  if (error || !data?.room) {
    throw parseRpcError(error, 'Could not start PokéRaid battle.');
  }
  return {
    room: data.room as RaidRoomRecord,
    participants: (Array.isArray(data.participants) ? data.participants : []) as RaidParticipantRecord[],
  };
}

export async function completeRaidBattleRpc({
  raidId,
  outcome,
  lastHitUserId,
  stats,
  clearDurationMs,
  currentUserId,
}: {
  raidId: string;
  outcome: 'victory' | 'defeat';
  lastHitUserId?: string | null;
  stats: RaidParticipantBattleStats[];
  clearDurationMs?: number | null;
  currentUserId?: string | null;
}): Promise<{
  room: RaidRoomRecord;
  participants: RaidParticipantRecord[];
  duplicate: boolean;
}> {
  if (!isSupabaseConfigured() || !supabase) {
    throw new Error('Supabase is not configured.');
  }
  const realStats = stats.filter((s) => !s.isCpu);
  const { data, error } = await supabase.rpc('complete_raid_battle', {
    p_raid_id: raidId,
    p_outcome: outcome,
    p_last_hit_user_id: lastHitUserId && !String(lastHitUserId).startsWith('cpu-') ? lastHitUserId : null,
    p_stats: realStats,
    p_clear_duration_ms: clearDurationMs ? Math.max(1000, Math.round(clearDurationMs)) : null,
  });
  if (error || !data?.room) {
    console.error('[PokeRaid] complete_raid_battle failed:', error);
    throw parseRpcError(error, 'Could not finalize raid rewards.');
  }
  if (outcome === 'victory') {
    invalidateOwnedPokemonCache(currentUserId || null);
  }
  return {
    room: data.room as RaidRoomRecord,
    participants: (Array.isArray(data.participants) ? data.participants : []) as RaidParticipantRecord[],
    duplicate: Boolean(data.duplicate),
  };
}

const RAID_GRANTED_RUNS_KEY = 'poke_legends_raid_granted_runs_v1';
const LOCAL_CAUGHT_STORAGE_KEY = 'pda_caught_pokemon_storage_v1';
const LOCAL_INVENTORY_KEY = 'pda_catch_inventory_v1';
const RAID_CONSOLATION_RUNS_KEY = 'poke_legends_raid_consolation_runs_v1';

/**
 * Idempotent Auto-Grant Helper (NO Pokéball catch mini-game!)
 * Ensures every eligible participant who dealt damage receives the shrunk normalized
 * boss directly in My Pokémon storage (`public.caught_pokemon` + real `pda_caught_pokemon_storage_v1`
 * localStorage fallback + `3× Rare Candy` & `1× Golden Razz Berry`), guarded strictly by `raidRunId`
 * so reconnects/retries never double-grant.
 */
export async function persistLocalOrPracticeRaidGrant({
  raidRunId,
  userId,
  bossId,
  rewardCp,
  rewardLevel,
  coinsReward = 2500,
  xpReward = 500,
  isPractice = false,
  isRegistered = false,
}: {
  raidRunId: string;
  userId: string;
  bossId: string;
  rewardCp: number;
  rewardLevel: number;
  coinsReward?: number;
  xpReward?: number;
  isPractice?: boolean;
  isRegistered?: boolean;
}): Promise<{ granted: boolean; duplicate: boolean; isShiny: boolean }> {
  const safeRunKey = `raid:${raidRunId}:${userId}`;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(RAID_GRANTED_RUNS_KEY);
      const grantedSet = new Set<string>(raw ? JSON.parse(raw) : []);
      if (grantedSet.has(safeRunKey)) {
        return { granted: true, duplicate: true, isShiny: false };
      }
      grantedSet.add(safeRunKey);
      window.localStorage.setItem(RAID_GRANTED_RUNS_KEY, JSON.stringify([...grantedSet].slice(-120)));
    }
  } catch {
    // Non-fatal
  }

  const boss = getRaidBoss(bossId);
  const isShiny = Math.random() < 1 / 64;
  const artworkUrl = isShiny ? boss.shinyArtworkUrl : boss.artworkUrl;
  const tags = isPractice ? ['raid', 'practice', boss.id] : ['raid', `tier-${boss.baseTier}`, boss.id];

  // Award 3× Rare Candy & 1× Golden Razz Berry to local inventory cleanly
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const invRaw = window.localStorage.getItem(LOCAL_INVENTORY_KEY);
      const inv = invRaw ? JSON.parse(invRaw) : {};
      inv['rare-candy'] = Number(inv['rare-candy'] || 0) + 3;
      inv['golden-razz-berry'] = Number(inv['golden-razz-berry'] || 0) + 1;
      window.localStorage.setItem(LOCAL_INVENTORY_KEY, JSON.stringify(inv));
    }
  } catch {
    // Ignore
  }

  // Persist to Supabase `public.caught_pokemon` when authenticated & configured
  if (isRegistered && userId && isSupabaseConfigured() && supabase) {
    try {
      await supabase
        .from('caught_pokemon')
        .upsert(
          {
            user_id: userId,
            pokemon_id: boss.dexId,
            species_id: boss.speciesId,
            name: boss.name,
            display_name: boss.displayName,
            primary_type: boss.types[0],
            secondary_type: boss.types[1] || null,
            artwork_url: artworkUrl,
            weight_kg: boss.weightKg,
            height_m: boss.heightM,
            is_shiny: isShiny,
            cp: rewardCp,
            level: rewardLevel,
            source: 'raid',
            obtained_from: 'raid',
            origin_key: safeRunKey,
            tags,
            notes: isPractice
              ? `Practice PokéRaid clear (${boss.displayName})`
              : `Captured in PokéRaid (${boss.displayName})`,
          },
          { onConflict: 'user_id,origin_key', ignoreDuplicates: true }
        );
      invalidateOwnedPokemonCache(userId);
    } catch (err) {
      console.warn('[PokeRaid] Supabase auto-grant fallback to local:', err);
    }
  }

  // Sync into real `pda_caught_pokemon_storage_v1` so My Pokémon (/squad) shows it immediately across reloads
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(LOCAL_CAUGHT_STORAGE_KEY);
      const list = raw ? JSON.parse(raw) : [];
      if (Array.isArray(list) && !list.some((item: any) => item?.origin_key === safeRunKey)) {
        const activeCount = list.filter((item: any) => Boolean(item?.in_squad)).length;
        list.unshift({
          id: safeRunKey,
          user_id: userId,
          pokemon_id: boss.dexId,
          species_id: boss.speciesId,
          name: boss.name,
          display_name: boss.displayName,
          primary_type: boss.types[0],
          secondary_type: boss.types[1] || null,
          artwork_url: artworkUrl,
          is_shiny: isShiny,
          cp: rewardCp,
          level: rewardLevel,
          in_squad: activeCount < 6, // Route to box cleanly if 6-slot active squad is full
          squad_slot: activeCount < 6 ? activeCount + 1 : null,
          moves: boss.rewardMoves,
          source: 'raid',
          obtained_from: 'raid',
          origin_key: safeRunKey,
          tags,
          caught_at: new Date().toISOString(),
        });
        window.localStorage.setItem(LOCAL_CAUGHT_STORAGE_KEY, JSON.stringify(list.slice(0, 500)));
      }
    }
  } catch {
    // Ignore storage error
  }

  void coinsReward;
  void xpReward;
  return { granted: true, duplicate: false, isShiny };
}

/**
 * Idempotent Defeat Consolation Rewards (`+150 PokéCoins`, `+75 Trainer XP`).
 * STRICTLY sets `bossRewardGranted = false` and NEVER grants any boss Pokémon.
 */
export async function persistRaidDefeatConsolation({
  raidRunId,
  userId,
  isRegistered = false,
}: {
  raidRunId: string;
  userId: string;
  isRegistered?: boolean;
}): Promise<{ bossRewardGranted: false; coins: number; xp: number; duplicate: boolean }> {
  const safeKey = `raid-consolation:${raidRunId}:${userId}`;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(RAID_CONSOLATION_RUNS_KEY);
      const set = new Set<string>(raw ? JSON.parse(raw) : []);
      if (set.has(safeKey)) {
        return { bossRewardGranted: false, coins: 150, xp: 75, duplicate: true };
      }
      set.add(safeKey);
      window.localStorage.setItem(RAID_CONSOLATION_RUNS_KEY, JSON.stringify([...set].slice(-120)));
    }
  } catch {
    // Ignore
  }

  if (isRegistered && userId && isSupabaseConfigured() && supabase) {
    try {
      const { data: prof } = await supabase
        .from('trainer_profiles')
        .select('xp, pokecoins')
        .eq('user_id', userId)
        .maybeSingle();
      if (prof) {
        await supabase
          .from('trainer_profiles')
          .update({
            xp: Number(prof.xp || 0) + 75,
            pokecoins: Number(prof.pokecoins || 0) + 150,
            updated_at: new Date().toISOString(),
          })
          .eq('user_id', userId);
      }
    } catch {
      // Non-fatal consolation update
    }
  }

  return { bossRewardGranted: false, coins: 150, xp: 75, duplicate: false };
}

/**
 * Fetches trainer's confirmed Raid Streak/Lifetime Stats and last 10 completed/failed raids.
 * Caches confirmed DB counters locally so `/profile -> ACHIEVEMENTS` reflects real raid progress.
 */
export async function fetchRaidHistoryAndStreak(userId: string | null): Promise<{
  streak: RaidStreakStats;
  history: RaidHistoryEntry[];
}> {
  const emptyStreak: RaidStreakStats = {
    current_streak: 0,
    best_streak: 0,
    last_clear_utc_date: null,
    total_clears: 0,
    total_shield_breaks: 0,
    total_revives: 0,
    total_perfect_dodges: 0,
    tier6_clears: 0,
    fastest_clear_ms: null,
  };
  if (!userId || !isSupabaseConfigured() || !supabase) {
    return { streak: emptyStreak, history: [] };
  }

  try {
    const [streakRes, partRes] = await Promise.all([
      supabase.from('raid_streaks').select('*').eq('user_id', userId).maybeSingle(),
      supabase
        .from('raid_participants')
        .select('raid_id, damage_dealt, shield_damage, team_revives, reward_is_shiny, raid_rooms!inner(id, boss_id, boss_tier, party_size, ai_fill_enabled, status, completed_at, clear_duration_ms, reward_cp)')
        .eq('user_id', userId)
        .in('raid_rooms.status', ['completed', 'failed'])
        .order('updated_at', { ascending: false })
        .limit(10),
    ]);

    const streak: RaidStreakStats = streakRes?.data
      ? {
          current_streak: Number(streakRes.data.current_streak || 0),
          best_streak: Number(streakRes.data.best_streak || 0),
          last_clear_utc_date: streakRes.data.last_clear_utc_date || null,
          total_clears: Number(streakRes.data.total_clears || 0),
          total_shield_breaks: Number(streakRes.data.total_shield_breaks || 0),
          total_revives: Number(streakRes.data.total_revives || 0),
          total_perfect_dodges: Number(streakRes.data.total_perfect_dodges || 0),
          tier6_clears: Number(streakRes.data.tier6_clears || 0),
          fastest_clear_ms: streakRes.data.fastest_clear_ms ? Number(streakRes.data.fastest_clear_ms) : null,
        }
      : emptyStreak;

    // Cache confirmed DB counters for achievements evaluation
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem(`poke_raid_confirmed_stats:${userId}`, JSON.stringify(streak));
      } catch {
        // Ignore storage quota issues
      }
    }

    const history: RaidHistoryEntry[] = (Array.isArray(partRes?.data) ? partRes.data : []).map((row: any) => {
      const rm = row.raid_rooms || {};
      return {
        raidId: String(row.raid_id || rm.id || ''),
        bossId: String(rm.boss_id || 'solgaleo'),
        bossTier: Number(rm.boss_tier || rm.party_size || 2),
        partySize: Number(rm.party_size || 2),
        aiAssisted: Boolean(rm.ai_fill_enabled),
        status: rm.status === 'completed' ? 'completed' : 'failed',
        completedAt: rm.completed_at || null,
        clearDurationMs: rm.clear_duration_ms ? Number(rm.clear_duration_ms) : null,
        rewardCp: Number(rm.reward_cp || 2350),
        rewardIsShiny: Boolean(row.reward_is_shiny),
        damageDealt: Number(row.damage_dealt || 0),
        shieldDamage: Number(row.shield_damage || 0),
        teamRevives: Number(row.team_revives || 0),
      };
    });

    return { streak, history };
  } catch {
    return { streak: emptyStreak, history: [] };
  }
}

/**
 * Builds an explicitly labeled local Solo Practice room (NO rewards, NO DB writes).
 * Used strictly when the player clicks "Solo Practice (No Reward / Dev Test)".
 */
export function createSoloPracticeSession({
  userId,
  displayName,
  squad,
  bossId = 'solgaleo',
  arenaTheme,
  scaleMode = 'auto',
}: {
  userId: string;
  displayName: string;
  squad: RaidPokemonSnapshot[];
  bossId?: string;
  arenaTheme?: RaidArenaThemeId;
  scaleMode?: RaidScaleMode;
}): { room: RaidRoomRecord; participants: RaidParticipantRecord[] } {
  const boss = getRaidBoss(bossId);
  const scaling = getRaidScalingForMode(2, boss.baseTier, scaleMode);
  const now = new Date();
  const id = `practice-${Date.now()}`;

  const room: RaidRoomRecord = {
    id,
    room_code: 'PRAC01',
    host_id: userId,
    boss_id: boss.id,
    arena_theme: arenaTheme || boss.defaultArenaTheme,
    scale_mode: scaleMode,
    boss_tier: scaling.effectiveTier,
    shield_phase: 0,
    status: 'active',
    party_size: 2,
    boss_raid_cp: scaling.bossRaidCp,
    boss_max_hp: Math.round(scaling.bossMaxHp * 0.65), // Solo practice tuning for 1 player
    boss_current_hp: Math.round(scaling.bossMaxHp * 0.65),
    reward_cp: scaling.rewardCp,
    reward_level: scaling.rewardLevel,
    timer_seconds: scaling.timerSeconds,
    started_at: now.toISOString(),
    ends_at: new Date(now.getTime() + scaling.timerSeconds * 1000).toISOString(),
    completed_at: null,
    winner_user_id: null,
    version: 1,
    isPractice: true,
  };

  const participant: RaidParticipantRecord = {
    id: `prac-p-${userId}`,
    raid_id: id,
    user_id: userId,
    slot_index: 0,
    display_name: displayName || 'Trainer',
    is_ready: true,
    squad_json: squad,
    damage_dealt: 0,
    perfect_dodges: 0,
    damage_taken: 0,
    fainted_count: 0,
    shield_damage: 0,
    team_revives: 0,
    times_revived: 0,
    reward_granted: false,
    reward_is_shiny: false,
  };

  return { room, participants: [participant] };
}
