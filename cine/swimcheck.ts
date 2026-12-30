/** `bash cine/run.sh swimcheck`: he dives, swims every way, leaps out, fights under water; the view looks up and down. Pictures in out/swim.png */
import { createCanvas, pictures, seed } from './env';
import * as fs from 'node:fs';
import { World } from '../src/world';
import { input } from '../src/core/input';
import { buildCoast } from '../src/level/coast';
import { outfit } from '../src/character/warrior';
import { TILE } from '../src/physics/tilemap';
await pictures(); outfit.head = 'wanderer'; seed(5);
const w: any = new World(buildCoast()), p: any = w.player, co: any = w.works; w.clearFoes();
const step = (n = 1) => { for (let i = 0; i < n; i++) { input.poll(); if (w.step()) input.tick(); w.time.update(1 / 60); } };
const set = (a: string, on: boolean) => input.setTouch(a as never, on), off = () => input.releaseAllTouch();
let bad = 0; const ok = (v: unknown, s: string, more: unknown = '') => { console.log(v ? '  ok     ' : '  FAILED ', s, v ? '' : more); if (!v) bad++; };
const row = () => (p.y + p.h) / TILE, col = () => p.cx / TILE;
const put = (c: number, r: number) => { off(); p.setState('normal'); p.hp = 100; p.vx = p.vy = 0; p.diving = false; p.place((c + 0.5) * TILE, r * TILE); w.time.update(1); };
const shots: any[] = []; const Z = 2, vw = 320, vh = 240;
const snap = (say: string) => { const cv = createCanvas(vw * Z, vh * Z), c = cv.getContext('2d') as any; const cam = { ...w.camera }; w.camera.viewW = vw; w.camera.viewH = vh; const x = p.cx - vw / 2, y = p.cy - vh / 2; c.setTransform(Z, 0, 0, Z, 0, 0); w.back.drawBack(c, w.camera, vw, vh, 1 / 60); c.setTransform(Z, 0, 0, Z, -x * Z, -y * Z); const v = { x, y, w: vw, h: vh }; w.back.drawWall(c, v, 1); co.drawBack(c, v); w.levelR.draw(c, x, y, vw, vh, 1 / 60); w.loot.drawBack(c, w); for (const e of w.enemies) e.draw(c, 1, w); p.draw(c, 1, w); w.particles.draw(c); co.drawFront(c, v); c.fillStyle = '#fff'; c.font = '9px sans-serif'; c.fillText(say, x + 6, y + 12); shots.push(cv); Object.assign(w.camera, cam); };
// the open sea
put(178, 34); set('right', true); step(30); off(); put(190, 35); step(60); ok(co.afloat, 'he floats'); const y0 = row(); snap('afloat');
set('down', true); step(20); ok(p.diving, 'down, and he is under'); step(20); snap('down'); step(50); off(); ok(row() > y0 + 3, 'he goes deep', [y0, row()]);
step(90); const r1 = row(); step(60); ok(Math.abs(row() - r1) < 0.6, 'left alone, he hangs in it', [r1, row()]); snap('treading');
set('right', true); step(40); ok(p.vx > 150, 'he swims along', p.vx); snap('along'); step(8); snap('stroke'); step(8); snap('stroke 2'); set('up', true); step(24); snap('up and along'); off();
w.works.shadow.t = 0; put(190, 35); step(40); set('down', true); step(60); off(); step(20); set('attack', true); step(3); set('attack', false); ok(p.state === 'attack', 'he can cut under water', p.state); step(4); snap('a cut'); step(50); ok(p.diving && p.state === 'normal', 'and is still swimming', p.state);
set('dash', true); step(2); off(); ok(p.state === 'dash', 'and dash'); step(40);
{ set('up', true); step(18); set('jump', true); step(3); set('jump', false); let top = 99; for (let f = 0; f < 200; f++) { step(); top = Math.min(top, row()); if (f === 14 || f === 40) snap(`breach ${f}`); if (f % 26 === 25 && p.diving) { set('jump', true); step(2); set('jump', false); } } off(); ok(top < 32.4, `a stroke through the surface throws him out (row ${top.toFixed(1)})`, top); ok(co.afloat || p.wet, 'and he comes back down', row()); }
// onto the ground from the water, and no sneaking left in him
for (let i = 0; i < 1200 && co.waters[0].k > 0.02; i++) step(); put(137, 38); for (let i = 0; i < 1200 && co.waters[0].k < 1; i++) step(); step(20); ok(co.afloat, 'the pool is full'); set('down', true); step(50); off(); ok(p.diving, 'he dives in it', row()); set('right', true); step(110); ok(col() > 143 && row() > 35.4, 'under the bank', [col(), row()]); off(); set('left', true); step(130); off(); set('up', true); step(60); off(); ok(co.afloat && !p.diving, 'and up again', [row(), p.diving]); for (let i = 0; i < 1200 && co.waters[0].k > 0.02; i++) step(); put(138, 38); for (let i = 0; i < 1200 && co.waters[0].k < 1; i++) step(); step(20); set('right', true); step(80); off(); ok(p.onGround && row() < 34.1, 'and out', [col(), row()]);
// what swims there
{ w.works.shadow.t = 0; put(205, 38); step(4); set('down', true); step(6); off(); let hp = 100, seen = new Set(); for (let f = 0; f < 900 && hp === 100; f++) { step(); seen.add(co.shadow.mood); hp = p.hp; if (co.shadow.mood === 'aim' && co.shadow.m === 40) snap('it looks at him'); } ok(seen.has('aim') && hp < 100, 'whoever stays is bitten', [...seen]); let safe = true; p.hp = 100; for (let f = 0; f < 900; f++) { const s = co.shadow; set('up', s.mood === 'aim' && s.m > 38 || s.mood === 'rush' && s.m < 8); step(); if (p.hp < 100) safe = false; if (row() < 38 && co.shadow.mood === 'about') { set('down', true); step(20); set('down', false); } } off(); ok(safe, 'whoever moves out of its line is not', p.hp); }
// looking
put(118, 26); step(200); { const c0 = w.camera.y; set('up', true); step(15); ok(Math.abs(w.camera.y - c0) < 3, 'a tap does not move the view'); step(80); ok(w.camera.y < c0 - 80, 'held up, he looks up', w.camera.y - c0); off(); step(90); ok(Math.abs(w.camera.y - c0) < 6, 'let go, and it comes back', w.camera.y - c0); set('down', true); step(110); ok(w.camera.y > c0 + 90, 'held down, he looks down', w.camera.y - c0); ok(p.onGround && row() < 26.1, 'and stays where he is', row()); set('right', true); step(40); ok(Math.abs(w.gaze) < 8, 'walking on ends it', w.gaze); off(); }
{ const C = 5, sh = createCanvas(vw * Z * C / 2, vh * Z * Math.ceil(shots.length / C) / 2), g = sh.getContext('2d'); shots.forEach((q, i) => g.drawImage(q, (i % C) * vw * Z / 2, Math.floor(i / C) * vh * Z / 2, vw * Z / 2, vh * Z / 2)); fs.writeFileSync('out/swim.png', sh.toBuffer('image/png')); }
console.log(bad ? `${bad} BAD` : 'ALL OK'); process.exit(bad ? 1 : 0);
