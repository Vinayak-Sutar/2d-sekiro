/** Close-ups of the coast's people: `node out/coastsheet.mjs <foe> [blow,blow]` → out/sheet-<foe>.png. The six with rings are drawn in them. */
import { createCanvas, pictures, seed } from './env';
import * as fs from 'node:fs';
import { World } from '../src/world';
import { input } from '../src/core/input';
import '../src/skills';
import { buildCoast } from '../src/level/coast';
import { outfit } from '../src/character/warrior';
import { TILE } from '../src/physics/tilemap';

await pictures(); outfit.head = 'wanderer'; seed(4);
const foe = process.argv[2], only = process.argv[3]?.split(','), BIG: Record<string, [number, number, number, number]> = { chekavar: [170, 110, 3.4, -80], tandel: [190, 130, 3, -80], rakhandar: [210, 130, 2.9, -90], karkata: [250, 150, 2.4, -100], kalinga: [290, 180, 2.1, -120], makara: [330, 190, 1.85, -130] };
const [VW, VH, Z, GAP] = BIG[foe] ?? [132, 90, 4.4, -90]; const shots: any[] = [];
const w: any = new World(buildCoast()), p = w.player, co = w.works; let e: any;
const step = (n = 1) => { for (let i = 0; i < n; i++) { input.poll(); if (w.step()) input.tick(); w.time.update(1 / 60); } };
const until = (f: () => unknown, max = 900) => { let k = 0; while (!f() && k++ < max) step(); if (k >= max) console.log('  never:', foe, String(f).slice(0, 80), e?.state, e?.t); };
const snap = (label: string, dx = 0) => {
  const cv = createCanvas(VW * Z, VH * Z), c = cv.getContext('2d') as any; w.camera.viewW = VW; w.camera.viewH = VH; w.camera.x = e.cx + dx; w.camera.y = (e.floorAt ?? e.feetY) - VH / 2 + 12; if (w.camera.y < e.y) w.camera.y = Math.min(w.camera.y, e.y + VH / 2 - 8);
  c.setTransform(Z, 0, 0, Z, 0, 0); w.back.drawBack(c, w.camera, VW, VH, 1 / 60); w.draw(c, 1); c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = 'rgba(0,0,0,0.6)'; c.fillRect(0, 0, 190, 24); c.fillStyle = '#fff'; c.font = '17px sans-serif'; c.fillText(label, 6, 17); shots.push(cv);
  w.camera.viewW = 640; w.camera.viewH = 360;
};
if (BIG[foe]) {
  const T = co.trials.find((q: any) => q.def.who.toLowerCase() === foe), D = T.def; w.enemies = w.enemies.filter((q: any) => q === T.boss || co.trials.some((t: any) => t.boss === q)); e = T.boss; const mid = (D.x0 + D.x1) / 2;
  p.place(D.from === 'left' ? D.x0 + 40 : D.x1 - 40, D.floor); if (D.fog) { T.state = 'pass'; T.t = 50; T.x = p.x; } else { input.setTouch(D.from === 'left' ? 'right' : 'left', true); until(() => T.on, 300); input.releaseAllTouch(); }
  step(60); if (!T.on) console.log('  the ring never began', T.state);
  const calm = () => { p.hp = 9999; p.iframes = 999; e.cd = 999; };
  const face = () => { until(() => e.state === 'stance' || e.state === 'idle', 500); e.x = mid - e.w / 2; e.vx = 0; e.facing = -1; p.setState('normal'); p.vx = p.vy = 0; p.place(mid + GAP, D.floor); p.facing = 1; calm(); step(10); calm(); };
  const show = (tag: string) => { face(); snap('stance ' + tag); for (const n of Object.keys(e.book)) { if (only && !only.includes(n)) continue; face(); (e.start ? e.start([n]) : e.act([n], w)); e.hold = 0; const b = e.book[n]; for (const f of [Math.max(4, b.hit - 34), b.hit - 12, b.hit, Math.min(b.hit + 12, b.end - 2)]) { for (let k = 0; k < 200 && e.state === 'blow' && e.t < f; k++) { step(); calm(); } snap(`${n} ${f}/${b.hit} ${e.state === 'blow' ? '' : e.state}`, GAP * 0.3); } } };
  if (only?.[0] === 'turn') { face(); snap('faces left'); p.place(e.cx - GAP, D.floor); for (let i = 0; i < 9; i++) { step(4); calm(); snap(`${e.state} ${e.t} yaw ${(e.yaw ?? 0).toFixed(2)}`); } }
  show('1');
  if (!only) { face(); e.onParried(w); step(16); snap('deflected ' + e.state); until(() => e.state === 'stance'); e.cd = 999; e.postureBreak(w); step(50); snap('broken'); for (const s of ['dig', 'cast', 'dive', 'scrape']) if (process.env.S?.includes(s)) { face(); e.setState(s); for (const f of [10, 26, 44, 62, 90, 120, 150]) { until(() => e.t >= f || e.state !== s, 60); step(6); snap(`${s}: ${e.state} ${e.t}`); } } }
  if (e.marks > 1 || e.lives > 1) { until(() => e.state === 'stance' || e.state === 'broken', 500); e.deathblow(w); step(16); snap('rise 16'); step(24); snap('rise 40'); step(24); snap('rise 64'); until(() => e.state === 'stance', 400); step(60); show('2'); }
  if (!only) { until(() => e.state === 'stance', 500); e.deathblow(w); step(20); snap('falls 20'); step(50); snap('falls 70'); }
} else {
  const at = w.enemies.find((q: any) => q.constructor.name.toLowerCase().replace(/^_|\d+$/g, '') === foe); if (!at) throw new Error('no such foe'); e = at; w.enemies = [e]; const X = e.cx, Y = e.feetY, F = foe === 'udan' ? 34 * TILE : foe === 'chhatri' ? 25 * TILE : Y; snap('idle'); step(20); snap('idle +20');
  let last = ''; for (let i = 0; i < 1500 && shots.length < 24; i++) { p.hp = 9999; p.iframes = 999; if (i % 200 === 0) { p.setState('normal'); p.place(X + (foe === 'udan' ? -70 : (i % 400 ? -120 : -60)), foe === 'udan' ? Y - 100 : F); } if (foe === 'chhatri') { p.vx = p.vy = 0; p.place(e.cx - 46, e.feetY + 26); if (i % 13 === 0) snap(`gather ${e.gather} bolt ${e.bolt} spent ${e.spent}`); } step(); const s = `${e.state}${e.gather ? 'g' : e.bolt ? 'b' : ''}`; if ((s !== last && i > 3) || (s === 'blow' || s === 'cast' || s === 'spin' || s === 'hop' || s === 'awakeg') && i % 14 === 0) { step(3); snap(`${s} ${e.t}`); } last = s; }
  e.onParried?.(w); step(12); snap('deflected ' + e.state); w.addHitbox({ ...e.hurtbox(), team: 'player', owner: p, hitSet: new Set(), damage: 13, kbx: 200, kby: 0, hitstop: 0, shake: 0, kind: 'slash', chakra: 0, srcX: p.cx }); w.enemies.forEach((q: any) => q.receiveHit(w.hitboxes.at(-1), w)); step(5); snap('cut ' + e.state); e.hp = 1; e.receiveHit({ ...e.hurtbox(), team: 'player', owner: p, hitSet: new Set(), damage: 50, kbx: 200, kby: -100, hitstop: 0, shake: 0, kind: 'slash', chakra: 0, srcX: p.cx }, w); step(10); snap('killed');
}
const C = 5, sh = createCanvas(VW * Z * C, VH * Z * Math.ceil(shots.length / C)), g = sh.getContext('2d'); shots.forEach((cv, i) => g.drawImage(cv, (i % C) * VW * Z, Math.floor(i / C) * VH * Z)); fs.writeFileSync(`out/sheet-${foe}.png`, sh.toBuffer('image/png')); console.log(foe, shots.length, 'pictures', sh.width, sh.height); process.exit(0);
