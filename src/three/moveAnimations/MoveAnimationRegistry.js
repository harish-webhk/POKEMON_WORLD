import { getMoveType3DEffect } from './MoveTypeEffectRegistry.js';

/**
 * Explicit Move-Level 3D Animation Specifications mapped by normalized move slug.
 * Each profile dictates exact delivery geometry, sequence timings, body motion,
 * battlefield interaction, camera focus, and synthesized sound preset so moves
 * of the same type stay visually distinct (e.g., Flamethrower vs Fire Blast vs
 * Flare Blitz vs Fire Spin).
 */
export const EXPLICIT_MOVE_ANIMATIONS = Object.freeze({
  // ======================== FIRE ========================
  flamethrower: {
    animId: 'fire_flamethrower',
    family: 'elemental_stream',
    delivery: 'beam',
    pattern: 'continuous_fire_stream',
    chargeMs: 120,
    durationMs: 620,
    windupPose: 'lean_back_roar',
    envReaction: 'fire_glow',
    cameraCue: 'beam_track',
    soundPreset: 'fire_stream',
  },
  'fire-blast': {
    animId: 'fire_blast_star',
    family: 'elemental_burst',
    delivery: 'projectile',
    pattern: 'fire_star_blast',
    chargeMs: 220,
    durationMs: 740,
    windupPose: 'charge_aura',
    envReaction: 'fire_glow',
    cameraCue: 'impact_focus',
    soundPreset: 'fire_blast',
  },
  'fire-spin': {
    animId: 'fire_spin_vortex',
    family: 'vortex_trap',
    delivery: 'aoe_vortex',
    pattern: 'flame_vortex',
    chargeMs: 100,
    durationMs: 780,
    windupPose: 'spin_cast',
    envReaction: 'fire_glow',
    cameraCue: 'target_focus',
    soundPreset: 'fire_stream',
  },
  ember: {
    animId: 'fire_ember_volleys',
    family: 'projectile_barrage',
    delivery: 'projectile',
    pattern: 'ember_sparks',
    chargeMs: 60,
    durationMs: 440,
    windupPose: 'quick_snap',
    envReaction: 'none',
    cameraCue: 'standard',
    soundPreset: 'fire_stream',
  },
  'heat-wave': {
    animId: 'fire_heat_wave',
    family: 'aoe_wave',
    delivery: 'aoe_wave',
    pattern: 'heat_wave_arc',
    chargeMs: 140,
    durationMs: 680,
    windupPose: 'roar_surge',
    envReaction: 'fire_glow',
    cameraCue: 'wide_arena',
    soundPreset: 'fire_blast',
  },
  'flare-blitz': {
    animId: 'fire_flare_blitz',
    family: 'coated_charge',
    delivery: 'lunge',
    pattern: 'flame_cloak_charge',
    chargeMs: 180,
    durationMs: 620,
    windupPose: 'rush_charge',
    envReaction: 'fire_glow',
    cameraCue: 'attacker_follow',
    soundPreset: 'fire_blast',
  },
  overheat: {
    animId: 'fire_overheat',
    family: 'nova_explosion',
    delivery: 'aoe_wave',
    pattern: 'solar_flare_nova',
    chargeMs: 280,
    durationMs: 820,
    windupPose: 'charge_aura',
    envReaction: 'fire_glow',
    cameraCue: 'impact_focus',
    soundPreset: 'fire_blast',
  },
  'fire-punch': {
    animId: 'fire_punch_strike',
    family: 'physical_strike',
    delivery: 'lunge',
    pattern: 'elemental_punch',
    chargeMs: 80,
    durationMs: 460,
    windupPose: 'punch_lunge',
    envReaction: 'fire_glow',
    cameraCue: 'impact_focus',
    soundPreset: 'fighting_strike',
  },
  'fire-fang': {
    animId: 'fire_fang_bite',
    family: 'physical_bite',
    delivery: 'lunge',
    pattern: 'elemental_bite',
    chargeMs: 70,
    durationMs: 450,
    windupPose: 'bite_lunge',
    envReaction: 'fire_glow',
    cameraCue: 'impact_focus',
    soundPreset: 'fire_stream',
  },

  // ======================== WATER ========================
  'water-gun': {
    animId: 'water_gun_jet',
    family: 'elemental_stream',
    delivery: 'projectile',
    pattern: 'water_droplet_jet',
    chargeMs: 60,
    durationMs: 450,
    windupPose: 'quick_snap',
    envReaction: 'water_splash',
    cameraCue: 'standard',
    soundPreset: 'water_cannon',
  },
  'hydro-pump': {
    animId: 'water_hydro_pump',
    family: 'pressurized_cannon',
    delivery: 'beam',
    pattern: 'high_pressure_water_cannon',
    chargeMs: 180,
    durationMs: 720,
    windupPose: 'lean_back_roar',
    envReaction: 'water_splash',
    cameraCue: 'beam_track',
    soundPreset: 'water_cannon',
  },
  'hydro-cannon': {
    animId: 'water_hydro_cannon',
    family: 'pressurized_cannon',
    delivery: 'beam',
    pattern: 'high_pressure_water_cannon',
    chargeMs: 260,
    durationMs: 820,
    windupPose: 'charge_aura',
    envReaction: 'water_splash',
    cameraCue: 'impact_focus',
    soundPreset: 'water_cannon',
  },
  surf: {
    animId: 'water_surf_wave',
    family: 'tsunami_wave',
    delivery: 'aoe_wave',
    pattern: 'advancing_tidal_wave',
    chargeMs: 120,
    durationMs: 760,
    windupPose: 'roar_surge',
    envReaction: 'water_splash',
    cameraCue: 'wide_arena',
    soundPreset: 'water_wave',
  },
  'water-pulse': {
    animId: 'water_pulse_rings',
    family: 'sonic_rings',
    delivery: 'projectile',
    pattern: 'water_sonic_pulse',
    chargeMs: 90,
    durationMs: 520,
    windupPose: 'spin_cast',
    envReaction: 'water_splash',
    cameraCue: 'standard',
    soundPreset: 'water_wave',
  },
  'aqua-jet': {
    animId: 'water_aqua_jet',
    family: 'coated_charge',
    delivery: 'lunge',
    pattern: 'water_aura_rush',
    chargeMs: 40,
    durationMs: 420,
    windupPose: 'rush_charge',
    envReaction: 'water_splash',
    cameraCue: 'attacker_follow',
    soundPreset: 'water_cannon',
  },
  'aqua-tail': {
    animId: 'water_aqua_tail',
    family: 'physical_tail',
    delivery: 'lunge',
    pattern: 'water_tail_sweep',
    chargeMs: 70,
    durationMs: 480,
    windupPose: 'tail_whip',
    envReaction: 'water_splash',
    cameraCue: 'impact_focus',
    soundPreset: 'water_wave',
  },
  whirlpool: {
    animId: 'water_whirlpool',
    family: 'vortex_trap',
    delivery: 'aoe_vortex',
    pattern: 'water_vortex',
    chargeMs: 110,
    durationMs: 760,
    windupPose: 'spin_cast',
    envReaction: 'water_splash',
    cameraCue: 'target_focus',
    soundPreset: 'water_wave',
  },

  // ======================== ELECTRIC ========================
  thunderbolt: {
    animId: 'electric_thunderbolt',
    family: 'lightning_strike',
    delivery: 'beam',
    pattern: 'branching_lightning_bolt',
    chargeMs: 110,
    durationMs: 580,
    windupPose: 'charge_aura',
    envReaction: 'electric_flash',
    cameraCue: 'beam_track',
    soundPreset: 'electric_bolt',
  },
  thunder: {
    animId: 'electric_thunder_sky',
    family: 'sky_lightning',
    delivery: 'sky_strike',
    pattern: 'sky_thunder_pillar',
    chargeMs: 200,
    durationMs: 760,
    windupPose: 'roar_surge',
    envReaction: 'electric_flash',
    cameraCue: 'target_focus',
    soundPreset: 'electric_bolt',
  },
  'thunder-wave': {
    animId: 'electric_thunder_wave',
    family: 'electric_pulse',
    delivery: 'projectile',
    pattern: 'electric_ring_wave',
    chargeMs: 60,
    durationMs: 480,
    windupPose: 'quick_snap',
    envReaction: 'electric_flash',
    cameraCue: 'standard',
    soundPreset: 'electric_bolt',
  },
  'volt-tackle': {
    animId: 'electric_volt_tackle',
    family: 'coated_charge',
    delivery: 'lunge',
    pattern: 'electric_cloak_charge',
    chargeMs: 140,
    durationMs: 580,
    windupPose: 'rush_charge',
    envReaction: 'electric_flash',
    cameraCue: 'attacker_follow',
    soundPreset: 'electric_bolt',
  },
  'wild-charge': {
    animId: 'electric_wild_charge',
    family: 'coated_charge',
    delivery: 'lunge',
    pattern: 'electric_cloak_charge',
    chargeMs: 110,
    durationMs: 520,
    windupPose: 'rush_charge',
    envReaction: 'electric_flash',
    cameraCue: 'attacker_follow',
    soundPreset: 'electric_bolt',
  },
  'electro-ball': {
    animId: 'electric_electro_ball',
    family: 'energy_sphere',
    delivery: 'projectile',
    pattern: 'crackling_plasma_sphere',
    chargeMs: 90,
    durationMs: 500,
    windupPose: 'spin_cast',
    envReaction: 'electric_flash',
    cameraCue: 'standard',
    soundPreset: 'electric_bolt',
  },
  discharge: {
    animId: 'electric_discharge',
    family: 'aoe_wave',
    delivery: 'aoe_wave',
    pattern: 'radial_lightning_arcs',
    chargeMs: 110,
    durationMs: 620,
    windupPose: 'charge_aura',
    envReaction: 'electric_flash',
    cameraCue: 'wide_arena',
    soundPreset: 'electric_bolt',
  },
  'thunder-punch': {
    animId: 'electric_thunder_punch',
    family: 'physical_strike',
    delivery: 'lunge',
    pattern: 'elemental_punch',
    chargeMs: 80,
    durationMs: 460,
    windupPose: 'punch_lunge',
    envReaction: 'electric_flash',
    cameraCue: 'impact_focus',
    soundPreset: 'fighting_strike',
  },

  // ======================== GROUND ========================
  earthquake: {
    animId: 'ground_earthquake',
    family: 'tectonic_quake',
    delivery: 'ground_quake',
    pattern: 'earthquake_fissures',
    chargeMs: 140,
    durationMs: 880,
    windupPose: 'ground_stomp',
    envReaction: 'arena_quake',
    cameraCue: 'wide_arena',
    soundPreset: 'ground_quake',
  },
  'earth-power': {
    animId: 'ground_earth_power',
    family: 'ground_eruption',
    delivery: 'ground_erupt',
    pattern: 'tectonic_pillar_eruption',
    chargeMs: 150,
    durationMs: 700,
    windupPose: 'ground_stomp',
    envReaction: 'arena_quake',
    cameraCue: 'target_focus',
    soundPreset: 'ground_quake',
  },
  dig: {
    animId: 'ground_dig_ambush',
    family: 'subterranean_strike',
    delivery: 'burrow_strike',
    pattern: 'dig_erupt_ambush',
    chargeMs: 220,
    durationMs: 740,
    windupPose: 'burrow_dive',
    envReaction: 'arena_quake',
    cameraCue: 'target_focus',
    soundPreset: 'ground_quake',
  },
  bulldoze: {
    animId: 'ground_bulldoze',
    family: 'tectonic_quake',
    delivery: 'ground_quake',
    pattern: 'bulldoze_shockwave',
    chargeMs: 100,
    durationMs: 640,
    windupPose: 'ground_stomp',
    envReaction: 'arena_quake',
    cameraCue: 'wide_arena',
    soundPreset: 'ground_quake',
  },
  'mud-shot': {
    animId: 'ground_mud_shot',
    family: 'projectile_barrage',
    delivery: 'projectile',
    pattern: 'mud_clod_shot',
    chargeMs: 60,
    durationMs: 460,
    windupPose: 'quick_snap',
    envReaction: 'none',
    cameraCue: 'standard',
    soundPreset: 'poison_splash',
  },
  'sand-tomb': {
    animId: 'ground_sand_tomb',
    family: 'vortex_trap',
    delivery: 'aoe_vortex',
    pattern: 'sand_vortex',
    chargeMs: 100,
    durationMs: 740,
    windupPose: 'spin_cast',
    envReaction: 'none',
    cameraCue: 'target_focus',
    soundPreset: 'ground_quake',
  },

  // ======================== ICE ========================
  'ice-beam': {
    animId: 'ice_beam_freeze',
    family: 'concentrated_beam',
    delivery: 'beam',
    pattern: 'freezing_crystal_beam',
    chargeMs: 120,
    durationMs: 660,
    windupPose: 'lean_back_roar',
    envReaction: 'ice_frost',
    cameraCue: 'beam_track',
    soundPreset: 'ice_beam',
  },
  blizzard: {
    animId: 'ice_blizzard_storm',
    family: 'weather_storm',
    delivery: 'aoe_vortex',
    pattern: 'blizzard_snowstorm',
    chargeMs: 180,
    durationMs: 840,
    windupPose: 'roar_surge',
    envReaction: 'ice_frost',
    cameraCue: 'wide_arena',
    soundPreset: 'ice_beam',
  },
  'ice-shard': {
    animId: 'ice_shard_spear',
    family: 'sharp_projectile',
    delivery: 'projectile',
    pattern: 'ice_crystal_spear',
    chargeMs: 40,
    durationMs: 380,
    windupPose: 'quick_snap',
    envReaction: 'ice_frost',
    cameraCue: 'standard',
    soundPreset: 'ice_beam',
  },
  'aurora-beam': {
    animId: 'ice_aurora_beam',
    family: 'concentrated_beam',
    delivery: 'beam',
    pattern: 'aurora_prism_beam',
    chargeMs: 110,
    durationMs: 600,
    windupPose: 'spin_cast',
    envReaction: 'ice_frost',
    cameraCue: 'beam_track',
    soundPreset: 'psychic_wave',
  },
  'icy-wind': {
    animId: 'ice_icy_wind',
    family: 'aoe_wave',
    delivery: 'aoe_wave',
    pattern: 'frost_gust_wave',
    chargeMs: 80,
    durationMs: 560,
    windupPose: 'roar_surge',
    envReaction: 'ice_frost',
    cameraCue: 'wide_arena',
    soundPreset: 'ice_beam',
  },
  'icicle-crash': {
    animId: 'ice_icicle_crash',
    family: 'sky_drop',
    delivery: 'sky_strike',
    pattern: 'falling_icicle_spires',
    chargeMs: 150,
    durationMs: 700,
    windupPose: 'ground_stomp',
    envReaction: 'ice_frost',
    cameraCue: 'target_focus',
    soundPreset: 'rock_crash',
  },
  'ice-punch': {
    animId: 'ice_punch_strike',
    family: 'physical_strike',
    delivery: 'lunge',
    pattern: 'elemental_punch',
    chargeMs: 80,
    durationMs: 460,
    windupPose: 'punch_lunge',
    envReaction: 'ice_frost',
    cameraCue: 'impact_focus',
    soundPreset: 'fighting_strike',
  },

  // ======================== GRASS ========================
  'vine-whip': {
    animId: 'grass_vine_whip',
    family: 'vine_strike',
    delivery: 'whip',
    pattern: 'extending_thorny_vines',
    chargeMs: 60,
    durationMs: 480,
    windupPose: 'tail_whip',
    envReaction: 'none',
    cameraCue: 'standard',
    soundPreset: 'grass_whip',
  },
  'power-whip': {
    animId: 'grass_power_whip',
    family: 'vine_strike',
    delivery: 'whip',
    pattern: 'extending_thorny_vines',
    chargeMs: 130,
    durationMs: 600,
    windupPose: 'tail_whip',
    envReaction: 'arena_quake',
    cameraCue: 'impact_focus',
    soundPreset: 'grass_whip',
  },
  'razor-leaf': {
    animId: 'grass_razor_leaf',
    family: 'projectile_barrage',
    delivery: 'projectile',
    pattern: 'spinning_leaf_blades',
    chargeMs: 60,
    durationMs: 460,
    windupPose: 'quick_snap',
    envReaction: 'none',
    cameraCue: 'standard',
    soundPreset: 'flying_slash',
  },
  'solar-beam': {
    animId: 'grass_solar_beam',
    family: 'solar_charge_beam',
    delivery: 'beam',
    pattern: 'solar_charge_hyper_beam',
    chargeMs: 320,
    durationMs: 860,
    windupPose: 'charge_aura',
    envReaction: 'sun_flash',
    cameraCue: 'beam_track',
    soundPreset: 'grass_beam',
  },
  'energy-ball': {
    animId: 'grass_energy_ball',
    family: 'energy_sphere',
    delivery: 'projectile',
    pattern: 'nature_energy_sphere',
    chargeMs: 100,
    durationMs: 520,
    windupPose: 'spin_cast',
    envReaction: 'none',
    cameraCue: 'standard',
    soundPreset: 'grass_beam',
  },
  'petal-blizzard': {
    animId: 'grass_petal_blizzard',
    family: 'weather_storm',
    delivery: 'aoe_vortex',
    pattern: 'swirling_petal_cyclone',
    chargeMs: 120,
    durationMs: 740,
    windupPose: 'spin_cast',
    envReaction: 'none',
    cameraCue: 'wide_arena',
    soundPreset: 'flying_slash',
  },
  'giga-drain': {
    animId: 'grass_giga_drain',
    family: 'drain_transfer',
    delivery: 'projectile',
    pattern: 'emerald_drain_wisps',
    chargeMs: 110,
    durationMs: 620,
    windupPose: 'spin_cast',
    envReaction: 'none',
    cameraCue: 'standard',
    soundPreset: 'heal_chime',
  },

  // ======================== PSYCHIC ========================
  psychic: {
    animId: 'psychic_telekinesis',
    family: 'telekinetic_wave',
    delivery: 'aoe_wave',
    pattern: 'telekinetic_rings_lift',
    chargeMs: 130,
    durationMs: 680,
    windupPose: 'spin_cast',
    envReaction: 'psychic_glow',
    cameraCue: 'target_focus',
    soundPreset: 'psychic_wave',
  },
  psybeam: {
    animId: 'psychic_psybeam',
    family: 'concentrated_beam',
    delivery: 'beam',
    pattern: 'psybeam_rings',
    chargeMs: 90,
    durationMs: 560,
    windupPose: 'spin_cast',
    envReaction: 'psychic_glow',
    cameraCue: 'beam_track',
    soundPreset: 'psychic_wave',
  },
  confusion: {
    animId: 'psychic_confusion',
    family: 'sonic_rings',
    delivery: 'projectile',
    pattern: 'psychic_pulse_rings',
    chargeMs: 60,
    durationMs: 440,
    windupPose: 'quick_snap',
    envReaction: 'none',
    cameraCue: 'standard',
    soundPreset: 'psychic_wave',
  },
  psyshock: {
    animId: 'psychic_psyshock',
    family: 'sky_drop',
    delivery: 'sky_strike',
    pattern: 'psychic_shock_pillar',
    chargeMs: 120,
    durationMs: 620,
    windupPose: 'charge_aura',
    envReaction: 'psychic_glow',
    cameraCue: 'target_focus',
    soundPreset: 'psychic_wave',
  },
  'future-sight': {
    animId: 'psychic_future_sight',
    family: 'sky_drop',
    delivery: 'sky_strike',
    pattern: 'astral_sky_sigil',
    chargeMs: 180,
    durationMs: 760,
    windupPose: 'spin_cast',
    envReaction: 'psychic_glow',
    cameraCue: 'target_focus',
    soundPreset: 'psychic_wave',
  },
  'zen-headbutt': {
    animId: 'psychic_zen_headbutt',
    family: 'coated_charge',
    delivery: 'lunge',
    pattern: 'psychic_headbutt_rush',
    chargeMs: 90,
    durationMs: 490,
    windupPose: 'headbutt_lunge',
    envReaction: 'psychic_glow',
    cameraCue: 'attacker_follow',
    soundPreset: 'fighting_strike',
  },

  // ======================== DRAGON ========================
  'dragon-pulse': {
    animId: 'dragon_pulse_beam',
    family: 'concentrated_beam',
    delivery: 'beam',
    pattern: 'dragon_pulse_stream',
    chargeMs: 130,
    durationMs: 640,
    windupPose: 'lean_back_roar',
    envReaction: 'dragon_flash',
    cameraCue: 'beam_track',
    soundPreset: 'dragon_beam',
  },
  'draco-meteor': {
    animId: 'dragon_draco_meteor',
    family: 'meteor_shower',
    delivery: 'sky_strike',
    pattern: 'draco_meteor_barrage',
    chargeMs: 240,
    durationMs: 900,
    windupPose: 'roar_surge',
    envReaction: 'arena_quake',
    cameraCue: 'wide_arena',
    soundPreset: 'fire_blast',
  },
  'dragon-claw': {
    animId: 'dragon_claw_slash',
    family: 'physical_claw',
    delivery: 'lunge',
    pattern: 'dragon_claw_crescents',
    chargeMs: 70,
    durationMs: 460,
    windupPose: 'claw_slash',
    envReaction: 'dragon_flash',
    cameraCue: 'impact_focus',
    soundPreset: 'dark_slash',
  },
  'dragon-rush': {
    animId: 'dragon_rush_charge',
    family: 'coated_charge',
    delivery: 'lunge',
    pattern: 'dragon_aura_charge',
    chargeMs: 130,
    durationMs: 560,
    windupPose: 'rush_charge',
    envReaction: 'dragon_flash',
    cameraCue: 'attacker_follow',
    soundPreset: 'dragon_beam',
  },
  outrage: {
    animId: 'dragon_outrage_frenzy',
    family: 'multi_strike',
    delivery: 'lunge',
    pattern: 'outrage_multi_frenzy',
    chargeMs: 110,
    durationMs: 680,
    windupPose: 'roar_surge',
    envReaction: 'dragon_flash',
    cameraCue: 'impact_focus',
    soundPreset: 'dragon_beam',
  },
  'dragon-ascent': {
    animId: 'flying_dragon_ascent',
    family: 'coated_charge',
    delivery: 'lunge',
    pattern: 'emerald_sky_dive',
    chargeMs: 180,
    durationMs: 720,
    windupPose: 'rush_charge',
    envReaction: 'dragon_flash',
    cameraCue: 'impact_focus',
    soundPreset: 'dragon_beam',
  },

  // ======================== ROCK & STEEL ========================
  'rock-slide': {
    animId: 'rock_slide_barrage',
    family: 'sky_drop',
    delivery: 'sky_strike',
    pattern: 'falling_boulder_slide',
    chargeMs: 120,
    durationMs: 700,
    windupPose: 'ground_stomp',
    envReaction: 'arena_quake',
    cameraCue: 'target_focus',
    soundPreset: 'rock_crash',
  },
  'stone-edge': {
    animId: 'rock_stone_edge',
    family: 'ground_eruption',
    delivery: 'ground_erupt',
    pattern: 'jagged_stone_spires',
    chargeMs: 100,
    durationMs: 620,
    windupPose: 'ground_stomp',
    envReaction: 'arena_quake',
    cameraCue: 'target_focus',
    soundPreset: 'rock_crash',
  },
  'rock-blast': {
    animId: 'rock_blast_barrage',
    family: 'projectile_barrage',
    delivery: 'projectile',
    pattern: 'flying_rock_barrage',
    chargeMs: 60,
    durationMs: 520,
    windupPose: 'quick_snap',
    envReaction: 'none',
    cameraCue: 'standard',
    soundPreset: 'rock_crash',
  },
  'power-gem': {
    animId: 'rock_power_gem',
    family: 'energy_sphere',
    delivery: 'projectile',
    pattern: 'prismatic_gem_beam',
    chargeMs: 90,
    durationMs: 520,
    windupPose: 'spin_cast',
    envReaction: 'none',
    cameraCue: 'standard',
    soundPreset: 'fairy_sparkle',
  },
  'iron-tail': {
    animId: 'steel_iron_tail',
    family: 'physical_tail',
    delivery: 'lunge',
    pattern: 'metallic_tail_slam',
    chargeMs: 90,
    durationMs: 520,
    windupPose: 'tail_whip',
    envReaction: 'arena_quake',
    cameraCue: 'impact_focus',
    soundPreset: 'steel_clang',
  },
  'flash-cannon': {
    animId: 'steel_flash_cannon',
    family: 'concentrated_beam',
    delivery: 'beam',
    pattern: 'metallic_laser_cannon',
    chargeMs: 140,
    durationMs: 620,
    windupPose: 'charge_aura',
    envReaction: 'steel_glint',
    cameraCue: 'beam_track',
    soundPreset: 'steel_clang',
  },
  'metal-claw': {
    animId: 'steel_metal_claw',
    family: 'physical_claw',
    delivery: 'lunge',
    pattern: 'metallic_claw_slash',
    chargeMs: 60,
    durationMs: 420,
    windupPose: 'claw_slash',
    envReaction: 'none',
    cameraCue: 'impact_focus',
    soundPreset: 'steel_clang',
  },
  'meteor-mash': {
    animId: 'steel_meteor_mash',
    family: 'physical_strike',
    delivery: 'lunge',
    pattern: 'meteor_steel_punch',
    chargeMs: 120,
    durationMs: 560,
    windupPose: 'punch_lunge',
    envReaction: 'steel_glint',
    cameraCue: 'impact_focus',
    soundPreset: 'steel_clang',
  },
  'bullet-punch': {
    animId: 'steel_bullet_punch',
    family: 'physical_strike',
    delivery: 'lunge',
    pattern: 'sonic_steel_punch',
    chargeMs: 30,
    durationMs: 380,
    windupPose: 'punch_lunge',
    envReaction: 'none',
    cameraCue: 'impact_focus',
    soundPreset: 'steel_clang',
  },

  // ======================== FLYING ========================
  'air-slash': {
    animId: 'flying_air_slash',
    family: 'wind_blade',
    delivery: 'projectile',
    pattern: 'crescent_air_blades',
    chargeMs: 70,
    durationMs: 480,
    windupPose: 'wing_gust',
    envReaction: 'none',
    cameraCue: 'standard',
    soundPreset: 'flying_slash',
  },
  hurricane: {
    animId: 'flying_hurricane',
    family: 'vortex_trap',
    delivery: 'aoe_vortex',
    pattern: 'tornado_hurricane',
    chargeMs: 160,
    durationMs: 820,
    windupPose: 'wing_gust',
    envReaction: 'wind_gust',
    cameraCue: 'wide_arena',
    soundPreset: 'flying_slash',
  },
  'aerial-ace': {
    animId: 'flying_aerial_ace',
    family: 'coated_charge',
    delivery: 'lunge',
    pattern: 'speed_slash_dash',
    chargeMs: 40,
    durationMs: 410,
    windupPose: 'rush_charge',
    envReaction: 'none',
    cameraCue: 'attacker_follow',
    soundPreset: 'flying_slash',
  },
  'brave-bird': {
    animId: 'flying_brave_bird',
    family: 'coated_charge',
    delivery: 'lunge',
    pattern: 'sky_aura_dive',
    chargeMs: 160,
    durationMs: 620,
    windupPose: 'rush_charge',
    envReaction: 'wind_gust',
    cameraCue: 'attacker_follow',
    soundPreset: 'flying_slash',
  },

  // ======================== DARK / GHOST / FAIRY / FIGHTING / BUG / POISON / NORMAL ========================
  'dark-pulse': {
    animId: 'dark_pulse_wave',
    family: 'sonic_rings',
    delivery: 'aoe_wave',
    pattern: 'dark_pulse_rings',
    chargeMs: 100,
    durationMs: 600,
    windupPose: 'spin_cast',
    envReaction: 'dark_dim',
    cameraCue: 'wide_arena',
    soundPreset: 'dark_slash',
  },
  'night-slash': {
    animId: 'dark_night_slash',
    family: 'physical_claw',
    delivery: 'lunge',
    pattern: 'shadow_crescent_slash',
    chargeMs: 60,
    durationMs: 440,
    windupPose: 'claw_slash',
    envReaction: 'dark_dim',
    cameraCue: 'impact_focus',
    soundPreset: 'dark_slash',
  },
  crunch: {
    animId: 'dark_crunch_bite',
    family: 'physical_bite',
    delivery: 'lunge',
    pattern: 'shadow_fang_chomp',
    chargeMs: 70,
    durationMs: 470,
    windupPose: 'bite_lunge',
    envReaction: 'none',
    cameraCue: 'impact_focus',
    soundPreset: 'dark_slash',
  },
  bite: {
    animId: 'dark_bite_chomp',
    family: 'physical_bite',
    delivery: 'lunge',
    pattern: 'fang_chomp',
    chargeMs: 50,
    durationMs: 420,
    windupPose: 'bite_lunge',
    envReaction: 'none',
    cameraCue: 'impact_focus',
    soundPreset: 'physical_impact',
  },
  'shadow-ball': {
    animId: 'ghost_shadow_ball',
    family: 'energy_sphere',
    delivery: 'projectile',
    pattern: 'spectral_shadow_orb',
    chargeMs: 100,
    durationMs: 520,
    windupPose: 'spin_cast',
    envReaction: 'dark_dim',
    cameraCue: 'standard',
    soundPreset: 'ghost_wisp',
  },
  'phantom-force': {
    animId: 'ghost_phantom_force',
    family: 'subterranean_strike',
    delivery: 'burrow_strike',
    pattern: 'spectral_vanish_ambush',
    chargeMs: 220,
    durationMs: 740,
    windupPose: 'vanish_phase',
    envReaction: 'dark_dim',
    cameraCue: 'target_focus',
    soundPreset: 'ghost_wisp',
  },
  'shadow-claw': {
    animId: 'ghost_shadow_claw',
    family: 'physical_claw',
    delivery: 'lunge',
    pattern: 'spectral_claw_slash',
    chargeMs: 65,
    durationMs: 440,
    windupPose: 'claw_slash',
    envReaction: 'dark_dim',
    cameraCue: 'impact_focus',
    soundPreset: 'ghost_wisp',
  },
  hex: {
    animId: 'ghost_hex_curse',
    family: 'vortex_trap',
    delivery: 'aoe_vortex',
    pattern: 'spectral_hex_sigil',
    chargeMs: 90,
    durationMs: 580,
    windupPose: 'spin_cast',
    envReaction: 'dark_dim',
    cameraCue: 'target_focus',
    soundPreset: 'ghost_wisp',
  },
  moonblast: {
    animId: 'fairy_moonblast',
    family: 'energy_sphere',
    delivery: 'projectile',
    pattern: 'lunar_moon_orb',
    chargeMs: 140,
    durationMs: 600,
    windupPose: 'spin_cast',
    envReaction: 'fairy_glow',
    cameraCue: 'standard',
    soundPreset: 'fairy_sparkle',
  },
  'dazzling-gleam': {
    animId: 'fairy_dazzling_gleam',
    family: 'aoe_wave',
    delivery: 'aoe_wave',
    pattern: 'radiant_starlight_burst',
    chargeMs: 110,
    durationMs: 640,
    windupPose: 'roar_surge',
    envReaction: 'fairy_glow',
    cameraCue: 'wide_arena',
    soundPreset: 'fairy_sparkle',
  },
  'play-rough': {
    animId: 'fairy_play_rough',
    family: 'multi_strike',
    delivery: 'lunge',
    pattern: 'playful_star_flurry',
    chargeMs: 90,
    durationMs: 580,
    windupPose: 'rush_charge',
    envReaction: 'fairy_glow',
    cameraCue: 'impact_focus',
    soundPreset: 'fairy_sparkle',
  },
  'draining-kiss': {
    animId: 'fairy_draining_kiss',
    family: 'drain_transfer',
    delivery: 'projectile',
    pattern: 'fairy_heart_drain',
    chargeMs: 70,
    durationMs: 520,
    windupPose: 'quick_snap',
    envReaction: 'fairy_glow',
    cameraCue: 'standard',
    soundPreset: 'heal_chime',
  },
  'close-combat': {
    animId: 'fighting_close_combat',
    family: 'multi_strike',
    delivery: 'lunge',
    pattern: 'rapid_fist_barrage',
    chargeMs: 80,
    durationMs: 660,
    windupPose: 'punch_lunge',
    envReaction: 'arena_quake',
    cameraCue: 'impact_focus',
    soundPreset: 'fighting_strike',
  },
  'aura-sphere': {
    animId: 'fighting_aura_sphere',
    family: 'energy_sphere',
    delivery: 'projectile',
    pattern: 'aura_energy_sphere',
    chargeMs: 110,
    durationMs: 520,
    windupPose: 'charge_aura',
    envReaction: 'none',
    cameraCue: 'standard',
    soundPreset: 'psychic_wave',
  },
  'focus-blast': {
    animId: 'fighting_focus_blast',
    family: 'energy_sphere',
    delivery: 'projectile',
    pattern: 'crimson_focus_orb',
    chargeMs: 180,
    durationMs: 640,
    windupPose: 'charge_aura',
    envReaction: 'arena_quake',
    cameraCue: 'impact_focus',
    soundPreset: 'fighting_strike',
  },
  'double-kick': {
    animId: 'fighting_double_kick',
    family: 'multi_strike',
    delivery: 'lunge',
    pattern: 'double_kick_combo',
    chargeMs: 60,
    durationMs: 520,
    windupPose: 'punch_lunge',
    envReaction: 'none',
    cameraCue: 'impact_focus',
    soundPreset: 'fighting_strike',
  },
  'sludge-bomb': {
    animId: 'poison_sludge_bomb',
    family: 'projectile_barrage',
    delivery: 'projectile',
    pattern: 'toxic_sludge_glob',
    chargeMs: 90,
    durationMs: 520,
    windupPose: 'quick_snap',
    envReaction: 'none',
    cameraCue: 'standard',
    soundPreset: 'poison_splash',
  },
  'sludge-wave': {
    animId: 'poison_sludge_wave',
    family: 'aoe_wave',
    delivery: 'aoe_wave',
    pattern: 'toxic_sludge_tsunami',
    chargeMs: 120,
    durationMs: 680,
    windupPose: 'roar_surge',
    envReaction: 'none',
    cameraCue: 'wide_arena',
    soundPreset: 'poison_splash',
  },
  'x-scissor': {
    animId: 'bug_x_scissor',
    family: 'physical_claw',
    delivery: 'lunge',
    pattern: 'neon_x_scissor_slash',
    chargeMs: 70,
    durationMs: 460,
    windupPose: 'claw_slash',
    envReaction: 'none',
    cameraCue: 'impact_focus',
    soundPreset: 'bug_buzz',
  },
  'bug-buzz': {
    animId: 'bug_buzz_rings',
    family: 'sonic_rings',
    delivery: 'aoe_wave',
    pattern: 'emerald_sonic_web',
    chargeMs: 90,
    durationMs: 580,
    windupPose: 'spin_cast',
    envReaction: 'none',
    cameraCue: 'standard',
    soundPreset: 'bug_buzz',
  },

  // ======================== NORMAL & PHYSICAL CLASSICS ========================
  'hyper-beam': {
    animId: 'normal_hyper_beam',
    family: 'concentrated_beam',
    delivery: 'beam',
    pattern: 'golden_hyper_beam',
    chargeMs: 260,
    durationMs: 840,
    windupPose: 'charge_aura',
    envReaction: 'sun_flash',
    cameraCue: 'beam_track',
    soundPreset: 'dragon_beam',
  },
  'giga-impact': {
    animId: 'normal_giga_impact',
    family: 'coated_charge',
    delivery: 'lunge',
    pattern: 'spiral_hyper_charge',
    chargeMs: 200,
    durationMs: 720,
    windupPose: 'rush_charge',
    envReaction: 'arena_quake',
    cameraCue: 'impact_focus',
    soundPreset: 'fighting_strike',
  },
  'body-slam': {
    animId: 'normal_body_slam',
    family: 'physical_slam',
    delivery: 'lunge',
    pattern: 'leap_body_slam',
    chargeMs: 100,
    durationMs: 520,
    windupPose: 'leap_slam',
    envReaction: 'arena_quake',
    cameraCue: 'impact_focus',
    soundPreset: 'ground_quake',
  },
  headbutt: {
    animId: 'normal_headbutt',
    family: 'physical_strike',
    delivery: 'lunge',
    pattern: 'headbutt_ram',
    chargeMs: 60,
    durationMs: 430,
    windupPose: 'headbutt_lunge',
    envReaction: 'none',
    cameraCue: 'impact_focus',
    soundPreset: 'physical_impact',
  },
  scratch: {
    animId: 'normal_scratch',
    family: 'physical_claw',
    delivery: 'lunge',
    pattern: 'triple_claw_slash',
    chargeMs: 40,
    durationMs: 380,
    windupPose: 'claw_slash',
    envReaction: 'none',
    cameraCue: 'impact_focus',
    soundPreset: 'physical_impact',
  },
  tackle: {
    animId: 'normal_tackle',
    family: 'physical_strike',
    delivery: 'lunge',
    pattern: 'body_rush_impact',
    chargeMs: 40,
    durationMs: 380,
    windupPose: 'rush_charge',
    envReaction: 'none',
    cameraCue: 'impact_focus',
    soundPreset: 'physical_impact',
  },
  'quick-attack': {
    animId: 'normal_quick_attack',
    family: 'coated_charge',
    delivery: 'lunge',
    pattern: 'speed_blur_dash',
    chargeMs: 25,
    durationMs: 330,
    windupPose: 'rush_charge',
    envReaction: 'none',
    cameraCue: 'attacker_follow',
    soundPreset: 'flying_slash',
  },
  'extreme-speed': {
    animId: 'normal_extreme_speed',
    family: 'coated_charge',
    delivery: 'lunge',
    pattern: 'speed_blur_dash',
    chargeMs: 25,
    durationMs: 340,
    windupPose: 'rush_charge',
    envReaction: 'none',
    cameraCue: 'attacker_follow',
    soundPreset: 'flying_slash',
  },

  // ======================== STATUS & SUPPORT ========================
  protect: {
    animId: 'status_protect',
    family: 'defense_barrier',
    delivery: 'status_self',
    pattern: 'hex_protect_dome',
    chargeMs: 20,
    durationMs: 520,
    windupPose: 'guard_brace',
    envReaction: 'none',
    cameraCue: 'standard',
    soundPreset: 'protect_shield',
  },
  detect: {
    animId: 'status_detect',
    family: 'defense_barrier',
    delivery: 'status_self',
    pattern: 'hex_protect_dome',
    chargeMs: 20,
    durationMs: 480,
    windupPose: 'guard_brace',
    envReaction: 'none',
    cameraCue: 'standard',
    soundPreset: 'protect_shield',
  },
  'swords-dance': {
    animId: 'status_swords_dance',
    family: 'status_buff',
    delivery: 'status_self',
    pattern: 'orbiting_energy_swords',
    chargeMs: 40,
    durationMs: 740,
    windupPose: 'roar_surge',
    envReaction: 'none',
    cameraCue: 'attacker_follow',
    soundPreset: 'steel_clang',
  },
  'calm-mind': {
    animId: 'status_calm_mind',
    family: 'status_buff',
    delivery: 'status_self',
    pattern: 'meditation_psy_rings',
    chargeMs: 40,
    durationMs: 680,
    windupPose: 'spin_cast',
    envReaction: 'psychic_glow',
    cameraCue: 'attacker_follow',
    soundPreset: 'psychic_wave',
  },
  agility: {
    animId: 'status_agility',
    family: 'status_buff',
    delivery: 'status_self',
    pattern: 'speed_wind_rings',
    chargeMs: 30,
    durationMs: 560,
    windupPose: 'rush_charge',
    envReaction: 'wind_gust',
    cameraCue: 'attacker_follow',
    soundPreset: 'flying_slash',
  },
  'dragon-dance': {
    animId: 'status_dragon_dance',
    family: 'status_buff',
    delivery: 'status_self',
    pattern: 'orbiting_energy_swords',
    chargeMs: 40,
    durationMs: 720,
    windupPose: 'roar_surge',
    envReaction: 'dragon_flash',
    cameraCue: 'attacker_follow',
    soundPreset: 'dragon_beam',
  },
  recover: {
    animId: 'status_recover',
    family: 'status_heal',
    delivery: 'status_self',
    pattern: 'emerald_heal_orbs',
    chargeMs: 40,
    durationMs: 660,
    windupPose: 'spin_cast',
    envReaction: 'none',
    cameraCue: 'attacker_follow',
    soundPreset: 'heal_chime',
  },
  roost: {
    animId: 'status_roost',
    family: 'status_heal',
    delivery: 'status_self',
    pattern: 'emerald_heal_orbs',
    chargeMs: 40,
    durationMs: 620,
    windupPose: 'wing_gust',
    envReaction: 'none',
    cameraCue: 'attacker_follow',
    soundPreset: 'heal_chime',
  },
  rest: {
    animId: 'status_rest',
    family: 'status_heal',
    delivery: 'status_self',
    pattern: 'emerald_heal_orbs',
    chargeMs: 60,
    durationMs: 700,
    windupPose: 'guard_brace',
    envReaction: 'none',
    cameraCue: 'attacker_follow',
    soundPreset: 'heal_chime',
  },
  reflect: {
    animId: 'status_reflect',
    family: 'defense_screen',
    delivery: 'status_self',
    pattern: 'barrier_wall_reflect',
    chargeMs: 30,
    durationMs: 600,
    windupPose: 'guard_brace',
    envReaction: 'psychic_glow',
    cameraCue: 'standard',
    soundPreset: 'protect_shield',
  },
  'light-screen': {
    animId: 'status_light_screen',
    family: 'defense_screen',
    delivery: 'status_self',
    pattern: 'barrier_wall_light',
    chargeMs: 30,
    durationMs: 600,
    windupPose: 'guard_brace',
    envReaction: 'fairy_glow',
    cameraCue: 'standard',
    soundPreset: 'protect_shield',
  },
  'rain-dance': {
    animId: 'weather_rain_dance',
    family: 'weather_shift',
    delivery: 'status_self',
    pattern: 'weather_rain_pulse',
    chargeMs: 60,
    durationMs: 760,
    windupPose: 'roar_surge',
    envReaction: 'water_splash',
    cameraCue: 'wide_arena',
    soundPreset: 'water_wave',
  },
  'sunny-day': {
    animId: 'weather_sunny_day',
    family: 'weather_shift',
    delivery: 'status_self',
    pattern: 'weather_sun_pulse',
    chargeMs: 60,
    durationMs: 760,
    windupPose: 'roar_surge',
    envReaction: 'sun_flash',
    cameraCue: 'wide_arena',
    soundPreset: 'fire_blast',
  },
  sandstorm: {
    animId: 'weather_sandstorm',
    family: 'weather_shift',
    delivery: 'status_self',
    pattern: 'weather_sand_pulse',
    chargeMs: 60,
    durationMs: 760,
    windupPose: 'roar_surge',
    envReaction: 'arena_quake',
    cameraCue: 'wide_arena',
    soundPreset: 'ground_quake',
  },
  hail: {
    animId: 'weather_hail',
    family: 'weather_shift',
    delivery: 'status_self',
    pattern: 'weather_ice_pulse',
    chargeMs: 60,
    durationMs: 760,
    windupPose: 'roar_surge',
    envReaction: 'ice_frost',
    cameraCue: 'wide_arena',
    soundPreset: 'ice_beam',
  },
  tailwind: {
    animId: 'status_tailwind',
    family: 'weather_shift',
    delivery: 'status_self',
    pattern: 'speed_wind_rings',
    chargeMs: 40,
    durationMs: 620,
    windupPose: 'wing_gust',
    envReaction: 'wind_gust',
    cameraCue: 'wide_arena',
    soundPreset: 'flying_slash',
  },
  substitute: {
    animId: 'status_substitute',
    family: 'status_buff',
    delivery: 'status_self',
    pattern: 'substitute_decoy_pop',
    chargeMs: 40,
    durationMs: 600,
    windupPose: 'spin_cast',
    envReaction: 'none',
    cameraCue: 'attacker_follow',
    soundPreset: 'fairy_sparkle',
  },
});

export function normalizeMoveSlug(name = '') {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '');
}

/**
 * Resolves a move into a full 3D MoveAnimationDescriptor using actual move metadata
 * (`id`, `name`, `type_name`, `damage_class`, `power`, `accuracy`, `makesContact`).
 */
export function resolveMove3DAnimationProfile(rawMove = {}, attackerMeta = null) {
  const m = rawMove?.moves || rawMove || {};
  const slug = normalizeMoveSlug(m.name || m.display_name || 'tackle');
  const displayName = m.display_name || m.name || 'Attack';
  const moveId = Number(m.id ?? 0) || null;
  const moveType = String(m.type_name || m.type || 'normal').toLowerCase();
  const damageClass = String(m.damage_class || 'physical').toLowerCase();
  const power = m.power != null ? Number(m.power) : 0;
  const accuracy = m.accuracy != null ? Number(m.accuracy) : null;
  const typeTheme = getMoveType3DEffect(moveType);

  const explicit = EXPLICIT_MOVE_ANIMATIONS[slug];
  if (explicit) {
    return {
      moveId,
      slug,
      displayName,
      type: moveType,
      damageClass,
      power,
      accuracy,
      source: 'unique_move_registry',
      speciesArchetype: attackerMeta?.archetype || 'bipedal',
      colors: {
        primary: typeTheme.primaryHex,
        secondary: typeTheme.secondaryHex,
        core: typeTheme.coreHex,
        light: typeTheme.lightHex,
      },
      ...explicit,
    };
  }

  // Heuristic family derivation anchored strictly to move mechanics & slug keywords
  let family = 'energy_sphere';
  let delivery = 'projectile';
  let pattern = typeTheme.defaultMotif;
  let chargeMs = 75;
  let durationMs = 480;
  let windupPose = 'quick_snap';
  let envReaction = 'none';
  let cameraCue = 'standard';

  if (damageClass === 'status') {
    if (slug.includes('rain') || slug.includes('sun') || slug.includes('sand') || slug.includes('hail') || slug.includes('snow')) {
      family = 'weather_shift';
      pattern = 'weather_shift_pulse';
      windupPose = 'roar_surge';
      cameraCue = 'wide_arena';
    } else if (m.healFraction > 0 || slug.includes('heal') || slug.includes('wish') || slug.includes('synthesis')) {
      family = 'status_heal';
      pattern = 'emerald_heal_orbs';
      windupPose = 'spin_cast';
    } else if (m.statBoostSelf || slug.includes('dance') || slug.includes('boost') || slug.includes('work-up') || slug.includes('hone')) {
      family = 'status_buff';
      pattern = slug.includes('dance') ? 'orbiting_energy_swords' : 'meditation_psy_rings';
      windupPose = 'roar_surge';
    } else if (slug.includes('screen') || slug.includes('veil') || slug.includes('protect')) {
      family = 'defense_screen';
      pattern = 'barrier_wall_reflect';
      windupPose = 'guard_brace';
    } else {
      family = 'sonic_rings';
      delivery = 'projectile';
      windupPose = 'spin_cast';
    }
  } else if (
    slug.includes('beam') ||
    slug.includes('cannon') ||
    slug.includes('pump') ||
    slug.includes('ray')
  ) {
    family = 'concentrated_beam';
    delivery = 'beam';
    chargeMs = power >= 110 ? 220 : 120;
    durationMs = power >= 110 ? 740 : 600;
    windupPose = 'lean_back_roar';
    cameraCue = 'beam_track';
    envReaction = `${moveType}_glow`;
  } else if (
    slug.includes('quake') ||
    slug.includes('fissure') ||
    slug.includes('magnitude') ||
    slug.includes('stomp') ||
    slug.includes('earth')
  ) {
    family = 'tectonic_quake';
    delivery = 'ground_quake';
    pattern = 'earthquake_fissures';
    chargeMs = 110;
    durationMs = 740;
    windupPose = 'ground_stomp';
    envReaction = 'arena_quake';
    cameraCue = 'wide_arena';
  } else if (
    slug.includes('storm') ||
    slug.includes('blizzard') ||
    slug.includes('whirl') ||
    slug.includes('vortex') ||
    slug.includes('tornado') ||
    slug.includes('hurricane')
  ) {
    family = 'vortex_trap';
    delivery = 'aoe_vortex';
    chargeMs = 130;
    durationMs = 720;
    windupPose = 'spin_cast';
    cameraCue = 'wide_arena';
  } else if (
    slug.includes('wave') ||
    slug.includes('surf') ||
    slug.includes('eruption') ||
    slug.includes('discharge') ||
    slug.includes('gleam')
  ) {
    family = 'aoe_wave';
    delivery = 'aoe_wave';
    chargeMs = 100;
    durationMs = 620;
    windupPose = 'roar_surge';
    cameraCue = 'wide_arena';
  } else if (damageClass === 'physical') {
    delivery = 'lunge';
    if (slug.includes('claw') || slug.includes('slash') || slug.includes('cut')) {
      family = 'physical_claw';
      pattern = 'claw_slash_crescents';
      windupPose = 'claw_slash';
    } else if (slug.includes('fang') || slug.includes('bite') || slug.includes('crunch')) {
      family = 'physical_bite';
      pattern = 'elemental_bite';
      windupPose = 'bite_lunge';
    } else if (slug.includes('tail')) {
      family = 'physical_tail';
      pattern = 'metallic_tail_slam';
      windupPose = 'tail_whip';
    } else if (slug.includes('punch') || slug.includes('kick') || slug.includes('strike')) {
      family = 'physical_strike';
      pattern = 'elemental_punch';
      windupPose = 'punch_lunge';
    } else {
      family = 'coated_charge';
      pattern = 'body_rush_impact';
      windupPose = 'rush_charge';
    }
    cameraCue = 'impact_focus';
    durationMs = power >= 100 ? 560 : 440;
  } else {
    // Remaining special moves
    family = 'energy_sphere';
    delivery = 'projectile';
    chargeMs = power >= 90 ? 110 : 70;
    durationMs = power >= 90 ? 540 : 460;
    windupPose = 'spin_cast';
  }

  return {
    moveId,
    slug,
    displayName,
    type: moveType,
    damageClass,
    power,
    accuracy,
    source: 'shared_animation_family',
    speciesArchetype: attackerMeta?.archetype || 'bipedal',
    animId: `${moveType}_${family}`,
    family,
    delivery,
    pattern,
    chargeMs,
    durationMs,
    windupPose,
    envReaction,
    cameraCue,
    soundPreset: typeTheme.soundPreset,
    colors: {
      primary: typeTheme.primaryHex,
      secondary: typeTheme.secondaryHex,
      core: typeTheme.coreHex,
      light: typeTheme.lightHex,
    },
  };
}

/**
 * Generates an accurate diagnostic coverage report over any move collection.
 */
export function buildMoveAnimationCoverageReport(moves = []) {
  const uniqueSlugs = new Set();
  const sharedSlugs = new Set();
  const unmappedSlugs = [];
  const familyCounts = {};

  for (const row of moves || []) {
    const profile = resolveMove3DAnimationProfile(row);
    familyCounts[profile.family] = (familyCounts[profile.family] || 0) + 1;
    if (profile.source === 'unique_move_registry') {
      uniqueSlugs.add(profile.slug);
    } else if (profile.source === 'shared_animation_family') {
      sharedSlugs.add(profile.slug);
    } else {
      unmappedSlugs.push(profile.slug);
    }
  }

  return {
    totalEvaluated: (moves || []).length,
    uniqueRegistryCount: Object.keys(EXPLICIT_MOVE_ANIMATIONS).length,
    evaluatedUniqueMatches: uniqueSlugs.size,
    evaluatedSharedMatches: sharedSlugs.size,
    missingCount: unmappedSlugs.length,
    familyDistribution: familyCounts,
  };
}
