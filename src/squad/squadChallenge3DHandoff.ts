/**
 * Poké Legends — Real-Time 6v6 Squad Challenge 3D Handoff & Reward Persistence
 * Bridges `/community` (CHALLENGE SQUAD & OPEN SQUAD CHALLENGE ARENA) cleanly into
 * `/arena-3d/battle` with sessionStorage + URL query recovery and single-grant protection.
 */
import { caughtToArena2DSlot } from './squadBattleEngine.js';

export const SQUAD_CHALLENGE_3D_STORAGE_KEY = 'pda_arena3d_squad_challenge_v1';
export const SQUAD_CHALLENGE_SETTLED_KEY = 'pda_arena3d_squad_settled_v1';

export const SQUAD_CHALLENGE_ARENAS = Object.freeze([
  { key: 'grass', label: 'Grass Stadium' },
  { key: 'volcanic', label: 'Volcanic Arena' },
  { key: 'water', label: 'Coastal Arena' },
  { key: 'cosmic', label: 'Cosmic Void' },
  { key: 'random', label: 'Random Biome' },
]);

export interface SquadChallengeParticipantMeta {
  id: string;
  key?: string;
  userId?: string | null;
  type?: 'trainer' | 'boss';
  name: string;
  handle?: string;
  squadName?: string;
  avatarKey?: string;
  squadPower: number;
  rewardCoins?: number | null;
  rewardXp?: number | null;
}

export interface SquadChallenge3DPayload {
  challengeId: string;
  sourceRoute: string;
  arenaKey: string;
  teamA: any[];
  teamB: any[];
  playerMeta: SquadChallengeParticipantMeta;
  opponentMeta: SquadChallengeParticipantMeta;
  createdAt: number;
}

export function normalizeSquadSlotsForArena3D(rawSquad: any[] = [], maxSlots = 6): any[] {
  if (!Array.isArray(rawSquad) || rawSquad.length === 0) return [];
  return rawSquad
    .filter(Boolean)
    .slice(0, Math.max(1, Math.min(6, maxSlots)))
    .map((entry) => {
      // Already converted into an Arena 3D slot with a nested `.pokemon` payload
      if (entry?.pokemon && entry?.pokemon_id) {
        return entry;
      }
      return caughtToArena2DSlot(entry);
    });
}

export function formatOpponentCpuDisplayLabel(meta: Partial<SquadChallengeParticipantMeta>): string {
  const rawHandle = String(meta?.handle || '').trim();
  const cleanHandle = rawHandle
    ? rawHandle.startsWith('@')
      ? rawHandle
      : `@${rawHandle}`
    : '';
  const squadName = String(meta?.squadName || meta?.name || 'Rival Squad').trim();

  if (cleanHandle && squadName && cleanHandle.toLowerCase() !== squadName.toLowerCase()) {
    return `${cleanHandle} • ${squadName} (CPU)`;
  }
  const base = cleanHandle || squadName || 'Rival Squad';
  return base.includes('(CPU)') ? base : `${base} (CPU)`;
}

export function buildSquadChallenge3DPayload({
  playerSquad,
  opponentSquad,
  playerMeta,
  opponentMeta,
  arenaKey = 'grass',
  sourceRoute = 'community',
}: {
  playerSquad: any[];
  opponentSquad: any[];
  playerMeta: SquadChallengeParticipantMeta;
  opponentMeta: SquadChallengeParticipantMeta;
  arenaKey?: string;
  sourceRoute?: string;
}): SquadChallenge3DPayload {
  const teamA = normalizeSquadSlotsForArena3D(playerSquad, 6);
  const teamB = normalizeSquadSlotsForArena3D(opponentSquad, 6);

  if (teamA.length === 0) {
    throw new Error('Your Active Squad is empty. Add at least 1 Pokémon in My Squad first.');
  }
  if (teamB.length === 0) {
    throw new Error('This opponent has no Pokémon in their Active Squad to challenge.');
  }

  const oppKey = String(opponentMeta?.key || opponentMeta?.id || 'rival').replace(/[^a-z0-9:_-]/gi, '');
  const challengeId = `sc3d:${oppKey}:${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  return {
    challengeId,
    sourceRoute: sourceRoute || 'community',
    arenaKey: arenaKey || 'grass',
    teamA,
    teamB,
    playerMeta: {
      ...playerMeta,
      squadPower: Number(playerMeta?.squadPower || 0),
    },
    opponentMeta: {
      ...opponentMeta,
      squadPower: Number(opponentMeta?.squadPower || 0),
    },
    createdAt: Date.now(),
  };
}

export function saveSquadChallenge3DPayload(payload: SquadChallenge3DPayload): boolean {
  if (typeof window === 'undefined' || !window.sessionStorage) return false;
  try {
    window.sessionStorage.setItem(SQUAD_CHALLENGE_3D_STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function loadSquadChallenge3DPayload(): SquadChallenge3DPayload | null {
  if (typeof window === 'undefined' || !window.sessionStorage) return null;
  try {
    const raw = window.sessionStorage.getItem(SQUAD_CHALLENGE_3D_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      !parsed ||
      !Array.isArray(parsed.teamA) ||
      parsed.teamA.length === 0 ||
      !Array.isArray(parsed.teamB) ||
      parsed.teamB.length === 0
    ) {
      return null;
    }
    return parsed as SquadChallenge3DPayload;
  } catch {
    return null;
  }
}

export function clearSquadChallenge3DPayload(): void {
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    window.sessionStorage.removeItem(SQUAD_CHALLENGE_3D_STORAGE_KEY);
  } catch {
    // Ignore storage cleanup error
  }
}

export function readSquadChallengeQueryParams(): {
  isSquadChallenge: boolean;
  opponentId: string | null;
  arenaKey: string | null;
} {
  if (typeof window === 'undefined' || !window.location?.search) {
    return { isSquadChallenge: false, opponentId: null, arenaKey: null };
  }
  try {
    const params = new URLSearchParams(window.location.search);
    const mode = String(params.get('mode') || '').toLowerCase();
    return {
      isSquadChallenge: mode === 'squad-challenge',
      opponentId: params.get('opponentId') || null,
      arenaKey: params.get('arena') || null,
    };
  } catch {
    return { isSquadChallenge: false, opponentId: null, arenaKey: null };
  }
}

export function computeSquadChallenge3DRewards({
  didWin,
  playerRemaining = 0,
  opponentSquadPower = 0,
  opponentType = 'trainer',
  rewardCoins = null,
  rewardXp = null,
}: {
  didWin: boolean;
  playerRemaining?: number;
  opponentSquadPower?: number;
  opponentType?: string;
  rewardCoins?: number | null;
  rewardXp?: number | null;
}): { coinsEarned: number; xpEarned: number } {
  // Strict Win-Only rewards: Defeat grants strictly 0 coins & 0 win XP
  if (!didWin) {
    return { coinsEarned: 0, xpEarned: 0 };
  }

  const aliveBonus = Math.max(0, Math.min(6, Number(playerRemaining || 0)));
  const powerScore = Math.max(0, Number(opponentSquadPower || 0));

  const coinsEarned =
    typeof rewardCoins === 'number' && rewardCoins > 0
      ? Math.round(rewardCoins + aliveBonus * 15)
      : Math.round(
          (opponentType === 'boss' ? 160 : 140) +
            Math.min(260, powerScore / 65) +
            aliveBonus * 25
        );

  const xpEarned =
    typeof rewardXp === 'number' && rewardXp > 0
      ? Math.round(rewardXp + aliveBonus * 10)
      : Math.round(
          (opponentType === 'boss' ? 120 : 110) +
            Math.min(180, powerScore / 85) +
            aliveBonus * 15
        );

  return { coinsEarned, xpEarned };
}

function readSettledSet(): Set<string> {
  if (typeof window === 'undefined' || !window.sessionStorage) return new Set();
  try {
    const raw = window.sessionStorage.getItem(SQUAD_CHALLENGE_SETTLED_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return new Set(Array.isArray(parsed) ? parsed.map(String) : []);
  } catch {
    return new Set();
  }
}

export function hasSquadChallengeBeenSettled(challengeId: string | null | undefined): boolean {
  if (!challengeId) return false;
  return readSettledSet().has(String(challengeId));
}

export function markSquadChallengeSettled(challengeId: string | null | undefined): void {
  if (!challengeId || typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    const set = readSettledSet();
    set.add(String(challengeId));
    const trimmed = Array.from(set).slice(-40);
    window.sessionStorage.setItem(SQUAD_CHALLENGE_SETTLED_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Preload official artwork / sprites for every Pokémon in both 6v6 squads
 * so Arena 3D send-outs and HUD portraits render instantaneously with zero blank frames.
 */
export function preloadSquadChallengeSprites(teamA: any[] = [], teamB: any[] = []): void {
  if (typeof window === 'undefined' || typeof window.Image !== 'function') return;
  const seen = new Set<string>();
  const all = [...(teamA || []), ...(teamB || [])];
  for (const slot of all) {
    const p = slot?.pokemon || slot;
    if (!p) continue;
    const urls = [p.official_artwork_url, p.front_default_sprite, p.artwork_url].filter(Boolean);
    for (const url of urls) {
      const s = String(url);
      if (seen.has(s)) continue;
      seen.add(s);
      try {
        const img = new window.Image();
        img.decoding = 'async';
        img.src = s;
      } catch {
        // Silent fallback
      }
    }
  }
}

export function pickSquadChallengeMvp(roster: any[] = []): {
  displayName: string;
  artworkUrl: string | null;
  spriteUrl: string | null;
  kos: number;
  damageDealt: number;
} | null {
  if (!Array.isArray(roster) || roster.length === 0) return null;
  const sorted = [...roster].sort((a, b) => {
    const koDiff = Number(b?.kos || 0) - Number(a?.kos || 0);
    if (koDiff !== 0) return koDiff;
    return Number(b?.damageDealt || 0) - Number(a?.damageDealt || 0);
  });
  const top = sorted[0];
  if (!top) return null;
  return {
    displayName: top.displayName || 'Ace Pokémon',
    artworkUrl: top.artworkUrl || null,
    spriteUrl: top.spriteUrl || null,
    kos: Number(top.kos || 0),
    damageDealt: Number(top.damageDealt || 0),
  };
}
