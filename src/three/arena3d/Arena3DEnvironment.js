import * as THREE from 'three';
import { ARENA_TERRAIN_ZONES } from '../../arena2d/arena2dConfig.js';
import { getArenaEnvironment } from '../../arena2d/arena2dEnvironments.js';
import {
  ARENA_3D_HALF_DEPTH,
  ARENA_3D_HALF_WIDTH,
  length2DTo3D,
  world2DTo3D,
} from './Arena3DCoordinateMap.js';
import { enableBloomLayer } from '../../lib/renderChain.ts';
import {
  createAudienceCrowdMaterial,
  createBrazierFlameMaterial,
  createRecallVortexMaterial,
  createRunicRingMaterial,
  createTwilightSkyboxMaterial,
  createVolumetricBeamMaterial,
} from './Arena3DShaders.ts';
import {
  applyStadiumParallax,
  applyTurfHeightRelief,
  createContactShadowMesh,
  createInstancedTurfGrass,
  createLayeredGrandstandDetails,
  createPerimeterPropsInstanced,
  createPitchNormalAndRoughnessMaps,
  createWaterCausticsOverlay,
  getSoftParticleTexture,
} from './StadiumDepthKit.ts';

const ENVIRONMENT_3D_PALETTES = {
  grass: {
    floorA: '#236c35',
    floorB: '#1b572a',
    rimGlow: '#22d3ee',
    accentGlow: '#fbbf24',
    skyFog: '#17152c',
    ambientColor: '#a5b4fc',
    keyColor: '#fff5e4',
    rockColor: '#4b5563',
    mossColor: '#22c55e',
    lineColor: '#e2fce6',
  },
  forest: {
    floorA: '#18502e',
    floorB: '#123e23',
    rimGlow: '#4ade80',
    accentGlow: '#22d3ee',
    skyFog: '#111926',
    ambientColor: '#86efac',
    keyColor: '#fef9c3',
    rockColor: '#374151',
    mossColor: '#16a34a',
    lineColor: '#bbf7d0',
  },
  seaside: {
    floorA: '#175a75',
    floorB: '#114459',
    rimGlow: '#38bdf8',
    accentGlow: '#67e8f9',
    skyFog: '#0e192d',
    ambientColor: '#bae6fd',
    keyColor: '#e0f2fe',
    rockColor: '#475569',
    mossColor: '#0284c7',
    lineColor: '#7dd3fc',
  },
  volcano: {
    floorA: '#321814',
    floorB: '#220f0c',
    rimGlow: '#f97316',
    accentGlow: '#ef4444',
    skyFog: '#1d0d14',
    ambientColor: '#fdba74',
    keyColor: '#fed7aa',
    rockColor: '#292524',
    mossColor: '#ea580c',
    lineColor: '#fb923c',
  },
  ice: {
    floorA: '#1f5370',
    floorB: '#174057',
    rimGlow: '#67e8f9',
    accentGlow: '#a5f3fc',
    skyFog: '#0c1b30',
    ambientColor: '#cffafe',
    keyColor: '#f0f9ff',
    rockColor: '#64748b',
    mossColor: '#22d3ee',
    lineColor: '#cffafe',
  },
  ruins: {
    floorA: '#3b3126',
    floorB: '#2b231b',
    rimGlow: '#c084fc',
    accentGlow: '#f59e0b',
    skyFog: '#181124',
    ambientColor: '#e9d5ff',
    keyColor: '#fde68a',
    rockColor: '#57534e',
    mossColor: '#a855f7',
    lineColor: '#ddd6fe',
  },
};

function createStadiumFloorTextures(palette, envKey) {
  if (typeof document === 'undefined') return { map: null, bumpMap: null };

  // 1. High-Res Albedo Turf Texture (1024x512) with organic grass blade stippling
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { map: null, bumpMap: null };

  const stripes = 16;
  const sw = w / stripes;
  for (let i = 0; i < stripes; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? palette.floorA : palette.floorB;
    ctx.fillRect(i * sw, 0, sw + 1, h);
  }

  // Organic turf blade / surface texture micro-stipple
  for (let i = 0; i < 4200; i += 1) {
    const x = (i * 197.3) % w;
    const y = (i * 131.7) % h;
    const light = i % 3 === 0;
    ctx.fillStyle = light ? 'rgba(255,255,255,0.055)' : 'rgba(0,0,0,0.075)';
    ctx.fillRect(x, y, 2, 4);
  }

  // Warm center spotlight glow + edge depth vignette
  const rad = ctx.createRadialGradient(w / 2, h / 2, 48, w / 2, h / 2, w * 0.56);
  rad.addColorStop(0, 'rgba(255,255,255,0.12)');
  rad.addColorStop(0.62, 'rgba(0,0,0,0.04)');
  rad.addColorStop(1, 'rgba(0,0,0,0.44)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, w, h);

  if (envKey === 'volcano') {
    ctx.strokeStyle = 'rgba(249, 115, 22, 0.58)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 18; i += 1) {
      let x = ((i * 97) % (w - 120)) + 60;
      let y = ((i * 71) % (h - 100)) + 50;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let s = 0; s < 4; s += 1) {
        x += (i + s) % 2 === 0 ? 32 : -32;
        y += s % 2 === 0 ? 24 : -24;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }

  // Crisp Stadium Pitch Markings & Center Poké Ball Circle
  ctx.strokeStyle = palette.lineColor;
  ctx.globalAlpha = 0.48;
  ctx.lineWidth = 5;
  ctx.strokeRect(26, 26, w - 52, h - 52);

  // Penalty / Trainer boxes on left & right
  ctx.lineWidth = 4;
  ctx.strokeRect(26, h * 0.24, 130, h * 0.52);
  ctx.strokeRect(w - 156, h * 0.24, 130, h * 0.52);

  ctx.beginPath();
  ctx.moveTo(w / 2, 26);
  ctx.lineTo(w / 2, h - 26);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(w / 2, h / 2, 92, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(w / 2, h / 2, 24, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  map.needsUpdate = true;

  // 2. Organic Turf Bump Map (512x256)
  const bw = 512;
  const bh = 256;
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = bw;
  bumpCanvas.height = bh;
  const bCtx = bumpCanvas.getContext('2d');
  let bumpMap = null;
  if (bCtx) {
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, bw, bh);
    for (let i = 0; i < 6000; i += 1) {
      const x = (i * 173.1) % bw;
      const y = (i * 97.9) % bh;
      const shade = 100 + ((i * 29) % 56);
      bCtx.fillStyle = `rgb(${shade},${shade},${shade})`;
      bCtx.fillRect(x, y, 2, 3);
    }
    bumpMap = new THREE.CanvasTexture(bumpCanvas);
    bumpMap.wrapS = THREE.RepeatWrapping;
    bumpMap.wrapT = THREE.RepeatWrapping;
    bumpMap.repeat.set(3, 2);
    bumpMap.needsUpdate = true;
  }

  return { map, bumpMap };
}

/**
 * Live offscreen HTMLCanvasElement renderer for the twin curved holographic Jumbotrons:
 * Displays matchup headline ('SQUAD CHALLENGE • LUGIA VS LUGIA • ROUND 1'),
 * animated VS emblem, live HP & ULT bars, and wave lines.
 */
function createLiveJumbotronController() {
  if (typeof document === 'undefined') return null;

  const width = 768;
  const height = 384;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;

  let lastDrawSec = -10;
  let lastSig = '';

  const draw = ({
    matchLabel = 'SQUAD CHALLENGE',
    fighterA = null,
    fighterB = null,
    roundNumber = 1,
    elapsedSec = 0,
  } = {}) => {
    const nameA = String(fighterA?.displayName || 'POKÉMON A').toUpperCase();
    const nameB = String(fighterB?.displayName || 'POKÉMON B').toUpperCase();
    const hpPctA = Math.max(
      0,
      Math.min(1, Number(fighterA?.currentHp ?? 100) / Math.max(1, Number(fighterA?.maxHp ?? 100)))
    );
    const hpPctB = Math.max(
      0,
      Math.min(1, Number(fighterB?.currentHp ?? 100) / Math.max(1, Number(fighterB?.maxHp ?? 100)))
    );
    const ultA = Math.max(0, Math.min(1, Number(fighterA?.ultCharge ?? 0) / 100));
    const ultB = Math.max(0, Math.min(1, Number(fighterB?.ultCharge ?? 0) / 100));

    const sig = `${matchLabel}|${nameA}|${nameB}|${roundNumber}|${Math.round(hpPctA * 40)}|${Math.round(hpPctB * 40)}|${Math.round(ultA * 20)}|${Math.round(ultB * 20)}`;
    if (sig === lastSig && elapsedSec - lastDrawSec < 0.14) return;
    lastSig = sig;
    lastDrawSec = elapsedSec;

    // Deep holographic twilight screen background
    const bg = ctx.createLinearGradient(0, 0, width, height);
    bg.addColorStop(0, '#071c36');
    bg.addColorStop(0.5, '#13163b');
    bg.addColorStop(1, '#2d103c');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    // Subtle scanline & holographic grid
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
    ctx.lineWidth = 1;
    for (let y = 0; y < height; y += 16) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    // Animated cyan-to-magenta energy waveform across center
    ctx.save();
    ctx.lineWidth = 3;
    const waveGrad = ctx.createLinearGradient(0, 0, width, 0);
    waveGrad.addColorStop(0, '#22d3ee');
    waveGrad.addColorStop(0.5, '#fde047');
    waveGrad.addColorStop(1, '#f43f5e');
    ctx.strokeStyle = waveGrad;
    ctx.beginPath();
    for (let x = 24; x <= width - 24; x += 12) {
      const y =
        height * 0.56 +
        Math.sin(x * 0.032 + elapsedSec * 4.5) * 16 +
        Math.cos(x * 0.065 - elapsedSec * 3.1) * 7;
      if (x === 24) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();

    // Left (Cyan) & Right (Magenta) spotlight glows
    const glowL = ctx.createRadialGradient(170, 185, 16, 170, 185, 160);
    glowL.addColorStop(0, 'rgba(34, 211, 238, 0.45)');
    glowL.addColorStop(1, 'rgba(34, 211, 238, 0)');
    ctx.fillStyle = glowL;
    ctx.fillRect(0, 0, width / 2, height);

    const glowR = ctx.createRadialGradient(width - 170, 185, 16, width - 170, 185, 160);
    glowR.addColorStop(0, 'rgba(217, 70, 239, 0.45)');
    glowR.addColorStop(1, 'rgba(217, 70, 239, 0)');
    ctx.fillStyle = glowR;
    ctx.fillRect(width / 2, 0, width / 2, height);

    // Top holographic banner strip
    ctx.fillStyle = 'rgba(7, 11, 22, 0.85)';
    ctx.fillRect(0, 0, width, 62);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 62);
    ctx.lineTo(width, 62);
    ctx.stroke();

    ctx.font = '900 24px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fde68a';
    ctx.fillText(
      `${String(matchLabel || 'ARENA 3D').toUpperCase()} • ${nameA} VS ${nameB} • ROUND ${roundNumber}`,
      width / 2,
      40
    );

    // Fighter Emblem Crests & Names
    ctx.textAlign = 'left';
    ctx.fillStyle = '#67e8f9';
    ctx.font = '900 36px system-ui, -apple-system, sans-serif';
    ctx.fillText(nameA.slice(0, 14), 38, 152);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#f5d0fe';
    ctx.fillText(nameB.slice(0, 14), width - 38, 152);

    // Blazing Center VS Badge
    ctx.save();
    ctx.translate(width / 2, 180);
    const pulseScale = 1 + Math.sin(elapsedSec * 5.0) * 0.06;
    ctx.scale(pulseScale, pulseScale);
    ctx.beginPath();
    ctx.arc(0, 0, 44, 0, Math.PI * 2);
    const vsBg = ctx.createRadialGradient(0, 0, 6, 0, 0, 46);
    vsBg.addColorStop(0, '#fef08a');
    vsBg.addColorStop(0.55, '#06b6d4');
    vsBg.addColorStop(1, '#7c3aed');
    ctx.fillStyle = vsBg;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.font = 'italic 900 38px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#090d16';
    ctx.fillText('VS', 0, 14);
    ctx.restore();

    // Live HP & Energy Bars (Bottom Display Deck)
    const barY = 276;
    const barW = 286;
    const barH = 22;

    // Player A HP bar
    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.fillRect(38, barY, barW, barH);
    const hpGradA = ctx.createLinearGradient(38, 0, 38 + barW, 0);
    hpGradA.addColorStop(0, '#06b6d4');
    hpGradA.addColorStop(1, '#34d399');
    ctx.fillStyle = hpGradA;
    ctx.fillRect(38, barY, Math.max(4, barW * hpPctA), barH);
    ctx.strokeStyle = 'rgba(103, 232, 249, 0.85)';
    ctx.lineWidth = 2;
    ctx.strokeRect(38, barY, barW, barH);

    // Player A ULT bar
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(38, barY + 30, barW, 10);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(38, barY + 30, barW * ultA, 10);

    // Opponent B HP bar (right-aligned)
    const rightX = width - 38 - barW;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.fillRect(rightX, barY, barW, barH);
    const hpGradB = ctx.createLinearGradient(rightX, 0, rightX + barW, 0);
    hpGradB.addColorStop(0, '#f43f5e');
    hpGradB.addColorStop(1, '#c026d3');
    ctx.fillStyle = hpGradB;
    const fillB = Math.max(4, barW * hpPctB);
    ctx.fillRect(rightX + (barW - fillB), barY, fillB, barH);
    ctx.strokeStyle = 'rgba(244, 114, 182, 0.85)';
    ctx.lineWidth = 2;
    ctx.strokeRect(rightX, barY, barW, barH);

    // Opponent B ULT bar
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(rightX, barY + 30, barW, 10);
    ctx.fillStyle = '#e879f9';
    ctx.fillRect(rightX + barW * (1 - ultB), barY + 30, barW * ultB, 10);

    // Outer glowing stadium frame border
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, width - 6, height - 6);

    texture.needsUpdate = true;
  };

  draw();

  return {
    texture,
    update: draw,
    dispose() {
      texture.dispose();
    },
  };
}

/**
 * Constructs the full 3D Ancient Twilight Colosseum Championship Arena:
 *  - Panoramic twilight celestial skybox dome (aurora, shooting stars, mountains)
 *  - Instanced distant floating crystal islands
 *  - Ancient stone colosseum amphitheater, instanced Roman arches/pillars, banners & braziers
 *  - Animated roaring audience stands with flickering camera flashes
 *  - 4 Cardinal volumetric floodlight towers
 *  - Dual curved live holographic Jumbotrons (CanvasTexture)
 *  - High-res grass turf with bump map, additive glowing boundary lines & interactive spinning runic rings
 */
export function buildArena3DEnvironment(scene, environmentInput = 'grass', qualityCfg) {
  const envMeta =
    typeof environmentInput === 'string'
      ? getArenaEnvironment(environmentInput)
      : environmentInput || getArenaEnvironment('grass');
  const envKey = envMeta.key === 'random' ? 'grass' : envMeta.key || 'grass';
  const palette = ENVIRONMENT_3D_PALETTES[envKey] || ENVIRONMENT_3D_PALETTES.grass;
  const isLow = qualityCfg?.key === 'low';

  const root = new THREE.Group();
  root.name = `arena3d_env_${envKey}`;

  scene.background = new THREE.Color(palette.skyFog);
  scene.fog = new THREE.FogExp2(palette.skyFog, isLow ? 0.008 : 0.0068);

  const animatedShaders = [];

  // =========================================================================
  // 1. TWILIGHT CELESTIAL SKYBOX DOME (ALWAYS ON — LIGHTWEIGHT SINGLE SPHERE)
  // =========================================================================
  const skyMat = createTwilightSkyboxMaterial(envKey);
  animatedShaders.push(skyMat);
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(420, isLow ? 20 : 32, isLow ? 14 : 24), skyMat);
  skyDome.name = 'twilight_skybox_dome';
  root.add(skyDome);

  // Distant Floating Crystal Islands (InstancedMesh — Medium / High / Ultra)
  let floatingIslandBaseMesh = null;
  let floatingIslandCrystalMesh = null;
  const islandSpecs = [];
  if (qualityCfg?.floatingIslands !== false) {
    const islandCount = qualityCfg?.key === 'ultra' ? 10 : 6;
    floatingIslandBaseMesh = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(2.6, 0),
      new THREE.MeshStandardMaterial({ color: '#3b3752', roughness: 0.9, metalness: 0.1 }),
      islandCount
    );
    floatingIslandCrystalMesh = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(1.5, 0),
      new THREE.MeshStandardMaterial({
        color: '#a78bfa',
        emissive: '#7c3aed',
        emissiveIntensity: 0.58,
        roughness: 0.3,
        metalness: 0.3,
      }),
      islandCount
    );

    const dummy = new THREE.Object3D();
    for (let i = 0; i < islandCount; i += 1) {
      const ang = -Math.PI * 0.9 + (i / Math.max(1, islandCount - 1)) * Math.PI * 0.8;
      const radius = 52 + ((i * 19) % 34);
      const baseY = 17 + ((i * 7) % 14);
      const scale = 0.8 + ((i * 13) % 9) * 0.14;
      islandSpecs.push({
        x: Math.cos(ang) * radius,
        y: baseY,
        z: Math.sin(ang) * radius - 14,
        scale,
        phase: i * 1.15,
      });

      dummy.position.set(islandSpecs[i].x, baseY, islandSpecs[i].z);
      dummy.scale.set(scale * 1.15, scale * 0.72, scale);
      dummy.rotation.set(0.1, i * 0.7, 0.08);
      dummy.updateMatrix();
      floatingIslandBaseMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(islandSpecs[i].x, baseY + 1.8 * scale, islandSpecs[i].z);
      dummy.scale.set(scale * 0.75, scale * 1.55, scale * 0.75);
      dummy.updateMatrix();
      floatingIslandCrystalMesh.setMatrixAt(i, dummy.matrix);
    }
    floatingIslandBaseMesh.instanceMatrix.needsUpdate = true;
    floatingIslandCrystalMesh.instanceMatrix.needsUpdate = true;
    root.add(floatingIslandBaseMesh, floatingIslandCrystalMesh);
  }

  // =========================================================================
  // 2. CINEMATIC TWILIGHT LIGHTING RIG (BALANCED FOR ACES FILMIC CLARITY)
  // =========================================================================
  const hemi = new THREE.HemisphereLight(palette.ambientColor, '#161124', 0.62);
  root.add(hemi);

  const keyLight = new THREE.DirectionalLight(palette.keyColor, 1.26);
  keyLight.position.set(8, 18, 12);
  if (qualityCfg?.shadows) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(qualityCfg.shadowMapSize, qualityCfg.shadowMapSize);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 48;
    keyLight.shadow.camera.left = -15;
    keyLight.shadow.camera.right = 15;
    keyLight.shadow.camera.top = 12;
    keyLight.shadow.camera.bottom = -12;
    keyLight.shadow.bias = -0.0008;
  }
  root.add(keyLight);

  // Dual dramatic twilight rim lights (warm sunset amber + cool aurora cyan)
  const rimLight = new THREE.DirectionalLight('#f4a261', 0.56);
  rimLight.position.set(-14, 11, -16);
  root.add(rimLight);

  const auroraRim = new THREE.DirectionalLight('#22d3ee', 0.38);
  auroraRim.position.set(14, 9, -14);
  root.add(auroraRim);

  // =========================================================================
  // 3. DETAILED GRASS TURF, BUMP MAP, CRISP PITCH LINES & STONE APRON
  // =========================================================================
  const apronMesh = new THREE.Mesh(
    new THREE.CircleGeometry(23, 48),
    new THREE.MeshStandardMaterial({
      color: '#1b202b',
      roughness: 0.88,
      metalness: 0.12,
    })
  );
  apronMesh.rotation.x = -Math.PI / 2;
  apronMesh.position.y = -0.04;
  apronMesh.receiveShadow = Boolean(qualityCfg?.shadows);
  root.add(apronMesh);

  const { map: floorTex, bumpMap: floorBumpTex } = createStadiumFloorTextures(palette, envKey);
  const aniso = Math.max(1, Number(qualityCfg?.textureAnisotropy) || 4);
  if (floorTex) floorTex.anisotropy = aniso;
  if (floorBumpTex) floorBumpTex.anisotropy = aniso;

  const { normalMap: floorNormalTex, roughnessMap: floorRoughTex } =
    createPitchNormalAndRoughnessMaps(isLow ? 256 : 512, 4242 + envKey.length * 131, 4, 3, aniso);

  const floorWidth = ARENA_3D_HALF_WIDTH * 2 + 2.4;
  const floorDepth = ARENA_3D_HALF_DEPTH * 2 + 2.4;

  // Solid bevel plinth underneath the relieved 3D turf surface
  const floorPlinth = new THREE.Mesh(
    new THREE.BoxGeometry(floorWidth + 0.35, 0.48, floorDepth + 0.35),
    new THREE.MeshStandardMaterial({
      color: '#1b2230',
      roughness: 0.9,
      metalness: 0.08,
    })
  );
  floorPlinth.position.y = -0.26;
  floorPlinth.receiveShadow = Boolean(qualityCfg?.shadows);
  root.add(floorPlinth);

  // Subdivided PBR turf plane with subtle vertex relief around center circle & goal boxes
  const turfGeo = new THREE.PlaneGeometry(
    floorWidth,
    floorDepth,
    isLow ? 20 : 48,
    isLow ? 14 : 32
  );
  turfGeo.rotateX(-Math.PI / 2);
  applyTurfHeightRelief(turfGeo, {
    shape: 'rect',
    halfWidth: floorWidth * 0.5,
    halfDepth: floorDepth * 0.5,
    amplitude: 0.032,
  });

  const floorMat = new THREE.MeshStandardMaterial({
    map: floorTex || null,
    normalMap: floorNormalTex || null,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: floorRoughTex || null,
    bumpMap: !isLow && floorBumpTex ? floorBumpTex : null,
    bumpScale: 0.045,
    color: floorTex ? 0xffffff : palette.floorA,
    roughness: envKey === 'ice' ? 0.36 : envKey === 'seaside' ? 0.48 : 0.88,
    metalness: envKey === 'ice' ? 0.14 : 0.03,
    blending: THREE.NormalBlending,
  });
  const floorMesh = new THREE.Mesh(turfGeo, floorMat);
  floorMesh.name = 'arena3d_pbr_turf';
  floorMesh.position.y = 0.0;
  floorMesh.receiveShadow = Boolean(qualityCfg?.shadows);
  root.add(floorMesh);

  // Collect tall_grass patch centers for GPU-instanced 3D turf grass blades
  const grassPatchCenters = ARENA_TERRAIN_ZONES.filter((z) => z.type === 'tall_grass').map((z) => {
    const p = world2DTo3D(z.x, z.y, 0);
    return {
      x: p.x,
      z: p.z,
      rx: length2DTo3D(z.rx || 105),
      rz: length2DTo3D(z.ry || 55),
    };
  });

  const grassCount =
    isLow
      ? 120
      : qualityCfg?.key === 'ultra'
        ? 980
        : qualityCfg?.key === 'high'
          ? 640
          : 360;
  const instancedGrass = createInstancedTurfGrass({
    shape: 'rect',
    halfWidth: floorWidth * 0.5,
    halfDepth: floorDepth * 0.5,
    count: grassCount,
    baseColorHex: palette.floorB,
    tipColorHex: palette.mossColor,
    seed: 90125 + envKey.length * 17,
    receiveShadow: Boolean(qualityCfg?.shadows),
    extraPatchCenters: grassPatchCenters,
  });
  root.add(instancedGrass.mesh);

  // Refractive Water + Animated Caustics on Seaside / Water stages (60 FPS GLSL shader, zero whiteout)
  const waterCaustics =
    envKey === 'seaside'
      ? createWaterCausticsOverlay({
          shape: 'rect',
          width: floorWidth * 0.96,
          depth: floorDepth * 0.94,
          y: 0.028,
        })
      : null;
  if (waterCaustics) {
    root.add(waterCaustics.mesh);
  }

  // GPU-Instanced Perimeter Props (boulders + illuminated stadium beacons with grounded contact AO)
  const perimeterProps = createPerimeterPropsInstanced({
    shape: 'rect',
    halfWidth: floorWidth * 0.5,
    halfDepth: floorDepth * 0.5,
    count: isLow ? 10 : 18,
    accentHex: palette.rimGlow,
    rockHex: palette.rockColor,
    seed: 44109 + envKey.length * 31,
  });
  root.add(perimeterProps.group);

  // Crisp Tournament Boundary Lines & Center Poké Ball Circle (NormalBlending, non-bloomed so turf stays razor-sharp)
  const lineGlowMat = new THREE.MeshStandardMaterial({
    color: palette.lineColor,
    emissive: palette.rimGlow,
    emissiveIntensity: 0.24,
    roughness: 0.72,
    metalness: 0.05,
    transparent: true,
    opacity: 0.62,
    blending: THREE.NormalBlending,
    depthWrite: false,
  });
  const lineThickness = 0.085;
  const borderN = new THREE.Mesh(new THREE.BoxGeometry(floorWidth, 0.03, lineThickness), lineGlowMat);
  borderN.position.set(0, 0.02, -floorDepth / 2);
  const borderS = borderN.clone();
  borderS.position.z = floorDepth / 2;
  const borderW = new THREE.Mesh(new THREE.BoxGeometry(lineThickness, 0.03, floorDepth), lineGlowMat);
  borderW.position.set(-floorWidth / 2, 0.02, 0);
  const borderE = borderW.clone();
  borderE.position.x = floorWidth / 2;
  const centerLine = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.02, floorDepth), lineGlowMat);
  centerLine.position.set(0, 0.018, 0);

  const centerCircle = new THREE.Mesh(
    new THREE.RingGeometry(2.15, 2.27, 48),
    new THREE.MeshStandardMaterial({
      color: '#a7f3d0',
      emissive: palette.rimGlow,
      emissiveIntensity: 0.22,
      roughness: 0.72,
      metalness: 0.05,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.56,
      blending: THREE.NormalBlending,
      depthWrite: false,
    })
  );
  centerCircle.rotation.x = -Math.PI / 2;
  centerCircle.position.y = 0.022;

  root.add(borderN, borderS, borderW, borderE, centerLine, centerCircle);

  // =========================================================================
  // 4. INTERACTIVE POLAR RUNIC TARGET RINGS UNDERNEATH BOTH ACTIVE POKÉMON
  // Kept off BLOOM_LAYER with NormalBlending so Mewtwo/Venusaur feet & shadows stay crisp.
  // =========================================================================
  const runicMatA = createRunicRingMaterial('#00f0ff', '#a5f3fc');
  const runicMatB = createRunicRingMaterial('#ff1f7a', '#fcd34d');
  animatedShaders.push(runicMatA, runicMatB);

  const runicGeo = new THREE.PlaneGeometry(3.6, 3.6);
  const runicRingA = new THREE.Mesh(runicGeo, runicMatA);
  runicRingA.name = 'player_runic_ring';
  runicRingA.rotation.x = -Math.PI / 2;
  runicRingA.position.set(-4.5, 0.042, 0);

  const runicRingB = new THREE.Mesh(runicGeo, runicMatB);
  runicRingB.name = 'opponent_runic_ring';
  runicRingB.rotation.x = -Math.PI / 2;
  runicRingB.position.set(4.5, 0.042, 0);

  // Soft baked AO contact shadows anchoring both ground aura rings to the 3D turf
  const ringAoA = createContactShadowMesh(1.95, 0.42, 0.024);
  ringAoA.position.set(-4.5, 0.024, 0);
  const ringAoB = createContactShadowMesh(1.95, 0.42, 0.024);
  ringAoB.position.set(4.5, 0.024, 0);

  root.add(ringAoA, ringAoB, runicRingA, runicRingB);

  // =========================================================================
  // 4B. POOLED CINEMATIC KO FINISHER FX (RECALL VORTEX, IMPACT RING & SPOTLIGHT)
  // Zero per-KO geometry allocation; toggled via `.visible` & reset cleanly on skip.
  // =========================================================================
  const recallVortexMat = createRecallVortexMaterial();
  animatedShaders.push(recallVortexMat);
  const recallVortexMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(1.48, 1.08, 4.5, isLow ? 16 : 24, 1, true),
    recallVortexMat
  );
  recallVortexMesh.name = 'ko_recall_vortex';
  recallVortexMesh.visible = false;
  enableBloomLayer(recallVortexMesh, false);
  root.add(recallVortexMesh);

  // Expanding concentric planar KO shockwave rings (2 rings)
  const koShockwaveGroup = new THREE.Group();
  koShockwaveGroup.name = 'ko_impact_shockwave';
  const koRingOuter = new THREE.Mesh(
    new THREE.RingGeometry(0.6, 0.92, isLow ? 24 : 40),
    new THREE.MeshBasicMaterial({
      color: '#fde047',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  koRingOuter.rotation.x = -Math.PI / 2;
  const koRingInner = new THREE.Mesh(
    new THREE.RingGeometry(0.35, 0.58, isLow ? 20 : 32),
    new THREE.MeshBasicMaterial({
      color: '#ff2255',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  koRingInner.rotation.x = -Math.PI / 2;
  koShockwaveGroup.add(koRingOuter, koRingInner);
  enableBloomLayer(koShockwaveGroup, true);
  koShockwaveGroup.visible = false;
  root.add(koShockwaveGroup);

  // Suspended KO impact spark burst (modest 45 particles on LOW, 220 on ULTRA)
  const koSparkCount = isLow ? 45 : qualityCfg?.key === 'ultra' ? 220 : 120;
  const koSparkGeo = new THREE.BufferGeometry();
  const koSparkPos = new Float32Array(koSparkCount * 3);
  const koSparkDirs = new Float32Array(koSparkCount * 3);
  for (let i = 0; i < koSparkCount; i += 1) {
    const theta = (i / koSparkCount) * Math.PI * 2 + (i % 7) * 0.37;
    const elev = 0.25 + ((i * 29) % 100) / 110;
    const speed = 2.2 + ((i * 53) % 100) / 18;
    koSparkDirs[i * 3] = Math.cos(theta) * speed;
    koSparkDirs[i * 3 + 1] = elev * speed;
    koSparkDirs[i * 3 + 2] = Math.sin(theta) * speed;
  }
  koSparkGeo.setAttribute('position', new THREE.BufferAttribute(koSparkPos, 3));
  const koSparkMat = new THREE.PointsMaterial({
    color: '#fef08a',
    size: isLow ? 0.18 : 0.24,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const koSparkPoints = new THREE.Points(koSparkGeo, koSparkMat);
  koSparkPoints.name = 'ko_impact_sparks';
  koSparkPoints.visible = false;
  enableBloomLayer(koSparkPoints, false);
  root.add(koSparkPoints);

  // Winner Spotlight (SpotLight on Med/High/Ultra, soft additive golden rim disc on LOW)
  let winnerSpotLight = null;
  let winnerSpotTarget = null;
  if (!isLow) {
    winnerSpotTarget = new THREE.Object3D();
    root.add(winnerSpotTarget);
    winnerSpotLight = new THREE.SpotLight('#fff4d6', 0, 26, Math.PI / 5.5, 0.55, 1.1);
    winnerSpotLight.target = winnerSpotTarget;
    root.add(winnerSpotLight);
  }
  const winnerRimHalo = new THREE.Mesh(
    new THREE.RingGeometry(1.1, 2.55, 36),
    new THREE.MeshBasicMaterial({
      color: '#fef08a',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  winnerRimHalo.rotation.x = -Math.PI / 2;
  winnerRimHalo.visible = false;
  enableBloomLayer(winnerRimHalo, false);
  root.add(winnerRimHalo);

  // Floating Golden & Cyan Victory Embers/Confetti around the Champion (scaled down on LOW)
  const emberCount = isLow ? 32 : qualityCfg?.key === 'ultra' ? 160 : 90;
  const emberGeo = new THREE.BufferGeometry();
  const emberPos = new Float32Array(emberCount * 3);
  const emberColors = new Float32Array(emberCount * 3);
  const emberSeeds = new Float32Array(emberCount * 3);
  const eGold = new THREE.Color('#fde047');
  const eCyan = new THREE.Color('#22d3ee');
  const eWhite = new THREE.Color('#ffffff');
  for (let i = 0; i < emberCount; i += 1) {
    emberSeeds[i * 3] = (i / emberCount) * Math.PI * 2;
    emberSeeds[i * 3 + 1] = 0.6 + ((i * 37) % 100) / 36;
    emberSeeds[i * 3 + 2] = ((i * 53) % 100) / 100;
    const c = i % 3 === 0 ? eGold : i % 3 === 1 ? eCyan : eWhite;
    emberColors[i * 3] = c.r;
    emberColors[i * 3 + 1] = c.g;
    emberColors[i * 3 + 2] = c.b;
  }
  emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
  emberGeo.setAttribute('color', new THREE.BufferAttribute(emberColors, 3));
  const emberMat = new THREE.PointsMaterial({
    size: isLow ? 0.14 : 0.2,
    vertexColors: true,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const victoryEmbers = new THREE.Points(emberGeo, emberMat);
  victoryEmbers.name = 'ko_victory_embers';
  victoryEmbers.visible = false;
  enableBloomLayer(victoryEmbers, false);
  root.add(victoryEmbers);

  const baseHemiIntensity = hemi.intensity;
  const baseKeyIntensity = keyLight.intensity;
  const baseRimIntensity = rimLight.intensity;
  const baseColorA = new THREE.Color('#00f0ff');
  const baseSecA = new THREE.Color('#cffafe');
  const baseColorB = new THREE.Color('#ff1f7a');
  const baseSecB = new THREE.Color('#fde047');
  const crackedCrimson = new THREE.Color('#ff2255');
  const crackedGlow = new THREE.Color('#fda4af');
  const rivalWinColor = new THREE.Color('#c026d3');

  // =========================================================================
  // 5. AUTHORITATIVE TERRAIN COVER ZONES (FROM ARENA_TERRAIN_ZONES)
  // =========================================================================
  const grassTufts = [];
  for (const zone of ARENA_TERRAIN_ZONES) {
    const pos = world2DTo3D(zone.x, zone.y, 0);
    if (zone.type === 'stone_outcrop') {
      const r = Math.max(0.55, length2DTo3D(zone.radius || 34));
      const rockGroup = new THREE.Group();
      rockGroup.position.set(pos.x, 0, pos.z);

      const mainRock = new THREE.Mesh(
        new THREE.DodecahedronGeometry(r * 0.92, 0),
        new THREE.MeshStandardMaterial({
          color: palette.rockColor,
          roughness: 0.88,
          metalness: 0.1,
        })
      );
      mainRock.scale.set(1.12, 0.72, 0.95);
      mainRock.position.y = r * 0.4;
      mainRock.castShadow = Boolean(qualityCfg?.shadows);
      mainRock.receiveShadow = Boolean(qualityCfg?.shadows);
      rockGroup.add(mainRock);

      const crownCrystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(r * 0.36, 0),
        new THREE.MeshStandardMaterial({
          color: palette.mossColor,
          emissive: palette.mossColor,
          emissiveIntensity: envKey === 'volcano' || envKey === 'ruins' ? 0.52 : 0.18,
          roughness: 0.45,
        })
      );
      crownCrystal.position.set(r * 0.18, r * 0.74, -r * 0.12);
      const rockAo = createContactShadowMesh(r * 1.38, 0.62, 0.022);
      rockGroup.add(rockAo, mainRock, crownCrystal);
      root.add(rockGroup);
    } else if (zone.type === 'tall_grass') {
      const rx = length2DTo3D(zone.rx || 105);
      const rz = length2DTo3D(zone.ry || 55);
      const patchPad = new THREE.Mesh(
        new THREE.CircleGeometry(1, 24),
        new THREE.MeshStandardMaterial({
          color: palette.mossColor,
          emissive: palette.mossColor,
          emissiveIntensity: 0.12,
          transparent: true,
          opacity: 0.32,
          roughness: 0.92,
        })
      );
      patchPad.rotation.x = -Math.PI / 2;
      patchPad.scale.set(rx, rz, 1);
      patchPad.position.set(pos.x, 0.015, pos.z);
      root.add(patchPad);

      const bladeCount = isLow ? 10 : 20;
      const bladeGeo = new THREE.BoxGeometry(0.15, 0.4, 0.04);
      const bladeMat = new THREE.MeshStandardMaterial({
        color: palette.mossColor,
        roughness: 0.76,
      });
      for (let i = 0; i < bladeCount; i += 1) {
        const ang = (i / bladeCount) * Math.PI * 2;
        const radFrac = 0.2 + ((i * 37) % 72) / 100;
        const tuft = new THREE.Group();
        const b1 = new THREE.Mesh(bladeGeo, bladeMat);
        b1.rotation.z = 0.12;
        const b2 = new THREE.Mesh(bladeGeo, bladeMat);
        b2.rotation.y = Math.PI / 3;
        b2.rotation.z = -0.14;
        tuft.add(b1, b2);
        tuft.position.set(
          pos.x + Math.cos(ang) * rx * radFrac,
          0.18,
          pos.z + Math.sin(ang) * rz * radFrac
        );
        tuft.rotation.y = ang;
        root.add(tuft);
        grassTufts.push({ mesh: tuft, phase: i * 0.45 });
      }
    }
  }

  // =========================================================================
  // 6. ANCIENT GRAND COLOSSEUM, ROARING AUDIENCE, ARCHES, BANNERS & BRAZIERS
  // =========================================================================
  const neonStrips = [];
  const brazierLights = [];
  const stoneMat = new THREE.MeshStandardMaterial({
    color: '#5a534c',
    roughness: 0.88,
    metalness: 0.08,
  });
  const warmStoneMat = new THREE.MeshStandardMaterial({
    color: '#786b5e',
    roughness: 0.84,
    metalness: 0.08,
  });

  // Low perimeter stone arena balustrade (present on all quality tiers)
  const lowerWall = new THREE.Mesh(
    new THREE.CylinderGeometry(16.8, 16.5, 1.35, isLow ? 24 : 40, 1, true),
    stoneMat
  );
  lowerWall.material.side = THREE.DoubleSide;
  lowerWall.position.y = 0.65;
  root.add(lowerWall);

  // Parallax Layer Groups: outer stadium rim & cantilevered canopy, floodlight towers
  const outerRimParallaxGroup = new THREE.Group();
  outerRimParallaxGroup.name = 'arena3d_outer_rim_parallax';
  root.add(outerRimParallaxGroup);

  const floodlightGroup = new THREE.Group();
  floodlightGroup.name = 'arena3d_floodlight_parallax';
  root.add(floodlightGroup);

  // Layered 3D Grandstand Architecture (touchline ad boards, concourse railings,
  // 4 recessed tunnel portals, depth-sorted tiered crowd clusters & canopy ribs)
  const layeredStands = createLayeredGrandstandDetails({
    innerRadius: 16.65,
    tierCount: isLow ? 2 : 3,
    tierRise: 2.35,
    tierRun: 2.65,
    accentHex: palette.rimGlow,
    secondaryHex: palette.accentGlow,
    isUltra: qualityCfg?.key === 'ultra',
    includeCrowdClusters: qualityCfg?.crowdRings !== false,
    seed: 7319,
  });
  root.add(layeredStands.innerGroup);
  outerRimParallaxGroup.add(layeredStands.outerRimGroup);

  if (qualityCfg?.crowdRings !== false) {
    // Tiered amphitheater cheering audience bowl (custom crowd shader with camera flashes)
    const crowdMat = createAudienceCrowdMaterial();
    animatedShaders.push(crowdMat);
    const audienceBowl = new THREE.Mesh(
      new THREE.CylinderGeometry(23.2, 16.9, 5.8, 48, 1, true),
      crowdMat
    );
    audienceBowl.name = 'colosseum_audience_bowl';
    audienceBowl.position.y = 4.1;
    root.add(audienceBowl);

    // Subtle illuminated arena LED ribbon along balustrade & mid-tier (non-bloomed for sharp edges)
    for (const [rad, yOff, col] of [
      [16.85, 1.32, '#22d3ee'],
      [20.4, 4.45, '#f59e0b'],
    ]) {
      const strip = new THREE.Mesh(
        new THREE.TorusGeometry(rad, 0.075, 8, 56),
        new THREE.MeshStandardMaterial({
          color: col,
          emissive: col,
          emissiveIntensity: 0.42,
          roughness: 0.4,
          transparent: true,
          opacity: 0.56,
        })
      );
      strip.rotation.x = Math.PI / 2;
      strip.position.y = yOff;
      root.add(strip);
      neonStrips.push(strip);
    }

    // Modular Ancient Roman Colosseum Arched Colonnade (placed in outer parallax rim)
    const archCount = 26;
    const colonnadeRadius = 23.4;
    const pillarInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1.15, 5.2, 1.25),
      warmStoneMat,
      archCount
    );
    const lintelInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(5.65, 1.15, 1.4),
      warmStoneMat,
      archCount
    );
    const bannerInst = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1.1, 2.5),
      new THREE.MeshStandardMaterial({
        color: '#b91c1c',
        emissive: '#7f1d1d',
        emissiveIntensity: 0.25,
        side: THREE.DoubleSide,
        roughness: 0.7,
      }),
      archCount
    );

    const dummy = new THREE.Object3D();
    for (let i = 0; i < archCount; i += 1) {
      const a = (i / archCount) * Math.PI * 2;
      const px = Math.cos(a) * colonnadeRadius;
      const pz = Math.sin(a) * colonnadeRadius;

      dummy.position.set(px, 9.3, pz);
      dummy.rotation.set(0, -a + Math.PI / 2, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      pillarInst.setMatrixAt(i, dummy.matrix);

      // Upper arch lintel beam bridging between pillars
      const aMid = a + Math.PI / archCount;
      dummy.position.set(
        Math.cos(aMid) * colonnadeRadius,
        12.15,
        Math.sin(aMid) * colonnadeRadius
      );
      dummy.rotation.set(0, -aMid + Math.PI / 2, 0);
      dummy.updateMatrix();
      lintelInst.setMatrixAt(i, dummy.matrix);

      // Hanging tournament banner tucked slightly inside the rim
      dummy.position.set(
        Math.cos(aMid) * (colonnadeRadius - 0.85),
        8.6,
        Math.sin(aMid) * (colonnadeRadius - 0.85)
      );
      dummy.rotation.set(0, -aMid + Math.PI / 2, 0);
      dummy.updateMatrix();
      bannerInst.setMatrixAt(i, dummy.matrix);
    }
    pillarInst.instanceMatrix.needsUpdate = true;
    lintelInst.instanceMatrix.needsUpdate = true;
    bannerInst.instanceMatrix.needsUpdate = true;
    outerRimParallaxGroup.add(pillarInst, lintelInst, bannerInst);

    // Blazing Colosseum Braziers (Cyan arcane flames on Left / Player side, Amber fire on Right / Opponent side)
    const brazierAngles = [-2.55, -2.1, -1.65, -1.2, -0.75, -0.35, 0.35, 2.8];
    const flameMatCyan = createBrazierFlameMaterial('#0ea5e9', '#a5f3fc');
    const flameMatFire = createBrazierFlameMaterial('#f97316', '#fef08a');
    animatedShaders.push(flameMatCyan, flameMatFire);
    const maxPointLights = qualityCfg?.brazierLights ?? 2;

    for (let i = 0; i < brazierAngles.length; i += 1) {
      const a = brazierAngles[i];
      const bx = Math.cos(a) * 16.4;
      const bz = Math.sin(a) * 16.4;
      const isLeftCyan = bx < 0;

      const pedestal = new THREE.Mesh(
        new THREE.CylinderGeometry(0.45, 0.62, 1.35, 8),
        warmStoneMat
      );
      pedestal.position.set(bx, 1.55, bz);
      root.add(pedestal);

      const flameCone = new THREE.Mesh(
        new THREE.ConeGeometry(0.42, 1.35, 10, 1, true),
        isLeftCyan ? flameMatCyan : flameMatFire
      );
      flameCone.position.set(bx, 2.75, bz);
      enableBloomLayer(flameCone, false);
      root.add(flameCone);

      if (i < maxPointLights) {
        const pt = new THREE.PointLight(isLeftCyan ? '#38bdf8' : '#fb923c', 2.6, 13, 1.8);
        pt.position.set(bx, 3.1, bz);
        root.add(pt);
        brazierLights.push({ light: pt, baseIntensity: 2.6, phase: i * 1.7 });
      }
    }
  }

  // =========================================================================
  // 7. FOUR CARDINAL VOLUMETRIC FLOODLIGHT TOWERS
  // =========================================================================
  if (qualityCfg?.stadiumSpotlights) {
    const beamMat = createVolumetricBeamMaterial('#e0f4ff');
    animatedShaders.push(beamMat);
    const scaffoldMat = new THREE.MeshStandardMaterial({
      color: '#334155',
      roughness: 0.55,
      metalness: 0.65,
    });
    const lampMat = new THREE.MeshStandardMaterial({
      color: '#e2ecf5',
      emissive: '#dbeafe',
      emissiveIntensity: 0.65,
      roughness: 0.35,
      metalness: 0.15,
    });

    const towerPositions = [
      [-17.2, -13.2],
      [17.2, -13.2],
      [-19.5, 6.2],
      [19.5, 6.2],
    ];

    for (const [tx, tz] of towerPositions) {
      const tower = new THREE.Group();
      tower.position.set(tx, 0, tz);
      tower.lookAt(0, 0, 0);

      // Tall steel mast
      const mast = new THREE.Mesh(new THREE.BoxGeometry(0.65, 15.6, 0.65), scaffoldMat);
      mast.position.y = 7.8;
      tower.add(mast);

      // Angled LED floodlight bank frame (clamped emissive, non-bloomed so fixtures stay crisp)
      const headGroup = new THREE.Group();
      headGroup.position.set(0, 15.2, 0.5);
      headGroup.rotation.x = 0.42;

      const housing = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.85, 0.45), scaffoldMat);
      const lampPanel = new THREE.Mesh(new THREE.PlaneGeometry(3.45, 1.5), lampMat);
      lampPanel.name = 'stadium_floodlight_lamp';
      lampPanel.position.z = 0.25;
      headGroup.add(housing, lampPanel);

      // Subtle volumetric light cone sweeping toward stadium turf (kept off BLOOM_LAYER to prevent haze blowout)
      if (qualityCfg?.volumetricFloodlights !== false) {
        const coneLen = 22;
        const cone = new THREE.Mesh(
          new THREE.CylinderGeometry(0.95, 5.4, coneLen, 18, 1, true),
          beamMat
        );
        cone.name = 'stadium_floodlight_cone';
        cone.rotation.x = Math.PI / 2;
        cone.position.z = coneLen / 2 + 0.35;
        headGroup.add(cone);
      }

      tower.add(headGroup);
      floodlightGroup.add(tower);
    }
  }

  // =========================================================================
  // 8. DUAL MASSIVE FLOATING CURVED HOLOGRAPHIC JUMBOTRONS (CANVASTEXTURE)
  // =========================================================================
  let jumbotronCtrl = null;
  const jumbotronGroup = new THREE.Group();
  if (qualityCfg?.jumbotron !== false) {
    jumbotronCtrl = createLiveJumbotronController();
    const screenMat = new THREE.MeshBasicMaterial({
      map: jumbotronCtrl?.texture || null,
      color: 0xffffff,
      side: THREE.DoubleSide,
    });
    const frameMat = new THREE.MeshStandardMaterial({
      color: '#0f172a',
      metalness: 0.72,
      roughness: 0.28,
      emissive: '#0ea5e9',
      emissiveIntensity: 0.32,
    });

    const boardConfigs = [
      { x: -11.4, y: 11.4, z: -17.5, rotY: 0.32 },
      { x: 11.4, y: 11.4, z: -17.5, rotY: -0.32 },
    ];

    for (const cfg of boardConfigs) {
      const board = new THREE.Group();
      board.position.set(cfg.x, cfg.y, cfg.z);
      board.rotation.y = cfg.rotY;

      // Gently curved holographic screen arc (kept off BLOOM_LAYER so scoreboard text stays razor-sharp)
      const arcGeo = new THREE.CylinderGeometry(14, 14, 4.5, 24, 1, true, -0.32, 0.64);
      arcGeo.scale(-1, 1, 1); // Face inward toward arena center
      const screenMesh = new THREE.Mesh(arcGeo, screenMat);
      screenMesh.position.z = 14;

      // Backing frame
      const backGeo = new THREE.CylinderGeometry(14.25, 14.25, 4.95, 24, 1, true, -0.34, 0.68);
      const backMesh = new THREE.Mesh(backGeo, frameMat);
      backMesh.position.z = 14;

      board.add(backMesh, screenMesh);
      jumbotronGroup.add(board);
    }
    root.add(jumbotronGroup);
  }

  // =========================================================================
  // 9. DYNAMIC WEATHER & ATMOSPHERIC FLOATING PARTICLE FIELD
  // =========================================================================
  const pCount = qualityCfg?.weatherParticles || 60;
  const pGeo = new THREE.BufferGeometry();
  const pPositions = new Float32Array(pCount * 3);
  const pVelocities = [];
  const weather = envMeta.weather || null;

  for (let i = 0; i < pCount; i += 1) {
    pPositions[i * 3] = (Math.random() - 0.5) * 26;
    pPositions[i * 3 + 1] = Math.random() * 9 + 0.4;
    pPositions[i * 3 + 2] = (Math.random() - 0.5) * 18;
    if (weather === 'sun' || envKey === 'volcano') {
      pVelocities.push({
        x: (Math.random() - 0.5) * 0.4,
        y: 1.1 + Math.random() * 1.4,
        z: (Math.random() - 0.5) * 0.4,
      });
    } else if (weather === 'rain') {
      pVelocities.push({ x: -0.7, y: -10.5 - Math.random() * 3, z: 0.2 });
    } else if (weather === 'hail') {
      pVelocities.push({
        x: (Math.random() - 0.5) * 1.2,
        y: -3.2 - Math.random() * 1.5,
        z: (Math.random() - 0.5) * 1.2,
      });
    } else if (weather === 'sandstorm') {
      pVelocities.push({ x: 4.5 + Math.random() * 2, y: (Math.random() - 0.5) * 0.4, z: 0.8 });
    } else {
      pVelocities.push({
        x: (Math.random() - 0.5) * 0.35,
        y: 0.25 + Math.random() * 0.35,
        z: (Math.random() - 0.5) * 0.35,
      });
    }
  }
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
  const ambientKind =
    weather === 'sun' || envKey === 'volcano'
      ? 'ember'
      : weather === 'rain' || envKey === 'seaside'
        ? 'droplet'
        : envKey === 'grass' || envKey === 'forest'
          ? 'petal'
          : 'spark';
  const softParticleTex = getSoftParticleTexture(ambientKind);
  const pMat = new THREE.PointsMaterial({
    map: softParticleTex || null,
    color:
      ambientKind === 'ember'
        ? '#fb923c'
        : ambientKind === 'petal'
          ? '#a7f3d0'
          : palette.rimGlow,
    size: weather === 'rain' ? 0.24 : ambientKind === 'petal' ? 0.34 : 0.3,
    transparent: true,
    opacity: 0.72,
    alphaTest: 0.02,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const particles = new THREE.Points(pGeo, pMat);
  particles.name = `arena3d_ambient_${ambientKind}_particles`;
  root.add(particles);

  // Subtle Drifting Atmospheric Mist Layer around the outer arena basin (clamped opacity, zero whiteout)
  const mistGeo = new THREE.RingGeometry(floorWidth * 0.38, floorWidth * 0.92, 36);
  mistGeo.rotateX(-Math.PI / 2);
  const mistMat = new THREE.MeshBasicMaterial({
    color: palette.ambientColor,
    transparent: true,
    opacity: isLow ? 0.06 : 0.1,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mistLayer = new THREE.Mesh(mistGeo, mistMat);
  mistLayer.name = 'arena3d_atmospheric_mist';
  mistLayer.position.y = 0.55;
  root.add(mistLayer);

  scene.add(root);

  const islandDummy = new THREE.Object3D();

  return {
    root,
    envKey,
    palette,
    runicRingA,
    runicRingB,
    recallVortexMesh,
    update(elapsedSec, dtSec, weatherEnabled = true, dynamicState = null) {
      // Advance all GLSL shader uTime uniforms
      for (let i = 0; i < animatedShaders.length; i += 1) {
        if (animatedShaders[i]?.uniforms?.uTime) {
          animatedShaders[i].uniforms.uTime.value = elapsedSec;
        }
      }

      // Sync Interactive Runic Target Rings directly under active fighters
      const fA = dynamicState?.fighterA;
      const fB = dynamicState?.fighterB;
      const finisher = dynamicState?.finisher || null;
      const finisherActive = Boolean(finisher && finisher.phase && finisher.phase !== 'none' && !finisher.completed);

      if (fA?.position && (!fA.fainted || (finisherActive && finisher.loser?.side === 'A'))) {
        const pA = world2DTo3D(fA.position.x, fA.position.y, 0.042);
        runicRingA.position.set(pA.x, 0.042, pA.z);
        runicRingA.visible = true;
        ringAoA.position.set(pA.x, 0.024, pA.z);
        ringAoA.visible = true;
      } else if (fA?.fainted) {
        runicRingA.visible = false;
        ringAoA.visible = false;
      }

      if (fB?.position && (!fB.fainted || (finisherActive && finisher.loser?.side === 'B'))) {
        const pB = world2DTo3D(fB.position.x, fB.position.y, 0.042);
        runicRingB.position.set(pB.x, 0.042, pB.z);
        runicRingB.visible = true;
        ringAoB.position.set(pB.x, 0.024, pB.z);
        ringAoB.visible = true;
      } else if (fB?.fainted) {
        runicRingB.visible = false;
        ringAoB.visible = false;
      }

      // GPU-instanced 3D turf grass vertex wind sway + subtle camera-linked spatial parallax
      instancedGrass.update(elapsedSec, Boolean(weatherEnabled));
      applyStadiumParallax(
        {
          outerRim: outerRimParallaxGroup,
          floodlights: floodlightGroup,
          skyDome,
          baseCameraX: 0,
          baseCameraZ: 12,
        },
        dynamicState?.cameraPosition,
        !weatherEnabled
      );

      // Default clean runic & stadium lighting state (guarantees zero stale state after skip!)
      runicMatA.uniforms.uColor.value.copy(baseColorA);
      runicMatA.uniforms.uSecondary.value.copy(baseSecA);
      runicMatA.uniforms.uIntensity.value = 0.68;
      runicMatA.uniforms.uCrackAmount.value = 0.0;
      runicMatB.uniforms.uColor.value.copy(baseColorB);
      runicMatB.uniforms.uSecondary.value.copy(baseSecB);
      runicMatB.uniforms.uIntensity.value = 0.68;
      runicMatB.uniforms.uCrackAmount.value = 0.0;
      hemi.intensity = baseHemiIntensity;
      keyLight.intensity = baseKeyIntensity;
      rimLight.intensity = baseRimIntensity;
      recallVortexMesh.visible = false;
      koShockwaveGroup.visible = false;
      koSparkPoints.visible = false;
      winnerRimHalo.visible = false;
      victoryEmbers.visible = false;
      if (winnerSpotLight) winnerSpotLight.intensity = 0;

      if (finisherActive) {
        const loserSide = finisher.loser?.side;
        const winnerSide = finisher.winner?.side;
        const loserPos2d =
          (loserSide === 'A' ? fA?.position : fB?.position) || finisher.loser?.position || finisher.impactPos;
        const winnerPos2d =
          (winnerSide === 'A' ? fA?.position : fB?.position) || finisher.winner?.position;
        const loser3d = world2DTo3D(loserPos2d?.x ?? 500, loserPos2d?.y ?? 290, 0);
        const winner3d = world2DTo3D(winnerPos2d?.x ?? 500, winnerPos2d?.y ?? 290, 0);

        // Phase 1: Slow-Mo Final Blow expanding type-colored shockwave ring + suspended sparks
        if (finisher.phase === 'slowmo_impact') {
          const impT = Math.min(1, finisher.elapsed / (finisher.isMatchEnd ? 1.8 : 0.9));
          const typeHexMap = {
            psychic: '#e879f9',
            flying: '#38bdf8',
            dragon: '#818cf8',
            fire: '#fb923c',
            water: '#22d3ee',
            electric: '#facc15',
            grass: '#34d399',
            ice: '#67e8f9',
            ghost: '#a855f7',
            dark: '#a78bfa',
            fighting: '#f43f5e',
          };
          const moveRingHex = typeHexMap[String(finisher.finishingMoveType || '').toLowerCase()] || '#fde047';
          koRingOuter.material.color.set(moveRingHex);
          koShockwaveGroup.visible = true;
          koShockwaveGroup.position.set(loser3d.x, 0.22, loser3d.z);
          const scaleOuter = 0.65 + Math.pow(impT, 0.65) * 4.8;
          const scaleInner = 0.45 + Math.pow(impT, 0.55) * 3.2;
          koRingOuter.scale.setScalar(scaleOuter);
          koRingInner.scale.setScalar(scaleInner);
          koRingOuter.material.opacity = Math.max(0, (1 - impT) * 0.92);
          koRingInner.material.opacity = Math.max(0, (1 - impT * 0.85) * 0.95);

          koSparkPoints.visible = true;
          koSparkPoints.position.set(loser3d.x, 0.85, loser3d.z);
          const posAttr = koSparkGeo.attributes.position;
          const spreadT = 0.08 + impT * 0.72; // Feels suspended in slow-mo!
          for (let i = 0; i < koSparkCount; i += 1) {
            posAttr.setXYZ(
              i,
              koSparkDirs[i * 3] * spreadT,
              Math.max(-0.7, koSparkDirs[i * 3 + 1] * spreadT - spreadT * spreadT * 0.45),
              koSparkDirs[i * 3 + 2] * spreadT
            );
          }
          posAttr.needsUpdate = true;
          koSparkMat.opacity = Math.max(0, (1 - impT * 0.75) * 0.95);
        }

        // Phase 2: K.O.! Crimson cracked runic ring + rising crimson-gold recall vortex
        if (finisher.phase === 'ko_recall') {
          const rp = Math.max(0, Math.min(1, finisher.recallProgress || 0));
          const loserRingMat = loserSide === 'A' ? runicMatA : runicMatB;
          const loserRingMesh = loserSide === 'A' ? runicRingA : runicRingB;
          loserRingMat.uniforms.uColor.value.copy(crackedCrimson);
          loserRingMat.uniforms.uSecondary.value.copy(crackedGlow);
          loserRingMat.uniforms.uCrackAmount.value = Math.min(1, 0.35 + rp * 0.95);
          loserRingMat.uniforms.uIntensity.value = Math.max(0.05, (1.25 - rp * 1.15) * (0.85 + 0.15 * Math.sin(elapsedSec * 22)));
          loserRingMesh.visible = rp < 0.96;

          recallVortexMesh.visible = rp < 0.98;
          recallVortexMesh.position.set(loser3d.x, 2.25 + rp * 0.45, loser3d.z);
          recallVortexMat.uniforms.uProgress.value = rp;
        }

        // Phase 3 & 4: Winner Spotlight + Exit Fade (dim stadium ~0.72x, brighten winner ring, spotlight + floating embers)
        if (finisher.phase === 'winner_spotlight' || finisher.phase === 'exit_fade') {
          hemi.intensity = baseHemiIntensity * 0.72;
          keyLight.intensity = baseKeyIntensity * 0.74;
          rimLight.intensity = baseRimIntensity * 0.72;

          const loserRingMesh = loserSide === 'A' ? runicRingA : runicRingB;
          loserRingMesh.visible = false;

          const winnerRingMat = winnerSide === 'A' ? runicMatA : runicMatB;
          if (winnerSide === 'A') {
            winnerRingMat.uniforms.uColor.value.copy(baseColorA);
            winnerRingMat.uniforms.uSecondary.value.copy(baseSecA);
          } else {
            winnerRingMat.uniforms.uColor.value.copy(rivalWinColor);
            winnerRingMat.uniforms.uSecondary.value.copy(baseSecB);
          }
          winnerRingMat.uniforms.uIntensity.value = 1.02;

          winnerRimHalo.visible = true;
          winnerRimHalo.position.set(winner3d.x, 0.045, winner3d.z);
          winnerRimHalo.material.color.set(winnerSide === 'A' ? '#67e8f9' : '#f0abfc');
          winnerRimHalo.material.opacity = 0.3 + Math.sin(elapsedSec * 4) * 0.08;

          victoryEmbers.visible = true;
          victoryEmbers.position.set(winner3d.x, 0, winner3d.z);
          const eAttr = emberGeo.attributes.position;
          for (let i = 0; i < emberCount; i += 1) {
            const ang = emberSeeds[i * 3] + elapsedSec * 0.9;
            const rad = emberSeeds[i * 3 + 1];
            const yCycle = (emberSeeds[i * 3 + 2] + elapsedSec * 0.42) % 1;
            eAttr.setXYZ(
              i,
              Math.cos(ang) * rad,
              0.25 + yCycle * 4.4,
              Math.sin(ang) * rad
            );
          }
          eAttr.needsUpdate = true;

          if (winnerSpotLight && winnerSpotTarget) {
            winnerSpotTarget.position.set(winner3d.x, 1.0, winner3d.z);
            winnerSpotLight.position.set(winner3d.x, 10.5, winner3d.z + 3.2);
            winnerSpotLight.intensity = 19;
          }
        }
      }

      // Update live holographic Jumbotron canvas
      if (jumbotronCtrl && dynamicState) {
        jumbotronCtrl.update({
          matchLabel: dynamicState.matchLabel,
          fighterA: fA,
          fighterB: fB,
          roundNumber: dynamicState.roundNumber || 1,
          elapsedSec,
        });
      }

      // Gentle float on holographic Jumbotrons
      if (jumbotronGroup.children.length > 0) {
        jumbotronGroup.position.y = Math.sin(elapsedSec * 1.1) * 0.16;
      }

      // Gentle bobbing of distant floating crystal islands
      if (floatingIslandBaseMesh && floatingIslandCrystalMesh && islandSpecs.length > 0) {
        for (let i = 0; i < islandSpecs.length; i += 1) {
          const sp = islandSpecs[i];
          const bob = Math.sin(elapsedSec * 0.65 + sp.phase) * 0.85;
          islandDummy.position.set(sp.x, sp.y + bob, sp.z);
          islandDummy.rotation.set(0.1, i * 0.7 + elapsedSec * 0.04, 0.08);
          islandDummy.scale.set(sp.scale * 1.15, sp.scale * 0.72, sp.scale);
          islandDummy.updateMatrix();
          floatingIslandBaseMesh.setMatrixAt(i, islandDummy.matrix);

          islandDummy.position.set(sp.x, sp.y + bob + 1.8 * sp.scale, sp.z);
          islandDummy.rotation.set(0, elapsedSec * 0.25 + sp.phase, 0);
          islandDummy.scale.set(sp.scale * 0.75, sp.scale * 1.55, sp.scale * 0.75);
          islandDummy.updateMatrix();
          floatingIslandCrystalMesh.setMatrixAt(i, islandDummy.matrix);
        }
        floatingIslandBaseMesh.instanceMatrix.needsUpdate = true;
        floatingIslandCrystalMesh.instanceMatrix.needsUpdate = true;
      }

      // Flickering brazier point lights
      for (let i = 0; i < brazierLights.length; i += 1) {
        const b = brazierLights[i];
        b.light.intensity =
          b.baseIntensity *
          (0.84 + 0.16 * Math.sin(elapsedSec * 13.0 + b.phase) * Math.cos(elapsedSec * 7.3 + b.phase));
      }

      // Grass sway, animated water caustics, atmospheric mist drift & LED ribbon pulse
      if (waterCaustics) {
        waterCaustics.update(elapsedSec);
      }
      mistLayer.rotation.y = elapsedSec * 0.035;
      for (const t of grassTufts) {
        t.mesh.rotation.z = Math.sin(elapsedSec * 2.3 + t.phase) * 0.14;
      }
      for (let i = 0; i < neonStrips.length; i += 1) {
        neonStrips[i].material.opacity = 0.48 + Math.sin(elapsedSec * 2.5 + i) * 0.1;
      }

      // Dynamic Weather / Atmospheric Particles
      particles.visible = Boolean(weatherEnabled);
      if (particles.visible) {
        const posAttr = pGeo.attributes.position;
        for (let i = 0; i < pCount; i += 1) {
          const v = pVelocities[i];
          let x = posAttr.getX(i) + v.x * dtSec;
          let y = posAttr.getY(i) + v.y * dtSec;
          let z = posAttr.getZ(i) + v.z * dtSec;
          if (y > 9.4) y = 0.4;
          if (y < 0.2) y = 9.0;
          if (x > 13.5) x = -13.5;
          if (x < -13.5) x = 13.5;
          if (z > 9.2) z = -9.2;
          if (z < -9.2) z = 9.2;
          posAttr.setXYZ(i, x, y, z);
        }
        posAttr.needsUpdate = true;
      }
    },
    dispose() {
      floorTex?.dispose?.();
      floorBumpTex?.dispose?.();
      floorNormalTex?.dispose?.();
      floorRoughTex?.dispose?.();
      instancedGrass?.dispose?.();
      layeredStands?.dispose?.();
      waterCaustics?.dispose?.();
      perimeterProps?.dispose?.();
      mistGeo.dispose();
      mistMat.dispose();
      pGeo.dispose();
      pMat.dispose();
      koSparkGeo.dispose();
      koSparkMat.dispose();
      emberGeo.dispose();
      emberMat.dispose();
      recallVortexMat.dispose();
      jumbotronCtrl?.dispose?.();
      scene.remove(root);
    },
  };
}
