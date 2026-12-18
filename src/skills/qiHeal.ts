import { T } from '../tuning';
import { approach, rand } from '../core/math';
import { sfx } from '../core/audio';
import { input } from '../core/input';
import { Ring, TextPop } from '../render/fx';
import { GOLD } from '../render/particles';
import { pose } from '../player/monkeyRig';
import { registerSkill } from './registry';
import type { SkillDef } from './skill';

const DT = 1 / 60;
const CHANNEL = 50;
const HEAL = 30;

const MEDITATE = pose({ lean: 0.05, head: 0.05, legF: 1.3, kneeF: 2.3, legB: -0.2, kneeB: 2.4, armF: 0.9, elbF: 2.0, armB: 0.9, elbB: 2.0, sword: 1.45, eye: 2, tailUp: 0.9 });

/**
 * Qi Breath: hold to kneel and draw Qi into the body. Rooted and vulnerable;
 * a hit interrupts it. Qi is only spent when a breath completes. Keep holding to chain.
 */
const def: SkillDef = {
  id: 'qiHeal',
  name: 'Qi Breath',
  hud: 'Heal',
  input: 'heal',
  cost: 2,
  allowAir: false,
  usesSword: false,
  start(p) {
    p.qi += this.cost; // refund the up-front charge: paid on completion instead
    p.skillData.base = 0;
  },
  update(p, w, t) {
    p.vx = approach(p.vx, 0, 3000 * DT);
    p.applyGravity();
    p.physics(w);
    if (!input.held('heal') || !p.onGround) return true;
    const ct = t - p.skillData.base;
    if (ct % 3 === 0) {
      const a = rand(0, Math.PI * 2), r = rand(26, 44);
      w.particles.spawn({ type: 'qi', x: p.cx + Math.cos(a) * r, y: p.cy + Math.sin(a) * r, vx: 0, vy: 0, life: 0.5, size: rand(1, 2), color: GOLD, drag: 0.9, target: () => p.center() });
    }
    if (ct === CHANNEL) {
      p.qi = Math.max(0, p.qi - this.cost);
      p.hp = Math.min(T.maxHp, p.hp + HEAL);
      sfx.play('heal');
      w.fx.push(new Ring(p.cx, p.cy, 4, 40, 0.4, GOLD, 3));
      w.fx.push(new TextPop(p.cx, p.y - 6, `+${HEAL}`, GOLD, 10));
      w.particles.embers(p.cx, p.cy, 14, GOLD, 80);
      p.squash(1.1, 0.92);
      if (p.qi >= this.cost && p.hp < T.maxHp) { p.skillData.base = t + 1; return false; }
      return true;
    }
    return false;
  },
  pose() {
    return MEDITATE;
  },
};

registerSkill(def);
