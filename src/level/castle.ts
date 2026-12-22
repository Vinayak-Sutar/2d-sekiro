import { Rect } from '../core/math';
import { TileMap, TILE } from '../physics/tilemap';
import type { LevelDef } from './level01';

const W = 80, H = 80;
const tx = (t: number) => (t + 0.5) * TILE;   // tile centre x
const ty = (t: number) => t * TILE;           // tile top y (= feet y when standing on row t)
/** the underside of the beam in row t: what a bat hangs from */
const under = (t: number) => t * TILE + 8;
const R = (x: number, y: number, w: number, h: number): Rect => ({ x: x * TILE, y: y * TILE, w: w * TILE, h: h * TILE });

/**
 * "Castle Keep": the canopy's climb taken indoors. Five storeys of one old keep, one over the other, each crossed
 * from end to end; the stair between two storeys has fallen, so the way up is over what is left of it.
 *
 * Measured against the hero as the canopy is (a jump rises 3.2 tiles, a second one in the air makes it 5.9): the way
 * up never asks for a rise of more than 3 or a gap of more than 4. `cine/castlecheck.ts` jumps every step of it.
 *
 *   Gate Hall (floor row 76, left to right) → Armoury (63, right to left) → Hall of Lamps (50, left to right, over a
 *   pit of spears on hanging lamps) → Upper Gallery (35, right to left) → Throne Room (22, left to right)
 *
 * Five relics: along the Gate Hall's rafters; on a beam only the hook reaches; over the lamps; up the shaft in the
 * Upper Gallery; and in the roof of the Throne Room.
 */
export function buildCastle(): LevelDef {
  const g: string[][] = Array.from({ length: H }, () => Array(W).fill('.'));
  const fill = (x0: number, y0: number, x1: number, y1: number, c = '#') => {
    for (let y = Math.max(0, y0); y <= Math.min(H - 1, y1); y++)
      for (let x = Math.max(0, x0); x <= Math.min(W - 1, x1); x++) g[y][x] = c;
  };

  // the keep: its two outer walls, its roof, and the floors between its storeys, each open at one end for the stair
  fill(0, 0, 1, H - 1);
  fill(W - 2, 0, W - 1, H - 1);
  fill(0, 0, W - 1, 8);
  fill(0, 76, W - 1, H - 1);
  fill(2, 63, 77, 64); fill(66, 63, 75, 64, '.');
  fill(2, 50, 77, 52); fill(2, 50, 9, 52, '.');
  fill(2, 35, 77, 36); fill(66, 35, 75, 36, '.');
  fill(2, 22, 77, 23); fill(2, 22, 11, 23, '.');

  // ── Gate Hall (floor 76)
  fill(18, 74, 21, 75);                  // a fallen block
  fill(30, 76, 34, 76, '.');             // the pit
  fill(30, 77, 34, 77, '^');
  fill(38, 73, 44, 73, '=');             // up to the rafters, and back along them over the pit
  fill(47, 70, 52, 70, '=');
  fill(38, 67, 44, 67, '=');
  fill(24, 67, 34, 67, '=');
  fill(60, 74, 64, 75);                  // what is left of the stair
  fill(67, 72, 71, 72, '=');
  fill(73, 69, 77, 69, '=');
  fill(66, 66, 70, 66, '=');

  // ── Armoury (floor 63)
  fill(38, 61, 41, 62);
  fill(50, 56, 52, 56, '=');             // a beam only the hook reaches (7 up)
  fill(12, 61, 15, 62);                  // the stair
  fill(6, 58, 10, 58, '=');
  fill(2, 55, 5, 55, '=');
  fill(7, 53, 9, 53, '=');

  // ── Hall of Lamps (floor 50): the floor is gone, and the lamps still hang over the spears below it
  fill(26, 50, 52, 51, '.');
  fill(26, 51, 52, 51, '^');
  fill(28, 48, 31, 48, '=');
  fill(34, 46, 37, 46, '=');
  fill(40, 44, 43, 44, '=');
  fill(46, 47, 49, 47, '=');
  fill(34, 40, 36, 40, '=');             // over the lamps
  fill(70, 47, 74, 47, '=');             // the stair
  fill(64, 44, 68, 44, '=');
  fill(71, 41, 75, 41, '=');
  fill(66, 38, 69, 38, '=');

  // ── Upper Gallery (floor 35)
  fill(44, 24, 44, 32); fill(48, 24, 48, 32); // the shaft: in under its wall (two rows), up between the walls
  fill(45, 23, 47, 23, '.');
  fill(45, 25, 47, 25, '=');             // its lid
  fill(14, 33, 17, 34);                  // the stair
  fill(8, 30, 12, 30, '=');
  fill(3, 27, 6, 27, '=');
  fill(8, 25, 11, 25, '=');

  // ── Throne Room (floor 22)
  fill(60, 20, 77, 21);                  // the dais
  fill(64, 18, 77, 19);
  fill(55, 16, 58, 16, '=');             // up into the roof
  fill(48, 13, 52, 13, '=');

  const map = TileMap.fromRows(g.map((r) => r.join('')));

  return {
    id: 'castle',
    theme: 'castle',
    map,
    spawn: { x: tx(5), y: ty(76) },
    shrines: [{ x: tx(9), y: ty(76) }, { x: tx(15), y: ty(50) }, { x: tx(62), y: ty(35) }, { x: tx(16), y: ty(22) }],
    anchors: [{ x: tx(50), y: ty(54.5) }],
    entities: [
      // Each storey brings one new small thing, and the throne room has them all.
      // Gate Hall: one who sees you coming, one with his back turned, one by the stair. Bats asleep over the one with his back turned (creep, and neither knows)
      { type: 'bat', x: tx(41), y: under(73) }, { type: 'bat', x: tx(42.2), y: under(73) },
      { type: 'matka', x: tx(74.8), y: ty(76), facing: -1 },
      { type: 'padati', x: tx(27), y: ty(76), facing: -1 },
      { type: 'dhalait', x: tx(44), y: ty(76), facing: 1, posted: true },
      { type: 'padati', x: tx(56), y: ty(76), facing: -1 },
      // Armoury (he comes from the right): scorpions, the first of them alone; three pots there, and only two of them pots
      { type: 'bichhu', x: tx(49.5), y: ty(63), facing: 1 },
      { type: 'matka', x: tx(43.8), y: ty(63), facing: 1 },
      { type: 'bichhu', x: tx(28), y: ty(63), facing: 1 },
      { type: 'padati', x: tx(57), y: ty(63), facing: -1, posted: true },
      { type: 'dhalait', x: tx(34), y: ty(63), facing: 1 },
      { type: 'gada', x: tx(22), y: ty(63), facing: 1, posted: true },
      // Hall of Lamps: the far side of the pit, and a bombardier who throws across it; bats round the relic
      { type: 'golandaz', x: tx(58.5), y: ty(50), facing: -1, posted: true },
      { type: 'bat', x: tx(34.1), y: under(40) }, { type: 'bat', x: tx(35.9), y: under(40) },
      { type: 'padati', x: tx(56), y: ty(50), facing: 1, posted: true },
      { type: 'gada', x: tx(62), y: ty(50), facing: -1 },
      // Upper Gallery: a puppet hung between two men, who are there to be hit with it
      { type: 'kathputli', x: tx(29), y: ty(35), facing: 1 },
      { type: 'bat', x: tx(8.7), y: under(30) }, { type: 'bat', x: tx(11.3), y: under(30) },
      { type: 'matka', x: tx(5.2), y: ty(35), facing: 1 },
      { type: 'dhalait', x: tx(53), y: ty(35), facing: -1, posted: true },
      { type: 'padati', x: tx(37), y: ty(35), facing: 1 },
      { type: 'gada', x: tx(23), y: ty(35), facing: -1, posted: true },
      // Throne Room: a shield before, bombs behind him, a puppet either side
      { type: 'kathputli', x: tx(25), y: ty(22), facing: -1 }, { type: 'kathputli', x: tx(43), y: ty(22), facing: -1 },
      { type: 'golandaz', x: tx(38), y: ty(22), facing: -1 },
      { type: 'dhalait', x: tx(32), y: ty(22), facing: -1 },
      { type: 'dvarapala', x: tx(52), y: ty(22), facing: -1, posted: true },
    ],
    loot: [
      { kind: 'pot', x: tx(23), y: ty(76) }, { kind: 'pot', x: tx(50), y: ty(70) }, { kind: 'pot', x: tx(76), y: ty(76) }, { kind: 'pot', x: tx(77), y: ty(76) },
      { kind: 'pot', x: tx(76), y: ty(63) }, { kind: 'pot', x: tx(45), y: ty(63) }, { kind: 'pot', x: tx(46), y: ty(63) },
      { kind: 'pot', x: tx(23), y: ty(50) }, { kind: 'pot', x: tx(41), y: ty(44) }, { kind: 'pot', x: tx(77), y: ty(50) },
      { kind: 'pot', x: tx(58), y: ty(35) }, { kind: 'pot', x: tx(3), y: ty(35) }, { kind: 'pot', x: tx(4), y: ty(35) },
      { kind: 'pot', x: tx(62), y: ty(20) }, { kind: 'pot', x: tx(63), y: ty(20) },
      { kind: 'chest', x: tx(75), y: ty(18), id: 'throne' },
      { kind: 'relic', x: tx(25), y: ty(67), id: 'rafters' },
      { kind: 'relic', x: tx(51.5), y: ty(56), id: 'hook-beam' },
      { kind: 'relic', x: tx(35), y: ty(40), id: 'lamps' },
      { kind: 'relic', x: tx(46), y: ty(25), id: 'shaft' },
      { kind: 'relic', x: tx(49), y: ty(13), id: 'roof' },
    ],
    signs: [
      { x: tx(13), y: ty(73), text: 'Climb to the throne room  ·  the stairs have fallen, the beams have not' },
      { x: tx(47), y: ty(58.6), text: 'Its shell turns a blade  ·  {down} + {attack}: cut low' },
      { x: tx(55), y: ty(60), text: 'Gold ring in reach: {hook}' },
      { x: tx(22), y: ty(46.6), text: 'The lamps will bear you' },
      { x: tx(51), y: ty(32), text: 'Cling to a wall, {jump} to kick to the other' },
    ],
    rooms: [R(0, 0, W, H)],
    areas: [
      { rect: R(0, 64, W, 16), title: 'Gate Hall', sub: 'Castle Keep: clear it, and look everywhere', tint: 0 },
      { rect: R(0, 51, W, 13), title: 'The Armoury', sub: '', tint: 0 },
      { rect: R(0, 36, W, 15), title: 'Hall of Lamps', sub: 'Mind the floor', tint: 0 },
      { rect: R(0, 23, W, 13), title: 'Upper Gallery', sub: '', tint: 0 },
      { rect: R(0, 0, W, 23), title: 'Throne Room', sub: 'It is still guarded', tint: 0 },
    ],
    arena: { x: -9999, y: -9999, w: 1, h: 1 },
    storeys: [
      { top: ty(9), floor: ty(22), kind: 'throne' }, { top: ty(24), floor: ty(35), kind: 'gallery' }, { top: ty(37), floor: ty(50), kind: 'lamps' },
      { top: ty(53), floor: ty(63), kind: 'armoury' }, { top: ty(65), floor: ty(76), kind: 'gate' },
    ],
    throne: { x: tx(69.5), y: ty(18) },
  };
}
