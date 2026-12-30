import { ALL_TYPES, STAT_CONFIG } from '../data/pokemonMeta.js';
import {
  analyzePokemonBattleProfile,
  classifyStatusUtility,
} from './battleIntelligence.js';
import {
  calculateOffensiveCoverage,
  calculateTypeEffectiveness,
} from './typeEffectiveness.js';

function clamp(min, max, value) {
  return Math.max(min, Math.min(max, value));
}

/**
 * Analyze a drafted team (0–6 Pokémon) using actual PokéAPI stats, types,
 * abilities, and learnable moves from Supabase.
 */
export function analyzeTeam(ownedEntries = [], typeMatrix) {
  const entries = Array.isArray(ownedEntries) ? ownedEntries : [];
  const teamSize = entries.length;

  // Per-member intelligence profile
  const memberProfiles = entries.map((entry) => {
    const pokemon = entry.pokemon || entry;
    const intel = analyzePokemonBattleProfile(pokemon, typeMatrix);
    const rawMoves = (pokemon.pokemon_moves || []).map((m) => ({
      ...m,
      ...(m.moves || {}),
    }));
    const statusMoves = rawMoves.filter((m) => m.damage_class === 'status');
    const recoveryMoves = statusMoves.filter((m) =>
      classifyStatusUtility(m).includes('Recovery')
    );
    const fieldMoves = statusMoves.filter((m) =>
      classifyStatusUtility(m).includes('Field / Hazard Control')
    );
    const disruptionMoves = statusMoves.filter((m) =>
      classifyStatusUtility(m).includes('Status Disruption')
    );

    return {
      ownershipId: entry.id || null,
      purchasePrice: entry.purchase_price ?? 0,
      acquiredAt: entry.acquired_at || null,
      pokemon,
      intel,
      recoveryMoves,
      fieldMoves,
      disruptionMoves,
      hasRecovery: recoveryMoves.length > 0,
      hasFieldControl: fieldMoves.length > 0,
      hasStatusDisruption: disruptionMoves.length > 0,
      hasPriority: (intel?.speedProfile?.priorityMoveCount || 0) > 0,
    };
  });

  // ---------------------------------------------------------------------------
  // 1. Defensive Weakness & Resistance Matrix across all 18 attacking types
  // ---------------------------------------------------------------------------
  const defensiveMatrix = {};
  for (const atkType of ALL_TYPES) {
    defensiveMatrix[atkType] = {
      type: atkType,
      x4: 0,
      x2: 0,
      x1: 0,
      x0_5: 0,
      x0_25: 0,
      x0: 0,
      totalWeak: 0,
      totalResist: 0,
      netBalance: 0,
      weakMembers: [],
      doubleWeakMembers: [],
      resistMembers: [],
      immuneMembers: [],
    };
  }

  for (const mp of memberProfiles) {
    const mults = mp.intel?.defensiveProfile?.matchups?.multipliers || {};
    const name = mp.pokemon.display_name || mp.pokemon.name;
    for (const atkType of ALL_TYPES) {
      const m = mults[atkType] ?? 1;
      const bucket = defensiveMatrix[atkType];
      if (m === 0) {
        bucket.x0 += 1;
        bucket.totalResist += 1;
        bucket.immuneMembers.push(name);
      } else if (m >= 4) {
        bucket.x4 += 1;
        bucket.totalWeak += 1;
        bucket.weakMembers.push({ name, multiplier: m });
        bucket.doubleWeakMembers.push(name);
      } else if (m > 1) {
        bucket.x2 += 1;
        bucket.totalWeak += 1;
        bucket.weakMembers.push({ name, multiplier: m });
      } else if (m <= 0.25) {
        bucket.x0_25 += 1;
        bucket.totalResist += 1;
        bucket.resistMembers.push({ name, multiplier: m });
      } else if (m < 1) {
        bucket.x0_5 += 1;
        bucket.totalResist += 1;
        bucket.resistMembers.push({ name, multiplier: m });
      } else {
        bucket.x1 += 1;
      }
    }
  }

  for (const atkType of ALL_TYPES) {
    const b = defensiveMatrix[atkType];
    b.netBalance = b.totalResist - b.totalWeak;
  }

  const matrixList = ALL_TYPES.map((t) => defensiveMatrix[t]);

  const sharedWeaknesses = matrixList
    .filter((b) => b.totalWeak >= 2 || b.x4 > 0)
    .sort((a, b) => b.x4 * 2 + b.x2 - b.totalResist - (a.x4 * 2 + a.x2 - a.totalResist));

  const dangerousWeaknesses = matrixList
    .filter((b) => b.x4 > 0 || (b.totalWeak >= 2 && b.totalWeak > b.totalResist))
    .sort((a, b) => b.x4 * 2 + b.totalWeak - b.totalResist - (a.x4 * 2 + a.totalWeak - a.totalResist));

  const strongDefensiveTypes = matrixList
    .filter((b) => b.totalResist >= 2 && b.totalWeak === 0)
    .sort((a, b) => b.totalResist + b.x0 - (a.totalResist + a.x0));

  const sharedResistances = matrixList
    .filter((b) => b.totalResist >= 2)
    .sort((a, b) => b.totalResist - a.totalResist);

  const immunities = matrixList
    .filter((b) => b.x0 > 0)
    .sort((a, b) => b.x0 - a.x0);

  const doubleWeaknesses = matrixList
    .filter((b) => b.x4 > 0)
    .sort((a, b) => b.x4 - a.x4);

  // ---------------------------------------------------------------------------
  // 2. Offensive Type Coverage (STAB + Full Damaging Movepool)
  // ---------------------------------------------------------------------------
  const typeDistribution = {};
  for (const t of ALL_TYPES) typeDistribution[t] = 0;

  const offensiveByTarget = {};
  for (const defType of ALL_TYPES) {
    offensiveByTarget[defType] = {
      type: defType,
      stabHitCount: 0,
      movepoolHitCount: 0,
      stabPokemon: [],
      movepoolPokemon: [],
    };
  }

  for (const mp of memberProfiles) {
    const p = mp.pokemon;
    const stabTypes = [p.primary_type, p.secondary_type].filter(Boolean);
    for (const st of stabTypes) {
      if (typeDistribution[st] !== undefined) typeDistribution[st] += 1;
    }

    const stabCov = calculateOffensiveCoverage(stabTypes, typeMatrix);
    const moveCovTypes =
      mp.intel?.moveCoverage?.coverageTypes?.length > 0
        ? mp.intel.moveCoverage.coverageTypes
        : stabTypes;
    const moveCov = calculateOffensiveCoverage(moveCovTypes, typeMatrix);

    for (const defType of stabCov.superEffectiveAgainst) {
      if (offensiveByTarget[defType]) {
        offensiveByTarget[defType].stabHitCount += 1;
        offensiveByTarget[defType].stabPokemon.push(p.display_name);
      }
    }
    for (const defType of moveCov.superEffectiveAgainst) {
      if (offensiveByTarget[defType]) {
        offensiveByTarget[defType].movepoolHitCount += 1;
        offensiveByTarget[defType].movepoolPokemon.push(p.display_name);
      }
    }
  }

  const offensiveList = ALL_TYPES.map((t) => offensiveByTarget[t]);
  const stabCoveredTypes = offensiveList.filter((o) => o.stabHitCount > 0).map((o) => o.type);
  const movepoolCoveredTypes = offensiveList
    .filter((o) => o.movepoolHitCount > 0)
    .map((o) => o.type);
  const missingStabCoverage = offensiveList
    .filter((o) => o.stabHitCount === 0)
    .map((o) => o.type);
  const missingMovepoolCoverage = offensiveList
    .filter((o) => o.movepoolHitCount === 0)
    .map((o) => o.type);

  // ---------------------------------------------------------------------------
  // 3. Statistical Balance
  // ---------------------------------------------------------------------------
  const totals = {
    hp: 0,
    attack: 0,
    defense: 0,
    special_attack: 0,
    special_defense: 0,
    speed: 0,
    base_stat_total: 0,
  };

  for (const mp of memberProfiles) {
    const st = mp.intel?.stats || {};
    totals.hp += st.hp ?? 0;
    totals.attack += st.attack ?? 0;
    totals.defense += st.defense ?? 0;
    totals.special_attack += st.special_attack ?? 0;
    totals.special_defense += st.special_defense ?? 0;
    totals.speed += st.speed ?? 0;
    totals.base_stat_total += st.base_stat_total ?? 0;
  }

  const averages = {};
  for (const key of Object.keys(totals)) {
    averages[key] = teamSize > 0 ? Number((totals[key] / teamSize).toFixed(1)) : 0;
  }

  const atkDiff = totals.attack - totals.special_attack;
  let attackBalanceLabel = 'No Attackers Yet';
  if (teamSize > 0) {
    if (Math.abs(atkDiff) <= teamSize * 12) attackBalanceLabel = 'Balanced Physical & Special';
    else if (atkDiff > 0) attackBalanceLabel = 'Physical-Leaning';
    else attackBalanceLabel = 'Special-Leaning';
  }

  const speedLadder = memberProfiles
    .map((mp) => ({
      pokemonId: mp.pokemon.id,
      displayName: mp.pokemon.display_name,
      speed: mp.intel?.stats?.speed ?? 0,
    }))
    .sort((a, b) => b.speed - a.speed);

  const speedDistribution = {
    ladder: speedLadder,
    fastest: speedLadder[0] || null,
    slowest: speedLadder[speedLadder.length - 1] || null,
    averageSpeed: averages.speed,
    brackets: {
      eliteFast: speedLadder.filter((s) => s.speed >= 110).length,
      fast: speedLadder.filter((s) => s.speed >= 90 && s.speed < 110).length,
      midSpeed: speedLadder.filter((s) => s.speed >= 65 && s.speed < 90).length,
      slow: speedLadder.filter((s) => s.speed < 65).length,
    },
  };

  // ---------------------------------------------------------------------------
  // 4. Team Composition (from actual stats, abilities, and learnable moves)
  // ---------------------------------------------------------------------------
  const physicalAttackers = memberProfiles.filter((mp) => {
    const s = mp.intel.stats;
    return s.attack >= 100 || (s.attack >= s.special_attack + 15 && s.attack >= 85);
  });
  const specialAttackers = memberProfiles.filter((mp) => {
    const s = mp.intel.stats;
    return s.special_attack >= 100 || (s.special_attack >= s.attack + 15 && s.special_attack >= 85);
  });
  const defensivePokemon = memberProfiles.filter((mp) => {
    const s = mp.intel.stats;
    const avgBulk = (s.hp * s.defense + s.hp * s.special_defense) / 2;
    return avgBulk >= 8500 || s.defense >= 100 || s.special_defense >= 100;
  });
  const fastPokemon = memberProfiles.filter((mp) => mp.intel.stats.speed >= 95);
  const supportPokemon = memberProfiles.filter(
    (mp) =>
      mp.intel.moveCoverage.statusCount >= 12 ||
      mp.hasRecovery ||
      mp.hasFieldControl ||
      mp.hasStatusDisruption
  );
  const recoveryUsers = memberProfiles.filter((mp) => mp.hasRecovery);
  const priorityUsers = memberProfiles.filter((mp) => mp.hasPriority);
  const fieldControlUsers = memberProfiles.filter((mp) => mp.hasFieldControl);
  const statusDisruptionUsers = memberProfiles.filter((mp) => mp.hasStatusDisruption);

  const abilityMap = new Map();
  for (const mp of memberProfiles) {
    for (const abEntry of mp.pokemon.pokemon_abilities || []) {
      const ab = abEntry.abilities || abEntry;
      if (!ab?.name) continue;
      if (!abilityMap.has(ab.name)) {
        abilityMap.set(ab.name, {
          name: ab.name,
          displayName: ab.display_name || ab.name,
          shortEffect: ab.short_effect || ab.flavor_text || null,
          bearers: [],
        });
      }
      abilityMap.get(ab.name).bearers.push({
        pokemonName: mp.pokemon.display_name,
        isHidden: Boolean(abEntry.is_hidden),
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 5. Transparent Team Intelligence Report (Separate Category Ratings)
  // ---------------------------------------------------------------------------
  const coveredDefensiveCount = matrixList.filter((b) => b.totalResist > 0).length;
  const totalImmunitiesCount = immunities.length;
  const severeWeaknessCount = dangerousWeaknesses.length;

  const defensiveRating =
    teamSize === 0
      ? 0
      : clamp(
          0,
          100,
          Math.round(
            (coveredDefensiveCount / 18) * 65 +
              totalImmunitiesCount * 6 -
              severeWeaknessCount * 12
          )
        );

  const dualThreatBonus = physicalAttackers.length > 0 && specialAttackers.length > 0 ? 10 : 0;
  const offensiveRating =
    teamSize === 0
      ? 0
      : clamp(
          0,
          100,
          Math.round(
            (stabCoveredTypes.length / 18) * 55 +
              (movepoolCoveredTypes.length / 18) * 35 +
              dualThreatBonus
          )
        );

  const speedRating =
    teamSize === 0
      ? 0
      : clamp(
          0,
          100,
          Math.round(
            Math.min(70, (averages.speed / 120) * 70) +
              Math.min(30, priorityUsers.length * 10)
          )
        );

  const utilityRating =
    teamSize === 0
      ? 0
      : clamp(
          0,
          100,
          Math.round(
            Math.min(40, recoveryUsers.length * 20) +
              Math.min(30, fieldControlUsers.length * 15) +
              Math.min(30, statusDisruptionUsers.length * 12)
          )
        );

  const strengths = [];
  const gaps = [];

  if (teamSize === 0) {
    gaps.push('No Pokémon drafted yet. Win Pokémon in the live auction to populate team analytics.');
  } else {
    if (strongDefensiveTypes.length > 0) {
      strengths.push(
        `Strong defensive coverage against ${strongDefensiveTypes.slice(0, 5).map((t) => t.type).join(', ')}.`
      );
    }
    if (totalImmunitiesCount > 0) {
      strengths.push(
        `Team carries ${totalImmunitiesCount} type immunity(${immunities.map((i) => i.type).join(', ')}).`
      );
    }
    if (physicalAttackers.length > 0 && specialAttackers.length > 0) {
      strengths.push(
        `Balanced offensive threats (${physicalAttackers.length} physical, ${specialAttackers.length} special).`
      );
    }
    if (movepoolCoveredTypes.length >= 14) {
      strengths.push(
        `Broad damaging move coverage hitting ${movepoolCoveredTypes.length}/18 types super-effectively.`
      );
    }
    if (priorityUsers.length > 0) {
      strengths.push(
        `${priorityUsers.length} Pokémon provide priority move pressure.`
      );
    }
    if (recoveryUsers.length > 0) {
      strengths.push(
        `${recoveryUsers.length} Pokémon have healing/recovery move access.`
      );
    }

    if (dangerousWeaknesses.length > 0) {
      gaps.push(
        `Shared defensive vulnerability to ${dangerousWeaknesses.slice(0, 4).map((w) => `${w.type} (${w.totalWeak} weak)`).join(', ')}.`
      );
    }
    if (missingMovepoolCoverage.length > 0) {
      gaps.push(
        `No super-effective damaging coverage found against ${missingMovepoolCoverage.join(', ')}.`
      );
    } else if (missingStabCoverage.length > 0) {
      gaps.push(
        `No STAB super-effective coverage against ${missingStabCoverage.slice(0, 5).join(', ')}.`
      );
    }
    if (teamSize >= 3 && physicalAttackers.length === 0) {
      gaps.push('No dedicated physical attacker detected (consider mixed or physical wallbreakers).');
    }
    if (teamSize >= 3 && specialAttackers.length === 0) {
      gaps.push('No dedicated special attacker detected.');
    }
    if (teamSize >= 3 && priorityUsers.length === 0) {
      gaps.push('No priority moves detected across current team movepools.');
    }
    if (teamSize < 6) {
      gaps.push(`${6 - teamSize} open roster slot(s) remaining to address team gaps.`);
    }
  }

  return {
    teamSize,
    maxSlots: 6,
    remainingSlots: Math.max(0, 6 - teamSize),
    totalSpent: entries.reduce((acc, e) => acc + (e.purchase_price ?? 0), 0),
    memberProfiles,
    defensiveMatrix,
    defensiveList: matrixList,
    sharedWeaknesses,
    dangerousWeaknesses,
    strongDefensiveTypes,
    sharedResistances,
    immunities,
    doubleWeaknesses,
    offensiveCoverage: {
      typeDistribution,
      byTarget: offensiveByTarget,
      list: offensiveList,
      stabCoveredTypes,
      movepoolCoveredTypes,
      missingStabCoverage,
      missingMovepoolCoverage,
    },
    statsSummary: {
      totals,
      averages,
      attackBalanceLabel,
      speedDistribution,
    },
    composition: {
      physicalAttackers: physicalAttackers.map((m) => m.pokemon.display_name),
      specialAttackers: specialAttackers.map((m) => m.pokemon.display_name),
      defensivePokemon: defensivePokemon.map((m) => m.pokemon.display_name),
      fastPokemon: fastPokemon.map((m) => m.pokemon.display_name),
      supportPokemon: supportPokemon.map((m) => m.pokemon.display_name),
      recoveryUsers: recoveryUsers.map((m) => m.pokemon.display_name),
      priorityUsers: priorityUsers.map((m) => m.pokemon.display_name),
      fieldControlUsers: fieldControlUsers.map((m) => m.pokemon.display_name),
      statusDisruptionUsers: statusDisruptionUsers.map((m) => m.pokemon.display_name),
      abilities: Array.from(abilityMap.values()),
    },
    intelligenceReport: {
      disclaimer:
        'Estimated analytical category metrics derived from team stats, PokéAPI type relations, and learnable moves — separate from official Pokémon statistics and not an absolute match predictor.',
      categories: [
        {
          id: 'defensive_synergy',
          label: 'Defensive Synergy',
          score: defensiveRating,
          formula:
            'clamp(0, 100, round((resistedTypes / 18) * 65 + (immunityTypes * 6) - (sharedWeakTypes * 12)))',
          metrics: {
            resistedTypes: coveredDefensiveCount,
            immunityTypes: totalImmunitiesCount,
            sharedWeakTypes: severeWeaknessCount,
          },
        },
        {
          id: 'offensive_coverage',
          label: 'Offensive Coverage',
          score: offensiveRating,
          formula:
            'clamp(0, 100, round((stabCovered / 18) * 55 + (movepoolCovered / 18) * 35 + dualThreatBonus))',
          metrics: {
            stabCovered: stabCoveredTypes.length,
            movepoolCovered: movepoolCoveredTypes.length,
            dualThreatBonus,
          },
        },
        {
          id: 'speed_tempo',
          label: 'Speed & Tempo',
          score: speedRating,
          formula:
            'clamp(0, 100, round(min(70, (avgSpeed / 120) * 70) + min(30, priorityUsers * 10)))',
          metrics: {
            avgSpeed: averages.speed,
            priorityUsers: priorityUsers.length,
          },
        },
        {
          id: 'utility_sustain',
          label: 'Utility & Sustain',
          score: utilityRating,
          formula:
            'clamp(0, 100, round(min(40, recoveryUsers * 20) + min(30, fieldControlUsers * 15) + min(30, statusUsers * 12)))',
          metrics: {
            recoveryUsers: recoveryUsers.length,
            fieldControlUsers: fieldControlUsers.length,
            statusUsers: statusDisruptionUsers.length,
          },
        },
      ],
      strengths,
      gaps,
    },
  };
}

/**
 * Compare two drafted teams from the same room across stats, coverage,
 * weaknesses, speed, composition, abilities, and move utility.
 * Never declares a universal winner solely from total base stats.
 */
export function compareTeams(teamAEntries = [], teamBEntries = [], typeMatrix) {
  const teamA = analyzeTeam(teamAEntries, typeMatrix);
  const teamB = analyzeTeam(teamBEntries, typeMatrix);

  const statComparisons = [...STAT_CONFIG, { key: 'base_stat_total', label: 'BST' }].map(
    ({ key, label }) => {
      const totalA = teamA.statsSummary.totals[key] ?? 0;
      const totalB = teamB.statsSummary.totals[key] ?? 0;
      const avgA = teamA.statsSummary.averages[key] ?? 0;
      const avgB = teamB.statsSummary.averages[key] ?? 0;
      return {
        key,
        label,
        totalA,
        totalB,
        avgA,
        avgB,
        totalLeader: totalA === totalB ? 'tie' : totalA > totalB ? 'A' : 'B',
        avgLeader: avgA === avgB ? 'tie' : avgA > avgB ? 'A' : 'B',
      };
    }
  );

  // Coverage advantages each team holds over the other
  const aCovSet = new Set(teamA.offensiveCoverage.movepoolCoveredTypes);
  const bCovSet = new Set(teamB.offensiveCoverage.movepoolCoveredTypes);
  const uniqueCoverageA = ALL_TYPES.filter((t) => aCovSet.has(t) && !bCovSet.has(t));
  const uniqueCoverageB = ALL_TYPES.filter((t) => bCovSet.has(t) && !aCovSet.has(t));

  // Trade-off bullets for both teams
  const tradeOffs = {
    teamAAdvantages: [],
    teamBAdvantages: [],
    notes: [
      'Higher total or average base stats do not guarantee a matchup advantage — speed tiers, shared weaknesses, immunities, and utility moves heavily shape real games.',
    ],
  };

  if (teamA.statsSummary.averages.speed > teamB.statsSummary.averages.speed) {
    tradeOffs.teamAAdvantages.push(
      `Higher average Speed (${teamA.statsSummary.averages.speed} vs ${teamB.statsSummary.averages.speed}).`
    );
  } else if (teamB.statsSummary.averages.speed > teamA.statsSummary.averages.speed) {
    tradeOffs.teamBAdvantages.push(
      `Higher average Speed (${teamB.statsSummary.averages.speed} vs ${teamA.statsSummary.averages.speed}).`
    );
  }

  if (teamA.dangerousWeaknesses.length < teamB.dangerousWeaknesses.length) {
    tradeOffs.teamAAdvantages.push(
      `Fewer dangerous shared weaknesses (${teamA.dangerousWeaknesses.length} vs ${teamB.dangerousWeaknesses.length}).`
    );
  } else if (teamB.dangerousWeaknesses.length < teamA.dangerousWeaknesses.length) {
    tradeOffs.teamBAdvantages.push(
      `Fewer dangerous shared weaknesses (${teamB.dangerousWeaknesses.length} vs ${teamA.dangerousWeaknesses.length}).`
    );
  }

  if (uniqueCoverageA.length > 0) {
    tradeOffs.teamAAdvantages.push(
      `Hits ${uniqueCoverageA.join(', ')} super-effectively while Team B lacks coverage there.`
    );
  }
  if (uniqueCoverageB.length > 0) {
    tradeOffs.teamBAdvantages.push(
      `Hits ${uniqueCoverageB.join(', ')} super-effectively while Team A lacks coverage there.`
    );
  }

  if (teamA.composition.priorityUsers.length > teamB.composition.priorityUsers.length) {
    tradeOffs.teamAAdvantages.push(
      `More priority attackers (${teamA.composition.priorityUsers.length} vs ${teamB.composition.priorityUsers.length}).`
    );
  } else if (teamB.composition.priorityUsers.length > teamA.composition.priorityUsers.length) {
    tradeOffs.teamBAdvantages.push(
      `More priority attackers (${teamB.composition.priorityUsers.length} vs ${teamA.composition.priorityUsers.length}).`
    );
  }

  if (teamA.composition.recoveryUsers.length > teamB.composition.recoveryUsers.length) {
    tradeOffs.teamAAdvantages.push(
      `More recovery move users (${teamA.composition.recoveryUsers.length} vs ${teamB.composition.recoveryUsers.length}).`
    );
  } else if (teamB.composition.recoveryUsers.length > teamA.composition.recoveryUsers.length) {
    tradeOffs.teamBAdvantages.push(
      `More recovery move users (${teamB.composition.recoveryUsers.length} vs ${teamA.composition.recoveryUsers.length}).`
    );
  }

  return {
    teamA,
    teamB,
    statComparisons,
    uniqueCoverageA,
    uniqueCoverageB,
    tradeOffs,
  };
}
