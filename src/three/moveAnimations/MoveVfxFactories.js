import * as THREE from 'three';

function colorOf(hex) {
  return new THREE.Color(hex || '#e2e8f0');
}

/**
 * Creates a continuous Flamethrower fire cone stream with orbiting flame cores & embers.
 */
function createFireStreamVisual(profile, radius) {
  const group = new THREE.Group();
  const primary = colorOf(profile.colors.primary);
  const secondary = colorOf(profile.colors.secondary);
  const core = colorOf(profile.colors.core);

  const outerJet = new THREE.Mesh(
    new THREE.ConeGeometry(radius * 1.45, 3.3, 14, 1, true),
    new THREE.MeshBasicMaterial({
      color: primary,
      transparent: true,
      opacity: 0.62,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  outerJet.rotation.x = -Math.PI / 2;
  group.add(outerJet);

  const innerCore = new THREE.Mesh(
    new THREE.ConeGeometry(radius * 0.72, 2.8, 12, 1, false),
    new THREE.MeshBasicMaterial({
      color: core,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  innerCore.rotation.x = -Math.PI / 2;
  group.add(innerCore);

  const flames = [];
  const sphereGeo = new THREE.SphereGeometry(radius * 0.62, 10, 10);
  for (let i = 0; i < 6; i += 1) {
    const f = new THREE.Mesh(
      sphereGeo,
      new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? secondary : core,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    f.position.set(
      Math.cos(i * 1.2) * radius * 0.45,
      Math.sin(i * 1.4) * radius * 0.45,
      -1.3 + i * 0.52
    );
    group.add(f);
    flames.push(f);
  }
  group.userData.animatedChildren = flames;
  group.userData.animKind = 'stream';
  return group;
}

/**
 * Creates a high-pressure swirling Hydro Pump / Water Cannon beam + foaming compression rings.
 */
function createWaterCannonVisual(profile, radius) {
  const group = new THREE.Group();
  const primary = colorOf(profile.colors.primary);
  const secondary = colorOf(profile.colors.secondary);
  const core = colorOf(profile.colors.core);

  const coreBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.55, radius * 0.78, 3.2, 14),
    new THREE.MeshBasicMaterial({ color: core, transparent: true, opacity: 0.92 })
  );
  coreBeam.rotation.x = Math.PI / 2;

  const waterJet = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 1.15, radius * 1.4, 3.35, 16, 1, true),
    new THREE.MeshBasicMaterial({
      color: primary,
      transparent: true,
      opacity: 0.56,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  waterJet.rotation.x = Math.PI / 2;

  const rings = [];
  for (let i = 0; i < 4; i += 1) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(radius * (1.1 + i * 0.14), radius * 0.14, 6, 20),
      new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? core : secondary,
        transparent: true,
        opacity: 0.8,
        blending: THREE.AdditiveBlending,
      })
    );
    ring.position.z = -1.1 + i * 0.75;
    group.add(ring);
    rings.push(ring);
  }

  group.add(waterJet, coreBeam);
  group.userData.animatedChildren = rings;
  group.userData.animKind = 'cannon_rings';
  return group;
}

/**
 * Creates jagged branching 3D lightning bolts for Thunderbolt / Thunder.
 */
function createLightningVisual(profile, radius, isSkyPillar = false) {
  const group = new THREE.Group();
  const primary = colorOf(profile.colors.primary);
  const core = colorOf(profile.colors.core);

  const boltMat = new THREE.MeshBasicMaterial({
    color: primary,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const coreMat = new THREE.MeshBasicMaterial({ color: core });

  const segCount = 6;
  for (let i = 0; i < segCount; i += 1) {
    const len = isSkyPillar ? 0.95 : 0.62;
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.24, radius * 0.34, len, 6), i % 2 === 0 ? boltMat : coreMat);
    if (isSkyPillar) {
      seg.position.set(
        (i % 2 === 0 ? 1 : -1) * 0.22,
        0.5 + i * 0.85,
        (i % 3 === 0 ? 0.14 : -0.14)
      );
      seg.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.28;
    } else {
      seg.rotation.x = Math.PI / 2;
      seg.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.32;
      seg.position.set((i % 2 === 0 ? 1 : -1) * 0.18, ((i % 3) - 1) * 0.12, -1.2 + i * 0.52);
    }
    group.add(seg);

    // Side branch fork
    if (i === 1 || i === 3) {
      const fork = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.22, 0.72, 5), boltMat);
      fork.position.copy(seg.position);
      fork.position.x += (i === 1 ? 0.32 : -0.32);
      fork.rotation.z = i === 1 ? -0.9 : 0.9;
      group.add(fork);
    }
  }

  group.userData.animKind = 'lightning_flicker';
  return group;
}

/**
 * Concentrated Ice Beam / Aurora / Solar Beam / Dragon Pulse / Flash Cannon 3D Beam.
 */
function createConcentratedBeamVisual(profile, radius) {
  const group = new THREE.Group();
  const primary = colorOf(profile.colors.primary);
  const secondary = colorOf(profile.colors.secondary);
  const core = colorOf(profile.colors.core);

  const coreRod = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.45, radius * 0.6, 3.2, 12),
    new THREE.MeshBasicMaterial({ color: core, transparent: true, opacity: 0.95 })
  );
  coreRod.rotation.x = Math.PI / 2;

  const sheath = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 1.08, radius * 1.28, 3.4, 14, 1, true),
    new THREE.MeshBasicMaterial({
      color: primary,
      transparent: true,
      opacity: 0.54,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  sheath.rotation.x = Math.PI / 2;

  // Ice crystals or prismatic spiral rings along beam
  const accents = [];
  const isIce = profile.type === 'ice';
  const accentGeo = isIce ? new THREE.OctahedronGeometry(radius * 0.58, 0) : new THREE.TorusGeometry(radius * 1.18, radius * 0.12, 6, 18);
  for (let i = 0; i < 4; i += 1) {
    const m = new THREE.Mesh(
      accentGeo,
      new THREE.MeshBasicMaterial({
        color: secondary,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
      })
    );
    m.position.z = -1.2 + i * 0.8;
    if (isIce) m.position.x = (i % 2 === 0 ? 1 : -1) * radius * 0.65;
    group.add(m);
    accents.push(m);
  }

  group.add(sheath, coreRod);
  group.userData.animatedChildren = accents;
  group.userData.animKind = 'cannon_rings';
  return group;
}

/**
 * Crescent Air Slash / Claw Slash / Bug Web / Dark Pulse projectile visuals.
 */
function createPatternedProjectileVisual(profile, radius) {
  const pattern = profile.pattern;
  const primary = colorOf(profile.colors.primary);
  const secondary = colorOf(profile.colors.secondary);
  const core = colorOf(profile.colors.core);
  const group = new THREE.Group();

  if (pattern === 'crescent_air_blades' || pattern === 'spinning_leaf_blades') {
    const blade = new THREE.Mesh(
      new THREE.TorusGeometry(radius * 1.75, radius * 0.22, 6, 18, Math.PI * 1.15),
      new THREE.MeshBasicMaterial({
        color: primary,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
      })
    );
    blade.rotation.x = Math.PI / 2;
    blade.rotation.z = -Math.PI * 0.08;
    const innerEdge = new THREE.Mesh(
      new THREE.TorusGeometry(radius * 1.45, radius * 0.12, 6, 18, Math.PI * 1.05),
      new THREE.MeshBasicMaterial({ color: core })
    );
    innerEdge.rotation.x = Math.PI / 2;
    group.add(blade, innerEdge);
    group.userData.ring = blade;
    return group;
  }

  if (pattern === 'fire_star_blast') {
    const coreSphere = new THREE.Mesh(
      new THREE.SphereGeometry(radius * 0.9, 12, 12),
      new THREE.MeshBasicMaterial({ color: core })
    );
    group.add(coreSphere);
    for (let i = 0; i < 5; i += 1) {
      const arm = new THREE.Mesh(
        new THREE.ConeGeometry(radius * 0.45, radius * 2.2, 5),
        new THREE.MeshBasicMaterial({
          color: primary,
          transparent: true,
          opacity: 0.85,
          blending: THREE.AdditiveBlending,
        })
      );
      const ang = (i / 5) * Math.PI * 2;
      arm.position.set(Math.cos(ang) * radius * 0.9, Math.sin(ang) * radius * 0.9, 0);
      arm.rotation.z = ang - Math.PI / 2;
      group.add(arm);
    }
    return group;
  }

  if (pattern === 'ice_crystal_spear' || pattern === 'flying_rock_barrage' || pattern === 'mud_clod_shot') {
    const geom =
      pattern === 'ice_crystal_spear'
        ? new THREE.OctahedronGeometry(radius * 1.1, 0)
        : new THREE.DodecahedronGeometry(radius * 0.95, 0);
    const mesh = new THREE.Mesh(
      geom,
      new THREE.MeshStandardMaterial({
        color: primary,
        emissive: secondary,
        emissiveIntensity: pattern === 'ice_crystal_spear' ? 0.65 : 0.18,
        roughness: pattern === 'ice_crystal_spear' ? 0.2 : 0.82,
      })
    );
    if (pattern === 'ice_crystal_spear') mesh.scale.set(0.65, 0.65, 2.2);
    group.add(mesh);
    group.userData.ring = mesh;
    return group;
  }

  // Distinct orb + orbiting motif (Moonblast lunar ring, Shadow Ball spectral wisps, Sludge droplets, Electro sparks)
  const coreSphere = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 0.72, 14, 14),
    new THREE.MeshBasicMaterial({ color: core })
  );
  const aura = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 1.25, 14, 14),
    new THREE.MeshBasicMaterial({
      color: primary,
      transparent: true,
      opacity: 0.68,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const orbitRing = new THREE.Mesh(
    new THREE.TorusGeometry(radius * 1.48, radius * 0.14, 6, 20),
    new THREE.MeshBasicMaterial({
      color: secondary,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
    })
  );
  group.add(aura, coreSphere, orbitRing);
  group.userData.ring = orbitRing;
  return group;
}

/**
 * Factory building the projectile/beam mesh for a given MoveAnimationProfile.
 */
export function buildMoveProjectileOrBeamMesh(profile, radius = 0.42) {
  let mesh;
  if (profile.pattern === 'continuous_fire_stream' || profile.pattern === 'ember_sparks') {
    mesh = createFireStreamVisual(profile, radius);
  } else if (profile.pattern === 'high_pressure_water_cannon' || profile.pattern === 'water_droplet_jet') {
    mesh = createWaterCannonVisual(profile, radius);
  } else if (profile.pattern === 'branching_lightning_bolt') {
    mesh = createLightningVisual(profile, radius, false);
  } else if (profile.delivery === 'beam') {
    mesh = createConcentratedBeamVisual(profile, radius);
  } else {
    mesh = createPatternedProjectileVisual(profile, radius);
  }
  return mesh;
}

/**
 * Builds rich 3D burst, Earthquake fissure, Vortex storm, Slash arc, Status Sword orbit, or Barrier FX!
 */
export function buildMoveArenaEffectVisual(fx, radius3d = 1.1) {
  const profile = fx.moveProfile || {
    type: fx.moveType || 'normal',
    pattern: fx.kind || 'impact',
    colors: { primary: '#e2e8f0', secondary: '#94a3b8', core: '#ffffff' },
  };
  const primary = colorOf(profile.colors?.primary);
  const secondary = colorOf(profile.colors?.secondary);
  const core = colorOf(profile.colors?.core);
  const group = new THREE.Group();
  const pattern = profile.pattern || fx.kind;
  const maxTtl = Math.max(180, fx.maxTtlMs || fx.ttlMs || 520);

  // 1. EARTHQUAKE / BULLDOZE / GROUND FISSURE & ERUPTION
  if (
    pattern === 'earthquake_fissures' ||
    pattern === 'bulldoze_shockwave' ||
    pattern === 'tectonic_pillar_eruption' ||
    pattern === 'jagged_stone_spires'
  ) {
    const isErupt = pattern === 'tectonic_pillar_eruption' || pattern === 'jagged_stone_spires';
    const rockCount = isErupt ? 7 : 10;
    const pillars = [];
    const fissures = [];

    for (let i = 0; i < (isErupt ? 4 : 7); i += 1) {
      const fissure = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.05, radius3d * (1.8 + (i % 2) * 0.7)),
        new THREE.MeshBasicMaterial({
          color: core,
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
        })
      );
      fissure.rotation.y = (i / (isErupt ? 4 : 7)) * Math.PI * 2;
      fissure.position.y = 0.04;
      group.add(fissure);
      fissures.push(fissure);
    }

    for (let i = 0; i < rockCount; i += 1) {
      const ang = (i / rockCount) * Math.PI * 2;
      const dist = isErupt ? 0.45 + (i % 2) * 0.35 : 0.9 + (i % 3) * 0.75;
      const spire = new THREE.Mesh(
        new THREE.ConeGeometry(0.24 + (i % 3) * 0.08, 1.15 + (i % 3) * 0.45, 5),
        new THREE.MeshStandardMaterial({
          color: primary,
          emissive: secondary,
          emissiveIntensity: 0.25,
          roughness: 0.85,
        })
      );
      spire.position.set(Math.cos(ang) * dist, 0.45, Math.sin(ang) * dist);
      spire.rotation.z = (Math.random() - 0.5) * 0.35;
      group.add(spire);
      pillars.push({ mesh: spire, maxH: 1 + (i % 3) * 0.3 });
    }

    const shockRing = new THREE.Mesh(
      new THREE.RingGeometry(0.4, 0.72, 32),
      new THREE.MeshBasicMaterial({
        color: primary,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
      })
    );
    shockRing.rotation.x = -Math.PI / 2;
    shockRing.position.y = 0.05;
    group.add(shockRing);

    return {
      group,
      update(ttlMs) {
        const p = Math.max(0, Math.min(1, 1 - ttlMs / maxTtl));
        const rise = p < 0.35 ? p / 0.35 : 1 - (p - 0.35) / 0.65;
        shockRing.scale.setScalar(0.8 + p * radius3d * 2.5);
        shockRing.material.opacity = (1 - p) * 0.85;
        for (const f of fissures) {
          f.scale.z = Math.min(1.5, 0.3 + p * 1.4);
          f.material.opacity = (1 - p) * 0.9;
        }
        for (const st of pillars) {
          st.mesh.scale.y = Math.max(0.05, rise * st.maxH);
          st.mesh.position.y = st.mesh.scale.y * 0.48;
        }
      },
    };
  }

  // 2. VORTEX STORMS (Fire Spin, Whirlpool, Hurricane, Blizzard, Petal Blizzard, Sand Tomb)
  if (
    pattern === 'flame_vortex' ||
    pattern === 'water_vortex' ||
    pattern === 'tornado_hurricane' ||
    pattern === 'blizzard_snowstorm' ||
    pattern === 'swirling_petal_cyclone' ||
    pattern === 'sand_vortex'
  ) {
    const bands = [];
    for (let i = 0; i < 5; i += 1) {
      const band = new THREE.Mesh(
        new THREE.TorusGeometry(0.45 + i * 0.24, 0.08, 8, 24),
        new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? primary : core,
          transparent: true,
          opacity: 0.78,
          blending: THREE.AdditiveBlending,
        })
      );
      band.rotation.x = Math.PI / 2;
      band.position.y = 0.28 + i * 0.42;
      group.add(band);
      bands.push(band);
    }
    return {
      group,
      update(ttlMs, elapsedSec) {
        const p = Math.max(0, Math.min(1, 1 - ttlMs / maxTtl));
        for (let i = 0; i < bands.length; i += 1) {
          bands[i].rotation.z = elapsedSec * (8 + i * 2);
          bands[i].scale.setScalar(0.8 + Math.sin(p * Math.PI) * 0.55);
          bands[i].material.opacity = (1 - p) * 0.8;
        }
      },
    };
  }

  // 3. SKY STRIKES (Thunder Pillar, Draco Meteor, Icicle Crash, Rock Slide, Future Sight)
  if (
    pattern === 'sky_thunder_pillar' ||
    pattern === 'draco_meteor_barrage' ||
    pattern === 'falling_icicle_spires' ||
    pattern === 'falling_boulder_slide' ||
    pattern === 'astral_sky_sigil'
  ) {
    if (pattern === 'sky_thunder_pillar') {
      const bolt = createLightningVisual(profile, 0.45, true);
      group.add(bolt);
      return {
        group,
        update(ttlMs, elapsedSec) {
          const p = Math.max(0, Math.min(1, 1 - ttlMs / maxTtl));
          bolt.visible = Math.sin(elapsedSec * 48) > -0.45;
          bolt.scale.setScalar(1 + (1 - p) * 0.25);
        },
      };
    }

    const drops = [];
    const dropGeo =
      pattern === 'falling_icicle_spires'
        ? new THREE.ConeGeometry(0.22, 1.0, 5)
        : new THREE.DodecahedronGeometry(0.32, 0);
    for (let i = 0; i < 4; i += 1) {
      const m = new THREE.Mesh(
        dropGeo,
        new THREE.MeshStandardMaterial({
          color: i % 2 === 0 ? primary : secondary,
          emissive: core,
          emissiveIntensity: pattern === 'draco_meteor_barrage' ? 0.85 : 0.25,
          roughness: 0.4,
        })
      );
      if (pattern === 'falling_icicle_spires') m.rotation.x = Math.PI;
      m.position.set(((i % 2) - 0.5) * 1.1, 4.5 + i * 0.7, ((i > 1 ? 1 : -1) * 0.55));
      group.add(m);
      drops.push({ mesh: m, startY: m.position.y });
    }
    return {
      group,
      update(ttlMs) {
        const p = Math.max(0, Math.min(1, 1 - ttlMs / maxTtl));
        for (const d of drops) {
          d.mesh.position.y = Math.max(0.28, d.startY * (1 - p * 1.15));
          d.mesh.rotation.x += 0.08;
        }
      },
    };
  }

  // 4. CLAW / X-SCISSOR / VINE WHIP / PHYSICAL SLASH ARCS & SWORDS DANCE ORBITS
  if (
    pattern === 'orbiting_energy_swords' ||
    pattern === 'dragon_claw_crescents' ||
    pattern === 'neon_x_scissor_slash' ||
    pattern === 'shadow_crescent_slash' ||
    pattern === 'metallic_claw_slash' ||
    pattern === 'triple_claw_slash'
  ) {
    const isSwords = pattern === 'orbiting_energy_swords';
    const bladeCount = isSwords ? 6 : 3;
    const blades = [];
    for (let i = 0; i < bladeCount; i += 1) {
      const blade = new THREE.Mesh(
        isSwords
          ? new THREE.ConeGeometry(0.11, 0.95, 4)
          : new THREE.TorusGeometry(0.85, 0.075, 6, 18, Math.PI * 0.85),
        new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? primary : core,
          transparent: true,
          opacity: 0.92,
          blending: THREE.AdditiveBlending,
        })
      );
      if (isSwords) {
        const a = (i / bladeCount) * Math.PI * 2;
        blade.position.set(Math.cos(a) * 1.1, 1.1, Math.sin(a) * 1.1);
        blade.rotation.z = Math.PI;
      } else {
        blade.position.y = 0.95;
        blade.rotation.z = -0.6 + i * 0.6;
        blade.rotation.y = (i - 1) * 0.35;
      }
      group.add(blade);
      blades.push({ mesh: blade, baseAng: (i / bladeCount) * Math.PI * 2 });
    }
    return {
      group,
      update(ttlMs, elapsedSec) {
        const p = Math.max(0, Math.min(1, 1 - ttlMs / maxTtl));
        for (const b of blades) {
          if (isSwords) {
            const a = b.baseAng + elapsedSec * 5.2;
            b.mesh.position.set(Math.cos(a) * 1.1, 0.95 + Math.sin(elapsedSec * 4) * 0.25, Math.sin(a) * 1.1);
          } else {
            b.mesh.scale.setScalar(0.75 + p * 0.85);
            b.mesh.material.opacity = 1 - p;
          }
        }
      },
    };
  }

  // 5. DEFAULT RADIAL BURST / HEAL HALO / TIDAL WAVE RING
  const ringMat = new THREE.MeshBasicMaterial({
    color: primary,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.88,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const shockRing = new THREE.Mesh(new THREE.RingGeometry(0.35, 0.68, 28), ringMat);
  shockRing.rotation.x = -Math.PI / 2;
  group.add(shockRing);

  const particles = [];
  const sparkGeo = new THREE.OctahedronGeometry(0.14, 0);
  for (let i = 0; i < 10; i += 1) {
    const sp = new THREE.Mesh(
      sparkGeo,
      new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? primary : secondary,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
      })
    );
    const ang = (i / 10) * Math.PI * 2;
    group.add(sp);
    particles.push({ mesh: sp, vx: Math.cos(ang) * 2.8, vy: 1.6 + (i % 3) * 0.65, vz: Math.sin(ang) * 2.8 });
  }

  return {
    group,
    update(ttlMs) {
      const p = Math.max(0, Math.min(1, 1 - ttlMs / maxTtl));
      shockRing.scale.setScalar(0.6 + p * radius3d * 2.3);
      ringMat.opacity = (1 - p) * 0.88;
      const tSec = p * (maxTtl / 1000);
      for (const sp of particles) {
        sp.mesh.position.set(sp.vx * tSec, Math.max(0.08, 0.72 + sp.vy * tSec - 3.2 * tSec * tSec), sp.vz * tSec);
        sp.mesh.material.opacity = Math.max(0, 1 - p);
      }
    },
  };
}
