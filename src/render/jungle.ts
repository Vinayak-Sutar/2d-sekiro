import { Camera } from '../core/camera';
import { hash2 } from '../core/rng';
import { clamp, lerp } from '../core/math';
import type { StageArt, StageDef } from './stage';

/**
 * The Jungle: a clearing where a temple used to be. Morning light comes down through the canopy onto a waterfall
 * and a tower the trees have grown over.
 *
 * Each distance is painted once onto its own sheet (thousands of leaves, so never per frame) and the sheets slide
 * at their own speeds. Distance pales toward the colour of the mist; the near trees are almost black and frame the
 * picture. A bank of lit mist lies behind the fighters, so their shapes always read against it.
 * What moves is drawn live on top: light shafts, falling water, hanging vines, birds, fireflies.
 *
 * Sheets are drawn with x = 0 at the middle of the clearing and y = 0 on the ground line, up is minus.
 */
export type C = CanvasRenderingContext2D;
export type Tones = [dark: string, mid: string, lite: string];

/** How far each sheet reaches: to either side, above the ground line and below it. */
const HALF = 690, UP = 470, DOWN = 60;

// ───────────────────────────────────────────── colour
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export const blend = (a: string, b: string, k: number) => { const p = rgb(a), q = rgb(b); return `#${p.map((v, i) => Math.round(lerp(v, q[i], k)).toString(16).padStart(2, '0')).join('')}`; };
export const MIST = '#cfe3ad';
/** The greens of a distance: `k` = 0 right here, 1 lost in the mist. */
export const tones = (k: number, warm = 0): Tones => [
  blend(blend('#0f2b26', '#1c3a20', warm), MIST, k), blend(blend('#235038', '#3c6a2f', warm), MIST, k * 0.94), blend(blend('#5c8f45', '#93ad48', warm), MIST, k * 0.86),
];

/** A little random generator of its own for each thing painted, so nothing changes when something else does. */
export const dice = (seed: number) => { let i = 0; return (a = 0, b = 1) => a + hash2(seed, ++i) * (b - a); };

// ───────────────────────────────────────────── leaves and trees
export function leaf(c: C, x: number, y: number, len: number, w: number, a: number) {
  const ux = Math.cos(a), uy = Math.sin(a), mx = x + ux * len * 0.42, my = y + uy * len * 0.42;
  c.moveTo(x, y);
  c.quadraticCurveTo(mx - uy * w, my + ux * w, x + ux * len, y + uy * len);
  c.quadraticCurveTo(mx + uy * w, my - ux * w, x, y);
}

/** A mass of leaves: a dark heart, then leaves in three tones, the lit ones on the side of the light. */
export function foliage(c: C, seed: number, x: number, y: number, rx: number, ry: number, t: Tones, size: number, dense = 1) {
  const r = dice(seed);
  c.fillStyle = t[0];
  c.beginPath();
  const N = 11;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2, k = r(0.55, 0.78);
    const px = x + Math.cos(a) * rx * k, py = y + Math.sin(a) * ry * k, q = Math.min(rx, ry) * r(0.3, 0.46);
    c.moveTo(px + q, py); c.arc(px, py, q, 0, Math.PI * 2);
  }
  c.moveTo(x + rx * 0.72, y); c.ellipse(x, y, rx * 0.72, ry * 0.72, 0, 0, Math.PI * 2);
  c.fill();
  const n = Math.round((dense * rx * ry) / (size * size) * 1.9);
  for (let tone = 0; tone < 3; tone++) {
    c.fillStyle = t[tone];
    c.beginPath();
    for (let i = 0; i < n * [0.9, 1, 0.62][tone]; i++) {
      const a = r(0, Math.PI * 2), k = Math.sqrt(r()) * (tone === 2 ? 0.92 : 1.04);
      let px = Math.cos(a) * k, py = Math.sin(a) * k;
      if (tone === 2) { px = px * 0.86 - 0.12; py = py * 0.78 - 0.24; } // the sun is up and to the left
      if (tone === 1) py -= 0.08;
      leaf(c, x + px * rx, y + py * ry, size * r(0.75, 1.35), size * r(0.24, 0.36), Math.atan2(py * ry + ry * 0.5, px * rx) + r(-0.9, 0.9));
    }
    c.fill();
  }
}

/** A frond: a bending rib with leaflets down both sides, long in the middle and short at the tip. */
export function frond(c: C, x: number, y: number, len: number, a: number, droop: number, col: string, width = 0.3, gap = 0.055) {
  c.fillStyle = col;
  c.beginPath();
  let px = x, py = y;
  const N = 18, step = len / N;
  const rib: [number, number, number][] = [];
  for (let i = 0; i <= N; i++) { const k = i / N, q = a + droop * k * k; rib.push([px, py, q]); px += Math.cos(q) * step; py += Math.sin(q) * step; }
  for (let k = 0.08; k < 1; k += gap) {
    const i = Math.min(N - 1, Math.floor(k * N)), f = k * N - i, [x0, y0, q0] = rib[i], [x1, y1] = rib[i + 1];
    const l = len * width * Math.pow(Math.sin(Math.PI * Math.min(1, k * 0.86 + 0.12)), 0.8);
    for (const s of [-1, 1]) leaf(c, lerp(x0, x1, f), lerp(y0, y1, f), l, len * gap * 0.42, q0 + s * (1.15 - 0.45 * k));
  }
  c.fill();
  c.strokeStyle = col; c.lineWidth = Math.max(0.5, len * 0.014);
  c.beginPath(); rib.forEach(([u, v], i) => (i ? c.lineTo(u, v) : c.moveTo(u, v))); c.stroke();
}

export function fern(c: C, seed: number, x: number, y: number, size: number, t: Tones, n = 9) {
  const r = dice(seed);
  for (let tone = 0; tone < 3; tone++) for (let i = 0; i < n * [1, 0.8, 0.5][tone]; i++) {
    const k = r(-1, 1), a = -Math.PI / 2 + k * 1.15;
    frond(c, x + k * size * 0.08, y, size * r(0.7, 1.1), a, Math.sign(k) * r(0.5, 1.5), t[tone], 0.26);
  }
}

/** The broad, split leaf of a banana plant. */
export function paddle(c: C, seed: number, x: number, y: number, len: number, a: number, droop: number, t: Tones) {
  const r = dice(seed), N = 14, rib: [number, number, number][] = [];
  let px = x, py = y;
  for (let i = 0; i <= N; i++) { const q = a + droop * Math.pow(i / N, 1.6); rib.push([px, py, q]); px += (Math.cos(q) * len) / N; py += (Math.sin(q) * len) / N; }
  for (const s of [-1, 1]) {
    c.fillStyle = s * Math.cos(a) > 0 ? t[1] : t[0];
    c.beginPath(); c.moveTo(rib[0][0], rib[0][1]);
    for (let i = 1; i <= N; i++) {
      const [u, v, q] = rib[i], w = len * 0.17 * Math.pow(Math.sin(Math.PI * Math.min(1, (i / N) * 0.94 + 0.06)), 0.6) * s, e = q + 0.35 * s;
      c.lineTo(u - Math.sin(q) * w + Math.cos(e) * len * 0.03, v + Math.cos(q) * w + Math.sin(e) * len * 0.03);
      if (r() < 0.3) c.lineTo(u - Math.sin(q) * w * 0.45, v + Math.cos(q) * w * 0.45); // torn by the wind
    }
    for (let i = N; i >= 0; i--) c.lineTo(rib[i][0], rib[i][1]);
    c.closePath(); c.fill();
  }
  c.strokeStyle = t[2]; c.lineWidth = Math.max(0.6, len * 0.013); c.lineCap = 'round';
  c.beginPath(); rib.forEach(([u, v], i) => (i ? c.lineTo(u, v) : c.moveTo(u, v))); c.stroke();
}

export function palm(c: C, seed: number, x: number, y: number, h: number, lean: number, t: Tones) {
  const r = dice(seed), w = h * 0.028, top = { x: x + lean, y: y - h };
  c.fillStyle = t[0];
  c.beginPath(); c.moveTo(x - w * 1.5, y);
  c.quadraticCurveTo(x + lean * 0.1 - w, y - h * 0.5, top.x - w * 0.6, top.y); c.lineTo(top.x + w * 0.6, top.y);
  c.quadraticCurveTo(x + lean * 0.1 + w, y - h * 0.5, x + w * 1.5, y); c.closePath(); c.fill();
  for (let tone = 0; tone < 3; tone++) for (let i = 0; i < [7, 5, 3][tone]; i++) {
    const k = r(-1, 1), a = -Math.PI / 2 + k * 1.75;
    frond(c, top.x, top.y, h * r(0.34, 0.46), a, (Math.sign(k) || 1) * r(0.7, 1.5), t[tone], 0.2, 0.045);
  }
}

/** A great trunk: spreading roots, a lit edge, the grain of the bark, moss on the side of the light. */
export function trunk(c: C, seed: number, x: number, y: number, w: number, h: number, lean: number, t: Tones, lit: string, roots = 1) {
  const r = dice(seed), W = w / 2, X = (k: number) => x + lean * k + Math.sin(k * 3.1 + seed) * w * 0.14; // k: 0 at the ground, 1 at the top
  const half = (k: number) => W * (1 - 0.26 * k + 0.95 * roots * Math.exp(-k * h / (w * 0.5)));
  const N = 22;
  c.fillStyle = t[0];
  c.beginPath();
  for (let i = 0; i <= N; i++) { const k = i / N; const u = X(k) - half(k); i ? c.lineTo(u, y - h * k) : c.moveTo(u, y); }
  for (let i = N; i >= 0; i--) { const k = i / N; c.lineTo(X(k) + half(k), y - h * k); }
  c.closePath(); c.fill();
  // roots like the fins of a ship
  for (let i = 0; i < 5 * roots; i++) {
    const s = i % 2 ? 1 : -1, reach = w * r(0.8, 1.5), up = w * r(0.5, 1.3), b = X(0) + s * W * r(0.4, 0.9);
    c.beginPath(); c.moveTo(b, y - up); c.quadraticCurveTo(b + s * reach * 0.2, y - up * 0.22, b + s * reach, y + 2); c.lineTo(b - s * W * 0.5, y + 2); c.closePath(); c.fill();
  }
  // grain
  c.lineCap = 'round';
  for (let i = 0; i < w * 0.55; i++) {
    const q = r(-0.85, 0.85), k0 = r(0, 0.85), k1 = Math.min(1, k0 + r(0.06, 0.2));
    c.strokeStyle = q < -0.25 ? t[1] : t[0]; c.globalAlpha = r(0.25, 0.7); c.lineWidth = r(0.5, 1.3);
    c.beginPath();
    for (let j = 0; j <= 5; j++) { const k = lerp(k0, k1, j / 5), u = X(k) + q * half(k) + Math.sin(k * 40 + i) * 0.6; j ? c.lineTo(u, y - h * k) : c.moveTo(u, y - h * k); }
    c.stroke();
  }
  // the edge the light catches
  c.globalAlpha = 0.85; c.strokeStyle = lit; c.lineWidth = Math.max(0.8, w * 0.035);
  c.beginPath(); for (let i = 0; i <= N; i++) { const k = i / N, u = X(k) - half(k) + c.lineWidth * 0.5; i ? c.lineTo(u, y - h * k) : c.moveTo(u, y); } c.stroke();
  c.globalAlpha = 1;
  c.fillStyle = t[2];
  c.beginPath();
  for (let i = 0; i < w * 1.6; i++) { const k = Math.pow(r(), 2) * 0.8, u = X(k) - half(k) * r(0.62, 1.02); leaf(c, u, y - h * k, r(2, 4.5), 1.1, r(0.6, 2.6)); }
  c.fill();
  return { X, half };
}

/** A creeper hung between two points, with leaves along it. */
export function creeper(c: C, seed: number, x0: number, y0: number, x1: number, y1: number, sag: number, t: Tones, size = 4) {
  const r = dice(seed), at = (k: number): [number, number] => [lerp(x0, x1, k), lerp(y0, y1, k) + 4 * sag * k * (1 - k)];
  c.strokeStyle = t[0]; c.lineWidth = size * 0.34; c.lineCap = 'round';
  c.beginPath(); for (let i = 0; i <= 20; i++) { const [u, v] = at(i / 20); i ? c.lineTo(u, v) : c.moveTo(u, v); } c.stroke();
  const n = Math.hypot(x1 - x0, y1 - y0) / size / 1.2;
  for (const tone of [1, 2]) {
    c.fillStyle = t[tone]; c.beginPath();
    for (let i = 0; i < n * (tone === 1 ? 1 : 0.5); i++) { const [u, v] = at(r()); leaf(c, u, v, size * r(0.8, 1.5), size * 0.4, Math.PI / 2 + r(-1.1, 1.1)); }
    c.fill();
  }
}

// ───────────────────────────────────────────── stone
/** The lost temple: a ribbed tower with its top broken off, a door with darkness in it, and trees growing on it. */
function ruin(c: C, x: number, y: number, s: number, stone: Tones, green: Tones) {
  const r = dice(77), W = 62 * s, H = 150 * s, half = (k: number) => W * (1 - 0.6 * k * k);
  const lump = (a: number, b: number, top: number, col: string) => { // one face of the tower, its upper edge broken
    c.fillStyle = col; c.beginPath(); c.moveTo(x + half(0) * a, y);
    for (let i = 0; i <= 12; i++) { const k = (i / 12) * top; c.lineTo(x + half(k) * a, y - H * k); }
    for (let i = 1; i < 6; i++) { const q = lerp(a, b, i / 6); c.lineTo(x + half(top) * q, y - H * (top + r(-0.05, 0.05))); }
    for (let i = 12; i >= 0; i--) { const k = (i / 12) * top; c.lineTo(x + half(k) * b, y - H * k); }
    c.closePath(); c.fill();
  };
  // steps and plinth
  for (let i = 0; i < 4; i++) { c.fillStyle = i % 2 ? stone[0] : stone[1]; c.fillRect(x - W * (1.75 - i * 0.14), y - (i + 1) * 5 * s, W * (3.5 - i * 0.28), 5.4 * s); }
  y -= 20 * s;
  lump(-1, 1, 0.9, stone[0]);
  lump(-1, -0.62, 0.82, stone[2]); lump(-0.55, -0.2, 0.94, stone[1]); lump(0.2, 0.55, 0.86, stone[1]);
  // carved courses
  c.strokeStyle = stone[0]; c.lineWidth = 1.1 * s; c.globalAlpha = 0.75;
  for (let i = 1; i < 17; i++) { const k = i * 0.05; c.beginPath(); c.moveTo(x - half(k), y - H * k); c.lineTo(x + half(k), y - H * k); c.stroke(); }
  c.globalAlpha = 1;
  // a smaller tower on either side, one of them fallen in
  for (const [q, h, w] of [[-1.5, 0.56, 0.34], [1.46, 0.34, 0.36]]) {
    c.fillStyle = stone[0]; c.beginPath(); c.moveTo(x + W * (q - w), y);
    for (let i = 0; i <= 8; i++) { const k = i / 8; c.lineTo(x + W * (q - w * (1 - 0.6 * k * k)), y - H * h * k); }
    c.lineTo(x + W * (q + 0.05), y - H * h * (q < 0 ? 1.14 : 0.86));
    for (let i = 8; i >= 0; i--) { const k = i / 8; c.lineTo(x + W * (q + w * (1 - 0.6 * k * k)), y - H * h * k); }
    c.closePath(); c.fill();
    c.strokeStyle = stone[2]; c.lineWidth = 1.6 * s; c.beginPath(); for (let i = 0; i <= 8; i++) { const k = i / 8, u = x + W * (q - w * (1 - 0.6 * k * k)) + s, v = y - H * h * k; i ? c.lineTo(u, v) : c.moveTo(u, v); } c.stroke();
  }
  // the door
  const dw = 15 * s, dh = 44 * s;
  c.fillStyle = stone[2]; c.fillRect(x - dw - 5 * s, y - dh - 4 * s, dw * 2 + 10 * s, dh + 4 * s);
  c.fillStyle = stone[1]; c.fillRect(x - dw - 1 * s, y - dh, dw * 2 + 2 * s, dh);
  c.fillStyle = green[0];
  c.beginPath(); c.moveTo(x - dw, y); c.lineTo(x - dw, y - dh * 0.6); c.quadraticCurveTo(x - dw, y - dh * 0.9, x, y - dh * 0.98); c.quadraticCurveTo(x + dw, y - dh * 0.9, x + dw, y - dh * 0.6); c.lineTo(x + dw, y); c.closePath(); c.fill();
  // what has grown on it
  foliage(c, 301, x - W * 0.05, y - H * 0.96, 38 * s, 17 * s, green, 6 * s);
  foliage(c, 302, x + W * 0.66, y - H * 0.58, 22 * s, 13 * s, green, 5 * s);
  foliage(c, 303, x - W * 1.5, y - H * 0.6, 22 * s, 12 * s, green, 5 * s);
  foliage(c, 304, x + W * 1.5, y - H * 0.28, 30 * s, 15 * s, green, 5.5 * s);
  foliage(c, 305, x - W * 1.05, y - 7 * s, 30 * s, 13 * s, green, 5 * s);
  creeper(c, 306, x - W * 0.3, y - H * 0.92, x - W * 0.72, y - H * 0.16, 8 * s, green, 4.5 * s);
  creeper(c, 307, x + W * 0.2, y - H * 0.9, x + W * 0.5, y - H * 0.2, 5 * s, green, 4.5 * s);
  creeper(c, 308, x - dw * 1.2, y - dh * 1.2, x + dw * 1.3, y - dh * 1.05, 6 * s, green, 4 * s);
}

/** A carved stone post, leaning, with moss on its head. */
function post(c: C, seed: number, x: number, y: number, h: number, lean: number, stone: Tones, green: Tones) {
  const w = h * 0.17;
  c.save(); c.translate(x, y); c.rotate(lean);
  c.fillStyle = stone[0]; c.fillRect(-w * 1.3, -h * 0.12, w * 2.6, h * 0.2); c.fillRect(-w, -h * 0.94, w * 2, h * 0.9); c.fillRect(-w * 1.25, -h * 0.72, w * 2.5, h * 0.07); c.fillRect(-w * 1.4, -h, w * 2.8, h * 0.1);
  c.fillStyle = stone[1]; c.fillRect(-w, -h * 0.94, w * 0.7, h * 0.9); c.fillStyle = stone[2]; c.fillRect(-w, -h * 0.94, w * 0.22, h * 0.82); c.fillRect(-w * 1.4, -h, w * 2.8, h * 0.02);
  // a lotus on its face
  c.strokeStyle = stone[2]; c.lineWidth = Math.max(0.7, w * 0.09); c.globalAlpha = 0.8;
  c.beginPath(); c.arc(0, -h * 0.46, w * 0.3, 0, Math.PI * 2); c.stroke();
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; c.beginPath(); c.arc(Math.cos(a) * w * 0.5, -h * 0.46 + Math.sin(a) * w * 0.5, w * 0.2, 0, Math.PI * 2); c.stroke(); }
  c.globalAlpha = 1; c.restore();
  foliage(c, seed, x + Math.sin(lean) * h, y - h * 1.0, w * 1.9, w * 0.8, green, w * 0.5);
  foliage(c, seed + 1, x, y - 2, w * 2.6, w * 0.8, green, w * 0.5);
}

/** A flower of five petals. */
export function flower(c: C, x: number, y: number, r: number, petal: string, heart: string, turn: number) {
  c.fillStyle = petal; c.beginPath();
  for (let i = 0; i < 5; i++) leaf(c, x, y, r, r * 0.5, turn + (i / 5) * Math.PI * 2);
  c.fill();
  c.fillStyle = heart; c.beginPath(); c.arc(x, y, r * 0.24, 0, Math.PI * 2); c.fill();
}

// ───────────────────────────────────────────── the stage
interface Sheet { depth: number; rise: number; cv: HTMLCanvasElement; s: number; haze: number; half: number }
interface Vine { x: number; y: number; l: number; w: number; phase: number; leaves: number }

/** Where the water falls, on the second sheet. */
const FALL = { x: 150, top: -262, w: 34, foot: -20, depth: 0.12, rise: 0.14 };

export class Jungle implements StageArt {
  readonly motes: [string, string] = ['rgba(176,196,88,0.5)', 'rgba(244,250,190,0.5)']; // drifting leaves, pollen
  private sheets: Sheet[] = [];
  private front: Sheet | null = null;
  private ground: HTMLCanvasElement | null = null;
  /** grass, in strips by how near it is: it stands upright wherever the camera is */
  private grass: { d: number; cv: HTMLCanvasElement }[] = [];
  private res = 0;
  private time = 0;
  private vines: Vine[] = [];
  /** a wide clearing: how much further than the first one the camera goes, to either side */
  private more: number;
  /** half the width of the painted ground (it is seen leaning, so it has to be far wider than the clearing) */
  private get side() { const { left, right } = this.def; return this.more ? ((right - left) / 2 + 160) * 1.66 : (right - left) / 2 + 280; }

  constructor(public def: StageDef) {
    this.more = Math.max(0, (def.right - def.left) / 2 - 960);
    const extra = Math.ceil((this.more * 0.58) / 92);
    for (let i = -extra; i < 15 + extra; i++) this.vines.push({ x: -640 + i * 92 + hash2(i, 61) * 50, y: -318 - hash2(i, 62) * 30, l: 56 + hash2(i, 63) * 104, w: 1.1 + hash2(i, 64) * 1.2, phase: i * 1.9, leaves: 5 + Math.floor(hash2(i, 65) * 8) });
  }

  /** Paint everything that stands still, at the resolution it will be seen at. */
  private paint(res: number) {
    this.res = res;
    const more = this.more, sheet = (depth: number, rise: number, haze: number, soft: number, draw: (c: C) => void, half = HALF): Sheet => {
      const s = Math.max(0.5, res * soft), cv = document.createElement('canvas');
      cv.width = Math.ceil(half * 2 * s); cv.height = Math.ceil((UP + DOWN) * s);
      const c = cv.getContext('2d')!;
      c.setTransform(s, 0, 0, s, half * s, UP * s);
      c.lineJoin = 'round';
      draw(c);
      return { depth, rise, cv, s, haze, half };
    };
    const near = HALF + more * 0.58;
    this.sheets = [
      // 1. hills and giants, all but lost
      sheet(0.05, 0.08, 0.5, 0.45, (c) => {
        const r = dice(11);
        for (const [amp, y, k] of [[46, -96, 0.86], [34, -58, 0.76]]) {
          c.fillStyle = blend('#3b7a66', MIST, k); c.beginPath(); c.moveTo(-HALF, 60);
          for (let x = -HALF; x <= HALF; x += 12) c.lineTo(x, y - amp * Math.sin(x * 0.0072 + k * 9) - amp * 0.4 * Math.sin(x * 0.021) - r(0, 5));
          c.lineTo(HALF, 60); c.closePath(); c.fill();
        }
        const t: Tones = [blend('#3b7a66', MIST, 0.7), blend('#4f8a5c', MIST, 0.72), blend('#84ab5c', MIST, 0.72)];
        for (let i = 0; i < 13; i++) {
          const x = -650 + i * 106 + r(-26, 26), h = r(130, 220);
          c.fillStyle = t[0]; c.beginPath(); c.moveTo(x - 7, 40); c.quadraticCurveTo(x - 1, -h * 0.5, x - 3, -h); c.lineTo(x + 3, -h); c.quadraticCurveTo(x + 3, -h * 0.5, x + 8, 40); c.closePath(); c.fill();
          foliage(c, 20 + i, x, -h - 6, r(50, 76), r(20, 32), t, 9, 0.8);
        }
      }),
      // 2. the cliff with the waterfall, and the lost temple
      sheet(FALL.depth, FALL.rise, 0.5, 0.65, (c) => {
        const rock: Tones = [blend('#2a5249', MIST, 0.34), blend('#466d58', MIST, 0.4), blend('#93a877', MIST, 0.46)], green = tones(0.42, 0.4), r = dice(31);
        const L = FALL.x - 118, R = FALL.x + 330;
        c.fillStyle = rock[0]; c.beginPath(); c.moveTo(L - 26, 40);
        for (const [x, y] of [[L - 14, -80], [L + 6, -118], [L + 18, -190], [L + 50, -214], [FALL.x - 44, -266], [FALL.x - 19, -272], [FALL.x - 13, FALL.top + 6], [FALL.x + 14, FALL.top + 6], [FALL.x + 21, -278], [FALL.x + 44, -280], [FALL.x + 110, -286], [FALL.x + 170, -262], [FALL.x + 260, -280], [R + 40, -236]]) c.lineTo(x, y);
        c.lineTo(R + 120, -220); c.lineTo(HALF, -250); c.lineTo(HALF, 40); c.closePath(); c.fill();
        // the faces of the rock
        for (let i = 0; i < 64; i++) {
          const x = r(L + 10, R + 160), y = r(-236, 0), w = r(7, 22), h = r(18, 60);
          if (Math.abs(x - FALL.x) < FALL.w * 0.8 || y - h < -214 + (x < FALL.x ? (FALL.x - x) * 0.6 : -30)) continue;
          c.fillStyle = r() < 0.45 ? rock[2] : rock[1]; c.globalAlpha = r(0.3, 0.75);
          c.beginPath(); c.moveTo(x, y); c.lineTo(x + w * 0.5, y - h); c.lineTo(x + w, y - h * 0.7); c.lineTo(x + w * 0.8, y + 4); c.closePath(); c.fill();
        }
        c.globalAlpha = 1;
        const brow = (x: number) => (x < L + 18 ? -120 : x < L + 60 ? -204 : x < FALL.x ? -236 : x < FALL.x + 120 ? -276 : -262); // the top edge of the cliff
        for (const s of [-1, 1]) for (const [k, n] of [[0.37, 3], [0.71, 4]]) for (let i = 0; i < n; i++) { // the ledges the water breaks on
          const x = FALL.x + s * (FALL.w * (0.5 + k * 0.4) + i * 13), y = FALL.top + (FALL.foot - FALL.top) * k + r(-3, 5) + i * 3;
          c.fillStyle = rock[0]; c.beginPath(); c.ellipse(x, y + 4, r(11, 17), r(6, 10), 0, 0, Math.PI * 2); c.fill(); c.fillStyle = rock[2]; c.beginPath(); c.ellipse(x, y - 1, r(8, 12), 2.4, 0, 0, Math.PI * 2); c.fill();
          if (i) foliage(c, 390 + i + Math.round(k * 10) + s, x, y - 2, 13, 6, green, 4.5);
        }
        for (let i = 0; i < 25; i++) { // growing over the edge and hanging down the face
          const x = L + i * 21 + r(-6, 6), y = brow(x);
          if (Math.abs(x - FALL.x) < FALL.w * 0.62) continue;
          foliage(c, 400 + i, x, y + r(-4, 8), r(20, 34), r(11, 19), green, 6);
          let d = y + 14;
          for (let n = Math.floor(r(1, 5)); n > 0; n--) { d += r(9, 17); foliage(c, 1000 + i * 7 + n, x + r(-6, 6), d, r(6, 13), r(8, 14), green, 5); }
        }
        for (let i = 0; i < 20; i++) { const x = r(L, R + 120); if (Math.abs(x - FALL.x) > 42) foliage(c, 430 + i, x, r(-130, -20), r(10, 20), r(8, 17), green, 5.5); }
        ruin(c, -116, 6, 1.12, [blend('#3c4b3e', MIST, 0.34), blend('#68705a', MIST, 0.36), blend('#b9ad7c', MIST, 0.34)], tones(0.32, 0.5));
        for (let i = 0; i < 16; i++) foliage(c, 460 + i, -660 + i * 88 + r(-20, 20), r(-6, 14), r(44, 70), r(16, 30), green, 7.5);
        for (const [x, h, l] of [[-330, 178, -26], [-270, 132, 22], [26, 116, 14], [360, 150, 24], [470, 196, -30], [-520, 204, 28]]) palm(c, 480 + x, x, 10, h, l, green);
      }),
      // 3. the standing forest, left and right of the view
      sheet(0.26, 0.3, 0.5, 0.85, (c) => {
        const t = tones(0.24, 0.25), r = dice(51), bark: Tones = [blend('#1f3d33', MIST, 0.2), blend('#3f5a41', MIST, 0.22), t[2]];
        for (const [x, w, l] of [[-610, 40, 20], [-468, 30, -12], [-352, 44, 16], [-262, 20, -16], [296, 24, 16], [372, 42, -14], [486, 30, 18], [622, 44, -10]]) {
          trunk(c, 500 + x, x, 12, w, 400, l, bark, blend('#d8d78c', MIST, 0.2));
          creeper(c, 520 + x, x - w * 0.3, -270 + r(0, 60), x + w * 0.35, -60 + r(-40, 20), r(-6, 6), t, 5);
        }
        for (let i = 0; i < 12; i++) { const x = -660 + i * 120 + r(-20, 20); foliage(c, 540 + i, x, -282 + r(-12, 12) - Math.max(0, 1 - Math.abs(x) / 270) * 74, r(64, 92), r(26, 40), t, 8.5); }
        for (let i = 0; i < 22; i++) { const x = -670 + i * 64 + r(-14, 14); foliage(c, 570 + i, x, 10 + r(-6, 8) - Math.min(24, Math.abs(x) * 0.05), r(32, 52), r(15, 28), t, 7.5); }
        for (let i = 0; i < 12; i++) { const x = -640 + i * 116 + r(-20, 20); fern(c, 600 + i, x, 8, r(34, 50), t, 8); }
        for (const [x, k] of [[-224, 1], [238, -1], [-420, -1], [430, 1]]) for (let i = 0; i < 6; i++) paddle(c, 620 + x + i, x + i * 2, 12, r(58, 92), -Math.PI / 2 + (i - 2.5) * 0.36 * k, (i - 2.5) * 0.36 * k, t);
      }),
      // 4. close by: dark trees that frame the clearing, stones with the old carving on them, ferns and flowers
      sheet(0.58, 0.66, 0, 1, (c) => {
        const t = tones(0.06, 0.1), r = dice(71), bark: Tones = ['#16261f', '#2c4232', '#567a3c'];
        const stone: Tones = ['#2c3a35', '#4a5a4c', '#9aa576'];
        for (const [x, w, l] of [[-560, 78, 26], [-306, 62, -34], [318, 70, 36], [588, 84, -24]]) {
          trunk(c, 700 + x, x, 16, w, 440, l, bark, '#b9c06e');
          creeper(c, 720 + x, x - w * 0.2, -330, x + w * 0.4, -70, 14, t, 6);
          creeper(c, 730 + x, x + w * 0.3, -290, x - w * 0.45, -24, -10, t, 6);
        }
        // a strangler's roots let down across the arch of the trees
        for (let i = 0; i < 9; i++) { const s = i % 2 ? 1 : -1, x = s * (238 + i * 13 + r(-6, 6)); c.strokeStyle = bark[i % 3 ? 0 : 1]; c.lineWidth = r(1.2, 3.2); c.beginPath(); c.moveTo(x, -350); c.bezierCurveTo(x + r(-14, 14), -230, x + r(-16, 16), -110, x + r(-10, 10), 10); c.stroke(); }
        creeper(c, 741, -300, -286, -60, -330, 26, t, 6); creeper(c, 742, 60, -334, 316, -276, 30, t, 6);
        creeper(c, 743, -560, -250, -310, -268, 44, t, 6.5); creeper(c, 744, 320, -262, 590, -250, 46, t, 6.5);
        // the roof of leaves, thin over the middle so the light comes in
        for (let i = 0; i < 19; i++) { const x = -680 + i * 76 + r(-16, 16), mid = Math.max(0, 1 - Math.abs(x) / 250); foliage(c, 750 + i, x, -292 - mid * 70 + r(-8, 14), r(54, 80), r(24, 38), t, 8.5); foliage(c, 1200 + i, x, -352 - mid * 50, 84, 44, t, 10); }
        post(c, 770, -214, 8, 74, -0.07, stone, t); post(c, 774, 226, 8, 58, 0.16, stone, t);
        post(c, 778, -452, 8, 66, 0.1, stone, t); post(c, 782, 470, 8, 80, -0.05, stone, t);
        for (let i = 0; i < 26; i++) { const x = -680 + i * 54 + r(-12, 12), edge = Math.min(1, Math.abs(x) / 260); foliage(c, 800 + i, x, 14 - edge * 9 + r(-3, 4), r(26, 42), 9 + edge * r(9, 18), t, 6.5); }
        for (let i = 0; i < 18; i++) { const x = -670 + i * 79 + r(-18, 18), edge = Math.min(1, Math.abs(x) / 280); fern(c, 830 + i, x, 12, 20 + edge * r(22, 38), t, 8); }
        for (const [x, k] of [[-268, 1], [272, -1], [-640, 1], [650, -1]]) for (let i = 0; i < 7; i++) paddle(c, 850 + x + i, x + i * 2.4, 16, r(66, 108), -Math.PI / 2 + (i - 3) * 0.34 * k, (i - 3) * 0.4 * k, t);
        for (let i = 0; i < 46; i++) {
          const x = r(-670, 670), edge = Math.min(1, Math.abs(x) / 260), y = 4 - r(0, 10 + 26 * edge);
          flower(c, x, y, r(2.4, 4.4), ['#e8672f', '#f0a33a', '#f3e6d0', '#d6456a'][Math.floor(r(0, 4))], '#f8dd7a', r(0, 6));
        }
        if (more) this.wider(c, t, bark, stone, near);
      }, near),
    ];
    // in front of everyone: leaves out of focus in the corners
    this.front = sheet(1.22, 1.2, 0, 0.35, (c) => {
      const t: Tones = ['#081511', '#0c1d17', '#12291d'], r = dice(91);
      for (const s of [-1, 1]) for (let i = 0; i < 7; i++) {
        const x = s * (346 + i * 34);
        paddle(c, 900 + i + s * 20, x, 96, r(62, 88), -Math.PI / 2 - s * r(0.1, 0.85), -s * r(0.2, 0.9), t);
        fern(c, 930 + i + s * 20, x + r(-10, 10), 88, r(48, 66), t, 6);
      }
      for (let i = 0; i < 9; i++) { const x = -560 + i * 140; if (Math.abs(x) < 250) continue; foliage(c, 960 + i, x + Math.sign(x) * 10, -306, 78, 26, t, 12); }
      if (more) for (const s of [-1, 1]) for (let x = 690, i = 0; x < HALF + more * 1.22; x += 150, i++) { // (only the roof: nothing may hide a fight)
        foliage(c, 980 + i + s * 40, s * x, -306, 78, 26, t, 12);
        if (x > HALF + more * 1.22 - 260) for (let n = 0; n < 3; n++) { paddle(c, 1040 + i * 5 + n + s, s * (x + n * 34), 96, r(62, 88), -Math.PI / 2 - s * r(0.1, 0.85), -s * r(0.2, 0.9), t); fern(c, 1080 + i * 5 + n + s, s * (x + n * 34), 88, 56, t, 6); }
      }
    }, HALF + more * 1.22);
    this.paintGround(res);
  }

  /** The nearest trees, carried on to either side of a wide clearing. */
  private wider(c: C, t: Tones, bark: Tones, stone: Tones, half: number) {
    const r = dice(171);
    for (const s of [-1, 1]) {
      for (let x = 650, i = 0; x < half + 40; x += 62, i++) {
        const q = s * (x + r(-12, 12));
        foliage(c, 1500 + i + s * 200, q, -292 + r(-8, 14), r(56, 82), r(26, 40), t, 8.5); foliage(c, 1540 + i + s * 200, q, -352, 84, 44, t, 10);
        foliage(c, 1580 + i + s * 200, q, 6 + r(-3, 4), r(28, 44), r(14, 24), t, 6.5); fern(c, 1620 + i + s * 200, q + 20, 12, r(30, 50), t, 8);
        for (let n = 0; n < 4; n++) flower(c, q + r(-30, 30), 4 - r(0, 28), r(2.4, 4.4), ['#e8672f', '#f0a33a', '#f3e6d0', '#d6456a'][Math.floor(r(0, 4))], '#f8dd7a', r(0, 6));
      }
      for (let x = 800, i = 0; x < half; x += 236, i++) { trunk(c, 1660 + i + s * 20, s * x, 16, r(60, 82), 440, -s * r(14, 34), bark, '#b9c06e'); creeper(c, 1680 + i + s * 20, s * x - 14, -320, s * x + 22, -50, 12, t, 6); post(c, 1700 + i * 2 + s * 20, s * (x - 108), 8, r(56, 80), s * 0.08, stone, t); }
    }
  }

  /** The floor of the clearing: beaten earth, old paving going under moss and grass. Seen from a little above. */
  private paintGround(res: number) {
    const { cx, yard } = this.def, W = this.side * 2, F = this.more ? W / 1960 : 1, s = Math.min(res, this.more ? 2 : 3), cv = document.createElement('canvas');
    cv.width = Math.ceil(W * s); cv.height = Math.ceil((FRONT - BACK + 30) * s);
    const c = cv.getContext('2d')!, r = dice(21);
    c.setTransform(s, 0, 0, s, (W / 2) * s, (-BACK + 20) * s); // x = 0 at the middle, y = 0 on the line they stand on
    const g = c.createLinearGradient(0, BACK, 0, FRONT);
    g.addColorStop(0, '#a3a95f'); g.addColorStop(0.16, '#75803f'); g.addColorStop(0.45, '#465428'); g.addColorStop(1, '#1b2a1b');
    c.fillStyle = g; c.fillRect(-W / 2, BACK, W, FRONT - BACK + 20);
    const at = (x: number, d: number) => x * grow(d);
    // trodden earth down the middle
    for (let i = 0; i < 90 * F; i++) { const d = r(-12, 60), x = at(r(-330 * F, 330 * F), d); c.fillStyle = i % 3 ? '#8a7440' : '#b0935a'; c.globalAlpha = r(0.05, 0.16); c.beginPath(); c.ellipse(x, d, r(30, 80) * grow(d), r(2, 6) * grow(d), 0, 0, Math.PI * 2); c.fill(); }
    c.globalAlpha = 1;
    if (yard !== undefined) { // the yard: red earth, raked and trodden, its edge uneven
      const x0 = yard - cx, x1 = this.def.right - cx + 60;
      for (let layer = 0; layer < 3; layer++) {
        c.fillStyle = ['#8a4a26', '#a35c30', '#b8743f'][layer]; c.globalAlpha = [0.62, 0.4, 0.3][layer];
        c.beginPath(); for (let d = -15 + layer * 3; d <= 92; d += 4) c.lineTo(at(x0 + 8 + layer * 26 + r(-9, 9), d), d); for (let d = 92; d >= -15 + layer * 3; d -= 4) c.lineTo(at(x1, d), d); c.closePath(); c.fill();
      }
      const sh = c.createLinearGradient(0, 10, 0, 96); sh.addColorStop(0, 'rgba(30,16,8,0)'); sh.addColorStop(1, 'rgba(30,16,8,0.62)'); c.globalAlpha = 1; c.fillStyle = sh; c.fillRect(at(x0, 0), 10, at(x1, 96) - at(x0, 0), 90);
      for (let i = 0; i < 210; i++) { const d = r(-12, 80), k = grow(d); c.strokeStyle = i % 3 ? '#6d3719' : '#d09a5e'; c.globalAlpha = r(0.12, 0.34); c.lineWidth = r(0.5, 1.3) * k; const x = at(r(x0 + 30, x1), d), l = r(10, 46) * k; c.beginPath(); c.moveTo(x, d); c.quadraticCurveTo(x + l / 2, d + r(-1.4, 1.4) * k, x + l, d + r(-0.8, 0.8)); c.stroke(); }
      c.globalAlpha = 1;
    }
    // paving stones, some gone, all sunk a little differently
    const rows = [-14, -5, 8, 26, 50, 84];
    for (let i = 0; i < rows.length - 1; i++) for (let k = -Math.round(9 * F); k <= 9 * F; k++) {
      if (r() < 0.3 + (Math.abs(k) / F) * 0.035) continue;
      if (yard !== undefined && k * 58 + 60 > yard - cx) continue; // (no paving in the yard)
      const x0 = k * 58 + (i % 2) * 29 + r(-3, 3), x1 = x0 + 54 + r(-6, 1), a = rows[i] + 0.8, b = rows[i + 1] - 0.8, j = () => r(-1.6, 1.6);
      const P: [number, number][] = [[at(x0, a) + j(), a], [at((x0 + x1) / 2, a), a + r(-0.5, 0.5)], [at(x1, a) + j(), a], [at(x1, b) + j(), b], [at((x0 + x1) / 2, b), b + r(-0.6, 0.6)], [at(x0, b) + j(), b]];
      const shape = () => { c.beginPath(); P.forEach(([u, v], n) => (n ? c.lineTo(u, v) : c.moveTo(u, v))); c.closePath(); };
      c.globalAlpha = 0.5; c.fillStyle = '#1d2716'; c.save(); c.translate(0, 1.5 * grow(b)); shape(); c.fill(); c.restore();
      c.globalAlpha = 0.86; c.fillStyle = blend(['#8d8d66', '#7d8160', '#99946c'][Math.floor(r(0, 3))], '#1f2b20', i * 0.13); shape(); c.fill();
      c.globalAlpha = 0.5; c.strokeStyle = '#d4cf98'; c.lineWidth = 0.7 * grow(a); c.beginPath(); c.moveTo(...P[0]); c.lineTo(...P[1]); c.lineTo(...P[2]); c.stroke();
      if (r() < 0.4) { c.strokeStyle = '#2b3620'; c.beginPath(); c.moveTo(lerp(P[0][0], P[2][0], r(0.2, 0.8)), a); c.lineTo(lerp(P[5][0], P[3][0], r(0.2, 0.8)), b); c.stroke(); }
    }
    c.globalAlpha = 1;
    // moss creeping in, then light lying in patches
    for (let i = 0; i < 130 * F; i++) { const d = r(-14, 84), X = r(-420 * F, 420 * F), x = at(X, d), k = grow(d); if (yard !== undefined && X > yard - cx && i % 4) continue; c.fillStyle = blend(['#5d7a34', '#7d9440', '#3f5e2c'][i % 3], '#16241a', clamp(d / 110, 0, 1)); c.globalAlpha = r(0.2, 0.6); c.beginPath(); c.ellipse(x, d, r(6, 22) * k, r(0.8, 2.4) * k, 0, 0, Math.PI * 2); c.fill(); }
    for (let i = 0; i < 26 * F; i++) { const d = r(-10, 40), x = at(r(-320 * F, 320 * F), d), k = grow(d); c.fillStyle = '#fdf6b4'; c.globalAlpha = r(0.08, 0.2); c.beginPath(); c.ellipse(x, d, r(12, 44) * k, r(1.4, 3.6) * k, 0, 0, Math.PI * 2); c.fill(); }
    c.globalAlpha = 1;
    // fallen leaves, and grass along the far edge and toward us
    for (let i = 0; i < 150 * F; i++) { const d = r(-12, 88), k = grow(d); c.fillStyle = blend(['#c98a35', '#a5622a', '#b7b04a', '#7f9a3c'][i % 4], '#1c2418', clamp(d / 120, 0, 0.7)); c.beginPath(); c.save(); c.translate(at(r(-400 * F, 400 * F), d), d); c.scale(1, 0.4); leaf(c, 0, 0, r(3, 5.5) * k, 1.1 * k, r(0, 6)); c.fill(); c.restore(); }
    const strips = [BACK + 4, -8, 2, 50, 60, 70, 80].map((d) => {
      const q = document.createElement('canvas');
      q.width = cv.width; q.height = Math.ceil(32 * s);
      const g2 = q.getContext('2d')!;
      g2.setTransform(s, 0, 0, s, (W / 2) * s, (24 - d) * s);
      return { d, cv: q, c: g2 };
    });
    this.grass = strips;
    const tuft = (x: number, d: number, h: number, t: Tones) => {
      const to = strips.reduce((a, b) => (Math.abs(b.d - d) < Math.abs(a.d - d) ? b : a)).c;
      for (let n = 0; n < 3; n++) { to.fillStyle = t[n]; to.beginPath(); for (let i = 0; i < 5; i++) leaf(to, x + r(-4, 4) * grow(d), d + 0.6, h * r(0.6, 1.1), h * 0.09, -Math.PI / 2 + r(-0.6, 0.6)); to.fill(); }
    };
    for (let x = -W / 2; x < W / 2; x += 7) tuft(x + r(-3, 3), BACK + 3 + r(0, 2), r(5, 11), tones(0.12, 0.7));
    for (let i = 0; i < 36 * F; i++) { const d = r(-12, 6); tuft(at(r(-400 * F, 400 * F), d), d, r(3, 6), tones(0.1, 0.8)); }
    for (let i = 0; i < 46 * F; i++) { const d = r(46, 85); tuft(at(r(-420 * F, 420 * F), d), d, r(9, 17), tones(0, 0.3)); }
    this.ground = cv;
  }

  drawBack(ctx: C, cam: Camera, viewW: number, viewH: number, dt: number) {
    const m = ctx.getTransform(), res = clamp(Math.ceil((m.a / cam.cineZoom) * 2) / 2, 1, 3);
    if (res !== this.res) this.paint(res);
    this.time += dt;
    const t = this.time, off = cam.x - this.def.cx, rest = viewH * 0.8, up = this.def.floorY - cam.y + viewH / 2 - rest, mid = viewW / 2;
    ctx.save();
    // light standing in the mist
    const sky = ctx.createLinearGradient(0, 0, 0, rest);
    sky.addColorStop(0, '#5d9c86'); sky.addColorStop(0.35, '#a5cb98'); sky.addColorStop(0.72, '#e3edb4'); sky.addColorStop(1, '#eef0bf');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, viewW, viewH);
    const sx = mid - 78 - off * 0.04, sy = 62 + up * 0.05, sun = ctx.createRadialGradient(sx, sy, 8, sx, sy, 260);
    sun.addColorStop(0, 'rgba(255,253,224,0.95)'); sun.addColorStop(0.16, 'rgba(255,248,196,0.6)'); sun.addColorStop(1, 'rgba(255,240,160,0)');
    ctx.fillStyle = sun; ctx.fillRect(sx - 260, sy - 260, 520, 520);

    this.sheets.forEach((L, i) => {
      const x = mid - off * L.depth, y = rest - 14 + up * L.rise;
      ctx.drawImage(L.cv, x - L.half, y - UP, L.half * 2, UP + DOWN);
      if (i === 1) { this.water(ctx, x, y, t); this.birds(ctx, x, y, t); }
      if (L.haze) this.haze(ctx, viewW, y + 10, 150, '238,243,190', L.haze);
      if (i === 2) this.shafts(ctx, mid - off * 0.3, rest + up * 0.4, t);
    });
    const N = this.sheets[3], nx = mid - off * N.depth, ny = rest - 14 + up * N.rise;
    this.hangings(ctx, nx, ny, t);
    // the mist right behind the fighters
    this.haze(ctx, viewW, rest + up * 0.8, 112, '226,236,172', 0.5);
    ctx.globalAlpha = 0.2;
    for (let i = 0; i < 4; i++) {
      const w = 340 + i * 90, span = viewW + w, x = (((t * (5 + i * 3) - off * 0.6 + i * 370) % span) + span) % span - w / 2, y = rest - 24 - i * 17 + up * 0.8, g = ctx.createRadialGradient(0, 0, 2, 0, 0, w / 2);
      g.addColorStop(0, '#f6f8d8'); g.addColorStop(1, 'rgba(246,248,216,0)');
      ctx.save(); ctx.translate(x, y); ctx.scale(1, 0.13); ctx.fillStyle = g; ctx.fillRect(-w / 2, -w / 2, w, w); ctx.restore();
    }
    ctx.globalAlpha = 1;
    this.fireflies(ctx, mid - off * 0.75, rest + up * 0.85, t);
    ctx.restore();
  }

  private haze(ctx: C, viewW: number, y: number, h: number, c: string, a: number) {
    const g = ctx.createLinearGradient(0, y - h, 0, y + 10);
    g.addColorStop(0, `rgba(${c},0)`); g.addColorStop(1, `rgba(${c},${a})`);
    ctx.fillStyle = g; ctx.fillRect(0, y - h, viewW, h + 60);
  }

  /** Light coming down through the leaves, breathing as they move. */
  private shafts(ctx: C, x: number, y: number, t: number) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 7; i++) {
      const a = 0.1 + 0.09 * Math.sin(t * (0.23 + i * 0.05) + i * 2.1), x0 = x - 210 + i * 62 + Math.sin(t * 0.07 + i) * 10, w = 10 + (i * 37) % 26, run = 150 + i * 8;
      if (a <= 0.02) continue;
      const g = ctx.createLinearGradient(0, y - 350, 0, y - 10);
      g.addColorStop(0, `rgba(255,246,190,${a * 0.42})`); g.addColorStop(0.55, `rgba(250,240,170,${a * 0.26})`); g.addColorStop(1, 'rgba(240,240,170,0)');
      ctx.fillStyle = g;
      for (let n = 0; n < 5; n++) { // laid over one another, narrower each time: the sides stay soft
        const q = n * 0.095, w1 = w * 3.2;
        ctx.beginPath(); ctx.moveTo(x0 + w * q, y - 360); ctx.lineTo(x0 + w * (1 - q), y - 360); ctx.lineTo(x0 + run + w1 * (1 - q), y); ctx.lineTo(x0 + run + w1 * q, y); ctx.closePath(); ctx.fill();
      }
    }
    ctx.restore();
  }

  private water(ctx: C, ox: number, oy: number, t: number) {
    const { x, top, w, foot } = FALL, X = ox + x, Y = oy + top, H = foot - top;
    ctx.save();
    // it leaves the lip in one piece, breaks on two ledges and comes apart toward the foot
    const side = (k: number, s: number) => X + s * w * (0.34 + 0.16 * Math.min(1, k * 2.4) + 0.24 * smooth((k - 0.34) / 0.12) + 0.2 * smooth((k - 0.67) / 0.14) + 0.05 * Math.sin(k * 23 + s * 2) + 0.03 * Math.sin(k * 61 + s)) + w * (0.1 * smooth((k - 0.34) / 0.12) - 0.12 * smooth((k - 0.67) / 0.14));
    ctx.beginPath();
    for (let i = 0; i <= 44; i++) ctx.lineTo(side(i / 44, -1), Y + (H * i) / 44);
    for (let i = 44; i >= 0; i--) ctx.lineTo(side(i / 44, 1), Y + (H * i) / 44);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, Y, 0, Y + H);
    g.addColorStop(0, 'rgba(214,234,214,0.85)'); g.addColorStop(0.35, 'rgba(226,241,220,0.9)'); g.addColorStop(0.37, 'rgba(250,254,242,0.95)'); g.addColorStop(0.5, 'rgba(224,240,216,0.86)'); g.addColorStop(0.7, 'rgba(226,241,216,0.86)'); g.addColorStop(0.72, 'rgba(250,254,242,0.95)'); g.addColorStop(1, 'rgba(246,250,228,0.8)');
    ctx.fillStyle = g; ctx.fill(); ctx.clip();
    ctx.lineCap = 'round';
    for (let i = 0; i < 52; i++) { // threads of water, each falling at its own speed
      const v = 0.34 + hash2(i, 71) * 0.3, p = (t * v + hash2(i, 72)) % 1, l = 0.08 + hash2(i, 73) * 0.2, k0 = p * 1.25 - 0.22, q = hash2(i, 75);
      ctx.strokeStyle = i % 3 ? 'rgba(255,255,255,0.7)' : 'rgba(128,176,156,0.5)'; ctx.lineWidth = 0.6 + hash2(i, 74) * 1.3;
      ctx.beginPath();
      for (let n = 0; n <= 4; n++) { const k = clamp(k0 + (l * n) / 4, 0, 1); ctx.lineTo(lerp(side(k, -1), side(k, 1), q), Y + H * k); }
      ctx.stroke();
    }
    ctx.restore();
    for (let i = 0; i < 9; i++) { // spray rising where it lands
      const p = (t * 0.2 + i / 9) % 1, r = 12 + 34 * p, px = X + Math.sin(i * 2.4) * w * 0.9 + (i % 2 ? 1 : -1) * p * 22, py = oy + foot + 4 - p * 30, q = ctx.createRadialGradient(px, py, 1, px, py, r);
      q.addColorStop(0, `rgba(250,253,236,${0.4 * (1 - p)})`); q.addColorStop(1, 'rgba(250,253,236,0)');
      ctx.fillStyle = q; ctx.fillRect(px - r, py - r, r * 2, r * 2);
    }
  }

  /** Parakeets crossing the light. */
  private birds(ctx: C, ox: number, oy: number, t: number) {
    const p = (t * 0.032) % 1.6;
    if (p > 1) return;
    for (let i = 0; i < 6; i++) {
      const x = ox - 420 + p * 900 - i * 15 - (i % 2) * 9, y = oy - 214 + Math.sin(p * 7 + i * 0.5) * 12 + (i % 3) * 9, f = Math.sin(t * 13 + i * 1.7);
      ctx.fillStyle = i % 3 === 2 ? '#c8543a' : '#3f8f55';
      ctx.beginPath(); ctx.ellipse(x, y, 4.2, 1.3, 0.08, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.moveTo(x - 3, y); ctx.lineTo(x - 10, y + 0.8); ctx.lineTo(x - 3, y + 1); ctx.fill();
      ctx.beginPath(); ctx.moveTo(x + 1.4, y); ctx.quadraticCurveTo(x - 1.4, y - 5 * f, x - 4.6, y - 6.5 * f); ctx.lineTo(x - 2, y); ctx.fill();
    }
  }

  /** Vines let down from the roof, swaying. */
  private hangings(ctx: C, ox: number, oy: number, t: number) {
    ctx.lineCap = 'round';
    for (const v of this.vines) {
      const sw = Math.sin(t * 0.7 + v.phase) * 0.05 + Math.sin(t * 1.63 + v.phase * 2) * 0.018;
      const at = (k: number): [number, number] => [ox + v.x + Math.sin(sw * k * 1.6) * v.l * k, oy + v.y + v.l * k];
      ctx.strokeStyle = '#1b3324'; ctx.lineWidth = v.w;
      ctx.beginPath(); ctx.moveTo(...at(0)); ctx.quadraticCurveTo(...at(0.55), ...at(1)); ctx.stroke();
      for (let pass = 0; pass < 2; pass++) {
        ctx.fillStyle = pass ? '#6f9a45' : '#2f5c38';
        ctx.beginPath();
        for (let i = pass; i < v.leaves; i += 1 + pass) { const [x, y] = at(0.2 + (0.8 * (i + 1)) / v.leaves), s = i % 2 ? 1 : -1; leaf(ctx, x, y, 6.5, 2, Math.PI / 2 - s * 0.75 + sw * 3); }
        ctx.fill();
      }
    }
  }

  private fireflies(ctx: C, ox: number, oy: number, t: number) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const F = 1 + (this.more * 0.75) / 420;
    for (let i = 0; i < 26 * F; i++) {
      const b = Math.sin(t * (0.9 + hash2(i, 81) * 0.8) + i * 2.3);
      if (b < 0) continue;
      const x = ox + (hash2(i, 82) * 840 - 420) * F + Math.sin(t * 0.35 + i * 1.3) * 26, y = oy - 14 - hash2(i, 83) * 130 + Math.sin(t * 0.5 + i * 2.7) * 13, r = 5 + 3 * b;
      const g = ctx.createRadialGradient(x, y, 0.2, x, y, r);
      g.addColorStop(0, `rgba(250,255,170,${0.85 * b})`); g.addColorStop(0.3, `rgba(214,240,110,${0.32 * b})`); g.addColorStop(1, 'rgba(190,230,90,0)');
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    ctx.restore();
  }

  drawFloor(ctx: C, camX: number, v: { x: number; y: number; w: number; h: number }) {
    const { floorY: fy, cx, left, right } = this.def, W = this.side * 2;
    if (!this.ground) this.paint(this.res || 2);
    // the sheet is painted as seen from the middle; leaned over, it is seen from wherever the camera is
    const cv = this.ground!, shift = cx - camX;
    ctx.fillStyle = '#1d2a18'; ctx.fillRect(v.x - 20, fy + FRONT * 0.45, v.w + 40, FRONT * 0.6); // (leaned over at the far ends, the sheet does not reach the corners)
    ctx.save();
    ctx.transform(1, 0, shift / -HORIZON, 1, cx, fy);
    ctx.drawImage(cv, -W / 2, BACK - 20, W, FRONT - BACK + 30);
    ctx.restore();
    for (const g of this.grass) ctx.drawImage(g.cv, camX + shift * grow(g.d) - W / 2, fy + g.d - 24, W, 32);
    ctx.fillStyle = '#14201a'; ctx.fillRect(v.x - 20, fy + FRONT - 2, v.w + 40, 120);
    this.endTree(ctx, left, -1, fy, v.y); this.endTree(ctx, right, 1, fy, v.y);
  }

  /** The great trees that close the clearing. */
  private endTree(ctx: C, x: number, side: number, fy: number, top: number) {
    const y0 = Math.min(top, fy - 400) - 10, H = fy - y0, e = (y: number) => 7 * Math.sin(y * 0.021 + side) + 3 * Math.sin(y * 0.06); // the bark is never straight
    const edge = (k: number) => x + side * (4 + Math.abs(e(k * H)) * 0.8 - 26 * Math.exp(-k * H / 22));
    ctx.save();
    ctx.fillStyle = '#132019';
    ctx.beginPath(); ctx.moveTo(x + side * 120, fy + 12); ctx.lineTo(x - side * 34, fy + 9);
    for (let i = 0; i <= 40; i++) ctx.lineTo(edge(i / 40), fy + 4 - H * (i / 40));
    ctx.lineTo(x + side * 120, y0); ctx.closePath(); ctx.fill();
    ctx.lineCap = 'round';
    for (let n = 0; n < 9; n++) {
      ctx.strokeStyle = n % 3 ? '#243b2a' : '#39552f'; ctx.globalAlpha = 0.8; ctx.lineWidth = 1 + hash2(n, 9) * 1.4;
      ctx.beginPath(); for (let i = 0; i <= 24; i++) { const k = i / 24, u = edge(k) + side * (7 + n * 8 + Math.sin(k * 11 + n) * 3); i ? ctx.lineTo(u, fy + 2 - H * k) : ctx.moveTo(u, fy + 2); } ctx.stroke();
    }
    ctx.globalAlpha = 1; ctx.strokeStyle = '#a9b766'; ctx.lineWidth = 1.5;
    ctx.beginPath(); for (let i = 0; i <= 40; i++) { const k = i / 40, u = edge(k) + side * 0.8; i ? ctx.lineTo(u, fy + 4 - H * k) : ctx.moveTo(u, fy + 4); } ctx.stroke();
    for (let pass = 0; pass < 2; pass++) { // moss and small leaves up the edge
      ctx.fillStyle = pass ? '#83a046' : '#3c6535'; ctx.beginPath();
      for (let i = pass; i < 46; i++) { const k = Math.pow(hash2(i, 33 + pass), 1.6), u = edge(k) + side * hash2(i, 35) * 12; leaf(ctx, u, fy - H * k, 4 + hash2(i, 36) * 4, 1.5, Math.PI / 2 + side * (hash2(i, 37) - 0.8) * 1.6); }
      ctx.fill();
    }
    ctx.restore();
  }

  /** Leaves hanging between us and the fight. */
  drawFront(ctx: C, cam: Camera, viewW: number, viewH: number) {
    const L = this.front;
    if (!L) return;
    const off = cam.x - this.def.cx, rest = viewH * 0.8, up = this.def.floorY - cam.y + viewH / 2 - rest, sway = Math.sin(this.time * 0.6) * 1.6;
    ctx.save();
    ctx.globalAlpha = 0.94;
    ctx.drawImage(L.cv, viewW / 2 - off * L.depth - L.half + sway, rest + 18 + up * L.rise - UP, L.half * 2, UP + DOWN);
    ctx.restore();
  }

  shadow(ctx: C, x: number, feetY: number, r: number) {
    const h = Math.max(0, this.def.floorY - feetY), k = clamp(1 - h / 220, 0.25, 1);
    ctx.save();
    ctx.globalAlpha *= 0.46 * k; ctx.fillStyle = '#0e1a12';
    ctx.beginPath(); ctx.ellipse(x, this.def.floorY + 1.5, r * (0.65 + 0.35 * k), 3.6 * (0.6 + 0.4 * k), 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

/** The floor starts behind the fighters' feet and runs out under the camera; `grow` = how large things look d px below them. */
const BACK = -20, FRONT = 96, HORIZON = -91;
const smooth = (v: number) => { const u = clamp(v, 0, 1); return u * u * (3 - 2 * u); };
const grow = (d: number) => (d - HORIZON) / -HORIZON;
