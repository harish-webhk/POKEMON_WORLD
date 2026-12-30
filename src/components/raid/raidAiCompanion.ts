/**
 * PokéRaid Phase 3 — Opt-In [CPU] Raid Companion Builder & Host-Authoritative AI Brain
 *
 * Strict Guardrails:
 *  - NEVER activates unless Host explicitly toggles `Fill Empty Slots with AI: ON`.
 *  - Real players joining automatically displace `[CPU]` slots.
 *  - `[CPU]` companions NEVER write catch rewards to `public.caught_pokemon`.
 *  - Balanced to ~65–75% human DPS and ~62% telegraph dodge rate so players remain the stars.
 */

import type { RaidBossDefinition } from '../../data/raidBosses.ts';
import type { RaidMoveSnapshot, RaidPokemonSnapshot } from '../../services/raidService.ts';

export interface RaidCpuSlotConfig {
  cpuId: string;
  slotIndex: number;
  displayName: string;
  isCpu: true;
  squad: RaidPokemonSnapshot[];
}

const CPU_CALLSIGNS = [
  '[CPU] Vanguard',
  '[CPU] Striker',
  '[CPU] Guardian',
  '[CPU] Ranger',
  '[CPU] Tactician',
];

interface CpuSpeciesPreset {
  pokemonId: number;
  name: string;
  displayName: string;
  types: string[];
  cp: number;
  maxHp: number;
  moves: RaidMoveSnapshot[];
}

const CPU_SPECIES_POOL: ReadonlyArray<CpuSpeciesPreset> = Object.freeze([
  {
    pokemonId: 6,
    name: 'charizard',
    displayName: 'Charizard',
    types: ['fire', 'flying'],
    cp: 1920,
    maxHp: 740,
    moves: [
      { id: 'cpu-c1', name: 'ember', display_name: 'Flame Charge', type_name: 'fire', damage_class: 'physical', power: 60, cooldownDurationMs: 1150, slotIndex: 0, keyHint: 'I' },
      { id: 'cpu-c2', name: 'flamethrower', display_name: 'Flamethrower', type_name: 'fire', damage_class: 'special', power: 90, cooldownDurationMs: 2600, slotIndex: 1, keyHint: 'J' },
      { id: 'cpu-c3', name: 'air-slash', display_name: 'Air Slash', type_name: 'flying', damage_class: 'special', power: 75, cooldownDurationMs: 3100, slotIndex: 2, keyHint: 'K' },
      { id: 'cpu-c4', name: 'heat-wave', display_name: 'Heat Wave', type_name: 'fire', damage_class: 'special', power: 95, cooldownDurationMs: 5200, slotIndex: 3, keyHint: 'L' },
    ],
  },
  {
    pokemonId: 94,
    name: 'gengar',
    displayName: 'Gengar',
    types: ['ghost', 'poison'],
    cp: 1960,
    maxHp: 690,
    moves: [
      { id: 'cpu-g1', name: 'shadow-claw', display_name: 'Shadow Claw', type_name: 'ghost', damage_class: 'physical', power: 65, cooldownDurationMs: 1100, slotIndex: 0, keyHint: 'I' },
      { id: 'cpu-g2', name: 'shadow-ball', display_name: 'Shadow Ball', type_name: 'ghost', damage_class: 'special', power: 85, cooldownDurationMs: 2500, slotIndex: 1, keyHint: 'J' },
      { id: 'cpu-g3', name: 'dark-pulse', display_name: 'Dark Pulse', type_name: 'dark', damage_class: 'special', power: 80, cooldownDurationMs: 3000, slotIndex: 2, keyHint: 'K' },
      { id: 'cpu-g4', name: 'sludge-bomb', display_name: 'Sludge Bomb', type_name: 'poison', damage_class: 'special', power: 90, cooldownDurationMs: 4800, slotIndex: 3, keyHint: 'L' },
    ],
  },
  {
    pokemonId: 445,
    name: 'garchomp',
    displayName: 'Garchomp',
    types: ['dragon', 'ground'],
    cp: 2040,
    maxHp: 800,
    moves: [
      { id: 'cpu-ga1', name: 'mud-shot', display_name: 'Bulldoze', type_name: 'ground', damage_class: 'physical', power: 60, cooldownDurationMs: 1150, slotIndex: 0, keyHint: 'I' },
      { id: 'cpu-ga2', name: 'dragon-claw', display_name: 'Dragon Claw', type_name: 'dragon', damage_class: 'physical', power: 80, cooldownDurationMs: 2400, slotIndex: 1, keyHint: 'J' },
      { id: 'cpu-ga3', name: 'earth-power', display_name: 'Earth Power', type_name: 'ground', damage_class: 'special', power: 90, cooldownDurationMs: 3200, slotIndex: 2, keyHint: 'K' },
      { id: 'cpu-ga4', name: 'earthquake', display_name: 'Earthquake', type_name: 'ground', damage_class: 'physical', power: 100, cooldownDurationMs: 5400, slotIndex: 3, keyHint: 'L' },
    ],
  },
  {
    pokemonId: 448,
    name: 'lucario',
    displayName: 'Lucario',
    types: ['fighting', 'steel'],
    cp: 1940,
    maxHp: 730,
    moves: [
      { id: 'cpu-l1', name: 'mach-punch', display_name: 'Bullet Punch', type_name: 'steel', damage_class: 'physical', power: 60, cooldownDurationMs: 1100, slotIndex: 0, keyHint: 'I' },
      { id: 'cpu-l2', name: 'aura-sphere', display_name: 'Aura Sphere', type_name: 'fighting', damage_class: 'special', power: 85, cooldownDurationMs: 2500, slotIndex: 1, keyHint: 'J' },
      { id: 'cpu-l3', name: 'flash-cannon', display_name: 'Flash Cannon', type_name: 'steel', damage_class: 'special', power: 80, cooldownDurationMs: 3100, slotIndex: 2, keyHint: 'K' },
      { id: 'cpu-l4', name: 'close-combat', display_name: 'Close Combat', type_name: 'fighting', damage_class: 'physical', power: 110, cooldownDurationMs: 5300, slotIndex: 3, keyHint: 'L' },
    ],
  },
  {
    pokemonId: 461,
    name: 'weavile',
    displayName: 'Weavile',
    types: ['dark', 'ice'],
    cp: 1910,
    maxHp: 690,
    moves: [
      { id: 'cpu-w1', name: 'ice-shard', display_name: 'Ice Shard', type_name: 'ice', damage_class: 'physical', power: 60, cooldownDurationMs: 1100, slotIndex: 0, keyHint: 'I' },
      { id: 'cpu-w2', name: 'night-slash', display_name: 'Night Slash', type_name: 'dark', damage_class: 'physical', power: 75, cooldownDurationMs: 2400, slotIndex: 1, keyHint: 'J' },
      { id: 'cpu-w3', name: 'icicle-crash', display_name: 'Icicle Crash', type_name: 'ice', damage_class: 'physical', power: 85, cooldownDurationMs: 3000, slotIndex: 2, keyHint: 'K' },
      { id: 'cpu-w4', name: 'foul-play', display_name: 'Foul Play', type_name: 'dark', damage_class: 'physical', power: 95, cooldownDurationMs: 4900, slotIndex: 3, keyHint: 'L' },
    ],
  },
  {
    pokemonId: 282,
    name: 'gardevoir',
    displayName: 'Gardevoir',
    types: ['psychic', 'fairy'],
    cp: 1950,
    maxHp: 720,
    moves: [
      { id: 'cpu-gv1', name: 'disarming-voice', display_name: 'Dazzling Gleam', type_name: 'fairy', damage_class: 'special', power: 75, cooldownDurationMs: 1200, slotIndex: 0, keyHint: 'I' },
      { id: 'cpu-gv2', name: 'moonblast', display_name: 'Moonblast', type_name: 'fairy', damage_class: 'special', power: 95, cooldownDurationMs: 2600, slotIndex: 1, keyHint: 'J' },
      { id: 'cpu-gv3', name: 'psychic', display_name: 'Psychic', type_name: 'psychic', damage_class: 'special', power: 90, cooldownDurationMs: 3200, slotIndex: 2, keyHint: 'K' },
      { id: 'cpu-gv4', name: 'thunderbolt', display_name: 'Thunderbolt', type_name: 'electric', damage_class: 'special', power: 90, cooldownDurationMs: 4800, slotIndex: 3, keyHint: 'L' },
    ],
  },
  {
    pokemonId: 9,
    name: 'blastoise',
    displayName: 'Blastoise',
    types: ['water'],
    cp: 1930,
    maxHp: 790,
    moves: [
      { id: 'cpu-b1', name: 'water-pulse', display_name: 'Water Pulse', type_name: 'water', damage_class: 'special', power: 65, cooldownDurationMs: 1150, slotIndex: 0, keyHint: 'I' },
      { id: 'cpu-b2', name: 'surf', display_name: 'Surf', type_name: 'water', damage_class: 'special', power: 90, cooldownDurationMs: 2600, slotIndex: 1, keyHint: 'J' },
      { id: 'cpu-b3', name: 'ice-beam', display_name: 'Ice Beam', type_name: 'ice', damage_class: 'special', power: 90, cooldownDurationMs: 3200, slotIndex: 2, keyHint: 'K' },
      { id: 'cpu-b4', name: 'hydro-pump', display_name: 'Hydro Pump', type_name: 'water', damage_class: 'special', power: 110, cooldownDurationMs: 5300, slotIndex: 3, keyHint: 'L' },
    ],
  },
  {
    pokemonId: 466,
    name: 'electivire',
    displayName: 'Electivire',
    types: ['electric'],
    cp: 1940,
    maxHp: 740,
    moves: [
      { id: 'cpu-e1', name: 'thunder-punch', display_name: 'Thunder Punch', type_name: 'electric', damage_class: 'physical', power: 75, cooldownDurationMs: 1150, slotIndex: 0, keyHint: 'I' },
      { id: 'cpu-e2', name: 'wild-charge', display_name: 'Wild Charge', type_name: 'electric', damage_class: 'physical', power: 90, cooldownDurationMs: 2500, slotIndex: 1, keyHint: 'J' },
      { id: 'cpu-e3', name: 'ice-punch', display_name: 'Ice Punch', type_name: 'ice', damage_class: 'physical', power: 75, cooldownDurationMs: 3100, slotIndex: 2, keyHint: 'K' },
      { id: 'cpu-e4', name: 'thunderbolt', display_name: 'Thunderbolt', type_name: 'electric', damage_class: 'special', power: 90, cooldownDurationMs: 4900, slotIndex: 3, keyHint: 'L' },
    ],
  },
]);

function toRaidSnapshot(preset: CpuSpeciesPreset, cpuId: string, idx: number): RaidPokemonSnapshot {
  return {
    ownedId: `${cpuId}-slot-${idx}`,
    speciesId: preset.pokemonId,
    pokemonId: preset.pokemonId,
    name: preset.name,
    displayName: preset.displayName,
    isShiny: false, // Explicitly non-shiny
    isFusion: false,
    level: 48,
    cp: preset.cp,
    maxHp: preset.maxHp,
    types: [...preset.types],
    artworkUrl: `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${preset.pokemonId}.png`,
    moves: preset.moves.map((m) => ({ ...m })),
  };
}

/**
 * Generates explicit opt-in `[CPU]` companion slots strictly for empty slots up to
 * `targetPartySize` (2..6). Prioritizes boss weaknesses so companions feel helpful without
 * outshining real players.
 */
export function buildCpuCompanionSlots(
  occupiedSlotIndices: number[],
  targetPartySize: number,
  boss: RaidBossDefinition
): RaidCpuSlotConfig[] {
  const clampedTarget = Math.max(2, Math.min(6, Math.round(Number(targetPartySize) || 2)));
  const occupied = new Set(occupiedSlotIndices);
  const openSlots: number[] = [];
  for (let i = 0; i < 6; i += 1) {
    if (!occupied.has(i)) openSlots.push(i);
  }
  const needed = Math.max(0, clampedTarget - occupied.size);
  const chosenSlots = openSlots.slice(0, needed);

  // Rank species pool by how well their types match boss weaknesses
  const weakSet = new Set(boss.weaknesses2x || []);
  const ranked = [...CPU_SPECIES_POOL].sort((a, b) => {
    const scoreA = a.types.filter((t) => weakSet.has(t)).length;
    const scoreB = b.types.filter((t) => weakSet.has(t)).length;
    return scoreB - scoreA;
  });

  return chosenSlots.map((slotIdx, i) => {
    const cpuId = `cpu-slot-${slotIdx}`;
    const squad: RaidPokemonSnapshot[] = [0, 1, 2].map((monIdx) => {
      const preset = ranked[(i * 2 + monIdx) % ranked.length];
      return toRaidSnapshot(preset, cpuId, monIdx);
    });
    return {
      cpuId,
      slotIndex: slotIdx,
      displayName: CPU_CALLSIGNS[i % CPU_CALLSIGNS.length],
      isCpu: true,
      squad,
    };
  });
}

export interface CpuBrainFighter {
  userId: string;
  slotIndex: number;
  x: number;
  z: number;
  rotY: number;
  allFainted: boolean;
  dodgeUntil: number;
  iframeUntil: number;
  dodgeCdUntil: number;
  dodgeDirX: number;
  dodgeDirZ: number;
  protectUntil: number;
  protectCdUntil: number;
  moveCdUntil: [number, number, number, number];
  activeIdx: number;
  squad: RaidPokemonSnapshot[];
}

export interface CpuBrainDecision {
  castSlot: 0 | 1 | 2 | 3 | null;
  didDodge: boolean;
  didProtect: boolean;
}

/**
 * Lightweight, allocation-free per-frame steering & decision step for one `[CPU]` companion.
 * Runs ONLY on the Host client inside the battle loop.
 */
export function stepRaidCpuCompanion(
  cpu: CpuBrainFighter,
  dt: number,
  now: number,
  opts: {
    hasThreatTelegraphSoon: boolean;
    isWipeBlastImminent: boolean;
    reviveTarget: { x: number; z: number } | null;
    playRadius: number;
    bossCollisionRadius: number;
  }
): CpuBrainDecision {
  const decision: CpuBrainDecision = { castSlot: null, didDodge: false, didProtect: false };
  if (cpu.allFainted) return decision;

  // 1. Defensive reaction: Protect occasionally on Wipe Wave, or ~62% telegraph dodge
  if (opts.isWipeBlastImminent && now >= cpu.protectCdUntil) {
    cpu.protectUntil = now + 1000;
    cpu.protectCdUntil = now + 10000;
    decision.didProtect = true;
  } else if (opts.hasThreatTelegraphSoon && now >= cpu.dodgeCdUntil) {
    // Deterministic-ish 62% dodge chance so CPU is helpful without playing flawlessly
    const roll = Math.sin(now * 0.017 + cpu.slotIndex * 3.1) * 0.5 + 0.5;
    if (roll < 0.62) {
      const r = Math.hypot(cpu.x, cpu.z) || 1;
      const dir = cpu.slotIndex % 2 === 0 ? 1 : -1;
      cpu.dodgeDirX = (-cpu.z / r) * dir;
      cpu.dodgeDirZ = (cpu.x / r) * dir;
      cpu.dodgeUntil = now + 260;
      cpu.iframeUntil = now + 330;
      cpu.dodgeCdUntil = now + 1850;
      decision.didDodge = true;
    } else {
      cpu.dodgeCdUntil = now + 900;
    }
  }

  // 2. Movement: walk toward nearby downed human's Revive Ring if safe, else strafe 7.5–9.5u around boss
  if (now < cpu.dodgeUntil) {
    cpu.x += cpu.dodgeDirX * 16.5 * dt;
    cpu.z += cpu.dodgeDirZ * 16.5 * dt;
  } else if (opts.reviveTarget && !opts.hasThreatTelegraphSoon) {
    const dx = opts.reviveTarget.x - cpu.x;
    const dz = opts.reviveTarget.z - cpu.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.6) {
      cpu.x += (dx / dist) * 7.2 * dt;
      cpu.z += (dz / dist) * 7.2 * dt;
      cpu.rotY = Math.atan2(dx, dz);
    }
  } else {
    const desiredOrbitR = 8.4 + (cpu.slotIndex % 3) * 0.9;
    const orbitSpeed = (cpu.slotIndex % 2 === 0 ? 1 : -1) * 0.34;
    const curAngle = Math.atan2(cpu.z, cpu.x) + orbitSpeed * dt;
    const targetX = Math.cos(curAngle) * desiredOrbitR;
    const targetZ = Math.sin(curAngle) * desiredOrbitR;
    const dx = targetX - cpu.x;
    const dz = targetZ - cpu.z;
    const dist = Math.hypot(dx, dz) || 1;
    const step = Math.min(dist, 6.4 * dt);
    cpu.x += (dx / dist) * step;
    cpu.z += (dz / dist) * step;
    cpu.rotY = Math.atan2(-cpu.x, -cpu.z);
  }

  // Clamp inside play ring and outside boss collision radius
  const r = Math.hypot(cpu.x, cpu.z) || 1;
  if (r > opts.playRadius) {
    cpu.x = (cpu.x / r) * opts.playRadius;
    cpu.z = (cpu.z / r) * opts.playRadius;
  } else if (r < opts.bossCollisionRadius + 0.8) {
    cpu.x = (cpu.x / r) * (opts.bossCollisionRadius + 0.8);
    cpu.z = (cpu.z / r) * (opts.bossCollisionRadius + 0.8);
  }

  // 3. Attack selection (~65–75% human DPS cadence by adding 420ms human-like reaction buffer)
  const mon = cpu.squad[cpu.activeIdx];
  if (mon && Array.isArray(mon.moves)) {
    for (let s = 3; s >= 0; s -= 1) {
      if (now >= cpu.moveCdUntil[s] && mon.moves[s]) {
        decision.castSlot = s as 0 | 1 | 2 | 3;
        cpu.moveCdUntil[s] =
          now + Math.max(1100, Number(mon.moves[s].cooldownDurationMs || 1500)) + 420;
        break;
      }
    }
  }

  return decision;
}
