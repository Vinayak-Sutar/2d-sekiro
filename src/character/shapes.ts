import type { Vec } from '../core/math';
import { mark, markAxis, markPts } from '../render/solid';

/**
 * Clean vector primitives for the silhouette style: no jitter, no boil.
 * Every function adds to the current path; callers beginPath()/fill().
 */

/** Tapered capsule: circles of radius ra at a and rb at b, joined by their outer tangents. */
export function capsule(ctx: CanvasRenderingContext2D, a: Vec, b: Vec, ra: number, rb: number) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  markAxis(a.x, a.y, b.x, b.y, Math.max(ra, rb));
  if (d <= Math.abs(ra - rb) + 0.01) {
    const big = ra > rb ? a : b, r = Math.max(ra, rb);
    ctx.moveTo(big.x + r, big.y);
    ctx.arc(big.x, big.y, r, 0, Math.PI * 2);
    return;
  }
  const th = Math.atan2(dy, dx);
  const ph = Math.acos(Math.max(-1, Math.min(1, (ra - rb) / d)));
  ctx.moveTo(a.x + Math.cos(th + ph) * ra, a.y + Math.sin(th + ph) * ra);
  ctx.lineTo(b.x + Math.cos(th + ph) * rb, b.y + Math.sin(th + ph) * rb);
  ctx.arc(b.x, b.y, rb, th + ph, th - ph, true);
  ctx.lineTo(a.x + Math.cos(th - ph) * ra, a.y + Math.sin(th - ph) * ra);
  ctx.arc(a.x, a.y, ra, th - ph, th + ph, true);
  ctx.closePath();
}

export function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  mark(x - r, y - r, x + r, y + r);
  ctx.moveTo(x + r, y);
  ctx.arc(x, y, r, 0, Math.PI * 2);
}

export function ellipse(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, rot = 0) {
  const s = Math.abs(Math.sin(rot)), c = Math.abs(Math.cos(rot)); mark(x - rx * c - ry * s, y - rx * s - ry * c, x + rx * c + ry * s, y + rx * s + ry * c);
  ctx.moveTo(x + Math.cos(rot) * rx, y + Math.sin(rot) * rx);
  ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
}

/** Closed Catmull-Rom spline through pts (as cubic Béziers). */
export function smoothClosed(ctx: CanvasRenderingContext2D, pts: Vec[], tension = 1) {
  const n = pts.length;
  if (n < 3) return;
  const k = tension / 6;
  markPts(pts);
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    ctx.bezierCurveTo(
      p1.x + (p2.x - p0.x) * k, p1.y + (p2.y - p0.y) * k,
      p2.x - (p3.x - p1.x) * k, p2.y - (p3.y - p1.y) * k,
      p2.x, p2.y,
    );
  }
  ctx.closePath();
}

/** Open Catmull-Rom spline through pts; continues the current path (lineTo the first point). */
export function smoothOpen(ctx: CanvasRenderingContext2D, pts: Vec[], move = true, tension = 1) {
  const n = pts.length;
  if (n < 2) return;
  const k = tension / 6;
  if (move) ctx.moveTo(pts[0].x, pts[0].y); else ctx.lineTo(pts[0].x, pts[0].y);
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(n - 1, i + 2)];
    ctx.bezierCurveTo(
      p1.x + (p2.x - p0.x) * k, p1.y + (p2.y - p0.y) * k,
      p2.x - (p3.x - p1.x) * k, p2.y - (p3.y - p1.y) * k,
      p2.x, p2.y,
    );
  }
}

/** Left/right offset curves of a polyline with per-point half-widths. */
export function offsets(pts: Vec[], half: (i: number) => number): { l: Vec[]; r: Vec[] } {
  const l: Vec[] = [], r: Vec[] = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    let tx = b.x - a.x, ty = b.y - a.y;
    const tl = Math.hypot(tx, ty) || 1;
    tx /= tl; ty /= tl;
    const w = half(i);
    l.push({ x: pts[i].x - ty * w, y: pts[i].y + tx * w });
    r.push({ x: pts[i].x + ty * w, y: pts[i].y - tx * w });
  }
  return { l, r };
}

/** A smooth tapered tube along pts (tail, ribbons). Rounded root, pointed or rounded tip. */
export function tube(ctx: CanvasRenderingContext2D, pts: Vec[], half: (i: number) => number, roundTip = true) {
  const n = pts.length;
  if (n < 2) return;
  const { l, r } = offsets(pts, half);
  markPts(pts, half(0));
  smoothOpen(ctx, l, true);
  const tip = pts[n - 1], prev = pts[n - 2];
  const ang = Math.atan2(tip.y - prev.y, tip.x - prev.x);
  const hw = half(n - 1);
  if (roundTip && hw > 0.05) ctx.arc(tip.x, tip.y, hw, ang + Math.PI / 2, ang - Math.PI / 2, true);
  else ctx.lineTo(tip.x + Math.cos(ang) * hw * 2, tip.y + Math.sin(ang) * hw * 2);
  smoothOpen(ctx, r.slice().reverse(), false);
  const root = pts[0], nx = pts[1];
  const a0 = Math.atan2(nx.y - root.y, nx.x - root.x);
  ctx.arc(root.x, root.y, half(0), a0 - Math.PI / 2, a0 + Math.PI / 2, true);
  ctx.closePath();
}

/** A curved, tapering spike (hair tufts, crest): from a base of width w at b, along dir, bending by `bend`. */
export function tuft(ctx: CanvasRenderingContext2D, b: Vec, dirAng: number, len: number, w: number, bend: number) {
  const dx = Math.cos(dirAng), dy = Math.sin(dirAng);
  const nx = -dy, ny = dx;
  const tipA = dirAng + bend;
  const tip = { x: b.x + Math.cos(tipA) * len, y: b.y + Math.sin(tipA) * len };
  const midA = dirAng + bend * 0.45;
  const mid = { x: b.x + Math.cos(midA) * len * 0.55, y: b.y + Math.sin(midA) * len * 0.55 };
  ctx.moveTo(b.x + nx * w * 0.5, b.y + ny * w * 0.5);
  ctx.quadraticCurveTo(mid.x + nx * w * 0.42, mid.y + ny * w * 0.42, tip.x, tip.y);
  ctx.quadraticCurveTo(mid.x - nx * w * 0.3, mid.y - ny * w * 0.3, b.x - nx * w * 0.5, b.y - ny * w * 0.5);
  ctx.closePath();
}
