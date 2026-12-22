import { TileMap, TILE } from '../physics/tilemap';
import { Grove } from '../render/grove';
import type { LevelDef } from './level01';

/**
 * The testing ground. On the left a hermitage, where every new person to talk to is put first; on the right, past a
 * gate, a wrestlers' yard of red earth, where every new foe is fought first: beat the drum and choose. No foe goes
 * through the gate, and when the hero does, they go home (World.truce). At the far end is a pit of thorns: no foe
 * walks into it, and any but a boss dies in it.
 */
export function buildJungle(): LevelDef {
  const W = 78, H = 19, FLOOR = 16, WALL = 2, PIT = [70, 74]; // (the pit's first column, and the first past it)
  const at = (x: number, y: number) => (x < WALL || x >= W - WALL || y > FLOOR + 1 ? '#' : y < FLOOR ? '.' : x < PIT[0] || x >= PIT[1] ? '#' : y > FLOOR ? '^' : '.');
  const rows = Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => at(x, y)).join(''));
  const floorY = FLOOR * TILE, left = WALL * TILE, right = (W - WALL) * TILE, cx = (left + right) / 2, gate = 1130;
  const wave = (...types: ('padati' | 'dhalait' | 'gada' | 'dvarapala')[]) => types.map((type, i) => ({ type, x: gate + 700 + i * 60, y: floorY, facing: -1 as const, posted: i > 0 }));
  return {
    id: 'jungle',
    map: TileMap.fromRows(rows),
    spawn: { x: 760, y: floorY },
    entities: [],
    waves: [wave('padati'), wave('padati', 'padati'), wave('dhalait'), wave('gada'), wave('dvarapala')],
    rematch: 200,
    shrines: [{ x: 1034, y: floorY }], anchors: [], signs: [],
    npcs: [{ id: 'guru', x: 200, y: floorY, facing: 1 }, { id: 'ashtavakra', x: 890, y: floorY, facing: -1 }, { id: 'drum', x: gate + 104, y: floorY, facing: 1 }],
    rooms: [{ x: left - 40, y: floorY + 72 - 560, w: right - left + 80, h: 560 }],
    areas: [
      { rect: { x: 0, y: 0, w: gate, h: H * TILE }, title: 'The Hermitage', sub: 'Those who have something to say', tint: 0 },
      { rect: { x: gate, y: 0, w: W * TILE - gate, h: H * TILE }, title: 'The Training Ground', sub: 'Beat the drum, and choose who comes', tint: 0 },
    ],
    arena: { x: -9999, y: -9999, w: 1, h: 1 },
    stage: { floorY, cx, left, right, yard: gate },
    yard: { floorY, cx: (gate + PIT[0] * TILE) / 2, left: gate, right: PIT[0] * TILE - 8 },
    decor: new Grove(floorY, gate, right, [PIT[0] * TILE, PIT[1] * TILE]),
  };
}
