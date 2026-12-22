import { Dhalait } from '../enemies/dhalait';
import { Padati } from '../enemies/padati';
import { Col, Enemy } from '../enemies/enemy';
import { capsule, circle } from '../character/shapes';
import { fillWith } from '../character/warrior';
import { TAU } from '../core/math';
import type { World } from '../world';

/** His own side wears sea green and white; the other, dark red and iron. Told apart at a glance, in the thick of it. */
export const COLOURS = {
  ally: { cloth: '#1f827c', wrap: '#efe6cb', dhoti: '#d9cda9', flag: '#1f827c', sign: '#f3dfa0' },
  foe: { cloth: '#4f1a1c', wrap: '#97201d', dhoti: '#6b5847', flag: '#8e1d1d', sign: '#1c1213' },
};
type C = CanvasRenderingContext2D;

/** Puts a man in one of the two armies. */
export function enlist<E extends Enemy>(e: E, camp: 'foe' | 'ally'): E {
  const k = COLOURS[camp];
  e.camp = camp;
  e.climbs = true;
  e.stalkable = false; // (nobody on a battlefield is caught unawares)
  if (e instanceof Padati || e instanceof Dhalait) e.wear(k.cloth, k.wrap, k.dhoti);
  if (camp === 'ally') { e.chakraDrop = 0; e.facing = 1; }
  return e;
}

/** A swallow-tailed war flag on its pole: foot of the pole at (x, y), the cloth blown towards `dir`. */
export function drawFlag(c: C, x: number, y: number, h: number, dir: number, t: number, k: { flag: string; sign: string }, w = 34, d = 19) {
  c.strokeStyle = '#17110f'; c.lineWidth = 3.4; c.lineCap = 'round'; c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - h); c.stroke();
  c.strokeStyle = '#8a5f36'; c.lineWidth = 1.8; c.stroke();
  const N = 8, wave = (u: number) => Math.sin(t * 5.2 - u * 5.4) * 2.8 * u, top = y - h + 3;
  const pt = (u: number, v: number) => [x + dir * (1 + u * w), top + v * d * (1 - 0.18 * u) + wave(u) + u * u * 2.6] as const;
  c.beginPath(); c.moveTo(...pt(0, 0));
  for (let i = 1; i <= N; i++) c.lineTo(...pt(i / N, 0));
  c.lineTo(...pt(0.72, 0.5));
  for (let i = N; i >= 0; i--) c.lineTo(...pt(i / N, 1));
  c.closePath();
  c.fillStyle = k.flag; c.fill(); c.strokeStyle = '#17110f'; c.lineWidth = 1.5; c.lineJoin = 'round'; c.stroke();
  c.save(); c.clip();
  c.lineWidth = 3; for (const u of [0.24, 0.5, 0.76]) { c.strokeStyle = u === 0.5 ? 'rgba(10,6,8,0.2)' : 'rgba(255,240,210,0.13)'; c.beginPath(); c.moveTo(...pt(u, 0)); c.lineTo(...pt(u + 0.05, 1)); c.stroke(); }
  const [sx, sy] = pt(0.33, 0.5), r = d * 0.2;
  c.fillStyle = k.sign; c.beginPath(); c.arc(sx, sy, r, 0, TAU); c.fill();
  c.beginPath(); for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; c.moveTo(sx + Math.cos(a - 0.2) * r * 1.2, sy + Math.sin(a - 0.2) * r * 1.2); c.lineTo(sx + Math.cos(a) * r * 1.9, sy + Math.sin(a) * r * 1.9); c.lineTo(sx + Math.cos(a + 0.2) * r * 1.2, sy + Math.sin(a + 0.2) * r * 1.2); } c.fill();
  c.restore();
  c.fillStyle = '#17110f'; c.beginPath(); c.moveTo(x - 3, y - h + 1); c.lineTo(x, y - h - 10); c.lineTo(x + 3, y - h + 1); c.fill(); // the spearhead
  c.fillStyle = '#cfd2d2'; c.beginPath(); c.moveTo(x - 1.7, y - h); c.lineTo(x, y - h - 7.6); c.lineTo(x + 1.7, y - h); c.fill();
}

/** Nishanchi, the man who carries the flag. He does not fight, and no one troubles him: where he is, the line is. */
export class Nishanchi extends Padati {
  private wind = Math.random() * 9;
  constructor(x: number, y: number, seed?: number) { super(x, y, seed); this.name = 'Nishanchi'; this.invuln = true; }
  update(w: World) { this.wind += 1 / 60; super.update(w); }
  drawBody(ctx: C, fx: number, fy: number, c: Col) {
    const h = this.joints.haF;
    drawFlag(ctx, fx + this.facing * h.x, Math.min(fy, fy + h.y + 26), 88, -1, this.wind, COLOURS.ally);
    super.drawBody(ctx, fx, fy, c);
  }
  /** no axe in his hand: only the pole, passing through his fist */
  protected axe(g: C, _j: unknown, _edge: number, flat: string | null) {
    const h = this.joints.haF;
    fillWith(g, flat ?? '#8a5f36', () => capsule(g, { x: h.x, y: h.y - 9 }, { x: h.x, y: h.y + 9 }, 1, 1));
    fillWith(g, flat ?? '#cfa04c', () => circle(g, h.x, h.y - 9, 1.2));
  }
}
