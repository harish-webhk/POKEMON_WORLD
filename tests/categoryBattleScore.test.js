import { describe, expect, it } from 'vitest';
import { calculateCategoryBattleScore } from '../src/utils/categoryBattleScore.js';

describe('Pokémon category battle scorecard', () => {
  it('scores real team stats by category and awards ties fairly', () => {
    const result = calculateCategoryBattleScore(
      [{ base_stats: { hp: 100, attack: 120, defense: 80, special_attack: 70, special_defense: 90, speed: 100, base_stat_total: 560 } }],
      [{ base_stats: { hp: 90, attack: 100, defense: 90, special_attack: 100, special_defense: 80, speed: 100, base_stat_total: 560 } }]
    );

    expect(result.categories.find((c) => c.key === 'attack').winner).toBe('A');
    expect(result.categories.find((c) => c.key === 'speed').winner).toBe('tie');
    expect(result.categories.find((c) => c.key === 'base_stat_total').winner).toBe('tie');
    expect(result.points).toEqual({ A: 4, B: 3 });
  });
});
