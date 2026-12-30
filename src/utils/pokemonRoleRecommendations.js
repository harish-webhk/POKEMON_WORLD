import { SUPPORTED_ABILITIES } from '../battle/battleAbilityResolver.js';

export const BATTLE_MECHANIC_ROLES = [
  {
    id: 'hp',
    label: 'HP',
    category: 'stat',
    statKey: 'hp',
    description: 'Pokémon health and survivability.',
  },
  {
    id: 'attack',
    label: 'Attack',
    category: 'stat',
    statKey: 'attack',
    description: 'Physical move damage potential.',
  },
  {
    id: 'defense',
    label: 'Defense',
    category: 'stat',
    statKey: 'defense',
    description: 'Physical damage reduction.',
  },
  {
    id: 'special_attack',
    label: 'Special Attack',
    category: 'stat',
    statKey: 'special_attack',
    description: 'Special move damage potential.',
  },
  {
    id: 'special_defense',
    label: 'Special Defense',
    category: 'stat',
    statKey: 'special_defense',
    description: 'Special damage reduction.',
  },
  {
    id: 'speed',
    label: 'Speed',
    category: 'stat',
    statKey: 'speed',
    description: 'Determines turn order and speed advantage.',
  },
  {
    id: 'accuracy',
    label: 'Accuracy',
    category: 'rule',
    description: 'Determines the likelihood of moves hitting.',
  },
  {
    id: 'critical_hit',
    label: 'Critical Hit',
    category: 'rule',
    description: 'Represents critical-hit potential and bonus damage.',
  },
  {
    id: 'type_advantage',
    label: 'Type Advantage',
    category: 'attribute',
    description: 'Represents type effectiveness and matchup advantages.',
  },
  {
    id: 'ability',
    label: 'Ability',
    category: 'attribute',
    description: "Represents the strategic value of a Pokémon's passive ability.",
  },
  {
    id: 'support',
    label: 'Support',
    category: 'calculated',
    description: 'Team assistance, healing, status management, and utility.',
  },
  {
    id: 'tank',
    label: 'Tank',
    category: 'calculated',
    description: 'Durability, defensive capabilities, and damage absorption.',
  },
  {
    id: 'iq',
    label: 'IQ',
    category: 'calculated',
    description: 'Strategic intelligence, versatility, type coverage, and tactical value.',
  },
];

export const DEFAULT_ROLE_PRIORITY = [
  'hp',
  'attack',
  'defense',
  'speed',
  'type_advantage',
  'support',
  'special_attack',
  'special_defense',
  'ability',
  'tank',
  'iq',
  'critical_hit',
  'accuracy',
];

export const DEFAULT_ROLE_IDS = DEFAULT_ROLE_PRIORITY.slice(0, 6);

const ROLE_MAP = new Map(BATTLE_MECHANIC_ROLES.map((r) => [r.id, r]));
const ROLE_LABEL_MAP = new Map(
  BATTLE_MECHANIC_ROLES.map((r) => [r.label.toLowerCase(), r])
);

const HIGH_CRIT_MOVES = new Set([
  'stone-edge',
  'slash',
  'night-slash',
  'cross-chop',
  'shadow-claw',
  'leaf-blade',
  'psycho-cut',
  'drill-run',
  'air-cutter',
  'crabhammer',
  'karate-chop',
  'razor-leaf',
  'aqua-cutter',
  'flower-trick',
  'wicked-blow',
  'surging-strikes',
  'frost-breath',
  'storm-throw',
  'focus-energy',
  'blaze-kick',
  'sky-attack',
  'attack-order',
  'spacial-rend',
]);

const RECOVERY_UTILITY_MOVES = new Set([
  'recover',
  'roost',
  'wish',
  'soft-boiled',
  'moonlight',
  'synthesis',
  'morning-sun',
  'milk-drink',
  'slack-off',
  'shore-up',
  'heal-bell',
  'aromatherapy',
  'helping-hand',
  'heal-pulse',
  'life-dew',
  'protect',
  'detect',
  'substitute',
]);

const STATUS_DISRUPTION_MOVES = new Set([
  'toxic',
  'will-o-wisp',
  'thunder-wave',
  'sleep-powder',
  'spore',
  'glare',
  'nuzzle',
  'yawn',
  'hypnosis',
  'stun-spore',
  'taunt',
  'encore',
  'disable',
  'light-screen',
  'reflect',
  'aurora-veil',
  'tailwind',
  'trick-room',
  'stealth-rock',
  'spikes',
  'toxic-spikes',
  'sticky-web',
  'defog',
  'rapid-spin',
  'haze',
  'u-turn',
  'volt-switch',
  'flip-turn',
  'parting-shot',
]);

const STRATEGIC_ABILITY_TIERS = {
  'compound-eyes': { bonus: 22, label: 'Accuracy +30% Rule' },
  'no-guard': { bonus: 28, label: 'Guaranteed Hit Rule' },
  'victory-star': { bonus: 14, label: 'Accuracy +10% Rule' },
  'keen-eye': { bonus: 10, label: 'Accuracy Protection' },
  'hustle': { bonus: -12, label: 'Accuracy -20% Tradeoff' },
  'super-luck': { bonus: 28, label: 'Crit Stage +1' },
  'sniper': { bonus: 24, label: '2.25× Crit Damage' },
  'merciless': { bonus: 20, label: 'Auto-Crit vs Poisoned' },
  'battle-armor': { bonus: 12, label: 'Crit Shield' },
  'shell-armor': { bonus: 12, label: 'Crit Shield' },
  'regenerator': { bonus: 32, roleHint: 'support' },
  'prankster': { bonus: 34, roleHint: 'support' },
  'natural-cure': { bonus: 24, roleHint: 'support' },
  'healer': { bonus: 20, roleHint: 'support' },
  'friend-guard': { bonus: 26, roleHint: 'support' },
  'intimidate': { bonus: 36, roleHint: 'tank' },
  'multiscale': { bonus: 34, roleHint: 'tank' },
  'sturdy': { bonus: 28, roleHint: 'tank' },
  'thick-fat': { bonus: 26, roleHint: 'tank' },
  'filter': { bonus: 26, roleHint: 'tank' },
  'solid-rock': { bonus: 26, roleHint: 'tank' },
  'unaware': { bonus: 32, roleHint: 'tank' },
  'magic-guard': { bonus: 34, roleHint: 'iq' },
  'protean': { bonus: 34, roleHint: 'iq' },
  'libero': { bonus: 34, roleHint: 'iq' },
  'adaptability': { bonus: 30, roleHint: 'iq' },
  'trace': { bonus: 24, roleHint: 'iq' },
  'levitate': { bonus: 30, roleHint: 'type_advantage' },
  'water-absorb': { bonus: 26, roleHint: 'type_advantage' },
  'volt-absorb': { bonus: 26, roleHint: 'type_advantage' },
  'flash-fire': { bonus: 26, roleHint: 'type_advantage' },
  'sap-sipper': { bonus: 24, roleHint: 'type_advantage' },
};

export function resolveRoleDefinition(idOrLabel) {
  if (!idOrLabel) return null;
  const raw = String(idOrLabel).trim().toLowerCase();
  if (ROLE_MAP.has(raw)) return ROLE_MAP.get(raw);
  if (ROLE_LABEL_MAP.has(raw)) return ROLE_LABEL_MAP.get(raw);
  const normalizedKey = raw.replace(/\s+/g, '_');
  if (ROLE_MAP.has(normalizedKey)) return ROLE_MAP.get(normalizedKey);
  return null;
}

export function getRoleById(idOrLabel) {
  return resolveRoleDefinition(idOrLabel);
}

export function getRoleLabel(idOrLabel, fallbackSlotNum = null) {
  const found = resolveRoleDefinition(idOrLabel);
  if (found) return found.label;
  if (fallbackSlotNum != null) return `Slot ${fallbackSlotNum}`;
  return String(idOrLabel || 'Role');
}

export function getDefaultRolesForTeamSize(teamSize = 6) {
  const safeSize = Math.max(1, Math.min(BATTLE_MECHANIC_ROLES.length, Number(teamSize) || 6));
  return DEFAULT_ROLE_PRIORITY.slice(0, safeSize);
}

export function normalizeSelectedRoles(rawRoles, fallbackTeamSize = 6) {
  if (!Array.isArray(rawRoles) || rawRoles.length === 0) {
    return getDefaultRolesForTeamSize(fallbackTeamSize);
  }
  const seen = new Set();
  const valid = [];
  for (const item of rawRoles) {
    const def = resolveRoleDefinition(item);
    if (def && !seen.has(def.id)) {
      seen.add(def.id);
      valid.push(def.id);
    }
  }
  if (valid.length === 0) {
    return getDefaultRolesForTeamSize(fallbackTeamSize);
  }
  return valid;
}

export function validateRoleConfiguration({ selectedRoles, teamSize = 6 } = {}) {
  const errors = [];
  const safeTeamSize = Number(teamSize);

  if (!Array.isArray(selectedRoles)) {
    errors.push('Role configuration must be a list of Battle-Mechanic Roles.');
    return { valid: false, errors, selectedRoles: [], roleCount: 0 };
  }

  const seen = new Set();
  const clean = [];
  for (const item of selectedRoles) {
    const def = resolveRoleDefinition(item);
    if (!def) {
      errors.push(`Unknown role "${String(item)}" is not a supported Battle-Mechanic Role.`);
      continue;
    }
    if (seen.has(def.id)) {
      errors.push(`Duplicate role "${def.label}" is not permitted in the same lineup.`);
      continue;
    }
    seen.add(def.id);
    clean.push(def.id);
  }

  if (clean.length < 1) {
    errors.push('Select at least 1 Battle-Mechanic Role before starting the match.');
  }

  if (!Number.isInteger(safeTeamSize) || safeTeamSize < 1 || safeTeamSize > BATTLE_MECHANIC_ROLES.length) {
    errors.push(
      `Team size must be a whole number between 1 and ${BATTLE_MECHANIC_ROLES.length} slots.`
    );
  } else if (clean.length > 0 && safeTeamSize > clean.length) {
    const missingCount = safeTeamSize - clean.length;
    errors.push(
      `Team size (${safeTeamSize} slots) exceeds the ${clean.length} enabled role${clean.length === 1 ? '' : 's'}. Enable ${missingCount} more role${missingCount === 1 ? '' : 's'} or reduce Team Size to ${clean.length}.`
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    selectedRoles: clean,
    activeSlotRoles:
      Number.isInteger(safeTeamSize) && safeTeamSize > 0 ? clean.slice(0, safeTeamSize) : [],
    roleCount: clean.length,
    maxTeamSize: clean.length,
  };
}

function stat(pokemon, key) {
  const stats = pokemon?.pokemon_stats || pokemon?.base_stats || {};
  return Number(stats[key] ?? 0);
}

function extractMoveEntries(pokemon) {
  return (pokemon?.pokemon_moves || pokemon?.moves || [])
    .map((entry) => entry?.moves || entry)
    .filter((mv) => mv && (mv.name || mv.display_name));
}

function extractAbilities(pokemon) {
  const rows = pokemon?.pokemon_abilities || [];
  const parsed = rows
    .map((entry) => ({
      name: String(entry?.abilities?.name || entry?.name || '').toLowerCase(),
      displayName: entry?.abilities?.display_name || entry?.display_name || entry?.name || '',
      isHidden: Boolean(entry?.is_hidden),
    }))
    .filter((a) => a.name);

  if (parsed.length === 0 && (pokemon?.ability_name || pokemon?.ability_display_name)) {
    parsed.push({
      name: String(pokemon.ability_name || pokemon.ability_display_name).toLowerCase(),
      displayName: pokemon.ability_display_name || pokemon.ability_name,
      isHidden: false,
    });
  }
  return parsed;
}

function evaluateTypeAdvantage(pokemon, typeMatrix = null) {
  const types = [pokemon?.primary_type, pokemon?.secondary_type]
    .filter(Boolean)
    .map((t) => String(t).toLowerCase());
  if (types.length === 0) {
    return { score: 0, displayMetric: 'Unknown Typing', basisLabel: 'No Pokédex Type Data' };
  }

  const matrix = typeMatrix?.matrix instanceof Map ? typeMatrix.matrix : null;
  if (!matrix || matrix.size === 0) {
    // Dual-type breadth + defensive archetype heuristic when type matrix isn't passed
    const dualBonus = types.length > 1 ? 18 : 6;
    const score = 70 + dualBonus;
    return {
      score,
      displayMetric: types.map((t) => t.toUpperCase()).join(' / '),
      basisLabel: 'Pokédex Typing Profile',
    };
  }

  const allTypes = Array.from(matrix.keys());
  let strongOffense = 0;
  let resistances = 0;
  let immunities = 0;
  let weaknesses = 0;
  let quadWeaknesses = 0;

  for (const defender of allTypes) {
    let bestMult = 0;
    for (const atk of types) {
      const m = matrix.get(atk)?.get(defender) ?? 1;
      if (m > bestMult) bestMult = m;
    }
    if (bestMult >= 2) strongOffense += 1;
  }

  for (const attacker of allTypes) {
    const row = matrix.get(attacker);
    let defMult = 1;
    for (const def of types) {
      defMult *= row?.get(def) ?? 1;
    }
    if (defMult === 0) immunities += 1;
    else if (defMult < 1) resistances += 1;
    else if (defMult >= 4) quadWeaknesses += 1;
    else if (defMult > 1) weaknesses += 1;
  }

  const netScore = Math.max(
    10,
    Math.round(60 + strongOffense * 4 + resistances * 4 + immunities * 10 - weaknesses * 5 - quadWeaknesses * 12)
  );
  return {
    score: netScore,
    displayMetric: `${strongOffense} SE · ${resistances + immunities} Res`,
    basisLabel: 'Type Matrix Net Edge',
  };
}

/**
 * Computes transparent real-data assessment for one Battle-Mechanic Role.
 * Distinguishes official Pokédex stats, move/rule-derived assessments, and calculated role scores.
 */
export function assessPokemonForRole(pokemon, roleId, { typeMatrix = null } = {}) {
  const def = resolveRoleDefinition(roleId);
  if (!def || !pokemon) {
    return {
      roleId: def?.id || String(roleId || ''),
      label: def?.label || String(roleId || 'Role'),
      category: def?.category || 'stat',
      score: 0,
      normalizedScore: 0,
      displayMetric: '—',
      basisLabel: 'No Data',
      isCalculated: false,
    };
  }

  // 1–6: Official Pokédex Base Stats
  if (def.category === 'stat' && def.statKey) {
    const val = stat(pokemon, def.statKey);
    return {
      roleId: def.id,
      label: def.label,
      category: 'stat',
      score: val,
      normalizedScore: Math.min(180, val),
      displayMetric: `${def.label} ${val}`,
      basisLabel: 'Official Stat',
      isCalculated: false,
    };
  }

  const abilities = extractAbilities(pokemon);
  const moves = extractMoveEntries(pokemon);
  const hp = stat(pokemon, 'hp');
  const atk = stat(pokemon, 'attack');
  const defStat = stat(pokemon, 'defense');
  const spa = stat(pokemon, 'special_attack');
  const spd = stat(pokemon, 'special_defense');
  const spe = stat(pokemon, 'speed');

  // 7: Accuracy (Move-level data + explicit Ability accuracy rule)
  if (def.id === 'accuracy') {
    const accMoves = moves.filter((m) => Number(m.accuracy) > 0);
    const hasCompound = abilities.some((a) => a.name === 'compound-eyes');
    const hasNoGuard = abilities.some((a) => a.name === 'no-guard');
    const hasVictory = abilities.some((a) => a.name === 'victory-star');
    const hasHustle = abilities.some((a) => a.name === 'hustle');

    if (accMoves.length > 0) {
      const avgRaw =
        accMoves.reduce((sum, m) => sum + Math.min(100, Number(m.accuracy)), 0) / accMoves.length;
      const adjusted = hasNoGuard
        ? 100
        : Math.max(55, Math.min(100, avgRaw * (hasCompound ? 1.3 : hasVictory ? 1.1 : hasHustle ? 0.8 : 1)));
      const score = Math.round(adjusted);
      return {
        roleId: 'accuracy',
        label: def.label,
        category: 'rule',
        score,
        normalizedScore: Math.round(score * 1.1),
        displayMetric: `Moves ${Math.round(adjusted)}% (${accMoves.length})`,
        basisLabel: hasNoGuard ? 'No Guard 100% Rule' : 'Move Accuracy Rule',
        isCalculated: true,
      };
    }

    const ruleBaseline = hasNoGuard ? 100 : hasCompound ? 98 : hasVictory ? 94 : hasHustle ? 76 : 88;
    return {
      roleId: 'accuracy',
      label: def.label,
      category: 'rule',
      score: ruleBaseline,
      normalizedScore: Math.round(ruleBaseline * 1.05),
      displayMetric: `Rule ${ruleBaseline}%`,
      basisLabel: 'Move Reliability Rule',
      isCalculated: true,
    };
  }

  // 8: Critical Hit (Real high-crit moves + crit abilities + speed affinity rule)
  if (def.id === 'critical_hit') {
    const critMoves = moves.filter(
      (m) =>
        HIGH_CRIT_MOVES.has(String(m.name || '').toLowerCase()) ||
        String(m.short_effect || '').toLowerCase().includes('critical hit')
    );
    const hasSuperLuck = abilities.some((a) => a.name === 'super-luck');
    const hasSniper = abilities.some((a) => a.name === 'sniper');
    const hasMerciless = abilities.some((a) => a.name === 'merciless');
    const abilityCritBonus = (hasSuperLuck ? 35 : 0) + (hasSniper ? 28 : 0) + (hasMerciless ? 24 : 0);
    const moveCritBonus = Math.min(45, critMoves.length * 16);
    const speedAffinity = Math.min(25, Math.round(spe * 0.18));
    const score = Math.round(45 + abilityCritBonus + moveCritBonus + speedAffinity);

    return {
      roleId: 'critical_hit',
      label: def.label,
      category: 'rule',
      score,
      normalizedScore: Math.min(165, score),
      displayMetric:
        critMoves.length > 0
          ? `${critMoves.length} Crit Move${critMoves.length > 1 ? 's' : ''}`
          : hasSuperLuck
            ? 'Super Luck Rule'
            : hasSniper
              ? 'Sniper Rule'
              : `Crit Rating ${score}`,
      basisLabel: 'Crit Moves & Ability Rule',
      isCalculated: true,
    };
  }

  // 9: Type Advantage
  if (def.id === 'type_advantage') {
    const res = evaluateTypeAdvantage(pokemon, typeMatrix);
    return {
      roleId: 'type_advantage',
      label: def.label,
      category: 'attribute',
      score: res.score,
      normalizedScore: Math.min(160, res.score),
      displayMetric: res.displayMetric,
      basisLabel: res.basisLabel,
      isCalculated: true,
    };
  }

  // 10: Ability
  if (def.id === 'ability') {
    let bestAbilityScore = 55;
    let bestAbilityLabel = abilities[0]?.displayName || 'No Ability Data';
    let hasEngineSupport = false;

    for (const ab of abilities) {
      const supported = Boolean(SUPPORTED_ABILITIES[ab.name]);
      const tier = STRATEGIC_ABILITY_TIERS[ab.name]?.bonus ?? (supported ? 22 : 10);
      const val = 60 + tier + (supported ? 18 : 0) + (ab.isHidden ? 4 : 0);
      if (val > bestAbilityScore) {
        bestAbilityScore = val;
        bestAbilityLabel = ab.displayName || ab.name;
        hasEngineSupport = supported;
      }
    }

    return {
      roleId: 'ability',
      label: def.label,
      category: 'attribute',
      score: bestAbilityScore,
      normalizedScore: Math.min(160, bestAbilityScore),
      displayMetric: bestAbilityLabel,
      basisLabel: hasEngineSupport ? 'Active Battle Ability' : 'Pokédex Passive Ability',
      isCalculated: true,
    };
  }

  // 11: Support (Calculated Role Score)
  if (def.id === 'support') {
    const recoveryCount = moves.filter((m) =>
      RECOVERY_UTILITY_MOVES.has(String(m.name || '').toLowerCase())
    ).length;
    const statusCount = moves.filter((m) =>
      STATUS_DISRUPTION_MOVES.has(String(m.name || '').toLowerCase())
    ).length;
    const abilitySupport = abilities.reduce(
      (max, a) =>
        STRATEGIC_ABILITY_TIERS[a.name]?.roleHint === 'support'
          ? Math.max(max, STRATEGIC_ABILITY_TIERS[a.name].bonus)
          : max,
      0
    );
    const bulkSupport = Math.round((defStat + spd) * 0.35 + hp * 0.2);
    const moveUtility = Math.min(48, recoveryCount * 16 + statusCount * 12);
    const score = Math.round(bulkSupport + moveUtility + abilitySupport);

    return {
      roleId: 'support',
      label: def.label,
      category: 'calculated',
      score,
      normalizedScore: Math.min(165, score),
      displayMetric: `Utility ${score}`,
      basisLabel: 'Calculated Support Score',
      isCalculated: true,
    };
  }

  // 12: Tank (Calculated Role Score)
  if (def.id === 'tank') {
    const abilityTank = abilities.reduce(
      (max, a) =>
        STRATEGIC_ABILITY_TIERS[a.name]?.roleHint === 'tank'
          ? Math.max(max, STRATEGIC_ABILITY_TIERS[a.name].bonus)
          : max,
      0
    );
    const hasRecovery = moves.some((m) =>
      RECOVERY_UTILITY_MOVES.has(String(m.name || '').toLowerCase())
    );
    const durability = Math.round(hp * 0.45 + defStat * 0.32 + spd * 0.32);
    const score = Math.round(durability + abilityTank * 0.65 + (hasRecovery ? 14 : 0));

    return {
      roleId: 'tank',
      label: def.label,
      category: 'calculated',
      score,
      normalizedScore: Math.min(170, score),
      displayMetric: `Durability ${score}`,
      basisLabel: 'Calculated Tank Score',
      isCalculated: true,
    };
  }

  // 13: IQ (Calculated Role Score — versatility, type breadth, mixed coverage & tactical value)
  const attackTypes = new Set(
    moves.filter((m) => m.damage_class !== 'status' && m.type_name).map((m) => m.type_name)
  );
  const damageClasses = new Set(moves.map((m) => m.damage_class).filter(Boolean));
  const dualTypeBonus = pokemon.secondary_type ? 16 : 6;
  const dualOffenseBalance =
    Math.min(atk, spa) >= 65 ? 20 : Math.round(Math.min(atk, spa) * 0.25);
  const coverageBonus = Math.min(36, attackTypes.size * 7) + Math.min(18, damageClasses.size * 6);
  const abilityVersatility = Math.min(20, abilities.length * 8) +
    abilities.reduce(
      (max, a) =>
        STRATEGIC_ABILITY_TIERS[a.name]?.roleHint === 'iq'
          ? Math.max(max, Math.round(STRATEGIC_ABILITY_TIERS[a.name].bonus * 0.6))
          : max,
      0
    );
  const statSpreadFloor = Math.round((hp + atk + defStat + spa + spd + spe) * 0.08);
  const iqScore = Math.round(
    30 + dualTypeBonus + dualOffenseBalance + coverageBonus + abilityVersatility + statSpreadFloor
  );

  return {
    roleId: 'iq',
    label: def.label,
    category: 'calculated',
    score: iqScore,
    normalizedScore: Math.min(165, iqScore),
    displayMetric: `IQ ${iqScore}`,
    basisLabel: 'Calculated IQ Score',
    isCalculated: true,
  };
}

/**
 * Recommends the best-fitting active roles for a revealed Pokémon among ONLY the configured match roles.
 */
export function recommendPokemonRoles(
  pokemon,
  configuredRoles = DEFAULT_ROLE_IDS,
  options = {}
) {
  if (!pokemon) return [];
  const activeRoleIds = normalizeSelectedRoles(configuredRoles);
  const pickCount = activeRoleIds.length <= 4 ? Math.min(2, activeRoleIds.length) : Math.min(3, activeRoleIds.length);

  return activeRoleIds
    .map((roleId) => {
      const assessment = assessPokemonForRole(pokemon, roleId, options);
      return {
        id: roleId,
        label: assessment.label,
        score: assessment.normalizedScore,
        assessment,
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, pickCount)
    .map((entry) => entry.id);
}
