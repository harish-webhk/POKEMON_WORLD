import * as THREE from 'three';

let sharedOffscreenRenderer = null;

/**
 * Single shared offscreen WebGLRenderer reused across Profile portraits, VRM catalog cards,
 * and 3D garment studio thumbnails so integrated Intel UHD GPUs and Chromium never exceed
 * WebGL context limits or starve the main interactive Character Studio canvas.
 */
export function getSharedOffscreenWebGLRenderer(width = 224, height = 154) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;

  if (!sharedOffscreenRenderer) {
    try {
      const renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        preserveDrawingBuffer: true,
        powerPreference: 'low-power',
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.1;
      renderer.domElement.addEventListener('webglcontextlost', (ev) => {
        ev.preventDefault();
        sharedOffscreenRenderer = null;
      });
      sharedOffscreenRenderer = renderer;
    } catch {
      return null;
    }
  }

  sharedOffscreenRenderer.setSize(width, height, false);
  return sharedOffscreenRenderer;
}
