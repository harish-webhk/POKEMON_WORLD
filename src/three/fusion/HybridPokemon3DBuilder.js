import * as THREE from 'three';
import { resolveArenaPokemon3DDescriptor } from '../arena3d/Arena3DPokemonManager.js';
import { loadPartnerGlbModel } from '../gltfPartnerLoader.js';
import { disposeThreeHierarchy } from '../materialHelpers.js';
import { TYPE_ACCENT_HEX } from '../pokemon3dRegistry.js';

/**
 * Curated high-fidelity species genetic palettes & anatomical graft families for
 * iconic Legendaries, Mega Evolutions, and popular species. Every other Pokémon
 * (#1–1025+) automatically derives a rich 3-tone elemental genome profile from its
 * real types, archetype, and form classification.
 */
const ICONIC_SPECIES_GENOMES = {
  'rayquaza-mega': {
    primaryHex: '#10B981',
    accentHex: '#0F172A',
    emissiveHex: '#FACC15',
    highlightHex: '#EF4444',
    metalness: 0.34,
    roughness: 0.36,
    graftFamily: 'serpentine-dragon',
    isMegaGenome: true,
    label: 'Mega Dragon Delta Genome',
  },
  rayquaza: {
    primaryHex: '#10B981',
    accentHex: '#1E293B',
    emissiveHex: '#FACC15',
    highlightHex: '#EF4444',
    metalness: 0.28,
    roughness: 0.42,
    graftFamily: 'serpentine-dragon',
    label: 'Sky Dragon Genome',
  },
  lugia: {
    primaryHex: '#E2E8F0',
    accentHex: '#1D4ED8',
    emissiveHex: '#38BDF8',
    highlightHex: '#818CF8',
    metalness: 0.22,
    roughness: 0.38,
    graftFamily: 'winged-crest',
    label: 'Silver Guardian Genome',
  },
  'ho-oh': {
    primaryHex: '#EF4444',
    accentHex: '#FACC15',
    emissiveHex: '#FB923C',
    highlightHex: '#22C55E',
    metalness: 0.26,
    roughness: 0.38,
    graftFamily: 'winged-crest',
    label: 'Rainbow Phoenix Genome',
  },
  mewtwo: {
    primaryHex: '#DDD6FE',
    accentHex: '#7C3AED',
    emissiveHex: '#C084FC',
    highlightHex: '#EC4899',
    metalness: 0.18,
    roughness: 0.42,
    graftFamily: 'phantom-crown',
    label: 'Psionic Apex Genome',
  },
  gengar: {
    primaryHex: '#6D28D9',
    accentHex: '#2E1065',
    emissiveHex: '#F43F5E',
    highlightHex: '#A855F7',
    metalness: 0.16,
    roughness: 0.52,
    graftFamily: 'phantom-crown',
    label: 'Shadow Phantom Genome',
  },
  charizard: {
    primaryHex: '#F97316',
    accentHex: '#0F766E',
    emissiveHex: '#FACC15',
    highlightHex: '#EF4444',
    metalness: 0.22,
    roughness: 0.44,
    graftFamily: 'winged-crest',
    label: 'Inferno Draconic Genome',
  },
  'charizard-mega-x': {
    primaryHex: '#1E293B',
    accentHex: '#0284C7',
    emissiveHex: '#38BDF8',
    highlightHex: '#60A5FA',
    metalness: 0.36,
    roughness: 0.34,
    graftFamily: 'winged-crest',
    isMegaGenome: true,
    label: 'Blue-Flame Mega Genome',
  },
  lucario: {
    primaryHex: '#2563EB',
    accentHex: '#1E293B',
    emissiveHex: '#38BDF8',
    highlightHex: '#FACC15',
    metalness: 0.34,
    roughness: 0.38,
    graftFamily: 'aura-hydro',
    label: 'Steel Aura Genome',
  },
  garchomp: {
    primaryHex: '#1D4ED8',
    accentHex: '#DC2626',
    emissiveHex: '#FACC15',
    highlightHex: '#38BDF8',
    metalness: 0.26,
    roughness: 0.42,
    graftFamily: 'serpentine-dragon',
    label: 'Mach Landshark Genome',
  },
  metagross: {
    primaryHex: '#64748B',
    accentHex: '#CBD5E1',
    emissiveHex: '#38BDF8',
    highlightHex: '#F43F5E',
    metalness: 0.62,
    roughness: 0.26,
    graftFamily: 'armored-crystal',
    label: 'Titanium Supercomputer Genome',
  },
  arceus: {
    primaryHex: '#F8FAFC',
    accentHex: '#FACC15',
    emissiveHex: '#FDE047',
    highlightHex: '#38BDF8',
    metalness: 0.38,
    roughness: 0.3,
    graftFamily: 'armored-crystal',
    isMegaGenome: true,
    label: 'Alpha Creator Genome',
  },
  giratina: {
    primaryHex: '#475569',
    accentHex: '#18181B',
    emissiveHex: '#EF4444',
    highlightHex: '#FACC15',
    metalness: 0.36,
    roughness: 0.38,
    graftFamily: 'serpentine-dragon',
    label: 'Distortion Antimatter Genome',
  },
  kyogre: {
    primaryHex: '#0284C7',
    accentHex: '#0F172A',
    emissiveHex: '#38BDF8',
    highlightHex: '#F43F5E',
    metalness: 0.28,
    roughness: 0.34,
    graftFamily: 'aura-hydro',
    label: 'Abyssal Leviathan Genome',
  },
  groudon: {
    primaryHex: '#DC2626',
    accentHex: '#1C1917',
    emissiveHex: '#FB923C',
    highlightHex: '#FACC15',
    metalness: 0.34,
    roughness: 0.42,
    graftFamily: 'armored-crystal',
    label: 'Continental Magma Genome',
  },
  pikachu: {
    primaryHex: '#FACC15',
    accentHex: '#92400E',
    emissiveHex: '#FEF08A',
    highlightHex: '#EF4444',
    metalness: 0.16,
    roughness: 0.46,
    graftFamily: 'armored-crystal',
    label: 'Volt Surge Genome',
  },
  greninja: {
    primaryHex: '#1D4ED8',
    accentHex: '#0F172A',
    emissiveHex: '#38BDF8',
    highlightHex: '#F43F5E',
    metalness: 0.24,
    roughness: 0.4,
    graftFamily: 'aura-hydro',
    label: 'Shadow Shinobi Genome',
  },
  gardevoir: {
    primaryHex: '#F8FAFC',
    accentHex: '#10B981',
    emissiveHex: '#F472B6',
    highlightHex: '#34D399',
    metalness: 0.18,
    roughness: 0.38,
    graftFamily: 'winged-crest',
    label: 'Embrace Astral Genome',
  },
  umbreon: {
    primaryHex: '#18181B',
    accentHex: '#334155',
    emissiveHex: '#FACC15',
    highlightHex: '#38BDF8',
    metalness: 0.24,
    roughness: 0.4,
    graftFamily: 'phantom-crown',
    label: 'Moonlight Ring Genome',
  },
};

function inferGraftFamilyFromTraits(speciesKey, types = [], archetype = 'bipedal') {
  const t0 = String(types[0] || '').toLowerCase();
  const t1 = String(types[1] || '').toLowerCase();
  if (archetype === 'serpentine' || t0 === 'dragon' || t1 === 'dragon') {
    return 'serpentine-dragon';
  }
  if (t0 === 'ghost' || t0 === 'dark' || t0 === 'psychic' || t1 === 'ghost' || t1 === 'dark') {
    return 'phantom-crown';
  }
  if (archetype === 'flyer' || t0 === 'flying' || t0 === 'fire' || t0 === 'fairy') {
    return 'winged-crest';
  }
  if (t0 === 'steel' || t0 === 'rock' || t0 === 'ice' || t0 === 'electric' || t0 === 'ground') {
    return 'armored-crystal';
  }
  return 'aura-hydro';
}

export function resolveSecondaryGenomeProfile(secondaryPokemon, descriptor = null) {
  const speciesKey = String(descriptor?.speciesKey || secondaryPokemon?.name || '')
    .trim()
    .toLowerCase();
  const types = [secondaryPokemon?.primary_type, secondaryPokemon?.secondary_type]
    .filter(Boolean)
    .map((t) => String(t).toLowerCase());
  const isMegaOrSpecial =
    /mega|primal|gmax|origin|ultra|eternamax/i.test(speciesKey) ||
    /mega|primal|gmax/i.test(String(secondaryPokemon?.display_name || '')) ||
    ['mega', 'gmax', 'battle-only'].includes(String(secondaryPokemon?.form_classification || ''));

  if (ICONIC_SPECIES_GENOMES[speciesKey]) {
    return {
      ...ICONIC_SPECIES_GENOMES[speciesKey],
      isMegaGenome: Boolean(ICONIC_SPECIES_GENOMES[speciesKey].isMegaGenome || isMegaOrSpecial),
    };
  }

  // Strip form suffix to see if base species has an iconic palette
  const baseKey = speciesKey.replace(/-(mega(-[xy])?|gmax|primal|origin|alola|galar|hisui)$/i, '');
  if (ICONIC_SPECIES_GENOMES[baseKey]) {
    return {
      ...ICONIC_SPECIES_GENOMES[baseKey],
      isMegaGenome: isMegaOrSpecial,
    };
  }

  const primaryType = types[0] || descriptor?.primaryType || 'psychic';
  const secondaryType = types[1] || primaryType;
  const primaryHex = TYPE_ACCENT_HEX[primaryType] || '#A855F7';
  const emissiveHex = TYPE_ACCENT_HEX[secondaryType] || '#20E6F0';

  return {
    primaryHex,
    accentHex: '#1E293B',
    emissiveHex,
    highlightHex: emissiveHex,
    metalness: ['steel', 'rock', 'ice', 'dragon'].includes(primaryType) ? 0.38 : 0.22,
    roughness: 0.4,
    graftFamily: inferGraftFamilyFromTraits(speciesKey, types, descriptor?.archetype),
    isMegaGenome: isMegaOrSpecial,
    label: `${primaryType.toUpperCase()} Genome`,
  };
}

function isFacialDetailMaterial(matName = '', meshName = '') {
  const combined = `${matName} ${meshName}`.toLowerCase();
  return /eye|iris|pupil|mouth|tongue|teeth|brow|face|blink/i.test(combined);
}

/**
 * Infuses the Primary Pokémon's 3D meshes with the Secondary Pokémon's chromatic DNA,
 * preserving crisp eye/facial textures while smoothly transforming scales, wings, and armor
 * into a unified hybrid palette.
 */
function applyHybridMaterialInfusion(root, profile, primaryHexFallback = '#C084FC') {
  const targetPrimary = new THREE.Color(profile.primaryHex || '#10B981');
  const targetAccent = new THREE.Color(profile.accentHex || '#1E293B');
  const targetEmissive = new THREE.Color(profile.emissiveHex || primaryHexFallback);
  const animatedEmissives = [];

  let meshIndex = 0;
  root.traverse((node) => {
    if (!node?.isMesh) return;
    node.castShadow = true;
    node.receiveShadow = true;

    const origMats = Array.isArray(node.material) ? node.material : [node.material];
    const clonedMats = origMats.map((origMat) => {
      if (!origMat || typeof origMat.clone !== 'function') return origMat;
      const mat = origMat.clone();
      const matName = String(mat.name || '');
      const meshName = String(node.name || '');

      if (isFacialDetailMaterial(matName, meshName)) {
        // Keep eyes crisp and expressive, adding only a subtle hybrid emissive glint
        if ('emissive' in mat && mat.emissive) {
          mat.emissive.lerp(targetEmissive, 0.22);
          mat.emissiveIntensity = Math.max(mat.emissiveIntensity || 0, 0.25);
        }
        mat.needsUpdate = true;
        return mat;
      }

      // Alternate smoothly between Secondary primary tint and accent tint across body/wing parts
      const isSecondaryPart =
        /wing|fin|tail|horn|crest|spike|armor|shell|mane|scarf|cape|plate/i.test(
          `${matName} ${meshName}`
        ) || meshIndex % 3 === 1;

      if ('color' in mat && mat.color) {
        const blendColor = isSecondaryPart ? targetPrimary : targetPrimary.clone().lerp(targetAccent, 0.25);
        const blendWeight = mat.map ? (isSecondaryPart ? 0.44 : 0.34) : isSecondaryPart ? 0.65 : 0.5;
        mat.color.lerp(blendColor, blendWeight);
      }

      if ('emissive' in mat && mat.emissive) {
        const emissiveMix = isSecondaryPart ? targetEmissive : targetPrimary;
        mat.emissive.lerp(emissiveMix, 0.35);
        mat.emissiveIntensity = isSecondaryPart ? 0.24 : 0.12;
        animatedEmissives.push({
          mat,
          baseIntensity: mat.emissiveIntensity,
        });
      }

      if ('metalness' in mat && typeof mat.metalness === 'number') {
        mat.metalness = Math.min(0.68, Math.max(mat.metalness, profile.metalness || 0.26));
      }
      if ('roughness' in mat && typeof mat.roughness === 'number') {
        mat.roughness = Math.max(0.24, Math.min(0.65, profile.roughness || 0.4));
      }
      mat.needsUpdate = true;
      return mat;
    });

    node.material = Array.isArray(node.material) ? clonedMats : clonedMats[0];
    meshIndex += 1;
  });

  return animatedEmissives;
}

/**
 * Constructs anatomically proportioned, PBR-shaded 3D Secondary traits grafted cleanly
 * onto the Primary Pokémon's measured bounding anchors (crown, spine, shoulders, aura plane).
 */
function buildSecondaryAnatomicalGrafts(bounds, profile, { isMegaFusion = false } = {}) {
  const graftRoot = new THREE.Group();
  graftRoot.name = 'hybrid_secondary_anatomical_grafts';

  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  bounds.getSize(size);
  bounds.getCenter(center);

  const h = Math.max(0.9, size.y);
  const w = Math.max(0.7, size.x);
  const d = Math.max(0.6, size.z);
  const crownY = bounds.max.y - h * 0.08;
  const shoulderY = bounds.min.y + h * 0.62;
  const backZ = center.z - d * 0.22;
  const headZ = center.z + d * 0.16;

  const primaryMat = new THREE.MeshStandardMaterial({
    color: profile.primaryHex,
    metalness: Math.min(0.6, (profile.metalness || 0.28) + 0.12),
    roughness: Math.max(0.22, (profile.roughness || 0.38) - 0.06),
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: profile.accentHex,
    metalness: 0.45,
    roughness: 0.32,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: profile.emissiveHex,
    emissive: profile.emissiveHex,
    emissiveIntensity: 1.05,
    metalness: 0.25,
    roughness: 0.2,
  });
  const highlightMat = new THREE.MeshStandardMaterial({
    color: profile.highlightHex || profile.emissiveHex,
    emissive: profile.highlightHex || profile.emissiveHex,
    emissiveIntensity: 0.55,
    metalness: 0.3,
    roughness: 0.28,
  });

  const animatedParts = {
    tendrils: [],
    wingPlumes: [],
    orbitGroup: null,
    megaRing: null,
  };

  // Clean holographic elemental containment aura (avoids crude primitive cones/tubes glued onto meshes)
  const auraRadius = Math.max(w, d) * 0.62;
  const energyBandMat = new THREE.MeshStandardMaterial({
    color: profile.emissiveHex,
    emissive: profile.emissiveHex,
    emissiveIntensity: 1.15,
    metalness: 0.2,
    roughness: 0.2,
    transparent: true,
    opacity: 0.72,
  });

  // Lower swirling containment energy ring
  const lowerAura = new THREE.Mesh(
    new THREE.TorusGeometry(auraRadius, 0.014 * h, 12, 64),
    energyBandMat
  );
  lowerAura.position.set(center.x, bounds.min.y + h * 0.26, center.z);
  lowerAura.rotation.set(Math.PI / 2 - 0.16, 0.12, 0);
  graftRoot.add(lowerAura);

  // Orbiting subtle secondary elemental energy motes
  const orbitGroup = new THREE.Group();
  orbitGroup.position.set(center.x, shoulderY, center.z);
  const moteCount = isMegaFusion || profile.isMegaGenome ? 6 : 4;
  for (let k = 0; k < moteCount; k += 1) {
    const angle = (k * Math.PI * 2) / moteCount;
    const mote = new THREE.Mesh(
      new THREE.SphereGeometry(0.032 * h, 12, 12),
      k % 2 === 0 ? glowMat : highlightMat
    );
    mote.position.set(
      Math.cos(angle) * auraRadius * 1.05,
      Math.sin(angle * 2) * 0.12 * h,
      Math.sin(angle) * auraRadius * 1.05
    );
    orbitGroup.add(mote);
  }
  graftRoot.add(orbitGroup);
  animatedParts.orbitGroup = orbitGroup;

  // Back resonance halo ring for Mega / Legendary / Dragon fusions
  if (isMegaFusion || profile.isMegaGenome || profile.graftFamily === 'serpentine-dragon') {
    const megaRingGroup = new THREE.Group();
    megaRingGroup.position.set(center.x, shoulderY + 0.04 * h, backZ - d * 0.28);

    const outerHalo = new THREE.Mesh(
      new THREE.TorusGeometry(h * 0.52, 0.014 * h, 12, 64),
      energyBandMat
    );
    megaRingGroup.add(outerHalo);

    graftRoot.add(megaRingGroup);
    animatedParts.megaRing = megaRingGroup;
  }

  return { graftRoot, animatedParts };
}

/**
 * Builds a complete, unified, high-resolution 3D Hybrid Pokémon model inside a single
 * Three.js Group by loading the Primary verified `.glb` mesh, infusing the Secondary
 * Pokémon's chromatic DNA across materials, and grafting anatomically anchored 3D
 * Secondary biological traits.
 */
export async function buildHybridPokemon3DModel({ primary, secondary, fusion }) {
  const primaryDesc = resolveArenaPokemon3DDescriptor({
    pokemonId: primary?.id,
    speciesId: primary?.species_id || primary?.id,
    name: primary?.name || primary?.display_name,
    displayName: primary?.display_name || primary?.name,
    types: [primary?.primary_type, primary?.secondary_type].filter(Boolean),
    artworkUrl: primary?.artworkUrl,
  });

  const secondaryDesc = resolveArenaPokemon3DDescriptor({
    pokemonId: secondary?.id,
    speciesId: secondary?.species_id || secondary?.id,
    name: secondary?.name || secondary?.display_name,
    displayName: secondary?.display_name || secondary?.name,
    types: [secondary?.primary_type, secondary?.secondary_type].filter(Boolean),
    artworkUrl: secondary?.artworkUrl,
  });

  // Prefer Primary GLB as core body; if Primary lacks a GLB, use Secondary GLB & infuse Primary's genome
  let baseDesc = primaryDesc;
  let donorPokemon = secondary;
  let donorDesc = secondaryDesc;

  let loaded = primaryDesc?.glbUrl
    ? await loadPartnerGlbModel(primaryDesc.glbUrl, {
        targetHeight: 1.66,
        maxExtent: 2.08,
        hoverY: primaryDesc.isAerial || primaryDesc.archetype === 'serpentine' ? 0.24 : 0.04,
      }).catch(() => null)
    : null;

  if (!loaded && secondaryDesc?.glbUrl) {
    baseDesc = secondaryDesc;
    donorPokemon = primary;
    donorDesc = primaryDesc;
    loaded = await loadPartnerGlbModel(secondaryDesc.glbUrl, {
      targetHeight: 1.66,
      maxExtent: 2.08,
      hoverY: secondaryDesc.isAerial || secondaryDesc.archetype === 'serpentine' ? 0.24 : 0.04,
    }).catch(() => null);
  }

  const profile = resolveSecondaryGenomeProfile(donorPokemon, donorDesc);
  const isMegaFusion =
    profile.isMegaGenome ||
    /mega|primal|gmax|origin|ultra/i.test(String(fusion?.name || '')) ||
    /mega|primal|gmax/i.test(String(primary?.display_name || ''));

  const hybridRoot = new THREE.Group();
  hybridRoot.name = `hybrid_3d_${fusion?.uid || 'specimen'}`;

  let animatedEmissives = [];
  let animatedParts = { tendrils: [], wingPlumes: [], orbitGroup: null, megaRing: null };
  let isTrue3DModel = false;

  if (loaded?.group) {
    isTrue3DModel = true;

    // Subtle proportion adaptation toward Secondary's build (keeps anatomy natural)
    const speedRatio = Number(fusion?.stats?.speed || 90) / 100;
    const bulkRatio = Number(fusion?.stats?.defense || 90) / 100;
    const xStretch = Math.max(0.94, Math.min(1.07, 0.98 + (bulkRatio - 0.9) * 0.08));
    const yStretch = Math.max(0.96, Math.min(1.08, 0.99 + (speedRatio - 0.9) * 0.07));
    loaded.group.scale.multiply(new THREE.Vector3(xStretch, yStretch, 1));

    animatedEmissives = applyHybridMaterialInfusion(
      loaded.group,
      profile,
      TYPE_ACCENT_HEX[fusion?.primary_type] || '#C084FC'
    );

    hybridRoot.add(loaded.group);
    hybridRoot.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(loaded.group);

    const grafts = buildSecondaryAnatomicalGrafts(bounds, profile, { isMegaFusion });
    hybridRoot.add(grafts.graftRoot);
    animatedParts = grafts.animatedParts;
  } else {
    // High-resolution procedural sculpted elemental hybrid core (never pixel art!)
    const coreGeo = new THREE.IcosahedronGeometry(0.55, 2);
    const coreMat = new THREE.MeshStandardMaterial({
      color: profile.primaryHex,
      emissive: profile.emissiveHex,
      emissiveIntensity: 0.45,
      metalness: 0.55,
      roughness: 0.22,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    coreMesh.position.y = 0.95;
    hybridRoot.add(coreMesh);
    const bounds = new THREE.Box3().setFromObject(coreMesh);
    const grafts = buildSecondaryAnatomicalGrafts(bounds, profile, { isMegaFusion: true });
    hybridRoot.add(grafts.graftRoot);
    animatedParts = grafts.animatedParts;
  }

  // Final normalization so every hybrid fills the fusion chamber heroically without clipping
  hybridRoot.updateMatrixWorld(true);
  const finalBox = new THREE.Box3().setFromObject(hybridRoot);
  const finalSize = new THREE.Vector3();
  const finalCenter = new THREE.Vector3();
  finalBox.getSize(finalSize);
  finalBox.getCenter(finalCenter);

  const maxSpan = Math.max(finalSize.x, finalSize.y, finalSize.z, 0.01);
  if (maxSpan > 2.35) {
    const clampScale = 2.35 / maxSpan;
    hybridRoot.scale.multiplyScalar(clampScale);
    hybridRoot.updateMatrixWorld(true);
    const clampedBox = new THREE.Box3().setFromObject(hybridRoot);
    clampedBox.getCenter(finalCenter);
    hybridRoot.position.x -= finalCenter.x;
    hybridRoot.position.z -= finalCenter.z;
    hybridRoot.position.y -= clampedBox.min.y - 0.14;
  } else {
    hybridRoot.position.x -= finalCenter.x;
    hybridRoot.position.z -= finalCenter.z;
    hybridRoot.position.y -= finalBox.min.y - 0.14;
  }

  const baseRootY = hybridRoot.position.y;

  return {
    group: hybridRoot,
    isTrue3DModel,
    baseSpeciesKey: baseDesc?.speciesKey || 'unknown',
    donorSpeciesKey: donorDesc?.speciesKey || 'unknown',
    profile,
    update(time, dt, reducedMotion = false) {
      if (loaded?.update) {
        loaded.update(time, dt, reducedMotion);
      }
      if (reducedMotion) return;

      // Subtle levitation / heroic breathing bob
      hybridRoot.position.y = baseRootY + Math.sin(time * 2.0) * 0.045;

      // Undulate grafted dragon/aura energy tendrils
      for (const item of animatedParts.tendrils) {
        item.mesh.rotation.y = Math.sin(time * 2.6 + item.phase) * 0.08 * item.side;
        item.mesh.rotation.x = Math.cos(time * 2.1 + item.phase) * 0.045;
      }

      // Gently breathe grafted wing plumes
      for (const wing of animatedParts.wingPlumes) {
        wing.group.rotation.y = wing.baseRotY + Math.sin(time * 2.4) * 0.12 * wing.side;
      }

      // Orbit spectral/psychic orbs
      if (animatedParts.orbitGroup) {
        animatedParts.orbitGroup.rotation.y = time * 0.9;
      }

      // Rotate Mega/Delta resonance halo
      if (animatedParts.megaRing) {
        animatedParts.megaRing.rotation.z = time * 0.55;
      }

      // Soft pulsing bio-emissive sheen on infused hybrid scales/wings
      const pulse = 0.88 + Math.sin(time * 2.8) * 0.16;
      for (const entry of animatedEmissives) {
        entry.mat.emissiveIntensity = entry.baseIntensity * pulse;
      }
    },
    dispose() {
      disposeThreeHierarchy(hybridRoot);
    },
  };
}
