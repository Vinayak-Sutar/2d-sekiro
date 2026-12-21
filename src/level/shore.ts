import { TileMap, TILE } from '../physics/tilemap';
import type { LevelDef } from './level01';

/**
 * The Moonlit Shore: Vrika's beach. One flat stretch of wet sand between two boulders, a fire at the left end,
 * and the wolf at the water's edge, howling at the moon until someone comes near. (Art: render/shore.ts.)
 * A little wider than the court: his leaps and the slam's waves need the room, and so does Sen to stay clear.
 */
export function buildShore(): LevelDef {
  const W = 50, H = 19, FLOOR = 16, WALL = 2;
  const rows = Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => (y >= FLOOR || x < WALL || x >= W - WALL ? '#' : '.')).join(''));
  const floorY = FLOOR * TILE, left = WALL * TILE, right = (W - WALL) * TILE, cx = (left + right) / 2;
  return {
    id: 'shore',
    map: TileMap.fromRows(rows),
    spawn: { x: cx - 300, y: floorY },
    entities: [{ type: 'vrika', x: cx + 190, y: floorY, facing: -1 }],
    shrines: [{ x: cx - 360, y: floorY }], anchors: [], signs: [],
    rooms: [{ x: left - 40, y: floorY + 72 - 560, w: right - left + 80, h: 560 }],
    areas: [{ rect: { x: 0, y: 0, w: W * TILE, h: H * TILE }, title: 'The Moonlit Shore', sub: 'Something is howling at the water\'s edge', tint: 0 }],
    arena: { x: -9999, y: -9999, w: 1, h: 1 },
    stage: { floorY, cx, left, right },
  };
}
