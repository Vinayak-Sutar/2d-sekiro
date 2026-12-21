import { TAU, easeOutCubic } from '../core/math';
import { crescent, poly } from './inkBrush';
import { drawMonkeySolid, Joints, Pose } from '../player/monkeyRig';
import type { Look } from '../character/warrior';

export interface Effect {
  front: boolean;
  /** return false when finished */
  update(dt: number): boolean;
  draw(ctx: CanvasRenderingContext2D): void;
}

abstract class Timed implements Effect {
  t = 0;
  constructor(public life: number, public front = true) {}
  get k() { return Math.min(1, this.t / this.life); }
  update(dt: number) { this.t += dt; return this.t < this.life; }
  abstract draw(ctx: CanvasRenderingContext2D): void;
}

/** Expanding ink ring (perfect parry, impacts). */
export class Ring extends Timed {
  constructor(public x: number, public y: number, public r0: number, public r1: number, life: number, public color: string, public width = 3) { super(life); }
  draw(ctx: CanvasRenderingContext2D) {
    const e = easeOutCubic(this.k);
    ctx.globalAlpha = 1 - this.k;
    ctx.strokeStyle = this.color;
    ctx.lineWidth = this.width * (1 - this.k) + 0.3;
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.r0 + (this.r1 - this.r0) * e, 0, TAU);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
}

/** Manga speed lines radiating from a point. */
export class BurstLines extends Timed {
  angles: number[] = [];
  lens: number[] = [];
  constructor(public x: number, public y: number, n: number, public r0: number, public r1: number, life: number, public color: string) {
    super(life);
    for (let i = 0; i < n; i++) { this.angles.push(Math.random() * TAU); this.lens.push(0.5 + Math.random() * 0.5); }
  }
  draw(ctx: CanvasRenderingContext2D) {
    const e = easeOutCubic(this.k);
    ctx.fillStyle = this.color;
    ctx.globalAlpha = 1 - this.k * 0.8;
    for (let i = 0; i < this.angles.length; i++) {
      const a = this.angles[i];
      const ra = this.r0 + (this.r1 - this.r0) * e * 0.6;
      const rb = ra + (this.r1 - this.r0) * this.lens[i] * (1 - this.k * 0.5);
      const w = 2.2 * (1 - this.k);
      const nx = -Math.sin(a) * w, ny = Math.cos(a) * w;
      ctx.beginPath();
      ctx.moveTo(this.x + Math.cos(a) * ra + nx, this.y + Math.sin(a) * ra + ny);
      ctx.lineTo(this.x + Math.cos(a) * rb, this.y + Math.sin(a) * rb);
      ctx.lineTo(this.x + Math.cos(a) * ra - nx, this.y + Math.sin(a) * ra - ny);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

/** Crescent brush-slash arc that fades (enemy swings, big hits). */
export class SlashArc extends Timed {
  constructor(public x: number, public y: number, public r: number, public a0: number, public a1: number,
    public th: number, life: number, public color: string, public edge = '#16120f', front = true) { super(life, front); }
  draw(ctx: CanvasRenderingContext2D) {
    const k = this.k;
    const grow = easeOutCubic(Math.min(1, k * 3));
    const a1 = this.a0 + (this.a1 - this.a0) * grow;
    ctx.globalAlpha = 1 - k;
    crescent(ctx, this.x, this.y, this.r + 1.5, this.a0, a1, this.th + 2, this.edge, 7);
    crescent(ctx, this.x, this.y, this.r, this.a0, a1, this.th * (1 - k * 0.6), this.color, 8);
    ctx.globalAlpha = 1;
  }
}

/** Four-pointed impact star. */
export class HitSpark extends Timed {
  rot = Math.random() * Math.PI;
  constructor(public x: number, public y: number, public size: number, life: number, public color: string, public edge = '#16120f') { super(life); }
  draw(ctx: CanvasRenderingContext2D) {
    const s = this.size * (1 - this.k * 0.4) * (this.k < 0.15 ? this.k / 0.15 : 1);
    const star = (sc: number) => {
      const pts = [];
      for (let i = 0; i < 8; i++) {
        const a = this.rot + (i / 8) * TAU;
        const r = i % 2 === 0 ? s * sc : s * sc * 0.18;
        pts.push({ x: this.x + Math.cos(a) * r, y: this.y + Math.sin(a) * r });
      }
      return pts;
    };
    ctx.globalAlpha = 1 - this.k;
    poly(ctx, star(1.15), this.edge, 3, 0.4);
    poly(ctx, star(1), this.color, 4, 0.3);
    ctx.globalAlpha = 1;
  }
}

export class TextPop extends Timed {
  constructor(public x: number, public y: number, public text: string, public color: string, public size = 11, life = 0.9) { super(life); }
  draw(ctx: CanvasRenderingContext2D) {
    const k = this.k;
    ctx.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;
    ctx.font = `italic bold ${this.size}px "Palatino Linotype", "Book Antiqua", Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#16120f';
    const y = this.y - easeOutCubic(Math.min(1, k * 2)) * 14;
    ctx.strokeText(this.text, this.x, y);
    ctx.fillStyle = this.color;
    ctx.fillText(this.text, this.x, y);
    ctx.globalAlpha = 1;
  }
}

/** Fading silhouette copy of Sen (dash, jump kick). */
export class Afterimage extends Timed {
  constructor(public j: Joints, public p: Pose, public x: number, public y: number, public facing: number, public color: string, life = 0.22, public look: Look = 'veer') { super(life, false); }
  draw(ctx: CanvasRenderingContext2D) {
    ctx.globalAlpha = 0.45 * (1 - this.k);
    drawMonkeySolid(ctx, this.j, this.p, this.x, this.y, this.facing, this.color, this.look);
    ctx.globalAlpha = 1;
  }
}

/** A stone tooth that juts from the ground and sinks back (Earth Ripple, boss shockwave). */
export class StoneSpike extends Timed {
  lean = (Math.random() - 0.5) * 0.5;
  w = 7 + Math.random() * 5;
  constructor(public x: number, public gy: number, public h: number, life: number, public color = '#1f1a16', public tip = '#e8d6b0') { super(life, true); }
  draw(ctx: CanvasRenderingContext2D) {
    const k = this.k;
    const rise = k < 0.18 ? easeOutCubic(k / 0.18) : k > 0.6 ? 1 - (k - 0.6) / 0.4 : 1;
    const h = this.h * rise;
    if (h < 0.5) return;
    const tx = this.x + this.lean * h;
    poly(ctx, [
      { x: this.x - this.w, y: this.gy + 2 },
      { x: this.x - this.w * 0.4, y: this.gy - h * 0.55 },
      { x: tx, y: this.gy - h },
      { x: this.x + this.w * 0.5, y: this.gy - h * 0.5 },
      { x: this.x + this.w, y: this.gy + 2 },
    ], this.color, 5, 0.6);
    poly(ctx, [
      { x: tx, y: this.gy - h },
      { x: tx - 2.2, y: this.gy - h + 6 },
      { x: tx + 2.2, y: this.gy - h + 6 },
    ], this.tip, 6, 0.3);
  }
}

/** Generic callback-drawn effect. */
export class CustomFx extends Timed {
  constructor(life: number, public fn: (ctx: CanvasRenderingContext2D, k: number) => void, front = true) { super(life, front); }
  draw(ctx: CanvasRenderingContext2D) { this.fn(ctx, this.k); }
}
