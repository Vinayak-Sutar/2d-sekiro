import { TAU, Vec, approach, clamp, easeInOut, easeOutCubic, lerp, rand, vrot } from '../core/math';
import { sfx } from '../core/audio';
import { input } from '../core/input';
import type { Key } from '../enemies/keyed';
import { armTo } from '../player/sheath';
import { Joints, Pose, lerpAngle } from '../player/monkeyRig';
import { Ring } from '../render/fx';
import type { Effect } from '../render/fx';
import type { Player } from '../player/player';
import type { World } from '../world';
import type { SkillDef } from './skill';

/**
 * What every spell made with both hands has in common. The sword is put away first; with it already at the belt
 * the first SAVED frames are skipped. Nothing is paid until the spell leaves the hands.
 */
const SAVED = 7, DT = 1 / 60;
/** The first sign of a spell may be struck from this frame on: the hands are free by then. */
export const FIRST = 16;

/** The spell's own clock. */
export const now = (p: Player, t: number) => t + (p.skillData.skip ?? 0);
export const seg = (t: number, a: number, b: number) => { const u = clamp((t - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
export const lips = (j: Joints): Vec => { const o = vrot({ x: 4.3, y: 1.9 }, j.headRot); return { x: j.head.x + o.x, y: j.head.y + o.y }; };

export function begin(p: Player, def: SkillDef) {
  p.chakra += def.cost;
  const j = p.joints, d = p.skillData;
  d.skip = p.sheathed ? SAVED : 0;
  d.lead = j.anF.x >= j.anB.x ? 1 : 0;
  d.front = clamp(Math.max(j.anF.x, j.anB.x), 2, 15);
  d.back = clamp(Math.min(j.anF.x, j.anB.x), -15, -2);
}
/** spells let go, ever: a lesson counts them */
export const casts = { n: 0 };
export function pay(p: Player, def: SkillDef) { casts.n++; p.chakra = Math.max(0, p.chakra - def.cost); }

/** He stands where he is. False once the ground is gone from under him. */
export function stand(p: Player, w: World): boolean {
  p.vx = approach(p.vx, 0, 3000 * DT);
  p.applyGravity();
  p.physics(w);
  return p.onGround;
}
/** The spell is out: an attack, or a step, may follow at once. */
export const moveOn = (t: number, from: number) => t > from && (input.buffered('attack', 8) || (t > from + 6 && input.moveX() !== 0));

export const CALM: Partial<Pose> = { lean: 0.06, chest: 0.04, head: 0.02, armF: 0.05, elbF: 0.45, armB: 0.12, elbB: 0.5, sword: 2.74, edge: -1, twist: -0.3, eye: 1 };
export const SEAL: Partial<Pose> = { ...CALM, lean: 0.1, chest: 0.08, head: 0.13, twist: -0.2 };

/** From wherever his feet were into the stance he casts from. */
export const settle = (p: Player): Key[] => {
  const f = p.skillData.front, b = p.skillData.back;
  return [
    { t: 0, p: CALM, hip: 19.4, f: [f, 0], b: [b, 0] },
    { t: 5, p: { ...SEAL, head: 0.18 }, hip: 18.8, f: [lerp(f, 9.5, 0.6), Math.abs(f - 9.5) > 2 ? 2 : 0], b: [b, 0], ease: easeInOut },
    { t: 9, p: SEAL, hip: 18.4, f: [9.5, 0], b: [lerp(b, -9, 0.6), Math.abs(b + 9) > 2 ? 1.6 : 0], ease: easeInOut },
    { t: 13, p: SEAL, hip: 18.3, f: [9.5, 0], b: [-9, 0], ease: easeInOut },
  ];
};

/** Both hands led to these places, `k` of the way. */
export function reach(out: Pose, j: Joints, f: Vec, b: Vec, k: number): Pose {
  const a = armTo(j.shF, f), c = armTo(j.shB, b);
  out.armF = lerpAngle(out.armF, a.arm, k); out.elbF = lerp(out.elbF, a.elbow, k);
  out.armB = lerpAngle(out.armB, c.arm, k); out.elbB = lerp(out.elbB, c.elbow, k);
  return out;
}
/** Where a sign is held, in front of the chest; `up` is along the spine. */
export const before = (j: Joints, up = 0, out = 8.2): Vec => ({ x: j.chest.x + j.fUp.x * out + j.uUp.x * (up - 0.4), y: j.chest.y + j.fUp.y * out + j.uUp.y * (up - 0.4) });
export const mix = (a: Vec, b: Vec, k: number): Vec => ({ x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k) });

/** A sign is struck: a bell, a ring, and sparks outward so the hands stay clear. */
export function strike(p: Player, w: World, col: string, pitch = 1) {
  sfx.play('sign', pitch);
  const h = p.toWorld({ x: (p.joints.haF.x + p.joints.haB.x) / 2, y: (p.joints.haF.y + p.joints.haB.y) / 2 });
  w.fx.push(new Ring(h.x, h.y, 9, 27, 0.22, col, 1.5));
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + rand(-0.3, 0.3), v = rand(110, 190);
    w.particles.spawn({ type: 'spark', x: h.x + Math.cos(a) * 9, y: h.y + Math.sin(a) * 9, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(0.12, 0.22), size: 0.9, color: col, drag: 0.88 });
  }
  w.camera.addTrauma(0.05);
}

/** The seal that opens on the ground round him when the sign is struck, in the colour of what he is calling. */
export class Seal implements Effect {
  front = false;
  private t = 0;
  private out = 1;
  private at: Vec;
  constructor(private p: Player, private def: SkillDef, private rgb: string, private petals: number, private until: number) { this.at = { x: p.cx, y: p.y + p.h }; }
  update(dt: number): boolean {
    const on = this.p.state === 'skill' && this.p.skill === this.def;
    if (on) this.t = now(this.p, this.p.t);
    if (!on || this.t > this.until) this.out -= dt * 4;
    return this.out > 0;
  }
  draw(c: CanvasRenderingContext2D) {
    if (this.t < FIRST) return;
    const col = (a: number) => `rgba(${this.rgb},${a * this.out})`, r = 38 * easeOutCubic(clamp((this.t - FIRST) / 10, 0, 1)), spin = this.t * 0.025, m = this.petals;
    c.save();
    c.translate(this.at.x, this.at.y + 2); c.scale(1, 0.26);
    c.globalCompositeOperation = 'lighter';
    const g = c.createRadialGradient(0, 0, 3, 0, 0, r * 1.25 + 4);
    g.addColorStop(0, col(0.42)); g.addColorStop(0.75, col(0.16)); g.addColorStop(1, col(0));
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, r * 1.25 + 4, 0, TAU); c.fill();
    c.strokeStyle = col(0.9); c.lineWidth = 1.6; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.stroke();
    c.lineWidth = 1.1;
    for (const [q, d] of [[0.82, 1], [0.5, -1]]) {
      c.beginPath();
      for (let i = 0; i < m; i++) {
        const a = spin * d + (i / m) * TAU, w = Math.PI / m, e = (s: number, f: number): [number, number] => [Math.cos(a + s * w) * r * q * f, Math.sin(a + s * w) * r * q * f];
        c.moveTo(...e(-1, 0.72)); c.quadraticCurveTo(...e(-0.7, 1.05), ...e(0, 1.2)); c.quadraticCurveTo(...e(0.7, 1.05), ...e(1, 0.72));
      }
      c.stroke();
    }
    c.restore();
  }
}
