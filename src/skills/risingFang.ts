import { approach, easeOutCubic } from '../core/math';
import { sfx } from '../core/audio';
import { hitbox } from '../combat/hitbox';
import { Ring } from '../render/fx';
import { CREAM } from '../render/particles';
import { track, Pose } from '../player/monkeyRig';
import { APEX } from '../player/poses';
import { registerSkill } from './registry';
import type { SkillDef } from './skill';

const DT = 1 / 60;
let spinSet = new Set<unknown>();

/** A corkscrew uppercut: Sen launches upward, the blade spinning around him. Once per airtime. */
const def: SkillDef = {
  id: 'risingFang',
  name: 'Rising Fang',
  hud: 'Fang',
  input: 'up',
  about: 'A spinning cut that carries you upward.',
  cost: 20,
  allowAir: true,
  usesSword: true,
  trail: [5, 22],
  canUse: (p) => !p.risingUsed,
  start(p) {
    p.risingUsed = true;
    spinSet = new Set();
  },
  update(p, w, t) {
    if (t < 4) {
      p.vx = approach(p.vx, 0, 2000 * DT);
      if (p.onGround) p.applyGravity(); else p.vy = approach(p.vy, 0, 2400 * DT);
      p.physics(w);
      return false;
    }
    if (t === 4) {
      p.risingUsed = true;
      p.vy = -610;
      p.vx = p.facing * 60;
      p.onGround = false;
      p.squash(0.7, 1.35);
      sfx.play('rising');
      w.particles.dust(p.cx, p.y + p.h, 8);
      w.fx.push(new Ring(p.cx, p.y + p.h, 4, 30, 0.25, CREAM, 3));
    }
    if (t <= 22) {
      if ((t - 4) % 6 === 0) spinSet = new Set();
      w.addHitbox(hitbox({
        x: p.cx - 30, y: p.y - 26, w: 60, h: 62, team: 'player', owner: p, hitSet: spinSet,
        damage: 10, kbx: p.facing * 60, kby: -330, hitstop: 3, shake: 0.1, kind: 'spin', srcX: p.cx, chakra: 2.4,
      }));
      if (t % 3 === 0) sfx.play('swish', 0.5);
    }
    p.airControl(1200);
    p.applyGravity(0.85);
    p.physics(w);
    return t >= 27 || (t > 10 && p.onGround);
  },
  pose(_p, t) {
    if (t < 4) return track(t, [[0, { lean: 0.4, legF: 0.6, kneeF: 1.5, legB: -0.4, kneeB: 1.3, armF: -0.4, elbF: 0.45, sword: 2.72, edge: -1, eye: 1 }]]);
    if (t <= 22) {
      const spin: Pose = track(t - 4, [[0, { ground: false, lean: 0.1, legF: 1.1, kneeF: 1.9, legB: 0.6, kneeB: 1.8, armF: 1.57, elbF: 0, armB: -1.4, sword: 0.05, edge: -1, eye: 1, tailUp: 1 }]]);
      spin.rot = ((t - 4) / 18) * Math.PI * 4;
      return spin;
    }
    return track(t - 22, [[0, { ...APEX, eye: 1 }], [5, APEX, easeOutCubic]]);
  },
};

registerSkill(def);
