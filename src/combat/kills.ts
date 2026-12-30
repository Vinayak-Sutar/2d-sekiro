import { easeInOut, easeOutCubic } from '../core/math';
import { pose } from '../character/skeleton';
import type { Pose } from '../character/skeleton';
import type { Key } from '../enemies/keyed';

/**
 * Deathblows, each one a short scene for two. Both halves of a scene live here, side by side, so that the hero's
 * blade and the foe's body stay in time with each other.
 *
 * Space: x runs the way the hero faces, the foe's middle at 0; `y` is how far above the foe's feet the hero's feet are.
 * The foe's keys are in his own space, as all his keys are (x the way he faces, unscaled).
 */
export type How = 'front' | 'back';
export type BeatKind = 'grab' | 'cut' | 'stab' | 'shield' | 'kill' | 'out' | 'burst' | 'sheathe';
export interface Beat {
  t: number;
  kind: BeatKind;
  /** where on the foe it happens: [forward, up] in his own space */
  at?: [number, number];
  /** which way the blood goes: [along the hero's facing, up (-) or down (+)] */
  spray?: [number, number];
}
export interface Kill {
  /** frames until the hero is his own again */
  len: number;
  hero: Key[];
  /** where the hero stands: [frame, x, y]; before the first, he closes in from wherever he was */
  path: [number, number, number?][];
  /** the foe's body; none: he is only held still */
  foe?: Key[];
  /** the frame the foe dies, and how he falls */
  dies: number;
  fall: 'back' | 'face';
  beats: Beat[];
  /** frames when the blade is inside him: it is drawn under him then, and the point drips */
  inside?: [number, number][];
  /** frames when the blade leaves an arc */
  trail: [number, number][];
}

// ───────────────────────────────────────────── the hero's shared drawings
const S = { f: [9.5, 0] as [number, number], b: [-9, 0] as [number, number] };
const SNEAK: Partial<Pose> = { lean: 0.4, chest: 0.08, head: -0.1, armF: -0.6, elbF: 1.0, sword: 2.4, edge: -1, two: 0, armB: 0.4, elbB: 0.9, twist: -0.4, eye: 1 };
const RUN_LOW: Partial<Pose> = { lean: 0.35, chest: 0.1, head: -0.1, armF: -0.5, elbF: 0.4, sword: 2.6, edge: -1, two: 0, armB: 0.6, elbB: 0.8, twist: -0.6, eye: 1 };
const RUN_HIGH: Partial<Pose> = { lean: 0.3, chest: 0.05, head: -0.1, armF: 2.6, elbF: 1.2, sword: -2.35, edge: 1, two: 0, armB: 0.4, elbB: 0.6, twist: -0.4, eye: 1 };
const RISING: Partial<Pose> = { lean: -0.05, chest: -0.1, head: 0.05, armF: 2.4, elbF: 0.3, sword: -1.0, edge: -1, two: 0, armB: -0.4, elbB: 0.5, twist: 0.6, eye: 1 };
const OVERHEAD: Partial<Pose> = { lean: -0.12, chest: -0.12, head: 0.06, armF: 2.95, elbF: 0.9, sword: -2.5, edge: 1, two: 1, twist: -0.3, eye: 1 };
const KESA: Partial<Pose> = { lean: 0.5, chest: 0.22, head: -0.3, armF: 1.3, elbF: 0.05, sword: 0.5, edge: 1, two: 1, twist: 0.25, eye: 1 };
const FLICK_UP: Partial<Pose> = { lean: 0.05, chest: 0, head: 0, armF: 2.0, elbF: 1.4, sword: -0.8, edge: 1, two: 0, armB: 0.3, elbB: 0.5, twist: 0, eye: 1 };
const FLICK: Partial<Pose> = { lean: 0.08, chest: 0.02, head: 0.02, armF: 0.75, elbF: 0.15, sword: 0.85, edge: 1, two: 0, armB: 0.2, elbB: 0.5, twist: 0.1, eye: 1 };
const DONE: Partial<Pose> = { lean: 0.06, chest: 0, head: 0, armF: 0.3, elbF: 0.6, sword: 0.9, edge: 1, two: 0, armB: 0.1, elbB: 0.4, twist: 0, eye: 1 };
/** reverse grip, both hands high, the point straight down */
const POINT_DOWN: Partial<Pose> = { lean: 0.02, chest: -0.05, head: 0.1, armF: 2.95, elbF: 0.6, sword: 1.5, edge: -1, two: 1, twist: 0, eye: 1 };
const DRIVEN: Partial<Pose> = { lean: 0.42, chest: 0.16, head: -0.2, armF: 1.25, elbF: 0.2, sword: 1.12, edge: -1, two: 1, twist: 0.2, eye: 1 };
/** from behind: the far hand clamped over his mouth, the hero pressed close */
const CLAMP: Partial<Pose> = { lean: 0.15, chest: 0.03, head: 0.05, two: 0, armB: 1.8, elbB: 0.35, twist: -0.2, eye: 1 };
/** the point driven straight down, hands high: into the neck from behind */
const DOWN_HIGH: Partial<Pose> = { lean: 0.22, chest: 0.05, head: -0.15, armF: 2.3, elbF: 0.5, sword: 1.45, edge: -1, two: 1, twist: 0.1, eye: 1 };
/** the point driven straight down at chest height: from on his back */
const DOWN_MID: Partial<Pose> = { lean: 0.3, chest: 0.1, head: -0.15, armF: 1.55, elbF: 0.6, sword: 1.45, edge: -1, two: 1, twist: 0.1, eye: 1 };
const YANK: Partial<Pose> = { lean: -0.12, chest: -0.1, head: 0.05, armF: 2.3, elbF: 0.9, sword: -1.0, edge: 1, two: 0, armB: 0.2, elbB: 0.5, twist: -0.2, eye: 1 };

/** The blade shaken clean, and stand: every kill ends the same way, from frame `t`. */
const after = (t: number, hip = 18.4): Key[] => [
  { t, p: FLICK_UP, hip, f: [11, 0], b: [-9, 0], ease: easeInOut },
  { t: t + 3, p: FLICK, hip: 18.2, f: [11, 0], b: [-9, 0], ease: easeOutCubic },
  { t: t + 12, p: DONE, hip: 18.6, ...S, ease: easeInOut },
];

// ───────────────────────────────────────────── the foes' shared drawings
/** a hand over his mouth: head pulled back, up on his toes */
const GAGGED: Partial<Pose> = { lean: -0.16, chest: -0.12, head: 0.55, edge: -1, two: 0, twist: -0.2, eye: 3 };
const KNEES = (p: Partial<Pose>, t: number, hip = 12.2): Key => ({ t, p: { eye: 3, ...p }, hip, f: [8, 0], b: [-10, 1.6], ease: easeInOut });

// ───────────────────────────────────────────── Padati: the axe-man
const PADATI_BROKEN: Partial<Pose> = { lean: 0.22, chest: 0.12, head: 0.24, armF: -0.55, elbF: 0.3, sword: 3.02, edge: -1, armB: 0.55, elbB: 1.1, twist: -0.8, eye: 3 };
const PADATI_IDLE: Partial<Pose> = { lean: 0.02, chest: 0, head: 0, armF: 0.42, elbF: 2.1, sword: -2.85, edge: -1, two: 0, armB: 0.2, elbB: 0.3, twist: -0.45, eye: 0 };

/** From the front: the rising cut throws him upright, the axe flies back, and the second cut, straight down, finishes it. */
const padatiFront: Kill = {
  len: 58, dies: 38, fall: 'face',
  path: [[8, -33], [12, -31], [22, -29], [40, -29], [58, -31]],
  hero: [
    { t: 0, p: RUN_LOW, hip: 17.6, f: [10, 0], b: [-11, 0] },
    { t: 8, p: { ...RUN_LOW, lean: 0.45, armF: -0.7, sword: 2.8, twist: -0.9 }, hip: 16.8, hx: 1, f: [12, 0], b: [-12, 0], ease: easeInOut },
    { t: 11, p: RISING, hip: 18.4, hx: 2.5, f: [13, 0], b: [-9, 0], ease: easeOutCubic },
    { t: 14, p: { ...RISING, armF: 2.8, sword: -1.4, lean: -0.1 }, hip: 18.8, hx: 1.5, f: [13, 0], b: [-9, 0] },
    { t: 18, p: OVERHEAD, hip: 19, f: [12, 0], b: [-9, 0], ease: easeInOut },
    { t: 22, p: KESA, hip: 16.6, hx: 4, f: [17, 0], b: [-10, 0], ease: easeOutCubic },
    { t: 30, p: { ...KESA, lean: 0.66, armF: 0.7, sword: 0.7 }, hip: 16.4, hx: 4.2, f: [17, 0], b: [-10, 0] },
    { t: 40, p: { ...KESA, lean: 0.5, armF: 0.6, sword: 0.9, two: 0 }, hip: 17, hx: 3, f: [15, 0], b: [-10, 0], ease: easeInOut },
    ...after(44),
  ],
  foe: [
    { t: 0, p: PADATI_BROKEN, hip: 13.4, hx: -0.6, f: [8, 0], b: [-9, 0] },
    { t: 10, p: { ...PADATI_BROKEN, lean: 0.3 }, hip: 14.2, hx: -0.4, f: [8, 0], b: [-9, 0], ease: easeInOut },
    { t: 13, p: { lean: -0.38, chest: -0.25, head: 0.45, armF: -0.9, elbF: 0.2, sword: 2.2, edge: -1, armB: -0.6, elbB: 0.3, twist: -0.3, eye: 3 }, hip: 18.4, hx: -3, f: [6, 0], b: [-12, 0], ease: easeOutCubic },
    { t: 21, p: { lean: -0.3, chest: -0.2, head: 0.35, armF: -0.7, elbF: 0.3, sword: 2.0, edge: -1, armB: -0.4, elbB: 0.4, twist: -0.3, eye: 3 }, hip: 18, hx: -2.6, f: [6, 0], b: [-12, 0] },
    { t: 25, p: { lean: 0.35, chest: 0.2, head: -0.3, armF: 0.2, elbF: 0.2, sword: 1.4, edge: -1, armB: 0.3, elbB: 0.4, twist: 0, eye: 3 }, hip: 15.5, hx: -0.5, f: [6, 0], b: [-12, 0], ease: easeOutCubic },
    KNEES({ lean: 0.5, chest: 0.25, head: -0.4, armF: 0.05, elbF: 0.2, sword: 1.6, edge: -1, armB: 0.25, elbB: 0.4 }, 37),
  ],
  beats: [
    { t: 11, kind: 'cut', at: [7, 32], spray: [0.4, -1] },
    { t: 22, kind: 'kill', at: [5, 34], spray: [0.6, -0.4] },
  ],
  trail: [[9, 14], [19, 24], [44, 47]],
};

/**
 * From behind: a hand clamped over his mouth, a moment of struggle, then the blade through his back and out of his
 * chest. He is held until he goes still, carried down to the ground, and only then is the blade drawn out.
 */
const padatiBack: Kill = {
  len: 68, dies: 50, fall: 'face',
  path: [[5, -23], [15, -22], [36, -22], [44, -24], [68, -26]],
  inside: [[15, 49]],
  hero: [
    { t: 0, p: SNEAK, hip: 15.5, f: [9, 0], b: [-11, 0] },
    { t: 6, p: { ...CLAMP, armF: -0.6, elbF: 1.2, sword: 2.5, edge: -1 }, hip: 18.4, hx: 1.5, f: [12, 0], b: [-10, 0], ease: easeOutCubic },
    { t: 10, p: { ...CLAMP, lean: 0.12, armB: 1.7, armF: -0.7, elbF: 1.3, sword: 2.6, edge: -1 }, hip: 18.6, hx: 0, f: [12, 0], b: [-10, 0], ease: easeInOut },
    { t: 13, p: { ...CLAMP, lean: 0.14, armB: 1.75, armF: -0.75, elbF: 1.4, sword: 2.65, edge: -1 }, hip: 18.6, hx: -0.5, f: [12, 0], b: [-10, 0] },
    { t: 15, p: { ...CLAMP, lean: 0.3, chest: 0.1, head: -0.05, armF: 0.0, elbF: 2.2, sword: 0.02, edge: 1, armB: 1.8, elbB: 0.25, twist: 0.35 }, hip: 17.8, hx: 2.5, f: [13, 0], b: [-10, 0], ease: easeOutCubic },
    { t: 24, p: { ...CLAMP, lean: 0.3, chest: 0.1, head: -0.05, armF: 0.02, elbF: 2.15, sword: 0.05, edge: 1, armB: 1.75, elbB: 0.3, twist: 0.35 }, hip: 17.6, hx: 2.5, f: [13, 0], b: [-10, 0] },
    { t: 36, p: { ...CLAMP, lean: 0.34, chest: 0.12, head: -0.08, armF: 0.05, elbF: 2.1, sword: 0.12, edge: 1, armB: 1.6, elbB: 0.5, twist: 0.3 }, hip: 17.2, hx: 2.5, f: [13, 0], b: [-10, 0], ease: easeInOut },
    { t: 44, p: { ...CLAMP, lean: 0.48, chest: 0.16, head: -0.12, armF: -0.1, elbF: 2.0, sword: 0.45, edge: 1, armB: 1.1, elbB: 0.9, twist: 0.2 }, hip: 13.9, hx: 2, f: [12.5, 0], b: [-10, 1.6], ease: easeInOut },
    { t: 47, p: { ...CLAMP, lean: 0.48, chest: 0.16, head: -0.12, armF: -0.1, elbF: 2.0, sword: 0.45, edge: 1, armB: 1.0, elbB: 0.9, twist: 0.2 }, hip: 13.9, hx: 2, f: [12.5, 0], b: [-10, 1.6] },
    { t: 50, p: { lean: 0.15, chest: 0, head: 0, armF: -0.4, elbF: 1.0, sword: 0.2, edge: 1, two: 0, armB: 0.6, elbB: 0.8, twist: -0.1, eye: 1 }, hip: 14.2, hx: 0, f: [12.5, 0], b: [-10, 1.6], ease: easeOutCubic },
    ...after(55),
  ],
  foe: [
    { t: 0, p: PADATI_IDLE, hip: 18.8, f: [8, 0], b: [-8, 0] },
    { t: 8, p: { ...GAGGED, armF: 2.0, elbF: 1.6, sword: -1.4, armB: 2.2, elbB: 1.4 }, hip: 19.4, hx: -1.2, f: [6, 1.5], b: [-9, 0], ease: easeOutCubic },
    { t: 11, p: { ...GAGGED, lean: -0.10, head: 0.45, armF: 1.5, elbF: 1.2, sword: -0.6, armB: 2.4, elbB: 1.6 }, hip: 19.2, hx: -2, f: [10, 3.5], b: [-8, 0], ease: easeInOut },
    { t: 14, p: { ...GAGGED, armF: 2.1, elbF: 1.5, sword: -1.6, armB: 1.9, elbB: 1.3 }, hip: 19.4, hx: -1.2, f: [6, 0], b: [-10, 2.5], ease: easeInOut },
    { t: 17, p: { ...GAGGED, lean: -0.20, chest: -0.17, head: 0.62, armF: 1.75, elbF: 0.25, sword: -0.4, armB: 1.45, elbB: 0.3 }, hip: 20, hx: -3, f: [7, 3], b: [-8, 0.5], ease: easeOutCubic },
    { t: 21, p: { ...GAGGED, lean: -0.18, chest: -0.15, head: 0.55, armF: 1.5, elbF: 0.4, sword: -0.1, armB: 1.2, elbB: 0.4 }, hip: 19.8, hx: -1.4, f: [7, 2], b: [-8, 0.5], ease: easeInOut },
    { t: 25, p: { ...GAGGED, lean: -0.20, chest: -0.16, head: 0.6, armF: 1.3, elbF: 0.3, sword: 0.3, armB: 1.0, elbB: 0.3 }, hip: 19.9, hx: -1.4, f: [7, 2.5], b: [-8, 0.5], ease: easeInOut },
    { t: 30, p: { ...GAGGED, lean: -0.16, chest: -0.12, head: 0.5, armF: 0.8, elbF: 0.3, sword: 0.9, armB: 0.6, elbB: 0.4 }, hip: 19.4, hx: -1.3, f: [7, 1], b: [-8, 0], ease: easeInOut },
    { t: 36, p: { ...GAGGED, lean: -0.12, chest: -0.10, head: 0.42, armF: 0.25, elbF: 0.2, sword: 1.45, armB: 0.25, elbB: 0.4 }, hip: 18.8, hx: -1.1, f: [7, 0], b: [-8, 0], ease: easeInOut },
    KNEES({ lean: 0.15, chest: 0.05, head: 0.3, armF: 0.15, elbF: 0.2, sword: 1.55, edge: -1, armB: 0.2, elbB: 0.4 }, 44, 12.4),
    KNEES({ lean: 0.55, chest: 0.3, head: -0.45, armF: 0.1, elbF: 0.2, sword: 1.55, edge: -1, armB: 0.2, elbB: 0.4 }, 50, 12),
  ],
  beats: [
    { t: 6, kind: 'grab' },
    { t: 15, kind: 'kill', at: [6, 28], spray: [1, -0.1] },
    { t: 50, kind: 'out', at: [-4, 24], spray: [-1, -0.3] },
  ],
  trail: [[15, 16], [55, 58]],
};

// ───────────────────────────────────────────── Dhalait: the shield-bearer
const DHALAIT_BROKEN: Partial<Pose> = { lean: 0.24, chest: 0.14, head: 0.26, armF: -0.4, elbF: 0.3, sword: 2.9, edge: -1, armB: 0.35, elbB: 0.5, twist: -0.6, eye: 3 };
const DHALAIT_IDLE: Partial<Pose> = { lean: 0.02, chest: 0, head: 0, armF: -0.12, elbF: 0.35, sword: 1.25, edge: -1, two: 0, armB: 0.3, elbB: 0.5, twist: -0.1, eye: 0 };
const THRUST_GUARD: Partial<Pose> = { lean: 0.04, chest: 0.03, head: 0.02, armF: 3.8, elbF: -2.76, sword: 0, edge: 1, two: 1, twist: 1.1, wing: 0.5, flat: 1, eye: 1 };
const RUN_THROUGH: Partial<Pose> = { lean: 0.6, chest: 0.16, head: -0.3, armF: 1.5, elbF: 0, sword: 0, edge: 1, flat: 1, two: 0.6, armB: -0.6, elbB: 0.2, twist: 1.0, eye: 1 };

/** From the front: whatever is left of his shield is cut out of his hand, and the thrust goes right through him. */
const dhalaitFront: Kill = {
  len: 60, dies: 48, fall: 'back',
  path: [[6, -34], [9, -32], [17, -35], [19, -37], [36, -36], [40, -30], [60, -31]],
  inside: [[19, 38]],
  hero: [
    { t: 0, p: RUN_HIGH, hip: 17.6, f: [10, 0], b: [-11, 0] },
    { t: 6, p: { ...RUN_HIGH, armF: 2.9, sword: -2.7, lean: 0.2 }, hip: 18, f: [10, 0], b: [-10, 0], ease: easeInOut },
    { t: 9, p: { lean: 0.5, chest: 0.15, head: -0.2, armF: 1.1, elbF: 0.1, sword: 0.6, edge: 1, two: 0, armB: -0.4, elbB: 0.4, twist: 0.4, eye: 1 }, hip: 17, hx: 3, f: [14, 0], b: [-10, 0], ease: easeOutCubic },
    { t: 14, p: THRUST_GUARD, hip: 18.2, hx: -1, f: [11, 0], b: [-10, 0], ease: easeInOut },
    { t: 17, p: THRUST_GUARD, hip: 18, hx: -1.6, f: [11, 0], b: [-10, 0] },
    { t: 19, p: RUN_THROUGH, hip: 16.4, hx: 5, f: [19, 0], b: [-11, 0], ease: easeOutCubic },
    { t: 34, p: { ...RUN_THROUGH, lean: 0.55, armF: 1.45, two: 1 }, hip: 16.6, hx: 4.6, f: [19, 0], b: [-11, 0] },
    { t: 38, p: { lean: 0.05, chest: 0, head: 0, armF: -0.2, elbF: 1.0, sword: 0.1, edge: 1, two: 0, armB: 1.5, elbB: 0.3, twist: 0.2, eye: 1 }, hip: 18, hx: 0, f: [14, 0], b: [-12, 0], ease: easeOutCubic },
    ...after(48),
  ],
  foe: [
    { t: 0, p: DHALAIT_BROKEN, hip: 13.4, hx: -0.6, f: [8, 0], b: [-9, 0] },
    { t: 8, p: { ...DHALAIT_BROKEN, lean: 0.15, head: 0.1, armB: 1.0, elbB: 0.6 }, hip: 15, hx: -0.4, f: [8, 0], b: [-9, 0], ease: easeInOut },
    { t: 11, p: { lean: -0.2, chest: -0.15, head: 0.3, armF: -0.7, elbF: 0.3, sword: 2.4, edge: -1, armB: -0.4, elbB: 0.3, twist: -0.3, eye: 3 }, hip: 17.8, hx: -2.6, f: [6, 0], b: [-12, 0], ease: easeOutCubic },
    { t: 18, p: { lean: -0.22, chest: -0.15, head: 0.3, armF: -0.6, elbF: 0.3, sword: 2.3, edge: -1, armB: -0.3, elbB: 0.3, twist: -0.3, eye: 3 }, hip: 18, hx: -2.8, f: [6, 0], b: [-12, 0] },
    { t: 21, p: { lean: 0.45, chest: 0.25, head: -0.2, armF: 0.5, elbF: 0.6, sword: 1.4, edge: -1, armB: 0.9, elbB: 0.9, twist: 0.1, eye: 3 }, hip: 18.6, hx: -1.5, f: [6, 2], b: [-10, 0], ease: easeOutCubic },
    { t: 36, p: { lean: 0.55, chest: 0.28, head: -0.35, armF: 0.2, elbF: 0.4, sword: 1.5, edge: -1, armB: 0.6, elbB: 0.8, twist: 0.1, eye: 3 }, hip: 16.6, hx: -1.2, f: [6, 0.5], b: [-10, 0], ease: easeInOut },
    { t: 42, p: { lean: -0.25, chest: -0.15, head: 0.25, armF: -0.3, elbF: 0.3, sword: 1.8, edge: -1, armB: -0.2, elbB: 0.4, twist: -0.2, eye: 3 }, hip: 17.8, hx: -3.5, f: [2, 0], b: [-14, 0], ease: easeOutCubic },
    { t: 48, p: { lean: -0.45, chest: -0.25, head: 0.4, armF: -0.5, elbF: 0.3, sword: 2.0, edge: -1, armB: -0.4, elbB: 0.4, twist: -0.2, eye: 3 }, hip: 16, hx: -4, f: [4, 3], b: [-13, 0], ease: easeInOut },
  ],
  beats: [
    { t: 9, kind: 'shield', at: [9, 28], spray: [0.6, -0.4] },
    { t: 19, kind: 'kill', at: [2, 28], spray: [1, -0.2] },
    { t: 38, kind: 'out', at: [6, 28], spray: [-1, -0.3] },
  ],
  trail: [[8, 10], [48, 51]],
};

/**
 * From behind: a hand over his mouth to pull his head back, and one cut drawn across his throat. He claws at it,
 * held quiet, and is let down to the ground.
 */
const dhalaitBack: Kill = {
  len: 64, dies: 46, fall: 'face',
  path: [[5, -19], [34, -18], [42, -20], [64, -22]],
  hero: [
    { t: 0, p: SNEAK, hip: 15.5, f: [9, 0], b: [-11, 0] },
    { t: 6, p: { ...CLAMP, armF: 1.9, elbF: 1.6, sword: 0.3, edge: 1 }, hip: 18.4, hx: 1.5, f: [12, 0], b: [-10, 0], ease: easeOutCubic },
    { t: 10, p: { ...CLAMP, lean: 0.08, armB: 1.85, elbB: 0.45, armF: 1.8, elbF: 0.2, sword: 0.05, edge: 1 }, hip: 18.6, hx: 1.5, f: [12, 0], b: [-10, 0], ease: easeInOut },
    { t: 13, p: { ...CLAMP, lean: 0, chest: -0.08, armB: 1.75, elbB: 0.5, armF: 0.9, elbF: 1.5, sword: -0.3, edge: 1, twist: -0.3 }, hip: 18.8, hx: 0, f: [12, 0], b: [-10, 0], ease: easeOutCubic },
    { t: 22, p: { ...CLAMP, lean: 0.06, armB: 1.7, elbB: 0.55, armF: 0.4, elbF: 0.6, sword: 0.8, edge: 1, twist: -0.1 }, hip: 18.6, hx: 0.3, f: [12, 0], b: [-10, 0], ease: easeInOut },
    { t: 34, p: { ...CLAMP, lean: 0.16, armB: 1.55, elbB: 0.7, armF: 0.3, elbF: 0.5, sword: 0.9, edge: 1, twist: 0 }, hip: 17.8, hx: 0.5, f: [12, 0], b: [-10, 0], ease: easeInOut },
    { t: 42, p: { ...CLAMP, lean: 0.42, chest: 0.12, head: -0.1, armB: 1.05, elbB: 0.9, armF: 0.3, elbF: 0.5, sword: 1.0, edge: 1, twist: 0 }, hip: 13.9, hx: 1, f: [12.5, 0], b: [-10, 1.6], ease: easeInOut },
    { t: 46, p: { ...CLAMP, lean: 0.45, chest: 0.12, head: -0.1, armB: 0.8, elbB: 0.9, armF: 0.3, elbF: 0.5, sword: 1.0, edge: 1, twist: 0 }, hip: 13.9, hx: 1, f: [12.5, 0], b: [-10, 1.6] },
    ...after(50),
  ],
  foe: [
    { t: 0, p: DHALAIT_IDLE, hip: 19, f: [8.5, 0], b: [-8.5, 0] },
    { t: 8, p: { ...GAGGED, lean: -0.14, head: 0.6, armF: 0.9, elbF: 1.0, sword: 0.6, armB: 0.5, elbB: 0.5 }, hip: 19.6, hx: -1.3, f: [6, 1.6], b: [-9, 0], ease: easeOutCubic },
    { t: 12, p: { ...GAGGED, lean: -0.15, head: 0.72, armF: 1.1, elbF: 0.9, sword: 0.4, armB: 0.6, elbB: 0.5 }, hip: 19.7, hx: -1.4, f: [8, 2.5], b: [-9, 0], ease: easeInOut },
    { t: 15, p: { ...GAGGED, lean: -0.12, head: 0.55, armF: 1.2, elbF: 2.2, sword: 0.9, armB: 0.35, elbB: 0.4 }, hip: 19.4, hx: -1.2, f: [10, 3.5], b: [-9, 0], ease: easeOutCubic },
    { t: 20, p: { ...GAGGED, lean: -0.14, head: 0.6, armF: 1.15, elbF: 2.15, sword: 1.0, armB: 0.3, elbB: 0.4 }, hip: 19.4, hx: -1.2, f: [6, 0], b: [-10, 2.5], ease: easeInOut },
    { t: 25, p: { ...GAGGED, lean: -0.11, head: 0.5, armF: 1.2, elbF: 2.2, sword: 1.0, armB: 0.25, elbB: 0.4 }, hip: 19.2, hx: -1.1, f: [9, 2], b: [-9, 0], ease: easeInOut },
    { t: 32, p: { ...GAGGED, lean: -0.08, head: 0.4, armF: 1.0, elbF: 2.0, sword: 1.2, armB: 0.2, elbB: 0.4 }, hip: 18.8, hx: -2, f: [7, 0], b: [-9, 0], ease: easeInOut },
    KNEES({ lean: 0.1, chest: 0, head: 0.3, armF: 0.9, elbF: 1.9, sword: 1.3, edge: -1, armB: 0.2, elbB: 0.4 }, 42, 12.4),
    KNEES({ lean: 0.5, chest: 0.25, head: -0.3, armF: 0.4, elbF: 0.8, sword: 1.5, edge: -1, armB: 0.2, elbB: 0.4 }, 46, 12.2),
  ],
  beats: [
    { t: 6, kind: 'grab' },
    { t: 13, kind: 'kill', at: [6, 37], spray: [0.7, 0.15] },
  ],
  trail: [[10, 14], [50, 53]],
};

// ───────────────────────────────────────────── Gadadhar: the mace-bearer (big: his keys are drawn 1.25 times larger)
const GADA_BROKEN: Partial<Pose> = { lean: 0.62, chest: 0.22, head: 0.16, armF: 0.95, elbF: 0.35, sword: 0.5, edge: 1, armB: 0.45, elbB: 0.3, twist: 0.1, eye: 3 };
const GADA_IDLE: Partial<Pose> = { lean: 0.03, chest: 0, head: 0, armF: 0.5, elbF: 2.02, sword: -2.78, edge: -1, two: 0, armB: 0.3, elbB: 0.4, twist: -0.2, eye: 0 };

/** From the front: on his knees he is still as tall as the hero, so the hero leaps, and comes down with the point. */
const gadaFront: Kill = {
  len: 62, dies: 48, fall: 'face',
  path: [[8, -46], [12, -39, 18], [16, -33, 10], [19, -32, 0], [38, -37, 0], [62, -38, 0]],
  inside: [[16, 38]],
  hero: [
    { t: 0, p: RUN_HIGH, hip: 17.6, f: [10, 0], b: [-11, 0] },
    { t: 8, p: { lean: 0.3, chest: 0.05, head: -0.1, armF: 1.2, elbF: 1.6, sword: -1.9, edge: 1, two: 1, twist: -0.2, eye: 1 }, hip: 14.5, f: [10, 0], b: [-10, 0], ease: easeInOut },
    { t: 12, p: POINT_DOWN, hip: 15.5, f: [6, 6], b: [-8, 4], ease: easeOutCubic },
    { t: 16, p: DRIVEN, hip: 16, f: [8, 3], b: [-9, 6], ease: easeOutCubic },
    { t: 20, p: { ...DRIVEN, lean: 0.48, armF: 1.15, elbF: 0.3, sword: 1.05 }, hip: 15.8, f: [12, 0], b: [-10, 0], ease: easeInOut },
    { t: 34, p: { ...DRIVEN, lean: 0.52, armF: 1.1, elbF: 0.3, sword: 1.0 }, hip: 15.4, f: [12, 0], b: [-10, 0] },
    { t: 38, p: YANK, hip: 18.6, hx: -2, f: [11, 0], b: [-12, 0], ease: easeOutCubic },
    ...after(48),
  ],
  foe: [
    { t: 0, p: GADA_BROKEN, hip: 10.6, hx: -0.5, f: [9, 0], b: [-9, 0] },
    { t: 12, p: { ...GADA_BROKEN, lean: 0.45, chest: 0.1, head: -0.25, armF: 1.3 }, hip: 11.5, hx: -0.5, f: [9, 0], b: [-9, 0], ease: easeInOut },
    { t: 18, p: { ...GADA_BROKEN, lean: 0.75, chest: 0.35, head: 0.4, armF: 0.4, elbF: 0.2, sword: 0.9, armB: 0.2 }, hip: 10.2, hx: -0.5, f: [9, 0], b: [-9, 0], ease: easeOutCubic },
    { t: 34, p: { ...GADA_BROKEN, lean: 0.8, chest: 0.35, head: 0.5, armF: 0.2, elbF: 0.2, sword: 1.1, armB: 0.15 }, hip: 10, hx: -0.5, f: [9, 0], b: [-9, 0] },
    { t: 42, p: { ...GADA_BROKEN, lean: 0.5, chest: 0.2, head: 0.2, armF: 0.3, sword: 1.0, armB: 0.2 }, hip: 11, hx: -0.5, f: [9, 0], b: [-9, 0], ease: easeOutCubic },
    { t: 48, p: { ...GADA_BROKEN, lean: 1.0, chest: 0.4, head: 0.5, armF: 0.6, sword: 0.2, armB: 0.4 }, hip: 9.4, hx: 0, f: [9, 0], b: [-9, 0], ease: easeInOut },
  ],
  beats: [
    { t: 16, kind: 'kill', at: [10, 38], spray: [0.25, -1] },
    { t: 38, kind: 'out', at: [10, 38], spray: [-0.5, -0.8] },
  ],
  trail: [[13, 16], [38, 40], [48, 51]],
};

/** From behind: a cut behind the knee brings him down, and then the point goes into the back of his neck. */
const gadaBack: Kill = {
  len: 60, dies: 48, fall: 'face',
  path: [[5, -31], [8, -27], [17, -16], [20, -13], [36, -13], [40, -27], [60, -28]],
  inside: [[20, 40]],
  hero: [
    { t: 0, p: SNEAK, hip: 15.5, f: [9, 0], b: [-11, 0] },
    { t: 5, p: { lean: 0.5, chest: 0.1, head: -0.1, armF: -0.7, elbF: 0.4, sword: 2.9, edge: -1, two: 0, armB: 0.6, elbB: 0.8, twist: -0.8, eye: 1 }, hip: 14, f: [12, 0], b: [-11, 1.6], ease: easeInOut },
    { t: 8, p: { lean: 0.55, chest: 0.12, head: -0.15, armF: 1.25, elbF: 0.1, sword: 0.3, edge: 1, two: 0, armB: -0.5, elbB: 0.4, twist: 0.6, eye: 1 }, hip: 13.6, hx: 3, f: [14, 0], b: [-11, 1.6], ease: easeOutCubic },
    { t: 12, p: { lean: 0.1, chest: 0, head: 0, armF: 2.0, elbF: 1.3, sword: -1.4, edge: 1, two: 0, armB: 1.5, elbB: 0.4, twist: 0, eye: 1 }, hip: 17.5, f: [11, 0], b: [-10, 0], ease: easeInOut },
    { t: 17, p: POINT_DOWN, hip: 19.2, f: [10, 1.5], b: [-9, 0], ease: easeInOut },
    { t: 20, p: DOWN_HIGH, hip: 17.6, hx: 1, f: [12, 0], b: [-10, 0], ease: easeOutCubic },
    { t: 36, p: { ...DOWN_HIGH, lean: 0.3, armF: 2.2 }, hip: 17.2, hx: 1, f: [12, 0], b: [-10, 0] },
    { t: 40, p: YANK, hip: 18.6, hx: -1.5, f: [11, 0], b: [-11, 0], ease: easeOutCubic },
    ...after(48),
  ],
  foe: [
    { t: 0, p: GADA_IDLE, hip: 18.8, f: [9, 0], b: [-9, 0] },
    { t: 7, p: GADA_IDLE, hip: 18.8, f: [9, 0], b: [-9, 0] },
    { t: 10, p: { lean: -0.15, chest: -0.1, head: 0.3, armF: 1.0, elbF: 1.2, sword: -1.8, edge: -1, two: 0, armB: -0.6, elbB: 0.4, twist: -0.1, eye: 3 }, hip: 15, hx: -1, f: [9, 0], b: [-9, 3], ease: easeOutCubic },
    { t: 15, p: { lean: 0.05, chest: 0, head: 0.2, armF: 0.7, elbF: 0.6, sword: 0.6, edge: 1, two: 0, armB: 0.2, elbB: 0.4, twist: 0, eye: 3 }, hip: 11.2, hx: -0.5, f: [10, 0], b: [-9, 1.6], ease: easeInOut },
    { t: 19, p: { lean: -0.05, chest: 0, head: 0.35, armF: 0.7, elbF: 0.6, sword: 0.6, edge: 1, two: 0, armB: 0.2, elbB: 0.4, twist: 0, eye: 3 }, hip: 11.2, hx: -0.5, f: [10, 0], b: [-9, 1.6] },
    { t: 22, p: { lean: -0.2, chest: -0.2, head: 0.5, armF: 1.2, elbF: 0.5, sword: 0.3, edge: 1, two: 0, armB: 0.8, elbB: 0.4, twist: 0, eye: 3 }, hip: 11.8, hx: -0.5, f: [10, 0], b: [-9, 1.6], ease: easeOutCubic },
    { t: 38, p: { lean: -0.1, chest: -0.1, head: 0.4, armF: 0.5, elbF: 0.4, sword: 0.9, edge: 1, two: 0, armB: 0.3, elbB: 0.4, twist: 0, eye: 3 }, hip: 11.4, hx: -0.5, f: [10, 0], b: [-9, 1.6] },
    { t: 47, p: { lean: 0.9, chest: 0.4, head: 0.5, armF: 0.5, elbF: 0.3, sword: 0.4, edge: 1, two: 0, armB: 0.3, elbB: 0.4, twist: 0, eye: 3 }, hip: 10, hx: 0, f: [10, 0], b: [-9, 1.6], ease: easeInOut },
  ],
  beats: [
    { t: 8, kind: 'cut', at: [-6, 10], spray: [0.3, -0.6] },
    { t: 20, kind: 'kill', at: [-1, 40], spray: [-0.3, -1] },
    { t: 40, kind: 'out', at: [-1, 40], spray: [-0.6, -0.8] },
  ],
  trail: [[6, 9], [40, 42], [48, 51]],
};

// ───────────────────────────────────────────── Dvarapala: the guardian (drawn 1.16 times larger)
const DVARA_BROKEN: Partial<Pose> = { lean: 0.6, chest: 0.2, head: 0.1, armF: 0.5, elbF: 0.15, sword: 0.16, edge: 1, armB: 0.5, elbB: 0.2, twist: 0.1, eye: 3 };
const DVARA_POST: Partial<Pose> = { lean: 0.02, chest: 0, head: 0.04, armF: 0.6, elbF: 1.75, sword: 1.5, edge: 1, two: 1, twist: -0.3, eye: 0 };

/**
 * From the front: up, down, and then right through and past him. The hero stands with his back to him and shakes
 * the blade clean; only then does the guardian fall.
 */
const dvaraFront: Kill = {
  len: 64, dies: 60, fall: 'face',
  path: [[8, -34], [10, -32], [17, -28], [19, -26], [23, 30], [40, 34], [64, 34]],
  hero: [
    { t: 0, p: RUN_LOW, hip: 17.6, f: [10, 0], b: [-11, 0] },
    { t: 8, p: { ...RUN_LOW, lean: 0.45, armF: -0.7, sword: 2.8, twist: -0.9 }, hip: 16.8, f: [12, 0], b: [-12, 0], ease: easeInOut },
    { t: 10, p: RISING, hip: 18.4, hx: 2.5, f: [13, 0], b: [-9, 0], ease: easeOutCubic },
    { t: 14, p: OVERHEAD, hip: 19, f: [12, 0], b: [-9, 0], ease: easeInOut },
    { t: 17, p: KESA, hip: 16.6, hx: 4, f: [17, 0], b: [-10, 0], ease: easeOutCubic },
    { t: 19, p: { lean: 0.7, chest: 0.2, head: -0.2, armF: -0.3, elbF: 0.2, sword: 3.0, edge: -1, two: 0, armB: 0.8, elbB: 0.5, twist: -0.8, eye: 1 }, hip: 15, f: [14, 0], b: [-14, 0], ease: easeInOut },
    { t: 23, p: { lean: 0.55, chest: 0.12, head: -0.2, armF: 1.6, elbF: 0, sword: 0.15, edge: 1, two: 0, armB: -0.9, elbB: 0.3, twist: 0.9, eye: 1 }, hip: 14.6, hx: 3, f: [18, 0], b: [-12, 1.6], ease: easeOutCubic },
    { t: 36, p: { lean: 0.5, chest: 0.12, head: -0.15, armF: 1.55, elbF: 0.05, sword: 0.2, edge: 1, two: 0, armB: -0.85, elbB: 0.3, twist: 0.85, eye: 1 }, hip: 14.8, hx: 3, f: [18, 0], b: [-12, 1.6] },
    { t: 42, p: { lean: 0.2, chest: 0.05, head: 0, armF: 1.2, elbF: 0.2, sword: 0.4, edge: 1, two: 0, armB: -0.2, elbB: 0.4, twist: 0.3, eye: 1 }, hip: 18, f: [11, 0], b: [-9, 0], ease: easeInOut },
    ...after(46),
  ],
  foe: [
    { t: 0, p: DVARA_BROKEN, hip: 11, f: [9, 0], b: [-9, 0] },
    { t: 9, p: { ...DVARA_BROKEN, lean: 0.5, head: 0 }, hip: 11.6, f: [9, 0], b: [-9, 0], ease: easeInOut },
    { t: 12, p: { lean: -0.3, chest: -0.2, head: 0.35, armF: -0.5, elbF: 0.3, sword: 1.6, edge: 1, armB: -0.6, elbB: 0.3, twist: -0.2, eye: 3 }, hip: 16, hx: -2.4, f: [7, 0], b: [-11, 0], ease: easeOutCubic },
    { t: 19, p: { lean: 0.1, chest: 0.1, head: 0.1, armF: 0.2, elbF: 0.3, sword: 1.4, edge: 1, armB: 0.1, elbB: 0.3, twist: 0, eye: 3 }, hip: 15.4, hx: -1.6, f: [7, 0], b: [-11, 0], ease: easeOutCubic },
    { t: 25, p: { lean: -0.05, chest: -0.05, head: 0.05, armF: 0.1, elbF: 0.2, sword: 1.5, edge: 1, armB: 0.05, elbB: 0.3, twist: 0, eye: 3 }, hip: 17, hx: -1, f: [7, 0], b: [-10, 0], ease: easeOutCubic },
    { t: 54, p: { lean: 0, chest: -0.02, head: 0.12, armF: 0.08, elbF: 0.2, sword: 1.55, edge: 1, armB: 0.05, elbB: 0.3, twist: 0, eye: 3 }, hip: 16.8, hx: -1, f: [7, 0], b: [-10, 0] },
    KNEES({ lean: 0.4, chest: 0.2, head: 0.3, armF: 0.1, elbF: 0.2, sword: 1.55, edge: 1, armB: 0.1, elbB: 0.3 }, 60, 12.5),
  ],
  beats: [
    { t: 10, kind: 'cut', at: [8, 34], spray: [0.3, -1] },
    { t: 17, kind: 'cut', at: [8, 36], spray: [0.6, -0.2] },
    { t: 23, kind: 'kill', at: [0, 30], spray: [0.8, -0.1] },
    { t: 58, kind: 'sheathe' },
    { t: 60, kind: 'burst', at: [0, 32], spray: [-0.3, -0.6] },
  ],
  trail: [[9, 11], [16, 18], [21, 24], [46, 49]],
};

/** From behind: a leap onto his back, the point into his shoulder, and the hero rides him down to his knees. */
const dvaraBack: Kill = {
  len: 54, dies: 40, fall: 'face',
  path: [[4, -22, 0], [8, -16, 0], [12, -20, 24], [15, -22, 26], [22, -22, 20], [30, -20, 8], [34, -16, 0], [54, -18, 0]],
  inside: [[15, 34]],
  hero: [
    { t: 0, p: SNEAK, hip: 15.5, f: [9, 0], b: [-11, 0] },
    { t: 6, p: { lean: 0.35, chest: 0.05, head: -0.05, armF: 1.4, elbF: 1.4, sword: -1.0, edge: 1, two: 0, armB: 0.6, elbB: 0.8, twist: 0, eye: 1 }, hip: 14, f: [9, 0], b: [-9, 0], ease: easeInOut },
    { t: 11, p: POINT_DOWN, hip: 16, f: [7, 5], b: [-8, 3], ease: easeOutCubic },
    { t: 15, p: { ...DOWN_MID, armF: 1.25, elbF: 0.9 }, hip: 15.5, f: [8, 5], b: [-9, 7], ease: easeOutCubic },
    { t: 31, p: { ...DOWN_MID, lean: 0.38, armF: 1.2, elbF: 0.9 }, hip: 15.5, f: [8, 5], b: [-9, 7] },
    { t: 34, p: YANK, hip: 18.4, hx: -1, f: [11, 0], b: [-11, 0], ease: easeOutCubic },
    ...after(42),
  ],
  foe: [
    { t: 0, p: DVARA_POST, hip: 18.8, f: [8, 0], b: [-8, 0] },
    { t: 17, p: { lean: -0.3, chest: -0.25, head: 0.5, armF: 1.4, elbF: 0.6, sword: 0.4, edge: 1, two: 0, armB: 1.6, elbB: 1.4, twist: -0.2, eye: 3 }, hip: 19, hx: -1.6, f: [8, 0], b: [-8, 0], ease: easeOutCubic },
    { t: 26, p: { lean: 0.1, chest: 0.1, head: 0.3, armF: 0.6, elbF: 0.4, sword: 1.2, edge: 1, two: 0, armB: 0.6, elbB: 0.8, twist: 0, eye: 3 }, hip: 14.5, hx: -0.6, f: [8, 0], b: [-9, 1.6], ease: easeInOut },
    KNEES({ lean: 0.45, chest: 0.25, head: -0.2, armF: 0.4, elbF: 0.3, sword: 1.5, edge: 1, two: 0, armB: 0.3, elbB: 0.4 }, 34, 11.5),
    { t: 40, p: { lean: 0.9, chest: 0.35, head: 0.4, armF: 0.4, elbF: 0.3, sword: 1.5, edge: 1, two: 0, armB: 0.3, elbB: 0.4, eye: 3 }, hip: 10, f: [8, 0], b: [-10, 1.6], ease: easeInOut },
  ],
  beats: [
    { t: 15, kind: 'kill', at: [-2, 44], spray: [-0.2, -1] },
    { t: 34, kind: 'out', at: [-2, 44], spray: [-0.6, -0.8] },
  ],
  trail: [[12, 15], [34, 36], [42, 45]],
};

/** For foes of the old kind, who have no drawings of their own for this: they are only held, and fall at the end. */
const genericFront: Kill = { ...padatiFront, foe: undefined, dies: 26 };

const beastFront = (dx: number, at: [number, number]): Kill => ({ ...genericFront, path: genericFront.path.map(([t, x, y]) => [t, x + dx, y] as [number, number, number?]), beats: [{ t: 11, kind: 'cut', at, spray: [0.4, -1] }, { t: 22, kind: 'out', at: [at[0] - 6, at[1] + 10], spray: [0.6, -0.4] }] });

export const KILLS: Record<string, Partial<Record<How, Kill>>> = {
  padati: { front: padatiFront, back: padatiBack },
  dhalait: { front: dhalaitFront, back: dhalaitBack },
  gadadhar: { front: gadaFront, back: gadaBack },
  dvarapala: { front: dvaraFront, back: dvaraBack },
  meghanada: { front: dvaraFront, back: dvaraBack },
  '': { front: genericFront },
  // the elephant is only on its knees: the hero stands at its head, and it is the driver he takes down
  gajraj: { front: { ...genericFront, path: genericFront.path.map(([t, x, y]) => [t, x - 44, y] as [number, number, number?]), beats: [{ t: 11, kind: 'cut', at: [58, 60], spray: [0.4, -1] }, { t: 22, kind: 'out', at: [40, 92], spray: [0.6, -0.4] }] } },
  // the beasts of the coast: the crab on its back, the cobra with its head on the ground, the makara on its knees
  karkata: { front: beastFront(-34, [44, 34]) }, kalinga: { front: beastFront(-38, [52, 26]) }, makara: { front: beastFront(-44, [58, 44]) },
  // the werewolf: he is only held; the hero keeps further off, for he is bigger
  vrika: { front: { ...genericFront, path: genericFront.path.map(([t, x, y]) => [t, x - 12, y] as [number, number, number?]) } },
};

/** The scene for this foe, or null: then the old single blow is used. */
export function killFor(name: string, how: How): Kill | null {
  return KILLS[name]?.[how] ?? (how === 'front' ? genericFront : null);
}

/** Where the hero stands at frame t: [x, y] (see the note at the top). */
export function pathAt(k: Kill, t: number, from: [number, number]): [number, number] {
  const p = k.path, first = p[0];
  if (t <= first[0]) { const u = easeInOut(Math.min(1, t / Math.max(1, first[0]))); return [from[0] + (first[1] - from[0]) * u, from[1] + ((first[2] ?? 0) - from[1]) * u]; }
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i], b = p[i + 1];
    if (t <= b[0]) { const u = easeInOut((t - a[0]) / Math.max(1, b[0] - a[0])); return [a[1] + (b[1] - a[1]) * u, (a[2] ?? 0) + ((b[2] ?? 0) - (a[2] ?? 0)) * u]; }
  }
  const last = p[p.length - 1];
  return [last[1], last[2] ?? 0];
}

/** How the dead lie: on his back, or face down. */
export const FALLEN: Record<'back' | 'face', Pose> = {
  back: pose({ ground: false, rot: -1.45, lift: -21, eye: 3, roll: 1, legF: 0.55, kneeF: 0.75, legB: 0.12, kneeB: 0.35, armF: 0.35, elbF: 0.15, armB: -0.3, elbB: 0.3, sword: 1.45, edge: -1, twist: -0.4 }),
  face: pose({ ground: false, rot: 1.42, lift: -21, eye: 3, roll: 1, head: 0.2, legF: 0.1, kneeF: 0.2, legB: -0.1, kneeB: 0.25, armF: 1.9, elbF: 0.4, armB: 0.9, elbB: 0.5, sword: -1.3, edge: 1, twist: 0.2 }),
};
