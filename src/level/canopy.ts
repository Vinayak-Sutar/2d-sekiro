import { Rect } from '../core/math';
import { TileMap, TILE } from '../physics/tilemap';
import type { LevelDef } from './level01';

const W = 64, H = 64;
const tx = (t: number) => (t + 0.5) * TILE;   // tile centre x
const ty = (t: number) => t * TILE;           // tile top y (= feet y when standing on row t)
const R = (x: number, y: number, w: number, h: number): Rect => ({ x: x * TILE, y: y * TILE, w: w * TILE, h: h * TILE });

/**
 * "Canopy Climb": a test of the vertical. One tall clearing in the jungle, climbed from the forest floor to the
 * shrine in the crowns of the trees, along branches and the broken stone of an older temple.
 *
 * Every step is measured against the hero's reach (a jump rises 3.2 tiles and carries 4.4; a second jump in the
 * air rises 5.9 and carries 7.8): the stepping branches rise 3 and leave a gap of at most 3, and the one higher
 * step (to the Root Bridge's stone) is 5, for the second jump.
 *
 *   Forest Floor (row 58) → three branches → Fallen Shrine (49, right) → three branches → Root Bridge (40, left)
 *   → stone and branches → Banyan Terrace (29, right) → four branches → Canopy Shrine (17, left)
 *
 * Five relics are put where only the curious go: past the thorns; under the Root Bridge (drop through it); on a
 * branch only the hook reaches; at the top of the wall-kick shaft; and above the shrine.
 */
export function buildCanopy(): LevelDef {
  const g: string[][] = Array.from({ length: H }, () => Array(W).fill('.'));
  const fill = (x0: number, y0: number, x1: number, y1: number, c = '#') => {
    for (let y = Math.max(0, y0); y <= Math.min(H - 1, y1); y++)
      for (let x = Math.max(0, x0); x <= Math.min(W - 1, x1); x++) g[y][x] = c;
  };

  // the clearing: walls of trunks to either side, the canopy over it, the forest floor under it
  fill(0, 0, 1, H - 1);
  fill(W - 2, 0, W - 1, H - 1);
  fill(0, 0, W - 1, 2);
  fill(0, 58, W - 1, H - 1);

  // ── Forest Floor (row 58)
  fill(20, 56, 23, 57);                  // a fallen block of the old temple
  fill(44, 58, 48, 58, '.');             // the thorn pit
  fill(44, 59, 48, 59, '^');

  // ── up to the Fallen Shrine
  fill(34, 55, 38, 55, '=');
  fill(40, 52, 44, 52, '=');
  fill(46, 49, 61, 50);                  // the Fallen Shrine: its stone floor reaches the right wall

  // ── back to the left, to the Root Bridge
  fill(38, 46, 42, 46, '=');
  fill(30, 43, 34, 43, '=');
  fill(8, 40, 26, 40, '=');              // the Root Bridge: one long branch
  fill(2, 40, 7, 41);                    // the stone its rest fire stands on
  fill(10, 45, 12, 45, '=');             // a branch hidden under it

  // ── up to the Banyan Terrace
  fill(27, 35, 30, 36);                  // a block of carved stone (the second jump)
  fill(34, 32, 38, 32, '=');
  fill(41, 29, 61, 30);                  // the Banyan Terrace
  fill(58, 11, 58, 26);                  // the shaft's left wall; the gap under it (rows 27-28, his height twice) is the way in
  fill(59, 12, 61, 12, '=');             // the shaft's lid: a relic sits on it
  fill(46, 22, 48, 22, '=');             // a branch only the hook reaches (7 up: past a second jump)

  // ── up to the Canopy Shrine
  fill(33, 26, 37, 26, '=');
  fill(25, 23, 29, 23, '=');
  fill(17, 20, 21, 20, '=');
  fill(2, 17, 14, 18);                   // the Canopy Shrine
  fill(8, 13, 10, 13, '=');
  fill(3, 10, 5, 10, '=');               // above the shrine, the last relic

  const map = TileMap.fromRows(g.map((r) => r.join('')));

  return {
    id: 'canopy',
    theme: 'jungle',
    map,
    spawn: { x: tx(4), y: ty(58) },
    // the third fire is at the foot of the shaft, behind the wall: past the foes, not among them
    shrines: [{ x: tx(8), y: ty(58) }, { x: tx(4), y: ty(40) }, { x: tx(60), y: ty(29) }],
    anchors: [{ x: tx(46), y: ty(20.5) }], // 260 px over the terrace: in reach of the hook (280)
    entities: [
      { type: 'padati', x: tx(28), y: ty(58), facing: -1 },
      // his back is to the way up: a silent kill for whoever comes quietly
      { type: 'padati', x: tx(55), y: ty(49), facing: 1, posted: true },
      { type: 'dhalait', x: tx(14), y: ty(40), facing: 1, posted: true },
      { type: 'padati', x: tx(20), y: ty(40), facing: 1 },
      { type: 'padati', x: tx(46), y: ty(29), facing: -1 },
      { type: 'gada', x: tx(52), y: ty(29), facing: -1, posted: true },
      { type: 'dvarapala', x: tx(9), y: ty(17), facing: 1, posted: true },
    ],
    loot: [
      { kind: 'pot', x: tx(51), y: ty(58) }, { kind: 'pot', x: tx(53), y: ty(58) },
      { kind: 'pot', x: tx(59), y: ty(49) }, { kind: 'pot', x: tx(60), y: ty(49) },
      { kind: 'pot', x: tx(10), y: ty(40) },
      { kind: 'pot', x: tx(43), y: ty(29) },
      { kind: 'pot', x: tx(35), y: ty(26) },
      { kind: 'chest', x: tx(4), y: ty(17), id: 'shrine' },
      { kind: 'relic', x: tx(58), y: ty(58), id: 'floor' },
      { kind: 'relic', x: tx(11), y: ty(45), id: 'under-bridge' },
      { kind: 'relic', x: tx(47.5), y: ty(22), id: 'hook-branch' },
      { kind: 'relic', x: tx(60), y: ty(12), id: 'shaft' },
      { kind: 'relic', x: tx(4), y: ty(10), id: 'crown' },
    ],
    signs: [
      { x: tx(14), y: ty(55), text: 'Climb to the canopy  ·  {jump}, then {jump} again in the air' },
      { x: tx(14), y: ty(53.6), text: 'Pran is taken from the fallen. Die, and it waits where you fell' },
      { x: tx(50), y: ty(56), text: 'Strike pots for gold' },
      { x: tx(12), y: ty(37.4), text: '{down} + {jump}: drop through a branch' },
      { x: tx(44), y: ty(26.4), text: 'Gold ring in reach: {hook}' },
      { x: tx(55), y: ty(26.4), text: 'Cling to a wall, {jump} to kick to the other' },
    ],
    rooms: [R(0, 0, W, H)],
    areas: [
      { rect: R(0, 50, W, 14), title: 'Forest Floor', sub: 'Canopy Climb: clear it, and look everywhere', tint: 0 },
      { rect: R(38, 41, 26, 9), title: 'Fallen Shrine', sub: '', tint: 0 },
      { rect: R(0, 33, 38, 17), title: 'Root Bridge', sub: '', tint: 0 },
      { rect: R(31, 0, 33, 33), title: 'Banyan Terrace', sub: '', tint: 0 },
      { rect: R(0, 0, 31, 33), title: 'Canopy Shrine', sub: 'Its keeper has not left his post', tint: 0 },
    ],
    arena: { x: -9999, y: -9999, w: 1, h: 1 },
  };
}
