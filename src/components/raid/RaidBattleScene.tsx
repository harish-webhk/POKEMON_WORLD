import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  CheckCircle2,
  Coins,
  Eye,
  Flame,
  HeartPulse,
  Lock,
  LogOut,
  MessageSquare,
  RotateCcw,
  Shield,
  ShieldOff,
  Sparkles,
  Swords,
  Wind,
  Zap,
} from 'lucide-react';
import AudioControls from '../AudioControls.tsx';
import {
  MobileAnalogJoystick,
  MobileAttacksStatusStrip,
  MobileDiamondGamepad,
  MobileRotatePromptOverlay,
} from '../battle/MobileLandscapeBattleOverlay.tsx';
import FinisherCinematicOverlay from '../FinisherCinematicOverlay.tsx';
import {
  enterBattleMode,
  exitBattleMode,
  playPokemonCry,
  playSfx,
} from '../../lib/audioEngine.ts';
import {
  advanceUltraFinisherState,
  beginUltraFinisherSkip,
  createUltraFinisherState,
  getCinematicKoMode,
  type UltraFinisherState,
} from '../../lib/finisherCinematic.ts';
import { resolveTypeHex } from '../arena/trainerPokeballRig.ts';
import { resolveRaidBoss3DModel } from '../../three/pokemon3dRegistry.js';
import { createRaidStadium, type RaidStadium } from './raidStadium3D.ts';
import { createContactShadowMesh } from '../../three/arena3d/StadiumDepthKit.ts';
import { createArenaRenderChain, enableBloomLayer } from '../../lib/renderChain.ts';
import { RaidActorDirector } from './raidActors3D.ts';
import { RaidCombatVfxManager } from './raidCombatVfx3D.ts';
import { raidAudioEngine } from './raidAudioEngine.ts';
import {
  stepRaidCpuCompanion,
  type RaidCpuSlotConfig,
} from './raidAiCompanion.ts';
import {
  getMoveEffectivenessVsBoss,
  getRaidBoss,
  getRaidScalingForMode,
  RAID_MAX_REVIVES_PER_PLAYER,
  RAID_SHIELD_DURATION_SEC,
  RAID_SHIELD_STAGGER_SEC,
  RAID_SHIELD_THRESHOLDS,
  type RaidBossMoveSpec,
  type RaidTelegraphKind,
} from '../../data/raidBosses.ts';
import type {
  RaidParticipantBattleStats,
  RaidParticipantRecord,
  RaidPokemonSnapshot,
  RaidRoomRecord,
} from '../../services/raidService.ts';
import type { RaidBroadcastEventName } from '../../hooks/useRaidRoom.ts';

const ARENA_RADIUS = 17.5;
const PLAY_RADIUS = 16.2;
const BOSS_COLLISION_RADIUS = 4.2;
const DODGE_COOLDOWN_MS = 1400;
const DODGE_DURATION_MS = 280;
const DODGE_IFRAME_MS = 450;
const BOSS_SHRINK_DURATION_MS = 1650;
const PROTECT_DURATION_MS = 1000;
const PROTECT_COOLDOWN_MS = 10000;
const SWITCH_COOLDOWN_MS = 3000;
const SWITCH_IFRAME_MS = 600;
const INTRO_DURATION_MS = 2400;
const REVIVE_RING_RADIUS = 2.4;
const REVIVE_CHARGE_SEC = 2.5;
const REVIVE_GRACE_MS = 500;
const REVIVE_IFRAME_MS = 1200;
const CONE_CLEAVE_HALF_ANGLE = (68 * Math.PI) / 360; // 68° total wedge
const SYNC_BURST_GRACE_MS = 1200;
const SYNC_BURST_HASTE_MS = 6000;
const PING_COOLDOWN_MS = 2500;

type RaidPingKind = 'focus_shield' | 'need_revive' | 'sync_ready' | 'nice_dodge';

const RAID_PING_META: Readonly<Record<RaidPingKind, { key: string; label: string; shortLabel: string; colorClass: string }>> = Object.freeze({
  focus_shield: { key: '1', label: 'FOCUS SHIELD!', shortLabel: 'Shield', colorClass: 'border-amber-300/70 bg-amber-950/85 text-amber-100' },
  need_revive: { key: '2', label: 'NEED REVIVE!', shortLabel: 'Revive', colorClass: 'border-rose-400/70 bg-rose-950/85 text-rose-100' },
  sync_ready: { key: '3', label: 'SYNC READY!', shortLabel: 'Sync', colorClass: 'border-cyan-300/70 bg-cyan-950/85 text-cyan-100' },
  nice_dodge: { key: '4', label: 'NICE DODGE!', shortLabel: 'Dodge!', colorClass: 'border-emerald-300/70 bg-emerald-950/85 text-emerald-100' },
});

const TRAINER_JACKET_COLORS = [
  0x22d3ee, // P1 cyan
  0xfacc15, // P2 gold
  0x34d399, // P3 emerald
  0xf472b6, // P4 rose
  0xa78bfa, // P5 violet
  0xfb923c, // P6 orange
];

const ARENA_THEME_PALETTE: Record<
  string,
  { floor: number; ring: number; sky: number; fog: number; light: number }
> = {
  grass: { floor: 0x12352c, ring: 0x34d399, sky: 0x091628, fog: 0x0b1a2e, light: 0xfff3d6 },
  ruins: { floor: 0x2d2419, ring: 0xf59e0b, sky: 0x161224, fog: 0x1d1726, light: 0xfde68a },
  volcano: { floor: 0x2b1514, ring: 0xfb923c, sky: 0x1a0b12, fog: 0x220e14, light: 0xfdba74 },
  seaside: { floor: 0x0f273c, ring: 0x38bdf8, sky: 0x07192d, fog: 0x0a1e33, light: 0xe0f2fe },
  ice: { floor: 0x152d3e, ring: 0x67e8f9, sky: 0x0a1728, fog: 0x0e2036, light: 0xecfeff },
  forest: { floor: 0x0e2b24, ring: 0x10b981, sky: 0x07171c, fog: 0x091d22, light: 0xd1fae5 },
};

// Hoisted scratch math objects (ZERO allocations inside rAF)
const _vMove = new THREE.Vector3();
const _vDir = new THREE.Vector3();
const _vTarget = new THREE.Vector3();

interface FighterSimState {
  userId: string;
  isCpu: boolean;
  slotIndex: number;
  displayName: string;
  squad: RaidPokemonSnapshot[];
  activeIdx: number;
  hpBySlot: number[];
  x: number;
  z: number;
  targetX: number;
  targetZ: number;
  rotY: number;
  dodgeUntil: number;
  iframeUntil: number;
  dodgeCdUntil: number;
  dodgeDirX: number;
  dodgeDirZ: number;
  perfectBuffReady: boolean;
  protectUntil: number;
  protectCdUntil: number;
  switchCdUntil: number;
  moveCdUntil: [number, number, number, number];
  allFainted: boolean;
  damageDealt: number;
  perfectDodges: number;
  damageTaken: number;
  faintedCount: number;
  shieldDamage: number;
  teamRevives: number;
  timesRevived: number;
  syncBurstsTriggered: number;
  switchAnimTimer: number;
  perfectGhostUntil: number;
  perfectGhostX: number;
  perfectGhostZ: number;
}

type ShieldPhaseState = 'none' | 'charging_shield' | 'active' | 'broken_stagger' | 'wipe_blast';

interface ShieldSimState {
  state: ShieldPhaseState;
  phaseIndex: number; // 0 = none triggered, 1 = 60% phase, 2 = 30% phase
  hp: number;
  maxHp: number;
  endsAtMs: number;
  triggeredThresholds: Set<number>;
}

interface ReviveBeaconState {
  downedUserId: string;
  displayName: string;
  x: number;
  z: number;
  progress: number; // 0..1
  lastInsideAtMs: number;
  lastTickSfxAtMs: number;
  rescuersInRing: string[];
  meshGroup?: THREE.Group;
  progressMesh?: THREE.Mesh;
}

interface ActiveTelegraph {
  attackId: string;
  kind: RaidTelegraphKind;
  attackName: string;
  moveType: string;
  accentHex: string;
  warnMs: number;
  createdAt: number;
  fireAt: number;
  angle: number;
  targets: Array<{ x: number; z: number }>;
  detonated: boolean;
  expandedRadius: number;
  hitCheckedPlayers: Set<string>;
  meshGroup?: THREE.Group;
}

interface ActiveProjectile {
  id: string;
  ownerUserId: string;
  isLocal: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  life: number;
  colorHex: number;
  mesh: THREE.Mesh;
}

interface FloatingPopup {
  id: string;
  text: string;
  tone: 'super' | 'crit' | 'normal' | 'resist' | 'dodge' | 'boss';
  createdAt: number;
}

export type RaidBattlePhase = 'intro' | 'active' | 'shrinking' | 'victory' | 'defeat';

export interface RaidBattleCompletionPayload {
  raidRunId: string;
  outcome: 'victory' | 'defeat';
  bossRewardGranted: boolean;
  bossRemainingHp: number;
  bossMaxHp: number;
  defeatReason?: string;
  lastHitUserId: string | null;
  lastHitMoveName: string;
  lastHitMoveType: string;
  lastHitPokemonName: string;
  lastHitTrainerName: string;
  stats: RaidParticipantBattleStats[];
  durationSec: number;
}

interface RaidBattleSceneProps {
  room: RaidRoomRecord;
  participants: RaidParticipantRecord[];
  currentUserId: string;
  typeMatrix?: any;
  isEffectiveAuthority: boolean;
  connectionState: string;
  onlineUserIds: Set<string>;
  teammateFxMode: 'soft' | 'full';
  onToggleTeammateFx: () => void;
  sendBroadcast: (event: RaidBroadcastEventName, payload: Record<string, any>) => Promise<boolean>;
  registerBroadcastHandler: (fn: ((event: RaidBroadcastEventName, payload: any) => void) | null) => void;
  onBattleComplete: (payload: RaidBattleCompletionPayload) => void;
  onSendToSquad?: () => void;
  onReplayRaid?: () => void;
  onEditSquad?: () => void;
  onExit: () => void;
}

export default function RaidBattleScene({
  room,
  participants,
  currentUserId,
  typeMatrix,
  isEffectiveAuthority,
  connectionState,
  onlineUserIds,
  teammateFxMode,
  onToggleTeammateFx,
  sendBroadcast,
  registerBroadcastHandler,
  onBattleComplete,
  onSendToSquad,
  onReplayRaid,
  onEditSquad,
  onExit,
}: RaidBattleSceneProps) {
  const boss = useMemo(() => getRaidBoss(room.boss_id), [room.boss_id]);
  const scaling = useMemo(
    () =>
      getRaidScalingForMode(
        room.party_size || participants.length || 2,
        boss.baseTier,
        room.scale_mode || 'auto'
      ),
    [room.party_size, participants.length, boss.baseTier, room.scale_mode]
  );

  const mountRef = useRef<HTMLDivElement | null>(null);
  const keysRef = useRef<Record<string, boolean>>({});
  const joystickRef = useRef<{ active: boolean; dx: number; dz: number; originX: number; originY: number }>({
    active: false,
    dx: 0,
    dz: 0,
    originX: 0,
    originY: 0,
  });

  const [qualityMode, setQualityMode] = useState<'ultra' | 'low'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'low' : 'ultra'
  );
  const [confirmExitOpen, setConfirmExitOpen] = useState(false);
  const [raidPhase, setRaidPhase] = useState<RaidBattlePhase>('intro');
  const [introActive, setIntroActive] = useState(true);
  const [introCanSkip, setIntroCanSkip] = useState(false);
  const [finisherState, setFinisherState] = useState<UltraFinisherState | null>(null);
  const [endSummary, setEndSummary] = useState<{
    outcome: 'victory' | 'defeat';
    bossRemainingHp: number;
    bossMaxHp: number;
    defeatReason: string;
  } | null>(null);
  const [popups, setPopups] = useState<FloatingPopup[]>([]);
  const [pingDrawerOpen, setPingDrawerOpen] = useState(false);
  const [activePings, setActivePings] = useState<Array<{ id: string; senderName: string; kind: RaidPingKind; ts: number }>>([]);
  const [syncFlashActive, setSyncFlashActive] = useState(false);
  const pingCooldownBySenderRef = useRef<Map<string, number>>(new Map());
  const localPingCooldownRef = useRef(0);
  const seenSyncCastRef = useRef<Set<number>>(new Set());

  const reducedMotion = useMemo(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }, []);

  // HUD throttled snapshot state (updated at ~12 Hz via interval, NEVER inside rAF!)
  const [hud, setHud] = useState(() => ({
    bossHp: Number(room.boss_current_hp || room.boss_max_hp || scaling.bossMaxHp),
    bossMaxHp: Number(room.boss_max_hp || scaling.bossMaxHp),
    timeLeftSec: Number(room.timer_seconds || scaling.timerSeconds),
    enraged: false,
    shieldState: 'none' as ShieldPhaseState,
    shieldHp: 0,
    shieldMaxHp: scaling.shieldMaxHp,
    shieldTimeLeftSec: 0,
    syncGauge: 0,
    syncBanner: null as string | null,
    syncHasteActive: false,
    activeBanner: null as string | null,
    mySlotIdx: 0,
    mySquad: [] as Array<{
      displayName: string;
      artworkUrl: string;
      hp: number;
      maxHp: number;
      types: string[];
      moves: RaidPokemonSnapshot['moves'];
    }>,
    myMoveCdPct: [0, 0, 0, 0] as [number, number, number, number],
    dodgeCdPct: 0,
    protectCdPct: 0,
    switchCdPct: 0,
    perfectBuffReady: false,
    spectating: false,
    awaitingRevive: false,
    myRevivesUsed: 0,
    activeBeacons: [] as Array<{
      downedUserId: string;
      displayName: string;
      progressPct: number;
      distMeters: number;
      dirLabel: string;
    }>,
    teammates: [] as Array<{
      userId: string;
      displayName: string;
      isCpu: boolean;
      sprite: string;
      hpPct: number;
      aliveCount: number;
      allFainted: boolean;
      online: boolean;
    }>,
  }));

  // Authoritative simulation ref
  const simRef = useRef({
    startedAtMs: performance.now(),
    introDoneAtMs: performance.now() + INTRO_DURATION_MS,
    introSkipped: false,
    bossHp: Number(room.boss_current_hp || room.boss_max_hp || scaling.bossMaxHp),
    bossMaxHp: Number(room.boss_max_hp || scaling.bossMaxHp),
    timerSec: Number(room.timer_seconds || scaling.timerSeconds),
    enragedTriggered: false,
    bossHitFlashUntil: 0,
    hitstopUntil: 0,
    lastBossAttackAt: performance.now() + INTRO_DURATION_MS + 1800,
    bossAttackSeq: 0,
    lastTelegraphKind: '' as string,
    lastBossHpBroadcastAt: 0,
    lastCpuBatchBroadcastAt: 0,
    syncGauge: 0,
    syncReadyAnnounced: false,
    syncCastIndex: 0,
    syncBanner: null as string | null,
    syncBannerUntil: 0,
    syncHasteUntil: 0,
    cameraShake: 0,
    cameraFovPunch: 0,
    cameraDolly: 0,
    shakeDirX: 0,
    shakeDirZ: 0,
    shrinkStartedAtMs: 0,
    shrinkActive: false,
    ended: false,
    finisher: null as UltraFinisherState | null,
    pendingCompletion: null as RaidBattleCompletionPayload | null,
    completionDispatched: false,
    shield: {
      state: 'none' as ShieldPhaseState,
      phaseIndex: 0,
      hp: 0,
      maxHp: Math.round(
        Number(room.boss_max_hp || scaling.bossMaxHp) * 0.15
      ),
      endsAtMs: 0,
      triggeredThresholds: new Set<number>(),
    } as ShieldSimState,
    reviveBeacons: new Map<string, ReviveBeaconState>(),
    lastHitMeta: {
      userId: currentUserId,
      moveName: 'Sunsteel Strike',
      moveType: 'fire',
      pokemonName: 'Pokémon',
      trainerName: 'Trainer',
    },
    fighters: new Map<string, FighterSimState>(),
    telegraphs: [] as ActiveTelegraph[],
    projectiles: [] as ActiveProjectile[],
  });

  const authorityRef = useRef(isEffectiveAuthority);
  authorityRef.current = isEffectiveAuthority;
  const fxModeRef = useRef(teammateFxMode);
  fxModeRef.current = teammateFxMode;
  const onlineSetRef = useRef(onlineUserIds);
  onlineSetRef.current = onlineUserIds;
  const sendBroadcastRef = useRef(sendBroadcast);
  sendBroadcastRef.current = sendBroadcast;
  const onCompleteRef = useRef(onBattleComplete);
  onCompleteRef.current = onBattleComplete;
  const triggerHaptic = useCallback((pattern: number | number[]) => {
    try {
      if (!reducedMotion && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(pattern);
      }
    } catch {
      // Haptics unsupported on this browser
    }
  }, [reducedMotion]);

  const sceneHooksRef = useRef<{
    onPlayerAttack?: (opts: {
      userId: string;
      fromX: number;
      fromZ: number;
      colorHex: number;
      moveName?: string;
      moveType?: string;
      isPhysical: boolean;
      isHeavy: boolean;
      isCrit: boolean;
      isSoft: boolean;
      dmgText: string;
      dmgTone: 'super' | 'crit' | 'normal' | 'resist' | 'shield';
    }) => void;
    onPlayerDodge?: (userId: string, dirSign: number) => void;
    onBossRoar?: (kind: 'entrance' | 'phase' | 'signature') => void;
    onBossBlast?: (
      kind: RaidTelegraphKind,
      angle: number,
      targets: Array<{ x: number; z: number }>,
      colorHex: number,
      attackName?: string,
      moveType?: string
    ) => void;
    onVictoryDetonation?: () => void;
    onDefeatCallbackTrail?: (x: number, z: number) => void;
  }>({});

  const pushPopup = useCallback((text: string, tone: FloatingPopup['tone']) => {
    const id = `pop-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setPopups((prev) => [{ id, text, tone, createdAt: Date.now() }, ...prev].slice(0, 6));
    window.setTimeout(() => {
      setPopups((prev) => prev.filter((p) => p.id !== id));
    }, 950);
  }, []);

  // Lock battle BGM off for entire raid duration
  useEffect(() => {
    const lockId = `pokeraid:${room.id}`;
    enterBattleMode(lockId);
    return () => {
      exitBattleMode(lockId);
    };
  }, [room.id]);

  // Initialize fighters from real participants + explicit opt-in [CPU] companions (ONLY if ai_fill_enabled === true!)
  useEffect(() => {
    const sim = simRef.current;
    const cpuSlots: RaidCpuSlotConfig[] =
      room.ai_fill_enabled && Array.isArray(room.ai_slots_json)
        ? (room.ai_slots_json as RaidCpuSlotConfig[])
        : [];
    const totalCount = Math.max(1, participants.length + cpuSlots.length);

    participants.forEach((p, idx) => {
      if (sim.fighters.has(p.user_id)) return;
      const angle = (idx / totalCount) * Math.PI * 2 + Math.PI * 0.5;
      const startX = Math.cos(angle) * 11.2;
      const startZ = Math.sin(angle) * 11.2;
      const squad = Array.isArray(p.squad_json) && p.squad_json.length > 0
        ? p.squad_json
        : [
            {
              ownedId: `fallback-${p.user_id}`,
              speciesId: 6,
              pokemonId: 6,
              name: 'charizard',
              displayName: 'Charizard',
              isShiny: false,
              isFusion: false,
              level: 50,
              cp: 2100,
              maxHp: 780,
              types: ['fire', 'flying'],
              artworkUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/6.png',
              moves: [
                { id: 'm1', name: 'ember', display_name: 'Flame Charge', type_name: 'fire', damage_class: 'physical', power: 65, cooldownDurationMs: 1000, slotIndex: 0, keyHint: 'I' },
                { id: 'm2', name: 'flamethrower', display_name: 'Flamethrower', type_name: 'fire', damage_class: 'special', power: 95, cooldownDurationMs: 2400, slotIndex: 1, keyHint: 'J' },
                { id: 'm3', name: 'air-slash', display_name: 'Air Slash', type_name: 'flying', damage_class: 'special', power: 80, cooldownDurationMs: 3000, slotIndex: 2, keyHint: 'K' },
                { id: 'm4', name: 'blast-burn', display_name: 'Blast Burn', type_name: 'fire', damage_class: 'special', power: 145, cooldownDurationMs: 5500, slotIndex: 3, keyHint: 'L' },
              ],
            },
          ];

      sim.fighters.set(p.user_id, {
        userId: p.user_id,
        isCpu: false,
        slotIndex: p.slot_index ?? idx,
        displayName: p.display_name || `Trainer ${idx + 1}`,
        squad,
        activeIdx: 0,
        hpBySlot: squad.map((m) => Math.max(400, Number(m.maxHp || 750))),
        x: startX,
        z: startZ,
        targetX: startX,
        targetZ: startZ,
        rotY: Math.atan2(-startX, -startZ),
        dodgeUntil: 0,
        iframeUntil: 0,
        dodgeCdUntil: 0,
        dodgeDirX: 0,
        dodgeDirZ: 0,
        perfectBuffReady: false,
        protectUntil: 0,
        protectCdUntil: 0,
        switchCdUntil: 0,
        moveCdUntil: [0, 0, 0, 0],
        allFainted: false,
        damageDealt: 0,
        perfectDodges: 0,
        damageTaken: 0,
        faintedCount: 0,
        shieldDamage: 0,
        teamRevives: 0,
        timesRevived: 0,
        syncBurstsTriggered: 0,
        switchAnimTimer: 0,
        perfectGhostUntil: 0,
        perfectGhostX: startX,
        perfectGhostZ: startZ,
      });
    });

    cpuSlots.forEach((cpu, cIdx) => {
      const uid = cpu.cpuId || `cpu-slot-${cpu.slotIndex ?? cIdx}`;
      if (sim.fighters.has(uid)) return;
      const slotPos = participants.length + cIdx;
      const angle = (slotPos / totalCount) * Math.PI * 2 + Math.PI * 0.5;
      const startX = Math.cos(angle) * 10.2;
      const startZ = Math.sin(angle) * 10.2;
      const squad = Array.isArray(cpu.squad) && cpu.squad.length > 0 ? cpu.squad : [];
      if (squad.length === 0) return;

      sim.fighters.set(uid, {
        userId: uid,
        isCpu: true,
        slotIndex: Number(cpu.slotIndex ?? slotPos),
        displayName: cpu.displayName || `[CPU] Companion ${cIdx + 1}`,
        squad,
        activeIdx: 0,
        hpBySlot: squad.map((m) => Math.max(400, Number(m.maxHp || 720))),
        x: startX,
        z: startZ,
        targetX: startX,
        targetZ: startZ,
        rotY: Math.atan2(-startX, -startZ),
        dodgeUntil: 0,
        iframeUntil: 0,
        dodgeCdUntil: 0,
        dodgeDirX: 0,
        dodgeDirZ: 0,
        perfectBuffReady: false,
        protectUntil: 0,
        protectCdUntil: 0,
        switchCdUntil: 0,
        moveCdUntil: [0, 0, 0, 0],
        allFainted: false,
        damageDealt: 0,
        perfectDodges: 0,
        damageTaken: 0,
        faintedCount: 0,
        shieldDamage: 0,
        teamRevives: 0,
        timesRevived: 0,
        syncBurstsTriggered: 0,
        switchAnimTimer: 0,
        perfectGhostUntil: 0,
        perfectGhostX: startX,
        perfectGhostZ: startZ,
      });
    });
  }, [participants, room.ai_fill_enabled, room.ai_slots_json]);

  // Opening spectacle audio + staggered 0.11s wave Poké Ball throws + skip timer
  useEffect(() => {
    const timers: number[] = [];
    timers.push(window.setTimeout(() => setIntroCanSkip(true), 500));
    const throwCount = Math.min(6, Math.max(1, participants.length));
    for (let i = 0; i < throwCount; i += 1) {
      timers.push(window.setTimeout(() => playSfx('sfx-pokeball-throw'), i * 110));
    }
    timers.push(window.setTimeout(() => playSfx('sfx-pokeball-open'), 450));
    timers.push(
      window.setTimeout(() => {
        playSfx('sfx-raid-boss-spawn');
        if (sceneHooksRef.current.onBossRoar) {
          sceneHooksRef.current.onBossRoar('entrance');
        } else {
          raidAudioEngine.playBossRoar(boss.dexId, boss.speciesId, 'entrance');
        }
      }, 1050)
    );
    timers.push(
      window.setTimeout(() => {
        setIntroActive(false);
        setRaidPhase((p) => (p === 'intro' ? 'active' : p));
      }, INTRO_DURATION_MS)
    );

    return () => {
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, [boss.dexId, boss.speciesId, participants.length]);

  const finishRaidSequence = useCallback(
    (outcome: 'victory' | 'defeat', lastHit?: Partial<typeof simRef.current.lastHitMeta>) => {
      const sim = simRef.current;
      if (sim.ended) return;
      sim.ended = true;

      if (lastHit) {
        sim.lastHitMeta = { ...sim.lastHitMeta, ...lastHit };
      }

      const stats: RaidParticipantBattleStats[] = Array.from(sim.fighters.values()).map((f) => ({
        userId: f.userId,
        isCpu: f.isCpu,
        damageDealt: Math.round(f.damageDealt),
        perfectDodges: f.perfectDodges,
        damageTaken: Math.round(f.damageTaken),
        faintedCount: f.faintedCount,
        shieldDamage: Math.round(f.shieldDamage),
        teamRevives: f.teamRevives,
        timesRevived: f.timesRevived,
        syncBurstsTriggered: f.syncBurstsTriggered,
      }));

      const durationSec = Math.max(
        1,
        Math.round((performance.now() - sim.introDoneAtMs) / 1000)
      );

      const defeatReason =
        outcome === 'defeat'
          ? sim.timerSec <= 0
            ? 'RAID TIME EXPIRED'
            : 'ALL SQUAD POKÉMON FAINTED'
          : '';

      const completionPayload: RaidBattleCompletionPayload = {
        raidRunId: `${room.id}:${Math.round(sim.startedAtMs)}`,
        outcome,
        bossRewardGranted: outcome === 'victory',
        bossRemainingHp: outcome === 'victory' ? 0 : Math.round(sim.bossHp),
        bossMaxHp: Math.round(sim.bossMaxHp),
        defeatReason,
        lastHitUserId: outcome === 'victory' ? sim.lastHitMeta.userId : null,
        lastHitMoveName: sim.lastHitMeta.moveName,
        lastHitMoveType: sim.lastHitMeta.moveType,
        lastHitPokemonName: sim.lastHitMeta.pokemonName,
        lastHitTrainerName: sim.lastHitMeta.trainerName,
        stats,
        durationSec,
      };
      sim.pendingCompletion = completionPayload;

      setEndSummary({
        outcome,
        bossRemainingHp: completionPayload.bossRemainingHp,
        bossMaxHp: completionPayload.bossMaxHp,
        defeatReason: defeatReason || 'RAID TIME EXPIRED / SQUAD FAINTED',
      });

      // Immediately dispatch idempotent auto-grant / consolation persistence (NO catch screen!)
      if (!sim.completionDispatched) {
        sim.completionDispatched = true;
        onCompleteRef.current(completionPayload);
      }

      const isWin = outcome === 'victory';
      if (isWin) {
        setRaidPhase('shrinking');
        sim.shrinkActive = true;
        sim.shrinkStartedAtMs = performance.now();
        sim.cameraShake = 0.9;
        sim.cameraFovPunch = 6;
        sceneHooksRef.current.onVictoryDetonation?.();
        raidAudioEngine.playVictoryShrinkSequence();
        playSfx('sfx-slowmo-bass-drop');
        window.setTimeout(() => {
          playSfx('sfx-ko-drop');
          playPokemonCry(boss.dexId, 0.85, boss.speciesId, 0.86);
        }, 950);
        // Transition smoothly from 1.65s shrink vortex straight into the in-stadium Victory Modal!
        window.setTimeout(() => {
          playSfx('sfx-crowd-swell');
          playSfx('sfx-win-sting');
          setRaidPhase('victory');
        }, BOSS_SHRINK_DURATION_MS + 150);
      } else {
        setRaidPhase('defeat');
        const meNow = sim.fighters.get(currentUserId);
        if (meNow) {
          sceneHooksRef.current.onDefeatCallbackTrail?.(meNow.x, meNow.z);
        }
        playSfx('sfx-raid-ball-callback');
        playSfx('sfx-defeat-sting');
        playPokemonCry(boss.dexId, 0.9, boss.speciesId, 0.78);
      }
    },
    [boss, reducedMotion, room.id, room.party_size]
  );

  // Actions: Move Cast (I/J/K/L), Dodge (Space/Shift), Protect (H), Switch (Q / Slot click)
  const castMove = useCallback(
    (slotIdx: 0 | 1 | 2 | 3) => {
      const sim = simRef.current;
      const now = performance.now();
      if (sim.ended || now < sim.introDoneAtMs) return;
      const me = sim.fighters.get(currentUserId);
      if (!me || me.allFainted) return;
      if (now < me.moveCdUntil[slotIdx]) return;

      const activeMon = me.squad[me.activeIdx];
      const move = activeMon?.moves?.[slotIdx];
      if (!move) return;

      const hasteMult = now < sim.syncHasteUntil ? 0.8 : 1.0; // +20% cooldown haste during Sync Burst aura
      me.moveCdUntil[slotIdx] = now + Math.max(550, Math.round(Number(move.cooldownDurationMs || 1500) * hasteMult));
      const eff = getMoveEffectivenessVsBoss(move.type_name, boss, typeMatrix);
      const isCrit = Math.random() < 0.1;
      const hadPerfectBuff = me.perfectBuffReady;
      const buffMult = hadPerfectBuff ? 1.25 : 1.0;
      if (me.perfectBuffReady) me.perfectBuffReady = false;

      const cpFactor = 0.85 + Math.min(0.65, Number(activeMon.cp || 1200) / 3600);
      const baseDmg = Math.max(45, Number(move.power || 75) * 1.65 * cpFactor);
      const rawDmg = Math.max(
        18,
        Math.round(baseDmg * Math.max(0.25, eff) * (isCrit ? 1.4 : 1.0) * buffMult)
      );

      // Shield Phase & Stagger Multipliers
      const shieldActive = sim.shield.state === 'active';
      const staggerActive = sim.shield.state === 'broken_stagger';
      const dmg = shieldActive
        ? Math.max(10, Math.round(rawDmg * 0.25)) // 25% chip to main HP while shielded
        : staggerActive
          ? Math.round(rawDmg * 1.5) // 1.5× bonus damage during 4s stagger
          : rawDmg;

      let shieldDmg = 0;
      if (shieldActive) {
        const shieldEffMult = eff >= 2 ? 2.2 : eff < 1 ? 0.5 : 1.0;
        const dodgeShieldMult = hadPerfectBuff ? 1.25 : 1.0;
        shieldDmg = Math.max(20, Math.round(baseDmg * shieldEffMult * dodgeShieldMult));
        me.shieldDamage += shieldDmg;
      }

      const isHeavyMove = slotIdx >= 2 || Number(move.power || 75) >= 95;
      const isPhysicalMove = move.damage_class === 'physical';
      playSfx(slotIdx === 0 ? 'sfx-move-slash' : 'sfx-move-elemental');
      raidAudioEngine.playMoveCast(move.type_name, isHeavyMove);
      window.setTimeout(() => {
        raidAudioEngine.playImpactExplosion({
          heavy: isHeavyMove,
          crit: isCrit || eff >= 2,
          pan: Math.max(-0.6, Math.min(0.6, me.x / ARENA_RADIUS)),
        });
      }, 150);

      // Visual feedback + 3D floating damage popup + camera punch/shake
      let dmg3DText = `-${dmg} HP`;
      let dmg3DTone: 'super' | 'crit' | 'normal' | 'resist' | 'shield' = 'normal';
      if (shieldActive) {
        dmg3DTone = 'shield';
        if (eff >= 2) {
          pushPopup(`BREAK -${shieldDmg} • 2.2×!`, 'super');
          dmg3DText = `-${shieldDmg} BREAK!`;
        } else {
          pushPopup(`SHIELD -${shieldDmg}`, 'normal');
          dmg3DText = `-${shieldDmg} SHIELD`;
        }
      } else if (staggerActive) {
        pushPopup(`-${dmg} • 1.5× STAGGER!`, 'crit');
        dmg3DText = `-${dmg} HP CRIT`;
        dmg3DTone = 'crit';
      } else if (eff >= 2) {
        pushPopup(`-${dmg} • 2× SUPER EFFECTIVE!`, 'super');
        dmg3DText = `-${dmg} HP 2×`;
        dmg3DTone = 'super';
      } else if (isCrit) {
        pushPopup(`-${dmg} • CRITICAL!`, 'crit');
        dmg3DText = `-${dmg} HP CRIT`;
        dmg3DTone = 'crit';
      } else if (eff < 1) {
        pushPopup(`-${dmg} • 0.5×`, 'resist');
        dmg3DTone = 'resist';
      } else {
        pushPopup(`-${dmg}`, 'normal');
      }

      sim.bossHitFlashUntil = now + 55;
      if (isHeavyMove || isCrit || eff >= 2) {
        const len = Math.hypot(me.x, me.z) || 1;
        sim.shakeDirX = -me.x / len;
        sim.shakeDirZ = -me.z / len;
        sim.cameraShake = Math.max(sim.cameraShake, isCrit ? 0.56 : isHeavyMove ? 0.38 : 0.24);
        if (slotIdx === 3 || isCrit) {
          sim.cameraFovPunch = Math.max(sim.cameraFovPunch, isCrit ? 5.2 : 4.2);
          sim.hitstopUntil = Math.max(sim.hitstopUntil, now + (isCrit ? 62 : 48));
          triggerHaptic(isCrit ? [26, 16, 36] : 20);
        }
      }
      me.damageDealt += dmg;

      const colorHex = resolveTypeHex(move.type_name);
      sceneHooksRef.current.onPlayerAttack?.({
        userId: currentUserId,
        fromX: me.x,
        fromZ: me.z,
        colorHex,
        moveName: move.display_name,
        moveType: move.type_name,
        isPhysical: isPhysicalMove,
        isHeavy: isHeavyMove,
        isCrit: isCrit || eff >= 2,
        isSoft: false,
        dmgText: dmg3DText,
        dmgTone: dmg3DTone,
      });

      // Spawn projectile toward boss
      const dx = -me.x;
      const dz = -me.z;
      const dist = Math.hypot(dx, dz) || 1;
      sim.projectiles.push({
        id: `p-${now}-${Math.random()}`,
        ownerUserId: currentUserId,
        isLocal: true,
        x: me.x,
        y: 1.4,
        z: me.z,
        vx: (dx / dist) * 26,
        vz: (dz / dist) * 26,
        life: Math.min(0.75, dist / 26),
        colorHex,
        mesh: null as any,
      });

      void sendBroadcastRef.current('move_cast', {
        u: currentUserId,
        s: slotIdx,
        t: move.type_name,
        n: move.display_name,
        x: Number(me.x.toFixed(2)),
        z: Number(me.z.toFixed(2)),
      });

      if (authorityRef.current) {
        // Charge Team Sync Burst Gauge (+1.2% normal, +2.4% super-effective, +1.8% extra on shield hit)
        const syncDelta = (eff >= 2 ? 2.4 : 1.2) + (shieldActive ? 1.8 : 0);
        const prevGauge = sim.syncGauge;
        sim.syncGauge = Math.min(100, sim.syncGauge + syncDelta);
        if (prevGauge < 100 && sim.syncGauge >= 100 && !sim.syncReadyAnnounced) {
          sim.syncReadyAnnounced = true;
          playSfx('sfx-raid-sync-ready');
          pushPopup('SYNC BURST READY! [E]', 'dodge');
        }
        void sendBroadcastRef.current('sync_burst_gauge', { g: Math.round(sim.syncGauge) });

        if (shieldActive && shieldDmg > 0) {
          sim.shield.hp = Math.max(0, sim.shield.hp - shieldDmg);
          if (sim.shield.hp <= 0) {
            sim.shield.state = 'broken_stagger';
            sim.shield.endsAtMs = now + RAID_SHIELD_STAGGER_SEC * 1000;
            sim.hitstopUntil = now + 60; // single 60ms micro-hitstop (no strobe)
            playSfx('sfx-raid-shield-break');
            pushPopup('SHIELD BROKEN! • 1.5× DAMAGE', 'super');
            void sendBroadcastRef.current('shield_state', {
              st: 'broken_stagger',
              hp: 0,
              max: sim.shield.maxHp,
              remMs: Math.round(RAID_SHIELD_STAGGER_SEC * 1000),
              ph: sim.shield.phaseIndex,
            });
          }
        }
        sim.bossHp = Math.max(0, sim.bossHp - dmg);
        if (sim.bossHp <= 0) {
          const hitMeta = {
            userId: currentUserId,
            moveName: move.display_name,
            moveType: move.type_name,
            pokemonName: activeMon.displayName,
            trainerName: me.displayName,
          };
          void sendBroadcastRef.current('raid_end', { o: 'victory', lh: hitMeta });
          finishRaidSequence('victory', hitMeta);
        }
      } else {
        void sendBroadcastRef.current('hit_claim', {
          u: currentUserId,
          d: dmg,
          sd: shieldDmg,
          mn: move.display_name,
          mt: move.type_name,
          pn: activeMon.displayName,
          tn: me.displayName,
        });
      }
    },
    [boss, currentUserId, finishRaidSequence, pushPopup, typeMatrix]
  );

  const triggerDodge = useCallback(() => {
    const sim = simRef.current;
    const now = performance.now();
    if (sim.ended || now < sim.introDoneAtMs) return;
    const me = sim.fighters.get(currentUserId);
    if (!me || me.allFainted || now < me.dodgeCdUntil) return;

    let dx = 0;
    let dz = 0;
    if (keysRef.current.KeyW || keysRef.current.ArrowUp) dz -= 1;
    if (keysRef.current.KeyS || keysRef.current.ArrowDown) dz += 1;
    if (keysRef.current.KeyA || keysRef.current.ArrowLeft) dx -= 1;
    if (keysRef.current.KeyD || keysRef.current.ArrowRight) dx += 1;
    if (joystickRef.current.active) {
      dx += joystickRef.current.dx;
      dz += joystickRef.current.dz;
    }

    // If stationary, dash sideways tangentially around Solgaleo
    if (Math.hypot(dx, dz) < 0.1) {
      const len = Math.hypot(me.x, me.z) || 1;
      dx = -me.z / len;
      dz = me.x / len;
    } else {
      const len = Math.hypot(dx, dz);
      dx /= len;
      dz /= len;
    }

    me.dodgeDirX = dx;
    me.dodgeDirZ = dz;
    me.dodgeUntil = now + DODGE_DURATION_MS;
    me.iframeUntil = now + DODGE_IFRAME_MS;
    me.dodgeCdUntil = now + DODGE_COOLDOWN_MS;
    playSfx('sfx-raid-dodge');
    raidAudioEngine.playDodgeWhoosh();
    sceneHooksRef.current.onPlayerDodge?.(currentUserId, dx >= 0 ? 1 : -1);

    // Check Perfect Dodge v2 (<= 250ms before an active telegraph fires)
    const isPerfect = sim.telegraphs.some(
      (tg) => !tg.detonated && tg.fireAt - now <= 250 && tg.fireAt - now >= -40
    );
    if (isPerfect) {
      me.perfectDodges += 1;
      me.perfectBuffReady = true;
      me.dodgeCdUntil = now + Math.round(DODGE_COOLDOWN_MS * 0.6); // 40% refund
      me.perfectGhostX = me.x;
      me.perfectGhostZ = me.z;
      me.perfectGhostUntil = now + 140; // local-only 140ms ghost afterimage (never slows network/boss)
      playSfx('sfx-raid-perfect-dodge');
      pushPopup('PERFECT DODGE! +25% & ×1.25 SHIELD', 'dodge');
      if (authorityRef.current) {
        const prevG = sim.syncGauge;
        sim.syncGauge = Math.min(100, sim.syncGauge + 6.5);
        if (prevG < 100 && sim.syncGauge >= 100 && !sim.syncReadyAnnounced) {
          sim.syncReadyAnnounced = true;
          playSfx('sfx-raid-sync-ready');
        }
        void sendBroadcastRef.current('sync_burst_gauge', { g: Math.round(sim.syncGauge) });
      }
      void sendBroadcastRef.current('perfect_dodge', { u: currentUserId });
    } else {
      void sendBroadcastRef.current('dodge', { u: currentUserId, dx: Number(dx.toFixed(2)), dz: Number(dz.toFixed(2)) });
    }
  }, [currentUserId, pushPopup]);

  const triggerProtect = useCallback(() => {
    const sim = simRef.current;
    const now = performance.now();
    if (sim.ended || now < sim.introDoneAtMs) return;
    const me = sim.fighters.get(currentUserId);
    if (!me || me.allFainted || now < me.protectCdUntil) return;

    me.protectUntil = now + PROTECT_DURATION_MS;
    me.protectCdUntil = now + PROTECT_COOLDOWN_MS;
    playSfx('sfx-guard-clash');
    raidAudioEngine.playProtectBarrier(false);
    void sendBroadcastRef.current('protect', { u: currentUserId });
  }, [currentUserId]);

  const switchPokemon = useCallback(
    (explicitSlot?: number) => {
      const sim = simRef.current;
      const now = performance.now();
      if (sim.ended || now < sim.introDoneAtMs) return;
      const me = sim.fighters.get(currentUserId);
      if (!me || me.allFainted) return;
      if (explicitSlot === undefined && now < me.switchCdUntil) return;
      if (explicitSlot !== undefined && (explicitSlot === me.activeIdx || now < me.switchCdUntil)) return;

      let nextIdx = -1;
      if (explicitSlot !== undefined) {
        if (me.hpBySlot[explicitSlot] > 0) nextIdx = explicitSlot;
      } else {
        for (let step = 1; step < me.squad.length; step += 1) {
          const cand = (me.activeIdx + step) % me.squad.length;
          if (me.hpBySlot[cand] > 0) {
            nextIdx = cand;
            break;
          }
        }
      }
      if (nextIdx < 0) return;

      me.activeIdx = nextIdx;
      me.switchCdUntil = now + SWITCH_COOLDOWN_MS;
      me.iframeUntil = Math.max(me.iframeUntil, now + SWITCH_IFRAME_MS);
      me.switchAnimTimer = 0.55;

      playSfx('sfx-pokeball-recall');
      window.setTimeout(() => playSfx('sfx-pokeball-throw'), 100);
      window.setTimeout(() => {
        playSfx('sfx-pokeball-open');
        const nextMon = me.squad[nextIdx];
        if (nextMon) playPokemonCry(nextMon.pokemonId, 0.85, nextMon.speciesId, 1.0);
      }, 260);

      void sendBroadcastRef.current('switch_mon', { u: currentUserId, i: nextIdx });
    },
    [currentUserId]
  );

  const executeSyncBurst = useCallback(
    (castIndex: number, triggerUserId: string, triggerName: string) => {
      const sim = simRef.current;
      const now = performance.now();
      if (sim.ended || seenSyncCastRef.current.has(castIndex)) return;
      seenSyncCastRef.current.add(castIndex);

      sim.syncGauge = 0;
      sim.syncReadyAnnounced = false;
      sim.syncBanner = `SYNC BURST! • ${triggerName.toUpperCase()}`;
      sim.syncBannerUntil = now + 2400;
      sim.syncHasteUntil = now + SYNC_BURST_HASTE_MS;

      // 1.2s team-wide invulnerability grace + convergent cyan-gold prism beams from all alive fighters
      sim.fighters.forEach((f) => {
        if (f.allFainted) return;
        f.iframeUntil = Math.max(f.iframeUntil, now + SYNC_BURST_GRACE_MS);
        if (f.userId === triggerUserId) {
          f.syncBurstsTriggered += 1;
        }
        const dx = -f.x;
        const dz = -f.z;
        const dist = Math.hypot(dx, dz) || 1;
        sim.projectiles.push({
          id: `sync-${castIndex}-${f.userId}`,
          ownerUserId: f.userId,
          isLocal: true,
          x: f.x,
          y: 1.6,
          z: f.z,
          vx: (dx / dist) * 24,
          vz: (dz / dist) * 24,
          life: Math.min(0.85, dist / 24),
          colorHex: 0x38bdf8,
          mesh: null as any,
        });
      });

      playSfx('sfx-raid-sync-fire');
      pushPopup('TEAM SYNC BURST! +20% HASTE', 'super');

      // Single brief non-strobing flash <= 65ms (strictly skipped under prefers-reduced-motion)
      if (!reducedMotion) {
        setSyncFlashActive(true);
        window.setTimeout(() => setSyncFlashActive(false), 60);
      }

      // Authoritative payoff: ~48% shield shred if active + ~7% boss max HP burst
      if (authorityRef.current) {
        if (sim.shield.state === 'active') {
          const shred = Math.round(sim.shield.maxHp * 0.48);
          sim.shield.hp = Math.max(0, sim.shield.hp - shred);
          const trigF = sim.fighters.get(triggerUserId);
          if (trigF) trigF.shieldDamage += shred;
          if (sim.shield.hp <= 0) {
            sim.shield.state = 'broken_stagger';
            sim.shield.endsAtMs = now + RAID_SHIELD_STAGGER_SEC * 1000;
            sim.hitstopUntil = now + 60;
            playSfx('sfx-raid-shield-break');
            pushPopup('SHIELD SHATTERED BY SYNC BURST!', 'super');
            void sendBroadcastRef.current('shield_state', {
              st: 'broken_stagger',
              hp: 0,
              max: sim.shield.maxHp,
              remMs: Math.round(RAID_SHIELD_STAGGER_SEC * 1000),
              ph: sim.shield.phaseIndex,
            });
          }
        }
        const burstDmg = Math.max(120, Math.round(sim.bossMaxHp * 0.07));
        const trigF = sim.fighters.get(triggerUserId);
        if (trigF) trigF.damageDealt += burstDmg;
        sim.bossHp = Math.max(0, sim.bossHp - burstDmg);
        sim.bossHitFlashUntil = now + 60;
        if (sim.bossHp <= 0) {
          const hitMeta = {
            userId: triggerUserId,
            moveName: 'Team Sync Burst',
            moveType: 'psychic',
            pokemonName: trigF?.squad[trigF.activeIdx]?.displayName || 'Team Squad',
            trainerName: triggerName,
          };
          void sendBroadcastRef.current('raid_end', { o: 'victory', lh: hitMeta });
          finishRaidSequence('victory', hitMeta);
        }
      }
    },
    [finishRaidSequence, pushPopup, reducedMotion]
  );

  const triggerSyncBurst = useCallback(() => {
    const sim = simRef.current;
    const now = performance.now();
    if (sim.ended || sim.finisher || now < sim.introDoneAtMs) return;
    const me = sim.fighters.get(currentUserId);
    if (!me || me.allFainted || sim.syncGauge < 100) return;

    if (authorityRef.current) {
      sim.syncCastIndex += 1;
      const castIdx = sim.syncCastIndex;
      void sendBroadcastRef.current('sync_burst_fire', {
        ci: castIdx,
        u: currentUserId,
        n: me.displayName,
      });
      executeSyncBurst(castIdx, currentUserId, me.displayName);
    } else {
      void sendBroadcastRef.current('sync_burst_request', {
        u: currentUserId,
        n: me.displayName,
      });
    }
  }, [currentUserId, executeSyncBurst]);

  const receiveQuickPing = useCallback((senderId: string, senderName: string, kind: RaidPingKind) => {
    const now = Date.now();
    const last = pingCooldownBySenderRef.current.get(senderId) || 0;
    if (now - last < PING_COOLDOWN_MS) return;
    pingCooldownBySenderRef.current.set(senderId, now);
    playSfx('sfx-raid-ping');
    const id = `ping-${senderId}-${now}`;
    setActivePings((prev) => [{ id, senderName, kind, ts: now }, ...prev].slice(0, 4));
    window.setTimeout(() => {
      setActivePings((prev) => prev.filter((p) => p.id !== id));
    }, 2600);
  }, []);

  const sendQuickPing = useCallback(
    (kind: RaidPingKind) => {
      const now = Date.now();
      if (now - localPingCooldownRef.current < PING_COOLDOWN_MS) return;
      localPingCooldownRef.current = now;
      const me = simRef.current.fighters.get(currentUserId);
      const name = me?.displayName || 'Trainer';
      receiveQuickPing(currentUserId, name, kind);
      setPingDrawerOpen(false);
      void sendBroadcastRef.current('raid_ping', {
        u: currentUserId,
        n: name,
        k: kind,
      });
    },
    [currentUserId, receiveQuickPing]
  );

  // Register Realtime broadcast handler
  useEffect(() => {
    registerBroadcastHandler((event, payload) => {
      const sim = simRef.current;
      const now = performance.now();
      if (!payload) return;

      if (event === 'pos' && payload.u && payload.u !== currentUserId) {
        const f = sim.fighters.get(payload.u);
        if (f) {
          f.targetX = Number(payload.x || 0);
          f.targetZ = Number(payload.z || 0);
          if (typeof payload.r === 'number') f.rotY = payload.r;
        }
      } else if (event === 'move_cast' && payload.u && payload.u !== currentUserId) {
        const sx = Number(payload.x || 0);
        const sz = Number(payload.z || 0);
        const dist = Math.hypot(sx, sz) || 1;
        sim.projectiles.push({
          id: `rem-${now}-${Math.random()}`,
          ownerUserId: payload.u,
          isLocal: false,
          x: sx,
          y: 1.4,
          z: sz,
          vx: (-sx / dist) * 26,
          vz: (-sz / dist) * 26,
          life: Math.min(0.75, dist / 26),
          colorHex: resolveTypeHex(payload.t),
          mesh: null as any,
        });
      } else if (event === 'switch_mon' && payload.u && payload.u !== currentUserId) {
        const f = sim.fighters.get(payload.u);
        if (f && Number.isInteger(payload.i) && payload.i >= 0 && payload.i < f.squad.length) {
          f.activeIdx = payload.i;
          f.switchAnimTimer = 0.55;
        }
      } else if (event === 'player_hp' && payload.u && payload.u !== currentUserId) {
        const f = sim.fighters.get(payload.u);
        if (f && Array.isArray(payload.hp)) {
          f.hpBySlot = payload.hp.map((v: any) => Math.max(0, Number(v || 0)));
          f.allFainted = Boolean(payload.af);
        }
      } else if (event === 'hit_claim' && authorityRef.current && !sim.ended) {
        const f = sim.fighters.get(payload.u);
        // Server/Host sanity clamp against impossible burst values
        const clampedDmg = Math.max(10, Math.min(1150, Number(payload.d || 0)));
        const clampedShieldDmg = Math.max(0, Math.min(1400, Number(payload.sd || 0)));
        if (f) {
          f.damageDealt += clampedDmg;
          if (clampedShieldDmg > 0) f.shieldDamage += clampedShieldDmg;
        }
        if (sim.shield.state === 'active' && clampedShieldDmg > 0) {
          sim.shield.hp = Math.max(0, sim.shield.hp - clampedShieldDmg);
          if (sim.shield.hp <= 0) {
            sim.shield.state = 'broken_stagger';
            sim.shield.endsAtMs = now + RAID_SHIELD_STAGGER_SEC * 1000;
            sim.hitstopUntil = now + 60;
            playSfx('sfx-raid-shield-break');
            pushPopup('SHIELD BROKEN! • 1.5× DAMAGE', 'super');
            void sendBroadcastRef.current('shield_state', {
              st: 'broken_stagger',
              hp: 0,
              max: sim.shield.maxHp,
              remMs: Math.round(RAID_SHIELD_STAGGER_SEC * 1000),
              ph: sim.shield.phaseIndex,
            });
          }
        }
        sim.bossHp = Math.max(0, sim.bossHp - clampedDmg);
        sim.bossHitFlashUntil = now + 45;
        if (sim.bossHp <= 0) {
          const hitMeta = {
            userId: String(payload.u || currentUserId),
            moveName: String(payload.mn || 'Signature Move'),
            moveType: String(payload.mt || 'normal'),
            pokemonName: String(payload.pn || 'Pokémon'),
            trainerName: String(payload.tn || 'Trainer'),
          };
          void sendBroadcastRef.current('raid_end', { o: 'victory', lh: hitMeta });
          finishRaidSequence('victory', hitMeta);
        }
      } else if (event === 'boss_hp' && !authorityRef.current && !sim.ended) {
        if (typeof payload.hp === 'number') {
          sim.bossHp = Math.max(0, Math.min(sim.bossMaxHp, payload.hp));
        }
        if (typeof payload.t === 'number') {
          sim.timerSec = Math.max(0, payload.t);
        }
        if (typeof payload.shp === 'number' && sim.shield.state === 'active') {
          sim.shield.hp = Math.max(0, payload.shp);
        }
      } else if (event === 'shield_state' && !authorityRef.current && !sim.ended) {
        const nextSt = (payload.st || 'none') as ShieldPhaseState;
        const prevSt = sim.shield.state;
        sim.shield.state = nextSt;
        sim.shield.hp = Math.max(0, Number(payload.hp ?? sim.shield.hp));
        sim.shield.maxHp = Math.max(100, Number(payload.max ?? sim.shield.maxHp));
        sim.shield.phaseIndex = Number(payload.ph ?? sim.shield.phaseIndex);
        sim.shield.endsAtMs = now + Math.max(0, Number(payload.remMs || 0));
        if (nextSt === 'active' && prevSt !== 'active') {
          playSfx('sfx-raid-shield-up');
          pushPopup('BOSS SHIELD UP! BREAK IT!', 'boss');
        } else if (nextSt === 'broken_stagger' && prevSt !== 'broken_stagger') {
          playSfx('sfx-raid-shield-break');
          pushPopup('SHIELD BROKEN! • 1.5× DAMAGE', 'super');
        } else if (nextSt === 'wipe_blast' && prevSt !== 'wipe_blast') {
          playSfx('sfx-raid-wipe-blast');
          pushPopup('CATACLYSM WIPE WAVE!', 'boss');
        }
      } else if (event === 'revive_beacon' && payload.u) {
        const uid = String(payload.u);
        if (!sim.reviveBeacons.has(uid)) {
          sim.reviveBeacons.set(uid, {
            downedUserId: uid,
            displayName: String(payload.dn || 'Teammate'),
            x: Number(payload.x || 9),
            z: Number(payload.z || 0),
            progress: 0,
            lastInsideAtMs: 0,
            lastTickSfxAtMs: 0,
            rescuersInRing: [],
          });
        }
      } else if (event === 'revive_progress' && payload.u) {
        const b = sim.reviveBeacons.get(String(payload.u));
        if (b && typeof payload.p === 'number') {
          b.progress = Math.max(b.progress, Math.min(1, payload.p));
        }
      } else if (event === 'player_revived' && payload.u) {
        const uid = String(payload.u);
        const f = sim.fighters.get(uid);
        if (f) {
          const leadMax = Math.max(400, Number(f.squad[0]?.maxHp || 750));
          f.allFainted = false;
          f.activeIdx = 0;
          f.hpBySlot[0] = Math.round(leadMax * 0.4);
          f.iframeUntil = now + REVIVE_IFRAME_MS;
          f.switchAnimTimer = 0.65;
          f.timesRevived = Math.min(RAID_MAX_REVIVES_PER_PLAYER, f.timesRevived + 1);
        }
        if (payload.r && sim.fighters.has(String(payload.r))) {
          const resc = sim.fighters.get(String(payload.r));
          if (resc && String(payload.r) !== currentUserId) {
            resc.teamRevives += 1;
          }
        }
        const b = sim.reviveBeacons.get(uid);
        if (b) {
          b.progress = 1;
        }
        playSfx('sfx-raid-revive-complete');
        playSfx('sfx-pokeball-open');
        if (uid === currentUserId) {
          pushPopup('REVIVED AT 40% HP!', 'dodge');
        }
      } else if (event === 'boss_telegraph' && !authorityRef.current && !sim.ended) {
        const warnMs = Math.max(600, Number(payload.w || 1200));
        sim.telegraphs.push({
          attackId: String(payload.id || `tg-${now}`),
          kind: (payload.k || 'expanding_ring') as RaidTelegraphKind,
          attackName: String(payload.an || 'SOLAR STRIKE'),
          moveType: String(payload.mt || 'steel'),
          accentHex: String(payload.ax || boss.visualTheme.telegraphAccentHex),
          warnMs,
          createdAt: now,
          fireAt: now + warnMs,
          angle: Number(payload.a || 0),
          targets: Array.isArray(payload.tg) ? payload.tg : [],
          detonated: false,
          expandedRadius: 2.0,
          hitCheckedPlayers: new Set(),
        });
        playSfx('sfx-raid-telegraph');
        if (payload.k === 'line_beam' || payload.k === 'cone_cleave') {
          playSfx('sfx-raid-beam-charge');
          sceneHooksRef.current.onBossRoar?.('signature');
        }
      } else if (event === 'sync_burst_gauge' && !authorityRef.current && typeof payload.g === 'number') {
        const prevG = sim.syncGauge;
        sim.syncGauge = Math.max(0, Math.min(100, payload.g));
        if (prevG < 100 && sim.syncGauge >= 100 && !sim.syncReadyAnnounced) {
          sim.syncReadyAnnounced = true;
          playSfx('sfx-raid-sync-ready');
          pushPopup('SYNC BURST READY! [E]', 'dodge');
        }
      } else if (event === 'sync_burst_request' && authorityRef.current && !sim.ended) {
        if (sim.syncGauge >= 100 && !sim.finisher) {
          sim.syncCastIndex += 1;
          const castIdx = sim.syncCastIndex;
          const uid = String(payload.u || currentUserId);
          const nm = String(payload.n || 'Trainer');
          void sendBroadcastRef.current('sync_burst_fire', { ci: castIdx, u: uid, n: nm });
          executeSyncBurst(castIdx, uid, nm);
        }
      } else if (event === 'sync_burst_fire' && payload.ci) {
        executeSyncBurst(Number(payload.ci), String(payload.u || ''), String(payload.n || 'Trainer'));
      } else if (event === 'cpu_batch' && !authorityRef.current && Array.isArray(payload.c)) {
        for (const tuple of payload.c) {
          const [cid, cx, cz, activeIdx, allFainted] = tuple;
          const f = sim.fighters.get(String(cid));
          if (f && f.isCpu) {
            f.targetX = Number(cx || 0);
            f.targetZ = Number(cz || 0);
            f.activeIdx = Math.max(0, Math.min(f.squad.length - 1, Number(activeIdx || 0)));
            f.allFainted = Boolean(allFainted);
          }
        }
      } else if (event === 'raid_ping' && payload.u && payload.k) {
        const kind = String(payload.k) as RaidPingKind;
        if (kind in RAID_PING_META) {
          receiveQuickPing(String(payload.u), String(payload.n || 'Teammate'), kind);
        }
      } else if (event === 'raid_end' && !sim.ended) {
        finishRaidSequence(payload.o === 'victory' ? 'victory' : 'defeat', payload.lh || undefined);
      }
    });
    return () => registerBroadcastHandler(null);
  }, [currentUserId, executeSyncBurst, finishRaidSequence, pushPopup, receiveQuickPing, registerBroadcastHandler]);

  // Keyboard bindings (WASD, I/J/K/L, Space/Shift, H, Q)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      keysRef.current[e.code] = true;

      if (simRef.current.finisher && (e.code === 'Space' || e.code === 'Enter')) {
        if (simRef.current.finisher.canSkip) {
          e.preventDefault();
          simRef.current.finisher = beginUltraFinisherSkip(simRef.current.finisher);
          setFinisherState(simRef.current.finisher);
        }
        return;
      }

      if (introActive && introCanSkip && e.code === 'Space') {
        e.preventDefault();
        simRef.current.introDoneAtMs = performance.now();
        setIntroActive(false);
        setRaidPhase((p) => (p === 'intro' ? 'active' : p));
        return;
      }

      if (e.repeat) return;
      if (e.shiftKey && e.code === 'Digit1') sendQuickPing('focus_shield');
      else if (e.shiftKey && e.code === 'Digit2') sendQuickPing('need_revive');
      else if (e.shiftKey && e.code === 'Digit3') sendQuickPing('sync_ready');
      else if (e.shiftKey && e.code === 'Digit4') sendQuickPing('nice_dodge');
      else if (e.code === 'KeyI' || e.code === 'Digit1') castMove(0);
      else if (e.code === 'KeyJ' || e.code === 'Digit2') castMove(1);
      else if (e.code === 'KeyK' || e.code === 'Digit3') castMove(2);
      else if (e.code === 'KeyL' || e.code === 'Digit4') castMove(3);
      else if (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        e.preventDefault();
        triggerDodge();
      } else if (e.code === 'KeyH') triggerProtect();
      else if (e.code === 'KeyQ') switchPokemon();
      else if (e.code === 'KeyE') triggerSyncBurst();
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current[e.code] = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [castMove, introActive, introCanSkip, sendQuickPing, switchPokemon, triggerDodge, triggerProtect, triggerSyncBurst]);

  // Main Three.js Scene + rAF Combat Loop
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return undefined;

    THREE.Cache.enabled = true;
    const palette = ARENA_THEME_PALETTE[room.arena_theme] || ARENA_THEME_PALETTE.grass;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(palette.sky);
    scene.fog = new THREE.FogExp2(palette.fog, 0.015);

    const aspect = Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight);
    const adaptiveFov = aspect < 1 ? Math.min(68, 52 + (1 - aspect) * 28) : 52;
    const camera = new THREE.PerspectiveCamera(
      adaptiveFov,
      aspect,
      0.1,
      160
    );

    const isMobileViewport = typeof window !== 'undefined' && window.innerWidth < 768;
    const renderer = new THREE.WebGLRenderer({
      antialias: qualityMode === 'ultra' && !isMobileViewport,
      powerPreference: 'high-performance',
    });
    const maxDpr = isMobileViewport ? 1.5 : qualityMode === 'ultra' ? 2.0 : 1.5;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = qualityMode === 'ultra' ? 0.96 : 1.0;
    renderer.shadowMap.enabled = qualityMode === 'ultra' && !isMobileViewport;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.touchAction = 'none';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Selective Anti-Blowout Bloom Render Chain (high threshold 0.94, tight radius 0.26, strength 0.34 on ULTRA)
    const renderChain = createArenaRenderChain({
      renderer,
      scene,
      camera,
      width: Math.max(320, container.clientWidth || 960),
      height: Math.max(260, container.clientHeight || 520),
      qualityCfg: {
        key: qualityMode,
        bloom: qualityMode === 'ultra',
        bloomThreshold: 0.94,
        bloomStrength: 0.34,
        bloomRadius: 0.26,
      },
    });

    // Lighting (balanced ACES Filmic nocturnal stadium key + soft shadow map + cool rim)
    const hemi = new THREE.HemisphereLight(palette.light, 0x0b1224, 0.85);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff5d6, 1.35);
    sun.position.set(16, 28, 14);
    if (qualityMode === 'ultra') {
      sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      sun.shadow.camera.near = 4;
      sun.shadow.camera.far = 75;
      sun.shadow.camera.left = -24;
      sun.shadow.camera.right = 24;
      sun.shadow.camera.top = 24;
      sun.shadow.camera.bottom = -24;
      sun.shadow.bias = -0.0006;
    }
    scene.add(sun);
    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.55);
    rimLight.position.set(-16, 14, -18);
    scene.add(rimLight);

    // Full 3D Nocturnal Pokémon Raid Stadium (PBR turf relief, instanced grass, layered grandstands,
    // holographic scoreboards, controlled volumetric floodlight shafts, parallax, mist, dust & scorch decals)
    const stadium: RaidStadium = createRaidStadium(scene, {
      arenaRadius: ARENA_RADIUS,
      quality: qualityMode,
      fxMode: fxModeRef.current,
      reducedMotion,
      palette,
      bossName: boss.displayName,
      tierLabel: scaling.tierLabel,
      themeName: room.arena_theme || boss.defaultArenaTheme || 'grass',
      bossTypes: boss.types,
      accentHex: new THREE.Color(boss.visualTheme.auraHex).getHex(),
      secondaryHex: new THREE.Color(boss.visualTheme.secondaryHex).getHex(),
    });

    // Central Boss Rune Ring + Baked AO Contact Shadow (NormalBlending so boss silhouette stays crisp)
    const bossRingAo = createContactShadowMesh(4.1, 0.52, 0.028);
    scene.add(bossRingAo);

    const bossRingGeo = new THREE.RingGeometry(3.4, 3.85, 48);
    const bossRingMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(boss.visualTheme.auraHex),
      emissive: new THREE.Color(boss.visualTheme.auraHex),
      emissiveIntensity: 0.36,
      roughness: 0.62,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.64,
      blending: THREE.NormalBlending,
      depthWrite: false,
    });
    const bossRing = new THREE.Mesh(bossRingGeo, bossRingMat);
    bossRing.rotation.x = -Math.PI / 2;
    bossRing.position.y = 0.055;
    scene.add(bossRing);

    // Boss Sky Portal Torus overhead (tinted to boss.visualTheme.skyPortalHex)
    const skyPortalGeo = new THREE.TorusGeometry(4.4, 0.24, 12, 48);
    const skyPortalMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(boss.visualTheme.skyPortalHex),
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const skyPortal = new THREE.Mesh(skyPortalGeo, skyPortalMat);
    skyPortal.rotation.x = Math.PI / 2;
    skyPortal.position.set(0, 12.8, 0);
    enableBloomLayer(skyPortal, false);
    scene.add(skyPortal);

    // Colossal 3D Raid Boss + Pokéball-Only Fighter Director (NO Human Trainer Models & NEVER Pikachu Fallback!)
    const safeScaleMultiplier =
      Number(scaling?.scaleMultiplier ?? boss?.scaleMultiplier ?? 2.6) || 2.6;
    const bossScale = Math.max(1, safeScaleMultiplier * 2.15);
    const bossHeight = Math.max(4.8, Math.min(7.4, safeScaleMultiplier * 2.1));
    const bossModel3D = resolveRaidBoss3DModel(boss);
    const director = new RaidActorDirector(scene, {
      ultra: qualityMode === 'ultra',
      reducedMotion,
      bossId: boss.id,
      bossArtUrl: bossModel3D.artworkUrl,
      bossFallbackArtUrl: bossModel3D.speciesFallbackArtUrl,
      bossPosture: bossModel3D.posture,
      bossHoverY: bossModel3D.hoverY,
      bossHeight,
      auraHex: new THREE.Color(boss.visualTheme.auraHex).getHex(),
      secondaryHex: new THREE.Color(boss.visualTheme.secondaryHex).getHex(),
    });
    director.loadBoss(bossModel3D.glbUrl, bossModel3D.speciesFallbackArtUrl, bossModel3D.hoverY);

    // Extraordinary 3D Attack, Explosion, Rock Debris, Damage Numbers & Shrink Aura VFX Manager
    const vfx = new RaidCombatVfxManager(scene, qualityMode === 'ultra', reducedMotion);

    // Wire combat, roar & defeat callbacks into the live 3D scene
    const _vFrom = new THREE.Vector3();
    const _vBossTarget = new THREE.Vector3(0, bossHeight * 0.52, 0);
    sceneHooksRef.current = {
      onPlayerAttack: ({ userId, fromX, fromZ, colorHex, moveName, moveType, isPhysical, isHeavy, isCrit, isSoft, dmgText, dmgTone }) => {
        director.triggerFighter(userId, isPhysical ? 'attack' : 'charge', 0.42, colorHex);
        director.triggerBoss(isHeavy || isCrit ? 'stagger' : 'flinch', isHeavy || isCrit ? 0.46 : 0.3, colorHex);
        _vFrom.set(fromX, 1.45, fromZ);
        vfx.spawnTypeMoveEffect({
          from: _vFrom,
          to: _vBossTarget,
          moveName,
          moveType,
          colorHex,
          isHeavy,
          isSoft,
          isBoss: false,
        });
        // Trigger dramatic mid-air clash if a boss signature attack is charging!
        const hasBossBeam = simRef.current.telegraphs.some((tg) => tg.kind === 'line_beam');
        if (hasBossBeam && !isSoft) {
          const mid = _vFrom.clone().lerp(_vBossTarget, 0.48);
          vfx.spawnBeamClash(mid, colorHex, new THREE.Color(boss.visualTheme.auraHex).getHex());
        }
        vfx.spawnExplosion(_vBossTarget, colorHex, {
          scale: isCrit ? 3.0 : isHeavy ? 2.25 : 1.55,
          dur: isHeavy ? 0.64 : 0.44,
          withDebris: isHeavy || isCrit,
          isSoft,
        });
        vfx.spawnDamageNumber(
          new THREE.Vector3(0, bossHeight * 0.85, 0),
          dmgText,
          dmgTone
        );
        if (isHeavy || isCrit) {
          stadium.addScorch(0, 0, isCrit ? 2.2 : 1.5);
          stadium.setExcitement(isCrit ? 0.9 : 0.55);
          if (isCrit) raidAudioEngine.playCrowdRoarSwell(0.55);
        }
      },
      onPlayerDodge: (userId, dirSign) => {
        director.triggerFighter(userId, 'dodge', 0.32, 0x22d3ee, dirSign);
      },
      onBossRoar: (kind) => {
        const auraColor = new THREE.Color(boss.visualTheme.auraHex).getHex();
        director.triggerBoss('roar', kind === 'entrance' ? 1.15 : 0.88, auraColor);
        // Volumetric shockwave burst radiating from boss chest/pedestal on roar
        vfx.spawnExplosion(
          new THREE.Vector3(0, bossHeight * 0.45, 0),
          auraColor,
          { scale: kind === 'entrance' ? 3.8 : 2.9, dur: 0.68, withDebris: false, isSoft: true }
        );
        raidAudioEngine.playBossRoar(boss.dexId, boss.speciesId, kind);
        raidAudioEngine.playHeavyFootstep(0);
        simRef.current.cameraFovPunch = Math.max(simRef.current.cameraFovPunch, kind === 'entrance' ? 5.6 : 4.6);
        simRef.current.cameraDolly = Math.max(simRef.current.cameraDolly, kind === 'signature' ? 1.55 : 1.25);
        simRef.current.cameraShake = Math.max(simRef.current.cameraShake, kind === 'entrance' ? 0.58 : 0.44);
        stadium.setExcitement(0.88);
        triggerHaptic(kind === 'entrance' ? [40, 24, 55] : [30, 18, 35]);
      },
      onBossBlast: (kind, angle, targets, colorHex, attackName, moveType) => {
        director.triggerBoss('attack', 0.6, colorHex);
        stadium.setExcitement(0.85);
        const typeLower = String(moveType || 'steel').toLowerCase();
        const isSteelSig = typeLower === 'steel' || String(attackName || '').toLowerCase().includes('sunsteel');
        simRef.current.shakeDirX = Math.sin(angle);
        simRef.current.shakeDirZ = Math.cos(angle);
        simRef.current.cameraShake = Math.max(simRef.current.cameraShake, 0.62);
        simRef.current.cameraFovPunch = Math.max(simRef.current.cameraFovPunch, 4.4);
        simRef.current.hitstopUntil = Math.max(simRef.current.hitstopUntil, performance.now() + 52);
        triggerHaptic([32, 18, 42]);

        if (kind === 'line_beam') {
          const endPos = new THREE.Vector3(
            Math.sin(angle) * ARENA_RADIUS * 0.9,
            0.75,
            Math.cos(angle) * ARENA_RADIUS * 0.9
          );
          vfx.spawnTypeMoveEffect({
            from: _vBossTarget,
            to: endPos,
            moveName: attackName || 'Sunsteel Strike',
            moveType: moveType || 'steel',
            colorHex,
            isHeavy: true,
            isBoss: true,
          });
          vfx.spawnExplosion(endPos, colorHex, { scale: 3.3, dur: 0.75, withDebris: true });
          stadium.addScorch(endPos.x * 0.65, endPos.z * 0.65, 2.2);
          if (isSteelSig) {
            raidAudioEngine.playMetallicClang(true);
            raidAudioEngine.playImpactExplosion({ heavy: true, crit: true });
          } else if (typeLower === 'psychic') {
            raidAudioEngine.playPsychicWarble(true);
            raidAudioEngine.playImpactExplosion({ heavy: true });
          } else {
            raidAudioEngine.playBossLaserBlast();
          }
        } else if (kind === 'targeted_rings') {
          targets.forEach((pt) => {
            const p = new THREE.Vector3(pt.x, 0.35, pt.z);
            vfx.spawnTypeMoveEffect({
              from: _vBossTarget,
              to: p,
              moveName: attackName,
              moveType: moveType || 'psychic',
              colorHex,
              isHeavy: false,
              isBoss: true,
            });
            vfx.spawnExplosion(p, colorHex, { scale: 2.4, dur: 0.68, withDebris: true });
            stadium.addScorch(pt.x, pt.z, 1.65);
          });
          raidAudioEngine.playImpactExplosion({ heavy: true });
        } else {
          const shockTarget = new THREE.Vector3(
            Math.sin(angle) * ARENA_RADIUS * 0.65,
            0.7,
            Math.cos(angle) * ARENA_RADIUS * 0.65
          );
          vfx.spawnTypeMoveEffect({
            from: _vBossTarget,
            to: shockTarget,
            moveName: attackName,
            moveType: moveType || 'steel',
            colorHex,
            isHeavy: true,
            isBoss: true,
          });
          vfx.spawnExplosion(new THREE.Vector3(0, 0.6, 0), colorHex, { scale: 4.0, dur: 0.82, withDebris: true });
          stadium.addScorch(0, 0, 2.8);
          raidAudioEngine.playHeavyFootstep(0);
          raidAudioEngine.playImpactExplosion({ heavy: true, crit: true });
        }
      },
      onVictoryDetonation: () => {
        director.triggerBoss('shatter', 1.1, 0x67e8f9);
        vfx.spawnExplosion(_vBossTarget, 0xfacc15, { scale: 5.2, dur: 1.15, withDebris: true });
        vfx.spawnExplosion(new THREE.Vector3(0, 0.8, 0), 0x22d3ee, { scale: 4.4, dur: 1.0, withDebris: true });
        stadium.addScorch(0, 0, 3.6);
        stadium.setExcitement(1.0);
      },
      onDefeatCallbackTrail: (x, z) => {
        vfx.spawnDefeatCallbackTrail(x, z);
      },
    };

    // Optional Calamity / Sovereign Energy Halo (Eternatus, Ultra Necrozma, Mega Rayquaza)
    let bossHaloMesh: THREE.Mesh | null = null;
    if (boss.visualTheme.hasEnergyHalo) {
      const haloGeo = new THREE.TorusGeometry(bossScale * 0.62, 0.16, 10, 48);
      const haloMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(boss.visualTheme.secondaryHex),
        transparent: true,
        opacity: 0.68,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      bossHaloMesh = new THREE.Mesh(haloGeo, haloMat);
      bossHaloMesh.position.set(0, bossHeight * 0.55, -0.4);
      scene.add(bossHaloMesh);
    }

    // 3D Faceted Hexagonal Shield Dome (Phase 2 Shield / Break Bar)
    const bossShieldGeo = new THREE.IcosahedronGeometry(bossHeight * 0.64, 1);
    const bossShieldMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(boss.visualTheme.shieldHex),
      transparent: true,
      opacity: 0.28,
      wireframe: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const bossShieldMesh = new THREE.Mesh(bossShieldGeo, bossShieldMat);
    bossShieldMesh.position.set(0, bossHeight * 0.52, 0);
    bossShieldMesh.visible = false;
    scene.add(bossShieldMesh);

    const bossShieldInnerGeo = new THREE.IcosahedronGeometry(bossHeight * 0.61, 1);
    const bossShieldInnerMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(boss.visualTheme.shieldHex),
      transparent: true,
      opacity: 0.14,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const bossShieldInner = new THREE.Mesh(bossShieldInnerGeo, bossShieldInnerMat);
    bossShieldInner.position.set(0, bossHeight * 0.52, 0);
    bossShieldInner.visible = false;
    scene.add(bossShieldInner);

    // Local-only Perfect Dodge v2 Ghost Afterimage Sprite
    const perfectGhostMat = new THREE.SpriteMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const perfectGhostSprite = new THREE.Sprite(perfectGhostMat);
    perfectGhostSprite.scale.set(2.8, 2.8, 1);
    perfectGhostSprite.visible = false;
    scene.add(perfectGhostSprite);

    // Fighter floor rings & hexagonal glowing Protect domes (models & Pokéballs owned by RaidActorDirector!)
    const fighterVisuals = new Map<
      string,
      { ring: THREE.Mesh; shield: THREE.Mesh; shieldInner: THREE.Mesh; preloaded: boolean }
    >();

    const sharedRingGeo = new THREE.RingGeometry(0.95, 1.18, 28);
    const sharedShieldGeo = new THREE.IcosahedronGeometry(1.55, 1);
    const sharedProjGeo = new THREE.SphereGeometry(0.32, 10, 10);

    const ensureFighterVisuals = (f: FighterSimState) => {
      const existing = fighterVisuals.get(f.userId);
      if (existing) return existing;

      const color = TRAINER_JACKET_COLORS[f.slotIndex % TRAINER_JACKET_COLORS.length];
      const ringMat = new THREE.MeshBasicMaterial({
        color,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: f.userId === currentUserId ? 0.88 : 0.45,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(sharedRingGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(f.x, 0.06, f.z);
      scene.add(ring);

      const shieldMat = new THREE.MeshBasicMaterial({
        color: 0x22d3ee,
        transparent: true,
        opacity: 0.55,
        wireframe: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const shield = new THREE.Mesh(sharedShieldGeo, shieldMat);
      shield.visible = false;
      scene.add(shield);

      const shieldInnerMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.18,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const shieldInner = new THREE.Mesh(sharedShieldGeo, shieldInnerMat);
      shieldInner.visible = false;
      scene.add(shieldInner);

      if (f.userId === currentUserId) {
        director.preloadSquad({
          userId: f.userId,
          isLocal: true,
          slotIndex: f.slotIndex,
          x: f.x,
          z: f.z,
          activeIdx: f.activeIdx,
          allFainted: f.allFainted,
          hp: f.hpBySlot,
          squad: f.squad,
          dodgeUntil: f.dodgeUntil,
          iframeUntil: f.iframeUntil,
        });
      }

      const entry = { ring, shield, shieldInner, preloaded: f.userId === currentUserId };
      fighterVisuals.set(f.userId, entry);
      return entry;
    };

    const buildTelegraphMesh = (tg: ActiveTelegraph): THREE.Group => {
      const g = new THREE.Group();
      g.name = `raid_telegraph_rune_${tg.kind}`;
      const tint = new THREE.Color(tg.accentHex || boss.visualTheme.telegraphAccentHex || '#F43F5E');
      const fillMat = new THREE.MeshBasicMaterial({
        color: tint,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.16,
        blending: THREE.NormalBlending,
        depthWrite: false,
      });
      const borderMat = new THREE.MeshBasicMaterial({
        color: tint,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.72,
        blending: THREE.NormalBlending,
        depthWrite: false,
      });

      const innerPulses: THREE.Object3D[] = [];

      if (tg.kind === 'line_beam') {
        // Diegetic ground warning lane: crisp twin rail borders + subtle translucent track + pulsing directional rune rings (NO harsh solid yellow box)
        const trackGeo = new THREE.PlaneGeometry(3.1, ARENA_RADIUS);
        const track = new THREE.Mesh(trackGeo, fillMat);
        track.rotation.x = -Math.PI / 2;
        track.position.set(0, 0.075, ARENA_RADIUS * 0.5);
        g.add(track);

        const railGeo = new THREE.PlaneGeometry(0.14, ARENA_RADIUS);
        for (const sideX of [-1.58, 1.58]) {
          const rail = new THREE.Mesh(railGeo, borderMat);
          rail.rotation.x = -Math.PI / 2;
          rail.position.set(sideX, 0.085, ARENA_RADIUS * 0.5);
          g.add(rail);
        }

        // Inward-pulsing diegetic warning runes along the charge lane
        const runeOuterGeo = new THREE.RingGeometry(1.05, 1.28, 28);
        const runeInnerGeo = new THREE.RingGeometry(0.45, 0.65, 6);
        for (let rIdx = 0; rIdx < 3; rIdx += 1) {
          const zPos = 4.2 + rIdx * (ARENA_RADIUS * 0.28);
          const outer = new THREE.Mesh(runeOuterGeo, borderMat);
          outer.rotation.x = -Math.PI / 2;
          outer.position.set(0, 0.09, zPos);
          g.add(outer);

          const inner = new THREE.Mesh(runeInnerGeo, borderMat);
          inner.rotation.x = -Math.PI / 2;
          inner.position.set(0, 0.095, zPos);
          g.add(inner);
          innerPulses.push(inner);
        }
        g.rotation.y = tg.angle;
      } else if (tg.kind === 'cone_cleave') {
        // Diegetic sweeping arc wedge with crisp outer rim + contracting inner warning arc
        const coneGeo = new THREE.CircleGeometry(
          ARENA_RADIUS * 0.92,
          28,
          Math.PI / 2 - CONE_CLEAVE_HALF_ANGLE,
          CONE_CLEAVE_HALF_ANGLE * 2
        );
        const cone = new THREE.Mesh(coneGeo, fillMat);
        cone.rotation.x = -Math.PI / 2;
        cone.position.y = 0.08;
        g.add(cone);

        const rimGeo = new THREE.RingGeometry(
          ARENA_RADIUS * 0.88,
          ARENA_RADIUS * 0.92,
          28,
          1,
          Math.PI / 2 - CONE_CLEAVE_HALF_ANGLE,
          CONE_CLEAVE_HALF_ANGLE * 2
        );
        const rim = new THREE.Mesh(rimGeo, borderMat);
        rim.rotation.x = -Math.PI / 2;
        rim.position.y = 0.09;
        g.add(rim);

        const innerArc = new THREE.Mesh(rimGeo, borderMat);
        innerArc.rotation.x = -Math.PI / 2;
        innerArc.position.y = 0.095;
        g.add(innerArc);
        innerPulses.push(innerArc);
        g.rotation.y = tg.angle;
      } else if (tg.kind === 'targeted_rings') {
        // Layered diegetic warning runes that contract inward before detonation
        const outerGeo = new THREE.RingGeometry(2.32, 2.6, 32);
        const fillCircleGeo = new THREE.CircleGeometry(2.32, 28);
        const innerGeo = new THREE.RingGeometry(1.75, 1.98, 6);
        for (const pt of tg.targets) {
          const fill = new THREE.Mesh(fillCircleGeo, fillMat);
          fill.rotation.x = -Math.PI / 2;
          fill.position.set(pt.x, 0.08, pt.z);
          const outer = new THREE.Mesh(outerGeo, borderMat);
          outer.rotation.x = -Math.PI / 2;
          outer.position.set(pt.x, 0.09, pt.z);
          const inner = new THREE.Mesh(innerGeo, borderMat);
          inner.rotation.x = -Math.PI / 2;
          inner.position.set(pt.x, 0.095, pt.z);
          g.add(fill, outer, inner);
          innerPulses.push(inner);
        }
      } else {
        const ringGeo = new THREE.RingGeometry(1.85, 2.55, 48);
        const m = new THREE.Mesh(ringGeo, borderMat);
        m.rotation.x = -Math.PI / 2;
        m.position.y = 0.09;
        g.add(m);
        const inner = new THREE.Mesh(new THREE.RingGeometry(1.25, 1.55, 32), fillMat);
        inner.rotation.x = -Math.PI / 2;
        inner.position.y = 0.095;
        g.add(inner);
        innerPulses.push(inner);
      }

      g.userData.innerPulses = innerPulses;
      scene.add(g);
      return g;
    };

    const buildReviveBeaconMesh = (beacon: ReviveBeaconState): void => {
      const g = new THREE.Group();
      const outerGeo = new THREE.RingGeometry(REVIVE_RING_RADIUS - 0.2, REVIVE_RING_RADIUS, 36);
      const outerMat = new THREE.MeshBasicMaterial({
        color: 0x22d3ee,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      });
      const outer = new THREE.Mesh(outerGeo, outerMat);
      outer.rotation.x = -Math.PI / 2;
      outer.position.y = 0.1;
      g.add(outer);

      const progGeo = new THREE.CircleGeometry(REVIVE_RING_RADIUS - 0.25, 32);
      const progMat = new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.35,
        depthWrite: false,
      });
      const prog = new THREE.Mesh(progGeo, progMat);
      prog.rotation.x = -Math.PI / 2;
      prog.position.y = 0.11;
      prog.scale.set(0.05, 0.05, 1);
      g.add(prog);

      g.position.set(beacon.x, 0, beacon.z);
      scene.add(g);
      beacon.meshGroup = g;
      beacon.progressMesh = prog;
    };

    const onResize = () => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderChain.resize(w, h);
    };
    window.addEventListener('resize', onResize);

    let rafId = 0;
    let lastTs = performance.now();

    const applyBossDamageToMe = (
      me: FighterSimState,
      pctMin: number,
      pctMax: number,
      now: number,
      isWipeWave = false
    ) => {
      if (me.allFainted) return;
      if (now < me.iframeUntil) return;

      const activeMon = me.squad[me.activeIdx];
      const maxHp = Math.max(400, Number(activeMon?.maxHp || 750));
      let dmgPct = pctMin + Math.random() * (pctMax - pctMin);

      if (now < me.protectUntil) {
        if (isWipeWave) {
          dmgPct *= 0.15; // [H] Protect blocks 85% of Cataclysm Wipe Wave (~11% chip)
          playSfx('sfx-guard-clash');
          raidAudioEngine.playProtectBarrier(true);
          vfx.spawnExplosion(new THREE.Vector3(me.x, 1.4, me.z), 0x22d3ee, { scale: 1.8, dur: 0.45 });
          pushPopup('GUARDED WIPE (-85%)!', 'dodge');
        } else if (simRef.current.enragedTriggered) {
          dmgPct *= 0.2; // 80% blocked during enrage
          raidAudioEngine.playProtectBarrier(true);
        } else {
          playSfx('sfx-guard-clash');
          raidAudioEngine.playProtectBarrier(true);
          vfx.spawnExplosion(new THREE.Vector3(me.x, 1.4, me.z), 0x38bdf8, { scale: 1.6, dur: 0.4 });
          pushPopup('PROTECTED!', 'dodge');
          return;
        }
      }

      const dmg = Math.max(25, Math.round(maxHp * dmgPct));
      me.damageTaken += dmg;
      me.hpBySlot[me.activeIdx] = Math.max(0, me.hpBySlot[me.activeIdx] - dmg);
      simRef.current.cameraShake = Math.max(simRef.current.cameraShake, isWipeWave ? 0.65 : 0.32);
      director.triggerFighter(me.userId, 'flinch', 0.36, 0xf43f5e);
      vfx.spawnDamageNumber(new THREE.Vector3(me.x, 2.7, me.z), `-${dmg} HP`, 'boss');
      pushPopup(`-${dmg} HP`, 'boss');

      if (me.hpBySlot[me.activeIdx] <= 0) {
        me.faintedCount += 1;
        playSfx('sfx-ko-drop');
        playPokemonCry(activeMon.pokemonId, 0.75, activeMon.speciesId, 0.86);

        // Auto-send next alive Pokémon in squad
        const nextAlive = me.hpBySlot.findIndex((hp) => hp > 0);
        if (nextAlive >= 0) {
          me.activeIdx = nextAlive;
          me.iframeUntil = now + SWITCH_IFRAME_MS;
          me.switchAnimTimer = 0.6;
          window.setTimeout(() => {
            playSfx('sfx-pokeball-throw');
            playSfx('sfx-pokeball-open');
          }, 350);
          void sendBroadcastRef.current('switch_mon', { u: currentUserId, i: nextAlive });
        } else {
          me.allFainted = true;
          // Spawn Teammate Revive Ring if revives remaining (<2) and at least 1 teammate is alive
          const hasAliveTeammate = Array.from(simRef.current.fighters.values()).some(
            (f) => f.userId !== currentUserId && !f.allFainted
          );
          if (hasAliveTeammate && me.timesRevived < RAID_MAX_REVIVES_PER_PLAYER) {
            const distFromBoss = Math.hypot(me.x, me.z) || 1;
            const safeDist = Math.max(7.4, Math.min(PLAY_RADIUS - 1.5, distFromBoss));
            const bx = (me.x / distFromBoss) * safeDist;
            const bz = (me.z / distFromBoss) * safeDist;
            simRef.current.reviveBeacons.set(currentUserId, {
              downedUserId: currentUserId,
              displayName: me.displayName,
              x: bx,
              z: bz,
              progress: 0,
              lastInsideAtMs: 0,
              lastTickSfxAtMs: 0,
              rescuersInRing: [],
            });
            void sendBroadcastRef.current('revive_beacon', {
              u: currentUserId,
              dn: me.displayName,
              x: Number(bx.toFixed(2)),
              z: Number(bz.toFixed(2)),
            });
          }
        }
      }

      void sendBroadcastRef.current('player_hp', {
        u: currentUserId,
        hp: me.hpBySlot,
        af: me.allFainted,
      });
    };

    const tick = (now: number) => {
      rafId = window.requestAnimationFrame(tick);
      const rawDt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      const sim = simRef.current;

      // Advance Ultra Cinema v2 Finisher if active
      if (sim.finisher) {
        const nextFin = advanceUltraFinisherState(sim.finisher, rawDt * 1000);
        if (nextFin !== sim.finisher) {
          sim.finisher = nextFin;
          setFinisherState(nextFin);
        }
        if (nextFin.completed && sim.pendingCompletion && !sim.completionDispatched) {
          sim.completionDispatched = true;
          onCompleteRef.current(sim.pendingCompletion);
        }
      }

      const hitstopActive = now < sim.hitstopUntil;
      const timeScale = sim.finisher
        ? Math.max(0.02, sim.finisher.timeScale || 0.25)
        : hitstopActive
          ? 0.08
          : 1.0;
      const dt = rawDt * timeScale;

      // Opening drop-in animation for Colossal Boss + Sky Portal spin + Victory Colossal-to-Normal Shrink (1.65s)
      const introProgress = Math.min(1, Math.max(0, (now - sim.startedAtMs) / INTRO_DURATION_MS));
      const introOffsetY = introProgress < 0.72 ? (1 - introProgress / 0.72) * 14 : 0;

      // Colossal-to-Normal Boss Shrink-Down (~1.65s) inside swirling cyan/gold aura on Victory
      let bossShrinkFactor = 1.0;
      if (sim.shrinkActive) {
        const sp = Math.min(1, Math.max(0, (now - sim.shrinkStartedAtMs) / BOSS_SHRINK_DURATION_MS));
        const eased = 1 - Math.pow(1 - sp, 3);
        bossShrinkFactor = 1.0 - eased * 0.62; // shrinks 2.4x–3.0x raid scale -> 1.0x normal species scale
        director.boss.root.scale.setScalar(bossShrinkFactor);
        // Keep a steady swirling cyan-gold vortex alive behind the Victory Modal!
        vfx.setShrinkAura(true, sp, bossHeight * 0.45 * bossShrinkFactor, sp >= 1);
      } else {
        director.boss.root.scale.setScalar(1.0);
        vfx.setShrinkAura(false);
      }

      const activeMe = sim.fighters.get(currentUserId);
      director.updateBoss(
        dt,
        now,
        introOffsetY,
        activeMe ? activeMe.x : 0,
        activeMe ? activeMe.z : 10,
        {
          stagger: sim.shield.state === 'broken_stagger',
          enraged: sim.enragedTriggered,
          shieldActive: sim.shield.state === 'active',
        }
      );

      bossRing.rotation.z += dt * (sim.enragedTriggered ? 1.8 : 0.7);
      skyPortal.rotation.z -= dt * 0.85;
      skyPortalMat.opacity = introProgress < 1 ? 0.85 : 0.32 + Math.sin(now * 0.0025) * 0.1;
      if (bossHaloMesh) {
        bossHaloMesh.rotation.z += dt * 0.55;
        bossHaloMesh.position.y = bossHeight * 0.55 * bossShrinkFactor + introOffsetY;
        bossHaloMesh.scale.setScalar(bossShrinkFactor);
      }

      // 3D Shield Dome visibility, crack tinting (<50% & <25%)
      const shieldVisible = sim.shield.state === 'charging_shield' || sim.shield.state === 'active';
      bossShieldMesh.visible = shieldVisible;
      bossShieldInner.visible = shieldVisible;
      if (shieldVisible) {
        bossShieldMesh.rotation.y += dt * 0.65;
        bossShieldMesh.rotation.x += dt * 0.25;
        bossShieldInner.rotation.y -= dt * 0.4;
        const ratio = sim.shield.hp / Math.max(1, sim.shield.maxHp);
        if (ratio < 0.25) {
          bossShieldMat.color.setHex(0xf43f5e);
          bossShieldMat.opacity = 0.55;
        } else if (ratio < 0.5) {
          bossShieldMat.color.setHex(0xfb923c);
          bossShieldMat.opacity = 0.42;
        } else {
          bossShieldMat.color.set(boss.visualTheme.shieldHex);
          bossShieldMat.opacity = 0.32;
        }
      }
      if (sim.enragedTriggered) {
        bossRingMat.color.setHex(0xf43f5e);
      }

      // Update stadium (dim floodlights dramatically on Defeat!) & 3D combat VFX
      stadium.setDimmed(sim.ended && !sim.shrinkActive);
      stadium.update(now, rawDt, camera);
      vfx.update(dt, now);

      // Countdown & Enrage (final 30s)
      if (!sim.ended && now >= sim.introDoneAtMs) {
        sim.timerSec = Math.max(0, sim.timerSec - rawDt);
        if (sim.timerSec <= 30 && !sim.enragedTriggered) {
          sim.enragedTriggered = true;
          playSfx('sfx-raid-boss-enrage');
          sceneHooksRef.current.onBossRoar?.('phase');
        }
        if (sim.timerSec <= 0 && authorityRef.current) {
          void sendBroadcastRef.current('raid_end', { o: 'defeat' });
          finishRaidSequence('defeat');
        }
      }

      // Local player movement (WASD + mobile thumbstick + Dodge Dash)
      const me = sim.fighters.get(currentUserId);
      if (me && !me.allFainted && !sim.ended && now >= sim.introDoneAtMs) {
        if (now < me.dodgeUntil) {
          me.x += me.dodgeDirX * 19 * dt;
          me.z += me.dodgeDirZ * 19 * dt;
        } else {
          _vMove.set(0, 0, 0);
          if (keysRef.current.KeyW || keysRef.current.ArrowUp) _vMove.z -= 1;
          if (keysRef.current.KeyS || keysRef.current.ArrowDown) _vMove.z += 1;
          if (keysRef.current.KeyA || keysRef.current.ArrowLeft) _vMove.x -= 1;
          if (keysRef.current.KeyD || keysRef.current.ArrowRight) _vMove.x += 1;
          if (joystickRef.current.active) {
            _vMove.x += joystickRef.current.dx;
            _vMove.z += joystickRef.current.dz;
          }
          if (_vMove.lengthSq() > 0.01) {
            _vMove.normalize();
            me.x += _vMove.x * 8.2 * dt;
            me.z += _vMove.z * 8.2 * dt;
            me.rotY = Math.atan2(_vMove.x, _vMove.z);
          }
        }

        // Smooth circular boundary slide & central boss pushback ring
        const r = Math.hypot(me.x, me.z);
        if (r > PLAY_RADIUS) {
          me.x = (me.x / r) * PLAY_RADIUS;
          me.z = (me.z / r) * PLAY_RADIUS;
        } else if (r < BOSS_COLLISION_RADIUS && r > 0.001) {
          me.x = (me.x / r) * BOSS_COLLISION_RADIUS;
          me.z = (me.z / r) * BOSS_COLLISION_RADIUS;
        }

        // 12 Hz throttled Broadcast position snapshot (ZERO presence.track()!)
        void sendBroadcastRef.current('pos', {
          u: currentUserId,
          x: Number(me.x.toFixed(2)),
          z: Number(me.z.toFixed(2)),
          r: Number(me.rotY.toFixed(2)),
          s: me.activeIdx,
        });
      }

      // Update all fighters (remote lerp + Host-Authoritative opt-in [CPU] companions + visuals)
      let anyAlive = false;
      const hasThreatSoon = sim.telegraphs.some((t) => !t.detonated && t.fireAt - now <= 420);
      const isWipeImminent = sim.shield.state === 'active' && sim.shield.endsAtMs - now <= 1000;
      let firstHumanBeacon: { x: number; z: number } | null = null;
      sim.reviveBeacons.forEach((b) => {
        if (!firstHumanBeacon && !b.downedUserId.startsWith('cpu-')) {
          firstHumanBeacon = { x: b.x, z: b.z };
        }
      });
      const cpuBatchTuples: Array<[string, number, number, number, number]> = [];

      sim.fighters.forEach((f) => {
        if (!f.allFainted) anyAlive = true;
        if (f.isCpu && authorityRef.current && !sim.ended && now >= sim.introDoneAtMs) {
          const dec = stepRaidCpuCompanion(f, dt, now, {
            hasThreatTelegraphSoon: hasThreatSoon,
            isWipeBlastImminent: isWipeImminent,
            reviveTarget: firstHumanBeacon,
            playRadius: PLAY_RADIUS,
            bossCollisionRadius: BOSS_COLLISION_RADIUS,
          });
          if (dec.castSlot !== null && !f.allFainted) {
            const mon = f.squad[f.activeIdx];
            const mv = mon?.moves?.[dec.castSlot];
            if (mv) {
              const eff = getMoveEffectivenessVsBoss(mv.type_name, boss, typeMatrix);
              const baseDmg = Math.max(36, Number(mv.power || 70) * 1.15); // ~65–75% human DPS
              const shieldActive = sim.shield.state === 'active';
              const staggerActive = sim.shield.state === 'broken_stagger';
              const rawDmg = Math.max(14, Math.round(baseDmg * Math.max(0.25, eff)));
              const dmg = shieldActive
                ? Math.max(8, Math.round(rawDmg * 0.25))
                : staggerActive
                  ? Math.round(rawDmg * 1.5)
                  : rawDmg;
              f.damageDealt += dmg;
              sim.bossHp = Math.max(0, sim.bossHp - dmg);
              sim.syncGauge = Math.min(100, sim.syncGauge + (eff >= 2 ? 1.4 : 0.8));
              if (shieldActive) {
                const sDmg = Math.round(baseDmg * (eff >= 2 ? 2.2 : 1.0));
                f.shieldDamage += sDmg;
                sim.shield.hp = Math.max(0, sim.shield.hp - sDmg);
                if (sim.shield.hp <= 0) {
                  sim.shield.state = 'broken_stagger';
                  sim.shield.endsAtMs = now + RAID_SHIELD_STAGGER_SEC * 1000;
                  playSfx('sfx-raid-shield-break');
                  pushPopup('SHIELD BROKEN! • 1.5× DAMAGE', 'super');
                  void sendBroadcastRef.current('shield_state', {
                    st: 'broken_stagger',
                    hp: 0,
                    max: sim.shield.maxHp,
                    remMs: Math.round(RAID_SHIELD_STAGGER_SEC * 1000),
                    ph: sim.shield.phaseIndex,
                  });
                }
              }
              const d = Math.hypot(f.x, f.z) || 1;
              sim.projectiles.push({
                id: `cpu-p-${now}-${f.slotIndex}`,
                ownerUserId: f.userId,
                isLocal: false, // respects Teammate FX: Soft (~30% opacity)
                x: f.x,
                y: 1.4,
                z: f.z,
                vx: (-f.x / d) * 24,
                vz: (-f.z / d) * 24,
                life: Math.min(0.75, d / 24),
                colorHex: resolveTypeHex(mv.type_name),
                mesh: null as any,
              });
              if (sim.bossHp <= 0) {
                const hitMeta = {
                  userId: f.userId,
                  moveName: mv.display_name,
                  moveType: mv.type_name,
                  pokemonName: mon.displayName,
                  trainerName: f.displayName,
                };
                void sendBroadcastRef.current('raid_end', { o: 'victory', lh: hitMeta });
                finishRaidSequence('victory', hitMeta);
              }
            }
          }
          cpuBatchTuples.push([
            f.userId,
            Number(f.x.toFixed(1)),
            Number(f.z.toFixed(1)),
            f.activeIdx,
            f.allFainted ? 1 : 0,
          ]);
        } else if (f.userId !== currentUserId) {
          f.x += (f.targetX - f.x) * Math.min(1, dt * 10);
          f.z += (f.targetZ - f.z) * Math.min(1, dt * 10);
        }
        const vis = ensureFighterVisuals(f);
        vis.ring.visible = !f.allFainted;
        vis.ring.position.set(f.x, 0.06, f.z);
        const protecting = !f.allFainted && now < f.protectUntil;
        vis.shield.visible = protecting;
        vis.shieldInner.visible = protecting;
        if (protecting) {
          vis.shield.position.set(f.x, 1.35, f.z);
          vis.shieldInner.position.set(f.x, 1.35, f.z);
          vis.shield.rotation.y += rawDt * 1.4;
          vis.shieldInner.rotation.y -= rawDt * 0.8;
        }
        if (f.switchAnimTimer > 0) {
          f.switchAnimTimer = Math.max(0, f.switchAnimTimer - rawDt);
        }

        // Sync genuine 3D GLB actor + trainer-less Pokéball release/callback rig
        director.syncFighter(
          {
            userId: f.userId,
            isLocal: f.userId === currentUserId,
            slotIndex: f.slotIndex,
            x: f.x,
            z: f.z,
            activeIdx: f.activeIdx,
            allFainted: f.allFainted,
            hp: f.hpBySlot,
            squad: f.squad,
            dodgeUntil: f.dodgeUntil,
            iframeUntil: f.iframeUntil,
          },
          now,
          rawDt,
          camera,
          introProgress >= 0.25
        );
      });

      // Host-batched 12 Hz Broadcast for all opt-in [CPU] companions (ZERO Presence calls!)
      if (
        authorityRef.current &&
        cpuBatchTuples.length > 0 &&
        now - sim.lastCpuBatchBroadcastAt >= 84
      ) {
        sim.lastCpuBatchBroadcastAt = now;
        void sendBroadcastRef.current('cpu_batch', { c: cpuBatchTuples });
      }

      // Local Perfect Dodge v2 Ghost Afterimage (140ms cyan trail, local-only)
      if (me && now < me.perfectGhostUntil) {
        const frac = (me.perfectGhostUntil - now) / 140;
        perfectGhostSprite.visible = true;
        perfectGhostSprite.position.set(me.perfectGhostX, 1.45, me.perfectGhostZ);
        perfectGhostMat.opacity = Math.max(0, Math.min(0.65, frac * 0.65));
      } else {
        perfectGhostSprite.visible = false;
      }

      // Teammate Revive Ring Loop (2.5s stand-inside radial charge, 1.4× multi-rescuer, 0.5s grace + 0.35× decay)
      sim.reviveBeacons.forEach((beacon, downedUid) => {
        const downedFighter = sim.fighters.get(downedUid);
        if (!downedFighter || !downedFighter.allFainted || sim.ended) {
          if (beacon.meshGroup) scene.remove(beacon.meshGroup);
          sim.reviveBeacons.delete(downedUid);
          return;
        }
        if (!beacon.meshGroup) buildReviveBeaconMesh(beacon);

        const rescuers: string[] = [];
        sim.fighters.forEach((f) => {
          if (f.userId === downedUid || f.allFainted) return;
          if (Math.hypot(f.x - beacon.x, f.z - beacon.z) <= REVIVE_RING_RADIUS) {
            rescuers.push(f.userId);
          }
        });
        beacon.rescuersInRing = rescuers;

        if (rescuers.length > 0) {
          beacon.lastInsideAtMs = now;
          const speedMult = rescuers.length >= 2 ? 1.4 : 1.0;
          beacon.progress = Math.min(1, beacon.progress + (rawDt * speedMult) / REVIVE_CHARGE_SEC);
          if (rescuers.includes(currentUserId)) {
            if (now - beacon.lastTickSfxAtMs >= 360) {
              beacon.lastTickSfxAtMs = now;
              playSfx('sfx-raid-revive-tick');
            }
            void sendBroadcastRef.current('revive_progress', {
              u: downedUid,
              p: Number(beacon.progress.toFixed(2)),
            });
          }
        } else if (now - beacon.lastInsideAtMs > REVIVE_GRACE_MS && beacon.progress > 0) {
          beacon.progress = Math.max(0, beacon.progress - (rawDt * 0.35) / REVIVE_CHARGE_SEC);
        }

        if (beacon.progressMesh) {
          const s = Math.max(0.05, beacon.progress);
          beacon.progressMesh.scale.set(s, s, 1);
        }

        if (beacon.progress >= 1) {
          const leadMax = Math.max(400, Number(downedFighter.squad[0]?.maxHp || 750));
          downedFighter.allFainted = false;
          downedFighter.activeIdx = 0;
          downedFighter.hpBySlot[0] = Math.round(leadMax * 0.4);
          downedFighter.iframeUntil = now + REVIVE_IFRAME_MS;
          downedFighter.switchAnimTimer = 0.65;
          downedFighter.timesRevived = Math.min(RAID_MAX_REVIVES_PER_PLAYER, downedFighter.timesRevived + 1);
          rescuers.forEach((rid) => {
            const rf = sim.fighters.get(rid);
            if (rf) rf.teamRevives += 1;
          });
          if (beacon.meshGroup) scene.remove(beacon.meshGroup);
          sim.reviveBeacons.delete(downedUid);
          playSfx('sfx-raid-revive-complete');
          playSfx('sfx-pokeball-open');
          pushPopup(`REVIVED ${downedFighter.displayName.toUpperCase()}! +12% SYNC`, 'dodge');
          if (authorityRef.current) {
            const prevG = sim.syncGauge;
            sim.syncGauge = Math.min(100, sim.syncGauge + 12);
            if (prevG < 100 && sim.syncGauge >= 100 && !sim.syncReadyAnnounced) {
              sim.syncReadyAnnounced = true;
              playSfx('sfx-raid-sync-ready');
            }
            void sendBroadcastRef.current('sync_burst_gauge', { g: Math.round(sim.syncGauge) });
          }
          void sendBroadcastRef.current('player_revived', {
            u: downedUid,
            r: rescuers[0] || currentUserId,
          });
        }
      });

      // Shield / Break Bar State Machine (Host-Authoritative at 60% & 30% HP)
      if (!sim.ended && now >= sim.introDoneAtMs) {
        if (authorityRef.current) {
          const hpRatio = sim.bossHp / Math.max(1, sim.bossMaxHp);
          if (sim.shield.state === 'none') {
            for (let tIdx = 0; tIdx < RAID_SHIELD_THRESHOLDS.length; tIdx += 1) {
              const thresh = RAID_SHIELD_THRESHOLDS[tIdx];
              if (hpRatio <= thresh && !sim.shield.triggeredThresholds.has(thresh)) {
                sim.shield.triggeredThresholds.add(thresh);
                sim.shield.phaseIndex = tIdx + 1;
                sim.shield.state = 'charging_shield';
                sim.shield.hp = sim.shield.maxHp;
                sim.shield.endsAtMs = now + 500;
                playSfx('sfx-raid-shield-up');
                sceneHooksRef.current.onBossRoar?.('phase');
                pushPopup('BOSS SHIELD RISING!', 'boss');
                void sendBroadcastRef.current('shield_state', {
                  st: 'charging_shield',
                  hp: sim.shield.hp,
                  max: sim.shield.maxHp,
                  remMs: 500,
                  ph: sim.shield.phaseIndex,
                });
                break;
              }
            }
          } else if (sim.shield.state === 'charging_shield' && now >= sim.shield.endsAtMs) {
            sim.shield.state = 'active';
            sim.shield.endsAtMs = now + RAID_SHIELD_DURATION_SEC * 1000;
            pushPopup('BREAK THE SHIELD IN 10s!', 'boss');
            void sendBroadcastRef.current('shield_state', {
              st: 'active',
              hp: sim.shield.hp,
              max: sim.shield.maxHp,
              remMs: Math.round(RAID_SHIELD_DURATION_SEC * 1000),
              ph: sim.shield.phaseIndex,
            });
          } else if (sim.shield.state === 'active' && now >= sim.shield.endsAtMs) {
            // Shield expired -> Cataclysm Wipe Wave!
            sim.shield.state = 'wipe_blast';
            sim.shield.hp = 0;
            sim.shield.endsAtMs = now + 1200;
            playSfx('sfx-raid-wipe-blast');
            pushPopup('CATACLYSM WIPE WAVE!', 'boss');
            if (me && !me.allFainted) {
              applyBossDamageToMe(me, 0.72, 0.72, now, true);
            }
            void sendBroadcastRef.current('shield_state', {
              st: 'wipe_blast',
              hp: 0,
              max: sim.shield.maxHp,
              remMs: 1200,
              ph: sim.shield.phaseIndex,
            });
          } else if (
            (sim.shield.state === 'broken_stagger' || sim.shield.state === 'wipe_blast') &&
            now >= sim.shield.endsAtMs
          ) {
            sim.shield.state = 'none';
            void sendBroadcastRef.current('shield_state', {
              st: 'none',
              hp: 0,
              max: sim.shield.maxHp,
              remMs: 0,
              ph: sim.shield.phaseIndex,
            });
          }
        } else {
          // Guest-side wipe blast hit application + timer expiration
          if (sim.shield.state === 'wipe_blast' && now >= sim.shield.endsAtMs - 1150 && now <= sim.shield.endsAtMs - 900) {
            if (me && !me.allFainted && now >= me.iframeUntil) {
              applyBossDamageToMe(me, 0.72, 0.72, now, true);
              me.iframeUntil = Math.max(me.iframeUntil, now + 500);
            }
          }
          if (
            (sim.shield.state === 'broken_stagger' || sim.shield.state === 'wipe_blast') &&
            now >= sim.shield.endsAtMs
          ) {
            sim.shield.state = 'none';
          }
        }
      }

      // Check full party wipe (Host authoritative)
      if (!anyAlive && !sim.ended && authorityRef.current && sim.fighters.size > 0) {
        void sendBroadcastRef.current('raid_end', { o: 'defeat' });
        finishRaidSequence('defeat');
      }

      // Host-Authoritative Boss AI + 4 Telegraphed Attacks (never identical back-to-back, paused while staggered)
      if (authorityRef.current && !sim.ended && now >= sim.introDoneAtMs) {
        const tempoMs = sim.enragedTriggered ? 3400 : 4500;
        const bossPausedForStagger =
          sim.shield.state === 'broken_stagger' || sim.shield.state === 'wipe_blast';
        if (!bossPausedForStagger && now - sim.lastBossAttackAt >= tempoMs) {
          sim.lastBossAttackAt = now;
          const candidates = boss.bossAttacks.filter((a) => a.telegraphKind !== sim.lastTelegraphKind);
          const pool = candidates.length > 0 ? candidates : boss.bossAttacks;
          const spec: RaidBossMoveSpec = pool[sim.bossAttackSeq % pool.length];
          sim.lastTelegraphKind = spec.telegraphKind;
          sim.bossAttackSeq += 1;

          const aliveList = Array.from(sim.fighters.values()).filter((f) => !f.allFainted);
          const targetPlayer = aliveList[Math.floor(Math.random() * aliveList.length)] || me;
          const angle = targetPlayer ? Math.atan2(targetPlayer.x, targetPlayer.z) : 0;
          const ringTargets = aliveList.slice(0, 3).map((p) => ({
            x: Number(p.x.toFixed(2)),
            z: Number(p.z.toFixed(2)),
          }));
          const warnMs = Math.round(spec.warnMs * (sim.enragedTriggered ? 0.85 : 1.0));
          const attackId = `atk-${sim.bossAttackSeq}-${Math.round(now)}`;

          sim.telegraphs.push({
            attackId,
            kind: spec.telegraphKind,
            attackName: spec.displayName,
            moveType: spec.type,
            accentHex: spec.accentHex || boss.visualTheme.telegraphAccentHex,
            warnMs,
            createdAt: now,
            fireAt: now + warnMs,
            angle,
            targets: ringTargets,
            detonated: false,
            expandedRadius: 2.2,
            hitCheckedPlayers: new Set(),
          });

          playSfx('sfx-raid-telegraph');
          if (spec.telegraphKind === 'line_beam' || spec.telegraphKind === 'cone_cleave') {
            playSfx('sfx-raid-beam-charge');
            sceneHooksRef.current.onBossRoar?.('signature');
            director.triggerBoss('windup', Math.max(0.65, warnMs / 1000), new THREE.Color(spec.accentHex || boss.visualTheme.auraHex).getHex());
          }

          void sendBroadcastRef.current('boss_telegraph', {
            id: attackId,
            k: spec.telegraphKind,
            an: spec.displayName,
            mt: spec.type,
            ax: spec.accentHex || boss.visualTheme.telegraphAccentHex,
            w: warnMs,
            a: Number(angle.toFixed(3)),
            tg: ringTargets,
          });
        }

        if (now - sim.lastBossHpBroadcastAt >= 150) {
          sim.lastBossHpBroadcastAt = now;
          void sendBroadcastRef.current('boss_hp', {
            hp: Math.round(sim.bossHp),
            t: Math.round(sim.timerSec),
            shp: sim.shield.state === 'active' ? Math.round(sim.shield.hp) : 0,
          });
        }
      }

      // Advance active telegraphs & evaluate local hit detection (including 4th attack: cone_cleave)
      for (let i = sim.telegraphs.length - 1; i >= 0; i -= 1) {
        const tg = sim.telegraphs[i];
        if (!tg.meshGroup) tg.meshGroup = buildTelegraphMesh(tg);

        // Animate diegetic warning runes pulsing inward cleanly before impact
        if (!tg.detonated && tg.meshGroup?.userData?.innerPulses) {
          const prog = Math.max(0, Math.min(1, (now - tg.createdAt) / Math.max(1, tg.warnMs)));
          const inwardScale = Math.max(0.18, 1.0 - prog * 0.82);
          const pulses = tg.meshGroup.userData.innerPulses as THREE.Object3D[];
          for (let pIdx = 0; pIdx < pulses.length; pIdx += 1) {
            pulses[pIdx].scale.setScalar(inwardScale);
            pulses[pIdx].rotation.z += dt * 2.4;
          }
        }

        if (!tg.detonated && now >= tg.fireAt) {
          tg.detonated = true;
          playSfx(tg.kind === 'cone_cleave' ? 'sfx-raid-cone-cleave' : 'sfx-move-elemental');
          sceneHooksRef.current.onBossBlast?.(
            tg.kind,
            tg.angle,
            tg.targets,
            new THREE.Color(tg.accentHex || boss.visualTheme.telegraphAccentHex || '#FACC15').getHex(),
            tg.attackName,
            tg.moveType
          );

          if (me && !me.allFainted && !tg.hitCheckedPlayers.has(me.userId)) {
            if (tg.kind === 'line_beam') {
              const bx = Math.sin(tg.angle);
              const bz = Math.cos(tg.angle);
              const dot = me.x * bx + me.z * bz;
              const perp = Math.abs(me.x * bz - me.z * bx);
              if (dot > 0 && perp < 2.1) {
                tg.hitCheckedPlayers.add(me.userId);
                applyBossDamageToMe(me, 0.36, 0.5, now);
              }
            } else if (tg.kind === 'cone_cleave') {
              const playerAngle = Math.atan2(me.x, me.z);
              let diff = playerAngle - tg.angle;
              while (diff > Math.PI) diff -= Math.PI * 2;
              while (diff < -Math.PI) diff += Math.PI * 2;
              const dist = Math.hypot(me.x, me.z);
              if (Math.abs(diff) <= CONE_CLEAVE_HALF_ANGLE && dist <= ARENA_RADIUS * 0.94) {
                tg.hitCheckedPlayers.add(me.userId);
                applyBossDamageToMe(me, 0.3, 0.42, now);
              }
            } else if (tg.kind === 'targeted_rings') {
              const hit = tg.targets.some((pt) => Math.hypot(me.x - pt.x, me.z - pt.z) <= 2.7);
              if (hit) {
                tg.hitCheckedPlayers.add(me.userId);
                applyBossDamageToMe(me, 0.22, 0.32, now);
              }
            }
          }
        }

        if (tg.detonated) {
          if (tg.kind === 'expanding_ring') {
            tg.expandedRadius += dt * 13.5;
            const ringScale = tg.expandedRadius / 2.2;
            tg.meshGroup.scale.set(ringScale, 1, ringScale);

            if (me && !me.allFainted && !tg.hitCheckedPlayers.has(me.userId)) {
              const myDist = Math.hypot(me.x, me.z);
              if (Math.abs(myDist - tg.expandedRadius) <= 1.25) {
                tg.hitCheckedPlayers.add(me.userId);
                applyBossDamageToMe(me, 0.24, 0.34, now);
              }
            }
            if (tg.expandedRadius > ARENA_RADIUS + 2) {
              scene.remove(tg.meshGroup);
              sim.telegraphs.splice(i, 1);
            }
          } else if (now - tg.fireAt > 420) {
            scene.remove(tg.meshGroup);
            sim.telegraphs.splice(i, 1);
          }
        }
      }

      // Advance projectiles (respecting Teammate FX: Soft ~30% opacity)
      for (let i = sim.projectiles.length - 1; i >= 0; i -= 1) {
        const p = sim.projectiles[i];
        if (!p.mesh) {
          const opacity = p.isLocal || fxModeRef.current === 'full' ? 0.95 : 0.3;
          const pMat = new THREE.MeshBasicMaterial({
            color: p.colorHex,
            transparent: true,
            opacity,
          });
          p.mesh = new THREE.Mesh(sharedProjGeo, pMat);
          p.mesh.position.set(p.x, p.y, p.z);
          scene.add(p.mesh);
        }
        p.x += p.vx * dt;
        p.z += p.vz * dt;
        p.life -= dt;
        p.mesh.position.set(p.x, p.y, p.z);

        if (p.life <= 0) {
          scene.remove(p.mesh);
          (p.mesh.material as THREE.Material).dispose();
          sim.projectiles.splice(i, 1);
        }
      }

      // Low-Angle 3D Third-Person Camera Choreography (idle breathing drift, FOV punch / dolly-in
      // during boss roars & Sunsteel Strike charge, directional damped shake, and victory shrink orbit)
      sim.cameraShake = Math.max(0, sim.cameraShake - rawDt * 2.4);
      sim.cameraFovPunch = Math.max(0, sim.cameraFovPunch - rawDt * 12);
      sim.cameraDolly = Math.max(0, sim.cameraDolly - rawDt * 2.8);
      const targetFov = 52 + (reducedMotion ? 0 : sim.cameraFovPunch);
      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov += (targetFov - camera.fov) * Math.min(1, rawDt * 10);
        camera.updateProjectionMatrix();
      }

      if ((sim.finisher || sim.shrinkActive) && !reducedMotion) {
        const orbitAng = now * 0.0011;
        camera.position.set(Math.cos(orbitAng) * 12.5, 4.6, Math.sin(orbitAng) * 12.5);
        camera.lookAt(0, bossHeight * 0.42, 0);
      } else if (introProgress < 1 && !reducedMotion) {
        const sweepAng = -0.65 + introProgress * 1.45;
        camera.position.set(Math.cos(sweepAng) * 19.5, 6.8 - introProgress * 2.2, Math.sin(sweepAng) * 19.5);
        camera.lookAt(0, bossHeight * 0.46, 0);
      } else if (me && !me.allFainted) {
        const len = Math.hypot(me.x, me.z) || 1;
        _vDir.set(me.x / len, 0, me.z / len);
        const tSec = now * 0.001;
        const driftX = reducedMotion ? 0 : Math.sin(tSec * 0.85) * 0.24;
        const driftY = reducedMotion ? 0 : Math.cos(tSec * 1.15) * 0.11;
        const camDist = Math.max(4.8, 6.8 - (reducedMotion ? 0 : sim.cameraDolly));
        // Low-angle cinematic perspective behind player's Pokémon looking UP at the towering boss
        _vTarget.set(me.x + _vDir.x * camDist + driftX, 3.65 + driftY, me.z + _vDir.z * camDist);
        camera.position.lerp(_vTarget, Math.min(1, rawDt * 6.5));
        if (sim.cameraShake > 0.01 && !reducedMotion) {
          const osc = Math.sin(now * 0.068);
          const dirX = sim.shakeDirX || 0.7;
          const dirZ = sim.shakeDirZ || 0.7;
          camera.position.x += (dirX * osc * 0.65 + (Math.random() - 0.5) * 0.35) * sim.cameraShake;
          camera.position.y += (Math.cos(now * 0.055) * 0.48) * sim.cameraShake;
          camera.position.z += (dirZ * osc * 0.45) * sim.cameraShake;
        }
        camera.lookAt(me.x * 0.16, bossHeight * 0.46, me.z * 0.16);
      } else {
        const orbitAng = now * 0.00045;
        camera.position.set(Math.cos(orbitAng) * 19, 8.2, Math.sin(orbitAng) * 19);
        camera.lookAt(0, bossHeight * 0.4, 0);
      }

      renderChain.render();
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      sceneHooksRef.current = {};
      renderChain.dispose();
      stadium.dispose();
      director.dispose();
      vfx.dispose();
      bossRingAo.geometry.dispose();
      (bossRingAo.material as THREE.Material).dispose();
      bossRingGeo.dispose();
      bossRingMat.dispose();
      skyPortalGeo.dispose();
      skyPortalMat.dispose();
      bossShieldGeo.dispose();
      bossShieldMat.dispose();
      bossShieldInnerGeo.dispose();
      bossShieldInnerMat.dispose();
      perfectGhostMat.dispose();
      if (bossHaloMesh) {
        bossHaloMesh.geometry.dispose();
        (bossHaloMesh.material as THREE.Material).dispose();
      }
      sharedRingGeo.dispose();
      sharedShieldGeo.dispose();
      sharedProjGeo.dispose();
      fighterVisuals.forEach((v) => {
        (v.ring.material as THREE.Material).dispose();
        (v.shield.material as THREE.Material).dispose();
        (v.shieldInner.material as THREE.Material).dispose();
      });
      renderer.dispose();
    };
  }, [boss, currentUserId, finishRaidSequence, participants.length, pushPopup, qualityMode, reducedMotion, room.arena_theme, scaling.scaleMultiplier]);

  // Throttled HUD sync (~12 Hz, completely outside rAF)
  useEffect(() => {
    const id = window.setInterval(() => {
      const sim = simRef.current;
      const now = performance.now();
      const me = sim.fighters.get(currentUserId);
      const activeTele = sim.telegraphs.find((t) => !t.detonated);

      const teammates = Array.from(sim.fighters.values())
        .filter((f) => f.userId !== currentUserId)
        .map((f) => {
          const mon = f.squad[f.activeIdx];
          const maxHp = Math.max(1, Number(mon?.maxHp || 750));
          const curHp = Math.max(0, Number(f.hpBySlot[f.activeIdx] || 0));
          return {
            userId: f.userId,
            displayName: f.displayName,
            isCpu: f.isCpu,
            sprite: mon?.artworkUrl || '',
            hpPct: Math.round((curHp / maxHp) * 100),
            aliveCount: f.hpBySlot.filter((v) => v > 0).length,
            allFainted: f.allFainted,
            online: f.isCpu ? true : onlineSetRef.current.has(f.userId),
          };
        });

      const activeBeacons = Array.from(sim.reviveBeacons.values())
        .filter((b) => b.downedUserId !== currentUserId)
        .map((b) => {
          const dist = me ? Math.hypot(b.x - me.x, b.z - me.z) : 0;
          const dx = me ? b.x - me.x : 0;
          const dz = me ? b.z - me.z : 0;
          let dirLabel = 'NEAR';
          if (Math.abs(dx) > Math.abs(dz)) dirLabel = dx > 0 ? 'EAST →' : '← WEST';
          else dirLabel = dz > 0 ? 'SOUTH ↓' : '↑ NORTH';
          return {
            downedUserId: b.downedUserId,
            displayName: b.displayName,
            progressPct: Math.round(b.progress * 100),
            distMeters: Math.round(dist),
            dirLabel,
          };
        });

      setHud({
        bossHp: Math.round(sim.bossHp),
        bossMaxHp: Math.round(sim.bossMaxHp),
        timeLeftSec: Math.ceil(sim.timerSec),
        enraged: sim.enragedTriggered,
        shieldState: sim.shield.state,
        shieldHp: Math.round(sim.shield.hp),
        shieldMaxHp: Math.max(1, Math.round(sim.shield.maxHp)),
        shieldTimeLeftSec: Math.max(0, (sim.shield.endsAtMs - now) / 1000),
        syncGauge: Math.round(sim.syncGauge),
        syncBanner: now < sim.syncBannerUntil ? sim.syncBanner : null,
        syncHasteActive: now < sim.syncHasteUntil,
        activeBanner:
          sim.shield.state === 'broken_stagger'
            ? `SHIELD BROKEN! • 1.5× BONUS DAMAGE (${Math.ceil(Math.max(0, (sim.shield.endsAtMs - now) / 1000))}s)`
            : sim.shield.state === 'wipe_blast'
              ? 'CATACLYSM WIPE WAVE — GUARD [H] OR DODGE!'
              : activeTele
                ? `${boss.displayName.toUpperCase()} — ${activeTele.attackName}!`
                : null,
        mySlotIdx: me?.activeIdx ?? 0,
        mySquad: (me?.squad || []).map((m, idx) => ({
          displayName: m.displayName,
          artworkUrl: m.artworkUrl,
          hp: Math.round(me?.hpBySlot[idx] ?? m.maxHp),
          maxHp: m.maxHp,
          types: m.types,
          moves: m.moves,
        })),
        myMoveCdPct: [0, 1, 2, 3].map((idx) => {
          const mv = me?.squad[me.activeIdx]?.moves?.[idx];
          const dur = Math.max(1, Number(mv?.cooldownDurationMs || 1500));
          const rem = Math.max(0, (me?.moveCdUntil[idx] || 0) - now);
          return Math.min(100, Math.round((rem / dur) * 100));
        }) as [number, number, number, number],
        dodgeCdPct: Math.min(100, Math.round((Math.max(0, (me?.dodgeCdUntil || 0) - now) / DODGE_COOLDOWN_MS) * 100)),
        protectCdPct: Math.min(100, Math.round((Math.max(0, (me?.protectCdUntil || 0) - now) / PROTECT_COOLDOWN_MS) * 100)),
        switchCdPct: Math.min(100, Math.round((Math.max(0, (me?.switchCdUntil || 0) - now) / SWITCH_COOLDOWN_MS) * 100)),
        perfectBuffReady: Boolean(me?.perfectBuffReady),
        spectating: Boolean(me?.allFainted),
        awaitingRevive: Boolean(me?.allFainted && sim.reviveBeacons.has(currentUserId)),
        myRevivesUsed: me?.timesRevived || 0,
        activeBeacons,
        teammates,
      });
    }, 85);
    return () => window.clearInterval(id);
  }, [boss.displayName, currentUserId]);

  const bossHpPct = Math.max(0, Math.min(100, Math.round((hud.bossHp / Math.max(1, hud.bossMaxHp)) * 100)));
  const activeMon = hud.mySquad[hud.mySlotIdx] || null;
  const mins = Math.floor(hud.timeLeftSec / 60);
  const secs = String(hud.timeLeftSec % 60).padStart(2, '0');

  return (
    <div className="fixed inset-0 z-30 md:relative md:inset-auto md:z-auto w-full h-dvh overflow-hidden bg-[#060a12] select-none">
      {/* Three.js Canvas Mount */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* TOP HUD BAR (Top-Left Boss Card + Top-Right Controls — exact 3-state layout) */}
      <div className="pointer-events-none absolute top-0 inset-x-0 z-20 p-2.5 sm:p-4 flex flex-wrap items-start justify-between gap-2">
        {/* Top-Left: Giant Frosted Boss Card + Compact Teammates Strip */}
        <div className="pointer-events-auto flex flex-col gap-2 w-full max-w-sm sm:max-w-md">
          <div className="rounded-2xl bg-[#0b1326]/82 backdrop-blur-xl border border-cyan-300/35 px-3.5 py-2.5 shadow-[0_12px_32px_rgba(0,0,0,0.55)]">
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-display text-sm sm:text-base font-black text-white truncate">
                  {boss.displayName}
                </span>
                <span className="px-2 py-0.5 rounded-md bg-amber-400/20 border border-amber-300/50 font-mono-num text-[10px] font-black text-amber-200 shrink-0">
                  {Number(room.boss_raid_cp || scaling.bossRaidCp).toLocaleString()} CP
                </span>
                {room.isPractice && (
                  <span className="px-2 py-0.5 rounded-md bg-cyan-500/20 border border-cyan-300/50 text-[9px] font-black text-cyan-200 uppercase">
                    PRACTICE
                  </span>
                )}
              </div>
              {raidPhase === 'victory' || raidPhase === 'shrinking' ? (
                <span className="font-mono-num text-[10px] font-black px-2 py-0.5 rounded-lg bg-rose-500/25 border border-rose-400/70 text-rose-200 uppercase">
                  DEFEATED
                </span>
              ) : (
                <span
                  className={`font-mono-num text-xs sm:text-sm font-black px-2 py-0.5 rounded-lg border ${
                    hud.enraged || raidPhase === 'defeat'
                      ? 'bg-rose-500/25 border-rose-400 text-rose-200 animate-pulse'
                      : 'bg-slate-900/80 border-amber-300/45 text-amber-200'
                  }`}
                >
                  {mins}:{secs}
                </span>
              )}
            </div>

            <div className="mt-1.5 h-3 rounded-full bg-[#070b14] border border-white/15 overflow-hidden p-0.5">
              <div
                className={`h-full rounded-full transition-all duration-150 ${
                  hud.enraged
                    ? 'bg-gradient-to-r from-rose-500 via-orange-400 to-amber-300'
                    : 'bg-gradient-to-r from-amber-400 via-yellow-300 to-cyan-300'
                }`}
                style={{ width: `${bossHpPct}%` }}
              />
            </div>

            {/* Phase 2 Shield / Break Bar */}
            {(hud.shieldState === 'active' || hud.shieldState === 'charging_shield') && (
              <div className="mt-1.5 space-y-1">
                <div className="flex items-center justify-between text-[10px] font-black uppercase">
                  <span className="text-cyan-200 inline-flex items-center gap-1">
                    <Shield className="w-3 h-3 text-amber-300" />
                    BREAK SHIELD (2.2× SUPER EFFECTIVE!)
                  </span>
                  <span
                    className={`font-mono-num px-1.5 py-0.5 rounded ${
                      hud.shieldTimeLeftSec <= 3.0
                        ? 'bg-rose-500/35 text-rose-200 animate-pulse'
                        : 'bg-cyan-500/20 text-cyan-100'
                    }`}
                  >
                    {hud.shieldTimeLeftSec.toFixed(1)}s
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[#070b14] border border-cyan-300/45 overflow-hidden p-0.5">
                  <div
                    className={`h-full rounded-full transition-all duration-100 ${
                      hud.shieldTimeLeftSec <= 3.0
                        ? 'bg-gradient-to-r from-rose-500 to-amber-300'
                        : 'bg-gradient-to-r from-cyan-400 via-sky-300 to-amber-300'
                    }`}
                    style={{
                      width: `${Math.max(0, Math.min(100, Math.round((hud.shieldHp / Math.max(1, hud.shieldMaxHp)) * 100)))}%`,
                    }}
                  />
                </div>
              </div>
            )}

            <div className="mt-1 flex items-center justify-between gap-2 text-[10px]">
              <div className="flex items-center gap-1 flex-wrap">
                <span className="text-slate-400 font-bold uppercase">2× WEAK:</span>
                {boss.weaknesses2x.map((w) => (
                  <span key={w} className="px-1.5 py-0.5 rounded bg-white/10 text-amber-200 font-black uppercase text-[9px]">
                    {w}
                  </span>
                ))}
              </div>
              <span className="font-mono-num font-bold text-slate-200 shrink-0">
                {hud.bossHp.toLocaleString()} / {hud.bossMaxHp.toLocaleString()} HP
              </span>
            </div>

            {/* Phase 3 Shared Team Sync Burst Gauge (0–100%) */}
            <div className="mt-1.5 flex items-center gap-2">
              <span className="text-[9px] font-black uppercase tracking-wider text-cyan-200 shrink-0 inline-flex items-center gap-1">
                <Zap className="w-3 h-3 text-amber-300" />
                SYNC {hud.syncGauge}%
              </span>
              <div className="flex-1 h-1.5 rounded-full bg-[#070b14] border border-cyan-400/35 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-150 ${
                    hud.syncGauge >= 100
                      ? 'bg-gradient-to-r from-cyan-300 via-amber-300 to-yellow-200 animate-pulse'
                      : 'bg-gradient-to-r from-cyan-500 to-amber-300'
                  }`}
                  style={{ width: `${Math.min(100, Math.max(0, hud.syncGauge))}%` }}
                />
              </div>
              {hud.syncGauge >= 100 && !hud.spectating && raidPhase === 'active' ? (
                <button
                  type="button"
                  onClick={triggerSyncBurst}
                  className="px-2 py-0.5 rounded-md bg-gradient-to-r from-cyan-300 to-amber-300 text-slate-950 font-black text-[9px] uppercase tracking-wider shadow cursor-pointer shrink-0"
                >
                  SYNC [E]
                </button>
              ) : hud.syncHasteActive ? (
                <span className="px-1.5 py-0.5 rounded bg-amber-400/20 border border-amber-300/50 text-[9px] font-black text-amber-200 shrink-0">
                  +20% HASTE
                </span>
              ) : null}
            </div>
          </div>

          {hud.teammates.length > 0 && (
            <div className="flex flex-col gap-1.5 max-w-[210px]">
              {hud.teammates.map((tm) => (
                <div
                  key={tm.userId}
                  className="rounded-xl bg-[#0b1326]/75 backdrop-blur-md border border-white/15 px-2.5 py-1.5 flex items-center gap-2"
                >
                  {tm.sprite && (
                    <img src={tm.sprite} alt={tm.displayName} className="w-7 h-7 object-contain shrink-0" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1 text-[10px] font-bold text-white">
                      <span className="truncate flex items-center gap-1">
                        {tm.isCpu && (
                          <span className="px-1 py-0.2 rounded bg-cyan-500/20 border border-cyan-400/45 text-[8px] font-black text-cyan-200 shrink-0">
                            CPU
                          </span>
                        )}
                        <span className="truncate">{tm.displayName.replace(/^\[CPU\]\s*/, '')}</span>
                      </span>
                      {tm.allFainted ? (
                        <span className="text-rose-300 font-black">DOWN</span>
                      ) : !tm.online ? (
                        <span className="text-amber-300 font-black">SYNC</span>
                      ) : (
                        <span className="text-cyan-300 font-mono-num">{'●'.repeat(tm.aliveCount)}{'○'.repeat(Math.max(0, 3 - tm.aliveCount))}</span>
                      )}
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-900 overflow-hidden mt-0.5">
                      <div
                        className="h-full bg-gradient-to-r from-emerald-400 to-cyan-300"
                        style={{ width: `${tm.hpPct}%` }}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Top-Right: Inline AudioControls (desktop only) + FX + 3D Quality + LIVE + Exit */}
        <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-1.5">
          <div className="hidden md:block">
            <AudioControls variant="compact" />
          </div>
          <button
            type="button"
            onClick={onToggleTeammateFx}
            className="min-h-[36px] px-2.5 py-1 rounded-xl bg-[#0b1326]/80 border border-white/15 text-[10px] font-black uppercase text-cyan-200 cursor-pointer"
          >
            FX: {teammateFxMode === 'soft' ? 'Soft' : 'Full'}
          </button>
          <button
            type="button"
            onClick={() => setQualityMode((q) => (q === 'ultra' ? 'low' : 'ultra'))}
            className="min-h-[36px] px-2.5 py-1 rounded-xl bg-[#0b1326]/80 border border-white/15 text-[10px] font-black uppercase text-amber-200 cursor-pointer"
          >
            3D: {qualityMode.toUpperCase()}
          </button>
          <span className="min-h-[36px] px-2.5 py-1 rounded-xl bg-[#0b1326]/80 border border-white/15 text-[10px] font-black uppercase inline-flex items-center gap-1.5 text-emerald-300">
            <span className={`w-2 h-2 rounded-full ${connectionState === 'connected' ? 'bg-emerald-400' : 'bg-amber-400'}`} />
            {connectionState === 'connected' ? 'LIVE' : 'SYNC'}
          </span>
          <button
            type="button"
            onClick={() => setConfirmExitOpen(true)}
            className="min-h-[36px] px-2.5 py-1 rounded-xl bg-rose-950/75 hover:bg-rose-600 border border-rose-400/50 text-rose-100 text-[10px] font-black uppercase inline-flex items-center gap-1 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" /> Exit
          </button>
        </div>
      </div>

      {/* Single brief non-strobing Sync Burst peak flash (<= 65ms, skipped under prefers-reduced-motion) */}
      {syncFlashActive && !reducedMotion && (
        <div className="pointer-events-none fixed inset-0 z-30 bg-cyan-200/25" />
      )}

      {/* Non-blocking Team Sync Burst Mini Cut-In Banner */}
      {hud.syncBanner && !finisherState && (
        <div className="pointer-events-none absolute top-32 sm:top-28 inset-x-0 z-25 flex justify-center px-4">
          <div className="-skew-x-12 px-5 py-1.5 rounded-xl bg-gradient-to-r from-cyan-500/85 via-sky-400/85 to-amber-400/90 border border-white/60 text-slate-950 font-display text-xs sm:text-sm font-black uppercase tracking-widest shadow-[0_0_32px_rgba(34,211,238,0.55)]">
            <span className="inline-block skew-x-12">⚡ {hud.syncBanner} ⚡</span>
          </div>
        </div>
      )}

      {/* Tactical Quick-Callout Pings Stack */}
      {activePings.length > 0 && !finisherState && (
        <div className="pointer-events-none absolute left-3 bottom-40 sm:bottom-36 z-20 flex flex-col gap-1.5 items-start">
          {activePings.map((pg) => {
            const meta = RAID_PING_META[pg.kind];
            return (
              <div
                key={pg.id}
                className={`rounded-xl border px-3 py-1.5 text-[11px] font-black backdrop-blur-md shadow-lg flex items-center gap-1.5 ${meta.colorClass}`}
              >
                <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                <span className="opacity-80">{pg.senderName}:</span>
                <span>{meta.label}</span>
              </div>
            );
          })}
        </div>
      )}

      {/* Boss Telegraph Warning Banner (Clear below Top Utility Row on mobile!) */}
      {hud.activeBanner && !finisherState && (
        <div className="pointer-events-none absolute top-36 sm:top-24 inset-x-0 z-20 flex justify-center px-4">
          <div className="px-4 py-1.5 rounded-full bg-rose-950/85 border border-rose-400/75 text-rose-100 font-display text-xs sm:text-sm font-black uppercase tracking-wider shadow-[0_0_24px_rgba(244,63,94,0.45)] flex items-center gap-2">
            <Flame className="w-4 h-4 text-amber-300" />
            {hud.activeBanner}
          </div>
        </div>
      )}

      {/* Floating Damage & Perfect Dodge Popups */}
      <div className="pointer-events-none absolute top-40 inset-x-0 z-20 flex flex-col items-center gap-1">
        {popups.map((pop) => (
          <div
            key={pop.id}
            className={`px-3 py-1 rounded-full font-mono-num text-xs sm:text-sm font-black shadow-lg ${
              pop.tone === 'super'
                ? 'bg-amber-400 text-slate-950'
                : pop.tone === 'dodge'
                  ? 'bg-cyan-400 text-slate-950'
                  : pop.tone === 'boss'
                    ? 'bg-rose-600 text-white'
                    : pop.tone === 'crit'
                      ? 'bg-yellow-300 text-slate-950'
                      : 'bg-slate-900/85 text-cyan-200 border border-white/20'
            }`}
          >
            {pop.text}
          </div>
        ))}
      </div>

      {/* Opening Spectacle Banner */}
      {introActive && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-end pb-24 pointer-events-none">
          <div className="rounded-2xl bg-[#0b1326]/85 backdrop-blur-md border border-amber-300/60 px-6 py-3 text-center space-y-1 shadow-[0_0_40px_rgba(250,204,21,0.3)]">
            <div className="text-[10px] font-black uppercase tracking-[0.25em] text-cyan-300">
              {scaling.tierLabel}
            </div>
            <div className="font-display text-2xl sm:text-3xl font-black text-white">
              GIANT {boss.displayName.toUpperCase()} DESCENDS!
            </div>
            {introCanSkip && (
              <button
                type="button"
                onClick={() => {
                  simRef.current.introDoneAtMs = performance.now();
                  setIntroActive(false);
                  setRaidPhase((p) => (p === 'intro' ? 'active' : p));
                }}
                className="pointer-events-auto mt-1 px-3 py-1 rounded-lg bg-white/10 text-[10px] font-bold text-slate-200 cursor-pointer"
              >
                Skip Intro (Space)
              </button>
            )}
          </div>
        </div>
      )}

      {/* Teammate Revive Ring Directional Alert Pill (for living teammates) */}
      {!hud.spectating && hud.activeBeacons.length > 0 && !finisherState && (
        <div className="pointer-events-none absolute top-36 sm:top-32 right-3 z-20 flex flex-col gap-1.5 items-end">
          {hud.activeBeacons.map((b) => (
            <div
              key={b.downedUserId}
              className="rounded-xl bg-cyan-950/85 backdrop-blur-md border border-cyan-300/65 px-3 py-1.5 text-[11px] font-black text-cyan-100 shadow-[0_0_20px_rgba(34,211,238,0.35)] flex items-center gap-2"
            >
              <HeartPulse className="w-4 h-4 text-amber-300 animate-pulse" />
              <span>
                REVIVE {b.displayName.toUpperCase()} • {b.progressPct > 0 ? `${b.progressPct}%` : `${b.distMeters}m ${b.dirLabel}`}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Spectating / Downed Awaiting Revive Banner when all 3 faint */}
      {hud.spectating && !finisherState && (
        <div className="pointer-events-none absolute bottom-28 inset-x-0 z-20 flex justify-center px-4">
          <div className="rounded-2xl bg-[#0b1326]/85 backdrop-blur-md border border-cyan-400/50 px-5 py-2.5 text-center text-xs sm:text-sm font-bold text-cyan-100 flex items-center gap-2">
            {hud.awaitingRevive ? (
              <>
                <HeartPulse className="w-4 h-4 text-amber-300 animate-pulse" />
                DOWNED • AWAITING REVIVE — A teammate can stand in your cyan ring (2.5s) to revive you at 40% HP! ({RAID_MAX_REVIVES_PER_PLAYER - hud.myRevivesUsed} revives left)
              </>
            ) : (
              <>
                <Eye className="w-4 h-4 text-cyan-300" />
                All 3 fainted — cheering your team! You still earn the Catch Reward on victory.
              </>
            )}
          </div>
        </div>
      )}

      {/* BOTTOM CONTROLS BAR (3-Pokémon Switch Strip + 4 Moves + Dodge/Protect + Mobile Thumbstick) */}
      {!finisherState && (
        <div className="pointer-events-none absolute bottom-0 inset-x-0 z-20 p-2.5 sm:p-4 flex flex-col gap-2">
          {/* Mobile Virtual Thumbstick (left, portrait only — replaced by Analog Joystick in landscape) + Squad Switch Strip */}
          <div className="flex items-end justify-between gap-2">
            {/* Touch Thumbstick (<1024px portrait fallback) */}
            <div
              className="hide-mobile-landscape pointer-events-auto lg:hidden w-24 h-24 rounded-full bg-[#0b1326]/65 border border-cyan-400/45 flex items-center justify-center touch-none"
              style={{ touchAction: 'none' }}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                const rect = e.currentTarget.getBoundingClientRect();
                joystickRef.current = {
                  active: true,
                  dx: 0,
                  dz: 0,
                  originX: rect.left + rect.width / 2,
                  originY: rect.top + rect.height / 2,
                };
              }}
              onPointerMove={(e) => {
                if (!joystickRef.current.active) return;
                const dx = Math.max(-1, Math.min(1, (e.clientX - joystickRef.current.originX) / 36));
                const dz = Math.max(-1, Math.min(1, (e.clientY - joystickRef.current.originY) / 36));
                joystickRef.current.dx = dx;
                joystickRef.current.dz = dz;
              }}
              onPointerUp={() => {
                joystickRef.current.active = false;
                joystickRef.current.dx = 0;
                joystickRef.current.dz = 0;
              }}
              onPointerCancel={() => {
                joystickRef.current.active = false;
                joystickRef.current.dx = 0;
                joystickRef.current.dz = 0;
              }}
            >
              <span className="w-9 h-9 rounded-full bg-cyan-400/35 border border-cyan-200/70 flex items-center justify-center text-[9px] font-black text-cyan-100">
                MOVE
              </span>
            </div>

            {/* 3-Pokémon Squad Switch Strip ([Q]) */}
            <div className="pointer-events-auto flex items-center gap-1.5 mx-auto">
              {hud.mySquad.map((mon, idx) => {
                const isActive = idx === hud.mySlotIdx;
                const fainted = mon.hp <= 0;
                const pct = Math.max(0, Math.min(100, Math.round((mon.hp / Math.max(1, mon.maxHp)) * 100)));
                return (
                  <button
                    key={`${mon.displayName}-${idx}`}
                    type="button"
                    disabled={fainted || isActive || hud.switchCdPct > 0}
                    onClick={() => switchPokemon(idx)}
                    className={`min-h-[44px] px-2.5 py-1.5 rounded-xl border flex items-center gap-2 transition-all cursor-pointer ${
                      isActive
                        ? 'bg-cyan-500/20 border-cyan-300 shadow-[0_0_16px_rgba(34,211,238,0.3)]'
                        : fainted
                          ? 'bg-slate-950/70 border-slate-800 opacity-45 cursor-not-allowed'
                          : 'bg-[#0b1326]/80 border-white/15 hover:border-amber-300/60'
                    }`}
                  >
                    <img src={mon.artworkUrl} alt={mon.displayName} className="w-7 h-7 object-contain shrink-0" />
                    <div className="text-left min-w-[58px]">
                      <div className="text-[10px] font-black text-white truncate max-w-[74px]">
                        {mon.displayName}
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-900 overflow-hidden mt-0.5">
                        <div className="h-full bg-emerald-400" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  </button>
                );
              })}
              <span className="hidden sm:inline-flex px-2 py-1 rounded-lg bg-[#0b1326]/75 border border-white/15 text-[10px] font-mono-num font-bold text-slate-300">
                [Q] Swap
              </span>

              {/* Quick-Callout Ping Drawer Toggle (mobile + desktop) & Sync [E] mobile trigger */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setPingDrawerOpen((v) => !v)}
                  className="min-h-[44px] px-3 py-1.5 rounded-xl bg-[#0b1326]/85 border border-cyan-400/45 hover:border-amber-300/70 text-[10px] font-black uppercase text-cyan-200 inline-flex items-center gap-1 cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  PING
                </button>
                {pingDrawerOpen && (
                  <div className="absolute bottom-12 right-0 z-30 w-44 rounded-2xl bg-[#0b1326]/95 backdrop-blur-xl border border-white/20 p-1.5 flex flex-col gap-1 shadow-2xl">
                    {(Object.keys(RAID_PING_META) as RaidPingKind[]).map((k) => {
                      const m = RAID_PING_META[k];
                      return (
                        <button
                          key={k}
                          type="button"
                          onClick={() => sendQuickPing(k)}
                          className={`min-h-[44px] px-2.5 py-1.5 rounded-xl border text-[10px] font-black uppercase text-left flex items-center justify-between cursor-pointer ${m.colorClass}`}
                        >
                          <span>{m.label}</span>
                          <span className="hidden sm:inline font-mono-num opacity-75">[{m.key}]</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {hud.syncGauge >= 100 && !hud.spectating && (
                <button
                  type="button"
                  onClick={triggerSyncBurst}
                  className="min-h-[44px] px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-cyan-400 via-sky-300 to-amber-300 text-slate-950 font-black text-[11px] uppercase tracking-wider shadow-[0_0_22px_rgba(34,211,238,0.45)] animate-pulse cursor-pointer"
                >
                  ⚡ SYNC [E]
                </button>
              )}
            </div>
          </div>

          {/* 4 Move Buttons ([1]–[4] + I/J/K/L) + Dodge (Space) + Protect (H) + Bottom-Right Back/Exit */}
          {!hud.spectating && activeMon && raidPhase === 'active' && (
            <div className="hide-mobile-landscape pointer-events-auto w-full flex flex-wrap items-center justify-between gap-2 pb-[env(safe-area-inset-bottom)]">
              <div className="flex-1 min-w-0 w-full max-w-4xl mx-auto rounded-2xl bg-[#0b1326]/86 backdrop-blur-xl border border-white/15 p-1.5 sm:p-2 grid grid-cols-2 sm:grid-cols-6 gap-1.5">
                {activeMon.moves.slice(0, 4).map((mv, idx) => {
                  const cd = hud.myMoveCdPct[idx] || 0;
                  return (
                    <button
                      key={String(mv.id || idx)}
                      type="button"
                      disabled={cd > 0}
                      onClick={() => castMove(idx as 0 | 1 | 2 | 3)}
                      className="relative overflow-hidden min-h-[48px] px-2.5 py-1.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-cyan-400/40 text-left flex flex-col justify-between cursor-pointer disabled:opacity-70"
                    >
                      {cd > 0 && (
                        <div
                          className="pointer-events-none absolute inset-0 bg-slate-950/75"
                          style={{ height: `${cd}%` }}
                        />
                      )}
                      <div className="relative z-10 flex items-center justify-between text-[9px] font-mono-num font-black text-cyan-300">
                        <span>[{idx + 1}]</span>
                        <span className="uppercase text-amber-200">{mv.type_name}</span>
                      </div>
                      <div className="relative z-10 text-[11px] font-black text-white truncate">
                        {mv.display_name}
                      </div>
                    </button>
                  );
                })}

                <button
                  type="button"
                  disabled={hud.dodgeCdPct > 0}
                  onClick={triggerDodge}
                  className={`relative overflow-hidden min-h-[48px] px-2.5 py-1.5 rounded-xl border text-left flex flex-col justify-between cursor-pointer ${
                    hud.perfectBuffReady
                      ? 'bg-cyan-500/25 border-cyan-300 text-cyan-100'
                      : 'bg-slate-900/90 border-amber-400/45 text-amber-200'
                  }`}
                >
                  {hud.dodgeCdPct > 0 && (
                    <div className="pointer-events-none absolute inset-0 bg-slate-950/75" style={{ height: `${hud.dodgeCdPct}%` }} />
                  )}
                  <div className="relative z-10 flex items-center justify-between text-[9px] font-mono-num font-black">
                    <span>[SPACE]</span>
                    <Wind className="w-3 h-3" />
                  </div>
                  <div className="relative z-10 text-[11px] font-black text-white">
                    {hud.perfectBuffReady ? 'DODGE +25%' : 'DODGE'}
                  </div>
                </button>

                <button
                  type="button"
                  disabled={hud.protectCdPct > 0}
                  onClick={triggerProtect}
                  className="relative overflow-hidden min-h-[48px] px-2.5 py-1.5 rounded-xl bg-slate-900/90 border border-emerald-400/45 text-emerald-200 text-left flex flex-col justify-between cursor-pointer"
                >
                  {hud.protectCdPct > 0 && (
                    <div className="pointer-events-none absolute inset-0 bg-slate-950/75" style={{ height: `${hud.protectCdPct}%` }} />
                  )}
                  <div className="relative z-10 flex items-center justify-between text-[9px] font-mono-num font-black">
                    <span>[H]</span>
                    <Shield className="w-3 h-3" />
                  </div>
                  <div className="relative z-10 text-[11px] font-black text-white">PROTECT</div>
                </button>
              </div>

              {/* Bottom-Right Back & Exit Buttons */}
              <div className="hidden lg:flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmExitOpen(true)}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#0b1326]/82 hover:bg-slate-800 border border-white/15 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5 text-cyan-300" /> Back
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmExitOpen(true)}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-rose-950/75 hover:bg-rose-600 border border-rose-400/45 text-xs font-bold text-rose-100 inline-flex items-center gap-1 cursor-pointer"
                >
                  ✕ Exit
                </button>
              </div>
            </div>
          )}

          {/* Mobile Landscape Analog Joystick (Left) + Diamond Gamepad (Right) + Attacks Strip */}
          {!hud.spectating && activeMon && raidPhase === 'active' && !finisherState && (
            <div className="battle-landscape-only flex-col w-full gap-1 pointer-events-none">
              <div className="w-full flex items-end justify-between px-2">
                <div className="pointer-events-auto">
                  <MobileAnalogJoystick
                    onMove={(dir) => {
                      const active = Math.abs(dir.x) > 0.01 || Math.abs(dir.y) > 0.01;
                      joystickRef.current.active = active;
                      joystickRef.current.dx = dir.x;
                      joystickRef.current.dz = dir.y;
                    }}
                  />
                </div>
                <div className="pointer-events-auto">
                  <MobileDiamondGamepad
                    moves={activeMon.moves.slice(0, 4).map((mv, idx) => ({
                      id: mv.id ?? idx,
                      name: mv.display_name,
                      type: mv.type_name || 'normal',
                      power: mv.power || null,
                      pp: null,
                      cooldownSec: (hud.myMoveCdPct[idx] || 0) > 0 ? 1 : 0,
                      disabled: (hud.myMoveCdPct[idx] || 0) > 0,
                    }))}
                    protectCooldownSec={hud.protectCdPct > 0 ? 1 : 0}
                    dodgeCooldownSec={hud.dodgeCdPct > 0 ? 1 : 0}
                    onAttack={(idx) => castMove(idx as 0 | 1 | 2 | 3)}
                    onProtect={triggerProtect}
                    onDodge={triggerDodge}
                  />
                </div>
              </div>
              <div className="pointer-events-auto w-full">
                <MobileAttacksStatusStrip
                  moves={activeMon.moves.slice(0, 4).map((mv, idx) => ({
                    id: mv.id ?? idx,
                    name: mv.display_name,
                    type: mv.type_name || 'normal',
                    power: mv.power || null,
                  }))}
                />
              </div>
            </div>
          )}

          {/* Mobile Portrait Auto-Rotate Prompt */}
          <MobileRotatePromptOverlay onExitToHub={() => setConfirmExitOpen(true)} />
        </div>
      )}

      {/* STATE 2A — SHRINKING VORTEX BANNER OVER LIVE 3D STADIUM */}
      {raidPhase === 'shrinking' && (
        <div className="pointer-events-none fixed inset-x-0 bottom-28 z-30 flex justify-center px-4">
          <div className="rounded-2xl bg-[#0b1326]/85 backdrop-blur-xl border border-cyan-300/60 px-6 py-3 text-center shadow-[0_0_40px_rgba(34,211,238,0.4)]">
            <div className="text-[10px] font-black uppercase tracking-[0.28em] text-cyan-300">
              RAID BOSS DEFEATED • NORMALIZING CP
            </div>
            <div className="font-display text-lg sm:text-2xl font-black text-amber-300">
              Shrinking {boss.displayName} to Standard Scale...
            </div>
          </div>
        </div>
      )}

      {/* STATE 2B — VICTORY & AUTO-GRANT MODAL OVER LIVE 3D STADIUM (NO CATCH MINIGAME) */}
      {raidPhase === 'victory' && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="raid-victory-modal"
          className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#050a14]/45"
        >
          <div className="w-full max-w-lg rounded-3xl p-[1px] bg-gradient-to-br from-cyan-400/75 via-emerald-300/40 to-amber-300/75 shadow-[0_24px_80px_rgba(0,0,0,0.75)]">
            <div className="relative overflow-hidden rounded-[calc(1.5rem-1px)] bg-[#0a1326]/88 backdrop-blur-xl p-6 sm:p-7 text-center space-y-4">
              {/* Confetti accents */}
              {!reducedMotion && (
                <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-24 overflow-hidden">
                  <span className="absolute left-[14%] top-4 w-2 h-2 rounded-sm bg-amber-300 rotate-12 opacity-85" />
                  <span className="absolute left-[26%] top-9 w-1.5 h-3 rounded-sm bg-cyan-300 -rotate-45 opacity-80" />
                  <span className="absolute left-[74%] top-5 w-2 h-2 rounded-full bg-emerald-300 opacity-85" />
                  <span className="absolute left-[84%] top-10 w-1.5 h-3 rounded-sm bg-amber-400 rotate-45 opacity-80" />
                  <span className="absolute left-[38%] top-3 w-1.5 h-1.5 rounded-full bg-yellow-200 opacity-90" />
                  <span className="absolute left-[62%] top-4 w-2 h-1.5 rounded-sm bg-sky-300 -rotate-12 opacity-85" />
                </div>
              )}
              <div className="relative z-10 space-y-0.5">
                <div className="font-display text-3xl sm:text-4xl font-black tracking-wide text-amber-300 drop-shadow-[0_0_22px_rgba(250,204,21,0.5)]">
                  VICTORY!
                </div>
                <div className="text-xs font-black uppercase tracking-[0.26em] text-cyan-200">
                  RAID BOSS DEFEATED
                </div>
              </div>

              {/* Shrunk Boss on Glowing Pedestal */}
              <div className="relative flex flex-col items-center justify-center py-1">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-3 rounded-full bg-gradient-to-r from-cyan-400/30 via-amber-300/30 to-emerald-400/25 blur-2xl"
                />
                <img
                  src={boss.artworkUrl}
                  alt={boss.displayName}
                  className="relative z-10 w-32 h-32 sm:w-40 sm:h-40 object-contain drop-shadow-[0_12px_24px_rgba(0,0,0,0.75)]"
                />
                <div className="relative z-0 -mt-3 w-40 h-5 rounded-[100%] bg-gradient-to-r from-cyan-400/35 via-amber-300/65 to-cyan-400/35 border border-amber-300/70 shadow-[0_0_24px_rgba(250,204,21,0.45)]" />
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3.5">
                <span className="font-mono-num text-3xl font-black text-amber-300">
                  {Number(room.reward_cp || scaling.rewardCp).toLocaleString()} CP
                </span>
                <div className="text-left border-l border-white/15 pl-3.5">
                  <div className="font-display text-lg font-black text-white">{boss.displayName}</div>
                  <div className="text-[11px] font-bold uppercase text-slate-300">
                    {boss.types.join(' / ')}
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <span className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/70 text-emerald-200 font-black text-[11px] uppercase tracking-wider shadow-[0_0_18px_rgba(16,185,129,0.28)]">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300" />
                  AUTOMATICALLY ADDED TO MY POKÉMON
                </span>
                <p className="text-[11px] text-slate-300">
                  Raid rewards processed. Shrunk to standard scale and added directly to storage.
                </p>
              </div>

              <div className="rounded-2xl bg-[#070b14]/75 border border-white/12 p-3 grid grid-cols-4 gap-2 text-center">
                <div>
                  <div className="font-mono-num text-xs sm:text-sm font-black text-amber-300">
                    +{scaling.coinsReward.toLocaleString()}
                  </div>
                  <div className="text-[9px] font-bold text-slate-400">PokéCoins</div>
                </div>
                <div>
                  <div className="font-mono-num text-xs sm:text-sm font-black text-cyan-300">
                    +{scaling.xpReward}
                  </div>
                  <div className="text-[9px] font-bold text-slate-400">Trainer XP</div>
                </div>
                <div>
                  <div className="font-mono-num text-xs sm:text-sm font-black text-fuchsia-300">3×</div>
                  <div className="text-[9px] font-bold text-slate-400">Rare Candy</div>
                </div>
                <div>
                  <div className="font-mono-num text-xs sm:text-sm font-black text-amber-200">1×</div>
                  <div className="text-[9px] font-bold text-slate-400">Golden Razz</div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => (onSendToSquad ? onSendToSquad() : onExit())}
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-gradient-to-r from-emerald-400 via-teal-300 to-cyan-300 hover:brightness-110 text-slate-950 font-black text-[11px] uppercase tracking-wider cursor-pointer"
                >
                  Send to Squad
                </button>
                <button
                  type="button"
                  onClick={() => (onReplayRaid ? onReplayRaid() : onExit())}
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-cyan-400/50 text-cyan-100 font-black text-[11px] uppercase tracking-wider cursor-pointer"
                >
                  Replay Raid
                </button>
                <button
                  type="button"
                  onClick={onExit}
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-900/85 hover:bg-slate-800 border border-amber-300/45 text-amber-100 font-black text-[11px] uppercase tracking-wider cursor-pointer"
                >
                  Exit to Hub
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* STATE 3 — DEFEAT MODAL OVER DIMMED LIVE 3D STADIUM (ZERO BOSS GRANT + CONSOLATION) */}
      {raidPhase === 'defeat' && endSummary && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="raid-defeat-modal"
          className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#09040a]/55"
        >
          <div className="w-full max-w-lg rounded-3xl p-[1px] bg-gradient-to-br from-rose-500/75 via-amber-400/35 to-rose-900/75 shadow-[0_24px_80px_rgba(0,0,0,0.8)]">
            <div className="rounded-[calc(1.5rem-1px)] bg-[#110c19]/90 backdrop-blur-xl p-6 sm:p-7 text-center space-y-4">
              <div className="space-y-1">
                <div className="font-display text-3xl sm:text-4xl font-black tracking-wide text-rose-400 inline-flex items-center gap-2.5 drop-shadow-[0_0_20px_rgba(244,63,94,0.45)]">
                  <ShieldOff className="w-8 h-8 text-rose-400" />
                  DEFEAT
                </div>
                <div className="text-xs font-black uppercase tracking-[0.22em] text-amber-300">
                  {endSummary.defeatReason || 'RAID TIME EXPIRED / SQUAD FAINTED'}
                </div>
              </div>

              <div className="rounded-2xl bg-rose-950/40 border border-rose-400/40 p-3.5 space-y-2">
                <div className="flex items-center justify-between text-xs font-black">
                  <span className="font-mono-num text-white">
                    {endSummary.bossRemainingHp.toLocaleString()} / {endSummary.bossMaxHp.toLocaleString()}
                  </span>
                  <span className="text-[10px] uppercase tracking-wider text-rose-200">
                    HP REMAINING
                  </span>
                </div>
                <div className="h-2.5 rounded-full bg-[#070b14] border border-white/10 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-rose-500 to-amber-400"
                    style={{
                      width: `${Math.max(
                        0,
                        Math.min(100, Math.round((endSummary.bossRemainingHp / Math.max(1, endSummary.bossMaxHp)) * 100))
                      )}%`,
                    }}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <span className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-rose-500/15 border border-rose-400/45 text-rose-200 font-black text-[11px] uppercase tracking-wider">
                  <Lock className="w-3.5 h-3.5" />
                  NO BOSS REWARD GRANTED
                </span>
                <p className="text-[11px] text-slate-300">
                  The raid boss was not defeated. Practice and upgrade your squad before attempting again.
                </p>
              </div>

              <div className="rounded-2xl bg-[#070b14]/75 border border-white/12 p-3 space-y-1.5">
                <div className="text-[9px] font-black uppercase tracking-widest text-slate-400">
                  CONSOLATION REWARDS
                </div>
                <div className="flex items-center justify-center gap-5 font-mono-num text-xs sm:text-sm font-black">
                  <span className="text-amber-300 inline-flex items-center gap-1">
                    <Coins className="w-3.5 h-3.5" /> +150 PokéCoins
                  </span>
                  <span className="text-cyan-300">+75 Trainer XP</span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => (onReplayRaid ? onReplayRaid() : onExit())}
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-gradient-to-r from-rose-600 to-rose-500 hover:brightness-110 text-white font-black text-[11px] uppercase tracking-wider cursor-pointer"
                >
                  Retry Raid
                </button>
                <button
                  type="button"
                  onClick={() => (onEditSquad ? onEditSquad() : onSendToSquad ? onSendToSquad() : onExit())}
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-amber-300/60 text-amber-100 font-black text-[11px] uppercase tracking-wider cursor-pointer"
                >
                  Edit Squad
                </button>
                <button
                  type="button"
                  onClick={onExit}
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-900/85 hover:bg-slate-800 border border-white/20 text-slate-200 font-black text-[11px] uppercase tracking-wider cursor-pointer"
                >
                  Exit to Hub
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Ultra Cinema v2 Group Finisher Overlay */}
      {finisherState && (
        <FinisherCinematicOverlay
          mode="raid"
          cinematicMode={finisherState.mode}
          phase={finisherState.phase}
          isMatchEnd={true}
          canSkip={finisherState.canSkip}
          reducedMotion={reducedMotion}
          winnerName={finisherState.winner.name}
          winnerPokemonId={finisherState.winner.pokemonId}
          winnerArtworkUrl={finisherState.winner.artworkUrl}
          loserName={finisherState.loser.name}
          finishingMoveName={finisherState.moveName}
          finishingMoveType={finisherState.moveType}
          scoreLabel={finisherState.scoreLabel}
          eyebrowLabel={finisherState.eyebrowLabel}
          impactFlashActive={finisherState.impactFlashActive}
          recallProgress={finisherState.recallProgress}
          exitFadeProgress={finisherState.exitFadeProgress}
          isPlayerWinner={finisherState.isPlayerWinner}
          onSkip={() => {
            if (!simRef.current.finisher) return;
            simRef.current.finisher = beginUltraFinisherSkip(simRef.current.finisher);
            setFinisherState(simRef.current.finisher);
          }}
        />
      )}

      {/* Exit Confirmation Modal */}
      {confirmExitOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
        >
          <div className="w-full max-w-sm rounded-2xl bg-[#0b1326]/95 border border-white/15 p-5 space-y-4 text-center">
            <h3 className="font-display text-lg font-black text-white">Leave Active PokéRaid?</h3>
            <p className="text-xs text-slate-300">
              Leaving mid-raid forfeits your Catch Reward for this run.
            </p>
            <div className="flex items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmExitOpen(false)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-800 text-slate-200 text-xs font-bold cursor-pointer"
              >
                Stay in Battle
              </button>
              <button
                type="button"
                onClick={onExit}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-black uppercase cursor-pointer"
              >
                Leave Raid
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
