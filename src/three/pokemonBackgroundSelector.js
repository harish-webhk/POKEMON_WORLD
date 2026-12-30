import {
  getTypeBackgroundSpec,
  normalizePokemonTypeKey,
  POKEMON_TYPE_BACKGROUND_REGISTRY,
} from './pokemonTypeBackgroundRegistry.js';

const preloadedImageUrls = new Set();

/**
 * Deterministic dual-type environment resolver.
 * - Primary type determines the main elemental background image and base lighting.
 * - Secondary type (when distinct) contributes secondary particle accent, rim glow,
 *   and a subtle atmospheric blend overlay so dual-type Pokémon feel cohesive
 *   without splitting the viewport into two competing wallpapers.
 */
export function resolvePokemonEnvironment({
  primaryType = 'normal',
  secondaryType = null,
} = {}) {
  const primaryKey = normalizePokemonTypeKey(primaryType);
  const secondaryKey = secondaryType ? normalizePokemonTypeKey(secondaryType) : null;
  const hasDistinctSecondary = Boolean(secondaryKey && secondaryKey !== primaryKey);

  const primarySpec = getTypeBackgroundSpec(primaryKey);
  const secondarySpec = hasDistinctSecondary ? getTypeBackgroundSpec(secondaryKey) : null;

  const dualTypeBlendGradient = secondarySpec
    ? `radial-gradient(circle at 82% 24%, ${secondarySpec.glowColor} 0%, transparent 56%), radial-gradient(circle at 18% 78%, ${primarySpec.glowColor} 0%, transparent 58%)`
    : `radial-gradient(circle at 50% 45%, ${primarySpec.glowColor} 0%, transparent 62%)`;

  return {
    key: hasDistinctSecondary ? `${primaryKey}/${secondaryKey}` : primaryKey,
    primaryType: primaryKey,
    secondaryType: hasDistinctSecondary ? secondaryKey : null,
    isDualType: hasDistinctSecondary,
    imageUrl: primarySpec.imageUrl,
    hasDedicatedAsset: primarySpec.hasDedicatedAsset,
    environmentLabel: primarySpec.environmentLabel,
    primaryColor: primarySpec.primaryColor,
    secondaryColor: secondarySpec ? secondarySpec.primaryColor : primarySpec.primaryColor,
    glowColor: primarySpec.glowColor,
    secondaryGlowColor: secondarySpec ? secondarySpec.glowColor : primarySpec.glowColor,
    overlayTint: primarySpec.overlayTint,
    cssFilter: primarySpec.cssFilter,
    particlePreset: primarySpec.particlePreset,
    secondaryParticlePreset: secondarySpec ? secondarySpec.particlePreset : null,
    motionDirection: primarySpec.motionDirection,
    dualTypeBlendGradient,
  };
}

/**
 * Preload elemental background images once in the browser to prevent
 * flickering or repeated downloads when switching partner Pokémon.
 */
export function preloadEnvironmentBackgrounds(typeKeys = null) {
  if (typeof window === 'undefined' || typeof Image === 'undefined') return;
  const keys = Array.isArray(typeKeys) && typeKeys.length
    ? typeKeys.map(normalizePokemonTypeKey)
    : Object.keys(POKEMON_TYPE_BACKGROUND_REGISTRY);

  for (const key of keys) {
    const spec = getTypeBackgroundSpec(key);
    if (!spec?.imageUrl || preloadedImageUrls.has(spec.imageUrl)) continue;
    preloadedImageUrls.add(spec.imageUrl);
    const img = new Image();
    img.decoding = 'async';
    img.src = spec.imageUrl;
  }
}
