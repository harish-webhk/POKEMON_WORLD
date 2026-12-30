import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronsRight,
  FastForward,
  Pause,
  Play,
  SkipForward,
  Sparkles,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import AudioControls from '../AudioControls.tsx';
import BackButton from '../BackButton.jsx';
import BattleResultsScreen, {
  type AutoBattleResultsData,
  type AutoBattleRoundRecord,
} from './BattleResultsScreen.tsx';
import RoundIntroOverlay from './RoundIntroOverlay.tsx';
import RoundResultCard from './RoundResultCard.tsx';
import FinisherCinematicOverlay from '../FinisherCinematicOverlay.tsx';
import {
  type CinematicKoMode,
  type UltraFinisherState,
  advanceUltraFinisherState,
  beginUltraFinisherSkip,
  computeStageCameraTransform,
  createUltraFinisherState,
  getCinematicKoMode,
  subscribeCinematicKoMode,
} from '../../lib/finisherCinematic.ts';
import {
  type AutoBattleMove,
  type LoadedFighterSprite,
  type SpriteAction,
  buildFighterMoveset,
  drawFighterSprite,
  getCachedFighterSprite,
  getEffectiveness,
  getPokemonCryUrl,
  getTypeVisual,
  loadFighterSprites,
  preloadSquadSprites,
  waitForFightersReady,
} from '../../lib/battleSprites.ts';
import {
  playBeamImpactCrash,
  playChargeWhoosh,
} from '../../lib/battleAudio.ts';
import {
  playPokemonCry as playGlobalPokemonCry,
  playSfx,
} from '../../lib/audioEngine.ts';
import { useBattleBgmLock } from '../../context/AudioContext.tsx';
import { useAudioSettings } from '../../hooks/useAudioSettings.ts';
import { getRoleById } from '../../utils/pokemonRoleRecommendations.js';
import { playSound } from '../../services/soundManager.js';

export const PRESERVED_BATTLE_SQUADS_KEY = 'poke_legends_last_battle_squads_v1';

export interface PreservedBattleSquadsPayload {
  sourceMode: 'draft' | 'auction';
  player1Name: string;
  player2Name: string;
  player1Squad: any[];
  player2Squad: any[];
  selectedRoles?: string[];
  savedAt: number;
}

export function savePreservedBattleSquads(
  payload: Omit<PreservedBattleSquadsPayload, 'savedAt'>
): void {
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    window.sessionStorage.setItem(
      PRESERVED_BATTLE_SQUADS_KEY,
      JSON.stringify({ ...payload, savedAt: Date.now() })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function loadPreservedBattleSquads(): PreservedBattleSquadsPayload | null {
  if (typeof window === 'undefined' || !window.sessionStorage) return null;
  try {
    const raw = window.sessionStorage.getItem(PRESERVED_BATTLE_SQUADS_KEY);
    return raw ? (JSON.parse(raw) as PreservedBattleSquadsPayload) : null;
  } catch {
    return null;
  }
}

/**
 * Normalized 10–15s TTK HP Pool (900–1,400 HP) weighted by HP/DEF/SpD and role.
 */
export function computeAutoBattleMaxHp(info: AutoBattleFighterInput): number {
  const bulkIndex =
    Number(info.hpStat || 80) * 0.52 +
    Number(info.defStat || 75) * 0.24 +
    Number(info.spdStat || 75) * 0.24;
  const roleUp = String(info.roleLabel || '').toUpperCase();
  const roleBonus =
    roleUp.includes('TANK') || roleUp.includes('DEFENDER')
      ? 110
      : roleUp.includes('SWEEPER')
        ? -40
        : 0;
  const scaled = Math.round(780 + bulkIndex * 3.8 + roleBonus);
  return Math.max(900, Math.min(1400, scaled));
}

/**
 * Normalized Pro Max Damage Bands for 10–15s 1v1 combat pacing:
 * - Fast Attacks: 45–85 DMG
 * - Special Attacks: 115–165 DMG
 * - Ultimate Finisher: 240–320 DMG
 * - Anti-One-Shot Cap: non-ultimate single hit capped at 22% of defender max HP
 * - Guard Mitigation: 50% damage reduction when Energy Guard triggers
 */
export function computeAutoBattleDamage({
  attacker,
  defender,
  defenderMaxHp,
  move,
  isCrit = false,
  isGuarded = false,
  variance = 1,
}: {
  attacker: AutoBattleFighterInput;
  defender: AutoBattleFighterInput;
  defenderMaxHp: number;
  move: AutoBattleMove;
  isCrit?: boolean;
  isGuarded?: boolean;
  variance?: number;
}): { damage: number; effectiveness: number; capped: boolean } {
  const offStat = move.range === 'ranged' ? attacker.spaStat : attacker.atkStat;
  const defStat = move.range === 'ranged' ? defender.spdStat : defender.defStat;
  const effectiveness = getEffectiveness(
    move.type,
    defender.primaryType,
    defender.secondaryType
  );
  const stab =
    move.type === attacker.primaryType || move.type === attacker.secondaryType ? 1.12 : 1;
  const statRatio = Math.max(0.75, Math.min(1.28, offStat / Math.max(55, defStat)));
  const effScale =
    effectiveness >= 2
      ? 1.28
      : effectiveness > 1
        ? 1.15
        : effectiveness < 0.5
          ? 0.72
          : effectiveness < 1
            ? 0.84
            : 1;

  let minBand = 45;
  let maxBand = 85;
  let base = 60;
  if (move.category === 'special') {
    minBand = 115;
    maxBand = 165;
    base = 136;
  } else if (move.category === 'ultimate') {
    minBand = 240;
    maxBand = 320;
    base = 276;
  }

  const raw =
    base * statRatio * effScale * stab * (isCrit ? 1.18 : 1) * Math.max(0.9, Math.min(1.1, variance));
  let dmg = Math.round(Math.max(minBand, Math.min(maxBand, raw)));

  let capped = false;
  if (move.category !== 'ultimate') {
    const cap = Math.round(Math.max(900, defenderMaxHp) * 0.22);
    if (dmg > cap) {
      dmg = cap;
      capped = true;
    }
  }

  if (isGuarded) {
    dmg = Math.max(18, Math.round(dmg * 0.5));
  }

  return { damage: dmg, effectiveness, capped };
}

export interface AutoBattleFighterInput {
  pokemonId: number;
  baseSpeciesId?: number;
  name: string;
  primaryType: string;
  secondaryType: string | null;
  artworkUrl: string;
  hpStat: number;
  atkStat: number;
  defStat: number;
  spaStat: number;
  spdStat: number;
  speStat: number;
  roleLabel: string;
}

/**
 * Deterministic Mulberry32 PRNG keyed by a string/number seed so online multiplayer
 * clients (Host + Guest) simulate 100% identical Auto Battle rounds, moves, and K.O.s.
 */
export function createSeededRng(seed: string | number): () => number {
  const str = String(seed ?? 'poke-legends');
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let state = (h >>> 0) || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DEFAULT_ROLES = ['ACE', 'SWEEPER', 'TANK', 'SUPPORT', 'WALLBREAKER', 'CLOSER'];

export function normalizeDraftSlotToFighter(
  entry: any,
  idx: number,
  selectedRoles: string[] = [],
  opts: { neutralRoles?: boolean } = {}
): AutoBattleFighterInput {
  const p = entry?.pokemon || entry || {};
  const stats = p.pokemon_stats || p.base_stats || {};
  const formId = Number(p.id || entry?.pokemon_id || p.species_id || 25);
  const baseSpeciesId = Number(p.species_id || p.id || entry?.pokemon_id || 25);
  const name =
    p.display_name ||
    entry?.pokemon_name ||
    (typeof p.name === 'string' && p.name.length > 0
      ? p.name.charAt(0).toUpperCase() + p.name.slice(1)
      : `Pokémon #${formId}`);

  const roleId = selectedRoles[idx];
  const roleDef = roleId ? getRoleById(roleId) : null;
  const roleLabel = roleDef?.label
    ? roleDef.label.toUpperCase()
    : opts.neutralRoles
      ? `ROUND ${idx + 1}`
      : DEFAULT_ROLES[idx % DEFAULT_ROLES.length].toUpperCase();

  return {
    pokemonId: formId,
    baseSpeciesId,
    name,
    primaryType: String(p.primary_type || entry?.primary_type || 'normal').toLowerCase(),
    secondaryType:
      p.secondary_type || entry?.secondary_type
        ? String(p.secondary_type || entry?.secondary_type).toLowerCase()
        : null,
    artworkUrl:
      p.official_artwork_url ||
      p.artwork_url ||
      entry?.artwork_url ||
      p.front_default_sprite ||
      `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${formId}.png`,
    hpStat: Number(stats.hp || 80),
    atkStat: Number(stats.attack || 85),
    defStat: Number(stats.defense || 75),
    spaStat: Number(stats.special_attack || 85),
    spdStat: Number(stats.special_defense || 75),
    speStat: Number(stats.speed || 85),
    roleLabel,
  };
}

interface FloorDecal {
  x: number;
  y: number;
  type: string;
  radius: number;
  rotation: number;
  alpha: number;
}

interface Projectile {
  id: number;
  owner: 'p1' | 'p2';
  move: AutoBattleMove;
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetX: number;
  targetY: number;
  radius: number;
  ageMs: number;
  trail: Array<{ x: number; y: number }>;
}

interface VfxParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  lifeMs: number;
  maxLifeMs: number;
  shape: 'circle' | 'shard' | 'ring' | 'bolt' | 'leaf' | 'star' | 'smoke';
  rotation: number;
  vRot: number;
}

interface FloatingPopup {
  x: number;
  y: number;
  text: string;
  subText?: string;
  color: string;
  ageMs: number;
  maxAgeMs: number;
  scale: number;
}

interface AfterimageGhost {
  x: number;
  y: number;
  facing: 1 | -1;
  color: string;
  alpha: number;
  lifeMs: number;
  maxLifeMs: number;
}

interface FighterRuntime {
  side: 'p1' | 'p2';
  info: AutoBattleFighterInput;
  moves: AutoBattleMove[];
  cooldowns: number[]; // remaining ms for each of 4 moves
  maxHp: number;
  hp: number;
  trailHp: number;
  energy: number; // 0..100
  x: number;
  y: number;
  homeX: number;
  homeY: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  action: SpriteAction;
  actionTimerMs: number;
  aiThinkMs: number;
  aiState: 'strafe' | 'dash_combo' | 'evade' | 'guard' | 'ranged' | 'ult';
  guardTimerMs: number;
  evadeTimerMs: number;
  focusClutchUsed: boolean;
  lastSpecialCastMs: number;
  hitFlash: number;
  koProgress: number;
  comboCount: number;
  comboDecayMs: number;
  bestMoveName: string;
  bestMoveDmg: number;
  pendingMelee: {
    move: AutoBattleMove;
    hitsRemaining: number;
    nextHitDelayMs: number;
  } | null;
}

interface CalloutBanner {
  side: 'p1' | 'p2';
  fighterName: string;
  moveName: string;
  type: string;
  isUltimate: boolean;
  ageMs: number;
  maxAgeMs: number;
}

interface HudSnapshot {
  p1Hp: number;
  p1TrailHp: number;
  p1MaxHp: number;
  p1Energy: number;
  p1Combo: number;
  p1Cooldowns: number[];
  p2Hp: number;
  p2TrailHp: number;
  p2MaxHp: number;
  p2Energy: number;
  p2Combo: number;
  p2Cooldowns: number[];
  callout: CalloutBanner | null;
  roundBanner: { winnerName: string; winnerSide: 'p1' | 'p2'; koLabel: boolean } | null;
}

const LOGICAL_W = 960;
const LOGICAL_H = 540;

function playArenaPokemonCry(
  dexId: number,
  muted: boolean,
  baseSpeciesId?: number
): void {
  if (muted) return;
  playGlobalPokemonCry(dexId, 0.9, baseSpeciesId);
}

function spawnElementalBurst(
  particles: VfxParticle[],
  x: number,
  y: number,
  type: string,
  powerScale: number
): void {
  const vis = getTypeVisual(type);
  const key = String(type || 'normal').toLowerCase();
  const count = Math.round(16 * powerScale);

  // White impact starburst core on every hit
  particles.push({
    x,
    y,
    vx: 0,
    vy: 0,
    size: 16 * powerScale,
    color: '#ffffff',
    alpha: 0.95,
    lifeMs: 0,
    maxLifeMs: 220,
    shape: 'star',
    rotation: Math.random() * Math.PI,
    vRot: 0.08,
  });

  // Expanding elemental shockwave ring
  particles.push({
    x,
    y,
    vx: 0,
    vy: 0,
    size: 12 * powerScale,
    color: vis.glow,
    alpha: 0.9,
    lifeMs: 0,
    maxLifeMs: 360,
    shape: 'ring',
    rotation: 0,
    vRot: 0,
  });

  const shapeByType: Record<string, VfxParticle['shape']> = {
    fire: 'circle',
    water: 'ring',
    grass: 'leaf',
    electric: 'bolt',
    ice: 'shard',
    fighting: 'star',
    poison: 'smoke',
    ground: 'shard',
    flying: 'leaf',
    psychic: 'ring',
    bug: 'leaf',
    rock: 'shard',
    ghost: 'smoke',
    dragon: 'star',
    dark: 'smoke',
    steel: 'shard',
    fairy: 'star',
    normal: 'circle',
  };
  const shape = shapeByType[key] || 'circle';

  for (let i = 0; i < count; i += 1) {
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
    const speed = (1.8 + Math.random() * 4.4) * powerScale;
    particles.push({
      x: x + (Math.random() - 0.5) * 14,
      y: y + (Math.random() - 0.5) * 14,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - (key === 'fire' || key === 'ghost' ? 1.2 : 0),
      size: (4 + Math.random() * 6) * Math.min(1.5, powerScale),
      color: i % 3 === 0 ? '#ffffff' : i % 2 === 0 ? vis.primary : vis.glow,
      alpha: 1,
      lifeMs: 0,
      maxLifeMs: 380 + Math.random() * 340,
      shape,
      rotation: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 0.2,
    });
  }
}

function drawStadiumBackdrop(
  ctx: CanvasRenderingContext2D,
  elapsedMs: number,
  decals: FloorDecal[],
  ambientFlash: { color: string; alpha: number },
  ultDimAlpha: number
): void {
  // Transparent canvas over public/images/draft-stadium-bg.png — draw lighting flashes, rings & floor decals
  ctx.clearRect(0, 0, LOGICAL_W, LOGICAL_H);

  // Ultimate Surge stadium dim overlay
  if (ultDimAlpha > 0.01) {
    ctx.save();
    ctx.fillStyle = `rgba(3, 7, 18, ${ultDimAlpha})`;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
    ctx.restore();
  }

  // Dynamic type-colored radial lighting flash during specials & ultimates
  if (ambientFlash.alpha > 0.01) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const flashGrad = ctx.createRadialGradient(
      LOGICAL_W / 2,
      LOGICAL_H * 0.56,
      16,
      LOGICAL_W / 2,
      LOGICAL_H * 0.56,
      LOGICAL_W * 0.52
    );
    flashGrad.addColorStop(0, ambientFlash.color);
    flashGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.globalAlpha = ambientFlash.alpha;
    ctx.fillStyle = flashGrad;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
    ctx.restore();
  }

  // Glowing Blue (P1) & Red (P2) Fighter Home Rings on the stadium floor
  const drawHomeRing = (rx: number, ry: number, color: string) => {
    ctx.save();
    ctx.translate(rx, ry);
    ctx.scale(1, 0.34);
    const pulse = 0.42 + 0.18 * Math.sin(elapsedMs * 0.005);
    ctx.strokeStyle = color;
    ctx.globalAlpha = pulse;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, 62, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  };
  drawHomeRing(255, 412, '#38bdf8');
  drawHomeRing(705, 412, '#fb7185');

  // Persistent Floor Decals (scorch marks, ice cracks, craters, poison puddles)
  for (const d of decals) {
    const vis = getTypeVisual(d.type);
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.scale(1, 0.38);
    ctx.rotate(d.rotation);
    ctx.globalAlpha = d.alpha;

    const grad = ctx.createRadialGradient(0, 0, 4, 0, 0, d.radius);
    if (d.type === 'ice') {
      grad.addColorStop(0, 'rgba(165, 243, 252, 0.65)');
      grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
    } else if (d.type === 'poison' || d.type === 'ghost') {
      grad.addColorStop(0, 'rgba(168, 85, 247, 0.65)');
      grad.addColorStop(1, 'rgba(88, 28, 135, 0)');
    } else {
      grad.addColorStop(0, 'rgba(15, 23, 42, 0.85)');
      grad.addColorStop(0.55, vis.bg);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    }
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, d.radius, 0, Math.PI * 2);
    ctx.fill();

    // Radial fracture / scorch cracks
    ctx.strokeStyle = d.type === 'ice' ? '#cffafe' : vis.glow;
    ctx.globalAlpha = d.alpha * 0.7;
    ctx.lineWidth = 2;
    for (let k = 0; k < 6; k += 1) {
      const a = (Math.PI * 2 * k) / 6;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * d.radius * 0.85, Math.sin(a) * d.radius * 0.85);
      ctx.stroke();
    }
    ctx.restore();
  }
}

const EMPTY_TEAM: readonly any[] = Object.freeze([]);
const EMPTY_ROLES: readonly string[] = Object.freeze([]);

export function computeTeamSignature(team: readonly any[] | null | undefined): string {
  if (!Array.isArray(team) || team.length === 0) return '';
  return team
    .map((entry, idx) => {
      const mon = entry?.pokemon || entry || {};
      const id = Number(
        entry?.pokemon_id ?? mon?.id ?? mon?.species_id ?? entry?.species_id ?? idx + 1
      );
      const name = String(mon?.display_name || mon?.name || entry?.pokemon_name || '');
      const slot = Number(entry?.slot_number ?? entry?.slot ?? idx + 1);
      return `${slot}:${Number.isFinite(id) ? id : idx + 1}:${name}`;
    })
    .join('|');
}

export default function AutoBattleArena({
  teamA = EMPTY_TEAM as any[],
  teamB = EMPTY_TEAM as any[],
  player1Name = 'Player 1',
  player2Name = 'Opponent',
  selectedRoles = EMPTY_ROLES as string[],
  initialSpeed = 1,
  sourceMode = 'draft',
  trainerHandle = 'trainer',
  trainerLevel = 1,
  battleSeed = null,
  viewerSide = 'p1',
  returnLabel,
  initialResults = null,
  alreadyCompleted = false,
  onMatchComplete,
  onReturnToSwitchMode,
  onNewDraft,
  onBack,
  onExit,
  onNavigate,
}: {
  teamA: any[];
  teamB: any[];
  player1Name?: string;
  player2Name?: string;
  selectedRoles?: string[];
  initialSpeed?: 1 | 2;
  sourceMode?: 'draft' | 'auction';
  trainerHandle?: string;
  trainerLevel?: number;
  battleSeed?: string | number | null;
  viewerSide?: 'p1' | 'p2';
  returnLabel?: string;
  initialResults?: AutoBattleResultsData | null;
  alreadyCompleted?: boolean;
  onMatchComplete?: (results: AutoBattleResultsData) => void;
  onReturnToSwitchMode?: () => void;
  onNewDraft?: () => void;
  onBack?: () => void;
  onExit?: () => void;
  onNavigate?: (route: string, param?: any) => void;
}) {
  const useNeutralRoles = sourceMode === 'auction' && (!selectedRoles || selectedRoles.length === 0);
  const teamASig = computeTeamSignature(teamA);
  const teamBSig = computeTeamSignature(teamB);
  const rolesSig = Array.isArray(selectedRoles) ? selectedRoles.join('|') : '';

  const teamARef = useRef(teamA);
  const teamBRef = useRef(teamB);
  const selectedRolesRef = useRef(selectedRoles);
  teamARef.current = teamA;
  teamBRef.current = teamB;
  selectedRolesRef.current = selectedRoles;

  // Preserve both squads in sessionStorage so Return & Switch Mode never loses drafted/auctioned teams
  useEffect(() => {
    const curA = teamARef.current;
    const curB = teamBRef.current;
    if (curA.length > 0 && curB.length > 0) {
      savePreservedBattleSquads({
        sourceMode,
        player1Name,
        player2Name,
        player1Squad: curA,
        player2Squad: curB,
        selectedRoles: selectedRolesRef.current,
      });
    }
  }, [sourceMode, player1Name, player2Name, teamASig, teamBSig, rolesSig]);

  // Content-keyed memoization guarantees parent re-renders or Supabase polling ticks
  // NEVER recreate roster/fighter object references or restart the 60fps simulation loop
  const rosterA = useMemo(
    () =>
      (teamARef.current || []).map((entry, idx) =>
        normalizeDraftSlotToFighter(entry, idx, selectedRolesRef.current, {
          neutralRoles: useNeutralRoles,
        })
      ),
    [teamASig, rolesSig, useNeutralRoles]
  );
  const rosterB = useMemo(
    () =>
      (teamBRef.current || []).map((entry, idx) =>
        normalizeDraftSlotToFighter(entry, idx, selectedRolesRef.current, {
          neutralRoles: useNeutralRoles,
        })
      ),
    [teamBSig, rolesSig, useNeutralRoles]
  );

  const totalRounds = Math.max(1, Math.min(rosterA.length, rosterB.length));

  const [roundIdx, setRoundIdx] = useState(0);
  const [roundPhase, setRoundPhase] = useState<'intro' | 'fighting' | 'round-result'>('intro');
  const [pendingRoundRecord, setPendingRoundRecord] = useState<AutoBattleRoundRecord | null>(null);
  const [replaySingleRound, setReplaySingleRound] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const [speed, setSpeed] = useState<1 | 2>(initialSpeed === 2 ? 2 : 1);
  const { sfxEnabled } = useAudioSettings();
  const muted = !sfxEnabled;
  const [score, setScore] = useState(() =>
    initialResults ? { p1: initialResults.p1Wins, p2: initialResults.p2Wins } : { p1: 0, p2: 0 }
  );
  const [completedRounds, setCompletedRounds] = useState<AutoBattleRoundRecord[]>(
    () => initialResults?.rounds || []
  );
  const [finalResults, setFinalResults] = useState<AutoBattleResultsData | null>(
    () => initialResults || null
  );

  const activeP1 = rosterA[roundIdx] || rosterA[0];
  const activeP2 = rosterB[roundIdx] || rosterB[0];

  const p1Moves = useMemo(
    () =>
      activeP1
        ? buildFighterMoveset({
            id: activeP1.pokemonId,
            primary_type: activeP1.primaryType,
            secondary_type: activeP1.secondaryType,
          })
        : [],
    [activeP1]
  );
  const p2Moves = useMemo(
    () =>
      activeP2
        ? buildFighterMoveset({
            id: activeP2.pokemonId,
            primary_type: activeP2.primaryType,
            secondary_type: activeP2.secondaryType,
          })
        : [],
    [activeP2]
  );

  const [hud, setHud] = useState<HudSnapshot>(() => ({
    p1Hp: 100,
    p1TrailHp: 100,
    p1MaxHp: 100,
    p1Energy: 0,
    p1Combo: 0,
    p1Cooldowns: [0, 0, 0, 0],
    p2Hp: 100,
    p2TrailHp: 100,
    p2MaxHp: 100,
    p2Energy: 0,
    p2Combo: 0,
    p2Cooldowns: [0, 0, 0, 0],
    callout: null,
    roundBanner: null,
  }));

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageTransformRef = useRef<HTMLDivElement | null>(null);
  const hudPlatesRef = useRef<HTMLElement | null>(null);
  const moveDeckRef = useRef<HTMLElement | null>(null);
  const hudImgP1Ref = useRef<HTMLImageElement | null>(null);
  const hudImgP2Ref = useRef<HTMLImageElement | null>(null);
  const pausedRef = useRef(paused);
  const speedRef = useRef(speed);
  const mutedRef = useRef(muted);
  const skipSignalRef = useRef(false);
  const finisherSkipSignalRef = useRef(false);
  const reportedRef = useRef(Boolean(alreadyCompleted || initialResults));
  const hasNavigatedToResultsRef = useRef(Boolean(initialResults));
  const pendingMatchResultRef = useRef<AutoBattleResultsData | null>(null);
  const finisherRef = useRef<UltraFinisherState | null>(null);
  const triggeredKoKeysRef = useRef<Set<string>>(new Set());
  const cinematicModeRef = useRef<CinematicKoMode>(getCinematicKoMode());
  const tabHiddenRef = useRef(false);
  const scoreRef = useRef(score);
  const completedRoundsRef = useRef(completedRounds);
  const [finisherView, setFinisherView] = useState<UltraFinisherState | null>(null);

  const resetStagePresentation = useCallback(() => {
    if (stageTransformRef.current) {
      stageTransformRef.current.style.transform = '';
    }
    if (hudPlatesRef.current) {
      hudPlatesRef.current.style.opacity = '1';
    }
    if (moveDeckRef.current) {
      moveDeckRef.current.style.opacity = '1';
    }
  }, []);

  const resetStagePresentationRef = useRef(resetStagePresentation);
  resetStagePresentationRef.current = resetStagePresentation;

  // Keep Cinematic K.O. mode synced with Settings modal (`pl_cinematic_ko_mode`)
  useEffect(() => {
    cinematicModeRef.current = getCinematicKoMode();
    return subscribeCinematicKoMode((nextMode) => {
      cinematicModeRef.current = nextMode;
    });
  }, []);

  // SPACE / Enter skips active finisher once skip unlocks — never double-toggles PAUSE!
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (!finisherRef.current) return;
      if (e.code === 'Space' || e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        if (!e.repeat && finisherRef.current.canSkip) {
          finisherSkipSignalRef.current = true;
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Honor tab visibility cleanly so switching browser tabs never jumps the 10–15s round pacing
  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const handleVisibility = () => {
      tabHiddenRef.current = Boolean(document.hidden);
    };
    handleVisibility();
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  // Suppress all looping BGM throughout Auto Battle & Results (SFX & PokéAPI cries stay full quality)
  useBattleBgmLock(true, 'auto-battle-arena');

  // Upfront background preload of ALL squad sprites on mount (before Round 1 begins)
  useEffect(() => {
    const allFighters = [...rosterA, ...rosterB];
    if (allFighters.length > 0) {
      preloadSquadSprites(allFighters).catch(() => {});
    }
  }, [rosterA, rosterB]);

  // Actively preload & decode both current round fighters during the ~1.8s Round Intro Card
  useEffect(() => {
    const activePair = [activeP1, activeP2].filter(Boolean);
    if (activePair.length > 0) {
      preloadSquadSprites(activePair).catch(() => {});
    }
  }, [activeP1, activeP2]);

  pausedRef.current = paused;
  speedRef.current = speed;
  mutedRef.current = muted;
  scoreRef.current = score;
  completedRoundsRef.current = completedRounds;

  const handleSkipAllRounds = useCallback(() => {
    if (finalResults) return;
    // Cleanly cancel any active finisher & restore DOM presentation before jumping to summary
    finisherRef.current = null;
    finisherSkipSignalRef.current = false;
    pendingMatchResultRef.current = null;
    setFinisherView(null);
    resetStagePresentation();

    const roundsOut: AutoBattleRoundRecord[] = [...completedRoundsRef.current];
    let p1Total = scoreRef.current.p1;
    let p2Total = scoreRef.current.p2;

    for (let idx = roundsOut.length; idx < totalRounds; idx += 1) {
      const m1 = rosterA[idx] || rosterA[0];
      const m2 = rosterB[idx] || rosterB[0];
      if (!m1 || !m2) break;
      const p1Score = m1.atkStat + m1.spaStat + m1.hpStat + m1.speStat;
      const p2Score = m2.atkStat + m2.spaStat + m2.hpStat + m2.speStat;
      const eff1 = getEffectiveness(m1.primaryType, m2.primaryType, m2.secondaryType);
      const eff2 = getEffectiveness(m2.primaryType, m1.primaryType, m1.secondaryType);
      const p1Won = p1Score * (0.9 + eff1 * 0.14) >= p2Score * (0.9 + eff2 * 0.14);
      if (p1Won) p1Total += 1;
      else p2Total += 1;
      const winMon = p1Won ? m1 : m2;
      const winMoves = buildFighterMoveset({
        id: winMon.pokemonId,
        primary_type: winMon.primaryType,
        secondary_type: winMon.secondaryType,
      });
      roundsOut.push({
        roundIndex: idx,
        roleLabel: m1.roleLabel,
        p1Id: m1.pokemonId,
        p1Name: m1.name,
        p1Artwork: m1.artworkUrl,
        p1HpPct: p1Won ? 32 : 0,
        p2Id: m2.pokemonId,
        p2Name: m2.name,
        p2Artwork: m2.artworkUrl,
        p2HpPct: p1Won ? 0 : 32,
        winner: p1Won ? 'p1' : 'p2',
        scoreAfterP1: p1Total,
        scoreAfterP2: p2Total,
        mvpMove: winMoves[3]?.name || winMoves[2]?.name || 'Ultimate Finisher',
        mvpFighter: winMon.name,
        mvpDamage: 285,
      });
    }

    const bestPlay = roundsOut.reduce<{
      fighter: string;
      move: string;
      damage: number;
    } | null>((best, r) => {
      if (!best || r.mvpDamage > best.damage) {
        return { fighter: r.mvpFighter, move: r.mvpMove, damage: r.mvpDamage };
      }
      return best;
    }, null);

    const lastRound = roundsOut[roundsOut.length - 1];
    const lastLoserName = lastRound
      ? lastRound.winner === 'p1'
        ? lastRound.p2Name
        : lastRound.p1Name
      : null;

    const summary: AutoBattleResultsData = {
      player1Name,
      player2Name,
      p1Wins: p1Total,
      p2Wins: p2Total,
      rounds: roundsOut,
      playOfMatch: bestPlay,
      finishingMoveName: lastRound?.mvpMove || bestPlay?.move || null,
      finishingMoveType: null,
      lastDefeatedName: lastLoserName,
      mvp: bestPlay,
      calloutBadge: null,
    };
    setScore({ p1: p1Total, p2: p2Total });
    setCompletedRounds(roundsOut);
    if (!hasNavigatedToResultsRef.current) {
      hasNavigatedToResultsRef.current = true;
      setFinalResults(summary);
    }
    if (!reportedRef.current) {
      reportedRef.current = true;
      onMatchComplete?.(summary);
    }
  }, [
    finalResults,
    totalRounds,
    rosterA,
    rosterB,
    player1Name,
    player2Name,
    onMatchComplete,
    resetStagePresentation,
  ]);

  const finalizeRound = useCallback(
    (record: AutoBattleRoundRecord) => {
      if (replaySingleRound !== null) {
        setReplaySingleRound(null);
        return;
      }

      const nextP1 = record.scoreAfterP1;
      const nextP2 = record.scoreAfterP2;
      const nextRounds = [...completedRoundsRef.current, record];

      setScore({ p1: nextP1, p2: nextP2 });
      setCompletedRounds(nextRounds);

      if (record.roundIndex + 1 < totalRounds) {
        setRoundIdx(record.roundIndex + 1);
        setRoundPhase('intro');
      } else {
        const bestPlay = nextRounds.reduce<{
          fighter: string;
          move: string;
          damage: number;
        } | null>((best, r) => {
          if (!best || r.mvpDamage > best.damage) {
            return { fighter: r.mvpFighter, move: r.mvpMove, damage: r.mvpDamage };
          }
          return best;
        }, null);

        const summary: AutoBattleResultsData = {
          player1Name,
          player2Name,
          p1Wins: nextP1,
          p2Wins: nextP2,
          rounds: nextRounds,
          playOfMatch: bestPlay,
        };
        setFinalResults(summary);
        if (!reportedRef.current) {
          reportedRef.current = true;
          onMatchComplete?.(summary);
        }
      }
    },
    [replaySingleRound, totalRounds, player1Name, player2Name, onMatchComplete]
  );

  const handleRoundResultContinue = useCallback(() => {
    if (!pendingRoundRecord) return;
    const rec = pendingRoundRecord;
    setPendingRoundRecord(null);
    finalizeRound(rec);
  }, [pendingRoundRecord, finalizeRound]);

  const onMatchCompleteRef = useRef(onMatchComplete);
  onMatchCompleteRef.current = onMatchComplete;
  const activeP1Ref = useRef(activeP1);
  const activeP2Ref = useRef(activeP2);
  const p1MovesRef = useRef(p1Moves);
  const p2MovesRef = useRef(p2Moves);
  activeP1Ref.current = activeP1;
  activeP2Ref.current = activeP2;
  p1MovesRef.current = p1Moves;
  p2MovesRef.current = p2Moves;

  const isFinalResultsActive = Boolean(finalResults);
  const activeRoundSig = `${activeP1?.pokemonId ?? 0}:${activeP1?.name ?? ''}:${activeP2?.pokemonId ?? 0}:${activeP2?.name ?? ''}`;

  // Main 60fps 2.5D Canvas Auto-Battle Loop per Round (runs once Red & Yellow Intro Card finishes)
  useEffect(() => {
    const curP1 = activeP1Ref.current;
    const curP2 = activeP2Ref.current;
    const curP1Moves = p1MovesRef.current;
    const curP2Moves = p2MovesRef.current;

    if (isFinalResultsActive && replaySingleRound === null) return;
    if (roundPhase !== 'fighting') return;
    if (!curP1 || !curP2 || typeof window === 'undefined') return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let cancelled = false;
    let loopStarted = false;
    skipSignalRef.current = false;

    const prefersReducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const combatRng =
      battleSeed !== null && battleSeed !== undefined && String(battleSeed).trim().length > 0
        ? createSeededRng(`${battleSeed}:round:${roundIdx}`)
        : Math.random;

    const createFighter = (
      side: 'p1' | 'p2',
      info: AutoBattleFighterInput,
      moves: AutoBattleMove[]
    ): FighterRuntime => {
      const maxHp = computeAutoBattleMaxHp(info); // Normalized 900–1,400 HP for 10–15s pacing
      const homeX = side === 'p1' ? 255 : 705;
      const homeY = 410;
      return {
        side,
        info,
        moves,
        cooldowns: [200, 550, 2100, 0],
        maxHp,
        hp: maxHp,
        trailHp: maxHp,
        energy: 12,
        x: homeX,
        y: homeY,
        homeX,
        homeY,
        vx: 0,
        vy: 0,
        facing: side === 'p1' ? 1 : -1,
        action: 'Idle',
        actionTimerMs: 0,
        aiThinkMs: side === 'p1' ? 460 : 680,
        aiState: 'strafe',
        guardTimerMs: 0,
        evadeTimerMs: 0,
        focusClutchUsed: false,
        lastSpecialCastMs: -9999,
        hitFlash: 0,
        koProgress: 0,
        comboCount: 0,
        comboDecayMs: 0,
        bestMoveName: moves[2]?.name || moves[0]?.name || 'Strike',
        bestMoveDmg: 0,
        pendingMelee: null,
      };
    };

    const f1 = createFighter('p1', curP1, curP1Moves);
    const f2 = createFighter('p2', curP2, curP2Moves);

    let sprite1: LoadedFighterSprite | null = getCachedFighterSprite(
      curP1.pokemonId,
      curP1.artworkUrl
    );
    let sprite2: LoadedFighterSprite | null = getCachedFighterSprite(
      curP2.pokemonId,
      curP2.artworkUrl
    );

    loadFighterSprites(
      curP1.pokemonId,
      curP1.artworkUrl,
      curP1.name,
      curP1.baseSpeciesId
    )
      .then((s) => {
        if (!cancelled) sprite1 = s;
      })
      .catch(() => {});
    loadFighterSprites(
      curP2.pokemonId,
      curP2.artworkUrl,
      curP2.name,
      curP2.baseSpeciesId
    )
      .then((s) => {
        if (!cancelled) sprite2 = s;
      })
      .catch(() => {});

    // Entry Pokémon cries (fire-and-forget; never blocks or throws inside combat loop)
    try {
      playArenaPokemonCry(curP1.pokemonId, mutedRef.current, curP1.baseSpeciesId);
    } catch {
      // Ignore audio errors
    }
    const cryTimer = window.setTimeout(() => {
      if (!cancelled) {
        try {
          playArenaPokemonCry(curP2.pokemonId, mutedRef.current, curP2.baseSpeciesId);
        } catch {
          // Ignore audio errors
        }
      }
    }, 520);

    const decals: FloorDecal[] = [];
    const projectiles: Projectile[] = [];
    const particles: VfxParticle[] = [];
    const afterimages: AfterimageGhost[] = [];
    const popups: FloatingPopup[] = [];
    const ambientFlash = { color: '#38bdf8', alpha: 0 };
    let ultDimAlpha = 0;
    let callout: CalloutBanner | null = null;
    let roundBanner: { winnerName: string; winnerSide: 'p1' | 'p2'; koLabel: boolean } | null =
      null;

    let nextProjId = 1;
    let elapsedMs = 0;
    let hitStopMs = 0;
    let shakeMs = 0;
    let shakeMag = 0;
    let roundFinished = false;
    let hudSyncAccum = 0;
    let finisherUiSyncAccum = 0;
    let finisherAudioPhases = new Set<string>();
    let spotlightStingElapsedMs = -1;
    let winnerStingPlayed = false;
    let lastLethalMeta: {
      moveName: string;
      moveType: string;
      isCrit: boolean;
      isSuper: boolean;
      isClutch: boolean;
    } | null = null;
    finisherRef.current = null;
    finisherSkipSignalRef.current = false;
    setFinisherView(null);
    resetStagePresentation();

    const triggerBeamClash = (mx: number, my: number, typeA: string, typeB: string) => {
      const visA = getTypeVisual(typeA);
      const visB = getTypeVisual(typeB);
      spawnElementalBurst(particles, mx, my, typeA, 1.35);
      spawnElementalBurst(particles, mx, my, typeB, 1.35);
      ambientFlash.color = '#fef08a';
      ambientFlash.alpha = 0.52;
      hitStopMs = 60;
      shakeMs = 260;
      shakeMag = 8;
      f1.vx = -7.5;
      f2.vx = 7.5;
      if (!mutedRef.current) playBeamImpactCrash(1.15);
      popups.push({
        x: mx,
        y: my - 42,
        text: 'CLASH!',
        subText: 'BEAM EXPLOSION',
        color: '#fde047',
        ageMs: 0,
        maxAgeMs: 1100,
        scale: 1.35,
      });
      void visA;
      void visB;
    };

    const applyDamage = (
      attacker: FighterRuntime,
      defender: FighterRuntime,
      move: AutoBattleMove,
      damageScale = 1
    ) => {
      if (defender.hp <= 0 || roundFinished) return;

      // 20–25% Defensive Evade or Energy Guard Reaction on non-ultimate incoming attacks
      let isGuarded = defender.guardTimerMs > 0;
      if (move.category !== 'ultimate' && !isGuarded && defender.evadeTimerMs <= 0) {
        const reactRoll = combatRng();
        if (reactRoll < 0.11) {
          // EVADED! Back-dash with afterimage trail
          defender.aiState = 'evade';
          defender.evadeTimerMs = 420;
          defender.vx = -defender.facing * 9.5;
          defender.action = 'Walk';
          defender.actionTimerMs = 340;
          afterimages.push({
            x: defender.x,
            y: defender.y,
            facing: defender.facing,
            color: defender.side === 'p1' ? '#38bdf8' : '#fb7185',
            alpha: 0.72,
            lifeMs: 0,
            maxLifeMs: 320,
          });
          popups.push({
            x: defender.x,
            y: defender.y - 78,
            text: 'EVADED!',
            color: '#67e8f9',
            ageMs: 0,
            maxAgeMs: 800,
            scale: 1.05,
          });
          if (!mutedRef.current) playChargeWhoosh(1.6);
          return;
        }
        if (reactRoll < 0.23) {
          // ENERGY GUARD! Translucent elemental barrier (-50% DMG)
          defender.aiState = 'guard';
          defender.guardTimerMs = 520;
          isGuarded = true;
          if (!mutedRef.current) playSfx('protectGuard', { forceGesture: true });
        }
      }

      const isCrit = !isGuarded && combatRng() < (move.category === 'ultimate' ? 0.28 : 0.12);
      const calc = computeAutoBattleDamage({
        attacker: attacker.info,
        defender: defender.info,
        defenderMaxHp: defender.maxHp,
        move,
        isCrit,
        isGuarded,
        variance: 0.92 + combatRng() * 0.16,
      });
      let dmg = Math.max(18, Math.round(calc.damage * damageScale));
      const eff = calc.effectiveness;

      // 6-Second Focus Clutch Guardrail: prevents anti-climactic sub-6s K.O.s
      let triggeredFocusClutch = false;
      if (elapsedMs < 6000 && !defender.focusClutchUsed && defender.hp - dmg <= 0) {
        defender.focusClutchUsed = true;
        triggeredFocusClutch = true;
        const survivalHp = Math.max(1, Math.round(defender.maxHp * 0.1));
        dmg = Math.max(1, defender.hp - survivalHp);
        defender.hp = survivalHp;
        defender.energy = Math.min(100, defender.energy + 30);
        attacker.vx = -attacker.facing * 8.5;
        ambientFlash.color = '#ffffff';
        ambientFlash.alpha = 0.58;
        hitStopMs = 60;
        shakeMs = 240;
        shakeMag = 7;
        popups.push({
          x: defender.x,
          y: defender.y - 94,
          text: 'FOCUS CLUTCH!',
          subText: 'HELD ON AT 10% HP!',
          color: '#ffffff',
          ageMs: 0,
          maxAgeMs: 1200,
          scale: 1.25,
        });
      } else {
        defender.hp = Math.max(0, defender.hp - dmg);
      }

      defender.hitFlash = 1;
      defender.action = 'Hurt';
      defender.actionTimerMs = 280;
      defender.vx = attacker.facing * (move.category === 'ultimate' ? 10.5 : isGuarded ? 2.8 : 5.4);

      // Energy builds over 7–10s of combat so Ultimates climax in the second half of the round
      attacker.energy = Math.min(100, attacker.energy + Math.round(move.energyGain * 0.72));
      defender.energy = Math.min(100, defender.energy + Math.max(6, Math.round(dmg * 0.085)));
      attacker.comboCount += 1;
      attacker.comboDecayMs = 2600;

      if (dmg > attacker.bestMoveDmg) {
        attacker.bestMoveDmg = dmg;
        attacker.bestMoveName = move.name;
      }

      const vis = getTypeVisual(move.type);
      const isSuper = eff >= 1.5;
      const isHeavy = move.category === 'ultimate' || isSuper || isCrit;

      // VFX Burst + Dynamic Lighting Flash + Persistent Floor Decal on heavy/special hits
      spawnElementalBurst(
        particles,
        defender.x,
        defender.y - 36,
        move.type,
        move.category === 'ultimate' ? 1.75 : move.category === 'special' ? 1.25 : 0.85
      );
      if (move.category === 'special' || move.category === 'ultimate') {
        ambientFlash.color = vis.glow;
        ambientFlash.alpha = move.category === 'ultimate' ? 0.52 : 0.28;
        decals.push({
          x: defender.x,
          y: defender.y + 6,
          type: move.type,
          radius: move.category === 'ultimate' ? 62 : 40,
          rotation: Math.random() * Math.PI * 2,
          alpha: move.category === 'ultimate' ? 0.76 : 0.52,
        });
        if (decals.length > 14) decals.shift();
      }

      // Hit-Stop & Directional Camera Shake + Organic Studio SFX
      if (defender.hp <= 0) {
        // Handled cleanly by the V2 Ultra Cinema Finisher choreography below
        lastLethalMeta = {
          moveName: move.name,
          moveType: move.type,
          isCrit,
          isSuper,
          isClutch: Boolean(
            attacker.focusClutchUsed ||
              (attacker.hp / Math.max(1, attacker.maxHp)) * 100 <= 15
          ),
        };
      } else if (isHeavy) {
        hitStopMs = move.category === 'ultimate' ? 65 : 48;
        shakeMs = move.category === 'ultimate' ? 300 : 190;
        shakeMag = move.category === 'ultimate' ? 9 : 5.5;
        if (!mutedRef.current) {
          playSfx(move.category === 'ultimate' ? 'beamClash' : 'hitHeavy', { forceGesture: true });
        }
      } else if (!mutedRef.current) {
        playSfx('hitLight', { forceGesture: true });
      }

      // Floating Damage & Guard/Effectiveness Popups
      if (!triggeredFocusClutch) {
        const subText = isGuarded
          ? 'GUARDED! -50% DMG'
          : isSuper
            ? 'SUPER EFFECTIVE!'
            : isCrit
              ? 'CRIT!'
              : eff <= 0.6
                ? 'RESISTED'
                : undefined;
        popups.push({
          x: defender.x + (Math.random() - 0.5) * 28,
          y: defender.y - 78,
          text: `-${dmg}`,
          subText,
          color: isGuarded ? '#67e8f9' : isSuper || isCrit ? '#fde047' : vis.text,
          ageMs: 0,
          maxAgeMs: 960,
          scale: isHeavy ? 1.25 : 1,
        });
      }

      // Check K.O. -> Launch V2 "Ultra Cinema" Finisher (deduplicated per matchId:roundIndex)
      if (defender.hp <= 0 && !roundFinished) {
        const koKey = `${String(battleSeed || sourceMode)}:${roundIdx}:ko`;
        if (triggeredKoKeysRef.current.has(koKey)) return;
        triggeredKoKeysRef.current.add(koKey);

        roundFinished = true;
        defender.action = 'Sleep';
        callout = null;

        // Persistent fading type-tinted scorch/crack crater beneath defeated Pokémon
        decals.push({
          x: defender.x,
          y: defender.y + 8,
          type: move.type,
          radius: 74,
          rotation: Math.random() * Math.PI * 2,
          alpha: 0.88,
        });
        if (decals.length > 16) decals.shift();

        const winnerSide: 'p1' | 'p2' = attacker.side;
        const isMatchEnd = replaySingleRound === null && roundIdx + 1 >= totalRounds;
        const isPlayerWinner = winnerSide === viewerSide;
        const curScore = scoreRef.current;
        const nextP1 = curScore.p1 + (winnerSide === 'p1' ? 1 : 0);
        const nextP2 = curScore.p2 + (winnerSide === 'p2' ? 1 : 0);
        const winnerHpPct = Math.max(
          1,
          Math.round((attacker.hp / Math.max(1, attacker.maxHp)) * 100)
        );
        const isFlawlessSweep =
          isMatchEnd &&
          isPlayerWinner &&
          (viewerSide === 'p1' ? nextP2 === 0 : nextP1 === 0);

        const nextFinisher = createUltraFinisherState({
          koKey,
          mode: cinematicModeRef.current,
          isMatchEnd,
          reducedMotion: prefersReducedMotion,
          winner: {
            side: attacker.side,
            name: attacker.info.name,
            pokemonId: attacker.info.pokemonId,
            baseSpeciesId: attacker.info.baseSpeciesId,
            artworkUrl: attacker.info.artworkUrl,
            primaryType: attacker.info.primaryType,
            hpPct: winnerHpPct,
            normX: attacker.x / LOGICAL_W,
            normY: attacker.y / LOGICAL_H,
          },
          loser: {
            side: defender.side,
            name: defender.info.name,
            pokemonId: defender.info.pokemonId,
            baseSpeciesId: defender.info.baseSpeciesId,
            artworkUrl: defender.info.artworkUrl,
            primaryType: defender.info.primaryType,
            hpPct: 0,
            normX: defender.x / LOGICAL_W,
            normY: defender.y / LOGICAL_H,
          },
          impactNormX: (attacker.x + defender.x) / (2 * LOGICAL_W),
          impactNormY: (attacker.y + defender.y - 60) / (2 * LOGICAL_H),
          finishingMoveName: lastLethalMeta?.moveName || move.name,
          finishingMoveType: lastLethalMeta?.moveType || move.type,
          scoreLabel: `${nextP1} - ${nextP2}`,
          isPlayerWinner,
          isCritical: Boolean(lastLethalMeta?.isCrit),
          isSuperEffective: Boolean(lastLethalMeta?.isSuper),
          isFlawlessSweep,
          isClutchComeback: Boolean(lastLethalMeta?.isClutch),
        });

        // Lock pending match result synchronously on Match-End KO (never jump straight to results!)
        if (isMatchEnd) {
          const finalRecord: AutoBattleRoundRecord = {
            roundIndex: roundIdx,
            roleLabel: curP1.roleLabel,
            p1Id: curP1.pokemonId,
            p1Name: curP1.name,
            p1Artwork: curP1.artworkUrl,
            p1HpPct: Math.max(0, Math.round((f1.hp / Math.max(1, f1.maxHp)) * 100)),
            p2Id: curP2.pokemonId,
            p2Name: curP2.name,
            p2Artwork: curP2.artworkUrl,
            p2HpPct: Math.max(0, Math.round((f2.hp / Math.max(1, f2.maxHp)) * 100)),
            winner: winnerSide,
            scoreAfterP1: nextP1,
            scoreAfterP2: nextP2,
            mvpMove: lastLethalMeta?.moveName || attacker.bestMoveName,
            mvpFighter: attacker.info.name,
            mvpDamage: Math.max(60, attacker.bestMoveDmg),
          };
          const allRounds = [...completedRoundsRef.current, finalRecord];
          const bestPlay = allRounds.reduce<{
            fighter: string;
            move: string;
            damage: number;
          } | null>((best, r) => {
            if (!best || r.mvpDamage > best.damage) {
              return { fighter: r.mvpFighter, move: r.mvpMove, damage: r.mvpDamage };
            }
            return best;
          }, null);

          pendingMatchResultRef.current = {
            player1Name,
            player2Name,
            p1Wins: nextP1,
            p2Wins: nextP2,
            rounds: allRounds,
            playOfMatch: bestPlay,
            finishingMoveName: nextFinisher.finishingMoveName,
            finishingMoveType: nextFinisher.finishingMoveType,
            lastDefeatedName: defender.info.name,
            mvp: bestPlay,
            calloutBadge: nextFinisher.callout.eyebrow,
          };
        }

        finisherRef.current = nextFinisher;
        finisherAudioPhases = new Set([nextFinisher.phase]);
        spotlightStingElapsedMs = -1;
        winnerStingPlayed = false;
        setFinisherView(nextFinisher);

        // Initial phase SFX (strictly gated by sfxEnabled; zero BGM)
        if (!mutedRef.current) {
          if (nextFinisher.phase === 'anticipation_cutin') {
            playSfx('sfx-card-intro', { forceGesture: true, playbackRate: 1.12 });
            playGlobalPokemonCry(
              attacker.info.pokemonId,
              0.85,
              attacker.info.baseSpeciesId,
              1.0
            );
          } else if (nextFinisher.phase === 'hitstop_impact') {
            playSfx('sfx-guard-clash', { forceGesture: true, playbackRate: 0.82 });
            playSfx('sfx-slowmo-bass-drop', { forceGesture: true });
            playSfx('sfx-ko-drop', { forceGesture: true, playbackRate: 0.8 });
          } else {
            playSfx('sfx-ko-drop', { forceGesture: true });
            playGlobalPokemonCry(
              defender.info.pokemonId,
              0.82,
              defender.info.baseSpeciesId,
              0.86
            );
          }
        }
      }
    };

    const chooseAndExecuteMove = (attacker: FighterRuntime, defender: FighterRuntime) => {
      // Pick highest priority ready move: Ultimate > Special > Fast
      let chosenIdx = -1;
      if (attacker.energy >= 100 && attacker.cooldowns[3] <= 0 && elapsedMs >= 6500) {
        chosenIdx = 3;
      } else if (attacker.cooldowns[2] <= 0) {
        chosenIdx = 2;
      } else {
        const fastReady = [0, 1].filter((idx) => attacker.cooldowns[idx] <= 0);
        if (fastReady.length > 0) {
          chosenIdx = fastReady[Math.floor(combatRng() * fastReady.length)];
        }
      }
      if (chosenIdx < 0) return;

      const move = attacker.moves[chosenIdx];
      attacker.cooldowns[chosenIdx] = move.cooldownMs;
      if (move.energyCost > 0) {
        attacker.energy = Math.max(0, attacker.energy - move.energyCost);
      }

      if (move.category === 'special' || move.category === 'ultimate') {
        attacker.lastSpecialCastMs = elapsedMs;
        if (move.category === 'ultimate') {
          attacker.aiState = 'ult';
          ultDimAlpha = 0.55;
        }
        ambientFlash.color = getTypeVisual(move.type).glow;
        ambientFlash.alpha = move.category === 'ultimate' ? 0.36 : 0.18;
        callout = {
          side: attacker.side,
          fighterName: attacker.info.name,
          moveName: move.name.toUpperCase(),
          type: move.type,
          isUltimate: move.category === 'ultimate',
          ageMs: 0,
          maxAgeMs: move.category === 'ultimate' ? 1750 : 1250,
        };
        if (!mutedRef.current) {
          playSfx('elementalSpecial', {
            type: move.type,
            volumeScale: move.category === 'ultimate' ? 1.0 : 0.85,
            forceGesture: true,
          });
        }

        // Simultaneous Special Clash Check (within 350ms of opponent's special cast)
        if (
          move.category === 'special' &&
          Math.abs(elapsedMs - defender.lastSpecialCastMs) <= 350
        ) {
          defender.lastSpecialCastMs = -9999;
          attacker.lastSpecialCastMs = -9999;
          triggerBeamClash(
            (attacker.x + defender.x) / 2,
            (attacker.y + defender.y) / 2 - 36,
            move.type,
            defender.info.primaryType
          );
          return;
        }
      }

      if (move.range === 'melee') {
        attacker.aiState = 'dash_combo';
        attacker.action = 'Attack';
        const comboHits = move.category === 'fast' ? (combatRng() < 0.55 ? 2 : 3) : 1;
        attacker.actionTimerMs = comboHits > 1 ? 680 : 480;
        attacker.pendingMelee = {
          move,
          hitsRemaining: comboHits,
          nextHitDelayMs: 0,
        };
      } else {
        attacker.aiState = 'ranged';
        attacker.action = move.category === 'ultimate' ? 'Charge' : 'Shoot';
        attacker.actionTimerMs = 380;
        // Slight tactical step-back when casting ranged specials
        attacker.vx = -attacker.facing * 3.4;
        const startX = attacker.x + attacker.facing * 36;
        const startY = attacker.y - 38;
        const dx = defender.x - startX;
        const dy = defender.y - 36 - startY;
        const dist = Math.max(1, Math.hypot(dx, dy));
        const projSpeed = move.category === 'ultimate' ? 11.2 : 8.6;
        projectiles.push({
          id: nextProjId++,
          owner: attacker.side,
          move,
          x: startX,
          y: startY,
          vx: (dx / dist) * projSpeed,
          vy: (dy / dist) * projSpeed,
          targetX: defender.x,
          targetY: defender.y - 36,
          radius: move.category === 'ultimate' ? 22 : move.category === 'special' ? 15 : 10,
          ageMs: 0,
          trail: [],
        });
      }
    };

    const resizeCanvas = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const rect = canvas.getBoundingClientRect();
      const targetW = Math.max(320, Math.round(rect.width * dpr));
      const targetH = Math.max(180, Math.round(rect.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
    };
    resizeCanvas();

    const ro =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resizeCanvas) : null;
    ro?.observe(canvas);

    let lastTs = performance.now();
    let rafId = 0;

    const completeAndAdvance = () => {
      resetStagePresentation();
      const lockedMatchResult = pendingMatchResultRef.current;
      finisherRef.current = null;
      finisherSkipSignalRef.current = false;
      setFinisherView(null);

      // Match-End Final KO transitions directly into BattleResultsScreen (guarded against double navigation)
      if (lockedMatchResult && replaySingleRound === null) {
        pendingMatchResultRef.current = null;
        setScore({ p1: lockedMatchResult.p1Wins, p2: lockedMatchResult.p2Wins });
        setCompletedRounds(lockedMatchResult.rounds);
        if (!hasNavigatedToResultsRef.current) {
          hasNavigatedToResultsRef.current = true;
          setFinalResults(lockedMatchResult);
        }
        if (!reportedRef.current) {
          reportedRef.current = true;
          onMatchCompleteRef.current?.(lockedMatchResult);
        }
        return;
      }

      const winnerSide: 'p1' | 'p2' = f1.hp >= f2.hp ? 'p1' : 'p2';
      const winnerFighter = winnerSide === 'p1' ? f1 : f2;
      const curScore = scoreRef.current;
      const nextP1 = curScore.p1 + (winnerSide === 'p1' ? 1 : 0);
      const nextP2 = curScore.p2 + (winnerSide === 'p2' ? 1 : 0);

      const record: AutoBattleRoundRecord = {
        roundIndex: roundIdx,
        roleLabel: curP1.roleLabel,
        p1Id: curP1.pokemonId,
        p1Name: curP1.name,
        p1Artwork: curP1.artworkUrl,
        p1HpPct: Math.max(0, Math.round((f1.hp / Math.max(1, f1.maxHp)) * 100)),
        p2Id: curP2.pokemonId,
        p2Name: curP2.name,
        p2Artwork: curP2.artworkUrl,
        p2HpPct: Math.max(0, Math.round((f2.hp / Math.max(1, f2.maxHp)) * 100)),
        winner: winnerSide,
        scoreAfterP1: nextP1,
        scoreAfterP2: nextP2,
        mvpMove: lastLethalMeta?.moveName || winnerFighter.bestMoveName,
        mvpFighter: winnerFighter.info.name,
        mvpDamage: Math.max(60, winnerFighter.bestMoveDmg),
      };
      setPendingRoundRecord(record);
      setRoundPhase('round-result');
    };

    const step = (nowTs: number) => {
      if (cancelled) return;
      const rawDt = Math.min(50, Math.max(0, nowTs - lastTs));
      const rawDtSec = rawDt / 1000;
      lastTs = nowTs;

      // Active Finisher Skip Signal (from Tap / SPACE / SKIP ROUND)
      if (finisherSkipSignalRef.current && finisherRef.current) {
        finisherSkipSignalRef.current = false;
        const curFin = finisherRef.current;
        if (curFin.isMatchEnd && !curFin.skippingOut && curFin.phase !== 'fade_out') {
          if (!mutedRef.current && !winnerStingPlayed) {
            winnerStingPlayed = true;
            playSfx(curFin.isPlayerWinner ? 'sfx-win-sting' : 'sfx-defeat-sting', {
              forceGesture: true,
            });
          }
          const skipping = beginUltraFinisherSkip(curFin);
          finisherRef.current = skipping;
          setFinisherView(skipping);
          if (skipping.completed) {
            completeAndAdvance();
            return;
          }
        } else {
          completeAndAdvance();
          return;
        }
      }

      // Skip Round fast-forward handler
      if (skipSignalRef.current) {
        skipSignalRef.current = false;
        if (finisherRef.current) {
          finisherSkipSignalRef.current = true;
          rafId = window.requestAnimationFrame(step);
          return;
        }
        if (!roundFinished) {
          const p1Power =
            f1.info.atkStat + f1.info.spaStat + f1.info.hpStat + f1.info.speStat;
          const p2Power =
            f2.info.atkStat + f2.info.spaStat + f2.info.hpStat + f2.info.speStat;
          const p1Favored = p1Power * (0.9 + combatRng() * 0.2) >= p2Power;
          if (p1Favored) {
            f2.hp = 0;
            f1.bestMoveDmg = Math.max(f1.bestMoveDmg, 145);
            f1.bestMoveName = f1.moves[3]?.name || f1.bestMoveName;
          } else {
            f1.hp = 0;
            f2.bestMoveDmg = Math.max(f2.bestMoveDmg, 145);
            f2.bestMoveName = f2.moves[3]?.name || f2.bestMoveName;
          }
          completeAndAdvance();
          return;
        }
      }

      if (!pausedRef.current && !tabHiddenRef.current) {
        const safeSpeed = Number.isFinite(speedRef.current) && speedRef.current > 0 ? speedRef.current : 1;

        // Advance active V2 Ultra Cinema Finisher via unscaled rawDtSec (frozen on PAUSE!)
        let activeFinisher = finisherRef.current;
        if (activeFinisher) {
          const prevPhase = activeFinisher.phase;
          const prevFlash = activeFinisher.impactFlashActive;
          const prevCanSkip = activeFinisher.canSkip;
          const nextFin = advanceUltraFinisherState(activeFinisher, rawDtSec, safeSpeed);
          finisherRef.current = nextFin;
          activeFinisher = nextFin;

          // Update DOM-ref GPU transform & HUD dim directly (zero React setState per frame!)
          const stageEl = stageTransformRef.current;
          if (stageEl) {
            const rect = stageEl.getBoundingClientRect();
            const isMob = typeof window !== 'undefined' && window.innerWidth < 640;
            const cam = computeStageCameraTransform(nextFin, {
              stageW: rect.width || LOGICAL_W,
              stageH: rect.height || LOGICAL_H,
              isMobile: isMob,
            });
            stageEl.style.transform =
              cam.scale === 1 && cam.translateX === 0 && cam.translateY === 0
                ? ''
                : `translate3d(${cam.translateX}px, ${cam.translateY}px, 0) scale(${cam.scale})`;
            if (hudPlatesRef.current) {
              hudPlatesRef.current.style.opacity = String(cam.hudOpacity);
            }
            if (moveDeckRef.current) {
              moveDeckRef.current.style.opacity = String(cam.hudOpacity);
            }
          }

          // Phase-transition audio cues (all pause-safe since they run strictly when unpaused!)
          if (!mutedRef.current && nextFin.phase !== prevPhase) {
            if (
              nextFin.phase === 'hitstop_impact' &&
              !finisherAudioPhases.has('hitstop_impact')
            ) {
              finisherAudioPhases.add('hitstop_impact');
              playSfx('sfx-guard-clash', { forceGesture: true, playbackRate: 0.82 });
              playSfx('sfx-slowmo-bass-drop', { forceGesture: true });
              playSfx('sfx-ko-drop', { forceGesture: true, playbackRate: 0.8 });
            } else if (
              nextFin.phase === 'ko_recall' &&
              !finisherAudioPhases.has('ko_recall')
            ) {
              finisherAudioPhases.add('ko_recall');
              playSfx('sfx-pokeball-recall', { forceGesture: true });
              playGlobalPokemonCry(
                nextFin.loser.pokemonId,
                0.82,
                nextFin.loser.baseSpeciesId,
                0.86
              );
            } else if (
              nextFin.phase === 'winner_spotlight' &&
              !finisherAudioPhases.has('winner_spotlight')
            ) {
              finisherAudioPhases.add('winner_spotlight');
              playGlobalPokemonCry(
                nextFin.winner.pokemonId,
                0.96,
                nextFin.winner.baseSpeciesId,
                1.0
              );
              if (nextFin.isPlayerWinner) {
                playSfx('sfx-crowd-swell', { forceGesture: true });
              }
              spotlightStingElapsedMs = 0;
            }
          }

          // Pause-aware 220ms delayed Victory/Defeat sting inside winner_spotlight
          if (spotlightStingElapsedMs >= 0 && !winnerStingPlayed) {
            spotlightStingElapsedMs += rawDt;
            if (spotlightStingElapsedMs >= 220) {
              winnerStingPlayed = true;
              if (!mutedRef.current) {
                playSfx(nextFin.isPlayerWinner ? 'sfx-win-sting' : 'sfx-defeat-sting', {
                  forceGesture: true,
                });
              }
            }
          }

          if (nextFin.completed) {
            completeAndAdvance();
            return;
          }

          // Only sync React overlay state on phase/flash/skip transitions or ~18fps during recall/fade
          finisherUiSyncAccum += rawDt;
          const phaseChanged = nextFin.phase !== prevPhase;
          const flashChanged = nextFin.impactFlashActive !== prevFlash;
          const skipChanged = nextFin.canSkip !== prevCanSkip;
          const needsProgressTick =
            (nextFin.phase === 'ko_recall' || nextFin.phase === 'fade_out') &&
            finisherUiSyncAccum >= 55;
          if (phaseChanged || flashChanged || skipChanged || needsProgressTick) {
            finisherUiSyncAccum = 0;
            setFinisherView(nextFin);
          }
        }

        const speedMul = safeSpeed * (activeFinisher ? activeFinisher.timeScale : 1);
        const dt =
          battleSeed !== null && battleSeed !== undefined
            ? 16.6667 * speedMul
            : Math.max(0.2, rawDt) * speedMul;
        if (Number.isFinite(dt) && dt > 0) {
          elapsedMs += dt;
        }
        if (shakeMs > 0) shakeMs = Math.max(0, shakeMs - rawDt);

        if (hitStopMs > 0 && !activeFinisher) {
          hitStopMs = Math.max(0, hitStopMs - rawDt);
        } else {
          // Update both fighters
          for (const [me, opp] of [
            [f1, f2],
            [f2, f1],
          ] as const) {
            me.hitFlash = Math.max(0, me.hitFlash - dt * 0.005);
            me.trailHp += (me.hp - me.trailHp) * Math.min(1, dt * 0.006);

            if (me.comboDecayMs > 0) {
              me.comboDecayMs = Math.max(0, me.comboDecayMs - dt);
              if (me.comboDecayMs === 0) me.comboCount = 0;
            }

            for (let i = 0; i < me.cooldowns.length; i += 1) {
              me.cooldowns[i] = Math.max(0, me.cooldowns[i] - dt);
            }

            if (me.hp <= 0) {
              if (activeFinisher && activeFinisher.recallProgress > 0) {
                me.koProgress = Math.max(me.koProgress, activeFinisher.recallProgress);
              } else {
                me.koProgress = Math.min(0.45, me.koProgress + dt * 0.0018);
              }
              me.x += me.vx * (dt / 16);
              me.vx *= 0.88;
              continue;
            }

            // Update defensive timers
            if (me.guardTimerMs > 0) me.guardTimerMs = Math.max(0, me.guardTimerMs - dt);
            if (me.evadeTimerMs > 0) me.evadeTimerMs = Math.max(0, me.evadeTimerMs - dt);

            // Active Dash & Multi-Hit Melee Combo with motion-blur afterimages
            if (me.pendingMelee) {
              const targetX = opp.x - me.facing * 56;
              const targetY = opp.y;
              const prevX = me.x;
              me.x += (targetX - me.x) * Math.min(1, dt * 0.02);
              me.y += (targetY - me.y) * Math.min(1, dt * 0.02);

              if (Math.abs(me.x - prevX) > 4.5 && Math.random() < 0.55) {
                afterimages.push({
                  x: me.x,
                  y: me.y,
                  facing: me.facing,
                  color: getTypeVisual(me.pendingMelee.move.type).glow,
                  alpha: 0.52,
                  lifeMs: 0,
                  maxLifeMs: 240,
                });
              }

              me.pendingMelee.nextHitDelayMs = Math.max(0, me.pendingMelee.nextHitDelayMs - dt);
              if (
                me.pendingMelee.hitsRemaining > 0 &&
                me.pendingMelee.nextHitDelayMs <= 0 &&
                Math.abs(me.x - targetX) < 34
              ) {
                const isMulti = me.pendingMelee.move.category === 'fast' && me.pendingMelee.hitsRemaining > 1;
                applyDamage(me, opp, me.pendingMelee.move, isMulti ? 0.55 : 0.72);
                me.pendingMelee.hitsRemaining -= 1;
                me.pendingMelee.nextHitDelayMs = 185;
              }
              if (me.pendingMelee.hitsRemaining <= 0 && me.actionTimerMs <= 0) {
                me.pendingMelee = null;
                me.aiState = 'strafe';
              }
            } else {
              // Active 2.5D Strafe / Weave Choreography across X & Y with dust puffs
              const phaseShift = me.side === 'p1' ? 0 : 2.3;
              const weaveX = Math.sin(elapsedMs * 0.0026 + phaseShift) * 72;
              const weaveY = Math.cos(elapsedMs * 0.0021 + phaseShift * 0.7) * 32;
              const goalX = me.homeX + weaveX;
              const goalY = me.homeY + weaveY;
              me.x += (goalX - me.x) * Math.min(1, dt * 0.0065) + me.vx * (dt / 16);
              me.y += (goalY - me.y) * Math.min(1, dt * 0.0065) + me.vy * (dt / 16);
              me.vx *= 0.86;
              me.vy *= 0.86;

              if (Math.random() < 0.08 && (Math.abs(me.vx) > 0.8 || Math.abs(weaveX) > 30)) {
                particles.push({
                  x: me.x,
                  y: me.y + 8,
                  vx: -me.facing * (0.6 + Math.random() * 1.1),
                  vy: -0.3 - Math.random() * 0.6,
                  size: 4 + Math.random() * 4,
                  color: 'rgba(203, 213, 225, 0.55)',
                  alpha: 0.45,
                  lifeMs: 0,
                  maxLifeMs: 360,
                  shape: 'smoke',
                  rotation: 0,
                  vRot: 0,
                });
              }
            }

            // Clamp within stadium floor bounds
            me.x = Math.max(120, Math.min(LOGICAL_W - 120, me.x));
            me.y = Math.max(348, Math.min(468, me.y));
            me.facing = opp.x >= me.x ? 1 : -1;

            if (me.actionTimerMs > 0) {
              me.actionTimerMs = Math.max(0, me.actionTimerMs - dt);
              if (me.actionTimerMs === 0) me.action = 'Walk';
            } else {
              me.action = Math.abs(me.vx) > 0.6 ? 'Walk' : 'Idle';
            }

            if (!roundFinished) {
              me.aiThinkMs -= dt;
              if (me.aiThinkMs <= 0 && !me.pendingMelee) {
                chooseAndExecuteMove(me, opp);
                const speFactor = Math.max(0.75, 1.25 - me.info.speStat / 280);
                me.aiThinkMs = (780 + combatRng() * 480) * speFactor;
              }
            }
          }

          // Decay ambient lighting flash & Ultimate dim
          ambientFlash.alpha = Math.max(0, ambientFlash.alpha - dt * 0.0014);
          ultDimAlpha = Math.max(0, ultDimAlpha - dt * 0.00075);

          // Update afterimage ghosts
          for (let i = afterimages.length - 1; i >= 0; i -= 1) {
            const g = afterimages[i];
            g.lifeMs += dt;
            if (g.lifeMs >= g.maxLifeMs) afterimages.splice(i, 1);
          }

          // Mid-air Opposing Projectile CLASH check
          for (let i = projectiles.length - 1; i >= 0; i -= 1) {
            for (let j = i - 1; j >= 0; j -= 1) {
              const a = projectiles[i];
              const b = projectiles[j];
              if (!a || !b || a.owner === b.owner) continue;
              if (Math.hypot(a.x - b.x, a.y - b.y) < a.radius + b.radius + 14) {
                triggerBeamClash((a.x + b.x) / 2, (a.y + b.y) / 2, a.move.type, b.move.type);
                projectiles.splice(i, 1);
                projectiles.splice(j, 1);
                break;
              }
            }
          }

          // Update Projectiles
          for (let i = projectiles.length - 1; i >= 0; i -= 1) {
            const p = projectiles[i];
            p.ageMs += dt;
            p.trail.push({ x: p.x, y: p.y });
            if (p.trail.length > 9) p.trail.shift();

            const target = p.owner === 'p1' ? f2 : f1;
            const attacker = p.owner === 'p1' ? f1 : f2;

            // Gentle homing curve so ranged specials connect cleanly
            const dx = target.x - p.x;
            const dy = target.y - 36 - p.y;
            const dist = Math.max(1, Math.hypot(dx, dy));
            const speedMag = Math.hypot(p.vx, p.vy);
            p.vx += ((dx / dist) * speedMag - p.vx) * 0.14;
            p.vy += ((dy / dist) * speedMag - p.vy) * 0.14;

            p.x += p.vx * (dt / 16);
            p.y += p.vy * (dt / 16);

            if (dist < 38 || p.ageMs > 1800) {
              applyDamage(attacker, target, p.move);
              projectiles.splice(i, 1);
            }
          }

          // Update Particles
          for (let i = particles.length - 1; i >= 0; i -= 1) {
            const pt = particles[i];
            pt.lifeMs += dt;
            if (pt.lifeMs >= pt.maxLifeMs) {
              particles.splice(i, 1);
              continue;
            }
            pt.x += pt.vx * (dt / 16);
            pt.y += pt.vy * (dt / 16);
            pt.rotation += pt.vRot * (dt / 16);
            if (pt.shape === 'ring') {
              pt.size += dt * 0.16;
            } else if (pt.shape === 'star') {
              pt.size += dt * 0.08;
            }
            pt.alpha = Math.max(0, 1 - pt.lifeMs / pt.maxLifeMs);
          }

          // Update Popups & Callout Banner
          for (let i = popups.length - 1; i >= 0; i -= 1) {
            const pop = popups[i];
            pop.ageMs += dt;
            pop.y -= dt * 0.045;
            if (pop.ageMs >= pop.maxAgeMs) popups.splice(i, 1);
          }

          if (callout) {
            callout.ageMs += dt;
            if (callout.ageMs >= callout.maxAgeMs) callout = null;
          }
        }
      }

      // Render 2.5D Canvas Frame
      ctx.save();
      ctx.scale(canvas.width / LOGICAL_W, canvas.height / LOGICAL_H);

      if (shakeMs > 0 && !prefersReducedMotion) {
        const sx = (Math.random() - 0.5) * shakeMag * 2;
        const sy = (Math.random() - 0.5) * shakeMag * 2;
        ctx.translate(sx, sy);
      }

      drawStadiumBackdrop(ctx, elapsedMs, decals, ambientFlash, ultDimAlpha);

      // Draw Motion-Blur Dash / Evade Afterimages
      for (const g of afterimages) {
        const fade = Math.max(0, 1 - g.lifeMs / g.maxLifeMs);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = g.alpha * fade;
        const grad = ctx.createRadialGradient(g.x, g.y - 34, 4, g.x, g.y - 34, 44);
        grad.addColorStop(0, g.color);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(g.x, g.y - 34, 44, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Depth-sort fighters by Y for authentic 2.5D layering
      const ordered = f1.y <= f2.y ? [f1, f2] : [f2, f1];
      const summonProgress = Math.min(1, elapsedMs / 250);
      for (const fighter of ordered) {
        const sp = fighter.side === 'p1' ? sprite1 : sprite2;
        const hudFallbackImg = fighter.side === 'p1' ? hudImgP1Ref.current : hudImgP2Ref.current;
        drawFighterSprite(ctx, sp, fighter.action, {
          x: fighter.x,
          y: fighter.y,
          facing: fighter.facing,
          elapsedMs,
          scale: 1.14,
          hitFlash: fighter.hitFlash,
          koProgress: fighter.koProgress,
          chargePulse: fighter.energy >= 100 ? 1 : 0,
          summonProgress,
          hudFallbackImg,
          accentColor: fighter.side === 'p1' ? '#38bdf8' : '#fb7185',
        });

        // Translucent Energy Guard Shield Bubble when blocking
        if (fighter.guardTimerMs > 0 && fighter.hp > 0) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const shieldGrad = ctx.createRadialGradient(
            fighter.x,
            fighter.y - 38,
            10,
            fighter.x,
            fighter.y - 38,
            56
          );
          shieldGrad.addColorStop(0, 'rgba(56, 189, 248, 0.08)');
          shieldGrad.addColorStop(0.7, 'rgba(56, 189, 248, 0.35)');
          shieldGrad.addColorStop(1, 'rgba(186, 230, 253, 0.85)');
          ctx.fillStyle = shieldGrad;
          ctx.strokeStyle = '#bae6fd';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(fighter.x, fighter.y - 38, 56, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }

      // Draw Projectiles with Elemental Trails
      for (const proj of projectiles) {
        const vis = getTypeVisual(proj.move.type);
        // Trail ribbon
        for (let t = 0; t < proj.trail.length; t += 1) {
          const pt = proj.trail[t];
          const frac = (t + 1) / proj.trail.length;
          ctx.save();
          ctx.globalAlpha = frac * 0.55;
          ctx.fillStyle = vis.glow;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, proj.radius * frac * 0.85, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        // Electric jagged arc overlay for Electric projectiles
        if (proj.move.type === 'electric' && proj.trail.length > 2) {
          ctx.save();
          ctx.strokeStyle = '#fef08a';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(proj.trail[0].x, proj.trail[0].y);
          for (const pt of proj.trail) {
            ctx.lineTo(pt.x + (Math.random() - 0.5) * 14, pt.y + (Math.random() - 0.5) * 14);
          }
          ctx.stroke();
          ctx.restore();
        }
        // Core Orb
        ctx.save();
        const orb = ctx.createRadialGradient(
          proj.x,
          proj.y,
          2,
          proj.x,
          proj.y,
          proj.radius * 1.4
        );
        orb.addColorStop(0, '#ffffff');
        orb.addColorStop(0.45, vis.glow);
        orb.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = orb;
        ctx.beginPath();
        ctx.arc(proj.x, proj.y, proj.radius * 1.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Draw Elemental VFX Particles
      for (const pt of particles) {
        ctx.save();
        ctx.translate(pt.x, pt.y);
        ctx.rotate(pt.rotation);
        ctx.globalAlpha = pt.alpha;
        if (pt.shape === 'ring') {
          ctx.strokeStyle = pt.color;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(0, 0, pt.size, 0, Math.PI * 2);
          ctx.stroke();
        } else if (pt.shape === 'star') {
          ctx.fillStyle = pt.color;
          ctx.beginPath();
          for (let s = 0; s < 8; s += 1) {
            const rad = s % 2 === 0 ? pt.size : pt.size * 0.35;
            const ang = (Math.PI * s) / 4;
            if (s === 0) ctx.moveTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
            else ctx.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
          }
          ctx.closePath();
          ctx.fill();
        } else if (pt.shape === 'bolt') {
          ctx.strokeStyle = pt.color;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(-pt.size, -pt.size * 0.5);
          ctx.lineTo(0, 0);
          ctx.lineTo(-pt.size * 0.4, pt.size * 0.4);
          ctx.lineTo(pt.size, pt.size);
          ctx.stroke();
        } else if (pt.shape === 'shard' || pt.shape === 'leaf') {
          ctx.fillStyle = pt.color;
          ctx.beginPath();
          ctx.moveTo(0, -pt.size);
          ctx.lineTo(pt.size * 0.55, 0);
          ctx.lineTo(0, pt.size);
          ctx.lineTo(-pt.size * 0.55, 0);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.fillStyle = pt.color;
          ctx.beginPath();
          ctx.arc(0, 0, pt.size, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Draw Floating Damage Popups
      for (const pop of popups) {
        const alpha = Math.max(0, 1 - pop.ageMs / pop.maxAgeMs);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.textAlign = 'center';
        ctx.font = `900 ${Math.round(24 * pop.scale)}px "Space Grotesk", system-ui, sans-serif`;
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(2, 6, 23, 0.9)';
        ctx.strokeText(pop.text, pop.x, pop.y);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, pop.x, pop.y);
        if (pop.subText) {
          ctx.font = '900 12px "Space Grotesk", system-ui, sans-serif';
          ctx.strokeText(pop.subText, pop.x, pop.y - 22);
          ctx.fillStyle = '#fde047';
          ctx.fillText(pop.subText, pop.x, pop.y - 22);
        }
        ctx.restore();
      }

      ctx.restore();

      // Throttle React HUD state sync (~20fps for ultra-smooth Canvas 60fps)
      hudSyncAccum += rawDt;
      if (hudSyncAccum >= 50 || roundFinished) {
        hudSyncAccum = 0;
        setHud({
          p1Hp: f1.hp,
          p1TrailHp: f1.trailHp,
          p1MaxHp: f1.maxHp,
          p1Energy: Math.round(f1.energy),
          p1Combo: f1.comboCount,
          p1Cooldowns: [...f1.cooldowns],
          p2Hp: f2.hp,
          p2TrailHp: f2.trailHp,
          p2MaxHp: f2.maxHp,
          p2Energy: Math.round(f2.energy),
          p2Combo: f2.comboCount,
          p2Cooldowns: [...f2.cooldowns],
          callout: callout ? { ...callout } : null,
          roundBanner: roundBanner ? { ...roundBanner } : null,
        });
      }

      rafId = window.requestAnimationFrame(step);
    };

    // Wait until both active fighters have a ready image (capped at 1200ms safety timeout)
    // before starting live combat ticks so zero blank/placeholder frames ever render
    const startLoop = () => {
      if (cancelled || loopStarted) return;
      loopStarted = true;
      lastTs = performance.now();
      rafId = window.requestAnimationFrame(step);
    };

    const safetyStartTimer = window.setTimeout(startLoop, 1250);
    const bothCachedReady = Boolean(sprite1?.ready && sprite2?.ready);
    if (bothCachedReady) {
      startLoop();
    } else {
      waitForFightersReady([curP1, curP2], 1200)
        .then(([s1, s2]) => {
          if (cancelled) return;
          if (s1) sprite1 = s1;
          if (s2) sprite2 = s2;
          startLoop();
        })
        .catch(() => startLoop());
    }

    return () => {
      cancelled = true;
      window.clearTimeout(cryTimer);
      window.clearTimeout(safetyStartTimer);
      window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      finisherRef.current = null;
      finisherSkipSignalRef.current = false;
      resetStagePresentationRef.current();
    };
  }, [activeRoundSig, roundIdx, roundPhase, isFinalResultsActive, replaySingleRound, battleSeed]);

  // Show Post-Battle Results Screen once all rounds finish (unless replaying a single round)
  if (finalResults && replaySingleRound === null) {
    return (
      <BattleResultsScreen
        results={finalResults}
        sourceMode={sourceMode}
        trainerHandle={trainerHandle}
        trainerLevel={trainerLevel}
        returnLabel={returnLabel}
        onReturnToSwitchMode={onReturnToSwitchMode || onBack}
        onReplayAll={() => {
          reportedRef.current = true;
          hasNavigatedToResultsRef.current = false;
          pendingMatchResultRef.current = null;
          triggeredKoKeysRef.current.clear();
          finisherRef.current = null;
          setFinisherView(null);
          resetStagePresentation();
          setFinalResults(null);
          setCompletedRounds([]);
          setScore({ p1: 0, p2: 0 });
          setRoundIdx(0);
          setPendingRoundRecord(null);
          setRoundPhase('intro');
          setReplaySingleRound(null);
        }}
        onReplayRound={(idx) => {
          triggeredKoKeysRef.current.delete(`${String(battleSeed || sourceMode)}:${idx}:ko`);
          finisherRef.current = null;
          setFinisherView(null);
          resetStagePresentation();
          setRoundIdx(idx);
          setPendingRoundRecord(null);
          setRoundPhase('intro');
          setReplaySingleRound(idx);
        }}
        onNewDraft={() => {
          if (onNewDraft) onNewDraft();
          else onNavigate?.(sourceMode === 'auction' ? 'auction-hub' : 'draft-hub');
        }}
        onBack={onBack}
        onExit={onExit}
        onNavigate={onNavigate}
      />
    );
  }

  const p1HpPct = Math.max(0, Math.min(100, (hud.p1Hp / Math.max(1, hud.p1MaxHp)) * 100));
  const p1TrailPct = Math.max(
    p1HpPct,
    Math.min(100, (hud.p1TrailHp / Math.max(1, hud.p1MaxHp)) * 100)
  );
  const p2HpPct = Math.max(0, Math.min(100, (hud.p2Hp / Math.max(1, hud.p2MaxHp)) * 100));
  const p2TrailPct = Math.max(
    p2HpPct,
    Math.min(100, (hud.p2TrailHp / Math.max(1, hud.p2MaxHp)) * 100)
  );

  const renderMoveDeck = (
    side: 'p1' | 'p2',
    moves: AutoBattleMove[],
    cooldowns: number[],
    energy: number
  ) => (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-2">
      {moves.map((mv, idx) => {
        const vis = getTypeVisual(mv.type);
        const rem = cooldowns[idx] || 0;
        const cdPct = mv.cooldownMs > 0 ? Math.min(100, (rem / mv.cooldownMs) * 100) : 0;
        const isUlt = mv.category === 'ultimate';
        const ultReady = isUlt && energy >= 100 && rem <= 0;

        return (
          <div
            key={`${side}-mv-${mv.id}`}
            className={`relative overflow-hidden rounded-xl bg-[#0b1222]/85 border px-2.5 py-2 transition-all ${
              ultReady
                ? 'border-amber-300 shadow-[0_0_18px_rgba(251,191,36,0.48)] animate-pulse'
                : 'border-white/12'
            }`}
          >
            {/* Cooldown Sweep Overlay */}
            {cdPct > 0 && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 bg-slate-950/65 transition-all"
                style={{ width: `${cdPct}%` }}
              />
            )}
            <div className="relative z-10 flex items-center justify-between gap-1">
              <span
                className="px-1.5 py-0.5 rounded text-[8px] font-black uppercase tracking-wider"
                style={{ backgroundColor: vis.bg, color: vis.text }}
              >
                {mv.type}
              </span>
              <span className="text-[8px] font-black uppercase text-slate-400">
                {isUlt ? (ultReady ? '★ READY' : 'ULT') : mv.category === 'special' ? 'SPEC' : 'FAST'}
              </span>
            </div>
            <div className="relative z-10 text-[11px] font-bold text-white truncate mt-1">
              {mv.name}
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <main
      data-testid="auto-battle-arena"
      className="relative min-h-dvh w-full flex-1 min-w-0 bg-transparent text-white overflow-x-hidden flex flex-col justify-between"
    >
      <div className="relative z-10 w-full max-w-[1440px] mx-auto px-3 sm:px-6 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] flex-1 flex flex-col gap-3">
        {/* TOP NAVIGATION & BATTLE CONTROLS BAR */}
        <header className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#0d1422]/70 backdrop-blur-md border border-white/15 px-3 sm:px-4 py-2 shadow-[0_8px_28px_rgba(0,0,0,0.45)]">
          {/* Left: Back & Exit Pills */}
          <div className="flex items-center gap-2">
            {onBack ? (
              <button
                type="button"
                onClick={() => {
                  playSound('click', { forceGesture: true });
                  onBack();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 px-3 py-1.5 min-h-[40px] text-xs font-bold text-slate-100 flex-shrink-0 whitespace-nowrap cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-cyan-300" />
                <span>{returnLabel || 'Back'}</span>
              </button>
            ) : (
              <BackButton
                fallbackRoute="draft-hub"
                label="Back"
                onNavigate={onNavigate}
                className="!rounded-xl !bg-white/[0.06] !border-white/15 !px-3 !py-1.5 !min-h-[40px] !text-xs !font-bold !flex-shrink-0 !whitespace-nowrap"
              />
            )}
            <button
              type="button"
              data-testid="auto-battle-exit-btn"
              onClick={() => {
                playSound('click', { forceGesture: true });
                if (onExit) onExit();
                else onNavigate?.('home');
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/[0.06] hover:border-rose-400/55 border border-white/15 px-3 py-1.5 min-h-[40px] text-xs font-bold text-slate-200 flex-shrink-0 whitespace-nowrap cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Exit</span>
            </button>
          </div>

          {/* Center: Round, Role & Live Score Tracker */}
          <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3">
            <span className="px-3 py-1 rounded-full bg-amber-400/15 border border-amber-400/50 text-[10px] sm:text-xs font-black uppercase tracking-wider text-amber-200 whitespace-nowrap">
              ROUND {roundIdx + 1}/{totalRounds} • {activeP1?.roleLabel || 'ACE'}
            </span>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-xl bg-[#070b14]/80 border border-white/15 font-mono-num text-xs font-black">
              <span className="text-cyan-300">P1 {score.p1}</span>
              <span className="text-slate-500">—</span>
              <span className="text-rose-300">{score.p2} P2</span>
            </div>
          </div>

          {/* Right: Pause, Speed, Skip Round, Sound */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              data-testid="auto-battle-pause-btn"
              onClick={() => setPaused((p) => !p)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[38px] rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-[11px] font-bold text-slate-100 cursor-pointer"
            >
              {paused ? <Play className="w-3.5 h-3.5 text-emerald-300" /> : <Pause className="w-3.5 h-3.5 text-amber-300" />}
              <span className="hidden sm:inline">{paused ? 'PLAY' : 'PAUSE'}</span>
            </button>

            <button
              type="button"
              data-testid="auto-battle-speed-btn"
              onClick={() => setSpeed((s) => (s === 1 ? 2 : 1))}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[38px] rounded-xl border text-[11px] font-black cursor-pointer ${
                speed === 2
                  ? 'bg-amber-400/20 border-amber-400/65 text-amber-200'
                  : 'bg-white/[0.06] border-white/15 text-slate-200'
              }`}
            >
              <FastForward className="w-3.5 h-3.5" />
              <span>{speed}x</span>
            </button>

            <button
              type="button"
              data-testid="auto-battle-skip-btn"
              onClick={() => {
                if (roundPhase === 'intro') {
                  setRoundPhase('fighting');
                } else if (roundPhase === 'round-result') {
                  handleRoundResultContinue();
                } else {
                  skipSignalRef.current = true;
                }
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[38px] rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-[11px] font-bold text-cyan-200 cursor-pointer"
            >
              <SkipForward className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">SKIP ROUND</span>
            </button>

            <button
              type="button"
              data-testid="auto-battle-skip-all-btn"
              onClick={handleSkipAllRounds}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[38px] rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-[11px] font-bold text-amber-200 cursor-pointer"
            >
              <ChevronsRight className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">SKIP ALL</span>
            </button>

            <AudioControls variant="compact" />
          </div>
        </header>

        {/* DUAL FIGHTER HP + ULTIMATE ENERGY HUD PLATES */}
        <section
          ref={hudPlatesRef}
          className="grid grid-cols-1 md:grid-cols-2 gap-3 transition-opacity duration-200"
        >
          {/* Player 1 Fighter HUD */}
          {activeP1 && (
            <div className="rounded-2xl bg-[#0d1422]/70 backdrop-blur-md border border-cyan-400/45 p-3 flex items-center gap-3 shadow-[0_8px_24px_rgba(0,0,0,0.4)]">
              <img
                ref={hudImgP1Ref}
                crossOrigin="anonymous"
                src={activeP1.artworkUrl}
                alt={activeP1.name}
                onError={(e) => {
                  const fallbackId = activeP1.baseSpeciesId || activeP1.pokemonId || 25;
                  const fallbackUrl = `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${fallbackId}.png`;
                  if (e.currentTarget.src !== fallbackUrl) {
                    e.currentTarget.src = fallbackUrl;
                  }
                }}
                className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-slate-950/70 border border-cyan-400/40 object-contain p-1 shrink-0"
              />
              <div className="flex-1 min-w-0 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-display text-sm sm:text-base font-black text-white truncate">
                      {activeP1.name}
                    </span>
                    <span
                      className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase"
                      style={{
                        backgroundColor: getTypeVisual(activeP1.primaryType).bg,
                        color: getTypeVisual(activeP1.primaryType).text,
                      }}
                    >
                      {activeP1.primaryType}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {hud.p1Combo >= 2 && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/65 text-[10px] font-black text-amber-200">
                        HITS {hud.p1Combo}
                      </span>
                    )}
                    <span className="font-mono-num text-xs font-black text-cyan-200">
                      {Math.round(p1HpPct)}%
                    </span>
                  </div>
                </div>

                {/* HP Bar with Delayed White Damage Trail */}
                <div className="relative h-3 rounded-full bg-slate-950/90 border border-white/10 overflow-hidden">
                  <div
                    className="absolute inset-y-0 left-0 bg-white/80 transition-all duration-300"
                    style={{ width: `${p1TrailPct}%` }}
                  />
                  <div
                    className={`absolute inset-y-0 left-0 transition-all duration-150 ${
                      p1HpPct > 50
                        ? 'bg-gradient-to-r from-emerald-400 to-cyan-400'
                        : p1HpPct > 22
                          ? 'bg-gradient-to-r from-amber-400 to-yellow-300'
                          : 'bg-gradient-to-r from-rose-500 to-red-400'
                    }`}
                    style={{ width: `${p1HpPct}%` }}
                  />
                </div>

                {/* Ultimate Energy Bar */}
                <div className="flex items-center gap-2">
                  <div className="flex-1 h-1.5 rounded-full bg-slate-950/90 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-150 ${
                        hud.p1Energy >= 100
                          ? 'bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.9)]'
                          : 'bg-gradient-to-r from-sky-400 to-amber-400'
                      }`}
                      style={{ width: `${hud.p1Energy}%` }}
                    />
                  </div>
                  <span className="font-mono-num text-[10px] font-black text-amber-300 w-10 text-right">
                    {hud.p1Energy}%
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Player 2 Fighter HUD */}
          {activeP2 && (
            <div className="rounded-2xl bg-[#0d1422]/70 backdrop-blur-md border border-rose-400/45 p-3 flex flex-row-reverse items-center gap-3 shadow-[0_8px_24px_rgba(0,0,0,0.4)]">
              <img
                ref={hudImgP2Ref}
                crossOrigin="anonymous"
                src={activeP2.artworkUrl}
                alt={activeP2.name}
                onError={(e) => {
                  const fallbackId = activeP2.baseSpeciesId || activeP2.pokemonId || 25;
                  const fallbackUrl = `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${fallbackId}.png`;
                  if (e.currentTarget.src !== fallbackUrl) {
                    e.currentTarget.src = fallbackUrl;
                  }
                }}
                className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-slate-950/70 border border-rose-400/40 object-contain p-1 shrink-0"
              />
              <div className="flex-1 min-w-0 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="font-mono-num text-xs font-black text-rose-200">
                      {Math.round(p2HpPct)}%
                    </span>
                    {hud.p2Combo >= 2 && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/65 text-[10px] font-black text-amber-200">
                        HITS {hud.p2Combo}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase"
                      style={{
                        backgroundColor: getTypeVisual(activeP2.primaryType).bg,
                        color: getTypeVisual(activeP2.primaryType).text,
                      }}
                    >
                      {activeP2.primaryType}
                    </span>
                    <span className="font-display text-sm sm:text-base font-black text-white truncate">
                      {activeP2.name}
                    </span>
                  </div>
                </div>

                {/* HP Bar with Delayed White Damage Trail */}
                <div className="relative h-3 rounded-full bg-slate-950/90 border border-white/10 overflow-hidden">
                  <div
                    className="absolute inset-y-0 right-0 bg-white/80 transition-all duration-300"
                    style={{ width: `${p2TrailPct}%` }}
                  />
                  <div
                    className={`absolute inset-y-0 right-0 transition-all duration-150 ${
                      p2HpPct > 50
                        ? 'bg-gradient-to-l from-rose-400 to-amber-400'
                        : p2HpPct > 22
                          ? 'bg-gradient-to-l from-amber-400 to-yellow-300'
                          : 'bg-gradient-to-l from-rose-600 to-red-400'
                    }`}
                    style={{ width: `${p2HpPct}%` }}
                  />
                </div>

                {/* Ultimate Energy Bar */}
                <div className="flex items-center gap-2">
                  <span className="font-mono-num text-[10px] font-black text-amber-300 w-10">
                    {hud.p2Energy}%
                  </span>
                  <div className="flex-1 h-1.5 rounded-full bg-slate-950/90 overflow-hidden">
                    <div
                      className={`h-full ml-auto rounded-full transition-all duration-150 ${
                        hud.p2Energy >= 100
                          ? 'bg-gradient-to-l from-amber-300 via-yellow-200 to-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.9)]'
                          : 'bg-gradient-to-l from-rose-400 to-amber-400'
                      }`}
                      style={{ width: `${hud.p2Energy}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* 2.5D HTML5 CANVAS ARENA STAGE OVER STADIUM BACKDROP */}
        <section
          data-testid="auto-battle-stadium-stage"
          className="relative w-full rounded-2xl overflow-hidden border border-white/15 bg-[#070b14] shadow-[0_16px_48px_rgba(0,0,0,0.65)] aspect-[16/10] sm:aspect-video max-h-[56vh]"
        >
          {/* GPU-Accelerated Camera Zoom / Pan / Shake Wrapper (transform updated via DOM ref) */}
          <div
            ref={stageTransformRef}
            data-testid="auto-battle-camera-stage"
            style={{
              backgroundImage: "url('/images/draft-stadium-bg.png')",
              willChange: 'transform',
            }}
            className="relative w-full h-full bg-cover bg-center transition-transform duration-75 ease-out"
          >
            {/* Subtle Contrast Scrim */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-black/20"
            />
            <canvas
              ref={canvasRef}
              data-testid="auto-battle-canvas"
              className="relative z-10 w-full h-full block"
            />
          </div>

          {/* Floating Attack Name Callout Banner (hidden during active K.O. finisher) */}
          {hud.callout && !finisherView && (
            <div
              data-testid="attack-callout-banner"
              className="pointer-events-none select-none absolute top-3 sm:top-5 inset-x-0 flex justify-center px-3 z-20"
            >
              <div
                className="px-4 sm:px-6 py-1.5 sm:py-2 rounded-xl backdrop-blur-md border-2 shadow-[0_10px_30px_rgba(0,0,0,0.6)] flex items-center gap-2"
                style={{
                  backgroundColor: 'rgba(13, 20, 34, 0.85)',
                  borderColor: getTypeVisual(hud.callout.type).glow,
                }}
              >
                {hud.callout.isUltimate ? (
                  <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
                ) : (
                  <Zap
                    className="w-4 h-4 shrink-0"
                    style={{ color: getTypeVisual(hud.callout.type).glow }}
                  />
                )}
                <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-slate-300">
                  {hud.callout.fighterName}
                </span>
                <span
                  className="font-display text-sm sm:text-xl font-black uppercase tracking-wider"
                  style={{ color: getTypeVisual(hud.callout.type).text }}
                >
                  {hud.callout.moveName}
                </span>
              </div>
            </div>
          )}

          {/* Red & Yellow Round Intro Battle Card (before every round) */}
          {roundPhase === 'intro' && activeP1 && activeP2 && (
            <RoundIntroOverlay
              roundNumber={roundIdx + 1}
              roleLabel={activeP1.roleLabel}
              player1Label={player1Name}
              player2Label={player2Name}
              fighter1={{
                pokemonId: activeP1.pokemonId,
                baseSpeciesId: activeP1.baseSpeciesId,
                name: activeP1.name,
                artworkUrl: activeP1.artworkUrl,
              }}
              fighter2={{
                pokemonId: activeP2.pokemonId,
                baseSpeciesId: activeP2.baseSpeciesId,
                name: activeP2.name,
                artworkUrl: activeP2.artworkUrl,
              }}
              speed={speed}
              muted={muted}
              onComplete={() => setRoundPhase('fighting')}
            />
          )}

          {/* Simple Round Won / Round Lost Overlay Card (between rounds) */}
          {roundPhase === 'round-result' && pendingRoundRecord && (
            <RoundResultCard
              roundNumber={pendingRoundRecord.roundIndex + 1}
              totalRounds={totalRounds}
              didWin={pendingRoundRecord.winner === viewerSide}
              player1Name={player1Name}
              player2Name={player2Name}
              p1PokemonName={
                viewerSide === 'p2' ? pendingRoundRecord.p2Name : pendingRoundRecord.p1Name
              }
              p1PokemonId={
                viewerSide === 'p2' ? pendingRoundRecord.p2Id : pendingRoundRecord.p1Id
              }
              p1ArtworkUrl={
                viewerSide === 'p2' ? pendingRoundRecord.p2Artwork : pendingRoundRecord.p1Artwork
              }
              p1HpPct={
                viewerSide === 'p2' ? pendingRoundRecord.p2HpPct : pendingRoundRecord.p1HpPct
              }
              p2PokemonName={
                viewerSide === 'p2' ? pendingRoundRecord.p1Name : pendingRoundRecord.p2Name
              }
              p1Score={pendingRoundRecord.scoreAfterP1}
              p2Score={pendingRoundRecord.scoreAfterP2}
              speed={speed}
              muted={muted}
              onContinue={handleRoundResultContinue}
            />
          )}

          {/* V2 "ULTRA CINEMA" SHARED K.O. FINISHER OVERLAY (PokéDraft & PokéAuction 1:1 Parity) */}
          {roundPhase === 'fighting' && finisherView && (
            <FinisherCinematicOverlay
              mode="auto-battle"
              cinematicMode={finisherView.mode}
              phase={finisherView.phase}
              isMatchEnd={finisherView.isMatchEnd}
              canSkip={finisherView.canSkip}
              isPaused={paused}
              reducedMotion={finisherView.reducedMotion}
              winnerName={finisherView.winner.name}
              winnerPokemonId={finisherView.winner.pokemonId}
              winnerBaseSpeciesId={finisherView.winner.baseSpeciesId}
              winnerArtworkUrl={finisherView.winner.artworkUrl}
              winnerHpPct={finisherView.winner.hpPct}
              loserName={finisherView.loser.name}
              finishingMoveName={finisherView.finishingMoveName}
              finishingMoveType={finisherView.finishingMoveType}
              scoreLabel={finisherView.scoreLabel}
              eyebrowLabel={finisherView.callout.eyebrow}
              calloutTag={finisherView.callout.subBadge}
              impactFlashActive={finisherView.impactFlashActive}
              recallProgress={finisherView.recallProgress}
              exitFadeProgress={finisherView.exitFadeProgress}
              isPlayerWinner={finisherView.isPlayerWinner}
              winnerSide={finisherView.winner.side}
              impactNormX={finisherView.impactNormX}
              impactNormY={finisherView.impactNormY}
              winnerNormX={finisherView.winner.normX}
              winnerNormY={finisherView.winner.normY}
              loserNormX={finisherView.loser.normX}
              loserNormY={finisherView.loser.normY}
              onSkip={() => {
                finisherSkipSignalRef.current = true;
              }}
            />
          )}
        </section>

        {/* BOTTOM 4-MOVE COOLDOWN BAR (BOTH FIGHTERS SIDE-BY-SIDE) */}
        <section
          ref={moveDeckRef}
          aria-label="Fighter Movesets"
          className="grid grid-cols-1 lg:grid-cols-2 gap-3 rounded-2xl bg-[#0d1422]/70 backdrop-blur-md border border-white/15 p-3 shadow-[0_8px_28px_rgba(0,0,0,0.45)] transition-opacity duration-200"
        >
          <div className="space-y-1.5">
            <div className="text-[10px] font-black uppercase tracking-wider text-cyan-300">
              {player1Name} • {activeP1?.name} MOVES
            </div>
            {renderMoveDeck('p1', p1Moves, hud.p1Cooldowns, hud.p1Energy)}
          </div>

          <div className="space-y-1.5">
            <div className="text-[10px] font-black uppercase tracking-wider text-rose-300 lg:text-right">
              {player2Name} • {activeP2?.name} MOVES
            </div>
            {renderMoveDeck('p2', p2Moves, hud.p2Cooldowns, hud.p2Energy)}
          </div>
        </section>
      </div>
    </main>
  );
}
