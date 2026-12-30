import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { getArena3DQualityConfig, loadArena3DSettings } from '../../arena2d/arena3dSettings.js';
import { prefersReducedMotionSafe } from './animations/typeEffectConfig.js';
import { Arena3DCameraController } from '../../three/arena3d/Arena3DCameraController.js';
import { Arena3DCombatEffects } from '../../three/arena3d/Arena3DCombatEffects.js';
import { buildArena3DEnvironment } from '../../three/arena3d/Arena3DEnvironment.js';
import { Arena3DFighterRig } from '../../three/arena3d/Arena3DPokemonManager.js';
import { disposeThreeHierarchy } from '../../three/materialHelpers.js';
import { resolveMove3DAnimationProfile } from '../../three/moveAnimations/MoveAnimationRegistry.js';
import { TrainerPokeballRigManager } from '../arena/trainerPokeballRig.ts';
import { playPokemonCry, playSfx } from '../../lib/audioEngine.ts';
import { getCinematicKoMode } from '../../lib/finisherCinematic.ts';

function to3DStageUnit(slot, pos2d, runtime = {}) {
  if (!slot) return null;
  return {
    pokemonId: Number(slot.pokemon_id || slot.species_id || 25),
    speciesId: Number(slot.pokemon_id || slot.species_id || 25),
    displayName: slot.pokemon_name || slot.display_name || slot.name || 'Pokémon',
    types: [slot.primary_type, slot.secondary_type].filter(Boolean),
    artworkUrl: slot.artwork_url || slot.sprite_url || slot.sprite || null,
    spriteUrl: slot.sprite_url || slot.artwork_url || slot.sprite || null,
    status: slot.status || null,
    fainted: Boolean(slot.fainted || runtime.fainted),
    position: pos2d,
    lungeTimerMs: runtime.lungeTimerMs || 0,
    hitReactionMs: runtime.hitReactionMs || 0,
    hitReactionCrit: Boolean(runtime.hitReactionCrit),
    flashTimerMs: runtime.flashTimerMs || 0,
    protectRemainingMs: runtime.protectRemainingMs || 0,
    protectRippleMs: runtime.protectRippleMs || 0,
    attackAnimDelivery: runtime.attackAnimDelivery || 'projectile',
  };
}

function resolveEnvKeyFromWeather(weather = null) {
  if (weather === 'rain') return 'seaside';
  if (weather === 'sun') return 'volcano';
  if (weather === 'hail') return 'ice';
  if (weather === 'sandstorm') return 'ruins';
  return 'grass';
}

/**
 * Shared 3D Combat Stage embedded in PokéDraft & PokéAuction Arena Battle (`/battle/:id`),
 * CPU, Local One-Device, Gauntlet, and Online 6v6 turn-based battles.
 *
 * Includes:
 *  - Procedural 3D Trainers & Colosseum Podiums flanking both sides (zero external .GLB 404s)
 *  - Hinged 3D Poké Ball Send-Out arcs + volumetric release beams + Pokémon materialization
 *  - Swirling Crimson-Gold Poké Ball Recall Vortex + persistent type-tinted scorch craters
 *  - V2 "Ultra Cinema" Slow-Mo K.O. Finisher camera dolly, timeScale warp, and winner poses
 */
export default function MoveStage3DViewport({
  myActive = null,
  oppActive = null,
  anim = {},
  weather = null,
  mySide = 'A',
  oppSide = 'B',
  isOpponentCpu = false,
  finisher = null,
  ballCommand = null,
  enabled = true,
  fillContainer = false,
  showStageBadge = true,
  onWebglReadyChange = null,
  onBallTransitionStateChange = null,
}) {
  const mountRef = useRef(null);
  const [webglReady, setWebglReady] = useState(false);

  const stageStateRef = useRef({
    unitA: {
      lungeTimerMs: 0,
      hitReactionMs: 0,
      hitReactionCrit: false,
      flashTimerMs: 0,
      protectRemainingMs: 0,
      protectRippleMs: 0,
      fainted: false,
    },
    unitB: {
      lungeTimerMs: 0,
      hitReactionMs: 0,
      hitReactionCrit: false,
      flashTimerMs: 0,
      protectRemainingMs: 0,
      protectRippleMs: 0,
      fainted: false,
    },
    projectiles: [],
    effects: [],
    cameraShakeMs: 0,
    cameraShakeIntensity: 0,
    seq: 1,
    lastEventKey: null,
    lastBallCommandKey: null,
    lastFinisherRecallKey: null,
    lastFinisherPoseKey: null,
    overrideSlotA: null,
    overrideSlotB: null,
  });

  const trainerRigRef = useRef(null);
  const pendingTimersRef = useRef([]);

  const clearPendingBallTimers = () => {
    for (const id of pendingTimersRef.current) {
      window.clearTimeout(id);
    }
    pendingTimersRef.current = [];
  };

  const latestPropsRef = useRef({
    myActive,
    oppActive,
    anim,
    weather,
    enabled,
    finisher,
    onBallTransitionStateChange,
  });
  latestPropsRef.current = {
    myActive,
    oppActive,
    anim,
    weather,
    enabled,
    finisher,
    onBallTransitionStateChange,
  };

  // Trigger 3D Trainer Poké Ball Send-Out / Recall / Switch Chain / Skip deterministically
  useEffect(() => {
    if (!ballCommand || !ballCommand.key) return;
    const st = stageStateRef.current;
    if (st.lastBallCommandKey === ballCommand.key) return;
    st.lastBallCommandKey = ballCommand.key;

    const rig = trainerRigRef.current;
    const reduced = prefersReducedMotionSafe();
    const cinematicMode = ballCommand.mode || getCinematicKoMode();

    if (ballCommand.kind === 'skip') {
      clearPendingBallTimers();
      st.overrideSlotA = null;
      st.overrideSlotB = null;
      rig?.skipAll();
      latestPropsRef.current.onBallTransitionStateChange?.({ sideA: 'idle', sideB: 'idle' });
      return;
    }

    const emitSideState = (side, status) => {
      latestPropsRef.current.onBallTransitionStateChange?.(
        side === 'A' ? { sideA: status } : { sideB: status }
      );
    };

    const runSendOut = (side, slot, delayMs = 0) => {
      const start = () => {
        emitSideState(side, 'arriving');
        if (side === 'A') st.overrideSlotA = slot || null;
        else st.overrideSlotB = slot || null;
        playSfx('sfx-pokeball-throw', { forceGesture: true });

        let settled = false;
        let failsafeTid = null;
        const finishOnce = () => {
          if (settled) return;
          settled = true;
          if (failsafeTid != null) {
            window.clearTimeout(failsafeTid);
            failsafeTid = null;
          }
          if (side === 'A') st.overrideSlotA = null;
          else st.overrideSlotB = null;
          emitSideState(side, 'idle');
        };

        const activeRig = trainerRigRef.current;
        if (!activeRig) {
          // Non-WebGL graceful fallback timing
          failsafeTid = window.setTimeout(finishOnce, 360);
          pendingTimersRef.current.push(failsafeTid);
          return;
        }

        // Hard failsafe ceiling (1550ms) so send-out NEVER stalls if rAF pauses or is preempted
        failsafeTid = window.setTimeout(() => {
          if (!settled) {
            trainerRigRef.current?.skipSide?.(side);
            finishOnce();
          }
        }, reduced ? 480 : 1550);
        pendingTimersRef.current.push(failsafeTid);

        activeRig.playSendOut(side, {
          mode: cinematicMode,
          moveType: slot?.primary_type || 'normal',
          reducedMotion: reduced,
          onOpen: () => {
            playSfx('sfx-pokeball-open', { forceGesture: true });
          },
          onLand: () => {
            const pokeId = Number(slot?.pokemon_id || slot?.species_id || 0);
            if (pokeId > 0) {
              playPokemonCry(pokeId, 0.9, slot?.base_species_id || null, 1.0);
            }
          },
          onComplete: finishOnce,
        });
      };

      if (delayMs > 0) {
        const tid = window.setTimeout(start, delayMs);
        pendingTimersRef.current.push(tid);
      } else {
        start();
      }
    };

    const runRecall = (side, outgoingSlot, recallKind = 'switch', onDone = null, durationSec = undefined) => {
      emitSideState(side, recallKind === 'ko' ? 'fainted_recalling' : 'recalling');
      if (outgoingSlot) {
        if (side === 'A') st.overrideSlotA = outgoingSlot;
        else st.overrideSlotB = outgoingSlot;
      }
      playSfx('sfx-pokeball-recall', { forceGesture: true });

      let settled = false;
      let failsafeTid = null;
      const finishOnce = () => {
        if (settled) return;
        settled = true;
        if (failsafeTid != null) {
          window.clearTimeout(failsafeTid);
          failsafeTid = null;
        }
        if (side === 'A') st.overrideSlotA = null;
        else st.overrideSlotB = null;
        emitSideState(side, 'idle');
        onDone?.();
      };

      const activeRig = trainerRigRef.current;
      if (!activeRig) {
        failsafeTid = window.setTimeout(finishOnce, 320);
        pendingTimersRef.current.push(failsafeTid);
        return;
      }

      const maxRecallMs = reduced
        ? 450
        : Math.min(1750, Math.round((typeof durationSec === 'number' ? durationSec : 1.05) * 1000 + 450));
      failsafeTid = window.setTimeout(() => {
        if (!settled) {
          trainerRigRef.current?.skipSide?.(side);
          finishOnce();
        }
      }, maxRecallMs);
      pendingTimersRef.current.push(failsafeTid);

      activeRig.playRecall(side, {
        mode: cinematicMode,
        recallKind,
        moveType: ballCommand.moveType || outgoingSlot?.primary_type || 'fire',
        reducedMotion: reduced,
        durationSec,
        onComplete: finishOnce,
      });
    };

    if (ballCommand.kind === 'intro_both') {
      runSendOut('A', ballCommand.slotA || latestPropsRef.current.myActive, 0);
      runSendOut('B', ballCommand.slotB || latestPropsRef.current.oppActive, 240);
    } else if (ballCommand.kind === 'send_out') {
      runSendOut(ballCommand.side || 'A', ballCommand.incomingSlot || null, 0);
    } else if (ballCommand.kind === 'recall') {
      runRecall(
        ballCommand.side || 'B',
        ballCommand.outgoingSlot || null,
        ballCommand.recallKind || 'ko',
        null,
        ballCommand.durationSec
      );
    } else if (ballCommand.kind === 'switch_chain') {
      const side = ballCommand.side || 'A';
      runRecall(side, ballCommand.outgoingSlot || null, 'switch', () => {
        // Strict sequential choreography: Outgoing Recall -> 100ms beat -> Incoming Send-Out
        const tid = window.setTimeout(() => {
          runSendOut(side, ballCommand.incomingSlot || null, 0);
        }, 100);
        pendingTimersRef.current.push(tid);
      });
    }
  }, [ballCommand]);

  // Sync K.O. Finisher phase with 3D Trainer Poké Ball Recall & Victory/Defeat poses
  useEffect(() => {
    const st = stageStateRef.current;
    const rig = trainerRigRef.current;
    if (!finisher || finisher.phase === 'none') {
      return;
    }

    if (finisher.phase === 'ko_recall') {
      const recallKey = `${finisher.koKey}:ko_recall`;
      if (st.lastFinisherRecallKey !== recallKey) {
        st.lastFinisherRecallKey = recallKey;
        const loserSide = finisher.loser?.side === 'B' ? 'B' : 'A';
        // Never interrupt an already-active replacement send-out on that side
        const activeTransition = rig?.getFighterBallTransition?.(loserSide);
        if (activeTransition?.mode !== 'send_out') {
          rig?.playRecall(loserSide, {
            mode: finisher.mode || 'full',
            recallKind: 'ko',
            moveType: finisher.finishingMoveType || 'fire',
            reducedMotion: Boolean(finisher.reducedMotion),
            durationSec: finisher.isMatchEnd ? 1.45 : 1.15,
            onComplete: () => {
              latestPropsRef.current.onBallTransitionStateChange?.(
                loserSide === 'A' ? { sideA: 'idle' } : { sideB: 'idle' }
              );
            },
          });
        }
      }
    } else if (finisher.phase === 'winner_spotlight' && finisher.isMatchEnd) {
      const poseKey = `${finisher.koKey}:pose`;
      if (st.lastFinisherPoseKey !== poseKey) {
        st.lastFinisherPoseKey = poseKey;
        const winnerSide = finisher.winner?.side === 'B' ? 'B' : 'A';
        rig?.setMatchEndPose(winnerSide);
      }
    }
  }, [finisher?.koKey, finisher?.phase, finisher?.isMatchEnd]);

  // React deterministically to incoming turn-battle animation events without duplicating damage/events
  useEffect(() => {
    const evt = anim?.activeEvent;
    const st = stageStateRef.current;
    const key = evt?.id ? `${evt.id}:${evt.type}` : null;
    if (!key || st.lastEventKey === key) return;
    st.lastEventKey = key;

    const actorUi =
      evt.actorSide === mySide
        ? 'A'
        : evt.actorSide === oppSide
          ? 'B'
          : evt.actorSide === 'B'
            ? 'B'
            : 'A';
    const targetUi =
      evt.targetSide === mySide
        ? 'A'
        : evt.targetSide === oppSide
          ? 'B'
          : actorUi === 'A'
            ? 'B'
            : 'A';
    const profile = resolveMove3DAnimationProfile({
      name: evt.moveName,
      type_name: evt.moveType,
      damage_class: evt.damageClass,
    });

    const posA = { x: 310, y: 290 };
    const posB = { x: 690, y: 290 };
    const actorPos = actorUi === 'A' ? posA : posB;
    const targetPos = targetUi === 'A' ? posA : posB;
    const actorRt = actorUi === 'A' ? st.unitA : st.unitB;
    const targetRt = targetUi === 'A' ? st.unitA : st.unitB;

    if (evt.type === 'move_use') {
      actorRt.lungeTimerMs = Math.max(280, Math.min(520, profile.durationMs || 380));
      actorRt.attackAnimDelivery = profile.delivery;
      if (profile.pattern === 'hex_protect_dome' || evt.moveName?.toLowerCase() === 'protect') {
        actorRt.protectRemainingMs = 750;
      } else if (profile.damageClass === 'status') {
        st.effects.push({
          id: `turn-fx-${st.seq++}`,
          x: actorPos.x,
          y: actorPos.y,
          moveType: profile.type,
          kind: profile.pattern,
          radius: 75,
          moveProfile: profile,
          ttlMs: profile.durationMs || 600,
          maxTtlMs: profile.durationMs || 600,
        });
      } else if (
        profile.delivery === 'ground_quake' ||
        profile.delivery === 'sky_strike' ||
        profile.delivery === 'ground_erupt' ||
        profile.delivery === 'aoe_vortex' ||
        profile.delivery === 'burrow_strike'
      ) {
        st.effects.push({
          id: `turn-fx-${st.seq++}`,
          x: targetPos.x,
          y: targetPos.y,
          moveType: profile.type,
          kind: profile.pattern,
          radius: 115,
          moveProfile: profile,
          ttlMs: profile.durationMs || 720,
          maxTtlMs: profile.durationMs || 720,
        });
        if (profile.delivery === 'ground_quake') {
          st.cameraShakeMs = 520;
          st.cameraShakeIntensity = 7;
        }
      } else {
        const dx = targetPos.x - actorPos.x;
        const dy = targetPos.y - actorPos.y;
        const dist = Math.max(1, Math.hypot(dx, dy));
        const speed = 780;
        st.projectiles.push({
          id: `turn-proj-${st.seq++}`,
          ownerSide: actorUi,
          move: { name: profile.slug, type_name: profile.type, damage_class: profile.damageClass },
          moveProfile: profile,
          x: actorPos.x + (dx / dist) * 32,
          y: actorPos.y,
          vx: (dx / dist) * speed,
          vy: (dy / dist) * speed,
          radius: 22,
          ttlMs: 420,
          targetX: targetPos.x,
        });
      }
    } else if (evt.type === 'attack_hit') {
      targetRt.flashTimerMs = 260;
      targetRt.hitReactionMs = evt.isCrit ? 400 : 280;
      targetRt.hitReactionCrit = Boolean(evt.isCrit);
      st.effects.push({
        id: `turn-hit-${st.seq++}`,
        x: targetPos.x,
        y: targetPos.y,
        moveType: profile.type,
        kind: 'impact',
        radius: evt.isCrit ? 82 : 58,
        moveProfile: profile,
        ttlMs: 460,
        maxTtlMs: 460,
      });
      if (evt.isCrit || (evt.effectiveness != null && evt.effectiveness >= 2)) {
        st.cameraShakeMs = evt.isCrit ? 320 : 180;
        st.cameraShakeIntensity = evt.isCrit ? 6 : 4;
      }
    } else if (
      evt.type === 'attack_immune' &&
      String(evt.message || '').toLowerCase().includes('protect')
    ) {
      targetRt.protectRemainingMs = 560;
      targetRt.protectRippleMs = 420;
    } else if (evt.type === 'faint') {
      targetRt.fainted = true;
    }
  }, [anim?.activeEvent, mySide, oppSide]);

  useEffect(() => {
    const container = mountRef.current;
    if (!enabled || !container || typeof window === 'undefined') return undefined;

    const qualitySetting = loadArena3DSettings().quality;
    const qualityCfg = getArena3DQualityConfig(qualitySetting);
    const isMobile = window.innerWidth < 640;
    const width = Math.max(320, container.clientWidth || 720);
    const height = fillContainer ? Math.max(320, container.clientHeight || 620) : 270;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: qualityCfg.antialias,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch {
      onWebglReadyChange?.(false);
      return undefined;
    }

    const dprCap = isMobile ? Math.min(1.5, qualityCfg.maxPixelRatio) : qualityCfg.maxPixelRatio;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = qualityCfg.toneMappingExposure;
    renderer.shadowMap.enabled = Boolean(qualityCfg.shadows);
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const cameraCtrl = new Arena3DCameraController(width / height);
    const combatVfx = new Arena3DCombatEffects(scene, qualityCfg);
    const rigA = new Arena3DFighterRig('A');
    const rigB = new Arena3DFighterRig('B');
    const trainerRig = new TrainerPokeballRigManager({
      isOpponentCpu,
      useToon: qualitySetting === 'low',
      isMobile,
    });
    trainerRigRef.current = trainerRig;
    scene.add(rigA.root, rigB.root, trainerRig.root);

    let envKey = resolveEnvKeyFromWeather(latestPropsRef.current.weather);
    let envInstance = buildArena3DEnvironment(scene, envKey, qualityCfg);

    let disposed = false;
    let pmrem = null;
    let envRT = null;
    import('three/examples/jsm/environments/RoomEnvironment.js')
      .then((mod) => {
        if (disposed) return;
        pmrem = new THREE.PMREMGenerator(renderer);
        envRT = pmrem.fromScene(new mod.RoomEnvironment(), 0.04);
        scene.environment = envRT.texture;
        scene.environmentIntensity = 0.44;
      })
      .catch(() => {});

    setWebglReady(true);
    onWebglReadyChange?.(true);

    let rafId = 0;
    let lastTime = performance.now();
    const startTime = lastTime;
    const reduced = prefersReducedMotionSafe();

    const animate = (now) => {
      if (disposed) return;
      rafId = window.requestAnimationFrame(animate);
      const rawDt = Math.min(0.05, Math.max(0.004, (now - lastTime) / 1000));
      const elapsedSec = (now - startTime) / 1000;
      lastTime = now;

      try {
      const cur = latestPropsRef.current;
      const st = stageStateRef.current;
      const activeFinisher = cur.finisher && cur.finisher.phase !== 'none' ? cur.finisher : null;
      const worldDt = rawDt * (activeFinisher ? activeFinisher.timeScale : 1);
      const worldDtMs = worldDt * 1000;

      const nextEnvKey = resolveEnvKeyFromWeather(cur.weather);
      if (nextEnvKey !== envKey) {
        envInstance?.dispose?.();
        disposeThreeHierarchy(envInstance?.root);
        envKey = nextEnvKey;
        envInstance = buildArena3DEnvironment(scene, envKey, qualityCfg);
      }

      // Decay runtime timers & step projectiles scaled by worldDt (freezes/warps cleanly during slow-mo!)
      st.cameraShakeMs = Math.max(0, st.cameraShakeMs - rawDt * 1000);
      for (const rt of [st.unitA, st.unitB]) {
        rt.lungeTimerMs = Math.max(0, rt.lungeTimerMs - worldDtMs);
        rt.hitReactionMs = Math.max(0, rt.hitReactionMs - worldDtMs);
        rt.flashTimerMs = Math.max(0, rt.flashTimerMs - worldDtMs);
        rt.protectRemainingMs = Math.max(0, rt.protectRemainingMs - worldDtMs);
        rt.protectRippleMs = Math.max(0, rt.protectRippleMs - worldDtMs);
        rt.fainted = false;
      }

      st.projectiles = st.projectiles
        .map((p) => ({
          ...p,
          x: p.x + p.vx * worldDt,
          y: p.y + p.vy * worldDt,
          ttlMs: p.ttlMs - worldDtMs,
        }))
        .filter((p) => p.ttlMs > 0);
      st.effects = st.effects
        .map((f) => ({ ...f, ttlMs: f.ttlMs - worldDtMs }))
        .filter((f) => f.ttlMs > 0);

      // Update procedural 3D Trainers, Poké Balls, beams & recall vortexes at unscaled 60 FPS rawDt
      trainerRig.update(rawDt, elapsedSec, reduced);

      const slotA = st.overrideSlotA || cur.myActive;
      const slotB = st.overrideSlotB || cur.oppActive;
      const unitA = to3DStageUnit(slotA, { x: 310, y: 290 }, st.unitA);
      const unitB = to3DStageUnit(slotB, { x: 690, y: 290 }, st.unitB);

      if (unitA) rigA.syncSpecies(unitA);
      if (unitB) rigB.syncSpecies(unitB);

      const cameraFinisherPayload = activeFinisher
        ? {
            ...activeFinisher,
            impactShake: activeFinisher.shakeAmount || 0,
            impactPos: {
              x: Math.round((activeFinisher.impactNormX ?? 0.5) * 1000),
              y: Math.round((activeFinisher.impactNormY ?? 0.5) * 580),
            },
          }
        : null;

      cameraCtrl.update({
        fighterA: unitA,
        fighterB: unitB,
        cameraMode: 'broadcast',
        cameraCue: combatVfx.getCameraCue(),
        shakeMs: st.cameraShakeMs,
        shakeIntensity: st.cameraShakeIntensity,
        phase: 'battle',
        finisher: cameraFinisherPayload,
        ballFocus: activeFinisher ? null : trainerRig.getCameraFocusHint(),
        dtSec: rawDt,
        elapsedSec,
      });

      rigA.update({
        unit: unitA,
        opponentUnit: unitB,
        worldPos: { x: -4.18, y: 0, z: 0 },
        dtSec: worldDt,
        elapsedSec,
        isMoving: st.unitA.lungeTimerMs > 0,
        reducedMotion: reduced,
        cameraQuaternion: cameraCtrl.camera.quaternion,
        finisher: cameraFinisherPayload,
        ballTransition: trainerRig.getFighterBallTransition('A'),
      });
      rigB.update({
        unit: unitB,
        opponentUnit: unitA,
        worldPos: { x: 4.18, y: 0, z: 0 },
        dtSec: worldDt,
        elapsedSec,
        isMoving: st.unitB.lungeTimerMs > 0,
        reducedMotion: reduced,
        cameraQuaternion: cameraCtrl.camera.quaternion,
        finisher: cameraFinisherPayload,
        ballTransition: trainerRig.getFighterBallTransition('B'),
      });

      envInstance?.update?.(elapsedSec, rawDt, !reduced, {
        fighterA: unitA,
        fighterB: unitB,
        finisher: cameraFinisherPayload,
      });
      combatVfx.sync({
        projectiles: st.projectiles,
        effects: st.effects,
        fighterA: unitA,
        fighterB: unitB,
        midHeightA: rigA.getMidHeight(),
        midHeightB: rigB.getMidHeight(),
        elapsedSec,
        dtSec: worldDt,
      });

      renderer.render(scene, cameraCtrl.camera);
      } catch {
        // Isolate transient WebGL errors so Poké Ball completion callbacks never stall
      }
    };
    rafId = window.requestAnimationFrame(animate);

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver((entries) => {
            const rect = entries?.[0]?.contentRect;
            if (!rect?.width) return;
            const nextHeight = fillContainer
              ? Math.max(320, Math.round(rect.height || container.clientHeight || 620))
              : height;
            cameraCtrl.resize(rect.width, nextHeight);
            renderer.setSize(rect.width, nextHeight);
          })
        : null;
    resizeObserver?.observe(container);

    return () => {
      disposed = true;
      clearPendingBallTimers();
      window.cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      trainerRigRef.current = null;
      trainerRig.dispose();
      envInstance?.dispose?.();
      combatVfx.dispose();
      disposeThreeHierarchy(scene);
      envRT?.dispose?.();
      pmrem?.dispose?.();
      renderer.dispose();
      latestPropsRef.current.onBallTransitionStateChange?.({ sideA: 'idle', sideB: 'idle' });
      onWebglReadyChange?.(false);
    };
  }, [enabled, fillContainer, isOpponentCpu]);

  if (!enabled) return null;

  return (
    <div
      data-testid="turn-battle-3d-stage"
      className={
        fillContainer
          ? `absolute inset-0 w-full h-full overflow-hidden bg-[#050a14] ${
              webglReady ? 'block' : 'hidden'
            }`
          : `relative z-10 w-full h-[270px] rounded-2xl overflow-hidden border border-cyan-400/35 bg-[#050a14] mb-4 ${
              webglReady ? 'block' : 'hidden'
            }`
      }
    >
      <div ref={mountRef} className="w-full h-full" aria-label="Shared 3D Battle Move Stage" />
      {showStageBadge && (
        <div className="absolute top-2.5 left-3 px-2 py-0.5 rounded-md bg-slate-950/75 border border-cyan-400/35 text-[9px] font-black uppercase tracking-wider text-cyan-200 pointer-events-none">
          3D Combat Stage
        </div>
      )}
    </div>
  );
}
