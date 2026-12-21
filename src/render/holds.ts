import { TAU, clamp, easeOutCubic, rand } from '../core/math';
import { sfx } from '../core/audio';
import { CustomFx } from './fx';
import { glow } from './fire';
import type { World } from '../world';

/** What holds a foe in place: roots out of the ground, a block of ice, nothing to stand on, or sleep. */
export type HoldKind = 'root' | 'frost' | 'lift' | 'sleep';
type C = CanvasRenderingContext2D;
export interface Hold { kind: HoldKind; t: number; len: number; y: number; seed: number; drop: boolean }

/** A number in 0..1 that is always the same for the same place in the drawing. */
const hash = (n: number) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); };

/** Drawn twice: `front` false before the body, true after it, so that he is inside it. */
export function drawHold(c: C, h: Hold, x: number, y: number, w: number, tall: number, front: boolean) {
  const left = h.len - h.t;
  c.save();
  if (h.kind === 'sleep') { if (front) drawSleep(c, x, y - tall * 0.78, h.t, clamp(left / 20, 0, 1)); } else if (h.kind === 'root') drawRoots(c, x, y, w, tall, easeOutCubic(clamp(h.t / 16, 0, 1)) * clamp(left / 14, 0, 1), h.seed, h.t, front);
  else if (h.kind === 'frost') {
    const crack = clamp(1 - left / 34, 0, 1), j = crack > 0 ? Math.sin(h.t * 2.1) * 0.5 * crack : 0;
    drawIce(c, x + j, y, w, tall, easeOutCubic(clamp(h.t / 9, 0, 1)), crack, h.seed, front);
  } else drawLift(c, x, y, h.y, w, tall, clamp(h.t / 14, 0, 1) * (h.drop ? 0.25 : 1), h.t, h.seed, front);
  c.restore();
}

/** Three letters z drifting up from his bowed head. */
function drawSleep(c: C, x: number, y: number, t: number, k: number) {
  c.lineJoin = 'round'; c.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const u = ((t / 110 + i / 3) % 1), s = 2 + 3.2 * u, a = Math.sin(Math.PI * Math.min(1, u * 1.1)) * k;
    if (t < 30 + i * 12 || a <= 0.02) continue;
    const px = x + 5 + 15 * u + Math.sin(u * 7 + i) * 2.5, py = y - 4 - 27 * u;
    c.globalAlpha = a;
    for (const [col, w] of [['#16120f', 3], ['#dff0bd', 1.4]] as const) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(px - s, py - s); c.lineTo(px + s, py - s); c.lineTo(px - s, py + s); c.lineTo(px + s, py + s); c.stroke(); }
  }
}

const BARK = ['#20160e', '#5a3f26', '#8d6b3d'];
/** Roots wind up round him from both sides: the half of each turn behind him is drawn first, the rest over him. */
function drawRoots(c: C, x: number, y: number, w: number, tall: number, k: number, seed: number, t: number, front: boolean) {
  if (k <= 0.02) return;
  if (!front) {
    c.save(); c.translate(x, y + 1); c.scale(1, 0.24); glow(c, 0, 0, w * 2.1, '130,220,110', 0.5 * k); c.restore();
    c.fillStyle = BARK[0]; c.beginPath(); c.ellipse(x, y + 1.5, w * 0.95 * k, 3, 0, 0, TAU); c.fill(); // the broken ground
  }
  c.lineCap = 'round'; c.lineJoin = 'round';
  const N = 26, strain = Math.sin(t * 0.5) * 0.35 * (t % 50 < 14 ? 1 : 0); // now and then he pulls at them
  for (let s = 0; s < 6; s++) {
    const a = hash(seed + s), side = s % 2 ? 1 : -1, top = tall * (0.42 + 0.42 * a) * k, turns = (2.1 + 1.5 * hash(seed + s + 9)) * side, ph = side > 0 ? 0 : Math.PI;
    const at = (u: number) => {
      const r = w * 0.5 + 4.5 - 2.5 * u + 5 * Math.pow(1 - u, 5), q = ph + u * turns * 1.7;
      return { x: x + Math.cos(q) * r + strain * u, y: y + 2 - u * top - Math.sin(q) * 1.5, over: Math.sin(q) * side > -0.12 || u < 0.1, r: (2.5 - 1.75 * u) * (0.8 + 0.4 * a) };
    };
    for (let L = 0; L < 3; L++) {
      c.strokeStyle = BARK[L];
      for (let i = 0; i < N; i++) {
        const p = at(i / N), q = at((i + 1) / N);
        if (p.over !== front) continue;
        c.lineWidth = L === 0 ? p.r * 2 + 1.5 : L === 1 ? p.r * 2 : p.r * 0.55;
        const o = L === 2 ? p.r * 0.45 : 0;
        c.beginPath(); c.moveTo(p.x - o, p.y - o); c.lineTo(q.x - o, q.y - o); c.stroke();
      }
    }
    if (front) for (let i = 1; i < 4; i++) { // a few leaves, opening as it climbs
      const u = i / 4 + 0.12 * a, p = at(u), open = clamp((k - u * 0.7) * 4, 0, 1), d = i % 2 ? 1 : -1;
      if (!p.over || open <= 0) continue;
      c.save(); c.translate(p.x, p.y); c.rotate(-0.6 * d + 0.12 * Math.sin(t * 0.08 + i + s)); c.scale(d * open, open);
      c.fillStyle = '#2c4a22'; c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(3.4, -3.6, 7, 0); c.quadraticCurveTo(3.4, 2.4, 0, 0); c.fill();
      c.fillStyle = '#6aa344'; c.beginPath(); c.moveTo(0.4, -0.2); c.quadraticCurveTo(3.4, -2.9, 6.4, -0.1); c.lineTo(0.4, -0.2); c.fill();
      c.restore();
    }
  }
}

/** One crystal standing at (x, y): lit on one face, dark on the other. */
export function crystal(c: C, x: number, y: number, w: number, h: number, tilt: number, a: number) {
  c.save();
  c.translate(x, y); c.rotate(tilt); c.globalAlpha *= a;
  const s = h * 0.2, half = w / 2;
  c.fillStyle = 'rgba(120,190,222,0.62)'; c.beginPath(); c.moveTo(-half, 0); c.lineTo(-half * 0.86, -h + s); c.lineTo(-half * 0.1, -h); c.lineTo(half * 0.1, 0); c.fill();
  c.fillStyle = 'rgba(206,240,252,0.72)'; c.beginPath(); c.moveTo(half * 0.1, 0); c.lineTo(-half * 0.1, -h); c.lineTo(half * 0.8, -h + s * 1.5); c.lineTo(half, 0); c.fill();
  c.strokeStyle = 'rgba(245,253,255,0.85)'; c.lineWidth = 0.7; c.lineJoin = 'round';
  c.beginPath(); c.moveTo(-half, 0); c.lineTo(-half * 0.86, -h + s); c.lineTo(-half * 0.1, -h); c.lineTo(half * 0.8, -h + s * 1.5); c.lineTo(half, 0); c.moveTo(-half * 0.1, -h); c.lineTo(half * 0.1, 0); c.stroke();
  c.restore();
}

function drawIce(c: C, x: number, y: number, w: number, tall: number, k: number, crack: number, seed: number, front: boolean) {
  if (!front) {
    glow(c, x, y - tall * 0.5, tall * 0.95, '150,220,255', 0.4 * k);
    for (let i = 0; i < 5; i++) { const u = i / 4 - 0.5; crystal(c, x + u * (w + 20), y + 1, 9 + 4 * hash(seed + i), tall * (0.62 + 0.5 * hash(seed + i + 5)) * k, u * 0.7, 0.8); }
    return;
  }
  // the block itself: clear enough to see him in it
  const W = w * 0.5 + 7, H = (tall + 6) * k;
  const pt = (i: number, px: number, py: number): [number, number] => [x + px * W + (hash(seed + i) - 0.5) * 4, y + 2 - py * H];
  const o = [pt(1, -1.05, 0), pt(2, -1.0, 0.55), pt(3, -0.62, 0.93), pt(4, 0.05, 1.06), pt(5, 0.7, 0.9), pt(6, 1.04, 0.5), pt(7, 1.08, 0)], m = [pt(8, -0.3, 0.62), pt(9, 0.4, 0.58), pt(10, 0.05, 0.2)];
  const face = (pts: [number, number][], col: string) => { c.fillStyle = col; c.beginPath(); pts.forEach((q, i) => (i ? c.lineTo(...q) : c.moveTo(...q))); c.closePath(); c.fill(); };
  face(o, 'rgba(150,214,240,0.36)');
  face([o[1], o[2], m[0]], 'rgba(235,250,255,0.34)'); face([o[2], o[3], m[0]], 'rgba(255,255,255,0.26)'); face([o[3], o[4], m[1]], 'rgba(210,242,255,0.22)');
  face([o[4], o[5], m[1]], 'rgba(92,160,200,0.26)'); face([o[5], o[6], m[2], m[1]], 'rgba(70,134,180,0.24)'); face([o[0], o[1], m[0], m[2]], 'rgba(200,236,250,0.16)');
  c.strokeStyle = 'rgba(244,253,255,0.9)'; c.lineWidth = 0.9; c.lineJoin = 'round';
  c.beginPath(); o.forEach((q, i) => (i ? c.lineTo(...q) : c.moveTo(...q))); c.stroke();
  c.strokeStyle = 'rgba(240,252,255,0.45)'; c.lineWidth = 0.6; c.beginPath();
  for (const [a, b] of [[o[2], m[0]], [o[3], m[0]], [o[3], m[1]], [o[4], m[1]], [o[5], m[1]], [m[0], m[2]], [m[1], m[2]], [o[0], m[2]], [o[6], m[2]], [o[1], m[0]]]) { c.moveTo(...a); c.lineTo(...b); }
  c.stroke();
  for (let i = 0; i < 4; i++) { const u = i / 3 - 0.5; crystal(c, x + u * (w + 22), y + 3, 6 + 3 * hash(seed + i + 20), (9 + 11 * hash(seed + i + 30)) * k, u * 0.9, 1); } // growing at his feet
  if (crack <= 0) return; // it will not hold much longer
  c.strokeStyle = 'rgba(255,255,255,0.95)'; c.lineWidth = 1; c.beginPath();
  for (let i = 0; i < 6; i++) {
    let a = hash(seed + i + 40) * TAU, px = x, py = y - H * 0.5;
    c.moveTo(px, py);
    for (let n = 0; n < 4; n++) { a += (hash(seed + i * 7 + n + 50) - 0.5) * 1.5; const l = W * 0.46 * crack; px = clamp(px + Math.cos(a) * l, x - W, x + W); py = clamp(py + Math.sin(a) * l * 1.5, y - H, y); c.lineTo(px, py); }
  }
  c.stroke();
}

function drawLift(c: C, x: number, y: number, ground: number, w: number, tall: number, k: number, t: number, seed: number, front: boolean) {
  if (k <= 0.02) return;
  const rx = w * 0.5 + 15;
  if (!front) {
    c.save(); c.globalCompositeOperation = 'lighter';
    const g = c.createLinearGradient(0, ground, 0, y - tall * 1.1); // the light he hangs in, soft at its sides
    g.addColorStop(0, `rgba(130,95,255,${0.15 * k})`); g.addColorStop(1, 'rgba(130,95,255,0)');
    c.fillStyle = g;
    for (const q of [1, 0.82, 0.62, 0.4]) { c.beginPath(); c.moveTo(x - rx * 0.75 * q, ground); c.lineTo(x - rx * 1.15 * q, y - tall * 1.1); c.lineTo(x + rx * 1.15 * q, y - tall * 1.1); c.lineTo(x + rx * 0.75 * q, ground); c.fill(); }
    c.restore();
    c.lineWidth = 1.3;
    for (let i = 0; i < 3; i++) { const u = (t * 0.014 + i / 3) % 1; c.strokeStyle = `rgba(200,182,255,${0.85 * k * (1 - u)})`; c.beginPath(); c.ellipse(x, ground + 1, rx * (1.25 - 0.75 * u), rx * 0.26 * (1.25 - 0.75 * u), 0, 0, TAU); c.stroke(); }
    glow(c, x, y - tall * 0.45, tall * 0.9, '160,130,255', 0.34 * k);
  }
  // bands of light turning round him, and pebbles that forgot to stay down
  c.lineCap = 'round';
  for (let i = 0; i < 2; i++) {
    const by = y - tall * (0.28 + 0.4 * i) + Math.sin(t * 0.06 + i * 2) * 2, a = t * 0.05 * (i ? -1 : 1) + seed;
    c.strokeStyle = `rgba(226,214,255,${0.85 * k})`; c.lineWidth = 1.5;
    for (let n = 0; n < 12; n++) {
      const q = a + (n / 12) * 4.2, r = q + 0.36;
      if (Math.sin(q) > 0 !== front) continue;
      c.globalAlpha = 0.25 + 0.75 * (n / 12);
      c.beginPath(); c.moveTo(x + Math.cos(q) * rx, by + Math.sin(q) * 4.5); c.lineTo(x + Math.cos(r) * rx, by + Math.sin(r) * 4.5); c.stroke();
    }
    c.globalAlpha = 1;
  }
  for (let i = 0; i < 9; i++) {
    const q = t * (0.018 + 0.012 * hash(seed + i)) + i * 2.3;
    if (Math.sin(q) > 0 !== front) continue;
    const up = (16 + 44 * hash(seed + i + 3)) * k + Math.sin(t * 0.05 + i) * 2, s = 1.2 + 2 * hash(seed + i + 6), px = x + Math.cos(q) * (rx + 7 * hash(seed + i + 9)), py = ground - up;
    c.fillStyle = '#2d2a3d'; c.beginPath(); c.moveTo(px - s, py); c.lineTo(px - s * 0.2, py - s); c.lineTo(px + s, py - s * 0.3); c.lineTo(px + s * 0.5, py + s * 0.8); c.fill();
    c.fillStyle = '#9d8fd0'; c.beginPath(); c.moveTo(px - s * 0.7, py - s * 0.1); c.lineTo(px - s * 0.2, py - s * 0.8); c.lineTo(px + s * 0.6, py - s * 0.3); c.fill();
  }
}

/** The ice gives way. */
export function shatter(w: World, x: number, y: number, bw: number, tall: number) {
  const bits = Array.from({ length: 20 }, () => ({ x: rand(-0.6, 0.6) * (bw + 8), y: -rand(0, 1) * tall, vx: rand(-95, 95), vy: rand(-190, -40), r: rand(0, TAU), v: rand(-9, 9), s: rand(2, 5.5) }));
  sfx.play('shatter');
  w.camera.addTrauma(0.12);
  w.particles.sparks(x, y - tall * 0.5, 12, '#e6f8ff', 0, TAU, 260);
  w.fx.push(new CustomFx(0.75, (c, k) => {
    const t = k * 0.75;
    c.globalAlpha = Math.min(1, (1 - k) * 2);
    for (const b of bits) {
      const px = x + b.x + b.vx * t, py = Math.min(y, y + b.y + b.vy * t + 380 * t * t);
      c.save(); c.translate(px, py); c.rotate(b.r + b.v * t);
      c.fillStyle = 'rgba(150,210,236,0.85)'; c.beginPath(); c.moveTo(-b.s, b.s * 0.4); c.lineTo(0, -b.s); c.lineTo(b.s * 0.8, b.s * 0.5); c.fill();
      c.fillStyle = 'rgba(240,252,255,0.95)'; c.beginPath(); c.moveTo(-b.s * 0.2, 0); c.lineTo(0, -b.s); c.lineTo(b.s * 0.8, b.s * 0.5); c.fill();
      c.restore();
    }
    c.globalAlpha = 1;
  }));
}
