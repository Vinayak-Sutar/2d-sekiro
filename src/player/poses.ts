import { T } from '../tuning';
import { clamp, easeInOut, easeOutCubic, lerp } from '../core/math';
import { IDLE, Key, Pose, mixPose, pose, track } from './monkeyRig';
import { ATTACKS, DRIVE, attackPose } from './combat';
import { READY_HIP, READY_LIFT } from '../character/gait';
import { DIM, legIK } from '../character/skeleton';
import { divePose, mountPose } from './mount';
import type { Player } from './player';
import { drawing } from '../enemies/keyed';

/**
 * Picks Sen's pose for the current state.
 *
 * Timing: T.locoFps / T.actionFps control "drawing on 2s". At 60 they sample every frame — the clean
 * silhouette style reads best fully smooth; lower them for a choppier hand-drawn feel.
 * `raw` = true always samples smoothly (sword smear sub-samples).
 */
const snap = (t: number, fps: number, raw: boolean) => (raw || fps >= 60 ? t : Math.floor(t / (60 / fps)) * (60 / fps));

const smooth = (t: number) => { const u = clamp(t, 0, 1); return u * u * (3 - 2 * u); };

// ── airborne
/** take-off: a kalari leap. The front knee drives to the chest, the push-off leg stretches long behind, the free arm thrown up for height */
export const JUMP = pose({
  ground: false, lean: 0.08, chest: -0.16, head: 0.1,
  legF: 1.5, kneeF: 1.75, footF: 0.5, legB: -0.62, kneeB: 0.1, footB: 1.1,
  armF: -0.55, elbF: 0.2, sword: 2.45, armB: 2.2, elbB: 0.45, twist: -0.8, pelv: 0.95,
});
/** apex: gathered over the top like a cat, both knees up, the free arm folded in to the chest, the blade level behind */
export const APEX = pose({
  ground: false, lean: 0.4, chest: 0.2, head: -0.3,
  legF: 1.55, kneeF: 1.95, footF: 0.5, legB: 0.35, kneeB: 1.75, footB: 0.9,
  armF: -1.0, elbF: 0.5, sword: 2.95, armB: 0.75, elbB: 1.65, twist: -0.6, pelv: 0.8,
});
/** the middle of a somersault: folded tight round the knees, the blade held in along the back */
export const TUCKED = pose({
  ground: false, lean: 0.75, chest: 0.4, head: 0.1,
  legF: 1.65, kneeF: 1.9, footF: 0.4, legB: 1.3, kneeB: 1.8, footB: 0.5,
  armF: -0.5, elbF: 0.6, sword: 2.85, armB: 0.9, elbB: 1.1, twist: -0.2, pelv: 0.4,
});
/** the same backwards, off somebody's back: knees drawn right up, the free hand on the shins, the chin in */
const TUCKED_BACK = pose({
  ground: false, lean: 0.12, chest: 0.42, head: -0.35,
  legF: 2.15, kneeF: 2.3, footF: 0.7, legB: 1.95, kneeB: 2.25, footB: 0.7,
  armF: -0.35, elbF: 0.5, sword: 2.7, armB: 1.35, elbB: 0.35, twist: -0.3, pelv: 0.4,
});
/** falling: opened out again, one leg long under him and the other trailing, both arms carried up by the air, the blade high behind */
export const FALL = pose({
  ground: false, lean: 0.16, chest: -0.04, head: 0.06,
  legF: 0.62, kneeF: 0.42, footF: 0.35, legB: -0.38, kneeB: 0.95, footB: 0.8,
  armF: -1.4, elbF: 0.35, sword: 3.4, armB: 1.55, elbB: 0.5, twist: -0.75, pelv: 0.75,
});
// The same leap from a standstill: straight up, one knee raised, the other leg long down to the toes.
const RISE_UP = pose({
  ground: false, lean: -0.02, chest: -0.16, head: 0.14,
  legF: 1.15, kneeF: 1.7, footF: 0.6, legB: -0.1, kneeB: 0.06, footB: 1.2,
  armF: -0.45, elbF: 0.2, sword: 2.4, armB: 2.3, elbB: 0.4, twist: -0.7, pelv: 0.6,
});
const HANG_UP = pose({
  ground: false, lean: 0.28, chest: 0.18, head: -0.18,
  legF: 1.35, kneeF: 1.95, footF: 0.5, legB: 0.62, kneeB: 1.7, footB: 0.8,
  armF: -0.95, elbF: 0.5, sword: 2.85, armB: 0.7, elbB: 1.6, twist: -0.6, pelv: 0.5,
});
const DROP_DOWN = pose({
  ground: false, lean: 0.08, chest: -0.04, head: 0.14,
  legF: 0.62, kneeF: 0.85, footF: 0.5, legB: -0.12, kneeB: 0.42, footB: 0.8,
  armF: -1.45, elbF: 0.35, sword: 3.35, armB: 1.6, elbB: 0.5, twist: -0.7, pelv: 0.5,
});
/** the first frames off the ground: the push still running through the leg, down to the toes */
const PUSH = pose({
  ground: false, lean: 0.3, chest: -0.04, head: -0.06,
  legF: 1.25, kneeF: 1.5, footF: 0.4, legB: -0.85, kneeB: 0.03, footB: 1.2,
  armF: -0.4, elbF: 0.2, sword: 2.5, armB: 1.3, elbB: 0.8, twist: -0.6, pelv: 0.95,
});
const PUSH_UP = pose({
  ground: false, lean: 0.06, chest: -0.08, head: 0.06,
  legF: 0.45, kneeF: 0.7, footF: 1.0, legB: -0.12, kneeB: 0.03, footB: 1.2,
  armF: -0.3, elbF: 0.2, sword: 2.5, armB: 1.5, elbB: 0.8, twist: -0.6, pelv: 0.5,
});
/** the last frames before the ground: he sees it coming and reaches for it, running or straight down */
const REACH = pose({
  ground: false, lean: 0.2, chest: 0.08, head: 0.0,
  legF: 0.78, kneeF: 0.4, footF: 0.05, legB: -0.3, kneeB: 0.85, footB: 0.7,
  armF: -1.15, elbF: 0.3, sword: 3.15, armB: 1.15, elbB: 0.7, twist: -0.7, pelv: 0.8,
});
const REACH_DOWN = pose({
  ground: false, lean: 0.18, chest: 0.08, head: 0.04,
  legF: 0.5, kneeF: 0.6, footF: 0.1, legB: -0.25, kneeB: 0.45, footB: 0.35,
  armF: -1.05, elbF: 0.3, sword: 3.05, armB: 1.05, elbB: 0.75, twist: -0.7, pelv: 0.55,
});
/** the three-point landing, only after a long drop: one knee down, free hand to the ground, blade flung back */
export const LAND = pose({
  lean: 0.8, chest: 0.3, head: -0.62,
  legF: 1.25, kneeF: 2.15, legB: -0.35, kneeB: 2.0,
  armF: -1.2, elbF: 0.1, sword: 3.3, armB: 0.35, elbB: 0.1, eye: 1, twist: -0.6, pelv: 0.6,
});
/**
 * Wall hold: he hangs from the side of it by one hand. He is drawn facing the wall (`Player.bodyFacing`): the balls of
 * both feet are planted on it, the far arm is straight and takes his weight, and he leans back off it with the blade held
 * out behind, over the drop, while his head turns to watch below. The feet and the hand are aimed at the wall
 * itself (see `cling`), so they stay on it however he breathes and slides.
 */
export const CLING = pose({
  ground: false, lean: -0.32, chest: 0.3, head: 0.08,
  armF: -1.0, elbF: 0.3, sword: 2.66, twist: -1.05, pelv: 0.9, roll: 1, eye: 1,
});
/** `t` frames on the wall, `slide` 0..1 how fast he is going down it */
function cling(t: number, time: number, slide: number): Pose {
  const { THIGH, SHIN, ANKLE, UARM, FARM } = DIM, full = THIGH + SHIN + ANKLE, wall = 7;
  // the catch: he folds up against it, then his weight swings back out on the arm and settles
  const hit = Math.exp(-t / 5.5) * Math.cos(t / 6), b = Math.sin(time * 2.2);
  const p: Pose = { ...CLING };
  p.lean += 0.42 * hit - 0.015 * b - 0.05 * slide;
  p.chest += 0.2 * hit + 0.025 * b;
  p.hipX = -6.9 + 3.6 * hit - 0.2 * b - 0.6 * slide;
  p.lift = 13.2 + 2.6 * hit + 0.2 * b - 0.6 * slide - full;
  p.armF += 0.5 * hit + 0.03 * b - 0.35 * slide; p.sword += -0.25 * hit + 0.03 * b + 0.3 * slide;
  // one foot high under him, the other long and low; sliding, the low leg is run out to brake
  legIK(p, true, wall - 2.7, -7.4, -1.2, full);
  legIK(p, false, wall - 2.6, 0.4 + 1.6 * slide, -1.15, full);
  // the far hand, hooked over the edge of it (`solve` puts the shoulder here)
  const up = p.lean + p.chest, ux = Math.sin(up), uy = -Math.cos(up), off = -0.1 - 2.1 * p.twist;
  const shX = p.hipX + Math.sin(p.lean) * DIM.SPINE_LOW + ux * (DIM.SPINE_UP - 0.4) - uy * off, shY = -full - p.lift - Math.cos(p.lean) * DIM.SPINE_LOW + uy * (DIM.SPINE_UP - 0.4) + ux * off;
  const dx = wall + 1.5 - shX, dy = -31 - 1.5 * slide - shY, d = clamp(Math.hypot(dx, dy), 4, UARM + FARM - 0.1);
  const al = Math.acos((UARM * UARM + d * d - FARM * FARM) / (2 * UARM * d)), be = Math.acos((FARM * FARM + d * d - UARM * UARM) / (2 * FARM * d));
  p.armB = Math.atan2(dx, dy) - al; p.elbB = al + be;
  return p;
}
/** dash: one long low bound: torso thrown forward, both arms swept back, blade trailing level */
export const DASH = pose({
  ground: false, lift: -4.6, lean: 1.0, chest: 0.12, head: -0.5,
  legF: 1.2, kneeF: 1.1, footF: 0.5, legB: -0.95, kneeB: 0.2, footB: 1.1,
  armF: -0.95, elbF: 0.05, sword: 3.08, armB: -1.2, elbB: 0.15, eye: 1, twist: -0.4, pelv: 0.9,
});
export const HURT = pose({
  ground: false, lean: -0.45, chest: -0.15, head: 0.35,
  legF: 0.7, kneeF: 0.9, legB: -0.5, kneeB: 0.4, footF: 0.5, footB: 0.5,
  armF: -0.9, elbF: 0.4, sword: -2.2, armB: -2.3, elbB: 0.3, eye: 3, rot: -0.2,
});
export const DEAD = pose({ ground: false, rot: -1.45, lift: -21, eye: 2, legF: 0.3, kneeF: 0.3, legB: 0.1, kneeB: 0.3, armF: 0.2, elbF: 0.12, armB: -0.3, sword: 1.5, tailUp: 0 });
/** at ease: upright and still, the blade hanging down and away behind */
export const STAND = pose({
  lean: 0.0, chest: -0.03, head: 0.05,
  armF: -0.2, elbF: 0.16, sword: 2.68, armB: 0.1, elbB: 0.16,
  legF: 0.28, kneeF: 0.2, legB: -0.16, kneeB: 0.14, twist: -0.75, pelv: 0.35,
});
/** sneak: folded low, blade tucked flat behind */
export const SNEAK = pose({
  lean: 0.62, chest: 0.22, head: -0.55,
  armF: -0.8, elbF: 0.5, sword: 2.98, armB: 0.6, elbB: 0.7,
  legF: 1.15, kneeF: 1.6, legB: 0.1, kneeB: 1.35, eye: 1, twist: -0.3,
});
/** guard: both hands before the chest, the blade standing between him and the blow */
export const GUARD = pose({
  lean: 0.04, chest: 0.05, head: -0.08,
  armF: 0.85, elbF: 1.15, sword: -1.2, edge: 1, two: 1,
  legF: 0.6, kneeF: 0.85, legB: -0.55, kneeB: 0.6, eye: 1, twist: -0.1,
});

/**
 * Deflects come in three shapes, taken in turn, so a string of them reads as a string: beat it up and away,
 * turn it down past the knee, catch it on the upright blade. Each ends in the guard, ready for the next.
 */
/** the high guard: the blade held flat over the head, edge up, the eyes on what falls */
export const HIGH_GUARD = pose({
  ...GUARD, lean: -0.05, chest: -0.08, head: 0.32,
  armF: 2.55, elbF: 0.8, sword: -2.8, edge: 1, two: 1, twist: 0.2,
});
const HIGH_DEFLECT: Key[] = [ // the shot struck up and away over the shoulder
  [0, { ...HIGH_GUARD, lean: -0.12, head: 0.38, armF: 2.85, elbF: 0.45, sword: -2.25, twist: 0.5 }],
  [4, { ...HIGH_GUARD, lean: -0.08, armF: 2.7, elbF: 0.6, sword: -2.5 }],
  [13, HIGH_GUARD, easeInOut],
];

const DEFLECTS: Key[][] = [
  // the first key is the clash itself: the frame that freezes
  [ // beaten up and away
    [0, { ...GUARD, lean: -0.14, chest: -0.06, head: 0.06, armF: 1.95, elbF: 0.45, sword: -0.55, twist: 0.7, legF: 0.75, kneeF: 0.7, legB: -0.6, kneeB: 0.65 }],
    [4, { ...GUARD, lean: -0.1, armF: 1.8, elbF: 0.6, sword: -0.75, twist: 0.5, legF: 0.72, kneeF: 0.75 }],
    [13, GUARD, easeInOut],
  ],
  [ // turned down past the knee
    [0, { ...GUARD, lean: 0.34, chest: 0.16, head: -0.2, armF: 0.6, elbF: 0.35, sword: 0.42, twist: 0.6, legF: 0.95, kneeF: 1.2, legB: -0.75, kneeB: 0.4 }],
    [4, { ...GUARD, lean: 0.28, chest: 0.14, head: -0.16, armF: 0.65, elbF: 0.5, sword: 0.2, twist: 0.5, legF: 0.9, kneeF: 1.15, legB: -0.7, kneeB: 0.45 }],
    [13, GUARD, easeInOut],
  ],
  [ // caught on the upright blade, shoulder behind it
    [0, { ...GUARD, lean: 0.18, chest: 0.08, armF: 1.1, elbF: 1.15, sword: -1.75, twist: -0.6, legF: 0.85, kneeF: 1.15, legB: -0.7, kneeB: 0.35 }],
    [4, { ...GUARD, lean: 0.14, armF: 1.05, elbF: 1.15, sword: -1.6, twist: -0.5, legF: 0.8, kneeF: 1.05, legB: -0.65, kneeB: 0.4 }],
    [13, GUARD, easeInOut],
  ],
];
export const DEFLECT_FRAMES = 13;
function deflectPose(p: Player): Pose {
  const ps = track(DEFLECT_FRAMES - p.flourish, p.guardHigh ? HIGH_DEFLECT : DEFLECTS[p.deflectN % DEFLECTS.length]);
  ps.ground = p.onGround;
  return ps;
}
/** his own blade turned aside: knocked up and back for a moment, feet still under him */
const RECOIL = pose({
  lean: -0.16, chest: -0.08, head: 0.1, armF: 1.9, elbF: 0.7, sword: -1.5, edge: 1, two: 1,
  legF: 0.55, kneeF: 0.6, legB: -0.65, kneeB: 0.6, eye: 1, twist: -0.4,
});

/** Hips through a cut: sink back and load, drive through the strike, stay down a moment, rise into the ready stance. */
function driveHips(ps: Pose, name: keyof typeof ATTACKS, t: number): Pose {
  const d = DRIVE[name], a = ATTACKS[name];
  if (!d) return ps;
  const load = smooth(t / (a.startup * 0.75)), hit = easeOutCubic(clamp((t - a.startup + 1) / 4, 0, 1));
  const back = smooth((t - a.startup - a.active - a.recovery * 0.15) / (a.recovery * 0.85));
  const go = (ready: number, l: number, h: number) => lerp(lerp(lerp(ready, l, load), h, hit), ready, back);
  return { ...ps, ground: false, lift: go(READY_HIP, d.load[0], d.hit[0]) - READY_HIP + READY_LIFT, hipX: go(0.2, d.load[1], d.hit[1]) };
}

/** Carry the cuts and guards on a straight back: the drive comes from the legs and hips, not from folding over. The gaze stays put. */
function upright(ps: Pose, k = 0.62): Pose {
  const lean = ps.lean > 0 ? ps.lean * k : ps.lean, chest = ps.chest > 0 ? ps.chest * 0.35 : ps.chest;
  return { ...ps, lean, chest, head: ps.head + (ps.lean + ps.chest - lean - chest) * 0.55 };
}

export function computePose(p: Player, raw: boolean, tOverride?: number): Pose {
  const ps = statePose(p, raw, tOverride);
  return p.state === 'attack' || p.state === 'parry' || p.state === 'normal' ? upright(ps, p.atk?.name === 'thrust' && p.state === 'attack' ? 0.75 : 0.62)
    : p.state === 'dash' ? upright(ps, 0.78) : ps;
}

function statePose(p: Player, raw: boolean, tOverride?: number): Pose {
  const tA = snap(tOverride ?? p.t, T.actionFps, raw);
  switch (p.state) {
    case 'attack':
      return p.onGround ? driveHips(attackPose(p.atk!.name, tA, p.atk!), p.atk!.name, tA) : attackPose(p.atk!.name, tA, p.atk!);
    case 'skill':
      return p.skill!.pose(p, tA);
    case 'parry': {
      if (p.flourish > 0) return deflectPose(p);
      if (p.blockStun > 0) return p.guardHigh ? { ...HIGH_GUARD, lean: -0.14, armF: 2.35, elbF: 1.0, ground: p.onGround } : { ...GUARD, lean: -0.22, head: 0.1, armF: 0.7, elbF: 1.35, sword: -1.4, ground: p.onGround };
      if (p.guardHigh) {
        const high = track(tA, [
          [0, { ...HIGH_GUARD, armF: 2.1, elbF: 1.0, sword: -2.2 }],
          [3, HIGH_GUARD, easeOutCubic],
          [T.blockFrames, HIGH_GUARD],
          [T.blockFrames + T.parryWhiffRecovery, { ...GUARD, lean: 0.2, armF: 0.2, elbF: 0.7, sword: 0.3 }, easeInOut],
        ]);
        high.ground = p.onGround;
        return high;
      }
      const guard = track(tA, [
        [0, { ...GUARD, lean: 0.12, armF: 0.6, elbF: 1.0, sword: -0.8 }],
        [2, GUARD, easeOutCubic],
        [T.blockFrames, GUARD],
        [T.blockFrames + T.parryWhiffRecovery, { ...GUARD, lean: 0.2, armF: 0.2, elbF: 0.7, sword: 0.3 }, easeInOut],
      ]);
      guard.ground = p.onGround;
      return guard;
    }
    case 'dash':
      // push off, stretch out flat, then the front foot reaches for the ground
      return track(tA, [
        [0, { ...DASH, lift: -5.5, lean: 0.8, legF: 1.05, kneeF: 1.3, legB: -0.7, kneeB: 0.12 }],
        [4, DASH, easeOutCubic],
        [T.dashFrames, { ...DASH, lift: -4.2, lean: 0.72, legF: 0.95, kneeF: 0.75, footF: 0, legB: -0.5, kneeB: 0.8, armF: -0.8, armB: -0.7 }, easeInOut],
      ]);
    case 'hurt':
      return p.recoiling ? { ...RECOIL, ground: p.onGround } : HURT;
    case 'deathblow':
      if (p.kill) return drawing(p.kill.def.hero, tA, true);
      if (p.silent === 'above') {
        return track(tA, [
          // the point leads: hilt held high at the chest, then driven down with both hands
          [0, { ground: false, lean: 0.1, head: 0.15, legF: 1.3, kneeF: 2.0, legB: 0.6, kneeB: 1.9, armF: 0.9, elbF: 1.0, sword: 1.1, edge: -1, two: 1, eye: 1 }],
          [11, { ground: false, lean: 0.12, head: 0.2, legF: 1.1, kneeF: 1.8, legB: 0.5, kneeB: 1.8, armF: 1.2, elbF: 0.95, sword: 1.4, edge: -1, two: 1, eye: 1 }, easeInOut],
          [14, { ground: false, lean: 0.75, head: 0.1, legF: 1.2, kneeF: 1.7, legB: -0.1, kneeB: 1.3, armF: 0.35, elbF: 0.1, sword: 1.5, edge: -1, two: 1, eye: 1 }, easeOutCubic],
          [24, { ground: false, lean: 0.7, head: 0.05, legF: 1.15, kneeF: 1.8, legB: -0.1, kneeB: 1.3, armF: 0.35, elbF: 0.15, sword: 1.5, edge: -1, two: 1, eye: 1 }],
          [30, { ...IDLE, eye: 1 }, easeInOut],
        ]);
      }
      if (p.silent) {
        // close in low, hand over the mouth, the blade straight through, a held beat, then drawn out and flicked clean
        const ps = track(tA, [
          [0, { ...SNEAK }],
          [4, { ...SNEAK, lean: 0.42, armF: -0.95, elbF: 1.2, sword: 1.75, fore: 0.75, armB: 1.1 }],
          [8, { lean: 0.3, chest: 0.1, head: -0.1, legF: 0.7, kneeF: 1.0, legB: -0.5, kneeB: 0.6, armB: 1.5, elbB: 0.5, armF: -1.15, elbF: 1.75, sword: 0.05, eye: 1 }, easeOutCubic],
          [12, { lean: 0.12, chest: 0.0, head: 0.05, legF: 0.6, kneeF: 0.8, legB: -0.5, kneeB: 0.5, armB: 1.95, elbB: 0.75, armF: -1.35, elbF: 1.85, sword: 0.05, eye: 1 }, easeInOut],
          [14, { lean: 0.34, chest: 0.1, head: -0.1, legF: 0.85, kneeF: 0.95, legB: -0.7, kneeB: 0.2, armB: 1.75, elbB: 0.95, armF: 1.0, elbF: 0.35, sword: -0.05, eye: 1 }, easeOutCubic],
          [25, { lean: 0.3, chest: 0.12, head: 0.05, legF: 0.8, kneeF: 0.95, legB: -0.65, kneeB: 0.25, armB: 1.7, elbB: 1.0, armF: 0.95, elbF: 0.4, sword: -0.05, eye: 1 }],
          [30, { lean: 0.05, armF: -0.6, elbF: 1.2, sword: 0.35, armB: 0.6, elbB: 0.9, legF: 0.5, kneeF: 0.6, legB: -0.45, kneeB: 0.3, eye: 1 }, easeOutCubic],
          [35, { ...STAND, armF: 0.75, elbF: 0.2, sword: 0.75, eye: 1 }, easeOutCubic],
          [39, { ...STAND, armF: 0.25, elbF: 0.25, sword: 1.7, fore: 0.7, eye: 1 }],
          [44, { ...STAND, eye: 1 }, easeInOut],
        ]);
        ps.ground = p.onGround;
        return ps;
      }
      // the approach is the heavy slash's held coil; the cut lands on frame 13
      return { ...attackPose('slash3', tA), ground: p.onGround };
    case 'mikiri': {
      // 1. he slips aside, knee high, and the point passes him  2. the foot drives it into the ground
      // 3. he stands on it, low over the foe, the blade already coiled at his shoulder
      // (4. a long weapon pinned: he cuts down from that coil at its owner, still standing on the shaft)
      if (p.pinCut) {
        const ps = track(tA, [
          [0, { lean: -0.12, chest: -0.05, head: 0.0, legF: 1.3, kneeF: 1.7, footF: 0.2, legB: -0.3, kneeB: 0.5, armF: -0.6, elbF: 0.4, sword: 2.75, armB: 0.9, elbB: 0.5, eye: 1 }],
          [4, { lean: -0.3, chest: -0.08, head: 0.12, legF: 1.95, kneeF: 2.05, footF: 0.05, legB: -0.32, kneeB: 0.35, armF: -1.0, elbF: 0.5, sword: 3.0, armB: 1.5, elbB: 0.25, twist: -1, eye: 1 }, easeOutCubic],
          [T.mikiriStomp, { lean: 0.5, chest: 0.24, head: -0.5, legF: 1.0, kneeF: 0.75, footF: 0.1, legB: -0.75, kneeB: 0.3, armF: 2.4, elbF: 1.45, sword: -2.5, edge: 1, two: 1, twist: -0.5, eye: 1 }, easeOutCubic],
          [T.mikiriCut - 3, { lean: 0.38, chest: 0.16, head: -0.42, legF: 1.08, kneeF: 0.95, footF: 0.1, legB: -0.75, kneeB: 0.35, armF: 2.85, elbF: 1.1, sword: -2.75, edge: 1, two: 1, twist: -0.7, eye: 1 }, easeInOut],
          [T.mikiriCut, { lean: 0.72, chest: 0.3, head: -0.6, legF: 1.1, kneeF: 1.0, footF: 0.1, legB: -0.8, kneeB: 0.4, armF: 1.3, elbF: 0.15, sword: 0.55, edge: 1, two: 1, twist: 0.5, eye: 1 }, easeOutCubic],
          [T.mikiriCut + 7, { lean: 0.7, chest: 0.3, head: -0.56, legF: 1.08, kneeF: 0.98, footF: 0.1, legB: -0.8, kneeB: 0.4, armF: 0.85, elbF: 0.25, sword: 0.95, edge: 1, two: 1, twist: 0.4, eye: 1 }],
          [T.mikiriFrames, { ...GUARD }, easeInOut],
        ]);
        ps.ground = p.onGround;
        return ps;
      }
      const ps = track(tA, [
        [0, { lean: -0.12, chest: -0.05, head: 0.0, legF: 1.3, kneeF: 1.7, footF: 0.2, legB: -0.3, kneeB: 0.5, armF: -0.6, elbF: 0.4, sword: 2.75, armB: 0.9, elbB: 0.5, eye: 1 }],
        [4, { lean: -0.3, chest: -0.08, head: 0.12, legF: 1.95, kneeF: 2.05, footF: 0.05, legB: -0.32, kneeB: 0.35, armF: -1.0, elbF: 0.5, sword: 3.0, armB: 1.5, elbB: 0.25, twist: -1, eye: 1 }, easeOutCubic],
        [T.mikiriStomp, { lean: 0.5, chest: 0.24, head: -0.5, legF: 1.0, kneeF: 0.75, footF: 0.1, legB: -0.75, kneeB: 0.3, armF: 2.4, elbF: 1.45, sword: -2.5, edge: 1, two: 1, twist: -0.5, eye: 1 }, easeOutCubic],
        [T.mikiriStomp + 3, { lean: 0.56, chest: 0.28, head: -0.55, legF: 1.08, kneeF: 0.95, footF: 0.1, legB: -0.75, kneeB: 0.35, armF: 2.45, elbF: 1.5, sword: -2.6, edge: 1, two: 1, twist: -0.6, eye: 1 }],
        [24, { lean: 0.5, chest: 0.24, head: -0.5, legF: 1.04, kneeF: 0.9, footF: 0.1, legB: -0.75, kneeB: 0.35, armF: 2.4, elbF: 1.5, sword: -2.55, edge: 1, two: 1, twist: -0.6, eye: 1 }],
        [T.mikiriFrames, { ...GUARD }, easeInOut],
      ]);
      ps.ground = p.onGround;
      return ps;
    }
    case 'kick': return mountPose(p.mounting?.style ?? 'heel', tA);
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
    case 'dead': {
      const k = clamp(snap(p.t, T.actionFps, raw) / 24, 0, 1);
      // the blade topples forward over him, never down through the ground
      return { ...mixPose(HURT, DEAD, k), sword: HURT.sword + (DEAD.sword - HURT.sword) * k };
    }
    default:
      return locomotion(p, raw);
  }
}

/**
 * In the water. Going nowhere he treads it, upright, hands sculling. Going somewhere he lies along his way: the free arm
 * reaches, pulls down past the hip and comes forward again close to the body; the sword arm trails, blade back along
 * his side; the legs beat behind him, from the hip, one a little after the other.
 */
function swimPose(p: Player, time: number): Pose {
  const k = smooth(p.swimK), s = (p.stroke % 1) * Math.PI * 2, tr = time * 3.1;
  const pull = Math.sin(s), arm = 1.5 + 1.25 * Math.cos(s); // 2.75 = straight ahead over his head, 0.25 = by the hip
  const tread: Pose = { ...IDLE, ground: false, lean: 0.1, chest: 0.06, head: -0.1, legF: 0.62 + 0.3 * Math.sin(tr), kneeF: 0.95 - 0.35 * Math.cos(tr), legB: 0.02 - 0.3 * Math.sin(tr), kneeB: 0.85 + 0.35 * Math.cos(tr), footF: 0.8, footB: 0.8, armF: -0.55 + 0.14 * Math.sin(tr), elbF: 0.7, sword: 2.5, armB: 1.0 + 0.3 * Math.sin(tr + 0.6), elbB: 0.75 + 0.3 * Math.cos(tr), twist: -0.3, pelv: 0.3 };
  const kick = Math.sin(s * 2), flow: Pose = { ...IDLE, ground: false, lean: 0.05, chest: -0.05 + 0.05 * pull, head: -0.34, legF: 0.08 + 0.34 * kick, kneeF: 0.24 + 0.24 * Math.max(0, -kick), legB: -0.02 - 0.34 * kick, kneeB: 0.24 + 0.24 * Math.max(0, kick), footF: 1.1, footB: 1.1, armF: -0.18 + 0.06 * pull, elbF: 0.14, sword: 1.66, edge: -1, armB: arm, elbB: 0.25 + 0.85 * Math.max(0, -pull), twist: -0.35 + 0.3 * pull, pelv: 0.25 - 0.12 * pull, eye: 0 };
  const ps = mixPose(tread, flow, k); ps.rot = p.swimA * k + 0.03 * Math.sin(tr) * (1 - k); ps.lift = Math.sin(tr) * 0.8 * (1 - k) + (p.diving ? 0 : -3 * k + Math.sin(s) * 0.9 * k);
  return ps;
}

function locomotion(p: Player, raw: boolean): Pose {
  if (p.flourish > 0) return deflectPose(p);

  const time = snap(p.animClock, T.locoFps, raw) / 60;
  if (p.clinging) {
    return cling(p.gripT, time, clamp(p.vy / 160, 0, 1));
  }
  if (p.diving || (p.afloat && p.onGround)) return swimPose(p, time);
  if (!p.onGround) {
    // Three things shape a leap: where it is in its arc, whether he is travelling, and how near the ground is.
    const k = p.airK, run = smooth(p.airRun);
    const arc = (a: Pose, b: Pose, c: Pose) => (k < 0.5 ? mixPose(a, b, smooth(k / 0.5)) : mixPose(b, c, smooth((k - 0.5) / 0.5)));
    let ps = mixPose(arc(RISE_UP, HANG_UP, DROP_DOWN), arc(JUMP, APEX, FALL), run);
    const push = 1 - smooth((p.airT - 2) / 7);
    if (push > 0) ps = mixPose(ps, mixPose(PUSH_UP, PUSH, run), push);
    if (p.airNear > 0) ps = mixPose(ps, mixPose(REACH_DOWN, REACH, run), smooth(p.airNear));
    if (p.dive > 0) ps = mixPose(ps, divePose(p.diveAs), smooth(p.dive));
    // a long drop: the arms are carried up by the air and waver
    const rush = smooth((p.vy - 260) / 240) * (1 - p.airNear) * (1 - p.dive);
    ps.armB += rush * (0.45 + 0.06 * Math.sin(time * 15)); ps.armF -= rush * (0.2 + 0.05 * Math.sin(time * 13 + 1));
    // steering: he leans the way he is being turned, and the legs trail
    ps.lean += 0.16 * p.airPull; ps.legF -= 0.14 * p.airPull; ps.legB -= 0.14 * p.airPull;
    if (p.flipT > 0) {
      // a somersault: fold tight, over once, and open again well before the ground
      const f = 1 - p.flipT / p.flipLen;
      ps = mixPose(ps, p.flipDir < 0 ? TUCKED_BACK : TUCKED, smooth(Math.min(f / (p.flipDir < 0 ? 0.16 : 0.25), (1 - f) / 0.4)));
      ps.rot = smooth(f) * Math.PI * 2 * p.flipDir;
    }
    return ps;
  }
  if (p.landT > 0) return LAND;

  return { ...STAND }; // feet on the ground: Gait drives the pose (see Player.animate)
}
