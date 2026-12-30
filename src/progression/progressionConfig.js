/**
 * Centralized Pokémon Trainer Progression Configuration (Phases 3–11).
 * All XP values, level curve constants, starter options, milestone tiers,
 * daily missions, weekly challenges, achievements, and anti-abuse limits live here
 * so balancing can be tuned without rewriting game modes.
 */

export const MAX_TRAINER_LEVEL = 100;
export const MIN_TRAINER_LEVEL = 1;

export const PROGRESSION_GAME_MODES = {
  POKEDRAFT: 'pokedraft',
  POKEAUCTION: 'pokeauction',
  CLASSIC_BATTLE: 'classic_battle',
  ARENA_2D: 'arena_2d',
  POKEMON_SCALE: 'pokemon_scale',
};

/**
 * Centralized XP reward table matching specification defaults.
 * Every reward is enforced and mirrored on the server in SQL progression_config.
 */
export const XP_REWARD_TABLE = {
  gameplay: {
    pokedraft: { completionXp: 25, victoryBonusXp: 10, label: 'PokéDraft' },
    pokeauction: { completionXp: 25, victoryBonusXp: 10, label: 'PokéAuction' },
    classic_battle: { completionXp: 20, victoryBonusXp: 10, label: 'Classic Battle' },
    arena_2d: { completionXp: 30, victoryBonusXp: 10, label: 'Pokémon Arena 3D' },
    pokemon_scale: {
      completionXp: 10,
      victoryBonusXp: 0,
      mysteryIdentifyBonusXp: 10,
      label: 'Pokémon Scale',
    },
  },
  missions: {
    dailyMinXp: 20,
    dailyMaxXp: 50,
    weeklyMinXp: 100,
    weeklyMaxXp: 250,
  },
  antiAbuse: {
    dailyCpuRewardLimit: 10,
    dailyOneDeviceRewardLimit: 5,
    oneDeviceXpMultiplier: 0.6,
    sameOpponentFullRewardLimit: 5,
    sameOpponentReducedRewardLimit: 10,
    sameOpponentReducedMultiplier: 0.5,
    minSecondsBetweenClaims: 10,
    guestLinkMaxMatches: 40,
  },
};

/**
 * Balanced tiered XP-per-level curve (Levels 1–100):
 * - Levels 1–19: approachable onboarding (75 → 255 XP per level, cum L20 ≈ 3,150 XP)
 * - Levels 20–49: steady commitment (290 → 740 XP per level, cum L50 ≈ 18,450 XP)
 * - Levels 50–79: challenging climb (800 → 1,620 XP per level, cum L80 ≈ 54,450 XP)
 * - Levels 80–99: dedicated mastery (1,720 → 3,100 XP per level, cum L100 ≈ 101,850 XP)
 */
export const LEVEL_CURVE_TIERS = [
  { minLevel: 1, maxLevel: 19, baseXp: 75, stepXp: 10 },
  { minLevel: 20, maxLevel: 49, baseXp: 290, stepXp: 15 },
  { minLevel: 50, maxLevel: 79, baseXp: 800, stepXp: 28 },
  { minLevel: 80, maxLevel: 99, baseXp: 1720, stepXp: 72 },
];

export const TRAINER_RANK_TITLES = [
  { minLevel: 1, maxLevel: 9, title: 'Rookie Trainer', badgeColor: 'text-slate-200 border-slate-600 bg-slate-800/80' },
  { minLevel: 10, maxLevel: 19, title: 'Gym Challenger', badgeColor: 'text-emerald-200 border-emerald-400/45 bg-emerald-500/15' },
  { minLevel: 20, maxLevel: 29, title: 'Ace Tactician', badgeColor: 'text-cyan-200 border-cyan-400/45 bg-cyan-500/15' },
  { minLevel: 30, maxLevel: 49, title: 'Veteran Ranger', badgeColor: 'text-sky-200 border-sky-400/45 bg-sky-500/15' },
  { minLevel: 50, maxLevel: 69, title: 'Elite Commander', badgeColor: 'text-violet-200 border-violet-400/45 bg-violet-500/15' },
  { minLevel: 70, maxLevel: 89, title: 'Grand Frontier Master', badgeColor: 'text-orange-200 border-orange-400/45 bg-orange-500/15' },
  { minLevel: 90, maxLevel: 99, title: 'Apex Champion', badgeColor: 'text-amber-200 border-amber-400/60 bg-amber-400/20' },
  { minLevel: 100, maxLevel: 100, title: 'Ultimate Arena Sovereign', badgeColor: 'text-yellow-100 border-yellow-300/80 bg-gradient-to-r from-amber-500/35 to-yellow-400/25' },
];

/**
 * Level 1 Starter Selection — exact four iconic starters with official PokéAPI IDs & artwork.
 */
export const LEVEL_1_STARTERS = [
  {
    id: 4,
    speciesId: 4,
    avatarKey: 'charmander',
    name: 'charmander',
    displayName: 'Charmander',
    primaryType: 'fire',
    secondaryType: null,
    description: 'The Flame Pokémon. Its tail flame reflects its life force and battle spirit.',
    baseStats: { hp: 39, attack: 52, defense: 43, special_attack: 60, special_defense: 50, speed: 65, bst: 309 },
    artworkUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/4.png',
    familyIds: [4, 5, 6],
  },
  {
    id: 7,
    speciesId: 7,
    avatarKey: 'squirtle',
    name: 'squirtle',
    displayName: 'Squirtle',
    primaryType: 'water',
    secondaryType: null,
    description: 'The Tiny Turtle Pokémon. Uses its streamlined shell to launch high-speed hydro strikes.',
    baseStats: { hp: 44, attack: 48, defense: 65, special_attack: 50, special_defense: 64, speed: 43, bst: 314 },
    artworkUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/7.png',
    familyIds: [7, 8, 9],
  },
  {
    id: 1,
    speciesId: 1,
    avatarKey: 'bulbasaur',
    name: 'bulbasaur',
    displayName: 'Bulbasaur',
    primaryType: 'grass',
    secondaryType: 'poison',
    description: 'The Seed Pokémon. Carries a sunlit seed that grows in strength alongside its trainer.',
    baseStats: { hp: 45, attack: 49, defense: 49, special_attack: 65, special_defense: 65, speed: 45, bst: 318 },
    artworkUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/1.png',
    familyIds: [1, 2, 3],
  },
  {
    id: 25,
    speciesId: 25,
    avatarKey: 'pikachu',
    name: 'pikachu',
    displayName: 'Pikachu',
    primaryType: 'electric',
    secondaryType: null,
    description: 'The Mouse Pokémon. Stores intense electric charges in its cheeks for lightning speed.',
    baseStats: { hp: 35, attack: 55, defense: 40, special_attack: 50, special_defense: 50, speed: 90, bst: 320 },
    artworkUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/25.png',
    familyIds: [172, 25, 26],
  },
];

/**
 * Canonical evolution unlock stages for the 4 Level 1 starters based strictly on PokéAPI data.
 * Alternate / Mega / Gigantamax forms remain strictly independent and only unlock if present in DB catalogue.
 */
export const STARTER_EVOLUTION_MILESTONES = {
  1: [
    { speciesId: 1, pokemonId: 1, displayName: 'Bulbasaur', stageLabel: 'Starter', unlockLevel: 1, isForm: false },
    { speciesId: 2, pokemonId: 2, displayName: 'Ivysaur', stageLabel: 'Stage 2', unlockLevel: 14, isForm: false },
    { speciesId: 3, pokemonId: 3, displayName: 'Venusaur', stageLabel: 'Stage 3', unlockLevel: 28, isForm: false },
    { speciesId: 3, pokemonId: 10033, displayName: 'Mega Venusaur', stageLabel: 'Mega Form', unlockLevel: 50, isForm: true },
  ],
  4: [
    { speciesId: 4, pokemonId: 4, displayName: 'Charmander', stageLabel: 'Starter', unlockLevel: 1, isForm: false },
    { speciesId: 5, pokemonId: 5, displayName: 'Charmeleon', stageLabel: 'Stage 2', unlockLevel: 14, isForm: false },
    { speciesId: 6, pokemonId: 6, displayName: 'Charizard', stageLabel: 'Stage 3', unlockLevel: 28, isForm: false },
    { speciesId: 6, pokemonId: 10034, displayName: 'Mega Charizard X', stageLabel: 'Mega Form X', unlockLevel: 50, isForm: true },
    { speciesId: 6, pokemonId: 10035, displayName: 'Mega Charizard Y', stageLabel: 'Mega Form Y', unlockLevel: 55, isForm: true },
  ],
  7: [
    { speciesId: 7, pokemonId: 7, displayName: 'Squirtle', stageLabel: 'Starter', unlockLevel: 1, isForm: false },
    { speciesId: 8, pokemonId: 8, displayName: 'Wartortle', stageLabel: 'Stage 2', unlockLevel: 14, isForm: false },
    { speciesId: 9, pokemonId: 9, displayName: 'Blastoise', stageLabel: 'Stage 3', unlockLevel: 28, isForm: false },
    { speciesId: 9, pokemonId: 10036, displayName: 'Mega Blastoise', stageLabel: 'Mega Form', unlockLevel: 50, isForm: true },
  ],
  25: [
    { speciesId: 25, pokemonId: 25, displayName: 'Pikachu', stageLabel: 'Starter', unlockLevel: 1, isForm: false },
    { speciesId: 26, pokemonId: 26, displayName: 'Raichu', stageLabel: 'Evolved Form', unlockLevel: 10, isForm: false },
    { speciesId: 26, pokemonId: 10100, displayName: 'Alolan Raichu', stageLabel: 'Regional Form', unlockLevel: 46, isForm: true },
  ],
};

export const MAIN_MILESTONE_LEVELS = [
  1, 2, 3, 5, 7, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100,
];

export const MYSTERY_MILESTONE_LEVELS = [25, 35, 75, 80, 90, 100];

export const RARITY_TIER_META = {
  basic: { label: 'Basic', weight: 10, badgeClass: 'bg-slate-800 text-slate-200 border-slate-700' },
  starter: { label: 'Starter', weight: 15, badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/40' },
  evolution: { label: 'Evolution', weight: 22, badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-400/40' },
  evolved: { label: 'Evolved', weight: 30, badgeClass: 'bg-cyan-500/15 text-cyan-200 border-cyan-400/40' },
  powerful: { label: 'Battle Ace', weight: 42, badgeClass: 'bg-indigo-500/15 text-indigo-200 border-indigo-400/40' },
  pseudo_legendary: { label: 'Pseudo-Legendary', weight: 55, badgeClass: 'bg-violet-500/20 text-violet-200 border-violet-400/45' },
  mega_evolution: { label: 'Mega Evolution', weight: 68, badgeClass: 'bg-fuchsia-500/20 text-fuchsia-200 border-fuchsia-400/45' },
  special_form: { label: 'Special Form', weight: 72, badgeClass: 'bg-teal-500/20 text-teal-200 border-teal-400/45' },
  legendary: { label: 'Legendary', weight: 80, badgeClass: 'bg-amber-500/20 text-amber-200 border-amber-400/50' },
  mythical: { label: 'Mythical', weight: 84, badgeClass: 'bg-rose-500/20 text-rose-200 border-rose-400/50' },
  mega_mythical: { label: 'Mega Mythical', weight: 88, badgeClass: 'bg-pink-500/20 text-pink-200 border-pink-400/55' },
  elite_legendary: { label: 'Elite Legendary', weight: 92, badgeClass: 'bg-orange-500/20 text-orange-200 border-orange-400/55' },
  ultimate_form: { label: 'Ultimate Form', weight: 96, badgeClass: 'bg-gradient-to-r from-amber-500/25 to-cyan-500/20 text-amber-200 border-amber-300/60' },
  ultimate_deity: { label: 'Ultimate Mythic', weight: 100, badgeClass: 'bg-gradient-to-r from-amber-400/35 to-yellow-300/25 text-yellow-100 border-yellow-300/80' },
  mystery: { label: 'Mystery', weight: 0, badgeClass: 'bg-slate-900 text-cyan-300 border-cyan-400/40' },
};

function artUrl(id) {
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png`;
}

function visibleReward({
  rewardId,
  requiredLevel,
  pokemonId,
  speciesId = pokemonId,
  name,
  displayName,
  primaryType,
  secondaryType = null,
  bst,
  category,
  rarityTier,
  formClassification = 'default',
  isLegendary = false,
  isMythical = false,
}) {
  return {
    rewardId,
    requiredLevel,
    pokemonId,
    speciesId,
    name,
    displayName,
    primaryType,
    secondaryType,
    bst,
    category,
    rarityTier,
    formClassification,
    isLegendary,
    isMythical,
    isMystery: false,
    isUltimateMystery: false,
    artworkUrl: artUrl(pokemonId),
  };
}

function maskedMysteryReward({
  rewardId,
  requiredLevel,
  category,
  mysteryLabel = 'MYSTERY POKÉMON',
  mysterySubtitle = '???',
  isUltimateMystery = false,
}) {
  return {
    rewardId,
    requiredLevel,
    pokemonId: null,
    speciesId: null,
    name: null,
    displayName: mysteryLabel,
    primaryType: null,
    secondaryType: null,
    bst: null,
    category,
    rarityTier: 'mystery',
    formClassification: null,
    isLegendary: false,
    isMythical: false,
    isMystery: true,
    isUltimateMystery,
    mysteryLabel,
    mysterySubtitle,
    artworkUrl: null,
  };
}

/**
 * Expanded 100-Level Pokémon Collection Roadmap (Levels 1–100).
 * Progression: Basic -> Starter Evolutions -> Fully Evolved -> Powerful ->
 * Pseudo-Legendaries -> Mega Evolutions -> Legendaries -> Elite & Ultimate Forms -> Lv.100 Mystery.
 *
 * SECURITY: Mystery levels (25, 35, 75, 80, 90, 100) hold ONLY masked metadata here.
 * Hidden Pokémon identities are never shipped inside this catalog.
 */
export const COLLECTION_REWARD_SCHEDULE = [
  // Levels 2–20: Basic, Eeveelutions & Iconic Evolved Pokémon
  visibleReward({ rewardId: 'col_02_eevee', requiredLevel: 2, pokemonId: 133, name: 'eevee', displayName: 'Eevee', primaryType: 'normal', bst: 325, category: 'Basic Partner', rarityTier: 'basic' }),
  visibleReward({ rewardId: 'col_03_vaporeon', requiredLevel: 3, pokemonId: 134, name: 'vaporeon', displayName: 'Vaporeon', primaryType: 'water', bst: 525, category: 'Eeveelution', rarityTier: 'evolution' }),
  visibleReward({ rewardId: 'col_05_jolteon', requiredLevel: 5, pokemonId: 135, name: 'jolteon', displayName: 'Jolteon', primaryType: 'electric', bst: 525, category: 'Eeveelution', rarityTier: 'evolution' }),
  visibleReward({ rewardId: 'col_07_flareon', requiredLevel: 7, pokemonId: 136, name: 'flareon', displayName: 'Flareon', primaryType: 'fire', bst: 525, category: 'Eeveelution', rarityTier: 'evolution' }),
  visibleReward({ rewardId: 'col_10_raichu', requiredLevel: 10, pokemonId: 26, name: 'raichu', displayName: 'Raichu', primaryType: 'electric', bst: 485, category: 'Evolved Partner', rarityTier: 'evolved' }),
  visibleReward({ rewardId: 'col_12_gengar', requiredLevel: 12, pokemonId: 94, name: 'gengar', displayName: 'Gengar', primaryType: 'ghost', secondaryType: 'poison', bst: 500, category: 'Evolved Ace', rarityTier: 'evolved' }),
  visibleReward({ rewardId: 'col_15_lucario', requiredLevel: 15, pokemonId: 448, name: 'lucario', displayName: 'Lucario', primaryType: 'fighting', secondaryType: 'steel', bst: 525, category: 'Aura Guardian', rarityTier: 'evolved' }),
  visibleReward({ rewardId: 'col_17_arcanine', requiredLevel: 17, pokemonId: 59, name: 'arcanine', displayName: 'Arcanine', primaryType: 'fire', bst: 555, category: 'Evolved Guardian', rarityTier: 'evolved' }),
  visibleReward({ rewardId: 'col_18_scizor', requiredLevel: 18, pokemonId: 212, name: 'scizor', displayName: 'Scizor', primaryType: 'bug', secondaryType: 'steel', bst: 500, category: 'Tactical Steel', rarityTier: 'evolved' }),
  visibleReward({ rewardId: 'col_20_gyarados', requiredLevel: 20, pokemonId: 130, name: 'gyarados', displayName: 'Gyarados', primaryType: 'water', secondaryType: 'flying', bst: 540, category: 'Atrocious Evolution', rarityTier: 'powerful' }),

  // Levels 21–40: Advanced Evolutions, Fan Favorites & Early Pseudo-Legendaries
  visibleReward({ rewardId: 'col_22_aegislash', requiredLevel: 22, pokemonId: 681, name: 'aegislash-shield', displayName: 'Shield Aegislash', primaryType: 'steel', secondaryType: 'ghost', bst: 500, category: 'Royal Blade', rarityTier: 'powerful' }),
  visibleReward({ rewardId: 'col_24_zoroark', requiredLevel: 24, pokemonId: 571, name: 'zoroark', displayName: 'Zoroark', primaryType: 'dark', bst: 510, category: 'Illusion Master', rarityTier: 'powerful' }),
  maskedMysteryReward({ rewardId: 'ms_25_mystery', requiredLevel: 25, category: 'Mystery Discovery' }),
  visibleReward({ rewardId: 'col_27_greninja', requiredLevel: 27, pokemonId: 658, name: 'greninja', displayName: 'Greninja', primaryType: 'water', secondaryType: 'dark', bst: 530, category: 'Shadow Shinobi', rarityTier: 'powerful' }),
  visibleReward({ rewardId: 'col_28_haxorus', requiredLevel: 28, pokemonId: 612, name: 'haxorus', displayName: 'Haxorus', primaryType: 'dragon', bst: 540, category: 'Axe Jaw Dragon', rarityTier: 'powerful' }),
  visibleReward({ rewardId: 'col_30_volcarona', requiredLevel: 30, pokemonId: 637, name: 'volcarona', displayName: 'Volcarona', primaryType: 'bug', secondaryType: 'fire', bst: 550, category: 'Sun Flame', rarityTier: 'powerful' }),
  visibleReward({ rewardId: 'col_33_dragonite', requiredLevel: 33, pokemonId: 149, name: 'dragonite', displayName: 'Dragonite', primaryType: 'dragon', secondaryType: 'flying', bst: 600, category: 'Pseudo-Legendary', rarityTier: 'pseudo_legendary' }),
  maskedMysteryReward({ rewardId: 'ms_35_mystery', requiredLevel: 35, category: 'Mystery Discovery' }),
  visibleReward({ rewardId: 'col_37_tyranitar', requiredLevel: 37, pokemonId: 248, name: 'tyranitar', displayName: 'Tyranitar', primaryType: 'rock', secondaryType: 'dark', bst: 600, category: 'Pseudo-Legendary', rarityTier: 'pseudo_legendary' }),
  visibleReward({ rewardId: 'col_39_salamence', requiredLevel: 39, pokemonId: 373, name: 'salamence', displayName: 'Salamence', primaryType: 'dragon', secondaryType: 'flying', bst: 600, category: 'Pseudo-Legendary', rarityTier: 'pseudo_legendary' }),
  visibleReward({ rewardId: 'col_40_metagross', requiredLevel: 40, pokemonId: 376, name: 'metagross', displayName: 'Metagross', primaryType: 'steel', secondaryType: 'psychic', bst: 600, category: 'Pseudo-Legendary', rarityTier: 'pseudo_legendary' }),

  // Levels 41–60: Late Pseudo-Legendaries & Mega Evolutions
  visibleReward({ rewardId: 'col_42_hydreigon', requiredLevel: 42, pokemonId: 635, name: 'hydreigon', displayName: 'Hydreigon', primaryType: 'dark', secondaryType: 'dragon', bst: 600, category: 'Pseudo-Legendary', rarityTier: 'pseudo_legendary' }),
  visibleReward({ rewardId: 'col_44_goodra', requiredLevel: 44, pokemonId: 706, name: 'goodra', displayName: 'Goodra', primaryType: 'dragon', bst: 600, category: 'Pseudo-Legendary', rarityTier: 'pseudo_legendary' }),
  visibleReward({ rewardId: 'col_45_kommo_o', requiredLevel: 45, pokemonId: 784, name: 'kommo-o', displayName: 'Kommo-o', primaryType: 'dragon', secondaryType: 'fighting', bst: 600, category: 'Pseudo-Legendary', rarityTier: 'pseudo_legendary' }),
  visibleReward({ rewardId: 'col_47_dragapult', requiredLevel: 47, pokemonId: 887, name: 'dragapult', displayName: 'Dragapult', primaryType: 'dragon', secondaryType: 'ghost', bst: 600, category: 'Pseudo-Legendary', rarityTier: 'pseudo_legendary' }),
  visibleReward({ rewardId: 'col_50_mega_charizard_x', requiredLevel: 50, pokemonId: 10034, speciesId: 6, name: 'charizard-mega-x', displayName: 'Mega Charizard X', primaryType: 'fire', secondaryType: 'dragon', bst: 634, category: 'Mega Evolution', rarityTier: 'mega_evolution', formClassification: 'mega' }),
  visibleReward({ rewardId: 'col_52_mega_gyarados', requiredLevel: 52, pokemonId: 10041, speciesId: 130, name: 'gyarados-mega', displayName: 'Mega Gyarados', primaryType: 'water', secondaryType: 'dark', bst: 640, category: 'Mega Evolution', rarityTier: 'mega_evolution', formClassification: 'mega' }),
  visibleReward({ rewardId: 'col_54_mega_lucario', requiredLevel: 54, pokemonId: 10059, speciesId: 448, name: 'lucario-mega', displayName: 'Mega Lucario', primaryType: 'fighting', secondaryType: 'steel', bst: 625, category: 'Mega Evolution', rarityTier: 'mega_evolution', formClassification: 'mega' }),
  visibleReward({ rewardId: 'col_55_mega_charizard_y', requiredLevel: 55, pokemonId: 10035, speciesId: 6, name: 'charizard-mega-y', displayName: 'Mega Charizard Y', primaryType: 'fire', secondaryType: 'flying', bst: 634, category: 'Mega Evolution', rarityTier: 'mega_evolution', formClassification: 'mega' }),
  visibleReward({ rewardId: 'col_57_mega_garchomp', requiredLevel: 57, pokemonId: 10058, speciesId: 445, name: 'garchomp-mega', displayName: 'Mega Garchomp', primaryType: 'dragon', secondaryType: 'ground', bst: 700, category: 'Mega Evolution', rarityTier: 'mega_evolution', formClassification: 'mega' }),
  visibleReward({ rewardId: 'col_58_mega_tyranitar', requiredLevel: 58, pokemonId: 10049, speciesId: 248, name: 'tyranitar-mega', displayName: 'Mega Tyranitar', primaryType: 'rock', secondaryType: 'dark', bst: 700, category: 'Mega Evolution', rarityTier: 'mega_evolution', formClassification: 'mega' }),
  visibleReward({ rewardId: 'col_59_mega_metagross', requiredLevel: 59, pokemonId: 10076, speciesId: 376, name: 'metagross-mega', displayName: 'Mega Metagross', primaryType: 'steel', secondaryType: 'psychic', bst: 700, category: 'Mega Evolution', rarityTier: 'mega_evolution', formClassification: 'mega' }),
  visibleReward({ rewardId: 'col_60_mega_salamence', requiredLevel: 60, pokemonId: 10089, speciesId: 373, name: 'salamence-mega', displayName: 'Mega Salamence', primaryType: 'dragon', secondaryType: 'flying', bst: 700, category: 'Mega Evolution', rarityTier: 'mega_evolution', formClassification: 'mega' }),

  // Levels 61–75: Legendary Pokémon & Special Formes
  visibleReward({ rewardId: 'col_61_zygarde_10', requiredLevel: 61, pokemonId: 10181, speciesId: 718, name: 'zygarde-10', displayName: '10% Zygarde', primaryType: 'dragon', secondaryType: 'ground', bst: 486, category: 'Legendary Forme', rarityTier: 'special_form', formClassification: 'alternate', isLegendary: true }),
  visibleReward({ rewardId: 'col_62_diancie', requiredLevel: 62, pokemonId: 719, name: 'diancie', displayName: 'Diancie', primaryType: 'rock', secondaryType: 'fairy', bst: 600, category: 'Mythical Jewel', rarityTier: 'mythical', isMythical: true }),
  visibleReward({ rewardId: 'col_64_necrozma', requiredLevel: 64, pokemonId: 800, name: 'necrozma', displayName: 'Necrozma', primaryType: 'psychic', bst: 600, category: 'Prism Legendary', rarityTier: 'legendary', isLegendary: true }),
  visibleReward({ rewardId: 'col_65_lugia', requiredLevel: 65, pokemonId: 249, name: 'lugia', displayName: 'Lugia', primaryType: 'psychic', secondaryType: 'flying', bst: 680, category: 'Tower Guardian', rarityTier: 'legendary', isLegendary: true }),
  visibleReward({ rewardId: 'col_66_ho_oh', requiredLevel: 66, pokemonId: 250, name: 'ho-oh', displayName: 'Ho-Oh', primaryType: 'fire', secondaryType: 'flying', bst: 680, category: 'Rainbow Guardian', rarityTier: 'legendary', isLegendary: true }),
  visibleReward({ rewardId: 'col_67_reshiram', requiredLevel: 67, pokemonId: 643, name: 'reshiram', displayName: 'Reshiram', primaryType: 'dragon', secondaryType: 'fire', bst: 680, category: 'Vast White', rarityTier: 'legendary', isLegendary: true }),
  visibleReward({ rewardId: 'col_68_zekrom', requiredLevel: 68, pokemonId: 644, name: 'zekrom', displayName: 'Zekrom', primaryType: 'dragon', secondaryType: 'electric', bst: 680, category: 'Deep Black', rarityTier: 'legendary', isLegendary: true }),
  visibleReward({ rewardId: 'col_69_kyurem', requiredLevel: 69, pokemonId: 646, name: 'kyurem', displayName: 'Kyurem', primaryType: 'dragon', secondaryType: 'ice', bst: 660, category: 'Boundary Dragon', rarityTier: 'legendary', isLegendary: true }),
  visibleReward({ rewardId: 'col_70_xerneas', requiredLevel: 70, pokemonId: 716, name: 'xerneas', displayName: 'Active Xerneas', primaryType: 'fairy', bst: 680, category: 'Life Legendary', rarityTier: 'legendary', isLegendary: true }),
  visibleReward({ rewardId: 'col_71_yveltal', requiredLevel: 71, pokemonId: 717, name: 'yveltal', displayName: 'Yveltal', primaryType: 'dark', secondaryType: 'flying', bst: 680, category: 'Destruction Legendary', rarityTier: 'legendary', isLegendary: true }),
  visibleReward({ rewardId: 'col_72_zygarde_50', requiredLevel: 72, pokemonId: 718, speciesId: 718, name: 'zygarde-50', displayName: 'Zygarde (50% Forme)', primaryType: 'dragon', secondaryType: 'ground', bst: 600, category: 'Order Legendary', rarityTier: 'legendary', isLegendary: true }),
  visibleReward({ rewardId: 'col_73_solgaleo', requiredLevel: 73, pokemonId: 791, name: 'solgaleo', displayName: 'Solgaleo', primaryType: 'psychic', secondaryType: 'steel', bst: 680, category: 'Sun Emissary', rarityTier: 'legendary', isLegendary: true }),
  visibleReward({ rewardId: 'col_74_lunala', requiredLevel: 74, pokemonId: 792, name: 'lunala', displayName: 'Lunala', primaryType: 'psychic', secondaryType: 'ghost', bst: 680, category: 'Moon Emissary', rarityTier: 'legendary', isLegendary: true }),
  maskedMysteryReward({ rewardId: 'ms_75_mystery', requiredLevel: 75, category: 'Mystery Legendary Form' }),

  // Levels 76–95: Elite Legendaries, Fusions & Ultimate Special Forms
  visibleReward({ rewardId: 'col_76_dialga', requiredLevel: 76, pokemonId: 483, name: 'dialga', displayName: 'Dialga', primaryType: 'steel', secondaryType: 'dragon', bst: 680, category: 'Temporal Sovereign', rarityTier: 'elite_legendary', isLegendary: true }),
  visibleReward({ rewardId: 'col_77_palkia', requiredLevel: 77, pokemonId: 484, name: 'palkia', displayName: 'Palkia', primaryType: 'water', secondaryType: 'dragon', bst: 680, category: 'Spatial Sovereign', rarityTier: 'elite_legendary', isLegendary: true }),
  visibleReward({ rewardId: 'col_78_giratina', requiredLevel: 78, pokemonId: 487, name: 'giratina-altered', displayName: 'Giratina', primaryType: 'ghost', secondaryType: 'dragon', bst: 680, category: 'Renegade Sovereign', rarityTier: 'elite_legendary', isLegendary: true }),
  visibleReward({ rewardId: 'col_79_kyogre', requiredLevel: 79, pokemonId: 382, name: 'kyogre', displayName: 'Kyogre', primaryType: 'water', bst: 670, category: 'Sea Basin', rarityTier: 'elite_legendary', isLegendary: true }),
  maskedMysteryReward({ rewardId: 'ms_80_mystery', requiredLevel: 80, category: 'Elite Mystery Anomaly' }),
  visibleReward({ rewardId: 'col_82_groudon', requiredLevel: 82, pokemonId: 383, name: 'groudon', displayName: 'Groudon', primaryType: 'ground', bst: 670, category: 'Continent Titan', rarityTier: 'elite_legendary', isLegendary: true }),
  visibleReward({ rewardId: 'col_84_primal_groudon', requiredLevel: 84, pokemonId: 10078, speciesId: 383, name: 'groudon-primal', displayName: 'Primal Groudon', primaryType: 'ground', secondaryType: 'fire', bst: 770, category: 'Primal Reversion', rarityTier: 'ultimate_form', formClassification: 'battle-only', isLegendary: true }),
  visibleReward({ rewardId: 'col_85_rayquaza', requiredLevel: 85, pokemonId: 384, name: 'rayquaza', displayName: 'Rayquaza', primaryType: 'dragon', secondaryType: 'flying', bst: 680, category: 'Sky High Sovereign', rarityTier: 'elite_legendary', isLegendary: true }),
  visibleReward({ rewardId: 'col_86_origin_giratina', requiredLevel: 86, pokemonId: 10007, speciesId: 487, name: 'giratina-origin', displayName: 'Origin Giratina', primaryType: 'ghost', secondaryType: 'dragon', bst: 680, category: 'Distortion Forme', rarityTier: 'ultimate_form', formClassification: 'alternate', isLegendary: true }),
  visibleReward({ rewardId: 'col_87_black_kyurem', requiredLevel: 87, pokemonId: 10022, speciesId: 646, name: 'kyurem-black', displayName: 'Black Kyurem', primaryType: 'dragon', secondaryType: 'ice', bst: 700, category: 'Overdrive Fusion', rarityTier: 'ultimate_form', formClassification: 'alternate', isLegendary: true }),
  visibleReward({ rewardId: 'col_88_white_kyurem', requiredLevel: 88, pokemonId: 10023, speciesId: 646, name: 'kyurem-white', displayName: 'White Kyurem', primaryType: 'dragon', secondaryType: 'ice', bst: 700, category: 'Overdrive Fusion', rarityTier: 'ultimate_form', formClassification: 'alternate', isLegendary: true }),
  visibleReward({ rewardId: 'col_89_mewtwo', requiredLevel: 89, pokemonId: 150, name: 'mewtwo', displayName: 'Mewtwo', primaryType: 'psychic', bst: 680, category: 'Genetic Sovereign', rarityTier: 'elite_legendary', isLegendary: true }),
  maskedMysteryReward({ rewardId: 'ms_90_mystery', requiredLevel: 90, category: 'Apex Mystery Legend' }),
  visibleReward({ rewardId: 'col_91_dusk_necrozma', requiredLevel: 91, pokemonId: 10155, speciesId: 800, name: 'necrozma-dusk', displayName: 'Dusk Mane Necrozma', primaryType: 'psychic', secondaryType: 'steel', bst: 680, category: 'Solar Fusion', rarityTier: 'ultimate_form', formClassification: 'alternate', isLegendary: true }),
  visibleReward({ rewardId: 'col_92_dawn_necrozma', requiredLevel: 92, pokemonId: 10156, speciesId: 800, name: 'necrozma-dawn', displayName: 'Dawn Wings Necrozma', primaryType: 'psychic', secondaryType: 'ghost', bst: 680, category: 'Lunar Fusion', rarityTier: 'ultimate_form', formClassification: 'alternate', isLegendary: true }),
  visibleReward({ rewardId: 'col_93_complete_zygarde', requiredLevel: 93, pokemonId: 10120, speciesId: 718, name: 'zygarde-complete', displayName: 'Complete Zygarde', primaryType: 'dragon', secondaryType: 'ground', bst: 708, category: 'Complete Forme', rarityTier: 'ultimate_form', formClassification: 'battle-only', isLegendary: true }),
  visibleReward({ rewardId: 'col_94_crowned_zacian', requiredLevel: 94, pokemonId: 10188, speciesId: 888, name: 'zacian-crowned', displayName: 'Crowned Zacian', primaryType: 'fairy', secondaryType: 'steel', bst: 700, category: 'Crowned Sword', rarityTier: 'ultimate_form', formClassification: 'battle-only', isLegendary: true }),
  visibleReward({ rewardId: 'col_95_ultra_necrozma', requiredLevel: 95, pokemonId: 10157, speciesId: 800, name: 'necrozma-ultra', displayName: 'Ultra Necrozma', primaryType: 'psychic', secondaryType: 'dragon', bst: 754, category: 'Blinding One', rarityTier: 'ultimate_form', formClassification: 'battle-only', isLegendary: true }),

  // Level 100: Ultimate Mystery Reward (never named prior to Level 100 unlock)
  maskedMysteryReward({
    rewardId: 'ms_100_ultimate',
    requiredLevel: 100,
    category: 'Ultimate Final Reward',
    mysteryLabel: 'ULTIMATE MYSTERY REWARD',
    mysterySubtitle: 'THE FINAL DISCOVERY AWAITS',
    isUltimateMystery: true,
  }),
];

/**
 * Set of visible non-starter roadmap IDs so 3-choice drafts never duplicate collection milestones.
 */
export const ROADMAP_VISIBLE_POKEMON_IDS = new Set(
  COLLECTION_REWARD_SCHEDULE.filter((r) => Number.isInteger(r.pokemonId)).map((r) => r.pokemonId)
);

/**
 * Level 1–100 Milestone Reward Schedule across all 24 Main Milestones.
 * - Lv.1: Starter selection (1 of 4)
 * - Lv.2,3,5,7,15,45,55,65,85,95: Direct signature collection unlocks
 * - Lv.10,20,30,40,50,60,70: 3-option bonus drafts (disjoint from roadmap & secret vault)
 * - Lv.25,35,75,80,90: Encrypted Mystery Rewards (server-resolved on unlock)
 * - Lv.100: Ultimate Mystery Reward
 */
export const MILESTONE_SCHEDULE = [
  {
    level: 1,
    kind: 'starter',
    tier: 'starter',
    title: 'Choose Your Partner Starter',
    description: 'Select Charmander, Squirtle, Bulbasaur, or Pikachu to begin your journey.',
    choiceCount: 4,
    pickCount: 1,
    isMystery: false,
    fallbackIds: [4, 7, 1, 25],
  },
  {
    level: 2,
    kind: 'direct_collection',
    tier: 'basic',
    title: 'Level 2 Companion: Eevee',
    description: 'Eevee joins your collection as your adaptive partner.',
    choiceCount: 1,
    pickCount: 1,
    isMystery: false,
    rewardId: 'col_02_eevee',
    fallbackIds: [133],
  },
  {
    level: 3,
    kind: 'direct_collection',
    tier: 'evolution',
    title: 'Level 3 Tide: Vaporeon',
    description: 'Unlock Vaporeon to anchor early Water tactics.',
    choiceCount: 1,
    pickCount: 1,
    isMystery: false,
    rewardId: 'col_03_vaporeon',
    fallbackIds: [134],
  },
  {
    level: 5,
    kind: 'direct_collection',
    tier: 'evolution',
    title: 'Level 5 Surge: Jolteon',
    description: 'Unlock Jolteon for blazing Electric speed.',
    choiceCount: 1,
    pickCount: 1,
    isMystery: false,
    rewardId: 'col_05_jolteon',
    fallbackIds: [135],
  },
  {
    level: 7,
    kind: 'direct_collection',
    tier: 'evolution',
    title: 'Level 7 Ember: Flareon',
    description: 'Unlock Flareon to complete the original Kanto Eeveelution trio.',
    choiceCount: 1,
    pickCount: 1,
    isMystery: false,
    rewardId: 'col_07_flareon',
    fallbackIds: [136],
  },
  {
    level: 10,
    kind: 'three_choice',
    tier: 'standard_partner',
    title: 'Level 10 Partner Draft',
    description: 'Unlocks Raichu + pick 1 of 3 rising battle Pokémon.',
    choiceCount: 3,
    pickCount: 1,
    isMystery: false,
    fallbackIds: [65, 143, 282, 468, 475, 196, 197, 214, 229, 359],
  },
  {
    level: 15,
    kind: 'direct_collection',
    tier: 'evolved',
    title: 'Level 15 Aura: Lucario',
    description: 'Lucario joins your roster alongside rising Kanto aces.',
    choiceCount: 1,
    pickCount: 1,
    isMystery: false,
    rewardId: 'col_15_lucario',
    fallbackIds: [448],
  },
  {
    level: 20,
    kind: 'three_choice',
    tier: 'legendary',
    title: 'Level 20 Legendary Encounter',
    description: 'Unlocks Gyarados + pick 1 of 3 Legendary-tier Pokémon.',
    choiceCount: 3,
    pickCount: 1,
    isMystery: false,
    fallbackIds: [144, 145, 146, 243, 244, 245, 377, 378, 379, 480, 481, 482],
  },
  {
    level: 25,
    kind: 'mystery',
    tier: 'mystery',
    title: 'Level 25 Mystery Reward',
    description: 'A hidden battle-ready phenomenon awaits Trainers who reach Level 25.',
    choiceCount: 1,
    pickCount: 1,
    isMystery: true,
    rewardId: 'ms_25_mystery',
    fallbackIds: [],
  },
  {
    level: 30,
    kind: 'three_choice',
    tier: 'legendary',
    title: 'Level 30 Legendary Encounter',
    description: 'Unlocks Volcarona + pick 1 of 3 Legendary-tier Pokémon.',
    choiceCount: 3,
    pickCount: 1,
    isMystery: false,
    fallbackIds: [144, 145, 146, 243, 244, 245, 380, 381, 485, 488, 638, 639, 640],
  },
  {
    level: 35,
    kind: 'mystery',
    tier: 'mystery',
    title: 'Level 35 Mystery Reward',
    description: 'An apex concealed reward unlocks when you reach Level 35.',
    choiceCount: 1,
    pickCount: 1,
    isMystery: true,
    rewardId: 'ms_35_mystery',
    fallbackIds: [],
  },
  {
    level: 40,
    kind: 'three_choice',
    tier: 'legendary',
    title: 'Level 40 Legendary Encounter',
    description: 'Unlocks Metagross + pick 1 of 3 high-power Legendary Pokémon.',
    choiceCount: 3,
    pickCount: 1,
    isMystery: false,
    fallbackIds: [380, 381, 485, 486, 488, 641, 642, 645, 785, 786, 787, 788],
  },
  {
    level: 45,
    kind: 'direct_collection',
    tier: 'pseudo_legendary',
    title: 'Level 45 Dragon Trial: Kommo-o',
    description: 'Kommo-o joins your late pseudo-legendary vanguard.',
    choiceCount: 1,
    pickCount: 1,
    isMystery: false,
    rewardId: 'col_45_kommo_o',
    fallbackIds: [784],
  },
  {
    level: 50,
    kind: 'three_choice',
    tier: 'major_legendary_mythical',
    title: 'Level 50 Major Legendary / Mythical',
    description: 'Unlocks Mega Charizard X + pick 1 of 3 Mythical or Legendary champions.',
    choiceCount: 3,
    pickCount: 1,
    isMystery: false,
    fallbackIds: [151, 251, 385, 386, 491, 492, 494, 647, 648, 649],
  },
  {
    level: 55,
    kind: 'direct_collection',
    tier: 'mega_evolution',
    title: 'Level 55 Solar Wing: Mega Charizard Y',
    description: 'Unlock Mega Charizard Y alongside your mid-endgame Mega arsenal.',
    choiceCount: 1,
    pickCount: 1,
    isMystery: false,
    rewardId: 'col_55_mega_charizard_y',
    fallbackIds: [10035],
  },
  {
    level: 60,
    kind: 'three_choice',
    tier: 'rare',
    title: 'Level 60 Rare Apex Reward',
    description: 'Unlocks Mega Salamence + pick 1 of 3 rare Paradox, Mega, or Mythic champions.',
    choiceCount: 3,
    pickCount: 1,
    isMystery: false,
    fallbackIds: [998, 1005, 1006, 987, 10037, 10038, 10046, 10051, 793, 794],
  },
  {
    level: 65,
    kind: 'direct_collection',
    tier: 'legendary',
    title: 'Level 65 Sea Guardian: Lugia',
    description: 'Unlock the Whirl Islands guardian Lugia.',
    choiceCount: 1,
    pickCount: 1,
    isMystery: false,
    rewardId: 'col_65_lugia',
    fallbackIds: [249],
  },
  {
    level: 70,
    kind: 'three_choice',
    tier: 'rare',
    title: 'Level 70 Rare Apex Reward',
    description: 'Unlocks Xerneas + pick 1 of 3 Ultra Beast, Mega, or Paradox champions.',
    choiceCount: 3,
    pickCount: 1,
    isMystery: false,
    fallbackIds: [793, 794, 796, 798, 987, 1005, 1006, 10037, 10062, 10063],
  },
  {
    level: 75,
    kind: 'mystery',
    tier: 'mystery',
    title: 'Level 75 Mystery Reward',
    description: 'A glittering secret Mythical Mega reward awaits at Level 75.',
    choiceCount: 1,
    pickCount: 1,
    isMystery: true,
    rewardId: 'ms_75_mystery',
    fallbackIds: [],
  },
  {
    level: 80,
    kind: 'mystery',
    tier: 'mystery',
    title: 'Level 80 Mystery Reward',
    description: 'An ancient primordial power remains sealed until Level 80.',
    choiceCount: 1,
    pickCount: 1,
    isMystery: true,
    rewardId: 'ms_80_mystery',
    fallbackIds: [],
  },
  {
    level: 85,
    kind: 'direct_collection',
    tier: 'elite_legendary',
    title: 'Level 85 Ozone Sovereign: Rayquaza',
    description: 'Command Rayquaza, protector of the ozone layer.',
    choiceCount: 1,
    pickCount: 1,
    isMystery: false,
    rewardId: 'col_85_rayquaza',
    fallbackIds: [384],
  },
  {
    level: 90,
    kind: 'mystery',
    tier: 'mystery',
    title: 'Level 90 Mystery Reward',
    description: 'One of the supreme sovereign forms unlocks at Level 90.',
    choiceCount: 1,
    pickCount: 1,
    isMystery: true,
    rewardId: 'ms_90_mystery',
    fallbackIds: [],
  },
  {
    level: 95,
    kind: 'direct_collection',
    tier: 'ultimate_form',
    title: 'Level 95 Apex Form: Ultra Necrozma',
    description: 'Unlock Ultra Necrozma before the final Level 100 mystery.',
    choiceCount: 1,
    pickCount: 1,
    isMystery: false,
    rewardId: 'col_95_ultra_necrozma',
    fallbackIds: [10157],
  },
  {
    level: 100,
    kind: 'ultimate_mystery',
    tier: 'ultimate_mystery',
    title: 'Level 100: Ultimate Mystery Reward',
    description: 'The Final Discovery Awaits at Trainer Level 100.',
    choiceCount: 1,
    pickCount: 1,
    isMystery: true,
    isUltimateMystery: true,
    rewardId: 'ms_100_ultimate',
    fallbackIds: [],
  },
];

/**
 * Daily Mission Pool — 3 assigned deterministically per UTC day for each trainer.
 * Reward band: 20–50 XP.
 */
export const DAILY_MISSION_POOL = [
  {
    key: 'daily_complete_battle_1',
    title: 'Battle Ready',
    description: 'Complete 1 battle in any eligible game mode.',
    metric: 'matches_completed',
    target: 1,
    xpReward: 25,
  },
  {
    key: 'daily_win_battles_2',
    title: 'Double Victory',
    description: 'Win 2 valid matches across any battle mode.',
    metric: 'matches_won',
    target: 2,
    xpReward: 45,
  },
  {
    key: 'daily_inspect_pokedex_5',
    title: 'Field Researcher',
    description: 'Inspect 5 distinct Pokémon in the Pokédex.',
    metric: 'pokedex_distinct_inspected',
    target: 5,
    xpReward: 30,
  },
  {
    key: 'daily_pokedraft_1',
    title: 'Draft Tactician',
    description: 'Complete 1 PokéDraft match.',
    metric: 'pokedraft_completed',
    target: 1,
    xpReward: 35,
  },
  {
    key: 'daily_pokeauction_1',
    title: 'High Roller',
    description: 'Complete 1 PokéAuction match.',
    metric: 'pokeauction_completed',
    target: 1,
    xpReward: 35,
  },
  {
    key: 'daily_arena2d_1',
    title: '3D Combatant',
    description: 'Play 1 Pokémon Arena 3D match.',
    metric: 'arena2d_completed',
    target: 1,
    xpReward: 35,
  },
  {
    key: 'daily_scale_identify_1',
    title: 'Mystery Sleuth',
    description: 'Correctly identify a mystery Pokémon in Pokémon Scale.',
    metric: 'scale_mystery_identified',
    target: 1,
    xpReward: 30,
  },
  {
    key: 'daily_type_variety_4',
    title: 'Type Specialist',
    description: 'Use 4 different Pokémon types in completed battles today.',
    metric: 'battle_distinct_types',
    target: 4,
    xpReward: 40,
  },
];

/**
 * Weekly Challenge Pool — 3 assigned deterministically per UTC week (Monday–Sunday).
 * Reward band: 100–250 XP.
 */
export const WEEKLY_CHALLENGE_POOL = [
  {
    key: 'weekly_win_10',
    title: 'Weekly Conqueror',
    description: 'Win 10 valid battles across any eligible mode.',
    metric: 'matches_won',
    target: 10,
    xpReward: 220,
  },
  {
    key: 'weekly_pokedraft_5',
    title: 'Seasoned Drafter',
    description: 'Complete 5 PokéDraft matches.',
    metric: 'pokedraft_completed',
    target: 5,
    xpReward: 160,
  },
  {
    key: 'weekly_pokeauction_3',
    title: 'Auction Syndicate',
    description: 'Complete 3 PokéAuction matches.',
    metric: 'pokeauction_completed',
    target: 3,
    xpReward: 150,
  },
  {
    key: 'weekly_scale_identify_10',
    title: 'Master Detective',
    description: 'Identify 10 mystery Pokémon in Pokémon Scale.',
    metric: 'scale_mystery_identified',
    target: 10,
    xpReward: 180,
  },
  {
    key: 'weekly_multi_mode_3',
    title: 'All-Around Challenger',
    description: 'Complete matches in 3 different game modes this week.',
    metric: 'distinct_modes_completed',
    target: 3,
    xpReward: 140,
  },
  {
    key: 'weekly_win_diverse_types_5',
    title: 'Elemental Victory',
    description: 'Win a match using a squad covering at least 5 distinct Pokémon types.',
    metric: 'win_with_type_diversity',
    target: 1,
    xpReward: 130,
  },
  {
    key: 'weekly_online_matches_3',
    title: 'Worldwide Rivalry',
    description: 'Play 3 eligible online multiplayer matches against other trainers.',
    metric: 'online_matches_completed',
    target: 3,
    xpReward: 240,
  },
];

/**
 * Permanent Trainer Achievements & Badges.
 */
export const ACHIEVEMENT_DEFINITIONS = [
  {
    id: 'first_victory',
    name: 'First Victory',
    description: 'Win your first valid match in any game mode.',
    conditionLabel: 'Win 1 match',
    metric: 'wins',
    target: 1,
    xpReward: 50,
    tier: 'bronze',
  },
  {
    id: 'first_online_match',
    name: 'First Online Match',
    description: 'Complete an eligible online match with another trainer.',
    conditionLabel: 'Complete 1 online match',
    metric: 'online_matches',
    target: 1,
    xpReward: 60,
    tier: 'bronze',
  },
  {
    id: 'draft_master',
    name: 'Draft Master',
    description: 'Complete 10 PokéDraft matches.',
    conditionLabel: '10 PokéDraft matches',
    metric: 'pokedraft_matches',
    target: 10,
    xpReward: 100,
    tier: 'silver',
  },
  {
    id: 'auction_champion',
    name: 'Auction Champion',
    description: 'Win 5 PokéAuction matches.',
    conditionLabel: '5 PokéAuction wins',
    metric: 'pokeauction_wins',
    target: 5,
    xpReward: 110,
    tier: 'silver',
  },
  {
    id: 'arena_warrior',
    name: 'Arena Warrior',
    description: 'Complete 10 Pokémon Arena 3D matches.',
    conditionLabel: '10 Arena 3D matches',
    metric: 'arena2d_matches',
    target: 10,
    xpReward: 110,
    tier: 'silver',
  },
  {
    id: 'pokedex_explorer',
    name: 'Pokédex Explorer',
    description: 'Inspect 25 distinct Pokémon profiles in the Pokédex.',
    conditionLabel: 'Inspect 25 Pokémon',
    metric: 'pokedex_inspections',
    target: 25,
    xpReward: 90,
    tier: 'silver',
  },
  {
    id: 'pokemon_scale_expert',
    name: 'Pokémon Scale Expert',
    description: 'Correctly identify 20 mystery Pokémon in Pokémon Scale.',
    conditionLabel: '20 mystery Pokémon identified',
    metric: 'scale_correct',
    target: 20,
    xpReward: 120,
    tier: 'silver',
  },
  {
    id: 'ten_match_winner',
    name: 'Ten Match Winner',
    description: 'Achieve 10 valid match victories.',
    conditionLabel: '10 total wins',
    metric: 'wins',
    target: 10,
    xpReward: 100,
    tier: 'silver',
  },
  {
    id: 'fifty_match_winner',
    name: 'Fifty Match Winner',
    description: 'Achieve 50 valid match victories.',
    conditionLabel: '50 total wins',
    metric: 'wins',
    target: 50,
    xpReward: 180,
    tier: 'gold',
  },
  {
    id: 'hundred_match_winner',
    name: 'Hundred Match Winner',
    description: 'Achieve 100 valid match victories.',
    conditionLabel: '100 total wins',
    metric: 'wins',
    target: 100,
    xpReward: 250,
    tier: 'platinum',
  },
  {
    id: 'legendary_collector',
    name: 'Legendary Collector',
    description: 'Unlock 3 Legendary or Mythical Pokémon in your collection.',
    conditionLabel: 'Own 3 Legendary/Mythical Pokémon',
    metric: 'legendary_owned',
    target: 3,
    xpReward: 140,
    tier: 'gold',
  },
  {
    id: 'full_starter_family',
    name: 'Full Starter Family',
    description: 'Unlock every core evolution stage of your chosen Level 1 starter.',
    conditionLabel: 'Unlock full starter evolution line',
    metric: 'starter_family_complete',
    target: 1,
    xpReward: 120,
    tier: 'gold',
  },
  {
    id: 'level_50_trainer',
    name: 'Level 50 Trainer',
    description: 'Reach Trainer Level 50.',
    conditionLabel: 'Reach Level 50',
    metric: 'level',
    target: 50,
    xpReward: 150,
    tier: 'gold',
  },
  {
    id: 'level_100_master',
    name: 'Level 100 Master',
    description: 'Reach Trainer Level 100 and unlock the Ultimate Mystery Reward.',
    conditionLabel: 'Reach Level 100',
    metric: 'level',
    target: 100,
    xpReward: 250,
    tier: 'mythic',
  },
  // PokéRaid Co-op Achievements (Phase 3)
  {
    id: 'raid_first_clear',
    name: 'First Raid Clear',
    description: 'Defeat your first Co-op Giant Boss in PokéRaid.',
    conditionLabel: 'Clear 1 Co-op PokéRaid',
    metric: 'raid_clears',
    target: 1,
    xpReward: 80,
    tier: 'bronze',
  },
  {
    id: 'raid_veteran',
    name: 'Raid Veteran',
    description: 'Clear 10 Co-op Giant Boss Raids with fellow trainers.',
    conditionLabel: 'Clear 10 Co-op PokéRaids',
    metric: 'raid_clears',
    target: 10,
    xpReward: 160,
    tier: 'gold',
  },
  {
    id: 'raid_shield_breaker',
    name: 'Shield Breaker',
    description: 'Help shatter 5 Giant Boss Shields during Raid Break Phases.',
    conditionLabel: 'Shatter 5 Boss Shields',
    metric: 'raid_shield_breaks',
    target: 5,
    xpReward: 120,
    tier: 'silver',
  },
  {
    id: 'raid_team_medic',
    name: 'Team Medic',
    description: 'Revive 3 downed teammates inside Raid Revive Rings.',
    conditionLabel: 'Revive 3 teammates in raids',
    metric: 'raid_revives',
    target: 3,
    xpReward: 120,
    tier: 'silver',
  },
  {
    id: 'raid_ace_dodger',
    name: 'Ace Dodger',
    description: 'Trigger 15 Perfect Dodges against telegraphed Raid Boss attacks.',
    conditionLabel: '15 Perfect Dodges in raids',
    metric: 'raid_perfect_dodges',
    target: 15,
    xpReward: 130,
    tier: 'gold',
  },
  {
    id: 'raid_calamity_slayer',
    name: 'Calamity Slayer',
    description: 'Defeat a Tier 6 Calamity Boss (Ultra Necrozma or Eternatus).',
    conditionLabel: 'Defeat a Tier 6 Calamity Boss',
    metric: 'raid_tier6_clears',
    target: 1,
    xpReward: 240,
    tier: 'mythic',
  },
];
