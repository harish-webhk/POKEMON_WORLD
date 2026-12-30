import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BATTLE_MECHANIC_ROLES,
  assessPokemonForRole,
} from '../src/utils/pokemonRoleRecommendations.js';
import { DEFAULT_MATCH_CONFIG, validateMatchConfig } from '../src/utils/matchConfig.js';
import {
  createLocalDraftSession,
  createRematchLocalDraftSession,
  commitLocalSurprisePick,
} from '../src/utils/localDraftEngine.js';

const RICH_POKEMON = {
  id: 94,
  name: 'gengar',
  display_name: 'Gengar',
  primary_type: 'ghost',
  secondary_type: 'poison',
  base_stat_total: 500,
  pokemon_stats: {
    hp: 60,
    attack: 65,
    defense: 60,
    special_attack: 130,
    special_defense: 75,
    speed: 110,
    base_stat_total: 500,
  },
  pokemon_abilities: [
    { abilities: { name: 'cursed-body', display_name: 'Cursed Body' } },
  ],
  pokemon_moves: [
    { moves: { name: 'shadow-ball', type: 'ghost', power: 80, accuracy: 100, damage_class: 'special' } },
    { moves: { name: 'sludge-bomb', type: 'poison', power: 90, accuracy: 100, damage_class: 'special' } },
    { moves: { name: 'will-o-wisp', type: 'fire', power: 0, accuracy: 85, damage_class: 'status' } },
    { moves: { name: 'focus-blast', type: 'fighting', power: 120, accuracy: 70, damage_class: 'special' } },
    { moves: { name: 'night-slash', type: 'dark', power: 70, accuracy: 100, damage_class: 'physical' } },
  ],
};

describe('PokéDraft Battle-Mechanic Role end-to-end rules & integration', () => {
  it('computes real assessments for every single one of the 13 roles without fabricated stats', () => {
    for (const role of BATTLE_MECHANIC_ROLES) {
      const res = assessPokemonForRole(RICH_POKEMON, role.id);
      expect(res.roleId).toBe(role.id);
      expect(res.label).toBe(role.label);
      expect(typeof res.score).toBe('number');
      expect(res.score).toBeGreaterThan(0);
      expect(res.displayMetric.length).toBeGreaterThan(0);

      if (['support', 'tank', 'iq'].includes(role.id)) {
        expect(res.isCalculated).toBe(true);
        expect(res.basisLabel).toContain('Calculated');
      } else if (role.category === 'stat') {
        expect(res.isCalculated).toBe(false);
        expect(res.basisLabel).toBe('Official Stat');
      }
    }

    // IQ rewards move/type versatility (Gengar has Ghost, Poison, Fire, Fighting, Dark across Special/Physical/Status)
    const iqRes = assessPokemonForRole(RICH_POKEMON, 'iq');
    expect(iqRes.displayMetric).toContain('IQ');
  });

  it('validates online match config role lists and blocks mismatched counts', () => {
    const ok = validateMatchConfig({
      ...DEFAULT_MATCH_CONFIG,
      team_size: 4,
      selected_roles: ['hp', 'special_attack', 'critical_hit', 'iq'],
      draft_order: 'snake',
    });
    expect(ok.valid).toBe(true);

    const mismatch = validateMatchConfig({
      ...DEFAULT_MATCH_CONFIG,
      team_size: 6,
      selected_roles: ['hp', 'attack', 'defense'],
      draft_order: 'alternating',
    });
    expect(mismatch.valid).toBe(false);
    expect(mismatch.errors.join(' ')).toMatch(/exceeds the 3 enabled roles/i);

    const all13 = validateMatchConfig({
      ...DEFAULT_MATCH_CONFIG,
      team_size: 13,
      selected_roles: BATTLE_MECHANIC_ROLES.map((r) => r.id),
      draft_order: 'alternating',
    });
    expect(all13.valid).toBe(true);
  });

  it('supports custom Battle-Mechanic Roles in local 3-player drafts and rematches', () => {
    const pool = Array.from({ length: 24 }, (_, idx) => idx + 1);
    const customRoles = ['special_attack', 'accuracy', 'iq'];

    // Rejects mismatched role count
    expect(() =>
      createLocalDraftSession({
        players: [{ name: 'Harish' }, { name: 'Akmal' }, { name: 'Friend 3' }],
        teamSize: 3,
        selectedRoles: ['hp', 'attack'],
        shuffledPoolIds: pool,
      })
    ).toThrow(/exceeds the 2 enabled roles/i);

    let session = createLocalDraftSession({
      players: [{ name: 'Harish' }, { name: 'Akmal' }, { name: 'Friend 3' }],
      teamSize: 3,
      selectedRoles: customRoles,
      shuffledPoolIds: pool,
      initialRevealPokemon: RICH_POKEMON,
    });

    expect(session.selectedRoles).toEqual(customRoles);

    // Pick into slot 2 (Accuracy) cleanly
    session = commitLocalSurprisePick(session, {
      playerId: session.activePlayerId,
      slotNumber: 2,
      nextRevealPokemonRaw: { ...RICH_POKEMON, id: 10, display_name: 'Pikachu' },
    });
    expect(session.teamsByPlayer[session.players[0].id][0].slot_number).toBe(2);
    expect(session.activePlayerId).toBe(session.players[1].id);

    const rematch = createRematchLocalDraftSession(session, RICH_POKEMON);
    expect(rematch.selectedRoles).toEqual(customRoles);
    expect(rematch.teamSize).toBe(3);
  });

  it('includes Migration 022 SQL schema and RPC upgrades for 13 Battle-Mechanic Roles', () => {
    const sqlPath = path.resolve(
      process.cwd(),
      'supabase/migrations/022_pokedraft_battle_mechanic_roles.sql'
    );
    const sql = fs.readFileSync(sqlPath, 'utf8');
    expect(sql).toContain('save_room_role_config');
    expect(sql).toContain('selected_roles');
    expect(sql).toContain('BETWEEN 1 AND 13');
    expect(sql).toContain('_validate_pokedraft_roles');
    expect(sql).not.toContain('Sweeper');
  });
});
