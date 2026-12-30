export const TYPE_STYLES = {
  normal: { label: 'Normal', bg: 'bg-stone-500/20', text: 'text-stone-200', border: 'border-stone-400/40', hex: '#A8A77A' },
  fire: { label: 'Fire', bg: 'bg-orange-500/20', text: 'text-orange-300', border: 'border-orange-400/40', hex: '#EE8130' },
  water: { label: 'Water', bg: 'bg-sky-500/20', text: 'text-sky-300', border: 'border-sky-400/40', hex: '#6390F0' },
  electric: { label: 'Electric', bg: 'bg-amber-400/20', text: 'text-amber-300', border: 'border-amber-400/40', hex: '#F7D02C' },
  grass: { label: 'Grass', bg: 'bg-emerald-500/20', text: 'text-emerald-300', border: 'border-emerald-400/40', hex: '#7AC74C' },
  ice: { label: 'Ice', bg: 'bg-cyan-400/20', text: 'text-cyan-200', border: 'border-cyan-400/40', hex: '#96D9D6' },
  fighting: { label: 'Fighting', bg: 'bg-red-600/20', text: 'text-red-300', border: 'border-red-500/40', hex: '#C22E28' },
  poison: { label: 'Poison', bg: 'bg-purple-500/20', text: 'text-purple-300', border: 'border-purple-400/40', hex: '#A33EA1' },
  ground: { label: 'Ground', bg: 'bg-yellow-600/20', text: 'text-yellow-300', border: 'border-yellow-500/40', hex: '#E2BF65' },
  flying: { label: 'Flying', bg: 'bg-indigo-400/20', text: 'text-indigo-200', border: 'border-indigo-400/40', hex: '#A98FF3' },
  psychic: { label: 'Psychic', bg: 'bg-pink-500/20', text: 'text-pink-300', border: 'border-pink-400/40', hex: '#F95587' },
  bug: { label: 'Bug', bg: 'bg-lime-500/20', text: 'text-lime-300', border: 'border-lime-400/40', hex: '#A6B91A' },
  rock: { label: 'Rock', bg: 'bg-amber-700/25', text: 'text-amber-200', border: 'border-amber-600/40', hex: '#B6A136' },
  ghost: { label: 'Ghost', bg: 'bg-violet-600/20', text: 'text-violet-300', border: 'border-violet-400/40', hex: '#735797' },
  dragon: { label: 'Dragon', bg: 'bg-indigo-600/25', text: 'text-indigo-300', border: 'border-indigo-500/40', hex: '#6F35FC' },
  dark: { label: 'Dark', bg: 'bg-zinc-600/30', text: 'text-zinc-200', border: 'border-zinc-400/40', hex: '#705746' },
  steel: { label: 'Steel', bg: 'bg-slate-400/20', text: 'text-slate-200', border: 'border-slate-400/40', hex: '#B7B7CE' },
  fairy: { label: 'Fairy', bg: 'bg-rose-400/20', text: 'text-rose-200', border: 'border-rose-400/40', hex: '#D685AD' },
};

export const ALL_TYPES = Object.keys(TYPE_STYLES);

export const GENERATIONS = [
  { id: 1, label: 'Gen I — Kanto' },
  { id: 2, label: 'Gen II — Johto' },
  { id: 3, label: 'Gen III — Hoenn' },
  { id: 4, label: 'Gen IV — Sinnoh' },
  { id: 5, label: 'Gen V — Unova' },
  { id: 6, label: 'Gen VI — Kalos' },
  { id: 7, label: 'Gen VII — Alola' },
  { id: 8, label: 'Gen VIII — Galar / Hisui' },
  { id: 9, label: 'Gen IX — Paldea' },
];

export const FORM_CLASSIFICATIONS = [
  { value: 'all', label: 'All Forms' },
  { value: 'default', label: 'Base Species' },
  { value: 'mega', label: 'Mega Evolutions' },
  { value: 'regional', label: 'Regional Variants' },
  { value: 'gmax', label: 'Gigantamax' },
  { value: 'battle-only', label: 'Battle-Only Forms' },
  { value: 'alternate', label: 'Alternate Varieties' },
  { value: 'cosmetic', label: 'Has Cosmetic Forms' },
];

export const FORM_BADGE_STYLES = {
  default: { label: 'Base', className: 'bg-slate-800 text-slate-300 border-slate-700' },
  mega: { label: 'Mega', className: 'bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/30' },
  gmax: { label: 'G-Max', className: 'bg-rose-500/15 text-rose-300 border-rose-500/30' },
  regional: { label: 'Regional', className: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30' },
  'battle-only': { label: 'Battle Form', className: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  cosmetic: { label: 'Cosmetic', className: 'bg-teal-500/15 text-teal-300 border-teal-500/30' },
  alternate: { label: 'Alternate', className: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30' },
};

export const STAT_CONFIG = [
  { key: 'hp', label: 'HP', short: 'HP' },
  { key: 'attack', label: 'Attack', short: 'ATK' },
  { key: 'defense', label: 'Defense', short: 'DEF' },
  { key: 'special_attack', label: 'Sp. Atk', short: 'SPA' },
  { key: 'special_defense', label: 'Sp. Def', short: 'SPD' },
  { key: 'speed', label: 'Speed', short: 'SPE' },
];

export function formatDexNumber(speciesId) {
  if (!speciesId) return '#0000';
  return `#${String(speciesId).padStart(4, '0')}`;
}
