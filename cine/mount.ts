/**
 * The jump counter, boss by boss: Veer jumps with the real buttons while the low marked blow is coming.
 *   bash cine/run.sh mount strip <who[,who]> [every]   the leap, the landing and the way off, in pictures → out/mount-<who>.png
 *   bash cine/run.sh mount check                       it can be done on every one of them, and only by landing on him
 */
import { createCanvas, pictures, seed } from './env';
import * as fs from 'node:fs';
import { World } from '../src/world';
import { input } from '../src/core/input';
import '../src/skills';
import { buildJungle } from '../src/level/jungle';
import { outfit } from '../src/character/warrior';

await pictures(); outfit.head = 'wanderer';
export const WHO: [string, string][] = [['chekavar', 'low'], ['karkata', 'rake'], ['tandel', 'stamp'], ['kalinga', 'tail'], ['rakhandar', 'low'], ['makara', 'tail'], ['gajraj', 'lash'], ['senapati', 'mow'], ['mahagada', 'leap'], ['vrika', 'rake'], ['vrika', 'quake'], ['meghanada', 'low']];
let w: any, p: any, e: any, F = 0, off = 0;
const set = (a: string, on: boolean) => input.setTouch(a as never, on);
const step = (n = 1) => { for (let i = 0; i < n; i++) { input.poll(); if (w.step()) input.tick(); w.time.update(1 / 60); } };
/** the boss in the yard, calm, facing him; Veer `gap` from his middle, on his left */
const meet = (who: string, gap: number) => {
  seed(3); input.releaseAllTouch(); w = new World(buildJungle()); p = w.player; const Y = w.level.yard, x = Y.cx, floor = Y.floorY; p.place(x - 150, floor); step(5);
  w.spawnFoe(who); for (let i = 0; i < 400 && !w.enemies.length; i++) step(); e = w.enemies[0]; w.enemies = [e]; F = floor;
  for (let i = 0; i < 500 && e.state !== e.recoverState(); i++) { p.hp = p.maxHp ?? 100; p.iframes = 99; e.cd = 999; p.place(e.cx - 130, F); step(); }
  e.x = x - e.w / 2; e.px = e.x; e.facing = -1; e.cd = 999; p.setState('normal'); p.vx = p.vy = 0; p.place(x - gap, F); p.facing = 1; p.iframes = 0; for (let i = 0; i < 12; i++) { e.cd = 999; e.facing = -1; step(); p.place(x - gap, F); } p.iframes = 0;
};
const blow = (n: string) => { if (e.begin && !e.act) e.begin(w, [n]); else e.act([n], w); e.hold = 0; };
/** jump at frame `at`, hold the stick `dir`; what came of it */
const leap = (who: string, n: string, gap: number, at: number, dir: number, twice: boolean, each?: (t: number) => void) => {
  meet(who, gap); blow(n); const hp0 = p.hp; let hit = -1, on = -1, was = e.posture, air = 0;
  for (let t = 0; t < at + (process.env.FLIP ? 130 : 78); t++) {
    set('jump', t >= at && t < at + 16 || (twice && t >= at + 20 && t < at + 34)); set('right', dir > 0 && t >= at - 2 && (on < 0 || !!process.env.OVER)); set('left', dir < 0 && t >= at - 2);
    step(); if (p.hp < hp0 && hit < 0) hit = t; if (p.state === 'kick' && on < 0) { on = t; const q = e.footholds()[p.mounting.i]; if (Math.abs(q.x - p.cx) > q.r + 6 || Math.abs(q.y - p.y - p.h) > 3) off++; } air = Math.max(air, e.posture - was); each?.(t);
  }
  input.releaseAllTouch(); return { hit, on, post: air };
};
if (process.argv[2] === 'dbg') { leap(process.argv[3], process.argv[4], 84, 26, 1, false, (t) => { if (t % 4 === 0) console.log(t, p.state, p.onGround, 'px', p.cx | 0, 'feet', (p.y + p.h - F) | 0, 'vx', p.vx | 0, 'e', e.state, e.t, 'ex', e.cx | 0, e.perilous, e.perilousT, 'top', (e.y - F) | 0, w.truce, w.enemies.length); }); process.exit(0); }
if (process.argv[2] === 'strip') {
  for (const who of process.argv[3].split(',')) for (const [q, n] of WHO) if (q === who) {
    // the best jump there is for it: found first, then drawn
    let best: any = null; for (const gap of [70, 100, 130]) for (const at of [14, 20, 26, 32, 38, 46, 54, 60, 65]) for (const tw of [false, true]) { if (best) continue; const r = leap(who, n, gap, at, 1, tw); if (r.on >= 0 && r.hit < 0) best = { gap, at, tw, on: r.on }; }
    if (!best) { console.log(who, n, 'NO JUMP WORKS'); continue; }
    const near_ = process.argv[4] === 'close', VW = near_ ? 120 : 230, VH = near_ ? 104 : 175, Z = near_ ? 4.6 : 2.6, shots: any[] = [], every = near_ ? 1 : Number(process.argv[4] ?? 3); let last = '';
    leap(who, n, best.gap, best.at, 1, best.tw, (t) => {
      const near = t >= best.on - 3 && t <= best.on + (process.env.FLIP ? 110 : 44); if (!(near ? (t - best.on) % every === 0 : t >= best.at - 4 && t < best.on && (t - best.on) % 8 === 0)) return;
      if (near_) { const id = `${p.state}${p.t}`; if (t < best.on - 1 || id === last || (process.env.FLIP ? p.state === 'kick' || p.t % 3 !== 0 || p.t > 46 : (p.state === 'kick' ? p.t % 2 === 0 : p.t % 3 !== 0) || (p.state !== 'kick' && p.t > 14))) return; last = id; }
      const cv = createCanvas(VW * Z, VH * Z), c = cv.getContext('2d') as any; w.camera.viewW = VW; w.camera.viewH = VH; const cx = w.camera.x, cy = w.camera.y; w.camera.x = near_ ? p.cx : e.cx - 20; w.camera.y = near_ ? p.y + p.h - VH / 2 + 22 : F - VH / 2 + 12;
      c.setTransform(Z, 0, 0, Z, 0, 0); (w.stage ?? w.back)?.drawBack(c, w.camera, VW, VH, 1 / 60); w.draw(c, 1); c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = 'rgba(0,0,0,0.6)'; c.fillRect(0, 0, 230, 24); c.fillStyle = '#fff'; c.font = '16px sans-serif'; c.fillText(`${t} ${p.state} ${p.t} | ${e.state} ${e.perilousT}`, 6, 17); shots.push(cv); w.camera.viewW = 640; w.camera.viewH = 360; w.camera.x = cx; w.camera.y = cy;
    });
    const C = 6, sh = createCanvas(VW * Z * C, VH * Z * Math.ceil(shots.length / C)), g = sh.getContext('2d'); shots.forEach((cv, i) => g.drawImage(cv, (i % C) * VW * Z, Math.floor(i / C) * VH * Z)); fs.writeFileSync(`out/mount-${who}-${n}.png`, sh.toBuffer('image/png')); console.log(who, n, JSON.stringify(best), shots.length, 'pictures');
  }
}
if (process.argv[2] === 'check') {
  let bad = 0; const list = WHO.filter(([q]) => !process.argv[3] || process.argv[3].split(',').includes(q));
  for (const [who, n] of list) {
    meet(who, 100); blow(n); step(4); const H = e.perilHit, AT = (n === 'leap' ? [12, 9, 6, 3, 0] : [40, 32, 24, 16, 8]).map( /* (he is in the air himself until he comes down) */ (q) => Math.max(5, H - q));
    off = 0; let on = 0, one = 0, all = 0, post = 0, still = 0, far = 0; const row: string[] = [];
    for (const gap of [56, 80, 104, 128]) { let r = ''; for (const at of AT) { const a = leap(who, n, gap, at, 1, false), b = a.on >= 0 ? a : leap(who, n, gap, at, 1, true); all++; if (a.on >= 0) one++; if (b.on >= 0) { on++; post = Math.max(post, b.post / e.postureMax); } r += a.on >= 0 ? '1' : b.on >= 0 ? '2' : b.hit >= 0 ? 'x' : '.'; } row.push(`${gap}:${r}`); }
    // only jumping, well clear of him and with nothing held, must never do it
    for (const at of AT) { const a = leap(who, n, 112, at, 0, false); far++; if (a.on >= 0) still++; }
    const ok = on >= 8 && off === 0; if (!ok) bad++;
    console.log(`${ok ? 'ok    ' : 'FAILED'} ${who} ${n}: landed ${on}/${all} (${one} with one jump), posture ${(post * 100) | 0}%, feet not on him ${off}, came down on him without steering ${still}/${far} | ${row.join(' ')}`);
  }
  console.log(bad ? `${bad} FAILED` : 'ALL OK'); process.exitCode = bad ? 1 : 0;
}
process.exit(process.exitCode ?? 0);
