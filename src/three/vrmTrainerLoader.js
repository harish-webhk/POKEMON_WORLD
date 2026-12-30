import * as THREE from 'three';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { getSharedOffscreenWebGLRenderer } from './character3d/sharedOffscreenRenderer.js';
import {
  EYE_COLORS,
  GARMENT_COLORS,
  HAIR_COLORS,
  SKIN_TONES,
} from '../character/characterCatalog.js';
import { sanitizeCharacterConfig } from '../character/characterValidation.js';
import {
  alignPropToVrmForward,
  applyVrmEyeStyleTexture,
  applyVrmHairStyle,
  attachVrmFacialDetailsAndGarmentTrims,
} from './vrmHairAndOutfitOverlays.js';

export const VRM_TRAINER_URLS = {
  male: 'https://raw.githubusercontent.com/madjin/vrm-samples/master/vroid/stable/AvatarSample_C.vrm',
  female_sport:
    'https://raw.githubusercontent.com/madjin/vrm-samples/master/vroid/stable/AvatarSample_B.vrm',
  female_casual:
    'https://raw.githubusercontent.com/madjin/vrm-samples/master/vroid/stable/AvatarSample_A.vrm',
};

const vrmBufferCache = new Map();

function findPaletteEntry(list, id, fallback) {
  return list.find((item) => item.id === id) || fallback;
}

export function resolveVrmTrainerAsset(rawConfig = {}) {
  const cfg = sanitizeCharacterConfig(rawConfig, rawConfig?.gender || 'male');
  if (cfg.gender === 'female') {
    const useCasual =
      cfg.outerwear === 'field_vest' ||
      cfg.outerwear === 'long_coat' ||
      cfg.outerwear === 'none' ||
      cfg.shoes === 'boots';
    return {
      variant: useCasual ? 'female_casual' : 'female_sport',
      url: useCasual ? VRM_TRAINER_URLS.female_casual : VRM_TRAINER_URLS.female_sport,
      config: cfg,
    };
  }

  return {
    variant: 'male',
    url: VRM_TRAINER_URLS.male,
    config: cfg,
  };
}

function captureBaseMaterialColors(vrm) {
  const seen = new Set();
  vrm.scene.traverse((obj) => {
    if (!obj.isMesh) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    mats.forEach((mat) => {
      if (!mat || seen.has(mat)) return;
      seen.add(mat);
      if (mat.color && !mat.userData.__origColor) {
        mat.userData.__origColor = mat.color.clone();
      }
      if (mat.shadeColorFactor && !mat.userData.__origShade) {
        mat.userData.__origShade = mat.shadeColorFactor.clone();
      }
    });
  });
}

function tintMToonMaterial(material, targetHex, strength = 0.55, brightnessBoost = 1.0) {
  if (!material) return;
  const target = new THREE.Color(targetHex);
  const base = material.userData?.__origColor
    ? material.userData.__origColor.clone()
    : new THREE.Color('#FFFFFF');
  const white = new THREE.Color('#FFFFFF');
  const neutralBase = base.lerp(white, 0.45);
  const blended = neutralBase.lerp(target, strength);
  if (brightnessBoost !== 1.0) {
    blended.multiplyScalar(brightnessBoost);
  }
  if (material.color) {
    material.color.copy(blended);
  }
  if (material.shadeColorFactor) {
    const shade = new THREE.Color('#CBD5E1').lerp(target, Math.min(1, strength + 0.18));
    material.shadeColorFactor.copy(shade);
  }
  if ('emissive' in material && material.emissive && brightnessBoost > 1.05) {
    material.emissive.copy(target).multiplyScalar(0.05);
  }
  material.needsUpdate = true;
}

function applyTrainerCustomizationToVrm(vrm, cfg) {
  const hairEntry = findPaletteEntry(HAIR_COLORS, cfg.hairColor, HAIR_COLORS[0]);
  const eyeEntry = findPaletteEntry(EYE_COLORS, cfg.eyeColor, EYE_COLORS[2]);
  const skinEntry = findPaletteEntry(SKIN_TONES, cfg.skinTone, SKIN_TONES[1]);
  const shirtEntry = findPaletteEntry(GARMENT_COLORS, cfg.shirtColor, GARMENT_COLORS[0]);
  const outerEntry = findPaletteEntry(
    GARMENT_COLORS,
    cfg.outerwear !== 'none' ? cfg.outerwearColor : cfg.shirtColor,
    GARMENT_COLORS[0]
  );
  const pantsEntry = findPaletteEntry(GARMENT_COLORS, cfg.pantsColor, GARMENT_COLORS[3]);
  const shoesEntry = findPaletteEntry(GARMENT_COLORS, cfg.shoesColor, GARMENT_COLORS[0]);

  const seenMats = new Set();
  vrm.scene.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.castShadow = true;
    obj.receiveShadow = true;
    obj.frustumCulled = false;

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    mats.forEach((mat) => {
      if (!mat || seenMats.has(mat)) return;
      seenMats.add(mat);
      const name = String(mat.name || '');

      if (/\(Outline\)/i.test(name)) {
        if (mat.color) mat.color.set('#111827');
        return;
      }

      if (/HAIR/i.test(name)) {
        const isBlack = cfg.hairColor === 'black';
        tintMToonMaterial(mat, hairEntry.hex, isBlack ? 0.62 : 0.82, isBlack ? 0.92 : 1.06);
      } else if (/EyeIris/i.test(name)) {
        tintMToonMaterial(mat, eyeEntry.hex, 0.86, 1.12);
      } else if (/SKIN|FACE|BODY/i.test(name)) {
        const isFair = cfg.skinTone === 'fair' || cfg.skinTone === 'light';
        tintMToonMaterial(mat, skinEntry.hex, isFair ? 0.54 : 0.72, 1.01);
      } else if (/Tops|Jacket|Hoodie|Cloth/i.test(name)) {
        const neutralDark = outerEntry.id === 'obsidian';
        tintMToonMaterial(mat, outerEntry.hex, neutralDark ? 0.35 : 0.72, neutralDark ? 0.85 : 1.02);
      } else if (/Inner|Shirt/i.test(name)) {
        tintMToonMaterial(mat, shirtEntry.hex, 0.68, 1.0);
      } else if (/Bottoms|Pants|Skirt/i.test(name)) {
        const neutralDark = pantsEntry.id === 'obsidian';
        tintMToonMaterial(mat, pantsEntry.hex, neutralDark ? 0.32 : 0.68, neutralDark ? 0.85 : 0.98);
      } else if (/Shoes|Boots/i.test(name)) {
        const neutralDark = shoesEntry.id === 'obsidian';
        tintMToonMaterial(mat, shoesEntry.hex, neutralDark ? 0.3 : 0.7, 1.0);
      }
    });
  });
}

function disposeAttachedProps(vrm) {
  const bones = [
    'head',
    'neck',
    'chest',
    'hips',
    'leftLowerArm',
    'rightLowerArm',
    'leftUpperLeg',
    'rightUpperLeg',
    'leftFoot',
    'rightFoot',
  ];
  for (const boneName of bones) {
    const node = vrm.humanoid?.getNormalizedBoneNode(boneName);
    if (!node) continue;
    const toRemove = node.children.filter((c) => c.userData?.__vrmModularProp);
    for (const child of toRemove) {
      node.remove(child);
      child.traverse?.((obj) => {
        obj.geometry?.dispose?.();
        const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
        mats.forEach((m) => m?.dispose?.());
      });
    }
  }
}

function tagModularProp(obj) {
  obj.userData.__vrmModularProp = true;
  return obj;
}

function alignPropToSceneAxes(boneNode, vrm) {
  return alignPropToVrmForward(boneNode, vrm);
}

/**
 * Attaches calibrated 3D accessories, Pokéball belt clasp, coat-tails, headwear,
 * eyewear, scarves, headphones, backpacks, wristgear, and cheek details directly
 * onto the VRM normalized humanoid skeleton bones using scene-aligned coordinate transforms.
 */
function attachModularGearToVrmBones(vrm, cfg) {
  disposeAttachedProps(vrm);
  const h = vrm.humanoid;
  if (!h) return;

  vrm.scene.updateMatrixWorld(true);

  const headNode = h.getNormalizedBoneNode('head');
  const neckNode = h.getNormalizedBoneNode('neck');
  const chestNode = h.getNormalizedBoneNode('chest') || h.getNormalizedBoneNode('upperChest');
  const hipsNode = h.getNormalizedBoneNode('hips');
  const leftForearm = h.getNormalizedBoneNode('leftLowerArm');
  const rightForearm = h.getNormalizedBoneNode('rightLowerArm');
  const leftHand = h.getNormalizedBoneNode('leftHand');
  const rightHand = h.getNormalizedBoneNode('rightHand');

  // Apply sculpted/native VRM hairstyle, custom eye iris style & facial details / garment trims
  const hairEntry = findPaletteEntry(HAIR_COLORS, cfg?.hairColor, HAIR_COLORS[0]);
  const eyeEntry = findPaletteEntry(EYE_COLORS, cfg?.eyeColor, EYE_COLORS[2]);
  applyVrmHairStyle(vrm, cfg, hairEntry);
  applyVrmEyeStyleTexture(vrm, cfg, eyeEntry.hex);
  attachVrmFacialDetailsAndGarmentTrims(vrm, cfg);

  const outerPalette = findPaletteEntry(
    GARMENT_COLORS,
    cfg?.outerwear !== 'none' ? cfg?.outerwearColor : cfg?.shirtColor,
    GARMENT_COLORS[2]
  );
  const accentMat = new THREE.MeshStandardMaterial({
    color: outerPalette.hex,
    roughness: 0.45,
    metalness: 0.15,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: '#0F172A',
    roughness: 0.45,
    metalness: 0.35,
  });
  const whiteMat = new THREE.MeshStandardMaterial({
    color: '#F8FAFC',
    roughness: 0.38,
    metalness: 0.1,
  });
  const cyanGlowMat = new THREE.MeshStandardMaterial({
    color: '#20E6F0',
    emissive: '#06B6D4',
    emissiveIntensity: 0.65,
    roughness: 0.25,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: '#E2E8F0',
    metalness: 0.75,
    roughness: 0.24,
  });

  const acc = cfg?.accessories || {};

  // Tightly measure VRM head geometry envelope so caps/glasses frame hair & eyes cleanly
  const headR = 0.106;
  const faceCenterY = 0.102;

  // 1. HEADWEAR mounted scene-forward (+Z) onto VRM head bone
  if (headNode && acc.headwear && acc.headwear !== 'none') {
    const hwRoot = alignPropToSceneAxes(headNode, vrm);
    const hw = new THREE.Group();
    hw.name = `vrm_headwear_${acc.headwear}`;
    hw.position.set(0, faceCenterY + 0.042, -0.012);
    hwRoot.add(hw);

    if (acc.headwear === 'trainer_cap') {
      hw.position.set(0, faceCenterY + 0.024, -0.015);
      hw.rotation.x = -0.02;
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(headR * 1.14, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.48),
        accentMat
      );
      dome.scale.set(1.03, 0.86, 1.07);
      dome.castShadow = true;
      const frontPatch = new THREE.Mesh(
        new THREE.SphereGeometry(headR * 1.148, 16, 10, -Math.PI * 0.2, Math.PI * 0.4, 0.2, 0.68),
        whiteMat
      );
      frontPatch.rotation.y = Math.PI * 0.5;
      frontPatch.scale.set(1.07, 0.86, 1.03);
      const brim = new THREE.Mesh(
        new THREE.CylinderGeometry(
          headR * 1.11,
          headR * 1.19,
          0.012,
          18,
          1,
          false,
          -Math.PI * 0.34,
          Math.PI * 0.68
        ),
        accentMat
      );
      brim.position.set(0, -0.002, headR * 0.58);
      brim.rotation.x = 0.14;
      hw.add(dome, frontPatch, brim);
    } else if (acc.headwear === 'knit_beanie') {
      const crown = new THREE.Mesh(
        new THREE.SphereGeometry(headR * 1.06, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.54),
        accentMat
      );
      const cuff = new THREE.Mesh(new THREE.TorusGeometry(headR * 1.05, 0.016, 10, 24), darkMat);
      cuff.rotation.x = Math.PI * 0.5;
      hw.add(crown, cuff);
    } else if (acc.headwear === 'sport_visor') {
      const band = new THREE.Mesh(new THREE.TorusGeometry(headR * 1.04, 0.012, 10, 24), whiteMat);
      band.rotation.x = Math.PI * 0.5;
      const visor = new THREE.Mesh(
        new THREE.CylinderGeometry(
          headR * 1.14,
          headR * 1.18,
          0.01,
          18,
          1,
          false,
          -Math.PI * 0.35,
          Math.PI * 0.7
        ),
        cyanGlowMat
      );
      visor.position.set(0, -0.002, headR * 0.42);
      visor.rotation.x = 0.14;
      hw.position.y -= 0.012;
      hw.add(band, visor);
    } else if (acc.headwear === 'explorer_hat') {
      const crown = new THREE.Mesh(
        new THREE.CylinderGeometry(headR * 0.96, headR * 1.04, 0.072, 22),
        darkMat
      );
      crown.position.y = 0.032;
      const brim = new THREE.Mesh(
        new THREE.CylinderGeometry(headR * 1.04, headR * 1.42, 0.014, 24),
        accentMat
      );
      brim.position.y = -0.004;
      hw.position.y += 0.014;
      hw.add(crown, brim);
    }
  }

  // 2. EYEWEAR aligned scene-forward (+Z) onto VRM eye plane
  if (headNode && acc.eyewear && acc.eyewear !== 'none') {
    const ewRoot = alignPropToSceneAxes(headNode, vrm);
    const ew = new THREE.Group();
    ew.name = `vrm_eyewear_${acc.eyewear}`;
    const isForehead = acc.eyewear === 'arena_goggles';
    ew.position.set(
      0,
      isForehead ? faceCenterY + 0.056 : faceCenterY - 0.006,
      isForehead ? 0.104 : 0.112
    );
    if (isForehead) ew.rotation.x = -0.35;

    const frameMat =
      acc.eyewear === 'arena_goggles'
        ? accentMat
        : acc.eyewear === 'tactical_glasses'
          ? metalMat
          : darkMat;
    const lensMat = new THREE.MeshPhysicalMaterial({
      color:
        acc.eyewear === 'sport_sunglasses'
          ? '#070B14'
          : acc.eyewear === 'arena_goggles'
            ? '#38BDF8'
            : '#E0F2FE',
      transparent: true,
      opacity: acc.eyewear === 'sport_sunglasses' ? 0.88 : 0.42,
      roughness: 0.12,
      metalness: 0.4,
    });

    for (const sign of [-1, 1]) {
      const lx = sign * 0.033;
      if (acc.eyewear === 'sport_sunglasses') {
        const lens = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.02, 0.008), lensMat);
        lens.position.x = lx;
        lens.rotation.y = sign * -0.14;
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.007, 0.01), frameMat);
        bar.position.set(lx, 0.009, 0);
        bar.rotation.y = sign * -0.14;
        ew.add(lens, bar);
      } else {
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.017, 0.0038, 8, 20), frameMat);
        rim.position.x = lx;
        const glass = new THREE.Mesh(new THREE.CircleGeometry(0.016, 16), lensMat);
        glass.position.x = lx;
        ew.add(rim, glass);
      }
    }
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.004, 0.005), frameMat);
    ew.add(bridge);
    ewRoot.add(ew);
  }

  // 3. NECKWEAR (`crimson_scarf`, `neckerchief`, `headphones`, `pendant`)
  if (neckNode && acc.neck && acc.neck !== 'none') {
    const nkRoot = alignPropToSceneAxes(neckNode, vrm);
    const nk = new THREE.Group();
    nk.name = `vrm_neck_${acc.neck}`;
    nkRoot.add(nk);
    if (acc.neck === 'crimson_scarf') {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.019, 10, 22), accentMat);
      ring.rotation.x = Math.PI * 0.48;
      ring.position.set(0, 0.01, 0.004);
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.16, 0.012), accentMat);
      tail.position.set(0.034, -0.075, 0.058);
      tail.rotation.z = -0.14;
      nk.add(ring, tail);
    } else if (acc.neck === 'headphones') {
      const arc = new THREE.Mesh(
        new THREE.TorusGeometry(0.068, 0.008, 8, 22, Math.PI * 1.25),
        darkMat
      );
      arc.rotation.x = Math.PI * 0.45;
      arc.rotation.z = -Math.PI * 0.125;
      nk.add(arc);
      for (const sign of [-1, 1]) {
        const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.016, 14), darkMat);
        cup.rotation.z = Math.PI * 0.5;
        cup.position.set(sign * 0.064, 0.002, 0.028);
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.01, 0.016, 14), cyanGlowMat);
        ring.rotation.y = sign * Math.PI * 0.5;
        ring.position.set(sign * 0.073, 0.002, 0.028);
        nk.add(cup, ring);
      }
    } else if (acc.neck === 'pendant') {
      const cord = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.0032, 8, 20), darkMat);
      cord.rotation.x = Math.PI * 0.44;
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.013, 0), cyanGlowMat);
      crystal.position.set(0, -0.048, 0.062);
      nk.add(cord, crystal);
    } else if (acc.neck === 'neckerchief') {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.01, 8, 20), accentMat);
      ring.rotation.x = Math.PI * 0.46;
      const knot = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.065, 10), accentMat);
      knot.position.set(0, -0.04, 0.06);
      knot.rotation.x = Math.PI * 0.94;
      nk.add(ring, knot);
    }
  }

  // 4. BACK GEAR (`field_backpack`, `compact_sling`, `champion_pack`) strictly BEHIND chest (-Z)
  if (chestNode && acc.back && acc.back !== 'none') {
    const bkRoot = alignPropToSceneAxes(chestNode, vrm);
    const bk = new THREE.Group();
    bk.name = `vrm_back_${acc.back}`;
    bk.position.set(0, 0.03, -0.155);
    bkRoot.add(bk);

    if (acc.back === 'field_backpack') {
      const pack = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.24, 0.10), darkMat);
      pack.castShadow = true;
      const flap = new THREE.Mesh(new THREE.BoxGeometry(0.204, 0.072, 0.108), accentMat);
      flap.position.y = 0.086;
      bk.add(pack, flap);
    } else if (acc.back === 'compact_sling') {
      const bag = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.19, 0.08), accentMat);
      bag.rotation.z = 0.26;
      bag.castShadow = true;
      bk.add(bag);
    } else if (acc.back === 'champion_pack') {
      const core = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.06, 0.22, 16), darkMat);
      bk.add(core);
      for (const sign of [-1, 1]) {
        const wing = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.14, 0.02), cyanGlowMat);
        wing.position.set(sign * 0.10, 0.035, -0.018);
        wing.rotation.z = sign * -0.25;
        bk.add(wing);
      }
    }
  }

  // 5. WRIST GEAR mounted precisely along elbow -> hand vector so it never floats!
  if (acc.wrist && acc.wrist !== 'none') {
    const pairs =
      acc.wrist === 'dual_gauntlet' && rightForearm && rightHand
        ? [
            { arm: leftForearm, hand: leftHand },
            { arm: rightForearm, hand: rightHand },
          ]
        : leftForearm && leftHand
          ? [{ arm: leftForearm, hand: leftHand }]
          : [];

    pairs.forEach(({ arm, hand }, idx) => {
      const pElbow = new THREE.Vector3();
      const pHand = new THREE.Vector3();
      arm.getWorldPosition(pElbow);
      hand.getWorldPosition(pHand);
      const localWristPos = arm.worldToLocal(pElbow.clone().lerp(pHand, 0.82));
      const axisDir = localWristPos.clone().normalize();
      if (axisDir.lengthSq() < 0.001) return;

      const wr = tagModularProp(new THREE.Group());
      wr.name = `vrm_wrist_${acc.wrist}_${idx}`;
      wr.position.copy(localWristPos);
      wr.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axisDir);

      const cuff = new THREE.Mesh(
        new THREE.CylinderGeometry(
          0.033,
          0.031,
          acc.wrist === 'dual_gauntlet' ? 0.062 : 0.03,
          16
        ),
        acc.wrist === 'power_wristband' ? accentMat : darkMat
      );
      wr.add(cuff);
      if (acc.wrist === 'mega_bracelet') {
        const keystone = new THREE.Mesh(new THREE.OctahedronGeometry(0.012, 1), cyanGlowMat);
        keystone.position.set(0, 0, 0.035);
        wr.add(keystone);
      } else if (acc.wrist === 'dual_gauntlet') {
        const plate = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.04, 0.012), cyanGlowMat);
        plate.position.set(0, 0, 0.033);
        wr.add(plate);
      }
      arm.add(wr);
    });
  }

  // 6. OUTERWEAR TRENCH TAIL & BELT POKÉBALL CLASP aligned on hips
  if (hipsNode) {
    const hipRoot = alignPropToSceneAxes(hipsNode, vrm);

    if (cfg?.outerwear === 'long_coat') {
      const coat = new THREE.Mesh(
        new THREE.CylinderGeometry(0.165, 0.24, 0.48, 22, 1, true, Math.PI * 0.32, Math.PI * 1.36),
        accentMat
      );
      coat.name = 'vrm_coat_skirt';
      coat.material.side = THREE.DoubleSide;
      coat.scale.set(1, 1, 0.78);
      coat.position.set(0, -0.22, -0.01);
      coat.castShadow = true;
      hipRoot.add(coat);
    }

    const showBall = acc.wrist === 'mega_bracelet' || acc.back !== 'none';
    if (showBall) {
      const orbGroup = new THREE.Group();
      orbGroup.name = 'trainer_pokeball_clasp';
      const topHalf = new THREE.Mesh(
        new THREE.SphereGeometry(0.022, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
        new THREE.MeshStandardMaterial({ color: '#DC2626', roughness: 0.28, metalness: 0.25 })
      );
      const bottomHalf = new THREE.Mesh(
        new THREE.SphereGeometry(0.022, 18, 10, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5),
        new THREE.MeshStandardMaterial({ color: '#F1F5F9', roughness: 0.32, metalness: 0.15 })
      );
      const band = new THREE.Mesh(
        new THREE.TorusGeometry(0.0224, 0.0028, 8, 20),
        new THREE.MeshStandardMaterial({ color: '#0F172A', roughness: 0.35, metalness: 0.65 })
      );
      band.rotation.x = Math.PI / 2;
      const button = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0065, 0.0065, 0.008, 14),
        cyanGlowMat
      );
      button.rotation.x = Math.PI / 2;
      button.position.z = 0.021;
      orbGroup.add(topHalf, bottomHalf, band, button);
      orbGroup.position.set(0.118, 0.015, 0.072);
      orbGroup.rotation.y = 0.32;
      hipRoot.add(orbGroup);
    }
  }
}

function poseVrmHumanoid(vrm) {
  const h = vrm.humanoid;
  if (!h) return {};

  const bone = (name) => h.getNormalizedBoneNode(name);

  const hips = bone('hips');
  const spine = bone('spine');
  const chest = bone('chest');
  const neck = bone('neck');
  const head = bone('head');
  const leftShoulder = bone('leftShoulder');
  const rightShoulder = bone('rightShoulder');
  const leftUpperArm = bone('leftUpperArm');
  const rightUpperArm = bone('rightUpperArm');
  const leftLowerArm = bone('leftLowerArm');
  const rightLowerArm = bone('rightLowerArm');
  const leftHand = bone('leftHand');
  const rightHand = bone('rightHand');
  const leftUpperLeg = bone('leftUpperLeg');
  const rightUpperLeg = bone('rightUpperLeg');
  const leftLowerLeg = bone('leftLowerLeg');
  const rightLowerLeg = bone('rightLowerLeg');

  // Natural confident 3/4 anime trainer stance with gentle relaxed elbow bend
  if (hips) hips.rotation.set(0, 0.16, 0);
  if (spine) spine.rotation.set(0.02, -0.06, 0);
  if (chest) chest.rotation.set(0.02, -0.05, 0);
  if (neck) neck.rotation.set(0.01, -0.04, 0);
  if (head) head.rotation.set(-0.02, -0.07, 0);

  if (leftShoulder) leftShoulder.rotation.set(0, 0, 0.08);
  if (rightShoulder) rightShoulder.rotation.set(0, 0, -0.08);

  if (leftUpperArm) leftUpperArm.rotation.set(0.08, -0.06, 1.24);
  if (leftLowerArm) leftLowerArm.rotation.set(-0.34, -0.1, 0.18);
  if (leftHand) leftHand.rotation.set(0, 0, 0.06);

  if (rightUpperArm) rightUpperArm.rotation.set(0.1, 0.08, -1.24);
  if (rightLowerArm) rightLowerArm.rotation.set(-0.38, 0.1, -0.18);
  if (rightHand) rightHand.rotation.set(0, 0, -0.06);

  if (leftUpperLeg) leftUpperLeg.rotation.set(-0.02, 0.05, -0.034);
  if (rightUpperLeg) rightUpperLeg.rotation.set(0.02, -0.04, 0.04);
  if (leftLowerLeg) leftLowerLeg.rotation.set(0.05, 0, 0);
  if (rightLowerLeg) rightLowerLeg.rotation.set(0.03, 0, 0);

  // Relaxed inward finger curls toward palms
  const fingerBaseNames = ['Index', 'Middle', 'Ring', 'Little'];
  for (const side of ['left', 'right']) {
    const sign = side === 'left' ? 1 : -1;
    fingerBaseNames.forEach((finger, idx) => {
      const curl = 0.34 + idx * 0.07;
      const prox = bone(`${side}${finger}Proximal`);
      const inter = bone(`${side}${finger}Intermediate`);
      const dist = bone(`${side}${finger}Distal`);
      if (prox) prox.rotation.z = sign * curl;
      if (inter) inter.rotation.z = sign * (curl * 1.15);
      if (dist) dist.rotation.z = sign * (curl * 0.85);
    });
    const thumbProx = bone(`${side}ThumbProximal`);
    const thumbDist = bone(`${side}ThumbDistal`);
    if (thumbProx) thumbProx.rotation.y = (side === 'left' ? -1 : 1) * 0.24;
    if (thumbDist) thumbDist.rotation.y = (side === 'left' ? -1 : 1) * 0.18;
  }

  return {
    spine,
    chest,
    head,
    leftUpperArm,
    rightUpperArm,
    leftLowerArm,
    rightLowerArm,
    baseChestX: chest ? chest.rotation.x : 0,
    baseChestY: chest ? chest.rotation.y : 0,
    baseSpineX: spine ? spine.rotation.x : 0,
    baseHeadY: head ? head.rotation.y : 0,
    baseHeadX: head ? head.rotation.x : 0,
    baseLuaZ: leftUpperArm ? leftUpperArm.rotation.z : 1.18,
    baseRuaZ: rightUpperArm ? rightUpperArm.rotation.z : -1.2,
  };
}

function applyInitialExpression(vrm, cfg) {
  const em = vrm.expressionManager;
  if (!em) return;
  try {
    ['happy', 'relaxed', 'angry', 'sad'].forEach((k) => {
      try {
        em.setValue(k, 0);
      } catch {
        // ignore missing expression
      }
    });
    if (cfg.expression === 'cheerful') {
      em.setValue('happy', 0.42);
    } else if (cfg.expression === 'confident') {
      em.setValue('happy', 0.18);
    } else if (cfg.expression === 'determined') {
      em.setValue('angry', 0.22);
    } else if (cfg.expression === 'cool') {
      em.setValue('relaxed', 0.26);
    }
  } catch {
    // Some VRM0 expressions differ slightly; safe no-op
  }
}

/**
 * Updates materials, facial expression, and attached 3D accessories/clothing overlays
 * in-place on an already loaded VRM handle for instantaneous 60fps customization.
 */
export function applyVrmLiveCustomization(handle, rawConfig = {}) {
  if (!handle?.vrm) return;
  const cleanCfg = sanitizeCharacterConfig(rawConfig, rawConfig?.gender || 'male');
  handle.config = cleanCfg;
  applyTrainerCustomizationToVrm(handle.vrm, cleanCfg);
  attachModularGearToVrmBones(handle.vrm, cleanCfg);
  applyInitialExpression(handle.vrm, cleanCfg);
  handle.vrm.update(0.016);
}

async function fetchVrmBuffer(url) {
  if (vrmBufferCache.has(url)) {
    return vrmBufferCache.get(url);
  }
  const promise = fetch(url).then((res) => {
    if (!res.ok) throw new Error(`HTTP ${res.status} fetching VRM trainer`);
    return res.arrayBuffer();
  });
  vrmBufferCache.set(url, promise);
  try {
    return await promise;
  } catch (err) {
    vrmBufferCache.delete(url);
    throw err;
  }
}

/**
 * Loads a true rigged anime VRM human Trainer character matching the player's
 * gender & customization (`@pixiv/three-vrm`), poses hands/arms/legs cleanly,
 * applies dynamic color tinting + modular 3D headwear/eyewear/gear overlays,
 * and drives spring bones + natural blinking + outfit change reactions.
 */
export async function loadVrmTrainerModel(rawConfig = {}) {
  const { url, variant, config } = resolveVrmTrainerAsset(rawConfig);
  const loader = new GLTFLoader();
  loader.setCrossOrigin('anonymous');
  loader.register((parser) => new VRMLoaderPlugin(parser));

  let gltf;
  if (typeof fetch === 'function') {
    const buffer = await fetchVrmBuffer(url);
    gltf = await loader.parseAsync(buffer.slice(0), '');
  } else {
    gltf = await loader.loadAsync(url);
  }

  const vrm = gltf?.userData?.vrm;
  if (!vrm) {
    throw new Error('Loaded asset did not contain valid VRM humanoid data.');
  }

  VRMUtils.removeUnnecessaryVertices(gltf.scene);
  VRMUtils.combineSkeletons(gltf.scene);
  VRMUtils.rotateVRM0(vrm);

  captureBaseMaterialColors(vrm);
  applyTrainerCustomizationToVrm(vrm, config);
  const rig = poseVrmHumanoid(vrm);
  attachModularGearToVrmBones(vrm, config);
  applyInitialExpression(vrm, config);
  vrm.update(0.016);

  // Normalize full human Trainer cleanly to 1.72m and ground feet strictly on y = 0
  const wrapper = new THREE.Group();
  wrapper.name = `trainer_vrm_${variant}`;
  wrapper.add(vrm.scene);

  wrapper.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(wrapper);
  const rawSize = new THREE.Vector3();
  rawBox.getSize(rawSize);
  const targetHeight = 1.72;
  const scaleFactor = targetHeight / Math.max(rawSize.y || 1.6, 0.5);
  vrm.scene.scale.setScalar(scaleFactor);

  wrapper.updateMatrixWorld(true);
  const scaledBox = new THREE.Box3().setFromObject(wrapper);
  const center = new THREE.Vector3();
  scaledBox.getCenter(center);

  vrm.scene.position.x -= center.x;
  vrm.scene.position.z -= center.z;
  vrm.scene.position.y -= scaledBox.min.y;

  let nextBlinkAt = 2.6;
  let reactionElapsed = 99;
  const reactionDuration = 0.6;
  let reactionKind = 'equip';

  return {
    group: wrapper,
    vrm,
    variant,
    config,
    isTrue3DModel: true,
    modelKind: 'vrm',
    triggerEquipReaction(kind = 'equip') {
      reactionKind = kind;
      reactionElapsed = 0;
    },
    update(time, dt, reducedMotion = false) {
      if (reducedMotion) {
        vrm.update(0);
        return;
      }

      let extraHeadX = 0;
      let extraHeadY = 0;
      let extraChestY = 0;
      let extraArm = 0;

      if (reactionElapsed < reactionDuration) {
        reactionElapsed += dt;
        const p = Math.min(1, reactionElapsed / reactionDuration);
        const bell = Math.sin(p * Math.PI);
        if (reactionKind === 'preset' || reactionKind === 'gender') {
          extraChestY = Math.sin(p * Math.PI * 2) * 0.14;
          extraArm = bell * 0.08;
        } else {
          extraHeadX = Math.sin(p * Math.PI * 2) * 0.09;
          extraHeadY = bell * 0.08;
          extraArm = bell * 0.06;
        }
      }

      if (rig.chest) {
        rig.chest.rotation.x = rig.baseChestX + Math.sin(time * 1.9) * 0.018;
        rig.chest.rotation.y = rig.baseChestY + extraChestY;
      }
      if (rig.spine) {
        rig.spine.rotation.x = rig.baseSpineX + Math.sin(time * 1.9) * 0.01;
      }
      if (rig.head) {
        rig.head.rotation.y = rig.baseHeadY + Math.sin(time * 0.72) * 0.035 + extraHeadY;
        rig.head.rotation.x = rig.baseHeadX + Math.sin(time * 1.9 + 0.4) * 0.012 + extraHeadX;
      }
      if (rig.leftUpperArm) {
        rig.leftUpperArm.rotation.z = rig.baseLuaZ + Math.sin(time * 1.9) * 0.018 + extraArm;
      }
      if (rig.rightUpperArm) {
        rig.rightUpperArm.rotation.z = rig.baseRuaZ - Math.sin(time * 1.9) * 0.018 - extraArm;
      }

      if (vrm.expressionManager) {
        let blinkWeight = 0;
        if (time >= nextBlinkAt) {
          const blinkAge = time - nextBlinkAt;
          if (blinkAge <= 0.16) {
            blinkWeight = Math.sin((blinkAge / 0.16) * Math.PI);
          } else {
            nextBlinkAt = time + 3.0 + ((Math.sin(time * 7.3) + 1) * 1.2);
          }
        }
        try {
          vrm.expressionManager.setValue('blink', blinkWeight);
        } catch {
          // Safe fallback if blink expression absent
        }
      }

      vrm.update(dt);
    },
  };
}

const portraitCache = new Map();
const portraitPromiseCache = new Map();
function getPortraitOffscreenRenderer() {
  return getSharedOffscreenWebGLRenderer(220, 220);
}

/**
 * Renders (and caches) a crisp 3D VRM portrait bust PNG data URL for the Trainer Profile
 * identity badge & Character Studio 3D bust thumbnails. Returns null cleanly offline or SSR.
 */
export async function renderVrmPortraitBustDataUrl(rawConfig = {}, { focus = 'bust' } = {}) {
  const cleanCfg = sanitizeCharacterConfig(rawConfig, rawConfig?.gender || 'male');
  const sig = `${focus}|${JSON.stringify(cleanCfg)}`;
  if (portraitCache.has(sig)) {
    return portraitCache.get(sig);
  }
  if (portraitPromiseCache.has(sig)) {
    return portraitPromiseCache.get(sig);
  }

  const job = (async () => {
    const renderer = getPortraitOffscreenRenderer();
    if (!renderer) return null;

    const handle = await loadVrmTrainerModel(cleanCfg);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#070C17');

    const hemi = new THREE.HemisphereLight('#E0ECFF', '#131A2D', 0.9);
    const key = new THREE.DirectionalLight('#FFF5E8', 1.65);
    key.position.set(-1.5, 2.6, 3.0);
    const rim = new THREE.DirectionalLight('#20E6F0', 0.95);
    rim.position.set(1.8, 1.8, -2.2);
    scene.add(hemi, key, rim, handle.group);

    const camera = new THREE.PerspectiveCamera(26, 1, 0.08, 15);
    if (focus === 'eyes') {
      camera.fov = 18;
      camera.updateProjectionMatrix();
      camera.position.set(0.02, 1.54, 0.42);
      camera.lookAt(0, 1.52, 0);
    } else if (focus === 'face') {
      camera.fov = 22;
      camera.updateProjectionMatrix();
      camera.position.set(0.05, 1.50, 0.56);
      camera.lookAt(0, 1.47, 0);
    } else {
      camera.position.set(0.14, 1.50, 0.84);
      camera.lookAt(0, 1.43, 0);
    }

    renderer.render(scene, camera);
    const url = renderer.domElement.toDataURL('image/png');

    scene.remove(handle.group);
    handle.group.traverse((obj) => {
      obj.geometry?.dispose?.();
      const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
      mats.forEach((m) => m?.dispose?.());
    });

    if (portraitCache.size >= 80) {
      const firstKey = portraitCache.keys().next().value;
      portraitCache.delete(firstKey);
    }
    portraitCache.set(sig, url);
    return url;
  })();

  portraitPromiseCache.set(sig, job);
  try {
    return await job;
  } finally {
    portraitPromiseCache.delete(sig);
  }
}
