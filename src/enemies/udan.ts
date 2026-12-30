import { clamp, rand } from '../core/math';
import { sfx } from '../core/audio';
import { circle, smoothClosed } from '../character/shapes';
import { fillWith, line } from '../character/warrior';
import type { World } from '../world';
import type { Col } from './enemy';
import { Critter } from './critter';
import { coastOf } from '../coast/coast';
import { splash } from '../coast/sea';

/**
 * Udan, the flying fish: it is never there until the water boils. Then it comes out in one long arc over whoever is
 * near, and is gone again. Where there is one there is a shoal, and they come one behind another on the same beat:
 * once he has the first, he has them all. One cut in the air is the end of it; a deflect sends it back where it came from.
 */
const TELL = 44, G = 760, BEAT = 30;
export class Udan extends Critter {
  private sea: number; private lo = -1e9; private hi = 1e9; private flap = 0; private to = 0;
  constructor(x: number, y: number) { super(x, y, 26, 14, 1); this.name = 'Udan'; this.gravity = false; this.sea = y; this.state = 'under'; this.passive = true; this.cd = Math.round(rand(30, 120)); this.chakraDrop = 4; }
  recoverState() { return 'under'; }
  onPoiseBreak() { /* one is all it takes */ }
  onParried(w: World) { this.vx = -this.vx * 1.1; this.vy = -160; this.facing *= -1; this.setState('spent'); splash(w, this.cx, this.cy, 0.4); }
  private dive(w: World) { splash(w, this.cx, this.sea, 0.9); this.passive = true; this.invuln = true; this.vx = this.vy = 0; this.y = this.sea + 60; this.cd = Math.round(rand(70, 150)); this.setState('under'); }
  think(w: World) {
    const p = w.player, c = coastOf(w);
    if (c) { const s = c.waters.find((q) => q.def.deep); if (s) { this.sea = s.y; this.lo = s.def.x0 + 30; this.hi = s.def.x1 - 30; } }
    switch (this.state) {
      case 'under': {
        this.vx = this.vy = 0; this.y = this.sea + 60; this.invuln = true; if (this.cd > 0) this.cd--;
        const near = Math.abs(p.cx - this.spawnX) < 340 && p.y + p.h < this.sea + 60 && p.state !== 'dead';
        const out = w.enemies.filter((e): e is Udan => e instanceof Udan && e !== this && !e.dead && e.state !== 'under'), first = out.find((e) => e.state === 'boil' && e.t === BEAT);
        if (near && ((this.cd <= 0 && !out.length) || (first && !w.enemies.some((e) => e instanceof Udan && e.state === 'boil' && e.t < 3)))) {
          const side = first ? -first.facing : Math.random() < 0.5 ? 1 : -1, lead = p.vx * 0.5 + (c?.boat?.under ? c.boat.dx * 90 : 0); this.x = clamp(p.cx + lead + side * rand(120, 170), this.lo, this.hi) - this.w / 2; this.facing = Math.sign(p.cx + lead - this.cx) || 1; this.setState('boil');
        }
        break;
      }
      case 'boil': // a ring of white water, wider and wider
        if (this.t % 12 === 0) sfx.play('bubble', 0.7); if (c?.boat?.under) this.x += c.boat.dx;
        if (this.t % 3 === 0) w.particles.spawn({ type: 'drop', x: this.cx + (Math.random() - 0.5) * 30, y: this.sea, vx: (Math.random() - 0.5) * 60, vy: -60 - Math.random() * 110 * (this.t / TELL), life: 0.5, size: 1.5, color: '#f2fffa', grav: 460 });
        if (this.t >= TELL) { this.passive = false; this.invuln = false; this.newAttack(); this.to = clamp(p.cx - this.cx + (c?.boat?.under ? c.boat.dx * 40 : 0), -210, 210); this.facing = Math.sign(this.to) || this.facing; this.vx = this.to * 1.35; this.vy = -500; this.y = this.sea - this.h; splash(w, this.cx, this.sea, 0.9); sfx.play('swish', 0.9); this.setState('blow'); }
        break;
      case 'blow':
        this.vy += G / 60; if (this.t > 5) this.emit(w, -8, -14, 26, 14, { damage: 8, kbx: this.facing * 150, kby: -90, hitstop: 4, shake: 0.12, kind: 'thrust' });
        if (this.t % 4 === 0) w.particles.spawn({ type: 'drop', x: this.cx, y: this.cy, vx: 0, vy: 0, life: 0.5, size: 1.2, color: '#dffcf4', grav: 420 });
        if (this.vy > 0 && this.y > this.sea - 6) this.dive(w); break;
      case 'spent': this.vy += G / 60; if (this.vy > 0 && this.y > this.sea - 6) this.dive(w); break;
      default: this.vy += G / 60; if (this.y > this.sea - 6) this.dive(w);
    }
  }
  protected anim() { this.flap += this.state === 'blow' ? 0.9 : 0.4; }
  drawBody(ctx: CanvasRenderingContext2D, fx: number, fy: number, c: Col) {
    if (this.state === 'under') return;
    if (this.state === 'boil') { const k = this.t / TELL; ctx.save(); ctx.strokeStyle = `rgba(250,255,252,${0.5 + 0.5 * k})`; ctx.lineWidth = 1.6; for (const q of [0.5, 1]) { ctx.beginPath(); ctx.ellipse(this.cx, this.sea + 1, (8 + 20 * k) * q, (2 + 3 * k) * q, 0, 0, 7); ctx.stroke(); } ctx.restore(); return; }
    const a = Math.atan2(this.vy, Math.abs(this.vx) + 60), f = Math.sin(this.flap) * 0.25;
    this.figure(ctx, fx, fy, c, 44, 44, 34, (g, tone) => {
      g.translate(0, -7); g.rotate(this.dead ? this.deathT * 0.2 : a);
const wing = (a: number, z: number, col: string, rib: string) => { g.save(); g.translate(5, -2.6); g.rotate(a + f); g.scale(z, z); fillWith(g, tone(col), () => smoothClosed(g, [{ x: 2, y: 1 }, { x: 0, y: -12 }, { x: -7, y: -25 }, { x: -13, y: -23 }, { x: -18, y: -17 }, { x: -20, y: -9 }, { x: -9, y: 0 }], 0.75)); for (let i = 0; i < 5; i++) line(g, [{ x: 0 - i * 1.3, y: -1 }, { x: -6.6 - i * 2.9, y: -23 + i * 3.4 }], tone(rib), 0.8); g.restore(); }; // the fins it flies on, spread like fans
      wing(0.5, 0.92, '#2f6f9f', '#86c4dc');
      fillWith(g, tone('#2c4f8f'), () => smoothClosed(g, [{ x: 17, y: 0.6 }, { x: 9, y: -5 }, { x: -6, y: -4.4 }, { x: -16, y: -1 }, { x: -27, y: -8 }, { x: -22, y: 0 }, { x: -28, y: 8 }, { x: -16, y: 1.4 }, { x: -4, y: 5 }, { x: 9, y: 4.6 }], 0.7));
      fillWith(g, tone('#dff2f4'), () => smoothClosed(g, [{ x: 16, y: 1.6 }, { x: 6, y: 1 }, { x: -14, y: 0.6 }, { x: -4, y: 4.6 }, { x: 8, y: 4.2 }], 0.8)); line(g, [{ x: 9, y: -3 }, { x: -12, y: -1.6 }], tone('#6fc0dd'), 1.2);
      fillWith(g, tone('#fff3c2'), () => circle(g, 11, -1.4, 2.1)); fillWith(g, tone('#10131c'), () => circle(g, 11.6, -1.4, 1.1)); wing(-0.12, 1.12, '#79c3e2', '#e9fbff');
    }, '#eafcff');
  }
}
