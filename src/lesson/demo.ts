import { TAU, clamp } from '../core/math';
import { Hands, input, type Action } from '../core/input';
import { sfx } from '../core/audio';
import { T } from '../tuning';
import { World } from '../world';
import { buildCourt } from '../level/court';
import { casts } from '../skills/cast';
import { Dhalait } from '../enemies/dhalait';
import { Student } from '../enemies/student';
import type { Enemy } from '../enemies/enemy';
import type { Look } from '../character/warrior';

/**
 * The moving picture on a lesson's card. It is the game itself: a small world of its own, where the hero (whoever is
 * being played) does the move with hands of its own, over and over. So it can never show something the game does not do.
 */
type C = CanvasRenderingContext2D;
interface Scene {
  partner: 'student' | 'shield';
  /** how far apart they stand, and how close the picture is */
  apart: number; zoom: number;
  strikes?: boolean; opens?: boolean;
  /** what he holds down now, `t` steps into the round */
  hold: (d: Demo, t: number) => Action[];
  /** steps in a round; or how long after the move was made it starts again */
  round: number; after?: number;
  /** the picture slows for the last moments before the blow */
  slow?: boolean;
}
/** a press of `n` steps beginning at `at` */
const tap = (t: number, at: number, n = 5) => t >= at && t < at + n;
const strikeAt = 5;
const SCENES: Record<string, Scene> = {
  cut: { partner: 'student', apart: 42, zoom: 1.5, round: 165, hold: (_d, t) => (tap(t, 32) || tap(t, 58) || tap(t, 84) ? ['attack'] : []) },
  guard: { partner: 'student', apart: 48, zoom: 1.5, round: 230, strikes: true, hold: (_d, t) => (t > 14 && t < 205 ? ['parry'] : []) },
  deflect: { partner: 'student', apart: 46, zoom: 1.5, round: 400, after: 75, strikes: true, slow: true, hold: (d) => (d.tapped(d.toHit === strikeAt) ? ['parry'] : []) },
  finish: { partner: 'student', apart: 46, zoom: 1.4, round: 500, after: 190, strikes: true, opens: true, slow: true, hold: (d) => (d.tapped(d.toHit === strikeAt) ? ['parry'] : d.partner.state === 'broken' && tap(d.partner.t, 32) ? ['attack'] : []) },
  thrust: { partner: 'shield', apart: 58, zoom: 1.4, round: 170, hold: (_d, t) => (tap(t, 34, T.thrustHoldFrames + 12) ? ['attack'] : []) },
  spell: { partner: 'student', apart: 104, zoom: 1.02, round: 190, hold: (_d, t) => (tap(t, 26, 6) ? ['s1'] : []) },
};
const FADE = 14;

export class Demo {
  private w: World;
  private hands = new Hands();
  private s: Scene;
  partner!: Enemy;
  /** steps into the round, and since the move was made */
  t = 0; private made = -1;
  private press = 0;
  private acc = 0;
  private mid = 0; private floor = 0;
  /** 0 to 1 for each button: lit while it is down, and a moment after */
  readonly lit: Partial<Record<Action, number>> = {};

  constructor(public readonly id: string, look: Look) {
    this.s = SCENES[id];
    const court = buildCourt(), was = sfx.muted;
    sfx.muted = true;
    this.w = new World({ ...court, id: 'demo', stage: undefined, npcs: [], waves: undefined, shrines: [], rematch: undefined });
    if (this.w.player.body.look !== look) this.w.player.setLook(look);
    this.w.player.keepReady = true;
    this.floor = court.spawn.y;
    this.reset();
    sfx.muted = was;
  }

  /** steps until the partner's blow lands, or -1 */
  get toHit() { return this.partner instanceof Student ? this.partner.toHit : -1; }
  /** Begins a short press when `now`, and keeps it down for a few steps. */
  tapped(now: boolean) { if (now && this.made < 0) { this.press = 6; this.made = 0; } return this.press > 0; }
  /** 1 to 0 as the blow comes; null when none is near (the ring round the button) */
  get now(): number | null { const h = this.toHit; return this.s.slow && this.made < 0 && h >= 0 && h <= 30 ? h / 30 : null; }

  private reset() {
    const w = this.w, p = w.player, x = 340;
    this.t = 0; this.made = -1; this.press = 0; this.acc = 0;
    w.enemies = []; w.projectiles = []; w.actors = []; w.fx = []; w.time.hitstop = 0;
    p.setState('normal'); p.place(x, this.floor); p.facing = 1; p.hp = p.hpGhost = T.maxHp; p.posture = 0; p.chakra = T.maxChakra; p.vx = p.vy = 0;
    const e = this.s.partner === 'shield' ? new Dhalait(x + this.s.apart, this.floor, 3) : new Student(x + this.s.apart, this.floor);
    e.facing = -1; e.still = !this.s.strikes;
    if (e.state !== 'stance') e.setState('stance');
    if (e instanceof Student) { e.opens = !!this.s.opens; e.pace = 34; }
    w.enemies.push(e); this.partner = e;
    this.mid = x + this.s.apart / 2;
    // (they settle into their stances before the curtain goes up)
    for (let i = 0; i < 12; i++) this.one([]);
    this.t = 0;
  }

  private one(hold: Action[]) {
    this.hands.set(hold);
    input.lend(this.hands, () => { if (this.w.step()) this.hands.tick(); });
  }

  /** One sixtieth of a second. Silent, and nothing it does is counted anywhere. */
  step() {
    const muted = sfx.muted, spells = casts.n;
    sfx.muted = true;
    const near = this.s.slow && this.made < 0 && this.toHit >= 0 && this.toHit <= 14;
    this.acc += this.w.time.update(1 / 60) * (near ? 0.22 : 1);
    for (const a in this.lit) this.lit[a as Action] = Math.max(0, this.lit[a as Action]! - 0.09);
    if (this.acc >= 1) {
      this.acc -= 1;
      const hold = this.s.hold(this, this.t);
      this.one(hold);
      if (this.press > 0) this.press--;
      if (this.made >= 0) this.made++;
      this.t++;
      this.w.player.chakra = T.maxChakra;
      this.held = hold;
      if (this.t >= this.s.round || (this.s.after && this.made >= this.s.after)) this.reset();
    }
    for (const a of this.held) this.lit[a] = 1;
    sfx.muted = muted; casts.n = spells;
  }
  private held: Action[] = [];

  /** The picture, in a frame at (x, y): pale hills on a painted page, and the two of them in front. */
  draw(c: C, x: number, y: number, w: number, h: number) {
    const z = this.s.zoom, W = this.w, p = W.player, ground = h - 17;
    c.save();
    c.beginPath(); c.roundRect(x, y, w, h, 5); c.clip();
    c.translate(x, y);
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#8fc0b4'); g.addColorStop(0.55, '#d3dcb4'); g.addColorStop(1, '#efdfae');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(255,240,196,0.75)'; c.beginPath(); c.arc(w * 0.76, h * 0.3, 15, 0, TAU); c.fill();
    for (const [base, amp, k, col] of [[0.62, 11, 0.026, '#a3bfa0'], [0.74, 8, 0.041, '#84a688']] as [number, number, number, string][]) {
      c.fillStyle = col; c.beginPath(); c.moveTo(0, h); for (let i = 0; i <= w; i += 6) c.lineTo(i, h * base + Math.sin(i * k + base * 9) * amp + Math.sin(i * k * 2.7) * amp * 0.3); c.lineTo(w, h); c.fill();
    }
    c.fillStyle = '#b08a55'; c.fillRect(0, ground, w, h - ground); c.fillStyle = '#7d5c33'; c.fillRect(0, ground, w, 1.4);
    // who is in it
    c.save();
    c.translate(w / 2, ground); c.scale(z, z); c.translate(-this.mid, -this.floor);
    c.fillStyle = 'rgba(50,30,12,0.28)';
    for (const [fx, r] of [[p.cx, 12], [this.partner.cx, 12]]) { c.beginPath(); c.ellipse(fx, this.floor + 1.5, r, 2.2, 0, 0, TAU); c.fill(); }
    for (const f of W.fx) if (!f.front) f.draw(c);
    const inside = p.bladeIn() ? p.kill?.e : null;
    for (const e of W.enemies) { if (e === inside) p.drawBladeUnder(c, 1); e.draw(c, 1, W); }
    for (const a of W.actors) a.draw(c);
    for (const q of W.projectiles) q.draw(c);
    p.draw(c, 1);
    for (const f of W.fx) if (f.front) f.draw(c);
    W.particles.draw(c, false);
    c.save(); c.globalCompositeOperation = 'lighter'; W.particles.draw(c, true); c.restore();
    c.restore();
    // it begins again out of the page's colour
    const end = this.s.after && this.made >= 0 ? this.s.after - this.made : this.s.round - this.t, k = 1 - clamp(Math.min(this.t, end) / FADE, 0, 1);
    if (k > 0) { c.globalAlpha = k; c.fillStyle = '#efdfae'; c.fillRect(0, 0, w, h); }
    c.restore();
  }
}
