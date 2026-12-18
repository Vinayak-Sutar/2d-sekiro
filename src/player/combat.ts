import type { HitKind } from '../combat/hitbox';
import { easeInOut, easeOutCubic } from '../core/math';
import { IDLE, Pose, track } from './monkeyRig';

/** Frame data for Sen's sword attacks. Hitbox is relative to the feet centre, facing right. */
export interface AttackDef {
  name: 'slash1' | 'slash2' | 'slash3' | 'up' | 'air' | 'pogo';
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
  // the down-strike stays quick: it is a movement tool as much as an attack
  pogo: { name: 'pogo', startup: 3, active: 9, recovery: 10, damage: 12, box: { ox: -21, oy: -8, w: 42, h: 54 }, kbx: 0, kby: 220, hitstop: 4, shake: 0.1, kind: 'pogo', ground: false, lunge: 0, heavy: false },
};

/** The frame timeline the poses below were hand-keyed on. Live frame data is remapped onto it. */
const KEYED: Record<AttackDef['name'], [number, number, number]> = {
  slash1: [3, 4, 11], slash2: [3, 4, 11], slash3: [5, 5, 17], up: [3, 4, 12], air: [3, 4, 10], pogo: [2, 5, 10],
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
const TUCK: Partial<Pose> = { ground: false, legF: 1.1, kneeF: 1.8, legB: 0.55, kneeB: 1.7 };
const REST: Partial<Pose> = { lean: 0.2, armF: 0.7, elbF: 0.9, sword: 0.6, armB: -0.2, elbB: 0.5, eye: 1 };

/** Hand-keyed attack animation. t is in frames since the attack began. */
export function attackPose(name: AttackDef['name'], t0: number, def: AttackDef = ATTACKS[name]): Pose {
  const t = keyedTime(def, t0);
  switch (name) {
    case 'slash1':
      return track(t, [
        [0, { lean: -0.05, armF: -2.3, elbF: 0.5, sword: -2.5, legF: 0.45, kneeF: 0.6, legB: -0.35, kneeB: 0.35, armB: 0.6, elbB: 0.8, eye: 1 }],
        [2, { lean: -0.1, armF: -2.45, elbF: 0.5, sword: -2.65, legF: 0.45, kneeF: 0.6, legB: -0.35, kneeB: 0.35, armB: 0.6, elbB: 0.8, eye: 1 }],
        [4, { lean: 0.5, armF: 1.45, elbF: 0.05, sword: 0.35, armB: -0.9, elbB: 0.3, eye: 1, ...STRIKE_LEGS }, easeOutCubic],
        [8, { lean: 0.42, armF: 2.0, elbF: 0.1, sword: 1.15, armB: -1.0, elbB: 0.3, eye: 1, ...STRIKE_LEGS }, easeOutCubic],
        [18, { ...REST, ...STRIKE_LEGS }, easeInOut],
      ]);
    case 'slash2':
      return track(t, [
        [0, { lean: 0.35, armF: 2.3, elbF: 0.9, sword: 1.9, eye: 1, ...STRIKE_LEGS }],
        [2, { lean: 0.4, armF: 2.4, elbF: 0.9, sword: 2.05, eye: 1, ...STRIKE_LEGS }],
        [4, { lean: 0.25, armF: 0.9, elbF: 0.9, sword: -0.9, armB: 0.8, elbB: 0.4, eye: 1, legF: 0.55, kneeF: 0.8, legB: -0.55, kneeB: 0.35 }, easeOutCubic],
        [8, { lean: 0.15, armF: 1.3, elbF: 1.2, sword: -1.7, armB: 0.9, elbB: 0.4, eye: 1, legF: 0.55, kneeF: 0.8, legB: -0.55, kneeB: 0.35 }, easeOutCubic],
        [18, { ...REST, legF: 0.45, kneeF: 0.7, legB: -0.45, kneeB: 0.4 }, easeInOut],
      ]);
    case 'slash3':
      return track(t, [
        [0, { lean: -0.3, armF: -2.8, elbF: 0.3, sword: -3.0, legF: 0.2, kneeF: 1.0, legB: -0.2, kneeB: 1.0, armB: -2.4, elbB: 0.2, eye: 1, tailUp: 1 }],
        [4, { lean: -0.35, armF: -2.9, elbF: 0.3, sword: -3.1, legF: 0.2, kneeF: 1.1, legB: -0.2, kneeB: 1.1, armB: -2.5, elbB: 0.2, eye: 1, tailUp: 1 }],
        [6, { lean: 0.75, armF: 1.7, elbF: 0.0, sword: 0.6, legF: 0.95, kneeF: 1.2, legB: -0.85, kneeB: 0.2, armB: -1.2, elbB: 0.2, eye: 1, head: -0.3 }, easeOutCubic],
        [11, { lean: 0.68, armF: 2.3, elbF: 0.05, sword: 1.45, legF: 0.95, kneeF: 1.2, legB: -0.85, kneeB: 0.2, armB: -1.3, elbB: 0.2, eye: 1, head: -0.3 }, easeOutCubic],
        [27, { ...REST, legF: 0.6, kneeF: 0.9, legB: -0.5, kneeB: 0.4 }, easeInOut],
      ]);
    case 'up':
      return track(t, [
        [0, { lean: 0.25, armF: 2.2, elbF: 0.4, sword: 1.2, eye: 1, legF: 0.4, kneeF: 0.9, legB: -0.3, kneeB: 0.8 }],
        [2, { lean: 0.3, armF: 2.3, elbF: 0.4, sword: 1.35, eye: 1, legF: 0.4, kneeF: 1.0, legB: -0.3, kneeB: 0.9 }],
        [4, { lean: -0.15, head: -0.45, armF: 3.0, elbF: 0.1, sword: -1.45, armB: -0.5, eye: 1, legF: 0.15, kneeF: 0.2, legB: -0.25, kneeB: 0.3 }, easeOutCubic],
        [8, { lean: -0.2, head: -0.4, armF: 3.3, elbF: 0.1, sword: -2.1, armB: -0.6, eye: 1, legF: 0.15, kneeF: 0.2, legB: -0.25, kneeB: 0.3 }, easeOutCubic],
        [19, { ...REST }, easeInOut],
      ]);
    case 'air':
      return track(t, [
        [0, { ...TUCK, lean: 0.0, armF: -2.3, elbF: 0.5, sword: -2.5, armB: 0.6, eye: 1 }],
        [2, { ...TUCK, lean: -0.05, armF: -2.45, elbF: 0.5, sword: -2.65, armB: 0.6, eye: 1 }],
        [4, { ...TUCK, lean: 0.45, armF: 1.45, elbF: 0.05, sword: 0.35, armB: -1.0, eye: 1 }, easeOutCubic],
        [8, { ...TUCK, lean: 0.4, armF: 2.0, elbF: 0.1, sword: 1.2, armB: -1.1, eye: 1 }, easeOutCubic],
        [14, { ...TUCK, lean: 0.3, armF: 1.2, elbF: 0.6, sword: 0.8, eye: 1 }, easeInOut],
      ]);
    case 'pogo':
      return track(t, [
        [0, { ground: false, legF: 1.2, kneeF: 2.0, legB: 0.8, kneeB: 2.0, armF: -2.6, elbF: 0.2, sword: -1.6, lean: 0.15, eye: 1 }],
        [2, { ground: false, legF: 1.2, kneeF: 2.0, legB: 0.8, kneeB: 2.0, armF: -2.7, elbF: 0.2, sword: -1.8, lean: 0.1, eye: 1 }],
        [4, { ground: false, legF: 0.9, kneeF: 1.6, legB: 0.4, kneeB: 1.4, armF: 0.2, elbF: 0.0, sword: 1.57, lean: 0.45, head: 0.3, eye: 1 }, easeOutCubic],
        [8, { ground: false, legF: 0.9, kneeF: 1.6, legB: 0.4, kneeB: 1.4, armF: 0.1, elbF: 0.0, sword: 1.65, lean: 0.45, head: 0.3, eye: 1 }],
        [16, { ...TUCK, lean: 0.3, armF: 0.6, elbF: 1.0, sword: 0.2 }, easeInOut],
      ]);
  }
  return IDLE;
}
