import type { Enemy } from '../enemies/enemy';
import type { World } from '../world';

/** the box that holds a man and all he carries, round the ground at his feet */
const L = 96, UP = 128, DOWN = 22, KEEP = 3;

/**
 * A man in the crowd: his drawing is kept for three frames and only moved, as in a film drawn on threes. With a dozen
 * on the field it is what makes that affordable. Whoever is fighting the hero is always drawn afresh.
 */
class Sketch {
  private cv = document.createElement('canvas');
  private c = this.cv.getContext('2d')!;
  private at = -99; private key = ''; private z = 0;
  draw(ctx: CanvasRenderingContext2D, e: Enemy, alpha: number, w: World) {
    const m = ctx.getTransform(), z = m.a, fx = e.cx + (e.px - e.x) * (1 - alpha), fy = e.feetY + (e.py - e.y) * (1 - alpha), key = `${e.state}${e.facing}`;
    const W = Math.ceil(L * 2 * z), H = Math.ceil((UP + DOWN) * z);
    if (w.frame - this.at >= KEEP || w.frame < this.at || key !== this.key || z !== this.z) {
      if (this.cv.width !== W || this.cv.height !== H) { this.cv.width = W; this.cv.height = H; }
      const c = this.c;
      c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, W, H);
      c.setTransform(z, 0, 0, z, (L - fx) * z, (UP - fy) * z);
      e.draw(c, alpha, w);
      this.at = w.frame - (this.at < 0 ? Math.floor(Math.abs(e.cx)) % KEEP : 0); this.key = key; this.z = z; // (not all on the same frame)
    }
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.cv, Math.round(m.a * (fx - L) + m.e), Math.round(m.d * (fy - UP) + m.f));
    ctx.restore();
  }
}
const kept = new WeakMap<Enemy, Sketch>();
export function drawSoldier(ctx: CanvasRenderingContext2D, e: Enemy, alpha: number, w: World) {
  if (!w.battle || (e.camp === 'foe' && (!e.mark || e.credit)) || e.dead || e.flash > 0 || e.slain || e.held || e.burnT > 0 || e.seized > 0) { e.draw(ctx, alpha, w); return; }
  let s = kept.get(e); if (!s) kept.set(e, s = new Sketch());
  s.draw(ctx, e, alpha, w);
}
