/**
 * The four champions of the battlefield: `bash cine/run.sh duels scene <who>` watches his entrance and tries its rules;
 * `bot <who> <master|good|first> <seeds>` fights him with the hero's own buttons (the measure in DESIGN.md);
 * `close <who>` draws him close up in every state; `film <who>` draws his entrance as a strip.
 */
import { createCanvas, pictures, seed } from './env';
import * as fs from 'node:fs';
import { World } from '../src/world';
import { input } from '../src/core/input';
import '../src/skills';
import { buildField } from '../src/level/field';
import { Duelist } from './duelist';
import { drawHud } from '../src/ui/hud';
import { outfit } from '../src/character/warrior';
import { TILE } from '../src/physics/tilemap';

const what = process.argv[2] ?? 'scene', who = process.argv[3] ?? 'mahagada', BEAT: Record<string, number> = { mahagada: 1, pattadhar: 3, gajraj: 5, senapati: 7 };
await pictures(); outfit.head = 'wanderer';
let bad = 0; const MAX = 100;
const ok = (v: unknown, s: string, more: unknown = '') => { console.log(v ? '  ok     ' : '  FAILED ', s, v ? '' : more); if (!v) bad++; };
let w: any, p: any, b: any, e: any;
const set = (a: string, on: boolean) => input.setTouch(a as never, on);
const step = (n = 1) => { for (let i = 0; i < n; i++) { input.poll(); if (w.step()) input.tick(); w.time.update(1 / 60); } };
/** stand him before that champion's ring, everything before it won */
const reach = (s = 5) => { seed(s); input.releaseAllTouch(); w = new World(buildField()); p = w.player; b = w.battle; w.camera.viewW = 640; w.camera.viewH = 360; const n = BEAT[who]; b.at = n; const f = [...b.def.beats.slice(0, n)].reverse().find((q: any) => q.fire !== undefined)?.fire; if (f !== undefined) w.checkpoint = w.shrines[f].seat; b.muster(); e = b.champion; const x = who === 'gajraj' ? 172 * TILE : w.checkpoint.x; p.place(x, b.ground(x)); w.camera.snap(p.cx, p.cy); };
const until = (f: () => unknown, max = 1200) => { let k = 0; while (!f() && k++ < max) step(); return k <= max; };
const go = () => { const d = b.def.beats[BEAT[who]], start = Math.max(d.go, d.boss.x0 + 5) * TILE + 6; let k = 0; set('right', true); until(() => { set('jump', Math.abs(p.vx) < 12 && k++ % 24 > 10); return (p.cx >= start || who === 'gajraj') && b.on; }); set('right', false); set('jump', false); };

const duel = (level: string, s: number) => {
  reach(s); go(); step(24); set('dash', true); until(() => !b.scene, 200); set('dash', false); step(2);
  if (process.env.VIT) e.vitalityMult *= Number(process.env.VIT); if (process.env.POST) e.postureMax *= Number(process.env.POST); if (process.env.REGEN) e.postureRegen *= Number(process.env.REGEN);
  const bot = new Duelist(level); let hurt = 0, f = 0, breaks = 0, brk = false; const from: Record<string, number> = {};
  for (; f < 60 * 240 && !e.beaten && p.state !== 'dead'; f++) {
    bot.press(p, e); const { gap, plan, was } = bot;
    const hp = p.hp, st = `${e.state}${e.string ? ':' + e.string[e.idx] : ''}`; step(); if (p.hp < hp) { hurt += hp - p.hp; if (process.env.HITS) console.log((f / 60).toFixed(1), st, 'e.t', e.t, 'gap', gap | 0, 'plan', plan, 'in', was, 'p', p.state, 'was onGround', p.onGround, 'facing', hp - p.hp); from[st] = (from[st] ?? 0) + (hp - p.hp); }
    if ((e.state === 'broken') !== brk) { brk = !brk; if (brk) breaks++; }
    if (![p.x, e.x, e.posture, e.hp].every(Number.isFinite)) { ok(false, 'a number went wrong'); break; }
    if (e.cx < b.arena?.x0 || e.cx > b.arena?.x1) { ok(false, 'he left the ring', e.cx / TILE); break; }
    if (process.env.TRACE && f % 30 === 0) console.log((f / 60).toFixed(1), st, e.t, 'gap', gap | 0, p.state, 'hp', p.hp | 0, 'his', e.hp | 0, 'post', e.posture | 0, plan, was);
  }
  input.releaseAllTouch();
  return { win: e.beaten, time: f / 60, flasks: bot.flasks, hurt, breaks, from, left: e.posture };
};

if (what === 'bot') {
  for (const level of (process.argv[4] ?? 'master,good,first').split(',')) {
    const seeds = Number(process.argv[5] ?? 6), out = Array.from({ length: seeds }, (_, i) => duel(level, i * 7 + 3)), won = out.filter((o) => o.win), avg = (l: number[]) => (l.length ? l.reduce((a, q) => a + q, 0) / l.length : NaN), from: Record<string, number> = {};
    for (const o of out) for (const [q, v] of Object.entries(o.from)) from[q] = (from[q] ?? 0) + v / seeds;
    console.log(`${who} ${level}: wins ${won.length}/${seeds}, ${avg(won.map((o) => o.time)).toFixed(0)}s, flasks ${avg(out.map((o) => o.flasks)).toFixed(1)}, hurt ${avg(out.map((o) => o.hurt)).toFixed(0)}, breaks ${avg(out.map((o) => o.breaks)).toFixed(1)}  from ${Object.entries(from).sort((a, q) => q[1] - a[1]).slice(0, 5).map(([q, v]) => `${q} ${v.toFixed(0)}`).join(', ')}`);
  }
} else if (what === 'scene') {
  reach(); step(20); const van = [...b.van], lands: number[] = []; ok(van.length === 3, 'three of his men are ahead', van.length);
  const spot = p.cx; if (who !== 'gajraj') { step(60); ok(Math.abs(p.cx - spot) < 4 && !b.on, 'nothing happens before he goes'); }
  go(); ok(b.scene, 'the champion comes in'); let f = 0, down = 0, worst = 0; const hp = p.hp;
  set('attack', true); while (b.scene && f++ < 900) { if (f % 5 === 0) set('attack', f % 10 < 5); step(); const d = van.filter((q) => q.dead).length; if (d > down) { lands.push(f); down = d; } worst = Math.max(worst, Math.abs(e.cx / TILE - b.def.beats[b.at].boss.post)); } input.releaseAllTouch();
  ok(down === 3, `all three are thrown, at frames ${lands}`, [down, f]); ok(f < 520, `in ${(f / 60).toFixed(1)}s`); ok(p.hp === hp && p.state === 'normal', 'the hero is only watching', p.state); console.log('    furthest from his post', worst.toFixed(1), 'cols; ends at', (e.cx / TILE).toFixed(1), 'hero', (p.cx / TILE).toFixed(1));
  ok(b.duel && b.arena.shut, 'the ring is shut'); step(320); ok(w.allies.length === 0, 'none of his men are in it', w.allies.length); const { x0, x1 } = b.def.beats[b.at].boss, inside = () => w.enemies.filter((q: any) => !q.dead && (q.order === null || (q.cx > x0 * TILE && q.cx < x1 * TILE))); ok(inside().length === 1, 'and one enemy', inside().map((q: any) => q.name));
  let lo = 1e9, hi = 0; for (const d of ['left', 'right']) { set(d, true); for (let i = 0; i < 420; i++) { p.hp = MAX; set('jump', i % 30 < 12); set('dash', i % 50 < 4); step(); lo = Math.min(lo, p.x); hi = Math.max(hi, p.x + p.w); } set(d, false); } input.releaseAllTouch();
  ok(lo >= x0 * TILE && hi <= x1 * TILE, 'he cannot leave the ring', [lo / TILE, hi / TILE]); ok(w.camera.x - 320 >= x0 * TILE - 2 && w.camera.x + 320 <= x1 * TILE + 2, 'nor can the picture', w.camera.x / TILE);
  p.hp = 1; w.respawn(); step(20); ok(b.at === BEAT[who] && !b.duel, 'after a fall he is back before the ring', b.at); go(); ok(!b.scene && b.arena, 'and this time it starts at once'); step(60); ok(b.arena.shut && b.champion.engaged, 'the ring shuts again');
  const c = b.champion, dead0 = w.tally?.foes; for (let i = 0; i < c.lives; i++) { until(() => c.grounded && c.state !== 'rise', 200); c.deathblow(w); step(110); p.hp = MAX; if (i < c.lives - 1) ok(!c.beaten && c.hp === c.maxHp, 'he gets up again'); } ok(c.beaten, 'beaten', c.state); void dead0;
  until(() => !b.duel, 300); step(200); const n = b.at; ok(n === BEAT[who] + 1, 'the way goes on', n); ok(b.won || w.allies.filter((q: any) => !q.dead).length >= 2, 'and his men come back', w.allies.length); ok(!b.arena, 'the fires are out');
  // passed over
  reach(); go(); step(24); set('dash', true); let q = 0; while (b.scene && q++ < 100) step(); set('dash', false); ok(q < 45, 'holding dash passes over it', q); step(5); ok(b.arena.shut && !b.champion.invuln && Math.abs(b.champion.cx / TILE - b.def.beats[b.at].boss.post) < 6, 'and he stands ready', b.champion.cx / TILE); ok(inside().length === 1, 'alone');
} else if (what === 'film') { // the entrance, every so many frames
  const Z = 1, vw = 640, vh = 360, every = Number(process.argv[4] ?? 24), C = 3; reach(); go(); const cvs: any[] = []; let f = 0;
  const shot = () => { const cv = createCanvas(vw * Z, vh * Z), c = cv.getContext('2d') as any; c.setTransform(Z, 0, 0, Z, 0, 0); c.save(); w.camera.close(c, 1); w.back.drawBack(c, w.camera, vw, vh, 1 / 60); w.draw(c, 1); c.restore(); drawHud(c, w, vw, vh); c.fillStyle = '#fff'; c.fillText(String(f), 6, 354); cvs.push(cv); };
  while (b.scene && f < 700) { if (f % every === 0) shot(); step(); f++; } step(30); shot();
  const sh = createCanvas(vw * C, vh * Math.ceil(cvs.length / C)), g = sh.getContext('2d'); cvs.forEach((cv, i) => g.drawImage(cv, (i % C) * vw, Math.floor(i / C) * vh)); fs.writeFileSync(`out/film-${who}.png`, sh.toBuffer('image/png'));
} else { // close-ups
  const big = who === 'gajraj', Z = big ? 2.3 : 4.4, VW = big ? 330 : 172, VH = big ? 210 : 122, C = 4, shots: any[] = [];
  const snap = (label: string, dx = 0) => { const cv = createCanvas(VW * Z, VH * Z), c = cv.getContext('2d') as any; w.camera.viewW = VW; w.camera.viewH = VH; w.camera.x = e.cx + dx; w.camera.y = e.feetY - VH / 2 + 14; c.setTransform(Z, 0, 0, Z, 0, 0); w.back.drawBack(c, w.camera, VW, VH, 1 / 60); const fx = w.fx; w.draw(c, 1); w.fx = fx; c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = 'rgba(0,0,0,0.6)'; c.fillRect(0, 0, 200, 26); c.fillStyle = '#fff'; c.font = '18px sans-serif'; c.fillText(label, 8, 19); shots.push(cv); w.camera.viewW = 640; w.camera.viewH = 360; };
  reach(); go(); step(24); set('dash', true); until(() => !b.scene, 200); set('dash', false); p.hp = 9999;
  const play = (blow: string[], frames: number[], dx = 0) => { e.setState('stance'); e.vx = 0; const at = e.cx - 120; p.place(Math.max(b.arena.x0 + 30, at), e.feetY); p.facing = 1; e.facing = -1; e.cd = 999; step(12); e.cd = 999; e.start ? e.start(blow) : e.act(blow); const n0 = e.hold; e.hold = 0; void n0; for (const f of frames) { until(() => e.t >= f || e.state !== 'blow', 300); p.hp = 9999; snap(`${blow.join('+')} ${f} ${e.state === 'blow' ? '' : e.state}`, dx); } until(() => e.state === 'stance', 400); };
  const PLAY: Record<string, () => void> = {
    mahagada: () => { e.cd = 999; step(30); snap('stance'); play(['smash'], [20, 40, 58, 66]); play(['swing'], [30, 50, 56]); play(['leap'], [30, 50, 68, 100]); },
    pattadhar: () => { e.cd = 999; step(30); snap('stance'); play(['right', 'left'], [14, 32, 38, 42]); play(['both'], [24, 38, 44, 60]); play(['lunge'], [30, 42, 50, 70]); play(['wheel'], [20, 40, 45, 50, 56, 60, 125, 150]); },
    gajraj: () => { e.cd = 999; step(30); snap('stance'); play(['gore'], [24, 38, 48, 56], -24); play(['lash'], [30, 44, 54, 62], -24); play(['stomp'], [32, 55, 66, 80], -24); },
    senapati: () => { e.cd = 999; step(30); snap('stance'); play(['side'], [30, 60, 66]); play(['cleave'], [40, 60, 72]); play(['mow'], [24, 44, 54, 62]); },
  };
  PLAY[who]();
  p.place(b.arena.x0 + 60, e.feetY); e.cd = 999; for (let i = 0; i < 40; i++) { step(); e.cd = 999; } snap('walks'); step(9); snap('walks +9'); step(9); snap('walks +18');
  if (big) { e.setState('paw'); step(20); snap('trumpets'); step(18); snap('paws'); until(() => e.state === 'charge'); step(16); snap('charges'); step(6); snap('charges +6'); }
  until(() => e.state === 'stance', 500); e.cd = 999; e.onParried(w); step(16); snap('deflected ' + e.state); e.setState('stance'); e.postureBreak(w); step(50); snap('broken');
  if (who === 'senapati') { e.deathblow(w); step(20); snap('rise 20'); step(34); snap('rise 54'); step(30); e.setState('call'); step(30); snap('call 30'); step(24); snap('call 54'); }
  if (big) { e.deathblow(w); step(20); snap('freed 20', 40); step(30); snap('freed 50', 40); step(60); snap('freed 110'); step(60); snap('walks away'); }
  const sh = createCanvas(VW * Z * C, VH * Z * Math.ceil(shots.length / C)), g = sh.getContext('2d'); shots.forEach((cv, i) => g.drawImage(cv, (i % C) * VW * Z, Math.floor(i / C) * VH * Z)); fs.writeFileSync(`out/close-${who}.png`, sh.toBuffer('image/png'));
}
console.log(bad ? `${bad} BAD` : 'ALL OK'); process.exit(bad ? 1 : 0);
