import * as THREE from 'three';
import { GARMENT_COLORS } from '../character/characterCatalog.js';
import { getAnimeToonGradientMap } from './character3d/AdultTrainerMaterials.js';

function tagProp(obj) {
  obj.userData.__vrmModularProp = true;
  return obj;
}

/**
 * Aligns a prop wrapper attached to a VRM normalized bone so child `+Z` faces forward,
 * `+Y` points up, and `+X` points screen-right regardless of VRM0 vs VRM1 rest rotations.
 */
export function alignPropToVrmForward(boneNode, vrm) {
  const vrmScene = vrm.scene;
  vrmScene.updateMatrixWorld(true);
  const boneWorldQuat = new THREE.Quaternion();
  const sceneWorldQuat = new THREE.Quaternion();
  boneNode.getWorldQuaternion(boneWorldQuat);
  vrmScene.getWorldQuaternion(sceneWorldQuat);
  if (vrm?.meta?.metaVersion === '0') {
    const flipY = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
    sceneWorldQuat.multiply(flipY);
  }
  const wrapper = tagProp(new THREE.Group());
  wrapper.quaternion.copy(boneWorldQuat).invert().multiply(sceneWorldQuat);
  boneNode.add(wrapper);
  return wrapper;
}

function createVrmHairMaterial(hex, shadeHex) {
  const col = new THREE.Color(hex || '#1E293B');
  const mat = new THREE.MeshToonMaterial({
    color: col,
    gradientMap: getAnimeToonGradientMap(),
    side: THREE.DoubleSide,
  });
  if (shadeHex) {
    mat.emissive = new THREE.Color(shadeHex);
    mat.emissiveIntensity = 0.12;
  }
  return mat;
}

function createSmoothHairRibbon(points, rStart, rEnd, mat, flattenX = 1.65, flattenZ = 0.52) {
  const curve = new THREE.CatmullRomCurve3(points);
  const segs = 18;
  const radSegs = 10;
  const geo = new THREE.TubeGeometry(curve, segs, rStart, radSegs, false);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  const pt = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 1) {
    const t = Math.min(1, Math.floor(i / (radSegs + 1)) / segs);
    curve.getPointAt(t, pt);
    v.fromBufferAttribute(pos, i).sub(pt);
    // Sharp tapered anime lock silhouette rather than uniform round tubes
    const tipTaper = Math.pow(1 - t, 0.72) + t * (rEnd / Math.max(rStart, 0.001));
    v.set(v.x * tipTaper * flattenX, v.y * tipTaper, v.z * tipTaper * flattenZ).add(pt);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Toggles native VRoid hair mesh (`Hair001.baked` / hair nodes) and augments/sculpts
 * layered tapered anime locks without adding protruding dome helmets or flat vertical bars.
 */
export function applyVrmHairStyle(vrm, cfg, hairEntry) {
  const headNode = vrm.humanoid?.getNormalizedBoneNode('head');
  if (!headNode) return;

  const hairStyle = cfg?.hairStyle || 'short';
  // Keep native detailed VRoid hair base for silhouettes that share its crown/brow flow,
  // and cleanly replace only silhouettes with fundamentally different crown geometry.
  const keepNativeCrown =
    hairStyle === 'short' ||
    hairStyle === 'spiky' ||
    hairStyle === 'medium' ||
    hairStyle === 'side_swept' ||
    (cfg?.gender === 'female' && hairStyle === 'long');

  vrm.scene.traverse((obj) => {
    if (!obj.isMesh) return;
    const isHairMesh = /hair/i.test(obj.name || '');
    const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
    const hasHairMat = mats.some((m) => /hair/i.test(m?.name || ''));
    if (isHairMesh || hasHairMat) {
      obj.visible = keepNativeCrown;
    }
  });

  // Male short & female long match native VRoid hair cleanly without extra overlays
  if (
    (cfg?.gender === 'male' && hairStyle === 'short') ||
    (cfg?.gender === 'female' && hairStyle === 'long')
  ) {
    return;
  }

  const root = alignPropToVrmForward(headNode, vrm);
  root.name = `vrm_sculpted_hair_${hairStyle}`;

  const hairMat = createVrmHairMaterial(hairEntry.hex, hairEntry.highlight || hairEntry.shadow);
  const hairShadeMat = createVrmHairMaterial(
    new THREE.Color(hairEntry.hex).multiplyScalar(0.76).getStyle(),
    hairEntry.shadow
  );

  const hasHat = Boolean(cfg?.accessories?.headwear && cfg.accessories.headwear !== 'none');
  const r = 0.094;
  const centerY = 0.096;

  // Tightly contoured inner scalp shell ONLY when native hair mesh is hidden (never oversized sphere dome!)
  if (!keepNativeCrown) {
    const scalpCap = new THREE.Mesh(
      new THREE.SphereGeometry(r * 0.99, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.48),
      hairShadeMat
    );
    scalpCap.scale.set(0.98, 0.94, 1.03);
    scalpCap.position.set(0, centerY + 0.004, -0.016);
    scalpCap.castShadow = true;
    root.add(scalpCap);

    const backShell = new THREE.Mesh(
      new THREE.SphereGeometry(
        r * 1.0,
        22,
        16,
        -Math.PI * 0.85,
        Math.PI * 0.7,
        Math.PI * 0.28,
        Math.PI * 0.58
      ),
      hairShadeMat
    );
    backShell.position.set(0, centerY - 0.008, -0.018);
    root.add(backShell);
  }

  // Sweeping anime hair silhouettes layered onto the crown & temples
  if (hairStyle === 'spiky') {
    // Dynamic anime rival/protagonist spiky crown tufts flaring outward & backward cleanly
    const spikeConfigs = hasHat
      ? [
          { ang: -1.1, pitch: 0.25, len: 0.08 },
          { ang: 1.1, pitch: 0.25, len: 0.08 },
        ]
      : [
          { ang: -1.18, pitch: 0.16, len: 0.125 },
          { ang: -0.78, pitch: 0.42, len: 0.135 },
          { ang: -0.34, pitch: 0.58, len: 0.14 },
          { ang: 0.06, pitch: 0.62, len: 0.145 },
          { ang: 0.48, pitch: 0.52, len: 0.135 },
          { ang: 0.9, pitch: 0.36, len: 0.128 },
          { ang: 1.24, pitch: 0.14, len: 0.115 },
        ];
    spikeConfigs.forEach((sp, idx) => {
      const sx = Math.sin(sp.ang);
      const sz = -Math.cos(sp.ang) * 0.45;
      root.add(
        createSmoothHairRibbon(
          [
            new THREE.Vector3(sx * 0.04, centerY + 0.065, -0.01 + sz * 0.03),
            new THREE.Vector3(sx * 0.095, centerY + 0.092 + sp.pitch * 0.045, -0.045 + sz * 0.06),
            new THREE.Vector3(sx * (0.125 + sp.len * 0.35), centerY + 0.075 + sp.pitch * 0.09, -0.08 + sz * 0.08),
          ],
          0.022,
          0.002,
          idx % 2 === 0 ? hairMat : hairShadeMat,
          1.4,
          0.55
        )
      );
    });
    // Swept angled brow tuft accents above forehead hairline (angled sideways, never straight sticks)
    for (const [bx, dir] of [
      [-0.036, -1],
      [0.014, 1],
      [0.052, 1],
    ]) {
      root.add(
        createSmoothHairRibbon(
          [
            new THREE.Vector3(bx * 0.5, centerY + 0.088, 0.038),
            new THREE.Vector3(bx + dir * 0.024, centerY + 0.058, 0.096),
            new THREE.Vector3(bx + dir * 0.048, centerY + 0.018, 0.088),
          ],
          0.014,
          0.002,
          hairMat,
          1.55,
          0.48
        )
      );
    }
  } else if (hairStyle === 'side_swept') {
    // Sweeping diagonal bangs curving across brow & temple without hiding eyes
    for (let i = 0; i < 4; i += 1) {
      const f = i / 3;
      root.add(
        createSmoothHairRibbon(
          [
            new THREE.Vector3(-0.048 + f * 0.038, centerY + 0.088, 0.036),
            new THREE.Vector3(-0.008 + f * 0.062, centerY + 0.052, 0.104),
            new THREE.Vector3(0.034 + f * 0.065, centerY - 0.012, 0.084),
          ],
          0.018,
          0.0025,
          i % 2 === 0 ? hairMat : hairShadeMat,
          1.75,
          0.45
        )
      );
    }
    // Swept right temple lock
    root.add(
      createSmoothHairRibbon(
        [
          new THREE.Vector3(0.068, centerY + 0.06, 0.012),
          new THREE.Vector3(0.102, centerY - 0.02, 0.04),
          new THREE.Vector3(0.086, centerY - 0.11, 0.034),
        ],
        0.02,
        0.003,
        hairMat
      )
    );
  } else if (hairStyle === 'medium') {
    // Windswept mid-length locks framing jaw & collar cleanly
    for (const sign of [-1, 1]) {
      for (let k = 0; k < 2; k += 1) {
        root.add(
          createSmoothHairRibbon(
            [
              new THREE.Vector3(sign * (0.045 + k * 0.02), centerY + 0.072, 0.018),
              new THREE.Vector3(sign * (0.095 + k * 0.012), centerY - 0.008, 0.046 - k * 0.03),
              new THREE.Vector3(sign * (0.108 - k * 0.014), centerY - 0.12 - k * 0.035, 0.012 - k * 0.04),
            ],
            0.02,
            0.003,
            k === 0 ? hairMat : hairShadeMat
          )
        );
      }
    }
    for (let i = -2; i <= 2; i += 1) {
      const a = i * 0.36;
      root.add(
        createSmoothHairRibbon(
          [
            new THREE.Vector3(Math.sin(a) * 0.065, centerY + 0.024, -Math.cos(a) * 0.078),
            new THREE.Vector3(Math.sin(a) * 0.096, centerY - 0.078, -Math.cos(a) * 0.096),
            new THREE.Vector3(Math.sin(a) * 0.115, centerY - 0.145, -Math.cos(a) * 0.088),
          ],
          0.026,
          0.0035,
          i % 2 === 0 ? hairMat : hairShadeMat
        )
      );
    }
  } else if (hairStyle === 'ponytail') {
    // Sleek center-parted hairline sweeps + dramatic high back ponytail
    for (const sign of [-1, 1]) {
      root.add(
        createSmoothHairRibbon(
          [
            new THREE.Vector3(sign * 0.012, centerY + 0.086, 0.04),
            new THREE.Vector3(sign * 0.064, centerY + 0.042, 0.088),
            new THREE.Vector3(sign * 0.094, centerY - 0.048, 0.042),
          ],
          0.016,
          0.0025,
          hairMat
        )
      );
    }
    const tieMat = new THREE.MeshStandardMaterial({ color: '#DC2626', roughness: 0.38 });
    const tieY = centerY + (hasHat ? 0.01 : 0.052);
    const tie = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.006, 8, 16), tieMat);
    tie.position.set(0, tieY, -0.104);
    tie.rotation.x = 0.68;
    root.add(tie);

    root.add(
      createSmoothHairRibbon(
        [
          new THREE.Vector3(0, tieY, -0.106),
          new THREE.Vector3(0, tieY - 0.045, -0.19),
          new THREE.Vector3(0.012, tieY - 0.22, -0.22),
          new THREE.Vector3(0.016, tieY - 0.39, -0.17),
        ],
        0.036,
        0.004,
        hairMat,
        1.35,
        0.72
      ),
      createSmoothHairRibbon(
        [
          new THREE.Vector3(0, tieY - 0.01, -0.108),
          new THREE.Vector3(-0.024, tieY - 0.1, -0.18),
          new THREE.Vector3(-0.032, tieY - 0.29, -0.195),
        ],
        0.024,
        0.0035,
        hairShadeMat,
        1.3,
        0.7
      )
    );
  } else {
    // Parted feathered brow locks + style-specific silhouettes (`curly`, `layered`, `long`, female `short`)
    for (const sign of [-1, 1]) {
      for (let k = 0; k < 2; k += 1) {
        const dropY = hairStyle === 'long' || hairStyle === 'layered' ? -0.105 - k * 0.02 : -0.032;
        root.add(
          createSmoothHairRibbon(
            [
              new THREE.Vector3(sign * (0.008 + k * 0.012), centerY + 0.072, 0.048),
              new THREE.Vector3(sign * (0.042 + k * 0.024), centerY + 0.024, 0.098 - k * 0.016),
              new THREE.Vector3(sign * (0.074 + k * 0.022), centerY + dropY, 0.056 - k * 0.026),
            ],
            0.019,
            0.0025,
            k === 1 ? hairShadeMat : hairMat,
            1.65,
            0.48
          )
        );
      }
    }

    if (hairStyle === 'curly') {
      // Layered spiral wave curls around sides & back (zero blocky spheres!)
      for (const sign of [-1, 1]) {
        for (let k = 0; k < 3; k += 1) {
          const zOff = -0.015 - k * 0.032;
          root.add(
            createSmoothHairRibbon(
              [
                new THREE.Vector3(sign * 0.068, centerY + 0.055, zOff),
                new THREE.Vector3(sign * 0.114, centerY + 0.005, zOff + 0.015),
                new THREE.Vector3(sign * 0.086, centerY - 0.052, zOff - 0.018),
                new THREE.Vector3(sign * 0.112, centerY - 0.108, zOff + 0.006),
              ],
              0.022,
              0.005,
              k % 2 === 0 ? hairMat : hairShadeMat,
              1.15,
              1.05
            )
          );
        }
      }
      for (let i = -2; i <= 2; i += 1) {
        const x = i * 0.026;
        root.add(
          createSmoothHairRibbon(
            [
              new THREE.Vector3(x * 0.7, centerY + 0.04, -0.078),
              new THREE.Vector3(x + 0.018, centerY - 0.025, -0.108),
              new THREE.Vector3(x - 0.016, centerY - 0.095, -0.096),
            ],
            0.024,
            0.005,
            hairShadeMat,
            1.15,
            1.0
          )
        );
      }
    } else if (hairStyle === 'layered') {
      for (let i = -3; i <= 3; i += 1) {
        const a = i * 0.36;
        root.add(
          createSmoothHairRibbon(
            [
              new THREE.Vector3(Math.sin(a) * 0.072, centerY + 0.024, -Math.cos(a) * 0.076),
              new THREE.Vector3(Math.sin(a) * 0.102, centerY - 0.095, -Math.cos(a) * 0.094),
              new THREE.Vector3(Math.sin(a) * 0.142, centerY - 0.185, -Math.cos(a) * 0.084),
            ],
            0.026,
            0.0035,
            i % 2 === 0 ? hairMat : hairShadeMat
          )
        );
      }
    } else if (hairStyle === 'long') {
      for (let i = -3; i <= 3; i += 1) {
        const x = i * 0.028;
        root.add(
          createSmoothHairRibbon(
            [
              new THREE.Vector3(x * 0.72, centerY + 0.02, -0.086),
              new THREE.Vector3(x * 0.92, centerY - 0.18, -0.115),
              new THREE.Vector3(x * 1.02, centerY - 0.42, -0.105),
            ],
            0.03,
            0.008,
            i % 2 === 0 ? hairMat : hairShadeMat
          )
        );
      }
    } else if (hairStyle === 'short') {
      for (let i = -3; i <= 3; i += 1) {
        const a = i * 0.34;
        root.add(
          createSmoothHairRibbon(
            [
              new THREE.Vector3(Math.sin(a) * 0.072, centerY + 0.02, -Math.cos(a) * 0.075),
              new THREE.Vector3(Math.sin(a) * 0.088, centerY - 0.04, -Math.cos(a) * 0.086),
              new THREE.Vector3(Math.sin(a) * 0.068, centerY - 0.095, -Math.cos(a) * 0.072),
            ],
            0.023,
            0.004,
            i % 2 === 0 ? hairMat : hairShadeMat
          )
        );
      }
    }
  }
}

/**
 * Configures VRoid eye style cleanly WITHOUT overwriting VRoid's UV eye-iris atlas:
 * adjusts `EyeHighlight` shimmer and subtle brow/eye aperture expressions per style.
 */
export function applyVrmEyeStyleTexture(vrm, cfg, eyeHex) {
  const eyeStyle = cfg?.eyeStyle || 'sharp';
  const col = new THREE.Color(eyeHex || '#2563EB');

  vrm.scene.traverse((obj) => {
    if (!obj.isMesh) return;
    const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
    for (const mat of mats) {
      if (!mat) continue;
      const name = String(mat.name || '');
      if (/EyeHighlight/i.test(name) && mat.color) {
        if (eyeStyle === 'sparkle') {
          mat.color.set('#FFFFFF').multiplyScalar(1.35);
          if (mat.emissive) mat.emissive.set('#E0F2FE');
          mat.emissiveIntensity = 0.55;
        } else if (eyeStyle === 'intense') {
          mat.color.copy(col).lerp(new THREE.Color('#FFFFFF'), 0.65);
          mat.emissiveIntensity = 0.2;
        } else {
          mat.color.set('#FFFFFF');
          mat.emissiveIntensity = 0.15;
        }
        mat.needsUpdate = true;
      }
    }
  });

  const em = vrm.expressionManager;
  if (!em) return;
  try {
    // Keep eyes bright and open across all eye styles (never half-blinked sleepy look)
    em.setValue('blink', 0);
    if (eyeStyle === 'intense') {
      em.setValue('angry', 0.28);
    } else if (eyeStyle === 'round' || eyeStyle === 'sparkle') {
      em.setValue('happy', 0.16);
    } else if (eyeStyle === 'calm') {
      em.setValue('relaxed', 0.12);
    }
  } catch {
    // Some VRM expressions differ; safe no-op
  }
}

/**
 * Attaches VRM facial details (`freckles`, `cheek_bandaid`, `crimson_mark`) and
 * distinct shirt/outerwear/pants/footwear 3D garment trim onto VRM skeleton bones.
 */
export function attachVrmFacialDetailsAndGarmentTrims(vrm, cfg) {
  const h = vrm.humanoid;
  if (!h) return;

  const headNode = h.getNormalizedBoneNode('head');
  const neckNode = h.getNormalizedBoneNode('neck');
  const chestNode = h.getNormalizedBoneNode('chest') || h.getNormalizedBoneNode('upperChest');
  const hipsNode = h.getNormalizedBoneNode('hips');
  const leftHip = h.getNormalizedBoneNode('leftUpperLeg');
  const rightHip = h.getNormalizedBoneNode('rightUpperLeg');
  const leftFoot = h.getNormalizedBoneNode('leftFoot');
  const rightFoot = h.getNormalizedBoneNode('rightFoot');

  const shirtPalette =
    GARMENT_COLORS.find((c) => c.id === cfg?.shirtColor) || GARMENT_COLORS[0];
  const outerPalette =
    GARMENT_COLORS.find((c) => c.id === cfg?.outerwearColor) || GARMENT_COLORS[2];
  const pantsPalette =
    GARMENT_COLORS.find((c) => c.id === cfg?.pantsColor) || GARMENT_COLORS[0];
  const shoesPalette =
    GARMENT_COLORS.find((c) => c.id === cfg?.shoesColor) || GARMENT_COLORS[2];

  const shirtMat = new THREE.MeshStandardMaterial({ color: shirtPalette.hex, roughness: 0.55 });
  const outerMat = new THREE.MeshStandardMaterial({ color: outerPalette.hex, roughness: 0.48 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: pantsPalette.hex, roughness: 0.62 });
  const shoesMat = new THREE.MeshStandardMaterial({ color: shoesPalette.hex, roughness: 0.45 });
  const cyanGlowMat = new THREE.MeshStandardMaterial({
    color: '#20E6F0',
    emissive: '#06B6D4',
    emissiveIntensity: 0.65,
  });

  // 1. Facial Cheek Details (`cheek_bandaid`, `freckles`, `crimson_mark`)
  if (headNode && cfg?.facialDetail && cfg.facialDetail !== 'none') {
    const faceRoot = alignPropToVrmForward(headNode, vrm);
    faceRoot.name = `vrm_facial_detail_${cfg.facialDetail}`;
    const detailY = 0.068;
    const detailZ = 0.088;

    if (cfg.facialDetail === 'cheek_bandaid') {
      const band = new THREE.Mesh(
        new THREE.BoxGeometry(0.026, 0.009, 0.003),
        new THREE.MeshStandardMaterial({ color: '#FDE68A', roughness: 0.5 })
      );
      band.position.set(0.044, detailY, detailZ);
      band.rotation.set(0.15, 0.48, -0.24);
      faceRoot.add(band);
    } else if (cfg.facialDetail === 'freckles') {
      const dotMat = new THREE.MeshBasicMaterial({ color: '#9A3412' });
      for (const sign of [-1, 1]) {
        const g = new THREE.Group();
        [
          [-0.007, 0.001],
          [0, -0.002],
          [0.007, 0.002],
          [-0.003, 0.005],
        ].forEach(([dx, dy]) => {
          const dot = new THREE.Mesh(new THREE.SphereGeometry(0.0016, 6, 6), dotMat);
          dot.position.set(dx, dy, 0);
          g.add(dot);
        });
        g.position.set(sign * 0.044, detailY + 0.004, detailZ);
        g.rotation.y = sign * 0.46;
        faceRoot.add(g);
      }
    } else if (cfg.facialDetail === 'crimson_mark') {
      const boltMat = new THREE.MeshBasicMaterial({ color: '#EF4444' });
      const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.004, 0.0025), boltMat);
      b1.position.set(-0.044, detailY, detailZ);
      b1.rotation.set(0.12, -0.48, 0.34);
      faceRoot.add(b1);
    }
  }

  // 2. Shirt silhouette markers (Mockneck collar, Hoodie cowl, Sportswear stripe, Tunic sash)
  if (neckNode && chestNode) {
    if (cfg?.shirt === 'mockneck') {
      const nk = alignPropToVrmForward(neckNode, vrm);
      const collar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.039, 0.048, 0.028, 18),
        shirtMat
      );
      collar.position.set(0, 0.004, 0);
      const badge = new THREE.Mesh(new THREE.OctahedronGeometry(0.0075, 0), cyanGlowMat);
      badge.position.set(0, 0.002, 0.046);
      nk.add(collar, badge);
    } else if (cfg?.shirt === 'hoodie') {
      const ch = alignPropToVrmForward(chestNode, vrm);
      const hood = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.026, 10, 20), shirtMat);
      hood.rotation.x = Math.PI * 0.46;
      hood.position.set(0, 0.14, -0.025);
      ch.add(hood);
    } else if (cfg?.shirt === 'trainer_tunic') {
      const ch = alignPropToVrmForward(chestNode, vrm);
      const sash = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.24, 0.19), shirtMat);
      sash.position.set(0, 0.05, 0.01);
      sash.rotation.z = 0.56;
      ch.add(sash);
    }
  }

  // 3. Outerwear overlays (`field_vest` cargo pockets, `windbreaker` chevron stripe, `open_jacket` collar)
  if (chestNode && cfg?.outerwear && cfg.outerwear !== 'none') {
    const ch = alignPropToVrmForward(chestNode, vrm);
    if (cfg.outerwear === 'field_vest') {
      for (const sign of [-1, 1]) {
        const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.06, 0.02), outerMat);
        pocket.position.set(sign * 0.072, -0.02, 0.105);
        ch.add(pocket);
      }
    } else if (cfg.outerwear === 'windbreaker') {
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.036, 0.205),
        new THREE.MeshStandardMaterial({ color: '#F8FAFC', roughness: 0.45 })
      );
      stripe.position.set(0, 0.075, 0.005);
      ch.add(stripe);
    } else if (cfg.outerwear === 'open_jacket' || cfg.outerwear === 'long_coat') {
      const collar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.078, 0.074, 0.052, 18, 1, true, Math.PI * 0.3, Math.PI * 1.4),
        outerMat
      );
      collar.material.side = THREE.DoubleSide;
      collar.position.set(0, 0.155, -0.005);
      ch.add(collar);
    }
  }

  // 4. Pants 3D silhouette enhancements (`cargo_pants` side pockets, `ace_bottoms` pleated skirt)
  if (cfg?.pants === 'cargo_pants' && leftHip && rightHip) {
    for (const [legBone, sign] of [
      [leftHip, 1],
      [rightHip, -1],
    ]) {
      const lg = alignPropToVrmForward(legBone, vrm);
      const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.085, 0.068), pantsMat);
      pocket.position.set(sign * 0.068, -0.22, 0.008);
      lg.add(pocket);
    }
  } else if (cfg?.pants === 'ace_bottoms' && hipsNode) {
    const hp = alignPropToVrmForward(hipsNode, vrm);
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.225, 0.23, 22), pantsMat);
    skirt.scale.set(1, 1, 0.78);
    skirt.position.set(0, -0.1, 0);
    hp.add(skirt);
  }

  // 5. Sleek contoured footwear trims (`cyber_hitops` glowing ankle strap, `boots` charcoal cuff trim)
  if ((cfg?.shoes === 'cyber_hitops' || cfg?.shoes === 'boots') && leftFoot && rightFoot) {
    const sleekBootMat = new THREE.MeshStandardMaterial({
      color: '#1E293B',
      roughness: 0.48,
      metalness: 0.2,
    });
    for (const footBone of [leftFoot, rightFoot]) {
      const ft = alignPropToVrmForward(footBone, vrm);
      const collarRing = new THREE.Mesh(
        new THREE.CylinderGeometry(
          0.043,
          0.045,
          cfg.shoes === 'boots' ? 0.046 : 0.022,
          18
        ),
        cfg.shoes === 'boots' ? sleekBootMat : shoesMat
      );
      collarRing.position.set(0, cfg.shoes === 'boots' ? 0.052 : 0.036, 0.006);
      ft.add(collarRing);
      if (cfg.shoes === 'cyber_hitops') {
        const neonPiping = new THREE.Mesh(
          new THREE.TorusGeometry(0.044, 0.0035, 8, 20),
          cyanGlowMat
        );
        neonPiping.rotation.x = Math.PI * 0.5;
        neonPiping.position.set(0, 0.044, 0.006);
        ft.add(neonPiping);
      } else if (cfg.shoes === 'boots') {
        const accentPiping = new THREE.Mesh(
          new THREE.TorusGeometry(0.044, 0.0032, 8, 20),
          shoesMat
        );
        accentPiping.rotation.x = Math.PI * 0.5;
        accentPiping.position.set(0, 0.072, 0.006);
        ft.add(accentPiping);
      }
    }
  }
}
