import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  ACCESSORY_SLOTS,
  EYE_STYLES,
  FACIAL_DETAILS,
  FACIAL_EXPRESSIONS,
  HAIR_STYLES,
  OUTFIT_PRESETS,
  OUTERWEAR_STYLES,
  PANTS_STYLES,
  SHIRT_STYLES,
  SHOE_STYLES,
} from '../src/character/characterCatalog.js';
import {
  applyOutfitPreset,
  createDefaultCharacterConfig,
} from '../src/character/characterValidation.js';
import HairPreview3D from '../src/components/character/previews/HairPreview3D.jsx';
import FacePreview3D from '../src/components/character/previews/FacePreview3D.jsx';
import ClothingPreview3D from '../src/components/character/previews/ClothingPreview3D.jsx';
import AccessoryPreview3D from '../src/components/character/previews/AccessoryPreview3D.jsx';
import { getAdultProportions } from '../src/three/character3d/AdultTrainerBodyRig.js';
import { buildAdultTrainer3D } from '../src/three/character3d/AdultTrainerProps.js';
import { renderCatalogThumbnailDataUrl } from '../src/three/character3d/TrainerCatalogThumbnails.js';
import {
  buildCardPreviewSignature,
  requestVrmCardThumbnail,
} from '../src/three/character3d/VrmCatalogRenderer.js';
import { disposeThreeHierarchy } from '../src/three/materialHelpers.js';

describe('Adult 3D Character Studio System', () => {
  it('enforces ~7.5-head adult proportions with distinct Male and Female anatomy', () => {
    const male = getAdultProportions('male');
    const female = getAdultProportions('female');

    // Adult head height ~= headRadius * 2.15; ~7.5 heads tall
    const maleHeadsRatio = male.totalHeight / (male.headRadius * 2.18);
    const femaleHeadsRatio = female.totalHeight / (female.headRadius * 2.18);
    expect(maleHeadsRatio).toBeGreaterThanOrEqual(7.0);
    expect(femaleHeadsRatio).toBeGreaterThanOrEqual(7.0);

    // Male has broader shoulders; Female has slimmer waist taper
    expect(male.shoulderHalfW).toBeGreaterThan(female.shoulderHalfW);
    expect(female.waistWidth).toBeLessThan(male.waistWidth);
  });

  it('constructs valid grounded 3D rigs across all catalog styles, outfits, accessories & presets', () => {
    for (const gender of ['male', 'female']) {
      const base = createDefaultCharacterConfig(gender);
      const handle = buildAdultTrainer3D(base);
      expect(handle.isTrue3DModel).toBe(true);
      expect(handle.modelKind).toBe('adult_anime_3d');

      const box = new THREE.Box3().setFromObject(handle.group);
      const height = box.max.y - box.min.y;
      expect(Math.abs(box.min.y)).toBeLessThan(0.05);
      expect(height).toBeGreaterThan(1.55);
      expect(height).toBeLessThan(1.95);

      // Idle, blink, and equip reaction animation frames execute cleanly
      handle.triggerEquipReaction('equip');
      handle.update(0.5, 0.016, false);
      handle.update(2.45, 0.016, false);
      handle.update(2.6, 0.016, true);
      disposeThreeHierarchy(handle.group);
    }

    // Iterate every hair, eye, expression, detail, shirt, outerwear, pants, shoe, and accessory
    const baseCfg = createDefaultCharacterConfig('male');
    for (const h of HAIR_STYLES) {
      const res = buildAdultTrainer3D({ ...baseCfg, hairStyle: h.id });
      expect(res.group.getObjectByName(`hair_style_${h.id}`)).toBeTruthy();
      disposeThreeHierarchy(res.group);
    }
    for (const e of EYE_STYLES) {
      const res = buildAdultTrainer3D({ ...baseCfg, eyeStyle: e.id });
      expect(res.group.getObjectByName('left_eye_mesh')).toBeTruthy();
      disposeThreeHierarchy(res.group);
    }
    for (const expr of FACIAL_EXPRESSIONS) {
      const res = buildAdultTrainer3D({ ...baseCfg, expression: expr.id });
      expect(res.group.getObjectByName('trainer_mouth')).toBeTruthy();
      disposeThreeHierarchy(res.group);
    }
    for (const det of FACIAL_DETAILS) {
      const res = buildAdultTrainer3D({ ...baseCfg, facialDetail: det.id });
      expect(res.group).toBeTruthy();
      disposeThreeHierarchy(res.group);
    }
    for (const s of SHIRT_STYLES) {
      const res = buildAdultTrainer3D({ ...baseCfg, shirt: s.id, outerwear: 'none' });
      expect(res.group).toBeTruthy();
      disposeThreeHierarchy(res.group);
    }
    for (const o of OUTERWEAR_STYLES) {
      const res = buildAdultTrainer3D({ ...baseCfg, outerwear: o.id });
      expect(res.group).toBeTruthy();
      disposeThreeHierarchy(res.group);
    }
    for (const p of PANTS_STYLES) {
      const res = buildAdultTrainer3D({ ...baseCfg, pants: p.id });
      expect(res.group).toBeTruthy();
      disposeThreeHierarchy(res.group);
    }
    for (const sh of SHOE_STYLES) {
      const res = buildAdultTrainer3D({ ...baseCfg, shoes: sh.id });
      expect(res.group.getObjectByName(`left_shoe_${sh.id}`)).toBeTruthy();
      disposeThreeHierarchy(res.group);
    }

    for (const slotKey of ['headwear', 'eyewear', 'neck', 'back', 'wrist']) {
      for (const item of ACCESSORY_SLOTS[slotKey]) {
        const res = buildAdultTrainer3D({
          ...baseCfg,
          accessories: { ...baseCfg.accessories, [slotKey]: item.id },
        });
        if (item.id !== 'none') {
          expect(res.group.getObjectByName(`acc_${slotKey}_${item.id}`)).toBeTruthy();
        }
        disposeThreeHierarchy(res.group);
      }
    }

    for (const preset of OUTFIT_PRESETS) {
      const presetCfg = applyOutfitPreset(createDefaultCharacterConfig('female'), preset);
      const res = buildAdultTrainer3D(presetCfg);
      expect(res.config.gender).toBe('female');
      expect(res.config.outerwear).toBe(preset.patch.outerwear);
      disposeThreeHierarchy(res.group);
    }
  });

  it('degrades gracefully for catalog thumbnail requests and 3D preview cards in non-WebGL SSR environments', async () => {
    const base = createDefaultCharacterConfig('male');
    const thumb = renderCatalogThumbnailDataUrl({
      slotKind: 'shirt',
      itemId: 'hoodie',
      config: base,
      colorId: 'crimson',
    });
    expect(thumb).toBeNull();

    const vrmThumb = await requestVrmCardThumbnail({
      slotKind: 'hair',
      itemId: 'spiky',
      config: base,
    });
    expect(vrmThumb).toBeNull();

    expect(buildCardPreviewSignature('hair', 'spiky', base)).toContain('vrm|hair|spiky|male');
    expect(buildCardPreviewSignature('accessories.back', 'champion_pack', base)).toContain(
      'vrm|accessories.back|champion_pack'
    );

    const hairHtml = renderToStaticMarkup(
      createElement(HairPreview3D, { itemId: 'spiky', config: base, label: 'Apex Spiky' })
    );
    const faceHtml = renderToStaticMarkup(
      createElement(FacePreview3D, {
        slotKind: 'eyes',
        itemId: 'sparkle',
        config: base,
        label: 'Starlight Anime',
      })
    );
    const clothHtml = renderToStaticMarkup(
      createElement(ClothingPreview3D, {
        slotKind: 'outerwear',
        itemId: 'long_coat',
        config: base,
        label: 'Champion Trench Coat',
      })
    );
    const accHtml = renderToStaticMarkup(
      createElement(AccessoryPreview3D, {
        slotKey: 'back',
        itemId: 'field_backpack',
        config: base,
        label: 'Field Backpack',
      })
    );

    expect(hairHtml).toContain('data-testid="customization-3d-preview-ssr"');
    expect(faceHtml).toContain('Starlight Anime 3D');
    expect(clothHtml).toContain('Champion Trench Coat 3D');
    expect(accHtml).toContain('Field Backpack 3D');
  });
});
