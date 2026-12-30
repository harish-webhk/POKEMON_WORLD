import { describe, expect, it } from 'vitest';
import { buildRoundPointLedger, calculateCombatPoints } from '../src/utils/combatPointScore.js';

describe('live Pokémon combat points', () => {
  it('turns authoritative slot metrics into visible combat points', () => {
    const result = calculateCombatPoints(
      [{ kos: 1, damage_dealt: 125, critical_hits: 2, successful_moves: 4 }],
      []
    );
    expect(result.points).toBe(7);
    expect(result.damage).toBe(125);
  });

  it('builds a round-by-round damage and knockout ledger', () => {
    const ledger = buildRoundPointLedger([
      { round_number: 1, actor_side: 'A', event_type: 'attack_hit', damage: 100 },
      { round_number: 1, actor_side: 'B', event_type: 'attack_hit', damage: 40 },
      { round_number: 2, actor_side: 'A', event_type: 'faint', damage: 0, message: 'Squirtle fainted!' },
    ]);
    expect(ledger).toEqual([
      { round: 1, A: 2, B: 0.25, A_damage: 100, B_damage: 40 },
      { round: 2, A: 3, B: 0, A_damage: 0, B_damage: 0 },
    ]);
  });
});
