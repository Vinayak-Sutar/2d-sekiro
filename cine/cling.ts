/** Close-ups of the wall hold, from the jump in to the kick off: `node out/cling.mjs [out name]` → out/cling-*.png (HEAD=) */
import { createCanvas, pictures, seed } from './env';
import * as fs from 'node:fs';
import { World } from '../src/world';
import { input } from '../src/core/input';
import { buildCourt } from '../src/level/court';
import { outfit } from '../src/character/warrior';

await pictures();
outfit.head = (process.env.HEAD ?? 'wanderer') as typeof outfit.head;
const S = Number(process.env.S ?? 330), V = 58, Z = S / V, COLS = 6, cells: { cv: any; label: string }[] = [];
for (const climb of [false, true]) {
  seed(3); input.releaseAllTouch();
  const w = new World(buildCourt()), p = w.player; w.clearFoes(); p.keepReady = true;
  let edge = 0; while (w.map.solidAt(edge + 0.5, 300)) edge++;
  p.place(edge + 40, p.y + p.h);
  const step = () => { input.poll(); if (w.step()) input.tick(); };
  for (let i = 0; i < 40; i++) step();
  const at = climb ? [30, 33, 37, 42] : [-2, 0, 1, 2, 4, 6, 9, 14, 40, 70, 90, 110, 122, 124, 128, 134];
  input.setTouch('left', true); input.setTouch('jump', true);
  let on = -1;
  for (let f = 0; f < 260; f++) {
    if (f === 20) input.setTouch('jump', false);
    const t = on < 0 ? -1 : f - on;
    if (!climb && t === 120) { input.setTouch('left', false); input.setTouch('jump', true); }
    if (climb && t === 30) input.setTouch('jump', true);
    step();
    if (on < 0 && p.clinging) on = f;
    const n = on < 0 ? (p.vy > -140 && p.vy < -100 ? -2 : -99) : f - on;
    if (!at.includes(n)) continue;
    const cv = createCanvas(S, S), c = cv.getContext('2d') as unknown as CanvasRenderingContext2D;
    c.fillStyle = '#c9d1b4'; c.fillRect(0, 0, S, S);
    c.setTransform(Z, 0, 0, Z, (-edge + 18) * Z, (-(p.y + p.h) + V - 13) * Z);
    c.fillStyle = '#6a5a48'; c.fillRect(edge - 40, p.y - 100, 40, 300);
    p.draw(c, 1);
    cells.push({ cv, label: `${climb ? 'climb ' : ''}${n}  vy ${p.vy | 0}` });
  }
}
const sheet = createCanvas(S * COLS, S * Math.ceil(cells.length / COLS)), g = sheet.getContext('2d');
cells.forEach(({ cv, label }, i) => { const x = (i % COLS) * S, y = Math.floor(i / COLS) * S; g.drawImage(cv, x, y); g.fillStyle = '#fff'; g.font = '16px Arial'; g.fillText(label, x + 6, y + 18); });
fs.writeFileSync(`out/cling-${process.argv[2] ?? 'now'}.png`, sheet.toBuffer('image/png'));
console.log(cells.length, 'close-ups'); process.exit(0);
