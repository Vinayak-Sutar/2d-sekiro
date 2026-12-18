import { TileMap, TILE } from '../physics/tilemap';
import type { LevelDef } from '../level/level01';

/** A small stage for judging the character: open floor, a tall pillar to cling to, a ledge, a step. */
export function buildLabLevel(): LevelDef {
  const W = 64, H = 22;
  const g: string[][] = Array.from({ length: H }, () => Array(W).fill('.'));
  const fill = (x0: number, y0: number, x1: number, y1: number, c = '#') => {
    for (let y = Math.max(0, y0); y <= Math.min(H - 1, y1); y++)
      for (let x = Math.max(0, x0); x <= Math.min(W - 1, x1); x++) g[y][x] = c;
  };
  fill(0, 18, W - 1, H - 1);        // floor (feet at row 18)
  fill(0, 0, 1, H - 1);             // left wall
  fill(W - 2, 0, W - 1, H - 1);     // right wall
  fill(44, 5, 46, 17);              // tall pillar: cling to either face
  fill(22, 13, 28, 13, '=');        // one-way ledge
  fill(33, 16, 36, 17);             // low step
  const tx = (t: number) => (t + 0.5) * TILE;
  const ty = (t: number) => t * TILE;
  return {
    map: TileMap.fromRows(g.map((r) => r.join(''))),
    spawn: { x: tx(10), y: ty(18) },
    entities: [{ type: 'dummy', x: tx(18), y: ty(18) }],
    shrines: [{ x: tx(5), y: ty(18) }],
    anchors: [{ x: tx(13), y: ty(12) }, { x: tx(25), y: ty(8) }, { x: tx(38), y: ty(9) }, { x: tx(52), y: ty(11) }],
    signs: [],
    rooms: [{ x: 0, y: 0, w: W * TILE, h: H * TILE }],
    areas: [],
    arena: { x: -9999, y: -9999, w: 1, h: 1 },
  };
}
