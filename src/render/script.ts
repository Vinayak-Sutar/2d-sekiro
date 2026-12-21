import { TAU, clamp } from '../core/math';
import { FIRE, drawFlames, glow } from './fire';

/**
 * Devanagari written in fire. The letters are drawn here, stroke by stroke with a broad reed pen, and not set in a
 * font: every phone and computer shows the same hand, and they can be seen being written.
 *
 * Script is never mirrored. It runs left to right whichever way the man who calls it is facing.
 *
 * Units: the headline is at y = 0 and the foot of the letters at y = 97. The pen's edge is cut along "\", as a
 * Devanagari pen is, so strokes that way are thin and strokes across it are full.
 */
type Pt = [number, number];
/** `bar` = headline, its ends lifted; `stem` = an upright, drawn out to a point; plain = an even stroke. */
interface Stroke { p: Pt[]; as?: 'bar' | 'stem' }
const bar = (x0: number, x1: number): Stroke => ({ as: 'bar', p: [[x0 - 9, -7], [x0, 0], [x0 + 16, 1], [(x0 + x1) / 2, -1], [x1 - 14, 0], [x1, -2], [x1 + 10, -11]] });
const stem = (x: number): Stroke => ({ as: 'stem', p: [[x, 0], [x, 34], [x + 0.5, 70], [x - 3, 100], [x - 10, 112]] });
const s = (...p: Pt[]): Stroke => ({ p });

const LETTERS: Record<string, { name: string; strokes: Stroke[] }> = {
  aa: { name: 'आ', strokes: [s([-80, 8], [-68, -1], [-48, 0], [-31, 12], [-33, 31], [-48, 40], [-60, 41]), s([-50, 40], [-29, 46], [-22, 62], [-31, 78], [-50, 81], [-69, 69], [-84, 48]), s([-33, 41], [-19, 49], [0, 47], [15, 33]), stem(15), stem(58), bar(-18, 76)] },
  gne: { name: 'ग्ने', strokes: [s([-39, 0], [-39, 30], [-39, 60]), s([-60, 44], [-50, 48], [-38, 48]), s([38, 47], [12, 47], [-12, 47], [-18, 49]), s([-4, 48], [-1, 58], [-2, 66]), stem(38), s([39, 0], [27, -26], [10, -44], [-10, -46], [-18, -38]), bar(-66, 60)] },
  yaa: { name: 'या', strokes: [s([-39, 0], [-31, 15], [-36, 32], [-50, 40], [-61, 41]), s([-61, 41], [-55, 60], [-36, 71], [-13, 66], [1, 54]), stem(1), stem(45), bar(-68, 64)] },
  stra: { name: 'स्त्र', strokes: [s([-35, 0], [-30, 18], [-37, 37], [-51, 43], [-63, 34]), s([-61, 37], [-45, 64], [-30, 82], [-13, 97]), s([-47, 45], [-25, 46], [0, 45]), s([54, 31], [22, 31], [4, 39], [1, 56], [9, 78], [25, 94]), s([55, 43], [38, 55], [19, 69]), stem(55), bar(-68, 72)] },
};
/** आग्नेयास्त्र, Agneyastra, a syllable to each of the four signs. */
export const AGNEYASTRA = ['aa', 'gne', 'yaa', 'stra'] as const;

/** A smooth line through the points, and how far along it each piece is. */
function smooth(p: Pt[]): Pt[] {
  const out: Pt[] = [], at = (i: number) => p[clamp(i, 0, p.length - 1)], N = 7;
  for (let i = 0; i < p.length - 1; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < N; k++) {
      const t = k / N, q = (n: 0 | 1) => 0.5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t * t * t);
      out.push([q(0), q(1)]);
    }
  }
  out.push(p[p.length - 1]);
  return out;
}

interface Laid { x: number; y: number; w: number }
const cache = new Map<string, Laid[][]>();
function laid(id: string): Laid[][] {
  let v = cache.get(id);
  if (!v) {
    v = LETTERS[id].strokes.map(({ p, as }) => {
      const q = smooth(p), n = q.length - 1;
      return q.map(([x, y], i) => {
        const u = i / n, ends = Math.min(1, Math.min(u, 1 - u) / 0.14);
        return { x, y, w: as === 'stem' ? 1 - 0.85 * Math.pow(clamp((u - 0.55) / 0.45, 0, 1), 1.4) : as === 'bar' ? 0.25 + 0.75 * ends : 0.62 + 0.38 * ends };
      });
    });
    cache.set(id, v);
  }
  return v;
}

/** Lay down what the pen has written so far (`k` 0..1) as one path. */
function pen(c: CanvasRenderingContext2D, strokes: Laid[][], k: number) {
  const total = strokes.reduce((n, l) => n + l.length - 1, 0);
  let left = total * k;
  c.beginPath();
  for (const l of strokes) {
    for (let i = 0; i < l.length - 1 && left > 0; i++, left--) {
      const a = l[i], b = l[i + 1], e = 6, ax = e * a.w, bx = e * b.w; // half the pen's edge
      const q: Pt[] = [[a.x - ax, a.y - ax], [b.x - bx, b.y - bx], [b.x + bx, b.y + bx], [a.x + ax, a.y + ax]];
      // always the same way round, or overlapping pieces would cut holes in one another
      let area = 0;
      for (let j = 0; j < 4; j++) { const m = q[j], n = q[(j + 1) % 4]; area += m[0] * n[1] - n[0] * m[1]; }
      if (area < 0) q.reverse();
      c.moveTo(q[0][0], q[0][1]); for (let j = 1; j < 4; j++) c.lineTo(q[j][0], q[j][1]); c.closePath();
    }
    if (left <= 0) break;
  }
}

/**
 * One syllable, its middle at (x, y), `size` px from headline to foot. `k` 0..1 how much of it is written,
 * `hot` 0..1 how fiercely it burns.
 */
export function drawSyllable(c: CanvasRenderingContext2D, id: string, x: number, y: number, size: number, k: number, hot: number, t: number, alpha = 1) {
  if (alpha <= 0.01 || k <= 0) return;
  const l = laid(id), z = size / 97, seed = id.length * 3.1 + id.charCodeAt(0);
  glow(c, x, y, size * (1.05 + 0.3 * hot), '255,140,50', (0.3 + 0.2 * hot) * alpha);
  c.save();
  c.globalAlpha *= alpha;
  c.translate(x, y);
  c.lineJoin = 'round'; c.lineCap = 'round';
  // flames standing on the headline and licking off the shoulders of the letter, behind it
  const reach = Math.max(...l.flat().map((q) => q.x)), start = Math.min(...l.flat().map((q) => q.x)), mid = (reach + start) / 2, f = clamp(k * 1.6 - 0.5, 0, 1);
  drawFlames(c, mid * z, -36 * z, (reach - start) * 0.86 * z, size * (0.72 + 0.4 * hot), t, seed, f); // (in the world's own measure, so that they are as broad as any other flame)
  drawFlames(c, mid * z, 26 * z, (reach - start) * 0.7 * z, size * 0.6, t + 2.1, seed + 4, f * 0.8);
  c.scale(z, z); c.translate(0, -44);
  pen(c, l, k);
  c.strokeStyle = '#2c0b05'; c.lineWidth = 11; c.stroke(); c.fillStyle = '#2c0b05'; c.fill();
  c.strokeStyle = FIRE[0]; c.lineWidth = 5.5; c.stroke();
  const g = c.createLinearGradient(0, -40, 0, 108);
  g.addColorStop(0, FIRE[2]); g.addColorStop(0.35, FIRE[3]); g.addColorStop(0.62, FIRE[4]); g.addColorStop(1, '#fffdf0');
  c.strokeStyle = g; c.lineWidth = 2.6; c.stroke(); c.fillStyle = g; c.fill();
  // where the pen is now, white hot
  if (k < 1) {
    let left = l.reduce((n, q) => n + q.length - 1, 0) * k;
    for (const q of l) { if (left < q.length) { const at = q[Math.floor(left)]; c.fillStyle = '#ffffff'; c.beginPath(); c.arc(at.x, at.y, 11, 0, TAU); c.fill(); break; } left -= q.length - 1; }
  }
  c.restore();
}
