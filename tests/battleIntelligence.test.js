import { describe, expect, it } from 'vitest';
import {
  analyzePokemonBattleProfile,
  classifyStatusUtility,
  comparePokemonList,
  formatMovePower,
} from '../src/utils/battleIntelligence.js';
import { buildTypeMatrix } from '../src/utils/typeEffectiveness.js';
import { MATRIX_ROWS } from './fixtures/typeRelationsFixture.js';

const TYPE_MATRIX = buildTypeMatrix(MATRIX_ROWS);

const CHARIZARD = {
  id: 6,
  species_id: 6,
  display_name: 'Charizard',
  primary_type: 'fire',
  secondary_type: 'flying',
  height: 17,
  weight: 905,
  base_stat_total: 534,
  pokemon_species: { generation_id: 1, is_legendary: false, is_mythical: false },
  pokemon_stats: {
    hp: 78,
    attack: 84,
    defense: 78,
    special_attack: 109,
    special_defense: 85,
    speed: 100,
    base_stat_total: 534,
  },
  pokemon_abilities: [
    { slot: 1, is_hidden: false, abilities: { name: 'blaze', display_name: 'Blaze', short_effect: 'Boosts Fire moves at low HP.' } },
    { slot: 3, is_hidden: true, abilities: { name: 'solar-power', display_name: 'Solar Power', short_effect: 'Boosts Sp. Atk in sun.' } },
  ],
  pokemon_moves: [
    { moves: { id: 53, name: 'flamethrower', display_name: 'Flamethrower', type_name: 'fire', damage_class: 'special', power: 90, accuracy: 100, pp: 15, priority: 0 } },
    { moves: { id: 403, name: 'air-slash', display_name: 'Air Slash', type_name: 'flying', damage_class: 'special', power: 75, accuracy: 95, pp: 15, priority: 0 } },
    { moves: { id: 394, name: 'flare-blitz', display_name: 'Flare Blitz', type_name: 'fire', damage_class: 'physical', power: 120, accuracy: 100, pp: 15, priority: 0 } },
    { moves: { id: 261, name: 'will-o-wisp', display_name: 'Will-O-Wisp', type_name: 'fire', damage_class: 'status', power: null, accuracy: 85, pp: 15, priority: 0, short_effect: 'Burns the target.' } },
    { moves: { id: 355, name: 'roost', display_name: 'Roost', type_name: 'flying', damage_class: 'status', power: null, accuracy: null, pp: 5, priority: 0, short_effect: 'Restores half of max HP.' } },
  ],
};

const BLASTOISE = {
  id: 9,
  species_id: 9,
  display_name: 'Blastoise',
  primary_type: 'water',
  secondary_type: null,
  height: 16,
  weight: 855,
  base_stat_total: 530,
  pokemon_species: { generation_id: 1, is_legendary: false, is_mythical: false },
  pokemon_stats: {
    hp: 79,
    attack: 83,
    defense: 100,
    special_attack: 85,
    special_defense: 105,
    speed: 78,
    base_stat_total: 530,
  },
  pokemon_abilities: [
    { slot: 1, is_hidden: false, abilities: { name: 'torrent', display_name: 'Torrent', short_effect: 'Boosts Water moves at low HP.' } },
    { slot: 3, is_hidden: true, abilities: { name: 'rain-dish', display_name: 'Rain Dish', short_effect: 'Restores HP in rain.' } },
  ],
  pokemon_moves: [
    { moves: { id: 56, name: 'hydro-pump', display_name: 'Hydro Pump', type_name: 'water', damage_class: 'special', power: 110, accuracy: 80, pp: 5, priority: 0 } },
    { moves: { id: 58, name: 'ice-beam', display_name: 'Ice Beam', type_name: 'ice', damage_class: 'special', power: 90, accuracy: 100, pp: 10, priority: 0 } },
    { moves: { id: 453, name: 'aqua-jet', display_name: 'Aqua Jet', type_name: 'water', damage_class: 'physical', power: 40, accuracy: 100, pp: 20, priority: 1 } },
    { moves: { id: 229, name: 'rapid-spin', display_name: 'Rapid Spin', type_name: 'normal', damage_class: 'physical', power: 50, accuracy: 100, pp: 40, priority: 0 } },
    { moves: { id: 504, name: 'shell-smash', display_name: 'Shell Smash', type_name: 'normal', damage_class: 'status', power: null, accuracy: null, pp: 15, priority: 0, short_effect: 'Raises Attack, Sp. Atk, and Speed.' } },
  ],
};

const VENUSAUR = {
  ...BLASTOISE,
  id: 3,
  species_id: 3,
  display_name: 'Venusaur',
  primary_type: 'grass',
  secondary_type: 'poison',
  base_stat_total: 525,
  pokemon_stats: {
    hp: 80,
    attack: 82,
    defense: 83,
    special_attack: 100,
    special_defense: 100,
    speed: 80,
    base_stat_total: 525,
  },
};

const GARCHOMP = {
  ...BLASTOISE,
  id: 445,
  species_id: 445,
  display_name: 'Garchomp',
  primary_type: 'dragon',
  secondary_type: 'ground',
  base_stat_total: 600,
  pokemon_species: { generation_id: 4, is_legendary: false, is_mythical: false },
  pokemon_stats: {
    hp: 108,
    attack: 130,
    defense: 95,
    special_attack: 80,
    special_defense: 85,
    speed: 102,
    base_stat_total: 600,
  },
};

describe('Battle Intelligence & Comparison Engine', () => {
  it('compares two Pokémon (Charizard vs Blastoise) and highlights stat leaders accurately', () => {
    const result = comparePokemonList([CHARIZARD, BLASTOISE], TYPE_MATRIX);

    expect(result.profiles).toHaveLength(2);
    expect(result.statLeaders.hp.leaderIds).toEqual([9]);
    expect(result.statLeaders.attack.leaderIds).toEqual([6]);
    expect(result.statLeaders.defense.leaderIds).toEqual([9]);
    expect(result.statLeaders.special_attack.leaderIds).toEqual([6]);
    expect(result.statLeaders.special_defense.leaderIds).toEqual([9]);
    expect(result.statLeaders.speed.leaderIds).toEqual([6]);
    expect(result.statLeaders.base_stat_total.leaderIds).toEqual([6]);

    // Trade-offs explain weaknesses even for BST leader
    const charizardInsight = result.tradeOffInsights.find((i) => i.pokemonId === 6);
    expect(charizardInsight.disadvantages.some((d) => d.includes('4×'))).toBe(true);
  });

  it('compares four Pokémon simultaneously across stats, types, abilities, and moves', () => {
    const result = comparePokemonList(
      [CHARIZARD, BLASTOISE, VENUSAUR, GARCHOMP],
      TYPE_MATRIX
    );

    expect(result.profiles).toHaveLength(4);
    expect(result.statLeaders.hp.leaderIds).toEqual([445]);
    expect(result.statLeaders.attack.leaderIds).toEqual([445]);
    expect(result.statLeaders.defense.leaderIds).toEqual([9]);
    expect(result.statLeaders.special_attack.leaderIds).toEqual([6]);
    expect(result.statLeaders.special_defense.leaderIds).toEqual([9]);
    expect(result.statLeaders.speed.leaderIds).toEqual([445]);
    expect(result.moveSummaries).toHaveLength(4);
  });

  it('evaluates battle intelligence profile with transparent strengths, weaknesses, and non-official metric disclaimer', () => {
    const profile = analyzePokemonBattleProfile(CHARIZARD, TYPE_MATRIX);

    expect(profile.offensiveProfile.style).toBe('Special Attacker');
    expect(profile.defensiveProfile.matchups.doubleWeaknesses).toEqual(['rock']);
    expect(profile.moveCoverage.statusCount).toBe(2);
    expect(profile.estimatedMetrics.disclaimer).toContain('separate from official PokéAPI base stats');
    expect(profile.summary.strengths.length).toBeGreaterThan(0);
    expect(profile.summary.weaknesses.length).toBeGreaterThan(0);
  });

  it('formats status and variable move powers and classifies status move utility', () => {
    expect(formatMovePower({ damage_class: 'status', power: null })).toBe('Status');
    expect(formatMovePower({ damage_class: 'physical', power: null })).toBe('Variable');
    expect(formatMovePower({ damage_class: 'special', power: 90 })).toBe('90');

    expect(
      classifyStatusUtility({ name: 'will-o-wisp', short_effect: 'Burns the target.' })
    ).toContain('Status Disruption');
    expect(
      classifyStatusUtility({ name: 'roost', short_effect: 'Restores half of max HP.' })
    ).toContain('Recovery');
  });
});
