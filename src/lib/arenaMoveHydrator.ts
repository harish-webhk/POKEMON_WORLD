/**
 * Universal 4-Move Kit Hydrator & Real-Time "Normal" 10–15s TTK Rebalance Module for Arena 3D.
 *
 * Guarantees EVERY Pokémon entering Arena 3D (AR catches, PokéFusion Lab hybrids like
 * Jirabound, shiny/custom storage Pokémon, starters, and Rival squads) receives a full,
 * type-accurate 4-move kit mapped to [I] Fast, [J] Special, [K] Tactical, [L] Finisher —
 * tuned for snappy 10–15s per-Pokémon pacing (~1.5–2.5 min full 6v6).
 */

import { calculateBattleStat, calculateMaxHp } from '../utils/battleEngine.ts';

export type ArenaSlotRole = 'fast' | 'special' | 'tactical' | 'finisher';

export interface ArenaMoveTemplate {
  name: string;
  display_name: string;
  type_name: string;
  damage_class: 'physical' | 'special' | 'status';
  power: number;
  accuracy: number;
  pp: number;
  priority?: number;
  delivery?: string;
}

export interface HydratedArenaMove extends ArenaMoveTemplate {
  id: number | string;
  max_pp: number;
  slotIndex: number;
  slotRole: ArenaSlotRole;
  keyHint: 'I' | 'J' | 'K' | 'L';
  cooldownDurationMs: number;
  cooldownRemainingMs: number;
  isFallbackMove: boolean;
  makesContact?: boolean;
  effect_chance?: number | null;
  effect_text?: string;
}

export const ARENA_MOVE_KEYS: ReadonlyArray<'I' | 'J' | 'K' | 'L'> = ['I', 'J', 'K', 'L'];

export const ARENA_SLOT_COOLDOWNS_MS: Record<ArenaSlotRole, number> = {
  fast: 1000,
  special: 2400,
  tactical: 3100,
  finisher: 5500,
};

export const ARENA_MIN_MOVE_ACCURACY = 92;

/**
 * Complete 18-Type Move Pool with 4 distinct attack roles per type:
 *  - fast     ([I], 0.9s–1.1s CD): quick projectile or melee lunge
 *  - special  ([J], 2.2s–2.6s CD): signature primary elemental special
 *  - tactical ([K], 2.8s–3.4s CD): secondary/coverage/knockback strike
 *  - finisher ([L], 5.0s–6.0s CD): high-impact heavy signature finisher
 */
export const ARENA_18_TYPE_MOVE_POOL: Record<
  string,
  {
    fast: ArenaMoveTemplate;
    special: ArenaMoveTemplate;
    tactical: ArenaMoveTemplate;
    finisher: ArenaMoveTemplate;
  }
> = {
  fire: {
    fast: { name: 'flame-charge', display_name: 'Flame Charge', type_name: 'fire', damage_class: 'physical', power: 65, accuracy: 100, pp: 35, delivery: 'lunge' },
    special: { name: 'flamethrower', display_name: 'Flamethrower', type_name: 'fire', damage_class: 'special', power: 95, accuracy: 100, pp: 30, delivery: 'beam' },
    tactical: { name: 'heat-wave', display_name: 'Heat Wave', type_name: 'fire', damage_class: 'special', power: 100, accuracy: 95, pp: 25, delivery: 'aoe_wave' },
    finisher: { name: 'blast-burn', display_name: 'Blast Burn', type_name: 'fire', damage_class: 'special', power: 145, accuracy: 95, pp: 20, delivery: 'ground_erupt' },
  },
  water: {
    fast: { name: 'aqua-jet', display_name: 'Aqua Jet', type_name: 'water', damage_class: 'physical', power: 60, accuracy: 100, pp: 35, priority: 1, delivery: 'lunge' },
    special: { name: 'surf', display_name: 'Surf', type_name: 'water', damage_class: 'special', power: 95, accuracy: 100, pp: 30, delivery: 'aoe_wave' },
    tactical: { name: 'water-pulse', display_name: 'Water Pulse', type_name: 'water', damage_class: 'special', power: 85, accuracy: 100, pp: 30, delivery: 'beam' },
    finisher: { name: 'hydro-cannon', display_name: 'Hydro Cannon', type_name: 'water', damage_class: 'special', power: 145, accuracy: 95, pp: 20, delivery: 'beam' },
  },
  electric: {
    fast: { name: 'spark', display_name: 'Spark', type_name: 'electric', damage_class: 'physical', power: 65, accuracy: 100, pp: 35, delivery: 'lunge' },
    special: { name: 'thunderbolt', display_name: 'Thunderbolt', type_name: 'electric', damage_class: 'special', power: 95, accuracy: 100, pp: 30, delivery: 'beam' },
    tactical: { name: 'discharge', display_name: 'Discharge', type_name: 'electric', damage_class: 'special', power: 90, accuracy: 100, pp: 30, delivery: 'aoe_wave' },
    finisher: { name: 'volt-tackle', display_name: 'Volt Tackle', type_name: 'electric', damage_class: 'physical', power: 140, accuracy: 95, pp: 20, delivery: 'sky_strike' },
  },
  grass: {
    fast: { name: 'razor-leaf', display_name: 'Razor Leaf', type_name: 'grass', damage_class: 'physical', power: 65, accuracy: 100, pp: 35, delivery: 'projectile' },
    special: { name: 'energy-ball', display_name: 'Energy Ball', type_name: 'grass', damage_class: 'special', power: 95, accuracy: 100, pp: 30, delivery: 'projectile' },
    tactical: { name: 'leaf-blade', display_name: 'Leaf Blade', type_name: 'grass', damage_class: 'physical', power: 95, accuracy: 100, pp: 30, delivery: 'lunge' },
    finisher: { name: 'solar-beam', display_name: 'Solar Beam', type_name: 'grass', damage_class: 'special', power: 140, accuracy: 95, pp: 20, delivery: 'beam' },
  },
  ice: {
    fast: { name: 'ice-shard', display_name: 'Ice Shard', type_name: 'ice', damage_class: 'physical', power: 60, accuracy: 100, pp: 35, priority: 1, delivery: 'projectile' },
    special: { name: 'ice-beam', display_name: 'Ice Beam', type_name: 'ice', damage_class: 'special', power: 95, accuracy: 100, pp: 30, delivery: 'beam' },
    tactical: { name: 'icicle-crash', display_name: 'Icicle Crash', type_name: 'ice', damage_class: 'physical', power: 95, accuracy: 95, pp: 25, delivery: 'sky_strike' },
    finisher: { name: 'blizzard', display_name: 'Blizzard', type_name: 'ice', damage_class: 'special', power: 140, accuracy: 90, pp: 20, delivery: 'aoe_wave' },
  },
  fighting: {
    fast: { name: 'mach-punch', display_name: 'Mach Punch', type_name: 'fighting', damage_class: 'physical', power: 65, accuracy: 100, pp: 35, priority: 1, delivery: 'lunge' },
    special: { name: 'aura-sphere', display_name: 'Aura Sphere', type_name: 'fighting', damage_class: 'special', power: 95, accuracy: 100, pp: 30, delivery: 'projectile' },
    tactical: { name: 'brick-break', display_name: 'Brick Break', type_name: 'fighting', damage_class: 'physical', power: 90, accuracy: 100, pp: 30, delivery: 'lunge' },
    finisher: { name: 'close-combat', display_name: 'Close Combat', type_name: 'fighting', damage_class: 'physical', power: 140, accuracy: 100, pp: 20, delivery: 'lunge' },
  },
  poison: {
    fast: { name: 'poison-jab', display_name: 'Poison Jab', type_name: 'poison', damage_class: 'physical', power: 70, accuracy: 100, pp: 35, delivery: 'lunge' },
    special: { name: 'sludge-bomb', display_name: 'Sludge Bomb', type_name: 'poison', damage_class: 'special', power: 95, accuracy: 100, pp: 30, delivery: 'projectile' },
    tactical: { name: 'sludge-wave', display_name: 'Sludge Wave', type_name: 'poison', damage_class: 'special', power: 100, accuracy: 100, pp: 25, delivery: 'aoe_wave' },
    finisher: { name: 'gunk-shot', display_name: 'Gunk Shot', type_name: 'poison', damage_class: 'physical', power: 135, accuracy: 90, pp: 20, delivery: 'projectile' },
  },
  ground: {
    fast: { name: 'mud-shot', display_name: 'Mud Shot', type_name: 'ground', damage_class: 'special', power: 65, accuracy: 100, pp: 35, delivery: 'projectile' },
    special: { name: 'earth-power', display_name: 'Earth Power', type_name: 'ground', damage_class: 'special', power: 95, accuracy: 100, pp: 30, delivery: 'ground_erupt' },
    tactical: { name: 'bulldoze', display_name: 'Bulldoze', type_name: 'ground', damage_class: 'physical', power: 85, accuracy: 100, pp: 30, delivery: 'ground_quake' },
    finisher: { name: 'earthquake', display_name: 'Earthquake', type_name: 'ground', damage_class: 'physical', power: 140, accuracy: 100, pp: 20, delivery: 'ground_quake' },
  },
  flying: {
    fast: { name: 'aerial-ace', display_name: 'Aerial Ace', type_name: 'flying', damage_class: 'physical', power: 65, accuracy: 100, pp: 35, delivery: 'lunge' },
    special: { name: 'air-slash', display_name: 'Air Slash', type_name: 'flying', damage_class: 'special', power: 90, accuracy: 100, pp: 30, delivery: 'projectile' },
    tactical: { name: 'brave-bird', display_name: 'Brave Bird', type_name: 'flying', damage_class: 'physical', power: 115, accuracy: 100, pp: 25, delivery: 'sky_strike' },
    finisher: { name: 'hurricane', display_name: 'Hurricane', type_name: 'flying', damage_class: 'special', power: 140, accuracy: 90, pp: 20, delivery: 'aoe_vortex' },
  },
  psychic: {
    fast: { name: 'psybeam', display_name: 'Psybeam', type_name: 'psychic', damage_class: 'special', power: 68, accuracy: 100, pp: 35, delivery: 'beam' },
    special: { name: 'psychic', display_name: 'Psychic', type_name: 'psychic', damage_class: 'special', power: 95, accuracy: 100, pp: 30, delivery: 'beam' },
    tactical: { name: 'zen-headbutt', display_name: 'Zen Headbutt', type_name: 'psychic', damage_class: 'physical', power: 90, accuracy: 95, pp: 30, delivery: 'lunge' },
    finisher: { name: 'psystrike', display_name: 'Psystrike', type_name: 'psychic', damage_class: 'special', power: 140, accuracy: 100, pp: 20, delivery: 'beam' },
  },
  bug: {
    fast: { name: 'x-scissor', display_name: 'X-Scissor', type_name: 'bug', damage_class: 'physical', power: 75, accuracy: 100, pp: 35, delivery: 'lunge' },
    special: { name: 'bug-buzz', display_name: 'Bug Buzz', type_name: 'bug', damage_class: 'special', power: 95, accuracy: 100, pp: 30, delivery: 'aoe_wave' },
    tactical: { name: 'silver-wind', display_name: 'Silver Wind', type_name: 'bug', damage_class: 'special', power: 85, accuracy: 100, pp: 30, delivery: 'projectile' },
    finisher: { name: 'megahorn', display_name: 'Megahorn', type_name: 'bug', damage_class: 'physical', power: 135, accuracy: 90, pp: 20, delivery: 'lunge' },
  },
  rock: {
    fast: { name: 'rock-throw', display_name: 'Rock Throw', type_name: 'rock', damage_class: 'physical', power: 65, accuracy: 100, pp: 35, delivery: 'projectile' },
    special: { name: 'power-gem', display_name: 'Power Gem', type_name: 'rock', damage_class: 'special', power: 90, accuracy: 100, pp: 30, delivery: 'beam' },
    tactical: { name: 'rock-slide', display_name: 'Rock Slide', type_name: 'rock', damage_class: 'physical', power: 95, accuracy: 95, pp: 25, delivery: 'sky_strike' },
    finisher: { name: 'stone-edge', display_name: 'Stone Edge', type_name: 'rock', damage_class: 'physical', power: 140, accuracy: 90, pp: 20, delivery: 'ground_erupt' },
  },
  ghost: {
    fast: { name: 'shadow-sneak', display_name: 'Shadow Sneak', type_name: 'ghost', damage_class: 'physical', power: 60, accuracy: 100, pp: 35, priority: 1, delivery: 'lunge' },
    special: { name: 'shadow-ball', display_name: 'Shadow Ball', type_name: 'ghost', damage_class: 'special', power: 95, accuracy: 100, pp: 30, delivery: 'projectile' },
    tactical: { name: 'shadow-claw', display_name: 'Shadow Claw', type_name: 'ghost', damage_class: 'physical', power: 88, accuracy: 100, pp: 30, delivery: 'lunge' },
    finisher: { name: 'phantom-force', display_name: 'Phantom Force', type_name: 'ghost', damage_class: 'physical', power: 138, accuracy: 100, pp: 20, delivery: 'sky_strike' },
  },
  dragon: {
    fast: { name: 'dragon-claw', display_name: 'Dragon Claw', type_name: 'dragon', damage_class: 'physical', power: 75, accuracy: 100, pp: 35, delivery: 'lunge' },
    special: { name: 'dragon-pulse', display_name: 'Dragon Pulse', type_name: 'dragon', damage_class: 'special', power: 95, accuracy: 100, pp: 30, delivery: 'beam' },
    tactical: { name: 'outrage', display_name: 'Outrage', type_name: 'dragon', damage_class: 'physical', power: 115, accuracy: 100, pp: 25, delivery: 'lunge' },
    finisher: { name: 'draco-meteor', display_name: 'Draco Meteor', type_name: 'dragon', damage_class: 'special', power: 145, accuracy: 95, pp: 20, delivery: 'sky_strike' },
  },
  dark: {
    fast: { name: 'night-slash', display_name: 'Night Slash', type_name: 'dark', damage_class: 'physical', power: 72, accuracy: 100, pp: 35, delivery: 'lunge' },
    special: { name: 'dark-pulse', display_name: 'Dark Pulse', type_name: 'dark', damage_class: 'special', power: 95, accuracy: 100, pp: 30, delivery: 'beam' },
    tactical: { name: 'crunch', display_name: 'Crunch', type_name: 'dark', damage_class: 'physical', power: 92, accuracy: 100, pp: 30, delivery: 'lunge' },
    finisher: { name: 'foul-play', display_name: 'Foul Play', type_name: 'dark', damage_class: 'physical', power: 135, accuracy: 100, pp: 20, delivery: 'aoe_vortex' },
  },
  steel: {
    fast: { name: 'flash-cannon', display_name: 'Flash Cannon', type_name: 'steel', damage_class: 'special', power: 82, accuracy: 100, pp: 35, delivery: 'beam' },
    special: { name: 'iron-head', display_name: 'Iron Head', type_name: 'steel', damage_class: 'physical', power: 92, accuracy: 100, pp: 30, delivery: 'lunge' },
    tactical: { name: 'doom-desire', display_name: 'Doom Desire', type_name: 'steel', damage_class: 'special', power: 120, accuracy: 100, pp: 25, delivery: 'sky_strike' },
    finisher: { name: 'meteor-mash', display_name: 'Meteor Mash', type_name: 'steel', damage_class: 'physical', power: 140, accuracy: 95, pp: 20, delivery: 'lunge' },
  },
  fairy: {
    fast: { name: 'draining-kiss', display_name: 'Draining Kiss', type_name: 'fairy', damage_class: 'special', power: 65, accuracy: 100, pp: 35, delivery: 'projectile' },
    special: { name: 'dazzling-gleam', display_name: 'Dazzling Gleam', type_name: 'fairy', damage_class: 'special', power: 92, accuracy: 100, pp: 30, delivery: 'aoe_wave' },
    tactical: { name: 'play-rough', display_name: 'Play Rough', type_name: 'fairy', damage_class: 'physical', power: 95, accuracy: 95, pp: 30, delivery: 'lunge' },
    finisher: { name: 'moonblast', display_name: 'Moonblast', type_name: 'fairy', damage_class: 'special', power: 140, accuracy: 100, pp: 20, delivery: 'beam' },
  },
  normal: {
    fast: { name: 'quick-attack', display_name: 'Quick Attack', type_name: 'normal', damage_class: 'physical', power: 62, accuracy: 100, pp: 35, priority: 1, delivery: 'lunge' },
    special: { name: 'extreme-speed', display_name: 'Extreme Speed', type_name: 'normal', damage_class: 'physical', power: 90, accuracy: 100, pp: 30, priority: 2, delivery: 'lunge' },
    tactical: { name: 'body-slam', display_name: 'Body Slam', type_name: 'normal', damage_class: 'physical', power: 95, accuracy: 100, pp: 30, delivery: 'lunge' },
    finisher: { name: 'hyper-beam', display_name: 'Hyper Beam', type_name: 'normal', damage_class: 'special', power: 145, accuracy: 95, pp: 20, delivery: 'beam' },
  },
};

const SLOT_ORDER: ArenaSlotRole[] = ['fast', 'special', 'tactical', 'finisher'];

function normalizeType(t?: string | null): string {
  const clean = String(t || 'normal').trim().toLowerCase();
  return ARENA_18_TYPE_MOVE_POOL[clean] ? clean : 'normal';
}

function isUsableAttackMove(mv: any): boolean {
  if (!mv) return false;
  const slug = String(mv.name || '').toLowerCase();
  if (!slug || slug === 'struggle' || slug === 'protect' || slug === 'detect') return false;
  return true;
}

function buildFallbackCandidates(primaryType: string, secondaryType: string | null): ArenaMoveTemplate[] {
  const pType = normalizeType(primaryType);
  const sType = secondaryType ? normalizeType(secondaryType) : null;
  const pKit = ARENA_18_TYPE_MOVE_POOL[pType] || ARENA_18_TYPE_MOVE_POOL.normal;
  const sKit = sType && sType !== pType ? ARENA_18_TYPE_MOVE_POOL[sType] : null;
  const nKit = ARENA_18_TYPE_MOVE_POOL.normal;

  if (sKit) {
    // Dual-type (including PokéFusion Lab hybrids like Steel/Psychic Jirabound):
    // [I] Type 1 Fast, [J] Type 2 Special, [K] Type 1 Tactical, [L] Type 1 Finisher
    return [
      pKit.fast,
      sKit.special,
      pKit.tactical,
      pKit.finisher,
      sKit.fast,
      sKit.tactical,
      sKit.finisher,
      nKit.special,
    ];
  }

  return [
    pKit.fast,
    pKit.special,
    pKit.tactical,
    pKit.finisher,
    nKit.fast,
    nKit.special,
    nKit.finisher,
  ];
}

/**
 * Guarantees EXACTLY 4 distinct active moves ([I], [J], [K], [L]) for EVERY Pokémon
 * entering Arena 3D — never a 1-move `[I] Struggle` kit.
 */
export function hydrateArena4MoveKit(
  pokemon: any,
  existingMoves: any[] = [],
  speedStat = 85
): HydratedArenaMove[] {
  const primaryType = normalizeType(
    pokemon?.primary_type || pokemon?.primaryType || pokemon?.types?.[0] || 'normal'
  );
  const rawSecondary =
    pokemon?.secondary_type ?? pokemon?.secondaryType ?? pokemon?.types?.[1] ?? null;
  const secondaryType = rawSecondary ? normalizeType(rawSecondary) : null;

  const chosen: any[] = [];
  const seen = new Set<string>();

  // 1. Keep valid real moves from existingMoves (excluding Struggle & Protect)
  for (const mv of Array.isArray(existingMoves) ? existingMoves : []) {
    if (!isUsableAttackMove(mv)) continue;
    const slug = String(mv.name).toLowerCase();
    if (seen.has(slug)) continue;
    seen.add(slug);
    chosen.push({ ...mv, isFallbackMove: false });
    if (chosen.length >= 4) break;
  }

  // 2. Fill remaining slots up to 4 from our 18-type dual-type move pool
  if (chosen.length < 4) {
    const candidates = buildFallbackCandidates(primaryType, secondaryType);
    for (const cand of candidates) {
      if (chosen.length >= 4) break;
      const slug = cand.name.toLowerCase();
      if (seen.has(slug)) continue;
      seen.add(slug);
      chosen.push({
        id: `arena-kit-${slug}-${chosen.length + 1}`,
        ...cand,
        isFallbackMove: false,
      });
    }
  }

  // 3. Assign slot roles ([I] Fast, [J] Special, [K] Tactical, [L] Finisher), generous PP, 92%+ accuracy floor & snappy cooldowns
  const haste = Math.max(0.92, Math.min(1.08, 1.03 - (Number(speedStat || 85) - 80) * 0.0012));

  return chosen.slice(0, 4).map((mv, idx) => {
    const slotRole = SLOT_ORDER[idx] || 'special';
    const baseCd = ARENA_SLOT_COOLDOWNS_MS[slotRole];
    const cooldownDurationMs = Math.round(baseCd * haste);
    const generousPp = Math.max(25, Number(mv.max_pp ?? mv.pp ?? 30));
    const rawAcc = mv.accuracy == null ? 100 : Number(mv.accuracy);
    const reliableAccuracy = Math.max(ARENA_MIN_MOVE_ACCURACY, Math.min(100, Number.isFinite(rawAcc) ? rawAcc : 100));

    return {
      ...mv,
      id: mv.id ?? `arena-mv-${idx}-${mv.name}`,
      name: String(mv.name || `move-${idx}`),
      display_name: mv.display_name || String(mv.name || `Move ${idx + 1}`),
      type_name: normalizeType(mv.type_name || primaryType),
      damage_class: mv.damage_class || 'special',
      power: Number(mv.power ?? (slotRole === 'fast' ? 65 : slotRole === 'finisher' ? 140 : 95)),
      accuracy: reliableAccuracy,
      pp: generousPp,
      max_pp: generousPp,
      slotIndex: idx,
      slotRole,
      keyHint: ARENA_MOVE_KEYS[idx] || 'I',
      cooldownDurationMs,
      cooldownRemainingMs: 0,
      isFallbackMove: false,
    };
  });
}

/**
 * Scales every Arena 3D fighter's Max HP to the 600 – 950 HP sweet spot
 * (Sweepers ~650 HP, Balanced ~750–800 HP, Legendaries/Tanks like Lugia ~900–950 HP)
 * for snappy 10–15s per-Pokémon pacing (~1.5–2.5 min full 6v6).
 */
export function computeArena3DMaxHp(unit: any, caughtMeta: any = null): number {
  const stats = unit?.baseBattleStats || unit?.pokemon_stats || {};
  const level = Number(caughtMeta?.level ?? 50);
  const hp = Number(stats.hp ?? calculateMaxHp(unit?.baseStats?.hp ?? 85, level));
  const def = Number(stats.def ?? stats.defense ?? 80);
  const spd = Number(stats.spd ?? stats.special_defense ?? 80);
  const bst =
    hp +
    def +
    spd +
    Number(stats.atk ?? stats.attack ?? 85) +
    Number(stats.spa ?? stats.special_attack ?? 85) +
    Number(stats.spe ?? stats.speed ?? 85);

  const cp = Number(caughtMeta?.cp ?? bst * 3.2);

  const bulkScore = hp * 0.55 + def * 0.225 + spd * 0.225;
  const levelFactor = Math.max(0.92, Math.min(1.12, 0.92 + (level / 100) * 0.18));
  const cpBonus = Math.min(85, Math.max(0, (cp - 1200) * 0.032));
  const scaled = Math.round((430 + bulkScore * 3.25 + cpBonus) * levelFactor);
  return Math.max(600, Math.min(950, scaled));
}

/**
 * Balanced real-time Arena 3D type effectiveness:
 * Super Effective 1.4x (4x -> 1.75x), Not Very Effective 0.75x, Immunity 0x.
 */
export function clampArena3DTypeEffectiveness(rawEff: number): number {
  if (rawEff === 0) return 0;
  if (rawEff >= 3.5) return 1.75;
  if (rawEff >= 1.5) return 1.4;
  if (rawEff <= 0.5) return 0.75;
  return 1;
}

/**
 * Punchy "Normal" real-time Arena 3D damage formula (5–8 clean hits -> 10–15s TTK per Pokémon):
 *  - [I] Fast (CD 0.9s–1.1s):      75 – 105 DMG
 *  - [J] Special (CD 2.2s–2.6s):  140 – 185 DMG
 *  - [K] Tactical (CD 2.8s–3.4s): 160 – 215 DMG
 *  - [L] Finisher (CD 5.0s–6.0s): 250 – 330 DMG
 *  - Relaxed anti-burst caps: [I]/[J]/[K] <= 30% Max HP, [L] Heavy/Ultimate <= 45% Max HP.
 */
export function computeArena3DRealtimeDamage({
  attacker,
  defender,
  move,
  slotIndex = 0,
  rawEffectiveness = 1,
  isCrit = false,
  terrainBoost = false,
  variance = 1,
}: {
  attacker: any;
  defender: any;
  move: any;
  slotIndex?: number;
  rawEffectiveness?: number;
  isCrit?: boolean;
  terrainBoost?: boolean;
  variance?: number;
}): { damage: number; effectiveness: number; capped: boolean } {
  const eff = clampArena3DTypeEffectiveness(rawEffectiveness);
  if (eff === 0) return { damage: 0, effectiveness: 0, capped: false };

  const role: ArenaSlotRole =
    move?.slotRole || SLOT_ORDER[Math.max(0, Math.min(3, slotIndex))] || 'special';

  const aStats = attacker?.baseBattleStats || {};
  const dStats = defender?.baseBattleStats || {};
  const isSpec = String(move?.damage_class || 'special').toLowerCase() === 'special';
  const off = Number(
    isSpec
      ? aStats.spa ?? calculateBattleStat(attacker?.baseStats?.special_attack ?? 85)
      : aStats.atk ?? calculateBattleStat(attacker?.baseStats?.attack ?? 85)
  );
  const def = Number(
    isSpec
      ? dStats.spd ?? calculateBattleStat(defender?.baseStats?.special_defense ?? 85)
      : dStats.def ?? calculateBattleStat(defender?.baseStats?.defense ?? 85)
  );
  const statRatio = Math.max(0.84, Math.min(1.22, off / Math.max(55, def)));

  const stab = (attacker?.types || []).includes(String(move?.type_name || '').toLowerCase())
    ? 1.1
    : 1;

  const bands: Record<ArenaSlotRole, { min: number; max: number; base: number }> = {
    fast: { min: 75, max: 105, base: 78 },
    special: { min: 140, max: 185, base: 142 },
    tactical: { min: 160, max: 215, base: 164 },
    finisher: { min: 250, max: 330, base: 256 },
  };
  const b = bands[role];

  const raw =
    b.base *
    statRatio *
    eff *
    stab *
    (isCrit ? 1.18 : 1) *
    (terrainBoost ? 1.1 : 1) *
    Math.max(0.93, Math.min(1.07, variance));

  let dmg = Math.round(Math.max(b.min, Math.min(b.max, raw)));

  const defMaxHp = Math.max(600, Number(defender?.maxHp || 750));
  const capPct = role === 'finisher' ? 0.45 : 0.3;
  const maxAllowed = Math.round(defMaxHp * capPct);
  let capped = false;
  if (dmg > maxAllowed) {
    dmg = maxAllowed;
    capped = true;
  }

  return { damage: Math.max(1, dmg), effectiveness: eff, capped };
}
