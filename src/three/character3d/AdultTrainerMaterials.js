import * as THREE from 'three';
import {
  EYE_COLORS,
  GARMENT_COLORS,
  HAIR_COLORS,
  SKIN_TONES,
} from '../../character/characterCatalog.js';

const SKIN_MAP = new Map(SKIN_TONES.map((s) => [s.id, s]));
const HAIR_COLOR_MAP = new Map(HAIR_COLORS.map((c) => [c.id, c]));
const EYE_COLOR_MAP = new Map(EYE_COLORS.map((c) => [c.id, c]));
const GARMENT_COLOR_MAP = new Map(GARMENT_COLORS.map((c) => [c.id, c]));

let cachedToonRamp = null;
let cachedSoftRamp = null;
let cachedOutlineMaterial = null;

/**
 * Resolves hex / shade color tokens for any validated trainer config.
 */
export function resolveTrainerPalettes(config = {}) {
  const skin = SKIN_MAP.get(config.skinTone) || SKIN_TONES[1];
  const hair = HAIR_COLOR_MAP.get(config.hairColor) || HAIR_COLORS[0];
  const eye = EYE_COLOR_MAP.get(config.eyeColor) || EYE_COLORS[2];
  const shirt = GARMENT_COLOR_MAP.get(config.shirtColor) || GARMENT_COLORS[0];
  const outerwear = GARMENT_COLOR_MAP.get(config.outerwearColor) || GARMENT_COLORS[2];
  const pants = GARMENT_COLOR_MAP.get(config.pantsColor) || GARMENT_COLORS[0];
  const shoes = GARMENT_COLOR_MAP.get(config.shoesColor) || GARMENT_COLORS[2];

  return {
    skin,
    hair,
    eye,
    shirt,
    outerwear,
    pants,
    shoes,
  };
}

/**
 * Generates a crisp 4-band anime cel-shading gradient ramp texture (NearestFilter).
 */
export function getAnimeToonGradientMap() {
  if (cachedToonRamp) return cachedToonRamp;
  const bands = new Uint8Array([
    118, 118, 118, 255,
    176, 176, 176, 255,
    226, 226, 226, 255,
    255, 255, 255, 255,
  ]);
  const tex = new THREE.DataTexture(bands, 4, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  cachedToonRamp = tex;
  return tex;
}

/**
 * Softer 3-band ramp for anime skin so face shading feels smooth rather than harsh.
 */
export function getSkinToonGradientMap() {
  if (cachedSoftRamp) return cachedSoftRamp;
  const bands = new Uint8Array([
    182, 182, 182, 255,
    228, 228, 228, 255,
    255, 255, 255, 255,
  ]);
  const tex = new THREE.DataTexture(bands, 3, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  cachedSoftRamp = tex;
  return tex;
}

export function createAnimeToonMaterial(
  colorHex,
  {
    skin = false,
    emissive = null,
    emissiveIntensity = 0,
    side = THREE.FrontSide,
    transparent = false,
    opacity = 1,
    map = null,
  } = {}
) {
  const mat = new THREE.MeshToonMaterial({
    color: new THREE.Color(colorHex || '#CBD5E1'),
    gradientMap: skin ? getSkinToonGradientMap() : getAnimeToonGradientMap(),
    side,
    transparent,
    opacity,
    map,
  });
  if (emissive) {
    mat.emissive = new THREE.Color(emissive);
    mat.emissiveIntensity = emissiveIntensity;
  }
  return mat;
}

export function createAccentMetalMaterial(colorHex, { emissive = null, emissiveIntensity = 0.25 } = {}) {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(colorHex || '#E2E8F0'),
    metalness: 0.65,
    roughness: 0.28,
    emissive: emissive ? new THREE.Color(emissive) : new THREE.Color('#000000'),
    emissiveIntensity: emissive ? emissiveIntensity : 0,
  });
}

function getSharedOutlineMaterial() {
  if (!cachedOutlineMaterial) {
    cachedOutlineMaterial = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#0A0F1E'),
      side: THREE.BackSide,
    });
  }
  return cachedOutlineMaterial;
}

/**
 * Adds a crisp inverted-hull anime silhouette outline child mesh.
 */
export function addAnimeOutline(mesh, scaleFactor = 1.032) {
  if (!mesh || !mesh.geometry) return mesh;
  const outline = new THREE.Mesh(mesh.geometry, getSharedOutlineMaterial());
  outline.scale.setScalar(scaleFactor);
  outline.name = `${mesh.name || 'part'}_outline`;
  outline.castShadow = false;
  outline.receiveShadow = false;
  mesh.add(outline);
  return mesh;
}

/**
 * Creates a stylized crisp anime eye CanvasTexture (256x256) with upper lash curve,
 * multi-tone gradient iris, pupil, and bright catchlights tailored to `eyeStyle`.
 */
export function createAnimeEyeTexture(eyeStyle = 'sharp', eyeHex = '#2563EB', side = 'left') {
  if (typeof document === 'undefined') return null;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, size, size);

  const flip = side === 'right' ? -1 : 1;
  const cx = size / 2;
  const cy = size * 0.56;

  // Determine eye aperture dimensions per style
  let rx = 74;
  let ry = 62;
  let lashTilt = -0.1;
  let irisR = 46;
  if (eyeStyle === 'round') {
    rx = 72;
    ry = 78;
    lashTilt = 0;
    irisR = 52;
  } else if (eyeStyle === 'calm') {
    rx = 76;
    ry = 48;
    lashTilt = -0.04;
    irisR = 42;
  } else if (eyeStyle === 'intense') {
    rx = 74;
    ry = 50;
    lashTilt = -0.18;
    irisR = 42;
  } else if (eyeStyle === 'sparkle') {
    rx = 74;
    ry = 76;
    lashTilt = 0.04;
    irisR = 52;
  }

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(flip, 1);

  // Sclera shape
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, lashTilt, 0, Math.PI * 2);
  ctx.fillStyle = '#F8FAFC';
  ctx.fill();

  // Soft upper eyelid shadow on sclera
  ctx.save();
  ctx.clip();
  ctx.fillStyle = 'rgba(100, 116, 139, 0.25)';
  ctx.fillRect(-rx - 10, -ry - 10, rx * 2 + 20, ry * 0.55);

  // Dual-tone iris gradient
  const baseColor = new THREE.Color(eyeHex || '#2563EB');
  const darkIris = baseColor.clone().multiplyScalar(0.45).getStyle();
  const brightIris = baseColor.clone().lerp(new THREE.Color('#FFFFFF'), 0.42).getStyle();

  const irisGrad = ctx.createLinearGradient(0, -irisR, 0, irisR);
  irisGrad.addColorStop(0, darkIris);
  irisGrad.addColorStop(0.5, baseColor.getStyle());
  irisGrad.addColorStop(1, brightIris);

  ctx.beginPath();
  ctx.ellipse(0, 2, irisR * 0.88, irisR * 1.04, 0, 0, Math.PI * 2);
  ctx.fillStyle = irisGrad;
  ctx.fill();

  // Outer iris rim ring
  ctx.lineWidth = 5;
  ctx.strokeStyle = darkIris;
  ctx.stroke();

  // Pupil
  ctx.beginPath();
  ctx.ellipse(0, 2, irisR * 0.38, irisR * 0.45, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#090D16';
  ctx.fill();

  // Primary anime specular catchlight
  ctx.beginPath();
  ctx.ellipse(-irisR * 0.34, -irisR * 0.34, irisR * 0.26, irisR * 0.22, -0.3, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();

  // Secondary bottom-right catchlight
  ctx.beginPath();
  ctx.arc(irisR * 0.3, irisR * 0.36, eyeStyle === 'sparkle' ? 11 : 7, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fill();

  if (eyeStyle === 'sparkle') {
    // Signature starlight sparkle diamond
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(0, -irisR * 0.72);
    ctx.lineTo(5, -irisR * 0.58);
    ctx.lineTo(14, -irisR * 0.54);
    ctx.lineTo(5, -irisR * 0.5);
    ctx.lineTo(0, -irisR * 0.36);
    ctx.lineTo(-5, -irisR * 0.5);
    ctx.lineTo(-14, -irisR * 0.54);
    ctx.lineTo(-5, -irisR * 0.58);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();

  // Crisp upper eyeliner stroke
  ctx.beginPath();
  ctx.ellipse(0, -4, rx + 5, ry, lashTilt, Math.PI * 1.06, Math.PI * 1.94);
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#0B1120';
  ctx.stroke();

  // Lower subtle lash accent
  ctx.beginPath();
  ctx.ellipse(0, 4, rx * 0.76, ry * 0.92, lashTilt, Math.PI * 0.16, Math.PI * 0.84);
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
  ctx.stroke();

  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates an expressive anime mouth CanvasTexture (128x64) for seamless placement on the face.
 */
export function createAnimeMouthTexture(expression = 'confident') {
  if (typeof document === 'undefined') return null;
  const w = 128;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, w, h);
  ctx.strokeStyle = '#2A1818';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 6;

  if (expression === 'cheerful') {
    ctx.beginPath();
    ctx.moveTo(28, 22);
    ctx.quadraticCurveTo(64, 24, 100, 22);
    ctx.quadraticCurveTo(92, 50, 64, 52);
    ctx.quadraticCurveTo(36, 50, 28, 22);
    ctx.closePath();
    ctx.fillStyle = '#C94A5A';
    ctx.fill();
    ctx.stroke();
    // Upper teeth highlight
    ctx.beginPath();
    ctx.moveTo(35, 25);
    ctx.lineTo(93, 25);
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();
  } else if (expression === 'confident') {
    ctx.beginPath();
    ctx.moveTo(32, 34);
    ctx.quadraticCurveTo(66, 40, 98, 25);
    ctx.stroke();
  } else if (expression === 'determined') {
    ctx.beginPath();
    ctx.moveTo(36, 36);
    ctx.quadraticCurveTo(64, 30, 92, 36);
    ctx.stroke();
  } else if (expression === 'cool') {
    ctx.beginPath();
    ctx.moveTo(38, 34);
    ctx.quadraticCurveTo(66, 34, 92, 31);
    ctx.stroke();
  } else {
    // neutral
    ctx.beginPath();
    ctx.moveTo(38, 32);
    ctx.quadraticCurveTo(64, 37, 90, 32);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
