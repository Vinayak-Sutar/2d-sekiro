/** Draws the hero alone, frame by frame, through a scripted move: `node out/strip.mjs jumpup jumprun dart` → out/strip-*.png */
import { createCanvas, pictures, seed } from './env';
import * as fs from 'node:fs';
import { World } from '../src/world';
import { input } from '../src/core/input';
import '../src/skills';
import { buildCourt } from '../src/level/court';
import { outfit } from '../src/character/warrior';

type Script = { from: number; to: number; every: number; act: Record<number, [string, boolean][]>; run?: boolean };
const S: Record<string, Script> = {
  idle: { from: 0, to: 60, every: 10, act: {} },
  jumpup: { from: 4, to: 58, every: 3, act: { 5: [['jump', true]], 28: [['jump', false]] } },
  jumprun: { from: 4, to: 58, every: 3, run: true, act: { 5: [['jump', true]], 28: [['jump', false]] } },
  double: { from: 4, to: 82, every: 4, run: true, act: { 5: [['jump', true]], 20: [['jump', false]], 26: [['jump', true]], 40: [['jump', false]] } },
  hop: { from: 4, to: 40, every: 2, act: { 5: [['jump', true]], 8: [['jump', false]] } },
  dart: { from: 4, to: 76, every: 4, act: { 5: [['t2', true]], 8: [['t2', false]] } },
  s1: { from: 4, to: 64, every: 4, act: { 5: [['s1', true]], 8: [['s1', false]] } },
  s2: { from: 4, to: 84, every: 5, act: { 5: [['s2', true]], 8: [['s2', false]] } },
  s3: { from: 4, to: 84, every: 5, act: { 5: [['s3', true]], 8: [['s3', false]] } },
  s4: { from: 4, to: 84, every: 5, act: { 5: [['s4', true]], 8: [['s4', false]] } },
};
await pictures();
seed(3);
outfit.head = (process.env.HEAD ?? 'wanderer') as typeof outfit.head;
const CW = 92, CH = 86, Z = Number(process.env.Z ?? 3), COLS = 7;
for (const name of process.argv.slice(2)) {
  const s = S[name], w = new World(buildCourt());
  w.clearFoes(); w.dev.chakra = w.dev.stock = true;
  const step = () => { input.poll(); if (w.step()) input.tick(); };
  for (let i = 0; i < 50; i++) step();
  if (s.run) { input.setTouch('right', true); for (let i = 0; i < 40; i++) step(); }
  const floor = w.player.y + w.player.h, shots: { cv: any; label: string }[] = [];
  for (let f = 0; f <= s.to; f++) {
    for (const [k, on] of s.act[f] ?? []) input.setTouch(k as never, on);
    step();
    if (f < s.from || (f - s.from) % s.every) continue;
    const p = w.player, cv = createCanvas(CW * Z, CH * Z), c = cv.getContext('2d') as unknown as CanvasRenderingContext2D;
    c.fillStyle = '#c9d1b4'; c.fillRect(0, 0, CW * Z, CH * Z);
    c.setTransform(Z, 0, 0, Z, (-p.cx + CW / 2) * Z, (-floor + CH - 8 + (s.run || name.startsWith('jump') ? 0 : 0)) * Z);
    c.fillStyle = '#6f7a63'; c.fillRect(p.cx - 200, floor, 400, 50);
    const off = Math.min(0, p.y + p.h - floor); c.translate(0, off < -26 ? -off - 26 : 0); // (follow him up)
    for (const e of w.fx) if (!e.front) e.draw(c);
    p.draw(c, 1);
    for (const a of w.actors) a.draw(c);
    for (const e of w.fx) if (e.front) e.draw(c);
    shots.push({ cv, label: `${f} y${Math.round(off)} vy${Math.round(p.vy)}` });
  }
  input.releaseAllTouch();
  const rows = Math.ceil(shots.length / COLS), sheet = createCanvas(CW * Z * COLS, CH * Z * rows), g = sheet.getContext('2d');
  shots.forEach(({ cv, label }, i) => { const x = (i % COLS) * CW * Z, y = Math.floor(i / COLS) * CH * Z; g.drawImage(cv, x, y); g.fillStyle = '#000'; g.font = '13px Arial'; g.fillText(label, x + 4, y + 14); });
  fs.writeFileSync(`out/strip-${name}.png`, sheet.toBuffer('image/png'));
  console.log(name, sheet.width, sheet.height);
}
process.exit(0);
