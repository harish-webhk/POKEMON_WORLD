import { useEffect, useMemo, useRef, useState } from 'react';
import { Environment, Lightformer, OrbitControls } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { buildAdultTrainer3D } from '../../three/character3d/AdultTrainerProps.js';
import { loadPartnerGlbModel } from '../../three/gltfPartnerLoader.js';
import { disposeThreeHierarchy } from '../../three/materialHelpers.js';
import { buildHolographicFallbackPartner } from '../../three/pokemon3dBuilders.js';
import {
  applyVrmLiveCustomization,
  loadVrmTrainerModel,
  resolveVrmTrainerAsset,
} from '../../three/vrmTrainerLoader.js';

const HERO_CAMERA_POS = new THREE.Vector3(0.02, 1.08, 3.68);
const HERO_CAMERA_TARGET = new THREE.Vector3(0.02, 0.86, 0.06);

function createBeamShaderMaterial(hexColor, opacity = 0.24) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(hexColor) },
      uTime: { value: 0 },
      uOpacity: { value: opacity },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uTime;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        float verticalFade = pow(1.0 - vUv.y, 2.2);
        float scan = 0.82 + 0.18 * sin(vUv.x * 25.1327 + uTime * 1.6);
        float alpha = verticalFade * scan * uOpacity;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
}

function createGhostAuraShaderMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uInnerColor: { value: new THREE.Color('#C084FC') },
      uOuterColor: { value: new THREE.Color('#6B21A8') },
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
      uniform vec3 uInnerColor;
      uniform vec3 uOuterColor;
      varying vec2 vUv;
      void main() {
        vec2 centered = vUv - vec2(0.5, 0.5);
        float radial = length(centered) * 2.0;
        float horizSoft = sin(vUv.x * 3.14159265);
        float wisp = sin(vUv.x * 12.5663 - uTime * 2.1 + vUv.y * 4.5) * 0.5 + 0.5;
        float flameMask = pow(max(0.0, 1.0 - vUv.y), 1.95) * smoothstep(0.0, 0.22, vUv.y);
        float alpha = flameMask * pow(horizSoft, 1.8) * (0.22 + 0.34 * wisp);
        vec3 col = mix(uOuterColor, uInnerColor, wisp * 0.75);
        gl_FragColor = vec4(col, alpha * smoothstep(1.05, 0.2, radial * 0.35));
      }
    `,
  });
}

/**
 * Glowing holographic RingGeometry pedestal with dual rotating tech arcs and vertical light falloff.
 */
export function HolographicPedestal({
  position = [0, 0, 0],
  color = '#20E6F0',
  radius = 0.62,
  reducedMotion = false,
}) {
  const outerSegRef = useRef(null);
  const innerSegRef = useRef(null);
  const beamMat = useMemo(() => createBeamShaderMaterial(color, 0.22), [color]);

  useEffect(() => () => beamMat.dispose(), [beamMat]);

  useFrame((state, dt) => {
    beamMat.uniforms.uTime.value = state.clock.elapsedTime;
    if (reducedMotion) return;
    if (outerSegRef.current) outerSegRef.current.rotation.z += dt * 0.42;
    if (innerSegRef.current) innerSegRef.current.rotation.z -= dt * 0.65;
  });

  return (
    <group position={position}>
      {/* Brushed dark core disc */}
      <mesh position={[0, -0.02, 0]} receiveShadow>
        <cylinderGeometry args={[radius * 0.96, radius * 1.04, 0.036, 48]} />
        <meshStandardMaterial color="#0A1322" metalness={0.78} roughness={0.32} />
      </mesh>

      {/* Solid outer glowing border ring */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]}>
        <ringGeometry args={[radius * 0.92, radius * 0.99, 64]} />
        <meshBasicMaterial color={color} transparent opacity={0.9} side={THREE.DoubleSide} />
      </mesh>

      {/* Soft ground glow halo */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]}>
        <ringGeometry args={[radius * 1.01, radius * 1.24, 64]} />
        <meshBasicMaterial color={color} transparent opacity={0.18} side={THREE.DoubleSide} />
      </mesh>

      {/* Rotating outer tech arc segments */}
      <group ref={outerSegRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.006, 0]}>
        {[0, Math.PI * 0.666, Math.PI * 1.333].map((startAngle, idx) => (
          <mesh key={idx}>
            <ringGeometry args={[radius * 0.77, radius * 0.83, 24, 1, startAngle, Math.PI * 0.42]} />
            <meshBasicMaterial color={color} transparent opacity={0.85} side={THREE.DoubleSide} />
          </mesh>
        ))}
      </group>

      {/* Counter-rotating inner tech arcs */}
      <group ref={innerSegRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.007, 0]}>
        {[0.3, Math.PI + 0.3].map((startAngle, idx) => (
          <mesh key={idx}>
            <ringGeometry args={[radius * 0.56, radius * 0.62, 24, 1, startAngle, Math.PI * 0.65]} />
            <meshBasicMaterial color={color} transparent opacity={0.62} side={THREE.DoubleSide} />
          </mesh>
        ))}
      </group>

      {/* Subtle holographic vertical light falloff */}
      <mesh position={[0, 0.42, 0]} material={beamMat}>
        <cylinderGeometry args={[radius * 0.96, radius * 0.94, 0.84, 48, 1, true]} />
      </mesh>
    </group>
  );
}

/**
 * Swirling translucent violet aura shader enveloping Ghost-type partners (e.g. Gengar).
 */
export function GhostAuraEffect({
  position = [0.68, 0, 0.14],
  radius = 0.52,
  height = 1.25,
  reducedMotion = false,
}) {
  const mat = useMemo(() => createGhostAuraShaderMaterial(), []);
  const groupRef = useRef(null);

  useEffect(() => () => mat.dispose(), [mat]);

  const wispAngles = useMemo(
    () => [Math.PI * 0.65, Math.PI * 0.86, Math.PI, Math.PI * 1.14, Math.PI * 1.35],
    []
  );

  useFrame((state, dt) => {
    if (!reducedMotion) {
      mat.uniforms.uTime.value = state.clock.elapsedTime;
      if (groupRef.current) {
        groupRef.current.rotation.y = Math.sin(state.clock.elapsedTime * 0.6) * 0.09;
      }
    }
  });

  return (
    <group ref={groupRef} position={position}>
      {/* Rising spectral flame wisps framing sides & rear silhouette without obscuring Gengar's grin */}
      {wispAngles.map((ang, idx) => {
        const dist = radius * 0.84;
        const wx = Math.sin(ang) * dist;
        const wz = Math.cos(ang) * dist;
        return (
          <mesh
            key={idx}
            position={[wx, height * (0.36 + (idx % 2) * 0.05), wz]}
            rotation={[0, ang, (idx - 2) * 0.08]}
            material={mat}
          >
            <planeGeometry args={[radius * 0.92, height * 0.88, 1, 6]} />
          </mesh>
        );
      })}
      {/* Soft violet floor mist halo around pedestal */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.014, 0]}>
        <ringGeometry args={[radius * 0.56, radius * 1.18, 48]} />
        <meshBasicMaterial color="#9333EA" transparent opacity={0.22} side={THREE.DoubleSide} />
      </mesh>
      {/* Rear spectral rim light */}
      <pointLight position={[0, 0.44, -0.38]} color="#A855F7" intensity={0.85} distance={2.4} />
    </group>
  );
}

/**
 * Ambient rising cyan & amber holographic particles scaled dynamically by quality preset.
 */
export function ShowcaseParticles({ count = 32, isGhost = false, reducedMotion = false }) {
  const pointsRef = useRef(null);

  const { geometry, basePositions } = useMemo(() => {
    const safeCount = Math.max(0, count);
    const pos = new Float32Array(safeCount * 3);
    const cols = new Float32Array(safeCount * 3);
    const cCyan = new THREE.Color('#20E6F0');
    const cGold = new THREE.Color(isGhost ? '#C084FC' : '#F59E0B');

    for (let i = 0; i < safeCount; i += 1) {
      const sideTrainer = i % 2 === 0;
      const cx = sideTrainer ? -0.66 : 0.68;
      const ang = (i / Math.max(1, safeCount)) * Math.PI * 2 + i * 0.7;
      const rad = 0.28 + ((i * 37) % 100) / 220;
      pos[i * 3] = cx + Math.cos(ang) * rad;
      pos[i * 3 + 1] = 0.08 + ((i * 53) % 140) / 100;
      pos[i * 3 + 2] = Math.sin(ang) * rad;

      const c = sideTrainer ? cCyan : cGold;
      cols[i * 3] = c.r;
      cols[i * 3 + 1] = c.g;
      cols[i * 3 + 2] = c.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    return { geometry: geo, basePositions: new Float32Array(pos) };
  }, [count, isGhost]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  useFrame((state) => {
    if (reducedMotion || !pointsRef.current || count <= 0) return;
    const attr = pointsRef.current.geometry.attributes.position;
    const t = state.clock.elapsedTime;
    for (let i = 0; i < count; i += 1) {
      const baseY = basePositions[i * 3 + 1];
      attr.array[i * 3 + 1] = ((baseY + t * (0.14 + (i % 4) * 0.03)) % 1.65) + 0.05;
      attr.array[i * 3] = basePositions[i * 3] + Math.sin(t * 1.1 + i) * 0.04;
    }
    attr.needsUpdate = true;
  });

  if (count <= 0) return null;

  return (
    <points ref={pointsRef} geometry={geometry}>
      <pointsMaterial
        size={0.036}
        vertexColors
        transparent
        opacity={0.78}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

/**
 * Mounts and drives the real rigged VRM human Trainer (`.vrm` via `@pixiv/three-vrm`),
 * applying live customization updates in-place and graceful local 3D fallback if offline.
 */
export function VrmTrainerR3FModel({
  characterConfig,
  hasPartner = true,
  reducedMotion = false,
  onReadyState,
}) {
  const mountRef = useRef(null);
  const handleRef = useRef(null);
  const loadedVariantRef = useRef(null);
  const latestCfgRef = useRef(characterConfig);
  latestCfgRef.current = characterConfig;

  const targetAsset = useMemo(() => resolveVrmTrainerAsset(characterConfig), [characterConfig]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return undefined;

    let cancelled = false;
    onReadyState?.({ loading: true });

    loadVrmTrainerModel(latestCfgRef.current)
      .then((handle) => {
        if (cancelled) {
          disposeThreeHierarchy(handle.group);
          return;
        }
        if (handleRef.current?.group) {
          mount.remove(handleRef.current.group);
          disposeThreeHierarchy(handleRef.current.group);
        }
        applyVrmLiveCustomization(handle, latestCfgRef.current);
        mount.add(handle.group);
        handleRef.current = handle;
        loadedVariantRef.current = targetAsset.variant;
        onReadyState?.({ loading: false, ready: true, rigKind: 'vrm' });
      })
      .catch(() => {
        if (cancelled) return;
        if (handleRef.current?.group) {
          mount.remove(handleRef.current.group);
          disposeThreeHierarchy(handleRef.current.group);
        }
        const fallback = buildAdultTrainer3D(latestCfgRef.current);
        mount.add(fallback.group);
        handleRef.current = fallback;
        loadedVariantRef.current = null;
        onReadyState?.({ loading: false, ready: true, rigKind: 'local' });
      });

    return () => {
      cancelled = true;
      if (handleRef.current?.group) {
        mount.remove(handleRef.current.group);
        disposeThreeHierarchy(handleRef.current.group);
        handleRef.current = null;
      }
      loadedVariantRef.current = null;
    };
  }, [targetAsset.variant]);

  useEffect(() => {
    const mount = mountRef.current;
    const handle = handleRef.current;
    if (!mount || !handle) return;

    if (handle.modelKind === 'vrm' && loadedVariantRef.current === targetAsset.variant) {
      applyVrmLiveCustomization(handle, characterConfig);
    } else if (handle.modelKind !== 'vrm') {
      mount.remove(handle.group);
      disposeThreeHierarchy(handle.group);
      const next = buildAdultTrainer3D(characterConfig);
      mount.add(next.group);
      handleRef.current = next;
    }
  }, [characterConfig, targetAsset.variant]);

  useFrame((state, dt) => {
    handleRef.current?.update?.(state.clock.elapsedTime, Math.min(0.05, dt), reducedMotion);
  });

  const posX = hasPartner ? -0.66 : 0;
  const rotY = hasPartner ? 0.16 : 0.05;

  return <group ref={mountRef} position={[posX, 0, 0.04]} rotation={[0, rotY, 0]} />;
}

/**
 * Mounts calibrated Draco `.glb` Partner Pokémon (including Shiny & Regional/Special forms)
 * with AnimationMixer / idle sway or grounded Holographic Pedestal fallback.
 */
export function PartnerPokemonR3FModel({
  partnerMeta,
  reducedMotion = false,
  onMetaUpdate,
}) {
  const mountRef = useRef(null);
  const handleRef = useRef(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return undefined;

    if (!partnerMeta?.hasEquippedPartner) {
      onMetaUpdate?.({ loading: false, isTrue3DModel: false, modelKind: 'empty' });
      return undefined;
    }

    let cancelled = false;
    onMetaUpdate?.({ loading: true });

    const mountHandle = (handle) => {
      if (cancelled) {
        disposeThreeHierarchy(handle.group);
        return;
      }
      if (handleRef.current?.group) {
        mount.remove(handleRef.current.group);
        disposeThreeHierarchy(handleRef.current.group);
      }
      mount.add(handle.group);
      handleRef.current = handle;
      onMetaUpdate?.({
        loading: false,
        isTrue3DModel: Boolean(handle.isTrue3DModel),
        modelKind: handle.modelKind || 'hologram-fallback',
      });
    };

    const loadBest = async () => {
      const urls = [partnerMeta.shinyGlbUrl, partnerMeta.configuredGlbUrl].filter(Boolean);
      for (const url of urls) {
        try {
          const glb = await loadPartnerGlbModel(url, {
            targetHeight: partnerMeta.targetHeight,
            maxExtent: partnerMeta.maxExtent,
            hoverY: partnerMeta.hoverY,
          });
          if (glb) return glb;
        } catch {
          // Try next candidate
        }
      }
      return null;
    };

    if (partnerMeta.configuredGlbUrl || partnerMeta.shinyGlbUrl) {
      loadBest()
        .then((glb) => {
          mountHandle(glb || buildHolographicFallbackPartner(partnerMeta));
        })
        .catch(() => {
          mountHandle(buildHolographicFallbackPartner(partnerMeta));
        });
    } else {
      mountHandle(buildHolographicFallbackPartner(partnerMeta));
    }

    return () => {
      cancelled = true;
      if (handleRef.current?.group) {
        mount.remove(handleRef.current.group);
        disposeThreeHierarchy(handleRef.current.group);
        handleRef.current = null;
      }
    };
  }, [partnerMeta]);

  useFrame((state, dt) => {
    handleRef.current?.update?.(state.clock.elapsedTime, Math.min(0.05, dt), reducedMotion);
  });

  return <group ref={mountRef} position={[0.68, 0, 0.14]} rotation={[0, -0.22, 0]} />;
}

/**
 * Studio IBL `<Environment>` + Directional Rim Lighting + Clamped Horizontal `<OrbitControls>`
 * wired to the "Reset View" smooth animation trigger.
 */
export function ShowcaseLightingAndCamera({
  shadowSize = 1024,
  shadows = true,
  partnerAccentHex = '#F59E0B',
  resetTick = 0,
}) {
  const controlsRef = useRef(null);
  const resettingRef = useRef(false);
  const [prevResetTick, setPrevResetTick] = useState(resetTick);

  if (resetTick !== prevResetTick) {
    setPrevResetTick(resetTick);
    if (resetTick > 0) resettingRef.current = true;
  }

  useFrame((state, dt) => {
    if (!resettingRef.current || !controlsRef.current) return;
    const alpha = Math.min(1, dt * 7);
    state.camera.position.lerp(HERO_CAMERA_POS, alpha);
    controlsRef.current.target.lerp(HERO_CAMERA_TARGET, alpha);
    controlsRef.current.update();
    if (
      state.camera.position.distanceTo(HERO_CAMERA_POS) < 0.015 &&
      controlsRef.current.target.distanceTo(HERO_CAMERA_TARGET) < 0.015
    ) {
      resettingRef.current = false;
    }
  });

  return (
    <>
      {/* Studio procedural softbox Environment map (zero external HDR download) */}
      <Environment resolution={128} frames={1}>
        <Lightformer
          form="rect"
          intensity={1.6}
          color="#E2ECFF"
          position={[-2, 3, 4]}
          scale={[6, 4, 1]}
        />
        <Lightformer
          form="ring"
          intensity={1.2}
          color="#20E6F0"
          position={[-3, 2, -2]}
          scale={3}
        />
        <Lightformer
          form="ring"
          intensity={1.2}
          color={partnerAccentHex}
          position={[3, 2, -2]}
          scale={3}
        />
      </Environment>

      <hemisphereLight args={['#D6E4FF', '#121829', 0.62]} />

      {/* Warm Key Light */}
      <directionalLight
        position={[-2.0, 3.8, 3.6]}
        intensity={1.75}
        color="#FFF4E6"
        castShadow={shadows}
        shadow-mapSize={[shadowSize, shadowSize]}
        shadow-camera-near={0.5}
        shadow-camera-far={12}
        shadow-camera-left={-2.2}
        shadow-camera-right={2.2}
        shadow-camera-top={2.6}
        shadow-camera-bottom={-0.4}
        shadow-bias={-0.00035}
      />

      {/* Soft Fill */}
      <directionalLight position={[2.8, 2.0, 2.6]} intensity={0.82} color="#9BBDF5" />

      {/* Cool Cyan Rim Light on Trainer Side */}
      <directionalLight position={[-2.4, 2.4, -2.6]} intensity={1.35} color="#20E6F0" />

      {/* Warm Gold / Purple Ghost Rim Light on Partner Pokémon Side */}
      <directionalLight position={[2.4, 2.2, -2.5]} intensity={1.3} color={partnerAccentHex} />

      {/* Ground shadow receiver plane */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.04, 0]} receiveShadow>
        <circleGeometry args={[3.4, 48]} />
        <shadowMaterial transparent opacity={0.42} />
      </mesh>

      <OrbitControls
        ref={controlsRef}
        enablePan={false}
        enableDamping
        dampingFactor={0.08}
        minDistance={2.2}
        maxDistance={4.8}
        minPolarAngle={Math.PI * 0.34}
        maxPolarAngle={Math.PI * 0.52}
        target={[HERO_CAMERA_TARGET.x, HERO_CAMERA_TARGET.y, HERO_CAMERA_TARGET.z]}
        onStart={() => {
          resettingRef.current = false;
        }}
      />
    </>
  );
}
