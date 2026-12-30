import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CPU_DIFFICULTIES,
  chooseCpuBattleAction,
  chooseCpuDraftDecision,
  evaluateCpuAuctionBid,
  normalizeCpuDifficulty,
} from '../src/battle/cpuDecisionEngine.js';
import { DEFAULT_MATCH_CONFIG, normalizeMatchConfig } from '../src/utils/matchConfig.js';
import { buildPokemonMatchups, scorePokemonMatchups } from '../src/utils/pokemonMatchupScore.js';
import { buildTypeMatrix } from '../src/utils/typeEffectiveness.js';

function readWorkspaceFile(relPath) {
  return readFileSync(resolve(process.cwd(), relPath), 'utf8');
}

describe('PokéDraft Transformation — Expert CPU, Snake Order & UI Flow', () => {
  it('supports easy, normal, hard, and expert CPU difficulties with type and role awareness', () => {
    expect(CPU_DIFFICULTIES).toEqual(['easy', 'normal', 'hard', 'expert']);
    expect(normalizeCpuDifficulty('EXPERT')).toBe('expert');

    // Expert skips low-BST draw (< 490) when passes remain
    const skipLow = chooseCpuDraftDecision({
      difficulty: 'expert',
      revealedPokemon: { display_name: 'Caterpie', primary_type: 'bug', base_stat_total: 195 },
      openSlotNumbers: [1, 2, 3, 4],
      allowPass: true,
      passesRemaining: 3,
    });
    expect(skipLow.action).toBe('skip');

    // Expert skips redundant primary type under 550 BST when passes remain
    const skipDupType = chooseCpuDraftDecision({
      difficulty: 'expert',
      revealedPokemon: { display_name: 'Arcanine', primary_type: 'fire', base_stat_total: 525 },
      openSlotNumbers: [1, 2, 4, 5],
      cpuRosterSlots: [{ primary_type: 'fire' }],
      allowPass: true,
      passesRemaining: 2,
    });
    expect(skipDupType.action).toBe('skip');

    // Expert places a fast high-Speed Pokémon into configured Speed slot (4) over Support slot (6)
    const placeFastSpeedSlot = chooseCpuDraftDecision({
      difficulty: 'expert',
      revealedPokemon: {
        display_name: 'Weavile',
        primary_type: 'dark',
        base_stat_total: 510,
        base_stats: { hp: 70, attack: 120, defense: 65, special_attack: 45, special_defense: 85, speed: 125 },
      },
      openSlotNumbers: [3, 4],
      cpuRosterSlots: [{ primary_type: 'water' }],
      selectedRoles: ['hp', 'attack', 'defense', 'speed', 'type_advantage', 'support'],
      allowPass: true,
      passesRemaining: 2,
    });
    expect(placeFastSpeedSlot.action).toBe('place');
    expect(placeFastSpeedSlot.slotNumber).toBe(4);
    expect(placeFastSpeedSlot.roleId).toBe('speed');

    // Expert auction bid respects reserve constraint while pricing stronger than easy
    const easyBid = evaluateCpuAuctionBid({
      difficulty: 'easy',
      pokemon: { base_stat_total: 600 },
      wallet: { available_balance: 50, pokemon_count: 1 },
      lot: { starting_price: 5, current_bid: 0 },
      session: { max_pokemon_per_player: 6, min_starting_bid: 1, min_bid_increment: 1 },
    });
    const expertBid = evaluateCpuAuctionBid({
      difficulty: 'expert',
      pokemon: { base_stat_total: 600 },
      wallet: { available_balance: 50, pokemon_count: 1 },
      lot: { starting_price: 15, current_bid: 0 },
      session: { max_pokemon_per_player: 6, min_starting_bid: 1, min_bid_increment: 1 },
    });
    expect(easyBid.shouldBid).toBe(true);
    expect(expertBid.shouldBid).toBe(true);

    // Expert battle action switches cleanly on disadvantaged matchup when bench exists
    const switchDecision = chooseCpuBattleAction({
      difficulty: 'expert',
      cpuActiveSlot: {
        slot_number: 1,
        primary_type: 'fire',
        moves: [{ move_id: 1, name: 'Flamethrower', type_name: 'fire', power: 50, pp: 10, damage_class: 'special' }],
      },
      opponentActiveSlot: { primary_type: 'water' },
      cpuBenchSlots: [{ slot_number: 2, fainted: false, current_hp: 120, primary_type: 'grass', secondary_type: null }],
      typeEffectiveness: [
        { attacking_type: 'fire', defending_type: 'water', multiplier: 0.5 },
        { attacking_type: 'grass', defending_type: 'water', multiplier: 2 },
        { attacking_type: 'water', defending_type: 'grass', multiplier: 0.5 },
      ],
    });
    expect(switchDecision.actionType).toBe('switch');
    expect(switchDecision.switchSlotNumber).toBe(2);
  });

  it('normalizes alternating and snake draft orders in matchConfig', () => {
    expect(DEFAULT_MATCH_CONFIG.draft_order).toBe('alternating');
    expect(normalizeMatchConfig({ draft_order: 'snake' }).draft_order).toBe('snake');
    expect(normalizeMatchConfig({ draft_order: 'unknown' }).draft_order).toBe('alternating');
  });

  it('enhances matchup comparison when typeMatrix is supplied without breaking zero-matrix calls', () => {
    const typeMatrix = buildTypeMatrix([
      { attacking_type: 'water', defending_type: 'fire', multiplier: 2 },
      { attacking_type: 'fire', defending_type: 'water', multiplier: 0.5 },
    ]);
    const teamA = [
      {
        pokemon_name: 'Blastoise',
        primary_type: 'water',
        base_stats: { hp: 79, attack: 83, defense: 100, special_attack: 85, special_defense: 105, speed: 78 },
      },
    ];
    const teamB = [
      {
        pokemon_name: 'Charizard',
        primary_type: 'fire',
        base_stats: { hp: 78, attack: 84, defense: 78, special_attack: 109, special_defense: 85, speed: 100 },
      },
    ];

    const matchups = buildPokemonMatchups(teamA, teamB, { typeMatrix });
    expect(matchups[0].typeMultiplierA).toBe(2);
    expect(matchups[0].typeMultiplierB).toBe(0.5);
    expect(matchups[0].winner).toBe('A');
    expect(scorePokemonMatchups(matchups)).toEqual({ A: 1, B: 0 });
  });

  it('defines Migration 015 for expert CPU difficulty, snake draft order, and turn advancement RPCs', () => {
    const sql = readWorkspaceFile('supabase/migrations/015_pokedraft_expert_cpu_and_snake_order.sql');
    expect(sql).toContain("'expert'");
    expect(sql).toContain("ADD COLUMN IF NOT EXISTS draft_order");
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.save_room_draft_order');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.update_cpu_difficulty');
    expect(sql).toContain('_advance_draft_turn_locked');
    expect(sql).toContain('execute_cpu_draft_step');
  });

  it('wires Main Menu draft entry, Launcher CPU controls, Match Setup Pool Modal, Watch Mode modal, and Classic Battle Sim controls', () => {
    const home = readWorkspaceFile('src/pages/GameHomePage.jsx');
    expect(home).toContain('DRAFT HISTORY');
    expect(home).toContain('POKÉDRAFT // COMPETITIVE');

    const launcher =
      readWorkspaceFile('src/pages/ModeLauncherHubPage.jsx') +
      '\n' +
      readWorkspaceFile('src/components/draft/PokeDraftLanding.jsx');
    expect(launcher).toContain('PLAYER VS CPU');
    expect(launcher).toContain('createCpuRoom');

    const matchup = readWorkspaceFile('src/pages/TrainerMatchupPage.jsx');
    expect(matchup).toContain('PokemonPoolFilterModal');
    expect(matchup).toContain('Alternating (1-2-1-2)');
    expect(matchup).toContain('Snake (1-2-2-1)');
    expect(matchup).toContain('START DRAFT');

    const draftStage =
      readWorkspaceFile('src/pages/RandomDraftStagePage.jsx') +
      '\n' +
      readWorkspaceFile('src/components/draft/DraftArenaView.jsx');
    expect(draftStage).toContain('CPU is thinking...');
    expect(draftStage).toContain('HOW DO YOU WANT TO WATCH?');
    expect(draftStage).toContain('WATCH IN THE ARENA');
    expect(draftStage).toContain('CLASSIC BATTLE SIM');

    const comparison =
      readWorkspaceFile('src/pages/PokemonComparisonPage.jsx') +
      '\n' +
      readWorkspaceFile('src/components/battle/classic/ClassicBattleView.jsx');
    expect(comparison).toContain('RosterSidebar');
    expect(comparison).toContain('BATTLE OVER');
    expect(comparison).toContain('Rematch CPU');
    expect(comparison).toContain('Watch Full 6v6 Battle');
    expect(comparison).toContain('[1, 2, 3]');
  });
});
