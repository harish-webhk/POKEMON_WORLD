import * as THREE from 'three';
import { addAnimeOutline, createAnimeToonMaterial } from './AdultTrainerMaterials.js';

/**
 * Returns exact ~7.5-head-tall adult proportions (1.74m total standing height)
 * differentiated cleanly between adult Male and adult Female anime rigs.
 */
export function getAdultProportions(gender = 'male') {
  const isFemale = gender === 'female';
  return {
    gender: isFemale ? 'female' : 'male',
    totalHeight: isFemale ? 1.69 : 1.75,
    headRadius: isFemale ? 0.102 : 0.106,
    neckY: isFemale ? 1.40 : 1.45,
    shoulderHalfW: isFemale ? 0.165 : 0.205,
    chestWidth: isFemale ? 0.132 : 0.168,
    chestDepth: isFemale ? 0.098 : 0.108,
    waistWidth: isFemale ? 0.102 : 0.136,
    hipWidth: isFemale ? 0.146 : 0.142,
    hipsY: isFemale ? 0.91 : 0.94,
    chestY: isFemale ? 1.24 : 1.29,
    upperArmR: isFemale ? 0.036 : 0.044,
    forearmR: isFemale ? 0.030 : 0.036,
    upperArmLen: isFemale ? 0.255 : 0.275,
    forearmLen: isFemale ? 0.235 : 0.250,
    thighR: isFemale ? 0.064 : 0.068,
    calfR: isFemale ? 0.045 : 0.050,
    thighLen: isFemale ? 0.42 : 0.43,
    shinLen: isFemale ? 0.42 : 0.43,
    stanceHalfX: isFemale ? 0.088 : 0.104,
  };
}

function makeCapsuleLimb(rTop, rBottom, len, mat, outline = true) {
  const geo = new THREE.CylinderGeometry(rTop, rBottom, len, 18, 1);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  if (outline) addAnimeOutline(mesh, 1.032);
  return mesh;
}

function makeJointSphere(r, mat, outline = true) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  if (outline) addAnimeOutline(mesh, 1.032);
  return mesh;
}

function createSculptedHand(skinMat, side = 'left', isFemale = false) {
  const sign = side === 'left' ? 1 : -1;
  const hand = new THREE.Group();
  hand.name = `${side}_hand_group`;

  const palmW = isFemale ? 0.025 : 0.029;
  const palmH = isFemale ? 0.054 : 0.060;
  const palmD = isFemale ? 0.017 : 0.020;

  const palm = new THREE.Mesh(new THREE.BoxGeometry(palmD, palmH, palmW * 2), skinMat);
  palm.position.y = -palmH * 0.48;
  palm.castShadow = true;
  addAnimeOutline(palm, 1.045);
  hand.add(palm);

  // Relaxed sculpted fingers wedge
  const fingers = new THREE.Mesh(
    new THREE.BoxGeometry(palmD * 0.82, palmH * 0.72, palmW * 1.85),
    skinMat
  );
  fingers.position.set(sign * -0.005, -palmH * 1.04, 0.002);
  fingers.rotation.z = sign * -0.14;
  fingers.castShadow = true;
  addAnimeOutline(fingers, 1.045);
  hand.add(fingers);

  // Thumb
  const thumb = new THREE.Mesh(
    new THREE.CapsuleGeometry(isFemale ? 0.007 : 0.0085, 0.024, 6, 10),
    skinMat
  );
  thumb.position.set(sign * -0.008, -palmH * 0.48, palmW * 0.86);
  thumb.rotation.x = 0.45;
  thumb.rotation.z = sign * -0.3;
  addAnimeOutline(thumb, 1.05);
  hand.add(thumb);

  return hand;
}

/**
 * Builds the articulated adult anime base body hierarchy (`root` -> `hips` -> `spine` -> `chest` -> `neck` -> `head`
 * plus full arms & legs), exposing bone pivots for wardrobe attachment and idle/reaction animation.
 */
export function buildAdultBodyRig(config, palettes) {
  const props = getAdultProportions(config?.gender);
  const isFemale = props.gender === 'female';

  const skinMat = createAnimeToonMaterial(palettes.skin.hex, { skin: true });
  const skinShadowMat = createAnimeToonMaterial(palettes.skin.shade, { skin: true });

  const root = new THREE.Group();
  root.name = `adult_trainer_${props.gender}`;

  const hips = new THREE.Group();
  hips.name = 'hips_bone';
  hips.position.set(0, props.hipsY, 0);
  root.add(hips);

  // Pelvis / Hips core (hidden seamlessly beneath pants, exposed at waist line if needed)
  const pelvisGeo = new THREE.CylinderGeometry(props.waistWidth, props.hipWidth, 0.14, 20);
  pelvisGeo.scale(1, 1, 0.68);
  const pelvisMesh = new THREE.Mesh(pelvisGeo, skinMat);
  pelvisMesh.position.y = 0.02;
  pelvisMesh.castShadow = true;
  addAnimeOutline(pelvisMesh, 1.028);
  hips.add(pelvisMesh);

  const spine = new THREE.Group();
  spine.name = 'spine_bone';
  spine.position.set(0, 0.08, 0);
  hips.add(spine);

  // Midriff / lower torso
  const midLen = (props.chestY - props.hipsY) * 0.62;
  const midGeo = new THREE.CylinderGeometry(props.chestWidth * 0.92, props.waistWidth, midLen, 20);
  midGeo.scale(1, 1, 0.68);
  const midMesh = new THREE.Mesh(midGeo, skinMat);
  midMesh.position.y = midLen * 0.5;
  midMesh.castShadow = true;
  addAnimeOutline(midMesh, 1.028);
  spine.add(midMesh);

  const chest = new THREE.Group();
  chest.name = 'chest_bone';
  chest.position.set(0, midLen * 0.92, 0);
  spine.add(chest);

  // Upper ribcage / shoulders base
  const chestLen = 0.19;
  const upperGeo = new THREE.CylinderGeometry(props.shoulderHalfW * 0.88, props.chestWidth * 0.94, chestLen, 22);
  upperGeo.scale(1, 1, 0.62);
  const upperMesh = new THREE.Mesh(upperGeo, skinMat);
  upperMesh.position.y = chestLen * 0.5;
  upperMesh.castShadow = true;
  addAnimeOutline(upperMesh, 1.028);
  chest.add(upperMesh);

  // Collarbone & neck base
  const neck = new THREE.Group();
  neck.name = 'neck_bone';
  neck.position.set(0, chestLen + 0.01, 0.008);
  chest.add(neck);

  const neckCyl = makeCapsuleLimb(
    isFemale ? 0.036 : 0.044,
    isFemale ? 0.042 : 0.050,
    0.095,
    skinMat,
    true
  );
  neckCyl.position.y = 0.042;
  neck.add(neckCyl);

  // Neck chin shadow detail
  const neckShade = new THREE.Mesh(
    new THREE.CylinderGeometry(isFemale ? 0.037 : 0.045, isFemale ? 0.039 : 0.047, 0.032, 16),
    skinShadowMat
  );
  neckShade.position.y = 0.068;
  neck.add(neckShade);

  // Head group anchored at top of neck
  const head = new THREE.Group();
  head.name = 'head_bone';
  head.position.set(0, 0.09, 0.01);
  neck.add(head);

  // Sculpted anime skull + tapered lower jawline & chin
  const headCenterY = props.headRadius * 1.02;
  const cranium = new THREE.Mesh(
    new THREE.SphereGeometry(props.headRadius, 28, 22),
    skinMat
  );
  cranium.scale.set(isFemale ? 0.95 : 0.98, 1.12, isFemale ? 0.98 : 1.01);
  cranium.position.y = headCenterY;
  cranium.castShadow = true;
  cranium.receiveShadow = true;
  addAnimeOutline(cranium, 1.025);
  head.add(cranium);

  // Chin/jaw contour wedge for clean anime profile (rather than spherical baby face)
  const jawGeo = new THREE.ConeGeometry(props.headRadius * (isFemale ? 0.78 : 0.84), props.headRadius * 1.02, 20);
  jawGeo.rotateX(Math.PI);
  jawGeo.scale(0.95, 1, 0.78);
  const jaw = new THREE.Mesh(jawGeo, skinMat);
  jaw.position.set(0, headCenterY - props.headRadius * 0.60, props.headRadius * 0.14);
  jaw.castShadow = true;
  addAnimeOutline(jaw, 1.025);
  head.add(jaw);

  // Subtle sculpted anime nose bridge
  const noseGeo = new THREE.ConeGeometry(0.011, 0.030, 8);
  noseGeo.rotateX(0.55);
  const nose = new THREE.Mesh(noseGeo, skinMat);
  nose.position.set(0, headCenterY - 0.022, props.headRadius * 1.01);
  nose.rotation.x = 0.4;
  head.add(nose);

  // Sculpted anime ears on both sides
  for (const sign of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 10), skinShadowMat);
    ear.scale.set(0.45, 1.28, 0.75);
    ear.position.set(sign * (props.headRadius * 0.95), headCenterY - 0.014, -0.008);
    ear.rotation.z = sign * -0.14;
    addAnimeOutline(ear, 1.04);
    head.add(ear);
  }

  // Arms (left = +X in local facing +Z, right = -X)
  const createArm = (side) => {
    const sign = side === 'left' ? 1 : -1;
    const shoulder = new THREE.Group();
    shoulder.name = `${side}_shoulder_bone`;
    shoulder.position.set(sign * props.shoulderHalfW, chestLen - 0.032, -0.006);
    chest.add(shoulder);

    const shoulderCap = makeJointSphere(props.upperArmR * 1.06, skinMat);
    shoulder.add(shoulderCap);

    const upperArmMesh = makeCapsuleLimb(props.upperArmR, props.upperArmR * 0.86, props.upperArmLen, skinMat);
    upperArmMesh.name = `${side}_bare_upper_arm`;
    upperArmMesh.position.y = -props.upperArmLen * 0.5;
    shoulder.add(upperArmMesh);

    const elbow = new THREE.Group();
    elbow.name = `${side}_elbow_bone`;
    elbow.position.set(0, -props.upperArmLen, 0);
    shoulder.add(elbow);

    const elbowCap = makeJointSphere(props.forearmR * 1.02, skinMat);
    elbow.add(elbowCap);

    const forearmMesh = makeCapsuleLimb(props.forearmR * 1.04, props.forearmR * 0.76, props.forearmLen, skinMat);
    forearmMesh.name = `${side}_bare_forearm`;
    forearmMesh.position.y = -props.forearmLen * 0.5;
    elbow.add(forearmMesh);

    const hand = createSculptedHand(skinMat, side, isFemale);
    hand.position.set(0, -props.forearmLen, 0);
    elbow.add(hand);

    return { shoulder, upperArmMesh, elbow, forearmMesh, hand };
  };

  const leftArm = createArm('left');
  const rightArm = createArm('right');

  // Legs (left = +X, right = -X)
  const createLeg = (side) => {
    const sign = side === 'left' ? 1 : -1;
    const hipJoint = new THREE.Group();
    hipJoint.name = `${side}_hip_bone`;
    hipJoint.position.set(sign * props.stanceHalfX, -0.03, 0);
    hips.add(hipJoint);

    const hipCap = makeJointSphere(props.thighR * 0.98, skinMat, false);
    hipJoint.add(hipCap);

    const thighMesh = makeCapsuleLimb(props.thighR, props.thighR * 0.78, props.thighLen, skinMat);
    thighMesh.name = `${side}_bare_thigh`;
    thighMesh.position.y = -props.thighLen * 0.5;
    hipJoint.add(thighMesh);

    const knee = new THREE.Group();
    knee.name = `${side}_knee_bone`;
    knee.position.set(0, -props.thighLen, 0);
    hipJoint.add(knee);

    const kneeCap = makeJointSphere(props.calfR * 0.98, skinMat, false);
    knee.add(kneeCap);

    const shinMesh = makeCapsuleLimb(props.calfR * 1.04, props.calfR * 0.68, props.shinLen, skinMat);
    shinMesh.name = `${side}_bare_shin`;
    shinMesh.position.y = -props.shinLen * 0.5;
    knee.add(shinMesh);

    const foot = new THREE.Group();
    foot.name = `${side}_foot_bone`;
    foot.position.set(0, -props.shinLen, 0);
    knee.add(foot);

    return { hipJoint, thighMesh, knee, shinMesh, foot };
  };

  const leftLeg = createLeg('left');
  const rightLeg = createLeg('right');

  // Apply relaxed natural hero stance
  hips.rotation.y = 0.08;
  chest.rotation.y = -0.04;
  leftArm.shoulder.rotation.set(0.05, 0, 0.16);
  leftArm.elbow.rotation.set(-0.22, 0, -0.04);
  rightArm.shoulder.rotation.set(0.05, 0, -0.16);
  rightArm.elbow.rotation.set(-0.22, 0, 0.04);
  leftLeg.hipJoint.rotation.set(0, 0.06, 0.03);
  rightLeg.hipJoint.rotation.set(0, -0.06, -0.03);

  return {
    root,
    props,
    skinMat,
    skinShadowMat,
    bones: {
      hips,
      spine,
      chest,
      neck,
      head,
      leftArm,
      rightArm,
      leftLeg,
      rightLeg,
    },
  };
}
