import * as THREE from 'three';
import { sanitizeCharacterConfig } from '../../character/characterValidation.js';
import { disposeThreeHierarchy } from '../materialHelpers.js';
import { getSharedOffscreenWebGLRenderer } from './sharedOffscreenRenderer.js';
import {
  applyVrmLiveCustomization,
  loadVrmTrainerModel,
  resolveVrmTrainerAsset,
} from '../vrmTrainerLoader.js';
import { renderCatalogThumbnailDataUrl } from './TrainerCatalogThumbnails.js';

const VRM_CARD_CACHE = new Map();
const MAX_CARD_CACHE = 320;

let activeVariantKey = null;
let activeHandlePromise = null;
let sharedScene = null;
let sharedCamera = null;
let renderQueue = Promise.resolve();

const THUMB_W = 224;
const THUMB_H = 154;

export function hasWebGLForCatalog() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') ||
          canvas.getContext('webgl') ||
          canvas.getContext('experimental-webgl'))
    );
  } catch {
    return false;
  }
}

function ensureSharedStage() {
  if (!hasWebGLForCatalog()) return null;
  const renderer = getSharedOffscreenWebGLRenderer(THUMB_W, THUMB_H);
  if (!renderer) return null;
  if (!sharedScene) {
    sharedScene = new THREE.Scene();
    sharedScene.background = new THREE.Color('#0B1426');

    const hemi = new THREE.HemisphereLight('#F0F6FF', '#1E293B', 1.15);
    const key = new THREE.DirectionalLight('#FFF7EC', 1.75);
    key.position.set(-1.6, 2.8, 3.4);
    const fill = new THREE.DirectionalLight('#BFDBFE', 0.85);
    fill.position.set(2.2, 1.8, 2.4);
    const rim = new THREE.DirectionalLight('#20E6F0', 1.15);
    rim.position.set(1.8, 2.2, -2.5);
    sharedScene.add(hemi, key, fill, rim);
  }
  if (!sharedCamera) {
    sharedCamera = new THREE.PerspectiveCamera(26, THUMB_W / THUMB_H, 0.05, 25);
  }
  return { renderer, scene: sharedScene, camera: sharedCamera };
}

async function getReusableVrmHandle(config) {
  const { variant } = resolveVrmTrainerAsset(config);
  if (activeVariantKey === variant && activeHandlePromise) {
    return activeHandlePromise;
  }

  const prevPromise = activeHandlePromise;
  activeVariantKey = variant;
  activeHandlePromise = (async () => {
    if (prevPromise) {
      try {
        const oldHandle = await prevPromise;
        if (oldHandle?.group) {
          sharedScene?.remove(oldHandle.group);
          disposeThreeHierarchy(oldHandle.group);
        }
      } catch {
        // Ignore cleanup failure
      }
    }
    return loadVrmTrainerModel(config);
  })().catch((err) => {
    activeHandlePromise = null;
    activeVariantKey = null;
    throw err;
  });

  return activeHandlePromise;
}

function getBoneWorldPos(vrm, boneName, fallbackVec) {
  const node = vrm?.humanoid?.getNormalizedBoneNode(boneName);
  if (!node) return fallbackVec;
  const out = new THREE.Vector3();
  node.getWorldPosition(out);
  return out;
}

function positionCameraUsingVrmBones(camera, handle, slotKind) {
  handle.group.updateMatrixWorld(true);
  const vrm = handle.vrm;

  const head = getBoneWorldPos(vrm, 'head', new THREE.Vector3(0, 1.46, 0));
  const neck = getBoneWorldPos(vrm, 'neck', new THREE.Vector3(0, 1.38, 0));
  const chest = getBoneWorldPos(vrm, 'chest', new THREE.Vector3(0, 1.18, 0));
  const hips = getBoneWorldPos(vrm, 'hips', new THREE.Vector3(0, 0.92, 0));
  const leftFoot = getBoneWorldPos(vrm, 'leftFoot', new THREE.Vector3(0, 0.08, 0));
  const leftHand = getBoneWorldPos(vrm, 'leftHand', new THREE.Vector3(0.24, 0.85, 0.06));

  if (slotKind === 'hair') {
    const ty = head.y + 0.092;
    camera.fov = 26;
    camera.position.set(head.x + 0.14, ty + 0.035, 0.78);
    camera.lookAt(head.x, ty, head.z);
  } else if (slotKind === 'eyes') {
    const ty = head.y + 0.076;
    camera.fov = 15;
    camera.position.set(head.x + 0.01, ty, 0.42);
    camera.lookAt(head.x, ty, head.z + 0.05);
  } else if (slotKind === 'face') {
    const ty = head.y + 0.068;
    camera.fov = 20;
    camera.position.set(head.x + 0.05, ty + 0.01, 0.50);
    camera.lookAt(head.x, ty, head.z + 0.04);
  } else if (slotKind === 'shirt') {
    const ty = chest.y + 0.06;
    camera.fov = 27;
    camera.position.set(chest.x + 0.16, ty + 0.03, 0.88);
    camera.lookAt(chest.x, ty, chest.z);
  } else if (slotKind === 'outerwear') {
    const ty = chest.y + 0.02;
    camera.fov = 29;
    camera.position.set(chest.x + 0.24, ty + 0.04, 1.05);
    camera.lookAt(chest.x, ty, chest.z);
  } else if (slotKind === 'pants') {
    const ty = hips.y - 0.24;
    camera.fov = 30;
    camera.position.set(hips.x + 0.20, ty + 0.06, 1.12);
    camera.lookAt(hips.x, ty, hips.z);
  } else if (slotKind === 'shoes') {
    const ty = leftFoot.y + 0.04;
    camera.fov = 28;
    camera.position.set(0.24, ty + 0.10, 0.66);
    camera.lookAt(0, ty, 0.04);
  } else if (slotKind === 'accessories.headwear') {
    const ty = head.y + 0.125;
    camera.fov = 25;
    camera.position.set(head.x + 0.16, ty + 0.04, 0.66);
    camera.lookAt(head.x, ty, head.z);
  } else if (slotKind === 'accessories.eyewear') {
    const ty = head.y + 0.095;
    camera.fov = 20;
    camera.position.set(head.x + 0.12, ty + 0.01, 0.50);
    camera.lookAt(head.x, ty, head.z + 0.04);
  } else if (slotKind === 'accessories.neck') {
    const ty = neck.y + 0.02;
    camera.fov = 22;
    camera.position.set(neck.x + 0.10, ty + 0.02, 0.52);
    camera.lookAt(neck.x, ty, neck.z);
  } else if (slotKind === 'accessories.back') {
    const ty = chest.y + 0.04;
    camera.fov = 28;
    camera.position.set(chest.x - 0.42, ty + 0.08, -1.04);
    camera.lookAt(chest.x, ty, chest.z);
  } else if (slotKind === 'accessories.wrist') {
    const wr = leftHand;
    camera.fov = 22;
    camera.position.set(wr.x + 0.24, wr.y + 0.12, 0.56);
    camera.lookAt(wr.x, wr.y + 0.06, wr.z);
  } else {
    camera.fov = 34;
    camera.position.set(0.42, 1.02, 2.52);
    camera.lookAt(0, 0.88, 0);
  }
  camera.updateProjectionMatrix();
}

export function buildCardPreviewSignature(slotKind, itemId, rawConfig) {
  const safe = sanitizeCharacterConfig(rawConfig, rawConfig?.gender || 'male');
  if (slotKind === 'hair') {
    return `vrm|hair|${itemId}|${safe.gender}|${safe.hairColor}|${safe.skinTone}`;
  }
  if (slotKind === 'eyes') {
    return `vrm|eyes|${itemId}|${safe.gender}|${safe.eyeColor}|${safe.skinTone}`;
  }
  if (slotKind === 'face') {
    return `vrm|face|${itemId}|${safe.gender}|${safe.expression}|${safe.facialDetail}|${safe.skinTone}`;
  }
  if (slotKind === 'preset') {
    return `vrm|preset|${itemId}|${safe.gender}|${safe.hairStyle}|${safe.hairColor}|${safe.outerwear}|${safe.outerwearColor}|${safe.pants}|${safe.shoes}`;
  }
  return `vrm|${slotKind}|${itemId}|${safe.gender}|${safe.shirtColor}|${safe.outerwearColor}|${safe.pantsColor}|${safe.shoesColor}|${safe.outerwear}`;
}

function resolveGearSlotColorId(slotKind, safeCfg) {
  if (slotKind === 'shirt') return safeCfg.shirtColor;
  if (slotKind === 'outerwear') return safeCfg.outerwearColor;
  if (slotKind === 'pants') return safeCfg.pantsColor;
  if (slotKind === 'shoes') return safeCfg.shoesColor;
  return safeCfg.outerwearColor || safeCfg.shirtColor;
}

/**
 * Queues a genuine 3D preview render using a lightweight shared WebGL stage:
 * - `hair`, `eyes`, `face`, `preset`: genuine rigged VRM Humanoid 3D renders
 * - `shirt`, `outerwear`, `pants`, `shoes`, `accessories.*`: isolated 3D apparel & gear sculptures
 *   (so jackets never obscure shirts and every item shows its exact silhouette without blank StrictMode races)
 */
export function requestVrmCardThumbnail({ slotKind, itemId, config }) {
  if (!hasWebGLForCatalog()) return Promise.resolve(null);

  const safe = sanitizeCharacterConfig(config, config?.gender || 'male');
  const renderCfg =
    slotKind === 'hair' || slotKind === 'eyes' || slotKind === 'face'
      ? {
          ...safe,
          accessories: {
            ...safe.accessories,
            headwear: 'none',
            eyewear: 'none',
          },
        }
      : safe;

  const sig = buildCardPreviewSignature(slotKind, itemId, renderCfg);
  if (VRM_CARD_CACHE.has(sig)) {
    return Promise.resolve(VRM_CARD_CACHE.get(sig));
  }

  // Render Shirts, Jackets, Pants, Shoes & Accessories as clear isolated 3D sculptures
  if (slotKind !== 'hair' && slotKind !== 'eyes' && slotKind !== 'face' && slotKind !== 'preset') {
    try {
      const url = renderCatalogThumbnailDataUrl({
        slotKind,
        itemId,
        config: renderCfg,
        colorId: resolveGearSlotColorId(slotKind, renderCfg),
      });
      if (url && url.length > 100) {
        if (VRM_CARD_CACHE.size >= MAX_CARD_CACHE) {
          const oldest = VRM_CARD_CACHE.keys().next().value;
          VRM_CARD_CACHE.delete(oldest);
        }
        VRM_CARD_CACHE.set(sig, url);
        return Promise.resolve(url);
      }
    } catch {
      // Fallback safely to VRM queued render if standalone thumbnail fails
    }
  }

  const task = renderQueue.then(async () => {
    if (VRM_CARD_CACHE.has(sig)) return VRM_CARD_CACHE.get(sig);

    const stage = ensureSharedStage();
    if (!stage) return null;

    const handle = await getReusableVrmHandle(renderCfg);
    if (!handle?.group) return null;

    const toDetach = stage.scene.children.filter((c) => c.name?.startsWith('trainer_vrm_'));
    toDetach.forEach((c) => stage.scene.remove(c));

    applyVrmLiveCustomization(handle, renderCfg);
    stage.scene.add(handle.group);
    handle.group.updateMatrixWorld(true);
    positionCameraUsingVrmBones(stage.camera, handle, slotKind);

    // Double-render flush guarantees VRM skeleton matrices & MToon textures are uploaded on card #1
    stage.renderer.render(stage.scene, stage.camera);
    stage.renderer.render(stage.scene, stage.camera);
    const dataUrl = stage.renderer.domElement.toDataURL('image/png');
    stage.scene.remove(handle.group);

    if (VRM_CARD_CACHE.size >= MAX_CARD_CACHE) {
      const oldest = VRM_CARD_CACHE.keys().next().value;
      VRM_CARD_CACHE.delete(oldest);
    }
    VRM_CARD_CACHE.set(sig, dataUrl);

    await new Promise((r) => setTimeout(r, 12));
    return dataUrl;
  });

  renderQueue = task.catch(() => null);
  return task;
}
