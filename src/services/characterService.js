import {
  createDefaultCharacterConfig,
  sanitizeCharacterConfig,
  sanitizeCustomPresets,
} from '../character/characterValidation.js';
import { isSupabaseConfigured, supabase } from './supabaseClient.js';

export const CHARACTER_STORAGE_PREFIX = 'pda_trainer_character_v1:';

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

function buildStorageKey({ isRegistered = false, userId = null, guestId = null } = {}) {
  if (isRegistered && userId) return `${CHARACTER_STORAGE_PREFIX}user:${userId}`;
  if (guestId) return `${CHARACTER_STORAGE_PREFIX}guest:${guestId}`;
  return `${CHARACTER_STORAGE_PREFIX}guest:default`;
}

export function readStoredTrainerCharacter(identity = {}) {
  const storage = getStorage();
  const key = buildStorageKey(identity);
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !parsed.config) return null;
    return {
      exists: true,
      source: parsed.source || 'local',
      config: sanitizeCharacterConfig(parsed.config),
      customPresets: sanitizeCustomPresets(parsed.customPresets || []),
      activePresetId: parsed.activePresetId || null,
      updatedAt: parsed.updatedAt || null,
    };
  } catch {
    return null;
  }
}

export function writeStoredTrainerCharacter(identity = {}, payload) {
  const storage = getStorage();
  const key = buildStorageKey(identity);
  const cleanRecord = {
    source: payload.source || 'local',
    config: sanitizeCharacterConfig(payload.config),
    customPresets: sanitizeCustomPresets(payload.customPresets || []),
    activePresetId: payload.activePresetId || null,
    updatedAt: payload.updatedAt || new Date().toISOString(),
  };
  try {
    storage.setItem(key, JSON.stringify(cleanRecord));
  } catch {
    // Ignore storage quota errors
  }
  return { exists: true, ...cleanRecord };
}

function isMissingSchemaError(err) {
  const msg = String(err?.message || '').toLowerCase();
  return (
    err?.code === 'PGRST202' ||
    err?.code === '42P01' ||
    err?.code === '42883' ||
    msg.includes('could not find the function') ||
    msg.includes('does not exist')
  );
}

/**
 * Loads the current trainer's character appearance.
 * Authenticated users query Supabase (`get_trainer_character`) first with scoped
 * local fallback; guests load strictly from their own scoped browser storage.
 */
export async function loadTrainerCharacter({
  isRegistered = false,
  userId = null,
  guestId = null,
} = {}) {
  const identity = { isRegistered, userId, guestId };
  const cached = readStoredTrainerCharacter(identity);

  if (isRegistered && userId && isSupabaseConfigured() && supabase) {
    try {
      const { data, error } = await supabase.rpc('get_trainer_character');
      if (!error && data && data.config) {
        const record = {
          exists: true,
          source: 'supabase',
          config: sanitizeCharacterConfig(data.config),
          customPresets: sanitizeCustomPresets(data.custom_presets || []),
          activePresetId: data.active_preset_id || null,
          updatedAt: data.updated_at || null,
          migrationPending: false,
        };
        writeStoredTrainerCharacter(identity, record);
        return record;
      }
      if (error && isMissingSchemaError(error)) {
        return {
          ...(cached || {
            exists: false,
            source: 'default',
            config: createDefaultCharacterConfig('male'),
            customPresets: [],
            activePresetId: null,
          }),
          migrationPending: true,
        };
      }
      if (!error && (!data || !data.config)) {
        return cached || {
          exists: false,
          source: 'default',
          config: createDefaultCharacterConfig('male'),
          customPresets: [],
          activePresetId: null,
          migrationPending: false,
        };
      }
    } catch {
      // Fall back gracefully to cached local state for this exact userId
    }
  }

  if (cached) {
    return { ...cached, migrationPending: false };
  }

  return {
    exists: false,
    source: 'default',
    config: createDefaultCharacterConfig('male'),
    customPresets: [],
    activePresetId: null,
    migrationPending: false,
  };
}

/**
 * Validates and persists the trainer's human character appearance strictly for
 * the current owner (`auth.uid()` on Supabase or scoped `guestId` locally).
 */
export async function saveTrainerCharacter({
  config,
  customPresets = [],
  activePresetId = null,
  isRegistered = false,
  userId = null,
  guestId = null,
} = {}) {
  const cleanConfig = sanitizeCharacterConfig(config);
  const cleanPresets = sanitizeCustomPresets(customPresets);
  const identity = { isRegistered, userId, guestId };

  if (isRegistered && userId && isSupabaseConfigured() && supabase) {
    const { data, error } = await supabase.rpc('save_trainer_character', {
      p_config: cleanConfig,
      p_custom_presets: cleanPresets,
      p_active_preset_id: activePresetId || null,
    });

    if (error) {
      if (isMissingSchemaError(error)) {
        const stored = writeStoredTrainerCharacter(identity, {
          source: 'local',
          config: cleanConfig,
          customPresets: cleanPresets,
          activePresetId,
        });
        return {
          ...stored,
          migrationPending: true,
          warning:
            'Saved locally for now. Run supabase/migrations/031_trainer_character_creator.sql to sync across devices.',
        };
      }
      throw new Error(error.message || 'Failed to save character appearance.');
    }

    const saved = {
      exists: true,
      source: 'supabase',
      config: sanitizeCharacterConfig(data?.config || cleanConfig),
      customPresets: sanitizeCustomPresets(data?.custom_presets ?? cleanPresets),
      activePresetId: data?.active_preset_id ?? activePresetId ?? null,
      updatedAt: data?.updated_at || new Date().toISOString(),
      migrationPending: false,
    };
    writeStoredTrainerCharacter(identity, saved);
    return saved;
  }

  const stored = writeStoredTrainerCharacter(identity, {
    source: 'local',
    config: cleanConfig,
    customPresets: cleanPresets,
    activePresetId,
  });
  return { ...stored, migrationPending: false };
}
