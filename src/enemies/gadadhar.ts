import { Vec, clamp, easeInOut, easeOutCubic, lerp, rand, vadd, vmul, vsub } from '../core/math';
import { FALLEN } from '../combat/kills';
import { sfx } from '../core/audio';
import type { Hitbox } from '../combat/hitbox';
import { CustomFx, SlashArc } from '../render/fx';
import { Gait, Plant } from '../character/gait';
import { capsule, circle, ellipse, smoothClosed } from '../character/shapes';
import { IDLE, Joints, Pose, mixPose, solve } from '../character/skeleton';
import { GOLD_DARK, GOLD_TRIM, P, RimLayer, fillWith, footShape, line, mid, norm, polyFill } from '../character/warrior';
import { Col, DT, Enemy, HitResult } from './enemy';
import { Blow, Key, STAMP, STEP, drawing, choke } from './keyed';
import type { World } from '../world';

/**
 * Gadadhar, the mace-bearer: a mountain of a wrestler in a tiger's pelt, with an iron gada as big as his head.
 *
 * Everything about him is weight. His blows are the slowest in the game and the hardest:
 *   - a sword does not stop him once he has begun, so do not trade with him;
 *   - iron is hard to block: one blow can be held, two in a row break your guard;
 *   - a deflect throws the mace back over his shoulder and leaves him open, and three of them break his stance;
 *   - after a miss the mace has to be dragged out of the ground, and that is the time to hit him.
 * As with every foe here, his front foot lifts STEP frames before the blow lands, however long he has held it.
 */
const SCALE = 1.25;
const REST: Partial<Pose> = { lean: 0.02, chest: 0.02, head: 0.02, armF: 0.5, elbF: 2.02, sword: -2.78, edge: -1, armB: 0.2, elbB: 0.45, twist: -0.45, eye: 1 };
const HIGH: Partial<Pose> = { lean: -0.16, chest: -0.16, head: 0.14, armF: 2.95, elbF: 0.72, sword: -2.3, edge: 1, two: 1, twist: -0.35, eye: 1 };
const BACK: Partial<Pose> = { lean: 0.06, chest: 0.02, head: 0.0, armF: -0.95, elbF: 0.42, sword: 2.96, edge: -1, armB: 0.95, elbB: 1.0, twist: -1.25, eye: 1 };
const LOW: Partial<Pose> = { lean: 0.42, chest: 0.16, head: -0.26, armF: -0.75, elbF: 0.22, sword: 2.72, edge: -1, armB: 0.55, elbB: 0.6, twist: -1.15, eye: 1 };

const BLOWS: Record<'smash' | 'swing' | 'heave', Blow> = {
  // heaved up over his head with both hands, held there, and brought down like a tree
  smash: {
    hit: 72, next: 999, end: 146, dmg: 34, heavy: true, box: { ox: -2, oy: -66, w: 72, h: 66 }, arc: [-2.3, 0.85],
    keys: [
      { t: 0, p: REST, hip: 18.6, f: [8, 0], b: [-9, 0] },
      { t: 12, p: { lean: 0.2, chest: 0.1, head: -0.08, armF: 0.75, elbF: 1.75, sword: -2.1, edge: 1, two: 1, twist: -0.5, eye: 1 }, hip: 16.2, hx: 0.6, f: [8, 0], b: [-9, 0], ease: easeInOut },
      { t: 38, p: HIGH, hip: 20.2, hx: -1.6, f: [7.5, 0], b: [-9, 0], ease: easeInOut },
      { t: 52, p: { ...HIGH, sword: -2.52, lean: -0.22, head: 0.18 }, hip: 19.8, hx: -2.4, f: [7.5, 0], b: [-9, 0], ease: easeInOut },
      { t: 62, p: { ...HIGH, sword: -2.62, lean: -0.24, head: 0.18 }, hip: 20.6, hx: -0.8, f: [13, 8], b: [-9, 0], ease: easeInOut },
      { t: 67, p: { ...HIGH, lean: 0.02, chest: 0.0, armF: 2.8, sword: -2.35 }, hip: 18, hx: 4, f: [17, 0], b: [-8, 0], ease: easeInOut },
      { t: 72, p: { lean: 0.6, chest: 0.22, head: -0.32, armF: 1.35, elbF: 0.06, sword: 0.06, edge: 1, two: 1, twist: 0.3, eye: 1 }, hip: 14.8, hx: 6.4, f: [17, 0], b: [-7.5, 0] },
      { t: 75, p: { lean: 0.8, chest: 0.3, head: -0.4, armF: 0.7, elbF: 0.08, sword: 0.16, edge: 1, two: 1, twist: 0.4, eye: 1 }, hip: 12.8, hx: 6.6, f: [17, 0], b: [-7.5, 0], ease: easeOutCubic },
      { t: 80, p: { lean: 0.74, chest: 0.28, head: -0.36, armF: 0.8, elbF: 0.12, sword: 0.04, edge: 1, two: 1, twist: 0.4, eye: 1 }, hip: 13.4, hx: 6.4, f: [17, 0], b: [-7.5, 0], ease: easeOutCubic },
      { t: 86, p: { lean: 0.8, chest: 0.3, head: -0.36, armF: 0.68, elbF: 0.1, sword: 0.17, edge: 1, two: 1, twist: 0.35, eye: 1 }, hip: 12.8, hx: 6.4, f: [17, 0], b: [-7.5, 0], ease: easeInOut },
      { t: 110, p: { lean: 0.76, chest: 0.3, head: -0.26, armF: 0.64, elbF: 0.14, sword: 0.17, edge: 1, two: 1, twist: 0.3, eye: 1 }, hip: 13.2, hx: 6, f: [17, 0], b: [-7.5, 0], ease: easeInOut },
      { t: 124, p: { lean: 0.3, chest: 0.12, head: -0.1, armF: 0.3, elbF: 0.5, sword: 0.5, edge: 1, two: 1, twist: -0.1, eye: 1 }, hip: 15, hx: 1, f: [14, 0], b: [-8, 0], ease: easeInOut },
      { t: 146, p: REST, hip: 18.6, hx: 1.5, f: [11, 0], b: [-7, 0], ease: easeInOut },
    ],
  },
  // swung round from behind his back in one hand, the whole body turning after it
  swing: {
    hit: 60, next: 999, end: 118, dmg: 28, heavy: true, box: { ox: -8, oy: -56, w: 74, h: 46 }, arc: [-2.6, 0.5],
    keys: [
      { t: 0, p: REST, hip: 18.6, f: [8, 0], b: [-9, 0] },
      { t: 12, p: { lean: 0.1, chest: 0.04, head: -0.04, armF: 0.3, elbF: 1.2, sword: -2.95, edge: -1, armB: 0.5, elbB: 0.8, twist: -0.8, eye: 1 }, hip: 17.4, hx: 0, f: [8, 0], b: [-9, 0], ease: easeInOut },
      { t: 30, p: BACK, hip: 16.4, hx: -2, f: [8.5, 0], b: [-9.5, 0], ease: easeInOut },
      { t: 40, p: { ...BACK, armF: -1.05, sword: 3.06 }, hip: 16, hx: -2.6, f: [8.5, 0], b: [-9.5, 0], ease: easeInOut },
      { t: 50, p: { ...BACK, armF: -1.1, sword: 3.12, lean: 0.0 }, hip: 17.4, hx: -1, f: [14, 6], b: [-9.5, 0], ease: easeInOut },
      { t: 55, p: { lean: 0.22, chest: 0.06, head: -0.1, armF: -0.2, elbF: 0.4, sword: 1.7, edge: 1, fore: 0.97, armB: 0.3, elbB: 0.6, twist: -0.6, eye: 1 }, hip: 16, hx: 3.6, f: [17, 0], b: [-8, 0], ease: easeInOut },
      { t: 60, p: { lean: 0.4, chest: 0.12, head: -0.22, armF: 1.45, elbF: 0.06, sword: -0.02, edge: 1, armB: -0.7, elbB: 0.4, twist: 0.8, eye: 1 }, hip: 15.4, hx: 5.4, f: [17, 0], b: [-8, 0] },
      { t: 66, p: { lean: 0.34, chest: 0.08, head: -0.1, armF: 2.1, elbF: 0.5, sword: -0.9, edge: 1, armB: -1.0, elbB: 0.4, twist: 1.25, eye: 1 }, hip: 15.8, hx: 5.6, f: [17, 0], b: [-7.5, 0], ease: easeOutCubic },
      { t: 76, p: { lean: 0.24, chest: 0.04, head: -0.04, armF: 2.3, elbF: 1.0, sword: -1.6, edge: 1, armB: -0.8, elbB: 0.5, twist: 1.1, eye: 1 }, hip: 16.2, hx: 5.6, f: [17, 0], b: [-7, 0], ease: easeInOut },
      { t: 94, p: { lean: 0.26, chest: 0.06, head: -0.06, armF: 2.0, elbF: 1.2, sword: -1.7, edge: 1, armB: -0.5, elbB: 0.5, twist: 0.8, eye: 1 }, hip: 16, hx: 5, f: [17, 0], b: [-7, 0], ease: easeInOut },
      { t: 118, p: REST, hip: 18.6, hx: 2, f: [11.5, 0], b: [-7, 0], ease: easeInOut },
    ],
  },
  // let fall behind him until it drags in the dirt, then up from under, off the ground and over his shoulder
  heave: {
    hit: 58, next: 80, end: 112, dmg: 26, heavy: true, box: { ox: -4, oy: -62, w: 70, h: 60 }, arc: [1.5, -1.5],
    keys: [
      { t: 0, p: REST, hip: 18.6, f: [8, 0], b: [-9, 0] },
      { t: 14, p: { lean: 0.22, chest: 0.08, head: -0.12, armF: -0.1, elbF: 1.0, sword: -3.1, edge: -1, armB: 0.4, elbB: 0.7, twist: -0.9, eye: 1 }, hip: 16.6, hx: 0, f: [8, 0], b: [-9, 0], ease: easeInOut },
      { t: 28, p: LOW, hip: 14.6, hx: -1.6, f: [9, 0], b: [-9.5, 0], ease: easeInOut },
      { t: 38, p: { ...LOW, lean: 0.46, sword: 2.7 }, hip: 14, hx: -2, f: [9, 0], b: [-9.5, 0], ease: easeInOut },
      { t: 48, p: { ...LOW, lean: 0.4, sword: 2.74 }, hip: 15.6, hx: -0.4, f: [14, 6], b: [-9.5, 0], ease: easeInOut },
      { t: 53, p: { lean: 0.4, chest: 0.14, head: -0.24, armF: -0.1, elbF: 0.3, sword: 1.5, edge: -1, fore: 0.94, armB: 0.1, elbB: 0.5, twist: -0.5, eye: 1 }, hip: 14.6, hx: 3.4, f: [17, 0], b: [-8, 0], ease: easeInOut },
      { t: 58, p: { lean: 0.2, chest: 0.0, head: -0.06, armF: 1.5, elbF: 0.15, sword: -0.25, edge: -1, two: 0.6, armB: 0.6, elbB: 0.5, twist: 0.7, eye: 1 }, hip: 16.8, hx: 5, f: [17, 0], b: [-8, 0] },
      { t: 64, p: { lean: -0.1, chest: -0.12, head: 0.1, armF: 2.65, elbF: 0.4, sword: -1.5, edge: -1, two: 1, twist: 0.5, eye: 1 }, hip: 19, hx: 3.6, f: [16, 0], b: [-8, 0], ease: easeOutCubic },
      { t: 78, p: { lean: -0.12, chest: -0.12, head: 0.12, armF: 2.8, elbF: 0.6, sword: -1.95, edge: -1, two: 1, twist: 0.1, eye: 1 }, hip: 18.8, hx: 2, f: [15, 0], b: [-8, 0], ease: easeInOut },
      { t: 112, p: REST, hip: 18.6, hx: 1.6, f: [11, 0], b: [-7, 0], ease: easeInOut },
    ],
  },
};
type BlowName = keyof typeof BLOWS;
const STRINGS: { blows: BlowName[]; near: number; far: number }[] = [
  { blows: ['smash'], near: 1.4, far: 1.4 },
  { blows: ['swing'], near: 1.2, far: 0.9 },
  { blows: ['heave', 'smash'], near: 1.1, far: 0.5 },
];

/** the mace thrown back over his shoulder, dragging him after it */
const REEL: Key = { t: 0, p: { lean: -0.34, chest: -0.16, head: 0.26, armF: 2.6, elbF: 0.9, sword: -2.5, edge: 1, armB: -0.9, elbB: 0.6, twist: -0.6, eye: 3 }, hip: 17.4, hx: -3.4, f: [7, 0], b: [-13, 0] };
/** down on his haunches, holding himself up on the mace */
const BROKEN: Key = { t: 0, p: { lean: 0.62, chest: 0.22, head: 0.16, armF: 0.95, elbF: 0.35, sword: 0.5, edge: 1, armB: 0.45, elbB: 0.3, twist: 0.1, eye: 3 }, hip: 10.6, hx: -0.5, f: [9, 0], b: [-9, 0] };
const SEIZED: Key = { t: 0, p: { lean: -0.12, chest: -0.1, head: 0.3, armF: 0.1, elbF: 0.2, sword: 1.2, fore: 0.6, armB: 1.4, elbB: 1.6, twist: -0.2, eye: 3 }, hip: 18.2, hx: 0, f: [6, 0], b: [-7, 0] };
/** dead: over on his face */
const FELLED: Key = { t: 0, p: { lean: 1.15, chest: 0.35, head: 0.1, armF: 0.9, elbF: 0.3, sword: -0.02, edge: 1, armB: 0.3, elbB: 0.3, twist: 0.1, eye: 3 }, hip: 9, hx: 0, f: [8, 0], b: [-10, 0] };

const SKIN = '#85573b', SKIN_FAR = '#573826', SKIN_SHADE = '#5f3c28', SKIN_LIT = '#a87450';
const CLOTH = '#5a2230', CLOTH_FAR = '#3a1620';
const PELT = '#c9832f', PELT_SHADE = '#8d5520', STRIPE = '#2e1a10', PELT_PALE = '#e9d2a4';
const IRON = '#4e4b54', IRON_DARK = '#2f2d34', IRON_HI = '#b9b6bf', HAIR = '#17110f';

export class Gadadhar extends Enemy {
  protected gait = new Gait();
  /** his blows, and the strings he makes of them */
  protected book: Record<string, Blow> = BLOWS;
  protected strings: { blows: string[]; near: number; far: number }[] = STRINGS;
  protected plant = new Plant();
  protected pose: Pose = IDLE;
  protected joints: Joints = solve(IDLE);
  perches() { return this.shoulders(this.joints, this.killScale); }
  protected from: Pose = IDLE;
  protected blend = 99;
  protected blendLen = 7;
  protected key = '';
  protected clock = Math.floor(Math.random() * 200);
  protected drawnFacing = 1;
  protected lead = true;

  protected string: string[] = [];
  protected idx = 0;
  /** extra frames he holds the mace drawn back before the foot lifts */
  protected hold = 0;
  /** off the ground of his own accord: no foot is planted */
  protected aloft = false;
  protected cloths = [CLOTH, CLOTH_FAR];
  protected cd = 50;
  protected last = -1;
  protected jolt = 0;

  protected far = new RimLayer(0.6);
  protected body = new RimLayer(0.6);
  protected front = new RimLayer(0.6);

  constructor(x: number, y: number) {
    super(x, y, 30, 58, 120);
    this.name = 'Gadadhar';
    this.killName = 'gadadhar';
    this.killScale = SCALE;
    this.swordHits = 7;
    this.poiseMax = 99999;      // a sword does not stop him
    this.kbResist = 0.88;
    this.postureMax = 75;
    this.postureRegen = 4;
    this.deflectStagger = 52;
    this.guardStates = [];
    this.chakraDrop = 30;
    this.stalkable = true;
    this.markLift = 12;
  }

  recoverState() { return 'stance'; }

  onParried(w: World, hb?: Hitbox) {
    super.onParried(w, hb);
    this.jolt = 1;
    w.camera.addTrauma(0.15);
  }

  receiveHit(hb: Hitbox, w: World): HitResult {
    const res = super.receiveHit(hb, w);
    if (res === 'hit' && !this.dead) {
      this.jolt = Math.max(this.jolt, 0.45);
      if (hb.kind === 'proj' && hb.damage >= 40 && this.state !== 'broken') this.stagger(58); // only something as heavy as he is
    }
    return res;
  }

  // ───────────────────────────────────────────── deciding
  protected begin(w: World, blows: string[]) {
    this.string = blows;
    this.idx = 0;
    this.facePlayer(w);
    this.lead = this.joints.anF.x >= this.joints.anB.x;
    this.blow();
  }
  protected blow() {
    const name = this.string[this.idx];
    this.hold = name === 'smash' ? [0, 0, 14, 28][Math.floor(Math.random() * 4)] : Math.random() < 0.3 ? 12 : 0;
    this.newAttack();
    this.setState('blow');
  }
  protected get current(): Blow { return this.book[this.string[this.idx]] ?? BLOWS.swing; }
  /** Frames into the blow as it is drawn: the hold is spent just before the foot lifts. */
  protected timeline(t = this.t): number {
    const still = this.current.hit - STEP;
    return t <= still ? t : Math.max(still, t - this.hold);
  }
  protected choose(w: World): string[] {
    const far = this.distX(w) > 96;
    const opts = this.strings.map((s, i) => ({ i, weight: (far ? s.far : s.near) * (i === this.last ? 0.35 : 1) }));
    let r = Math.random() * opts.reduce((a, o) => a + o.weight, 0);
    for (const o of opts) if ((r -= o.weight) <= 0) { this.last = o.i; return this.strings[o.i].blows; }
    return this.strings[0].blows;
  }

  update(w: World) {
    super.update(w);
    this.animate(w);
  }

  /** his weapon under the hero's foot (after a stamp counter): how he is drawn, if he has a way of his own */
  protected under(): Pose | null { return null; }
  think(w: World) {
    const adx = this.distX(w);
    switch (this.state) {
      case 'idle':
        this.patrol(24, 40);
        if (this.notices(w, 250, 120)) { this.cd = 46; this.setState('stance'); }
        break;
      case 'stance': {
        // he comes on at a walk, whatever you do, and never backs away
        this.facePlayer(w);
        this.vx = 0;
        if (w.player.state === 'dead') { if (this.t > 90) this.setState('idle'); break; }
        const busy = this.waits(w), want = busy ? 110 : 74;
        if (adx > want) this.vx = this.facing * (adx > 200 ? 62 : 44);
        for (const e of w.enemies) if (e !== this && !e.dead && !e.passive && Math.abs(e.cx - this.cx) < 36) this.vx += (Math.sign(this.cx - e.cx) || 1) * 30;
        if (this.cd > 0) this.cd--;
        else if (!busy && adx < 112 && this.distY(w) < 90 && this.grounded) this.begin(w, this.choose(w));
        break;
      }
      case 'blow': this.strike(w); break;
      case 'flinch': this.setState('stance'); break;
      case 'stagger':
        if (this.t >= this.staggerFrames) { this.cd = 30; this.setState('stance'); }
        break;
    }
  }

  protected strike(w: World) {
    const name = this.string[this.idx], b = this.current, t = this.timeline(), still = b.hit - STEP, moved = t !== this.timeline(this.t - 1); // (false while he holds)
    this.vx = 0;
    if (t < still) this.facePlayer(w);
    const gap = this.distX(w) - 50; // the step carries him into reach, no further
    if (moved && t >= still + 3 && t <= b.hit - STAMP && (w.player.cx - this.cx) * this.facing > 0) this.vx = this.facing * clamp(gap * 8, 0, 300);
    if (moved && t === 10) sfx.play('cloth', 0.9);
    if (moved && name === 'heave' && t > 26 && t < still && t % 7 === 0) w.particles.dust(this.cx - this.facing * 40, this.feetY, 2, this.facing); // the mace dragging
    if (moved && t === still + 1) sfx.play('cloth', 0.9);
    if (moved && t === b.hit - STAMP) {
      sfx.play('land', 1);
      w.particles.dust(this.cx + this.facing * 20, this.feetY, 7, -this.facing);
      w.camera.addTrauma(0.14);
    }
    if (moved && t === b.hit - 3) sfx.play('swishHeavy', 1.2);
    if (moved && t === b.hit && b.arc) {
      const [a0, a1] = this.facing > 0 ? b.arc : [Math.PI - b.arc[0], Math.PI - b.arc[1]];
      w.fx.push(new SlashArc(this.cx + this.facing * 13, this.feetY - 34, 46, a0, a1, 14, 0.2, '#d9d2c4'));
    }
    if (t >= b.hit && t < b.hit + 4) {
      this.emit(w, b.box.ox, b.box.oy, b.box.w, b.box.h, { damage: b.dmg, kbx: this.facing * 330, kby: name === 'heave' ? -230 : -60, hitstop: 9, kind: 'heavy', shake: 0.42, crush: 1.6 });
      this.vx = this.facing * 26;
    }
    if (moved && name === 'smash' && t === b.hit + 3) this.quake(w);
    const more = this.idx < this.string.length - 1;
    if (more && t >= b.next) {
      if (this.distX(w) < 140 && w.player.state !== 'dead') { this.idx++; this.facePlayer(w); this.blow(); return; }
      this.string = this.string.slice(0, this.idx + 1);
    }
    if (t >= b.end) { this.cd = Math.round(rand(34, 74)); this.setState('stance'); }
  }

  /** The gada meets the ground: everything jumps, and the earth is cracked where it landed. */
  protected quake(w: World) {
    const x = this.cx + this.facing * 56, y = this.feetY;
    sfx.play('slam', 1);
    w.camera.addTrauma(0.5);
    w.time.stop(3);
    w.particles.dust(x, y, 12, this.facing); w.particles.dust(x, y, 8, -this.facing);
    w.particles.stones(x, y - 2, 14, '#4b4a38');
    const n = Array.from({ length: 9 }, (_, i) => ({ a: (i / 9) * Math.PI * 2 + rand(-0.25, 0.25), l: rand(16, 36), b: rand(-0.4, 0.4) }));
    w.fx.push(new CustomFx(2.6, (ctx, k) => {
      const open = Math.min(1, k * 16);
      ctx.save(); ctx.translate(x, y + 2); ctx.scale(1, 0.24);
      ctx.globalAlpha = (1 - k) * 0.75; ctx.strokeStyle = '#17150f'; ctx.lineCap = 'round';
      for (const c of n) for (const [f, wd] of [[1, 2.2], [0.55, 4]]) {
        ctx.lineWidth = wd; ctx.beginPath(); ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(c.a) * c.l * 0.5 * f * open, Math.sin(c.a) * c.l * 0.5 * f * open); ctx.lineTo(Math.cos(c.a + c.b) * c.l * f * open, Math.sin(c.a + c.b) * c.l * f * open); ctx.stroke();
      }
      ctx.fillStyle = '#17150f'; ctx.beginPath(); ctx.arc(0, 0, 8 * open, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }, false));
    w.fx.push(new CustomFx(0.34, (ctx, k) => { // a low wave of dust running out along the ground
      const r = 12 + 74 * easeOutCubic(k);
      ctx.save(); ctx.translate(x, y); ctx.scale(1, 0.2);
      ctx.globalAlpha = (1 - k) * 0.6; ctx.strokeStyle = '#e8dfc0'; ctx.lineWidth = 12 * (1 - k) + 1;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
    }));
  }

  // ───────────────────────────────────────────── moving
  protected animate(w: World) {
    this.clock++;
    this.jolt *= 0.86;
    const s = this.dead ? 'dead' : this.mien, sl = !this.dead && this.slain?.kill.foe ? this.slain : null, held = !this.dead && (this.seized > 0 || !!this.slain);
    const afoot = !held && (s === 'stance' || s === 'idle');
    const key = sl ? 'slain' : held ? 'held' : s === 'blow' ? `blow:${this.idx}:${this.string[this.idx]}` : afoot ? 'afoot' : s;
    if (key !== this.key) {
      this.key = key;
      this.from = this.pose;
      this.blend = 0;
      this.blendLen = sl ? 7 : this.fell && s === 'dead' ? 22 : s === 'stagger' ? 6 : s === 'broken' ? 20 : s === 'dead' ? 22 : afoot ? 16 : 12;
    }
    let target: Pose;
    if (afoot) {
      target = this.gait.update({
        cx: this.cx / this.killScale, vx: (this.x - this.px) / DT / this.killScale, facing: this.facing, dt: DT, time: (this.clock / 60) * 0.8,
        ready: s === 'stance' ? 0.9 : 0.5, sneaking: false, crouching: false, free: 1,
      }, this.joints);
      // the mace lies across his shoulder, and settles there with every step
      const br = Math.sin(this.clock * 0.04) * 0.03;
      Object.assign(target, { armF: 0.5 + br * 0.4, elbF: 2.02 + br, sword: -2.78 + br, edge: -1, two: 0, fore: 0, twist: target.twist * 0.6 - 0.2, lean: target.lean * 0.7 + 0.03 });
      if (this.dazed > 0) choke(target, this.clock);
      if (this.gait.landed && Math.abs(this.x - this.px) > 0.4) {
        this.jolt = Math.max(this.jolt, 0.16);
        if (this.distX(w) < 260) { sfx.play('step', 1.3); w.particles.dust(this.gait.landed.x * this.killScale, this.feetY, 1); }
      }
    } else {
      this.gait.release();
      target = sl ? drawing(sl.kill.foe!, sl.t, this.lead) : held ? drawing([SEIZED], 0, this.lead) : s === 'blow' ? drawing(this.current.keys, this.timeline(), this.lead)
        : s === 'dead' ? (this.fell ? FALLEN[this.fell] : drawing([FELLED], 0, this.lead)) : s === 'stagger' ? this.under() ?? drawing([REEL], 0, this.lead) : drawing([BROKEN], 0, this.lead);
    }
    this.blend++;
    const k = clamp(this.blend / this.blendLen, 0, 1);
    const out = k < 1 ? mixPose(this.from, target, s === 'dead' ? k * k : easeInOut(k)) : { ...target };
    if (s === 'broken') { out.chest += 0.05 * Math.sin(this.clock * 0.13); out.head += 0.04 * Math.sin(this.clock * 0.13 - 0.6); }
    if (s === 'blow' && this.timeline() === this.current.hit - STEP && this.t > this.timeline()) out.sword += Math.sin(this.clock * 1.3) * 0.012; // the strain of holding it up
    if (this.jolt > 0.02) { out.lean -= 0.1 * this.jolt; out.head += 0.1 * this.jolt; out.chest -= 0.06 * this.jolt; out.lift -= 1.2 * this.jolt; }
    out.ground = false; out.roll = 1;
    if (afoot) this.gait.resolve(out);
    if (s === 'blow' && !held && !this.aloft) this.plant.update(out, this.joints, this.cx / this.killScale, this.facing, (this.px + this.w / 2) / this.killScale, this.drawnFacing, { free: this.lead ? 0 : 1 });
    else this.plant.release();
    this.drawnFacing = this.facing;
    this.pose = out;
    this.joints = solve(out);
  }

  // ───────────────────────────────────────────── drawing
  /** armour over his body and on his near shoulder: a champion's (nothing here) */
  protected mail(_g: CanvasRenderingContext2D, _j: Joints, _tone: (c: string) => string, _detail: boolean) { /* bare */ }
  protected pauldron(_g: CanvasRenderingContext2D, _j: Joints, _tone: (c: string) => string, _detail: boolean) { /* bare */ }
  drawBody(ctx: CanvasRenderingContext2D, fx: number, fy: number, c: Col) {
    const j = this.joints, ps = this.pose;
    const probe = c('#123456'), flat = probe === '#123456' ? null : probe;
    const local = (g: CanvasRenderingContext2D, fn: () => void) => {
      g.save();
      g.translate(fx, fy);
      g.scale(this.facing * this.killScale, this.killScale);
      fn();
      g.restore();
    };
    const bx = fx - 90, by = fy - 104, bw = 180, bh = 120, rim = '#f4dca6';
    type T = (c: string) => string;
    const leg = (g: CanvasRenderingContext2D, tone: T, cloth: string, skin: string, hip: Vec, kn: Vec, an: Vec, toe: Vec, toes: number) => {
      const shin = norm(vsub(an, kn)), back = { x: -shin.y, y: shin.x };
      fillWith(g, tone(skin), () => capsule(g, kn, an, 3.1, 1.9));
      fillWith(g, tone(skin), () => capsule(g, vadd(kn, vadd(vmul(shin, 1.4), vmul(back, 1.0))), vadd(kn, vmul(shin, 6.4)), 2.9, 1.8)); // a calf like a gourd
      footShape(g, tone(skin), an, toe, toes, 1.5);
      fillWith(g, tone(cloth), () => capsule(g, hip, vadd(kn, vmul(shin, 0.8)), 5.2, 3.9));
    };
    const arm = (g: CanvasRenderingContext2D, skin: string, sh: Vec, el: Vec, ha: Vec) => {
      const u = norm(vsub(el, sh)), n = { x: -u.y, y: u.x };
      fillWith(g, skin, () => circle(g, sh.x, sh.y, 4.2));
      fillWith(g, skin, () => capsule(g, sh, el, 3.5, 2.5));
      fillWith(g, skin, () => capsule(g, vadd(mid(sh, el, 0.34), vmul(n, -0.7)), mid(sh, el, 0.74), 3.1, 2.6));
      fillWith(g, skin, () => capsule(g, el, ha, 2.8, 1.8));
      fillWith(g, skin, () => circle(g, ha.x, ha.y, 2.25));
    };
    const bracer = (g: CanvasRenderingContext2D, col: string, el: Vec, ha: Vec) => fillWith(g, col, () => capsule(g, mid(el, ha, 0.4), mid(el, ha, 0.86), 2.9, 2.3));
    const slung = !this.dead && (this.state === 'idle' || this.state === 'stance') && this.seized <= 0;

    this.far.draw(ctx, bx, by, bw, bh, (g, tone) => local(g, () => {
      leg(g, tone, this.cloths[1], SKIN_FAR, j.hpB, j.knB, j.anB, j.toeB, j.tdB);
      arm(g, tone(SKIN_FAR), j.shB, j.elB, j.haB);
      bracer(g, tone(IRON_DARK), j.elB, j.haB);
    }), flat, rim, 0.3, null);
    if (slung) local(ctx, () => this.gada(ctx, j, flat));

    const { hip, spine, chest, neck, fLow, fUp, uLow, uUp } = j;
    // the pelt hangs from his belt in two flaps, front and back, and follows the legs
    const th = norm(vsub(j.knF, j.hpF)), hang = norm({ x: th.x * 0.45 - uLow.x * 0.45, y: th.y * 0.5 - uLow.y * 0.5 + 0.2 }), side = { x: -hang.y, y: hang.x };
    const a = P(hip, fLow, 5.0, uLow, 2.2), b = P(hip, fLow, -5.2, uLow, 2.4);
    const flap = [a, vadd(vadd(a, vmul(hang, 8.6)), vmul(side, -0.6)), vadd(mid(a, b, 0.36), vmul(hang, 12.4)), vadd(mid(a, b, 0.62), vmul(hang, 8.8)), vadd(vadd(b, vmul(hang, 11.2)), vmul(side, 1.2)), b];
    const belly = P(spine, fLow, 6.9, uLow, -1.6);
    this.body.draw(ctx, bx, by, bw, bh, (g, tone) => local(g, () => {
      leg(g, tone, this.cloths[0], SKIN, j.hpF, j.knF, j.anF, j.toeF, j.tdF);
      fillWith(g, tone(SKIN), () => smoothClosed(g, [ // a wrestler: a barrel of a chest over a great hard belly
        P(hip, fLow, -5.4, uLow, -0.6), P(hip, fLow, 0.2, uLow, -2.2), P(hip, fLow, 5.0, uLow, 0.2),
        belly, P(spine, fLow, 6.6, uLow, 1.8), P(chest, fUp, 6.6, uUp, -3.0), P(chest, fUp, 5.6, uUp, 0.8),
        P(neck, fUp, 2.6, uUp, 0.4), P(neck, fUp, -3.2, uUp, 0.9), P(chest, fUp, -6.6, uUp, 0.8),
        P(chest, fUp, -6.4, uUp, -2.8), P(spine, fLow, -4.8, uLow, -0.4),
      ], 1));
      fillWith(g, tone(PELT), () => smoothClosed(g, flap, 0.45));
      this.mail(g, j, tone, false);
      this.head(g, j, tone, false);
    }), flat, rim, 0.5, 'rgba(40,70,60,0.26)');
    if (!flat) local(ctx, () => {
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      // chest, the fold over the belly, the navel, an old scar
      line(ctx, [P(chest, fUp, 6.2, uUp, -3.0), P(chest, fUp, 3.2, uUp, -4.4), P(chest, fUp, 0.4, uUp, -3.4)], SKIN_SHADE, 0.8);
      line(ctx, [P(spine, fLow, 6.2, uLow, -2.8), P(hip, fLow, 3.4, uLow, 2.3), P(hip, fLow, -1.6, uLow, 2.7)], SKIN_SHADE, 0.6);
      const nv = P(spine, fLow, 4.6, uLow, -1.4); fillWith(ctx, SKIN_SHADE, () => ellipse(ctx, nv.x, nv.y, 0.5, 0.8, 0.2));
      line(ctx, [P(spine, fLow, 5.4, uLow, 1.6), P(spine, fLow, 2.8, uLow, 3.0)], SKIN_LIT, 0.55);
      line(ctx, [P(chest, fUp, -4.0, uUp, -0.4), P(chest, fUp, -4.6, uUp, -3.6)], SKIN_SHADE, 0.7);
      // stripes on the pelt, its pale hem
      for (const [k, l0, l1] of [[0.1, 0.12, 0.5], [0.1, 0.62, 0.8], [0.3, 0.25, 0.62], [0.3, 0.75, 0.92], [0.52, 0.1, 0.42], [0.52, 0.56, 0.74], [0.74, 0.22, 0.56], [0.76, 0.68, 0.9], [0.92, 0.1, 0.44]]) {
        const top = mid(a, b, k), len = 9.4, p0 = vadd(top, vmul(hang, len * l0)), p1 = vadd(top, vmul(hang, len * l1));
        line(ctx, [vadd(p0, vmul(side, -0.9)), mid(p0, p1, 0.5), vadd(p1, vmul(side, 0.8))], STRIPE, 1.15);
      }
      line(ctx, [flap[1], flap[2], flap[3], flap[4]], PELT_PALE, 0.8);
      // the skin's head and paws knotted over one shoulder: a broad striped sash from shoulder to hip
      const s0 = P(neck, fUp, -3.2, uUp, 0.4), s1 = P(chest, fUp, 1.4, uUp, -4.2), s2 = P(hip, fLow, 5.0, uLow, 3.2);
      line(ctx, [s0, s1, s2], PELT_SHADE, 4.2); line(ctx, [s0, s1, s2], PELT, 3.2);
      for (const k of [0.12, 0.32, 0.52]) { const q = mid(s0, s1, k * 1.6), d = norm(vsub(s1, s0)); line(ctx, [vadd(q, { x: -d.y * 1.4, y: d.x * 1.4 }), vadd(q, { x: d.y * 1.2 + d.x, y: -d.x * 1.2 + d.y })], STRIPE, 0.85); }
      for (const k of [0.25, 0.55, 0.82]) { const q = mid(s1, s2, k), d = norm(vsub(s2, s1)); line(ctx, [vadd(q, { x: -d.y * 1.4, y: d.x * 1.4 }), vadd(q, { x: d.y * 1.2 + d.x, y: -d.x * 1.2 + d.y })], STRIPE, 0.85); }
      // a belt as broad as a hand, iron-bossed
      line(ctx, [P(hip, fLow, -5.3, uLow, 2.5), P(hip, fLow, 0, uLow, 1.4), P(hip, fLow, 5.2, uLow, 2.2)], '#2b1a12', 3.2);
      line(ctx, [P(hip, fLow, -5.3, uLow, 3.6), P(hip, fLow, 0, uLow, 2.6), P(hip, fLow, 5.2, uLow, 3.4)], GOLD_DARK, 0.6);
      for (const x of [-3, 0.2, 3.4]) { const q = P(hip, fLow, x, uLow, 1.7 + Math.abs(x) * 0.12); fillWith(ctx, IRON, () => circle(ctx, q.x, q.y, 1.15)); fillWith(ctx, IRON_HI, () => circle(ctx, q.x - 0.3, q.y - 0.35, 0.45)); }
      for (const [k, q] of [[j.knF, j.anF], [j.knB, j.anB]]) { const d = norm(vsub(q, k)), n = { x: -d.y, y: d.x }, p = mid(k, q, 0.88); line(ctx, [vadd(p, vmul(n, 2.2)), vadd(p, vmul(n, -2.2))], k === j.knF ? IRON_HI : IRON, 1.3); }
      this.mail(ctx, j, (k) => k, true);
      this.head(ctx, j, (k) => k, true);
    });

    if (!slung) local(ctx, () => this.gada(ctx, j, flat));
    this.front.draw(ctx, bx, by, bw, bh, (g, tone) => local(g, () => {
      if (ps.two > 0.5) fillWith(g, tone(SKIN_FAR), () => circle(g, j.haB.x, j.haB.y, 2.1));
      arm(g, tone(SKIN), j.shF, j.elF, j.haF);
      bracer(g, tone(IRON), j.elF, j.haF);
      this.pauldron(g, j, tone, false);
    }), flat, rim, 0.46, null);
    if (!flat) local(ctx, () => {
      ctx.lineCap = 'round';
      const u = norm(vsub(j.elF, j.shF)), un = { x: -u.y, y: u.x }, d = norm(vsub(j.haF, j.elF)), n = { x: -d.y, y: d.x };
      line(ctx, [vadd(j.shF, vmul(un, 1.8)), vadd(mid(j.shF, j.elF, 0.5), vmul(un, 2.2))], SKIN_SHADE, 0.7); // the round of the shoulder
      const q = mid(j.shF, j.elF, 0.6); line(ctx, [vadd(q, vmul(un, 3.0)), vadd(q, vmul(un, -3.0))], GOLD_TRIM, 1.1);
      for (const k of [0.46, 0.64, 0.82]) { const r = mid(j.elF, j.haF, k), w0 = 2.75 - k * 0.5; line(ctx, [vadd(r, vmul(n, w0)), vadd(r, vmul(n, -w0))], k === 0.64 ? IRON_HI : IRON_DARK, 0.6); }
      for (const k of [-0.9, 0.1, 1.1]) line(ctx, [vadd(j.haF, vadd(vmul(n, k), vmul(d, 0.3))), vadd(j.haF, vadd(vmul(n, k), vmul(d, 1.7)))], SKIN_SHADE, 0.4); // knuckles
      this.pauldron(ctx, j, (q) => q, true);
    });
  }

  /** Shaven but for a knot of hair, with a beard like a hedge and rings in his ears. `detail` paints the face on top. */
  protected head(g: CanvasRenderingContext2D, j: Joints, tone: (c: string) => string, detail: boolean) {
    if (!detail) fillWith(g, tone(SKIN_SHADE), () => capsule(g, vadd(j.neck, vmul(j.uUp, -1.6)), vadd(j.head, vmul(j.uUp, -0.6)), 4.0, 3.1)); // no neck to speak of
    g.save();
    g.translate(j.head.x + 0.5, j.head.y);
    g.rotate(j.headRot);
    g.translate(0, -0.7);
    if (!detail) {
      const sway = Math.sin(this.clock * 0.08) * 0.4;
      fillWith(g, tone(HAIR), () => smoothClosed(g, [{ x: -1.2, y: -4.6 }, { x: -2.6, y: -7.2 }, { x: -5.2, y: -7.4 + sway }, { x: -7.0, y: -4.4 + sway }, { x: -7.4, y: -0.6 + sway }, { x: -6.0, y: -3.4 }, { x: -4.4, y: -4.4 }, { x: -3.2, y: -3.6 }], 0.9)); // the knot
      fillWith(g, tone(SKIN), () => smoothClosed(g, [
        { x: 1.8, y: -4.6 }, { x: 3.7, y: -2.6 }, { x: 3.7, y: -1.0 }, { x: 5.1, y: 0.8 }, { x: 4.1, y: 1.6 }, { x: 3.6, y: 3.6 }, { x: 0.6, y: 4.2 }, { x: -2.8, y: 2.4 }, { x: -3.7, y: -0.8 }, { x: -2.6, y: -4.0 }, { x: -0.4, y: -5.1 },
      ], 0.9));
      fillWith(g, tone(HAIR), () => smoothClosed(g, [
        { x: 4.0, y: 2.2 }, { x: 4.5, y: 4.2 }, { x: 4.0, y: 7.0 }, { x: 2.0, y: 9.0 }, { x: -0.6, y: 7.0 }, { x: -2.6, y: 4.2 }, { x: -2.9, y: 0.6 }, { x: -1.9, y: 0.4 }, { x: -0.6, y: 2.4 }, { x: 1.8, y: 2.6 },
      ], 0.9));
      g.restore();
      return;
    }
    g.lineCap = 'round';
    for (const [x, y] of [[1.2, 7.4], [2.8, 6.4], [-0.6, 5.4]]) line(g, [{ x: x - 0.4, y: y - 2.6 }, { x, y }], '#3a2c24', 0.45); // strands
    line(g, [{ x: 1.0, y: 7.2 }, { x: 2.9, y: 7.0 }], GOLD_TRIM, 0.9); // the beard is bound once
    fillWith(g, HAIR, () => smoothClosed(g, [{ x: 4.9, y: 1.9 }, { x: 3.0, y: 1.6 }, { x: 0.8, y: 2.5 }, { x: -0.6, y: 1.5 }, { x: 0.8, y: 3.6 }, { x: 4.2, y: 2.9 }], 0.7));
    line(g, [{ x: 1.0, y: -1.5 }, { x: 2.6, y: -1.7 }, { x: 3.8, y: -1.0 }], HAIR, 1.0);
    if (this.state === 'broken' || this.dead || this.seized > 0) line(g, [{ x: 1.9, y: -0.1 }, { x: 3.3, y: 0.1 }], HAIR, 0.55);
    else { fillWith(g, '#efe0c4', () => ellipse(g, 2.8, -0.2, 0.85, 0.48, 0.15)); fillWith(g, '#2a120c', () => circle(g, 3.1, -0.2, 0.42)); }
    fillWith(g, '#b5301f', () => ellipse(g, 3.0, -3.1, 0.4, 1.1, -0.35));                                        // the mark on his brow
    line(g, [{ x: 0.2, y: -4.4 }, { x: 1.2, y: -2.4 }], SKIN_LIT, 0.45);
    fillWith(g, SKIN_SHADE, () => ellipse(g, -1.3, 0.2, 0.85, 1.35, 0.1));
    g.strokeStyle = GOLD_TRIM; g.lineWidth = 0.7; g.beginPath(); g.arc(-1.3, 2.4, 1.15, 0, Math.PI * 2); g.stroke();
    g.restore();
  }

  /** The gada: an iron haft as thick as a wrist, a ribbed globe, a crown and a spike on top of it. */
  protected gada(g: CanvasRenderingContext2D, j: Joints, flat: string | null) {
    const v = vsub(j.swordTip, j.swordBase), L = Math.hypot(v.x, v.y) || 1, s = Math.max(0.35, L / 29), d = { x: v.x / L, y: v.y / L }, n = { x: -d.y, y: d.x };
    const at = (l: number, w: number): Vec => vadd(vadd(j.swordBase, vmul(d, l * s)), vmul(n, w));
    const col = (c: string) => flat ?? c, R = 7.6, ang = Math.atan2(d.y, d.x), o = at(22, 0);
    fillWith(g, col(IRON_DARK), () => capsule(g, j.pommel, at(18, 0), 1.35, 1.6));
    fillWith(g, col('#6b3a24'), () => capsule(g, mid(j.pommel, j.swordBase, 0.1), at(2.5, 0), 1.6, 1.6));
    fillWith(g, col(GOLD_TRIM), () => circle(g, j.pommel.x, j.pommel.y, 2.0));
    for (const l of [4, 12]) line(g, [at(l, 1.9), at(l, -1.9)], col(GOLD_DARK), 1.2);
    polyFill(g, [at(27, 2.0), at(34, 0), at(27, -2.0)], col(IRON_HI));
    fillWith(g, col(GOLD_DARK), () => ellipse(g, at(14.6, 0).x, at(14.6, 0).y, 1.6, 3.4, ang));
    fillWith(g, col(IRON), () => ellipse(g, o.x, o.y, R * lerp(0.9, 1, clamp(s, 0, 1)), R, ang));
    if (flat) return;
    g.save();
    g.beginPath(); ellipse(g, o.x, o.y, R, R, ang); g.clip();
    const lit = g.createRadialGradient(o.x - 2.4, o.y - 3.2, 0.5, o.x, o.y, R * 1.15); // the light stays above him, however he turns it
    lit.addColorStop(0, 'rgba(226,224,232,0.95)'); lit.addColorStop(0.3, 'rgba(142,139,150,0.75)'); lit.addColorStop(0.7, 'rgba(60,57,66,0.2)'); lit.addColorStop(1, 'rgba(20,18,26,0.75)');
    g.fillStyle = lit; g.fillRect(o.x - R - 1, o.y - R - 1, R * 2 + 2, R * 2 + 2);
    g.translate(o.x, o.y); g.rotate(ang);
    g.strokeStyle = IRON_DARK; g.lineWidth = 0.75; // the ribs run from haft to spike
    for (const k of [-0.78, -0.4, 0, 0.4, 0.78]) { g.beginPath(); g.ellipse(0, 0, R, Math.abs(k) * R + 0.01, 0, k < 0 ? Math.PI : 0, k < 0 ? Math.PI * 2 : Math.PI); g.stroke(); }
    g.restore();
    line(g, [at(22, 7.4), at(22, -7.4)], GOLD_DARK, 2.0); line(g, [at(21.8, 7.2), at(21.8, -7.2)], GOLD_TRIM, 0.9);
    fillWith(g, GOLD_TRIM, () => ellipse(g, at(29, 0).x, at(29, 0).y, 1.2, 2.9, ang));
  }
}
