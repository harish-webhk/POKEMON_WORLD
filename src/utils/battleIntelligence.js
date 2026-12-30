import { STAT_CONFIG } from '../data/pokemonMeta.js';
import {
  calculateOffensiveCoverage,
  calculateTypeEffectiveness,
} from './typeEffectiveness.js';

export function classifyStatusUtility(move) {
  const text = `${move.name || ''} ${move.short_effect || ''} ${move.effect || ''}`.toLowerCase();
  const tags = [];

  if (/raise|boost|swords-dance|calm-mind|nasty-plot|dragon-dance|quiver-dance|bulk-up|shell-smash/.test(text)) {
    tags.push('Setup / Stat Boost');
  }
  if (/heal|recover|restore|roost|slack-off|soft-boiled|synthesis|wish|drain/.test(text)) {
    tags.push('Recovery');
  }
  if (/burn|paraly|poison|sleep|toxic|confus|flinch|will-o-wisp|thunder-wave/.test(text)) {
    tags.push('Status Disruption');
  }
  if (/stealth-rock|spikes|toxic-spikes|sticky-web|defog|rapid-spin|tailwind|trick-room|terrain|weather|rain|sun|sandstorm|hail|snow|reflect|light-screen|aurora-veil/.test(text)) {
    tags.push('Field / Hazard Control');
  }
  if ((move.priority ?? 0) > 0 || /protect|detect|substitute|encore|taunt|switch/.test(text)) {
    tags.push('Tempo / Utility');
  }

  return tags.length > 0 ? tags : ['Tactical Status'];
}

export function formatMovePower(move) {
  if (!move) return '—';
  if (move.damage_class === 'status') return 'Status';
  if (move.power === null || move.power === undefined) return 'Variable';
  return String(move.power);
}

/**
 * Preliminary Pokémon Battle Intelligence Evaluator.
 * Derives transparent strengths, weaknesses, and role profiles strictly from
 * imported stats, types, abilities, and movepools.
 */
export function analyzePokemonBattleProfile(pokemonDetail, typeMatrix) {
  if (!pokemonDetail) return null;

  const stats = pokemonDetail.pokemon_stats || {};
  const hp = stats.hp ?? 0;
  const attack = stats.attack ?? 0;
  const defense = stats.defense ?? 0;
  const spAtk = stats.special_attack ?? 0;
  const spDef = stats.special_defense ?? 0;
  const speed = stats.speed ?? 0;
  const bst =
    stats.base_stat_total ??
    pokemonDetail.base_stat_total ??
    hp + attack + defense + spAtk + spDef + speed;

  const defendingTypes = [
    pokemonDetail.primary_type,
    pokemonDetail.secondary_type,
  ].filter(Boolean);

  const defensiveMatchups = calculateTypeEffectiveness(defendingTypes, typeMatrix);
  const stabCoverage = calculateOffensiveCoverage(defendingTypes, typeMatrix);

  // 1. Offensive profile
  const maxOffense = Math.max(attack, spAtk);
  const offDiff = Math.abs(attack - spAtk);
  let offensiveStyle = 'Mixed Attacker';
  if (maxOffense < 70 && Math.max(defense, spDef, hp) >= 90) {
    offensiveStyle = 'Defensive / Support';
  } else if (offDiff >= 20) {
    offensiveStyle = attack > spAtk ? 'Physical Attacker' : 'Special Attacker';
  }

  let offensiveTier = 'Modest';
  if (maxOffense >= 130) offensiveTier = 'Elite Breaker';
  else if (maxOffense >= 105) offensiveTier = 'Strong Threat';
  else if (maxOffense >= 85) offensiveTier = 'Solid';

  // 2. Defensive profile
  const physicalBulk = hp * defense;
  const specialBulk = hp * spDef;
  const avgBulk = (physicalBulk + specialBulk) / 2;

  let defensiveTier = 'Fragile';
  if (avgBulk >= 11500) defensiveTier = 'Wall / Tank';
  else if (avgBulk >= 8500) defensiveTier = 'Bulky';
  else if (avgBulk >= 6200) defensiveTier = 'Balanced';

  let bulkBias = 'Balanced Bulk';
  if (physicalBulk > specialBulk * 1.2) bulkBias = 'Physically Defensive';
  else if (specialBulk > physicalBulk * 1.2) bulkBias = 'Specially Defensive';

  // 3. Speed profile
  let speedTier = 'Mid-Speed';
  if (speed >= 115) speedTier = 'Elite Speed';
  else if (speed >= 95) speedTier = 'Fast';
  else if (speed >= 70) speedTier = 'Mid-Speed';
  else if (speed >= 50) speedTier = 'Slow';
  else speedTier = 'Very Slow / Trick Room';

  // 4. Move coverage analysis
  const rawMoves = (pokemonDetail.pokemon_moves || []).map((entry) => ({
    ...entry,
    ...(entry.moves || {}),
  }));

  const physicalMoves = rawMoves.filter((m) => m.damage_class === 'physical');
  const specialMoves = rawMoves.filter((m) => m.damage_class === 'special');
  const statusMoves = rawMoves.filter((m) => m.damage_class === 'status');
  const priorityMoves = rawMoves.filter((m) => (m.priority ?? 0) > 0);

  const damagingMoves = [...physicalMoves, ...specialMoves];
  const coverageTypes = Array.from(
    new Set(damagingMoves.map((m) => m.type_name).filter(Boolean))
  ).sort();
  const nonStabCoverageTypes = coverageTypes.filter(
    (t) => !defendingTypes.includes(t)
  );
  const stabMoves = damagingMoves.filter((m) =>
    defendingTypes.includes(m.type_name)
  );
  const highPowerMoves = damagingMoves
    .filter((m) => typeof m.power === 'number' && m.power >= 80)
    .sort((a, b) => (b.power || 0) - (a.power || 0));
  const variablePowerMoves = damagingMoves.filter(
    (m) => m.power === null || m.power === undefined
  );

  const movePoolCoverage = calculateOffensiveCoverage(coverageTypes, typeMatrix);

  const statusUtilityCategories = {};
  for (const m of statusMoves) {
    for (const tag of classifyStatusUtility(m)) {
      if (!statusUtilityCategories[tag]) statusUtilityCategories[tag] = [];
      statusUtilityCategories[tag].push(m);
    }
  }

  // 5. Estimated metrics (explicitly documented and separate from official stats)
  const offensiveIndex = Math.round(
    maxOffense * 0.7 + Math.min(attack, spAtk) * 0.15 + speed * 0.35
  );
  const defensiveIndex = Math.round(hp * 0.5 + (defense + spDef) * 0.35);

  // 6. Transparent Strengths & Weaknesses summary
  const strengths = [];
  const weaknesses = [];

  if (maxOffense >= 110) {
    strengths.push(
      `High ${attack >= spAtk ? 'Physical Attack' : 'Special Attack'} (${maxOffense}) provides strong offensive pressure.`
    );
  }
  if (speed >= 100) {
    strengths.push(`Above-average Speed (${speed}) outpaces much of the standard field.`);
  }
  if (avgBulk >= 8500) {
    strengths.push(
      `Strong overall bulk (${hp} HP / ${defense} Def / ${spDef} SpD) supports switching and sustained trades.`
    );
  }
  if (defensiveMatchups.immunities.length > 0) {
    strengths.push(
      `Type immunity to ${defensiveMatchups.immunities.join(', ')} creates safe switch-in opportunities.`
    );
  }
  if (defensiveMatchups.allResistances.length >= 5) {
    strengths.push(
      `Resists ${defensiveMatchups.allResistances.length} attacking types (${defensiveMatchups.doubleResistances.length > 0 ? `including 0.25× ${defensiveMatchups.doubleResistances.join(', ')}` : 'broad defensive coverage'}).`
    );
  }
  if (nonStabCoverageTypes.length >= 6) {
    strengths.push(
      `Wide movepool covers ${coverageTypes.length} damaging types (${nonStabCoverageTypes.length} non-STAB options).`
    );
  }
  if (priorityMoves.length > 0) {
    strengths.push(
      `Has ${priorityMoves.length} priority move(s) (${priorityMoves.slice(0, 3).map((m) => m.display_name || m.name).join(', ')}).`
    );
  }
  if (statusMoves.length >= 15) {
    strengths.push(
      `Rich utility toolkit (${statusMoves.length} status moves across ${Object.keys(statusUtilityCategories).length} tactical categories).`
    );
  }

  if (defensiveMatchups.doubleWeaknesses.length > 0) {
    weaknesses.push(
      `Severe 4× weakness to ${defensiveMatchups.doubleWeaknesses.join(', ')} requires defensive team support.`
    );
  }
  if (defensiveMatchups.allWeaknesses.length >= 4) {
    weaknesses.push(
      `Exposed to ${defensiveMatchups.allWeaknesses.length} type weaknesses (${defensiveMatchups.allWeaknesses.map((w) => `${w.type} ${w.multiplier}×`).join(', ')}).`
    );
  }
  if (speed < 65) {
    weaknesses.push(
      `Low Speed (${speed}) often forces it to take a hit first outside of Trick Room or priority.`
    );
  }
  if (avgBulk < 5500) {
    weaknesses.push(
      `Low defensive bulk (${hp} HP / ${defense} Def / ${spDef} SpD) limits safe switch-ins.`
    );
  }
  if (maxOffense < 75) {
    weaknesses.push(
      `Modest direct attacking stats (Atk ${attack} / SpA ${spAtk}) rely on status, setup, or utility.`
    );
  }
  if (damagingMoves.length > 0 && nonStabCoverageTypes.length <= 2) {
    weaknesses.push(
      `Limited non-STAB move type coverage (${nonStabCoverageTypes.length} coverage type(s)).`
    );
  }

  if (strengths.length === 0) {
    strengths.push(`Balanced stat distribution totaling ${bst} BST.`);
  }
  if (weaknesses.length === 0) {
    weaknesses.push('No major single structural flaw; evaluate role fit and team synergy.');
  }

  return {
    stats: { hp, attack, defense, special_attack: spAtk, special_defense: spDef, speed, base_stat_total: bst },
    offensiveProfile: {
      style: offensiveStyle,
      tier: offensiveTier,
      maxOffense,
      attack,
      specialAttack: spAtk,
      stabSuperEffectiveCount: stabCoverage.superEffectiveAgainst.length,
      stabSuperEffectiveTypes: stabCoverage.superEffectiveAgainst,
    },
    defensiveProfile: {
      tier: defensiveTier,
      bulkBias,
      physicalBulk,
      specialBulk,
      matchups: defensiveMatchups,
    },
    speedProfile: {
      speed,
      tier: speedTier,
      priorityMoveCount: priorityMoves.length,
      priorityMoves: priorityMoves.slice(0, 8),
    },
    moveCoverage: {
      totalMoves: rawMoves.length,
      physicalCount: physicalMoves.length,
      specialCount: specialMoves.length,
      statusCount: statusMoves.length,
      stabCount: stabMoves.length,
      coverageTypes,
      nonStabCoverageTypes,
      fullSuperEffectiveCount: movePoolCoverage.superEffectiveAgainst.length,
      highPowerMoves: highPowerMoves.slice(0, 10),
      variablePowerCount: variablePowerMoves.length,
      statusUtilityCategories,
    },
    estimatedMetrics: {
      disclaimer:
        'Estimated heuristic indices derived from base stats only — separate from official PokéAPI base stats and not a universal power rating.',
      offensiveIndex,
      offensiveFormula: 'round(max(Atk, SpA) × 0.70 + min(Atk, SpA) × 0.15 + Spe × 0.35)',
      defensiveIndex,
      defensiveFormula: 'round(HP × 0.50 + (Def + SpD) × 0.35)',
    },
    summary: {
      strengths,
      weaknesses,
    },
  };
}

/**
 * Compare 2–4 Pokémon side-by-side across stats, types, abilities, and moves.
 * Explicitly highlights trade-offs rather than declaring a universal winner by BST.
 */
export function comparePokemonList(pokemonDetails = [], typeMatrix) {
  if (!Array.isArray(pokemonDetails) || pokemonDetails.length === 0) {
    return null;
  }

  const profiles = pokemonDetails.map((p) => ({
    pokemon: p,
    intelligence: analyzePokemonBattleProfile(p, typeMatrix),
  }));

  // Stat winners per row (supports ties)
  const statLeaders = {};
  for (const { key } of [...STAT_CONFIG, { key: 'base_stat_total' }]) {
    const values = profiles.map((entry) => entry.intelligence.stats[key] ?? 0);
    const maxVal = Math.max(...values);
    const leaderIds = profiles
      .filter((entry) => (entry.intelligence.stats[key] ?? 0) === maxVal)
      .map((entry) => entry.pokemon.id);

    statLeaders[key] = {
      maxValue: maxVal,
      leaderIds,
    };
  }

  // Ability comparison (find shared vs unique abilities)
  const abilityFrequency = new Map();
  for (const { pokemon } of profiles) {
    const seenForPoke = new Set();
    for (const abEntry of pokemon.pokemon_abilities || []) {
      const ab = abEntry.abilities || abEntry;
      if (!ab?.name || seenForPoke.has(ab.name)) continue;
      seenForPoke.add(ab.name);
      abilityFrequency.set(ab.name, (abilityFrequency.get(ab.name) || 0) + 1);
    }
  }

  // Move pool comparison summary per Pokémon
  const moveSummaries = profiles.map(({ pokemon, intelligence }) => {
    const moves = (pokemon.pokemon_moves || []).map((e) => ({
      ...e,
      ...(e.moves || {}),
    }));
    const topPhysical = moves
      .filter((m) => m.damage_class === 'physical' && typeof m.power === 'number')
      .sort((a, b) => b.power - a.power)
      .slice(0, 5);
    const topSpecial = moves
      .filter((m) => m.damage_class === 'special' && typeof m.power === 'number')
      .sort((a, b) => b.power - a.power)
      .slice(0, 5);
    const topPriority = moves
      .filter((m) => (m.priority ?? 0) > 0)
      .sort((a, b) => (b.priority || 0) - (a.priority || 0) || (b.power || 0) - (a.power || 0))
      .slice(0, 5);
    const keyStatus = moves
      .filter((m) => m.damage_class === 'status')
      .slice(0, 8);

    return {
      pokemonId: pokemon.id,
      displayName: pokemon.display_name,
      totalMoves: intelligence.moveCoverage.totalMoves,
      physicalCount: intelligence.moveCoverage.physicalCount,
      specialCount: intelligence.moveCoverage.specialCount,
      statusCount: intelligence.moveCoverage.statusCount,
      coverageTypes: intelligence.moveCoverage.coverageTypes,
      topPhysical,
      topSpecial,
      topPriority,
      keyStatus,
    };
  });

  // Competitive trade-off insights (never claims universal superiority from BST)
  const tradeOffInsights = profiles.map(({ pokemon, intelligence }) => {
    const advantages = [];
    const disadvantages = [];

    const speed = intelligence.stats.speed;
    const bst = intelligence.stats.base_stat_total;
    const minSpeed = Math.min(...profiles.map((p) => p.intelligence.stats.speed));
    const maxSpeed = Math.max(...profiles.map((p) => p.intelligence.stats.speed));

    if (profiles.length >= 2 && speed === maxSpeed && speed > minSpeed) {
      advantages.push(`Fastest in this group (${speed} Speed) — moves first in unboosted matchups.`);
    } else if (profiles.length >= 2 && speed === minSpeed && speed < maxSpeed) {
      disadvantages.push(`Slowest in this group (${speed} Speed) unless Trick Room or priority applies.`);
    }

    for (const { key, label } of STAT_CONFIG) {
      if (key === 'speed') continue;
      if (
        profiles.length >= 2 &&
        statLeaders[key].leaderIds.includes(pokemon.id) &&
        statLeaders[key].leaderIds.length < profiles.length
      ) {
        advantages.push(`Leads in ${label} (${intelligence.stats[key]}).`);
      }
    }

    if (intelligence.defensiveProfile.matchups.doubleWeaknesses.length > 0) {
      disadvantages.push(
        `Takes 4× damage from ${intelligence.defensiveProfile.matchups.doubleWeaknesses.join(', ')}.`
      );
    }
    if (intelligence.defensiveProfile.matchups.immunities.length > 0) {
      advantages.push(
        `Immune to ${intelligence.defensiveProfile.matchups.immunities.join(', ')}.`
      );
    }

    const hiddenAbilities = (pokemon.pokemon_abilities || [])
      .filter((a) => a.is_hidden)
      .map((a) => a.abilities?.display_name || a.abilities?.name);
    if (hiddenAbilities.length > 0) {
      advantages.push(`Hidden ability access: ${hiddenAbilities.join(', ')}.`);
    }

    if (
      profiles.length >= 2 &&
      statLeaders.base_stat_total.leaderIds.includes(pokemon.id) &&
      disadvantages.length > 0
    ) {
      advantages.push(
        `Highest raw BST (${bst}), though stat distribution, typing, and movepool still dictate matchup outcomes.`
      );
    }

    return {
      pokemonId: pokemon.id,
      displayName: pokemon.display_name,
      advantages,
      disadvantages,
    };
  });

  return {
    profiles,
    statLeaders,
    abilityFrequency,
    moveSummaries,
    tradeOffInsights,
  };
}
