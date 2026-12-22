import { clamp, lerp } from '../core/math';
import { DIM, IDLE, Joints, PELVIS, Pose, legIK } from './skeleton';

/**
 * Sen's ground movement: idle, walk, run, sneak, starts, stops and turns.
 *
 * The feet lead and the body follows. A foot that is down is locked to one spot in the world until it
 * lifts; the hips travel over it and the legs are solved by inverse kinematics. That is what gives the
 * run its weight: nothing skates, and every push-off has a foot behind it.
 *
 * Local space as in skeleton.ts: origin at the feet centre, x forward, y down, units are world px.
 */
interface Foot {
  wx: number;        // world x of the ankle when the foot is flat on the ground
  down: boolean;
  // swing: where it left from (local), and how far through the cycle's swing it was then
  fx: number; fy: number; fp: number; u0: number;
  // a single settling step (standing): progress in frames, or -1
  st: number; dur: number;
  // current local state
  x: number; y: number; p: number;
  // what is left of the jump from the previous pose; fades within a few frames
  rx: number; ry: number;
}
/** Rolling up onto the ball of the foot: how far that carries the ankle forward and up. */
function heelUp(p: number) {
  if (p <= 0) return { x: 0, y: 0 };
  const c = Math.cos(p), s = Math.sin(p);
  return { x: DIM.FOOT * (1 - c) + DIM.ANKLE * s, y: DIM.FOOT * s - DIM.ANKLE * (1 - c) };
}
const foot = (): Foot => ({ wx: 0, down: true, fx: 0, fy: 0, fp: 0, u0: 0, st: -1, dur: 8, x: 0, y: 0, p: 0, rx: 0, ry: 0 });

/** Hip height on guard: low enough to be ready, high enough that the knees only give a little (about 45 degrees). */
export const READY_HIP = 19.4;

/** The shape of one way of moving. */
interface Style {
  stride: number;    // px travelled per full cycle (two steps)
  duty: number;      // share of the cycle each foot is on the ground (< 0.5 = there is a flight phase)
  centre: number;    // where under the body the stance is centred
  lift: number;      // how high the heel comes up behind
  toe: number;       // how far the heel has peeled off at push-off (rad)
  hip: number;       // hip height
  bounce: number;    // hip rise and fall; + = highest in flight (run), - = highest over the foot (walk)
  lean: number;
  swing: number;     // arm swing
  twist: number;     // hips and shoulders turning against each other
}
const WALK: Style = { stride: 44, duty: 0.6, centre: 0, lift: 4.2, toe: 0.6, hip: 21.2, bounce: -0.55, lean: 0.02, swing: 0.34, twist: 0.55 };
/** A warrior's sprint, not a jog: long, flat, springing strides, the chest up and driving, the free arm cutting the air. */
const RUN: Style = { stride: 100, duty: 0.25, centre: -2.6, lift: 5.4, toe: 1.0, hip: 20.75, bounce: 0.5, lean: 0.26, swing: 0.36, twist: 0.95 };
/** Stealth: half kneeling as he goes. The front knee stays high, the back one all but brushes the ground at every step. */
const SNEAK_: Style = { stride: 44, duty: 0.58, centre: 1.0, lift: 3.2, toe: 0.62, hip: 13, bounce: -0.3, lean: 0.4, swing: 0.14, twist: 0.4 };

const mixStyle = (a: Style, b: Style, k: number) => {
  const o = {} as Style;
  for (const key of Object.keys(a) as (keyof Style)[]) o[key] = lerp(a[key], b[key], k);
  return o;
};
const smooth = (t: number) => { const u = clamp(t, 0, 1); return u * u * (3 - 2 * u); };
const frac = (v: number) => v - Math.floor(v);
/** Smooth curve through evenly weighted [x, y] points. */
function curve(x: number, pts: [number, number][]) {
  let i = 0;
  while (i < pts.length - 2 && pts[i + 1][0] <= x) i++;
  const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
  const m = (k: number) => (k <= 0 || k >= pts.length - 1 ? 0 : (pts[k + 1][1] - pts[k - 1][1]) / (pts[k + 1][0] - pts[k - 1][0]));
  const h = x1 - x0, t = clamp((x - x0) / h, 0, 1), t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * h * m(i) + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * h * m(i + 1);
}
/** Heel height through the swing. Walking: a soft lift. Running: the heel kicks up while still far behind, then skims through low, so the knee never rides up. */
const HEEL: [number, number][] = [[0, 0], [0.14, 0.5], [0.36, 1], [0.6, 0.72], [0.82, 0.3], [1, 0]];
const SKIM: [number, number][] = [[0, 0], [0.1, 0.62], [0.24, 1], [0.42, 0.72], [0.6, 0.36], [0.8, 0.2], [1, 0]];
/** Toe pitch through the swing (1 = as at push-off). */
const PITCH: [number, number][] = [[0, 1], [0.3, 1.05], [0.6, 0.45], [0.85, -0.12], [1, -0.08]];

export interface GaitInput {
  cx: number; vx: number; facing: number; dt: number; time: number;
  ready: number; sneaking: boolean; crouching: boolean;
  /** 0..1: a lighter, looser way of carrying the same steps (Ira) */
  grace?: number;
  /** 0..1: the sword hand is empty, the sword worn at the belt */
  free?: number;
}

export type Mode = 'idle' | 'move' | 'brace' | 'sneak' | 'crouch';

export class Gait {
  feet: [Foot, Foot] = [foot(), foot()]; // near, far
  /** cycle position of the near foot: 0 = it touches down */
  phase = 0;
  mode: Mode = 'idle';
  /** set on the frame a foot lands: which foot, and where (world x) */
  landed: { near: boolean; x: number } | null = null;
  private moving = false;
  private facing = 1;
  private live = false;
  private accel = 0;
  private lastV = 0;
  private stood = 0;
  /** which of the two stances the feet are in: wide (ready) or close (at ease) */
  private wide = false;

  /** The body is doing something else (attack, jump ...): forget the feet until it is back. */
  release() { this.live = false; }

  /** Pick the feet up from wherever the last pose left them. */
  private adopt(i: GaitInput, j: Joints, v: number) {
    this.feet.forEach((f, k) => {
      const q = flatFoot(j, k);
      f.down = true; f.st = -1;
      f.wx = i.cx + q.x * i.facing;
      f.rx = 0; f.ry = -q.up;
      f.x = q.x; f.y = f.ry; f.p = q.peel;
    });
    this.facing = i.facing;
    this.moving = false;
    this.lastV = v;
    this.accel = 0;
    this.live = true;
    // coming down at a run: the leading foot takes the weight, the other is already swinging through
    if (v > 60) this.begin(0.04, this.feet[0].x >= this.feet[1].x ? 0 : 1);
  }

  /** Start cycling, with foot `k` at cycle position `at`. */
  private begin(at: number, k: number) {
    this.phase = frac(k === 0 ? at : at + 0.5);
    this.moving = true;
  }

  private lift(f: Foot, u: number) {
    f.down = false; f.fx = f.x; f.fy = f.y; f.fp = f.p; f.u0 = clamp(u, 0, 0.85); f.st = -1;
  }

  /** Advance one frame. `prev` is last frame's solved skeleton. Returns the pose, legs included. */
  update(i: GaitInput, prev: Joints): Pose {
    const v = i.vx * i.facing;
    this.landed = null;
    if (!this.live) this.adopt(i, prev, v);
    if (i.facing !== this.facing) { this.facing = i.facing; this.lastV = v; this.accel = 0; this.moving = false; }
    this.accel += (clamp((v - this.lastV) / i.dt / 1500, -1.4, 1.2) - this.accel) * 0.28;
    this.lastV = v;
    for (const f of this.feet) { f.x = (f.wx - i.cx) * i.facing; f.rx *= 0.5; f.ry *= 0.5; }

    const ps = v < -40 ? this.brace(i, v) : v > 25 ? this.cycle(i, v) : this.stand(i);
    if (this.mode === 'idle') this.stood++; else this.stood = 0;

    // hips over the feet: solve the legs
    const full = DIM.THIGH + DIM.SHIN + DIM.ANKLE;
    ps.ground = false; ps.roll = 1;
    this.feet.forEach((f, k) => {
      // the heel peels up around the ball of the foot
      const h = heelUp(f.p), ax = f.x + f.rx + h.x, ay = -DIM.ANKLE + f.y + f.ry - h.y;
      legIK(ps, k === 0, ax, ay, f.p, full, true);
    });
    return ps;
  }

  /** The feet again, for a pose whose hips were moved afterwards (springs). */
  resolve(ps: Pose) {
    const full = DIM.THIGH + DIM.SHIN + DIM.ANKLE;
    if (this.mode === 'idle') hipsOverFeet(ps, this.feet.map((f) => { const h = heelUp(f.p); return { x: f.x + f.rx + h.x, y: -DIM.ANKLE + f.y + f.ry - h.y }; }));
    this.feet.forEach((f, k) => {
      const h = heelUp(f.p);
      legIK(ps, k === 0, f.x + f.rx + h.x, -DIM.ANKLE + f.y + f.ry - h.y, f.p, full, true);
    });
  }

  // ───────────────────────────────────────────── walking and running
  private cycle(i: GaitInput, v: number): Pose {
    const run = smooth((v - 60) / 85);
    const st = i.sneaking ? SNEAK_ : mixStyle(WALK, RUN, run);
    this.mode = i.sneaking ? 'sneak' : 'move';
    if (!this.moving) {
      // set off by pushing from the foot that is behind (or finish the step already being taken)
      const [a, b] = this.feet;
      const back = !a.down ? 0 : !b.down ? 1 : a.x < b.x ? 0 : 1;
      this.begin(st.duty + 0.001, back);
    }
    this.phase = frac(this.phase + (v * i.dt) / st.stride);
    const reach = (st.duty * st.stride) / 2;
    this.feet.forEach((f, k) => {
      const ph = frac(this.phase + k * 0.5);
      const stance = ph < st.duty;
      if (f.down && !stance) this.lift(f, (ph - st.duty) / (1 - st.duty));
      else if (!f.down && stance) {
        f.down = true; f.st = -1;
        f.x = st.centre + reach - ph * st.stride;
        f.wx = i.cx + f.x * i.facing; f.y = 0;
        this.landed = { near: k === 0, x: f.wx };
      }
      if (f.down) {
        const q = ph / st.duty;
        f.y = 0;
        f.p = lerp(f.p, st.toe * smooth((q - 0.42) / 0.58), lerp(0.4, 0.75, run));
        return;
      }
      if (f.st >= 0) { f.st = -1; f.fx = f.x; f.fy = f.y; f.fp = f.p; f.u0 = clamp((ph - st.duty) / (1 - st.duty), 0, 0.85); }
      const u = clamp((ph - st.duty) / (1 - st.duty), 0, 1), s = clamp((u - f.u0) / (1 - f.u0), 0, 1);
      const x1 = st.centre + reach, m = -st.stride * (1 - st.duty) * 0.5 * (1 - f.u0);
      const s2 = s * s, s3 = s2 * s;
      f.x = (2 * s3 - 3 * s2 + 1) * f.fx + (s3 - 2 * s2 + s) * m + (-2 * s3 + 3 * s2) * x1 + (s3 - s2) * m;
      f.y = f.fy * (1 - smooth(s * 2)) - st.lift * lerp(curve(u, HEEL), curve(u, SKIM), i.sneaking ? 0 : run) * smooth(s * 4);
      f.p = lerp(f.fp, st.toe * curve(u, PITCH), smooth(s * 4)) - 0.2 * (1 - run) * (i.sneaking ? 0 : 1) * smooth((u - 0.65) / 0.35);
      f.wx = i.cx + f.x * i.facing;
    });

    const a = this.phase * Math.PI * 2, c = Math.cos(a - 0.25), step = 2 * a;
    const mid = st.bounce >= 0 ? step - Math.PI * 2 * (st.duty + 0.5) : step - Math.PI * 2 * st.duty;
    const bob = Math.abs(st.bounce) * Math.cos(mid);
    const lag = Math.cos(a - 0.75); // forearms and blade trail the swing
    const drive = Math.max(0, this.accel); // setting off: low and far forward, rising into the stride
    const lean = st.lean + this.accel * 0.11 + 0.035 * Math.cos(mid + 0.9);
    const chest = (i.sneaking ? 0.06 : -0.03) - 0.04 * Math.cos(mid + 0.5); // chest open, never hunched
    const look = i.sneaking ? 0.12 : 0.05 + 0.05 * run; // the head stays level whatever the body does
    const amp = st.swing, F = smooth(i.free ?? 0), sn = i.sneaking ? 1 : 0;
    return {
      ...IDLE,
      lean, chest, head: look - (lean + chest) * 0.55,
      twist: -st.twist * c, pelv: st.twist * Math.cos(a),
      // blade arm: hangs back and low, the sword trailing; it gives with every stride but never pumps
      // (sword at the belt: both arms swing alike, in turn)
      armF: lerp(-0.3 - 0.36 * run - amp * 0.42 * c - 0.3 * sn, -0.02 - 0.2 * run - amp * c + 0.3 * sn, F),
      elbF: lerp(0.2 + 0.16 * run - 0.12 * lag, 0.26 + 0.24 * run - amp * 0.42 * lag + 0.45 * sn, F),
      sword: 2.7 + 0.14 * run - 0.07 * lag + (i.sneaking ? 0.32 : 0),
      // free arm: a loose runner's swing, hand passing the hip
      armB: -0.02 - 0.28 * run + amp * c + (i.sneaking ? 0.35 : 0), elbB: 0.26 + 0.2 * run + amp * 0.42 * lag + (i.sneaking ? 0.45 : 0),
      lift: st.hip + bob - 0.7 * drive - (DIM.THIGH + DIM.SHIN + DIM.ANKLE), hipX: 0.9 * drive,
      eye: i.sneaking || i.ready > 0.5 ? 1 : 0,
    };
  }

  // ───────────────────────────────────────────── standing
  private stand(i: GaitInput): Pose {
    if (i.crouching) return this.crouch(i);
    const R = smooth(i.ready), sn = i.sneaking ? 1 : 0;
    this.mode = i.sneaking ? 'sneak' : 'idle';
    this.moving = false;
    const [a, b] = this.feet;
    // whichever foot is ahead stays ahead
    const nearFront = a.x + (a.down ? 0 : 2) >= b.x;
    const g = i.grace ?? 0;
    // at ease the feet are close; ready is the horse stance, wide and low
    // The body eases from one to the other, but the feet change over once, a step each: they never chase it.
    if (this.wide ? R < 0.6 : R > 0.7) this.wide = !this.wide;
    const front = sn ? 9 : this.wide ? 10 - g : 5.4 - g, back = sn ? -9 : this.wide ? -9.4 + g : -4.4 + g;
    this.settle(i, nearFront ? [front, back] : [back, front], 3);

    // breath: in slowly, out slower; the weight drifts from one leg to the other under it
    const t = i.time, B = Math.sin(t * (1.9 + R * 0.8)), br = B + 0.25 * Math.sin(t * (3.8 + R * 1.6) + 0.6);
    const br2 = Math.sin(t * (1.9 + R * 0.8) - 0.7);
    const sway = (Math.sin(t * 0.63) + 0.4 * Math.sin(t * 1.07 + 2)) * (1 + 0.35 * g);
    const turn = Math.sin(t * 0.41 + 1.1);
    const L = (x: number, y: number, z: number) => (sn ? z : lerp(x, y, R));
    const brake = Math.max(0, -this.accel); // pulling up from a run: the hips carry on over the feet and sink
    const rock = Math.sin(t * 1.7) * R * (1 - sn); // on guard the weight keeps moving, foot to foot
    const F = smooth(i.free ?? 0);
    // he stands straight: at ease and on guard the back is one line, the chest open, the chin level
    const lean = L(0.0, 0.035, 0.34) + sway * 0.012 + this.accel * 0.1;
    const chest = L(-0.04, -0.03, 0.1) + br * 0.05;
    const pose: Pose = {
      ...IDLE,
      lean, chest,
      head: L(0.05, 0.04, 0.1) + turn * 0.035 - br * 0.012 - (lean + chest) * 0.55,
      twist: L(-0.75, -0.95, -0.3) + sway * 0.06, pelv: L(0.35, 0.6, 0.4),
      armF: lerp(L(-0.3, -0.5, -0.8) - br2 * 0.035, L(0.02, 0.05, 0.3) - br2 * 0.04, F) + sway * 0.02, elbF: lerp(L(0.16, 0.36, 0.5), L(0.2, 0.3, 0.7), F) + br2 * 0.05,
      sword: L(2.64, 2.74, 2.98) + br2 * 0.03 + sway * 0.012 + rock * 0.03 - brake * 0.1,
      armB: L(0.16, 0.24, 0.6) + br2 * 0.045 - sway * 0.03 + brake * 0.4, elbB: L(0.2, 0.5, 0.7) + br2 * 0.07,
      lift: L(22.25, READY_HIP, 13.5) + br * 0.55 - Math.abs(sway) * 0.16 - 0.4 * rock * rock - 1.1 * brake - (DIM.THIGH + DIM.SHIN + DIM.ANKLE),
      hipX: L(-0.35, 0.2, 0.5) + sway * 0.95 + rock * 0.8 + 1.8 * brake,
      eye: R > 0.5 || sn ? 1 : 0,
    };
    if (!sn && R < 0.05) this.linger(pose, F > 0.5);
    return pose;
  }

  /** Shuffle the feet, one at a time, to where they belong. */
  private settle(i: GaitInput, want: number[], near = 1.6) {
    const [a, b] = this.feet;
    const busy = !a.down || !b.down;
    const off = this.feet.map((f, k) => Math.abs(f.x - want[k]));
    const worst = off[0] > off[1] ? 0 : 1;
    this.feet.forEach((f, k) => {
      if (f.down && !busy && k === worst && off[k] > near) { this.lift(f, 0); f.st = 0; f.dur = Math.round(clamp(8 + off[k] * 0.45, 9, 14)); }
      if (f.down) { f.p = lerp(f.p, 0, 0.35); f.y = 0; return; }
      if (f.st < 0) { f.st = 0; f.dur = 7; f.fx = f.x; f.fy = f.y; f.fp = f.p; }
      f.st++;
      const s = f.st / f.dur, e = smooth(s), d = Math.abs(want[k] - f.fx);
      f.x = lerp(f.fx, want[k], e);
      f.y = f.fy * (1 - e) - Math.min(3.2, 0.7 + d * 0.16) * Math.sin(Math.PI * Math.min(1, s));
      f.p = lerp(f.fp, 0.35 * Math.sin(Math.PI * s), smooth(s * 3));
      f.wx = i.cx + f.x * i.facing;
      if (s >= 1) { f.down = true; f.st = -1; f.y = 0; f.p = 0; }
    });
  }

  /**
   * Lying in wait: he turns square to us and goes down on one knee. The forearm rests over the raised knee,
   * and the blade is held out low along the ground. Nothing moves but a slow breath.
   */
  private crouch(i: GaitInput): Pose {
    this.mode = 'crouch';
    this.moving = false;
    const nearFront = this.feet[0].x >= this.feet[1].x;
    this.settle(i, nearFront ? [5.6, -8.2] : [-8.2, 5.6]);
    const B = Math.sin(i.time * 1.5);
    return {
      ...IDLE, lean: 0.1, chest: 0.06 + B * 0.008, head: 0.05, twist: 0, pelv: nearFront ? 1.1 : -1.1,
      yaw: 1, front: 1, hipX: -1.6, lift: 11 + B * 0.22 - (DIM.THIGH + DIM.SHIN + DIM.ANKLE),
      armF: -0.62 - B * 0.02, elbF: 0.2, sword: 2.96 + B * 0.01,
      armB: 0.55 + B * 0.02, elbB: -0.75, eye: 1,
    };
  }

  /** Left alone at ease: now and then the hair is pushed back from the brow, or the blade flicked clean and left to settle. */
  private linger(p: Pose, empty: boolean) {
    const FIRST = 300, EVERY = 520;
    const s = this.stood - FIRST;
    if (s < 0) return;
    const f = s % EVERY, brush = empty || Math.floor(s / EVERY) % 2 === 0;
    const bump = (a: number, b: number, c: number, d: number) => smooth((f - a) / (b - a)) * (1 - smooth((f - c) / (d - c)));
    if (brush) {
      const up = bump(0, 34, 66, 104), tug = bump(34, 44, 58, 74);
      p.armB = lerp(p.armB, 1.62, up); p.elbB = lerp(p.elbB, 1.5 - 0.12 * tug, up);
      p.head += 0.04 * up + 0.13 * tug;
      p.lean += 0.02 * up;
      p.twist += 0.35 * up;
    } else {
      const raise = bump(0, 30, 40, 47), flick = bump(40, 47, 58, 110);
      p.armF += -0.34 * raise + 0.12 * flick; p.elbF += 0.3 * raise - 0.12 * flick;
      p.sword += 0.42 * raise - 0.2 * flick;
      p.head += 0.1 * raise;
      p.lean += 0.05 * raise;
    }
  }

  // ───────────────────────────────────────────── thrown backwards, or braking to turn round
  private brace(i: GaitInput, v: number): Pose {
    this.mode = 'brace';
    this.moving = false;
    const k = clamp(-v / 180, 0, 1);
    // the foot on the side he is sliding toward digs in; it ploughs along the ground until he stops
    const bk = this.feet[0].x < this.feet[1].x ? 0 : 1;
    this.feet.forEach((f, n) => {
      const tx = n === bk ? -11.5 - 2 * k : 4.5;
      f.down = true; f.st = -1; f.y = 0;
      f.x += (tx - f.x) * 0.45;
      f.p = lerp(f.p, n === bk ? 0.1 : 0.55 * k, 0.4);
      f.wx = i.cx + f.x * i.facing;
    });
    const lean = 0.15 + 0.12 * k, chest = 0.02;
    return {
      ...IDLE, lean, chest, head: 0.1 - (lean + chest) * 0.55,
      twist: 0.5, pelv: -0.4,
      armF: -0.75, elbF: 0.4, sword: 2.86, armB: 0.5, elbB: 0.45,
      lift: 19 - (DIM.THIGH + DIM.SHIN + DIM.ANKLE), hipX: 1.2, eye: 1,
    };
  }
}

/** Where a drawn foot would stand if its heel were put down: how high off the ground, and how far the heel is peeled up. */
function flatFoot(j: Joints, k: number) {
  const a = k === 0 ? j.anF : j.anB, t = k === 0 ? j.toeF : j.toeB;
  const peel = clamp(Math.atan2(t.y - a.y, Math.max(0.01, t.x - a.x)), 0, 1.1);
  const h = heelUp(peel);
  return { x: a.x - h.x, up: Math.max(0, -DIM.ANKLE - a.y - h.y), peel };
}

/**
 * The hips give way to the feet, never the other way round: they sit no higher than both legs can comfortably
 * reach, with a little bend left in each knee. This is what keeps a wide stance low and a knee from snapping straight.
 */
function hipsOverFeet(p: Pose, ankles: { x: number; y: number }[]) {
  const full = DIM.THIGH + DIM.SHIN + DIM.ANKLE, L = (DIM.THIGH + DIM.SHIN) * 0.978;
  let top = 99;
  ankles.forEach((a, k) => {
    const dx = a.x - p.hipX - PELVIS * p.pelv * (k === 0 ? 1 : -1);
    top = Math.min(top, Math.sqrt(Math.max(4, L * L - dx * dx)) - a.y - full);
  });
  top = Math.max(top, p.lift - 3.5);
  const h = clamp(0.5 + 0.5 * (top - p.lift), 0, 1); // (a rounded-off minimum, so the limit is leaned on and not hit)
  p.lift = lerp(top, p.lift, h) - h * (1 - h);
  // ... and no lower than a standing knee may fold (about 65 degrees), however heavy the blow or the landing
  const D = 17.6;
  let floor = -99;
  ankles.forEach((a, k) => {
    const dx = a.x - p.hipX - PELVIS * p.pelv * (k === 0 ? 1 : -1), raised = clamp((-DIM.ANKLE - a.y) / 2.5, 0, 1);
    floor = Math.max(floor, Math.sqrt(Math.max(0, D * D - dx * dx)) - a.y - full - 8 * raised);
  });
  floor = Math.min(floor, top);
  const q = clamp(0.5 + 0.5 * (p.lift - floor), 0, 1);
  p.lift = lerp(floor, p.lift, q) + q * (1 - q) * clamp(top - floor, 0, 1);
}

/** Hip height of the ready stance, as a pose's `lift`: what attacks and guards settle to, so nothing bobs on the way back. */
export const READY_LIFT = READY_HIP - (DIM.THIGH + DIM.SHIN + DIM.ANKLE);

/** A foot during an attack or a guard: where it stands, and the step it may be taking. */
interface Spot { wx: number; x: number; y: number; step: number; dur: number; from: number; fy: number; rx: number; ry: number; free: boolean }
const spot = (): Spot => ({ wx: 0, x: 0, y: 0, step: -1, dur: 5, from: 0, fy: 0, rx: 0, ry: 0, free: false });

/**
 * Footwork for authored poses. An attack is drawn as a body over two feet, but the body also travels: left alone
 * the feet would skate along under it. Here each foot stays where it stands in the world while the hips move over
 * it, and once the drawing wants it somewhere else it *steps* there. Only the legs are touched, never the timing.
 */
export class Plant {
  private live = false;
  private lastCx = 0;
  private feet: [Spot, Spot] = [spot(), spot()]; // near, far

  release() { this.live = false; }

  /**
   * `p` is this frame's finished pose (hip height written out); `prev` the last solved skeleton, drawn at `prevCx`
   * facing `prevFacing`. `slide`: he is being shoved, so the feet plough along. `free`: a foot (0 near, 1 far) to
   * leave exactly as drawn.
   */
  update(p: Pose, prev: Joints, cx: number, facing: number, prevCx: number, prevFacing: number, o: { slide?: boolean; free?: number } = {}) {
    const { THIGH, SHIN, ANKLE } = DIM, full = THIGH + SHIN + ANKLE, hipY = -full - p.lift, L = THIGH + SHIN - 0.15;
    if (!this.live) {
      [prev.anF, prev.anB].forEach((a, k) => {
        const s = this.feet[k], wx = prevCx + a.x * prevFacing, up = Math.max(0, -ANKLE - a.y);
        Object.assign(s, spot(), { wx, from: wx, x: (wx - cx) * facing, y: a.y, fy: -ANKLE - up, step: up > 1.5 ? 0 : -1 });
      });
      this.live = true;
      this.lastCx = cx;
    }
    if (o.slide) for (const s of this.feet) { s.wx += cx - this.lastCx; s.from += cx - this.lastCx; }
    this.lastCx = cx;

    const want = [true, false].map((near) => {
      const leg = near ? p.legF : p.legB, shin = leg - (near ? p.kneeF : p.kneeB), hx = p.hipX + PELVIS * p.pelv * (near ? 1 : -1);
      return { hx, x: hx + Math.sin(leg) * THIGH + Math.sin(shin) * SHIN, y: hipY + Math.cos(leg) * THIGH + Math.cos(shin) * SHIN, pitch: (near ? p.footF : p.footB) - shin };
    });
    this.feet.forEach((s, k) => {
      const q = want[k], other = this.feet[1 - k], up = -ANKLE - q.y;
      if (k === o.free || up > 4.5) { // raised on purpose: as drawn, easing away from wherever it was
        if (!s.free) { s.free = true; s.rx = s.x - q.x; s.ry = s.y - q.y; }
        s.rx *= 0.6; s.ry *= 0.6;
        s.x = q.x + s.rx; s.y = q.y + s.ry; s.step = -1;
        s.wx = cx + s.x * facing;
        if (Math.abs(s.rx) + Math.abs(s.ry) > 0.05) legIK(p, k === 0, s.x, s.y, q.pitch, full, true);
        return;
      }
      s.free = false;
      let x = (s.wx - cx) * facing, y = q.y;
      if (s.step < 0) {
        const off = q.x - x, ahead = q.x >= want[1 - k].x;
        // the leading foot steps into the blow readily; otherwise they hold their ground
        const settled = other.step < 0 && other.y > -ANKLE - 2.2;
        if (settled && Math.abs(off) > (ahead && off > 0 ? 2.5 : 10)) {
          s.step = 0; s.from = s.wx; s.fy = y; s.dur = Math.round(clamp(3 + Math.abs(off) * 0.22, 4, 8));
        }
      }
      if (s.step >= 0) {
        const u = ++s.step / s.dur, e = smooth(u), x0 = (s.from - cx) * facing;
        x = lerp(x0, q.x, e);
        y = lerp(s.fy, q.y, e) - Math.min(3, 0.4 + 0.16 * Math.abs(q.x - x0)) * Math.sin(Math.PI * Math.min(1, u));
        if (u >= 1) s.step = -1;
      }
      // no further than the leg is long: past that the foot is dragged
      const R = Math.sqrt(Math.max(1, L * L - (y - hipY) ** 2));
      s.x = clamp(x, q.hx - R, q.hx + R); s.y = y;
      s.wx = cx + s.x * facing;
      legIK(p, k === 0, s.x, s.y, q.pitch, full, true);
    });
  }
}

interface Sole { wx: number; up: number; peel: number; from: number; fromUp: number; to: number; t: number; dur: number; high: number }
const sole = (): Sole => ({ wx: 0, up: 0, peel: 0, from: 0, fromUp: 0, to: 0, t: 0, dur: 0, high: 0 });

/**
 * A swordsman's footwork, for attacks and guards. Feet do nothing on their own: each stands where it is in the
 * world until it is told to step, and every step is chosen for a reason (gather, drive, close). The hips ride
 * over the feet and the knees follow from both, so a leg is never posed and never corrected.
 */
export class Footwork {
  live = false;
  private lastCx = 0;
  private feet: [Sole, Sole] = [sole(), sole()]; // near, far

  release() { this.live = false; }

  /** Take the feet over from the last drawing. One caught in mid-air comes straight down. */
  adopt(prev: Joints, prevCx: number, prevFacing: number) {
    this.feet.forEach((f, k) => {
      const q = flatFoot(prev, k), wx = prevCx + q.x * prevFacing;
      Object.assign(f, sole(), { wx, up: q.up, peel: q.peel });
      if (q.up > 0.4) this.step(k, wx, 4, 0);
    });
    this.lastCx = prevCx;
    this.live = true;
  }

  stepping(k: number) { return this.feet[k].t < this.feet[k].dur; }
  /** Offset of a foot from the body, + = ahead. */
  at(k: number, cx: number, facing: number) { const f = this.feet[k]; return ((this.stepping(k) ? f.to : f.wx) - cx) * facing; }
  /** Which foot is in front. */
  lead(facing: number) { return (this.feet[0].wx - this.feet[1].wx) * facing >= 0 ? 0 : 1; }

  step(k: number, to: number, dur: number, high?: number) {
    const f = this.feet[k];
    f.from = f.wx; f.fromUp = f.up; f.to = to; f.t = 0; f.dur = dur;
    f.high = high ?? Math.min(2.6, 0.5 + 0.12 * Math.abs(to - f.wx)); // low and quick: he never shows the sole
  }

  /** Put the legs into this frame's pose. `slide`: he is being shoved, and the feet plough along. */
  apply(p: Pose, cx: number, facing: number, slide: boolean) {
    const full = DIM.THIGH + DIM.SHIN + DIM.ANKLE, L = DIM.THIGH + DIM.SHIN - 0.1;
    const hipAt = (k: number) => p.hipX + PELVIS * p.pelv * (k === 0 ? 1 : -1);
    const dx = cx - this.lastCx;
    this.lastCx = cx;
    const place = (k: number) => {
      const f = this.feet[k], h = heelUp(f.peel);
      return { x: (f.wx - cx) * facing + h.x, y: -DIM.ANKLE - f.up - h.y };
    };
    this.feet.forEach((f, k) => {
      if (slide) { f.wx += dx; f.from += dx; f.to += dx; }
      let peel = clamp((hipAt(k) - (f.wx - cx) * facing - 8) / 9, 0, 1) * 0.6; // left behind, the heel comes up
      if (this.stepping(k)) {
        const u = ++f.t / f.dur, e = smooth(u);
        f.wx = lerp(f.from, f.to, e);
        f.up = f.fromUp * (1 - e) + f.high * Math.sin(Math.PI * u);
        // off the toes, and on a long step down again heel first
        if (f.high > 0) peel = 0.5 * Math.sin(Math.PI * Math.min(1, u * 1.6)) - (f.high > 1.3 ? 0.2 * Math.sin(Math.PI * clamp((u - 0.6) / 0.4, 0, 1)) : 0);
        if (f.t >= f.dur) f.up = 0;
      }
      f.peel = lerp(f.peel, peel, 0.4);
    });
    hipsOverFeet(p, [place(0), place(1)]);
    this.feet.forEach((f, k) => {
      const a = place(k), hx = hipAt(k), dy = a.y + full + p.lift;
      const R = Math.sqrt(Math.max(1, L * L - dy * dy)), x = clamp(a.x, hx - R, hx + R);
      if (x !== a.x && !this.stepping(k)) f.wx += (x - a.x) * facing; // out of reach: the toe drags
      legIK(p, k === 0, x, a.y, f.peel, full, true);
    });
    p.roll = 1;
  }
}
