import type { Vec } from '../core/math';

/**
 * Verlet cloth for Sen's cape and ribbons. Simulated in world space so it trails, billows and
 * settles on its own. Air is modelled as drag toward the wind velocity plus travelling flutter waves
 * whose strength grows with the relative air speed.
 */
export interface Pt { x: number; y: number; px: number; py: number }

export interface Air {
  /** wind velocity (px/s) */
  windX: number; windY: number;
  /** seconds */
  time: number;
  /** flutter strength multiplier (0 = still air) */
  flutter: number;
  /** cloth never sinks below this world y (the floor under the character), or null */
  groundY: number | null;
}

const mk = (x: number, y: number): Pt => ({ x, y, px: x, py: y });

function relax(a: Pt, b: Pt, len: number, k: number, pinA: boolean) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const d = Math.hypot(dx, dy) || 1e-6;
  const diff = ((d - len) / d) * k;
  if (pinA) { b.x -= dx * diff; b.y -= dy * diff; return; }
  a.x += dx * diff * 0.5; a.y += dy * diff * 0.5;
  b.x -= dx * diff * 0.5; b.y -= dy * diff * 0.5;
}

/**
 * A strip of cloth made of two edges (top + bottom) joined by rungs and shear diagonals.
 * Because the two edges can swing past each other, the strip twists and shows its lining.
 */
export class ClothStrip {
  top: Pt[] = [];
  bot: Pt[] = [];

  constructor(public n: number, public seg: number, public widths: number[], x: number, y: number,
    public gravity = 380, public drag = 2.4, public flutterAmp = 70) {
    this.reset(x, y);
  }

  reset(x: number, y: number) {
    this.top = []; this.bot = [];
    for (let i = 0; i < this.n; i++) {
      this.top.push(mk(x - i * this.seg, y));
      this.bot.push(mk(x - i * this.seg, y + this.widths[i]));
    }
  }

  update(aTop: Vec, aBot: Vec, air: Air, dt: number) {
    const SUB = 2, h = dt / SUB;
    for (let s = 0; s < SUB; s++) {
      const t = air.time + s * h;
      this.top[0].px = this.top[0].x; this.top[0].py = this.top[0].y;
      this.bot[0].px = this.bot[0].x; this.bot[0].py = this.bot[0].y;
      // pin roots (interpolate across substeps for smoothness)
      const k = (s + 1) / SUB;
      this.top[0].x += (aTop.x - this.top[0].x) * k; this.top[0].y += (aTop.y - this.top[0].y) * k;
      this.bot[0].x += (aBot.x - this.bot[0].x) * k; this.bot[0].y += (aBot.y - this.bot[0].y) * k;
      for (const edge of [this.top, this.bot]) {
        const phase = edge === this.top ? 0 : 0.7;
        for (let i = 1; i < this.n; i++) {
          const p = edge[i];
          const vx = (p.x - p.px) / h, vy = (p.y - p.py) / h;
          // direction along the cloth, for flutter normals
          const q = edge[i - 1];
          let tx = p.x - q.x, ty = p.y - q.y;
          const tl = Math.hypot(tx, ty) || 1;
          tx /= tl; ty /= tl;
          const rx = air.windX - vx, ry = air.windY - vy;
          const rel = Math.hypot(rx, ry);
          const along = i / (this.n - 1);
          const wave = Math.sin(t * 13 - i * 0.85 + phase) + 0.45 * Math.sin(t * 23.7 - i * 1.6 + phase * 2);
          const fl = this.flutterAmp * air.flutter * along * (0.25 + Math.min(1.6, rel / 160)) * wave;
          const ax = rx * this.drag + -ty * fl;
          const ay = this.gravity + ry * this.drag + tx * fl;
          const damp = 0.985;
          const nx = p.x + (p.x - p.px) * damp + ax * h * h;
          const ny = p.y + (p.y - p.py) * damp + ay * h * h;
          p.px = p.x; p.py = p.y;
          p.x = nx; p.y = ny;
        }
      }
      for (let it = 0; it < 6; it++) {
        for (let i = 1; i < this.n; i++) {
          relax(this.top[i - 1], this.top[i], this.seg, 1, i === 1);
          relax(this.bot[i - 1], this.bot[i], this.seg * 1.04, 1, i === 1);
          relax(this.top[i], this.bot[i], this.widths[i], 0.6, false);
          // light shear: keeps the strip from folding flat without making it a rigid board
          const dg = Math.hypot(this.seg, (this.widths[i] + this.widths[i - 1]) / 2);
          relax(this.top[i - 1], this.bot[i], dg, 0.08, i === 1);
          relax(this.bot[i - 1], this.top[i], dg, 0.08, i === 1);
        }
      }
      if (air.groundY !== null) {
        for (const edge of [this.top, this.bot]) for (let i = 1; i < this.n; i++) {
          const p = edge[i];
          if (p.y > air.groundY - 0.5) { p.y = air.groundY - 0.5; p.px += (p.x - p.px) * 0.4; }
        }
      }
    }
  }
}

/** A single-edge ribbon (headband ties, sash end, sword tassel). */
export class Ribbon {
  pts: Pt[] = [];
  constructor(public n: number, public seg: number, x: number, y: number,
    public gravity = 300, public drag = 2.0, public flutterAmp = 90, public phase = 0) {
    this.reset(x, y);
  }

  reset(x: number, y: number) {
    this.pts = [];
    for (let i = 0; i < this.n; i++) this.pts.push(mk(x - i * this.seg * 0.3, y + i * this.seg * 0.95)); // hanging
    this.vx = this.vy = 0;
  }

  private vx = 0;
  private vy = 0;

  update(anchor: Vec, air: Air, dt: number) {
    const SUB = 2, h = dt / SUB;
    // When the body stops dead (end of a dash, a landing), real cloth is held back by the body and the
    // air. Hand most of that sudden change on to the whole ribbon, so it swings on instead of exploding.
    const ax0 = anchor.x - this.pts[0].x, ay0 = anchor.y - this.pts[0].y;
    if (Math.hypot(ax0, ay0) > 60) { // teleported (respawn, a blink strike): carry the whole ribbon along
      for (const p of this.pts) { p.x += ax0; p.px += ax0; p.y += ay0; p.py += ay0; }
      this.vx = this.vy = 0;
      return;
    }
    const jx = ax0 - this.vx, jy = ay0 - this.vy, jolt = Math.hypot(jx, jy);
    if (jolt > 1.2 && jolt < 40) {
      const k = 0.72 * (1 - 1.2 / jolt) / SUB;
      for (let i = 1; i < this.n; i++) { this.pts[i].px -= jx * k; this.pts[i].py -= jy * k; }
    }
    this.vx = ax0; this.vy = ay0;
    for (let s = 0; s < SUB; s++) {
      const t = air.time + s * h;
      const p0 = this.pts[0];
      p0.px = p0.x; p0.py = p0.y;
      const k = (s + 1) / SUB;
      p0.x += (anchor.x - p0.x) * k; p0.y += (anchor.y - p0.y) * k;
      for (let i = 1; i < this.n; i++) {
        const p = this.pts[i], q = this.pts[i - 1];
        const vx = (p.x - p.px) / h, vy = (p.y - p.py) / h;
        let tx = p.x - q.x, ty = p.y - q.y;
        const tl = Math.hypot(tx, ty) || 1;
        tx /= tl; ty /= tl;
        const rx = air.windX - vx, ry = air.windY - vy;
        const rel = Math.hypot(rx, ry);
        const along = i / (this.n - 1);
        const fl = this.flutterAmp * air.flutter * along * (0.3 + Math.min(1.8, rel / 140)) * Math.sin(t * 17 - i * 1.1 + this.phase);
        const ax = rx * this.drag - ty * fl, ay = this.gravity + ry * this.drag + tx * fl;
        const nx = p.x + (p.x - p.px) * 0.985 + ax * h * h;
        const ny = p.y + (p.y - p.py) * 0.985 + ay * h * h;
        p.px = p.x; p.py = p.y; p.x = nx; p.y = ny;
      }
      for (let it = 0; it < 3; it++) for (let i = 1; i < this.n; i++) relax(this.pts[i - 1], this.pts[i], this.seg, 1, i === 1);
      if (air.groundY !== null) for (let i = 1; i < this.n; i++) {
        const p = this.pts[i];
        if (p.y > air.groundY - 0.4) { p.y = air.groundY - 0.4; p.px += (p.x - p.px) * 0.4; }
      }
    }
  }
}

/** A chain with shape springs toward per-segment rest angles (the prehensile tail). */
export class SpringChain {
  pts: Pt[] = [];
  constructor(public n: number, public seg: number, x: number, y: number) { this.reset(x, y); }

  reset(x: number, y: number) {
    this.pts = [];
    for (let i = 0; i < this.n; i++) this.pts.push(mk(x - i * this.seg, y));
  }

  update(anchor: Vec, rest: number[], stiff0: number, stiff1: number, gravity: number, damping: number, dt: number) {
    const p0 = this.pts[0];
    p0.px = p0.x; p0.py = p0.y; p0.x = anchor.x; p0.y = anchor.y;
    for (let i = 1; i < this.n; i++) {
      const p = this.pts[i];
      const vx = (p.x - p.px) * damping, vy = (p.y - p.py) * damping;
      p.px = p.x; p.py = p.y;
      p.x += vx; p.y += vy + gravity * dt * dt;
    }
    for (let it = 0; it < 3; it++) {
      for (let i = 1; i < this.n; i++) {
        const a = this.pts[i - 1], b = this.pts[i];
        if (it === 0) {
          const k = stiff0 + (stiff1 - stiff0) * ((i - 1) / (this.n - 2));
          b.x += (a.x + Math.cos(rest[i - 1]) * this.seg - b.x) * k;
          b.y += (a.y + Math.sin(rest[i - 1]) * this.seg - b.y) * k;
        }
        relax(a, b, this.seg, 1, true);
      }
    }
  }
}
