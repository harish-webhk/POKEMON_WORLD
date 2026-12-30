import * as THREE from 'three';
import type { CinematicKoMode } from '../../lib/finisherCinematic.ts';

export type TrainerSide = 'A' | 'B';
export type TrainerPose = 'idle' | 'throw' | 'recall' | 'victory' | 'defeat';

export interface ActiveBallTransition {
  side: TrainerSide;
  kind: 'send_out' | 'recall';
  recallKind: 'ko' | 'switch';
  elapsed: number;
  duration: number;
  progress: number; // 0..1
  typeHex: number;
  reducedMotion: boolean;
  openedFired: boolean;
  landedFired: boolean;
  onOpen?: () => void;
  onLand?: () => void;
  onComplete?: () => void;
}

export interface FighterBallTransitionState {
  mode: 'send_out' | 'recall';
  progress: number;
  isKo: boolean;
  handWorldPos: { x: number; y: number; z: number };
}

export interface BallCameraHint {
  active: boolean;
  kind: 'send_out' | 'recall';
  side: TrainerSide;
  focusX: number;
  focusY: number;
  focusZ: number;
  pullExtra: number;
}

const TYPE_HEX_MAP: Record<string, number> = {
  fire: 0xfb923c,
  water: 0x38bdf8,
  electric: 0xfacc15,
  grass: 0x34d399,
  ice: 0x67e8f9,
  fighting: 0xf43f5e,
  poison: 0xc084fc,
  ground: 0xf59e0b,
  flying: 0x7dd3fc,
  psychic: 0xe879f9,
  bug: 0xa3e635,
  rock: 0xd6a66a,
  ghost: 0xa855f7,
  dragon: 0x818cf8,
  dark: 0x8b5cf6,
  steel: 0x94a3b8,
  fairy: 0xf472b6,
  normal: 0x38bdf8,
};

export function resolveTypeHex(typeName?: string | null): number {
  const key = String(typeName || 'normal').toLowerCase();
  return TYPE_HEX_MAP[key] ?? 0x38bdf8;
}

export function getSendOutDurationSec(mode: CinematicKoMode = 'full'): number {
  if (mode === 'off') return 0.3;
  if (mode === 'compact') return 0.75;
  return 1.25;
}

export function getSwitchRecallDurationSec(mode: CinematicKoMode = 'full'): number {
  if (mode === 'off') return 0.25;
  if (mode === 'compact') return 0.65;
  return 1.05;
}

// Hoisted scratch math objects (zero allocations per frame)
const _vStart = new THREE.Vector3();
const _vCtrl1 = new THREE.Vector3();
const _vCtrl2 = new THREE.Vector3();
const _vEnd = new THREE.Vector3();
const _vOut = new THREE.Vector3();
const _vDir = new THREE.Vector3();
const _vMid = new THREE.Vector3();
const _vUp = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();

function evalCubicBezier(
  p0: THREE.Vector3,
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  p3: THREE.Vector3,
  t: number,
  out: THREE.Vector3
): THREE.Vector3 {
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  const uuu = uu * u;
  const ttt = tt * t;
  out.set(
    uuu * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + ttt * p3.x,
    uuu * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + ttt * p3.y,
    uuu * p0.z + 3 * uu * t * p1.z + 3 * u * tt * p2.z + ttt * p3.z
  );
  return out;
}

function createEnergyBeamShaderMaterial(primaryHex: number, secondaryHex: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uDirection: { value: 1 }, // +1 send-out downward/outward, -1 recall upward
      uColorA: { value: new THREE.Color(primaryHex) },
      uColorB: { value: new THREE.Color(secondaryHex) },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      uniform float uDirection;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      varying vec2 vUv;
      void main() {
        float scroll = vUv.y * 6.0 - uTime * 7.5 * uDirection;
        float streak = 0.55 + 0.45 * sin(vUv.x * 24.0 + scroll);
        float core = smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.0, 0.72, vUv.y);
        vec3 col = mix(uColorA, uColorB, clamp(vUv.y * 0.7 + streak * 0.35, 0.0, 1.0));
        float alpha = uOpacity * core * (0.45 + 0.55 * streak);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

function createCraterMaterial(hex: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    uniforms: {
      uOpacity: { value: 0 },
      uColor: { value: new THREE.Color(hex) },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float ang = atan(p.y, p.x);
        float rays = smoothstep(0.55, 0.92, abs(sin(ang * 5.0 + r * 3.5)));
        float coreScorch = smoothstep(0.95, 0.15, r);
        float ringEdge = smoothstep(0.88, 0.72, r) * smoothstep(0.45, 0.7, r);
        vec3 darkCenter = vec3(0.04, 0.05, 0.09);
        vec3 col = mix(darkCenter, uColor, ringEdge * 0.85 + rays * 0.35 * (1.0 - r));
        float alpha = uOpacity * clamp(coreScorch * 0.72 + rays * ringEdge * 0.6, 0.0, 0.92);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

interface ProceduralPokeballHandle {
  root: THREE.Group;
  ballGroup: THREE.Group;
  topHinge: THREE.Group;
  coreMesh: THREE.Mesh;
  buttonMesh: THREE.Mesh;
  shadowMesh: THREE.Mesh;
  setOpenAngle: (rad: number, isRecall?: boolean) => void;
  setGlowIntensity: (intensity: number, isRecall?: boolean) => void;
}

function createProceduralPokeball(useToon: boolean): ProceduralPokeballHandle {
  const root = new THREE.Group();
  root.name = 'ProceduralPokeballRoot';

  const ballGroup = new THREE.Group();
  root.add(ballGroup);

  const mkMat = (color: number, metalness = 0.2, roughness = 0.35, emissive = 0x000000, emissiveIntensity = 0) =>
    useToon
      ? new THREE.MeshToonMaterial({ color, emissive, emissiveIntensity })
      : new THREE.MeshStandardMaterial({ color, metalness, roughness, emissive, emissiveIntensity });

  const R = 0.22;
  // Bottom white hemisphere
  const bottomGeo = new THREE.SphereGeometry(R, 18, 12, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5);
  const bottomMat = mkMat(0xf8fafc, 0.15, 0.28);
  const bottomMesh = new THREE.Mesh(bottomGeo, bottomMat);
  ballGroup.add(bottomMesh);

  // Dark metallic equator band
  const bandGeo = new THREE.CylinderGeometry(R * 1.02, R * 1.02, 0.042, 20);
  const bandMat = mkMat(0x0f172a, 0.65, 0.32);
  const bandMesh = new THREE.Mesh(bandGeo, bandMat);
  ballGroup.add(bandMesh);

  // Inner glowing energy core (visible when hinged open)
  const coreGeo = new THREE.SphereGeometry(R * 0.74, 14, 10);
  const coreMat = new THREE.MeshBasicMaterial({
    color: 0xe0f2fe,
    transparent: true,
    opacity: 0.95,
  });
  const coreMesh = new THREE.Mesh(coreGeo, coreMat);
  coreMesh.visible = false;
  ballGroup.add(coreMesh);

  // Top crimson hemisphere hinged at the back edge (-Z) so it pops open cleanly
  const topHinge = new THREE.Group();
  topHinge.position.set(0, 0.015, -R * 0.92);
  ballGroup.add(topHinge);

  const topGeo = new THREE.SphereGeometry(R, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5);
  const topMat = mkMat(0xe11d48, 0.22, 0.25);
  const topMesh = new THREE.Mesh(topGeo, topMat);
  topMesh.position.set(0, -0.015, R * 0.92);
  topHinge.add(topMesh);

  // Front center latch button
  const btnRimGeo = new THREE.CylinderGeometry(0.062, 0.062, 0.03, 14);
  const btnRimMesh = new THREE.Mesh(btnRimGeo, bandMat);
  btnRimMesh.rotation.x = Math.PI * 0.5;
  btnRimMesh.position.set(0, 0, R * 0.95);
  ballGroup.add(btnRimMesh);

  const btnGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.036, 14);
  const btnMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const buttonMesh = new THREE.Mesh(btnGeo, btnMat);
  buttonMesh.rotation.x = Math.PI * 0.5;
  buttonMesh.position.set(0, 0, R * 0.96);
  ballGroup.add(buttonMesh);

  // Ground drop shadow plane projected beneath flying Poké Ball
  const shadowGeo = new THREE.CircleGeometry(0.32, 16);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x020617,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.rotation.x = -Math.PI * 0.5;
  shadowMesh.position.y = 0.02;
  root.add(shadowMesh);

  root.visible = false;

  return {
    root,
    ballGroup,
    topHinge,
    coreMesh,
    buttonMesh,
    shadowMesh,
    setOpenAngle(rad: number, isRecall = false) {
      const clamped = Math.max(0, Math.min(1.25, rad));
      topHinge.rotation.x = -clamped;
      coreMesh.visible = clamped > 0.08;
      (coreMesh.material as THREE.MeshBasicMaterial).color.setHex(
        isRecall ? 0xff4d6d : 0xe0f2fe
      );
      (buttonMesh.material as THREE.MeshBasicMaterial).color.setHex(
        clamped > 0.05 ? (isRecall ? 0xff4d6d : 0x38bdf8) : 0xffffff
      );
    },
    setGlowIntensity(intensity: number, isRecall = false) {
      const scale = 1 + Math.max(0, intensity) * 0.35;
      coreMesh.scale.setScalar(scale);
      (buttonMesh.material as THREE.MeshBasicMaterial).color.setHex(
        intensity > 0.1 ? (isRecall ? 0xff4d6d : 0x38bdf8) : 0xffffff
      );
    },
  };
}

interface ProceduralTrainerSide {
  side: TrainerSide;
  root: THREE.Group;
  podiumGroup: THREE.Group;
  trainerGroup: THREE.Group;
  torsoGroup: THREE.Group;
  headGroup: THREE.Group;
  rightArmPivot: THREE.Group;
  rightForearmPivot: THREE.Group;
  leftArmPivot: THREE.Group;
  handSocket: THREE.Object3D;
  pokeball: ProceduralPokeballHandle;
  beamMesh: THREE.Mesh;
  beamMat: THREE.ShaderMaterial;
  helixA: THREE.Mesh;
  helixB: THREE.Mesh;
  pulseRing: THREE.Mesh;
  craterMesh: THREE.Mesh;
  craterMat: THREE.ShaderMaterial;
  trailMesh: THREE.Line;
  trailPositions: Float32Array;
  sparks: THREE.Points;
  sparkPositions: Float32Array;
  sparkVel: Float32Array;
  sparkLife: Float32Array;
  sparkCount: number;
  pose: TrainerPose;
  poseTime: number;
  craterOpacity: number;
  craterDecayActive: boolean;
  landingWorldPos: THREE.Vector3;
  handWorldPos: THREE.Vector3;
}

function buildTrainerSide(
  side: TrainerSide,
  options: { isCpu?: boolean; useToon?: boolean; isMobile?: boolean }
): ProceduralTrainerSide {
  const isLeft = side === 'A';
  const useToon = Boolean(options.useToon);
  const isMobile = Boolean(options.isMobile);

  const root = new THREE.Group();
  root.name = `ArenaTrainerSide_${side}`;

  const mkMat = (color: number, roughness = 0.55, metalness = 0.15, emissive = 0x000000, emissiveIntensity = 0) =>
    useToon
      ? new THREE.MeshToonMaterial({ color, emissive, emissiveIntensity })
      : new THREE.MeshStandardMaterial({ color, roughness, metalness, emissive, emissiveIntensity });

  const accentHex = isLeft ? 0x22d3ee : 0xf43f5e;
  const trimHex = isLeft ? 0x34d399 : 0xfbbf24;
  const jacketHex = isLeft ? 0x1e293b : 0x18181b;

  // 1) Stone Colosseum Podium (Right podium slightly raised behind crimson rune ring, Left grounded at front-left)
  const podiumGroup = new THREE.Group();
  const podiumPos = isLeft
    ? new THREE.Vector3(-7.05, 0, 1.65)
    : new THREE.Vector3(7.15, 0, -1.05);
  const podiumHeight = isLeft ? 0.22 : 0.42;
  podiumGroup.position.copy(podiumPos);

  const baseGeo = new THREE.CylinderGeometry(1.12, 1.32, podiumHeight, 24);
  const baseMat = mkMat(0x1f2937, 0.78, 0.12);
  const baseMesh = new THREE.Mesh(baseGeo, baseMat);
  baseMesh.position.y = podiumHeight * 0.5;
  baseMesh.receiveShadow = true;
  podiumGroup.add(baseMesh);

  const rimGeo = new THREE.TorusGeometry(1.1, 0.045, 10, 32);
  const rimMat = new THREE.MeshBasicMaterial({
    color: accentHex,
    transparent: true,
    opacity: 0.78,
  });
  const rimMesh = new THREE.Mesh(rimGeo, rimMat);
  rimMesh.rotation.x = Math.PI * 0.5;
  rimMesh.position.y = podiumHeight + 0.015;
  podiumGroup.add(rimMesh);
  root.add(podiumGroup);

  // 2) Stylized Articulated Procedural 3D Trainer
  const trainerGroup = new THREE.Group();
  trainerGroup.position.set(podiumPos.x, podiumHeight, podiumPos.z);
  trainerGroup.rotation.y = isLeft ? Math.PI * 0.42 : -Math.PI * 0.54;
  root.add(trainerGroup);

  const pantsMat = mkMat(0x0f172a, 0.7, 0.08);
  const bootMat = mkMat(0x111827, 0.5, 0.2);
  const jacketMat = mkMat(jacketHex, 0.55, 0.16);
  const trimMat = mkMat(trimHex, 0.35, 0.25, accentHex, 0.28);
  const skinMat = mkMat(0xf1c29b, 0.65, 0.02);
  const capMat = mkMat(isLeft ? 0x0e7490 : 0x9f1239, 0.48, 0.12);

  // Legs + boots
  for (const xOff of [-0.15, 0.15]) {
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.56, 6, 10), pantsMat);
    leg.position.set(xOff, 0.44, 0);
    leg.castShadow = true;
    trainerGroup.add(leg);

    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.14, 0.3), bootMat);
    boot.position.set(xOff, 0.08, 0.04);
    trainerGroup.add(boot);
  }

  // Torso pivot (for idle breathing + throw twist + defeat bow)
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.84, 0);
  trainerGroup.add(torsoGroup);

  const torsoMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.44, 8, 12), jacketMat);
  torsoMesh.position.y = 0.32;
  torsoMesh.castShadow = true;
  torsoGroup.add(torsoMesh);

  // Jacket collar / chest accent trim
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.045, 8, 16), trimMat);
  collar.rotation.x = Math.PI * 0.5;
  collar.position.set(0, 0.62, 0.02);
  torsoGroup.add(collar);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.48, 0.06), trimMat);
  stripe.position.set(0, 0.32, 0.22);
  torsoGroup.add(stripe);

  // Head + Trainer Cap (+ subtle CPU visor on PokéBot)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.72, 0);
  torsoGroup.add(headGroup);

  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 14), skinMat);
  headMesh.position.y = 0.16;
  headMesh.castShadow = true;
  headGroup.add(headMesh);

  const capDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.235, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
    capMat
  );
  capDome.position.set(0, 0.19, 0);
  headGroup.add(capDome);

  const capBrim = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.04, 0.24), capMat);
  capBrim.position.set(0, 0.21, 0.22);
  capBrim.rotation.x = 0.08;
  headGroup.add(capBrim);

  const capBadge = new THREE.Mesh(
    new THREE.CircleGeometry(0.055, 12),
    new THREE.MeshBasicMaterial({ color: trimHex })
  );
  capBadge.position.set(0, 0.29, 0.225);
  headGroup.add(capBadge);

  if (options.isCpu) {
    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.065, 0.05),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    visor.position.set(0, 0.16, 0.21);
    headGroup.add(visor);
  }

  // Right Throwing / Recalling Arm (shoulder -> forearm -> handSocket)
  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(-0.31, 0.56, 0);
  torsoGroup.add(rightArmPivot);

  const upperArmR = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.26, 6, 8), jacketMat);
  upperArmR.position.set(0, -0.16, 0);
  rightArmPivot.add(upperArmR);

  const rightForearmPivot = new THREE.Group();
  rightForearmPivot.position.set(0, -0.32, 0);
  rightArmPivot.add(rightForearmPivot);

  const foreArmR = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.24, 6, 8), skinMat);
  foreArmR.position.set(0, -0.14, 0);
  rightForearmPivot.add(foreArmR);

  const cuffR = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.06, 10), trimMat);
  cuffR.position.set(0, -0.02, 0);
  rightForearmPivot.add(cuffR);

  const handSocket = new THREE.Object3D();
  handSocket.position.set(0, -0.32, 0.06);
  rightForearmPivot.add(handSocket);

  // Left Balance Arm
  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(0.31, 0.56, 0);
  torsoGroup.add(leftArmPivot);

  const armL = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.46, 6, 8), jacketMat);
  armL.position.set(0, -0.26, 0);
  leftArmPivot.add(armL);

  // 3) Reusable Hinged 3D Poké Ball
  const pokeball = createProceduralPokeball(useToon);
  root.add(pokeball.root);

  // 4) Volumetric Tapered Energy Beam (shared for send-out flare & recall beam)
  const beamGeo = new THREE.CylinderGeometry(0.14, 0.92, 1.0, 20, 1, true);
  const beamMat = createEnergyBeamShaderMaterial(accentHex, trimHex);
  const beamMesh = new THREE.Mesh(beamGeo, beamMat);
  beamMesh.visible = false;
  root.add(beamMesh);

  // Counter-rotating spiral recall vortex helices
  const makeHelix = (colorHex: number, phaseShift: number) => {
    const pts: THREE.Vector3[] = [];
    const steps = 28;
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const ang = t * Math.PI * 5 + phaseShift;
      const rad = 0.85 * (1 - t * 0.72);
      pts.push(new THREE.Vector3(Math.cos(ang) * rad, t - 0.5, Math.sin(ang) * rad));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const tubeGeo = new THREE.TubeGeometry(curve, 24, 0.032, 6, false);
    const tubeMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(tubeGeo, tubeMat);
    mesh.visible = false;
    return mesh;
  };
  const helixA = makeHelix(0xff2255, 0);
  const helixB = makeHelix(0xfbbf24, Math.PI);
  root.add(helixA, helixB);

  // Expanding ground rune pulse ring
  const pulseGeo = new THREE.RingGeometry(0.75, 1.12, 32);
  const pulseMat = new THREE.MeshBasicMaterial({
    color: accentHex,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const pulseRing = new THREE.Mesh(pulseGeo, pulseMat);
  pulseRing.rotation.x = -Math.PI * 0.5;
  pulseRing.position.set(isLeft ? -4.18 : 4.18, 0.035, 0);
  pulseRing.visible = false;
  root.add(pulseRing);

  // Persistent type-tinted scorch / crack crater under defeated Pokémon
  const craterGeo = new THREE.PlaneGeometry(3.3, 3.3);
  const craterMat = createCraterMaterial(0xfb923c);
  const craterMesh = new THREE.Mesh(craterGeo, craterMat);
  craterMesh.rotation.x = -Math.PI * 0.5;
  craterMesh.position.set(isLeft ? -4.18 : 4.18, 0.022, 0);
  craterMesh.visible = false;
  root.add(craterMesh);

  // Parabolic arc ribbon trail for flying Poké Ball
  const TRAIL_POINTS = 14;
  const trailPositions = new Float32Array(TRAIL_POINTS * 3);
  const trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPositions, 3));
  const trailMat = new THREE.LineBasicMaterial({
    color: isLeft ? 0x67e8f9 : 0xfda4af,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
  });
  const trailMesh = new THREE.Line(trailGeo, trailMat);
  trailMesh.visible = false;
  root.add(trailMesh);

  // Pooled burst/vortex sparks (strictly <= 20/side mobile, <= 44/side desktop)
  const sparkCount = isMobile ? 18 : 40;
  const sparkPositions = new Float32Array(sparkCount * 3);
  const sparkVel = new Float32Array(sparkCount * 3);
  const sparkLife = new Float32Array(sparkCount);
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPositions, 3));
  const sparkMat = new THREE.PointsMaterial({
    color: trimHex,
    size: isMobile ? 0.14 : 0.17,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sparks = new THREE.Points(sparkGeo, sparkMat);
  sparks.visible = false;
  root.add(sparks);

  const landingWorldPos = new THREE.Vector3(isLeft ? -4.18 : 4.18, 0, 0);
  const handWorldPos = new THREE.Vector3(podiumPos.x, podiumHeight + 1.35, podiumPos.z);

  return {
    side,
    root,
    podiumGroup,
    trainerGroup,
    torsoGroup,
    headGroup,
    rightArmPivot,
    rightForearmPivot,
    leftArmPivot,
    handSocket,
    pokeball,
    beamMesh,
    beamMat,
    helixA,
    helixB,
    pulseRing,
    craterMesh,
    craterMat,
    trailMesh,
    trailPositions,
    sparks,
    sparkPositions,
    sparkVel,
    sparkLife,
    sparkCount,
    pose: 'idle',
    poseTime: 0,
    craterOpacity: 0,
    craterDecayActive: false,
    landingWorldPos,
    handWorldPos,
  };
}

/**
 * Manages both procedural 3D Trainers, colosseum side podiums, hinged 3D Poké Balls,
 * volumetric send-out beams, swirling crimson-gold recall vortexes, and floor craters.
 */
export class TrainerPokeballRigManager {
  public readonly root: THREE.Group;
  private readonly sides: Record<TrainerSide, ProceduralTrainerSide>;
  private readonly active: Record<TrainerSide, ActiveBallTransition | null>;

  constructor(options: { isOpponentCpu?: boolean; useToon?: boolean; isMobile?: boolean } = {}) {
    this.root = new THREE.Group();
    this.root.name = 'ArenaTrainerPokeballRigManager';
    this.sides = {
      A: buildTrainerSide('A', { isCpu: false, useToon: options.useToon, isMobile: options.isMobile }),
      B: buildTrainerSide('B', {
        isCpu: Boolean(options.isOpponentCpu),
        useToon: options.useToon,
        isMobile: options.isMobile,
      }),
    };
    this.active = { A: null, B: null };
    this.root.add(this.sides.A.root, this.sides.B.root);
  }

  public isAnimating(side?: TrainerSide): boolean {
    if (side) return Boolean(this.active[side]);
    return Boolean(this.active.A || this.active.B);
  }

  public getPose(side: TrainerSide): TrainerPose {
    return this.sides[side].pose;
  }

  public setMatchEndPose(winnerSide: TrainerSide): void {
    const loserSide: TrainerSide = winnerSide === 'A' ? 'B' : 'A';
    this.sides[winnerSide].pose = 'victory';
    this.sides[winnerSide].poseTime = 0;
    this.sides[loserSide].pose = 'defeat';
    this.sides[loserSide].poseTime = 0;
  }

  public clearCrater(side: TrainerSide): void {
    const s = this.sides[side];
    s.craterDecayActive = true;
  }

  public playSendOut(
    side: TrainerSide,
    opts: {
      mode?: CinematicKoMode;
      moveType?: string | null;
      reducedMotion?: boolean;
      onOpen?: () => void;
      onLand?: () => void;
      onComplete?: () => void;
    } = {}
  ): void {
    const prev = this.active[side];
    if (prev?.onComplete) {
      this.active[side] = null;
      try {
        prev.onComplete();
      } catch {
        // Ignore callback error from preempted transition
      }
    }

    const s = this.sides[side];
    const mode = opts.mode || 'full';
    const duration = getSendOutDurationSec(mode);
    const typeHex = resolveTypeHex(opts.moveType || (side === 'A' ? 'water' : 'fire'));

    // New arrival begins fading any prior scorch crater beneath that ring
    s.craterDecayActive = true;
    s.pose = 'throw';
    s.poseTime = 0;
    this.seedSparks(s, s.landingWorldPos, 1.0);

    this.active[side] = {
      side,
      kind: 'send_out',
      recallKind: 'switch',
      elapsed: 0,
      duration,
      progress: 0,
      typeHex,
      reducedMotion: Boolean(opts.reducedMotion),
      openedFired: false,
      landedFired: false,
      onOpen: opts.onOpen,
      onLand: opts.onLand,
      onComplete: opts.onComplete,
    };
  }

  public playRecall(
    side: TrainerSide,
    opts: {
      mode?: CinematicKoMode;
      recallKind?: 'ko' | 'switch';
      moveType?: string | null;
      reducedMotion?: boolean;
      durationSec?: number;
      onComplete?: () => void;
    } = {}
  ): void {
    const prev = this.active[side];
    if (prev?.onComplete) {
      this.active[side] = null;
      try {
        prev.onComplete();
      } catch {
        // Ignore callback error from preempted transition
      }
    }

    const s = this.sides[side];
    const recallKind = opts.recallKind || 'switch';
    const duration =
      typeof opts.durationSec === 'number' && opts.durationSec > 0
        ? opts.durationSec
        : getSwitchRecallDurationSec(opts.mode || 'full');
    const typeHex = resolveTypeHex(opts.moveType || 'fire');

    s.pose = 'recall';
    s.poseTime = 0;
    this.seedSparks(s, s.landingWorldPos, 0.85);

    if (recallKind === 'ko') {
      s.craterOpacity = 0.92;
      s.craterDecayActive = false;
      s.craterMat.uniforms.uColor.value.setHex(typeHex);
      s.craterMesh.visible = true;
    }

    this.active[side] = {
      side,
      kind: 'recall',
      recallKind,
      elapsed: 0,
      duration,
      progress: 0,
      typeHex,
      reducedMotion: Boolean(opts.reducedMotion),
      openedFired: false,
      landedFired: false,
      onComplete: opts.onComplete,
    };
  }

  public getFighterBallTransition(side: TrainerSide): FighterBallTransitionState | null {
    const tr = this.active[side];
    if (!tr) return null;
    const s = this.sides[side];
    return {
      mode: tr.kind,
      progress: tr.progress,
      isKo: tr.recallKind === 'ko',
      handWorldPos: {
        x: s.handWorldPos.x,
        y: s.handWorldPos.y,
        z: s.handWorldPos.z,
      },
    };
  }

  public getCameraFocusHint(): BallCameraHint | null {
    const tr = this.active.A || this.active.B;
    if (!tr || tr.reducedMotion) return null;
    const s = this.sides[tr.side];
    if (tr.kind === 'recall') {
      // Frame both the Pokémon ring AND the Trainer's podium cleanly
      return {
        active: true,
        kind: 'recall',
        side: tr.side,
        focusX: (s.landingWorldPos.x + s.podiumGroup.position.x) * 0.42,
        focusY: 1.25,
        focusZ: (s.landingWorldPos.z + s.podiumGroup.position.z) * 0.35,
        pullExtra: 1.85,
      };
    }
    return {
      active: true,
      kind: 'send_out',
      side: tr.side,
      focusX: s.landingWorldPos.x * 0.65,
      focusY: 1.1,
      focusZ: 0.1,
      pullExtra: 0.6,
    };
  }

  public skipSide(side: TrainerSide): void {
    const tr = this.active[side];
    this.active[side] = null;
    const s = this.sides[side];
    s.pokeball.root.visible = false;
    s.beamMesh.visible = false;
    s.helixA.visible = false;
    s.helixB.visible = false;
    s.pulseRing.visible = false;
    s.trailMesh.visible = false;
    s.sparks.visible = false;
    s.pose = 'idle';
    s.poseTime = 0;
    if (tr?.onComplete) {
      try {
        tr.onComplete();
      } catch {
        // Ignore callback error
      }
    }
  }

  public skipAll(): void {
    this.skipSide('A');
    this.skipSide('B');
  }

  private seedSparks(s: ProceduralTrainerSide, origin: THREE.Vector3, spread: number): void {
    for (let i = 0; i < s.sparkCount; i += 1) {
      const idx = i * 3;
      const ang = (Math.PI * 2 * i) / s.sparkCount + Math.random() * 0.35;
      const r = Math.random() * 0.55 * spread;
      s.sparkPositions[idx] = origin.x + Math.cos(ang) * r;
      s.sparkPositions[idx + 1] = 0.15 + Math.random() * 1.1;
      s.sparkPositions[idx + 2] = origin.z + Math.sin(ang) * r;
      s.sparkVel[idx] = Math.cos(ang) * (0.8 + Math.random() * 1.4);
      s.sparkVel[idx + 1] = 1.4 + Math.random() * 2.2;
      s.sparkVel[idx + 2] = Math.sin(ang) * (0.8 + Math.random() * 1.4);
      s.sparkLife[i] = Math.random() * 0.5;
    }
    const attr = s.sparks.geometry.getAttribute('position') as THREE.BufferAttribute;
    attr.needsUpdate = true;
  }

  private alignCylinderBetween(
    mesh: THREE.Object3D,
    from: THREE.Vector3,
    to: THREE.Vector3,
    scaleRadius = 1
  ): void {
    _vDir.subVectors(to, from);
    const len = Math.max(0.05, _vDir.length());
    _vMid.addVectors(from, to).multiplyScalar(0.5);
    mesh.position.copy(_vMid);
    _vDir.normalize();
    _quat.setFromUnitVectors(_vUp, _vDir);
    mesh.quaternion.copy(_quat);
    mesh.scale.set(scaleRadius, len, scaleRadius);
  }

  public update(dtSec: number, elapsedSec: number, reducedMotion = false): void {
    const dt = Math.max(0, Math.min(0.05, Number(dtSec) || 0.016));

    for (const side of ['A', 'B'] as const) {
      const s = this.sides[side];
      s.poseTime += dt;

      // Update trainer pose articulation smoothly
      this.updateTrainerPose(s, dt, elapsedSec, reducedMotion);

      // Refresh world position of the Trainer's hand socket
      s.trainerGroup.updateMatrixWorld(true);
      s.handSocket.getWorldPosition(s.handWorldPos);

      // Update persistent floor crater opacity
      if (s.craterMesh.visible) {
        if (s.craterDecayActive) {
          s.craterOpacity = Math.max(0, s.craterOpacity - dt * 1.15);
          if (s.craterOpacity <= 0.01) {
            s.craterMesh.visible = false;
            s.craterDecayActive = false;
          }
        }
        s.craterMat.uniforms.uOpacity.value = s.craterOpacity;
      }

      const tr = this.active[side];
      if (!tr) continue;

      tr.elapsed += dt;
      tr.progress = Math.min(1, tr.elapsed / Math.max(0.05, tr.duration));
      const p = tr.progress;

      if (tr.kind === 'send_out') {
        this.stepSendOut(s, tr, p, dt, elapsedSec);
      } else {
        this.stepRecall(s, tr, p, dt, elapsedSec);
      }

      if (tr.progress >= 1) {
        this.active[side] = null;
        s.pokeball.root.visible = false;
        s.beamMesh.visible = false;
        s.helixA.visible = false;
        s.helixB.visible = false;
        s.pulseRing.visible = false;
        s.trailMesh.visible = false;
        s.sparks.visible = false;
        if (s.pose === 'throw' || s.pose === 'recall') {
          s.pose = 'idle';
          s.poseTime = 0;
        }
        if (tr.onComplete) {
          try {
            tr.onComplete();
          } catch {
            // Ignore callback errors
          }
        }
      }
    }
  }

  private updateTrainerPose(
    s: ProceduralTrainerSide,
    dt: number,
    elapsedSec: number,
    reducedMotion: boolean
  ): void {
    const lerpK = Math.min(1, dt * 12);
    let targetTorsoY = 0.84;
    let targetTorsoRotX = 0;
    let targetTorsoRotY = 0;
    let targetRArmX = 0.12;
    let targetRArmZ = -0.14;
    let targetRForeX = -0.25;
    let targetLArmX = -0.08;
    let targetLArmZ = 0.15;

    if (s.pose === 'idle') {
      if (!reducedMotion) {
        targetTorsoY = 0.84 + Math.sin(elapsedSec * 2.2 + (s.side === 'B' ? 1.4 : 0)) * 0.025;
        targetRArmX = 0.12 + Math.sin(elapsedSec * 2.2) * 0.06;
        targetLArmX = -0.08 - Math.sin(elapsedSec * 2.2) * 0.05;
      }
    } else if (s.pose === 'throw') {
      const t = s.poseTime;
      if (t < 0.18) {
        // Wind-up twist back
        targetTorsoRotY = -0.45;
        targetRArmX = -2.05;
        targetRArmZ = -0.38;
        targetRForeX = -0.65;
        targetLArmX = -0.45;
      } else if (t < 0.34) {
        // Snappy forward throwing arc
        targetTorsoRotY = 0.38;
        targetTorsoRotX = 0.16;
        targetRArmX = -1.15;
        targetRArmZ = 0.08;
        targetRForeX = -0.1;
        targetLArmX = 0.32;
      } else if (t < 0.72) {
        // Follow-through hold
        targetTorsoRotY = 0.22;
        targetTorsoRotX = 0.08;
        targetRArmX = -0.85;
        targetRForeX = -0.15;
      }
    } else if (s.pose === 'recall') {
      // Extended raised arm holding glowing open Poké Ball aimed at active Pokémon
      targetTorsoRotY = 0.18;
      targetRArmX = -1.42;
      targetRArmZ = -0.05;
      targetRForeX = -0.12;
      targetLArmX = 0.18;
    } else if (s.pose === 'victory') {
      targetTorsoY = 0.87 + (reducedMotion ? 0 : Math.abs(Math.sin(elapsedSec * 4.5)) * 0.04);
      targetRArmX = -2.65;
      targetRArmZ = -0.25;
      targetRForeX = -0.3;
      targetLArmX = -0.35;
    } else if (s.pose === 'defeat') {
      targetTorsoRotX = 0.24;
      targetRArmX = 0.22;
      targetLArmX = 0.22;
    }

    s.torsoGroup.position.y += (targetTorsoY - s.torsoGroup.position.y) * lerpK;
    s.torsoGroup.rotation.x += (targetTorsoRotX - s.torsoGroup.rotation.x) * lerpK;
    s.torsoGroup.rotation.y += (targetTorsoRotY - s.torsoGroup.rotation.y) * lerpK;
    s.rightArmPivot.rotation.x += (targetRArmX - s.rightArmPivot.rotation.x) * lerpK;
    s.rightArmPivot.rotation.z += (targetRArmZ - s.rightArmPivot.rotation.z) * lerpK;
    s.rightForearmPivot.rotation.x += (targetRForeX - s.rightForearmPivot.rotation.x) * lerpK;
    s.leftArmPivot.rotation.x += (targetLArmX - s.leftArmPivot.rotation.x) * lerpK;
    s.leftArmPivot.rotation.z += (targetLArmZ - s.leftArmPivot.rotation.z) * lerpK;
  }

  private stepSendOut(
    s: ProceduralTrainerSide,
    tr: ActiveBallTransition,
    p: number,
    dt: number,
    elapsedSec: number
  ): void {
    const hoverX = s.landingWorldPos.x;
    const hoverY = 2.15;
    const hoverZ = s.landingWorldPos.z;

    s.pokeball.root.visible = true;
    s.helixA.visible = false;
    s.helixB.visible = false;

    if (p < 0.15) {
      // Held in trainer hand during wind-up
      s.pokeball.ballGroup.position.copy(s.handWorldPos);
      s.pokeball.ballGroup.scale.setScalar(0.85);
      s.pokeball.setOpenAngle(0, false);
      s.pokeball.setGlowIntensity(0.45, false);
      s.pokeball.shadowMesh.visible = false;
      s.trailMesh.visible = false;
      s.beamMesh.visible = false;
      s.pulseRing.visible = false;
      return;
    }

    if (p < 0.48) {
      // Cubic Bézier parabolic toss arc
      const arcT = (p - 0.15) / 0.33;
      _vStart.copy(s.handWorldPos);
      _vEnd.set(hoverX, hoverY, hoverZ);
      _vCtrl1.lerpVectors(_vStart, _vEnd, 0.32);
      _vCtrl1.y += 2.35;
      _vCtrl2.lerpVectors(_vStart, _vEnd, 0.72);
      _vCtrl2.y += 1.65;
      evalCubicBezier(_vStart, _vCtrl1, _vCtrl2, _vEnd, arcT, _vOut);

      s.pokeball.ballGroup.position.copy(_vOut);
      s.pokeball.ballGroup.scale.setScalar(1.0);
      if (!tr.reducedMotion) {
        s.pokeball.ballGroup.rotation.x += dt * 16;
      }
      s.pokeball.setOpenAngle(0, false);
      s.pokeball.setGlowIntensity(0.25, false);
      s.pokeball.shadowMesh.visible = true;
      s.pokeball.shadowMesh.position.set(_vOut.x, 0.025, _vOut.z);

      // Update additive parabolic ribbon trail
      if (!tr.reducedMotion) {
        const count = s.trailPositions.length / 3;
        for (let i = 0; i < count; i += 1) {
          const sampleT = Math.max(0, arcT - (i / count) * 0.24);
          evalCubicBezier(_vStart, _vCtrl1, _vCtrl2, _vEnd, sampleT, _vDir);
          s.trailPositions[i * 3] = _vDir.x;
          s.trailPositions[i * 3 + 1] = _vDir.y;
          s.trailPositions[i * 3 + 2] = _vDir.z;
        }
        (s.trailMesh.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
        s.trailMesh.visible = true;
      }
      s.beamMesh.visible = false;
      return;
    }

    s.trailMesh.visible = false;

    if (p < 0.86) {
      // Mid-air hinge open + volumetric downward release beam + rune pulse
      if (!tr.openedFired) {
        tr.openedFired = true;
        tr.onOpen?.();
      }
      if (p >= 0.62 && !tr.landedFired) {
        tr.landedFired = true;
        tr.onLand?.();
      }
      const beamT = (p - 0.48) / 0.38;
      s.pokeball.ballGroup.position.set(hoverX, hoverY + Math.sin(beamT * Math.PI) * 0.14, hoverZ);
      s.pokeball.ballGroup.rotation.set(0.35, s.side === 'A' ? Math.PI * 0.35 : -Math.PI * 0.35, 0);
      s.pokeball.setOpenAngle(1.12 * Math.sin(Math.min(1, beamT * 1.4) * Math.PI * 0.5), false);
      s.pokeball.setGlowIntensity(1.0, false);
      s.pokeball.shadowMesh.position.set(hoverX, 0.025, hoverZ);

      _vStart.set(hoverX, 0.04, hoverZ);
      _vEnd.set(hoverX, hoverY, hoverZ);
      this.alignCylinderBetween(s.beamMesh, _vStart, _vEnd, 0.65 + beamT * 0.55);
      s.beamMat.uniforms.uTime.value = elapsedSec;
      s.beamMat.uniforms.uDirection.value = 1;
      s.beamMat.uniforms.uColorA.value.setHex(s.side === 'A' ? 0x38bdf8 : 0xf43f5e);
      s.beamMat.uniforms.uColorB.value.setHex(0xfef08a);
      s.beamMat.uniforms.uOpacity.value = Math.sin(beamT * Math.PI) * 0.88;
      s.beamMesh.visible = true;

      // Ground rune pulse ring
      s.pulseRing.visible = true;
      s.pulseRing.position.set(hoverX, 0.035, hoverZ);
      s.pulseRing.scale.setScalar(0.85 + beamT * 1.45);
      (s.pulseRing.material as THREE.MeshBasicMaterial).color.setHex(
        s.side === 'A' ? 0x38bdf8 : 0xfb7185
      );
      (s.pulseRing.material as THREE.MeshBasicMaterial).opacity = (1 - beamT) * 0.8;

      this.stepSparks(s, dt, 1 - beamT * 0.5, 0x38bdf8);
      return;
    }

    // 0.86..1.00: Ball snaps shut & curves cleanly back toward trainer
    const retT = (p - 0.86) / 0.14;
    s.beamMesh.visible = false;
    s.pulseRing.visible = false;
    s.sparks.visible = false;
    s.pokeball.setOpenAngle((1 - retT) * 0.5, false);
    s.pokeball.setGlowIntensity(0, false);
    _vStart.set(hoverX, hoverY, hoverZ);
    _vEnd.copy(s.handWorldPos);
    _vOut.lerpVectors(_vStart, _vEnd, retT);
    _vOut.y += Math.sin(retT * Math.PI) * 0.9;
    s.pokeball.ballGroup.position.copy(_vOut);
    s.pokeball.ballGroup.scale.setScalar(Math.max(0.05, 1 - retT * 0.88));
    s.pokeball.shadowMesh.visible = false;
  }

  private stepRecall(
    s: ProceduralTrainerSide,
    tr: ActiveBallTransition,
    p: number,
    dt: number,
    elapsedSec: number
  ): void {
    s.trailMesh.visible = false;
    s.pokeball.root.visible = true;
    s.pokeball.shadowMesh.visible = false;

    // Position open Poké Ball right above the Trainer's raised extended hand
    _vEnd.copy(s.handWorldPos);
    _vEnd.y += 0.12;
    s.pokeball.ballGroup.position.copy(_vEnd);
    s.pokeball.ballGroup.lookAt(s.landingWorldPos.x, 1.0, s.landingWorldPos.z);

    if (p < 0.15) {
      const openT = p / 0.15;
      s.pokeball.ballGroup.scale.setScalar(0.85 + openT * 0.2);
      s.pokeball.setOpenAngle(openT * 1.15, true);
      s.pokeball.setGlowIntensity(openT, true);
      s.beamMesh.visible = false;
      s.helixA.visible = false;
      s.helixB.visible = false;
      return;
    }

    if (p < 0.84) {
      const beamT = (p - 0.15) / 0.69;
      s.pokeball.ballGroup.scale.setScalar(1.05);
      s.pokeball.setOpenAngle(1.15, true);
      s.pokeball.setGlowIntensity(1.0, true);

      // Angled beam connecting active Pokémon chest/floor ring straight into Trainer's open Poké Ball
      _vStart.set(s.landingWorldPos.x, 0.85, s.landingWorldPos.z);
      this.alignCylinderBetween(s.beamMesh, _vStart, _vEnd, 0.65 * (1 - beamT * 0.35));
      s.beamMat.uniforms.uTime.value = elapsedSec;
      s.beamMat.uniforms.uDirection.value = -1;
      s.beamMat.uniforms.uColorA.value.setHex(0xff2255);
      s.beamMat.uniforms.uColorB.value.setHex(0xfbbf24);
      s.beamMat.uniforms.uOpacity.value = Math.sin(beamT * Math.PI) * 0.92;
      s.beamMesh.visible = true;

      // Counter-rotating crimson-gold spiral vortex helices along beam
      if (!tr.reducedMotion) {
        this.alignCylinderBetween(s.helixA, _vStart, _vEnd, 0.72 * (1 - beamT * 0.35));
        this.alignCylinderBetween(s.helixB, _vStart, _vEnd, 0.72 * (1 - beamT * 0.35));
        s.helixA.rotateY(elapsedSec * 7.5);
        s.helixB.rotateY(-elapsedSec * 6.5);
        s.helixA.visible = true;
        s.helixB.visible = true;
      }

      // Crimson floor ring pulse on K.O.
      if (tr.recallKind === 'ko') {
        s.pulseRing.visible = true;
        s.pulseRing.position.set(s.landingWorldPos.x, 0.035, s.landingWorldPos.z);
        s.pulseRing.scale.setScalar(1.0 + beamT * 0.9);
        (s.pulseRing.material as THREE.MeshBasicMaterial).color.setHex(0xff2255);
        (s.pulseRing.material as THREE.MeshBasicMaterial).opacity = (1 - beamT) * 0.9;
      }

      this.stepSparks(s, dt, 1 - beamT * 0.3, 0xff4d6d);
      return;
    }

    // 0.84..1.00: Poké Ball snaps shut with crisp crimson-white flare and lowers back to idle
    const closeT = (p - 0.84) / 0.16;
    s.beamMesh.visible = false;
    s.helixA.visible = false;
    s.helixB.visible = false;
    s.pulseRing.visible = false;
    s.sparks.visible = false;
    s.pokeball.setOpenAngle((1 - closeT) * 1.15, true);
    s.pokeball.setGlowIntensity((1 - closeT) * 0.8, true);
    s.pokeball.ballGroup.scale.setScalar(Math.max(0.05, 1.05 * (1 - closeT * 0.85)));
  }

  private stepSparks(
    s: ProceduralTrainerSide,
    dt: number,
    opacity: number,
    colorHex: number
  ): void {
    const pos = s.sparkPositions;
    const vel = s.sparkVel;
    for (let i = 0; i < s.sparkCount; i += 1) {
      const idx = i * 3;
      pos[idx] += vel[idx] * dt;
      pos[idx + 1] += vel[idx + 1] * dt;
      pos[idx + 2] += vel[idx + 2] * dt;
    }
    (s.sparks.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    const mat = s.sparks.material as THREE.PointsMaterial;
    mat.color.setHex(colorHex);
    mat.opacity = Math.max(0, Math.min(1, opacity));
    s.sparks.visible = opacity > 0.02;
  }

  public dispose(): void {
    for (const side of ['A', 'B'] as const) {
      const s = this.sides[side];
      s.root.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry && typeof mesh.geometry.dispose === 'function') {
          mesh.geometry.dispose();
        }
        const mat = mesh.material;
        if (Array.isArray(mat)) {
          mat.forEach((m) => m?.dispose?.());
        } else if (mat && typeof mat.dispose === 'function') {
          mat.dispose();
        }
      });
    }
  }
}
