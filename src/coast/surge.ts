import { clamp } from '../core/math';
import { sfx } from '../core/audio';
import { hitbox } from '../combat/hitbox';
import { drawFlames, glow } from '../render/fire';
import type { Actor, World } from '../world';
import type { Enemy } from '../enemies/enemy';

type C = CanvasRenderingContext2D;

/** Something low that runs along the ground from whoever struck it: surf, or fire. One answer: be in the air. */
export class Surge implements Actor {
  t = 0; private x: number; private set = new Set<unknown>(); private from: number;
  constructor(readonly owner: Enemy, x: number, readonly dir: number, private far: number, readonly kind: 'surf' | 'fire', private speed = 250, private dmg = 18) { this.x = this.from = x; }
  private get y() { return this.owner.feetY; }
  /** frames until it reaches there; null if it never will */
  until(px: number): number | null { const d = (px - this.x) * this.dir; return d < -16 || Math.abs(px - this.from) > this.far ? null : Math.max(0, Math.round(((d - 16) / this.speed) * 60)); }
  update(w: World): boolean {
    this.t++; this.x += (this.dir * this.speed) / 60; const gone = Math.abs(this.x - this.from);
    if (gone > this.far || this.owner.dead || w.map.solidAt(this.x + this.dir * 8, this.y - 12)) return false;
    w.addHitbox(hitbox({ x: this.x - 15, y: this.y - 22, w: 30, h: 22, team: 'enemy', owner: this.owner, hitSet: this.set, srcX: this.x - this.dir * 20, damage: this.dmg, perilous: 'sweep', unblockable: true, parryable: false, kind: 'heavy', kbx: this.dir * 190, kby: -220, hitstop: 6, shake: 0.3 }));
    if (this.kind === 'surf') { if (this.t % 2 === 0) w.particles.spawn({ type: 'drop', x: this.x, y: this.y - 24, vx: this.dir * 60 + (Math.random() - 0.5) * 90, vy: -70 - Math.random() * 90, life: 0.5, size: 1.6, color: '#f0fffa', grav: 520 }); if (this.t % 14 === 1) sfx.play('splash', 0.5); }
    else { w.particles.embers(this.x, this.y - 14, 1, '#ffb04a', 90); if (this.t % 12 === 1) sfx.play('crackle', 0.6); }
    return true;
  }
  draw(c: C) {
    const k = clamp(this.t / 7, 0, 1) * clamp((this.far - Math.abs(this.x - this.from)) / 24, 0, 1), y = this.y; if (k <= 0) return;
    c.save(); c.translate(this.x, y + 2); c.scale(this.dir, 1);
    if (this.kind === 'surf') for (const [col, m] of [['#0d3f52', 1.12], ['#2f97a0', 0.96], ['#a9ece0', 0.6]] as const) { const h = 34 * k * m; c.fillStyle = col; c.beginPath(); c.moveTo(-60 * m, 0); c.quadraticCurveTo(-26 * m, -h * 0.4, -4, -h); c.quadraticCurveTo(12 * m, -h * 1.14, 18 * m, -h * 0.55); c.quadraticCurveTo(7 * m, -h * 0.6, 12 * m, 0); c.closePath(); c.fill(); if (m === 0.96) { c.strokeStyle = '#f6fffb'; c.lineWidth = 3; c.lineCap = 'round'; c.beginPath(); c.moveTo(-22, -h * 0.62); c.quadraticCurveTo(0, -h * 1.2, 17, -h * 0.55); c.stroke(); } }
    else { glow(c, 0, -14, 46, '255,140,50', 0.5 * k); drawFlames(c, 0, 0, 34, 40 * k, this.t / 60, 3, k); drawFlames(c, -22, 0, 26, 24 * k, this.t / 60, 8, k * 0.8); }
    c.restore();
  }
}
/** the ones of his that are still running */
export const surges = (w: World, owner: Enemy): Surge[] => (w.actors as unknown[]).filter((a): a is Surge => a instanceof Surge && a.owner === owner);
