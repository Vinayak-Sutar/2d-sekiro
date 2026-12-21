import { TileMap, TILE } from '../physics/tilemap';
import type { LevelDef } from './level01';

/**
 * The Storm Rampart: Meghanada's ground. The flat top of Lanka's wall between two towers, a fire at the left end,
 * and the rakshasa prince at the far end with his spear planted, the storm gathering over him. (Art: render/rampart.ts.)
 * As wide as the shore: his lunges and lightning need the room, and so does Sen to jump the bolts.
 */
export function buildRampart(): LevelDef {
  const W = 50, H = 19, FLOOR = 16, WALL = 2;
  const rows = Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => (y >= FLOOR || x < WALL || x >= W - WALL ? '#' : '.')).join(''));
  const floorY = FLOOR * TILE, left = WALL * TILE, right = (W - WALL) * TILE, cx = (left + right) / 2;
  return {
    id: 'rampart',
    map: TileMap.fromRows(rows),
    spawn: { x: cx - 300, y: floorY },
    entities: [{ type: 'meghanada', x: cx + 200, y: floorY, facing: -1 }],
    shrines: [{ x: cx - 360, y: floorY }], anchors: [], signs: [],
    rooms: [{ x: left - 40, y: floorY + 72 - 560, w: right - left + 80, h: 560 }],
    areas: [{ rect: { x: 0, y: 0, w: W * TILE, h: H * TILE }, title: 'The Storm Rampart', sub: 'Thunder over the walls of Lanka', tint: 0 }],
    arena: { x: -9999, y: -9999, w: 1, h: 1 },
    stage: { floorY, cx, left, right },
  };
}
