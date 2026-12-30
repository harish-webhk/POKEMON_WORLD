import { transformTypeEffectiveness } from '../../scripts/lib/transformers.js';

export const TYPE_RELATIONS_FIXTURE = [
  { id: 1, name: 'normal', damage_relations: { double_damage_to: [], half_damage_to: [{ name: 'rock' }, { name: 'steel' }], no_damage_to: [{ name: 'ghost' }] } },
  { id: 2, name: 'fighting', damage_relations: { double_damage_to: [{ name: 'normal' }, { name: 'rock' }, { name: 'steel' }, { name: 'ice' }, { name: 'dark' }], half_damage_to: [{ name: 'flying' }, { name: 'poison' }, { name: 'bug' }, { name: 'psychic' }, { name: 'fairy' }], no_damage_to: [{ name: 'ghost' }] } },
  { id: 3, name: 'flying', damage_relations: { double_damage_to: [{ name: 'fighting' }, { name: 'bug' }, { name: 'grass' }], half_damage_to: [{ name: 'rock' }, { name: 'steel' }, { name: 'electric' }], no_damage_to: [] } },
  { id: 4, name: 'poison', damage_relations: { double_damage_to: [{ name: 'grass' }, { name: 'fairy' }], half_damage_to: [{ name: 'poison' }, { name: 'ground' }, { name: 'rock' }, { name: 'ghost' }], no_damage_to: [{ name: 'steel' }] } },
  { id: 5, name: 'ground', damage_relations: { double_damage_to: [{ name: 'poison' }, { name: 'rock' }, { name: 'steel' }, { name: 'fire' }, { name: 'electric' }], half_damage_to: [{ name: 'bug' }, { name: 'grass' }], no_damage_to: [{ name: 'flying' }] } },
  { id: 6, name: 'rock', damage_relations: { double_damage_to: [{ name: 'flying' }, { name: 'bug' }, { name: 'fire' }, { name: 'ice' }], half_damage_to: [{ name: 'fighting' }, { name: 'ground' }, { name: 'steel' }], no_damage_to: [] } },
  { id: 7, name: 'bug', damage_relations: { double_damage_to: [{ name: 'grass' }, { name: 'psychic' }, { name: 'dark' }], half_damage_to: [{ name: 'fighting' }, { name: 'flying' }, { name: 'poison' }, { name: 'ghost' }, { name: 'steel' }, { name: 'fire' }, { name: 'fairy' }], no_damage_to: [] } },
  { id: 8, name: 'ghost', damage_relations: { double_damage_to: [{ name: 'ghost' }, { name: 'psychic' }], half_damage_to: [{ name: 'dark' }], no_damage_to: [{ name: 'normal' }] } },
  { id: 9, name: 'steel', damage_relations: { double_damage_to: [{ name: 'rock' }, { name: 'ice' }, { name: 'fairy' }], half_damage_to: [{ name: 'steel' }, { name: 'fire' }, { name: 'water' }, { name: 'electric' }], no_damage_to: [] } },
  { id: 10, name: 'fire', damage_relations: { double_damage_to: [{ name: 'bug' }, { name: 'steel' }, { name: 'grass' }, { name: 'ice' }], half_damage_to: [{ name: 'rock' }, { name: 'fire' }, { name: 'water' }, { name: 'dragon' }], no_damage_to: [] } },
  { id: 11, name: 'water', damage_relations: { double_damage_to: [{ name: 'ground' }, { name: 'rock' }, { name: 'fire' }], half_damage_to: [{ name: 'water' }, { name: 'grass' }, { name: 'dragon' }], no_damage_to: [] } },
  { id: 12, name: 'grass', damage_relations: { double_damage_to: [{ name: 'ground' }, { name: 'rock' }, { name: 'water' }], half_damage_to: [{ name: 'flying' }, { name: 'poison' }, { name: 'bug' }, { name: 'steel' }, { name: 'fire' }, { name: 'grass' }, { name: 'dragon' }], no_damage_to: [] } },
  { id: 13, name: 'electric', damage_relations: { double_damage_to: [{ name: 'flying' }, { name: 'water' }], half_damage_to: [{ name: 'grass' }, { name: 'electric' }, { name: 'dragon' }], no_damage_to: [{ name: 'ground' }] } },
  { id: 14, name: 'psychic', damage_relations: { double_damage_to: [{ name: 'fighting' }, { name: 'poison' }], half_damage_to: [{ name: 'steel' }, { name: 'psychic' }], no_damage_to: [{ name: 'dark' }] } },
  { id: 15, name: 'ice', damage_relations: { double_damage_to: [{ name: 'flying' }, { name: 'ground' }, { name: 'grass' }, { name: 'dragon' }], half_damage_to: [{ name: 'steel' }, { name: 'fire' }, { name: 'water' }, { name: 'ice' }], no_damage_to: [] } },
  { id: 16, name: 'dragon', damage_relations: { double_damage_to: [{ name: 'dragon' }], half_damage_to: [{ name: 'steel' }], no_damage_to: [{ name: 'fairy' }] } },
  { id: 17, name: 'dark', damage_relations: { double_damage_to: [{ name: 'ghost' }, { name: 'psychic' }], half_damage_to: [{ name: 'fighting' }, { name: 'dark' }, { name: 'fairy' }], no_damage_to: [] } },
  { id: 18, name: 'fairy', damage_relations: { double_damage_to: [{ name: 'fighting' }, { name: 'dragon' }, { name: 'dark' }], half_damage_to: [{ name: 'poison' }, { name: 'steel' }, { name: 'fire' }], no_damage_to: [] } },
];

export const MATRIX_ROWS = TYPE_RELATIONS_FIXTURE.flatMap(transformTypeEffectiveness);
