import { Camera } from '../core/camera';
import { hash2 } from '../core/rng';
import { Rect, TAU, Vec, clamp } from '../core/math';
import type { LevelDef, Storey } from '../level/level01';
import { C, blend, dice } from './jungle';
import { drawFlames, glow } from './fire';

/**
 * Inside the keep: an old hill fort at night. Two things lie behind the fight.
 *
 * Outside: the sky, the moon, the hills and the fort's other towers, far off, moving slowly (`drawBack`). It is only
 * seen through the windows. The wall: the back of the room itself, moving with the level (`drawWall`). Each storey
 * has its own wall, made of two bays painted once and laid in turn from end to end, with its windows cut right
 * through to the sky. The fire of the torches, and the dust in the moonlight, are drawn live.
 */
type Kind = Storey['kind'];
const BAY = 384;
interface Torch { x: number; y: number; s: number }
interface Bay { cv: HTMLCanvasElement; torches: Torch[]; shafts: { x: number; y: number; w: number }[] }

/** wall stone (lit, in shade), trim, and the cloth of each storey */
const LOOK: Record<Kind, { a: string; b: string; trim: string; cloth: string; cloth2: string }> = {
  gate: { a: '#54443f', b: '#33292c', trim: '#7d6450', cloth: '#7c2a24', cloth2: '#c08a3e' },
  armoury: { a: '#4c4347', b: '#2f2a32', trim: '#75655a', cloth: '#31506a', cloth2: '#b9923f' },
  lamps: { a: '#614036', b: '#38272c', trim: '#a0744a', cloth: '#8a3b22', cloth2: '#e0a24a' },
  gallery: { a: '#574a52', b: '#352f3c', trim: '#91765f', cloth: '#5d3a5e', cloth2: '#c9a15a' },
  throne: { a: '#623733', b: '#35212a', trim: '#b98a48', cloth: '#8e2429', cloth2: '#efb950' },
};
const MOON = '176,202,240';

/** A lobed arch: straight sides to the spring, then a pointed head cut into scallops. Its foot is on `base`. */
function arch(c: C, x: number, base: number, w: number, h: number, lobes = 7, cusp = 0.16) {
  const r = w / 2, spring = base - (h - w * 0.62), top = base - h;
  const at = (k: number): Vec => { // along the head, left spring to right spring
    const s = k < 0.5 ? -1 : 1, q = k < 0.5 ? k * 2 : (1 - k) * 2, u = 1 - q;
    return { x: x + s * r * Math.pow(u, 0.72) * (0.985 + 0.015 * u), y: spring - (spring - top) * Math.pow(q, 0.86) * (1 - 0.04 * u) };
  };
  c.moveTo(x - r, base); c.lineTo(x - r, spring);
  for (let i = 0; i < lobes; i++) {
    const p = at(i / lobes), q = at((i + 1) / lobes), mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2, dx = mx - x, dy = my - spring - 2, l = Math.hypot(dx, dy) || 1, d = Math.hypot(q.x - p.x, q.y - p.y);
    c.quadraticCurveTo(mx + (dx / l) * d * cusp * 2.6, my + (dy / l) * d * cusp * 2.6, q.x, q.y);
  }
  c.lineTo(x + r, base); c.closePath();
}

/** A hole right through the wall to the night, in the shape given; then what stands in it. */
function hole(c: C, shape: () => void, screen: (() => void) | null, trim: string, dark: string) {
  c.save(); c.beginPath(); shape(); c.lineWidth = 11; c.strokeStyle = trim; c.stroke(); c.lineWidth = 5; c.strokeStyle = dark; c.stroke(); c.restore();
  c.save(); c.globalCompositeOperation = 'destination-out'; c.fillStyle = '#000'; c.beginPath(); shape(); c.fill(); c.restore();
  if (screen) { c.save(); c.beginPath(); shape(); c.clip(); screen(); c.restore(); }
}
/** A pierced stone screen (six-pointed stars). */
function jaali(c: C, x0: number, y0: number, x1: number, y1: number, s: number, col: string, lw = 2.2) {
  c.strokeStyle = col; c.lineWidth = lw;
  const H = y1 - y0, k = Math.tan(Math.PI / 3);
  c.beginPath();
  for (let y = y0; y <= y1; y += s * k * 0.5) { c.moveTo(x0, y); c.lineTo(x1, y); }
  for (let x = x0 - H / k; x <= x1 + H / k; x += s) { c.moveTo(x, y0); c.lineTo(x + H / k, y1); c.moveTo(x, y0); c.lineTo(x - H / k, y1); }
  c.stroke();
}
function stone(c: C, h: number, seed: number, a: string, b: string, row = 26) {
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, blend(b, '#0c090d', 0.45)); g.addColorStop(0.3, b); g.addColorStop(0.75, a); g.addColorStop(1, b);
  c.fillStyle = g; c.fillRect(0, 0, BAY, h);
  const r = dice(seed);
  for (let y = h % row - row, n = 0; y < h; y += row, n++) {
    const cells = 7, w = BAY / cells, off = (n % 2) * w * 0.5;
    for (let i = 0; i < cells; i++) {
      const x = i * w + off, v = r(-1, 1);
      c.fillStyle = v > 0 ? `rgba(255,214,170,${0.05 * v})` : `rgba(10,6,14,${-0.16 * v})`;
      for (const d of [0, -BAY]) c.fillRect(x + d + 0.8, y + 0.8, w - 1.6, row - 1.6);
      c.fillStyle = 'rgba(12,8,14,0.32)'; for (const d of [0, -BAY]) c.fillRect(x + d, y, 1.1, row);
      if (r() < 0.12) { c.strokeStyle = 'rgba(12,8,14,0.4)'; c.lineWidth = 0.9; c.beginPath(); c.moveTo(x + 6, y + 3); c.lineTo(x + 12 + r(0, 10), y + row * 0.5); c.lineTo(x + 10 + r(0, 14), y + row - 2); c.stroke(); }
    }
    c.fillStyle = 'rgba(12,8,14,0.34)'; c.fillRect(0, y, BAY, 1.2);
    c.fillStyle = 'rgba(255,220,180,0.05)'; c.fillRect(0, y + 1.2, BAY, 0.8);
  }
}
/** A column on the seam between two bays: bell foot, faceted shaft, a bracket capital spreading under the ceiling. */
function column(c: C, x: number, h: number, w: number, L: typeof LOOK.gate, gilt = false) {
  const body = (x0: number, y0: number, ww: number, hh: number) => {
    const g = c.createLinearGradient(x0, 0, x0 + ww, 0);
    g.addColorStop(0, blend(L.b, '#0c090d', 0.35)); g.addColorStop(0.35, blend(L.a, L.trim, 0.6)); g.addColorStop(0.6, L.a); g.addColorStop(1, blend(L.b, '#0c090d', 0.45));
    c.fillStyle = g; c.fillRect(x0, y0, ww, hh);
  };
  c.fillStyle = 'rgba(8,5,10,0.35)'; c.fillRect(x - w / 2 - 7, 0, w + 20, h); // its shade on the wall
  body(x - w / 2, 34, w, h - 34);
  for (const k of [-0.18, 0.18]) { c.fillStyle = 'rgba(12,8,12,0.28)'; c.fillRect(x + w * k - 0.6, 60, 1.2, h - 106); }
  body(x - w * 0.78, h - 20, w * 1.56, 20); body(x - w * 0.66, h - 34, w * 1.32, 14);
  const trim = gilt ? L.cloth2 : L.trim;
  c.fillStyle = trim; for (const y of [h - 36, h - 21, 56, 92]) c.fillRect(x - w * (y > h - 30 ? 0.8 : 0.62), y, w * (y > h - 30 ? 1.6 : 1.24), 2.2);
  if (gilt) { c.strokeStyle = trim; c.lineWidth = 1.2; for (let y = 64; y < 90; y += 9) { c.beginPath(); for (let i = -2; i <= 2; i++) c.ellipse(x + i * w * 0.22, y + 5, w * 0.1, 4, 0, 0, TAU); c.stroke(); } }
  // brackets
  c.fillStyle = blend(L.b, '#0c090d', 0.2);
  for (const s of [-1, 1]) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x + s * w * 2.1, 0); c.lineTo(x + s * w * 2.0, 9); c.quadraticCurveTo(x + s * w * 1.5, 11, x + s * w * 1.25, 21); c.quadraticCurveTo(x + s * w * 0.9, 24, x + s * w * 0.6, 40); c.lineTo(x, 40); c.closePath(); c.fill(); c.strokeStyle = trim; c.lineWidth = 1.1; c.stroke(); }
}
function banner(c: C, x: number, y: number, w: number, h: number, L: typeof LOOK.gate, seed: number) {
  const r = dice(seed), tail = h * 0.16;
  c.fillStyle = '#1a1214'; c.fillRect(x - w / 2 - 5, y - 3, w + 10, 3.4);
  c.beginPath(); c.moveTo(x - w / 2, y); c.lineTo(x + w / 2, y); c.lineTo(x + w / 2 + 1, y + h); c.lineTo(x, y + h - tail); c.lineTo(x - w / 2 - 1, y + h); c.closePath();
  c.fillStyle = L.cloth; c.fill();
  c.save(); c.clip();
  for (let i = 0; i < 4; i++) { const q = x - w / 2 + r(0, w); c.fillStyle = i % 2 ? 'rgba(10,4,10,0.22)' : 'rgba(255,200,150,0.08)'; c.beginPath(); c.moveTo(q, y); c.quadraticCurveTo(q + 5, y + h / 2, q - 2, y + h); c.lineTo(q + 6, y + h); c.quadraticCurveTo(q + 12, y + h / 2, q + 5, y); c.fill(); }
  c.strokeStyle = L.cloth2; c.lineWidth = 1.6; c.strokeRect(x - w / 2 + 4, y - 5, w - 8, h * 2);
  // a sun: a plain sign, nobody's in particular
  const sy = y + h * 0.36, R = w * 0.2; c.fillStyle = L.cloth2; c.beginPath(); c.arc(x, sy, R, 0, TAU); c.fill();
  c.beginPath(); for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; c.moveTo(x + Math.cos(a - 0.12) * R * 1.2, sy + Math.sin(a - 0.12) * R * 1.2); c.lineTo(x + Math.cos(a) * R * (i % 2 ? 1.65 : 1.95), sy + Math.sin(a) * R * (i % 2 ? 1.65 : 1.95)); c.lineTo(x + Math.cos(a + 0.12) * R * 1.2, sy + Math.sin(a + 0.12) * R * 1.2); } c.fill();
  c.restore();
}
/** A round shield with two talwars crossed behind it. */
function trophy(c: C, x: number, y: number, r: number, L: typeof LOOK.gate) {
  for (const s of [-1, 1]) {
    c.save(); c.translate(x, y); c.scale(s, 1); c.rotate(-0.75);
    c.strokeStyle = '#1b1518'; c.lineWidth = 5; c.lineCap = 'round'; c.beginPath(); c.moveTo(-r * 1.7, 0); c.quadraticCurveTo(r * 0.6, r * 0.45, r * 2.1, -r * 0.35); c.stroke();
    c.strokeStyle = '#8d97a3'; c.lineWidth = 2.8; c.stroke();
    c.strokeStyle = L.cloth2; c.lineWidth = 3; c.beginPath(); c.moveTo(-r * 1.25, -5); c.lineTo(-r * 1.25, 7); c.stroke();
    c.restore();
  }
  c.fillStyle = '#17110f'; c.beginPath(); c.arc(x, y, r + 1.8, 0, TAU); c.fill();
  const g = c.createRadialGradient(x - r * 0.35, y - r * 0.4, 1, x, y, r); g.addColorStop(0, '#8a5a3c'); g.addColorStop(1, '#3a231c');
  c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
  c.strokeStyle = L.cloth2; c.lineWidth = 1.6; c.beginPath(); c.arc(x, y, r * 0.84, 0, TAU); c.stroke();
  c.fillStyle = L.cloth2; for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { c.beginPath(); c.arc(x + a * r * 0.32, y + b * r * 0.32, r * 0.13, 0, TAU); c.fill(); }
}
function spears(c: C, x: number, floor: number, n: number, h: number) {
  c.fillStyle = '#251915'; c.fillRect(x - 5, floor - h * 0.62, n * 13 + 6, 5); c.fillRect(x - 5, floor - 16, n * 13 + 6, 5);
  for (let i = 0; i < n; i++) {
    const q = x + i * 13, t = floor - h + (i % 2) * 9;
    c.strokeStyle = '#17100e'; c.lineWidth = 3.6; c.beginPath(); c.moveTo(q, floor); c.lineTo(q + 3, t); c.stroke();
    c.strokeStyle = '#6d4b32'; c.lineWidth = 1.8; c.stroke();
    c.fillStyle = '#a3adb8'; c.strokeStyle = '#17100e'; c.lineWidth = 1; c.beginPath(); c.moveTo(q + 3.5, t - 19); c.quadraticCurveTo(q + 8, t - 8, q + 4.6, t); c.lineTo(q + 1.4, t); c.quadraticCurveTo(q - 1.4, t - 8, q + 3.5, t - 19); c.fill(); c.stroke();
  }
}
function curtain(c: C, x: number, y: number, w: number, h: number, L: typeof LOOK.gate, side: number) {
  c.beginPath(); c.moveTo(x, y); c.lineTo(x + side * w, y);
  c.bezierCurveTo(x + side * w * 0.95, y + h * 0.35, x + side * w * 0.3, y + h * 0.5, x + side * w * 0.28, y + h * 0.6);
  c.quadraticCurveTo(x + side * w * 0.5, y + h * 0.8, x + side * w * 0.42, y + h); c.lineTo(x, y + h); c.closePath();
  c.fillStyle = L.cloth; c.fill(); c.strokeStyle = '#1d1016'; c.lineWidth = 1.6; c.stroke();
  c.save(); c.clip(); c.lineWidth = 2.4;
  for (let i = 1; i < 6; i++) { const u = (i / 6) * w * side; c.strokeStyle = i % 2 ? 'rgba(14,5,12,0.3)' : 'rgba(255,190,150,0.13)'; c.beginPath(); c.moveTo(x + u, y); c.quadraticCurveTo(x + u * 0.8, y + h * 0.4, x + u * 0.28, y + h * 0.6); c.quadraticCurveTo(x + u * 0.42, y + h * 0.8, x + u * 0.4, y + h); c.stroke(); }
  c.restore();
  c.fillStyle = L.cloth2; c.fillRect(Math.min(x, x + side * w * 0.32), y + h * 0.58, w * 0.32, 4.5);
}
/** a frieze under the ceiling, a skirting at the foot */
function friezes(c: C, h: number, L: typeof LOOK.gate) {
  c.fillStyle = blend(L.b, '#0c090d', 0.3); c.fillRect(0, h - 15, BAY, 15); c.fillStyle = L.trim; c.fillRect(0, h - 16.5, BAY, 1.8);
  const y = 44; c.fillStyle = 'rgba(12,8,14,0.3)'; c.fillRect(0, y, BAY, 17); c.fillStyle = L.trim; c.fillRect(0, y - 1.6, BAY, 1.8); c.fillRect(0, y + 17, BAY, 1.8);
  c.strokeStyle = blend(L.trim, L.b, 0.25); c.lineWidth = 1.4; c.beginPath();
  for (let x = 0; x < BAY; x += 24) { c.moveTo(x + 2, y + 15); c.quadraticCurveTo(x + 12, y - 6, x + 22, y + 15); c.moveTo(x + 12, y + 14); c.lineTo(x + 12, y + 7); }
  c.stroke();
}

function paintBay(kind: Kind, variant: number, h: number, s: number): Bay {
  const cv = document.createElement('canvas'); cv.width = Math.ceil(BAY * s); cv.height = Math.ceil(h * s);
  const c = cv.getContext('2d')!; c.setTransform(s, 0, 0, s, 0, 0); c.lineJoin = 'round';
  const L = LOOK[kind], M = BAY / 2, dark = '#140e13', torches: Torch[] = [], shafts: Bay['shafts'] = [];
  stone(c, h, 700 + kind.length * 13 + variant, L.a, L.b, kind === 'gate' ? 34 : 26);
  friezes(c, h, L);
  const torch = (x: number, y: number, k = 1) => torches.push({ x, y, s: k });
  const recess = (x: number, w: number, hh: number) => { // a blind arch, sunk in the wall
    c.beginPath(); arch(c, x, h - 15, w, hh); c.strokeStyle = L.trim; c.lineWidth = 9; c.stroke(); c.strokeStyle = dark; c.lineWidth = 3; c.stroke();
    const g = c.createLinearGradient(0, h - hh, 0, h); g.addColorStop(0, '#120c12'); g.addColorStop(1, blend(L.b, '#120c12', 0.35)); c.fillStyle = g; c.fill();
  };
  if (kind === 'gate') {
    if (!variant) { // the great door, shut, its iron teeth out against elephants
      recess(M, 190, h - 92);
      c.save(); c.beginPath(); arch(c, M, h - 15, 178, h - 98); c.clip();
      for (let i = 0; i < 9; i++) { c.fillStyle = i % 2 ? '#4a3022' : '#41291d'; c.fillRect(M - 90 + i * 20, 0, 19.2, h); }
      for (const y of [h - 60, h - 118, h - 176]) { c.fillStyle = '#1d1a1f'; c.fillRect(M - 92, y, 184, 12); for (let x = M - 84; x < M + 90; x += 20) { c.fillStyle = '#7d828c'; c.beginPath(); c.moveTo(x, y + 6); c.lineTo(x + 3.6, y + 1); c.lineTo(x + 8, y + 6); c.lineTo(x + 3.6, y + 11); c.fill(); } }
      c.fillStyle = '#120c10'; c.fillRect(M - 1.4, 0, 2.8, h); c.restore();
      torch(M - 132, h - 150); torch(M + 132, h - 150);
    } else {
      for (const q of [-78, 78]) { hole(c, () => arch(c, M + q, 236, 54, 128, 5), () => { c.strokeStyle = '#17131a'; c.lineWidth = 4; c.beginPath(); for (let i = -1; i <= 1; i++) { c.moveTo(M + q + i * 14, 90); c.lineTo(M + q + i * 14, 240); } c.moveTo(M + q - 40, 176); c.lineTo(M + q + 40, 176); c.stroke(); }, L.trim, dark); shafts.push({ x: M + q, y: 130, w: 46 }); }
      banner(c, M, 84, 62, 176, L, 5); torch(M - 140, h - 150);
    }
  } else if (kind === 'armoury') {
    if (!variant) {
      trophy(c, M, 128, 27, L); spears(c, M - 152, h - 15, 6, 150); spears(c, M + 88, h - 15, 6, 150);
      c.fillStyle = '#241814'; c.fillRect(M - 52, h - 66, 104, 6); c.fillRect(M - 46, h - 60, 6, 46); c.fillRect(M + 40, h - 60, 6, 46); // a bench of helmets
      for (const q of [-32, 0, 32]) { c.fillStyle = '#15100f'; c.beginPath(); c.arc(M + q, h - 67, 12.5, Math.PI, 0); c.fill(); c.fillStyle = '#77808c'; c.beginPath(); c.arc(M + q, h - 67, 11, Math.PI, 0); c.fill(); c.fillStyle = L.cloth2; c.fillRect(M + q - 11, h - 70, 22, 2.4); c.fillRect(M + q - 0.9, h - 86, 1.8, 8); }
      torch(M - 74, 170); torch(M + 74, 170);
    } else {
      hole(c, () => arch(c, M, 208, 108, 116, 7), () => jaali(c, M - 60, 80, M + 60, 214, 16, '#2b2229', 3), L.trim, dark); shafts.push({ x: M, y: 140, w: 92 });
      trophy(c, M - 122, 142, 20, L); trophy(c, M + 122, 142, 20, L); spears(c, M - 44, h - 15, 7, 78);
    }
  } else if (kind === 'lamps') {
    if (!variant) {
      hole(c, () => arch(c, M, h - 60, 176, h - 128, 9), () => { jaali(c, M - 92, 60, M + 92, h - 56, 22, '#3a2422', 4); c.fillStyle = '#3a2422'; c.fillRect(M - 92, h - 168, 184, 7); c.fillRect(M - 3, 60, 6, h); }, L.trim, dark); shafts.push({ x: M, y: 190, w: 150 });
      torch(M - 126, h - 190, 0.9); torch(M + 126, h - 190, 0.9);
    } else {
      for (const q of [-92, 0, 92]) { recess(M + q, 72, h - 170); }
      for (const q of [-92, 0, 92]) { c.fillStyle = L.cloth2; c.beginPath(); c.ellipse(M + q, h - 92, 11, 4, 0, 0, TAU); c.fill(); c.fillStyle = '#5d3a1c'; c.fillRect(M + q - 2, h - 90, 4, 60); c.beginPath(); c.ellipse(M + q, h - 28, 14, 5, 0, 0, TAU); c.fill(); torch(M + q, h - 95, 0.55); }
      for (const q of [-46, 46]) banner(c, M + q, 78, 34, 116, L, 9);
    }
  } else if (kind === 'gallery') {
    if (!variant) { // a balcony window, open to the night
      hole(c, () => arch(c, M, h - 74, 150, h - 146, 9), null, L.trim, dark); shafts.push({ x: M, y: 170, w: 140 });
      c.fillStyle = blend(L.a, L.trim, 0.25); c.fillRect(M - 92, h - 80, 184, 8); c.fillRect(M - 92, h - 22, 184, 7); // its rail
      for (let x = M - 84; x <= M + 84; x += 14) { c.beginPath(); c.moveTo(x - 3, h - 72); c.quadraticCurveTo(x - 7, h - 40, x - 2.4, h - 22); c.lineTo(x + 2.4, h - 22); c.quadraticCurveTo(x + 7, h - 40, x + 3, h - 72); c.fill(); }
      curtain(c, M - 98, 72, 74, h - 100, L, 1); curtain(c, M + 98, 72, 74, h - 100, L, -1);
    } else {
      for (const q of [-104, 104]) { hole(c, () => arch(c, M + q, 214, 62, 112, 7), () => jaali(c, M + q - 40, 90, M + q + 40, 220, 13, '#33282f', 2.6), L.trim, dark); shafts.push({ x: M + q, y: 150, w: 52 }); }
      recess(M, 92, h - 128); c.fillStyle = '#241820'; c.beginPath(); c.ellipse(M, h - 40, 20, 24, 0, 0, TAU); c.fill(); c.fillStyle = L.trim; c.fillRect(M - 12, h - 66, 24, 5); c.strokeStyle = L.cloth2; c.lineWidth = 1.6; c.beginPath(); c.moveTo(M - 19, h - 44); c.quadraticCurveTo(M, h - 34, M + 19, h - 44); c.stroke();
      torch(M - 60, 178, 0.9); torch(M + 60, 178, 0.9);
    }
  } else {
    if (!variant) { // a round window over red hangings
      const R = 74, cy = 168; hole(c, () => { c.moveTo(M + R, cy); c.arc(M, cy, R, 0, TAU); }, () => { c.strokeStyle = '#38211f'; c.lineWidth = 4; for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI; c.beginPath(); c.moveTo(M - Math.cos(a) * R, cy - Math.sin(a) * R); c.lineTo(M + Math.cos(a) * R, cy + Math.sin(a) * R); c.stroke(); } for (const q of [22, 46]) { c.beginPath(); c.arc(M, cy, q, 0, TAU); c.stroke(); } c.fillStyle = L.cloth2; c.beginPath(); c.arc(M, cy, 9, 0, TAU); c.fill(); }, L.cloth2, dark); shafts.push({ x: M, y: 170, w: 120 });
      curtain(c, M - 160, 70, 84, h - 86, L, 1); curtain(c, M + 160, 70, 84, h - 86, L, -1);
      torch(M - 62, h - 122); torch(M + 62, h - 122);
    } else {
      recess(M, 150, h - 118); banner(c, M, 116, 76, h - 172, L, 21);
      for (const q of [-118, 118]) { recess(M + q, 58, h - 190); torch(M + q, h - 96, 0.7); c.fillStyle = L.cloth2; c.beginPath(); c.ellipse(M + q, h - 93, 10, 3.6, 0, 0, TAU); c.fill(); c.fillRect(M + q - 1.6, h - 92, 3.2, 72); }
    }
  }
  // columns stand on both seams, so any two bays join
  const cw = kind === 'gate' ? 34 : kind === 'armoury' ? 26 : 24;
  for (const x of [0, BAY]) column(c, x, h, cw, L, kind === 'throne' || kind === 'lamps');
  // light: warm pools round the fires, and the moon falling in through the windows
  c.save(); c.globalCompositeOperation = 'source-atop';
  for (const t of torches) { const g = c.createRadialGradient(t.x, t.y - 8, 4, t.x, t.y - 8, 128 * t.s); g.addColorStop(0, 'rgba(255,170,84,0.5)'); g.addColorStop(0.45, 'rgba(230,110,50,0.2)'); g.addColorStop(1, 'rgba(200,80,40,0)'); c.fillStyle = g; c.fillRect(0, 0, BAY, h); }
  const g = c.createLinearGradient(0, h - 90, 0, h); g.addColorStop(0, 'rgba(10,6,14,0)'); g.addColorStop(1, 'rgba(10,6,14,0.42)'); c.fillStyle = g; c.fillRect(0, h - 90, BAY, 90);
  c.restore();
  // the iron the torches stand in
  if (kind !== 'lamps' || !variant) for (const t of torches) if (t.s > 0.8) { c.fillStyle = '#120d10'; c.beginPath(); c.moveTo(t.x - 7, t.y - 3); c.lineTo(t.x + 7, t.y - 3); c.lineTo(t.x + 3, t.y + 9); c.lineTo(t.x + 2, t.y + 30); c.lineTo(t.x - 2, t.y + 30); c.lineTo(t.x - 3, t.y + 9); c.closePath(); c.fill(); c.fillStyle = '#7a5a34'; c.fillRect(t.x - 7, t.y - 3, 14, 1.8); }
  return { cv, torches, shafts };
}

export class CastleBack {
  private bays = new Map<string, Bay>();
  private res = 0;
  private time = 0;
  private hills: HTMLCanvasElement | null = null;
  constructor(private level: LevelDef) {}

  private bay(s: Storey, v: number): Bay {
    const key = `${s.kind}${v}`;
    let b = this.bays.get(key);
    if (!b) this.bays.set(key, (b = paintBay(s.kind, v, s.floor - s.top, Math.min(this.res || 2, 2.5))));
    return b;
  }

  /** The night outside: painted once, twice as wide as it is ever seen, and slid along. */
  private paintHills() {
    const W = 1000, H = 300, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const c = cv.getContext('2d')!, r = dice(811);
    for (let L = 0; L < 3; L++) {
      const y = 130 + L * 38; c.fillStyle = ['#33466a', '#22304e', '#151d33'][L];
      c.beginPath(); c.moveTo(0, H);
      for (let x = 0; x <= W; x += 20) c.lineTo(x, y + Math.sin((x / W) * TAU * (2 + L) + L * 2) * 22 + Math.sin((x / W) * TAU * 7 + L) * 7);
      c.lineTo(W, H); c.fill();
      if (!L) continue;
      for (let i = 0; i < 3 + L; i++) { // the fort's other towers, domed, a light in one or two
        const x = 60 + ((i + r(0.1, 0.7)) * (W - 120)) / (3 + L), w = r(22, 34) * (0.7 + L * 0.3), hh = r(50, 90) * (0.7 + L * 0.3), t = y + 10 - hh;
        c.fillRect(x - w / 2, t, w, hh + 60); c.fillRect(x - w * 0.68, t, w * 1.36, 5); c.fillRect(x - w * 1.9, t + hh * 0.55, w * 3.8, hh);
        for (let q = -1.9; q < 1.8; q += 0.42) c.fillRect(x + q * w, t + hh * 0.55 - 5, w * 0.24, 6);
        c.beginPath(); c.moveTo(x - w * 0.5, t); c.bezierCurveTo(x - w * 0.75, t - w * 0.7, x - w * 0.1, t - w * 0.75, x, t - w * 1.15); c.bezierCurveTo(x + w * 0.1, t - w * 0.75, x + w * 0.75, t - w * 0.7, x + w * 0.5, t); c.fill();
        if (r() < 0.75) { const col: string | CanvasGradient | CanvasPattern = c.fillStyle; c.fillStyle = '#ffc272'; c.fillRect(x - 2, t + 14, 4, 8); c.fillStyle = col; }
      }
    }
    this.hills = cv;
  }

  drawBack(ctx: C, cam: Camera, viewW: number, viewH: number, dt: number) {
    const m = ctx.getTransform(), res = clamp(Math.ceil((m.a / cam.cineZoom) * 2) / 2, 1, 3);
    if (res !== this.res) { this.res = res; this.bays.clear(); }
    if (!this.hills) this.paintHills();
    this.time += dt;
    const left = cam.x - viewW / 2, up = cam.y / this.level.map.pxH; // 0 at the roof, 1 at the gate
    const sky = ctx.createLinearGradient(0, 0, 0, viewH);
    sky.addColorStop(0, '#101a38'); sky.addColorStop(0.55, '#33507f'); sky.addColorStop(1, '#6c86ab');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, viewW, viewH);
    for (let i = 0; i < 70; i++) { const x = (hash2(i, 5) * 1.3 * viewW - left * 0.02 + 9000) % (viewW * 1.1), a = 0.35 + 0.35 * Math.sin(this.time * (0.7 + hash2(i, 7)) + i); ctx.fillStyle = `rgba(235,240,255,${a})`; ctx.fillRect(x, hash2(i, 6) * viewH * 0.75, 1.3, 1.3); }
    const mx = viewW * 0.62 - left * 0.03, my = viewH * (0.3 + 0.1 * (1 - up));
    glow(ctx, mx, my, 190, MOON, 0.55);
    ctx.fillStyle = '#f3f1dd'; ctx.beginPath(); ctx.arc(mx, my, 27, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(190,198,205,0.5)'; for (const [a, b, r] of [[-9, -6, 6], [7, 5, 8], [-4, 12, 4], [10, -11, 4]]) { ctx.beginPath(); ctx.arc(mx + a, my + b, r, 0, TAU); ctx.fill(); }
    const x0 = -(((left * 0.12) % 1000) + 1000) % 1000, y = viewH - 300 + 40 * (1 - up) + 30;
    for (let x = x0; x < viewW; x += 1000) ctx.drawImage(this.hills!, x, y);
  }

  drawWall(ctx: C, v: Rect) {
    const t = this.time, x1 = this.level.map.pxW;
    // between the storeys: the thickness of the floors, seen where the stairs came through, and the pits
    const all = this.level.storeys ?? [];
    all.forEach((s, i) => {
      const y0 = s.floor, y1 = all[i + 1]?.top ?? s.floor + 64;
      if (y1 < v.y || y0 > v.y + v.h) return;
      const g = ctx.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, '#2c2126'); g.addColorStop(1, '#120d12');
      ctx.fillStyle = g; ctx.fillRect(v.x - 10, y0 - 1, v.w + 20, y1 - y0 + 2);
      ctx.fillStyle = 'rgba(8,5,9,0.5)';
      for (let y = y0 + 16, n = 1; y < y1; y += 16, n++) { ctx.fillRect(v.x - 10, y, v.w + 20, 1); for (let x = Math.floor(v.x / 48) * 48 + (n % 2) * 24; x < v.x + v.w; x += 48) ctx.fillRect(x, y, 1, 16); }
    });
    for (const s of all) {
      const h = s.floor - s.top;
      if (s.floor < v.y - 10 || s.top > v.y + v.h + 10) continue;
      for (let n = Math.max(0, Math.floor(v.x / BAY)); n * BAY < Math.min(x1, v.x + v.w); n++) {
        const b = this.bay(s, n % 2), x = n * BAY;
        ctx.drawImage(b.cv, x, s.top, BAY, h);
        // moonlight leaning in from the windows, with dust in it
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        for (const w of b.shafts) {
          const X = x + w.x, Y = s.top + w.y, run = 86, end = h - w.y, a = 0.13 + 0.025 * Math.sin(t * 0.6 + n + w.x), g = ctx.createLinearGradient(0, Y - 30, 0, s.floor);
          g.addColorStop(0, `rgba(${MOON},0)`); g.addColorStop(0.35, `rgba(${MOON},${a})`); g.addColorStop(1, `rgba(${MOON},0.015)`); ctx.fillStyle = g;
          ctx.beginPath(); ctx.moveTo(X - w.w / 2, Y - 30); ctx.lineTo(X + w.w / 2, Y - 30); ctx.lineTo(X + w.w / 2 - run + 26, s.floor); ctx.lineTo(X - w.w / 2 - run - 26, s.floor); ctx.fill();
          ctx.fillStyle = `rgba(215,228,255,0.5)`;
          for (let i = 0; i < 5; i++) { const u = (hash2(i, n + 3) + t * 0.018 * (1 + hash2(i, 9))) % 1; ctx.globalAlpha = Math.sin(u * Math.PI) * 0.6; ctx.fillRect(X - run * u + (hash2(i, 4) - 0.5) * w.w + Math.sin(t * 0.5 + i) * 6, Y + end * u, 1.3, 1.3); }
          ctx.globalAlpha = 1;
        }
        ctx.restore();
        for (const f of b.torches) {
          const X = x + f.x, Y = s.top + f.y, k = 0.85 + 0.1 * Math.sin(t * 9 + X) + 0.05 * Math.sin(t * 23 + X * 2);
          if (X < v.x - 90 || X > v.x + v.w + 90) continue;
          glow(ctx, X, Y - 9, 62 * f.s * k, '255,160,80', 0.42);
          drawFlames(ctx, X, Y - 1, 11 * f.s, 23 * f.s * k, t, X, 1);
        }
      }
    }
    const T = this.level.throne;
    if (T && T.x > v.x - 120 && T.x < v.x + v.w + 120 && T.y > v.y - 20 && T.y < v.y + v.h + 190) throne(ctx, T.x, T.y, t);
  }
}

/** The empty seat: a stepped plinth, a lion-footed throne with a pointed back, a fringed parasol over it. */
function throne(c: C, x: number, y: number, t: number) {
  const ink = '#1a0f0e', gold = '#d79a3c', lit = '#ffd98a', shade = '#8a5520', red = '#97262b';
  const box = (x0: number, y0: number, w: number, h: number, col: string) => { c.fillStyle = ink; c.fillRect(x0 - 1.4, y0 - 1.4, w + 2.8, h + 2.8); c.fillStyle = col; c.fillRect(x0, y0, w, h); };
  c.save(); c.lineJoin = 'round';
  glow(c, x, y - 60, 130, '255,180,90', 0.3);
  // parasol
  box(x - 1.6, y - 150, 3.2, 70, shade);
  c.beginPath(); c.moveTo(x - 52, y - 142); c.bezierCurveTo(x - 40, y - 176, x - 10, y - 178, x, y - 188); c.bezierCurveTo(x + 10, y - 178, x + 40, y - 176, x + 52, y - 142); c.quadraticCurveTo(x, y - 150, x - 52, y - 142); c.closePath();
  c.fillStyle = red; c.fill(); c.strokeStyle = ink; c.lineWidth = 2; c.stroke();
  c.strokeStyle = gold; c.lineWidth = 1.5; c.beginPath(); for (const q of [-0.6, -0.2, 0.2, 0.6]) { c.moveTo(x, y - 186); c.quadraticCurveTo(x + q * 46, y - 176, x + q * 52, y - 145); } c.stroke();
  for (let i = 0; i <= 12; i++) { const u = -1 + i / 6, X = x + u * 51, Y = y - 142 - 5 * (1 - u * u), w = Math.sin(t * 1.6 + i * 0.7) * 1.2; c.strokeStyle = gold; c.lineWidth = 2; c.beginPath(); c.moveTo(X, Y); c.lineTo(X + w, Y + 9); c.stroke(); c.fillStyle = lit; c.beginPath(); c.arc(X + w, Y + 10, 1.6, 0, TAU); c.fill(); }
  // the back
  c.beginPath(); arch(c, x, y - 34, 58, 72, 7, 0.14); c.strokeStyle = ink; c.lineWidth = 9; c.stroke(); c.fillStyle = red; c.fill(); c.strokeStyle = gold; c.lineWidth = 6; c.stroke(); c.strokeStyle = lit; c.lineWidth = 1; c.stroke();
  c.fillStyle = gold; for (let q = 0; q < 8; q++) { const a = (q / 8) * TAU; c.beginPath(); c.ellipse(x + Math.cos(a) * 8, y - 70 + Math.sin(a) * 8, 4.6, 2.2, a, 0, TAU); c.fill(); } c.fillStyle = lit; c.beginPath(); c.arc(x, y - 70, 3.4, 0, TAU); c.fill();
  // seat, cushion, arms, feet
  box(x - 38, y - 36, 76, 9, gold); c.fillStyle = lit; c.fillRect(x - 38, y - 36, 76, 1.6);
  c.fillStyle = ink; c.beginPath(); c.roundRect(x - 31, y - 47, 62, 12, 5); c.fill(); c.fillStyle = '#b3353a'; c.beginPath(); c.roundRect(x - 29.6, y - 45.6, 59.2, 9.4, 4.4); c.fill();
  for (const s of [-1, 1]) { box(x + s * 37 - 4, y - 54, 8, 20, gold); c.fillStyle = ink; c.beginPath(); c.arc(x + s * 37, y - 57, 6.6, 0, TAU); c.fill(); c.fillStyle = lit; c.beginPath(); c.arc(x + s * 37, y - 57, 5.2, 0, TAU); c.fill(); }
  box(x - 34, y - 26, 68, 10, shade); for (const s of [-1, 1]) { c.beginPath(); c.moveTo(x + s * 36, y - 26); c.quadraticCurveTo(x + s * 26, y - 14, x + s * 36, y - 6); c.lineTo(x + s * 42, y - 1); c.lineTo(x + s * 26, y - 1); c.quadraticCurveTo(x + s * 22, y - 14, x + s * 28, y - 26); c.closePath(); c.fillStyle = gold; c.fill(); c.strokeStyle = ink; c.lineWidth = 1.5; c.stroke(); }
  c.restore();
}
