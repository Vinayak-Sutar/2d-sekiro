/**
 * The battlefield: `bash cine/run.sh fieldcheck fight [seed]` fights the whole of it with the hero's own buttons;
 * `idle` stands still in it; `rules` tries its parts one by one; `walk` runs the ground end to end; `cost`; `views [x,x..]` draws it.
 */
import { createCanvas, pictures, seed } from './env';
import * as fs from 'node:fs';
import { World } from '../src/world';
import { input } from '../src/core/input';
import '../src/skills';
import { buildField } from '../src/level/field';
import { buildCastle } from '../src/level/castle';
import { Duelist } from './duelist';
import { drawHud } from '../src/ui/hud';
import { outfit } from '../src/character/warrior';
import { TILE } from '../src/physics/tilemap';

const what = process.argv[2] ?? 'fight', F = 13 * TILE;
await pictures(); outfit.head = 'wanderer';
let bad = 0;
const ok = (v: unknown, s: string, more: unknown = '') => { console.log(v ? '  ok     ' : '  FAILED ', s, v ? '' : more); if (!v) bad++; };
let w: any, p: any, b: any;
const fresh = (s = 5) => { seed(s); input.releaseAllTouch(); w = new World(buildField()); p = w.player; b = w.battle; w.camera.viewW = 640; w.camera.viewH = 360; };
const set = (a: string, on: boolean) => input.setTouch(a as never, on);
const step = (n = 1) => { for (let i = 0; i < n; i++) { input.poll(); if (w.step()) input.tick(); w.time.update(1 / 60); } };
const until = (f: () => unknown, max = 1200) => { let k = 0; while (!f() && k++ < max) step(); return k <= max; };
const alive = (l: any[]) => l.filter((e) => !e.dead).length;
/** jump to a stretch as if the ones before were won */
const reach = (n: number) => { fresh(); b.at = n; const f = [...b.def.beats.slice(0, n)].reverse().find((q: any) => q.fire !== undefined)?.fire; if (f !== undefined) w.checkpoint = w.shrines[f].seat; b.muster(); p.place(w.checkpoint.x, F); w.camera.snap(p.cx, p.cy); };

/** A plain fighter: goes for the nearest foe, cuts, and guards when a blow is about to land. */
const bot = (() => { let j = 0, held = 0, hop = 0; return (skill: number) => {
  const foes = w.enemies.filter((e: any) => !e.dead && e.order === null && Math.abs(e.cy - p.cy) < 70), near = foes.sort((a: any, c: any) => Math.abs(a.cx - p.cx) - Math.abs(c.cx - p.cx))[0];
  const d = near ? near.cx - p.cx : 999, sweep = foes.some((e: any) => { const t = e.threat?.(); return t && t.answer === 'jump' && t.in === 10; }), danger = foes.some((e: any) => { const t = e.threat?.(); return t && t.answer === 'deflect' && t.in <= 4; }) || foes.some((e: any) => !e.threat && e.mark === null && e.toHit >= 0 && e.toHit <= 5 && Math.abs(e.cx - p.cx) < 110);
  set('left', false); set('right', false); set('attack', false); if (sweep) hop = 16; set('jump', hop-- > 0);
  if (held > 0) { if (--held === 0) set('parry', false); return; }
  if (danger && near && Math.random() < skill) { if (Math.sign(d) !== p.facing) p.facing = Math.sign(d); set('parry', true); held = 6; return; }
  if (near && Math.abs(d) < (near.w > 60 ? 98 : 52)) { if (Math.sign(d) !== p.facing) set(d > 0 ? 'right' : 'left', true); else if (w.frame % 14 < 3) set('attack', true); return; }
  const back = b.beat?.ram && b.on && b.ram && p.cx > b.ram.x + 90 && !(near && Math.abs(d) < 160), go = back ? -1 : near && Math.abs(d) < 330 ? Math.sign(d) : b.won ? 0 : b.beat?.ram && b.on && p.cx > b.ram.x + 40 ? 0 : 1;
  if (go) set(go > 0 ? 'right' : 'left', true);
  j = go && Math.abs(p.vx) < 12 && p.onGround ? j + 1 : 0; if (j > 4) { hop = 14; j = -20; }
}; })();

const fight = (s: number, say: boolean) => {
  fresh(s); let hurt = 0, deaths = 0, lostA = 0, lostF = 0, most = 0, onHim = 0, last = -1, at0 = 0; const seen = new Set<any>(), log: string[] = [];
  let f = 0, one: Duelist | null = null; for (; f < 60 * 60 * 9 && !(b.won && b.t > 240); f++) {
    if (b.at * 2 + +b.on !== last) { last = b.at * 2 + +b.on; log.push(`${(f / 60).toFixed(0)}s:${b.at}${b.on ? 'on' : ''}@${(p.cx / TILE) | 0}`); at0 = f; }
    if (f - at0 > 60 * 150) { log.push(`STUCK beat ${b.at} on ${b.on} wave ${b.wave} men ${b.men.size} hero ${(p.cx / TILE).toFixed(1)} ${p.state} ram ${b.ram && (b.ram.x / TILE).toFixed(1)} blows ${b.ram?.blows} foes ${w.enemies.filter((e: any) => !e.dead).map((e: any) => `${e.name}@${(e.cx / TILE).toFixed(0)}:${e.state}:${e.order === null ? '' : 'waits'}`).join(' ')}`); break; }
    const hp = p.hp; if (b.duel && !b.scene) { if (!one) for (const a of ['left', 'right', 'jump', 'attack', 'parry']) set(a, false); (one ??= new Duelist('good')).press(p, b.champion ?? w.enemies[0]); } else { if (one) { one = null; input.releaseAllTouch(); } if (p.state !== 'dead') bot(0.75); } step(); if (p.hp < hp) hurt += hp - p.hp; if (p.state === 'dead' && !seen.has('d' + deaths)) { if (p.t === 1 || p.hp <= 0) { deaths++; seen.add('d' + (deaths - 1)); } } else if (p.state !== 'dead') seen.clear();
    for (const e of w.allies) if (e.dead && !seenA.has(e)) { seenA.add(e); lostA++; } for (const e of w.enemies) if (e.dead && !seenA.has(e)) { seenA.add(e); lostF++; if (!e.credit) byOthers++; }
    most = Math.max(most, w.enemies.filter((e: any) => !e.dead && Math.abs(e.cx - p.cx) < 340).length + alive(w.allies)); onHim = Math.max(onHim, w.enemies.filter((e: any) => !e.dead && e.state === 'blow' && e.mark === null && Math.abs(e.cx - p.cx) < 140).length);
    if (![p.x, p.y, w.camera.x, ...w.enemies.map((e: any) => e.x), ...w.allies.map((e: any) => e.x)].every(Number.isFinite)) { ok(false, 'a number went wrong', f); break; }
    const low = [...w.enemies, ...w.allies].find((e: any) => e.feetY > 15 * TILE + 2); if (low) { ok(false, 'someone fell through the ground', [low.name, low.cx / TILE]); break; }
  }
  input.releaseAllTouch();
  if (say) console.log(log.join('  '));
  ok(b.won, `won the field (seed ${s}) in ${(f / 60).toFixed(0)}s: hurt ${hurt | 0}, deaths ${w.tally.deaths}, his men lost ${lostA}, foes down ${lostF} (${byOthers} by his men), most on screen ${most}, most blows at him at once ${onHim}`, log.slice(-3));
  byOthers = 0; seenA.clear();
};
const seenA = new Set<any>(); let byOthers = 0;

if (what === 'fight') for (const s of (process.argv[3] ?? '1').split(',')) fight(Number(s), true);
else if (what === 'idle') { // he does nothing: the two lines hold each other
  fresh(3); p.place(36.5 * TILE, F); set('right', true); while (p.cx < 45 * TILE) step(); input.releaseAllTouch(); p.hp = 9999;
  let a = 0, clashes = 0, duels = 0; const deadF = new Set(), deadA = new Set(); const meet = b.meet.bind(b); b.meet = (...q: unknown[]) => { clashes++; meet(...q); };
  for (let i = 0; i < 60 * 30; i++) { step(); p.hp = 9999; a = Math.max(a, w.enemies.filter((e: any) => !e.dead && e.mark === null && e.order === null).length); duels = Math.max(duels, w.enemies.filter((e: any) => !e.dead && e.mark).length); for (const e of w.enemies) if (e.dead) deadF.add(e); for (const e of w.allies) if (e.dead) deadA.add(e); }
  ok(clashes > 8, `soldiers strike each other (${clashes} blows in 30 s)`); ok(duels >= 1, `up to ${duels} foes were busy with his men`); ok(a <= 5, `at most ${a} came for him`); console.log('fell without him: foes', deadF.size, ' his men', deadA.size);
  ok(p.state !== 'dead' && p.chakra >= 0, 'nothing of theirs is felt by him');
} else if (what === 'rules') {
  fresh(); step(120); ok(b.at === 0 && !b.on && w.allies.every((e: any) => !e.mark), 'they wait in the camp'); ok(w.allies.length === 3, 'two men and the flag', w.allies.length);
  const line = w.enemies.map((e: any) => e.cx); step(120); ok(w.enemies.every((e: any, i: number) => Math.abs(e.cx - line[i]) < 14), 'the enemy holds its posts', w.enemies.map((e: any, i: number) => (e.cx - line[i]).toFixed(0)));
  ok(!w.hunted, 'he can rest before it starts');
  // his own sword goes through friends
  const m = w.allies[0]; p.place(m.cx - 24, F); p.facing = 1; const hp0 = m.hp; for (let i = 0; i < 5; i++) { set('attack', true); step(3); set('attack', false); step(14); } ok(m.hp === hp0, 'he cannot hurt his own men');
  // arrows
  const under = (x: number, act: () => void) => { reach(2); w.enemies = []; w.allies = []; b.def.men = 0; b.on = true; b.at = 2; b.men.clear(); b.wave = 0; b.beat.waves = [[], [{ type: 'padati' }]]; p.place(x * TILE, b.ground(x * TILE)); p.hp = 100; w.camera.snap(p.cx, p.cy); let n = 0; b.men.add({ dead: false }); b.men.add({ dead: false }); b.men.add({ dead: false }); while (!b.volley && n++ < 400) step(); act(); n = 0; while (b.volley && n++ < 300) step(); return p.hp; };
  ok(under(107.5, () => {}) < 100, 'standing in the open he is hit', p.hp); const once = 100 - p.hp; ok(once <= 14, `once, for ${once}`);
  ok(under(104.6, () => {}) === 100, 'under a roof he is not', p.hp);
  ok(under(106.9, () => { step(20); set('right', true); step(95); set('right', false); }) === 100, 'running clear, he is not', p.hp);
  ok(under(107.5, () => { step(50); set('parry', true); step(70); set('parry', false); }) > 93, 'behind his guard, hardly', p.hp);
  // the ram
  reach(4); step(30); const x0 = b.ram.x; step(120); ok(b.ram.x === x0, 'the ram waits for him'); p.place(168 * TILE, F); step(20); ok(b.on, 'the stretch begins'); step(200); const x1 = b.ram.x; ok(x1 - x0 < 50, 'it does not pass the enemy', x1 - x0);
  p.hp = 9999; let n = 0; while (!b.rammed && n++ < 60 * 100) { for (const e of w.enemies) if (e.order === null && !e.dead && n % 90 === 0) { e.hp = 0; e.die(w); } p.hp = 9999; if (n % 30 === 0) p.place(b.ram.x + 20, F); step(); } ok(b.rammed && !b.open, `and cracks the gate once the way is clear (${(n / 60) | 0}s)`); step(8); ok(b.at === 5 && w.shrines[3].lit, 'the ground is taken, and its fire lit', b.at);
  ok(until(() => b.scene, 200) && until(() => b.open, 300), 'and something else opens it'); until(() => !b.scene, 600); const beast = b.champion; beast.deathblow(w); until(() => b.at === 6, 300); ok(b.at === 6 && !b.duel, 'when it is beaten the way is free', b.at); step(60);
  set('right', true); let j = 0; while (p.cx < 196 * TILE && j++ < 900) { if (j % 40 === 0) set('jump', true); if (j % 40 === 12) set('jump', false); step(); p.hp = 9999; } input.releaseAllTouch(); ok(p.cx >= 196 * TILE, 'he can walk through', p.cx / TILE);
  // the men on the wall come down off it
  reach(4); p.place(173 * TILE, F); step(10); b.ram.x = 183 * TILE; for (const e of w.enemies) if (e.order === null) e.removed = true; p.hp = 9999; let wallmen: any[] = []; for (let i = 0; i < 400; i++) { step(); p.hp = 9999; for (const e of w.enemies) if (e.feetY < 9 * TILE && e.name !== 'Golandaz' && !wallmen.includes(e)) wallmen.push(e); if (process.env.TRACE && i % 25 === 0 && wallmen[0]) console.log(i, (wallmen[0].cx / TILE).toFixed(2), wallmen[0].feetY, wallmen[0].state, wallmen[0].order, wallmen[0].vx.toFixed(0)); } ok(wallmen.length >= 2 && wallmen.every((e) => e.dead || e.feetY > 12 * TILE), `${wallmen.length} men drop from the wall`, wallmen.map((e) => [(e.cx / TILE).toFixed(1), e.feetY, e.state, e.order]));
  // before that: no way over
  reach(4); p.place(186 * TILE, F); w.enemies = []; let top = 9999; for (let i = 0; i < 900; i++) { set(i % 60 < 40 ? 'right' : 'left', true); set(i % 60 < 40 ? 'left' : 'right', false); set('jump', i % 22 < 12); step(); p.hp = 100; top = Math.min(top, p.cx > 189 * TILE ? -1 : top); } input.releaseAllTouch(); ok(top !== -1, 'the wall cannot be climbed over');
  // dying and rising
  reach(2); p.place(96.8 * TILE, F); step(60); ok(b.on, 'begun'); p.hp = 1; w.respawn(); step(30); ok(!b.on && b.at === 2 && w.allies.length === 3 && Math.abs(p.cx - w.checkpoint.x) < 30, 'he rises where the last ground was won, his men about him', [b.at, w.allies.length]);
  // the end
  reach(7); p.place(242 * TILE, 12 * TILE); step(30); until(() => b.scene, 60); until(() => !b.scene, 600); const chief = b.champion; for (let i = 0; i < 2; i++) { until(() => chief.state !== 'rise', 200); p.hp = 9999; chief.deathblow(w); step(20); } until(() => b.won, 400); ok(b.won, 'it is won when the last of them falls'); step(200); w.respawn(); step(60); ok(alive(w.enemies) === 0 && b.won, 'and stays won');
} else if (what === 'walk') { // the bare ground, end to end, on foot, for him and for his men
  fresh(); b.at = 8; b.won = true; b.muster(); w.enemies = []; b.open = true; b.ram = null; for (let y = 8; y <= 12; y++) for (const x of [188, 189]) w.map.data[y * w.map.w + x] = 0;
  let stuckAt = 0, n = 0, jumps = 0, still = 0; set('right', true); while (p.cx < 264 * TILE && n++ < 60 * 60) { still = Math.abs(p.vx) < 10 && p.onGround ? still + 1 : 0; if (still === 3) { set('jump', true); jumps++; } if (still > 40) { stuckAt = p.cx / TILE; break; } if (n % 20 === 0) set('jump', false); step(); }
  input.releaseAllTouch(); ok(p.cx >= 264 * TILE, `he crosses it in ${(n / 60).toFixed(0)}s with ${jumps} hops`, stuckAt); step(400); ok(w.allies.every((e: any) => Math.abs(e.cx - p.cx) < 330), 'his men have kept up', w.allies.map((e: any) => (e.cx / TILE).toFixed(0)));
  for (const s of w.shrines) ok(w.map.standableAt(s.x, s.y + 2) && !w.map.solidAt(s.x, s.y - 4), `fire at ${(s.x / TILE) | 0} stands on the ground`);
  for (const q of w.level.props) ok(w.map.solidAt(q.x, q.y + 4) && !w.map.solidAt(q.x, q.y - 4) || q.kind === 'roof', `${q.kind} at ${(q.x / TILE).toFixed(0)} stands on the ground`);
} else if (what === 'cost') {
  const time = (go: () => void) => { go(); go(); const t0 = performance.now(); for (let i = 0; i < 12; i++) go(); return ((performance.now() - t0) / 12).toFixed(1); }, cv = createCanvas(1280, 720), c = cv.getContext('2d') as any; c.setTransform(2, 0, 0, 2, 0, 0);
  const go = () => { w.back.drawBack(c, w.camera, 640, 360, 1 / 60); w.draw(c, 1); (cv as any).data(); };
  seed(2); w = new World(buildCastle()); w.camera.viewW = 640; w.camera.viewH = 360; w.camera.snap(38 * TILE, 45 * TILE); console.log('castle            ', time(go), 'ms a frame');
  fresh(); step(30); console.log('field, the camp   ', time(go), 'ms,', w.allies.length, 'men'); p.place(36.5 * TILE, F); set('right', true); while (p.cx < 47 * TILE) { step(); p.hp = 9999; } input.releaseAllTouch(); step(60); console.log('field, the melee  ', time(go), 'ms,', w.allies.length + w.enemies.filter((e: any) => Math.abs(e.cx - w.camera.x) < 420).length, 'men');
  const t0 = performance.now(); for (let i = 0; i < 600; i++) { step(); p.hp = 9999; } console.log('a step of the fight', ((performance.now() - t0) / 600).toFixed(2), 'ms');
} else if (what === 'moments') { // the arrows coming, the arrows falling, the ram at the gate, the gate going, the commander, the end
  const Z = 1.6, vw = 640, vh = 360, sh = createCanvas(vw * 2 * Z / 1.6, vh * 3), g = sh.getContext('2d'); let i = 0;
  const shot = () => { const cv = createCanvas(vw * Z, vh * Z), c = cv.getContext('2d') as any; c.setTransform(Z, 0, 0, Z, 0, 0); w.back.drawBack(c, w.camera, vw, vh, 1 / 60); w.draw(c, 1); drawHud(c, w, vw, vh); g.drawImage(cv, (i % 2) * vw, Math.floor(i / 2) * vh, vw, vh); i++; };
  const god = (n: number, stop: () => unknown) => { let k = 0; while (!stop() && k++ < n) { step(); p.hp = 9999; } p.hp = 78; };
  reach(1); p.place(83 * TILE, F); w.camera.snap(p.cx, p.cy); god(600, () => b.volley?.t === 48); shot(); god(60, () => b.volley?.t === 92); shot();
  reach(2); w.enemies = w.enemies.filter((e: any) => e.name === 'Golandaz' || e.cx > 130 * TILE); b.def.beats[2].waves.splice(2); b.def.beats[2].waves[1].splice(1); b.ram.x = 122 * TILE; for (const a of w.allies) a.x = a.px = b.ram.x - 90 + Math.random() * 60; p.place(119 * TILE, F); w.camera.snap(p.cx + 100, p.cy); w.camera.room = { x: 111 * TILE, y: 0, w: 640, h: 512 };
  const clear = () => { for (const e of w.enemies) if (e.name !== 'Golandaz' && e.order === null && !e.dead && w.frame % 160 === 0) { e.hp = 0; e.die(w); } }; god(2400, () => { clear(); return b.ram.at && b.ram.t % 96 === 67; }); shot(); god(2400, () => { clear(); return b.open; }); for (let k = 0; k < 22; k++) step(); w.camera.room = null; w.camera.snap(126 * TILE, F - 20); shot();
  reach(4); p.place(184 * TILE, 12 * TILE); w.camera.snap(p.cx, p.cy); god(200, () => w.enemies.some((e: any) => e.name === 'Dvarapala' && e.state === 'blow' && e.t > 20 && e.order === null)); shot(); for (let k = 0; k < 900 && !b.won; k++) { if (k % 50 === 0) { const e = w.enemies.find((q: any) => !q.dead); if (e) { e.credit = true; e.hp = 0; e.die(w); } } step(); p.hp = 9999; } god(64, () => false); shot();
  fs.writeFileSync('out/field-moments.png', sh.toBuffer('image/png'));
} else { // pictures
  const Z = Number(process.env.Z ?? 1.5), vw = 640, vh = 360, xs = (process.argv[3] ?? '9,24,50,84,118,140,168,190').split(',').map(Number), COLS = Number(process.env.COLS ?? 2);
  const sh = createCanvas(vw * COLS * Z / 1.5, vh * Math.ceil(xs.length / COLS) * Z / 1.5), g = sh.getContext('2d');
  xs.forEach((x, i) => {
    const n = x < 34 ? 0 : x < 72 ? 0 : x < 106 ? 1 : x < 130 ? 2 : x < 174 ? 3 : 4; reach(n); if (n === 0) step(20);
    const go = b.def.beats[n].go; if (x > go - 6) { p.place((go + 1) * TILE, b.ground((go + 1) * TILE)); w.camera.snap(p.cx, p.cy); set('right', true); let k = 0; while (p.cx < x * TILE && k++ < 900) { step(); p.hp = 9999; if (Math.abs(p.vx) < 10 && p.onGround) { set('jump', true); step(10); set('jump', false); } } input.releaseAllTouch(); for (let q = 0; q < Number(process.env.WAIT ?? 90); q++) { if (Math.floor(q / 14) % 2) set('attack', q % 14 < 3); step(); p.hp = 9999; } input.releaseAllTouch(); p.hp = 86; }
    else { p.place(x * TILE, b.ground(x * TILE)); w.camera.snap(p.cx, p.cy); step(120); }
    const cv = createCanvas(vw * Z, vh * Z), c = cv.getContext('2d') as any; c.setTransform(Z, 0, 0, Z, 0, 0); w.back.drawBack(c, w.camera, vw, vh, 1 / 60); w.draw(c, 1);
    g.drawImage(cv, (i % COLS) * vw * Z / 1.5, Math.floor(i / COLS) * vh * Z / 1.5, vw * Z / 1.5, vh * Z / 1.5);
  });
  fs.writeFileSync(`out/${process.env.OUT ?? 'field-views'}.png`, sh.toBuffer('image/png'));
}
console.log(bad ? `${bad} BAD` : 'ALL OK'); process.exit(bad ? 1 : 0);
