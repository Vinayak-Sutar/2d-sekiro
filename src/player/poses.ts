import { T } from '../tuning';
import { clamp, easeInOut, easeOutCubic } from '../core/math';
import { IDLE, Pose, mixPose, pose, track } from './monkeyRig';
import { attackPose } from './combat';
import type { Player } from './player';

/**
 * Picks Sen's pose for the current state.
 *
 * Timing: T.locoFps / T.actionFps control "drawing on 2s". At 60 they sample every frame — the clean
 * silhouette style reads best fully smooth; lower them for a choppier hand-drawn feel.
 * `raw` = true always samples smoothly (sword smear sub-samples).
 */
const snap = (t: number, fps: number, raw: boolean) => (raw || fps >= 60 ? t : Math.floor(t / (60 / fps)) * (60 / fps));

// ── airborne
/** take-off: body stretched long, legs trailing, free hand reaching up */
export const JUMP = pose({
  ground: false, lean: 0.12, chest: 0.05, head: -0.2,
  legF: 0.55, kneeF: 0.7, footF: 0.9, legB: -0.45, kneeB: 0.35, footB: 1.1,
  armF: -0.55, elbF: 0.35, sword: 2.55, armB: -2.6, elbB: 0.25, tailUp: 0.9,
});
/** apex: tucked into a ball, knees to chest */
export const APEX = pose({
  ground: false, lean: 0.45, chest: 0.35, head: -0.45,
  legF: 1.55, kneeF: 2.35, footF: 0.6, legB: 1.05, kneeB: 2.2, footB: 0.7,
  armF: 0.3, elbF: 1.25, sword: -0.35, armB: 0.6, elbB: 1.4, tailUp: 1,
});
/** falling: legs reaching for the ground, arms out for balance */
export const FALL = pose({
  ground: false, lean: 0.05, chest: 0.12, head: -0.1,
  legF: 0.55, kneeF: 0.85, footF: 0.45, legB: -0.25, kneeB: 0.95, footB: 0.6,
  armF: 1.35, elbF: 0.35, sword: 0.75, armB: -1.75, elbB: 0.45, tailUp: 1,
});
/** landing: deep absorb, free hand's knuckles to the ground */
export const LAND = pose({
  lean: 0.62, chest: 0.32, head: -0.62,
  legF: 1.0, kneeF: 2.0, legB: -0.35, kneeB: 1.7,
  armF: 0.85, elbF: 0.55, sword: 0.55, armB: 0.75, elbB: 0.15, tailUp: 0.3,
});
/** wall grip: back to the wall, back hand and foot gripping it, tail curled up the stone */
export const CLING = pose({
  ground: false, lean: -0.12, chest: 0.25, head: -0.2,
  legB: -1.25, kneeB: 1.0, footB: -0.4, legF: 1.0, kneeF: 2.05, footF: 0.4,
  armB: -2.75, elbB: -0.35, armF: 0.8, elbF: 0.95, sword: 0.45, tailUp: 1,
});
/** dash: a low streak, almost horizontal */
export const DASH = pose({
  lean: 1.2, chest: 0.12, head: -1.05,
  legF: 0.2, kneeF: 1.35, footF: 0.9, legB: -1.25, kneeB: 0.35, footB: 1.2,
  armF: -1.35, elbF: 0.1, sword: 3.02, armB: -1.7, elbB: 0.15, eye: 1, tailUp: 0,
});
export const HURT = pose({
  ground: false, lean: -0.45, chest: -0.15, head: 0.35,
  legF: 0.7, kneeF: 0.9, legB: -0.5, kneeB: 0.4, footF: 0.5, footB: 0.5,
  armF: -0.9, elbF: 0.4, sword: -2.2, armB: -2.3, elbB: 0.3, eye: 3, rot: -0.2,
});
export const DEAD = pose({ ground: false, rot: -1.45, lift: -16, eye: 2, legF: 0.3, kneeF: 0.3, legB: 0.1, kneeB: 0.3, armF: 0.4, elbF: 0.2, armB: -0.3, sword: 1.2, tailUp: 0 });
/** guard: blade vertical in front, free hand braced against the back of the blade */
export const GUARD = pose({
  lean: -0.08, chest: 0.05, head: -0.15,
  armF: 1.2, elbF: 1.3, sword: -1.72, armB: 0.95, elbB: 1.15,
  legF: 0.6, kneeF: 0.85, legB: -0.6, kneeB: 0.55, eye: 1,
});

export function computePose(p: Player, raw: boolean, tOverride?: number): Pose {
  const tA = snap(tOverride ?? p.t, T.actionFps, raw);
  switch (p.state) {
    case 'attack':
      return attackPose(p.atk!.name, tA);
    case 'skill':
      return p.skill!.pose(p, tA);
    case 'parry': {
      if (p.blockStun > 0) return { ...GUARD, lean: -0.32, head: 0.15, ground: p.onGround };
      const guard = track(tA, [
        [0, { lean: 0.1, armF: 0.9, elbF: 0.8, sword: -1.0, eye: 1 }],
        [2, GUARD, easeOutCubic],
        [T.blockFrames, GUARD],
        [T.blockFrames + T.parryWhiffRecovery, { ...IDLE, eye: 1 }, easeInOut],
      ]);
      guard.ground = p.onGround;
      return guard;
    }
    case 'dash':
      return { ...DASH, ground: p.onGround };
    case 'hurt':
      return HURT;
    case 'deathblow':
      // the approach is the heavy slash's held coil; the cut lands on frame 13
      return { ...attackPose('slash3', tA), ground: p.onGround };
    case 'mikiri': {
      // pinned: knees deep, weight on the blade that pins the spear underfoot, then rise
      const k = clamp(tA / 6, 0, 1), up = clamp((tA - 12) / 10, 0, 1);
      const pin = { ...LAND, lean: 0.55, sword: 0.35, armF: 1.35, elbF: 0.15, armB: -0.6, elbB: 0.6, eye: 1 };
      const ps = mixPose(mixPose(GUARD, pin, k), { ...IDLE, eye: 1 }, up * 0.8);
      ps.ground = p.onGround;
      return ps;
    }
    case 'dead':
      return mixPose(HURT, DEAD, clamp(snap(p.t, T.actionFps, raw) / 24, 0, 1));
    default:
      return locomotion(p, raw);
  }
}

function locomotion(p: Player, raw: boolean): Pose {
  if (p.flourish > 0) {
    const t = snap(18 - p.flourish, T.actionFps, raw);
    const ps = track(t, [
      [0, { ...GUARD }],
      [4, { lean: 0.35, armF: 1.75, elbF: 0.05, sword: 0.2, armB: -1.2, elbB: 0.2, legF: 0.6, kneeF: 0.8, legB: -0.6, kneeB: 0.3, eye: 1 }, easeOutCubic],
      [18, { lean: 0.25, armF: 1.1, elbF: 0.6, sword: 0.5, eye: 1 }, easeInOut],
    ]);
    ps.ground = p.onGround;
    return ps;
  }

  const time = snap(p.animClock, T.locoFps, raw) / 60;
  if (p.clinging) {
    // breathing against the stone; slides make him dig in
    const b = Math.sin(time * 2.6);
    const slide = clamp(p.vy / 200, 0, 1);
    return { ...CLING, chest: CLING.chest + b * 0.04, armB: CLING.armB + b * 0.04 + slide * 0.25, kneeF: CLING.kneeF - slide * 0.3 };
  }
  if (!p.onGround) {
    const k = clamp((p.vy + 300) / 600, 0, 1);
    let ps = k < 0.45 ? mixPose(JUMP, APEX, k / 0.45) : mixPose(APEX, FALL, (k - 0.45) / 0.55);
    if (p.flipT > 0) {
      // wall-kick somersault: tuck hard and spin once, forward
      const f = 1 - p.flipT / 24;
      ps = mixPose(ps, APEX, Math.sin(Math.PI * f) * 0.9);
      ps.rot = easeInOut(f) * Math.PI * 2;
    }
    return ps;
  }
  if (p.landT > 0) return LAND;

  const speed = Math.abs(p.vx);
  if (speed > 25) {
    // Hand-keyed run cycle (one stride = both feet). Upright and light: heel-to-toe roll,
    // a firm push-off, the knee drives through instead of kicking up to the seat, and the
    // free arm swings against the near leg (contralateral, the way people actually run).
    const amp = clamp(speed / T.runSpeed, 0.45, 1);
    const phase = raw || T.locoFps >= 60 ? p.runPhase : Math.floor(p.runPhase * 8) / 8;
    const lf = legCycle(phase), lb = legCycle(phase + 0.5);
    const a = phase * Math.PI * 2;
    const k = (v: number, rest: number) => rest + (v - rest) * amp; // smaller strides when slow
    // flight: a small lift just after each toe-off
    const flight = Math.max(0, Math.cos(4 * Math.PI * (phase - 0.5))) ** 3;
    return pose({
      lean: 0.16 + 0.12 * amp + 0.03 * Math.cos(2 * a),
      chest: 0.05 + 0.03 * Math.cos(2 * a),
      head: -0.24 - 0.04 * amp,
      legF: k(lf.thigh, 0.1), kneeF: k(lf.knee, 0.35), footF: lf.foot * amp,
      legB: k(lb.thigh, 0.1), kneeB: k(lb.knee, 0.35), footB: lb.foot * amp,
      // sword arm: blade carried low and back, a little counter-swing
      armF: -0.7 - 0.18 * amp - 0.14 * amp * lf.swing, elbF: 0.35, sword: 2.74 - 0.05 * lf.swing,
      // free (far) arm swings with the near leg, i.e. against the far leg
      armB: 0.15 + 0.75 * amp * lf.swing, elbB: 0.9 + 0.35 * Math.max(0, lf.swing),
      bob: -1.4 * amp * flight,
      tailUp: 0.2,
    });
  }
  // idle: coiled breathing; the head and free arm drift, weight settles
  const b = Math.sin(time * Math.PI * 0.9);
  const b2 = Math.sin(time * Math.PI * 0.37 + 1.3);
  return {
    ...IDLE,
    chest: IDLE.chest + b * 0.045,
    head: IDLE.head + b * 0.03 + b2 * 0.06,
    lean: IDLE.lean + b2 * 0.02,
    armF: IDLE.armF + b * 0.04,
    elbF: IDLE.elbF - b * 0.05,
    sword: IDLE.sword + b * 0.05,
    armB: IDLE.armB - b * 0.05 + b2 * 0.04,
    kneeF: IDLE.kneeF + b * 0.04,
    kneeB: IDLE.kneeB + b * 0.04,
  };
}

/**
 * One leg through a run stride. Phase 0 = this foot strikes the ground.
 * thigh/knee in radians (+ thigh = forward, + knee = bent), foot = toe pitch (+ = toes down).
 * `swing` (-1 back … +1 forward) drives the counter-swinging arms.
 */
const LEG_KEYS: [number, number, number, number][] = [
  // phase  thigh  knee  foot
  [0.00,  0.62, 0.22, -0.15], // contact: heel first, leg reaching
  [0.12,  0.34, 0.55,  0.00], // absorb: knee gives a little
  [0.25,  0.02, 0.38,  0.00], // mid-stance: under the hip
  [0.38, -0.40, 0.18,  0.25], // drive: leg straightens behind
  [0.48, -0.62, 0.45,  0.75], // toe-off
  [0.62, -0.30, 1.30,  0.80], // recover: heel lifts behind (not up to the seat)
  [0.76,  0.40, 1.45,  0.55], // knee drive: thigh comes through high
  [0.88,  0.78, 0.75,  0.10], // reach: shin swings out
  [1.00,  0.62, 0.22, -0.15],
];
function legCycle(phase: number): { thigh: number; knee: number; foot: number; swing: number } {
  const ph = ((phase % 1) + 1) % 1;
  let i = 0;
  while (i < LEG_KEYS.length - 2 && LEG_KEYS[i + 1][0] <= ph) i++;
  const [p0, t0, k0, f0] = LEG_KEYS[i], [p1, t1, k1, f1] = LEG_KEYS[i + 1];
  const u = (ph - p0) / (p1 - p0);
  const e = u * u * (3 - 2 * u); // smoothstep between keys
  const thigh = t0 + (t1 - t0) * e;
  return { thigh, knee: k0 + (k1 - k0) * e, foot: f0 + (f1 - f0) * e, swing: clamp(thigh / 0.7, -1, 1) };
}
