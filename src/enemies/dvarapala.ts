import { Vec, clamp, easeInOut, easeOutCubic, rand, vadd, vmul, vsub } from '../core/math';
import { FALLEN } from '../combat/kills';
import { sfx } from '../core/audio';
import type { Hitbox } from '../combat/hitbox';
import { SlashArc } from '../render/fx';
import { Gait, Plant } from '../character/gait';
import { capsule, circle, ellipse, smoothClosed } from '../character/shapes';
import { IDLE, Joints, Pose, mixPose, solve } from '../character/skeleton';
import { GOLD_DARK, GOLD_TRIM, P, RimLayer, fillWith, footShape, line, mid, norm, polyFill } from '../character/warrior';
import { Col, DT, Enemy } from './enemy';
import { Blow, Key, STAMP, STEP, drawing, choke } from './keyed';
import type { World } from '../world';

/**
 * Dvarapala, the temple's gate guardian: a heavy man in a brass mask and a tall crown, with a broad khanda.
 *
 * Every blow he has can be blocked and deflected, and nothing lights up to say when. His body says it, always
 * in the same order, whatever the cut:
 *   1. he draws the blade back (high, at the hip, or low behind him: that tells you *which* blow),
 *   2. he holds it there, quite still, for as long as he likes,
 *   3. his front foot lifts. From that moment the blow lands exactly STEP frames later, with a stamp just before.
 * So: watch the blade to know what is coming, watch the foot to know when.
 */
const SCALE = 1.16;
const HIGH: Partial<Pose> = { lean: -0.14, chest: -0.12, head: 0.08, armF: 2.9, elbF: 0.95, sword: -2.5, edge: 1, two: 1, twist: -0.4, eye: 1 };
const SIDE: Partial<Pose> = { lean: -0.06, chest: -0.04, head: 0.04, armF: 2.35, elbF: 1.45, sword: -2.25, edge: 1, two: 1, twist: -1, eye: 1 };
const HIP: Partial<Pose> = { lean: 0.16, chest: 0.06, head: -0.06, armF: -0.75, elbF: 1.42, sword: 0.02, edge: 1, armB: 1.35, elbB: 0.25, twist: -1, eye: 1 };
const LOW: Partial<Pose> = { lean: 0.5, chest: 0.2, head: -0.3, armF: -0.85, elbF: 0.3, sword: 3.02, edge: -1, armB: 0.7, elbB: 0.7, twist: -1.1, eye: 1 };
const GUARDED: Partial<Pose> = { lean: 0.08, chest: 0.06, head: -0.04, armF: 0.7, elbF: 1.05, sword: -0.85, edge: 1, two: 1, twist: -0.2, eye: 1 };

const BLOWS: Record<'cleave' | 'side' | 'rise' | 'thrust' | 'low' | 'answer', Blow> = {
  // straight down over the crown: slow, and the heaviest thing he has
  cleave: {
    hit: 48, next: 80, end: 84, dmg: 24, heavy: true, box: { ox: -4, oy: -64, w: 66, h: 64 }, arc: [-2.2, 0.75],
    keys: [
      { t: 0, p: GUARDED, hip: 18.2, f: [9, 0], b: [-9, 0] },
      { t: 20, p: HIGH, hip: 19.4, hx: -1.8, f: [8, 0], b: [-9, 0], ease: easeInOut },
      { t: 28, p: { ...HIGH, sword: -2.58, lean: -0.17 }, hip: 19.2, hx: -2.2, f: [8, 0], b: [-9, 0] },
      { t: 38, p: { ...HIGH, sword: -2.66, lean: -0.2 }, hip: 20.2, hx: -0.8, f: [13, 7], b: [-9, 0], ease: easeInOut },
      { t: 43, p: { ...HIGH, lean: 0.06, chest: 0, armF: 2.75, sword: -2.35 }, hip: 17.6, hx: 4, f: [17, 0], b: [-8, 0], ease: easeInOut },
      { t: 48, p: { lean: 0.56, chest: 0.2, head: -0.3, armF: 1.38, elbF: 0.08, sword: 0.12, edge: 1, two: 1, twist: 0.3, eye: 1 }, hip: 15.2, hx: 6, f: [17, 0], b: [-7.5, 0] },
      { t: 53, p: { lean: 0.7, chest: 0.28, head: -0.34, armF: 0.62, elbF: 0.12, sword: 0.27, edge: 1, two: 1, twist: 0.4, eye: 1 }, hip: 14.2, hx: 6, f: [17, 0], b: [-7.5, 0], ease: easeOutCubic },
      { t: 68, p: { lean: 0.66, chest: 0.26, head: -0.3, armF: 0.58, elbF: 0.15, sword: 0.27, edge: 1, two: 1, twist: 0.3, eye: 1 }, hip: 14.5, hx: 5.6, f: [17, 0], b: [-7.5, 0] },
      { t: 84, p: GUARDED, hip: 18, hx: 3, f: [13, 0], b: [-6, 0], ease: easeInOut },
    ],
  },
  // across the body from the shoulder: opens his string
  side: {
    hit: 38, next: 46, end: 64, dmg: 15, box: { ox: -4, oy: -56, w: 64, h: 48 }, arc: [-2.1, 0.6],
    keys: [
      { t: 0, p: GUARDED, hip: 18.2, f: [9, 0], b: [-9, 0] },
      { t: 13, p: SIDE, hip: 18, hx: -1.4, f: [8.5, 0], b: [-9, 0], ease: easeInOut },
      { t: 18, p: { ...SIDE, sword: -2.32 }, hip: 17.8, hx: -1.8, f: [8.5, 0], b: [-9, 0] },
      { t: 28, p: { ...SIDE, sword: -2.42, lean: -0.1 }, hip: 18.8, hx: -0.4, f: [13, 5.5], b: [-9, 0], ease: easeInOut },
      { t: 33, p: { ...SIDE, lean: 0.12, armF: 2.2, elbF: 1.2, sword: -2.0, twist: -0.7 }, hip: 17, hx: 3.4, f: [16, 0], b: [-8, 0], ease: easeInOut },
      { t: 38, p: { lean: 0.4, chest: 0.12, head: -0.2, armF: 1.38, elbF: 0.12, sword: 0.08, edge: 1, two: 1, twist: 0.5, eye: 1 }, hip: 16, hx: 5, f: [16, 0], b: [-8, 0] },
      { t: 42, p: { lean: 0.46, chest: 0.16, head: -0.2, armF: 0.6, elbF: 0.2, sword: 0.39, edge: 1, two: 1, twist: 0.7, eye: 1 }, hip: 15.8, hx: 5, f: [16, 0], b: [-8, 0], ease: easeOutCubic },
      { t: 50, p: { lean: 0.42, chest: 0.14, head: -0.16, armF: 0.55, elbF: 0.25, sword: 0.39, edge: 1, two: 1, twist: 0.5, eye: 1 }, hip: 16, hx: 4.6, f: [16, 0], b: [-8, 0] },
      { t: 64, p: GUARDED, hip: 18, hx: 2, f: [12, 0], b: [-7, 0], ease: easeInOut },
    ],
  },
  // the blade comes back up the way it went down, one-handed
  rise: {
    hit: 30, next: 40, end: 58, dmg: 15, box: { ox: -4, oy: -58, w: 62, h: 52 }, arc: [1.1, -1.3],
    keys: [
      { t: 0, p: { lean: 0.42, chest: 0.14, head: -0.16, armF: 0.45, elbF: 0.3, sword: 0.39, edge: 1, two: 0.4, twist: 0.2, eye: 1 }, hip: 16, hx: 4, f: [14, 0], b: [-8, 0] },
      { t: 4, p: { lean: 0.42, chest: 0.16, head: -0.2, armF: 0.1, elbF: 0.45, sword: 1.5, edge: 0, fore: 0.75, armB: 0.6, elbB: 0.7, twist: -0.5, eye: 1 }, hip: 15.6, hx: 2, f: [12, 0], b: [-8, 0] },
      { t: 9, p: LOW, hip: 15.4, hx: 0, f: [10, 0], b: [-9, 0], ease: easeOutCubic },
      { t: 20, p: { ...LOW, lean: 0.42, sword: 3.08 }, hip: 17.4, hx: 0.4, f: [13, 5], b: [-9, 0], ease: easeInOut },
      { t: 25, p: { lean: 0.34, chest: 0.1, head: -0.2, armF: -0.1, elbF: 0.5, sword: 1.5, edge: -1, fore: 0.7, armB: 0.2, elbB: 0.5, twist: -0.6, eye: 1 }, hip: 16.4, hx: 3.4, f: [16, 0], b: [-8, 0], ease: easeInOut },
      { t: 30, p: { lean: 0.2, chest: 0.02, head: -0.08, armF: 1.5, elbF: 0.25, sword: -0.3, edge: -1, armB: -0.5, elbB: 0.45, twist: 0.8, eye: 1 }, hip: 17.4, hx: 4.6, f: [16, 0], b: [-8, 0] },
      { t: 34, p: { lean: 0.02, chest: -0.06, head: 0.02, armF: 2.15, elbF: 0.3, sword: -1.2, edge: -1, armB: -0.7, elbB: 0.45, twist: 1, eye: 1 }, hip: 18.4, hx: 4, f: [16, 0], b: [-8, 0], ease: easeOutCubic },
      { t: 44, p: { lean: 0.04, chest: -0.04, head: 0.02, armF: 2.05, elbF: 0.4, sword: -1.25, edge: -1, armB: -0.5, elbB: 0.5, twist: 0.8, eye: 1 }, hip: 18.2, hx: 3.6, f: [16, 0], b: [-8, 0] },
      { t: 58, p: GUARDED, hip: 18, hx: 2, f: [12, 0], b: [-7, 0], ease: easeInOut },
    ],
  },
  // drawn back to the hip, the free hand measuring the distance, then straight through
  thrust: {
    hit: 44, next: 70, end: 74, dmg: 20, box: { ox: 2, oy: -42, w: 84, h: 20 },
    keys: [
      { t: 0, p: GUARDED, hip: 18.2, f: [9, 0], b: [-9, 0] },
      { t: 6, p: { ...HIP, armF: 0.1, elbF: 1.3, sword: -0.4, two: 0.3, twist: -0.5 }, hip: 17.4, hx: -0.6, f: [9, 0], b: [-9, 0] },
      { t: 17, p: HIP, hip: 16.2, hx: -2, f: [9, 0], b: [-9.5, 0], ease: easeInOut },
      { t: 24, p: { ...HIP, armF: -0.82 }, hip: 16, hx: -2.4, f: [9, 0], b: [-9.5, 0] },
      { t: 34, p: { ...HIP, armF: -0.9, lean: 0.1 }, hip: 17.4, hx: -1, f: [14, 5], b: [-9.5, 0], ease: easeInOut },
      { t: 39, p: { ...HIP, armF: -0.6, lean: 0.28, armB: 0.9 }, hip: 16, hx: 4, f: [18, 0], b: [-8, 0], ease: easeInOut },
      { t: 44, p: { lean: 0.58, chest: 0.14, head: -0.34, armF: 1.5, elbF: 0.02, sword: 0, edge: 1, armB: -0.8, elbB: 0.25, twist: 1, eye: 1 }, hip: 15.2, hx: 6.4, f: [18, 0], b: [-7, 0] },
      { t: 56, p: { lean: 0.6, chest: 0.16, head: -0.34, armF: 1.46, elbF: 0.04, sword: 0.02, edge: 1, armB: -0.9, elbB: 0.25, twist: 1, eye: 1 }, hip: 15, hx: 6.4, f: [18, 0], b: [-7, 0] },
      { t: 74, p: GUARDED, hip: 18, hx: 2.6, f: [13, 0], b: [-6.5, 0], ease: easeInOut },
    ],
  },
  // back turned, blade far behind and low, then a wide cut at the shins: deflect it, or simply jump
  low: {
    hit: 42, next: 54, end: 70, dmg: 16, box: { ox: -6, oy: -24, w: 70, h: 24 }, arc: [1.5, 0.05],
    keys: [
      { t: 0, p: GUARDED, hip: 18.2, f: [9, 0], b: [-9, 0] },
      { t: 8, p: { lean: 0.34, chest: 0.12, head: -0.18, armF: 0.0, elbF: 0.5, sword: 1.3, edge: 0, fore: 0.8, armB: 0.5, elbB: 0.8, twist: -0.6, eye: 1 }, hip: 15.8, hx: 0, f: [9, 0], b: [-9, 0] },
      { t: 16, p: LOW, hip: 13.6, hx: -1, f: [9.5, 0], b: [-9, 0], ease: easeOutCubic },
      { t: 22, p: { ...LOW, sword: 3.06 }, hip: 13.2, hx: -1.4, f: [9.5, 0], b: [-9, 0] },
      { t: 32, p: { ...LOW, sword: 3.1 }, hip: 14.6, hx: 0, f: [14, 5], b: [-9, 0], ease: easeInOut },
      { t: 37, p: { lean: 0.5, chest: 0.18, head: -0.3, armF: -0.2, elbF: 0.35, sword: 1.7, edge: 1, fore: 0.88, armB: 0.2, elbB: 0.5, twist: -0.5, eye: 1 }, hip: 13.4, hx: 3.4, f: [17, 0], b: [-8, 0], ease: easeInOut },
      { t: 42, p: { lean: 0.62, chest: 0.24, head: -0.4, armF: 0.95, elbF: 0.1, sword: 0.3, edge: 1, armB: -0.5, elbB: 0.4, twist: 0.8, eye: 1 }, hip: 12.6, hx: 5, f: [17, 0], b: [-8, 0] },
      { t: 47, p: { lean: 0.56, chest: 0.2, head: -0.36, armF: 1.5, elbF: 0.3, sword: -0.1, edge: 1, armB: -0.7, elbB: 0.4, twist: 1.1, eye: 1 }, hip: 13, hx: 5, f: [17, 0], b: [-8, 0], ease: easeOutCubic },
      { t: 56, p: { lean: 0.5, chest: 0.18, head: -0.3, armF: 1.35, elbF: 0.4, sword: -0.15, edge: 1, armB: -0.5, elbB: 0.4, twist: 0.8, eye: 1 }, hip: 13.8, hx: 4.6, f: [17, 0], b: [-8, 0] },
      { t: 70, p: GUARDED, hip: 18, hx: 2, f: [12, 0], b: [-7, 0], ease: easeInOut },
    ],
  },
  // straight out of a guard: no pause at all, but the foot still tells
  answer: {
    hit: 26, next: 38, end: 56, dmg: 14, box: { ox: -4, oy: -56, w: 62, h: 48 }, arc: [-2.1, 0.6],
    keys: [
      { t: 0, p: GUARDED, hip: 18, f: [9, 0], b: [-9, 0] },
      { t: 6, p: SIDE, hip: 18, hx: -1.4, f: [8.5, 0], b: [-9, 0], ease: easeOutCubic },
      { t: 16, p: { ...SIDE, sword: -2.4, lean: -0.1 }, hip: 18.8, hx: -0.4, f: [13, 5.5], b: [-9, 0], ease: easeInOut },
      { t: 21, p: { ...SIDE, lean: 0.12, armF: 2.2, elbF: 1.2, sword: -2.0, twist: -0.7 }, hip: 17, hx: 3.4, f: [16, 0], b: [-8, 0], ease: easeInOut },
      { t: 26, p: { lean: 0.4, chest: 0.12, head: -0.2, armF: 1.38, elbF: 0.12, sword: 0.08, edge: 1, two: 1, twist: 0.5, eye: 1 }, hip: 16, hx: 5, f: [16, 0], b: [-8, 0] },
      { t: 30, p: { lean: 0.46, chest: 0.16, head: -0.2, armF: 0.6, elbF: 0.2, sword: 0.39, edge: 1, two: 1, twist: 0.7, eye: 1 }, hip: 15.8, hx: 5, f: [16, 0], b: [-8, 0], ease: easeOutCubic },
      { t: 40, p: { lean: 0.42, chest: 0.14, head: -0.16, armF: 0.55, elbF: 0.25, sword: 0.39, edge: 1, two: 1, twist: 0.5, eye: 1 }, hip: 16, hx: 4.6, f: [16, 0], b: [-8, 0] },
      { t: 56, p: GUARDED, hip: 18, hx: 2, f: [12, 0], b: [-7, 0], ease: easeInOut },
    ],
  },
};
type BlowName = keyof typeof BLOWS;

const STRINGS: { blows: BlowName[]; near: number; far: number }[] = [
  { blows: ['side', 'rise', 'cleave'], near: 3, far: 1 },
  { blows: ['side', 'rise'], near: 1.4, far: 0.4 },
  { blows: ['cleave'], near: 1, far: 1 },
  { blows: ['thrust'], near: 0.8, far: 3 },
  { blows: ['low', 'rise'], near: 1.4, far: 0.5 },
];

const BROKEN: Key = { t: 0, p: { lean: 0.6, chest: 0.2, head: 0.1, armF: 0.5, elbF: 0.15, sword: 0.16, edge: 1, armB: 0.5, elbB: 0.2, twist: 0.1, eye: 3 }, hip: 11, hx: 0, f: [9, 0], b: [-9, 0] };
const REEL: Key = { t: 0, p: { lean: -0.3, chest: -0.12, head: 0.2, armF: 1.9, elbF: 0.6, sword: -1.5, edge: 1, armB: -0.9, elbB: 0.5, twist: -0.4, eye: 3 }, hip: 18.2, hx: -3, f: [6, 0], b: [-12, 0] };
const BLOCK: Key = { t: 0, p: { lean: 0.0, chest: 0.04, head: 0.02, armF: 1.0, elbF: 1.15, sword: -1.3, edge: 1, two: 1, twist: -0.2, eye: 1 }, hip: 17.4, hx: -1, f: [9, 0], b: [-10, 0] };
const SEIZED: Key = { t: 0, p: { lean: -0.12, chest: -0.1, head: 0.3, armF: 0.1, elbF: 0.2, sword: 1.2, fore: 0.6, armB: 1.4, elbB: 1.6, twist: -0.2, eye: 3 }, hip: 18.6, hx: 0, f: [5, 0], b: [-6, 0] };

const SKIN = '#7a5238', SKIN_FAR = '#523625', SKIN_SHADE = '#573826';
const LUNGI = '#27304a', LUNGI_FAR = '#181e31', LUNGI_SHADE = '#151a2b';
const SASH = '#9c2f1f', SASH_SHADE = '#631b12';

export class Dvarapala extends Enemy {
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
  protected clock = 0;
  protected drawnFacing = 1;
  /** which leg is in front: kept through a string so his feet never swap */
  protected lead = true;

  protected string: string[] = [];
  protected idx = 0;
  /** how far off someone may be for the string to go on */
  protected follow = 130;
  /** how far off he likes to stand, from how far he begins, and what is far for him */
  protected want = 82; protected span = 150; protected farAt = 105;
  /** how far his step carries a blow */
  /** his weapon under the hero's foot (after a stamp counter): how he is drawn, if he has a way of his own */
  protected under(): Pose | null { return null; }
  protected reachOf(name: string): number { return name === 'thrust' ? 62 : 48; }
  /** extra frames he holds the drawn blade before the foot lifts */
  protected hold = 0;
  protected cd = 40;
  /** how long he stands between one string and the next */
  protected calm = 1;
  protected circle = 0;
  protected last = -1;
  /** his blade has just met hers or his: knocked back a little, then on he goes */
  protected jolt = 0;

  protected far = new RimLayer(0.6);
  protected body = new RimLayer(0.6);
  protected front = new RimLayer(0.6);

  constructor(x: number, y: number) {
    super(x, y, 24, 54, 180);
    this.name = 'Dvarapala';
    this.killName = 'dvarapala';
    this.killScale = SCALE;
    this.poiseMax = 99999;
    this.kbResist = 0.75;
    this.vitalityMult = 0.5;
    this.postureMax = 115;
    this.postureRegen = 15;
    this.deflectStagger = 0;
    this.guardSkill = 0.35;
    this.deflectSkill = 0.35;
    this.guardStates = ['stance', 'guard', 'idle'];
    this.guardLen = 22;
    this.chakraDrop = 40;
    this.stalkable = true;
    this.markLift = 16;
  }

  recoverState() { return 'stance'; }
  afterGuard(w: World) {
    if (this.distX(w) < 95 && Math.random() < 0.5) this.begin(w, ['answer']);
    else this.setState('stance');
  }
  onDeflectSen(w: World) { this.begin(w, ['answer']); }
  /** cut at four times running: he knocks the fifth aside, whatever he was about, unless his own blow is on its way */
  protected fedUp(w: World) { if (!this.isBoss || !this.grounded || ['rise', 'down', 'blow'].includes(this.state)) return false; this.facePlayer(w); this.onDeflectSen(w); return true; }

  onParried(w: World, hb?: Hitbox) {
    const last = this.idx >= this.string.length - 1;
    super.onParried(w, hb);
    this.jolt = 1;
    if (last && this.state === 'blow') this.stagger(40);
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
    // the pause before a heavy cut is his to choose: never press on the count, press on the foot
    this.hold = name === 'cleave' ? [0, 0, 14, 26][Math.floor(Math.random() * 4)] : name === 'thrust' && Math.random() < 0.4 ? 12 : 0;
    this.newAttack();
    this.setState('blow');
  }
  protected get current(): Blow { return this.book[this.string[this.idx]] ?? BLOWS.side; }
  /** Frames into the blow as it is drawn: the hold is spent just before the foot lifts. */
  protected timeline(t = this.t): number {
    const still = this.current.hit - STEP;
    return t <= still ? t : Math.max(still, t - this.hold);
  }

  protected choose(w: World): string[] {
    const far = this.distX(w) > this.farAt;
    const opts = this.strings.map((s, i) => ({ i, weight: (far ? s.far : s.near) * (i === this.last ? 0.4 : 1) }));
    let r = Math.random() * opts.reduce((a, o) => a + o.weight, 0);
    for (const o of opts) if ((r -= o.weight) <= 0) { this.last = o.i; return this.strings[o.i].blows; }
    return this.strings[0].blows;
  }

  update(w: World) {
    super.update(w);
    if (!this.dead || this.fell) this.animate();
  }

  think(w: World) {
    const p = w.player, adx = this.distX(w);
    switch (this.state) {
      case 'idle':
        this.vx = 0;
        if (this.notices(w, 300, 130)) { this.cd = 40; this.setState('stance'); }
        break;
      case 'stance': {
        // he walks you down; crowded, he gives one slow step
        this.facePlayer(w);
        this.circle += 0.03;
        const want = this.want;
        if (adx > want + 16) this.vx = this.facing * (adx > 190 ? 96 : 58);
        else if (adx < want - 34) this.vx = -this.facing * 34;
        else this.vx = Math.sin(this.circle) * 16;
        if (p.state === 'dead') { if (this.t > 90) this.setState('idle'); break; }
        if (--this.cd <= 0 && adx < this.span && this.distY(w) < 90 && this.grounded) this.begin(w, this.choose(w));
        break;
      }
      case 'blow': this.strike(w); break;
      case 'flinch': this.setState('stance'); break;
      case 'stagger':
        if (this.t >= this.staggerFrames) { this.cd = 22; this.setState('stance'); }
        break;
    }
  }

  protected strike(w: World) {
    const b = this.current, t = this.timeline(), still = b.hit - STEP;
    const moved = t !== this.timeline(this.t - 1); // (false while he holds)
    this.vx = 0;
    if (t < still) this.facePlayer(w);
    // the step carries him into reach, no further
    const reach = this.reachOf(this.string[this.idx]), gap = this.distX(w) - reach;
    if (moved && t >= still + 3 && t <= b.hit - STAMP && (w.player.cx - this.cx) * this.facing > 0) this.vx = this.facing * clamp(gap * 9, 0, 340);
    if (moved && t === still + 1) sfx.play('cloth', 0.8);
    if (moved && t === b.hit - STAMP) {
      sfx.play('land', 0.8);
      const fx = this.cx + this.facing * 18;
      w.particles.dust(fx, this.feetY, 5, -this.facing);
      if (b.heavy) w.camera.addTrauma(0.1);
    }
    if (moved && t === b.hit - 2) sfx.play(b.heavy ? 'swishHeavy' : 'swish', 0.9);
    if (moved && t === b.hit && b.arc) {
      const [a0, a1] = this.facing > 0 ? b.arc : [Math.PI - b.arc[0], Math.PI - b.arc[1]];
      w.fx.push(new SlashArc(this.cx + this.facing * 12, this.feetY - (b.box.h < 30 ? 10 : 30), 40, a0, a1, b.heavy ? 8 : 6, 0.15, '#f3dfb8'));
    }
    if (t >= b.hit && t < b.hit + 4) {
      this.emit(w, b.box.ox, b.box.oy, b.box.w, b.box.h, { damage: b.dmg, kbx: this.facing * (b.heavy ? 260 : 190), hitstop: b.heavy ? 7 : 5, kind: b.box.h < 22 ? 'thrust' : 'slash', shake: b.heavy ? 0.3 : 0.16 });
      this.vx = this.facing * 30;
    }
    const more = this.idx < this.string.length - 1;
    // he does not swing on at empty air: if you have gone, the string ends
    if (more && t >= b.next) {
      if (this.distX(w) < this.follow && w.player.state !== 'dead') { this.idx++; this.facePlayer(w); this.blow(); return; }
      this.string = this.string.slice(0, this.idx + 1);
    }
    if (t >= b.end) { this.cd = Math.round(rand(26, 64) * this.calm); this.setState('stance'); }
  }

  /** how he stands in a state only his kind has */
  protected own(_s: string): Pose | null { return null; }
  // ───────────────────────────────────────────── moving
  protected animate() {
    this.clock++;
    this.jolt *= 0.84;
    const s = this.dead ? 'dead' : this.mien, sl = !this.dead && this.slain?.kill.foe ? this.slain : null, held = !this.dead && (this.seized > 0 || !!this.slain);
    const afoot = !held && (s === 'stance' || s === 'idle');
    const key = sl ? 'slain' : held ? 'held' : s === 'blow' ? `blow:${this.idx}:${this.string[this.idx]}` : afoot ? 'afoot' : s;
    if (key !== this.key) {
      this.key = key;
      this.from = this.pose;
      this.blend = 0;
      this.blendLen = sl ? 7 : s === 'dead' ? 22 : s === 'stagger' || s === 'guard' ? 4 : s === 'broken' ? 14 : afoot ? 12 : 6;
    }
    let target: Pose;
    if (afoot) {
      target = this.gait.update({
        cx: this.cx / this.killScale, vx: (this.x - this.px) / DT / this.killScale, facing: this.facing, dt: DT, time: this.clock / 60,
        ready: s === 'stance' ? 1 : 0, sneaking: false, crouching: false,
      }, this.joints);
      // the gait carries a blade behind it; he carries his in front, in both hands, once there is someone to face
      const br = Math.sin(this.clock * 0.045) * 0.03;
      if (s === 'stance') Object.assign(target, { armF: 0.66 + br, elbF: 1.02, sword: -0.82 + br, edge: 1, two: 1, twist: -0.2, lean: target.lean * 0.6, fore: 0 });
      else Object.assign(target, { armF: 0.6, elbF: 1.75 + br * 0.5, sword: 1.5, edge: 1, two: 1, fore: 0, twist: -0.3, head: target.head + 0.04 }); // at his post: both hands on the hilt, the point on the stone
      if (this.dazed > 0) choke(target, this.clock);
    } else {
      this.gait.release();
      target = sl ? drawing(sl.kill.foe!, sl.t, this.lead) : s === 'dead' ? FALLEN[this.fell ?? 'face'] : held ? drawing([SEIZED], 0, this.lead)
        : s === 'blow' ? drawing(this.current.keys, this.timeline(), this.lead)
        : s === 'guard' ? drawing([BLOCK], 0, this.lead) : s === 'stagger' ? this.under() ?? drawing([REEL], 0, this.lead) : this.own(s) ?? drawing([BROKEN], 0, this.lead);
    }
    this.blend++;
    const k = clamp(this.blend / this.blendLen, 0, 1);
    const out = k < 1 ? mixPose(this.from, target, easeInOut(k)) : { ...target };
    if (this.jolt > 0.02) { out.lean -= 0.16 * this.jolt; out.armF += 0.3 * this.jolt; out.sword -= 0.4 * this.jolt; out.head += 0.1 * this.jolt; }
    out.ground = false; out.roll = 1;
    if (afoot) this.gait.resolve(out);
    // the back foot stays where it stood and pushes; the front one is the signal, so it is left exactly as drawn
    if (s === 'blow' && !held) this.plant.update(out, this.joints, this.cx / this.killScale, this.facing, (this.px + this.w / 2) / this.killScale, this.drawnFacing, { free: this.lead ? 0 : 1 });
    else this.plant.release();
    this.drawnFacing = this.facing;
    this.pose = out;
    this.joints = solve(out);
  }

  // ───────────────────────────────────────────── drawing
  /** armour over his body and on his near shoulder: a champion's (nothing here) */
  /** room above his head for what he wears on it */
  protected crown = 0;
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
    const bx = fx - 80 - this.crown, by = fy - 92 - this.crown, bw = 160 + this.crown * 2, bh = 106 + this.crown, rim = '#f2cf98';
    type T = (c: string) => string;

    const leg = (g: CanvasRenderingContext2D, tone: T, cloth: string, skin: string, hip: Vec, kn: Vec, an: Vec, toe: Vec, toes: number) => {
      const shin = norm(vsub(an, kn));
      fillWith(g, tone(skin), () => capsule(g, kn, an, 2.7, 1.6));
      fillWith(g, tone(skin), () => capsule(g, vadd(kn, vmul({ x: -shin.y, y: shin.x }, 0.8)), vadd(kn, vmul(shin, 6)), 2.2, 1.5));
      footShape(g, tone(skin), an, toe, toes, 1.35);
      fillWith(g, tone(cloth), () => capsule(g, hip, vadd(kn, vmul(shin, 1.6)), 4.6, 3.7));
    };
    const arm = (g: CanvasRenderingContext2D, skin: string, sh: Vec, el: Vec, ha: Vec) => {
      fillWith(g, skin, () => circle(g, sh.x, sh.y, 3.4));
      fillWith(g, skin, () => capsule(g, sh, el, 3.0, 2.3));
      fillWith(g, skin, () => capsule(g, el, ha, 2.3, 1.6));
      fillWith(g, skin, () => circle(g, ha.x, ha.y, 1.9));
    };
    const cuff = (g: CanvasRenderingContext2D, col: string, el: Vec, ha: Vec) => fillWith(g, col, () => capsule(g, mid(el, ha, 0.42), mid(el, ha, 0.84), 2.5, 2.05));

    // far arm and leg
    this.far.draw(ctx, bx, by, bw, bh, (g, tone) => local(g, () => {
      leg(g, tone, LUNGI_FAR, SKIN_FAR, j.hpB, j.knB, j.anB, j.toeB, j.tdB);
      arm(g, tone(SKIN_FAR), j.shB, j.elB, j.haB);
      cuff(g, tone(GOLD_DARK), j.elB, j.haB);
    }), flat, rim, 0.3, null);

    // body
    const { hip, spine, chest, neck, fLow, fUp, uLow, uUp } = j;
    const th = norm(vsub(j.knF, j.hpF)), hang = norm({ x: th.x * 0.5 - uLow.x * 0.4, y: th.y * 0.5 - uLow.y * 0.4 + 0.3 }), side = { x: -hang.y, y: hang.x };
    const w0 = P(hip, fLow, 3.2, uLow, 2.2), w1 = P(hip, fLow, -2.6, uLow, 2.2);
    const apron = [w0, vadd(vadd(w0, vmul(hang, 12)), vmul(side, -0.8)), vadd(vadd(w1, vmul(hang, 13)), vmul(side, 1.2)), w1];
    this.body.draw(ctx, bx, by, bw, bh, (g, tone) => local(g, () => {
      leg(g, tone, LUNGI, SKIN, j.hpF, j.knF, j.anF, j.toeF, j.tdF);
      fillWith(g, tone(SKIN), () => smoothClosed(g, [ // a wrestler's trunk: thick through the waist
        P(hip, fLow, -4.2, uLow, -0.6), P(hip, fLow, 0.2, uLow, -1.8), P(hip, fLow, 4.2, uLow, -0.2),
        P(spine, fLow, 4.4, uLow, -0.2), P(chest, fUp, 5.6, uUp, -2.4), P(chest, fUp, 4.6, uUp, 1.0),
        P(neck, fUp, 2.0, uUp, 0.2), P(neck, fUp, -2.4, uUp, 0.4), P(chest, fUp, -5.4, uUp, 0.5),
        P(chest, fUp, -5.2, uUp, -2.6), P(spine, fLow, -3.6, uLow, -0.2),
      ], 1));
      polyFill(g, apron, tone(LUNGI));
      this.mail(g, j, tone, false);
      this.head(g, j, tone, false);
    }), flat, rim, 0.46, 'rgba(60,60,100,0.25)');
    if (!flat) local(ctx, () => {
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      line(ctx, [P(chest, fUp, 5.2, uUp, -2.6), P(chest, fUp, 2.6, uUp, -3.6), P(chest, fUp, 0.4, uUp, -2.8)], SKIN_SHADE, 0.6);
      line(ctx, [P(chest, fUp, -3.2, uUp, -0.4), P(chest, fUp, -3.6, uUp, -3.2)], SKIN_SHADE, 0.55);
      for (const k of [0.25, 0.5, 0.75]) line(ctx, [mid(apron[0], apron[3], k), mid(apron[1], apron[2], k)], LUNGI_SHADE, 0.6);
      line(ctx, [apron[1], apron[2]], GOLD_TRIM, 1.1);
      // broad red sash and a brass belt with a boss
      fillWith(ctx, SASH, () => smoothClosed(ctx, [P(hip, fLow, -4.4, uLow, 1.2), P(hip, fLow, 4.4, uLow, 0.9), P(hip, fLow, 4.3, uLow, 4.6), P(hip, fLow, -4.1, uLow, 4.8)], 0.35));
      line(ctx, [P(hip, fLow, -4.2, uLow, 3.7), P(hip, fLow, 4.2, uLow, 3.5)], SASH_SHADE, 0.6);
      line(ctx, [P(hip, fLow, -4.3, uLow, 1.9), P(hip, fLow, 4.3, uLow, 1.6)], GOLD_TRIM, 1.2);
      const boss = P(hip, fLow, 2.4, uLow, 1.8);
      fillWith(ctx, GOLD_TRIM, () => circle(ctx, boss.x, boss.y, 1.7)); fillWith(ctx, SASH, () => circle(ctx, boss.x, boss.y, 0.75));
      // brass collar and a string of heavy beads
      line(ctx, [P(neck, fUp, -2.6, uUp, 0.0), P(neck, fUp, 0.4, uUp, -1.4), P(neck, fUp, 2.6, uUp, -0.2)], GOLD_TRIM, 1.3);
      for (let i = 0; i <= 5; i++) { const q = mid(P(neck, fUp, 2.8, uUp, -1.0), P(spine, fLow, 3.6, uLow, 1.6), i / 5); fillWith(ctx, i % 2 ? '#3b1f16' : '#5d3020', () => circle(ctx, q.x, q.y, 0.85)); }
      for (const [k, a] of [[j.knF, j.anF], [j.knB, j.anB]]) { const d = norm(vsub(a, k)), n = { x: -d.y, y: d.x }, q = mid(k, a, 0.86); line(ctx, [vadd(q, vmul(n, 2)), vadd(q, vmul(n, -2))], k === j.knF ? GOLD_TRIM : GOLD_DARK, 1.5); }
      this.mail(ctx, j, (k) => k, true);
      this.head(ctx, j, (k) => k, true);
    });

    // the khanda, then the near arm over it
    local(ctx, () => this.khanda(ctx, j, flat));
    this.front.draw(ctx, bx, by, bw, bh, (g, tone) => local(g, () => {
      if (ps.two > 0.5) fillWith(g, tone(SKIN_FAR), () => circle(g, j.haB.x, j.haB.y, 1.8));
      arm(g, tone(SKIN), j.shF, j.elF, j.haF);
      cuff(g, tone(GOLD_TRIM), j.elF, j.haF);
      this.pauldron(g, j, tone, false);
    }), flat, rim, 0.42, null);
    if (!flat) local(ctx, () => {
      // a brass plate on the shoulder, an armlet, the ridges of the cuff
      const up = norm(vsub(j.shF, j.elF)), n = { x: -up.y, y: up.x };
      fillWith(ctx, GOLD_DARK, () => ellipse(ctx, j.shF.x + up.x * 0.6, j.shF.y + up.y * 0.6, 3.5, 3.1, Math.atan2(n.y, n.x)));
      fillWith(ctx, GOLD_TRIM, () => ellipse(ctx, j.shF.x + up.x * 0.9 - 0.3, j.shF.y + up.y * 0.9 - 0.4, 2.7, 2.2, Math.atan2(n.y, n.x)));
      const q = mid(j.shF, j.elF, 0.62); line(ctx, [vadd(q, vmul(n, 2.5)), vadd(q, vmul(n, -2.5))], GOLD_TRIM, 0.9);
      const d = norm(vsub(j.haF, j.elF)), m = { x: -d.y, y: d.x };
      for (const k of [0.5, 0.66]) { const r = mid(j.elF, j.haF, k); line(ctx, [vadd(r, vmul(m, 2.2)), vadd(r, vmul(m, -2.2))], GOLD_DARK, 0.5); }
      this.pauldron(ctx, j, (q) => q, true);
    });
  }

  /** The mask and the tall crown. `detail` paints what lies on top of the plain shapes. */
  protected head(g: CanvasRenderingContext2D, j: Joints, tone: (c: string) => string, detail: boolean) {
    if (!detail) fillWith(g, tone(SKIN_SHADE), () => capsule(g, vadd(j.neck, vmul(j.uUp, -1.4)), vadd(j.head, vmul(j.uUp, -0.8)), 3.0, 2.5));
    g.save();
    g.translate(j.head.x, j.head.y);
    g.rotate(j.headRot);
    g.translate(0, -1.6);
    if (!detail) {
      const brass = tone(GOLD_TRIM), dark = tone(GOLD_DARK);
      fillWith(g, tone('#15100f'), () => smoothClosed(g, [{ x: -1.4, y: -3.6 }, { x: -4.6, y: -1.8 }, { x: -5.2, y: 2 }, { x: -6.0, y: 6 }, { x: -2.6, y: 5 }, { x: -1.0, y: 1 }], 0.9)); // long hair behind
      fillWith(g, dark, () => ellipse(g, -2.2, -4.6, 2.2, 6.2, -0.12));        // the disc behind the crown, seen from the side
      fillWith(g, brass, () => smoothClosed(g, [                                  // the crown: three rising tiers
        { x: 3.6, y: -3.2 }, { x: 3.5, y: -5.4 }, { x: 2.7, y: -5.8 }, { x: 2.6, y: -8.4 }, { x: 1.9, y: -8.9 }, { x: 1.5, y: -11.6 }, { x: 0.3, y: -14.2 },
        { x: -1.0, y: -11.6 }, { x: -1.6, y: -8.9 }, { x: -2.6, y: -8.4 }, { x: -2.9, y: -5.8 }, { x: -3.8, y: -5.3 }, { x: -3.8, y: -3.0 },
      ], 0.35));
      fillWith(g, brass, () => smoothClosed(g, [                                  // the mask: heavy brow, hooked nose, bared jaw
        { x: 2.0, y: -3.6 }, { x: 4.1, y: -2.4 }, { x: 4.0, y: -0.9 }, { x: 5.3, y: 1.0 }, { x: 4.2, y: 1.7 }, { x: 4.7, y: 2.8 }, { x: 4.0, y: 4.4 },
        { x: 1.6, y: 5.0 }, { x: -0.8, y: 3.4 }, { x: -1.6, y: 0.4 }, { x: -1.0, y: -3.0 },
      ], 0.6));
      g.restore();
      return;
    }
    g.lineCap = 'round';
    for (const [x0, x1, y] of [[-3.7, 3.5, -3.5], [-2.7, 2.6, -5.8], [-1.6, 1.9, -8.8]]) line(g, [{ x: x0, y }, { x: x1, y: y - 0.15 }], GOLD_DARK, 0.6);
    fillWith(g, SASH, () => { circle(g, 1.9, -4.7, 0.7); circle(g, 1.2, -7.3, 0.55); });
    // a deep eye socket, a hot eye, the mouth with a tusk
    fillWith(g, '#1a0f0b', () => ellipse(g, 2.7, -0.9, 1.45, 0.95, 0.2));
    fillWith(g, this.state === 'idle' ? '#c9a35c' : '#ffb84a', () => ellipse(g, 3.0, -0.85, 0.7, 0.5, 0.2));
    line(g, [{ x: 1.0, y: -2.4 }, { x: 2.9, y: -2.1 }, { x: 4.1, y: -1.5 }], '#3a2410', 0.75);
    fillWith(g, '#2a120c', () => smoothClosed(g, [{ x: 4.4, y: 2.3 }, { x: 2.2, y: 2.5 }, { x: 1.4, y: 3.2 }, { x: 3.8, y: 3.8 }], 0.7));
    fillWith(g, '#f0e3c4', () => { g.moveTo(3.5, 3.7); g.lineTo(3.2, 1.7); g.lineTo(2.7, 3.5); g.closePath(); });
    line(g, [{ x: -0.6, y: 3.0 }, { x: 0.4, y: 0.6 }, { x: 0.2, y: -2.4 }], GOLD_DARK, 0.5);
    fillWith(g, GOLD_DARK, () => ellipse(g, -1.4, 2.4, 0.9, 1.7, 0.1)); fillWith(g, GOLD_TRIM, () => circle(g, -1.4, 3.1, 0.6)); // ear ornament
    g.restore();
  }

  /** Straight, broad, double-edged, wider toward a blunt point; a disc pommel with a spike. */
  protected khanda(g: CanvasRenderingContext2D, j: Joints, flat: string | null) {
    const v = vsub(j.swordTip, j.swordBase), L = Math.hypot(v.x, v.y) || 1, d = { x: v.x / L, y: v.y / L }, n = { x: -d.y, y: d.x };
    const at = (l: number, w: number) => vadd(vadd(j.swordBase, vmul(d, l)), vmul(n, w));
    const col = (c: string) => flat ?? c;
    polyFill(g, [at(0, 1.7), at(L * 0.55, 1.7), at(L * 0.86, 2.5), at(L, 0.9), at(L + 1, 0), at(L, -0.9), at(L * 0.86, -2.5), at(L * 0.55, -1.7), at(0, -1.7)], col('#b9b4ad'));
    polyFill(g, [at(0, -1.7), at(L * 0.55, -1.7), at(L * 0.86, -2.5), at(L, -0.9), at(L + 1, 0), at(L * 0.8, 0), at(0, 0)], col('#e9e4d8')); // the lit half
    line(g, [at(2, 0), at(L * 0.9, 0)], col('#7d7873'), 0.5);
    const end = vadd(j.pommel, vmul(d, -1));
    fillWith(g, col('#2e1d16'), () => capsule(g, end, j.swordBase, 1.25, 1.3));
    fillWith(g, col(GOLD_DARK), () => capsule(g, at(0, 3.3), at(0, -3.3), 1.0, 1.0));
    line(g, [at(-0.2, 3.2), at(-0.2, -3.2)], col(GOLD_TRIM), 0.8);
    fillWith(g, col(GOLD_TRIM), () => circle(g, end.x, end.y, 2.0));
    line(g, [end, vadd(end, vmul(d, -3.6))], col(GOLD_TRIM), 0.9);
  }
}
