import { overlap } from '../core/math';
import { sfx } from '../core/audio';
import { T } from '../tuning';
import { Ring, TextPop } from '../render/fx';
import { GOLD } from '../render/particles';
import { blob, poly, stroke } from '../render/inkBrush';
import type { World } from '../world';

/** Stone incense shrine: touching it sets the respawn point and restores health. */
export class Shrine {
  lit = false;
  glow = 0;
  constructor(public x: number, public y: number) {}

  update(w: World) {
    this.glow += (this.lit ? 1 : 0.2) * 0.05;
    const area = { x: this.x - 16, y: this.y - 40, w: 32, h: 40 };
    if (!this.lit && overlap(area, w.player.hurtbox()) && w.player.state !== 'dead') {
      for (const s of w.shrines) s.lit = false;
      this.lit = true;
      w.checkpoint = { x: this.x, y: this.y };
      w.player.hp = T.maxHp;
      w.player.hpGhost = T.maxHp;
      sfx.play('shrine');
      w.fx.push(new Ring(this.x, this.y - 18, 4, 50, 0.6, GOLD, 3));
      w.fx.push(new TextPop(this.x, this.y - 44, 'Shrine kindled', GOLD, 10, 1.4));
      w.particles.embers(this.x, this.y - 22, 20, GOLD, 70);
    }
    if (this.lit && Math.random() < 0.15) w.particles.embers(this.x + (Math.random() - 0.5) * 6, this.y - 26, 1, '#ffb066', 15);
  }

  draw(ctx: CanvasRenderingContext2D) {
    const x = this.x, y = this.y;
    if (this.lit) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const r = 50 + Math.sin(this.glow * 3) * 4;
      const g = ctx.createRadialGradient(x, y - 24, 2, x, y - 24, r);
      g.addColorStop(0, 'rgba(255,190,100,0.45)');
      g.addColorStop(1, 'rgba(255,130,60,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - 24 - r, r * 2, r * 2);
      ctx.restore();
    }
    poly(ctx, [{ x: x - 11, y }, { x: x + 11, y }, { x: x + 9, y: y - 5 }, { x: x - 9, y: y - 5 }], '#16120f', 300);
    stroke(ctx, [{ x, y: y - 5 }, { x, y: y - 22 }], 9, 8, '#2b241f', 301, 0.3, 0);
    poly(ctx, [{ x: x - 7, y: y - 20 }, { x: x + 7, y: y - 20 }, { x: x + 6, y: y - 31 }, { x: x - 6, y: y - 31 }], '#16120f', 302);
    blob(ctx, x, y - 25.5, 3.4, 3.6, 0, this.lit ? '#ffcf80' : '#4a3f35', 303, 0.3, 10);
    poly(ctx, [{ x: x - 13, y: y - 30 }, { x, y: y - 38 }, { x: x + 13, y: y - 30 }, { x: x + 10, y: y - 28 }, { x: x - 10, y: y - 28 }], '#16120f', 304);
    stroke(ctx, [{ x: x - 12, y: y - 29.5 }, { x: x + 12, y: y - 29.5 }], 1.2, 1.2, '#8a6a3c', 305, 0.3, 0);
    // incense sticks
    for (const ox of [-3, 0, 3]) {
      stroke(ctx, [{ x: x + ox, y: y - 5 }, { x: x + ox * 1.3, y: y - 12 }], 0.8, 0.6, '#8a4a32', 306 + ox, 0.2, 0);
      if (this.lit) { ctx.fillStyle = '#ff7a3a'; ctx.fillRect(x + ox * 1.3 - 0.6, y - 13, 1.2, 1.2); }
    }
  }
}
