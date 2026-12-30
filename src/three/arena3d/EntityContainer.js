import * as THREE from 'three';
import {
  POKEMON_ARCHETYPES,
  computeCalibratedScaleFactor,
} from '../pokemon3dRegistry.js';

/**
 * Generates a soft radial-gradient dark contact shadow CanvasTexture anchored at y = 0.01
 * directly beneath every Pokémon's center pivot.
 */
let cachedShadowTexture = null;
function getSoftContactShadowTexture() {
  if (cachedShadowTexture || typeof document === 'undefined') return cachedShadowTexture;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const r = size / 2;
  const grad = ctx.createRadialGradient(r, r, r * 0.12, r, r, r);
  grad.addColorStop(0, 'rgba(2, 6, 23, 0.72)');
  grad.addColorStop(0.55, 'rgba(2, 6, 23, 0.42)');
  grad.addColorStop(1, 'rgba(2, 6, 23, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  cachedShadowTexture = new THREE.CanvasTexture(canvas);
  cachedShadowTexture.needsUpdate = true;
  return cachedShadowTexture;
}

export function createContactShadowDisc(radius = 0.92) {
  const tex = getSoftContactShadowTexture();
  const mat = new THREE.MeshBasicMaterial({
    map: tex || null,
    color: tex ? 0xffffff : 0x020617,
    transparent: true,
    opacity: tex ? 0.85 : 0.45,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(radius, 32), mat);
  mesh.name = 'EntityContactShadow';
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(0, 0.01, 0);
  return mesh;
}

/**
 * If a GLB serpentine/dragon spine lies stretched flat horizontally along Z/X (`size.z > size.y * 1.9`),
 * bends its skeletal Waist/Spine/Tail bones into an upright S-coil so its posture stays Y-axis dominant.
 */
export function coilFlatSerpentineSkeletonUpright(mesh) {
  if (!mesh) return false;
  mesh.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(mesh);
  const rawSize = new THREE.Vector3();
  rawBox.getSize(rawSize);

  const isHorizontalStretched =
    Math.max(rawSize.x, rawSize.z) > Math.max(rawSize.y, 0.01) * 1.85;
  if (!isHorizontalStretched) return false;

  let adjustedBones = 0;
  mesh.traverse((node) => {
    if (!node?.isBone) return;
    const name = String(node.name || '');
    if (/^(Waist|Hips|Root)$/i.test(name)) {
      node.rotation.x -= 0.48;
      adjustedBones += 1;
    } else if (/^(Spine|Spine1|Spine2|Chest|Neck)$/i.test(name)) {
      node.rotation.x += 0.24;
      adjustedBones += 1;
    } else if (/^Tail[1-4]?$/i.test(name)) {
      node.rotation.x -= 0.34;
      adjustedBones += 1;
    }
  });

  if (adjustedBones > 0) {
    mesh.updateMatrixWorld(true);
    return true;
  }
  return false;
}

/**
 * Standardized `EntityContainer` wrapping every 3D Pokémon mesh in Arena battles:
 * - Normalizes largest dimension cleanly into consistent arena bounds (`1.45`–`2.8` world units)
 * - Centers X & Z pivot over selection circle (0, 0)
 * - Aligns local forward along +Z so `lookAt(opponent)` faces the enemy head-on
 * - Sets `box.min.y === 0` for grounded Pokémon or `y = 0.6` hover offset for flying/serpentine
 * - Attaches soft contact shadow disc at `y = 0.01` and drives non-distorting hover/breath idle motion
 */
export function createNormalizedEntityContainer(
  mesh,
  {
    archetype = POKEMON_ARCHETYPES.BIPEDAL,
    targetHeight = 1.5,
    maxExtent = 2.4,
    targetMaxDim = 2.4,
    hoverY = null,
    forwardYawOffset = 0,
  } = {}
) {
  const entityContainer = new THREE.Group();
  entityContainer.name = 'EntityContainer';

  const meshPivot = new THREE.Group();
  meshPivot.name = 'EntityMeshPivot';
  if (forwardYawOffset !== 0) {
    mesh.rotation.y += forwardYawOffset;
  }
  meshPivot.add(mesh);

  if (archetype === POKEMON_ARCHETYPES.SERPENTINE) {
    coilFlatSerpentineSkeletonUpright(meshPivot);
  }

  meshPivot.updateMatrixWorld(true);
  const preBox = new THREE.Box3().setFromObject(meshPivot);
  const preSize = new THREE.Vector3();
  preBox.getSize(preSize);

  // Compute uniform scale capping largest dimension to arena target envelope
  const maxAllowed = Math.max(1.2, Math.min(2.8, targetMaxDim || maxExtent || 2.4));
  const { scaleFactor } = computeCalibratedScaleFactor(preSize, {
    targetHeight: Math.min(targetHeight, maxAllowed),
    maxExtent: Math.min(maxExtent, maxAllowed),
  });
  meshPivot.scale.setScalar(scaleFactor);

  // Align pivot cleanly: centered X/Z over selection circle, min.y grounded at 0 (or hovering at 0.6)
  meshPivot.updateMatrixWorld(true);
  const scaledBox = new THREE.Box3().setFromObject(meshPivot);
  const center = new THREE.Vector3();
  const finalSize = new THREE.Vector3();
  scaledBox.getCenter(center);
  scaledBox.getSize(finalSize);

  const isAerial =
    archetype === POKEMON_ARCHETYPES.SERPENTINE || archetype === POKEMON_ARCHETYPES.FLYER;
  const resolvedHoverY = hoverY != null ? Number(hoverY) : isAerial ? 0.6 : 0;

  meshPivot.position.x -= center.x;
  meshPivot.position.z -= center.z;
  meshPivot.position.y -= scaledBox.min.y;

  const baseIdleY = resolvedHoverY;
  meshPivot.position.y += baseIdleY;

  // Store normalized post-scaling bounding box directly relative to EntityContainer origin
  const footprintRadius = Math.max(finalSize.x, finalSize.z) * 0.5;
  const shadowDisc = createContactShadowDisc(Math.max(0.58, Math.min(1.42, footprintRadius * 0.92)));

  entityContainer.add(meshPivot);

  return {
    container: entityContainer,
    meshPivot,
    shadowDisc,
    archetype,
    isAerial,
    baseHoverY: baseIdleY,
    dimensions: {
      width: finalSize.x,
      height: finalSize.y,
      depth: finalSize.z,
      totalHeight: finalSize.y + baseIdleY,
      midHeight: baseIdleY + finalSize.y * 0.54,
    },
    updateIdle(elapsedSec, { isMoving = false, fainted = false, reducedMotion = false } = {}) {
      if (fainted || reducedMotion) {
        meshPivot.scale.setScalar(scaleFactor);
        return;
      }

      if (isAerial) {
        // Gentle vertical floating bob above ground contact shadow at y = 0.01
        const bob = Math.sin(elapsedSec * 2.5) * (isMoving ? 0.055 : 0.08);
        meshPivot.position.y = -scaledBox.min.y + baseIdleY + bob;
        const shadowPulse = 1 - bob * 0.55;
        shadowDisc.scale.setScalar(shadowPulse);
      } else {
        // Non-distorting subtle breathing scale pulse anchored to ground min.y === 0
        const breath = 1 + Math.sin(elapsedSec * 2.3) * (isMoving ? 0.018 : 0.014);
        meshPivot.scale.setScalar(scaleFactor * breath);
        meshPivot.position.x = -center.x * breath;
        meshPivot.position.z = -center.z * breath;
        meshPivot.position.y = -scaledBox.min.y * breath;
        shadowDisc.scale.setScalar(1);
      }
    },
  };
}
