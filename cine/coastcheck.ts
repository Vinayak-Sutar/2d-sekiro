/**
 * The coast: `node out/coastcheck.mjs map` / `views "col,row;…" [name]` draw it; `foes` watches that everyone stands where he
 * should; `route` goes every step of it with the real hero (palms, spouts, bells, the ferry, the mist).
 */
import { createCanvas, pictures, seed } from './env';
import * as fs from 'node:fs';
import { World } from '../src/world';
import { input } from '../src/core/input';
import { buildCoast } from '../src/level/coast';
import { outfit } from '../src/character/warrior';
import { TILE } from '../src/physics/tilemap';

const what = process.argv[2] ?? 'route';
await pictures(); outfit.head = 'wanderer'; seed(5);
let w: any = new World(buildCoast()), p: any = w.player, co: any = w.works;
const step = (n = 1) => { for (let i = 0; i < n; i++) { input.poll(); if (w.step()) input.tick(); w.time.update(1 / 60); } };
const set = (a: string, on: boolean) => input.setTouch(a as never, on), off = () => input.releaseAllTouch();
let bad = 0; const ok = (v: unknown, s: string, more: unknown = '') => { console.log(v ? '  ok     ' : '  FAILED ', s, v ? '' : more); if (!v) bad++; };
const put = (col: number, row: number) => { off(); if (p.state !== 'normal') p.setState('normal'); p.hp = 100; p.vx = p.vy = 0; p.hazardT = 0; p.place((col + 0.5) * TILE, row * TILE); w.time.update(1); };
const until = (f: () => unknown, max = 600) => { let k = 0; while (!f() && k++ < max) step(); return !!f(); };
const row = () => (p.y + p.h) / TILE, col = () => p.cx / TILE;

if (what === 'foes') {
  const start = w.enemies.map((e: any) => ({ e, y: e.y + e.h, x: e.cx }));
  ok(start.length > 30, `${start.length} foes`); step(60 * 10);
  for (const s of start) { if (s.e.name === 'Udan') continue; const d = Math.abs(s.e.y + s.e.h - s.y); if (d > 16) ok(false, 'moved off his floor', [s.e.name, s.x / TILE | 0, d | 0]); if (![s.e.x, s.e.y].every(Number.isFinite)) ok(false, 'a number went wrong', s.e.name); }
  for (const q of co.trials) ok(q.boss?.invuln, `${q.def.who} waits in his ring`, q.boss);
  for (const s of w.level.shrines) if (!w.map.standableAt(s.x, s.y + 2)) ok(false, 'fire in the air', [s.x / TILE, s.y / TILE]);
  for (const l of w.level.loot) if (!w.map.standableAt(l.x, l.y + 2) || w.map.solidAt(l.x, l.y - 4)) ok(false, 'loot badly placed', [l.id ?? l.kind, l.x / TILE | 0, l.y / TILE]);
} else if (what === 'route') {
  w.clearFoes(); if (process.argv[3] !== 'rings') for (const q of co.trials) q.state = 'won'; const only = process.argv[3];
  /** run-up, frames held, when the second jump comes: tried until one lands (as the castle's check does) */
  const hop = (fx: number, fy: number, x0: number, x1: number, ty: number) => {
    const from = (fx + 0.5) * TILE, dir = (x0 + x1 + 1) / 2 * TILE > from ? 'right' : 'left';
    for (const second of [0, 14, 20, 26, 32]) for (const lead of [0, 8, 22]) for (const hold of [60, 14, 26, 38, 8, 100]) for (const wait of [0, 12]) {
      put(fx, fy); w.clearFoes(); step(6); if (!p.onGround) return null; let good = false;
      for (let f = 0; f < 110 && !good; f++) { if (f === (lead ? 0 : wait)) set(dir, true); if (f === lead) set('jump', true); if (second && f === lead + second - 2) set('jump', false); if (second && f === lead + second) set('jump', true); if (f === (lead ? 0 : wait) + hold) set(dir, false); step(); if (f > lead + 4 && p.onGround && Math.abs(p.y + p.h - ty * TILE) < 3 && col() >= x0 - 0.4 && col() <= x1 + 1.4) good = true; if (f > lead + 40 && p.onGround) break; }
      off(); if (good) return second ? 'second jump' : 'one jump';
    }
    return null;
  };
  const HOPS: [string, number, number, number, number, number][] = [
    ['pool, dry', 141, 36, 142, 148, 34], ['out of the pools', 132, 36, 128, 130, 34], ['rope 1', 127, 34, 121, 126, 31], ['rope 1 to 2', 121, 29, 114, 119, 26], ['rope 2 to 3', 114, 26, 106, 112, 29], ['off the head', 54, 28, 48, 53, 36], ['throat 1', 14, 25, 4, 7, 30], ['throat 2', 7, 30, 10, 13, 34], ['throat 3', 10, 34, 4, 7, 38], ['throat 4', 7, 38, 10, 13, 42], ['throat 5', 10, 42, 4, 7, 46], ['throat 6', 7, 46, 9, 14, 52],
    ['crabs’ pool, dry', 23, 54, 24, 27, 52], ['over the urchins', 85, 45, 91, 92, 50], ['urchins 2', 92, 50, 98, 100, 45], ['cistern 0', 165, 40, 162, 163, 38], ['cistern 1', 163, 38, 164, 165, 36], ['cistern 2', 164, 36, 162, 165, 34],
     ['reef 1', 240, 32, 244, 245, 34], ['reef 2', 245, 34, 249, 250, 34], ['reef 3', 250, 34, 254, 255, 34], ['reef 4', 255, 34, 259, 260, 34], ['ashore', 260, 34, 264, 267, 34],
    ['fort plank', 280, 34, 281, 286, 31], ['fort plank 2', 286, 31, 289, 295, 28], ['down 1', 357, 22, 360, 363, 26], ['down 2', 363, 26, 364, 367, 30], ['down 3', 367, 30, 368, 371, 34],
  ];
  if (only === 'hops') for (const q of co.spouts) q.step = () => 0; // (they carry him about)
  if (!only || only === 'hops') for (const [n, fx, fy, x0, x1, ty] of HOPS) { const r = hop(fx, fy, x0, x1, ty); ok(r, `${n}: ${r ?? 'no way'}`, [fx, fy, '→', x0, x1, ty]); }
  if (!only || only === 'toys') {
    // the tide: floating in the full pool he can walk out over either edge
    for (const d of ['left', 'right'] as const) { put(136, 38); until(() => co.waters[0].k < 0.05, 1200); put(136, 38); ok(until(() => co.waters[0].k >= 1, 1200), 'the tide comes in'); step(40); ok(co.afloat, 'he floats', row()); set(d, true); ok(until(() => p.onGround && !co.afloat && Math.abs(row() - 34) < 0.2 && (d === 'left' ? col() < 131.4 : col() > 141.6), 240), `out over the ${d} edge`, [col(), row()]); off(); }
    // the palms
    for (const [i, q] of co.palms.entries()) { const c = q.crown; put(c.x / TILE - 0.5, c.y / TILE - 2.4); until(() => co.deck === q, 90); ok(co.deck === q, `palm ${i}: he stands on its crown`, [col(), row(), c.x / TILE, c.y / TILE]); step(30); const y0 = row(); set('jump', true); let top = 99, x1 = col(); for (let f = 0; f < 90; f++) { step(); if (row() < top) { top = row(); x1 = col(); } } off(); console.log('         from row', y0.toFixed(1), 'up to', top.toFixed(1), 'col', x1.toFixed(1)); ok(top < y0 - 3.6, 'and it throws him', y0 - top); }
    { const q = co.palms[2], c = q.crown; put(c.x / TILE - 0.5, c.y / TILE - 2.4); until(() => co.deck === q, 90); step(26); set('jump', true); set('left', true); ok(until(() => p.onGround && !co.deck && Math.abs(row() - 28) < 0.1 && col() < 99, 120), 'off the last palm, onto the cliff', [col(), row()]); off(); }
    // the spouts
    for (const [i, s] of co.spouts.entries()) { put(s.x / TILE - 0.5, s.y / TILE - 0.1); let top = 99; until(() => { top = Math.min(top, row()); return false; }, 480); ok(top < s.top / TILE + 1.2, `spout ${i} carries him up to ${top.toFixed(1)}`, s.top / TILE); }
    // the bells
    const ring = (b: number) => { p.facing = 1; const q = co.bells[b]; put(q.x / TILE - 1.2, (b === 1 ? 45 : b === 3 ? 34 : 52)); step(10); for (let n = 0; n < 5 && !co.waters[co.plan.bells[b].water].moving; n++) { p.facing = 1; set('attack', true); step(4); set('attack', false); step(20); off(); step(20); } return co.waters[co.plan.bells[b].water]; };
    for (const [b, wi, out, r, d] of [[0, 3, 79, 45, 'right'], [2, 6, 0, 0, 'right'], [3, 8, 312, 22, 'right']] as const) { const v = ring(b); ok(v.moving || v.k > 0, `bell ${b} is struck, and the water comes`, v.k); ok(until(() => v.k >= 1, 400), 'it fills'); step(60); ok(co.afloat === v, 'and he is on it', [col(), row()]); if (out) { set(d, true); ok(until(() => p.onGround && !co.afloat && Math.abs(row() - r) < 0.2 && col() > out - 1.2, 700), 'and over the edge', [col(), row()]); off(); } void wi; }
    // up the cistern, from the water
    { const v = co.waters[6]; put(163, 41); until(() => co.afloat === v, 60); ok(co.afloat === v, 'he floats in the cistern’s shaft', [col(), row()]); let up = false; for (const ox of [0, 1, 0, 1]) { put(163 + ox, 41); step(30); set('jump', true); step(16); set('jump', false); step(3); set('jump', true); for (let f = 0; f < 60 && !up; f++) { step(); up = p.onGround && !co.afloat && row() < 39; } off(); if (up) break; } ok(up, 'and jumps from it to the ledge', [col(), row()]); }
    for (const [n, c, r, tx0, tr] of [['the cliff head', 22, 25, 18, 18], ['the crow’s nest', 219, 32, 227, 25], ['out of the urchins', 91, 50, 100, 45]] as const) { put(c, r); p.facing = tx0 > c ? 1 : -1; step(16); const h = p.hookTarget; ok(h, `ring in reach: ${n}`, [col(), row()]); let on = false; for (const w0 of [22, 30, 38, 46]) { put(c, r); p.facing = tx0 > c ? 1 : -1; step(16); set('hook', true); step(4); set('hook', false); const go = tx0 > c ? 'right' : 'left'; for (let f = 0; f < 130 && !on; f++) { set(go, Math.abs(col() - tx0) > 1 && (tx0 > c) === (col() < tx0)); if (f === w0) set('jump', true); step(); on = p.onGround && Math.abs(row() - tr) < 0.2; } off(); if (on) break; } ok(on, 'and it carries him there', [col(), row()]); }
    // the gate, the ferry
    put(167, 34); step(10); set('up', true); step(3); off(); ok(until(() => !w.map.solidAt(159.5 * TILE, 32 * TILE), 300), 'the water-gate opens from inside'); put(161, 34); step(5); set('left', true); ok(until(() => col() < 157, 120), 'and the way back to the beach is open', col()); off();
    { put(176, 34); step(8); const q = co.boat; ok(q, 'there is a boat', q); ok(until(() => Math.abs(q.x - q.x0) < 2, 1500), 'it comes back to the jetty for him', q.x / TILE); set('right', true); until(() => p.cx > q.x + 50, 160); off(); step(10); ok(co.deck === q, 'he is aboard', [col(), row(), q.x / TILE]); ok(until(() => Math.abs(q.x - q.x1) < 3, 3000), 'the ferry crosses', q.x / TILE); set('right', true); let j = 0; ok(until(() => { set('jump', (j++ % 40) < 14); return p.onGround && !co.deck && col() > 214 && Math.abs(row() - 32) < 0.3; }, 500), 'and he gets aboard the ship', [col(), row()]); off(); }
  }
  if (!only || only === 'rings') {
    for (const [i, q] of w.level.shrines.entries()) void [i, q];
    const all = () => { w = new World(buildCoast()); p = w.player; co = w.works; };
    all();
    for (const n of co.trials.map((q: any) => q.def.who)) { const T = co.trials.find((q: any) => q.def.who === n), D = T.def, L = D.from === 'left'; w.enemies = w.enemies.filter((e: any) => e.name === n || co.trials.some((q: any) => q.def.who === e.name));
      const go = L ? 'right' : 'left'; { const X = L ? D.x0 : D.x1, s = L ? -1 : 1, gap = [70, 40, -20].find((g) => w.map.standableAt(X + s * g, D.floor + 2)) ?? -20; put((X + s * gap) / TILE - 0.5, D.floor / TILE); } step(8);
      if (D.fog) { set(go, true); step(70); off(); const at = p.cx; ok(L ? at < D.x0 : at > D.x1, `${n}: the mist stops him`, at / TILE); step(10); set('up', true); step(3); off(); ok(until(() => T.on, 100), 'he goes in by it'); }
      else { set(go, true); ok(until(() => T.on, 200), `${n}: it begins once he is inside`, [col(), T.state]); off(); }
      const b = T.boss; ok(!b.invuln && b.engaged && co.room, 'the fight is on', [b.invuln, b.engaged]); p.iframes = 9e9; let lo = 1e9, hi = 0, off_ = 0; for (let f = 0; f < 60 * 16; f++) { p.hp = 100; p.iframes = 999; if (f % 90 === 0) { off(); set(f % 180 ? 'left' : 'right', true); } step(); lo = Math.min(lo, p.x); hi = Math.max(hi, p.x + p.w); if (b.x < D.x0 - 2 || b.x + b.w > D.x1 + 2) off_++; if (![b.x, b.y, p.x].every(Number.isFinite)) { ok(false, 'a number went wrong'); break; } } off(); p.iframes = 0;
      ok(lo > D.x0 && hi < D.x1, 'no one leaves', [lo / TILE, hi / TILE]); ok(!off_, 'nor does the boss', off_);
      // falls, and does it again
      p.hp = 1; p.iframes = 0; w.respawn(); step(20); ok(T.state === 'wait' && !!T.boss && T.boss.invuln, 'after a fall it is all to do again', T.state); w.enemies = w.enemies.filter((e: any) => co.trials.some((q: any) => q.def.who === e.name));
      put((D.x0 + (L ? 40 : D.x1 - D.x0 - 40)) / TILE - 0.5, D.floor / TILE); if (D.fog) { T.state = 'pass'; T.t = 50; T.x = p.x; } else { set(go, true); until(() => T.on, 200); off(); } step(20); const c = T.boss; ok(T.on, 'and again it begins', T.state);
      for (let k = c.marks; k > 0; k--) { until(() => c.grounded && c.state !== 'rise' && !(c.below > 0.1), 400); p.iframes = 999; if (k === 1 && D.wet !== undefined) ok(until(() => { p.hp = 100; p.iframes = 999; return co.waters[D.wet].k > 0.98; }, 900) && until(() => !(c.below > 0.1), 600), 'its water is up for the last blow', co.waters[D.wet].k); c.deathblow(w); step(200); p.hp = 100; } ok(until(() => T.state === 'won', 300), 'beaten', [T.state, c.state, c.dead, c.phase]); step(260); if (D.wet !== undefined) ok(co.waters[D.wet].k < 0.02, 'its water has gone down', co.waters[D.wet].k); const e2 = (D.x0 + (L ? D.x1 - D.x0 + 60 : -60)); put((L ? D.x1 - 60 : D.x0 + 60) / TILE - 0.5, D.floor / TILE); step(30); set(go, true); until(() => (L ? p.cx > e2 : p.cx < e2), 260); ok(L ? p.cx > D.x1 + 14 : p.cx < D.x0 - 14, 'and the way on is open', col()); off();
      w.respawn(); step(10); ok(!w.enemies.some((e: any) => e.name === n), 'and he stays beaten', n);
    }
  }
} else {
  const Z = Number(process.env.Z ?? 1.5), vw = 640, vh = 360, T = Number(process.env.T ?? 30); step(T);
  if (what === 'map') {
    const k = 0.25, cv = createCanvas(w.map.pxW * k, w.map.pxH * k), c = cv.getContext('2d') as any; c.setTransform(k, 0, 0, k, 0, 0); c.fillStyle = '#8fb8c8'; c.fillRect(0, 0, 99999, 9999); const v = { x: 0, y: 0, w: w.map.pxW, h: w.map.pxH };
    { const z = createCanvas(8, 8).getContext('2d') as any; w.back.drawBack(z, w.camera, 640, 360, 1 / 60); } w.back.drawWall(c, v, 1); co.drawBack(c, v); w.levelR.draw(c, 0, 0, v.w, v.h, 1 / 60); for (const s of w.shrines) s.draw(c, w); w.loot.drawBack(c, w); for (const e of w.enemies) e.draw(c, 1, w); co.drawFront(c, v);
    const n = 3, W3 = Math.ceil(cv.width / n), sh = createCanvas(W3, cv.height * n), g = sh.getContext('2d'); for (let i = 0; i < n; i++) g.drawImage(cv, i * W3, 0, W3, cv.height, 0, i * cv.height, W3, cv.height); fs.writeFileSync('out/coast-map.png', sh.toBuffer('image/png'));
  } else {
    const V = process.argv[3].split(';').map((s) => s.split(',').map(Number)), C = 3, k = Z / 1.5, sheet = createCanvas(vw * C * k, vh * Math.ceil(V.length / C) * k), g = sheet.getContext('2d');
    V.forEach(([x, y, tide], i) => { put(x, y); if (tide !== undefined) for (const q of co.waters) if (q.def.by !== 'still') { q.k = tide; q.y = q.def.low + (q.def.high - q.def.low) * tide; } w.camera.viewW = vw; w.camera.viewH = vh; w.camera.snap((x + 0.5) * TILE, y * TILE); const cv = createCanvas(vw * Z, vh * Z), c = cv.getContext('2d') as any; c.setTransform(Z, 0, 0, Z, 0, 0); w.back.drawBack(c, w.camera, vw, vh, 1 / 60); w.draw(c, 1); g.drawImage(cv, (i % C) * vw * k, Math.floor(i / C) * vh * k, vw * k, vh * k); });
    fs.writeFileSync(`out/coast-${process.argv[4] ?? 'views'}.png`, sheet.toBuffer('image/png'));
  }
}
console.log(bad ? `${bad} BAD` : 'ALL OK'); process.exit(bad ? 1 : 0);
