import {
  ACCESSORY_SLOTS,
  EYE_COLORS,
  EYE_STYLES,
  FACIAL_DETAILS,
  FACIAL_EXPRESSIONS,
  GARMENT_COLORS,
  HAIR_COLORS,
  HAIR_STYLES,
  OUTFIT_PRESETS,
  OUTERWEAR_STYLES,
  PANTS_STYLES,
  SHIRT_STYLES,
  SHOE_STYLES,
  SKIN_TONES,
} from './characterCatalog.js';

const GENDER_SET = new Set(['male', 'female']);
const SKIN_SET = new Set(SKIN_TONES.map((s) => s.id));
const HAIR_STYLE_SET = new Set(HAIR_STYLES.map((h) => h.id));
const HAIR_COLOR_SET = new Set(HAIR_COLORS.map((c) => c.id));
const EYE_STYLE_SET = new Set(EYE_STYLES.map((e) => e.id));
const EYE_COLOR_SET = new Set(EYE_COLORS.map((c) => c.id));
const EXPR_SET = new Set(FACIAL_EXPRESSIONS.map((e) => e.id));
const DETAIL_SET = new Set(FACIAL_DETAILS.map((d) => d.id));
const SHIRT_SET = new Set(SHIRT_STYLES.map((s) => s.id));
const OUTERWEAR_SET = new Set(OUTERWEAR_STYLES.map((o) => o.id));
const PANTS_SET = new Set(PANTS_STYLES.map((p) => p.id));
const SHOE_SET = new Set(SHOE_STYLES.map((s) => s.id));
const GARMENT_COLOR_SET = new Set(GARMENT_COLORS.map((c) => c.id));

const ACC_SETS = {
  headwear: new Set(ACCESSORY_SLOTS.headwear.map((a) => a.id)),
  eyewear: new Set(ACCESSORY_SLOTS.eyewear.map((a) => a.id)),
  neck: new Set(ACCESSORY_SLOTS.neck.map((a) => a.id)),
  back: new Set(ACCESSORY_SLOTS.back.map((a) => a.id)),
  wrist: new Set(ACCESSORY_SLOTS.wrist.map((a) => a.id)),
};

function pickValid(value, set, fallback) {
  const key = typeof value === 'string' ? value.trim() : '';
  return set.has(key) ? key : fallback;
}

function randomFrom(list) {
  return list[Math.floor(Math.random() * list.length)];
}

export function createDefaultCharacterConfig(gender = 'male') {
  const cleanGender = gender === 'female' ? 'female' : 'male';
  if (cleanGender === 'female') {
    return {
      gender: 'female',
      hairStyle: 'long',
      hairColor: 'dark_brown',
      eyeStyle: 'sparkle',
      eyeColor: 'blue',
      skinTone: 'light',
      expression: 'cheerful',
      facialDetail: 'none',
      shirt: 'mockneck',
      shirtColor: 'white',
      outerwear: 'open_jacket',
      outerwearColor: 'crimson',
      pants: 'ace_bottoms',
      pantsColor: 'obsidian',
      shoes: 'cyber_hitops',
      shoesColor: 'crimson',
      accessories: {
        headwear: 'trainer_cap',
        eyewear: 'none',
        neck: 'neckerchief',
        back: 'compact_sling',
        wrist: 'mega_bracelet',
      },
    };
  }

  return {
    gender: 'male',
    hairStyle: 'spiky',
    hairColor: 'black',
    eyeStyle: 'sharp',
    eyeColor: 'blue',
    skinTone: 'light',
    expression: 'confident',
    facialDetail: 'none',
    shirt: 'mockneck',
    shirtColor: 'obsidian',
    outerwear: 'open_jacket',
    outerwearColor: 'crimson',
    pants: 'cargo_pants',
    pantsColor: 'obsidian',
    shoes: 'cyber_hitops',
    shoesColor: 'crimson',
    accessories: {
      headwear: 'trainer_cap',
      eyewear: 'none',
      neck: 'pendant',
      back: 'field_backpack',
      wrist: 'mega_bracelet',
    },
  };
}

export function sanitizeCharacterConfig(raw = {}, fallbackGender = 'male') {
  const cleanGender = GENDER_SET.has(raw?.gender)
    ? raw.gender
    : fallbackGender === 'female'
      ? 'female'
      : 'male';
  const base = createDefaultCharacterConfig(cleanGender);
  const accRaw = raw?.accessories && typeof raw.accessories === 'object' ? raw.accessories : {};

  return {
    gender: cleanGender,
    hairStyle: pickValid(raw?.hairStyle, HAIR_STYLE_SET, base.hairStyle),
    hairColor: pickValid(raw?.hairColor, HAIR_COLOR_SET, base.hairColor),
    eyeStyle: pickValid(raw?.eyeStyle, EYE_STYLE_SET, base.eyeStyle),
    eyeColor: pickValid(raw?.eyeColor, EYE_COLOR_SET, base.eyeColor),
    skinTone: pickValid(raw?.skinTone, SKIN_SET, base.skinTone),
    expression: pickValid(raw?.expression, EXPR_SET, base.expression),
    facialDetail: pickValid(raw?.facialDetail, DETAIL_SET, base.facialDetail),
    shirt: pickValid(raw?.shirt, SHIRT_SET, base.shirt),
    shirtColor: pickValid(raw?.shirtColor, GARMENT_COLOR_SET, base.shirtColor),
    outerwear: pickValid(raw?.outerwear, OUTERWEAR_SET, base.outerwear),
    outerwearColor: pickValid(raw?.outerwearColor, GARMENT_COLOR_SET, base.outerwearColor),
    pants: pickValid(raw?.pants, PANTS_SET, base.pants),
    pantsColor: pickValid(raw?.pantsColor, GARMENT_COLOR_SET, base.pantsColor),
    shoes: pickValid(raw?.shoes, SHOE_SET, base.shoes),
    shoesColor: pickValid(raw?.shoesColor, GARMENT_COLOR_SET, base.shoesColor),
    accessories: {
      headwear: pickValid(accRaw.headwear, ACC_SETS.headwear, base.accessories.headwear),
      eyewear: pickValid(accRaw.eyewear, ACC_SETS.eyewear, base.accessories.eyewear),
      neck: pickValid(accRaw.neck, ACC_SETS.neck, base.accessories.neck),
      back: pickValid(accRaw.back, ACC_SETS.back, base.accessories.back),
      wrist: pickValid(accRaw.wrist, ACC_SETS.wrist, base.accessories.wrist),
    },
  };
}

export function sanitizeCustomPresets(rawList = []) {
  if (!Array.isArray(rawList)) return [];
  return rawList
    .filter((item) => item && typeof item === 'object')
    .slice(0, 8)
    .map((item, idx) => ({
      id: String(item.id || `custom_${idx + 1}`).slice(0, 48),
      name: String(item.name || `Custom Look #${idx + 1}`).trim().slice(0, 32) || `Custom Look #${idx + 1}`,
      config: sanitizeCharacterConfig(item.config || {}),
      createdAt: String(item.createdAt || new Date().toISOString()),
    }));
}

export function applyOutfitPreset(currentConfig, preset) {
  const safeCurrent = sanitizeCharacterConfig(currentConfig);
  const patch = preset?.patch || preset?.config || {};
  return sanitizeCharacterConfig({
    ...safeCurrent,
    ...patch,
    gender: safeCurrent.gender,
    hairStyle: patch.hairStyle ?? safeCurrent.hairStyle,
    hairColor: patch.hairColor ?? safeCurrent.hairColor,
    eyeStyle: patch.eyeStyle ?? safeCurrent.eyeStyle,
    eyeColor: patch.eyeColor ?? safeCurrent.eyeColor,
    skinTone: patch.skinTone ?? safeCurrent.skinTone,
    expression: patch.expression ?? safeCurrent.expression,
    facialDetail: patch.facialDetail ?? safeCurrent.facialDetail,
    accessories: {
      ...safeCurrent.accessories,
      ...(patch.accessories || {}),
    },
  });
}

export function randomizeCharacterConfig(currentConfig = null, { preserveGender = true } = {}) {
  const gender = preserveGender && currentConfig?.gender
    ? (currentConfig.gender === 'female' ? 'female' : 'male')
    : randomFrom(['male', 'female']);

  return sanitizeCharacterConfig({
    gender,
    hairStyle: randomFrom(HAIR_STYLES).id,
    hairColor: randomFrom(HAIR_COLORS).id,
    eyeStyle: randomFrom(EYE_STYLES).id,
    eyeColor: randomFrom(EYE_COLORS).id,
    skinTone: randomFrom(SKIN_TONES).id,
    expression: randomFrom(FACIAL_EXPRESSIONS).id,
    facialDetail: randomFrom(FACIAL_DETAILS).id,
    shirt: randomFrom(SHIRT_STYLES).id,
    shirtColor: randomFrom(GARMENT_COLORS).id,
    outerwear: randomFrom(OUTERWEAR_STYLES).id,
    outerwearColor: randomFrom(GARMENT_COLORS).id,
    pants: randomFrom(PANTS_STYLES).id,
    pantsColor: randomFrom(GARMENT_COLORS).id,
    shoes: randomFrom(SHOE_STYLES).id,
    shoesColor: randomFrom(GARMENT_COLORS).id,
    accessories: {
      headwear: randomFrom(ACCESSORY_SLOTS.headwear).id,
      eyewear: randomFrom(ACCESSORY_SLOTS.eyewear).id,
      neck: randomFrom(ACCESSORY_SLOTS.neck).id,
      back: randomFrom(ACCESSORY_SLOTS.back).id,
      wrist: randomFrom(ACCESSORY_SLOTS.wrist).id,
    },
  });
}

export function areCharacterConfigsEqual(a, b) {
  return JSON.stringify(sanitizeCharacterConfig(a)) === JSON.stringify(sanitizeCharacterConfig(b));
}

export function summarizeTrainerOutfit(config) {
  const safe = sanitizeCharacterConfig(config);
  const shirt = SHIRT_STYLES.find((s) => s.id === safe.shirt)?.label || 'T-Shirt';
  const jacket = safe.outerwear !== 'none'
    ? OUTERWEAR_STYLES.find((o) => o.id === safe.outerwear)?.label
    : null;
  const pants = PANTS_STYLES.find((p) => p.id === safe.pants)?.label || 'Jeans';
  const shoes = SHOE_STYLES.find((s) => s.id === safe.shoes)?.label || 'Sneakers';

  const presetMatch = OUTFIT_PRESETS.find((p) =>
    p.patch.shirt === safe.shirt &&
    p.patch.outerwear === safe.outerwear &&
    p.patch.pants === safe.pants &&
    p.patch.shoes === safe.shoes
  );

  return {
    genderLabel: safe.gender === 'female' ? 'Female Trainer' : 'Male Trainer',
    summaryLine: [jacket || shirt, pants, shoes].filter(Boolean).join(' · '),
    shirtLabel: shirt,
    jacketLabel: jacket,
    pantsLabel: pants,
    shoesLabel: shoes,
    presetName: presetMatch?.name || 'Custom Style',
  };
}
