import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

/**
 * PokemonEnvironmentManager
 * Renders the dynamic elemental background behind the transparent 3D <Canvas>.
 * - Smooth crossfade when switching partner Pokémon or types (no flicker).
 * - Preserves aspect ratio with object-cover + centered framing.
 * - Blends dual-type atmospheric radial lighting without splitting the scene.
 * - Adds a subtle dark vignette scrim so the 3D Trainer & Partner stay crisp.
 */
export function PokemonEnvironmentManager({
  environment,
  reducedMotion = false,
  quality = 'high',
}) {
  const [activeLayer, setActiveLayer] = useState(environment);
  const [previousLayer, setPreviousLayer] = useState(null);
  const [crossfading, setCrossfading] = useState(false);

  useEffect(() => {
    if (!environment?.imageUrl) return undefined;
    if (
      activeLayer?.imageUrl === environment.imageUrl &&
      activeLayer?.key === environment.key
    ) {
      return undefined;
    }

    setPreviousLayer(activeLayer);
    setActiveLayer(environment);
    setCrossfading(true);

    const timer = window.setTimeout(() => {
      setPreviousLayer(null);
      setCrossfading(false);
    }, 520);

    return () => window.clearTimeout(timer);
  }, [environment, activeLayer]);

  const showParallaxMotion = !reducedMotion && quality !== 'low';

  return (
    <div
      data-testid="pokemon-environment-manager"
      data-env-key={activeLayer?.key || 'normal'}
      data-primary-type={activeLayer?.primaryType || 'normal'}
      data-secondary-type={activeLayer?.secondaryType || ''}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden select-none"
    >
      {/* Previous background layer during smooth crossfade */}
      {previousLayer?.imageUrl && crossfading && (
        <img
          src={previousLayer.imageUrl}
          alt=""
          className="absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-500 opacity-0"
          style={{ filter: previousLayer.cssFilter || undefined }}
        />
      )}

      {/* Active elemental background layer */}
      {activeLayer?.imageUrl && (
        <img
          key={`${activeLayer.imageUrl}-${activeLayer.primaryType}`}
          src={activeLayer.imageUrl}
          alt=""
          className={`absolute inset-0 w-full h-full object-cover object-center transition-all duration-700 ${
            showParallaxMotion ? 'scale-[1.03]' : 'scale-100'
          }`}
          style={{ filter: activeLayer.cssFilter || undefined }}
        />
      )}

      {/* Type-tinted atmospheric contrast overlay */}
      <div
        className="absolute inset-0 transition-colors duration-700"
        style={{
          backgroundColor: activeLayer?.overlayTint || 'rgba(8, 12, 24, 0.34)',
        }}
      />

      {/* Dual-type secondary accent & rim glow blend */}
      <div
        className="absolute inset-0 transition-opacity duration-700"
        style={{
          backgroundImage: activeLayer?.dualTypeBlendGradient || undefined,
        }}
      />

      {/* Subtle bottom & side vignette so foreground 3D pedestals & characters pop */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at center, transparent 42%, rgba(4, 8, 16, 0.62) 100%), linear-gradient(to top, rgba(4, 8, 16, 0.72) 0%, transparent 28%, rgba(4, 8, 16, 0.35) 100%)',
        }}
      />
    </div>
  );
}

/**
 * PokemonEnvironmentEffects
 * Lightweight Three.js elemental particles & ambient light inside the existing <Canvas>.
 * Respects Low / Medium / High quality settings and prefers-reduced-motion.
 */
export function PokemonEnvironmentEffects({
  environment,
  particleCount = 32,
  reducedMotion = false,
}) {
  const pointsRef = useRef(null);
  const safeCount = Math.max(0, particleCount);

  const primaryHex = environment?.primaryColor || '#20E6F0';
  const secondaryHex = environment?.secondaryColor || primaryHex;
  const motionDir = environment?.motionDirection || 'up';

  const { geometry, basePositions } = useMemo(() => {
    const pos = new Float32Array(safeCount * 3);
    const cols = new Float32Array(safeCount * 3);
    const cPrimary = new THREE.Color(primaryHex);
    const cSecondary = new THREE.Color(secondaryHex);

    for (let i = 0; i < safeCount; i += 1) {
      const spreadX = ((i * 73) % 100) / 100 - 0.5;
      const spreadY = ((i * 41) % 100) / 100;
      const spreadZ = ((i * 59) % 100) / 100 - 0.5;

      pos[i * 3] = spreadX * 3.4;
      pos[i * 3 + 1] = 0.08 + spreadY * 2.1;
      pos[i * 3 + 2] = -0.6 + spreadZ * 2.0;

      const useSecondary = environment?.isDualType && i % 3 === 0;
      const c = useSecondary ? cSecondary : cPrimary;
      cols[i * 3] = c.r;
      cols[i * 3 + 1] = c.g;
      cols[i * 3 + 2] = c.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    return { geometry: geo, basePositions: new Float32Array(pos) };
  }, [safeCount, primaryHex, secondaryHex, environment?.isDualType]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  useFrame((state) => {
    if (reducedMotion || !pointsRef.current || safeCount <= 0) return;
    const attr = pointsRef.current.geometry.attributes.position;
    const t = state.clock.elapsedTime;

    for (let i = 0; i < safeCount; i += 1) {
      const bx = basePositions[i * 3];
      const by = basePositions[i * 3 + 1];
      const speed = 0.16 + (i % 5) * 0.035;

      if (motionDir === 'down') {
        const dropped = by - t * speed;
        attr.array[i * 3 + 1] = (((dropped % 2.1) + 2.1) % 2.1) + 0.05;
        attr.array[i * 3] = bx + Math.sin(t * 0.9 + i) * 0.08;
      } else if (motionDir === 'drift') {
        attr.array[i * 3] = (((bx + 1.7 + t * speed * 0.65) % 3.4) - 1.7);
        attr.array[i * 3 + 1] = by + Math.sin(t * 1.1 + i) * 0.09;
      } else if (motionDir === 'float' || motionDir === 'pulse') {
        attr.array[i * 3] = bx + Math.sin(t * 0.8 + i * 0.7) * 0.09;
        attr.array[i * 3 + 1] = by + Math.cos(t * 1.0 + i * 0.5) * 0.11;
      } else {
        // Default: rising elemental embers / bubbles / energy
        attr.array[i * 3 + 1] = ((by + t * speed) % 2.1) + 0.05;
        attr.array[i * 3] = bx + Math.sin(t * 1.15 + i) * 0.05;
      }
    }
    attr.needsUpdate = true;
  });

  if (safeCount <= 0) return null;

  return (
    <group>
      <ambientLight intensity={0.22} color={primaryHex} />
      {environment?.isDualType && (
        <pointLight position={[1.4, 1.5, -1.2]} intensity={0.45} color={secondaryHex} distance={5} />
      )}
      <points ref={pointsRef} geometry={geometry}>
        <pointsMaterial
          size={0.042}
          vertexColors
          transparent
          opacity={0.76}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
    </group>
  );
}
