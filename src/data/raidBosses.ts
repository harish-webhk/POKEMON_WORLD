/**
 * PokéRaid — Full Tier 2–6 Giant Boss Registry (100 Playable Bosses),
 * Dynamic Party-Size / Fixed-Tier Scaling, Boss Visual Themes & 18-Type Counter Math.
 *
 * Single source of truth shared across Lobby, 3D Raid Arena, Results, and mirrored
 * identically inside `supabase/migrations/067_pokeraid_100_bosses.sql`.
 */

import { calculateTypeEffectiveness } from '../utils/typeEffectiveness.js';
import { resolveRaidBoss3DModel } from '../three/pokemon3dRegistry.js';

export type RaidArenaThemeId = 'grass' | 'ruins' | 'volcano' | 'seaside' | 'ice' | 'forest';
export type RaidScaleMode = 'auto' | 'fixed';
export type RaidTierNumber = 2 | 3 | 4 | 5 | 6;
export type RaidTelegraphKind = 'line_beam' | 'targeted_rings' | 'expanding_ring' | 'cone_cleave';

export interface RaidArenaThemeOption {
  id: RaidArenaThemeId;
  label: string;
  subtitle: string;
  accentHex: string;
  gradientClass: string;
  previewImage: string;
}

export const RAID_ARENA_THEMES: ReadonlyArray<RaidArenaThemeOption> = Object.freeze([
  {
    id: 'grass',
    label: 'Sunlit Colosseum',
    subtitle: 'Grass Meadow • Balanced',
    accentHex: '#34D399',
    gradientClass: 'from-emerald-500/35 via-cyan-500/20 to-amber-400/25',
    previewImage: '/assets/arenas/grass.jpg',
  },
  {
    id: 'ruins',
    label: 'Ancient Ruins',
    subtitle: 'Solar Temple • Sandstorm',
    accentHex: '#F59E0B',
    gradientClass: 'from-amber-500/35 via-orange-500/20 to-slate-900/40',
    previewImage: '/assets/arenas/ruins.jpg',
  },
  {
    id: 'volcano',
    label: 'Volcanic Caldera',
    subtitle: 'Molten Rim • Harsh Sun',
    accentHex: '#FB923C',
    gradientClass: 'from-orange-500/40 via-rose-500/25 to-slate-950/50',
    previewImage: '/assets/arenas/volcano.jpg',
  },
  {
    id: 'seaside',
    label: 'Seaside Stadium',
    subtitle: 'Ocean Breeze • Rain',
    accentHex: '#38BDF8',
    gradientClass: 'from-sky-500/35 via-cyan-500/20 to-indigo-900/40',
    previewImage: '/assets/arenas/seaside.jpg',
  },
  {
    id: 'ice',
    label: 'Glacier Summit',
    subtitle: 'Frozen Peak • Hail',
    accentHex: '#67E8F9',
    gradientClass: 'from-cyan-300/35 via-sky-500/20 to-indigo-950/45',
    previewImage: '/assets/arenas/ice.jpg',
  },
  {
    id: 'forest',
    label: 'Twilight Forest',
    subtitle: 'Mystic Canopy • Balanced',
    accentHex: '#10B981',
    gradientClass: 'from-teal-500/35 via-emerald-700/25 to-slate-950/50',
    previewImage: '/assets/arenas/forest.jpg',
  },
]);

export interface RaidBossMoveSpec {
  id: string;
  name: string;
  displayName: string;
  type: string;
  power: number;
  damageClass: 'physical' | 'special';
  telegraphKind: RaidTelegraphKind;
  warnMs: number;
  damagePctMin: number;
  damagePctMax: number;
  accentHex: string;
}

export interface BossVisualTheme {
  defaultArenaTheme: RaidArenaThemeId;
  skyPortalHex: string;
  auraHex: string;
  secondaryHex: string;
  telegraphAccentHex: string;
  craterTintHex: string;
  shieldHex: string;
  hasEnergyHalo?: boolean;
}

export interface RaidBossDefinition {
  id: string;
  dexId: number;
  speciesId: number;
  name: string;
  displayName: string;
  title: string;
  subtitle: string;
  tier: RaidTierNumber;
  baseTier: RaidTierNumber;
  recommendedPlayers: RaidTierNumber;
  types: [string] | [string, string];
  enabledInPhase1: boolean;
  enabledInPhase2: boolean;
  defaultArenaTheme: RaidArenaThemeId;
  artworkUrl: string;
  shinyArtworkUrl: string;
  spriteUrl: string;
  modelPath: string | null;
  posture: 'grounded' | 'floating' | 'serpentine';
  weightKg: number;
  heightM: number;
  baseStatTotal: number;
  baseCp: number;
  raidHp: number;
  rewardCp: number;
  scaleMultiplier: number;
  signatureMove: string;
  weaknesses: string[];
  weaknesses2x: string[];
  resistances: Array<{ type: string; multiplier: number }>;
  rewardMoves: Array<{
    name: string;
    display_name: string;
    type_name: string;
    power: number;
    damage_class: 'physical' | 'special';
  }>;
  bossAttacks: [RaidBossMoveSpec, RaidBossMoveSpec, RaidBossMoveSpec, RaidBossMoveSpec];
  auraHex: string;
  secondaryHex: string;
  visualTheme: BossVisualTheme;
}

export interface RaidPartyScaling {
  partySize: number;
  tierNumber: RaidTierNumber;
  effectiveTier: RaidTierNumber;
  scaleMode: RaidScaleMode;
  tierLabel: string;
  bossRaidCp: number;
  bossMaxHp: number;
  shieldMaxHp: number;
  scaleMultiplier: number;
  timerSeconds: number;
  targetFightLabel: string;
  rewardCp: number;
  rewardLevel: number;
  xpReward: number;
  coinsReward: number;
  tierFactor: number;
  isHardChallenge: boolean;
}

export const RAID_SHINY_ODDS_DENOMINATOR = 64; // Independent fair 1/64 per-player shiny roll
export const RAID_REWARD_CP_CAP = 2860;
export const RAID_SHIELD_THRESHOLDS = [0.6, 0.3] as const;
export const RAID_SHIELD_DURATION_SEC = 10.0;
export const RAID_SHIELD_STAGGER_SEC = 4.0;
export const RAID_MAX_REVIVES_PER_PLAYER = 2;

export const RAID_TIER_META: Readonly<Record<RaidTierNumber, { label: string; shortLabel: string; recommendedPlayers: number }>> = Object.freeze({
  2: { label: 'TIER 2 • APEX DUO', shortLabel: 'Tier 2', recommendedPlayers: 2 },
  3: { label: 'TIER 3 • MYTHIC TRIO', shortLabel: 'Tier 3', recommendedPlayers: 3 },
  4: { label: 'TIER 4 • PRIMAL SURGE', shortLabel: 'Tier 4', recommendedPlayers: 4 },
  5: { label: 'TIER 5 • MEGA SOVEREIGN', shortLabel: 'Tier 5', recommendedPlayers: 5 },
  6: { label: 'TIER 6 • CALAMITY RAID', shortLabel: 'Tier 6', recommendedPlayers: 6 },
});

export const RAID_SCALING_TABLE: Readonly<Record<RaidTierNumber, RaidPartyScaling>> = Object.freeze({
  2: Object.freeze({
    partySize: 2,
    tierNumber: 2,
    effectiveTier: 2,
    scaleMode: 'auto',
    tierLabel: 'TIER 2 • APEX DUO',
    bossRaidCp: 9200,
    bossMaxHp: 7600,
    shieldMaxHp: 1140,
    scaleMultiplier: 2.4,
    timerSeconds: 150,
    targetFightLabel: '~75–105s',
    rewardCp: 2350,
    rewardLevel: 50,
    xpReward: 120,
    coinsReward: 450,
    tierFactor: 1.0,
    isHardChallenge: false,
  }),
  3: Object.freeze({
    partySize: 3,
    tierNumber: 3,
    effectiveTier: 3,
    scaleMode: 'auto',
    tierLabel: 'TIER 3 • MYTHIC TRIO',
    bossRaidCp: 15500,
    bossMaxHp: 12500,
    shieldMaxHp: 1880,
    scaleMultiplier: 2.7,
    timerSeconds: 180,
    targetFightLabel: '~80–110s',
    rewardCp: 2480,
    rewardLevel: 52,
    xpReward: 150,
    coinsReward: 550,
    tierFactor: 1.096,
    isHardChallenge: false,
  }),
  4: Object.freeze({
    partySize: 4,
    tierNumber: 4,
    effectiveTier: 4,
    scaleMode: 'auto',
    tierLabel: 'TIER 4 • PRIMAL SURGE',
    bossRaidCp: 23500,
    bossMaxHp: 18200,
    shieldMaxHp: 2730,
    scaleMultiplier: 3.0,
    timerSeconds: 210,
    targetFightLabel: '~85–115s',
    rewardCp: 2610,
    rewardLevel: 55,
    xpReward: 185,
    coinsReward: 680,
    tierFactor: 1.197,
    isHardChallenge: false,
  }),
  5: Object.freeze({
    partySize: 5,
    tierNumber: 5,
    effectiveTier: 5,
    scaleMode: 'auto',
    tierLabel: 'TIER 5 • MEGA SOVEREIGN',
    bossRaidCp: 34000,
    bossMaxHp: 24800,
    shieldMaxHp: 3720,
    scaleMultiplier: 3.3,
    timerSeconds: 240,
    targetFightLabel: '~90–120s',
    rewardCp: 2740,
    rewardLevel: 58,
    xpReward: 220,
    coinsReward: 820,
    tierFactor: 1.305,
    isHardChallenge: false,
  }),
  6: Object.freeze({
    partySize: 6,
    tierNumber: 6,
    effectiveTier: 6,
    scaleMode: 'auto',
    tierLabel: 'TIER 6 • CALAMITY RAID',
    bossRaidCp: 48500,
    bossMaxHp: 32400,
    shieldMaxHp: 4860,
    scaleMultiplier: 3.7,
    timerSeconds: 270,
    targetFightLabel: '~95–130s',
    rewardCp: 2860,
    rewardLevel: 60,
    xpReward: 260,
    coinsReward: 1000,
    tierFactor: 1.421,
    isHardChallenge: false,
  }),
});

export function getRaidScalingForPartySize(rawPartySize: number): RaidPartyScaling {
  const clamped = Math.max(2, Math.min(6, Math.round(Number(rawPartySize) || 2))) as RaidTierNumber;
  return RAID_SCALING_TABLE[clamped] || RAID_SCALING_TABLE[2];
}

/**
 * Resolves live Raid scaling according to `scaleMode`:
 * - `'auto'` (Recommended): scales Boss CP, HP, Shield, Timer, and Reward CP to actual party size (`2–6P`).
 * - `'fixed'`: locks Boss CP, HP, Shield, Timer, and Reward CP to the boss's native `baseTier` (or partySize if larger),
 *   so 2–3 veteran players can attempt Tier 5/6 Calamity Raids with a clear `isHardChallenge` warning.
 * Reward CP is strictly capped at `RAID_REWARD_CP_CAP` (2,860 CP).
 */
export function getRaidScalingForMode(
  rawPartySize: number,
  bossBaseTier: RaidTierNumber = 2,
  scaleMode: RaidScaleMode = 'auto'
): RaidPartyScaling {
  const partyClamped = Math.max(2, Math.min(6, Math.round(Number(rawPartySize) || 2))) as RaidTierNumber;
  const tierClamped = Math.max(2, Math.min(6, Math.round(Number(bossBaseTier) || 2))) as RaidTierNumber;
  const effectiveTier: RaidTierNumber =
    scaleMode === 'fixed' ? (Math.max(partyClamped, tierClamped) as RaidTierNumber) : partyClamped;
  const base = RAID_SCALING_TABLE[effectiveTier] || RAID_SCALING_TABLE[2];
  return {
    ...base,
    partySize: partyClamped,
    tierNumber: effectiveTier,
    effectiveTier,
    scaleMode,
    rewardCp: Math.min(RAID_REWARD_CP_CAP, base.rewardCp),
    isHardChallenge: scaleMode === 'fixed' && tierClamped > partyClamped,
  };
}

/**
 * Full 18-type defensive effectiveness fallback chart (used when DB `typeMatrix`
 * hasn't hydrated yet; when `typeMatrix` is available, `calculateTypeEffectiveness` is used).
 */
const FULL_18_TYPE_CHART: Readonly<Record<string, Readonly<Record<string, number>>>> = Object.freeze({
  normal: { rock: 0.5, ghost: 0, steel: 0.5 },
  fire: { fire: 0.5, water: 0.5, grass: 2, ice: 2, bug: 2, rock: 0.5, dragon: 0.5, steel: 2 },
  water: { fire: 2, water: 0.5, grass: 0.5, ground: 2, rock: 2, dragon: 0.5 },
  electric: { water: 2, electric: 0.5, grass: 0.5, ground: 0, flying: 2, dragon: 0.5 },
  grass: { fire: 0.5, water: 2, grass: 0.5, poison: 0.5, ground: 2, flying: 0.5, bug: 0.5, rock: 2, dragon: 0.5, steel: 0.5 },
  ice: { fire: 0.5, water: 0.5, grass: 2, ice: 0.5, ground: 2, flying: 2, dragon: 2, steel: 0.5 },
  fighting: { normal: 2, ice: 2, poison: 0.5, flying: 0.5, psychic: 0.5, bug: 0.5, rock: 2, ghost: 0, dark: 2, steel: 2, fairy: 0.5 },
  poison: { grass: 2, poison: 0.5, ground: 0.5, rock: 0.5, ghost: 0.5, steel: 0, fairy: 2 },
  ground: { fire: 2, electric: 2, grass: 0.5, poison: 2, flying: 0, bug: 0.5, rock: 2, steel: 2 },
  flying: { electric: 0.5, grass: 2, fighting: 2, bug: 2, rock: 0.5, steel: 0.5 },
  psychic: { fighting: 2, poison: 2, psychic: 0.5, dark: 0, steel: 0.5 },
  bug: { fire: 0.5, grass: 2, fighting: 0.5, poison: 0.5, flying: 0.5, psychic: 2, ghost: 0.5, dark: 2, steel: 0.5, fairy: 0.5 },
  rock: { fire: 2, ice: 2, fighting: 0.5, ground: 0.5, flying: 2, bug: 2, steel: 0.5 },
  ghost: { normal: 0, psychic: 2, ghost: 2, dark: 0.5 },
  dragon: { dragon: 2, steel: 0.5, fairy: 0 },
  dark: { fighting: 0.5, psychic: 2, ghost: 2, dark: 0.5, fairy: 0.5 },
  steel: { fire: 0.5, water: 0.5, electric: 0.5, ice: 2, rock: 2, steel: 0.5, fairy: 2 },
  fairy: { fire: 0.5, fighting: 2, poison: 0.5, dragon: 2, dark: 2, steel: 0.5 },
});

export const ALL_18_TYPES = Object.freeze(Object.keys(FULL_18_TYPE_CHART));

function computeFallbackTypeMultipliers(defenderTypes: readonly string[]): {
  weaknesses2x: string[];
  resistances: Array<{ type: string; multiplier: number }>;
} {
  const weaknesses2x: string[] = [];
  const resistances: Array<{ type: string; multiplier: number }> = [];
  for (const atk of ALL_18_TYPES) {
    let mult = 1;
    const row = FULL_18_TYPE_CHART[atk] || {};
    for (const def of defenderTypes) {
      const d = String(def || '').toLowerCase();
      if (d in row) mult *= row[d];
    }
    if (mult >= 2) weaknesses2x.push(atk);
    else if (mult < 1) resistances.push({ type: atk, multiplier: mult });
  }
  return { weaknesses2x, resistances };
}

function art(dexId: number): string {
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${dexId}.png`;
}
function shinyArt(dexId: number): string {
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/shiny/${dexId}.png`;
}
function sprite(dexId: number): string {
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${dexId}.png`;
}

interface RawBossSeed {
  id: string;
  dexId: number;
  speciesId: number;
  name: string;
  displayName: string;
  title: string;
  subtitle: string;
  baseTier: RaidTierNumber;
  types: [string] | [string, string];
  enabledInPhase1?: boolean;
  weightKg: number;
  heightM: number;
  baseStatTotal: number;
  visualTheme: BossVisualTheme;
  rewardMoves: RaidBossDefinition['rewardMoves'];
  bossAttacks: [RaidBossMoveSpec, RaidBossMoveSpec, RaidBossMoveSpec, RaidBossMoveSpec];
}

function defineBoss(seed: RawBossSeed): RaidBossDefinition {
  const { weaknesses2x, resistances } = computeFallbackTypeMultipliers(seed.types);
  const tierScale = RAID_SCALING_TABLE[seed.baseTier] || RAID_SCALING_TABLE[2];
  const bstFactor = Math.max(0.88, Math.min(1.16, seed.baseStatTotal / 660));
  const baseCp = Math.round(tierScale.bossRaidCp * bstFactor);
  const raidHp = Math.round(tierScale.bossMaxHp * (0.94 + (bstFactor - 0.88) * 0.45));
  const rewardCp = Math.min(RAID_REWARD_CP_CAP, Math.round(tierScale.rewardCp * Math.min(1.03, bstFactor)));
  const signatureMove = seed.rewardMoves[0]?.display_name || seed.bossAttacks[0]?.displayName || 'Hyper Beam';
  const model3d = resolveRaidBoss3DModel({
    id: seed.id,
    dexId: seed.dexId,
    speciesId: seed.speciesId,
    types: seed.types,
    artworkUrl: art(seed.dexId),
  });

  return Object.freeze({
    id: seed.id,
    dexId: seed.dexId,
    speciesId: seed.speciesId,
    name: seed.name,
    displayName: seed.displayName,
    title: seed.title,
    subtitle: seed.subtitle,
    tier: seed.baseTier,
    baseTier: seed.baseTier,
    recommendedPlayers: seed.baseTier,
    types: seed.types,
    enabledInPhase1: Boolean(seed.enabledInPhase1),
    enabledInPhase2: true,
    defaultArenaTheme: seed.visualTheme.defaultArenaTheme,
    artworkUrl: art(seed.dexId),
    shinyArtworkUrl: shinyArt(seed.dexId),
    spriteUrl: sprite(seed.dexId),
    modelPath: model3d.glbUrl,
    posture: model3d.posture,
    weightKg: seed.weightKg,
    heightM: seed.heightM,
    baseStatTotal: seed.baseStatTotal,
    baseCp,
    raidHp,
    rewardCp,
    scaleMultiplier: tierScale.scaleMultiplier,
    signatureMove,
    weaknesses: weaknesses2x,
    weaknesses2x,
    resistances,
    rewardMoves: seed.rewardMoves,
    bossAttacks: seed.bossAttacks,
    auraHex: seed.visualTheme.auraHex,
    secondaryHex: seed.visualTheme.secondaryHex,
    visualTheme: Object.freeze(seed.visualTheme),
  });
}

const RAW_BOSS_LIST: RawBossSeed[] = [
  // ======================== TIER 2 · APEX DUO ========================
  {
    id: 'solgaleo',
    dexId: 791,
    speciesId: 791,
    name: 'solgaleo',
    displayName: 'Solgaleo',
    title: 'Sunne Emissary',
    subtitle: 'Radiant Solar Lion • Tier 2 Apex Duo',
    baseTier: 2,
    types: ['psychic', 'steel'],
    enabledInPhase1: true,
    weightKg: 230.0,
    heightM: 3.4,
    baseStatTotal: 680,
    visualTheme: {
      defaultArenaTheme: 'grass',
      skyPortalHex: '#FACC15',
      auraHex: '#FACC15',
      secondaryHex: '#22D3EE',
      telegraphAccentHex: '#FB923C',
      craterTintHex: '#D97706',
      shieldHex: '#FDE047',
    },
    rewardMoves: [
      { name: 'sunsteel-strike', display_name: 'Sunsteel Strike', type_name: 'steel', power: 100, damage_class: 'physical' },
      { name: 'zen-headbutt', display_name: 'Zen Headbutt', type_name: 'psychic', power: 80, damage_class: 'physical' },
      { name: 'flare-blitz', display_name: 'Flare Blitz', type_name: 'fire', power: 120, damage_class: 'physical' },
      { name: 'wild-charge', display_name: 'Wild Charge', type_name: 'electric', power: 90, damage_class: 'physical' },
    ],
    bossAttacks: [
      { id: 'sunsteel-strike', name: 'sunsteel-strike', displayName: 'SUNSTEEL STRIKE', type: 'steel', power: 120, damageClass: 'physical', telegraphKind: 'line_beam', warnMs: 1200, damagePctMin: 0.36, damagePctMax: 0.5, accentHex: '#FACC15' },
      { id: 'solar-flare-rings', name: 'solar-flare-rings', displayName: 'SOLAR FLARE RINGS', type: 'fire', power: 95, damageClass: 'special', telegraphKind: 'targeted_rings', warnMs: 1450, damagePctMin: 0.22, damagePctMax: 0.32, accentHex: '#FB923C' },
      { id: 'radiant-shockwave', name: 'radiant-shockwave', displayName: 'RADIANT SHOCKWAVE', type: 'psychic', power: 105, damageClass: 'special', telegraphKind: 'expanding_ring', warnMs: 1500, damagePctMin: 0.24, damagePctMax: 0.34, accentHex: '#F43F5E' },
      { id: 'corona-cleave', name: 'corona-cleave', displayName: 'CORONA CLEAVE', type: 'steel', power: 110, damageClass: 'physical', telegraphKind: 'cone_cleave', warnMs: 1250, damagePctMin: 0.3, damagePctMax: 0.42, accentHex: '#FDE047' },
    ],
  },
  {
    id: 'lunala',
    dexId: 792,
    speciesId: 792,
    name: 'lunala',
    displayName: 'Lunala',
    title: 'Moone Emissary',
    subtitle: 'Full Moon Phantasm • Tier 2 Apex Duo',
    baseTier: 2,
    types: ['psychic', 'ghost'],
    weightKg: 120.0,
    heightM: 4.0,
    baseStatTotal: 680,
    visualTheme: {
      defaultArenaTheme: 'ruins',
      skyPortalHex: '#A855F7',
      auraHex: '#C084FC',
      secondaryHex: '#38BDF8',
      telegraphAccentHex: '#A855F7',
      craterTintHex: '#581C87',
      shieldHex: '#C084FC',
    },
    rewardMoves: [
      { name: 'moongeist-beam', display_name: 'Moongeist Beam', type_name: 'ghost', power: 100, damage_class: 'special' },
      { name: 'psychic', display_name: 'Psychic', type_name: 'psychic', power: 90, damage_class: 'special' },
      { name: 'moonblast', display_name: 'Moonblast', type_name: 'fairy', power: 95, damage_class: 'special' },
      { name: 'air-slash', display_name: 'Air Slash', type_name: 'flying', power: 75, damage_class: 'special' },
    ],
    bossAttacks: [
      { id: 'moongeist-beam', name: 'moongeist-beam', displayName: 'MOONGEIST BEAM', type: 'ghost', power: 120, damageClass: 'special', telegraphKind: 'line_beam', warnMs: 1200, damagePctMin: 0.36, damagePctMax: 0.5, accentHex: '#A855F7' },
      { id: 'eclipse-rings', name: 'eclipse-rings', displayName: 'ECLIPSE RINGS', type: 'dark', power: 95, damageClass: 'special', telegraphKind: 'targeted_rings', warnMs: 1450, damagePctMin: 0.22, damagePctMax: 0.32, accentHex: '#818CF8' },
      { id: 'lunar-pulse', name: 'lunar-pulse', displayName: 'LUNAR SHOCKWAVE', type: 'psychic', power: 105, damageClass: 'special', telegraphKind: 'expanding_ring', warnMs: 1500, damagePctMin: 0.24, damagePctMax: 0.34, accentHex: '#EC4899' },
      { id: 'crescent-sweep', name: 'crescent-sweep', displayName: 'CRESCENT SWEEP', type: 'ghost', power: 110, damageClass: 'special', telegraphKind: 'cone_cleave', warnMs: 1250, damagePctMin: 0.3, damagePctMax: 0.42, accentHex: '#C084FC' },
    ],
  },
  {
    id: 'giratina-origin',
    dexId: 10007,
    speciesId: 487,
    name: 'giratina-origin',
    displayName: 'Giratina (Origin)',
    title: 'Distortion Sovereign',
    subtitle: 'Antimatter Serpent • Tier 2 Apex Duo',
    baseTier: 2,
    types: ['ghost', 'dragon'],
    weightKg: 650.0,
    heightM: 6.9,
    baseStatTotal: 680,
    visualTheme: {
      defaultArenaTheme: 'ruins',
      skyPortalHex: '#DC2626',
      auraHex: '#EF4444',
      secondaryHex: '#A855F7',
      telegraphAccentHex: '#F43F5E',
      craterTintHex: '#7F1D1D',
      shieldHex: '#FB7185',
    },
    rewardMoves: [
      { name: 'shadow-force', display_name: 'Shadow Force', type_name: 'ghost', power: 120, damage_class: 'physical' },
      { name: 'dragon-pulse', display_name: 'Dragon Pulse', type_name: 'dragon', power: 85, damage_class: 'special' },
      { name: 'aura-sphere', display_name: 'Aura Sphere', type_name: 'fighting', power: 80, damage_class: 'special' },
      { name: 'earth-power', display_name: 'Earth Power', type_name: 'ground', power: 90, damage_class: 'special' },
    ],
    bossAttacks: [
      { id: 'shadow-force-lance', name: 'shadow-force', displayName: 'SHADOW FORCE', type: 'ghost', power: 120, damageClass: 'physical', telegraphKind: 'line_beam', warnMs: 1200, damagePctMin: 0.36, damagePctMax: 0.5, accentHex: '#EF4444' },
      { id: 'distortion-rifts', name: 'ominous-wind', displayName: 'DISTORTION RIFTS', type: 'ghost', power: 95, damageClass: 'special', telegraphKind: 'targeted_rings', warnMs: 1450, damagePctMin: 0.22, damagePctMax: 0.32, accentHex: '#A855F7' },
      { id: 'antimatter-pulse', name: 'dragon-pulse', displayName: 'ANTIMATTER PULSE', type: 'dragon', power: 105, damageClass: 'special', telegraphKind: 'expanding_ring', warnMs: 1500, damagePctMin: 0.24, damagePctMax: 0.34, accentHex: '#F43F5E' },
      { id: 'abyssal-wing-cleave', name: 'dragon-claw', displayName: 'ABYSSAL CLEAVE', type: 'dragon', power: 110, damageClass: 'physical', telegraphKind: 'cone_cleave', warnMs: 1250, damagePctMin: 0.3, damagePctMax: 0.42, accentHex: '#FB7185' },
    ],
  },

  // ======================== TIER 3 · MYTHIC TRIO ========================
  {
    id: 'kyurem-black',
    dexId: 10022,
    speciesId: 646,
    name: 'kyurem-black',
    displayName: 'Black Kyurem',
    title: 'Overdrive Glacier',
    subtitle: 'Freeze Shock Titan • Tier 3 Mythic Trio',
    baseTier: 3,
    types: ['dragon', 'ice'],
    weightKg: 325.0,
    heightM: 3.3,
    baseStatTotal: 700,
    visualTheme: {
      defaultArenaTheme: 'ice',
      skyPortalHex: '#38BDF8',
      auraHex: '#60A5FA',
      secondaryHex: '#FACC15',
      telegraphAccentHex: '#38BDF8',
      craterTintHex: '#1E3A8A',
      shieldHex: '#7DD3FC',
    },
    rewardMoves: [
      { name: 'freeze-shock', display_name: 'Freeze Shock', type_name: 'ice', power: 140, damage_class: 'physical' },
      { name: 'fusion-bolt', display_name: 'Fusion Bolt', type_name: 'electric', power: 100, damage_class: 'physical' },
      { name: 'outrage', display_name: 'Outrage', type_name: 'dragon', power: 120, damage_class: 'physical' },
      { name: 'icicle-spear', display_name: 'Icicle Spear', type_name: 'ice', power: 85, damage_class: 'physical' },
    ],
    bossAttacks: [
      { id: 'freeze-shock', name: 'freeze-shock', displayName: 'FREEZE SHOCK', type: 'ice', power: 130, damageClass: 'physical', telegraphKind: 'line_beam', warnMs: 1180, damagePctMin: 0.36, damagePctMax: 0.5, accentHex: '#38BDF8' },
      { id: 'fusion-bolt-rings', name: 'fusion-bolt', displayName: 'FUSION BOLT STRIKES', type: 'electric', power: 100, damageClass: 'physical', telegraphKind: 'targeted_rings', warnMs: 1420, damagePctMin: 0.24, damagePctMax: 0.34, accentHex: '#FACC15' },
      { id: 'cryo-overdrive', name: 'glaciate', displayName: 'CRYO OVERDRIVE', type: 'ice', power: 110, damageClass: 'special', telegraphKind: 'expanding_ring', warnMs: 1480, damagePctMin: 0.25, damagePctMax: 0.36, accentHex: '#60A5FA' },
      { id: 'voltage-claw-cleave', name: 'dragon-claw', displayName: 'OVERDRIVE CLEAVE', type: 'dragon', power: 115, damageClass: 'physical', telegraphKind: 'cone_cleave', warnMs: 1220, damagePctMin: 0.3, damagePctMax: 0.42, accentHex: '#7DD3FC' },
    ],
  },
  {
    id: 'kyurem-white',
    dexId: 10023,
    speciesId: 646,
    name: 'kyurem-white',
    displayName: 'White Kyurem',
    title: 'Blazing Frost',
    subtitle: 'Ice Burn Sovereign • Tier 3 Mythic Trio',
    baseTier: 3,
    types: ['dragon', 'ice'],
    weightKg: 325.0,
    heightM: 3.6,
    baseStatTotal: 700,
    visualTheme: {
      defaultArenaTheme: 'ice',
      skyPortalHex: '#FB923C',
      auraHex: '#E0F2FE',
      secondaryHex: '#FB923C',
      telegraphAccentHex: '#F97316',
      craterTintHex: '#9A3412',
      shieldHex: '#BAE6FD',
    },
    rewardMoves: [
      { name: 'ice-burn', display_name: 'Ice Burn', type_name: 'ice', power: 140, damage_class: 'special' },
      { name: 'fusion-flare', display_name: 'Fusion Flare', type_name: 'fire', power: 100, damage_class: 'special' },
      { name: 'draco-meteor', display_name: 'Draco Meteor', type_name: 'dragon', power: 130, damage_class: 'special' },
      { name: 'ice-beam', display_name: 'Ice Beam', type_name: 'ice', power: 90, damage_class: 'special' },
    ],
    bossAttacks: [
      { id: 'ice-burn-beam', name: 'ice-burn', displayName: 'ICE BURN', type: 'ice', power: 130, damageClass: 'special', telegraphKind: 'line_beam', warnMs: 1180, damagePctMin: 0.36, damagePctMax: 0.5, accentHex: '#67E8F9' },
      { id: 'fusion-flare-rings', name: 'fusion-flare', displayName: 'FUSION FLARE', type: 'fire', power: 100, damageClass: 'special', telegraphKind: 'targeted_rings', warnMs: 1420, damagePctMin: 0.24, damagePctMax: 0.34, accentHex: '#FB923C' },
      { id: 'thermal-blizzard', name: 'blizzard', displayName: 'THERMAL BLIZZARD', type: 'ice', power: 110, damageClass: 'special', telegraphKind: 'expanding_ring', warnMs: 1480, damagePctMin: 0.25, damagePctMax: 0.36, accentHex: '#38BDF8' },
      { id: 'frostfire-cleave', name: 'draco-meteor', displayName: 'FROSTFIRE SWEEP', type: 'dragon', power: 115, damageClass: 'special', telegraphKind: 'cone_cleave', warnMs: 1220, damagePctMin: 0.3, damagePctMax: 0.42, accentHex: '#FDBA74' },
    ],
  },
  {
    id: 'zacian-crowned',
    dexId: 10188,
    speciesId: 888,
    name: 'zacian-crowned',
    displayName: 'Crowned Sword Zacian',
    title: 'Blade of Galar',
    subtitle: 'Behemoth Blade Monarch • Tier 3 Mythic Trio',
    baseTier: 3,
    types: ['fairy', 'steel'],
    weightKg: 355.0,
    heightM: 2.8,
    baseStatTotal: 720,
    visualTheme: {
      defaultArenaTheme: 'grass',
      skyPortalHex: '#22D3EE',
      auraHex: '#22D3EE',
      secondaryHex: '#F472B6',
      telegraphAccentHex: '#38BDF8',
      craterTintHex: '#0E7490',
      shieldHex: '#67E8F9',
    },
    rewardMoves: [
      { name: 'behemoth-blade', display_name: 'Behemoth Blade', type_name: 'steel', power: 100, damage_class: 'physical' },
      { name: 'play-rough', display_name: 'Play Rough', type_name: 'fairy', power: 90, damage_class: 'physical' },
      { name: 'sacred-sword', display_name: 'Sacred Sword', type_name: 'fighting', power: 90, damage_class: 'physical' },
      { name: 'wild-charge', display_name: 'Wild Charge', type_name: 'electric', power: 90, damage_class: 'physical' },
    ],
    bossAttacks: [
      { id: 'behemoth-blade', name: 'behemoth-blade', displayName: 'BEHEMOTH BLADE', type: 'steel', power: 130, damageClass: 'physical', telegraphKind: 'line_beam', warnMs: 1150, damagePctMin: 0.38, damagePctMax: 0.52, accentHex: '#22D3EE' },
      { id: 'moonlit-blades', name: 'play-rough', displayName: 'FEY BLADE RAIN', type: 'fairy', power: 95, damageClass: 'physical', telegraphKind: 'targeted_rings', warnMs: 1400, damagePctMin: 0.24, damagePctMax: 0.34, accentHex: '#F472B6' },
      { id: 'sovereign-burst', name: 'iron-head', displayName: 'SOVEREIGN SHOCKWAVE', type: 'steel', power: 105, damageClass: 'physical', telegraphKind: 'expanding_ring', warnMs: 1450, damagePctMin: 0.25, damagePctMax: 0.36, accentHex: '#38BDF8' },
      { id: 'behemoth-cleave', name: 'sacred-sword', displayName: 'CROWNED CLEAVE', type: 'steel', power: 120, damageClass: 'physical', telegraphKind: 'cone_cleave', warnMs: 1200, damagePctMin: 0.32, damagePctMax: 0.44, accentHex: '#FACC15' },
    ],
  },
  {
    id: 'zamazenta-crowned',
    dexId: 10189,
    speciesId: 889,
    name: 'zamazenta-crowned',
    displayName: 'Crowned Shield Zamazenta',
    title: 'Aegis of Galar',
    subtitle: 'Behemoth Bash Bastion • Tier 3 Mythic Trio',
    baseTier: 3,
    types: ['fighting', 'steel'],
    weightKg: 785.0,
    heightM: 2.9,
    baseStatTotal: 720,
    visualTheme: {
      defaultArenaTheme: 'ruins',
      skyPortalHex: '#F43F5E',
      auraHex: '#FB7185',
      secondaryHex: '#FACC15',
      telegraphAccentHex: '#F43F5E',
      craterTintHex: '#881337',
      shieldHex: '#FDA4AF',
    },
    rewardMoves: [
      { name: 'behemoth-bash', display_name: 'Behemoth Bash', type_name: 'steel', power: 100, damage_class: 'physical' },
      { name: 'close-combat', display_name: 'Close Combat', type_name: 'fighting', power: 120, damage_class: 'physical' },
      { name: 'body-press', display_name: 'Body Press', type_name: 'fighting', power: 80, damage_class: 'physical' },
      { name: 'crunch', display_name: 'Crunch', type_name: 'dark', power: 80, damage_class: 'physical' },
    ],
    bossAttacks: [
      { id: 'behemoth-bash', name: 'behemoth-bash', displayName: 'BEHEMOTH BASH', type: 'steel', power: 125, damageClass: 'physical', telegraphKind: 'line_beam', warnMs: 1180, damagePctMin: 0.36, damagePctMax: 0.5, accentHex: '#F43F5E' },
      { id: 'aegis-meteor', name: 'close-combat', displayName: 'AEGIS IMPACT', type: 'fighting', power: 100, damageClass: 'physical', telegraphKind: 'targeted_rings', warnMs: 1420, damagePctMin: 0.24, damagePctMax: 0.34, accentHex: '#FACC15' },
      { id: 'bastion-quake', name: 'body-press', displayName: 'BASTION SHOCKWAVE', type: 'fighting', power: 110, damageClass: 'physical', telegraphKind: 'expanding_ring', warnMs: 1460, damagePctMin: 0.26, damagePctMax: 0.38, accentHex: '#FB7185' },
      { id: 'shield-ram-cleave', name: 'iron-head', displayName: 'SHIELD RAM CLEAVE', type: 'steel', power: 115, damageClass: 'physical', telegraphKind: 'cone_cleave', warnMs: 1220, damagePctMin: 0.3, damagePctMax: 0.42, accentHex: '#FDE047' },
    ],
  },

  // ======================== TIER 4 · PRIMAL SURGE ========================
  {
    id: 'groudon-primal',
    dexId: 10078,
    speciesId: 383,
    name: 'groudon-primal',
    displayName: 'Primal Groudon',
    title: 'Desolate Land Titan',
    subtitle: 'Continental Magma Colossus • Tier 4 Primal Surge',
    baseTier: 4,
    types: ['ground', 'fire'],
    weightKg: 999.7,
    heightM: 5.0,
    baseStatTotal: 770,
    visualTheme: {
      defaultArenaTheme: 'volcano',
      skyPortalHex: '#F97316',
      auraHex: '#FB923C',
      secondaryHex: '#FACC15',
      telegraphAccentHex: '#EA580C',
      craterTintHex: '#9A3412',
      shieldHex: '#FDBA74',
    },
    rewardMoves: [
      { name: 'precipice-blades', display_name: 'Precipice Blades', type_name: 'ground', power: 120, damage_class: 'physical' },
      { name: 'eruption', display_name: 'Eruption', type_name: 'fire', power: 150, damage_class: 'special' },
      { name: 'fire-punch', display_name: 'Fire Punch', type_name: 'fire', power: 75, damage_class: 'physical' },
      { name: 'solar-beam', display_name: 'Solar Beam', type_name: 'grass', power: 120, damage_class: 'special' },
    ],
    bossAttacks: [
      { id: 'precipice-blades', name: 'precipice-blades', displayName: 'PRECIPICE BLADES', type: 'ground', power: 135, damageClass: 'physical', telegraphKind: 'line_beam', warnMs: 1150, damagePctMin: 0.38, damagePctMax: 0.52, accentHex: '#F97316' },
      { id: 'eruption-plumes', name: 'eruption', displayName: 'MAGMA ERUPTION', type: 'fire', power: 110, damageClass: 'special', telegraphKind: 'targeted_rings', warnMs: 1400, damagePctMin: 0.25, damagePctMax: 0.35, accentHex: '#EF4444' },
      { id: 'tectonic-quake', name: 'earthquake', displayName: 'TECTONIC QUAKE', type: 'ground', power: 115, damageClass: 'physical', telegraphKind: 'expanding_ring', warnMs: 1450, damagePctMin: 0.26, damagePctMax: 0.38, accentHex: '#F59E0B' },
      { id: 'molten-claw-cleave', name: 'lava-plume', displayName: 'MOLTEN CLEAVE', type: 'fire', power: 120, damageClass: 'physical', telegraphKind: 'cone_cleave', warnMs: 1200, damagePctMin: 0.32, damagePctMax: 0.44, accentHex: '#FB923C' },
    ],
  },
  {
    id: 'kyogre-primal',
    dexId: 10077,
    speciesId: 382,
    name: 'kyogre-primal',
    displayName: 'Primal Kyogre',
    title: 'Primordial Sea Leviathan',
    subtitle: 'Abyssal Tempest Lord • Tier 4 Primal Surge',
    baseTier: 4,
    types: ['water'],
    weightKg: 430.0,
    heightM: 9.8,
    baseStatTotal: 770,
    visualTheme: {
      defaultArenaTheme: 'seaside',
      skyPortalHex: '#0EA5E9',
      auraHex: '#38BDF8',
      secondaryHex: '#22D3EE',
      telegraphAccentHex: '#0284C7',
      craterTintHex: '#0C4A6E',
      shieldHex: '#7DD3FC',
    },
    rewardMoves: [
      { name: 'origin-pulse', display_name: 'Origin Pulse', type_name: 'water', power: 110, damage_class: 'special' },
      { name: 'water-spout', display_name: 'Water Spout', type_name: 'water', power: 150, damage_class: 'special' },
      { name: 'thunder', display_name: 'Thunder', type_name: 'electric', power: 110, damage_class: 'special' },
      { name: 'ice-beam', display_name: 'Ice Beam', type_name: 'ice', power: 90, damage_class: 'special' },
    ],
    bossAttacks: [
      { id: 'origin-pulse', name: 'origin-pulse', displayName: 'ORIGIN PULSE', type: 'water', power: 135, damageClass: 'special', telegraphKind: 'line_beam', warnMs: 1150, damagePctMin: 0.38, damagePctMax: 0.52, accentHex: '#0EA5E9' },
      { id: 'primordial-thunder', name: 'thunder', displayName: 'PRIMORDIAL THUNDER', type: 'electric', power: 110, damageClass: 'special', telegraphKind: 'targeted_rings', warnMs: 1400, damagePctMin: 0.25, damagePctMax: 0.35, accentHex: '#38BDF8' },
      { id: 'maelstrom-surge', name: 'surf', displayName: 'MAELSTROM SURGE', type: 'water', power: 115, damageClass: 'special', telegraphKind: 'expanding_ring', warnMs: 1450, damagePctMin: 0.26, damagePctMax: 0.38, accentHex: '#22D3EE' },
      { id: 'tidal-wave-cleave', name: 'water-spout', displayName: 'TIDAL CLEAVE', type: 'water', power: 120, damageClass: 'special', telegraphKind: 'cone_cleave', warnMs: 1200, damagePctMin: 0.32, damagePctMax: 0.44, accentHex: '#67E8F9' },
    ],
  },
  {
    id: 'necrozma-dusk',
    dexId: 10155,
    speciesId: 800,
    name: 'necrozma-dusk',
    displayName: 'Dusk Mane Necrozma',
    title: 'Prism Sun Devourer',
    subtitle: 'Eclipsed Solar Armor • Tier 4 Primal Surge',
    baseTier: 4,
    types: ['psychic', 'steel'],
    weightKg: 460.0,
    heightM: 3.8,
    baseStatTotal: 680,
    visualTheme: {
      defaultArenaTheme: 'volcano',
      skyPortalHex: '#F59E0B',
      auraHex: '#F59E0B',
      secondaryHex: '#E879F9',
      telegraphAccentHex: '#F59E0B',
      craterTintHex: '#78350F',
      shieldHex: '#FCD34D',
    },
    rewardMoves: [
      { name: 'sunsteel-strike', display_name: 'Sunsteel Strike', type_name: 'steel', power: 100, damage_class: 'physical' },
      { name: 'photon-geyser', display_name: 'Photon Geyser', type_name: 'psychic', power: 100, damage_class: 'special' },
      { name: 'earthquake', display_name: 'Earthquake', type_name: 'ground', power: 100, damage_class: 'physical' },
      { name: 'outrage', display_name: 'Outrage', type_name: 'dragon', power: 120, damage_class: 'physical' },
    ],
    bossAttacks: [
      { id: 'dusk-sunsteel', name: 'sunsteel-strike', displayName: 'ECLIPSE SUNSTEEL', type: 'steel', power: 130, damageClass: 'physical', telegraphKind: 'line_beam', warnMs: 1150, damagePctMin: 0.38, damagePctMax: 0.52, accentHex: '#F59E0B' },
      { id: 'photon-eruption', name: 'photon-geyser', displayName: 'PHOTON GEYSER', type: 'psychic', power: 110, damageClass: 'special', telegraphKind: 'targeted_rings', warnMs: 1400, damagePctMin: 0.25, damagePctMax: 0.35, accentHex: '#E879F9' },
      { id: 'prism-shockwave', name: 'prismatic-laser', displayName: 'PRISM SHOCKWAVE', type: 'psychic', power: 115, damageClass: 'special', telegraphKind: 'expanding_ring', warnMs: 1450, damagePctMin: 0.26, damagePctMax: 0.38, accentHex: '#FACC15' },
      { id: 'dusk-prism-cleave', name: 'metal-claw', displayName: 'PRISM FANG CLEAVE', type: 'steel', power: 120, damageClass: 'physical', telegraphKind: 'cone_cleave', warnMs: 1200, damagePctMin: 0.32, damagePctMax: 0.44, accentHex: '#FBBF24' },
    ],
  },
  {
    id: 'necrozma-dawn',
    dexId: 10156,
    speciesId: 800,
    name: 'necrozma-dawn',
    displayName: 'Dawn Wings Necrozma',
    title: 'Prism Moon Devourer',
    subtitle: 'Eclipsed Lunar Armor • Tier 4 Primal Surge',
    baseTier: 4,
    types: ['psychic', 'ghost'],
    weightKg: 350.0,
    heightM: 4.2,
    baseStatTotal: 680,
    visualTheme: {
      defaultArenaTheme: 'ruins',
      skyPortalHex: '#8B5CF6',
      auraHex: '#A78BFA',
      secondaryHex: '#22D3EE',
      telegraphAccentHex: '#8B5CF6',
      craterTintHex: '#4C1D95',
      shieldHex: '#C4B5FD',
    },
    rewardMoves: [
      { name: 'moongeist-beam', display_name: 'Moongeist Beam', type_name: 'ghost', power: 100, damage_class: 'special' },
      { name: 'photon-geyser', display_name: 'Photon Geyser', type_name: 'psychic', power: 100, damage_class: 'special' },
      { name: 'power-gem', display_name: 'Power Gem', type_name: 'rock', power: 80, damage_class: 'special' },
      { name: 'dark-pulse', display_name: 'Dark Pulse', type_name: 'dark', power: 80, damage_class: 'special' },
    ],
    bossAttacks: [
      { id: 'dawn-moongeist', name: 'moongeist-beam', displayName: 'ECLIPSE MOONGEIST', type: 'ghost', power: 130, damageClass: 'special', telegraphKind: 'line_beam', warnMs: 1150, damagePctMin: 0.38, damagePctMax: 0.52, accentHex: '#8B5CF6' },
      { id: 'dawn-photon-rings', name: 'photon-geyser', displayName: 'PHOTON RINGS', type: 'psychic', power: 110, damageClass: 'special', telegraphKind: 'targeted_rings', warnMs: 1400, damagePctMin: 0.25, damagePctMax: 0.35, accentHex: '#38BDF8' },
      { id: 'umbral-prism-wave', name: 'dark-pulse', displayName: 'UMBRAL SHOCKWAVE', type: 'ghost', power: 115, damageClass: 'special', telegraphKind: 'expanding_ring', warnMs: 1450, damagePctMin: 0.26, damagePctMax: 0.38, accentHex: '#A78BFA' },
      { id: 'prism-wing-cleave', name: 'prismatic-laser', displayName: 'PRISM WING CLEAVE', type: 'psychic', power: 120, damageClass: 'special', telegraphKind: 'cone_cleave', warnMs: 1200, damagePctMin: 0.32, damagePctMax: 0.44, accentHex: '#C084FC' },
    ],
  },

  // ======================== TIER 5 · MEGA SOVEREIGN ========================
  {
    id: 'rayquaza-mega',
    dexId: 10079,
    speciesId: 384,
    name: 'rayquaza-mega',
    displayName: 'Mega Rayquaza',
    title: 'Delta Stream Emperor',
    subtitle: 'Ozone Sky Ascendant • Tier 5 Mega Sovereign',
    baseTier: 5,
    types: ['dragon', 'flying'],
    weightKg: 392.0,
    heightM: 10.8,
    baseStatTotal: 780,
    visualTheme: {
      defaultArenaTheme: 'forest',
      skyPortalHex: '#10B981',
      auraHex: '#34D399',
      secondaryHex: '#FACC15',
      telegraphAccentHex: '#10B981',
      craterTintHex: '#065F46',
      shieldHex: '#6EE7B7',
      hasEnergyHalo: true,
    },
    rewardMoves: [
      { name: 'dragon-ascent', display_name: 'Dragon Ascent', type_name: 'flying', power: 120, damage_class: 'physical' },
      { name: 'outrage', display_name: 'Outrage', type_name: 'dragon', power: 120, damage_class: 'physical' },
      { name: 'extreme-speed', display_name: 'Extreme Speed', type_name: 'normal', power: 80, damage_class: 'physical' },
      { name: 'v-create', display_name: 'V-Create', type_name: 'fire', power: 180, damage_class: 'physical' },
    ],
    bossAttacks: [
      { id: 'dragon-ascent', name: 'dragon-ascent', displayName: 'DRAGON ASCENT', type: 'flying', power: 140, damageClass: 'physical', telegraphKind: 'line_beam', warnMs: 1120, damagePctMin: 0.4, damagePctMax: 0.54, accentHex: '#10B981' },
      { id: 'draco-meteors', name: 'draco-meteor', displayName: 'DRACO METEOR STORM', type: 'dragon', power: 115, damageClass: 'special', telegraphKind: 'targeted_rings', warnMs: 1380, damagePctMin: 0.26, damagePctMax: 0.36, accentHex: '#FACC15' },
      { id: 'delta-stream-pulse', name: 'hurricane', displayName: 'DELTA STREAM SURGE', type: 'flying', power: 120, damageClass: 'special', telegraphKind: 'expanding_ring', warnMs: 1420, damagePctMin: 0.27, damagePctMax: 0.39, accentHex: '#34D399' },
      { id: 'emerald-tempest-cleave', name: 'outrage', displayName: 'EMERALD TEMPEST', type: 'dragon', power: 125, damageClass: 'physical', telegraphKind: 'cone_cleave', warnMs: 1180, damagePctMin: 0.33, damagePctMax: 0.45, accentHex: '#6EE7B7' },
    ],
  },
  {
    id: 'mewtwo-mega-x',
    dexId: 10043,
    speciesId: 150,
    name: 'mewtwo-mega-x',
    displayName: 'Mega Mewtwo X',
    title: 'Apex Kinetic Titan',
    subtitle: 'Psystrike Brawler • Tier 5 Mega Sovereign',
    baseTier: 5,
    types: ['psychic', 'fighting'],
    weightKg: 127.0,
    heightM: 2.3,
    baseStatTotal: 780,
    visualTheme: {
      defaultArenaTheme: 'ruins',
      skyPortalHex: '#E879F9',
      auraHex: '#D946EF',
      secondaryHex: '#38BDF8',
      telegraphAccentHex: '#F43F5E',
      craterTintHex: '#701A75',
      shieldHex: '#F0ABFC',
    },
    rewardMoves: [
      { name: 'psystrike', display_name: 'Psystrike', type_name: 'psychic', power: 100, damage_class: 'special' },
      { name: 'focus-blast', display_name: 'Focus Blast', type_name: 'fighting', power: 120, damage_class: 'special' },
      { name: 'drain-punch', display_name: 'Drain Punch', type_name: 'fighting', power: 75, damage_class: 'physical' },
      { name: 'ice-punch', display_name: 'Ice Punch', type_name: 'ice', power: 75, damage_class: 'physical' },
    ],
    bossAttacks: [
      { id: 'psystrike-x', name: 'psystrike', displayName: 'PSYSTRIKE LANCE', type: 'psychic', power: 135, damageClass: 'special', telegraphKind: 'line_beam', warnMs: 1120, damagePctMin: 0.38, damagePctMax: 0.52, accentHex: '#E879F9' },
      { id: 'focus-fissures', name: 'focus-blast', displayName: 'FOCUS BLAST RINGS', type: 'fighting', power: 115, damageClass: 'special', telegraphKind: 'targeted_rings', warnMs: 1380, damagePctMin: 0.26, damagePctMax: 0.36, accentHex: '#F43F5E' },
      { id: 'kinetic-shockwave', name: 'aura-sphere', displayName: 'KINETIC SHOCKWAVE', type: 'fighting', power: 115, damageClass: 'special', telegraphKind: 'expanding_ring', warnMs: 1420, damagePctMin: 0.27, damagePctMax: 0.38, accentHex: '#C084FC' },
      { id: 'psycho-breaker-cleave', name: 'close-combat', displayName: 'PSYCHO BREAKER', type: 'fighting', power: 125, damageClass: 'physical', telegraphKind: 'cone_cleave', warnMs: 1180, damagePctMin: 0.33, damagePctMax: 0.45, accentHex: '#F0ABFC' },
    ],
  },
  {
    id: 'mewtwo-mega-y',
    dexId: 10044,
    speciesId: 150,
    name: 'mewtwo-mega-y',
    displayName: 'Mega Mewtwo Y',
    title: 'Transcendent Mind',
    subtitle: 'Astral Psystrike Oracle • Tier 5 Mega Sovereign',
    baseTier: 5,
    types: ['psychic'],
    weightKg: 33.0,
    heightM: 1.5,
    baseStatTotal: 780,
    visualTheme: {
      defaultArenaTheme: 'seaside',
      skyPortalHex: '#C084FC',
      auraHex: '#E879F9',
      secondaryHex: '#22D3EE',
      telegraphAccentHex: '#C084FC',
      craterTintHex: '#581C87',
      shieldHex: '#E9D5FF',
    },
    rewardMoves: [
      { name: 'psystrike', display_name: 'Psystrike', type_name: 'psychic', power: 100, damage_class: 'special' },
      { name: 'shadow-ball', display_name: 'Shadow Ball', type_name: 'ghost', power: 80, damage_class: 'special' },
      { name: 'aura-sphere', display_name: 'Aura Sphere', type_name: 'fighting', power: 80, damage_class: 'special' },
      { name: 'ice-beam', display_name: 'Ice Beam', type_name: 'ice', power: 90, damage_class: 'special' },
    ],
    bossAttacks: [
      { id: 'psystrike-y', name: 'psystrike', displayName: 'ASTRAL PSYSTRIKE', type: 'psychic', power: 140, damageClass: 'special', telegraphKind: 'line_beam', warnMs: 1120, damagePctMin: 0.38, damagePctMax: 0.54, accentHex: '#C084FC' },
      { id: 'mind-shatter-rings', name: 'psychic', displayName: 'MIND SHATTER', type: 'psychic', power: 115, damageClass: 'special', telegraphKind: 'targeted_rings', warnMs: 1380, damagePctMin: 0.26, damagePctMax: 0.36, accentHex: '#22D3EE' },
      { id: 'telekinetic-nova', name: 'shadow-ball', displayName: 'TELEKINETIC NOVA', type: 'ghost', power: 115, damageClass: 'special', telegraphKind: 'expanding_ring', warnMs: 1420, damagePctMin: 0.27, damagePctMax: 0.38, accentHex: '#E879F9' },
      { id: 'psychic-arc-cleave', name: 'psyshock', displayName: 'ASTRAL ARC CLEAVE', type: 'psychic', power: 120, damageClass: 'special', telegraphKind: 'cone_cleave', warnMs: 1180, damagePctMin: 0.32, damagePctMax: 0.44, accentHex: '#A855F7' },
    ],
  },

  // ======================== TIER 6 · CALAMITY RAID ========================
  {
    id: 'necrozma-ultra',
    dexId: 10157,
    speciesId: 800,
    name: 'necrozma-ultra',
    displayName: 'Ultra Necrozma',
    title: 'Blinding One',
    subtitle: 'Light That Burns The Sky • Tier 6 Calamity Raid',
    baseTier: 6,
    types: ['psychic', 'dragon'],
    weightKg: 230.0,
    heightM: 7.5,
    baseStatTotal: 754,
    visualTheme: {
      defaultArenaTheme: 'ruins',
      skyPortalHex: '#FDE047',
      auraHex: '#FACC15',
      secondaryHex: '#22D3EE',
      telegraphAccentHex: '#FDE047',
      craterTintHex: '#A16207',
      shieldHex: '#FEF08A',
      hasEnergyHalo: true,
    },
    rewardMoves: [
      { name: 'photon-geyser', display_name: 'Photon Geyser', type_name: 'psychic', power: 100, damage_class: 'special' },
      { name: 'dragon-pulse', display_name: 'Dragon Pulse', type_name: 'dragon', power: 85, damage_class: 'special' },
      { name: 'prismatic-laser', display_name: 'Prismatic Laser', type_name: 'psychic', power: 160, damage_class: 'special' },
      { name: 'earth-power', display_name: 'Earth Power', type_name: 'ground', power: 90, damage_class: 'special' },
    ],
    bossAttacks: [
      { id: 'prismatic-laser', name: 'prismatic-laser', displayName: 'PRISMATIC LASER', type: 'psychic', power: 150, damageClass: 'special', telegraphKind: 'line_beam', warnMs: 1100, damagePctMin: 0.42, damagePctMax: 0.56, accentHex: '#FDE047' },
      { id: 'light-that-burns-rings', name: 'photon-geyser', displayName: 'SOLAR PHOTON RAIN', type: 'psychic', power: 120, damageClass: 'special', telegraphKind: 'targeted_rings', warnMs: 1350, damagePctMin: 0.27, damagePctMax: 0.38, accentHex: '#38BDF8' },
      { id: 'ultra-burst-nova', name: 'dragon-pulse', displayName: 'ULTRA BURST NOVA', type: 'dragon', power: 125, damageClass: 'special', telegraphKind: 'expanding_ring', warnMs: 1400, damagePctMin: 0.28, damagePctMax: 0.4, accentHex: '#FACC15' },
      { id: 'radiant-wing-cleave', name: 'outrage', displayName: 'BLINDING CLEAVE', type: 'dragon', power: 130, damageClass: 'special', telegraphKind: 'cone_cleave', warnMs: 1150, damagePctMin: 0.34, damagePctMax: 0.46, accentHex: '#FEF08A' },
    ],
  },
  {
    id: 'eternatus',
    dexId: 890,
    speciesId: 890,
    name: 'eternatus',
    displayName: 'Eternatus',
    title: 'Darkest Day Calamity',
    subtitle: 'Eternabeam Dragon • Tier 6 Calamity Raid',
    baseTier: 6,
    types: ['poison', 'dragon'],
    weightKg: 950.0,
    heightM: 20.0,
    baseStatTotal: 690,
    visualTheme: {
      defaultArenaTheme: 'volcano',
      skyPortalHex: '#E11D48',
      auraHex: '#F43F5E',
      secondaryHex: '#9333EA',
      telegraphAccentHex: '#E11D48',
      craterTintHex: '#881337',
      shieldHex: '#FB7185',
      hasEnergyHalo: true,
    },
    rewardMoves: [
      { name: 'dynamax-cannon', display_name: 'Dynamax Cannon', type_name: 'dragon', power: 100, damage_class: 'special' },
      { name: 'eternabeam', display_name: 'Eternabeam', type_name: 'dragon', power: 160, damage_class: 'special' },
      { name: 'sludge-bomb', display_name: 'Sludge Bomb', type_name: 'poison', power: 90, damage_class: 'special' },
      { name: 'flamethrower', display_name: 'Flamethrower', type_name: 'fire', power: 90, damage_class: 'special' },
    ],
    bossAttacks: [
      { id: 'eternabeam', name: 'eternabeam', displayName: 'ETERNABEAM', type: 'dragon', power: 155, damageClass: 'special', telegraphKind: 'line_beam', warnMs: 1100, damagePctMin: 0.42, damagePctMax: 0.56, accentHex: '#F43F5E' },
      { id: 'dynamax-cannon-rings', name: 'dynamax-cannon', displayName: 'DYNAMAX CANNON', type: 'dragon', power: 120, damageClass: 'special', telegraphKind: 'targeted_rings', warnMs: 1350, damagePctMin: 0.27, damagePctMax: 0.38, accentHex: '#A855F7' },
      { id: 'darkest-day-pulse', name: 'sludge-wave', displayName: 'DARKEST DAY SURGE', type: 'poison', power: 125, damageClass: 'special', telegraphKind: 'expanding_ring', warnMs: 1400, damagePctMin: 0.28, damagePctMax: 0.4, accentHex: '#E11D48' },
      { id: 'calamity-arc-cleave', name: 'cross-poison', displayName: 'CALAMITY CLEAVE', type: 'poison', power: 130, damageClass: 'special', telegraphKind: 'cone_cleave', warnMs: 1150, damagePctMin: 0.34, damagePctMax: 0.46, accentHex: '#FB7185' },
    ],
  },
];

// =============================================================================
// EXPANDED 84 HIGH-POWER RAID BOSSES (16 ORIGINAL + 84 = EXACTLY 100 BOSSES)
// 20 Bosses per Tier across Tiers 2, 3, 4, 5, and 6
// =============================================================================
interface CompactBossSpec {
  id: string;
  dexId: number;
  speciesId: number;
  displayName: string;
  title: string;
  baseTier: RaidTierNumber;
  types: [string] | [string, string];
  weightKg: number;
  heightM: number;
  bst: number;
  sigMove: [string, string, string, number, 'physical' | 'special']; // [slug, displayName, type, power, class]
  moves: Array<[string, string, string, number, 'physical' | 'special']>;
  arena?: RaidArenaThemeId;
  halo?: boolean;
}

const TYPE_VISUAL_DEFAULTS: Readonly<Record<string, Omit<BossVisualTheme, 'hasEnergyHalo'>>> = Object.freeze({
  fire:     { defaultArenaTheme: 'volcano', skyPortalHex: '#F97316', auraHex: '#FB923C', secondaryHex: '#FACC15', telegraphAccentHex: '#FB923C', craterTintHex: '#9A3412', shieldHex: '#FDBA74' },
  water:    { defaultArenaTheme: 'seaside', skyPortalHex: '#0EA5E9', auraHex: '#38BDF8', secondaryHex: '#67E8F9', telegraphAccentHex: '#38BDF8', craterTintHex: '#075985', shieldHex: '#7DD3FC' },
  grass:    { defaultArenaTheme: 'forest',  skyPortalHex: '#10B981', auraHex: '#34D399', secondaryHex: '#A3E635', telegraphAccentHex: '#34D399', craterTintHex: '#065F46', shieldHex: '#6EE7B7' },
  electric: { defaultArenaTheme: 'grass',   skyPortalHex: '#FACC15', auraHex: '#FDE047', secondaryHex: '#38BDF8', telegraphAccentHex: '#FACC15', craterTintHex: '#854D0E', shieldHex: '#FEF08A' },
  ice:      { defaultArenaTheme: 'ice',     skyPortalHex: '#38BDF8', auraHex: '#67E8F9', secondaryHex: '#E0F2FE', telegraphAccentHex: '#67E8F9', craterTintHex: '#155E75', shieldHex: '#A5F3FC' },
  fighting: { defaultArenaTheme: 'ruins',   skyPortalHex: '#F43F5E', auraHex: '#FB7185', secondaryHex: '#F59E0B', telegraphAccentHex: '#F43F5E', craterTintHex: '#9F1239', shieldHex: '#FDA4AF' },
  poison:   { defaultArenaTheme: 'forest',  skyPortalHex: '#A855F7', auraHex: '#C084FC', secondaryHex: '#22C55E', telegraphAccentHex: '#C084FC', craterTintHex: '#581C87', shieldHex: '#D8B4FE' },
  ground:   { defaultArenaTheme: 'volcano', skyPortalHex: '#D97706', auraHex: '#F59E0B', secondaryHex: '#FB923C', telegraphAccentHex: '#F59E0B', craterTintHex: '#78350F', shieldHex: '#FCD34D' },
  flying:   { defaultArenaTheme: 'seaside', skyPortalHex: '#38BDF8', auraHex: '#7DD3FC', secondaryHex: '#34D399', telegraphAccentHex: '#38BDF8', craterTintHex: '#0369A1', shieldHex: '#BAE6FD' },
  psychic:  { defaultArenaTheme: 'ruins',   skyPortalHex: '#E879F9', auraHex: '#D946EF', secondaryHex: '#38BDF8', telegraphAccentHex: '#E879F9', craterTintHex: '#701A75', shieldHex: '#F0ABFC' },
  bug:      { defaultArenaTheme: 'forest',  skyPortalHex: '#84CC16', auraHex: '#A3E635', secondaryHex: '#EF4444', telegraphAccentHex: '#84CC16', craterTintHex: '#3F6212', shieldHex: '#BEF264' },
  rock:     { defaultArenaTheme: 'ruins',   skyPortalHex: '#D97706', auraHex: '#F59E0B', secondaryHex: '#A8A29E', telegraphAccentHex: '#F59E0B', craterTintHex: '#78350F', shieldHex: '#FDE68A' },
  ghost:    { defaultArenaTheme: 'forest',  skyPortalHex: '#7C3AED', auraHex: '#A855F7', secondaryHex: '#38BDF8', telegraphAccentHex: '#A855F7', craterTintHex: '#4C1D95', shieldHex: '#C4B5FD' },
  dragon:   { defaultArenaTheme: 'ruins',   skyPortalHex: '#6366F1', auraHex: '#818CF8', secondaryHex: '#F43F5E', telegraphAccentHex: '#818CF8', craterTintHex: '#3730A3', shieldHex: '#A5B4FC' },
  dark:     { defaultArenaTheme: 'volcano', skyPortalHex: '#9333EA', auraHex: '#A855F7', secondaryHex: '#F43F5E', telegraphAccentHex: '#F43F5E', craterTintHex: '#3B0764', shieldHex: '#C084FC' },
  steel:    { defaultArenaTheme: 'ice',     skyPortalHex: '#94A3B8', auraHex: '#CBD5E1', secondaryHex: '#38BDF8', telegraphAccentHex: '#38BDF8', craterTintHex: '#334155', shieldHex: '#E2E8F0' },
  fairy:    { defaultArenaTheme: 'grass',   skyPortalHex: '#F472B6', auraHex: '#F472B6', secondaryHex: '#67E8F9', telegraphAccentHex: '#F472B6', craterTintHex: '#9D174D', shieldHex: '#FBCFE8' },
  normal:   { defaultArenaTheme: 'ruins',   skyPortalHex: '#FDE047', auraHex: '#F8FAFC', secondaryHex: '#38BDF8', telegraphAccentHex: '#FACC15', craterTintHex: '#475569', shieldHex: '#E2E8F0' },
});

function expandCompactBoss(spec: CompactBossSpec): RawBossSeed {
  const t1 = spec.types[0];
  const t2 = spec.types[1] || t1;
  const baseVis = TYPE_VISUAL_DEFAULTS[t1] || TYPE_VISUAL_DEFAULTS.dragon;
  const secVis = TYPE_VISUAL_DEFAULTS[t2] || baseVis;
  const tierNum = spec.baseTier;
  // Escalating telegraph aggression & damage by tier (Tier 2 -> Tier 6)
  const warnDelta = (tierNum - 2) * 75;
  const dmgBoost = (tierNum - 2) * 0.025;

  const [sigSlug, sigLabel, sigType, sigPow, sigClass] = spec.sigMove;
  const allMoves = [spec.sigMove, ...spec.moves].slice(0, 4);
  const m1 = allMoves[1] || spec.sigMove;
  const m2 = allMoves[2] || m1;
  const m3 = allMoves[3] || m2;

  return {
    id: spec.id,
    dexId: spec.dexId,
    speciesId: spec.speciesId,
    name: spec.id,
    displayName: spec.displayName,
    title: spec.title,
    subtitle: `${sigLabel} • ${RAID_TIER_META[tierNum].label}`,
    baseTier: tierNum,
    types: spec.types,
    weightKg: spec.weightKg,
    heightM: spec.heightM,
    baseStatTotal: spec.bst,
    visualTheme: {
      ...baseVis,
      defaultArenaTheme: spec.arena || baseVis.defaultArenaTheme,
      secondaryHex: secVis.auraHex,
      hasEnergyHalo: Boolean(spec.halo || tierNum >= 5),
    },
    rewardMoves: allMoves.map(([name, display_name, type_name, power, damage_class]) => ({
      name,
      display_name,
      type_name,
      power,
      damage_class,
    })),
    bossAttacks: [
      {
        id: `${spec.id}-sig`,
        name: sigSlug,
        displayName: sigLabel.toUpperCase(),
        type: sigType,
        power: Math.min(165, sigPow + 15),
        damageClass: sigClass,
        telegraphKind: 'line_beam',
        warnMs: Math.max(1060, 1420 - warnDelta),
        damagePctMin: Number((0.32 + dmgBoost).toFixed(2)),
        damagePctMax: Number((0.46 + dmgBoost).toFixed(2)),
        accentHex: baseVis.telegraphAccentHex,
      },
      {
        id: `${spec.id}-rings`,
        name: m1[0],
        displayName: `${m1[1].toUpperCase()} BARRAGE`,
        type: m1[2],
        power: m1[3],
        damageClass: m1[4],
        telegraphKind: 'targeted_rings',
        warnMs: Math.max(1320, 1680 - warnDelta),
        damagePctMin: Number((0.2 + dmgBoost * 0.7).toFixed(2)),
        damagePctMax: Number((0.3 + dmgBoost * 0.7).toFixed(2)),
        accentHex: secVis.auraHex,
      },
      {
        id: `${spec.id}-nova`,
        name: m2[0],
        displayName: `${m2[1].toUpperCase()} NOVA`,
        type: m2[2],
        power: m2[3],
        damageClass: m2[4],
        telegraphKind: 'expanding_ring',
        warnMs: Math.max(1360, 1740 - warnDelta),
        damagePctMin: Number((0.22 + dmgBoost * 0.7).toFixed(2)),
        damagePctMax: Number((0.32 + dmgBoost * 0.7).toFixed(2)),
        accentHex: baseVis.auraHex,
      },
      {
        id: `${spec.id}-cleave`,
        name: m3[0],
        displayName: `${m3[1].toUpperCase()} CLEAVE`,
        type: m3[2],
        power: m3[3],
        damageClass: m3[4],
        telegraphKind: 'cone_cleave',
        warnMs: Math.max(1120, 1460 - warnDelta),
        damagePctMin: Number((0.26 + dmgBoost * 0.8).toFixed(2)),
        damagePctMax: Number((0.38 + dmgBoost * 0.8).toFixed(2)),
        accentHex: baseVis.skyPortalHex,
      },
    ],
  };
}

const COMPACT_EXTRA_BOSSES: CompactBossSpec[] = [
  // ======================== TIER 2 EXTRAS (17 -> 20 TOTAL) ========================
  { id: 'charizard', dexId: 6, speciesId: 6, displayName: 'Charizard', title: 'Apex Flame Sovereign', baseTier: 2, types: ['fire', 'flying'], weightKg: 90.5, heightM: 1.7, bst: 534, sigMove: ['blast-burn', 'Blast Burn', 'fire', 120, 'special'], moves: [['air-slash', 'Air Slash', 'flying', 75, 'special'], ['dragon-claw', 'Dragon Claw', 'dragon', 80, 'physical'], ['flamethrower', 'Flamethrower', 'fire', 90, 'special']] },
  { id: 'greninja', dexId: 658, speciesId: 658, displayName: 'Greninja', title: 'Shadow Tide Shinobi', baseTier: 2, types: ['water', 'dark'], weightKg: 40.0, heightM: 1.5, bst: 530, sigMove: ['water-shuriken', 'Water Shuriken', 'water', 95, 'special'], moves: [['night-slash', 'Night Slash', 'dark', 70, 'physical'], ['hydro-pump', 'Hydro Pump', 'water', 110, 'special'], ['ice-beam', 'Ice Beam', 'ice', 90, 'special']] },
  { id: 'sceptile', dexId: 254, speciesId: 254, displayName: 'Sceptile', title: 'Verdant Blade Sprinter', baseTier: 2, types: ['grass'], weightKg: 52.2, heightM: 1.7, bst: 530, sigMove: ['leaf-storm', 'Leaf Storm', 'grass', 120, 'special'], moves: [['leaf-blade', 'Leaf Blade', 'grass', 90, 'physical'], ['dragon-pulse', 'Dragon Pulse', 'dragon', 85, 'special'], ['energy-ball', 'Energy Ball', 'grass', 90, 'special']] },
  { id: 'gengar', dexId: 94, speciesId: 94, displayName: 'Gengar', title: 'Phantom Eclipse Specter', baseTier: 2, types: ['ghost', 'poison'], weightKg: 40.5, heightM: 1.5, bst: 500, sigMove: ['shadow-ball', 'Shadow Ball', 'ghost', 95, 'special'], moves: [['sludge-bomb', 'Sludge Bomb', 'poison', 90, 'special'], ['dark-pulse', 'Dark Pulse', 'dark', 80, 'special'], ['hex', 'Hex', 'ghost', 85, 'special']] },
  { id: 'dragonite', dexId: 149, speciesId: 149, displayName: 'Dragonite', title: 'Tempest Sky Titan', baseTier: 2, types: ['dragon', 'flying'], weightKg: 210.0, heightM: 2.2, bst: 600, sigMove: ['outrage', 'Outrage', 'dragon', 120, 'physical'], moves: [['hurricane', 'Hurricane', 'flying', 110, 'special'], ['extreme-speed', 'Extreme Speed', 'normal', 80, 'physical'], ['dragon-claw', 'Dragon Claw', 'dragon', 80, 'physical']] },
  { id: 'scizor', dexId: 212, speciesId: 212, displayName: 'Scizor', title: 'Crimson Steel Reaper', baseTier: 2, types: ['bug', 'steel'], weightKg: 118.0, heightM: 1.8, bst: 500, sigMove: ['bullet-punch', 'Bullet Punch', 'steel', 90, 'physical'], moves: [['x-scissor', 'X-Scissor', 'bug', 80, 'physical'], ['iron-head', 'Iron Head', 'steel', 85, 'physical'], ['close-combat', 'Close Combat', 'fighting', 115, 'physical']] },
  { id: 'suicune', dexId: 245, speciesId: 245, displayName: 'Suicune', title: 'Aurora North Wind', baseTier: 2, types: ['water'], weightKg: 187.0, heightM: 2.0, bst: 580, sigMove: ['hydro-pump', 'Hydro Pump', 'water', 110, 'special'], moves: [['aurora-beam', 'Aurora Beam', 'ice', 75, 'special'], ['scald', 'Scald', 'water', 80, 'special'], ['blizzard', 'Blizzard', 'ice', 110, 'special']] },
  { id: 'uxie', dexId: 480, speciesId: 480, displayName: 'Uxie', title: 'Lake Being of Knowledge', baseTier: 2, types: ['psychic'], weightKg: 0.3, heightM: 0.3, bst: 580, sigMove: ['extrasensory', 'Extrasensory', 'psychic', 95, 'special'], moves: [['psychic', 'Psychic', 'psychic', 90, 'special'], ['dazzling-gleam', 'Dazzling Gleam', 'fairy', 80, 'special'], ['future-sight', 'Future Sight', 'psychic', 120, 'special']] },
  { id: 'mesprit', dexId: 481, speciesId: 481, displayName: 'Mesprit', title: 'Lake Being of Emotion', baseTier: 2, types: ['psychic'], weightKg: 0.3, heightM: 0.3, bst: 580, sigMove: ['psyshock', 'Psyshock', 'psychic', 95, 'special'], moves: [['psychic', 'Psychic', 'psychic', 90, 'special'], ['ice-beam', 'Ice Beam', 'ice', 90, 'special'], ['thunderbolt', 'Thunderbolt', 'electric', 90, 'special']] },
  { id: 'azelf', dexId: 482, speciesId: 482, displayName: 'Azelf', title: 'Lake Being of Willpower', baseTier: 2, types: ['psychic'], weightKg: 0.3, heightM: 0.3, bst: 580, sigMove: ['future-sight', 'Future Sight', 'psychic', 120, 'special'], moves: [['psychic', 'Psychic', 'psychic', 90, 'special'], ['flamethrower', 'Flamethrower', 'fire', 90, 'special'], ['energy-ball', 'Energy Ball', 'grass', 90, 'special']] },
  { id: 'raikou', dexId: 243, speciesId: 243, displayName: 'Raikou', title: 'Thundercloud Sovereign', baseTier: 2, types: ['electric'], weightKg: 178.0, heightM: 1.9, bst: 580, sigMove: ['thunder', 'Thunder', 'electric', 110, 'special'], moves: [['thunderbolt', 'Thunderbolt', 'electric', 90, 'special'], ['aura-sphere', 'Aura Sphere', 'fighting', 80, 'special'], ['shadow-ball', 'Shadow Ball', 'ghost', 80, 'special']] },
  { id: 'entei', dexId: 244, speciesId: 244, displayName: 'Entei', title: 'Volcanic Roar Guardian', baseTier: 2, types: ['fire'], weightKg: 198.0, heightM: 2.1, bst: 580, sigMove: ['sacred-fire', 'Sacred Fire', 'fire', 105, 'physical'], moves: [['flare-blitz', 'Flare Blitz', 'fire', 120, 'physical'], ['stone-edge', 'Stone Edge', 'rock', 100, 'physical'], ['iron-head', 'Iron Head', 'steel', 80, 'physical']] },
  { id: 'articuno', dexId: 144, speciesId: 144, displayName: 'Articuno', title: 'Glacial Wing Legend', baseTier: 2, types: ['ice', 'flying'], weightKg: 55.4, heightM: 1.7, bst: 580, sigMove: ['blizzard', 'Blizzard', 'ice', 110, 'special'], moves: [['ice-beam', 'Ice Beam', 'ice', 90, 'special'], ['hurricane', 'Hurricane', 'flying', 110, 'special'], ['freeze-dry', 'Freeze-Dry', 'ice', 80, 'special']] },
  { id: 'zapdos', dexId: 145, speciesId: 145, displayName: 'Zapdos', title: 'Stormspire Thunderbird', baseTier: 2, types: ['electric', 'flying'], weightKg: 52.6, heightM: 1.6, bst: 580, sigMove: ['thunder', 'Thunder', 'electric', 110, 'special'], moves: [['thunderbolt', 'Thunderbolt', 'electric', 90, 'special'], ['hurricane', 'Hurricane', 'flying', 110, 'special'], ['heat-wave', 'Heat Wave', 'fire', 95, 'special']] },
  { id: 'moltres', dexId: 146, speciesId: 146, displayName: 'Moltres', title: 'Solar Ember Phoenix', baseTier: 2, types: ['fire', 'flying'], weightKg: 60.0, heightM: 2.0, bst: 580, sigMove: ['fire-blast', 'Fire Blast', 'fire', 115, 'special'], moves: [['sky-attack', 'Sky Attack', 'flying', 120, 'physical'], ['heat-wave', 'Heat Wave', 'fire', 95, 'special'], ['air-slash', 'Air Slash', 'flying', 75, 'special']] },
  { id: 'lucario', dexId: 448, speciesId: 448, displayName: 'Lucario', title: 'Aura Storm Master', baseTier: 2, types: ['fighting', 'steel'], weightKg: 54.0, heightM: 1.2, bst: 525, sigMove: ['aura-sphere', 'Aura Sphere', 'fighting', 95, 'special'], moves: [['close-combat', 'Close Combat', 'fighting', 120, 'physical'], ['flash-cannon', 'Flash Cannon', 'steel', 85, 'special'], ['meteor-mash', 'Meteor Mash', 'steel', 90, 'physical']] },
  { id: 'garchomp', dexId: 445, speciesId: 445, displayName: 'Garchomp', title: 'Mach Sand Landshark', baseTier: 2, types: ['dragon', 'ground'], weightKg: 95.0, heightM: 1.9, bst: 600, sigMove: ['earthquake', 'Earthquake', 'ground', 105, 'physical'], moves: [['dragon-claw', 'Dragon Claw', 'dragon', 85, 'physical'], ['outrage', 'Outrage', 'dragon', 120, 'physical'], ['stone-edge', 'Stone Edge', 'rock', 100, 'physical']] },

  // ======================== TIER 3 EXTRAS (16 -> 20 TOTAL) ========================
  { id: 'zacian', dexId: 888, speciesId: 888, displayName: 'Zacian', title: 'Hero of Many Battles', baseTier: 3, types: ['fairy'], weightKg: 110.0, heightM: 2.8, bst: 660, sigMove: ['play-rough', 'Play Rough', 'fairy', 105, 'physical'], moves: [['sacred-sword', 'Sacred Sword', 'fighting', 90, 'physical'], ['iron-head', 'Iron Head', 'steel', 85, 'physical'], ['crunch', 'Crunch', 'dark', 80, 'physical']] },
  { id: 'thundurus', dexId: 642, speciesId: 642, displayName: 'Thundurus', title: 'Boltstrike Storm Djinn', baseTier: 3, types: ['electric', 'flying'], weightKg: 61.0, heightM: 1.5, bst: 580, sigMove: ['wildbolt-storm', 'Wildbolt Storm', 'electric', 110, 'special'], moves: [['thunderbolt', 'Thunderbolt', 'electric', 90, 'special'], ['focus-blast', 'Focus Blast', 'fighting', 120, 'special'], ['dark-pulse', 'Dark Pulse', 'dark', 80, 'special']] },
  { id: 'thundurus-therian', dexId: 10020, speciesId: 642, displayName: 'Thundurus (Therian)', title: 'Tempest Volt Sovereign', baseTier: 3, types: ['electric', 'flying'], weightKg: 61.0, heightM: 3.0, bst: 580, sigMove: ['thunder', 'Thunder', 'electric', 120, 'special'], moves: [['wildbolt-storm', 'Wildbolt Storm', 'electric', 105, 'special'], ['sludge-wave', 'Sludge Wave', 'poison', 95, 'special'], ['psychic', 'Psychic', 'psychic', 90, 'special']] },
  { id: 'tornadus-therian', dexId: 10019, speciesId: 641, displayName: 'Tornadus (Therian)', title: 'Cyclone Sky Sovereign', baseTier: 3, types: ['flying'], weightKg: 63.0, heightM: 1.4, bst: 580, sigMove: ['bleakwind-storm', 'Bleakwind Storm', 'flying', 110, 'special'], moves: [['hurricane', 'Hurricane', 'flying', 110, 'special'], ['heat-wave', 'Heat Wave', 'fire', 95, 'special'], ['focus-blast', 'Focus Blast', 'fighting', 120, 'special']] },
  { id: 'landorus-therian', dexId: 10021, speciesId: 645, displayName: 'Landorus (Therian)', title: 'Tectonic Harvest Titan', baseTier: 3, types: ['ground', 'flying'], weightKg: 68.0, heightM: 1.3, bst: 600, sigMove: ['sandsear-storm', 'Sandsear Storm', 'ground', 110, 'special'], moves: [['earthquake', 'Earthquake', 'ground', 100, 'physical'], ['stone-edge', 'Stone Edge', 'rock', 100, 'physical'], ['fly', 'Sky Dive', 'flying', 90, 'physical']] },
  { id: 'hoopa', dexId: 720, speciesId: 720, displayName: 'Hoopa', title: 'Hyperspace Ring Mischief', baseTier: 3, types: ['psychic', 'ghost'], weightKg: 9.0, heightM: 0.5, bst: 600, sigMove: ['hyperspace-hole', 'Hyperspace Hole', 'psychic', 105, 'special'], moves: [['shadow-ball', 'Shadow Ball', 'ghost', 90, 'special'], ['psychic', 'Psychic', 'psychic', 90, 'special'], ['focus-blast', 'Focus Blast', 'fighting', 120, 'special']] },
  { id: 'deoxys', dexId: 386, speciesId: 386, displayName: 'Deoxys', title: 'Meteorite DNA Mythic', baseTier: 3, types: ['psychic'], weightKg: 60.8, heightM: 1.7, bst: 600, sigMove: ['psycho-boost', 'Psycho Boost', 'psychic', 140, 'special'], moves: [['zen-headbutt', 'Zen Headbutt', 'psychic', 85, 'physical'], ['ice-beam', 'Ice Beam', 'ice', 90, 'special'], ['thunderbolt', 'Thunderbolt', 'electric', 90, 'special']] },
  { id: 'darkrai', dexId: 491, speciesId: 491, displayName: 'Darkrai', title: 'New Moon Nightmare', baseTier: 3, types: ['dark'], weightKg: 50.5, heightM: 1.5, bst: 600, sigMove: ['dark-pulse', 'Dark Pulse', 'dark', 105, 'special'], moves: [['shadow-ball', 'Shadow Ball', 'ghost', 85, 'special'], ['ice-beam', 'Ice Beam', 'ice', 90, 'special'], ['sludge-bomb', 'Sludge Bomb', 'poison', 90, 'special']] },
  { id: 'latios', dexId: 381, speciesId: 381, displayName: 'Latios', title: 'Eon Jet Dragon', baseTier: 3, types: ['dragon', 'psychic'], weightKg: 60.0, heightM: 2.0, bst: 600, sigMove: ['luster-purge', 'Luster Purge', 'psychic', 105, 'special'], moves: [['draco-meteor', 'Draco Meteor', 'dragon', 130, 'special'], ['dragon-pulse', 'Dragon Pulse', 'dragon', 85, 'special'], ['aura-sphere', 'Aura Sphere', 'fighting', 80, 'special']] },
  { id: 'latias', dexId: 380, speciesId: 380, displayName: 'Latias', title: 'Eon Prism Guardian', baseTier: 3, types: ['dragon', 'psychic'], weightKg: 40.0, heightM: 1.4, bst: 600, sigMove: ['mist-ball', 'Mist Ball', 'psychic', 105, 'special'], moves: [['dragon-pulse', 'Dragon Pulse', 'dragon', 85, 'special'], ['ice-beam', 'Ice Beam', 'ice', 90, 'special'], ['psychic', 'Psychic', 'psychic', 90, 'special']] },
  { id: 'heatran', dexId: 485, speciesId: 485, displayName: 'Heatran', title: 'Stark Mountain Magma Core', baseTier: 3, types: ['fire', 'steel'], weightKg: 430.0, heightM: 1.7, bst: 600, sigMove: ['magma-storm', 'Magma Storm', 'fire', 115, 'special'], moves: [['flash-cannon', 'Flash Cannon', 'steel', 85, 'special'], ['earth-power', 'Earth Power', 'ground', 90, 'special'], ['lava-plume', 'Lava Plume', 'fire', 85, 'special']] },
  { id: 'cresselia', dexId: 488, speciesId: 488, displayName: 'Cresselia', title: 'Lunar Crescent Avatar', baseTier: 3, types: ['psychic'], weightKg: 85.6, heightM: 1.5, bst: 580, sigMove: ['moonblast', 'Moonblast', 'fairy', 100, 'special'], moves: [['psychic', 'Psychic', 'psychic', 90, 'special'], ['ice-beam', 'Ice Beam', 'ice', 90, 'special'], ['psyshock', 'Psyshock', 'psychic', 85, 'special']] },
  { id: 'cobalion', dexId: 638, speciesId: 638, displayName: 'Cobalion', title: 'Iron Will Sword of Justice', baseTier: 3, types: ['steel', 'fighting'], weightKg: 250.0, heightM: 2.1, bst: 580, sigMove: ['sacred-sword', 'Sacred Sword', 'fighting', 100, 'physical'], moves: [['iron-head', 'Iron Head', 'steel', 85, 'physical'], ['flash-cannon', 'Flash Cannon', 'steel', 85, 'special'], ['close-combat', 'Close Combat', 'fighting', 120, 'physical']] },
  { id: 'terrakion', dexId: 639, speciesId: 639, displayName: 'Terrakion', title: 'Cavern Sword of Justice', baseTier: 3, types: ['rock', 'fighting'], weightKg: 260.0, heightM: 1.9, bst: 580, sigMove: ['stone-edge', 'Stone Edge', 'rock', 110, 'physical'], moves: [['sacred-sword', 'Sacred Sword', 'fighting', 95, 'physical'], ['close-combat', 'Close Combat', 'fighting', 120, 'physical'], ['earthquake', 'Earthquake', 'ground', 100, 'physical']] },
  { id: 'virizion', dexId: 640, speciesId: 640, displayName: 'Virizion', title: 'Grassland Sword of Justice', baseTier: 3, types: ['grass', 'fighting'], weightKg: 200.0, heightM: 2.0, bst: 580, sigMove: ['leaf-blade', 'Leaf Blade', 'grass', 100, 'physical'], moves: [['sacred-sword', 'Sacred Sword', 'fighting', 95, 'physical'], ['close-combat', 'Close Combat', 'fighting', 120, 'physical'], ['energy-ball', 'Energy Ball', 'grass', 90, 'special']] },
  { id: 'nihilego', dexId: 793, speciesId: 793, displayName: 'Nihilego', title: 'UB-01 Symbiont Parasite', baseTier: 3, types: ['rock', 'poison'], weightKg: 55.5, heightM: 1.2, bst: 570, sigMove: ['power-gem', 'Power Gem', 'rock', 100, 'special'], moves: [['sludge-wave', 'Sludge Wave', 'poison', 95, 'special'], ['meteor-beam', 'Meteor Beam', 'rock', 120, 'special'], ['dazzling-gleam', 'Dazzling Gleam', 'fairy', 80, 'special']] },

  // ======================== TIER 4 EXTRAS (16 -> 20 TOTAL) ========================
  { id: 'mewtwo', dexId: 150, speciesId: 150, displayName: 'Mewtwo', title: 'Genetic Apex Psychic', baseTier: 4, types: ['psychic'], weightKg: 122.0, heightM: 2.0, bst: 680, sigMove: ['psystrike', 'Psystrike', 'psychic', 120, 'special'], moves: [['shadow-ball', 'Shadow Ball', 'ghost', 85, 'special'], ['aura-sphere', 'Aura Sphere', 'fighting', 85, 'special'], ['ice-beam', 'Ice Beam', 'ice', 90, 'special']] },
  { id: 'lugia', dexId: 249, speciesId: 249, displayName: 'Lugia', title: 'Diving Sea Sovereign', baseTier: 4, types: ['psychic', 'flying'], weightKg: 216.0, heightM: 5.2, bst: 680, sigMove: ['aeroblast', 'Aeroblast', 'flying', 115, 'special'], moves: [['psychic', 'Psychic', 'psychic', 90, 'special'], ['hydro-pump', 'Hydro Pump', 'water', 110, 'special'], ['ice-beam', 'Ice Beam', 'ice', 90, 'special']] },
  { id: 'ho-oh', dexId: 250, speciesId: 250, displayName: 'Ho-Oh', title: 'Rainbow Wing Sovereign', baseTier: 4, types: ['fire', 'flying'], weightKg: 199.0, heightM: 3.8, bst: 680, sigMove: ['sacred-fire', 'Sacred Fire', 'fire', 115, 'physical'], moves: [['brave-bird', 'Brave Bird', 'flying', 120, 'physical'], ['earthquake', 'Earthquake', 'ground', 100, 'physical'], ['thunderbolt', 'Thunderbolt', 'electric', 90, 'special']] },
  { id: 'rayquaza', dexId: 384, speciesId: 384, displayName: 'Rayquaza', title: 'Ozone Sky Emperor', baseTier: 4, types: ['dragon', 'flying'], weightKg: 206.5, heightM: 7.0, bst: 680, sigMove: ['dragon-ascent', 'Dragon Ascent', 'flying', 125, 'physical'], moves: [['outrage', 'Outrage', 'dragon', 120, 'physical'], ['draco-meteor', 'Draco Meteor', 'dragon', 130, 'special'], ['extreme-speed', 'Extreme Speed', 'normal', 80, 'physical']] },
  { id: 'dialga', dexId: 483, speciesId: 483, displayName: 'Dialga', title: 'Temporal Steel Deity', baseTier: 4, types: ['steel', 'dragon'], weightKg: 683.0, heightM: 5.4, bst: 680, sigMove: ['roar-of-time', 'Roar of Time', 'dragon', 145, 'special'], moves: [['flash-cannon', 'Flash Cannon', 'steel', 90, 'special'], ['earth-power', 'Earth Power', 'ground', 90, 'special'], ['thunder', 'Thunder', 'electric', 110, 'special']] },
  { id: 'palkia', dexId: 484, speciesId: 484, displayName: 'Palkia', title: 'Spatial Rift Deity', baseTier: 4, types: ['water', 'dragon'], weightKg: 336.0, heightM: 4.2, bst: 680, sigMove: ['spacial-rend', 'Spacial Rend', 'dragon', 120, 'special'], moves: [['hydro-pump', 'Hydro Pump', 'water', 110, 'special'], ['aura-sphere', 'Aura Sphere', 'fighting', 85, 'special'], ['fire-blast', 'Fire Blast', 'fire', 110, 'special']] },
  { id: 'reshiram', dexId: 643, speciesId: 643, displayName: 'Reshiram', title: 'Vast White Flame Truth', baseTier: 4, types: ['dragon', 'fire'], weightKg: 330.0, heightM: 3.2, bst: 680, sigMove: ['blue-flare', 'Blue Flare', 'fire', 130, 'special'], moves: [['fusion-flare', 'Fusion Flare', 'fire', 100, 'special'], ['draco-meteor', 'Draco Meteor', 'dragon', 130, 'special'], ['earth-power', 'Earth Power', 'ground', 90, 'special']] },
  { id: 'zekrom', dexId: 644, speciesId: 644, displayName: 'Zekrom', title: 'Deep Black Bolt Ideals', baseTier: 4, types: ['dragon', 'electric'], weightKg: 345.0, heightM: 2.9, bst: 680, sigMove: ['bolt-strike', 'Bolt Strike', 'electric', 130, 'physical'], moves: [['fusion-bolt', 'Fusion Bolt', 'electric', 100, 'physical'], ['outrage', 'Outrage', 'dragon', 120, 'physical'], ['crunch', 'Crunch', 'dark', 80, 'physical']] },
  { id: 'xerneas', dexId: 716, speciesId: 716, displayName: 'Xerneas', title: 'Life Aura Stag', baseTier: 4, types: ['fairy'], weightKg: 215.0, heightM: 3.0, bst: 680, sigMove: ['moonblast', 'Moonblast', 'fairy', 115, 'special'], moves: [['dazzling-gleam', 'Dazzling Gleam', 'fairy', 85, 'special'], ['focus-blast', 'Focus Blast', 'fighting', 120, 'special'], ['thunderbolt', 'Thunderbolt', 'electric', 90, 'special']] },
  { id: 'yveltal', dexId: 717, speciesId: 717, displayName: 'Yveltal', title: 'Destruction Wing Harbinger', baseTier: 4, types: ['dark', 'flying'], weightKg: 203.0, heightM: 5.8, bst: 680, sigMove: ['oblivion-wing', 'Oblivion Wing', 'flying', 110, 'special'], moves: [['dark-pulse', 'Dark Pulse', 'dark', 95, 'special'], ['hurricane', 'Hurricane', 'flying', 110, 'special'], ['heat-wave', 'Heat Wave', 'fire', 95, 'special']] },
  { id: 'buzzwole', dexId: 794, speciesId: 794, displayName: 'Buzzwole', title: 'UB-02 Absorption Titan', baseTier: 4, types: ['bug', 'fighting'], weightKg: 333.6, heightM: 2.4, bst: 570, sigMove: ['superpower', 'Superpower', 'fighting', 120, 'physical'], moves: [['leech-life', 'Leech Life', 'bug', 85, 'physical'], ['ice-punch', 'Ice Punch', 'ice', 75, 'physical'], ['earthquake', 'Earthquake', 'ground', 100, 'physical']] },
  { id: 'pheromosa', dexId: 795, speciesId: 795, displayName: 'Pheromosa', title: 'UB-02 Beauty Blitz', baseTier: 4, types: ['bug', 'fighting'], weightKg: 25.0, heightM: 1.8, bst: 570, sigMove: ['high-jump-kick', 'High Jump Kick', 'fighting', 130, 'physical'], moves: [['bug-buzz', 'Bug Buzz', 'bug', 90, 'special'], ['ice-beam', 'Ice Beam', 'ice', 90, 'special'], ['close-combat', 'Close Combat', 'fighting', 120, 'physical']] },
  { id: 'xurkitree', dexId: 796, speciesId: 796, displayName: 'Xurkitree', title: 'UB-03 Lighting Conduit', baseTier: 4, types: ['electric'], weightKg: 100.0, heightM: 3.8, bst: 570, sigMove: ['thunder', 'Thunder', 'electric', 125, 'special'], moves: [['discharge', 'Discharge', 'electric', 85, 'special'], ['energy-ball', 'Energy Ball', 'grass', 90, 'special'], ['dazzling-gleam', 'Dazzling Gleam', 'fairy', 80, 'special']] },
  { id: 'kartana', dexId: 798, speciesId: 798, displayName: 'Kartana', title: 'UB-04 Blade Origami', baseTier: 4, types: ['grass', 'steel'], weightKg: 0.1, heightM: 0.3, bst: 570, sigMove: ['leaf-blade', 'Leaf Blade', 'grass', 110, 'physical'], moves: [['smart-strike', 'Smart Strike', 'steel', 85, 'physical'], ['sacred-sword', 'Sacred Sword', 'fighting', 95, 'physical'], ['night-slash', 'Night Slash', 'dark', 75, 'physical']] },
  { id: 'roaring-moon', dexId: 1005, speciesId: 1005, displayName: 'Roaring Moon', title: 'Ancient Paradox Wyvern', baseTier: 4, types: ['dragon', 'dark'], weightKg: 380.0, heightM: 2.0, bst: 590, sigMove: ['outrage', 'Outrage', 'dragon', 125, 'physical'], moves: [['jaw-lock', 'Jaw Lock', 'dark', 90, 'physical'], ['crunch', 'Crunch', 'dark', 85, 'physical'], ['earthquake', 'Earthquake', 'ground', 100, 'physical']] },
  { id: 'iron-valiant', dexId: 1006, speciesId: 1006, displayName: 'Iron Valiant', title: 'Future Paradox Paladin', baseTier: 4, types: ['fairy', 'fighting'], weightKg: 35.0, heightM: 1.4, bst: 590, sigMove: ['moonblast', 'Moonblast', 'fairy', 110, 'special'], moves: [['close-combat', 'Close Combat', 'fighting', 120, 'physical'], ['spirit-break', 'Spirit Break', 'fairy', 85, 'physical'], ['psyshock', 'Psyshock', 'psychic', 85, 'special']] },

  // ======================== TIER 5 EXTRAS (17 -> 20 TOTAL) ========================
  { id: 'charizard-mega-x', dexId: 10034, speciesId: 6, displayName: 'Mega Charizard X', title: 'Blue-Flame Dragon Sovereign', baseTier: 5, types: ['fire', 'dragon'], weightKg: 110.5, heightM: 1.7, bst: 634, sigMove: ['flare-blitz', 'Blue Flare Blitz', 'fire', 130, 'physical'], moves: [['dragon-claw', 'Dragon Claw', 'dragon', 95, 'physical'], ['outrage', 'Outrage', 'dragon', 125, 'physical'], ['thunder-punch', 'Thunder Punch', 'electric', 80, 'physical']], arena: 'volcano', halo: true },
  { id: 'charizard-mega-y', dexId: 10035, speciesId: 6, displayName: 'Mega Charizard Y', title: 'Drought Solar Sovereign', baseTier: 5, types: ['fire', 'flying'], weightKg: 100.5, heightM: 1.7, bst: 634, sigMove: ['blast-burn', 'Solar Blast Burn', 'fire', 140, 'special'], moves: [['solar-beam', 'Solar Beam', 'grass', 120, 'special'], ['air-slash', 'Air Slash', 'flying', 85, 'special'], ['heat-wave', 'Heat Wave', 'fire', 100, 'special']], arena: 'volcano', halo: true },
  { id: 'sceptile-mega', dexId: 10065, speciesId: 254, displayName: 'Mega Sceptile', title: 'Lightningrod Jungle Wyrm', baseTier: 5, types: ['grass', 'dragon'], weightKg: 55.2, heightM: 1.9, bst: 630, sigMove: ['frenzy-plant', 'Frenzy Plant', 'grass', 135, 'special'], moves: [['dragon-pulse', 'Dragon Pulse', 'dragon', 95, 'special'], ['leaf-storm', 'Leaf Storm', 'grass', 130, 'special'], ['focus-blast', 'Focus Blast', 'fighting', 120, 'special']], arena: 'forest', halo: true },
  { id: 'gengar-mega', dexId: 10038, speciesId: 94, displayName: 'Mega Gengar', title: 'Shadow Tag Abyss Lord', baseTier: 5, types: ['ghost', 'poison'], weightKg: 40.5, heightM: 1.4, bst: 600, sigMove: ['shadow-ball', 'Abyssal Shadow Ball', 'ghost', 115, 'special'], moves: [['sludge-wave', 'Sludge Wave', 'poison', 100, 'special'], ['dazzling-gleam', 'Dazzling Gleam', 'fairy', 85, 'special'], ['focus-blast', 'Focus Blast', 'fighting', 120, 'special']], halo: true },
  { id: 'scizor-mega', dexId: 10046, speciesId: 212, displayName: 'Mega Scizor', title: 'Technician Titanium Blade', baseTier: 5, types: ['bug', 'steel'], weightKg: 125.0, heightM: 2.0, bst: 600, sigMove: ['bullet-punch', 'Hyper Bullet Punch', 'steel', 110, 'physical'], moves: [['x-scissor', 'X-Scissor', 'bug', 90, 'physical'], ['iron-head', 'Iron Head', 'steel', 95, 'physical'], ['superpower', 'Superpower', 'fighting', 120, 'physical']], halo: true },
  { id: 'lucario-mega', dexId: 10059, speciesId: 448, displayName: 'Mega Lucario', title: 'Adaptability Aura Emperor', baseTier: 5, types: ['fighting', 'steel'], weightKg: 57.5, heightM: 1.3, bst: 625, sigMove: ['close-combat', 'Aura Close Combat', 'fighting', 130, 'physical'], moves: [['meteor-mash', 'Meteor Mash', 'steel', 100, 'physical'], ['aura-sphere', 'Aura Sphere', 'fighting', 95, 'special'], ['flash-cannon', 'Flash Cannon', 'steel', 90, 'special']], halo: true },
  { id: 'garchomp-mega', dexId: 10058, speciesId: 445, displayName: 'Mega Garchomp', title: 'Sand Force Scythe Wyrm', baseTier: 5, types: ['dragon', 'ground'], weightKg: 95.0, heightM: 1.9, bst: 700, sigMove: ['earthquake', 'Tectonic Earthquake', 'ground', 125, 'physical'], moves: [['outrage', 'Outrage', 'dragon', 125, 'physical'], ['draco-meteor', 'Draco Meteor', 'dragon', 130, 'special'], ['stone-edge', 'Stone Edge', 'rock', 105, 'physical']], halo: true },
  { id: 'metagross-mega', dexId: 10076, speciesId: 376, displayName: 'Mega Metagross', title: 'Tough Claws Supercomputer', baseTier: 5, types: ['steel', 'psychic'], weightKg: 942.9, heightM: 2.5, bst: 700, sigMove: ['meteor-mash', 'Hyper Meteor Mash', 'steel', 120, 'physical'], moves: [['zen-headbutt', 'Zen Headbutt', 'psychic', 95, 'physical'], ['earthquake', 'Earthquake', 'ground', 105, 'physical'], ['ice-punch', 'Ice Punch', 'ice', 85, 'physical']], halo: true },
  { id: 'tyranitar-mega', dexId: 10049, speciesId: 248, displayName: 'Mega Tyranitar', title: 'Sand Stream Mountain King', baseTier: 5, types: ['rock', 'dark'], weightKg: 255.0, heightM: 2.5, bst: 700, sigMove: ['stone-edge', 'Cataclysm Stone Edge', 'rock', 125, 'physical'], moves: [['crunch', 'Crunch', 'dark', 95, 'physical'], ['earthquake', 'Earthquake', 'ground', 105, 'physical'], ['fire-punch', 'Fire Punch', 'fire', 85, 'physical']], arena: 'ruins', halo: true },
  { id: 'salamence-mega', dexId: 10089, speciesId: 373, displayName: 'Mega Salamence', title: 'Aerilate Crescent Jet', baseTier: 5, types: ['dragon', 'flying'], weightKg: 112.6, heightM: 1.8, bst: 700, sigMove: ['double-edge', 'Aerilate Sky Slash', 'flying', 130, 'physical'], moves: [['outrage', 'Outrage', 'dragon', 125, 'physical'], ['draco-meteor', 'Draco Meteor', 'dragon', 130, 'special'], ['earthquake', 'Earthquake', 'ground', 100, 'physical']], halo: true },
  { id: 'blaziken-mega', dexId: 10050, speciesId: 257, displayName: 'Mega Blaziken', title: 'Speed Boost Inferno Striker', baseTier: 5, types: ['fire', 'fighting'], weightKg: 52.0, heightM: 1.9, bst: 630, sigMove: ['blaze-kick', 'Blaze Overdrive', 'fire', 125, 'physical'], moves: [['high-jump-kick', 'High Jump Kick', 'fighting', 130, 'physical'], ['flare-blitz', 'Flare Blitz', 'fire', 120, 'physical'], ['brave-bird', 'Brave Bird', 'flying', 115, 'physical']], arena: 'volcano', halo: true },
  { id: 'swampert-mega', dexId: 10064, speciesId: 260, displayName: 'Mega Swampert', title: 'Swift Swim Tidal Juggernaut', baseTier: 5, types: ['water', 'ground'], weightKg: 102.0, heightM: 1.9, bst: 635, sigMove: ['hydro-cannon', 'Tidal Cannon', 'water', 130, 'special'], moves: [['earthquake', 'Earthquake', 'ground', 105, 'physical'], ['waterfall', 'Waterfall', 'water', 90, 'physical'], ['ice-punch', 'Ice Punch', 'ice', 85, 'physical']], arena: 'seaside', halo: true },
  { id: 'venusaur-mega', dexId: 10033, speciesId: 3, displayName: 'Mega Venusaur', title: 'Thick Fat Bloom Fortress', baseTier: 5, types: ['grass', 'poison'], weightKg: 155.5, heightM: 2.4, bst: 625, sigMove: ['frenzy-plant', 'Solar Frenzy Plant', 'grass', 135, 'special'], moves: [['sludge-bomb', 'Sludge Bomb', 'poison', 95, 'special'], ['earth-power', 'Earth Power', 'ground', 90, 'special'], ['giga-drain', 'Giga Drain', 'grass', 85, 'special']], arena: 'forest', halo: true },
  { id: 'blastoise-mega', dexId: 10036, speciesId: 9, displayName: 'Mega Blastoise', title: 'Mega Launcher Hydro Fortress', baseTier: 5, types: ['water'], weightKg: 101.1, heightM: 1.6, bst: 630, sigMove: ['hydro-cannon', 'Mega Hydro Cannon', 'water', 135, 'special'], moves: [['water-pulse', 'Water Pulse', 'water', 95, 'special'], ['aura-sphere', 'Aura Sphere', 'fighting', 100, 'special'], ['dark-pulse', 'Dark Pulse', 'dark', 95, 'special']], arena: 'seaside', halo: true },
  { id: 'gyarados-mega', dexId: 10041, speciesId: 130, displayName: 'Mega Gyarados', title: 'Mold Breaker Abyss Leviathan', baseTier: 5, types: ['water', 'dark'], weightKg: 305.0, heightM: 6.5, bst: 640, sigMove: ['crunch', 'Abyssal Crunch', 'dark', 115, 'physical'], moves: [['waterfall', 'Waterfall', 'water', 95, 'physical'], ['ice-fang', 'Ice Fang', 'ice', 80, 'physical'], ['earthquake', 'Earthquake', 'ground', 100, 'physical']], arena: 'seaside', halo: true },
  { id: 'gardevoir-mega', dexId: 10051, speciesId: 282, displayName: 'Mega Gardevoir', title: 'Pixilate Astral Empress', baseTier: 5, types: ['psychic', 'fairy'], weightKg: 48.4, heightM: 1.6, bst: 618, sigMove: ['hyper-voice', 'Pixilate Hyper Voice', 'fairy', 125, 'special'], moves: [['psychic', 'Psychic', 'psychic', 95, 'special'], ['moonblast', 'Moonblast', 'fairy', 105, 'special'], ['shadow-ball', 'Shadow Ball', 'ghost', 85, 'special']], halo: true },
  { id: 'diancie-mega', dexId: 10075, speciesId: 719, displayName: 'Mega Diancie', title: 'Diamond Storm Royal Prism', baseTier: 5, types: ['rock', 'fairy'], weightKg: 27.8, heightM: 1.1, bst: 700, sigMove: ['diamond-storm', 'Diamond Storm', 'rock', 125, 'physical'], moves: [['moonblast', 'Moonblast', 'fairy', 105, 'special'], ['earth-power', 'Earth Power', 'ground', 95, 'special'], ['power-gem', 'Power Gem', 'rock', 90, 'special']], halo: true },

  // ======================== TIER 6 EXTRAS (18 -> 20 TOTAL) ========================
  { id: 'arceus', dexId: 493, speciesId: 493, displayName: 'Arceus', title: 'Alpha Creator Deity', baseTier: 6, types: ['normal'], weightKg: 320.0, heightM: 3.2, bst: 720, sigMove: ['judgment', 'Judgment', 'normal', 150, 'special'], moves: [['hyper-beam', 'Hyper Beam', 'normal', 140, 'special'], ['earth-power', 'Earth Power', 'ground', 100, 'special'], ['ice-beam', 'Ice Beam', 'ice', 95, 'special']], arena: 'ruins', halo: true },
  { id: 'hoopa-unbound', dexId: 10086, speciesId: 720, displayName: 'Hoopa Unbound', title: 'Djinn of Dimensional Chaos', baseTier: 6, types: ['psychic', 'dark'], weightKg: 490.0, heightM: 6.5, bst: 680, sigMove: ['hyperspace-fury', 'Hyperspace Fury', 'dark', 145, 'physical'], moves: [['hyperspace-hole', 'Hyperspace Hole', 'psychic', 110, 'special'], ['dark-pulse', 'Dark Pulse', 'dark', 100, 'special'], ['focus-blast', 'Focus Blast', 'fighting', 120, 'special']], arena: 'ruins', halo: true },
  { id: 'deoxys-attack', dexId: 10001, speciesId: 386, displayName: 'Deoxys (Attack)', title: 'Hypernova Alien Striker', baseTier: 6, types: ['psychic'], weightKg: 60.8, heightM: 1.7, bst: 600, sigMove: ['psycho-boost', 'Hyper Psycho Boost', 'psychic', 155, 'special'], moves: [['superpower', 'Superpower', 'fighting', 120, 'physical'], ['ice-beam', 'Ice Beam', 'ice', 95, 'special'], ['dark-pulse', 'Dark Pulse', 'dark', 90, 'special']], arena: 'ruins', halo: true },
  { id: 'greninja-ash', dexId: 10116, speciesId: 658, displayName: 'Ash-Greninja', title: 'Battle Bond Hydro Apex', baseTier: 6, types: ['water', 'dark'], weightKg: 40.0, heightM: 1.5, bst: 640, sigMove: ['water-shuriken', 'Giant Water Shuriken', 'water', 135, 'special'], moves: [['hydro-pump', 'Hydro Pump', 'water', 115, 'special'], ['dark-pulse', 'Dark Pulse', 'dark', 95, 'special'], ['ice-beam', 'Ice Beam', 'ice', 95, 'special']], arena: 'seaside', halo: true },
  { id: 'zygarde-complete', dexId: 10120, speciesId: 718, displayName: 'Zygarde Complete', title: 'Core Enforcer Ecosystem God', baseTier: 6, types: ['dragon', 'ground'], weightKg: 610.0, heightM: 4.5, bst: 708, sigMove: ['core-enforcer', 'Core Enforcer', 'dragon', 140, 'special'], moves: [['thousand-arrows', 'Thousand Arrows', 'ground', 115, 'physical'], ['thousand-waves', 'Thousand Waves', 'ground', 105, 'physical'], ['outrage', 'Outrage', 'dragon', 125, 'physical']], arena: 'forest', halo: true },
  { id: 'dialga-origin', dexId: 10245, speciesId: 483, displayName: 'Dialga (Origin)', title: 'Chrono-Forge Sovereign', baseTier: 6, types: ['steel', 'dragon'], weightKg: 848.7, heightM: 7.0, bst: 680, sigMove: ['roar-of-time', 'Origin Roar of Time', 'dragon', 155, 'special'], moves: [['flash-cannon', 'Flash Cannon', 'steel', 95, 'special'], ['earth-power', 'Earth Power', 'ground', 95, 'special'], ['thunder', 'Thunder', 'electric', 115, 'special']], arena: 'ruins', halo: true },
  { id: 'palkia-origin', dexId: 10246, speciesId: 484, displayName: 'Palkia (Origin)', title: 'Astral Rift Sovereign', baseTier: 6, types: ['water', 'dragon'], weightKg: 659.0, heightM: 6.3, bst: 680, sigMove: ['spacial-rend', 'Origin Spacial Rend', 'dragon', 145, 'special'], moves: [['hydro-pump', 'Hydro Pump', 'water', 115, 'special'], ['fire-blast', 'Fire Blast', 'fire', 115, 'special'], ['aura-sphere', 'Aura Sphere', 'fighting', 90, 'special']], arena: 'seaside', halo: true },
  { id: 'calyrex-ice', dexId: 10193, speciesId: 898, displayName: 'Calyrex (Ice Rider)', title: 'Glacial Lance Monarch', baseTier: 6, types: ['psychic', 'ice'], weightKg: 809.1, heightM: 2.4, bst: 680, sigMove: ['glacial-lance', 'Glacial Lance', 'ice', 145, 'physical'], moves: [['zen-headbutt', 'Zen Headbutt', 'psychic', 95, 'physical'], ['high-horsepower', 'High Horsepower', 'ground', 100, 'physical'], ['close-combat', 'Close Combat', 'fighting', 120, 'physical']], arena: 'ice', halo: true },
  { id: 'calyrex-shadow', dexId: 10194, speciesId: 898, displayName: 'Calyrex (Shadow Rider)', title: 'Astral Barrage Sovereign', baseTier: 6, types: ['psychic', 'ghost'], weightKg: 53.6, heightM: 2.4, bst: 680, sigMove: ['astral-barrage', 'Astral Barrage', 'ghost', 150, 'special'], moves: [['psyshock', 'Psyshock', 'psychic', 100, 'special'], ['draining-kiss', 'Draining Kiss', 'fairy', 85, 'special'], ['energy-ball', 'Energy Ball', 'grass', 95, 'special']], arena: 'forest', halo: true },
  { id: 'koraidon', dexId: 1007, speciesId: 1007, displayName: 'Koraidon', title: 'Winged King Paradox Apex', baseTier: 6, types: ['fighting', 'dragon'], weightKg: 303.0, heightM: 2.5, bst: 670, sigMove: ['collision-course', 'Collision Course', 'fighting', 140, 'physical'], moves: [['flare-blitz', 'Flare Blitz', 'fire', 120, 'physical'], ['outrage', 'Outrage', 'dragon', 125, 'physical'], ['close-combat', 'Close Combat', 'fighting', 120, 'physical']], arena: 'volcano', halo: true },
  { id: 'miraidon', dexId: 1008, speciesId: 1008, displayName: 'Miraidon', title: 'Iron Serpent Paradox Apex', baseTier: 6, types: ['electric', 'dragon'], weightKg: 240.0, heightM: 3.5, bst: 670, sigMove: ['electro-drift', 'Electro Drift', 'electric', 140, 'special'], moves: [['draco-meteor', 'Draco Meteor', 'dragon', 135, 'special'], ['parabolic-charge', 'Parabolic Charge', 'electric', 90, 'special'], ['dazzling-gleam', 'Dazzling Gleam', 'fairy', 90, 'special']], arena: 'grass', halo: true },
  { id: 'terapagos', dexId: 1024, speciesId: 1024, displayName: 'Terapagos', title: 'Tera Starstorm Sovereign', baseTier: 6, types: ['normal'], weightKg: 77.0, heightM: 1.7, bst: 700, sigMove: ['tera-starstorm', 'Tera Starstorm', 'normal', 145, 'special'], moves: [['earth-power', 'Earth Power', 'ground', 95, 'special'], ['flamethrower', 'Flamethrower', 'fire', 95, 'special'], ['ice-beam', 'Ice Beam', 'ice', 95, 'special']], arena: 'ruins', halo: true },
  { id: 'walking-wake', dexId: 1009, speciesId: 1009, displayName: 'Walking Wake', title: 'Hydro Steam Ancient Paradox', baseTier: 6, types: ['water', 'dragon'], weightKg: 280.0, heightM: 3.5, bst: 590, sigMove: ['hydro-steam', 'Hydro Steam', 'water', 130, 'special'], moves: [['draco-meteor', 'Draco Meteor', 'dragon', 130, 'special'], ['flamethrower', 'Flamethrower', 'fire', 95, 'special'], ['dragon-pulse', 'Dragon Pulse', 'dragon', 90, 'special']], arena: 'seaside', halo: true },
  { id: 'iron-leaves', dexId: 1010, speciesId: 1010, displayName: 'Iron Leaves', title: 'Psyblade Future Paradox', baseTier: 6, types: ['grass', 'psychic'], weightKg: 125.0, heightM: 1.5, bst: 590, sigMove: ['psyblade', 'Psyblade', 'psychic', 125, 'physical'], moves: [['leaf-blade', 'Leaf Blade', 'grass', 100, 'physical'], ['megahorn', 'Megahorn', 'bug', 120, 'physical'], ['sacred-sword', 'Sacred Sword', 'fighting', 95, 'physical']], arena: 'forest', halo: true },
  { id: 'regigigas', dexId: 486, speciesId: 486, displayName: 'Regigigas', title: 'Continent-Pulling Colossus', baseTier: 6, types: ['normal'], weightKg: 420.0, heightM: 3.7, bst: 670, sigMove: ['crush-grip', 'Crush Grip', 'normal', 145, 'physical'], moves: [['giga-impact', 'Giga Impact', 'normal', 150, 'physical'], ['earthquake', 'Earthquake', 'ground', 105, 'physical'], ['heavy-slam', 'Heavy Slam', 'steel', 110, 'physical']], arena: 'ruins', halo: true },
  { id: 'marshadow', dexId: 802, speciesId: 802, displayName: 'Marshadow', title: 'Spectral Thief Shadow Mythic', baseTier: 6, types: ['fighting', 'ghost'], weightKg: 22.2, heightM: 0.7, bst: 600, sigMove: ['spectral-thief', 'Spectral Thief', 'ghost', 125, 'physical'], moves: [['close-combat', 'Close Combat', 'fighting', 120, 'physical'], ['shadow-sneak', 'Shadow Sneak', 'ghost', 80, 'physical'], ['ice-punch', 'Ice Punch', 'ice', 85, 'physical']], arena: 'forest', halo: true },
  { id: 'zeraora', dexId: 807, speciesId: 807, displayName: 'Zeraora', title: 'Plasma Fists Thunder Mythic', baseTier: 6, types: ['electric'], weightKg: 44.5, heightM: 1.5, bst: 600, sigMove: ['plasma-fists', 'Plasma Fists', 'electric', 130, 'physical'], moves: [['close-combat', 'Close Combat', 'fighting', 120, 'physical'], ['play-rough', 'Play Rough', 'fairy', 95, 'physical'], ['blaze-kick', 'Blaze Kick', 'fire', 90, 'physical']], arena: 'grass', halo: true },
  { id: 'guzzlord', dexId: 799, speciesId: 799, displayName: 'Guzzlord', title: 'UB-05 Glutton Abyss Calamity', baseTier: 6, types: ['dark', 'dragon'], weightKg: 888.0, heightM: 5.5, bst: 570, sigMove: ['dragon-rush', 'Abyssal Dragon Rush', 'dragon', 135, 'physical'], moves: [['crunch', 'Crunch', 'dark', 95, 'physical'], ['heavy-slam', 'Heavy Slam', 'steel', 110, 'physical'], ['sludge-bomb', 'Sludge Bomb', 'poison', 95, 'special']], arena: 'volcano', halo: true },
];

const ALL_RAW_BOSS_SEEDS: RawBossSeed[] = [
  ...RAW_BOSS_LIST,
  ...COMPACT_EXTRA_BOSSES.map(expandCompactBoss),
];

export const RAID_BOSSES: readonly RaidBossDefinition[] = Object.freeze(
  ALL_RAW_BOSS_SEEDS.map((seed) => defineBoss(seed))
);

export const RAID_BOSS_REGISTRY: Readonly<Record<string, RaidBossDefinition>> = Object.freeze(
  RAID_BOSSES.reduce<Record<string, RaidBossDefinition>>((acc, boss) => {
    acc[boss.id] = boss;
    return acc;
  }, {})
);

export const ALL_RAID_BOSS_IDS = Object.freeze(RAID_BOSSES.map((b) => b.id));

export function getRaidBoss(bossId?: string | null): RaidBossDefinition {
  const key = String(bossId || 'solgaleo').toLowerCase().trim();
  const found = RAID_BOSS_REGISTRY[key];
  if (found && found.enabledInPhase2) return found;
  return RAID_BOSS_REGISTRY.solgaleo;
}

export function getPlayableRaidBosses(
  tierFilter?: RaidTierNumber | 'all',
  searchQuery?: string,
  typeFilter?: string | 'all'
): RaidBossDefinition[] {
  let list = RAID_BOSSES.filter((b) => b.enabledInPhase2);
  if (tierFilter && tierFilter !== 'all') {
    list = list.filter((b) => b.baseTier === tierFilter);
  }
  const cleanType = String(typeFilter || '').toLowerCase().trim();
  if (cleanType && cleanType !== 'all') {
    list = list.filter((b) => b.types.some((t) => t.toLowerCase() === cleanType));
  }
  const q = String(searchQuery || '').toLowerCase().trim();
  if (q) {
    list = list.filter(
      (b) =>
        b.displayName.toLowerCase().includes(q) ||
        b.id.toLowerCase().includes(q) ||
        b.title.toLowerCase().includes(q) ||
        b.signatureMove.toLowerCase().includes(q) ||
        String(b.speciesId) === q ||
        b.types.some((t) => t.toLowerCase().includes(q))
    );
  }
  return list;
}

export function getMoveEffectivenessVsBoss(
  moveType: string,
  boss: RaidBossDefinition,
  typeMatrix?: any
): number {
  const atk = String(moveType || 'normal').toLowerCase().trim();
  if (typeMatrix?.matrix && typeMatrix.matrix.size > 0) {
    const res = calculateTypeEffectiveness(boss.types, typeMatrix);
    const val = res?.multipliers?.[atk];
    if (typeof val === 'number' && Number.isFinite(val)) {
      return val;
    }
  }
  const row = FULL_18_TYPE_CHART[atk];
  if (row) {
    let mult = 1;
    for (const def of boss.types) {
      const d = String(def || '').toLowerCase();
      if (d in row) mult *= row[d];
    }
    return mult;
  }
  if (boss.weaknesses2x.includes(atk)) return 2;
  const resMatch = boss.resistances.find((r) => r.type === atk);
  if (resMatch) return resMatch.multiplier;
  return 1;
}

export function getBossWeaknessesAndResistances(
  boss: RaidBossDefinition,
  typeMatrix?: any
): { weaknesses2x: string[]; weaknesses4x: string[]; resistances: Array<{ type: string; multiplier: number }> } {
  const weaknesses4x: string[] = [];
  const weaknesses2x: string[] = [];
  const resistances: Array<{ type: string; multiplier: number }> = [];
  for (const atk of ALL_18_TYPES) {
    const mult = getMoveEffectivenessVsBoss(atk, boss, typeMatrix);
    if (mult >= 4) weaknesses4x.push(atk);
    else if (mult >= 2) weaknesses2x.push(atk);
    else if (mult < 1) resistances.push({ type: atk, multiplier: mult });
  }
  return { weaknesses2x, weaknesses4x, resistances };
}

export function isCounterPokemonForBoss(
  pokemon: { primary_type?: string | null; secondary_type?: string | null; types?: string[] },
  boss: RaidBossDefinition,
  typeMatrix?: any
): { isCounter: boolean; bestMultiplier: number } {
  const types =
    Array.isArray(pokemon?.types) && pokemon.types.length > 0
      ? pokemon.types
      : ([pokemon?.primary_type, pokemon?.secondary_type].filter(Boolean) as string[]);
  let best = 1;
  for (const t of types) {
    const m = getMoveEffectivenessVsBoss(t, boss, typeMatrix);
    if (m > best) best = m;
  }
  return { isCounter: best >= 2, bestMultiplier: best };
}
