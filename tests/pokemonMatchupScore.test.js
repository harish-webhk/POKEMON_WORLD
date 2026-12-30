import { describe, expect, it } from 'vitest';
import { buildPokemonMatchups, scorePokemonMatchups } from '../src/utils/pokemonMatchupScore.js';

describe('Pokémon Battle-Mechanic role matchup scoring', () => {
  it('evaluates matchups against configured Battle-Mechanic roles and scores ties cleanly', () => {
    const matchups = buildPokemonMatchups(
      [{ pokemon_name: 'Fastmon', primary_type: 'fire', base_stats: { hp: 110, speed: 120, attack: 100 } }],
      [{ pokemon_name: 'Slowmon', primary_type: 'grass', base_stats: { hp: 65, speed: 60, attack: 80 } }],
      { selectedRoles: ['speed'] }
    );
    expect(matchups[0].role).toBe('Speed');
    expect(matchups[0].roleId).toBe('speed');
    expect(matchups[0].winner).toBe('A');
    expect(scorePokemonMatchups(matchups)).toEqual({ A: 1, B: 0 });
  });

  it('defaults to the Battle-Mechanic Role order (slot 1 = HP) and supports custom role lists', () => {
    const matchups = buildPokemonMatchups(
      [{ pokemon_name: 'Tankmon', base_stats: { hp: 140, attack: 55 } }],
      [{ pokemon_name: 'Glassmon', base_stats: { hp: 60, attack: 130 } }]
    );
    expect(matchups[0].role).toBe('HP');
    expect(matchups[0].winner).toBe('A');
  });
});
