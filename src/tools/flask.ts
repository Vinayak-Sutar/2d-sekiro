import { T } from '../tuning';
import { TAU, easeInOut, lerp, rand } from '../core/math';
import { sfx } from '../core/audio';
import { Key, drawing } from '../enemies/keyed';
import { armTo } from '../player/sheath';
import { Pose, lerpAngle, solve } from '../player/monkeyRig';
import { Ring, TextPop } from '../render/fx';
import type { Effect } from '../render/fx';
import { glow } from '../render/fire';
import { begin, lips, moveOn, seg, stand } from '../skills/cast';
import type { SkillDef } from '../skills/skill';
import type { Player } from '../player/player';
import { registerFlask } from './pouch';

const RAISE = 8, LIPS = 17, HEAL = 27, LOWER = 33, END = 46, AMOUNT = 50;
const GOLDEN = '#ffcf6a';

const STAND: Partial<Pose> = { lean: 0.06, chest: 0.04, head: 0.0, twist: -0.3, armF: -0.25, elbF: 0.35, armB: 0.2, elbB: 0.5, sword: 2.74, eye: 1 };
const DRINK: Partial<Pose> = { ...STAND, lean: -0.1, chest: -0.16, head: -0.42, twist: -0.2, armF: -0.15, eye: 2 };

const keys = (f: number, b: number): Key[] => [
  { t: 0, p: STAND, hip: 19.2, f: [f, 0], b: [b, 0] },
  { t: RAISE, p: { ...STAND, head: 0.16 }, hip: 18.9, f: [f, 0], b: [b, 0], ease: easeInOut },
  { t: LIPS, p: DRINK, hip: 19.5, hx: -1, f: [f, 0], b: [b, 0], ease: easeInOut },
  { t: LOWER, p: { ...DRINK, head: -0.5, chest: -0.2 }, hip: 19.7, hx: -1.4, f: [f, 0], b: [b, 0], ease: easeInOut },
  { t: END, p: STAND, hip: 19.2, f: [f, 0], b: [b, 0], ease: easeInOut },
];
const up = (t: number) => seg(t, RAISE - 2, LIPS) * (1 - seg(t, LOWER, END - 3));

/** A small copper flask, its neck along +x from the origin, where it is held. */
export function drawFlask(c: CanvasRenderingContext2D, full: boolean) {
  c.fillStyle = '#16120f'; c.beginPath(); c.arc(-3.4, 0, 5, 0, TAU); c.fill(); c.fillRect(0, -1.9, 6, 3.8);
  c.fillStyle = '#b4622f'; c.beginPath(); c.arc(-3.4, 0, 4.2, 0, TAU); c.fill(); c.fillRect(0, -1.2, 4.8, 2.4);
  c.fillStyle = '#e2a05c'; c.beginPath(); c.ellipse(-4.2, -1.4, 2.2, 1.4, -0.4, 0, TAU); c.fill();
  c.fillStyle = '#f0d080'; c.fillRect(4.2, -1.8, 1.4, 3.6);
  c.fillStyle = full ? '#ffd778' : '#4a3a30'; c.beginPath(); c.ellipse(-3.2, 0.6, 1.7, 1.9, 0, 0, TAU); c.fill(); // a window of horn: what is left in it
}
class Bottle implements Effect {
  front = true;
  constructor(private p: Player) {}
  private get on() { return this.p.state === 'skill' && this.p.skill === def && this.p.t < END - 4; }
  update() { return this.on; }
  draw(c: CanvasRenderingContext2D) {
    const p = this.p, t = p.t;
    if (!this.on || t < 4) return;
    const h = p.toWorld(p.joints.haB), k = up(t);
    if (t < HEAL + 4) glow(c, h.x, h.y, 14, '255,205,110', 0.45 * k);
    c.save();
    c.translate(h.x, h.y); c.scale(p.facing, 1);
    c.rotate(lerp(-1.3, Math.PI - 0.55 - 0.25 * seg(t, LIPS, LOWER), k)); // upright at his belt, tipped over at his lips
    c.scale(0.86, 0.86); drawFlask(c, t < HEAL);
    c.restore();
  }
}

/** The flask: half his health, three times, until he next rests at a fire. Nothing is used if he is stopped before he swallows. */
const def: SkillDef = {
  id: 'flask',
  name: 'Amrit Flask',
  hud: 'Heal',
  cost: 0,
  stock: 3,
  allowAir: false,
  usesSword: false,
  cancelFrom: 4,
  canUse: (p) => p.hp < T.maxHp || p.ail.fill > 0 || p.ail.active,
  start(p, w) {
    begin(p, this);
    w.fx.push(new Bottle(p));
    sfx.play('cloth', 0.7);
  },
  update(p, w, t) {
    if (!stand(p, w)) return true;
    if (t === RAISE) sfx.play('cork');
    if (t === LIPS + 1 || t === LIPS + 7) sfx.play('drink');
    if (t > LIPS && t < LOWER && t % 2 === 0) {
      const a = rand(0, TAU), r = rand(20, 34);
      w.particles.spawn({ type: 'chakra', x: p.cx + Math.cos(a) * r, y: p.cy + Math.sin(a) * r, vx: 0, vy: 0, life: 0.45, size: rand(0.8, 1.7), color: GOLDEN, drag: 0.9, target: () => p.center() });
    }
    if (t === HEAL) {
      p.spend(w, this);
      p.hp = Math.min(T.maxHp, p.hp + AMOUNT); p.ail.clear();
      sfx.play('heal');
      w.fx.push(new Ring(p.cx, p.cy, 4, 38, 0.4, GOLDEN, 3), new TextPop(p.cx, p.y - 6, `+${AMOUNT}`, GOLDEN, 10));
      w.particles.embers(p.cx, p.cy, 14, GOLDEN, 80);
    }
    return t >= END || moveOn(t, LOWER);
  },
  pose(p, t) {
    const d = p.skillData, out = drawing(keys(d.front, d.back), t, d.lead === 1), k = up(t);
    if (t >= LIPS && t < LOWER) out.chest += 0.03 * Math.sin(t * 0.9); // swallowing
    if (k <= 0) return out;
    const j = solve(out), q = lips(j), a = armTo(j.shB, { x: q.x + 6.4, y: q.y - 2.4 });
    out.armB = lerpAngle(out.armB, a.arm, k); out.elbB = lerp(out.elbB, a.elbow, k);
    return out;
  },
};

registerFlask(def);
