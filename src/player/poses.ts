import { T } from '../tuning';
import { clamp, easeInOut, easeOutCubic, lerp } from '../core/math';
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
/** take-off: one long line from the toe to the reaching hand, blade trailing */
export const JUMP = pose({
  ground: false, lean: 0.1, chest: 0.0, head: -0.15,
  legF: 0.75, kneeF: 1.1, footF: 0.7, legB: -0.3, kneeB: 0.2, footB: 1.0,
  armF: -0.6, elbF: 0.3, sword: 2.6, armB: -2.7, elbB: 0.2,
});
/** apex: knees drawn up, body folded over them, blade held back along the forearm */
export const APEX = pose({
  ground: false, lean: 0.35, chest: 0.25, head: -0.35,
  legF: 1.35, kneeF: 2.05, footF: 0.5, legB: 0.55, kneeB: 1.85, footB: 0.6,
  armF: 0.2, elbF: 1.4, sword: 2.9, armB: 0.9, elbB: 1.1,
});
/** falling: front leg reaching for the ground, back leg folded, arms out for balance */
export const FALL = pose({
  ground: false, lean: 0.05, chest: 0.1, head: -0.05,
  legF: 0.65, kneeF: 0.7, footF: 0.4, legB: -0.15, kneeB: 1.2, footB: 0.6,
  armF: 1.1, elbF: 0.3, sword: 0.9, armB: -1.6, elbB: 0.4,
});
/** landing: the three-point landing: deep absorb, free hand flat to the ground, blade flung back */
export const LAND = pose({
  lean: 0.75, chest: 0.3, head: -0.75,
  legF: 1.15, kneeF: 2.2, legB: -0.5, kneeB: 1.95,
  armF: -0.35, elbF: 0.2, sword: 2.95, armB: 0.55, elbB: 0.05, eye: 1,
});
/** wall cling: crouched against the stone, back hand and foot gripping it, blade ready */
export const CLING = pose({
  ground: false, lean: -0.05, chest: 0.2, head: -0.15,
  legB: -1.2, kneeB: 1.3, footB: -0.4, legF: 1.15, kneeF: 2.1, footF: 0.4,
  armB: -2.6, elbB: -0.3, armF: 0.6, elbF: 1.0, sword: 2.7,
});
/** dash: the shinobi sprint: torso driven forward, both arms swept back, blade trailing */
export const DASH = pose({
  lean: 0.95, chest: 0.1, head: -0.8,
  legF: 0.65, kneeF: 1.5, footF: 0.8, legB: -1.0, kneeB: 0.35, footB: 1.1,
  armF: -1.65, elbF: 0.1, sword: 3.0, armB: -1.95, elbB: 0.2, eye: 1,
});
export const HURT = pose({
  ground: false, lean: -0.45, chest: -0.15, head: 0.35,
  legF: 0.7, kneeF: 0.9, legB: -0.5, kneeB: 0.4, footF: 0.5, footB: 0.5,
  armF: -0.9, elbF: 0.4, sword: -2.2, armB: -2.3, elbB: 0.3, eye: 3, rot: -0.2,
});
export const DEAD = pose({ ground: false, rot: -1.45, lift: -19, eye: 2, legF: 0.3, kneeF: 0.3, legB: 0.1, kneeB: 0.3, armF: 0.4, elbF: 0.2, armB: -0.3, sword: 1.2, tailUp: 0 });
/** at ease: upright and still, hat tipped low, the blade hanging down and away behind */
export const STAND = pose({
  lean: 0.02, chest: 0.03, head: 0.1,
  armF: -0.45, elbF: 0.3, sword: 2.62, armB: 0.1, elbB: 0.35,
  legF: 0.26, kneeF: 0.16, legB: -0.3, kneeB: 0.12,
});
/** sneak: folded low under the hat, blade tucked flat behind */
export const SNEAK = pose({
  lean: 0.62, chest: 0.22, head: -0.55,
  armF: -0.75, elbF: 0.5, sword: 2.95, armB: 0.7, elbB: 0.9,
  legF: 0.95, kneeF: 1.6, legB: -0.1, kneeB: 1.35, eye: 1,
});
/** guard: blade angled across the body, free hand braced against its back */
export const GUARD = pose({
  lean: -0.06, chest: 0.05, head: -0.1,
  armF: 1.25, elbF: 1.35, sword: -1.95, armB: 1.0, elbB: 1.25,
  legF: 0.55, kneeF: 0.8, legB: -0.55, kneeB: 0.6, eye: 1,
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
      if (p.silent === 'above') {
        return track(tA, [
          [0, { ground: false, lean: 0.2, head: 0.1, legF: 1.3, kneeF: 2.0, legB: 0.6, kneeB: 1.9, armF: -2.7, elbF: 0.3, sword: 1.5, armB: -2.5, elbB: 0.4, eye: 1 }],
          [11, { ground: false, lean: 0.3, head: 0.15, legF: 1.1, kneeF: 1.8, legB: 0.5, kneeB: 1.8, armF: 2.5, elbF: 0.3, sword: 1.5, armB: 2.3, elbB: 0.4, eye: 1 }, easeInOut],
          [14, { ground: false, lean: 0.75, head: 0.1, legF: 1.2, kneeF: 1.7, legB: -0.1, kneeB: 1.3, armF: 0.7, elbF: 0.1, sword: 1.5, armB: 0.8, elbB: 0.2, eye: 1 }, easeOutCubic],
          [24, { ground: false, lean: 0.7, head: 0.05, legF: 1.15, kneeF: 1.8, legB: -0.1, kneeB: 1.3, armF: 0.7, elbF: 0.15, sword: 1.5, armB: 0.8, elbB: 0.2, eye: 1 }],
          [30, { ...IDLE, eye: 1 }, easeInOut],
        ]);
      }
      if (p.silent) {
        // close in low, hand over the mouth, the blade straight through, a held beat, then drawn out and flicked clean
        const ps = track(tA, [
          [0, { ...SNEAK }],
          [8, { lean: 0.3, chest: 0.1, head: -0.1, legF: 0.7, kneeF: 1.0, legB: -0.5, kneeB: 0.6, armB: 1.5, elbB: 0.5, armF: -1.15, elbF: 1.75, sword: 0.05, eye: 1 }, easeOutCubic],
          [12, { lean: 0.12, chest: 0.0, head: 0.05, legF: 0.6, kneeF: 0.8, legB: -0.5, kneeB: 0.5, armB: 1.95, elbB: 0.75, armF: -1.35, elbF: 1.85, sword: 0.05, eye: 1 }, easeInOut],
          [14, { lean: 0.34, chest: 0.1, head: -0.1, legF: 0.85, kneeF: 0.95, legB: -0.7, kneeB: 0.2, armB: 1.75, elbB: 0.95, armF: 1.0, elbF: 0.35, sword: -0.05, eye: 1 }, easeOutCubic],
          [25, { lean: 0.3, chest: 0.12, head: 0.05, legF: 0.8, kneeF: 0.95, legB: -0.65, kneeB: 0.25, armB: 1.7, elbB: 1.0, armF: 0.95, elbF: 0.4, sword: -0.05, eye: 1 }],
          [30, { lean: 0.05, armF: -0.6, elbF: 1.2, sword: 0.35, armB: 0.6, elbB: 0.9, legF: 0.5, kneeF: 0.6, legB: -0.45, kneeB: 0.3, eye: 1 }, easeOutCubic],
          [35, { ...STAND, armF: 0.7, elbF: 0.2, sword: 1.2, eye: 1 }, easeOutCubic],
          [44, { ...STAND, eye: 1 }, easeInOut],
        ]);
        ps.ground = p.onGround;
        return ps;
      }
      // the approach is the heavy slash's held coil; the cut lands on frame 13
      return { ...attackPose('slash3', tA), ground: p.onGround };
    case 'mikiri': {
      // Mikiri: the front knee comes up high, then the foot stamps the thrust into the ground,
      // the body drops its weight onto it and the blade is already raised for the punish.
      const ps = track(tA, [
        [0, { lean: -0.15, chest: 0.0, head: 0.0, legF: 1.6, kneeF: 1.9, footF: 0.2, legB: -0.25, kneeB: 0.45, armF: -0.9, elbF: 0.5, sword: 2.7, armB: 1.3, elbB: 0.4, eye: 1 }],
        [3, { lean: -0.2, chest: 0.0, head: 0.05, legF: 1.75, kneeF: 2.0, footF: 0.1, legB: -0.3, kneeB: 0.4, armF: -1.6, elbF: 0.5, sword: -2.6, armB: 1.4, elbB: 0.3, eye: 1 }, easeOutCubic],
        [6, { lean: 0.42, chest: 0.2, head: -0.45, legF: 0.85, kneeF: 0.15, footF: 0.35, legB: -0.75, kneeB: 1.55, armF: -2.4, elbF: 0.45, sword: -2.55, armB: 0.6, elbB: 0.5, eye: 1 }, easeOutCubic],
        [14, { lean: 0.38, chest: 0.2, head: -0.4, legF: 0.85, kneeF: 0.2, footF: 0.35, legB: -0.7, kneeB: 1.5, armF: -2.45, elbF: 0.4, sword: -2.6, armB: 0.65, elbB: 0.5, eye: 1 }],
        [22, { ...IDLE, eye: 1 }, easeInOut],
      ]);
      ps.ground = p.onGround;
      return ps;
    }
    case 'kick':
      // one leg driven straight down, the other folded, arms flung up for balance
      return track(tA, [
        [0, { ground: false, lean: 0.1, head: 0.1, legF: 1.5, kneeF: 2.1, footF: 0, legB: 0.7, kneeB: 1.9, armF: -1.8, elbF: 0.4, sword: -2.8, armB: -2.2, elbB: 0.3, eye: 1 }],
        [5, { ground: false, lean: -0.1, head: 0.35, legF: 0.35, kneeF: 0.05, footF: -0.1, legB: 1.2, kneeB: 2.1, armF: -2.1, elbF: 0.3, sword: -2.6, armB: -2.4, elbB: 0.3, eye: 1 }, easeOutCubic],
      ]);
    case 'grapple': {
      // the free hand throws, then holds the rope; the body trails it like a pulled kite,
      // knees tucked and the blade held back along the forearm
      const h = p.hook;
      const ax = h ? (h.a.x - p.cx) * p.facing : 1, ay = h ? h.a.y - p.cy : -1;
      const lean = h?.zip ? 0.3 : 0.12;
      const aim = Math.atan2(ax, ay) - lean - 0.1;           // arm angle from "straight down"
      const throwK = h?.zip ? 1 : clamp(tA / T.hookThrowFrames, 0, 1);
      const armB = throwK < 0.35 ? lerp(0.6, -1.2, throwK / 0.35) : lerp(-1.2, aim, easeOutCubic((throwK - 0.35) / 0.65));
      return {
        ...IDLE, lean, chest: 0.15, head: h?.zip ? -0.35 : -0.2,
        armB, elbB: h?.zip ? 0.15 : 0.35,
        armF: -0.5, elbF: 1.2, sword: 2.75,
        legF: h?.zip ? 0.95 : 0.6, kneeF: h?.zip ? 1.7 : 1.0, legB: h?.zip ? -0.2 : -0.35, kneeB: h?.zip ? 1.5 : 0.7,
        eye: 1, ground: p.onGround && !h?.zip,
      };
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
  if (p.sneaking) {
    // heel down softly, roll, pass the other knee through close to the ground
    const phase = p.runPhase, m = clamp(speed / T.sneakSpeed, 0, 1);
    const lf = legCycle(phase), lb = legCycle(phase + 0.5);
    const k = (v: number, rest: number) => rest + (v - rest) * m;
    const b = Math.sin(time * 2.2) * (1 - m);
    return {
      ...SNEAK,
      lean: SNEAK.lean + b * 0.02 + 0.03 * m * Math.cos(phase * Math.PI * 4), chest: SNEAK.chest + b * 0.03,
      legF: k(0.55 + lf.thigh * 0.75, SNEAK.legF), kneeF: k(0.95 + lf.knee * 0.55, SNEAK.kneeF), footF: lf.foot * 0.5 * m,
      legB: k(0.55 + lb.thigh * 0.75, SNEAK.legB), kneeB: k(0.95 + lb.knee * 0.55, SNEAK.kneeB), footB: lb.foot * 0.5 * m,
      armB: SNEAK.armB + lf.swing * 0.2 * m,
    };
  }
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
      lean: 0.18 + 0.22 * amp + 0.03 * Math.cos(2 * a),
      chest: 0.06 + 0.03 * Math.cos(2 * a),
      head: -0.28 - 0.12 * amp,
      legF: k(lf.thigh, 0.1), kneeF: k(lf.knee, 0.35), footF: lf.foot * amp,
      legB: k(lb.thigh, 0.1), kneeB: k(lb.knee, 0.35), footB: lb.foot * amp,
      // sword arm: blade carried low and back, a little counter-swing
      armF: -0.7 - 0.18 * amp - 0.14 * amp * lf.swing, elbF: 0.35, sword: 2.74 - 0.05 * lf.swing,
      // free (far) arm swings with the near leg, i.e. against the far leg
      armB: 0.15 + 0.75 * amp * lf.swing, elbB: 0.9 + 0.35 * Math.max(0, lf.swing),
      bob: -1.4 * amp * flight,
    });
  }
  // idle: coiled breathing; the head and free arm drift, weight settles
  const b = Math.sin(time * Math.PI * 0.9);
  const b2 = Math.sin(time * Math.PI * 0.37 + 1.3);
  const at = mixPose(STAND, IDLE, easeInOut(p.ready));
  return {
    ...at,
    chest: at.chest + b * 0.045,
    head: at.head + b * 0.03 + b2 * 0.06,
    lean: at.lean + b2 * 0.02,
    armF: at.armF + b * 0.04,
    elbF: at.elbF - b * 0.05,
    sword: at.sword + b * 0.05,
    armB: at.armB - b * 0.05 + b2 * 0.04,
    kneeF: at.kneeF + b * 0.04,
    kneeB: at.kneeB + b * 0.04,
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
