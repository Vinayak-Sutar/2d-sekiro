import { clamp, rand } from '../core/math';
import type { AilKind } from '../combat/ailment';
import type { Actor, World } from '../world';
import type { Enemy } from './enemy';

/** Ground that has been breathed on: for a few seconds it smokes, and whoever stands in it takes it in. It does not hurt by itself. */
export class Fume implements Actor {
  private t = 0; private seed = rand(0, 9);
  constructor(readonly owner: Enemy, public x: number, public y: number, private kind: AilKind = 'venom', private len = 330) {}
  update(w: World): boolean {
    const p = w.player; this.t++; if (this.owner.dead || this.owner.state === 'broken') this.t = Math.max(this.t, this.len - 30);
    if (this.t > 16 && this.t < this.len - 24 && Math.abs(p.cx - this.x) < 26 && p.y + p.h > this.y - 34 && p.y + p.h < this.y + 26) p.ail.add(w, this.kind, 0.55);
    if (this.t % 9 === 0 && this.t < this.len - 40) w.particles.spawn({ type: 'mist', x: this.x + rand(-20, 20), y: this.y - rand(0, 10), vx: rand(-8, 8), vy: rand(-34, -14), life: 0.9, size: rand(4, 7), color: 'rgba(168,216,74,0.4)', drag: 0.97 });
    return this.t < this.len;
  }
  draw(c: CanvasRenderingContext2D) {
    const k = clamp(this.t / 16, 0, 1) * clamp((this.len - this.t) / 30, 0, 1); c.save(); c.translate(this.x, this.y); c.globalAlpha *= k;
    const g = c.createLinearGradient(0, -34, 0, 4); g.addColorStop(0, 'rgba(168,216,74,0)'); g.addColorStop(1, 'rgba(168,216,74,0.42)'); c.fillStyle = g; c.beginPath(); c.moveTo(-28, 3);
    for (let i = 0; i <= 8; i++) c.lineTo(-28 + i * 7, -14 - Math.sin((i / 8) * Math.PI) * 14 - Math.sin(this.t * 0.09 + i * 1.3 + this.seed) * 4); c.lineTo(28, 3); c.closePath(); c.fill();
    c.fillStyle = 'rgba(60,82,20,0.75)'; c.beginPath(); c.ellipse(0, 1, 29, 4.4, 0, 0, 7); c.fill(); c.fillStyle = 'rgba(190,232,96,0.8)'; for (let i = 0; i < 4; i++) { const q = (this.t * 0.03 + i * 0.27 + this.seed) % 1; c.beginPath(); c.ellipse(-18 + i * 12, 1 - q * 3, 1 + 3 * q, 0.6 + 1.4 * q, 0, 0, 7); c.fill(); }
    c.restore();
  }
}
