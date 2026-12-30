/**
 * Pokémon Arena 3D — Saved Teams, Story Mode Campaign, Endless Tower & Fair Card Packs
 * Persists cleanly in isolated localStorage keys (without altering existing Draft/Auction storage).
 */

export const ARENA2D_TEAMS_KEY = 'pokearena2d_teams_v1';
export const ARENA2D_STORY_KEY = 'pokearena2d_story_v1';
export const ARENA2D_TOWER_KEY = 'pokearena2d_tower_v1';
export const ARENA2D_PACKS_KEY = 'pokearena2d_packs_v1';
export const ARENA2D_HISTORY_KEY = 'pokearena2d_history_v1';

function readJson(key, fallback) {
  if (typeof window === 'undefined' || !window.localStorage) return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or private mode issues
  }
}

export function getStarterPokemonRoster() {
  const buildMon = (id, name, primaryType, secondaryType, stats, abilityName, moves) => ({
    id,
    species_id: id,
    name: name.toLowerCase().replace(/\s+/g, '-'),
    display_name: name,
    primary_type: primaryType,
    secondary_type: secondaryType,
    form_classification: id > 10000 ? 'mega' : 'default',
    generation_id: 1,
    is_legendary: [144, 145, 146, 150, 384].includes(id),
    is_mythical: id === 151,
    base_stat_total: stats.hp + stats.atk + stats.def + stats.spa + stats.spd + stats.spe,
    official_artwork_url: `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png`,
    front_default_sprite: `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${id}.png`,
    pokemon_stats: {
      hp: stats.hp,
      attack: stats.atk,
      defense: stats.def,
      special_attack: stats.spa,
      special_defense: stats.spd,
      speed: stats.spe,
      base_stat_total: stats.hp + stats.atk + stats.def + stats.spa + stats.spd + stats.spe,
    },
    pokemon_abilities: [
      {
        slot: 1,
        is_hidden: false,
        abilities: {
          name: abilityName.toLowerCase().replace(/\s+/g, '-'),
          display_name: abilityName,
        },
      },
    ],
    pokemon_moves: moves.map((m, idx) => ({
      move_id: m.id || id * 10 + idx,
      moves: {
        id: m.id || id * 10 + idx,
        name: m.name.toLowerCase().replace(/\s+/g, '-'),
        display_name: m.name,
        type_name: m.type,
        damage_class: m.class,
        power: m.power,
        accuracy: m.acc ?? 100,
        pp: m.pp ?? 15,
        priority: m.prio ?? 0,
        short_effect: m.effect || `${m.class} ${m.type} technique.`,
      },
    })),
  });

  return [
    buildMon(6, 'Charizard', 'fire', 'flying', { hp: 78, atk: 84, def: 78, spa: 109, spd: 85, spe: 100 }, 'Blaze', [
      { id: 53, name: 'Flamethrower', type: 'fire', class: 'special', power: 90, acc: 100 },
      { id: 403, name: 'Air Slash', type: 'flying', class: 'special', power: 75, acc: 95 },
      { id: 337, name: 'Dragon Claw', type: 'dragon', class: 'physical', power: 80, acc: 100 },
      { id: 249, name: 'Solar Beam', type: 'grass', class: 'special', power: 110, acc: 90 },
    ]),
    buildMon(9, 'Blastoise', 'water', null, { hp: 79, atk: 83, def: 100, spa: 85, spd: 105, spe: 78 }, 'Torrent', [
      { id: 57, name: 'Surf', type: 'water', class: 'special', power: 90, acc: 100 },
      { id: 58, name: 'Ice Beam', type: 'ice', class: 'special', power: 90, acc: 100 },
      { id: 396, name: 'Aura Sphere', type: 'fighting', class: 'special', power: 80, acc: 100 },
      { id: 401, name: 'Aqua Tail', type: 'water', class: 'physical', power: 90, acc: 90 },
    ]),
    buildMon(3, 'Venusaur', 'grass', 'poison', { hp: 80, atk: 82, def: 83, spa: 100, spd: 100, spe: 80 }, 'Overgrow', [
      { id: 438, name: 'Energy Ball', type: 'grass', class: 'special', power: 90, acc: 100 },
      { id: 188, name: 'Sludge Bomb', type: 'poison', class: 'special', power: 90, acc: 100 },
      { id: 89, name: 'Earthquake', type: 'ground', class: 'physical', power: 100, acc: 100 },
      { id: 235, name: 'Synthesis', type: 'grass', class: 'status', power: null, acc: null, effect: 'Restores 50% max HP.' },
    ]),
    buildMon(25, 'Pikachu', 'electric', null, { hp: 55, atk: 75, def: 50, spa: 90, spd: 60, spe: 110 }, 'Static', [
      { id: 85, name: 'Thunderbolt', type: 'electric', class: 'special', power: 90, acc: 100 },
      { id: 98, name: 'Quick Attack', type: 'normal', class: 'physical', power: 40, acc: 100, prio: 1 },
      { id: 231, name: 'Iron Tail', type: 'steel', class: 'physical', power: 95, acc: 80 },
      { id: 86, name: 'Thunder Wave', type: 'electric', class: 'status', power: null, acc: 90, effect: 'Paralyzes the target.' },
    ]),
    buildMon(94, 'Gengar', 'ghost', 'poison', { hp: 60, atk: 65, def: 60, spa: 130, spd: 75, spe: 110 }, 'Levitate', [
      { id: 247, name: 'Shadow Ball', type: 'ghost', class: 'special', power: 80, acc: 100 },
      { id: 188, name: 'Sludge Bomb', type: 'poison', class: 'special', power: 90, acc: 100 },
      { id: 411, name: 'Focus Blast', type: 'fighting', class: 'special', power: 110, acc: 75 },
      { id: 261, name: 'Will-O-Wisp', type: 'fire', class: 'status', power: null, acc: 85, effect: 'Burns the target.' },
    ]),
    buildMon(448, 'Lucario', 'fighting', 'steel', { hp: 70, atk: 110, def: 70, spa: 115, spd: 70, spe: 90 }, 'Adaptability', [
      { id: 396, name: 'Aura Sphere', type: 'fighting', class: 'special', power: 80, acc: 100 },
      { id: 418, name: 'Bullet Punch', type: 'steel', class: 'physical', power: 40, acc: 100, prio: 1 },
      { id: 370, name: 'Close Combat', type: 'fighting', class: 'physical', power: 120, acc: 100 },
      { id: 14, name: 'Swords Dance', type: 'normal', class: 'status', power: null, acc: null, effect: 'Raises Attack sharply.' },
    ]),
    buildMon(149, 'Dragonite', 'dragon', 'flying', { hp: 91, atk: 134, def: 95, spa: 100, spd: 100, spe: 80 }, 'Multiscale', [
      { id: 337, name: 'Dragon Claw', type: 'dragon', class: 'physical', power: 80, acc: 100 },
      { id: 406, name: 'Dragon Pulse', type: 'dragon', class: 'special', power: 85, acc: 100 },
      { id: 245, name: 'Extreme Speed', type: 'normal', class: 'physical', power: 80, acc: 100, prio: 2 },
      { id: 349, name: 'Dragon Dance', type: 'dragon', class: 'status', power: null, acc: null, effect: 'Raises Attack and Speed.' },
    ]),
    buildMon(130, 'Gyarados', 'water', 'flying', { hp: 95, atk: 125, def: 79, spa: 60, spd: 100, spe: 81 }, 'Intimidate', [
      { id: 127, name: 'Waterfall', type: 'water', class: 'physical', power: 80, acc: 100 },
      { id: 242, name: 'Crunch', type: 'dark', class: 'physical', power: 80, acc: 100 },
      { id: 423, name: 'Ice Fang', type: 'ice', class: 'physical', power: 65, acc: 95 },
      { id: 89, name: 'Earthquake', type: 'ground', class: 'physical', power: 100, acc: 100 },
    ]),
    buildMon(143, 'Snorlax', 'normal', null, { hp: 160, atk: 110, def: 65, spa: 65, spd: 110, spe: 30 }, 'Thick Fat', [
      { id: 34, name: 'Body Slam', type: 'normal', class: 'physical', power: 85, acc: 100 },
      { id: 242, name: 'Crunch', type: 'dark', class: 'physical', power: 80, acc: 100 },
      { id: 484, name: 'Heavy Slam', type: 'steel', class: 'physical', power: 90, acc: 100 },
      { id: 156, name: 'Rest', type: 'psychic', class: 'status', power: null, acc: null, effect: 'Recovers HP.' },
    ]),
    buildMon(150, 'Mewtwo', 'psychic', null, { hp: 106, atk: 110, def: 90, spa: 154, spd: 90, spe: 130 }, 'Pressure', [
      { id: 94, name: 'Psychic', type: 'psychic', class: 'special', power: 90, acc: 100 },
      { id: 396, name: 'Aura Sphere', type: 'fighting', class: 'special', power: 80, acc: 100 },
      { id: 58, name: 'Ice Beam', type: 'ice', class: 'special', power: 90, acc: 100 },
      { id: 347, name: 'Calm Mind', type: 'psychic', class: 'status', power: null, acc: null, effect: 'Raises Sp. Atk & Sp. Def.' },
    ]),
  ];
}

// ---------------------------------------------------------------------------
// Saved Teams CRUD
// ---------------------------------------------------------------------------
export function buildDefaultSavedTeams() {
  const starters = getStarterPokemonRoster();
  return [
    {
      id: 'team-1',
      name: 'Kanto Trio',
      teamSize: 3,
      arenaKey: 'grass',
      roster: [starters[0], starters[1], starters[2]],
      updatedAt: Date.now(),
    },
    {
      id: 'team-2',
      name: 'Strike Squad',
      teamSize: 3,
      arenaKey: 'volcano',
      roster: [starters[5], starters[4], starters[6]],
      updatedAt: Date.now(),
    },
    {
      id: 'team-3',
      name: 'Storm & Titan',
      teamSize: 3,
      arenaKey: 'seaside',
      roster: [starters[3], starters[7], starters[8]],
      updatedAt: Date.now(),
    },
  ];
}

export function loadSavedArenaTeams() {
  const loaded = readJson(ARENA2D_TEAMS_KEY, null);
  if (Array.isArray(loaded) && loaded.length > 0) return loaded;
  const defaults = buildDefaultSavedTeams();
  writeJson(ARENA2D_TEAMS_KEY, defaults);
  return defaults;
}

export function saveArenaTeamSlot(teamObj) {
  const teams = loadSavedArenaTeams();
  const cleanName = String(teamObj?.name || 'Custom Squad').trim().slice(0, 28) || 'Custom Squad';
  const entry = {
    id: teamObj?.id || `team-${Date.now()}`,
    name: cleanName,
    teamSize: Number(teamObj?.teamSize || teamObj?.roster?.length || 3),
    arenaKey: teamObj?.arenaKey || 'grass',
    roster: Array.isArray(teamObj?.roster) ? teamObj.roster : [],
    updatedAt: Date.now(),
  };
  const idx = teams.findIndex((t) => t.id === entry.id);
  const next = idx >= 0 ? teams.map((t, i) => (i === idx ? entry : t)) : [entry, ...teams];
  writeJson(ARENA2D_TEAMS_KEY, next);
  return next;
}

export function deleteArenaTeamSlot(teamId) {
  const teams = loadSavedArenaTeams().filter((t) => t.id !== teamId);
  const next = teams.length > 0 ? teams : buildDefaultSavedTeams();
  writeJson(ARENA2D_TEAMS_KEY, next);
  return next;
}

// ---------------------------------------------------------------------------
// Story Mode Chapters & Persistence
// ---------------------------------------------------------------------------
export const ARENA_STORY_CHAPTERS = Object.freeze([
  {
    id: 'ch-1',
    stage: 1,
    title: 'Chapter 1: Meadow Challenger',
    trainerName: 'Ranger Leo',
    arenaKey: 'grass',
    difficulty: 'easy',
    rewardTokens: 2,
    description: 'Prove your tactical movement & basic type matchups on the sunlit Grass Meadow.',
    pokemonIds: [25, 3, 9],
  },
  {
    id: 'ch-2',
    stage: 2,
    title: 'Chapter 2: Seaside Surge',
    trainerName: 'Captain Marina',
    arenaKey: 'seaside',
    difficulty: 'normal',
    rewardTokens: 3,
    description: 'Overcome rain-boosted hydro projectiles along the Azure Coastline.',
    pokemonIds: [9, 130, 25],
  },
  {
    id: 'ch-3',
    stage: 3,
    title: 'Chapter 3: Obsidian Trial',
    trainerName: 'Pyromancer Kai',
    arenaKey: 'volcano',
    difficulty: 'hard',
    rewardTokens: 4,
    description: 'Outmaneuver scorching sun-boosted strikers inside the Volcano Caldera.',
    pokemonIds: [6, 448, 149],
  },
  {
    id: 'ch-4',
    stage: 4,
    title: 'Chapter 4: Summit Bastion',
    trainerName: 'Glacier Sage Freya',
    arenaKey: 'ice',
    difficulty: 'hard',
    rewardTokens: 5,
    description: 'Break through hail-shielded walls and phantom counters at Glacier Summit.',
    pokemonIds: [94, 143, 9],
  },
  {
    id: 'ch-5',
    stage: 5,
    title: 'Chapter 5: Indigo Apex',
    trainerName: 'Grand Champion Lance',
    arenaKey: 'ruins',
    difficulty: 'expert',
    rewardTokens: 8,
    description: 'Defeat the undefeated Arena Grand Champion across ancient sandstone ruins.',
    pokemonIds: [150, 149, 448],
  },
]);

export function loadStoryProgress() {
  return readJson(ARENA2D_STORY_KEY, {
    unlockedStage: 1,
    completedStages: {},
    totalWins: 0,
  });
}

export function recordStoryStageVictory(stageNumber, { stars = 3, rewardTokens = 2 } = {}) {
  const prev = loadStoryProgress();
  const next = {
    unlockedStage: Math.max(prev.unlockedStage || 1, Math.min(ARENA_STORY_CHAPTERS.length, stageNumber + 1)),
    completedStages: {
      ...(prev.completedStages || {}),
      [stageNumber]: {
        stars: Math.max(stars, prev.completedStages?.[stageNumber]?.stars || 0),
        completedAt: Date.now(),
      },
    },
    totalWins: (prev.totalWins || 0) + 1,
  };
  writeJson(ARENA2D_STORY_KEY, next);
  grantPackTokens(rewardTokens);
  return next;
}

// ---------------------------------------------------------------------------
// Endless Tower Progression & Persistence
// ---------------------------------------------------------------------------
export function getTowerFloorConfig(floor = 1) {
  const f = Math.max(1, Number(floor) || 1);
  const difficulty = f <= 2 ? 'easy' : f <= 5 ? 'normal' : f <= 9 ? 'hard' : 'expert';
  const arenas = ['grass', 'forest', 'seaside', 'volcano', 'ice', 'ruins'];
  const arenaKey = arenas[(f - 1) % arenas.length];
  return {
    floor: f,
    difficulty,
    arenaKey,
    opponentName: `Tower Guardian #${f}`,
    rewardTokens: f % 3 === 0 ? 3 : 1,
  };
}

export function loadTowerProgress() {
  return readJson(ARENA2D_TOWER_KEY, {
    bestFloor: 1,
    bestScore: 0,
    currentFloor: 1,
    currentScore: 0,
    activeRunTeam: null,
  });
}

export function saveTowerProgress(next) {
  writeJson(ARENA2D_TOWER_KEY, next);
  return next;
}

// ---------------------------------------------------------------------------
// Card Packs & Fair Collection
// ---------------------------------------------------------------------------
export function loadPackState() {
  const fallback = {
    tokens: 5,
    openedPacks: 0,
    duplicatesShards: 0,
    collection: {},
    recentPulls: [],
  };
  return readJson(ARENA2D_PACKS_KEY, fallback);
}

export function grantPackTokens(amount = 1) {
  const prev = loadPackState();
  const next = {
    ...prev,
    tokens: Math.max(0, (prev.tokens || 0) + Number(amount || 0)),
  };
  writeJson(ARENA2D_PACKS_KEY, next);
  return next;
}

export function openArenaBoosterPack(candidatePool = []) {
  const state = loadPackState();
  if ((state.tokens || 0) < 1) {
    throw new Error('You need at least 1 Pack Token. Earn tokens in Quick Battle, VS CPU, Story Mode, or Endless Tower.');
  }
  const source = candidatePool.length > 0 ? candidatePool : getStarterPokemonRoster();
  const pulls = [];
  const nextCollection = { ...(state.collection || {}) };
  let newShards = 0;

  for (let i = 0; i < 3; i += 1) {
    const mon = source[Math.floor(Math.random() * source.length)];
    const bst = Number(mon.base_stat_total ?? mon.pokemon_stats?.base_stat_total ?? 450);
    const rarity =
      mon.is_mythical || mon.is_legendary || bst >= 600
        ? 'Mythic'
        : bst >= 520 || mon.form_classification === 'mega'
          ? 'Rare'
          : bst >= 420
            ? 'Uncommon'
            : 'Common';
    const existing = nextCollection[mon.id];
    const isDuplicate = Boolean(existing);
    if (isDuplicate) newShards += 1;
    nextCollection[mon.id] = {
      id: mon.id,
      display_name: mon.display_name,
      primary_type: mon.primary_type,
      secondary_type: mon.secondary_type || null,
      artwork_url: mon.official_artwork_url || mon.front_default_sprite,
      rarity,
      count: (existing?.count || 0) + 1,
    };
    pulls.push({ ...nextCollection[mon.id], isDuplicate });
  }

  const nextState = {
    tokens: state.tokens - 1,
    openedPacks: (state.openedPacks || 0) + 1,
    duplicatesShards: (state.duplicatesShards || 0) + newShards,
    collection: nextCollection,
    recentPulls: pulls,
  };
  writeJson(ARENA2D_PACKS_KEY, nextState);
  return { state: nextState, pulls };
}

// ---------------------------------------------------------------------------
// Arena 3D Match History
// ---------------------------------------------------------------------------
export function loadArena2DHistory() {
  return readJson(ARENA2D_HISTORY_KEY, []);
}

export function recordArena2DMatchHistory(entry) {
  const prev = loadArena2DHistory();
  const next = [{ id: `a2d-hist-${Date.now()}`, recordedAt: Date.now(), ...entry }, ...prev].slice(0, 30);
  writeJson(ARENA2D_HISTORY_KEY, next);
  return next;
}
