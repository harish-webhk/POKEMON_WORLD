import { ARENA_2D_WORLD } from '../../arena2d/arena2dConfig.js';

/**
 * Spatial bridge mapping 2D engine arena coordinates (`1000 x 580`)
 * seamlessly into 3D stadium meter space (`22m x 12.76m`) centered at `(0, 0, 0)`.
 */
export const ARENA_3D_SCALE = 0.022;
export const ARENA_3D_HALF_WIDTH = (ARENA_2D_WORLD.width * ARENA_3D_SCALE) / 2; // 11.0m
export const ARENA_3D_HALF_DEPTH = (ARENA_2D_WORLD.height * ARENA_3D_SCALE) / 2; // 6.38m

export function world2DTo3D(x2d = 500, y2d = 290, elevation = 0) {
  const cx = Number(x2d) - ARENA_2D_WORLD.width / 2;
  const cy = Number(y2d) - ARENA_2D_WORLD.height / 2;
  return {
    x: cx * ARENA_3D_SCALE,
    y: elevation,
    z: cy * ARENA_3D_SCALE,
  };
}

export function world3DTo2D(x3d = 0, z3d = 0) {
  return {
    x: x3d / ARENA_3D_SCALE + ARENA_2D_WORLD.width / 2,
    y: z3d / ARENA_3D_SCALE + ARENA_2D_WORLD.height / 2,
  };
}

export function length2DTo3D(px = 0) {
  return Number(px || 0) * ARENA_3D_SCALE;
}
