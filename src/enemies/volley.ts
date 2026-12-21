import { sfx } from '../core/audio';
import { Projectile } from './projectile';
import { GOLD } from '../render/particles';
import type { Actor, World } from '../world';

const GAP = 62, WARN = 26;

/**
 * For trying the high guard: shots from the upper left and the upper right, falling at Sen from about 50 degrees,
 * one side or the other. Each is warned by a glint where it will come from. (A boss who shoots from above will
 * use the same kind of shot.)
 */
export class Volley implements Actor {
  private t = 0;
  private sides: number[];
  constructor(n = 8) {
    this.sides = Array.from({ length: n }, () => (Math.random() < 0.5 ? -1 : 1));
  }
  private at(w: World, i: number) {
    const p = w.player, s = this.sides[i];
    return { x: p.cx + s * 130, y: p.y - 150, s };
  }
  update(w: World): boolean {
    this.world = w;
    this.t++;
    const i = Math.floor(this.t / GAP), k = this.t % GAP;
    if (i >= this.sides.length) return false;
    if (k === WARN) {
      const { x, y } = this.at(w, i), p = w.player, dx = p.cx - x, dy = p.cy - y, l = Math.hypot(dx, dy);
      const shot = new Projectile('orb', x, y, (dx / l) * 270, (dy / l) * 270, 'enemy', 12, null, 6, 220);
      w.projectiles.push(shot);
      sfx.play('swish', 0.5);
    }
    return true;
  }
  draw(ctx: CanvasRenderingContext2D) {
    const k = this.t % GAP, i = Math.floor(this.t / GAP);
    if (k >= WARN || i >= this.sides.length || !this.world) return;
    const { x, y } = this.at(this.world, i), a = k / WARN;
    ctx.save();
    ctx.globalAlpha = 0.35 + 0.65 * a;
    ctx.fillStyle = GOLD;
    ctx.beginPath(); ctx.arc(x, y, 2 + 4 * a, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  world: World | null = null;
}
