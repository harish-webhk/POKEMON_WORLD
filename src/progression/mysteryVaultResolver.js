/**
 * Isolated Guest/Offline Mystery Reward Resolver.
 * NEVER import this module statically in UI components, public roadmap configs,
 * or pre-unlock bundle builders.
 * For authenticated accounts, mystery rewards are resolved strictly server-side
 * in PostgreSQL via `public.secret_milestone_vault` and SECURITY DEFINER RPCs.
 */

const SECRET_VAULT_ENTRIES = Object.freeze({
  25: {
    rewardId: 'ms_25_mystery',
    requiredLevel: 25,
    pokemonId: 10117,
    speciesId: 658,
    name: 'greninja-ash',
    displayName: 'Ash-Greninja',
    primaryType: 'water',
    secondaryType: 'dark',
    bst: 640,
    formClassification: 'battle-only',
    isLegendary: false,
    isMythical: false,
    rarityTier: 'special_form',
    category: 'Special Form Mystery',
    titleTag: 'BOND PHENOMENON',
  },
  35: {
    rewardId: 'ms_35_mystery',
    requiredLevel: 35,
    pokemonId: 445,
    speciesId: 445,
    name: 'garchomp',
    displayName: 'Garchomp',
    primaryType: 'dragon',
    secondaryType: 'ground',
    bst: 600,
    formClassification: 'default',
    isLegendary: false,
    isMythical: false,
    rarityTier: 'pseudo_legendary',
    category: 'Pseudo-Legendary Mystery',
    titleTag: 'MACH DRAGON APEX',
  },
  75: {
    rewardId: 'ms_75_mystery',
    requiredLevel: 75,
    pokemonId: 10075,
    speciesId: 719,
    name: 'diancie-mega',
    displayName: 'Mega Diancie',
    primaryType: 'rock',
    secondaryType: 'fairy',
    bst: 700,
    formClassification: 'mega',
    isLegendary: false,
    isMythical: true,
    rarityTier: 'mega_mythical',
    category: 'Mythical Mega Mystery',
    titleTag: 'ROYAL DIAMOND PRINCESS',
  },
  80: {
    rewardId: 'ms_80_mystery',
    requiredLevel: 80,
    pokemonId: 10077,
    speciesId: 382,
    name: 'kyogre-primal',
    displayName: 'Primal Kyogre',
    primaryType: 'water',
    secondaryType: null,
    bst: 770,
    formClassification: 'battle-only',
    isLegendary: true,
    isMythical: false,
    rarityTier: 'ultimate_form',
    category: 'Primal Reversion Mystery',
    titleTag: 'PRIMORDIAL SEA TITAN',
  },
  90: {
    rewardId: 'ms_90_mystery',
    requiredLevel: 90,
    pokemonId: 10079,
    speciesId: 384,
    name: 'rayquaza-mega',
    displayName: 'Mega Rayquaza',
    primaryType: 'dragon',
    secondaryType: 'flying',
    bst: 780,
    formClassification: 'mega',
    isLegendary: true,
    isMythical: false,
    rarityTier: 'ultimate_form',
    category: 'Apex Mega Mystery',
    titleTag: 'EMPEROR OF THE SKY',
  },
  100: {
    rewardId: 'ms_100_ultimate',
    requiredLevel: 100,
    pokemonId: 493,
    speciesId: 493,
    name: 'arceus',
    displayName: 'Arceus',
    primaryType: 'normal',
    secondaryType: null,
    bst: 720,
    formClassification: 'default',
    isLegendary: false,
    isMythical: true,
    rarityTier: 'ultimate_deity',
    category: 'Ultimate Reward',
    titleTag: 'THE ULTIMATE POKÉMON',
  },
});

export function resolveVaultRewardForUnlockedLevel(milestoneLevel, currentTrainerLevel) {
  const reqLevel = Number(milestoneLevel);
  const trainerLevel = Number(currentTrainerLevel || 1);
  if (trainerLevel < reqLevel) {
    return null;
  }
  const entry = SECRET_VAULT_ENTRIES[reqLevel];
  if (!entry) return null;
  return {
    ...entry,
    artworkUrl: `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${entry.pokemonId}.png`,
    spriteUrl: `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${entry.pokemonId}.png`,
  };
}
