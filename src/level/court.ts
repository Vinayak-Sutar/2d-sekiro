import { TileMap, TILE } from '../physics/tilemap';
import type { LevelDef } from './level01';

/** One flat arena, walled at both ends, fought over in five waves: a foot soldier, two of them, the shield-bearer, the mace-bearer, the guardian. A fire to rest at burns near the left end. The picture around it is chosen (render/places). */
export function buildCourt(): LevelDef {
  const W = 44, H = 19, FLOOR = 16, WALL = 2;
  const rows = Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => (y >= FLOOR || x < WALL || x >= W - WALL ? '#' : '.')).join(''));
  const floorY = FLOOR * TILE, left = WALL * TILE, right = (W - WALL) * TILE, cx = (left + right) / 2;
  return {
    id: 'court',
    map: TileMap.fromRows(rows),
    spawn: { x: cx - 190, y: floorY },
    entities: [],
    waves: [
      [{ type: 'padati', x: cx + 150, y: floorY, facing: 1 }],
      [{ type: 'padati', x: cx + 130, y: floorY, facing: -1 }, { type: 'padati', x: cx + 190, y: floorY, facing: -1, posted: true }],
      [{ type: 'dhalait', x: cx + 170, y: floorY, facing: -1, posted: true }],
      [{ type: 'gada', x: cx + 170, y: floorY, facing: -1, posted: true }],
      [{ type: 'dvarapala', x: cx + 170, y: floorY, facing: -1, posted: true }],
    ],
    shrines: [{ x: cx - 300, y: floorY }], anchors: [], signs: [],
    // the view stops a little way into the end pillars, and 72 px below the line the fighters stand on
    rooms: [{ x: left - 40, y: floorY + 72 - 560, w: right - left + 80, h: 560 }],
    areas: [{ rect: { x: 0, y: 0, w: W * TILE, h: H * TILE }, title: 'The Temple Court', sub: 'Watch the weapon for the blow. Watch the front foot for the moment.', tint: 0 }],
    arena: { x: -9999, y: -9999, w: 1, h: 1 },
    stage: { floorY, cx, left, right },
    rematch: 300,
  };
}
