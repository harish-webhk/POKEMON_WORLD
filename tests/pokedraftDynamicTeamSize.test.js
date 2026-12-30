import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { chooseCpuDraftDecision } from '../src/battle/cpuDecisionEngine.js';
import { buildPokemonMatchups } from '../src/utils/pokemonMatchupScore.js';
import {
  BATTLE_MECHANIC_ROLES,
  getDefaultRolesForTeamSize,
  validateRoleConfiguration,
} from '../src/utils/pokemonRoleRecommendations.js';
import {
  DEFAULT_MATCH_CONFIG,
  MAX_POKEDRAFT_TEAM_SIZE,
  MIN_POKEDRAFT_TEAM_SIZE,
  normalizeMatchConfig,
  validateMatchConfig,
} from '../src/utils/matchConfig.js';
import {
  commitLocalSurprisePick,
  createLocalDraftSession,
  getCurrentLocalTurn,
} from '../src/utils/localDraftEngine.js';

function makeMockMon(id, name = `Poke-${id}`) {
  return {
    id,
    name: name.toLowerCase(),
    display_name: name,
    primary_type: ['fire', 'water', 'grass', 'electric', 'psychic', 'dragon'][id % 6],
    base_stat_total: 480 + (id % 90),
    pokemon_stats: {
      hp: 70 + (id % 40),
      attack: 75 + (id % 35),
      defense: 65 + (id % 30),
      special_attack: 72 + (id % 40),
      special_defense: 68 + (id % 30),
      speed: 60 + (id % 60),
    },
    pokemon_abilities: [{ abilities: { name: 'pressure', display_name: 'Pressure' } }],
    pokemon_moves: [{ moves: { name: 'tackle', accuracy: 100, power: 40, damage_class: 'physical' } }],
  };
}

function runCompleteLocalDraft({ playerCount, teamSize, draftOrder = 'alternating', selectedRoles = null }) {
  const players = Array.from({ length: playerCount }, (_, idx) => ({ name: `Trainer ${idx + 1}` }));
  const poolSize = playerCount * teamSize + 20;
  const poolIds = Array.from({ length: poolSize }, (_, idx) => idx + 1);
  const roles = selectedRoles || getDefaultRolesForTeamSize(teamSize);

  let session = createLocalDraftSession({
    players,
    teamSize,
    selectedRoles: roles,
    draftOrder,
    shuffledPoolIds: poolIds,
    initialRevealPokemon: makeMockMon(poolIds[0]),
  });

  let picks = 0;
  while (session.phase === 'drafting') {
    const turn = getCurrentLocalTurn(session);
    expect(turn).not.toBeNull();
    const nextPokemon =
      picks + 1 < playerCount * teamSize ? makeMockMon(poolIds[picks + 1]) : null;
    session = commitLocalSurprisePick(session, {
      playerId: session.activePlayerId,
      slotNumber: null,
      nextRevealPokemonRaw: nextPokemon,
    });
    picks += 1;
  }

  return { session, picks };
}

describe('PokéDraft Dynamic Team Size (1–13 Slots) & Role Bounds', () => {
  it('supports dynamic slots 2, 5, 6, 10, and 13 cleanly in match config & role validation', () => {
    expect(MIN_POKEDRAFT_TEAM_SIZE).toBe(1);
    expect(MAX_POKEDRAFT_TEAM_SIZE).toBe(13);

    for (const size of [2, 5, 6, 10, 13]) {
      const roles = BATTLE_MECHANIC_ROLES.slice(0, size).map((r) => r.id);
      const roleCheck = validateRoleConfiguration({ selectedRoles: roles, teamSize: size });
      expect(roleCheck.valid).toBe(true);
      expect(roleCheck.activeSlotRoles).toHaveLength(size);

      const cfgCheck = validateMatchConfig({
        ...DEFAULT_MATCH_CONFIG,
        team_size: size,
        battle_rounds: size,
        selected_roles: roles,
      });
      expect(cfgCheck.valid).toBe(true);
    }

    // Valid when enabled roles exceed team size (e.g. 10 roles enabled, drafting 6 slots)
    const surplusCheck = validateRoleConfiguration({
      selectedRoles: BATTLE_MECHANIC_ROLES.slice(0, 10).map((r) => r.id),
      teamSize: 6,
    });
    expect(surplusCheck.valid).toBe(true);
    expect(surplusCheck.activeSlotRoles).toHaveLength(6);
    expect(surplusCheck.maxTeamSize).toBe(10);
  });

  it('rejects team sizes exceeding enabled roles without silently mutating user role selections', () => {
    const sixRoles = getDefaultRolesForTeamSize(6);
    const mismatch = validateRoleConfiguration({
      selectedRoles: sixRoles,
      teamSize: 10,
    });

    expect(mismatch.valid).toBe(false);
    expect(mismatch.errors[0]).toMatch(/Team size \(10 slots\) exceeds the 6 enabled roles/i);
    // Must not silently append extra roles!
    expect(mismatch.selectedRoles).toEqual(sixRoles);

    const cfgMismatch = validateMatchConfig({
      ...DEFAULT_MATCH_CONFIG,
      team_size: 10,
      battle_rounds: 10,
      selected_roles: sixRoles,
    });
    expect(cfgMismatch.valid).toBe(false);
    expect(cfgMismatch.fieldErrors.selected_roles).toMatch(/exceeds the 6 enabled roles/i);

    const zeroRoles = validateRoleConfiguration({ selectedRoles: [], teamSize: 3 });
    expect(zeroRoles.valid).toBe(false);
    const outOfRange = validateRoleConfiguration({
      selectedRoles: BATTLE_MECHANIC_ROLES.map((r) => r.id),
      teamSize: 14,
    });
    expect(outOfRange.valid).toBe(false);
  });

  it('executes complete one-device local drafts for 2P, 3P, and 4P across 2, 5, 6, 10, and 13 slots', () => {
    const cases = [
      { playerCount: 2, teamSize: 2, draftOrder: 'alternating' },
      { playerCount: 2, teamSize: 5, draftOrder: 'snake' },
      { playerCount: 2, teamSize: 10, draftOrder: 'snake' },
      { playerCount: 2, teamSize: 13, draftOrder: 'alternating' },
      { playerCount: 3, teamSize: 6, draftOrder: 'snake' },
      { playerCount: 4, teamSize: 10, draftOrder: 'alternating' },
    ];

    for (const tc of cases) {
      const { session, picks } = runCompleteLocalDraft(tc);
      expect(picks).toBe(tc.playerCount * tc.teamSize);
      expect(session.phase).toBe('draft_complete');
      expect(session.pickedPokemonIds).toHaveLength(tc.playerCount * tc.teamSize);
      for (const p of session.players) {
        const team = session.teamsByPlayer[p.id];
        expect(team).toHaveLength(tc.teamSize);
        const slotNumbers = team.map((entry) => entry.slot_number).sort((a, b) => a - b);
        expect(slotNumbers).toEqual(Array.from({ length: tc.teamSize }, (_, i) => i + 1));
      }
    }
  });

  it('syncs normalized online team_size & selected_roles, evaluates CPU slots 1-13, and preserves Classic comparisons', () => {
    const tenRoles = BATTLE_MECHANIC_ROLES.slice(0, 10).map((r) => r.id);
    const syncedCfg = normalizeMatchConfig({ team_size: 10, selected_roles: tenRoles });
    expect(syncedCfg.team_size).toBe(10);
    expect(syncedCfg.selected_roles).toEqual(tenRoles);

    const cpuDecision10 = chooseCpuDraftDecision({
      difficulty: 'expert',
      revealedPokemon: makeMockMon(10),
      openSlotNumbers: [1, 2, 8, 9, 10],
      cpuRosterSlots: [],
      selectedRoles: tenRoles,
      allowPass: false,
    });
    expect(cpuDecision10.action).toBe('place');
    expect([1, 2, 8, 9, 10]).toContain(cpuDecision10.slotNumber);

    const teamA = Array.from({ length: 10 }, (_, idx) => makeMockMon(idx + 1, `TeamA-${idx + 1}`));
    const teamB = Array.from({ length: 10 }, (_, idx) => makeMockMon(idx + 20, `TeamB-${idx + 1}`));
    const matchups = buildPokemonMatchups(teamA, teamB, { selectedRoles: tenRoles });
    expect(matchups).toHaveLength(10);
  });

  it('wires DynamicTeamSizeSelector and Migration 023 across PokéDraft UI without touching PokéAuction', () => {
    const sql = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/023_pokedraft_dynamic_team_size.sql'),
      'utf8'
    );
    expect(sql).toContain('chk_rmc_team_size_dynamic');
    expect(sql).toContain('chk_mss_team_size_dynamic');
    expect(sql).toContain('chk_battle_slots_slot_dynamic');
    expect(sql).toContain('BETWEEN 1 AND 13');
    expect(sql).toContain('save_room_role_config');
    expect(sql).toContain('save_room_match_config');
    expect(sql).toContain('create_configured_room');

    const localSetupSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/draft/LocalDraftSetupPanel.jsx'),
      'utf8'
    );
    expect(localSetupSrc).toContain('DynamicTeamSizeSelector');
    expect(localSetupSrc).not.toContain('TEAM_SIZE_OPTIONS');

    const matchupSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/pages/TrainerMatchupPage.jsx'),
      'utf8'
    );
    expect(matchupSrc).toContain('DynamicTeamSizeSelector');
    expect(matchupSrc).not.toContain('TEAM_SIZE_OPTIONS');
  });
});
