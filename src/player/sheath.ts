import { DIM, Joints, Pose, lerpAngle, solve } from '../character/skeleton';
import { scabbardAt } from '../character/warrior';
import { Vec, clamp, lerp } from '../core/math';

/**
 * Putting the sword away and drawing it.
 *
 * These are gestures of the arms only, laid over whatever the legs are doing, so he can walk, run or jump
 * through them. The hand is led along a path (out to the side, to the mouth of the scabbard, down the line of
 * it) and the arm is solved to follow. Where the blade is drawn changes on the way; see `Joints.blade`.
 */
export interface Stow {
  /** in = put away, out = drawn at leisure, quick = drawn straight into an attack */
  kind: 'in' | 'out' | 'quick';
  t: number;
  /** length of a quick draw (frames) */
  n: number;
  /** frames of the gesture per frame (default 1): more = in a hurry */
  rate?: number;
}
/** Frames at which each gesture passes its marks. */
export const STOW = {
  in: { flick: 9, turn: 13, enter: 22, home: 34, end: 48 },
  out: { grip: 9, pull: 12, clear: 17, show: 25, rest: 29, end: 42 },
};
/** A quick draw has the sword out of the belt by this frame. */
export const quickGrip = (n: number) => Math.max(1, Math.round(n * 0.35));
export const stowLength = (s: Stow) => (s.kind === 'quick' ? s.n : STOW[s.kind].end);

const seg = (t: number, a: number, b: number) => { const u = clamp((t - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
const mix = (a: Vec, b: Vec, k: number): Vec => ({ x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k) });

/** Upper arm and elbow that bring the hand to `to`; the elbow stays behind the line. */
export function armTo(sh: Vec, to: Vec) {
  const { UARM, FARM } = DIM, dx = to.x - sh.x, dy = to.y - sh.y;
  const d = clamp(Math.hypot(dx, dy), 2, UARM + FARM - 0.05), aim = Math.atan2(dx, dy);
  const arm = aim - Math.acos(clamp((UARM * UARM + d * d - FARM * FARM) / (2 * UARM * d), -1, 1));
  const ex = Math.sin(arm) * UARM, ey = Math.cos(arm) * UARM;
  const fore = Math.atan2(Math.sin(aim) * d - ex, Math.cos(aim) * d - ey);
  return { arm, elbow: lerpAngle(0, fore - arm, 1) };
}

/** How much of the blade shows when it is turned toward the viewer (see `seen` in solve). */
const SHORT = 0.9;

/** Lay the gesture over `p`, in place. Returns where the sword is. */
export function stowPose(p: Pose, s: Stow): NonNullable<Joints['blade']> {
  const { kind, t } = s, I = STOW.in, O = STOW.out;
  if (kind !== 'quick') {
    // the near shoulder comes round to the far hip, and he glances down at it
    const w = kind === 'in' ? seg(t, 0, I.flick) * (1 - seg(t, I.home + 2, I.end)) : seg(t, 0, O.grip) * (1 - seg(t, O.show, O.end));
    p.twist = lerp(p.twist, 0.3, w);
    p.head += 0.08 * w;
  }
  const j = solve(p), { mouth, d } = scabbardAt(j);
  const held: Vec = j.haF, at = (out: number): Vec => ({ x: mouth.x - d.x * (1.7 + out), y: mouth.y - d.y * (1.7 + out) });
  const reach = 11; // how far the arm can carry the hilt along the line of the scabbard
  const shown = 1 - SHORT * clamp(p.fore, 0, 1), own: Vec = { x: Math.cos(p.sword) * shown, y: Math.sin(p.sword) * shown };
  let hand: Vec, blade: Vec, place: NonNullable<Joints['blade']>;

  if (kind === 'in') {
    // flicked clean low in front; turned over past the viewer until it points back; run home
    const low: Vec = { x: j.shF.x + 9.5, y: j.shF.y + 8 }, ahead: Vec = { x: 0.88, y: 0.47 };
    if (t < I.turn) { const k = seg(t, 0, I.flick); hand = mix(held, low, k); blade = mix(own, ahead, k); place = 'hand'; }
    else if (t < I.enter) { const k = seg(t, I.turn, I.enter); hand = mix(low, at(reach), k); blade = mix(ahead, d, k); place = 'hand'; }
    else if (t < I.home) { hand = at(reach * (1 - seg(t, I.enter, I.home - 1))); blade = d; place = 'slot'; }
    else { hand = mix(at(0), held, seg(t, I.home + 3, I.end)); blade = own; place = 'belt'; }
  } else if (kind === 'out') {
    // the hand closes on the hilt, a beat, then out in one pull; held level ahead a moment, and let down
    const front: Vec = { x: j.shF.x + 11.5, y: j.shF.y + 4 }, level: Vec = { x: 0.99, y: 0.06 };
    if (t < O.grip) { hand = mix(held, at(0), seg(t, 0, O.grip - 1)); blade = d; place = 'belt'; }
    else if (t < O.clear) { hand = at(reach * seg(t, O.pull, O.clear)); blade = d; place = 'slot'; }
    else {
      const k = seg(t, O.clear, O.show), b = seg(t, O.rest, O.end);
      hand = mix(mix(at(reach), front, k), held, b); blade = mix(mix(d, level, k), own, b); place = 'hand';
    }
  } else {
    const g = quickGrip(s.n);
    if (t < g) { hand = mix(held, at(0), (t + 1) / g); blade = own; place = 'belt'; }
    else { const k = seg(t, g - 1, s.n); hand = mix(at(0), held, k); blade = mix(d, own, k); place = 'hand'; }
  }

  const a = armTo(j.shF, hand);
  p.armF = a.arm; p.elbF = a.elbow;
  if (place !== 'belt') {
    const len = Math.hypot(blade.x, blade.y);
    if (len > 0.02) p.sword = Math.atan2(blade.y, blade.x);
    p.fore = clamp((1 - len) / SHORT, 0, 1);
    if (kind !== 'quick') p.edge = clamp(blade.x * 1.7, -1, 1); // the edge turns over as the blade comes round
  }
  if (kind !== 'quick') {
    // the other hand steadies the mouth of the scabbard
    const w = kind === 'in' ? seg(t, I.flick, I.enter) * (1 - seg(t, I.home + 1, I.end - 2)) : seg(t, 0, O.grip) * (1 - seg(t, O.clear, O.rest));
    const b = armTo(j.shB, { x: mouth.x + d.x * 2.6, y: mouth.y + d.y * 2.6 });
    p.armB = lerpAngle(p.armB, b.arm, w); p.elbB = lerp(p.elbB, b.elbow, w);
  }
  return place;
}
