import { clamp, lerp } from '../core/math';
import { DIM, Pose, legIK, mixPose, pose } from '../character/skeleton';

/**
 * Blows drawn as key poses, and the one promise every foe built on them keeps: the front foot lifts, and the
 * blow lands exactly STEP frames later. The blade says what is coming, the foot says when.
 */
export const STEP = 20;
/** The foot comes down this long before the blade does. */
export const STAMP = 5;

const FULL = DIM.THIGH + DIM.SHIN + DIM.ANKLE;

/** A key drawing: the upper body as a pose, the hips and both feet as places (front foot, back foot). */
export interface Key {
  t: number;
  p: Partial<Pose>;
  hip: number; hx?: number;
  f: [x: number, up: number]; b: [x: number, up: number];
  ease?: (t: number) => number;
}
export interface Blow {
  /** the frame the blade lands; the front foot lifts STEP frames earlier */
  hit: number;
  /** frame from which the next blow of a string may begin */
  next: number;
  /** frame he is back on guard: until then he is open */
  end: number;
  dmg: number;
  box: { ox: number; oy: number; w: number; h: number };
  heavy?: boolean;
  /** the mark the blade leaves in the air: from and to, 0 = ahead, -PI/2 = up (none for a thrust) */
  arc?: [number, number];
  keys: Key[];
}

/** Blinded by smoke: the free arm before his eyes, and a cough that bends him over. */
export function choke(p: Pose, clock: number, k = 1) {
  const c = clock % 84, fit = c > 36 && c < 62 ? Math.abs(Math.sin((c - 36) * 0.36)) * (1 - (c - 36) / 26) : 0;
  p.armB = lerp(p.armB, 2.1, k); p.elbB = lerp(p.elbB, 1.75, k); p.two = 0;
  p.head += (0.22 + 0.16 * fit) * k; p.chest += (0.1 + 0.16 * fit) * k; p.lean += 0.06 * k;
}

/** The drawing between two keys, its feet put exactly where the keys say. `lead`: is the near foot in front? */
export function drawing(keys: Key[], t: number, lead: boolean): Pose {
  let a = keys[0], b = keys[0], k = 0;
  if (t >= keys[keys.length - 1].t) a = b = keys[keys.length - 1];
  else for (let i = 0; i < keys.length - 1; i++) {
    if (t >= keys[i].t && t < keys[i + 1].t) { a = keys[i]; b = keys[i + 1]; k = (t - a.t) / (b.t - a.t); if (b.ease) k = b.ease(k); break; }
  }
  const p = mixPose(pose(a.p), pose(b.p), k);
  const hip = lerp(a.hip, b.hip, k);
  p.lift = hip + 1.3 * clamp((hip - 12) / 3, 0, 1) - FULL; // (a little taller on his legs, except when he is brought to his knees)
  p.hipX = lerp(a.hx ?? 0, b.hx ?? 0, k);
  p.ground = false; p.roll = 1; p.bob = 0;
  p.pelv = lead ? 0.5 : -0.5;
  const foot = (near: boolean, u: [number, number], v: [number, number]) => {
    const up = lerp(u[1], v[1], k);
    legIK(p, near, lerp(u[0], v[0], k), -DIM.ANKLE - up, up * 0.05, FULL);
  };
  foot(lead, a.f, b.f);
  foot(!lead, a.b, b.b);
  return p;
}
