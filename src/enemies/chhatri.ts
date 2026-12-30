import { Vec, clamp, overlap } from '../core/math';
import { sfx } from '../core/audio';
import { circle, smoothClosed } from '../character/shapes';
import { fillWith, line } from '../character/warrior';
import { glow } from '../render/fire';
import type { Hitbox } from '../combat/hitbox';
import type { World } from '../world';
import type { Col, HitResult } from './enemy';
import { Critter } from './critter';

/**
 * Chhatri, "the umbrella": a jellyfish as wide as a man's arms, that has left the water for the wet air over it.
 * Its head is a drum: strike it from above and it throws you up and gives you your second jump and dash back, as often
 * as you like. What hangs under it stings. It never chases anybody.
 *
 * Stay beside it or under it and it gathers itself: it draws in, its light goes up, and then everything round it below
 * the brim is lightning. Be gone, or be on top of it, or turn it with the blade: then it hangs there spent, and dark.
 */
const GATHER = 52;
export class Chhatri extends Critter {
  private gather = 0; private spent = 0; private bolt = 0; private bolts: Vec[][] = []; private sink = 0; private sv = 0; private homeY: number; private stung = 0; private near = 0; private sway: number;
  constructor(x: number, y: number) {
    super(x, y, 44, 22, 2); this.name = 'Chhatri'; this.gravity = false; this.pogoTarget = true; this.homeY = this.y; this.sway = x * 0.37; this.chakraDrop = 4; this.bleeds = false;
  }
  receiveHit(hb: Hitbox, w: World): HitResult {
    if (this.dead) return 'immune';
    if (hb.kind === 'pogo' || hb.kind === 'dive') {
      this.sv = 4.6; this.flash = 4; sfx.play('drum', 0.6); sfx.play('bubble', 1);
      for (let i = 0; i < 7; i++) w.particles.spawn({ type: 'drop', x: this.cx + (Math.random() - 0.5) * 40, y: this.y + 10, vx: (Math.random() - 0.5) * 150, vy: -60 - Math.random() * 60, life: 0.5, size: 1.4, color: '#ffc8e6', grav: 420 });
      return 'pogo';
    }
    const r = super.receiveHit(hb, w); // a cut puts its light out, drives it off a little, and it does not sting back at once
    if (r === 'hit' && !this.dead) { if (this.gather) { this.gather = 0; sfx.play('crackle', 0.5); } this.spent = Math.max(this.spent, 70); this.stung = 40; this.push = Math.sign(this.cx - hb.srcX) * 16; this.sv = 1.6; }
    return r;
  }
  /** its ribbons too: the whole of it can be struck */
  hurtbox() { return { x: this.x - 7, y: this.y - 8, w: this.w + 14, h: 60 }; }
  private push = 0; private off = 0;
  onPoiseBreak() { /* it only shivers */ }
  onParried(w: World) { this.spent = 150; this.bolt = 0; w.player.gainChakra(8); }
  get toHit() { return this.gather > 0 ? GATHER - this.gather : -1; }
  windSwung(_w: World, dir: number) { this.x += dir * 6; return true; }
  think(w: World) {
    if (this.state !== 'awake') this.setState('awake');
    this.sv += -this.sink * 0.05; this.sv *= 0.88; this.sink += this.sv; const t = this.clock * 0.02 + this.sway;
    this.off += (this.push - this.off) * 0.14; this.push *= 0.985; this.vx = 0; this.vy = 0; this.x = this.spawnX - this.w / 2 + Math.sin(t * 0.6) * 7 + this.off; this.y = this.homeY + Math.sin(t) * 6 + this.sink;
    if (this.stung > 0) this.stung--;
    const p = w.player, dx = p.cx - this.cx, dy = p.cy - this.cy, by = Math.abs(dx) < 74 && dy > -18 && dy < 84 && p.state !== 'dead';
    if (this.spent > 0) this.spent--; if (this.bolt > 0) this.bolt--;
    if (!this.gather && !this.spent && by && this.dazed <= 0) { this.near++; if (this.near > 16 && !w.enemies.some((e) => e !== this && e instanceof Chhatri && e.gather > 0)) { this.gather = 1; this.near = 0; sfx.play('bubble', 0.8); } } else if (!by) this.near = 0;
    if (this.gather) {
      this.gather++; if (this.gather % 14 === 0) sfx.play('zap', 0.15 + this.gather / 160);
      if (this.gather % 3 === 0) { const a = Math.random() * 6.3; w.particles.spawn({ type: 'drop', x: this.cx + Math.cos(a) * 62, y: this.cy + 20 + Math.sin(a) * 46, vx: -Math.cos(a) * 130, vy: -Math.sin(a) * 100, life: 0.4, size: 1.2, color: '#d8f4ff' }); }
      if (this.gather >= GATHER) {
        this.gather = 0; this.spent = 130; this.bolt = 12; this.newAttack(); this.sv = -2.4; sfx.play('zap', 1.2); sfx.play('crackle', 0.7); w.camera.addTrauma(0.2);
        this.bolts = Array.from({ length: 9 }, (_, i) => { const a = (i / 8) * Math.PI, pts: Vec[] = [{ x: Math.cos(a) * 16, y: -2 }]; for (let k = 1; k <= 5; k++) pts.push({ x: Math.cos(a) * (16 + k * 9) + (Math.random() - 0.5) * 13, y: Math.sin(a) * k * 11 + (Math.random() - 0.5) * 12 }); return pts; });
      }
    }
    if (this.bolt > 8) this.emit(w, -58, 0, 116, 62, { damage: 11, kbx: (Math.sign(dx) || 1) * 230, kby: -130, hitstop: 6, shake: 0.2 });
    // its ribbons
    if (this.stung <= 0 && this.spent <= 0 && p.state !== 'dead' && p.iframes <= 0 && overlap({ x: this.cx - 13, y: this.y + 20, w: 26, h: 30 }, p.hurtbox())) {
      this.stung = 90; this.newAttack(); this.emit(w, -13, -2, 26, 32, { damage: 8, kbx: (Math.sign(p.cx - this.cx) || 1) * 200, kby: -120, hitstop: 4, parryable: false, unblockable: true }); sfx.play('zap', 0.5);
    }
  }
  drawBody(ctx: CanvasRenderingContext2D, fx: number, fy: number, c: Col, w: World) {
    const ga = this.gather / GATHER, dim = this.spent > 0 && !this.bolt; if (ga > 0) glow(ctx, fx, fy - 6, 40 + 34 * ga, '190,232,255', 0.25 + 0.6 * ga * (0.7 + 0.3 * Math.sin(this.gather * 0.9)));
    if (this.bolt) { ctx.save(); ctx.translate(fx, fy - 4); ctx.lineCap = 'round'; ctx.lineJoin = 'miter'; ctx.globalAlpha *= Math.min(1, this.bolt / 6); for (const [lw, col] of [[5, 'rgba(90,150,255,0.45)'], [2.4, '#bfe6ff'], [1, '#ffffff']] as const) { ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.beginPath(); for (const b of this.bolts) b.forEach((q, i) => { const j = this.bolt % 2 ? 2 : -2; if (i) ctx.lineTo(q.x + (i % 2 ? j : -j), q.y); else ctx.moveTo(q.x, q.y); }); ctx.stroke(); } ctx.restore(); }
    const t = this.clock * (dim ? 0.02 : 0.05) + this.sway, pul = Math.sin(t) * 0.5 + 0.5, sq = clamp(this.sink / 26 - ga * 0.34, -0.42, 0.5), p = w.player, near = !p.onGround && Math.abs(p.cx - this.cx) < 60 && p.y + p.h < this.y + 16 && p.y > this.y - 170;
    if (!dim) glow(ctx, fx, fy - 12, 50, '255,150,214', (near ? 0.5 : 0.26) + 0.08 * pul);
    this.figure(ctx, fx, fy, c, 50, 40, 50, (g, tone) => {
      for (let i = 0; i < 7; i++) { const x = -14 + i * 4.7, pts = []; for (let k = 0; k <= 5; k++) pts.push({ x: x + Math.sin(t * 1.4 + k * 0.9 + i) * k * 0.9, y: -6 + k * (6.4 + (i % 3) * 1.3) * (1 - sq * 0.4) }); line(g, pts, tone(i % 2 ? '#ff9fce' : '#b85a9c'), i % 2 ? 1.6 : 2.6); }
      const W = 23 + pul * 1.6 + sq * 12, H = 21 - pul * 1.4 - sq * 14, dome = (e: number) => smoothClosed(g, [{ x: -W - e, y: -5 }, { x: -W * 0.84 - e, y: -5 - H * 0.62 }, { x: -W * 0.36, y: -5 - H - e }, { x: W * 0.36, y: -5 - H - e }, { x: W * 0.84 + e, y: -5 - H * 0.62 }, { x: W + e, y: -5 }, { x: W * 0.5, y: -2.4 }, { x: 0, y: -4 }, { x: -W * 0.5, y: -2.4 }], 0.95);
      fillWith(g, tone('#a43f86'), () => dome(0)); fillWith(g, tone('#ee7fbd'), () => smoothClosed(g, [{ x: -W * 0.86, y: -8 }, { x: -W * 0.6, y: -6 - H * 0.72 }, { x: 0, y: -5 - H * 0.94 }, { x: W * 0.6, y: -6 - H * 0.72 }, { x: W * 0.86, y: -8 }, { x: 0, y: -12 }], 0.9));
      for (let i = -2; i <= 2; i++) line(g, [{ x: i * W * 0.19, y: -4 - H * 0.88 }, { x: i * W * 0.4, y: -6 }], tone('#ffd0ea'), 1.1); fillWith(g, tone('#fff1f8'), () => { circle(g, -W * 0.34, -4 - H * 0.7, 2.2); circle(g, -W * 0.52, -4 - H * 0.5, 1.2); });
      for (let i = 0; i <= 8; i++) fillWith(g, tone(i % 2 ? '#ffe3a8' : '#ffb7da'), () => circle(g, -W * 0.92 + i * W * 0.23, -3.8, 1.7));
    }, '#ffe6f2');
  }
}
