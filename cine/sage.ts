/** Pictures of Ashtavakra: every mood, whole and close to, and beside the guru and the hero. out/sage*.png */
import { createCanvas, pictures, seed } from './env';
import * as fs from 'node:fs';
import { ASHTAVAKRA_LOOK as L, sageHead } from '../src/npc/ashtavakraLook';
import { GURU_LOOK } from '../src/npc/guruLook';
await pictures(); seed(4);
const cv = createCanvas(1500, 1180), c = cv.getContext('2d') as unknown as CanvasRenderingContext2D;
c.fillStyle = '#b9c79a'; c.fillRect(0, 0, 1500, 1180);
const st = (mood: string, mouth = 0, t = 3.4) => ({ mood, t, mouth, since: 1 }) as never;
const whole = (x: number, y: number, k: number, s: { t: number }, teach = false) => { if (teach) for (let i = 0; i < 30; i++) { s.t += 0.03; L.draw(createCanvas(10, 10).getContext('2d') as never, s as never); } c.save(); c.translate(x, y); c.scale(k, k); L.draw(c, s as never); c.restore(); };
whole(240, 690, 10, st('calm')); whole(760, 690, 10, st('calm', 0.5), true);
c.save(); c.translate(1220, 330); c.scale(13, 13); sageHead(c, st('calm')); c.restore();
(['calm', 'smug', 'shocked', 'sleepy', 'laughing', 'crying'] as const).forEach((m, i) => { c.save(); c.translate(90 + i * 170, 830); c.scale(5, 5); sageHead(c, st(m, i % 2 ? 0.4 : 0, 3 + i * 0.13)); c.restore(); });
(['sleepy', 'laughing'] as const).forEach((m, i) => whole(1120 + i * 200, 960, 3.4, st(m)));
c.save(); c.translate(100, 1160); c.scale(3, 3); GURU_LOOK.draw(c, st('calm')); c.restore(); whole(320, 1160, 3, st('calm'));
c.save(); c.beginPath(); c.arc(560, 1060, 100, 0, 7); c.fillStyle = '#25504e'; c.fill(); c.clip(); c.translate(555, 1063); c.scale(4.7, 4.7); L.portrait(c, st('calm')); c.restore();
fs.writeFileSync('out/sage.png', cv.toBuffer('image/png')); process.exit();
