/**
 * Pokémon Arena 3D — 7 Battlefield Environments & Visual/Weather Themes
 */

export const ARENA_2D_ENVIRONMENTS = Object.freeze([
  {
    key: 'grass',
    name: 'Grass Meadow',
    shortLabel: 'GRASS',
    previewImage: '/assets/arenas/grass.jpg',
    ambientTint: 'rgba(16, 185, 129, 0.16)',
    description: 'Sunlit emerald field with tall grass evasion patches and mossy stone cover.',
    weather: null,
    terrainBoostType: 'grass',
    bgGradStart: '#277440',
    bgGradMid: '#184f2b',
    bgGradEnd: '#0b2516',
    ringColor: 'rgba(134, 239, 172, 0.5)',
    centerFill: 'rgba(16, 185, 129, 0.1)',
    particleColor: 'rgba(134, 239, 172, 0.7)',
    badgeClass: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50',
    stripeTint: 'rgba(255,255,255,0.03)',
  },
  {
    key: 'forest',
    name: 'Viridian Forest',
    shortLabel: 'FOREST',
    previewImage: '/assets/arenas/forest.jpg',
    ambientTint: 'rgba(34, 197, 94, 0.16)',
    description: 'Dense woodland clearing shrouded in ancient canopy shadows and lush thickets.',
    weather: null,
    terrainBoostType: 'bug',
    bgGradStart: '#1b5336',
    bgGradMid: '#113723',
    bgGradEnd: '#071b10',
    ringColor: 'rgba(74, 222, 128, 0.42)',
    centerFill: 'rgba(34, 197, 94, 0.09)',
    particleColor: 'rgba(163, 230, 53, 0.65)',
    badgeClass: 'bg-green-600/25 text-green-200 border-green-400/50',
    stripeTint: 'rgba(0,0,0,0.06)',
  },
  {
    key: 'seaside',
    name: 'Seaside Shore',
    shortLabel: 'SEASIDE',
    previewImage: '/assets/arenas/seaside.jpg',
    ambientTint: 'rgba(14, 165, 233, 0.18)',
    description: 'Breezy coastal arena where crashing ocean spray powers up Water techniques.',
    weather: 'rain',
    terrainBoostType: 'water',
    bgGradStart: '#155e75',
    bgGradMid: '#0e3c52',
    bgGradEnd: '#082032',
    ringColor: 'rgba(56, 189, 248, 0.5)',
    centerFill: 'rgba(14, 165, 233, 0.12)',
    particleColor: 'rgba(125, 211, 252, 0.75)',
    badgeClass: 'bg-sky-500/20 text-sky-200 border-sky-400/50',
    stripeTint: 'rgba(56,189,248,0.04)',
  },
  {
    key: 'volcano',
    name: 'Volcano Caldera',
    shortLabel: 'VOLCANO',
    previewImage: '/assets/arenas/volcano.jpg',
    ambientTint: 'rgba(249, 115, 22, 0.18)',
    description: 'Scorched obsidian stone split by glowing magma fissures and harsh sunlight.',
    weather: 'sun',
    terrainBoostType: 'fire',
    bgGradStart: '#451a12',
    bgGradMid: '#290f0b',
    bgGradEnd: '#140605',
    ringColor: 'rgba(251, 146, 60, 0.55)',
    centerFill: 'rgba(249, 115, 22, 0.12)',
    particleColor: 'rgba(251, 146, 60, 0.85)',
    badgeClass: 'bg-orange-500/20 text-orange-200 border-orange-400/55',
    stripeTint: 'rgba(249,115,22,0.05)',
  },
  {
    key: 'ice',
    name: 'Glacier Summit',
    shortLabel: 'ICE',
    previewImage: '/assets/arenas/ice.jpg',
    ambientTint: 'rgba(34, 211, 238, 0.18)',
    description: 'Frozen crystalline stadium swept by drifting frost and icy tailwinds.',
    weather: 'hail',
    terrainBoostType: 'ice',
    bgGradStart: '#1e4e68',
    bgGradMid: '#153449',
    bgGradEnd: '#0b1b29',
    ringColor: 'rgba(165, 243, 252, 0.55)',
    centerFill: 'rgba(34, 211, 238, 0.12)',
    particleColor: 'rgba(224, 242, 254, 0.85)',
    badgeClass: 'bg-cyan-500/20 text-cyan-100 border-cyan-300/55',
    stripeTint: 'rgba(255,255,255,0.05)',
  },
  {
    key: 'ruins',
    name: 'Ancient Ruins',
    shortLabel: 'RUINS',
    previewImage: '/assets/arenas/ruins.jpg',
    ambientTint: 'rgba(245, 158, 11, 0.17)',
    description: 'Sacred temple flagstones resonating with arcane runes and sandstorm dust.',
    weather: 'sandstorm',
    terrainBoostType: 'psychic',
    bgGradStart: '#3d3326',
    bgGradMid: '#262018',
    bgGradEnd: '#130f0b',
    ringColor: 'rgba(216, 180, 254, 0.45)',
    centerFill: 'rgba(168, 85, 247, 0.1)',
    particleColor: 'rgba(216, 180, 254, 0.72)',
    badgeClass: 'bg-purple-500/20 text-purple-200 border-purple-400/50',
    stripeTint: 'rgba(217,119,6,0.04)',
  },
  {
    key: 'random',
    name: 'Random Arena',
    shortLabel: 'RANDOM',
    previewImage: '/assets/arenas/random.jpg',
    ambientTint: 'rgba(139, 92, 246, 0.18)',
    description: 'Selects one of the six playable battlegrounds when combat starts.',
    weather: null,
    terrainBoostType: null,
    bgGradStart: '#1e293b',
    bgGradMid: '#0f172a',
    bgGradEnd: '#020617',
    ringColor: 'rgba(251, 191, 36, 0.55)',
    centerFill: 'rgba(251, 191, 36, 0.08)',
    particleColor: 'rgba(253, 224, 71, 0.75)',
    badgeClass: 'bg-amber-500/20 text-amber-200 border-amber-400/55',
    stripeTint: 'rgba(255,255,255,0.03)',
  },
]);

export function getArenaEnvironment(key = 'grass') {
  return ARENA_2D_ENVIRONMENTS.find((e) => e.key === key) || ARENA_2D_ENVIRONMENTS[0];
}

export function resolveArenaEnvironment(key = 'grass', seedStr = null) {
  if (key && key !== 'random') {
    return getArenaEnvironment(key);
  }
  const concrete = ARENA_2D_ENVIRONMENTS.filter((e) => e.key !== 'random');
  let hash = 0;
  const source = String(seedStr || Date.now());
  for (let i = 0; i < source.length; i += 1) {
    hash = (hash * 31 + source.charCodeAt(i)) >>> 0;
  }
  return concrete[hash % concrete.length];
}
