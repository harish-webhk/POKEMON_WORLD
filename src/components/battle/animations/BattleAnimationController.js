import { useCallback, useEffect, useRef, useState } from 'react';
import { prefersReducedMotionSafe, resolveMoveAnimationMeta } from './typeEffectConfig.js';
import { getCinematicKoMode } from '../../../lib/finisherCinematic.ts';

function getStepDurationMs(evt, reducedMotion) {
  if (reducedMotion) return 0;
  switch (evt?.type) {
    case 'move_use':
      return evt.damageClass === 'status' ? 280 : 390;
    case 'attack_hit':
      return evt.isCrit ? 640 : 500;
    case 'attack_miss':
    case 'attack_immune':
    case 'status_blocked':
      return 480;
    case 'faint':
      return 650;
    case 'heal':
    case 'status_inflict':
    case 'stat_change':
    case 'status_damage':
    case 'weather_damage':
    case 'recoil':
      return 420;
    case 'switch_in':
      return 320;
    default:
      return 220;
  }
}

/**
 * Queues newly emitted battle events cleanly so multi-event turns animate step-by-step
 * (attack lunge -> typed projectile -> impact + hit knockback + damage number -> HP bar drain -> faint)
 * without mutating authoritative engine state or replaying historical rounds on mount.
 */
export function useTurnBattleAnimationQueue({
  events = [],
  mySide = 'A',
  oppSide = 'B',
  battleId = null,
  myCurrentHp = 0,
  oppCurrentHp = 0,
}) {
  const [animState, setAnimState] = useState({
    activeEvent: null,
    attackState: null,
    projectile: null,
    hitState: null,
    floatingEffect: null,
    protectState: null,
    faintSide: null,
    screenShake: false,
    isPlaying: false,
  });

  const [displayHp, setDisplayHp] = useState({
    myHp: myCurrentHp,
    oppHp: oppCurrentHp,
  });

  const lastBattleIdRef = useRef(battleId);
  const processedCountRef = useRef(events.length);
  const queueRef = useRef([]);
  const runningRef = useRef(false);
  const timerRef = useRef(null);
  const watchdogRef = useRef(null);
  const isMountedRef = useRef(true);
  const latestHpRef = useRef({ myHp: myCurrentHp, oppHp: oppCurrentHp });
  latestHpRef.current = { myHp: myCurrentHp, oppHp: oppCurrentHp };

  const clearTimersAndReset = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (watchdogRef.current) {
      clearTimeout(watchdogRef.current);
      watchdogRef.current = null;
    }
    queueRef.current = [];
    runningRef.current = false;
    if (isMountedRef.current) {
      setAnimState({
        activeEvent: null,
        attackState: null,
        projectile: null,
        hitState: null,
        floatingEffect: null,
        protectState: null,
        faintSide: null,
        screenShake: false,
        isPlaying: false,
      });
      setDisplayHp({
        myHp: latestHpRef.current.myHp,
        oppHp: latestHpRef.current.oppHp,
      });
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (timerRef.current) clearTimeout(timerRef.current);
      if (watchdogRef.current) clearTimeout(watchdogRef.current);
    };
  }, []);

  // Reset cleanly on battle switch/rematch
  useEffect(() => {
    if (lastBattleIdRef.current !== battleId) {
      lastBattleIdRef.current = battleId;
      processedCountRef.current = events.length;
      clearTimersAndReset();
    }
  }, [battleId, events.length, clearTimersAndReset]);

  const mapSide = useCallback(
    (rawSide) => (rawSide === mySide ? 'A' : rawSide === oppSide ? 'B' : rawSide === 'B' ? 'B' : 'A'),
    [mySide, oppSide]
  );

  const runNextInQueue = useCallback(() => {
    if (!isMountedRef.current) return;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (watchdogRef.current) {
      clearTimeout(watchdogRef.current);
      watchdogRef.current = null;
    }
    if (queueRef.current.length === 0) {
      runningRef.current = false;
      setAnimState({
        activeEvent: null,
        attackState: null,
        projectile: null,
        hitState: null,
        floatingEffect: null,
        protectState: null,
        faintSide: null,
        screenShake: false,
        isPlaying: false,
      });
      setDisplayHp({
        myHp: latestHpRef.current.myHp,
        oppHp: latestHpRef.current.oppHp,
      });
      return;
    }

    runningRef.current = true;
    const evt = queueRef.current.shift();
    const reduced = prefersReducedMotionSafe();
    const duration = Math.min(1200, getStepDurationMs(evt, reduced));

    if (duration <= 0) {
      runNextInQueue();
      return;
    }

    const actorUiSide = evt.actorSide ? mapSide(evt.actorSide) : 'A';
    const targetUiSide = evt.targetSide ? mapSide(evt.targetSide) : actorUiSide === 'A' ? 'B' : 'A';
    const meta = resolveMoveAnimationMeta({
      moveName: evt.moveName,
      moveType: evt.moveType,
      damageClass: evt.damageClass,
    });

    const next = {
      activeEvent: evt,
      attackState: null,
      projectile: null,
      hitState: null,
      floatingEffect: null,
      protectState: null,
      faintSide: null,
      screenShake: false,
      isPlaying: true,
    };

    if (evt.type === 'move_use') {
      next.attackState = {
        id: evt.id,
        side: actorUiSide,
        moveType: meta.type,
        moveName: evt.moveName,
        isChargeMove: meta.isChargeMove,
      };
      if (meta.delivery === 'protect') {
        next.protectState = {
          side: actorUiSide,
          active: true,
          rippling: false,
          showBadge: true,
          label: 'PROTECT!',
        };
      } else if (meta.delivery === 'heal') {
        next.floatingEffect = {
          id: evt.id,
          side: actorUiSide,
          statusLabel: evt.moveName,
        };
      } else if (evt.damageClass !== 'status') {
        next.projectile = {
          id: evt.id,
          moveName: evt.moveName,
          moveType: meta.type,
          damageClass: evt.damageClass,
          actorSide: actorUiSide,
          targetSide: targetUiSide,
          delivery: meta.delivery,
          motif: meta.motif,
        };
      }
    } else if (evt.type === 'attack_hit') {
      next.hitState = {
        id: evt.id,
        side: targetUiSide,
        moveType: meta.type,
        isCrit: Boolean(evt.isCrit),
      };
      next.floatingEffect = {
        id: evt.id,
        side: targetUiSide,
        damage: evt.damage || 0,
        effectiveness: evt.effectiveness,
        isCrit: Boolean(evt.isCrit),
      };
      next.screenShake = Boolean(evt.isCrit || (evt.effectiveness != null && evt.effectiveness >= 2));

      if (Number(evt.damage) > 0) {
        setDisplayHp((prev) => ({
          myHp:
            targetUiSide === 'A'
              ? Math.max(latestHpRef.current.myHp, prev.myHp - Number(evt.damage || 0))
              : prev.myHp,
          oppHp:
            targetUiSide === 'B'
              ? Math.max(latestHpRef.current.oppHp, prev.oppHp - Number(evt.damage || 0))
              : prev.oppHp,
        }));
      }
    } else if (evt.type === 'attack_miss') {
      next.floatingEffect = {
        id: evt.id,
        side: targetUiSide,
        isMissed: true,
      };
    } else if (evt.type === 'attack_immune' || evt.type === 'status_blocked') {
      const msgLower = String(evt.message || '').toLowerCase();
      const isProtectBlock = msgLower.includes('protect');
      if (isProtectBlock) {
        next.protectState = {
          side: targetUiSide,
          active: true,
          rippling: true,
          showBadge: true,
          label: 'PROTECTED!',
        };
      } else {
        next.floatingEffect = {
          id: evt.id,
          side: targetUiSide,
          isImmune: true,
        };
      }
    } else if (evt.type === 'heal') {
      next.floatingEffect = {
        id: evt.id,
        side: targetUiSide,
        healAmount: evt.amount || evt.damage || 0,
      };
      setDisplayHp({
        myHp: latestHpRef.current.myHp,
        oppHp: latestHpRef.current.oppHp,
      });
    } else if (evt.type === 'status_inflict') {
      next.floatingEffect = {
        id: evt.id,
        side: targetUiSide,
        statusLabel: evt.status || 'STATUS!',
      };
    } else if (evt.type === 'stat_change') {
      next.floatingEffect = {
        id: evt.id,
        side: targetUiSide,
        statLabel: 'STAT SHIFT!',
      };
    } else if (evt.type === 'status_damage' || evt.type === 'weather_damage' || evt.type === 'recoil') {
      const dmgSide = evt.targetSide ? targetUiSide : actorUiSide;
      next.hitState = {
        id: evt.id,
        side: dmgSide,
        moveType: evt.status === 'burn' ? 'fire' : evt.status === 'poison' ? 'poison' : 'normal',
        isCrit: false,
      };
      next.floatingEffect = {
        id: evt.id,
        side: dmgSide,
        damage: evt.damage || 0,
        statusLabel: evt.status || null,
      };
    } else if (evt.type === 'faint') {
      const faintUiSide = evt.targetSide ? targetUiSide : actorUiSide;
      next.faintSide = faintUiSide;
      setDisplayHp((prev) => ({
        myHp: faintUiSide === 'A' ? 0 : prev.myHp,
        oppHp: faintUiSide === 'B' ? 0 : prev.oppHp,
      }));
    }

    setAnimState(next);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      runNextInQueue();
    }, duration);
    // Hard per-step watchdog (<= 1600ms) guarantees banner/stat-boost steps can never hang
    watchdogRef.current = setTimeout(() => {
      watchdogRef.current = null;
      if (isMountedRef.current && runningRef.current) {
        runNextInQueue();
      }
    }, Math.max(1200, Math.min(1600, duration + 900)));
  }, [mapSide]);

  // Detect newly appended events only
  useEffect(() => {
    if (events.length < processedCountRef.current) {
      processedCountRef.current = events.length;
    }
    if (events.length > processedCountRef.current) {
      const incoming = events.slice(processedCountRef.current).slice(-12);
      processedCountRef.current = events.length;

      if (prefersReducedMotionSafe()) {
        clearTimersAndReset();
        return;
      }

      queueRef.current.push(...incoming);
      if (!runningRef.current) {
        runNextInQueue();
      }
    } else if (!runningRef.current) {
      setDisplayHp({
        myHp: myCurrentHp,
        oppHp: oppCurrentHp,
      });
    }
  }, [events, myCurrentHp, oppCurrentHp, runNextInQueue, clearTimersAndReset]);

  const hasPendingEvents =
    !prefersReducedMotionSafe() && events.length > processedCountRef.current;

  return {
    ...animState,
    hasPendingEvents,
    displayMyHp: animState.isPlaying || hasPendingEvents ? displayHp.myHp : myCurrentHp,
    displayOppHp: animState.isPlaying || hasPendingEvents ? displayHp.oppHp : oppCurrentHp,
    skipAnimations: clearTimersAndReset,
  };
}

/**
 * Synchronously holds the battle stage on live victory/defeat so the final turn's
 * attack exchange + V2 Ultra Cinema K.O. finisher play cleanly BEFORE switching to
 * BattleResultsPage — with ZERO 1-frame unmount or flash of Results.
 * Never delays if the page is loaded cold on an already-completed match.
 */
export function useBattleFinaleHold(bm, holdMs = null) {
  const isCompleted = Boolean(bm && (bm.phase === 'completed' || bm.status === 'completed'));
  const battleId = bm?.id || null;
  const wasLiveRef = useRef(Boolean(bm && !isCompleted));
  const lastIdRef = useRef(battleId);
  const completedHoldDoneForIdRef = useRef(null);
  const [holdingFinale, setHoldingFinale] = useState(false);

  if (lastIdRef.current !== battleId) {
    lastIdRef.current = battleId;
    wasLiveRef.current = Boolean(bm && !isCompleted);
    completedHoldDoneForIdRef.current = null;
  }
  if (bm && !isCompleted) {
    wasLiveRef.current = true;
  }

  // Synchronous gate: MUST be true on the very first render where isCompleted flips from false -> true!
  const shouldHoldSync = Boolean(
    isCompleted &&
      wasLiveRef.current &&
      completedHoldDoneForIdRef.current !== battleId
  );

  useEffect(() => {
    if (!shouldHoldSync) {
      setHoldingFinale(false);
      return undefined;
    }

    const mode = getCinematicKoMode();
    const reduced = prefersReducedMotionSafe();
    // Generous safety ceiling (final turn attacks + full 5.85s finisher); normal exit fires via skipFinale/onFinaleContinue
    const resolvedHoldMs =
      typeof holdMs === 'number' && holdMs > 0
        ? holdMs
        : reduced || mode === 'off'
          ? 3200
          : mode === 'compact'
            ? 7500
            : 12500;

    setHoldingFinale(true);
    const timer = setTimeout(() => {
      completedHoldDoneForIdRef.current = battleId;
      setHoldingFinale(false);
    }, resolvedHoldMs);

    return () => clearTimeout(timer);
  }, [shouldHoldSync, battleId, holdMs]);

  const skipFinale = useCallback(() => {
    completedHoldDoneForIdRef.current = battleId;
    setHoldingFinale(false);
  }, [battleId]);

  return { holdingFinale: holdingFinale || shouldHoldSync, skipFinale };
}
