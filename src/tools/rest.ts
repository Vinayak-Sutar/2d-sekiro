import { approach, clamp, easeInOut } from '../core/math';
import { sfx } from '../core/audio';
import { input } from '../core/input';
import { Key, drawing } from '../enemies/keyed';
import type { Pose } from '../player/monkeyRig';
import { CALM, begin, seg } from '../skills/cast';
import type { SkillDef } from '../skills/skill';
import type { Action } from '../core/input';

const DOWN = 34, REFILL = 46, UP = 26, DT = 1 / 60;
/** How far from the fire he sits down. */
export const SEAT = 33;
const WAKE: Action[] = ['up', 'left', 'right', 'jump', 'attack', 'dash', 'parry', 'heal'];

const STAND: Partial<Pose> = { ...CALM, head: 0.1 };
const LOW: Partial<Pose> = { ...CALM, lean: 0.55, chest: 0.3, head: -0.2, armF: 0.2, elbF: 0.5, armB: -0.5, elbB: 0.2, eye: 0 };
/** One knee up with the arm laid over it, the other leg stretched towards the warmth, the far hand on the ground behind. */
const SIT: Partial<Pose> = { ...CALM, lean: -0.12, chest: 0.2, head: 0.16, twist: -0.1, armF: 1.1, elbF: 0.5, armB: -0.75, elbB: 0.1, eye: 2 };

const keys = (f: number, b: number): Key[] => [
  { t: 0, p: STAND, hip: 19.4, f: [f, 0], b: [b, 0] },
  { t: 14, p: LOW, hip: 13, hx: -4, f: [9, 0], b: [-2, 0], ease: easeInOut },
  { t: DOWN - 6, p: { ...SIT, lean: 0.1, eye: 0 }, hip: 4.2, hx: -10, f: [12, 0.6], b: [-0.5, 0], ease: easeInOut },
  { t: DOWN, p: SIT, hip: 3.3, hx: -10, f: [11.5, 0.4], b: [-1, 0], ease: easeInOut },
];

/** Sitting down by the fire. He stays until a button is pressed. Started by the player when he is beside one (see player.ts). */
export const REST: SkillDef = {
  id: 'rest',
  name: 'Rest',
  hud: 'Rest',
  cost: 0,
  allowAir: false,
  usesSword: false,
  handsFree: true,
  start(p) { begin(p, this); p.skillData.up = 0; p.skillData.lead = 0; sfx.play('cloth'); },
  update(p, w, t) {
    const d = p.skillData, fire = w.shrines.find((s) => s.near(p));
    if (fire) { // to his place, facing it
      const side = Math.sign(p.cx - fire.x) || 1, dx = fire.x + side * SEAT - p.cx;
      p.facing = -side;
      p.vx = t < 16 ? clamp(dx * 9, -120, 120) : approach(p.vx, 0, 2000 * DT);
    } else p.vx = approach(p.vx, 0, 2000 * DT);
    p.applyGravity();
    p.physics(w);
    if (t === DOWN - 6) { sfx.play('land', 0.4); w.particles.dust(p.cx - p.facing * 8, p.y + p.h, 4); }
    if (t === REFILL && fire) w.rest(fire);
    if (!d.up && t > REFILL + 8 && WAKE.some((a) => input.pressed(a))) { d.up = t; sfx.play('cloth'); for (const a of WAKE) input.consume(a); }
    return d.up > 0 && t - d.up >= UP;
  },
  pose(p, t) {
    const d = p.skillData, K = keys(d.front, d.back), at = d.up ? DOWN * (1 - seg(t, d.up, d.up + UP)) : t, out = drawing(K, at, false);
    if (at >= DOWN) { const br = Math.sin(t * 0.045); out.chest += 0.03 * br; out.head += 0.02 * Math.sin(t * 0.045 - 0.5); out.eye = t < REFILL + 30 ? 2 : 0; }
    return out;
  },
};
