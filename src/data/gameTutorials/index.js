import { COLLECTION_AND_SOCIAL_TUTORIALS } from './collectionAndSocialModes.js';
import { COMPETITIVE_MODE_TUTORIALS } from './competitiveModes.js';
import { PUZZLE_AND_ARCADE_TUTORIALS } from './puzzleAndArcadeModes.js';

export const GAME_TUTORIAL_REGISTRY = {
  pokedraft: COMPETITIVE_MODE_TUTORIALS.pokedraft,
  pokeauction: COMPETITIVE_MODE_TUTORIALS.pokeauction,
  arena2d: COMPETITIVE_MODE_TUTORIALS.arena2d,
  gauntlet: COMPETITIVE_MODE_TUTORIALS.gauntlet,
  pokegrid: PUZZLE_AND_ARCADE_TUTORIALS.pokegrid,
  scale: PUZZLE_AND_ARCADE_TUTORIALS.scale,
  pokequiz: PUZZLE_AND_ARCADE_TUTORIALS.pokequiz,
  catch: COLLECTION_AND_SOCIAL_TUTORIALS.catch,
  fusion: COLLECTION_AND_SOCIAL_TUTORIALS.fusion,
  pokepacks: COLLECTION_AND_SOCIAL_TUTORIALS.pokepacks,
  pokeexchange: COLLECTION_AND_SOCIAL_TUTORIALS.pokeexchange,
  squad: COLLECTION_AND_SOCIAL_TUTORIALS.squad,
};

export const ALL_TUTORIAL_MODE_IDS = Object.keys(GAME_TUTORIAL_REGISTRY);

export function getGameTutorialById(modeId) {
  const key = String(modeId || '').toLowerCase().trim();
  return GAME_TUTORIAL_REGISTRY[key] || null;
}
