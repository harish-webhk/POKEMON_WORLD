import * as THREE from 'three';

/**
 * Grounded 3D Holographic Sub-Pedestal Fallback for Pokédex species without
 * a verified `.glb` 3D model — clearly badged in UI as `Hologram Fallback`
 * rather than presenting a primitive toy geometric mesh as a 3D creature.
 */
export function buildHolographicFallbackPartner({
  artworkUrl,
  accentHex = '#20E6F0',
  targetHeight = 1.0,
}) {
  const root = new THREE.Group();
  const clampedH = Math.max(0.65, Math.min(1.55, targetHeight));

  const baseMat = new THREE.MeshStandardMaterial({
    color: '#0F172A',
    metalness: 0.72,
    roughness: 0.28,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 0.75,
    roughness: 0.2,
  });

  const puck = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.33, 0.06, 24), baseMat);
  puck.position.y = 0.03;
  puck.castShadow = true;
  puck.receiveShadow = true;
  root.add(puck);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.014, 10, 32), rimMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.062;
  root.add(ring);

  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.26, clampedH * 0.85, 20, 1, true),
    new THREE.MeshBasicMaterial({
      color: accentHex,
      transparent: true,
      opacity: 0.08,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  beam.position.y = clampedH * 0.46;
  root.add(beam);

  const spriteMat = new THREE.SpriteMaterial({
    color: '#FFFFFF',
    transparent: true,
    opacity: 0.96,
  });
  const sprite = new THREE.Sprite(spriteMat);
  sprite.position.set(0, clampedH * 0.54 + 0.08, 0);
  sprite.scale.set(clampedH * 0.82, clampedH * 0.82, 1);
  root.add(sprite);

  if (artworkUrl && typeof document !== 'undefined' && typeof THREE.TextureLoader === 'function') {
    const texLoader = new THREE.TextureLoader();
    texLoader.setCrossOrigin('anonymous');
    texLoader.load(
      artworkUrl,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        spriteMat.map = tex;
        spriteMat.needsUpdate = true;
      },
      undefined,
      () => {
        // Silent graceful fallback to ring emitter if image blocked offline
      }
    );
  }

  return {
    group: root,
    isTrue3DModel: false,
    modelKind: 'hologram-fallback',
    update(time, _dt, reducedMotion = false) {
      if (reducedMotion) return;
      sprite.position.y = clampedH * 0.54 + 0.08 + Math.sin(time * 2.1) * 0.035;
    },
  };
}
