/**
 * PokéRaid — Extraordinary 3D Attack, Explosion, Debris, Protect Dome & Floating Damage VFX
 *
 * Covers:
 * - Beams / Psychic / Energy (charge orb -> high-speed beam + helical arcs -> expanding impact dome + shockwave)
 * - Physical / Rush (dash streak + point-blank impact burst + dust ring)
 * - Ultimate / Boss Blasts (radiant beam / ground blast + fiery energy plumes + flying rock debris + scorch)
 * - Hexagonal Glowing Protect Energy Dome (shatters/deflects cleanly on hit)
 * - Floating 3D-projected physics damage numbers (`-189 HP`, `-420 HP CRIT`)
 * - Swirling Cyan-Gold Colossal-to-Normal Boss Shrink Aura
 *
 * Strictly disposes all geometries, materials, and textures on unmount.
 */

import * as THREE from 'three';
import { getGlowTexture } from './raidStadium3D.ts';
import { enableBloomLayer } from '../../lib/renderChain.ts';
import {
  createVaporConeGeometry,
  getAnamorphicStreakTexture,
} from '../../three/arena3d/StadiumDepthKit.ts';

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

interface TypeMoveVisual {
  group: THREE.Group;
  kind: 'sunsteel' | 'iron_head' | 'psychic' | 'fire' | 'water' | 'shadow' | 'dragon' | 'energy';
  t: number;
  dur: number;
  from: THREE.Vector3;
  to: THREE.Vector3;
  opScale: number;
  rings: THREE.Mesh[];
  mover: THREE.Object3D | null;
  mats: THREE.Material[];
  geos: THREE.BufferGeometry[];
}

interface BeamEffect {
  group: THREE.Group;
  coreMat: THREE.MeshBasicMaterial;
  outerMat: THREE.MeshBasicMaterial;
  helixMat: THREE.LineBasicMaterial;
  orbMat: THREE.SpriteMaterial;
  t: number;
  dur: number;
  isSoft: boolean;
}

interface ExplosionEffect {
  group: THREE.Group;
  domeMat: THREE.MeshBasicMaterial;
  ringMat: THREE.MeshBasicMaterial;
  flashMat: THREE.SpriteMaterial;
  anamorphicSprite: THREE.Sprite | null;
  anamorphicMat: THREE.SpriteMaterial | null;
  vaporCone: THREE.Mesh | null;
  vaporMat: THREE.MeshBasicMaterial | null;
  sparks: THREE.Points;
  sparkPos: Float32Array;
  sparkVel: Float32Array;
  sparkMat: THREE.PointsMaterial;
  debris: THREE.InstancedMesh | null;
  debrisVel: Float32Array | null;
  debrisPos: Float32Array | null;
  debrisRot: Float32Array | null;
  t: number;
  dur: number;
  maxScale: number;
}

interface FloatingDamageSprite {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  tex: THREE.CanvasTexture;
  vx: number;
  vy: number;
  vz: number;
  t: number;
  dur: number;
}

export class RaidCombatVfxManager {
  private beams: BeamEffect[] = [];
  private explosions: ExplosionEffect[] = [];
  private floaters: FloatingDamageSprite[] = [];
  private typeMoves: TypeMoveVisual[] = [];
  private shrinkGroup: THREE.Group;
  private shrinkRing1: THREE.Mesh;
  private shrinkRing2: THREE.Mesh;
  private shrinkRingMat: THREE.MeshBasicMaterial;
  private shrinkRingMat2: THREE.MeshBasicMaterial;
  private shrinkParticles: THREE.Points;
  private shrinkPos: Float32Array;
  private shrinkMat: THREE.PointsMaterial;
  private shrinkActive = false;

  // Shared geometries
  private cylGeo: THREE.CylinderGeometry;
  private sphereGeo: THREE.SphereGeometry;
  private ringGeo: THREE.RingGeometry;
  private rockGeo: THREE.DodecahedronGeometry;
  private dummy = new THREE.Object3D();
  private tmpDir = new THREE.Vector3();
  private tmpMid = new THREE.Vector3();
  private upVec = new THREE.Vector3(0, 1, 0);
  private quat = new THREE.Quaternion();

  constructor(private scene: THREE.Scene, private ultra: boolean, private reducedMotion: boolean) {
    this.cylGeo = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true);
    this.sphereGeo = new THREE.SphereGeometry(1, 18, 14);
    this.ringGeo = new THREE.RingGeometry(0.75, 1.0, 36);
    this.rockGeo = new THREE.DodecahedronGeometry(0.26, 0);

    // Swirling Cyan-Gold Boss Shrink Aura (Step B — Colossal-to-Normal Shrink)
    this.shrinkGroup = new THREE.Group();
    this.shrinkGroup.visible = false;
    this.shrinkRingMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.shrinkRingMat2 = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const torusGeo = new THREE.TorusGeometry(3.2, 0.14, 10, 48);
    this.shrinkRing1 = new THREE.Mesh(torusGeo, this.shrinkRingMat);
    this.shrinkRing1.rotation.x = Math.PI / 2;
    this.shrinkRing2 = new THREE.Mesh(torusGeo, this.shrinkRingMat2);
    this.shrinkRing2.rotation.x = Math.PI / 3;
    this.shrinkGroup.add(this.shrinkRing1, this.shrinkRing2);

    const pCount = ultra ? 90 : 40;
    this.shrinkPos = new Float32Array(pCount * 3);
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(this.shrinkPos, 3));
    this.shrinkMat = new THREE.PointsMaterial({
      map: getGlowTexture(),
      color: 0x67e8f9,
      size: 0.48,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.shrinkParticles = new THREE.Points(pGeo, this.shrinkMat);
    this.shrinkGroup.add(this.shrinkParticles);
    scene.add(this.shrinkGroup);
  }

  /**
   * High-speed energy/psychic beam with charge orb + helical crackling arcs.
   */
  spawnBeam(
    from: THREE.Vector3,
    to: THREE.Vector3,
    colorHex: number,
    opts: { radius?: number; dur?: number; isSoft?: boolean; isUltimate?: boolean } = {}
  ) {
    const dur = opts.dur ?? (opts.isUltimate ? 0.75 : 0.42);
    const radius = opts.radius ?? (opts.isUltimate ? 0.55 : 0.24);
    const isSoft = Boolean(opts.isSoft);
    const opacityScale = isSoft ? 0.32 : 1.0;

    this.tmpDir.subVectors(to, from);
    const dist = Math.max(0.5, this.tmpDir.length());
    this.tmpMid.addVectors(from, to).multiplyScalar(0.5);
    this.quat.setFromUnitVectors(this.upVec, this.tmpDir.clone().normalize());

    const group = new THREE.Group();
    group.position.copy(this.tmpMid);
    group.quaternion.copy(this.quat);

    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95 * opacityScale,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const core = new THREE.Mesh(this.cylGeo, coreMat);
    core.scale.set(radius * 0.48, dist, radius * 0.48);
    group.add(core);

    const outerMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.65 * opacityScale,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const outer = new THREE.Mesh(this.cylGeo, outerMat);
    outer.scale.set(radius * 1.45, dist, radius * 1.45);
    group.add(outer);

    // Helical crackling energy ribbon around the beam
    const steps = this.ultra ? 36 : 18;
    const helixPts = new Float32Array(steps * 3);
    for (let i = 0; i < steps; i += 1) {
      const u = i / (steps - 1);
      const ang = u * Math.PI * 10;
      const r = radius * 1.75 * Math.sin(u * Math.PI);
      helixPts[i * 3] = Math.cos(ang) * r;
      helixPts[i * 3 + 1] = (u - 0.5) * dist;
      helixPts[i * 3 + 2] = Math.sin(ang) * r;
    }
    const helixGeo = new THREE.BufferGeometry();
    helixGeo.setAttribute('position', new THREE.BufferAttribute(helixPts, 3));
    const helixMat = new THREE.LineBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.9 * opacityScale,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const helix = new THREE.Line(helixGeo, helixMat);
    group.add(helix);

    // Caster charge orb at origin end
    const orbMat = new THREE.SpriteMaterial({
      map: getGlowTexture(),
      color: colorHex,
      transparent: true,
      opacity: 0.92 * opacityScale,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const orb = new THREE.Sprite(orbMat);
    orb.position.set(0, -dist * 0.5, 0);
    orb.scale.set(radius * 7, radius * 7, 1);
    group.add(orb);

    enableBloomLayer(group, true);
    this.scene.add(group);
    this.beams.push({ group, coreMat, outerMat, helixMat, orbMat, t: 0, dur, isSoft });
  }

  /**
   * Authentic Type-Driven 3D Attack Effects (replaces generic cannon lasers & yellow box confetti):
   * - Sunsteel Strike: metallic solar-flare armor corona + molten gold/white meteor rush + crater shockwaves
   * - Iron Head: gleaming brushed-steel sheen + sharp forward silver rush + metallic sparks
   * - Psychic (Psybeam, Zen Headbutt, Psystrike): translucent magenta/violet concentric geometric rings & twisting ripples
   * - Fire / Water / Ghost / Dark / Dragon: distinct elemental geometries & particles per type
   */
  spawnTypeMoveEffect(spec: {
    from: THREE.Vector3;
    to: THREE.Vector3;
    moveName?: string;
    moveType?: string;
    colorHex: number;
    isHeavy?: boolean;
    isSoft?: boolean;
    isBoss?: boolean;
  }) {
    const slug = String(spec.moveName || '').toLowerCase();
    const type = String(spec.moveType || 'normal').toLowerCase();
    const opScale = spec.isSoft ? 0.34 : 1.0;

    let kind: TypeMoveVisual['kind'] = 'energy';
    if (slug.includes('sunsteel') || (type === 'steel' && spec.isBoss)) {
      kind = 'sunsteel';
    } else if (slug.includes('iron') || type === 'steel') {
      kind = 'iron_head';
    } else if (slug.includes('psy') || slug.includes('zen') || type === 'psychic' || type === 'fairy') {
      kind = 'psychic';
    } else if (type === 'fire') {
      kind = 'fire';
    } else if (type === 'water' || type === 'ice') {
      kind = 'water';
    } else if (type === 'ghost' || type === 'dark') {
      kind = 'shadow';
    } else if (type === 'dragon') {
      kind = 'dragon';
    }

    const from = spec.from.clone();
    const to = spec.to.clone();
    const dur = kind === 'sunsteel' ? 0.68 : spec.isHeavy ? 0.56 : 0.44;
    const group = new THREE.Group();
    const rings: THREE.Mesh[] = [];
    const mats: THREE.Material[] = [];
    const geos: THREE.BufferGeometry[] = [];
    let mover: THREE.Object3D | null = null;

    const dir = this.tmpDir.subVectors(to, from);
    const dist = Math.max(0.8, dir.length());
    const lookQuat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 0, 1),
      dir.clone().normalize()
    );

    if (kind === 'sunsteel') {
      // Molten gold/white meteor spearhead + solar armor corona rings + forged-steel shockwave trail
      const meteorGroup = new THREE.Group();
      meteorGroup.position.copy(from);
      meteorGroup.quaternion.copy(lookQuat);

      const coreGeo = new THREE.ConeGeometry(spec.isBoss ? 1.05 : 0.55, spec.isBoss ? 3.4 : 1.9, 14);
      coreGeo.rotateX(Math.PI / 2);
      geos.push(coreGeo);
      const coreMat = new THREE.MeshStandardMaterial({
        color: 0xfff8e1,
        emissive: 0xf59e0b,
        emissiveIntensity: 1.25,
        metalness: 0.82,
        roughness: 0.18,
        transparent: true,
        opacity: 0.94 * opScale,
      });
      mats.push(coreMat);
      meteorGroup.add(new THREE.Mesh(coreGeo, coreMat));

      const flareGeo = new THREE.TorusGeometry(spec.isBoss ? 1.45 : 0.72, spec.isBoss ? 0.16 : 0.09, 10, 32);
      geos.push(flareGeo);
      const flareMat = new THREE.MeshBasicMaterial({
        color: 0xfde68a,
        transparent: true,
        opacity: 0.82 * opScale,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      mats.push(flareMat);
      const corona = new THREE.Mesh(flareGeo, flareMat);
      meteorGroup.add(corona);
      rings.push(corona);

      group.add(meteorGroup);
      mover = meteorGroup;

      // Concentric solar shockwave rings spaced along the meteor charge path
      const ringCount = this.ultra ? 5 : 3;
      for (let i = 0; i < ringCount; i += 1) {
        const u = (i + 1) / (ringCount + 1);
        const rGeo = new THREE.TorusGeometry((spec.isBoss ? 1.3 : 0.65) + i * 0.22, 0.07, 8, 28);
        geos.push(rGeo);
        const rMat = new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? 0xfbbf24 : 0xe2e8f0,
          transparent: true,
          opacity: 0.78 * opScale,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        mats.push(rMat);
        const ring = new THREE.Mesh(rGeo, rMat);
        ring.position.lerpVectors(from, to, u);
        ring.quaternion.copy(lookQuat);
        group.add(ring);
        rings.push(ring);
      }
    } else if (kind === 'iron_head') {
      // Gleaming brushed-steel sheen corona + sharp forward metallic chevron
      const rushGroup = new THREE.Group();
      rushGroup.position.copy(from);
      rushGroup.quaternion.copy(lookQuat);

      const shieldGeo = new THREE.SphereGeometry(0.68, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.55);
      shieldGeo.rotateX(Math.PI / 2);
      geos.push(shieldGeo);
      const steelMat = new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        emissive: 0x94a3b8,
        emissiveIntensity: 0.85,
        metalness: 0.92,
        roughness: 0.15,
        transparent: true,
        opacity: 0.92 * opScale,
      });
      mats.push(steelMat);
      rushGroup.add(new THREE.Mesh(shieldGeo, steelMat));

      const rimGeo = new THREE.TorusGeometry(0.75, 0.06, 8, 24);
      geos.push(rimGeo);
      const rimMat = new THREE.MeshBasicMaterial({
        color: 0xcbd5e1,
        transparent: true,
        opacity: 0.8 * opScale,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      mats.push(rimMat);
      const rim = new THREE.Mesh(rimGeo, rimMat);
      rushGroup.add(rim);
      rings.push(rim);

      group.add(rushGroup);
      mover = rushGroup;
    } else if (kind === 'psychic') {
      // Translucent magenta/violet geometric ripples & twisting psychic rings (Psybeam / Zen Headbutt / Psystrike)
      const count = this.ultra ? 7 : 4;
      for (let i = 0; i < count; i += 1) {
        const u = i / Math.max(1, count - 1);
        const radius = (spec.isHeavy ? 0.55 : 0.36) + Math.sin(u * Math.PI) * 0.58;
        // 6-sided geometric psychic prism ring
        const pGeo = new THREE.TorusGeometry(radius, 0.055, 6, 6);
        geos.push(pGeo);
        const pMat = new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? 0xe879f9 : 0x8b5cf6,
          transparent: true,
          opacity: 0.82 * opScale,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        mats.push(pMat);
        const ring = new THREE.Mesh(pGeo, pMat);
        ring.position.lerpVectors(from, to, u);
        ring.quaternion.copy(lookQuat);
        ring.rotateZ(i * 0.55);
        group.add(ring);
        rings.push(ring);
      }

      // Telekinetic prism orb travelling to target
      const orbGeo = new THREE.OctahedronGeometry(spec.isHeavy ? 0.52 : 0.34, 1);
      geos.push(orbGeo);
      const orbMat = new THREE.MeshBasicMaterial({
        color: 0xf5d0fe,
        transparent: true,
        opacity: 0.88 * opScale,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      mats.push(orbMat);
      const orb = new THREE.Mesh(orbGeo, orbMat);
      orb.position.copy(from);
      group.add(orb);
      mover = orb;
    } else if (kind === 'fire' || kind === 'water' || kind === 'shadow' || kind === 'dragon') {
      // Distinct elemental surging swirl spheres/rings per type
      const palette =
        kind === 'fire'
          ? [0xf97316, 0xfef08a]
          : kind === 'water'
            ? [0x06b6d4, 0xbae6fd]
            : kind === 'shadow'
              ? [0x7c3aed, 0x1e1b4b]
              : [0x6366f1, 0x34d399];
      const count = this.ultra ? 5 : 3;
      for (let i = 0; i < count; i += 1) {
        const u = (i + 0.5) / count;
        const rGeo = new THREE.TorusGeometry(0.42 + u * 0.45, 0.06, 8, kind === 'dragon' ? 5 : 20);
        geos.push(rGeo);
        const rMat = new THREE.MeshBasicMaterial({
          color: palette[i % 2],
          transparent: true,
          opacity: 0.78 * opScale,
          blending: kind === 'shadow' ? THREE.NormalBlending : THREE.AdditiveBlending,
          depthWrite: false,
        });
        mats.push(rMat);
        const ring = new THREE.Mesh(rGeo, rMat);
        ring.position.lerpVectors(from, to, u);
        ring.quaternion.copy(lookQuat);
        group.add(ring);
        rings.push(ring);
      }
      const coreGeo = new THREE.IcosahedronGeometry(spec.isHeavy ? 0.55 : 0.38, 1);
      geos.push(coreGeo);
      const coreMat = new THREE.MeshBasicMaterial({
        color: palette[0],
        transparent: true,
        opacity: 0.9 * opScale,
        blending: kind === 'shadow' ? THREE.NormalBlending : THREE.AdditiveBlending,
        depthWrite: false,
      });
      mats.push(coreMat);
      const core = new THREE.Mesh(coreGeo, coreMat);
      core.position.copy(from);
      group.add(core);
      mover = core;
    } else {
      // Clean kinetic energy burst (fallback for Normal/Fighting/etc.)
      this.spawnBeam(from, to, spec.colorHex, {
        radius: spec.isHeavy ? 0.32 : 0.18,
        dur,
        isSoft: spec.isSoft,
      });
      return;
    }

    // Only glow cores on Layer 1 bloom (shadow moves stay unbloomed for dark contrast)
    if (kind !== 'shadow') {
      enableBloomLayer(group, true);
    }
    this.scene.add(group);
    this.typeMoves.push({
      group,
      kind,
      t: 0,
      dur,
      from,
      to,
      opScale,
      rings,
      mover,
      mats,
      geos,
    });
  }

  /**
   * Multi-layered impact detonation: expanding dome, ground shockwave ring, bright flash,
   * burst sparks, and optional flying rock debris chunks for heavy/boss blasts.
   */
  spawnExplosion(
    pos: THREE.Vector3,
    colorHex: number,
    opts: { scale?: number; dur?: number; withDebris?: boolean; isSoft?: boolean } = {}
  ) {
    const maxScale = opts.scale ?? 2.8;
    const dur = opts.dur ?? 0.65;
    const opScale = opts.isSoft ? 0.35 : 1.0;

    const group = new THREE.Group();
    group.position.copy(pos);

    const domeMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.55 * opScale,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const dome = new THREE.Mesh(this.sphereGeo, domeMat);
    dome.scale.setScalar(0.25);
    group.add(dome);

    const ringMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.85 * opScale,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(this.ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = Math.max(0.08 - pos.y, -pos.y + 0.08);
    group.add(ring);

    const flashMat = new THREE.SpriteMaterial({
      map: getGlowTexture(),
      color: 0xffffff,
      transparent: true,
      opacity: (this.reducedMotion ? 0.35 : 0.78) * opScale,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const flash = new THREE.Sprite(flashMat);
    flash.scale.set(maxScale * 1.35, maxScale * 1.35, 1);
    group.add(flash);

    // Restrained Anamorphic Lens Streak + Aerodynamic Vapor Cone ONLY on heavy / ultimate / crit impacts
    let anamorphicSprite: THREE.Sprite | null = null;
    let anamorphicMat: THREE.SpriteMaterial | null = null;
    let vaporCone: THREE.Mesh | null = null;
    let vaporMat: THREE.MeshBasicMaterial | null = null;
    if (maxScale >= 2.2 && !opts.isSoft && !this.reducedMotion) {
      const streakTex = getAnamorphicStreakTexture();
      if (streakTex) {
        anamorphicMat = new THREE.SpriteMaterial({
          map: streakTex,
          color: colorHex,
          transparent: true,
          opacity: 0.62,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        anamorphicSprite = new THREE.Sprite(anamorphicMat);
        anamorphicSprite.name = 'raid_anamorphic_streak';
        anamorphicSprite.scale.set(maxScale * 3.8, maxScale * 0.36, 1);
        group.add(anamorphicSprite);
      }

      vaporMat = new THREE.MeshBasicMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0.32,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      vaporCone = new THREE.Mesh(createVaporConeGeometry(maxScale * 0.52, maxScale * 0.9), vaporMat);
      vaporCone.name = 'raid_vapor_cone';
      vaporCone.rotation.x = -Math.PI * 0.5;
      group.add(vaporCone);
    }

    // Burst sparks
    const sCount = this.ultra ? 36 : 16;
    const sparkPos = new Float32Array(sCount * 3);
    const sparkVel = new Float32Array(sCount * 3);
    for (let i = 0; i < sCount; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const el = (Math.random() - 0.15) * Math.PI * 0.65;
      const spd = (3.5 + Math.random() * 6.5) * (maxScale / 2.5);
      sparkVel[i * 3] = Math.cos(a) * Math.cos(el) * spd;
      sparkVel[i * 3 + 1] = Math.abs(Math.sin(el)) * spd + 1.5;
      sparkVel[i * 3 + 2] = Math.sin(a) * Math.cos(el) * spd;
    }
    const sparkGeo = new THREE.BufferGeometry();
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
    const sparkMat = new THREE.PointsMaterial({
      map: getGlowTexture(),
      color: colorHex,
      size: 0.42 * (maxScale / 2.5),
      transparent: true,
      opacity: 0.95 * opScale,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sparks = new THREE.Points(sparkGeo, sparkMat);
    group.add(sparks);

    // Optional flying rock debris chunks
    let debris: THREE.InstancedMesh | null = null;
    let debrisPos: Float32Array | null = null;
    let debrisVel: Float32Array | null = null;
    let debrisRot: Float32Array | null = null;
    if (opts.withDebris && !this.reducedMotion) {
      const dCount = this.ultra ? 16 : 8;
      const dMat = new THREE.MeshStandardMaterial({
        color: 0x4b4238,
        roughness: 0.92,
        metalness: 0.08,
        emissive: colorHex,
        emissiveIntensity: 0.25,
      });
      debris = new THREE.InstancedMesh(this.rockGeo, dMat, dCount);
      debrisPos = new Float32Array(dCount * 3);
      debrisVel = new Float32Array(dCount * 3);
      debrisRot = new Float32Array(dCount * 3);
      for (let i = 0; i < dCount; i += 1) {
        const a = (i / dCount) * Math.PI * 2 + Math.random() * 0.4;
        const spd = 4.2 + Math.random() * 5.8;
        debrisVel[i * 3] = Math.cos(a) * spd;
        debrisVel[i * 3 + 1] = 5.5 + Math.random() * 5.0;
        debrisVel[i * 3 + 2] = Math.sin(a) * spd;
        debrisRot[i * 3] = Math.random() * 6;
        debrisRot[i * 3 + 1] = Math.random() * 6;
        debrisRot[i * 3 + 2] = 0.6 + Math.random() * 0.8;
      }
      group.add(debris);
    }

    enableBloomLayer(group, true);
    this.scene.add(group);
    this.explosions.push({
      group,
      domeMat,
      ringMat,
      flashMat,
      anamorphicSprite,
      anamorphicMat,
      vaporCone,
      vaporMat,
      sparks,
      sparkPos,
      sparkVel,
      sparkMat,
      debris,
      debrisVel,
      debrisPos,
      debrisRot,
      t: 0,
      dur,
      maxScale,
    });
  }

  /**
   * 3D physics-bouncing floating damage numbers (`-189 HP`, `-420 HP CRIT`) above the target.
   */
  spawnDamageNumber(
    worldPos: THREE.Vector3,
    text: string,
    tone: 'super' | 'crit' | 'normal' | 'resist' | 'boss' | 'shield' = 'normal'
  ) {
    if (typeof document === 'undefined') return;
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 128;
    const g = c.getContext('2d');
    if (g) {
      g.clearRect(0, 0, 512, 128);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const isBig = tone === 'crit' || tone === 'super';
      g.font = `900 ${isBig ? 58 : 48}px system-ui, -apple-system, sans-serif`;
      g.lineWidth = 10;
      g.strokeStyle = 'rgba(7,13,25,0.92)';
      g.strokeText(text, 256, 64);
      g.fillStyle =
        tone === 'crit'
          ? '#fde047'
          : tone === 'super'
            ? '#fb923c'
            : tone === 'shield'
              ? '#67e8f9'
              : tone === 'boss'
                ? '#fb7185'
                : tone === 'resist'
                  ? '#94a3b8'
                  : '#f8fafc';
      g.fillText(text, 256, 64);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      opacity: 1,
      depthTest: false,
      fog: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.renderOrder = 30;
    const s = tone === 'crit' || tone === 'super' ? 4.4 : 3.5;
    sprite.scale.set(s, s * 0.25, 1);
    sprite.position.copy(worldPos);
    sprite.position.x += (Math.random() - 0.5) * 1.4;
    sprite.position.z += (Math.random() - 0.5) * 1.0;
    this.scene.add(sprite);
    this.floaters.push({
      sprite,
      mat,
      tex,
      vx: (Math.random() - 0.5) * 1.6,
      vy: 4.8 + Math.random() * 1.4,
      vz: (Math.random() - 0.5) * 1.2,
      t: 0,
      dur: 1.05,
    });
  }

  /**
   * Mid-air beam clash detonation when player & boss beams collide.
   */
  spawnBeamClash(midPos: THREE.Vector3, playerColorHex: number, bossColorHex = 0xfacc15) {
    this.spawnExplosion(midPos, playerColorHex, { scale: 2.3, dur: 0.52, withDebris: false });
    this.spawnExplosion(midPos, bossColorHex, { scale: 1.75, dur: 0.44, withDebris: false });
  }

  /**
   * Fading crimson callback plasma beam pulling back toward bottom-center on Defeat.
   */
  spawnDefeatCallbackTrail(fromX: number, fromZ: number) {
    const start = new THREE.Vector3(fromX, 1.4, fromZ);
    const len = Math.hypot(fromX, fromZ) || 1;
    const end = new THREE.Vector3(fromX + (fromX / len) * 6.5, 0.35, fromZ + (fromZ / len) * 6.5);
    this.spawnBeam(start, end, 0xff1f4d, { radius: 0.28, dur: 1.6 });
    this.spawnExplosion(start, 0xf43f5e, { scale: 1.5, dur: 0.75 });
  }

  /**
   * Activates or updates the swirling Cyan-Gold Shrink Aura around the boss during defeat normalization.
   */
  setShrinkAura(active: boolean, progress01 = 0, centerY = 2.6, steadyVictory = false) {
    this.shrinkActive = active;
    this.shrinkGroup.visible = active;
    if (!active) return;
    const radiusScale = steadyVictory ? 0.92 : Math.max(0.35, 1.35 - progress01 * 0.9);
    this.shrinkGroup.position.set(0, centerY, 0);
    this.shrinkRing1.scale.setScalar(radiusScale);
    this.shrinkRing2.scale.setScalar(radiusScale * 0.85);
    const pulse = steadyVictory ? 0.65 : Math.sin(clamp01(progress01) * Math.PI);
    this.shrinkRingMat.opacity = 0.85 * pulse;
    this.shrinkRingMat2.opacity = 0.78 * pulse;
  }

  update(dt: number, nowMs: number) {
    // Type-driven 3D Moves (Sunsteel Strike, Iron Head, Psychic Ripples, Fire/Water/Shadow/Dragon)
    for (let i = this.typeMoves.length - 1; i >= 0; i -= 1) {
      const tm = this.typeMoves[i];
      tm.t += dt;
      const p = clamp01(tm.t / tm.dur);
      const fade = p < 0.72 ? 1 : clamp01(1 - (p - 0.72) / 0.28);

      if (tm.mover) {
        const travelP = clamp01(p * 1.35);
        tm.mover.position.lerpVectors(tm.from, tm.to, travelP);
        if (tm.kind === 'psychic' || tm.kind === 'dragon' || tm.kind === 'fire') {
          tm.mover.rotation.z += dt * 11;
          tm.mover.rotation.y += dt * 7;
        }
      }

      for (let r = 0; r < tm.rings.length; r += 1) {
        const ring = tm.rings[r];
        ring.rotation.z += dt * (r % 2 === 0 ? 7.5 : -6.5);
        const expand = tm.kind === 'psychic' ? 1 + Math.sin(p * Math.PI) * 0.55 : 0.85 + p * 0.7;
        ring.scale.setScalar(expand);
      }

      for (let m = 0; m < tm.mats.length; m += 1) {
        (tm.mats[m] as any).opacity = fade * 0.86 * tm.opScale;
      }

      if (p >= 1) {
        this.scene.remove(tm.group);
        for (const g of tm.geos) g.dispose();
        for (const m of tm.mats) m.dispose();
        this.typeMoves.splice(i, 1);
      }
    }

    // Beams
    for (let i = this.beams.length - 1; i >= 0; i -= 1) {
      const b = this.beams[i];
      b.t += dt;
      const p = clamp01(b.t / b.dur);
      const fade = 1 - p * p;
      const opScale = b.isSoft ? 0.32 : 1.0;
      b.coreMat.opacity = 0.95 * fade * opScale;
      b.outerMat.opacity = 0.65 * fade * opScale;
      b.helixMat.opacity = 0.9 * fade * opScale;
      b.orbMat.opacity = 0.92 * fade * opScale;
      if (b.group.children[2]) {
        b.group.children[2].rotation.y += dt * 16;
      }
      if (p >= 1) {
        this.scene.remove(b.group);
        (b.group.children[2] as THREE.Line)?.geometry.dispose();
        b.coreMat.dispose();
        b.outerMat.dispose();
        b.helixMat.dispose();
        b.orbMat.dispose();
        this.beams.splice(i, 1);
      }
    }

    // Explosions
    for (let i = this.explosions.length - 1; i >= 0; i -= 1) {
      const ex = this.explosions[i];
      ex.t += dt;
      const p = clamp01(ex.t / ex.dur);
      const ease = 1 - Math.pow(1 - p, 3);
      const fade = 1 - p;

      const dome = ex.group.children[0] as THREE.Mesh;
      const ring = ex.group.children[1] as THREE.Mesh;
      const flash = ex.group.children[2] as THREE.Sprite;
      dome.scale.setScalar(0.3 + ease * ex.maxScale);
      ex.domeMat.opacity = 0.52 * fade * fade;
      ring.scale.setScalar(0.5 + ease * ex.maxScale * 2.2);
      ex.ringMat.opacity = 0.85 * fade;
      flash.scale.setScalar(ex.maxScale * (1.15 + ease * 1.3));
      ex.flashMat.opacity = (this.reducedMotion ? 0.28 : 0.78) * Math.pow(fade, 2.2);
      if (ex.anamorphicSprite && ex.anamorphicMat) {
        ex.anamorphicSprite.scale.set(ex.maxScale * (2.8 + ease * 2.6), ex.maxScale * 0.36 * (0.45 + fade * 0.55), 1);
        ex.anamorphicMat.opacity = 0.62 * Math.pow(fade, 1.5);
      }
      if (ex.vaporCone && ex.vaporMat) {
        ex.vaporCone.scale.setScalar(0.6 + ease * 1.45);
        ex.vaporMat.opacity = 0.32 * Math.pow(fade, 1.4);
      }

      // Sparks
      const sn = ex.sparkVel.length / 3;
      for (let s = 0; s < sn; s += 1) {
        const idx = s * 3;
        ex.sparkVel[idx + 1] -= 9.5 * dt;
        ex.sparkPos[idx] += ex.sparkVel[idx] * dt;
        ex.sparkPos[idx + 1] += ex.sparkVel[idx + 1] * dt;
        ex.sparkPos[idx + 2] += ex.sparkVel[idx + 2] * dt;
      }
      (ex.sparks.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      ex.sparkMat.opacity = 0.95 * fade;

      // Rock debris
      if (ex.debris && ex.debrisPos && ex.debrisVel && ex.debrisRot) {
        const dn = ex.debris.count;
        for (let d = 0; d < dn; d += 1) {
          const idx = d * 3;
          ex.debrisVel[idx + 1] -= 18 * dt;
          ex.debrisPos[idx] += ex.debrisVel[idx] * dt;
          ex.debrisPos[idx + 1] = Math.max(-ex.group.position.y + 0.15, ex.debrisPos[idx + 1] + ex.debrisVel[idx + 1] * dt);
          ex.debrisPos[idx + 2] += ex.debrisVel[idx + 2] * dt;
          this.dummy.position.set(ex.debrisPos[idx], ex.debrisPos[idx + 1], ex.debrisPos[idx + 2]);
          this.dummy.rotation.set(ex.debrisRot[idx] + ex.t * 7, ex.debrisRot[idx + 1] + ex.t * 5, 0);
          this.dummy.scale.setScalar(ex.debrisRot[idx + 2] * Math.max(0.05, fade));
          this.dummy.updateMatrix();
          ex.debris.setMatrixAt(d, this.dummy.matrix);
        }
        ex.debris.instanceMatrix.needsUpdate = true;
      }

      if (p >= 1) {
        this.scene.remove(ex.group);
        ex.domeMat.dispose();
        ex.ringMat.dispose();
        ex.flashMat.dispose();
        ex.anamorphicMat?.dispose();
        if (ex.vaporCone) ex.vaporCone.geometry.dispose();
        ex.vaporMat?.dispose();
        ex.sparks.geometry.dispose();
        ex.sparkMat.dispose();
        if (ex.debris) {
          (ex.debris.material as THREE.Material).dispose();
          ex.debris.dispose();
        }
        this.explosions.splice(i, 1);
      }
    }

    // Floating Damage Numbers (arc + gravity + smooth fade)
    for (let i = this.floaters.length - 1; i >= 0; i -= 1) {
      const fl = this.floaters[i];
      fl.t += dt;
      const p = clamp01(fl.t / fl.dur);
      fl.vy -= 7.2 * dt;
      fl.sprite.position.x += fl.vx * dt;
      fl.sprite.position.y += fl.vy * dt;
      fl.sprite.position.z += fl.vz * dt;
      fl.mat.opacity = p < 0.65 ? 1 : clamp01(1 - (p - 0.65) / 0.35);
      if (p >= 1) {
        this.scene.remove(fl.sprite);
        fl.mat.dispose();
        fl.tex.dispose();
        this.floaters.splice(i, 1);
      }
    }

    // Swirling Shrink Aura animation
    if (this.shrinkActive) {
      const t = nowMs * 0.004;
      this.shrinkRing1.rotation.z = t * 1.4;
      this.shrinkRing2.rotation.y = -t * 1.8;
      const pn = this.shrinkPos.length / 3;
      for (let i = 0; i < pn; i += 1) {
        const a = t * 1.5 + (i / pn) * Math.PI * 6;
        const r = (1.5 + (i % 5) * 0.45) * this.shrinkRing1.scale.x;
        this.shrinkPos[i * 3] = Math.cos(a) * r;
        this.shrinkPos[i * 3 + 1] = ((i / pn) - 0.5) * 5.2 * this.shrinkRing1.scale.x;
        this.shrinkPos[i * 3 + 2] = Math.sin(a) * r;
      }
      (this.shrinkParticles.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  dispose() {
    for (const tm of this.typeMoves) {
      this.scene.remove(tm.group);
      for (const g of tm.geos) g.dispose();
      for (const m of tm.mats) m.dispose();
    }
    this.typeMoves.length = 0;

    for (const b of this.beams) {
      this.scene.remove(b.group);
      (b.group.children[2] as THREE.Line)?.geometry.dispose();
      b.coreMat.dispose();
      b.outerMat.dispose();
      b.helixMat.dispose();
      b.orbMat.dispose();
    }
    this.beams.length = 0;

    for (const ex of this.explosions) {
      this.scene.remove(ex.group);
      ex.domeMat.dispose();
      ex.ringMat.dispose();
      ex.flashMat.dispose();
      ex.sparks.geometry.dispose();
      ex.sparkMat.dispose();
      if (ex.debris) {
        (ex.debris.material as THREE.Material).dispose();
        ex.debris.dispose();
      }
    }
    this.explosions.length = 0;

    for (const fl of this.floaters) {
      this.scene.remove(fl.sprite);
      fl.mat.dispose();
      fl.tex.dispose();
    }
    this.floaters.length = 0;

    this.scene.remove(this.shrinkGroup);
    this.shrinkRing1.geometry.dispose();
    this.shrinkRingMat.dispose();
    this.shrinkRingMat2.dispose();
    this.shrinkParticles.geometry.dispose();
    this.shrinkMat.dispose();

    this.cylGeo.dispose();
    this.sphereGeo.dispose();
    this.ringGeo.dispose();
    this.rockGeo.dispose();
  }
}
