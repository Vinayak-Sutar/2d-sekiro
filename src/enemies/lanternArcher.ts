import { clamp, rand } from '../core/math';
import { sfx } from '../core/audio';
import { blob, poly, stroke } from '../render/inkBrush';
import { Col, Enemy } from './enemy';
import { Projectile } from './projectile';
import type { World } from '../world';

/** Lantern Archer — a haunted paper lantern that spits slow fire you can parry straight back. */
export class LanternArcher extends Enemy {
  cd = 60 + Math.floor(Math.random() * 60);
  anchorY: number;
  constructor(x: number, y: number) {
    super(x, y + 13, 22, 26, 40);
    this.postureMax = 30;
    this.deflectStagger = 30;
    this.gravity = false;
    this.name = 'Lantern Archer';
    this.bleeds = false;
    this.poiseMax = 20;
    this.anchorY = y;
    this.chakraDrop = 12;
  }

  think(w: World) {
    const p = w.player;
    const dx = p.cx - this.cx;
    const adx = Math.abs(dx);
    this.facing = dx < 0 ? -1 : 1;
    const awake = adx < 340 && Math.abs(p.cy - this.cy) < 220 && p.state !== 'dead';
    // hover: keep ~170px away, bob around the anchor height
    const tx = awake ? p.cx - Math.sign(dx || 1) * 170 : this.spawnX;
    const ty = this.anchorY + Math.sin(w.frame * 0.04 + this.spawnX) * 10;
    if (this.state !== 'stagger' && this.state !== 'flinch') {
      this.vx = clamp((tx - this.cx) * 1.4, -80, 80);
      this.vy = clamp((ty - this.cy) * 2, -70, 70);
    } else {
      this.vx *= 0.9; this.vy *= 0.9;
    }
    switch (this.state) {
      case 'idle':
        if (awake && --this.cd <= 0) this.setState('windup');
        break;
      case 'windup':
        if (this.t === 0) sfx.play('windup', 0.6);
        if (this.t >= 36) {
          const a = Math.atan2(p.cy - 4 - this.cy, p.cx - this.cx);
          w.projectiles.push(new Projectile('orb', this.cx + Math.cos(a) * 12, this.cy + Math.sin(a) * 12, Math.cos(a) * 215, Math.sin(a) * 215, 'enemy', 15, this, 6, 300));
          sfx.play('shoot');
          this.vx = -Math.cos(a) * 60;
          this.cd = 90 + rand(0, 40);
          this.setState('idle');
        }
        break;
      case 'stagger':
        if (this.t >= this.staggerFrames) this.setState('idle');
        break;
      case 'flinch':
        if (this.t >= 12) this.setState('idle');
        break;
    }
  }

  die(w: World) {
    super.die(w);
    this.gravity = true;
  }

  drawBody(ctx: CanvasRenderingContext2D, fx: number, fy: number, c: Col, w: World) {
    const cy = fy - this.h / 2;
    const charge = this.state === 'windup' ? this.t / 36 : 0;
    // inner glow
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const r = 24 + charge * 18;
    const g = ctx.createRadialGradient(fx, cy, 2, fx, cy, r);
    g.addColorStop(0, `rgba(255,150,80,${0.35 + charge * 0.4})`);
    g.addColorStop(1, 'rgba(255,90,40,0)');
    ctx.fillStyle = g;
    ctx.fillRect(fx - r, cy - r, r * 2, r * 2);
    ctx.restore();
    // tattered paper tails
    for (let i = 0; i < 3; i++) {
      const bx = fx - 5 + i * 5;
      const sw = Math.sin(w.frame * 0.12 + i * 1.7) * 3;
      stroke(ctx, [{ x: bx, y: cy + 11 }, { x: bx + sw * 0.5, y: cy + 17 }, { x: bx + sw, y: cy + 24 }], 2.4, 0.8, c('#e9dcc0'), 120 + i, 0.4, 0);
    }
    // body
    blob(ctx, fx, cy, 12.5, 13.5, 0, c('#16120f'), 121);
    blob(ctx, fx, cy, 11, 12, 0, c(charge > 0 ? '#e0472f' : '#b8342a'), 122);
    blob(ctx, fx, cy, 6 + charge * 3, 9, 0, c('#f2a45a'), 123, 0.5);
    for (const ox of [-6, 0, 6]) stroke(ctx, [{ x: fx + ox * 0.6, y: cy - 11 }, { x: fx + ox, y: cy }, { x: fx + ox * 0.6, y: cy + 11 }], 0.9, 0.9, c('#16120f'), 124 + ox, 0.25, 0);
    poly(ctx, [{ x: fx - 7, y: cy - 13 }, { x: fx + 7, y: cy - 13 }, { x: fx + 5, y: cy - 17 }, { x: fx - 5, y: cy - 17 }], c('#16120f'), 130);
    poly(ctx, [{ x: fx - 6, y: cy + 12 }, { x: fx + 6, y: cy + 12 }, { x: fx + 4, y: cy + 15 }, { x: fx - 4, y: cy + 15 }], c('#16120f'), 131);
    // eye tracks Sen
    const ex = fx + this.facing * 2.5;
    blob(ctx, ex, cy - 2, 4, 3, 0, c('#f3e7cc'), 132, 0.3, 10);
    blob(ctx, ex + this.facing * 1.4, cy - 2, 1.6, 2, 0, c('#16120f'), 133, 0.1, 8);
  }
}
