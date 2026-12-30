/**
 * Pokémon Arena 3D — Core Battlefield Geometry, Terrain & Mode Constants
 */

export const ARENA_2D_WORLD = Object.freeze({
  width: 1000,
  height: 580,
  paddingX: 72,
  paddingY: 68,
});

export const ARENA_2D_MODES = Object.freeze([
  {
    key: 'quick',
    title: 'Quick Battle',
    subtitle: 'Instant 3D Showdown',
    description: 'Pick your squad, generate an evenly matched opponent, and enter the grass arena immediately.',
    badge: 'Instant Play',
    accent: 'emerald',
  },
  {
    key: 'cpu',
    title: 'VS CPU',
    subtitle: 'Easy · Normal · Hard · Expert',
    description: 'Face adaptive tactical AI that weighs HP, type effectiveness, STAB moves, and bench switches.',
    badge: '4 Difficulties',
    accent: 'amber',
  },
  {
    key: 'online',
    title: 'Play Online',
    subtitle: 'Live Synced 3D Match',
    description: 'Challenge trainers online with Supabase Realtime battle state and reconnect recovery.',
    badge: 'Multiplayer',
    accent: 'sky',
  },
  {
    key: 'create',
    title: 'Create Room',
    subtitle: 'Host Private Arena',
    description: 'Configure team size and battle rules, generate a room invite code, and launch when ready.',
    badge: 'Host Room',
    accent: 'cyan',
  },
  {
    key: 'join',
    title: 'Join Room',
    subtitle: 'Enter Invite Code',
    description: 'Join a friend’s private Pokémon Arena 3D lobby with live capacity & rule checks.',
    badge: 'Invite Code',
    accent: 'indigo',
  },
  {
    key: 'local',
    title: 'Local / One-Device',
    subtitle: 'Pass & Play Privacy Mode',
    description: 'Two human trainers battle on one device with turn handoff curtains keeping choices secret.',
    badge: 'No Login Needed',
    accent: 'rose',
  },
]);

export const ARENA_TERRAIN_ZONES = Object.freeze([
  {
    id: 'north-meadow',
    type: 'tall_grass',
    label: 'Northern Tall Grass',
    x: 280,
    y: 95,
    rx: 105,
    ry: 55,
    effect: '+10% Evasion in tall grass',
  },
  {
    id: 'south-meadow',
    type: 'tall_grass',
    label: 'Southern Tall Grass',
    x: 720,
    y: 475,
    rx: 105,
    ry: 55,
    effect: '+10% Evasion in tall grass',
  },
  {
    id: 'west-boulder',
    type: 'stone_outcrop',
    label: 'West Moss Rock',
    x: 350,
    y: 385,
    radius: 34,
  },
  {
    id: 'east-boulder',
    type: 'stone_outcrop',
    label: 'East Moss Rock',
    x: 650,
    y: 195,
    radius: 34,
  },
]);

export const DEFAULT_ARENA_SPAWNS = Object.freeze({
  A: { x: 245, y: 315, facing: 'right' },
  B: { x: 755, y: 265, facing: 'left' },
});

export function clampToArenaBounds(x, y) {
  const minX = ARENA_2D_WORLD.paddingX;
  const maxX = ARENA_2D_WORLD.width - ARENA_2D_WORLD.paddingX;
  const minY = ARENA_2D_WORLD.paddingY;
  const maxY = ARENA_2D_WORLD.height - ARENA_2D_WORLD.paddingY;
  return {
    x: Math.max(minX, Math.min(maxX, Number.isFinite(x) ? x : minX)),
    y: Math.max(minY, Math.min(maxY, Number.isFinite(y) ? y : minY)),
  };
}

export function computeArenaDistance(posA, posB) {
  const dx = Number(posA?.x ?? 0) - Number(posB?.x ?? 0);
  const dy = Number(posA?.y ?? 0) - Number(posB?.y ?? 0);
  return Math.hypot(dx, dy);
}

export function worldToMinimapPercent(pos) {
  const clamped = clampToArenaBounds(pos?.x ?? ARENA_2D_WORLD.width / 2, pos?.y ?? ARENA_2D_WORLD.height / 2);
  return {
    leftPct: Math.round((clamped.x / ARENA_2D_WORLD.width) * 1000) / 10,
    topPct: Math.round((clamped.y / ARENA_2D_WORLD.height) * 1000) / 10,
  };
}

export function isPointInTallGrass(pos) {
  if (!pos) return false;
  return ARENA_TERRAIN_ZONES.some((z) => {
    if (z.type !== 'tall_grass') return false;
    const nx = (pos.x - z.x) / z.rx;
    const ny = (pos.y - z.y) / z.ry;
    return nx * nx + ny * ny <= 1;
  });
}
