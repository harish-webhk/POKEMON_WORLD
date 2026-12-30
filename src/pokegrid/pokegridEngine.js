/**
 * PokéGrid — 3×3 Pokémon Logic Matrix Engine
 * Pure deterministic puzzle generator, validator, solvability prover,
 * rarity/uniqueness calculator, and shareable summary builder.
 */

export const MAX_GRID_GUESSES = 9;
export const GRID_SIZE = 3;
export const GRID_CELL_COUNT = GRID_SIZE * GRID_SIZE;

export const DIFFICULTY_TIERS = [
  {
    id: 'casual',
    label: 'Casual',
    description: 'Types & Generations I–IX',
    accent: 'emerald',
  },
  {
    id: 'tactical',
    label: 'Tactical',
    description: 'Types, Gens, Legendaries, Forms & Stats',
    accent: 'cyan',
  },
  {
    id: 'master',
    label: 'Master',
    description: 'Dual/Mono-Types, 600+ BST, 110+ Speed & Forms',
    accent: 'violet',
  },
];

export const TYPE_COLORS = {
  fire: { bg: 'bg-orange-500/20', border: 'border-orange-400/55', text: 'text-orange-200', dot: '#FB923C' },
  water: { bg: 'bg-sky-500/20', border: 'border-sky-400/55', text: 'text-sky-200', dot: '#38BDF8' },
  grass: { bg: 'bg-emerald-500/20', border: 'border-emerald-400/55', text: 'text-emerald-200', dot: '#34D399' },
  electric: { bg: 'bg-amber-400/20', border: 'border-amber-300/60', text: 'text-amber-200', dot: '#FACC15' },
  psychic: { bg: 'bg-pink-500/20', border: 'border-pink-400/55', text: 'text-pink-200', dot: '#F472B6' },
  ghost: { bg: 'bg-purple-500/20', border: 'border-purple-400/55', text: 'text-purple-200', dot: '#C084FC' },
  dragon: { bg: 'bg-indigo-500/20', border: 'border-indigo-400/55', text: 'text-indigo-200', dot: '#818CF8' },
  dark: { bg: 'bg-slate-600/35', border: 'border-slate-400/50', text: 'text-slate-200', dot: '#94A3B8' },
  steel: { bg: 'bg-slate-400/20', border: 'border-slate-300/50', text: 'text-slate-100', dot: '#CBD5E1' },
  fairy: { bg: 'bg-rose-400/20', border: 'border-rose-300/55', text: 'text-rose-200', dot: '#FDA4AF' },
  fighting: { bg: 'bg-red-500/20', border: 'border-red-400/55', text: 'text-red-200', dot: '#F87171' },
  flying: { bg: 'bg-cyan-400/20', border: 'border-cyan-300/55', text: 'text-cyan-200', dot: '#67E8F9' },
  ground: { bg: 'bg-yellow-600/25', border: 'border-yellow-500/55', text: 'text-yellow-200', dot: '#EAB308' },
  rock: { bg: 'bg-stone-500/25', border: 'border-stone-400/55', text: 'text-stone-200', dot: '#A8A29E' },
  ice: { bg: 'bg-cyan-300/20', border: 'border-cyan-200/55', text: 'text-cyan-100', dot: '#A5F3FC' },
  poison: { bg: 'bg-fuchsia-500/20', border: 'border-fuchsia-400/55', text: 'text-fuchsia-200', dot: '#E879F9' },
  bug: { bg: 'bg-lime-500/20', border: 'border-lime-400/55', text: 'text-lime-200', dot: '#A3E635' },
  normal: { bg: 'bg-zinc-400/20', border: 'border-zinc-300/45', text: 'text-zinc-200', dot: '#D4D4D8' },
};

const GEN_ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'];
const GEN_REGION = ['', 'Kanto', 'Johto', 'Hoenn', 'Sinnoh', 'Unova', 'Kalos', 'Alola', 'Galar / Hisui', 'Paldea'];

const ICONIC_POPULAR_SPECIES = new Set([
  1, 4, 6, 7, 9, 25, 39, 59, 65, 68, 94, 130, 131, 133, 143, 149, 150, 151,
  196, 197, 212, 248, 249, 250, 254, 257, 260, 282, 306, 330, 359, 373, 376,
  382, 383, 384, 392, 395, 445, 448, 461, 475, 483, 484, 487, 491, 493,
  530, 571, 609, 612, 635, 637, 643, 644, 658, 681, 700, 716, 717, 718,
  724, 727, 778, 815, 823, 887, 888, 890, 908, 911, 937, 987, 1000, 1007, 1008,
]);

export function hashString(str) {
  let h = 2166136261 >>> 0;
  const s = String(str || 'pokegrid');
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

export function createSeededRng(seedStr) {
  let a = hashString(seedStr) || 1;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getUtcDateKey(date = new Date()) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDailyGridSeed(dateKey = getUtcDateKey()) {
  return `pokegrid-daily-v1-${dateKey}`;
}

export function createEndlessGridSeed() {
  return `pokegrid-endless-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
}

export function getMsUntilNextUtcMidnight(now = new Date()) {
  const next = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1,
    0,
    0,
    0,
    0
  );
  return Math.max(0, next - now.getTime());
}

export function formatCountdownMs(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = String(Math.floor(totalSec / 3600)).padStart(2, '0');
  const m = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
  const s = String(totalSec % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

export function getPokemonArtworkUrl(pokemon) {
  if (!pokemon) return '';
  if (pokemon.official_artwork_url) return pokemon.official_artwork_url;
  if (pokemon.artwork_url) return pokemon.artwork_url;
  if (pokemon.front_default_sprite) return pokemon.front_default_sprite;
  const id = Number(pokemon.id || pokemon.species_id || 1);
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png`;
}

export function normalizeGridPokemon(raw) {
  if (!raw) return null;
  const stats = raw.pokemon_stats || {};
  const species = raw.pokemon_species || {};
  const hp = Number(raw.hp ?? stats.hp ?? 0);
  const attack = Number(raw.attack ?? stats.attack ?? 0);
  const defense = Number(raw.defense ?? stats.defense ?? 0);
  const special_attack = Number(raw.special_attack ?? stats.special_attack ?? 0);
  const special_defense = Number(raw.special_defense ?? stats.special_defense ?? 0);
  const speed = Number(raw.speed ?? stats.speed ?? 0);
  const base_stat_total = Number(
    raw.base_stat_total ??
      stats.base_stat_total ??
      hp + attack + defense + special_attack + special_defense + speed
  );
  const primary_type = String(raw.primary_type || '').toLowerCase() || null;
  const secondary_type = raw.secondary_type ? String(raw.secondary_type).toLowerCase() : null;
  const generation_id = Number(raw.generation_id ?? species.generation_id ?? 1);
  const name = String(raw.name || '').toLowerCase();
  const form_classification = String(raw.form_classification || 'standard').toLowerCase();

  return {
    id: Number(raw.id),
    species_id: Number(raw.species_id ?? species.id ?? raw.id),
    name,
    display_name: raw.display_name || raw.name || `#${raw.id}`,
    primary_type,
    secondary_type,
    generation_id,
    is_legendary: Boolean(raw.is_legendary ?? species.is_legendary),
    is_mythical: Boolean(raw.is_mythical ?? species.is_mythical),
    form_classification,
    official_artwork_url: getPokemonArtworkUrl(raw),
    hp,
    attack,
    defense,
    special_attack,
    special_defense,
    speed,
    base_stat_total,
  };
}

function hasType(pokemon, typeName) {
  return pokemon.primary_type === typeName || pokemon.secondary_type === typeName;
}

function isMegaForm(pokemon) {
  return (
    pokemon.form_classification === 'mega' ||
    pokemon.name.includes('-mega')
  );
}

function isRegionalForm(pokemon) {
  return (
    pokemon.form_classification === 'regional' ||
    /-(alola|galar|hisui|paldea)/.test(pokemon.name)
  );
}

function buildConstraintLibrary() {
  const list = [];

  // 18 elemental types
  const types = [
    'fire', 'water', 'grass', 'electric', 'psychic', 'ghost',
    'dragon', 'dark', 'steel', 'fairy', 'fighting', 'flying',
    'ground', 'rock', 'ice', 'poison', 'bug', 'normal',
  ];
  for (const t of types) {
    const cap = t.charAt(0).toUpperCase() + t.slice(1);
    list.push({
      id: `type_${t}`,
      kind: 'type',
      typeKey: t,
      label: `${cap} Type`,
      shortLabel: cap.toUpperCase(),
      sublabel: 'TYPE',
      tier: 'casual',
      test: (p) => hasType(p, t),
    });
  }

  // Generations I - IX
  for (let gen = 1; gen <= 9; gen += 1) {
    list.push({
      id: `gen_${gen}`,
      kind: 'generation',
      genNumber: gen,
      label: `Gen ${GEN_ROMAN[gen]}`,
      shortLabel: `GEN ${GEN_ROMAN[gen]}`,
      sublabel: GEN_REGION[gen],
      tier: 'casual',
      test: (p) => Number(p.generation_id) === gen,
    });
  }

  // Special status & form constraints
  list.push(
    {
      id: 'status_legendary',
      kind: 'status',
      label: 'Legendary / Mythical',
      shortLabel: 'LEGENDARY',
      sublabel: 'LEGEND / MYTHIC',
      tier: 'tactical',
      test: (p) => Boolean(p.is_legendary || p.is_mythical),
    },
    {
      id: 'form_mega',
      kind: 'form',
      label: 'Mega Evolution',
      shortLabel: 'MEGA FORM',
      sublabel: 'EVOLUTION',
      tier: 'tactical',
      test: (p) => isMegaForm(p),
    },
    {
      id: 'form_regional',
      kind: 'form',
      label: 'Regional Form',
      shortLabel: 'REGIONAL',
      sublabel: 'ALOLA/GALAR/HISUI/PALDEA',
      tier: 'tactical',
      test: (p) => isRegionalForm(p),
    },
    {
      id: 'typing_mono',
      kind: 'typing_count',
      label: 'Mono-Type',
      shortLabel: 'MONO-TYPE',
      sublabel: 'SINGLE TYPE ONLY',
      tier: 'master',
      test: (p) => Boolean(p.primary_type && !p.secondary_type),
    },
    {
      id: 'typing_dual',
      kind: 'typing_count',
      label: 'Dual-Type',
      shortLabel: 'DUAL-TYPE',
      sublabel: 'TWO TYPES',
      tier: 'master',
      test: (p) => Boolean(p.primary_type && p.secondary_type),
    }
  );

  // Stat milestones
  list.push(
    {
      id: 'stat_speed_100',
      kind: 'stat',
      statKey: 'speed',
      label: 'Speed 100+',
      shortLabel: 'SPEED 100+',
      sublabel: 'BASE SPEED ≥ 100',
      tier: 'tactical',
      test: (p) => Number(p.speed) >= 100,
    },
    {
      id: 'stat_attack_110',
      kind: 'stat',
      statKey: 'attack',
      label: 'Attack 110+',
      shortLabel: 'ATK 110+',
      sublabel: 'BASE ATK ≥ 110',
      tier: 'tactical',
      test: (p) => Number(p.attack) >= 110,
    },
    {
      id: 'stat_spatk_110',
      kind: 'stat',
      statKey: 'special_attack',
      label: 'Sp. Atk 110+',
      shortLabel: 'SP.ATK 110+',
      sublabel: 'BASE SP.A ≥ 110',
      tier: 'tactical',
      test: (p) => Number(p.special_attack) >= 110,
    },
    {
      id: 'stat_hp_100',
      kind: 'stat',
      statKey: 'hp',
      label: 'HP 100+',
      shortLabel: 'HP 100+',
      sublabel: 'BASE HP ≥ 100',
      tier: 'tactical',
      test: (p) => Number(p.hp) >= 100,
    },
    {
      id: 'stat_def_100',
      kind: 'stat',
      statKey: 'defense',
      label: 'Defense 100+',
      shortLabel: 'DEF 100+',
      sublabel: 'BASE DEF ≥ 100',
      tier: 'tactical',
      test: (p) => Number(p.defense) >= 100,
    },
    {
      id: 'stat_bst_550',
      kind: 'stat',
      statKey: 'bst',
      label: 'BST 550+',
      shortLabel: 'BST 550+',
      sublabel: 'TOTAL STATS ≥ 550',
      tier: 'tactical',
      test: (p) => Number(p.base_stat_total) >= 550,
    },
    {
      id: 'stat_speed_110',
      kind: 'stat',
      statKey: 'speed',
      label: 'Speed 110+',
      shortLabel: 'SPEED 110+',
      sublabel: 'BASE SPEED ≥ 110',
      tier: 'master',
      test: (p) => Number(p.speed) >= 110,
    },
    {
      id: 'stat_bst_600',
      kind: 'stat',
      statKey: 'bst',
      label: 'BST 600+',
      shortLabel: 'BST 600+',
      sublabel: 'PSEUDO / LEGEND TIER',
      tier: 'master',
      test: (p) => Number(p.base_stat_total) >= 600,
    }
  );

  return list;
}

export const POKEGRID_CONSTRAINTS = buildConstraintLibrary();
export const POKEGRID_CONSTRAINT_MAP = new Map(POKEGRID_CONSTRAINTS.map((c) => [c.id, c]));

function areConstraintsCompatibleOnOppositeAxes(a, b) {
  if (!a || !b || a.id === b.id) return false;
  // Never pair two different Generations across row & col (empty intersection)
  if (a.kind === 'generation' && b.kind === 'generation') return false;
  // Never pair Mono-Type with Dual-Type
  if (a.kind === 'typing_count' && b.kind === 'typing_count') return false;
  // Never pair Mega with Regional
  if (a.kind === 'form' && b.kind === 'form') return false;
  // Never pair two thresholds on the same stat (e.g. Speed 100+ vs Speed 110+)
  if (a.kind === 'stat' && b.kind === 'stat' && a.statKey === b.statKey) return false;
  return true;
}

function areConstraintsDistinctOnSameAxis(existing, candidate) {
  for (const item of existing) {
    if (item.id === candidate.id) return false;
    if (item.kind === 'stat' && candidate.kind === 'stat' && item.statKey === candidate.statKey) {
      return false;
    }
  }
  return true;
}

function getAllowedConstraintsForDifficulty(difficulty) {
  if (difficulty === 'casual') {
    return POKEGRID_CONSTRAINTS.filter((c) => c.tier === 'casual');
  }
  if (difficulty === 'master') {
    return POKEGRID_CONSTRAINTS.filter(
      (c) => c.tier === 'master' || c.kind === 'type' || c.kind === 'status' || c.kind === 'form' || c.id === 'stat_speed_100'
    );
  }
  // tactical (default & Daily)
  return POKEGRID_CONSTRAINTS.filter((c) => c.tier === 'casual' || c.tier === 'tactical');
}

/**
 * Checks whether 9 cells (each with a list of valid Pokémon IDs) have at least
 * one assignment of 9 distinct Pokémon (maximum bipartite matching via DFS).
 */
export function hasDistinctNineSolution(cellValidIdLists) {
  if (!Array.isArray(cellValidIdLists) || cellValidIdLists.length !== GRID_CELL_COUNT) {
    return false;
  }
  const pokemonToCell = new Map();

  function tryAugment(cellIdx, visited) {
    const candidates = cellValidIdLists[cellIdx];
    for (let i = 0; i < candidates.length; i += 1) {
      const pid = candidates[i];
      if (visited.has(pid)) continue;
      visited.add(pid);
      if (!pokemonToCell.has(pid) || tryAugment(pokemonToCell.get(pid), visited)) {
        pokemonToCell.set(pid, cellIdx);
        return true;
      }
    }
    return false;
  }

  for (let c = 0; c < GRID_CELL_COUNT; c += 1) {
    if (!tryAugment(c, new Set())) {
      return false;
    }
  }
  return true;
}

function shuffleWithRng(arr, rng) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Generates a guaranteed-solvable 3×3 PokéGrid puzzle.
 * Every cell is verified to have at least `minMatchesPerCell` valid Pokémon
 * and a valid 9-distinct-Pokémon assignment.
 */
export function generatePokeGridPuzzle({
  seed = getDailyGridSeed(),
  dateKey = null,
  difficulty = 'tactical',
  pokemonPool = FALLBACK_GRID_POKEMON,
  minMatchesPerCell = 5,
} = {}) {
  const normalizedPool = (pokemonPool || FALLBACK_GRID_POKEMON)
    .map(normalizeGridPokemon)
    .filter(Boolean);

  const allowed = getAllowedConstraintsForDifficulty(difficulty);
  const matchesByConstraint = new Map();
  for (const constraint of POKEGRID_CONSTRAINTS) {
    const matched = normalizedPool.filter((p) => constraint.test(p));
    matchesByConstraint.set(constraint.id, matched);
  }

  const rng = createSeededRng(`${seed}:${difficulty}`);

  // Compute pairwise valid lists for fast lookup
  const pairCache = new Map();
  const getPairMatches = (rowC, colC) => {
    const key = `${rowC.id}|${colC.id}`;
    if (pairCache.has(key)) return pairCache.get(key);
    if (!areConstraintsCompatibleOnOppositeAxes(rowC, colC)) {
      pairCache.set(key, []);
      return [];
    }
    const rowList = matchesByConstraint.get(rowC.id) || [];
    const colSet = new Set((matchesByConstraint.get(colC.id) || []).map((p) => p.id));
    const inter = rowList.filter((p) => colSet.has(p.id));
    pairCache.set(key, inter);
    return inter;
  };

  // Try strict minMatchesPerCell first, then relax gracefully only if dataset is small
  const thresholds = [minMatchesPerCell, 3, 2, 1].filter(
    (v, idx, arr) => v >= 1 && arr.indexOf(v) === idx
  );

  for (const threshold of thresholds) {
    const usable = allowed.filter(
      (c) => (matchesByConstraint.get(c.id)?.length || 0) >= threshold
    );
    if (usable.length < 6) continue;

    // Prioritize rich variety: mix types with gens/stats/status on opposite axes
    const typeConstraints = usable.filter((c) => c.kind === 'type');
    const nonTypeConstraints = usable.filter((c) => c.kind !== 'type');

    for (let attempt = 0; attempt < 260; attempt += 1) {
      const wantMixed = attempt < 200 && typeConstraints.length >= 3 && nonTypeConstraints.length >= 2;

      const rowPool = shuffleWithRng(
        wantMixed && attempt % 2 === 0 ? typeConstraints : usable,
        rng
      );
      const rows = [];
      for (const c of rowPool) {
        if (areConstraintsDistinctOnSameAxis(rows, c)) {
          rows.push(c);
          if (rows.length === 3) break;
        }
      }
      if (rows.length < 3) continue;

      // Avoid putting 3 generations on rows AND 0 non-gens available
      const rowsHaveGen = rows.some((r) => r.kind === 'generation');
      const colCandidatesBase = usable.filter((c) => {
        if (rows.some((r) => r.id === c.id)) return false;
        if (rowsHaveGen && c.kind === 'generation') return false;
        return rows.every((r) => getPairMatches(r, c).length >= threshold);
      });

      if (colCandidatesBase.length < 3) continue;

      // In Tactical/Master, encourage at least 1 non-type constraint across the 6 headers
      const colPool = shuffleWithRng(colCandidatesBase, rng);
      const cols = [];
      // Prefer non-type on cols if rows are all types
      const rowsAllTypes = rows.every((r) => r.kind === 'type');
      const orderedCols = rowsAllTypes
        ? [
            ...colPool.filter((c) => c.kind !== 'type'),
            ...colPool.filter((c) => c.kind === 'type'),
          ]
        : colPool;

      for (const c of orderedCols) {
        if (areConstraintsDistinctOnSameAxis(cols, c)) {
          cols.push(c);
          if (cols.length === 3) break;
        }
      }
      if (cols.length < 3) continue;

      // Ensure at least 1 non-type constraint on Tactical/Master when possible
      if (
        attempt < 160 &&
        difficulty !== 'casual' &&
        [...rows, ...cols].every((c) => c.kind === 'type')
      ) {
        continue;
      }

      const cellMatches = [];
      let allMet = true;
      for (let r = 0; r < 3; r += 1) {
        for (let c = 0; c < 3; c += 1) {
          const list = getPairMatches(rows[r], cols[c]);
          if (list.length < threshold) {
            allMet = false;
            break;
          }
          cellMatches.push(list);
        }
        if (!allMet) break;
      }
      if (!allMet) continue;

      if (!hasDistinctNineSolution(cellMatches.map((list) => list.map((p) => p.id)))) {
        continue;
      }

      return {
        seed,
        dateKey,
        difficulty,
        minMatchesPerCell: threshold,
        rows: rows.map(({ test: _t, ...meta }) => meta),
        cols: cols.map(({ test: _t, ...meta }) => meta),
        cellCounts: cellMatches.map((list) => list.length),
      };
    }
  }

  // Deterministic guaranteed fallback (Types × Broad traits/types)
  const fallbackRows = [
    POKEGRID_CONSTRAINT_MAP.get('type_fire'),
    POKEGRID_CONSTRAINT_MAP.get('type_water'),
    POKEGRID_CONSTRAINT_MAP.get('type_psychic'),
  ];
  const fallbackCols = [
    POKEGRID_CONSTRAINT_MAP.get('gen_1'),
    POKEGRID_CONSTRAINT_MAP.get('stat_speed_100'),
    POKEGRID_CONSTRAINT_MAP.get('status_legendary'),
  ];
  const cellCounts = [];
  for (let r = 0; r < 3; r += 1) {
    for (let c = 0; c < 3; c += 1) {
      cellCounts.push(getPairMatches(fallbackRows[r], fallbackCols[c]).length);
    }
  }

  return {
    seed,
    dateKey,
    difficulty,
    minMatchesPerCell: Math.min(...cellCounts),
    rows: fallbackRows.map(({ test: _t, ...meta }) => meta),
    cols: fallbackCols.map(({ test: _t, ...meta }) => meta),
    cellCounts,
  };
}

export function getValidPokemonForCell(puzzle, rowIdx, colIdx, pokemonPool = FALLBACK_GRID_POKEMON) {
  const rowC = POKEGRID_CONSTRAINT_MAP.get(puzzle?.rows?.[rowIdx]?.id);
  const colC = POKEGRID_CONSTRAINT_MAP.get(puzzle?.cols?.[colIdx]?.id);
  if (!rowC || !colC) return [];
  return (pokemonPool || [])
    .map(normalizeGridPokemon)
    .filter((p) => p && rowC.test(p) && colC.test(p));
}

export function validateCellGuess({
  puzzle,
  rowIdx,
  colIdx,
  pokemon,
  usedPokemonIds = [],
}) {
  const normalized = normalizeGridPokemon(pokemon);
  if (!normalized) {
    return { valid: false, reason: 'Invalid Pokémon selection.', matchedRow: false, matchedCol: false };
  }
  const usedSet = new Set((usedPokemonIds || []).map((id) => Number(id)));
  if (usedSet.has(normalized.id)) {
    return {
      valid: false,
      reason: `${normalized.display_name} is already placed in another cell.`,
      duplicate: true,
      matchedRow: false,
      matchedCol: false,
    };
  }
  const rowC = POKEGRID_CONSTRAINT_MAP.get(puzzle?.rows?.[rowIdx]?.id);
  const colC = POKEGRID_CONSTRAINT_MAP.get(puzzle?.cols?.[colIdx]?.id);
  if (!rowC || !colC) {
    return { valid: false, reason: 'Unknown cell rule.', matchedRow: false, matchedCol: false };
  }
  const matchedRow = rowC.test(normalized);
  const matchedCol = colC.test(normalized);

  if (matchedRow && matchedCol) {
    return {
      valid: true,
      reason: `Matched ${rowC.label} × ${colC.label}!`,
      matchedRow: true,
      matchedCol: true,
      pokemon: normalized,
    };
  }

  if (!matchedRow && !matchedCol) {
    return {
      valid: false,
      reason: `${normalized.display_name} matches neither ${rowC.label} nor ${colC.label}.`,
      matchedRow: false,
      matchedCol: false,
      pokemon: normalized,
    };
  }

  return {
    valid: false,
    reason: !matchedRow
      ? `${normalized.display_name} does not match ${rowC.label}.`
      : `${normalized.display_name} does not match ${colC.label}.`,
    matchedRow,
    matchedCol,
    pokemon: normalized,
  };
}

/**
 * Deterministic popularity-weighted pick % estimator used when offline or
 * before enough community submissions exist for a cell.
 */
export function computeDeterministicRarityPct({ pokemon, validPool = [] }) {
  const normalized = normalizeGridPokemon(pokemon);
  if (!normalized) return 15;
  const pool = validPool.length > 0 ? validPool.map(normalizeGridPokemon).filter(Boolean) : [normalized];

  const weightOf = (p) => {
    let w = 10;
    if (ICONIC_POPULAR_SPECIES.has(p.species_id)) w += 34;
    if (p.generation_id === 1) w += 16;
    else if (p.generation_id <= 4) w += 8;
    if (p.is_legendary || p.is_mythical) w += 14;
    if (p.base_stat_total >= 580) w += 12;
    else if (p.base_stat_total >= 500) w += 6;
    if (isMegaForm(p)) w += 5;
    if (isRegionalForm(p)) w -= 4;
    // Slight deterministic variance per species
    const jitter = (hashString(`rarity-${p.id}`) % 100) / 25; // 0..4
    return Math.max(2, w + jitter);
  };

  const totalWeight = pool.reduce((sum, p) => sum + weightOf(p), 0) || 1;
  const rawPct = (weightOf(normalized) / totalWeight) * 100;
  return Number(Math.max(0.3, Math.min(48.0, rawPct)).toFixed(1));
}

/**
 * Blends live Supabase pick counts with deterministic fallback so early-day
 * players never see weird 100% picks on the very first submission.
 */
export function computeLiveRarityPct({
  pokemonId,
  cellTallies = null,
  totalSubmissions = 0,
  fallbackPct = 10,
}) {
  if (!cellTallies || totalSubmissions < 3) {
    return Number(fallbackPct.toFixed(1));
  }
  const count = Number(cellTallies[String(pokemonId)] || 0);
  // Prior weight fades out cleanly as real submissions grow
  const priorStrength = 4;
  const blended =
    ((count + (fallbackPct / 100) * priorStrength) / (totalSubmissions + priorStrength)) * 100;
  return Number(Math.max(0.1, Math.min(99.9, blended)).toFixed(1));
}

export function computeRarityScore(cells = []) {
  let total = 0;
  for (let i = 0; i < GRID_CELL_COUNT; i += 1) {
    const cell = cells[i];
    if (cell && cell.pokemon) {
      total += Number(cell.rarityPct ?? 15);
    } else {
      total += 100;
    }
  }
  return Math.round(total);
}

export function getRarityTier(rarityPct) {
  const val = Number(rarityPct ?? 50);
  if (val <= 2.5) return { label: 'MYTHIC PICK', color: 'text-amber-300', badge: 'bg-amber-400/20 border-amber-300/60 text-amber-200' };
  if (val <= 6.0) return { label: 'ULTRA RARE', color: 'text-cyan-300', badge: 'bg-cyan-400/20 border-cyan-300/60 text-cyan-200' };
  if (val <= 15.0) return { label: 'SHARP PICK', color: 'text-emerald-300', badge: 'bg-emerald-400/20 border-emerald-300/55 text-emerald-200' };
  return { label: 'POPULAR', color: 'text-slate-300', badge: 'bg-slate-800/80 border-slate-600/60 text-slate-300' };
}

export function calculateGridRewards({ solvedCount = 0, rarityScore = 900, mode = 'daily' } = {}) {
  const solved = Math.max(0, Math.min(GRID_CELL_COUNT, Number(solvedCount) || 0));
  const immaculate = solved === GRID_CELL_COUNT;

  if (mode === 'daily') {
    const baseXp = 50 + solved * 15 + (immaculate ? 90 : 0);
    const rarityBonusXp = immaculate && rarityScore <= 120 ? 45 : immaculate && rarityScore <= 200 ? 20 : 0;
    const coins = immaculate ? 250 : solved >= 6 ? 120 : solved >= 3 ? 60 : solved * 10;
    return {
      xp: baseXp + rarityBonusXp,
      pokecoins: coins,
      immaculate,
    };
  }

  return {
    xp: 20 + solved * 6 + (immaculate ? 40 : 0),
    pokecoins: 0,
    immaculate,
  };
}

export function buildShareableGridText({
  puzzle,
  cells = [],
  guessesUsed = 0,
  rarityScore = 900,
  streak = 0,
  mode = 'daily',
}) {
  const solvedCount = cells.filter((c) => Boolean(c?.pokemon)).length;
  const lines = [];
  const header =
    mode === 'daily' && puzzle?.dateKey
      ? `Pokémon Legends • PokéGrid Daily (${puzzle.dateKey})`
      : `PokéDropIn • PokéGrid (${String(puzzle?.difficulty || 'tactical').toUpperCase()})`;
  lines.push(header);
  lines.push(`Score: ${solvedCount}/9 • Rarity: ${rarityScore} • Guesses: ${guessesUsed}/${MAX_GRID_GUESSES}`);
  if (mode === 'daily' && streak > 0) {
    lines.push(`Daily Streak: 🔥 ${streak}`);
  }
  lines.push('');

  for (let r = 0; r < GRID_SIZE; r += 1) {
    let rowStr = '';
    for (let c = 0; c < GRID_SIZE; c += 1) {
      const cell = cells[r * GRID_SIZE + c];
      if (!cell?.pokemon) {
        rowStr += '⬛';
      } else if (Number(cell.rarityPct) <= 5.0) {
        rowStr += '💎';
      } else {
        rowStr += '🟩';
      }
    }
    lines.push(rowStr);
  }
  lines.push('');
  lines.push('Play at PokéDropIn → https://pokedropin.com/pokegrid');
  return lines.join('\n');
}

/**
 * Rich built-in offline/test fallback pool (~78 diverse Pokémon across Gens 1–9,
 * all 18 types, Legendaries/Mythicals, Megas, Regional forms, and Stat milestones).
 */
export const FALLBACK_GRID_POKEMON = [
  // Gen 1
  { id: 3, species_id: 3, name: 'venusaur', display_name: 'Venusaur', primary_type: 'grass', secondary_type: 'poison', generation_id: 1, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 80, attack: 82, defense: 83, special_attack: 100, special_defense: 100, speed: 80, base_stat_total: 525 },
  { id: 6, species_id: 6, name: 'charizard', display_name: 'Charizard', primary_type: 'fire', secondary_type: 'flying', generation_id: 1, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 78, attack: 84, defense: 78, special_attack: 109, special_defense: 85, speed: 100, base_stat_total: 534 },
  { id: 9, species_id: 9, name: 'blastoise', display_name: 'Blastoise', primary_type: 'water', secondary_type: null, generation_id: 1, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 79, attack: 83, defense: 100, special_attack: 85, special_defense: 105, speed: 78, base_stat_total: 530 },
  { id: 25, species_id: 25, name: 'pikachu', display_name: 'Pikachu', primary_type: 'electric', secondary_type: null, generation_id: 1, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 35, attack: 55, defense: 40, special_attack: 50, special_defense: 50, speed: 90, base_stat_total: 320 },
  { id: 26, species_id: 26, name: 'raichu', display_name: 'Raichu', primary_type: 'electric', secondary_type: null, generation_id: 1, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 60, attack: 90, defense: 55, special_attack: 90, special_defense: 80, speed: 110, base_stat_total: 485 },
  { id: 59, species_id: 59, name: 'arcanine', display_name: 'Arcanine', primary_type: 'fire', secondary_type: null, generation_id: 1, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 90, attack: 110, defense: 80, special_attack: 100, special_defense: 80, speed: 95, base_stat_total: 555 },
  { id: 65, species_id: 65, name: 'alakazam', display_name: 'Alakazam', primary_type: 'psychic', secondary_type: null, generation_id: 1, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 55, attack: 50, defense: 45, special_attack: 135, special_defense: 95, speed: 120, base_stat_total: 500 },
  { id: 68, species_id: 68, name: 'machamp', display_name: 'Machamp', primary_type: 'fighting', secondary_type: null, generation_id: 1, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 90, attack: 130, defense: 80, special_attack: 65, special_defense: 85, speed: 55, base_stat_total: 505 },
  { id: 94, species_id: 94, name: 'gengar', display_name: 'Gengar', primary_type: 'ghost', secondary_type: 'poison', generation_id: 1, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 60, attack: 65, defense: 60, special_attack: 130, special_defense: 75, speed: 110, base_stat_total: 500 },
  { id: 121, species_id: 121, name: 'starmie', display_name: 'Starmie', primary_type: 'water', secondary_type: 'psychic', generation_id: 1, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 60, attack: 75, defense: 85, special_attack: 100, special_defense: 85, speed: 115, base_stat_total: 520 },
  { id: 130, species_id: 130, name: 'gyarados', display_name: 'Gyarados', primary_type: 'water', secondary_type: 'flying', generation_id: 1, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 95, attack: 125, defense: 79, special_attack: 60, special_defense: 100, speed: 81, base_stat_total: 540 },
  { id: 131, species_id: 131, name: 'lapras', display_name: 'Lapras', primary_type: 'water', secondary_type: 'ice', generation_id: 1, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 130, attack: 85, defense: 80, special_attack: 85, special_defense: 95, speed: 60, base_stat_total: 535 },
  { id: 135, species_id: 135, name: 'jolteon', display_name: 'Jolteon', primary_type: 'electric', secondary_type: null, generation_id: 1, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 65, attack: 65, defense: 60, special_attack: 110, special_defense: 95, speed: 130, base_stat_total: 525 },
  { id: 142, species_id: 142, name: 'aerodactyl', display_name: 'Aerodactyl', primary_type: 'rock', secondary_type: 'flying', generation_id: 1, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 80, attack: 105, defense: 65, special_attack: 60, special_defense: 75, speed: 130, base_stat_total: 515 },
  { id: 143, species_id: 143, name: 'snorlax', display_name: 'Snorlax', primary_type: 'normal', secondary_type: null, generation_id: 1, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 160, attack: 110, defense: 65, special_attack: 65, special_defense: 110, speed: 30, base_stat_total: 540 },
  { id: 144, species_id: 144, name: 'articuno', display_name: 'Articuno', primary_type: 'ice', secondary_type: 'flying', generation_id: 1, is_legendary: true, is_mythical: false, form_classification: 'standard', hp: 90, attack: 85, defense: 100, special_attack: 95, special_defense: 125, speed: 85, base_stat_total: 580 },
  { id: 145, species_id: 145, name: 'zapdos', display_name: 'Zapdos', primary_type: 'electric', secondary_type: 'flying', generation_id: 1, is_legendary: true, is_mythical: false, form_classification: 'standard', hp: 90, attack: 90, defense: 85, special_attack: 125, special_defense: 90, speed: 100, base_stat_total: 580 },
  { id: 146, species_id: 146, name: 'moltres', display_name: 'Moltres', primary_type: 'fire', secondary_type: 'flying', generation_id: 1, is_legendary: true, is_mythical: false, form_classification: 'standard', hp: 90, attack: 100, defense: 90, special_attack: 125, special_defense: 85, speed: 90, base_stat_total: 580 },
  { id: 149, species_id: 149, name: 'dragonite', display_name: 'Dragonite', primary_type: 'dragon', secondary_type: 'flying', generation_id: 1, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 91, attack: 134, defense: 95, special_attack: 100, special_defense: 100, speed: 80, base_stat_total: 600 },
  { id: 150, species_id: 150, name: 'mewtwo', display_name: 'Mewtwo', primary_type: 'psychic', secondary_type: null, generation_id: 1, is_legendary: true, is_mythical: false, form_classification: 'standard', hp: 106, attack: 110, defense: 90, special_attack: 154, special_defense: 90, speed: 130, base_stat_total: 680 },
  { id: 151, species_id: 151, name: 'mew', display_name: 'Mew', primary_type: 'psychic', secondary_type: null, generation_id: 1, is_legendary: false, is_mythical: true, form_classification: 'standard', hp: 100, attack: 100, defense: 100, special_attack: 100, special_defense: 100, speed: 100, base_stat_total: 600 },

  // Gen 2
  { id: 157, species_id: 157, name: 'typhlosion', display_name: 'Typhlosion', primary_type: 'fire', secondary_type: null, generation_id: 2, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 78, attack: 84, defense: 78, special_attack: 109, special_defense: 85, speed: 100, base_stat_total: 534 },
  { id: 169, species_id: 169, name: 'crobat', display_name: 'Crobat', primary_type: 'poison', secondary_type: 'flying', generation_id: 2, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 85, attack: 90, defense: 80, special_attack: 70, special_defense: 80, speed: 130, base_stat_total: 535 },
  { id: 196, species_id: 196, name: 'espeon', display_name: 'Espeon', primary_type: 'psychic', secondary_type: null, generation_id: 2, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 65, attack: 65, defense: 60, special_attack: 130, special_defense: 95, speed: 110, base_stat_total: 525 },
  { id: 197, species_id: 197, name: 'umbreon', display_name: 'Umbreon', primary_type: 'dark', secondary_type: null, generation_id: 2, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 95, attack: 65, defense: 110, special_attack: 60, special_defense: 130, speed: 65, base_stat_total: 525 },
  { id: 212, species_id: 212, name: 'scizor', display_name: 'Scizor', primary_type: 'bug', secondary_type: 'steel', generation_id: 2, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 70, attack: 130, defense: 100, special_attack: 55, special_defense: 80, speed: 65, base_stat_total: 500 },
  { id: 229, species_id: 229, name: 'houndoom', display_name: 'Houndoom', primary_type: 'dark', secondary_type: 'fire', generation_id: 2, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 75, attack: 90, defense: 50, special_attack: 110, special_defense: 80, speed: 95, base_stat_total: 500 },
  { id: 230, species_id: 230, name: 'kingdra', display_name: 'Kingdra', primary_type: 'water', secondary_type: 'dragon', generation_id: 2, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 75, attack: 95, defense: 95, special_attack: 95, special_defense: 95, speed: 85, base_stat_total: 540 },
  { id: 243, species_id: 243, name: 'raikou', display_name: 'Raikou', primary_type: 'electric', secondary_type: null, generation_id: 2, is_legendary: true, is_mythical: false, form_classification: 'standard', hp: 90, attack: 85, defense: 75, special_attack: 115, special_defense: 100, speed: 115, base_stat_total: 580 },
  { id: 244, species_id: 244, name: 'entei', display_name: 'Entei', primary_type: 'fire', secondary_type: null, generation_id: 2, is_legendary: true, is_mythical: false, form_classification: 'standard', hp: 115, attack: 115, defense: 85, special_attack: 90, special_defense: 75, speed: 100, base_stat_total: 580 },
  { id: 245, species_id: 245, name: 'suicune', display_name: 'Suicune', primary_type: 'water', secondary_type: null, generation_id: 2, is_legendary: true, is_mythical: false, form_classification: 'standard', hp: 100, attack: 75, defense: 115, special_attack: 90, special_defense: 115, speed: 85, base_stat_total: 580 },
  { id: 248, species_id: 248, name: 'tyranitar', display_name: 'Tyranitar', primary_type: 'rock', secondary_type: 'dark', generation_id: 2, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 100, attack: 134, defense: 110, special_attack: 95, special_defense: 100, speed: 61, base_stat_total: 600 },
  { id: 249, species_id: 249, name: 'lugia', display_name: 'Lugia', primary_type: 'psychic', secondary_type: 'flying', generation_id: 2, is_legendary: true, is_mythical: false, form_classification: 'standard', hp: 106, attack: 90, defense: 130, special_attack: 90, special_defense: 154, speed: 110, base_stat_total: 680 },
  { id: 250, species_id: 250, name: 'ho-oh', display_name: 'Ho-Oh', primary_type: 'fire', secondary_type: 'flying', generation_id: 2, is_legendary: true, is_mythical: false, form_classification: 'standard', hp: 106, attack: 130, defense: 90, special_attack: 110, special_defense: 154, speed: 90, base_stat_total: 680 },
  { id: 251, species_id: 251, name: 'celebi', display_name: 'Celebi', primary_type: 'psychic', secondary_type: 'grass', generation_id: 2, is_legendary: false, is_mythical: true, form_classification: 'standard', hp: 100, attack: 100, defense: 100, special_attack: 100, special_defense: 100, speed: 100, base_stat_total: 600 },

  // Gen 3
  { id: 254, species_id: 254, name: 'sceptile', display_name: 'Sceptile', primary_type: 'grass', secondary_type: null, generation_id: 3, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 70, attack: 85, defense: 65, special_attack: 105, special_defense: 85, speed: 120, base_stat_total: 530 },
  { id: 257, species_id: 257, name: 'blaziken', display_name: 'Blaziken', primary_type: 'fire', secondary_type: 'fighting', generation_id: 3, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 80, attack: 120, defense: 70, special_attack: 110, special_defense: 70, speed: 80, base_stat_total: 530 },
  { id: 260, species_id: 260, name: 'swampert', display_name: 'Swampert', primary_type: 'water', secondary_type: 'ground', generation_id: 3, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 100, attack: 110, defense: 90, special_attack: 85, special_defense: 90, speed: 60, base_stat_total: 535 },
  { id: 282, species_id: 282, name: 'gardevoir', display_name: 'Gardevoir', primary_type: 'psychic', secondary_type: 'fairy', generation_id: 3, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 68, attack: 65, defense: 65, special_attack: 125, special_defense: 115, speed: 80, base_stat_total: 518 },
  { id: 306, species_id: 306, name: 'aggron', display_name: 'Aggron', primary_type: 'steel', secondary_type: 'rock', generation_id: 3, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 70, attack: 110, defense: 180, special_attack: 60, special_defense: 60, speed: 50, base_stat_total: 530 },
  { id: 330, species_id: 330, name: 'flygon', display_name: 'Flygon', primary_type: 'ground', secondary_type: 'dragon', generation_id: 3, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 80, attack: 100, defense: 80, special_attack: 80, special_defense: 80, speed: 100, base_stat_total: 520 },
  { id: 350, species_id: 350, name: 'milotic', display_name: 'Milotic', primary_type: 'water', secondary_type: null, generation_id: 3, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 95, attack: 60, defense: 79, special_attack: 100, special_defense: 125, speed: 81, base_stat_total: 540 },
  { id: 373, species_id: 373, name: 'salamence', display_name: 'Salamence', primary_type: 'dragon', secondary_type: 'flying', generation_id: 3, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 95, attack: 135, defense: 80, special_attack: 110, special_defense: 80, speed: 100, base_stat_total: 600 },
  { id: 376, species_id: 376, name: 'metagross', display_name: 'Metagross', primary_type: 'steel', secondary_type: 'psychic', generation_id: 3, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 80, attack: 135, defense: 130, special_attack: 95, special_defense: 90, speed: 70, base_stat_total: 600 },
  { id: 380, species_id: 380, name: 'latias', display_name: 'Latias', primary_type: 'dragon', secondary_type: 'psychic', generation_id: 3, is_legendary: true, is_mythical: false, form_classification: 'standard', hp: 80, attack: 80, defense: 90, special_attack: 110, special_defense: 130, speed: 110, base_stat_total: 600 },
  { id: 381, species_id: 381, name: 'latios', display_name: 'Latios', primary_type: 'dragon', secondary_type: 'psychic', generation_id: 3, is_legendary: true, is_mythical: false, form_classification: 'standard', hp: 80, attack: 90, defense: 80, special_attack: 130, special_defense: 110, speed: 110, base_stat_total: 600 },
  { id: 382, species_id: 382, name: 'kyogre', display_name: 'Kyogre', primary_type: 'water', secondary_type: null, generation_id: 3, is_legendary: true, is_mythical: false, form_classification: 'standard', hp: 100, attack: 100, defense: 90, special_attack: 150, special_defense: 140, speed: 90, base_stat_total: 670 },
  { id: 383, species_id: 383, name: 'groudon', display_name: 'Groudon', primary_type: 'ground', secondary_type: null, generation_id: 3, is_legendary: true, is_mythical: false, form_classification: 'standard', hp: 100, attack: 150, defense: 140, special_attack: 100, special_defense: 90, speed: 90, base_stat_total: 670 },
  { id: 384, species_id: 384, name: 'rayquaza', display_name: 'Rayquaza', primary_type: 'dragon', secondary_type: 'flying', generation_id: 3, is_legendary: true, is_mythical: false, form_classification: 'standard', hp: 105, attack: 150, defense: 90, special_attack: 150, special_defense: 90, speed: 95, base_stat_total: 680 },
  { id: 385, species_id: 385, name: 'jirachi', display_name: 'Jirachi', primary_type: 'steel', secondary_type: 'psychic', generation_id: 3, is_legendary: false, is_mythical: true, form_classification: 'standard', hp: 100, attack: 100, defense: 100, special_attack: 100, special_defense: 100, speed: 100, base_stat_total: 600 },

  // Gen 4
  { id: 392, species_id: 392, name: 'infernape', display_name: 'Infernape', primary_type: 'fire', secondary_type: 'fighting', generation_id: 4, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 76, attack: 104, defense: 71, special_attack: 104, special_defense: 71, speed: 108, base_stat_total: 534 },
  { id: 395, species_id: 395, name: 'empoleon', display_name: 'Empoleon', primary_type: 'water', secondary_type: 'steel', generation_id: 4, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 84, attack: 86, defense: 88, special_attack: 111, special_defense: 101, speed: 60, base_stat_total: 530 },
  { id: 445, species_id: 445, name: 'garchomp', display_name: 'Garchomp', primary_type: 'dragon', secondary_type: 'ground', generation_id: 4, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 108, attack: 130, defense: 95, special_attack: 80, special_defense: 85, speed: 102, base_stat_total: 600 },
  { id: 448, species_id: 448, name: 'lucario', display_name: 'Lucario', primary_type: 'fighting', secondary_type: 'steel', generation_id: 4, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 70, attack: 110, defense: 70, special_attack: 115, special_defense: 70, speed: 90, base_stat_total: 525 },
  { id: 461, species_id: 461, name: 'weavile', display_name: 'Weavile', primary_type: 'dark', secondary_type: 'ice', generation_id: 4, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 70, attack: 120, defense: 65, special_attack: 45, special_defense: 85, speed: 125, base_stat_total: 510 },
  { id: 483, species_id: 483, name: 'dialga', display_name: 'Dialga', primary_type: 'steel', secondary_type: 'dragon', generation_id: 4, is_legendary: true, is_mythical: false, form_classification: 'standard', hp: 100, attack: 120, defense: 120, special_attack: 150, special_defense: 100, speed: 90, base_stat_total: 680 },
  { id: 484, species_id: 484, name: 'palkia', display_name: 'Palkia', primary_type: 'water', secondary_type: 'dragon', generation_id: 4, is_legendary: true, is_mythical: false, form_classification: 'standard', hp: 90, attack: 120, defense: 100, special_attack: 150, special_defense: 120, speed: 100, base_stat_total: 680 },
  { id: 487, species_id: 487, name: 'giratina-altered', display_name: 'Giratina', primary_type: 'ghost', secondary_type: 'dragon', generation_id: 4, is_legendary: true, is_mythical: false, form_classification: 'standard', hp: 150, attack: 100, defense: 120, special_attack: 100, special_defense: 120, speed: 90, base_stat_total: 680 },
  { id: 491, species_id: 491, name: 'darkrai', display_name: 'Darkrai', primary_type: 'dark', secondary_type: null, generation_id: 4, is_legendary: false, is_mythical: true, form_classification: 'standard', hp: 70, attack: 90, defense: 90, special_attack: 135, special_defense: 90, speed: 125, base_stat_total: 600 },
  { id: 493, species_id: 493, name: 'arceus', display_name: 'Arceus', primary_type: 'normal', secondary_type: null, generation_id: 4, is_legendary: false, is_mythical: true, form_classification: 'standard', hp: 120, attack: 120, defense: 120, special_attack: 120, special_defense: 120, speed: 120, base_stat_total: 720 },

  // Gen 5 - 9
  { id: 609, species_id: 609, name: 'chandelure', display_name: 'Chandelure', primary_type: 'ghost', secondary_type: 'fire', generation_id: 5, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 60, attack: 55, defense: 90, special_attack: 145, special_defense: 90, speed: 80, base_stat_total: 520 },
  { id: 635, species_id: 635, name: 'hydreigon', display_name: 'Hydreigon', primary_type: 'dark', secondary_type: 'dragon', generation_id: 5, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 92, attack: 105, defense: 90, special_attack: 125, special_defense: 90, speed: 98, base_stat_total: 600 },
  { id: 637, species_id: 637, name: 'volcarona', display_name: 'Volcarona', primary_type: 'bug', secondary_type: 'fire', generation_id: 5, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 85, attack: 60, defense: 65, special_attack: 135, special_defense: 105, speed: 100, base_stat_total: 550 },
  { id: 643, species_id: 643, name: 'reshiram', display_name: 'Reshiram', primary_type: 'dragon', secondary_type: 'fire', generation_id: 5, is_legendary: true, is_mythical: false, form_classification: 'standard', hp: 100, attack: 120, defense: 100, special_attack: 150, special_defense: 120, speed: 90, base_stat_total: 680 },
  { id: 644, species_id: 644, name: 'zekrom', display_name: 'Zekrom', primary_type: 'dragon', secondary_type: 'electric', generation_id: 5, is_legendary: true, is_mythical: false, form_classification: 'standard', hp: 100, attack: 150, defense: 120, special_attack: 120, special_defense: 100, speed: 90, base_stat_total: 680 },
  { id: 658, species_id: 658, name: 'greninja', display_name: 'Greninja', primary_type: 'water', secondary_type: 'dark', generation_id: 6, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 72, attack: 95, defense: 67, special_attack: 103, special_defense: 71, speed: 122, base_stat_total: 530 },
  { id: 700, species_id: 700, name: 'sylveon', display_name: 'Sylveon', primary_type: 'fairy', secondary_type: null, generation_id: 6, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 95, attack: 65, defense: 65, special_attack: 110, special_defense: 130, speed: 60, base_stat_total: 525 },
  { id: 716, species_id: 716, name: 'xerneas', display_name: 'Xerneas', primary_type: 'fairy', secondary_type: null, generation_id: 6, is_legendary: true, is_mythical: false, form_classification: 'standard', hp: 126, attack: 131, defense: 95, special_attack: 131, special_defense: 98, speed: 99, base_stat_total: 680 },
  { id: 717, species_id: 717, name: 'yveltal', display_name: 'Yveltal', primary_type: 'dark', secondary_type: 'flying', generation_id: 6, is_legendary: true, is_mythical: false, form_classification: 'standard', hp: 126, attack: 131, defense: 95, special_attack: 131, special_defense: 98, speed: 99, base_stat_total: 680 },
  { id: 778, species_id: 778, name: 'mimikyu-disguised', display_name: 'Mimikyu', primary_type: 'ghost', secondary_type: 'fairy', generation_id: 7, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 55, attack: 90, defense: 80, special_attack: 50, special_defense: 105, speed: 96, base_stat_total: 476 },
  { id: 791, species_id: 791, name: 'solgaleo', display_name: 'Solgaleo', primary_type: 'psychic', secondary_type: 'steel', generation_id: 7, is_legendary: true, is_mythical: false, form_classification: 'standard', hp: 137, attack: 137, defense: 107, special_attack: 113, special_defense: 89, speed: 97, base_stat_total: 680 },
  { id: 792, species_id: 792, name: 'lunala', display_name: 'Lunala', primary_type: 'psychic', secondary_type: 'ghost', generation_id: 7, is_legendary: true, is_mythical: false, form_classification: 'standard', hp: 137, attack: 113, defense: 89, special_attack: 137, special_defense: 107, speed: 97, base_stat_total: 680 },
  { id: 887, species_id: 887, name: 'dragapult', display_name: 'Dragapult', primary_type: 'dragon', secondary_type: 'ghost', generation_id: 8, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 88, attack: 120, defense: 75, special_attack: 100, special_defense: 75, speed: 142, base_stat_total: 600 },
  { id: 888, species_id: 888, name: 'zacian', display_name: 'Zacian', primary_type: 'fairy', secondary_type: null, generation_id: 8, is_legendary: true, is_mythical: false, form_classification: 'standard', hp: 92, attack: 120, defense: 115, special_attack: 80, special_defense: 115, speed: 138, base_stat_total: 660 },
  { id: 937, species_id: 937, name: 'ceruledge', display_name: 'Ceruledge', primary_type: 'fire', secondary_type: 'ghost', generation_id: 9, is_legendary: false, is_mythical: false, form_classification: 'standard', hp: 75, attack: 125, defense: 80, special_attack: 60, special_defense: 100, speed: 85, base_stat_total: 525 },
  { id: 1007, species_id: 1007, name: 'koraidon', display_name: 'Koraidon', primary_type: 'fighting', secondary_type: 'dragon', generation_id: 9, is_legendary: true, is_mythical: false, form_classification: 'standard', hp: 100, attack: 135, defense: 115, special_attack: 85, special_defense: 100, speed: 135, base_stat_total: 670 },
  { id: 1008, species_id: 1008, name: 'miraidon', display_name: 'Miraidon', primary_type: 'electric', secondary_type: 'dragon', generation_id: 9, is_legendary: true, is_mythical: false, form_classification: 'standard', hp: 100, attack: 85, defense: 100, special_attack: 135, special_defense: 115, speed: 135, base_stat_total: 670 },

  // Megas & Regional forms
  { id: 10034, species_id: 6, name: 'charizard-mega-x', display_name: 'Mega Charizard X', primary_type: 'fire', secondary_type: 'dragon', generation_id: 1, is_legendary: false, is_mythical: false, form_classification: 'mega', hp: 78, attack: 130, defense: 111, special_attack: 130, special_defense: 85, speed: 100, base_stat_total: 634 },
  { id: 10043, species_id: 150, name: 'mewtwo-mega-x', display_name: 'Mega Mewtwo X', primary_type: 'psychic', secondary_type: 'fighting', generation_id: 1, is_legendary: true, is_mythical: false, form_classification: 'mega', hp: 106, attack: 190, defense: 100, special_attack: 154, special_defense: 100, speed: 130, base_stat_total: 780 },
  { id: 10059, species_id: 448, name: 'lucario-mega', display_name: 'Mega Lucario', primary_type: 'fighting', secondary_type: 'steel', generation_id: 4, is_legendary: false, is_mythical: false, form_classification: 'mega', hp: 70, attack: 145, defense: 88, special_attack: 140, special_defense: 70, speed: 112, base_stat_total: 625 },
  { id: 10079, species_id: 384, name: 'rayquaza-mega', display_name: 'Mega Rayquaza', primary_type: 'dragon', secondary_type: 'flying', generation_id: 3, is_legendary: true, is_mythical: false, form_classification: 'mega', hp: 105, attack: 180, defense: 100, special_attack: 180, special_defense: 100, speed: 115, base_stat_total: 780 },
  { id: 10104, species_id: 38, name: 'ninetales-alola', display_name: 'Alolan Ninetales', primary_type: 'ice', secondary_type: 'fairy', generation_id: 1, is_legendary: false, is_mythical: false, form_classification: 'regional', hp: 73, attack: 67, defense: 75, special_attack: 81, special_defense: 100, speed: 109, base_stat_total: 505 },
  { id: 10229, species_id: 59, name: 'arcanine-hisui', display_name: 'Hisuian Arcanine', primary_type: 'fire', secondary_type: 'rock', generation_id: 1, is_legendary: false, is_mythical: false, form_classification: 'regional', hp: 95, attack: 115, defense: 80, special_attack: 95, special_defense: 80, speed: 90, base_stat_total: 555 },
];
