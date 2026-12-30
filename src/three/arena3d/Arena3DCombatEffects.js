import * as THREE from 'three';
import { length2DTo3D, world2DTo3D } from './Arena3DCoordinateMap.js';
import { resolveMove3DAnimationProfile } from '../moveAnimations/MoveAnimationRegistry.js';
import {
  buildMoveArenaEffectVisual,
  buildMoveProjectileOrBeamMesh,
} from '../moveAnimations/MoveVfxFactories.js';
import { SharedMoveAnimationDirector } from '../moveAnimations/MoveAnimationEngine.js';
import { enableBloomLayer } from '../../lib/renderChain.ts';
import { playSfx } from '../../lib/audioEngine.ts';
import {
  createPsychicPlasmaMaterial,
  createWindVortexMaterial,
} from './Arena3DShaders.ts';
import {
  createVaporConeGeometry,
  getAnamorphicStreakTexture,
} from './StadiumDepthKit.ts';

const SCRATCH_UP_VEC = new THREE.Vector3(0, 1, 0);
const SCRATCH_CLASH_A = new THREE.Vector3();
const SCRATCH_CLASH_B = new THREE.Vector3();
const SCRATCH_CLASH_MID = new THREE.Vector3();

const WIND_VORTEX_TYPES = new Set(['flying', 'water', 'ice']);
const WIND_VORTEX_SLUGS = ['aeroblast', 'air-slash', 'hurricane', 'gust', 'twister', 'razor-wind', 'whirlpool', 'hydro', 'blizzard'];
const PSYCHIC_TORRENT_TYPES = new Set(['psychic', 'ghost', 'dark', 'poison', 'fairy', 'dragon', 'electric']);
const PSYCHIC_TORRENT_SLUGS = ['psystrike', 'psybeam', 'psychic', 'psyshock', 'shadow-ball', 'future-sight', 'dark-pulse', 'thunder'];

function classifyCinematicProjectileStyle(proj, profile) {
  const slug = String(proj?.move?.name || profile?.slug || '').toLowerCase().replace(/\s+/g, '-');
  const moveType = String(proj?.move?.type_name || proj?.move?.type || profile?.type || '').toLowerCase();

  if (WIND_VORTEX_SLUGS.some((k) => slug.includes(k)) || WIND_VORTEX_TYPES.has(moveType)) {
    return 'wind_vortex';
  }
  if (PSYCHIC_TORRENT_SLUGS.some((k) => slug.includes(k)) || PSYCHIC_TORRENT_TYPES.has(moveType)) {
    return 'psychic_torrent';
  }
  return 'standard';
}

/**
 * A. Aeroblast / Air Slash Swirling Conical Wind Cyclone Vortex
 * Tapered swirling cone + inner velocity core + expanding translucent shockwave rings
 * + spiral-bound THREE.Points particle stream (Layer 1 Selective Bloom).
 */
function buildWindVortexVisual(radius, particleCount = 120) {
  const group = new THREE.Group();
  const safeR = Math.max(0.32, radius);
  const coneLen = 3.85;

  const outerMat = createWindVortexMaterial('#00f0ff', '#2dd4bf', '#e0faff');
  const outerCone = new THREE.Mesh(
    new THREE.ConeGeometry(safeR * 2.1, coneLen, 22, 6, true),
    outerMat
  );
  // Tip trails behind projectile, wide swirling mouth opens forward along +Z
  outerCone.rotation.x = -Math.PI / 2;
  group.add(outerCone);

  const innerMat = createWindVortexMaterial('#38bdf8', '#06b6d4', '#ffffff');
  const innerCone = new THREE.Mesh(
    new THREE.ConeGeometry(safeR * 1.15, coneLen * 0.88, 16, 4, true),
    innerMat
  );
  innerCone.rotation.x = -Math.PI / 2;
  group.add(innerCone);

  // Expanding translucent shockwave rings pulsing along vortex axis
  const rings = [];
  for (let i = 0; i < 4; i += 1) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(safeR * (0.85 + i * 0.42), safeR * 0.085, 8, 28),
      new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? '#67e8f9' : '#e0faff',
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    ring.position.z = -1.45 + i * 0.92;
    group.add(ring);
    rings.push({ mesh: ring, baseZ: ring.position.z, phase: i * 0.25 });
  }

  // Spiral-bound expanding wind particles
  const pCount = Math.max(24, Math.min(360, Number(particleCount) || 120));
  const pPos = new Float32Array(pCount * 3);
  const pSeeds = new Float32Array(pCount * 3); // [angle, t, radialOffset]
  for (let i = 0; i < pCount; i += 1) {
    const ang = (i / pCount) * Math.PI * 10;
    const t = i / pCount;
    const rad = safeR * (0.35 + t * 1.85);
    pPos[i * 3] = Math.cos(ang) * rad;
    pPos[i * 3 + 1] = Math.sin(ang) * rad;
    pPos[i * 3 + 2] = -coneLen * 0.5 + t * coneLen;
    pSeeds[i * 3] = ang;
    pSeeds[i * 3 + 1] = t;
    pSeeds[i * 3 + 2] = 0.75 + Math.random() * 0.5;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  const pMat = new THREE.PointsMaterial({
    color: '#a5f3fc',
    size: 0.16,
    transparent: true,
    opacity: 0.88,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const points = new THREE.Points(pGeo, pMat);
  group.add(points);

  enableBloomLayer(group, true);

  group.userData.animKind = 'wind_vortex';
  group.userData.shaders = [outerMat, innerMat];
  group.userData.vortexRings = rings;
  group.userData.spiralPoints = { geo: pGeo, seeds: pSeeds, count: pCount, coneLen, safeR };
  return group;
}

/**
 * B. Psystrike / Psychic Torrent Converging Plasma Ribbons, Faceted Rings & Orb Swarm
 * Deep magenta, violet & electric purple crackling energy (Layer 1 Selective Bloom).
 */
function buildPsychicTorrentVisual(radius, particleCount = 120) {
  const group = new THREE.Group();
  const safeR = Math.max(0.32, radius);
  const beamLen = 3.7;

  const plasmaMat = createPsychicPlasmaMaterial('#d946ef', '#7c3aed', '#fdf4ff');
  const coreBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(safeR * 0.82, safeR * 1.38, beamLen, 18, 6, true),
    plasmaMat
  );
  coreBeam.rotation.x = Math.PI / 2;
  group.add(coreBeam);

  // Secondary braided plasma energy ribbon
  const ribbonMat = createPsychicPlasmaMaterial('#f472b6', '#9333ea', '#ffffff');
  const ribbonMesh = new THREE.Mesh(
    new THREE.ConeGeometry(safeR * 1.75, beamLen * 0.94, 14, 5, true),
    ribbonMat
  );
  ribbonMesh.rotation.x = -Math.PI / 2;
  group.add(ribbonMesh);

  // Faceted hexagonal geometric energy rings
  const hexRings = [];
  for (let i = 0; i < 3; i += 1) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(safeR * (1.1 + i * 0.32), safeR * 0.08, 4, 6),
      new THREE.MeshBasicMaterial({
        color: i === 1 ? '#f5d0fe' : '#c084fc',
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    ring.position.z = -1.1 + i * 1.05;
    group.add(ring);
    hexRings.push(ring);
  }

  // Swarming floating purple energy spheres with additive bloom
  const orbs = [];
  const orbGeo = new THREE.SphereGeometry(safeR * 0.28, 10, 10);
  const orbMatA = new THREE.MeshBasicMaterial({
    color: '#e879f9',
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const orbMatB = new THREE.MeshBasicMaterial({
    color: '#ffffff',
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  for (let i = 0; i < 6; i += 1) {
    const orb = new THREE.Mesh(orbGeo, i % 2 === 0 ? orbMatA : orbMatB);
    group.add(orb);
    orbs.push({ mesh: orb, phase: (i / 6) * Math.PI * 2, zOff: -1.3 + i * 0.52 });
  }

  // Crackling plasma sparks
  const pCount = Math.max(20, Math.min(280, Math.round((Number(particleCount) || 120) * 0.85)));
  const pPos = new Float32Array(pCount * 3);
  const pSeeds = new Float32Array(pCount * 3);
  for (let i = 0; i < pCount; i += 1) {
    const ang = Math.random() * Math.PI * 2;
    const t = Math.random();
    pSeeds[i * 3] = ang;
    pSeeds[i * 3 + 1] = t;
    pSeeds[i * 3 + 2] = 0.5 + Math.random() * 0.9;
    pPos[i * 3] = Math.cos(ang) * safeR * 1.2;
    pPos[i * 3 + 1] = Math.sin(ang) * safeR * 1.2;
    pPos[i * 3 + 2] = -beamLen * 0.5 + t * beamLen;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  const points = new THREE.Points(
    pGeo,
    new THREE.PointsMaterial({
      color: '#f0abfc',
      size: 0.16,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  group.add(points);

  enableBloomLayer(group, true);

  group.userData.animKind = 'psychic_torrent';
  group.userData.shaders = [plasmaMat, ribbonMat];
  group.userData.hexRings = hexRings;
  group.userData.orbs = orbs;
  group.userData.safeR = safeR;
  group.userData.spiralPoints = { geo: pGeo, seeds: pSeeds, count: pCount, coneLen: beamLen, safeR };
  return group;
}

/**
 * C. High-Intensity Real-Time Center Beam Collision & Clash Explosion Burst
 * Blinding white-cyan-purple core sphere, radial expanding shockwave rings,
 * connecting dual clash beams, and heavy additive spark emitter.
 */
function createCenterBeamClashBurst({ origin, posA, posB, sparkCount = 480 }) {
  const group = new THREE.Group();
  group.name = 'arena3d_beam_clash_burst';
  group.position.copy(origin);

  // 1. Blinding white-cyan-purple core sphere + chromatic halo
  const coreMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.95, 22, 18),
    new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const cyanHalo = new THREE.Mesh(
    new THREE.SphereGeometry(1.55, 18, 14),
    new THREE.MeshBasicMaterial({
      color: '#22d3ee',
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const violetHalo = new THREE.Mesh(
    new THREE.SphereGeometry(1.92, 18, 14),
    new THREE.MeshBasicMaterial({
      color: '#d946ef',
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  group.add(coreMesh, cyanHalo, violetHalo);

  // 2. Radial Expanding Planar & Vertical Shockwave Rings
  // + Restrained Anamorphic Horizontal Lens Streak (signature clash highlight, zero whiteout)
  const anamorphicTex = getAnamorphicStreakTexture();
  let anamorphicStreak = null;
  if (anamorphicTex) {
    const streakMat = new THREE.SpriteMaterial({
      map: anamorphicTex,
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.64,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    anamorphicStreak = new THREE.Sprite(streakMat);
    anamorphicStreak.name = 'arena3d_anamorphic_streak';
    anamorphicStreak.scale.set(9.2, 0.85, 1);
    group.add(anamorphicStreak);
  }
  const shockRings = [];
  const ringConfigs = [
    { color: '#ffffff', rotX: Math.PI / 2, rotY: 0, maxScale: 6.2 },
    { color: '#22d3ee', rotX: 0, rotY: 0, maxScale: 5.4 },
    { color: '#e879f9', rotX: 0, rotY: Math.PI / 2, maxScale: 5.2 },
    { color: '#fde047', rotX: Math.PI / 2, rotY: 0.4, maxScale: 7.4 },
  ];
  for (const rc of ringConfigs) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.72, 36),
      new THREE.MeshBasicMaterial({
        color: rc.color,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    ring.rotation.set(rc.rotX, rc.rotY, 0);
    group.add(ring);
    shockRings.push({ mesh: ring, maxScale: rc.maxScale });
  }

  // 3. Connecting Push-Moment Energy Beams from Fighter A (Cyan) & Fighter B (Magenta)
  const buildTetherBeam = (targetWorld, mat) => {
    const localTarget = targetWorld.clone().sub(origin);
    const dist = Math.max(0.6, localTarget.length());
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.78, dist, 14, 4, true), mat);
    mesh.position.copy(localTarget).multiplyScalar(0.5);
    const dir = localTarget.clone().normalize();
    mesh.quaternion.setFromUnitVectors(SCRATCH_UP_VEC, dir);
    group.add(mesh);
    return mesh;
  };
  const tetherMatA = createWindVortexMaterial('#00f0ff', '#2dd4bf', '#ffffff');
  const tetherMatB = createPsychicPlasmaMaterial('#e879f9', '#7c3aed', '#ffffff');
  const beamA = posA ? buildTetherBeam(posA, tetherMatA) : null;
  const beamB = posB ? buildTetherBeam(posB, tetherMatB) : null;

  // 4. Explosive Spark & Ember Particle Emitter (90 on LOW -> 900 on ULTRA)
  const count = Math.max(60, Math.min(1200, Number(sparkCount) || 320));
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const velocities = new Float32Array(count * 3);

  const cWhite = new THREE.Color('#ffffff');
  const cCyan = new THREE.Color('#22d3ee');
  const cMagenta = new THREE.Color('#e879f9');
  const cGold = new THREE.Color('#fde047');

  for (let i = 0; i < count; i += 1) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    const speed = 3.2 + Math.random() * 11.5;
    velocities[i * 3] = Math.sin(phi) * Math.cos(theta) * speed;
    velocities[i * 3 + 1] = Math.abs(Math.cos(phi)) * speed * 0.85 + 0.8;
    velocities[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * speed;

    const palettePick = i % 4 === 0 ? cWhite : i % 4 === 1 ? cCyan : i % 4 === 2 ? cMagenta : cGold;
    colors[i * 3] = palettePick.r;
    colors[i * 3 + 1] = palettePick.g;
    colors[i * 3 + 2] = palettePick.b;
  }

  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  sparkGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const sparkMat = new THREE.PointsMaterial({
    size: 0.24,
    vertexColors: true,
    transparent: true,
    opacity: 0.96,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sparks = new THREE.Points(sparkGeo, sparkMat);
  group.add(sparks);

  enableBloomLayer(group, true);

  return {
    group,
    ageSec: 0,
    durationSec: 0.95,
    update(dtSec, elapsedSec) {
      this.ageSec += dtSec;
      const t = Math.min(1, this.ageSec / this.durationSec);
      const fade = t < 0.65 ? 1 : Math.max(0, 1 - (t - 0.65) / 0.35);

      tetherMatA.uniforms.uTime.value = elapsedSec;
      tetherMatB.uniforms.uTime.value = elapsedSec;
      tetherMatA.uniforms.uOpacity.value = 0.9 * fade;
      tetherMatB.uniforms.uOpacity.value = 0.9 * fade;

      const corePulse = (0.95 + Math.sin(elapsedSec * 42) * 0.24) * (1.15 - t * 0.35);
      coreMesh.scale.setScalar(Math.max(0.05, corePulse));
      coreMesh.material.opacity = 0.96 * fade;
      cyanHalo.scale.setScalar(Math.max(0.1, corePulse * 1.32));
      cyanHalo.material.opacity = 0.58 * fade;
      violetHalo.scale.setScalar(Math.max(0.1, corePulse * 1.56));
      violetHalo.material.opacity = 0.42 * fade;

      if (beamA) beamA.visible = t < 0.78;
      if (beamB) beamB.visible = t < 0.78;

      for (let i = 0; i < shockRings.length; i += 1) {
        const sr = shockRings[i];
        const eased = 1 - Math.pow(1 - t, 3);
        sr.mesh.scale.setScalar(0.5 + eased * sr.maxScale);
        sr.mesh.material.opacity = Math.max(0, (1 - t) * 0.9);
      }

      const posAttr = sparkGeo.attributes.position;
      const drag = Math.max(0.86, 1 - dtSec * 1.6);
      for (let i = 0; i < count; i += 1) {
        velocities[i * 3] *= drag;
        velocities[i * 3 + 1] = velocities[i * 3 + 1] * drag - 4.8 * dtSec;
        velocities[i * 3 + 2] *= drag;

        const nx = posAttr.getX(i) + velocities[i * 3] * dtSec;
        const ny = Math.max(-origin.y + 0.05, posAttr.getY(i) + velocities[i * 3 + 1] * dtSec);
        const nz = posAttr.getZ(i) + velocities[i * 3 + 2] * dtSec;
        posAttr.setXYZ(i, nx, ny, nz);
      }
      posAttr.needsUpdate = true;
      if (anamorphicStreak) {
        const easeOut = 1 - Math.pow(1 - Math.min(1, this.ageSec / this.durationSec), 3);
        anamorphicStreak.scale.set(6.5 + easeOut * 6.8, 0.9 * (1 - (this.ageSec / this.durationSec) * 0.45), 1);
        anamorphicStreak.material.opacity = Math.max(0, 0.64 * Math.pow(fade, 1.35));
      }
      sparkMat.opacity = Math.max(0, fade * 0.96);

      return this.ageSec < this.durationSec;
    },
    dispose() {
      if (anamorphicStreak) anamorphicStreak.material.dispose();
      sparkGeo.dispose();
      sparkMat.dispose();
      tetherMatA.dispose();
      tetherMatB.dispose();
    },
  };
}

/**
 * Real-time 3D Move Animation & VFX System powered by custom WebGL ShaderMaterials
 * (Aeroblast/Air Slash wind cyclones, Psystrike plasma torrents, real-time center
 * beam clashes with explosive sparks & screen shake) plus MoveAnimationRegistry.
 */
export class Arena3DCombatEffects {
  constructor(scene, qualityCfg = null) {
    this.scene = scene;
    this.qualityCfg = qualityCfg || {};
    this.particleScale = qualityCfg?.particleScale ?? 1.0;
    this.root = new THREE.Group();
    this.root.name = 'arena3d_combat_vfx';
    this.scene.add(this.root);

    this.director = new SharedMoveAnimationDirector(scene);
    this.projGroups = new Map(); // proj.id -> THREE.Group
    this.effectEntries = new Map(); // fx.id -> { group, update }
    this.activeClashes = [];
    this.lastClashAtSec = -10;
    this.clashShakeMs = 0;
    this.clashShakeIntensity = 0;

    this.statusAuras = {
      A: this.createStatusAuraGroup(),
      B: this.createStatusAuraGroup(),
    };
    this.root.add(this.statusAuras.A.group, this.statusAuras.B.group);
  }

  setQuality(qualityCfg) {
    this.qualityCfg = qualityCfg || {};
    this.particleScale = qualityCfg?.particleScale ?? 1.0;
  }

  createStatusAuraGroup() {
    const group = new THREE.Group();
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.75, 0.92, 28),
      new THREE.MeshBasicMaterial({
        color: 0xf97316,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.05;
    group.add(ring);

    const orbCount = 4;
    const orbs = [];
    const orbGeo = new THREE.SphereGeometry(0.11, 8, 8);
    for (let i = 0; i < orbCount; i += 1) {
      const mesh = new THREE.Mesh(
        orbGeo,
        new THREE.MeshBasicMaterial({ color: 0xfb923c, transparent: true, opacity: 0.85 })
      );
      group.add(mesh);
      orbs.push(mesh);
    }
    enableBloomLayer(group, true);
    group.visible = false;
    return { group, ring, orbs };
  }

  createProjectileVisual(proj) {
    const profile = proj.moveProfile || resolveMove3DAnimationProfile(proj.move);
    const r = Math.max(0.28, length2DTo3D(proj.radius || 18));
    const style = classifyCinematicProjectileStyle(proj, profile);

    let group;
    if (style === 'wind_vortex') {
      group = buildWindVortexVisual(r, this.qualityCfg?.vortexParticleCount ?? 120);
    } else if (style === 'psychic_torrent') {
      group = buildPsychicTorrentVisual(r, this.qualityCfg?.vortexParticleCount ?? 120);
    } else {
      group = buildMoveProjectileOrBeamMesh(profile, r);
      enableBloomLayer(group, true);
    }

    // Attach translucent aerodynamic Mach vapor cone on heavy / signature projectiles
    const isHeavyMove = Number(proj?.move?.power || 0) >= 80 || Boolean(proj?.isUltimate);
    if (isHeavyMove) {
      const vaporMat = new THREE.MeshBasicMaterial({
        color: profile?.primaryColor || '#bae6fd',
        transparent: true,
        opacity: 0.34,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const vaporCone = new THREE.Mesh(createVaporConeGeometry(r * 1.65, r * 2.4), vaporMat);
      vaporCone.name = 'arena3d_vapor_cone';
      vaporCone.position.z = -r * 0.8;
      group.add(vaporCone);
      group.userData.vaporCone = vaporCone;
    }

    const yaw = Math.atan2(proj.vx || 0, proj.vy || 0);
    group.rotation.y = yaw;
    return { group, profile };
  }

  createEffectVisual(fx) {
    const pos = world2DTo3D(fx.x, fx.y, 0.04);
    const radius3d = Math.max(0.75, length2DTo3D(fx.radius || 48));
    const fxObj = buildMoveArenaEffectVisual(fx, radius3d);
    fxObj.group.position.set(pos.x, pos.y, pos.z);
    enableBloomLayer(fxObj.group, true);
    return fxObj;
  }

  triggerBeamClash(origin, posA, posB, elapsedSec) {
    if (elapsedSec - this.lastClashAtSec < 1.05) return;
    this.lastClashAtSec = elapsedSec;

    const burst = createCenterBeamClashBurst({
      origin,
      posA,
      posB,
      sparkCount: this.qualityCfg?.clashSparkCount ?? 360,
    });
    this.root.add(burst.group);
    this.activeClashes.push(burst);

    // Visceral clash screen shake + guard clash SFX (strictly SFX, zero BGM)
    this.clashShakeMs = 520;
    this.clashShakeIntensity = 6.2;
    playSfx('sfx-guard-clash', { forceGesture: true });
  }

  getClashCameraShake() {
    return {
      shakeMs: this.clashShakeMs,
      shakeIntensity: this.clashShakeIntensity,
    };
  }

  sync({
    projectiles = [],
    effects = [],
    fighterA = null,
    fighterB = null,
    midHeightA = 0.92,
    midHeightB = 0.92,
    elapsedSec = 0,
    dtSec = 0.016,
  }) {
    this.director.step(dtSec * 1000);

    if (this.clashShakeMs > 0) {
      this.clashShakeMs = Math.max(0, this.clashShakeMs - dtSec * 1000);
    }

    // 1. Move-Specific Cinematic 3D Projectiles, Wind Vortices & Psychic Torrents
    const activeProjIds = new Set();
    const projPositionsA = [];
    const projPositionsB = [];

    for (const proj of projectiles) {
      activeProjIds.add(proj.id);
      let group = this.projGroups.get(proj.id);
      if (!group) {
        const created = this.createProjectileVisual(proj);
        group = created.group;
        this.projGroups.set(proj.id, group);
        this.root.add(group);
        const launch3d = world2DTo3D(proj.x, proj.y, 0);
        this.director.onMoveExecuted({
          move: proj.move,
          targetPos: { x: launch3d.x, z: launch3d.z },
          sequenceId: proj.id,
        });
      }
      const launchHeight = proj.ownerSide === 'B' ? midHeightB : midHeightA;
      const p3 = world2DTo3D(proj.x, proj.y, Math.max(0.75, Math.min(1.5, launchHeight)));
      group.position.set(p3.x, p3.y + Math.sin(elapsedSec * 14) * 0.04, p3.z);

      if (proj.ownerSide === 'B') projPositionsB.push(group.position);
      else projPositionsA.push(group.position);

      // Update custom GLSL shaders & swirling particles
      if (group.userData.shaders) {
        for (let i = 0; i < group.userData.shaders.length; i += 1) {
          group.userData.shaders[i].uniforms.uTime.value = elapsedSec;
        }
      }

      if (group.userData.animKind === 'wind_vortex') {
        const rings = group.userData.vortexRings || [];
        for (let i = 0; i < rings.length; i += 1) {
          const r = rings[i];
          const cycle = (elapsedSec * 2.2 + r.phase) % 1;
          r.mesh.position.z = -1.6 + cycle * 3.4;
          r.mesh.scale.setScalar(0.55 + cycle * 1.15);
          r.mesh.rotation.z = elapsedSec * (i % 2 === 0 ? 8 : -8);
          r.mesh.material.opacity = Math.sin(cycle * Math.PI) * 0.85;
        }
        const sp = group.userData.spiralPoints;
        if (sp) {
          const posAttr = sp.geo.attributes.position;
          for (let i = 0; i < sp.count; i += 1) {
            const ang = sp.seeds[i * 3] + elapsedSec * 9.5;
            const t = (sp.seeds[i * 3 + 1] + elapsedSec * 1.45) % 1;
            const jitter = sp.seeds[i * 3 + 2];
            const rad = sp.safeR * (0.28 + t * 2.0) * jitter;
            posAttr.setXYZ(
              i,
              Math.cos(ang) * rad,
              Math.sin(ang) * rad,
              -sp.coneLen * 0.5 + t * sp.coneLen
            );
          }
          posAttr.needsUpdate = true;
        }
      } else if (group.userData.animKind === 'psychic_torrent') {
        const hexRings = group.userData.hexRings || [];
        for (let i = 0; i < hexRings.length; i += 1) {
          hexRings[i].rotation.z = elapsedSec * (i % 2 === 0 ? 6.5 : -7.5);
          hexRings[i].scale.setScalar(0.88 + Math.sin(elapsedSec * 16 + i) * 0.2);
        }
        const orbs = group.userData.orbs || [];
        const orbRad = (group.userData.safeR || 0.4) * 1.45;
        for (let i = 0; i < orbs.length; i += 1) {
          const o = orbs[i];
          const a = elapsedSec * 7.2 + o.phase;
          o.mesh.position.set(Math.cos(a) * orbRad, Math.sin(a) * orbRad, o.zOff);
          o.mesh.scale.setScalar(0.8 + Math.sin(elapsedSec * 20 + i) * 0.3);
        }
        const sp = group.userData.spiralPoints;
        if (sp) {
          const posAttr = sp.geo.attributes.position;
          for (let i = 0; i < sp.count; i += 1) {
            const ang = sp.seeds[i * 3] - elapsedSec * 11.0;
            const t = (sp.seeds[i * 3 + 1] + elapsedSec * 1.8) % 1;
            const rad = sp.safeR * (0.55 + Math.sin(t * Math.PI) * 1.35) * sp.seeds[i * 3 + 2];
            posAttr.setXYZ(
              i,
              Math.cos(ang) * rad,
              Math.sin(ang) * rad,
              -sp.coneLen * 0.5 + t * sp.coneLen
            );
          }
          posAttr.needsUpdate = true;
        }
      } else if (group.userData.ring) {
        group.userData.ring.rotation.x = elapsedSec * 8;
        group.userData.ring.rotation.y = elapsedSec * 6;
      } else if (group.userData.animKind === 'stream' && group.userData.animatedChildren) {
        const ch = group.userData.animatedChildren;
        for (let i = 0; i < ch.length; i += 1) {
          ch[i].position.y = Math.sin(elapsedSec * 18 + i) * 0.14;
          ch[i].scale.setScalar(0.85 + Math.sin(elapsedSec * 22 + i) * 0.25);
        }
      } else if (group.userData.animKind === 'cannon_rings' && group.userData.animatedChildren) {
        const ch = group.userData.animatedChildren;
        for (let i = 0; i < ch.length; i += 1) {
          ch[i].rotation.z = elapsedSec * (i % 2 === 0 ? 7 : -7);
          ch[i].scale.setScalar(0.92 + Math.sin(elapsedSec * 16 + i) * 0.15);
        }
      } else if (group.userData.animKind === 'lightning_flicker') {
        group.visible = Math.sin(elapsedSec * 58) > -0.6;
      }
    }
    for (const [id, group] of this.projGroups.entries()) {
      if (!activeProjIds.has(id)) {
        this.root.remove(group);
        this.projGroups.delete(id);
      }
    }

    // 2. Real-Time Opposing Beam Collision Detection -> Dramatic Center Clash Burst
    if (projPositionsA.length > 0 && projPositionsB.length > 0) {
      let clashOrigin = null;
      for (let i = 0; i < projPositionsA.length && !clashOrigin; i += 1) {
        for (let j = 0; j < projPositionsB.length; j += 1) {
          if (projPositionsA[i].distanceTo(projPositionsB[j]) <= 3.1) {
            clashOrigin = SCRATCH_CLASH_MID.copy(projPositionsA[i]).lerp(projPositionsB[j], 0.5);
            break;
          }
        }
      }
      if (clashOrigin) {
        const worldA = fighterA?.position
          ? world2DTo3D(fighterA.position.x, fighterA.position.y, midHeightA)
          : null;
        const worldB = fighterB?.position
          ? world2DTo3D(fighterB.position.x, fighterB.position.y, midHeightB)
          : null;
        this.triggerBeamClash(
          clashOrigin,
          worldA ? SCRATCH_CLASH_A.set(worldA.x, worldA.y, worldA.z) : null,
          worldB ? SCRATCH_CLASH_B.set(worldB.x, worldB.y, worldB.z) : null,
          elapsedSec
        );
      }
    }

    // Step active beam clash bursts
    for (let i = this.activeClashes.length - 1; i >= 0; i -= 1) {
      const clash = this.activeClashes[i];
      const alive = clash.update(dtSec, elapsedSec);
      if (!alive) {
        this.root.remove(clash.group);
        clash.dispose();
        this.activeClashes.splice(i, 1);
      }
    }

    // 3. Earthquakes, Sky Strikes, Vortex Storms, Physical Slashes, Status Orbits & Bursts
    const activeFxIds = new Set();
    for (const fx of effects) {
      activeFxIds.add(fx.id);
      let entry = this.effectEntries.get(fx.id);
      if (!entry) {
        entry = this.createEffectVisual(fx);
        this.effectEntries.set(fx.id, entry);
        this.root.add(entry.group);
        if (fx.moveProfile) {
          const target3d = world2DTo3D(fx.x, fx.y, 0);
          this.director.onMoveExecuted({
            move: { name: fx.moveProfile.slug, type_name: fx.moveType },
            targetPos: { x: target3d.x, z: target3d.z },
            sequenceId: fx.id,
          });
        }
      }
      entry.update(fx.ttlMs ?? 0, elapsedSec);
    }
    for (const [id, entry] of this.effectEntries.entries()) {
      if (!activeFxIds.has(id)) {
        this.root.remove(entry.group);
        this.effectEntries.delete(id);
      }
    }

    // 4. Persistent Status Condition Auras (Burn / Paralysis / Poison / Freeze / Sleep)
    for (const [side, unit] of [
      ['A', fighterA],
      ['B', fighterB],
    ]) {
      const aura = this.statusAuras[side];
      if (!unit || unit.fainted || !unit.status) {
        aura.group.visible = false;
        continue;
      }
      aura.group.visible = true;
      const uPos = world2DTo3D(unit.position?.x, unit.position?.y, 0);
      aura.group.position.set(uPos.x, 0, uPos.z);

      const statusHex =
        unit.status === 'burn'
          ? 0xf97316
          : unit.status === 'paralysis'
            ? 0xfacc15
            : unit.status === 'poison'
              ? 0xc084fc
              : unit.status === 'freeze'
                ? 0x67e8f9
                : 0x818cf8;
      aura.ring.material.color.setHex(statusHex);
      aura.ring.material.opacity = 0.45 + Math.sin(elapsedSec * 5) * 0.2;

      for (let i = 0; i < aura.orbs.length; i += 1) {
        const orb = aura.orbs[i];
        const a = elapsedSec * 3.2 + (i / aura.orbs.length) * Math.PI * 2;
        orb.material.color.setHex(statusHex);
        orb.position.set(
          Math.cos(a) * 0.85,
          0.55 + Math.sin(elapsedSec * 4 + i) * 0.28,
          Math.sin(a) * 0.85
        );
      }
    }
  }

  getCameraCue() {
    if (this.activeClashes.length > 0) return 'impact_focus';
    return this.director.activeCameraCue?.cue || 'standard';
  }

  dispose() {
    this.director.dispose();
    for (const clash of this.activeClashes) {
      this.root.remove(clash.group);
      clash.dispose();
    }
    this.activeClashes = [];
    this.scene.remove(this.root);
    this.projGroups.clear();
    this.effectEntries.clear();
  }
}
