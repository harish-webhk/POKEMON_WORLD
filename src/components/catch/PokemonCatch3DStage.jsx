import { Component, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { CATCH_BALLS } from '../../catch/catchEngine.js';
import { resolveArenaPokemon3DDescriptor } from '../../three/arena3d/Arena3DPokemonManager.js';
import { loadPartnerGlbModel } from '../../three/gltfPartnerLoader.js';
import { disposeThreeHierarchy } from '../../three/materialHelpers.js';

class WebGLBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (this.state.failed) return this.props.fallback || null;
    return this.props.children;
  }
}

function BiomeParticles({ color = '#BBF7D0', mode = 'float' }) {
  const meshRef = useRef(null);
  const count = 42;
  const seeds = useMemo(() => {
    const arr = [];
    for (let i = 0; i < count; i += 1) {
      arr.push({
        x: (Math.random() - 0.5) * 14,
        y: Math.random() * 5.2 - 0.6,
        z: -2 - Math.random() * 8,
        speed: 0.25 + Math.random() * 0.55,
        phase: Math.random() * Math.PI * 2,
        scale: 0.035 + Math.random() * 0.045,
      });
    }
    return arr;
  }, []);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useFrame((state, delta) => {
    const inst = meshRef.current;
    if (!inst) return;
    const t = state.clock.elapsedTime;
    for (let i = 0; i < count; i += 1) {
      const s = seeds[i];
      if (mode === 'rise') {
        s.y += delta * s.speed * 1.1;
        if (s.y > 4.6) s.y = -0.8;
      } else if (mode === 'snow') {
        s.y -= delta * s.speed * 0.85;
        if (s.y < -0.8) s.y = 4.6;
      } else {
        s.y += Math.sin(t * s.speed + s.phase) * delta * 0.25;
      }
      dummy.position.set(s.x + Math.sin(t * 0.6 + s.phase) * 0.35, s.y, s.z);
      dummy.scale.setScalar(s.scale);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, count]}>
      <sphereGeometry args={[1, 8, 8]} />
      <meshBasicMaterial color={color} transparent opacity={0.7} />
    </instancedMesh>
  );
}

function WildPokemon3DEntity({ encounter, phase, activeBerryId }) {
  const groupRef = useRef(null);
  const [glbGroup, setGlbGroup] = useState(null);
  const [texture, setTexture] = useState(null);

  useEffect(() => {
    let cancelled = false;
    let loadedRoot = null;
    setGlbGroup(null);

    const desc = resolveArenaPokemon3DDescriptor({
      pokemonId: encounter?.pokemon_id,
      speciesId: encounter?.species_id || encounter?.pokemon_id,
      name: encounter?.name,
      displayName: encounter?.display_name,
      types: [encounter?.primary_type, encounter?.secondary_type].filter(Boolean),
    });

    if (desc?.glbUrl) {
      loadPartnerGlbModel(desc.glbUrl, {
        targetHeight: 1.95,
        maxExtent: 2.35,
        hoverY: 0.02,
      })
        .then((res) => {
          if (cancelled) {
            if (res?.group) disposeThreeHierarchy(res.group);
            return;
          }
          loadedRoot = res?.group || null;
          setGlbGroup(loadedRoot);
        })
        .catch(() => {
          if (!cancelled) setGlbGroup(null);
        });
    }

    // Load official artwork as crisp fallback plane while GLB loads (or if species has no GLB)
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin('anonymous');
    if (encounter?.artwork_url) {
      loader.load(
        encounter.artwork_url,
        (tex) => {
          if (cancelled) {
            tex.dispose();
            return;
          }
          tex.colorSpace = THREE.SRGBColorSpace;
          setTexture(tex);
        },
        undefined,
        () => {}
      );
    }

    return () => {
      cancelled = true;
      if (loadedRoot) disposeThreeHierarchy(loadedRoot);
    };
  }, [encounter?.encounterUid, encounter?.pokemon_id, encounter?.artwork_url]);

  useFrame((state, delta) => {
    const grp = groupRef.current;
    if (!grp) return;
    const t = state.clock.elapsedTime;

    if (phase === 'absorbing' || phase === 'shaking' || phase === 'caught') {
      const targetScale = phase === 'absorbing' ? 0.02 : 0.001;
      grp.scale.lerp(new THREE.Vector3(targetScale, targetScale, targetScale), Math.min(1, delta * 9));
      grp.position.y = THREE.MathUtils.lerp(grp.position.y, 0.35, Math.min(1, delta * 8));
      return;
    }

    grp.scale.lerp(new THREE.Vector3(1, 1, 1), Math.min(1, delta * 7));
    const speedMult = activeBerryId === 'nanab-berry' ? 0.45 : 1.0;
    const swayAmp = encounter?.status === 'Aggressive' && activeBerryId !== 'nanab-berry' ? 0.24 : 0.09;
    grp.position.x = Math.sin(t * 1.45 * speedMult) * swayAmp;
    grp.position.y = -0.58 + Math.abs(Math.sin(t * 2.1 * speedMult)) * 0.1;
    grp.rotation.y = Math.sin(t * 0.9 * speedMult) * 0.18;
  });

  return (
    <group ref={groupRef} position={[0, -0.58, -1.65]}>
      {glbGroup ? (
        <primitive object={glbGroup} />
      ) : texture ? (
        <mesh position={[0, 1.02, 0]}>
          <planeGeometry args={[2.05, 2.05]} />
          <meshBasicMaterial map={texture} transparent alphaTest={0.05} />
        </mesh>
      ) : null}
    </group>
  );
}

function TargetRings3D({ ringColor = '#4ADE80', phase, activeBerryId, ringRatioRef }) {
  const outerRingRef = useRef(null);
  const pulseRef = useRef(null);

  useFrame((state) => {
    if (phase === 'absorbing' || phase === 'shaking' || phase === 'caught') {
      if (outerRingRef.current) outerRingRef.current.visible = false;
      if (pulseRef.current) pulseRef.current.visible = false;
      return;
    }
    if (outerRingRef.current) outerRingRef.current.visible = true;
    if (pulseRef.current) pulseRef.current.visible = true;

    const speed = activeBerryId === 'nanab-berry' ? 0.32 : 0.62;
    const cycle = (state.clock.elapsedTime * speed) % 1;
    // Shrinks smoothly from 1.0 down to 0.24
    const ratio = 1.0 - cycle * 0.76;
    if (ringRatioRef) ringRatioRef.current = ratio;

    if (outerRingRef.current) {
      outerRingRef.current.scale.setScalar(ratio);
    }
    if (pulseRef.current) {
      pulseRef.current.rotation.z = state.clock.elapsedTime * 0.45;
    }
  });

  return (
    <group position={[0, 0.35, -1.45]}>
      {/* Ground pedestal glow ring */}
      <mesh position={[0, -0.92, -0.15]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.92, 1.06, 48]} />
        <meshBasicMaterial color="#E2E8F0" transparent opacity={0.55} side={THREE.DoubleSide} />
      </mesh>

      {/* Fixed outer white target frame */}
      <mesh ref={pulseRef}>
        <ringGeometry args={[1.14, 1.21, 64]} />
        <meshBasicMaterial color="#FFFFFF" transparent opacity={0.62} side={THREE.DoubleSide} />
      </mesh>

      {/* Continuously shrinking accuracy catch ring */}
      <mesh ref={outerRingRef} position={[0, 0, 0.03]}>
        <ringGeometry args={[1.05, 1.15, 64]} />
        <meshBasicMaterial color={ringColor} transparent opacity={0.94} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

function Pokeball3D({
  ballId = 'poke-ball',
  phase,
  throwVector,
  shakeStep,
  onImpact,
}) {
  const ballRef = useRef(null);
  const trailRef = useRef(null);
  const progressRef = useRef(0);
  const impactedRef = useRef(false);

  const ballMeta = useMemo(
    () => CATCH_BALLS.find((b) => b.id === ballId) || CATCH_BALLS[0],
    [ballId]
  );

  useEffect(() => {
    if (phase === 'throwing') {
      progressRef.current = 0;
      impactedRef.current = false;
    }
  }, [phase, throwVector]);

  useFrame((state, delta) => {
    const ball = ballRef.current;
    if (!ball) return;
    const t = state.clock.elapsedTime;

    if (phase === 'aiming' || phase === 'broke-free') {
      ball.visible = true;
      ball.position.set(0, -1.52 + Math.sin(t * 2.6) * 0.04, 2.35);
      ball.rotation.set(0.15, Math.sin(t * 1.2) * 0.25, 0);
      ball.scale.setScalar(1.0);
      if (trailRef.current) trailRef.current.visible = false;
      return;
    }

    if (phase === 'throwing') {
      ball.visible = true;
      if (trailRef.current) trailRef.current.visible = true;
      progressRef.current = Math.min(1, progressRef.current + delta * 1.48);
      const u = progressRef.current;
      const aimX = Number(throwVector?.aimX || 0) * 0.55;
      const arcBoost = Number(throwVector?.power || 1) * 1.55;

      const x = THREE.MathUtils.lerp(0, aimX, u);
      const z = THREE.MathUtils.lerp(2.35, -1.55, u);
      const y = THREE.MathUtils.lerp(-1.5, 0.28, u) + Math.sin(u * Math.PI) * arcBoost;

      ball.position.set(x, y, z);
      ball.rotation.x -= delta * 13;
      ball.rotation.z += delta * (aimX * 4 + 3.5);
      ball.scale.setScalar(THREE.MathUtils.lerp(1.0, 0.72, u));

      if (u >= 1 && !impactedRef.current) {
        impactedRef.current = true;
        onImpact?.();
      }
      return;
    }

    if (phase === 'absorbing') {
      if (trailRef.current) trailRef.current.visible = false;
      ball.position.lerp(new THREE.Vector3(0, -0.35, -1.55), Math.min(1, delta * 7));
      ball.rotation.x = THREE.MathUtils.lerp(ball.rotation.x, 0, Math.min(1, delta * 8));
      ball.rotation.y = THREE.MathUtils.lerp(ball.rotation.y, 0, Math.min(1, delta * 8));
      ball.scale.setScalar(0.74);
      return;
    }

    if (phase === 'shaking') {
      if (trailRef.current) trailRef.current.visible = false;
      ball.position.lerp(new THREE.Vector3(0, -0.45, -1.55), Math.min(1, delta * 9));
      const wobble = shakeStep > 0 ? Math.sin(t * 16) * 0.42 : 0;
      ball.rotation.set(0.08, 0, wobble);
      ball.scale.setScalar(0.76);
      return;
    }

    if (phase === 'caught') {
      if (trailRef.current) trailRef.current.visible = false;
      ball.position.set(-1.35, -0.68, -0.6);
      ball.rotation.set(0.1, 0.45, 0);
      ball.scale.setScalar(0.84);
    }
  });

  return (
    <group ref={ballRef} position={[0, -1.52, 2.35]}>
      {/* Top Hemisphere */}
      <mesh>
        <sphereGeometry args={[0.34, 28, 20, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color={ballMeta.topColor} metalness={0.35} roughness={0.22} />
      </mesh>
      {/* Bottom White Hemisphere */}
      <mesh>
        <sphereGeometry args={[0.34, 28, 20, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2]} />
        <meshStandardMaterial color={ballMeta.bottomColor} metalness={0.18} roughness={0.28} />
      </mesh>
      {/* Center Black Band */}
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.335, 0.032, 12, 36]} />
        <meshStandardMaterial color={ballMeta.bandColor} metalness={0.45} roughness={0.35} />
      </mesh>
      {/* Center Button */}
      <mesh position={[0, 0, 0.32]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.095, 0.095, 0.05, 20]} />
        <meshStandardMaterial color="#111827" metalness={0.5} roughness={0.3} />
      </mesh>
      <mesh position={[0, 0, 0.345]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.06, 0.06, 0.03, 20]} />
        <meshStandardMaterial
          color="#FFFFFF"
          emissive={phase === 'caught' ? '#4ADE80' : ballMeta.accentHex}
          emissiveIntensity={phase === 'shaking' || phase === 'caught' ? 1.4 : 0.35}
        />
      </mesh>

      {/* Motion Streak Glow Cone during throw */}
      <mesh ref={trailRef} visible={false} position={[0, -0.1, 0.52]} rotation={[Math.PI / 2, 0, 0]}>
        <coneGeometry args={[0.26, 0.95, 16, 1, true]} />
        <meshBasicMaterial
          color={ballMeta.accentHex}
          transparent
          opacity={0.34}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  );
}

export default function PokemonCatch3DStage({
  biome,
  encounter,
  phase,
  selectedBallId,
  activeBerryId,
  ringColor,
  ringRatioRef,
  throwVector,
  shakeStep,
  onBallImpact,
}) {
  const particleMode =
    biome?.id === 'mount-ember'
      ? 'rise'
      : biome?.id === 'frostpeak-cavern'
        ? 'snow'
        : 'float';

  return (
    <div className="relative w-full h-full">
      {/* Lush Biome Environment Layer */}
      <img
        src={biome?.backdropImage || '/images/card-pokemon-catch.jpg'}
        alt={biome?.name || 'Expedition Zone'}
        className="absolute inset-0 w-full h-full object-cover object-center scale-[1.03] transition-all duration-700 select-none pointer-events-none"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at 50% 48%, rgba(8,14,26,0.12) 0%, rgba(8,14,26,0.46) 72%, rgba(6,10,18,0.82) 100%)',
        }}
      />

      {/* Transparent 3D WebGL Catch Canvas */}
      <div className="relative z-10 w-full h-full">
        <WebGLBoundary
          fallback={
            <div className="w-full h-full flex items-center justify-center">
              <img
                src={encounter?.artwork_url}
                alt={encounter?.display_name}
                className="w-56 h-56 object-contain drop-shadow-[0_12px_32px_rgba(0,0,0,0.8)]"
              />
            </div>
          }
        >
          <Canvas
            camera={{ position: [0, 0.35, 4.4], fov: 44 }}
            gl={{ alpha: true, antialias: true }}
            dpr={[1, 2]}
          >
            <ambientLight intensity={1.15} color={biome?.ambientColor || '#FFFFFF'} />
            <directionalLight position={[4, 7, 5]} intensity={1.6} color={biome?.sunColor || '#FEF08A'} />
            <pointLight position={[-3, 2, 2]} intensity={0.85} color={ringColor || '#38BDF8'} />

            <Suspense fallback={null}>
              <BiomeParticles color={biome?.ambientColor || '#BBF7D0'} mode={particleMode} />
              <TargetRings3D
                ringColor={ringColor}
                phase={phase}
                activeBerryId={activeBerryId}
                ringRatioRef={ringRatioRef}
              />
              <WildPokemon3DEntity
                encounter={encounter}
                phase={phase}
                activeBerryId={activeBerryId}
              />
              <Pokeball3D
                ballId={selectedBallId}
                phase={phase}
                throwVector={throwVector}
                shakeStep={shakeStep}
                onImpact={onBallImpact}
              />
            </Suspense>
          </Canvas>
        </WebGLBoundary>
      </div>
    </div>
  );
}
