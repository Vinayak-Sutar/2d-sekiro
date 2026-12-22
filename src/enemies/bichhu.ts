import { Vec, clamp, lerp, rand } from '../core/math';
import { sfx } from '../core/audio';
import { capsule, circle, ellipse } from '../character/shapes';
import { fillWith, line } from '../character/warrior';
import type { Hitbox } from '../combat/hitbox';
import type { World } from '../world';
import type { Col, HitResult } from './enemy';
import { Critter, Tone, ramp } from './critter';

/**
 * Bichhu, the scorpion of the lower halls, as long as a dog. Its shell turns a blade from any side.
 *
 *   - Turn it over and one cut kills it. A cut at its legs (down + attack), coming down on its back, a deflected
 *     sting, a blast or a wave through the ground will do it. A thrust or fire goes through the shell, more slowly.
 *   - One blow: the tail drawn back and up, held, then thrown over its own head at his chest.
 * It teaches the low cut, which nobody else needs.
 */
const HIT = 40, END = 82, OVER = 130;
const REST: Vec[] = [[-15, -10], [-23, -14], [-27, -22], [-24, -31], [-16, -35], [-8, -31]].map(([x, y]) => ({ x, y }));
const BACK: Vec[] = [[-15, -10], [-25, -13], [-34, -20], [-39, -30], [-38, -41], [-31, -47]].map(([x, y]) => ({ x, y }));
const OUT: Vec[] = [[-15, -10], [-15, -23], [-4, -32], [11, -34], [25, -29], [38, -20]].map(([x, y]) => ({ x, y }));
const LIMP: Vec[] = [[-15, -10], [-24, -9], [-32, -6], [-39, -3], [-46, -3], [-51, -5]].map(([x, y]) => ({ x, y }));

export class Bichhu extends Critter {
  private walk = 0;
  private roll = 0;
  private tail: Vec[] = REST.map((p) => ({ ...p }));
  private burst = 0;
  private turned = 0;

  constructor(x: number, y: number) {
    super(x, y, 38, 20, 2);
    this.name = 'Bichhu';
    this.kbResist = 0.5;
    this.chakraDrop = 7;
  }
  get over() { return this.state === 'over'; }
  get toHit() { return this.state === 'blow' ? Math.max(-1, HIT - this.t) : -1; }

  /** On its back, legs in the air. */
  flip(w: World, dir: number) {
    if (this.dead) return;
    this.setState('over');
    this.vy = -210; this.vx = dir * 90;
    sfx.play('wood', 0.8); sfx.play('hiss', 0.8);
    w.particles.dust(this.cx, this.feetY, 9);
  }

  receiveHit(hb: Hitbox, w: World): HitResult {
    if (this.dead || this.invuln) return 'immune';
    const dir = Math.sign(this.cx - hb.srcX) || w.player.facing;
    if (this.over || this.asleep) { this.swordHits = 1; return super.receiveHit({ ...hb, damage: Math.max(hb.damage, 26) }, w); }
    const pierces = hb.kind === 'thrust' || (hb.fire ?? 0) > 0 || (hb.kind === 'proj' && hb.damage >= 20);
    const shakes = hb.kind === 'ripple' || hb.kind === 'slam' || hb.kind === 'shock' || hb.kind === 'dive';
    if (hb.kind === 'sweep') { this.flip(w, dir); this.flash = 6; return 'hit'; }
    if (pierces || shakes) { const r = super.receiveHit(hb, w); if (shakes) this.flip(w, dir); return r; }
    if (hb.kind === 'pogo') this.flip(w, 0);
    else { this.turned = 8; this.vx = dir * (hb.kind === 'heavy' ? 210 : 70); }
    return 'blocked';
  }
  blownOff(w: World, dir: number) { this.flip(w, dir); }
  onParried(w: World, _hb?: Hitbox) { this.flip(w, -this.facing); }
  onPoiseBreak() { if (!this.over) this.setState('flinch'); }

  think(w: World) {
    const adx = this.distX(w), p = w.player;
    if (this.turned > 0) this.turned--;
    switch (this.state) {
      case 'idle':
        this.patrol(24, 60);
        if (this.notices(w, 210, 60)) { sfx.play('hiss', 0.7); this.cd = Math.round(rand(20, 40)); this.setState('awake'); }
        break;
      case 'awake': {
        if (this.alone(w)) { this.vx = 0; if (this.t > 160) this.setState('idle'); break; }
        this.facePlayer(w);
        if (this.cd > 0) this.cd--;
        // scuttles in short bursts, and stops dead between them
        this.burst = (this.burst + 1) % 44;
        const run = this.burst < 25 && this.dazed <= 0;
        this.vx = !run ? 0 : adx > 62 ? this.facing * 118 : adx < 30 ? -this.facing * 80 : 0;
        if (run && this.vx && this.burst % 8 === 0) sfx.play('step', 0.4);
        if (this.cd <= 0 && this.dazed <= 0 && adx < 74 && this.distY(w) < 60 && this.grounded && p.state !== 'dead' && !this.crowded(w)) { this.newAttack(); this.setState('blow'); sfx.play('hiss'); }
        break;
      }
      case 'blow': {
        const t = this.t;
        this.vx = 0;
        if (t < HIT - 14) this.facePlayer(w);
        if (t === 12 || t === 20 || t === 27) sfx.play('clack', 0.5); // the claws, snapping
        if (t >= HIT - 5 && t < HIT + 1) this.vx = this.facing * clamp((adx - 34) * 9, 0, 240);
        if (t === HIT - 3) sfx.play('swishHeavy', 0.7);
        if (t >= HIT && t < HIT + 4) this.emit(w, 4, -37, 46, 32, { damage: 13, kbx: this.facing * 170, hitstop: 5, kind: 'slash', shake: 0.14 });
        if (t >= END) { this.cd = Math.round(rand(40, 80)); this.setState('awake'); }
        break;
      }
      case 'over':
        if (this.t > 6 && this.grounded) this.vx *= 0.8;
        if (this.t > OVER - 34 && this.t % 9 === 0) { this.vx = (this.t % 2 ? 1 : -1) * 40; sfx.play('clack', 0.3); } // rocking itself back
        if (this.t >= OVER) { this.vy = -150; this.cd = 34; this.setState('awake'); }
        break;
      case 'flinch': this.vx *= 0.8; if (this.t > 18) this.setState('awake'); break;
      case 'stagger': if (this.t >= this.staggerFrames) this.setState('awake'); break;
      default: this.setState('awake');
    }
  }

  // ───────────────────────────────────────────── drawing
  protected anim() {
    const s = this.state, t = this.t, on = this.over || this.dead || this.asleep;
    this.walk += (Math.abs(this.x - this.px) * (Math.sign(this.x - this.px) === this.facing ? 1 : -1)) / 9;
    this.roll = lerp(this.roll, on && !this.asleep ? 1 : 0, 0.22);
    let to = REST, k = 0.16;
    if (on) { to = LIMP; k = 0.14; }
    else if (s === 'blow') { if (t < HIT - 4) { to = BACK; k = 0.13; } else if (t < HIT + 22) { to = OUT; k = t < HIT + 2 ? 0.62 : 0.4; } else k = 0.09; }
    this.tail.forEach((q, i) => { q.x = lerp(q.x, to[i].x, k); q.y = lerp(q.y, to[i].y + (to === LIMP ? 0 : Math.sin(this.clock * 0.07 - i * 0.6) * 0.16 * i), k); });
  }

  drawBody(ctx: CanvasRenderingContext2D, fx: number, fy: number, c: Col) {
    const s = this.state, t = this.t, on = this.over || this.dead || this.asleep;
    const shiver = s === 'blow' && t > 16 && t < HIT - 6 ? Math.sin(this.clock * 1.5) * 0.5 : 0;
    const crouch = s === 'blow' ? (t < HIT - 4 ? 2.4 * ramp(t, 0, 16) : 0) : 0, lunge = s === 'blow' && t >= HIT - 4 ? 6 * (1 - ramp(t, HIT + 16, END)) : -3 * (s === 'blow' ? ramp(t, 0, 20) : 0);
    const claws = on ? 0.2 + 0.3 * Math.sin(this.clock * 0.3) : s === 'blow' && t < HIT ? 0.75 : 0.35 + 0.12 * Math.sin(this.clock * 0.08);
    this.figure(ctx, fx, fy, c, 62, 58, 12, (g, tone) => {
      g.translate(lunge + shiver, crouch);
      if (this.turned) g.translate(-0.6 * this.turned, 0);
      if (this.roll > 0.02) { g.translate(0, -10 - 13 * Math.sin(this.roll * Math.PI)); g.rotate(this.roll * Math.PI); g.translate(0, 10 - 1.5 * this.roll); }
      this.legs(g, tone, -1, on); // the far side
      this.claw(g, tone, claws, true);
      this.stinger(g, tone);
      this.shell(g, tone, on);
      this.legs(g, tone, 1, on);
      this.claw(g, tone, claws, false);
    }, '#e9c98f', 0.55);
  }

  private legs(g: CanvasRenderingContext2D, tone: Tone, near: number, on: boolean) {
    for (let i = 0; i < 4; i++) { // up over a high knee and out: the front two reach forward, the back two behind
      const x = 9 - i * 6.4, ph = this.walk * 1.4 + i * 1.7 + (near > 0 ? 0 : 1.6), out = [10, 4.5, -5, -11][i] * (near > 0 ? 1 : 0.86);
      const st = on ? 0 : Math.sin(ph) * 3.2, up = on ? 0 : Math.max(0, Math.cos(ph)) * 2.6, wr = on ? Math.sin(this.clock * 0.4 + i * 1.3 + near) * 3 : 0;
      const a = { x, y: -6.6 }, b = { x: x + out * 0.62 + st * 0.5, y: (on ? -9 : -12.4) - up * 0.7 + (near > 0 ? 0 : -1.4) }, e = on ? { x: x + out * 0.8 + wr, y: -1 + near } : { x: x + out * 1.25 + st, y: -up };
      line(g, [a, b], tone(near > 0 ? '#3f6266' : '#182629'), 2.4);
      line(g, [b, { x: (b.x + e.x) / 2 + Math.sign(out) * 0.9, y: (b.y + e.y) / 2 }, e], tone(near > 0 ? '#5b8a88' : '#1f3235'), 1.5);
      if (near > 0) fillWith(g, tone('#8cc0b6'), () => circle(g, b.x, b.y - 0.4, 0.75));
    }
  }

  private claw(g: CanvasRenderingContext2D, tone: Tone, open: number, far: boolean) {
    const o = far ? { x: 3, y: -2.6 } : { x: 0, y: 0 }, sh = { x: 13 + o.x, y: -8 + o.y }, el = { x: 21 + o.x, y: -13 - open * 3 + o.y }, wr = { x: 27 + o.x, y: -9 - open * 4 + o.y };
    const col = tone(far ? '#1c2e31' : '#35565a'), hi = tone(far ? '#294347' : '#6fa39d');
    line(g, [sh, el], col, 3); line(g, [el, wr], col, 2.8);
    fillWith(g, col, () => ellipse(g, wr.x + 3, wr.y, 5.2, 3.8, -0.2));
    for (const s of [-1, 1]) {
      const a = s * (0.16 + open * 0.5) - 0.12, L = s < 0 ? 11 : 9.5, tip = { x: wr.x + 5 + Math.cos(a) * L, y: wr.y + Math.sin(a) * L };
      fillWith(g, col, () => { g.moveTo(wr.x + 4, wr.y + s * 3.6); g.quadraticCurveTo(wr.x + 11, wr.y + s * (5.4 + open * 4), tip.x, tip.y); g.quadraticCurveTo(wr.x + 9, wr.y + s * (1.2 + open * 2), wr.x + 5, wr.y); g.closePath(); });
    }
    line(g, [{ x: wr.x, y: wr.y - 2.2 }, { x: wr.x + 5, y: wr.y - 2.7 }], hi, 0.9);
  }

  private shell(g: CanvasRenderingContext2D, tone: Tone, on: boolean) {
    if (on) fillWith(g, tone('#c08a5c'), () => ellipse(g, -2, -5.4, 16, 5)); // the pale soft underside
    fillWith(g, tone('#1c2e31'), () => ellipse(g, -2, -9, 17.4, 6.2));
    for (let i = 0; i < 6; i++) { // six plates, each lapping the next
      const x = -14 + i * 4.9, r = 5.6 + Math.sin((i / 5) * Math.PI) * 2.2;
      fillWith(g, tone(i % 2 ? '#2f4d51' : '#294347'), () => { g.moveTo(x - 3.6, -7); g.quadraticCurveTo(x - 3.4, -9 - r, x + 1.6, -9.4 - r * 0.94); g.quadraticCurveTo(x + 5, -9 - r * 0.6, x + 4.4, -7); g.closePath(); });
      line(g, [{ x: x - 1.6, y: -7.6 - r }, { x: x + 1.4, y: -8.6 - r * 0.92 }, { x: x + 3.4, y: -8 - r * 0.7 }], tone('#6fa39d'), 0.8);
    }
    fillWith(g, tone('#35565a'), () => { g.moveTo(9, -6); g.quadraticCurveTo(8, -15.4, 15, -14.6); g.quadraticCurveTo(20.6, -13, 20, -7); g.quadraticCurveTo(15, -3.6, 9, -6); g.closePath(); }); // the head plate
    line(g, [{ x: 11.6, y: -13.2 }, { x: 15.4, y: -13.4 }, { x: 18.4, y: -11.4 }], tone('#8cc0b6'), 0.9);
    for (const [x, y] of [[16.6, -10.6], [18.4, -9.4]]) fillWith(g, tone(on ? '#5b2a1c' : '#ff8a2e'), () => circle(g, x, y, 0.95));
    if (on) for (let i = 0; i < 5; i++) line(g, [{ x: -12 + i * 5, y: -3.4 }, { x: -11 + i * 5, y: -7.4 }], tone('#8a5a3a'), 0.7);
  }

  private stinger(g: CanvasRenderingContext2D, tone: Tone) {
    const q = this.tail;
    for (let i = 0; i < 5; i++) {
      fillWith(g, tone(i % 2 ? '#2f4d51' : '#263e42'), () => capsule(g, q[i], q[i + 1], 4.3 - i * 0.42, 3.8 - i * 0.42));
      const m = { x: lerp(q[i].x, q[i + 1].x, 0.5), y: lerp(q[i].y, q[i + 1].y, 0.5) }, l = Math.hypot(q[i + 1].x - q[i].x, q[i + 1].y - q[i].y) || 1, n = { x: (q[i + 1].y - q[i].y) / l, y: -(q[i + 1].x - q[i].x) / l };
      line(g, [{ x: lerp(q[i].x, m.x, 0.3) - n.x * 2.2, y: lerp(q[i].y, m.y, 0.3) - n.y * 2.2 }, { x: m.x - n.x * 2, y: m.y - n.y * 2 }], tone('#6fa39d'), 0.8);
    }
    // the bulb, and the hook on it, curling on the way the tail does
    const a = q[4], b = q[5], ang = Math.atan2(b.y - a.y, b.x - a.x);
    g.save(); g.translate(b.x, b.y); g.rotate(ang);
    fillWith(g, tone('#c8622a'), () => ellipse(g, 1.4, 0, 4.7, 3.9));
    fillWith(g, tone('#ffb45e'), () => ellipse(g, 0.6, -1.4, 1.9, 1));
    fillWith(g, tone('#2a120c'), () => { g.moveTo(4, -2.4); g.quadraticCurveTo(10.6, -1.6, 11.6, 5); g.quadraticCurveTo(8, 1.6, 4.4, 2.2); g.closePath(); });
    g.restore();
  }
}
