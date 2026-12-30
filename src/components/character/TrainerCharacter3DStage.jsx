import { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Sparkles } from 'lucide-react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { sanitizeCharacterConfig } from '../../character/characterValidation.js';
import { buildAdultTrainer3D } from '../../three/character3d/AdultTrainerProps.js';
import { disposeThreeHierarchy } from '../../three/materialHelpers.js';
import {
  attachShowcaseStudioEnvironment,
  buildShowcaseLighting,
} from '../../three/showcaseEnvironment.js';
import {
  applyVrmLiveCustomization,
  loadVrmTrainerModel,
  resolveVrmTrainerAsset,
} from '../../three/vrmTrainerLoader.js';

const QUALITY_STORAGE_KEY = 'pda_3d_quality';

const QUALITY_SETTINGS = {
  low: { dpr: 1.0, shadows: false, envIntensity: 0.35, label: 'Low' },
  medium: { dpr: 1.5, shadows: true, envIntensity: 0.45, label: 'Medium' },
  high: { dpr: 2.0, shadows: true, envIntensity: 0.55, label: 'High' },
};

function readStoredQuality() {
  if (typeof window === 'undefined' || !window.localStorage) return 'high';
  try {
    const val = window.localStorage.getItem(QUALITY_STORAGE_KEY);
    return QUALITY_SETTINGS[val] ? val : 'high';
  } catch {
    return 'high';
  }
}

function checkWebGLSupport() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') ||
          canvas.getContext('webgl') ||
          canvas.getContext('experimental-webgl'))
    );
  } catch {
    return false;
  }
}

function getCameraFocusSpec(category, view, zoom = 1) {
  const safeZoom = Math.max(0.85, Math.min(2.0, Number(zoom) || 1));

  let targetY = 0.88;
  let baseDist = 3.25;
  let camYOffset = 0.24;

  if (category === 'hair' || category === 'eyes' || category === 'face') {
    targetY = 1.46;
    baseDist = 1.18;
    camYOffset = 0.04;
  } else if (category === 'shoes') {
    targetY = 0.24;
    baseDist = 1.45;
    camYOffset = 0.22;
  } else if (category === 'shirt' || category === 'outerwear') {
    targetY = 1.12;
    baseDist = 2.35;
    camYOffset = 0.14;
  } else if (category === 'pants') {
    targetY = 0.56;
    baseDist = 2.15;
    camYOffset = 0.18;
  }

  let azimuth = 0.0;
  if (view === 'three_quarter' || view === '3/4') {
    azimuth = 0.54;
  } else if (view === 'back') {
    azimuth = Math.PI - 0.12;
  }

  const dist = baseDist / safeZoom;
  return {
    target: new THREE.Vector3(0, targetY, 0),
    position: new THREE.Vector3(
      Math.sin(azimuth) * dist,
      targetY + camYOffset,
      Math.cos(azimuth) * dist
    ),
  };
}

function buildStudioPedestal() {
  const group = new THREE.Group();
  group.name = 'studio_pedestal_group';

  const outerBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.95, 1.06, 0.09, 48),
    new THREE.MeshStandardMaterial({
      color: '#0C1424',
      metalness: 0.72,
      roughness: 0.34,
    })
  );
  outerBase.position.y = -0.055;
  outerBase.receiveShadow = true;
  group.add(outerBase);

  const deck = new THREE.Mesh(
    new THREE.CylinderGeometry(0.84, 0.88, 0.03, 48),
    new THREE.MeshStandardMaterial({
      color: '#111D33',
      metalness: 0.55,
      roughness: 0.42,
    })
  );
  deck.position.y = -0.015;
  deck.receiveShadow = true;
  group.add(deck);

  const neonMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#20E6F0'),
    transparent: true,
    opacity: 0.85,
  });
  const neonRing = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.012, 12, 64), neonMat);
  neonRing.rotation.x = Math.PI * 0.5;
  neonRing.position.y = 0.004;
  group.add(neonRing);

  const violetRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.96, 0.008, 10, 64),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color('#8B5CF6'),
      transparent: true,
      opacity: 0.48,
    })
  );
  violetRing.rotation.x = Math.PI * 0.5;
  violetRing.position.y = -0.025;
  group.add(violetRing);

  const pulseMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#20E6F0'),
    transparent: true,
    opacity: 0,
  });
  const pulseRing = new THREE.Mesh(new THREE.RingGeometry(0.58, 0.68, 48), pulseMat);
  pulseRing.rotation.x = -Math.PI * 0.5;
  pulseRing.position.y = 0.012;
  group.add(pulseRing);

  return { group, neonMat, pulseRing, pulseMat };
}

/**
 * Interactive Three.js 3D Character Studio Stage powered by real rigged VRM
 * humanoid models (`AvatarSample_A/B/C.vrm`), modular 3D headwear/eyewear/gear
 * bone attachments, live MToon tinting, OrbitControls, category camera framing,
 * Front / 3/4 / Back snaps, and configurable Low / Medium / High render quality.
 */
export default function TrainerCharacter3DStage({
  config,
  category = 'hair',
  view = 'front',
  zoom = 1,
  className = '',
  fallbackElement = null,
}) {
  const hostRef = useRef(null);
  const rendererRef = useRef(null);
  const sceneRef = useRef(null);
  const cameraRef = useRef(null);
  const controlsRef = useRef(null);
  const trainerHandleRef = useRef(null);
  const pedestalRef = useRef(null);
  const cameraGoalRef = useRef(null);
  const pulseAgeRef = useRef(99);
  const loadedVariantRef = useRef(null);
  const prevGenderRef = useRef(null);
  const prevConfigSigRef = useRef('');

  const [webglOk] = useState(() => checkWebGLSupport());
  const [renderError, setRenderError] = useState(false);
  const [contextEpoch, setContextEpoch] = useState(0);
  const [loadingVrm, setLoadingVrm] = useState(false);
  const [rigKind, setRigKind] = useState('vrm');
  const [quality, setQuality] = useState(readStoredQuality);

  const safeConfig = useMemo(() => sanitizeCharacterConfig(config), [config]);
  const targetVrmAsset = useMemo(() => resolveVrmTrainerAsset(safeConfig), [safeConfig]);
  const latestConfigRef = useRef(safeConfig);
  latestConfigRef.current = safeConfig;

  // 1. Initialize WebGLRenderer, Lighting, Studio IBL, Pedestal & OrbitControls once
  useEffect(() => {
    if (!webglOk || !hostRef.current) return undefined;
    const container = hostRef.current;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: false,
      });
    } catch {
      setRenderError(true);
      return undefined;
    }

    rendererRef.current = renderer;
    const qSpec = QUALITY_SETTINGS[quality] || QUALITY_SETTINGS.high;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, qSpec.dpr));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    renderer.shadowMap.enabled = qSpec.shadows;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.outline = 'none';
    const handleContextLost = (ev) => {
      ev.preventDefault();
      // Recover WebGL stage automatically rather than locking into 2D fallback
      setTimeout(() => setContextEpoch((e) => e + 1), 120);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost, false);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#070C17');
    scene.fog = new THREE.FogExp2('#091020', 0.055);
    sceneRef.current = scene;

    const envRT = attachShowcaseStudioEnvironment(renderer, scene, {
      intensity: qSpec.envIntensity,
    });
    buildShowcaseLighting(scene, { highQualityShadows: quality === 'high' });

    const pedestal = buildStudioPedestal();
    scene.add(pedestal.group);
    pedestalRef.current = pedestal;

    const width = container.clientWidth || 440;
    const height = container.clientHeight || 460;
    renderer.setSize(width, height, false);

    const camera = new THREE.PerspectiveCamera(34, width / Math.max(1, height), 0.1, 35);
    const initialSpec = getCameraFocusSpec(category, view, zoom);
    camera.position.copy(initialSpec.position);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.085;
    controls.enablePan = false;
    controls.minDistance = 0.7;
    controls.maxDistance = 4.6;
    controls.minPolarAngle = 0.35;
    controls.maxPolarAngle = Math.PI * 0.56;
    controls.target.copy(initialSpec.target);
    controls.update();
    controlsRef.current = controls;

    const handleStartOrbit = () => {
      cameraGoalRef.current = null;
    };
    controls.addEventListener('start', handleStartOrbit);

    let resizeObserver = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (!entry) return;
        const w = Math.max(200, Math.round(entry.contentRect.width));
        const h = Math.max(220, Math.round(entry.contentRect.height));
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      });
      resizeObserver.observe(container);
    }

    let rafId = null;
    let lastNow = performance.now();
    const startNow = lastNow;

    const animate = (now) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      const elapsed = (now - startNow) / 1000;
      lastNow = now;

      if (cameraGoalRef.current) {
        const alpha = Math.min(1, dt * 6.5);
        camera.position.lerp(cameraGoalRef.current.position, alpha);
        controls.target.lerp(cameraGoalRef.current.target, alpha);
        if (
          camera.position.distanceTo(cameraGoalRef.current.position) < 0.012 &&
          controls.target.distanceTo(cameraGoalRef.current.target) < 0.01
        ) {
          cameraGoalRef.current = null;
        }
      }

      controls.update();

      if (trainerHandleRef.current) {
        trainerHandleRef.current.update(elapsed, dt, false);
      }

      if (pedestalRef.current) {
        pedestalRef.current.neonMat.opacity = 0.72 + Math.sin(elapsed * 2.2) * 0.14;
        if (pulseAgeRef.current < 0.7) {
          pulseAgeRef.current += dt;
          const p = Math.min(1, pulseAgeRef.current / 0.7);
          pedestalRef.current.pulseRing.scale.setScalar(1 + p * 0.95);
          pedestalRef.current.pulseMat.opacity = (1 - p) * 0.75;
        } else {
          pedestalRef.current.pulseMat.opacity = 0;
        }
      }

      renderer.render(scene, camera);
      rafId = requestAnimationFrame(animate);
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      controls.removeEventListener('start', handleStartOrbit);
      controls.dispose();
      resizeObserver?.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      if (trainerHandleRef.current?.group) {
        disposeThreeHierarchy(trainerHandleRef.current.group);
        trainerHandleRef.current = null;
      }
      loadedVariantRef.current = null;
      disposeThreeHierarchy(scene);
      envRT?.dispose?.();
      renderer.dispose();
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
      sceneRef.current = null;
      cameraRef.current = null;
      controlsRef.current = null;
      pedestalRef.current = null;
      rendererRef.current = null;
    };
  }, [webglOk, contextEpoch]);

  // Update renderer quality dynamically
  useEffect(() => {
    const renderer = rendererRef.current;
    const scene = sceneRef.current;
    if (!webglOk || !renderer || !scene) return;
    const qSpec = QUALITY_SETTINGS[quality] || QUALITY_SETTINGS.high;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, qSpec.dpr));
    renderer.shadowMap.enabled = qSpec.shadows;
    if ('environmentIntensity' in scene) {
      scene.environmentIntensity = qSpec.envIntensity;
    }
    try {
      window.localStorage?.setItem(QUALITY_STORAGE_KEY, quality);
    } catch {
      // ignore storage errors
    }
  }, [webglOk, quality]);

  // 2A. Load real VRM Trainer skeleton ONLY when `targetVrmAsset.variant` changes (never cancelled by swatch/item clicks)
  useEffect(() => {
    const scene = sceneRef.current;
    if (!webglOk || !scene) return undefined;

    let cancelled = false;
    setLoadingVrm(true);
    const desiredGender = targetVrmAsset.config.gender;
    const isGenderChange = Boolean(prevGenderRef.current && prevGenderRef.current !== desiredGender);
    prevGenderRef.current = desiredGender;

    loadVrmTrainerModel(latestConfigRef.current)
      .then((handle) => {
        if (cancelled) {
          disposeThreeHierarchy(handle.group);
          return;
        }
        if (trainerHandleRef.current?.group) {
          scene.remove(trainerHandleRef.current.group);
          disposeThreeHierarchy(trainerHandleRef.current.group);
        }
        applyVrmLiveCustomization(handle, latestConfigRef.current);
        scene.add(handle.group);
        trainerHandleRef.current = handle;
        loadedVariantRef.current = targetVrmAsset.variant;
        prevConfigSigRef.current = JSON.stringify(latestConfigRef.current);
        setRigKind('vrm');
        if (isGenderChange) {
          handle.triggerEquipReaction('gender');
          pulseAgeRef.current = 0;
        }
      })
      .catch(() => {
        if (cancelled) return;
        if (trainerHandleRef.current?.group) {
          scene.remove(trainerHandleRef.current.group);
          disposeThreeHierarchy(trainerHandleRef.current.group);
        }
        const fallbackHandle = buildAdultTrainer3D(latestConfigRef.current);
        scene.add(fallbackHandle.group);
        trainerHandleRef.current = fallbackHandle;
        loadedVariantRef.current = null;
        setRigKind('fallback');
      })
      .finally(() => {
        if (!cancelled) setLoadingVrm(false);
      });

    return () => {
      cancelled = true;
    };
  }, [webglOk, targetVrmAsset.variant, contextEpoch]);

  // 2B. Apply instant 60fps in-place customization + equip reaction when `safeConfig` changes on loaded VRM
  useEffect(() => {
    const scene = sceneRef.current;
    if (!webglOk || !scene) return;
    const nextSig = JSON.stringify(safeConfig);
    if (prevConfigSigRef.current === nextSig) return;

    const handle = trainerHandleRef.current;
    if (!handle) return;

    if (handle.modelKind === 'vrm' && loadedVariantRef.current === targetVrmAsset.variant) {
      prevConfigSigRef.current = nextSig;
      applyVrmLiveCustomization(handle, safeConfig);
      handle.triggerEquipReaction('equip');
      pulseAgeRef.current = 0;
    } else if (handle.modelKind !== 'vrm') {
      prevConfigSigRef.current = nextSig;
      scene.remove(handle.group);
      disposeThreeHierarchy(handle.group);
      const nextFallback = buildAdultTrainer3D(safeConfig);
      scene.add(nextFallback.group);
      trainerHandleRef.current = nextFallback;
      nextFallback.triggerEquipReaction('equip');
      pulseAgeRef.current = 0;
    }
  }, [webglOk, safeConfig, targetVrmAsset.variant]);

  // 3. Smoothly glide camera whenever active Category, Front/3-4/Back View, or Zoom changes
  useEffect(() => {
    if (!webglOk || !cameraRef.current || !controlsRef.current) return;
    cameraGoalRef.current = getCameraFocusSpec(category, view, zoom);
  }, [webglOk, category, view, zoom]);

  if (!webglOk || renderError) {
    return fallbackElement;
  }

  return (
    <div
      data-testid="trainer-character-preview"
      data-renderer={rigKind === 'vrm' ? 'three-vrm-3d' : 'three-3d-fallback'}
      data-gender={safeConfig.gender}
      data-view={view}
      data-category={category}
      className={`relative select-none w-full h-full ${className}`}
    >
      <div
        ref={hostRef}
        className="w-full h-full rounded-xl overflow-hidden cursor-grab active:cursor-grabbing"
        aria-label={`Interactive 3D ${safeConfig.gender} VRM trainer stage`}
      />

      {/* Top-right 3D Engine & Graphics Quality badge */}
      <div className="absolute top-2.5 right-2.5 z-10 flex items-center gap-1.5">
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-950/85 border border-indigo-400/45 text-[9px] font-black uppercase tracking-wider text-indigo-200 backdrop-blur-sm">
          <Sparkles className="w-2.5 h-2.5 text-[#20E6F0]" />
          {rigKind === 'vrm' ? 'VRM 3D Rig' : 'Local 3D Rig'}
        </span>
        <div
          role="group"
          aria-label="3D Render Quality"
          className="inline-flex rounded-full bg-slate-950/85 border border-slate-700/80 p-0.5 backdrop-blur-sm"
        >
          {['low', 'medium', 'high'].map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => setQuality(q)}
              className={`px-1.5 py-0.5 rounded-full text-[9px] font-black uppercase transition-colors cursor-pointer ${
                quality === q
                  ? 'bg-[#20E6F0] text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {q[0]}
            </button>
          ))}
        </div>
      </div>

      {loadingVrm && (
        <div className="pointer-events-none absolute top-2.5 left-2.5 z-10 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-950/90 border border-[#20E6F0]/45 text-[10px] font-bold text-[#20E6F0]">
          <Loader2 className="w-3 h-3 animate-spin" />
          Loading 3D Trainer Rig...
        </div>
      )}

      <div className="pointer-events-none absolute bottom-2.5 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-slate-950/75 border border-slate-700/70 text-[10px] font-bold tracking-wide text-slate-300 backdrop-blur-sm whitespace-nowrap">
        Drag to orbit 360° · Scroll to zoom · {category.toUpperCase()} focus
      </div>
    </div>
  );
}
