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
  hipX: number;     // hips shifted over the feet (px, + = forward)
  twist: number;    // shoulders turned: + = near shoulder forward, - = chest open to the viewer
  pelv: number;     // hips turned: + = near hip forward
  roll: number;     // 1 = footF/footB are exact, 0 = feet near the ground are laid flat automatically
  yaw: number;      // 1 = caught mid-turn, facing the viewer; 0 = in profile
  fore: number;     // 1 = the blade points at the viewer (drawn short); 0 = side-on
  /**
   * Which way the cutting edge faces, as a wrist roll: +1 = down when the blade points forward, -1 = down when
   * it points back, 0 = turned edge-on to the viewer. Left out of a key pose, it is "edge down".
   */
  edge: number;
  two: number;      // 1 = the far hand holds the end of the hilt (solved from the blade); 0 = armB/elbB as written
  front: number;    // 1 = kneeling square to the viewer: one knee up, one down
  wing: number;     // 1 = the near elbow points out at the viewer, so the upper arm looks short
  flat: number;     // 1 = the blade is seen as a straight line (no curve), 0 = its real curve
}

/** Ready stance: side-on and low, the blade trailing behind, the free hand loose by the thigh. */
export const IDLE: Pose = {
  lean: 0.2, chest: 0.12, head: -0.14,
  armF: -0.5, elbF: 0.36, armB: 0.22, elbB: 0.5,
  legF: 0.78, kneeF: 0.78, legB: -0.2, kneeB: 0.6,
  footF: 0, footB: 0,
  sword: 2.74, rot: 0, lift: 0, bob: 0, eye: 0, ground: true, tailUp: 0,
  hipX: 0, twist: -0.5, pelv: 0.4, roll: 0, yaw: 0, fore: 0, edge: -1, two: 0, front: 0, wing: 0, flat: 0,
};

/** The sword at rest is held edge down, whichever way it points. Cuts that lead with the edge elsewhere say so. */
export const restEdge = (sword: number) => (Math.cos(sword) >= 0 ? 1 : -1);
const fill = (base: Pose, o: Partial<Pose>): Pose => {
  const p = { ...base, ...o };
  if (o.edge === undefined && o.sword !== undefined) p.edge = restEdge(o.sword);
  return p;
};
export const pose = (o: Partial<Pose>): Pose => fill(IDLE, o);

export const NUM_KEYS: (keyof Pose)[] = [
  'lean', 'chest', 'head', 'armF', 'elbF', 'armB', 'elbB', 'legF', 'kneeF', 'legB', 'kneeB',
  'footF', 'footB', 'sword', 'rot', 'lift', 'bob', 'tailUp', 'hipX', 'twist', 'pelv', 'roll', 'yaw', 'fore', 'edge', 'two', 'front', 'wing', 'flat',
];

/** Shortest-way angle lerp (the sword can cross ±PI). */
export function lerpAngle(a: number, b: number, t: number) {
  let d = b - a;
  d -= Math.PI * 2 * Math.round(d / (Math.PI * 2)); // (no loop: a bad value must not hang the game)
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
  if (t <= keys[0][0]) return fill(base, keys[0][1]);
  for (let i = 0; i < keys.length - 1; i++) {
    const [t0, p0] = keys[i], [t1, p1, ease] = keys[i + 1];
    if (t < t1) {
      const k = (t - t0) / (t1 - t0);
      return mixPose(fill(base, p0), fill(base, p1), ease ? ease(k) : k);
    }
  }
  return fill(base, keys[keys.length - 1][1]);
}

export interface Joints {
  hip: Vec; hpF: Vec; hpB: Vec; spine: Vec; chest: Vec; neck: Vec; head: Vec;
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
  /** how far the toes are laid flat on the ground while the heel is up (0 = in line with the foot) */
  tdF: number; tdB: number;
  sori: number; // how much of the blade's curve shows
  /** where the sword is: in the hand (default), in the hand but running in or out of the scabbard, or worn at the belt */
  blade?: 'hand' | 'slot' | 'belt';
  /** he is hanging on a wall, turned to it */
  wall?: boolean;
  /** both hands together in a sign of the fingers (see mudra.ts), and how brightly it glows */
  sign?: { id: 'palms' | 'lotus' | 'heat' | 'flame' | 'bowl' | 'knot' | 'ward' | 'vayu' | 'pipe'; glow: number; hot: number; rgb?: string; ang?: number; slide?: number };
}

/** Tall, lean hero proportions: more than half of him is leg, and the head is small (about 1 : 7.5). */
export const DIM = {
  THIGH: 10.3, SHIN: 10.7,
  FOOT: 3.0,    // ankle to the ball of the foot, which is what he turns on; the toes are beyond it
  ANKLE: 1.7,   // ankle above the sole
  SPINE_LOW: 5.2, SPINE_UP: 6.9, NECK: 1.5, HEAD_OFF: 3.5,
  UARM: 7.9, FARM: 7.4, BLADE: 29,
};
export const BLADE = DIM.BLADE;

const dn = (a: number): Vec => ({ x: Math.sin(a), y: Math.cos(a) });
const upv = (a: number): Vec => ({ x: Math.sin(a), y: -Math.cos(a) });
const fw = (a: number): Vec => ({ x: Math.cos(a), y: Math.sin(a) });

function footDir(shinAngle: number, pitch: number, ankleY: number, roll: number): Vec {
  // perpendicular to the shin, pointing forward, then pitched; planted flat when the ankle is near the ground
  const a = shinAngle;
  // an ankle only goes so far: up toward the shin, down into a point
  let bend = Math.max(lerp(-0.5, -0.95, roll), Math.min(lerp(0.7, 0.9, roll), pitch));
  // A foot carried high with the shin swung back behind (the heel kicked up in a run, the legs tucked in a jump)
  // hangs pointed, in line with the shin, the sole turned up: not stiffly at right angles, toes to the floor.
  const high = Math.max(0, Math.min(1, (-ankleY - 3) / 3)), back = Math.max(0, Math.min(1, (-a - 0.35) / 0.7));
  bend = lerp(bend, Math.max(bend, 0.72), high * back * back);
  const free = vrot({ x: Math.cos(a), y: -Math.sin(a) }, bend);
  // near the ground it lies flat, unless the heel is meant to be up: pushing off, the foot rolls on its ball
  const heel = pitch - a;
  const flat = Math.max(0, Math.min(1, 1 - (-ankleY - DIM.ANKLE) / 3.5)) * (1 - roll) * Math.max(0, Math.min(1, 1 - (heel - 0.25) / 0.35));
  const x = lerp(free.x, 1, flat), y = lerp(free.y, 0, flat);
  const l = Math.hypot(x, y) || 1;
  return { x: x / l, y: y / l };
}

/** How far each hip joint sits from the middle when the pelvis is turned fully (px). */
export const PELVIS = 1.5;
/** Hilt behind the sword hand (px): long enough for the second hand. */
const HILT = 6.4;

/**
 * Aim one leg so its ankle reaches (ax, ay), with the foot pitched `pitch` from flat (+ = heel up).
 * `full` is the hip height of straight legs. The knee always bends forward.
 * `soft`: the leg never quite locks. Close to straight, a hair's breadth at the hip swings the knee a long way,
 * so the last pixel of reach is eased into (the foot gives up a fraction of a pixel for it).
 */
export function legIK(p: Pose, near: boolean, ax: number, ay: number, pitch: number, full: number, soft = false) {
  const { THIGH, SHIN } = DIM;
  const hx = p.hipX + PELVIS * p.pelv * (near ? 1 : -1), hy = -full - p.lift;
  const dx = ax - hx, dy = ay - hy;
  let want = Math.hypot(dx, dy);
  const room = 1, knee = THIGH + SHIN - 0.04 - room;
  if (soft && want > knee) want = knee + room * (1 - Math.exp(-(want - knee) / room));
  const d = Math.max(Math.abs(THIGH - SHIN) + 0.5, Math.min(THIGH + SHIN - 0.04, want));
  const a = Math.acos(Math.max(-1, Math.min(1, (THIGH * THIGH + d * d - SHIN * SHIN) / (2 * THIGH * d))));
  const k = Math.PI - Math.acos(Math.max(-1, Math.min(1, (THIGH * THIGH + SHIN * SHIN - d * d) / (2 * THIGH * SHIN))));
  const leg = Math.atan2(dx, dy) + a;
  if (near) { p.legF = leg; p.kneeF = k; p.footF = pitch + leg - k; } else { p.legB = leg; p.kneeB = k; p.footB = pitch + leg - k; }
}

/** The same pose with its hip height written out (`lift`) instead of "stand on the lowest foot", so it can be blended. */
export function bake(p: Pose): Pose {
  if (!p.ground) return p.bob === 0 ? p : { ...p, lift: p.lift - p.bob, bob: 0 };
  const { THIGH, SHIN, ANKLE } = DIM;
  const y = (leg: number, knee: number) => -(THIGH + SHIN) - ANKLE - p.lift + Math.cos(leg) * THIGH + Math.cos(leg - knee) * SHIN;
  const off = p.bob - Math.max(y(p.legF, p.kneeF), y(p.legB, p.kneeB)) - ANKLE;
  const out = { ...p, ground: false, bob: 0, lift: p.lift - off };
  // A pose is written with one foot on the ground. The other must not hang in the air: unless that leg is
  // kneeling (its knee is near the floor) or clearly raised in front, it stands too, heel up if it is behind.
  // Should it not reach, the hips sink until it does.
  const full = THIGH + SHIN + ANKLE, hipY = -full - out.lift;
  const plant: { near: boolean; x: number; ay: number; heel: number }[] = [];
  for (const near of [true, false]) {
    const leg = near ? p.legF : p.legB, knee = near ? p.kneeF : p.kneeB, h = -(y(leg, knee) + off + ANKLE);
    if (hipY + Math.cos(leg) * THIGH > -5 || h > (leg < 0.2 ? 13 : 8)) continue;
    const hx = p.hipX + PELVIS * p.pelv * (near ? 1 : -1), behind = Math.sin(leg) * THIGH + Math.sin(leg - knee) * SHIN;
    const heel = behind < 0 ? Math.min(h, 1.8) : 0;
    plant.push({ near, x: hx + Math.max(-15, behind), ay: -ANKLE - heel, heel });
  }
  if (plant.length === 2) {
    let sink = 0;
    for (const q of plant) {
      const dx = q.x - p.hipX - PELVIS * p.pelv * (q.near ? 1 : -1), L = THIGH + SHIN - 0.15;
      sink = Math.max(sink, q.ay - hipY - Math.sqrt(Math.max(1, L * L - dx * dx)));
    }
    out.lift -= sink;
  }
  if (plant.length === 2) for (const q of plant) legIK(out, q.near, q.x, q.ay, 0.22 * q.heel, full);
  return out;
}

export function solve(p: Pose): Joints {
  const { THIGH, SHIN, FOOT, ANKLE } = DIM;
  const hip0: Vec = { x: p.hipX, y: -(THIGH + SHIN) - ANKLE - p.lift };
  const hip0F: Vec = { x: hip0.x + PELVIS * p.pelv, y: hip0.y }, hip0B: Vec = { x: hip0.x - PELVIS * p.pelv, y: hip0.y };
  const shinF = p.legF - p.kneeF, shinB = p.legB - p.kneeB;
  let knF = vadd(hip0F, vmul(dn(p.legF), THIGH));
  let anF = vadd(knF, vmul(dn(shinF), SHIN));
  let knB = vadd(hip0B, vmul(dn(p.legB), THIGH));
  let anB = vadd(knB, vmul(dn(shinB), SHIN));
  let off = p.bob;
  if (p.ground) off += -Math.max(anF.y, anB.y) - ANKLE;
  const sh = (q: Vec): Vec => ({ x: q.x, y: q.y + off });
  const hip = sh(hip0), hpF = sh(hip0F), hpB = sh(hip0B);
  knF = sh(knF); anF = sh(anF); knB = sh(knB); anB = sh(anB);
  let toeF = vadd(anF, vmul(footDir(shinF, p.footF, anF.y, p.roll), FOOT));
  let toeB = vadd(anB, vmul(footDir(shinB, p.footB, anB.y, p.roll), FOOT));
  if (p.front > 0) {
    // kneeling square to the viewer: one knee up over its foot, the other down, its shin folded away behind
    const k = p.front, mix = (u: Vec, x: number, y: number): Vec => ({ x: lerp(u.x, x, k), y: lerp(u.y, y, k) });
    const up = (a: Vec, n: Vec, t: Vec) => [mix(n, a.x + 0.5, -11.2), a, mix(t, a.x + 1.5, -0.5)];
    const down = (a: Vec, n: Vec, t: Vec) => [mix(n, a.x + 2.6, -2.5), mix(a, a.x - 0.6, -2.7), mix(t, a.x - 2.6, -0.9)];
    // on the way down neither foot may hang in the air: the leg reaches for the floor as the hips sink
    const reach = (a: Vec, n: Vec, t: Vec) => {
      const h = Math.max(0, -ANKLE - a.y) * Math.min(1, k * 6);
      return [{ x: n.x, y: n.y + h * 0.5 }, { x: a.x, y: a.y + h }, { x: t.x, y: Math.min(-0.5, t.y + h) }];
    };
    [knF, anF, toeF] = reach(anF, knF, toeF); [knB, anB, toeB] = reach(anB, knB, toeB);
    if (anF.x < anB.x) { [knF, anF, toeF] = down(anF, knF, toeF); [knB, anB, toeB] = up(anB, knB, toeB); }
    else { [knF, anF, toeF] = up(anF, knF, toeF); [knB, anB, toeB] = down(anB, knB, toeB); }
  }

  // heel up, ball down: the toes stay behind on the ground and the foot folds at their root
  const toesDown = (an: Vec, toe: Vec) => {
    const h = -(toe.y + ANKLE * ((toe.x - an.x) / FOOT));
    return Math.max(0, Math.min(1, p.roll)) * Math.max(0, Math.min(1, 1 - h / 1.5));
  };
  const uLow = upv(p.lean), uUp = upv(p.lean + p.chest);
  const fLow = fw(p.lean), fUp = fw(p.lean + p.chest);
  const spine = vadd(hip, vmul(uLow, DIM.SPINE_LOW));
  const chest = vadd(spine, vmul(uUp, DIM.SPINE_UP));
  const neck = vadd(chest, vmul(uUp, DIM.NECK));
  const headRot = (p.lean + p.chest) * 0.55 + p.head;
  const head = vadd(vadd(neck, vmul(upv(headRot), DIM.HEAD_OFF)), vmul(fUp, 0.9 * (1 - p.yaw)));

  // the shoulder line turns about the spine; mid-turn it opens to its full width
  const tw = p.twist * (1 - p.yaw) - 1.7 * p.yaw;
  const shF = vadd(vadd(chest, vmul(fUp, -0.1 + 2.1 * tw)), vmul(uUp, -0.7));
  const shB = vadd(vadd(chest, vmul(fUp, -0.1 - 2.1 * tw)), vmul(uUp, -0.4));
  const elF = vadd(shF, vmul(dn(p.armF), DIM.UARM * (1 - 0.45 * p.wing)));
  const haF = vadd(elF, vmul(dn(p.armF + p.elbF), DIM.FARM));
  const elB0 = vadd(shB, vmul(dn(p.armB), DIM.UARM));
  const haB0 = vadd(elB0, vmul(dn(p.armB + p.elbB), DIM.FARM));

  const sd = { x: Math.cos(p.sword), y: Math.sin(p.sword) };
  // the sword hand sits right under the guard; a blade pointing at the viewer looks short, hilt and all
  const seen = 1 - 0.9 * Math.max(0, Math.min(1, p.fore));
  const swordBase = vadd(haF, vmul(sd, 1.7 * seen));
  const swordTip = vadd(haF, vmul(sd, (DIM.BLADE + 1.7) * seen));
  const pommel = vadd(haF, vmul(sd, -HILT * seen));
  // two-handed grip: the far hand closes on the end of the hilt, and its elbow follows
  let elB = elB0, haB = haB0;
  if (p.two > 0) {
    const want = vadd(haF, vmul(sd, -4.5 * seen)), d = vsub(want, shB);
    const l = Math.max(3, Math.min(DIM.UARM + DIM.FARM - 0.05, Math.hypot(d.x, d.y)));
    const aim = Math.atan2(d.x, d.y);
    const al = Math.acos(Math.max(-1, Math.min(1, (DIM.UARM ** 2 + l * l - DIM.FARM ** 2) / (2 * DIM.UARM * l))));
    const el = vadd(shB, vmul(dn(aim - al), DIM.UARM));
    const reach = vadd(shB, vmul(dn(aim), l));
    const k = Math.min(1, p.two);
    elB = { x: lerp(elB0.x, el.x, k), y: lerp(elB0.y, el.y, k) };
    haB = { x: lerp(haB0.x, reach.x, k), y: lerp(haB0.y, reach.y, k) };
  }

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
    hip, hpF, hpB, spine, chest, neck, head, headRot, fLow, fUp, uLow, uUp,
    shF, elF, haF, shB, elB, haB, knF, anF, toeF, knB, anB, toeB,
    swordBase, swordTip, pommel, tailBase, capeTop, capeLow, tieBase, sashBase, knot,
    ftF: anF, ftB: anB, scarfBase: capeTop, rot: p.rot, sori: 1 - p.flat,
    tdF: toesDown(anF, toeF), tdB: toesDown(anB, toeB),
  };
  if (p.rot !== 0) {
    const pivot = vadd(hip, vmul(uLow, 5));
    for (const k of Object.keys(j) as (keyof Joints)[]) {
      const v = j[k];
      if (typeof v === 'object' && k !== 'sign' && k !== 'fLow' && k !== 'fUp' && k !== 'uLow' && k !== 'uUp') (j[k] as Vec) = vadd(pivot, vrot(vsub(v as Vec, pivot), p.rot));
    }
    j.fLow = vrot(fLow, p.rot); j.fUp = vrot(fUp, p.rot); j.uLow = vrot(uLow, p.rot); j.uUp = vrot(uUp, p.rot);
    j.headRot += p.rot;
  }
  return j;
}

/** In-between of two solved skeletons (drawing only). */
export function lerpJoints(a: Joints, b: Joints, t: number): Joints {
  const out = { ...b };
  for (const k of Object.keys(b) as (keyof Joints)[]) {
    const p = a[k], q = b[k];
    if (typeof q === 'number') (out[k] as number) = lerp(p as number, q, t);
    else if (typeof q === 'object' && k !== 'sign') (out[k] as Vec) = { x: lerp((p as Vec).x, (q as Vec).x, t), y: lerp((p as Vec).y, (q as Vec).y, t) };
  }
  return out;
}
