/**
 * Pokémon Legends — Shared 3D Stadium Depth Kit
 * Used by BOTH `/arena-3d/battle` (`Arena3DEnvironment.js`) and `/raid` (`raidStadium3D.ts`)
 *
 * Provides:
 *  1. Baked Ambient Occlusion contact shadow discs (grounds every Pokémon, rock, and aura ring).
 *  2. Procedural PBR Normal + Roughness maps & vertex height-relief displacement for 3D turf.
 *  3. GPU-instanced 3D grass blades (`InstancedMesh`) with zero-CPU-cost vertex wind sway,
 *     strictly concentrated on sidelines/corners/patches (clear center combat lane),
 *     non-additive PBR shading, and preset/FX caps.
 *  4. Layered 3D stadium architecture (inner bowl retaining wall, LED touchline ad boards,
 *     concourse railings, recessed tunnel portals, and depth-sorted tiered crowd clusters).
 *  5. Subtle camera-linked spatial parallax across outer stadium rim, floodlight towers,
 *     and sky dome with zero per-frame heap allocations.
 */

import * as THREE from 'three';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// =============================================================================
// 1. BAKED AMBIENT OCCLUSION CONTACT SHADOWS
// =============================================================================
let sharedContactShadowTex: THREE.CanvasTexture | null = null;

export function getContactShadowTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  if (sharedContactShadowTex) return sharedContactShadowTex;

  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.06, size / 2, size / 2, size * 0.48);
  grad.addColorStop(0, 'rgba(3, 7, 16, 0.72)');
  grad.addColorStop(0.38, 'rgba(4, 9, 18, 0.48)');
  grad.addColorStop(0.72, 'rgba(4, 9, 18, 0.16)');
  grad.addColorStop(1, 'rgba(4, 9, 18, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  sharedContactShadowTex = tex;
  return tex;
}

export function createContactShadowMesh(
  radius = 1.15,
  opacity = 0.68,
  yOffset = 0.018
): THREE.Mesh {
  const tex = getContactShadowTexture();
  const geo = new THREE.CircleGeometry(radius, 28);
  const mat = new THREE.MeshBasicMaterial({
    map: tex || null,
    color: tex ? 0xffffff : 0x050914,
    transparent: true,
    opacity,
    blending: THREE.NormalBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'ao_contact_shadow';
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = yOffset;
  mesh.renderOrder = 1;
  return mesh;
}

// =============================================================================
// 2. PBR TURF NORMAL + ROUGHNESS MAPS & SUBTLE VERTEX HEIGHT RELIEF
// =============================================================================
export interface PitchPbrMaps {
  normalMap: THREE.CanvasTexture | null;
  roughnessMap: THREE.CanvasTexture | null;
}

export function createPitchNormalAndRoughnessMaps(
  size = 512,
  seed = 104729,
  repeatX = 4,
  repeatY = 3,
  anisotropy = 4
): PitchPbrMaps {
  if (typeof document === 'undefined') {
    return { normalMap: null, roughnessMap: null };
  }

  const rnd = mulberry32(seed);
  const w = Math.max(128, size);
  const h = Math.max(128, size);

  // Build deterministic heightfield for Sobel normal map + roughness variation
  const heights = new Float32Array(w * h);
  for (let y = 0; y < h; y += 1) {
    const stripeWave = Math.sin((y / h) * Math.PI * 16) * 0.08;
    for (let x = 0; x < w; x += 1) {
      const fine = (rnd() - 0.5) * 0.55;
      const tuft = Math.sin(x * 0.19 + y * 0.07) * Math.cos(y * 0.21 - x * 0.05) * 0.22;
      heights[y * w + x] = 0.5 + stripeWave + fine + tuft;
    }
  }

  // Normal map canvas (tangent-space RGB)
  const nCanvas = document.createElement('canvas');
  nCanvas.width = w;
  nCanvas.height = h;
  const nCtx = nCanvas.getContext('2d');
  let normalMap: THREE.CanvasTexture | null = null;
  if (nCtx) {
    const img = nCtx.createImageData(w, h);
    const data = img.data;
    const strength = 1.65;
    for (let y = 0; y < h; y += 1) {
      const ym = (y - 1 + h) % h;
      const yp = (y + 1) % h;
      for (let x = 0; x < w; x += 1) {
        const xm = (x - 1 + w) % w;
        const xp = (x + 1) % w;
        const dx = (heights[y * w + xp] - heights[y * w + xm]) * strength;
        const dy = (heights[yp * w + x] - heights[ym * w + x]) * strength;
        const nx = -dx;
        const ny = -dy;
        const nz = 1.0;
        const inv = 1 / Math.hypot(nx, ny, nz);
        const idx = (y * w + x) * 4;
        data[idx] = Math.round((nx * inv * 0.5 + 0.5) * 255);
        data[idx + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
        data[idx + 2] = Math.round((nz * inv * 0.5 + 0.5) * 255);
        data[idx + 3] = 255;
      }
    }
    nCtx.putImageData(img, 0, 0);
    normalMap = new THREE.CanvasTexture(nCanvas);
    normalMap.wrapS = THREE.RepeatWrapping;
    normalMap.wrapT = THREE.RepeatWrapping;
    normalMap.repeat.set(repeatX, repeatY);
    normalMap.anisotropy = anisotropy;
    normalMap.needsUpdate = true;
  }

  // Roughness map canvas (matte dirt/worn paths vs slightly dewy turf blades)
  const rCanvas = document.createElement('canvas');
  rCanvas.width = w;
  rCanvas.height = h;
  const rCtx = rCanvas.getContext('2d');
  let roughnessMap: THREE.CanvasTexture | null = null;
  if (rCtx) {
    const img = rCtx.createImageData(w, h);
    const data = img.data;
    for (let i = 0; i < w * h; i += 1) {
      // Keep roughness firmly in matte range (0.72..0.95) so turf never glares white
      const rough = Math.max(0.72, Math.min(0.96, 0.84 + (0.5 - heights[i]) * 0.18));
      const v = Math.round(rough * 255);
      const idx = i * 4;
      data[idx] = v;
      data[idx + 1] = v;
      data[idx + 2] = v;
      data[idx + 3] = 255;
    }
    rCtx.putImageData(img, 0, 0);
    roughnessMap = new THREE.CanvasTexture(rCanvas);
    roughnessMap.wrapS = THREE.RepeatWrapping;
    roughnessMap.wrapT = THREE.RepeatWrapping;
    roughnessMap.repeat.set(repeatX, repeatY);
    roughnessMap.anisotropy = anisotropy;
    roughnessMap.needsUpdate = true;
  }

  return { normalMap, roughnessMap };
}

/**
 * Applies subtle 3D vertex relief to an XZ-plane or XY-plane turf BufferGeometry:
 * - Slight pitch crown & gentle recessed seam around the center circle and goal boxes.
 * - Organic micro-undulation near the sidelines (kept <= 0.045 units so fighters never clip).
 */
export function applyTurfHeightRelief(
  geometry: THREE.BufferGeometry,
  opts: {
    shape: 'rect' | 'circle';
    halfWidth?: number;
    halfDepth?: number;
    radius?: number;
    amplitude?: number;
    isXYPlane?: boolean;
  }
): void {
  const pos = geometry.attributes.position as THREE.BufferAttribute | undefined;
  if (!pos) return;
  const amp = opts.amplitude ?? 0.036;
  const hw = opts.halfWidth ?? 12;
  const hd = opts.halfDepth ?? 8;
  const R = opts.radius ?? 18;

  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const second = opts.isXYPlane ? pos.getY(i) : pos.getZ(i);
    const r = Math.hypot(x, second);

    let relief = 0;
    if (opts.shape === 'rect') {
      const nx = x / Math.max(1, hw);
      const nz = second / Math.max(1, hd);
      // Subtle center-circle pressed bevel (radius ~2.2)
      const centerRingGroove = -Math.exp(-Math.pow((r - 2.2) / 0.55, 2)) * amp * 0.65;
      // Subtle goal-box wear indentation at left/right touchlines
      const goalBoxL = Math.exp(-Math.pow((Math.abs(x + hw * 0.72)) / 1.4, 2) - Math.pow(second / (hd * 0.52), 2));
      const goalBoxR = Math.exp(-Math.pow((Math.abs(x - hw * 0.72)) / 1.4, 2) - Math.pow(second / (hd * 0.52), 2));
      const boxWear = -(goalBoxL + goalBoxR) * amp * 0.55;
      // Gentle outer sideline mounding + organic micro-ripple
      const edgeFactor = Math.min(1, Math.max(0, Math.max(Math.abs(nx), Math.abs(nz)) - 0.58) / 0.42);
      const ripple = (Math.sin(x * 0.85) * Math.cos(second * 0.95) * 0.5 + Math.sin((x + second) * 1.4) * 0.35) * amp * (0.28 + edgeFactor * 0.72);
      // Gentle crown drainage arch
      const crown = (1 - Math.min(1, (nx * nx + nz * nz) * 0.45)) * amp * 0.32;
      relief = crown + centerRingGroove + boxWear + ripple;
    } else {
      const nr = r / Math.max(1, R);
      // Subtle battle-worn center bowl dip + outer grass rim undulation
      const centerDip = -Math.exp(-Math.pow(nr / 0.34, 2)) * amp * 0.7;
      const midRingGroove = -Math.exp(-Math.pow((nr - 0.62) / 0.055, 2)) * amp * 0.5;
      const outerWave = Math.max(0, nr - 0.52) * (Math.sin(x * 0.65) * Math.cos(second * 0.7) * amp * 1.15);
      relief = centerDip + midRingGroove + outerWave;
    }

    if (opts.isXYPlane) {
      pos.setZ(i, pos.getZ(i) + relief);
    } else {
      pos.setY(i, pos.getY(i) + relief);
    }
  }
  pos.needsUpdate = true;
  geometry.computeVertexNormals();
}

/**
 * Builds a subdivided radial disc geometry for circular stadiums (so vertex height relief works cleanly!).
 */
export function createSubdividedDiscGeometry(
  radius: number,
  radialSegments = 56,
  rings = 14
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // Center vertex
  positions.push(0, 0, 0);
  uvs.push(0.5, 0.5);

  for (let rIdx = 1; rIdx <= rings; rIdx += 1) {
    const frac = rIdx / rings;
    const curR = frac * radius;
    for (let s = 0; s < radialSegments; s += 1) {
      const a = (s / radialSegments) * Math.PI * 2;
      const x = Math.cos(a) * curR;
      const y = Math.sin(a) * curR;
      positions.push(x, y, 0);
      uvs.push(0.5 + (x / (radius * 2)), 0.5 + (y / (radius * 2)));
    }
  }

  // Center fan
  for (let s = 0; s < radialSegments; s += 1) {
    const next = (s + 1) % radialSegments;
    indices.push(0, 1 + s, 1 + next);
  }

  // Concentric quad rings
  for (let rIdx = 1; rIdx < rings; rIdx += 1) {
    const ringStart = 1 + (rIdx - 1) * radialSegments;
    const nextStart = 1 + rIdx * radialSegments;
    for (let s = 0; s < radialSegments; s += 1) {
      const next = (s + 1) % radialSegments;
      const a = ringStart + s;
      const b = ringStart + next;
      const c = nextStart + s;
      const d = nextStart + next;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// =============================================================================
// 3. GPU-INSTANCED 3D GRASS BLADES (SIDELINES, CORNERS & PATCHES — CLEAR CENTER)
// =============================================================================
export interface InstancedTurfGrassOptions {
  shape: 'rect' | 'circle';
  halfWidth?: number;
  halfDepth?: number;
  radius?: number;
  count: number;
  baseColorHex: string;
  tipColorHex: string;
  seed?: number;
  receiveShadow?: boolean;
  extraPatchCenters?: Array<{ x: number; z: number; rx: number; rz: number }>;
}

export interface InstancedTurfGrassHandle {
  mesh: THREE.InstancedMesh;
  update: (elapsedSec: number, windEnabled?: boolean) => void;
  dispose: () => void;
}

function createCrossedGrassTuftGeometry(): THREE.BufferGeometry {
  // Two crossed, gently arched tapered blades per tuft (12 triangles, grounded at y = 0)
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const bladeConfigs = [
    { angle: 0, width: 0.075, height: 0.34, lean: 0.055 },
    { angle: Math.PI * 0.36, width: 0.068, height: 0.29, lean: -0.048 },
    { angle: Math.PI * 0.72, width: 0.062, height: 0.25, lean: 0.04 },
  ];

  let vOffset = 0;
  for (const cfg of bladeConfigs) {
    const c = Math.cos(cfg.angle);
    const s = Math.sin(cfg.angle);
    const hw0 = cfg.width * 0.5;
    const hw1 = cfg.width * 0.3;
    const hMid = cfg.height * 0.54;
    const hTop = cfg.height;
    const lMid = cfg.lean * 0.35;
    const lTop = cfg.lean;

    // 5 vertices: baseL, baseR, midL, midR, tip
    const pts = [
      [-hw0 * c, 0, -hw0 * s, 0, 0],
      [hw0 * c, 0, hw0 * s, 1, 0],
      [-hw1 * c - lMid * s, hMid, -hw1 * s + lMid * c, 0.15, 0.54],
      [hw1 * c - lMid * s, hMid, hw1 * s + lMid * c, 0.85, 0.54],
      [-lTop * s, hTop, lTop * c, 0.5, 1.0],
    ];
    for (const [px, py, pz, u, v] of pts) {
      positions.push(px, py, pz);
      normals.push(-s * 0.25, 0.94, c * 0.25);
      uvs.push(u, v);
    }

    indices.push(
      vOffset + 0, vOffset + 1, vOffset + 2,
      vOffset + 1, vOffset + 3, vOffset + 2,
      vOffset + 2, vOffset + 3, vOffset + 4
    );
    vOffset += 5;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function createInstancedTurfGrass(
  opts: InstancedTurfGrassOptions
): InstancedTurfGrassHandle {
  const safeCount = Math.max(1, Math.min(1400, Math.floor(opts.count)));
  const rnd = mulberry32(opts.seed ?? 0x9e3779b9);

  const geo = createCrossedGrassTuftGeometry();
  const windUniform = { value: 0 };

  // Non-additive PBR grass material with zero-CPU-cost vertex wind sway
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.82,
    metalness: 0.02,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uWindTime;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float bladeTip = clamp(position.y * 3.1, 0.0, 1.0);
        vec3 instOrigin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        float sway = sin(uWindTime * 2.1 + instOrigin.x * 0.55 + instOrigin.z * 0.45) * 0.075 * bladeTip * bladeTip;
        transformed.x += sway;
        transformed.z += sway * 0.45;`
      );
  };

  const mesh = new THREE.InstancedMesh(geo, mat, safeCount);
  mesh.name = 'instanced_turf_grass';
  mesh.receiveShadow = Boolean(opts.receiveShadow);
  mesh.castShadow = false; // Keeps GPU shadow pass fast and prevents noisy speckled shadows
  mesh.frustumCulled = true;

  const baseCol = new THREE.Color(opts.baseColorHex);
  const tipCol = new THREE.Color(opts.tipColorHex);
  const tmpCol = new THREE.Color();
  const dummy = new THREE.Object3D();

  const hw = opts.halfWidth ?? 12;
  const hd = opts.halfDepth ?? 8;
  const R = opts.radius ?? 18;
  const patches = opts.extraPatchCenters || [];

  let placed = 0;
  let attempts = 0;
  const maxAttempts = safeCount * 8;

  // Allocate ~24% of tufts to explicit tall_grass cover patches when provided
  const patchQuota = patches.length > 0 ? Math.floor(safeCount * 0.24) : 0;

  while (placed < safeCount && attempts < maxAttempts) {
    attempts += 1;
    let x = 0;
    let z = 0;

    if (placed < patchQuota && patches.length > 0) {
      const p = patches[placed % patches.length];
      const ang = rnd() * Math.PI * 2;
      const rad = Math.sqrt(rnd()) * 0.92;
      x = p.x + Math.cos(ang) * p.rx * rad;
      z = p.z + Math.sin(ang) * p.rz * rad;
    } else if (opts.shape === 'rect') {
      // Sidelines & corner pockets — strictly exclude the center combat lane!
      const band = rnd();
      if (band < 0.44) {
        // North / South sidelines
        x = (rnd() * 2 - 1) * (hw + 0.65);
        const side = rnd() < 0.5 ? -1 : 1;
        z = side * (hd * (0.64 + rnd() * 0.42));
      } else if (band < 0.78) {
        // East / West sidelines
        const side = rnd() < 0.5 ? -1 : 1;
        x = side * (hw * (0.74 + rnd() * 0.32));
        z = (rnd() * 2 - 1) * (hd + 0.55);
      } else {
        // Lush corner clusters
        const sx = rnd() < 0.5 ? -1 : 1;
        const sz = rnd() < 0.5 ? -1 : 1;
        x = sx * (hw * (0.62 + rnd() * 0.42));
        z = sz * (hd * (0.56 + rnd() * 0.48));
      }
      // Hard guard: never spawn inside center combat lane
      if (Math.abs(x) < hw * 0.66 && Math.abs(z) < hd * 0.54) {
        continue;
      }
    } else {
      // Circular raid pitch: ring strictly outside the inner combat core (0.58R..1.03R)
      const a = rnd() * Math.PI * 2;
      const rFrac = 0.58 + Math.pow(rnd(), 0.75) * 0.44;
      x = Math.cos(a) * R * rFrac;
      z = Math.sin(a) * R * rFrac;
    }

    const scaleY = 0.72 + rnd() * 0.78;
    const scaleXZ = 0.8 + rnd() * 0.65;
    dummy.position.set(x, 0.005, z);
    dummy.rotation.set((rnd() - 0.5) * 0.14, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.14);
    dummy.scale.set(scaleXZ, scaleY, scaleXZ);
    dummy.updateMatrix();
    mesh.setMatrixAt(placed, dummy.matrix);

    tmpCol.copy(baseCol).lerp(tipCol, rnd() * 0.65).multiplyScalar(0.84 + rnd() * 0.24);
    mesh.setColorAt(placed, tmpCol);
    placed += 1;
  }

  mesh.count = placed;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

  return {
    mesh,
    update(elapsedSec: number, windEnabled = true) {
      if (windEnabled) {
        windUniform.value = elapsedSec;
      }
    },
    dispose() {
      mesh.dispose();
      geo.dispose();
      mat.dispose();
    },
  };
}

// =============================================================================
// 4. LAYERED 3D STADIUM ARCHITECTURE (BOWL WALLS, AD BOARDS, RAILINGS, TUNNELS)
// =============================================================================
export interface LayeredGrandstandOptions {
  innerRadius: number;
  tierCount?: number;
  tierRise?: number;
  tierRun?: number;
  accentHex: string;
  secondaryHex: string;
  isUltra: boolean;
  includeCrowdClusters?: boolean;
  seed?: number;
}

export interface LayeredGrandstandHandle {
  innerGroup: THREE.Group;
  outerRimGroup: THREE.Group;
  dispose: () => void;
}

function createSponsorAdBoardTexture(accentHex: string, secondaryHex: string): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const w = 1024;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#09111f';
  ctx.fillRect(0, 0, w, h);

  // Subtle horizontal scanlines
  ctx.fillStyle = 'rgba(255,255,255,0.035)';
  for (let y = 0; y < h; y += 6) ctx.fillRect(0, y, w, 2);

  // Top & bottom restrained accent trim
  ctx.fillStyle = accentHex;
  ctx.globalAlpha = 0.72;
  ctx.fillRect(0, 0, w, 6);
  ctx.fillStyle = secondaryHex;
  ctx.fillRect(0, h - 6, w, 6);
  ctx.globalAlpha = 1;

  const panels = ['POKÉMON LEGENDS', 'CHAMPIONSHIP ARENA', 'LIVE LEAGUE', 'GRAND COLOSSEUM'];
  const pw = w / panels.length;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < panels.length; i += 1) {
    const cx = i * pw + pw * 0.5;
    // Vertical divider
    ctx.fillStyle = 'rgba(148, 163, 184, 0.28)';
    ctx.fillRect(i * pw, 12, 3, h - 24);

    // Mini Poké Ball emblem
    ctx.beginPath();
    ctx.arc(i * pw + 34, h / 2, 16, 0, Math.PI * 2);
    ctx.strokeStyle = i % 2 === 0 ? accentHex : secondaryHex;
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = '#dbeafe';
    ctx.font = '800 22px system-ui, sans-serif';
    ctx.fillText(panels[i], cx + 14, h / 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(6, 1);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export function createLayeredGrandstandDetails(
  opts: LayeredGrandstandOptions
): LayeredGrandstandHandle {
  const rnd = mulberry32(opts.seed ?? 0x51a7d10);
  const innerGroup = new THREE.Group();
  innerGroup.name = 'stadium_layered_inner_bowl';
  const outerRimGroup = new THREE.Group();
  outerRimGroup.name = 'stadium_layered_outer_rim';

  const disposables: Array<{ dispose(): void }> = [];
  const track = <T extends { dispose(): void }>(o: T): T => {
    disposables.push(o);
    return o;
  };

  const r0 = opts.innerRadius;
  const tierCount = opts.tierCount ?? 3;
  const tierRise = opts.tierRise ?? 2.4;
  const tierRun = opts.tierRun ?? 3.2;

  const concreteMat = track(
    new THREE.MeshStandardMaterial({
      color: '#2b3242',
      roughness: 0.88,
      metalness: 0.08,
      blending: THREE.NormalBlending,
    })
  );
  const railMetalMat = track(
    new THREE.MeshStandardMaterial({
      color: '#64748b',
      roughness: 0.42,
      metalness: 0.68,
      blending: THREE.NormalBlending,
    })
  );
  const darkTunnelMat = track(
    new THREE.MeshStandardMaterial({
      color: '#050811',
      emissive: '#1e293b',
      emissiveIntensity: 0.22,
      roughness: 0.95,
      metalness: 0.05,
    })
  );
  const tunnelArchMat = track(
    new THREE.MeshStandardMaterial({
      color: '#475569',
      roughness: 0.78,
      metalness: 0.18,
    })
  );

  // 1. Touchline Advertising / Fascia Boards (clamped emissive, non-bloomed PBR)
  const adTex = createSponsorAdBoardTexture(opts.accentHex, opts.secondaryHex);
  if (adTex) track(adTex);
  const adMat = track(
    new THREE.MeshStandardMaterial({
      map: adTex || null,
      color: '#d8e4f2',
      emissive: adTex ? '#38bdf8' : '#0ea5e9',
      emissiveMap: adTex || null,
      emissiveIntensity: 0.34,
      roughness: 0.52,
      metalness: 0.14,
      side: THREE.BackSide,
      blending: THREE.NormalBlending,
    })
  );
  const adWall = new THREE.Mesh(
    track(new THREE.CylinderGeometry(r0 - 0.12, r0 - 0.12, 1.05, 64, 1, true)),
    adMat
  );
  adWall.name = 'stadium_ad_boards';
  adWall.position.y = 0.56;
  innerGroup.add(adWall);

  // Inner bowl concrete capping lip + baked AO footing strip
  const capLip = new THREE.Mesh(
    track(new THREE.TorusGeometry(r0, 0.14, 8, 64)),
    concreteMat
  );
  capLip.rotation.x = Math.PI / 2;
  capLip.position.y = 1.16;
  innerGroup.add(capLip);

  // 2. Concourse Railings (top rail + instanced vertical stanchions on each tier deck)
  const postGeo = track(new THREE.CylinderGeometry(0.038, 0.042, 0.72, 6));
  const postsPerTier = opts.isUltra ? 48 : 28;
  const totalPosts = postsPerTier * Math.min(2, tierCount);
  const postInst = new THREE.InstancedMesh(postGeo, railMetalMat, totalPosts);
  postInst.name = 'stadium_concourse_railings';
  const dummy = new THREE.Object3D();
  let pIdx = 0;

  for (let tier = 0; tier < Math.min(2, tierCount); tier += 1) {
    const railR = r0 + 0.15 + tier * tierRun;
    const railY = 1.52 + tier * tierRise;
    const railRing = new THREE.Mesh(
      track(new THREE.TorusGeometry(railR, 0.045, 6, 64)),
      railMetalMat
    );
    railRing.rotation.x = Math.PI / 2;
    railRing.position.y = railY;
    innerGroup.add(railRing);

    for (let s = 0; s < postsPerTier && pIdx < totalPosts; s += 1) {
      const a = (s / postsPerTier) * Math.PI * 2;
      dummy.position.set(Math.cos(a) * railR, railY - 0.34, Math.sin(a) * railR);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postInst.setMatrixAt(pIdx, dummy.matrix);
      pIdx += 1;
    }
  }
  postInst.instanceMatrix.needsUpdate = true;
  innerGroup.add(postInst);

  // 3. Four Recessed Stadium Tunnel Portals (vomitories into the inner bowl)
  const tunnelAngles = [Math.PI * 0.25, Math.PI * 0.75, -Math.PI * 0.75, -Math.PI * 0.25];
  const archFrameGeo = track(new THREE.BoxGeometry(3.2, 2.3, 0.75));
  const tunnelRecessGeo = track(new THREE.BoxGeometry(2.3, 1.85, 0.9));
  const lintelStripMat = track(
    new THREE.MeshStandardMaterial({
      color: opts.accentHex,
      emissive: opts.accentHex,
      emissiveIntensity: 0.38,
      roughness: 0.45,
      metalness: 0.2,
    })
  );
  const lintelGeo = track(new THREE.BoxGeometry(2.5, 0.14, 0.22));

  for (let i = 0; i < tunnelAngles.length; i += 1) {
    const a = tunnelAngles[i];
    const portal = new THREE.Group();
    portal.name = `stadium_tunnel_portal_${i}`;
    const px = Math.cos(a) * (r0 + 0.55);
    const pz = Math.sin(a) * (r0 + 0.55);
    portal.position.set(px, 1.35, pz);
    portal.lookAt(0, 1.35, 0);

    const frame = new THREE.Mesh(archFrameGeo, tunnelArchMat);
    const recess = new THREE.Mesh(tunnelRecessGeo, darkTunnelMat);
    recess.position.set(0, -0.1, 0.16);
    const lintel = new THREE.Mesh(lintelGeo, lintelStripMat);
    lintel.position.set(0, 0.96, 0.34);

    portal.add(frame, recess, lintel);
    innerGroup.add(portal);
  }

  // 4. Tiered Concourse Fascia Decks & Cantilevered Canopy Ribs (outer parallax rim)
  const outerR = r0 + tierCount * tierRun;
  const topDeckY = 1.2 + tierCount * tierRise;

  for (let tier = 1; tier <= tierCount; tier += 1) {
    const deckR = r0 + tier * tierRun;
    const deckY = 1.0 + tier * tierRise;
    const fascia = new THREE.Mesh(
      track(new THREE.CylinderGeometry(deckR + 0.25, deckR, 0.55, 64, 1, true)),
      concreteMat
    );
    fascia.position.y = deckY;
    outerRimGroup.add(fascia);
  }

  // Sculpted cantilevered roof truss ribs around the upper stadium rim (replaces blocky pillars)
  const ribCount = opts.isUltra ? 20 : 12;
  const ribGeo = track(new THREE.BoxGeometry(0.45, 0.36, 4.6));
  const ribInst = new THREE.InstancedMesh(ribGeo, railMetalMat, ribCount);
  ribInst.name = 'stadium_canopy_ribs';
  for (let i = 0; i < ribCount; i += 1) {
    const a = (i / ribCount) * Math.PI * 2;
    const rx = Math.cos(a) * (outerR + 0.6);
    const rz = Math.sin(a) * (outerR + 0.6);
    dummy.position.set(rx, topDeckY + 2.4, rz);
    dummy.rotation.set(0, -a + Math.PI / 2, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    ribInst.setMatrixAt(i, dummy.matrix);
  }
  ribInst.instanceMatrix.needsUpdate = true;
  outerRimGroup.add(ribInst);

  // Overhead partial translucent acoustic ring canopy
  const canopyRing = new THREE.Mesh(
    track(new THREE.RingGeometry(outerR - 2.1, outerR + 2.6, 64)),
    track(
      new THREE.MeshStandardMaterial({
        color: '#1e293b',
        roughness: 0.72,
        metalness: 0.35,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.88,
      })
    )
  );
  canopyRing.rotation.x = Math.PI / 2;
  canopyRing.position.y = topDeckY + 2.65;
  outerRimGroup.add(canopyRing);

  // 5. Optional Depth-Sorted Instanced Crowd Clusters (for Arena 3D grandstands)
  if (opts.includeCrowdClusters) {
    const clusterCount = opts.isUltra ? 340 : 160;
    const specGeo = track(new THREE.CapsuleGeometry(0.16, 0.38, 2, 5));
    const specMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.88,
        metalness: 0.04,
        blending: THREE.NormalBlending,
      })
    );
    const crowdInst = new THREE.InstancedMesh(specGeo, specMat, clusterCount);
    crowdInst.name = 'stadium_crowd_clusters';
    const palette = [0x38bdf8, 0xf59e0b, 0xf43f5e, 0x34d399, 0xa78bfa, 0x94a3b8, 0xfb923c];
    const tint = new THREE.Color();

    for (let i = 0; i < clusterCount; i += 1) {
      const tier = Math.floor(rnd() * tierCount);
      const rowT = 0.15 + rnd() * 0.78;
      const rad = r0 + 0.6 + tier * tierRun + rowT * (tierRun * 0.82);
      const y = 1.4 + tier * tierRise + rowT * (tierRise * 0.86);
      const a = rnd() * Math.PI * 2;
      dummy.position.set(Math.cos(a) * rad, y, Math.sin(a) * rad);
      dummy.rotation.set(0, -a, 0);
      dummy.scale.setScalar(0.82 + rnd() * 0.34);
      dummy.updateMatrix();
      crowdInst.setMatrixAt(i, dummy.matrix);
      tint.setHex(palette[Math.floor(rnd() * palette.length)]).multiplyScalar(0.62 + rnd() * 0.3);
      crowdInst.setColorAt(i, tint);
    }
    crowdInst.instanceMatrix.needsUpdate = true;
    if (crowdInst.instanceColor) crowdInst.instanceColor.needsUpdate = true;
    innerGroup.add(crowdInst);
  }

  return {
    innerGroup,
    outerRimGroup,
    dispose() {
      innerGroup.traverse((o) => {
        if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose();
      });
      outerRimGroup.traverse((o) => {
        if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose();
      });
      for (const d of disposables) {
        try {
          d.dispose();
        } catch {
          // ignore
        }
      }
      disposables.length = 0;
    },
  };
}

// =============================================================================
// 5. CAMERA-LINKED SPATIAL PARALLAX (OUTER RIM, FLOODLIGHTS & SKY DOME)
// =============================================================================
export interface StadiumParallaxTargets {
  outerRim?: THREE.Object3D | null;
  floodlights?: THREE.Object3D | null;
  skyDome?: THREE.Object3D | null;
  baseCameraX?: number;
  baseCameraZ?: number;
}

export function applyStadiumParallax(
  targets: StadiumParallaxTargets,
  cameraPos: { x: number; y: number; z: number } | null | undefined,
  reducedMotion = false
): void {
  if (!cameraPos || reducedMotion) return;
  const dx = Math.max(-14, Math.min(14, (cameraPos.x || 0) - (targets.baseCameraX ?? 0)));
  const dz = Math.max(-14, Math.min(14, (cameraPos.z || 0) - (targets.baseCameraZ ?? 12)));

  // Bounded spatial separation: further architectural layers shift subtly more with camera pan
  if (targets.outerRim) {
    targets.outerRim.position.x = -dx * 0.035;
    targets.outerRim.position.z = -dz * 0.025;
  }
  if (targets.floodlights) {
    targets.floodlights.position.x = -dx * 0.065;
    targets.floodlights.position.z = -dz * 0.045;
  }
  if (targets.skyDome) {
    targets.skyDome.rotation.y = dx * 0.008;
    targets.skyDome.rotation.x = Math.max(-0.04, Math.min(0.04, dz * 0.002));
  }
}

// =============================================================================
// 6. TYPE-MATCHED SOFT PARTICLE SPRITE TEXTURES (NEVER FLAT SQUARES!)
// =============================================================================
export type AmbientParticleKind = 'ember' | 'petal' | 'spark' | 'droplet';

const _softParticleTexCache = new Map<AmbientParticleKind, THREE.CanvasTexture>();

export function getSoftParticleTexture(kind: AmbientParticleKind = 'spark'): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const cached = _softParticleTexCache.get(kind);
  if (cached) return cached;

  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const cx = size * 0.5;
  const cy = size * 0.5;
  ctx.clearRect(0, 0, size, size);

  if (kind === 'petal') {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.45);
    const g = ctx.createRadialGradient(0, -4, 2, 0, 0, 24);
    g.addColorStop(0, 'rgba(255,255,255,0.98)');
    g.addColorStop(0.55, 'rgba(255,245,235,0.75)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, 0, 12, 22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (kind === 'droplet') {
    const g = ctx.createRadialGradient(cx, cy - 3, 2, cx, cy, 24);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.45, 'rgba(186,230,253,0.7)');
    g.addColorStop(1, 'rgba(56,189,248,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 9, 20, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'ember') {
    const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, 26);
    g.addColorStop(0, 'rgba(255,255,240,1)');
    g.addColorStop(0.32, 'rgba(255,205,115,0.85)');
    g.addColorStop(0.68, 'rgba(249,115,22,0.34)');
    g.addColorStop(1, 'rgba(249,115,22,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  } else {
    // 4-point star spark with soft halo
    const halo = ctx.createRadialGradient(cx, cy, 1, cx, cy, 24);
    halo.addColorStop(0, 'rgba(255,255,255,0.95)');
    halo.addColorStop(0.42, 'rgba(224,242,254,0.45)');
    halo.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.beginPath();
    ctx.moveTo(cx, 6);
    ctx.lineTo(cx + 4, cy - 4);
    ctx.lineTo(size - 6, cy);
    ctx.lineTo(cx + 4, cy + 4);
    ctx.lineTo(cx, size - 6);
    ctx.lineTo(cx - 4, cy + 4);
    ctx.lineTo(6, cy);
    ctx.lineTo(cx - 4, cy - 4);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  _softParticleTexCache.set(kind, tex);
  return tex;
}

// =============================================================================
// 7. REFRACTIVE WATER + ANIMATED CAUSTICS SHADER (SEASIDE / POND ARENAS)
// =============================================================================
export interface WaterCausticsHandle {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  update: (elapsedSec: number) => void;
  dispose: () => void;
}

export function createWaterCausticsOverlay(opts: {
  shape: 'rect' | 'circle';
  width?: number;
  depth?: number;
  radius?: number;
  y?: number;
}): WaterCausticsHandle {
  const geo =
    opts.shape === 'circle'
      ? new THREE.CircleGeometry(opts.radius ?? 17.5, 56)
      : new THREE.PlaneGeometry(opts.width ?? 22, opts.depth ?? 14, 1, 1);
  geo.rotateX(-Math.PI / 2);

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    uniforms: {
      uTime: { value: 0 },
      uShallowColor: { value: new THREE.Color('#22d3ee') },
      uDeepColor: { value: new THREE.Color('#0c4a6e') },
      uCausticColor: { value: new THREE.Color('#bae6fd') },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uShallowColor;
      uniform vec3 uDeepColor;
      uniform vec3 uCausticColor;
      varying vec2 vUv;
      varying vec3 vWorldPos;

      float causticLayer(vec2 p, float t) {
        vec2 i = p;
        float c = 0.0;
        for (int n = 0; n < 3; n++) {
          float fn = float(n) + 1.0;
          i = p + vec2(
            cos(t * 0.65 * fn - i.x * 1.45) + sin(t * 0.48 * fn + i.y * 1.35),
            sin(t * 0.52 * fn - i.y * 1.4) + cos(t * 0.6 * fn + i.x * 1.3)
          );
          c += 1.0 / max(0.28, length(vec2(p.x / (sin(i.x + t) + 1.45), p.y / (cos(i.y + t) + 1.45))));
        }
        return clamp((c / 3.0 - 0.55) * 1.15, 0.0, 1.0);
      }

      void main() {
        vec2 centered = (vUv - 0.5) * 2.0;
        float radial = length(centered);
        float edgeFade = smoothstep(1.05, 0.55, radial);

        vec2 p = vWorldPos.xz * 0.34;
        float c1 = causticLayer(p, uTime * 0.85);
        float c2 = causticLayer(p * 1.35 + vec2(2.4, -1.7), -uTime * 0.62);
        float caustic = pow(clamp(c1 * 0.55 + c2 * 0.45, 0.0, 1.0), 1.65);

        // Depth tinting: deeper teal near perimeter/center pools, luminous aqua caustics
        vec3 baseTint = mix(uDeepColor, uShallowColor, 0.42 + 0.35 * sin(radial * 3.14159));
        vec3 col = mix(baseTint, uCausticColor, caustic * 0.68);
        float alpha = (0.14 + caustic * 0.24) * edgeFade;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.38));
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'arena3d_water_caustics';
  mesh.position.y = opts.y ?? 0.032;
  mesh.renderOrder = 1;

  return {
    mesh,
    material,
    update(elapsedSec: number) {
      material.uniforms.uTime.value = elapsedSec;
    },
    dispose() {
      geo.dispose();
      material.dispose();
    },
  };
}

// =============================================================================
// 8. GPU-INSTANCED PERIMETER PROPS (ROCKS & STADIUM BEACON PYLONS)
// =============================================================================
export interface PerimeterPropsHandle {
  group: THREE.Group;
  dispose: () => void;
}

export function createPerimeterPropsInstanced(opts: {
  shape: 'rect' | 'circle';
  halfWidth?: number;
  halfDepth?: number;
  radius?: number;
  count?: number;
  accentHex?: number | string;
  rockHex?: number | string;
  seed?: number;
}): PerimeterPropsHandle {
  const rnd = mulberry32(opts.seed ?? 0x41a9e7);
  const group = new THREE.Group();
  group.name = 'stadium_perimeter_props';

  const count = Math.max(8, Math.min(36, Math.floor(opts.count ?? 18)));
  const rockGeo = new THREE.DodecahedronGeometry(0.62, 0);
  const rockMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(opts.rockHex ?? '#3b4252'),
    roughness: 0.9,
    metalness: 0.08,
    flatShading: true,
  });
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, count);
  rockInst.name = 'perimeter_boulders_instanced';
  rockInst.castShadow = false;
  rockInst.receiveShadow = true;

  const pylonCount = Math.max(4, Math.min(12, Math.floor(count / 2)));
  const pylonGeo = new THREE.CylinderGeometry(0.14, 0.24, 1.55, 6);
  const pylonMat = new THREE.MeshStandardMaterial({
    color: 0x25324a,
    emissive: new THREE.Color(opts.accentHex ?? '#38bdf8'),
    emissiveIntensity: 0.28,
    roughness: 0.48,
    metalness: 0.45,
  });
  const pylonInst = new THREE.InstancedMesh(pylonGeo, pylonMat, pylonCount);
  pylonInst.name = 'perimeter_pylons_instanced';

  const aoGeo = new THREE.CircleGeometry(0.85, 16);
  aoGeo.rotateX(-Math.PI / 2);
  const aoMat = new THREE.MeshBasicMaterial({
    color: 0x04070e,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  const aoInst = new THREE.InstancedMesh(aoGeo, aoMat, count);

  const dummy = new THREE.Object3D();
  const halfW = (opts.halfWidth ?? 11) + 1.65;
  const halfD = (opts.halfDepth ?? 7) + 1.55;
  const rad = (opts.radius ?? 17.5) + 1.35;

  for (let i = 0; i < count; i += 1) {
    const a = (i / count) * Math.PI * 2 + (rnd() - 0.5) * 0.14;
    let x = 0;
    let z = 0;
    if (opts.shape === 'circle') {
      const r = rad + rnd() * 1.1;
      x = Math.cos(a) * r;
      z = Math.sin(a) * r;
    } else {
      x = Math.cos(a) * (halfW + rnd() * 0.9);
      z = Math.sin(a) * (halfD + rnd() * 0.9);
    }
    const sx = 0.65 + rnd() * 0.75;
    const sy = 0.45 + rnd() * 0.55;
    const sz = 0.65 + rnd() * 0.75;
    dummy.position.set(x, sy * 0.34, z);
    dummy.rotation.set(rnd() * 0.4, rnd() * Math.PI * 2, rnd() * 0.4);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    rockInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(x, 0.02, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(sx * 1.15, 1, sz * 1.15);
    dummy.updateMatrix();
    aoInst.setMatrixAt(i, dummy.matrix);
  }
  rockInst.instanceMatrix.needsUpdate = true;
  aoInst.instanceMatrix.needsUpdate = true;

  for (let i = 0; i < pylonCount; i += 1) {
    const a = (i / pylonCount) * Math.PI * 2 + Math.PI / pylonCount;
    const x = opts.shape === 'circle' ? Math.cos(a) * (rad + 1.65) : Math.cos(a) * (halfW + 1.4);
    const z = opts.shape === 'circle' ? Math.sin(a) * (rad + 1.65) : Math.sin(a) * (halfD + 1.3);
    dummy.position.set(x, 0.78, z);
    dummy.rotation.set(0, -a, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    pylonInst.setMatrixAt(i, dummy.matrix);
  }
  pylonInst.instanceMatrix.needsUpdate = true;

  group.add(aoInst, rockInst, pylonInst);

  return {
    group,
    dispose() {
      rockInst.dispose();
      pylonInst.dispose();
      aoInst.dispose();
      rockGeo.dispose();
      rockMat.dispose();
      pylonGeo.dispose();
      pylonMat.dispose();
      aoGeo.dispose();
      aoMat.dispose();
    },
  };
}

// =============================================================================
// 9. RESTRAINED ANAMORPHIC LENS STREAK + AERODYNAMIC VAPOR CONE HELPERS
// =============================================================================
let _anamorphicStreakTex: THREE.CanvasTexture | null = null;

export function getAnamorphicStreakTexture(): THREE.CanvasTexture | null {
  if (_anamorphicStreakTex) return _anamorphicStreakTex;
  if (typeof document === 'undefined') return null;

  const w = 256;
  const h = 32;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, w, h);
  const horiz = ctx.createLinearGradient(0, h / 2, w, h / 2);
  horiz.addColorStop(0, 'rgba(255,255,255,0)');
  horiz.addColorStop(0.28, 'rgba(186,230,253,0.34)');
  horiz.addColorStop(0.5, 'rgba(255,255,255,0.92)');
  horiz.addColorStop(0.72, 'rgba(186,230,253,0.34)');
  horiz.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = horiz;
  ctx.fillRect(0, h * 0.34, w, h * 0.32);

  // Soft vertical feather mask so streak stays razor-crisp and never becomes a harsh rectangle
  ctx.globalCompositeOperation = 'destination-in';
  const vert = ctx.createLinearGradient(0, 0, 0, h);
  vert.addColorStop(0, 'rgba(255,255,255,0)');
  vert.addColorStop(0.5, 'rgba(255,255,255,1)');
  vert.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = vert;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'source-over';

  _anamorphicStreakTex = new THREE.CanvasTexture(canvas);
  _anamorphicStreakTex.needsUpdate = true;
  return _anamorphicStreakTex;
}

export function createVaporConeGeometry(radius = 0.85, length = 2.1): THREE.ConeGeometry {
  const geo = new THREE.ConeGeometry(radius, length, 20, 1, true);
  // Orient open cone mouth backward along -Z and tip pointing forward along +Z
  geo.rotateX(Math.PI / 2);
  return geo;
}
