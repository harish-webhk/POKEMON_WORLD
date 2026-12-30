import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Environment, Lightformer, OrbitControls } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Loader2, RotateCcw, Sparkles, ZoomIn, ZoomOut } from 'lucide-react';
import * as THREE from 'three';
import { TYPE_STYLES } from '../../data/pokemonMeta.js';
import { buildHybridPokemon3DModel } from '../../three/fusion/HybridPokemon3DBuilder.js';
import { HolographicPedestal } from '../showcase/R3FShowcaseElements.jsx';

export interface FusionHybrid3DStageProps {
  primary: any;
  secondary: any;
  fusion: any;
  isCompleted?: boolean;
  onModelReady?: (info: { isTrue3DModel: boolean; genomeLabel: string }) => void;
  onCaptureSnapshot?: (dataUrl: string) => void;
}

function checkWebGLAvailable(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  try {
    const c = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
        (c.getContext('webgl2') || c.getContext('webgl') || c.getContext('experimental-webgl'))
    );
  } catch {
    return false;
  }
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  try {
    return Boolean(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch {
    return false;
  }
}

function AmbientReactorParticles({
  primaryHex,
  secondaryHex,
  reducedMotion,
}: {
  primaryHex: string;
  secondaryHex: string;
  reducedMotion: boolean;
}) {
  const groupRef = useRef<THREE.Group | null>(null);
  const particles = useMemo(
    () =>
      Array.from({ length: 24 }, (_, idx) => ({
        angle: (idx / 24) * Math.PI * 2,
        radius: 0.72 + (idx % 5) * 0.12,
        y: 0.15 + (idx % 6) * 0.28,
        speed: 0.35 + (idx % 4) * 0.12,
        size: 0.018 + (idx % 3) * 0.008,
        color: idx % 2 === 0 ? primaryHex : secondaryHex,
      })),
    [primaryHex, secondaryHex]
  );

  useFrame((state) => {
    if (reducedMotion || !groupRef.current) return;
    groupRef.current.rotation.y = state.clock.elapsedTime * 0.25;
  });

  return (
    <group ref={groupRef}>
      {particles.map((p, i) => (
        <mesh
          key={i}
          position={[Math.cos(p.angle) * p.radius, p.y, Math.sin(p.angle) * p.radius]}
        >
          <sphereGeometry args={[p.size, 8, 8]} />
          <meshBasicMaterial color={p.color} transparent opacity={0.75} />
        </mesh>
      ))}
    </group>
  );
}

function HybridCreatureScene({
  primary,
  secondary,
  fusion,
  isCompleted,
  zoomDistance,
  resetTick,
  reducedMotion,
  onLoaded,
  onCaptureSnapshot,
}: {
  primary: any;
  secondary: any;
  fusion: any;
  isCompleted: boolean;
  zoomDistance: number;
  resetTick: number;
  reducedMotion: boolean;
  onLoaded: (info: { isTrue3DModel: boolean; genomeLabel: string }) => void;
  onCaptureSnapshot?: (dataUrl: string) => void;
}) {
  const [modelHandle, setModelHandle] = useState<any | null>(null);
  const revealScaleRef = useRef(0.55);
  const containerRef = useRef<THREE.Group | null>(null);
  const controlsRef = useRef<any | null>(null);
  const snapshotFramesRef = useRef(0);
  const snapshotTakenRef = useRef(false);
  const { gl, camera } = useThree();

  const primaryHex = TYPE_STYLES[fusion?.primary_type]?.hex || '#C084FC';
  const secondaryHex = TYPE_STYLES[fusion?.secondary_type || fusion?.primary_type]?.hex || '#22D3EE';

  useEffect(() => {
    let cancelled = false;
    let activeHandle: any = null;
    snapshotTakenRef.current = false;
    snapshotFramesRef.current = 0;
    revealScaleRef.current = isCompleted ? 0.52 : 0.85;

    buildHybridPokemon3DModel({ primary, secondary, fusion }).then((handle) => {
      if (cancelled) {
        handle?.dispose?.();
        return;
      }
      activeHandle = handle;
      setModelHandle(handle);
      onLoaded({
        isTrue3DModel: Boolean(handle?.isTrue3DModel),
        genomeLabel: handle?.profile?.label || 'Hybrid Genome',
      });
    });

    return () => {
      cancelled = true;
      if (activeHandle?.dispose) activeHandle.dispose();
    };
  }, [
    primary?.id,
    primary?.name,
    secondary?.id,
    secondary?.name,
    fusion?.uid,
  ]);

  // Apply camera zoom & reset cleanly
  useEffect(() => {
    camera.position.set(0.18, 1.18, zoomDistance);
    if (controlsRef.current) {
      controlsRef.current.target.set(0, 0.92, 0);
      controlsRef.current.update();
    }
  }, [zoomDistance, resetTick, camera]);

  useFrame((state, dt) => {
    const safeDt = Math.min(0.05, dt);
    if (modelHandle?.update) {
      modelHandle.update(state.clock.elapsedTime, safeDt, reducedMotion);
    }

    // Smooth dramatic reveal scale-up when hybrid materializes
    if (containerRef.current && revealScaleRef.current < 1) {
      revealScaleRef.current = Math.min(1, revealScaleRef.current + safeDt * 2.4);
      const eased = 1 - Math.pow(1 - revealScaleRef.current, 3);
      containerRef.current.scale.setScalar(0.55 + 0.45 * eased);
    }

    // Capture a crisp high-res PNG render once the 3D hybrid is fully revealed
    if (
      isCompleted &&
      modelHandle &&
      !snapshotTakenRef.current &&
      revealScaleRef.current >= 0.99 &&
      onCaptureSnapshot
    ) {
      snapshotFramesRef.current += 1;
      if (snapshotFramesRef.current >= 6) {
        snapshotTakenRef.current = true;
        try {
          const dataUrl = gl.domElement.toDataURL('image/png');
          if (dataUrl && dataUrl.length > 500) {
            onCaptureSnapshot(dataUrl);
          }
        } catch {
          // Non-blocking canvas read error
        }
      }
    }
  });

  return (
    <>
      <ambientLight intensity={0.62} color="#E2E8F0" />
      <directionalLight
        position={[1.8, 3.8, 3.4]}
        intensity={1.7}
        color="#FFFFFF"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
      />
      {/* Left Dock A Purple Rim Light */}
      <pointLight position={[-2.8, 1.9, -0.8]} intensity={3.2} color="#C084FC" distance={7.5} />
      {/* Right Dock B Cyan Rim Light */}
      <pointLight position={[2.8, 1.9, -0.8]} intensity={3.2} color="#22D3EE" distance={7.5} />
      {/* Pedestal Up-Glow */}
      <pointLight position={[0, 0.35, 0.8]} intensity={1.8} color={secondaryHex} distance={4.5} />

      <Environment resolution={256}>
        <Lightformer form="ring" intensity={1.4} position={[0, 4, 2]} scale={4} color="#F8FAFC" />
        <Lightformer form="rect" intensity={1.8} position={[-4, 1.5, 0]} scale={[3, 4, 1]} color="#C084FC" />
        <Lightformer form="rect" intensity={1.8} position={[4, 1.5, 0]} scale={[3, 4, 1]} color="#22D3EE" />
      </Environment>

      <HolographicPedestal
        position={[0, 0, 0]}
        color={isCompleted ? primaryHex : '#22D3EE'}
        radius={0.92}
        reducedMotion={reducedMotion}
      />

      <AmbientReactorParticles
        primaryHex={primaryHex}
        secondaryHex={secondaryHex}
        reducedMotion={reducedMotion}
      />

      {modelHandle?.group && (
        <group ref={containerRef}>
          <primitive object={modelHandle.group} />
        </group>
      )}

      <OrbitControls
        ref={controlsRef}
        target={[0, 0.92, 0]}
        enablePan={false}
        enableDamping
        dampingFactor={0.07}
        autoRotate={!reducedMotion}
        autoRotateSpeed={isCompleted ? 1.15 : 0.75}
        minDistance={2.05}
        maxDistance={4.6}
        minPolarAngle={Math.PI * 0.22}
        maxPolarAngle={Math.PI * 0.62}
      />
    </>
  );
}

export const FusionHybrid3DStage: React.FC<FusionHybrid3DStageProps> = ({
  primary,
  secondary,
  fusion,
  isCompleted = false,
  onModelReady,
  onCaptureSnapshot,
}) => {
  const [webglOk] = useState(() => checkWebGLAvailable());
  const [reducedMotion] = useState(() => prefersReducedMotion());
  const [modelLoading, setModelLoading] = useState(true);
  const [genomeInfo, setGenomeInfo] = useState<{ isTrue3DModel: boolean; genomeLabel: string } | null>(null);
  const [zoomDistance, setZoomDistance] = useState(3.15);
  const [resetTick, setResetTick] = useState(0);

  useEffect(() => {
    setModelLoading(true);
  }, [primary?.id, secondary?.id, fusion?.uid]);

  if (!webglOk) {
    return (
      <div className="flex flex-col items-center justify-center w-full h-full px-4 text-center space-y-2">
        <Sparkles className="w-8 h-8 text-purple-300 animate-pulse" />
        <p className="text-xs font-bold text-purple-200">
          3D Hybrid Reactor Ready ({fusion?.name})
        </p>
        <p className="text-[10px] text-slate-400">
          WebGL hardware acceleration is required to inspect the interactive 3D hybrid model.
        </p>
      </div>
    );
  }

  return (
    <div
      className="relative w-full h-full flex items-center justify-center select-none"
      data-hybrid-3d-stage="true"
    >
      {modelLoading && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 pointer-events-none">
          <Loader2 className="w-7 h-7 animate-spin text-cyan-300" />
          <span className="text-[10px] font-black uppercase tracking-widest text-cyan-200">
            Assembling 3D Hybrid Model...
          </span>
        </div>
      )}

      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: [0.18, 1.18, 3.15], fov: 36 }}
        gl={{
          antialias: true,
          alpha: true,
          preserveDrawingBuffer: true,
          powerPreference: 'high-performance',
        }}
        className="w-full h-full cursor-grab active:cursor-grabbing"
      >
        <Suspense fallback={null}>
          <HybridCreatureScene
            primary={primary}
            secondary={secondary}
            fusion={fusion}
            isCompleted={isCompleted}
            zoomDistance={zoomDistance}
            resetTick={resetTick}
            reducedMotion={reducedMotion}
            onLoaded={(info) => {
              setModelLoading(false);
              setGenomeInfo(info);
              onModelReady?.(info);
            }}
            onCaptureSnapshot={onCaptureSnapshot}
          />
        </Suspense>
      </Canvas>

      {/* Subtle 3D Model Identity & Camera Controls Overlay */}
      {!modelLoading && (
        <>
          <div className="absolute top-1 left-1.5 z-20 pointer-events-none">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-950/80 border border-cyan-400/45 text-[9px] font-black uppercase tracking-wider text-cyan-200">
              <Sparkles className="w-2.5 h-2.5 text-purple-300" />
              {genomeInfo?.isTrue3DModel ? '3D Hybrid Model' : '3D Core Rig'}
            </span>
          </div>

          <div className="absolute top-1 right-1.5 z-20 flex items-center gap-1">
            <button
              type="button"
              onClick={() => setZoomDistance((z) => Math.max(2.15, Number((z - 0.35).toFixed(2))))}
              title="Zoom in"
              aria-label="Zoom in 3D hybrid model"
              className="p-1 rounded bg-slate-950/80 border border-slate-700 hover:border-cyan-400 text-slate-300 hover:text-cyan-200 transition-colors cursor-pointer"
            >
              <ZoomIn className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => setZoomDistance((z) => Math.min(4.45, Number((z + 0.35).toFixed(2))))}
              title="Zoom out"
              aria-label="Zoom out 3D hybrid model"
              className="p-1 rounded bg-slate-950/80 border border-slate-700 hover:border-cyan-400 text-slate-300 hover:text-cyan-200 transition-colors cursor-pointer"
            >
              <ZoomOut className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => {
                setZoomDistance(3.15);
                setResetTick((t) => t + 1);
              }}
              title="Reset 3D camera"
              aria-label="Reset 3D camera view"
              className="p-1 rounded bg-slate-950/80 border border-slate-700 hover:border-purple-400 text-slate-300 hover:text-purple-200 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          </div>

          <div className="absolute bottom-1 inset-x-0 z-20 flex justify-center pointer-events-none">
            <span className="px-2 py-0.5 rounded bg-slate-950/75 border border-slate-700/70 text-[8px] font-bold uppercase tracking-widest text-slate-300">
              Drag to Rotate 360° · Scroll to Zoom
            </span>
          </div>
        </>
      )}
    </div>
  );
};

export default FusionHybrid3DStage;
