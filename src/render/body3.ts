import type { Vec } from '../core/math';
import { capsule, ellipse, smoothClosed } from '../character/shapes';
import { fillWith } from '../character/warrior';
import { form } from './solid';

type C = CanvasRenderingContext2D;
type Tone = (c: string) => string;
/** a place on a body: x forward out of its chest, y down (as on the screen), z out of its side, toward us when it faces right */
export interface P3 { x: number; y: number; z: number }
export const p3 = (x: number, y: number, z = 0): P3 => ({ x, y, z });
export type Shape = (e: number) => void;

/**
 * A body with a back to it. A thing drawn from the side and squeezed as it turns looks like the paper it is; this one is
 * turned. Every joint has a depth, `yaw` says which way it faces (0 = right, a quarter turn = at us, a half = left), and
 * a ball stays a ball all the way round: only the places move, never the thickness.
 *
 * Shapes are made with `ball`, `limb`, `chain`, `hull`, and put down with `mass`: first all of them a little larger in
 * the dark, then each in its colour. `add` keeps what is nearer for last.
 */
export class Stage {
  readonly c: number; readonly s: number; private list: { d: number; f: () => void }[] = [];
  /** `look`: how far from above it is seen. `long`: along itself it is drawn this much longer, to make up for standing a little askew. */
  constructor(readonly g: C, readonly tone: Tone, readonly yaw: number, readonly look = 0.13, readonly long = 1) { this.c = Math.cos(yaw); this.s = Math.sin(yaw); }
  depth(p: P3) { return p.x * this.s + p.z * this.c; }
  at(p: P3): Vec { return { x: p.x * this.c * this.long - p.z * this.s, y: p.y + this.depth(p) * this.look }; }
  /** how much a side of it faces us: 1 = full on, below 0 = turned away */
  shows(n: P3) { return this.depth(n) / (Math.hypot(n.x, n.y, n.z) || 1); }
  add(p: P3 | number, f: () => void) { this.list.push({ d: typeof p === 'number' ? p : this.depth(p), f }); }
  flush() { this.list.sort((a, b) => a.d - b.d); for (const q of this.list) q.f(); this.list = []; }

  /** `r`: along, up, across; `a`: tipped forward by this much */
  ball(p: P3, r: [number, number, number], a = 0): Shape { const q = this.at(p), w = Math.hypot(r[0] * this.c, r[2] * this.s), h = Math.hypot(r[1], Math.hypot(r[0] * this.s, r[2] * this.c) * this.look); return (e) => ellipse(this.g, q.x, q.y, w + e, h + e, a * this.c); }
  limb(a: P3, b: P3, ra: number, rb: number): Shape { const p = this.at(a), q = this.at(b); return (e) => capsule(this.g, p, q, ra + e, rb + e); }
  /** something long that bends: as thick end on as it is from the side */
  chain(ps: P3[], half: (i: number) => number): Shape {
    const q = ps.map((p) => this.at(p)), g = this.g;
    return (e) => { for (let i = 0; i < q.length - 1; i++) { const a = q[i], b = q[i + 1], ra = half(i) + e, rb = half(i + 1) + e; if (Math.hypot(b.x - a.x, b.y - a.y) > Math.abs(ra - rb) + 0.05) capsule(g, a, b, ra, rb); else { const o = ra > rb ? a : b, r = Math.max(ra, rb); g.moveTo(o.x + r, o.y); g.arc(o.x, o.y, r, 0, Math.PI * 2, true); } } };
  }
  hull(ps: P3[], tension = 0.9): Shape { const q = ps.map((p) => this.at(p)), m = q.reduce((a, b) => ({ x: a.x + b.x / q.length, y: a.y + b.y / q.length }), { x: 0, y: 0 }); return (e) => smoothClosed(this.g, e ? q.map((v) => { const l = Math.hypot(v.x - m.x, v.y - m.y) || 1; return { x: v.x + ((v.x - m.x) / l) * e, y: v.y + ((v.y - m.y) / l) * e }; }) : q, tension); }
  mass(dark: string, shapes: [string, Shape][], e = 1.3) { for (const [, f] of shapes) fillWith(this.g, this.tone(dark), () => f(e)); if (form.sil) return; for (const [col, f] of shapes) fillWith(this.g, this.tone(col), () => f(0)); }
  /** something that lies inside its outline */
  fill(col: string, f: Shape) { if (form.sil) return; fillWith(this.g, this.tone(col), () => f(0)); }
}
