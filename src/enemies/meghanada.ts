import { Vec, clamp, easeInOut, easeOutCubic, lerp, rand, vadd, vmul, vsub } from '../core/math';
import { FALLEN } from '../combat/kills';
import { sfx } from '../core/audio';
import { input } from '../core/input';
import { hitbox } from '../combat/hitbox';
import type { Hitbox, Perilous } from '../combat/hitbox';
import { CustomFx, Ring, SlashArc, TextPop } from '../render/fx';
import { GOLD } from '../render/particles';
import { Gait, Plant } from '../character/gait';
import { capsule, circle, ellipse, smoothClosed, smoothOpen, tube } from '../character/shapes';
import { DIM, IDLE, Joints, Pose, mixPose, solve } from '../character/skeleton';
import { GOLD_DARK, P, RimLayer, band, fillWith, footShape, line, mid, norm, polyFill } from '../character/warrior';
import { Col, DT, Enemy, HitResult } from './enemy';
import { Blow, Key, STAMP, STEP, drawing } from './keyed';
import { Projectile } from './projectile';
import type { Actor, World } from '../world';

/**
 * Meghanada, "the roar of the clouds": Ravana's son, the rakshasa prince of Lanka who beat Indra himself and was
 * called Indrajit for it. He fought from the storm clouds, unseen, with Indra's own spear-like Shakti, and his
 * name was his birth cry: thunder. Here he holds the wall of golden Lanka in a thunderstorm.
 *
 * **The look:** a rakshasa war-prince in the armour of an Indian warrior: a spiked steel *khud* helmet with a nasal
 * bar, a mail curtain and a red plume; the four plates of the *char-aina* over a red quilted war coat; steel *dastana*
 * forearm guards, layered shoulder plates, knee plates and greaves; dusky skin, a black beard, tusks (see `drawBody`). The Shakti: a long dark shaft banded in gold, a red tassel,
 * and a broad leaf blade with lightning in it. In his second life the storm comes down on him: arcs of lightning
 * crawl over his body and spear, and his eyes go white.
 *
 * **Reading him** (the Dvarapala's rule holds: he draws the spear back, holds it as long as he likes, and from the
 * moment his front foot lifts the blow lands exactly 20 frames later):
 *  - **The spear drawn far back at his hip, level, his free hand stretched out at you, the body coiled** (+sign):
 *    the long thrust. **Dash into it**: Sen steps aside, stamps the shaft into the stone and, standing on it, cuts
 *    down at him (`stampCut`).
 *  - **He crouches right down, the spear trailing behind him with its point grinding on the stone** (+sign): the low
 *    sweep. **Jump it**; land on him, and it's the jump counter.
 *  - **Spear raised straight to the sky and lightning strikes it**: the bolt. It runs along the floor: **jump it**.
 *  - **Anything else** (cocked at the shoulder, laid back over the shoulders, raised overhead in both hands,
 *    spinning in front of him): **deflect**.
 * And while his lightning is on the floor, he does not come in.
 */
const SCALE = 1.32, HEAD_K = 1.14;
const K = (t: number, p: Partial<Pose>, hip: number, hx: number, f: [number, number], b: [number, number], ease?: (k: number) => number): Key => ({ t, p, hip, hx, f, b, ease });

const STANCE: Partial<Pose> = { lean: 0.1, chest: 0.05, head: -0.04, armF: 0.85, elbF: 1.05, sword: -0.28, edge: 1, two: 1, twist: -0.3, eye: 1 };
const JAB_DRAW: Partial<Pose> = { lean: -0.04, chest: -0.06, head: 0.02, armF: 2.65, elbF: 1.95, sword: 0.32, edge: 1, two: 0, armB: 1.2, elbB: 0.5, twist: -0.8, eye: 1 }; // cocked high over the shoulder, pointing down at you
const JAB_OUT: Partial<Pose> = { lean: 0.38, chest: 0.12, head: -0.2, armF: 1.75, elbF: 0.05, sword: 0.22, edge: 1, two: 0, armB: -0.6, elbB: 0.4, twist: 0.6, eye: 1 };
const SHOULDER: Partial<Pose> = { lean: -0.06, chest: -0.06, head: 0.04, armF: 2.55, elbF: 1.6, sword: -3.3, edge: -1, two: 1, twist: -1, eye: 1 };
const SWING_OUT: Partial<Pose> = { lean: 0.42, chest: 0.14, head: -0.22, armF: 1.3, elbF: 0.1, sword: 0.35, edge: 1, two: 1, twist: 0.6, eye: 1 };
const RAISE: Partial<Pose> = { lean: -0.18, chest: -0.12, head: 0.1, armF: 3.0, elbF: 0.35, sword: -1.85, edge: 1, two: 1, twist: -0.3, eye: 1 };
const SMASH: Partial<Pose> = { lean: 0.62, chest: 0.22, head: -0.32, armF: 1.15, elbF: 0.08, sword: 0.6, edge: 1, two: 1, twist: 0.3, eye: 1 };
const TW: Partial<Pose> = { lean: 0.08, chest: 0.02, head: -0.06, armF: 1.15, elbF: 0.7, sword: 0, edge: 1, two: 0, armB: 0.4, elbB: 0.9, twist: 0.3, eye: 1 };
const TW_OUT: Partial<Pose> = { lean: 0.35, chest: 0.1, head: -0.2, armF: 1.4, elbF: 0.15, sword: 0.9, edge: 1, two: 0, armB: -0.4, elbB: 0.5, twist: 0.6, eye: 1 };
/**
 * **The jump tell: the swipe.** He drags the spear back along the stone in one hand and sinks wide and low, his
 * back half turned, the blade laid on the floor behind his heels throwing sparks, his free hand out flat over the
 * stone: everything at ankle height. Then the spear comes round along the floor in one wide sweep.
 */
const SWIPE_WIND: Partial<Pose> = { lean: 0.5, chest: 0.2, head: -0.2, armF: -0.85, elbF: 0.2, sword: 2.6, edge: 1, two: 0, armB: 1.15, elbB: 0.2, twist: -1, eye: 1 };
const SWIPE_OUT: Partial<Pose> = { lean: 0.55, chest: 0.22, head: -0.25, armF: 1.45, elbF: 0.05, sword: 0.06, edge: 1, two: 0, armB: -1.0, elbB: 0.3, twist: 1, eye: 1 };
/**
 * **The grab tell**: the spear is driven into the stone and let go. Empty-handed, he hunches forward with his
 * clawed hand drawn far back: dodge *away*. Caught, he lifts Sen by the throat and the storm goes through him.
 */
const PLANT: Partial<Pose> = { lean: 0.1, chest: 0.02, head: 0.0, armF: -0.35, elbF: 0.5, sword: -1.62, edge: 1, two: 0, armB: 0.35, elbB: 0.6, twist: -0.3, eye: 1 };
const CLAW_WIND: Partial<Pose> = { lean: 0.45, chest: 0.2, head: -0.18, armF: -2.4, elbF: 1.2, sword: 0, edge: 1, two: 0, armB: 1.0, elbB: 0.4, twist: -0.9, eye: 1 };
const CLAW_OUT: Partial<Pose> = { lean: 0.6, chest: 0.2, head: -0.3, armF: 1.7, elbF: 0.05, sword: 0, edge: 1, two: 0, armB: -0.5, elbB: 0.4, twist: 1, eye: 1 };
const EMPTY: Partial<Pose> = { lean: 0.15, chest: 0.05, head: -0.05, armF: 0.5, elbF: 0.7, sword: 0, edge: 1, two: 0, armB: 0.3, elbB: 0.6, twist: 0, eye: 1 };
const HOLD_UP: Key = { t: 0, p: { lean: -0.05, chest: -0.12, head: -0.2, armF: 2.3, elbF: 0.3, sword: 0, edge: 1, two: 0, armB: 0.6, elbB: 1.2, twist: 0.4, eye: 1 }, hip: 18.4, hx: 1, f: [10, 0], b: [-10, 0] };
const THROW: Key = { t: 0, p: { lean: 0.55, chest: 0.2, head: -0.25, armF: 0.8, elbF: 0.1, sword: 0, edge: 1, two: 0, armB: -0.6, elbB: 0.4, twist: 0.9, eye: 1 }, hip: 15, hx: 4, f: [16, 0], b: [-10, 0] };
/** the darts: the spear cocked over his shoulder like a javelin, the point at you and lightning in it, then jabbed out */
const JAV_DRAW: Partial<Pose> = { lean: -0.05, chest: -0.08, head: -0.04, armF: 2.6, elbF: 2.0, sword: 0.08, edge: 1, two: 0, armB: 1.45, elbB: 0.2, twist: -0.9, eye: 1 };
const JAV_OUT: Partial<Pose> = { lean: 0.35, chest: 0.1, head: -0.18, armF: 1.65, elbF: 0.05, sword: 0.04, edge: 1, two: 0, armB: -0.5, elbB: 0.4, twist: 0.6, eye: 1 };
/** **The thrust tell**: drawn back at the hip, level, the free hand out at you, the whole body coiled. */
const COIL: Partial<Pose> = { lean: 0.26, chest: 0.12, head: -0.12, armF: -1.2, elbF: 0.95, sword: 0.0, edge: 1, armB: 1.5, elbB: 0.1, two: 0, twist: -1, eye: 1 };
const LUNGE: Partial<Pose> = { lean: 0.68, chest: 0.18, head: -0.36, armF: 1.55, elbF: 0.02, sword: 0, edge: 1, armB: -0.95, elbB: 0.25, two: 0, twist: 1, eye: 1 };
/** the spear held up to the sky for the lightning */
const CALL: Partial<Pose> = { lean: -0.12, chest: -0.14, head: -0.34, armF: 3.05, elbF: 0.08, sword: -1.6, edge: 1, two: 0, armB: 0.8, elbB: 1.7, twist: -0.2, eye: 1 };
const HURL: Partial<Pose> = { lean: 0.5, chest: 0.2, head: -0.2, armF: 1.1, elbF: 0.08, sword: 0.55, edge: 1, two: 1, twist: 0.6, eye: 1 };

type BlowName = 'jab' | 'swing' | 'overhead' | 'twirl' | 'twirl2' | 'low' | 'thrust' | 'seize';
interface SBlow extends Blow { reach: number; peril?: Perilous; lunge?: number; spin?: boolean; low?: boolean; plant?: boolean; kind?: 'thrust' | 'slash' | 'heavy' }
const BLOWS: Record<BlowName, SBlow> = {
  // cocked at the shoulder, point at your face, then a short hard jab
  jab: {
    hit: 32, next: 40, end: 54, dmg: 14, reach: 72, kind: 'thrust', box: { ox: 6, oy: -50, w: 86, h: 26 },
    keys: [K(0, STANCE, 18.2, 0, [9, 0], [-9, 0]), K(8, JAB_DRAW, 17.6, -1.6, [9, 0], [-9.5, 0], easeOutCubic), K(12, { ...JAB_DRAW, armF: 2.75 }, 17.6, -2, [9, 0], [-9.5, 0]),
      K(22, { ...JAB_DRAW, armF: 2.8 }, 18.4, -0.8, [13, 5], [-9.5, 0], easeInOut), K(27, { ...JAB_DRAW, lean: 0.15, armF: 2.3, elbF: 1.3 }, 17.6, 2.5, [16, 0], [-8.5, 0], easeInOut),
      K(32, JAB_OUT, 16.8, 5.5, [17, 0], [-8, 0]), K(40, { ...JAB_OUT, armF: 1.6, elbF: 0.2 }, 17, 5, [17, 0], [-8, 0]), K(54, STANCE, 18, 2, [12, 0], [-7, 0], easeInOut)],
  },
  // laid back across his shoulders, then round over the top and down across you
  swing: {
    hit: 40, next: 46, end: 64, dmg: 17, reach: 58, box: { ox: -6, oy: -66, w: 84, h: 60 }, arc: [-2.3, 0.7],
    keys: [K(0, STANCE, 18.2, 0, [9, 0], [-9, 0]), K(14, SHOULDER, 18, -1.6, [8.5, 0], [-9, 0], easeInOut), K(20, { ...SHOULDER, sword: -3.4 }, 17.8, -2, [8.5, 0], [-9, 0]),
      K(30, { ...SHOULDER, sword: -3.5, lean: -0.1 }, 18.8, -0.6, [13, 5.5], [-9, 0], easeInOut), K(35, { ...SHOULDER, lean: 0.1, armF: 2.4, elbF: 1.2, sword: -2.6, twist: -0.6 }, 17, 3.4, [16, 0], [-8, 0], easeInOut),
      K(40, SWING_OUT, 16, 5, [16, 0], [-8, 0]), K(45, { ...SWING_OUT, armF: 0.7, sword: 0.9 }, 15.8, 5, [16, 0], [-8, 0], easeOutCubic), K(52, { ...SWING_OUT, armF: 0.65, sword: 0.9 }, 16, 4.6, [16, 0], [-8, 0]),
      K(64, STANCE, 18, 2, [12, 0], [-7, 0], easeInOut)],
  },
  // up on his toes, the spear raised high in both hands, then brought down like a mace
  overhead: {
    hit: 48, next: 70, end: 84, dmg: 24, heavy: true, reach: 60, kind: 'heavy', box: { ox: -2, oy: -74, w: 90, h: 74 }, arc: [-2.0, 0.85],
    keys: [K(0, STANCE, 18.2, 0, [9, 0], [-9, 0]), K(20, RAISE, 19.6, -1.8, [8, 0], [-9, 0], easeInOut), K(28, { ...RAISE, sword: -1.95, lean: -0.2 }, 19.6, -2.2, [8, 0], [-9, 0]),
      K(38, { ...RAISE, sword: -2.05, lean: -0.22 }, 20.4, -0.8, [13, 7], [-9, 0], easeInOut), K(43, { ...RAISE, lean: 0.05, armF: 2.7, sword: -1.4 }, 17.6, 4, [17, 0], [-8, 0], easeInOut),
      K(48, SMASH, 15, 6, [17, 0], [-7.5, 0]), K(53, { ...SMASH, lean: 0.7, armF: 0.95, sword: 0.75 }, 14.4, 6, [17, 0], [-7.5, 0], easeOutCubic), K(68, { ...SMASH, lean: 0.66 }, 14.6, 5.6, [17, 0], [-7.5, 0]),
      K(84, STANCE, 18, 3, [13, 0], [-6, 0], easeInOut)],
  },
  // spinning the spear before him in one hand, then the blade comes round at you
  twirl: {
    hit: 30, next: 36, end: 48, dmg: 12, reach: 50, spin: true, box: { ox: -8, oy: -66, w: 76, h: 60 }, arc: [-2.4, 1.0],
    keys: [K(0, STANCE, 18.2, 0, [9, 0], [-9, 0]), K(6, TW, 18, -0.5, [9, 0], [-9, 0], easeOutCubic), K(10, TW, 18, -0.5, [9, 0], [-9, 0]),
      K(20, { ...TW, armF: 1.3 }, 18.6, 0.4, [13, 5], [-9, 0], easeInOut), K(25, { ...TW, armF: 1.6, lean: 0.2 }, 17.4, 3, [16, 0], [-8, 0], easeInOut),
      K(30, TW_OUT, 16.6, 4.6, [16, 0], [-8, 0]), K(36, { ...TW_OUT, armF: 1.2 }, 16.8, 4.4, [16, 0], [-8, 0]), K(48, STANCE, 18, 2, [12, 0], [-7, 0], easeInOut)],
  },
  // ...and on: the next turn of the spin, a step on
  twirl2: {
    hit: 22, next: 28, end: 42, dmg: 12, reach: 50, spin: true, box: { ox: -8, oy: -66, w: 76, h: 60 }, arc: [-2.4, 1.0],
    keys: [K(0, TW, 17.6, 2, [9, 0], [-9, 0]), K(12, { ...TW, armF: 1.3 }, 18.6, 0.4, [13, 5], [-9, 0], easeInOut), K(17, { ...TW, armF: 1.6, lean: 0.2 }, 17.4, 3, [16, 0], [-8, 0], easeInOut),
      K(22, TW_OUT, 16.6, 4.6, [16, 0], [-8, 0]), K(28, { ...TW_OUT, armF: 1.2 }, 16.8, 4.4, [16, 0], [-8, 0]), K(42, STANCE, 18, 2, [12, 0], [-7, 0], easeInOut)],
  },
  // marked jump: the swipe. The spear dragged back along the stone, wide and low, back half turned; then round along the floor
  low: {
    hit: 48, next: 56, end: 78, dmg: 24, reach: 64, peril: 'sweep', low: true, box: { ox: -24, oy: -22, w: 128, h: 22 },
    keys: [K(0, STANCE, 18.2, 0, [9, 0], [-9, 0]), K(8, { ...SWIPE_WIND, armF: 0.55, elbF: 0.4, sword: 1.1, twist: -0.3, lean: 0.3 }, 14.4, 0, [12, 0], [-12, 0], easeInOut),
      K(18, SWIPE_WIND, 11, -3, [15, 0], [-15, 0], easeOutCubic), K(28, { ...SWIPE_WIND, sword: 2.62 }, 10.6, -3.4, [15, 0], [-15, 0]),
      K(38, { ...SWIPE_WIND, armF: -0.95, lean: 0.45 }, 11.4, -2.4, [18, 4], [-15, 0], easeInOut), K(43, { ...SWIPE_WIND, armF: -0.6, elbF: 0.1, sword: 2.3, twist: -0.2 }, 10.8, 1.5, [21, 0], [-14, 0], easeInOut),
      K(48, SWIPE_OUT, 10.6, 4, [21, 0], [-13, 0]), K(54, { ...SWIPE_OUT, armF: 1.6, sword: -0.1 }, 11, 4.4, [21, 0], [-13, 0], easeOutCubic), K(64, SWIPE_OUT, 11.6, 4, [21, 0], [-13, 0]),
      K(78, STANCE, 18, 2, [12, 0], [-7, 0], easeInOut)],
  },
  // marked dodge away: the spear driven into the stone and let go; the claw drawn back; then he lunges to seize Sen's throat
  seize: {
    hit: 46, next: 999, end: 72, dmg: 8, reach: 30, peril: 'grab', lunge: 340, plant: true, box: { ox: 2, oy: -64, w: 46, h: 52 },
    keys: [K(0, STANCE, 18.2, 0, [9, 0], [-9, 0]), K(4, { ...PLANT, armF: 0.3, elbF: 1.7 }, 18.8, 0, [9, 0], [-9, 0], easeOutCubic), K(8, PLANT, 17.6, 0.5, [10, 0], [-9, 0], easeInOut),
      K(18, CLAW_WIND, 15, -2.5, [11, 0], [-12, 0], easeOutCubic), K(26, { ...CLAW_WIND, armF: -2.45 }, 14.6, -3, [11, 0], [-12, 0]),
      K(36, { ...CLAW_WIND, armF: -2.5, lean: 0.5 }, 15.4, -1.6, [15, 5], [-12, 0], easeInOut), K(41, { ...CLAW_WIND, armF: -1.0, elbF: 0.9, lean: 0.55 }, 14.6, 3, [20, 0], [-10, 0], easeInOut),
      K(46, CLAW_OUT, 14.4, 7, [22, 0], [-8, 0]), K(54, { ...CLAW_OUT, armF: 1.6 }, 14.6, 6.6, [22, 0], [-8, 0]), K(72, EMPTY, 17.6, 3, [13, 0], [-7, 0], easeInOut)],
  },
  // marked the long thrust: coiled, the spear back at his hip and his hand out at you; then he and the spear cross the floor
  thrust: {
    hit: 50, next: 70, end: 82, dmg: 28, reach: 96, peril: 'thrust', lunge: 560, kind: 'thrust', box: { ox: 0, oy: -50, w: 126, h: 22 },
    keys: [K(0, STANCE, 18.2, 0, [9, 0], [-9, 0]), K(8, { ...COIL, armF: -0.3, elbF: 1.2, armB: 0.9 }, 17.4, -0.8, [9, 0], [-9, 0]), K(20, COIL, 15, -3, [10, 0], [-11, 0], easeInOut),
      K(30, { ...COIL, armF: -1.25 }, 14.6, -3.4, [10, 0], [-11, 0]), K(40, { ...COIL, armF: -1.3, lean: 0.3 }, 15.6, -2, [15, 5], [-11, 0], easeInOut),
      K(45, { ...COIL, armF: -0.6, lean: 0.4, armB: 0.8 }, 15.4, 3, [20, 0], [-9, 0], easeInOut), K(50, LUNGE, 14.6, 7, [22, 0], [-7, 0]), K(62, { ...LUNGE, lean: 0.64 }, 14.8, 7, [22, 0], [-7, 0]),
      K(82, STANCE, 18, 3, [13, 0], [-6, 0], easeInOut)],
  },
};
/** the lightning: up to the sky (t 14), struck (t 18), held crackling, then hurled along the floor (t 52) */
const BOLT_KEYS: Key[] = [K(0, STANCE, 18, 0, [9, 0], [-9, 0]), K(14, CALL, 19.4, -1, [8, 0], [-10, 0], easeOutCubic), K(40, { ...CALL, head: -0.4 }, 19.6, -1, [8, 0], [-10, 0]),
  K(46, { ...CALL, lean: 0, armF: 2.6, sword: -1.2 }, 19, 1, [12, 4], [-10, 0], easeInOut), K(52, HURL, 16, 5, [17, 0], [-8, 0], easeOutCubic), K(66, HURL, 16.4, 4.6, [17, 0], [-8, 0]),
  K(80, STANCE, 18, 2, [12, 0], [-7, 0], easeInOut)];
const BOLT_STRUCK = 18, BOLT_HURL = 52;
/** the darts: cocked (12), each jabbed out with a dart off the point (28, 44, 60), cocked again between */
const DART_SHOTS = [28, 44, 60];
const DART_KEYS: Key[] = [K(0, STANCE, 18, 0, [9, 0], [-9, 0]), K(12, JAV_DRAW, 18.6, -1.6, [9, 0], [-10, 0], easeOutCubic), K(22, JAV_DRAW, 18.6, -1.8, [9, 0], [-10, 0]),
  K(28, JAV_OUT, 17, 3, [14, 0], [-9, 0]), K(36, JAV_DRAW, 18.4, -1, [12, 0], [-10, 0], easeInOut), K(44, JAV_OUT, 17, 3, [14, 0], [-9, 0]), K(52, JAV_DRAW, 18.4, -1, [12, 0], [-10, 0], easeInOut),
  K(60, JAV_OUT, 17, 3, [14, 0], [-9, 0]), K(70, JAV_OUT, 17.2, 3, [14, 0], [-9, 0]), K(84, STANCE, 18, 1, [11, 0], [-8, 0], easeInOut)];
/** the storm: the spear held up to the sky while lightning falls where Sen stands, four times */
const STORM_KEYS: Key[] = [K(0, STANCE, 18, 0, [9, 0], [-9, 0]), K(14, CALL, 19.4, -1, [8, 0], [-10, 0], easeOutCubic), K(76, { ...CALL, head: -0.42 }, 19.6, -1, [8, 0], [-10, 0]), K(92, STANCE, 18, 0, [9, 0], [-9, 0], easeInOut)];

interface StringDef { blows: BlowName[]; near: number; far: number; p2?: true }
const STRINGS: StringDef[] = [
  { blows: ['jab', 'jab', 'swing'], near: 3, far: 0.2 },
  { blows: ['jab', 'jab', 'thrust'], near: 1.6, far: 0.4 },       // deflect, deflect, then the stamp
  { blows: ['swing', 'overhead'], near: 1.4, far: 0.2 },
  { blows: ['overhead'], near: 1.0, far: 0.3 },
  { blows: ['twirl', 'twirl2', 'twirl2'], near: 1.2, far: 0.1 },
  { blows: ['thrust'], near: 0.8, far: 2.6 },                      // from across the floor: the lunge covers it
  { blows: ['low'], near: 1.1, far: 0.6 },
  { blows: ['jab', 'low'], near: 1.1, far: 0.2 },                  // deflect, then jump
  { blows: ['seize'], near: 1.0, far: 0.15 },                      // dodge away
  // the storm at its worst
  { blows: ['jab', 'jab', 'swing', 'thrust'], near: 2.0, far: 0.3, p2: true },
  { blows: ['twirl', 'twirl2', 'twirl2', 'low'], near: 1.4, far: 0.1, p2: true },
  { blows: ['overhead', 'thrust'], near: 1.0, far: 0.3, p2: true },
  { blows: ['low', 'thrust'], near: 0.9, far: 0.6, p2: true },     // jump, then land and meet the thrust
  { blows: ['jab', 'seize'], near: 0.9, far: 0.1, p2: true },      // deflect, then dodge away
];
type Move = 'string' | 'bolt' | 'cloud' | 'darts' | 'storm';

const BROKEN: Key = { t: 0, p: { lean: 0.6, chest: 0.2, head: 0.1, armF: 0.5, elbF: 0.15, sword: 0.9, edge: 1, armB: 0.5, elbB: 0.2, two: 0, twist: 0.1, eye: 3 }, hip: 11, hx: 0, f: [9, 0], b: [-9, 0] };
const REEL: Key = { t: 0, p: { lean: -0.3, chest: -0.12, head: 0.2, armF: 1.9, elbF: 0.6, sword: -1.5, edge: 1, two: 0, armB: -0.9, elbB: 0.5, twist: -0.4, eye: 3 }, hip: 18.2, hx: -3, f: [6, 0], b: [-12, 0] };
const BLOCK: Key = { t: 0, p: { lean: 0.0, chest: 0.04, head: 0.02, armF: 1.0, elbF: 1.25, sword: -1.25, edge: 1, two: 1, twist: -0.2, eye: 1 }, hip: 17.4, hx: -1, f: [9, 0], b: [-10, 0] };
const SEIZED: Key = { t: 0, p: { lean: -0.12, chest: -0.1, head: 0.3, armF: 0.1, elbF: 0.2, sword: 1.2, two: 0, armB: 1.4, elbB: 1.6, twist: -0.2, eye: 3 }, hip: 18.6, hx: 0, f: [5, 0], b: [-6, 0] };
/** **Pinned**: Sen's foot has the spear down on the stone; he is dragged down after it, both hands still on the shaft. */
const PINNED: Key = { t: 0, p: { lean: 0.85, chest: 0.3, head: -0.12, armF: 0.35, elbF: 0.2, sword: 0.4, edge: 1, two: 1, twist: 0.6, eye: 3 }, hip: 10.5, hx: 4, f: [19, 0], b: [-8, 0] };
const KNEEL: Key = { t: 0, p: { lean: 0.5, chest: 0.2, head: 0.2, armF: 0.4, elbF: 0.9, sword: -1.5, edge: 1, two: 0, armB: 0.6, elbB: 0.4, twist: -0.3, eye: 3 }, hip: 10, hx: 0, f: [10, 0], b: [-9, 0] };

// colours: dusky storm-violet skin (not the blue of the gods), steel and mail, a dark red war coat, brass; the spear's lightning white-blue
const SKIN = '#463a52', SKIN_SHADE = '#2e2638', HAIR = '#0b0b12', BONE = '#e9dfc4';
const MAIL = '#3c414b', MAIL_LINE = '#23262d';
const STEEL_DK = '#3a404b', STEEL_MID = '#59616e', STEEL_HI = '#7f8896';
const BRASS = '#b58c3c', BRASS_DK = '#6d5424';
const COAT = '#8a2119', COAT_FAR = '#561410', COAT_SHADE = '#5a130e';
const SASH = '#a8291e', SASH_SHADE = '#6e1812', PLUME = '#8f1f18', PLUME_SHADE = '#5a120e';
const SHAFT = '#2c1f19', STEEL = '#b9c0cc', STEEL_LIT = '#eef3ff', GILT = BRASS;
/** a limb's colours, near and far */
type Pal = { skin: string; mail: string; cloth: string; boot: string; steel: string; hi: string; brass: string; claw: string };
const NEAR: Pal = { skin: SKIN, mail: MAIL, cloth: '#2b2833', boot: '#231a17', steel: STEEL_DK, hi: STEEL_MID, brass: BRASS, claw: BONE };
const FAR: Pal = { skin: '#2c2534', mail: '#2a2e35', cloth: '#1c1a21', boot: '#17110f', steel: '#2e333b', hi: '#424852', brass: '#6d5424', claw: '#9d967f' };

// ───────────────────────────────────────────── the numbers (see DESIGN.md: Boss balance ledger)
const HP = 420;            // vitality per phase
const POSTURE = 380;       // posture per phase
const REGEN = 15;          // posture recovered per second at full vitality: slow, on the user's word after the wolf
const BOLT_DMG = 18, STAMP_CUT = 34, DART_DMG = 14, STRIKE_DMG = 20, GRIP_SURGE = 5, GRIP_THROW = 10;
let STAGGER_LEN = 30;
export const tuneMeghanada = (k: { stagger?: number }) => { if (k.stagger) STAGGER_LEN = k.stagger; };

/** A stroke of lightning from the sky down onto a point: white, jagged, gone in a few frames. */
class SkyBolt implements Actor {
  private t = 0;
  private seed = Math.random() * 1000;
  constructor(private x: number, private y: number, private top: number) {}
  update(): boolean { return ++this.t < 10; }
  draw(ctx: CanvasRenderingContext2D) {
    const a = 1 - this.t / 10, rnd = (i: number) => { const v = Math.sin((this.seed + i) * 12.9898) * 43758.5453; return v - Math.floor(v); };
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const path = (amp: number) => {
      ctx.beginPath(); ctx.moveTo(this.x + (rnd(0) - 0.5) * 60, this.top);
      for (let i = 1; i < 12; i++) ctx.lineTo(this.x + (rnd(i) - 0.5) * amp * (1 - i / 12), lerp(this.top, this.y, i / 12));
      ctx.lineTo(this.x, this.y); ctx.stroke();
    };
    ctx.strokeStyle = `rgba(130,170,255,${0.5 * a})`; ctx.lineWidth = 7; path(60);
    ctx.strokeStyle = `rgba(240,245,255,${a})`; ctx.lineWidth = 2.2; path(60);
    const g = ctx.createRadialGradient(this.x, this.y, 2, this.x, this.y, 40);
    g.addColorStop(0, `rgba(230,240,255,${0.8 * a})`); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(this.x - 40, this.y - 40, 80, 80);
    ctx.restore();
  }
}

/** The thundercloud he goes into, and comes out of somewhere else: dark billows with lightning inside. */
class StormCloud implements Actor {
  t = 0;
  constructor(public x: number, public y: number, private tx: number, private len: number) {}
  update(): boolean { this.t++; return this.t < this.len + 24; }
  draw(ctx: CanvasRenderingContext2D) {
    const k = clamp(this.t / this.len, 0, 1), x = lerp(this.x, this.tx, easeInOut(k)), fade = this.t > this.len ? 1 - (this.t - this.len) / 24 : clamp(this.t / 8, 0, 1);
    ctx.save();
    for (let i = 0; i < 9; i++) {
      const a = i * 0.7 + this.t * 0.05, r = 16 + (i % 3) * 6, ox = Math.cos(a) * 16, oy = Math.sin(a * 1.3) * 10 - 34;
      ctx.globalAlpha = 0.85 * fade; ctx.fillStyle = i % 2 ? '#141626' : '#1d2036';
      ctx.beginPath(); ctx.ellipse(x + ox, this.y + oy, r, r * 0.75, 0, 0, Math.PI * 2); ctx.fill();
    }
    if (this.t % 6 < 2 && fade > 0.3) {
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = fade; ctx.strokeStyle = '#d8e6ff'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(x - 10 + Math.random() * 20, this.y - 50); for (let i = 1; i < 5; i++) ctx.lineTo(x + (Math.random() - 0.5) * 24, this.y - 50 + i * 9); ctx.stroke();
    }
    ctx.restore();
  }
}

/**
 * Where the storm will fall: a glow on the stone under Sen that tightens and crackles, then a stroke of lightning
 * from the sky onto it. Move off it; a dash away slips it, a dash into it does not.
 */
class StrikeMark implements Actor {
  t = 0;
  private hits = new Set<unknown>();
  constructor(private owner: Enemy, public x: number, private floor: number, readonly wait: number) {}
  get done() { return this.t > this.wait + 2; }
  update(w: World): boolean {
    this.t++;
    if (this.t === this.wait) {
      w.actors.push(new SkyBolt(this.x, this.floor, w.camera.y - 260));
      sfx.play('thunder', 0.55); w.camera.addTrauma(0.3);
      w.particles.sparks(this.x, this.floor - 2, 16, '#dfeaff', -Math.PI / 2, 2.4, 340);
      w.particles.dust(this.x, this.floor, 8);
    }
    if (this.t >= this.wait && this.t <= this.wait + 2) {
      const p = w.player;
      w.addHitbox(hitbox({ x: this.x - 16, y: this.floor - 140, w: 32, h: 140, team: 'enemy', owner: this.owner, hitSet: this.hits, damage: STRIKE_DMG,
        srcX: this.x, kbx: (Math.sign(p.cx - this.x) || 1) * 200, kby: -220, hitstop: 6, shake: 0.4, kind: 'heavy', unblockable: true, parryable: false }));
    }
    return this.t < this.wait + 14;
  }
  draw(ctx: CanvasRenderingContext2D) {
    const k = clamp(this.t / this.wait, 0, 1), a = this.t > this.wait ? Math.max(0, 1 - (this.t - this.wait) / 12) : 0.35 + 0.65 * k;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    ctx.save(); ctx.translate(this.x, this.floor); ctx.scale(1, 0.22);
    const r = 28 + 5 * Math.sin(this.t * (0.3 + k * 0.7));
    const g = ctx.createRadialGradient(0, 0, 2, 0, 0, r); g.addColorStop(0, `rgba(210,228,255,${0.75 * a})`); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(-r, -r, 2 * r, 2 * r); ctx.restore();
    // a ring that closes as it nears
    const rr = 34 * (1 - k) + 10;
    ctx.strokeStyle = `rgba(225,238,255,${0.85 * a})`; ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.ellipse(this.x, this.floor, rr, rr * 0.22, 0, 0, Math.PI * 2); ctx.stroke();
    // static crawling up off the stone
    if (k > 0.45 && this.t <= this.wait && this.t % 2 === 0) {
      ctx.lineWidth = 0.8;
      for (let i = 0; i < 2; i++) {
        let x = this.x + (Math.random() - 0.5) * 24, y = this.floor;
        ctx.beginPath(); ctx.moveTo(x, y);
        for (let n = 0; n < 4; n++) { x += (Math.random() - 0.5) * 8; y -= 4 + Math.random() * 8 * k; ctx.lineTo(x, y); }
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}

export class Meghanada extends Enemy {
  phase = 1;
  engaged = false;
  private finalBlow = false;
  private gait = new Gait();
  private plant = new Plant();
  private pose: Pose = IDLE;
  private joints: Joints = solve(IDLE);
  perches() { return this.shoulders(this.joints, SCALE); }
  private from: Pose = IDLE;
  private blend = 99;
  private blendLen = 7;
  private key = '';
  private clock = 0;
  private drawnFacing = 1;
  private lead = true;

  private string: BlowName[] = [];
  private idx = 0;
  /** where he is in the drawn blow (fractional: he moves quicker in his second life), and how long he has held */
  private raw = 0;
  private prevRaw = -1;
  private hold = 0;
  private waited = 0;
  private cd = 50;
  private last: Move | null = null;
  private lastString = -1;
  private circle = 0;
  private jolt = 0;
  /** the lightning in the spear, 0..1 */
  private charge = 0;
  private bolts = 0;
  private boltFrom = 0;
  private cloudCd = 0;
  private cloud: StormCloud | null = null;
  private stormCd = 0;
  private marksOut: StrikeMark[] = [];
  /** where his spear stands in the stone (world x) while he goes for Sen empty-handed; null while he holds it */
  private plantX: number | null = null;
  private pickT = 0;
  /** Sen's throat, while he holds him up (world) */
  private gripTo: Vec | null = null;
  private hidden = false;
  private healPunished = false;
  private sway = 0;
  private time = 0;

  private far = new RimLayer(0.6);
  private body = new RimLayer(0.6);
  private front = new RimLayer(0.6);

  constructor(x: number, y: number) {
    super(x, y, 28, 64, HP);
    this.name = 'Meghanada';
    this.killName = 'meghanada';
    this.killScale = SCALE;
    this.isBoss = true;
    this.poiseMax = 99999;
    this.kbResist = 0.85;
    this.postureMax = POSTURE;
    this.postureRegen = REGEN;
    this.postureDelay = 60;           // a full second untouched before it starts to come back
    this.guardPostureMult = 0.55;
    this.vitalityMult = 0.45;
    this.staggerKeepsVitality = true;
    this.answerPostureMult = 0.75;
    this.stampCut = STAMP_CUT;
    this.pinName = 'Spear Pinned';
    this.pinReach = 42;               // Sen's foot comes down on the shaft just behind the blade
    this.deflectStagger = 0;
    this.guardSkill = 0.35;
    this.deflectSkill = 0.3;
    this.guardStates = ['stance', 'guard'];
    this.guardLen = 20;
    this.chakraDrop = 60;
    this.markLift = 30;
    this.setState('idle');
  }

  get marks() { return this.phase === 1 ? 2 : 1; }
  /** he moves quicker in his second life, but the reads stay the same */
  private get speed() { return this.phase === 2 ? 1.12 : 1; }
  brokenLen() { return 150; }
  recoverState() { return 'stance'; }

  // ───────────────────────────── what the tests may ask
  /** The next blow coming at Sen: frames until it lands and what answers it (for scripted fights). */
  threat(): { in: number; answer: 'deflect' | 'jump' | 'stamp' | 'dodge' } | null {
    if (this.state !== 'blow') return null;
    const b = this.current, still = b.hit - STEP;
    if (this.raw >= b.hit) return null;
    const left = (b.hit - this.raw) / this.speed + (this.raw <= still ? this.hold - this.waited : 0);
    return { in: Math.ceil(left), answer: b.peril === 'thrust' ? 'stamp' : b.peril === 'sweep' ? 'jump' : b.peril === 'grab' ? 'dodge' : 'deflect' };
  }

  /** Any of his lightning still on the floor: while it is, he does not come in. */
  shotsOut(w: World): boolean { return this.marksOut.some((m) => !m.done) || w.projectiles.some((s) => s.owner === this && !s.dead && !s.reflected); }

  // ───────────────────────────── taking blows
  receiveHit(hb: Hitbox, w: World): HitResult {
    if (this.state === 'idle' || this.state === 'wake' || this.state === 'rise' || this.hidden) return 'immune';
    if (!this.engaged) this.engage(w);
    return super.receiveHit(hb, w);
  }

  onParried(w: World, hb?: Hitbox) {
    const b = this.state === 'blow' ? this.current : null;
    const last = !!b && this.idx >= this.string.length - 1;
    super.onParried(w, hb);
    this.jolt = 1;
    w.particles.sparks(this.cx + this.facing * 16, this.cy - 12, 8, '#dfe9ff', 0, Math.PI * 2, 280);
    if (this.state === 'broken') return;
    if (b && last && (b.heavy || b.peril === 'thrust' || this.string.length > 2)) this.stagger(STAGGER_LEN); // the end of a string, or his heavy blow, turned aside
  }
  onDeflectSen(w: World) { if (!this.shotsOut(w)) this.begin(w, ['jab']); }
  afterGuard(w: World) {
    if (this.distX(w) < 110 && Math.random() < 0.5 && !this.shotsOut(w)) this.begin(w, ['swing']);
    else this.setState('stance');
  }

  /** The claw caught him: up by the throat, the storm through him three times, then thrown down. */
  onGrab(w: World) {
    if (this.dead || w.player.state === 'dead') return;
    this.setState('grip');
    this.vx = 0;
    sfx.play('heavyHit');
    w.camera.addTrauma(0.5);
    input.rumble(300, 1, 1);
  }

  die(w: World) {
    if (!this.finalBlow) {
      this.hp = 1;
      if (this.state !== 'broken') this.postureBreak(w);
      return;
    }
    super.die(w);
    this.engaged = false;
    this.storm(w, 0);
    w.time.slowmo(1.4, 0.25);
    w.camera.addTrauma(0.7);
    input.rumble(500, 1, 1);
    w.player.hp = Math.max(w.player.hp, 100);
    w.fx.push(new TextPop(this.cx, this.y - 30, 'Meghanada has fallen', '#dfe9ff', 12, 2.4));
    sfx.play('thunder', 0.6);
  }

  postureBreak(w: World) {
    this.unhide();
    super.postureBreak(w);
  }

  deathblow(w: World) {
    if (this.phase === 1) {
      // the first: he goes down on one knee; the storm comes down on him and he rises in it
      this.phase = 2;
      this.plantX = null; // the storm puts the spear back in his hand
      this.hp = this.maxHp;
      this.posture = 0;
      this.postureRegen = REGEN * 1.1;
      this.perilousT = 999;
      this.setState('rise');
      this.vx = 0;
      w.fx.push(new TextPop(this.cx, this.y - 26, 'One mark remains', GOLD, 10, 1.4));
      return;
    }
    this.finalBlow = true;
    super.deathblow(w);
  }

  private storm(w: World, mood: number) { const s = w.stage as unknown as { mood?: number } | null; if (s && 'mood' in s) s.mood = mood; }
  /** lightning from the sky onto a point in the world */
  private lightning(w: World, x: number, y: number) {
    w.actors.push(new SkyBolt(x, y, w.camera.y - 260));
    const s = w.stage as unknown as { strike?: (x?: number) => void } | null;
    const vw = (w.camera as unknown as { viewW?: number }).viewW ?? 640;
    s?.strike?.(clamp((x - w.camera.x) / vw + 0.5, 0, 1));
    w.screenFlash('#dfe8ff', 0.25);
    w.camera.addTrauma(0.35);
    sfx.play('thunder');
  }

  private engage(w: World) {
    if (this.engaged) return;
    this.engaged = true;
    w.card = { title: 'Meghanada', sub: 'The Thunder of Lanka' };
    w.areaTitleT = 1;
  }

  // ───────────────────────────── deciding
  private get current(): SBlow { return BLOWS[this.string[this.idx]] ?? BLOWS.jab; }
  private begin(w: World, blows: BlowName[]) {
    if (this.plantX !== null) { this.setState('regrip'); return; } // nothing to strike with: the spear is in the stone
    this.string = blows; this.idx = 0;
    this.facePlayer(w);
    this.lead = this.joints.anF.x >= this.joints.anB.x;
    this.blow();
  }
  private blow() {
    const name = this.string[this.idx], b = this.current;
    // the heavy blows may hang at the top, as long as he likes: press on the foot, not the count
    this.hold = name === 'overhead' ? [0, 0, 12, 22][Math.floor(Math.random() * 4)] : name === 'thrust' && Math.random() < 0.35 ? 12 : 0;
    this.waited = 0; this.raw = 0; this.prevRaw = -1;
    this.newAttack();
    this.setState('blow');
    if (b.peril) this.announcePerilous(b.peril, Math.round(b.hit / this.speed) + this.hold);
  }

  private choose(w: World): Move {
    const far = this.distX(w) > 170, p2 = this.phase === 2;
    const storm = p2 && this.stormCd <= 0, cloud = p2 && this.cloudCd <= 0;
    const opts: [Move, number][] = far
      ? [['string', 1.5], ['bolt', p2 ? 1.1 : 1.6], ['darts', p2 ? 1.3 : 0], ['storm', storm ? 1.1 : 0], ['cloud', cloud ? 1.1 : 0]]
      : [['string', 4], ['bolt', 0], ['darts', p2 ? 0.7 : 0], ['storm', storm ? 0.6 : 0], ['cloud', cloud ? 0.5 : 0]]; // (the bolt is thrown from range: point-blank it could not be jumped)
    const pool = opts.filter(([m, x]) => x > 0 && (m !== this.last || m === 'string'));
    let r = Math.random() * pool.reduce((a, [, x]) => a + x, 0);
    for (const [m, x] of pool) if ((r -= x) <= 0) return (this.last = m);
    return (this.last = 'string');
  }
  private pickString(w: World): BlowName[] {
    const far = this.distX(w) > 140, p2 = this.phase === 2;
    const opts = STRINGS.map((s, i) => ({ i, x: (s.p2 && !p2 ? 0 : far ? s.far : s.near) * (i === this.lastString ? 0.35 : 1) }));
    let r = Math.random() * opts.reduce((a, o) => a + o.x, 0);
    for (const o of opts) if ((r -= o.x) <= 0) { this.lastString = o.i; return STRINGS[o.i].blows; }
    return STRINGS[0].blows;
  }
  private start(w: World, m: Move) {
    this.facePlayer(w);
    if (m === 'string') { this.begin(w, this.pickString(w)); return; }
    if (m === 'bolt') { this.bolts = this.phase === 2 ? (Math.random() < 0.4 ? 3 : 2) : 1; this.boltFrom = 0; this.setState('bolt'); return; }
    if (m === 'darts') { this.setState('darts'); return; }
    if (m === 'storm') { this.stormCd = 480; this.setState('storm'); return; }
    this.cloudCd = 600; this.setState('cloud');
  }

  private arena(w: World) {
    const st = w.level.yard ?? w.level.stage;
    return st ? { lo: st.left + 40, hi: st.right - 40, floor: st.floorY } : { lo: 60, hi: w.map.pxW - 60, floor: this.feetY };
  }
  private unhide() { if (this.hidden) { this.hidden = false; this.invuln = false; } }

  update(w: World) {
    super.update(w);
    this.time += DT;
    if (!this.dead || this.fell) this.animate();
  }

  think(w: World) {
    const p = w.player, adx = this.distX(w);
    if (this.cloudCd > 0) this.cloudCd--;
    if (this.stormCd > 0) this.stormCd--;
    this.marksOut = this.marksOut.filter((m) => !m.done);
    if (this.state !== 'grip') this.gripTo = null;
    this.charge = Math.max(0, this.charge - 0.03);
    switch (this.state) {
      case 'idle':
        // his spear planted beside him, the storm gathering; he waits for someone to come up the wall
        this.vx = 0;
        if (this.t === 0) this.storm(w, 0);
        if (adx < 300 && p.state !== 'dead') this.setState('wake');
        break;
      case 'wake':
        // up goes the spear, and the sky answers him
        this.vx = 0;
        if (this.t === BOLT_STRUCK) { this.lightning(w, this.tipWorld().x, this.tipWorld().y); this.charge = 1; this.engage(w); }
        if (this.t > BOLT_STRUCK && this.t < 40) this.charge = 1;
        if (this.t >= 64) { this.cd = 30; this.setState('stance'); }
        break;
      case 'rise':
        this.vx = 0;
        if (this.t === 40) { this.lightning(w, this.cx, this.cy - 20); this.storm(w, 1); w.screenFlash('#ffffff', 0.4); this.charge = 1; }
        if (this.t >= 100) { this.cd = 24; this.setState('stance'); }
        break;
      case 'stance': {
        if (p.state === 'dead') { this.vx = 0; break; }
        if (this.plantX !== null) { this.setState('regrip'); break; }
        this.facePlayer(w);
        this.circle += 0.03;
        // his lightning is on the floor: keep off and let it run
        if (this.shotsOut(w)) {
          const keep = 180;
          this.vx = adx < keep - 20 ? -this.facing * 90 : adx > keep + 40 ? this.facing * 50 : Math.sin(this.circle) * 18;
          this.cd = Math.max(this.cd, 22);
          break;
        }
        // a flask drunk in front of him is answered: the thrust from across the floor, the jab up close
        const drinking = p.state === 'skill' && p.skill?.id === 'flask';
        if (drinking && !this.healPunished && adx < 300) { this.healPunished = true; this.begin(w, adx > 110 ? ['thrust'] : ['jab']); break; }
        if (!drinking) this.healPunished = false;
        const want = 96, sp = this.phase === 2 ? 1.2 : 1;
        if (adx > want + 18) this.vx = this.facing * (adx > 220 ? 120 : 70) * sp;
        else if (adx < want - 34) this.vx = -this.facing * 46;
        else this.vx = Math.sin(this.circle) * 16;
        if (--this.cd <= 0 && this.grounded) this.start(w, this.choose(w));
        break;
      }
      case 'blow': this.strike(w); break;
      case 'bolt': this.boltMove(w); break;
      case 'cloud': this.cloudMove(w); break;
      case 'darts': this.dartsMove(w); break;
      case 'storm': this.stormMove(w); break;
      case 'grip': this.gripMove(w); break;
      case 'regrip': {
        // back to the spear in the stone, his back to Sen: the price of the grab
        if (this.plantX === null) { this.setState('stance'); break; }
        const dx = this.plantX - this.cx;
        if (Math.abs(dx) > 10 && this.t < 150) { this.facing = Math.sign(dx) || this.facing; this.vx = Math.sign(dx) * 120; this.pickT = 0; break; }
        this.vx = 0;
        if (++this.pickT === 1) sfx.play('cloth');
        if (this.pickT >= 8) {
          this.plantX = null;
          sfx.play('scrape', 0.6);
          w.particles.stones(this.cx + this.facing * 4, this.feetY - 2, 4, '#5a5a66');
          this.cd = 18;
          this.setState('stance');
        }
        break;
      }
      case 'guard': break;
      case 'flinch': this.setState('stance'); break;
      case 'stagger':
        this.vx *= 0.86;
        if (this.t >= this.staggerFrames) { this.cd = 14; this.setState('stance'); }
        break;
    }
  }

  private strike(w: World) {
    const b = this.current, still = b.hit - STEP, name = this.string[this.idx];
    // the clock: still at the drawn pose for `hold` frames before the foot lifts
    this.prevRaw = this.raw;
    if (this.raw >= still && this.waited < this.hold) this.waited++;
    else this.raw += this.speed;
    const cross = (x: number) => this.prevRaw < x && this.raw >= x, tl = this.raw;
    this.vx = 0;
    if (tl < still) this.facePlayer(w);
    // the step carries him into reach, no further (the thrust: across the floor)
    const gap = this.distX(w) - b.reach;
    if (tl >= still + 3 && tl <= b.hit - STAMP && (w.player.cx - this.cx) * this.facing > 0) this.vx = this.facing * clamp(gap * 9, 0, b.lunge ?? 340);
    if (b.lunge && tl >= b.hit - 3 && tl < b.hit + 2 && gap > 0) this.vx = this.facing * Math.min(b.lunge, gap * 14);
    if (cross(still + 1)) sfx.play('cloth', 0.8);
    // the grab: the spear driven into the stone, and let go
    if (b.plant && cross(8)) {
      this.plantX = this.cx + this.facing * this.joints.haF.x * SCALE;
      sfx.play('slam', 0.6); w.camera.addTrauma(0.15);
      w.particles.dust(this.plantX, this.feetY, 8); w.particles.stones(this.plantX, this.feetY - 2, 5, '#5a5a66');
    }
    if (b.plant && cross(18)) sfx.play('growl', 0.7);
    if (cross(b.hit - STAMP)) {
      sfx.play('land', 0.9);
      w.particles.dust(this.cx + this.facing * 18, this.feetY, 6, -this.facing);
      if (b.heavy || b.peril) w.camera.addTrauma(0.12);
    }
    // the point grinding on the stone behind him, throwing sparks: he is coming in low
    if (b.low && tl > 10 && tl < b.hit - 6 && this.t % 3 === 0) {
      const tip = this.tipWorld();
      w.particles.sparks(tip.x, this.feetY - 1, 3, '#ffd28a', -Math.PI / 2 - this.facing * 0.6, 1.4, 220);
      if (this.t % 9 === 0) sfx.play('scrape', 0.35);
    }
    if (b.spin && tl < b.hit - 3 && this.t % 7 === 0) sfx.play('swish', 0.45);
    if (cross(b.hit - 2)) sfx.play(b.heavy || b.peril ? 'swishHeavy' : 'swish', 0.95);
    if (cross(b.hit)) {
      if (b.arc) {
        const [a0, a1] = this.facing > 0 ? b.arc : [Math.PI - b.arc[0], Math.PI - b.arc[1]];
        w.fx.push(new SlashArc(this.cx + this.facing * 14, this.feetY - 36, 52, a0, a1, b.heavy ? 8 : 6, 0.15, '#e8eeff'));
      }
      if (name === 'low') {
        // the swipe's trail: a wide flat ring along the floor round him, and the stone thrown up
        const gx = this.cx + this.facing * 18, gy = this.feetY - 5;
        w.fx.push(new CustomFx(0.24, (ctx, k) => {
          ctx.save(); ctx.globalAlpha = 1 - k; ctx.strokeStyle = '#eef3ff'; ctx.lineCap = 'round';
          ctx.lineWidth = 6 * (1 - k) + 0.8;
          ctx.beginPath(); ctx.ellipse(gx, gy, 88 + 10 * k, 13, 0, 0.12, Math.PI - 0.12); ctx.stroke();
          ctx.globalAlpha = 0.5 * (1 - k); ctx.lineWidth = 2;
          ctx.beginPath(); ctx.ellipse(gx, gy, 70 + 6 * k, 9, 0, 0.2, Math.PI - 0.2); ctx.stroke();
          ctx.restore();
        }, false));
        w.particles.sparks(this.cx + this.facing * 50, this.feetY - 2, 16, '#ffd28a', -Math.PI / 2, 2, 320);
        w.particles.dust(this.cx + this.facing * 40, this.feetY, 10, this.facing);
        w.camera.addTrauma(0.15);
      }
      if (name === 'thrust') w.fx.push(new Ring(this.cx + this.facing * 90, this.feetY - 40, 3, 26, 0.2, '#e8eeff', 2));
      if (name === 'overhead') { w.camera.addTrauma(0.3); w.particles.stones(this.cx + this.facing * 52, this.feetY - 2, 8, '#5a5a66'); }
    }
    if (tl >= b.hit && tl < b.hit + 4) {
      const [ox, oy, bw, bh] = [b.box.ox, b.box.oy, b.box.w, b.box.h];
      this.emit(w, ox, oy, bw, bh, b.peril
        ? { damage: b.dmg, unblockable: true, parryable: b.peril === 'thrust', perilous: b.peril, kind: b.peril === 'thrust' ? 'thrust' : 'heavy', kbx: this.facing * 220, kby: -200, hitstop: 7, shake: 0.35 }
        : { damage: b.dmg, kbx: this.facing * (b.heavy ? 260 : 180), kby: -80, hitstop: b.heavy ? 7 : 5, shake: b.heavy ? 0.3 : 0.18, kind: b.kind ?? 'slash', crush: b.heavy ? 1.3 : 1 });
    }
    const more = this.idx < this.string.length - 1;
    if (more && tl >= b.next) {
      if (this.distX(w) < 160 && w.player.state !== 'dead' && !this.shotsOut(w)) { this.idx++; this.facePlayer(w); this.blow(); return; }
      this.string = this.string.slice(0, this.idx + 1);
    }
    if (tl >= b.end) { this.cd = Math.round(this.phase === 2 ? rand(16, 40) : rand(28, 60)); this.setState(this.plantX !== null ? 'regrip' : 'stance'); }
  }

  /** The bolt: the spear to the sky, the sky strikes it, and he hurls the lightning along the floor. */
  private boltMove(w: World) {
    const t = this.t + this.boltFrom;
    this.vx = 0;
    if (t < BOLT_HURL - 6) this.facePlayer(w);
    if (t === BOLT_STRUCK) { const tip = this.tipWorld(); this.lightning(w, tip.x, tip.y); }
    if (t > BOLT_STRUCK && t < BOLT_HURL) { this.charge = 1; if (this.t % 6 === 0) sfx.play('crackle', 0.5); }
    if (t === BOLT_HURL) {
      const { floor } = this.arena(w);
      const s = new Projectile('vajra', this.cx + this.facing * 46, floor - 16, this.facing * 340, 0, 'enemy', BOLT_DMG, this, 9, 300);
      s.gy = floor; s.unblockable = true; s.parryable = false; s.perilous = 'sweep'; s.maxDist = 760;
      w.projectiles.push(s);
      sfx.play('zap'); w.camera.addTrauma(0.25);
      w.particles.sparks(this.cx + this.facing * 46, floor - 6, 16, '#cfe4ff', -Math.PI / 2, 2.4, 320);
    }
    if (t >= BOLT_HURL + 14 && --this.bolts > 0) { this.boltFrom = 26; this.setState('bolt'); return; } // again: up and struck, quicker
    if (t >= 80) { this.cd = this.phase === 2 ? 20 : 34; this.setState('stance'); }
  }

  /** Three darts of lightning off the spear's point, each cocked and jabbed: deflect each one back at him. */
  private dartsMove(w: World) {
    const t = this.t;
    this.vx = 0;
    if (t < DART_SHOTS[0] - 6 || DART_SHOTS.some((s) => t === s - 9)) this.facePlayer(w);
    if (t > 8 && t < 66) { this.charge = 1; if (t % 7 === 0) sfx.play('crackle', 0.4); }
    if (DART_SHOTS.includes(t)) {
      const tip = this.tipWorld(), y = this.feetY - 15; // Sen's chest: he stands 30 high
      const s = new Projectile('dart', tip.x, y, this.facing * 380, 0, 'enemy', DART_DMG, this, 7, 200);
      s.parryable = true;
      w.projectiles.push(s);
      sfx.play('zap', 0.8); sfx.play('swish', 0.6);
      w.particles.sparks(tip.x, y, 8, '#dfeaff', this.facing > 0 ? 0 : Math.PI, 1.2, 260);
    }
    if (t >= 84) { this.cd = this.phase === 2 ? 22 : 34; this.setState('stance'); }
  }

  /** The spear to the sky, and the storm falls where Sen stands: four strokes, one after another. */
  private stormMove(w: World) {
    const t = this.t, p = w.player;
    this.vx = 0;
    if (t < 14) this.facePlayer(w);
    if (t === 16) { const tip = this.tipWorld(); this.lightning(w, tip.x, tip.y); }
    if (t > 16 && t < 80) { this.charge = 1; if (t % 6 === 0) sfx.play('crackle', 0.5); }
    if (t >= 24 && t <= 78 && (t - 24) % 18 === 0) {
      const { lo, hi, floor } = this.arena(w);
      const m = new StrikeMark(this, clamp(p.cx + p.vx * 0.12, lo, hi), floor, 40);
      w.actors.push(m); this.marksOut.push(m);
      sfx.play('crackle', 0.7);
    }
    if (t >= 92) { this.cd = 26; this.setState('stance'); }
  }

  /** Sen held up by the throat: three surges of the storm through him, then thrown down. */
  private gripMove(w: World) {
    const p = w.player, t = this.t;
    this.vx = 0;
    if (p.state === 'dead') { this.setState('regrip'); return; }
    const hand = { x: this.cx + this.facing * this.joints.haF.x * SCALE, y: this.feetY + this.joints.haF.y * SCALE };
    p.x = hand.x + this.facing * 3 - p.w / 2;
    p.y = hand.y - 8;
    p.vx = 0; p.vy = 0;
    p.hurtLen = 999;
    this.gripTo = { x: p.cx, y: p.y + 10 };
    if (t === 16 || t === 30 || t === 44) {
      if (!w.dev.health) p.hp -= GRIP_SURGE;
      this.charge = 1;
      sfx.play('zap'); sfx.play('crackle');
      w.screenFlash('#dfe8ff', 0.2); w.camera.addTrauma(0.25); input.rumble(160, 0.8, 0.8);
      w.particles.sparks(p.cx, p.cy, 14, '#cfe4ff', 0, Math.PI * 2, 300);
      if (p.hp <= 0) { p.hp = 0; p.die(w); this.setState('regrip'); return; }
    }
    if (t === 56) {
      p.x = this.cx + this.facing * 30 - p.w / 2;
      p.y = this.feetY - p.h - 6;
      p.hurt(w, GRIP_THROW, this.facing);
      sfx.play('slam'); w.camera.addTrauma(0.5);
      w.particles.dust(p.cx, this.feetY, 12);
    }
    if (t >= 70) this.setState('regrip');
  }

  /** Into the thundercloud, and out of it behind Sen, already coiled for the thrust. */
  private cloudMove(w: World) {
    const p = w.player;
    this.vx = 0;
    if (this.t === 0) { sfx.play('crackle', 0.8); sfx.play('thunder', 0.5); }
    if (this.t === 12) {
      const { lo, hi } = this.arena(w);
      let tx = p.cx - (p.facing || 1) * 110;
      if (tx < lo || tx > hi) tx = p.cx + (p.facing || 1) * 110;
      tx = clamp(tx, lo, hi);
      this.cloud = new StormCloud(this.cx, this.feetY, tx, 30);
      w.actors.push(this.cloud);
      this.hidden = true; this.invuln = true;
    }
    if (this.t === 42 && this.cloud) {
      const tx = (this.cloud as unknown as { tx: number }).tx;
      this.x = tx - this.w / 2; this.px = this.x;
      this.unhide();
      this.facePlayer(w);
      this.lightning(w, this.cx, this.feetY - 30);
      this.begin(w, ['thrust']);
    }
  }

  // ───────────────────────────── moving
  /** where the spear's point is, in the world */
  private tipWorld(): Vec {
    if (this.plantX !== null) return { x: this.plantX, y: this.feetY - (20 + SPEAR_FWD) * SCALE };
    const j = this.joints, d = norm(vsub(j.swordTip, j.swordBase)), tip = vadd(j.haF, vmul(d, SPEAR_FWD));
    return { x: this.cx + this.facing * tip.x * SCALE, y: this.feetY + tip.y * SCALE };
  }

  private animate() {
    this.clock++;
    this.jolt *= 0.84;
    this.sway = lerp(this.sway, clamp(-this.vx / 260, -1, 1), 0.1);
    const s = this.dead ? 'dead' : this.mien, sl = !this.dead && this.slain?.kill.foe ? this.slain : null, held = !this.dead && (this.seized > 0 || !!this.slain);
    const pinned = !held && !this.dead && this.pin >= 0;
    const afoot = !held && !pinned && (s === 'stance' || s === 'idle' || s === 'regrip');
    const key = sl ? 'slain' : held ? 'held' : pinned ? 'pinned' : s === 'blow' ? `blow:${this.idx}:${this.string[this.idx]}` : s === 'bolt' ? `bolt:${this.boltFrom}` : s === 'grip' ? `grip:${this.t < 50 ? 0 : 1}` : afoot ? `afoot:${s === 'regrip' ? 1 : 0}` : s;
    if (key !== this.key) {
      this.key = key;
      this.from = this.pose;
      this.blend = 0;
      this.blendLen = pinned ? 3 : sl ? 7 : s === 'dead' ? 22 : s === 'stagger' || s === 'guard' ? 4 : s === 'broken' ? 14 : afoot ? 12 : 6;
    }
    let target: Pose;
    if (afoot) {
      target = this.gait.update({
        cx: this.cx / SCALE, vx: (this.x - this.px) / DT / SCALE, facing: this.facing, dt: DT, time: this.clock / 60,
        ready: s === 'stance' ? 1 : 0, sneaking: false, crouching: false,
      }, this.joints);
      const br = Math.sin(this.clock * 0.045) * 0.03;
      if (s === 'stance') Object.assign(target, { ...STANCE, sword: -0.28 + br, lean: target.lean * 0.6, fore: 0 });
      else if (s === 'regrip') Object.assign(target, { ...EMPTY, lean: target.lean, fore: 0 });
      else Object.assign(target, { armF: 0.35, elbF: 1.3, sword: -1.5, edge: 1, two: 0, armB: 0.25, elbB: 0.4, fore: 0, twist: -0.4, eye: 1 }); // the spear planted upright beside him
    } else {
      this.gait.release();
      const t = this.t;
      target = pinned ? mixPose(drawing(BLOWS.thrust.keys, BLOWS.thrust.hit + 2, this.lead), drawing([PINNED], 0, this.lead), this.pin)
        : sl ? drawing(sl.kill.foe!, sl.t, this.lead) : s === 'dead' ? FALLEN[this.fell ?? 'face'] : held ? drawing([SEIZED], 0, this.lead)
        : s === 'blow' ? drawing(this.current.keys, this.raw, this.lead)
        : s === 'bolt' ? drawing(BOLT_KEYS, t + this.boltFrom, this.lead)
        : s === 'wake' ? drawing(BOLT_KEYS, Math.min(t, 40), this.lead)
        : s === 'rise' ? (t < 40 ? drawing([KNEEL], 0, this.lead) : drawing(BOLT_KEYS, clamp(t - 26, 14, 40), this.lead))
        : s === 'cloud' ? drawing([{ ...KNEEL, hip: 13 }], 0, this.lead)
        : s === 'darts' ? drawing(DART_KEYS, t, this.lead)
        : s === 'storm' ? drawing(STORM_KEYS, t, this.lead)
        : s === 'grip' ? drawing([t < 50 ? HOLD_UP : THROW], 0, this.lead)
        : s === 'guard' ? drawing([BLOCK], 0, this.lead) : s === 'stagger' ? drawing([REEL], 0, this.lead) : drawing([BROKEN], 0, this.lead);
    }
    this.blend++;
    const k = clamp(this.blend / this.blendLen, 0, 1);
    const out = k < 1 ? mixPose(this.from, target, easeInOut(k)) : { ...target };
    if (this.jolt > 0.02) { out.lean -= 0.16 * this.jolt; out.armF += 0.3 * this.jolt; out.sword -= 0.4 * this.jolt; out.head += 0.1 * this.jolt; }
    // the twirl: the spear spins before him, round and round, until the blow comes off it
    if (s === 'blow' && this.current.spin && this.raw > 3 && this.raw < this.current.hit - 3) out.sword = -this.clock * 0.55;
    out.ground = false; out.roll = 1;
    if (afoot) this.gait.resolve(out);
    if (s === 'blow' && !held) this.plant.update(out, this.joints, this.cx / SCALE, this.facing, (this.px + this.w / 2) / SCALE, this.drawnFacing, { free: this.lead ? 0 : 1 });
    else this.plant.release();
    this.drawnFacing = this.facing;
    this.pose = out;
    // both hands on the shaft: the far hand is put on it (the skeleton's own two-handed grip is a sword's)
    const grip = out.two > 0.5;
    const j = solve({ ...out, two: 0 });
    // pinned: the spear is turned down until its blade lies on the stone, under Sen's foot
    if (pinned && this.pin > 0) {
      const d0 = norm(vsub(j.swordTip, j.swordBase)), L = SPEAR_FWD + 0.5, h = Math.max(0, -0.7 - j.haF.y);
      const down = h >= L ? { x: 0, y: 1 } : norm({ x: Math.sqrt(L * L - h * h), y: h });
      const d = norm({ x: lerp(d0.x, down.x, this.pin), y: lerp(d0.y, down.y, this.pin) });
      j.swordBase = { ...j.haF }; j.swordTip = vadd(j.haF, vmul(d, 10));
    } else {
      // the spear never goes into the stone: its point rides along the floor (the swipe drags and sweeps on it)
      const d0 = norm(vsub(j.swordTip, j.swordBase)), L = SPEAR_FWD + 1;
      if (d0.y > 0 && j.haF.y + d0.y * L > -0.8) {
        const h = Math.max(0, -0.8 - j.haF.y), sx = d0.x >= 0 ? 1 : -1;
        const d = h >= L ? { x: 0, y: 1 } : { x: (sx * Math.sqrt(L * L - h * h)) / L, y: h / L };
        j.swordBase = { ...j.haF }; j.swordTip = vadd(j.haF, vmul(d, 10));
      }
    }
    if (grip) {
      const d = norm(vsub(j.swordTip, j.swordBase)), target2 = vadd(j.haF, vmul(d, -GRIP));
      const L1 = DIM.UARM, L2 = DIM.FARM, dx = target2.x - j.shB.x, dy = target2.y - j.shB.y, D = clamp(Math.hypot(dx, dy), 0.5, L1 + L2 - 0.05);
      const a = Math.acos(clamp((L1 * L1 + D * D - L2 * L2) / (2 * L1 * D), -1, 1)), base = Math.atan2(dy, dx);
      const e1 = { x: j.shB.x + Math.cos(base + a) * L1, y: j.shB.y + Math.sin(base + a) * L1 }, e2 = { x: j.shB.x + Math.cos(base - a) * L1, y: j.shB.y + Math.sin(base - a) * L1 };
      j.elB = e1.y > e2.y ? e1 : e2; // the elbow hangs
      const reach = Math.hypot(dx, dy) <= L1 + L2;
      j.haB = reach ? target2 : { x: j.shB.x + (dx / D) * (L1 + L2), y: j.shB.y + (dy / D) * (L1 + L2) };
    }
    this.joints = j;
  }

  // ───────────────────────────── drawing
  /**
   * The look: a rakshasa war-prince dressed for battle, in the armour of an Indian warrior of the old courts. A spiked
   * steel helmet (*khud*) with a nasal bar and a mail curtain over the neck and a red plume; a mail shirt under the
   * four plates of the *char-aina* ("four mirrors"); a quilted war coat split for riding to above the knee, a red
   * waist sash; steel forearm guards (*dastana*) pointed past the elbow, layered plates at the shoulders, kite-shaped
   * knee plates and greaves. Dusky skin, a heavy brow, a black beard, tusks. Every piece is a plate, a band or a line:
   * the limbs are single tubes, with nothing round at the joints.
   */
  drawBody(ctx: CanvasRenderingContext2D, fx: number, fy: number, c: Col) {
    if (this.hidden) return;
    const j = this.joints, p2 = this.phase === 2, empty = this.plantX !== null;
    const probe = c('#123456'), flat = probe === '#123456' ? null : probe;
    const local = (g: CanvasRenderingContext2D, fn: () => void) => { g.save(); g.translate(fx, fy); g.scale(this.facing * SCALE, SCALE); g.lineCap = 'round'; g.lineJoin = 'round'; fn(); g.restore(); };
    const bx = fx - 125, by = fy - 165, bw = 250, bh = 181, rim = p2 ? '#eef4ff' : '#c6d2f4';

    // far arm and leg
    this.far.draw(ctx, bx, by, bw, bh, (g, tone) => local(g, () => {
      this.leg(g, tone, FAR, j.hpB, j.knB, j.anB, j.toeB, j.tdB);
      this.arm(g, tone, FAR, j.shB, j.elB, j.haB, empty || this.pose.two <= 0.5);
    }), flat, rim, 0.3, null);

    // the Shakti, between the far arm and the body
    const spHand = empty ? { x: ((this.plantX! - fx) * this.facing) / SCALE, y: -20 } : j.haF;
    const spDir = empty ? norm({ x: 0.05, y: -1 }) : norm(vsub(j.swordTip, j.swordBase));
    local(ctx, () => this.spear(ctx, spHand, spDir, flat));

    // body: the coat's back skirt, the near leg, the mail and its plates, the coat's front skirt, the sash, the head
    const { hip, spine, chest, neck, fLow, fUp, uLow, uUp } = j;
    const trunk = [
      P(hip, fLow, -4.2, uLow, 0.4), P(hip, fLow, 4.2, uLow, 0.6),
      P(spine, fLow, 3.6, uLow, -0.2), P(chest, fUp, 5.6, uUp, -2.6), P(chest, fUp, 5.0, uUp, 1.0),
      P(neck, fUp, 2.0, uUp, -0.2), P(neck, fUp, -2.6, uUp, 0.0), P(chest, fUp, -5.6, uUp, 0.6),
      P(chest, fUp, -5.2, uUp, -2.8), P(spine, fLow, -3.6, uLow, -0.2),
    ];
    const waistF = P(hip, fLow, 4.4, uLow, 1.0), waistB = P(hip, fLow, -4.5, uLow, 1.0), waistM = P(hip, fLow, 0, uLow, 0.9);
    this.body.draw(ctx, bx, by, bw, bh, (g, tone) => local(g, () => {
      this.coatFlap(g, tone, COAT_FAR, waistM, waistB, j.hpB, j.knB);
      this.leg(g, tone, NEAR, j.hpF, j.knF, j.anF, j.toeF, j.tdF);
      fillWith(g, tone(COAT), () => smoothClosed(g, trunk, 1));
      this.quilt(g, tone, trunk);
      this.plates(g, tone, j);
      this.coatFlap(g, tone, COAT, waistF, waistM, j.hpF, j.knF);
      this.sash(g, tone, j);
      fillWith(g, tone(SKIN), () => tube(g, [vadd(neck, vmul(uUp, -1.2)), vadd(j.head, vmul(uUp, -1.4))], () => 1.9));
      this.head(g, j, tone);
    }), flat, rim, 0.46, 'rgba(70,80,140,0.25)');

    // the near arm over it all
    this.front.draw(ctx, bx, by, bw, bh, (g, tone) => local(g, () => {
      this.arm(g, tone, NEAR, j.shF, j.elF, j.haF, empty);
    }), flat, rim, 0.42, null);

    // his second life: the storm crawls over him
    if (p2 && !flat) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineJoin = 'round';
      const pts = [j.head, j.chest, j.haF, j.haB, j.knF, j.hip, j.shB];
      for (let n = 0; n < 2; n++) {
        if ((this.clock + n * 3) % 5 > 1) continue;
        const a = pts[Math.floor(Math.random() * pts.length)], b = pts[Math.floor(Math.random() * pts.length)];
        const A = this.toWorldAt(fx, fy, a), B = this.toWorldAt(fx, fy, b);
        ctx.strokeStyle = 'rgba(200,220,255,0.85)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(A.x, A.y);
        for (let i = 1; i < 5; i++) ctx.lineTo(lerp(A.x, B.x, i / 5) + (Math.random() - 0.5) * 10, lerp(A.y, B.y, i / 5) + (Math.random() - 0.5) * 10);
        ctx.lineTo(B.x, B.y); ctx.stroke();
      }
      ctx.restore();
    }
    // the storm going through Sen from the hand that holds him
    if (this.gripTo && !flat && this.clock % 4 < 2) {
      const A = this.toWorldAt(fx, fy, j.haF), B = this.gripTo;
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = 'rgba(215,230,255,0.9)'; ctx.lineWidth = 1.1;
      for (let n = 0; n < 2; n++) {
        ctx.beginPath(); ctx.moveTo(A.x, A.y);
        for (let i = 1; i < 4; i++) ctx.lineTo(lerp(A.x, B.x, i / 4) + (Math.random() - 0.5) * 8, lerp(A.y, B.y, i / 4) + (Math.random() - 0.5) * 12);
        ctx.lineTo(B.x + (Math.random() - 0.5) * 10, B.y + Math.random() * 20); ctx.stroke();
      }
      ctx.restore();
    }
    // the eye burns under the helmet's rim (white in his second life)
    if (!flat) {
      const e = this.toWorldAt(fx, fy, this.eyeLocal(j));
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const col = p2 ? '225,235,255' : '255,150,60', r = p2 ? 7 : 4.5;
      const g = ctx.createRadialGradient(e.x, e.y, 0.3, e.x, e.y, r);
      g.addColorStop(0, `rgba(${col},${p2 ? 0.9 : 0.6})`); g.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = g; ctx.fillRect(e.x - r, e.y - r, r * 2, r * 2);
      ctx.restore();
    }
  }

  /** Mail: rows of small scale-arcs, clipped to a shape. */
  private mail(g: CanvasRenderingContext2D, tone: (c: string) => string, outline: Vec[], col: string, step = 1.15) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const q of outline) { x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); }
    g.save(); g.beginPath(); smoothClosed(g, outline, 1); g.clip();
    g.strokeStyle = tone(col); g.lineWidth = 0.22; g.beginPath();
    for (let y = y0, r = 0; y <= y1 + step; y += step * 0.8, r++) {
      for (let x = x0 + (r % 2 ? step / 2 : 0); x <= x1 + step; x += step) { g.moveTo(x + step * 0.48, y); g.arc(x, y, step * 0.48, 0, Math.PI); }
    }
    g.stroke(); g.restore();
  }

  /** The war coat's quilting: a diamond lattice of stitched lines, clipped to the coat. */
  private quilt(g: CanvasRenderingContext2D, tone: (c: string) => string, outline: Vec[]) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const q of outline) { x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); }
    const h = y1 - y0 + (x1 - x0);
    g.save(); g.beginPath(); smoothClosed(g, outline, 1); g.clip();
    g.strokeStyle = tone(COAT_SHADE); g.lineWidth = 0.3; g.beginPath();
    for (let k = -h; k <= h; k += 2.4) { g.moveTo(x0 + k, y0); g.lineTo(x0 + k + h, y0 + h); g.moveTo(x1 - k, y0); g.lineTo(x1 - k - h, y0 + h); }
    g.stroke(); g.restore();
  }

  /** The char-aina's plates over the mail: one at the side under the arm, the edges of the front and back ones. */
  private plates(g: CanvasRenderingContext2D, tone: (c: string) => string, j: Joints) {
    const { spine, chest, fLow, fUp, uLow, uUp } = j;
    // the side plate, its top cut away for the arm
    const s = [P(chest, fUp, -3.4, uUp, -0.6), P(chest, fUp, -1.2, uUp, -2.0), P(chest, fUp, 1.2, uUp, -2.0), P(chest, fUp, 3.2, uUp, -0.6), P(spine, fLow, 2.9, uLow, 0.6), P(spine, fLow, -3.0, uLow, 0.6)];
    polyFill(g, s, tone(STEEL_DK));
    const inset = s.map((q) => mid(q, mid(s[1], s[4], 0.5), 0.16));
    polyFill(g, inset, tone(STEEL_MID));
    line(g, [...s, s[0]], tone(BRASS), 0.45);
    line(g, [mid(inset[0], inset[5], 0.5), mid(inset[3], inset[4], 0.5)], tone(STEEL_DK), 0.3);
    for (const q of [s[0], s[3], s[4], s[5]]) { const r = mid(q, mid(s[1], s[4], 0.5), 0.09); polyFill(g, [vadd(r, { x: -0.3, y: 0 }), vadd(r, { x: 0, y: -0.3 }), vadd(r, { x: 0.3, y: 0 }), vadd(r, { x: 0, y: 0.3 })], tone(BRASS)); }
    // the front plate's edge down the chest, and the back plate's
    const fr = [P(chest, fUp, 5.4, uUp, -0.2), P(chest, fUp, 5.5, uUp, -2.6), P(spine, fLow, 3.5, uLow, 0.4), P(spine, fLow, 2.2, uLow, 0.6), P(chest, fUp, 3.7, uUp, -2.4), P(chest, fUp, 3.9, uUp, -0.4)];
    polyFill(g, fr, tone(STEEL_HI)); line(g, [fr[0], fr[1], fr[2]], tone(BRASS), 0.4);
    const bk = [P(chest, fUp, -5.4, uUp, 0.2), P(chest, fUp, -5.1, uUp, -2.8), P(spine, fLow, -3.5, uLow, 0.4), P(spine, fLow, -3.0, uLow, 0.6), P(chest, fUp, -4.3, uUp, -2.6), P(chest, fUp, -4.5, uUp, 0.0)];
    polyFill(g, bk, tone(STEEL_DK)); line(g, [bk[0], bk[1], bk[2]], tone(BRASS), 0.35);
    // a mail collar standing round the neck
    line(g, [P(chest, fUp, -3.0, uUp, 1.6), P(chest, fUp, 0.4, uUp, 2.0), P(chest, fUp, 3.6, uUp, 1.4)], tone(MAIL_LINE), 1.2);
  }

  /** One skirt of the quilted war coat, hanging from the waist along a thigh, ending above the knee. */
  private coatFlap(g: CanvasRenderingContext2D, tone: (c: string) => string, col: string, a: Vec, b: Vec, hp: Vec, kn: Vec) {
    const d = norm(vsub(kn, hp)), n = { x: -d.y, y: d.x }, hc = vadd(mid(hp, kn, 0.8), { x: 0, y: 0.8 });
    let eA = vadd(hc, vmul(n, 4.2)), eB = vadd(hc, vmul(n, -4.2));
    if (Math.hypot(eA.x - a.x, eA.y - a.y) > Math.hypot(eB.x - a.x, eB.y - a.y)) [eA, eB] = [eB, eA];
    eA = vadd(eA, { x: 0, y: 0.6 }); eB = vadd(eB, { x: 0, y: 0.6 });
    const sh = [a, eA, mid(eA, eB, 0.5), eB, b];
    fillWith(g, tone(col), () => smoothClosed(g, [a, mid(a, eA, 0.5), eA, vadd(mid(eA, eB, 0.5), { x: 0, y: 0.4 }), eB, mid(eB, b, 0.5), b], 0.2));
    for (const k of [0.33, 0.66]) line(g, [mid(a, b, k), mid(eA, eB, k)], tone(COAT_SHADE), 0.35);
    line(g, [vadd(eA, vmul(norm(vsub(a, eA)), 0.9)), vadd(eB, vmul(norm(vsub(b, eB)), 0.9))], tone(COAT_SHADE), 0.6);
    line(g, [eA, vadd(sh[2], { x: 0, y: 0.4 }), eB], tone(BRASS_DK), 0.55);
  }

  /** The red sash wound round the waist, knotted at the front, its end hanging and swinging. */
  private sash(g: CanvasRenderingContext2D, tone: (c: string) => string, j: Joints) {
    const { hip, fLow, uLow } = j;
    const b0 = P(hip, fLow, -4.6, uLow, 0.5), b1 = P(hip, fLow, 4.6, uLow, 0.7), b2 = P(hip, fLow, 4.4, uLow, 2.9), b3 = P(hip, fLow, -4.4, uLow, 2.7);
    fillWith(g, tone(SASH), () => smoothClosed(g, [b0, b1, b2, b3], 0.2));
    for (const k of [0.35, 0.65]) line(g, [mid(b0, b3, k), mid(mid(b0, b1, 0.5), mid(b3, b2, 0.5), k + 0.1), mid(b1, b2, k)], tone(SASH_SHADE), 0.35);
    const knot = P(hip, fLow, 3.4, uLow, 1.4), sw = this.sway * 1.6 + Math.sin(this.time * 3) * 0.4;
    const t1 = vadd(knot, { x: 0.6 + sw * 0.4, y: 3.6 }), t2 = vadd(knot, { x: 0.2 + sw, y: 7.2 });
    fillWith(g, tone(SASH), () => smoothClosed(g, [vadd(knot, { x: -0.9, y: 0 }), vadd(knot, { x: 1.0, y: 0 }), vadd(t1, { x: 0.9, y: 0 }), vadd(t2, { x: 0.8, y: 0.2 }), vadd(t2, { x: -0.8, y: 0.4 }), vadd(t1, { x: -0.8, y: 0 })], 0.5));
    line(g, [vadd(t2, { x: -0.8, y: 0.3 }), vadd(t2, { x: 0.8, y: 0.1 })], tone(BRASS), 0.5);
  }

  /** A leg: trousered thigh, shin in a greave, a kite-shaped plate at the knee, a dark boot. */
  private leg(g: CanvasRenderingContext2D, tone: (c: string) => string, pal: Pal, hp: Vec, kn: Vec, an: Vec, toe: Vec, td: number) {
    fillWith(g, tone(pal.cloth), () => tube(g, [hp, mid(hp, kn, 0.5), kn], (i) => [3.6, 3.2, 2.6][i]));
    const d = norm(vsub(an, kn)), n0 = { x: -d.y, y: d.x }, fr = n0.x * (toe.x - an.x) + n0.y * (toe.y - an.y) >= 0 ? n0 : { x: -n0.x, y: -n0.y };
    const L = Math.hypot(an.x - kn.x, an.y - kn.y), at = (a: number, o: number) => vadd(vadd(kn, vmul(d, a)), vmul(fr, o));
    fillWith(g, tone(pal.cloth), () => tube(g, [kn, at(L * 0.35, -0.7), an], (i) => [2.5, 2.4, 1.5][i]));
    footShape(g, tone(pal.boot), an, toe, td, 1.45);
    // the greave over the front of the shin, ridged down the middle
    const gv = [at(1.6, 2.5), at(1.4, -0.6), at(L - 1.4, -0.4), at(L - 0.4, 0.6), at(L - 1.0, 1.9)];
    polyFill(g, gv, tone(pal.steel));
    line(g, [at(1.6, 1.4), at(L - 0.6, 1.0)], tone(pal.hi), 0.4);
    line(g, [gv[0], gv[4], gv[3]], tone(pal.brass), 0.35);
    // the knee plate: a kite, its point up the thigh
    const td2 = norm(vsub(kn, hp)), n2 = { x: -td2.y, y: td2.x }, f2 = n2.x * fr.x + n2.y * fr.y >= 0 ? n2 : { x: -n2.x, y: -n2.y };
    const kc = vadd(kn, vmul(vadd(fr, f2), 0.9)), ax = norm(vadd(vmul(td2, 1), vmul(d, 1)));
    const kite = [vadd(kc, vmul(ax, -3.0)), vadd(kc, vmul(norm(vadd(fr, f2)), 1.9)), vadd(kc, vmul(ax, 2.2)), vadd(kc, vmul(norm(vadd(fr, f2)), -1.6))];
    polyFill(g, kite, tone(pal.hi));
    line(g, [...kite, kite[0]], tone(pal.brass), 0.35);
    line(g, [kite[0], kite[2]], tone(pal.steel), 0.3);
  }

  /** An arm: mail sleeve, layered plates over the shoulder, a steel dastana from the wrist to a point past the elbow, the hand. */
  private arm(g: CanvasRenderingContext2D, tone: (c: string) => string, pal: Pal, sh: Vec, el: Vec, ha: Vec, open: boolean) {
    const sleeve = [sh, mid(sh, el, 0.5), el];
    fillWith(g, tone(pal.mail), () => tube(g, sleeve, (i) => [3.1, 2.8, 2.3][i]));
    // the hand (under the guard's cuff)
    fillWith(g, tone(pal.skin), () => smoothClosed(g, this.handShape(el, ha, open), 0.9));
    if (open) for (const f of this.fingers(el, ha)) { line(g, f.slice(0, 2), tone(pal.skin), 0.95); line(g, f.slice(1), tone(pal.claw), 0.55); }
    else { const fq = norm(vsub(ha, el)), n = { x: -fq.y, y: fq.x }; line(g, [vadd(vadd(ha, vmul(fq, 1.6)), vmul(n, 1.4)), vadd(vadd(ha, vmul(fq, 2.0)), vmul(n, -1.2))], tone(pal.boot), 0.4); }
    // the dastana
    const d = norm(vsub(ha, el)), n = { x: -d.y, y: d.x }, L = Math.hypot(ha.x - el.x, ha.y - el.y);
    const at = (a: number, o: number) => vadd(vadd(el, vmul(d, a)), vmul(n, o));
    const vb = [at(-3.0, 0.2), at(-0.4, 2.5), at(L - 0.6, 2.0), at(L + 0.2, 1.8), at(L + 0.2, -1.8), at(L - 0.6, -2.0), at(-0.4, -2.5)];
    polyFill(g, vb, tone(pal.steel));
    line(g, [at(-2.6, 0.2), at(L - 0.2, 0.1)], tone(pal.hi), 0.45);
    line(g, [...vb, vb[0]], tone(pal.brass), 0.35);
    line(g, [at(L - 1.2, 2.0), at(L - 1.2, -2.0)], tone(pal.brass), 0.45);
    // three lames over the shoulder, each overlapping the one below
    const ad = norm(vsub(el, sh)), an = { x: -ad.y, y: ad.x };
    const up = an.y < 0 || (an.y === 0 && an.x < 0) ? an : { x: -an.x, y: -an.y };
    const lat = (a: number, o: number) => vadd(vadd(sh, vmul(ad, a)), vmul(up, o));
    for (let k = 2; k >= 0; k--) {
      const a0 = -1.6 + k * 1.7, a1 = a0 + 2.2, w = 3.9 - k * 0.3;
      const lame = [lat(a0 - (k === 0 ? 1.0 : 0), w * 0.55), lat(a0, w), lat(a1, w * 0.95), lat(a1 + 0.5, 0), lat(a1, -w * 0.9), lat(a0, -w * 0.9)];
      fillWith(g, tone(k === 0 ? pal.hi : pal.steel), () => smoothClosed(g, lame, 0.3));
      line(g, [lame[2], lame[3], lame[4]], tone(pal.brass), 0.35);
    }
  }
  private handShape(el: Vec, ha: Vec, open: boolean): Vec[] {
    const f = norm(vsub(ha, el)), n = { x: -f.y, y: f.x }, at = (a: number, o: number) => vadd(vadd(ha, vmul(f, a)), vmul(n, o));
    return open
      ? [at(-1.0, 1.4), at(1.6, 1.7), at(2.4, 0.4), at(2.0, -1.4), at(0.2, -1.9), at(-1.0, -1.4)]
      : [at(-1.0, 1.5), at(1.0, 1.9), at(2.3, 1.0), at(2.4, -0.8), at(0.8, -1.9), at(-1.0, -1.5)];
  }
  /** an open hand's fingers, each ending in a hooked claw */
  private fingers(el: Vec, ha: Vec): Vec[][] {
    const f = norm(vsub(ha, el)), n = { x: -f.y, y: f.x }, at = (b: Vec, a: number, o: number) => vadd(vadd(b, vmul(f, a)), vmul(n, o));
    return [-1.1, -0.3, 0.5, 1.3].map((o, i) => { const b = at(ha, 2.0, o), m = at(b, 1.7 - Math.abs(i - 1.5) * 0.2, o * 0.25), e = at(m, 1.5, -0.9); return [b, m, e]; });
  }

  private toWorldAt(fx: number, fy: number, v: Vec): Vec { return { x: fx + this.facing * v.x * SCALE, y: fy + v.y * SCALE }; }
  /** the eye, in his own space (see `head`) */
  private eyeLocal(j: Joints): Vec {
    const c = Math.cos(j.headRot), s = Math.sin(j.headRot), x = 3.1 * HEAD_K, y = -2.6 * HEAD_K;
    return { x: j.head.x + x * c - y * s, y: j.head.y + x * s + y * c };
  }
  private inHead(g: CanvasRenderingContext2D, j: Joints, fn: () => void) {
    g.save(); g.translate(j.head.x, j.head.y); g.rotate(j.headRot); g.scale(HEAD_K, HEAD_K); g.translate(0, -1.6); fn(); g.restore();
  }

  /** The head: plume, face, beard and tusks, the helmet with its nasal bar and mail curtain. */
  private head(g: CanvasRenderingContext2D, j: Joints, tone: (c: string) => string) {
    const p2 = this.phase === 2, sw = this.sway * 2.2 + Math.sin(this.time * 2.4) * 0.5, lift = p2 ? -2.2 : 0;
    this.inHead(g, j, () => {
      // the plume, streaming back from its holder
      fillWith(g, tone(PLUME), () => smoothClosed(g, [
        { x: -1.4, y: -9.6 }, { x: -3.6, y: -11.4 }, { x: -7.0 - sw * 0.5, y: -11.0 + lift }, { x: -10.6 - sw, y: -8.2 + lift }, { x: -12.4 - sw * 1.4, y: -4.0 + lift * 0.6 },
        { x: -10.6 - sw, y: -5.4 + lift * 0.5 }, { x: -9.8 - sw * 1.2, y: -2.6 }, { x: -8.0 - sw * 0.6, y: -6.4 }, { x: -4.6, y: -8.8 }, { x: -2.0, y: -8.6 },
      ], 0.8));
      line(g, [{ x: -4.0, y: -10.6 }, { x: -9.4 - sw, y: -7.4 + lift }], tone(PLUME_SHADE), 0.35);
      // the face: heavy brow, broad nose, a jaw like a block
      fillWith(g, tone(SKIN), () => smoothClosed(g, [
        { x: -2.2, y: -3.6 }, { x: 2.6, y: -3.8 }, { x: 4.6, y: -2.4 }, { x: 4.9, y: -1.7 }, { x: 4.3, y: -1.0 }, { x: 5.8, y: 1.0 }, { x: 4.8, y: 1.7 },
        { x: 5.0, y: 2.6 }, { x: 4.5, y: 4.3 }, { x: 2.0, y: 5.0 }, { x: -0.6, y: 3.6 }, { x: -2.3, y: 0.8 },
      ], 0.55));
      line(g, [{ x: 4.6, y: 0.2 }, { x: 5.2, y: 1.2 }, { x: 4.7, y: 1.6 }], tone(SKIN_SHADE), 0.35);
      line(g, [{ x: 2.0, y: 0.6 }, { x: 3.4, y: 1.4 }], tone(SKIN_SHADE), 0.3);
      // the beard, black, full and jutting, split at the point
      fillWith(g, tone(HAIR), () => smoothClosed(g, [
        { x: -0.8, y: 0.2 }, { x: 0.9, y: 2.0 }, { x: 2.4, y: 3.2 }, { x: 4.2, y: 3.5 }, { x: 5.2, y: 3.3 }, { x: 5.4, y: 5.2 }, { x: 4.8, y: 7.2 },
        { x: 4.0, y: 8.8 }, { x: 3.4, y: 7.4 }, { x: 2.6, y: 8.4 }, { x: 1.8, y: 6.8 }, { x: 0.2, y: 5.6 }, { x: -1.4, y: 3.2 },
      ], 0.55));
      // the mouth: a snarl, fangs down, a tusk up from the jaw, the moustache sweeping back
      fillWith(g, tone('#2a0b0a'), () => smoothClosed(g, [{ x: 4.9, y: 2.2 }, { x: 2.8, y: 2.3 }, { x: 2.2, y: 2.9 }, { x: 4.4, y: 3.4 }], 0.6));
      fillWith(g, tone(BONE), () => { g.moveTo(4.5, 2.2); g.lineTo(4.3, 3.8); g.lineTo(3.9, 2.25); g.closePath(); g.moveTo(3.2, 2.3); g.lineTo(3.05, 3.4); g.lineTo(2.75, 2.4); g.closePath(); });
      fillWith(g, tone(BONE), () => { g.moveTo(4.9, 3.4); g.quadraticCurveTo(5.9, 2.4, 5.7, 0.9); g.quadraticCurveTo(5.4, 2.2, 4.4, 3.1); g.closePath(); });
      fillWith(g, tone(HAIR), () => smoothClosed(g, [{ x: 5.2, y: 1.6 }, { x: 3.6, y: 1.8 }, { x: 1.8, y: 1.8 }, { x: 0.0, y: 1.4 }, { x: -1.2, y: 0.2 }, { x: 0.2, y: 0.8 }, { x: 2.0, y: 1.2 }, { x: 3.6, y: 1.3 }], 0.6));
      // the eye under a brow like a ledge
      fillWith(g, tone('#120d14'), () => smoothClosed(g, [{ x: 1.8, y: -1.3 }, { x: 3.0, y: -1.9 }, { x: 4.2, y: -1.5 }, { x: 3.8, y: -0.7 }, { x: 2.6, y: -0.6 }], 0.7));
      fillWith(g, tone(p2 ? '#f2f6ff' : '#ffb347'), () => smoothClosed(g, [{ x: 2.6, y: -1.2 }, { x: 3.4, y: -1.5 }, { x: 3.9, y: -1.2 }, { x: 3.4, y: -0.9 }], 0.7));
      fillWith(g, tone(HAIR), () => smoothClosed(g, [{ x: 4.9, y: -1.8 }, { x: 3.2, y: -2.2 }, { x: 1.2, y: -2.0 }, { x: 0.6, y: -2.8 }, { x: 2.6, y: -2.9 }, { x: 4.6, y: -2.5 }], 0.6));
      // the mail curtain hanging from the helmet over the ear and the back of the neck
      const av = [{ x: 1.6, y: -3.4 }, { x: -4.6, y: -3.4 }, { x: -5.3, y: 0.6 }, { x: -5.6, y: 4.6 }, { x: -4.6, y: 7.2 }, { x: -3.0, y: 6.6 }, { x: -1.6, y: 7.0 }, { x: -0.4, y: 5.8 }, { x: -0.2, y: 2.2 }, { x: 0.9, y: -0.6 }];
      fillWith(g, tone(MAIL), () => smoothClosed(g, av, 0.35));
      this.mail(g, tone, av, MAIL_LINE, 0.95);
      line(g, [av[4], av[5], av[6], av[7]], tone(BRASS_DK), 0.5);
      // the helmet: a fluted steel bowl, a brass band at the brim, a spike, the nasal bar down over the nose
      const dome = [{ x: 4.6, y: -2.9 }, { x: 4.4, y: -4.8 }, { x: 3.0, y: -7.0 }, { x: 0.4, y: -8.3 }, { x: -2.4, y: -8.0 }, { x: -4.4, y: -6.4 }, { x: -5.2, y: -4.2 }, { x: -5.0, y: -2.9 }];
      fillWith(g, tone(STEEL_MID), () => smoothClosed(g, dome, 0.5));
      for (const x of [-3.2, -1.0, 1.4, 3.4]) line(g, [{ x, y: -3.6 }, { x: x * 0.45 - 0.4, y: -7.2 }], tone(STEEL_DK), 0.35);
      fillWith(g, tone(STEEL_HI), () => smoothClosed(g, [{ x: 2.2, y: -4.2 }, { x: 2.8, y: -6.4 }, { x: 1.2, y: -7.4 }, { x: 1.4, y: -5.4 }], 0.6));
      polyFill(g, [{ x: 4.8, y: -2.8 }, { x: 4.7, y: -3.9 }, { x: -5.2, y: -3.8 }, { x: -5.1, y: -2.7 }], tone(BRASS));
      line(g, [{ x: 4.7, y: -3.35 }, { x: -5.1, y: -3.3 }], tone(BRASS_DK), 0.3);
      polyFill(g, [{ x: -1.2, y: -8.1 }, { x: 0.6, y: -8.3 }, { x: 0.3, y: -9.0 }, { x: -0.9, y: -8.9 }], tone(BRASS));
      polyFill(g, [{ x: -0.8, y: -8.9 }, { x: 0.3, y: -9.0 }, { x: -0.1, y: -13.2 }], tone(STEEL_HI));
      polyFill(g, [{ x: -1.8, y: -8.8 }, { x: -1.0, y: -9.0 }, { x: -1.3, y: -10.2 }, { x: -2.0, y: -10.0 }], tone(BRASS));
      polyFill(g, [{ x: 4.2, y: -2.8 }, { x: 5.0, y: -2.8 }, { x: 5.5, y: 0.0 }, { x: 5.0, y: 0.9 }, { x: 4.6, y: 0.0 }], tone(STEEL_HI));
      line(g, [{ x: 4.6, y: -2.6 }, { x: 5.0, y: 0.4 }], tone(STEEL_DK), 0.25);
    });
  }

  /** The Shakti: a long dark shaft ringed in gold, a red tassel, and a broad leaf blade with lightning in it. */
  private spear(g: CanvasRenderingContext2D, hand: Vec, d: Vec, flat: string | null) {
    const n = { x: -d.y, y: d.x };
    const at = (l: number, w: number) => vadd(vadd(hand, vmul(d, l)), vmul(n, w));
    const col = (c: string) => flat ?? c;
    // shaft, and the pointed gold ferrule at its butt
    fillWith(g, col(SHAFT), () => capsule(g, at(-SPEAR_BACK + 1, 0), at(SPEAR_FWD - 10, 0), 0.8, 0.75));
    polyFill(g, [at(-SPEAR_BACK + 2.4, 0.95), at(-SPEAR_BACK - 1.6, 0), at(-SPEAR_BACK + 2.4, -0.95)], col(GILT));
    if (!flat) for (const l of [-15, -13.6, 9, 10.4, 19]) line(g, [at(l, 0.95), at(l, -0.95)], GILT, 0.45);
    // the tassel, swinging under the blade
    const ts = at(SPEAR_FWD - 11, 0), sw = this.sway * 1.5 + Math.sin(this.time * 4) * 0.4;
    if (!flat) {
      g.strokeStyle = '#a3241b'; g.lineWidth = 0.7;
      for (let i = -1; i <= 1; i++) { g.beginPath(); g.moveTo(ts.x, ts.y); g.quadraticCurveTo(ts.x - d.x * 2 + i * 0.6, ts.y + 3, ts.x - d.x * 3.5 + sw + i * 0.8, ts.y + 5.5); g.stroke(); }
    }
    // the collar: a little gold lotus cup the blade stands in
    polyFill(g, [at(SPEAR_FWD - 11.5, 0.85), at(SPEAR_FWD - 9, 1.7), at(SPEAR_FWD - 9.4, 0), at(SPEAR_FWD - 9, -1.7), at(SPEAR_FWD - 11.5, -0.85)], col(GILT));
    polyFill(g, [at(SPEAR_FWD - 9, 1.1), at(SPEAR_FWD - 6, 2.6), at(SPEAR_FWD - 2.5, 1.6), at(SPEAR_FWD + 1.5, 0), at(SPEAR_FWD - 2.5, -1.6), at(SPEAR_FWD - 6, -2.6), at(SPEAR_FWD - 9, -1.1)], col(STEEL));
    polyFill(g, [at(SPEAR_FWD - 9, 0), at(SPEAR_FWD - 6, -2.6), at(SPEAR_FWD - 2.5, -1.6), at(SPEAR_FWD + 1.5, 0)], col(STEEL_LIT));
    if (flat) return;
    line(g, [at(SPEAR_FWD - 8.5, 0), at(SPEAR_FWD, 0)], '#6d7686', 0.4);
    // the lightning in it: a glow, and arcs that jump about the blade
    const ch = Math.max(this.charge, this.phase === 2 ? 0.35 : 0.12);
    g.save(); g.globalCompositeOperation = 'lighter';
    const tip = at(SPEAR_FWD - 4, 0), gr = g.createRadialGradient(tip.x, tip.y, 0.2, tip.x, tip.y, 5 + 7 * ch);
    gr.addColorStop(0, `rgba(210,228,255,${0.6 * ch})`); gr.addColorStop(1, 'rgba(120,160,255,0)');
    g.fillStyle = gr; g.fillRect(tip.x - 12, tip.y - 12, 24, 24);
    if (ch > 0.3) {
      g.strokeStyle = `rgba(235,242,255,${ch})`; g.lineWidth = 0.5;
      for (let k = 0; k < 2; k++) {
        g.beginPath(); g.moveTo(tip.x, tip.y);
        for (let i = 1; i < 4; i++) g.lineTo(tip.x + (Math.random() - 0.5) * 9, tip.y + (Math.random() - 0.5) * 9);
        g.stroke();
      }
    }
    g.restore();
  }
}
/** the spear's length before and behind the near hand, and where the far hand holds it */
const SPEAR_FWD = 36, SPEAR_BACK = 22, GRIP = 11;
