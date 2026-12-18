import { Vec, lerp, vadd, vmul, vrot, vsub } from '../core/math';

/**
 * Sen's skeleton. Local space: feet at (0,0), facing right, y down. Units are world pixels.
 *
 * Angles (facing right):
 *  - legs/arms use "from straight down": 0 = hanging down, + = swung forward.
 *  - knee/elbow are relative bends (+knee folds the shin back, +elbow lifts the forearm forward).
 *  - lean is the lower-spine tilt from vertical (+ = forward); chest bends the upper spine on top of it.
 *  - head is relative tilt. sword is absolute: 0 = pointing forward, -PI/2 = straight up.
 *  - footF/footB pitch the feet (+ = toes down). Feet near the ground are planted flat automatically.
 */
export interface Pose {
  lean: number; chest: number; head: number;
  armF: number; elbF: number; armB: number; elbB: number;
  legF: number; kneeF: number; legB: number; kneeB: number;
  footF: number; footB: number;
  sword: number;
  rot: number;      // whole-body rotation (spins, falls)
  lift: number;     // extra hip lift before ground planting (px)
  bob: number;      // whole-body offset after planting (px, - = up): run flight phase, breathing
  eye: number;      // 0 open, 1 fierce, 2 closed, 3 hurt
  ground: boolean;  // plant the lowest foot on y=0
  tailUp: number;   // 0 streaming back .. 1 curled high
}

/** Ready stance: side-on and coiled, the blade trailing low behind, the free hand open in front. */
export const IDLE: Pose = {
  lean: 0.14, chest: 0.12, head: -0.12,
  armF: 0.15, elbF: 0.45, armB: 0.55, elbB: 1.45,
  legF: 0.5, kneeF: 0.8, legB: -0.42, kneeB: 0.55,
  footF: 0, footB: 0,
  sword: 2.55, rot: 0, lift: 0, bob: 0, eye: 0, ground: true, tailUp: 0,
};

export const pose = (o: Partial<Pose>): Pose => ({ ...IDLE, ...o });

export const NUM_KEYS: (keyof Pose)[] = [
  'lean', 'chest', 'head', 'armF', 'elbF', 'armB', 'elbB', 'legF', 'kneeF', 'legB', 'kneeB',
  'footF', 'footB', 'sword', 'rot', 'lift', 'bob', 'tailUp',
];

/** Shortest-way angle lerp (the sword can cross ±PI). */
export function lerpAngle(a: number, b: number, t: number) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

export function mixPose(a: Pose, b: Pose, t: number): Pose {
  const out = { ...a } as Pose;
  for (const k of NUM_KEYS) (out[k] as number) = k === 'sword' ? lerpAngle(a.sword, b.sword, t) : lerp(a[k] as number, b[k] as number, t);
  out.eye = t < 0.5 ? a.eye : b.eye;
  out.ground = t < 0.5 ? a.ground : b.ground;
  return out;
}

export type Key = [frame: number, pose: Partial<Pose>, ease?: (t: number) => number];

/** Evaluate a keyframe track at time t (frames). Keys are partial poses on top of `base`. */
export function track(t: number, keys: Key[], base: Pose = IDLE): Pose {
  if (t <= keys[0][0]) return { ...base, ...keys[0][1] };
  for (let i = 0; i < keys.length - 1; i++) {
    const [t0, p0] = keys[i], [t1, p1, ease] = keys[i + 1];
    if (t < t1) {
      const k = (t - t0) / (t1 - t0);
      return mixPose({ ...base, ...p0 }, { ...base, ...p1 }, ease ? ease(k) : k);
    }
  }
  return { ...base, ...keys[keys.length - 1][1] };
}

export interface Joints {
  hip: Vec; spine: Vec; chest: Vec; neck: Vec; head: Vec;
  /** head frame: rotation of the head (radians) */
  headRot: number;
  /** torso frames: forward unit vectors of the lower and upper spine */
  fLow: Vec; fUp: Vec; uLow: Vec; uUp: Vec;
  shF: Vec; elF: Vec; haF: Vec; shB: Vec; elB: Vec; haB: Vec;
  knF: Vec; anF: Vec; toeF: Vec; knB: Vec; anB: Vec; toeB: Vec;
  swordBase: Vec; swordTip: Vec; pommel: Vec;
  tailBase: Vec; capeTop: Vec; capeLow: Vec; tieBase: Vec; sashBase: Vec; knot: Vec;
  /** convenience aliases kept for older callers */
  ftF: Vec; ftB: Vec; scarfBase: Vec;
  rot: number;
}

/** Human shinobi proportions: long legs, a compact torso and a small head (about 1 : 6.5). */
export const DIM = {
  THIGH: 9.0, SHIN: 9.2, FOOT: 4.3, ANKLE: 1.1,
  SPINE_LOW: 4.8, SPINE_UP: 6.4, NECK: 1.7, HEAD_OFF: 3.9,
  UARM: 7.4, FARM: 7.0, BLADE: 27,
};
export const BLADE = DIM.BLADE;

const dn = (a: number): Vec => ({ x: Math.sin(a), y: Math.cos(a) });
const upv = (a: number): Vec => ({ x: Math.sin(a), y: -Math.cos(a) });
const fw = (a: number): Vec => ({ x: Math.cos(a), y: Math.sin(a) });

function footDir(shinAngle: number, pitch: number, ankleY: number): Vec {
  // perpendicular to the shin, pointing forward, then pitched; planted flat when the ankle is near the ground
  const a = shinAngle;
  const free = vrot({ x: Math.cos(a), y: -Math.sin(a) }, pitch);
  const flat = Math.max(0, Math.min(1, 1 - (-ankleY - DIM.ANKLE) / 3.5));
  const x = lerp(free.x, 1, flat), y = lerp(free.y, 0, flat);
  const l = Math.hypot(x, y) || 1;
  return { x: x / l, y: y / l };
}

export function solve(p: Pose): Joints {
  const { THIGH, SHIN, FOOT, ANKLE } = DIM;
  const hip0: Vec = { x: 0, y: -(THIGH + SHIN) - ANKLE - p.lift };
  const shinF = p.legF - p.kneeF, shinB = p.legB - p.kneeB;
  let knF = vadd(hip0, vmul(dn(p.legF), THIGH));
  let anF = vadd(knF, vmul(dn(shinF), SHIN));
  let knB = vadd(hip0, vmul(dn(p.legB), THIGH));
  let anB = vadd(knB, vmul(dn(shinB), SHIN));
  let off = p.bob;
  if (p.ground) off += -Math.max(anF.y, anB.y) - ANKLE;
  const sh = (q: Vec): Vec => ({ x: q.x, y: q.y + off });
  const hip = sh(hip0);
  knF = sh(knF); anF = sh(anF); knB = sh(knB); anB = sh(anB);
  const toeF = vadd(anF, vmul(footDir(shinF, p.footF, anF.y), FOOT));
  const toeB = vadd(anB, vmul(footDir(shinB, p.footB, anB.y), FOOT));

  const uLow = upv(p.lean), uUp = upv(p.lean + p.chest);
  const fLow = fw(p.lean), fUp = fw(p.lean + p.chest);
  const spine = vadd(hip, vmul(uLow, DIM.SPINE_LOW));
  const chest = vadd(spine, vmul(uUp, DIM.SPINE_UP));
  const neck = vadd(chest, vmul(uUp, DIM.NECK));
  const headRot = (p.lean + p.chest) * 0.55 + p.head;
  const head = vadd(vadd(neck, vmul(upv(headRot), DIM.HEAD_OFF)), vmul(fUp, 0.9));

  const shF = vadd(vadd(chest, vmul(fUp, 0.4)), vmul(uUp, -0.6));
  const shB = vadd(vadd(chest, vmul(fUp, -1.2)), vmul(uUp, -0.4));
  const elF = vadd(shF, vmul(dn(p.armF), DIM.UARM));
  const haF = vadd(elF, vmul(dn(p.armF + p.elbF), DIM.FARM));
  const elB = vadd(shB, vmul(dn(p.armB), DIM.UARM));
  const haB = vadd(elB, vmul(dn(p.armB + p.elbB), DIM.FARM));

  const sd = { x: Math.cos(p.sword), y: Math.sin(p.sword) };
  const swordBase = vadd(haF, vmul(sd, 2.4));
  const swordTip = vadd(haF, vmul(sd, DIM.BLADE + 2.4));
  const pommel = vadd(haF, vmul(sd, -3.8));

  const tailBase = vadd(vadd(hip, vmul(fLow, -3.6)), vmul(uLow, 0.6));
  // cape hangs from across the shoulders: inner edge on the shoulder hump, outer edge just behind it
  // the scarf's long end hangs from the back of the neck wrap
  const capeTop = vadd(vadd(neck, vmul(fUp, -1.4)), vmul(uUp, -0.4));
  const capeLow = vadd(vadd(neck, vmul(fUp, -2.6)), vmul(uUp, -1.6));
  const sashBase = vadd(vadd(hip, vmul(fLow, -3.2)), vmul(uLow, 2.6));
  const hr = headRot;
  const tieBase = vadd(head, vrot({ x: -4.4, y: -1.6 }, hr)); // hood tails
  const knot = vadd(head, vrot({ x: -2.0, y: -4.2 }, hr));

  const j: Joints = {
    hip, spine, chest, neck, head, headRot, fLow, fUp, uLow, uUp,
    shF, elF, haF, shB, elB, haB, knF, anF, toeF, knB, anB, toeB,
    swordBase, swordTip, pommel, tailBase, capeTop, capeLow, tieBase, sashBase, knot,
    ftF: anF, ftB: anB, scarfBase: capeTop, rot: p.rot,
  };
  if (p.rot !== 0) {
    const pivot = vadd(hip, vmul(uLow, 5));
    for (const k of Object.keys(j) as (keyof Joints)[]) {
      const v = j[k];
      if (typeof v === 'object' && k !== 'fLow' && k !== 'fUp' && k !== 'uLow' && k !== 'uUp') (j[k] as Vec) = vadd(pivot, vrot(vsub(v, pivot), p.rot));
    }
    j.fLow = vrot(fLow, p.rot); j.fUp = vrot(fUp, p.rot); j.uLow = vrot(uLow, p.rot); j.uUp = vrot(uUp, p.rot);
    j.headRot += p.rot;
  }
  return j;
}
