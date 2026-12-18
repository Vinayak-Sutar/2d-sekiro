import { approach, easeInOut, easeOutCubic } from '../core/math';
import { sfx } from '../core/audio';
import { Projectile } from '../enemies/projectile';
import { Ring } from '../render/fx';
import { track } from '../player/monkeyRig';
import { registerSkill } from './registry';
import type { SkillDef } from './skill';

const DT = 1 / 60;

/** A paper talisman wrapped in ember-ink, flicked from Sen's off hand. Pierces one foe, bursts on impact. */
const def: SkillDef = {
  id: 'emberBolt',
  name: 'Ember Bolt',
  hud: 'Bolt',
  input: 'side',
  cost: 1,
  allowAir: true,
  usesSword: false,
  cancelFrom: 9,
  start(p) {
    p.skillData.air = p.onGround ? 0 : 1;
  },
  update(p, w, t) {
    if (p.skillData.air) {
      // brief hover: casting in the air holds Sen aloft for a beat
      p.vy = approach(p.vy, 20, 3000 * DT);
      p.vx = approach(p.vx, 0, 900 * DT);
    } else {
      p.vx = approach(p.vx, 0, 2400 * DT);
      p.applyGravity();
    }
    p.physics(w);
    if (t === 6) {
      const hx = p.cx + p.facing * 12, hy = p.y + 12;
      const proj = new Projectile('talisman', hx, hy, p.facing * 640, 0, 'player', 28, p, 6, 55);
      proj.pierce = 1;
      w.projectiles.push(proj);
      w.fx.push(new Ring(hx, hy, 2, 16, 0.18, '#ff9a4a', 2));
      w.particles.embers(hx, hy, 8, '#ff9a4a', 90);
      sfx.play('bolt');
      p.vx -= p.facing * 70;
      w.camera.addTrauma(0.08);
    }
    return t >= 17;
  },
  pose(p, t) {
    const ps = track(t, [
      [0, { lean: -0.1, armB: -2.4, elbB: 0.6, sword: 2.6, armF: -0.6, elbF: 0.5, eye: 1, legF: 0.4, kneeF: 0.7, legB: -0.4, kneeB: 0.4 }],
      [6, { lean: 0.4, armB: 1.55, elbB: 0.0, sword: 2.75, armF: -0.9, elbF: 0.3, eye: 1, legF: 0.7, kneeF: 0.9, legB: -0.6, kneeB: 0.3, head: -0.2 }, easeOutCubic],
      [17, { lean: 0.2, armB: 0.3, elbB: 0.6, armF: 0.6, elbF: 0.9, sword: 0.6, eye: 1 }, easeInOut],
    ]);
    ps.ground = p.onGround;
    return ps;
  },
};

registerSkill(def);
