import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { createDefaultCharacterConfig } from '../src/character/characterValidation.js';
import TrainerPartner3DShowcase from '../src/components/showcase/TrainerPartner3DShowcase.jsx';
import { resolvePokemonEnvironment } from '../src/three/pokemonBackgroundSelector.js';
import { POKEMON_TYPE_BACKGROUND_REGISTRY } from '../src/three/pokemonTypeBackgroundRegistry.js';

const ALL_18_TYPES = [
  'fire',
  'water',
  'grass',
  'electric',
  'psychic',
  'ground',
  'rock',
  'ice',
  'dragon',
  'dark',
  'ghost',
  'fairy',
  'fighting',
  'bug',
  'poison',
  'steel',
  'flying',
  'normal',
];

const TEST_POKEMON_CASES = [
  { name: 'Charizard', primaryType: 'fire', secondaryType: 'flying', expectedImg: '/backgrounds/elements/fire.jpg' },
  { name: 'Blastoise', primaryType: 'water', secondaryType: null, expectedImg: '/backgrounds/elements/water.jpg' },
  { name: 'Venusaur', primaryType: 'grass', secondaryType: 'poison', expectedImg: '/backgrounds/elements/grass.jpg' },
  { name: 'Pikachu', primaryType: 'electric', secondaryType: null, expectedImg: '/backgrounds/elements/steel.jpg' },
  { name: 'Gengar', primaryType: 'ghost', secondaryType: 'poison', expectedImg: '/backgrounds/elements/ghost.jpg' },
  { name: 'Lucario', primaryType: 'fighting', secondaryType: 'steel', expectedImg: '/backgrounds/elements/fighting.jpg' },
  { name: 'Gyarados', primaryType: 'water', secondaryType: 'flying', expectedImg: '/backgrounds/elements/water.jpg' },
  { name: 'Rayquaza', primaryType: 'dragon', secondaryType: 'flying', expectedImg: '/backgrounds/elements/dragon.jpg' },
  { name: 'Alakazam', primaryType: 'psychic', secondaryType: null, expectedImg: '/backgrounds/elements/psychic.jpg' },
  { name: 'Tyranitar', primaryType: 'rock', secondaryType: 'dark', expectedImg: '/backgrounds/elements/ground.jpg' },
];

describe('Dynamic Pokémon Type-Based 3D Showcase Backgrounds', () => {
  it('maps all 18 Pokémon types to existing background image files in public/backgrounds/elements', () => {
    for (const typeKey of ALL_18_TYPES) {
      const spec = POKEMON_TYPE_BACKGROUND_REGISTRY[typeKey];
      expect(spec).toBeDefined();
      const diskPath = resolve('public', spec.imageUrl.replace(/^\/+/, ''));
      expect(existsSync(diskPath)).toBe(true);
    }
  });

  it('resolves deterministic single-type and dual-type environments across all 10 test Pokémon', () => {
    for (const tc of TEST_POKEMON_CASES) {
      const env = resolvePokemonEnvironment({
        primaryType: tc.primaryType,
        secondaryType: tc.secondaryType,
      });
      expect(env.primaryType).toBe(tc.primaryType);
      expect(env.imageUrl).toBe(tc.expectedImg);
      expect(env.isDualType).toBe(Boolean(tc.secondaryType));
      if (tc.secondaryType) {
        expect(env.secondaryType).toBe(tc.secondaryType);
        expect(env.key).toBe(`${tc.primaryType}/${tc.secondaryType}`);
      } else {
        expect(env.secondaryType).toBeNull();
        expect(env.key).toBe(tc.primaryType);
      }
    }
  });

  it('renders PokemonEnvironmentManager inside TrainerPartner3DShowcase with dynamic type data', () => {
    const html = renderToStaticMarkup(
      createElement(TrainerPartner3DShowcase, {
        characterConfig: createDefaultCharacterConfig('male'),
        avatarKey: 'gengar',
        collection: [
          {
            name: 'gengar',
            display_name: 'Gengar',
            dex_number: 94,
            primary_type: 'ghost',
            secondary_type: 'poison',
          },
        ],
        trainerDisplayName: 'Ash',
        trainerUsername: 'ash_ketchum',
        onForceFallbackTest: true,
      })
    );

    expect(html).toContain('data-testid="pokemon-environment-manager"');
    expect(html).toContain('data-env-key="ghost/poison"');
    expect(html).toContain('data-primary-type="ghost"');
    expect(html).toContain('data-secondary-type="poison"');
    expect(html).toContain('/backgrounds/elements/ghost.jpg');
  });
});
