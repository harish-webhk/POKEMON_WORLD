/**
 * Pokémon Arena 3D — Graphics Quality Presets, Camera Modes & Local Preferences
 * Tuned so integrated GPUs (e.g., Intel UHD) run smoothly at Medium/Low while
 * high-end GPUs enjoy full stadium shadows, volumetric spotlights, and particles.
 */

export const ARENA_3D_SETTINGS_KEY = 'poke_arena3d_settings_v1';

export const ARENA_3D_QUALITY_PRESETS = Object.freeze({
  low: {
    key: 'low',
    label: 'Low (Mobile 60 FPS)',
    shortLabel: 'LOW',
    maxPixelRatio: 1.0,
    shadows: false,
    shadowMapSize: 512,
    textureAnisotropy: 2,
    antialias: false,
    particleScale: 0.35,
    crowdRings: false,
    stadiumSpotlights: false,
    jumbotron: false,
    weatherParticles: 36,
    toneMappingExposure: 1.02,
    bloom: false,
    bloomStrength: 0,
    bloomRadius: 0,
    bloomThreshold: 1.05,
    volumetricFloodlights: false,
    floatingIslands: false,
    brazierLights: 0,
    clashSparkCount: 90,
    vortexParticleCount: 48,
  },
  medium: {
    key: 'medium',
    label: 'Medium (Recommended)',
    shortLabel: 'MED',
    maxPixelRatio: 1.25,
    shadows: true,
    shadowMapSize: 1024,
    textureAnisotropy: 4,
    antialias: true,
    particleScale: 0.7,
    crowdRings: true,
    stadiumSpotlights: true,
    jumbotron: true,
    weatherParticles: 90,
    toneMappingExposure: 1.0,
    bloom: false,
    bloomStrength: 0,
    bloomRadius: 0,
    bloomThreshold: 1.05,
    volumetricFloodlights: true,
    floatingIslands: true,
    brazierLights: 2,
    clashSparkCount: 220,
    vortexParticleCount: 110,
  },
  high: {
    key: 'high',
    label: 'High (Cinematic Bloom)',
    shortLabel: 'HIGH',
    maxPixelRatio: 1.65,
    shadows: true,
    shadowMapSize: 1536,
    textureAnisotropy: 8,
    antialias: true,
    particleScale: 1.0,
    crowdRings: true,
    stadiumSpotlights: true,
    jumbotron: true,
    weatherParticles: 150,
    toneMappingExposure: 0.98,
    bloom: true,
    bloomStrength: 0.28,
    bloomRadius: 0.24,
    bloomThreshold: 0.96,
    volumetricFloodlights: true,
    floatingIslands: true,
    brazierLights: 4,
    clashSparkCount: 480,
    vortexParticleCount: 220,
  },
  ultra: {
    key: 'ultra',
    label: 'Ultra (Full Colosseum + Bloom)',
    shortLabel: 'ULTRA',
    maxPixelRatio: 2.0,
    shadows: true,
    shadowMapSize: 2048,
    textureAnisotropy: 16,
    antialias: true,
    particleScale: 1.35,
    crowdRings: true,
    stadiumSpotlights: true,
    jumbotron: true,
    weatherParticles: 220,
    toneMappingExposure: 0.95,
    bloom: true,
    bloomStrength: 0.36,
    bloomRadius: 0.28,
    bloomThreshold: 0.92,
    volumetricFloodlights: true,
    floatingIslands: true,
    brazierLights: 6,
    clashSparkCount: 900,
    vortexParticleCount: 360,
  },
});

export const DEFAULT_ARENA_3D_SETTINGS = Object.freeze({
  quality: 'medium',
  cameraMode: 'broadcast', // 'broadcast' | 'tactical'
});

const listeners = new Set();

export function normalizeArena3DQuality(quality) {
  const key = String(quality || '').trim().toLowerCase();
  return ARENA_3D_QUALITY_PRESETS[key] ? key : DEFAULT_ARENA_3D_SETTINGS.quality;
}

export function getArena3DQualityConfig(quality = 'medium') {
  return ARENA_3D_QUALITY_PRESETS[normalizeArena3DQuality(quality)];
}

export function loadArena3DSettings() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ...DEFAULT_ARENA_3D_SETTINGS };
    }
    const raw = window.localStorage.getItem(ARENA_3D_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_ARENA_3D_SETTINGS };
    const parsed = JSON.parse(raw);
    return {
      quality: normalizeArena3DQuality(parsed?.quality),
      cameraMode: parsed?.cameraMode === 'tactical' ? 'tactical' : 'broadcast',
    };
  } catch {
    return { ...DEFAULT_ARENA_3D_SETTINGS };
  }
}

export function saveArena3DSettings(patch = {}) {
  const next = {
    ...loadArena3DSettings(),
    ...patch,
    quality: normalizeArena3DQuality(patch.quality ?? loadArena3DSettings().quality),
  };
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(ARENA_3D_SETTINGS_KEY, JSON.stringify(next));
    }
  } catch {
    // ignore storage failures
  }
  for (const fn of listeners) {
    try {
      fn(next);
    } catch {
      // ignore subscriber errors
    }
  }
  return next;
}

export function subscribeArena3DSettings(listener) {
  if (typeof listener !== 'function') return () => {};
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
