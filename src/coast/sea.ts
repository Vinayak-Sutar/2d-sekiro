import { Rect, clamp, easeInOut } from '../core/math';
import { sfx } from '../core/audio';
import { hash2 } from '../core/rng';
import type { World } from '../world';

type C = CanvasRenderingContext2D;

/** how deep his feet hang when he floats: he is up to the chest in it, and otherwise free */
export const FLOAT = 26;
/** the surface of a pool that is full to this floor: floating in it he pulls himself out over the edge without a jump */
export const brim = (floorY: number) => floorY + 3;

/** The tide: out, coming in, in, going out. One clock for the whole coast. */
export const OUT = 330, IN = 540, TURN = 870, PERIOD = 1080;
export function tide(f: number): number {
  const t = f % PERIOD;
  return t < OUT ? 0 : t < IN ? easeInOut((t - OUT) / (IN - OUT)) : t < TURN ? 1 : 1 - easeInOut((t - TURN) / (PERIOD - TURN));
}

export interface WaterDef {
  x0: number; x1: number;
  /** the surface, out and in (y) */
  low: number; high: number;
  bottom: number;
  /** what moves it: the moon, a bell, or nothing */
  by: 'tide' | 'bell' | 'still';
  /** open sea: something lives in it that does not let him swim far */
  deep?: boolean;
  /** in a cave: it glows a little where it is stirred */
  dark?: boolean;
  /** under a roof of rock: it fills to that, and shows no surface once it has */
  roof?: number;
}

/** One stretch of water. It never drowns anyone: it lifts him, until he goes under by himself (`Player.diving`). */
export class Water {
  y: number; k = 0;
  private want = 0;
  constructor(readonly def: WaterDef) { this.y = def.low; }
  has(x: number, feet: number) { return x >= this.def.x0 && x <= this.def.x1 && feet > Math.min(this.y, this.def.high) - 40 && feet <= this.def.bottom + 6; }
  /** a bell water, sent up or down */
  send(to = this.want ? 0 : 1) { this.want = to; }
  get moving() { return this.def.by === 'bell' && Math.abs(this.want - this.k) > 0.01; }
  still() { this.want = this.k = 0; this.y = this.def.low; }

  step(w: World) {
    const d = this.def;
    if (d.by === 'tide') {
      this.k = tide(w.frame);
      const t = w.frame % PERIOD;
      if ((t === OUT || t === TURN) && Math.abs(clamp(w.camera.x, d.x0, d.x1) - w.camera.x) < 260) sfx.play('surge', t === OUT ? 0.8 : 0.5);
    } else if (d.by === 'bell') this.k += clamp(this.want - this.k, -1 / 170, 1 / 170);
    this.y = d.low + (d.high - d.low) * (d.by === 'bell' ? easeInOut(this.k) : this.k) + (d.by === 'still' ? Math.sin(w.frame * 0.03) * 1.6 : 0);
  }

  /** the line of the surface, waves and all */
  at(x: number, t: number) { const s = this.def.dark ? 0.5 : 1; return this.y + (Math.sin(x * 0.045 + t * 1.7) * 1.5 + Math.sin(x * 0.021 - t * 1.1) * 1.9) * s; }

  /** Behind the people: the water's own dark, so that what is in it stands before something. */
  drawBack(c: C, v: Rect, t: number) { this.fill(c, v, t, this.def.dark ? 0.5 : 0.42, true); }
  /** Before them: thinner, and its bright edge. */
  drawFront(c: C, v: Rect, t: number) { this.fill(c, v, t, this.def.dark ? 0.3 : 0.28, false); }

  private fill(c: C, v: Rect, t: number, a: number, back: boolean) {
    const d = this.def, shut = d.roof !== undefined && this.y < d.roof, x0 = Math.max(d.x0, v.x - 12), x1 = Math.min(d.x1, v.x + v.w + 12), off = back ? -5 : 0, y0 = this.y + off;
    if (x1 <= x0 || y0 > v.y + v.h + 6 || d.bottom < v.y) return;
    const low = Math.min(d.bottom, v.y + v.h + 4), tt = back ? t + 7 : t, step = 10;
    const top = () => { if (shut) { c.lineTo(x0, d.roof!); c.lineTo(x1, d.roof!); return; } for (let x = x0; ; x = Math.min(x1, x + step)) { c.lineTo(x, this.at(x, tt) + off); if (x >= x1) break; } };
    const g = c.createLinearGradient(0, y0, 0, y0 + 190);
    const [s, m, e] = d.dark ? ['40,150,160', '16,74,104', '8,30,58'] : ['86,196,190', '28,124,146', '12,58,92'];
    g.addColorStop(0, `rgba(${s},${a})`); g.addColorStop(0.35, `rgba(${m},${a + 0.12})`); g.addColorStop(1, `rgba(${e},${a + (back ? 0.28 : 0.14)})`); // (thinner before him than behind him, or he is lost in it)
    c.fillStyle = g; c.beginPath(); c.moveTo(x0, low); top(); c.lineTo(x1, low); c.closePath(); c.fill();
    if (shut) return;
    c.lineCap = 'round'; c.lineJoin = 'round';
    if (back) { c.strokeStyle = d.dark ? 'rgba(120,230,220,0.3)' : 'rgba(226,250,240,0.45)'; c.lineWidth = 1; c.beginPath(); c.moveTo(x0, this.at(x0, tt) + off); top(); c.stroke(); return; }
    c.strokeStyle = d.dark ? 'rgba(130,240,226,0.75)' : 'rgba(244,255,248,0.92)'; c.lineWidth = 1.8; c.beginPath(); c.moveTo(x0, this.at(x0, tt)); top(); c.stroke();
    // broken foam under the edge, and light lying on it further down
    c.lineWidth = 1.1;
    for (let i = Math.floor(x0 / 34); i <= x1 / 34; i++) {
      const h = hash2(i, 5), x = i * 34 + h * 20 + Math.sin(t * 0.6 + i) * 7, w = 6 + h * 13, yy = 5 + hash2(i, 7) * 9, b = 0.5 + 0.5 * Math.sin(t * (0.8 + h) + i * 2.1);
      if (x < x0 + 2 || x + w > x1 - 2) continue;
      c.strokeStyle = d.dark ? `rgba(120,255,226,${0.32 * b})` : `rgba(236,255,250,${0.5 * b})`;
      c.beginPath(); c.moveTo(x, this.at(x, t) + yy); c.quadraticCurveTo(x + w / 2, this.at(x, t) + yy - 1.8, x + w, this.at(x + w, t) + yy); c.stroke();
    }
    // at a wall it climbs a little, and falls back white
    for (const [x, s2] of [[d.x0, 1], [d.x1, -1]] as const) if (x > v.x - 20 && x < v.x + v.w + 20) {
      const u = 0.5 + 0.5 * Math.sin(t * 1.9 + x), y = this.at(x, t);
      c.fillStyle = `rgba(246,255,250,${0.55 + 0.3 * u})`; c.beginPath(); c.moveTo(x, y - 3 - 6 * u); c.quadraticCurveTo(x + s2 * 5, y - 2, x + s2 * (13 + 5 * u), y + 0.5); c.lineTo(x, y + 2.5); c.closePath(); c.fill();
    }
  }
}

/** Water thrown up where something went in or came out. */
export function splash(w: World, x: number, y: number, k = 1) {
  sfx.play('splash', Math.min(1.2, 0.4 + k * 0.6));
  const n = Math.round(7 + 13 * k);
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.5, s = (90 + Math.random() * 190) * (0.6 + 0.5 * k);
    w.particles.spawn({ type: 'drop', x: x + (Math.random() - 0.5) * 16 * k, y, vx: Math.cos(a) * s * 0.7, vy: Math.sin(a) * s, life: 0.45 + Math.random() * 0.35, size: 0.9 + Math.random() * 1.3, color: Math.random() < 0.6 ? '#eafff8' : '#9fe0d8', grav: 620, drag: 0.99 });
  }
}
