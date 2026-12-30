import * as THREE from 'three';
import { clone as cloneSkinnedScene } from 'three/examples/jsm/utils/SkeletonUtils.js';
import {
  SPECIES_SCALE_MAP,
  TYPE_ACCENT_HEX,
  resolveConfiguredGlbUrl,
  resolveManifestGlbPath,
  resolvePokemon3DScaleSpec,
} from '../pokemon3dRegistry.js';
import { createNormalizedEntityContainer } from './EntityContainer.js';
import { buildSerpentineDragonModel } from './MegaRayquazaProceduralModel.js';
import { createContactShadowMesh } from './StadiumDepthKit.ts';

const POKEMON_3D_CDN_BASE =
  'https://raw.githubusercontent.com/Pokemon-3D-api/assets/main/models/opt';

const SPECIAL_DEX_ID_TO_SPECIES_KEY = {
  10007: 'giratina-origin',
  10022: 'kyurem-black',
  10023: 'kyurem-white',
  10033: 'venusaur-mega',
  10034: 'charizard-mega-x',
  10035: 'charizard-mega-y',
  10036: 'blastoise-mega',
  10038: 'gengar-mega',
  10041: 'gyarados-mega',
  10043: 'mewtwo-mega-x',
  10044: 'mewtwo-mega-y',
  10049: 'tyranitar-mega',
  10051: 'gardevoir-mega',
  10058: 'garchomp-mega',
  10059: 'lucario-mega',
  10075: 'diancie-mega',
  10076: 'metagross-mega',
  10077: 'kyogre-primal',
  10078: 'groudon-primal',
  10079: 'rayquaza-mega',
  10089: 'salamence-mega',
  10100: 'raichu-alola',
  10117: 'greninja-ash',
  10118: 'zygarde-10',
  10157: 'necrozma-ultra',
  10190: 'eternatus-eternamax',
  10196: 'charizard-gmax',
};

let sharedLoadersPromise = null;
const gltfAssetCache = new Map(); // glbUrl -> Promise<gltf | null>

async function getSharedLoaders() {
  if (!sharedLoadersPromise) {
    sharedLoadersPromise = Promise.all([
      import('three/examples/jsm/loaders/GLTFLoader.js'),
      import('three/examples/jsm/loaders/DRACOLoader.js'),
    ]).then(([gltfMod, dracoMod]) => {
      const draco = new dracoMod.DRACOLoader();
      draco.setDecoderPath('/draco/gltf/');
      draco.setDecoderConfig({ type: 'wasm' });
      return {
        GLTFLoader: gltfMod.GLTFLoader,
        dracoLoader: draco,
      };
    });
  }
  return sharedLoadersPromise;
}

export function normalizeArenaSpeciesSlug(rawName = '', pokemonId = null) {
  const numId = Number(pokemonId);
  if (SPECIAL_DEX_ID_TO_SPECIES_KEY[numId]) {
    return SPECIAL_DEX_ID_TO_SPECIES_KEY[numId];
  }
  const lower = String(rawName || '')
    .trim()
    .toLowerCase()
    .replace(/[()']/g, ' ')
    .replace(/♀/g, '-f')
    .replace(/♂/g, '-m')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

  // Handle human-friendly "Mega Charizard X" -> "charizard-mega-x"
  const megaMatch = lower.match(/^mega-(.+?)(-(x|y))?$/);
  if (megaMatch) {
    return `${megaMatch[1]}-mega${megaMatch[2] || ''}`;
  }
  if (lower.startsWith('primal-')) {
    return `${lower.slice(7)}-primal`;
  }
  if (lower.startsWith('gigantamax-')) {
    return `${lower.slice(11)}-gmax`;
  }
  if (lower.startsWith('alolan-')) {
    return `${lower.slice(7)}-alola`;
  }
  if (lower.startsWith('galarian-')) {
    return `${lower.slice(9)}-galar`;
  }
  if (lower.startsWith('hisuian-')) {
    return `${lower.slice(8)}-hisui`;
  }
  return lower || '';
}

/**
 * Resolve verified 3D `.glb` metadata & scale for an active Arena battle unit.
 * Strictly maps to the unit's true speciesKey / pokemonId / dexId — NEVER defaults to Pikachu.
 */
export function resolveArenaPokemon3DDescriptor(unit) {
  if (!unit) return null;
  const dexId = Number(unit.speciesId || unit.pokemonId || 0) || null;
  const rawSlug = unit.speciesName || unit.name || unit.displayName || '';
  const speciesKey = normalizeArenaSpeciesSlug(rawSlug, unit.pokemonId || dexId);
  const known = speciesKey ? SPECIES_SCALE_MAP[speciesKey] || null : null;
  const primaryType = String(unit.types?.[0] || known?.primaryType || 'normal').toLowerCase();
  const envUrl = speciesKey ? resolveConfiguredGlbUrl(speciesKey) : null;
  const resolvedBaseDex = dexId || known?.dexId || null;
  const manifestPath = resolveManifestGlbPath(speciesKey, resolvedBaseDex);
  const safeManifestPath =
    manifestPath && !(manifestPath === 'regular/25.glb' && speciesKey !== 'pikachu' && resolvedBaseDex !== 25)
      ? manifestPath
      : null;
  const glbUrl = envUrl || (safeManifestPath ? `${POKEMON_3D_CDN_BASE}/${safeManifestPath}` : null);
  const scaleSpec = resolvePokemon3DScaleSpec(speciesKey, 'arena', unit.types || []);

  return {
    speciesKey,
    displayName: unit.displayName || speciesKey || 'Pokémon',
    pokemonId: Number(unit.pokemonId || resolvedBaseDex || 0) || null,
    dexId: resolvedBaseDex,
    primaryType,
    accentHex: TYPE_ACCENT_HEX[primaryType] || '#20E6F0',
    archetype: scaleSpec.archetype,
    isAerial: scaleSpec.isAerial,
    targetHeight: scaleSpec.targetHeight,
    maxExtent: scaleSpec.maxExtent,
    targetMaxDim: scaleSpec.targetMaxDim,
    hoverY: scaleSpec.hoverY,
    glbUrl,
    manifestPath: safeManifestPath,
    hasVerifiedGlb: Boolean(glbUrl),
    artworkUrl:
      unit.artworkUrl ||
      unit.spriteUrl ||
      (resolvedBaseDex
        ? `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${resolvedBaseDex}.png`
        : null),
  };
}

async function loadCachedGltfTemplate(glbUrl) {
  if (!glbUrl) return null;
  if (!gltfAssetCache.has(glbUrl)) {
    const promise = (async () => {
      try {
        const { GLTFLoader, dracoLoader } = await getSharedLoaders();
        const loader = new GLTFLoader();
        loader.setCrossOrigin('anonymous');
        loader.setDRACOLoader(dracoLoader);
        const gltf = await loader.loadAsync(glbUrl);
        return gltf || null;
      } catch {
        return null;
      }
    })();
    gltfAssetCache.set(glbUrl, promise);
  }
  return gltfAssetCache.get(glbUrl);
}

function pickBestClips(animations = []) {
  const list = Array.isArray(animations) ? animations : [];
  const findBy = (regex) => list.find((c) => regex.test(String(c?.name || ''))) || null;
  return {
    idle: findBy(/idle|stand|wait|breathe/i) || list[0] || null,
    move: findBy(/walk|run|move|fly|swim|glide/i) || null,
    attack: findBy(/attack|strike|fire|bite|slash|punch|shoot|special/i) || list[0] || null,
    hit: findBy(/hit|damage|hurt|flinch/i) || null,
    faint: findBy(/faint|ko|down|die|defeat/i) || null,
    availableNames: list.map((c) => c?.name).filter(Boolean),
  };
}

function relaxStaticPoseBones(root) {
  const bones = {
    leftArms: [],
    rightArms: [],
    breathNodes: [],
    headNodes: [],
    tailNodes: [],
  };

  root.traverse((node) => {
    if (!node?.isBone) return;
    const name = String(node.name || '');
    if (/^(LArm|ArmL|L_Arm|LeftArm|LeftUpperArm|LUpperArm|LArm_?\d*)$/i.test(name)) {
      bones.leftArms.push({ node, baseRot: node.rotation.clone(), sign: 1 });
    } else if (/^(RArm|ArmR|R_Arm|RightArm|RightUpperArm|RUpperArm|RArm_?\d*)$/i.test(name)) {
      bones.rightArms.push({ node, baseRot: node.rotation.clone(), sign: -1 });
    } else if (/^(Spine|Spine1|Chest|Waist|Torso|Spine1_?\d*)$/i.test(name)) {
      bones.breathNodes.push({ node, baseRot: node.rotation.clone() });
    } else if (/^(Head|Neck|Head_?\d*)$/i.test(name)) {
      bones.headNodes.push({ node, baseRot: node.rotation.clone() });
    } else if (/^Tail[123]?$/i.test(name)) {
      bones.tailNodes.push({ node, baseRot: node.rotation.clone() });
    }
  });

  root.updateMatrixWorld(true);
  for (const list of [bones.leftArms, bones.rightArms]) {
    for (const item of list) {
      const worldDir = new THREE.Vector3(1, 0, 0).applyQuaternion(
        item.node.getWorldQuaternion(new THREE.Quaternion())
      );
      if (Math.abs(worldDir.x) > 0.45 || Math.abs(worldDir.y) < 0.65) {
        item.node.rotation.z += item.sign * 0.68;
        item.node.rotation.x += 0.14;
        item.baseRot.copy(item.node.rotation);
      }
    }
  }
  return bones;
}

function createProtectBarrierMesh() {
  const group = new THREE.Group();
  const radius = 1.28;
  const domeGeo = new THREE.IcosahedronGeometry(radius, 2);
  const domeMat = new THREE.MeshPhysicalMaterial({
    color: 0x38bdf8,
    emissive: 0x22d3ee,
    emissiveIntensity: 0.42,
    roughness: 0.18,
    metalness: 0.08,
    transparent: true,
    opacity: 0.24,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const dome = new THREE.Mesh(domeGeo, domeMat);
  dome.position.y = radius * 0.68;
  group.add(dome);

  const wireGeo = new THREE.IcosahedronGeometry(radius * 1.015, 2);
  const wireMat = new THREE.MeshBasicMaterial({
    color: 0x7dd3fc,
    wireframe: true,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  const wire = new THREE.Mesh(wireGeo, wireMat);
  wire.position.y = radius * 0.68;
  group.add(wire);

  const ringGeo = new THREE.RingGeometry(radius * 0.92, radius * 1.06, 40);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
  });
  const groundRing = new THREE.Mesh(ringGeo, ringMat);
  groundRing.rotation.x = -Math.PI / 2;
  groundRing.position.y = 0.04;
  group.add(groundRing);

  group.visible = false;
  return { group, dome, domeMat, wire, wireMat, groundRing, ringMat };
}

function createSelectionPedestalRing(sideColorHex) {
  const group = new THREE.Group();
  const outer = new THREE.Mesh(
    new THREE.RingGeometry(0.92, 1.06, 44),
    new THREE.MeshBasicMaterial({
      color: sideColorHex,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    })
  );
  outer.rotation.x = -Math.PI / 2;
  outer.position.y = 0.03;

  group.add(outer);
  return { group, outer };
}

function createFallbackBillboardSprite(artworkUrl, accentHex, targetHeight) {
  const group = new THREE.Group();
  const planeMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.95,
    side: THREE.DoubleSide,
    alphaTest: 0.08,
  });
  if (artworkUrl && typeof THREE.TextureLoader !== 'undefined') {
    const texLoader = new THREE.TextureLoader();
    texLoader.setCrossOrigin('anonymous');
    texLoader.load(
      artworkUrl,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        planeMat.map = tex;
        planeMat.needsUpdate = true;
      },
      undefined,
      () => {}
    );
  }
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(targetHeight, targetHeight), planeMat);
  plane.position.y = targetHeight * 0.55;
  group.add(plane);

  const backingHalo = new THREE.Mesh(
    new THREE.RingGeometry(targetHeight * 0.45, targetHeight * 0.52, 32),
    new THREE.MeshBasicMaterial({
      color: accentHex || '#20E6F0',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
    })
  );
  backingHalo.position.y = targetHeight * 0.55;
  group.add(backingHalo);

  return { group, billboardPlane: plane, halo: backingHalo };
}

/**
 * Manages asynchronous GLB Pokémon loading, cloning, idle/move/attack/hit/protect/faint
 * procedural & skeletal animations, and asset coverage reporting inside the 3D Arena.
 */
export class Arena3DFighterRig {
  constructor(side = 'A', descriptor = null) {
    this.side = side;
    this.root = new THREE.Group();
    this.root.name = `arena3d_fighter_${side}`;
    this.modelAnchor = new THREE.Group();
    this.root.add(this.modelAnchor);

    const sideColor = side === 'A' ? 0x38bdf8 : 0xf43f5e;
    this.contactShadow = createContactShadowMesh(1.22, 0.64, 0.016);
    this.root.add(this.contactShadow);

    this.pedestal = createSelectionPedestalRing(sideColor);
    this.root.add(this.pedestal.group);

    this.protectShield = createProtectBarrierMesh();
    this.root.add(this.protectShield.group);

    // Volumetric glowing energy vortex shown ONLY while high-poly 3D GLB loads (NEVER Pikachu!)
    this.loadingVortex = new THREE.Group();
    this.loadingVortex.name = `arena3d_loading_vortex_${side}`;
    this.loadingVortex.position.set(0, 0.95, 0);
    this.loadingVortex.visible = false;
    const lvOrb = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.38, 1),
      new THREE.MeshBasicMaterial({
        color: sideColor,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const lvRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.68, 0.045, 8, 28),
      new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    lvRing.rotation.x = Math.PI * 0.38;
    this.loadingVortex.add(lvOrb, lvRing);
    this.loadingVortexOrb = lvOrb;
    this.loadingVortexRing = lvRing;
    this.root.add(this.loadingVortex);

    this.descriptor = descriptor;
    this.currentSpeciesKey = null;
    this.loadToken = 0;
    this.mixer = null;
    this.clips = null;
    this.activeAction = null;
    this.boneMap = null;
    this.visualScene = null;
    this.entityHandle = null;
    this.proceduralRig = null;
    this.meshMaterials = [];
    this.billboardFallback = null;
    this.animCursor = 0.16;
    this.animDir = 1;
    this.currentYaw = side === 'A' ? Math.PI * 0.5 : -Math.PI * 0.5;
    this.root.rotation.y = 0;
    this.calibratedDims = { width: 1.1, height: 1.3, depth: 1.1 };
    this.shieldBaseScale = 1.0;
    this.coverageStatus = {
      status: 'pending',
      modelKind: 'pending',
      speciesKey: descriptor?.speciesKey || null,
      glbUrl: descriptor?.glbUrl || null,
      animations: [],
    };
  }

  async syncSpecies(unit, onCoverageChange = null) {
    const desc = resolveArenaPokemon3DDescriptor(unit);
    if (!desc) return;
    const identityKey = `${desc.speciesKey}:${desc.pokemonId}:${desc.glbUrl || 'fallback'}`;
    if (this.currentSpeciesKey === identityKey) return;

    this.currentSpeciesKey = identityKey;
    this.descriptor = desc;
    const token = ++this.loadToken;

    this.clearVisualModel();

    this.pedestal.outer.material.color.setHex(
      desc.speciesKey === 'rayquaza-mega' || desc.speciesKey === 'rayquaza'
        ? 0x10b981
        : this.side === 'A'
          ? 0x38bdf8
          : 0xf43f5e
    );

    if (desc.speciesKey === 'rayquaza-mega' || desc.speciesKey === 'rayquaza') {
      this.mountProceduralSerpentineDragon(desc);
      this.coverageStatus = {
        status: 'loaded',
        modelKind: 'procedural',
        speciesKey: desc.speciesKey,
        glbUrl: desc.glbUrl,
        animations: ['procedural_serpentine_s_coil', 'hover_bob', 'whisker_flow', 'jaw_roar'],
      };
      onCoverageChange?.(this.side, this.coverageStatus);
      return;
    }

    if (desc.glbUrl) {
      this.loadingVortex.visible = true;
      this.loadingVortexOrb.material.color.set(desc.accentHex || '#38bdf8');
      const gltf = await loadCachedGltfTemplate(desc.glbUrl);
      if (token !== this.loadToken) return;
      this.loadingVortex.visible = false;
      if (gltf?.scene) {
        this.mountGltfModel(gltf, desc);
        this.coverageStatus = {
          status: 'loaded',
          modelKind: 'glb',
          speciesKey: desc.speciesKey,
          glbUrl: desc.glbUrl,
          animations: this.clips?.availableNames || [],
        };
        onCoverageChange?.(this.side, this.coverageStatus);
        return;
      }
    }

    // Honest documented 2D-plane fallback ONLY if GLB unavailable or unreachable
    if (token !== this.loadToken) return;
    this.loadingVortex.visible = false;
    this.mountFallbackSprite(desc);
    this.coverageStatus = {
      status: desc.glbUrl ? 'failed' : 'missing_glb',
      modelKind: 'sprite_fallback',
      speciesKey: desc.speciesKey,
      glbUrl: desc.glbUrl,
      animations: [],
    };
    onCoverageChange?.(this.side, this.coverageStatus);
  }

  clearVisualModel() {
    if (this.mixer) {
      this.mixer.stopAllAction();
      this.mixer = null;
    }
    this.clips = null;
    this.boneMap = null;
    this.billboardFallback = null;
    this.meshMaterials = [];
    while (this.modelAnchor.children.length > 0) {
      this.modelAnchor.remove(this.modelAnchor.children[0]);
    }
    this.modelAnchor.position.set(0, 0, 0);
    this.modelAnchor.rotation.set(0, 0, 0);
    this.modelAnchor.scale.setScalar(1);
    if (this.entityHandle?.shadowDisc) {
      this.root.remove(this.entityHandle.shadowDisc);
    }
    this.entityHandle = null;
    this.visualScene = null;
    this.proceduralRig = null;
  }

  attachNormalizedEntity(mesh, desc, matEntries = []) {
    const entity = createNormalizedEntityContainer(mesh, {
      archetype: desc.archetype,
      targetHeight: desc.targetHeight,
      maxExtent: desc.maxExtent,
      targetMaxDim: desc.targetMaxDim,
      hoverY: desc.hoverY,
    });
    this.modelAnchor.add(entity.container);
    this.root.add(entity.shadowDisc);
    this.entityHandle = entity;
    this.visualScene = entity.container;
    this.meshMaterials = matEntries;

    const dims = entity.dimensions;
    const footprint = Math.max(dims.width, dims.depth);
    this.calibratedDims = {
      width: dims.width,
      height: dims.totalHeight,
      depth: dims.depth,
      midHeight: dims.midHeight,
    };
    const pedScale = Math.max(0.68, Math.min(1.48, footprint * 0.56));
    this.pedestal.group.scale.setScalar(pedScale);
    this.shieldBaseScale = Math.max(
      0.7,
      Math.min(1.28, Math.max(dims.totalHeight * 0.58, footprint * 0.36))
    );
    return entity;
  }

  mountProceduralSerpentineDragon(desc) {
    const proc = buildSerpentineDragonModel({
      targetHeight: desc.targetHeight,
      variant: desc.speciesKey === 'rayquaza-mega' ? 'mega' : 'classic',
    });
    this.proceduralRig = proc;
    this.attachNormalizedEntity(proc.root, desc, proc.materialEntries);
  }

  mountGltfModel(gltf, desc) {
    const cloned = cloneSkinnedScene(gltf.scene);

    let mixer = null;
    const clips = pickBestClips(gltf.animations || []);
    if (clips.idle) {
      mixer = new THREE.AnimationMixer(cloned);
      const act = mixer.clipAction(clips.idle);
      act.play();
      mixer.update(0.16);
      this.activeAction = act;
    }

    const matEntries = [];
    cloned.traverse((child) => {
      if (!child.isMesh) return;
      child.castShadow = true;
      child.receiveShadow = true;
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      const clonedMats = mats.map((mat) => {
        if (!mat) return mat;
        const m = mat.clone();
        if (m.map) {
          m.map.colorSpace = THREE.SRGBColorSpace;
          m.map.anisotropy = 4;
        }
        if ('roughness' in m && typeof m.roughness === 'number') {
          m.roughness = Math.min(0.92, Math.max(0.45, m.roughness));
        }
        if ('metalness' in m && typeof m.metalness === 'number') {
          m.metalness = Math.min(0.28, m.metalness);
        }
        if ('envMapIntensity' in m) {
          m.envMapIntensity = 0.65;
        }
        if ('emissiveIntensity' in m && typeof m.emissiveIntensity === 'number') {
          m.emissiveIntensity = Math.min(0.45, m.emissiveIntensity);
        }
        matEntries.push({
          mat: m,
          baseEmissive: m.emissive ? m.emissive.clone() : new THREE.Color(0x000000),
          baseEmissiveIntensity: m.emissiveIntensity || 0,
        });
        return m;
      });
      child.material = Array.isArray(child.material) ? clonedMats : clonedMats[0];
    });

    const boneMap = !mixer ? relaxStaticPoseBones(cloned) : null;
    this.mixer = mixer;
    this.clips = clips;
    this.boneMap = boneMap;
    this.attachNormalizedEntity(cloned, desc, matEntries);
  }

  mountFallbackSprite(desc) {
    const fb = createFallbackBillboardSprite(desc.artworkUrl, desc.accentHex, desc.targetHeight);
    this.billboardFallback = fb;
    this.attachNormalizedEntity(fb.group, desc, []);
  }

  getHeadHeight() {
    return this.calibratedDims?.height || this.descriptor?.targetHeight || 1.3;
  }

  getMidHeight() {
    return this.calibratedDims?.midHeight || 0.92;
  }

  update({
    unit,
    opponentUnit,
    worldPos,
    dtSec,
    elapsedSec,
    isMoving,
    reducedMotion = false,
    cameraQuaternion = null,
    finisher = null,
    ballTransition = null,
  }) {
    if (!unit) {
      this.root.visible = false;
      return;
    }
    this.root.visible = true;
    this.root.position.set(worldPos.x, 0, worldPos.z);

    // Smooth yaw facing toward opponent or movement impulse
    let targetYaw = this.currentYaw;
    if (opponentUnit?.position) {
      const dx = opponentUnit.position.x - unit.position.x;
      const dy = opponentUnit.position.y - unit.position.y;
      if (Math.hypot(dx, dy) > 4) {
        targetYaw = Math.atan2(dx, dy);
      }
    }
    let deltaYaw = targetYaw - this.currentYaw;
    while (deltaYaw > Math.PI) deltaYaw -= Math.PI * 2;
    while (deltaYaw < -Math.PI) deltaYaw += Math.PI * 2;
    this.currentYaw += deltaYaw * Math.min(1, dtSec * 12);

    this.modelAnchor.rotation.set(0, this.currentYaw, 0);

    // Spin volumetric loading vortex while GLB downloads
    if (this.loadingVortex?.visible) {
      this.loadingVortexOrb.rotation.y = elapsedSec * 3.2;
      this.loadingVortexRing.rotation.z = elapsedSec * 4.4;
      const vp = 0.92 + Math.sin(elapsedSec * 7.5) * 0.1;
      this.loadingVortex.scale.setScalar(vp);
    }

    // Billboard fallback always faces camera
    if (this.billboardFallback && cameraQuaternion) {
      this.billboardFallback.group.rotation.y = -this.currentYaw;
      this.billboardFallback.billboardPlane.quaternion.copy(cameraQuaternion);
    }

    // Always restore clean default scale & visibility unless actively in send-out/recall or KO dissolve
    this.modelAnchor.scale.set(1, 1, 1);
    this.modelAnchor.visible = true;

    // Trainer Poké Ball Send-Out / Recall Choreography (supports both 3D GLB & sprite billboards!)
    if (ballTransition && (ballTransition.mode === 'send_out' || ballTransition.mode === 'recall')) {
      const p = Math.max(0, Math.min(1, Number(ballTransition.progress) || 0));
      this.protectShield.group.visible = false;
      this.pedestal.outer.rotation.z = elapsedSec * (this.side === 'A' ? 1.8 : -1.8);

      if (ballTransition.mode === 'send_out') {
        if (p < 0.56) {
          this.modelAnchor.visible = false;
          this.modelAnchor.scale.setScalar(0.01);
          return;
        }
        const matT = Math.min(1, (p - 0.56) / 0.34);
        const elastic =
          matT < 0.78
            ? 0.06 + (matT / 0.78) * 1.02
            : 1.08 - ((matT - 0.78) / 0.22) * 0.08;
        this.modelAnchor.visible = true;
        this.modelAnchor.scale.setScalar(Math.max(0.05, elastic));
        this.modelAnchor.position.set(0, Math.sin(matT * Math.PI) * 0.24, 0);
        this.modelAnchor.rotation.set(0, this.currentYaw, 0);
        const energyFade = Math.max(0, 1 - matT * 1.15);
        for (const entry of this.meshMaterials) {
          if (!entry.mat?.emissive) continue;
          if (energyFade > 0.04) {
            entry.mat.emissive.setHex(this.side === 'A' ? 0x67e8f9 : 0xfde047);
            entry.mat.emissiveIntensity = energyFade * 1.45;
          } else {
            entry.mat.emissive.copy(entry.baseEmissive);
            entry.mat.emissiveIntensity = entry.baseEmissiveIntensity;
          }
        }
        return;
      }

      // Recall mode ('switch' or 'ko'): compress into crimson-gold sphere & stream into Trainer's open Poké Ball
      if (p >= 0.84) {
        this.modelAnchor.visible = false;
        return;
      }
      const recT = Math.max(0, (p - 0.14) / 0.7);
      const shrink = Math.max(0.05, 1 - Math.pow(recT, 1.3));
      this.modelAnchor.visible = true;
      this.modelAnchor.scale.set(
        shrink * (1 - recT * 0.25),
        shrink * (1 + recT * 0.32),
        shrink * (1 - recT * 0.25)
      );
      if (ballTransition.handWorldPos && worldPos) {
        const dx = (ballTransition.handWorldPos.x - worldPos.x) * Math.pow(recT, 1.35);
        const dy = Math.max(0, (ballTransition.handWorldPos.y - (worldPos.y || 0)) * Math.pow(recT, 1.15));
        const dz = (ballTransition.handWorldPos.z - worldPos.z) * Math.pow(recT, 1.35);
        this.modelAnchor.position.set(dx, dy, dz);
      } else {
        this.modelAnchor.position.set(0, recT * 1.3, 0);
      }
      if (ballTransition.isKo) {
        this.modelAnchor.rotation.x = -0.32 * (0.35 + recT * 0.65);
        this.modelAnchor.rotation.z = (this.side === 'A' ? 1 : -1) * 0.22 * recT;
      }
      for (const entry of this.meshMaterials) {
        if (!entry.mat?.emissive) continue;
        entry.mat.emissive.setHex(recT > 0.45 ? 0xfff7ed : 0xff2255);
        entry.mat.emissiveIntensity = 0.55 + recT * 1.35;
      }
      return;
    }

    // Cinematic KO Finisher recall scale-dissolve for defeated Pokémon
    const isFinisherLoser = Boolean(
      finisher &&
        finisher.phase &&
        finisher.phase !== 'none' &&
        !finisher.completed &&
        finisher.loser?.side === this.side
    );

    if (isFinisherLoser) {
      this.protectShield.group.visible = false;
      if (finisher.phase === 'slowmo_impact') {
        const recT = Math.min(1, finisher.elapsed / 0.6);
        this.modelAnchor.rotation.x = -0.32 * Math.sin(recT * Math.PI * 0.65);
        this.modelAnchor.rotation.z = (this.side === 'A' ? 1 : -1) * 0.14 * recT;
        this.modelAnchor.position.set(0, 0.12 * Math.sin(recT * Math.PI), 0);
        for (const entry of this.meshMaterials) {
          if (!entry.mat?.emissive) continue;
          entry.mat.emissive.setHex(0xfbbf24);
          entry.mat.emissiveIntensity = 0.65 * Math.max(0.15, 1 - recT);
        }
        return;
      }

      if (finisher.phase === 'ko_recall') {
        const rp = Math.max(0, Math.min(1, finisher.recallProgress || 0));
        if (rp >= 0.96) {
          this.modelAnchor.visible = false;
          return;
        }
        const shrink = Math.max(0.04, 1 - Math.pow(rp, 1.35));
        this.modelAnchor.scale.set(
          shrink * (1 - rp * 0.25),
          shrink * (1 + rp * 0.35),
          shrink * (1 - rp * 0.25)
        );
        this.modelAnchor.rotation.x = -0.35 * (0.4 + rp * 0.6);
        this.modelAnchor.rotation.z = (this.side === 'A' ? 1 : -1) * 0.22 * rp;
        this.modelAnchor.position.set(0, rp * 1.15, 0);
        for (const entry of this.meshMaterials) {
          if (!entry.mat?.emissive) continue;
          entry.mat.emissive.setHex(rp > 0.45 ? 0xfff7ed : 0xfbbf24);
          entry.mat.emissiveIntensity = 0.45 + rp * 1.35;
        }
        return;
      }

      if (
        finisher.phase === 'winner_spotlight' ||
        finisher.phase === 'dramatic_breath' ||
        finisher.phase === 'fade_out' ||
        finisher.phase === 'exit_fade'
      ) {
        this.modelAnchor.visible = false;
        return;
      }
    }

    // Faint collapse pose (fallback when not inside cinematic KO finisher)
    if (unit.fainted) {
      this.modelAnchor.rotation.z = Math.PI * 0.42;
      this.modelAnchor.position.y = -Math.min(0.18, this.getHeadHeight() * 0.14);
      this.protectShield.group.visible = false;
      return;
    }

    // Lunge / Attack procedural punch + lean
    let lungeForward = 0;
    let lungePitch = 0;
    let hitTilt = 0;
    let hitShakeX = 0;

    if (!reducedMotion) {
      if ((unit.lungeTimerMs || 0) > 0) {
        const p = Math.min(1, unit.lungeTimerMs / 240);
        const arc = Math.sin(p * Math.PI);
        lungeForward = unit.attackAnimDelivery === 'lunge' ? arc * 0.72 : arc * 0.34;
        lungePitch = arc * 0.28;
      }

      if ((unit.hitReactionMs || 0) > 0) {
        const hp = Math.min(1, unit.hitReactionMs / 320);
        hitTilt = -Math.sin(hp * Math.PI) * (unit.hitReactionCrit ? 0.38 : 0.24);
        hitShakeX = Math.sin(elapsedSec * 52) * 0.08 * hp;
      }

      const strideBob = isMoving
        ? Math.abs(Math.sin(elapsedSec * 11)) * 0.08
        : 0;
      const moveLean = isMoving ? 0.14 : 0;

      const forwardX = Math.sin(this.currentYaw) * lungeForward;
      const forwardZ = Math.cos(this.currentYaw) * lungeForward;
      this.modelAnchor.position.set(forwardX + hitShakeX, strideBob, forwardZ);
      this.modelAnchor.rotation.x = lungePitch + moveLean + hitTilt;
    } else {
      this.modelAnchor.position.set(0, 0, 0);
      this.modelAnchor.rotation.x = 0;
    }

    // Universal non-distorting idle animation (hover bob for flyers/serpents, breathing pulse for grounded)
    this.entityHandle?.updateIdle(elapsedSec, {
      isMoving,
      fainted: unit.fainted,
      reducedMotion,
    });

    // Update procedural S-coil dragon wave OR GLTF AnimationMixer / skeleton breathing
    const lungeProgress = (unit.lungeTimerMs || 0) > 0
      ? Math.sin(Math.min(1, unit.lungeTimerMs / 240) * Math.PI)
      : 0;

    if (this.proceduralRig) {
      this.proceduralRig.update(elapsedSec, {
        isMoving,
        lungeProgress,
        fainted: unit.fainted,
        reducedMotion,
      });
    } else if (!reducedMotion && this.mixer && this.clips?.idle) {
      const isTrueIdle = /idle|stand|wait|breathe/i.test(this.clips.idle.name || '');
      if (isTrueIdle) {
        this.mixer.update(dtSec * (isMoving ? 1.45 : 1.0));
      } else {
        const windowMax = Math.min(0.45, this.clips.idle.duration || 0.45);
        this.animCursor += dtSec * this.animDir * (isMoving ? 0.55 : 0.32);
        if (this.animCursor >= windowMax) {
          this.animCursor = windowMax;
          this.animDir = -1;
        } else if (this.animCursor <= 0.12) {
          this.animCursor = 0.12;
          this.animDir = 1;
        }
        this.mixer.setTime(this.animCursor);
      }
    } else if (!reducedMotion && this.boneMap) {
      const speed = isMoving ? 6.5 : 2.2;
      for (const b of this.boneMap.breathNodes) {
        b.node.rotation.x = b.baseRot.x + Math.sin(elapsedSec * speed) * 0.032;
      }
      for (const b of this.boneMap.headNodes) {
        b.node.rotation.y = b.baseRot.y + Math.sin(elapsedSec * 1.1) * 0.06;
      }
      for (const b of this.boneMap.tailNodes) {
        b.node.rotation.y = b.baseRot.y + Math.sin(elapsedSec * 3.1) * 0.1;
      }
    }

    // Hit emissive flash
    const flashing = (unit.flashTimerMs || 0) > 0;
    for (const entry of this.meshMaterials) {
      if (!entry.mat?.emissive) continue;
      if (flashing) {
        entry.mat.emissive.setHex(unit.hitReactionCrit ? 0xfbbf24 : 0xffffff);
        entry.mat.emissiveIntensity = 0.75;
      } else {
        entry.mat.emissive.copy(entry.baseEmissive);
        entry.mat.emissiveIntensity = entry.baseEmissiveIntensity;
      }
    }

    // Protect holographic dome + ripple response
    const protectActive = (unit.protectRemainingMs || 0) > 0;
    this.protectShield.group.visible = protectActive;
    if (protectActive) {
      const ripple = (unit.protectRippleMs || 0) > 0 ? Math.sin(elapsedSec * 40) * 0.06 : 0;
      const pulse = 1 + Math.sin(elapsedSec * 5) * 0.025 + ripple;
      this.protectShield.group.scale.setScalar(pulse * this.shieldBaseScale);
      this.protectShield.wire.rotation.y = elapsedSec * 1.4;
      this.protectShield.domeMat.opacity = (unit.protectRippleMs || 0) > 0 ? 0.45 : 0.28;
    }

    // Subtle pedestal rotation
    this.pedestal.outer.rotation.z = elapsedSec * (this.side === 'A' ? 0.45 : -0.45);
  }
}
