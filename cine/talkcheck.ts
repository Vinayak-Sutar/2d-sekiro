/** Walks up to the guru, talks, and pictures it: out/talk-*.png. Also checks every part can be reached and left. */
import { createCanvas, pictures, seed } from './env';
import * as fs from 'node:fs';
import { World } from '../src/world';
import { input } from '../src/core/input';
import '../src/skills';
import { buildJungle } from '../src/level/jungle';
import { outfit } from '../src/character/warrior';
import { drawFrame } from './film';
import { GURU } from '../src/story/guru';
import { GURU_LOOK, guruHead } from '../src/npc/guruLook';

await pictures(); seed(5); outfit.head = 'wanderer';
const ok = (v: unknown, s: string) => { if (!v) { console.error('FAILED:', s); process.exitCode = 1; } };
for (const [id, p] of Object.entries(GURU.parts)) for (const to of [p.to, ...(p.ask ?? []).map((a) => a.to)]) ok(!to || GURU.parts[to], `${id} → ${to}`);
const w = new World(buildJungle()); w.clearFoes(); w.card = null; w.areaTitleT = 0;
const step = (n = 1) => { for (let i = 0; i < n; i++) { input.poll(); if (w.step()) input.tick(); } };
const tap = (a: never) => { input.setTouch(a, true); step(2); input.setTouch(a, false); step(2); };
input.lastDevice = 'keyboard';
const W = 1280, H = 720, cv = createCanvas(W, H), c = cv.getContext('2d') as unknown as CanvasRenderingContext2D;
const snap = (n: string) => { input.lastDevice = 'keyboard'; drawFrame(c, w, W, H, { hud: true }); fs.writeFileSync(`out/talk-${n}.png`, cv.toBuffer('image/png')); };
const g = w.npcs[0];
step(60); w.player.place(g.x + 170, g.y); step(120); ok(g.state.mood === 'sleepy' || g.state.mood === 'calm', 'at rest'); w.card = null; w.areaTitleT = 0; snap('0');
input.setTouch('left' as never, true); for (let i = 0; i < 90 && !g.near(w.player); i++) step(); input.setTouch('left' as never, false); step(20); w.card = null; snap('1');
tap('up' as never); ok(w.talk, 'talk begins'); step(80); snap('2');
const hold = w.player.x; input.setTouch('right' as never, true); step(20); input.setTouch('right' as never, false); ok(Math.abs(w.player.x - hold) < 30, 'he stays put while talking');
let guard = 0; while (w.talk && !w.talk.asking && guard++ < 60) { tap('jump' as never); step(14); }
step(60); ok(w.talk?.asking, 'reaches the question'); snap('3');
tap('jump' as never); step(120); while (w.talk && !w.talk.asking) step(); step(30); ok(w.talk?.part === GURU.parts.sword, 'to the sword'); tap('up' as never); tap('jump' as never); step(400); ok(w.talk?.part === GURU.parts.menu && !w.lesson, 'and back to the menu'); snap('4');
tap('dash' as never); step(60); ok(!w.talk, 'dash leaves'); ok(w.camera.focus === null, 'camera let go'); step(60);
tap('up' as never); ok(w.talk, 'talks again'); ok(w.talk!.part === GURU.parts.again, 'second meeting is not the first');
for (let i = 0; i < 40 && !(w.talk!.asking); i++) { tap('jump' as never); step(12); } step(20); tap('down' as never); tap('down' as never); tap('jump' as never); step(20);
for (let i = 0; i < 40 && !(w.talk!.asking); i++) { tap('jump' as never); step(12); } step(20); tap('jump' as never); step(50); ok(!w.talk && w.enemies.length === 1, 'the sparring partner comes');
const d = w.npcs.find((n) => n.id === 'drum')!; w.player.place(d.x + 40, d.y); w.enemies[0].x = d.x + 170; step(60); ok(w.hunted, 'the foe has seen him'); tap('up' as never); ok(!w.talk, 'no talking while hunted'); snap('5');
// the faces, close to
const sh = createCanvas(1500, 560), q = sh.getContext('2d') as unknown as CanvasRenderingContext2D; q.fillStyle = '#9db0a0'; q.fillRect(0, 0, 1500, 560);
(['calm', 'smug', 'shocked', 'sleepy', 'crying', 'laughing'] as const).forEach((mood, i) => {
  const s = { mood, t: 3.4 + i * 0.13, mouth: i % 2 ? 0 : 0.6, since: 1 };
  q.save(); q.translate(125 + i * 250, 120); q.scale(8, 8); guruHead(q, s); q.restore();
  q.save(); q.translate(130 + i * 250, 540); q.scale(4.4, 4.4); GURU_LOOK.draw(q, s); q.restore();
});
fs.writeFileSync('out/talk-faces.png', sh.toBuffer('image/png'));
console.log(process.exitCode ? 'PROBLEMS' : 'ALL OK'); process.exit();
