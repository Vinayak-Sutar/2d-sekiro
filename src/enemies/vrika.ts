import { Vec, clamp, easeInOut, easeOutCubic, lerp, rand } from '../core/math';
import { sfx } from '../core/audio';
import { input } from '../core/input';
import { T } from '../tuning';
import type { Hitbox, Perilous } from '../combat/hitbox';
import { Ring, SlashArc, TextPop } from '../render/fx';
import { GOLD } from '../render/particles';
import { circle, ellipse, smoothClosed } from '../character/shapes';
import { RimLayer, fillWith, polyFill } from '../character/warrior';
import { Col, DT, Enemy, HitResult } from './enemy';
import { Projectile } from './projectile';
import type { Actor, World } from '../world';

/**
 * Vrika, the Wolf of the Low Tide: a temple guard cursed into the wolf, who comes out of the sea on nights of
 * the full moon. Iron cuffs still on his wrists, the rag of a saffron dhoti at his hips.
 * The first boss built to the balance sheet (DESIGN.md, "Boss balance ledger").
 *
 * **The look**, drawn in the game's own manner (the Dvarapala's: shapes in rim-lit layers, fine detail lines):
 * lean and sinewy, tapering muscled limbs, arms that hang to his knees, thin legs up on their toes, a deep
 * chest over a narrow waist. Dark umber fur; a heavy mane that flows back from the shoulders in strands
 * tipped with silver; a long wolf's head with tall ears and one glowing almond eye. Nearly twice
 * times Sen's height when he stands, so he's big but still of the same world.
 * Phase 2: the moon turns to blood, the eye goes red, red cracks of the curse open in his chest and arm.
 *
 * **Reading him: the height of his body tells the answer.**
 *  - **He sinks to the ground** (belly and chin down in the sand, arms spread along it, trembling): a heavy low
 *    attack is coming and it can't be guarded (the sign). **Jump it.** Come down on his back and Sen cuts
 *    along it and leaps off: the jump counter, a big piece of his posture and a stagger.
 *  - **He rears up tall with his arms thrown wide** (the sign): the pounce. **Dash away.**
 *  - **An arm cocked behind his head, both arms up, or the head drawn back with the jaws open: deflect.**
 * And one rule for the fight: **while his moonlight is in the air, he does not come in.**
 *
 * | Move              | How it starts                                          | Answer                         |
 * |-------------------|--------------------------------------------------------|--------------------------------|
 * | Rending string    | an arm cocked high behind the head, then the other      | deflect each, on the beat      |
 * | Cleave            | up on his toes, both arms straight up (may hang)        | deflect; at a string's end it staggers him |
 * | Fang lunge (+snap)| head back, jaws wide                                    | deflect (and the snap)         |
 * | Turnabout         | Sen gets behind him: he spins with a backhand           | deflect                        |
 * | Pouncing dive     | he coils, arms up, and springs high onto Sen            | deflect as he lands            |
 * | Tide rake         | sign, sinks to the ground; then one arm sweeps low        | jump (the jump counter)        |
 * | Earth split       | sign, sinks to the ground; then rears and smashes the sand | jump (the counter, or the waves) |
 * | Moon shards       | a leap up to your side; he hangs against the sky         | high guard (Up + toward + deflect) |
 * | Pounce            | sign, rears up tall, arms thrown wide                      | dash away                      |
 * | *P2* Frenzy, Moonfall, the rake's wave, a double dive, a second pounce, strings ending in a pounce or a split |
 */

// ───────────────────────────────────────────── the rig
/** His pose. Local space: feet at 0, x forward, up is minus. Angles in radians. */
export interface WPose {
  hx: number; hy: number;   // the hip
  lean: number;             // torso from upright, forward +
  neck: number;             // neck from upright, forward +
  head: number;             // snout: 0 level, - up, + down
  jaw: number;              // 0 shut .. 1 wide
  ears: number;             // 0 flat back .. 1 pricked
  aF: number; eF: number;   // near arm: from straight down (+ forward), elbow bend
  aB: number; eB: number;
  claw: number;             // 0 curled .. 1 splayed
  fF: number; lF: number;   // near hind paw: x, lift
  fB: number; lB: number;
  tail: number;             // 0 hanging .. 1 high
  bristle: number;          // hackles 0 .. 1
}
interface WKey { t: number; p: Partial<WPose>; ease?: (k: number) => number }

const STALK: WPose = { hx: 0, hy: -29, lean: 0.72, neck: 1.0, head: 0.2, jaw: 0.08, ears: 0.75, aF: 0.38, eF: 0.5, aB: 0.12, eB: 0.55, claw: 0.55, fF: 10, lF: 0, fB: -11, lB: 0, tail: 0.25, bristle: 0.35 };
const HOWL: Partial<WPose> = { hy: -33, lean: 0.12, neck: 0.1, head: -1.3, jaw: 0.8, ears: 0.3, aF: -0.3, eF: 0.5, aB: -0.5, eB: 0.6, claw: 1, fF: 6, fB: -10, tail: 0.1, bristle: 0.9 };
const GUARD: Partial<WPose> = { lean: 0.55, neck: 0.8, head: 0.4, jaw: 0.35, ears: 0.1, aF: 2.0, eF: 1.8, aB: 1.8, eB: 1.85, claw: 0.3, fF: 7, fB: -13, tail: 0.3 };
const STAGGER: Partial<WPose> = { hx: -4, hy: -31, lean: 0.15, neck: 0.35, head: -0.55, jaw: 0.6, ears: 0, aF: -0.9, eF: 0.4, aB: -1.15, eB: 0.4, claw: 1, fF: 5, fB: -15, tail: -0.1 };
const BROKEN: Partial<WPose> = { hx: -2, hy: -15, lean: 0.95, neck: 1.5, head: 0.75, jaw: 0.45, ears: 0, aF: 0.05, eF: 0.2, aB: -0.05, eB: 0.2, claw: 0.3, fF: 11, fB: -13, lB: 0, tail: -0.2, bristle: 0 };
const FELL: Partial<WPose> = { hx: -2, hy: -5, lean: 1.52, neck: 1.6, head: 0.3, jaw: 0.5, ears: 0, aF: 1.6, eF: 0.1, aB: 1.4, eB: 0.2, claw: 0.2, fF: 6, lF: 3, fB: -12, lB: 2, tail: 0, bristle: 0 };
/** **The jump tell**: sunk to the ground, belly and chin in the sand, both arms flat along it ahead of him, claws dug in. */
const LOW: Partial<WPose> = { hx: -4, hy: -20, lean: 1.4, neck: 1.62, head: 0.3, jaw: 0.55, ears: 0, aF: 1.2, eF: 0.3, aB: 0.9, eB: 0.5, claw: 1, fF: 5, lF: 0, fB: -20, lB: 0, tail: -0.05, bristle: 1 };
/** **The dodge tell**: reared up tall, arms thrown wide, front and back, hands open. */
const SPREAD: Partial<WPose> = { hx: -6, hy: -35, lean: -0.05, neck: 0.55, head: 0.1, jaw: 1, ears: 0, aF: 2.05, eF: 0.1, aB: -2.0, eB: 0.1, claw: 1, fF: 8, lF: 0, fB: -14, lB: 0, tail: 1.0, bristle: 1 };
/** coiled to spring, arms up: the dive (deflect) */
const COIL: Partial<WPose> = { hx: -4, hy: -25, lean: 0.45, neck: 0.75, head: 0.0, jaw: 0.8, ears: 0.2, aF: -2.6, eF: 0.4, aB: -2.4, eB: 0.4, claw: 1, fF: 9, fB: -14, tail: 0.7, bristle: 1 };

const SCALE = 1.4;
const FULL_H = 74, LOW_H = 44; // his hurtbox standing, and sunk to the ground (so a jump counter lands on his back)

interface Joints {
  hip: Vec; chest: Vec; nape: Vec; skull: Vec; dir: Vec; up: Vec; jawA: number; u: Vec; f: Vec;
  shF: Vec; elF: Vec; haF: Vec; shB: Vec; elB: Vec; haB: Vec; caF: number; caB: number;
  knF: Vec; hoF: Vec; paF: Vec; knB: Vec; hoB: Vec; paB: Vec;
  tail: Vec[];
}
const V = (x: number, y: number): Vec => ({ x, y });
const add = (a: Vec, b: Vec, k = 1): Vec => ({ x: a.x + b.x * k, y: a.y + b.y * k });
const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y });
const nrm = (v: Vec): Vec => { const l = Math.hypot(v.x, v.y) || 1; return { x: v.x / l, y: v.y / l }; };
const ang = (a: number): Vec => ({ x: Math.sin(a), y: Math.cos(a) }); // from straight down, + forward
const hash = (i: number) => { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

function legIK(hip: Vec, hock: Vec, l1: number, l2: number): Vec {
  const dx = hock.x - hip.x, dy = hock.y - hip.y, d = clamp(Math.hypot(dx, dy), 1, l1 + l2 - 0.01);
  const a = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1)), base = Math.atan2(dy, dx);
  const k = base - a; // the knee goes forward
  return { x: hip.x + Math.cos(k) * l1, y: hip.y + Math.sin(k) * l1 };
}

function solveWolf(p: WPose): Joints {
  const hip = V(p.hx, p.hy), u = V(Math.sin(p.lean), -Math.cos(p.lean)), f = V(Math.cos(p.lean), Math.sin(p.lean));
  const chest = add(hip, u, 22);
  const nape = add(add(chest, V(Math.sin(p.neck), -Math.cos(p.neck)), 10), f, 1);
  const dir = V(Math.cos(p.head), Math.sin(p.head)), up = V(dir.y, -dir.x);
  const skull = add(nape, dir, 4);
  const shF = add(add(chest, f, 3), u, 3), shB = add(add(chest, f, 0), u, 4);
  const elF = add(shF, ang(p.aF), 15), haF = add(elF, ang(p.aF + p.eF), 15);
  const elB = add(shB, ang(p.aB), 15), haB = add(elB, ang(p.aB + p.eB), 15);
  const leg = (fx: number, lift: number, hipX: number) => {
    const pa = V(fx, -lift), ho = V(fx - 5 - lift * 0.15, -lift - 11);
    return { pa, ho, kn: legIK(V(hipX, hip.y), ho, 15.5, 14) };
  };
  const F = leg(p.fF, p.lF, hip.x + 2), B = leg(p.fB, p.lB, hip.x - 2.5);
  const tb = add(add(hip, u, 2), f, -7), tail: Vec[] = [tb];
  for (let i = 1; i <= 5; i++) {
    const a = Math.PI + 0.55 + i * 0.12 - p.tail * (0.8 + i * 0.22) - (p.lean - 0.75) * 0.6; /* hangs, lifts with his mood */
    tail.push(add(tail[i - 1], V(Math.cos(a), -Math.sin(a)), 5.5));
  }
  return { hip, chest, nape, skull, dir, up, u, f, jawA: p.jaw * 0.8, shF, elF, haF, shB, elB, haB, caF: p.aF + p.eF, caB: p.aB + p.eB, knF: F.kn, hoF: F.ho, paF: F.pa, knB: B.kn, hoB: B.ho, paB: B.pa, tail };
}

function mix(a: WPose, b: Partial<WPose>, k: number): WPose {
  const o = { ...a } as Record<string, number>;
  for (const key in b) { const v = (b as Record<string, number>)[key]; o[key] = lerp(o[key], v, k); }
  return o as unknown as WPose;
}
function sample(keys: WKey[], t: number, base: WPose): WPose {
  let p = mix(base, keys[0].p, 1);
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1], b = keys[i];
    if (t <= a.t) break;
    const k = clamp((t - a.t) / Math.max(1, b.t - a.t), 0, 1);
    p = mix(p, b.p, (b.ease ?? easeInOut)(k));
  }
  return p;
}

// ───────────────────────────────────────────── the blows
type BlowName = 'rendR' | 'rendL' | 'cleave' | 'bite' | 'snap' | 'rake' | 'quake' | 'backhand';
interface Blow {
  hit: number;      // the frame it lands as the first blow of a string (its keys are timed to this)
  follow: number;   // ...and as a later blow, on the string's beat
  next: number;     // frames after the hit before the next blow starts
  dmg: number; heavy?: boolean; peril?: Perilous;
  low?: boolean;    // sunk to the ground through the windup: the jump tell
  lunge: number;    // forward speed through the strike
  box: [number, number, number, number]; // ox, oy, w, h (px, feet-relative, facing right)
  arc?: [number, number, number];        // claw marks: a0, a1, height
  hang?: number;    // the chance it hangs at the top before it falls
  sound: 'growl' | 'snarl' | 'sandRake' | null;
  keys: WKey[];
}
const RAISE_R: Partial<WPose> = { hx: -5, hy: -31, lean: 0.38, neck: 0.75, head: 0.0, jaw: 0.55, ears: 0.2, aF: -2.75, eF: 0.95, aB: 0.85, eB: 0.6, claw: 1, fF: 10, fB: -14, tail: 0.5, bristle: 1 };
const RAISE_L: Partial<WPose> = { hx: -5, hy: -31, lean: 0.38, neck: 0.75, head: 0.0, jaw: 0.55, ears: 0.2, aB: -2.75, eB: 0.95, aF: 1.0, eF: 0.6, claw: 1, fF: 10, fB: -14, tail: 0.5, bristle: 1 };
const REND_R: Partial<WPose> = { hx: 7, hy: -25, lean: 1.05, neck: 1.15, head: 0.3, jaw: 0.7, aF: 1.75, eF: 0.05, aB: 0.2, eB: 0.5, fF: 17, fB: -10 };
const REND_L: Partial<WPose> = { hx: 7, hy: -25, lean: 1.05, neck: 1.15, head: 0.3, jaw: 0.7, aB: 1.75, eB: 0.05, aF: 0.4, eF: 0.5, fF: 17, fB: -10 };
/** sinking to the ground and holding there, trembling: shared by both low attacks, so the read is one read */
const SINK: WKey[] = [{ t: 0, p: {} }, { t: 12, p: LOW, ease: easeOutCubic }, { t: 38, p: { ...LOW, hx: -6, hy: -19 } }];
const BLOWS: Record<BlowName, Blow> = {
  // the near arm from high behind the head, down and across
  rendR: {
    hit: 30, follow: 21, next: 12, dmg: 14, lunge: 160, box: [0, -78, 68, 72], arc: [-2.2, 0.9, 42], sound: 'growl',
    keys: [{ t: 0, p: {} }, { t: 16, p: RAISE_R, ease: easeOutCubic }, { t: 26, p: { ...RAISE_R, aF: -2.9, hx: -6 } },
      { t: 31, p: REND_R, ease: easeOutCubic }, { t: 42, p: { ...REND_R, aF: 1.2, eF: 0.4, hx: 5 } }],
  },
  rendL: {
    hit: 30, follow: 20, next: 12, dmg: 14, lunge: 160, box: [0, -78, 68, 72], arc: [-2.2, 0.9, 42], sound: 'growl',
    keys: [{ t: 0, p: {} }, { t: 16, p: RAISE_L, ease: easeOutCubic }, { t: 26, p: { ...RAISE_L, aB: -2.9, hx: -6 } },
      { t: 31, p: REND_L, ease: easeOutCubic }, { t: 42, p: { ...REND_L, aB: 1.2, eB: 0.4, hx: 5 } }],
  },
  // up on his toes with both arms straight up, then down together
  cleave: {
    hit: 42, follow: 32, next: 26, dmg: 20, heavy: true, lunge: 200, box: [-6, -90, 76, 90], arc: [-2.7, 1.25, 48], hang: 0.4, sound: 'growl',
    keys: [{ t: 0, p: {} }, { t: 20, p: { hx: -3, hy: -38, lean: 0.12, neck: 0.45, head: -0.35, jaw: 1, ears: 0.1, aF: -3.05, eF: 0.25, aB: -2.95, eB: 0.3, claw: 1, fF: 6, lF: 2, fB: -11, lB: 3, tail: 0.8, bristle: 1 }, ease: easeOutCubic },
      { t: 36, p: { hy: -39, lean: 0.08, aF: -3.12, aB: -3.05 } },
      { t: 43, p: { hx: 8, hy: -21, lean: 1.18, neck: 1.3, head: 0.5, jaw: 0.6, aF: 1.15, eF: 0.1, aB: 1.05, eB: 0.1, fF: 18, lF: 0, fB: -11, lB: 0 }, ease: easeOutCubic },
      { t: 58, p: { hy: -22, lean: 1.1, aF: 1.0, aB: 0.9 } }, { t: 68, p: { hy: -27, lean: 0.85, aF: 0.5, aB: 0.2, eF: 0.5, eB: 0.6 } }],
  },
  // head pulled back, jaws wide; then across the ground with the teeth
  bite: {
    hit: 36, follow: 28, next: 22, dmg: 20, heavy: true, lunge: 0, box: [4, -52, 64, 36], sound: 'snarl',
    keys: [{ t: 0, p: {} }, { t: 18, p: { hx: -6, hy: -24, lean: 0.8, neck: 0.4, head: -0.55, jaw: 1, ears: 0.05, aF: 0.7, eF: 0.5, aB: 0.4, eB: 0.5, claw: 1, fF: 11, fB: -15, tail: 0.7, bristle: 1 }, ease: easeOutCubic },
      { t: 30, p: { hx: -7, hy: -23, neck: 0.35, head: -0.6 } },
      { t: 35, p: { hx: 10, hy: -26, lean: 1.28, neck: 1.48, head: 0.05, jaw: 1, aF: 1.5, eF: 0.2, aB: 1.3, eB: 0.3, fF: 15, fB: -22, lB: 5, tail: 0.3 }, ease: easeOutCubic },
      { t: 38, p: { jaw: 0.02 } }, { t: 54, p: { hx: 4, hy: -27, lean: 0.95, neck: 1.15, jaw: 0.25, aF: 0.8, aB: 0.5, fF: 10, fB: -12, lB: 0 } }],
  },
  // after a lunge: the jaws again, a short step on
  snap: {
    hit: 16, follow: 16, next: 26, dmg: 12, lunge: 130, box: [4, -52, 56, 36], sound: null,
    keys: [{ t: 0, p: {} }, { t: 9, p: { hx: 2, neck: 1.1, head: -0.3, jaw: 1, lean: 1.0 } }, { t: 17, p: { hx: 9, lean: 1.3, neck: 1.5, head: 0.1, jaw: 0.02 }, ease: easeOutCubic },
      { t: 34, p: { hx: 3, hy: -27, lean: 0.9, neck: 1.1, jaw: 0.2 } }],
  },
  // marked jump: sunk to the ground; then the near arm sweeps round, low, from behind him to far in front
  rake: {
    hit: 46, follow: 46, next: 30, dmg: 22, heavy: true, peril: 'sweep', low: true, lunge: 220, box: [-8, -24, 96, 24], sound: 'sandRake',
    keys: [...SINK, { t: 42, p: { ...LOW, hx: -6, aF: -1.6, eF: 0.1 } },
      { t: 47, p: { hx: 8, hy: -14, lean: 1.42, neck: 1.45, head: 0.15, jaw: 0.9, aF: 1.85, eF: 0.0, aB: 0.9, eB: 0.2, fF: 16, fB: -14, tail: 0.3 }, ease: easeOutCubic },
      { t: 66, p: { hx: 6, hy: -20, lean: 1.2, aF: 1.4, eF: 0.3, aB: 0.8 } }, { t: 78, p: { hy: -27, lean: 0.85, aF: 0.6, aB: 0.3, eF: 0.5 } }],
  },
  // marked jump: sunk to the ground; then up for an instant, and both fists into the sand: it splits both ways
  quake: {
    hit: 48, follow: 48, next: 34, dmg: 22, heavy: true, peril: 'sweep', low: true, lunge: 0, box: [-40, -24, 80, 26], sound: 'sandRake',
    keys: [...SINK, { t: 42, p: { hx: -4, hy: -27, lean: 0.55, neck: 0.8, head: -0.25, jaw: 1, aF: -2.7, eF: 0.4, aB: -2.6, eB: 0.4, fF: 8, fB: -13, tail: 0.6 }, ease: easeOutCubic },
      { t: 45, p: { hy: -28, aF: -2.8, aB: -2.7 } },
      { t: 48, p: { hx: 2, hy: -13, lean: 1.4, neck: 1.45, head: 0.5, jaw: 0.7, aF: 0.95, eF: 0.0, aB: 0.85, eB: 0.0, fF: 12, fB: -15 }, ease: easeOutCubic },
      { t: 70, p: { hy: -16, lean: 1.3 } }, { t: 82, p: { hy: -27, lean: 0.85, aF: 0.5, aB: 0.3, eF: 0.5, eB: 0.5 } }],
  },
  // Sen got behind him: he spins round with the back of the arm
  backhand: {
    hit: 24, follow: 24, next: 26, dmg: 14, lunge: 60, box: [-10, -72, 66, 64], arc: [-1.6, 1.4, 40], sound: 'growl',
    keys: [{ t: 0, p: {} }, { t: 14, p: { ...RAISE_L, lean: 0.25, aB: -2.0, eB: 1.4 }, ease: easeOutCubic }, { t: 25, p: { ...REND_L, aB: 2.1, eB: 0.0, lean: 0.8 }, ease: easeOutCubic },
      { t: 42, p: { ...REND_L, aB: 1.0, eB: 0.5, lean: 0.8 } }],
  },
};
interface StringDef { blows: BlowName[]; near: number; far: number; p2?: true; then?: 'pounce' }
const STRINGS: StringDef[] = [
  { blows: ['rendR', 'rendL', 'cleave'], near: 3, far: 0.3 },
  { blows: ['rendR', 'rendL', 'bite'], near: 1.6, far: 0.3 },
  { blows: ['rendL', 'rake'], near: 1.8, far: 0.2 },          // deflect, then he sinks: jump
  { blows: ['cleave'], near: 1, far: 0.3 },
  { blows: ['bite'], near: 0.5, far: 2.2 },                   // from far off: the lunge covers the ground
  { blows: ['bite', 'snap'], near: 0.4, far: 1.3 },
  { blows: ['rake'], near: 1.3, far: 0.8 },
  { blows: ['quake'], near: 1.1, far: 1.4 },
  { blows: ['rendR', 'rendL', 'quake'], near: 1.0, far: 0.1 },
  // the blood moon
  { blows: ['rendR', 'rendL', 'rendR', 'cleave', 'rake'], near: 2.4, far: 0.3, p2: true }, // the frenzy
  { blows: ['rendR', 'rendL', 'rendR', 'bite', 'snap'], near: 1.3, far: 0.2, p2: true },
  { blows: ['rendL', 'rendR'], near: 1.0, far: 0.1, p2: true, then: 'pounce' },        // a string that ends in a pounce
  { blows: ['bite', 'quake'], near: 0.6, far: 0.8, p2: true },
];

type Move = 'string' | 'leap' | 'shards' | 'pounce' | 'moonfall';

// ───────────────────────────────────────────── moonlight
/** Shards of moonlight falling on Sen from the upper left and right, each warned by a glint where it starts. */
export class MoonRain implements Actor {
  private t = 0;
  private sides: number[];
  world: World | null = null;
  done = false;
  roams = true;
  constructor(public owner: Enemy, n: number, private gap: number, private warn = 24) {
    let s = Math.random() < 0.5 ? -1 : 1;
    this.sides = Array.from({ length: n }, (_, i) => (i && Math.random() < 0.7 ? (s = -s) : s));
  }
  private at(w: World, i: number) { const p = w.player, s = this.sides[i]; return { x: p.cx + s * 125, y: p.y - 165 }; }
  update(w: World): boolean {
    this.world = w;
    this.t++;
    const i = Math.floor(this.t / this.gap), k = this.t % this.gap;
    if (i >= this.sides.length || this.owner.dead || this.owner.state === 'broken') { this.done = true; return false; }
    if (k === this.warn) {
      const { x, y } = this.at(w, i), p = w.player;
      w.projectiles.push(moonShard(x, y, p.cx, p.cy - 4, 290, this.owner));
      sfx.play('swish', 0.4);
    }
    return true;
  }
  draw(ctx: CanvasRenderingContext2D) {
    const k = this.t % this.gap, i = Math.floor(this.t / this.gap);
    if (k >= this.warn || i >= this.sides.length || !this.world) return;
    const { x, y } = this.at(this.world, i);
    drawGlint(ctx, x, y, k / this.warn);
  }
}

function drawGlint(ctx: CanvasRenderingContext2D, x: number, y: number, a: number) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const r = 4 + 10 * a, g = ctx.createRadialGradient(x, y, 0.5, x, y, r * 1.8);
  g.addColorStop(0, `rgba(235,245,255,${0.5 + 0.5 * a})`); g.addColorStop(1, 'rgba(150,200,255,0)');
  ctx.fillStyle = g; ctx.fillRect(x - r * 2, y - r * 2, r * 4, r * 4);
  ctx.strokeStyle = `rgba(230,242,255,${0.4 + 0.6 * a})`; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(x - r, y); ctx.lineTo(x + r, y); ctx.moveTo(x, y - r); ctx.lineTo(x, y + r); ctx.stroke();
  ctx.restore();
}

export function moonShard(x: number, y: number, tx: number, ty: number, speed: number, owner: unknown): Projectile {
  const dx = tx - x, dy = ty - y, l = Math.hypot(dx, dy) || 1;
  return new Projectile('moon', x, y, (dx / l) * speed, (dy / l) * speed, 'enemy', SHARD_DMG, owner, 6, 200);
}

/** Furrows his claws leave in the sand: three dark grooves that fill in again. */
class Furrows implements Actor {
  private t = 0;
  constructor(private x: number, private y: number, private dir: number, private len: number) {}
  update(): boolean { return ++this.t < 150; }
  draw(ctx: CanvasRenderingContext2D) {
    const a = Math.min(1, (150 - this.t) / 60) * 0.55;
    ctx.save();
    ctx.strokeStyle = `rgba(20,22,30,${a})`; ctx.lineWidth = 1.2; ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const y = this.y + 1 + i * 1.4, x0 = this.x + i * 2 * this.dir;
      ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x0 - this.dir * this.len * (0.8 + 0.1 * i), y + 0.4); ctx.stroke();
    }
    ctx.restore();
  }
}

// ───────────────────────────────────────────── the numbers (see DESIGN.md: Boss balance ledger)
const HP = 420;            // vitality per phase: chip slows his posture recovery, and empty, it opens a deathblow
const POSTURE = 330;       // posture per phase
const REGEN = 26;          // posture he recovers per second at full vitality (× 0.3 + 0.7 × vitality)
const SHARD_DMG = 11;
const DIVE_DMG = 20, WAVE_DMG = 16, POUNCE_DMG = 30, MAUL_DMG = 8;
let STAGGER_LEN = 24;      // a deflected finisher throws him back this long: room for one cut
export const tuneVrika = (k: { stagger?: number }) => { if (k.stagger) STAGGER_LEN = k.stagger; };

export class Vrika extends Enemy {
  phase = 1;
  engaged = false;
  private finalBlow = false;
  private pose: WPose = { ...STALK };
  private j: Joints = solveWolf(STALK);
  mount = 'cut' as const;
  /** on his back, between the shoulders: he goes on all fours for it */
  perches() { const j = this.j, q = this.toWorld(add(add(j.chest, j.u, -5), j.f, -9.5)); return [{ x: q.x, y: q.y, r: 26 }]; }
  private keyFrom: WPose = { ...STALK };
  private string: BlowName[] = [];
  private then: 'pounce' | undefined;
  private idx = 0;
  private hold = 0;
  private cd = 60;
  private last: Move | null = null;
  private lastString = -1;
  private moonfallCd = 0;
  private gaitPh = 0;
  private leap: { x0: number; y0: number; x1: number; y1: number; t0: number; t1: number; h: number } | null = null;
  private side = 1;
  private shots = 0;
  private leaps = 0;
  private pounces = 0;
  private again = false; // the second pounce of a pair: a shorter windup
  private rain: MoonRain | null = null;
  private healPunished = false;
  private time = 0;
  private eyes: Vec[] = [];
  private sash = 0;
  private far = new RimLayer(0.6);
  private body = new RimLayer(0.6);
  private near = new RimLayer(0.6);

  constructor(x: number, y: number) {
    super(x, y, 34, FULL_H, HP);
    this.name = 'Vrika';
    this.killName = 'vrika';
    this.killScale = SCALE;
    this.isBoss = true;
    this.postureMax = POSTURE;
    this.postureRegen = REGEN;
    this.postureDelay = 30;
    this.guardPostureMult = 0.55;
    this.vitalityMult = 0.45;
    this.staggerKeepsVitality = true;
    this.answerPostureMult = 0.7; // the jump counter: about a fifth of his posture, and a long stagger
    this.deflectStagger = 0;
    this.guardSkill = 0.4;
    this.deflectSkill = 0.3;
    this.guardStates = ['stalk', 'guard', 'recover'];
    this.guardLen = 20;
    this.kbResist = 0.92;
    this.poiseMax = 99999;
    this.chakraDrop = 60;
    this.markLift = 22;
    this.groundTell = false; // he draws his own: sunk to the ground
    this.setState('intro');
  }

  /** Deathblow marks left. */
  get marks() { return this.phase === 1 ? 2 : 1; }
  /** Phase 2 is quicker, but never so quick the windups stop reading. */
  private wl(f: number) { return this.phase === 2 ? Math.round(f * 0.88) : f; }
  brokenLen() { return 150; }
  recoverState() { return 'stalk'; }

  // ───────────────────────────── what the tests may ask
  /** The next blow coming at Sen: frames until it lands and what answers it (for scripted fights). */
  threat(): { in: number; answer: 'deflect' | 'jump' | 'dodge' } | null {
    if (this.state === 'blow') {
      const b = BLOWS[this.string[this.idx]], at = this.hitAt() + this.hold - this.t;
      return at >= 0 ? { in: at, answer: b.peril ? 'jump' : 'deflect' } : null;
    }
    const at = this.state === 'leap' ? this.diveAt() - 1 - this.t : this.state === 'pounce' ? this.pounceGo() - this.t : -1;
    return at >= 0 ? { in: at, answer: this.state === 'leap' ? 'deflect' : 'dodge' } : null;
  }

  /** Any of his moonlight still in the air: while it is, he does not come in. */
  shotsOut(w: World): boolean {
    if (this.rain && !this.rain.done) return true;
    return w.projectiles.some((s) => s.owner === this && !s.dead && !s.reflected);
  }

  // ───────────────────────────── taking blows
  receiveHit(hb: Hitbox, w: World): HitResult {
    if (this.state === 'intro' || this.state === 'rise') return 'immune';
    if (!this.engaged) this.engage(w);
    return super.receiveHit(hb, w);
  }

  onParried(w: World, hb?: Hitbox) {
    const name = this.state === 'blow' ? this.string[this.idx] : null;
    const last = name !== null && this.idx >= this.string.length - 1 && !this.then;
    const dive = this.state === 'leap' && this.leaps <= 1;
    super.onParried(w, hb);
    w.particles.sparks(this.cx + this.facing * 14, this.cy - 10, 8, '#dfe9ff', 0, Math.PI * 2, 280);
    if (this.state === 'broken') return;
    if ((last && BLOWS[name!].heavy) || dive) { this.gravity = true; this.leap = null; this.stagger(STAGGER_LEN); } // a deflected finisher throws him back
  }

  onDeflectSen(w: World) { if (!this.shotsOut(w)) this.begin(w, ['rendR']); }
  onBlocked(w: World) { if (this.state !== 'guard') this.setState('guard'); void w; }
  afterGuard(w: World) {
    if (this.distX(w) < 100 && Math.random() < 0.55 && !this.shotsOut(w)) this.begin(w, Math.random() < 0.5 ? ['rendL'] : ['rendL', 'rendR']);
    else this.setState('stalk');
  }

  onGrab(w: World) {
    // the pounce caught him: pinned and mauled, then thrown off
    this.setState('maul');
    this.leap = null; this.gravity = true; // caught in mid-flight: he comes down with Sen
    this.vx = 0; this.vy = 0;
    sfx.play('bite');
    w.camera.addTrauma(0.5);
    input.rumble(300, 1, 1);
  }

  /** Vitality never kills him: it opens a deathblow instead. */
  die(w: World) {
    if (!this.finalBlow) {
      this.hp = 1;
      if (this.state !== 'broken') this.postureBreak(w);
      return;
    }
    super.die(w);
    this.engaged = false;
    w.time.slowmo(1.4, 0.25);
    w.camera.addTrauma(0.7);
    input.rumble(500, 1, 1);
    w.player.hp = T.maxHp;
    w.fx.push(new TextPop(this.cx, this.y - 30, 'Vrika has fallen', '#dfe9ff', 12, 2.4));
    this.moon(w, 0);
    sfx.play('howl', 0.5);
  }

  postureBreak(w: World) {
    this.gravity = true; this.leap = null;
    super.postureBreak(w);
  }

  deathblow(w: World) {
    if (this.phase === 1) {
      // the first: he goes down on all fours, then rises under a red moon
      this.phase = 2;
      this.hp = this.maxHp;
      this.posture = 0;
      this.postureRegen = REGEN * 1.1; // a little quicker to steady himself under the red moon
      this.perilousT = 999;
      this.setState('rise');
      this.vx = 0;
      w.fx.push(new TextPop(this.cx, this.y - 26, 'One mark remains', GOLD, 10, 1.4));
      return;
    }
    this.finalBlow = true;
    super.deathblow(w);
  }

  /** The sky answers him (the Moonlit Shore paints a blood moon: 1). */
  private moon(w: World, red: number) { const s = w.stage as unknown as { mood?: number } | null; if (s && 'mood' in s) s.mood = red; }

  private engage(w: World) {
    if (this.engaged) return;
    this.engaged = true;
    w.card = { title: 'Vrika', sub: 'Wolf of the Low Tide' };
    w.areaTitleT = 1;
  }

  // ───────────────────────────── deciding
  private begin(w: World, blows: BlowName[], then?: 'pounce') {
    this.string = blows; this.idx = 0; this.then = then;
    this.facePlayer(w);
    this.blow();
  }
  /** The frame the current blow lands, before any hang. */
  private hitAt() { const b = BLOWS[this.string[this.idx]]; return this.wl(this.idx > 0 ? b.follow : b.hit); }
  private blow() {
    const b = BLOWS[this.string[this.idx]];
    // the cleave can hang at the top: the one variation in timing he has, and always the same one
    this.hold = b.hang && Math.random() < b.hang ? (Math.random() < 0.5 ? 12 : 20) : 0;
    this.newAttack();
    this.keyFrom = { ...this.pose };
    this.setState('blow');
    if (b.peril) this.announcePerilous(b.peril, this.hitAt() + this.hold);
    if (b.sound) sfx.play(b.sound, b.sound === 'sandRake' ? 0.8 : 0.55);
    if (b.low) sfx.play('growl', 0.8);
  }

  private choose(w: World): Move {
    const far = this.distX(w) > 140, p2 = this.phase === 2;
    const opts: [Move, number][] = far
      ? [['string', 1.6], ['leap', 1.1], ['shards', 1.3], ['pounce', p2 ? 1.0 : 0.5], ['moonfall', p2 && this.moonfallCd <= 0 ? 1.4 : 0]]
      : [['string', 3.6], ['leap', 0.5], ['shards', 0.45], ['pounce', p2 ? 0.7 : 0.35], ['moonfall', p2 && this.moonfallCd <= 0 ? 0.5 : 0]];
    const pool = opts.filter(([m, x]) => x > 0 && (m !== this.last || m === 'string'));
    let r = Math.random() * pool.reduce((a, [, x]) => a + x, 0);
    for (const [m, x] of pool) if ((r -= x) <= 0) return (this.last = m);
    return (this.last = 'string');
  }

  private pickString(w: World): StringDef {
    const far = this.distX(w) > 140, p2 = this.phase === 2;
    const opts = STRINGS.map((s, i) => ({ i, x: (s.p2 && !p2 ? 0 : far ? s.far : s.near) * (i === this.lastString ? 0.35 : 1) }));
    let r = Math.random() * opts.reduce((a, o) => a + o.x, 0);
    for (const o of opts) if ((r -= o.x) <= 0) { this.lastString = o.i; return STRINGS[o.i]; }
    return STRINGS[0];
  }

  private start(w: World, m: Move) {
    this.facePlayer(w);
    this.newAttack();
    this.keyFrom = { ...this.pose };
    switch (m) {
      case 'string': { const s = this.pickString(w); this.begin(w, s.blows, s.then); return; }
      case 'leap': this.leaps = this.phase === 2 && Math.random() < 0.5 ? 2 : 1; this.setState('leap'); return;
      case 'shards': this.setState('shards'); return;
      case 'pounce': this.pounces = this.phase === 2 && Math.random() < 0.45 ? 2 : 1; this.again = false; this.setState('pounce'); return;
      case 'moonfall': this.moonfallCd = 720; this.setState('moonfall'); return;
    }
  }

  private arena(w: World) {
    const st = w.level.yard ?? w.level.stage;
    return st ? { lo: st.left + 30, hi: st.right - 30, floor: st.floorY } : { lo: 40, hi: w.map.pxW - 40, floor: this.feetY };
  }

  /** Fly from where he is to (x1, y1 = feet) between frames t0 and t1, `h` px over the higher end at the top. */
  private flyTo(x1: number, y1: number, t0: number, t1: number, h: number) {
    this.leap = { x0: this.cx, y0: this.feetY, x1, y1, t0, t1, h };
    this.gravity = false;
  }
  private flying(): boolean {
    const L = this.leap;
    if (!L) return false;
    const k = clamp((this.t + 1 - L.t0) / (L.t1 - L.t0), 0, 1);
    const x = lerp(L.x0, L.x1, k), y = lerp(L.y0, L.y1, k) - L.h * 4 * k * (1 - k);
    this.vx = (x - this.cx) / DT; this.vy = (y - this.feetY) / DT;
    if (k >= 1) { this.leap = null; this.gravity = true; this.vx = 0; this.vy = 0; return false; }
    return true;
  }

  /** Sunk to the ground: his breath stirs the sand under his jaw, and his claws furrow it. */
  private dust(w: World, every = 4) {
    if (this.t % every !== 0 || !this.grounded) return;
    const jaw = this.toWorld(add(this.j.skull, this.j.dir, 10));
    w.particles.dust(jaw.x, this.feetY - 1, 1, this.facing * 0.6, 'rgba(176,166,146,0.55)');
    if (this.t % 16 === 0) { const h = this.toWorld(this.j.haF); w.actors.push(new Furrows(h.x, this.feetY - 1, this.facing, 10)); }
  }

  /** His hurtbox follows his height: sunk to the ground, it is low, so a jump counter lands on his back. */
  private stoop() {
    const low = this.state === 'blow' && !!BLOWS[this.string[this.idx]]?.low;
    const h = low ? LOW_H : FULL_H;
    if (this.h !== h) { const d = this.h - h; this.h = h; this.y += d; this.py += d; }
  }

  // ───────────────────────────── the fight
  update(w: World) {
    // only these fly: anything else that interrupts a flight brings him back down
    if ((this.leap || !this.gravity) && !['leap', 'shards', 'pounce', 'moonfall'].includes(this.state)) { this.gravity = true; this.leap = null; }
    this.stoop();
    super.update(w);
    this.time += DT;
    this.animate(w);
  }

  private pounceGo() { return this.wl(this.again ? 26 : 40); }
  private diveAt() { return this.wl(24) + 30; }

  think(w: World) {
    const p = w.player, adx = this.distX(w), wl = (f: number) => this.wl(f);
    if (this.moonfallCd > 0) this.moonfallCd--;
    switch (this.state) {
      case 'intro':
        // howling at the moon, at the water's edge, until someone comes near
        this.vx = 0;
        if (this.t === 0) this.moon(w, 0);
        if (this.t % 200 === 40 && adx < 600) sfx.play('howl', 0.35);
        if (adx < 300 && p.state !== 'dead') { this.setState('wake'); sfx.play('howl'); w.camera.addTrauma(0.4); }
        break;
      case 'wake':
        this.vx = 0;
        if (this.t === 40) { this.engage(w); this.moon(w, 0); }
        if (this.t >= 76) { this.cd = 30; this.setState('stalk'); }
        break;
      case 'rise':
        this.vx = 0;
        if (this.t === 30) { sfx.play('howl'); w.camera.addTrauma(0.5); this.moon(w, 1); w.screenFlash('#5a0f0f', 0.3); }
        if (this.t >= 100) { this.cd = 24; this.setState('stalk'); }
        break;
      case 'stalk': {
        if (p.state === 'dead') { this.vx = 0; break; }
        this.facePlayer(w);
        // his moonlight is in the air: keep off and let it do its work
        if (this.shotsOut(w)) {
          const keep = 170;
          this.vx = adx < keep - 20 ? -this.facing * 110 : adx > keep + 40 ? this.facing * 60 : Math.sin(this.time * 1.7) * 30;
          this.cd = Math.max(this.cd, 22);
          break;
        }
        // a flask drunk in front of him is answered from across the sand
        const drinking = p.state === 'skill' && p.skill?.id === 'flask';
        if (drinking && !this.healPunished && adx < 320) { this.healPunished = true; this.begin(w, adx > 110 ? ['bite'] : ['rendR']); break; }
        if (!drinking) this.healPunished = false;
        const want = this.phase === 2 ? 74 : 84, sp = this.phase === 2 ? 1.2 : 1;
        if (adx > want + 18) this.vx = this.facing * (adx > 220 ? 160 : 95) * sp;
        else if (adx < want - 30) this.vx = -this.facing * 60;
        else this.vx = Math.sin(this.time * 1.7) * 26;
        if (--this.cd <= 0 && this.grounded) this.start(w, this.choose(w));
        break;
      }
      case 'blow': this.strike(w); break;
      case 'guard': break;
      case 'stagger':
        this.vx *= 0.88;
        if (this.t >= this.staggerFrames) { this.cd = 12; this.setState('stalk'); }
        break;
      case 'flinch': this.setState('stalk'); break;
      case 'recover': {
        this.vx *= 0.85;
        // Sen slipped behind him: he spins round on him
        const behind = Math.sign(p.cx - this.cx) !== this.facing && adx < 70;
        if (behind && this.t > 10 && !this.shotsOut(w)) { this.begin(w, ['backhand']); break; }
        if (this.t >= (this.phase === 2 ? 26 : 38)) {
          // after a long string he backs off a step; otherwise he circles before the next
          if (this.posture > this.postureMax * 0.45 && Math.random() < 0.5) { this.setState('hop'); break; }
          this.cd = this.phase === 2 ? 18 + rand(0, 22) : 32 + rand(0, 28);
          this.setState('stalk');
        }
        break;
      }
      case 'hop':
        if (this.t === 0) { this.vx = -this.facing * 240; this.vy = -220; this.gravity = true; sfx.play('jump', 1.3); }
        if (this.t > 6 && this.grounded) { this.vx = 0; this.cd = 16 + rand(0, 16); this.setState('stalk'); w.particles.dust(this.cx, this.feetY, 8); }
        break;
      case 'maul':
        this.vx = 0;
        if (this.t === 18) { p.hurt(w, MAUL_DMG, this.facing); sfx.play('bite'); }
        if (this.t >= 60) this.setState('recover');
        break;
      case 'leap': {
        // the dive: coiled with his arms up (deflect), then high in the air and down onto Sen, claws first
        const up = wl(24), down = this.diveAt();
        if (this.t === 0) { this.vx = 0; sfx.play('growl', 0.6); }
        if (this.t < up) { this.vx = 0; this.facePlayer(w); break; }
        if (this.t === up) {
          const { lo, hi, floor } = this.arena(w);
          this.flyTo(clamp(p.cx - this.facing * 34, lo, hi), floor, up, down, 140);
          this.newAttack();
          sfx.play('jump', 1.2); w.particles.dust(this.cx, this.feetY, 12);
        }
        if (this.t >= down - 3 && this.t < down + 2)
          this.emit(w, -4, -70, 62, 70, { damage: DIVE_DMG, kbx: this.facing * 240, kby: -120, hitstop: 7, shake: 0.4, kind: 'heavy', crush: 1.3 });
        if (this.t === down - 3) sfx.play('swishHeavy', 0.9);
        if (this.flying()) { this.facePlayer(w); break; }
        if (this.t === down) { sfx.play('land', 1.4); w.camera.addTrauma(0.35); w.particles.dust(this.cx, this.feetY, 18); w.fx.push(new Ring(this.cx, this.feetY - 3, 6, 60, 0.3, '#dfe9ff', 3)); }
        if (this.t >= down + 24) {
          if (--this.leaps > 0) { this.setState('leap'); this.keyFrom = { ...this.pose }; }
          else this.setState('recover');
        }
        break;
      }
      case 'shards': {
        // up and to his side, hang, throw down at him: the high guard's work
        const up = 16, top = up + 22, n = this.phase === 2 ? 4 : 3, gap = this.phase === 2 ? 16 : 20, drop = top + 10 + n * gap;
        if (this.t === 0) { this.vx = 0; this.side = p.cx < this.cx ? 1 : -1; this.shots = 0; sfx.play('growl', 0.5); }
        if (this.t === up) {
          const { lo, hi } = this.arena(w);
          this.flyTo(clamp(p.cx + this.side * 115, lo, hi), p.y + p.h - 170, up, top, 50);
          sfx.play('jump', 1.1);
        }
        if (this.t > up && this.t < top) { this.flying(); this.facePlayer(w); break; }
        if (this.t >= top && this.t < drop) {
          this.gravity = false; this.vx = 0; this.vy = Math.sin((this.t - top) * 0.2) * 6; this.facePlayer(w);
          const k = this.t - top - 10;
          if (k >= 0 && k % gap === 0 && this.shots < n) {
            this.shots++;
            const hand = this.toWorld(this.shots % 2 ? this.j.haF : this.j.haB);
            w.projectiles.push(moonShard(hand.x, hand.y, p.cx, p.cy - 4, 300, this));
            sfx.play('swishHeavy', 0.6);
          }
          break;
        }
        if (this.t === drop) { const { floor } = this.arena(w); this.flyTo(this.cx - this.facing * 24, floor, drop, drop + 18, 10); }
        if (this.flying()) break;
        if (this.t > drop) { sfx.play('land', 1.2); w.particles.dust(this.cx, this.feetY, 12); this.setState('recover'); }
        else this.vx = 0;
        break;
      }
      case 'pounce': {
        // marked dodge: reared up tall, arms thrown wide; then across at him with both hands
        const go = this.pounceGo();
        if (this.t === 0) { this.vx = -this.facing * 50; this.announcePerilous('grab', go + 4); sfx.play('snarl', 0.8); }
        if (this.t < go) { this.vx *= 0.9; if (this.t < go - 8) this.facePlayer(w); break; }
        if (this.t === go) {
          const { lo, hi } = this.arena(w);
          this.flyTo(clamp(p.cx + this.facing * 30, lo, hi), this.feetY, go, go + 16, 26);
          sfx.play('dash', 1.3); sfx.play('growl', 0.6);
        }
        if (this.flying()) {
          this.emit(w, -4, -56, 58, 50, { damage: POUNCE_DMG, perilous: 'grab', unblockable: true, parryable: false, kbx: this.facing * 200, kby: -150, hitstop: 7, shake: 0.4, kind: 'heavy' });
          break;
        }
        if (this.t >= go + 16) {
          w.particles.dust(this.cx, this.feetY, 14, -this.facing);
          // the blood moon: missed, he wheels round and goes again, quicker
          if (--this.pounces > 0) { this.again = true; this.setState('pounce'); this.keyFrom = { ...this.pose }; }
          else { this.again = false; this.vx = this.facing * 120; this.setState('recover'); }
        }
        break;
      }
      case 'moonfall': {
        // he springs away from Sen, howls, and the moon breaks over Sen; he stays howling until it is done
        if (this.t === 0) {
          const { lo, hi, floor } = this.arena(w), away = p.cx < (lo + hi) / 2 ? 1 : -1;
          this.flyTo(clamp(p.cx + away * 300, lo, hi), floor, 0, 26, 70);
          sfx.play('jump', 1.2);
        }
        if (this.flying()) break;
        this.vx = 0; this.facePlayer(w);
        if (this.t === 34) { sfx.play('howl'); w.camera.addTrauma(0.3); this.rain = new MoonRain(this, 6, 34); w.actors.push(this.rain); }
        if (this.t > 60 && !this.shotsOut(w)) { this.cd = 30; this.setState('stalk'); }
        break;
      }
      case 'idle': this.setState('stalk'); break;
    }
  }

  /** A wave of split sand along the ground: jump it. */
  private wave(w: World, x: number, d: number, speed: number, dist: number) {
    const s = new Projectile('shock', x, this.feetY - 10, d * speed, 0, 'enemy', WAVE_DMG, this, 12, 220);
    s.gy = this.feetY; s.unblockable = true; s.parryable = false; s.perilous = 'sweep'; s.maxDist = dist; s.sand = true;
    w.projectiles.push(s);
  }

  private strike(w: World) {
    const name = this.string[this.idx], b = BLOWS[name], hit = this.hitAt(), apex = hit - 6;
    // the hang: frozen at the top of the windup for `hold` frames
    const t = this.t <= apex ? this.t : this.t < apex + this.hold ? apex : this.t - this.hold;
    if (t < apex) { this.facePlayer(w); this.vx *= 0.82; }
    else if (t < hit + 3) {
      if (b.lunge) this.vx = this.facing * b.lunge * (this.distX(w) > 46 ? 1 : 0.25);
      if (name === 'bite') this.vx = this.facing * (t < hit ? 450 : 150) * (this.distX(w) > 38 ? 1 : 0.2);
    } else this.vx *= 0.8;
    if (b.low && t < hit - 4) this.dust(w);
    if (t === hit - 3 && this.t >= apex + this.hold - 3) sfx.play(b.heavy ? 'swishHeavy' : 'swish', 0.9);
    if (t === hit - 2 && (name === 'bite' || name === 'snap')) sfx.play('growl', 0.7);
    if (t >= hit && t < hit + (b.peril ? 6 : 4)) {
      const [ox, oy, bw, bh] = b.box;
      this.emit(w, ox, oy, bw, bh, b.peril
        ? { damage: b.dmg, unblockable: true, parryable: false, perilous: b.peril, kind: 'heavy', kbx: this.facing * 200, kby: -220, hitstop: 7, shake: 0.35 }
        : { damage: b.dmg, kbx: this.facing * (b.heavy ? 250 : 165), kby: -90, hitstop: b.heavy ? 7 : 5, shake: b.heavy ? 0.35 : 0.2, kind: b.heavy ? 'heavy' : 'slash', crush: b.heavy ? 1.3 : 1 });
      if (t === hit) {
        if (b.arc) { // three claw marks across the air
          const a0 = this.facing > 0 ? b.arc[0] : Math.PI - b.arc[0], a1 = this.facing > 0 ? b.arc[1] : Math.PI - b.arc[1];
          for (let i = 0; i < 3; i++) w.fx.push(new SlashArc(this.cx + this.facing * 10, this.feetY - b.arc[2], 40 + i * 6, a0, a1, b.heavy ? 4.5 : 3, 0.16, '#e8f0ff'));
        }
        if (name === 'bite' || name === 'snap') sfx.play('bite', 0.8);
        if (name === 'rake') {
          w.particles.dust(this.cx + this.facing * 36, this.feetY, 18, this.facing * 1.5, 'rgba(176,166,146,0.75)');
          w.fx.push(new SlashArc(this.cx + this.facing * 8, this.feetY - 4, 70, this.facing > 0 ? Math.PI * 0.95 : 0.05 * Math.PI, this.facing > 0 ? 0.08 : Math.PI * 0.92, 4, 0.18, '#e8f0ff'));
          w.camera.addTrauma(0.3);
          if (this.phase === 2) this.wave(w, this.cx + this.facing * 50, this.facing, 300, 280); // the blood moon: the rake throws a wave on
        }
        if (name === 'quake') {
          sfx.play('slam'); sfx.play('ripple', 0.8);
          w.camera.addTrauma(0.6); input.rumble(260, 1, 0.8);
          w.particles.dust(this.cx, this.feetY, 24); w.particles.stones(this.cx, this.feetY - 2, 10, '#8c8270');
          w.fx.push(new Ring(this.cx + this.facing * 10, this.feetY - 4, 8, 90, 0.4, '#dfe9ff', 4));
          for (const d of [-1, 1]) this.wave(w, this.cx + d * 22, d, 330, 300);
        }
      }
    }
    if (t >= hit + b.next) {
      if (++this.idx < this.string.length) this.blow();
      else if (this.then === 'pounce') { this.then = undefined; this.pounces = 1; this.again = false; this.keyFrom = { ...this.pose }; this.setState('pounce'); }
      else this.setState('recover');
    }
  }

  // ───────────────────────────── the body
  private toWorld(v: Vec): Vec { return { x: this.cx + this.facing * v.x * SCALE, y: this.feetY + v.y * SCALE }; }

  private animate(w: World) {
    const s = this.slain ? 'slain' : this.dead ? (this.fell ? 'fell' : 'broken') : this.state, t = this.t;
    let p: WPose;
    const breathe = Math.sin(this.time * 2.4) * 0.6;
    switch (s) {
      case 'intro': case 'wake': {
        const howl = s === 'wake' ? clamp((t - 10) / 14, 0, 1) * (t < 62 ? 1 : clamp((76 - t) / 12, 0, 1)) : 0.6 + 0.4 * Math.sin(this.time * 0.5);
        p = mix(mix(STALK, { hy: -24, lean: 0.55, aF: 0.9, aB: 0.6, tail: 0.1 }, 1), HOWL, howl);
        break;
      }
      case 'rise': p = mix(mix(STALK, BROKEN, clamp(1 - (t - 10) / 20, 0, 1)), { ...HOWL, bristle: 1 }, clamp((t - 24) / 12, 0, 1) * clamp((95 - t) / 15, 0, 1)); break;
      case 'stalk': case 'hop': {
        const sp = Math.abs(this.vx);
        this.gaitPh += sp * DT * 0.1 * Math.sign(this.vx * this.facing || 1);
        const g = clamp(sp / 95, 0, 1), ph = this.gaitPh;
        p = mix(STALK, {
          hy: STALK.hy + breathe - g * Math.abs(Math.sin(ph)) * 1.8,
          lean: STALK.lean + g * 0.12,
          fF: 10 + 9 * g * Math.sin(ph), lF: g * Math.max(0, 6 * Math.cos(ph)),
          fB: -11 - 9 * g * Math.sin(ph), lB: g * Math.max(0, -6 * Math.cos(ph)),
          aF: STALK.aF + 0.35 * g * Math.sin(ph + 1), aB: STALK.aB - 0.35 * g * Math.sin(ph + 1),
          tail: STALK.tail + Math.sin(this.time * 1.3) * 0.12, jaw: 0.08 + 0.06 * Math.sin(this.time * 3),
          bristle: this.phase === 2 ? 0.9 : 0.4,
        }, 1);
        if (s === 'hop') p = mix(p, { lean: 0.5, lF: 6, lB: 8, fF: 6, fB: -8, aF: 0.9, aB: 0.6 }, 0.6);
        break;
      }
      case 'blow': {
        const b = BLOWS[this.string[this.idx]], hit = this.hitAt(), apex = hit - 6;
        const bt = this.t <= apex ? this.t : this.t < apex + this.hold ? apex : this.t - this.hold;
        const at = bt < hit ? (bt * b.hit) / hit : bt - hit + b.hit; // a later blow plays its windup on the string's beat
        p = sample(b.keys, at, this.keyFrom);
        if (this.t > apex && this.t < apex + this.hold) p = mix(p, { hy: p.hy - 0.6 * Math.sin(this.t * 0.9) }, 1); // trembling at the top
        if (b.low && at > 12 && at < 38) p = mix(p, { hy: p.hy + 0.5 * Math.sin(this.t * 1.3), jaw: p.jaw + 0.15 * Math.sin(this.t * 0.7) }, 1); // trembling, low, growling
        break;
      }
      case 'guard': p = mix(this.pose, GUARD, 0.35); break;
      case 'stagger': p = mix(this.pose, STAGGER, 0.25); break;
      case 'broken': case 'slain': p = mix(this.pose, { ...BROKEN, hy: BROKEN.hy! + breathe * 0.5 }, 0.15); break;
      case 'fell': p = mix(this.pose, FELL, 0.12); break;
      case 'recover': p = mix(this.pose, { ...STALK, hy: -27 + breathe, lean: 0.85, jaw: 0.3 }, 0.12); break;
      case 'maul': p = mix(this.pose, { hx: 6, hy: -18, lean: 1.3, neck: 1.5, head: 0.7, jaw: t % 20 < 8 ? 1 : 0.2, aF: 1.4, eF: 0.2, aB: 1.2, eB: 0.2, claw: 1, fF: 9, fB: -14 }, 0.3); break;
      case 'leap': {
        const up = this.wl(24);
        if (t < up) p = mix(this.pose, COIL, 0.22);
        else if (this.leap) {
          const L = this.leap, k = clamp((t - L.t0) / (L.t1 - L.t0), 0, 1);
          p = k < 0.6 ? mix(this.pose, { hy: -36, lean: 0.3, neck: 0.65, head: 0.3, jaw: 0.9, aF: -2.9, eF: 0.35, aB: -2.75, eB: 0.4, fF: 4, lF: 10, fB: -6, lB: 8, tail: 0.8, bristle: 1 }, 0.25)
            : mix(this.pose, { hy: -32, lean: 1.0, neck: 1.2, head: 0.6, jaw: 0.9, aF: 1.2, eF: 0.1, aB: 1.0, eB: 0.1, fF: 8, lF: 3, fB: -10, lB: 4 }, 0.35);
        } else p = mix(this.pose, { hx: 4, hy: -20, lean: 1.2, neck: 1.3, head: 0.5, jaw: 0.5, aF: 1.1, eF: 0.15, aB: 0.9, eB: 0.1, claw: 1, fF: 14, fB: -14, tail: 0.5 }, 0.4);
        break;
      }
      case 'shards': {
        if (t < 16) p = mix(this.pose, COIL, 0.3);
        else if (this.leap || t < 38) p = mix(this.pose, { hy: -34, lean: 0.4, neck: 0.8, head: 0.5, jaw: 0.6, aF: -2.4, aB: -2.2, eF: 0.5, eB: 0.5, fF: 5, lF: 8, fB: -8, lB: 10, tail: 0.5 }, 0.25);
        else {
          const g = this.phase === 2 ? 16 : 20, k = (t - 38) % g, which = Math.floor((t - 38) / g) % 2;
          const wind = k < g * 0.45 ? -2.7 : 1.3;
          p = mix(this.pose, { hy: -33, lean: 0.55, neck: 1.0, head: 0.85, jaw: 0.5, aF: which ? 0.4 : wind, eF: 0.3, aB: which ? wind : 0.3, eB: 0.3, fF: 6, lF: 10, fB: -9, lB: 12, tail: 0.3, claw: 1 }, k < g * 0.45 ? 0.2 : 0.5);
        }
        break;
      }
      case 'pounce': {
        const go = this.pounceGo();
        if (t < go) p = mix(this.pose, { ...SPREAD, hy: SPREAD.hy! + Math.sin(t * 0.7) * 0.5 }, t < 10 ? 0.25 : 0.15);
        else p = mix(this.pose, { hx: 6, hy: -28, lean: 1.45, neck: 1.5, head: 0.05, jaw: 1, aF: 1.6, eF: 0.0, aB: 1.45, eB: 0.1, claw: 1, fF: -4, lF: 7, fB: -21, lB: 10, tail: 0.3 }, 0.35);
        break;
      }
      case 'moonfall': p = this.leap ? mix(this.pose, { hy: -34, lean: 0.5, lF: 8, lB: 8, aF: 0.9, aB: 0.6 }, 0.25) : mix(this.pose, { ...HOWL, bristle: 1 }, 0.15); break;
      default: p = mix(this.pose, STALK, 0.2);
    }
    this.pose = p;
    this.j = solveWolf(p);
    // secondary motion: the eye's streak and the rag at his hips
    const eye = this.toWorld(add(add(this.j.skull, this.j.dir, 3.5), this.j.up, 1.4));
    if (this.eyes.length && Math.hypot(eye.x - this.eyes[0].x, eye.y - this.eyes[0].y) > 30) this.eyes = []; // a jump in place, not a movement
    this.eyes.unshift(eye); if (this.eyes.length > 6) this.eyes.pop();
    this.sash = lerp(this.sash, clamp(-this.vx / 300, -1, 1), 0.12);
    void w;
  }

  // ───────────────────────────── drawing
  drawBody(ctx: CanvasRenderingContext2D, fx: number, fy: number, c: Col, w: World) {
    const j = this.j, p = this.pose, p2 = this.phase === 2;
    const probe = c('#123456'), flat = probe === '#123456' ? null : probe;
    // dark umber fur, a darker mane tipped with silver, pale claws; moonlight on his edges
    const FUR = '#4b413c', FUR_DK = '#362e2a', FUR_FAR = '#2b2421', BELLY = '#7c6b5e', MANE = '#221d1b', MANE_FAR = '#181413', TIP = '#aab4c6';
    const PAD = '#151111', CLAW = '#ece2cc', IRON = '#4d515b', SASH = '#93401b', SASH_DK = '#5b2510';
    const RIM = p2 ? '#ffb4a4' : '#d4e2ff';
    const local = (g: CanvasRenderingContext2D, fn: () => void) => { g.save(); g.translate(fx, fy); g.scale(this.facing * SCALE, SCALE); g.lineCap = 'round'; g.lineJoin = 'round'; fn(); g.restore(); };
    const bx = fx - 100, by = fy - 120, bw = 200, bh = 130;
    const P = (o: Vec, a: number, b: number) => add(add(o, j.f, a), j.u, b);

    /** A limb that tapers from `ra` to `rb`, with a muscle's swell on one side (`side` +1 or -1). */
    const limb = (g: CanvasRenderingContext2D, col: string, a: Vec, b: Vec, ra: number, rb: number, swell = 0, side = 1) => {
      const d = sub(b, a), L = Math.hypot(d.x, d.y) || 1, n = { x: -d.y / L, y: d.x / L }, A: Vec[] = [], B: Vec[] = [];
      for (let i = 0; i <= 6; i++) {
        const k = i / 6, r = lerp(ra, rb, k), s = swell * Math.sin(Math.PI * Math.min(1, k * 1.35)), c0 = add(a, d, k);
        A.push(add(c0, n, r + (side > 0 ? s : 0))); B.push(add(c0, n, -(r + (side < 0 ? s : 0))));
      }
      fillWith(g, col, () => smoothClosed(g, [...A, ...B.reverse()]));
      fillWith(g, col, () => { circle(g, a.x, a.y, ra); });
      fillWith(g, col, () => { circle(g, b.x, b.y, rb); });
    };
    /** Strands of fur: each a thin curved blade from its root, `dir` the way it lies. */
    const strands = (g: CanvasRenderingContext2D, col: string, roots: Vec[], dirOf: (i: number) => Vec, len: number, wid: number, seed: number, tips = false) => {
      g.fillStyle = col; g.beginPath();
      const tipsAt: [Vec, Vec, number][] = [];
      roots.forEach((r, i) => {
        const d = nrm(dirOf(i)), n = { x: -d.y, y: d.x }, L = len * (0.7 + 0.55 * hash(seed + i * 7)), curl = (hash(seed + i * 13) - 0.5) * 0.6, wd = wid * (0.8 + 0.4 * hash(seed + i));
        const tip = add(add(r, d, L), n, curl * L * 0.4), mid = add(add(r, d, L * 0.5), n, curl * L * 0.3);
        g.moveTo(r.x + n.x * wd, r.y + n.y * wd);
        g.quadraticCurveTo(mid.x + n.x * wd * 0.7, mid.y + n.y * wd * 0.7, tip.x, tip.y);
        g.quadraticCurveTo(mid.x - n.x * wd * 0.7, mid.y - n.y * wd * 0.7, r.x - n.x * wd, r.y - n.y * wd);
        g.closePath();
        if (tips && i % 2 === 0) tipsAt.push([add(r, sub(tip, r), 0.55), tip, wd * 0.45]);
      });
      g.fill();
      if (tipsAt.length && !flat) {
        g.strokeStyle = TIP; g.globalAlpha = 0.75;
        for (const [a, b, wd] of tipsAt) { g.lineWidth = wd; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); }
        g.globalAlpha = 1;
      }
    };
    const along = (a: Vec, b: Vec, c2: Vec, n: number): Vec[] => Array.from({ length: n }, (_, i) => {
      const k = n === 1 ? 0 : i / (n - 1), q = 1 - k;
      return { x: q * q * a.x + 2 * q * k * b.x + k * k * c2.x, y: q * q * a.y + 2 * q * k * b.y + k * k * c2.y };
    });

    const leg = (g: CanvasRenderingContext2D, col: string, dark: string, hip: Vec, kn: Vec, ho: Vec, pa: Vec, seed: number) => {
      limb(g, col, hip, kn, 4.2, 2.5, 0.8, -1);       // the thigh, its hamstring behind
      limb(g, col, kn, ho, 2.3, 1.4, 0.5, -1);        // the long shin
      limb(g, col, ho, pa, 1.5, 1.2);                 // up on the toes
      fillWith(g, col, () => ellipse(g, pa.x + 2.2, pa.y - 1.1, 3.4, 1.5));
      fillWith(g, PAD, () => ellipse(g, pa.x + 2.4, pa.y - 0.4, 2.6, 0.6));
      for (let i = 0; i < 3; i++) polyFill(g, [V(pa.x + 4.4, pa.y - 1.8 + i * 0.8), V(pa.x + 7.2, pa.y - 0.5 + i * 0.3), V(pa.x + 4.2, pa.y - 0.9 + i * 0.7)], CLAW);
      const kd = nrm(sub(ho, kn));
      strands(g, dark, [add(kn, V(-1.5, -2)), add(kn, V(-2.2, 0.5)), add(ho, V(-1, -1))], () => add(kd, V(-0.9, 0.2)), 4, 0.9, seed); // fur at the back of the leg
    };
    const hand = (g: CanvasRenderingContext2D, dark: string, ha: Vec, ca: number, splay: number) => {
      fillWith(g, dark, () => ellipse(g, ha.x, ha.y, 2.3, 1.9, ca));
      for (let i = 0; i < 4; i++) {
        const a = ca + (i - 1.5) * (0.14 + 0.2 * splay), u = ang(a), v = { x: u.y, y: -u.x };
        const b0 = add(add(ha, u, 1.4), v, (i - 1.5) * 0.7), f1 = add(b0, u, 3);
        const cu = ang(a + (1 - splay) * 1.1), cv = { x: cu.y, y: -cu.x };
        g.strokeStyle = dark; g.lineWidth = 1.3; g.beginPath(); g.moveTo(b0.x, b0.y); g.lineTo(f1.x, f1.y); g.stroke();
        const tip = add(add(f1, cu, 4.2), cv, 1.3);
        polyFill(g, [add(f1, cv, 0.65), add(add(f1, cu, 2.2), cv, 1.2), tip, add(f1, cv, -0.55)], CLAW);
      }
    };
    const arm = (g: CanvasRenderingContext2D, col: string, dark: string, sh: Vec, el: Vec, ha: Vec, ca: number, splay: number, seed: number) => {
      fillWith(g, col, () => circle(g, sh.x, sh.y, 4));                 // the shoulder
      limb(g, col, sh, el, 3.6, 2.3, 1.0, 1);
      limb(g, col, el, ha, 2.6, 1.6, 0.9, 1);
      const d = nrm(sub(ha, el));
      strands(g, dark, [add(el, d, 1), add(el, d, 4), add(el, d, 7)], () => V(-d.x + 0.25, -d.y + 0.35), 4.2, 0.8, seed); // fur off the forearm, lying back
      // an iron cuff still on the wrist
      const cf = add(ha, sub(el, ha), 0.24), cd = d;
      fillWith(g, IRON, () => smoothClosed(g, [add(add(cf, cd, -1.5), V(-cd.y, cd.x), 2.2), add(add(cf, cd, 1.3), V(-cd.y, cd.x), 2.0), add(add(cf, cd, 1.3), V(cd.y, -cd.x), 2.0), add(add(cf, cd, -1.5), V(cd.y, -cd.x), 2.2)]));
      if (!flat) { g.strokeStyle = 'rgba(220,230,250,0.5)'; g.lineWidth = 0.45; g.beginPath(); g.moveTo(cf.x - cd.x * 1.4, cf.y - cd.y * 1.4); g.lineTo(cf.x + cd.x * 1.2, cf.y + cd.y * 1.2); g.stroke(); }
      hand(g, dark, ha, ca, splay);
    };

    // ── far side: the tail behind everything, then the far leg and arm
    this.far.draw(ctx, bx, by, bw, bh, (g, tone) => local(g, () => {
      const tl = j.tail, A: Vec[] = [], B: Vec[] = [];
      for (let i = 0; i < tl.length; i++) {
        const a = tl[Math.max(0, i - 1)], b = tl[Math.min(tl.length - 1, i + 1)], n = nrm({ x: -(b.y - a.y), y: b.x - a.x });
        const wd = i === tl.length - 1 ? 0.2 : 1.6 + Math.sin(((i + 0.8) / tl.length) * Math.PI) * 2.4;
        A.push(add(tl[i], n, wd)); B.push(add(tl[i], n, -wd));
      }
      fillWith(g, tone(MANE), () => smoothClosed(g, [...A, ...B.reverse()]));
      strands(g, tone(MANE), tl.slice(1), (i) => sub(tl[Math.min(tl.length - 1, i + 2)], tl[i + 1]), 5, 1.1, 61, true);
      leg(g, tone(FUR_FAR), tone(MANE_FAR), add(j.hip, V(-2.5, 0)), j.knB, j.hoB, j.paB, 71);
      arm(g, tone(FUR_FAR), tone(MANE_FAR), j.shB, j.elB, j.haB, j.caB, p.claw, 41);
    }), flat, RIM, 0.32, null);

    // ── the body: trunk, the dhoti's rag, mane, head
    this.body.draw(ctx, bx, by, bw, bh, (g, tone) => local(g, () => {
      const H = j.hip, C = j.chest, N = j.nape;
      // a deep chest over a narrow waist, the hump of the shoulders
      const trunk = [P(H, -6.5, -3), P(H, -7.5, 4), P(H, -5, 10), P(C, -8.5, -1), P(C, -8.5, 6), P(N, -4, 2.5), P(N, 5.5, -1), P(C, 12.5, 1.5), P(C, 11.5, -6.5), P(H, 4.5, 9), P(H, 6.5, 3), P(H, 1.5, -5)];
      fillWith(g, tone(FUR), () => smoothClosed(g, trunk));
      fillWith(g, tone(FUR_DK), () => smoothClosed(g, [P(H, -7, 2), P(H, -5, 10), P(C, -8, -1), P(C, -4, 2), P(H, -2, 8), P(H, -4, 1)]));
      fillWith(g, tone(BELLY), () => smoothClosed(g, [P(C, 12, 0.5), P(C, 11, -6.5), P(H, 4.5, 9), P(H, 3, 6), P(C, 5, -4), P(C, 6, 1.5)]));
      if (!flat) {
        // ribs, the line of the chest, a shoulder blade
        g.strokeStyle = tone(FUR_DK); g.lineWidth = 0.55;
        for (let i = 0; i < 3; i++) { const a = P(C, 8.5 - i * 0.6, -2.5 - i * 2.4), b = P(C, 3, -1 - i * 2.4); g.beginPath(); g.moveTo(a.x, a.y); g.quadraticCurveTo((a.x + b.x) / 2 + j.u.x, (a.y + b.y) / 2 + j.u.y, b.x, b.y); g.stroke(); }
        g.beginPath(); { const a = P(C, 11, 1), b = P(C, 6, 4), c2 = P(C, 2, 1.5); g.moveTo(a.x, a.y); g.quadraticCurveTo(b.x, b.y, c2.x, c2.y); } g.stroke();
      }
      // the rag of a saffron dhoti at his hips: a band, a flap before, a torn end swinging behind
      polyFill(g, [P(H, -7.3, 2.5), P(H, -7.6, 6), P(H, 5.8, 6.5), P(H, 6.4, 3)], tone(SASH));
      const hang = (top: Vec, L: number, sw: number, col: string, wd: number) => {
        const dn = { x: -Math.sin(sw), y: Math.cos(sw) }, side = { x: dn.y, y: -dn.x }, bt = add(top, dn, L);
        polyFill(g, [add(top, side, -wd), add(top, side, wd), add(bt, side, wd * 0.9), add(add(bt, dn, -1.6), side, 0.3), add(bt, side, -0.3), add(add(bt, dn, -2.4), side, -wd * 0.6), add(bt, side, -wd)], col);
      };
      hang(P(H, 3.5, 4), 9, -0.1 + this.sash * 0.3, tone(SASH), 2.2);
      hang(P(H, -6, 4), 11, 0.4 + this.sash * 0.6 + Math.sin(this.time * 2.2) * 0.1, tone(SASH_DK), 1.8);
      // the mane: a dark mass over the shoulders, then strands that flow back off it, silver at the ends
      const br = 1 + p.bristle * 0.45;
      const backRoots = along(P(C, -7, -5), P(C, -10, 4), P(N, -3, 3.5), 9);
      fillWith(g, tone(MANE), () => smoothClosed(g, [P(C, -6, -6), P(C, -10.5, 4), P(N, -4, 5), add(j.skull, j.up, 3), add(j.skull, j.dir, 1), P(N, 6, -1.5), P(C, 13, 2), P(C, 11, -4), P(C, 4, -2), P(C, -3, -3)]));
      const flow = (i: number) => V(-j.u.x * (0.85 - i * 0.04) - j.f.x * (0.5 + 0.35 * p.bristle), -j.u.y * (0.85 - i * 0.04) - j.f.y * (0.5 + 0.35 * p.bristle)); // back along the spine, lifting with his hackles
      strands(g, tone(MANE), backRoots, flow, 8 * br, 1.5, 5, true);
      strands(g, tone(MANE), along(P(N, -2, 1), P(N, 0, 5), add(j.skull, j.up, 3.5), 4), () => V(-j.dir.x + j.up.x * 0.3 - j.u.x * 0.3, -j.dir.y + j.up.y * 0.3 - j.u.y * 0.3), 7 * br, 1.3, 9, true); // behind the head
      strands(g, tone(MANE), along(P(N, 5.5, -1.5), P(C, 13, 3), P(C, 12, -4), 5), () => add(j.f, j.u, -0.9), 5.5 * br, 1.2, 13, true); // the ruff under the throat
      // the head: cranium, the long muzzle with its step at the brow, the jaw on its hinge, tall ears
      const d = j.dir, up = j.up, s = j.skull;
      const ear = (back: number, col: string) => {
        const base = add(add(s, d, -2.2 - back), up, 3.4), lie = 1 - p.ears;
        const tip = add(add(base, d, -3 - 6 * lie), up, 8.5 - 3.5 * lie);
        polyFill(g, [add(base, d, -2.4), tip, add(base, d, 2.6)], col);
        polyFill(g, [add(base, d, -0.8), add(tip, sub(base, tip), 0.3), add(base, d, 1.4)], tone('#3d2b29'));
      };
      ear(2, tone(FUR_FAR));
      fillWith(g, tone(FUR), () => ellipse(g, s.x, s.y, 5.4, 4.6, Math.atan2(d.y, d.x)));
      const hinge = add(add(s, d, 1), up, -2.4), ja = j.jawA;
      const jd = { x: d.x * Math.cos(ja) - d.y * Math.sin(ja), y: d.x * Math.sin(ja) + d.y * Math.cos(ja) }, ju = { x: jd.y, y: -jd.x };
      polyFill(g, [add(hinge, ju, 0.6), add(hinge, jd, 11.5), add(add(hinge, jd, 10.8), ju, -1.8), add(add(hinge, jd, 2), ju, -2.6)], tone(FUR_DK)); // the lower jaw
      if (ja > 0.06) {
        polyFill(g, [add(hinge, ju, 0.5), add(add(s, d, 12.5), up, -0.9), add(hinge, jd, 11)], tone('#5a170f'));
        for (let i = 0; i < 4; i++) {
          const a0 = add(add(s, d, 5 + i * 2.1), up, -0.9), b0 = add(add(hinge, jd, 4.5 + i * 1.9), ju, 0.3);
          polyFill(g, [a0, add(a0, d, 1), add(a0, up, i === 1 ? -3 : -1.6)], tone(CLAW)); // the second is the fang
          polyFill(g, [b0, add(b0, jd, 0.9), add(b0, ju, i === 1 ? 2.6 : 1.4)], tone(CLAW));
        }
      }
      polyFill(g, [add(add(s, d, -0.5), up, 3.9), add(add(s, d, 4), up, 2.6), add(add(s, d, 13.2), up, 1.0), add(add(s, d, 13.8), up, -0.8), add(add(s, d, 2.5), up, -2.4)], tone(FUR)); // the muzzle
      polyFill(g, [add(add(s, d, 3), up, 0), add(add(s, d, 13.3), up, -0.3), add(add(s, d, 13.8), up, -0.8), add(add(s, d, 3), up, -2.4)], tone(BELLY));
      fillWith(g, tone('#0b0909'), () => ellipse(g, s.x + d.x * 13.4 + up.x * 0.2, s.y + d.y * 13.4 + up.y * 0.2, 1.4, 1.1, Math.atan2(d.y, d.x)));
      if (!flat) { g.strokeStyle = tone('#151111'); g.lineWidth = 0.5; const a = add(add(s, d, 13), up, -0.9), b = add(add(s, d, 3), up, -1.8); g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); } // the lip line
      // the eye socket under a heavy brow
      const e = add(add(s, d, 3.5), up, 1.4);
      polyFill(g, [add(e, d, -1.8), add(e, up, 0.9), add(e, d, 2), add(e, up, -0.6)], tone('#0d0a0a'));
      polyFill(g, [add(add(s, d, 0.5), up, 3.6), add(add(s, d, 6.2), up, 2.6), add(add(s, d, 5.4), up, 1.8), add(add(s, d, 1), up, 2.3)], tone(MANE));
      strands(g, tone(MANE), [add(add(s, d, -1), up, -1.5), add(add(s, d, -2.5), up, -3)], () => V(-d.x - up.x * 0.4, -d.y - up.y * 0.4), 4.5, 1.1, 21, false); // the cheek ruff
      ear(0, tone(FUR));
    }), flat, RIM, 0.45, null);

    // ── near side
    this.near.draw(ctx, bx, by, bw, bh, (g, tone) => local(g, () => {
      leg(g, tone(FUR), tone(MANE), add(j.hip, V(2, 0)), j.knF, j.hoF, j.paF, 81);
      arm(g, tone(FUR), tone(FUR_DK), j.shF, j.elF, j.haF, j.caF, p.claw, 53);
    }), flat, RIM, 0.45, null);

    if (flat) return;
    // phase 2: the curse shows, cracks of red light in the chest and the arm
    if (p2) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const pulse = 0.5 + 0.3 * Math.sin(this.time * 5);
      ctx.strokeStyle = `rgba(255,70,40,${pulse})`; ctx.lineWidth = 0.9; ctx.lineCap = 'round';
      const crack = (pts: Vec[]) => { ctx.beginPath(); pts.forEach((q, i) => { const v = this.toWorldAt(fx, fy, q); i ? ctx.lineTo(v.x, v.y) : ctx.moveTo(v.x, v.y); }); ctx.stroke(); };
      crack([P(j.chest, 9, 0.5), P(j.chest, 6.5, -2.5), P(j.chest, 8, -5), P(j.hip, 4, 8)]);
      crack([add(j.shF, sub(j.elF, j.shF), 0.25), add(j.shF, sub(j.elF, j.shF), 0.65), add(j.elF, sub(j.haF, j.elF), 0.4)]);
      ctx.restore();
    }
    // the eye: a slit of its own light, and a thin streak behind it when he moves fast
    const e = this.toWorldAt(fx, fy, add(add(j.skull, j.dir, 3.5), j.up, 1.4)), eyeCol = p2 ? '255,70,45' : '190,228,255';
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    if (this.eyes.length > 2) {
      const dx = e.x - this.eyes[0].x, dy = e.y - this.eyes[0].y;
      for (let i = 1; i < this.eyes.length; i++) {
        const a = this.eyes[i - 1], b = this.eyes[i];
        if (Math.hypot(b.x - a.x, b.y - a.y) < 2.5) continue;
        ctx.strokeStyle = `rgba(${eyeCol},${0.45 * (1 - i / this.eyes.length)})`; ctx.lineWidth = 1.4 * (1 - i / this.eyes.length) + 0.3;
        ctx.beginPath(); ctx.moveTo(a.x + dx, a.y + dy); ctx.lineTo(b.x + dx, b.y + dy); ctx.stroke();
      }
    }
    const r = p2 ? 6 : 4.5, gr = ctx.createRadialGradient(e.x, e.y, 0.2, e.x, e.y, r);
    gr.addColorStop(0, `rgba(${eyeCol},0.9)`); gr.addColorStop(1, `rgba(${eyeCol},0)`);
    ctx.fillStyle = gr; ctx.fillRect(e.x - r, e.y - r, r * 2, r * 2);
    ctx.restore();
    const ed = this.facing * SCALE;
    ctx.strokeStyle = p2 ? '#ffd0c0' : '#eef8ff'; ctx.lineWidth = 0.9; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(e.x - j.dir.x * 1.4 * ed, e.y - j.dir.y * 1.4 * SCALE); ctx.lineTo(e.x + j.dir.x * 1.6 * ed, e.y + j.dir.y * 1.6 * SCALE); ctx.stroke();
    void w;
  }

  private toWorldAt(fx: number, fy: number, v: Vec): Vec { return { x: fx + this.facing * v.x * SCALE, y: fy + v.y * SCALE }; }
}
