import { Rect, Vec } from '../core/math';
import { TileMap, TILE } from '../physics/tilemap';
import type { StageDef } from '../render/stage';
import type { NpcSpawn } from '../npc/npc';
import type { BattleDef } from '../battle/battle';
import type { Prop } from '../render/fieldArt';
import type { Works } from './works';
import type { World } from '../world';

export type SpawnType = 'dakait' | 'boarder' | 'bandukchi' | 'bandar' | 'husk' | 'archer' | 'brute' | 'sentinel' | 'dummy' | 'lantern' | 'ronin' | 'spear' | 'shadow' | 'oni' | 'kagero' | 'dvarapala' | 'padati' | 'gada' | 'dhalait' | 'vrika' | 'meghanada' | 'bat' | 'matka' | 'bichhu' | 'kathputli' | 'golandaz' | 'mahagada' | 'pattadhar' | 'gajraj' | 'senapati' | 'khekda' | 'chhatri' | 'udan' | 'shekru' | 'khalashi' | 'chekavar' | 'karkata' | 'tandel' | 'kalinga' | 'rakhandar' | 'makara';
export interface EntitySpawn {
  type: SpawnType; x: number; y: number;
  /** starts facing this way (default: left, toward the way in) */
  facing?: 1 | -1;
  /** keeps its post: never strolls or turns round while unaware */
  posted?: boolean;
}
export interface SignDef { x: number; y: number; text: string }
export interface AreaDef { rect: Rect; title: string; sub: string; tint: number }
/** Something to break, open or pick up (see level/loot.ts). `id` names a relic; feet at y. */
export interface LootDef { kind: 'pot' | 'chest' | 'relic'; x: number; y: number; id?: string }

export interface Storey { top: number; floor: number; kind: 'gate' | 'armoury' | 'lamps' | 'gallery' | 'throne' }

export interface LevelDef {
  /** names the level (what has been taken in it is kept under this) */
  id?: string;
  /** how the tiles and the sky are painted: the old temple stone (default) or the jungle */
  theme?: 'temple' | 'jungle' | 'castle' | 'field' | 'coast';
  /** its moving parts: water, boats, gates (src/coast) */
  works?: (w: World) => Works;
  /** a battle: two armies, and the course of it (src/battle) */
  battle?: BattleDef;
  /** what stands about on a battlefield (render/fieldArt) */
  props?: Prop[];
  /** tiles that are there but not drawn as ground: something else is painted in their place */
  hide?: (tx: number, ty: number) => boolean;
  /** pots, chests and relics */
  loot?: LootDef[];
  map: TileMap;
  spawn: Vec;
  entities: EntitySpawn[];
  shrines: Vec[];
  /** people to talk to (see npc/people.ts) */
  npcs?: NpcSpawn[];
  /** grappling-hook rings */
  anchors: Vec[];
  signs: SignDef[];
  rooms: Rect[];
  areas: AreaDef[];
  arena: Rect;
  /** a fighting-game stage: one flat floor with its own painted backdrop, instead of drawn tiles */
  stage?: StageDef;
  /** the part of a stage that is for fighting: foes stay inside it, and go home when he leaves it */
  yard?: StageDef;
  /** things standing right behind the people on a stage */
  decor?: { draw(ctx: CanvasRenderingContext2D, v: Rect, t: number): void; /** and what is in front of them */ drawFront?(ctx: CanvasRenderingContext2D, v: Rect): void };
  /** a castle's storeys, from the ceiling to the floor of each, and what its wall is hung with (render/castleArt) */
  storeys?: Storey[];
  /** where the throne stands (its middle, and the floor under it) */
  throne?: Vec;
  /** an arena's fights, in turn: each starts once the one before is won, and after the last it begins again */
  waves?: EntitySpawn[][];
  /** frames after the last foe falls before everyone takes their places again */
  rematch?: number;
}

const W = 210, H = 36;
const tx = (t: number) => (t + 0.5) * TILE;      // tile centre x
const ty = (t: number) => t * TILE;              // tile top y (= feet y when standing on row t)
/** Lanterns hang just above head height over the row-10 floor: jump, then strike down. */
const LANTERN_Y = ty(10) - 44;
const R = (x: number, y: number, w: number, h: number): Rect => ({ x: x * TILE, y: y * TILE, w: w * TILE, h: h * TILE });

/**
 * "Mist Temple Ascent" — one connected area, built with fills rather than a hand-typed ASCII grid.
 *
 *  Shrine Steps (low corridor) → Hollow Chimney (wall-climb shaft) → Husk Barracks →
 *  (or, from the stairs: Crow's Roost, a grappling-hook shaft up to the Barracks) →
 *  Lantern Gallery → Bronze Thorns (pogo gap) → Shield Gate → drop → Mist Gate Arena (boss)
 */
export function buildLevel01(): LevelDef {
  const g: string[][] = Array.from({ length: H }, () => Array(W).fill('.'));
  const fill = (x0: number, y0: number, x1: number, y1: number, c = '#') => {
    for (let y = Math.max(0, y0); y <= Math.min(H - 1, y1); y++)
      for (let x = Math.max(0, x0); x <= Math.min(W - 1, x1); x++) g[y][x] = c;
  };

  // ── Shrine Steps: low corridor (rows 19-29, floor at row 30)
  fill(0, 0, 1, 35);
  fill(0, 0, 55, 18);
  fill(0, 30, 62, 35);
  fill(20, 28, 23, 29);                 // first step
  fill(30, 30, 33, 31, '.');            // spike pit
  fill(30, 31, 33, 31, '^');
  fill(38, 28, 44, 29);                 // stairs
  fill(41, 26, 44, 27);

  // ── Crow's Roost: a tall shaft above the corridor's end, climbed with the hook.
  // Rings zig-zag up it; each is in reach from the top of the previous ring's fling.
  // At the top a ledge leads through a gap in the rock to the chimney lid and the Barracks.
  fill(45, 3, 54, 18, '.');
  fill(50, 8, 54, 8);                   // the top ledge
  fill(55, 5, 55, 7, '.');              // the gap out to the chimney lid

  // ── Upper mass + ceiling
  fill(61, 10, W - 1, 35);
  fill(56, 0, W - 1, 0);

  // ── Hollow Chimney (interior x56-60) — ledges to rest on, a lid to stand on at the top
  // A 3-tile shaft (x57-59): narrow enough that every wall-kick lands on the opposite wall
  // near the top of its arc, so the climb is one rhythm of kick → cling → kick.
  fill(56, 11, 56, 26);                 // left wall; the gap below it (rows 27-29) is the way in
  fill(60, 11, 60, 29);                 // right wall
  fill(57, 19, 58, 19, '=');            // one rest ledge halfway up (one-way: kicks pass through it)
  fill(56, 10, 60, 10, '=');            // lid: hop up through it into the Barracks

  // ── Husk Barracks
  fill(74, 6, 78, 6, '=');
  fill(87, 6, 91, 6, '=');

  // ── Sunken Dojo: Kagerō's duelling floor, carved under the Barracks (floor row 20).
  // The way in and out is one 3-wide wall-kick shaft at x101-103: drop in, win, kick back up.
  fill(78, 12, 99, 19, '.');            // the duelling floor
  fill(101, 10, 103, 19, '.');          // the shaft (x100 stays as its left wall down to row 16)
  fill(100, 17, 100, 19, '.');          // the low doorway from the shaft into the dojo

  // ── Lantern Gallery
  fill(106, 8, 109, 9);
  fill(116, 6, 119, 6, '=');

  // ── Bronze Thorns: spike gap crossed by pogo-ing hanging lanterns
  fill(130, 10, 144, 11, '.');
  fill(130, 11, 144, 11, '^');

  // ── Shield Gate → drop shaft → arena
  fill(176, 1, W - 1, 9);
  fill(172, 10, 175, 17, '.');
  fill(168, 18, 204, 29, '.');
  fill(172, 16, 175, 16, 'G');
  fill(177, 25, 180, 25, '=');
  fill(193, 25, 196, 25, '=');

  const map = TileMap.fromRows(g.map((r) => r.join('')));

  return {
    map,
    spawn: { x: tx(4), y: ty(30) },
    shrines: [{ x: tx(7), y: ty(30) }, { x: tx(66), y: ty(10) }, { x: tx(168), y: ty(10) }],
    anchors: [
      // Crow's Roost: first ring hangs from the corridor ceiling over the top of the stairs
      { x: tx(43), y: ty(21) },
      { x: tx(49), y: ty(16) },
      { x: tx(46), y: ty(10.5) },
      { x: tx(48.8), y: ty(4.5) },          // left of the top ledge, so the reel-in clears it
      // Mist Gate arena: rings over the two platforms, to get above the Warden's shockwaves
      { x: tx(178.5), y: ty(20) },
      { x: tx(194.5), y: ty(20) },
    ],
    entities: [
      { type: 'dummy', x: tx(15), y: ty(30) },
      // the first soldier stands with his back to the way in: a silent kill for the taking
      { type: 'husk', x: tx(50), y: ty(30), facing: 1, posted: true },
      { type: 'husk', x: tx(75), y: ty(10) },
      { type: 'spear', x: tx(85), y: ty(10), facing: 1 },
      { type: 'ronin', x: tx(94), y: ty(10) },
      { type: 'kagero', x: tx(84), y: ty(20) },
      { type: 'archer', x: tx(113), y: 150 },
      { type: 'shadow', x: tx(114), y: ty(10) },
      { type: 'archer', x: tx(121), y: 128 },
      // lantern y = its bottom edge. All hang at one height, spaced along the natural bounce arc.
      // The first one hangs over solid floor so the bounce can be learned without risk.
      // spacing = one bounce arc at run speed (3.75 tiles with T.lanternApex 120)
      { type: 'lantern', x: tx(125.75), y: LANTERN_Y },
      { type: 'lantern', x: tx(129.5), y: LANTERN_Y },
      { type: 'lantern', x: tx(133.25), y: LANTERN_Y },
      { type: 'lantern', x: tx(137), y: LANTERN_Y },
      { type: 'lantern', x: tx(140.75), y: LANTERN_Y },
      { type: 'oni', x: tx(154), y: ty(10) },
      { type: 'brute', x: tx(164), y: ty(10) },
      { type: 'sentinel', x: tx(196), y: ty(30) },
    ],
    signs: [
      { x: tx(8), y: ty(27), text: '{left}{right} move  ·  {jump} jump (hold = higher)' },
      { x: tx(17), y: ty(25.6), text: '{parry} as the blade lands = Deflect  ·  hold {parry} = Guard (costs posture)' },
      { x: tx(36), y: ty(24.8), text: 'Spamming {attack} into a guard gets deflected. Fill the posture bar, then {attack} = Deathblow' },
      { x: tx(27), y: ty(27), text: '{dash} dash: passes through attacks' },
      { x: tx(46), y: ty(25.4), text: 'His back is turned. {down} = stealth, then creep up  ·  {attack} = Silent Kill' },
      { x: tx(83), y: ty(4.2), text: 'Red point = {dash} INTO it (Mikiri)  ·  Amber arc = {jump} over it and land ON him = Jump Counter' },
      { x: tx(51.5), y: ty(27.2), text: 'Cling to a wall, {jump} to kick to the other  ·  zig-zag up' },
      { x: tx(38.5), y: ty(20.9), text: 'Gold ring in reach: {hook} = grappling hook  ·  {jump} lets go' },
      { x: tx(70), y: ty(7), text: '{s1} {s2} spells  ·  {book} spell book  ·  {ripple} Ripple  ·  {fang} Fang  ·  {heal} drink' },
      { x: tx(70), y: ty(4.2), text: 'Hold {attack} = thrust: runs through a raised guard or shield  ·  slow, and a duelist reads it twice' },
      { x: tx(97), y: ty(7.6), text: 'Below: a masterless blade waits. Learn his rhythm' },
      { x: tx(107.5), y: ty(5.6), text: 'Perfect-parry lantern fire to send it back' },
      { x: tx(102), y: ty(16.6), text: 'To leave: kick up the shaft' },
      { x: tx(124), y: ty(6.4), text: 'Jump above a lantern, then {attack} to bounce off it' },
      { x: tx(149), y: ty(6.6), text: 'Hitting the Oni does not make it flinch. Deflect its club; jump its stomp; never let it grab you' },
      { x: tx(165), y: ty(7), text: 'Below: the Mist Gate and its Warden' },
    ],
    rooms: [
      R(55, 0, 7, 31),       // chimney (checked first)
      R(44, 0, 11, 18.6),    // crow's roost (the shaft above the corridor)
      R(77, 10, 28, 11),     // sunken dojo (below the barracks floor)
      R(0, 18, 63, 14),      // shrine steps
      R(166, 15, 40, 17),    // arena
      R(55, 0, 122, 14),     // upper halls
    ],
    areas: [
      { rect: R(0, 18, 55, 14), title: 'Shrine Steps', sub: 'Mist Temple Ascent', tint: -0.4 },
      { rect: R(55, 0, 7, 31), title: 'Hollow Chimney', sub: 'climb, shinobi', tint: -0.5 },
      { rect: R(44, 0, 11, 17), title: 'Crow’s Roost', sub: 'the hooked rope’s road', tint: -0.3 },
      { rect: R(77, 11, 28, 10), title: 'Sunken Dojo', sub: 'where a masterless blade waits', tint: 0.25 },
      { rect: R(62, 0, 38, 12), title: 'Husk Barracks', sub: '', tint: -0.1 },
      { rect: R(100, 0, 28, 12), title: 'Lantern Gallery', sub: '', tint: 0.05 },
      { rect: R(128, 0, 20, 12), title: 'Bronze Thorns', sub: '', tint: 0 },
      { rect: R(148, 0, 28, 12), title: 'Shield Gate', sub: '', tint: 0.1 },
      { rect: R(166, 13, 40, 19), title: 'Mist Gate', sub: '', tint: 0.55 },
    ],
    arena: R(168, 19, 37, 11),
  };
}
