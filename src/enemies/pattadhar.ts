import { Vec, clamp, easeInOut, easeOutCubic, lerp, rand, vadd, vmul, vsub } from '../core/math';
import { FALLEN } from '../combat/kills';
import { sfx } from '../core/audio';
import type { Hitbox } from '../combat/hitbox';
import { CustomFx, SlashArc } from '../render/fx';
import { Gait, Plant } from '../character/gait';
import { capsule, circle, ellipse, smoothClosed } from '../character/shapes';
import { IDLE, Joints, Pose, mixPose, solve } from '../character/skeleton';
import { GOLD_DARK, GOLD_TRIM, P, RimLayer, arm, fillWith, leg, line, mid, norm, polyFill, torsoVeer } from '../character/warrior';
import { Col, DT, Enemy, HitResult } from './enemy';
import { Blow, Key, STAMP, STEP, choke, drawing } from './keyed';
import type { Champion, Threat } from './champion';
import type { World } from '../world';

/**
 * Pattadhar, the second champion: a lean man in a studded coat with a patta on each arm, the long straight sword whose
 * hilt is a steel gauntlet to the elbow. There is no wrist in it. Blade and forearm are one piece, so every blow comes
 * from the shoulder and the turn of the body, and one arm's cut winds up the other's.
 *
 * He is a rhythm to be learnt: right, left, right, one every half second, the front foot lifting before each.
 *   - the string: two or three quick cuts, then both swords together from over his head;
 *   - the wheel: arms flung wide he spins forward, five turns at an even beat. Deflect them all, or be elsewhere.
 *     At the end of it he is giddy, and wide open;
 *   - both points drawn back to his hips: a lunge (perilous; step into it);
 *   - pressed hard he springs back out of reach.
 */
const SCALE = 1.12;
const READY: Partial<Pose> = { lean: 0.12, chest: 0.06, head: -0.06, armF: 0.2, elbF: 1.3, armB: 0.85, elbB: 1.35, twist: -0.35, eye: 1 };
const RIGHT_UP: Partial<Pose> = { lean: -0.12, chest: -0.1, head: 0.1, armF: 2.75, elbF: 1.15, armB: 0.95, elbB: 0.75, twist: -1.05, eye: 1 };
const RIGHT_CUT: Partial<Pose> = { lean: 0.38, chest: 0.12, head: -0.2, armF: 1.28, elbF: 0.06, armB: -0.75, elbB: 1.0, twist: 0.8, eye: 1 };
const LEFT_UP: Partial<Pose> = { lean: -0.02, chest: -0.04, head: 0.02, armF: 0.1, elbF: 0.8, armB: 2.7, elbB: 1.15, twist: 0.95, eye: 1 };
const LEFT_CUT: Partial<Pose> = { lean: 0.4, chest: 0.12, head: -0.2, armF: -0.8, elbF: 1.0, armB: 1.32, elbB: 0.06, twist: -0.85, eye: 1 };
const BOTH_UP: Partial<Pose> = { lean: -0.2, chest: -0.18, head: 0.18, armF: 2.95, elbF: 0.75, armB: 2.75, elbB: 0.95, twist: -0.1, eye: 1 };
const HIPS: Partial<Pose> = { lean: 0.46, chest: 0.12, head: -0.34, armF: -1.05, elbF: 1.75, armB: -0.85, elbB: 1.7, twist: -0.5, eye: 1 };
const WOUND: Partial<Pose> = { lean: 0.06, chest: 0.04, head: 0.0, armF: 1.9, elbF: 0.75, armB: 1.5, elbB: 1.0, twist: 1.3, eye: 1 };

/** the wheel: from one turn to the next, and how many */
const TURN = 18, TURNS = 5;
const chain = (up: Partial<Pose>, cut: Partial<Pose>, past: Partial<Pose>): Key[] => [
  { t: 0, p: READY, hip: 17.4, hx: 2, f: [12, 0], b: [-8, 0] },
  { t: 6, p: up, hip: 18, hx: 0.6, f: [11, 1], b: [-9, 0], ease: easeOutCubic },
  { t: 17, p: { ...up, lean: (up.lean ?? 0) + 0.02 }, hip: 18.4, hx: 1.2, f: [15, 5.5], b: [-9, 0], ease: easeInOut },
  { t: 21, p: { ...up, lean: 0.14 }, hip: 17, hx: 3.6, f: [17, 0], b: [-8.5, 0], ease: easeInOut },
  { t: 26, p: cut, hip: 16, hx: 5.2, f: [17, 0], b: [-8, 0] },
  { t: 30, p: past, hip: 15.8, hx: 5.2, f: [17, 0], b: [-8, 0], ease: easeOutCubic },
  { t: 38, p: past, hip: 16, hx: 4.8, f: [16, 0], b: [-8, 0] },
  { t: 56, p: READY, hip: 18.4, hx: 2, f: [12, 0], b: [-7.5, 0], ease: easeInOut },
];
const RIGHT_PAST: Partial<Pose> = { ...RIGHT_CUT, lean: 0.44, armF: 0.45, elbF: 0.1 }, LEFT_PAST: Partial<Pose> = { ...LEFT_CUT, lean: 0.44, armB: 0.5, elbB: 0.1 };
const BLOWS: Record<string, Blow> = {
  right: {
    hit: 38, next: 43, end: 68, dmg: 13, box: { ox: -4, oy: -52, w: 66, h: 48 }, arc: [-2.1, 0.7],
    keys: [
      { t: 0, p: READY, hip: 18.4, f: [9, 0], b: [-9, 0] },
      { t: 12, p: RIGHT_UP, hip: 19.2, hx: -1.6, f: [8, 0], b: [-9, 0], ease: easeInOut },
      { t: 18, p: { ...RIGHT_UP, lean: -0.15 }, hip: 19, hx: -2, f: [8, 0], b: [-9, 0] },
      { t: 28, p: { ...RIGHT_UP, lean: -0.12 }, hip: 19.4, hx: -0.6, f: [13, 6], b: [-9, 0], ease: easeInOut },
      { t: 33, p: { ...RIGHT_UP, lean: 0.1, twist: -0.6 }, hip: 17.4, hx: 3.4, f: [17, 0], b: [-8.5, 0], ease: easeInOut },
      { t: 38, p: RIGHT_CUT, hip: 16, hx: 5.2, f: [17, 0], b: [-8, 0] },
      { t: 42, p: RIGHT_PAST, hip: 15.8, hx: 5.2, f: [17, 0], b: [-8, 0], ease: easeOutCubic },
      { t: 50, p: RIGHT_PAST, hip: 16, hx: 4.8, f: [16, 0], b: [-8, 0] },
      { t: 68, p: READY, hip: 18.4, hx: 2, f: [12, 0], b: [-7.5, 0], ease: easeInOut },
    ],
  },
  left: { hit: 26, next: 31, end: 56, dmg: 13, box: { ox: -4, oy: -52, w: 66, h: 48 }, arc: [-2.1, 0.7], keys: chain(LEFT_UP, LEFT_CUT, LEFT_PAST) },
  again: { hit: 26, next: 31, end: 56, dmg: 13, box: { ox: -4, oy: -52, w: 66, h: 48 }, arc: [-2.1, 0.7], keys: chain(RIGHT_UP, RIGHT_CUT, RIGHT_PAST) },
  // both together, over the crown: the end of what he has to say
  both: {
    hit: 44, next: 999, end: 92, dmg: 22, heavy: true, box: { ox: -4, oy: -60, w: 70, h: 60 }, arc: [-2.3, 0.8],
    keys: [
      { t: 0, p: READY, hip: 17.4, hx: 2, f: [12, 0], b: [-8, 0] },
      { t: 14, p: BOTH_UP, hip: 19.6, hx: -1.6, f: [8, 0], b: [-9, 0], ease: easeInOut },
      { t: 24, p: { ...BOTH_UP, lean: -0.24 }, hip: 19.6, hx: -2, f: [8, 0], b: [-9, 0] },
      { t: 34, p: { ...BOTH_UP, lean: -0.26 }, hip: 20.2, hx: -0.8, f: [14, 7], b: [-9, 0], ease: easeInOut },
      { t: 39, p: { ...BOTH_UP, lean: 0.08, armF: 2.7, armB: 2.55 }, hip: 17.4, hx: 4, f: [18, 0], b: [-8, 0], ease: easeInOut },
      { t: 44, p: { lean: 0.6, chest: 0.2, head: -0.3, armF: 1.25, elbF: 0.05, armB: 1.4, elbB: 0.05, twist: 0.1, eye: 1 }, hip: 14.6, hx: 6, f: [18, 0], b: [-7.5, 0] },
      { t: 49, p: { lean: 0.72, chest: 0.26, head: -0.34, armF: 0.55, elbF: 0.08, armB: 0.7, elbB: 0.08, twist: 0.1, eye: 1 }, hip: 13.4, hx: 6, f: [18, 0], b: [-7.5, 0], ease: easeOutCubic },
      { t: 72, p: { lean: 0.66, chest: 0.24, head: -0.24, armF: 0.55, elbF: 0.12, armB: 0.7, elbB: 0.14, twist: 0.1, eye: 1 }, hip: 13.8, hx: 5.6, f: [18, 0], b: [-7.5, 0], ease: easeInOut },
      { t: 92, p: READY, hip: 18.4, hx: 2, f: [12, 0], b: [-7.5, 0], ease: easeInOut },
    ],
  },
  lunge: {
    hit: 50, next: 999, end: 100, dmg: 24, heavy: true, box: { ox: 4, oy: -44, w: 78, h: 22 },
    keys: [
      { t: 0, p: READY, hip: 18.4, f: [9, 0], b: [-9, 0] },
      { t: 16, p: HIPS, hip: 13.4, hx: -3, f: [9, 0], b: [-11, 0], ease: easeInOut },
      { t: 30, p: { ...HIPS, armF: -1.12, armB: -0.92 }, hip: 12.8, hx: -3.6, f: [9, 0], b: [-11, 0], ease: easeInOut },
      { t: 40, p: { ...HIPS, lean: 0.42 }, hip: 14.6, hx: -1.6, f: [15, 6], b: [-11, 0], ease: easeInOut },
      { t: 45, p: { ...HIPS, lean: 0.6 }, hip: 14, hx: 4, f: [20, 0], b: [-10, 1], ease: easeInOut },
      { t: 50, p: { lean: 0.78, chest: 0.18, head: -0.5, armF: 1.5, elbF: 0.02, armB: 1.62, elbB: 0.02, twist: 0.1, eye: 1 }, hip: 12.8, hx: 7, f: [20, 0], b: [-11, 0] },
      { t: 74, p: { lean: 0.8, chest: 0.2, head: -0.46, armF: 1.44, elbF: 0.04, armB: 1.56, elbB: 0.04, twist: 0.1, eye: 1 }, hip: 12.6, hx: 7, f: [20, 0], b: [-11, 0] },
      { t: 100, p: READY, hip: 18.4, hx: 2.4, f: [13, 0], b: [-8, 0], ease: easeInOut },
    ],
  },
  wheel: {
    hit: 42, next: 999, end: 42 + TURN * (TURNS - 1) + 84, dmg: 10, box: { ox: -64, oy: -50, w: 128, h: 30 },
    keys: [
      { t: 0, p: READY, hip: 18.4, f: [9, 0], b: [-9, 0] },
      { t: 15, p: WOUND, hip: 15.6, hx: -1, f: [9, 0], b: [-9, 0], ease: easeInOut },
      { t: 22, p: { ...WOUND, twist: 1.4 }, hip: 15.2, hx: -1.2, f: [9, 0], b: [-9, 0] },
      { t: 32, p: { ...WOUND, twist: 1.2 }, hip: 17, hx: 0, f: [14, 6], b: [-9, 0], ease: easeInOut },
      { t: 37, p: { lean: 0.08, chest: 0, head: 0, armF: 0.4, elbF: 0.3, armB: 0.6, elbB: 0.4, twist: 0.2, eye: 1 }, hip: 17.4, hx: 1, f: [10, 0], b: [-9, 0] },
    ],
  },
};
const STRINGS: { blows: string[]; near: number; far: number }[] = [
  { blows: ['right', 'left', 'again', 'both'], near: 2, far: 0.4 },
  { blows: ['right', 'left', 'both'], near: 1.8, far: 0.4 },
  { blows: ['right', 'left'], near: 1.1, far: 0.2 },
  { blows: ['wheel'], near: 0.9, far: 2.2 },
  { blows: ['lunge'], near: 0.6, far: 2.4 },
];

const REEL: Key = { t: 0, p: { lean: -0.3, chest: -0.14, head: 0.24, armF: 1.7, elbF: 0.8, armB: -0.9, elbB: 0.5, twist: -0.5, eye: 3 }, hip: 18.2, hx: -3, f: [5, 0], b: [-12, 0] };
/** on one knee, held up by both points in the ground */
const BROKEN: Key = { t: 0, p: { lean: 0.56, chest: 0.22, head: 0.2, armF: 0.62, elbF: 0.06, armB: 0.3, elbB: 0.08, twist: -0.1, eye: 3 }, hip: 11.4, hx: -1, f: [9, 0], b: [-9, 0] };
const SEIZED: Key = { t: 0, p: { lean: -0.12, chest: -0.1, head: 0.3, armF: 0.1, elbF: 0.2, armB: 1.0, elbB: 1.2, twist: -0.2, eye: 3 }, hip: 18.4, f: [5, 0], b: [-6, 0] };
/** the two swords crossed in front of his face */
const CROSSED: Key = { t: 0, p: { lean: 0.04, chest: 0.02, head: 0.0, armF: 0.85, elbF: 1.65, armB: 1.0, elbB: 1.15, twist: -0.1, eye: 1 }, hip: 17, hx: -1, f: [9, 0], b: [-10, 0] };
const SPRING: Key[] = [
  { t: 0, p: { ...READY, lean: 0.3 }, hip: 13, f: [8, 0], b: [-8, 0] },
  { t: 7, p: { ...READY, lean: -0.1, armF: 0.6, armB: 1.2 }, hip: 19, f: [12, 6], b: [-4, 5], ease: easeOutCubic },
  { t: 24, p: { ...READY, lean: 0.24 }, hip: 14.6, hx: -1, f: [10, 0], b: [-9, 0], ease: easeInOut },
];

const COAT = '#2a2f4a', COAT_DARK = '#191c30', LINING = '#b98a3a', SASH = '#b0301f', SASH_DARK = '#6d1912', TROUSER = '#c7b48c', TROUSER_FAR = '#86785b', SKIN = '#8a5a3c', SKIN_FAR = '#5a3a27';
const STEEL = '#c3c7cd', STEEL_HI = '#f4f6f8', STEEL_DARK = '#72757e', BRASS = '#a9772f', BRASS_DARK = '#5e3f17', BRASS_HI = '#eac77c', HAIR = '#17110f';

export class Pattadhar extends Enemy implements Champion {
  private gait = new Gait(); private plant = new Plant();
  private pose: Pose = IDLE; private joints: Joints = solve(IDLE); perches() { return this.shoulders(this.joints, SCALE); } private from: Pose = IDLE;
  private blend = 99; private blendLen = 7; private key = '';
  private clock = 0; private drawnFacing = 1; private lead = true;
  private string: string[] = []; private idx = 0; private hold = 0; private cd = 40; private last = -1; private jolt = 0;
  private acting = false; private final = false; private pressed = 0;
  /** the wheel: where round he is (radians), null when he is not in it */
  private spin: number | null = null;
  private lag = 0;
  private far = new RimLayer(0.6); private body = new RimLayer(0.6); private front = new RimLayer(0.6);

  constructor(x: number, y: number) {
    super(x, y, 20, 52, 400);
    this.name = 'Pattadhar'; this.killName = 'padati'; this.killScale = SCALE;
    this.isBoss = true; this.lives = 1;
    this.poiseMax = 99999; this.kbResist = 0.8;
    this.vitalityMult = 0.36; this.staggerKeepsVitality = true;
    this.postureMax = 430; this.postureRegen = 18; this.postureDelay = 45;
    this.answerPostureMult = 0.8; this.guardPostureMult = 0.8;
    this.deflectStagger = 0; this.guardSkill = 0.3; this.deflectSkill = 0.25;
    this.guardStates = ['stance', 'guard']; this.guardLen = 18;
    this.chakraDrop = 50; this.markLift = 16;
    this.pinName = 'Swords Pinned';
  }
  get marks() { return 1; }
  get beaten() { return this.dead; }
  get ready() { return this.state === 'stance'; }
  get lands() { return this.state === 'blow' && this.strikes(this.timeline(this.t - 1)) && this.timeline(this.t - 1) !== this.timeline(this.t - 2); }
  recoverState() { return 'stance'; }
  brokenLen() { return 160; }

  // ───────────────────────────────────────────── blows
  wait(frames: number) { this.cd = frames; }
  act(blows: string[]) { this.acting = true; this.start(blows.map((b) => (b === 'whirl' ? 'wheel' : b))); }
  private start(blows: string[]) { this.string = blows; this.idx = 0; this.lead = this.joints.anF.x >= this.joints.anB.x; this.blow(); }
  private begin(w: World, blows: string[]) { this.facePlayer(w); this.start(blows); }
  private blow() {
    const n = this.string[this.idx];
    this.hold = this.acting ? 0 : n === 'both' ? [0, 0, 12, 22][Math.floor(Math.random() * 4)] : n === 'right' && Math.random() < 0.35 ? 10 : 0;
    this.newAttack(); this.setState('blow');
  }
  private get current(): Blow { return BLOWS[this.string[this.idx]] ?? BLOWS.right; }
  private get wheel() { return this.string[this.idx] === 'wheel'; }
  private timeline(t = this.t): number { const still = this.current.hit - STEP; return t <= still ? t : Math.max(still, t - this.hold); }
  /** does something land on this frame of the blow? */
  private strikes(t: number) { const h = this.current.hit; return this.wheel ? t >= h && t <= h + TURN * (TURNS - 1) && (t - h) % TURN === 0 : t === h; }
  threat(): Threat | null {
    if (this.state !== 'blow') return null;
    const t = this.timeline(), b = this.current, still = b.hit - STEP, wait = this.t <= still ? this.hold : t === still ? Math.max(0, this.hold - (this.t - still)) : 0;
    if (t < b.hit) return { in: b.hit - t + wait, answer: this.string[this.idx] === 'lunge' ? 'stamp' : 'deflect' };
    if (this.wheel && t < b.hit + TURN * (TURNS - 1)) return { in: TURN - ((t - b.hit) % TURN), answer: 'deflect' };
    return null;
  }

  onParried(w: World, hb?: Hitbox) {
    const last = this.idx >= this.string.length - 1 && (!this.wheel || this.timeline() >= this.current.hit + TURN * (TURNS - 1) - 2);
    super.onParried(w, hb);
    this.jolt = 1;
    if (last && this.state === 'blow') this.stagger(this.wheel ? 74 : 46);
  }
  onDeflectSen(w: World) { this.begin(w, ['left']); }
  afterGuard(w: World) { if (this.distX(w) < 95 && Math.random() < 0.5) this.begin(w, ['left', 'both']); else this.setState('stance'); }
  receiveHit(hb: Hitbox, w: World): HitResult {
    const r = super.receiveHit(hb, w);
    if (r === 'hit' && !this.dead && this.state === 'stance' && ++this.pressed >= 3) { this.pressed = 0; this.setState('spring'); }
    return r;
  }
  die(w: World) { if (!this.final) { this.hp = 1; if (this.state !== 'broken') this.postureBreak(w); return; } super.die(w); }
  deathblow(w: World) { this.final = true; super.deathblow(w); }

  // ───────────────────────────────────────────── deciding
  update(w: World) { super.update(w); this.animate(); }
  think(w: World) {
    const adx = this.distX(w);
    switch (this.state) {
      case 'idle': this.vx = 0; if (this.notices(w, 300, 130)) this.setState('stance'); break;
      case 'stance': {
        this.facePlayer(w); this.vx = 0;
        if (this.invuln) break; // (an entrance)
        this.acting = false; this.engaged = this.engaged || !w.battle;
        if (w.player.state === 'dead') break;
        // light on his feet: in and out of reach, never quite still
        const want = 84 + Math.sin(this.clock * 0.045) * 14;
        if (adx > want + 14) this.vx = this.facing * (adx > 200 ? 170 : 96); else if (adx < want - 22) this.vx = -this.facing * 74;
        if (--this.cd <= 0 && adx < 230 && this.distY(w) < 90 && this.grounded) this.begin(w, this.choose(adx > 118));
        break;
      }
      case 'blow': this.strike(w); break;
      case 'spring':
        if (this.t === 7) { this.vy = -230; this.grounded = false; sfx.play('jump', 0.8); w.particles.dust(this.cx, this.feetY, 7, this.facing); }
        this.vx = this.t >= 7 && this.t < 22 ? -this.facing * 330 : 0;
        if (this.t >= 30) { this.cd = 10; this.setState('stance'); }
        break;
      case 'flinch': this.setState('stance'); break;
      case 'stagger': if (this.t >= this.staggerFrames) { this.cd = 20; this.setState('stance'); } break;
    }
  }
  private choose(far: boolean): string[] {
    const opts = STRINGS.map((s, i) => ({ i, k: (far ? s.far : s.near) * (i === this.last ? 0.3 : 1) }));
    let r = Math.random() * opts.reduce((a, o) => a + o.k, 0);
    for (const o of opts) if ((r -= o.k) <= 0) { this.last = o.i; return STRINGS[o.i].blows; }
    return STRINGS[0].blows;
  }

  private strike(w: World) {
    const name = this.string[this.idx], b = this.current, t = this.timeline(), still = b.hit - STEP, moved = t !== this.timeline(this.t - 1) || this.t === 0, end = this.wheel ? b.hit + TURN * (TURNS - 1) : b.hit;
    this.vx = 0; this.pressed = 0;
    if (t < still) this.facePlayer(w);
    if (name === 'lunge' && this.t === 1) this.announcePerilous('thrust', b.hit + this.hold);
    const gap = this.distX(w) - (name === 'lunge' ? 58 : 46), ahead = (w.player.cx - this.cx) * this.facing > 0;
    if (moved && ahead && t >= still + 3 && t <= b.hit - (name === 'lunge' ? 0 : STAMP)) this.vx = this.facing * clamp(gap * 9, 0, name === 'lunge' ? 560 : this.wheel ? 200 : 330);
    if (moved && t === still + 1) sfx.play('cloth', 0.8);
    if (moved && t === b.hit - STAMP) { sfx.play('land', 0.7); w.particles.dust(this.cx + this.facing * 18, this.feetY, 5, -this.facing); }
    if (this.wheel) {
      if (t >= b.hit - 4 && t <= end + 4) {
        if (t < end) this.vx = ahead || t % TURN > 6 ? this.facing * clamp((this.distX(w) - 30) * 6, 0, 176) : 0;
        if (moved && (t - b.hit + TURN) % TURN === TURN - 3) sfx.play('swish', 1);
        if (t % 3 === 0) w.particles.dust(this.cx + rand(-14, 14), this.feetY, 1, -this.facing);
      }
      if (moved && this.strikes(t)) { this.newAttack(); if (!ahead && t < end) this.facePlayer(w); }
      if (t >= b.hit && t < end + 4 && (t - b.hit) % TURN < 4) this.emit(w, b.box.ox, b.box.oy, b.box.w, b.box.h, { damage: b.dmg, kbx: this.facing * 70, hitstop: 4, kind: 'slash', shake: 0.14 });
    } else {
      if (moved && t === b.hit - 2) sfx.play(b.heavy ? 'swishHeavy' : 'swish', 1);
      if (moved && t === b.hit && b.arc) {
        const at = (a: number) => (this.facing > 0 ? a : Math.PI - a), [a0, a1] = b.arc;
        w.fx.push(new SlashArc(this.cx + this.facing * 12, this.feetY - 30, 45, at(a0), at(a1), b.heavy ? 8 : 5.5, 0.15, '#eef2f6'));
        if (b.heavy) w.fx.push(new SlashArc(this.cx + this.facing * 4, this.feetY - 32, 40, at(a0 - 0.2), at(a1 - 0.25), 6, 0.17, '#eef2f6'));
      }
      if (moved && t === b.hit && name === 'lunge') { const x = this.cx, y = this.feetY - 32, d = this.facing; w.fx.push(new CustomFx(0.2, (c, k) => { c.globalAlpha *= 1 - k; c.strokeStyle = '#f4f6f8'; c.lineCap = 'round'; for (const o of [-3, 4]) { c.lineWidth = 3 * (1 - k) + 0.5; c.beginPath(); c.moveTo(x - d * 30, y + o); c.lineTo(x + d * (78 + 16 * k), y + o); c.stroke(); } })); }
      if (t >= b.hit && t < b.hit + 4) this.emit(w, b.box.ox, b.box.oy, b.box.w, b.box.h, name === 'lunge'
        ? { damage: b.dmg, unblockable: true, parryable: true, perilous: 'thrust', kind: 'thrust', kbx: this.facing * 240, kby: -160, hitstop: 7, shake: 0.32 }
        : { damage: b.dmg, kbx: this.facing * (b.heavy ? 240 : 130), hitstop: b.heavy ? 7 : 4, kind: 'slash', shake: b.heavy ? 0.28 : 0.15 });
      if (b.heavy && moved && t === b.hit + 3) { sfx.play('land', 1); w.particles.dust(this.cx + this.facing * 40, this.feetY, 8); w.particles.sparks(this.cx + this.facing * 44, this.feetY - 2, 6, '#ffe2ad', -Math.PI / 2, 1.6, 200); }
    }
    if (this.idx < this.string.length - 1 && t >= b.next) {
      if (this.distX(w) < 135 && w.player.state !== 'dead') { this.idx++; this.facePlayer(w); this.blow(); return; }
      this.string = this.string.slice(0, this.idx + 1);
    }
    if (t >= b.end) { this.cd = Math.round(rand(24, 52)); this.setState('stance'); }
  }

  // ───────────────────────────────────────────── moving
  private animate() {
    this.clock++; this.jolt *= 0.84;
    const s = this.dead ? 'dead' : this.mien, sl = !this.dead && this.slain?.kill.foe ? this.slain : null, held = !this.dead && (this.seized > 0 || !!this.slain), afoot = !held && (s === 'stance' || s === 'idle');
    const key = sl ? 'slain' : held ? 'held' : s === 'blow' ? `blow:${this.idx}:${this.string[this.idx]}` : afoot ? 'afoot' : s;
    if (key !== this.key) { this.key = key; this.from = this.pose; this.blend = 0; this.blendLen = sl ? 7 : s === 'dead' ? 22 : s === 'stagger' || s === 'guard' ? 4 : s === 'broken' ? 14 : afoot ? 12 : 5; }
    const b = this.current, tl = this.timeline(), over = b.hit + TURN * (TURNS - 1), wheeling = !held && s === 'blow' && this.wheel && tl >= b.hit - 5;
    this.spin = wheeling && tl < over + 6 ? ((tl - b.hit) / TURN) * Math.PI * 2 : null;
    let target: Pose;
    if (afoot) {
      target = this.gait.update({ cx: this.cx / SCALE, vx: (this.x - this.px) / DT / SCALE, facing: this.facing, dt: DT, time: this.clock / 60, ready: s === 'stance' ? 1 : 0, sneaking: false, crouching: false }, this.joints);
      const br = Math.sin(this.clock * 0.06) * 0.04;
      if (s === 'stance') Object.assign(target, { armF: 0.2 + br, elbF: 1.3, armB: 0.85 - br, elbB: 1.35, twist: -0.35, lean: target.lean * 0.7 + 0.03 });
      else Object.assign(target, { armF: -0.12, elbF: 0.22 + br, armB: 0.16, elbB: 0.2, twist: -0.3 }); // points to the ground
      if (this.dazed > 0) choke(target, this.clock);
    } else {
      this.gait.release();
      if (this.spin !== null) {
        const c = Math.cos(this.spin), q = Math.sin(this.spin), tip = 0.05 + 0.05 * q;
        target = drawing([{ t: 0, p: { lean: tip, chest: 0, head: -0.04, armF: 1.45, elbF: 0.05, armB: -1.45, elbB: 0, twist: 0.3 * q, eye: 1 }, hip: 17.6, f: [8 * Math.abs(c) + 1, Math.max(0, q) * 3.4], b: [-7 * Math.abs(c) - 1, Math.max(0, -q) * 3.4] }], 0, true);
      } else if (wheeling) { // the world goes on turning without him
        const u = (tl - over - 6) / 78, r = Math.sin(tl * 0.17) * (1 - u);
        target = drawing([{ t: 0, p: { lean: 0.24 + 0.2 * r, chest: 0.12, head: 0.16 - 0.24 * r, armF: 0.5 - 0.3 * r, elbF: 0.3, armB: -0.3 - 0.4 * r, elbB: 0.5, twist: 0.4 * r, eye: 3 }, hip: 16.2 + r, hx: 2.4 * r, f: [9 + 2 * r, 0], b: [-9 + r, 0] }], 0, this.lead);
      } else target = sl ? drawing(sl.kill.foe!, sl.t, this.lead) : s === 'dead' ? FALLEN[this.fell ?? 'face'] : held ? drawing([SEIZED], 0, this.lead) : s === 'blow' ? drawing(b.keys, tl, this.lead)
        : s === 'spring' ? drawing(SPRING, this.t, this.lead) : s === 'guard' ? drawing([CROSSED], 0, this.lead) : s === 'stagger' ? drawing([REEL], 0, this.lead) : drawing([BROKEN], 0, this.lead);
    }
    this.blend++;
    const k = clamp(this.blend / this.blendLen, 0, 1), out = k < 1 && this.spin === null ? mixPose(this.from, target, easeInOut(k)) : { ...target };
    if (this.jolt > 0.02 && this.spin === null) { out.lean -= 0.16 * this.jolt; out.armF += 0.3 * this.jolt; out.armB += 0.2 * this.jolt; out.head += 0.1 * this.jolt; }
    out.ground = false; out.roll = 1; out.two = 0;
    if (afoot) this.gait.resolve(out);
    if (s === 'blow' && !held && !wheeling) this.plant.update(out, this.joints, this.cx / SCALE, this.facing, (this.px + this.w / 2) / SCALE, this.drawnFacing, { free: this.lead ? 0 : 1 }); else this.plant.release();
    this.lag = lerp(this.lag, clamp(((this.x - this.px) * this.facing) / DT / 140, -1, 1.4), 0.14);
    this.drawnFacing = this.facing; this.pose = out;
    const j = this.joints = solve(out);
    if (this.spin === null) for (const [el, ha] of [['elF', 'haF'], ['elB', 'haB']] as const) { // the points rest on the ground, never in it
      const o = j[el], h = j[ha], v = vsub(h, o), l = Math.hypot(v.x, v.y) || 1, R = l + 35.5, room = -0.8 - o.y;
      if (o.y + (v.y / l) * R <= -0.8 || room >= R) continue;
      const q = clamp(room / R, -1, 1), a = Math.asin(q), s = v.x < 0 ? -1 : 1;
      j[ha] = { x: o.x + s * Math.cos(a) * l, y: o.y + Math.sin(a) * l };
    }
    if (this.spin !== null) { // both arms straight out, seen as they go round
      const c = Math.max(0.12, Math.abs(Math.cos(this.spin))), q = Math.sin(this.spin), put = (sh: Vec, d: number, dip: number): [Vec, Vec] => [{ x: sh.x + d * 7.4 * c, y: sh.y + 1.2 + dip }, { x: sh.x + d * 14.4 * c, y: sh.y + 1.8 + dip * 2 }];
      [j.elF, j.haF] = put(j.shF, 1, q * 0.9); [j.elB, j.haB] = put(j.shB, -1, -q * 0.9);
    }
  }

  // ───────────────────────────────────────────── drawing
  drawBody(ctx: CanvasRenderingContext2D, fx: number, fy: number, c: Col) {
    const j = this.joints, probe = c('#123456'), flat = probe === '#123456' ? null : probe, spin = this.spin, turn = spin !== null && Math.cos(spin) < 0 ? -1 : 1;
    const local = (g: CanvasRenderingContext2D, fn: () => void) => { g.save(); g.translate(fx, fy); g.scale(this.facing * SCALE * turn, SCALE); fn(); g.restore(); };
    const bx = fx - 90, by = fy - 104, bw = 180, bh = 118, rim = '#f2d3a0', B = 1.08;
    if (spin !== null && !flat) this.ring(ctx, fx, fy, true);

    this.far.draw(ctx, bx, by, bw, bh, (g, tone) => local(g, () => {
      this.patta(g, j.elB, j.haB, tone, true, false);
      leg(g, tone, TROUSER_FAR, SKIN_FAR, j.hpB, j.knB, j.anB, j.toeB, j.tdB, B);
      arm(g, j.shB, j.elB, j.haB, tone(SKIN_FAR), B); fillWith(g, tone(COAT_DARK), () => capsule(g, j.shB, mid(j.shB, j.elB, 0.8), 3.1, 2.7));
      this.patta(g, j.elB, j.haB, tone, false, true);
    }), flat, rim, 0.3, null);
    if (!flat) local(ctx, () => this.pattaLines(ctx, j.elB, j.haB, true));

    const { hip, spine, chest, neck, fLow, fUp, uLow, uUp } = j, th = norm(vsub(j.knF, j.hpF)), tb = norm(vsub(j.knB, j.hpB));
    // the coat's skirts: two long panels that follow a leg each, thrown out flat when he spins
    const fly = spin !== null ? 1 : 0, L = 14.5, a = P(hip, fLow, 3.7, uLow, 1.6), b = P(hip, fLow, -3.9, uLow, 1.6), m = P(hip, fLow, 0.4, uLow, 1.2), w = Math.sin(this.clock * 0.09) * 0.6;
    const hang = (t: Vec, out: number): Vec => { const d = norm({ x: t.x * 0.7 - uLow.x * 0.35 - this.lag * 0.35, y: t.y * 0.7 - uLow.y * 0.35 + 0.15 }); return fly ? norm({ x: out * 1.5, y: 0.5 }) : d; };
    const hf = hang(th, 1), hb = hang(tb, -1);
    const near = [a, vadd(a, vadd(vmul(hf, L * 0.6), { x: 1.4, y: 0 })), vadd(a, vadd(vmul(hf, L), { x: 2.2 + w, y: 0 })), vadd(m, vadd(vmul(hf, L * (fly ? 0.7 : 1.02)), { x: -1.8 + w, y: 0.8 })), m];
    const back = [b, vadd(b, vadd(vmul(hb, L * 0.6), { x: -1.4, y: 0 })), vadd(b, vadd(vmul(hb, L), { x: -2.4 + w, y: 0 })), vadd(m, vadd(vmul(hb, L * (fly ? 0.7 : 1.0)), { x: 2.0 + w, y: 0.6 })), m];
    this.body.draw(ctx, bx, by, bw, bh, (g, tone) => local(g, () => {
      fillWith(g, tone(COAT_DARK), () => smoothClosed(g, back, 0.5));
      leg(g, tone, TROUSER, SKIN, j.hpF, j.knF, j.anF, j.toeF, j.tdF, B);
      torsoVeer(g, j, tone(COAT));
      fillWith(g, tone(COAT), () => smoothClosed(g, near, 0.5));
      this.head(g, j, tone, false);
    }), flat, rim, 0.44, 'rgba(60,60,110,0.24)');
    if (!flat) local(ctx, () => {
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      line(ctx, [near[1], near[2], near[3]], LINING, 1.2); line(ctx, [back[1], back[2], back[3]], LINING, 0.9);
      line(ctx, [mid(near[0], near[4], 0.5), mid(near[2], near[3], 0.5)], COAT_DARK, 0.6);
      // a thousand nails: rows of brass studs on the quilting
      for (let r = 0; r < 5; r++) for (let i = 0; i < 3; i++) { const o = r < 3 ? P(mid(chest, spine, r / 2), fUp, -2.6 + i * 2.5 + (r % 2) * 0.8, uUp, 0.4) : P(mid(a, m, 0.2 + i * 0.36), hf, (r - 2) * 4.2, fLow, 0.4); fillWith(ctx, r % 2 ? BRASS : BRASS_HI, () => circle(ctx, o.x, o.y, 0.42)); }
      line(ctx, [P(neck, fUp, 1.4, uUp, 0.2), P(chest, fUp, 2.7, uUp, -2.0), P(spine, fLow, 1.4, uLow, 0.8), P(hip, fLow, 0.6, uLow, 2.6)], LINING, 0.8); // where it closes
      // the sash, knotted at the back with its ends loose
      line(ctx, [P(hip, fLow, -3.7, uLow, 2.2), P(hip, fLow, 0, uLow, 1.8), P(hip, fLow, 3.7, uLow, 2.0)], SASH_DARK, 3.2); line(ctx, [P(hip, fLow, -3.7, uLow, 2.5), P(hip, fLow, 0, uLow, 2.1), P(hip, fLow, 3.7, uLow, 2.3)], SASH, 2.1);
      const kn = P(hip, fLow, -3.9, uLow, 2.1), q = 0.6 + this.lag * 0.5;
      for (const [len, o] of [[9, 0], [7, 0.35]]) { const s = Math.sin(this.clock * 0.11 + o * 5) * 0.8; line(ctx, [kn, { x: kn.x - len * q * 0.6, y: kn.y + len * 0.4 + s }, { x: kn.x - len * q - 1, y: kn.y + len * (1 - q * 0.45) - s }], o ? SASH_DARK : SASH, 1.8); }
      fillWith(ctx, SASH, () => circle(ctx, kn.x, kn.y, 1.5));
      this.head(ctx, j, (k) => k, true);
    });

    this.front.draw(ctx, bx, by, bw, bh, (g, tone) => local(g, () => {
      this.patta(g, j.elF, j.haF, tone, true, false);
      arm(g, j.shF, j.elF, j.haF, tone(SKIN), B); fillWith(g, tone(COAT), () => capsule(g, j.shF, mid(j.shF, j.elF, 0.8), 3.3, 2.8));
      this.patta(g, j.elF, j.haF, tone, false, true);
    }), flat, rim, 0.42, null);
    if (!flat) {
      local(ctx, () => { this.pattaLines(ctx, j.elF, j.haF, false); const q = mid(j.shF, j.elF, 0.72), d = norm(vsub(j.elF, j.shF)); line(ctx, [vadd(q, { x: -d.y * 2.8, y: d.x * 2.8 }), vadd(q, { x: d.y * 2.8, y: -d.x * 2.8 })], LINING, 0.9); });
      if (spin !== null) this.ring(ctx, fx, fy, false);
    }
  }

  /** What the eye keeps of two swords going round: the far half behind him, the near half before. */
  private ring(c: CanvasRenderingContext2D, fx: number, fy: number, behind: boolean) {
    const s = this.spin!, y = fy - 38, R = 58;
    c.save(); c.lineCap = 'butt';
    for (const o of [0, Math.PI]) for (let i = 0; i < 9; i++) {
      const a1 = (s + o) * this.facing - i * 0.2 * this.facing, a0 = a1 - 0.22 * this.facing, side = Math.sin((a0 + a1) / 2) < 0;
      if (side !== behind) continue;
      c.globalAlpha = 0.55 * (1 - i / 9); c.strokeStyle = i < 2 ? '#ffffff' : '#dfe6ee'; c.lineWidth = 7 * (1 - i / 10);
      c.beginPath(); c.ellipse(fx, y, R, 10, 0.03 * this.facing, Math.min(a0, a1), Math.max(a0, a1)); c.stroke();
    }
    c.restore();
  }

  /** The patta: a straight broad blade as long as his leg, and the gauntlet it grows out of, up to the elbow. */
  private patta(g: CanvasRenderingContext2D, el: Vec, ha: Vec, tone: (c: string) => string, blade: boolean, cuff: boolean) {
    const v = vsub(ha, el), len = Math.hypot(v.x, v.y) || 1, d = { x: v.x / len, y: v.y / len }, n = { x: -d.y, y: d.x }, k = clamp(len / 7.4, 0.12, 1), at = (l: number, w: number) => vadd(vadd(ha, vmul(d, l * k)), vmul(n, w));
    if (blade) polyFill(g, [at(1, 1.7), at(24, 1.55), at(31, 1.9), at(35.5, 0), at(31, -1.9), at(24, -1.55), at(1, -1.7)], tone(STEEL));
    if (cuff) {
      fillWith(g, tone(BRASS), () => smoothClosed(g, [vadd(vadd(el, vmul(d, 0.4)), vmul(n, 2.9)), vadd(mid(el, ha, 0.55), vmul(n, 2.3)), at(0.4, 2.7), at(3.4, 2.2), at(4.4, 0), at(3.4, -2.2), at(0.4, -2.7), vadd(mid(el, ha, 0.55), vmul(n, -2.3)), vadd(vadd(el, vmul(d, 0.4)), vmul(n, -2.9)), vadd(el, vmul(d, -0.6))], 0.7));
    }
  }
  private pattaLines(g: CanvasRenderingContext2D, el: Vec, ha: Vec, far: boolean) {
    const v = vsub(ha, el), len = Math.hypot(v.x, v.y) || 1, d = { x: v.x / len, y: v.y / len }, n = { x: -d.y, y: d.x }, k = clamp(len / 7.4, 0.12, 1), at = (l: number, w: number) => vadd(vadd(ha, vmul(d, l * k)), vmul(n, w));
    line(g, [at(5, 0), at(30, 0)], STEEL_DARK, 0.7);
    line(g, [at(5, -1.2), at(24, -1.1), at(31, -1.35), at(35, 0)], far ? STEEL : STEEL_HI, 0.6);
    for (const q of [0.12, 0.42]) { const p = mid(el, ha, q), r = 2.6 - q * 0.5; line(g, [vadd(p, vmul(n, r)), vadd(p, vmul(d, 0.5)), vadd(p, vmul(n, -r))], BRASS_DARK, 0.6); }
    line(g, [at(0.2, 2.5), at(0.8, 0), at(0.2, -2.5)], BRASS_DARK, 0.7); line(g, [at(3.2, 2.0), at(4.0, 0), at(3.2, -2.0)], BRASS_HI, 0.7);
    line(g, [vadd(el, vmul(n, -1.7)), at(-0.6, -1.7)], far ? BRASS : BRASS_HI, 0.6);
    fillWith(g, BRASS_DARK, () => ellipse(g, at(1.9, 0).x, at(1.9, 0).y, 0.9, 1.1, Math.atan2(d.y, d.x))); // a lion's face, small as a thumbnail
  }

  /** A tall steel cap with a crimson plume, a scarf wound under it, a lean face and a great curled moustache. */
  private head(g: CanvasRenderingContext2D, j: Joints, tone: (c: string) => string, detail: boolean) {
    if (!detail) fillWith(g, tone('#5d3a26'), () => capsule(g, vadd(j.neck, vmul(j.uUp, -1.2)), vadd(j.head, vmul(j.uUp, -0.6)), 2.2, 2.0));
    g.save(); g.translate(j.head.x, j.head.y); g.rotate(j.headRot); g.translate(0, -1.5);
    if (!detail) {
      const s = this.lag * 1.8, wv = Math.sin(this.clock * 0.1) * 0.7;
      fillWith(g, tone(SASH), () => smoothClosed(g, [{ x: -0.3, y: -9.8 }, { x: -3.2, y: -11.6 }, { x: -7.2 - s, y: -10.4 + wv }, { x: -10.4 - s * 1.6, y: -5.6 + wv }, { x: -7.4 - s, y: -6.8 }, { x: -3.0, y: -8.2 }], 0.9)); // the plume
      fillWith(g, tone(SASH_DARK), () => smoothClosed(g, [{ x: -2.2, y: -2.6 }, { x: -4.4, y: -1.8 }, { x: -5.4 - s * 0.6, y: 2.4 }, { x: -6.4 - s + wv, y: 7.2 }, { x: -3.8 - s * 0.7, y: 6.8 }, { x: -2.6, y: 2.2 }], 0.8));
      fillWith(g, tone(SKIN), () => smoothClosed(g, [{ x: 2.0, y: -3.2 }, { x: 3.3, y: -1.6 }, { x: 3.3, y: -0.6 }, { x: 4.6, y: 1.0 }, { x: 3.4, y: 1.5 }, { x: 3.3, y: 3.4 }, { x: 1.7, y: 4.3 }, { x: -0.5, y: 2.9 }, { x: -2.4, y: 0.9 }, { x: -2.5, y: -2.4 }], 0.8));
      fillWith(g, tone(SASH), () => smoothClosed(g, [{ x: 3.7, y: -1.7 }, { x: 4.2, y: -3.2 }, { x: 0.6, y: -4.2 }, { x: -4.2, y: -3.4 }, { x: -4.4, y: -1.4 }, { x: -1.4, y: -0.8 }, { x: 0.9, y: -1.7 }], 0.8));
      fillWith(g, tone(STEEL_DARK), () => smoothClosed(g, [{ x: 3.7, y: -3.2 }, { x: 3.0, y: -5.8 }, { x: 0.9, y: -8.2 }, { x: -0.2, y: -10.6 }, { x: -1.3, y: -8.2 }, { x: -3.4, y: -6.0 }, { x: -4.1, y: -3.2 }, { x: -0.2, y: -4.0 }], 0.6));
      g.restore(); return;
    }
    g.lineCap = 'round';
    line(g, [{ x: 2.4, y: -5.0 }, { x: 1.1, y: -7.0 }, { x: 0.2, y: -9.2 }], STEEL_HI, 0.7); line(g, [{ x: -1.2, y: -4.4 }, { x: -1.4, y: -7.0 }, { x: -0.6, y: -9.0 }], '#4b4e57', 0.6);
    line(g, [{ x: 3.7, y: -3.5 }, { x: -0.2, y: -4.4 }, { x: -4.0, y: -3.5 }], BRASS_HI, 0.8);
    line(g, [{ x: 3.8, y: -2.4 }, { x: 0.2, y: -3.0 }, { x: -4.0, y: -2.2 }], SASH_DARK, 0.6);
    line(g, [{ x: 1.3, y: -1.2 }, { x: 2.5, y: -1.2 }, { x: 3.4, y: -0.8 }], HAIR, 0.7);
    if (this.state === 'broken' || this.seized > 0 || this.dead) line(g, [{ x: 1.9, y: -0.3 }, { x: 3.0, y: -0.1 }], HAIR, 0.5);
    else { fillWith(g, '#efe4cf', () => ellipse(g, 2.5, -0.2, 0.85, 0.48, 0.1)); fillWith(g, HAIR, () => circle(g, 2.8, -0.18, 0.4)); }
    line(g, [{ x: 4.0, y: 1.7 }, { x: 2.6, y: 1.9 }, { x: 0.9, y: 2.4 }, { x: -0.6, y: 1.5 }, { x: -0.9, y: 0.2 }], HAIR, 0.95);
    line(g, [{ x: 2.9, y: 3.9 }, { x: 3.0, y: 4.9 }], HAIR, 0.8);
    fillWith(g, '#e6c36a', () => circle(g, -1.0, 2.6, 0.55)); line(g, [{ x: 2.9, y: -2.0 }, { x: 3.0, y: -1.3 }], '#d8562e', 0.5);
    g.restore();
    void GOLD_DARK; void GOLD_TRIM; void SASH_DARK;
  }
}
