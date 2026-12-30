import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { ESPORTS_SIDEBAR_ITEMS } from '../src/components/EsportsSidebar.jsx';
import GauntletCheckpointView from '../src/components/gauntlet/GauntletCheckpointView.jsx';
import GymBadgeCase from '../src/components/gauntlet/GymBadgeCase.jsx';
import { GAUNTLET_STAGES, GYM_BADGE_CATALOG } from '../src/gauntlet/gauntletConfig.js';
import {
  applyCheckpointReward,
  computeGauntletScore,
  createGauntletRunState,
  pickSeededDraftCandidateIds,
  pickSeededScoutOfferIds,
  syncTeamAfterBattleVictory,
} from '../src/gauntlet/gauntletEngine.js';
import { buildInitialEngineState } from '../src/hooks/useLocalInteractiveBattle.js';
import { buildPathForRoute, parseHashRoute } from '../src/utils/routing.js';

vi.mock('../src/hooks/useAuth.jsx', () => ({
  useAuth: () => ({
    user: null,
    isRegistered: false,
    activeTrainer: { displayName: 'Challenger', avatarKey: 'pikachu' },
  }),
}));

vi.mock('../src/hooks/useProgression.jsx', () => ({
  useProgression: () => ({
    bundle: { collection: [] },
    submitMatchResult: vi.fn(),
  }),
}));

vi.mock('../src/hooks/useNavigationHistory.jsx', () => ({
  NavigationHistoryContext: null,
  useNavigationHistory: () => null,
}));

describe('Gym Leader & Elite Four Gauntlet Mode', () => {
  it('defines 13 League stages (8 Gyms, 4 Elite Four, 1 Champion) and 8 distinct Gym Badges', () => {
    expect(GAUNTLET_STAGES).toHaveLength(13);
    expect(GAUNTLET_STAGES.filter((s) => s.tier === 'gym')).toHaveLength(8);
    expect(GAUNTLET_STAGES.filter((s) => s.tier === 'elite_four')).toHaveLength(4);
    expect(GAUNTLET_STAGES.filter((s) => s.tier === 'champion')).toHaveLength(1);
    expect(GYM_BADGE_CATALOG).toHaveLength(8);
  });

  it('produces identical deterministic draft & scout pools for a shared 1v1 race seed', () => {
    const a = pickSeededDraftCandidateIds('race-seed-42', 12);
    const b = pickSeededDraftCandidateIds('race-seed-42', 12);
    expect(a).toEqual(b);
    expect(a).toHaveLength(12);

    const scoutA = pickSeededScoutOfferIds('race-seed-42', 3, a.slice(0, 6));
    const scoutB = pickSeededScoutOfferIds('race-seed-42', 3, a.slice(0, 6));
    expect(scoutA).toEqual(scoutB);
    expect(scoutA).toHaveLength(3);
  });

  it('persists HP/fainted state across battles and applies all 3 checkpoint rewards cleanly', () => {
    const makeMon = (id, name) => ({
      slot_number: id,
      pokemon_id: id,
      pokemon: {
        id,
        display_name: name,
        primary_type: 'fire',
        pokemon_stats: { hp: 80, attack: 90, defense: 80, special_attack: 90, special_defense: 80, speed: 90 },
      },
    });
    const teamEntries = [
      makeMon(1, 'Mon1'),
      makeMon(2, 'Mon2'),
      makeMon(3, 'Mon3'),
      makeMon(4, 'Mon4'),
      makeMon(5, 'Mon5'),
      makeMon(6, 'Mon6'),
    ];

    const run = createGauntletRunState({ seed: 'test-seed', teamEntries });
    const synced = syncTeamAfterBattleVictory(run.team, [
      { slot_number: 1, max_hp: 270, current_hp: 0, fainted: true },
      { slot_number: 2, max_hp: 270, current_hp: 110, fainted: false },
    ]);
    expect(synced[0].fainted).toBe(true);
    expect(synced[0].currentHp).toBe(0);
    expect(synced[1].currentHp).toBe(110);

    // Persistent HP carries into useLocalInteractiveBattle initial state and skips fainted slot #1
    const battleInit = buildInitialEngineState({
      matchKey: 'gauntlet-test',
      teamAEntries: synced.map((m) => ({
        slot_number: m.slot_number,
        pokemon_id: m.pokemon_id,
        pokemon: m.pokemon,
        initialHp: m.currentHp,
        initialFainted: m.fainted,
      })),
      teamBEntries: [makeMon(10, 'BossMon')],
      playerA: { id: 'p1', name: 'Red' },
      playerB: { id: 'boss', name: 'Brock', isCpu: true },
      vsCpu: true,
    });
    expect(battleInit.teamA[0].fainted).toBe(true);
    expect(battleInit.teamA[1].currentHp).toBe(110);
    expect(battleInit.activeSlotA).toBe(2);

    // Full Team Restore heals surviving Pokémon but leaves fainted fainted
    const checkpointRun = { ...run, team: synced, phase: 'checkpoint' };
    const healed = applyCheckpointReward(checkpointRun, 'full_heal');
    expect(healed.phase).toBe('map');
    expect(healed.team[0].fainted).toBe(true);
    expect(healed.team[1].currentHp).toBe(270);

    // Revive Station revives fainted Pokémon at 75% HP
    const revived = applyCheckpointReward(checkpointRun, 'revive_station');
    expect(revived.team[0].fainted).toBe(false);
    expect(revived.team[0].currentHp).toBe(Math.round(270 * 0.75));

    // Scout & Swap replaces chosen slot at full HP
    const swapped = applyCheckpointReward(checkpointRun, 'scout_swap', {
      swapOutSlot: 1,
      swapInPokemon: { id: 149, display_name: 'Dragonite', pokemon_stats: { hp: 91 } },
    });
    expect(swapped.team[0].pokemon_id).toBe(149);
    expect(swapped.team[0].fainted).toBe(false);
    expect(swapped.team[0].currentHp).toBe(swapped.team[0].maxHp);
    expect(computeGauntletScore({ stagesCleared: 4, team: swapped.team, elapsedSeconds: 120 })).toBeGreaterThan(1000);
  });

  it('wires /gauntlet route, sidebar item, GymBadgeCase, GymGauntletPage, and Migration 035', async () => {
    expect(parseHashRoute('/gauntlet')).toEqual({ route: 'gauntlet', pokemonId: null, roomId: null });
    expect(buildPathForRoute('gauntlet')).toBe('/gauntlet');
    expect(ESPORTS_SIDEBAR_ITEMS.some((i) => i.id === 'gauntlet')).toBe(true);

    const badgeHtml = renderToStaticMarkup(
      createElement(GymBadgeCase, {
        earnedBadges: [{ badge_key: 'boulder_badge' }, { badge_key: 'champion_crown' }],
      })
    );
    expect(badgeHtml).toContain('1 / 8 Badges');
    expect(badgeHtml).toContain('League Champion');
    expect(badgeHtml).toContain('Earned ✓');
    expect(badgeHtml).toContain('bg-[#0d1422]/60');

    const { default: GymGauntletPage } = await import('../src/pages/GymGauntletPage.jsx');
    const pageHtml = renderToStaticMarkup(createElement(GymGauntletPage, { onNavigate: () => {} }));
    expect(pageHtml).toContain('GYM LEADER &amp; ELITE FOUR');
    expect(pageHtml).toContain('13-STAGE ROGUELITE');
    expect(pageHtml).toContain('Solo League Gauntlet');
    expect(pageHtml).toContain('START SOLO GAUNTLET RUN');
    expect(pageHtml).toContain('Online 1v1 Seed Race');
    expect(pageHtml).toContain('HOST RACE ROOM');
    expect(pageHtml).toContain('ENTER ROOM CODE (GYM-XXXXXX)');
    expect(pageHtml).toContain('bg-transparent');

    const sql = readFileSync(resolve('supabase/migrations/035_gym_gauntlet_mode.sql'), 'utf8');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.trainer_gym_badges');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.gauntlet_runs');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.gauntlet_race_rooms');
    expect(sql).toContain('record_gauntlet_stage_clear');
    expect(sql).toContain('get_gauntlet_leaderboard');

    // Stage Cleared Celebration & 3-Reward Checkpoint SSR across stages 1..13
    const checkpointRun1 = {
      id: 'run-cp-1',
      stagesCleared: 1,
      currentStageIndex: 2,
      team: [
        { slot_number: 1, pokemon_id: 3, maxHp: 240, currentHp: 0, fainted: true, pokemon: { display_name: 'Venusaur' } },
        { slot_number: 2, pokemon_id: 6, maxHp: 260, currentHp: 180, fainted: false, pokemon: { display_name: 'Charizard' } },
        { slot_number: 3, pokemon_id: 9, maxHp: 270, currentHp: 170, fainted: false, pokemon: { display_name: 'Blastoise' } },
        { slot_number: 4, pokemon_id: 94, maxHp: 220, currentHp: 160, fainted: false, pokemon: { display_name: 'Gengar' } },
        { slot_number: 5, pokemon_id: 149, maxHp: 290, currentHp: 250, fainted: false, pokemon: { display_name: 'Dragonite' } },
        { slot_number: 6, pokemon_id: 448, maxHp: 240, currentHp: 240, fainted: false, pokemon: { display_name: 'Lucario' } },
      ],
    };
    const cp1Html = renderToStaticMarkup(
      createElement(GauntletCheckpointView, {
        run: checkpointRun1,
        scoutOffers: [
          {
            pokemon_id: 244,
            pokemon: {
              id: 244,
              display_name: 'Entei',
              primary_type: 'fire',
              pokemon_stats: { hp: 115, attack: 115, defense: 85, special_attack: 90, special_defense: 75, speed: 100 },
            },
          },
          {
            pokemon_id: 245,
            pokemon: {
              id: 245,
              display_name: 'Suicune',
              primary_type: 'water',
              pokemon_stats: { hp: 100, attack: 75, defense: 115, special_attack: 90, special_defense: 115, speed: 85 },
            },
          },
        ],
        selectedScoutId: 244,
        selectedSwapSlot: 1,
        onApplyReward: () => {},
      })
    );
    expect(cp1Html).toContain('STAGE 1 CLEARED!');
    expect(cp1Html).toContain('STAGE 1 / 13 COMPLETE');
    expect(cp1Html).toContain('Gym Leader Misty');
    expect(cp1Html).toContain('4 / 6 Damaged');
    expect(cp1Html).toContain('+280 Total HP Recovered');
    expect(cp1Html).toContain('Fainted: 1 (Venusaur)');
    expect(cp1Html).toContain('Full Team Restore');
    expect(cp1Html).toContain('Revive Station');
    expect(cp1Html).toContain('Scout &amp; Swap');
    expect(cp1Html).toContain('Entei');
    expect(cp1Html).toContain('Suicune');

    // Stage 9 Elite Four milestone progression check
    const cp9Html = renderToStaticMarkup(
      createElement(GauntletCheckpointView, {
        run: { ...checkpointRun1, stagesCleared: 9, currentStageIndex: 10 },
        scoutOffers: [],
        onApplyReward: () => {},
      })
    );
    expect(cp9Html).toContain('STAGE 9 CLEARED!');
    expect(cp9Html).toContain('ELITE FOUR MASTER #1 DEFEATED!');
    expect(cp9Html).toContain('Elite Four Bruno');
  });
});
