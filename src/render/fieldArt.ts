import { Camera } from '../core/camera';
import { hash2 } from '../core/rng';
import { Rect, TAU, clamp } from '../core/math';
import type { LevelDef } from '../level/level01';
import type { Battle } from '../battle/battle';
import { COLOURS, drawFlag } from '../battle/troops';
import { C, blend, dice } from './jungle';
import { drawFlames, glow } from './fire';

/**
 * A battlefield at the end of the day. The sky is on fire and full of smoke; under it two armies are at each other as
 * far as can be seen. Four distances of it, each a strip painted once that repeats from side to side: hills with a fort;
 * the armies drawn up in blocks, with their banners; the fighting itself, elephants wading through it; and, nearest, men
 * and wreckage as black shapes. The fighting is painted in three drawings, shown in turn, as a flip-book.
 * What stands on the ground he walks on (`Prop`) is painted once and kept; flags and fires are drawn live.
 */
export interface Prop {
  kind: 'tent' | 'pavilion' | 'flag' | 'rack' | 'drum' | 'brazier' | 'cart' | 'fallen' | 'stakes' | 'roof';
  /** its middle, and the ground under it */
  x: number; y: number; s?: number; seed?: number; camp?: 'ally' | 'foe'; broken?: boolean; burning?: boolean; w?: number;
}
const TW = 960, INKY = '#17110f', HORIZON = 238, SH = 260;
interface Strip { depth: number; frames: HTMLCanvasElement[]; y: number }
const sheet = (w: number, h: number, s: number, draw: (c: C) => void) => { const cv = document.createElement('canvas'); cv.width = Math.ceil(w * s); cv.height = Math.ceil(h * s); const c = cv.getContext('2d')!; c.scale(s, s); c.lineJoin = c.lineCap = 'round'; draw(c); return cv; };

// ───────────────────────── the far crowd, as shapes
/** A man as a shape: feet at (x, y), `h` tall, facing `d`. pose 0 standing with a spear, 1 running, 2 blade up, 3 blade down, 4 struck, falling back. */
function man(c: C, x: number, y: number, h: number, d: number, pose: number, col: string, gear: string) {
  const u = h / 10, st = pose === 1 ? 2.6 : pose === 0 ? 0.8 : 2.1, lean = pose === 1 ? 1.1 : pose === 2 ? -0.5 : pose === 3 ? 1.5 : pose === 4 ? -1.9 : 0;
  c.strokeStyle = col; c.fillStyle = col;
  c.lineWidth = 1.35 * u; c.beginPath(); c.moveTo(x - d * st * u, y); c.lineTo(x - d * 0.5 * u * (pose === 1 ? 2 : 0.6), y - 2.2 * u); c.lineTo(x, y - 4.4 * u); c.lineTo(x + d * st * 0.7 * u, y - 2.4 * u); c.lineTo(x + d * st * u, y); c.stroke();
  c.lineWidth = 2.5 * u; c.beginPath(); c.moveTo(x, y - 4.4 * u); c.lineTo(x + d * lean * 0.7 * u, y - 7 * u); c.stroke(); // the body, wide at the hem
  c.beginPath(); c.moveTo(x - 1.7 * u, y - 3.1 * u); c.lineTo(x + 1.7 * u, y - 3.1 * u); c.lineTo(x + d * lean * 0.7 * u + 1.1 * u, y - 7 * u); c.lineTo(x + d * lean * 0.7 * u - 1.1 * u, y - 7 * u); c.fill();
  const hx = x + d * lean * 0.95 * u, hy = y - 9 * u; c.beginPath(); c.arc(hx, hy, 1.05 * u, 0, TAU); c.fill(); c.beginPath(); c.ellipse(hx - d * 0.2 * u, hy - 0.75 * u, 1.5 * u, 0.85 * u, -d * 0.2, 0, TAU); c.fill(); // his turban
  const sx = x + d * lean * 0.65 * u, sy = y - 6.8 * u, arm = (ax: number, ay: number) => { c.lineWidth = 1.05 * u; c.beginPath(); c.moveTo(sx, sy); c.lineTo(sx + d * ax * u, sy + ay * u); c.stroke(); };
  c.strokeStyle = col;
  const blade = (ax: number, ay: number, bx: number, by: number) => { arm(ax, ay); c.strokeStyle = gear; c.lineWidth = 0.62 * u; c.beginPath(); c.moveTo(sx + d * ax * u, sy + ay * u); c.quadraticCurveTo(sx + d * (ax + bx * 0.6) * u, sy + (ay + by * 0.3) * u, sx + d * (ax + bx) * u, sy + (ay + by) * u); c.stroke(); c.strokeStyle = col; };
  if (pose === 0) { arm(1.6, 1.4); c.strokeStyle = gear; c.lineWidth = 0.5 * u; c.beginPath(); c.moveTo(sx + d * 1.7 * u, y); c.lineTo(sx + d * 1.9 * u, y - 14.5 * u); c.stroke(); }
  else if (pose === 1) { arm(2.4, 0.5); c.strokeStyle = gear; c.lineWidth = 0.5 * u; c.beginPath(); c.moveTo(sx - d * 4 * u, sy + 1.6 * u); c.lineTo(sx + d * 8 * u, sy - 0.8 * u); c.stroke(); }
  else if (pose === 2) blade(0.6, -2.6, -1.6, -4.2);
  else if (pose === 3) blade(2.6, 0.6, 4.2, 1.2);
  else { arm(-2, -1.4); arm(1.6, -1.8); }
  if (pose === 2 || pose === 3) { c.fillStyle = gear; c.beginPath(); c.ellipse(x + d * (lean * 0.5 + 1.5) * u, y - 5.7 * u, 0.8 * u, 1.75 * u, 0, 0, TAU); c.fill(); }
}
/** A war elephant as a shape, `h` to its back; two men ride it. `k` 0..2: its step. */
function elephant(c: C, x: number, y: number, h: number, d: number, k: number, col: string, cloth: string, trim: string) {
  c.save(); c.translate(x, y); c.scale((d * h) / 60, h / 60);
  c.fillStyle = col; c.strokeStyle = col;
  const step = [0, 4, -4][k % 3];
  for (const [lx, o] of [[-22, step], [-11, -step], [13, step], [24, -step]]) { c.beginPath(); c.moveTo(lx - 6, -30); c.lineTo(lx - 5 + o, 0); c.lineTo(lx + 6 + o, 0); c.lineTo(lx + 7, -30); c.fill(); }
  c.beginPath(); c.moveTo(-33, -30); c.bezierCurveTo(-36, -58, -12, -64, 6, -60); c.bezierCurveTo(16, -62, 26, -70, 38, -66); c.bezierCurveTo(50, -62, 51, -48, 45, -40); c.bezierCurveTo(38, -32, 30, -26, 20, -24); c.lineTo(-20, -23); c.quadraticCurveTo(-32, -24, -33, -30); c.fill();
  c.lineWidth = 7; c.beginPath(); c.moveTo(46, -50); c.bezierCurveTo(55, -36, 52, -18, 58, -12 - k * 5); c.stroke(); c.lineWidth = 4.4; c.beginPath(); c.moveTo(56, -20); c.quadraticCurveTo(57, -8 - k * 4, 66, -12 - k * 6); c.stroke();
  c.strokeStyle = blend(trim, col, 0.25); c.lineWidth = 2.6; c.beginPath(); c.moveTo(47, -38); c.quadraticCurveTo(56, -30, 65, -36); c.stroke(); // tusk
  c.fillStyle = blend(col, '#000000', 0.25); c.beginPath(); c.ellipse(29, -49, 9, 13, 0.25, 0, TAU); c.fill(); // ear
  c.strokeStyle = col; c.lineWidth = 2; c.beginPath(); c.moveTo(-33, -40); c.quadraticCurveTo(-39, -30, -37, -18); c.stroke();
  // caparison and castle
  c.fillStyle = cloth; c.beginPath(); c.moveTo(-24, -61); c.lineTo(14, -62); c.lineTo(18, -28); c.lineTo(-27, -27); c.closePath(); c.fill();
  c.strokeStyle = trim; c.lineWidth = 1.8; c.beginPath(); c.moveTo(-26, -31); c.lineTo(17, -32); c.stroke(); c.beginPath(); c.arc(-4, -46, 5, 0, TAU); c.stroke();
  c.fillStyle = blend(cloth, col, 0.5); c.fillRect(-19, -74, 28, 13); c.fillStyle = trim; c.fillRect(-20, -75, 30, 2);
  c.strokeStyle = col; c.lineWidth = 1.8; c.beginPath(); c.moveTo(-17, -74); c.lineTo(-17, -94); c.moveTo(7, -74); c.lineTo(7, -94); c.stroke();
  c.fillStyle = cloth; c.beginPath(); c.moveTo(-23, -92); c.quadraticCurveTo(-5, -112, 13, -92); c.closePath(); c.fill(); c.fillStyle = trim; c.fillRect(-23, -93, 36, 1.8);
  man(c, -9, -70, 19, 1, 0, col, col); man(c, 1, -70, 19, 1, 2, col, col); man(c, 25, -64, 15, 1, 3, col, col); // and the driver on its neck
  c.restore();
}
function pennon(c: C, x: number, y: number, h: number, d: number, col: string, pole: string, w = 12) {
  c.strokeStyle = pole; c.lineWidth = 1; c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - h); c.stroke();
  c.fillStyle = col; c.beginPath(); c.moveTo(x, y - h); c.quadraticCurveTo(x + d * w * 0.5, y - h - 2, x + d * w, y - h + 1.5); c.lineTo(x + d * w * 0.7, y - h + w * 0.28); c.lineTo(x + d * w, y - h + w * 0.52); c.quadraticCurveTo(x + d * w * 0.5, y - h + w * 0.42, x, y - h + w * 0.5); c.fill();
}

// ───────────────────────── what stands on his ground
const stroke = (c: C, col: string, w: number) => { c.strokeStyle = INKY; c.lineWidth = w + 2; c.stroke(); c.strokeStyle = col; c.lineWidth = w; c.stroke(); };
const shape = (c: C, col: string, lw = 1.6) => { c.fillStyle = col; c.fill(); c.strokeStyle = INKY; c.lineWidth = lw; c.stroke(); };
/** Every painter works round (0, 0) = the middle of its foot. */
const PAINT: Partial<Record<Prop['kind'], { w: number; h: number; draw: (c: C, p: Prop) => void }>> = {
  tent: { w: 190, h: 130, draw: (c, p) => {
    const foe = p.camp === 'foe', a = foe ? '#5d2421' : '#cdbb8e', b = foe ? '#431718' : '#a8916a', trim = foe ? '#b9803a' : '#1f827c', r = dice(p.seed ?? 1), lean = r(-4, 4);
    for (const s of [-1, 1]) { c.strokeStyle = '#3a2a1e'; c.lineWidth = 1; c.beginPath(); c.moveTo(s * 58, -34); c.lineTo(s * 84, 0); c.stroke(); c.fillStyle = '#3a2a1e'; c.fillRect(s * 84 - 1.5, -5, 3, 6); }
    c.beginPath(); c.moveTo(-60, 0); c.quadraticCurveTo(-61, -22, -62, -36); c.quadraticCurveTo(-26, -56, lean, -104); c.quadraticCurveTo(26, -56, 62, -36); c.quadraticCurveTo(61, -20, 60, 0); c.closePath(); shape(c, a, 2);
    c.save(); c.clip();
    for (let i = -3; i <= 3; i++) if (i % 2) { c.fillStyle = b; c.beginPath(); c.moveTo(lean, -106); c.quadraticCurveTo(i * 9, -58, i * 18 - 9, -38); c.lineTo(i * 18 - 8, 2); c.lineTo(i * 18 + 10, 2); c.lineTo(i * 18 + 9, -38); c.quadraticCurveTo(i * 9 + 4, -58, lean, -106); c.fill(); }
    const g = c.createLinearGradient(-62, 0, 62, 0); g.addColorStop(0, 'rgba(20,8,14,0.42)'); g.addColorStop(0.5, 'rgba(20,8,14,0)'); g.addColorStop(1, 'rgba(255,190,110,0.28)'); c.fillStyle = g; c.fillRect(-70, -110, 140, 112);
    c.restore();
    c.beginPath(); for (let i = 0; i <= 8; i++) { const x = -62 + i * 15.5; i ? c.quadraticCurveTo(x - 7.7, -23, x, -35) : c.moveTo(x, -35); } c.lineTo(62, -39); c.lineTo(-62, -39); c.closePath(); shape(c, trim, 1.4); // the valance
    c.beginPath(); c.moveTo(-15, 0); c.quadraticCurveTo(-9, -26, 0, -37); c.quadraticCurveTo(9, -26, 13, 0); c.closePath(); shape(c, '#1c1013', 1.4);
    c.beginPath(); c.moveTo(0, -37); c.quadraticCurveTo(-9, -24, -13, -2); c.lineTo(-24, 0); c.quadraticCurveTo(-18, -22, 0, -37); shape(c, b, 1.3);
    c.fillStyle = '#d9a64a'; c.strokeStyle = INKY; c.lineWidth = 1.2; c.beginPath(); c.arc(lean, -107, 3.4, 0, TAU); c.fill(); c.stroke(); c.beginPath(); c.moveTo(lean - 1.6, -110); c.lineTo(lean, -120); c.lineTo(lean + 1.6, -110); c.fill(); c.stroke();
  } },
  pavilion: { w: 330, h: 190, draw: (c, p) => {
    void p;
    for (const s of [-1, 1]) for (const x of [132, 78]) { c.beginPath(); c.moveTo(s * x, 0); c.lineTo(s * x, -84); stroke(c, '#6d4629', 5); c.fillStyle = '#c4913f'; c.fillRect(s * x - 5, -88, 10, 5); }
    c.beginPath(); c.moveTo(-132, -84); c.lineTo(-132, -2); c.quadraticCurveTo(-66, -8, 0, -2); c.quadraticCurveTo(66, -8, 132, -2); c.lineTo(132, -84); c.closePath(); shape(c, '#2f1216', 2);
    for (let i = -6; i <= 6; i++) { c.strokeStyle = i % 2 ? 'rgba(12,4,8,0.4)' : 'rgba(255,160,100,0.1)'; c.lineWidth = 3; c.beginPath(); c.moveTo(i * 20, -84); c.quadraticCurveTo(i * 20 + 4, -40, i * 20 - 2, -5); c.stroke(); }
    for (const s of [-1, 1]) { c.beginPath(); c.moveTo(s * 80, -86); c.quadraticCurveTo(s * 74, -50, s * 112, -36); c.quadraticCurveTo(s * 122, -18, s * 118, 0); c.lineTo(s * 134, 0); c.lineTo(s * 134, -86); c.closePath(); shape(c, '#7c2320', 1.6); c.beginPath(); c.moveTo(s * 98, -42); c.lineTo(s * 134, -38); stroke(c, '#d9a64a', 2.4); }
    c.beginPath(); c.moveTo(-150, -82); c.quadraticCurveTo(-86, -106, -60, -138); c.quadraticCurveTo(0, -156, 60, -138); c.quadraticCurveTo(86, -106, 150, -82); c.closePath(); shape(c, '#7c2320', 2.2);
    c.save(); c.clip(); for (let i = -7; i <= 7; i++) if (i % 2) { c.fillStyle = 'rgba(28,8,12,0.42)'; c.beginPath(); c.moveTo(i * 8, -150); c.lineTo(i * 8 + 8, -150); c.lineTo(i * 21 + 11, -78); c.lineTo(i * 21 - 10, -78); c.fill(); } c.fillStyle = 'rgba(255,180,100,0.14)'; c.fillRect(40, -160, 120, 90); c.restore();
    c.beginPath(); for (let i = 0; i <= 14; i++) { const x = -150 + i * 21.43; i ? c.quadraticCurveTo(x - 10.7, -60, x, -80) : c.moveTo(x, -80); } c.lineTo(150, -86); c.lineTo(-150, -86); c.closePath(); shape(c, '#c08a35', 1.6);
    for (const x of [-60, 0, 60]) { const y = x ? -139 : -148; c.beginPath(); c.arc(x, y - 4, 4.4, 0, TAU); shape(c, '#d9a64a', 1.4); c.beginPath(); c.moveTo(x - 2, y - 8); c.lineTo(x, y - 20); c.lineTo(x + 2, y - 8); shape(c, '#d9a64a', 1); }
  } },
  rack: { w: 90, h: 80, draw: (c) => {
    for (const x of [-34, 34]) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x * 0.92, -40); stroke(c, '#6b4529', 4); }
    for (let i = 0; i < 6; i++) { const x = -27 + i * 10.5, t = -60 - (i % 2) * 7; c.beginPath(); c.moveTo(x - 3, 0); c.lineTo(x + 2, t); stroke(c, '#8a5f36', 1.6); c.beginPath(); c.moveTo(x - 0.6, t); c.quadraticCurveTo(x - 1, t - 7, x + 3, t - 14); c.quadraticCurveTo(x + 6.4, t - 6, x + 4.4, t); c.closePath(); shape(c, '#b9bec2', 1.1); }
    c.beginPath(); c.moveTo(-36, -34); c.lineTo(36, -34); stroke(c, '#7d5231', 3.4);
    for (const x of [-17, 12]) { c.beginPath(); c.arc(x, -15, 12, 0, TAU); shape(c, '#6a3a22', 1.8); c.beginPath(); c.arc(x, -15, 8.6, 0, TAU); c.strokeStyle = '#c4913f'; c.lineWidth = 1.3; c.stroke(); c.fillStyle = '#d9a64a'; for (const [a, b] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) { c.beginPath(); c.arc(x + a, -15 + b, 1.4, 0, TAU); c.fill(); } }
  } },
  drum: { w: 80, h: 70, draw: (c, p) => {
    for (const [x, s] of [[-13, 1], [15, 0.8]]) {
      c.save(); c.translate(x, 0); c.scale(s, s);
      c.beginPath(); c.moveTo(-15, 0); c.lineTo(-9, -14); c.moveTo(15, 0); c.lineTo(9, -14); stroke(c, '#6b4529', 3);
      c.beginPath(); c.moveTo(-19, -36); c.bezierCurveTo(-20, -14, -9, -8, 0, -8); c.bezierCurveTo(9, -8, 20, -14, 19, -36); c.closePath(); shape(c, p.camp === 'foe' ? '#7c2320' : '#a8752f', 1.8);
      c.strokeStyle = '#efdcae'; c.lineWidth = 1.1; c.beginPath(); for (let i = -3; i <= 3; i++) { c.moveTo(i * 5.6, -35); c.lineTo(i * 3.6 + 2.6, -12); c.lineTo((i + 1) * 5.6, -35); } c.stroke();
      c.beginPath(); c.ellipse(0, -36, 19.4, 5, 0, 0, TAU); shape(c, '#e4cfa0', 1.7); c.beginPath(); c.ellipse(0, -36, 7, 1.9, 0, 0, TAU); c.fillStyle = '#4a3020'; c.fill(); c.restore();
    }
    for (const [x, a] of [[-24, 0.5], [24, -0.6]]) { c.save(); c.translate(x, -40); c.rotate(a); c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -16); stroke(c, '#8a5f36', 1.7); c.beginPath(); c.arc(0, -17, 3, 0, TAU); shape(c, '#d8c39a', 1.1); c.restore(); }
  } },
  brazier: { w: 50, h: 60, draw: (c) => {
    c.beginPath(); c.moveTo(-10, 0); c.lineTo(-2, -26); c.moveTo(10, 0); c.lineTo(2, -26); c.moveTo(0, 0); c.lineTo(0, -26); stroke(c, '#4c4650', 2.2);
    c.beginPath(); c.moveTo(-15, -37); c.quadraticCurveTo(-11, -24, 0, -24); c.quadraticCurveTo(11, -24, 15, -37); c.closePath(); shape(c, '#5a5560', 1.7); c.fillStyle = '#ff9a3a'; c.fillRect(-12, -37.6, 24, 2.4); c.fillStyle = '#8d8794'; c.fillRect(-14, -35, 28, 1.2);
  } },
  cart: { w: 150, h: 80, draw: (c, p) => {
    c.save(); if (p.broken) { c.translate(4, 5); c.rotate(0.24); }
    const wheel = (x: number, y: number) => { c.beginPath(); c.arc(x, y, 17, 0, TAU); c.strokeStyle = INKY; c.lineWidth = 6.4; c.stroke(); c.strokeStyle = '#7d5231'; c.lineWidth = 3.8; c.stroke(); c.beginPath(); for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI + 0.3; c.moveTo(x + Math.cos(a) * 15, y + Math.sin(a) * 15); c.lineTo(x - Math.cos(a) * 15, y - Math.sin(a) * 15); } stroke(c, '#7d5231', 2); c.beginPath(); c.arc(x, y, 4, 0, TAU); shape(c, '#b98b45', 1.2); };
    c.beginPath(); c.moveTo(-44, -26); c.lineTo(70, p.broken ? -14 : -4); stroke(c, '#6b4529', 4);
    if (!p.broken) for (const [x, y, r] of [[-22, -40, 11], [0, -39, 12], [20, -38, 9], [-8, -53, 9]]) { c.beginPath(); c.ellipse(x, y, r, r * 0.8, 0.2, 0, TAU); shape(c, '#b39a6a', 1.4); c.strokeStyle = 'rgba(40,24,14,0.6)'; c.lineWidth = 1; c.beginPath(); c.moveTo(x - r * 0.4, y - r * 0.6); c.lineTo(x + r * 0.2, y + r * 0.5); c.stroke(); }
    c.beginPath(); c.moveTo(-46, -44); c.lineTo(-42, -24); c.lineTo(36, -24); c.lineTo(40, -44); c.lineTo(34, -44); c.lineTo(31, -31); c.lineTo(-37, -31); c.lineTo(-40, -44); c.closePath(); shape(c, p.burning ? '#33201a' : '#80552f', 1.8);
    wheel(-4, -17); c.restore();
    if (p.broken) { c.save(); c.translate(52, -4); c.scale(1, 0.34); wheel(0, 0); c.restore(); }
  } },
  stakes: { w: 120, h: 60, draw: (c) => { // sharpened stakes, leaning at whoever comes
    c.beginPath(); c.moveTo(-48, -10); c.lineTo(48, -12); stroke(c, '#5a3a24', 4);
    for (let i = 0; i < 6; i++) { const x = -42 + i * 17, h = 34 + (i * 7) % 9; c.beginPath(); c.moveTo(x - 11, 0); c.lineTo(x - 5, 0); c.lineTo(x + 15, -h + 7); c.lineTo(x + 20, -h - 5); c.lineTo(x + 9, -h + 3); c.closePath(); shape(c, i % 2 ? '#80552f' : '#6b4529', 1.5); c.strokeStyle = '#d8b98a'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(x + 18.4, -h - 2.4); c.lineTo(x + 12, -h + 4); c.stroke(); }
  } },
  fallen: { w: 110, h: 60, draw: (c, p) => { // arms left lying: a shield, a spear standing, a helm, a torn cloth
    const r = dice(p.seed ?? 1), foe = r() < 0.5, k = COLOURS[foe ? 'foe' : 'ally'], sp = r(-26, 26), a = r(-0.4, 0.4);
    c.beginPath(); c.moveTo(-34 + r(0, 10), 0); c.quadraticCurveTo(-18, -6 - r(0, 4), 4, -2); c.quadraticCurveTo(14, -5, 26, 0); c.closePath(); shape(c, blend(k.cloth, '#2a1716', 0.25), 1.3);
    c.save(); c.translate(sp, 0); c.rotate(a); c.beginPath(); c.moveTo(0, 2); c.lineTo(0, -44); stroke(c, '#8a5f36', 1.7);
    if (r() < 0.6) { c.beginPath(); c.moveTo(1, -42); c.quadraticCurveTo(12, -40, 19, -34); c.lineTo(13, -31); c.lineTo(16, -26); c.quadraticCurveTo(7, -30, 1, -28); c.closePath(); shape(c, k.flag, 1.2); } else { c.beginPath(); c.moveTo(-2.4, -44); c.lineTo(0, -56); c.lineTo(2.4, -44); c.closePath(); shape(c, '#b9bec2', 1.1); }
    c.restore();
    c.save(); c.translate(-sp * 0.8 + 8, -4); c.rotate(r(-0.3, 0.3)); c.scale(1, 0.42); c.beginPath(); c.arc(0, 0, 13, 0, TAU); shape(c, '#6a3a22', 2.6); c.beginPath(); c.arc(0, 0, 9, 0, TAU); c.strokeStyle = '#c4913f'; c.lineWidth = 1.8; c.stroke(); c.fillStyle = '#d9a64a'; for (const [q, s] of [[-4, 0], [4, 0], [0, -4], [0, 4]]) { c.beginPath(); c.arc(q, s, 1.8, 0, TAU); c.fill(); } c.restore();
    c.save(); c.translate(r(-6, 34), -2); c.rotate(r(-0.2, 0.2)); c.beginPath(); c.moveTo(-15, 0); c.quadraticCurveTo(4, 3, 18, -7); c.quadraticCurveTo(4, 0, -14, -2.6); c.closePath(); shape(c, '#aeb4b9', 1.2); c.beginPath(); c.moveTo(-15, -5); c.lineTo(-15, 3); stroke(c, '#c4913f', 1.6); c.restore();
  } },
  roof: { w: 170, h: 120, draw: (c, p) => { // raw hides stretched over a frame
    const hw = ((p.w ?? 4) * 32) / 2, t = -96;
    for (const s of [-1, 1]) { c.beginPath(); c.moveTo(s * (hw - 4), 0); c.lineTo(s * (hw - 9), t + 4); stroke(c, '#6b4529', 5); c.beginPath(); c.moveTo(s * (hw - 7), t + 34); c.lineTo(s * (hw - 34), t + 6); stroke(c, '#5a3a24', 3); }
    c.beginPath(); c.moveTo(-hw - 2, t - 1); c.lineTo(hw + 2, t - 1); c.lineTo(hw + 6, t + 9); for (let i = 0; i < 8; i++) { const x = hw + 6 - (i + 1) * ((hw * 2 + 12) / 8); c.quadraticCurveTo(x + (hw * 2 + 12) / 16, t + 15 + (i % 3) * 4, x, t + 9 + (i % 2) * 2); } c.closePath(); shape(c, '#80553a', 1.9);
    c.save(); c.clip(); for (let i = 0; i < 5; i++) { c.fillStyle = i % 2 ? 'rgba(30,14,12,0.28)' : 'rgba(255,200,140,0.12)'; c.fillRect(-hw - 6 + i * (hw * 2 + 12) / 5, t - 4, (hw * 2 + 12) / 5 - 1.4, 30); } c.fillStyle = 'rgba(255,214,160,0.4)'; c.fillRect(-hw - 6, t - 1, hw * 2 + 12, 2); c.restore();
    for (const [x, a] of [[-38, -0.2], [-9, 0.12], [21, -0.1], [44, 0.2]]) { c.save(); c.translate(x, t); c.rotate(0.35 + a); c.beginPath(); c.moveTo(0, 2); c.lineTo(0, -15); stroke(c, '#a98a5c', 0.9); c.beginPath(); c.moveTo(-1.8, -11); c.lineTo(0, -17); c.lineTo(1.8, -11); c.fillStyle = '#e8dcc0'; c.fill(); c.restore(); } // what it has caught already
  } },
};

export class FieldBack {
  private strips: Strip[] = [];
  private kept = new Map<string, HTMLCanvasElement>();
  private wall: HTMLCanvasElement[] = [];
  private puff: HTMLCanvasElement | null = null;
  private res = 0;
  private time = 0;
  constructor(private level: LevelDef, private battle: () => Battle | null) {}

  private paint(res: number) {
    this.res = res;
    const strip = (depth: number, y: number, soft: number, n: number, draw: (c: C, k: number) => void): Strip => ({ depth, y, frames: Array.from({ length: n }, (_, k) => sheet(TW, SH, Math.max(0.6, Math.min(res, 2) * soft), (c) => { for (const dx of [-TW, 0, TW]) { c.save(); c.translate(dx, 0); draw(c, k); c.restore(); } })) });
    const G = SH - 60; // the ground line within a strip
    this.strips = [
      strip(0.05, HORIZON - G - 4, 0.6, 1, (c) => { // hills, and a fort along one of them
        const r = dice(61), hill = (y: number, amp: number, col: string, s: number) => { c.fillStyle = col; c.beginPath(); c.moveTo(0, SH); for (let x = 0; x <= TW; x += 12) { const u = (x / TW) * TAU; c.lineTo(x, y - amp * (0.5 + 0.3 * Math.sin(u * 2 + s) + 0.2 * Math.sin(u * 5 + s * 3))); } c.lineTo(TW, SH); c.fill(); };
        hill(G - 14, 56, '#a34a3c', 1.2);
        c.fillStyle = '#8a3b38'; const bx = 560, by = G - 44; c.fillRect(bx - 90, by - 12, 190, 40); for (let i = 0; i < 24; i++) c.fillRect(bx - 90 + i * 8, by - 16, 5, 5);
        for (const [x, h, w] of [[-84, 34, 20], [-34, 26, 16], [12, 46, 24], [58, 28, 16], [92, 36, 20]]) { c.fillRect(bx + x - w / 2, by - h, w, h + 20); c.beginPath(); c.moveTo(bx + x - w * 0.62, by - h); c.quadraticCurveTo(bx + x - w * 0.5, by - h - w * 0.8, bx + x, by - h - w * 0.95); c.quadraticCurveTo(bx + x + w * 0.5, by - h - w * 0.8, bx + x + w * 0.62, by - h); c.fill(); c.fillRect(bx + x - 0.8, by - h - w * 1.3, 1.6, 9); }
        hill(G + 4, 34, '#833338', 4.1); void r;
      }),
      strip(0.13, HORIZON - G - 3, 0.8, 1, (c) => { // the armies drawn up: block after block, and a wood of spears over each
        const r = dice(62); c.fillStyle = '#6d2a33'; c.beginPath(); c.moveTo(0, SH); for (let x = 0; x <= TW; x += 16) c.lineTo(x, G - 3 * Math.sin((x / TW) * TAU * 3)); c.lineTo(TW, SH); c.fill();
        for (let b = 0; b < 8; b++) {
          const x0 = b * 120 + r(4, 18), n = Math.round(r(13, 19)), col = b % 2 ? '#5d2430' : '#54303a', gear = '#7d3c3e';
          for (let row = 2; row >= 0; row--) for (let i = 0; i < n; i++) man(c, x0 + i * 5 + row * 2, G - 1 - row * 3.4 + r(-0.6, 0.6), 10.5, b % 2 ? -1 : 1, 0, blend(col, '#8a3b38', row * 0.16), gear);
          for (let i = 0; i < 3; i++) pennon(c, x0 + r(4, n * 5), G - 6, r(24, 36), 1, b % 2 ? '#a02a24' : '#3d8a80', col, 12);
        }
        elephant(c, 104, G + 1, 23, 1, 1, '#4c2431', '#2f6f68', '#c98a4a'); elephant(c, 470, G + 2, 25, -1, 0, '#4c2431', '#8e2620', '#c98a4a'); elephant(c, 812, G + 1, 22, -1, 2, '#4c2431', '#8e2620', '#c98a4a');
      }),
      strip(0.28, HORIZON - G + 7, 0.9, 3, (c, k) => { // the fighting
        const r = dice(63), col = '#401a27', gear = '#79414a'; c.fillStyle = '#4d1f2a'; c.beginPath(); c.moveTo(0, SH); for (let x = 0; x <= TW; x += 16) c.lineTo(x, G - 4 * Math.sin((x / TW) * TAU * 2 + 1)); c.lineTo(TW, SH); c.fill();
        elephant(c, 250, G + 2, 54, 1, k, '#3a1826', '#1f5f5a', '#c98f4c'); elephant(c, 716, G + 3, 58, -1, (k + 1) % 3, '#3a1826', '#7c1f1c', '#c98f4c');
        for (let i = 0; i < 44; i++) {
          const x = (i / 44) * TW + r(-7, 7), y = G + r(-3, 7), d = i % 2 ? -1 : 1, h = r(18, 21), kind = r(), pose = kind < 0.3 ? 1 : [2, 3, 4][(k + Math.floor(r(0, 3))) % 3];
          man(c, x + (kind < 0.3 ? k * 2.4 * d : 0), y - (kind < 0.3 && k === 1 ? 1.4 : 0), h, d, pose, blend(col, '#5a2632', r(0, 0.5)), gear);
        }
        for (let i = 0; i < 9; i++) pennon(c, i * 107 + r(0, 50), G + 2, r(44, 62), k === 1 ? 0.92 : 1, i % 2 ? '#9a2722' : '#2f7d76', col, 19 + k);
      }),
      strip(0.5, HORIZON - G + 19, 0.9, 3, (c, k) => { // nearest: black against the dust
        const r = dice(64), col = '#26101b'; c.fillStyle = '#301420'; c.beginPath(); c.moveTo(0, SH); for (let x = 0; x <= TW; x += 16) c.lineTo(x, G - 5 * Math.sin((x / TW) * TAU * 3 + 2)); c.lineTo(TW, SH); c.fill();
        const wreck = (x: number, d: number) => { c.save(); c.translate(x, G + 4); c.scale(d, 1); c.rotate(-0.24); c.fillStyle = c.strokeStyle = col; c.fillRect(-26, -20, 46, 8); c.lineWidth = 3; c.beginPath(); c.moveTo(18, -14); c.lineTo(48, -20); c.moveTo(-24, -20); c.lineTo(-28, -31); c.moveTo(0, -20); c.lineTo(-1, -30); c.stroke(); c.beginPath(); c.arc(-4, -8, 11, 0, TAU); c.stroke(); c.restore(); };
        wreck(120, 1); wreck(640, -1);
        for (let i = 0; i < 26; i++) { const x = r(0, TW), h = r(16, 40), a = r(-6, 6); c.strokeStyle = col; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x, G + 6); c.lineTo(x + a, G + 6 - h); c.stroke(); }
        for (let i = 0; i < 9; i++) {
          const x = i * 107 + r(10, 50), y = G + r(3, 9), h = 32, a = i % 3;
          if (a === 0) man(c, x + k * 5, y - (k === 1 ? 2 : 0), h, 1, 1, col, '#5a2c38');
          else { man(c, x, y, h, 1, [2, 3, 3][(k + i) % 3], col, '#6b3a44'); man(c, x + 25, y + 1, h, -1, [3, 4, 2][(k + i) % 3], col, '#6b3a44'); }
        }
        for (let i = 0; i < 4; i++) pennon(c, i * 240 + r(30, 120), G + 5, r(66, 88), 1, i % 2 ? '#6e1c1c' : '#1d5651', col, 28 + k * 1.4);
      }),
    ];
    this.puff = sheet(128, 128, 1, (c) => { const r = dice(65); for (let i = 0; i < 16; i++) { const a = r(0, TAU), q = r(0, 34), x = 64 + Math.cos(a) * q, y = 64 + Math.sin(a) * q * 0.8, R = r(14, 28), g = c.createRadialGradient(x, y, 1, x, y, R); g.addColorStop(0, 'rgba(44,20,30,0.34)'); g.addColorStop(1, 'rgba(44,20,30,0)'); c.fillStyle = g; c.fillRect(0, 0, 128, 128); } });
    this.kept.clear();
    this.wall = [0, 1].map((k) => sheet(240, 330, Math.min(res, 2), (c) => { c.translate(170, 290); this.palisade(c, k === 1); }));
  }

  drawBack(ctx: C, cam: Camera, viewW: number, viewH: number, dt: number) {
    const m = ctx.getTransform(), res = clamp(Math.ceil((m.a / cam.cineZoom) * 2) / 2, 1, 3);
    if (res !== this.res || !this.strips.length) this.paint(res);
    this.time += dt;
    const t = this.time, left = cam.x - viewW / 2, up = (this.level.map.pxH - viewH / 2 - cam.y); // (the picture rises a little when he jumps)
    const sky = ctx.createLinearGradient(0, 0, 0, HORIZON + 10);
    for (const [k, col] of [[0, '#3b1b38'], [0.3, '#7a2c3f'], [0.6, '#cf5a35'], [0.84, '#f39a48'], [1, '#ffd081']] as const) sky.addColorStop(k, col);
    ctx.fillStyle = sky; ctx.fillRect(0, 0, viewW, HORIZON + 30);
    const sx = viewW * 0.66 - left * 0.012, sy = HORIZON - 42 + up * 0.03; // the sun, going down behind the smoke
    glow(ctx, sx, sy, 230, '255,196,110', 0.6);
    ctx.fillStyle = '#ffe9b8'; ctx.beginPath(); ctx.arc(sx, sy, 27, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(207,90,53,0.5)'; for (const [y, h] of [[6, 2.4], [13, 3.4], [21, 4]]) ctx.fillRect(sx - 30, sy + y, 60, h);
    for (let i = 0; i < 7; i++) { // long bars of cloud, lit from under
      const w = 190 + hash2(i, 5) * 210, span = viewW + 500, x = ((((hash2(i, 6) * span - left * 0.02 - t * (1 + i * 0.4)) % span) + span) % span) - 300, y = 16 + i * 21 + up * 0.02;
      ctx.fillStyle = `rgba(70,26,48,${0.34 - i * 0.03})`; ctx.beginPath(); ctx.ellipse(x + w / 2, y, w / 2, 6 + hash2(i, 7) * 6, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,176,104,0.3)'; ctx.beginPath(); ctx.ellipse(x + w / 2 + 8, y + 5, w * 0.42, 2.2, 0, 0, TAU); ctx.fill();
    }
    this.strips.forEach((s, i) => {
      if (i === 1 || i === 2) this.smoke(ctx, viewW, left, up, t, i);
      if (i === 2) this.flights(ctx, viewW, left, up, t);
      const y = s.y + up * s.depth, x0 = (((-left * s.depth) % TW) + TW) % TW - TW, f = s.frames[s.frames.length > 1 ? Math.floor(t * 5 + i) % s.frames.length : 0];
      for (let x = x0; x < viewW; x += TW) if (x + TW > 0) ctx.drawImage(f, x, y, TW, SH);
      if (i === 2) this.fires(ctx, viewW, left, up, t);
      const g = ctx.createLinearGradient(0, HORIZON - 70 + i * 18, 0, HORIZON + 40 + i * 24), a = [0.34, 0.3, 0.26, 0.12][i]; // the dust hanging over it
      g.addColorStop(0, 'rgba(255,170,96,0)'); g.addColorStop(0.75, `rgba(255,166,96,${a})`); g.addColorStop(1, `rgba(190,96,68,${a})`);
      ctx.fillStyle = g; ctx.fillRect(0, HORIZON - 70 + i * 18, viewW, 160 - i * 18); // (below that is the ground)
    });
    ctx.fillStyle = '#301420'; ctx.fillRect(0, HORIZON + 90, viewW, viewH);
  }

  /** Columns of smoke from things on fire over there, leaning with the wind. */
  private smoke(c: C, viewW: number, left: number, up: number, t: number, i: number) {
    const d = i === 1 ? 0.09 : 0.2, span = 700;
    for (let k = -1; k <= Math.ceil(viewW / span); k++) {
      const n = k + Math.floor((left * d) / span), x0 = n * span - left * d + 120 + hash2(n, 71 + i) * 330;
      if (x0 < -260 || x0 > viewW + 120) continue;
      for (let j = 0; j < 11; j++) {
        const u = ((j / 11 + t * 0.022) % 1), s = 24 + u * 118, x = x0 + u * u * 150 + Math.sin(t * 0.3 + j * 2) * 5, y = HORIZON - 6 + i * 6 + up * d - u * 210;
        c.globalAlpha = Math.min(1, u * 6) * (1 - u) * (i === 1 ? 0.75 : 0.95); c.drawImage(this.puff!, x - s / 2, y - s / 2, s, s);
      }
    }
    c.globalAlpha = 1;
  }
  /** Now and then a flight of arrows from one side of the far field to the other. */
  private flights(c: C, viewW: number, left: number, up: number, t: number) {
    for (let k = 0; k < 2; k++) {
      const cyc = 7.5 + k * 3.1, n = Math.floor(t / cyc), u = (t % cyc) / 2.6;
      if (u > 1) continue;
      const dir = n % 2 ? 1 : -1, x0 = hash2(n, 90 + k) * viewW - ((left * 0.16) % 200), base = HORIZON + 6 + up * 0.16;
      c.strokeStyle = 'rgba(50,20,30,0.8)'; c.lineWidth = 1; c.beginPath();
      for (let i = 0; i < 26; i++) { const v = clamp(u * 1.15 - hash2(i, 91) * 0.13, 0, 1); if (v <= 0 || v >= 1) continue; const x = x0 + dir * (v * 270 - 135) + hash2(i, 92) * 46, y = base - Math.sin(v * Math.PI) * (92 + hash2(i, 93) * 16), a = Math.cos(v * Math.PI) * 0.95; c.moveTo(x, y); c.lineTo(x - dir * 5 * Math.cos(a), y + 5 * Math.sin(a)); }
      c.stroke();
    }
  }
  private fires(c: C, viewW: number, left: number, up: number, t: number) {
    const span = 420, d = 0.28;
    for (let k = -1; k <= Math.ceil(viewW / span) + 1; k++) { const n = k + Math.floor((left * d) / span), x = n * span - left * d + hash2(n, 77) * 300, y = HORIZON + 8 + up * d, s = 9 + hash2(n, 78) * 9; if (x < -60 || x > viewW + 60) continue; glow(c, x, y - 8, s * 4.5, '255,140,60', 0.42 + 0.08 * Math.sin(t * 9 + n)); drawFlames(c, x, y, s, s * 1.9, t, n * 3 + 1, 0.9); }
  }

  // ───────────────────────── his own ground
  drawWall(ctx: C, v: Rect) {
    if (!this.strips.length) this.paint(2);
    const t = this.time;
    for (const p of this.level.props ?? []) {
      const s = p.s ?? 1;
      if (p.x < v.x - 220 || p.x > v.x + v.w + 220) continue;
      if (p.kind === 'flag') { if (p.broken) { ctx.save(); ctx.translate(p.x, p.y + 2); ctx.rotate(-0.5); drawFlag(ctx, 0, 0, 58, 1, t * 0.4 + p.x, COLOURS[p.camp ?? 'foe'], 26, 16); ctx.restore(); } else drawFlag(ctx, p.x, p.y + 2, 104 * s, this.taken(p) ? -1 : p.camp === 'ally' ? -1 : 1, t + p.x, COLOURS[this.taken(p) ? 'ally' : p.camp ?? 'foe'], 42 * s, 24 * s); continue; }
      const P = PAINT[p.kind]!, key = `${p.kind}:${p.seed}:${p.camp}:${p.broken}:${p.burning}`;
      if (!this.kept.has(key)) this.kept.set(key, sheet(P.w, P.h + 12, Math.min(this.res, 2) * 1.2, (c) => { c.translate(P.w / 2, P.h); P.draw(c, p); }));
      ctx.drawImage(this.kept.get(key)!, p.x - (P.w / 2) * s, p.y + 2 - P.h * s, P.w * s, (P.h + 12) * s);
      if (p.kind === 'brazier') { glow(ctx, p.x, p.y - 44, 74 + 4 * Math.sin(t * 11 + p.x), '255,160,70', 0.5); drawFlames(ctx, p.x, p.y - 34, 13, 25, t, p.x, 1); }
      if (p.burning) { const w = p.kind === 'tent' ? 52 : 30; glow(ctx, p.x, p.y - 40, 130, '255,130,50', 0.42 + 0.05 * Math.sin(t * 9)); for (const [o, k] of [[-0.55, 0.7], [0, 1], [0.6, 0.8]]) drawFlames(ctx, p.x + o * w, p.y - (p.kind === 'tent' ? 34 : 14), w * 0.5 * k, w * 1.15 * k, t + o, p.x + o * 9, 0.95); }
    }
    const gate = this.level.battle?.gate;
    if (gate) { const x = gate.x0 * 32, y = (gate.y1 + 1) * 32; if (x > v.x - 260 && x < v.x + v.w + 260) ctx.drawImage(this.wall[this.battle()?.open ? 1 : 0], x - 170, y - 290, 240, 330); }
  }
  /** The enemy's flags come down as his camp is taken. */
  private taken(p: Prop) { return p.camp === 'foe' && !!this.battle()?.won; }

  /** The palisade, its gate at (0..64, 0): sharpened logs, lashed; a deck out in front on struts; the gate below, or the hole where it was. */
  private palisade(c: C, open: boolean) {
    const log = (x: number, y0: number, y1: number, w: number, col: string, tip = true) => { c.beginPath(); c.moveTo(x - w / 2, y0); c.lineTo(x - w / 2, y1 + (tip ? 12 : 0)); if (tip) c.lineTo(x, y1 - 3); c.lineTo(x + w / 2, y1 + (tip ? 12 : 0)); c.lineTo(x + w / 2, y0); c.closePath(); shape(c, col, 1.7); c.fillStyle = 'rgba(255,196,126,0.2)'; c.fillRect(x + w / 2 - 3.4, y1 + 14, 2, y0 - y1 - 15); };
    const cols = ['#6b4529', '#5d3a24', '#77502f'];
    if (open) { c.fillStyle = 'rgba(20,9,12,0.45)'; c.fillRect(4, -160, 56, 162); }
    for (let i = 0; i < 6; i++) if (!open || i === 0 || i === 5) log(6 + i * 10.4, 4, -236 - ((i * 37) % 17), 11, cols[i % 3]); else log(6 + i * 10.4, -158, -236 - ((i * 37) % 17), 11, cols[i % 3]);
    // the gate: two planked leaves, barred with iron
    if (!open) {
      c.beginPath(); c.rect(-3, -156, 70, 158); shape(c, '#4a2d1b', 2);
      for (let i = 0; i < 6; i++) { c.fillStyle = i % 2 ? '#7a4e2c' : '#6b4327'; c.fillRect(-1 + i * 11.2, -154, 10, 154); }
      for (const y of [-134, -84, -32]) { c.fillStyle = INKY; c.fillRect(-5, y - 5, 74, 11); c.fillStyle = '#6d6770'; c.fillRect(-4, y - 4, 72, 9); c.fillStyle = '#c9c3c8'; for (let i = 0; i < 6; i++) { c.beginPath(); c.arc(4 + i * 11.4, y, 1.9, 0, TAU); c.fill(); } }
      c.beginPath(); for (let i = 0; i < 4; i++) { c.moveTo(-4, -116 + i * 26); c.lineTo(-17, -112 + i * 26); c.lineTo(-4, -106 + i * 26); } shape(c, '#8d8794', 1.3); // spikes, against elephants
    } else for (const [x, h, a] of [[2, 34, -0.2], [12, 18, 0.3], [53, 26, -0.25], [62, 40, 0.1]]) { c.save(); c.translate(x, 2); c.rotate(a); c.beginPath(); c.moveTo(-5, 0); c.lineTo(-4, -h); c.lineTo(0, -h + 7); c.lineTo(4, -h - 5); c.lineTo(5, 0); c.closePath(); shape(c, '#6b4327', 1.5); c.restore(); }
    c.beginPath(); c.rect(-6, -166, 78, 11); shape(c, '#80552f', 1.8);
    // the deck (its top at -192), with a breastwork of hides
    for (const x of [-116, -66]) { c.beginPath(); c.moveTo(-2, -110); c.lineTo(x, -166); stroke(c, '#5a3a24', 5); }
    c.beginPath(); c.rect(-129, -192, 132, 11); shape(c, open ? '#5d3a24' : '#80552f', 1.9); c.beginPath(); for (let i = 0; i < 6; i++) { c.rect(-126 + i * 21, -181, 9, 17); } shape(c, '#5a3a24', 1.5); c.beginPath(); c.rect(-129, -168, 132, 7); shape(c, '#6b4529', 1.6);
    for (const x of [14, 50]) drawFlag(c, x, -232, 54, -1, x, COLOURS.foe, 26, 16);
  }
}
