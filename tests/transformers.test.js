import { describe, expect, it } from 'vitest';
import {
  buildEvolutionTree,
  classifyFormRecord,
  classifyVarietyForm,
  transformAbility,
  transformMove,
  transformPokemonForm,
  transformPokemonVariety,
  transformSpecies,
} from '../scripts/lib/transformers.js';

describe('PokéAPI Transformers', () => {
  it('classifies varieties accurately across default, mega, gmax, regional, battle-only, alternate', () => {
    expect(classifyVarietyForm({ name: 'charizard', isDefault: true })).toBe('default');
    expect(
      classifyVarietyForm({ name: 'charizard-mega-x', formName: 'mega-x', isDefault: false, isMega: true })
    ).toBe('mega');
    expect(
      classifyVarietyForm({ name: 'charizard-gmax', formName: 'gmax', isDefault: false })
    ).toBe('gmax');
    expect(
      classifyVarietyForm({ name: 'meowth-galar', formName: 'galar', isDefault: false })
    ).toBe('regional');
    expect(
      classifyVarietyForm({ name: 'aegislash-blade', formName: 'blade', isDefault: false, isBattleOnly: true })
    ).toBe('battle-only');
    expect(
      classifyVarietyForm({ name: 'rotom-wash', formName: 'wash', isDefault: false, isBattleOnly: false })
    ).toBe('alternate');
  });

  it('distinguishes cosmetic forms from default and alternate varieties', () => {
    expect(
      classifyFormRecord({
        name: 'vivillon-polar',
        formName: 'polar',
        isDefault: false,
        isMega: false,
        isBattleOnly: false,
        varietyIsDefault: true,
      })
    ).toBe('cosmetic');

    expect(
      classifyFormRecord({
        name: 'vivillon-meadow',
        formName: 'meadow',
        isDefault: true,
        isMega: false,
        isBattleOnly: false,
        varietyIsDefault: true,
      })
    ).toBe('default');
  });

  it('transforms species and evolution chain relationships', () => {
    const namesMap = new Map([
      [4, 'Charmander'],
      [5, 'Charmeleon'],
      [6, 'Charizard'],
    ]);

    const chainTree = buildEvolutionTree(
      {
        species: { name: 'charmander', url: 'https://pokeapi.co/api/v2/pokemon-species/4/' },
        evolution_details: [],
        evolves_to: [
          {
            species: { name: 'charmeleon', url: 'https://pokeapi.co/api/v2/pokemon-species/5/' },
            evolution_details: [{ trigger: { name: 'level-up' }, min_level: 16 }],
            evolves_to: [
              {
                species: { name: 'charizard', url: 'https://pokeapi.co/api/v2/pokemon-species/6/' },
                evolution_details: [{ trigger: { name: 'level-up' }, min_level: 36 }],
                evolves_to: [],
              },
            ],
          },
        ],
      },
      namesMap
    );

    const charmeleon = transformSpecies(
      {
        id: 5,
        name: 'charmeleon',
        names: [{ language: { name: 'en' }, name: 'Charmeleon' }],
        genera: [{ language: { name: 'en' }, genus: 'Flame Pokémon' }],
        generation: { name: 'generation-i' },
        is_legendary: false,
        is_mythical: false,
        is_baby: false,
        evolution_chain: { url: 'https://pokeapi.co/api/v2/evolution-chain/2/' },
        evolves_from_species: { name: 'charmander', url: 'https://pokeapi.co/api/v2/pokemon-species/4/' },
        flavor_text_entries: [{ language: { name: 'en' }, flavor_text: 'Spits fire\nfiercely.' }],
        egg_groups: [{ name: 'monster' }, { name: 'dragon' }],
      },
      chainTree,
      namesMap
    );

    expect(charmeleon.display_name).toBe('Charmeleon');
    expect(charmeleon.generation_id).toBe(1);
    expect(charmeleon.previous_evolution).toEqual({
      id: 4,
      name: 'charmander',
      display_name: 'Charmander',
    });
    expect(charmeleon.next_evolutions).toHaveLength(1);
    expect(charmeleon.next_evolutions[0].id).toBe(6);
    expect(charmeleon.flavor_text).toBe('Spits fire fiercely.');
  });

  it('transforms pokemon variety, stats, types, abilities, and compacted moves', () => {
    const result = transformPokemonVariety({
      pokemonJson: {
        id: 10034,
        name: 'charizard-mega-x',
        is_default: false,
        height: 17,
        weight: 1105,
        base_experience: 285,
        order: 8,
        species: { name: 'charizard', url: 'https://pokeapi.co/api/v2/pokemon-species/6/' },
        types: [
          { slot: 1, type: { name: 'fire' } },
          { slot: 2, type: { name: 'dragon' } },
        ],
        stats: [
          { base_stat: 78, stat: { name: 'hp' } },
          { base_stat: 130, stat: { name: 'attack' } },
          { base_stat: 111, stat: { name: 'defense' } },
          { base_stat: 130, stat: { name: 'special-attack' } },
          { base_stat: 85, stat: { name: 'special-defense' } },
          { base_stat: 100, stat: { name: 'speed' } },
        ],
        abilities: [
          { slot: 1, is_hidden: false, ability: { url: 'https://pokeapi.co/api/v2/ability/181/' } },
        ],
        moves: [
          {
            move: { url: 'https://pokeapi.co/api/v2/move/53/' },
            version_group_details: [
              { level_learned_at: 30, move_learn_method: { name: 'level-up' }, version_group: { name: 'x-y' } },
              { level_learned_at: 0, move_learn_method: { name: 'machine' }, version_group: { name: 'x-y' } },
            ],
          },
        ],
        forms: [{ url: 'https://pokeapi.co/api/v2/pokemon-form/10134/' }],
        sprites: { front_default: 'https://example.com/front.png' },
      },
      defaultFormJson: {
        form_name: 'mega-x',
        is_mega: true,
        is_battle_only: true,
        names: [{ language: { name: 'en' }, name: 'Mega Charizard X' }],
      },
      speciesDisplayName: 'Charizard',
      artwork: {
        officialArtworkUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/10034.png',
        isArtworkFallback: false,
      },
    });

    expect(result.pokemonRow.display_name).toBe('Mega Charizard X');
    expect(result.pokemonRow.form_classification).toBe('mega');
    expect(result.pokemonRow.base_stat_total).toBe(634);
    expect(result.pokemonRow.primary_type).toBe('fire');
    expect(result.pokemonRow.secondary_type).toBe('dragon');
    expect(result.moveRows[0]).toMatchObject({
      pokemon_id: 10034,
      move_id: 53,
      primary_learn_method: 'level-up',
      level_learned_at: 30,
      learn_methods: ['level-up', 'machine'],
    });
  });

  it('transforms abilities, moves, and cosmetic forms cleanly', () => {
    const ability = transformAbility({
      id: 66,
      name: 'blaze',
      names: [{ language: { name: 'en' }, name: 'Blaze' }],
      generation: { name: 'generation-iii' },
      is_main_series: true,
      effect_entries: [{ language: { name: 'en' }, short_effect: 'Powers up Fire moves in a pinch.' }],
    });
    expect(ability.display_name).toBe('Blaze');
    expect(ability.generation_id).toBe(3);

    const move = transformMove({
      id: 53,
      name: 'flamethrower',
      names: [{ language: { name: 'en' }, name: 'Flamethrower' }],
      type: { name: 'fire' },
      damage_class: { name: 'special' },
      power: 90,
      accuracy: 100,
      pp: 15,
      priority: 0,
      effect_chance: 10,
      effect_entries: [{ language: { name: 'en' }, short_effect: 'Has a $effect_chance% chance to burn.' }],
      generation: { name: 'generation-i' },
    });
    expect(move.short_effect).toBe('Has a 10% chance to burn.');

    const form = transformPokemonForm({
      formJson: {
        id: 10087,
        name: 'vivillon-polar',
        form_name: 'polar',
        is_default: false,
        is_battle_only: false,
        is_mega: false,
        pokemon: { url: 'https://pokeapi.co/api/v2/pokemon/666/' },
        names: [{ language: { name: 'en' }, name: 'Polar Pattern Vivillon' }],
        sprites: { front_default: 'https://example.com/666-polar.png' },
        types: [{ slot: 1, type: { name: 'bug' } }, { slot: 2, type: { name: 'flying' } }],
      },
      varietyInfo: { id: 666, is_default: true, official_artwork_url: 'https://example.com/666.png' },
      verifiedArtworkUrl: 'https://example.com/666-polar-art.png',
    });
    expect(form.form_classification).toBe('cosmetic');
    expect(form.pokemon_id).toBe(666);
    expect(form.types).toEqual(['bug', 'flying']);
  });
});
