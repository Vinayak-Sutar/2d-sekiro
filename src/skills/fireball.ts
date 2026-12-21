import { TAU, Vec, approach, clamp, easeInOut, easeOutCubic, lerp, rand } from '../core/math';
import { sfx } from '../core/audio';
import { input } from '../core/input';
import { Projectile } from '../enemies/projectile';
import { Key, drawing } from '../enemies/keyed';
import { Ring } from '../render/fx';
import type { Effect } from '../render/fx';
import { drawBreath, glow } from '../render/fire';
import { AGNEYASTRA, drawSyllable } from '../render/script';
import { Pose, solve } from '../player/monkeyRig';
import { begin, lips, now, reach, seg } from './cast';
import { registerSkill } from './registry';
import type { SkillDef } from './skill';
import type { Player } from '../player/player';

const DT = 1 / 60;

/**
 * Agneyastra, the fire weapon of the old epics: a great ball of fire. The sword is put away, four signs are struck with both hands, each calling one syllable
 * of its name, आ · ग्ने · या · स्त्र: palms, lotus, heat, flame. The little fire lit by the last is caught in his cupped hands, and he fills
 * his chest and blows it off his palms, the way embers are blown alight.
 *
 * It is slow on purpose: about a second standing still. Until the fire leaves his lips nothing is spent, and a
 * dash, jump or deflect breaks it off at any time. With the sword already at the belt the first frames are saved.
 */
const SIGNS = [16, 23, 30, 37], INHALE = 44, BLOW = 58, LAUNCH = 62, END = 96;
const SHAPES = ['palms', 'lotus', 'heat', 'flame'] as const;
/** how high each sign is held, so the hands travel between them */
const HEIGHT = [0, 1.8, -0.8, 1.2];

/** The bowl of his hands, held just below and before the lips. */
const BOWL: Vec = { x: 5.4, y: 3.6 };

const CALM: Partial<Pose> = { lean: 0.06, chest: 0.04, head: 0.02, armF: 0.05, elbF: 0.45, armB: 0.12, elbB: 0.5, sword: 2.74, edge: -1, twist: -0.3, eye: 1 };
const SEAL: Partial<Pose> = { ...CALM, lean: 0.1, chest: 0.08, head: 0.13, twist: -0.2 };
const FILL: Partial<Pose> = { ...CALM, lean: -0.16, chest: -0.27, head: -0.14, twist: -0.25, eye: 2 };
const BREATHE: Partial<Pose> = { ...CALM, lean: 0.34, chest: 0.2, head: -0.32, twist: 0.0 };

const keys = (f: number, b: number): Key[] => [
  { t: 0, p: CALM, hip: 19.4, f: [f, 0], b: [b, 0] },
  { t: 5, p: { ...SEAL, head: 0.18 }, hip: 18.8, f: [lerp(f, 9.5, 0.6), Math.abs(f - 9.5) > 2 ? 2 : 0], b: [b, 0], ease: easeInOut },
  { t: 9, p: SEAL, hip: 18.4, f: [9.5, 0], b: [lerp(b, -9, 0.6), Math.abs(b + 9) > 2 ? 1.6 : 0], ease: easeInOut },
  { t: 13, p: SEAL, hip: 18.3, f: [9.5, 0], b: [-9, 0], ease: easeInOut },
  { t: INHALE - 2, p: SEAL, hip: 18.3, f: [9.5, 0], b: [-9, 0] },
  { t: INHALE + 8, p: FILL, hip: 19.6, hx: -2.2, f: [9.5, 0], b: [-9, 0], ease: easeInOut },
  { t: BLOW - 3, p: { ...FILL, lean: -0.2, chest: -0.32, head: -0.17 }, hip: 19.8, hx: -2.8, f: [9.5, 0], b: [-9, 0], ease: easeInOut },
  { t: BLOW, p: { ...FILL, lean: 0.06, chest: -0.1, head: -0.12, eye: 1 }, hip: 18.2, hx: 1, f: [13.5, 2.2], b: [-9, 0], ease: easeInOut },
  { t: LAUNCH, p: BREATHE, hip: 16.4, hx: 4.2, f: [16, 0], b: [-9, 0], ease: easeOutCubic },
  { t: LAUNCH + 13, p: { ...BREATHE, lean: 0.38, chest: 0.24 }, hip: 16.2, hx: 4.6, f: [16, 0], b: [-9, 0], ease: easeInOut },
  { t: LAUNCH + 22, p: { ...CALM, lean: 0.16, chest: 0.08 }, hip: 17.8, hx: 2.6, f: [13, 1.4], b: [-9, 0], ease: easeInOut },
  { t: END, p: CALM, hip: 19.4, hx: 0.8, f: [10.5, 0], b: [-9, 0], ease: easeInOut },
];

/** How far apart the hands are: they open just before each sign, and strike together on it. */
const apart = (t: number) => { for (const s of SIGNS) if (t < s && t >= s - 4) return Math.sin((Math.PI * (s - t)) / 4.6); return 0; };
const struck = (t: number) => { let n = -1; for (const s of SIGNS) if (t >= s) n++; return n; };

/** What is seen round him while he casts: the seal on the ground (behind), the syllables and the breath (in front). */
class Cast implements Effect {
  private t = 0;
  private out = 1;
  private at: Vec;
  constructor(private p: Player, public front: boolean) { this.at = { x: p.cx, y: p.y + p.h }; }
  private get on() { return this.p.state === 'skill' && this.p.skill === def; }

  update(dt: number): boolean {
    if (this.on) this.t = now(this.p, this.p.t);
    if (!this.on || this.t > LAUNCH + 10) this.out -= dt * 4;
    return this.out > 0;
  }
  draw(c: CanvasRenderingContext2D) {
    c.save();
    if (this.front) this.word(c); else this.seal(c);
    c.restore();
  }

  private seal(c: CanvasRenderingContext2D) {
    const n = struck(this.t);
    if (n < 0) return;
    const hot = clamp((this.t - SIGNS[0]) / (INHALE - SIGNS[0]), 0, 1), col = (a: number) => `rgba(${Math.round(lerp(95, 255, hot))},${Math.round(lerp(227, 150, hot))},${Math.round(lerp(224, 48, hot))},${a * this.out})`;
    const snap = Math.max(0, 1 - (this.t - SIGNS[n]) / 6), open = easeOutCubic(clamp((this.t - SIGNS[0]) / 10, 0, 1));
    c.translate(this.at.x, this.at.y + 2); c.scale(1, 0.26);
    const r = 44 * open + 4 * snap, spin = this.t * 0.022;
    c.globalCompositeOperation = 'lighter';
    const g = c.createRadialGradient(0, 0, 4, 0, 0, r * 1.25);
    g.addColorStop(0, col(0.34 + 0.2 * snap)); g.addColorStop(0.75, col(0.14)); g.addColorStop(1, col(0));
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, r * 1.25, 0, TAU); c.fill();
    c.strokeStyle = col(0.85); c.lineWidth = 1.6;
    c.beginPath(); c.arc(0, 0, r, 0, TAU); c.stroke();
    c.lineWidth = 0.9; c.beginPath(); c.arc(0, 0, r * 0.88, 0, TAU); c.stroke();
    // a ring of petals for every sign struck, and the six-pointed star once they are done
    for (let k = 0; k <= n; k++) {
      const q = r * (0.78 - k * 0.16), m = 12 - k * 2, dir = k % 2 ? -1 : 1, w = (Math.PI / m) * 0.92;
      c.lineWidth = k === n ? 1.1 + snap : 1.0;
      c.beginPath();
      for (let i = 0; i < m; i++) {
        const a = spin * dir * (1 + k * 0.4) + (i / m) * TAU, p = (s: number, f: number): [number, number] => [Math.cos(a + s * w) * q * f, Math.sin(a + s * w) * q * f];
        c.moveTo(...p(-1, 0.8)); c.quadraticCurveTo(...p(-0.8, 1.05), ...p(0, 1.14)); c.quadraticCurveTo(...p(0.8, 1.05), ...p(1, 0.8));
      }
      c.stroke();
    }
    if (n === 3) for (const o of [0, Math.PI / 3]) { c.lineWidth = 1.4; c.beginPath(); for (let i = 0; i < 4; i++) { const a = spin * 2 + o + (i / 3) * TAU; c.lineTo(Math.cos(a) * r * 0.88, Math.sin(a) * r * 0.88); } c.stroke(); }
  }

  private word(c: CanvasRenderingContext2D) {
    const p = this.p, t = this.t, m = p.toWorld(lips(p.joints));
    // Each syllable is written in the air where it was called, and all of them are breathed in again. They stand left to
    // right whichever way he faces, because that is how the script is read.
    if (this.on || this.out > 0.5) AGNEYASTRA.forEach((id, i) => {
      const age = t - SIGNS[i];
      if (age < 0) return;
      const a = -Math.PI / 2 + (i - 1.5) * 0.66, pull = Math.pow(clamp((t - INHALE - i * 1.6) / 9, 0, 1), 2);
      if (pull >= 1) return;
      const hx = this.at.x + Math.cos(a) * 47, hy = this.at.y - 48 + Math.sin(a) * 31 + Math.sin(t * 0.12 + i * 1.6) * 1.2;
      const x = lerp(hx, m.x, pull), y = lerp(hy, m.y, pull), size = 14.5 * (1 + 0.7 * Math.max(0, 1 - age / 6)) * (1 - 0.8 * pull);
      drawSyllable(c, id, x, y, size, clamp((age + 1.5) / 6, 0, 1), clamp(1 - age / 14, 0, 1) * 0.7 + 0.3, t / 60, Math.min(1, (age + 1) / 2) * this.out);
    });
    if (!this.on) return;
    const fill = seg(t, INHALE + 4, BLOW); // the fire gathering in his chest shows at his lips
    if (t < LAUNCH + 4) glow(c, m.x, m.y, 5 + 15 * fill, '255,160,60', 0.5 * fill);
    if (t >= BLOW + 1 && t < LAUNCH + 15) {
      const k = clamp((t - BLOW - 1) / 4, 0, 1), end = 1 - seg(t, LAUNCH + 7, LAUNCH + 15);
      drawBreath(c, m.x + p.facing * 5, m.y + 0.6, p.facing, 46 * k * (0.35 + 0.65 * end), t / 60, 0.3 + 0.7 * end);
    }
  }
}

const def: SkillDef = {
  id: 'fireball',
  name: 'Agneyastra',
  hud: 'Agneya',
  about: 'The great fireball: four signs and a deep breath. Slow. Burns shields.',
  cost: 40,
  allowAir: false,
  usesSword: false,
  handsFree: true,
  cancelFrom: 4,
  start(p, w) {
    begin(p, this); // (paid when the fire leaves him)
    w.fx.push(new Cast(p, false), new Cast(p, true));
    sfx.play('cloth', 0.7);
  },
  update(p, w, t) {
    const c = now(p, t);
    p.vx = approach(p.vx, 0, 3000 * DT);
    p.applyGravity();
    p.physics(w);
    if (!p.onGround) return true;
    const n = SIGNS.indexOf(c), m = p.toWorld(lips(p.joints));
    if (n >= 0) {
      sfx.play('sign', 1 + n * 0.25);
      const h = p.toWorld({ x: p.joints.chest.x + 7, y: p.joints.chest.y });
      const col = n < 2 ? '#8ff0ea' : '#ffb04a';
      w.fx.push(new Ring(h.x, h.y, 9, 24 + n * 4, 0.22, col, 1.5));
      for (let i = 0; i < 7; i++) { // sparks struck off the palms, outward, so the hands stay clear
        const a = (i / 7) * TAU + rand(-0.3, 0.3), v = rand(110, 190);
        w.particles.spawn({ type: 'spark', x: h.x + Math.cos(a) * 9, y: h.y + Math.sin(a) * 9, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(0.12, 0.22), size: 0.9, color: col, drag: 0.88 });
      }
      w.camera.addTrauma(0.04 + n * 0.015);
    }
    if (c === INHALE) sfx.play('inhale');
    if (c >= INHALE && c < BLOW - 4) for (let i = 0; i < 2; i++) { // the air round him is drawn in, already alight
      const a = rand(-1.3, 1.3), r = rand(26, 58);
      w.particles.spawn({ type: 'chakra', x: m.x + p.facing * Math.cos(a) * r, y: m.y + Math.sin(a) * r * 0.8, vx: 0, vy: 0, life: 0.34, size: rand(0.9, 2), color: i ? '#ffb04a' : '#ff7a2a', drag: 0.9, target: () => p.toWorld(lips(p.joints)) });
    }
    if (c === BLOW) sfx.play('fireBlow');
    if (c === LAUNCH) {
      p.chakra = Math.max(0, p.chakra - this.cost);
      const x = m.x + p.facing * 24, ground = p.y + p.h;
      const ball = new Projectile('fireball', x, m.y, p.facing * 300, 0, 'player', 48, p, 7, 150);
      ball.gy = ground;
      w.projectiles.push(ball);
      w.fx.push(new Ring(x, m.y, 5, 34, 0.26, '#ffd257', 3));
      w.particles.embers(x, m.y, 16, '#ff9a4a', 130);
      w.particles.dust(p.cx - p.facing * 8, ground, 6, -p.facing);
      w.screenFlash('#ffb35c', 0.16);
      w.camera.addTrauma(0.28);
      p.vx = -p.facing * 90; // it pushes him back on his heels
      input.rumble(200, 0.5, 0.8);
    }
    if (c > LAUNCH + 14 && (input.buffered('attack', 8) || (c > LAUNCH + 20 && input.moveX() !== 0))) return true;
    return c >= END;
  },
  pose(p, t) {
    const d = p.skillData, c = now(p, t), out = drawing(keys(d.front, d.back), c, d.lead === 1);
    const n = struck(c);
    if (n >= 0 && c < INHALE) { const k = Math.exp(-(c - SIGNS[n]) / 2.5); out.chest += 0.06 * k; out.head += 0.05 * k; } // each sign is struck with the whole body
    if (c > LAUNCH && c < LAUNCH + 14) out.chest += 0.018 * Math.sin(c * 2.4); // the force of it shakes him
    const w = seg(c, 5, 12) * (1 - seg(c, LAUNCH + 13, LAUNCH + 28));
    if (w <= 0) return out;
    const j = solve(out), q = lips(j), up = seg(c, INHALE - 1, INHALE + 8);
    let hgt = HEIGHT[Math.max(0, n)];
    if (n < 3 && n >= 0) hgt = lerp(hgt, HEIGHT[n + 1], seg(c, SIGNS[n + 1] - 4, SIGNS[n + 1]));
    const chest: Vec = { x: j.chest.x + j.fUp.x * 8.2 + j.uUp.x * (hgt - 0.4), y: j.chest.y + j.fUp.y * 8.2 + j.uUp.y * (hgt - 0.4) };
    const at: Vec = { x: lerp(chest.x, q.x + BOWL.x, up), y: lerp(chest.y, q.y + BOWL.y, up) }, o = apart(c);
    return reach(out, j, { x: at.x - 0.7 - 2.8 * o, y: at.y + 0.3 + 1.8 * o }, { x: at.x + 0.8 + 2.0 * o, y: at.y - 2.0 * o }, w);
  },
  sign(p, t) {
    const c = now(p, t), n = struck(c);
    if (n < 0 || c > LAUNCH + 14) return undefined;
    if (c >= INHALE + 4) return { id: 'bowl', glow: c < BLOW ? 0.3 : 0.55, hot: c < LAUNCH + 2 ? 1 : 0.5 };
    if (apart(c) > 0.45) return undefined; // on their way to the next
    return { id: SHAPES[n], glow: 0.25 + 0.75 * Math.exp(-(c - SIGNS[n]) / 3), hot: n / 3 };
  },
};

registerSkill(def);
