import { AVATAR_PRESETS, getAvatarUrl } from '../data/avatars.js';

export const GUEST_SESSION_STORAGE_KEY = 'pokedraft_guest_identity_v1';

const memoryStore = new Map();

function getStorage() {
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return {
    getItem: (key) => (memoryStore.has(key) ? memoryStore.get(key) : null),
    setItem: (key, val) => memoryStore.set(key, String(val)),
    removeItem: (key) => memoryStore.delete(key),
  };
}

export function generateGuestId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `guest_${crypto.randomUUID()}`;
  }
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `guest_${hex}`;
  }
  return `guest_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function generateDefaultGuestName() {
  let num = 4821;
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint16Array(1);
    crypto.getRandomValues(arr);
    num = 1000 + (arr[0] % 9000);
  } else {
    num = 1000 + Math.floor(Math.random() * 9000);
  }
  return `Trainer_${num}`;
}

export function sanitizeGuestDisplayName(rawName, fallback = 'Trainer_4821') {
  const cleaned = String(rawName || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/^@+/, '')
    .trim()
    .slice(0, 40);
  return cleaned.length > 0 ? cleaned : fallback;
}

export function isValidGuestId(id) {
  return typeof id === 'string' && /^guest_[a-zA-Z0-9_-]{8,80}$/.test(id);
}

const VALID_AVATAR_KEYS = new Set(AVATAR_PRESETS.map((a) => a.key));

function sanitizeSafePokemonAvatarUrl(url) {
  const s = String(url || '').trim();
  if (/^https:\/\/raw\.githubusercontent\.com\/PokeAPI\/sprites\//i.test(s)) {
    return s;
  }
  return null;
}

function sanitizeGuestAvatarKey(key) {
  const cleaned = String(key || '').trim().toLowerCase();
  if (VALID_AVATAR_KEYS.has(cleaned)) return cleaned;
  if (/^[a-z0-9-]{2,40}$/.test(cleaned)) return cleaned;
  return 'pikachu';
}

function sanitizeGuestStats(rawStats = {}) {
  const recent = Array.isArray(rawStats.recentResults)
    ? rawStats.recentResults
        .filter((r) => r && typeof r === 'object')
        .slice(0, 20)
        .map((r) => ({
          id: String(r.id || `m-${Date.now()}`),
          mode: String(r.mode || 'pokedraft'),
          teamSize: Math.max(1, Math.min(13, Number(r.teamSize) || 6)),
          playerScore: Number(r.playerScore ?? 0),
          oppScore: Number(r.oppScore ?? 0),
          opponentName: String(r.opponentName || 'Opponent').slice(0, 40),
          didWin: Boolean(r.didWin),
          vsCpu: Boolean(r.vsCpu),
          difficulty: r.difficulty ? String(r.difficulty) : null,
          completedAt: String(r.completedAt || new Date().toISOString()),
        }))
    : [];

  return {
    matchesPlayed: Math.max(0, Number(rawStats.matchesPlayed) || 0),
    wins: Math.max(0, Number(rawStats.wins) || 0),
    draftsCompleted: Math.max(0, Number(rawStats.draftsCompleted) || 0),
    recentResults: recent,
  };
}

export function sanitizeGuestSession(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (!isValidGuestId(raw.id)) return null;

  const fallbackName = generateDefaultGuestName();
  const displayName = sanitizeGuestDisplayName(raw.displayName, fallbackName);
  const avatarKey = sanitizeGuestAvatarKey(raw.avatarKey);
  const safeCustomUrl = sanitizeSafePokemonAvatarUrl(raw.avatarUrl);
  const nowIso = new Date().toISOString();

  return {
    id: raw.id,
    displayName,
    avatarKey,
    avatarUrl: safeCustomUrl || getAvatarUrl(avatarKey),
    isGuest: true,
    entryChosen: Boolean(raw.entryChosen),
    createdAt: String(raw.createdAt || nowIso),
    updatedAt: String(raw.updatedAt || nowIso),
    stats: sanitizeGuestStats(raw.stats),
  };
}

export function loadGuestSession() {
  const storage = getStorage();
  try {
    const raw = storage.getItem(GUEST_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return sanitizeGuestSession(parsed);
  } catch {
    return null;
  }
}

export function saveGuestSession(session) {
  const clean = sanitizeGuestSession(session);
  if (!clean) return null;
  const storage = getStorage();
  try {
    storage.setItem(GUEST_SESSION_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // ignore storage quota errors
  }
  return clean;
}

/**
 * Retrieves the existing persistent temporary guest identity or creates a fresh
 * one without duplicating IDs across refreshes or normal navigation.
 */
export function getOrCreateGuestSession({ entryChosen = false } = {}) {
  const existing = loadGuestSession();
  if (existing) {
    if (entryChosen && !existing.entryChosen) {
      return saveGuestSession({
        ...existing,
        entryChosen: true,
        updatedAt: new Date().toISOString(),
      });
    }
    return existing;
  }

  const nowIso = new Date().toISOString();
  const created = {
    id: generateGuestId(),
    displayName: generateDefaultGuestName(),
    avatarKey: 'pikachu',
    avatarUrl: getAvatarUrl('pikachu'),
    isGuest: true,
    entryChosen: Boolean(entryChosen),
    createdAt: nowIso,
    updatedAt: nowIso,
    stats: {
      matchesPlayed: 0,
      wins: 0,
      draftsCompleted: 0,
      recentResults: [],
    },
  };
  return saveGuestSession(created);
}

export function updateGuestProfile({ displayName, avatarKey, avatarUrl } = {}) {
  const current = getOrCreateGuestSession();
  const nextName =
    displayName !== undefined
      ? sanitizeGuestDisplayName(displayName, current.displayName)
      : current.displayName;
  const nextAvatar =
    avatarKey !== undefined ? sanitizeGuestAvatarKey(avatarKey) : current.avatarKey;
  const nextCustomUrl =
    avatarUrl !== undefined
      ? sanitizeSafePokemonAvatarUrl(avatarUrl)
      : avatarKey && VALID_AVATAR_KEYS.has(nextAvatar)
        ? null
        : sanitizeSafePokemonAvatarUrl(current.avatarUrl);

  return saveGuestSession({
    ...current,
    displayName: nextName,
    avatarKey: nextAvatar,
    avatarUrl: nextCustomUrl || getAvatarUrl(nextAvatar),
    updatedAt: new Date().toISOString(),
  });
}

export function recordGuestMatchResult({
  id = null,
  mode = 'pokedraft',
  teamSize = 6,
  playerScore = 0,
  oppScore = 0,
  opponentName = 'PokéBot',
  didWin = false,
  vsCpu = false,
  difficulty = null,
  draftCompleted = true,
} = {}) {
  const current = getOrCreateGuestSession();
  const entry = {
    id: id || `gm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    mode,
    teamSize,
    playerScore,
    oppScore,
    opponentName: String(opponentName || 'Opponent').slice(0, 40),
    didWin: Boolean(didWin),
    vsCpu: Boolean(vsCpu),
    difficulty,
    completedAt: new Date().toISOString(),
  };

  // Deduplicate by explicit match id if already recorded
  const existingIdx = current.stats.recentResults.findIndex((r) => r.id === entry.id);
  if (existingIdx >= 0) {
    return current;
  }

  return saveGuestSession({
    ...current,
    updatedAt: new Date().toISOString(),
    stats: {
      matchesPlayed: current.stats.matchesPlayed + 1,
      wins: current.stats.wins + (entry.didWin ? 1 : 0),
      draftsCompleted: current.stats.draftsCompleted + (draftCompleted ? 1 : 0),
      recentResults: [entry, ...current.stats.recentResults].slice(0, 20),
    },
  });
}

export function clearGuestSession() {
  const storage = getStorage();
  try {
    storage.removeItem(GUEST_SESSION_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function hasEligibleGuestProgress(session = loadGuestSession()) {
  if (!session) return false;
  return Boolean(
    session.stats?.matchesPlayed > 0 ||
      session.stats?.draftsCompleted > 0 ||
      (session.displayName && !/^Trainer_\d{4}$/.test(session.displayName))
  );
}
