import type { HitKind } from '../combat/hitbox';
import { easeInOut, easeOutCubic } from '../core/math';
import { IDLE, Pose, track } from './monkeyRig';

/** Frame data for Sen's sword attacks. Hitbox is relative to the feet centre, facing right. */
export interface AttackDef {
  name: 'slash1' | 'slash2' | 'slash3' | 'up' | 'air' | 'pogo' | 'thrust' | 'sweep';
  startup: number; active: number; recovery: number;
  damage: number;
  box: { ox: number; oy: number; w: number; h: number };
  kbx: number; kby: number;
  hitstop: number; shake: number;
  kind: HitKind;
  ground: boolean;
  lunge: number;
  heavy: boolean;
}

/**
 * Souls-like commitment: a readable anticipation, a fast strike, then a real follow-through you are
 * committed to (dash / parry / jump can still cancel recovery). Startup numbers include the plant.
 */
export const ATTACKS: Record<AttackDef['name'], AttackDef> = {
  slash1: { name: 'slash1', startup: 8, active: 4, recovery: 15, damage: 13, box: { ox: -4, oy: -40, w: 54, h: 36 }, kbx: 150, kby: -40, hitstop: 5, shake: 0.14, kind: 'slash', ground: true, lunge: 150, heavy: false },
  slash2: { name: 'slash2', startup: 7, active: 4, recovery: 15, damage: 13, box: { ox: -4, oy: -44, w: 54, h: 40 }, kbx: 150, kby: -80, hitstop: 5, shake: 0.14, kind: 'slash', ground: true, lunge: 150, heavy: false },
  slash3: { name: 'slash3', startup: 13, active: 5, recovery: 24, damage: 24, box: { ox: -6, oy: -46, w: 60, h: 46 }, kbx: 330, kby: -170, hitstop: 9, shake: 0.36, kind: 'heavy', ground: true, lunge: 240, heavy: true },
  up: { name: 'up', startup: 8, active: 4, recovery: 15, damage: 13, box: { ox: -20, oy: -82, w: 40, h: 56 }, kbx: 40, kby: -280, hitstop: 5, shake: 0.14, kind: 'slash', ground: true, lunge: 0, heavy: false },
  air: { name: 'air', startup: 6, active: 4, recovery: 13, damage: 13, box: { ox: -4, oy: -40, w: 52, h: 36 }, kbx: 150, kby: -60, hitstop: 5, shake: 0.14, kind: 'slash', ground: false, lunge: 0, heavy: false },
  // held attack: raised to the cheek, then driven straight through a raised guard. Long reach, slow to start, easy to punish
  thrust: { name: 'thrust', startup: 17, active: 5, recovery: 22, damage: 22, box: { ox: 2, oy: -34, w: 78, h: 16 }, kbx: 240, kby: -40, hitstop: 8, shake: 0.28, kind: 'thrust', ground: true, lunge: 360, heavy: true },
  // down + attack: low along the ground. It passes under a raised guard and takes light foes off their feet
  sweep: { name: 'sweep', startup: 10, active: 4, recovery: 21, damage: 13, box: { ox: -6, oy: -20, w: 62, h: 20 }, kbx: 80, kby: 0, hitstop: 5, shake: 0.16, kind: 'sweep', ground: true, lunge: 120, heavy: false },
  // the down-strike stays quick: it is a movement tool as much as an attack
  pogo: { name: 'pogo', startup: 3, active: 9, recovery: 10, damage: 12, box: { ox: -21, oy: -8, w: 42, h: 54 }, kbx: 0, kby: 220, hitstop: 4, shake: 0.1, kind: 'pogo', ground: false, lunge: 0, heavy: false },
};

/**
 * How the body travels through each cut, below the waist. `load` and `hit`: hip height, and how far the hips sit
 * behind (-) or ahead (+) of the middle. `front`: where the leading foot lands, ahead of the body.
 */
export const DRIVE: Partial<Record<AttackDef['name'], { load: [number, number]; hit: [number, number]; front: number }>> = {
  slash1: { load: [19.8, -2], hit: [18.2, 3], front: 11.5 },
  slash2: { load: [18.2, -1.5], hit: [19.8, 2.2], front: 10.5 },   // drawn upward: he rises with it
  slash3: { load: [20.4, -2.6], hit: [16.9, 4], front: 14 },  // tall, then all of him comes down
  thrust: { load: [18.6, -2.8], hit: [16.4, 4.6], front: 17 },
  up: { load: [17.4, -0.6], hit: [20.8, 1], front: 9 },
  sweep: { load: [17.4, -2.2], hit: [15.6, 3.4], front: 14 }, // sinks, and stays down through it
};

/** The frame timeline the poses below were hand-keyed on. Live frame data is remapped onto it. */
const KEYED: Record<AttackDef['name'], [number, number, number]> = {
  slash1: [3, 4, 11], slash2: [3, 4, 11], slash3: [5, 5, 17], up: [3, 4, 12], air: [3, 4, 10], pogo: [2, 5, 10], thrust: [6, 5, 17], sweep: [4, 5, 12],
};

/**
 * Map a live attack frame onto the keyed timeline: anticipation eases in (slow pull back, then a
 * held coil), the strike plays 1:1 so it stays snappy, and recovery eases out (follow-through settles).
 */
export function keyedTime(def: AttackDef, t: number): number {
  const [ks, ka, kr] = KEYED[def.name];
  if (t < def.startup) {
    const u = t / def.startup;
    return ks * (1 - (1 - u) * (1 - u)) * 0.92 + (u > 0.8 ? ks * 0.08 * (u - 0.8) / 0.2 : 0);
  }
  if (t < def.startup + def.active) return ks + (t - def.startup) * (ka / def.active);
  const u = Math.min(1, (t - def.startup - def.active) / def.recovery);
  return ks + ka + kr * (1 - (1 - u) * (1 - u));
}

const STRIKE_LEGS: Partial<Pose> = { legF: 0.7, kneeF: 0.9, legB: -0.6, kneeB: 0.3 };
const TUCK: Partial<Pose> = { ground: false, legF: 0.85, kneeF: 1.2, legB: 0.1, kneeB: 1.05 };
/** Every cut ends here: blade low in front, elbow easy, ready for the next. */
const REST: Partial<Pose> = { lean: 0.2, armF: 0.12, elbF: 0.6, sword: 0.36, edge: 1, two: 1, armB: 0.05, elbB: 0.5, eye: 1 };

/**
 * Hand-keyed attack animation. t is in frames since the attack began.
 * Arm angles run down (0) -> forward -> up (PI) -> over the shoulder (beyond PI), so a cut is one
 * continuous sweep: raised behind the head, through the target, finishing low.
 */
export function attackPose(name: AttackDef['name'], t0: number, def: AttackDef = ATTACKS[name]): Pose {
  const t = keyedTime(def, t0);
  // `edge` says which way the cutting edge faces: it always leads the swing (see Pose.edge)
  switch (name) {
    case 'slash1': // kesa: both hands, down across the body from the right shoulder
      return track(t, [
        [0, { lean: -0.02, chest: -0.02, armF: 2.5, elbF: 1.35, sword: -2.2, edge: 1, two: 1, legF: 0.45, kneeF: 0.6, legB: -0.35, kneeB: 0.4, twist: -0.7, eye: 1 }],
        [2, { lean: -0.08, chest: -0.05, armF: 2.6, elbF: 1.45, sword: -2.42, edge: 1, two: 1, legF: 0.4, kneeF: 0.65, legB: -0.4, kneeB: 0.5, twist: -0.85, eye: 1 }],
        [4, { lean: 0.44, chest: 0.12, armF: 1.35, elbF: 0.12, sword: 0.12, edge: 1, two: 1, twist: 0.5, pelv: -0.2, eye: 1, ...STRIKE_LEGS }, easeOutCubic],
        [8, { lean: 0.5, chest: 0.18, head: -0.2, armF: 0.55, elbF: 0.2, sword: 0.58, edge: 1, two: 1, twist: 0.7, pelv: -0.3, eye: 1, ...STRIKE_LEGS }, easeOutCubic],
        [18, { ...REST, ...STRIKE_LEGS }, easeInOut],
      ]);
    case 'slash2': // gyaku-kesa: the edge turned over, drawn up from the back hip with one hand
      return track(t, [
        [0, { lean: 0.38, chest: 0.12, armF: -0.2, elbF: 0.5, sword: 2.72, edge: -1, armB: 0.5, elbB: 0.6, twist: -0.9, eye: 1, ...STRIKE_LEGS }],
        [2, { lean: 0.42, chest: 0.14, armF: -0.38, elbF: 0.5, sword: 2.82, edge: -1, armB: 0.6, elbB: 0.6, twist: -1.15, eye: 1, ...STRIKE_LEGS }],
        [3, { lean: 0.36, chest: 0.08, armF: 0.6, elbF: 0.45, sword: 0.95, edge: -1, fore: 0.5, armB: 0.1, elbB: 0.5, twist: -0.1, eye: 1, legF: 0.6, kneeF: 0.85, legB: -0.58, kneeB: 0.32 }],
        [4, { lean: 0.22, chest: 0.02, armF: 1.45, elbF: 0.25, sword: -0.35, edge: -1, armB: -0.5, elbB: 0.45, twist: 0.8, eye: 1, legF: 0.55, kneeF: 0.8, legB: -0.55, kneeB: 0.35 }, easeOutCubic],
        [8, { lean: 0.04, chest: -0.06, head: -0.04, armF: 2.1, elbF: 0.3, sword: -1.15, edge: -1, armB: -0.7, elbB: 0.45, twist: 1.05, eye: 1, legF: 0.5, kneeF: 0.7, legB: -0.55, kneeB: 0.3 }, easeOutCubic],
        [18, { ...REST, legF: 0.5, kneeF: 0.7, legB: -0.45, kneeB: 0.4 }, easeInOut],
      ]);
    case 'slash3': // the heavy: both hands straight over the crown, all his weight behind it
      return track(t, [
        [0, { lean: -0.1, chest: -0.1, head: 0.05, armF: 2.85, elbF: 0.85, sword: -2.35, edge: 1, two: 1, legF: 0.3, kneeF: 1.0, legB: -0.25, kneeB: 0.95, twist: -0.3, eye: 1 }],
        [4, { lean: -0.18, chest: -0.15, head: 0.08, armF: 3.0, elbF: 0.95, sword: -2.62, edge: 1, two: 1, legF: 0.3, kneeF: 1.15, legB: -0.25, kneeB: 1.1, twist: -0.35, eye: 1 }],
        [6, { lean: 0.64, chest: 0.22, armF: 1.4, elbF: 0.05, sword: 0.2, edge: 1, two: 1, legF: 1.05, kneeF: 1.25, legB: -0.9, kneeB: 0.2, twist: 0.2, eye: 1, head: -0.3 }, easeOutCubic],
        [11, { lean: 0.74, chest: 0.3, armF: 0.5, elbF: 0.1, sword: 0.36, edge: 1, two: 1, legF: 1.05, kneeF: 1.3, legB: -0.9, kneeB: 0.25, twist: 0.3, eye: 1, head: -0.36 }, easeOutCubic],
        [16, { lean: 0.7, chest: 0.28, armF: 0.46, elbF: 0.15, sword: 0.36, edge: 1, two: 1, legF: 1.05, kneeF: 1.3, legB: -0.85, kneeB: 0.3, twist: 0.2, eye: 1, head: -0.34 }],
        [27, { ...REST, legF: 0.6, kneeF: 0.9, legB: -0.5, kneeB: 0.4 }, easeInOut],
      ]);
    case 'thrust': // high guard: both hands on the hilt at the cheek, elbow up, the blade one straight level line
      return track(t, [
        [0, { lean: 0.1, chest: 0.04, armF: 3.2, elbF: -0.9, sword: -0.6, edge: 1, two: 1, legF: 0.6, kneeF: 0.8, legB: -0.5, kneeB: 0.7, twist: -0.1, wing: 0.4, flat: 0.5, eye: 1 }],
        [5, { lean: 0.04, chest: 0.03, head: 0.02, armF: 3.8, elbF: -2.76, sword: 0, edge: 1, two: 1, legF: 0.95, kneeF: 0.45, legB: -0.1, kneeB: 0.95, twist: 1.1, pelv: 0.5, wing: 0.5, flat: 1, eye: 1 }, easeOutCubic],
        [6, { lean: 0.02, chest: 0.03, head: 0.03, armF: 3.83, elbF: -2.8, sword: 0, edge: 1, two: 1, legF: 0.97, kneeF: 0.45, legB: -0.08, kneeB: 1.0, twist: 1.05, pelv: 0.5, wing: 0.5, flat: 1, eye: 1 }],
        [8, { lean: 0.66, chest: 0.16, head: -0.36, armF: 1.5, elbF: 0.0, sword: 0.0, edge: 1, flat: 1, two: 0.4, armB: -0.9, elbB: 0.2, legF: 1.15, kneeF: 1.2, legB: -1.0, kneeB: 0.08, twist: 1.0, pelv: -0.4, eye: 1 }, easeOutCubic],
        [14, { lean: 0.7, chest: 0.18, head: -0.38, armF: 1.48, elbF: 0.0, sword: 0.0, edge: 1, flat: 1, two: 0, armB: -1.05, elbB: 0.2, legF: 1.15, kneeF: 1.25, legB: -1.0, kneeB: 0.1, twist: 1.1, pelv: -0.4, eye: 1 }],
        [28, { ...REST, legF: 0.6, kneeF: 0.85, legB: -0.5, kneeB: 0.4 }, easeInOut],
      ]);
    case 'sweep': // one hand, the blade level behind him, then round past the viewer and low across the shins
      return track(t, [
        [0, { lean: 0.34, chest: 0.06, head: -0.1, armF: -0.35, elbF: 0.35, sword: 2.95, edge: -1, armB: 0.5, elbB: 0.7, twist: -0.8, eye: 1 }],
        [2.6, { lean: 0.42, chest: 0.08, head: -0.14, armF: -0.62, elbF: 0.3, sword: 3.04, edge: -1, armB: 0.85, elbB: 0.7, twist: -1.15, eye: 1 }],
        [3.6, { lean: 0.44, chest: 0.08, head: -0.16, armF: 0.05, elbF: 0.3, sword: 1.6, edge: 0, fore: 0.82, armB: 0.2, elbB: 0.5, twist: -0.2, eye: 1 }],
        [4.6, { lean: 0.46, chest: 0.08, head: -0.18, armF: 0.7, elbF: 0.1, sword: 0.42, edge: 1, armB: -0.5, elbB: 0.4, twist: 0.7, eye: 1 }],
        [9, { lean: 0.42, chest: 0.06, head: -0.16, armF: 0.98, elbF: 0.18, sword: 0.26, edge: 1, armB: -0.8, elbB: 0.35, twist: 1.1, eye: 1 }, easeOutCubic],
        [12, { lean: 0.4, chest: 0.06, head: -0.14, armF: 0.95, elbF: 0.22, sword: 0.26, edge: 1, armB: -0.7, elbB: 0.4, twist: 1, eye: 1 }],
        [21, { ...REST, two: 0 }, easeInOut],
      ]);
    case 'up': // one hand, edge up, from the ground to the sky
      return track(t, [
        [0, { lean: 0.32, chest: 0.12, armF: -0.3, elbF: 0.45, sword: 2.72, edge: -1, eye: 1, legF: 0.6, kneeF: 1.2, legB: -0.3, kneeB: 1.0, twist: -0.9 }],
        [2, { lean: 0.38, chest: 0.14, armF: -0.42, elbF: 0.45, sword: 2.78, edge: -1, eye: 1, legF: 0.6, kneeF: 1.3, legB: -0.3, kneeB: 1.1, twist: -1.1 }],
        [2.5, { lean: 0.28, armF: 0.4, elbF: 0.5, sword: 1.3, edge: -1, fore: 0.7, armB: 0.0, eye: 1, legF: 0.5, kneeF: 0.95, legB: -0.3, kneeB: 0.8, twist: -0.4 }],
        [3, { lean: 0.12, armF: 1.2, elbF: 0.35, sword: 0.1, edge: -1, armB: -0.2, eye: 1, legF: 0.35, kneeF: 0.6, legB: -0.3, kneeB: 0.5, twist: 0.4 }],
        [4.5, { lean: -0.12, chest: -0.08, head: -0.3, armF: 2.75, elbF: 0.1, sword: -1.3, edge: -1, armB: -0.5, eye: 1, legF: 0.15, kneeF: 0.15, legB: -0.25, kneeB: 0.2, twist: 1 }, easeOutCubic],
        [8, { lean: -0.16, chest: -0.1, head: -0.3, armF: 2.95, elbF: 0.15, sword: -1.75, edge: -1, armB: -0.6, eye: 1, legF: 0.15, kneeF: 0.15, legB: -0.25, kneeB: 0.2, twist: 1 }, easeOutCubic],
        [19, { ...REST }, easeInOut],
      ]);
    case 'air':
      return track(t, [
        [0, { ...TUCK, lean: 0.0, armF: 2.5, elbF: 1.3, sword: -2.2, edge: 1, two: 1, twist: -0.7, eye: 1 }],
        [2, { ...TUCK, lean: -0.05, armF: 2.6, elbF: 1.4, sword: -2.42, edge: 1, two: 1, twist: -0.8, eye: 1 }],
        [4, { ...TUCK, lean: 0.45, armF: 1.35, elbF: 0.1, sword: 0.2, edge: 1, two: 1, twist: 0.6, eye: 1 }, easeOutCubic],
        [8, { ...TUCK, lean: 0.45, armF: 0.55, elbF: 0.15, sword: 0.9, edge: 1, two: 1, twist: 0.8, eye: 1 }, easeOutCubic],
        [14, { ...TUCK, lean: 0.3, armF: 0.25, elbF: 0.5, sword: 0.6, edge: 1, two: 1, eye: 1 }, easeInOut],
      ]);
    case 'pogo': // the point straight down, both hands on the hilt
      return track(t, [
        [0, { ground: false, legF: 1.0, kneeF: 1.5, legB: 0.45, kneeB: 1.4, armF: 1.0, elbF: 0.9, sword: 1.1, edge: -1, two: 1, lean: 0.12, eye: 1 }],
        [2, { ground: false, legF: 1.0, kneeF: 1.5, legB: 0.45, kneeB: 1.4, armF: 1.15, elbF: 0.95, sword: 1.35, edge: -1, two: 1, lean: 0.06, eye: 1 }],
        [4, { ground: false, legF: 0.75, kneeF: 1.2, legB: 0.2, kneeB: 1.05, armF: 0.2, elbF: 0.15, sword: 1.57, edge: -1, two: 1, lean: 0.42, head: 0.25, eye: 1 }, easeOutCubic],
        [8, { ground: false, legF: 0.75, kneeF: 1.2, legB: 0.2, kneeB: 1.05, armF: 0.12, elbF: 0.15, sword: 1.62, edge: -1, two: 1, lean: 0.42, head: 0.25, eye: 1 }],
        [16, { ...TUCK, lean: 0.3, armF: 0.3, elbF: 0.7, sword: 0.5, edge: 1, two: 1 }, easeInOut],
      ]);
  }
  return IDLE;
}
