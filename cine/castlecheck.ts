/**
 * The castle: `node out/castlecheck.mjs route` jumps every step of the way up and to every relic with the real hero;
 * `foes` watches that everyone stands on his own floor and that nothing breaks; `map` / `views` draw it.
 */
import { createCanvas, pictures, seed } from './env';
import * as fs from 'node:fs';
import { World } from '../src/world';
import { input } from '../src/core/input';
import { buildCastle } from '../src/level/castle';
import { buildCanopy } from '../src/level/canopy';
import { outfit } from '../src/character/warrior';
import { TILE } from '../src/physics/tilemap';

const what = process.argv[2] ?? 'route';
await pictures(); outfit.head = 'wanderer'; seed(5);
let w = new World(buildCastle()), p = w.player;
const step = () => { input.poll(); if (w.step()) input.tick(); };
let bad = 0;

if (what === 'route') {
  w.clearFoes();
  // [from column, feet row] to [any column from..to, feet row]
  const HOPS: [string, number, number, number, number, number][] = [
    ['block', 16, 76, 18, 21, 74], ['over the pit', 28, 76, 35, 60, 76], ['stair', 58, 76, 60, 64, 74], ['stair 2', 64, 74, 67, 71, 72], ['stair 3', 71, 72, 73, 77, 69], ['stair 4', 73, 69, 66, 70, 66], ['into the armoury', 67, 66, 55, 65, 63],
    ['rafters', 36, 76, 38, 44, 73], ['rafters 2', 44, 73, 47, 52, 70], ['rafters 3', 47, 70, 38, 44, 67], ['relic: rafters', 38, 67, 24, 34, 67],
    ['armoury block', 43, 63, 38, 41, 61], ['past it', 38, 61, 30, 37, 63], ['stair', 17, 63, 12, 15, 61], ['stair 2', 12, 61, 6, 10, 58], ['stair 3', 6, 58, 2, 5, 55], ['stair 4', 5, 55, 7, 9, 53], ['into the lamps', 8, 53, 10, 16, 50],
    ['lamp 1', 25, 50, 28, 31, 48], ['lamp 2', 31, 48, 34, 37, 46], ['lamp 3', 37, 46, 40, 43, 44], ['lamp 4', 43, 44, 46, 49, 47], ['off the lamps', 49, 47, 53, 60, 50], ['relic: lamps', 40, 44, 34, 36, 40],
    ['stair', 68, 50, 70, 74, 47], ['stair 2', 70, 47, 64, 68, 44], ['stair 3', 68, 44, 71, 75, 41], ['stair 4', 71, 41, 66, 69, 38], ['into the gallery', 67, 38, 58, 65, 35],
    ['stair', 19, 35, 14, 17, 33], ['stair 2', 14, 33, 8, 12, 30], ['stair 3', 8, 30, 3, 6, 27], ['stair 4', 6, 27, 8, 11, 25], ['into the throne room', 10, 25, 12, 18, 22],
    ['dais', 58, 22, 60, 63, 20], ['dais 2', 62, 20, 64, 70, 18], ['roof', 62, 20, 55, 58, 16], ['relic: roof', 55, 16, 48, 52, 13],
  ];
  /** run-up, frames held before the first jump, when the second comes: tried until one lands */
  const hop = (fx: number, fy: number, x0: number, x1: number, ty: number) => {
    const from = (fx + 0.5) * TILE, dir = (x0 + x1 + 1) / 2 * TILE > from ? 'right' : 'left';
    for (const second of [0, 14, 20, 26, 32]) for (const lead of [0, 4, 8, 22, 26]) for (const hold of [60, 14, 26, 38, 8, 100]) for (const wait of [0, 8, 16]) {
      input.releaseAllTouch(); if (p.hp < 100 || p.state !== 'normal') { w = new World(buildCastle()); p = w.player; } // (he fell on the spears)
      w.clearFoes(); if (p.state !== 'normal') p.setState('normal'); p.vx = p.vy = 0; p.place(from, fy * TILE); w.time.update(1);
      for (let i = 0; i < 6; i++) step();
      if (!p.onGround) return 'cannot stand at its start';
      let ok = false;
      for (let f = 0; f < 110 && !ok; f++) {
        if (f === (lead ? 0 : wait)) input.setTouch(dir, true);
        if (f === lead) input.setTouch('jump', true);
        if (second && f === lead + second - 2) input.setTouch('jump', false);
        if (second && f === lead + second) input.setTouch('jump', true);
        if (f === (lead ? 0 : wait) + hold) input.setTouch(dir, false);
        step();
        const col = p.cx / TILE;
        if (f > lead + 4 && p.onGround && Math.abs(p.y + p.h - ty * TILE) < 3 && col >= x0 - 0.4 && col <= x1 + 1.4) ok = true;
        if (f > lead + 40 && p.onGround) break;
      }
      input.releaseAllTouch();
      if (ok) return second ? 'second jump' : 'one jump';
    }
    return null;
  };
  for (const [name, fx, fy, x0, x1, ty] of HOPS) { const r = hop(fx, fy, x0, x1, ty); if (!r || r.startsWith('cannot')) { bad++; console.log('NO WAY', name, fx, fy, '→', x0, x1, ty, r ?? ''); } else console.log(name.padEnd(22), r); }
  // the shaft: in under the wall, then kick from side to side
  input.releaseAllTouch(); p.place(46.5 * TILE, 35 * TILE); for (let i = 0; i < 6; i++) step();
  let side: 'left' | 'right' = 'left', top = 99;
  input.setTouch('jump', true); input.setTouch(side, true);
  for (let f = 1; f < 500 && top > 25; f++) {
    if (p.clinging) { input.setTouch(side, false); side = side === 'left' ? 'right' : 'left'; input.setTouch('jump', false); step(); input.setTouch(side, true); input.setTouch('jump', true); step(); }
    step(); if (p.onGround) top = Math.min(top, Math.round((p.y + p.h) / TILE));
  }
  if (top > 25) { bad++; console.log('NO WAY up the shaft', top); } else console.log('relic: shaft'.padEnd(22), 'wall kicks');
  // the hook ring
  input.releaseAllTouch(); p.place(52 * TILE, 63 * TILE); p.facing = -1; for (let i = 0; i < 20; i++) step();
  const ring = !!p.hookTarget; let caught = false;
  input.setTouch('hook', true); for (let f = 0; f < 150; f++) { if (f === 4) input.setTouch('hook', false); step(); if (p.onGround && Math.abs(p.y + p.h - 56 * TILE) < 3) caught = true; if (f > 30 && !p.onGround) { const d = 51 * TILE + 16 - p.cx; input.setTouch('left', d < -6); input.setTouch('right', d > 6); } }
  if (!ring) { bad++; console.log('NO RING in reach'); } console.log('relic: hook beam'.padEnd(22), ring ? 'ring in reach' : '', caught ? 'lands on it' : 'did not land (steering by hand)');
} else if (what === 'cost') { // against the canopy, on the same machine: only the comparison means anything
  for (const [name, L, at] of [['canopy', buildCanopy(), [[12, 55], [50, 26]]], ['castle', w.level, [[10, 72], [38, 45], [50, 18]]]] as const) {
    w.load(L); w.camera.viewW = 640; w.camera.viewH = 360;
    for (const [x, y] of at) {
      w.camera.snap(x * TILE, y * TILE); const cv = createCanvas(1280, 720), c = cv.getContext('2d') as any; c.setTransform(2, 0, 0, 2, 0, 0);
      const go = () => { w.back!.drawBack(c, w.camera, 640, 360, 1 / 60); w.draw(c, 1); cv.data(); };
      go(); go(); const t0 = performance.now(); for (let i = 0; i < 12; i++) go();
      console.log(name, x, y, ((performance.now() - t0) / 12).toFixed(1), 'ms a frame');
    }
  }
} else if (what === 'foes') {
  const start = w.enemies.map((e) => ({ e, y: e.y + e.h, x: e.cx }));
  for (let i = 0; i < 60 * 12; i++) step();
  for (const s of start) { const d = Math.abs(s.e.y + s.e.h - s.y); if (d > 6) { bad++; console.log('MOVED OFF HIS FLOOR', s.e.constructor.name, s.x / TILE | 0, d); } }
  console.log(start.length, 'foes,', w.loot ? 'loot ok' : '');
  for (const s of w.level.shrines) if (!w.map.standableAt(s.x, s.y + 2)) { bad++; console.log('fire in the air', s); }
  for (const l of w.level.loot!) if (!w.map.standableAt(l.x, l.y + 2) || w.map.solidAt(l.x, l.y - 4)) { bad++; console.log('loot badly placed', l.id ?? l.kind, l.x / TILE | 0, l.y / TILE); }
} else {
  const Z = Number(process.env.Z ?? 1.5), vw = 640, vh = 360;
  const VIEWS: [number, number][] = what === 'map' ? [] : (process.argv[3] ?? '10,72;30,72;58,72;70,69;50,59;24,59;14,46;38,45;66,46;54,31;30,31;8,30;20,18;50,18;68,16').split(';').map((s) => s.split(',').map(Number) as [number, number]);
  for (let i = 0; i < 30; i++) step();
  if (what === 'map') {
    const k = 0.5, cv = createCanvas(w.map.pxW * k, w.map.pxH * k), c = cv.getContext('2d') as any;
    c.setTransform(k, 0, 0, k, 0, 0); c.fillStyle = '#33507f'; c.fillRect(0, 0, 9999, 9999);
    const v = { x: 0, y: 0, w: w.map.pxW, h: w.map.pxH };
    w.back!.drawWall!(c, v, 1); w.levelR.draw(c, 0, 0, v.w, v.h, 1 / 60); for (const s of w.shrines) s.draw(c, w); w.loot.drawBack(c, w); for (const e of w.enemies) e.draw(c, 1, w); w.loot.drawFront(c, w); p.draw(c, 1);
    fs.writeFileSync('out/castle-map.png', cv.toBuffer('image/png'));
  } else {
    const COLS = 3, sheet = createCanvas(vw * COLS * (Z / 1.5), vh * Math.ceil(VIEWS.length / COLS) * (Z / 1.5)), g = sheet.getContext('2d');
    VIEWS.forEach(([x, y], i) => {
      p.place(x * TILE, (y + 0) * TILE); w.camera.viewW = vw; w.camera.viewH = vh; w.camera.snap(x * TILE, y * TILE);
      const cv = createCanvas(vw * Z, vh * Z), c = cv.getContext('2d') as any; c.setTransform(Z, 0, 0, Z, 0, 0);
      const t0 = performance.now(); w.back!.drawBack(c, w.camera, vw, vh, 1 / 60); w.draw(c, 1); const t1 = performance.now(); w.back!.drawBack(c, w.camera, vw, vh, 1 / 60); w.draw(c, 1);
      console.log(x, y, 'first', (t1 - t0).toFixed(0), 'ms, then', (performance.now() - t1).toFixed(1));
      g.drawImage(cv, (i % COLS) * vw * (Z / 1.5), Math.floor(i / COLS) * vh * (Z / 1.5), vw * (Z / 1.5), vh * (Z / 1.5));
    });
    fs.writeFileSync('out/castle-views.png', sheet.toBuffer('image/png'));
  }
}
console.log(bad ? `${bad} BAD` : 'ALL OK'); process.exit(bad ? 1 : 0);
