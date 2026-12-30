import * as THREE from 'three';

const EMERALD_HEX = 0x10b981;
const EMERALD_DEEP_HEX = 0x059669;
const CHARCOAL_HEX = 0x1e293b;
const GOLD_HEX = 0xfacc15;
const GOLD_TIP_HEX = 0xfde047;
const RED_HEX = 0xef4444;
const MOUTH_RED_HEX = 0x991b1b;
const PUPIL_HEX = 0x090d16;
const CLAW_HEX = 0xf8fafc;

function createMegaRayquazaMaterials() {
  const emerald = new THREE.MeshStandardMaterial({
    color: EMERALD_HEX,
    roughness: 0.32,
    metalness: 0.16,
  });
  const emeraldDeep = new THREE.MeshStandardMaterial({
    color: EMERALD_DEEP_HEX,
    roughness: 0.36,
    metalness: 0.2,
  });
  const charcoal = new THREE.MeshStandardMaterial({
    color: CHARCOAL_HEX,
    roughness: 0.52,
    metalness: 0.24,
  });
  const gold = new THREE.MeshStandardMaterial({
    color: GOLD_HEX,
    emissive: GOLD_HEX,
    emissiveIntensity: 0.95,
    roughness: 0.2,
    metalness: 0.3,
  });
  const goldTip = new THREE.MeshStandardMaterial({
    color: GOLD_TIP_HEX,
    emissive: GOLD_TIP_HEX,
    emissiveIntensity: 1.25,
    roughness: 0.16,
  });
  const streamer = new THREE.MeshStandardMaterial({
    color: GOLD_HEX,
    emissive: GOLD_HEX,
    emissiveIntensity: 1.15,
    transparent: true,
    opacity: 0.9,
    roughness: 0.18,
  });
  const redTrim = new THREE.MeshStandardMaterial({
    color: RED_HEX,
    emissive: 0x7f1d1d,
    emissiveIntensity: 0.35,
    roughness: 0.3,
  });
  const mouthInner = new THREE.MeshStandardMaterial({
    color: MOUTH_RED_HEX,
    emissive: 0x450a0a,
    emissiveIntensity: 0.3,
    roughness: 0.5,
  });
  const pupil = new THREE.MeshBasicMaterial({ color: PUPIL_HEX });
  const claw = new THREE.MeshStandardMaterial({
    color: CLAW_HEX,
    roughness: 0.25,
    metalness: 0.1,
  });

  return {
    emerald,
    emeraldDeep,
    charcoal,
    gold,
    goldTip,
    streamer,
    redTrim,
    mouthInner,
    pupil,
    claw,
    allMaterials: [
      emerald,
      emeraldDeep,
      charcoal,
      gold,
      goldTip,
      streamer,
      redTrim,
      mouthInner,
      claw,
    ],
  };
}

/**
 * Pair of angular emerald green fins with bright crimson-red (#ef4444) outer edges.
 */
function buildRedTrimmedFin(length, baseWidth, mats) {
  const fin = new THREE.Group();

  const body = new THREE.Mesh(new THREE.ConeGeometry(baseWidth, length, 4), mats.emerald);
  body.scale.set(0.28, 1, 1.35);
  body.position.y = length * 0.5;
  fin.add(body);

  // Crimson outer blade trim running down the leading/outer ridge
  const redEdge = new THREE.Mesh(new THREE.BoxGeometry(baseWidth * 0.24, length * 0.98, baseWidth * 0.42), mats.redTrim);
  redEdge.position.set(0, length * 0.5, -baseWidth * 0.52);
  redEdge.rotation.x = 0.2;
  fin.add(redEdge);

  const tip = new THREE.Mesh(new THREE.ConeGeometry(baseWidth * 0.4, length * 0.26, 4), mats.redTrim);
  tip.scale.set(0.28, 1, 1.2);
  tip.position.set(0, length * 0.94, -baseWidth * 0.12);
  fin.add(tip);

  return fin;
}

/**
 * Short segmented green chest arm ending in 3 sharp white claws.
 */
function buildSegmentedClawedArm(sideSign, mats) {
  const armGroup = new THREE.Group();

  // Shoulder pauldrons
  const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.056, 10, 8), mats.emerald);
  armGroup.add(shoulder);

  // Upper arm
  const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.036, 0.17, 8), mats.emerald);
  upperArm.position.set(sideSign * 0.07, -0.06, 0.05);
  upperArm.rotation.z = sideSign * 0.65;
  upperArm.rotation.x = 0.42;
  armGroup.add(upperArm);

  // Elbow armor + dark joint
  const forearmPivot = new THREE.Group();
  forearmPivot.position.set(sideSign * 0.14, -0.13, 0.11);

  const elbowFin = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.09, 4), mats.emeraldDeep);
  elbowFin.rotation.x = -0.9;
  elbowFin.position.set(sideSign * 0.015, 0.02, -0.04);
  forearmPivot.add(elbowFin);

  const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.042, 0.15, 8), mats.emerald);
  forearm.rotation.x = 0.95;
  forearm.rotation.z = sideSign * 0.15;
  forearm.position.set(0, -0.03, 0.05);
  forearmPivot.add(forearm);

  // Wrist band & 3 sharp white claws fanned forward toward opponent
  const hand = new THREE.Group();
  hand.position.set(-sideSign * 0.01, -0.06, 0.12);
  const knuckle = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.042, 0.04, 8), mats.emeraldDeep);
  knuckle.rotation.x = Math.PI / 2;
  hand.add(knuckle);

  const clawGeo = new THREE.ConeGeometry(0.015, 0.088, 5);
  for (let c = -1; c <= 1; c += 1) {
    const clawMesh = new THREE.Mesh(clawGeo, mats.claw);
    clawMesh.position.set(c * 0.025, -0.025, 0.046);
    clawMesh.rotation.x = Math.PI * 0.64;
    clawMesh.rotation.z = c * -0.22;
    hand.add(clawMesh);
  }

  forearmPivot.add(hand);
  armGroup.add(forearmPivot);
  return armGroup;
}

/**
 * Jagged glowing golden energy cheek-whisker flaring backward from each jaw side.
 */
function buildJaggedEnergyWhisker(sideSign, mats) {
  const cluster = new THREE.Group();
  const spikes = [
    { len: 0.2, y: 0.04, z: -0.04, rx: -0.9 },
    { len: 0.25, y: 0.01, z: -0.08, rx: -1.15 },
    { len: 0.17, y: -0.025, z: -0.05, rx: -1.4 },
  ];
  for (const s of spikes) {
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.034, s.len, 4), mats.goldTip);
    spike.scale.set(0.45, 1, 1.3);
    spike.position.set(0, s.y, s.z);
    spike.rotation.x = s.rx;
    spike.rotation.z = sideSign * -0.32;
    cluster.add(spike);
  }
  return cluster;
}

/**
 * Long wavy glowing golden-yellow TubeGeometry streamer with glowing orb nodes along its length.
 */
function buildTubeEnergyStreamer(points, baseRadius, mats) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  const tubeGeo = new THREE.TubeGeometry(curve, 24, baseRadius, 7, false);
  const tubeMesh = new THREE.Mesh(tubeGeo, mats.streamer);

  const group = new THREE.Group();
  group.add(tubeMesh);

  // Place iconic golden orb knots + twin infinity rings along the streamer path
  for (const u of [0.04, 0.42, 0.72, 0.98]) {
    const pt = curve.getPoint(u);
    if (u === 0.42 || u === 0.72) {
      const tangent = curve.getTangent(u);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(baseRadius * 2.8, baseRadius * 0.55, 6, 14),
        mats.goldTip
      );
      ring.position.copy(pt);
      ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tangent);
      group.add(ring);
    } else {
      const orb = new THREE.Mesh(
        new THREE.OctahedronGeometry(u > 0.9 ? baseRadius * 2.8 : baseRadius * 2.4, 0),
        mats.goldTip
      );
      orb.position.copy(pt);
      group.add(orb);
    }
  }

  return group;
}

/**
 * Authentic Mega Rayquaza sculpted reptilian head at top of S-curve (+Z forward):
 * - Long swept-back emerald upper horn crests with glowing yellow diamond tips
 * - Glowing yellow V-symbol forehead marking
 * - Glowing yellow eyes with dark pupils
 * - Distinct V-shaped forward chin/jaw guard framing open red mouth & white fangs
 * - Jagged golden energy cheek-whiskers
 */
function buildMegaRayquazaHead(mats) {
  const head = new THREE.Group();

  // Sculpted angular cranium
  const skull = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.16, 0.28), mats.emerald);
  skull.position.set(0, 0.05, 0.02);
  skull.castShadow = true;
  head.add(skull);

  // Sharp angular upper snout ridge pointing +Z
  const snout = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.3, 4), mats.emerald);
  snout.rotation.x = Math.PI / 2;
  snout.rotation.z = Math.PI / 4;
  snout.scale.set(1.18, 1, 0.65);
  snout.position.set(0, 0.05, 0.25);
  snout.castShadow = true;
  head.add(snout);

  // Golden V-symbol forehead crest marking
  for (const s of [-1, 1]) {
    const vArm = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.015, 0.16), mats.goldTip);
    vArm.position.set(s * 0.042, 0.132, 0.12);
    vArm.rotation.y = s * -0.42;
    vArm.rotation.x = 0.22;
    head.add(vArm);
  }
  const crownRing = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.008, 5, 12), mats.goldTip);
  crownRing.rotation.x = Math.PI / 2;
  crownRing.position.set(0, 0.135, 0.01);
  head.add(crownRing);

  // Upper open mouth palette & white upper fangs
  const upperMouth = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.025, 0.2), mats.mouthInner);
  upperMouth.position.set(0, -0.012, 0.16);
  head.add(upperMouth);

  const fangGeo = new THREE.ConeGeometry(0.016, 0.048, 4);
  for (const s of [-1, 1]) {
    const upperFang = new THREE.Mesh(fangGeo, mats.claw);
    upperFang.rotation.x = Math.PI;
    upperFang.position.set(s * 0.068, -0.032, 0.23);
    head.add(upperFang);

    // Fierce glowing yellow eyes (#facc15) with dark iris pupils
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.024, 0.14), mats.emeraldDeep);
    brow.position.set(s * 0.12, 0.095, 0.12);
    brow.rotation.y = s * 0.22;
    brow.rotation.x = 0.22;
    head.add(brow);

    const eyeGlow = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.044, 0.088), mats.goldTip);
    eyeGlow.position.set(s * 0.125, 0.064, 0.12);
    eyeGlow.rotation.y = s * 0.22;
    eyeGlow.rotation.x = -0.18;
    head.add(eyeGlow);

    const pupilMesh = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.026, 0.022), mats.pupil);
    pupilMesh.position.set(s * 0.128, 0.064, 0.13);
    head.add(pupilMesh);

    // Long swept-back green upper horn crests with glowing yellow tips (#fde047)
    const hornShaft = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.56, 4), mats.emerald);
    hornShaft.scale.set(0.55, 1, 1.3);
    hornShaft.position.set(s * 0.11, 0.24, -0.14);
    hornShaft.rotation.x = -0.68;
    hornShaft.rotation.z = s * -0.26;
    head.add(hornShaft);

    const hornTip = new THREE.Mesh(new THREE.OctahedronGeometry(0.038, 0), mats.goldTip);
    hornTip.scale.set(0.7, 1.4, 0.7);
    hornTip.position.set(s * 0.175, 0.44, -0.31);
    hornTip.rotation.x = -0.68;
    head.add(hornTip);

    // Golden line trim along horn shaft
    const hornLine = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.42, 0.018), mats.gold);
    hornLine.position.set(s * 0.13, 0.27, -0.17);
    hornLine.rotation.x = -0.68;
    hornLine.rotation.z = s * -0.26;
    head.add(hornLine);
  }

  // Hinged Lower Jaw + Distinct V-Shaped Forward Chin/Jaw Guard + Whiskers
  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, -0.028, 0.04);

  const lowerJawMouth = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.024, 0.22), mats.mouthInner);
  lowerJawMouth.position.set(0, -0.018, 0.14);
  jawPivot.add(lowerJawMouth);

  // Twin V-shaped forward chin blades framing open mouth
  for (const s of [-1, 1]) {
    const jawGuard = new THREE.Mesh(new THREE.ConeGeometry(0.062, 0.34, 4), mats.emerald);
    jawGuard.scale.set(0.52, 1, 1.25);
    jawGuard.rotation.x = Math.PI * 0.64;
    jawGuard.rotation.z = s * 0.18;
    jawGuard.position.set(s * 0.105, -0.085, 0.19);
    jawPivot.add(jawGuard);

    const guardTrim = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.014, 0.22), mats.gold);
    guardTrim.position.set(s * 0.115, -0.06, 0.15);
    guardTrim.rotation.x = 0.36;
    jawPivot.add(guardTrim);

    const lowerFang = new THREE.Mesh(fangGeo, mats.claw);
    lowerFang.position.set(s * 0.056, 0.008, 0.21);
    jawPivot.add(lowerFang);

    // Jagged glowing golden energy cheek-whiskers
    const cheekWhisker = buildJaggedEnergyWhisker(s, mats);
    cheekWhisker.position.set(s * 0.14, 0.01, -0.01);
    jawPivot.add(cheekWhisker);
  }

  head.add(jawPivot);
  return { head, jawPivot };
}

/**
 * Rebuilt canonical procedural 3D Mega Rayquaza along a vertical coiled S-curve:
 * - 18 tapered segments along a vertical 3D CatmullRomCurve3
 * - Emerald (#10b981) dorsal armor + charcoal (#1e293b) ventral plates + golden rings/lines (#facc15)
 * - Sculpted head with yellow-tipped crests, V forehead symbol, yellow eyes, V jaw guard & cheek-whiskers
 * - 4 long wavy TubeGeometry golden energy streamers
 * - Red-trimmed dorsal/neck/tail fins & twin 3-clawed chest arms
 */
export function buildSerpentineDragonModel({
  targetHeight = 2.05,
  variant = 'mega',
} = {}) {
  const isMega = variant !== 'classic';
  const wrapper = new THREE.Group();
  wrapper.name = isMega ? 'mega_rayquaza_procedural_root' : 'rayquaza_procedural_root';
  const mats = createMegaRayquazaMaterials();

  // Upright Coiled "S" spine: raised head facing +Z, chest sweep back, tight bottom coil, curled raised tail
  const controlPoints = [
    new THREE.Vector3(0, 1.62, 0.28), // Top neck / head base (+Z forward)
    new THREE.Vector3(0, 1.38, 0.14), // Upper chest sweep back
    new THREE.Vector3(0, 1.08, -0.14), // Upper S curve back
    new THREE.Vector3(0, 0.72, -0.22), // Mid spine down
    new THREE.Vector3(0, 0.36, -0.02), // Bottom coil belly forward
    new THREE.Vector3(0, 0.26, 0.24), // Lowest coil front crest
    new THREE.Vector3(0, 0.44, -0.28), // Sweeping rear tail coil
    new THREE.Vector3(0, 0.72, -0.46), // Tail blade curled upward at rear
  ];
  const spineCurve = new THREE.CatmullRomCurve3(controlPoints);

  const dragonGroup = new THREE.Group();
  wrapper.add(dragonGroup);

  const segmentCount = 18;
  const spineSegments = [];
  const upVec = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i < segmentCount; i += 1) {
    const t = i / (segmentCount - 1);
    const radius = THREE.MathUtils.lerp(0.21, 0.052, Math.pow(t, 0.88));
    const segGroup = new THREE.Group();

    // Overlapping cylindrical armored segment (emerald green #10b981 dorsal armor)
    const armorCyl = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.94, radius * 1.06, 0.175, 12),
      mats.emerald
    );
    armorCyl.castShadow = true;
    armorCyl.receiveShadow = true;
    segGroup.add(armorCyl);

    // Dark charcoal (#1e293b) ventral/belly plate on forward underside
    const bellyPlate = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.98, radius * 1.08, 0.165, 10, 1, false, -Math.PI * 0.4, Math.PI * 0.8),
      mats.charcoal
    );
    bellyPlate.position.z = 0.008;
    segGroup.add(bellyPlate);

    // Emissive golden-yellow (#facc15) circular ring + connecting line markings on sides
    if (i >= 1 && i < segmentCount - 2) {
      for (const s of [-1, 1]) {
        const sideRing = new THREE.Mesh(
          new THREE.TorusGeometry(radius * 0.32, 0.013, 6, 12),
          mats.gold
        );
        sideRing.rotation.y = Math.PI / 2;
        sideRing.position.set(s * (radius * 0.98), 0.01, 0);
        segGroup.add(sideRing);

        if (i % 2 === 1) {
          const lineBar = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.15, 0.022), mats.gold);
          lineBar.position.set(s * (radius * 0.96), -0.05, 0);
          segGroup.add(lineBar);
        }
      }

      if (i % 3 === 1) {
        const dorsalBand = new THREE.Mesh(
          new THREE.TorusGeometry(radius * 1.03, 0.014, 6, 16, Math.PI * 1.1),
          mats.gold
        );
        dorsalBand.rotation.x = Math.PI / 2;
        dorsalBand.rotation.z = Math.PI * 0.95;
        segGroup.add(dorsalBand);
      }
    }

    // Neck crest & mid-body pairs of crimson-trimmed angular fins
    if (i === 1) {
      for (const s of [-1, 1]) {
        const neckFin = buildRedTrimmedFin(0.38, 0.085, mats);
        neckFin.rotation.x = -Math.PI * 0.44;
        neckFin.rotation.z = s * -0.45;
        neckFin.position.set(s * (radius * 0.82), 0.04, -radius * 0.65);
        segGroup.add(neckFin);
      }
    } else if (i === 6 || i === 11 || i === 14) {
      for (const s of [-1, 1]) {
        const fin = buildRedTrimmedFin(0.28 * (1 - t * 0.28), 0.07, mats);
        fin.rotation.x = -Math.PI * 0.42;
        fin.rotation.z = s * -0.82;
        fin.position.set(s * (radius * 0.88), 0, -radius * 0.48);
        segGroup.add(fin);
      }
    }

    // Two short segmented green arms with 3 white claws at upper chest (i === 3)
    if (i === 3) {
      const leftArm = buildSegmentedClawedArm(-1, mats);
      leftArm.position.set(-radius * 0.88, -0.01, 0.05);
      const rightArm = buildSegmentedClawedArm(1, mats);
      rightArm.position.set(radius * 0.88, -0.01, 0.05);
      segGroup.add(leftArm, rightArm);
    }

    // Tail tip red-trimmed twin blade at final segment
    if (i === segmentCount - 1) {
      for (const s of [-1, 1]) {
        const tailBlade = buildRedTrimmedFin(0.32, 0.08, mats);
        tailBlade.rotation.x = -Math.PI * 0.5;
        tailBlade.rotation.z = s * -0.48;
        tailBlade.position.set(s * 0.025, 0, -0.03);
        segGroup.add(tailBlade);
      }
    }

    const basePoint = spineCurve.getPoint(t);
    const baseTangent = spineCurve.getTangent(t);
    segGroup.position.copy(basePoint);
    segGroup.quaternion.setFromUnitVectors(upVec, baseTangent.clone().multiplyScalar(-1).normalize());
    dragonGroup.add(segGroup);
    spineSegments.push({ group: segGroup, t, basePoint, baseTangent });
  }

  // Sculpted head anchored cleanly atop S-curve
  const { head, jawPivot } = buildMegaRayquazaHead(mats);
  head.position.copy(controlPoints[0]).add(new THREE.Vector3(0, 0.07, 0.05));
  dragonGroup.add(head);

  // 4 long wavy TubeGeometry glowing golden energy streamers
  const streamers = [];
  if (isMega) {
    const upperLeft = buildTubeEnergyStreamer(
      [
        [-0.175, 0.44, -0.31],
        [-0.3, 0.56, -0.58],
        [-0.22, 0.46, -0.88],
        [-0.36, 0.52, -1.16],
      ],
      0.018,
      mats
    );
    const upperRight = buildTubeEnergyStreamer(
      [
        [0.175, 0.44, -0.31],
        [0.3, 0.56, -0.58],
        [0.22, 0.46, -0.88],
        [0.36, 0.52, -1.16],
      ],
      0.018,
      mats
    );
    const lowerLeft = buildTubeEnergyStreamer(
      [
        [-0.16, -0.03, -0.06],
        [-0.36, -0.22, -0.38],
        [-0.28, -0.56, -0.68],
        [-0.38, -0.84, -0.82],
      ],
      0.017,
      mats
    );
    const lowerRight = buildTubeEnergyStreamer(
      [
        [0.16, -0.03, -0.06],
        [0.36, -0.22, -0.38],
        [0.28, -0.56, -0.68],
        [0.38, -0.84, -0.82],
      ],
      0.017,
      mats
    );

    head.add(upperLeft, upperRight, lowerLeft, lowerRight);
    streamers.push(
      { mesh: upperLeft, sideSign: -1, baseRotX: 0 },
      { mesh: upperRight, sideSign: 1, baseRotX: 0 },
      { mesh: lowerLeft, sideSign: -1, baseRotX: 0.08 },
      { mesh: lowerRight, sideSign: 1, baseRotX: 0.08 }
    );
  }

  // Scale normalized to calibrated height (~2.05m body + ~0.35m hover = ~2.4m total world height)
  wrapper.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(wrapper);
  const rawSize = new THREE.Vector3();
  rawBox.getSize(rawSize);
  const scaleFactor = targetHeight / Math.max(rawSize.y || 1.4, 0.5);
  dragonGroup.scale.setScalar(scaleFactor);

  wrapper.updateMatrixWorld(true);
  const scaledBox = new THREE.Box3().setFromObject(wrapper);
  const center = new THREE.Vector3();
  scaledBox.getCenter(center);
  dragonGroup.position.x -= center.x;
  dragonGroup.position.z -= center.z;
  const baseGroundedY = -scaledBox.min.y;
  dragonGroup.position.y = baseGroundedY;

  const finalSize = new THREE.Vector3();
  scaledBox.getSize(finalSize);

  const wavePoint = new THREE.Vector3();
  const nextPoint = new THREE.Vector3();
  const tangentDir = new THREE.Vector3();

  return {
    root: wrapper,
    materials: mats.allMaterials,
    materialEntries: mats.allMaterials.map((mat) => ({
      mat,
      baseEmissive: mat.emissive ? mat.emissive.clone() : new THREE.Color(0x000000),
      baseEmissiveIntensity: mat.emissiveIntensity || 0,
    })),
    dimensions: {
      width: finalSize.x,
      height: finalSize.y,
      depth: finalSize.z,
    },
    update(elapsedSec, { isMoving = false, lungeProgress = 0, fainted = false, reducedMotion = false } = {}) {
      if (fainted || reducedMotion) return;

      const t = elapsedSec;
      const waveAmp = isMoving ? 0.04 : 0.024;
      const forwardLean = isMoving ? 0.1 : 0;

      // Subtle traveling serpentine wave along S-curve & tail tip
      for (let i = 0; i < spineSegments.length; i += 1) {
        const seg = spineSegments[i];
        const phase = t * 3.1 - seg.t * 5.2;
        const swayX = Math.sin(phase) * waveAmp * (0.35 + seg.t * 0.9);
        const swayZ = Math.cos(phase * 0.85) * waveAmp * 0.5;

        wavePoint.copy(seg.basePoint);
        wavePoint.x += swayX;
        wavePoint.z += swayZ + (1 - seg.t) * forwardLean * 0.35;
        seg.group.position.copy(wavePoint);

        const nextSeg = spineSegments[Math.min(spineSegments.length - 1, i + 1)];
        const prevSeg = spineSegments[Math.max(0, i - 1)];
        nextPoint.copy(nextSeg.basePoint);
        nextPoint.x += Math.sin(t * 3.1 - nextSeg.t * 5.2) * waveAmp * (0.35 + nextSeg.t * 0.9);

        tangentDir.subVectors(prevSeg.basePoint, nextPoint);
        if (tangentDir.lengthSq() > 0.0001) {
          tangentDir.normalize();
          seg.group.quaternion.setFromUnitVectors(upVec, tangentDir);
        }
      }

      // Tilt sculpted head forward toward opponent when attacking or moving
      const topWaveX = Math.sin(t * 3.1) * waveAmp * 0.35;
      head.position.set(
        controlPoints[0].x + topWaveX,
        controlPoints[0].y + 0.07 + Math.sin(t * 2.5 + 0.3) * 0.016,
        controlPoints[0].z + 0.05 + forwardLean * 0.45
      );
      head.rotation.x = forwardLean * 1.1 + lungeProgress * 0.42 + Math.sin(t * 2.0) * 0.04;
      head.rotation.y = Math.sin(t * 1.4) * 0.05;

      // Hinged jaw breath & attack roar
      jawPivot.rotation.x = 0.16 + Math.sin(t * 2.8) * 0.06 + lungeProgress * 0.44;

      // Undulating sine-wave sway on the 4 TubeGeometry golden streamers
      for (let idx = 0; idx < streamers.length; idx += 1) {
        const s = streamers[idx];
        s.mesh.rotation.y = s.sideSign * Math.sin(t * 3.6 + idx * 0.9) * 0.14;
        s.mesh.rotation.x = s.baseRotX + Math.cos(t * 3.1 + idx * 0.7) * 0.1;
      }
    },
  };
}

export function buildMegaRayquazaProceduralModel(opts = {}) {
  return buildSerpentineDragonModel({ ...opts, variant: 'mega' });
}
