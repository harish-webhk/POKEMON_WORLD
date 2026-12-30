import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  MOVE_KEY_LABELS,
  createArena2DBattleState,
  getActiveArenaUnit,
  moveArena2DUnit,
  stepArena2DBattle,
} from '../src/arena2d/arena2dBattleEngine.js';
import { ARENA_2D_WORLD } from '../src/arena2d/arena2dConfig.js';
import {
  buildKeyboardGuideViewModel,
  computeMovementVectorFromKeys,
  executeArena2DKeyAction,
  isEditableTarget,
  normalizeArenaKey,
  normalizeDirectionVector,
  resolveBattleKeyAction,
} from '../src/arena2d/arena2dControls.js';
import { getStarterPokemonRoster } from '../src/arena2d/arena2dProgression.js';
import Arena2DKeyboardGuide from '../src/components/arena2d/Arena2DKeyboardGuide.jsx';
import Arena2DLiveBattle from '../src/components/arena2d/Arena2DLiveBattle.jsx';
import { buildTypeMatrix } from '../src/utils/typeEffectiveness.js';

const MATRIX = buildTypeMatrix([
  { attacking_type: 'fire', defending_type: 'grass', multiplier: 2 },
  { attacking_type: 'water', defending_type: 'fire', multiplier: 2 },
  { attacking_type: 'electric', defending_type: 'water', multiplier: 2 },
]);

function makeTestState({ vsCpu = true, customMovesA = null } = {}) {
  const starters = getStarterPokemonRoster();
  const teamA = [
    { pokemon_id: starters[0].id, pokemon: starters[0], customMoves: customMovesA },
    { pokemon_id: starters[1].id, pokemon: starters[1] },
    { pokemon_id: starters[2].id, pokemon: starters[2] },
  ];
  const teamB = [
    { pokemon_id: starters[3].id, pokemon: starters[3] },
    { pokemon_id: starters[4].id, pokemon: starters[4] },
  ];
  return createArena2DBattleState({
    teamA,
    teamB,
    arenaKey: 'grass',
    vsCpu,
    cpuDifficulty: 'normal',
    typeMatrix: MATRIX,
    seed: 'kbd-controls-test',
  });
}

describe('Pokémon Arena 2D — Keyboard Combat Controls & Sync Suite', () => {
  it('1. Supports all 4 WASD movement directions and stops immediately when released', () => {
    const state = makeTestState({ vsCpu: true });
    const unit = getActiveArenaUnit(state, 'A');
    const startX = unit.position.x;
    const startY = unit.position.y;

    const pressed = new Set(['w']);
    let vec = computeMovementVectorFromKeys(pressed);
    expect(vec).toEqual({ x: 0, y: -1 });
    stepArena2DBattle(state, 50, { moveA: vec });
    expect(unit.position.y).toBeLessThan(startY);

    pressed.clear();
    pressed.add('s');
    vec = computeMovementVectorFromKeys(pressed);
    expect(vec).toEqual({ x: 0, y: 1 });
    const midY = unit.position.y;
    stepArena2DBattle(state, 50, { moveA: vec });
    expect(unit.position.y).toBeGreaterThan(midY);

    pressed.clear();
    pressed.add('a');
    vec = computeMovementVectorFromKeys(pressed);
    expect(vec).toEqual({ x: -1, y: 0 });
    stepArena2DBattle(state, 50, { moveA: vec });
    expect(unit.position.x).toBeLessThan(startX);

    pressed.clear();
    pressed.add('d');
    vec = computeMovementVectorFromKeys(pressed);
    expect(vec).toEqual({ x: 1, y: 0 });
    const midX = unit.position.x;
    stepArena2DBattle(state, 50, { moveA: vec });
    expect(unit.position.x).toBeGreaterThan(midX);

    // Key release stops movement immediately
    pressed.clear();
    vec = computeMovementVectorFromKeys(pressed);
    expect(vec).toEqual({ x: 0, y: 0 });
    const stopPos = { ...unit.position };
    stepArena2DBattle(state, 50, { moveA: vec });
    expect(unit.position.x).toBe(stopPos.x);
    expect(unit.position.y).toBe(stopPos.y);
  });

  it('2. Normalizes diagonal movement speed identically to cardinal movement and clamps to arena bounds', () => {
    const diag = normalizeDirectionVector(1, 1);
    expect(Math.hypot(diag.x, diag.y)).toBeCloseTo(1, 6);

    const stateCardinal = makeTestState({ vsCpu: true });
    const stateDiagonal = makeTestState({ vsCpu: true });
    const uCard = getActiveArenaUnit(stateCardinal, 'A');
    const uDiag = getActiveArenaUnit(stateDiagonal, 'A');
    uCard.position = { x: 500, y: 290, facing: 'right' };
    uDiag.position = { x: 500, y: 290, facing: 'right' };

    moveArena2DUnit(stateCardinal, 'A', 1, 0, 50);
    moveArena2DUnit(stateDiagonal, 'A', 1, 1, 50);

    const distCard = Math.hypot(uCard.position.x - 500, uCard.position.y - 290);
    const distDiag = Math.hypot(uDiag.position.x - 500, uDiag.position.y - 290);
    expect(distDiag).toBeCloseTo(distCard, 5);

    // Boundary clamping
    for (let i = 0; i < 120; i += 1) {
      moveArena2DUnit(stateCardinal, 'A', -1, -1, 50);
    }
    expect(uCard.position.x).toBeGreaterThanOrEqual(ARENA_2D_WORLD.paddingX);
    expect(uCard.position.y).toBeGreaterThanOrEqual(ARENA_2D_WORLD.paddingY);
  });

  it('3. Connects I/J/K/L to attacks 1-4 and disables missing move slots when < 4 moves', () => {
    expect(MOVE_KEY_LABELS).toEqual(['I', 'J', 'K', 'L']);
    const starters = getStarterPokemonRoster();
    const charizard = starters[0];
    const twoMoves = charizard.pokemon_moves.slice(0, 2).map((r) => r.moves);

    const state = makeTestState({ vsCpu: true, customMovesA: twoMoves });
    const unitA = getActiveArenaUnit(state, 'A');
    expect(unitA.moves.length).toBeLessThanOrEqual(2);

    const r1 = executeArena2DKeyAction(state, 'A', resolveBattleKeyAction('i'));
    expect(r1.ok).toBe(true);
    expect(r1.moveIndex).toBe(0);

    const r2 = executeArena2DKeyAction(state, 'A', resolveBattleKeyAction('j'));
    expect(r2.ok).toBe(true);
    expect(r2.moveIndex).toBe(1);

    // Attack 3 (K) & Attack 4 (L) do not exist for a 2-move Pokémon and must remain disabled
    const r3 = executeArena2DKeyAction(state, 'A', resolveBattleKeyAction('k'));
    const r4 = executeArena2DKeyAction(state, 'A', resolveBattleKeyAction('l'));
    expect(r3.ok).toBe(false);
    expect(r4.ok).toBe(false);

    const guide = buildKeyboardGuideViewModel(state, 'A');
    expect(guide.moves[2].hasMove).toBe(false);
    expect(guide.moves[2].disabled).toBe(true);
    expect(guide.moves[3].hasMove).toBe(false);
    expect(guide.moves[3].disabled).toBe(true);

    // Standard 4-move Pokémon enables all I/J/K/L slots & supports simultaneous movement + attack
    const fullState = makeTestState({ vsCpu: true });
    const startX = getActiveArenaUnit(fullState, 'A').position.x;
    const held = new Set(['d', 'w']);
    const moveVec = computeMovementVectorFromKeys(held);
    stepArena2DBattle(fullState, 50, { moveA: moveVec });
    expect(getActiveArenaUnit(fullState, 'A').position.x).toBeGreaterThan(startX);
    expect(executeArena2DKeyAction(fullState, 'A', resolveBattleKeyAction('i')).ok).toBe(true);
    expect(executeArena2DKeyAction(fullState, 'A', resolveBattleKeyAction('j')).ok).toBe(true);
    expect(executeArena2DKeyAction(fullState, 'A', resolveBattleKeyAction('k')).ok).toBe(true);
    expect(executeArena2DKeyAction(fullState, 'A', resolveBattleKeyAction('l')).ok).toBe(true);
  });

  it('4 & 5. Supports H (Protect / Shield), Q (Switch Pokémon), live guide refresh, cooldowns & PP restrictions', () => {
    const state = makeTestState({ vsCpu: true });
    const activeBefore = getActiveArenaUnit(state, 'A');

    // Protect (H)
    const protectRes = executeArena2DKeyAction(state, 'A', resolveBattleKeyAction('h'));
    expect(protectRes.ok).toBe(true);
    expect(activeBefore.protectRemainingMs).toBeGreaterThan(0);
    // Repeated H while Protect is on cooldown fails
    expect(executeArena2DKeyAction(state, 'A', resolveBattleKeyAction('h')).ok).toBe(false);

    // Move cooldown & 0 PP restriction (I = Attack 1)
    const move0 = activeBefore.moves[0];
    const startPp = move0.pp;
    expect(executeArena2DKeyAction(state, 'A', resolveBattleKeyAction('i')).ok).toBe(true);
    expect(move0.pp).toBe(startPp - 1);
    expect(move0.cooldownRemainingMs).toBeGreaterThan(0);
    // Blocked while on cooldown
    expect(executeArena2DKeyAction(state, 'A', resolveBattleKeyAction('i')).ok).toBe(false);
    // Blocked at 0 PP even after cooldown finishes
    move0.cooldownRemainingMs = 0;
    move0.pp = 0;
    expect(executeArena2DKeyAction(state, 'A', resolveBattleKeyAction('i')).ok).toBe(false);

    // Switch Pokémon (Q) swaps to next teammate & updates Keyboard Guide live
    const guideBefore = buildKeyboardGuideViewModel(state, 'A');
    expect(guideBefore.activePokemonName).toBe(activeBefore.displayName);

    const switchRes = executeArena2DKeyAction(state, 'A', resolveBattleKeyAction('q'));
    expect(switchRes.ok).toBe(true);
    const activeAfter = getActiveArenaUnit(state, 'A');
    expect(activeAfter.pokemonId).not.toBe(activeBefore.pokemonId);

    const guideAfter = buildKeyboardGuideViewModel(state, 'A');
    expect(guideAfter.activePokemonName).toBe(activeAfter.displayName);
    expect(guideAfter.moves[0].name).toBe(activeAfter.moves[0].display_name);
    expect(guideAfter.switchAction.disabled).toBe(true); // Switch cooldown active
  });

  it('6, 7 & 8. Renders guide & hotbar for VS CPU and Multiplayer with strict per-player side isolation', () => {
    const stateMulti = makeTestState({ vsCpu: false });
    const startPosA = { ...getActiveArenaUnit(stateMulti, 'A').position };
    const startPosB = { ...getActiveArenaUnit(stateMulti, 'B').position };

    // Player B executing actions ONLY affects side B
    const attackB = executeArena2DKeyAction(stateMulti, 'B', resolveBattleKeyAction('i'));
    expect(attackB.ok).toBe(true);
    expect(stateMulti.totalShotsFired.B).toBe(1);
    expect(stateMulti.totalShotsFired.A).toBe(0);
    moveArena2DUnit(stateMulti, 'B', 0, -1, 50);
    expect(getActiveArenaUnit(stateMulti, 'B').position.y).toBeLessThan(startPosB.y);
    expect(getActiveArenaUnit(stateMulti, 'A').position).toEqual(startPosA);

    // Server action validation migration & service verification
    const migrationSql = readFileSync(
      resolve('supabase/migrations/026_arena2d_realtime_actions.sql'),
      'utf8'
    );
    expect(migrationSql).toContain('CREATE TABLE IF NOT EXISTS public.arena_2d_actions');
    expect(migrationSql).toContain('CREATE OR REPLACE FUNCTION public.submit_arena2d_action');
    expect(migrationSql).toContain("v_side := 'A'");
    expect(migrationSql).toContain("v_side := 'B'");

    const starters = getStarterPokemonRoster();
    const liveHtml = renderToStaticMarkup(
      createElement(Arena2DLiveBattle, {
        teamA: [{ pokemon_id: starters[0].id, pokemon: starters[0] }],
        teamB: [{ pokemon_id: starters[1].id, pokemon: starters[1] }],
        arenaKey: 'grass',
        vsCpu: false,
        mode: 'online',
        localSide: 'B',
        onReturnHome: vi.fn(),
      })
    );
    expect(liveHtml).toContain('Keyboard Controls');
    expect(liveHtml).toContain('Hide Controls');
    expect(liveHtml).toContain('MOVEMENT');
    expect(liveHtml).toContain('BATTLE');
    expect(liveHtml).toContain('W A S D Move &amp; Diagonal');
    expect(liveHtml).toContain('[H]');
    expect(liveHtml).toContain('[Q]');
    expect(liveHtml).toContain('[I]');
    expect(liveHtml).toContain('[J]');
    expect(liveHtml).toContain('[K]');
    expect(liveHtml).toContain('[L]');
    expect(liveHtml).toContain('SPACE');
    // LocalSide B renders Blastoise's moves in Keyboard Guide
    expect(liveHtml).toContain('Blastoise');

    const guideHtml = renderToStaticMarkup(
      createElement(Arena2DKeyboardGuide, {
        guide: buildKeyboardGuideViewModel(stateMulti, 'A'),
        onTriggerAction: vi.fn(),
      })
    );
    expect(guideHtml).toContain('Switch Pokémon');
    expect(guideHtml).toContain('Protect');
  });

  it('9 & 10. Handles Space Pause/Resume, blocks inputs while typing, and resets clean state after restart', () => {
    const state = makeTestState({ vsCpu: true });
    const spaceAction = resolveBattleKeyAction(' ', 'Space');
    expect(spaceAction?.type).toBe('pause');

    // Space pauses
    const pauseRes = executeArena2DKeyAction(state, 'A', spaceAction);
    expect(pauseRes.ok).toBe(true);
    expect(state.paused).toBe(true);

    // Combat actions and movement do nothing while paused
    expect(executeArena2DKeyAction(state, 'A', resolveBattleKeyAction('i')).ok).toBe(false);
    expect(executeArena2DKeyAction(state, 'A', resolveBattleKeyAction('h')).ok).toBe(false);
    expect(executeArena2DKeyAction(state, 'A', resolveBattleKeyAction('q')).ok).toBe(false);
    const frozenPos = { ...getActiveArenaUnit(state, 'A').position };
    stepArena2DBattle(state, 50, { moveA: { x: 1, y: 0 } });
    expect(getActiveArenaUnit(state, 'A').position).toEqual(frozenPos);

    // Space resumes
    const resumeRes = executeArena2DKeyAction(state, 'A', spaceAction);
    expect(resumeRes.ok).toBe(true);
    expect(state.paused).toBe(false);
    expect(executeArena2DKeyAction(state, 'A', resolveBattleKeyAction('i')).ok).toBe(true);

    // Input field detection prevents accidental attacks/movement while typing
    expect(isEditableTarget({ tagName: 'INPUT' })).toBe(true);
    expect(isEditableTarget({ tagName: 'TEXTAREA' })).toBe(true);
    expect(isEditableTarget({ tagName: 'SELECT' })).toBe(true);
    expect(isEditableTarget({ tagName: 'DIV', isContentEditable: true })).toBe(true);
    expect(isEditableTarget({ tagName: 'DIV' }, { tagName: 'INPUT' })).toBe(true);
    expect(isEditableTarget({ tagName: 'BUTTON' }, { tagName: 'BODY' })).toBe(false);

    // Verify WASD movement keys never conflict with battle action map & match restart works
    expect(normalizeArenaKey('W')).toBe('w');
    expect(resolveBattleKeyAction('w')).toBeNull();
    expect(resolveBattleKeyAction('a')).toBeNull();
    expect(resolveBattleKeyAction('s')).toBeNull();
    expect(resolveBattleKeyAction('d')).toBeNull();
    expect(resolveBattleKeyAction('ArrowUp')).toBeNull();

    const restarted = makeTestState({ vsCpu: true });
    expect(executeArena2DKeyAction(restarted, 'A', resolveBattleKeyAction('i')).ok).toBe(true);
    expect(executeArena2DKeyAction(restarted, 'A', resolveBattleKeyAction('h')).ok).toBe(true);
  });
});
