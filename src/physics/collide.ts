import { Rect, Vec } from '../core/math';
import { TileMap, TILE, T_ONEWAY, T_SPIKE } from './tilemap';

export interface Body { x: number; y: number; w: number; h: number; vx: number; vy: number }

export function rectSolid(map: TileMap, x: number, y: number, w: number, h: number): boolean {
  const x0 = Math.floor(x / TILE), x1 = Math.floor((x + w - 0.001) / TILE);
  const y0 = Math.floor(y / TILE), y1 = Math.floor((y + h - 0.001) / TILE);
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) if (map.solid(tx, ty)) return true;
  }
  return false;
}

function rowHasOneWay(map: TileMap, x: number, w: number, row: number): boolean {
  const x0 = Math.floor(x / TILE), x1 = Math.floor((x + w - 0.001) / TILE);
  for (let tx = x0; tx <= x1; tx++) if (map.get(tx, row) === T_ONEWAY) return true;
  return false;
}

/** Move horizontally; returns true if blocked. Sub-steps to avoid tunnelling. */
export function moveX(map: TileMap, b: Body, dx: number): boolean {
  if (dx === 0) return false;
  const steps = Math.ceil(Math.abs(dx) / 6);
  const s = dx / steps;
  for (let i = 0; i < steps; i++) {
    const nx = b.x + s;
    if (rectSolid(map, nx, b.y, b.w, b.h)) {
      if (s > 0) b.x = Math.floor((nx + b.w - 0.001) / TILE) * TILE - b.w;
      else b.x = (Math.floor(nx / TILE) + 1) * TILE;
      return true;
    }
    b.x = nx;
  }
  return false;
}

export const MOVE_NONE = 0, MOVE_CEIL = 1, MOVE_LAND = 2;

/** Move vertically; returns MOVE_CEIL / MOVE_LAND on collision. One-way tiles only stop downward motion. */
export function moveY(map: TileMap, b: Body, dy: number, dropThrough = false): number {
  if (dy === 0) return MOVE_NONE;
  const steps = Math.ceil(Math.abs(dy) / 6);
  const s = dy / steps;
  for (let i = 0; i < steps; i++) {
    const ny = b.y + s;
    if (rectSolid(map, b.x, ny, b.w, b.h)) {
      if (s > 0) {
        b.y = Math.floor((ny + b.h - 0.001) / TILE) * TILE - b.h;
        return MOVE_LAND;
      }
      b.y = (Math.floor(ny / TILE) + 1) * TILE;
      return MOVE_CEIL;
    }
    if (s > 0 && !dropThrough) {
      const oldRow = Math.floor((b.y + b.h - 0.001) / TILE);
      const newRow = Math.floor((ny + b.h - 0.001) / TILE);
      if (newRow > oldRow && rowHasOneWay(map, b.x, b.w, newRow)) {
        b.y = newRow * TILE - b.h;
        return MOVE_LAND;
      }
    }
    b.y = ny;
  }
  return MOVE_NONE;
}

export function onGround(map: TileMap, b: Body): boolean {
  if (rectSolid(map, b.x, b.y + b.h, b.w, 1)) return true;
  const bottom = b.y + b.h;
  const row = Math.round(bottom / TILE);
  return Math.abs(bottom - row * TILE) < 0.5 && rowHasOneWay(map, b.x, b.w, row);
}

export function onOneWay(map: TileMap, b: Body): boolean {
  const bottom = b.y + b.h;
  const row = Math.round(bottom / TILE);
  return Math.abs(bottom - row * TILE) < 0.5 && rowHasOneWay(map, b.x, b.w, row) && !rectSolid(map, b.x, bottom, b.w, 1);
}

/** -1 wall on left, 1 wall on right, 0 none. `reach` px of grace. */
export function wallSide(map: TileMap, b: Body, reach = 2): number {
  const y = b.y + 6, h = b.h - 12;
  if (rectSolid(map, b.x + b.w, y, reach, h)) return 1;
  if (rectSolid(map, b.x - reach, y, reach, h)) return -1;
  return 0;
}

/** Spikes hurt in the lower ~60% of their tile; pogo checks (`full`) use the whole tile for generosity. */
export function touchingSpike(map: TileMap, r: Rect, full = false): boolean {
  const x0 = Math.floor(r.x / TILE), x1 = Math.floor((r.x + r.w - 0.001) / TILE);
  const y0 = Math.floor(r.y / TILE), y1 = Math.floor((r.y + r.h - 0.001) / TILE);
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      if (map.get(tx, ty) !== T_SPIKE) continue;
      const top = ty * TILE + (full ? 0 : TILE * 0.4);
      if (r.y + r.h > top && r.x + r.w > tx * TILE + 3 && r.x < tx * TILE + TILE - 3) return true;
    }
  }
  return false;
}

/** Is the straight line between a and b free of solid tiles (ignoring the last few px at b)? */
export function lineOfSight(map: TileMap, a: Vec, b: Vec): boolean {
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
  const n = Math.ceil(d / 8);
  for (let i = 1; i < n - 1; i++) {
    const k = i / n;
    if (map.solidAt(a.x + dx * k, a.y + dy * k)) return false;
  }
  return true;
}
