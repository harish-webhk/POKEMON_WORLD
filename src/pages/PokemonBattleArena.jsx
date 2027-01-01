import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  CheckCircle2,
  Clock,
  CloudRain,
  FastForward,
  Heart,
  LogOut,
  Radio,
  Snowflake,
  Sparkles,
  Sun,
  Swords,
  Trophy,
  Wind,
  X,
} from 'lucide-react';
import AudioControls from '../components/AudioControls.tsx';
import ArenaHeroBackdrop from '../components/ArenaHeroBackdrop.jsx';
import BackButton from '../components/BackButton.jsx';
import BattleActionLog from '../components/BattleActionLog.jsx';
import BattleScoreboard from '../components/BattleScoreboard.jsx';
import { openDonateSupportModal } from '../components/DonateSupportModal.tsx';
import PokeDropInCrest from '../components/PokeDropInCrest.tsx';
import { MobileRotatePromptOverlay } from '../components/battle/MobileLandscapeBattleOverlay.tsx';
import { STATUS_BADGE_MAP, hpBarColorClass } from '../components/BattleTeamStatus.jsx';
import FinisherCinematicOverlay from '../components/FinisherCinematicOverlay.tsx';
import PokemonImage from '../components/PokemonImage.jsx';
import PokemonTypes, { TypeBadge } from '../components/PokemonTypes.jsx';
import { useTurnBattleAnimationQueue } from '../components/battle/animations/BattleAnimationController.js';
import { prefersReducedMotionSafe } from '../components/battle/animations/typeEffectConfig.js';
import BattleDefeatSequence from '../components/battle/animations/BattleDefeatSequence.jsx';
import BattleVictorySequence from '../components/battle/animations/BattleVictorySequence.jsx';
import CriticalHitEffect from '../components/battle/animations/CriticalHitEffect.jsx';
import DamageNumber from '../components/battle/animations/DamageNumber.jsx';
import HPBarAnimation from '../components/battle/animations/HPBarAnimation.jsx';
import PokemonAttackAnimation from '../components/battle/animations/PokemonAttackAnimation.jsx';
import PokemonFaintAnimation from '../components/battle/animations/PokemonFaintAnimation.jsx';
import PokemonHitReaction from '../components/battle/animations/PokemonHitReaction.jsx';
import ProjectileEffect from '../components/battle/animations/ProjectileEffect.jsx';
import ProtectShieldEffect from '../components/battle/animations/ProtectShieldEffect.jsx';
import MoveStage3DViewport from '../components/battle/MoveStage3DViewport.jsx';
import { isAbilityImplemented } from '../battle/battleAbilityResolver.js';
import { resolveBattleStats } from '../battle/battleStatsResolver.js';
import { useBattleBgmLock } from '../context/AudioContext.tsx';
import { playPokemonCry, playSfx } from '../lib/audioEngine.ts';
import {
  advanceUltraFinisherState,
  beginUltraFinisherSkip,
  createUltraFinisherState,
  getCinematicKoMode,
  subscribeCinematicKoMode,
} from '../lib/finisherCinematic.ts';
import { playSound } from '../services/soundManager.js';

const WEATHER_BADGES = {
  rain: { label: 'Heavy Rain', icon: CloudRain, className: 'bg-sky-500/20 text-sky-200 border-sky-400/40' },
  sun: { label: 'Harsh Sunlight', icon: Sun, className: 'bg-amber-500/20 text-amber-200 border-amber-400/40' },
  sandstorm: { label: 'Sandstorm', icon: Wind, className: 'bg-yellow-700/25 text-amber-200 border-yellow-600/40' },
  hail: { label: 'Hailstorm', icon: Snowflake, className: 'bg-cyan-500/20 text-cyan-200 border-cyan-400/40' },
};

const LANDSCAPE_MOVE_TINTS = {
  fire: 'from-orange-600/80 to-red-700/85 border-orange-300/65',
  water: 'from-sky-600/80 to-blue-700/85 border-sky-300/65',
  electric: 'from-amber-500/80 to-yellow-700/85 border-yellow-300/65',
  grass: 'from-emerald-600/80 to-green-700/85 border-emerald-300/65',
  ice: 'from-cyan-500/80 to-sky-700/85 border-cyan-300/65',
  psychic: 'from-fuchsia-600/80 to-purple-700/85 border-fuchsia-300/65',
  fighting: 'from-rose-600/80 to-red-800/85 border-rose-300/65',
  ghost: 'from-violet-600/80 to-indigo-800/85 border-violet-300/65',
  dragon: 'from-indigo-600/80 to-blue-800/85 border-indigo-300/65',
  steel: 'from-slate-500/85 to-slate-700/90 border-slate-300/65',
  dark: 'from-zinc-700/85 to-slate-900/90 border-zinc-400/65',
  fairy: 'from-pink-500/80 to-fuchsia-700/85 border-pink-300/65',
  poison: 'from-purple-600/80 to-fuchsia-800/85 border-purple-300/65',
  ground: 'from-amber-700/80 to-yellow-900/85 border-amber-400/65',
  flying: 'from-sky-500/80 to-indigo-700/85 border-sky-300/65',
  bug: 'from-lime-600/80 to-emerald-800/85 border-lime-300/65',
  rock: 'from-stone-500/80 to-amber-800/85 border-stone-300/65',
  normal: 'from-stone-500/80 to-amber-700/80 border-amber-200/60',
};

export default function PokemonBattleArena({
  battle,
  profileA = {},
  profileB = {},
  onNavigate,
  roomId,
  onBack = null,
  backLabel = 'Back',
  backFallbackRoute = 'comparison',
  backFallbackParam = null,
  hideBackButton = false,
  hideBackdrop = false,
  onFinaleContinue = null,
}) {
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [showSwitchMenu, setShowSwitchMenu] = useState(false);
  const [showReplacementModal, setShowReplacementModal] = useState(false);
  const [showBattleLogModal, setShowBattleLogModal] = useState(false);
  const [stageWebglReady, setStageWebglReady] = useState(false);
  const [selectedMoveIndex, setSelectedMoveIndex] = useState(null);
  const [pendingSwitchSlot, setPendingSwitchSlot] = useState(null);
  const [ballCommand, setBallCommand] = useState(null);
  const [ballStatus, setBallStatus] = useState({ sideA: 'idle', sideB: 'idle' });
  const [finisherView, setFinisherView] = useState(null);
  const submittingActionRef = useRef(false);
  const cinematicModeRef = useRef(getCinematicKoMode());
  const introSentKeyRef = useRef(null);
  const prevMySlotRef = useRef(null);
  const prevOppSlotRef = useRef(null);
  const triggeredBallKeysRef = useRef(new Set());
  const triggeredKoKeysRef = useRef(new Set());
  const lastAttackMetaRef = useRef({
    moveName: null,
    moveType: 'normal',
    isCrit: false,
    isSuper: false,
  });
  const finisherRef = useRef(null);
  const finisherAudioPhasesRef = useRef(new Set());
  const pendingMatchResultRef = useRef(null);
  const hasNavigatedToResultsRef = useRef(false);
  const onFinaleContinueRef = useRef(onFinaleContinue);
  onFinaleContinueRef.current = onFinaleContinue;
  const wasLiveMatchRef = useRef(
    Boolean(battle?.battleMatch && battle.battleMatch.phase !== 'completed' && battle.battleMatch.status !== 'completed')
  );

  // Suppress all looping BGM throughout 6v6 Arena Battle (SFX & cries full quality)
  useBattleBgmLock(true, 'pokemon-battle-arena');

  useEffect(() => {
    cinematicModeRef.current = getCinematicKoMode();
    return subscribeCinematicKoMode((nextMode) => {
      cinematicModeRef.current = nextMode;
    });
  }, []);

  const bm = battle.battleMatch;
  const configuredRoundTimer = Number(bm?.round_timer_seconds ?? 60);
  const [roundSecsLeft, setRoundSecsLeft] = useState(configuredRoundTimer);
  const battleStartedSoundRef = useRef(false);

  useEffect(() => {
    if (bm?.id && !battleStartedSoundRef.current) {
      battleStartedSoundRef.current = true;
      playSound('battleStart');
    }
  }, [bm?.id]);

  useEffect(() => {
    if (!configuredRoundTimer || configuredRoundTimer <= 0) {
      setRoundSecsLeft(0);
      return undefined;
    }
    setRoundSecsLeft(configuredRoundTimer);
    const interval = setInterval(() => {
      setRoundSecsLeft((s) => Math.max(0, s - 1));
    }, 1000);
    return () => clearInterval(interval);
  }, [bm?.current_round, bm?.phase, configuredRoundTimer]);

  const rulesObj = bm?.battle_rules || {};
  const teamATrainer = profileA.display_name || profileA.username || 'Player 1';
  const teamBTrainer = profileB.display_name || profileB.username || 'Player 2';

  const mySlots = battle.mySlots || [];
  const oppSlots = battle.oppSlots || [];
  const myActive = battle.myActiveSlot;
  const oppActive = battle.oppActiveSlot;
  const mySide = battle.mySide || 'A';
  const oppSide = battle.oppSide || 'B';

  const isLocalHotSeat = Boolean(battle.isLocalHotSeat);
  const actingSide = isLocalHotSeat ? battle.hotSeatSide || 'A' : mySide;
  const actingSlots = isLocalHotSeat
    ? actingSide === 'B'
      ? battle.teamBSlots || []
      : battle.teamASlots || []
    : mySlots;
  const actingActive = isLocalHotSeat
    ? actingSide === 'B'
      ? battle.activeSlotB
      : battle.activeSlotA
    : myActive;
  const actingTrainerName = actingSide === 'B' ? teamBTrainer : teamATrainer;
  const actingRemaining = actingSlots.filter((s) => !s.fainted && s.current_hp > 0).length;

  const isForcedSwitch = bm?.phase === 'forced_switch';
  const iNeedForcedSwitch = battle.isForcedSwitchForMe;
  const alreadySubmittedThisRound = Boolean(battle.myAction && !battle.myAction.resolved);

  useEffect(() => {
    if (iNeedForcedSwitch) {
      setSelectedMoveIndex(null);
      setPendingSwitchSlot(null);
    } else {
      setShowReplacementModal(false);
    }
  }, [iNeedForcedSwitch]);

  // Clear pending local selections cleanly when active fighter, turn side, round, or phase changes
  useEffect(() => {
    setSelectedMoveIndex(null);
    setPendingSwitchSlot(null);
    if (!iNeedForcedSwitch) {
      setShowSwitchMenu(false);
      setShowReplacementModal(false);
    }
    submittingActionRef.current = false;
  }, [bm?.current_round, bm?.phase, actingSide, actingActive?.slot_number, iNeedForcedSwitch]);

  const events = (battle.events || []).map((e) => ({
    id: e.id || e.seq,
    turn: e.round_number,
    type: e.event_type,
    actorSide: e.actor_side,
    targetSide: e.target_side,
    moveName: e.move_name,
    moveType: e.move_type,
    damageClass: e.damage_class || e.damageClass || null,
    damage: e.damage,
    amount: e.amount ?? null,
    effectiveness: e.effectiveness != null ? Number(e.effectiveness) : null,
    isCrit: e.is_crit,
    status: e.status,
    message: e.message,
  }));
  const latestEvent = events[events.length - 1] || null;
  const anim = useTurnBattleAnimationQueue({
    events,
    mySide,
    oppSide,
    battleId: bm?.id || roomId || 'local',
    myCurrentHp: myActive?.current_hp ?? 0,
    oppCurrentHp: oppActive?.current_hp ?? 0,
  });
  const displayEvent = anim.activeEvent || latestEvent;
  const weatherMeta = bm?.weather ? WEATHER_BADGES[bm.weather] : null;
  const WeatherIcon = weatherMeta?.icon || null;

  const myMoves = Array.isArray(actingActive?.moves) ? actingActive.moves : [];
  const allOutOfPp = myMoves.length > 0 && myMoves.every((m) => (m.pp ?? 0) <= 0);
  const isBallAnimating = ballStatus.sideA !== 'idle' || ballStatus.sideB !== 'idle';
  const isFinisherActive = Boolean(finisherView && finisherView.phase !== 'none');
  const isPlayingKOSequence = isFinisherActive;
  const isRecalling =
    ballStatus.sideA === 'recalling' ||
    ballStatus.sideA === 'fainted_recalling' ||
    ballStatus.sideB === 'recalling' ||
    ballStatus.sideB === 'fainted_recalling' ||
    finisherView?.phase === 'ko_recall';
  const isAnimatingTurn =
    Boolean(anim.isPlaying || anim.hasPendingEvents) || isBallAnimating || isPlayingKOSequence;
  const isStageLocked = isAnimatingTurn || isRecalling;

  // Strict state gate: ONLY open "Choose Replacement Pokémon" AFTER attack, K.O. blow,
  // HP drain, and Pokéball recall have 100% completed, followed by a clean 300ms beat.
  useEffect(() => {
    if (!iNeedForcedSwitch || isAnimatingTurn || isRecalling) {
      setShowReplacementModal(false);
      return undefined;
    }
    const tid = window.setTimeout(() => {
      setShowReplacementModal(true);
    }, 300);
    return () => window.clearTimeout(tid);
  }, [iNeedForcedSwitch, isAnimatingTurn, isRecalling]);
  const canSubmitMove =
    bm?.phase === 'battle' &&
    !alreadySubmittedThisRound &&
    !battle.actionLoading &&
    !isStageLocked &&
    !iNeedForcedSwitch &&
    Boolean(actingActive) &&
    !actingActive.fainted &&
    (actingActive.current_hp ?? 0) > 0;
  const canSubmitSwitch =
    !battle.actionLoading &&
    !isStageLocked &&
    ((bm?.phase === 'battle' && !alreadySubmittedThisRound) || iNeedForcedSwitch);

  const isCompletedPhase = bm?.phase === 'completed' || bm?.status === 'completed';
  if (bm && !isCompletedPhase) {
    wasLiveMatchRef.current = true;
  }

  const battleKeyId = String(bm?.id || roomId || 'local');

  const handleBallTransitionStateChange = useCallback((patch) => {
    if (!patch) return;
    setBallStatus((prev) => {
      const nextA = patch.sideA ?? prev.sideA;
      const nextB = patch.sideB ?? prev.sideB;
      if (nextA === prev.sideA && nextB === prev.sideB) return prev;
      return { sideA: nextA, sideB: nextB };
    });
  }, []);

  // Hard Failsafe Watchdog (1650ms max): guarantees send-out / recall banners ALWAYS auto-unlock
  // to the interactive player turn without ever requiring the user to click SKIP.
  useEffect(() => {
    if (ballStatus.sideA === 'idle' && ballStatus.sideB === 'idle') return undefined;
    const watchdogTid = window.setTimeout(() => {
      setBallStatus({ sideA: 'idle', sideB: 'idle' });
      setBallCommand({ key: `${battleKeyId}:watchdog-unlock:${Date.now()}`, kind: 'skip' });
    }, 1650);
    return () => window.clearTimeout(watchdogTid);
  }, [ballStatus.sideA, ballStatus.sideB, battleKeyId]);

  // Safety guard for turn animation lock (never allow an individual banner/stat-boost lock to persist)
  useEffect(() => {
    if (!anim.isPlaying) return undefined;
    const animWatchdogTid = window.setTimeout(() => {
      anim.skipAnimations?.();
    }, 1800);
    return () => window.clearTimeout(animWatchdogTid);
  }, [anim.isPlaying, anim.activeEvent?.id, anim.skipAnimations]);

  const handleSkipActiveSequence = useCallback(() => {
    const activeFin = finisherRef.current;
    if (activeFin) {
      if (!activeFin.canSkip) return;
      if (activeFin.isMatchEnd && !activeFin.skippingOut && activeFin.phase !== 'fade_out') {
        if (!finisherAudioPhasesRef.current.has('winner_sting')) {
          finisherAudioPhasesRef.current.add('winner_sting');
          playSfx(activeFin.isPlayerWinner ? 'sfx-win-sting' : 'sfx-defeat-sting', {
            forceGesture: true,
          });
        }
        const skipping = beginUltraFinisherSkip(activeFin);
        finisherRef.current = skipping;
        setFinisherView(skipping);
        if (skipping.completed && !hasNavigatedToResultsRef.current) {
          hasNavigatedToResultsRef.current = true;
          finisherRef.current = null;
          setFinisherView(null);
          onFinaleContinueRef.current?.();
        }
        return;
      }
      // Mid-round K.O. skip -> immediately clear finisher & Poké Ball rig cleanly
      finisherRef.current = null;
      setFinisherView(null);
      setBallStatus({ sideA: 'idle', sideB: 'idle' });
      setBallCommand({ key: `${battleKeyId}:skip:${Date.now()}`, kind: 'skip' });
      return;
    }

    if (anim.isPlaying) {
      anim.skipAnimations?.();
    }

    if (ballStatus.sideA !== 'idle' || ballStatus.sideB !== 'idle') {
      setBallStatus({ sideA: 'idle', sideB: 'idle' });
      setBallCommand({ key: `${battleKeyId}:skip-ball:${Date.now()}`, kind: 'skip' });
    }
  }, [battleKeyId, ballStatus.sideA, ballStatus.sideB, anim]);

  // SPACE / Enter skips active K.O. finisher or Poké Ball sequence cleanly without colliding with inputs
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onKeyDown = (e) => {
      const target = e.target;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      const hasSkipTarget =
        Boolean(finisherRef.current?.canSkip) ||
        ballStatus.sideA !== 'idle' ||
        ballStatus.sideB !== 'idle';
      if (!hasSkipTarget) return;
      if (e.code === 'Space' || e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        if (!e.repeat) {
          handleSkipActiveSequence();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSkipActiveSequence, ballStatus.sideA, ballStatus.sideB]);

  // Round 1 Opening Poké Ball Send-Out (StrictMode-safe via introSentKeyRef)
  useEffect(() => {
    if (!bm?.id || isCompletedPhase || !myActive || !oppActive) return;
    const introKey = `${battleKeyId}:intro:ball`;
    if (introSentKeyRef.current === introKey) return;
    introSentKeyRef.current = introKey;
    prevMySlotRef.current = { ...myActive };
    prevOppSlotRef.current = { ...oppActive };

    setBallCommand({
      key: introKey,
      kind: 'intro_both',
      slotA: { ...myActive },
      slotB: { ...oppActive },
      mode: cinematicModeRef.current,
    });
  }, [bm?.id, battleKeyId, isCompletedPhase, myActive?.slot_number, oppActive?.slot_number]);

  // Keep cached HP/fainted metadata fresh for the currently active slot without re-triggering send-outs on sync
  if (myActive && prevMySlotRef.current && prevMySlotRef.current.slot_number === myActive.slot_number) {
    prevMySlotRef.current = { ...prevMySlotRef.current, fainted: myActive.fainted, current_hp: myActive.current_hp };
  }
  if (oppActive && prevOppSlotRef.current && prevOppSlotRef.current.slot_number === oppActive.slot_number) {
    prevOppSlotRef.current = { ...prevOppSlotRef.current, fainted: oppActive.fainted, current_hp: oppActive.current_hp };
  }

  // Detect Voluntary Switch Pokémon & Post-K.O. Replacement Send-Out on Side A & Side B
  // Guarded strictly by real slot_number transitions so Realtime syncs on the same active fighters never re-lock Stand by...
  useEffect(() => {
    if (!bm?.id || isCompletedPhase) return;
    if (myActive && prevMySlotRef.current && prevMySlotRef.current.slot_number !== myActive.slot_number) {
      const prev = prevMySlotRef.current;
      const key = `${battleKeyId}:${bm.current_round ?? 1}:A:${prev.slot_number}->${myActive.slot_number}:ball`;
      prevMySlotRef.current = { ...myActive };
      if (!triggeredBallKeysRef.current.has(key)) {
        triggeredBallKeysRef.current.add(key);
        const wasFainted = Boolean(prev.fainted || (prev.current_hp ?? 0) <= 0);
        setBallCommand({
          key,
          side: 'A',
          kind: wasFainted ? 'send_out' : 'switch_chain',
          outgoingSlot: prev,
          incomingSlot: { ...myActive },
          mode: cinematicModeRef.current,
        });
      }
    } else if (myActive) {
      prevMySlotRef.current = { ...myActive };
    }

    if (oppActive && prevOppSlotRef.current && prevOppSlotRef.current.slot_number !== oppActive.slot_number) {
      const prev = prevOppSlotRef.current;
      const key = `${battleKeyId}:${bm.current_round ?? 1}:B:${prev.slot_number}->${oppActive.slot_number}:ball`;
      prevOppSlotRef.current = { ...oppActive };
      if (!triggeredBallKeysRef.current.has(key)) {
        triggeredBallKeysRef.current.add(key);
        const wasFainted = Boolean(prev.fainted || (prev.current_hp ?? 0) <= 0);
        setBallCommand({
          key,
          side: 'B',
          kind: wasFainted ? 'send_out' : 'switch_chain',
          outgoingSlot: prev,
          incomingSlot: { ...oppActive },
          mode: cinematicModeRef.current,
        });
      }
    } else if (oppActive) {
      prevOppSlotRef.current = { ...oppActive };
    }
  }, [
    bm?.id,
    bm?.current_round,
    battleKeyId,
    isCompletedPhase,
    myActive?.slot_number,
    oppActive?.slot_number,
  ]);

  // Capture latest attack move metadata for Ultra Cinema K.O. finisher callouts
  useEffect(() => {
    const evt = anim.activeEvent;
    if (!evt) return;
    if (evt.type === 'move_use' || evt.type === 'attack_hit') {
      lastAttackMetaRef.current = {
        moveName: evt.moveName || lastAttackMetaRef.current.moveName || 'Finishing Strike',
        moveType: evt.moveType || lastAttackMetaRef.current.moveType || 'normal',
        isCrit: Boolean(evt.isCrit),
        isSuper: Boolean(evt.effectiveness != null && evt.effectiveness >= 2),
      };
    }
  }, [anim.activeEvent]);

  // Launch Mid-Round V2 K.O. Finisher on faint event (deduplicated per battle:turn:side:ko)
  useEffect(() => {
    const evt = anim.activeEvent;
    if (!evt || evt.type !== 'faint' || isCompletedPhase) return;
    const rawTarget = evt.targetSide || evt.actorSide;
    const loserUiSide = rawTarget === mySide ? 'A' : rawTarget === oppSide ? 'B' : rawTarget === 'B' ? 'B' : 'A';
    const winnerUiSide = loserUiSide === 'A' ? 'B' : 'A';
    const koKey = `${battleKeyId}:${evt.turn ?? bm?.current_round ?? 1}:${loserUiSide}:ko`;
    if (triggeredKoKeysRef.current.has(koKey)) return;
    triggeredKoKeysRef.current.add(koKey);

    const winnerSlot = winnerUiSide === 'A' ? myActive : oppActive;
    const loserSlot = loserUiSide === 'A' ? myActive : oppActive;
    // If the replacement Pokémon is already live & healthy on the field (e.g. instant CPU forced switch in Gauntlet),
    // skip launching a stale mid-round KO recall over the new active fighter.
    if (loserSlot && !loserSlot.fainted && (loserSlot.current_hp ?? 0) > 0) {
      return;
    }
    const meta = lastAttackMetaRef.current;

    const nextFin = createUltraFinisherState({
      koKey,
      mode: cinematicModeRef.current,
      isMatchEnd: false,
      reducedMotion: prefersReducedMotionSafe(),
      winner: {
        side: winnerUiSide,
        name: winnerSlot?.pokemon_name || winnerSlot?.name || 'Winner',
        pokemonId: Number(winnerSlot?.pokemon_id || 25),
        baseSpeciesId: winnerSlot?.base_species_id || null,
        artworkUrl: winnerSlot?.artwork_url || winnerSlot?.sprite_url || null,
        primaryType: winnerSlot?.primary_type || 'normal',
        hpPct: winnerSlot?.max_hp
          ? Math.max(1, Math.round(((winnerSlot.current_hp ?? 0) / winnerSlot.max_hp) * 100))
          : 50,
        normX: winnerUiSide === 'A' ? 0.3 : 0.7,
        normY: 0.62,
      },
      loser: {
        side: loserUiSide,
        name: loserSlot?.pokemon_name || loserSlot?.name || 'Opponent',
        pokemonId: Number(loserSlot?.pokemon_id || 25),
        baseSpeciesId: loserSlot?.base_species_id || null,
        artworkUrl: loserSlot?.artwork_url || loserSlot?.sprite_url || null,
        primaryType: loserSlot?.primary_type || 'normal',
        hpPct: 0,
        normX: loserUiSide === 'A' ? 0.3 : 0.7,
        normY: 0.62,
      },
      finishingMoveName: meta.moveName || 'Finishing Strike',
      finishingMoveType: meta.moveType || winnerSlot?.primary_type || 'normal',
      isPlayerWinner: winnerUiSide === 'A',
      isCritical: meta.isCrit,
      isSuperEffective: meta.isSuper,
    });

    finisherRef.current = nextFin;
    finisherAudioPhasesRef.current = new Set([nextFin.phase]);
    setFinisherView(nextFin);

    playSfx('sfx-guard-clash', { forceGesture: true, playbackRate: 0.82 });
    if (nextFin.mode !== 'off') {
      playSfx('sfx-slowmo-bass-drop', { forceGesture: true });
    }
    playSfx('sfx-ko-drop', { forceGesture: true, playbackRate: 0.8 });
  }, [anim.activeEvent, isCompletedPhase, battleKeyId, bm?.current_round, mySide, oppSide, myActive, oppActive]);

  // Launch Match-End Final K.O. V2 "Ultra Cinema" Finisher STRICTLY AFTER final-turn attack exchange reaches impact/faint!
  useEffect(() => {
    if (!isCompletedPhase || !wasLiveMatchRef.current) return;

    // Derive authoritative lethal move from the final turn's server events (handles 1v1 OHKO & multi-move turns)
    const recentEvents = events.slice(-10);
    let derivedMeta = { ...lastAttackMetaRef.current };
    for (let i = recentEvents.length - 1; i >= 0; i -= 1) {
      const ev = recentEvents[i];
      if (ev && (ev.type === 'attack_hit' || ev.type === 'move_use') && ev.moveName) {
        derivedMeta = {
          moveName: ev.moveName,
          moveType: ev.moveType || derivedMeta.moveType || 'normal',
          isCrit: Boolean(ev.isCrit || derivedMeta.isCrit),
          isSuper: Boolean(
            (ev.effectiveness != null && ev.effectiveness >= 2) || derivedMeta.isSuper
          ),
        };
        break;
      }
    }

    const playerWon = !bm?.winner_side || bm.winner_side === mySide;
    const winnerUiSide = playerWon ? 'A' : 'B';
    const loserUiSide = playerWon ? 'B' : 'A';
    const winnerSlot = playerWon ? myActive : oppActive;
    const loserSlot = playerWon ? oppActive : myActive;
    const myAlive = mySlots.filter((s) => !s.fainted && (s.current_hp ?? 0) > 0).length;
    const oppAlive = oppSlots.filter((s) => !s.fainted && (s.current_hp ?? 0) > 0).length;
    const winnerHpPct = winnerSlot?.max_hp
      ? Math.max(1, Math.round(((winnerSlot.current_hp ?? 0) / winnerSlot.max_hp) * 100))
      : 50;
    const isFlawlessSweep = Boolean(playerWon && myAlive === mySlots.length && oppAlive === 0);

    // Always buffer authoritative conclusion immediately so UI knows final turn is resolving
    pendingMatchResultRef.current = {
      battleId: battleKeyId,
      winnerSide: bm?.winner_side || mySide,
      scoreLabel: `${myAlive} - ${oppAlive}`,
      finishingMoveName: derivedMeta.moveName || 'Finishing Strike',
      finishingMoveType: derivedMeta.moveType || winnerSlot?.primary_type || 'normal',
    };

    // CRITICAL GATE: Let the final turn's actual attack animation(s) & HP drain play FIRST!
    // Only kick off the slow-mo K.O. finisher once the lethal hit reaches 'faint' (or queue settles).
    const finalTurnAttacksStillPlaying =
      (anim.hasPendingEvents || anim.isPlaying) && anim.activeEvent?.type !== 'faint';
    if (finalTurnAttacksStillPlaying) return;

    const koKey = `${battleKeyId}:match-end:ko`;
    if (triggeredKoKeysRef.current.has(koKey)) return;
    triggeredKoKeysRef.current.add(koKey);

    const nextFin = createUltraFinisherState({
      koKey,
      mode: cinematicModeRef.current,
      isMatchEnd: true,
      reducedMotion: prefersReducedMotionSafe(),
      winner: {
        side: winnerUiSide,
        name: winnerSlot?.pokemon_name || winnerSlot?.name || 'Champion',
        pokemonId: Number(winnerSlot?.pokemon_id || 25),
        baseSpeciesId: winnerSlot?.base_species_id || null,
        artworkUrl: winnerSlot?.artwork_url || winnerSlot?.sprite_url || null,
        primaryType: winnerSlot?.primary_type || 'normal',
        hpPct: winnerHpPct,
        normX: winnerUiSide === 'A' ? 0.3 : 0.7,
        normY: 0.62,
      },
      loser: {
        side: loserUiSide,
        name: loserSlot?.pokemon_name || loserSlot?.name || 'Opponent',
        pokemonId: Number(loserSlot?.pokemon_id || 25),
        baseSpeciesId: loserSlot?.base_species_id || null,
        artworkUrl: loserSlot?.artwork_url || loserSlot?.sprite_url || null,
        primaryType: loserSlot?.primary_type || 'normal',
        hpPct: 0,
        normX: loserUiSide === 'A' ? 0.3 : 0.7,
        normY: 0.62,
      },
      finishingMoveName: derivedMeta.moveName || 'Finishing Strike',
      finishingMoveType: derivedMeta.moveType || winnerSlot?.primary_type || 'normal',
      scoreLabel: `${myAlive} - ${oppAlive}`,
      isPlayerWinner: playerWon,
      isCritical: derivedMeta.isCrit,
      isSuperEffective: derivedMeta.isSuper,
      isFlawlessSweep,
    });

    finisherRef.current = nextFin;
    finisherAudioPhasesRef.current = new Set([nextFin.phase]);
    setFinisherView(nextFin);

    if (nextFin.phase === 'anticipation_cutin') {
      playSfx('sfx-card-intro', { forceGesture: true, playbackRate: 1.12 });
      playPokemonCry(
        nextFin.winner.pokemonId,
        0.85,
        nextFin.winner.baseSpeciesId,
        1.0
      );
    } else {
      playSfx('sfx-guard-clash', { forceGesture: true, playbackRate: 0.82 });
      if (nextFin.mode !== 'off') {
        playSfx('sfx-slowmo-bass-drop', { forceGesture: true });
      }
      playSfx('sfx-ko-drop', { forceGesture: true, playbackRate: 0.8 });
    }
  }, [
    isCompletedPhase,
    battleKeyId,
    bm?.winner_side,
    mySide,
    myActive,
    oppActive,
    mySlots,
    oppSlots,
    events.length,
    anim.isPlaying,
    anim.hasPendingEvents,
    anim.activeEvent?.type,
  ]);

  // Independent Unscaled rAF Timeline Loop for Active Finisher (zero per-frame React state churn!)
  const activeFinisherKoKey = finisherView?.koKey || null;
  useEffect(() => {
    if (!activeFinisherKoKey || typeof window === 'undefined') return undefined;
    let cancelled = false;
    let rafId = 0;
    let lastTs = performance.now();
    let uiSyncAccum = 0;
    let spotlightElapsedMs = -1;

    const tick = (now) => {
      if (cancelled) return;
      const cur = finisherRef.current;
      if (!cur || cur.completed) return;

      const rawDt = Math.min(50, Math.max(0, now - lastTs));
      const rawDtSec = rawDt / 1000;
      lastTs = now;

      const prevPhase = cur.phase;
      const prevFlash = cur.impactFlashActive;
      const prevSkip = cur.canSkip;
      const next = advanceUltraFinisherState(cur, rawDtSec, 1);
      finisherRef.current = next;

      // Phase-transition audio choreography (strictly SFX + PokéAPI cries; zero BGM)
      if (next.phase !== prevPhase) {
        if (next.phase === 'hitstop_impact' && !finisherAudioPhasesRef.current.has('hitstop_impact')) {
          finisherAudioPhasesRef.current.add('hitstop_impact');
          playSfx('sfx-guard-clash', { forceGesture: true, playbackRate: 0.82 });
          playSfx('sfx-slowmo-bass-drop', { forceGesture: true });
          playSfx('sfx-ko-drop', { forceGesture: true, playbackRate: 0.8 });
        } else if (next.phase === 'ko_recall' && !finisherAudioPhasesRef.current.has('ko_recall')) {
          finisherAudioPhasesRef.current.add('ko_recall');
          playSfx('sfx-pokeball-recall', { forceGesture: true });
          playSfx('sfx-ko-drop', { forceGesture: true, volumeScale: 0.85 });
          if (next.loser?.pokemonId) {
            playPokemonCry(next.loser.pokemonId, 0.82, next.loser.baseSpeciesId, 0.86);
          }
        } else if (
          next.phase === 'winner_spotlight' &&
          !finisherAudioPhasesRef.current.has('winner_spotlight')
        ) {
          finisherAudioPhasesRef.current.add('winner_spotlight');
          if (next.winner?.pokemonId) {
            playPokemonCry(next.winner.pokemonId, 0.96, next.winner.baseSpeciesId, 1.0);
          }
          if (next.isPlayerWinner) {
            playSfx('sfx-crowd-swell', { forceGesture: true });
          }
          spotlightElapsedMs = 0;
        }
      }

      if (spotlightElapsedMs >= 0 && !finisherAudioPhasesRef.current.has('winner_sting')) {
        spotlightElapsedMs += rawDt;
        if (spotlightElapsedMs >= 220) {
          finisherAudioPhasesRef.current.add('winner_sting');
          playSfx(next.isPlayerWinner ? 'sfx-win-sting' : 'sfx-defeat-sting', {
            forceGesture: true,
          });
        }
      }

      if (next.completed) {
        finisherRef.current = null;
        setFinisherView(null);
        if (next.isMatchEnd && !hasNavigatedToResultsRef.current) {
          hasNavigatedToResultsRef.current = true;
          onFinaleContinueRef.current?.();
        }
        return;
      }

      uiSyncAccum += rawDt;
      const needsSync =
        next.phase !== prevPhase ||
        next.impactFlashActive !== prevFlash ||
        next.canSkip !== prevSkip ||
        ((next.phase === 'ko_recall' || next.phase === 'fade_out') && uiSyncAccum >= 55);
      if (needsSync) {
        uiSyncAccum = 0;
        setFinisherView(next);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
    };
  }, [activeFinisherKoKey]);

  const selectedMoveObj =
    selectedMoveIndex === -1
      ? { id: -1, display_name: 'Struggle', type_name: 'normal', damage_class: 'physical' }
      : selectedMoveIndex != null && myMoves[selectedMoveIndex]
        ? myMoves[selectedMoveIndex]
        : null;
  const selectedSwitchSlotObj =
    pendingSwitchSlot != null
      ? actingSlots.find(
          (s) => s.slot_number === pendingSwitchSlot && !s.fainted && s.current_hp > 0
        ) || null
      : null;

  const handleSelectMove = (e, idx) => {
    e?.stopPropagation?.();
    if (!canSubmitMove) return;
    setPendingSwitchSlot(null);
    setSelectedMoveIndex(idx);
  };

  const handleConfirmMove = async (e) => {
    e?.stopPropagation?.();
    if (!canSubmitMove || selectedMoveIndex == null) return;
    if (submittingActionRef.current || battle.actionLoading) return;
    submittingActionRef.current = true;
    const moveIdxToSubmit = selectedMoveIndex;
    try {
      await battle.useMove(moveIdxToSubmit);
      setSelectedMoveIndex(null);
    } finally {
      submittingActionRef.current = false;
    }
  };

  const handleToggleSwitchMenu = (e) => {
    e?.stopPropagation?.();
    if (iNeedForcedSwitch) {
      setShowSwitchMenu(true);
      return;
    }
    setSelectedMoveIndex(null);
    setPendingSwitchSlot(null);
    setShowSwitchMenu((prev) => !prev);
  };

  const handleSelectSwitchCandidate = (e, slotNumber) => {
    e?.stopPropagation?.();
    if (!canSubmitSwitch) return;
    setSelectedMoveIndex(null);
    setPendingSwitchSlot(slotNumber);
  };

  const handleImmediateSwitch = async (e, slotNumber) => {
    e?.stopPropagation?.();
    if (!canSubmitSwitch || slotNumber == null) return;
    if (submittingActionRef.current || battle.actionLoading) return;
    submittingActionRef.current = true;
    setSelectedMoveIndex(null);
    setPendingSwitchSlot(slotNumber);
    try {
      await battle.switchPokemon(slotNumber);
      setPendingSwitchSlot(null);
      setShowSwitchMenu(false);
      setShowReplacementModal(false);
    } finally {
      submittingActionRef.current = false;
    }
  };

  const handleConfirmSwitch = async (e) => {
    e?.stopPropagation?.();
    if (!canSubmitSwitch || pendingSwitchSlot == null) return;
    if (submittingActionRef.current || battle.actionLoading) return;
    submittingActionRef.current = true;
    const slotToSwitch = pendingSwitchSlot;
    try {
      await battle.switchPokemon(slotToSwitch);
      setPendingSwitchSlot(null);
      setShowSwitchMenu(false);
      setShowReplacementModal(false);
    } finally {
      submittingActionRef.current = false;
    }
  };

  const mySwitchAnim =
    displayEvent?.type === 'switch_in' && displayEvent.actorSide === mySide
      ? 'animate-battle-enter-left'
      : '';
  const oppSwitchAnim =
    displayEvent?.type === 'switch_in' && displayEvent.actorSide === oppSide
      ? 'animate-battle-enter-right'
      : '';

  const didLocalPlayerWin = !bm?.winner_side || bm.winner_side === mySide;
  const winningTrainerName = bm?.winner_side === 'B' ? teamBTrainer : teamATrainer;
  const winningSpotlightPokemon = bm?.winner_side === oppSide ? oppActive : myActive;
  const defeatedSpotlightPokemon = didLocalPlayerWin ? oppActive : myActive;

  const isAuctionBattle =
    backFallbackRoute === 'auction' ||
    String(bm?.game_mode || bm?.source_mode || '').toLowerCase() === 'auction';
  const arenaModeBannerLabel = isAuctionBattle ? 'POKÉAUCTION ARENA BATTLE' : 'POKÉDRAFT ARENA BATTLE';

  // Compute live fighter status chips (ARRIVING... / RECALLING... / FAINTED • RECALLING / ACTIVE)
  const myCardStatusChip =
    ballStatus.sideA === 'arriving'
      ? { label: 'ARRIVING...', className: 'bg-cyan-500/20 border-cyan-300/60 text-cyan-200 animate-pulse' }
      : ballStatus.sideA === 'recalling'
        ? { label: 'RECALLING...', className: 'bg-amber-500/20 border-amber-300/60 text-amber-200 animate-pulse' }
        : ballStatus.sideA === 'fainted_recalling' || (finisherView?.phase === 'ko_recall' && finisherView.loser?.side === 'A')
          ? { label: 'FAINTED • RECALLING', className: 'bg-rose-500/25 border-rose-400/70 text-rose-200 animate-pulse' }
          : myActive?.fainted
            ? { label: 'FAINTED', className: 'bg-rose-500/20 border-rose-400/50 text-rose-300' }
            : { label: 'ACTIVE', className: 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200' };

  const oppCardStatusChip =
    ballStatus.sideB === 'arriving'
      ? { label: 'ARRIVING...', className: 'bg-amber-500/20 border-amber-300/60 text-amber-200 animate-pulse' }
      : ballStatus.sideB === 'recalling'
        ? { label: 'RECALLING...', className: 'bg-amber-500/20 border-amber-300/60 text-amber-200 animate-pulse' }
        : ballStatus.sideB === 'fainted_recalling' || (finisherView?.phase === 'ko_recall' && finisherView.loser?.side === 'B')
          ? { label: 'FAINTED • RECALLING', className: 'bg-rose-500/25 border-rose-400/70 text-rose-200 animate-pulse' }
          : oppActive?.fainted
            ? { label: 'FAINTED', className: 'bg-rose-500/20 border-rose-400/50 text-rose-300' }
            : { label: 'ACTIVE', className: 'bg-rose-500/15 border-rose-400/40 text-rose-200' };

  const myRemaining = mySlots.filter((s) => !s.fainted && s.current_hp > 0).length;
  const oppRemaining = oppSlots.filter((s) => !s.fainted && s.current_hp > 0).length;
  const activeSpeakerName =
    actingActive?.pokemon_name || actingActive?.name || myActive?.pokemon_name || 'Active Pokémon';
  const myActiveName = myActive?.pokemon_name || myActive?.name || 'Active Fighter';
  const oppActiveName = oppActive?.pokemon_name || oppActive?.name || 'Opponent';

  const recallingSideAName =
    (ballCommand?.side === 'A'
      ? ballCommand.outgoingSlot?.pokemon_name || ballCommand.outgoingSlot?.name
      : null) ||
    (finisherView?.loser?.side === 'A' ? finisherView.loser.name : null) ||
    myActiveName;
  const recallingSideBName =
    (ballCommand?.side === 'B'
      ? ballCommand.outgoingSlot?.pokemon_name || ballCommand.outgoingSlot?.name
      : null) ||
    (finisherView?.loser?.side === 'B' ? finisherView.loser.name : null) ||
    oppActiveName;

  // Top-center dynamic Stage Status Banner copy & style
  const stageContextBanner = (() => {
    if (finisherView && finisherView.phase === 'ko_recall') {
      return {
        text: `${(finisherView.loser?.name || 'POKÉMON').toUpperCase()} DEFEATED • TRAINER RECALLING!`,
        className: 'bg-rose-950/80 border-rose-400/65 text-rose-100 shadow-[0_0_24px_rgba(244,63,94,0.45)]',
      };
    }
    if (ballStatus.sideA === 'fainted_recalling') {
      return {
        text: `${teamATrainer.toUpperCase()} RECALLING ${recallingSideAName.toUpperCase()}...`,
        className: 'bg-rose-950/80 border-rose-400/65 text-rose-100',
      };
    }
    if (ballStatus.sideB === 'fainted_recalling') {
      return {
        text: `${teamBTrainer.toUpperCase()} RECALLING ${recallingSideBName.toUpperCase()}...`,
        className: 'bg-rose-950/80 border-rose-400/65 text-rose-100',
      };
    }
    if (ballStatus.sideA === 'arriving' && ballStatus.sideB === 'arriving') {
      return {
        text: `GO! ${myActiveName.toUpperCase()} & ${oppActiveName.toUpperCase()}! • POKÉBALL SEND-OUT!`,
        className: 'bg-cyan-950/80 border-cyan-300/65 text-cyan-100 shadow-[0_0_24px_rgba(34,211,238,0.4)]',
      };
    }
    if (ballStatus.sideA === 'arriving') {
      return {
        text: `GO! ${myActiveName.toUpperCase()}! • POKÉBALL SEND-OUT!`,
        className: 'bg-cyan-950/80 border-cyan-300/65 text-cyan-100 shadow-[0_0_24px_rgba(34,211,238,0.4)]',
      };
    }
    if (ballStatus.sideB === 'arriving') {
      return {
        text: `GO! ${oppActiveName.toUpperCase()}! • POKÉBALL SEND-OUT!`,
        className: 'bg-amber-950/80 border-amber-300/65 text-amber-100 shadow-[0_0_24px_rgba(251,191,36,0.4)]',
      };
    }
    if (ballStatus.sideA === 'recalling') {
      return {
        text: `${teamATrainer.toUpperCase()} RECALLING ${recallingSideAName.toUpperCase()}...`,
        className: 'bg-amber-950/80 border-amber-400/60 text-amber-100',
      };
    }
    if (ballStatus.sideB === 'recalling') {
      return {
        text: `${teamBTrainer.toUpperCase()} RECALLING ${recallingSideBName.toUpperCase()}...`,
        className: 'bg-rose-950/80 border-rose-400/60 text-rose-100',
      };
    }
    return {
      text: `${arenaModeBannerLabel} • ROUND #${bm?.current_round ?? 1}`,
      className: 'bg-[#091124]/80 border-cyan-400/40 text-cyan-100',
    };
  })();
  const myActiveLevel = myActive?.level ?? 50;
  const oppActiveLevel = oppActive?.level ?? 50;
  const myPrimaryType = myActive?.primary_type || myActive?.types?.[0] || 'normal';
  const mySecondaryType = myActive?.secondary_type || myActive?.types?.[1] || null;
  const oppPrimaryType = oppActive?.primary_type || oppActive?.types?.[0] || 'normal';
  const oppSecondaryType = oppActive?.secondary_type || oppActive?.types?.[1] || null;
  const myResolved = myActive ? resolveBattleStats(myActive) : null;
  const oppResolved = oppActive ? resolveBattleStats(oppActive) : null;
  const myAbilityName = myActive?.ability_display_name || myResolved?.ability?.displayName || 'Standard';
  const oppAbilityName = oppActive?.ability_display_name || oppResolved?.ability?.displayName || 'Standard';
  const myAbilityActive =
    myActive?.ability_implemented !== undefined
      ? Boolean(myActive.ability_implemented)
      : isAbilityImplemented(myActive?.ability_name || myResolved?.ability);
  const oppAbilityActive =
    oppActive?.ability_implemented !== undefined
      ? Boolean(oppActive.ability_implemented)
      : isAbilityImplemented(oppActive?.ability_name || oppResolved?.ability);

  return (
    <div className="battle-arena-root relative min-h-dvh overflow-x-clip">
      {/* Turn-Based Mobile Portrait Auto-Rotate Prompt (NO joystick/gamepad) */}
      <MobileRotatePromptOverlay
        title="Rotate Your Phone"
        subtitle="Play Arena Battle in landscape mode for full move visibility and unobstructed 3D combat."
        onExitToHub={() => (onBack ? onBack() : onNavigate('home'))}
      />

      {!hideBackdrop && (
        <ArenaHeroBackdrop imageUrl="/images/poke-legends-bg.png" opacityClass="opacity-[0.35]" />
      )}

      <div className="battle-arena-inner relative z-20 max-w-[1440px] mx-auto px-3 sm:px-6 py-3 space-y-2.5">
        {/* TOP HEADER BAR — CYAN-TO-GOLD FROSTED GLASSMORPHISM */}
        <header className="hide-mobile-landscape rounded-2xl bg-[#0d1422]/75 backdrop-blur-md border border-white/15 ring-1 ring-inset ring-cyan-400/15 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2.5 shadow-[0_12px_36px_rgba(0,0,0,0.45)]">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {!hideBackButton && (
              <BackButton
                label={backLabel}
                fallbackRoute={backFallbackRoute}
                fallbackParam={backFallbackParam ?? roomId}
                onClick={onBack || undefined}
                onNavigate={onNavigate}
              />
            )}
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-400 text-slate-950 font-black uppercase tracking-wider text-[10px]">
              <Swords className="w-3.5 h-3.5" />
              Round #{bm?.current_round ?? 1}
            </span>

            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-xl bg-[#0B0F17] border border-slate-800 font-mono-num">
              <span className="text-sky-300 font-bold truncate max-w-[120px]">{teamATrainer}</span>
              <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-200 font-black">
                {battle.teamASlots.filter((s) => !s.fainted).length}/{battle.teamASlots.length}
              </span>
              <span className="text-slate-500 font-bold">VS</span>
              <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-200 font-black">
                {battle.teamBSlots.filter((s) => !s.fainted).length}/{battle.teamBSlots.length}
              </span>
              <span className="text-rose-300 font-bold truncate max-w-[120px]">{teamBTrainer}</span>
            </div>

            {iNeedForcedSwitch ? (
              <span className="px-2.5 py-1 rounded-lg bg-rose-500/20 border border-rose-400/50 text-rose-200 font-bold">
                Replacement Required!
              </span>
            ) : isForcedSwitch ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-400/40 text-amber-200 font-semibold">
                <Clock className="w-3 h-3" /> Opponent switching Pokémon...
              </span>
            ) : alreadySubmittedThisRound ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-400/40 text-emerald-200 font-semibold">
                <CheckCircle2 className="w-3 h-3" />
                Action locked — {battle.opponentSubmitted ? 'Resolving...' : 'Waiting for opponent'}
              </span>
            ) : (
              <span className="px-2.5 py-1 rounded-lg bg-sky-500/15 border border-sky-400/40 text-sky-200 font-semibold">
                Select Move or Switch
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {configuredRoundTimer > 0 ? (
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-mono-num font-bold ${
                  roundSecsLeft <= 10
                    ? 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                    : 'bg-[#0B0F17] border-slate-800 text-slate-200'
                }`}
              >
                <Clock className="w-3 h-3" />
                {roundSecsLeft}s
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0B0F17] border border-slate-800 text-slate-400 font-semibold">
                <Clock className="w-3 h-3" />
                Unlimited
              </span>
            )}

            {rulesObj.battle_mode === 'simplified' && (
              <span className="px-2 py-1 rounded-lg bg-amber-500/15 border border-amber-400/40 text-amber-200 text-[10px] font-bold uppercase">
                Simplified Mode
              </span>
            )}
            {rulesObj.abilities_enabled === false && rulesObj.battle_mode !== 'simplified' && (
              <span className="px-2 py-1 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 text-[10px] font-bold uppercase">
                Abilities Off
              </span>
            )}

            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-300 mr-1">
              <Radio className="w-3 h-3" />
              {battle.realtimeStatus === 'SUBSCRIBED' ? 'Realtime Synced' : 'Live Polling'}
            </span>

            <div className="hidden md:block">
              <AudioControls variant="compact" />
            </div>

            {bm?.phase === 'completed' && (
              <button
                type="button"
                onClick={() => onNavigate('battle-results', roomId)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-400 text-slate-950 font-extrabold cursor-pointer"
              >
                <Trophy className="w-3.5 h-3.5" />
                View Results
              </button>
            )}

            {!confirmLeave ? (
              <button
                type="button"
                onClick={() => setConfirmLeave(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-rose-200 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Leave
              </button>
            ) : (
              <div className="inline-flex items-center gap-1.5 bg-rose-500/15 border border-rose-500/40 rounded-xl px-2.5 py-1">
                <span className="text-[11px] text-rose-200 font-semibold">Leave arena?</span>
                <button
                  type="button"
                  onClick={() => onNavigate('home')}
                  className="px-2 py-0.5 rounded bg-rose-500 text-white text-[10px] font-bold cursor-pointer"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmLeave(false)}
                  className="px-2 py-0.5 rounded bg-slate-800 text-slate-200 text-[10px] font-bold cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </header>

        {/* PERSISTENT SCOREBOARD */}
        <div className="hide-mobile-landscape">
          <BattleScoreboard
            teamAName={teamATrainer}
            teamBName={teamBTrainer}
            teamASlots={battle.teamASlots}
            teamBSlots={battle.teamBSlots}
            currentRound={bm?.current_round ?? 1}
            startedAt={bm?.started_at}
            completedAt={bm?.completed_at}
            events={battle.events || []}
          />
        </div>

        {battle.error && (
          <div
            role="alert"
            className="rounded-xl bg-rose-500/15 border border-rose-500/40 p-2.5 text-xs text-rose-200 flex items-center justify-between gap-2"
          >
            <span className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {battle.error}
            </span>
            <button
              type="button"
              onClick={battle.clearError}
              className="text-rose-200 hover:underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* UNIFIED SINGLE-SCREEN 3D COMBAT STAGE + FROSTED GLASSMORPHISM OVERLAY HUD */}
        <div className="battle-arena-stage-card rounded-2xl bg-[#0d1422]/70 backdrop-blur-md border border-white/15 ring-1 ring-inset ring-amber-300/15 p-3 sm:p-4 space-y-2.5 shadow-[0_18px_54px_rgba(0,0,0,0.58)]">
          {/* Top Battle Log Banner & Optional History Modal Toggle */}
          <div className="hide-mobile-landscape flex flex-wrap items-center justify-between gap-2">
            <div className="px-3 py-1 rounded-full bg-[#070c17]/80 border border-amber-400/40 text-[11px] font-extrabold uppercase tracking-wider text-amber-200 truncate max-w-full sm:max-w-[72%]">
              {displayEvent?.effectiveness >= 2
                ? 'Super Effective Strike!'
                : displayEvent?.isCrit
                  ? 'Critical Hit!'
                  : displayEvent?.message || 'Battle Ready'}
            </div>

            <div className="flex items-center gap-2">
              {isBallAnimating && !isFinisherActive && (
                <button
                  type="button"
                  data-testid="skip-ball-sequence-btn"
                  onClick={handleSkipActiveSequence}
                  className="inline-flex items-center gap-1 px-2.5 py-1 min-h-[32px] rounded-full bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-300/45 text-[10px] font-black uppercase tracking-wider text-cyan-200 cursor-pointer"
                >
                  <FastForward className="w-3 h-3" />
                  <span>Skip</span>
                </button>
              )}
              {weatherMeta && WeatherIcon && (
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-semibold ${weatherMeta.className}`}
                >
                  <WeatherIcon className="w-3.5 h-3.5" />
                  {weatherMeta.label}
                </span>
              )}
              <button
                type="button"
                onClick={() => setShowBattleLogModal((prev) => !prev)}
                className="px-2.5 py-1 rounded-full bg-[#070c17]/80 border border-white/15 hover:border-cyan-400/50 text-[10px] font-bold uppercase tracking-wider text-slate-200 cursor-pointer"
              >
                {showBattleLogModal ? 'Hide Log' : `Battle Log (${events.length})`}
              </button>
            </div>
          </div>

          <section
            aria-label="Unified 3D Combat Stage"
            className={`battle-arena-stage-box relative flex flex-col min-h-[760px] sm:min-h-[640px] lg:h-[72vh] lg:min-h-[620px] rounded-2xl bg-[#050a14] border border-cyan-400/35 ring-1 ring-inset ring-amber-300/15 overflow-hidden shadow-[0_20px_60px_rgba(0,0,0,0.68)] ${
              anim.screenShake ? 'animate-battle-crit-shake' : ''
            }`}
          >
            {/* MOBILE LANDSCAPE SINGLE SLIM TOP HEADER (h-10, merged mode & round + Donate + Audio) */}
            <div
              data-testid="battle-landscape-top-hud"
              className="battle-landscape-only h-10 shrink-0 w-full px-3 bg-[#090d16]/95 border-b border-white/10 z-30 items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  aria-label="Back"
                  onClick={() => (onBack ? onBack() : onNavigate(backFallbackRoute || 'home', backFallbackParam ?? roomId))}
                  className="w-7 h-7 rounded-lg bg-slate-900 border border-white/15 text-cyan-200 flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                </button>
                <img
                  src="/pokedropin-logo.png"
                  alt="PokéDropIn"
                  className="h-5 w-auto object-contain select-none pointer-events-none shrink-0"
                />
                <span className="font-display text-xs font-black uppercase tracking-wider text-white truncate">
                  {arenaModeBannerLabel} • ROUND #{bm?.current_round ?? 1}
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => openDonateSupportModal()}
                  className="h-7 px-2.5 rounded-full border border-amber-400/60 bg-amber-500/15 text-amber-200 font-display text-[10px] font-black uppercase tracking-wider inline-flex items-center gap-1 cursor-pointer"
                >
                  <Heart className="w-3 h-3 fill-amber-300 text-amber-300 shrink-0" />
                  <span>DONATE</span>
                </button>
                <AudioControls variant="icon-dropdown" />
              </div>
            </div>

            <div className="battle-arena-stage-viewport relative flex-1 min-h-0 w-full h-full">
            {/* MOBILE LANDSCAPE FLOATING CORNER HP CARDS (Center completely open for 3D combat) */}
            {!isFinisherActive && (
              <div
                data-testid="battle-landscape-corner-hp"
                className="battle-landscape-only pointer-events-none absolute top-2 inset-x-3 z-20 items-start justify-between gap-3"
              >
                {myActive ? (
                  <div className="pointer-events-auto w-[38%] max-w-[290px] p-2 rounded-xl bg-slate-900/82 backdrop-blur-md border border-cyan-400/40 flex items-center gap-2.5 shadow-xl">
                    <div className="w-10 h-10 shrink-0 rounded-lg bg-slate-950/85 border border-cyan-400/30 p-0.5 flex items-center justify-center">
                      <PokemonImage
                        officialArtworkUrl={myActive.artwork_url || myActive.sprite}
                        frontSpriteUrl={myActive.sprite_url || myActive.sprite}
                        alt={myActiveName}
                        className="w-full h-full"
                        eager
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-1.5">
                        <span className="px-1.5 py-0.5 rounded bg-cyan-500/20 border border-cyan-400/50 text-[8px] font-black uppercase tracking-wider text-cyan-200">
                          YOU • {myCardStatusChip.label}
                        </span>
                      </div>
                      <div className="font-display text-xs font-bold text-white whitespace-nowrap overflow-hidden text-ellipsis leading-tight">
                        {myActiveName}
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="flex-1">
                          <HPBarAnimation
                            currentHp={anim.displayMyHp}
                            maxHp={myActive.max_hp}
                            heightClass="h-1.5"
                          />
                        </div>
                        <span className="font-mono-num text-[11px] font-bold text-slate-100 shrink-0">
                          {anim.displayMyHp} / {myActive.max_hp} HP
                        </span>
                      </div>
                    </div>
                  </div>
                ) : <div />}

                {oppActive ? (
                  <div className="pointer-events-auto w-[38%] max-w-[290px] p-2 rounded-xl bg-slate-900/82 backdrop-blur-md border border-rose-400/40 flex items-center justify-end gap-2.5 text-right shadow-xl">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-end gap-1.5">
                        <span className="px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-400/50 text-[8px] font-black uppercase tracking-wider text-rose-200">
                          OPPONENT • {oppCardStatusChip.label}
                        </span>
                      </div>
                      <div className="font-display text-xs font-bold text-white whitespace-nowrap overflow-hidden text-ellipsis leading-tight">
                        {oppActiveName}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num text-[11px] font-bold text-slate-100 shrink-0">
                          {anim.displayOppHp} / {oppActive.max_hp} HP
                        </span>
                        <div className="flex-1">
                          <HPBarAnimation
                            currentHp={anim.displayOppHp}
                            maxHp={oppActive.max_hp}
                            heightClass="h-1.5"
                            alignRight
                          />
                        </div>
                      </div>
                    </div>
                    <div className="w-10 h-10 shrink-0 rounded-lg bg-slate-950/85 border border-rose-400/30 p-0.5 flex items-center justify-center">
                      <PokemonImage
                        officialArtworkUrl={oppActive.artwork_url || oppActive.sprite}
                        frontSpriteUrl={oppActive.sprite_url || oppActive.sprite}
                        alt={oppActiveName}
                        className="w-full h-full"
                        eager
                      />
                    </div>
                  </div>
                ) : <div />}
              </div>
            )}
            {/* Full Background Backdrop & Full-Viewport 3D WebGL Arena */}
            {!hideBackdrop && (
              <img
                src="/images/bg-arena-ensemble.jpg"
                alt=""
                loading="lazy"
                decoding="async"
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 w-full h-full object-cover object-center opacity-[0.16]"
              />
            )}

            <MoveStage3DViewport
              myActive={myActive}
              oppActive={oppActive}
              anim={anim}
              weather={bm?.weather || null}
              mySide={mySide}
              oppSide={oppSide}
              isOpponentCpu={Boolean(bm?.team_b_is_cpu || profileB?.is_cpu)}
              finisher={finisherView}
              ballCommand={ballCommand}
              fillContainer
              showStageBadge={false}
              onWebglReadyChange={setStageWebglReady}
              onBallTransitionStateChange={handleBallTransitionStateChange}
            />

            {/* Smooth frosted shell badge while WebGL 3D stage initializes (avoids stark dark blank box) */}
            {!stageWebglReady && (
              <div
                aria-hidden="true"
                data-testid="stage-webgl-loading-shell"
                className="pointer-events-none absolute inset-0 z-[5] flex items-center justify-center bg-gradient-to-b from-[#071022]/65 via-[#09152b]/45 to-[#060b16]/75 backdrop-blur-[2px]"
              >
                <div className="px-4 py-1.5 rounded-full bg-[#0d1422]/80 border border-cyan-400/35 text-[10px] font-black uppercase tracking-[0.2em] text-cyan-200/90 shadow-[0_8px_24px_rgba(0,0,0,0.5)]">
                  3D Combat Stage Ready
                </div>
              </div>
            )}

            {/* Top-Center Dynamic Stage Status Banner (Hidden in mobile landscape since merged into top header) */}
            {!isFinisherActive && (
              <div
                data-testid="arena-stage-status-banner"
                className="hide-mobile-landscape pointer-events-none absolute top-2.5 inset-x-0 z-20 flex justify-center px-3"
              >
                <div
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full backdrop-blur-md border text-[10px] sm:text-[11px] font-black uppercase tracking-[0.16em] ${stageContextBanner.className}`}
                >
                  <Sparkles className="w-3 h-3 text-amber-300 shrink-0" />
                  <span className="truncate max-w-[82vw] sm:max-w-md">{stageContextBanner.text}</span>
                </div>
              </div>
            )}

            {/* Global Combat FX Layer */}
            <CriticalHitEffect
              active={Boolean(anim.hitState?.isCrit)}
              triggerKey={anim.hitState?.id || ''}
            />
            <ProjectileEffect projectile={anim.projectile} />

            {/* Mid-Arena Combat Telemetry (Damage Numbers + Protect Shields + Non-WebGL Sprite Fallback) */}
            <div className="pointer-events-none absolute inset-x-4 top-36 bottom-44 z-10 grid grid-cols-2 items-center">
              {myActive ? (
                <div className="relative flex flex-col items-center justify-center h-full">
                  {anim.floatingEffect?.side === 'A' && (
                    <DamageNumber
                      eventKey={anim.floatingEffect.id}
                      damage={anim.floatingEffect.damage}
                      healAmount={anim.floatingEffect.healAmount}
                      effectiveness={anim.floatingEffect.effectiveness}
                      isCrit={anim.floatingEffect.isCrit}
                      isProtected={anim.floatingEffect.isProtected}
                      isImmune={anim.floatingEffect.isImmune}
                      isMissed={anim.floatingEffect.isMissed}
                      statusLabel={anim.floatingEffect.statusLabel}
                      statLabel={anim.floatingEffect.statLabel}
                    />
                  )}
                  <ProtectShieldEffect
                    active={anim.protectState?.side === 'A' && anim.protectState.active}
                    rippling={anim.protectState?.side === 'A' && anim.protectState.rippling}
                    showBadge={anim.protectState?.side === 'A' && anim.protectState.showBadge}
                    label={anim.protectState?.label || 'PROTECTED!'}
                  />
                  {!stageWebglReady && (
                    <div className={`relative py-2 ${mySwitchAnim}`}>
                      <div className="w-32 h-5 rounded-full bg-sky-400/15 blur-sm mx-auto absolute bottom-0 left-1/2 -translate-x-1/2" />
                      <PokemonFaintAnimation
                        fainted={Boolean(myActive?.fainted || anim.faintSide === 'A')}
                        pokemonName={myActiveName}
                      >
                        <PokemonAttackAnimation
                          active={anim.attackState?.side === 'A'}
                          side="A"
                          moveType={anim.attackState?.moveType || myPrimaryType}
                          isChargeMove={Boolean(anim.attackState?.isChargeMove)}
                        >
                          <PokemonHitReaction
                            hitEvent={anim.hitState?.side === 'A' ? anim.hitState : null}
                            side="A"
                          >
                            <PokemonImage
                              officialArtworkUrl={myActive.artwork_url || myActive.sprite}
                              frontSpriteUrl={myActive.sprite_url || myActive.sprite}
                              alt={myActiveName}
                              className="w-20 h-20 sm:w-40 sm:h-40 relative z-10"
                              eager
                            />
                          </PokemonHitReaction>
                        </PokemonAttackAnimation>
                      </PokemonFaintAnimation>
                    </div>
                  )}
                </div>
              ) : (
                <div />
              )}

              {oppActive ? (
                <div className="relative flex flex-col items-center justify-center h-full">
                  {anim.floatingEffect?.side === 'B' && (
                    <DamageNumber
                      eventKey={anim.floatingEffect.id}
                      damage={anim.floatingEffect.damage}
                      healAmount={anim.floatingEffect.healAmount}
                      effectiveness={anim.floatingEffect.effectiveness}
                      isCrit={anim.floatingEffect.isCrit}
                      isProtected={anim.floatingEffect.isProtected}
                      isImmune={anim.floatingEffect.isImmune}
                      isMissed={anim.floatingEffect.isMissed}
                      statusLabel={anim.floatingEffect.statusLabel}
                      statLabel={anim.floatingEffect.statLabel}
                    />
                  )}
                  <ProtectShieldEffect
                    active={anim.protectState?.side === 'B' && anim.protectState.active}
                    rippling={anim.protectState?.side === 'B' && anim.protectState.rippling}
                    showBadge={anim.protectState?.side === 'B' && anim.protectState.showBadge}
                    label={anim.protectState?.label || 'PROTECTED!'}
                  />
                  {!stageWebglReady && (
                    <div className={`relative py-2 ${oppSwitchAnim}`}>
                      <div className="w-32 h-5 rounded-full bg-rose-400/15 blur-sm mx-auto absolute bottom-0 left-1/2 -translate-x-1/2" />
                      <PokemonFaintAnimation
                        fainted={Boolean(oppActive?.fainted || anim.faintSide === 'B')}
                        pokemonName={oppActiveName}
                      >
                        <PokemonAttackAnimation
                          active={anim.attackState?.side === 'B'}
                          side="B"
                          moveType={anim.attackState?.moveType || oppPrimaryType}
                          isChargeMove={Boolean(anim.attackState?.isChargeMove)}
                        >
                          <PokemonHitReaction
                            hitEvent={anim.hitState?.side === 'B' ? anim.hitState : null}
                            side="B"
                          >
                            <PokemonImage
                              officialArtworkUrl={oppActive.artwork_url || oppActive.sprite}
                              frontSpriteUrl={oppActive.sprite_url || oppActive.sprite}
                              alt={oppActiveName}
                              className="w-20 h-20 sm:w-40 sm:h-40 relative z-10"
                              eager
                            />
                          </PokemonHitReaction>
                        </PokemonAttackAnimation>
                      </PokemonFaintAnimation>
                    </div>
                  )}
                </div>
              ) : (
                <div />
              )}
            </div>

            {/* DYNAMIC TOP HUD ROW INSIDE STAGE (dims cleanly during V2 Ultra Cinema Finisher) */}
            <div
              className={`hide-mobile-landscape pointer-events-none absolute top-10 sm:top-4 inset-x-2.5 sm:inset-x-4 z-20 flex flex-row justify-between items-start gap-2 sm:gap-4 transition-opacity duration-200 ${
                isFinisherActive ? 'opacity-25' : 'opacity-100'
              }`}
            >
              {/* Top-Left: Stage Pill + Your Active Fighter Glassmorphic Card */}
              <div className="flex flex-col items-start gap-1.5 min-w-0 w-[48%] sm:w-auto">
                <span className="pointer-events-auto hidden sm:inline-flex items-center px-2.5 py-0.5 rounded-md bg-[#091124]/82 border border-cyan-400/45 text-[10px] font-black uppercase tracking-wider text-cyan-200 backdrop-blur-sm">
                  3D COMBAT STAGE
                </span>

                {myActive && (
                  <div
                    data-testid="active-fighter-hud-left"
                    className="pointer-events-auto bg-[#091124]/78 backdrop-blur-md border border-cyan-400/45 border-l-2 border-l-cyan-300 rounded-xl p-2 sm:p-3 w-full sm:w-80 shadow-[0_12px_32px_rgba(0,0,0,0.65)]"
                  >
                    <div className="flex items-center gap-2 sm:gap-3">
                      <div className="w-11 h-11 sm:w-16 sm:h-16 shrink-0 rounded-xl bg-slate-900/80 border border-cyan-400/35 flex items-center justify-center p-1">
                        <PokemonImage
                          officialArtworkUrl={myActive.artwork_url || myActive.sprite}
                          frontSpriteUrl={myActive.sprite_url || myActive.sprite}
                          alt={myActiveName}
                          className="w-full h-full"
                          eager
                        />
                      </div>

                      <div className="min-w-0 flex-1 space-y-1 sm:space-y-1.5">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-cyan-300 truncate">
                            {isLocalHotSeat ? `${teamATrainer}` : 'YOUR FIGHTER'} · LV.{myActiveLevel}
                          </span>
                          <span
                            data-testid="fighter-status-chip-left"
                            className={`px-1.5 py-0.5 rounded border text-[8px] sm:text-[9px] font-black uppercase tracking-wider shrink-0 ${myCardStatusChip.className}`}
                          >
                            {myCardStatusChip.label}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-display text-xs sm:text-base font-extrabold text-slate-50 truncate">
                            {myActiveName}
                          </span>
                          {myActive.status && STATUS_BADGE_MAP[myActive.status] && (
                            <span
                              className={`px-1.5 py-0.5 rounded border text-[8px] font-bold shrink-0 ${STATUS_BADGE_MAP[myActive.status].className}`}
                            >
                              {STATUS_BADGE_MAP[myActive.status].label}
                            </span>
                          )}
                          {isLocalHotSeat && actingSide === 'A' && bm?.phase !== 'completed' && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-400/20 border border-amber-400/50 text-[9px] font-black uppercase text-amber-300 shrink-0">
                              Acting
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <div className="hidden sm:block">
                            <PokemonTypes
                              primaryType={myPrimaryType}
                              secondaryType={mySecondaryType}
                              size="sm"
                            />
                          </div>
                          <span className="text-[10px] sm:text-[11px] font-mono-num text-slate-100 font-bold ml-auto">
                            {anim.displayMyHp} / {myActive.max_hp} HP
                          </span>
                        </div>

                        <HPBarAnimation
                          currentHp={anim.displayMyHp}
                          maxHp={myActive.max_hp}
                          heightClass="h-2"
                        />

                        <div className="hidden sm:block text-[10px] text-slate-300 truncate">
                          Ability: <strong className="text-white">{myAbilityName}</strong>{' '}
                          ({myAbilityActive ? 'Active' : 'Passive'}) · {myRemaining}/{mySlots.length} Ready
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Top-Right: Opponent Active Fighter Glassmorphic Card */}
              {oppActive && (
                <div className="flex flex-col items-end sm:mt-7 min-w-0 w-[48%] sm:w-auto">
                  <div
                    data-testid="active-fighter-hud-right"
                    className="pointer-events-auto bg-[#091124]/78 backdrop-blur-md border border-rose-400/45 border-r-2 border-r-rose-400 rounded-xl p-2 sm:p-3 w-full sm:w-80 shadow-[0_12px_32px_rgba(0,0,0,0.65)]"
                  >
                    <div className="flex items-center gap-2 sm:gap-3">
                      <div className="min-w-0 flex-1 space-y-1 sm:space-y-1.5">
                        <div className="flex items-center justify-between gap-1">
                          <span
                            data-testid="fighter-status-chip-right"
                            className={`px-1.5 py-0.5 rounded border text-[8px] sm:text-[9px] font-black uppercase tracking-wider shrink-0 ${oppCardStatusChip.className}`}
                          >
                            {oppCardStatusChip.label}
                          </span>
                          <span className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-rose-300 truncate">
                            {isLocalHotSeat ? `${teamBTrainer}` : 'OPPONENT'} · LV.{oppActiveLevel}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-display text-xs sm:text-base font-extrabold text-slate-50 truncate">
                            {oppActiveName}
                          </span>
                          {oppActive.status && STATUS_BADGE_MAP[oppActive.status] && (
                            <span
                              className={`px-1.5 py-0.5 rounded border text-[8px] font-bold shrink-0 ${STATUS_BADGE_MAP[oppActive.status].className}`}
                            >
                              {STATUS_BADGE_MAP[oppActive.status].label}
                            </span>
                          )}
                          {isLocalHotSeat && actingSide === 'B' && bm?.phase !== 'completed' && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-400/20 border border-amber-400/50 text-[9px] font-black uppercase text-amber-300 shrink-0">
                              Acting
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <div className="hidden sm:block">
                            <PokemonTypes
                              primaryType={oppPrimaryType}
                              secondaryType={oppSecondaryType}
                              size="sm"
                            />
                          </div>
                          <span className="text-[10px] sm:text-[11px] font-mono-num text-slate-100 font-bold ml-auto">
                            {anim.displayOppHp} / {oppActive.max_hp} HP
                          </span>
                        </div>

                        <HPBarAnimation
                          currentHp={anim.displayOppHp}
                          maxHp={oppActive.max_hp}
                          heightClass="h-2"
                          alignRight
                        />

                        <div className="hidden sm:block text-[10px] text-slate-300 truncate">
                          Ability: <strong className="text-white">{oppAbilityName}</strong>{' '}
                          ({oppAbilityActive ? 'Active' : 'Passive'}) · {oppRemaining}/{oppSlots.length} Ready
                        </div>
                      </div>

                      <div className="w-11 h-11 sm:w-16 sm:h-16 shrink-0 rounded-xl bg-slate-900/80 border border-rose-400/35 flex items-center justify-center p-1">
                        <PokemonImage
                          officialArtworkUrl={oppActive.artwork_url || oppActive.sprite}
                          frontSpriteUrl={oppActive.sprite_url || oppActive.sprite}
                          alt={oppActiveName}
                          className="w-full h-full"
                          eager
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            </div>

            {/* MOBILE LANDSCAPE COMPACT TURN-BASED COMMAND TRAY (4 Moves + Confirm/Switch, NO Joystick) */}
            <div
              data-testid="battle-landscape-command-tray"
              className={`battle-landscape-only flex-col shrink-0 px-3 py-2 bg-[#0a101d]/95 border-t border-white/10 z-30 transition-opacity duration-200 ${
                isFinisherActive ? 'opacity-15 pointer-events-none' : 'opacity-100'
              }`}
            >
              <div className="text-[10px] font-bold tracking-wider text-amber-400 uppercase mb-1.5 truncate">
                {isStageLocked
                  ? 'RESOLVING COMBAT...'
                  : iNeedForcedSwitch
                    ? `${actingTrainerName.toUpperCase()}: SELECT REPLACEMENT POKÉMON`
                    : `ATTACKS FOR ${activeSpeakerName.toUpperCase()} • ${myMoves.length} MOVES AVAILABLE`}
              </div>

              <div className="grid grid-cols-[1fr_195px] gap-2.5 items-stretch">
                {/* Left: 4-Column Horizontal Color-Coded Move Row */}
                {allOutOfPp ? (
                  <button
                    type="button"
                    disabled={!canSubmitMove}
                    onClick={(e) => handleSelectMove(e, -1)}
                    className="w-full py-2 px-3 rounded-xl border border-rose-400/60 bg-rose-600/30 text-rose-100 font-bold text-xs cursor-pointer"
                  >
                    Struggle (0 PP)
                  </button>
                ) : (
                  <div className="grid grid-cols-4 gap-2">
                    {myMoves.slice(0, 4).map((mv, idx) => {
                      const isLockedMove =
                        alreadySubmittedThisRound &&
                        battle.myAction?.action_type === 'move' &&
                        battle.myAction?.move_index === idx;
                      const isSelected = !alreadySubmittedThisRound && selectedMoveIndex === idx;
                      const noPp = (mv.pp ?? 0) <= 0;
                      const moveTitle = mv.display_name || mv.name || `Move ${idx + 1}`;
                      const typeKey = String(mv.type_name || 'normal').toLowerCase();
                      const tintCls = LANDSCAPE_MOVE_TINTS[typeKey] || LANDSCAPE_MOVE_TINTS.normal;
                      const powerLabel = mv.power != null && mv.damage_class !== 'status' ? mv.power : '--';

                      return (
                        <button
                          key={`ls-mv-${mv.id ?? idx}-${idx}`}
                          type="button"
                          aria-pressed={isSelected}
                          disabled={!canSubmitMove || noPp}
                          onClick={(e) => handleSelectMove(e, idx)}
                          className={`p-2 rounded-xl border bg-gradient-to-br text-left flex flex-col justify-between transition active:scale-95 cursor-pointer disabled:opacity-45 ${tintCls} ${
                            isSelected || isLockedMove
                              ? 'ring-2 ring-amber-300 shadow-[0_0_16px_rgba(251,191,36,0.45)] brightness-110'
                              : ''
                          }`}
                        >
                          <div className="text-[11px] font-extrabold text-white leading-tight truncate">
                            {moveTitle}
                          </div>
                          <div className="text-[9px] uppercase tracking-wider text-white/90 font-bold mt-0.5">
                            • {typeKey}
                          </div>
                          <div className="flex items-center justify-between text-[10px] font-semibold font-mono-num text-white/95 mt-1">
                            <span>Pow {powerLabel}</span>
                            <span>PP {mv.pp}/{mv.max_pp}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Right: Stacked Confirm Attack + Switch Pokémon */}
                <div className="flex flex-col gap-1.5">
                  <button
                    type="button"
                    disabled={!canSubmitMove || selectedMoveIndex == null || battle.actionLoading}
                    onClick={handleConfirmMove}
                    className="flex-1 min-h-[34px] px-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-[11px] tracking-wide uppercase inline-flex items-center justify-center gap-1.5 shadow-lg cursor-pointer disabled:opacity-45"
                  >
                    <Swords className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      {battle.actionLoading ? 'SUBMITTING...' : 'CONFIRM ATTACK'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={!canSubmitSwitch}
                    onClick={handleToggleSwitchMenu}
                    className="flex-1 min-h-[34px] px-2.5 rounded-xl bg-teal-950/90 border border-teal-400/40 text-teal-100 font-bold text-[11px] uppercase inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">SWITCH POKÉMON ({actingRemaining}/{actingSlots.length} READY)</span>
                  </button>
                </div>
              </div>
            </div>

            {/* DYNAMIC BOTTOM HUD DOCK INSIDE STAGE (Desktop & Portrait fallback) */}
            <div
              className={`hide-mobile-landscape battle-arena-move-dock pointer-events-auto absolute bottom-3 sm:bottom-4 inset-x-3 sm:inset-x-4 z-20 bg-[#091124]/82 backdrop-blur-md border border-white/15 ring-1 ring-inset ring-cyan-400/15 rounded-2xl p-3 space-y-2 shadow-[0_16px_44px_rgba(0,0,0,0.75)] transition-opacity duration-200 ${
                isFinisherActive ? 'opacity-15 pointer-events-none' : 'opacity-100'
              }`}
            >
              <div className="hide-mobile-landscape flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-[11px] font-black uppercase tracking-wider text-slate-200">
                  {ballStatus.sideA === 'arriving' || ballStatus.sideB === 'arriving'
                    ? 'SENDING OUT POKÉMON...'
                    : ballStatus.sideA === 'recalling' ||
                        ballStatus.sideB === 'recalling' ||
                        ballStatus.sideA === 'fainted_recalling' ||
                        ballStatus.sideB === 'fainted_recalling'
                      ? 'RECALLING POKÉMON...'
                      : anim.isPlaying
                        ? 'RESOLVING TURN...'
                        : iNeedForcedSwitch
                          ? `${actingTrainerName.toUpperCase()}: SELECT A REPLACEMENT POKÉMON`
                          : alreadySubmittedThisRound
                            ? `ACTION LOCKED FOR ${activeSpeakerName.toUpperCase()}`
                            : isLocalHotSeat
                              ? `${actingTrainerName.toUpperCase()} · ATTACKS FOR ${activeSpeakerName.toUpperCase()}`
                              : `ATTACKS FOR ${activeSpeakerName.toUpperCase()}`}
                </h2>
                <span className="text-[10px] font-mono-num text-cyan-200/80">
                  {isStageLocked
                    ? 'Stand by...'
                    : `${myMoves.length} ${myMoves.length === 1 ? 'Move' : 'Moves'} Available`}
                </span>
              </div>

              <div className="flex flex-wrap lg:flex-nowrap items-center gap-2.5">
                {/* Left/Center Dynamic Move Grid (1 to 4 moves cleanly without empty broken slots) */}
                {allOutOfPp ? (
                  <div className="flex-1">
                    <button
                      type="button"
                      data-testid="move-option-struggle"
                      disabled={!canSubmitMove}
                      onClick={(e) => handleSelectMove(e, -1)}
                      className={`w-full py-2.5 px-3 rounded-xl border font-bold text-xs cursor-pointer disabled:opacity-45 ${
                        selectedMoveIndex === -1
                          ? 'bg-amber-500/10 border-amber-400 text-amber-200 ring-1 ring-amber-400/50'
                          : 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                      }`}
                    >
                      Struggle (All moves at 0 PP · Inflicts 25% recoil)
                    </button>
                  </div>
                ) : (
                  <div
                    className={`battle-arena-move-grid grid gap-2 flex-1 w-full ${
                      myMoves.length === 1
                        ? 'grid-cols-1'
                        : myMoves.length === 2
                          ? 'grid-cols-2'
                          : myMoves.length === 3
                            ? 'grid-cols-1 sm:grid-cols-3'
                            : 'grid-cols-2 lg:grid-cols-4'
                    }`}
                  >
                    {myMoves.map((mv, idx) => {
                      const isLockedMove =
                        alreadySubmittedThisRound &&
                        battle.myAction?.action_type === 'move' &&
                        battle.myAction?.move_index === idx;
                      const isSelected = !alreadySubmittedThisRound && selectedMoveIndex === idx;
                      const noPp = (mv.pp ?? 0) <= 0;
                      const moveTitle = mv.display_name || mv.name || `Move ${idx + 1}`;
                      const powerLabel = mv.power != null && mv.damage_class !== 'status' ? mv.power : '--';
                      const accLabel = mv.accuracy != null ? `${mv.accuracy}%` : '--';

                      return (
                        <button
                          key={`${mv.id ?? mv.name ?? idx}-${idx}`}
                          type="button"
                          data-testid={`move-option-${idx}`}
                          aria-pressed={isSelected}
                          disabled={!canSubmitMove || noPp}
                          onClick={(e) => handleSelectMove(e, idx)}
                          className={`battle-arena-move-btn rounded-xl border px-2.5 py-2 text-left transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed space-y-1 ${
                            isLockedMove
                              ? 'bg-emerald-500/15 border-emerald-400 ring-1 ring-emerald-400/40'
                              : isSelected
                                ? 'border-amber-400 bg-amber-500/10 ring-1 ring-amber-400/45'
                                : 'bg-slate-900/70 border-slate-700/70 hover:border-amber-400/60 hover:bg-slate-900/95'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="font-display text-xs sm:text-[13px] font-bold text-slate-100 truncate">
                              {moveTitle}
                            </span>
                            <TypeBadge type={mv.type_name || 'normal'} size="sm" />
                          </div>
                          <div className="flex items-center justify-between gap-1.5 text-[10px] font-mono-num">
                            <span className="text-slate-300 truncate">
                              Pow {powerLabel} · Acc {accLabel}
                            </span>
                            <span
                              className={`shrink-0 font-bold ${
                                noPp ? 'text-rose-400' : 'text-amber-300'
                              }`}
                            >
                              PP {mv.pp}/{mv.max_pp}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Right Action Buttons */}
                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0 w-full lg:w-auto">
                  {!iNeedForcedSwitch && !alreadySubmittedThisRound && (
                    <button
                      type="button"
                      data-testid="confirm-attack-btn"
                      disabled={!canSubmitMove || selectedMoveIndex == null || battle.actionLoading}
                      onClick={handleConfirmMove}
                      className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs uppercase tracking-wider shadow-[0_6px_18px_rgba(251,191,36,0.28)] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                    >
                      <Swords className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {battle.actionLoading
                          ? 'Submitting Attack...'
                          : selectedMoveObj
                            ? `Confirm Attack: ${(selectedMoveObj.display_name || selectedMoveObj.name || '').toUpperCase()}`
                            : 'Confirm Attack'}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    data-testid="toggle-switch-menu-btn"
                    disabled={!canSubmitSwitch}
                    onClick={handleToggleSwitchMenu}
                    className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-teal-900/60 hover:bg-teal-800/70 border border-teal-500/40 text-xs font-semibold text-teal-200 cursor-pointer disabled:opacity-45 whitespace-nowrap transition-colors"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
                    <span>Switch Pokémon ({actingRemaining}/{actingSlots.length} Ready)</span>
                  </button>
                </div>
              </div>

              {/* Footer Helper Line */}
              <div className="hide-mobile-landscape text-[11px] text-slate-400 truncate">
                {iNeedForcedSwitch ? (
                  <span className="text-rose-300 font-semibold">
                    {activeSpeakerName} fainted — select an active bench Pokémon to continue combat.
                  </span>
                ) : alreadySubmittedThisRound ? (
                  <span className="text-emerald-300 font-semibold">
                    Turn locked for {activeSpeakerName} · waiting for round resolution.
                  </span>
                ) : selectedMoveObj ? (
                  <span>
                    Selected Move:{' '}
                    <strong className="text-amber-300">
                      {selectedMoveObj.display_name || selectedMoveObj.name}
                    </strong>{' '}
                    for <strong className="text-slate-200">{activeSpeakerName}</strong> ·{' '}
                    {activeSpeakerName} stays in combat until switched.
                  </span>
                ) : (
                  <span>
                    Select a move for <strong className="text-slate-200">{activeSpeakerName}</strong> ·{' '}
                    {activeSpeakerName} stays in combat until switched.
                  </span>
                )}
              </div>
            </div>

            {/* SHARED V2 "ULTRA CINEMA" SLOW-MO K.O. FINISHER OVERLAY (Mid-Round & Match-End) */}
            {finisherView && (
              <FinisherCinematicOverlay
                mode="arena-battle"
                cinematicMode={finisherView.mode}
                phase={finisherView.phase}
                isMatchEnd={finisherView.isMatchEnd}
                canSkip={finisherView.canSkip}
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
                onSkip={handleSkipActiveSequence}
              />
            )}

            {/* Direct fallback overlay only when opening an already-completed battle directly */}
            {isCompletedPhase && !anim.isPlaying && !finisherView && !wasLiveMatchRef.current && (
              didLocalPlayerWin ? (
                <BattleVictorySequence
                  winnerName={winningTrainerName}
                  pokemon={winningSpotlightPokemon}
                  subtitle="Opposing Pokémon defeated!"
                  onContinue={onFinaleContinue}
                />
              ) : (
                <BattleDefeatSequence
                  winnerName={winningTrainerName}
                  pokemon={defeatedSpotlightPokemon}
                  onContinue={onFinaleContinue}
                />
              )
            )}
          </section>
        </div>

        {/* COLLAPSIBLE FULL BATTLE LOG MODAL */}
        {showBattleLogModal && (
          <div className="relative z-40">
            <BattleActionLog currentEvent={latestEvent} events={events} />
          </div>
        )}
      </div>

      {/* TOP-LEVEL FIXED Z-50 SWITCH / REPLACEMENT POKÉMON MODAL (Never clipped by landscape stage or HUD) */}
      {(() => {
        const shouldShowSwitchModal =
          (showSwitchMenu && !isAnimatingTurn && !isRecalling) ||
          (showReplacementModal && iNeedForcedSwitch && !isAnimatingTurn && !isRecalling);
        if (!shouldShowSwitchModal) return null;

        const modalContent = (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={iNeedForcedSwitch ? 'Choose Replacement Pokémon' : 'Switch Pokémon'}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 pointer-events-auto"
            onClick={(e) => {
              if (e.target === e.currentTarget && !iNeedForcedSwitch) {
                setPendingSwitchSlot(null);
                setShowSwitchMenu(false);
              }
            }}
          >
            <div
              data-testid="switch-pokemon-panel"
              className={`w-full max-w-xl max-h-[85dvh] overflow-y-auto rounded-2xl bg-[#0b1120] border p-3 flex flex-col gap-2.5 shadow-[0_24px_60px_rgba(0,0,0,0.92)] ${
                iNeedForcedSwitch ? 'border-rose-400/50' : 'border-cyan-400/30'
              }`}
            >
              {/* Header */}
              <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-white/10">
                <div className="flex items-center gap-2 min-w-0">
                  <ArrowLeftRight
                    className={`w-4 h-4 shrink-0 ${
                      iNeedForcedSwitch ? 'text-rose-400' : 'text-cyan-400'
                    }`}
                  />
                  <h2 className="font-display text-xs sm:text-sm font-black uppercase tracking-wider text-white truncate">
                    {iNeedForcedSwitch
                      ? 'CHOOSE REPLACEMENT POKÉMON'
                      : `SWITCH POKÉMON • ${actingTrainerName}`}
                  </h2>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono-num text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-900 border border-white/10 text-emerald-300">
                    {actingRemaining}/{actingSlots.length} Ready
                  </span>
                  {!iNeedForcedSwitch && (
                    <button
                      type="button"
                      aria-label="Close switch menu"
                      onClick={(e) => {
                        e?.stopPropagation?.();
                        setPendingSwitchSlot(null);
                        setShowSwitchMenu(false);
                      }}
                      className="w-7 h-7 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-white/10 flex items-center justify-center text-slate-300 hover:text-white cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Pokémon Bench Grid (2-col mobile landscape / 3-col wider) */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {actingSlots.map((slot) => {
                  const isActive = actingActive?.slot_number === slot.slot_number;
                  const isFainted = slot.fainted || (slot.current_hp ?? 0) <= 0;
                  const disabled = !canSubmitSwitch || isActive || isFainted || battle.actionLoading;
                  const isReadyBench = !isActive && !isFainted;
                  const isSelectedForSwitch = pendingSwitchSlot === slot.slot_number;
                  const curHp = Math.max(0, Math.round(slot.current_hp ?? 0));
                  const maxHp = Math.max(1, Math.round(slot.max_hp ?? 1));
                  const pct = Math.max(0, Math.min(100, Math.round((curHp / maxHp) * 100)));
                  const slotPrimaryType = slot.primary_type || slot.types?.[0] || 'normal';
                  const slotSecondaryType = slot.secondary_type || slot.types?.[1] || null;
                  const slotName = slot.pokemon_name || slot.name || `Slot #${slot.slot_number}`;

                  return (
                    <button
                      key={slot.slot_number}
                      type="button"
                      data-testid={`switch-candidate-${slot.slot_number}`}
                      aria-pressed={isSelectedForSwitch}
                      disabled={disabled}
                      onClick={(e) => handleImmediateSwitch(e, slot.slot_number)}
                      className={`p-2.5 rounded-xl border text-left flex items-center gap-2.5 transition ${
                        isReadyBench
                          ? 'border-emerald-400/50 bg-emerald-950/30 hover:bg-emerald-900/45 hover:border-emerald-300/80 cursor-pointer active:scale-95'
                          : 'border-slate-800/80 bg-slate-900/60 opacity-40 pointer-events-none'
                      } ${isSelectedForSwitch ? 'ring-2 ring-emerald-300' : ''}`}
                    >
                      <PokemonImage
                        officialArtworkUrl={slot.artwork_url || slot.sprite}
                        frontSpriteUrl={slot.sprite_url || slot.sprite}
                        alt={slotName}
                        className={`w-11 h-11 shrink-0 ${isFainted ? 'grayscale' : ''}`}
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-start justify-between gap-1">
                          <span className="text-xs font-bold text-white leading-tight break-words">
                            {slotName}
                          </span>
                          {(isActive || isFainted) && (
                            <span
                              className={`shrink-0 px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider ${
                                isFainted
                                  ? 'bg-rose-500/20 text-rose-300 border border-rose-400/40'
                                  : 'bg-amber-500/20 text-amber-200 border border-amber-400/40'
                              }`}
                            >
                              {isFainted ? 'FAINTED' : 'ACTIVE'}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 flex-wrap">
                          <PokemonTypes
                            primaryType={slotPrimaryType}
                            secondaryType={slotSecondaryType}
                            size="xs"
                          />
                        </div>
                        <div className="space-y-0.5">
                          <div className="h-1.5 rounded-full bg-slate-900 overflow-hidden">
                            <div
                              className={`h-full ${hpBarColorClass(curHp, maxHp)}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <div className="text-[10px] font-mono-num text-slate-300 font-semibold">
                            HP {curHp}/{maxHp}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Compact Footer Hint */}
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10 text-[11px]">
                <span className={iNeedForcedSwitch ? 'text-rose-300 font-semibold' : 'text-slate-400'}>
                  {battle.actionLoading
                    ? 'Sending out replacement Pokémon...'
                    : 'Tap a ready Pokémon to switch in immediately'}
                </span>
                {selectedSwitchSlotObj && (
                  <button
                    type="button"
                    data-testid="confirm-switch-btn"
                    disabled={!canSubmitSwitch || pendingSwitchSlot == null || battle.actionLoading}
                    onClick={handleConfirmSwitch}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-emerald-400 text-slate-950 font-black text-[11px] uppercase cursor-pointer"
                  >
                    <ArrowLeftRight className="w-3 h-3" />
                    <span>Send Out</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        );

        return typeof document !== 'undefined'
          ? createPortal(modalContent, document.body)
          : modalContent;
      })()}
    </div>
  );
}
