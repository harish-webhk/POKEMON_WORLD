const CATEGORY_DEFS = [
  ['HP', 'hp'],
  ['Attack', 'attack'],
  ['Defense', 'defense'],
  ['Sp. Attack', 'special_attack'],
  ['Sp. Defense', 'special_defense'],
  ['Speed', 'speed'],
  ['Power', 'base_stat_total'],
];

function statValue(slot, key) {
  const stats = slot?.base_stats || slot?.pokemon_stats || {};
  if (key === 'base_stat_total') {
    return Number(slot?.base_stat_total ?? stats.base_stat_total ?? 0);
  }
  return Number(stats[key] ?? stats[key === 'special_attack' ? 'specialAttack' : key === 'special_defense' ? 'specialDefense' : key] ?? 0);
}

export function calculateCategoryBattleScore(teamA = [], teamB = []) {
  const categories = CATEGORY_DEFS.map(([label, key]) => {
    const a = teamA.reduce((sum, slot) => sum + statValue(slot, key), 0);
    const b = teamB.reduce((sum, slot) => sum + statValue(slot, key), 0);
    const winner = a === b ? 'tie' : a > b ? 'A' : 'B';
    return { label, key, a, b, winner };
  });

  const points = categories.reduce(
    (totals, category) => {
      if (category.winner === 'A') totals.A += 1;
      else if (category.winner === 'B') totals.B += 1;
      else {
        totals.A += 0.5;
        totals.B += 0.5;
      }
      return totals;
    },
    { A: 0, B: 0 }
  );

  return { categories, points };
}

