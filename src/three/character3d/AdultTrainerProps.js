import * as THREE from 'three';
import {
  addAnimeOutline,
  createAccentMetalMaterial,
  createAnimeToonMaterial,
} from './AdultTrainerMaterials.js';
import { buildAdultBodyRig } from './AdultTrainerBodyRig.js';
import { attachHairAndFace } from './AdultTrainerHairAndFace.js';
import { attachTrainerWardrobe } from './AdultTrainerWardrobe.js';
import { resolveTrainerPalettes } from './AdultTrainerMaterials.js';
import { sanitizeCharacterConfig } from '../../character/characterValidation.js';

/**
 * Attaches all 5 independent accessory slots (`headwear`, `eyewear`, `neck`, `back`, `wrist`).
 */
export function attachTrainerAccessories(rig, config, palettes) {
  const { bones, props } = rig;
  const r = props.headRadius;
  const headCenterY = r * 1.02;
  const acc = config.accessories || {};
  const springs = [];

  const accentColor = palettes.outerwear.id !== 'none' ? palettes.outerwear.hex : '#EF4444';
  const accentMat = createAnimeToonMaterial(accentColor);
  const darkMat = createAnimeToonMaterial('#111827');
  const whiteMat = createAnimeToonMaterial('#F8FAFC');
  const cyanGlowMat = createAnimeToonMaterial('#20E6F0', {
    emissive: '#06B6D4',
    emissiveIntensity: 0.55,
  });
  const metalMat = createAccentMetalMaterial('#E2E8F0');

  // 1. HEADWEAR (`trainer_cap`, `knit_beanie`, `sport_visor`, `explorer_hat`)
  if (acc.headwear === 'trainer_cap') {
    const cap = new THREE.Group();
    cap.name = 'acc_headwear_trainer_cap';
    cap.position.set(0, headCenterY + r * 0.34, -0.006);
    cap.rotation.x = -0.10;

    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(r * 1.11, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.52),
      accentMat
    );
    dome.castShadow = true;
    addAnimeOutline(dome, 1.028);
    cap.add(dome);

    const frontFace = new THREE.Mesh(
      new THREE.SphereGeometry(r * 1.118, 16, 12, Math.PI * 0.25, Math.PI * 0.5, 0.15, 0.9),
      whiteMat
    );
    cap.add(frontFace);

    const pokeArc = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.005, 8, 16, Math.PI), cyanGlowMat);
    pokeArc.position.set(0, r * 0.36, r * 1.08);
    cap.add(pokeArc);

    const brim = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 1.14, r * 1.18, 0.012, 18, 1, false, -Math.PI * 0.36, Math.PI * 0.72),
      accentMat
    );
    brim.position.set(0, 0.004, r * 0.32);
    brim.rotation.x = 0.08;
    addAnimeOutline(brim, 1.035);
    cap.add(brim);

    bones.head.add(cap);
  } else if (acc.headwear === 'knit_beanie') {
    const beanie = new THREE.Group();
    beanie.name = 'acc_headwear_knit_beanie';
    beanie.position.set(0, headCenterY + r * 0.32, -0.01);
    const crown = new THREE.Mesh(
      new THREE.SphereGeometry(r * 1.13, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.55),
      accentMat
    );
    addAnimeOutline(crown, 1.03);
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(r * 1.12, 0.018, 10, 24), darkMat);
    cuff.rotation.x = Math.PI * 0.5;
    addAnimeOutline(cuff, 1.035);
    beanie.add(crown, cuff);
    bones.head.add(beanie);
  } else if (acc.headwear === 'sport_visor') {
    const visorGroup = new THREE.Group();
    visorGroup.name = 'acc_headwear_sport_visor';
    visorGroup.position.set(0, headCenterY + r * 0.26, 0);
    const band = new THREE.Mesh(new THREE.TorusGeometry(r * 1.10, 0.014, 10, 24), whiteMat);
    band.rotation.x = Math.PI * 0.5;
    const shield = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 1.24, r * 1.28, 0.012, 18, 1, false, -Math.PI * 0.36, Math.PI * 0.72),
      cyanGlowMat
    );
    shield.position.set(0, -0.002, r * 0.28);
    shield.rotation.x = 0.14;
    visorGroup.add(band, shield);
    bones.head.add(visorGroup);
  } else if (acc.headwear === 'explorer_hat') {
    const bucket = new THREE.Group();
    bucket.name = 'acc_headwear_explorer_hat';
    bucket.position.set(0, headCenterY + r * 0.42, -0.008);
    const crown = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 1.06, r * 1.14, 0.088, 22),
      darkMat
    );
    crown.position.y = 0.036;
    const brim = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 1.12, r * 1.48, 0.016, 24),
      accentMat
    );
    brim.position.y = -0.006;
    addAnimeOutline(crown, 1.028);
    addAnimeOutline(brim, 1.028);
    bucket.add(crown, brim);
    bones.head.add(bucket);
  }

  // 2. EYEWEAR (`round_glasses`, `arena_goggles`, `tactical_glasses`, `sport_sunglasses`)
  if (acc.eyewear && acc.eyewear !== 'none') {
    const eyeGroup = new THREE.Group();
    eyeGroup.name = `acc_eyewear_${acc.eyewear}`;
    const isForehead = acc.eyewear === 'arena_goggles';
    eyeGroup.position.set(
      0,
      isForehead ? headCenterY + r * 0.48 : headCenterY - 0.006,
      r * (isForehead ? 0.96 : 1.04)
    );
    if (isForehead) eyeGroup.rotation.x = -0.35;

    const frameMat =
      acc.eyewear === 'arena_goggles'
        ? accentMat
        : acc.eyewear === 'tactical_glasses'
          ? metalMat
          : darkMat;
    const lensMat = new THREE.MeshPhysicalMaterial({
      color:
        acc.eyewear === 'sport_sunglasses'
          ? '#090D16'
          : acc.eyewear === 'arena_goggles'
            ? '#38BDF8'
            : '#E0F2FE',
      transparent: true,
      opacity: acc.eyewear === 'sport_sunglasses' ? 0.86 : 0.42,
      roughness: 0.1,
      metalness: 0.35,
    });

    for (const sign of [-1, 1]) {
      const lx = sign * r * 0.36;
      if (acc.eyewear === 'sport_sunglasses') {
        const shade = new THREE.Mesh(new THREE.BoxGeometry(r * 0.44, r * 0.24, 0.012), lensMat);
        shade.position.x = lx;
        shade.rotation.y = sign * 0.18;
        eyeGroup.add(shade);
      } else {
        const rim = new THREE.Mesh(new THREE.TorusGeometry(r * 0.20, 0.0048, 8, 20), frameMat);
        rim.position.x = lx;
        rim.rotation.y = sign * 0.16;
        const lens = new THREE.Mesh(new THREE.CircleGeometry(r * 0.19, 18), lensMat);
        lens.position.x = lx;
        lens.rotation.y = sign * 0.16;
        eyeGroup.add(rim, lens);
      }
    }
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(r * 0.34, 0.006, 0.006), frameMat);
    eyeGroup.add(bridge);
    bones.head.add(eyeGroup);
  }

  // 3. NECKWEAR (`crimson_scarf`, `pendant`, `neckerchief`, `headphones`)
  if (acc.neck === 'crimson_scarf') {
    const scarfRing = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.022, 10, 22), accentMat);
    scarfRing.name = 'acc_neck_crimson_scarf';
    scarfRing.rotation.x = Math.PI * 0.48;
    scarfRing.position.set(0, 0.022, 0.005);
    addAnimeOutline(scarfRing, 1.032);
    bones.neck.add(scarfRing);

    const scarfPivot = new THREE.Group();
    scarfPivot.position.set(0.036, 0.012, 0.056);
    bones.neck.add(scarfPivot);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.18, 0.014), accentMat);
    tail.position.y = -0.085;
    tail.rotation.z = -0.14;
    addAnimeOutline(tail, 1.04);
    scarfPivot.add(tail);
    springs.push({ node: scarfPivot, ampX: 0.055, ampZ: 0.035, baseX: 0.06 });
  } else if (acc.neck === 'pendant') {
    const cord = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.0038, 8, 20), darkMat);
    cord.name = 'acc_neck_pendant';
    cord.rotation.x = Math.PI * 0.42;
    cord.position.set(0, 0.012, 0.008);
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.014, 0), cyanGlowMat);
    crystal.position.set(0, 0.165, props.chestDepth * 0.69);
    bones.neck.add(cord);
    bones.chest.add(crystal);
  } else if (acc.neck === 'neckerchief') {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.012, 8, 20), accentMat);
    ring.name = 'acc_neck_neckerchief';
    ring.rotation.x = Math.PI * 0.46;
    ring.position.set(0, 0.015, 0.006);
    const knot = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.075, 10), accentMat);
    knot.position.set(0, 0.16, props.chestDepth * 0.68);
    knot.rotation.x = Math.PI * 0.94;
    bones.neck.add(ring);
    bones.chest.add(knot);
  } else if (acc.neck === 'headphones') {
    const hpGroup = new THREE.Group();
    hpGroup.name = 'acc_neck_headphones';
    const arc = new THREE.Mesh(
      new THREE.TorusGeometry(0.068, 0.009, 8, 22, Math.PI * 1.25),
      darkMat
    );
    arc.rotation.x = Math.PI * 0.45;
    arc.rotation.z = -Math.PI * 0.125;
    arc.position.set(0, 0.015, -0.01);
    hpGroup.add(arc);
    for (const sign of [-1, 1]) {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.018, 14), darkMat);
      cup.rotation.z = Math.PI * 0.5;
      cup.position.set(sign * 0.065, 0.01, 0.025);
      const glow = new THREE.Mesh(new THREE.RingGeometry(0.012, 0.018, 14), cyanGlowMat);
      glow.rotation.y = sign * Math.PI * 0.5;
      glow.position.set(sign * 0.075, 0.01, 0.025);
      hpGroup.add(cup, glow);
    }
    bones.neck.add(hpGroup);
  }

  // 4. BACK GEAR (`field_backpack`, `compact_sling`, `champion_pack`)
  if (acc.back && acc.back !== 'none') {
    const backGroup = new THREE.Group();
    backGroup.name = `acc_back_${acc.back}`;
    backGroup.position.set(0, 0.09, -(props.chestDepth * 0.72 + 0.055));

    if (acc.back === 'field_backpack') {
      const pack = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.26, 0.11), darkMat);
      pack.castShadow = true;
      addAnimeOutline(pack, 1.03);
      const flap = new THREE.Mesh(new THREE.BoxGeometry(0.215, 0.08, 0.118), accentMat);
      flap.position.y = 0.095;
      addAnimeOutline(flap, 1.032);
      backGroup.add(pack, flap);
    } else if (acc.back === 'compact_sling') {
      const bag = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.21, 0.085), accentMat);
      bag.rotation.z = 0.28;
      bag.castShadow = true;
      addAnimeOutline(bag, 1.035);
      backGroup.add(bag);
    } else if (acc.back === 'champion_pack') {
      const core = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.068, 0.25, 16), darkMat);
      addAnimeOutline(core, 1.03);
      backGroup.add(core);
      for (const sign of [-1, 1]) {
        const wing = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.16, 0.025), cyanGlowMat);
        wing.position.set(sign * 0.11, 0.04, -0.02);
        wing.rotation.z = sign * -0.25;
        backGroup.add(wing);
      }
    }
    bones.chest.add(backGroup);
  }

  // 5. WRIST GEAR (`power_wristband`, `mega_bracelet`, `dual_gauntlet`)
  if (acc.wrist && acc.wrist !== 'none') {
    const wrists = acc.wrist === 'dual_gauntlet' ? [bones.leftArm, bones.rightArm] : [bones.leftArm];
    wrists.forEach((arm, idx) => {
      const cuff = new THREE.Mesh(
        new THREE.CylinderGeometry(
          props.forearmR * 1.15,
          props.forearmR * 1.10,
          acc.wrist === 'dual_gauntlet' ? 0.072 : 0.036,
          16
        ),
        acc.wrist === 'power_wristband' ? accentMat : darkMat
      );
      if (idx === 0) cuff.name = `acc_wrist_${acc.wrist}`;
      cuff.position.y = -props.forearmLen * 0.80;
      addAnimeOutline(cuff, 1.04);
      arm.elbow.add(cuff);

      if (acc.wrist === 'mega_bracelet') {
        const keystone = new THREE.Mesh(new THREE.OctahedronGeometry(0.015, 1), cyanGlowMat);
        keystone.position.set(0, -props.forearmLen * 0.80, props.forearmR * 1.24);
        arm.elbow.add(keystone);
      } else if (acc.wrist === 'dual_gauntlet') {
        const plate = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.048, 0.014), cyanGlowMat);
        plate.position.set(0, -props.forearmLen * 0.78, props.forearmR * 1.22);
        arm.elbow.add(plate);
      }
    });
  }

  return { springs };
}

/**
 * Master factory assembling a complete, 100% offline-safe Adult 3D Anime Trainer character
 * matching `characterCatalog.js` config, supporting continuous idle motion, secondary spring hair/gear,
 * natural eye blinks, and snappy equip showcase reactions.
 */
export function buildAdultTrainer3D(rawConfig = {}, options = {}) {
  const config = sanitizeCharacterConfig(rawConfig);
  const palettes = resolveTrainerPalettes(config);
  const rig = buildAdultBodyRig(config, palettes);
  const faceAndHair = attachHairAndFace(rig, config, palettes);
  const wardrobe = attachTrainerWardrobe(rig, config, palettes);
  const accessoryResult = attachTrainerAccessories(rig, config, palettes);

  const springNodes = [
    ...faceAndHair.hairSprings,
    ...wardrobe.springs,
    ...accessoryResult.springs,
  ];

  // Center pivot bottom strictly on y = 0 (shoes standing flush on pedestal)
  const wrapper = new THREE.Group();
  wrapper.name = `trainer_3d_character_${config.gender}`;
  wrapper.add(rig.root);

  wrapper.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(wrapper);
  const center = new THREE.Vector3();
  box.getCenter(center);

  rig.root.position.x -= center.x;
  rig.root.position.z -= center.z;
  rig.root.position.y -= box.min.y;

  // Apply target uniform height scaling (default 1.72m studio standard)
  const targetHeight = Number(options.targetHeight) || (config.gender === 'female' ? 1.69 : 1.74);
  const rawHeight = Math.max(0.5, box.max.y - box.min.y);
  const uniformScale = targetHeight / rawHeight;
  rig.root.scale.setScalar(uniformScale);
  wrapper.updateMatrixWorld(true);
  const groundedBox = new THREE.Box3().setFromObject(wrapper);
  rig.root.position.y -= groundedBox.min.y;

  const baseRootY = rig.root.position.y;
  const baseChestX = rig.bones.chest.rotation.x;
  const baseChestY = rig.bones.chest.rotation.y;
  const baseHeadY = rig.bones.head.rotation.y;
  const baseHeadX = rig.bones.head.rotation.x;
  const baseLeftArmZ = rig.bones.leftArm.shoulder.rotation.z;
  const baseRightArmZ = rig.bones.rightArm.shoulder.rotation.z;

  let nextBlinkAt = 2.4;
  let reactionElapsed = 99;
  let reactionDuration = 0.65;
  let reactionType = 'equip';

  return {
    group: wrapper,
    config,
    bones: rig.bones,
    isTrue3DModel: true,
    modelKind: 'adult_anime_3d',
    triggerEquipReaction(kind = 'equip') {
      reactionType = kind;
      reactionElapsed = 0;
    },
    update(time, dt = 0.016, reducedMotion = false) {
      if (reducedMotion) return;

      // Subtle breathing + gentle natural weight sway
      const breath = Math.sin(time * 2.0);
      const sway = Math.sin(time * 0.85);

      rig.bones.chest.rotation.x = baseChestX + breath * 0.016;
      rig.bones.hips.rotation.y = 0.08 + sway * 0.025;
      rig.bones.leftArm.shoulder.rotation.z = baseLeftArmZ + breath * 0.018;
      rig.bones.rightArm.shoulder.rotation.z = baseRightArmZ - breath * 0.018;

      let extraHeadX = breath * 0.012;
      let extraHeadY = sway * 0.045;
      let extraChestY = -sway * 0.015;
      let extraJumpY = 0;

      // Snappy Equip / Preset showcase reaction animation (confident nod + micro shoulder check)
      if (reactionElapsed < reactionDuration) {
        reactionElapsed += dt;
        const p = Math.min(1, reactionElapsed / reactionDuration);
        const bell = Math.sin(p * Math.PI);
        if (reactionType === 'preset' || reactionType === 'gender') {
          extraChestY += Math.sin(p * Math.PI * 2) * 0.16;
          extraJumpY = bell * 0.014;
        } else {
          extraHeadX += Math.sin(p * Math.PI * 2) * 0.11;
          extraHeadY += bell * 0.09;
          rig.bones.rightArm.shoulder.rotation.z = baseRightArmZ - bell * 0.12;
        }
      }

      rig.bones.head.rotation.x = baseHeadX + extraHeadX;
      rig.bones.head.rotation.y = baseHeadY + extraHeadY;
      rig.bones.chest.rotation.y = baseChestY + extraChestY;
      rig.root.position.y = baseRootY + extraJumpY;

      // Secondary hair / scarf / trench-coat spring sway
      for (const s of springNodes) {
        s.node.rotation.x = s.baseX + Math.sin(time * 2.1 + 0.6) * s.ampX;
        s.node.rotation.z = Math.cos(time * 1.4) * s.ampZ;
      }

      // Natural periodic eye blink (~0.15s quick close/open every ~3.2s)
      let blinkClosed = 0;
      if (time >= nextBlinkAt) {
        const age = time - nextBlinkAt;
        if (age <= 0.15) {
          blinkClosed = Math.sin((age / 0.15) * Math.PI);
        } else {
          nextBlinkAt = time + 2.8 + ((Math.sin(time * 9.7) + 1) * 1.1);
        }
      }
      for (const lid of faceAndHair.eyelids) {
        if (blinkClosed > 0.04) {
          lid.visible = true;
          lid.scale.y = blinkClosed;
        } else {
          lid.visible = false;
        }
      }
    },
  };
}
