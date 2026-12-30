import * as THREE from 'three';
import {
  addAnimeOutline,
  createAnimeEyeTexture,
  createAnimeMouthTexture,
  createAnimeToonMaterial,
} from './AdultTrainerMaterials.js';

function createHairSpikeLock(
  radiusTop,
  radiusBottom,
  length,
  mat,
  outline = true
) {
  const geo = new THREE.ConeGeometry(radiusBottom, length, 10, 2);
  geo.translate(0, length * 0.5, 0);
  if (radiusTop > 0) {
    // Soften tip slightly
  }
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  if (outline) addAnimeOutline(mesh, 1.038);
  return mesh;
}

function createCurvedStrand(points, rStart, rEnd, mat, outline = true) {
  const curve = new THREE.CatmullRomCurve3(points);
  const segs = 12;
  const radSegs = 8;
  const geo = new THREE.TubeGeometry(curve, segs, rStart, radSegs, false);

  // Taper along strand for sharp anime hair lock look
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  const pt = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 1) {
    const t = Math.min(1, Math.floor(i / (radSegs + 1)) / segs);
    curve.getPointAt(t, pt);
    v.fromBufferAttribute(pos, i).sub(pt);
    const factor = (1 - t) * 1.0 + t * (rEnd / Math.max(rStart, 0.001));
    v.multiplyScalar(factor).add(pt);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  if (outline) addAnimeOutline(mesh, 1.038);
  return mesh;
}

/**
 * Builds crisp anime eyes (with blinking lids), eyebrows, mouth, cheek details,
 * and all 8 sculpted 3D hairstyles (with spring-sway pivots & hat compression).
 */
export function attachHairAndFace(rig, config, palettes) {
  const { bones, props, skinMat } = rig;
  const head = bones.head;
  const r = props.headRadius;
  const headCenterY = r * 1.02;

  const faceGroup = new THREE.Group();
  faceGroup.name = 'trainer_face_layer';
  head.add(faceGroup);

  const eyeY = headCenterY - 0.008;
  const eyeZ = r * 0.945;
  const eyeOffsetX = r * 0.36;

  // Slightly curved eye planes seated just in front of face
  const eyeW = r * 0.44;
  const eyeH = r * 0.37;
  const leftEyelids = [];

  for (const side of ['left', 'right']) {
    const sign = side === 'left' ? 1 : -1;
    const eyeTex = createAnimeEyeTexture(config.eyeStyle, palettes.eye.hex, side);
    const eyeMat = new THREE.MeshBasicMaterial({
      map: eyeTex,
      transparent: true,
      alphaTest: 0.08,
      depthWrite: false,
    });
    const eyeMesh = new THREE.Mesh(new THREE.PlaneGeometry(eyeW, eyeH), eyeMat);
    eyeMesh.name = `${side}_eye_mesh`;
    eyeMesh.position.set(sign * eyeOffsetX, eyeY, eyeZ);
    eyeMesh.rotation.y = sign * 0.24;
    eyeMesh.rotation.x = -0.04;
    faceGroup.add(eyeMesh);

    // Skin-toned shutter lid for periodic smooth blinking
    const lid = new THREE.Mesh(
      new THREE.PlaneGeometry(eyeW * 1.06, eyeH * 0.96),
      skinMat
    );
    lid.name = `${side}_eyelid_shutter`;
    lid.position.set(sign * eyeOffsetX, eyeY + eyeH * 0.42, eyeZ + 0.002);
    lid.rotation.y = sign * 0.24;
    lid.rotation.x = -0.04;
    lid.scale.y = 0.001;
    lid.visible = false;
    faceGroup.add(lid);
    leftEyelids.push(lid);
  }

  // Expressive anime eyebrows matching hair tint & expression
  const browMat = createAnimeToonMaterial(palettes.hair.shade);
  for (const side of ['left', 'right']) {
    const sign = side === 'left' ? 1 : -1;
    const brow = new THREE.Mesh(new THREE.BoxGeometry(r * 0.38, 0.0065, 0.006), browMat);
    brow.name = `${side}_eyebrow`;
    let browY = eyeY + eyeH * 0.62;
    let tilt = sign * 0.10;
    if (config.expression === 'determined') {
      tilt = sign * 0.28;
      browY -= 0.005;
    } else if (config.expression === 'cheerful') {
      tilt = sign * -0.14;
      browY += 0.006;
    } else if (config.expression === 'cool') {
      tilt = sign * 0.04;
    }
    brow.position.set(sign * eyeOffsetX, browY, eyeZ + 0.004);
    brow.rotation.y = sign * 0.24;
    brow.rotation.z = tilt;
    faceGroup.add(brow);
  }

  // Expressive mouth plane
  const mouthTex = createAnimeMouthTexture(config.expression);
  const mouthMat = new THREE.MeshBasicMaterial({
    map: mouthTex,
    transparent: true,
    alphaTest: 0.06,
    depthWrite: false,
  });
  const mouth = new THREE.Mesh(new THREE.PlaneGeometry(r * 0.36, r * 0.18), mouthMat);
  mouth.name = 'trainer_mouth';
  mouth.position.set(0, headCenterY - r * 0.56, r * 0.87);
  mouth.rotation.x = 0.18;
  faceGroup.add(mouth);

  // Cheek details (`freckles`, `cheek_bandaid`, `crimson_mark`)
  if (config.facialDetail === 'cheek_bandaid') {
    const patchMat = createAnimeToonMaterial('#FDE68A');
    const padMat = createAnimeToonMaterial('#FFFBEB');
    const bandGroup = new THREE.Group();
    bandGroup.name = 'detail_cheek_bandaid';
    const basePatch = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.012, 0.003), patchMat);
    const centerPad = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.0125, 0.0038), padMat);
    bandGroup.add(basePatch, centerPad);
    bandGroup.position.set(r * 0.54, headCenterY - 0.036, r * 0.74);
    bandGroup.rotation.set(0.15, 0.52, -0.26);
    faceGroup.add(bandGroup);
  } else if (config.facialDetail === 'freckles') {
    const speckMat = createAnimeToonMaterial('#B45309');
    const offsets = [
      [-0.012, 0.002],
      [0, -0.003],
      [0.012, 0.003],
      [-0.006, 0.007],
      [0.007, 0.007],
    ];
    for (const sign of [-1, 1]) {
      const cluster = new THREE.Group();
      for (const [ox, oy] of offsets) {
        const dot = new THREE.Mesh(new THREE.SphereGeometry(0.002, 6, 6), speckMat);
        dot.position.set(ox, oy, 0);
        cluster.add(dot);
      }
      cluster.position.set(sign * r * 0.52, headCenterY - 0.032, r * 0.78);
      cluster.rotation.y = sign * 0.45;
      faceGroup.add(cluster);
    }
  } else if (config.facialDetail === 'crimson_mark') {
    const markMat = createAnimeToonMaterial('#EF4444', {
      emissive: '#991B1B',
      emissiveIntensity: 0.25,
    });
    const bolt1 = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.005, 0.003), markMat);
    bolt1.position.set(-r * 0.54, headCenterY - 0.032, r * 0.76);
    bolt1.rotation.set(0.1, -0.5, 0.34);
    const bolt2 = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.0045, 0.003), markMat);
    bolt2.position.set(-r * 0.54, headCenterY - 0.042, r * 0.75);
    bolt2.rotation.set(0.1, -0.5, 0.14);
    faceGroup.add(bolt1, bolt2);
  }

  // ==================== SCULPTED 3D ANIME HAIR ====================
  const hasHat = Boolean(config.accessories?.headwear && config.accessories.headwear !== 'none');
  const hairMat = createAnimeToonMaterial(palettes.hair.hex);
  const hairShadeMat = createAnimeToonMaterial(palettes.hair.shade);

  const hairRoot = new THREE.Group();
  hairRoot.name = `hair_style_${config.hairStyle}`;
  head.add(hairRoot);

  // Inner crown shell covering scalp cleanly (slightly compressed when wearing headwear)
  const capGroup = new THREE.Group();
  capGroup.position.set(0, headCenterY + r * 0.12, -r * 0.06);
  if (hasHat) {
    capGroup.scale.set(0.96, 0.80, 0.96);
    capGroup.position.y -= 0.008;
  }
  hairRoot.add(capGroup);

  const domeGeo = new THREE.SphereGeometry(r * 1.09, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.68);
  const dome = new THREE.Mesh(domeGeo, hairMat);
  dome.scale.set(1.0, 1.06, 1.06);
  dome.castShadow = true;
  addAnimeOutline(dome, 1.028);
  capGroup.add(dome);

  // Rear nape base shell so back view never exposes bare back skull
  const napeMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(r * 0.98, r * 0.78, r * 1.15, 16, 1, false, Math.PI * 0.58, Math.PI * 0.84),
    hairShadeMat
  );
  napeMesh.position.set(0, headCenterY - r * 0.25, -r * 0.14);
  addAnimeOutline(napeMesh, 1.03);
  hairRoot.add(napeMesh);

  // Secondary hair spring pivots for natural animated motion
  const hairSprings = [];

  const style = config.hairStyle || 'short';

  // Common front fringe framing (customized per style)
  if (style === 'short' || style === 'layered' || style === 'spiky') {
    const bangCount = style === 'spiky' ? 7 : 6;
    for (let i = 0; i < bangCount; i += 1) {
      const frac = i / Math.max(1, bangCount - 1) - 0.5;
      const spreadX = frac * r * 1.55;
      const len = style === 'spiky' ? r * (0.68 + (i % 2) * 0.22) : r * (0.58 + (i % 2) * 0.14);
      const lock = createCurvedStrand(
        [
          new THREE.Vector3(spreadX * 0.45, headCenterY + r * 0.82, r * 0.62),
          new THREE.Vector3(spreadX * 0.85, headCenterY + r * 0.52, r * 1.08),
          new THREE.Vector3(spreadX, headCenterY + r * 0.18 - len * 0.15, r * 1.02),
        ],
        r * 0.19,
        0.004,
        i % 2 === 0 ? hairMat : hairShadeMat
      );
      hairRoot.add(lock);
    }
  } else if (style === 'side_swept') {
    for (let i = 0; i < 6; i += 1) {
      const frac = i / 5;
      const lock = createCurvedStrand(
        [
          new THREE.Vector3(-r * 0.45 + frac * r * 0.7, headCenterY + r * 0.85, r * 0.55),
          new THREE.Vector3(frac * r * 0.92, headCenterY + r * 0.48, r * 1.08),
          new THREE.Vector3(r * 0.22 + frac * r * 0.78, headCenterY - r * 0.04, r * 0.92),
        ],
        r * 0.21,
        0.005,
        hairMat
      );
      hairRoot.add(lock);
    }
  } else {
    // Parted center-curtain anime bangs (medium, long, curly, ponytail)
    for (const sign of [-1, 1]) {
      for (let k = 0; k < 3; k += 1) {
        const xOff = sign * (0.015 + k * 0.032);
        const dropY = style === 'long' || style === 'medium' ? -r * (0.55 + k * 0.18) : -r * 0.15;
        const lock = createCurvedStrand(
          [
            new THREE.Vector3(sign * 0.012, headCenterY + r * 0.88, r * 0.56),
            new THREE.Vector3(xOff * 1.15, headCenterY + r * 0.44, r * 1.06),
            new THREE.Vector3(xOff * 1.35 + sign * 0.012, headCenterY + dropY, r * (0.86 - k * 0.08)),
          ],
          r * 0.18,
          0.005,
          k === 1 ? hairShadeMat : hairMat
        );
        hairRoot.add(lock);
      }
    }
  }

  // Style-specific silhouette geometry
  if (style === 'spiky') {
    const spikeAngles = hasHat
      ? [-0.95, -0.55, 0.55, 0.95]
      : [-1.1, -0.65, -0.25, 0.18, 0.62, 1.05];
    spikeAngles.forEach((ang, idx) => {
      const spike = createHairSpikeLock(0, r * 0.34, r * (1.05 + (idx % 2) * 0.25), idx % 2 ? hairShadeMat : hairMat);
      spike.position.set(Math.sin(ang) * r * 0.72, headCenterY + r * (hasHat ? 0.38 : 0.74), -r * 0.18);
      spike.rotation.z = -ang * 0.95;
      spike.rotation.x = -0.35 - (idx % 2) * 0.2;
      hairRoot.add(spike);
    });
  }

  if (style === 'curly') {
    const puffOffsets = [
      [-r * 0.92, 0.05, 0.0],
      [r * 0.92, 0.05, 0.0],
      [-r * 0.84, -0.04, -0.04],
      [r * 0.84, -0.04, -0.04],
      [-r * 0.58, 0.08, -r * 0.78],
      [r * 0.58, 0.08, -r * 0.78],
      [0, 0.10, -r * 0.92],
    ];
    for (const [px, py, pz] of puffOffsets) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(r * 0.42, 12, 10), hairMat);
      puff.position.set(px, headCenterY + py, pz);
      addAnimeOutline(puff, 1.038);
      hairRoot.add(puff);
    }
  }

  if (style === 'medium' || style === 'layered') {
    for (let i = -2; i <= 2; i += 1) {
      const angle = i * 0.42;
      const lenMul = style === 'layered' ? 1.55 : 1.18;
      const tip = createCurvedStrand(
        [
          new THREE.Vector3(Math.sin(angle) * r * 0.82, headCenterY + r * 0.06, -Math.cos(angle) * r * 0.82),
          new THREE.Vector3(Math.sin(angle) * r * 1.05, headCenterY - r * (0.55 * lenMul), -Math.cos(angle) * r * 0.92),
          new THREE.Vector3(Math.sin(angle) * r * 1.18, headCenterY - r * (0.95 * lenMul), -Math.cos(angle) * r * 0.84),
        ],
        r * 0.28,
        0.006,
        i % 2 === 0 ? hairMat : hairShadeMat
      );
      hairRoot.add(tip);
    }
  }

  if (style === 'long') {
    const cascadePivot = new THREE.Group();
    cascadePivot.name = 'hair_long_spring_pivot';
    cascadePivot.position.set(0, headCenterY - r * 0.18, -r * 0.88);
    hairRoot.add(cascadePivot);

    for (let i = -3; i <= 3; i += 1) {
      const spread = i * r * 0.30;
      const archZ = -Math.abs(i) * 0.008;
      const strand = createCurvedStrand(
        [
          new THREE.Vector3(spread * 0.75, 0.02, 0.02),
          new THREE.Vector3(spread * 0.95, -0.18, archZ - 0.02),
          new THREE.Vector3(spread * 1.02, -0.38, archZ - 0.01),
        ],
        r * 0.30,
        0.012,
        i % 2 === 0 ? hairMat : hairShadeMat
      );
      cascadePivot.add(strand);
    }
    hairSprings.push({ node: cascadePivot, ampX: 0.045, ampZ: 0.022, baseX: 0.04 });
  }

  if (style === 'ponytail') {
    const bandMat = createAnimeToonMaterial('#EF4444');
    const tieY = headCenterY + (hasHat ? 0.005 : 0.045);
    const tieRing = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.007, 8, 16), bandMat);
    tieRing.position.set(0, tieY, -r * 1.04);
    tieRing.rotation.x = 0.65;
    hairRoot.add(tieRing);

    const tailPivot = new THREE.Group();
    tailPivot.name = 'hair_ponytail_spring_pivot';
    tailPivot.position.set(0, tieY, -r * 1.06);
    hairRoot.add(tailPivot);

    const mainTail = createCurvedStrand(
      [
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, -0.07, -0.09),
        new THREE.Vector3(0.01, -0.26, -0.13),
        new THREE.Vector3(0.015, -0.38, -0.10),
      ],
      0.036,
      0.006,
      hairMat
    );
    const tailLayer = createCurvedStrand(
      [
        new THREE.Vector3(0, 0, -0.005),
        new THREE.Vector3(-0.02, -0.11, -0.08),
        new THREE.Vector3(-0.025, -0.29, -0.10),
      ],
      0.026,
      0.005,
      hairShadeMat
    );
    tailPivot.add(mainTail, tailLayer);
    hairSprings.push({ node: tailPivot, ampX: 0.065, ampZ: 0.045, baseX: 0 });
  }

  return {
    eyelids: leftEyelids,
    hairSprings,
  };
}
