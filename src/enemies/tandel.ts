import { Vec, clamp, easeInOut, easeOutCubic, lerp, vadd, vmul, vsub } from '../core/math';
import { sfx } from '../core/audio';
import type { Hitbox, Perilous } from '../combat/hitbox';
import { capsule, circle, ellipse, smoothClosed } from '../character/shapes';
import { type Joints, type Pose, mixPose } from '../character/skeleton';
import { GOLD_DARK, GOLD_TRIM, P, fillWith, line, norm } from '../character/warrior';
import type { Champion, Threat } from './champion';
import type { Col } from './enemy';
import { Gadadhar } from './gadadhar';
import { Blow, Key, STEP, drawing } from './keyed';
import { CustomFx } from '../render/fx';
import type { World } from '../world';

const LOOSE: Partial<Pose> = { lean: 0.04, chest: 0.04, head: 0, armF: 0.9, elbF: 1.2, sword: 0.4, edge: 1, armB: 0.7, elbB: 0.9, two: 0, twist: -0.2, eye: 1 };
/** round over his head twice, and away down the deck; then he hauls it home along the planks */
const CAST = 62, HAUL = 112, HOME = 136;
const THROW: Blow = {
  hit: CAST, next: 999, end: 168, dmg: 22, heavy: true, box: { ox: 0, oy: -40, w: 40, h: 40 },
  keys: [
    { t: 0, p: LOOSE, hip: 18.6, f: [8, 0], b: [-9, 0] },
    { t: 14, p: { ...LOOSE, lean: -0.1, chest: -0.1, head: 0.12, armF: 2.9, elbF: 0.35, sword: -0.6, twist: -0.4 }, hip: 18.4, hx: -1, f: [8, 0], b: [-10, 0], ease: easeInOut },
    { t: CAST - STEP, p: { ...LOOSE, lean: -0.16, chest: -0.14, head: 0.14, armF: 3.05, elbF: 0.35, sword: -0.6, twist: -0.6 }, hip: 18, hx: -2, f: [8, 0], b: [-10, 0] },
    { t: CAST - 10, p: { ...LOOSE, lean: 0, armF: 2.8, elbF: 0.3, sword: 0, twist: 0 }, hip: 18.6, hx: 1, f: [14, 7], b: [-10, 0], ease: easeInOut },
    { t: CAST - 5, p: { ...LOOSE, lean: 0.34, chest: 0.12, head: -0.2, armF: 1.9, elbF: 0.1, sword: 0.1, twist: 0.6 }, hip: 16, hx: 5, f: [18, 0], b: [-9, 0], ease: easeInOut },
    { t: CAST, p: { ...LOOSE, lean: 0.46, chest: 0.16, head: -0.26, armF: 1.45, elbF: 0.06, sword: 0.1, twist: 0.8 }, hip: 15, hx: 6, f: [18, 0], b: [-9, 0] },
    { t: HAUL - 22, p: { ...LOOSE, lean: 0.3, chest: 0.12, head: -0.2, armF: 1.3, elbF: 0.3, sword: 0.1, armB: 1.2, elbB: 0.3, twist: 0.3, two: 1 }, hip: 14.6, hx: 3, f: [18, 0], b: [-9, 0], ease: easeInOut },
    { t: HAUL, p: { ...LOOSE, lean: 0.4, chest: 0.16, head: -0.2, armF: 1.35, elbF: 0.15, sword: 0.1, armB: 1.3, elbB: 0.2, twist: 0.4, two: 1 }, hip: 13.6, hx: 5, f: [18, 0], b: [-9, 0], ease: easeInOut },
    { t: HOME, p: { ...LOOSE, lean: -0.42, chest: -0.2, head: 0.2, armF: 0.7, elbF: 1.7, sword: 0.3, armB: 0.7, elbB: 1.6, twist: -0.5, two: 1 }, hip: 14.6, hx: -6, f: [16, 0], b: [-12, 0], ease: easeInOut },
    { t: 168, p: LOOSE, hip: 18.6, hx: 0, f: [9, 0], b: [-9, 0], ease: easeInOut },
  ],
};
const RAMMED: Key = { t: 0, p: { ...LOOSE, lean: 0.8, chest: 0.24, head: -0.3, armF: 0.9, elbF: 0.12, sword: 0.46, two: 1, twist: 0.7 }, hip: 12.4, hx: 9, f: [21, 0], b: [-9, 0] };
/** those of his blows that no guard stops, and what each is */
const RED_: Record<string, Perilous | undefined> = { stamp: 'sweep', seize: 'grab', ram: 'thrust' };
const HOISTED: Partial<Pose> = { ...LOOSE, lean: -0.14, chest: -0.12, head: 0.12, armF: 2.9, elbF: 0.7, sword: -2.3, two: 1, twist: -0.35 };
const LAY: Partial<Pose> = { lean: 0.42, chest: 0.16, head: -0.26, armF: -0.75, elbF: 0.22, sword: 2.72, edge: -1, armB: 0.55, elbB: 0.6, twist: -1.15, eye: 1 };
/** the chain at half its length, round and round him: the same iron comes by three times */
const BEATS = [52, 80, 108], ROUND = 28;
const UP = 38, DOWN = 70;
const MORE: Record<string, Blow> = {
  // his shoulder, and all of him behind it: for whoever has come too close
  barge: {
    hit: 32, next: 46, end: 66, dmg: 13, box: { ox: -12, oy: -58, w: 66, h: 56 },
    keys: [
      { t: 0, p: LOOSE, hip: 18.6, f: [8, 0], b: [-9, 0] },
      { t: 12, p: { ...LOOSE, lean: -0.16, chest: -0.12, head: 0.1, armF: 0.2, elbF: 1.9, sword: -2.4, armB: 1.1, elbB: 2.1, twist: -0.7 }, hip: 15.6, hx: -4, f: [8, 0], b: [-10, 0], ease: easeInOut },
      { t: 22, p: { ...LOOSE, lean: 0.06, chest: 0, armF: 0, elbF: 1.8, sword: -2.4, armB: 1.0, elbB: 2.2, twist: -0.2 }, hip: 16, hx: 0, f: [15, 8], b: [-10, 0], ease: easeInOut },
      { t: 27, p: { ...LOOSE, lean: 0.4, chest: 0.12, head: -0.24, armF: -0.2, elbF: 1.7, sword: -2.2, armB: 0.9, elbB: 2.3, twist: 0.5 }, hip: 14.8, hx: 6, f: [20, 0], b: [-9, 0], ease: easeInOut },
      { t: 32, p: { ...LOOSE, lean: 0.62, chest: 0.18, head: -0.34, armF: -0.4, elbF: 1.6, sword: -2.1, armB: 0.8, elbB: 2.3, twist: 1.0 }, hip: 14, hx: 11, f: [20, 0], b: [-8, 0] },
      { t: 44, p: { ...LOOSE, lean: 0.52, chest: 0.14, head: -0.26, armF: -0.3, elbF: 1.5, sword: -2.2, armB: 0.8, elbB: 2.0, twist: 0.8 }, hip: 14.6, hx: 9, f: [20, 0], b: [-8, 0], ease: easeOutCubic },
      { t: 66, p: LOOSE, hip: 18.6, hx: 2, f: [11, 0], b: [-8, 0], ease: easeInOut },
    ],
  },
  // his boot, up to his belt and down: the planks jump, and whoever stands on them (perilous)
  stamp: {
    hit: 40, next: 58, end: 78, dmg: 13, box: { ox: -70, oy: -16, w: 140, h: 16 },
    keys: [
      { t: 0, p: LOOSE, hip: 18.6, f: [8, 0], b: [-9, 0] },
      { t: 20, p: { ...LOOSE, lean: 0.12, chest: 0.1, head: -0.1, armF: 0.6, elbF: 1.4, sword: -0.6, armB: -0.5, elbB: 0.8, twist: 0 }, hip: 16.2, hx: -1, f: [9, 0], b: [-9, 0], ease: easeInOut },
      { t: 31, p: { ...LOOSE, lean: -0.24, chest: -0.14, head: 0.1, armF: 1.7, elbF: 0.9, sword: -1.1, armB: 1.9, elbB: 0.7, twist: 0.1 }, hip: 18.8, hx: -3, f: [11, 19], b: [-8, 0], ease: easeInOut },
      { t: 36, p: { ...LOOSE, lean: -0.24, chest: -0.14, head: 0.1, armF: 1.8, elbF: 0.9, sword: -1.2, armB: 2.0, elbB: 0.7, twist: 0.1 }, hip: 18.9, hx: -3, f: [11, 20], b: [-8, 0] },
      { t: 40, p: { ...LOOSE, lean: 0.24, chest: 0.12, head: -0.16, armF: 0.4, elbF: 0.9, sword: 0.2, armB: 0.1, elbB: 0.9, twist: 0.1 }, hip: 14, hx: 2, f: [12, 0], b: [-9, 0] },
      { t: 56, p: { ...LOOSE, lean: 0.2, chest: 0.1, head: -0.12, armF: 0.5, elbF: 1.0, sword: 0.1, armB: 0.2, elbB: 0.9, twist: 0.1 }, hip: 14.6, hx: 2, f: [12, 0], b: [-9, 0], ease: easeOutCubic },
      { t: 78, p: LOOSE, hip: 18.6, f: [9, 0], b: [-9, 0], ease: easeInOut },
    ],
  },
  // the anchor in both fists, level at his hip like a ram, its crown at you; and forward with all of him behind it (perilous)
  ram: {
    hit: 54, next: 999, end: 108, dmg: 18, box: { ox: 4, oy: -46, w: 104, h: 28 },
    keys: [
      { t: 0, p: LOOSE, hip: 18.6, f: [8, 0], b: [-9, 0] },
      { t: 20, p: { ...LOOSE, lean: 0.1, chest: 0.02, head: -0.04, armF: -0.7, elbF: 1.35, sword: 0.02, two: 0.6, armB: 0.6, elbB: 0.9, twist: -1 }, hip: 16.2, hx: -4, f: [9, 0], b: [-11, 0], ease: easeInOut },
      { t: 34, p: { ...LOOSE, lean: 0.06, chest: 0, head: -0.02, armF: -0.82, elbF: 1.4, sword: 0.02, two: 0.6, armB: 0.6, elbB: 0.9, twist: -1.1 }, hip: 15.6, hx: -5, f: [9, 0], b: [-11, 0] },
      { t: 44, p: { ...LOOSE, lean: 0.12, chest: 0.02, armF: -0.85, elbF: 1.4, sword: 0.02, two: 0.6, armB: 0.6, elbB: 0.9, twist: -1 }, hip: 16.6, hx: -2, f: [16, 8], b: [-11, 0], ease: easeInOut },
      { t: 49, p: { ...LOOSE, lean: 0.34, chest: 0.1, head: -0.18, armF: -0.2, elbF: 1.0, sword: 0.01, two: 0.8, twist: -0.3 }, hip: 15, hx: 5, f: [21, 0], b: [-10, 0], ease: easeInOut },
      { t: 54, p: { ...LOOSE, lean: 0.6, chest: 0.16, head: -0.34, armF: 1.45, elbF: 0.04, sword: 0, two: 1, twist: 0.9 }, hip: 14, hx: 10, f: [21, 0], b: [-8, 0] },
      { t: 70, p: { ...LOOSE, lean: 0.6, chest: 0.16, head: -0.34, armF: 1.4, elbF: 0.08, sword: 0.03, two: 1, twist: 0.9 }, hip: 14, hx: 10, f: [21, 0], b: [-8, 0] },
      { t: 108, p: LOOSE, hip: 18.6, f: [9, 0], b: [-9, 0], ease: easeInOut },
    ],
  },
  // the open hand (perilous): he has thrown bigger men off this deck
  seize: {
    hit: 56, next: 999, end: 108, dmg: 16, box: { ox: -8, oy: -60, w: 62, h: 58 },
    keys: [
      { t: 0, p: LOOSE, hip: 18.6, f: [8, 0], b: [-9, 0] },
      { t: 18, p: { ...LOOSE, lean: 0.02, chest: -0.04, head: 0, armF: 0.2, elbF: 1.9, sword: -2.5, armB: -1.0, elbB: 0.5, twist: 0.9 }, hip: 16, hx: -3, f: [8, 0], b: [-10, 0], ease: easeInOut },
      { t: 36, p: { ...LOOSE, lean: -0.06, chest: -0.08, head: 0.04, armF: 0.1, elbF: 1.9, sword: -2.5, armB: -1.25, elbB: 0.45, twist: 1.1 }, hip: 15.4, hx: -4, f: [8, 0], b: [-10, 0] },
      { t: 46, p: { ...LOOSE, lean: 0.1, chest: 0, armF: 0.1, elbF: 1.9, sword: -2.5, armB: -0.6, elbB: 0.4, twist: 0.5 }, hip: 16, hx: 1, f: [16, 8], b: [-10, 0], ease: easeInOut },
      { t: 51, p: { ...LOOSE, lean: 0.34, chest: 0.1, head: -0.18, armF: -0.1, elbF: 1.8, sword: -2.4, armB: 0.8, elbB: 0.3, twist: -0.4 }, hip: 14.6, hx: 6, f: [21, 0], b: [-9, 0], ease: easeInOut },
      { t: 56, p: { ...LOOSE, lean: 0.5, chest: 0.14, head: -0.3, armF: -0.3, elbF: 1.7, sword: -2.3, armB: 1.5, elbB: 0.1, twist: -1.0 }, hip: 13.8, hx: 10, f: [21, 0], b: [-8, 0] },
      { t: 68, p: { ...LOOSE, lean: 0.44, chest: 0.12, head: -0.24, armF: -0.2, elbF: 1.7, sword: -2.3, armB: 1.35, elbB: 0.9, twist: -0.8 }, hip: 14.2, hx: 9, f: [21, 0], b: [-8, 0], ease: easeOutCubic },
      { t: 108, p: LOOSE, hip: 18.6, f: [9, 0], b: [-9, 0], ease: easeInOut },
    ],
  },
  whirl: {
    hit: BEATS[0], next: 999, end: 158, dmg: 15, heavy: true, box: { ox: 0, oy: -56, w: 116, h: 48 },
    keys: [
      { t: 0, p: LOOSE, hip: 18.6, f: [8, 0], b: [-9, 0] },
      { t: 16, p: { ...LOOSE, lean: -0.08, chest: -0.08, head: 0.1, armF: 2.3, elbF: 0.7, sword: -0.6, armB: 1.0, elbB: 1.4, twist: -0.5 }, hip: 17.4, hx: -2, f: [9, 0], b: [-11, 0], ease: easeInOut },
      { t: 32, p: { ...LOOSE, lean: -0.1, chest: -0.1, head: 0.1, armF: 2.6, elbF: 0.4, sword: -0.6, armB: 1.0, elbB: 1.4, twist: -0.6 }, hip: 16.4, hx: -2, f: [9, 0], b: [-11, 0], ease: easeInOut },
      { t: 42, p: { ...LOOSE, lean: 0.04, armF: 2.3, elbF: 0.3, sword: -0.3, armB: 0.6, elbB: 1.0, twist: 0.2 }, hip: 17, hx: 1, f: [14, 7], b: [-11, 0], ease: easeInOut },
      { t: 47, p: { ...LOOSE, lean: 0.12, armF: 2.1, elbF: 0.2, sword: -0.2, armB: 0.2, elbB: 0.8, twist: 0.7 }, hip: 15.2, hx: 3, f: [17, 0], b: [-11, 0], ease: easeInOut },
      { t: 66, p: { ...LOOSE, lean: -0.1, armF: 2.5, elbF: 0.3, sword: -0.2, armB: 0.8, elbB: 1.0, twist: -0.6 }, hip: 15.4, hx: -2, f: [17, 0], b: [-11, 0], ease: easeInOut },
      { t: 80, p: { ...LOOSE, lean: 0.14, armF: 2.0, elbF: 0.2, sword: -0.2, armB: 0.1, elbB: 0.8, twist: 0.8 }, hip: 15, hx: 3, f: [17, 0], b: [-11, 0], ease: easeInOut },
      { t: 94, p: { ...LOOSE, lean: -0.1, armF: 2.5, elbF: 0.3, sword: -0.2, armB: 0.8, elbB: 1.0, twist: -0.6 }, hip: 15.4, hx: -2, f: [17, 0], b: [-11, 0], ease: easeInOut },
      { t: 108, p: { ...LOOSE, lean: 0.2, armF: 1.9, elbF: 0.2, sword: -0.2, armB: 0, elbB: 0.8, twist: 0.9 }, hip: 14.6, hx: 4, f: [17, 0], b: [-11, 0], ease: easeInOut },
      { t: 124, p: { ...LOOSE, lean: 0.36, chest: 0.12, head: -0.1, armF: 1.0, elbF: 0.5, sword: 0.2, armB: 0.2, elbB: 0.8, twist: 0.5 }, hip: 14.6, hx: 3, f: [17, 0], b: [-10, 0], ease: easeOutCubic },
      { t: 158, p: LOOSE, hip: 18.6, f: [9, 0], b: [-9, 0], ease: easeInOut },
    ],
  },
  // off the deck, the anchor over his head, and down with it
  leap: {
    hit: DOWN, next: 999, end: 134, dmg: 24, heavy: true, box: { ox: -4, oy: -62, w: 78, h: 62 }, arc: [-2.3, 0.85],
    keys: [
      { t: 0, p: LOOSE, hip: 18.6, f: [8, 0], b: [-9, 0] },
      { t: 18, p: { ...LAY, lean: 0.5 }, hip: 12.6, hx: -3, f: [9, 0], b: [-10, 0], ease: easeInOut },
      { t: UP - 4, p: { ...LAY, lean: 0.56 }, hip: 11.4, hx: -4, f: [9, 0], b: [-10, 0] },
      { t: UP + 5, p: { ...HOISTED, lean: 0.1 }, hip: 20, hx: 0, f: [6, 5], b: [-8, 3], ease: easeInOut },
      { t: UP + 18, p: { ...HOISTED, lean: -0.22 }, hip: 17, hx: -1, f: [8, 9], b: [-7, 13], ease: easeInOut },
      { t: DOWN - 6, p: { ...HOISTED, lean: -0.1, sword: -2.5 }, hip: 18, hx: 1, f: [12, 7], b: [-8, 7], ease: easeInOut },
      { t: DOWN, p: { ...LOOSE, lean: 0.6, chest: 0.22, head: -0.32, armF: 1.3, elbF: 0.06, sword: 0.08, two: 1, twist: 0.3 }, hip: 13, hx: 6, f: [17, 0], b: [-8, 0] },
      { t: DOWN + 5, p: { ...LOOSE, lean: 0.78, chest: 0.3, head: -0.4, armF: 0.7, elbF: 0.08, sword: 0.17, two: 1, twist: 0.4 }, hip: 11.6, hx: 6, f: [17, 0], b: [-8, 0], ease: easeOutCubic },
      { t: DOWN + 34, p: { ...LOOSE, lean: 0.74, chest: 0.3, head: -0.3, armF: 0.66, elbF: 0.12, sword: 0.17, two: 1, twist: 0.35 }, hip: 12.4, hx: 6, f: [17, 0], b: [-8, 0], ease: easeInOut },
      { t: 134, p: LOOSE, hip: 18.6, hx: 1, f: [11, 0], b: [-7, 0], ease: easeInOut },
    ],
  },
};
const IRON = '#4c525d', IRON_DARK = '#262a33', IRON_HI = '#aab4c2', RUST = '#8c4a2c', NAVY = '#24486b', NAVY_DARK = '#132c48', CREAM = '#eadfc4', CREAM_DARK = '#b7a47d', RED = '#b7352b', COIR = '#b98f55';

/**
 * Tandel, master of the strait. He took the ferry because he liked it, and he fights with what a ship is held by.
 *
 *   - Near him, the anchor is a mace: over his head, across, up from the planks. Slow, and the hardest thing here.
 *   - From far off it goes round over his head, twice, and comes the length of the deck. Turn it, or be past it: it is
 *     stuck in the planks then, and so is he.
 *   - But he does get it out, and it comes home along the deck at your ankles (perilous: jump).
 *   - Both fists on it, level at his hip, its crown at you (perilous: step on it).
 *   - Come close, and he does not wait for the anchor. His shoulder; his boot on the planks (perilous: jump); his open
 *     hand (perilous: be gone), and then you are flying. Or the chain at half its length, three times round him.
 *   - In between he runs, and the anchor ploughs the deck behind him on its way up; or he leaps.
 */
export class Tandel extends Gadadhar implements Champion {
  private acting = false; private final = false; private anchor: Vec = { x: 0, y: 0 }; private aim = 160; private spin = 0; private turned = false; private rot = 0; private shift: Vec = { x: 0, y: 0 };
  mount = 'stamp' as const;
  constructor(x: number, y: number) {
    super(x, y); this.name = 'Tandel'; this.killScale = 1.36; this.w = 32; this.h = 64; this.x = this.px = x - 16; this.y = this.py = y - 64;
    this.maxHp = this.hp = 400; this.isBoss = true; this.lives = 1; this.swordHits = 0; this.vitalityMult = 0.36; this.staggerKeepsVitality = true; this.kbResist = 0.95;
    this.postureMax = 400; this.postureRegen = 14; this.postureDelay = 50; this.answerPostureMult = 0.6; this.deflectStagger = 0; this.chakraDrop = 50; this.stalkable = false; this.posted = true; this.markLift = 24;
    this.cloths = [NAVY, NAVY_DARK]; this.book = { ...this.book, cast: THROW, ...MORE }; const s = this.book.swing, h = this.book.heave; this.book.swing = { ...s, next: 92 }; this.book.smash = { ...this.book.smash, end: 132 };
    this.book.drag = { ...h, hit: 74, next: 96, end: 126, keys: h.keys.map((k) => ({ ...k, t: k.t >= 38 ? k.t + 16 : k.t })) };
    this.strings = [{ blows: ['smash'], near: 0.9, far: 0.4 }, { blows: ['swing', 'smash'], near: 1.1, far: 0.5 }, { blows: ['heave', 'smash'], near: 1, far: 0.3 }, { blows: ['swing', 'barge'], near: 0.9, far: 0.3 }, { blows: ['whirl'], near: 0.9, far: 0.7 }, { blows: ['ram'], near: 0.9, far: 0.6 }, { blows: ['stamp', 'swing'], near: 0.25, far: 0 }, { blows: ['seize'], near: 0.5, far: 0.3 }]; this.pinName = 'Anchor Pinned'; this.pinReach = 44;
  }
  get marks() { return 1; }
  get beaten() { return this.dead; }
  get ready() { return this.state === 'stance'; }
  get lands() { return this.state === 'blow' && this.timeline(this.t - 1) === this.current.hit && this.timeline(this.t - 2) !== this.current.hit; }
  brokenLen() { return 170; }
  private get throwing() { return this.state === 'blow' && this.string[this.idx] === 'cast'; }
  die(w: World) { if (!this.final) { this.hp = 1; if (this.state !== 'broken') this.postureBreak(w); return; } super.die(w); }
  deathblow(w: World) { this.final = true; super.deathblow(w); }
  wait(f: number) { this.cd = f; if (this.state === 'idle') this.setState('stance'); }
  act(b: string[]) { this.acting = true; this.string = b; this.idx = 0; this.lead = this.joints.anF.x >= this.joints.anB.x; this.blow(); }
  protected blow() { super.blow(); if (this.acting || ['cast', 'whirl', 'leap'].includes(this.name_)) this.hold = 0; const k = RED_[this.name_]; if (k) { this.hold = 0; this.announcePerilous(k, this.current.hit); } this.turned = false; this.beat = 0; this.down = false; this.caught = false; }
  private get name_() { return this.string[this.idx]; }
  private beat = 0; private down = false; private leapV = 0; private caught = false; private close = 0;
  /** the anchor under Veer's foot */
  protected under(): Pose | null { const b = this.book.ram; return this.pin < 0 ? null : mixPose(drawing(b.keys, b.hit, this.lead), drawing([RAMMED], 0, this.lead), this.pin); }
  protected waits() { return false; } // (nobody on this deck strikes before he does)
  /** what he does with someone standing on his toes: 0 = the last thing he did, never twice running */
  private hug = '';
  private shove(w: World) { const list = [['barge'], ['stamp', 'swing'], ['seize'], ['ram'], ['barge', 'heave'], ['whirl']].filter((b) => b[0] !== this.hug), b = list[Math.floor(Math.random() * list.length)]; this.hug = b[0]; this.begin(w, b); }
  /** cut at four times running: he takes the fifth on the iron, and puts his shoulder into whoever it was */
  protected fedUp(w: World) { if (!this.grounded || this.state === 'stagger' || (this.state === 'blow' && (this.timeline() < this.current.hit + 6 || this.name_ === 'cast' || this.name_ === 'whirl'))) return false; this.begin(w, ['barge']); this.hold = 0; return true; }
  threat(): Threat | null {
    if (this.state !== 'blow') return null; const t = this.timeline(), b = this.current;
    if (this.throwing) { if (t < CAST) return { in: CAST - t, answer: 'deflect' }; if (this.turned || t >= HOME) return null; const gap = Math.abs(this.anchor.x - this.goal), at = HAUL + clamp(gap / this.aim, 0, 1) * (HOME - HAUL); return { in: Math.max(1, Math.round(at - t)), answer: 'jump' }; }
    if (this.name_ === 'whirl') { const q = BEATS.map((x) => x + ((this.goal - this.cx) * this.facing < 0 ? ROUND / 2 : 0)).find((x) => x > t); return q ? { in: q - t, answer: 'deflect' } : null; }
    return t >= b.hit ? null : { in: b.hit - t + (this.t <= b.hit - STEP ? this.hold : 0), answer: this.name_ === 'stamp' ? 'jump' : this.name_ === 'ram' ? 'stamp' : this.name_ === 'seize' ? 'dodge' : 'deflect' };
  }
  private goal = 0;
  onParried(w: World, hb?: Hitbox) {
    const last = this.idx >= this.string.length - 1, cast = this.throwing; super.onParried(w, hb); if (this.name_ === 'whirl' && this.state === 'blow' && this.beat < 3) { sfx.play('chain', 0.8); return; }
    if (cast && this.state === 'blow') { this.turned = true; this.perilousT = 999; this.stagger(74); sfx.play('chain', 1); } else if (last && this.state === 'blow') this.stagger(50);
  }
  think(w: World) {
    this.goal = w.player.cx;
    if (this.state === 'idle' && this.invuln) { this.vx = 0; return; }
    if (this.state === 'stance') {
      if (this.invuln) { this.facePlayer(w); this.vx = 0; return; } this.acting = false; if (!w.works && !w.battle) this.engaged = true;
      const d = this.distX(w); this.close = d < 58 ? this.close + 1 : 0; if (this.cd > 34) this.cd = 34;
      if (this.close > 16 && this.grounded && w.player.state !== 'dead' && this.distY(w) < 80) { this.close = 0; this.shove(w); return; }
      if (this.cd <= 0 && d >= 100 && d < 230 && this.grounded && w.player.state !== 'dead' && Math.random() < 0.6) { this.begin(w, [Math.random() < 0.3 ? 'ram' : Math.random() < 0.5 ? 'drag' : 'leap']); return; }
      if (this.cd <= 0 && d >= 112 && d < 330 && this.grounded && w.player.state !== 'dead') { this.begin(w, ['cast']); return; } if (d > 130 && this.cd > 30 && this.cd < 50) this.cd = 30;
    }
    this.aloft = this.state === 'blow' && this.name_ === 'leap' && !this.down && this.t >= UP;
    super.think(w);
  }
  onGrab(w: World) { const p = w.player; this.caught = true; if (p.state === 'dead') return; p.x = this.cx - p.w / 2 - this.facing * 8; p.vx = -this.facing * 430; p.vy = -330; sfx.play('growl', 0.8); w.camera.addTrauma(0.3); } // (over his shoulder, and away behind him)
  protected strike(w: World) {
    const n = this.name_;
    if (n === 'whirl') { this.whirls(w); return; } if (n === 'leap') { this.leaps(w); return; }
    if (RED_[n]) { this.closes(w, n); return; }
    if (n === 'drag') { // he runs, and the iron ploughs a furrow behind him
      const t = this.timeline(), gap = this.distX(w) - 62; if (t > 24 && t < 52) { super.strike(w); this.vx = this.facing * clamp(gap * 9, 0, 290); if (this.t % 2 === 0) w.particles.sparks(this.cx - this.facing * 46, this.feetY - 3, 3, '#ffcf8a', this.facing > 0 ? Math.PI : 0, 0.7, 200); if (this.t % 5 === 0) w.particles.stones(this.cx - this.facing * 44, this.feetY - 2, 2, '#7c5333'); if (this.t % 9 === 0) { sfx.play('step', 1.4); sfx.play('scrape', 0.6); } return; }
    }
    if (n !== 'cast') { super.strike(w); return; }
    const t = this.t, f = this.facing; this.vx = 0;
    if (t === 26 && this.distX(w) < 76) { this.string = ['whirl']; this.idx = 0; this.newAttack(); this.t = 20; return; } // (he has come in under it: then it goes round shorter)
    if (t < CAST - 14) { this.facePlayer(w); this.aim = clamp(this.distX(w), 84, 250); } if (t === 12 || t === 30) { sfx.play('swishHeavy', 0.7); sfx.play('chain', 0.5); }
    if (t === CAST - 5) { sfx.play('land', 1); w.particles.dust(this.cx + f * 20, this.feetY, 6, -f); w.camera.addTrauma(0.12); }
    if (t >= CAST && t < CAST + 5) this.emit(w, Math.max(16, this.aim - 46), -66, 74, 66, { damage: THROW.dmg, kbx: f * 300, kby: -90, hitstop: 9, kind: 'heavy', shake: 0.4, crush: 2 });
    if (t === CAST + 2) { sfx.play('slam', 1.1); sfx.play('split', 0.9); w.camera.addTrauma(0.5); w.time.stop(3); const x = this.cx + f * this.aim; w.particles.stones(x, this.feetY - 2, 14, '#7c5333'); w.particles.dust(x, this.feetY, 12, f); }
    if (t === HAUL - 30) { this.announcePerilous('sweep', 30); sfx.play('chain', 1); } if (t > HAUL - 24 && t < HAUL && t % 7 === 0) w.particles.stones(this.cx + f * this.aim, this.feetY - 2, 2, '#7c5333');
    if (t === HAUL) { this.newAttack(); sfx.play('split', 0.8); sfx.play('chain', 1); sfx.play('swishHeavy', 1); }
    if (t >= HAUL && t < HOME) { const x = (this.anchor.x - this.cx) * f; this.emit(w, x - 20, -20, 42, 20, { damage: 18, perilous: 'sweep', unblockable: true, parryable: false, kind: 'heavy', kbx: -f * 200, kby: -230, hitstop: 7, shake: 0.35 }); if (t % 2 === 0) w.particles.sparks(this.anchor.x, this.feetY - 2, 3, '#ffcf8a', f > 0 ? 0 : Math.PI, 0.8, 160); }
    if (t === HOME) this.perilousT = 999; if (t >= THROW.end) { this.cd = 40; this.setState('stance'); }
  }
  private closes(w: World, n: string) {
    const b = this.current, t = this.t, f = this.facing; this.vx = 0; if (t < b.hit - STEP) this.facePlayer(w);
    if (t >= b.hit - STEP + 3 && t <= b.hit - (n === 'ram' ? 1 : 5) && n !== 'stamp') this.vx = this.facing * clamp((this.distX(w) - (n === 'ram' ? 74 : 40)) * 8, 0, 300);
    if (t === b.hit - STEP + 1) sfx.play('cloth', 0.9);
    if (n === 'stamp' && t === b.hit) { sfx.play('slam', 1); sfx.play('wood', 1); w.camera.addTrauma(0.4); w.time.stop(2); const x = this.cx + f * 14; for (const d of [-1, 1]) { w.particles.dust(x + d * 20, this.feetY, 10, d); w.particles.stones(x + d * 34, this.feetY - 2, 7, '#7c5333'); } w.fx.push(new CustomFx(0.3, (c, k) => { c.save(); c.globalAlpha *= 1 - k; c.strokeStyle = '#ffe9c0'; c.lineWidth = 7 * (1 - k) + 1; c.beginPath(); c.ellipse(x, this.feetY, 24 + 66 * easeOutCubic(k), 7, 0, Math.PI, 0); c.stroke(); c.restore(); })); }
    if (n === 'seize' && t === b.hit - 2) sfx.play('swish', 1);
    if (n === 'ram') { if (t === 14) sfx.play('chain', 0.7); if (t === b.hit - 2) sfx.play('swishHeavy', 1); if (t === b.hit) { sfx.play('clang', 0.5); w.camera.addTrauma(0.2); w.particles.dust(this.cx + f * 24, this.feetY, 8, -f); } }
    if (t >= b.hit && t < b.hit + 4 && !this.caught) { const side = n === 'stamp' ? Math.sign(w.player.cx - this.cx) || f : f; this.emit(w, b.box.ox, b.box.oy, b.box.w, b.box.h, { damage: b.dmg, perilous: RED_[n], unblockable: true, parryable: n === 'ram', kind: n === 'ram' ? 'thrust' : 'heavy', kbx: side * 260, kby: -240, hitstop: 7, shake: 0.35 }); }
    if (t === b.hit + (n === 'stamp' ? 30 : 5)) this.perilousT = 999; // (his weight is all on that foot: he can still be landed on)
    if (n === 'stamp' && this.idx < this.string.length - 1 && t >= b.next) { if (this.distX(w) < 140 && w.player.state !== 'dead') { this.idx++; this.facePlayer(w); this.blow(); return; } this.string = this.string.slice(0, this.idx + 1); }
    if (t >= b.end) { this.cd = 24; this.setState('stance'); }
  }
  private whirls(w: World) {
    const t = this.t, f = this.facing, b = this.current; this.vx = 0; if (t < 32) this.facePlayer(w); if (t === 12) sfx.play('chain', 0.8); if (t === BEATS[0] - 5) sfx.play('land', 1);
    for (const [i, h] of BEATS.entries()) for (const back of [0, 1]) { // before him, and half a turn later behind him
      const at = h + back * (ROUND / 2), s = back ? -1 : 1; if (t === at - 5) sfx.play('swishHeavy', 1); if (t === at) { this.newAttack(); if (!back) this.beat = i + 1; w.particles.dust(this.cx + f * s * 90, this.feetY, 4, f * s); }
      if (t >= at && t < at + 4) this.emit(w, s > 0 ? b.box.ox : -b.box.w, b.box.oy, b.box.w, b.box.h, { damage: b.dmg, kbx: f * s * 230, kby: -90, hitstop: 7, kind: 'heavy', shake: 0.3, crush: 1.2 });
    }
    if (t >= b.end) { this.cd = 30; this.setState('stance'); }
  }
  private leaps(w: World) {
    const t = this.t, b = this.current, N = DOWN - UP, G = 1750; this.vx = 0; if (t < UP) { this.facePlayer(w); if (t === 14) sfx.play('cloth', 1); return; }
    if (t === UP) { const T = N / 60; this.leapV = clamp((w.player.cx - this.facing * 52 - this.cx) / T, -460, 460); this.y -= 1; this.grounded = false; sfx.play('swishHeavy', 1); sfx.play('land', 1); w.particles.dust(this.cx, this.feetY, 12, -this.facing); }
    if (!this.down) { this.vx = this.leapV; this.vy = G * ((t - UP) / 60 - N / 120); if (t > UP + 4 && this.grounded) { this.down = true; this.t = DOWN; this.vx = 0; this.quake(w); sfx.play('split', 0.6); } else if (t >= DOWN) this.t = DOWN - 1; }
    if (this.down && this.t < DOWN + 4) this.emit(w, b.box.ox, b.box.oy, b.box.w, b.box.h, { damage: b.dmg, kbx: this.facing * 320, kby: -80, hitstop: 9, kind: 'heavy', shake: 0.42, crush: 1.6 });
    if (this.down && this.t >= b.end) { this.cd = 30; this.setState('stance'); }
  }
  // ───────────────────────────────────────────── the anchor
  protected animate(w: World) {
    super.animate(w); const K = this.killScale, f = this.facing, j = this.joints, hand = { x: this.cx + j.haF.x * K * f, y: this.feetY + j.haF.y * K }, t = this.t, a = this.anchor; this.spin += 0.16;
    if (this.whirling) { // round him, chest high: near, then far
      const u = t < 34 ? easeInOut(clamp(t / 34, 0, 1)) : t > 118 ? 1 - easeInOut(clamp((t - 118) / 30, 0, 1)) : 1, q = ((t - BEATS[0]) / ROUND) * Math.PI * 2; this.anchor = { x: hand.x + (this.cx + Math.cos(q) * 96 * f - hand.x) * u, y: hand.y + (this.feetY - 40 + Math.sin(q) * 15 - hand.y) * u }; this.rot = q * 0.5 + 0.4; this.behind = Math.sin(q) < 0 && u > 0.4;
    } else if (this.throwing) {
      const land = { x: this.cx + f * this.aim, y: this.feetY - 10 };
      if (t < CAST - 9) { const r = Math.min(1, t / 14) * 46, q = t * 0.29; this.anchor = { x: hand.x + Math.cos(q) * r * f, y: hand.y - 10 + Math.sin(q) * r * 0.3 }; this.rot = q; this.shift = this.anchor; }
      else if (t < CAST) { const k = (t - (CAST - 9)) / 9; this.anchor = { x: lerp(this.shift.x, land.x, k), y: lerp(this.shift.y, land.y, k * k) - Math.sin(k * Math.PI) * 14 }; this.rot = 0.2 + k * 0.8; }
      else if (t < HAUL) { this.anchor = land; this.rot = 1.0 + (t > HAUL - 24 ? Math.sin(t * 1.3) * 0.06 : 0); }
      else if (t < HOME) { const k = (t - HAUL) / (HOME - HAUL); this.anchor = { x: lerp(land.x, this.cx + f * 26, k), y: this.feetY - 9 }; this.rot = 1.5; }
      else { const k = clamp((t - HOME) / 26, 0, 1); this.anchor = { x: lerp(this.cx + f * 26, hand.x, k), y: lerp(this.feetY - 9, hand.y, k) }; this.rot = 1.5; }
    } else if (this.state === 'stagger' && this.turned) { a.x += (this.cx + f * 60 - a.x) * 0.1; a.y = Math.min(this.feetY - 9, a.y + 5); this.rot += 0.12 * (a.y < this.feetY - 10 ? 1 : 0); } else this.anchor = hand;
  }
  private behind = false; private get whirling() { return this.state === 'blow' && this.name_ === 'whirl' && this.t > 8 && this.t < 148; }
  private get flung() { return this.whirling || this.throwing || (this.state === 'stagger' && this.turned); }
  drawBody(ctx: CanvasRenderingContext2D, fx: number, fy: number, c: Col) {
    const back = this.whirling && this.behind; if (!back) super.drawBody(ctx, fx, fy, c); if (!this.flung) return;
    const probe = c('#123456'), flat = probe === '#123456' ? null : probe, dx = fx - this.cx, dy = fy - this.feetY, K = this.killScale, h = { x: fx + this.joints.haF.x * K * this.facing, y: fy + this.joints.haF.y * K }, a = { x: this.anchor.x + dx, y: this.anchor.y + dy }, ang = Math.atan2(a.y - h.y, a.x - h.x);
    const ring = { x: a.x - Math.cos(ang) * 16, y: a.y - Math.sin(ang) * 16 }, taut = this.whirling || (this.t > CAST - 9 && this.t < HOME && this.throwing), sag = taut ? 3 : 14, n = Math.max(3, Math.round(Math.hypot(ring.x - h.x, ring.y - h.y) / 7));
    for (let i = 0; i <= n; i++) { const k = i / n, x = lerp(h.x, ring.x, k), y = Math.min(fy - 2, lerp(h.y, ring.y, k) + Math.sin(k * Math.PI) * sag); ctx.save(); ctx.translate(x, y); ctx.rotate(ang + (i % 2 ? 0 : 1.1)); ctx.strokeStyle = flat ?? IRON_DARK; ctx.lineWidth = 3.2; ctx.beginPath(); ctx.ellipse(0, 0, 4.4, 2.3, 0, 0, 7); ctx.stroke(); ctx.strokeStyle = flat ?? IRON_HI; ctx.lineWidth = 1.2; ctx.stroke(); ctx.restore(); }
    ctx.save(); ctx.translate(a.x, a.y); ctx.scale(this.facing * 1.36, 1.36); ctx.rotate(this.whirling ? this.rot : this.t < CAST ? this.rot : this.throwing && this.t < HAUL ? 0.75 : 0.1); anchorAt(ctx, (k) => flat ?? k, !flat); ctx.restore(); if (back) super.drawBody(ctx, fx, fy, c);
  }
  protected gada(g: CanvasRenderingContext2D, j: Joints, flat: string | null) {
    if (this.flung) return; const v = vsub(j.swordTip, j.swordBase), L = Math.hypot(v.x, v.y) || 1, s = Math.max(0.4, L / 29), d = { x: v.x / L, y: v.y / L }, o = vadd(j.swordBase, vmul(d, 17 * s)); line(g, [j.pommel, j.swordBase], flat ?? IRON_DARK, 3);
    g.save(); g.translate(o.x, o.y); g.rotate(Math.atan2(d.y, d.x)); g.scale(s, 1); anchorAt(g, (k) => flat ?? k, !flat); g.restore();
    if (!flat) { const q = j.pommel, w = Math.sin(this.clock * 0.07) * 2; for (let i = 0; i < 4; i++) { const p = { x: q.x - 1 + w * i * 0.3, y: q.y + 2 + i * 3.4 }; g.strokeStyle = IRON_DARK; g.lineWidth = 2; g.beginPath(); g.ellipse(p.x, p.y, 1.5, 2.2, i % 2 ? 0.4 : -0.4, 0, 7); g.stroke(); g.strokeStyle = IRON_HI; g.lineWidth = 0.7; g.stroke(); } }
  }
  // ───────────────────────────────────────────── what he wears: a sea coat with a sash, rope on his shoulder, a wound turban
  protected mail(g: CanvasRenderingContext2D, j: Joints, tone: (c: string) => string, detail: boolean) {
    const { hip, spine, chest, neck, fLow, fUp, uLow, uUp } = j, coat = () => smoothClosed(g, [P(neck, fUp, 1.6, uUp, 0), P(chest, fUp, 4.4, uUp, 0.6), P(chest, fUp, 5.8, uUp, -3), P(spine, fLow, 5.2, uLow, 0), P(hip, fLow, 5.0, uLow, 0), P(hip, fLow, 4.6, uLow, -5), P(hip, fLow, -5.4, uLow, -7), P(hip, fLow, -5.6, uLow, 0), P(spine, fLow, -5.2, uLow, 0), P(chest, fUp, -6, uUp, -2), P(chest, fUp, -5, uUp, 1.2)], 0.75);
    if (!detail) { fillWith(g, tone(NAVY), coat); return; }
    fillWith(g, CREAM, () => smoothClosed(g, [P(neck, fUp, 2.4, uUp, -0.6), P(chest, fUp, 5.4, uUp, -3), P(spine, fLow, 5.0, uLow, 0.6), P(spine, fLow, 2.6, uLow, 1), P(chest, fUp, 2.2, uUp, -3)], 0.7)); line(g, [P(neck, fUp, 1.2, uUp, -0.4), P(chest, fUp, 2.2, uUp, -3.4), P(hip, fLow, 2.0, uLow, -4.6)], GOLD_TRIM, 0.9); line(g, [P(hip, fLow, 4.4, uLow, -5), P(hip, fLow, -5.2, uLow, -7)], GOLD_TRIM, 0.9); for (const x of [-3.6, -1]) line(g, [P(spine, fLow, x, uLow, 0), P(hip, fLow, x * 1.1, uLow, -5.4)], NAVY_DARK, 0.7);
    line(g, [P(hip, fLow, -5.5, uLow, 2.4), P(hip, fLow, 5.4, uLow, 2.2)], '#7c1d1b', 5); line(g, [P(hip, fLow, -5.4, uLow, 2.9), P(hip, fLow, 5.3, uLow, 2.7)], RED, 3); line(g, [P(hip, fLow, 3.8, uLow, 2), P(hip, fLow, 5.2, uLow, -2.6), P(hip, fLow, 4.2, uLow, -7)], RED, 2);
    for (const o of [0, 1.7, 3.4]) line(g, [P(neck, fUp, -2.6 - o * 0.4, uUp, -0.6), P(chest, fUp, 0.6, uUp, -3.4 - o), P(spine, fLow, 3.6, uLow, 3.4 - o)], o === 1.7 ? '#e0bd82' : COIR, 1.35); // a coil of coir rope
  }
  protected pauldron(g: CanvasRenderingContext2D, j: Joints, tone: (c: string) => string, detail: boolean) {
    const d = norm(vsub(j.elF, j.shF)), n = { x: -d.y, y: d.x }, at = (l: number, w: number): Vec => vadd(vadd(j.shF, vmul(d, l)), vmul(n, w)), sl = () => smoothClosed(g, [at(-3.6, -2.4), at(-4.2, 0.6), at(-2.4, 4.4), at(5, 4.6), at(7.6, 3.6), at(7.6, -3.6), at(4, -4.4)], 0.8); fillWith(g, tone(NAVY), sl); if (!detail) return; line(g, [at(7.4, 3.6), at(7.8, 0), at(7.4, -3.6)], GOLD_TRIM, 1.2); line(g, [at(-1, 3), at(4.6, 2.6)], NAVY_DARK, 0.7); line(g, [at(-2.6, -1.6), at(4, -3)], '#4d7da6', 0.8);
  }
  protected head(g: CanvasRenderingContext2D, j: Joints, tone: (c: string) => string, detail: boolean) {
    super.head(g, j, tone, detail); g.save(); g.translate(j.head.x + 0.5, j.head.y); g.rotate(j.headRot); g.translate(0, -0.7); const wind = Math.sin(this.clock * 0.09) * 1.2;
    if (!detail) { fillWith(g, tone(CREAM_DARK), () => smoothClosed(g, [{ x: -4, y: -4 }, { x: -9, y: -2 + wind * 0.4 }, { x: -13, y: 3 + wind }, { x: -11, y: 5 + wind }, { x: -7, y: 1.4 }, { x: -3.4, y: -1 }], 0.8)); fillWith(g, tone(CREAM), () => smoothClosed(g, [{ x: 4.9, y: -2.6 }, { x: 5.8, y: -5 }, { x: 4, y: -8.2 }, { x: -0.6, y: -9.4 }, { x: -4.8, y: -7.8 }, { x: -6.4, y: -4.2 }, { x: -5, y: -1.4 }, { x: 0, y: -2.6 }], 0.85)); }
    else { for (const q of [[[4.9, -4], [0, -4.8], [-5.8, -2.8]], [[5, -5.9], [0, -6.6], [-6, -4.6]], [[3.6, -7.8], [-0.4, -8.1], [-4.8, -6.6]]]) line(g, q.map(([x, y]) => ({ x, y })), CREAM_DARK, 0.8); line(g, [{ x: 4.4, y: -2.7 }, { x: 0, y: -3.4 }, { x: -5, y: -1.9 }], RED, 1.1); fillWith(g, GOLD_DARK, () => circle(g, 3.2, -5.4, 1.7)); fillWith(g, GOLD_TRIM, () => circle(g, 3.1, -5.6, 1.15)); fillWith(g, '#b3261e', () => circle(g, 3.1, -5.6, 0.55)); fillWith(g, GOLD_TRIM, () => circle(g, -1.7, 2.6, 1.05)); }
    g.restore(); void easeOutCubic; void ellipse; void capsule;
  }
}
/** iron with flukes; its shank along +x, its ring behind */
function anchorAt(g: CanvasRenderingContext2D, col: (c: string) => string, detail: boolean) {
  g.lineCap = 'round'; g.lineJoin = 'round';
  const shape = (w: number, k: string) => { g.strokeStyle = col(k); g.lineWidth = w; g.beginPath(); g.moveTo(-12, 0); g.lineTo(12, 0); g.moveTo(-7, -7.4); g.lineTo(-7, 7.4); g.moveTo(4, -12.4); g.quadraticCurveTo(13.6, -10, 13, 0); g.quadraticCurveTo(13.6, 10, 4, 12.4); g.stroke(); };
  const fl = (s: number, k: string, e: number) => { g.fillStyle = col(k); g.beginPath(); g.moveTo(-2.4 - e, s * (12.6 + e * 0.4)); g.lineTo(7.4 + e, s * (7.6 - e)); g.lineTo(8 + e, s * (15.4 + e)); g.closePath(); g.fill(); };
  shape(6, IRON_DARK); fl(1, IRON_DARK, 1.2); fl(-1, IRON_DARK, 1.2); shape(3.9, IRON); fl(1, IRON, 0); fl(-1, IRON, 0);
  g.strokeStyle = col(IRON_DARK); g.lineWidth = 3; g.beginPath(); g.arc(-15, 0, 3.4, 0, 7); g.stroke(); g.strokeStyle = col(IRON_HI); g.lineWidth = 1.1; g.stroke();
  if (!detail) return; g.strokeStyle = IRON_HI; g.lineWidth = 1; g.beginPath(); g.moveTo(-10, -1.2); g.lineTo(10, -1.2); g.moveTo(5, -11.6); g.quadraticCurveTo(12, -9.4, 12, -2); g.stroke(); g.fillStyle = RUST; for (const [x, y, r] of [[-4, 1, 1.1], [3, 0.6, 1.3], [12.4, 5, 1.1], [-7, 5, 0.9]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
}
