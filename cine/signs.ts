/**
 * The three danger signs, and the answers to them on the coast.
 *   bash cine/run.sh signs sheet                 the signs, large and as they are in the game → out/signs.png
 *   bash cine/run.sh signs strip <who>           his thrust, drawn back, out, and under Veer's foot → out/thrust-<who>.png
 *   bash cine/run.sh signs check                 every perilous blow of the coast: its answer works, and standing still does not
 */
import { createCanvas, pictures, seed } from './env';
import * as fs from 'node:fs';
import { World } from '../src/world';
import { input } from '../src/core/input';
import '../src/skills';
import { buildJungle } from '../src/level/jungle';
import { outfit } from '../src/character/warrior';
import { drawDangerSign, drawPerilLegend, perilGlyph } from '../src/ui/perilCue';

await pictures(); outfit.head = 'wanderer';
const LIST: [string, string, string][] = [['chekavar', 'dart', 'thrust'], ['karkata', 'lance', 'thrust'], ['karkata', 'squat', 'grab'], ['tandel', 'ram', 'thrust'], ['tandel', 'seize', 'grab'], ['kalinga', 'dart', 'thrust'], ['kalinga', 'wring', 'grab'], ['rakhandar', 'thrust', 'thrust'], ['rakhandar', 'breath', 'grab'], ['makara', 'spear', 'thrust'], ['makara', 'gulp', 'grab']];
let w: any, p: any, e: any, F = 0;
const set = (a: string, on: boolean) => input.setTouch(a as never, on);
const step = () => { input.poll(); if (w.step()) input.tick(); w.time.update(1 / 60); };
const meet = (who: string, gap: number) => {
  seed(3); input.releaseAllTouch(); w = new World(buildJungle()); p = w.player; const Y = w.level.yard, x = Y.cx; F = Y.floorY; p.place(x - 150, F); for (let i = 0; i < 5; i++) step();
  w.spawnFoe(who); for (let i = 0; i < 400 && !w.enemies.length; i++) step(); e = w.enemies[0]; w.enemies = [e];
  for (let i = 0; i < 500 && e.state !== e.recoverState(); i++) { p.hp = 100; p.iframes = 99; e.cd = 999; p.place(e.cx - 130, F); step(); }
  e.x = x - e.w / 2; e.px = e.x; e.facing = -1; e.cd = 999; p.setState('normal'); p.vx = p.vy = 0; for (let i = 0; i < 12; i++) { e.cd = 999; e.facing = -1; p.place(x - gap, F); p.facing = 1; step(); } p.iframes = 0;
};
/** dash at frame `at` (-1 = never) towards him (1) or away (-1) */
const answer = (who: string, n: string, gap: number, at: number, dir: number, each?: (t: number) => void) => {
  meet(who, gap); e.act([n], w); e.hold = 0; let hurt = -1, stamped = -1; const H = 100, hp = p.hp, was = e.posture; let post = 0;
  for (let t = 0; t < H; t++) { const on = at >= 0 && t >= at && t < at + 3; set('dash', on); set('right', on && dir > 0); set('left', at >= 0 && t >= at && dir < 0); step(); if (p.hp < hp && hurt < 0) hurt = t; if (p.state === 'mikiri' && stamped < 0) stamped = t; post = Math.max(post, e.posture - was); each?.(t); }
  input.releaseAllTouch(); return { hurt, stamped, post: Math.round((post / e.postureMax) * 100) };
};
const shot = (VW: number, VH: number, Z: number, cx: number, cy: number) => {
  const cv = createCanvas(VW * Z, VH * Z), c = cv.getContext('2d') as any; w.camera.viewW = VW; w.camera.viewH = VH; const x = w.camera.x, y = w.camera.y; w.camera.x = cx; w.camera.y = cy; c.setTransform(Z, 0, 0, Z, 0, 0); (w.stage ?? w.back)?.drawBack(c, w.camera, VW, VH, 1 / 60); w.draw(c, 1); w.camera.x = x; w.camera.y = y;
  c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = 'rgba(0,0,0,0.6)'; c.fillRect(0, 0, 210, 22); c.fillStyle = '#fff'; c.font = '15px sans-serif'; c.fillText(`${e.t} ${e.state} | ${p.state} ${p.t}`, 6, 16); return cv;
};
const sheet = (cv: any[], C: number, out: string) => { const W = cv[0].width, H = cv[0].height, s = createCanvas(W * C, H * Math.ceil(cv.length / C)), g = s.getContext('2d'); cv.forEach((q, i) => g.drawImage(q, (i % C) * W, Math.floor(i / C) * H)); fs.writeFileSync(out, s.toBuffer('image/png')); };

if (process.argv[2] === 'sheet') {
  const s = createCanvas(1320, 640), g = s.getContext('2d') as any; g.fillStyle = '#8fae93'; g.fillRect(0, 0, 1320, 640); g.fillStyle = '#2b3a44'; g.fillRect(660, 0, 660, 640);
  for (const side of [0, 660]) (['thrust', 'sweep', 'grab'] as const).forEach((k, i) => { [0, 0.3, 1].forEach((q, j) => { g.save(); g.translate(side + 90 + j * 150, 100 + i * 190); perilGlyph(g, k, 90, -1, q); g.restore(); }); g.save(); g.translate(side + 560, 100 + i * 190); g.scale(2, 2); drawDangerSign(g, 0, 0, k, 16, 52, -1); g.restore(); });
  g.save(); g.translate(660, 600); g.scale(2, 2); g.fillStyle = 'rgba(14,12,11,0.8)'; g.fillRect(-330, -14, 660, 28); drawPerilLegend(g, 0, 0); g.restore();
  fs.writeFileSync('out/signs.png', s.toBuffer('image/png'));
}
if (process.argv[2] === 'strip') {
  const who = process.argv[3], n = process.argv[4] ?? LIST.find(([q, , k]) => q === who && k === 'thrust')![1], cv: any[] = [], take = () => cv.push(shot(320, 190, 1.7, e.cx - 50, F - 66));
  answer(who, n, 130, -1, 0, (t) => { p.hp = 100; if ([5, 16, 34, 44, 50, 55].includes(t)) take(); });
  if (n !== 'squat') answer(who, n, 130, 40, 1, () => { if (p.state === 'mikiri' && [2, 7, 9, 14, 22, 32].includes(p.t)) take(); }); else answer(who, n, 40, 30, -1, (t) => { if ([26, 34, 42, 50, 54, 60].includes(t)) take(); });
  sheet(cv, 3, `out/thrust-${who}.png`); console.log(who, n, cv.length);
}
if (process.argv[2] === 'dbg') { const [, , , who, n, g, at] = process.argv; console.log(answer(who, n, +g, +at, -1, (t) => { if (t % 6 === 0) console.log(t, p.state, 'gap', Math.round(e.cx - p.cx), e.state, e.t, e.perilousT, 'hp', p.hp); })); }
if (process.argv[2] === 'check') {
  let bad = 0;
  for (const [who, n, k] of LIST.filter(([q]) => !process.argv[3] || q === process.argv[3])) {
    meet(who, 100); e.act([n], w); e.hold = 0; for (let i = 0; i < 3; i++) step(); const H = e.perilHit, kind = e.perilous, near = k === 'grab' ? [24, 50, 70] : [8, 80, 110, 140];
    const still = near.map((g) => answer(who, n, g, -1, 0)), AT = k === 'thrust' ? [H - 30, H - 20, H - 12, H - 6] : [6, 14, H - 14, H - 6]; /* (a breath lasts: leave when the sign says so) */ const row: string[] = []; let good = 0, all = 0, post = 0;
    for (const g of near) { let r = ''; for (const at of AT) { const a = answer(who, n, g, at, k === 'thrust' ? 1 : -1), ok = k === 'thrust' ? a.stamped >= 0 && a.hurt < 0 : a.hurt < 0; all++; if (ok) good++; post = Math.max(post, a.post); r += ok ? (k === 'thrust' ? 'S' : 'o') : a.hurt >= 0 ? 'x' : '.'; } row.push(`${g}:${r}`); }
    const ok = kind === k && still.filter((a) => a.hurt >= 0).length >= 2 && (k === 'thrust' ? good >= all * 0.9 : row.every((r) => r.split(':')[1][0] === 'o' || r.split(':')[1].includes('oo'))); if (!ok) bad++;
    console.log(`${ok ? 'ok    ' : 'FAILED'} ${who} ${n} (${kind}): answered ${good}/${all}${k === 'thrust' ? `, posture ${post}%` : ''}; standing still hurt ${still.filter((a) => a.hurt >= 0).length}/${near.length} | ${row.join(' ')}`);
  }
  console.log(bad ? `${bad} FAILED` : 'ALL OK'); process.exitCode = bad ? 1 : 0;
}
process.exit(process.exitCode ?? 0);
