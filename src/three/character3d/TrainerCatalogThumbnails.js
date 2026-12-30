import * as THREE from 'three';
import { GARMENT_COLORS } from '../../character/characterCatalog.js';
import { sanitizeCharacterConfig } from '../../character/characterValidation.js';
import { disposeThreeHierarchy } from '../materialHelpers.js';
import { buildAdultTrainer3D } from './AdultTrainerProps.js';
import {
  addAnimeOutline,
  createAccentMetalMaterial,
  createAnimeToonMaterial,
} from './AdultTrainerMaterials.js';
import { getSharedOffscreenWebGLRenderer } from './sharedOffscreenRenderer.js';

const COLOR_MAP = new Map(GARMENT_COLORS.map((c) => [c.id, c]));
const THUMBNAIL_CACHE = new Map();
const MAX_CACHE_SIZE = 260;

function getOffscreenRenderer() {
  return getSharedOffscreenWebGLRenderer(220, 144);
}

function buildThumbnailLighting(scene) {
  const hemi = new THREE.HemisphereLight('#F0F6FF', '#1E293B', 1.15);
  const key = new THREE.DirectionalLight('#FFF8EE', 1.85);
  key.position.set(-1.8, 2.8, 3.4);
  const rim = new THREE.DirectionalLight('#20E6F0', 1.15);
  rim.position.set(2.0, 1.8, -2.5);
  scene.add(hemi, key, rim);
}

/**
 * Builds standalone floating 3D apparel / gear item sculptures for Shirts, Jackets, Pants,
 * Shoes, and Accessories cards so each option card displays clear recognizable product geometry.
 */
function buildStandaloneGearProp(slotKind, itemId, colorId) {
  const palette = COLOR_MAP.get(colorId) || GARMENT_COLORS[2];
  const mat = createAnimeToonMaterial(palette.hex);
  const shadeMat = createAnimeToonMaterial(palette.shade);
  const whiteMat = createAnimeToonMaterial('#F8FAFC');
  const darkMat = createAnimeToonMaterial('#111827');
  const cyanMat = createAnimeToonMaterial('#20E6F0', {
    emissive: '#06B6D4',
    emissiveIntensity: 0.45,
  });
  const metalMat = createAccentMetalMaterial('#E2E8F0');

  const g = new THREE.Group();

  if (slotKind === 'shirt' || slotKind === 'outerwear') {
    const isJacket = slotKind === 'outerwear';
    const isOpen = itemId === 'open_jacket' || itemId === 'long_coat';
    const torsoH = itemId === 'long_coat' ? 0.58 : 0.42;

    if (itemId === 'none') {
      const hanger = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.012, 8, 24), metalMat);
      g.add(hanger);
      return g;
    }

    // Sleek tailored shoulder yoke / inner tee silhouette for distinct garment recognition
    if (isOpen) {
      const innerTee = new THREE.Mesh(
        new THREE.CylinderGeometry(0.125, 0.115, torsoH * 0.92, 16),
        darkMat
      );
      innerTee.scale.set(1.06, 1, 0.58);
      g.add(innerTee);

      for (const sign of [-1, 1]) {
        const panel = new THREE.Mesh(new THREE.BoxGeometry(0.11, torsoH, 0.14), mat);
        panel.position.set(sign * 0.09, 0, 0.018);
        addAnimeOutline(panel, 1.03);
        const lapel = new THREE.Mesh(new THREE.BoxGeometry(0.032, torsoH * 0.55, 0.02), shadeMat);
        lapel.position.set(sign * 0.044, torsoH * 0.18, 0.088);
        lapel.rotation.z = sign * -0.14;
        g.add(panel, lapel);
      }
      const backPanel = new THREE.Mesh(new THREE.BoxGeometry(0.27, torsoH, 0.06), shadeMat);
      backPanel.position.set(0, 0, -0.05);
      addAnimeOutline(backPanel, 1.03);
      g.add(backPanel);
    } else {
      const torsoMat = itemId === 'casual_shirt' ? whiteMat : mat;
      const torso = new THREE.Mesh(
        new THREE.CylinderGeometry(0.148, 0.132, torsoH, 18),
        torsoMat
      );
      torso.scale.set(1.12, 1, 0.64);
      addAnimeOutline(torso, 1.03);
      g.add(torso);
    }

    if (itemId !== 'sleeveless' && itemId !== 'field_vest') {
      const isShort = itemId === 'tshirt' || itemId === 'sportswear' || itemId === 'trainer_tunic';
      const sleeveLen = isShort ? 0.15 : 0.33;
      const sleeveMat = itemId === 'casual_shirt' ? whiteMat : mat;
      for (const sign of [-1, 1]) {
        const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.044, sleeveLen, 14), sleeveMat);
        sleeve.position.set(sign * 0.21, torsoH * 0.26 - sleeveLen * 0.28, 0);
        sleeve.rotation.z = sign * 0.36;
        addAnimeOutline(sleeve, 1.035);
        g.add(sleeve);
      }
    }

    if (itemId === 'mockneck') {
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.082, 0.085, 16), shadeMat);
      collar.position.y = torsoH * 0.54;
      addAnimeOutline(collar, 1.03);
      const badge = new THREE.Mesh(new THREE.OctahedronGeometry(0.032, 0), cyanMat);
      badge.position.set(0, 0.08, 0.102);
      g.add(collar, badge);
    } else if (itemId === 'casual_shirt') {
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.092, 0.045, 16), whiteMat);
      collar.position.y = torsoH * 0.52;
      const tie = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.22, 0.018), shadeMat);
      tie.position.set(0, 0.06, 0.098);
      g.add(collar, tie);
    } else if (itemId === 'trainer_tunic') {
      const sash = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.34, 0.19), shadeMat);
      sash.rotation.z = 0.58;
      const belt = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.045, 0.19), darkMat);
      belt.position.y = -0.06;
      g.add(sash, belt);
    } else if (itemId === 'sleeveless') {
      const trim = new THREE.Mesh(new THREE.TorusGeometry(0.078, 0.014, 8, 18), cyanMat);
      trim.rotation.x = Math.PI * 0.45;
      trim.position.y = torsoH * 0.48;
      g.add(trim);
    } else if (isJacket) {
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.095, 0.075, 16, 1, true), shadeMat);
      collar.material.side = THREE.DoubleSide;
      collar.position.y = torsoH * 0.52;
      g.add(collar);
      if (itemId === 'bomber_jacket') {
        const hemRib = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.142, 0.06, 18), darkMat);
        hemRib.scale.set(1.1, 1, 0.65);
        hemRib.position.y = -torsoH * 0.46;
        g.add(hemRib);
      } else if (itemId === 'long_coat') {
        const belt = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.04, 0.21), darkMat);
        belt.position.y = 0.02;
        g.add(belt);
      }
    }
    if (itemId === 'hoodie') {
      const hood = new THREE.Mesh(new THREE.TorusGeometry(0.098, 0.034, 10, 18), shadeMat);
      hood.rotation.x = Math.PI * 0.45;
      hood.position.set(0, torsoH * 0.48, -0.02);
      const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.11, 0.02), shadeMat);
      pocket.position.set(0, -0.1, 0.098);
      g.add(hood, pocket);
    }
    if (itemId === 'sportswear' || itemId === 'windbreaker') {
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.065, 0.195), whiteMat);
      band.position.y = 0.05;
      g.add(band);
    }
    if (itemId === 'tshirt') {
      const neckRing = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.012, 8, 18), whiteMat);
      neckRing.rotation.x = Math.PI * 0.48;
      neckRing.position.y = torsoH * 0.48;
      const crest = new THREE.Mesh(new THREE.SphereGeometry(0.026, 12, 10), whiteMat);
      crest.scale.set(1, 1, 0.35);
      crest.position.set(0, 0.09, 0.095);
      g.add(neckRing, crest);
    }
    if (itemId === 'field_vest') {
      for (const sign of [-1, 1]) {
        const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.082, 0.03), shadeMat);
        pocket.position.set(sign * 0.075, -0.06, 0.095);
        g.add(pocket);
      }
    }
  } else if (slotKind === 'pants') {
    const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.155, 0.10, 18), mat);
    waist.scale.set(1.05, 1, 0.72);
    waist.position.y = 0.18;
    addAnimeOutline(waist, 1.03);
    g.add(waist);

    if (itemId === 'ace_bottoms') {
      const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.24, 0.22, 20), mat);
      skirt.scale.set(1.05, 1, 0.75);
      skirt.position.y = 0.06;
      addAnimeOutline(skirt, 1.03);
      const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.228, 0.238, 0.024, 20), whiteMat);
      stripe.scale.set(1.05, 1, 0.75);
      stripe.position.y = -0.02;
      g.add(skirt, stripe);
    }

    const legLen = itemId === 'shorts' ? 0.18 : 0.42;
    for (const sign of [-1, 1]) {
      const leg = new THREE.Mesh(
        new THREE.CylinderGeometry(0.072, 0.056, legLen, 14),
        itemId === 'ace_bottoms' ? darkMat : mat
      );
      leg.position.set(sign * 0.085, 0.14 - legLen * 0.5, 0);
      addAnimeOutline(leg, 1.032);
      g.add(leg);

      if (itemId === 'cargo_pants') {
        const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.09, 0.08), shadeMat);
        pocket.position.set(sign * 0.155, 0.0, 0);
        addAnimeOutline(pocket, 1.04);
        g.add(pocket);
      } else if (itemId === 'sports_trousers') {
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.014, legLen * 0.92, 0.02), whiteMat);
        stripe.position.set(sign * 0.148, 0.14 - legLen * 0.5, 0);
        g.add(stripe);
      }
    }
  } else if (slotKind === 'shoes') {
    const bootH = itemId === 'boots' ? 0.24 : itemId === 'cyber_hitops' ? 0.18 : 0.10;
    for (const sign of [-1, 1]) {
      const shoe = new THREE.Group();
      shoe.position.set(sign * 0.12, -0.05, 0);
      shoe.rotation.y = sign * -0.15;
      const sole = new THREE.Mesh(
        new THREE.BoxGeometry(0.11, 0.036, 0.26),
        itemId === 'boots' ? darkMat : whiteMat
      );
      sole.position.set(0, -0.04, 0.04);
      addAnimeOutline(sole, 1.035);
      const upper = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.068, 0.22), mat);
      upper.position.set(0, 0.0, 0.03);
      addAnimeOutline(upper, 1.035);
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.058, bootH, 14), mat);
      collar.position.set(0, bootH * 0.5, -0.03);
      addAnimeOutline(collar, 1.035);
      shoe.add(sole, upper, collar);
      if (itemId === 'cyber_hitops') {
        const strap = new THREE.Mesh(new THREE.CylinderGeometry(0.060, 0.060, 0.026, 14), cyanMat);
        strap.position.set(0, bootH * 0.72, -0.03);
        shoe.add(strap);
      }
      g.add(shoe);
    }
  } else {
    // Accessories (`headwear`, `eyewear`, `neck`, `back`, `wrist`)
    if (itemId === 'none') {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.012, 8, 24), darkMat);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.016, 0.016), darkMat);
      bar.rotation.z = 0.78;
      g.add(ring, bar);
      return g;
    }

    if (itemId === 'trainer_cap' || itemId === 'knit_beanie' || itemId === 'sport_visor' || itemId === 'explorer_hat') {
      const redMat = createAnimeToonMaterial('#EF4444');
      if (itemId === 'sport_visor') {
        const band = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.02, 10, 24), whiteMat);
        band.rotation.x = Math.PI * 0.5;
        const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.16, 0.018, 16, 1, false, -1, 2), cyanMat);
        brim.position.z = 0.06;
        g.add(band, brim);
      } else {
        const crown = new THREE.Mesh(
          new THREE.SphereGeometry(0.15, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
          itemId === 'explorer_hat' ? darkMat : redMat
        );
        addAnimeOutline(crown, 1.03);
        g.add(crown);
        if (itemId === 'trainer_cap') {
          const brim = new THREE.Mesh(
            new THREE.CylinderGeometry(0.16, 0.17, 0.016, 16, 1, false, -1, 2),
            redMat
          );
          brim.position.z = 0.05;
          addAnimeOutline(brim, 1.035);
          g.add(brim);
        } else if (itemId === 'explorer_hat') {
          const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.22, 0.02, 20), redMat);
          brim.position.y = -0.01;
          addAnimeOutline(brim, 1.035);
          g.add(brim);
        } else {
          const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.148, 0.024, 10, 22), darkMat);
          cuff.rotation.x = Math.PI * 0.5;
          g.add(cuff);
        }
      }
    } else if (
      itemId === 'round_glasses' ||
      itemId === 'arena_goggles' ||
      itemId === 'tactical_glasses' ||
      itemId === 'sport_sunglasses'
    ) {
      const fMat = itemId === 'arena_goggles' ? createAnimeToonMaterial('#EA580C') : darkMat;
      for (const sign of [-1, 1]) {
        const lens = new THREE.Mesh(
          new THREE.TorusGeometry(0.068, 0.012, 8, 18),
          itemId === 'tactical_glasses' ? metalMat : fMat
        );
        lens.position.x = sign * 0.095;
        const glass = new THREE.Mesh(
          new THREE.CircleGeometry(0.064, 16),
          itemId === 'sport_sunglasses' ? darkMat : cyanMat
        );
        glass.position.x = sign * 0.095;
        g.add(lens, glass);
      }
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.014, 0.014), fMat);
      g.add(bridge);
    } else if (itemId === 'field_backpack' || itemId === 'compact_sling' || itemId === 'champion_pack') {
      const pack = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.30, 0.14),
        itemId === 'champion_pack' ? darkMat : shadeMat
      );
      addAnimeOutline(pack, 1.03);
      g.add(pack);
      if (itemId === 'champion_pack') {
        for (const sign of [-1, 1]) {
          const wing = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, 0.03), cyanMat);
          wing.position.set(sign * 0.14, 0.05, -0.02);
          g.add(wing);
        }
      }
    } else if (itemId === 'mega_bracelet' || itemId === 'power_wristband' || itemId === 'dual_gauntlet') {
      const cuff = new THREE.Mesh(
        new THREE.TorusGeometry(0.11, 0.036, 12, 24),
        itemId === 'power_wristband' ? mat : darkMat
      );
      cuff.rotation.x = Math.PI * 0.45;
      const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.042, 1), cyanMat);
      orb.position.set(0, 0.03, 0.11);
      g.add(cuff, orb);
    } else if (itemId === 'headphones') {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.018, 8, 22, Math.PI * 1.2), darkMat);
      for (const sign of [-1, 1]) {
        const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 14), cyanMat);
        cup.rotation.z = Math.PI * 0.5;
        cup.position.set(sign * 0.13, -0.04, 0);
        g.add(cup);
      }
      g.add(band);
    } else {
      // Neckwear (`crimson_scarf`, `pendant`, `neckerchief`)
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.11, 0.028, 10, 22),
        itemId === 'pendant' ? darkMat : mat
      );
      ring.rotation.x = Math.PI * 0.48;
      const tail = new THREE.Mesh(
        new THREE.BoxGeometry(0.065, 0.24, 0.022),
        itemId === 'pendant' ? cyanMat : mat
      );
      tail.position.set(0.03, -0.13, 0.09);
      g.add(ring, tail);
    }
  }

  return g;
}

/**
 * Generates (and caches) a crisp 3D WebGL thumbnail data-URL for any catalog card.
 * - `hair` / `eyes` / `face`: tight zoomed 3D character portrait bust / macro eyes.
 * - `preset`: full adult 3D trainer mannequin.
 * - `shirt` / `outerwear` / `pants` / `shoes` / `accessories`: standalone floating 3D gear piece!
 * Returns `null` cleanly in non-WebGL / SSR test environments.
 */
export function renderCatalogThumbnailDataUrl({
  slotKind,
  itemId,
  config,
  colorId = null,
}) {
  const safeCfg = sanitizeCharacterConfig(config);
  const sig = `${slotKind}|${itemId}|${safeCfg.gender}|${safeCfg.skinTone}|${safeCfg.hairColor}|${safeCfg.eyeColor}|${colorId || ''}|${
    slotKind === 'face' ? `${safeCfg.expression}|${safeCfg.facialDetail}` : ''
  }`;
  if (THUMBNAIL_CACHE.has(sig)) {
    return THUMBNAIL_CACHE.get(sig);
  }

  const renderer = getOffscreenRenderer();
  if (!renderer) return null;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0B1426');
  buildThumbnailLighting(scene);

  const camera = new THREE.PerspectiveCamera(28, 220 / 144, 0.08, 20);
  let targetObj = null;

  if (slotKind === 'hair' || slotKind === 'eyes' || slotKind === 'face' || slotKind === 'preset') {
    const trainerHandle = buildAdultTrainer3D(safeCfg);
    targetObj = trainerHandle.group;
    scene.add(targetObj);

    if (slotKind === 'eyes') {
      camera.fov = 21;
      camera.updateProjectionMatrix();
      camera.position.set(0.03, 1.56, 0.44);
      camera.lookAt(0, 1.55, 0);
    } else if (slotKind === 'face') {
      camera.fov = 24;
      camera.updateProjectionMatrix();
      camera.position.set(0.06, 1.53, 0.56);
      camera.lookAt(0, 1.50, 0);
    } else if (slotKind === 'hair') {
      camera.fov = 28;
      camera.updateProjectionMatrix();
      camera.position.set(0.18, 1.55, 0.72);
      camera.lookAt(0, 1.49, 0);
    } else {
      // Full adult preset mannequin
      camera.fov = 34;
      camera.updateProjectionMatrix();
      camera.position.set(0.45, 1.04, 2.75);
      camera.lookAt(0, 0.88, 0);
    }
  } else {
    targetObj = buildStandaloneGearProp(slotKind, itemId, colorId);
    targetObj.rotation.y = 0.36;
    targetObj.rotation.x = 0.14;
    scene.add(targetObj);

    targetObj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(targetObj);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    const maxDim = Math.max(size.x, size.y, size.z, 0.25);

    camera.fov = 30;
    camera.updateProjectionMatrix();
    camera.position.set(center.x, center.y + maxDim * 0.18, center.z + maxDim * 2.15);
    camera.lookAt(center);
  }

  renderer.render(scene, camera);
  const dataUrl = renderer.domElement.toDataURL('image/png');

  disposeThreeHierarchy(scene);

  if (THUMBNAIL_CACHE.size >= MAX_CACHE_SIZE) {
    const firstKey = THUMBNAIL_CACHE.keys().next().value;
    THUMBNAIL_CACHE.delete(firstKey);
  }
  THUMBNAIL_CACHE.set(sig, dataUrl);
  return dataUrl;
}
