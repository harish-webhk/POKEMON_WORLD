import * as THREE from 'three';

/**
 * Safely disposes all geometries, materials, and textures attached to an Object3D subtree.
 */
export function disposeThreeHierarchy(root) {
  if (!root) return;
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();

  root.traverse?.((obj) => {
    if (obj.geometry) geometries.add(obj.geometry);
    const matList = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
    for (const mat of matList) {
      materials.add(mat);
      for (const value of Object.values(mat)) {
        if (value && value.isTexture) textures.add(value);
      }
    }
  });

  for (const tex of textures) tex.dispose?.();
  for (const mat of materials) mat.dispose?.();
  for (const geo of geometries) geo.dispose?.();
}

/**
 * Creates a crisp repeating woven fabric roughness/bump CanvasTexture for layered RPG apparel.
 */
export function createFabricMicroTexture() {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 64, 64);

  for (let y = 0; y < 64; y += 4) {
    for (let x = 0; x < 64; x += 4) {
      const shade = ((x + y) / 4) % 2 === 0 ? '#929292' : '#6c6c6c';
      ctx.fillStyle = shade;
      ctx.fillRect(x, y, 2, 2);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Renders the circular/hexagonal futuristic Pokémon Legends platform emblem & circuit texture.
 */
export function createPlatformCircuitTexture() {
  if (typeof document === 'undefined') return null;
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const cx = size / 2;
  const cy = size / 2;

  // Metallic brushed slate base
  const rad = ctx.createRadialGradient(cx, cy, 20, cx, cy, 250);
  rad.addColorStop(0, '#162338');
  rad.addColorStop(0.55, '#0e1726');
  rad.addColorStop(1, '#080d18');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, size, size);

  // Subtle concentric rings
  ctx.strokeStyle = 'rgba(32, 230, 240, 0.35)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, 212, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(139, 92, 246, 0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 178, 0, Math.PI * 2);
  ctx.stroke();

  // Circuit traces around perimeter
  ctx.strokeStyle = 'rgba(32, 230, 240, 0.48)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2;
    const x1 = cx + Math.cos(a) * 145;
    const y1 = cy + Math.sin(a) * 145;
    const x2 = cx + Math.cos(a) * 198;
    const y2 = cy + Math.sin(a) * 198;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    ctx.fillStyle = i % 2 === 0 ? '#20E6F0' : '#A78BFA';
    ctx.beginPath();
    ctx.arc(x2, y2, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Stylized Legends Poké-Crest emblem in platform center
  ctx.save();
  ctx.globalAlpha = 0.32;
  ctx.strokeStyle = '#38BDF8';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(cx, cy, 92, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(cx - 90, cy);
  ctx.lineTo(cx - 26, cy);
  ctx.moveTo(cx + 26, cy);
  ctx.lineTo(cx + 90, cy);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, 26, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates an expressive anime face texture (eyes, highlights, brows, expression, facial marks)
 * mapped cleanly onto the 3D trainer head front face.
 */
export function createAnimeFaceTexture({
  skinHex = '#F5C9B0',
  skinShadow = '#D39C7E',
  eyeHex = '#2576E8',
  eyeGlow = '#60B5FF',
  eyeStyle = 'sharp',
  expression = 'confident',
  facialDetail = 'none',
  gender = 'male',
} = {}) {
  if (typeof document === 'undefined') return null;
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const isFemale = gender === 'female';

  // Base skin fill
  ctx.fillStyle = skinHex;
  ctx.fillRect(0, 0, w, h);

  // Warm chin/cheek shading gradient
  const cheekGrad = ctx.createRadialGradient(256, 260, 40, 256, 280, 220);
  cheekGrad.addColorStop(0, skinHex);
  cheekGrad.addColorStop(1, skinShadow);
  ctx.globalAlpha = 0.25;
  ctx.fillStyle = cheekGrad;
  ctx.fillRect(0, 0, w, h);
  ctx.globalAlpha = 1;

  // Soft anime cheek blush
  ctx.fillStyle = 'rgba(244, 114, 182, 0.2)';
  ctx.beginPath();
  ctx.ellipse(176, 304, 24, 11, 0, 0, Math.PI * 2);
  ctx.ellipse(336, 304, 24, 11, 0, 0, Math.PI * 2);
  ctx.fill();

  // Draw crisp anime eyes (left & right centered at x=196, 316, y=252)
  const eyeHeight = eyeStyle === 'round' || eyeStyle === 'sparkle' ? 30 : eyeStyle === 'calm' ? 23 : 26;
  const eyeWidth = eyeStyle === 'round' ? 24 : 22;

  for (const [idx, cx] of [194, 318].entries()) {
    const isLeft = idx === 0;
    // Sclera
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.ellipse(cx, 254, eyeWidth + 4, eyeHeight + 2, 0, 0, Math.PI * 2);
    ctx.fill();

    // Iris
    ctx.fillStyle = eyeHex;
    ctx.beginPath();
    ctx.ellipse(cx, 256, eyeWidth - 3, eyeHeight - 2, 0, 0, Math.PI * 2);
    ctx.fill();

    // Lower iris specular arc
    ctx.fillStyle = eyeGlow;
    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    ctx.ellipse(cx, 256 + eyeHeight * 0.36, eyeWidth * 0.56, eyeHeight * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Pupil
    ctx.fillStyle = '#090D16';
    ctx.beginPath();
    ctx.ellipse(cx, 255, eyeWidth * 0.42, eyeHeight * 0.46, 0, 0, Math.PI * 2);
    ctx.fill();

    // Dual anime highlights
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(cx - 7, 244, eyeStyle === 'sparkle' ? 7 : 5.5, 0, Math.PI * 2);
    ctx.arc(cx + 6, 265, 3, 0, Math.PI * 2);
    ctx.fill();

    // Upper lash contour
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = isFemale ? 8 : 6.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    const tilt = eyeStyle === 'intense' ? (isLeft ? 5 : -5) : 0;
    ctx.moveTo(cx - eyeWidth - 6, 240 - tilt);
    ctx.quadraticCurveTo(cx, 224, cx + eyeWidth + 6, 240 + tilt);
    ctx.stroke();

    // Eyebrows
    ctx.lineWidth = isFemale ? 5 : 6.5;
    ctx.beginPath();
    const browY = 204;
    if (expression === 'determined') {
      ctx.moveTo(cx - 26, browY + (isLeft ? -6 : 6));
      ctx.lineTo(cx + 26, browY + (isLeft ? 6 : -6));
    } else if (expression === 'cheerful') {
      ctx.moveTo(cx - 26, browY + 4);
      ctx.quadraticCurveTo(cx, browY - 12, cx + 26, browY + 4);
    } else {
      ctx.moveTo(cx - 26, browY);
      ctx.quadraticCurveTo(cx, browY - 6, cx + 26, browY);
    }
    ctx.stroke();
  }

  // Subtle nose shadow
  ctx.strokeStyle = skinShadow;
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(256, 286);
  ctx.lineTo(252, 304);
  ctx.lineTo(260, 307);
  ctx.stroke();

  // Mouth expression
  ctx.strokeStyle = '#7C3E35';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  if (expression === 'cheerful') {
    ctx.fillStyle = '#E11D48';
    ctx.moveTo(226, 336);
    ctx.quadraticCurveTo(256, 366, 286, 336);
    ctx.quadraticCurveTo(256, 344, 226, 336);
    ctx.fill();
    ctx.stroke();
  } else if (expression === 'determined') {
    ctx.moveTo(234, 344);
    ctx.quadraticCurveTo(256, 336, 278, 344);
    ctx.stroke();
  } else if (expression === 'neutral') {
    ctx.moveTo(238, 342);
    ctx.lineTo(274, 342);
    ctx.stroke();
  } else if (expression === 'cool') {
    ctx.moveTo(234, 344);
    ctx.quadraticCurveTo(260, 346, 280, 335);
    ctx.stroke();
  } else {
    // confident smirk
    ctx.moveTo(234, 340);
    ctx.quadraticCurveTo(258, 354, 282, 336);
    ctx.stroke();
  }

  // Optional facial details
  if (facialDetail === 'freckles') {
    ctx.fillStyle = skinShadow;
    for (const [fx, fy] of [
      [165, 300],
      [176, 307],
      [170, 314],
      [347, 300],
      [336, 307],
      [342, 314],
    ]) {
      ctx.beginPath();
      ctx.arc(fx, fy, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (facialDetail === 'cheek_bandaid') {
    ctx.save();
    ctx.translate(328, 305);
    ctx.rotate(-0.22);
    ctx.fillStyle = '#FDE68A';
    ctx.strokeStyle = '#92400E';
    ctx.lineWidth = 3;
    ctx.fillRect(-20, -9, 40, 18);
    ctx.strokeRect(-20, -9, 40, 18);
    ctx.restore();
  } else if (facialDetail === 'crimson_mark') {
    ctx.strokeStyle = '#EF4444';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(164, 294);
    ctx.lineTo(186, 306);
    ctx.lineTo(170, 314);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
