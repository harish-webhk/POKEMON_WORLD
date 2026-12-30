import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createFabricMicroTexture, createPlatformCircuitTexture } from './materialHelpers.js';

export const SHOWCASE_LIGHTING_PRESET = {
  key: { color: '#FFF4E6', intensity: 1.78, position: [-2.1, 3.8, 3.6] },
  fill: { color: '#9BBDF5', intensity: 0.88, position: [3.1, 2.2, 2.7] },
  rimCyan: { color: '#20E6F0', intensity: 1.05, position: [-2.0, 2.5, -2.9] },
  rimViolet: { color: '#8B5CF6', intensity: 0.88, position: [2.0, 2.3, -2.7] },
  hemisphere: { skyColor: '#D6E4FF', groundColor: '#161A2E', intensity: 0.56 },
};

/**
 * Generates physically based studio IBL reflections (`RoomEnvironment` + `PMREMGenerator`)
 * so jackets, footwear, metallic trim, hair highlights, and Pokémon textures respond naturally.
 */
export function attachShowcaseStudioEnvironment(renderer, scene, { intensity = 0.58 } = {}) {
  if (!renderer || !scene || typeof renderer.getContext !== 'function') return null;
  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const roomEnv = new RoomEnvironment();
    const envRT = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    if ('environmentIntensity' in scene) {
      scene.environmentIntensity = intensity;
    }
    roomEnv.dispose();
    pmrem.dispose();
    return envRT;
  } catch {
    return null;
  }
}

export function buildShowcaseLighting(scene, { highQualityShadows = true } = {}) {
  const rig = new THREE.Group();
  rig.name = 'showcase_lighting_rig';

  const hemi = new THREE.HemisphereLight(
    SHOWCASE_LIGHTING_PRESET.hemisphere.skyColor,
    SHOWCASE_LIGHTING_PRESET.hemisphere.groundColor,
    SHOWCASE_LIGHTING_PRESET.hemisphere.intensity
  );
  rig.add(hemi);

  const key = new THREE.DirectionalLight(
    SHOWCASE_LIGHTING_PRESET.key.color,
    SHOWCASE_LIGHTING_PRESET.key.intensity
  );
  key.position.set(...SHOWCASE_LIGHTING_PRESET.key.position);
  key.castShadow = true;
  key.shadow.mapSize.set(
    highQualityShadows ? 1024 : 512,
    highQualityShadows ? 1024 : 512
  );
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 14;
  key.shadow.camera.left = -2.4;
  key.shadow.camera.right = 2.4;
  key.shadow.camera.top = 2.8;
  key.shadow.camera.bottom = -0.5;
  key.shadow.bias = -0.00035;
  key.shadow.normalBias = 0.015;
  key.target.position.set(0, 0.85, 0);
  rig.add(key);
  rig.add(key.target);

  const fill = new THREE.DirectionalLight(
    SHOWCASE_LIGHTING_PRESET.fill.color,
    SHOWCASE_LIGHTING_PRESET.fill.intensity
  );
  fill.position.set(...SHOWCASE_LIGHTING_PRESET.fill.position);
  rig.add(fill);

  const rimCyan = new THREE.DirectionalLight(
    SHOWCASE_LIGHTING_PRESET.rimCyan.color,
    SHOWCASE_LIGHTING_PRESET.rimCyan.intensity
  );
  rimCyan.position.set(...SHOWCASE_LIGHTING_PRESET.rimCyan.position);
  rig.add(rimCyan);

  const rimViolet = new THREE.DirectionalLight(
    SHOWCASE_LIGHTING_PRESET.rimViolet.color,
    SHOWCASE_LIGHTING_PRESET.rimViolet.intensity
  );
  rimViolet.position.set(...SHOWCASE_LIGHTING_PRESET.rimViolet.position);
  rig.add(rimViolet);

  scene.add(rig);
  return rig;
}

function createSkyDome() {
  const domeGeo = new THREE.SphereGeometry(18, 32, 20);
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTopColor: { value: new THREE.Color('#070B16') },
      uMidColor: { value: new THREE.Color('#111B33') },
      uHorizonColor: { value: new THREE.Color('#1B294A') },
      uGlowColor: { value: new THREE.Color('#20E6F0') },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      varying vec3 vWorldPos;
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uGlowColor;
      void main() {
        float h = clamp((vWorldPos.y + 1.5) / 14.0, 0.0, 1.0);
        vec3 base = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.42, h));
        base = mix(base, uTopColor, smoothstep(0.35, 0.95, h));
        float horizonBand = exp(-pow((vWorldPos.y - 0.5) * 0.55, 2.0)) * 0.14;
        vec3 col = base + uGlowColor * horizonBand;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const dome = new THREE.Mesh(domeGeo, domeMat);
  dome.name = 'arena_sky_dome';
  return dome;
}

function createContactShadowDisc(x, z, radius = 0.44) {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uColor: { value: new THREE.Color('#02050B') },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform vec3 uColor;
      void main() {
        float d = distance(vUv, vec2(0.5)) * 2.0;
        float alpha = smoothstep(1.0, 0.05, d) * 0.55;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
  const disc = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2), mat);
  disc.rotation.x = -Math.PI / 2;
  disc.position.set(x, 0.004, z);
  return disc;
}

function buildArenaArchitecture(group) {
  const archGroup = new THREE.Group();
  archGroup.name = 'arena_colosseum_backdrop';

  const stoneMetalMat = new THREE.MeshStandardMaterial({
    color: '#11192B',
    metalness: 0.55,
    roughness: 0.48,
  });
  const trimCyanMat = new THREE.MeshStandardMaterial({
    color: '#20E6F0',
    emissive: '#14B8C4',
    emissiveIntensity: 0.35,
    roughness: 0.32,
    metalness: 0.5,
  });
  const trimVioletMat = new THREE.MeshStandardMaterial({
    color: '#8B5CF6',
    emissive: '#6D28D9',
    emissiveIntensity: 0.28,
    roughness: 0.35,
    metalness: 0.5,
  });

  // Distant dark arena stone-metal apron fading naturally into fog
  const outerFloor = new THREE.Mesh(
    new THREE.RingGeometry(1.75, 13.0, 64),
    new THREE.MeshStandardMaterial({
      color: '#080D18',
      metalness: 0.42,
      roughness: 0.68,
    })
  );
  outerFloor.rotation.x = -Math.PI / 2;
  outerFloor.position.y = -0.14;
  outerFloor.receiveShadow = true;
  archGroup.add(outerFloor);

  const horizonRing = new THREE.Mesh(
    new THREE.TorusGeometry(6.9, 0.032, 12, 96),
    trimCyanMat
  );
  horizonRing.rotation.x = Math.PI / 2;
  horizonRing.position.y = -0.11;
  archGroup.add(horizonRing);

  const parapet = new THREE.Mesh(
    new THREE.CylinderGeometry(7.3, 7.6, 0.65, 48, 1, true),
    stoneMetalMat
  );
  parapet.position.y = 0.16;
  archGroup.add(parapet);

  // Architectural stadium pillars placed asymmetrically wider outside central framing
  const pillarCount = 12;
  const radius = 7.1;
  for (let i = 0; i < pillarCount; i += 1) {
    const angle = (i / pillarCount) * Math.PI * 2 + 0.26;
    if (Math.cos(angle) > 0.2 && Math.abs(Math.sin(angle)) < 0.95) continue;

    const px = Math.sin(angle) * radius;
    const pz = Math.cos(angle) * radius;

    const pillar = new THREE.Group();
    pillar.position.set(px, -0.14, pz);
    pillar.lookAt(0, -0.14, 0);

    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.54, 4.6, 0.48), stoneMetalMat);
    shaft.position.y = 2.3;
    pillar.add(shaft);

    const capital = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.24, 0.62), stoneMetalMat);
    capital.position.y = 4.62;
    pillar.add(capital);

    const lightStrip = new THREE.Mesh(
      new THREE.BoxGeometry(0.035, 2.8, 0.03),
      i % 2 === 0 ? trimCyanMat : trimVioletMat
    );
    lightStrip.position.set(0, 2.0, 0.24);
    pillar.add(lightStrip);

    archGroup.add(pillar);
  }

  // Upper colosseum ring arch beam connecting back pillars
  const upperBeam = new THREE.Mesh(
    new THREE.TorusGeometry(6.9, 0.14, 10, 84, Math.PI * 1.38),
    stoneMetalMat
  );
  upperBeam.rotation.x = Math.PI / 2;
  upperBeam.rotation.z = Math.PI * 0.81;
  upperBeam.position.y = 4.25;
  archGroup.add(upperBeam);

  group.add(archGroup);
}

export function buildShowcaseEnvironment(scene, { particleCount = 24 } = {}) {
  const envGroup = new THREE.Group();
  envGroup.name = 'showcase_environment';

  envGroup.add(createSkyDome());
  buildArenaArchitecture(envGroup);

  const deckTex = createPlatformCircuitTexture();
  const brushedMap = createFabricMicroTexture('#141E30', '#1D2940');

  // Primary precision-machined circular showcase dais
  const topDiscGeo = new THREE.CylinderGeometry(1.52, 1.56, 0.08, 64);
  const topDiscMat = new THREE.MeshStandardMaterial({
    color: '#192438',
    map: deckTex,
    roughnessMap: brushedMap,
    bumpMap: brushedMap,
    bumpScale: 0.004,
    metalness: 0.68,
    roughness: 0.34,
  });
  const topDisc = new THREE.Mesh(topDiscGeo, topDiscMat);
  topDisc.position.y = -0.04;
  topDisc.receiveShadow = true;
  envGroup.add(topDisc);

  // Chamfered brushed steel inner bezel
  const innerBezel = new THREE.Mesh(
    new THREE.TorusGeometry(1.48, 0.022, 16, 84),
    new THREE.MeshStandardMaterial({
      color: '#475569',
      metalness: 0.86,
      roughness: 0.26,
    })
  );
  innerBezel.rotation.x = Math.PI / 2;
  innerBezel.position.y = 0.002;
  envGroup.add(innerBezel);

  // Subtle recessed cyan optical groove
  const cyanChannelMat = new THREE.MeshStandardMaterial({
    color: '#20E6F0',
    emissive: '#20E6F0',
    emissiveIntensity: 0.78,
    roughness: 0.22,
    metalness: 0.35,
  });
  const cyanChannel = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.011, 12, 84), cyanChannelMat);
  cyanChannel.rotation.x = Math.PI / 2;
  cyanChannel.position.y = -0.006;
  envGroup.add(cyanChannel);

  // Stepped heavy metallic podium plinth underneath
  const midPlinth = new THREE.Mesh(
    new THREE.CylinderGeometry(1.66, 1.76, 0.09, 64),
    new THREE.MeshStandardMaterial({
      color: '#0D1526',
      metalness: 0.72,
      roughness: 0.4,
    })
  );
  midPlinth.position.y = -0.105;
  midPlinth.receiveShadow = true;
  envGroup.add(midPlinth);

  const violetAccentMat = new THREE.MeshStandardMaterial({
    color: '#8B5CF6',
    emissive: '#7C3AED',
    emissiveIntensity: 0.65,
    roughness: 0.28,
  });
  const violetChannel = new THREE.Mesh(
    new THREE.TorusGeometry(1.74, 0.012, 10, 84),
    violetAccentMat
  );
  violetChannel.rotation.x = Math.PI / 2;
  violetChannel.position.y = -0.135;
  envGroup.add(violetChannel);

  // Ground contact shadow discs aligned beneath left Trainer and right Partner Pokémon
  envGroup.add(createContactShadowDisc(-0.44, 0.06, 0.42));
  envGroup.add(createContactShadowDisc(0.5, 0.14, 0.46));

  // Subtle restrained arena dust motes (not a starfield)
  let particles = null;
  let particleBaseY = null;
  const safeCount = Math.min(28, Math.max(0, Number(particleCount) || 0));
  if (safeCount > 0) {
    const positions = new Float32Array(safeCount * 3);
    const colors = new Float32Array(safeCount * 3);
    particleBaseY = new Float32Array(safeCount);
    const c1 = new THREE.Color('#38BDF8');
    const c2 = new THREE.Color('#FDE68A');

    for (let i = 0; i < safeCount; i += 1) {
      const theta = (i / safeCount) * Math.PI * 2 + i * 0.47;
      const radius = 1.65 + (i % 5) * 0.68;
      positions[i * 3] = Math.cos(theta) * radius;
      const y = 0.25 + ((i * 0.29) % 2.1);
      positions[i * 3 + 1] = y;
      particleBaseY[i] = y;
      positions[i * 3 + 2] = -Math.abs(Math.sin(theta) * radius) - 0.6;

      const mix = i % 3 === 0 ? c2 : c1;
      colors[i * 3] = mix.r;
      colors[i * 3 + 1] = mix.g;
      colors[i * 3 + 2] = mix.b;
    }

    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    pGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const pMat = new THREE.PointsMaterial({
      size: 0.022,
      vertexColors: true,
      transparent: true,
      opacity: 0.35,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    particles = new THREE.Points(pGeo, pMat);
    particles.name = 'arena_atmosphere_motes';
    envGroup.add(particles);
  }

  scene.add(envGroup);

  return {
    group: envGroup,
    update(time, _dt, reducedMotion = false) {
      if (reducedMotion) return;
      cyanChannelMat.emissiveIntensity = 0.72 + Math.sin(time * 1.4) * 0.1;
      violetAccentMat.emissiveIntensity = 0.6 + Math.cos(time * 1.2) * 0.08;
      if (particles && particleBaseY) {
        const posAttr = particles.geometry.getAttribute('position');
        for (let i = 0; i < posAttr.count; i += 1) {
          posAttr.setY(i, particleBaseY[i] + Math.sin(time * 0.8 + i * 0.55) * 0.055);
        }
        posAttr.needsUpdate = true;
      }
    },
  };
}

export function applyResponsiveShowcaseCamera(camera, width, height) {
  const aspect = Math.max(0.5, width / Math.max(1, height));
  const isMobile = width < 560;
  const isTablet = width >= 560 && width < 900;

  camera.aspect = aspect;
  if (isMobile) {
    camera.fov = 38;
    camera.position.set(0.04, 1.15, 4.45);
    camera.lookAt(0.04, 0.88, 0);
  } else if (isTablet) {
    camera.fov = 35;
    camera.position.set(0.04, 1.12, 3.9);
    camera.lookAt(0.04, 0.88, 0);
  } else {
    camera.fov = 32;
    camera.position.set(0.04, 1.12, 3.35);
    camera.lookAt(0.04, 0.88, 0);
  }
  camera.updateProjectionMatrix();
}
