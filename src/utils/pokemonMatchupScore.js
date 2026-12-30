import {
  DEFAULT_ROLE_IDS,
  assessPokemonForRole,
  getRoleLabel,
  normalizeSelectedRoles,
  resolveRoleDefinition,
} from './pokemonRoleRecommendations.js';
import { calculateTypeEffectiveness } from './typeEffectiveness.js';

function computeHeadToHeadMultiplier(attacker, defender, typeMatrix) {
  if (!typeMatrix) return 1;
  const atkTypes = [attacker?.primary_type, attacker?.secondary_type]
    .filter(Boolean)
    .map((t) => String(t).toLowerCase());
  const defTypes = [defender?.primary_type, defender?.secondary_type]
    .filter(Boolean)
    .map((t) => String(t).toLowerCase());
  if (atkTypes.length === 0 || defTypes.length === 0) return 1;

  const eff = calculateTypeEffectiveness(defTypes, typeMatrix);
  const vals = atkTypes.map((t) => Number(eff.multipliers?.[t] ?? 1));
  return Math.max(...vals);
}

function getTypeFactor(mult = 1) {
  if (mult === 0) return 0.75;
  if (mult >= 2) return 1.15;
  if (mult > 1) return 1.08;
  if (mult < 1) return 0.92;
  return 1;
}

export function comparePokemonForRole(pokemonA, pokemonB, roleIdOrLabel, options = {}) {
  const def = resolveRoleDefinition(roleIdOrLabel);
  const roleId = def?.id || String(roleIdOrLabel || 'attack');
  const roleLabel = def?.label || getRoleLabel(roleIdOrLabel);

  const assessA = assessPokemonForRole(pokemonA, roleId, options);
  const assessB = assessPokemonForRole(pokemonB, roleId, options);

  const typeMultiplierA = computeHeadToHeadMultiplier(pokemonA, pokemonB, options.typeMatrix);
  const typeMultiplierB = computeHeadToHeadMultiplier(pokemonB, pokemonA, options.typeMatrix);

  const scoreA = Math.round((assessA.score || 0) * getTypeFactor(typeMultiplierA));
  const scoreB = Math.round((assessB.score || 0) * getTypeFactor(typeMultiplierB));

  return {
    roleId,
    role: roleLabel,
    scoreA,
    scoreB,
    basisLabel: assessA.basisLabel || assessB.basisLabel,
    isCalculated: Boolean(assessA.isCalculated || assessB.isCalculated),
    assessmentA: assessA,
    assessmentB: assessB,
    typeMultiplierA,
    typeMultiplierB,
    winner: scoreA === scoreB ? 'tie' : scoreA > scoreB ? 'A' : 'B',
  };
}

export function buildPokemonMatchups(teamA = [], teamB = [], options = {}) {
  const count = Math.max(teamA.length, teamB.length);
  const activeRoles = normalizeSelectedRoles(
    options.selectedRoles || DEFAULT_ROLE_IDS,
    Math.max(1, count)
  );

  return Array.from({ length: count }, (_, index) => {
    const roleId = activeRoles[index] || `slot_${index + 1}`;
    return {
      pokemonA: teamA[index] || null,
      pokemonB: teamB[index] || null,
      ...comparePokemonForRole(teamA[index] || {}, teamB[index] || {}, roleId, options),
    };
  });
}

export function scorePokemonMatchups(matchups = []) {
  return matchups.reduce(
    (score, matchup) => {
      if (matchup.winner === 'A') score.A += 1;
      else if (matchup.winner === 'B') score.B += 1;
      else {
        score.A += 0.5;
        score.B += 0.5;
      }
      return score;
    },
    { A: 0, B: 0 }
  );
}
