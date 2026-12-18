import { Vec } from '../core/math';
import { hash3 } from '../core/rng';

/**
 * Hand-drawn ink primitives.
 *
 * "Line boil": every shape's outline is jittered by a hash of (boil frame, shape seed, vertex).
 * The boil frame only changes every few frames, so outlines shimmer the way redrawn
 * hand-drawn frames do, instead of wobbling smoothly.
 */
let boil = 0;
export const setBoil = (b: number) => { boil = b; };
export const getBoil = () => boil;

export function wob(seed: number, i: number, amp: number): number {
  return (hash3(boil, seed, i) - 0.5) * 2 * amp;
}

/** A tapered brush stroke along a polyline: variable width, round caps, boiled edges. */
export function stroke(
  ctx: CanvasRenderingContext2D, pts: Vec[], w0: number, w1: number, color: string,
  seed = 0, amp = 0.35, bulge = 0.12,
) {
  const n = pts.length;
  if (n < 2) return;
  const L: Vec[] = [], R: Vec[] = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(i - 1, 0)], b = pts[Math.min(i + 1, n - 1)];
    let tx = b.x - a.x, ty = b.y - a.y;
    const len = Math.hypot(tx, ty) || 1;
    tx /= len; ty /= len;
    const t = i / (n - 1);
    const w = ((w0 + (w1 - w0) * t) * (1 + bulge * Math.sin(Math.PI * t))) / 2;
    const j1 = wob(seed, i * 2, amp), j2 = wob(seed, i * 2 + 1, amp);
    L.push({ x: pts[i].x - ty * (w + j1), y: pts[i].y + tx * (w + j1) });
    R.push({ x: pts[i].x + ty * (w + j2), y: pts[i].y - tx * (w + j2) });
  }
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(L[0].x, L[0].y);
  for (let i = 1; i < n; i++) ctx.lineTo(L[i].x, L[i].y);
  for (let i = n - 1; i >= 0; i--) ctx.lineTo(R[i].x, R[i].y);
  ctx.closePath();
  const p0 = pts[0], p1 = pts[n - 1];
  ctx.moveTo(p0.x + w0 / 2, p0.y);
  ctx.arc(p0.x, p0.y, Math.max(0.1, w0 / 2 + wob(seed, 99, amp * 0.5)), 0, Math.PI * 2);
  ctx.moveTo(p1.x + w1 / 2, p1.y);
  ctx.arc(p1.x, p1.y, Math.max(0.1, w1 / 2 + wob(seed, 98, amp * 0.5)), 0, Math.PI * 2);
  ctx.fill();
}

/** A limb segment a→b, subdivided so it can bulge and boil. */
export function limb(ctx: CanvasRenderingContext2D, a: Vec, b: Vec, w0: number, w1: number, color: string, seed = 0, amp = 0.3) {
  const pts: Vec[] = [];
  for (let i = 0; i <= 4; i++) {
    const t = i / 4;
    pts.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  }
  stroke(ctx, pts, w0, w1, color, seed, amp, 0.18);
}

/** Wobbly ellipse. */
export function blob(
  ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, rot: number,
  color: string, seed = 0, amp = 0.35, n = 14,
) {
  const c = Math.cos(rot), s = Math.sin(rot);
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const j = wob(seed, i, amp);
    const px = Math.cos(a) * (rx + j), py = Math.sin(a) * (ry + j);
    const x = cx + px * c - py * s, y = cy + px * s + py * c;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
}

/** Filled polygon with boiled vertices. */
export function poly(ctx: CanvasRenderingContext2D, pts: Vec[], color: string, seed = 0, amp = 0.3) {
  if (pts.length < 3) return;
  ctx.fillStyle = color;
  ctx.beginPath();
  pts.forEach((p, i) => {
    const x = p.x + wob(seed, i * 2, amp), y = p.y + wob(seed, i * 2 + 1, amp);
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.fill();
}

/** Thin boiled ink line (stroked). */
export function inkLine(ctx: CanvasRenderingContext2D, pts: Vec[], width: number, color: string, seed = 0, amp = 0.3) {
  if (pts.length < 2) return;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  pts.forEach((p, i) => {
    const x = p.x + wob(seed, i * 2, amp), y = p.y + wob(seed, i * 2 + 1, amp);
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.stroke();
}

/**
 * A crescent "brush slash" arc — the classic hand-drawn smear shape.
 * Centre (cx, cy), radius r, from angle a0 to a1, max thickness th.
 */
export function crescent(
  ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, a0: number, a1: number,
  th: number, color: string, seed = 0,
) {
  const n = 16;
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const a = a0 + (a1 - a0) * t;
    const rr = r + wob(seed, i, 0.6);
    const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  for (let i = n; i >= 0; i--) {
    const t = i / n;
    const a = a0 + (a1 - a0) * t;
    const thick = th * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.7)), 0.8);
    const rr = r - thick + wob(seed, i + 40, 0.5);
    ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
}
