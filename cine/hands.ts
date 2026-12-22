/** Close-ups of the hero in every action, to judge arms and hands: `node out/hands.mjs [out name]` → out/hands-*.png (HEAD=, HERO=) */
import { createCanvas, pictures, seed } from './env';
import * as fs from 'node:fs';
import { World } from '../src/world';
import { input } from '../src/core/input';
import '../src/skills';
import { buildCourt } from '../src/level/court';
import { outfit } from '../src/character/warrior';

type Act = Record<number, [string, boolean][]>;
const on = (t: number, a: string, n = 4): [number, [string, boolean][]][] => [[t, [[a, true]]], [t + n, [[a, false]]]];
const acts = (...x: [number, [string, boolean][]][][]): Act => { const o: Act = {}; for (const [t, v] of x.flat()) (o[t] ??= []).push(...v); return o; };
const SHOTS: [string, Act, number[]][] = [
  ['ready', {}, [2, 40]],
  ['run', acts(on(0, 'right', 60)), [22, 27, 32, 37, 42]],
  ['cuts', acts(on(0, 'attack'), on(20, 'attack'), on(42, 'attack')), [4, 7, 9, 12, 26, 28, 31, 50, 54, 57, 60, 66]],
  ['thrust', acts(on(0, 'attack', 34)), [14, 24, 32, 42, 46, 52]],
  ['up', acts([[0, [['up', true]]]], on(1, 'attack'), [[20, [['up', false]]]]), [6, 10, 14]],
  ['sweep', acts([[0, [['down', true]]]], on(1, 'attack'), [[24, [['down', false]]]]), [6, 12, 17]],
  ['guard', acts(on(0, 'parry', 40)), [2, 5, 9, 26]],
  ['high', acts([[0, [['up', true]]]], on(2, 'parry', 40), [[44, [['up', false]]]]), [12, 26]],
  ['jump', acts(on(0, 'jump', 20)), [5, 14, 24, 34]],
  ['air', acts(on(0, 'jump', 14), on(16, 'attack')), [20, 24, 28]],
  ['dash', acts(on(0, 'dash')), [4, 9]],
  ['away', acts(on(0, 'sheathe')), [10, 24, 60, 90]],
  ['s1', acts(on(0, 's1')), [8, 18, 30]], ['s2', acts(on(0, 's2')), [14, 34, 52]], ['s3', acts(on(0, 's3')), [14, 34]], ['s4', acts(on(0, 's4')), [14, 34]],
  ['dart', acts(on(0, 't2')), [20, 36]], ['knife', acts(on(0, 't1')), [8, 14]], ['heal', acts(on(0, 'heal')), [16, 30]],
];
await pictures();
outfit.head = (process.env.HEAD ?? 'wanderer') as typeof outfit.head;
const S = 280, V = Number(process.env.V ?? 50), Z = S / V, COLS = 7, cells: { cv: any; label: string }[] = [], only = process.argv[3]?.split(',');
for (const [name, act, at] of SHOTS) {
  if (only && !only.includes(name)) continue;
  seed(3); input.releaseAllTouch();
  const w = new World(buildCourt()), p = w.player; w.clearFoes(); w.dev.chakra = w.dev.stock = true; p.place(560, p.y + p.h); p.keepReady = true;
  if (name === 'heal') p.hp = 30;
  const step = () => { input.poll(); if (w.step()) input.tick(); };
  for (let i = 0; i < 60; i++) step();
  const last = at[at.length - 1];
  for (let f = 0; f <= last; f++) {
    for (const [k, v] of act[f] ?? []) input.setTouch(k as never, v);
    step();
    if (!at.includes(f)) continue;
    const cv = createCanvas(S, S), c = cv.getContext('2d') as unknown as CanvasRenderingContext2D;
    c.fillStyle = '#c9d1b4'; c.fillRect(0, 0, S, S);
    c.setTransform(Z, 0, 0, Z, (-p.cx + V / 2 - Number(process.env.X ?? 0)) * Z, (-(p.y + p.h) + (V < 45 ? V / 2 + 20 : V - 3)) * Z);
    p.draw(c, 1); for (const a of w.actors) a.draw(c);
    cells.push({ cv, label: `${name} ${f}` });
  }
}
const rows = Math.ceil(cells.length / COLS), PER = 4;
for (let s = 0; s * PER < rows; s++) {
  const part = cells.slice(s * PER * COLS, (s + 1) * PER * COLS), sheet = createCanvas(S * COLS, S * Math.ceil(part.length / COLS)), g = sheet.getContext('2d');
  part.forEach(({ cv, label }, i) => { const x = (i % COLS) * S, y = Math.floor(i / COLS) * S; g.drawImage(cv, x, y); g.fillStyle = '#000'; g.font = '15px Arial'; g.fillText(label, x + 6, y + 17); });
  fs.writeFileSync(`out/hands-${process.argv[2] ?? 'now'}-${s}.png`, sheet.toBuffer('image/png'));
}
console.log(cells.length, 'close-ups'); process.exit(0);
