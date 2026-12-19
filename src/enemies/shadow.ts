import { rand, vrot } from '../core/math';
import { sfx } from '../core/audio';
import { Hitbox } from '../combat/hitbox';
import { Ring, SlashArc } from '../render/fx';
import { CREAM } from '../render/particles';
import { blob, limb, poly, stroke } from '../render/inkBrush';
import { Col, Enemy, HitResult } from './enemy';
import { Projectile } from './projectile';
import type { World } from '../world';

/**
 * Shadow, a shinobi who never stands still.
 * - Throws a fan of shuriken from range. Deflect them and they fly back at it.
 * - Vanishes in smoke and reappears *behind* Sen for a stab. Listen for the puff and turn.
 * - Leaps away after striking. Fragile: a deflect or two breaks its posture.
 */
export class Shadow extends Enemy {
  cd = 50;
  fade = 1;

  constructor(x: number, y: number) {
    super(x, y, 16, 34, 55);
    this.name = 'Shadow';
    this.poiseMax = 18;
    this.postureMax = 44;
    this.postureRegen = 20;
    this.deflectStagger = 30;
    this.guardSkill = 0;
    this.qiDrop = 1;
    this.stalkable = true;
  }

  recoverState() { return 'prowl'; }

  receiveHit(hb: Hitbox, w: World): HitResult {
    if (this.state === 'vanish' && this.t > 4) return 'immune';
    const r = super.receiveHit(hb, w);
    // stung: a chance to slip away in smoke instead of trading blows
    if (r === 'hit' && !this.dead && this.state !== 'broken' && this.state !== 'stagger' && Math.random() < 0.35) {
      this.newAttack(); this.setState('vanish');
    }
    return r;
  }

  think(w: World) {
    const p = w.player;
    const adx = this.distX(w), ady = this.distY(w);
    this.fade = Math.min(1, this.fade + 0.08);
    switch (this.state) {
      case 'idle':
        this.patrol(40, 110);
        if (this.notices(w, 280, 110)) this.setState('prowl');
        break;
      case 'prowl': {
        this.facePlayer(w);
        const want = 150;
        if (adx > want + 40) this.vx = this.facing * 110;
        else if (adx < want - 50) this.vx = -this.facing * 120;
        else this.vx = Math.sin(w.frame * 0.05 + this.x) * 40;
        if (--this.cd <= 0 && p.state !== 'dead') {
          this.newAttack();
          const r = Math.random();
          if (adx < 70) this.setState(r < 0.6 ? 'leap' : 'vanish');
          else this.setState(r < 0.55 ? 'throwW' : 'vanish');
        }
        if (adx > 380 || p.state === 'dead') this.setState('idle');
        break;
      }
      case 'throwW':
        this.vx = 0;
        if (this.t === 0) { this.facePlayer(w); sfx.play('windup', 0.6); }
        if (this.t >= 22) this.setState('throw');
        break;
      case 'throw':
        if (this.t === 0 || this.t === 8 || this.t === 16) {
          // a fan of three, aimed at where Sen is: deflect them back for a free posture hit
          const base = Math.atan2(p.cy - this.cy + 4, p.cx - this.cx);
          for (const da of [-0.12, 0, 0.12]) {
            const a = base + da + rand(-0.03, 0.03);
            const s = new Projectile('shuriken', this.cx + this.facing * 8, this.cy - 4, Math.cos(a) * 330, Math.sin(a) * 330, 'enemy', 8, this, 5, 120);
            w.projectiles.push(s);
          }
          sfx.play('swish', 0.5);
        }
        if (this.t >= 26) { this.cd = 50 + rand(0, 40); this.setState('prowl'); }
        break;
      case 'vanish':
        // smoke · gone · reappear behind Sen, already coiled to stab
        this.vx = 0;
        if (this.t === 0) this.puff(w);
        this.fade = Math.max(0, 1 - this.t / 5);
        this.barsT = 999;
        if (this.t >= 26) {
          const side = -p.facing;
          const nx = p.cx + side * 46 - this.w / 2;
          if (!w.map.solidAt(nx + this.w / 2, p.y + p.h - 10) && w.map.standableAt(nx + this.w / 2, p.y + p.h + 4)) {
            this.x = nx; this.y = p.y + p.h - this.h; this.px = this.x; this.py = this.y;
          }
          this.facePlayer(w);
          this.puff(w);
          this.fade = 0.2;
          this.setState('stabW');
        }
        break;
      case 'stabW':
        this.vx = 0;
        if (this.t === 0) this.telegraph('stabW', 23);
        if (this.t >= 22) this.setState('stab');
        break;
      case 'stab':
        if (this.t === 0) {
          sfx.play('swish', 0.9);
          this.vx = this.facing * 260;
          const a0 = this.facing > 0 ? -0.5 : Math.PI + 0.5, a1 = this.facing > 0 ? 0.4 : Math.PI - 0.4;
          w.fx.push(new SlashArc(this.cx + this.facing * 6, this.cy, 26, a0, a1, 5, 0.12, CREAM));
        }
        if (this.t < 5) this.emit(w, 0, -26, 40, 18, { damage: 16, kind: 'thrust', kbx: this.facing * 200, hitstop: 4 });
        this.vx *= 0.85;
        if (this.t >= 10) this.setState('leap');
        break;
      case 'leap':
        // a backflip out of reach
        if (this.t === 0) { this.facePlayer(w); this.vx = -this.facing * 280; this.vy = -420; sfx.play('jump', 0.5); }
        if (this.t > 6 && this.grounded) { this.cd = 40 + rand(0, 30); this.setState('prowl'); }
        break;
      case 'flinch':
        if (this.t >= 12) this.setState('prowl');
        break;
      case 'stagger':
        if (this.t >= this.staggerFrames) { this.cd = 18; this.setState('prowl'); }
        break;
    }
  }

  private puff(w: World) {
    sfx.play('dash', 0.5);
    w.particles.dust(this.cx, this.cy, 16, 0, 'rgba(60,54,50,0.6)');
    w.particles.ink(this.cx, this.cy, 0, -1, 8, '#2a2420', 120);
    w.fx.push(new Ring(this.cx, this.cy, 4, 26, 0.25, '#3a3430', 3));
  }

  drawBody(ctx: CanvasRenderingContext2D, fx: number, fy: number, c: Col, w: World) {
    const s = this.state, t = this.t;
    if (this.fade <= 0.02) return;
    let blade = 0.3, lean = 0.15, crouch = 5, armUp = 0, spin = 0;
    if (s === 'throwW') { armUp = Math.min(1, t / 8); lean = -0.1; }
    else if (s === 'throw') { armUp = t % 8 < 3 ? 0.2 : 0.8; lean = 0.2; }
    else if (s === 'stabW') { blade = Math.PI - 0.3; lean = -0.2; crouch = 9; }
    else if (s === 'stab') { blade = 0; lean = 0.55; crouch = 6; }
    else if (s === 'leap') { spin = this.grounded ? 0 : -Math.min(1, t / 20) * Math.PI * 2; crouch = 8; }
    else if (s === 'stagger' || s === 'broken' || s === 'flinch') { blade = 1.4; lean = 0.55; crouch = s === 'broken' ? 12 : 8; }

    ctx.save();
    ctx.globalAlpha *= this.fade;
    ctx.translate(fx, fy);
    ctx.scale(this.facing, 1);
    if (spin) { ctx.translate(0, -17); ctx.rotate(spin); ctx.translate(0, 17); }
    const walk = Math.abs(this.vx) > 12 && this.grounded ? Math.sin(w.frame * 0.3) : 0;
    const hip = { x: 0, y: -16 + crouch };
    limb(ctx, hip, { x: 7 + walk * 5, y: 0 }, 3, 2.2, c('#1a1715'), 501);
    limb(ctx, hip, { x: -6 - walk * 5, y: 0 }, 3, 2.2, c('#0f0d0c'), 502);
    ctx.save();
    ctx.translate(hip.x, hip.y);
    ctx.rotate(lean);
    poly(ctx, [{ x: -6, y: 2 }, { x: -5, y: -15 }, { x: 5, y: -16 }, { x: 7, y: 2 }], c('#141211'), 503, 0.4);
    // hood + mask, a slit of pale skin and one red eye
    blob(ctx, 1.5, -20, 4.8, 4.6, 0, c('#141211'), 504);
    stroke(ctx, [{ x: -1, y: -21 }, { x: 5.5, y: -21 }], 1.8, 1.4, c('#d9cfb8'), 505, 0.1, 0);
    blob(ctx, 4, -21, 0.9, 0.8, 0, c('#ff3a24'), 506, 0.1, 8);
    // scarf tails stream behind
    const flow = Math.sin(w.frame * 0.2) * 2;
    stroke(ctx, [{ x: -3, y: -17 }, { x: -11, y: -15 + flow }, { x: -18, y: -13 - flow }], 2.2, 0.4, c('#b3281d'), 507, 0.25, 0);
    // throwing arm
    const sh = { x: 2, y: -12 };
    const hand = vrot({ x: 9, y: 0 }, -armUp * 2.2 + 0.3);
    limb(ctx, sh, { x: sh.x + hand.x, y: sh.y + hand.y }, 2.4, 1.8, c('#141211'), 508);
    // tanto, reverse grip
    const h2 = { x: 7, y: -7 };
    limb(ctx, { x: -1, y: -11 }, h2, 2.4, 1.8, c('#1a1715'), 509);
    const d = vrot({ x: 1, y: 0 }, blade - lean);
    const tip = { x: h2.x + d.x * 15, y: h2.y + d.y * 15 };
    stroke(ctx, [h2, tip], 1.8, 0.4, c('#e9e3d3'), 510, 0.1, 0);
    if (s === 'stabW') this.drawCue(ctx, tip.x, tip.y);
    ctx.restore();
    ctx.restore();
  }
}
