import { describe, expect, it } from 'vitest';
import {
  BATTLE_MECHANIC_ROLES,
  DEFAULT_ROLE_IDS,
  assessPokemonForRole,
  getDefaultRolesForTeamSize,
  recommendPokemonRoles,
  validateRoleConfiguration,
} from '../src/utils/pokemonRoleRecommendations.js';

describe('PokéDraft 13 Battle-Mechanic Role system', () => {
  it('defines the exact 13 Battle-Mechanic Roles with no legacy Lead/Ace/Wall/Sweeper roles', () => {
    const labels = BATTLE_MECHANIC_ROLES.map((r) => r.label);
    expect(labels).toEqual([
      'HP',
      'Attack',
      'Defense',
      'Special Attack',
      'Special Defense',
      'Speed',
      'Accuracy',
      'Critical Hit',
      'Type Advantage',
      'Ability',
      'Support',
      'Tank',
      'IQ',
    ]);
    for (const legacy of ['Lead', 'Ace', 'Wall', 'Sweeper']) {
      expect(labels).not.toContain(legacy);
    }
    expect(DEFAULT_ROLE_IDS).toHaveLength(6);
  });

  it('validates configured roles against team size and rejects invalid selections', () => {
    const emptyCheck = validateRoleConfiguration({ selectedRoles: [], teamSize: 3 });
    expect(emptyCheck.valid).toBe(false);

    const mismatchCheck = validateRoleConfiguration({
      selectedRoles: ['hp', 'attack'],
      teamSize: 3,
    });
    expect(mismatchCheck.valid).toBe(false);

    const unknownCheck = validateRoleConfiguration({
      selectedRoles: ['hp', 'sweeper', 'speed'],
      teamSize: 3,
    });
    expect(unknownCheck.valid).toBe(false);

    const validCustom = validateRoleConfiguration({
      selectedRoles: ['accuracy', 'critical_hit', 'iq', 'tank'],
      teamSize: 4,
    });
    expect(validCustom.valid).toBe(true);
    expect(validCustom.selectedRoles).toEqual(['accuracy', 'critical_hit', 'iq', 'tank']);
    expect(getDefaultRolesForTeamSize(3)).toHaveLength(3);
  });

  it('evaluates Accuracy via move accuracy data & ability rules, and Critical Hit via crit traits', () => {
    const compoundButterfree = {
      primary_type: 'bug',
      secondary_type: 'flying',
      pokemon_stats: { hp: 60, attack: 45, defense: 50, special_attack: 90, special_defense: 80, speed: 70 },
      pokemon_abilities: [{ abilities: { name: 'compound-eyes', display_name: 'Compound Eyes' } }],
      pokemon_moves: [{ moves: { name: 'sleep-powder', accuracy: 75, power: 0, damage_class: 'status' } }],
    };
    const accuracyResult = assessPokemonForRole(compoundButterfree, 'accuracy');
    expect(accuracyResult.basisLabel).toBe('Move Accuracy Rule');
    expect(accuracyResult.displayMetric).toMatch(/Moves\s+98%/i);

    const critAbsol = {
      primary_type: 'dark',
      pokemon_stats: { hp: 65, attack: 130, defense: 60, special_attack: 75, special_defense: 60, speed: 75 },
      pokemon_abilities: [{ abilities: { name: 'super-luck', display_name: 'Super Luck' } }],
      pokemon_moves: [{ moves: { name: 'night-slash', accuracy: 100, power: 70, damage_class: 'physical' } }],
    };
    const critResult = assessPokemonForRole(critAbsol, 'critical_hit');
    expect(critResult.basisLabel).toBe('Crit Moves & Ability Rule');
    expect(critResult.score).toBeGreaterThan(80);
  });

  it('recommends top configured roles from real Pokédex stats, moves, abilities, and type data', () => {
    const speedyAttacker = {
      base_stat_total: 580,
      primary_type: 'electric',
      pokemon_stats: { hp: 70, attack: 125, defense: 50, special_attack: 95, special_defense: 50, speed: 130 },
      pokemon_abilities: [{ abilities: { name: 'intimidate', display_name: 'Intimidate' } }],
      pokemon_moves: [
        { moves: { name: 'stealth-rock', type: 'rock', power: 0, accuracy: 100, damage_class: 'status' } },
        { moves: { name: 'thunder-wave', type: 'electric', power: 0, accuracy: 90, damage_class: 'status' } },
      ],
    };

    const configured = ['hp', 'attack', 'defense', 'speed', 'support'];
    const recs = recommendPokemonRoles(speedyAttacker, configured);
    expect(recs.length).toBe(3);
    expect(recs).toContain('speed');
    expect(recs).toContain('attack');
    expect(recs.every((r) => configured.includes(r))).toBe(true);
  });
});
