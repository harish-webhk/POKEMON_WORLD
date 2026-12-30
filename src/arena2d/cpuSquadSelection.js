import { getStarterPokemonRoster } from './arena2dProgression.js';
import { selectCompetitiveMoveset } from '../battle/battleDamageCalculator.js';

export const CPU_SQUAD_SIZE = 3;
export const CPU_SQUAD_STORAGE_KEY = 'poke_3d_cpu_squad_v1';
export const CPU_DIFFICULTY_LEVELS = ['easy', 'normal', 'hard', 'expert'];

const tierByDifficulty = {
  easy: [25, 3, 9, 130, 143, 6],
  normal: [6, 9, 3, 94, 448, 130, 149],
  hard: [150, 149, 130, 448, 94, 6],
  expert: [150, 149, 130, 94, 448, 6],
};

function readStoredSquads() {
  if (typeof window === 'undefined') return {};
  try {
    return JSON.parse(window.localStorage.getItem(CPU_SQUAD_STORAGE_KEY) || '{}') || {};
  } catch {
    return {};
  }
}

function writeStoredSquads(value) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CPU_SQUAD_STORAGE_KEY, JSON.stringify(value));
  } catch {
    // Storage can be unavailable in private browsing; the in-memory config still works.
  }
}

export function normalizeCpuDifficulty(value) {
  const difficulty = String(value || 'normal').toLowerCase();
  return CPU_DIFFICULTY_LEVELS.includes(difficulty) ? difficulty : 'normal';
}

export function getCpuCandidateRoster() {
  return getStarterPokemonRoster();
}

function slotFromPokemon(pokemon, source = 'auto') {
  return { pokemonId: String(pokemon?.id), source };
}

function toBattleSlot(pokemon, source) {
  return {
    pokemon_id: pokemon.id,
    pokemon,
    customMoves: selectCompetitiveMoveset(pokemon).slice(0, 4),
    selectedAbilityName: pokemon.pokemon_abilities?.[0]?.abilities?.name || null,
    cpuSource: source,
  };
}

export function getCpuPokemonMeta(pokemonId) {
  const id = Number(pokemonId);
  return getCpuCandidateRoster().find((pokemon) => Number(pokemon.id) === id) || null;
}

export function generateAutoCpuSquad({ difficulty = 'normal', playerSquad = [], size = CPU_SQUAD_SIZE } = {}) {
  const level = normalizeCpuDifficulty(difficulty);
  const roster = getCpuCandidateRoster();
  const excluded = new Set((playerSquad || []).map((slot) => Number(slot?.pokemon_id || slot?.pokemon?.id)));
  const preferred = tierByDifficulty[level] || tierByDifficulty.normal;
  const ranked = [...roster].sort((a, b) => {
    const ai = preferred.indexOf(Number(a.id));
    const bi = preferred.indexOf(Number(b.id));
    const aScore = ai < 0 ? 999 : ai;
    const bScore = bi < 0 ? 999 : bi;
    return aScore - bScore || Number(b.base_stat_total || 0) - Number(a.base_stat_total || 0);
  });
  const picked = [];
  const usedTypes = new Set();
  for (const pokemon of ranked) {
    if (picked.length >= size) break;
    if (excluded.has(Number(pokemon.id))) continue;
    const primaryType = pokemon.primary_type || 'normal';
    if (usedTypes.has(primaryType) && ranked.length - picked.length > size) continue;
    picked.push(slotFromPokemon(pokemon, 'auto'));
    usedTypes.add(primaryType);
  }
  for (const pokemon of ranked) {
    if (picked.length >= size) break;
    if (!picked.some((slot) => String(slot.pokemonId) === String(pokemon.id))) {
      picked.push(slotFromPokemon(pokemon, 'auto'));
    }
  }
  return picked.slice(0, size);
}

export function loadCpuSquadConfig(mode, format = CPU_SQUAD_SIZE, playerSquad = [], difficulty = 'normal') {
  const stored = readStoredSquads()[`${mode}-${format}`];
  if (stored?.slots?.length) return normalizeCpuSquadConfig(stored, playerSquad, difficulty, format);
  return {
    mode: 'auto',
    difficulty: normalizeCpuDifficulty(difficulty),
    slots: generateAutoCpuSquad({ difficulty, playerSquad, size: format }),
  };
}

export function persistCpuSquadConfig(mode, format, config) {
  const stored = readStoredSquads();
  stored[`${mode}-${format}`] = config;
  writeStoredSquads(stored);
}

export function normalizeCpuSquadConfig(config, playerSquad = [], difficulty = 'normal', size = CPU_SQUAD_SIZE) {
  const resolvedDifficulty = normalizeCpuDifficulty(config?.difficulty || difficulty);
  const sourceSlots = Array.isArray(config?.slots) ? config.slots : [];
  const generated = generateAutoCpuSquad({ difficulty: resolvedDifficulty, playerSquad, size });
  const slots = Array.from({ length: size }, (_, index) => {
    const candidate = sourceSlots[index];
    const pokemon = getCpuPokemonMeta(candidate?.pokemonId);
    if (pokemon) return slotFromPokemon(pokemon, candidate.source === 'manual' ? 'manual' : 'auto');
    return generated[index] || { pokemonId: String(getCpuCandidateRoster()[index % getCpuCandidateRoster().length]?.id), source: 'auto' };
  });
  return {
    mode: slots.some((slot) => slot.source === 'manual') ? 'mixed' : 'auto',
    difficulty: resolvedDifficulty,
    slots,
  };
}

export function cpuConfigToBattleTeam(config) {
  return (config?.slots || []).map((slot) => {
    const pokemon = getCpuPokemonMeta(slot.pokemonId) || getCpuCandidateRoster()[0];
    return toBattleSlot(pokemon, slot.source || 'auto');
  });
}

export function mirrorPlayerSquad(playerSquad = [], size = CPU_SQUAD_SIZE) {
  return (playerSquad || []).slice(0, size).map((slot) => ({
    pokemonId: String(slot?.pokemon_id || slot?.pokemon?.id),
    source: 'manual',
  }));
}
