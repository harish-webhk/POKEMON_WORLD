import {
  EYE_COLORS,
  GARMENT_COLORS,
  HAIR_COLORS,
  SKIN_TONES,
} from '../characterCatalog.js';

export function resolveSkinPalette(skinToneId = 'light') {
  return SKIN_TONES.find((s) => s.id === skinToneId) || SKIN_TONES[1];
}

export function resolveHairPalette(hairColorId = 'black') {
  return HAIR_COLORS.find((h) => h.id === hairColorId) || HAIR_COLORS[0];
}

export function resolveEyePalette(eyeColorId = 'blue') {
  return EYE_COLORS.find((e) => e.id === eyeColorId) || EYE_COLORS[2];
}

export function resolveGarmentPalette(colorId = 'crimson') {
  return GARMENT_COLORS.find((c) => c.id === colorId) || GARMENT_COLORS[0];
}
