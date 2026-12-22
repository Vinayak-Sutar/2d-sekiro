import { Rect } from '../core/math';
import { TileMap, TILE } from '../physics/tilemap';
import type { Prop } from '../render/fieldArt';
import type { LevelDef } from './level01';

const W = 270, H = 16, F = 13;
const tx = (t: number) => (t + 0.5) * TILE, ty = (t: number) => t * TILE;
const R = (x: number, y: number, w: number, h: number): Rect => ({ x: x * TILE, y: y * TILE, w: w * TILE, h: h * TILE });

/** the palisade: columns of the wall, the first row of its gate, and the row its fighting-deck stands at */
export const WALL = { x0: 188, x1: 189, deck: 7, from: 184 };
const [EDGE_L, EDGE_R] = [2, W - 3];

/**
 * "The Battlefield": one long stretch of open ground, west to east. A battle goes on all the way along it.
 *
 *  The Camp (his men are waiting) → The Open Field (the two lines meet) → the mace-bearer's ring
 *  → The Arrow Ground (trenches, and roofs to stand under) → the swordsman's ring
 *  → The Palisade (his men bring up a ram; he keeps the enemy off it) → what comes out through the gate
 *  → The Enemy Camp → the man who holds it
 *
 * It is flat but for a step up here and there: nothing is climbed. What changes is what the battle asks of him. Every
 * stretch ends the same way: the crowd falls away, fire closes the field on both sides, and there is one man left in it.
 * The four rings are bare and level, 24 columns across, with a rest fire a few steps before each.
 */
export function buildField(): LevelDef {
  const g: string[][] = Array.from({ length: H }, () => Array(W).fill('.'));
  const fill = (x0: number, y0: number, x1: number, y1: number, c = '#') => { for (let y = Math.max(0, y0); y <= Math.min(H - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(W - 1, x1); x++) g[y][x] = c; };
  fill(0, F, W - 1, H - 1);
  fill(0, 0, EDGE_L - 1, F); fill(EDGE_R + 1, 0, W - 1, F); // the ends of it, never seen
  const rise = (x0: number, x1: number) => fill(x0, F - 1, x1, F - 1), dip = (x0: number, x1: number) => fill(x0, F, x1, F, '.');
  rise(29, 35);              // the low ridge from which the enemy's line is first seen
  dip(98, 101); dip(110, 113); // trenches
  rise(117, 122);
  rise(212, 218);            // the enemy camp stands on two low steps
  rise(233, W - 1);
  // roofs to stand under: hides on posts, open to the sides
  const roofs: [number, number][] = [[103, F - 3], [118, F - 4], [125, F - 3]];
  for (const [x, y] of roofs) fill(x, y, x + 3, y, '=');
  // the palisade: a wall with a gate in it, a fighting-deck out in front, and nothing to be climbed over
  fill(WALL.x0, 0, WALL.x1, F - 1);
  fill(WALL.from, WALL.deck, WALL.x0 - 1, WALL.deck);

  const props: Prop[] = [], add = (kind: Prop['kind'], x: number, more: Partial<Prop> = {}) => props.push({ kind, x: tx(x), y: ty(more.y ?? F), ...more, ...(more.y !== undefined ? { y: ty(more.y) } : {}) });
  // his own camp
  add('tent', 5, { seed: 1, camp: 'ally' }); add('tent', 14.5, { seed: 2, camp: 'ally', s: 1.15 }); add('tent', 24.5, { seed: 3, camp: 'ally', s: 0.9 });
  add('flag', 8.4, { camp: 'ally' }); add('flag', 19.6, { camp: 'ally', s: 1.2 }); add('rack', 17.6); add('drum', 21.2, { camp: 'ally' }); add('brazier', 26.6); add('cart', 10.4, { seed: 4 });
  add('flag', 32, { camp: 'ally', y: F - 1, s: 1.1 });
  // the open field: what earlier hours have left on it
  for (const [i, x] of [38, 42.5, 48, 53.2, 58, 69, 75.4, 86].entries()) add('fallen', x, { seed: i + 11 });
  add('cart', 45, { seed: 5, broken: true }); add('stakes', 51); add('flag', 55.4, { camp: 'foe', broken: true }); add('cart', 59.6, { seed: 6, broken: true, burning: true });
  add('flag', 63.8, { camp: 'ally', s: 1.1 }); add('flag', 79, { camp: 'foe', broken: true });
  // the arrow ground
  for (const [x, y] of roofs) add('roof', x + 1.5, { y: y === F - 4 ? F - 1 : F, w: 4 });
  for (const [i, x] of [96, 107.5, 115, 137, 144.6, 153].entries()) add('fallen', x, { seed: i + 31 });
  add('stakes', 95.2); add('stakes', 108.4); add('stakes', 115.4); add('cart', 129.4, { seed: 9, broken: true, burning: true }); add('flag', 132.6, { camp: 'ally', s: 1.1 }); add('flag', 147, { camp: 'foe', broken: true });
  // before the wall
  for (const [i, x] of [165.4, 172, 178].entries()) add('fallen', x, { seed: i + 41 });
  add('flag', 162.8, { camp: 'ally', s: 1.1 }); add('cart', 159.4, { seed: 15, broken: true });
  // the enemy camp
  add('flag', 192.4, { camp: 'foe', s: 1.2 }); add('brazier', 194.8); add('tent', 200, { seed: 7, camp: 'foe', s: 1.1 }); add('rack', 204.6); add('drum', 207.4, { camp: 'foe' }); add('tent', 209.4, { seed: 8, camp: 'foe' });
  add('flag', 215, { camp: 'foe', y: F - 1, s: 1.3 }); add('tent', 223, { seed: 9, camp: 'foe', s: 1.2, burning: true }); add('cart', 228, { seed: 10 });
  add('tent', 241, { seed: 12, camp: 'foe', s: 0.95, y: F - 1 }); add('flag', 245.4, { camp: 'foe', y: F - 1, s: 1.4 }); add('pavilion', 250, { seed: 13, camp: 'foe', y: F - 1 }); add('flag', 254.6, { camp: 'foe', y: F - 1, s: 1.4 }); add('brazier', 246.8, { y: F - 1 }); add('brazier', 253.2, { y: F - 1 });
  add('tent', 264.4, { seed: 14, camp: 'foe', s: 0.9, y: F - 1 });

  return {
    id: 'field', theme: 'field', props,
    map: TileMap.fromRows(g.map((r) => r.join(''))),
    hide: (x, y) => x < EDGE_L || x > EDGE_R ? y < F : x >= WALL.from && x <= WALL.x1 ? y < F : y >= F - 4 && y < F && roofs.some(([a, b]) => b === y && x >= a && x <= a + 3),
    spawn: { x: tx(7), y: ty(F) },
    shrines: [{ x: tx(11.6), y: ty(F) }, { x: tx(62), y: ty(F) }, { x: tx(131), y: ty(F) }, { x: tx(161), y: ty(F) }, { x: tx(231), y: ty(F) }],
    anchors: [], entities: [],
    signs: [
      { x: tx(16), y: ty(F - 3.4), text: 'They will follow you' },
      { x: tx(94.4), y: ty(F - 3.2), text: 'Arrows: get under a roof, run clear, or raise your guard' },
      { x: tx(166.4), y: ty(F - 3.2), text: 'The ram goes forward while no enemy is near it' },
    ],
    loot: [
      { kind: 'pot', x: tx(3.4), y: ty(F) }, { kind: 'pot', x: tx(22.6), y: ty(F) }, { kind: 'pot', x: tx(91.6), y: ty(F) }, { kind: 'pot', x: tx(202.6), y: ty(F) }, { kind: 'pot', x: tx(203.3), y: ty(F) }, { kind: 'pot', x: tx(226), y: ty(F) },
      { kind: 'chest', x: tx(262), y: ty(F - 1), id: 'war-chest' },
    ],
    rooms: [R(EDGE_L, 0, EDGE_R - EDGE_L + 1, H)],
    areas: [
      { rect: R(0, 0, 36, H), title: 'The Camp', sub: 'The Battlefield', tint: 0 },
      { rect: R(36, 0, 56, H), title: 'The Open Field', sub: '', tint: 0 },
      { rect: R(92, 0, 67, H), title: 'The Arrow Ground', sub: '', tint: 0 },
      { rect: R(159, 0, 30, H), title: 'The Palisade', sub: '', tint: 0 },
      { rect: R(189, 0, W - 189, H), title: 'The Enemy Camp', sub: '', tint: 0 },
    ],
    arena: { x: -9999, y: -9999, w: 1, h: 1 },
    battle: {
      muster: [18.4, 21.8, 15.6], men: 2,
      // never more than four of them on their feet, and gaps between: the crowd is behind him, in the picture
      beats: [
        { name: 'Break their line', go: 34, fire: 1, low: 1, waves: [
          [{ type: 'padati', x: 47 }, { type: 'dhalait', x: 50.4 }, { type: 'padati', x: 53.4 }],
          [{ type: 'padati' }, { type: 'padati' }],
          [{ type: 'dhalait' }, { type: 'padati' }],
        ] },
        { name: '', go: 71, waves: [], boss: { who: 'mahagada', title: 'Maha Gadadhar', sub: 'The champion with the mace', x0: 66, x1: 90, post: 82, van: [79.2, 77.8, 75.8] } },
        { name: 'Cross under the arrows', go: 96, fire: 2, low: 1, arrows: true, waves: [
          [{ type: 'padati', x: 106 }, { type: 'dhalait', x: 116 }],
          [{ type: 'padati' }, { type: 'padati' }],
        ] },
        { name: '', go: 139, waves: [], boss: { who: 'pattadhar', title: 'Pattadhar', sub: 'The man with two swords', x0: 134, x1: 158, post: 149, van: [148, 146.2, 144.8] } },
        { name: 'The gate', go: 167, fire: 3, ram: true, low: 1, waves: [
          [{ type: 'golandaz', x: 186, chief: true }, { type: 'padati', x: 178 }],
          [{ type: 'padati', wall: true }, { type: 'padati', wall: true }],
          [{ type: 'dhalait', wall: true }, { type: 'padati', wall: true }],
        ] },
        { name: '', go: 0, waves: [], boss: { who: 'gajraj', title: 'Gajraj', sub: 'The war elephant', x0: 164, x1: 188, post: 180, van: [184.6, 182.6, 177.4] } },
        { name: 'Clear the camp', go: 204, fire: 4, low: 1, waves: [
          [{ type: 'padati', x: 216 }, { type: 'golandaz', x: 226 }, { type: 'dhalait', x: 221 }],
          [{ type: 'padati' }, { type: 'dhalait' }],
        ] },
        { name: '', go: 241, waves: [], boss: { who: 'senapati', title: 'Senapati', sub: 'The commander', x0: 236, x1: 260, post: 250, van: [247.6, 246, 244.6] } },
      ],
      volleys: [95, 128],
      gate: { x0: WALL.x0, x1: WALL.x1, y0: WALL.deck + 1, y1: F - 1 },
      ram: 168, wall: [184, 185, 186],
    },
  };
}
