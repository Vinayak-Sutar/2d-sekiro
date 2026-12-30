import { Vec, clamp, easeInOut, easeOutCubic, lerp, rand, vadd, vmul, vsub } from '../core/math';
import { FALLEN } from '../combat/kills';
import { Looks, beads, beardShape, cloth, faceDetails, rollLooks, shade } from '../character/looks';
import { sfx } from '../core/audio';
import type { Hitbox } from '../combat/hitbox';
import { SlashArc } from '../render/fx';
import { Gait, Plant } from '../character/gait';
import { capsule, circle, ellipse, smoothClosed } from '../character/shapes';
import { IDLE, Joints, Pose, mixPose, pose, solve } from '../character/skeleton';
import { GOLD_DARK, P, RimLayer, arm, band, fillWith, leg, line, mid, norm, polyFill, torsoVeer } from '../character/warrior';
import { Col, DT, Enemy } from './enemy';
import { Blow, Key, STAMP, STEP, drawing, choke } from './keyed';
import type { World } from '../world';

/**
 * Padati, the foot soldier: a plain man in a wound turban and a quilted vest, with a broad axe on his shoulder.
 *
 * The first foe anyone meets, so he teaches the rules and nothing else:
 *   - two sword hits kill him, whichever cuts they are;
 *   - one perfect deflect breaks his stance, and he is open to a Deathblow;
 *   - he never guards, and any hit stops what he is doing;
 *   - a cut at the ankles (down + attack) puts him on his back.
 * He strikes one blow at a time, and only when no one else is striking. Axe over the crown = straight down,
 * axe at the shoulder = across. As with every foe here, his front foot lifts STEP frames before it lands.
 */
const READY: Partial<Pose> = { lean: 0.05, chest: 0.0, head: 0.0, armF: 0.55, elbF: 1.2, sword: -0.95, edge: 1, two: 1, twist: -0.25, eye: 1 };
const HIGH: Partial<Pose> = { lean: -0.1, chest: -0.1, head: 0.06, armF: 2.9, elbF: 0.9, sword: -2.35, edge: 1, two: 1, twist: -0.35, eye: 1 };
const SIDE: Partial<Pose> = { lean: -0.04, chest: -0.03, head: 0.03, armF: 2.15, elbF: 1.5, sword: -2.15, edge: 1, two: 1, twist: -1, eye: 1 };

const BLOWS: Record<'chop' | 'swing', Blow> = {
  // up over the crown, held, and straight down. It bites the ground and he is slow to free it
  chop: {
    hit: 42, next: 999, end: 80, dmg: 14, heavy: true, box: { ox: -4, oy: -54, w: 50, h: 54 }, arc: [-2.1, 0.7],
    keys: [
      { t: 0, p: READY, hip: 19.2, f: [8.5, 0], b: [-8.5, 0] },
      { t: 14, p: HIGH, hip: 20.4, hx: -1.6, f: [7.5, 0], b: [-8.5, 0], ease: easeInOut },
      { t: 22, p: { ...HIGH, sword: -2.42 }, hip: 20.2, hx: -1.8, f: [7.5, 0], b: [-8.5, 0] },
      { t: 32, p: { ...HIGH, sword: -2.5, lean: -0.14 }, hip: 20.8, hx: -0.4, f: [13, 6.5], b: [-8.5, 0], ease: easeInOut },
      { t: 37, p: { ...HIGH, lean: 0.02, chest: 0, armF: 2.75, sword: -2.2 }, hip: 18.8, hx: 3.4, f: [16, 0], b: [-8, 0], ease: easeInOut },
      { t: 42, p: { lean: 0.28, chest: 0.06, head: -0.14, armF: 1.35, elbF: 0.1, sword: 0.1, edge: 1, two: 1, twist: 0.3, eye: 1 }, hip: 17.4, hx: 5, f: [16, 0], b: [-7.5, 0] },
      { t: 46, p: { lean: 0.36, chest: 0.1, head: -0.18, armF: 0.64, elbF: 0.14, sword: 0.27, edge: 1, two: 1, twist: 0.4, eye: 1 }, hip: 16.8, hx: 5.2, f: [16, 0], b: [-7.5, 0], ease: easeOutCubic },
      { t: 64, p: { lean: 0.34, chest: 0.1, head: -0.16, armF: 0.6, elbF: 0.16, sword: 0.27, edge: 1, two: 1, twist: 0.35, eye: 1 }, hip: 17, hx: 5, f: [16, 0], b: [-7.5, 0] },
      { t: 80, p: READY, hip: 19.2, hx: 2.6, f: [12, 0], b: [-6.5, 0], ease: easeInOut },
    ],
  },
  // turned at the shoulder, then across the body
  swing: {
    hit: 36, next: 999, end: 68, dmg: 12, box: { ox: -4, oy: -46, w: 50, h: 38 }, arc: [-1.9, 0.6],
    keys: [
      { t: 0, p: READY, hip: 19.2, f: [8.5, 0], b: [-8.5, 0] },
      { t: 11, p: SIDE, hip: 18.8, hx: -1.6, f: [8, 0], b: [-8.5, 0], ease: easeInOut },
      { t: 16, p: { ...SIDE, sword: -2.22 }, hip: 18.6, hx: -1.9, f: [8, 0], b: [-8.5, 0] },
      { t: 26, p: { ...SIDE, sword: -2.3, lean: -0.08 }, hip: 19.4, hx: -0.4, f: [12.5, 5.5], b: [-8.5, 0], ease: easeInOut },
      { t: 31, p: { ...SIDE, lean: 0.06, armF: 2.05, elbF: 1.25, sword: -1.95, twist: -0.6 }, hip: 18.4, hx: 3, f: [15, 0], b: [-8, 0], ease: easeInOut },
      { t: 36, p: { lean: 0.22, chest: 0.05, head: -0.1, armF: 1.38, elbF: 0.12, sword: 0.05, edge: 1, two: 1, twist: 0.6, eye: 1 }, hip: 17.8, hx: 4.4, f: [15, 0], b: [-7.5, 0] },
      { t: 40, p: { lean: 0.28, chest: 0.08, head: -0.12, armF: 0.66, elbF: 0.2, sword: 0.3, edge: 1, two: 1, twist: 0.85, eye: 1 }, hip: 17.4, hx: 4.6, f: [15, 0], b: [-7.5, 0], ease: easeOutCubic },
      { t: 52, p: { lean: 0.26, chest: 0.07, head: -0.1, armF: 0.62, elbF: 0.24, sword: 0.3, edge: 1, two: 1, twist: 0.7, eye: 1 }, hip: 17.6, hx: 4.4, f: [15, 0], b: [-7.5, 0] },
      { t: 68, p: READY, hip: 19.2, hx: 2.2, f: [11.5, 0], b: [-6.5, 0], ease: easeInOut },
    ],
  },
};
type BlowName = keyof typeof BLOWS;

const READY_KEY: Key = { t: 0, p: READY, hip: 19.2, f: [8.5, 0], b: [-8.5, 0] };
/** hit: the axe knocked wide, up on his heels */
const REEL: Key = { t: 0, p: { lean: -0.24, chest: -0.1, head: 0.2, armF: 1.1, elbF: 0.7, sword: -1.3, edge: 1, armB: -0.7, elbB: 0.6, twist: -0.4, eye: 3 }, hip: 19.2, hx: -2.8, f: [5, 0], b: [-11, 0] };
/** stance broken: arm flung back by the deflect, sagging onto bent legs, the chest bare */
const BROKEN: Key = { t: 0, p: { lean: 0.22, chest: 0.12, head: 0.24, armF: -0.55, elbF: 0.3, sword: 3.02, edge: -1, armB: 0.55, elbB: 1.1, twist: -0.8, eye: 3 }, hip: 13.4, hx: -0.6, f: [8, 0], b: [-9, 0] };
const SEIZED: Key = { t: 0, p: { lean: -0.12, chest: -0.1, head: 0.3, armF: 0.1, elbF: 0.2, sword: 1.2, fore: 0.6, armB: 1.4, elbB: 1.6, twist: -0.2, eye: 3 }, hip: 18.8, hx: 0, f: [5, 0], b: [-6, 0] };
/** pushing himself up off the ground */
const RISE: Key = { t: 0, p: { lean: 0.42, chest: 0.16, head: -0.16, armF: 0.35, elbF: 0.7, sword: 0.1, edge: 1, armB: 0.6, elbB: 0.2, twist: 0.1, eye: 1 }, hip: 12.6, hx: -1, f: [8, 0], b: [-8, 0] };
/** flat on his back */
const FLAT = pose({ ground: false, rot: -1.45, lift: -21, eye: 3, roll: 1, legF: 0.55, kneeF: 0.75, legB: 0.12, kneeB: 0.35, armF: 0.35, elbF: 0.15, armB: -0.3, elbB: 0.3, sword: 1.45, edge: -1, twist: -0.4 });

/** Frames on the ground after a sweep: lying still, then up on his feet. */
const DOWN = { lie: 40, knee: 56, up: 74 };

const LEATHER = '#3d281b', IRON = '#8b8a88', IRON_HI = '#d9d6cf', HAFT = '#5a3d25', HAIR = '#17110f';
// what a Padati may wear: the vest is olive, brown, slate or soot; the turban always dark (the heroes' are pale)
const VESTS = ['#4c5a34', '#5b4630', '#3b5250', '#3d3a36', '#4c5a34'], TURBANS = ['#8e3d2b', '#6e2b2b', '#9a5a26', '#41496a', '#8e3d2b'], DHOTIS = ['#9a8a6b', '#a39c86', '#86795f'];
function dress(l: Looks) {
  const skin = shade('#8a5a3a', l.skin), vest = cloth(VESTS, l.cloth, l.fade), turban = cloth(TURBANS, l.wrap, l.fade * 0.5), dhoti = cloth(DHOTIS, l.extra, l.fade);
  return {
    SKIN: skin, SKIN_FAR: shade(skin, 0.69), SKIN_SHADE: shade(skin, 0.7),
    DHOTI: dhoti, DHOTI_FAR: shade(dhoti, 0.66), DHOTI_SHADE: shade(dhoti, 0.71),
    VEST: vest, VEST_SHADE: shade(vest, 0.68), TURBAN: turban, TURBAN_SHADE: shade(turban, 0.63),
  };
}

export class Padati extends Enemy {
  private gait = new Gait();
  private plant = new Plant();
  private pose: Pose = IDLE;
  protected joints: Joints = solve(IDLE);
  private from: Pose = IDLE;
  private blend = 99;
  private blendLen = 7;
  private key = '';
  protected clock = Math.floor(Math.random() * 200);
  private drawnFacing = 1;
  protected lead = true;
  protected blow: BlowName = 'swing';
  protected cd = Math.round(rand(30, 60));
  /** trails behind him when he moves: the turban's loose end */
  protected lag = 0;

  private far = new RimLayer(0.6);
  private body = new RimLayer(0.6);
  private front = new RimLayer(0.6);
  protected dress: ReturnType<typeof dress>;

  constructor(x: number, y: number, seed?: number) {
    super(x, y, 16, 46, 30);
    this.name = 'Padati';
    this.killName = 'padati';
    this.looks = rollLooks(seed);
    this.dress = dress(this.looks);
    this.swordHits = 2;
    this.poiseMax = 1;        // every hit tells
    this.kbResist = 0.35;
    this.postureMax = 40;
    this.postureRegen = 20;
    this.deflectStagger = 0;  // (a deflect breaks him outright, see onParried)
    this.guardStates = [];
    this.chakraDrop = 10;
    this.stalkable = true;
    this.markLift = 8 + (this.looks.tall - 1) * 46;
  }

  /** A side's colours, over his own. */
  wear(vest: string, turban: string, dhoti: string) {
    const f = 0.9 + this.looks!.fade * 0.2;
    Object.assign(this.dress, { VEST: shade(vest, f), VEST_SHADE: shade(vest, 0.66 * f), TURBAN: shade(turban, f), TURBAN_SHADE: shade(turban, 0.66 * f), DHOTI: shade(dhoti, f), DHOTI_FAR: shade(dhoti, 0.66 * f), DHOTI_SHADE: shade(dhoti, 0.72 * f) });
    return this;
  }
  recoverState() { return 'stance'; }

  /** Frames until the blow he has begun lands; -1 when there is none coming. */
  get toHit() { return this.state === 'blow' && !this.dead ? Math.max(-1, BLOWS[this.blow].hit - this.t) : -1; }

  /** One perfect deflect is enough: the axe is thrown wide and he is wide open. */
  onParried(w: World, _hb?: Hitbox) { this.addPosture(w, this.postureMax); }

  onPoiseBreak(_w: World) { if (this.state !== 'broken' && this.state !== 'down') this.setState('flinch'); }

  thrownDown(w: World) { this.onSwept(w); }
  onSwept(w: World) {
    if (this.state === 'broken' || this.state === 'down') return;
    this.setState('down');
    this.vx = -this.facing * 30;
    w.particles.dust(this.cx, this.feetY, 6);
    sfx.play('cloth');
  }

  update(w: World) {
    super.update(w);
    this.animate();
  }

  think(w: World) {
    const adx = this.distX(w);
    switch (this.state) {
      case 'idle':
        this.patrol(38, 46);
        if (this.notices(w, 230, 110)) { this.cd = Math.round(rand(34, 60)); this.setState('stance'); }
        break;
      case 'stance': {
        this.facePlayer(w);
        if (w.player.state === 'dead') { this.vx = 0; if (this.t > 90) this.setState('idle'); break; }
        // he comes on to axe's length; if someone else is striking he waits his turn a little further off
        const busy = this.waits(w), want = busy ? 100 : 66;
        if (adx > want + 12) this.vx = this.facing * (adx > 170 ? 104 : 66);
        else if (adx < want - 30) this.vx = -this.facing * 40;
        else this.vx = 0;
        // and they do not stand in one another
        for (const e of w.enemies) {
          if (e === this || e.dead || e.passive || Math.abs(e.cx - this.cx) > 30) continue;
          this.vx += (Math.sign(this.cx - e.cx) || (w.enemies.indexOf(this) % 2 ? 1 : -1)) * 46;
        }
        if (this.cd > 0) this.cd--;
        else if (!this.still && !busy && adx < 100 && this.distY(w) < 70 && this.grounded) {
          this.blow = Math.random() < 0.5 ? 'chop' : 'swing';
          this.lead = this.joints.anF.x >= this.joints.anB.x;
          this.newAttack();
          this.setState('blow');
        }
        break;
      }
      case 'blow': this.strike(w); break;
      case 'flinch':
        if (this.t >= 22) { this.cd = Math.max(this.cd, 24); this.setState('stance'); }
        break;
      case 'stagger':
        if (this.t >= this.staggerFrames) { this.cd = 24; this.setState('stance'); }
        break;
      case 'down':
        if (this.t === 9) { sfx.play('land', 0.7); w.particles.dust(this.cx - this.facing * 14, this.feetY, 7); }
        if (this.t >= DOWN.up) { this.cd = 30; this.setState('stance'); }
        break;
    }
  }

  private strike(w: World) {
    const b = BLOWS[this.blow], t = this.t, still = b.hit - STEP;
    this.vx = 0;
    if (t < still) this.facePlayer(w);
    // the step carries him into reach, no further
    const gap = this.distX(w) - 40;
    if (t >= still + 3 && t <= b.hit - STAMP && (w.player.cx - this.cx) * this.facing > 0) this.vx = this.facing * clamp(gap * 9, 0, 250);
    if (t === still + 1) sfx.play('cloth', 0.7);
    if (t === b.hit - STAMP) { sfx.play('land', 0.55); w.particles.dust(this.cx + this.facing * 16, this.feetY, 3, -this.facing); }
    if (t === b.hit - 2) sfx.play(b.heavy ? 'swishHeavy' : 'swish', 0.8);
    if (t === b.hit && b.arc) {
      const [a0, a1] = this.facing > 0 ? b.arc : [Math.PI - b.arc[0], Math.PI - b.arc[1]];
      w.fx.push(new SlashArc(this.cx + this.facing * 10, this.feetY - 26, 31, a0, a1, b.heavy ? 6 : 5, 0.15, '#efe2c4'));
    }
    if (t >= b.hit && t < b.hit + 4) {
      this.emit(w, b.box.ox, b.box.oy, b.box.w, b.box.h, { damage: b.dmg, kbx: this.facing * (b.heavy ? 210 : 170), hitstop: 5, kind: 'slash', shake: b.heavy ? 0.2 : 0.14 });
    }
    if (b.heavy && t === b.hit + 3) { sfx.play('land', 0.8); w.particles.dust(this.cx + this.facing * 34, this.feetY, 5); }
    if (t >= b.end) { this.cd = Math.round(rand(40, 90)); this.setState('stance'); }
  }

  /** how he stands in a state only his kind has */
  protected own(_s: string): Pose | null { return null; }
  // ───────────────────────────────────────────── moving
  private animate() {
    this.clock++;
    const s = this.dead ? 'dead' : this.mien, sl = !this.dead && this.slain?.kill.foe ? this.slain : null, held = !this.dead && (this.seized > 0 || !!this.slain);
    const afoot = !held && (s === 'stance' || s === 'idle');
    const key = sl ? 'slain' : held ? 'held' : s === 'blow' ? `blow:${this.blow}` : afoot ? 'afoot' : s;
    if (key !== this.key) {
      this.key = key;
      this.from = this.pose;
      this.blend = 0;
      this.blendLen = sl ? 7 : this.fell && s === 'dead' ? 20 : s === 'flinch' || s === 'stagger' ? 4 : s === 'down' ? 9 : s === 'dead' ? 16 : s === 'broken' ? 10 : afoot ? 12 : 6;
    }
    let target: Pose;
    if (afoot) {
      target = this.gait.update({
        cx: this.cx, vx: (this.x - this.px) / DT, facing: this.facing, dt: DT, time: this.clock / 60,
        ready: s === 'stance' ? 1 : 0, sneaking: false, crouching: false, free: s === 'idle' ? 1 : 0,
      }, this.joints);
      const br = Math.sin(this.clock * 0.05) * 0.03;
      if (s === 'stance') Object.assign(target, READY, { armF: 0.55 + br, sword: -0.95 + br, lean: target.lean, chest: target.chest, head: target.head, fore: 0 });
      else Object.assign(target, { armF: 0.42, elbF: 2.1 + br, sword: -2.85 + br * 0.6, edge: -1, two: 0, fore: 0, twist: -0.45 }); // on his rounds: the axe over his shoulder
      if (this.dazed > 0) choke(target, this.clock);
    } else {
      this.gait.release();
      target = sl ? drawing(sl.kill.foe!, sl.t, this.lead) : held ? drawing([SEIZED], 0, this.lead)
        : s === 'blow' ? drawing(BLOWS[this.blow].keys, this.t, this.lead)
        : s === 'down' ? this.onTheGround() : s === 'dead' ? (this.fell ? FALLEN[this.fell] : FLAT)
        : s === 'broken' ? drawing([BROKEN], 0, this.lead) : this.own(s) ?? drawing([REEL], 0, this.lead);
    }
    this.blend++;
    const k = clamp(this.blend / this.blendLen, 0, 1);
    const out = k < 1 ? mixPose(this.from, target, s === 'down' || s === 'dead' ? k * k : easeInOut(k)) : { ...target };
    if (s === 'broken') out.chest += 0.04 * Math.sin(this.clock * 0.16); // fighting for breath
    out.ground = false; out.roll = 1;
    if (afoot) this.gait.resolve(out);
    // the back foot stays where it stood and pushes; the front one is the signal, so it is left exactly as drawn
    if (s === 'blow' && !held) this.plant.update(out, this.joints, this.cx, this.facing, this.px + this.w / 2, this.drawnFacing, { free: this.lead ? 0 : 1 });
    else this.plant.release();
    this.lag = lerp(this.lag, clamp(((this.x - this.px) * this.facing) / DT / 120, -1, 1), 0.12);
    this.drawnFacing = this.facing;
    this.pose = out;
    this.joints = solve(out);
  }

  /** Swept: flat on his back, then a knee, then his feet. */
  private onTheGround(): Pose {
    const t = this.t;
    if (t < DOWN.lie) return FLAT;
    const knee = drawing([RISE], 0, this.lead);
    if (t < DOWN.knee) return mixPose(FLAT, knee, easeInOut((t - DOWN.lie) / (DOWN.knee - DOWN.lie)));
    return mixPose(knee, drawing([READY_KEY], 0, this.lead), easeInOut(clamp((t - DOWN.knee) / (DOWN.up - DOWN.knee), 0, 1)));
  }

  // ───────────────────────────────────────────── drawing
  drawBody(ctx: CanvasRenderingContext2D, fx: number, fy: number, c: Col) {
    const j = this.joints, ps = this.pose, L = this.looks!;
    const { SKIN, SKIN_FAR, DHOTI, DHOTI_FAR, DHOTI_SHADE, VEST, VEST_SHADE, TURBAN_SHADE } = this.dress;
    const probe = c('#123456'), flat = probe === '#123456' ? null : probe;
    const local = (g: CanvasRenderingContext2D, fn: () => void) => {
      g.save();
      g.translate(fx, fy);
      g.scale(this.facing, 1);
      fn();
      g.restore();
    };
    const bx = fx - 70, by = fy - 82, bw = 140, bh = 96, rim = '#f0d3a0', B = 1.02;
    const cuff = (g: CanvasRenderingContext2D, col: string, el: Vec, ha: Vec) => fillWith(g, col, () => capsule(g, mid(el, ha, 0.4), mid(el, ha, 0.85), 1.9, 1.5));
    const shoulder = (g: CanvasRenderingContext2D, col: string, sh: Vec, el: Vec) => fillWith(g, col, () => { circle(g, sh.x, sh.y, 2.8); capsule(g, sh, mid(sh, el, 0.32), 2.7, 2.4); });

    // on his rounds the axe lies behind his neck; in his hands it is in front of him
    const slung = this.state === 'idle' && !this.dead;

    this.far.draw(ctx, bx, by, bw, bh, (g, tone) => local(g, () => {
      leg(g, tone, DHOTI_FAR, SKIN_FAR, j.hpB, j.knB, j.anB, j.toeB, j.tdB, B);
      arm(g, j.shB, j.elB, j.haB, tone(SKIN_FAR), B);
      shoulder(g, tone(VEST_SHADE), j.shB, j.elB);
      cuff(g, tone(LEATHER), j.elB, j.haB);
      if (ps.two < 0.5) fillWith(g, tone(SKIN_FAR), () => circle(g, j.haB.x, j.haB.y, 1.4));
    }), flat, rim, 0.28, null);
    if (slung) local(ctx, () => this.axe(ctx, j, ps.edge, flat));

    const { hip, spine, chest, neck, fLow, fUp, uLow, uUp } = j;
    // the vest's skirt hangs to mid-thigh and follows the leg
    const th = norm(vsub(j.knF, j.hpF)), hang = norm({ x: th.x * 0.5 - uLow.x * 0.5, y: th.y * 0.5 - uLow.y * 0.5 }), side = { x: -hang.y, y: hang.x };
    const a = P(hip, fLow, 3.3, uLow, 2.0), b = P(hip, fLow, -3.4, uLow, 2.0);
    const skirt = [a, vadd(vadd(a, vmul(hang, 8.4)), vmul(side, -1.0)), vadd(vadd(b, vmul(hang, 8.6)), vmul(side, 0.9)), b];
    this.body.draw(ctx, bx, by, bw, bh, (g, tone) => local(g, () => {
      leg(g, tone, DHOTI, SKIN, j.hpF, j.knF, j.anF, j.toeF, j.tdF, B);
      torsoVeer(g, j, tone(VEST));
      polyFill(g, skirt, tone(VEST));
      this.head(g, j, tone, false);
    }), flat, rim, 0.44, 'rgba(60,60,100,0.22)');
    if (!flat) local(ctx, () => {
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      line(ctx, [vadd(j.hpF, vmul(th, 8)), vadd(j.knF, vmul(th, -0.6))], DHOTI_SHADE, 0.55);
      // quilting: rows of stitches down the vest
      for (const x of [-2.2, -0.5, 1.3]) line(ctx, [P(chest, fUp, x, uUp, -0.6), P(spine, fLow, x * 0.8, uLow, 0.2), P(hip, fLow, x * 0.9, uLow, 3.2)], VEST_SHADE, 0.45);
      for (const k of [0.3, 0.65]) line(ctx, [mid(skirt[0], skirt[3], k), mid(skirt[1], skirt[2], k)], VEST_SHADE, 0.45);
      line(ctx, [skirt[1], skirt[2]], TURBAN_SHADE, 0.9);
      // a strap from the shoulder to the hip with an iron disc on it, a leather belt
      line(ctx, [P(neck, fUp, -1.6, uUp, 0.2), P(chest, fUp, 1.0, uUp, -2.6), P(hip, fLow, 2.8, uLow, 2.8)], LEATHER, 1.5);
      const disc = P(chest, fUp, 1.3, uUp, -2.9);
      fillWith(ctx, IRON, () => circle(ctx, disc.x, disc.y, 1.5)); fillWith(ctx, IRON_HI, () => circle(ctx, disc.x - 0.3, disc.y - 0.35, 0.6));
      line(ctx, [P(hip, fLow, -3.2, uLow, 2.2), P(hip, fLow, 3.2, uLow, 2.0)], LEATHER, 2.1);
      const buckle = P(hip, fLow, 2.0, uLow, 2.1);
      fillWith(ctx, GOLD_DARK, () => circle(ctx, buckle.x, buckle.y, 1.0));
      if (L.trinkets.includes('beads')) beads(ctx, [P(neck, fUp, -1.4, uUp, 0.4), P(chest, fUp, 2.2, uUp, -1.4), P(neck, fUp, 2.6, uUp, 0.2)], ['#c2452d', '#e0c48a', '#2a1c14']);
      this.head(ctx, j, (k) => k, true);
    });

    if (!slung) local(ctx, () => this.axe(ctx, j, ps.edge, flat));
    this.front.draw(ctx, bx, by, bw, bh, (g, tone) => local(g, () => {
      if (ps.two > 0.5) fillWith(g, tone(SKIN_FAR), () => circle(g, j.haB.x, j.haB.y, 1.45));
      arm(g, j.shF, j.elF, j.haF, tone(SKIN), B);
      shoulder(g, tone(VEST), j.shF, j.elF);
      cuff(g, tone(LEATHER), j.elF, j.haF);
      fillWith(g, tone(SKIN), () => circle(g, j.haF.x, j.haF.y, 1.55));
    }), flat, rim, 0.4, null);
    if (!flat) local(ctx, () => {
      ctx.lineCap = 'round'; band(ctx, j.elF, j.haF, 0.46, 1.8, GOLD_DARK, 0.6); band(ctx, j.elF, j.haF, 0.8, 1.6, GOLD_DARK, 0.6);
      if (L.trinkets.includes('armband')) band(ctx, j.shF, j.elF, 0.7, 2.3, GOLD_DARK, 0.9);
      if (L.trinkets.includes('thread')) band(ctx, j.elF, j.haF, 0.95, 1.5, '#b3261e', 0.45);
    });
  }

  /** A broad face with a full moustache and a short beard, under a big wound turban with a loose end. */
  protected head(g: CanvasRenderingContext2D, j: Joints, tone: (c: string) => string, detail: boolean) {
    const { SKIN, SKIN_SHADE, TURBAN, TURBAN_SHADE } = this.dress, L = this.looks!;
    if (!detail) fillWith(g, tone(SKIN_SHADE), () => capsule(g, vadd(j.neck, vmul(j.uUp, -1.2)), vadd(j.head, vmul(j.uUp, -0.6)), 2.1, 1.9));
    g.save();
    g.translate(j.head.x, j.head.y);
    g.rotate(j.headRot);
    g.translate(0, -1.5);
    if (!detail) {
      const sw = this.lag * 1.6, wave = Math.sin(this.clock * 0.07) * 0.5;
      fillWith(g, tone(TURBAN_SHADE), () => smoothClosed(g, [ // the loose end down his back
        { x: -2.6, y: -3.2 }, { x: -4.6, y: -2.6 }, { x: -5.6 - sw, y: 1.6 }, { x: -6.0 - sw * 1.8 + wave, y: 6.4 }, { x: -3.6 - sw * 1.6 + wave, y: 6.8 }, { x: -3.4 - sw * 0.6, y: 1.6 },
      ], 0.8));
      fillWith(g, tone(SKIN), () => smoothClosed(g, [
        { x: 2.0, y: -3.2 }, { x: 3.4, y: -1.6 }, { x: 3.3, y: -0.6 }, { x: 4.4, y: 0.9 }, { x: 3.4, y: 1.5 }, { x: 3.2, y: 3.0 }, { x: 1.6, y: 3.9 },
        { x: -0.6, y: 2.8 }, { x: -2.5, y: 0.9 }, { x: -2.6, y: -2.4 },
      ], 0.8));
      beardShape(g, L, tone(HAIR));
      fillWith(g, tone(TURBAN), () => smoothClosed(g, [
        { x: 3.8, y: -1.8 }, { x: 4.5, y: -3.6 }, { x: 3.4, y: -5.9 }, { x: 0.5, y: -7.2 }, { x: -2.8, y: -6.6 }, { x: -4.8, y: -4.4 }, { x: -4.5, y: -2.0 }, { x: -2.4, y: -1.0 }, { x: 0.8, y: -1.5 },
      ], 0.9));
      g.restore();
      return;
    }
    g.lineCap = 'round';
    // the windings
    line(g, [{ x: 3.9, y: -2.6 }, { x: 0.6, y: -3.6 }, { x: -3.6, y: -2.2 }], TURBAN_SHADE, 0.6);
    line(g, [{ x: 4.0, y: -4.4 }, { x: 0.8, y: -5.0 }, { x: -4.4, y: -3.8 }], TURBAN_SHADE, 0.55);
    line(g, [{ x: 2.4, y: -6.2 }, { x: -0.6, y: -6.1 }, { x: -3.6, y: -5.4 }], TURBAN_SHADE, 0.5);
    // his own moustache and marks, a heavy brow, the eye
    faceDetails(g, L, HAIR, SKIN, GOLD_DARK);
    line(g, [{ x: 1.3, y: -1.35 }, { x: 2.5, y: -1.3 }, { x: 3.4, y: -0.9 }], HAIR, 0.65);
    if (this.state === 'broken' || this.state === 'down' || this.seized > 0) line(g, [{ x: 1.9, y: -0.3 }, { x: 3.0, y: -0.1 }], HAIR, 0.5); // screwed shut
    else {
      fillWith(g, '#efe4cf', () => ellipse(g, 2.5, -0.3, 0.85, 0.5, 0.1));
      fillWith(g, HAIR, () => circle(g, 2.8, -0.28, 0.42));
    }
    g.restore();
  }

  /** The axe: a long wooden haft, iron-shod, and a broad curved blade that leads the swing. */
  protected axe(g: CanvasRenderingContext2D, j: Joints, edge: number, flat: string | null) {
    const v = vsub(j.swordTip, j.swordBase), L = Math.hypot(v.x, v.y) || 1, d = { x: v.x / L, y: v.y / L }, s = L / 29;
    const e = clamp(edge, -1, 1), n = { x: -d.y * e, y: d.x * e }; // the edge side; narrows as the head is turned
    const at = (l: number, w: number): Vec => vadd(vadd(j.swordBase, vmul(d, l * s)), vmul(n, w));
    const col = (c: string) => flat ?? c;
    fillWith(g, col(HAFT), () => capsule(g, j.pommel, at(24.5, 0), 0.95, 0.85));
    fillWith(g, col(LEATHER), () => capsule(g, mid(j.pommel, j.swordBase, 0.15), at(0.5, 0), 1.15, 1.15));
    fillWith(g, col(GOLD_DARK), () => circle(g, j.pommel.x, j.pommel.y, 1.35));
    // the head: a beard below, a horn above
    g.fillStyle = col(IRON);
    const head = () => {
      const p = [at(18.2, 0.4), at(16.6, 3.2), at(13.8, 6.6), at(19.6, 8.4), at(26.4, 6.2), at(23.4, 3.0), at(22.8, 0.4)];
      g.beginPath();
      g.moveTo(p[0].x, p[0].y);
      g.quadraticCurveTo(p[1].x, p[1].y, p[2].x, p[2].y);
      g.quadraticCurveTo(p[3].x, p[3].y, p[4].x, p[4].y);
      g.quadraticCurveTo(p[5].x, p[5].y, p[6].x, p[6].y);
      g.closePath(); g.fill();
    };
    head();
    fillWith(g, col(IRON), () => capsule(g, at(20.5, 0), at(20.5, -2.6), 1.25, 0.8)); // the poll behind
    if (flat) return;
    // the honed edge catches the light
    g.lineCap = 'round'; g.strokeStyle = IRON_HI; g.lineWidth = 0.9;
    const p0 = at(14.3, 6.5), p1 = at(19.6, 8.0), p2 = at(26.0, 6.1);
    g.beginPath(); g.moveTo(p0.x, p0.y); g.quadraticCurveTo(p1.x, p1.y, p2.x, p2.y); g.stroke();
    line(g, [at(19.3, 0.9), at(22.0, 0.9)], '#5c5b5a', 1.2); // where it is wedged on
  }
}
