import { Component, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { CATCH_BALLS } from '../../catch/catchEngine.js';
import { sampleBallArcPosition } from '../../catch/throwPhysicsEngine.js';
import { resolveArenaPokemon3DDescriptor } from '../../three/arena3d/Arena3DPokemonManager.js';
import { loadPartnerGlbModel } from '../../three/gltfPartnerLoader.js';
import { disposeThreeHierarchy } from '../../three/materialHelpers.js';

class ARWebGLBoundary extends Component {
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

function createSoftShadowTexture() {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.58)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.24)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function ShinySparkles({ active = false, anchorX = 0, targetZ = -1.85 }) {
  const meshRef = useRef(null);
  const count = 24;
  const seeds = useMemo(() => {
    const arr = [];
    for (let i = 0; i < count; i += 1) {
      arr.push({
        angle: (i / count) * Math.PI * 2,
        radius: 0.65 + Math.random() * 0.65,
        y: -0.3 + Math.random() * 1.9,
        speed: 0.8 + Math.random() * 1.2,
      });
    }
    return arr;
  }, []);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useFrame((state) => {
    const inst = meshRef.current;
    if (!inst || !active) return;
    const t = state.clock.elapsedTime;
    for (let i = 0; i < count; i += 1) {
      const s = seeds[i];
      const a = s.angle + t * s.speed;
      dummy.position.set(
        anchorX + Math.cos(a) * s.radius,
        s.y + Math.sin(t * 2 + i) * 0.14,
        targetZ + Math.sin(a) * s.radius * 0.45
      );
      const pulse = 0.03 + Math.abs(Math.sin(t * 4 + i)) * 0.04;
      dummy.scale.setScalar(pulse);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
  });

  if (!active) return null;
  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, count]}>
      <octahedronGeometry args={[1, 0]} />
      <meshBasicMaterial color="#FDE047" transparent opacity={0.92} />
    </instancedMesh>
  );
}

const SCRATCH_SCALE_ONE = new THREE.Vector3(1, 1, 1);
const SCRATCH_SCALE_TARGET = new THREE.Vector3(1, 1, 1);

function AnchoredARPokemon({
  encounter,
  phase,
  activeBerryId,
  anchorX,
  pitchOffsetY = 0,
  targetZ = -1.85,
  pokemonAttacking = false,
  isMobile = false,
  onVisualReadyChange,
}) {
  const groupRef = useRef(null);
  const shadowRef = useRef(null);
  const [glbGroup, setGlbGroup] = useState(null);
  const [texture, setTexture] = useState(null);
  const shadowTex = useMemo(() => createSoftShadowTexture(), []);

  useEffect(() => () => shadowTex?.dispose?.(), [shadowTex]);

  useEffect(() => {
    onVisualReadyChange?.(Boolean(glbGroup || texture));
  }, [glbGroup, texture, onVisualReadyChange]);

  useEffect(() => {
    let cancelled = false;
    let loadedRoot = null;
    setGlbGroup(null);
    setTexture(null);

    if (!encounter) return undefined;

    const desc = resolveArenaPokemon3DDescriptor({
      pokemonId: encounter.pokemon_id,
      speciesId: encounter.species_id || encounter.pokemon_id,
      name: encounter.name,
      displayName: encounter.base_display_name || encounter.display_name,
      types: [encounter.primary_type, encounter.secondary_type].filter(Boolean),
    });

    // Skip heavy GLB 3D downloads on mobile portrait for instant 60fps zero-lag spawns
    if (!isMobile && desc?.glbUrl && !encounter.isShiny) {
      loadPartnerGlbModel(desc.glbUrl, {
        targetHeight: 1.9,
        maxExtent: 2.3,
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

    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin('anonymous');
    const url = encounter.artwork_url || encounter.fallback_artwork_url;
    if (url) {
      loader.load(
        url,
        (tex) => {
          if (cancelled) {
            tex.dispose();
            return;
          }
          tex.colorSpace = THREE.SRGBColorSpace;
          setTexture(tex);
        },
        undefined,
        () => {
          if (encounter.fallback_artwork_url && encounter.fallback_artwork_url !== url) {
            loader.load(encounter.fallback_artwork_url, (fbTex) => {
              if (!cancelled) {
                fbTex.colorSpace = THREE.SRGBColorSpace;
                setTexture(fbTex);
              }
            });
          }
        }
      );
    }

    return () => {
      cancelled = true;
      if (loadedRoot) disposeThreeHierarchy(loadedRoot);
    };
  }, [encounter?.encounterUid, encounter?.pokemon_id, encounter?.isShiny, isMobile]);

  useFrame((state, delta) => {
    const grp = groupRef.current;
    if (!grp) return;
    const t = state.clock.elapsedTime;

    if (phase === 'absorbing' || phase === 'shaking' || phase === 'caught') {
      const targetScale = phase === 'absorbing' ? 0.02 : 0.001;
      SCRATCH_SCALE_TARGET.setScalar(targetScale);
      grp.scale.lerp(SCRATCH_SCALE_TARGET, Math.min(1, delta * 9));
      grp.position.x = THREE.MathUtils.lerp(grp.position.x, anchorX, Math.min(1, delta * 8));
      grp.position.y = THREE.MathUtils.lerp(grp.position.y, 0.2, Math.min(1, delta * 8));
      if (shadowRef.current) shadowRef.current.visible = false;
      return;
    }

    if (shadowRef.current) shadowRef.current.visible = true;
    grp.scale.lerp(SCRATCH_SCALE_ONE, Math.min(1, delta * 7));

    const speedMult = activeBerryId === 'nanab-berry' ? 0.45 : 1.0;
    const sway = encounter?.status === 'Aggressive' && activeBerryId !== 'nanab-berry' ? 0.16 : 0.06;
    const targetX = anchorX + Math.sin(t * 1.4 * speedMult) * sway;
    const attackHop = pokemonAttacking ? Math.abs(Math.sin(t * 14)) * 0.42 : 0;
    const attackLungeZ = pokemonAttacking ? 0.28 : 0;
    grp.position.x = THREE.MathUtils.lerp(grp.position.x, targetX, Math.min(1, delta * 10));
    grp.position.y = -0.62 + pitchOffsetY + Math.abs(Math.sin(t * 2.0 * speedMult)) * 0.09 + attackHop;
    grp.position.z = THREE.MathUtils.lerp(grp.position.z, targetZ + attackLungeZ, Math.min(1, delta * 10));
    grp.rotation.y = Math.sin(t * 0.85 * speedMult) * 0.2;
  });

  if (!encounter) return null;

  return (
    <group>
      {/* Translucent AR Ground Contact Shadow Disc beneath feet */}
      <mesh
        ref={shadowRef}
        position={[anchorX, -0.64 + pitchOffsetY, targetZ - 0.03]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <planeGeometry args={[2.1, 2.1]} />
        <meshBasicMaterial
          map={shadowTex || undefined}
          color={shadowTex ? '#FFFFFF' : '#000000'}
          transparent
          opacity={shadowTex ? 0.82 : 0.34}
          depthWrite={false}
        />
      </mesh>

      <group ref={groupRef} position={[anchorX, -0.62 + pitchOffsetY, targetZ]}>
        {glbGroup ? (
          <primitive object={glbGroup} />
        ) : texture ? (
          <mesh position={[0, 1.0, 0]}>
            <planeGeometry args={[2.0, 2.0]} />
            <meshBasicMaterial map={texture} transparent alphaTest={0.05} />
          </mesh>
        ) : null}
      </group>
    </group>
  );
}

function ARTargetRings({
  ringColor = '#4ADE80',
  phase,
  activeBerryId,
  ringRatioRef,
  anchorX,
  pitchOffsetY = 0,
  targetZ = -1.85,
  pokemonAttacking = false,
  isMobile = false,
}) {
  const outerRingRef = useRef(null);
  const frameRef = useRef(null);
  const outerRadius = isMobile ? 0.72 : 0.96;
  const innerRadius = isMobile ? 0.65 : 0.88;
  const segs = isMobile ? 36 : 56;

  useFrame((state, delta) => {
    const hide = phase === 'absorbing' || phase === 'shaking' || phase === 'caught' || pokemonAttacking;
    if (outerRingRef.current) outerRingRef.current.visible = !hide;
    if (frameRef.current) frameRef.current.visible = !hide;
    if (hide) return;

    const speed = activeBerryId === 'nanab-berry' ? 0.3 : 0.58;
    const cycle = (state.clock.elapsedTime * speed) % 1;
    const ratio = 1.0 - cycle * 0.82; // shrinks smoothly 1.00 -> 0.18 so <= 0.30 EXCELLENT is cleanly reachable
    if (ringRatioRef) ringRatioRef.current = ratio;

    if (outerRingRef.current) {
      outerRingRef.current.scale.setScalar(ratio);
      outerRingRef.current.position.x = THREE.MathUtils.lerp(
        outerRingRef.current.position.x,
        anchorX,
        Math.min(1, delta * 10)
      );
    }
    if (frameRef.current) {
      frameRef.current.position.x = THREE.MathUtils.lerp(
        frameRef.current.position.x,
        anchorX,
        Math.min(1, delta * 10)
      );
    }
  });

  return (
    <group position={[0, 0.32 + pitchOffsetY, targetZ + 0.22]}>
      <mesh ref={frameRef} position={[anchorX, 0, 0]}>
        <ringGeometry args={[outerRadius - 0.04, outerRadius, segs]} />
        <meshBasicMaterial color="#FFFFFF" transparent opacity={0.68} side={THREE.DoubleSide} />
      </mesh>
      <mesh ref={outerRingRef} position={[anchorX, 0, 0.03]}>
        <ringGeometry args={[innerRadius - 0.05, innerRadius, segs]} />
        <meshBasicMaterial color={ringColor} transparent opacity={0.92} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

function ARPokeball3D({
  ballId = 'poke-ball',
  phase,
  throwVector,
  grabState,
  shakeStep,
  anchorX = 0,
  targetZ = -1.85,
  onImpact,
}) {
  const ballRef = useRef(null);
  const trailRef = useRef(null);
  const spinAuraRef = useRef(null);
  const absorbFlashRef = useRef(null);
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
    const spinCharge = Number(grabState?.spinCharge || 0);
    const isGrabbing = Boolean(grabState?.grabbing);
    const isSpinningCharged = Math.abs(spinCharge) >= 0.35;

    if (absorbFlashRef.current) {
      absorbFlashRef.current.visible = phase === 'absorbing';
      if (phase === 'absorbing') {
        const s = 1.0 + Math.sin(t * 28) * 0.35;
        absorbFlashRef.current.scale.setScalar(s);
      }
    }

    if (spinAuraRef.current) {
      const showAura =
        (phase === 'aiming' && isGrabbing && isSpinningCharged) ||
        (phase === 'throwing' && Boolean(throwVector?.isCurveball));
      spinAuraRef.current.visible = showAura;
      if (showAura) {
        spinAuraRef.current.rotation.z += delta * (spinCharge >= 0 ? -14 : 14);
        const pulse = 1.0 + Math.sin(t * 18) * 0.12;
        spinAuraRef.current.scale.setScalar(pulse);
      }
    }

    if (phase === 'aiming' || phase === 'broke-free') {
      ball.visible = true;
      if (isGrabbing && phase === 'aiming') {
        const gx = Math.max(-1.6, Math.min(1.6, Number(grabState?.offsetX || 0)));
        const gy = Math.max(-0.55, Math.min(1.35, Number(grabState?.offsetY || 0)));
        ball.position.lerp(new THREE.Vector3(gx, -1.28 + gy, 2.35), Math.min(1, delta * 24));
        ball.rotation.y += delta * (isSpinningCharged ? spinCharge * 24 : 2.5);
        ball.rotation.z += delta * (isSpinningCharged ? spinCharge * 12 : 0);
        ball.scale.setScalar(1.06);
      } else {
        ball.position.lerp(new THREE.Vector3(0, -1.52 + Math.sin(t * 2.5) * 0.04, 2.35), Math.min(1, delta * 12));
        ball.rotation.set(0.15, Math.sin(t * 1.1) * 0.25, 0);
        ball.scale.setScalar(1.0);
      }
      if (trailRef.current) trailRef.current.visible = false;
      return;
    }

    if (phase === 'throwing') {
      ball.visible = true;
      if (trailRef.current) trailRef.current.visible = true;
      const flightSpeed = throwVector?.outcome === 'short' ? 1.85 : 1.48;
      progressRef.current = Math.min(1, progressRef.current + delta * flightSpeed);
      const u = progressRef.current;

      const pt = sampleBallArcPosition(u, throwVector);
      ball.position.set(pt.x, pt.y, pt.z);
      ball.rotation.x -= delta * 15;
      ball.rotation.y += delta * (Number(throwVector?.lateralCurve || 0) * 14);
      ball.rotation.z += delta * (throwVector?.isCurveball ? 12 : 4);
      ball.scale.setScalar(THREE.MathUtils.lerp(1.0, 0.68, u));

      if (u >= 1 && !impactedRef.current) {
        impactedRef.current = true;
        onImpact?.(throwVector);
      }
      return;
    }

    if (phase === 'missed') {
      if (trailRef.current) trailRef.current.visible = false;
      const driftX = Number(throwVector?.landX || 0) + (Number(throwVector?.landX || 0) >= 0 ? 1.1 : -1.1);
      ball.position.lerp(new THREE.Vector3(driftX, -1.45, Number(throwVector?.zTarget ?? targetZ) - 0.5), Math.min(1, delta * 6));
      ball.rotation.x -= delta * 8;
      ball.scale.setScalar(0.58);
      return;
    }

    if (phase === 'absorbing') {
      if (trailRef.current) trailRef.current.visible = false;
      ball.position.lerp(new THREE.Vector3(anchorX, -0.25, targetZ + 0.1), Math.min(1, delta * 8));
      ball.rotation.x = THREE.MathUtils.lerp(ball.rotation.x, 0, Math.min(1, delta * 8));
      ball.scale.setScalar(0.74);
      return;
    }

    if (phase === 'shaking') {
      if (trailRef.current) trailRef.current.visible = false;
      ball.position.lerp(new THREE.Vector3(anchorX, -0.48, targetZ + 0.1), Math.min(1, delta * 9));
      const wobble = shakeStep > 0 ? Math.sin(t * 17) * 0.44 : 0;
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
      <mesh>
        <sphereGeometry args={[0.34, 28, 20, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color={ballMeta.topColor} metalness={0.35} roughness={0.22} />
      </mesh>
      <mesh>
        <sphereGeometry args={[0.34, 28, 20, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2]} />
        <meshStandardMaterial color={ballMeta.bottomColor} metalness={0.18} roughness={0.28} />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.335, 0.032, 12, 36]} />
        <meshStandardMaterial color={ballMeta.bandColor} metalness={0.45} roughness={0.35} />
      </mesh>
      <mesh position={[0, 0, 0.32]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.095, 0.095, 0.05, 20]} />
        <meshStandardMaterial color="#111827" metalness={0.5} roughness={0.3} />
      </mesh>
      <mesh position={[0, 0, 0.345]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.06, 0.06, 0.03, 20]} />
        <meshStandardMaterial
          color="#FFFFFF"
          emissive={phase === 'caught' ? '#4ADE80' : ballMeta.accentHex}
          emissiveIntensity={phase === 'shaking' || phase === 'caught' ? 1.45 : 0.35}
        />
      </mesh>
      {/* Curveball Spin Aura Ring */}
      <mesh ref={spinAuraRef} visible={false}>
        <torusGeometry args={[0.48, 0.035, 10, 32]} />
        <meshBasicMaterial color="#FDE047" transparent opacity={0.85} />
      </mesh>
      {/* Red Capture Absorption Energy Flash */}
      <mesh ref={absorbFlashRef} visible={false}>
        <sphereGeometry args={[0.55, 20, 16]} />
        <meshBasicMaterial color="#F43F5E" transparent opacity={0.55} />
      </mesh>
      <mesh ref={trailRef} visible={false} position={[0, -0.1, 0.52]} rotation={[Math.PI / 2, 0, 0]}>
        <coneGeometry args={[0.26, 0.95, 16, 1, true]} />
        <meshBasicMaterial
          color={throwVector?.isCurveball ? '#FDE047' : ballMeta.accentHex}
          transparent
          opacity={0.42}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  );
}

export default function PokemonCatchARStage({
  encounter,
  phase,
  selectedBallId,
  activeBerryId,
  ringColor,
  ringRatioRef,
  throwVector,
  grabState,
  shakeStep,
  angularOffsetDeg = 0,
  pitchDeg = 0,
  pokemonAttacking = false,
  onBallImpact,
}) {
  const [isMobile] = useState(() => (typeof window !== 'undefined' ? window.innerWidth < 768 : false));
  const [threeSpriteReady, setThreeSpriteReady] = useState(false);

  // Map angular compass delta [-42°, +42°] smoothly into camera horizontal world space
  const isInView = Math.abs(angularOffsetDeg) <= 44;
  const anchorX = Math.max(-3.6, Math.min(3.6, (angularOffsetDeg / 30) * 2.1));
  const pitchOffsetY = Math.max(-0.55, Math.min(0.55, (pitchDeg / 45) * 0.45));
  const targetZ = Number(encounter?.zTarget ?? -1.85);
  const hidePokemon = phase === 'absorbing' || phase === 'shaking' || phase === 'caught';
  const fallbackImgUrl = encounter?.artwork_url || encounter?.fallback_artwork_url || null;

  return (
    <div className="relative w-full h-full pointer-events-none">
      {/* Instant crisp sprite fallback while WebGL/texture loads or if CORS blocks Three.js TextureLoader */}
      {isInView && encounter && !hidePokemon && !threeSpriteReady && fallbackImgUrl && (
        <div
          data-testid="catch-instant-sprite"
          className="pointer-events-none absolute inset-0 flex items-center justify-center z-[5]"
        >
          <img
            src={fallbackImgUrl}
            alt={encounter.display_name || 'Wild Pokémon'}
            className="w-40 h-40 sm:w-52 sm:h-52 object-contain drop-shadow-[0_14px_28px_rgba(0,0,0,0.85)] animate-bounce"
            style={{ animationDuration: '2.8s' }}
          />
        </div>
      )}

      <ARWebGLBoundary
        fallback={
          isInView && encounter && !hidePokemon && fallbackImgUrl ? (
            <div className="w-full h-full flex items-center justify-center">
              <img
                src={fallbackImgUrl}
                alt={encounter.display_name}
                className="w-44 h-44 sm:w-56 sm:h-56 object-contain drop-shadow-[0_14px_30px_rgba(0,0,0,0.8)]"
              />
            </div>
          ) : null
        }
      >
        <Canvas
          camera={{ position: [0, 0.32, isMobile ? 4.8 : 4.4], fov: isMobile ? 50 : 46 }}
          gl={{
            alpha: true,
            antialias: !isMobile,
            powerPreference: 'default',
            failIfMajorPerformanceCaveat: false,
          }}
          style={{ background: 'transparent' }}
          dpr={isMobile ? [1, 1.25] : [1, 1.5]}
        >
          <ambientLight intensity={1.35} color="#FFFFFF" />
          <directionalLight position={[4, 7, 5]} intensity={1.45} color="#FFFBEB" />
          {!isMobile && <hemisphereLight args={['#E0F2FE', '#1E293B', 0.6]} />}

          <Suspense fallback={null}>
            {isInView && encounter && (
              <>
                <ShinySparkles active={Boolean(encounter.isShiny)} anchorX={anchorX} targetZ={targetZ} />
                <ARTargetRings
                  ringColor={ringColor}
                  phase={phase}
                  activeBerryId={activeBerryId}
                  ringRatioRef={ringRatioRef}
                  anchorX={anchorX}
                  pitchOffsetY={pitchOffsetY}
                  targetZ={targetZ}
                  pokemonAttacking={pokemonAttacking}
                  isMobile={isMobile}
                />
                <AnchoredARPokemon
                  encounter={encounter}
                  phase={phase}
                  activeBerryId={activeBerryId}
                  anchorX={anchorX}
                  pitchOffsetY={pitchOffsetY}
                  targetZ={targetZ}
                  pokemonAttacking={pokemonAttacking}
                  isMobile={isMobile}
                  onVisualReadyChange={setThreeSpriteReady}
                />
              </>
            )}

            <ARPokeball3D
              ballId={selectedBallId}
              phase={phase}
              throwVector={throwVector}
              grabState={grabState}
              shakeStep={shakeStep}
              anchorX={isInView ? anchorX : 0}
              targetZ={targetZ}
              onImpact={onBallImpact}
            />
          </Suspense>
        </Canvas>
      </ARWebGLBoundary>
    </div>
  );
}
