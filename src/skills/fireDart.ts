import { approach, clamp, easeInOut, easeOutCubic } from '../core/math';
import { sfx } from '../core/audio';
import { Projectile } from '../enemies/projectile';
import { Key, drawing } from '../enemies/keyed';
import { drawFlames, glow } from '../render/fire';
import { Ring } from '../render/fx';
import type { Effect } from '../render/fx';
import { Pose, track } from '../player/monkeyRig';
import type { Player } from '../player/player';
import { begin, pay } from './cast';
import { registerSkill } from './registry';
import type { SkillDef } from './skill';

const DT = 1 / 60, LAUNCH = 8, END = 23;

const WIND: Partial<Pose> = { lean: -0.06, chest: -0.14, head: 0.1, twist: 0.4, armF: -0.2, elbF: 0.5, armB: -0.95, elbB: 1.7, sword: 2.6, eye: 1 };
const THROW: Partial<Pose> = { lean: 0.3, chest: 0.16, head: -0.22, twist: -0.7, armF: -0.75, elbF: 0.35, armB: 1.5, elbB: 0.04, sword: 2.8, eye: 1 };
const AFTER: Partial<Pose> = { lean: 0.14, chest: 0.08, head: -0.06, twist: -0.4, armF: -0.4, elbF: 0.36, armB: 0.5, elbB: 0.55, sword: 2.74, eye: 1 };

const keys = (f: number, b: number): Key[] => [
  { t: 0, p: AFTER, hip: 19, f: [f, 0], b: [b, 0] },
  { t: 4, p: WIND, hip: 18.2, hx: -1.6, f: [f + 1, 2.2], b: [b, 0], ease: easeOutCubic },
  { t: LAUNCH, p: THROW, hip: 16.8, hx: 3.4, f: [clamp(f + 5, 12, 17), 0], b: [b, 0], ease: easeInOut },
  { t: LAUNCH + 4, p: { ...THROW, lean: 0.34, chest: 0.2, armB: 1.42 }, hip: 16.6, hx: 3.8, f: [clamp(f + 5, 12, 17), 0], b: [b, 0], ease: easeOutCubic },
  { t: END, p: AFTER, hip: 18.6, hx: 1.4, f: [clamp(f + 5, 12, 17), 0], b: [b, 0], ease: easeInOut },
];

/** The fire lit in his open palm, until it is thrown. */
class Palm implements Effect {
  front = true;
  constructor(private p: Player) {}
  private get on() { return this.p.state === 'skill' && this.p.skill === def && this.p.t <= LAUNCH; }
  update() { return this.on; }
  draw(c: CanvasRenderingContext2D) {
    if (!this.on) return;
    const h = this.p.toWorld(this.p.joints.haB), k = clamp(this.p.t / 4, 0, 1);
    glow(c, h.x, h.y, 15 * k, '255,150,60', 0.75 * k);
    drawFlames(c, h.x, h.y + 2, 6, 10 * k, this.p.t / 30, 1, k);
  }
}

/** A handful of fire, lit in the free palm and thrown. The sword stays where it is, and it can be done in the air. */
const def: SkillDef = {
  id: 'fireDart',
  name: 'Fire Dart',
  hud: 'Dart',
  about: 'A quick handful of fire, thrown with the free hand. Works in the air.',
  cost: 15,
  allowAir: true,
  usesSword: false,
  cancelFrom: LAUNCH + 2,
  start(p, w) {
    begin(p, this);
    p.skillData.air = p.onGround ? 0 : 1;
    w.fx.push(new Palm(p));
    sfx.play('cloth', 0.6);
  },
  update(p, w, t) {
    if (p.skillData.air) { // he hangs for a moment while he throws
      p.vy = approach(p.vy, 20, 3000 * DT);
      p.vx = approach(p.vx, 0, 900 * DT);
    } else {
      p.vx = approach(p.vx, 0, 2400 * DT);
      p.applyGravity();
    }
    p.physics(w);
    if (t === LAUNCH) {
      pay(p, this);
      const h = p.toWorld(p.joints.haB), x = p.cx + p.facing * 17, y = Math.min(h.y, p.y + 16);
      w.projectiles.push(new Projectile('ember', x, y, p.facing * 450, 0, 'player', 24, p, 5.5, 62));
      w.fx.push(new Ring(x, y, 3, 18, 0.18, '#ffd257', 2));
      w.particles.embers(x, y, 8, '#ff9a4a', 100);
      sfx.play('bolt');
      p.vx -= p.facing * 60;
      w.camera.addTrauma(0.08);
    }
    return t >= END;
  },
  pose(p, t) {
    if (!p.skillData.air) return drawing(keys(p.skillData.front, p.skillData.back), t, p.skillData.lead === 1);
    const legs = { legF: 0.7, kneeF: 1.1, legB: -0.3, kneeB: 0.7 };
    const ps = track(t, [[0, { ...AFTER, ...legs }], [4, { ...WIND, ...legs }, easeOutCubic], [LAUNCH, { ...THROW, ...legs, legB: -0.6 }, easeInOut], [END, { ...AFTER, ...legs }, easeInOut]]);
    ps.ground = p.onGround;
    return ps;
  },
};

registerSkill(def);
