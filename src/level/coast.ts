import { Rect } from '../core/math';
import { TileMap, TILE } from '../physics/tilemap';
import { Coast, CoastPlan } from '../coast/coast';
import { brim } from '../coast/sea';
import type { LevelDef } from './level01';

const W = 420, H = 58;
const tx = (t: number) => (t + 0.5) * TILE;   // tile centre x
const ty = (t: number) => t * TILE;           // tile top y (= feet y when standing on row t)
const R = (x: number, y: number, w: number, h: number): Rect => ({ x: x * TILE, y: y * TILE, w: w * TILE, h: h * TILE });

/** Where there is rock behind him instead of the sky, and where there are the fort's walls (see src/coast/back). */
export const CAVES: Rect[] = [R(4, 26, 10, 29), R(4, 41, 163, 14), R(67, 37, 31, 18), R(142, 35, 5, 3), R(161, 34, 5, 8)];
export const HALLS: Rect[] = [R(159, 28, 10, 6), R(276, 22, 35, 12)];
/** the captain's ship: its deck, from end to end (px) */
export const SHIP = { x0: ty(214), x1: ty(241), deck: ty(32) };

/**
 * "Samudra Kot": a coast, and the fort that stands in the sea off it.
 *
 * It is a loop with a locked door at its start. The jetty is ten steps to the right of where he wakes, behind a
 * water-gate that only opens from the other side; so he goes left: tide pools, the palm grove and its cliff, the
 * blowholes, then down the sea's throat and all the way back underneath, to come up behind that gate. Only then the
 * ferry, the ship in the strait, the reef, and the fort.
 *
 *   beach (row 34, right to left) → grove → Chekavar (row 28) → blowholes → throat → crab caves (row 52, left to right)
 *   → Karkata → two bell chambers → [mist] Kalinga → the cistern, up to the jetty → ferry → Tandel's ship → reef
 *   → the fort's sluice (row 34 up to 22) → [mist] Rakhandar → sea wall → [mist] Makara
 *
 * One idea, taught, tested and turned: the water carries him, and he can go under it. The tide does it by itself (pools), a
 * bell does it when he asks (chambers), and in the last ring the enemy does it to him.
 * `cine/coastcheck.ts` jumps every step of it.
 */
export function buildCoast(): LevelDef {
  const g: string[][] = Array.from({ length: H }, () => Array(W).fill('.'));
  const fill = (x0: number, y0: number, x1: number, y1: number, c = '#') => {
    for (let y = Math.max(0, y0); y <= Math.min(H - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(W - 1, x1); x++) g[y][x] = c;
  };
  const dig = (x0: number, y0: number, x1: number, y1: number) => fill(x0, y0, x1, y1, '.');

  // ── the land
  fill(0, 0, 3, H - 1);
  fill(4, 37, 53, H - 1);
  fill(54, 28, 98, H - 1);
  fill(99, 34, 172, H - 1);
  fill(173, 46, 263, H - 1);             // the sea's floor
  fill(264, 34, W - 1, H - 1);

  // ── tide pools (floor 34)
  dig(131, 34, 141, 37);
  dig(142, 36, 146, 37);                 // under the bank: dry only when the tide is out
  fill(131, 36, 132, 36, '=');
  fill(140, 36, 141, 36, '=');

  // ── the grove: tappers' ropes and planks from crown to crown, and the cliff at the end of it
  fill(121, 29, 126, 29, '=');
  fill(114, 26, 119, 26, '=');
  fill(106, 29, 112, 29, '=');
  fill(115, 19, 118, 19, '=');           // above the tallest crown

  // ── the blowholes
  fill(44, 36, 53, 40);
  fill(40, 27, 43, 40);
  fill(26, 36, 39, 36, '^');
  fill(34, 35, 36, 36); fill(29, 35, 31, 36);
  fill(14, 25, 25, 40);
  fill(16, 18, 20, 18, '=');             // only the hook reaches it

  // ── the sea's throat, down into the caves
  dig(4, 25, 13, 51);

  // ── the caves (floor 52)
  dig(4, 41, 63, 51);
  fill(4, 30, 7, 30, '='); fill(10, 34, 13, 34, '='); fill(4, 38, 7, 38, '='); fill(10, 42, 13, 42, '='); fill(4, 46, 7, 46, '=');
  dig(18, 52, 23, 53);
  dig(64, 49, 66, 51);
  dig(67, 37, 77, 51); dig(78, 37, 85, 44);
  dig(86, 37, 97, 51); fill(86, 51, 97, 51, '^'); fill(91, 50, 92, 51);
  dig(98, 41, 101, 44);
  dig(102, 41, 104, 46); dig(105, 41, 107, 48); dig(108, 41, 148, 51);
  dig(149, 49, 150, 51);
  dig(151, 41, 166, 51);
  dig(162, 35, 165, 40); fill(162, 34, 165, 34, '=');
  fill(164, 40, 165, 40, '='); fill(162, 38, 163, 38, '='); fill(164, 36, 165, 36, '='); // (each one easy jump from the last, and from the water)

  // ── the bastion over the jetty: its gate is worked from inside
  fill(158, 0, 169, 27);
  fill(159, 28, 159, 30); fill(169, 28, 169, 29);
  fill(170, 34, 176, 34, '='); fill(170, 34, 172, 34);

  // ── the bottom of the strait: rocks, a drowned gatehouse with something in it, and the rock the ship is moored to
  fill(180, 45, 187, 45); fill(182, 44, 185, 44);
  fill(196, 40, 208, 41); fill(196, 42, 197, 43); fill(207, 42, 208, 45); fill(192, 45, 194, 45);
  fill(217, 44, 222, 45); fill(226, 35, 229, 45);

  // ── the ship in the strait, and the reef
  fill(214, 32, 240, 34);
  fill(225, 25, 229, 25, '=');
  fill(244, 34, 245, 45); fill(249, 34, 250, 45); fill(254, 34, 255, 45); fill(259, 34, 260, 45);
  fill(250, 27, 253, 27, '=');

  // ── the fort
  fill(274, 19, 276, 30);
  fill(277, 22, 300, 23); fill(300, 22, 300, 30);
  fill(281, 31, 286, 31, '='); fill(289, 28, 295, 28, '=');
  fill(311, 22, 357, 33);
  fill(301, 27, 303, 27, '=');
  fill(360, 26, 363, 26, '='); fill(364, 30, 367, 30, '=');
  fill(413, 0, W - 1, 39);               // (nothing to see: the sea wall ends, and the sea goes on)

  const D = ty(52), F = ty(34);
  const plan: CoastPlan = {
    waters: [
      { x0: ty(131), x1: ty(142), low: ty(38) - 9, high: brim(F), bottom: ty(38), by: 'tide' },                     // 0 pools
      { x0: ty(26), x1: ty(40), low: ty(37) - 12, high: ty(33), bottom: ty(37), by: 'tide' },                       // 1 under the blowholes
      { x0: ty(18), x1: ty(24), low: ty(54) - 9, high: brim(D), bottom: ty(54), by: 'tide', dark: true },           // 2 the crabs' pool
      { x0: ty(67), x1: ty(78), low: D + 8, high: brim(ty(45)), bottom: D, by: 'bell', dark: true },                // 3 first bell
      { x0: ty(86), x1: ty(98), low: D - 13, high: brim(ty(45)), bottom: D, by: 'bell', dark: true },               // 4 over the urchins
      { x0: ty(120), x1: ty(149), low: D + 8, high: D - 74, bottom: D, by: 'bell', dark: true },                    // 5 Kalinga's
      { x0: ty(151), x1: ty(167), low: D + 8, high: brim(ty(41)), bottom: D, by: 'bell', dark: true },              // 6 the cistern
      { x0: ty(173), x1: ty(264), low: F + 8, high: F + 8, bottom: ty(46), by: 'still', deep: true },               // 7 the open sea
      { x0: ty(301), x1: ty(311), low: F + 8, high: brim(ty(22)), bottom: F, by: 'bell' },                          // 8 the fort's sluice
      { x0: ty(374), x1: ty(403), low: F + 8, high: F - 74, bottom: F, by: 'bell' },                                // 9 Makara's
      { x0: ty(413), x1: ty(436), low: F + 10, high: F + 10, bottom: ty(50), by: 'still' },                         // 10 beyond the wall
      { x0: ty(142), x1: ty(147), low: ty(38) - 9, high: ty(36) - 26, bottom: ty(38), by: 'tide', roof: ty(36) },   // 11 under the bank
    ],
    palms: [
      { foot: { x: tx(121), y: F }, crown: { x: tx(127), y: ty(31) } },
      { foot: { x: tx(112), y: F }, crown: { x: tx(117), y: ty(24) } },
      { foot: { x: tx(109), y: F }, crown: { x: tx(103), y: ty(31) } },
      { foot: { x: tx(357), y: ty(22) }, crown: { x: tx(361), y: ty(20) } },
    ],
    spouts: [
      { x: tx(48), y: ty(36), top: ty(26), phase: 60 },
      { x: tx(35), y: ty(35), top: ty(26), phase: 0 },
      { x: tx(30), y: ty(35), top: ty(24), phase: 116 },
      { x: tx(8.5), y: D, top: ty(27), phase: 90 },
      { x: tx(259.5), y: ty(34), top: ty(28), phase: 20 },
    ],
    bells: [
      { x: tx(72), y: D - 66, water: 3 },
      { x: tx(82), y: ty(45) - 66, water: 4 },
      { x: tx(155), y: D - 66, water: 6 },
      { x: tx(306), y: F - 66, water: 8 },
    ],
    slabs: [
      { water: 3, col: 66, rows: [49, 51] },
      { water: 6, col: 150, rows: [49, 51] },
      { water: 5, col: 149, rows: [49, 51] },
      { water: 8, col: 300, rows: [31, 33] },
    ],
    gate: { cols: [159], rows: [31, 33], lever: { x: tx(167), y: F } },
    ferry: { x0: ty(177), x1: ty(214) - 128, sea: 7 },
    trials: [
      { who: 'Chekavar', x0: ty(68), x1: ty(98), floor: ty(28), from: 'right', room: R(67, 14, 32, 19), title: 'Chekavar', sub: 'whose sword is a belt', won: 'Chekavar is beaten' },
      { who: 'Karkata', x0: ty(36), x1: ty(62), floor: D, from: 'left', room: R(35, 41, 28, 14), title: 'Karkata', sub: 'the tide-pool king', won: 'Karkata is beaten' },
      { who: 'Kalinga', fog: true, x0: ty(121), x1: ty(148), floor: D, from: 'left', room: R(120, 40, 29, 15), title: 'Kalinga', sub: 'of the drowned temple', won: 'KALINGA FELLED', wonSub: 'the way up is open', wet: 5 },
      { who: 'Tandel', x0: ty(215), x1: ty(240), floor: ty(32), from: 'left', room: R(213, 18, 29, 17), title: 'Tandel', sub: 'master of the strait', won: 'Tandel is beaten', crew: ['Dakait', 'Bandukchi'] },
      { who: 'Rakhandar', fog: true, x0: ty(326), x1: ty(354), floor: ty(22), from: 'left', room: R(325, 8, 31, 18), title: 'Rakhandar', sub: 'who never leaves his post', won: 'RAKHANDAR FELLED', wonSub: 'the watch is over' },
      { who: 'Makara', fog: true, x0: ty(375), x1: ty(402), floor: F, from: 'left', room: R(373, 20, 31, 18), title: 'Makara', sub: 'the gate of the sea', won: 'MAKARA FELLED', wonSub: 'Samudra Kot is quiet', wet: 9 },
    ],
  };

  return {
    id: 'coast', theme: 'coast',
    map: TileMap.fromRows(g.map((r) => r.join(''))),
    works: (w) => new Coast(w, plan),
    hide: (x, y) => (x >= 214 && x <= 240 && y >= 32 && y <= 34) || (x >= 225 && x <= 229 && y === 25) || (x >= 413 && y < 40),
    spawn: { x: tx(154), y: F },
    entities: [
      // the beach and the grove
      { type: 'khekda', x: tx(144), y: F, facing: -1 },
      { type: 'khekda', x: tx(136), y: ty(38), facing: 1 },
      { type: 'bandar', x: tx(128), y: F, facing: 1 },
      { type: 'khalashi', x: tx(117), y: F, facing: 1 },
      { type: 'shekru', x: tx(123), y: ty(29), facing: 1 },
      { type: 'shekru', x: tx(109), y: ty(29), facing: 1 },
      { type: 'khekda', x: tx(107), y: F, facing: 1 },
      { type: 'chekavar', x: tx(77), y: ty(28), facing: 1 },
      // the blowholes
      { type: 'khekda', x: tx(51), y: ty(36), facing: 1 },
      { type: 'chhatri', x: tx(38), y: ty(27) + 6, facing: 1 },
      { type: 'chhatri', x: tx(32.5), y: ty(28), facing: 1 },
      { type: 'chhatri', x: tx(27.5), y: ty(27), facing: 1 },
      { type: 'khalashi', x: tx(18), y: ty(25), facing: 1 },
      // the caves
      { type: 'khekda', x: tx(20), y: ty(54), facing: -1 },
      { type: 'khekda', x: tx(28), y: D, facing: -1 },
      { type: 'chhatri', x: tx(31), y: D - 62, facing: -1 },
      { type: 'karkata', x: tx(54), y: D, facing: -1 },
      { type: 'chhatri', x: tx(89), y: ty(45) - 26, facing: -1 },
      { type: 'chhatri', x: tx(95), y: ty(45) - 44, facing: -1 },
      { type: 'kalinga', x: tx(140), y: D, facing: -1 },
      // the strait
      { type: 'udan', x: tx(188), y: F + 60, facing: -1 },
      { type: 'udan', x: tx(196), y: F + 60, facing: -1 },
      { type: 'udan', x: tx(204), y: F + 60, facing: -1 },
      { type: 'chhatri', x: tx(190), y: ty(41), facing: -1 },
      { type: 'chhatri', x: tx(212), y: ty(40), facing: -1 },
      { type: 'khekda', x: tx(202), y: ty(46), facing: -1 },
      { type: 'boarder', x: tx(222), y: ty(32), facing: -1 },
      { type: 'boarder', x: tx(231), y: ty(32), facing: -1 },
      { type: 'bandukchi', x: tx(236), y: ty(32), facing: -1 },
      { type: 'tandel', x: tx(233), y: ty(32), facing: -1 },
      { type: 'chhatri', x: tx(247), y: ty(32), facing: -1 },
      { type: 'chhatri', x: tx(252), y: ty(31), facing: -1 },
      { type: 'udan', x: tx(257), y: F + 60, facing: -1 },
      // the fort
      { type: 'khalashi', x: tx(283), y: F, facing: -1 },
      { type: 'dakait', x: tx(292), y: F, facing: -1 },
      { type: 'dhalait', x: tx(292), y: ty(28), facing: -1 },
      { type: 'bandukchi', x: tx(306), y: F, facing: -1 },
      { type: 'bandar', x: tx(276), y: F, facing: -1 },
      { type: 'padati', x: tx(290), y: ty(22), facing: 1 },
      { type: 'khalashi', x: tx(315), y: ty(22), facing: -1 },
      { type: 'rakhandar', x: tx(343), y: ty(22), facing: -1 },
      { type: 'makara', x: tx(393), y: F, facing: -1 },
    ],
    shrines: [
      { x: tx(150), y: F },
      { x: tx(62), y: ty(28) },
      { x: tx(113), y: D },
      { x: tx(268), y: F },
      { x: tx(321), y: ty(22) },
      { x: tx(369), y: F },
    ],
    anchors: [
      { x: tx(22), y: ty(17) },          // over the cliff head, to the plank only it reaches
      { x: tx(95), y: ty(43) },        // out of the urchins again
      { x: tx(248), y: ty(27) },
      { x: tx(222), y: ty(24) },         // the captain's mast, to the crow's nest
    ],
    loot: [
      { kind: 'relic', id: 'tide', x: tx(145), y: ty(38) },
      { kind: 'relic', id: 'treetop', x: tx(116), y: ty(19) },
      { kind: 'relic', id: 'cliff-head', x: tx(17), y: ty(18) },
      { kind: 'relic', id: 'urchins', x: tx(91.5), y: ty(50) },
      { kind: 'relic', id: 'crow', x: tx(227), y: ty(25) },
      { kind: 'relic', id: 'sluice', x: tx(302), y: ty(27) },
      { kind: 'chest', x: tx(279), y: ty(22) },
      { kind: 'chest', x: tx(251), y: ty(27) },
      { kind: 'chest', x: tx(408), y: F },
      { kind: 'chest', x: tx(205), y: ty(46) },
      { kind: 'pot', x: tx(184), y: ty(44) }, { kind: 'pot', x: tx(200), y: ty(46) }, { kind: 'pot', x: tx(220), y: ty(44) },
      { kind: 'pot', x: tx(147), y: F }, { kind: 'pot', x: tx(129), y: F }, { kind: 'pot', x: tx(101), y: F }, { kind: 'pot', x: tx(66), y: ty(28) },
      { kind: 'pot', x: tx(42), y: ty(27) }, { kind: 'pot', x: tx(15), y: ty(25) }, { kind: 'pot', x: tx(34), y: D }, { kind: 'pot', x: tx(80), y: ty(45) },
      { kind: 'pot', x: tx(110), y: D }, { kind: 'pot', x: tx(161), y: F }, { kind: 'pot', x: tx(271), y: F }, { kind: 'pot', x: tx(297), y: F }, { kind: 'pot', x: tx(313), y: ty(22) },
    ],
    signs: [
      { x: tx(156), y: F - 74, text: 'the water-gate: it is worked from the other side' },
      { x: tx(137), y: F - 78, text: 'the sea goes out, and comes in again. it carries you. hold down to dive' },
      { x: tx(127), y: F - 150, text: 'stand on a palm, and jump' },
      { x: tx(48), y: ty(36) - 86, text: 'when the rock hisses, stand on it' },
      { x: tx(72), y: D - 124, text: 'strike the bell' },
      { x: tx(155), y: D - 124, text: 'strike the bell: the water takes you up' },
      { x: tx(174), y: F - 70, text: 'the ferry goes by itself. or dive: but something swims here' },
    ],
    rooms: [R(0, 8, W - 7, H - 12)],
    areas: [
      { rect: R(100, 0, 58, 40), title: 'Samudra Kot', sub: 'the coast, and the fort in the sea', tint: 0 },
      { rect: R(4, 0, 58, 40), title: 'The Blowholes', sub: 'the cliffs breathe', tint: 0 },
      { rect: R(4, 42, 32, 12), title: 'Under the Tide', sub: 'where the crabs go', tint: 0 },
      { rect: R(67, 37, 80, 16), title: 'The Drowned Temple', sub: 'its bells still work', tint: 0 },
      { rect: R(172, 0, 42, 45), title: 'The Strait', sub: 'something swims here', tint: 0 },
      { rect: R(264, 0, 60, 40), title: 'The Sea Fort', sub: 'red walls, and no road to them', tint: 0 },
      { rect: R(357, 0, 16, 40), title: 'The Sea Wall', sub: 'the last of the land', tint: 0 },
    ],
    arena: { x: -9999, y: -9999, w: 1, h: 1 },
  };
}
