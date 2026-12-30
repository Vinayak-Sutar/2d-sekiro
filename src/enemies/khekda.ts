import { Vec, clamp, lerp, overlap, rand } from '../core/math';
import { sfx } from '../core/audio';
import { capsule, circle, ellipse, smoothClosed } from '../character/shapes';
import { fillWith, line } from '../character/warrior';
import type { Hitbox } from '../combat/hitbox';
import type { World } from '../world';
import type { Col, HitResult } from './enemy';
import { Critter, Tone, ramp, smite } from './critter';

/**
 * Khekda, the fiddler crab: one claw as large as the rest of it, and it stands behind that claw.
 *
 *   - From the front his blade only knocks it away, tucked up in its shell, spinning along the ground: and whoever it
 *     meets on the way is knocked down by it. It is the best thing on this beach to hit.
 *   - Its one blow is that claw, opened wide, held, and shut. Deflect it, and the claw drops: then anything kills it.
 *     Miss with it, and it is in the sand for a moment, and the crab with it.
 *   - Knocked into a wall it ends on its back, legs going.
 *   - From behind, or from above, it is a crab.
 */
const HIT = 36, END = 88;
export class Khekda extends Critter {
  private walk = 0; private claw = 0; private open = 0; private roll = 0; private spin = 0; private set = new Set<unknown>();
  private way = Math.random() < 0.5 ? 1 : -1;
  constructor(x: number, y: number) { super(x, y, 32, 20, 2); this.name = 'Khekda'; this.kbResist = 0.4; this.chakraDrop = 6; }
  get toHit() { return this.state === 'blow' ? Math.max(-1, HIT - this.t) : -1; }
  private punt(w: World, dir: number, v: number) {
    this.setState('spin'); this.spin = v * dir; this.vx = this.spin; this.vy = -120; this.set = new Set([this]);
    sfx.play('wood', 1); sfx.play('clack', 1); w.particles.dust(this.cx, this.feetY, 8, -dir);
  }
  receiveHit(hb: Hitbox, w: World): HitResult {
    if (this.dead || this.invuln) return 'immune';
    const dir = Math.sign(this.cx - hb.srcX) || w.player.facing, front = -dir === this.facing;
    const open = this.state === 'stagger' || this.state === 'over' || this.asleep || (this.state === 'blow' && this.t > HIT + 3 && this.t < END - 12);
    if (open) { this.swordHits = 1; return super.receiveHit({ ...hb, damage: Math.max(26, hb.damage) }, w); }
    const cut = hb.kind === 'slash' || hb.kind === 'heavy' || hb.kind === 'spin' || hb.kind === 'sweep';
    if (cut && (front || this.state === 'spin')) { this.flash = 5; this.punt(w, dir, hb.kind === 'slash' ? 330 : 440); return 'blocked'; }
    return super.receiveHit(hb, w);
  }
  onParried(w: World) { this.stagger(100); this.vx = -this.facing * 90; sfx.play('wood', 1); w.particles.dust(this.cx, this.feetY, 5); }
  onPoiseBreak() { this.setState('flinch'); }
  blownOff(w: World, dir: number) { this.punt(w, dir, 440); }
  think(w: World) {
    const adx = this.distX(w), p = w.player;
    switch (this.state) {
      case 'idle': this.patrol(30, 70); if (this.notices(w, 200, 60)) { sfx.play('clack', 0.7); this.cd = Math.round(rand(16, 36)); this.setState('awake'); } break;
      case 'awake': {
        if (this.alone(w, 380)) { this.vx = 0; if (this.t > 140) this.setState('idle'); break; }
        this.facePlayer(w); if (this.cd > 0) this.cd--;
        // sideways, sideways: a run, a stop, and never straight at you
        if (this.t % 46 === 0) this.way = adx > 90 ? this.facing : adx < 44 ? -this.facing : Math.random() < 0.5 ? 1 : -1;
        const go = this.t % 46 < 26 && this.dazed <= 0; this.vx = go ? this.way * (adx > 120 ? 132 : 86) : 0;
        if (go && this.t % 6 === 0) sfx.play('step', 0.3);
        if (this.cd <= 0 && adx < 66 && this.distY(w) < 50 && this.grounded && p.state !== 'dead' && this.dazed <= 0 && !this.crowded(w)) { this.newAttack(); this.setState('blow'); }
        break;
      }
      case 'blow': {
        const t = this.t; this.vx = 0;
        if (t === 4) sfx.play('clack', 0.8); if (t < HIT - 14) this.facePlayer(w);
        if (t >= HIT - 5 && t < HIT) this.vx = this.facing * clamp((adx - 30) * 9, 0, 230);
        if (t === HIT - 2) sfx.play('swish', 0.8); if (t === HIT) { sfx.play('clack', 1.4); sfx.play('wood', 0.6); w.particles.stones(this.cx + this.facing * 30, this.feetY - 2, 6, '#c79a6a'); w.particles.dust(this.cx + this.facing * 30, this.feetY, 5, this.facing); } if (t > HIT + 6 && t < END - 14 && t % 10 === 0) w.particles.dust(this.cx + this.facing * 30, this.feetY, 1, this.facing);
        if (t >= HIT && t < HIT + 4) this.emit(w, 4, -34, 38, 34, { damage: 12, kbx: this.facing * 190, hitstop: 5, shake: 0.14 });
        if (t >= END) { this.cd = Math.round(rand(40, 80)); this.setState('awake'); }
        break;
      }
      case 'spin': { // off he goes
        this.spin *= 0.985; if (Math.abs(this.vx) < 5 && this.t > 3) { this.spin *= -0.3; sfx.play('wood', 1); w.camera.addTrauma(0.12); w.particles.dust(this.cx, this.cy, 7, Math.sign(this.spin)); if (this.t < 60) { this.vx = this.spin; this.vy = -130; this.setState('over'); break; } } this.vx = this.spin; this.roll += this.spin / 60 / 9;
        if (this.t % 5 === 0) w.particles.dust(this.cx, this.feetY, 1, -Math.sign(this.spin));
        for (const e of w.enemies) if (!e.dead && !e.passive && !this.set.has(e) && overlap({ x: this.x - 4, y: this.y - 8, w: this.w + 8, h: this.h + 8 }, e.hurtbox())) { this.set.add(e); smite(w, e, e.isBoss ? 12 : 26, Math.sign(this.spin), this.cx); this.spin *= -0.4; sfx.play('hit'); }
        if (this.t > 46 && Math.abs(this.spin) < 200 && this.grounded) { this.roll = 0; this.cd = 26; this.setState('awake'); }
        break;
      }
      case 'over': this.vx *= 0.9; this.roll = Math.PI; if (this.t % 22 === 0) sfx.play('clack', 0.35); if (this.t > 120) { this.roll = 0; this.vy = -150; this.cd = 30; this.setState('awake'); } break; // on its back
      case 'flinch': this.vx *= 0.8; if (this.t > 16) this.setState('awake'); break;
      case 'stagger': if (this.t >= this.staggerFrames) this.setState('awake'); break;
      default: this.setState('awake');
    }
  }
  edgeAhead(w: World, dir: number) { return this.state === 'spin' ? false : super.edgeAhead(w, dir); }
  protected anim() {
    this.walk += Math.abs(this.x - this.px) / 6; const s = this.state, t = this.t;
    const up = s === 'blow' ? (t < HIT - 4 ? ramp(t, 0, 16) * 1.25 : t < HIT + 1 ? lerp(1.25, -0.5, ramp(t, HIT - 4, HIT)) : lerp(-0.62 + 0.05 * Math.sin(t * 0.9), 0, ramp(t, END - 14, END))) : s === 'awake' ? 0.22 + 0.12 * Math.sin(this.clock * 0.09) : s === 'stagger' || this.dead ? -0.75 : 0.05 + (this.clock % 190 < 40 ? 0.5 * Math.sin((this.clock % 190) / 40 * Math.PI) : 0);
    const op = s === 'blow' ? (t < HIT - 1 ? ramp(t, 4, 18) : 0) : s === 'stagger' ? 0.5 : 0.18; this.claw += (up - this.claw) * (s === 'blow' ? 0.6 : 0.2); this.open += (op - this.open) * (s === 'blow' ? 0.7 : 0.2);
  }
  drawBody(ctx: CanvasRenderingContext2D, fx: number, fy: number, c: Col) {
    const spun = this.state === 'spin', over = this.state === 'over', dead = this.dead, bob = spun ? 0 : Math.abs(Math.sin(this.walk)) * 1.4;
    ctx.save(); if (this.state === 'blow' && this.grounded) { ctx.beginPath(); ctx.rect(fx - 90, fy - 90, 180, 92); ctx.clip(); } // (its claw is in the sand)
    this.figure(ctx, fx, fy, c, 62, 56, 8, (g, tone) => {
      if (spun || dead || over) { g.translate(0, -10); g.rotate(over ? Math.PI + Math.sin(this.t * 0.3) * 0.12 : spun ? this.roll * this.facing : Math.PI * ramp(this.deathT, 0, 12)); g.translate(0, 10); }
      g.translate(0, -bob); this.paint(g, tone, spun);
    }, '#ffdcae'); ctx.restore();
  }
  private paint(g: CanvasRenderingContext2D, tone: Tone, tucked: boolean) {
    const shell = '#c4482f', dark = '#7a2520', lit = '#ec7f4d', pale = '#f7dcae';
    if (!tucked) for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { // walking legs, far then near
      const ph = this.state === 'over' ? Math.sin(this.t * 0.5 + i * 1.9 + s) * 5 : Math.sin(this.walk + i * 2.1 + (s > 0 ? 1.6 : 0)) * 3.2, x = s * (8 + i * 3.2), k: Vec = { x: x + s * (7 - i), y: -14 + i }, f: Vec = { x: x + s * (11 + ph * 0.4), y: Math.min(0, ph * 0.6) };
      fillWith(g, tone(i === 1 ? dark : shell), () => capsule(g, { x: s * 7, y: -8 }, k, 2.6, 1.9)); fillWith(g, tone(dark), () => capsule(g, k, f, 1.8, 0.6));
    }
    fillWith(g, tone(dark), () => ellipse(g, 0, -8, 15.6, 7.4)); fillWith(g, tone(shell), () => smoothClosed(g, [{ x: -16, y: -10 }, { x: -10, y: -17 }, { x: 0, y: -18.6 }, { x: 10, y: -17 }, { x: 16, y: -10 }, { x: 8, y: -5.4 }, { x: -8, y: -5.4 }], 0.9));
    line(g, [{ x: -9, y: -14.4 }, { x: -2, y: -16.2 }, { x: 6, y: -15.6 }], tone(lit), 1.6); fillWith(g, tone(lit), () => { circle(g, -7, -11, 1.3); circle(g, 1, -12.4, 1.5); circle(g, 8, -10.6, 1.1); });
    if (tucked) { fillWith(g, tone(pale), () => ellipse(g, 6, -9, 9, 7, 0.4)); line(g, [{ x: -1, y: -11 }, { x: 13, y: -6 }], tone(dark), 1.2); return; }
    const look = this.state === 'blow' ? 1 : 0.4; // eyes on stalks
    for (const [x, l] of [[2, 9], [7, 8]]) { line(g, [{ x, y: -16 }, { x: x + look, y: -16 - l }], tone(shell), 1.7); fillWith(g, tone('#1b0f12'), () => circle(g, x + look, -17 - l, 2.3)); fillWith(g, tone('#fff'), () => circle(g, x + look + 0.7, -17.8 - l, 0.7)); }
    line(g, [{ x: -10, y: -8 }, { x: -13, y: -3.6 }, { x: -8.4, y: -2 }], tone(shell), 2.4); // the small claw, always feeding
    g.save(); g.translate(10, -9.5); g.rotate(-this.claw); // and the great one
    fillWith(g, tone(shell), () => capsule(g, { x: 0, y: 0 }, { x: 11, y: 1 }, 3.2, 3.8)); g.translate(12, 1); g.rotate(this.claw * 0.35);
    fillWith(g, tone(pale), () => smoothClosed(g, [{ x: -2, y: -4 }, { x: 6, y: -9.4 }, { x: 17, y: -8 }, { x: 28, y: -0.5 + this.open * 2 }, { x: 16, y: 0.5 }, { x: 8, y: 5.4 }, { x: 0, y: 5 }], 0.85));
    fillWith(g, tone(lit), () => smoothClosed(g, [{ x: -2, y: -4 }, { x: 5, y: -9 }, { x: 12, y: -8.8 }, { x: 6, y: -3 }, { x: 4, y: 4 }, { x: -1, y: 4 }], 0.85));
    g.save(); g.translate(6, 2); g.rotate(-0.1 + this.open * 0.85); fillWith(g, tone(pale), () => smoothClosed(g, [{ x: 0, y: -2.2 }, { x: 12, y: 0.4 }, { x: 21, y: -2.6 }, { x: 14, y: 5.4 }, { x: 3, y: 4.8 }], 0.85)); for (let i = 0; i < 4; i++) line(g, [{ x: 5 + i * 3.6, y: -0.8 }, { x: 6.4 + i * 3.6, y: -2.8 }], tone('#c98a52'), 1); g.restore();
    g.restore();
  }
}
