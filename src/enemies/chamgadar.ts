import { TAU, Vec, clamp, lerp, rand } from '../core/math';
import { sfx } from '../core/audio';
import { capsule, circle, ellipse, smoothClosed } from '../character/shapes';
import { fillWith, line } from '../character/warrior';
import { lineOfSight, moveX, moveY } from '../physics/collide';
import type { Hitbox } from '../combat/hitbox';
import type { World } from '../world';
import { Col, DT } from './enemy';
import { Critter, Tone, ramp } from './critter';

/**
 * Chamgadar, the fruit bat: a fox's face and an amber collar, asleep under a beam with its wings round it.
 *
 *   - Walk by and it wakes, and wakes those beside it. Sneak by and it sleeps on.
 *   - It flutters out of reach, throws its wings wide (TELL frames), and comes down through him in one long curve.
 *   - Any hit kills it. A deflect knocks it out of the air, and it flaps on the floor for a while.
 * They come one at a time, however many there are.
 */
const TELL = 30, DIVE = 40;
/** frames from the start of a blow until its teeth reach him */
const HIT = TELL + DIVE / 2 - 4;

export class Chamgadar extends Critter {
  private home: Vec;
  private side = 1;
  private a: Vec = { x: 0, y: 0 }; private b: Vec = { x: 0, y: 0 }; private c: Vec = { x: 0, y: 0 };
  private stir = 0;
  private tilt = 0;
  private flap = rand(0, TAU);
  private far = 0;

  /** (x, y): the underside of what it hangs from */
  constructor(x: number, y: number) {
    super(x, y + 22, 20, 18, 1);
    this.name = 'Chamgadar';
    this.y = this.py = y + 3;
    this.home = { x, y: this.y };
    this.gravity = false;
    this.kbResist = 0;
    this.chakraDrop = 4;
  }

  get toHit() { return this.state === 'blow' ? Math.max(-1, HIT - this.t) : -1; }

  blownOff(_w: World, _dir: number) { this.stagger(110); this.gravity = true; sfx.play('squeak', 0.8); }
  onParried(w: World, _hb?: Hitbox) { this.stagger(110); this.vy = -150; sfx.play('squeak', 0.8); w.particles.dust(this.cx, this.cy, 4); }
  onPoiseBreak() { /* (it never lives through a hit) */ }
  loseSight(w: World, frames: number) { if (this.state !== 'idle') super.loseSight(w, frames); }

  physics(w: World) {
    // struck down, asleep or frozen it falls; flying, it goes through the beams as if they were not there
    this.gravity = this.dead || this.state === 'stagger' || this.held?.kind === 'sleep' || this.held?.kind === 'frost';
    if (this.gravity) { super.physics(w); return; }
    this.grounded = false;
    if (moveX(w.map, this, this.vx * DT)) { this.vx *= -0.4; this.side *= -1; }
    if (moveY(w.map, this, this.vy * DT, true)) this.vy *= -0.3;
  }

  private steer(x: number, y: number, force: number, top: number) {
    const dx = x - this.cx, dy = y - this.cy, d = Math.hypot(dx, dy) || 1, v = Math.min(top, d * 3.2);
    this.vx += ((dx / d) * v - this.vx) * force; this.vy += ((dy / d) * v - this.vy) * force;
  }

  /** Startled: a moment to uncurl, then off. */
  rouse(after: number) { if (this.state === 'idle' && !this.stir && !this.dead) this.stir = after; }

  think(w: World) {
    const p = w.player;
    switch (this.state) {
      case 'idle': {
        this.vx = this.vy = 0;
        if (!w.map.solidAt(this.cx, this.y - 6) && !w.map.standableAt(this.cx, this.y - 1)) { this.setState('awake'); break; } // nothing to hang from
        const d = Math.hypot(p.cx - this.cx, (p.cy - this.cy) * 0.7), near = p.sneaking ? 24 : 122;
        if (!this.stir && p.state !== 'dead' && (d < near || (this.loud(w) && d < 170)) && lineOfSight(w.map, { x: this.cx, y: this.cy + 6 }, { x: p.cx, y: p.cy })) this.stir = 1;
        if (this.stir && --this.stir === 0) {
          sfx.play('squeak'); this.setState('wake'); this.side = Math.sign(this.cx - p.cx) || 1;
          let n = 0;
          for (const e of w.enemies) if (e !== this && e instanceof Chamgadar && Math.abs(e.cx - this.cx) < 150 && Math.abs(e.cy - this.cy) < 90) e.rouse(10 + 13 * n++);
        }
        break;
      }
      case 'wake': // lets go, drops, and the wings catch it
        this.vx = 0; this.vy = this.t < 9 ? this.t * 24 : lerp(this.vy, -60, 0.18);
        this.facePlayer(w);
        if (this.t >= 24) { this.cd = Math.round(rand(24, 60)); this.setState('awake'); }
        break;
      case 'awake': {
        if (this.cd > 0) this.cd--;
        this.far = this.alone(w) || Math.abs(this.cx - this.home.x) > 420 || Math.abs(this.cy - this.home.y) > 260 ? this.far + 1 : this.far > 60 && Math.abs(this.cx - this.home.x) > 160 ? this.far : 0; // (and never far from its perch)
        if (this.far > 0 && this.far <= 60) { this.steer(this.cx, this.cy, 0.1, 60); break; } // where has he gone?
        if (this.far > 60) { // home to sleep
          this.steer(this.home.x, this.home.y + 9, 0.12, 170);
          this.facing = this.vx < 0 ? -1 : 1;
          if (Math.hypot(this.cx - this.home.x, this.y - this.home.y) < 7) { this.x = this.home.x - this.w / 2; this.y = this.home.y; this.vx = this.vy = 0; this.stir = 0; this.setState('idle'); }
          break;
        }
        const flock = w.enemies.filter((e) => e instanceof Chamgadar && !e.dead && e.state !== 'idle'), i = flock.indexOf(this);
        if (this.dazed > 0) { this.steer(this.cx + Math.sin(this.clock * 0.09) * 60, this.cy + Math.cos(this.clock * 0.07) * 40, 0.1, 90); break; }
        this.steer(p.cx + this.side * (84 + 20 * (i % 3)) + Math.sin(this.clock * 0.05 + i) * 14, p.y - 52 - 16 * (i % 2) + Math.sin(this.clock * 0.11 + i * 2) * 8, 0.085, 190);
        this.facePlayer(w);
        const dx = Math.abs(p.cx - this.cx), dy = p.cy - this.cy;
        if (this.cd <= 0 && p.state !== 'dead' && dx > 50 && dx < 150 && dy > 24 && dy < 130 && !this.crowded(w) && lineOfSight(w.map, this.center(), p.center())) { this.newAttack(); this.setState('blow'); sfx.play('squeak', 0.7); }
        break;
      }
      case 'blow': this.swoop(w); break;
      case 'stagger': // on the floor, beating its wings at nothing
        if (this.grounded && this.t % 16 === 0) { this.vy = -70; this.vx = rand(-30, 30); w.particles.dust(this.cx, this.feetY, 2); }
        if (this.t >= this.staggerFrames) { this.cd = 50; this.vy = -160; this.setState('awake'); }
        break;
      default: this.setState('awake');
    }
  }

  private swoop(w: World) {
    const p = w.player, t = this.t;
    if (t < TELL) { // hangs in the air before him, wings thrown wide
      this.vx *= 0.8; this.vy = this.vy * 0.8 - 1.6;
      if (t < TELL - 8) this.facePlayer(w);
      if (t === TELL - 1) {
        this.a = this.center();
        const at = { x: clamp(p.cx, this.a.x - 190, this.a.x + 190), y: clamp(p.cy - 3, this.a.y - 20, this.a.y + 170) }, // (it dives this far and no further)
          span = clamp(Math.abs(at.x - this.a.x), 60, 130) * (Math.sign(at.x - this.a.x) || this.facing);
        this.b = { x: at.x + span, y: this.a.y + 6 };
        this.c = { x: 2 * at.x - (this.a.x + this.b.x) / 2, y: 2 * at.y - (this.a.y + this.b.y) / 2 };
        this.facing = Math.sign(span);
        sfx.play('swish', 0.6);
      }
      return;
    }
    // one curve, through where he stood, and up the other side
    const at = (u: number) => ({ x: (1 - u) ** 2 * this.a.x + 2 * u * (1 - u) * this.c.x + u * u * this.b.x, y: (1 - u) ** 2 * this.a.y + 2 * u * (1 - u) * this.c.y + u * u * this.b.y });
    const q = at(Math.min(1, (t - TELL + 1) / DIVE));
    this.vx = clamp((q.x - this.cx) / DT, -620, 620); this.vy = clamp((q.y - this.cy) / DT, -620, 620);
    if (t < TELL + DIVE * 0.8) this.emit(w, -11, -17, 22, 16, { damage: 10, kbx: this.facing * 130, kby: -60, hitstop: 4, kind: 'slash', shake: 0.1 });
    if (t >= TELL + DIVE) { this.side = Math.sign(this.cx - p.cx) || 1; this.cd = Math.round(rand(55, 110)); this.setState('awake'); }
  }

  die(w: World) { super.die(w); this.vy = -120; sfx.play('squeak', 0.5); }

  protected anim() {
    const s = this.dead ? 'stagger' : this.mien;
    this.tilt = lerp(this.tilt, s === 'blow' && this.t >= TELL ? clamp(Math.atan2(this.vy, Math.abs(this.vx) + 1), -0.8, 0.9) : s === 'blow' ? -0.3 : 0.1, 0.25);
    this.flap += s === 'blow' ? 0.5 : s === 'wake' ? 0.6 : s === 'stagger' ? 0.7 : 0.42 + clamp(-this.vy / 700, -0.1, 0.25);
  }

  // ───────────────────────────────────────────── drawing
  drawBody(ctx: CanvasRenderingContext2D, fx: number, fy: number, c: Col) {
    const s = this.dead ? 'stagger' : this.mien, cy = -9;
    if (s === 'idle') { this.figure(ctx, fx, fy, c, 16, 26, 10, (g, tone) => this.asleepHanging(g, tone)); return; }
    const beat = Math.sin(this.flap);
    this.figure(ctx, fx, fy, c, 44, 48, 34, (g, tone) => {
      g.translate(0, cy);
      if (s === 'stagger' || s === 'broken') { // sprawled, wings any way
        const k = this.grounded || this.dead ? 1 : 0.4;
        g.translate(0, 5 * k); g.rotate(2.7 * k);
        this.wing(g, tone, 1.5 + 0.4 * beat, true); this.body(g, tone, 2); this.wing(g, tone, 1.9 - 0.4 * beat, false);
        return;
      }
      if (s === 'blow' && this.t < TELL) { // square on to him: both wings out to their full width, trembling
        const k = ramp(this.t, 0, 12), sh = Math.sin(this.clock * 1.4) * 0.05 * k;
        g.rotate(this.tilt * k); g.scale(1 + 0.16 * k, 1 + 0.16 * k);
        g.save(); g.scale(-1, 1); this.wing(g, tone, lerp(0.9, 1.12, k) + sh, false, 1); g.restore();
        this.wing(g, tone, lerp(0.9, 1.12, k) - sh, false, 1);
        this.body(g, tone, 1);
        return;
      }
      g.rotate(this.tilt);
      const phi = s === 'blow' ? 1.05 + 0.1 * beat : 1.45 - beat * 1.05;
      this.wing(g, tone, phi - 0.18, true);
      this.body(g, tone, s === 'blow' ? 1 : 0);
      this.wing(g, tone, phi, false);
    });
  }

  /** One wing from the shoulder. `phi`: 0 straight up, PI/2 straight back, PI down. */
  private wing(g: CanvasRenderingContext2D, tone: Tone, phi: number, far: boolean, wide = 0) {
    const L = Math.max(wide, 0.62 + 0.38 * Math.abs(Math.cos(phi))), d = (a: number, l: number): Vec => ({ x: -Math.sin(a) * l * L, y: -Math.cos(a) * l * L });
    const S: Vec = { x: far ? 3 : 1, y: -3 }, W = { x: S.x + d(phi - 0.25, 14).x, y: S.y + d(phi - 0.25, 14).y }, H: Vec = { x: -6, y: 4 };
    const tips = [[-0.3, 23], [0.25, 24], [0.78, 20], [1.25, 14]].map(([a, l]) => { const q = d(phi + a, l); return { x: W.x + q.x, y: W.y + q.y }; });
    fillWith(g, tone(far ? '#2a1a1c' : '#4a2c29'), () => {
      g.moveTo(S.x, S.y); g.lineTo(W.x, W.y); g.lineTo(tips[0].x, tips[0].y);
      for (let i = 0; i < 4; i++) { const p = tips[i], q = tips[i + 1] ?? H, m = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }; g.quadraticCurveTo(lerp(m.x, W.x, 0.42), lerp(m.y, W.y, 0.42), q.x, q.y); }
      g.closePath();
    });
    for (const q of tips) line(g, [W, { x: (W.x + q.x) / 2, y: (W.y + q.y) / 2 - 0.6 }, q], tone(far ? '#160e10' : '#1d1214'), 0.9);
    line(g, [S, W], tone(far ? '#160e10' : '#241516'), 2.2);
    line(g, [W, { x: W.x + d(phi - 1.1, 3.4).x, y: W.y + d(phi - 1.1, 3.4).y }], tone('#e0c79a'), 0.8); // the claw at the wrist
  }

  /** mood: 0 flying, 1 mouth open, 2 stunned */
  private body(g: CanvasRenderingContext2D, tone: Tone, mood: number) {
    for (const s of [-1, 1]) line(g, [{ x: -6, y: 4 }, { x: -9.5, y: 6 + s * 1.2 }], tone('#241516'), 1.1); // feet tucked behind
    fillWith(g, tone('#33201d'), () => ellipse(g, -2, 1.2, 7.4, 4.9, 0.28));
    fillWith(g, tone('#b4612a'), () => smoothClosed(g, [{ x: -3, y: -4.6 }, { x: 3.4, y: -5.6 }, { x: 7, y: -2.4 }, { x: 5.6, y: 2.2 }, { x: 2.8, y: 4.6 }, { x: 1.4, y: 2.6 }, { x: -0.6, y: 3.4 }, { x: -1.6, y: 0.8 }, { x: -4, y: 0.2 }], 0.8)); // the amber ruff
    line(g, [{ x: -0.6, y: -3.2 }, { x: 2.2, y: -3.6 }], tone('#dd8c46'), 1);
    this.face(g, tone, 7.6, -3.4, mood);
  }

  private face(g: CanvasRenderingContext2D, tone: Tone, x: number, y: number, mood: number) {
    g.save(); g.translate(x, y); g.scale(1.12, 1.12);
    fillWith(g, tone('#241414'), () => { g.moveTo(-2.6, -1.6); g.quadraticCurveTo(-4.6, -6.6, -2.2, -8.2); g.quadraticCurveTo(-0.4, -5.6, 0, -2.4); g.closePath(); g.moveTo(-0.4, -2.2); g.quadraticCurveTo(-0.6, -7, 1.7, -8); g.quadraticCurveTo(2.6, -5, 1.8, -2); g.closePath(); });
    fillWith(g, tone('#6b3c26'), () => smoothClosed(g, [{ x: -3, y: -1.6 }, { x: 0, y: -3.4 }, { x: 2.6, y: -2.2 }, { x: 6.4, y: 0 }, { x: 6.6, y: 1.2 }, { x: 3.2, y: mood === 1 ? 1.4 : 2.2 }, { x: 0, y: 3 }, { x: -2.8, y: 1.8 }], 0.8));
    if (mood === 1) { // teeth
      fillWith(g, tone('#7e1f1c'), () => { g.moveTo(1.6, 1.8); g.lineTo(5.8, 1.4); g.lineTo(4.6, 4.2); g.lineTo(1.4, 3.6); g.closePath(); });
      line(g, [{ x: 1.4, y: 3.6 }, { x: 4.8, y: 4.4 }], tone('#4a2a1e'), 1.1);
      fillWith(g, tone('#f3ead2'), () => { g.moveTo(4.8, 1.2); g.lineTo(5.7, 1.2); g.lineTo(5.2, 3); g.closePath(); g.moveTo(3.4, 1.4); g.lineTo(4.1, 1.4); g.lineTo(3.7, 2.6); g.closePath(); });
    }
    fillWith(g, tone('#17100f'), () => circle(g, 6.5, 0.4, 0.9));
    if (mood === 2) { line(g, [{ x: 0.6, y: -1.4 }, { x: 2.2, y: 0 }], tone('#17100f'), 0.6); line(g, [{ x: 2.2, y: -1.4 }, { x: 0.6, y: 0 }], tone('#17100f'), 0.6); }
    else { fillWith(g, tone('#17100f'), () => circle(g, 1.6, -0.7, 1.45)); fillWith(g, tone(mood === 1 ? '#ff7a2a' : '#ffc04a'), () => circle(g, 1.75, -0.75, 1.02)); fillWith(g, tone('#17100f'), () => circle(g, 2, -0.7, 0.45)); }
    g.restore();
  }

  /** Head down, feet hooked over the beam, wings wrapped round it like a shawl. */
  private asleepHanging(g: CanvasRenderingContext2D, tone: Tone) {
    const sway = Math.sin(this.clock * 0.022 + this.home.x) * 0.05 + (this.stir ? Math.sin(this.clock * 1.1) * 0.09 : 0), breath = Math.sin(this.clock * 0.04) * 0.25;
    g.translate(0, -21); g.rotate(sway);
    for (const s of [-1.6, 1.6]) line(g, [{ x: s, y: -0.6 }, { x: s * 0.8, y: 4 }], tone('#241516'), 1.3);
    g.save(); g.translate(0.6, 19); g.rotate(Math.PI); g.scale(0.92, 0.92); this.sleeping(g, tone); g.restore();
    fillWith(g, tone('#b4612a'), () => ellipse(g, 0, 13.6, 4.6 + breath * 0.4, 3.4));
    fillWith(g, tone('#4a2c29'), () => smoothClosed(g, [{ x: -1.6, y: 2 }, { x: 1.8, y: 2 }, { x: 5.4 + breath, y: 7 }, { x: 5.2 + breath, y: 12 }, { x: 1, y: 16.4 }, { x: -4.8 - breath, y: 13 }, { x: -5.2 - breath, y: 7 }], 0.9));
    fillWith(g, tone('#33201d'), () => { g.moveTo(-1.6, 2.4); g.quadraticCurveTo(3.4, 7, 1, 16.2); g.quadraticCurveTo(-5.4, 14, -5.2, 8); g.closePath(); });
    line(g, [{ x: 1.8, y: 2.6 }, { x: 4.2, y: 8 }, { x: 1.4, y: 15.6 }], tone('#1d1214'), 0.7);
    line(g, [{ x: -1.4, y: 3 }, { x: -3.2, y: 8.4 }, { x: 0.4, y: 15.6 }], tone('#1d1214'), 0.6);
  }
  private sleeping(g: CanvasRenderingContext2D, tone: Tone) {
    fillWith(g, tone('#241414'), () => { for (const s of [-1, 1]) { g.moveTo(s * 1, -2.4); g.quadraticCurveTo(s * 3.4, -5, s * 3.2, -8); g.quadraticCurveTo(s * 0.4, -6, s * 0.2, -2.6); g.closePath(); } });
    fillWith(g, tone('#6b3c26'), () => capsule(g, { x: 0, y: -0.6 }, { x: 0, y: 1.2 }, 3.2, 2.2));
    for (const s of [-1, 1]) line(g, [{ x: s * 0.7, y: -0.7 }, { x: s * 1.5, y: -0.3 }, { x: s * 2.2, y: -0.8 }], tone('#17100f'), 0.55);
    fillWith(g, tone('#17100f'), () => circle(g, 0, 2.6, 0.7));
  }
}
