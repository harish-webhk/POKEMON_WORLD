import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowLeftRight,
  Clock,
  Crown,
  FastForward,
  Flame,
  Home,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  ScrollText,
  Shield,
  ShieldAlert,
  Sparkles,
  Swords,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import {
  buildArena2DMatchReport,
  createArena2DBattleState,
  deployPendingArenaReplacement,
  fireArena2DMove,
  getActiveArenaUnit,
  stepArena2DBattle,
  switchArena2DPokemon,
  triggerArena2DProtect,
} from '../../arena2d/arena2dBattleEngine.js';
import {
  advanceKoFinisherState,
  beginKoFinisherSkipFade,
  createKoFinisherState,
} from '../../three/arena3d/Arena3DKoFinisher.ts';
import {
  getCinematicKoMode,
  resolveAdaptiveCallout,
} from '../../lib/finisherCinematic.ts';
import {
  ARENA_MOVEMENT_KEYS,
  buildKeyboardGuideViewModel,
  computeMovementVectorFromKeys,
  executeArena2DKeyAction,
  isArenaControlKey,
  isEditableTarget,
  normalizeArenaKey,
  resolveBattleKeyAction,
} from '../../arena2d/arena2dControls.js';
import { grantPackTokens, recordArena2DMatchHistory } from '../../arena2d/arena2dProgression.js';
import { getAvatarUrl } from '../../data/avatars.js';
import {
  submitArena2DAction,
  subscribeArena2DActions,
  syncArena2DOnlineState,
} from '../../services/arena2dService.js';
import {
  getSoundSettings,
  playSound,
  setSoundEnabled,
  subscribeSoundSettings,
} from '../../services/soundManager.js';
import { playMatchStartOnce, playPokemonCry, playSfx } from '../../lib/audioEngine.ts';
import { useBattleBgmLock } from '../../context/AudioContext.tsx';
import AudioControls from '../AudioControls.tsx';
import ArenaBackButton from './ArenaBackButton.jsx';
import ArenaContinueButton from './ArenaContinueButton.jsx';
import Arena2DMatchResults from './Arena2DMatchResults.jsx';
import PokemonImage from '../PokemonImage.jsx';
import PokemonTypes, { TypeBadge } from '../PokemonTypes.jsx';
import BattleDefeatSequence from '../battle/animations/BattleDefeatSequence.jsx';
import BattleVictorySequence from '../battle/animations/BattleVictorySequence.jsx';
import HPBarAnimation from '../battle/animations/HPBarAnimation.jsx';
import { prefersReducedMotionSafe } from '../battle/animations/typeEffectConfig.js';
import Arena3DBattlefield from '../arena3d/Arena3DBattlefield.jsx';
import Arena2DKeyboardGuide from './Arena2DKeyboardGuide.jsx';
import {
  MobileAnalogJoystick,
  MobileAttacksStatusStrip,
  MobileDiamondGamepad,
  MobileRotatePromptOverlay,
} from '../battle/MobileLandscapeBattleOverlay.tsx';
import {
  ARENA_3D_QUALITY_PRESETS,
  loadArena3DSettings,
  saveArena3DSettings,
  subscribeArena3DSettings,
} from '../../arena2d/arena3dSettings.js';

const MOVE_BAR_COLORS = {
  fire: 'from-orange-600/90 to-red-700/90 border-orange-400',
  water: 'from-sky-600/90 to-blue-700/90 border-sky-400',
  electric: 'from-amber-500/90 to-yellow-600/90 border-yellow-300',
  grass: 'from-emerald-600/90 to-green-700/90 border-emerald-400',
  ice: 'from-cyan-500/90 to-sky-600/90 border-cyan-300',
  psychic: 'from-fuchsia-600/90 to-purple-700/90 border-fuchsia-400',
  fighting: 'from-rose-600/90 to-red-800/90 border-rose-400',
  ghost: 'from-violet-700/90 to-indigo-900/90 border-violet-400',
  dragon: 'from-indigo-600/90 to-blue-900/90 border-indigo-400',
  steel: 'from-slate-500/90 to-cyan-800/90 border-slate-300',
  dark: 'from-zinc-700/90 to-slate-950/95 border-zinc-400',
  fairy: 'from-pink-500/90 to-rose-700/90 border-pink-300',
  poison: 'from-purple-600/90 to-fuchsia-900/90 border-purple-400',
  ground: 'from-amber-700/90 to-yellow-900/90 border-amber-400',
  flying: 'from-sky-500/90 to-indigo-700/90 border-sky-300',
  bug: 'from-lime-600/90 to-emerald-800/90 border-lime-400',
  rock: 'from-stone-600/90 to-amber-900/90 border-stone-400',
  normal: 'from-slate-600/90 to-slate-800/90 border-slate-400',
};

function formatDuration(sec = 0) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export default function Arena2DLiveBattle({
  teamA,
  teamB,
  playerA = { id: 'p1', name: 'Trainer', avatarKey: 'pikachu' },
  playerB = { id: 'cpu', name: 'PokéBot', avatarKey: 'charizard' },
  arenaKey = 'grass',
  environmentEffectsEnabled = true,
  vsCpu = true,
  cpuDifficulty = 'normal',
  mode = 'quick',
  localSide = 'A',
  onlineRoomId = null,
  rematchNonce = 0,
  storyChapter = null,
  towerFloorClearedPrompt = null,
  squadChallengeRewards = null,
  typeMatrix = [],
  onBattleComplete = null,
  onResultsReady = null,
  onRematch = null,
  onContinue = null,
  onChangeTeam,
  onChangeArena = null,
  onChooseOpponent = null,
  onBackToHub = null,
  onBack = null,
  onReturnHome,
  extraResultActions = null,
}) {
  const containerRef = useRef(null);
  const engineRef = useRef(null);
  const keysPressedRef = useRef(new Set());
  const dpadDirRef = useRef({ x: 0, y: 0 });
  const remoteMoveDirRef = useRef({ x: 0, y: 0 });
  const lastMoveSyncRef = useRef({ x: 0, y: 0, ts: 0 });
  const reportedRef = useRef(false);
  const resultsReadyNotifiedRef = useRef(false);
  const prevAudioTrackerRef = useRef({
    faintedCount: 0,
    activeKeyA: null,
    activeKeyB: null,
    protectRippleA: false,
    protectRippleB: false,
  });

  // Hard guard: online friend rooms are ALWAYS human P1 vs human P2 — NEVER let CPU AI take over!
  const effectiveVsCpu = Boolean(onlineRoomId) ? false : Boolean(vsCpu);
  const controlledSide = !effectiveVsCpu && localSide === 'B' ? 'B' : 'A';
  const controlledSideRef = useRef(controlledSide);
  controlledSideRef.current = controlledSide;
  const onlineChannelRef = useRef(null);
  const lastHostStateSyncRef = useRef(0);
  const seenRemoteActionKeysRef = useRef(new Set());

  const [renderTick, setRenderTick] = useState(0);
  const [countdownStep, setCountdownStep] = useState(3); // 3 -> 2 -> 1 -> 0 (GO) -> -1 (LIVE)
  const [speedMultiplier, setSpeedMultiplier] = useState(1);
  const [showLog, setShowLog] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [soundOn, setSoundOn] = useState(() => getSoundSettings().enabled);
  const [arena3dSettings, setArena3dSettings] = useState(() => loadArena3DSettings());
  const [finaleHolding, setFinaleHolding] = useState(false);
  const [finisherState, setFinisherState] = useState(null);
  const [pendingLeaveAction, setPendingLeaveAction] = useState(null); // null | 'back' | 'home'
  const finaleTimerRef = useRef(null);
  const finisherRef = useRef(null);
  const finisherStingTimerRef = useRef(null);
  const triggeredKoIdsRef = useRef(new Set());
  const finisherAudioPhasesRef = useRef(new Set());
  const winnerStingPlayedRef = useRef(false);
  const pendingMatchResultRef = useRef(null);
  const matchFinisherPendingRef = useRef(false);
  const hasNavigatedRef = useRef(false);

  const battleKey = `${mode}-${arenaKey}-${rematchNonce}-${teamA?.map((m) => m.pokemon_id).join(',')}-${teamB?.map((m) => m.pokemon_id).join(',')}`;
  const lastBattleKeyRef = useRef(null);

  // Initialize deterministic 2D engine state synchronously on first render and whenever match inputs change
  const initBattle = useCallback(() => {
    if (finaleTimerRef.current) {
      clearTimeout(finaleTimerRef.current);
      finaleTimerRef.current = null;
    }
    if (finisherStingTimerRef.current) {
      clearTimeout(finisherStingTimerRef.current);
      finisherStingTimerRef.current = null;
    }
    finisherRef.current = null;
    triggeredKoIdsRef.current = new Set();
    finisherAudioPhasesRef.current = new Set();
    winnerStingPlayedRef.current = false;
    pendingMatchResultRef.current = null;
    matchFinisherPendingRef.current = false;
    hasNavigatedRef.current = false;
    setFinisherState(null);
    setFinaleHolding(false);
    setPendingLeaveAction(null);
    reportedRef.current = false;
    resultsReadyNotifiedRef.current = false;
    keysPressedRef.current.clear();
    dpadDirRef.current = { x: 0, y: 0 };
    lastMoveSyncRef.current = { x: 0, y: 0, ts: 0 };
    lastBattleKeyRef.current = battleKey;
    engineRef.current = createArena2DBattleState({
      teamA,
      teamB,
      playerA,
      playerB,
      arenaKey,
      environmentEffectsEnabled,
      vsCpu: effectiveVsCpu,
      cpuDifficulty,
      mode,
      typeMatrix,
      seed: onlineRoomId ? `arena3d-online-${onlineRoomId}` : `arena2d-${mode}-${Date.now()}`,
    });
    engineRef.current.deferRespawnOnFaint = true;
    const initA = getActiveArenaUnit(engineRef.current, 'A');
    const initB = getActiveArenaUnit(engineRef.current, 'B');
    prevAudioTrackerRef.current = {
      faintedCount: 0,
      activeKeyA: initA ? `${initA.slotNumber}:${initA.pokemonId}` : null,
      activeKeyB: initB ? `${initB.slotNumber}:${initB.pokemonId}` : null,
      protectRippleA: false,
      protectRippleB: false,
    };
    setCountdownStep(3);
    setRenderTick((t) => t + 1);
  }, [battleKey, teamA, teamB, playerA, playerB, arenaKey, environmentEffectsEnabled, vsCpu, cpuDifficulty, mode, typeMatrix]);

  if (!engineRef.current && teamA?.length && teamB?.length) {
    lastBattleKeyRef.current = battleKey;
    engineRef.current = createArena2DBattleState({
      teamA,
      teamB,
      playerA,
      playerB,
      arenaKey,
      environmentEffectsEnabled,
      vsCpu: effectiveVsCpu,
      cpuDifficulty,
      mode,
      typeMatrix,
      seed: onlineRoomId ? `arena3d-online-${onlineRoomId}` : `arena2d-${mode}-ssr`,
    });
    engineRef.current.deferRespawnOnFaint = true;
  }

  useEffect(() => {
    if (lastBattleKeyRef.current !== battleKey) {
      initBattle();
    }
  }, [battleKey, initBattle]);

  useEffect(() => {
    const unsub = subscribeSoundSettings((s) => setSoundOn(s.enabled));
    const unsub3d = subscribeArena3DSettings((s) => setArena3dSettings(s));
    return () => {
      unsub?.();
      unsub3d?.();
      if (finaleTimerRef.current) {
        clearTimeout(finaleTimerRef.current);
        finaleTimerRef.current = null;
      }
      if (finisherStingTimerRef.current) {
        clearTimeout(finisherStingTimerRef.current);
        finisherStingTimerRef.current = null;
      }
      finisherRef.current = null;
      matchFinisherPendingRef.current = false;
    };
  }, []);

  // Suppress all looping BGM during live Arena 3D combat (SFX & PokéAPI cries stay full quality)
  useBattleBgmLock(true, 'arena3d-live-battle');

  // 3 - 2 - 1 - GO! Countdown sequence matching reference video (00:30-00:32)
  useEffect(() => {
    if (countdownStep < 0) return undefined;
    const ms = countdownStep === 0 ? 550 : 650;
    if (countdownStep > 0) {
      playSound('countdown');
    } else {
      playMatchStartOnce(`arena3d:${battleKey}`, { forceGesture: true });
      const leadA = engineRef.current ? getActiveArenaUnit(engineRef.current, 'A') : null;
      const leadB = engineRef.current ? getActiveArenaUnit(engineRef.current, 'B') : null;
      const leadIdA = leadA?.species_id || leadA?.pokemonId || leadA?.pokemon_id || leadA?.id;
      const leadIdB = leadB?.species_id || leadB?.pokemonId || leadB?.pokemon_id || leadB?.id;
      if (leadIdA) playPokemonCry(leadIdA, 0.85, leadA?.baseSpeciesId);
      if (leadIdB) {
        window.setTimeout(() => playPokemonCry(leadIdB, 0.8, leadB?.baseSpeciesId), 420);
      }
    }
    const timer = setTimeout(() => {
      setCountdownStep((c) => c - 1);
    }, ms);
    return () => clearTimeout(timer);
  }, [countdownStep]);

  // Sync validated remote player actions + low-latency Broadcast (15-20Hz) & host-authoritative HP sync
  useEffect(() => {
    if (!onlineRoomId || effectiveVsCpu) return undefined;
    const unsub = subscribeArena2DActions(onlineRoomId, (row) => {
      const state = engineRef.current;
      if (!state || !row) return;

      // Host-authoritative HP / active slot reconciliation for Guest ('B')
      if (row._broadcastEvent === 'arena_state_sync' && controlledSideRef.current === 'B') {
        const applyTeamSync = (teamArr, remoteList, activeIdx) => {
          if (!Array.isArray(teamArr) || !Array.isArray(remoteList)) return;
          remoteList.forEach((snap, idx) => {
            const unit = teamArr[idx];
            if (!unit || !snap) return;
            if (Number.isFinite(Number(snap.hp))) {
              unit.hp = Math.max(0, Math.min(unit.maxHp, Number(snap.hp)));
              unit.fainted = unit.hp <= 0 || Boolean(snap.fainted);
            }
          });
          if (Number.isInteger(activeIdx) && activeIdx >= 0 && activeIdx < teamArr.length) {
            return activeIdx;
          }
          return null;
        };
        const nextIdxA = applyTeamSync(state.teamA, row.teamA, row.activeIndexA);
        const nextIdxB = applyTeamSync(state.teamB, row.teamB, row.activeIndexB);
        if (nextIdxA !== null) state.activeIndexA = nextIdxA;
        if (nextIdxB !== null) state.activeIndexB = nextIdxB;
        setRenderTick((t) => (t + 1) % 100000);
        return;
      }

      if (row.side === controlledSideRef.current) return;

      // Deduplicate fast Broadcast + Postgres Changes echo for discrete combat actions
      const actionKey = row.clientActionId || (row.id ? `pg:${row.id}` : null);
      if (actionKey && row.action_type !== 'move_input') {
        if (seenRemoteActionKeysRef.current.has(actionKey)) return;
        seenRemoteActionKeysRef.current.add(actionKey);
        if (seenRemoteActionKeysRef.current.size > 200) {
          const oldest = seenRemoteActionKeysRef.current.values().next().value;
          if (oldest) seenRemoteActionKeysRef.current.delete(oldest);
        }
      }

      const remoteSide = row.side === 'B' ? 'B' : 'A';
      if (row.action_type === 'move_input') {
        remoteMoveDirRef.current = {
          x: Number(row.dir_x) || 0,
          y: Number(row.dir_y) || 0,
        };
      } else if (row.action_type === 'attack') {
        fireArena2DMove(state, remoteSide, Number(row.move_index));
        setRenderTick((t) => (t + 1) % 100000);
      } else if (row.action_type === 'protect') {
        triggerArena2DProtect(state, remoteSide);
        setRenderTick((t) => (t + 1) % 100000);
      } else if (row.action_type === 'switch') {
        switchArena2DPokemon(state, remoteSide, Number(row.target_slot));
        setRenderTick((t) => (t + 1) % 100000);
      } else if (row.action_type === 'pause') {
        state.paused = Boolean(row.paused);
        setRenderTick((t) => (t + 1) % 100000);
      }
    });
    onlineChannelRef.current = unsub;
    return () => {
      onlineChannelRef.current = null;
      unsub?.();
    };
  }, [onlineRoomId, effectiveVsCpu]);

  const dispatchOnlineAction = useCallback(
    (payload) => {
      if (!onlineRoomId || effectiveVsCpu) return;
      const clientActionId = `${controlledSideRef.current}:${Date.now()}:${Math.random().toString(36).slice(2, 7)}`;
      // Instant low-latency Broadcast for smooth 15-20Hz movement & immediate combat feel
      onlineChannelRef.current?.sendBroadcast?.('arena_action', {
        side: controlledSideRef.current,
        action_type: payload.actionType,
        move_index: payload.moveIndex ?? null,
        target_slot: payload.targetSlot ?? null,
        dir_x: Number(payload.dirX) || 0,
        dir_y: Number(payload.dirY) || 0,
        paused: payload.paused ?? null,
        clientActionId,
      });
      // Persist discrete combat actions to DB for authoritative replay/audit
      if (payload.actionType !== 'move_input') {
        submitArena2DAction({ roomId: onlineRoomId, ...payload }).catch(() => {});
      }
    },
    [onlineRoomId, effectiveVsCpu]
  );

  const completePendingMatchTransition = useCallback(
    (finalReport, didPlayerWin) => {
      if (hasNavigatedRef.current) return;
      hasNavigatedRef.current = true;
      matchFinisherPendingRef.current = false;
      finisherRef.current = null;
      setFinisherState(null);
      setFinaleHolding(false);
      keysPressedRef.current.clear();
      dpadDirRef.current = { x: 0, y: 0 };

      if (!finalReport) return;

      // Persist snapshot for direct refresh resilience on /arena-3d/results
      try {
        if (typeof window !== 'undefined' && window.sessionStorage) {
          window.sessionStorage.setItem(
            'poke_arena3d_last_result_v1',
            JSON.stringify({
              report: finalReport,
              mode,
              arenaKey,
              savedAt: Date.now(),
            })
          );
        }
      } catch {
        // Ignore storage quota errors
      }

      if (!reportedRef.current) {
        reportedRef.current = true;
        if (didPlayerWin) grantPackTokens(1);
        recordArena2DMatchHistory({
          mode,
          arena: finalReport.environment?.name || arenaKey,
          winnerName: finalReport.winnerName,
          didWin: didPlayerWin,
          score: `${finalReport.teamA.aliveCount}-${finalReport.teamB.aliveCount}`,
          damageA:
            controlledSideRef.current === 'A'
              ? finalReport.teamA.totalDamage
              : finalReport.teamB.totalDamage,
        });
        if (onlineRoomId && !vsCpu && controlledSideRef.current === 'A') {
          syncArena2DOnlineState(
            onlineRoomId,
            {
              winnerSide: finalReport.winnerSide,
              durationSeconds: finalReport.durationSeconds,
            },
            finalReport.winnerSide
          ).catch(() => {});
        }
        onBattleComplete?.(finalReport);
      }

      if (!resultsReadyNotifiedRef.current) {
        resultsReadyNotifiedRef.current = true;
        onResultsReady?.(finalReport);
      }
      setRenderTick((t) => (t + 1) % 100000);
    },
    [arenaKey, mode, onBattleComplete, onResultsReady, onlineRoomId, vsCpu]
  );

  const completeOrSkipFinisher = useCallback(
    (skipped = false) => {
      const active = finisherRef.current;
      if (!active) return;

      // On Match-End skip before exit_fade, run a smooth 240ms exit fade instead of a hard snap
      if (skipped && active.isMatchEnd && active.phase !== 'exit_fade') {
        if (finisherStingTimerRef.current) {
          clearTimeout(finisherStingTimerRef.current);
          finisherStingTimerRef.current = null;
        }
        if (!winnerStingPlayedRef.current) {
          winnerStingPlayedRef.current = true;
          playSfx(active.isPlayerWinner ? 'sfx-win-sting' : 'sfx-defeat-sting', {
            forceGesture: true,
          });
        }
        const fading = beginKoFinisherSkipFade(active);
        finisherRef.current = fading;
        setFinisherState(fading);
        return;
      }

      if (finisherStingTimerRef.current) {
        clearTimeout(finisherStingTimerRef.current);
        finisherStingTimerRef.current = null;
      }
      if (finaleTimerRef.current) {
        clearTimeout(finaleTimerRef.current);
        finaleTimerRef.current = null;
      }

      finisherRef.current = null;
      setFinisherState(null);
      keysPressedRef.current.clear();
      dpadDirRef.current = { x: 0, y: 0 };

      const state = engineRef.current;
      if (!state) return;

      if (active.isMatchEnd) {
        if (!winnerStingPlayedRef.current) {
          winnerStingPlayedRef.current = true;
          playSfx(active.isPlayerWinner ? 'sfx-win-sting' : 'sfx-defeat-sting', {
            forceGesture: true,
          });
        }
        const finalReport = pendingMatchResultRef.current || buildArena2DMatchReport(state);
        completePendingMatchTransition(finalReport, active.isPlayerWinner);
        return;
      }

      // Mid-Squad KO complete or skipped -> clear lethal freeze projectile & deploy next healthy teammate
      state.projectiles = (state.projectiles || []).filter((p) => !p.isLethalFreeze);
      const deployed = deployPendingArenaReplacement(state);
      if (deployed) {
        const respawnedUnit = getActiveArenaUnit(state, active.loser.side);
        if (respawnedUnit && !respawnedUnit.fainted) {
          const key = `${respawnedUnit.slotNumber}:${respawnedUnit.pokemonId}`;
          if (active.loser.side === 'A') {
            prevAudioTrackerRef.current.activeKeyA = key;
          } else {
            prevAudioTrackerRef.current.activeKeyB = key;
          }
          if (!skipped) {
            playPokemonCry(
              respawnedUnit.pokemonId || respawnedUnit.species_id,
              0.84,
              respawnedUnit.baseSpeciesId,
              1.0
            );
          }
        }
      }
      setRenderTick((t) => (t + 1) % 100000);
    },
    [completePendingMatchTransition]
  );

  const handleLocalBattleAction = useCallback(
    (action) => {
      const state = engineRef.current;
      if (!state || finisherRef.current) return { handled: false, ok: false };
      const res = executeArena2DKeyAction(state, controlledSideRef.current, action, {
        countdownStep,
      });
      if (res.ok) {
        if (res.actionType === 'attack') {
          playSfx(res.moveIndex === 3 ? 'sfx-move-elemental' : 'sfx-move-slash', {
            forceGesture: true,
          });
          dispatchOnlineAction({ actionType: 'attack', moveIndex: res.moveIndex });
        } else if (res.actionType === 'protect') {
          playSfx('sfx-guard-clash', { forceGesture: true });
          dispatchOnlineAction({ actionType: 'protect' });
        } else {
          if (res.sound) playSound(res.sound);
          if (res.actionType === 'switch') {
            dispatchOnlineAction({ actionType: 'switch', targetSlot: res.targetSlot });
          } else if (res.actionType === 'pause') {
            dispatchOnlineAction({ actionType: 'pause', paused: res.paused });
          }
        }
        setRenderTick((t) => (t + 1) % 100000);
      }
      return res;
    },
    [countdownStep, dispatchOnlineAction]
  );

  const handleLocalSwitchSlot = useCallback(
    (targetIdx) => {
      const state = engineRef.current;
      if (!state || countdownStep >= 0 || state.paused || finisherRef.current) return;
      const res = switchArena2DPokemon(state, controlledSideRef.current, targetIdx);
      if (res.ok) {
        playSound('turnChange');
        dispatchOnlineAction({ actionType: 'switch', targetSlot: targetIdx });
        setRenderTick((t) => (t + 1) % 100000);
      }
    },
    [countdownStep, dispatchOnlineAction]
  );

  // Keyboard bindings: W/A/S/D Move · I/J/K/L Attacks · H Protect/Shield · Q Switch · SPACE Pause/Resume
  useEffect(() => {
    const onKeyDown = (e) => {
      if (isEditableTarget(e.target, typeof document !== 'undefined' ? document.activeElement : null)) {
        return;
      }

      const state = engineRef.current;
      if (!state || countdownStep >= 0) return;

      // During active KO finisher, ignore ALL gameplay keys; allow Space / Enter to skip once unlocked
      if (finisherRef.current) {
        const key = normalizeArenaKey(e.key, e.code);
        if (ARENA_MOVEMENT_KEYS[key] || key === ' ' || key === 'enter') {
          e.preventDefault();
        }
        if (!e.repeat && (key === ' ' || key === 'enter') && finisherRef.current.canSkip) {
          completeOrSkipFinisher(true);
        }
        return;
      }

      if (state.phase !== 'battle') return;

      const key = normalizeArenaKey(e.key, e.code);
      if (!isArenaControlKey(key)) return;

      // Prevent browser scrolling on Arrow keys and Space during active battle
      if (ARENA_MOVEMENT_KEYS[key] || key === ' ') {
        e.preventDefault();
      }

      if (ARENA_MOVEMENT_KEYS[key]) {
        if (!keysPressedRef.current.has(key)) {
          keysPressedRef.current.add(key);
          setRenderTick((t) => (t + 1) % 100000);
        }
        return;
      }

      // Guard against key-hold auto-repeat firing multiple attacks or switches
      if (e.repeat) return;

      const action = resolveBattleKeyAction(key, e.code);
      if (action) {
        handleLocalBattleAction(action);
      }
    };

    const onKeyUp = (e) => {
      const key = normalizeArenaKey(e.key, e.code);
      if (keysPressedRef.current.delete(key)) {
        setRenderTick((t) => (t + 1) % 100000);
      }
    };

    const clearAllPressed = () => {
      if (keysPressedRef.current.size > 0) {
        keysPressedRef.current.clear();
        setRenderTick((t) => (t + 1) % 100000);
      }
      dpadDirRef.current = { x: 0, y: 0 };
      if (onlineRoomId && !vsCpu && (lastMoveSyncRef.current.x !== 0 || lastMoveSyncRef.current.y !== 0)) {
        lastMoveSyncRef.current = { x: 0, y: 0, ts: performance.now() };
        dispatchOnlineAction({ actionType: 'move_input', dirX: 0, dirY: 0 });
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearAllPressed);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearAllPressed);
      keysPressedRef.current.clear();
    };
  }, [countdownStep, handleLocalBattleAction, completeOrSkipFinisher, onlineRoomId, vsCpu, dispatchOnlineAction]);

  // Real-time 60Hz animation, simulation & 3-phase KO Finisher loop
  useEffect(() => {
    if (countdownStep >= 0) return undefined;
    let rafId = null;
    let lastTs = performance.now();

    const triggerFinisherFromEvent = (koEvent, state) => {
      if (!koEvent || triggeredKoIdsRef.current.has(koEvent.koId)) return;
      triggeredKoIdsRef.current.add(koEvent.koId);
      state.pendingKoEvent = null;

      // Clear all buffered movement keys immediately so zero presses leak post-finisher
      keysPressedRef.current.clear();
      dpadDirRef.current = { x: 0, y: 0 };

      const side = controlledSideRef.current;
      const isPlayerWinner = koEvent.winnerSide === side;
      let scoreLabel = null;
      let isFlawlessSweep = false;

      const winnerActiveUnit =
        koEvent.winnerSide === 'A'
          ? state.teamA?.[state.activeIndexA]
          : state.teamB?.[state.activeIndexB];
      const winnerHpPct =
        winnerActiveUnit && winnerActiveUnit.maxHp > 0
          ? Math.max(1, Math.round((winnerActiveUnit.currentHp / winnerActiveUnit.maxHp) * 100))
          : null;

      if (koEvent.isMatchEnd) {
        // Hard synchronous navigation lock BEFORE any React state updates or callbacks!
        matchFinisherPendingRef.current = true;
        const snapshotReport = buildArena2DMatchReport(state);
        pendingMatchResultRef.current = snapshotReport;
        scoreLabel = `${snapshotReport.teamA.aliveCount} - ${snapshotReport.teamB.aliveCount}`;
        const winTeamReport =
          koEvent.winnerSide === 'A' ? snapshotReport.teamA : snapshotReport.teamB;
        isFlawlessSweep = Boolean(isPlayerWinner && winTeamReport?.faintedCount === 0);
        setFinaleHolding(true);
      }

      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const cinematicMode = getCinematicKoMode();
      const callout = resolveAdaptiveCallout({
        isPlayerWinner,
        isMatchEnd: Boolean(koEvent.isMatchEnd),
        isCritical: Boolean(koEvent.isCritical),
        isSuperEffective: Boolean(koEvent.isSuperEffective),
        winnerHpPct: winnerHpPct ?? 50,
        isFlawlessSweep,
      });

      const nextFinisher = createKoFinisherState({
        koId: koEvent.koId,
        isMatchEnd: Boolean(koEvent.isMatchEnd),
        cinematicMode,
        reducedMotion: prefersReducedMotion,
        winner: koEvent.winner,
        loser: koEvent.loser,
        impactPos: koEvent.impactPos,
        finishingMoveName: koEvent.finishingMoveName || null,
        finishingMoveType: koEvent.finishingMoveType || koEvent.winner?.primaryType || 'normal',
        scoreLabel,
        eyebrowLabel: callout.eyebrow,
        calloutTag: callout.subBadge,
        winnerHpPct,
        isPlayerWinner,
      });

      finisherRef.current = nextFinisher;
      finisherAudioPhasesRef.current = new Set([nextFinisher.phase]);
      setFinisherState(nextFinisher);

      // Phase 1 SFX (slowmo_impact): heavy clash + zero-ring sub-bass drop + pitched KO drop (zero BGM)
      playSfx('sfx-guard-clash', { forceGesture: true, playbackRate: 0.82 });
      if (cinematicMode !== 'off') {
        playSfx('sfx-slowmo-bass-drop', { forceGesture: true });
      }
      playSfx('sfx-ko-drop', { forceGesture: true, playbackRate: 0.8 });
    };

    const loop = (now) => {
      const rawDt = Math.min(50, Math.max(8, now - lastTs));
      const rawDtSec = rawDt / 1000;
      lastTs = now;
      const state = engineRef.current;

      if (state && !state.paused) {
        // 1. Active 4-Phase Cinematic Slow-Mo KO Finisher Loop (unscaled rawDtSec timer!)
        if (finisherRef.current) {
          const prevPhase = finisherRef.current.phase;
          const next = advanceKoFinisherState(finisherRef.current, rawDtSec);
          finisherRef.current = next;

          // Keep world particles/projectiles drifting gently in slow-motion during mid-squad impact phase
          if (state.phase === 'battle' && next.phase === 'slowmo_impact') {
            stepArena2DBattle(state, rawDt * speedMultiplier * next.timeScale, {
              moveA: { x: 0, y: 0 },
              moveB: { x: 0, y: 0 },
            });
          }

          // Phase 2 Audio & Visuals (ko_recall): clear frozen lethal projectile + pokeball recall + faint cry (0.86x)
          if (
            next.phase === 'ko_recall' &&
            prevPhase !== 'ko_recall' &&
            !finisherAudioPhasesRef.current.has('ko_recall')
          ) {
            finisherAudioPhasesRef.current.add('ko_recall');
            state.projectiles = (state.projectiles || []).filter((p) => !p.isLethalFreeze);
            playSfx('sfx-pokeball-recall', { forceGesture: true });
            const loserId = next.loser?.pokemonId;
            if (loserId) {
              playPokemonCry(loserId, 0.84, next.loser?.baseSpeciesId, 0.86);
            }
          }

          // Phase 3 Audio (winner_spotlight on Match-End KO): clean 1.0x winner cry + crowd swell (player win) + 220ms sting
          if (
            next.phase === 'winner_spotlight' &&
            prevPhase !== 'winner_spotlight' &&
            !finisherAudioPhasesRef.current.has('winner_spotlight')
          ) {
            finisherAudioPhasesRef.current.add('winner_spotlight');
            const winnerId = next.winner?.pokemonId;
            if (winnerId) {
              playPokemonCry(winnerId, 0.96, next.winner?.baseSpeciesId, 1.0);
            }
            if (next.isPlayerWinner) {
              playSfx('sfx-crowd-swell', { forceGesture: true });
            }
            if (finisherStingTimerRef.current) clearTimeout(finisherStingTimerRef.current);
            finisherStingTimerRef.current = window.setTimeout(() => {
              finisherStingTimerRef.current = null;
              if (!winnerStingPlayedRef.current) {
                winnerStingPlayedRef.current = true;
                playSfx(next.isPlayerWinner ? 'sfx-win-sting' : 'sfx-defeat-sting', {
                  forceGesture: true,
                });
              }
            }, 220);
          }

          if (next.completed) {
            completeOrSkipFinisher(false);
          } else {
            setFinisherState(next);
            setRenderTick((t) => (t + 1) % 100000);
          }
        } else if (state.phase === 'battle') {
          // 2. Normal Live 60Hz Gameplay Loop
          const localMove = computeMovementVectorFromKeys(keysPressedRef.current, dpadDirRef.current);
          const side = controlledSideRef.current;

          if (onlineRoomId && !effectiveVsCpu) {
            const prevSync = lastMoveSyncRef.current;
            const dirChanged = prevSync.x !== localMove.x || prevSync.y !== localMove.y;
            // 18Hz Broadcast throttle (55ms) for smooth real-time movement
            const movingHeartbeat = (localMove.x !== 0 || localMove.y !== 0) && now - prevSync.ts >= 55;
            if (dirChanged || movingHeartbeat) {
              lastMoveSyncRef.current = { x: localMove.x, y: localMove.y, ts: now };
              dispatchOnlineAction({
                actionType: 'move_input',
                dirX: Math.max(-1, Math.min(1, localMove.x)),
                dirY: Math.max(-1, Math.min(1, localMove.y)),
              });
            }

            // Host-authoritative HP/active-unit broadcast (~5Hz) so Guest never drifts
            if (side === 'A' && now - lastHostStateSyncRef.current >= 200) {
              lastHostStateSyncRef.current = now;
              onlineChannelRef.current?.sendBroadcast?.('arena_state_sync', {
                activeIndexA: state.activeIndexA,
                activeIndexB: state.activeIndexB,
                teamA: (state.teamA || []).map((u) => ({ hp: u.hp, fainted: u.fainted })),
                teamB: (state.teamB || []).map((u) => ({ hp: u.hp, fainted: u.fainted })),
              });
            }
          }

          const remoteMove = !effectiveVsCpu ? remoteMoveDirRef.current : { x: 0, y: 0 };
          stepArena2DBattle(state, rawDt * speedMultiplier, {
            moveA: side === 'A' ? localMove : remoteMove,
            moveB: side === 'B' ? localMove : remoteMove,
          });

          // Check for new KO Event -> ALWAYS launch Slow-Mo KO Finisher (never instant jump!)
          if (state.pendingKoEvent) {
            triggerFinisherFromEvent(state.pendingKoEvent, state);
          } else {
            const unitA = getActiveArenaUnit(state, 'A');
            const unitB = getActiveArenaUnit(state, 'B');
            const curKeyA = unitA ? `${unitA.slotNumber}:${unitA.pokemonId}` : null;
            const curKeyB = unitB ? `${unitB.slotNumber}:${unitB.pokemonId}` : null;
            const rippleA = (unitA?.protectRippleMs || 0) > 0;
            const rippleB = (unitB?.protectRippleMs || 0) > 0;
            const prevTrack = prevAudioTrackerRef.current;

            if ((rippleA && !prevTrack.protectRippleA) || (rippleB && !prevTrack.protectRippleB)) {
              playSfx('sfx-guard-clash', { forceGesture: true });
            }
            if (curKeyA && prevTrack.activeKeyA && curKeyA !== prevTrack.activeKeyA && !unitA?.fainted) {
              playPokemonCry(unitA.pokemonId || unitA.species_id, 0.85, unitA.baseSpeciesId);
            }
            if (curKeyB && prevTrack.activeKeyB && curKeyB !== prevTrack.activeKeyB && !unitB?.fainted) {
              playPokemonCry(unitB.pokemonId || unitB.species_id, 0.82, unitB.baseSpeciesId);
            }
            prevAudioTrackerRef.current = {
              faintedCount:
                state.teamA.filter((u) => u.fainted).length +
                state.teamB.filter((u) => u.fainted).length,
              activeKeyA: curKeyA,
              activeKeyB: curKeyB,
              protectRippleA: rippleA,
              protectRippleB: rippleB,
            };

            // Fallback only if match completed without a KO event (e.g. external timeout)
            if (state.phase === 'completed' && !matchFinisherPendingRef.current) {
              const fallbackReport = buildArena2DMatchReport(state);
              completePendingMatchTransition(
                fallbackReport,
                fallbackReport.winnerSide === side
              );
            }
          }
          setRenderTick((t) => (t + 1) % 100000);
        }
      }

      if (state && (state.phase === 'battle' || Boolean(finisherRef.current))) {
        rafId = requestAnimationFrame(loop);
      }
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [countdownStep, speedMultiplier, mode, arenaKey, completePendingMatchTransition, completeOrSkipFinisher, onlineRoomId, vsCpu, dispatchOnlineAction]);

  const state = engineRef.current;
  const activeA = state ? getActiveArenaUnit(state, 'A') : null;
  const activeB = state ? getActiveArenaUnit(state, 'B') : null;
  const myUnit = controlledSide === 'A' ? activeA : activeB;
  const myTeam = state ? (controlledSide === 'A' ? state.teamA : state.teamB) : [];
  const myActiveIdx = state ? (controlledSide === 'A' ? state.activeIndexA : state.activeIndexB) : 0;
  const mySwitchCooldownMs = state?.switchCooldownMs?.[controlledSide] || 0;
  const keyboardGuide = buildKeyboardGuideViewModel(state, controlledSide, { countdownStep });
  const report = useMemo(() => (state?.phase === 'completed' ? buildArena2DMatchReport(state) : null), [state?.phase, renderTick]); // eslint-disable-line react-hooks/exhaustive-deps

  const requestSafeLeave = (target) => {
    if (!state || state.phase !== 'battle') {
      if (target === 'back') (onBack || onReturnHome)?.();
      else onReturnHome?.();
      return;
    }
    state.paused = true;
    setPendingLeaveAction(target);
    setRenderTick((t) => t + 1);
  };

  const handleToggleFullscreen = () => {
    const el = containerRef.current;
    if (!el || typeof document === 'undefined') return;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => {});
    }
  };

  if (!state) return null;

  // BATTLE RESULTS SCREEN (ONLY after final KO finisher completes or is skipped — NEVER instant!)
  if (
    state.phase === 'completed' &&
    report &&
    !finaleHolding &&
    !matchFinisherPendingRef.current &&
    !finisherRef.current
  ) {
    return (
      <Arena2DMatchResults
        report={report}
        celebrationKey={`${state.id}:${report.winnerSide}`}
        playerAName={state.playerA?.name}
        playerBName={state.playerB?.name}
        arenaKey={arenaKey}
        vsCpu={vsCpu}
        cpuDifficulty={cpuDifficulty}
        mode={mode}
        localSide={controlledSide}
        storyChapter={storyChapter}
        towerFloorClearedPrompt={towerFloorClearedPrompt}
        squadChallengeRewards={squadChallengeRewards}
        onChooseOpponent={onChooseOpponent}
        onBackToHub={onBackToHub}
        onRematch={() => (onRematch ? onRematch(report) : initBattle())}
        onContinue={onContinue}
        onBack={onBack}
        onChangeTeam={onChangeTeam}
        onChangeArena={onChangeArena}
        onReturnHome={onReturnHome}
        extraResultActions={extraResultActions}
      />
    );
  }

  const hpPctA = activeA ? Math.round((activeA.currentHp / Math.max(1, activeA.maxHp)) * 100) : 0;
  const hpPctB = activeB ? Math.round((activeB.currentHp / Math.max(1, activeB.maxHp)) * 100) : 0;
  const isFinisherActive = Boolean(finisherState && finisherState.phase !== 'none' && !finisherState.completed);
  const gamepadMoves = (myUnit?.moves || []).slice(0, 4).map((mv) => ({
    id: mv.id,
    name: mv.display_name,
    type: mv.type_name || 'normal',
    power: mv.power || null,
    pp: mv.pp ?? null,
    cooldownSec: (mv.cooldownRemainingMs || 0) / 1000,
    disabled: (mv.pp ?? 0) <= 0 || countdownStep >= 0 || state.paused,
  }));

  return (
    <div
      ref={containerRef}
      data-testid="arena-3d-live-battle"
      className="arena3d-live-root min-h-dvh w-full max-w-[1440px] mx-auto px-2 sm:px-4 pt-2 sm:py-3 pb-[calc(1rem+env(safe-area-inset-bottom))] space-y-2 sm:space-y-2.5 bg-[#080d16]/40 overflow-x-clip"
    >
      {/* Mobile Portrait Auto-Rotate Prompt Overlay */}
      <MobileRotatePromptOverlay onExitToHub={() => requestSafeLeave('home')} />
      {/* TOP HUD (Frosted Glassmorphism • Softly fades during KO finisher while AudioControls stay accessible) */}
      <div
        className={`arena3d-live-top-hud grid grid-cols-1 lg:grid-cols-12 gap-2 items-center rounded-2xl bg-[#0d1422]/75 backdrop-blur-md border border-white/15 px-3 py-2 shadow-xl transition-opacity duration-300 ${
          isFinisherActive ? 'opacity-35' : 'opacity-100'
        }`}
      >
        {/* Player A HUD */}
        <div className="lg:col-span-4 flex items-center gap-2.5">
          <img
            src={getAvatarUrl(playerA.avatarKey)}
            alt={playerA.name}
            className="w-10 h-10 rounded-xl bg-slate-950 border border-sky-400/50 p-0.5 object-contain shrink-0"
          />
          <div className="flex-1 min-w-0 space-y-1">
            <div className="flex items-center justify-between text-xs font-black">
              <span className="text-sky-300 truncate">{activeA?.displayName || playerA.name}</span>
              <span className="font-mono-num text-[11px] text-white">
                {Number(activeA?.currentHp ?? 0).toLocaleString()} / {Number(activeA?.maxHp ?? 0).toLocaleString()}
              </span>
            </div>
            <HPBarAnimation
              currentHp={activeA?.currentHp ?? 0}
              maxHp={activeA?.maxHp ?? 1}
              heightClass="h-2.5"
              trackClass="bg-slate-900"
            />
            <div className="h-1 rounded-full bg-slate-900/90 overflow-hidden" title="ULT Charge">
              <div
                className="h-full bg-gradient-to-r from-cyan-400 to-sky-300 transition-all duration-200"
                style={{ width: `${Math.min(100, activeA?.ultCharge || 0)}%` }}
              />
            </div>
            <div className="flex items-center gap-1 min-w-0">
              <div
                data-testid="hud-team-a-dots"
                className="flex items-center gap-1 shrink-0"
              >
                {state.teamA.map((u, idx) => (
                  <span
                    key={u.slotNumber}
                    className={`w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full border shrink-0 transition-all ${
                      u.fainted
                        ? 'bg-slate-800/90 border-slate-700 opacity-50'
                        : idx === state.activeIndexA
                          ? 'bg-amber-400 border-white shadow-[0_0_8px_rgba(251,191,36,0.75)] scale-110'
                          : 'bg-emerald-400 border-emerald-200'
                    }`}
                    title={`${u.displayName}${u.fainted ? ' (Fainted)' : idx === state.activeIndexA ? ' (Active)' : ''}`}
                  />
                ))}
              </div>
              <span className="ml-1 text-[10px] text-slate-300 font-bold truncate min-w-0">
                {playerA.name}
                {controlledSide === 'A' && (
                  <span className="ml-1 text-[9px] text-sky-300 uppercase">(YOU)</span>
                )}
              </span>
            </div>
          </div>
        </div>

        {/* Center Clock & Arena Utility Controls */}
        <div className="lg:col-span-4 flex flex-wrap items-center justify-center gap-1.5">
          <span className="px-2 py-1 rounded-lg bg-slate-950 border border-slate-800 font-mono-num text-xs font-black text-amber-300 inline-flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" />
            {formatDuration(Math.floor(state.elapsedMs / 1000))}
          </span>
          <span className={`px-2 py-0.5 rounded-lg border text-[10px] font-black uppercase ${state.environment.badgeClass}`}>
            {state.environment.shortLabel}
          </span>
          <button
            type="button"
            onClick={() => setSpeedMultiplier((s) => (s === 1 ? 1.5 : s === 1.5 ? 2 : 1))}
            className="px-2 py-1 rounded-lg bg-slate-950 border border-slate-800 text-[11px] font-bold text-cyan-300 cursor-pointer"
            title="Battle Speed"
          >
            {speedMultiplier}x
          </button>
          <button
            type="button"
            onClick={() => {
              const order = ['low', 'medium', 'high', 'ultra'];
              const idx = order.indexOf(arena3dSettings.quality);
              const nextQ = order[(idx + 1) % order.length];
              saveArena3DSettings({ quality: nextQ });
            }}
            className="hidden md:inline-flex hide-mobile-landscape px-2 py-1 rounded-lg bg-slate-950 border border-cyan-500/40 text-[10px] font-black text-cyan-200 hover:border-cyan-300 cursor-pointer"
            title="Cycle 3D Graphics Quality (Low / Medium / High / Ultra)"
          >
            3D: {ARENA_3D_QUALITY_PRESETS[arena3dSettings.quality]?.shortLabel || 'MED'}
          </button>
          <button
            type="button"
            onClick={() =>
              saveArena3DSettings({
                cameraMode: arena3dSettings.cameraMode === 'broadcast' ? 'tactical' : 'broadcast',
              })
            }
            className="hide-mobile-landscape px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 text-[10px] font-bold text-slate-200 hover:border-cyan-400/50 cursor-pointer hidden sm:inline-flex"
            title="Switch 3D Camera Angle"
          >
            {arena3dSettings.cameraMode === 'tactical' ? 'CAM: TOP' : 'CAM: STADIUM'}
          </button>
          <button
            type="button"
            disabled={countdownStep >= 0 || state.phase !== 'battle'}
            onClick={() => handleLocalBattleAction({ type: 'pause' })}
            className="px-2 py-1 rounded-lg bg-slate-950 border border-slate-800 text-xs font-bold text-slate-200 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
            title="Pause / Resume (SPACE)"
          >
            {state.paused ? <Play className="w-3.5 h-3.5 text-emerald-400" /> : <Pause className="w-3.5 h-3.5" />}
            <span className="text-[9px] font-mono-num text-slate-400 hidden sm:inline hide-mobile-landscape">SPACE</span>
          </button>
          <div className="hidden md:inline-flex hide-mobile-landscape">
            <AudioControls variant="compact" iconsOnly />
          </div>
          <div className="battle-landscape-only items-center">
            <AudioControls variant="icon-dropdown" />
          </div>
          <button
            type="button"
            onClick={() => setShowLog((v) => !v)}
            className={`hide-mobile-landscape px-2 py-1 rounded-lg border text-xs cursor-pointer ${showLog ? 'bg-amber-400 text-slate-950 border-amber-300' : 'bg-slate-950 border-slate-800 text-slate-300'}`}
            title="Battle Log"
          >
            <ScrollText className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleToggleFullscreen}
            className="hide-mobile-landscape px-2 py-1 rounded-lg bg-slate-950 border border-slate-800 text-slate-300 cursor-pointer hidden sm:inline-flex"
            title="Fullscreen"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
          <ArenaBackButton
            label="Back"
            ariaLabel="Pause and confirm going back"
            onClick={() => requestSafeLeave('back')}
            className="hidden md:inline-flex hide-mobile-landscape px-2.5 py-1 text-[11px] rounded-lg"
          />
          <button
            type="button"
            onClick={() => requestSafeLeave('home')}
            className="px-2 py-1 rounded-lg bg-rose-500/15 border border-rose-500/40 text-[11px] font-bold text-rose-200 cursor-pointer"
          >
            Exit
          </button>
        </div>

        {/* Opponent B HUD */}
        <div className="lg:col-span-4 flex items-center gap-2.5 flex-row-reverse text-right">
          <img
            src={getAvatarUrl(playerB.avatarKey)}
            alt={playerB.name}
            className="w-10 h-10 rounded-xl bg-slate-950 border border-rose-400/50 p-0.5 object-contain shrink-0"
          />
          <div className="flex-1 min-w-0 space-y-1">
            <div className="flex items-center justify-between text-xs font-black flex-row-reverse">
              <span className="text-rose-300 truncate">{activeB?.displayName || playerB.name}</span>
              <span className="font-mono-num text-[11px] text-white">
                {Number(activeB?.currentHp ?? 0).toLocaleString()} / {Number(activeB?.maxHp ?? 0).toLocaleString()}
              </span>
            </div>
            <HPBarAnimation
              currentHp={activeB?.currentHp ?? 0}
              maxHp={activeB?.maxHp ?? 1}
              heightClass="h-2.5"
              trackClass="bg-slate-900"
              alignRight
            />
            <div className="h-1 rounded-full bg-slate-900/90 overflow-hidden flex justify-end" title="Opponent ULT Charge">
              <div
                className="h-full bg-gradient-to-l from-fuchsia-400 to-rose-400 transition-all duration-200"
                style={{ width: `${Math.min(100, activeB?.ultCharge || 0)}%` }}
              />
            </div>
            <div className="flex items-center justify-end gap-1 min-w-0">
              <span className="mr-1 text-[10px] text-slate-300 font-bold truncate min-w-0">
                {controlledSide === 'B' && (
                  <span className="mr-1 text-[9px] text-rose-300 uppercase">(YOU)</span>
                )}
                {playerB.name}
              </span>
              <div
                data-testid="hud-team-b-dots"
                className="flex items-center gap-1 shrink-0"
              >
                {state.teamB.map((u, idx) => (
                  <span
                    key={u.slotNumber}
                    className={`w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full border shrink-0 transition-all ${
                      u.fainted
                        ? 'bg-slate-800/90 border-slate-700 opacity-50'
                        : idx === state.activeIndexB
                          ? 'bg-amber-400 border-white shadow-[0_0_8px_rgba(251,191,36,0.75)] scale-110'
                          : 'bg-rose-400 border-rose-200'
                    }`}
                    title={`${u.displayName}${u.fainted ? ' (Fainted)' : idx === state.activeIndexB ? ' (Active)' : ''}`}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* CENTER: REAL-TIME 3D STADIUM BATTLEFIELD + COUNTDOWN / PAUSE OVERLAYS */}
      <div className="arena3d-live-stage-wrap relative">
        <Arena3DBattlefield
          fighterA={activeA}
          fighterB={activeB}
          environment={state.environment}
          projectiles={state.projectiles}
          effects={state.effects}
          popups={state.popups}
          cameraShakeMs={state.cameraShakeMs || 0}
          cameraShakeIntensity={state.cameraShakeIntensity || 0}
          weather={state.weather}
          quality={arena3dSettings.quality}
          cameraMode={arena3dSettings.cameraMode}
          environmentEffectsEnabled={state.environmentEffectsEnabled}
          phase={state.phase}
          winnerSide={state.winnerSide}
          comboCount={state.totalShotsHit?.[controlledSide] || 0}
          matchLabel={
            mode === 'squad-challenge'
              ? 'SQUAD CHALLENGE'
              : mode === 'story'
                ? 'STORY CHAMPIONSHIP'
                : mode === 'tower'
                  ? 'ENDLESS TOWER'
                  : 'ARENA 3D BATTLE'
          }
          roundNumber={
            Math.max(
              1,
              (state.teamA.filter((u) => u.fainted).length +
                state.teamB.filter((u) => u.fainted).length) + 1
            )
          }
          finisher={finisherState}
          onSkipFinisher={() => completeOrSkipFinisher(true)}
          pressedKeys={keysPressedRef.current}
          onFieldClick={({ x, y }) => {
            if (!myUnit || countdownStep >= 0 || state.paused || finisherRef.current) return;
            const dx = x - myUnit.position.x;
            const dy = y - myUnit.position.y;
            if (Math.hypot(dx, dy) > 10) {
              stepArena2DBattle(state, 42, controlledSide === 'A' ? { moveA: { x: dx, y: dy } } : { moveB: { x: dx, y: dy } });
              setRenderTick((t) => (t + 1) % 100000);
            }
          }}
        />

        {/* Rival 0.4s Heavy Attack Telegraph Warning Pill */}
        {!isFinisherActive && activeB?.telegraphMs > 0 && activeB?.telegraphMoveName && (
          <div
            data-testid="rival-heavy-telegraph"
            className="pointer-events-none absolute top-3 inset-x-0 z-30 flex justify-center px-3"
          >
            <div className="px-4 py-1.5 rounded-full bg-rose-950/90 backdrop-blur-md border-2 border-amber-300/90 text-[11px] sm:text-xs font-black uppercase tracking-wider text-amber-200 shadow-[0_0_24px_rgba(239,68,68,0.65)] animate-pulse">
              ⚠ INCOMING {activeB.telegraphMoveName.toUpperCase()} — DODGE OR [H] PROTECT!
            </div>
          </div>
        )}

        {state.phase === 'completed' && report && finaleHolding && !isFinisherActive && (
          report.winnerSide === controlledSide ? (
            <BattleVictorySequence
              winnerName={report.winnerName}
              pokemon={report.winnerSide === 'A' ? activeA : activeB}
              subtitle="Arena 3D knockout complete!"
              onContinue={() => setFinaleHolding(false)}
            />
          ) : (
            <BattleDefeatSequence
              winnerName={report.winnerName}
              pokemon={controlledSide === 'A' ? activeA : activeB}
              onContinue={() => setFinaleHolding(false)}
            />
          )
        )}

        {countdownStep >= 0 && (
          <div className="absolute inset-0 z-40 bg-black/55 backdrop-blur-[2px] flex items-center justify-center rounded-3xl">
            <div className="text-center space-y-2">
              <div className="text-xs font-black uppercase tracking-[0.25em] text-amber-300">
                {playerA.name} vs {playerB.name}
              </div>
              <div className="font-display text-6xl sm:text-7xl font-black text-white drop-shadow-[0_4px_24px_rgba(251,191,36,0.9)]">
                {countdownStep === 0 ? 'GO!' : countdownStep}
              </div>
            </div>
          </div>
        )}

        {state.paused && countdownStep < 0 && !pendingLeaveAction && (
          <div className="absolute inset-0 z-40 bg-black/70 backdrop-blur-sm flex flex-col items-center justify-center gap-4 rounded-3xl p-4 text-center">
            <div className="font-display text-3xl font-black text-white">BATTLE PAUSED</div>
            <p className="text-xs text-slate-300 max-w-xs">
              Press Continue Battle or SPACE to resume, or safely leave this match.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <ArenaContinueButton
                label="Continue Battle"
                ariaLabel="Continue and resume battle"
                onClick={() => {
                  state.paused = false;
                  setRenderTick((t) => t + 1);
                }}
              />
              <ArenaBackButton
                label="Back"
                ariaLabel="Confirm returning to previous screen"
                onClick={() => setPendingLeaveAction('back')}
              />
              <button
                type="button"
                onClick={() => setPendingLeaveAction('home')}
                className="px-4 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-slate-300 hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Home className="w-3.5 h-3.5" />
                Arena Home
              </button>
            </div>
          </div>
        )}

        {pendingLeaveAction && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Leave Active Battle Confirmation"
            className="absolute inset-0 z-50 bg-black/80 backdrop-blur-sm flex flex-col items-center justify-center gap-4 rounded-3xl p-6 text-center"
          >
            <div className="max-w-sm w-full rounded-2xl bg-[#0D1422] border-2 border-amber-400/60 p-5 space-y-4 shadow-2xl">
              <div className="font-display text-xl font-black text-white">
                LEAVE ACTIVE BATTLE?
              </div>
              <p className="text-xs text-slate-300">
                Leaving now will end your current live battle without recording a result. Your drafted team and setup remain saved.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <ArenaContinueButton
                  label="Continue Battle"
                  ariaLabel="Cancel leaving and continue battle"
                  onClick={() => {
                    setPendingLeaveAction(null);
                    state.paused = false;
                    setRenderTick((t) => t + 1);
                  }}
                />
                <button
                  type="button"
                  onClick={() => {
                    const act = pendingLeaveAction;
                    setPendingLeaveAction(null);
                    if (act === 'back') (onBack || onReturnHome)?.();
                    else onReturnHome?.();
                  }}
                  className="px-4 py-2.5 rounded-xl bg-rose-500/20 border border-rose-400/60 hover:bg-rose-500/30 text-xs font-black uppercase text-rose-200 cursor-pointer"
                >
                  {pendingLeaveAction === 'back' ? 'Confirm Back' : 'Confirm Exit'}
                </button>
              </div>
            </div>
          </div>
        )}
        {/* MOBILE LANDSCAPE ON-SCREEN ANALOG JOYSTICK (LEFT) + DIAMOND GAMEPAD (RIGHT) */}
        {!isFinisherActive && countdownStep < 0 && !state.paused && (
          <div className="battle-landscape-only pointer-events-none absolute inset-x-3 bottom-2 z-30 items-end justify-between">
            <div className="pointer-events-auto">
              <MobileAnalogJoystick
                disabled={countdownStep >= 0 || state.paused}
                onMove={(dir) => {
                  dpadDirRef.current = dir;
                }}
              />
            </div>
            <div className="pointer-events-auto">
              <MobileDiamondGamepad
                moves={gamepadMoves}
                disabled={countdownStep >= 0 || state.paused}
                protectCooldownSec={(myUnit?.protectCooldownMs || 0) / 1000}
                onAttack={(moveIndex) => handleLocalBattleAction({ type: 'attack', moveIndex })}
                onProtect={() => handleLocalBattleAction({ type: 'protect' })}
                onDodge={() => {
                  if (!myUnit || countdownStep >= 0 || state.paused) return;
                  const dir = dpadDirRef.current.x !== 0 || dpadDirRef.current.y !== 0
                    ? dpadDirRef.current
                    : { x: 0, y: -1 };
                  stepArena2DBattle(
                    state,
                    140,
                    controlledSide === 'A'
                      ? { moveA: { x: dir.x * 2, y: dir.y * 2 } }
                      : { moveB: { x: dir.x * 2, y: dir.y * 2 } }
                  );
                  setRenderTick((t) => (t + 1) % 100000);
                }}
              />
            </div>
          </div>
        )}
      </div>

      {/* MOBILE LANDSCAPE THIN CURRENT ATTACKS STATUS STRIP */}
      <div className="battle-landscape-only w-full shrink-0">
        <MobileAttacksStatusStrip moves={gamepadMoves} />
      </div>

      {/* BOTTOM HUD: SKILL HOTBAR (Desktop + Portrait fallback; replaced by Analog+Diamond in Mobile Landscape) */}
      <div
        className={`hide-mobile-landscape arena3d-live-bottom-hud rounded-2xl bg-[#0d1422]/75 backdrop-blur-md border border-white/15 p-3 space-y-2 shadow-xl transition-opacity duration-300 ${
          isFinisherActive ? 'opacity-20 pointer-events-none' : 'opacity-100'
        }`}
      >
        <div className="arena3d-live-skill-row flex flex-col lg:flex-row items-stretch lg:items-center gap-2 sm:gap-3">
          {/* Mobile Touch / Quick Directional Pad */}
          <div className="flex items-center justify-center gap-1 shrink-0 bg-slate-950/90 border border-slate-800 rounded-xl p-1">
            {[
              { icon: ArrowLeft, dir: { x: -1, y: 0 }, label: 'Move Left' },
              { icon: ArrowUp, dir: { x: 0, y: -1 }, label: 'Move Up' },
              { icon: ArrowDown, dir: { x: 0, y: 1 }, label: 'Move Down' },
              { icon: ArrowRight, dir: { x: 1, y: 0 }, label: 'Move Right' },
            ].map(({ icon: DirIcon, dir, label }) => (
              <button
                key={label}
                type="button"
                aria-label={label}
                onPointerDown={() => {
                  dpadDirRef.current = dir;
                }}
                onPointerUp={() => {
                  dpadDirRef.current = { x: 0, y: 0 };
                }}
                onPointerLeave={() => {
                  dpadDirRef.current = { x: 0, y: 0 };
                }}
                onClick={() => {
                  if (!myUnit || countdownStep >= 0 || state.paused) return;
                  stepArena2DBattle(state, 55, controlledSide === 'A' ? { moveA: dir } : { moveB: dir });
                  setRenderTick((t) => (t + 1) % 100000);
                }}
                className="w-9 h-9 rounded-lg bg-slate-900 hover:bg-slate-800 active:bg-emerald-500/30 border border-slate-700 text-slate-200 flex items-center justify-center cursor-pointer"
              >
                <DirIcon className="w-4 h-4" />
              </button>
            ))}
          </div>

          {/* Skill Hotbar: [H] PROTECT + 4 Typed Attacks [I] [J] [K] [L] */}
          <div
            data-testid="arena-skill-hotbar"
            className="arena3d-live-hotbar flex-1 grid grid-cols-2 sm:grid-cols-5 gap-2"
          >
            {/* Protect Barrier */}
            <button
              type="button"
              data-testid="arena-protect-btn"
              disabled={!myUnit || myUnit.protectCooldownMs > 0 || countdownStep >= 0 || state.paused}
              onClick={() => handleLocalBattleAction({ type: 'protect' })}
              className="relative overflow-hidden min-h-[54px] col-span-2 sm:col-span-1 rounded-xl border border-cyan-400/60 bg-gradient-to-br from-slate-800 to-slate-950 p-2.5 text-left disabled:opacity-55 cursor-pointer"
            >
              <div className="flex items-center justify-between text-[10px] font-black text-cyan-300">
                <span>[H]</span>
                <Shield className="w-3.5 h-3.5" />
              </div>
              <div className="font-display text-xs font-extrabold text-white mt-0.5">PROTECT</div>
              <div className="text-[10px] text-slate-400">
                {myUnit?.protectCooldownMs > 0
                  ? `${(myUnit.protectCooldownMs / 1000).toFixed(1)}s`
                  : 'READY'}
              </div>
            </button>

            {(myUnit?.moves || []).slice(0, 4).map((mv, mIdx) => {
              const cdMs = mv.cooldownRemainingMs || 0;
              const cdDur = Math.max(1, mv.cooldownDurationMs || 2000);
              const cdPct = Math.round((cdMs / cdDur) * 100);
              const barStyle = MOVE_BAR_COLORS[mv.type_name] || MOVE_BAR_COLORS.normal;
              const disabled = cdMs > 0 || (mv.pp ?? 0) <= 0 || countdownStep >= 0 || state.paused;

              return (
                <button
                  key={`${mv.id}-${mIdx}`}
                  type="button"
                  data-testid={`arena-move-btn-${mv.keyHint || mIdx}`}
                  disabled={disabled}
                  onClick={() => handleLocalBattleAction({ type: 'attack', moveIndex: mIdx })}
                  className={`relative overflow-hidden min-h-[54px] rounded-xl border bg-gradient-to-br p-2.5 text-left transition-all cursor-pointer disabled:cursor-not-allowed ${barStyle} ${
                    disabled ? 'opacity-65' : 'hover:brightness-110 active:scale-[0.98]'
                  }`}
                >
                  {cdMs > 0 && (
                    <div
                      className="absolute inset-0 bg-slate-950/75 pointer-events-none transition-all duration-75"
                      style={{ height: `${cdPct}%` }}
                    />
                  )}
                  <div className="relative z-10 flex items-center justify-between text-[10px] font-black text-white/90">
                    <span>[{mv.keyHint}]</span>
                    <span className="font-mono-num">
                      {cdMs > 0 ? `${(cdMs / 1000).toFixed(1)}s` : `${mv.pp} PP`}
                    </span>
                  </div>
                  <div className="relative z-10 font-display text-xs font-black text-white truncate mt-0.5">
                    {mv.display_name}
                  </div>
                  <div className="relative z-10 text-[9px] font-bold uppercase text-white/80">
                    {mv.type_name} · {mv.power ? `${mv.power}P` : mv.damage_class}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Dedicated Switch Pokémon Bar (Completely isolated from Move buttons) */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 inline-flex items-center gap-1 mr-1">
              <ArrowLeftRight className="w-3 h-3 text-amber-300" />
              Switch Squad <kbd className="px-1 py-0.5 rounded bg-slate-900 border border-slate-700 text-[9px] text-emerald-300">[Q]</kbd>:
            </span>
            {myTeam.map((u, idx) => {
              const isCurrent = idx === myActiveIdx;
              const disabled = isCurrent || u.fainted || mySwitchCooldownMs > 0 || countdownStep >= 0 || state.paused;
              return (
                <button
                  key={`${u.slotNumber}-${u.pokemonId}`}
                  type="button"
                  disabled={disabled}
                  onClick={() => handleLocalSwitchSlot(idx)}
                  className={`px-2.5 py-1.5 rounded-lg border inline-flex items-center gap-1.5 text-[11px] font-bold cursor-pointer disabled:opacity-45 ${
                    isCurrent
                      ? 'bg-amber-400 text-slate-950 border-amber-300'
                      : u.fainted
                        ? 'bg-slate-950 border-slate-800 text-slate-600 line-through'
                        : 'bg-slate-950 border-slate-700 text-slate-200 hover:border-emerald-400'
                  }`}
                >
                  <span>{u.displayName}</span>
                  <span className="font-mono-num text-[10px] opacity-85">
                    {u.fainted ? 'KO' : `${u.currentHp}HP`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Compact Collapsible In-Game Keyboard Control Guide synced live to Active Pokémon */}
        <div className="hide-mobile-landscape">
          <Arena2DKeyboardGuide
            guide={keyboardGuide}
            pressedMovementKeys={keysPressedRef.current}
            onTriggerAction={handleLocalBattleAction}
          />
        </div>

        {/* Optional Collapsible Battle Log */}
        {showLog && (
          <div className="rounded-xl bg-slate-950 border border-slate-800 p-2.5 max-h-32 overflow-y-auto space-y-1 text-[11px]">
            {(state.battleLog || []).slice(0, 12).map((entry) => (
              <div key={entry.id} className="text-slate-300 flex items-center gap-2">
                <span className="font-mono-num text-[10px] text-slate-500">
                  [{formatDuration(entry.timeSec)}]
                </span>
                <span>{entry.text}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
