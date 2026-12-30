/**
 * PokéRaid — Immersive 3D Raid Stadium
 *
 * Battle-scarred turf arena with glowing boundary lines, tiered grandstands, an instanced
 * crowd, holographic raid scoreboards, floodlight towers with light shafts + lens flares,
 * drifting mist, wind-blown dust and a nocturnal skydome.
 *
 * Perf notes: one InstancedMesh for the whole crowd, shared geometries, small canvas textures,
 * zero allocations inside `update`, everything disposed in `dispose()`.
 */

import * as THREE from 'three';
import {
  applyStadiumParallax,
  applyTurfHeightRelief,
  createInstancedTurfGrass,
  createLayeredGrandstandDetails,
  createPerimeterPropsInstanced,
  createPitchNormalAndRoughnessMaps,
  createSubdividedDiscGeometry,
  createWaterCausticsOverlay,
  getSoftParticleTexture,
} from '../../three/arena3d/StadiumDepthKit.ts';

let glowTexture: THREE.CanvasTexture | null = null;

/** Shared soft white radial glow texture (tint through material.color). */
export function getGlowTexture(): THREE.CanvasTexture {
  if (glowTexture) return glowTexture;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  if (g) {
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    grad.addColorStop(0.6, 'rgba(255,255,255,0.12)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
  }
  glowTexture = new THREE.CanvasTexture(c);
  glowTexture.colorSpace = THREE.SRGBColorSpace;
  return glowTexture;
}

export function makeCanvasTexture(
  w: number,
  h: number,
  draw: (g: CanvasRenderingContext2D, w: number, h: number) => void,
  opts: { srgb?: boolean; repeat?: boolean } = {}
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (g) draw(g, w, h);
  const tex = new THREE.CanvasTexture(c);
  if (opts.srgb !== false) tex.colorSpace = THREE.SRGBColorSpace;
  if (opts.repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  tex.anisotropy = 4;
  return tex;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hexToCss(hex: number): string {
  return `#${hex.toString(16).padStart(6, '0')}`;
}

export interface RaidStadiumOptions {
  arenaRadius: number;
  quality: 'ultra' | 'low';
  fxMode?: 'soft' | 'full';
  reducedMotion: boolean;
  palette: { floor: number; ring: number; sky: number; fog: number; light: number };
  bossName: string;
  tierLabel: string;
  themeName?: string;
  bossTypes?: string[];
  accentHex: number;
  secondaryHex: number;
}

export interface RaidStadium {
  floor: THREE.Mesh;
  update(now: number, dt: number, camera: THREE.Camera): void;
  addScorch(x: number, z: number, radius: number): void;
  setExcitement(v: number): void;
  setDimmed(dimmed: boolean): void;
  dispose(): void;
}

export function createRaidStadium(scene: THREE.Scene, opts: RaidStadiumOptions): RaidStadium {
  const ultra = opts.quality === 'ultra';
  const R = opts.arenaRadius;
  const rnd = mulberry32(0x5eed1d + Math.floor(opts.palette.floor % 9973));
  const root = new THREE.Group();
  root.name = 'raid_stadium';
  scene.add(root);

  const disposables: Array<{ dispose(): void }> = [];
  const track = <T extends { dispose(): void }>(o: T): T => {
    disposables.push(o);
    return o;
  };

  // ---------------------------------------------------------------- Skydome + stars (parallax group)
  const skyGroup = new THREE.Group();
  skyGroup.name = 'raid_sky_parallax';
  root.add(skyGroup);

  const skyTex = track(
    makeCanvasTexture(16, 256, (g, w, h) => {
      const grad = g.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#03060f');
      grad.addColorStop(0.45, hexToCss(opts.palette.sky));
      grad.addColorStop(0.82, '#16344f');
      grad.addColorStop(1, '#274d63');
      g.fillStyle = grad;
      g.fillRect(0, 0, w, h);
    })
  );
  const skyGeo = track(new THREE.SphereGeometry(125, 24, 14));
  const skyMat = track(
    new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false })
  );
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.renderOrder = -10;
  skyGroup.add(sky);

  const starCount = ultra ? 260 : 120;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i += 1) {
    const th = rnd() * Math.PI * 2;
    const ph = Math.acos(0.15 + rnd() * 0.85);
    starPos[i * 3] = Math.sin(ph) * Math.cos(th) * 112;
    starPos[i * 3 + 1] = Math.cos(ph) * 112;
    starPos[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * 112;
  }
  const starGeo = track(new THREE.BufferGeometry());
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = track(
    new THREE.PointsMaterial({
      color: 0xdbeafe,
      size: 1.7,
      transparent: true,
      opacity: 0.8,
      fog: false,
      depthWrite: false,
      sizeAttenuation: false,
    })
  );
  skyGroup.add(new THREE.Points(starGeo, starMat));

  // ---------------------------------------------------------------- Battle-scarred turf
  const floorR = R + 0.6;
  const S = ultra ? 1024 : 512;
  const turfTex = track(
    makeCanvasTexture(S, S, (g, w, h) => {
      const base = hexToCss(opts.palette.floor);
      g.fillStyle = base;
      g.fillRect(0, 0, w, h);
      // Mow stripes (concentric)
      const stripe = w * 0.045;
      for (let r = w * 0.5, i = 0; r > 0; r -= stripe, i += 1) {
        g.beginPath();
        g.arc(w / 2, h / 2, r, 0, Math.PI * 2);
        g.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.06)';
        g.fill();
      }
      // Organic blotches (grass / dirt variation)
      const blots = ultra ? 1900 : 800;
      for (let i = 0; i < blots; i += 1) {
        const a = rnd() * Math.PI * 2;
        const rr = Math.sqrt(rnd()) * w * 0.5;
        const x = w / 2 + Math.cos(a) * rr;
        const y = h / 2 + Math.sin(a) * rr;
        const sz = 2 + rnd() * 9;
        const t = rnd();
        g.fillStyle =
          t < 0.5
            ? `rgba(30,${70 + Math.floor(rnd() * 50)},45,0.09)`
            : t < 0.8
              ? `rgba(${80 + Math.floor(rnd() * 40)},${58 + Math.floor(rnd() * 25)},34,0.1)`
              : 'rgba(0,0,0,0.07)';
        g.beginPath();
        g.arc(x, y, sz, 0, Math.PI * 2);
        g.fill();
      }
      // Trampled dirt arena core
      const dirt = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w * 0.3);
      dirt.addColorStop(0, 'rgba(118,84,50,0.78)');
      dirt.addColorStop(0.55, 'rgba(100,72,44,0.5)');
      dirt.addColorStop(1, 'rgba(90,64,40,0)');
      g.fillStyle = dirt;
      g.fillRect(0, 0, w, h);
      // Impact craters
      for (let i = 0; i < 8; i += 1) {
        const a = rnd() * Math.PI * 2;
        const rr = (0.18 + rnd() * 0.55) * w * 0.5;
        const x = w / 2 + Math.cos(a) * rr;
        const y = h / 2 + Math.sin(a) * rr;
        const cr = w * (0.018 + rnd() * 0.034);
        const cg = g.createRadialGradient(x, y, cr * 0.15, x, y, cr);
        cg.addColorStop(0, 'rgba(10,6,4,0.7)');
        cg.addColorStop(0.7, 'rgba(26,16,10,0.5)');
        cg.addColorStop(1, 'rgba(26,16,10,0)');
        g.fillStyle = cg;
        g.beginPath();
        g.arc(x, y, cr, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = 'rgba(170,138,96,0.32)';
        g.lineWidth = Math.max(2, w * 0.003);
        g.beginPath();
        g.arc(x, y, cr * 0.96, 0, Math.PI * 2);
        g.stroke();
      }
      // Scorch marks
      for (let i = 0; i < 12; i += 1) {
        const a = rnd() * Math.PI * 2;
        const rr = (0.1 + rnd() * 0.75) * w * 0.5;
        const x = w / 2 + Math.cos(a) * rr;
        const y = h / 2 + Math.sin(a) * rr;
        g.save();
        g.translate(x, y);
        g.rotate(rnd() * Math.PI);
        g.scale(1.9, 0.8);
        const sr = w * (0.02 + rnd() * 0.03);
        const sg = g.createRadialGradient(0, 0, 0, 0, 0, sr);
        sg.addColorStop(0, 'rgba(0,0,0,0.62)');
        sg.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = sg;
        g.beginPath();
        g.arc(0, 0, sr, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
    })
  );
  const pbrMaps = createPitchNormalAndRoughnessMaps(
    ultra ? 512 : 256,
    0x7a1d5 + Math.floor(opts.palette.floor % 997),
    5,
    5,
    ultra ? 12 : 4
  );
  if (pbrMaps.normalMap) track(pbrMaps.normalMap);
  if (pbrMaps.roughnessMap) track(pbrMaps.roughnessMap);
  turfTex.anisotropy = ultra ? 12 : 4;

  // Subdivided 3D turf disc with subtle relief around battle center & outer turf rim
  const floorGeo = track(createSubdividedDiscGeometry(floorR, ultra ? 64 : 44, ultra ? 16 : 10));
  applyTurfHeightRelief(floorGeo, {
    shape: 'circle',
    radius: floorR,
    amplitude: 0.04,
    isXYPlane: true,
  });
  const floorMat = track(
    new THREE.MeshStandardMaterial({
      map: turfTex,
      normalMap: pbrMaps.normalMap || null,
      normalScale: new THREE.Vector2(0.58, 0.58),
      roughnessMap: pbrMaps.roughnessMap || null,
      roughness: 0.9,
      metalness: 0.02,
      blending: THREE.NormalBlending,
    })
  );
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.name = 'raid_pbr_turf';
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = ultra;
  root.add(floor);

  // GPU-instanced 3D grass blades along the outer raid turf ring (inner combat core kept 100% clear)
  const fxSoft = opts.fxMode === 'soft';
  const raidGrassCount = ultra ? (fxSoft ? 520 : 900) : 160;
  const instancedGrass = createInstancedTurfGrass({
    shape: 'circle',
    radius: R,
    count: raidGrassCount,
    baseColorHex: hexToCss(opts.palette.floor),
    tipColorHex: '#34d399',
    seed: 0x33a901 + Math.floor(opts.palette.floor % 500),
    receiveShadow: ultra,
  });
  root.add(instancedGrass.mesh);

  // Apron + outer dark ground beyond the pitch
  const apronGeo = track(new THREE.RingGeometry(floorR, 46, 72));
  const apronMat = track(new THREE.MeshStandardMaterial({ color: 0x0c121c, roughness: 1 }));
  const apron = new THREE.Mesh(apronGeo, apronMat);
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = -0.02;
  root.add(apron);

  // ---------------------------------------------------------------- Clamped boundary lines (NormalBlending)
  const ringColor = new THREE.Color(opts.palette.ring);
  const boundaryGeo = track(new THREE.RingGeometry(R - 0.32, R, 96));
  const boundaryMat = track(
    new THREE.MeshStandardMaterial({
      color: ringColor,
      emissive: ringColor,
      emissiveIntensity: 0.32,
      roughness: 0.65,
      metalness: 0.05,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
      blending: THREE.NormalBlending,
      depthWrite: false,
    })
  );
  const boundary = new THREE.Mesh(boundaryGeo, boundaryMat);
  boundary.rotation.x = -Math.PI / 2;
  boundary.position.y = 0.045;
  root.add(boundary);

  const innerLineGeo = track(new THREE.RingGeometry(R * 0.62 - 0.1, R * 0.62, 96));
  const innerLineMat = track(
    new THREE.MeshStandardMaterial({
      color: ringColor,
      emissive: ringColor,
      emissiveIntensity: 0.24,
      roughness: 0.7,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.42,
      blending: THREE.NormalBlending,
      depthWrite: false,
    })
  );
  const innerLine = new THREE.Mesh(innerLineGeo, innerLineMat);
  innerLine.rotation.x = -Math.PI / 2;
  innerLine.position.y = 0.04;
  root.add(innerLine);

  const boundaryGlowGeo = track(new THREE.RingGeometry(R - 1.1, R + 0.65, 96));
  const boundaryGlowMat = track(
    new THREE.MeshBasicMaterial({
      color: ringColor,
      transparent: true,
      opacity: 0.06,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
      depthWrite: false,
    })
  );
  const boundaryGlow = new THREE.Mesh(boundaryGlowGeo, boundaryGlowMat);
  boundaryGlow.rotation.x = -Math.PI / 2;
  boundaryGlow.position.y = 0.032;
  root.add(boundaryGlow);

  // ---------------------------------------------------------------- Grandstands (3 flared tiers)
  const seatTex = track(
    makeCanvasTexture(
      512,
      128,
      (g, w, h) => {
        g.fillStyle = '#0a1120';
        g.fillRect(0, 0, w, h);
        for (let row = 0; row < 8; row += 1) {
          g.fillStyle = row % 2 === 0 ? 'rgba(40,60,100,0.35)' : 'rgba(22,36,66,0.4)';
          g.fillRect(0, row * (h / 8), w, h / 8 - 2);
        }
        for (let i = 0; i < 520; i += 1) {
          const x = rnd() * w;
          const y = rnd() * h;
          const hue = Math.floor(rnd() * 360);
          g.fillStyle = `hsla(${hue},65%,${48 + Math.floor(rnd() * 22)}%,${0.35 + rnd() * 0.4})`;
          g.fillRect(x, y, 3 + rnd() * 3, 3 + rnd() * 3);
        }
      },
      { repeat: true }
    )
  );
  seatTex.repeat.set(10, 1);
  const standMat = track(
    new THREE.MeshStandardMaterial({
      map: seatTex,
      color: 0xa9b6cf,
      roughness: 0.92,
      metalness: 0.04,
      emissive: 0x0b1428,
      emissiveIntensity: 0.55,
      side: THREE.DoubleSide,
    })
  );
  const TIER_COUNT = 3;
  const TIER_H = 3.4;
  const TIER_W = 4.6;
  const STAND_R0 = 24;
  const tierGeos: THREE.CylinderGeometry[] = [];
  for (let k = 0; k < TIER_COUNT; k += 1) {
    const rB = STAND_R0 + k * TIER_W;
    const rT = rB + TIER_W;
    const geo = track(new THREE.CylinderGeometry(rT, rB, TIER_H, 72, 1, true));
    tierGeos.push(geo);
    const m = new THREE.Mesh(geo, standMat);
    m.position.y = 1.2 + k * TIER_H;
    root.add(m);
  }
  const topR = STAND_R0 + TIER_COUNT * TIER_W;
  const topY = 1.2 + (TIER_COUNT - 1) * TIER_H + TIER_H / 2;

  // Layered stadium architecture (inner bowl ad boards, concourse railings, 4 recessed tunnel portals, canopy ribs)
  const outerRimGroup = new THREE.Group();
  outerRimGroup.name = 'raid_outer_rim_parallax';
  root.add(outerRimGroup);

  const layeredStands = createLayeredGrandstandDetails({
    innerRadius: STAND_R0 - 0.3,
    tierCount: TIER_COUNT,
    tierRise: TIER_H,
    tierRun: TIER_W,
    accentHex: hexToCss(opts.accentHex),
    secondaryHex: hexToCss(opts.secondaryHex),
    isUltra: ultra,
    includeCrowdClusters: false, // Raid stadium already has its own animated 720-count instanced crowd
    seed: 0x2a1d88,
  });
  root.add(layeredStands.innerGroup);
  outerRimGroup.add(layeredStands.outerRimGroup);

  // Restrained LED lip strips (clamped PBR emissive, non-blowout)
  const ledGeo = track(new THREE.TorusGeometry(topR, 0.2, 6, 96));
  const ledMat = track(
    new THREE.MeshStandardMaterial({
      color: ringColor,
      emissive: ringColor,
      emissiveIntensity: 0.48,
      roughness: 0.45,
      transparent: true,
      opacity: 0.72,
    })
  );
  const ledTop = new THREE.Mesh(ledGeo, ledMat);
  ledTop.rotation.x = Math.PI / 2;
  ledTop.position.y = topY;
  outerRimGroup.add(ledTop);
  const ledLowGeo = track(new THREE.TorusGeometry(STAND_R0 + 0.15, 0.14, 6, 96));
  const ledLow = new THREE.Mesh(ledLowGeo, ledMat);
  ledLow.rotation.x = Math.PI / 2;
  ledLow.position.y = 1.2 - TIER_H / 2 + 0.2;
  root.add(ledLow);

  // ---------------------------------------------------------------- Instanced crowd
  const crowdCount = ultra ? 720 : 260;
  const crowdGeo = track(new THREE.CapsuleGeometry(0.2, 0.55, 2, 6));
  const crowdMat = track(
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0, emissive: 0x0a0f1c, emissiveIntensity: 0.6 })
  );
  const crowd = new THREE.InstancedMesh(crowdGeo, crowdMat, crowdCount);
  crowd.frustumCulled = false;
  const crowdBase = new Float32Array(crowdCount * 4); // x, y, z, phase
  const tint = new THREE.Color();
  const crowdPalette = [0xe11d48, 0x38bdf8, 0xfacc15, 0x34d399, 0xa78bfa, 0xf97316, 0xf8fafc, 0x64748b];
  const dummy = new THREE.Object3D();
  for (let i = 0; i < crowdCount; i += 1) {
    const k = Math.floor(rnd() * TIER_COUNT);
    const t = 0.12 + rnd() * 0.8;
    const rB = STAND_R0 + k * TIER_W;
    const r = rB + t * TIER_W - 0.3;
    const y = 1.2 + k * TIER_H - TIER_H / 2 + t * TIER_H + 0.5;
    const a = rnd() * Math.PI * 2;
    crowdBase[i * 4] = Math.cos(a) * r;
    crowdBase[i * 4 + 1] = y;
    crowdBase[i * 4 + 2] = Math.sin(a) * r;
    crowdBase[i * 4 + 3] = rnd() * Math.PI * 2;
    dummy.position.set(crowdBase[i * 4], y, crowdBase[i * 4 + 2]);
    dummy.scale.setScalar(0.85 + rnd() * 0.35);
    dummy.updateMatrix();
    crowd.setMatrixAt(i, dummy.matrix);
    tint.setHex(crowdPalette[Math.floor(rnd() * crowdPalette.length)]).multiplyScalar(0.55 + rnd() * 0.35);
    crowd.setColorAt(i, tint);
  }
  if (crowd.instanceColor) crowd.instanceColor.needsUpdate = true;
  root.add(crowd);
  let crowdAccum = 0;
  let excitement = 0;

  // ---------------------------------------------------------------- Holographic raid scoreboards
  const boardTex = track(
    makeCanvasTexture(1024, 400, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.fillStyle = 'rgba(6,16,34,0.82)';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = hexToCss(opts.accentHex);
      g.lineWidth = 8;
      g.strokeRect(10, 10, w - 20, h - 20);
      g.strokeStyle = 'rgba(120,220,255,0.12)';
      g.lineWidth = 1;
      for (let y = 20; y < h; y += 8) {
        g.beginPath();
        g.moveTo(14, y);
        g.lineTo(w - 14, y);
        g.stroke();
      }
      g.textAlign = 'center';
      g.fillStyle = '#7dd3fc';
      g.font = '800 46px system-ui, sans-serif';
      g.fillText('POKÉRAID • LIVE', w / 2, 82);
      g.fillStyle = '#fde68a';
      g.shadowColor = hexToCss(opts.accentHex);
      g.shadowBlur = 24;
      g.font = '900 108px system-ui, sans-serif';
      g.fillText(opts.bossName.toUpperCase(), w / 2, 214);
      g.shadowBlur = 0;
      g.fillStyle = '#e2e8f0';
      g.font = '700 48px system-ui, sans-serif';
      g.fillText(opts.tierLabel, w / 2, 300);
      g.fillStyle = hexToCss(opts.secondaryHex);
      g.font = '600 34px system-ui, sans-serif';
      g.fillText('CO-OP GIANT BOSS BATTLE', w / 2, 354);
    })
  );
  const boardGeo = track(new THREE.PlaneGeometry(20, 7.8));
  const boardMat = track(
    new THREE.MeshBasicMaterial({
      map: boardTex,
      transparent: true,
      opacity: 0.84,
      side: THREE.DoubleSide,
      fog: false,
      toneMapped: true,
    })
  );
  const boards: THREE.Mesh[] = [];
  const boardCount = ultra ? 6 : 4;
  for (let i = 0; i < boardCount; i += 1) {
    const a = (i / boardCount) * Math.PI * 2 + 0.35;
    const m = new THREE.Mesh(boardGeo, boardMat);
    m.position.set(Math.cos(a) * (topR + 4), 17.5, Math.sin(a) * (topR + 4));
    m.lookAt(0, 12, 0);
    outerRimGroup.add(m);
    boards.push(m);
  }

  // ---------------------------------------------------------------- Floodlight towers + controlled volumetric god-rays
  const floodlightGroup = new THREE.Group();
  floodlightGroup.name = 'raid_floodlight_parallax';
  root.add(floodlightGroup);

  const shaftTex = track(
    makeCanvasTexture(
      4,
      128,
      (g, w, h) => {
        const grad = g.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0, 'rgba(255,255,255,0.75)');
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = grad;
        g.fillRect(0, 0, w, h);
      },
      { srgb: true }
    )
  );
  const towerCount = ultra ? 8 : 6;
  const poleGeo = track(new THREE.CylinderGeometry(0.35, 0.65, 27, 8));
  const poleMat = track(new THREE.MeshStandardMaterial({ color: 0x1a2336, roughness: 0.7, metalness: 0.5 }));
  const lampGeo = track(new THREE.BoxGeometry(5, 1.6, 0.9));
  const lampMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xeaf0f8,
      emissive: 0xfff1cf,
      emissiveIntensity: 0.68,
      roughness: 0.32,
      metalness: 0.15,
    })
  );
  const shaftLen = 52;
  const shaftGeo = track(new THREE.ConeGeometry(8.2, shaftLen, 20, 1, true));
  shaftGeo.translate(0, -shaftLen / 2, 0);
  shaftGeo.rotateX(-Math.PI / 2);
  const baseShaftOpacity = ultra ? (fxSoft ? 0.05 : 0.072) : 0.045;
  const shaftMat = track(
    new THREE.MeshBasicMaterial({
      map: shaftTex,
      color: 0xd8ecff,
      transparent: true,
      opacity: baseShaftOpacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    })
  );
  const flares: Array<{ sprite: THREE.Sprite; mat: THREE.SpriteMaterial; pos: THREE.Vector3; phase: number }> = [];
  for (let i = 0; i < towerCount; i += 1) {
    const a = (i / towerCount) * Math.PI * 2 + Math.PI / towerCount;
    const tx = Math.cos(a) * (topR + 7);
    const tz = Math.sin(a) * (topR + 7);
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.set(tx, 13.5, tz);
    floodlightGroup.add(pole);
    const head = new THREE.Group();
    head.position.set(tx, 27.6, tz);
    head.lookAt(0, 4, 0);
    const lamp = new THREE.Mesh(lampGeo, lampMat);
    head.add(lamp);
    const shaft = new THREE.Mesh(shaftGeo, shaftMat);
    head.add(shaft);
    floodlightGroup.add(head);

    const flareMat = new THREE.SpriteMaterial({
      map: getGlowTexture(),
      color: 0xfff3d6,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    disposables.push(flareMat);
    const flare = new THREE.Sprite(flareMat);
    flare.scale.set(10, 10, 1);
    flare.position.copy(head.position);
    floodlightGroup.add(flare);
    flares.push({ sprite: flare, mat: flareMat, pos: head.position.clone(), phase: rnd() * 6 });
  }

  // Two soft directional god-ray shafts angled directly down onto the central boss pedestal
  const pedestalRayGeo = track(new THREE.ConeGeometry(5.6, 30, 20, 1, true));
  const pedestalRayMat = track(
    new THREE.MeshBasicMaterial({
      map: shaftTex,
      color: 0xd8ecff,
      transparent: true,
      opacity: ultra ? (fxSoft ? 0.04 : 0.058) : 0.032,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    })
  );
  for (const [rx, rz] of [
    [-6.5, -5.5],
    [6.5, -5.5],
  ]) {
    const ray = new THREE.Mesh(pedestalRayGeo, pedestalRayMat);
    ray.name = 'raid_pedestal_god_ray';
    ray.position.set(rx, 14.5, rz);
    ray.rotation.z = rx < 0 ? -0.34 : 0.34;
    ray.rotation.x = 0.24;
    floodlightGroup.add(ray);
  }

  // ---------------------------------------------------------------- Mist layers
  const mistMat = track(
    new THREE.MeshBasicMaterial({
      map: getGlowTexture(),
      color: new THREE.Color(opts.palette.light).lerp(new THREE.Color(0x6a8fb8), 0.55),
      transparent: true,
      opacity: ultra ? 0.1 : 0.07,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const mistGeo = track(new THREE.PlaneGeometry(96, 96));
  const mists: THREE.Mesh[] = [];
  const mistLayers = ultra ? 3 : 2;
  for (let i = 0; i < mistLayers; i += 1) {
    const m = new THREE.Mesh(mistGeo, mistMat);
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.55 + i * 0.9;
    root.add(m);
    mists.push(m);
  }

  // ---------------------------------------------------------------- Refractive Water + Caustics (Seaside / Water Raid Stages)
  const isWaterStage =
    opts.themeName === 'seaside' ||
    (Array.isArray(opts.bossTypes) && opts.bossTypes.some((tp) => String(tp).toLowerCase() === 'water'));
  const waterCaustics = isWaterStage
    ? createWaterCausticsOverlay({ shape: 'circle', radius: R * 0.94, y: 0.036 })
    : null;
  if (waterCaustics) {
    root.add(waterCaustics.mesh);
  }

  // ---------------------------------------------------------------- Instanced Perimeter Props (Rocks + Stadium Beacon Pylons)
  const perimeterProps = createPerimeterPropsInstanced({
    shape: 'circle',
    radius: R + 0.4,
    count: ultra ? 22 : 12,
    accentHex: opts.accentHex,
    rockHex: 0x3b4456,
    seed: 0x72b19 + Math.floor(opts.accentHex % 991),
  });
  root.add(perimeterProps.group);

  // ---------------------------------------------------------------- Type-matched ambient particles (embers, petals, droplets, sparks — NEVER flat squares)
  const dustCount = ultra ? 320 : 140;
  const dustPos = new Float32Array(dustCount * 3);
  const dustSeed = new Float32Array(dustCount);
  for (let i = 0; i < dustCount; i += 1) {
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(rnd()) * 34;
    dustPos[i * 3] = Math.cos(a) * r;
    dustPos[i * 3 + 1] = rnd() * 9;
    dustPos[i * 3 + 2] = Math.sin(a) * r;
    dustSeed[i] = rnd() * 6.28;
  }
  const dustGeo = track(new THREE.BufferGeometry());
  const dustAttr = new THREE.BufferAttribute(dustPos, 3);
  dustGeo.setAttribute('position', dustAttr);
  const ambientKind =
    opts.themeName === 'volcano'
      ? 'ember'
      : isWaterStage
        ? 'droplet'
        : opts.themeName === 'grass' || opts.themeName === 'forest'
          ? 'petal'
          : 'spark';
  const dustMat = track(
    new THREE.PointsMaterial({
      map: getSoftParticleTexture(ambientKind) || getGlowTexture(),
      color: ambientKind === 'ember' ? 0xfb923c : ambientKind === 'petal' ? 0xa7f3d0 : opts.secondaryHex,
      size: ambientKind === 'petal' ? 0.44 : 0.38,
      transparent: true,
      opacity: 0.48,
      alphaTest: 0.02,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    })
  );
  const ambientPoints = new THREE.Points(dustGeo, dustMat);
  ambientPoints.name = `raid_ambient_${ambientKind}_particles`;
  root.add(ambientPoints);

  // ---------------------------------------------------------------- Scorch decals (ring buffer)
  const scorchTex = track(
    makeCanvasTexture(128, 128, (g, w, h) => {
      const grad = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      grad.addColorStop(0, 'rgba(0,0,0,0.85)');
      grad.addColorStop(0.55, 'rgba(10,6,4,0.55)');
      grad.addColorStop(1, 'rgba(10,6,4,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, w, h);
    })
  );
  const scorchGeo = track(new THREE.PlaneGeometry(1, 1));
  const SCORCH_MAX = 22;
  const scorches: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; born: number }> = [];
  let scorchCursor = 0;
  let nowRef = 0;
  for (let i = 0; i < SCORCH_MAX; i += 1) {
    const mat = new THREE.MeshBasicMaterial({
      map: scorchTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    disposables.push(mat);
    const mesh = new THREE.Mesh(scorchGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.025;
    mesh.visible = false;
    root.add(mesh);
    scorches.push({ mesh, mat, born: -1e9 });
  }

  // ---------------------------------------------------------------- Update
  const camDir = new THREE.Vector3();
  const toFlare = new THREE.Vector3();
  let wind = 0;
  let dimFactor = 0;
  let targetDim = 0;

  const update = (now: number, dt: number, camera: THREE.Camera) => {
    nowRef = now;
    const t = now * 0.001;
    const still = opts.reducedMotion;
    dimFactor += (targetDim - dimFactor) * Math.min(1, dt * 3.5);
    const brightMult = 1 - dimFactor * 0.68;

    // Boundary & controlled volumetric pulse
    boundaryMat.opacity = (0.62 + Math.sin(t * 2.2) * 0.1) * brightMult;
    innerLineMat.opacity = (0.34 + Math.sin(t * 1.4 + 1) * 0.06) * brightMult;
    ledMat.opacity = (0.64 + Math.sin(t * 3) * 0.1) * brightMult;
    shaftMat.opacity = baseShaftOpacity * brightMult;
    lampMat.emissiveIntensity = 0.68 * brightMult;

    // GPU-instanced grass sway, water caustics & camera-linked parallax across outer rim, floodlights & skydome
    instancedGrass.update(t, !still);
    if (waterCaustics && !still) {
      waterCaustics.update(t);
    }
    applyStadiumParallax(
      {
        outerRim: outerRimGroup,
        floodlights: floodlightGroup,
        skyDome: skyGroup,
        baseCameraX: 0,
        baseCameraZ: 18,
      },
      camera.position,
      still
    );

    // Dust drift
    wind += dt * 0.35;
    const wx = 1.4 + Math.sin(wind) * 0.6;
    for (let i = 0; i < dustCount; i += 1) {
      const idx = i * 3;
      dustPos[idx] += wx * dt;
      dustPos[idx + 1] += Math.sin(t * 0.9 + dustSeed[i]) * dt * 0.25;
      dustPos[idx + 2] += Math.cos(t * 0.5 + dustSeed[i]) * dt * 0.4;
      if (dustPos[idx] > 34) dustPos[idx] = -34;
      if (dustPos[idx + 1] > 9) dustPos[idx + 1] = 0.2;
      if (dustPos[idx + 1] < 0.1) dustPos[idx + 1] = 8.5;
    }
    dustAttr.needsUpdate = true;

    // Mist
    for (let i = 0; i < mists.length; i += 1) {
      mists[i].rotation.z += dt * (0.01 + i * 0.006) * (i % 2 === 0 ? 1 : -1);
    }

    // Scoreboards hover
    if (!still) {
      for (let i = 0; i < boards.length; i += 1) {
        boards[i].position.y = 17.5 + Math.sin(t * 0.8 + i) * 0.35;
      }
    }

    // Restrained lens flares: subtle directional glint without whiteout discs
    camera.getWorldDirection(camDir);
    for (let i = 0; i < flares.length; i += 1) {
      const f = flares[i];
      toFlare.copy(f.pos).sub(camera.position).normalize();
      const facing = Math.max(0, camDir.dot(toFlare));
      f.mat.opacity = (0.14 + Math.pow(facing, 3) * 0.34 + Math.sin(t * 2.2 + f.phase) * 0.03) * brightMult;
      const s = (8.5 + Math.pow(facing, 4) * 6.5) * (0.65 + 0.35 * brightMult);
      f.sprite.scale.set(s, s, 1);
    }

    // Crowd bob/cheer (~10 Hz on ultra only)
    if (ultra && !still) {
      crowdAccum += dt;
      if (crowdAccum >= 0.1) {
        crowdAccum = 0;
        excitement = Math.max(0, excitement - 0.04);
        for (let i = 0; i < crowdCount; i += 1) {
          const b = i * 4;
          const bob = Math.max(0, Math.sin(t * (2.6 + excitement * 3) + crowdBase[b + 3])) * (0.05 + excitement * 0.22);
          dummy.position.set(crowdBase[b], crowdBase[b + 1] + bob, crowdBase[b + 2]);
          dummy.scale.setScalar(1);
          dummy.updateMatrix();
          crowd.setMatrixAt(i, dummy.matrix);
        }
        crowd.instanceMatrix.needsUpdate = true;
      }
    }

    // Scorch fade (slow)
    for (let i = 0; i < scorches.length; i += 1) {
      const sc = scorches[i];
      if (!sc.mesh.visible) continue;
      const age = (nowRef - sc.born) / 1000;
      const o = Math.max(0, Math.min(0.85, 1 - Math.max(0, age - 28) / 16));
      sc.mat.opacity = o;
      if (o <= 0.01) sc.mesh.visible = false;
    }
  };

  const addScorch = (x: number, z: number, radius: number) => {
    const sc = scorches[scorchCursor % SCORCH_MAX];
    scorchCursor += 1;
    sc.mesh.position.set(x, 0.025, z);
    sc.mesh.scale.set(radius * 2.4, radius * 2.4, 1);
    sc.mesh.rotation.z = rnd() * Math.PI;
    sc.mesh.visible = true;
    sc.mat.opacity = 0.85;
    sc.born = nowRef;
  };

  const dispose = () => {
    instancedGrass.dispose();
    layeredStands.dispose();
    waterCaustics?.dispose();
    perimeterProps.dispose();
    scene.remove(root);
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if ((mesh as any).isInstancedMesh) (mesh as THREE.InstancedMesh).dispose();
    });
    for (const d of disposables) {
      try {
        d.dispose();
      } catch {
        // already disposed
      }
    }
    disposables.length = 0;
  };

  return {
    floor,
    update,
    addScorch,
    setExcitement: (v: number) => {
      excitement = Math.max(excitement, Math.min(1, v));
    },
    setDimmed: (dimmed: boolean) => {
      targetDim = dimmed ? 1 : 0;
    },
    dispose,
  };
}
