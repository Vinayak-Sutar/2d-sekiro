import { approach, easeInOut, easeOutCubic } from '../core/math';
import { sfx } from '../core/audio';
import { hitbox } from '../combat/hitbox';
import { Afterimage, BurstLines, CustomFx } from '../render/fx';
import { CREAM, GOLD, INK } from '../render/particles';
import { track } from '../player/monkeyRig';
import { registerSkill } from './registry';
import type { SkillDef } from './skill';

const DT = 1 / 60;
let set = new Set<unknown>();

/**
 * Counter Strike — free, triggered by Attack within the window after a perfect parry.
 * A held breath, then a blurring dash-cut straight through the enemy. Pays off parrying instantly.
 */
const def: SkillDef = {
  id: 'counterStrike',
  name: 'Counter Strike',
  hud: 'Counter',
  input: 'counter',
  cost: 0,
  allowAir: true,
  usesSword: true,
  cancelFrom: 20,
  start(p) {
    set = new Set();
    p.iframes = Math.max(p.iframes, 22);
    p.skillData.x0 = p.cx;
    p.skillData.y0 = p.cy;
  },
  update(p, w, t) {
    if (t < 3) {
      p.vx = 0; p.vy = 0;
      p.physics(w);
      return false;
    }
    if (t === 3) { sfx.play('counter'); w.camera.kick(0.04); }
    if (t < 14) {
      p.vx = p.facing * 650;
      p.vy = 0;
      p.physics(w);
      const x = p.facing > 0 ? p.cx - 14 : p.cx - 46;
      w.addHitbox(hitbox({
        x, y: p.y - 8, w: 60, h: p.h + 12, team: 'player', owner: p, hitSet: set,
        damage: 45, kbx: p.facing * 360, kby: -180, hitstop: 9, shake: 0.5, kind: 'counter', srcX: p.cx - p.facing * 30, qi: 0.5,
        onHit: (target, ww) => {
          const e = target as { cx: number; cy: number };
          ww.fx.push(new BurstLines(e.cx, e.cy, 14, 14, 80, 0.3, INK));
          ww.screenFlash('#fff6e0', 0.25);
        },
      }));
      if (t % 2 === 1) w.fx.push(new Afterimage(p.joints, p.pose, p.cx, p.y + p.h, p.facing, t % 4 === 1 ? GOLD : '#2d2520', 0.25));
      if (t === 13) {
        const x0 = p.skillData.x0, y0 = p.skillData.y0, x1 = p.cx, y1 = p.cy;
        w.fx.push(new CustomFx(0.3, (ctx, k) => {
          ctx.globalAlpha = 1 - k;
          ctx.strokeStyle = INK;
          ctx.lineWidth = 7 * (1 - k);
          ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
          ctx.strokeStyle = CREAM;
          ctx.lineWidth = 3 * (1 - k);
          ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
          ctx.globalAlpha = 1;
        }));
      }
      return false;
    }
    p.vx = approach(p.vx, 0, 2600 * DT);
    p.applyGravity();
    p.physics(w);
    return t >= 30;
  },
  pose(p, t) {
    const ps = track(t, [
      [0, { lean: 0.6, armF: -0.3, elbF: 1.8, sword: 2.9, legF: 0.9, kneeF: 1.6, legB: -0.7, kneeB: 1.2, eye: 1, armB: 0.8, elbB: 1.2 }],
      [3, { lean: 0.95, head: -0.5, armF: 1.57, elbF: 0, sword: 0.05, legF: 0.9, kneeF: 1.3, legB: -1.2, kneeB: 0.3, eye: 1, armB: -1.5 }, easeOutCubic],
      [14, { lean: 0.6, armF: 2.5, elbF: 0.2, sword: 2.3, legF: 0.8, kneeF: 1.0, legB: -0.7, kneeB: 0.4, eye: 1, armB: -1.0 }, easeOutCubic],
      [30, { lean: 0.2, armF: 0.7, elbF: 0.9, sword: 0.6, eye: 1 }, easeInOut],
    ]);
    ps.ground = p.onGround;
    return ps;
  },
};

registerSkill(def);
