import * as THREE from 'three';
import {
  addAnimeOutline,
  createAccentMetalMaterial,
  createAnimeToonMaterial,
} from './AdultTrainerMaterials.js';

const SLEEVED_OUTERWEAR = new Set(['open_jacket', 'bomber_jacket', 'long_coat', 'windbreaker']);

function attachSleeveSegment(parent, rTop, rBot, len, mat, offsetY = 0) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, len, 16), mat);
  mesh.position.y = -len * 0.5 + offsetY;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  addAnimeOutline(mesh, 1.032);
  parent.add(mesh);
  return mesh;
}

function attachShoulderSleeveCap(parent, r, mat) {
  const cap = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 12), mat);
  cap.castShadow = true;
  addAnimeOutline(cap, 1.032);
  parent.add(cap);
  return cap;
}

/**
 * Attaches layered 3D Shirts, Outerwear/Jackets, Pants/Bottoms, and Footwear
 * cleanly calibrated for both Male and Female adult skeletons without Z-fighting.
 */
export function attachTrainerWardrobe(rig, config, palettes) {
  const { bones, props } = rig;
  const isFemale = props.gender === 'female';
  const springs = [];

  const shirtStyle = config.shirt || 'mockneck';
  const jacketStyle = config.outerwear || 'none';
  const pantsStyle = config.pants || 'cargo_pants';
  const shoesStyle = config.shoes || 'cyber_hitops';

  const hasJacketSleeves = SLEEVED_OUTERWEAR.has(jacketStyle);

  const shirtMat = createAnimeToonMaterial(palettes.shirt.hex);
  const shirtShadeMat = createAnimeToonMaterial(palettes.shirt.shade);
  const jacketMat = createAnimeToonMaterial(palettes.outerwear.hex);
  const jacketShadeMat = createAnimeToonMaterial(palettes.outerwear.shade);
  const pantsMat = createAnimeToonMaterial(palettes.pants.hex);
  const pantsShadeMat = createAnimeToonMaterial(palettes.pants.shade);
  const shoeMat = createAnimeToonMaterial(palettes.shoes.hex);
  const whiteTrimMat = createAnimeToonMaterial('#F8FAFC');
  const darkTrimMat = createAnimeToonMaterial('#111827');
  const cyanGlowMat = createAnimeToonMaterial('#20E6F0', {
    emissive: '#0891B2',
    emissiveIntensity: 0.45,
  });

  // ==================== 1. INNER SHIRT LAYER ====================
  const midLen = (props.chestY - props.hipsY) * 0.62;
  const chestLen = 0.19;
  const shirtChestScale = jacketStyle !== 'none' ? 1.02 : 1.045;

  const shirtLowerGeo = new THREE.CylinderGeometry(
    props.chestWidth * 0.94 * shirtChestScale,
    props.waistWidth * 1.03 * shirtChestScale,
    midLen + 0.03,
    20
  );
  shirtLowerGeo.scale(1, 1, 0.70);
  const shirtLower = new THREE.Mesh(shirtLowerGeo, shirtMat);
  shirtLower.position.y = midLen * 0.52;
  shirtLower.castShadow = true;
  if (jacketStyle === 'none' || jacketStyle === 'field_vest' || jacketStyle === 'open_jacket') {
    addAnimeOutline(shirtLower, 1.028);
  }
  bones.spine.add(shirtLower);

  const shirtUpperGeo = new THREE.CylinderGeometry(
    props.shoulderHalfW * 0.89 * shirtChestScale,
    props.chestWidth * 0.96 * shirtChestScale,
    chestLen + 0.02,
    22
  );
  shirtUpperGeo.scale(1, 1, 0.65);
  const shirtUpper = new THREE.Mesh(shirtUpperGeo, shirtMat);
  shirtUpper.position.y = chestLen * 0.5;
  shirtUpper.castShadow = true;
  if (jacketStyle === 'none') addAnimeOutline(shirtUpper, 1.028);
  bones.chest.add(shirtUpper);

  // Shirt-specific chest/collar accents
  if (shirtStyle === 'mockneck') {
    const collar = new THREE.Mesh(
      new THREE.CylinderGeometry(
        isFemale ? 0.044 : 0.052,
        isFemale ? 0.049 : 0.057,
        0.054,
        18
      ),
      shirtShadeMat
    );
    collar.position.y = 0.024;
    addAnimeOutline(collar, 1.032);
    bones.neck.add(collar);

    const emblem = new THREE.Mesh(new THREE.OctahedronGeometry(0.015, 0), cyanGlowMat);
    emblem.scale.set(1, 1.2, 0.35);
    emblem.position.set(0, chestLen * 0.68, props.chestDepth * 0.68);
    bones.chest.add(emblem);
  } else if (shirtStyle === 'casual_shirt') {
    for (const sign of [-1, 1]) {
      const lapel = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.024, 0.024), whiteTrimMat);
      lapel.position.set(sign * 0.036, 0.014, 0.036);
      lapel.rotation.z = sign * -0.35;
      bones.neck.add(lapel);
    }
    const placket = new THREE.Mesh(
      new THREE.BoxGeometry(0.018, chestLen * 0.86, 0.008),
      shirtShadeMat
    );
    placket.position.set(0, chestLen * 0.45, props.chestDepth * 0.66);
    bones.chest.add(placket);
  } else if (shirtStyle === 'sportswear') {
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(props.chestWidth * 1.45, 0.038, props.chestDepth * 1.38),
      whiteTrimMat
    );
    stripe.position.set(0, chestLen * 0.52, 0.004);
    bones.chest.add(stripe);
  } else if (shirtStyle === 'trainer_tunic') {
    const sash = new THREE.Mesh(
      new THREE.BoxGeometry(0.044, chestLen * 1.22, props.chestDepth * 1.36),
      shirtShadeMat
    );
    sash.position.set(0, chestLen * 0.48, 0.004);
    sash.rotation.z = 0.58;
    bones.chest.add(sash);
  } else if (shirtStyle === 'hoodie') {
    const cowl = new THREE.Mesh(
      new THREE.TorusGeometry(isFemale ? 0.070 : 0.080, 0.025, 10, 20),
      shirtShadeMat
    );
    cowl.rotation.x = Math.PI * 0.46;
    cowl.position.set(0, chestLen * 0.94, -0.015);
    addAnimeOutline(cowl, 1.032);
    bones.chest.add(cowl);
  }

  // Shirt sleeves (suppressed cleanly when jacket sleeves cover arms)
  if (!hasJacketSleeves && shirtStyle !== 'sleeveless') {
    const isLongSleeve =
      shirtStyle === 'hoodie' || shirtStyle === 'mockneck' || shirtStyle === 'casual_shirt';
    const sleeveLen = isLongSleeve ? props.upperArmLen * 0.96 : props.upperArmLen * 0.52;
    for (const arm of [bones.leftArm, bones.rightArm]) {
      attachShoulderSleeveCap(arm.shoulder, props.upperArmR * 1.18, shirtMat);
      attachSleeveSegment(arm.shoulder, props.upperArmR * 1.18, props.upperArmR * 1.08, sleeveLen, shirtMat);
      if (isLongSleeve) {
        attachSleeveSegment(
          arm.elbow,
          props.forearmR * 1.18,
          props.forearmR * 0.92,
          props.forearmLen * 0.92,
          shirtMat
        );
      }
    }
  }

  // ==================== 2. JACKET / OUTERWEAR LAYER ====================
  if (jacketStyle !== 'none') {
    const isOpen = jacketStyle === 'open_jacket' || jacketStyle === 'long_coat';
    const isVest = jacketStyle === 'field_vest';

    if (isOpen) {
      // Open left & right jacket panels flanking center shirt so inner shirt remains visible
      for (const sign of [-1, 1]) {
        const panelW = props.chestWidth * 0.58;
        const frontPanel = new THREE.Mesh(
          new THREE.BoxGeometry(panelW, chestLen + midLen * 0.95, props.chestDepth * 0.72),
          jacketMat
        );
        frontPanel.position.set(
          sign * (props.chestWidth * 0.62),
          (chestLen - midLen * 0.78) * 0.5 + 0.02,
          0.028
        );
        frontPanel.castShadow = true;
        addAnimeOutline(frontPanel, 1.03);
        bones.chest.add(frontPanel);

        // Contrast lapel stripe
        const lapel = new THREE.Mesh(
          new THREE.BoxGeometry(0.024, chestLen + midLen * 0.85, 0.014),
          jacketShadeMat
        );
        lapel.position.set(
          sign * (props.chestWidth * 0.34),
          (chestLen - midLen * 0.78) * 0.5 + 0.03,
          props.chestDepth * 0.56
        );
        bones.chest.add(lapel);
      }
      // Structured back shell
      const backShell = new THREE.Mesh(
        new THREE.CylinderGeometry(
          props.shoulderHalfW * 0.96,
          props.waistWidth * 1.14,
          chestLen + midLen * 0.95,
          18,
          1,
          false,
          Math.PI * 0.65,
          Math.PI * 0.70
        ),
        jacketMat
      );
      backShell.scale.set(1, 1, 0.72);
      backShell.position.set(0, (chestLen - midLen * 0.78) * 0.5 + 0.02, -0.01);
      addAnimeOutline(backShell, 1.03);
      bones.chest.add(backShell);
    } else {
      // Closed jacket / bomber / vest / windbreaker torso shell
      const torsoWrap = new THREE.Mesh(
        new THREE.CylinderGeometry(
          props.shoulderHalfW * 0.96,
          props.waistWidth * 1.16,
          chestLen + midLen * 0.92,
          22
        ),
        jacketMat
      );
      torsoWrap.scale.set(1, 1, 0.72);
      torsoWrap.position.set(0, (chestLen - midLen * 0.78) * 0.5 + 0.018, 0);
      torsoWrap.castShadow = true;
      addAnimeOutline(torsoWrap, 1.03);
      bones.chest.add(torsoWrap);

      // Center zipper line
      const zip = new THREE.Mesh(
        new THREE.BoxGeometry(0.012, chestLen + midLen * 0.85, 0.012),
        createAccentMetalMaterial('#E2E8F0')
      );
      zip.position.set(0, (chestLen - midLen * 0.78) * 0.5 + 0.02, props.chestDepth * 0.76);
      bones.chest.add(zip);
    }

    // Popped high collar around neck
    const collarHeight = jacketStyle === 'long_coat' ? 0.075 : 0.052;
    const collarGeo = new THREE.CylinderGeometry(
      isFemale ? 0.072 : 0.082,
      isFemale ? 0.068 : 0.078,
      collarHeight,
      18,
      1,
      true,
      Math.PI * 0.28,
      Math.PI * 1.44
    );
    const jacketCollar = new THREE.Mesh(collarGeo, jacketShadeMat);
    jacketCollar.material.side = THREE.DoubleSide;
    jacketCollar.position.set(0, chestLen + collarHeight * 0.35, -0.004);
    bones.chest.add(jacketCollar);

    // Style-specific outerwear signatures
    if (jacketStyle === 'bomber_jacket') {
      const ribHem = new THREE.Mesh(
        new THREE.CylinderGeometry(props.waistWidth * 1.15, props.waistWidth * 1.10, 0.048, 20),
        darkTrimMat
      );
      ribHem.scale.set(1, 1, 0.72);
      ribHem.position.set(0, -midLen * 0.86, 0);
      bones.chest.add(ribHem);
    } else if (jacketStyle === 'windbreaker') {
      const chevron = new THREE.Mesh(
        new THREE.BoxGeometry(props.chestWidth * 1.72, 0.046, props.chestDepth * 1.46),
        whiteTrimMat
      );
      chevron.position.set(0, chestLen * 0.54, 0.005);
      bones.chest.add(chevron);
    } else if (jacketStyle === 'field_vest') {
      for (const sign of [-1, 1]) {
        const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.064, 0.022), jacketShadeMat);
        pocket.position.set(sign * props.chestWidth * 0.58, -0.02, props.chestDepth * 0.75);
        addAnimeOutline(pocket, 1.04);
        bones.chest.add(pocket);
      }
    } else if (jacketStyle === 'long_coat') {
      const coatPivot = new THREE.Group();
      coatPivot.name = 'coat_tail_spring_pivot';
      coatPivot.position.set(0, 0.02, 0);
      bones.hips.add(coatPivot);

      const skirtCoatGeo = new THREE.CylinderGeometry(
        props.hipWidth * 1.16,
        props.hipWidth * 1.48,
        0.52,
        22,
        1,
        true,
        Math.PI * 0.35,
        Math.PI * 1.30
      );
      const skirtCoat = new THREE.Mesh(skirtCoatGeo, jacketMat);
      skirtCoat.material.side = THREE.DoubleSide;
      skirtCoat.scale.set(1, 1, 0.74);
      skirtCoat.position.y = -0.25;
      coatPivot.add(skirtCoat);
      springs.push({ node: coatPivot, ampX: 0.035, ampZ: 0.015, baseX: 0 });
    }

    // Jacket Sleeves & Cuffs
    if (!isVest) {
      const cuffMat = jacketStyle === 'bomber_jacket' ? darkTrimMat : jacketShadeMat;
      for (const arm of [bones.leftArm, bones.rightArm]) {
        attachShoulderSleeveCap(arm.shoulder, props.upperArmR * 1.32, jacketMat);
        attachSleeveSegment(
          arm.shoulder,
          props.upperArmR * 1.34,
          props.upperArmR * 1.24,
          props.upperArmLen * 0.98,
          jacketMat
        );
        const forearmLenRatio = jacketStyle === 'open_jacket' ? 0.74 : 0.92;
        attachSleeveSegment(
          arm.elbow,
          props.forearmR * 1.34,
          props.forearmR * 1.12,
          props.forearmLen * forearmLenRatio,
          jacketMat
        );
        const cuff = new THREE.Mesh(
          new THREE.CylinderGeometry(props.forearmR * 1.16, props.forearmR * 1.12, 0.034, 16),
          cuffMat
        );
        cuff.position.y = -props.forearmLen * forearmLenRatio;
        addAnimeOutline(cuff, 1.036);
        arm.elbow.add(cuff);
      }
    }
  }

  // ==================== 3. PANTS / BOTTOMS LAYER ====================
  // Hip brief & belt buckle
  const waistBrief = new THREE.Mesh(
    new THREE.CylinderGeometry(props.waistWidth * 1.07, props.hipWidth * 1.08, 0.16, 20),
    pantsMat
  );
  waistBrief.scale.set(1, 1, 0.72);
  waistBrief.position.y = 0.01;
  addAnimeOutline(waistBrief, 1.028);
  bones.hips.add(waistBrief);

  const belt = new THREE.Mesh(
    new THREE.CylinderGeometry(props.waistWidth * 1.09, props.waistWidth * 1.09, 0.036, 20),
    darkTrimMat
  );
  belt.scale.set(1, 1, 0.73);
  belt.position.y = 0.072;
  bones.hips.add(belt);

  const buckle = new THREE.Mesh(
    new THREE.BoxGeometry(0.042, 0.038, 0.018),
    createAccentMetalMaterial('#CBD5E1')
  );
  buckle.position.set(0, 0.072, props.waistWidth * 0.74);
  bones.hips.add(buckle);

  if (pantsStyle === 'ace_bottoms') {
    // Pleated Trainer Skirt over fitted sleek leggings
    const skirt = new THREE.Mesh(
      new THREE.CylinderGeometry(props.hipWidth * 1.08, props.hipWidth * 1.44, 0.25, 24),
      pantsMat
    );
    skirt.scale.set(1, 1, 0.76);
    skirt.position.y = -0.10;
    skirt.castShadow = true;
    addAnimeOutline(skirt, 1.028);
    bones.hips.add(skirt);

    const skirtStripe = new THREE.Mesh(
      new THREE.CylinderGeometry(props.hipWidth * 1.41, props.hipWidth * 1.46, 0.022, 24),
      whiteTrimMat
    );
    skirtStripe.scale.set(1, 1, 0.76);
    skirtStripe.position.y = -0.205;
    bones.hips.add(skirtStripe);
  }

  for (const side of ['left', 'right']) {
    const leg = side === 'left' ? bones.leftLeg : bones.rightLeg;
    const sign = side === 'left' ? 1 : -1;

    if (pantsStyle === 'shorts') {
      attachSleeveSegment(
        leg.hipJoint,
        props.thighR * 1.18,
        props.thighR * 1.08,
        props.thighLen * 0.72,
        pantsMat
      );
    } else if (pantsStyle === 'ace_bottoms') {
      // Sleek matte dark leggings beneath skirt
      attachSleeveSegment(
        leg.hipJoint,
        props.thighR * 1.05,
        props.thighR * 0.84,
        props.thighLen,
        darkTrimMat
      );
      attachSleeveSegment(
        leg.knee,
        props.calfR * 1.08,
        props.calfR * 0.76,
        props.shinLen * 0.94,
        darkTrimMat
      );
    } else {
      const bagginess = pantsStyle === 'cargo_pants' ? 1.24 : pantsStyle === 'jeans' ? 1.10 : 1.16;
      attachSleeveSegment(
        leg.hipJoint,
        props.thighR * bagginess,
        props.thighR * (bagginess * 0.88),
        props.thighLen * 1.02,
        pantsMat
      );
      attachSleeveSegment(
        leg.knee,
        props.calfR * (bagginess * 0.98),
        props.calfR * (bagginess * 0.78),
        props.shinLen * 0.92,
        pantsMat
      );

      if (pantsStyle === 'cargo_pants') {
        const cargoPocket = new THREE.Mesh(
          new THREE.BoxGeometry(0.032, 0.095, 0.075),
          pantsShadeMat
        );
        cargoPocket.position.set(sign * (props.thighR * bagginess + 0.008), -props.thighLen * 0.56, 0.006);
        addAnimeOutline(cargoPocket, 1.04);
        leg.hipJoint.add(cargoPocket);
      } else if (pantsStyle === 'sports_trousers') {
        const trackStripe = new THREE.Mesh(
          new THREE.BoxGeometry(0.012, props.thighLen * 0.95, 0.018),
          whiteTrimMat
        );
        trackStripe.position.set(sign * (props.thighR * 1.14), -props.thighLen * 0.5, 0);
        leg.hipJoint.add(trackStripe);
      }
    }
  }

  // ==================== 4. FOOTWEAR LAYER ====================
  for (const side of ['left', 'right']) {
    const leg = side === 'left' ? bones.leftLeg : bones.rightLeg;
    const footPivot = leg.foot;
    const bootHeight =
      shoesStyle === 'boots' ? 0.19 : shoesStyle === 'cyber_hitops' ? 0.14 : 0.075;

    const footGroup = new THREE.Group();
    footGroup.name = `${side}_shoe_${shoesStyle}`;
    footPivot.add(footGroup);

    // Sculpted athletic sneaker / boot sole resting cleanly above ground
    const soleMat = shoesStyle === 'boots' ? darkTrimMat : whiteTrimMat;
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.092, 0.028, 0.215), soleMat);
    sole.position.set(0, -0.068, 0.044);
    sole.castShadow = true;
    addAnimeOutline(sole, 1.036);
    footGroup.add(sole);

    // Vamp & toe box
    const vamp = new THREE.Mesh(new THREE.BoxGeometry(0.086, 0.052, 0.185), shoeMat);
    vamp.position.set(0, -0.036, 0.040);
    vamp.castShadow = true;
    addAnimeOutline(vamp, 1.036);
    footGroup.add(vamp);

    const toeCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.043, 12, 10),
      shoesStyle === 'casual_footwear' ? shoeMat : whiteTrimMat
    );
    toeCap.scale.set(1.0, 0.65, 1.15);
    toeCap.position.set(0, -0.042, 0.118);
    addAnimeOutline(toeCap, 1.04);
    footGroup.add(toeCap);

    // Ankle cuff / shaft
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(props.calfR * 0.96, 0.046, bootHeight, 16),
      shoeMat
    );
    shaft.position.set(0, -0.018 + bootHeight * 0.5, 0.002);
    shaft.castShadow = true;
    addAnimeOutline(shaft, 1.035);
    footGroup.add(shaft);

    if (shoesStyle === 'cyber_hitops') {
      const strap = new THREE.Mesh(
        new THREE.CylinderGeometry(props.calfR * 1.01, props.calfR * 1.01, 0.022, 16),
        cyanGlowMat
      );
      strap.position.set(0, bootHeight * 0.68, 0.004);
      footGroup.add(strap);
    } else if (shoesStyle === 'boots') {
      const buckleBar = new THREE.Mesh(
        new THREE.BoxGeometry(0.096, 0.018, 0.096),
        createAccentMetalMaterial('#94A3B8')
      );
      buckleBar.position.set(0, bootHeight * 0.58, 0.005);
      footGroup.add(buckleBar);
    }
  }

  return { springs };
}
