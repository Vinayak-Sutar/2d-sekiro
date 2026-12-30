/** The pirates and the build-up, each tried with the real hero: `bash cine/run.sh pirates` (add `pics` for out/sheet-pirates.png) */
import { createCanvas, pictures, seed } from './env';
import * as fs from 'node:fs';
import { World } from '../src/world';
import { input } from '../src/core/input';
import '../src/skills';
import { buildCoast } from '../src/level/coast';
import { outfit } from '../src/character/warrior';
import { spawnEntity } from '../src/level/spawner';
import { TILE } from '../src/physics/tilemap';

await pictures(); outfit.head = 'wanderer'; const PICS = process.argv[2] === 'pics', Z = 4.2, VW = 150, VH = 96, shots: any[] = [];
let w: any, p: any, e: any, bad = 0; const F = 33 * TILE + TILE;
const step = (n = 1) => { for (let i = 0; i < n; i++) { input.poll(); if (w.step()) input.tick(); w.time.update(1 / 60); } };
const ok = (v: unknown, s: string, more: unknown = '') => { console.log(v ? '  ok     ' : '  FAILED ', s, v ? '' : JSON.stringify(more)); if (!v) bad++; };
const until = (f: () => unknown, max = 600) => { let k = 0; while (!f() && k++ < max) step(); return !!f(); };
const snap = (label: string, q = e, dy = 0) => { if (!PICS) return; const cv = createCanvas(VW * Z, VH * Z), c = cv.getContext('2d') as any; w.camera.viewW = VW; w.camera.viewH = VH; w.camera.x = q.cx; w.camera.y = q.feetY - VH / 2 + 12 + dy; c.setTransform(Z, 0, 0, Z, 0, 0); w.back.drawBack(c, w.camera, VW, VH, 1 / 60); w.draw(c, 1); c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = 'rgba(0,0,0,0.6)'; c.fillRect(0, 0, 200, 24); c.fillStyle = '#fff'; c.font = '17px sans-serif'; c.fillText(label, 6, 17); shots.push(cv); w.camera.viewW = 640; w.camera.viewH = 360; };
/** a new world, the hero on the beach, and one of them beside him */
const meet = (type: string, gap: number, s = 3) => { seed(s); input.releaseAllTouch(); w = new World(buildCoast()); p = w.player; const x = 150 * TILE, y = floorAt(x); w.enemies = []; p.place(x, y); step(4); e = spawnEntity({ type, x: x + gap, y: floorAt(x + gap), facing: -1 } as any, w); w.enemies = [e]; p.hp = 100; };
const floorAt = (x: number) => { let y = 24 * TILE; while (!w.map.standableAt(x, y) && y < 60 * TILE) y += TILE; return y; };
const still = () => { p.vx = 0; };
/** parry on the frame before it lands */
const parry = () => { p.facing = Math.sign(e.cx - p.cx) || 1; input.setTouch('parry', true); }, off = () => input.releaseAllTouch();
const cut = () => { e.receiveHit({ ...e.hurtbox(), team: 'player', owner: p, hitSet: new Set(), damage: 13, kbx: 100, kby: 0, hitstop: 0, shake: 0, kind: 'slash', chakra: 0, srcX: p.cx }, w); };
void F;

// every one of them stands somewhere
seed(1); w = new World(buildCoast()); p = w.player; step(90); for (const q of w.enemies.filter((q: any) => ['Dakait', 'Bandukchi', 'Bandar'].includes(q.name))) ok((q.grounded || q.state === 'hang') && !w.map.solidAt(q.cx, q.cy), `${q.name} at ${(q.cx / TILE).toFixed(0)}: ${q.state}`, [q.cx / TILE, q.feetY / TILE]);
// the cutlass
meet('dakait', 60); snap('dakait'); ok(until(() => e.state === 'cuts', 300), 'dakait: he cuts', e.state); let hp = p.hp; for (const t of [14, 27, 38, 46, 60, 69, 80]) { until(() => e.t >= t || e.state !== 'cuts', 60); snap('cuts ' + e.t); } ok(p.hp < hp, 'and it tells', p.hp);
meet('dakait', 60); until(() => e.state === 'cuts' && e.t >= 34, 400); parry(); step(4); off(); step(4); ok(e.state === 'cuts' && e.posture > 0, 'one deflect does not stop him', [e.state, e.posture]); until(() => e.t >= 64, 60); off(); step(1); parry(); step(5); off(); step(8); ok(e.state === 'broken', 'two do', [e.state, e.posture]); snap('broken');
meet('dakait', 20); ok(until(() => { e.cd = 0; still(); p.x = e.x - 20; return e.state === 'boot'; }, 200), 'too near: the boot', e.state); for (const t of [14, 28, 36, 44]) { until(() => e.t >= t || e.state !== 'boot', 60); snap('boot ' + e.t); }
meet('dakait', 60); for (let i = 0; i < 3 && !e.dead; i++) { cut(); step(30); } ok(e.dead, 'three cuts', e.hp);
// down the rope
meet('boarder', 150); step(20); ok(e.state === 'hang' && !e.grounded, 'boarder: he hangs', e.state); snap('hang'); ok(until(() => e.state === 'swing', 300), 'and comes down', [e.state, e.cx - p.cx]); hp = p.hp; for (const t of [10, 24, 34, 42]) { until(() => e.t >= t || e.state !== 'swing', 60); snap('swing ' + e.t); } until(() => e.state === 'stance', 90); ok(p.hp < hp, 'heels first', p.hp); step(10); ok(e.grounded, 'on his feet');
meet('boarder', 150); until(() => e.state === 'swing', 300); let tried = false; for (let i = 0; i < 60 && e.state === 'swing'; i++) { if (!tried && Math.abs(e.cx - p.cx) < 48) { parry(); tried = true; } step(); } off(); step(30); ok(e.state === 'broken' || e.state === 'down', 'turned, he loses the rope', e.state); step(40); ok(e.grounded, 'and lies on the ground', [e.feetY, floorAt(e.cx)]); snap('rope lost');
meet('boarder', 150); step(10); cut(); step(60); ok(e.grounded, 'cut in the rigging, he falls', e.state);
// the gun
meet('bandukchi', 190); ok(until(() => e.state === 'aim', 300), 'bandukchi: he levels it', e.state); hp = p.hp; for (const t of [30, 50, 63, 70]) { until(() => e.t >= t || e.state !== 'aim', 60); snap('aim ' + e.t); } step(60); ok(p.hp < hp, 'the ball finds him', p.hp); ok(e.state === 'load', 'and then he loads', e.state); snap('load ' + e.t); step(20); snap('load ' + e.t); ok(until(() => e.state === 'aim', 400), 'and does it again', e.state);
meet('bandukchi', 190); until(() => w.actors.length > 0, 400); ok(until(() => { const b = w.actors[0]; if (b && Math.abs(b.x - p.cx) < 46) { parry(); return true; } return false; }, 60), 'the ball comes'); step(5); off(); step(50); ok(e.state === 'broken' || e.dead, 'turned, it goes home', e.state);
meet('bandukchi', 34); ok(until(() => { p.x = e.x - 34; return e.state === 'butt'; }, 200), 'near: the butt of it', e.state); for (const t of [24, 37, 50]) { until(() => e.t >= t || e.state !== 'butt', 60); snap('butt ' + e.t); }
// the thief
meet('bandar', 150); w.purse.gold = 60; snap('bandar'); ok(until(() => e.state === 'come', 200), 'bandar: it comes', e.state); step(6); snap('come'); ok(until(() => e.state === 'blow', 200), 'and jumps'); step(24); snap('blow ' + e.t); step(14); snap('blow ' + e.t); ok(until(() => e.loot > 0, 60), 'it has his gold', [w.purse.gold, e.state, e.t, p.state]); const took = e.loot; ok(w.purse.gold === 60 - took, `${took} of 60`); until(() => e.state === 'flee', 60); step(12); snap('flee'); cut(); step(200); ok(e.dead, 'caught'); let coins = w.loot.coins.reduce((a: number, c: any) => a + (c.taken ? 0 : c.value), 0); ok(coins + w.purse.gold > 60, 'and more comes back than went', [coins, w.purse.gold]);
meet('bandar', 150); w.purse.gold = 60; until(() => e.state === 'flee', 600); ok(until(() => !w.enemies.includes(e), 600), 'not caught, it is gone', [e.state, e.run]);
meet('bandar', 150); w.purse.gold = 60; until(() => e.state === 'blow' && e.t >= 30 && Math.abs(e.cx - p.cx) < 42, 600); parry(); step(6); off(); step(3); ok(e.state === 'tumble' && w.purse.gold === 60, 'deflected, it tumbles', [e.state, w.purse.gold]); snap('tumble');
// the ship: the crew first, then the captain; and they stay beaten
seed(5); w = new World(buildCoast()); p = w.player; const T = w.works.trials.find((q: any) => q.def.who === 'Tandel'), D = T.def, crew = () => w.enemies.filter((q: any) => !q.dead && ['Dakait', 'Bandukchi'].includes(q.name) && q.cx > D.x0 - 60 && q.cx < D.x1 + 60); ok(crew().length === 3, 'three of a crew', crew().length); e = crew()[0];
p.place(D.x0 + 130, D.floor); let most = 0; for (let i = 0; i < 700; i++) { p.hp = 100; still(); step(); most = Math.max(most, crew().filter((q: any) => q instanceof (e.constructor as any) && q.state !== 'hang').length); } ok(most === 1, 'one at a time down the ropes', most); ok(T.state === 'wait', 'the captain waits', T.state); for (const q of crew()) { q.hp = 1; q.receiveHit({ ...q.hurtbox(), team: 'player', owner: p, hitSet: new Set(), damage: 99, kbx: 0, kby: 0, hitstop: 0, shake: 0, kind: 'slash', chakra: 0, srcX: p.cx }, w); } step(30); p.hp = 100; p.setState('normal'); p.place(D.x0 + 200, D.floor); ok(until(() => { p.hp = 100; return T.on; }, 200), 'then he fights', [T.state, crew().length, p.cx - D.x0]); p.hp = 0; w.respawn(); step(30); ok(crew().length === 0 && !!T.boss, 'they stay beaten', crew().length);
// the build-up
for (const [who, kind] of [['Kalinga', 'venom'], ['Makara', 'chill']]) {
  seed(8); w = new World(buildCoast()); p = w.player; const Q = w.works.trials.find((q: any) => q.def.who === who); w.enemies = w.enemies.filter((q: any) => q === Q.boss); Q.state = 'pass'; Q.t = 50; Q.x = p.x; p.place(Q.def.x0 + 60, Q.def.floor); step(80); e = Q.boss; const near = () => { p.hp = 100; p.iframes = 999; p.setState('normal'); p.vx = 0; p.place(e.cx - 60, e.feetY); e.cd = 99; };
  ok(until(() => { near(); return e.breathing; }, 900), `${who}: it breathes`); let n = 0; while (!p.ail.active && n++ < 600) { near(); step(); } ok(p.ail.active && p.ail.kind === kind, `close to it he takes it in, after ${(n / 60).toFixed(1)} s`, [p.ail.fill]); if (kind === 'venom') { p.hp = 3; const h = e; w.enemies = []; p.iframes = 0; step(290); ok(p.hp >= 1 && p.state !== 'dead', 'it does not kill', p.hp); void h; }
  p.ail.clear(); w.enemies = [e]; e.breathe && (e.air_ = 'on', e.airT = 0); near(); step(40); const f0 = p.ail.fill; p.onPerfectParry?.(w, e); ok(p.ail.fill < f0 || p.ail.fill === 0, 'a deflect eases it', [f0, p.ail.fill]); w.enemies = []; const f1 = p.ail.fill; step(200); ok(p.ail.fill < f1 || f1 === 0, 'away from it, it goes', [f1, p.ail.fill]);
}
if (PICS) { const C = 6, sh = createCanvas(VW * Z * C, VH * Z * Math.ceil(shots.length / C)), g = sh.getContext('2d'); shots.forEach((cv, i) => g.drawImage(cv, (i % C) * VW * Z, Math.floor(i / C) * VH * Z)); fs.writeFileSync('out/sheet-pirates.png', sh.toBuffer('image/png')); }
console.log(bad ? `${bad} WRONG` : 'ALL OK'); process.exit(0);
