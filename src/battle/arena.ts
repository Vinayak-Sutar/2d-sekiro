import { Rect, approach, clamp } from '../core/math';
import { hash2 } from '../core/rng';
import { sfx } from '../core/audio';
import { drawFlames, glow } from '../render/fire';
import type { World } from '../world';

type C = CanvasRenderingContext2D;
const INKY = '#17110f', TALL = 104;

/** A piece of the field made into a ring: wreckage at both ends of it goes up in flames, and no one passes until it is settled. */
export class Arena {
  shut = false;
  /** how high the fire stands, 0..1 */
  private k = 0;
  constructor(readonly x0: number, readonly x1: number, private h: number, private ground: (x: number) => number) {}

  get room(): Rect { return { x: this.x0, y: 0, w: this.x1 - this.x0, h: this.h }; }
  get gone() { return !this.shut && this.k <= 0; }
  close(w: World) {
    if (this.shut) return;
    this.shut = true;
    sfx.play('fireBlow', 1); sfx.play('fireBoom', 0.5); w.camera.addTrauma(0.25);
    for (const x of this.ends) w.particles.embers(x, this.ground(x) - 20, 24, '#ffb04a', 170);
  }
  /** what he can stand between */
  private get ends() { return [this.x0 + 16, this.x1 - 16]; }

  step(w: World) {
    this.k = approach(this.k, this.shut ? 1 : 0, this.shut ? 0.045 : 0.02);
    if (this.k > 0.3 && w.frame % 7 === 0) { const x = this.ends[w.frame % 2]; w.particles.embers(x, this.ground(x) - 40, 1, '#ffb04a', 70); }
  }
  /** Keeps someone inside. Returns -1 or 1 if he came up against that end, else 0. */
  hold(b: { x: number; w: number; vx: number }, room = 0): number {
    const lo = this.x0 + 34 + room, hi = this.x1 - 34 - room - b.w, x = clamp(b.x, lo, hi);
    if (x === b.x) return 0;
    const side = b.x < x ? -1 : 1;
    b.x = x; if (b.vx * side > 0) b.vx = 0;
    return side;
  }

  draw(c: C, t: number, front: boolean) {
    if (this.k <= 0) return;
    for (const [i, x] of this.ends.entries()) {
      const y = this.ground(x) + 3, up = Math.min(1, this.k * 1.6);
      if (!front) { // broken stakes, a shield, a wheel: heaped up, black against the fire
        glow(c, x, y - 46, 150 * this.k, '255,130,50', 0.5 + 0.05 * Math.sin(t * 9 + i));
        drawFlames(c, x, y, 58, TALL * this.k, t, i * 7 + 2, 1);
        c.strokeStyle = INKY; c.lineCap = 'round';
        for (let n = 0; n < 7; n++) { const a = -1.57 + (hash2(n, 31 + i) - 0.5) * 1.5, L = (24 + hash2(n, 33 + i) * 26) * up, bx = x + (n - 3) * 7; c.lineWidth = 4 + hash2(n, 35) * 2.4; c.beginPath(); c.moveTo(bx, y); c.lineTo(bx + Math.cos(a) * L, y + Math.sin(a) * L); c.stroke(); }
        c.lineWidth = 3.4; c.beginPath(); c.arc(x - 9, y - 9 * up, 12 * up, 0, 7); c.moveTo(x - 9, y - 9 * up); c.lineTo(x + 2, y - 13 * up); c.moveTo(x - 9, y - 9 * up); c.lineTo(x - 14, y - 19 * up); c.stroke();
      } else drawFlames(c, x, y + 2, 66, 40 * this.k, t + 5, i * 3 + 11, 1);
    }
  }
}
