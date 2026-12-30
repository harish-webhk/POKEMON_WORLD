/**
 * Pokémon Arena 3D — Selective UnrealBloomPass Post-Processing Render Chain
 *
 * Layer 0: Standard scene environment, stone colosseum, turf, audience, Pokémon rigs.
 * Layer 1 (BLOOM_LAYER): Energy vortices, psychic torrents, center clash bursts,
 *   interactive runic rings, holographic Jumbotrons, floodlight banks, braziers.
 *
 * On `3D: ULTRA` / `3D: HIGH`, runs a clean selective Bloom pass (EffectComposer ->
 * RenderPass -> UnrealBloomPass -> additive composite ShaderPass -> OutputPass).
 * On `3D: LOW` / mobile (or `3D: MED`), bypasses EffectComposer completely and
 * renders directly via `renderer.render(scene, camera)` for locked 60 FPS.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

export const BASE_LAYER = 0;
export const BLOOM_LAYER = 1;

export const DEFAULT_BLOOM_PARAMS = Object.freeze({
  threshold: 0.92,
  strength: 0.36,
  radius: 0.28,
});

/**
 * Marks an Object3D (and optionally its subtree) so the selective bloom pass
 * extracts its luminance into the UnrealBloomPass glow buffer.
 */
export function enableBloomLayer(obj: THREE.Object3D | null | undefined, recursive = true): void {
  if (!obj) return;
  obj.layers.enable(BLOOM_LAYER);
  if (recursive && typeof obj.traverse === 'function') {
    obj.traverse((child) => {
      child.layers.enable(BLOOM_LAYER);
    });
  }
}

export interface ArenaRenderChainQuality {
  key?: string;
  bloom?: boolean;
  bloomStrength?: number;
  bloomRadius?: number;
  bloomThreshold?: number;
}

export interface ArenaRenderChainOptions {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.Camera;
  width: number;
  height: number;
  qualityCfg?: ArenaRenderChainQuality | null;
}

export interface ArenaRenderChain {
  render: () => void;
  resize: (width: number, height: number) => void;
  setQuality: (qualityCfg?: ArenaRenderChainQuality | null) => void;
  isBloomActive: () => boolean;
  dispose: () => void;
}

const COMPOSITE_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const COMPOSITE_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D baseTexture;
  uniform sampler2D bloomTexture;
  varying vec2 vUv;

  void main() {
    vec4 baseColor = texture2D(baseTexture, vUv);
    vec4 bloomColor = texture2D(bloomTexture, vUv);
    // Soft shoulder roll-off keeps energy cores crisp without blowing highlights to pure white
    vec3 safeBloom = bloomColor.rgb * (vec3(1.0) - clamp(baseColor.rgb, 0.0, 1.0) * 0.42);
    gl_FragColor = vec4(baseColor.rgb + safeBloom, baseColor.a);
  }
`;

function shouldEnableBloomForQuality(qualityCfg?: ArenaRenderChainQuality | null): boolean {
  if (!qualityCfg) return false;
  if (typeof qualityCfg.bloom === 'boolean') return qualityCfg.bloom;
  const key = String(qualityCfg.key || '').toLowerCase();
  return key === 'ultra' || key === 'high';
}

export function createArenaRenderChain({
  renderer,
  scene,
  camera,
  width,
  height,
  qualityCfg = null,
}: ArenaRenderChainOptions): ArenaRenderChain {
  const bloomLayerMask = new THREE.Layers();
  bloomLayerMask.set(BLOOM_LAYER);

  const darkMaterial = new THREE.MeshBasicMaterial({ color: 0x000000 });
  const savedMaterials = new Map<string, THREE.Material | THREE.Material[]>();

  let bloomEnabled = shouldEnableBloomForQuality(qualityCfg);
  let curWidth = Math.max(1, Math.floor(width || 960));
  let curHeight = Math.max(1, Math.floor(height || 520));
  let curStrength = Math.min(0.4, Math.max(0.05, qualityCfg?.bloomStrength ?? DEFAULT_BLOOM_PARAMS.strength));
  let curRadius = Math.min(0.45, Math.max(0.1, qualityCfg?.bloomRadius ?? DEFAULT_BLOOM_PARAMS.radius));
  let curThreshold = Math.max(0.9, qualityCfg?.bloomThreshold ?? DEFAULT_BLOOM_PARAMS.threshold);

  let bloomComposer: EffectComposer | null = null;
  let bloomPass: UnrealBloomPass | null = null;
  let finalComposer: EffectComposer | null = null;
  let compositeMaterial: THREE.ShaderMaterial | null = null;
  let composerFailed = false;

  const disposeComposers = () => {
    try {
      bloomPass?.dispose?.();
      bloomComposer?.dispose?.();
      finalComposer?.dispose?.();
      compositeMaterial?.dispose?.();
    } catch {
      // Ignore WebGL context teardown errors
    }
    bloomPass = null;
    bloomComposer = null;
    finalComposer = null;
    compositeMaterial = null;
  };

  const ensureComposers = () => {
    if (composerFailed || (bloomComposer && finalComposer)) return;
    try {
      const renderScene = new RenderPass(scene, camera);

      bloomPass = new UnrealBloomPass(
        new THREE.Vector2(curWidth, curHeight),
        curStrength,
        curRadius,
        curThreshold
      );

      bloomComposer = new EffectComposer(renderer);
      bloomComposer.renderToScreen = false;
      bloomComposer.setSize(curWidth, curHeight);
      bloomComposer.addPass(renderScene);
      bloomComposer.addPass(bloomPass);

      compositeMaterial = new THREE.ShaderMaterial({
        uniforms: {
          baseTexture: { value: null },
          bloomTexture: { value: bloomComposer.renderTarget2.texture },
        },
        vertexShader: COMPOSITE_VERTEX_SHADER,
        fragmentShader: COMPOSITE_FRAGMENT_SHADER,
        defines: {},
      });

      const mixPass = new ShaderPass(compositeMaterial, 'baseTexture');
      mixPass.needsSwap = true;

      const outputPass = new OutputPass();

      finalComposer = new EffectComposer(renderer);
      finalComposer.setSize(curWidth, curHeight);
      finalComposer.addPass(new RenderPass(scene, camera));
      finalComposer.addPass(mixPass);
      finalComposer.addPass(outputPass);
    } catch {
      composerFailed = true;
      disposeComposers();
    }
  };

  if (bloomEnabled) {
    ensureComposers();
  }

  const darkenNonBloomed = (obj: THREE.Object3D) => {
    const mesh = obj as THREE.Mesh;
    if ((mesh.isMesh || (obj as THREE.Points).isPoints) && !bloomLayerMask.test(obj.layers)) {
      if (mesh.material) {
        savedMaterials.set(obj.uuid, mesh.material);
        mesh.material = darkMaterial;
      }
    }
  };

  const restoreMaterials = (obj: THREE.Object3D) => {
    const saved = savedMaterials.get(obj.uuid);
    if (saved) {
      (obj as THREE.Mesh).material = saved;
      savedMaterials.delete(obj.uuid);
    }
  };

  return {
    render() {
      if (!bloomEnabled || composerFailed) {
        renderer.render(scene, camera);
        return;
      }
      ensureComposers();
      if (!bloomComposer || !finalComposer || composerFailed) {
        renderer.render(scene, camera);
        return;
      }

      // Selective bloom pass: darken Layer-0-only meshes + background, bloom Layer-1 glowing meshes
      const prevBackground = scene.background;
      const prevFog = scene.fog;
      savedMaterials.clear();
      scene.background = null;
      scene.fog = null;
      scene.traverse(darkenNonBloomed);

      try {
        bloomComposer.render();
      } finally {
        scene.traverse(restoreMaterials);
        savedMaterials.clear();
        scene.background = prevBackground;
        scene.fog = prevFog;
      }

      finalComposer.render();
    },

    resize(nextW: number, nextH: number) {
      curWidth = Math.max(1, Math.floor(nextW || 1));
      curHeight = Math.max(1, Math.floor(nextH || 1));
      renderer.setSize(curWidth, curHeight);
      if (bloomComposer && finalComposer) {
        bloomComposer.setSize(curWidth, curHeight);
        finalComposer.setSize(curWidth, curHeight);
      }
      if (bloomPass) {
        bloomPass.setSize(curWidth, curHeight);
      }
    },

    setQuality(nextCfg?: ArenaRenderChainQuality | null) {
      bloomEnabled = shouldEnableBloomForQuality(nextCfg);
      curStrength = Math.min(0.4, Math.max(0.05, nextCfg?.bloomStrength ?? DEFAULT_BLOOM_PARAMS.strength));
      curRadius = Math.min(0.45, Math.max(0.1, nextCfg?.bloomRadius ?? DEFAULT_BLOOM_PARAMS.radius));
      curThreshold = Math.max(0.9, nextCfg?.bloomThreshold ?? DEFAULT_BLOOM_PARAMS.threshold);

      if (bloomEnabled) {
        ensureComposers();
        if (bloomPass) {
          bloomPass.strength = curStrength;
          bloomPass.radius = curRadius;
          bloomPass.threshold = curThreshold;
        }
      } else {
        // Release GPU render targets cleanly when stepping down to LOW/MED
        disposeComposers();
      }
    },

    isBloomActive() {
      return Boolean(bloomEnabled && !composerFailed);
    },

    dispose() {
      disposeComposers();
      darkMaterial.dispose();
      savedMaterials.clear();
    },
  };
}
