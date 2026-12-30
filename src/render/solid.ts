/**
 * Roundness. The figures are made of plain filled shapes; while this is on (`form.k` > 0, set by RimLayer for whoever has
 * a body worth it) every shape is filled as a solid thing lit from above and in front: a warm lit side, its own colour,
 * a turn into cool shadow, and a little light thrown back up from the ground. Nobody's drawing has to know.
 *
 * A shape says how large it is as it is built (`mark`, from shapes.ts). The light stays where it is on the screen,
 * whichever way the figure faces or the limb is turned.
 */
type C = CanvasRenderingContext2D;
/** `quick`: the beast being drawn is a large one; `sil`: and only its outline is wanted just now, so what lies inside it can be left out */
export const form = { k: 0, on: false, quick: false, sil: false };
let x0 = 0, y0 = 0, x1 = 0, y1 = 0, turn = 0, any = 0;
/** this much of the picture is in the path being built; `a`: its long axis, when it has one */
export function mark(ax: number, ay: number, bx: number, by: number, a = 0) {
  if (!form.on) return;
  if (!any) { x0 = ax; y0 = ay; x1 = bx; y1 = by; turn = a; } else { x0 = Math.min(x0, ax); y0 = Math.min(y0, ay); x1 = Math.max(x1, bx); y1 = Math.max(y1, by); turn = 0; }
  any++;
}
/** a long thing at an angle: its own box, not the upright one round it */
let axis: { x: number; y: number; l: number; r: number } | null = null;
export function markAxis(ax: number, ay: number, bx: number, by: number, r: number) {
  if (!form.on) return;
  const first = !any; mark(Math.min(ax, bx) - r, Math.min(ay, by) - r, Math.max(ax, bx) + r, Math.max(ay, by) + r);
  axis = first ? { x: (ax + bx) / 2, y: (ay + by) / 2, l: Math.hypot(bx - ax, by - ay) / 2 + r, r } : null; if (first) turn = Math.atan2(by - ay, bx - ax);
}
export function markPts(p: { x: number; y: number }[], r = 0) {
  if (!form.on || !p.length) return;
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const q of p) { if (q.x < a) a = q.x; if (q.x > c) c = q.x; if (q.y < b) b = q.y; if (q.y > d) d = q.y; }
  mark(a - r, b - r, c + r, d + r); axis = null;
}
export function begin() { any = 0; axis = null; turn = 0; }

type RGB = [number, number, number];
const parse = (h: string): RGB | null => (h.length === 7 && h[0] === '#' ? [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)] : h.length === 4 && h[0] === '#' ? [parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16), parseInt(h[3] + h[3], 16)] : null);
const mix = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const css = (c: RGB) => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
const WARM: RGB = [255, 238, 196], COOL: RGB = [26, 22, 66], BACK: RGB = [128, 150, 205];
const known = new Map<string, CanvasGradient>();
/** a ball of this colour, one unit round, lit from direction `q` (sixteenths of a turn) */
function ball(c: C, col: string, base: RGB, q: number, k: number): CanvasGradient {
  const key = `${col}|${q}|${k}`; let g = known.get(key); if (g) return g;
  const a = (q / 16) * Math.PI * 2, lum = (base[0] * 0.3 + base[1] * 0.59 + base[2] * 0.11) / 255;
  g = c.createRadialGradient(Math.cos(a) * 0.52, Math.sin(a) * 0.52, 0.04, Math.cos(a) * 0.1, Math.sin(a) * 0.1, 1.22);
  const lit = mix(base, WARM, (0.24 + 0.2 * (1 - lum)) * k), dark = mix([base[0] * 0.6, base[1] * 0.58, base[2] * 0.66], COOL, 0.26), shade = mix(base, dark, k);
  g.addColorStop(0, css(lit)); g.addColorStop(0.24, css(mix(lit, base, 0.55))); g.addColorStop(0.46, css(base)); g.addColorStop(0.6, css(mix(base, shade, 0.62))); g.addColorStop(0.84, css(shade)); g.addColorStop(1, css(mix(shade, BACK, 0.17 * k)));
  if (known.size > 3000) known.clear(); known.set(key, g); return g;
}
/** Fill the path that has just been built. */
export function fillSolid(c: C, col: string) {
  const w = x1 - x0, h = y1 - y0; let rx = w / 2, ry = h / 2, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, a = 0;
  if (axis && axis.l > axis.r * 1.25) { rx = axis.l; ry = axis.r; cx = axis.x; cy = axis.y; a = turn; }
  const base = any && Math.min(rx, ry) >= 1.7 ? parse(col) : null;
  if (!base || (Math.min(rx, ry) < 4 && base[0] + base[1] + base[2] > 690)) { c.fillStyle = col; c.fill(); return; }
  // the light, as this shape sees it
  const m = c.getTransform(), co = Math.cos(a), si = Math.sin(a), ux = m.a * co + m.c * si, uy = m.b * co + m.d * si, vx = -m.a * si + m.c * co, vy = -m.b * si + m.d * co;
  const L = [-0.46, -0.89], q = Math.round((Math.atan2(vx * L[0] + vy * L[1], ux * L[0] + uy * L[1]) / (Math.PI * 2)) * 16 + 16) % 16;
  c.save(); c.translate(cx, cy); if (a) c.rotate(a); c.scale(rx, ry); c.fillStyle = ball(c, col, base, q, Math.min(1, form.k * Math.min(1, Math.min(rx, ry) / 4))); c.fill(); c.restore();
}
