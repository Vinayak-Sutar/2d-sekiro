import { rand, vrot, Vec } from '../core/math';
import { sfx } from '../core/audio';
import { SlashArc } from '../render/fx';
import { CREAM } from '../render/particles';
import { blob, limb, poly, stroke } from '../render/inkBrush';
import { Col, Enemy } from './enemy';
import type { World } from '../world';

/**
 * Husk Soldier — a hollow straw-hatted footsoldier.
 * Glint = parryable slash. Red glow = unblockable lunge (dodge it).
 */
export class Husk extends Enemy {
  /** Windup length: the blow lands on the frame after. */
  static HIT = 38;
  /** Windup length of the current slash (a counter after deflecting Sen is much quicker). */
  windLen = 38;
  cd = 30;
  constructor(x: number, y: number) {
    super(x, y, 20, 38, 60);
    this.name = 'Husk';
    this.poiseMax = 34;
    this.postureMax = 36;
    this.postureRegen = 14;
    this.deflectStagger = 28;
    this.guardSkill = 0.12;
    this.deflectSkill = 0.2;
  }

  think(w: World) {
    const p = w.player;
    const adx = this.distX(w), ady = this.distY(w);
    if (this.cd > 0) this.cd--;
    switch (this.state) {
      case 'idle':
        this.vx = Math.sin(this.t * 0.02) > 0.6 ? this.facing * 30 : 0;
        if (this.t % 160 === 0) this.facing *= -1;
        if (adx < 260 && ady < 90 && p.state !== 'dead') this.setState('chase');
        break;
      case 'chase':
        this.facePlayer(w);
        this.vx = adx > 70 ? this.facing * 72 : 0;
        if (this.cd <= 0 && ady < 60) {
          if (adx < 92) { this.newAttack(); this.windLen = Husk.HIT; this.setState(Math.random() < 0.72 ? 'windup' : 'redWindup'); }
          else if (adx < 130 && Math.random() < 0.015) { this.newAttack(); this.setState('redWindup'); }
        }
        if (adx > 360 || p.state === 'dead') this.setState('idle');
        break;
      case 'windup':
        // 0-12 raise · hold (cue at HIT-20) · last 8 frames: a committed step into the swing
        if (this.t === 0) this.telegraph('windup', this.windLen + 1);
        this.vx = this.t >= this.windLen - 8 ? this.facing * Math.min(260, Math.max(0, adx - 34) * 7) : 0;
        if (this.t < 10) this.facePlayer(w);
        if (this.t >= this.windLen) this.setState('slash');
        break;
      case 'slash':
        if (this.t === 0) {
          this.vx = this.facing * 110;
          sfx.play('swish', 0.8);
          const a0 = this.facing > 0 ? -2.2 : -0.94, a1 = this.facing > 0 ? 0.7 : -3.84;
          w.fx.push(new SlashArc(this.cx + this.facing * 6, this.feetY - 24, 26, a0, a1, 7, 0.16, CREAM));
        }
        if (this.t < 5) this.emit(w, -6, -38, 56, 36, { damage: 18, kbx: this.facing * 200, hitstop: 5 });
        if (this.t >= 5) this.setState('recover');
        break;
      case 'redWindup':
        this.vx = -this.facing * 12;
        if (this.t === 0) { this.announcePerilous('thrust'); this.facePlayer(w); }
        if (this.t >= 34) this.setState('thrust');
        break;
      case 'thrust':
        this.vx = this.facing * 340;
        this.emit(w, -2, -32, 36, 24, { damage: 22, unblockable: true, perilous: 'thrust', kind: 'thrust', kbx: this.facing * 260 });
        if (this.t % 2 === 0) w.particles.dust(this.cx, this.feetY, 1, -this.facing);
        if (this.t >= 12) { this.vx = this.facing * 60; this.setState('recover'); }
        break;
      case 'recover':
        if (this.t >= 34) { this.cd = 30 + rand(0, 40); this.setState('chase'); }
        break;
      case 'stagger':
        if (this.t >= this.staggerFrames) { this.cd = 20; this.setState('chase'); }
        break;
      case 'flinch':
        if (this.t >= 14) this.setState('chase');
        break;
    }
  }

  /** Deflected Sen's swing: a quick, punishing cut. */
  onDeflectSen(_w: World) {
    this.newAttack();
    this.windLen = 16;
    this.setState('windup');
  }

  drawBody(ctx: CanvasRenderingContext2D, fx: number, fy: number, c: Col, w: World) {
    let lean = 0.15, blade = 1.15, arm: Vec = { x: 7, y: 6 }, crouch = 0;
    const s = this.state, t = this.t;
    if (s === 'windup') {
      // raise, coil, then the blade starts to come down as he steps in
      const k = Math.min(1, t / Math.min(12, this.windLen * 0.4)), sw = Math.max(0, (t - (this.windLen - 5)) / 5);
      lean = 0.15 - 0.4 * k + 0.35 * sw; blade = 1.15 - 3.5 * k + 1.2 * sw * sw;
      arm = { x: -2 + 6 * sw, y: -9 * k + 6 * (1 - k) }; crouch = 2 * k;
    }
    else if (s === 'slash') { lean = 0.45; blade = 0.9; arm = { x: 10, y: 2 }; }
    else if (s === 'redWindup') { lean = -0.15; blade = Math.PI - 0.15; arm = { x: -8, y: 2 }; crouch = 4; }
    else if (s === 'thrust') { lean = 0.6; blade = 0; arm = { x: 12, y: 0 }; crouch = 3; }
    else if (s === 'recover') { lean = 0.35; blade = 1.3; arm = { x: 8, y: 6 }; }
    else if (s === 'stagger') { lean = 0.55; blade = 1.5; arm = { x: 5, y: 9 }; crouch = 5; }
    else if (s === 'flinch') { lean = -0.3; blade = 1.0; }
    else if (s === 'guard') { lean = -0.1; blade = -1.45; arm = { x: 6, y: -4 }; crouch = 2; }
    else if (s === 'broken') { lean = 0.75; blade = 1.7; arm = { x: 4, y: 10 }; crouch = 8; }

    if (s === 'redWindup') this.drawRedAura(ctx, fx, fy, Math.min(1, t / 10), w);

    ctx.save();
    ctx.translate(fx, fy);
    ctx.scale(this.facing, 1);
    const walk = Math.abs(this.vx) > 10 ? Math.sin(w.frame * 0.25) : 0;
    const hip = { x: 0, y: -16 + crouch };
    // legs
    limb(ctx, hip, { x: 3 + walk * 3, y: -8 + crouch * 0.5 }, 4, 3.5, c('#2b241f'), 101);
    limb(ctx, { x: 3 + walk * 3, y: -8 + crouch * 0.5 }, { x: 2 + walk * 5, y: 0 }, 3.5, 2.6, c('#2b241f'), 102);
    limb(ctx, hip, { x: -3 - walk * 3, y: -8 + crouch * 0.5 }, 4.4, 3.6, c('#16120f'), 103);
    limb(ctx, { x: -3 - walk * 3, y: -8 + crouch * 0.5 }, { x: -4 - walk * 5, y: 0 }, 3.6, 2.8, c('#16120f'), 104);

    ctx.save();
    ctx.translate(hip.x, hip.y);
    ctx.rotate(lean);
    // ragged cloak
    poly(ctx, [{ x: -9, y: 4 }, { x: -7, y: -15 }, { x: 4, y: -17 }, { x: 9, y: 2 }, { x: 6, y: 7 }, { x: 2, y: 3 }, { x: -2, y: 8 }, { x: -6, y: 4 }], c('#16120f'), 105, 0.5);
    poly(ctx, [{ x: -8, y: 0 }, { x: -6, y: -13 }, { x: -2, y: -14 }, { x: -3, y: 2 }], c('#2a221d'), 106, 0.4);
    // head + glowing eye
    blob(ctx, 2, -20, 5, 5, 0, c('#16120f'), 107);
    const eyeCol = s === 'redWindup' || s === 'thrust' ? '#ff3a24' : '#e8603c';
    blob(ctx, 5, -20, 1.4, 1, 0, c(eyeCol), 108, 0.1, 8);
    // straw hat
    poly(ctx, [{ x: -12, y: -20 }, { x: 2, y: -31 }, { x: 15, y: -20 }, { x: 2, y: -18 }], c('#3a2e22'), 109, 0.5);
    stroke(ctx, [{ x: -12, y: -20 }, { x: 2, y: -18.5 }, { x: 15, y: -20 }], 1.4, 1.4, c('#8a6a3c'), 110, 0.3, 0);
    // arm + rusted blade
    const sh = { x: 3, y: -12 };
    const hand = { x: sh.x + arm.x, y: sh.y + arm.y };
    limb(ctx, sh, hand, 3.2, 2.6, c('#16120f'), 111);
    const dir = vrot({ x: 1, y: 0 }, blade - lean);
    const tip = { x: hand.x + dir.x * 26, y: hand.y + dir.y * 26 };
    stroke(ctx, [hand, { x: (hand.x + tip.x) / 2, y: (hand.y + tip.y) / 2 }, tip], 3, 0.8, c('#16120f'), 112, 0.2, 0);
    stroke(ctx, [hand, { x: (hand.x + tip.x) / 2, y: (hand.y + tip.y) / 2 }, tip], 2, 0.4, c('#cfc5ad'), 113, 0.15, 0);
    stroke(ctx, [{ x: hand.x + dir.x * 8, y: hand.y + dir.y * 8 }, { x: hand.x + dir.x * 14, y: hand.y + dir.y * 14 }], 1.2, 1, c('#8a4a32'), 114, 0.2, 0);
    if (s === 'windup') this.drawCue(ctx, tip.x, tip.y);
    ctx.restore();
    ctx.restore();
  }
}
