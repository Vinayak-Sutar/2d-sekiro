import { clamp } from '../core/math';
import { sfx } from '../core/audio';
import { TextPop } from '../render/fx';
import { T } from '../tuning';
import type { World } from '../world';

/**
 * What a great beast does to whoever lives at its feet. While its breath is on it (a ring anyone can see) the gauge
 * fills; away from it, it empties; full, it goes off: a blow, and then what the kind of it does for a while.
 *
 *   - venom: it eats at him, a little at a time, and never the last of him;
 *   - chill: everything that lands on him lands harder.
 * A clean deflect knocks a quarter of it off him, so who fights well may stay. The flask washes all of it away.
 */
export type AilKind = 'venom' | 'chill';
export const AIL: Record<AilKind, { name: string; col: string; dark: string; rgb: string }> = {
  venom: { name: 'Venom', col: '#a8d84a', dark: '#3c5214', rgb: '168,216,74' },
  chill: { name: 'Deep cold', col: '#a9e4ff', dark: '#1d4a66', rgb: '169,228,255' },
};
export class Ailment {
  kind: AilKind = 'venom';
  /** the gauge, 0..100, and how it is drawn (it lags a little) */
  fill = 0; shown = 0;
  /** frames left of what it does once it has gone off */
  left = 0;
  private fed = 999;
  get active() { return this.left > 0; }
  /** blows land this much harder */
  get frail() { return this.active && this.kind === 'chill' ? T.chillMult : 1; }
  clear() { this.fill = this.shown = this.left = 0; }
  add(w: World, kind: AilKind, n: number) {
    const p = w.player; if (this.active || p.state === 'dead' || w.dev.health) return;
    if (kind !== this.kind) { this.kind = kind; this.fill = 0; }
    this.fed = 0; this.fill = Math.min(100, this.fill + n); if (this.fill < 100) return;
    this.left = kind === 'venom' ? T.venomFrames : T.chillFrames; this.fill = 0;
    p.hp = Math.max(1, p.hp - T.ailBurst); p.hurtFlash = 10; const a = AIL[kind];
    sfx.play(kind === 'venom' ? 'hiss' : 'shatter', 1); w.camera.addTrauma(0.3); w.time.stop(5); w.screenFlash(a.dark, 0.35);
    w.fx.push(new TextPop(p.cx, p.y - 16, a.name, a.col, 10, 1.1)); w.particles.sparks(p.cx, p.cy, 16, a.col, 0, Math.PI * 2, 240);
  }
  /** a clean deflect */
  ease() { this.fill = Math.max(0, this.fill - 25); this.left = Math.max(0, this.left - 30); }
  step(w: World) {
    const p = w.player; this.fed++; this.shown += ((this.active ? 100 * clamp(this.left / (this.kind === 'venom' ? T.venomFrames : T.chillFrames), 0, 1) : this.fill) - this.shown) * 0.25;
    if (p.state === 'dead') { this.clear(); return; }
    if (this.fed > 24 && !this.active) this.fill = Math.max(0, this.fill - 0.5);
    if (!this.active) return; this.left--; const a = AIL[this.kind];
    if (this.kind === 'venom' && this.left % 24 === 0 && p.hp > 1) p.hp -= 1;
    if (this.left % 7 === 0) w.particles.spawn(this.kind === 'venom' ? { type: 'drop', x: p.cx + (Math.random() - 0.5) * 14, y: p.cy + (Math.random() - 0.5) * 24, vx: 0, vy: 20, life: 0.5, size: 1.4, color: a.col, grav: 200 } : { type: 'mist', x: p.cx + (Math.random() - 0.5) * 14, y: p.cy + (Math.random() - 0.5) * 24, vx: 0, vy: -12, life: 0.7, size: 3, color: '#dff6ff', drag: 0.96 });
  }
  /** over his head, only while there is something to say */
  draw(c: CanvasRenderingContext2D, x: number, y: number, frame: number) {
    if (this.shown < 1.5 && !this.active) return; const a = AIL[this.kind], W = 34, k = clamp(this.shown / 100, 0, 1), hot = !this.active && k > 0.7 && frame % 16 < 8;
    c.save(); c.translate(x, y); c.globalAlpha *= clamp(this.shown / 12, 0, 1); c.fillStyle = '#16120f'; c.beginPath(); c.roundRect(-W / 2 - 1.6, -3.4, W + 3.2, 6.8, 3.4); c.fill();
    c.fillStyle = a.dark; c.beginPath(); c.roundRect(-W / 2, -1.8, W, 3.6, 1.8); c.fill(); c.fillStyle = hot ? '#ffffff' : a.col; if (k > 0.04) { c.beginPath(); c.roundRect(-W / 2, -1.8, W * k, 3.6, 1.8); c.fill(); }
    c.translate(-W / 2 - 6, 0); c.fillStyle = '#16120f'; c.beginPath(); c.arc(0, 0, 6, 0, 7); c.fill(); c.fillStyle = a.col; c.strokeStyle = a.col; c.lineWidth = 1.3; c.beginPath();
    if (this.kind === 'venom') { c.moveTo(0, -4.4); c.quadraticCurveTo(3.4, 0.4, 0, 3.4); c.quadraticCurveTo(-3.4, 0.4, 0, -4.4); c.fill(); } else { for (let i = 0; i < 3; i++) { const q = (i / 3) * Math.PI; c.moveTo(Math.cos(q) * 4, Math.sin(q) * 4); c.lineTo(-Math.cos(q) * 4, -Math.sin(q) * 4); } c.stroke(); }
    c.restore();
  }
}
