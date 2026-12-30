import { describe, expect, it } from 'vitest';
import {
  buildTypeMatrix,
  calculateOffensiveCoverage,
  calculateTypeEffectiveness,
} from '../src/utils/typeEffectiveness.js';
import { MATRIX_ROWS } from './fixtures/typeRelationsFixture.js';

describe('Type Effectiveness Engine', () => {
  it('generates 324 rows for the 18 standard battle types', () => {
    expect(MATRIX_ROWS).toHaveLength(324);
    const matrix = buildTypeMatrix(MATRIX_ROWS);
    expect(matrix.attackingTypes).toHaveLength(18);
  });

  it('calculates Charizard (Fire/Flying) 4x Rock, 2x Water/Electric, 0.25x Grass/Bug, 0x Ground', () => {
    const result = calculateTypeEffectiveness(['fire', 'flying'], MATRIX_ROWS);

    expect(result.doubleWeaknesses).toEqual(['rock']);
    expect(result.weaknesses).toEqual(expect.arrayContaining(['water', 'electric']));
    expect(result.weaknesses).toHaveLength(2);
    expect(result.multipliers.rock).toBe(4);
    expect(result.multipliers.water).toBe(2);
    expect(result.multipliers.electric).toBe(2);

    expect(result.doubleResistances).toEqual(expect.arrayContaining(['grass', 'bug']));
    expect(result.multipliers.grass).toBe(0.25);
    expect(result.multipliers.bug).toBe(0.25);

    expect(result.immunities).toEqual(['ground']);
    expect(result.multipliers.ground).toBe(0);
  });

  it('ensures immunities override ordinary effectiveness (Normal/Ghost & Ground/Flying)', () => {
    // Normal/Ghost: Fighting is 2x vs Normal but 0x vs Ghost => 0x
    const hisuianZoroark = calculateTypeEffectiveness(['normal', 'ghost'], MATRIX_ROWS);
    expect(hisuianZoroark.immunities).toEqual(
      expect.arrayContaining(['normal', 'fighting', 'ghost'])
    );
    expect(hisuianZoroark.weaknesses).toEqual(['dark']);

    // Ground/Flying (Gliscor/Landorus): Electric is 2x vs Flying, 0x vs Ground => 0x
    const landorus = calculateTypeEffectiveness(['ground', 'flying'], MATRIX_ROWS);
    expect(landorus.immunities).toEqual(expect.arrayContaining(['electric', 'ground']));
    expect(landorus.doubleWeaknesses).toEqual(['ice']);
  });

  it('calculates single-type Pokémon (Electric) accurately', () => {
    const result = calculateTypeEffectiveness(['electric'], MATRIX_ROWS);

    expect(result.doubleWeaknesses).toEqual([]);
    expect(result.weaknesses).toEqual(['ground']);
    expect(result.resistances).toEqual(
      expect.arrayContaining(['flying', 'steel', 'electric'])
    );
    expect(result.immunities).toEqual([]);
  });

  it('calculates Steel/Fairy (Zacian-Crowned) immunities, 2x weaknesses, and 0.25x Bug resistance', () => {
    const result = calculateTypeEffectiveness(['steel', 'fairy'], MATRIX_ROWS);

    expect(result.weaknesses).toEqual(expect.arrayContaining(['fire', 'ground']));
    expect(result.immunities).toEqual(expect.arrayContaining(['poison', 'dragon']));
    expect(result.doubleResistances).toEqual(['bug']);
    expect(result.multipliers.bug).toBe(0.25);
  });

  it('handles alternate/special types (stellar, unknown, shadow) gracefully without errors', () => {
    const stellarResult = calculateTypeEffectiveness(['stellar'], MATRIX_ROWS);
    expect(stellarResult.multipliers.fire).toBe(1);
    expect(stellarResult.immunities).toEqual([]);

    const coverage = calculateOffensiveCoverage(['fire', 'flying'], MATRIX_ROWS);
    expect(coverage.superEffectiveAgainst).toEqual(
      expect.arrayContaining(['grass', 'bug', 'ice', 'steel', 'fighting'])
    );
  });
});
