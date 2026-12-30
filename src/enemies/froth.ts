import { clamp, overlap } from '../core/math';
import { sfx } from '../core/audio';
import { hitbox } from '../combat/hitbox';
import { enemyHitsPlayer } from '../combat/damage';
import type { Actor, World } from '../world';
import type { Enemy } from './enemy';

/** A bubble with something of the crab's mouth in it. It drifts after him, slowly, and bursts on whatever it meets: him, a wall, or a blade. */
export class Froth implements Actor {
  dead = false; private t = 0; private vx: number; private vy: number; private wob: number;
  constructor(readonly owner: Enemy, public x: number, public y: number, dir: number, i: number) { this.vx = dir * (150 + i * 26); this.vy = -70 + i * 34; this.wob = i * 1.7; }
  update(w: World): boolean { this.drift(w); return !this.dead; }
  private drift(w: World) {
    const p = w.player; this.t++; const d = { x: p.cx - this.x, y: p.cy - this.y }, l = Math.hypot(d.x, d.y) || 1, v = clamp(this.t / 50, 0, 1) * 82;
    this.vx += ((d.x / l) * v - this.vx) * 0.045; this.vy += ((d.y / l) * v - this.vy) * 0.045; this.x += this.vx / 60; this.y += this.vy / 60 + Math.sin(this.t * 0.08 + this.wob) * 0.35;
    const box = { x: this.x - 11, y: this.y - 11, w: 22, h: 22 };
    if (w.hitboxes.some((h) => h.team === 'player' && overlap(h, box))) { this.pop(w); p.gainChakra(2); return; }
    if (this.t > 6 && w.map.solidAt(this.x, this.y)) { this.pop(w); return; }
    if (this.t > 300 || this.owner.dead || this.owner.state === 'broken') { this.pop(w); return; }
    if (p.state !== 'dead' && overlap({ x: this.x - 8, y: this.y - 8, w: 16, h: 16 }, p.hurtbox())) {
      const r = enemyHitsPlayer(w, hitbox({ ...box, team: 'enemy', owner: this.owner, hitSet: new Set(), damage: 10, kind: 'proj', kbx: Math.sign(this.vx) * 160, kby: -120, hitstop: 4, shake: 0.15, srcX: this.x - Math.sign(this.vx) * 10 })); if (r !== 'ignored') this.pop(w);
    }
  }
  private pop(w: World) { this.dead = true; sfx.play('bubble', 1.2); for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; w.particles.spawn({ type: 'drop', x: this.x + Math.cos(a) * 9, y: this.y + Math.sin(a) * 9, vx: Math.cos(a) * 110, vy: Math.sin(a) * 110 - 30, life: 0.35, size: 1.5, color: '#e6fbff', grav: 380 }); } }
  draw(c: CanvasRenderingContext2D) {
    const b = Math.sin(this.t * 0.17 + this.wob) * 0.8, r = 10 * clamp(this.t / 10, 0.3, 1); c.save(); c.translate(this.x, this.y); c.scale(1 + b * 0.06, 1 - b * 0.06);
    const g = c.createRadialGradient(-3, -4, 1, 0, 0, r); g.addColorStop(0, 'rgba(255,255,255,0.75)'); g.addColorStop(0.35, 'rgba(190,240,255,0.28)'); g.addColorStop(0.8, 'rgba(120,190,235,0.34)'); g.addColorStop(1, 'rgba(255,190,150,0.8)'); c.fillStyle = g; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill(); c.strokeStyle = 'rgba(24,34,70,0.8)'; c.lineWidth = 1; c.stroke(); c.strokeStyle = '#ffffff'; c.lineWidth = 1.5; c.beginPath(); c.arc(0, 0, r - 2.6, 3.5, 4.6); c.stroke(); c.restore();
  }
}
