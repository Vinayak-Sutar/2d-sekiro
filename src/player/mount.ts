import { easeInOut, easeOutCubic } from '../core/math';
import { Key, Pose, track } from './monkeyRig';

/**
 * The jump counter. He has jumped over a low marked blow and is coming down on the one who struck it. The fall is the
 * windup: he takes the shape of the blow in the air (`divePose`), and it lands when he does.
 *
 *   - heel:   on a man's shoulders. One leg straight down, all his weight on the heel.
 *   - stamp:  on something too solid for that. Both feet.
 *   - plunge: on a beast. The point goes in first; then he has to pull it out.
 *   - cut:    on a back that is bent low. The one that comes after the landing: he lands coiled and draws the blade across.
 *
 * Then the legs give, and throw him off again. The whole of it is short, so that it is one movement: down, and away.
 */
export type MountStyle = 'heel' | 'cut' | 'stamp' | 'plunge';
/** frames after his feet touch: the blow lands, he leaves */
export const MOUNTS: Record<MountStyle, { strike: number; off: number }> = {
  heel: { strike: 0, off: 8 },
  cut: { strike: 4, off: 11 },
  stamp: { strike: 0, off: 9 },
  plunge: { strike: 0, off: 13 },
};
const P = (p: Partial<Pose>): Partial<Pose> => ({ eye: 1, ...p });

/** and gives it back: thrown off both legs, the body long, before the somersault folds it */
const SPRING = P({ lean: 0.1, chest: -0.12, head: 0.12, legF: 0.35, kneeF: 0.25, footF: 0.9, legB: -0.3, kneeB: 0.06, footB: 1.1, armF: -0.5, elbF: 0.2, sword: 2.6, armB: 2.3, elbB: 0.4, twist: -0.6, pelv: 0.6 });
const DIVE: Record<MountStyle, Partial<Pose>> = {
  heel: P({ lean: -0.22, chest: 0.1, head: 0.02, legF: 0.3, kneeF: 0.06, footF: -0.25, legB: 1.55, kneeB: 2.25, footB: 0.5, armF: -1.75, elbF: 0.2, sword: 3.5, armB: 2.3, elbB: 0.35, twist: -0.7, pelv: 0.4 }),
  stamp: P({ lean: 0.24, chest: 0.24, head: -0.1, legF: 1.6, kneeF: 1.95, footF: -0.2, legB: 1.25, kneeB: 1.9, footB: -0.2, armF: -1.85, elbF: 0.2, sword: 3.5, armB: 2.55, elbB: 0.3, twist: -0.4, pelv: 0.3 }),
  plunge: P({ lean: 0.12, chest: -0.1, head: -0.32, legF: 0.95, kneeF: 1.45, footF: 0.4, legB: -0.25, kneeB: 1.2, footB: 0.7, armF: 2.55, elbF: 0.75, sword: 1.6, fore: 0.05, edge: -1, two: 1, twist: -0.1, pelv: 0.3 }),
  cut: P({ lean: 0.24, chest: 0.1, head: -0.3, legF: 0.9, kneeF: 0.95, footF: 0.1, legB: 0.0, kneeB: 0.95, footB: 0.5, armF: 2.35, elbF: 1.3, sword: -2.7, edge: 1, two: 1, twist: -0.9, pelv: 0.5 }),
};
const TRACKS: Record<MountStyle, Key[]> = {
  heel: [
    [0, P({ lean: 0.06, chest: 0.2, head: -0.2, legF: 0.36, kneeF: 0.3, footF: -0.1, legB: 1.15, kneeB: 2.2, armF: -1.8, elbF: 0.15, sword: 3.6, armB: 2.2, elbB: 0.25, twist: -0.4, pelv: 0.4 })],
    [4, P({ lean: 0.62, chest: 0.3, head: -0.56, legF: 1.35, kneeF: 1.95, legB: 0.5, kneeB: 1.95, armF: -1.3, elbF: 0.2, sword: 3.3, armB: 1.2, elbB: 0.2, twist: -0.6, pelv: 0.5 }), easeOutCubic],
    [8, SPRING, easeInOut],
  ],
  stamp: [
    [0, P({ lean: 0.2, chest: 0.2, head: -0.1, legF: 0.62, kneeF: 0.6, legB: 0.12, kneeB: 0.7, armF: -1.95, elbF: 0.12, sword: 3.7, armB: 2.6, elbB: 0.2, twist: -0.3, pelv: 0.3 })],
    [4, P({ lean: 0.64, chest: 0.32, head: -0.58, legF: 1.5, kneeF: 2.15, legB: 0.5, kneeB: 2.05, armF: -1.2, elbF: 0.2, sword: 3.2, armB: 1.3, elbB: 0.2, twist: -0.5, pelv: 0.4 }), easeOutCubic],
    [9, SPRING, easeInOut],
  ],
  plunge: [
    [0, P({ lean: 0.5, chest: 0.3, head: -0.2, legF: 1.05, kneeF: 1.55, legB: 0.05, kneeB: 1.4, armF: 0.35, elbF: 0.25, sword: 1.6, fore: 0.62, edge: -1, two: 1, twist: 0, pelv: 0.3 })],
    [4, P({ lean: 0.64, chest: 0.34, head: -0.26, legF: 1.22, kneeF: 1.9, legB: 0.15, kneeB: 1.75, armF: 0.3, elbF: 0.25, sword: 1.55, fore: 0.72, edge: -1, two: 1, twist: 0.05, pelv: 0.3 }), easeOutCubic],
    // the legs pull it out, not the arms
    [10, P({ lean: -0.12, chest: -0.1, head: 0.1, legF: 0.5, kneeF: 0.5, legB: -0.3, kneeB: 0.45, armF: 1.7, elbF: 0.8, sword: 0.6, fore: 0, edge: 1, two: 1, twist: -0.3, pelv: 0.4 }), easeInOut],
    [13, SPRING, easeOutCubic],
  ],
  cut: [
    [0, P({ lean: 0.3, chest: 0.12, head: -0.36, legF: 1.15, kneeF: 1.5, legB: 0.25, kneeB: 1.5, armF: 2.35, elbF: 1.35, sword: -2.75, edge: 1, two: 1, twist: -0.95, pelv: 0.5 })],
    [2, P({ lean: 0.42, chest: 0.16, head: -0.44, legF: 1.42, kneeF: 2.0, legB: 0.42, kneeB: 1.9, armF: 2.4, elbF: 1.35, sword: -2.85, edge: 1, two: 1, twist: -0.95, pelv: 0.5 }), easeOutCubic],
    [4, P({ lean: 0.72, chest: 0.3, head: -0.6, legF: 1.5, kneeF: 2.0, legB: 0.3, kneeB: 1.9, armF: 1.0, elbF: 0.15, sword: 0.5, edge: 1, two: 0, armB: -0.6, elbB: 0.5, twist: 0.3, pelv: 0.4 })],
    [8, P({ lean: 0.5, chest: 0.16, head: -0.4, legF: 1.2, kneeF: 1.6, legB: 0.2, kneeB: 1.5, armF: -0.5, elbF: 0.1, sword: 2.3, edge: 1, armB: 0.9, elbB: 0.4, twist: 0.7, pelv: 0.4 }), easeOutCubic],
    [11, SPRING, easeOutCubic],
  ],
};
export function mountPose(style: MountStyle, t: number): Pose { return { ...track(t, TRACKS[style]), ground: true }; }
/** in the air over him, the blow already in his body */
export function divePose(style: MountStyle): Pose { return { ...track(0, [[0, DIVE[style]]]), ground: false }; }
