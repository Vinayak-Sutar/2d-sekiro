import { approach, easeInOut, easeOutCubic } from '../core/math';
import { sfx } from '../core/audio';
import { input } from '../core/input';
import { hitbox } from '../combat/hitbox';
import { Ring, StoneSpike } from '../render/fx';
import { CREAM, INK } from '../render/particles';
import { track, Pose } from '../player/monkeyRig';
import { registerSkill } from './registry';
import type { SkillDef } from './skill';
import type { Player } from '../player/player';
import type { World, Actor } from '../world';

const DT = 1 / 60;
const WAVE_SPEED = 400;
const WAVE_RANGE = 6 * 32;

/**
 * One travelling ripple of stone teeth. It hugs the ground and stops at walls and ledges,
 * so level geometry shapes how far the attack reaches.
 */
class RippleWave implements Actor {
  traveled = 0;
  spikeAcc = 0;
  hitSet = new Set<unknown>();
  constructor(public x: number, public gy: number, public dir: number, public damage: number, public delay: number, public scale: number) {}

  update(w: World): boolean {
    if (this.delay > 0) { this.delay--; return true; }
    const step = this.dir * WAVE_SPEED * DT;
    const ahead = this.x + this.dir * 8;
    if (w.map.solidAt(ahead, this.gy - 10) || !w.map.standableAt(ahead, this.gy + 4) || this.traveled >= WAVE_RANGE) return false;
    this.x += step;
    this.traveled += Math.abs(step);
    this.spikeAcc += Math.abs(step);
    while (this.spikeAcc >= 11) {
      this.spikeAcc -= 11;
      const fade = 1 - (this.traveled / WAVE_RANGE) * 0.45;
      w.fx.push(new StoneSpike(this.x + (Math.random() - 0.5) * 4, this.gy, (16 + Math.random() * 14) * this.scale * fade, 0.42));
    }
    if (Math.random() < 0.5) w.particles.stones(this.x, this.gy - 2, 1);
    w.addHitbox(hitbox({
      x: this.x - 14, y: this.gy - 34 * this.scale, w: 28, h: 34 * this.scale, team: 'player', owner: w.player,
      hitSet: this.hitSet, damage: this.damage, kbx: this.dir * 120, kby: -260, hitstop: 4, shake: 0.18, kind: 'ripple', srcX: this.x - this.dir * 30, chakra: 2,
    }));
    return true;
  }

  draw(ctx: CanvasRenderingContext2D) {
    if (this.delay > 0) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(this.x, this.gy - 6, 1, this.x, this.gy - 6, 22);
    g.addColorStop(0, 'rgba(255,220,160,0.35)');
    g.addColorStop(1, 'rgba(255,200,120,0)');
    ctx.fillStyle = g;
    ctx.fillRect(this.x - 22, this.gy - 28, 44, 44);
    ctx.restore();
  }
}

function impact(p: Player, w: World) {
  const gx = p.cx + p.facing * 8, gy = p.y + p.h;
  sfx.play('ripple');
  w.camera.addTrauma(0.55);
  w.camera.kick(0.03);
  w.time.stop(4);
  input.rumble(260, 0.8, 1.0);
  w.screenFlash('#fff1d6', 0.18);
  w.fx.push(new Ring(gx, gy - 4, 6, 64, 0.35, CREAM, 4));
  w.fx.push(new Ring(gx, gy - 4, 4, 40, 0.3, INK, 3));
  w.particles.stones(gx, gy - 2, 14);
  w.particles.dust(gx, gy, 12);
  for (const dir of [-1, 1]) {
    w.actors.push(new RippleWave(gx, gy, dir, 20, 0, 1));
    w.actors.push(new RippleWave(gx, gy, dir, 12, 10, 0.7));
  }
  // the plunge itself
  const set = new Set<unknown>();
  w.addHitbox(hitbox({ x: gx - 36, y: gy - 36, w: 72, h: 38, team: 'player', owner: p, hitSet: set, damage: 18, kbx: p.facing * 160, kby: -300, hitstop: 6, shake: 0.2, kind: 'ripple', srcX: p.cx, chakra: 0.1 }));
  p.squash(1.3, 0.75);
}

const RAISED: Partial<Pose> = { ground: false, lean: -0.12, chest: -0.12, armF: 2.75, elbF: 0.7, sword: -1.5, edge: 1, two: 1, legF: 0.5, kneeF: 1.0, legB: -0.3, kneeB: 0.9, eye: 1 };
const SLAM: Partial<Pose> = { ground: true, lean: 0.78, head: -0.3, armF: 0.25, elbF: 0.0, two: 1, sword: 1.57, legF: 1.0, kneeF: 1.9, legB: -0.5, kneeB: 1.1, eye: 1, tailUp: 1 };
const REST: Partial<Pose> = { lean: 0.2, armF: 0.2, elbF: 0.7, sword: 0.4, two: 1, eye: 1 };

const def: SkillDef = {
  id: 'earthRipple',
  name: 'Earth Ripple',
  hud: 'Ripple',
  input: 'down',
  about: 'The sword is driven into the ground and stone waves run out both ways.',
  cost: 40,
  allowAir: true,
  usesSword: true,
  cancelFrom: 24,
  start(p) {
    p.skillData.air = p.onGround ? 0 : 1;
    p.skillData.phase = 0;
    p.skillData.impactT = 0;
    p.atkSet = new Set();
    if (!p.onGround) { p.vy = -170; p.vx *= 0.3; }
    sfx.play('swishHeavy', 0.6);
  },
  update(p, w, t) {
    const d = p.skillData;
    if (!d.air) {
      p.vx = approach(p.vx, 0, 3000 * DT);
      p.applyGravity();
      p.physics(w);
      if (t === 9) impact(p, w);
      return t >= 32;
    }
    if (d.phase === 0) {
      p.vx = approach(p.vx, 0, 2000 * DT);
      p.vy = approach(p.vy, 0, 900 * DT);
      p.physics(w);
      if (t >= 7) { d.phase = 1; p.vy = 860; sfx.play('dash', 0.7); }
    } else if (d.phase === 1) {
      p.vx = 0;
      p.vy = 860;
      w.addHitbox(hitbox({ x: p.x - 8, y: p.y + p.h - 6, w: p.w + 16, h: 22, team: 'player', owner: p, hitSet: p.atkSet, damage: 16, kby: 300, hitstop: 4, kind: 'dive', srcX: p.cx }));
      p.physics(w);
      if (p.onGround) { d.phase = 2; d.impactT = t; impact(p, w); }
      if (t > 150) return true;
    } else {
      p.vx = approach(p.vx, 0, 3000 * DT);
      p.applyGravity();
      p.physics(w);
      return t - d.impactT >= 22;
    }
    return false;
  },
  pose(p, t) {
    const d = p.skillData;
    if (!d.air) {
      return track(t, [
        [0, { lean: 0.3, armF: 0.9, elbF: 1.1, sword: -0.9, two: 1, legF: 0.5, kneeF: 1.2, legB: -0.4, kneeB: 1.1, eye: 1 }],
        [6, { ...RAISED, ground: true }, easeOutCubic],
        [9, SLAM, easeOutCubic],
        [22, SLAM],
        [32, REST, easeInOut],
      ]);
    }
    if (d.phase === 0) return track(t, [[0, { ground: false, lean: 0.2, armF: 0.9, elbF: 1.1, sword: -0.9, two: 1 }], [6, RAISED, easeOutCubic]]);
    if (d.phase === 1) return track(t - 7, [[0, RAISED], [3, { ground: false, lean: 0.4, armF: 0.1, elbF: 0, armB: 0.3, sword: 1.57, legF: 1.2, kneeF: 2.0, legB: 0.8, kneeB: 2.0, eye: 1 }, easeOutCubic]]);
    return track(t - d.impactT, [[0, SLAM], [12, SLAM], [22, REST, easeInOut]]);
  },
};

registerSkill(def);
