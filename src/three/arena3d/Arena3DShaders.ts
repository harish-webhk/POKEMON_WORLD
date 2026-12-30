/**
 * Pokémon Arena 3D — Custom WebGL GLSL Shader Materials
 * All shaders are strictly WebGL1/WebGL2 safe with clean noise math, zero precision
 * warnings, and high visual contrast for the Twilight Ancient Colosseum stadium.
 */
import * as THREE from 'three';

const SHARED_NOISE_GLSL = /* glsl */ `
  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 4; i++) {
      v += a * vnoise(p);
      p = rot * p * 2.02 + vec2(17.3, 9.2);
      a *= 0.5;
    }
    return v;
  }
`;

/**
 * 1. Twilight Celestial Skybox Dome Shader
 * Deep indigo zenith -> royal violet -> warm sunset amber horizon, scrolling green/violet
 * Aurora Borealis ribbons, twinkling stars, periodic shooting stars, and backlit distant
 * mountain range silhouettes encircling the arena horizon.
 */
export function createTwilightSkyboxMaterial(envKey = 'grass'): THREE.ShaderMaterial {
  const isVolcano = envKey === 'volcano';
  const isIce = envKey === 'ice';
  const isRuins = envKey === 'ruins';

  const zenith = isVolcano
    ? new THREE.Color('#130714')
    : isIce
      ? new THREE.Color('#07142b')
      : new THREE.Color('#0c1130');
  const midSky = isVolcano
    ? new THREE.Color('#471936')
    : isIce
      ? new THREE.Color('#1a335c')
      : isRuins
        ? new THREE.Color('#301d52')
        : new THREE.Color('#2f2259');
  const horizon = isVolcano
    ? new THREE.Color('#f97316')
    : isIce
      ? new THREE.Color('#67e8f9')
      : new THREE.Color('#f49b6a');
  const auroraA = isVolcano
    ? new THREE.Color('#fb923c')
    : new THREE.Color('#2de2b8');
  const auroraB = isIce
    ? new THREE.Color('#60a5fa')
    : new THREE.Color('#a855f7');

  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      uZenith: { value: zenith },
      uMidSky: { value: midSky },
      uHorizon: { value: horizon },
      uAuroraA: { value: auroraA },
      uAuroraB: { value: auroraB },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uZenith;
      uniform vec3 uMidSky;
      uniform vec3 uHorizon;
      uniform vec3 uAuroraA;
      uniform vec3 uAuroraB;
      varying vec3 vWorldDir;
      ${SHARED_NOISE_GLSL}

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, -0.2, 1.0);
        float angle = atan(dir.z, dir.x); // -PI..PI

        // Twilight vertical sky gradient (sunset amber horizon -> violet -> indigo zenith)
        float hPos = clamp(h, 0.0, 1.0);
        vec3 sky = mix(uHorizon, uMidSky, smoothstep(0.0, 0.34, hPos));
        sky = mix(sky, uZenith, smoothstep(0.28, 0.85, hPos));

        // Warm sunset directional glow behind the distant mountains
        float sunGlow = pow(max(0.0, dot(dir, normalize(vec3(0.08, 0.14, -0.98)))), 5.0);
        sky += vec3(1.0, 0.62, 0.34) * sunGlow * 0.45;

        // Soft twilight clouds illuminated by sunset rim
        if (hPos > 0.04) {
          vec2 cloudUv = vec2(angle * 2.2 + uTime * 0.012, hPos * 5.2);
          float clouds = fbm(cloudUv * 1.45);
          float cloudMask = smoothstep(0.46, 0.78, clouds) * smoothstep(0.04, 0.22, hPos) * (1.0 - smoothstep(0.45, 0.78, hPos));
          vec3 cloudCol = mix(vec3(0.46, 0.32, 0.58), vec3(0.98, 0.68, 0.52), sunGlow * 1.4 + 0.25);
          sky = mix(sky, cloudCol, cloudMask * 0.55);
        }

        // Scrolling Aurora Borealis ribbons (emerald-cyan + violet curtains)
        float auroraBand = smoothstep(0.18, 0.42, hPos) * (1.0 - smoothstep(0.55, 0.88, hPos));
        if (auroraBand > 0.001) {
          float wave1 = sin(angle * 3.5 + uTime * 0.28 + fbm(vec2(angle * 2.0, uTime * 0.08)) * 3.2);
          float curtain1 = smoothstep(0.25, 0.92, wave1 * 0.5 + 0.5) * fbm(vec2(angle * 5.0 - uTime * 0.14, hPos * 6.0));
          float curtain2 = smoothstep(0.32, 0.95, sin(angle * 5.2 - uTime * 0.22) * 0.5 + 0.5) * fbm(vec2(angle * 4.0 + uTime * 0.11, hPos * 8.0));
          sky += uAuroraA * curtain1 * auroraBand * 0.78;
          sky += uAuroraB * curtain2 * auroraBand * 0.62;
        }

        // Starfield in upper twilight sky
        if (hPos > 0.16) {
          vec2 starGrid = floor(vec2((angle + 3.14159) * 34.0, hPos * 52.0));
          float rnd = hash21(starGrid);
          if (rnd > 0.968) {
            vec2 cellUv = fract(vec2((angle + 3.14159) * 34.0, hPos * 52.0)) - 0.5;
            float dist = length(cellUv);
            float twinkle = 0.55 + 0.45 * sin(uTime * (2.5 + rnd * 5.0) + rnd * 40.0);
            float star = smoothstep(0.22, 0.02, dist) * twinkle * smoothstep(0.16, 0.42, hPos);
            sky += vec3(0.92, 0.96, 1.0) * star * 0.9;
          }
        }

        // Periodic Shooting Star streaking across upper sky
        float cycle = fract(uTime * 0.14);
        float streakWindow = smoothstep(0.0, 0.08, cycle) * (1.0 - smoothstep(0.22, 0.34, cycle));
        if (streakWindow > 0.001 && hPos > 0.22) {
          vec2 meteorPos = vec2(-1.45 + cycle * 1.9, 0.56 - cycle * 0.42);
          vec2 p = vec2(angle, hPos) - meteorPos;
          vec2 dirM = normalize(vec2(1.0, -0.22));
          float along = dot(p, dirM);
          float perp = abs(dot(p, vec2(-dirM.y, dirM.x)));
          float tail = smoothstep(-0.24, 0.0, along) * smoothstep(0.02, -0.01, along);
          float core = exp(-perp * 150.0) * tail * streakWindow;
          sky += vec3(0.88, 0.97, 1.0) * core * 1.9;
        }

        // Distant jagged ancient mountain range silhouette along horizon rim
        float mRidge =
          0.085 +
          0.068 * fbm(vec2(angle * 3.8 + 1.4, 2.0)) +
          0.036 * abs(sin(angle * 7.0 + 0.7)) * fbm(vec2(angle * 8.5, 4.0));
        float mountainMask = smoothstep(mRidge + 0.006, mRidge - 0.004, h);
        vec3 mountainCol = mix(vec3(0.07, 0.08, 0.16), vec3(0.20, 0.16, 0.28), smoothstep(0.0, mRidge, h));
        // Subtle sunset backlight rim on mountain crests
        float crestRim = smoothstep(0.016, 0.0, abs(h - mRidge)) * (0.4 + sunGlow);
        mountainCol += uHorizon * crestRim * 0.45;
        sky = mix(sky, mountainCol, mountainMask);

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });
}

/**
 * 2. Roaring Cheering Colosseum Audience Shader
 * Renders dense multi-row stadium spectators with animated wave cheer bobbing,
 * colorful trainer silhouettes, torch warmth, and flickering camera flashlights.
 */
export function createAudienceCrowdMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    transparent: false,
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      ${SHARED_NOISE_GLSL}

      void main() {
        // 72 columns around the bowl x 9 terraced spectator rows
        vec2 grid = vec2(vUv.x * 96.0, vUv.y * 10.0);
        vec2 cellId = floor(grid);
        vec2 cellUv = fract(grid);

        float personSeed = hash21(cellId);
        // Cheering bob wave sweeping around stands
        float wave = sin(uTime * 4.2 + cellId.x * 0.28 + personSeed * 6.2831) * 0.09;
        vec2 p = cellUv - vec2(0.5, 0.44 + wave);

        // Head & shoulders silhouette
        float head = smoothstep(0.22, 0.14, length((p - vec2(0.0, 0.24)) * vec2(1.15, 1.3)));
        float torso = smoothstep(0.36, 0.24, length((p + vec2(0.0, 0.14)) * vec2(0.95, 1.25)));
        float personMask = clamp(head + torso, 0.0, 1.0) * step(0.14, personSeed);

        // Varied trainer jacket palette (warm amber, cyan, crimson, cobalt, slate)
        vec3 jersey = mix(
          vec3(0.24, 0.34, 0.52),
          vec3(0.76, 0.46, 0.24),
          step(0.45, personSeed)
        );
        jersey = mix(jersey, vec3(0.18, 0.62, 0.72), step(0.76, personSeed));
        jersey = mix(jersey, vec3(0.72, 0.22, 0.36), step(0.90, personSeed));
        vec3 headCol = mix(vec3(0.42, 0.31, 0.26), vec3(0.16, 0.14, 0.20), step(0.5, fract(personSeed * 13.7)));
        vec3 spectatorCol = mix(jersey, headCol, head);

        // Stepped ancient stone tier backdrop
        float tierShadow = 0.62 + 0.38 * smoothstep(0.0, 0.4, cellUv.y);
        vec3 stoneBench = vec3(0.14, 0.13, 0.16) * tierShadow;
        vec3 col = mix(stoneBench, spectatorCol * (0.68 + 0.32 * vUv.y), personMask);

        // Flickering stadium camera flashlights (~0.5% chance per spectator per tick)
        float flashTick = floor(uTime * 7.5 + personSeed * 19.0);
        float flashRnd = hash21(cellId + vec2(flashTick * 3.1, flashTick * 1.7));
        float flashBurst = step(0.9945, flashRnd) * smoothstep(0.34, 0.02, length(cellUv - 0.5));
        col += vec3(1.0, 0.97, 0.88) * flashBurst * 2.4;

        // Warm torch glow near lower stands
        col += vec3(0.24, 0.12, 0.05) * (1.0 - vUv.y) * 0.35;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/**
 * 3. Volumetric Floodlight Cone Shader
 * Additive, depthWrite-disabled cone fading smoothly down distance and along Fresnel edges.
 */
export function createVolumetricBeamMaterial(colorHex = '#d8f4ff'): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: 0.075 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;

      void main() {
        vec3 viewDir = normalize(vViewPos);
        float fresnel = pow(abs(dot(normalize(vNormalView), viewDir)), 1.5);
        // Strong near top emitter (vUv.y = 1), softly fading to arena floor (vUv.y = 0)
        float verticalFade = smoothstep(0.0, 0.32, vUv.y) * smoothstep(1.0, 0.72, vUv.y);
        float shimmer = 0.88 + 0.12 * sin(uTime * 1.8 + vUv.x * 6.2831);
        float alpha = fresnel * verticalFade * uOpacity * shimmer;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
}

/**
 * 4. Interactive Polar-Coordinate Runic Target Ring Shader
 * Renders beneath both active Pokémon: concentric spinning arcane circles,
 * procedural runic glyphs rotating at `time * 0.4`, pulsing `sin(time * 2.5)`.
 * Cyan (`#00f0ff`) for Player, Crimson/Violet (`#ff0077`) for Opponent.
 */
export function createRunicRingMaterial(
  colorHex = '#00f0ff',
  secondaryHex = '#a5f3fc'
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(colorHex) },
      uSecondary: { value: new THREE.Color(secondaryHex) },
      uIntensity: { value: 0.68 },
      uCrackAmount: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      uniform vec3 uSecondary;
      uniform float uIntensity;
      uniform float uCrackAmount;
      varying vec2 vUv;
      ${SHARED_NOISE_GLSL}

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0) discard;

        float theta = atan(p.y, p.x); // -PI..PI
        float pulse = 0.78 + 0.22 * sin(uTime * 2.5);

        // Radial fracture crack lines when defeated Pokémon's ring cracks crimson
        float crackNoise = abs(sin(theta * 9.0 + fbm(vec2(theta * 4.0, r * 6.0)) * 5.0));
        float crackGaps = uCrackAmount * smoothstep(0.18, 0.02, crackNoise);
        float crackSpark = uCrackAmount * smoothstep(0.08, 0.0, abs(crackNoise - 0.14)) * smoothstep(0.96, 0.12, r);

        // Outer crisp ring & inner double concentric circles
        float outerRing = smoothstep(0.032, 0.008, abs(r - 0.92));
        float midRing = smoothstep(0.022, 0.006, abs(r - 0.74));
        float innerRing = smoothstep(0.024, 0.006, abs(r - 0.56));
        float coreGlow = smoothstep(0.54, 0.0, r) * 0.07;

        // Spinning ancient runic glyphs band (r between 0.76 and 0.90)
        float rotA = theta + uTime * 0.4;
        float glyphSeg = floor((rotA + 3.14159) / (6.28318 / 20.0));
        float glyphLocal = fract((rotA + 3.14159) / (6.28318 / 20.0));
        float bandMask = smoothstep(0.75, 0.78, r) * smoothstep(0.90, 0.87, r);
        float glyphStroke =
          step(0.18, glyphLocal) * step(glyphLocal, 0.82) *
          (smoothstep(0.08, 0.02, abs(glyphLocal - 0.5)) +
           smoothstep(0.06, 0.015, abs(r - (0.80 + 0.045 * sin(glyphSeg * 2.7)))) +
           smoothstep(0.07, 0.02, abs(glyphLocal - 0.28 - 0.35 * fract(glyphSeg * 0.37))));
        float runes = clamp(glyphStroke, 0.0, 1.0) * bandMask * 0.72;

        // Counter-rotating cardinal chevron ticks (r between 0.58 and 0.72)
        float rotB = theta - uTime * 0.65;
        float tickWave = smoothstep(0.78, 0.96, cos(rotB * 8.0));
        float ticks = tickWave * smoothstep(0.58, 0.61, r) * smoothstep(0.72, 0.69, r) * 0.56;

        // Subtle radial aura falloff (clamped so floor shadows & Pokémon feet stay sharp)
        float softHalo = exp(-abs(r - 0.82) * 11.0) * 0.16 + exp(-abs(r - 0.56) * 12.0) * 0.11;

        float total = (outerRing * 0.92 + midRing * 0.62 + innerRing * 0.68 + runes + ticks + softHalo + coreGlow) * pulse * uIntensity;
        total = max(0.0, total * (1.0 - crackGaps * 0.85)) + crackSpark * 0.95;
        vec3 col = mix(uColor, uSecondary, clamp(outerRing * 0.6 + runes * 0.45 + crackSpark * 0.7, 0.0, 1.0));

        float alpha = clamp(total, 0.0, 0.82);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col * (0.82 + outerRing * 0.16 + crackSpark * 0.28), alpha);
      }
    `,
  });
}

/**
 * 5. Aeroblast / Air Slash Swirling Conical Wind Vortex Shader
 * Turquoise, cyan, and ice-blue scrolling simplex velocity streaks (`uv.x * 4.0 - time * 6.0`).
 */
export function createWindVortexMaterial(
  primaryHex = '#00f0ff',
  secondaryHex = '#2dd4bf',
  coreHex = '#e0faff'
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uPrimary: { value: new THREE.Color(primaryHex) },
      uSecondary: { value: new THREE.Color(secondaryHex) },
      uCore: { value: new THREE.Color(coreHex) },
      uOpacity: { value: 0.78 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 pos = position;
        // Subtle helical air-pressure ripple along vortex cone
        float ripple = sin(uv.y * 14.0 - uTime * 16.0 + uv.x * 6.2831) * 0.06 * (1.0 - uv.y * 0.4);
        pos += normal * ripple;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uPrimary;
      uniform vec3 uSecondary;
      uniform vec3 uCore;
      uniform float uOpacity;
      varying vec2 vUv;
      ${SHARED_NOISE_GLSL}

      void main() {
        // Helical scrolling velocity streaks
        vec2 swirlUv = vec2(vUv.x * 4.0 + vUv.y * 2.5 - uTime * 6.0, vUv.y * 3.0 - uTime * 4.5);
        float n1 = fbm(swirlUv);
        float n2 = fbm(swirlUv * 2.1 + vec2(3.4, -uTime * 3.2));
        float streaks = smoothstep(0.28, 0.82, n1 * 0.65 + n2 * 0.5);

        // Bright spiral wind ribbons
        float ribbon = smoothstep(0.35, 0.92, sin((vUv.x * 4.0 + vUv.y * 5.0) * 6.2831 - uTime * 14.0) * 0.5 + 0.5);
        float edgeFade = smoothstep(0.0, 0.16, vUv.y) * smoothstep(1.0, 0.82, vUv.y);

        vec3 col = mix(uSecondary, uPrimary, streaks);
        col = mix(col, uCore, clamp(ribbon * streaks * 1.1, 0.0, 1.0));

        float alpha = clamp((streaks * 0.72 + ribbon * 0.52) * edgeFade * uOpacity, 0.0, 1.0);
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(col * 1.12, alpha);
      }
    `,
  });
}

/**
 * 6. Psystrike / Psychic Torrent Crackling Plasma & Lightning Shader
 * Deep magenta, violet, and electric purple crackling plasma arcs (`sin(uv.y * 12.0 + time * 18.0) * noise`).
 */
export function createPsychicPlasmaMaterial(
  primaryHex = '#d946ef',
  secondaryHex = '#7c3aed',
  coreHex = '#fdf4ff'
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uPrimary: { value: new THREE.Color(primaryHex) },
      uSecondary: { value: new THREE.Color(secondaryHex) },
      uCore: { value: new THREE.Color(coreHex) },
      uOpacity: { value: 0.82 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 pos = position;
        float jitter = sin(uv.y * 18.0 + uTime * 24.0) * cos(uv.x * 10.0 - uTime * 14.0) * 0.055;
        pos += normal * jitter;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uPrimary;
      uniform vec3 uSecondary;
      uniform vec3 uCore;
      uniform float uOpacity;
      varying vec2 vUv;
      ${SHARED_NOISE_GLSL}

      void main() {
        float n = fbm(vec2(vUv.x * 6.0 + uTime * 5.0, vUv.y * 5.0 - uTime * 8.0));
        float arcWave = sin(vUv.y * 12.0 + uTime * 18.0 + n * 8.5);
        float lightning = pow(1.0 - abs(arcWave), 4.0);
        float plasma = smoothstep(0.24, 0.85, n);
        float edgeFade = smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.84, vUv.y);

        vec3 col = mix(uSecondary, uPrimary, plasma);
        col = mix(col, uCore, clamp(lightning * 1.25, 0.0, 1.0));

        float alpha = clamp((plasma * 0.65 + lightning * 0.9) * edgeFade * uOpacity, 0.0, 1.0);
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(col * 1.15, alpha);
      }
    `,
  });
}

/**
 * 7. Flickering Colosseum Brazier Flame Shader
 */
export function createBrazierFlameMaterial(colorHex = '#fb923c', tipHex = '#fef08a'): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uBaseColor: { value: new THREE.Color(colorHex) },
      uTipColor: { value: new THREE.Color(tipHex) },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 pos = position;
        float sway = sin(uTime * 9.0 + position.y * 5.0) * 0.08 * uv.y;
        pos.x += sway;
        pos.z += cos(uTime * 7.5 + position.y * 4.0) * 0.06 * uv.y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uBaseColor;
      uniform vec3 uTipColor;
      varying vec2 vUv;
      ${SHARED_NOISE_GLSL}

      void main() {
        float n = fbm(vec2(vUv.x * 4.0, vUv.y * 3.5 - uTime * 5.0));
        float shape = (1.0 - vUv.y) * smoothstep(0.0, 0.25, vUv.y) * smoothstep(0.15, 0.65, n + (1.0 - vUv.y) * 0.45);
        vec3 col = mix(uBaseColor, uTipColor, smoothstep(0.1, 0.75, 1.0 - vUv.y));
        float alpha = clamp(shape * 1.15, 0.0, 0.88);
        if (alpha < 0.03) discard;
        gl_FragColor = vec4(col * 1.12, alpha);
      }
    `,
  });
}

/**
 * 8. Rising Crimson-Gold KO Recall Vortex Cylinder Shader
 * Open-ended swirling vertical energy column with scrolling spiral alpha streaks
 * dissolving a fainted Pokémon cleanly upward into Poké Ball light.
 */
export function createRecallVortexMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uCrimson: { value: new THREE.Color('#ff2255') },
      uGold: { value: new THREE.Color('#fde047') },
      uCore: { value: new THREE.Color('#fff7ed') },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uProgress;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 pos = position;
        // Gently pinch inward as the recall vortex pulls the fainted Pokémon upward
        float pinch = mix(1.05, 0.32, clamp(uProgress * 0.85, 0.0, 1.0));
        float wave = 1.0 + sin(uv.y * 12.0 - uTime * 14.0) * 0.08;
        pos.x *= pinch * wave;
        pos.z *= pinch * wave;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uProgress;
      uniform vec3 uCrimson;
      uniform vec3 uGold;
      uniform vec3 uCore;
      varying vec2 vUv;
      ${SHARED_NOISE_GLSL}

      void main() {
        // Ascending spiral energy streaks
        vec2 swirlUv = vec2(vUv.x * 5.0 + vUv.y * 2.6 - uTime * 3.8, vUv.y * 3.2 - uTime * 5.2);
        float n = fbm(swirlUv);
        float spiral = smoothstep(0.28, 0.92, sin((vUv.x * 5.0 + vUv.y * 4.0) * 6.2831 - uTime * 10.0) * 0.5 + 0.5);

        // Smooth fade at ground base and dissolve upward toward sky
        float vertMask = smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.25, vUv.y);
        float lifeEnvelope = sin(clamp(uProgress, 0.0, 1.0) * 3.14159);

        vec3 col = mix(uCrimson, uGold, clamp(vUv.y * 0.75 + spiral * 0.5, 0.0, 1.0));
        col = mix(col, uCore, clamp(spiral * n * 1.15, 0.0, 1.0));

        float alpha = clamp((n * 0.65 + spiral * 0.65) * vertMask * (0.35 + lifeEnvelope * 0.95), 0.0, 0.92);
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(col * 1.18, alpha);
      }
    `,
  });
}
