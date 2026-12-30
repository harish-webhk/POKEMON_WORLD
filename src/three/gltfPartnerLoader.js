import * as THREE from 'three';
import { computeCalibratedScaleFactor } from './pokemon3dRegistry.js';

let loadersPromise = null;

async function getLoaders() {
  if (!loadersPromise) {
    loadersPromise = Promise.all([
      import('three/examples/jsm/loaders/GLTFLoader.js'),
      import('three/examples/jsm/loaders/DRACOLoader.js'),
    ]).then(([gltfMod, dracoMod]) => {
      const draco = new dracoMod.DRACOLoader();
      draco.setDecoderPath('/draco/gltf/');
      draco.setDecoderConfig({ type: 'wasm' });
      return {
        GLTFLoader: gltfMod.GLTFLoader,
        dracoLoader: draco,
      };
    });
  }
  return loadersPromise;
}

function findIdleClip(animations = []) {
  if (!Array.isArray(animations) || animations.length === 0) return null;
  const idle = animations.find((clip) => /idle|stand|wait|breathe/i.test(clip?.name || ''));
  return idle || animations[0];
}

function relaxStaticTPoseRig(root) {
  const boneMap = {
    leftArms: [],
    rightArms: [],
    breathNodes: [],
    headNodes: [],
    tailNodes: [],
  };

  root.traverse((node) => {
    if (!node?.isBone) return;
    const name = String(node.name || '');

    if (/^(LArm|ArmL|L_Arm|LeftArm|LeftUpperArm|LUpperArm|LArm_?\d*)$/i.test(name)) {
      boneMap.leftArms.push({ node, baseRot: node.rotation.clone(), amount: 0.72 });
    } else if (/^(RArm|ArmR|R_Arm|RightArm|RightUpperArm|RUpperArm|RArm_?\d*)$/i.test(name)) {
      boneMap.rightArms.push({ node, baseRot: node.rotation.clone(), amount: 0.72 });
    } else if (/^(Spine|Spine1|Chest|Waist|Torso|Spine1_?\d*)$/i.test(name)) {
      boneMap.breathNodes.push({ node, baseRot: node.rotation.clone(), basePos: node.position.clone() });
    } else if (/^(Head|Neck|Head_?\d*)$/i.test(name)) {
      boneMap.headNodes.push({ node, baseRot: node.rotation.clone() });
    } else if (/^Tail[123]?$/i.test(name)) {
      boneMap.tailNodes.push({ node, baseRot: node.rotation.clone() });
    }
  });

  // Gently angle outstretched T-pose arms down along local Z without clipping body
  const applyArmRelax = (list, sign) => {
    for (const item of list) {
      const worldDir = new THREE.Vector3(1, 0, 0).applyQuaternion(
        item.node.getWorldQuaternion(new THREE.Quaternion())
      );
      if (Math.abs(worldDir.x) > 0.45 || Math.abs(worldDir.y) < 0.65) {
        item.node.rotation.z += sign * item.amount;
        item.node.rotation.x += 0.14;
        item.baseRot.copy(item.node.rotation);
      }
    }
  };

  root.updateMatrixWorld(true);
  applyArmRelax(boneMap.leftArms, 1);
  applyArmRelax(boneMap.rightArms, -1);

  return boneMap;
}

/**
 * Loads a Draco-compressed `.glb`/`.gltf` Pokémon model, normalizes scale to
 * `targetHeight`, relaxes static T-poses when un-animated, plays idle animations
 * (avoiding jarring action-clip loops), and calibrates PBR materials & shadows.
 */
export async function loadPartnerGlbModel(
  glbUrl,
  { targetHeight = 1.0, maxExtent = null, hoverY = 0 } = {}
) {
  if (!glbUrl) return null;
  const { GLTFLoader, dracoLoader } = await getLoaders();
  const loader = new GLTFLoader();
  loader.setCrossOrigin('anonymous');
  loader.setDRACOLoader(dracoLoader);

  const gltf = await loader.loadAsync(glbUrl);
  const rawScene = gltf?.scene;
  if (!rawScene) return null;

  const wrapper = new THREE.Group();
  wrapper.name = 'partner_glb_root';
  wrapper.add(rawScene);

  // Advance clip slightly before measuring bounds so animated rigs (e.g. Pikachu)
  // are measured in their grounded standing pose rather than horizontal bind pose.
  let mixer = null;
  let activeClip = null;
  let isTrueIdleClip = false;
  if (Array.isArray(gltf.animations) && gltf.animations.length > 0) {
    activeClip = findIdleClip(gltf.animations);
    isTrueIdleClip = /idle|stand|wait|breathe/i.test(activeClip?.name || '');
    mixer = new THREE.AnimationMixer(rawScene);
    const action = mixer.clipAction(activeClip);
    action.play();
    mixer.update(0.18);
  }

  rawScene.traverse((child) => {
    if (!child.isMesh) return;
    child.castShadow = true;
    child.receiveShadow = true;
    const mats = Array.isArray(child.material) ? child.material : [child.material];
    mats.forEach((mat) => {
      if (!mat) return;
      if (mat.map) {
        mat.map.colorSpace = THREE.SRGBColorSpace;
        mat.map.anisotropy = 4;
      }
      if ('roughness' in mat && typeof mat.roughness === 'number') {
        mat.roughness = Math.min(0.92, Math.max(0.42, mat.roughness));
      }
      if ('metalness' in mat && typeof mat.metalness === 'number') {
        mat.metalness = Math.min(0.35, mat.metalness);
      }
      mat.needsUpdate = true;
    });
  });

  const rigMap = !mixer ? relaxStaticTPoseRig(rawScene) : null;

  wrapper.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(wrapper);
  const size = new THREE.Vector3();
  box.getSize(size);
  const { scaleFactor } = computeCalibratedScaleFactor(size, {
    targetHeight,
    maxExtent: maxExtent || Math.max(1.85, targetHeight * 1.85),
  });
  rawScene.scale.setScalar(scaleFactor);

  wrapper.updateMatrixWorld(true);
  const scaledBox = new THREE.Box3().setFromObject(wrapper);
  const center = new THREE.Vector3();
  scaledBox.getCenter(center);

  rawScene.position.x -= center.x;
  rawScene.position.z -= center.z;
  rawScene.position.y -= scaledBox.min.y - (Number(hoverY) || 0);

  const baseY = wrapper.position.y;
  let animCursor = 0.18;
  let animDir = 1;

  return {
    group: wrapper,
    isTrue3DModel: true,
    modelKind: 'glb',
    update(time, dt, reducedMotion = false) {
      if (reducedMotion) return;

      if (mixer && activeClip) {
        if (isTrueIdleClip) {
          mixer.update(dt);
        } else {
          // Gentle oscillatory sample inside the standing opening frames of move clips
          const windowMax = Math.min(0.45, activeClip.duration || 0.45);
          animCursor += dt * animDir * 0.35;
          if (animCursor >= windowMax) {
            animCursor = windowMax;
            animDir = -1;
          } else if (animCursor <= 0.12) {
            animCursor = 0.12;
            animDir = 1;
          }
          mixer.setTime(animCursor);
        }
        return;
      }

      // Organic idle motion for static skeletal Pokémon rigs
      const t = time;
      if (rigMap) {
        for (const item of rigMap.breathNodes) {
          item.node.rotation.x = item.baseRot.x + Math.sin(t * 2.1) * 0.028;
        }
        for (const item of rigMap.headNodes) {
          item.node.rotation.y = item.baseRot.y + Math.sin(t * 0.9) * 0.06;
          item.node.rotation.x = item.baseRot.x + Math.sin(t * 1.7) * 0.025;
        }
        for (const item of rigMap.tailNodes) {
          item.node.rotation.y = item.baseRot.y + Math.sin(t * 2.6) * 0.08;
        }
        for (const item of rigMap.leftArms) {
          item.node.rotation.z = item.baseRot.z + Math.sin(t * 2.1) * 0.03;
        }
        for (const item of rigMap.rightArms) {
          item.node.rotation.z = item.baseRot.z - Math.sin(t * 2.1) * 0.03;
        }
      }
      wrapper.position.y = baseY + Math.sin(t * 2.0) * 0.004;
    },
  };
}
