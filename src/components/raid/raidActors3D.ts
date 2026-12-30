/**
 * PokéRaid — 3D Pokémon Actors, Boss Aura & Trainer-less Pokéball Release / Callback Rig
 *
 * - Real Draco GLB Pokémon models via `loadPartnerGlbModel` (with sprite / crystal fallbacks).
 * - Procedural animation overlay on top of each model: idle hover, charge, attack, flinch,
 *   dodge roll, shield-shatter pulse, materialize & dissolve.
 * - NO human trainer: Pokémon arrive via an arcing Pokéball (release) and leave through a
 *   crimson plasma beam into an open Pokéball (callback). Transitions are detected from the
 *   simulation (`activeIdx` / HP / fainted) so all existing switch & faint call sites work unchanged.
 */

import * as THREE from 'three';
import { loadPartnerGlbModel } from '../../three/gltfPartnerLoader.js';
import { resolvePartnerPokemonMeta, resolvePokemon3DScaleSpec } from '../../three/pokemon3dRegistry.js';
import { playPokemonCry, playSfx } from '../../lib/audioEngine.ts';
import { getGlowTexture } from './raidStadium3D.ts';
import { createContactShadowMesh } from '../../three/arena3d/StadiumDepthKit.ts';

type LoadedVisual = { group: THREE.Group; update?: (t: number, dt: number, reduced?: boolean) => void };

export function disposeObject3D(obj: THREE.Object3D | null | undefined): void {
  if (!obj) return;
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mat = (mesh as any).material;
    const mats: any[] = Array.isArray(mat) ? mat : mat ? [mat] : [];
    for (const m of mats) {
      for (const key of Object.keys(m)) {
        const v = m[key];
        if (v && v.isTexture) v.dispose();
      }
      m.dispose?.();
    }
  });
  obj.parent?.remove(obj);
}

const easeOutBack = (x: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

// ---------------------------------------------------------------------------------------------
// RaidActor: one visible Pokémon (GLB / sprite / crystal) with procedural animation
// ---------------------------------------------------------------------------------------------
type AnimKind = 'flinch' | 'charge' | 'attack' | 'windup' | 'dodge' | 'shatter' | 'roar' | 'stagger';
interface ActorAnim {
  kind: AnimKind;
  t: number;
  dur: number;
  color: number;
  dir: number;
}

export interface ActorLoadSpec {
  glbUrl: string | null;
  artUrl: string;
  fallbackArtUrl?: string | null;
  height: number;
  maxExtent: number;
  hoverY: number;
  posture?: 'grounded' | 'floating' | 'serpentine';
  auraHex?: number;
  secondaryHex?: number;
  crystalFallbackHex?: number | null;
}

/**
 * Volumetric 3D Boss Fallback Rig (used ONLY if a species has no GLB in the CDN manifest
 * or if the GLB download fails offline — NEVER renders Pikachu!).
 * Combines the boss's exact high-res artwork with a sculpted 3D elemental crystal halo,
 * glowing type-tinted energy rings, and floating prism pillars so it remains unmistakably
 * that exact colossal Pokémon in 3D space.
 */
function buildVolumetricBossFallback(
  artUrl: string,
  fallbackArtUrl: string | null | undefined,
  auraHex: number,
  secondaryHex: number,
  height: number,
  hoverY: number,
  onDisposedCheck: () => boolean
): LoadedVisual {
  const g = new THREE.Group();

  // 3D volumetric energy halo ring behind the boss
  const ringMat = new THREE.MeshStandardMaterial({
    color: auraHex,
    emissive: auraHex,
    emissiveIntensity: 0.55,
    metalness: 0.45,
    roughness: 0.25,
    transparent: true,
    opacity: 0.78,
  });
  const haloRing = new THREE.Mesh(
    new THREE.TorusGeometry(height * 0.44, Math.max(0.06, height * 0.018), 10, 40),
    ringMat
  );
  haloRing.position.set(0, hoverY + height * 0.54, -0.35);
  g.add(haloRing);

  // Orbiting 3D elemental crystal facets framing the boss
  const shardMat = new THREE.MeshStandardMaterial({
    color: secondaryHex,
    emissive: auraHex,
    emissiveIntensity: 0.48,
    metalness: 0.55,
    roughness: 0.22,
    flatShading: true,
    transparent: true,
    opacity: 0.85,
  });
  const facets: THREE.Mesh[] = [];
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    const shard = new THREE.Mesh(
      new THREE.OctahedronGeometry(Math.max(0.2, height * 0.065), 0),
      shardMat
    );
    shard.position.set(
      Math.cos(a) * height * 0.52,
      hoverY + height * 0.54 + Math.sin(a) * height * 0.34,
      -0.25 + Math.sin(a * 2) * 0.18
    );
    g.add(shard);
    facets.push(shard);
  }

  // True high-res boss artwork billboard (with speciesId fallback if form art fails)
  const loader = new THREE.TextureLoader();
  loader.setCrossOrigin('anonymous');
  const spriteMat = new THREE.SpriteMaterial({ transparent: true, depthWrite: false });
  const bossSprite = new THREE.Sprite(spriteMat);
  const spriteSize = height * 1.18;
  bossSprite.scale.set(spriteSize, spriteSize, 1);
  bossSprite.position.set(0, hoverY + spriteSize * 0.48, 0.12);
  g.add(bossSprite);

  const loadTex = (url: string, triedFallback: boolean) => {
    if (!url) return;
    loader.load(
      url,
      (tex) => {
        if (onDisposedCheck()) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        spriteMat.map = tex;
        spriteMat.needsUpdate = true;
      },
      undefined,
      () => {
        if (!triedFallback && fallbackArtUrl && fallbackArtUrl !== url) {
          loadTex(fallbackArtUrl, true);
        }
      }
    );
  };
  loadTex(artUrl, false);

  return {
    group: g,
    update: (t: number, _dt: number, reduced?: boolean) => {
      if (reduced) return;
      haloRing.rotation.z = t * 0.55;
      for (let i = 0; i < facets.length; i += 1) {
        const a = t * 0.75 + (i / facets.length) * Math.PI * 2;
        facets[i].position.x = Math.cos(a) * height * 0.52;
        facets[i].position.y = hoverY + height * 0.54 + Math.sin(a) * height * 0.34;
        facets[i].rotation.y = t * 1.6 + i;
      }
    },
  };
}

export class RaidActor {
  readonly root = new THREE.Group();
  readonly pivot = new THREE.Group();
  ready = false;
  disposed = false;
  matP = 1; // materialize 0..1
  disP = 0; // dissolve 0..1
  private loading = false;
  private visual: LoadedVisual | null = null;
  private sprite: THREE.Sprite | null = null;
  private mats: Array<{ mat: any; baseEmissive: THREE.Color; baseIntensity: number }> = [];
  private anims: ActorAnim[] = [];
  private phase = Math.random() * 6.28;
  private hover = 0;
  private height = 1.5;
  private bobAmp = 0.08;
  private posture: 'grounded' | 'floating' | 'serpentine' = 'grounded';
  private tmpColor = new THREE.Color();
  private glowColor = new THREE.Color(0xffffff);
  private glowAmt = 0;
  private contactShadow: THREE.Mesh;
  isBoss = false;

  constructor(isBoss = false) {
    this.isBoss = isBoss;
    this.contactShadow = createContactShadowMesh(isBoss ? 2.75 : 1.08, isBoss ? 0.62 : 0.58, 0.022);
    this.root.add(this.contactShadow);
    this.root.add(this.pivot);
    this.root.visible = false;
  }

  async load(spec: ActorLoadSpec): Promise<void> {
    if (this.loading || this.ready || this.disposed) return;
    this.loading = true;
    this.height = spec.height;
    this.hover = spec.hoverY;
    this.posture = spec.posture || (spec.hoverY >= 0.6 ? 'floating' : 'grounded');
    this.bobAmp = this.isBoss
      ? this.posture === 'floating'
        ? 0.34
        : this.posture === 'serpentine'
          ? 0.28
          : 0.12
      : 0.07;
    try {
      if (spec.glbUrl) {
        const res = (await loadPartnerGlbModel(spec.glbUrl, {
          targetHeight: spec.height,
          maxExtent: spec.maxExtent,
          hoverY: spec.hoverY,
        })) as LoadedVisual | null;
        if (this.disposed) {
          disposeObject3D(res?.group);
          return;
        }
        if (res?.group) {
          this.visual = res;
          this.pivot.add(res.group);
          this.collectMaterials();
          this.ready = true;
          this.loading = false;
          return;
        }
      }
    } catch (err) {
      console.warn('[PokeRaid] GLB load failed, using volumetric boss visual:', spec.glbUrl, err);
    }
    if (this.disposed) return;
    if (this.isBoss) {
      const volumetric = buildVolumetricBossFallback(
        spec.artUrl,
        spec.fallbackArtUrl,
        spec.auraHex ?? spec.crystalFallbackHex ?? 0x38bdf8,
        spec.secondaryHex ?? 0xfacc15,
        spec.height,
        spec.hoverY,
        () => this.disposed
      );
      this.pivot.add(volumetric.group);
      this.visual = volumetric;
      this.collectMaterials();
    } else {
      const loader = new THREE.TextureLoader();
      loader.setCrossOrigin('anonymous');
      const mat = new THREE.SpriteMaterial({ transparent: true, depthWrite: false });
      this.sprite = new THREE.Sprite(mat);
      const size = spec.height * 1.25;
      this.sprite.scale.set(size, size, 1);
      this.sprite.position.y = spec.hoverY + size * 0.45;
      this.pivot.add(this.sprite);
      const loadFighterArt = (url: string, triedFallback: boolean) => {
        loader.load(
          url,
          (tex) => {
            if (this.disposed) {
              tex.dispose();
              return;
            }
            tex.colorSpace = THREE.SRGBColorSpace;
            mat.map = tex;
            mat.needsUpdate = true;
          },
          undefined,
          () => {
            if (!triedFallback && spec.fallbackArtUrl && spec.fallbackArtUrl !== url) {
              loadFighterArt(spec.fallbackArtUrl, true);
            }
          }
        );
      };
      loadFighterArt(spec.artUrl, false);
    }
    this.ready = true;
    this.loading = false;
  }

  private collectMaterials() {
    this.mats = [];
    this.visual?.group.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const m = mesh.material as any;
      const list = Array.isArray(m) ? m : [m];
      for (const mat of list) {
        // Crisp Anime 3D cel-inspired shading bounds so boss & player models never wash out to white
        if (mat && typeof mat.roughness === 'number') {
          mat.roughness = Math.min(0.88, Math.max(0.42, mat.roughness));
        }
        if (mat && typeof mat.metalness === 'number') {
          mat.metalness = Math.min(0.32, mat.metalness);
        }
        if (mat && mat.emissive && mat.emissive.isColor) {
          const clampedBase = Math.min(0.42, typeof mat.emissiveIntensity === 'number' ? mat.emissiveIntensity : 0);
          mat.emissiveIntensity = clampedBase;
          this.mats.push({
            mat,
            baseEmissive: mat.emissive.clone(),
            baseIntensity: clampedBase,
          });
        }
      }
    });
  }

  trigger(kind: AnimKind, dur = 0.4, color = 0xffffff, dir = 1) {
    if (kind === 'flinch') {
      const existing = this.anims.find((a) => a.kind === 'flinch' && a.t < a.dur * 0.35);
      if (existing) return;
    }
    this.anims = this.anims.filter((a) => a.kind !== kind);
    this.anims.push({ kind, t: 0, dur, color, dir });
  }

  setGlow(hex: number, amt: number) {
    this.glowColor.setHex(hex);
    this.glowAmt = clamp01(amt);
  }

  get topY(): number {
    return this.hover + this.height;
  }

  update(dt: number, nowMs: number, reduced: boolean, introOffsetY = 0) {
    if (this.disposed) return;
    this.visual?.update?.(nowMs * 0.001, dt, reduced);

    let ox = 0;
    let oy = this.hover > 0 || this.isBoss ? 0 : 0;
    let oz = 0;
    let rx = 0;
    let rz = 0;
    let sc = 1;
    let sy = 1;
    let glow = 0;
    let glowHex = 0xffffff;
    const tSec = nowMs * 0.001;
    const bob = reduced ? 0 : Math.sin(tSec * 2.5 + this.phase) * this.bobAmp;
    // Subtle idle breathing & posture motion (floating levitation / serpentine S-sway / grounded stance)
    if (!reduced) {
      const breath = Math.sin(tSec * (this.isBoss ? 2.1 : 2.8) + this.phase) * (this.isBoss ? 0.026 : 0.018);
      sy *= 1 + breath;
      sc *= 1 - breath * 0.35;
      if (this.isBoss && this.posture === 'serpentine') {
        ox += Math.sin(tSec * 1.5 + this.phase) * 0.35;
        rz += Math.cos(tSec * 1.5 + this.phase) * 0.055;
      } else if (this.isBoss && this.posture === 'floating') {
        rz += Math.sin(tSec * 1.3 + this.phase) * 0.032;
      }
    }
    oy += bob + (this.isBoss && this.posture !== 'grounded' ? this.height * 0.08 : 0) + introOffsetY;

    for (let i = this.anims.length - 1; i >= 0; i -= 1) {
      const a = this.anims[i];
      a.t += dt;
      const p = clamp01(a.t / a.dur);
      if (a.t >= a.dur) {
        this.anims.splice(i, 1);
        continue;
      }
      const e = Math.sin(p * Math.PI);
      switch (a.kind) {
        case 'roar': {
          // Aggressive roar/scream cycle: head-back rear-up, forward chest lunge, vocal tremor & aura surge
          const lift = Math.sin(Math.min(1, p * 1.12) * Math.PI);
          const lunge = Math.sin(Math.max(0, (p - 0.16) / 0.84) * Math.PI);
          rx -= (this.isBoss ? 0.38 : 0.24) * lift;
          oy += (this.isBoss ? 0.48 : 0.18) * lift;
          oz += (this.isBoss ? 0.52 : 0.22) * lunge;
          sc *= 1 + 0.1 * lift;
          sy *= 1 + 0.06 * lift;
          rz += Math.sin(p * 54) * 0.032 * lift;
          if (lift * 0.68 > glow) {
            glow = lift * 0.68;
            glowHex = a.color;
          }
          break;
        }
        case 'stagger': {
          // Heavy-hit recoil stagger with damped recovery sway
          const k = (1 - p) * (1 - p);
          oz -= (this.isBoss ? 0.62 : 0.55) * k;
          rx -= 0.18 * k;
          rz += Math.sin(p * 26) * (this.isBoss ? 0.08 : 0.15) * k;
          if (k * 0.72 > glow) {
            glow = k * 0.72;
            glowHex = 0xbae6fd;
          }
          break;
        }
        case 'flinch': {
          const k = (1 - p) * (1 - p);
          oz -= (this.isBoss ? 0.28 : 0.4) * k;
          rz += Math.sin(p * 38) * (this.isBoss ? 0.02 : 0.12) * k;
          if (k * 0.85 > glow) {
            glow = k * 0.85;
            glowHex = 0xff5a5a;
          }
          break;
        }
        case 'charge':
          rx -= 0.2 * e;
          sc *= 1 + 0.07 * e;
          if (e * 0.6 > glow) {
            glow = e * 0.6;
            glowHex = a.color;
          }
          break;
        case 'windup':
          rx -= 0.16 * Math.min(1, p * 1.6);
          sc *= 1 + 0.05 * p;
          oz -= 0.5 * p;
          if (p * 0.55 > glow) {
            glow = p * 0.55;
            glowHex = a.color;
          }
          break;
        case 'attack':
          rx += 0.24 * e;
          oz += (this.isBoss ? 1.0 : 0.55) * e;
          sc *= 1 + 0.06 * e;
          if (e * 0.75 > glow) {
            glow = e * 0.75;
            glowHex = a.color;
          }
          break;
        case 'dodge':
          rz += Math.sin(p * Math.PI) * 0.65 * a.dir;
          oy += Math.sin(p * Math.PI) * 0.25;
          ox += Math.sin(p * Math.PI) * 0.2 * a.dir;
          break;
        case 'shatter':
          sc *= 1 + 0.1 * e;
          if (e * 0.9 > glow) {
            glow = e * 0.9;
            glowHex = a.color;
          }
          break;
        default:
          break;
      }
    }

    // Materialize (scale-in + white-cyan flare) / dissolve (crimson squash toward the ball)
    if (this.matP < 1) {
      const m = clamp01(this.matP);
      sc *= Math.max(0.02, easeOutBack(m));
      if ((1 - m) > glow) {
        glow = 1 - m;
        glowHex = 0xbdf3ff;
      }
    }
    if (this.disP > 0) {
      const d = clamp01(this.disP);
      sc *= Math.max(0.02, Math.pow(1 - d, 1.1));
      sy *= 1 + d * 0.55;
      if (d > glow) {
        glow = d;
        glowHex = 0xff1744;
      }
    }
    if (this.glowAmt > glow) {
      glow = this.glowAmt;
      glowHex = this.glowColor.getHex();
    }

    this.pivot.position.set(ox, oy, oz);
    this.pivot.rotation.set(rx, 0, rz);
    this.pivot.scale.set(sc, sc * sy, sc);

    // Emissive tint over real GLB materials; color tint over sprite fallback
    if (this.mats.length > 0) {
      this.tmpColor.setHex(glowHex);
      for (let i = 0; i < this.mats.length; i += 1) {
        const m = this.mats[i];
        m.mat.emissive.copy(m.baseEmissive).lerp(this.tmpColor, glow);
        m.mat.emissiveIntensity = Math.min(1.15, m.baseIntensity + glow * 0.95);
      }
    } else if (this.sprite) {
      this.tmpColor.setHex(glowHex);
      (this.sprite.material as THREE.SpriteMaterial).color.setRGB(1, 1, 1).lerp(this.tmpColor, glow * 0.6);
    }
  }

  dispose() {
    this.disposed = true;
    this.anims.length = 0;
    this.mats.length = 0;
    disposeObject3D(this.root);
  }
}

// ---------------------------------------------------------------------------------------------
// Pokéball rig (no trainer): arcing release + open-ball callback
// ---------------------------------------------------------------------------------------------
type BallStyle = 'poke' | 'master' | 'cherish';

interface BallGeos {
  top: THREE.SphereGeometry;
  bottom: THREE.SphereGeometry;
  band: THREE.TorusGeometry;
  button: THREE.CylinderGeometry;
  ring: THREE.RingGeometry;
  stream: THREE.BufferGeometry | null;
}

const BURST_LINES = 28;
const STREAM_COUNT = 56;

class BallRig {
  readonly group = new THREE.Group();
  private hinge = new THREE.Group();
  private topMat: THREE.MeshStandardMaterial;
  private bottomMat: THREE.MeshStandardMaterial;
  private bandMat: THREE.MeshStandardMaterial;
  private buttonMat: THREE.MeshStandardMaterial;
  private flash: THREE.Sprite;
  private flashMat: THREE.SpriteMaterial;
  private shock: THREE.Mesh;
  private shockMat: THREE.MeshBasicMaterial;
  private lines: THREE.LineSegments;
  private linePos: Float32Array;
  private lineMat: THREE.LineBasicMaterial;
  private stream: THREE.Points;
  private streamPos: Float32Array;
  private streamMat: THREE.PointsMaterial;
  private streamSeeds: Float32Array;
  private lidOpen = 0;
  private lidTarget = 0;
  burstT = -1;
  streamActive = false;
  streamFrom = new THREE.Vector3();
  streamTo = new THREE.Vector3();
  streamProgress = 0;
  readonly meshes: THREE.Object3D[] = [];

  constructor(scene: THREE.Scene, geos: BallGeos) {
    this.topMat = new THREE.MeshStandardMaterial({ color: 0xe11d2e, roughness: 0.25, metalness: 0.2, emissive: 0x3a0508, emissiveIntensity: 0.7 });
    this.bottomMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3, metalness: 0.1, emissive: 0x20242c, emissiveIntensity: 0.5 });
    this.bandMat = new THREE.MeshStandardMaterial({ color: 0x15171d, roughness: 0.4, metalness: 0.4 });
    this.buttonMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, emissive: 0x7dd3fc, emissiveIntensity: 0.8, roughness: 0.25 });

    const top = new THREE.Mesh(geos.top, this.topMat);
    top.position.z = 0.32;
    this.hinge.position.z = -0.32;
    this.hinge.add(top);
    const bottom = new THREE.Mesh(geos.bottom, this.bottomMat);
    const band = new THREE.Mesh(geos.band, this.bandMat);
    const button = new THREE.Mesh(geos.button, this.buttonMat);
    button.rotation.x = Math.PI / 2;
    button.position.z = 0.33;
    this.group.add(this.hinge, bottom, band, button);

    this.flashMat = new THREE.SpriteMaterial({
      map: getGlowTexture(),
      color: 0xc9f7ff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    this.flash = new THREE.Sprite(this.flashMat);
    this.flash.visible = false;
    this.shockMat = new THREE.MeshBasicMaterial({
      color: 0xaef0ff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.shock = new THREE.Mesh(geos.ring, this.shockMat);
    this.shock.rotation.x = -Math.PI / 2;
    this.shock.visible = false;

    this.linePos = new Float32Array(BURST_LINES * 6);
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.BufferAttribute(this.linePos, 3));
    this.lineMat = new THREE.LineBasicMaterial({
      color: 0xe6fdff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.lines = new THREE.LineSegments(lg, this.lineMat);
    this.lines.frustumCulled = false;
    this.lines.visible = false;

    this.streamPos = new Float32Array(STREAM_COUNT * 3);
    this.streamSeeds = new Float32Array(STREAM_COUNT);
    for (let i = 0; i < STREAM_COUNT; i += 1) this.streamSeeds[i] = Math.random();
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(this.streamPos, 3));
    this.streamMat = new THREE.PointsMaterial({
      map: getGlowTexture(),
      color: 0xff1f4d,
      size: 0.38,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.stream = new THREE.Points(sg, this.streamMat);
    this.stream.frustumCulled = false;
    this.stream.visible = false;

    this.group.visible = false;
    scene.add(this.group, this.flash, this.shock, this.lines, this.stream);
    this.meshes.push(this.group, this.flash, this.shock, this.lines, this.stream);
  }

  setStyle(style: BallStyle) {
    if (style === 'master') {
      this.topMat.color.setHex(0x7e22ce);
      this.topMat.emissive.setHex(0x2a0a52);
      this.bandMat.color.setHex(0x15171d);
    } else if (style === 'cherish') {
      this.topMat.color.setHex(0xdc2626);
      this.bottomMat.color.setHex(0x1b1d24);
      this.bandMat.color.setHex(0xfacc15);
    } else {
      this.topMat.color.setHex(0xe11d2e);
      this.topMat.emissive.setHex(0x3a0508);
      this.bottomMat.color.setHex(0xf8fafc);
      this.bandMat.color.setHex(0x15171d);
    }
  }

  setLid(target: number) {
    this.lidTarget = target;
  }
  snapLid(v: number) {
    this.lidOpen = v;
    this.lidTarget = v;
  }

  startBurst(pos: THREE.Vector3) {
    this.burstT = 0;
    this.flash.position.copy(pos);
    this.shock.position.set(pos.x, 0.08, pos.z);
    this.lines.position.copy(pos);
    this.flash.visible = true;
    this.shock.visible = true;
    this.lines.visible = true;
  }

  flashOnce(pos: THREE.Vector3, size: number) {
    this.flash.position.copy(pos);
    this.flash.visible = true;
    this.flash.scale.set(size, size, 1);
    this.flashMat.opacity = 0.95;
    this.burstFlashOnly = true;
  }
  private burstFlashOnly = false;

  update(dt: number, reduced: boolean) {
    // Lid easing
    const k = Math.min(1, dt * 22);
    this.lidOpen += (this.lidTarget - this.lidOpen) * k;
    this.hinge.rotation.x = -this.lidOpen * 1.25;

    if (this.burstFlashOnly) {
      this.flashMat.opacity = Math.max(0, this.flashMat.opacity - dt * 4.5);
      if (this.flashMat.opacity <= 0.01) {
        this.burstFlashOnly = false;
        if (this.burstT < 0) this.flash.visible = false;
      }
    }

    if (this.burstT >= 0) {
      this.burstT += dt;
      const p = clamp01(this.burstT / 0.55);
      // blinding white-cyan flash
      const fs = 2.2 + p * 5.5;
      this.flash.scale.set(fs, fs, 1);
      this.flashMat.opacity = reduced ? 0.55 * (1 - p) : 0.95 * Math.pow(1 - p, 1.6);
      // shockwave ring
      const rs = 0.4 + p * 6.2;
      this.shock.scale.set(rs, rs, 1);
      this.shockMat.opacity = 0.75 * (1 - p);
      // expanding energy lines
      const r0 = 0.3 + p * 2.8;
      const r1 = r0 + 0.8 + p * 2.6;
      for (let i = 0; i < BURST_LINES; i += 1) {
        const a = (i / BURST_LINES) * Math.PI * 2;
        const el = ((i * 7) % 5) * 0.28 - 0.5; // vertical spread
        const cx = Math.cos(a);
        const cz = Math.sin(a);
        const cy = el * 0.55;
        const b = i * 6;
        this.linePos[b] = cx * r0;
        this.linePos[b + 1] = cy * r0 * 0.6;
        this.linePos[b + 2] = cz * r0;
        this.linePos[b + 3] = cx * r1;
        this.linePos[b + 4] = cy * r1 * 0.6;
        this.linePos[b + 5] = cz * r1;
      }
      (this.lines.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      this.lineMat.opacity = 0.9 * (1 - p);
      if (p >= 1) {
        this.burstT = -1;
        this.flash.visible = this.burstFlashOnly;
        this.shock.visible = false;
        this.lines.visible = false;
      }
    }

    if (this.streamActive) {
      this.stream.visible = true;
      this.streamMat.opacity = 0.95;
      const t = this.streamProgress;
      for (let i = 0; i < STREAM_COUNT; i += 1) {
        const seed = this.streamSeeds[i];
        const u = (seed + t * 1.9) % 1;
        const e = u * u * (3 - 2 * u);
        const swirl = Math.sin(u * 9 + seed * 20) * 0.35 * (1 - u);
        const b = i * 3;
        this.streamPos[b] = this.streamFrom.x + (this.streamTo.x - this.streamFrom.x) * e + swirl;
        this.streamPos[b + 1] =
          this.streamFrom.y + (this.streamTo.y - this.streamFrom.y) * e + Math.sin(u * 6 + seed * 9) * 0.3 * (1 - u) + (1 - u) * 0.4;
        this.streamPos[b + 2] = this.streamFrom.z + (this.streamTo.z - this.streamFrom.z) * e - swirl;
      }
      (this.stream.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    } else if (this.stream.visible) {
      this.streamMat.opacity = Math.max(0, this.streamMat.opacity - dt * 6);
      if (this.streamMat.opacity <= 0.02) this.stream.visible = false;
    }
  }

  dispose(scene: THREE.Scene) {
    for (const m of this.meshes) scene.remove(m);
    this.topMat.dispose();
    this.bottomMat.dispose();
    this.bandMat.dispose();
    this.buttonMat.dispose();
    this.flashMat.dispose();
    this.shockMat.dispose();
    this.lineMat.dispose();
    this.lines.geometry.dispose();
    this.streamMat.dispose();
    this.stream.geometry.dispose();
  }
}

// ---------------------------------------------------------------------------------------------
// Director: per-fighter release/callback state machine + boss + aura
// ---------------------------------------------------------------------------------------------
export interface DirectorMonInfo {
  name: string;
  pokemonId: number;
  speciesId: number;
  isShiny: boolean;
  artworkUrl: string;
  types: string[];
  cp: number;
}

export interface DirectorFighterInput {
  userId: string;
  isLocal: boolean;
  slotIndex: number;
  x: number;
  z: number;
  activeIdx: number;
  allFainted: boolean;
  hp: number[];
  squad: DirectorMonInfo[];
  dodgeUntil: number;
  iframeUntil: number;
}

type FighterPhase = 'empty' | 'releasing' | 'active' | 'recalling';

interface FighterVisual {
  userId: string;
  actors: Map<number, RaidActor>;
  shownIdx: number | null;
  phase: FighterPhase;
  t: number;
  openedFired: boolean;
  closedFired: boolean;
  rig: BallRig;
  start: THREE.Vector3;
  land: THREE.Vector3;
  ballPoint: THREE.Vector3;
  recallFrom: THREE.Vector3;
}

const LEGEND_IDS = new Set([144, 145, 146, 150, 151, 243, 244, 245, 249, 250, 251, 377, 378, 379, 380, 381, 382, 383, 384, 385, 386, 483, 484, 487, 489, 490, 491, 492, 493, 494, 643, 644, 646, 716, 717, 718, 791, 792, 800, 888, 889, 890]);

function ballStyleFor(mon: DirectorMonInfo | undefined): BallStyle {
  if (!mon) return 'poke';
  if (mon.isShiny) return 'cherish';
  if (LEGEND_IDS.has(mon.speciesId) || LEGEND_IDS.has(mon.pokemonId) || mon.cp >= 2400) return 'master';
  return 'poke';
}

export interface RaidActorDirectorOptions {
  ultra: boolean;
  reducedMotion: boolean;
  bossId: string;
  bossArtUrl: string;
  bossFallbackArtUrl?: string;
  bossPosture?: 'grounded' | 'floating' | 'serpentine';
  bossHoverY?: number;
  bossHeight: number;
  auraHex: number;
  secondaryHex: number;
}

export class RaidActorDirector {
  readonly boss = new RaidActor(true);
  readonly bossCenter = new THREE.Vector3();
  private fighters = new Map<string, FighterVisual>();
  private geos: BallGeos;
  private disposed = false;
  private bossGlow: THREE.Sprite;
  private bossGlowMat: THREE.SpriteMaterial;
  // Volumetric glowing spawn vortex shown on the boss pedestal while high-poly 3D GLB loads (NEVER Pikachu!)
  private spawnVortexGroup: THREE.Group;
  private spawnOrbMesh: THREE.Mesh;
  private spawnRingA: THREE.Mesh;
  private spawnRingB: THREE.Mesh;
  private spawnVortexFade = 1;
  // Volumetric boss pedestal god-ray column & roar shockwave pulse
  private bossGodRay: THREE.Mesh;
  private bossGodRayMat: THREE.MeshBasicMaterial;
  private roarFlareAmt = 0;
  private shards: THREE.InstancedMesh;
  private shardGeo: THREE.OctahedronGeometry;
  private shardMat: THREE.MeshBasicMaterial;
  private shardDummy = new THREE.Object3D();
  private crackle: THREE.LineSegments;
  private crackleGeo: THREE.BufferGeometry;
  private crackleMat: THREE.LineBasicMaterial;
  private cracklePos: Float32Array;
  private crackleAccum = 0;
  private solar: THREE.Points;
  private solarGeo: THREE.BufferGeometry;
  private solarMat: THREE.PointsMaterial;
  private solarPos: Float32Array;
  private solarSeed: Float32Array;
  private tmpV = new THREE.Vector3();
  private camFwd = new THREE.Vector3();
  private camRight = new THREE.Vector3();

  constructor(private scene: THREE.Scene, private opts: RaidActorDirectorOptions) {
    this.geos = {
      top: new THREE.SphereGeometry(0.32, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2),
      bottom: new THREE.SphereGeometry(0.32, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
      band: new THREE.TorusGeometry(0.325, 0.022, 8, 28),
      button: new THREE.CylinderGeometry(0.08, 0.08, 0.05, 16),
      ring: new THREE.RingGeometry(0.88, 1, 44),
      stream: null,
    };
    this.geos.band.rotateX(Math.PI / 2);

    const h = opts.bossHeight;
    this.bossCenter.set(0, h * 0.58, 0);
    scene.add(this.boss.root);

    // Boss glow
    this.bossGlowMat = new THREE.SpriteMaterial({
      map: getGlowTexture(),
      color: opts.auraHex,
      transparent: true,
      opacity: 0.4,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    this.bossGlow = new THREE.Sprite(this.bossGlowMat);
    this.bossGlow.scale.set(h * 2.1, h * 2.1, 1);
    this.bossGlow.position.set(0, h * 0.55, -0.6);
    scene.add(this.bossGlow);

    // Volumetric Boss Pedestal God-Ray Beam (tinted to boss elemental aura, clamped against whiteout)
    const godRayGeo = new THREE.CylinderGeometry(h * 0.48, h * 0.88, 17, 24, 1, true);
    this.bossGodRayMat = new THREE.MeshBasicMaterial({
      color: opts.auraHex,
      transparent: true,
      opacity: opts.ultra ? 0.14 : 0.09,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
      fog: false,
    });
    this.bossGodRay = new THREE.Mesh(godRayGeo, this.bossGodRayMat);
    this.bossGodRay.name = 'raid_boss_volumetric_god_ray';
    this.bossGodRay.position.set(0, 8.5, 0);
    scene.add(this.bossGodRay);

    // Volumetric Glowing Spawn Vortex / Energy Orb shown ONLY while high-poly 3D boss GLB is loading
    this.spawnVortexGroup = new THREE.Group();
    this.spawnVortexGroup.name = 'raid_boss_loading_vortex';
    this.spawnVortexGroup.position.set(0, h * 0.48, 0);
    this.spawnOrbMesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(h * 0.24, 2),
      new THREE.MeshBasicMaterial({
        color: opts.auraHex,
        transparent: true,
        opacity: 0.75,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.spawnRingA = new THREE.Mesh(
      new THREE.TorusGeometry(h * 0.42, 0.09, 10, 40),
      new THREE.MeshBasicMaterial({
        color: opts.secondaryHex,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.spawnRingB = new THREE.Mesh(
      new THREE.TorusGeometry(h * 0.34, 0.07, 10, 36),
      new THREE.MeshBasicMaterial({
        color: opts.auraHex,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.spawnRingA.rotation.x = Math.PI * 0.36;
    this.spawnRingB.rotation.y = Math.PI * 0.4;
    this.spawnVortexGroup.add(this.spawnOrbMesh, this.spawnRingA, this.spawnRingB);
    scene.add(this.spawnVortexGroup);

    // Orbiting crystal shards
    this.shardGeo = new THREE.OctahedronGeometry(0.3, 0);
    this.shardMat = new THREE.MeshBasicMaterial({
      color: opts.auraHex,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const shardCount = opts.ultra ? 30 : 14;
    this.shards = new THREE.InstancedMesh(this.shardGeo, this.shardMat, shardCount);
    this.shards.frustumCulled = false;
    scene.add(this.shards);

    // Crackling solar arcs
    const segs = opts.ultra ? 12 : 6;
    this.cracklePos = new Float32Array(segs * 5 * 6);
    this.crackleGeo = new THREE.BufferGeometry();
    this.crackleGeo.setAttribute('position', new THREE.BufferAttribute(this.cracklePos, 3));
    this.crackleMat = new THREE.LineBasicMaterial({
      color: 0xfff1b0,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.crackle = new THREE.LineSegments(this.crackleGeo, this.crackleMat);
    this.crackle.frustumCulled = false;
    scene.add(this.crackle);

    // Rising solar light particles
    const sc = opts.ultra ? 110 : 50;
    this.solarPos = new Float32Array(sc * 3);
    this.solarSeed = new Float32Array(sc);
    for (let i = 0; i < sc; i += 1) this.solarSeed[i] = Math.random();
    this.solarGeo = new THREE.BufferGeometry();
    this.solarGeo.setAttribute('position', new THREE.BufferAttribute(this.solarPos, 3));
    this.solarMat = new THREE.PointsMaterial({
      map: getGlowTexture(),
      color: opts.secondaryHex,
      size: 0.32,
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.solar = new THREE.Points(this.solarGeo, this.solarMat);
    this.solar.frustumCulled = false;
    scene.add(this.solar);
  }

  // ---- Boss ----
  loadBoss(glbUrl: string | null, fallbackArtUrl?: string | null, hoverYOverride?: number) {
    const h = this.opts.bossHeight;
    const hoverY = hoverYOverride ?? this.opts.bossHoverY ?? h * 0.04;
    this.spawnVortexFade = 1;
    this.spawnVortexGroup.visible = true;
    void this.boss
      .load({
        glbUrl,
        artUrl: this.opts.bossArtUrl,
        fallbackArtUrl: fallbackArtUrl || this.opts.bossFallbackArtUrl || null,
        height: h,
        maxExtent: h * 1.7,
        hoverY,
        posture: this.opts.bossPosture || 'grounded',
        auraHex: this.opts.auraHex,
        secondaryHex: this.opts.secondaryHex,
      })
      .then(() => {
        if (!this.disposed) {
          this.boss.root.visible = true;
          this.boss.trigger('roar', 0.9, this.opts.auraHex);
          this.roarFlareAmt = 1;
        }
      });
  }

  updateBoss(
    dt: number,
    nowMs: number,
    introOffsetY: number,
    facingX: number,
    facingZ: number,
    state: { stagger: boolean; enraged: boolean; shieldActive: boolean }
  ) {
    const h = this.opts.bossHeight;
    this.boss.root.position.set(0, 0, 0);
    this.boss.root.rotation.y = Math.atan2(facingX, facingZ);
    this.boss.setGlow(state.stagger ? 0xbae6fd : state.enraged ? 0xff3355 : 0xffffff, state.stagger ? 0.35 : state.enraged ? 0.22 : 0);
    this.boss.update(dt, nowMs, this.opts.reducedMotion, introOffsetY);

    const t = nowMs * 0.001;
    const reduced = this.opts.reducedMotion;
    const cy = h * 0.55 + introOffsetY;
    this.roarFlareAmt = Math.max(0, this.roarFlareAmt - dt * 1.45);

    // Animate & cleanly fade out the volumetric spawn vortex once the true 3D boss model is ready
    if (this.spawnVortexGroup.visible) {
      if (this.boss.ready) {
        this.spawnVortexFade = Math.max(0, this.spawnVortexFade - dt * 3.2);
      }
      this.spawnVortexGroup.position.set(0, cy, 0);
      const pulse = (reduced ? 1 : 1 + Math.sin(t * 7) * 0.1) * Math.max(0.01, this.spawnVortexFade);
      this.spawnVortexGroup.scale.setScalar(pulse);
      if (!reduced) {
        this.spawnOrbMesh.rotation.y = t * 2.8;
        this.spawnRingA.rotation.z = t * 3.6;
        this.spawnRingB.rotation.x = -t * 3.1;
      }
      (this.spawnOrbMesh.material as THREE.MeshBasicMaterial).opacity = 0.72 * this.spawnVortexFade;
      (this.spawnRingA.material as THREE.MeshBasicMaterial).opacity = 0.82 * this.spawnVortexFade;
      (this.spawnRingB.material as THREE.MeshBasicMaterial).opacity = 0.76 * this.spawnVortexFade;
      if (this.spawnVortexFade <= 0.01) {
        this.spawnVortexGroup.visible = false;
      }
    }

    // Boss pedestal volumetric god-ray flares gently on roars & phase shifts (clamped to avoid blowout)
    const baseRayOp = this.opts.ultra ? 0.13 : 0.085;
    this.bossGodRayMat.opacity = Math.min(
      0.28,
      baseRayOp + this.roarFlareAmt * 0.13 + (state.enraged ? 0.04 : 0) + (reduced ? 0 : Math.sin(t * 1.9) * 0.02)
    );
    const rayScale = 1 + this.roarFlareAmt * 0.24;
    this.bossGodRay.scale.set(rayScale, 1, rayScale);

    this.bossGlow.position.set(0, cy, -0.6);
    this.bossGlowMat.opacity =
      (state.enraged ? 0.46 : 0.34) + this.roarFlareAmt * 0.16 + (reduced ? 0 : Math.sin(t * 1.8) * 0.06);

    // Subtle orbiting elemental wisps for floating/psychic/necrozma bosses (Azelf, Lunala, Hoopa, Necrozma, etc.)
    this.shards.visible =
      Boolean(this.opts.bossId.includes('necrozma')) || this.opts.bossPosture === 'floating';
    if (this.shards.visible) {
      const n = this.shards.count;
      for (let i = 0; i < n; i += 1) {
        const a = t * (0.35 + (i % 3) * 0.08) + (i / n) * Math.PI * 2;
        const r = h * (0.5 + (i % 5) * 0.06);
        this.shardDummy.position.set(Math.cos(a) * r, cy + Math.sin(t * 0.9 + i) * h * 0.2 + ((i % 4) - 1.5) * h * 0.12, Math.sin(a) * r);
        this.shardDummy.rotation.set(t * 1.3 + i, t * 0.9, 0);
        this.shardDummy.scale.set(0.35, 0.75, 0.35);
        this.shardDummy.updateMatrix();
        this.shards.setMatrixAt(i, this.shardDummy.matrix);
      }
      this.shards.instanceMatrix.needsUpdate = true;
    }

    // Crackle: regenerate jagged arcs ~12 Hz
    this.crackleAccum += dt;
    if (this.crackleAccum >= 0.085 && !reduced) {
      this.crackleAccum = 0;
      const arcs = this.cracklePos.length / 30;
      for (let a = 0; a < arcs; a += 1) {
        const th = Math.random() * Math.PI * 2;
        const ph = Math.acos(2 * Math.random() - 1);
        const dirx = Math.sin(ph) * Math.cos(th);
        const diry = Math.cos(ph);
        const dirz = Math.sin(ph) * Math.sin(th);
        let px = dirx * h * 0.3;
        let py = cy + diry * h * 0.4;
        let pz = dirz * h * 0.3;
        for (let s = 0; s < 5; s += 1) {
          const b = (a * 5 + s) * 6;
          this.cracklePos[b] = px;
          this.cracklePos[b + 1] = py;
          this.cracklePos[b + 2] = pz;
          px += dirx * h * 0.12 + (Math.random() - 0.5) * h * 0.1;
          py += diry * h * 0.12 + (Math.random() - 0.5) * h * 0.1;
          pz += dirz * h * 0.12 + (Math.random() - 0.5) * h * 0.1;
          this.cracklePos[b + 3] = px;
          this.cracklePos[b + 4] = py;
          this.cracklePos[b + 5] = pz;
        }
      }
      (this.crackleGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    }
    this.crackleMat.opacity = reduced ? 0.25 : 0.55 + Math.random() * 0.4;

    // Solar particles rise around boss
    const sn = this.solarSeed.length;
    for (let i = 0; i < sn; i += 1) {
      const seed = this.solarSeed[i];
      const u = (seed + t * (0.12 + seed * 0.1)) % 1;
      const a = seed * 40 + t * 0.4;
      const r = h * (0.25 + seed * 0.35);
      const b = i * 3;
      this.solarPos[b] = Math.cos(a) * r;
      this.solarPos[b + 1] = u * h * 1.25 + introOffsetY;
      this.solarPos[b + 2] = Math.sin(a) * r;
    }
    (this.solarGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }

  triggerBoss(kind: AnimKind, dur: number, color = 0xfff1b0) {
    this.boss.trigger(kind, dur, color);
    if (kind === 'roar' || kind === 'attack') {
      this.roarFlareAmt = Math.max(this.roarFlareAmt, kind === 'roar' ? 1 : 0.65);
    }
  }

  // ---- Fighters ----
  private resolveSpec(mon: DirectorMonInfo): ActorLoadSpec {
    let glbUrl: string | null = null;
    let height = 1.5;
    let maxExtent = 2.6;
    let hoverY = 0;
    try {
      const meta = resolvePartnerPokemonMeta({
        avatarKey: mon.name,
        avatarUrl: mon.artworkUrl,
        dexId: mon.pokemonId || mon.speciesId,
        speciesId: mon.speciesId || mon.pokemonId,
        isShiny: mon.isShiny,
      }) as any;
      glbUrl = (mon.isShiny && meta?.shinyGlbUrl) || meta?.configuredGlbUrl || null;
      const spec = resolvePokemon3DScaleSpec(mon.name, 'arena', mon.types) as any;
      height = Math.max(1.0, Number(spec?.targetHeight) || 1.5);
      maxExtent = Math.max(1.8, Number(spec?.maxExtent) || 2.6);
      hoverY = Number(spec?.hoverY) || 0;
    } catch {
      // fall through to sprite fallback
    }
    const fallbackArtUrl = mon.speciesId
      ? `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${mon.speciesId}.png`
      : null;
    return { glbUrl, artUrl: mon.artworkUrl, fallbackArtUrl, height, maxExtent, hoverY };
  }

  private getVisual(f: DirectorFighterInput): FighterVisual {
    let v = this.fighters.get(f.userId);
    if (v) return v;
    const rig = new BallRig(this.scene, this.geos);
    v = {
      userId: f.userId,
      actors: new Map(),
      shownIdx: null,
      phase: 'empty',
      t: 0,
      openedFired: false,
      closedFired: false,
      rig,
      start: new THREE.Vector3(),
      land: new THREE.Vector3(),
      ballPoint: new THREE.Vector3(),
      recallFrom: new THREE.Vector3(),
    };
    this.fighters.set(f.userId, v);
    return v;
  }

  private getActor(v: FighterVisual, f: DirectorFighterInput, idx: number): RaidActor | null {
    const mon = f.squad[idx];
    if (!mon) return null;
    let a = v.actors.get(idx);
    if (!a) {
      a = new RaidActor(false);
      this.scene.add(a.root);
      v.actors.set(idx, a);
      void a.load(this.resolveSpec(mon));
    }
    return a;
  }

  /** Warm the cache for the local player's full squad so swaps never stall. */
  preloadSquad(f: DirectorFighterInput) {
    const v = this.getVisual(f);
    f.squad.forEach((_, idx) => {
      this.getActor(v, f, idx);
    });
  }

  triggerFighter(userId: string, kind: AnimKind, dur = 0.4, color = 0xffffff, dir = 1) {
    const v = this.fighters.get(userId);
    if (!v || v.shownIdx === null) return;
    v.actors.get(v.shownIdx)?.trigger(kind, dur, color, dir);
  }

  getFighterHead(userId: string, out: THREE.Vector3, fx: number, fz: number): THREE.Vector3 {
    const v = this.fighters.get(userId);
    const a = v && v.shownIdx !== null ? v.actors.get(v.shownIdx) : null;
    return out.set(fx, (a ? a.topY : 1.6) + 0.7, fz);
  }

  syncFighter(
    f: DirectorFighterInput,
    nowMs: number,
    dt: number,
    camera: THREE.Camera,
    releaseGateOpen: boolean
  ) {
    if (this.disposed) return;
    const reduced = this.opts.reducedMotion;
    const v = this.getVisual(f);
    const desired: number | null = f.allFainted ? null : f.activeIdx;
    const yaw = Math.atan2(-f.x, -f.z);

    // ---- Start transitions ----
    if (v.phase === 'active' && v.shownIdx !== desired) {
      v.phase = 'recalling';
      v.t = 0;
      v.openedFired = false;
      v.closedFired = false;
      const a = v.actors.get(v.shownIdx as number);
      const topY = a ? a.topY : 1.6;
      v.ballPoint.set(f.x, Math.min(3.2, topY * 0.9 + 0.8), f.z);
      v.recallFrom.set(f.x, topY * 0.45, f.z);
      const mon = f.squad[v.shownIdx as number];
      v.rig.setStyle(ballStyleFor(mon));
      v.rig.group.visible = true;
      v.rig.group.position.copy(v.ballPoint);
      v.rig.group.scale.setScalar(0.01);
      v.rig.group.rotation.set(0, yaw, 0);
      v.rig.snapLid(1);
      v.rig.streamFrom.copy(v.recallFrom);
      v.rig.streamTo.copy(v.ballPoint);
      v.rig.streamActive = true;
      v.rig.streamProgress = 0;
      playSfx('sfx-raid-ball-callback');
    } else if (v.phase === 'empty' && desired !== null && releaseGateOpen) {
      const actor = this.getActor(v, f, desired);
      if (actor) {
        v.phase = 'releasing';
        v.t = 0;
        v.openedFired = false;
        v.shownIdx = desired;
        actor.matP = 0;
        actor.disP = 0;
        actor.root.visible = false;
        const mon = f.squad[desired];
        v.rig.setStyle(ballStyleFor(mon));
        v.rig.snapLid(0);
        v.land.set(f.x, 1.1, f.z);
        if (f.isLocal) {
          camera.getWorldDirection(this.camFwd);
          this.camRight.crossVectors(this.camFwd, camera.up).normalize();
          v.start
            .copy(camera.position)
            .addScaledVector(this.camFwd, 2.6)
            .addScaledVector(this.camRight, 0.15);
          v.start.y = Math.max(0.35, camera.position.y - 1.5);
        } else {
          const r = Math.hypot(f.x, f.z) || 1;
          v.start.set((f.x / r) * (r + 7), 1.2, (f.z / r) * (r + 7));
        }
        v.rig.group.visible = true;
        v.rig.group.scale.setScalar(1);
        v.rig.group.position.copy(v.start);
        playSfx('sfx-pokeball-throw');
      }
    }

    // ---- Advance phases ----
    const actor = v.shownIdx !== null ? v.actors.get(v.shownIdx) : null;
    if (v.phase === 'releasing' && actor) {
      const FLIGHT = 0.55;
      const MATERIALIZE = 0.5;
      const total = FLIGHT + MATERIALIZE + 0.1;
      // hold on landing until model is ready (max ~3.5s)
      const waitingForModel = v.t >= FLIGHT && !actor.ready && v.t < FLIGHT + 3.5;
      if (!waitingForModel) v.t += dt;
      else v.t = Math.max(v.t, FLIGHT);
      v.land.set(f.x, 1.1, f.z);
      if (v.t < FLIGHT) {
        const u = clamp01(v.t / FLIGHT);
        v.rig.group.position.lerpVectors(v.start, v.land, u);
        v.rig.group.position.y += Math.sin(u * Math.PI) * 2.4;
        v.rig.group.rotation.x += dt * 16;
        v.rig.group.rotation.z += dt * 5;
        v.rig.setLid(0);
      } else {
        if (!v.openedFired) {
          v.openedFired = true;
          v.rig.group.position.copy(v.land);
          v.rig.group.rotation.set(0, yaw, 0);
          v.rig.setLid(1);
          v.rig.startBurst(v.land);
          playSfx('sfx-raid-ball-release');
          const mon = f.squad[v.shownIdx as number];
          if (mon && (f.isLocal || !reduced)) {
            window.setTimeout(() => {
              if (!this.disposed) playPokemonCry(mon.pokemonId, f.isLocal ? 0.8 : 0.4, mon.speciesId, 1);
            }, 180);
          }
          actor.root.visible = true;
        }
        const mp = clamp01((v.t - FLIGHT) / MATERIALIZE);
        actor.matP = mp;
        const ballFade = clamp01(1 - (v.t - FLIGHT - 0.25) / 0.25);
        v.rig.group.scale.setScalar(Math.max(0.01, ballFade));
        if (v.t >= total) {
          actor.matP = 1;
          v.rig.group.visible = false;
          v.rig.setLid(0);
          v.phase = 'active';
        }
      }
    } else if (v.phase === 'recalling') {
      const act = v.shownIdx !== null ? v.actors.get(v.shownIdx) : null;
      v.t += dt;
      const DISSOLVE = 0.7;
      const total = 0.95;
      v.rig.streamProgress = v.t;
      if (v.t < DISSOLVE) {
        const p = clamp01(v.t / DISSOLVE);
        v.rig.group.scale.setScalar(Math.max(0.01, easeOutBack(clamp01(v.t / 0.18))));
        v.rig.group.position.copy(v.ballPoint);
        v.rig.group.rotation.y += dt * 2;
        if (act) {
          act.disP = p;
          const e = p * p;
          act.root.position.set(
            f.x + (v.ballPoint.x - f.x) * e,
            (v.ballPoint.y - 0.8) * e,
            f.z + (v.ballPoint.z - f.z) * e
          );
          act.root.rotation.y = yaw;
          act.root.visible = true;
        }
      } else {
        if (!v.closedFired) {
          v.closedFired = true;
          if (act) {
            act.root.visible = false;
            act.disP = 1;
          }
          v.rig.streamActive = false;
          v.rig.snapLid(0);
          v.rig.flashOnce(v.ballPoint, 3.4);
        }
        const q = clamp01((v.t - DISSOLVE) / (total - DISSOLVE));
        v.rig.group.position.lerp(v.start.lengthSq() > 0 ? v.start : v.ballPoint, q * 0.25);
        v.rig.group.scale.setScalar(Math.max(0.01, 1 - q));
        if (v.t >= total) {
          v.rig.group.visible = false;
          if (act) {
            act.disP = 0;
            act.matP = 1;
          }
          v.shownIdx = null;
          v.phase = 'empty';
        }
      }
    }

    // ---- Position + animate every actor that owns this fighter ----
    v.actors.forEach((a, idx) => {
      if (a.disposed) return;
      const isShown = idx === v.shownIdx;
      if (isShown && v.phase !== 'recalling') {
        a.root.position.set(f.x, 0, f.z);
        a.root.rotation.y = yaw;
      } else if (!isShown) {
        a.root.visible = false;
      }
      if (isShown && v.phase === 'active' && !a.root.visible && a.ready) a.root.visible = true;
      if (a.root.visible) {
        const dodging = nowMs < f.dodgeUntil;
        a.setGlow(0x22d3ee, nowMs < f.iframeUntil && !dodging ? 0.22 : 0);
        a.update(dt, nowMs, reduced);
      }
    });
    v.rig.update(dt, reduced);
  }

  update(dt: number) {
    // Rig updates for fighters are driven by syncFighter; nothing else to advance here.
    void dt;
  }

  dispose() {
    this.disposed = true;
    this.fighters.forEach((v) => {
      v.actors.forEach((a) => a.dispose());
      v.actors.clear();
      v.rig.dispose(this.scene);
    });
    this.fighters.clear();
    this.boss.dispose();
    this.scene.remove(
      this.bossGlow,
      this.bossGodRay,
      this.spawnVortexGroup,
      this.shards,
      this.crackle,
      this.solar
    );
    this.bossGlowMat.dispose();
    this.bossGodRay.geometry.dispose();
    this.bossGodRayMat.dispose();
    disposeObject3D(this.spawnVortexGroup);
    this.shardGeo.dispose();
    this.shardMat.dispose();
    this.shards.dispose();
    this.crackleGeo.dispose();
    this.crackleMat.dispose();
    this.solarGeo.dispose();
    this.solarMat.dispose();
    this.geos.top.dispose();
    this.geos.bottom.dispose();
    this.geos.band.dispose();
    this.geos.button.dispose();
    this.geos.ring.dispose();
  }
}
