/** The wind spell on everyone it can meet.  bash cine/run.sh windcheck push|pit|walls|odd|levels|look   (all: bash cine/wind.sh) */
import { createCanvas, pictures, seed } from './env';
import * as fs from 'node:fs';
import { World } from '../src/world';
import { input } from '../src/core/input';
import '../src/skills';
import { assign } from '../src/skills/slots';
import { buildJungle } from '../src/level/jungle';
import { buildCastle } from '../src/level/castle';
import { TILE } from '../src/physics/tilemap';
import { outfit } from '../src/character/warrior';
import { drawFrame } from './film';
import { Projectile } from '../src/enemies/projectile';
import { Bomb } from '../src/enemies/golandaz';
import { SpellBook } from '../src/ui/spellBook';
import { T } from '../src/tuning';

await pictures(); outfit.head = 'wanderer'; assign(0, 'wind');
let n = 0; const ok = (v: unknown, s: string, more: unknown = '') => { n++; if (!v) { console.log('FAILED', s, more); process.exitCode = 1; } };
let w: any, p: any, e: any;
const fresh = (level = buildJungle(), s = 5) => { seed(s); input.releaseAllTouch(); w = new World(level); w.clearFoes(); p = w.player; w.dev.health = true; };
const step = (k = 1) => { for (let i = 0; i < k; i++) { input.poll(); if (w.step()) input.tick(); w.time.update(1 / 60); } };
const set = (a: string, on: boolean) => input.setTouch(a as never, on), tap = (a: string) => { set(a, true); step(2); set(a, false); step(1); };
const W = 1280, H = 720, cv = createCanvas(W, H), c = cv.getContext('2d') as unknown as CanvasRenderingContext2D;
const snap = (name: string, crop?: number[]) => {
  input.lastDevice = 'keyboard'; w.card = null; w.areaTitleT = 0; drawFrame(c, w, W, H, { hud: !crop });
  if (!crop) { fs.writeFileSync(`out/wind-${name}.png`, cv.toBuffer('image/png')); return; }
  const o = createCanvas(crop[2], crop[3]); o.getContext('2d').drawImage(cv, crop[0], crop[1], crop[2], crop[3], 0, 0, crop[2], crop[3]); fs.writeFileSync(`out/wind-${name}.png`, o.toBuffer('image/png'));
};
const F = 16 * TILE, X = 1500, PIT = 70 * TILE;
const foe = (type: string, x: number, y = F, facing = -1) => { const q = w.admit({ type, x, y, facing }); q.x = q.px = x - q.w / 2; return q; };
/** cast at once, the hero facing right */
const cast = () => { p.setState('normal'); p.facing = 1; p.chakra = T.maxChakra; p.sheathed = true; tap('s1'); };
const wind = () => { cast(); let g = 0; while (!w.actors.some((a: any) => a.constructor.name.includes('Gust')) && g++ < 90) step(); return g < 90; };
const ALL = ['matka', 'bichhu', 'bat', 'padati', 'dhalait', 'golandaz', 'gada', 'dvarapala', 'mahagada', 'pattadhar', 'senapati', 'meghanada', 'vrika', 'gajraj'];
/** how far each goes with nothing behind him, the wind alone */
const carry = (type: string, gap = 60) => { fresh(); p.place(X, F); step(4); e = foe(type, X + gap); if (type === 'bat') { e.y -= 30; e.setState('awake'); } step(2); w.dev.health = true; ok(wind(), `${type}: the spell comes`); const x0 = e.cx, h0 = e.hp, q0 = e.posture; e.think = () => {}; let far = 0, up = 0; const f0 = e.feetY; for (let i = 0; i < 110; i++) { step(); far = Math.max(far, e.cx - x0); up = Math.max(up, f0 - e.feetY); } return { far: Math.round(far), up: Math.round(up), hurt: Math.round(h0 - e.hp), posture: Math.round(e.posture - q0), dead: e.dead, state: e.state, bulk: e.bulk, blown: !!e.blown }; };

const run: Record<string, () => void> = {
  push() {
    const seen: Record<string, any> = {};
    for (const t of ALL) { const r = seen[t] = carry(t); console.log(`   ${t.padEnd(10)} bulk ${r.bulk}  ${String(r.far).padStart(4)} px  up ${r.up}  hp -${r.hurt}  posture ${r.posture}  ${r.dead ? 'dead' : r.state}`); ok(!r.blown, `${t}: comes to rest`); }
    const by = (b: number) => ALL.filter((t) => seen[t].bulk === b).map((t) => seen[t].far), lo = (b: number) => Math.min(...by(b)), hi = (b: number) => Math.max(...by(b));
    ok(lo(0) > hi(1), 'small ones go furthest', [by(0), by(1)]); ok(lo(1) > hi(2) * 1.5, 'soldiers further than big men', [by(1), by(2)]); ok(lo(2) > hi(3) * 1.5, 'big men further than bosses', [by(2), by(3)]); ok(lo(3) > hi(4), 'and the elephant least', [by(3), by(4)]);
    ok(['padati', 'dhalait', 'golandaz'].every((t) => !seen[t].dead && seen[t].hurt > 5 && seen[t].hurt < 20), 'the wind alone hurts a soldier and does not kill him');
    ok(carry('padati', 200).far < seen.padati.far, 'weaker at the far end');
  },
  pit() {
    for (const t of ALL.filter((q) => q !== 'bat')) {
      fresh(); p.place(PIT - 190, F); step(4); e = foe(t, PIT - 70); if (t === 'gajraj') e.x -= 20; step(2); wind(); let g = 0; while (!e.dead && g++ < 150) step(); const boss = e.isBoss;
      if (boss) { ok(!e.dead && e.cx < PIT, `${t}: a boss digs in at the edge`, e.cx - PIT); continue; }
      ok(e.dead && e.cx > PIT && e.cx < PIT + 128, `${t}: dies in the pit`, [e.dead, Math.round(e.cx - PIT), e.feetY - F, e.state]); ok(e.credit, `${t}: and it counts`);
      const tally = w.tally.wins; step(140); ok(e.removed && w.tally.wins === tally + 1, `${t}: and is gone after`, e.deathT);
    }
    for (const t of ['padati', 'gada', 'dvarapala', 'dhalait', 'bichhu', 'golandaz', 'gajraj', 'mahagada', 'vrika', 'meghanada', 'senapati', 'pattadhar']) { // he stands on the far side of it
      fresh(); p.place(PIT + 160, F); step(4); e = foe(t, PIT - 200); for (let i = 0; i < 900; i++) { step(); p.hp = T.maxHp; if (p.cx < PIT + 130) p.place(PIT + 160, F); if (e.dead || e.feetY > F + 8) break; } ok(!e.dead && e.feetY <= F + 8, `${t}: never walks into it`, [Math.round(e.cx - PIT), e.feetY - F, e.state]);
    }
    fresh(); w.dev.health = false; p.place(PIT - 60, F); step(10); set('right', true); step(60); set('right', false); step(60); ok(p.hp === T.maxHp - 15 && p.cx < PIT && p.onGround, 'the hero is hurt and put back', [p.hp, p.cx - PIT]);
    p.place(PIT - 120, F); step(5); set('right', true); for (let i = 0; i < 90 && p.cx < PIT - 12; i++) step(); set('jump', true); step(26); set('jump', false); step(30); set('right', false); ok(p.cx > PIT + 128 && p.hp > 80, 'and he can jump it', [p.cx - PIT, p.hp]);
    fresh(); p.place(PIT - 200, F); e = foe('vrika', PIT - 50); step(3); e.x = PIT + 40; e.y = F + 20; e.gravity = true; step(30); ok(!e.dead && e.cx < PIT && e.hp < e.maxHp, 'a boss in the pit gets out, hurt', [e.cx - PIT, e.hp]);
  },
  walls() {
    const wall = (tx: number) => { for (let y = 8; y < 16; y++) w.map.data[y * w.map.w + tx] = 1; };
    for (const t of ['padati', 'dhalait', 'gada', 'dvarapala', 'bichhu']) { const free = carry(t).hurt; fresh(); wall(51); p.place(51 * TILE - 130, F); step(4); e = foe(t, 51 * TILE - 50); step(2); const h = e.hp; wind(); step(90); ok(e.dead || h - e.hp > free + 4, `${t}: a wall hurts more`, [free, h - e.hp]); ok(e.x + e.w <= 51 * TILE + 1, `${t}: and he is not through it`); }
    fresh(); wall(51); p.place(51 * TILE - 40, F); step(4); e = foe('padati', 52.6 * TILE); step(2); const x = e.cx; wind(); step(40); ok(Math.abs(e.cx - x) < 60 && !e.blown, 'it does not blow through walls');
    fresh(); p.place(X, F); step(4); const a = foe('padati', X + 60), b = foe('padati', X + 190); step(2); wind(); const hb = b.hp, xb = b.cx; step(80); ok(b.hp < hb && b.cx > xb + 40, 'one is thrown into another', [hb - b.hp, b.cx - xb]); void a;
    fresh(); p.place(X, F); step(4); foe('padati', X + 60); const g = foe('dvarapala', X + 170); step(2); wind(); const xg = g.cx; step(80); ok(g.cx - xg < 130 && g.posture > 0, 'into a big man: he gives way less');
    fresh(); p.place(X, F); step(4); e = foe('padati', X - 60); step(2); const xe = e.cx; wind(); step(10); ok(!e.blown && Math.abs(e.cx - xe) < 60, 'nothing behind him');
  },
  odd() {
    fresh(); p.place(X, F); step(4); e = foe('gada', X + 60); step(2); e.snare(w, 'lift', 165, 4); step(40); wind(); let x = e.cx; step(100); const lifted = e.cx - x; ok(lifted > carry('gada').far * 1.4, 'lifted first, a big man flies', lifted);
    fresh(); p.place(X, F); step(4); e = foe('padati', X + 60); step(2); e.snare(w, 'frost', 165, 0); step(20); wind(); step(3); ok(e.dead || !e.held, 'ice breaks'); step(80);
    fresh(); p.place(X, F); step(4); e = foe('padati', X + 60); step(2); e.snare(w, 'root', 190, 0); step(20); wind(); x = e.cx; step(80); ok(e.cx - x < 130, 'roots hold him back', e.cx - x);
    fresh(); p.place(X, F); step(4); e = foe('dhalait', X + 60); e.setState('stance'); step(4); const s = e.shield; wind(); step(30); ok(s && e.shield === s, 'the shield is not broken by it'); ok(e.state === 'down' || e.blown, 'but he is off his feet', e.state);
    let up = 0; while (e.state === 'down' && up++ < 300) step(); ok(e.state !== 'down' && !e.dead && e.tipped === 0, 'and gets up', [e.state, e.tipped]);
    fresh(); p.place(X, F); step(4); e = foe('meghanada', X + 200); e.think = () => {}; const q = new Projectile('dart', X + 150, F - 30, -200, 0, 'enemy', 12, e, 8, 200); wind(); w.projectiles.push(q); q.x = X + 70; step(8); ok(q.team === 'player' && q.vx > 0, 'a shot is blown back', [q.team, q.vx]);
    const shock = new Projectile('shock', X + 100, F - 10, -200, 0, 'enemy', 12, e, 12, 200); shock.gy = F; step(60); wind(); w.projectiles.push(shock); step(4); ok(shock.team === 'enemy', 'what runs along the ground is not');
    fresh(); p.place(X, F); step(4); e = foe('golandaz', X + 220); let g = 0; while (!w.actors.some((a: any) => a instanceof Bomb) && g++ < 900) { step(); p.hp = 100; if (p.cx !== X) p.place(X, F); } const bomb = w.actors.find((a: any) => a instanceof Bomb); ok(bomb, 'he throws'); if (bomb) { bomb.fuse = 200; bomb.s.x = X + 400; wind(); bomb.s.x = X + 90; bomb.s.y = F - 30; bomb.s.vx = 0; bomb.s.vy = 0; ok((step(6), bomb.mine), 'a bomb is blown back at him'); }
    fresh(); p.place(X, F); step(4); e = foe('kathputli', X + 60); step(2); const h = e.hp; wind(); let th = 0; for (let i = 0; i < 40; i++) { step(); th = Math.max(th, Math.abs(e.th)); } ok(th > 0.7 && e.hp < h && !e.blown, 'a puppet swings on its strings', [th, h - e.hp]);
    fresh(); p.place(X, F); step(4); e = foe('dummy', X + 60); x = e.cx; wind(); step(40); ok(e.cx === x, 'the post stays where it is');
    fresh(); p.place(X, F); w.dev.chakra = false; p.chakra = T.maxChakra; p.facing = 1; step(60); const c0 = p.chakra; tap('s1'); ok(p.chakra === c0, 'nothing is paid at first'); step(60); ok(Math.abs(c0 - p.chakra - 30) < 2, 'then 30', c0 - p.chakra); p.chakra = 20; tap('s1'); step(5); ok(p.state !== 'skill', 'and not without it');
    // a boss goes on with what he is doing
    fresh(); p.place(X, F); step(4); e = foe('mahagada', X + 70); g = 0; while (e.state !== 'blow' && g++ < 600) { step(); p.hp = 100; } const st = e.state; e.credit = false; w.actors.push(); const was = e.t; e.drift = 0; (e as any).bruise(w, 0); ok(st === 'blow' && e.t >= was, 'a champion strikes'); cast(); step(30); ok(e.state !== 'stagger', 'and the wind does not stop him', e.state);
  },
  levels() {
    // the castle: spears under the Gate Hall and the Hall of Lamps
    for (const [t, tx, y] of [['padati', 28, 76], ['gada', 27.6, 76], ['dhalait', 24.6, 50], ['padati', 24.6, 50]] as const) {
      fresh(buildCastle()); w.enemies = []; p.place((tx - 3) * TILE, y * TILE); step(10); e = foe(t, tx * TILE, y * TILE); step(2); wind(); let g = 0; while (!e.dead && g++ < 150) step(); ok(e.dead, `castle ${t} at ${tx},${y}: on the spears`, [e.cx / TILE, e.feetY / TILE, e.state]); if (t === 'padati' && y === 76) { step(12); w.camera.snap(p.cx + 80, p.cy); snap('castle'); }
    }
    fresh(buildCastle()); w.enemies = []; p.place(27 * TILE, 76 * TILE); step(5); e = foe('padati', 36 * TILE, 76 * TILE); for (let i = 0; i < 900; i++) { step(); p.hp = 100; } ok(!e.dead, 'castle: he does not walk into the spears', e.cx / TILE);
  },
  look() {
    fresh(); p.place(X, F); step(30); foe('padati', X + 70); foe('bichhu', X + 130); foe('gada', X + 190); step(2); w.camera.snap(p.cx + 60, p.cy); cast();
    const crop = [240, 250, 1000, 400]; let i = 0;
    for (const k of [6, 8, 6, 4, 4, 5, 8, 12, 24]) { step(k); w.camera.snap(X + 90, p.cy); snap(`f${i++}`, crop); }
    fresh(); p.place(PIT - 190, F); step(30); foe('padati', PIT - 80); step(2); w.camera.snap(p.cx + 150, p.cy); snap('pit'); wind(); step(14); snap('pit1', [500, 330, 780, 390]); step(10); snap('pit2', [500, 330, 780, 390]); step(45); snap('pit3', [500, 330, 780, 390]);
    fresh(); p.place(PIT + 160, F); step(40); w.camera.snap(p.cx, p.cy); step(2); snap('ledge');
    // the hands, close to; and the page of the spell book
    fresh(); p.place(X, F); step(30); p.facing = 1; p.sheathed = true; p.chakra = 100; set('s1', true); let k = 0; const big = createCanvas(5120, 2880), b = big.getContext('2d') as any, out = createCanvas(4 * 640, 640), oc = out.getContext('2d');
    for (const at of [18, 26, 29, 36]) { while ((p.state !== 'skill' || p.t + (p.skillData.skip ?? 0) < at) && k++ < 90) { step(); set('s1', false); } w.camera.snap(p.cx, p.cy); drawFrame(b, w, 5120, 2880, { paper: false }); const m = b, sx = 2560 - 320, i2 = [18, 26, 29, 36].indexOf(at), z = m.canvas; const cam = w.camera, fy = 1440 + (p.y + p.h - cam.y) * 8 * cam.zoom, fx = 2560 + (p.cx - cam.x) * 8 * cam.zoom; void sx; oc.drawImage(z, fx - 300, fy - 560, 640, 640, i2 * 640, 0, 640, 640); }
    fs.writeFileSync('out/wind-hands.png', out.toBuffer('image/png'));
    const book = new SpellBook(); (book as any).show?.(); (book as any).open = true; c.setTransform(2, 0, 0, 2, 0, 0); drawFrame(c, w, W, H, {}); c.setTransform(2, 0, 0, 2, 0, 0); (book as any).draw(c, 640, 360); fs.writeFileSync('out/wind-book.png', cv.toBuffer('image/png'));
  },
};
run[process.argv[2]]();
console.log(`${process.argv[2]}: ${process.exitCode ? 'PROBLEMS' : 'ALL OK'} (${n} checks)`); process.exit();
