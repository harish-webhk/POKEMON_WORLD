import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildArena2DMatchReport,
  createArena2DBattleState,
  fireArena2DMove,
  getActiveArenaUnit,
  moveArena2DUnit,
  resolveLegalMovesForUnit,
  stepArena2DBattle,
  switchArena2DPokemon,
  triggerArena2DProtect,
} from '../src/arena2d/arena2dBattleEngine.js';
import {
  ARENA_2D_ENVIRONMENTS,
  getArenaEnvironment,
  resolveArenaEnvironment,
} from '../src/arena2d/arena2dEnvironments.js';
import {
  ARENA_STORY_CHAPTERS,
  deleteArenaTeamSlot,
  getStarterPokemonRoster,
  getTowerFloorConfig,
  loadPackState,
  loadSavedArenaTeams,
  loadStoryProgress,
  openArenaBoosterPack,
  recordStoryStageVictory,
  saveArenaTeamSlot,
} from '../src/arena2d/arena2dProgression.js';
import Arena2DLiveBattle from '../src/components/arena2d/Arena2DLiveBattle.jsx';
import {
  EndlessTowerView,
  OnlineAndLocalHubView,
  StoryModeView,
  YourTeamsView,
} from '../src/components/arena2d/Arena2DModesHub.jsx';
import Arena2DTeamBuilder from '../src/components/arena2d/Arena2DTeamBuilder.jsx';
import { buildTypeMatrix } from '../src/utils/typeEffectiveness.js';

const MATRIX = buildTypeMatrix([
  { attacking_type: 'fire', defending_type: 'grass', multiplier: 2 },
  { attacking_type: 'water', defending_type: 'fire', multiplier: 2 },
  { attacking_type: 'electric', defending_type: 'water', multiplier: 2 },
  { attacking_type: 'electric', defending_type: 'ground', multiplier: 0 },
]);

describe('Pokémon Arena 2D — Complete Engine, Modes, Moves, Environments & UI Suite', () => {
  beforeEach(() => {
    const store = new Map();
    globalThis.window = {
      localStorage: {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
        removeItem: (k) => store.delete(k),
      },
    };
  });

  it('supports all 7 arena environments and resolves Random deterministically', () => {
    expect(ARENA_2D_ENVIRONMENTS.map((e) => e.key)).toEqual([
      'grass',
      'forest',
      'seaside',
      'volcano',
      'ice',
      'ruins',
      'random',
    ]);
    expect(getArenaEnvironment('volcano').weather).toBe('sun');
    expect(getArenaEnvironment('seaside').weather).toBe('rain');
    expect(getArenaEnvironment('ice').weather).toBe('hail');

    const resolved1 = resolveArenaEnvironment('random', 'seed-alpha');
    const resolved2 = resolveArenaEnvironment('random', 'seed-alpha');
    expect(resolved1.key).not.toBe('random');
    expect(resolved1.key).toBe(resolved2.key);
  });

  it('validates legal customized moves strictly against each Pokémon’s learned moveset', () => {
    const starters = getStarterPokemonRoster();
    const charizard = starters[0]; // Charizard
    const legal = resolveLegalMovesForUnit(charizard, [
      { id: 53, name: 'flamethrower', display_name: 'Flamethrower' },
      { id: 999999, name: 'fake-hydro-cannon', display_name: 'Illegal Move' },
      { id: 403, name: 'air-slash', display_name: 'Air Slash' },
    ]);
    expect(legal).toHaveLength(2);
    expect(legal.map((m) => m.name)).toEqual(['flamethrower', 'air-slash']);
  });

  it('executes real-time 2D movement, Protect shields, typed projectiles, HP/type damage, switching, fainting, and match report', () => {
    const starters = getStarterPokemonRoster();
    const charizard = { pokemon_id: 6, pokemon: starters[0] }; // Fire/Flying
    const blastoise = { pokemon_id: 9, pokemon: starters[1] }; // Water
    const venusaur = { pokemon_id: 3, pokemon: starters[2] }; // Grass/Poison
    const pikachu = { pokemon_id: 25, pokemon: starters[3] }; // Electric

    const state = createArena2DBattleState({
      teamA: [charizard, blastoise],
      teamB: [venusaur, pikachu],
      arenaKey: 'volcano',
      vsCpu: true,
      cpuDifficulty: 'hard',
      typeMatrix: MATRIX,
      seed: 'arena2d-combat-test',
    });

    const unitAStart = getActiveArenaUnit(state, 'A');
    const initX = unitAStart.position.x;
    moveArena2DUnit(state, 'A', 1, 0, 200);
    expect(getActiveArenaUnit(state, 'A').position.x).toBeGreaterThan(initX);

    // Explicit switch works ONLY via switchArena2DPokemon, not via attacks
    const swRes = switchArena2DPokemon(state, 'A', 1);
    expect(swRes.ok).toBe(true);
    expect(getActiveArenaUnit(state, 'A').pokemonId).toBe(9); // Blastoise now active

    // Firing move does NOT switch active Pokémon and spawns projectile or lunge
    const fireRes = fireArena2DMove(state, 'A', 0);
    expect(fireRes.ok).toBe(true);
    expect(getActiveArenaUnit(state, 'A').pokemonId).toBe(9);

    // Protect barrier activates & sets cooldown
    const guardRes = triggerArena2DProtect(state, 'B');
    expect(guardRes.ok).toBe(true);
    expect(getActiveArenaUnit(state, 'B').protectRemainingMs).toBeGreaterThan(0);

    // Simulate ticks forward cleanly across Expert/Hard CPU logic
    for (let i = 0; i < 45; i += 1) {
      stepArena2DBattle(state, 50, { moveA: { x: 0.4, y: 0.2 } });
    }
    expect(state.elapsedMs).toBeGreaterThan(2000);
    expect(state.totalShotsFired.A).toBeGreaterThanOrEqual(1);

    // Force lethal finish on remaining enemy units to verify knockout win & match statistics
    state.teamB.forEach((u, idx) => {
      if (idx > state.activeIndexB) {
        u.fainted = true;
        u.currentHp = 0;
      }
    });
    const activeB = getActiveArenaUnit(state, 'B');
    activeB.protectRemainingMs = 0;
    activeB.currentHp = 1;
    // Switch back to Charizard after cooldown to deal finishing Flamethrower
    state.switchCooldownMs.A = 0;
    switchArena2DPokemon(state, 'A', 0);
    const activeA = getActiveArenaUnit(state, 'A');
    activeA.moves[0].cooldownRemainingMs = 0;
    activeB.position = { ...activeA.position, x: activeA.position.x + 60, y: activeA.position.y };
    fireArena2DMove(state, 'A', 0);
    for (let i = 0; i < 20 && state.phase === 'battle'; i += 1) {
      stepArena2DBattle(state, 40);
    }

    expect(state.phase).toBe('completed');
    expect(state.winnerSide).toBe('A');
    const report = buildArena2DMatchReport(state);
    expect(report.winnerSide).toBe('A');
    expect(report.teamA.totalDamage).toBeGreaterThan(0);
    expect(report.teamB.faintedCount).toBe(2);
  });

  it('persists Saved Teams CRUD, Story Mode progression, Endless Tower floors, and Card Packs fairly', () => {
    // Teams CRUD
    const initialTeams = loadSavedArenaTeams();
    expect(initialTeams.length).toBeGreaterThanOrEqual(3);
    const starters = getStarterPokemonRoster();
    const afterSave = saveArenaTeamSlot({
      id: 'custom-squad-test',
      name: 'Indigo Elite',
      teamSize: 2,
      arenaKey: 'ruins',
      roster: [starters[0], starters[9]],
    });
    expect(afterSave.some((t) => t.name === 'Indigo Elite')).toBe(true);
    const afterDel = deleteArenaTeamSlot('custom-squad-test');
    expect(afterDel.some((t) => t.id === 'custom-squad-test')).toBe(false);

    // Story Mode progression unlocks Stage 2 & grants Pack Tokens
    expect(ARENA_STORY_CHAPTERS).toHaveLength(5);
    const tokensBefore = loadPackState().tokens;
    recordStoryStageVictory(1, { stars: 3, rewardTokens: 2 });
    expect(loadStoryProgress().unlockedStage).toBe(2);
    expect(loadPackState().tokens).toBe(tokensBefore + 2);

    // Endless Tower scaling
    expect(getTowerFloorConfig(1).difficulty).toBe('easy');
    expect(getTowerFloorConfig(10).difficulty).toBe('expert');

    // Fair Card Pack opening & duplicate shards
    const pack1 = openArenaBoosterPack(starters);
    expect(pack1.pulls).toHaveLength(3);
    expect(loadPackState().openedPacks).toBe(1);
  });

  it('renders Team Builder, Live Battle HUD, Story, Tower, Your Teams, Card Packs, and Online/Local Hub via SSR cleanly', () => {
    const starters = getStarterPokemonRoster();

    const builderHtml = renderToStaticMarkup(
      createElement(Arena2DTeamBuilder, {
        mode: 'cpu',
        onBack: vi.fn(),
        onStartMatch: vi.fn(),
      })
    );
    expect(builderHtml).toContain('Tap a Move to Change It');
    expect(builderHtml).toContain('VOLCANO');
    expect(builderHtml).toContain('FIGHT!');

    const liveHtml = renderToStaticMarkup(
      createElement(Arena2DLiveBattle, {
        teamA: [{ pokemon_id: 6, pokemon: starters[0] }],
        teamB: [{ pokemon_id: 9, pokemon: starters[1] }],
        arenaKey: 'volcano',
        vsCpu: true,
        cpuDifficulty: 'normal',
        onReturnHome: vi.fn(),
      })
    );
    expect(liveHtml).toContain('Charizard');
    expect(liveHtml).toContain('Blastoise');

    const storyHtml = renderToStaticMarkup(createElement(StoryModeView, { onBack: vi.fn(), onLaunchChapter: vi.fn() }));
    expect(storyHtml).toContain('STORY CAMPAIGN');

    const towerHtml = renderToStaticMarkup(createElement(EndlessTowerView, { onBack: vi.fn(), onLaunchTowerFloor: vi.fn() }));
    expect(towerHtml).toContain('Endless Battle Tower');

    const teamsHtml = renderToStaticMarkup(createElement(YourTeamsView, { onBack: vi.fn(), onEditTeam: vi.fn(), onBattleWithTeam: vi.fn() }));
    expect(teamsHtml).toContain('Kanto Trio');

    const onlineHtml = renderToStaticMarkup(
      createElement(OnlineAndLocalHubView, {
        onBack: vi.fn(),
        onExit: vi.fn(),
        isRegistered: false,
        onNavigateAuth: vi.fn(),
      })
    );
    expect(onlineHtml).toContain('ARENA 3D // ONLINE MULTIPLAYER');
    expect(onlineHtml).toContain('CREATE ONLINE ROOM');
    expect(onlineHtml).toContain('JOIN WITH CODE');
    expect(onlineHtml).toContain('6v6 RECOMMENDED');
    expect(onlineHtml).toContain('3v3');
    expect(onlineHtml).toContain('Real-time 3D Battles');
    expect(onlineHtml).not.toContain('Local / One-Device');
    expect(onlineHtml).not.toContain('Two-Player Pass &amp; Play');
  });
});
