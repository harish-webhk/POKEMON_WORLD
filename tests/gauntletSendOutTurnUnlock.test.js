import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { TrainerPokeballRigManager } from '../src/components/arena/trainerPokeballRig.ts';

describe('/gauntlet Send-Out & Stat-Boost Turn-Lock Regression Fix', () => {
  it('invokes prior playSendOut onComplete when preempted by playRecall (prevents Round #6 Onix permanent lock)', () => {
    const rig = new TrainerPokeballRigManager({ isOpponentCpu: true, useToon: true, isMobile: false });
    const sendOutCompleted = vi.fn();
    const recallCompleted = vi.fn();

    // 1. CPU sends out Onix on Side B
    rig.playSendOut('B', {
      mode: 'full',
      moveType: 'rock',
      reducedMotion: false,
      onComplete: sendOutCompleted,
    });
    expect(rig.isAnimating('B')).toBe(true);

    // 2. Delayed KO recall arrives on Side B while Onix's send-out is still active
    rig.playRecall('B', {
      mode: 'full',
      recallKind: 'ko',
      moveType: 'rock',
      reducedMotion: false,
      onComplete: recallCompleted,
    });

    // Prior send-out's onComplete MUST have been flushed immediately so ballStatus.sideB never strands on 'arriving'
    expect(sendOutCompleted).toHaveBeenCalledTimes(1);

    // 3. Stepping update() to completion finishes the recall cleanly and invokes recallCompleted
    for (let i = 0; i < 60; i += 1) {
      rig.update(0.04, i * 0.04, false);
    }
    expect(recallCompleted).toHaveBeenCalledTimes(1);
    expect(rig.isAnimating('B')).toBe(false);
    rig.dispose();
  });

  it('naturally completes playSendOut via update() without requiring SKIP', () => {
    const rig = new TrainerPokeballRigManager({ isOpponentCpu: true, useToon: true, isMobile: false });
    const onOpen = vi.fn();
    const onLand = vi.fn();
    const onComplete = vi.fn();

    rig.playSendOut('B', {
      mode: 'full',
      moveType: 'rock',
      reducedMotion: false,
      onOpen,
      onLand,
      onComplete,
    });

    for (let i = 0; i < 60; i += 1) {
      rig.update(0.04, i * 0.04, false);
    }

    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onLand).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(rig.isAnimating('B')).toBe(false);
    rig.dispose();
  });

  it('includes hard failsafe watchdogs & sync guards in PokemonBattleArena, MoveStage3DViewport, and BattleAnimationController', () => {
    const arenaSource = readFileSync(resolve(process.cwd(), 'src/pages/PokemonBattleArena.jsx'), 'utf8');
    const viewportSource = readFileSync(
      resolve(process.cwd(), 'src/components/battle/MoveStage3DViewport.jsx'),
      'utf8'
    );
    const animSource = readFileSync(
      resolve(process.cwd(), 'src/components/battle/animations/BattleAnimationController.js'),
      'utf8'
    );

    // PokemonBattleArena hard failsafe watchdogs + instant SKIP reset + stale KO finisher guard
    expect(arenaSource).toContain('watchdog-unlock');
    expect(arenaSource).toContain('1650');
    expect(arenaSource).toContain('animWatchdogTid');
    expect(arenaSource).toContain('if (loserSlot && !loserSlot.fainted && (loserSlot.current_hp ?? 0) > 0)');

    // MoveStage3DViewport per-transition idempotent failsafe + cleanup idle reset + ko_recall send_out guard
    expect(viewportSource).toContain('finishOnce');
    expect(viewportSource).toContain("activeTransition?.mode !== 'send_out'");
    expect(viewportSource).toContain("onBallTransitionStateChange?.({ sideA: 'idle', sideB: 'idle' })");

    // BattleAnimationController per-step watchdog
    expect(animSource).toContain('watchdogRef');
  });
});
