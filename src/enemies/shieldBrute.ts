import { rand, vrot } from '../core/math';
import { sfx } from '../core/audio';
import { T } from '../tuning';
import { Hitbox } from '../combat/hitbox';
import { SlashArc, Ring } from '../render/fx';
import { CREAM } from '../render/particles';
import { blob, limb, poly, stroke } from '../render/inkBrush';
import { Col, Enemy, HitResult } from './enemy';
import type { World } from '../world';

/**
 * Shield Brute — a bronze shield guards its front.
 * Beat it by: perfect-parrying the overhead smash, getting behind it,
 * Earth Ripple (goes under the shield), or striking from above.
 * Its red shield charge can't be parried — sidestep and let it hit a wall.
 */
export class ShieldBrute extends Enemy {
  cd = 40;
  constructor(x: number, y: number) {
    super(x, y, 32, 48, 160);
    this.name = 'Shield Brute';
    this.kbResist = 0.75;
    this.poiseMax = 9999;
    this.chakraDrop = 24;
    // the shield soaks blows but each one costs posture: batter it, or deflect the smash, to break it
    this.postureMax = 110;
    this.postureRegen = 11;
    this.deflectStagger = 60;
    this.stalkable = true;
  }

  recoverState() { return 'walk'; }

  receiveHit(hb: Hitbox, w: World): HitResult {
    if (this.dead) return 'immune';
    const fromFront = Math.sign(hb.srcX - this.cx) === this.facing;
    const pierce = hb.kind === 'ripple' || hb.kind === 'pogo' || hb.kind === 'dive' || hb.kind === 'thrust';
    if (fromFront && !pierce && this.state !== 'stagger' && this.state !== 'chargeRecover' && this.state !== 'broken') {
      this.barsT = 0;
      if (this.unaware) this.notice(w);
      this.addPosture(w, hb.damage * 0.8);
      return 'blocked';
    }
    if (fromFront && hb.kind === 'thrust' && this.state !== 'broken') this.addPosture(w, hb.damage * 0.9); // past the rim of the shield
    return super.receiveHit(hb, w);
  }


  think(w: World) {
    const adx = this.distX(w), ady = this.distY(w);
    if (this.cd > 0) this.cd--;
    switch (this.state) {
      case 'idle':
        this.patrol(24, 80);
        if (this.notices(w, 280, 100)) this.setState('walk');
        break;
      case 'walk':
        this.facePlayer(w);
        this.vx = adx > 70 ? this.facing * 48 : 0;
        if (this.cd <= 0 && ady < 70) {
          if (adx < 86) { this.newAttack(); this.setState('smashWindup'); }
          else if (adx > 100 && adx < 260 && Math.random() < 0.02) { this.newAttack(); this.setState('chargeWindup'); }
        }
        break;
      case 'smashWindup':
        this.vx = 0;
        if (this.t >= 40) this.setState('smash');
        break;
      case 'smash':
        if (this.t === 0) {
          sfx.play('slam', 0.7);
          w.camera.addTrauma(0.2);
          const a0 = this.facing > 0 ? -1.9 : -1.24, a1 = this.facing > 0 ? 0.5 : -3.64;
          w.fx.push(new SlashArc(this.cx + this.facing * 10, this.feetY - 30, 34, a0, a1, 10, 0.2, CREAM));
        }
        if (this.t < 6) this.emit(w, 0, -54, 64, 54, { damage: 25, kbx: this.facing * 260, hitstop: 6, shake: 0.25 });
        if (this.t === 5) w.particles.dust(this.cx + this.facing * 40, this.feetY, 8);
        if (this.t >= 6) this.setState('smashRecover');
        break;
      case 'smashRecover':
        if (this.t >= 36) { this.cd = 40 + rand(0, 30); this.setState('walk'); }
        break;
      case 'chargeWindup':
        this.vx = -this.facing * 10;
        if (this.t === 0) { this.announcePerilous('grab'); this.facePlayer(w); }
        if (this.t >= T.perilWindup) this.setState('charge');
        break;
      case 'charge': {
        this.vx = this.facing * 330;
        this.emit(w, 0, -46, 40, 44, { damage: 25, unblockable: true, parryable: false, perilous: 'grab', kind: 'thrust', kbx: this.facing * 320, kby: -200, shake: 0.3 });
        if (this.t % 2 === 0) w.particles.dust(this.cx - this.facing * 10, this.feetY, 2, -this.facing);
        // slammed into a wall?
        if (this.t > 2 && this.blockedAhead(w)) {
          sfx.play('slam');
          w.camera.addTrauma(0.4);
          w.fx.push(new Ring(this.cx + this.facing * 18, this.cy, 4, 40, 0.3, CREAM, 3));
          w.particles.stones(this.cx + this.facing * 18, this.cy, 8);
          this.stagger(70);
          break;
        }
        if (this.t >= 30) this.setState('chargeRecover');
        break;
      }
      case 'chargeRecover':
        if (this.t >= 48) { this.cd = 30; this.setState('walk'); }
        break;
      case 'stagger':
        if (this.t >= this.staggerFrames) { this.cd = 20; this.setState('walk'); }
        break;
    }
  }

  private blockedAhead(w: World) {
    const ax = this.facing > 0 ? this.x + this.w + 2 : this.x - 2;
    return w.map.solidAt(ax, this.y + 10) || w.map.solidAt(ax, this.y + this.h - 6);
  }

  drawBody(ctx: CanvasRenderingContext2D, fx: number, fy: number, c: Col, w: World) {
    const s = this.state, t = this.t;
    if (s === 'chargeWindup' || s === 'charge') this.drawRedAura(ctx, fx, fy, s === 'charge' ? 1 : Math.min(1, t / 10), w);
    let club = 0.9, lean = 0.1, shieldUp = 1, crouch = 0;
    if (s === 'smashWindup') { const k = Math.min(1, t / 18); club = 0.9 - 3.4 * k; lean = -0.15 * k; }
    else if (s === 'smash' || s === 'smashRecover') { club = 1.4; lean = 0.35; crouch = 4; }
    else if (s === 'chargeWindup') { lean = -0.2; crouch = 5; }
    else if (s === 'charge') { lean = 0.5; crouch = 3; }
    else if (s === 'chargeRecover' || s === 'stagger' || s === 'broken') { lean = 0.45; club = 1.6; shieldUp = 0; crouch = s === 'broken' ? 10 : 6; }

    ctx.save();
    ctx.translate(fx, fy);
    ctx.scale(this.facing, 1);
    const walk = Math.abs(this.vx) > 10 ? Math.sin(w.frame * 0.18) : 0;
    const hip = { x: 0, y: -20 + crouch };
    limb(ctx, hip, { x: -6 - walk * 3, y: -9 }, 7, 6, c('#2b241f'), 140);
    limb(ctx, { x: -6 - walk * 3, y: -9 }, { x: -7 - walk * 4, y: 0 }, 6, 5, c('#2b241f'), 141);
    limb(ctx, hip, { x: 6 + walk * 3, y: -9 }, 7, 6, c('#16120f'), 142);
    limb(ctx, { x: 6 + walk * 3, y: -9 }, { x: 7 + walk * 4, y: 0 }, 6, 5, c('#16120f'), 143);
    ctx.save();
    ctx.translate(hip.x, hip.y);
    ctx.rotate(lean);
    // club arm (behind)
    const shB = { x: -6, y: -22 };
    const clubDir = vrot({ x: 1, y: 0 }, club);
    const hand = { x: shB.x + clubDir.x * 8, y: shB.y + clubDir.y * 8 + 6 };
    limb(ctx, shB, hand, 6, 5, c('#2b241f'), 144);
    const ctip = { x: hand.x + clubDir.x * 26, y: hand.y + clubDir.y * 26 };
    stroke(ctx, [hand, ctip], 3.5, 8, c('#3a2c20'), 145, 0.4, 0);
    blob(ctx, ctip.x, ctip.y, 5.5, 5.5, 0, c('#5a4632'), 146);
    // body
    blob(ctx, 0, -14, 15, 16, 0, c('#16120f'), 147);
    blob(ctx, -3, -18, 9, 10, 0, c('#2a221d'), 148, 0.5);
    // horned helmet
    blob(ctx, 5, -32, 7.5, 7, 0, c('#16120f'), 149);
    poly(ctx, [{ x: 0, y: -36 }, { x: -9, y: -46 }, { x: 2, y: -39 }], c('#c9b48e'), 150);
    poly(ctx, [{ x: 8, y: -37 }, { x: 14, y: -48 }, { x: 11, y: -37 }], c('#c9b48e'), 151);
    blob(ctx, 9, -32, 2, 1.3, 0, c(s === 'chargeWindup' || s === 'charge' ? '#ff3a24' : '#e8603c'), 152, 0.1, 8);
    // shield
    const sx = 12, sy = -14 + (1 - shieldUp) * 10;
    blob(ctx, sx, sy, 7, 17, 0, c('#16120f'), 153);
    blob(ctx, sx + 1, sy, 5.5, 15.5, 0, c('#8c6a35'), 154);
    blob(ctx, sx + 1.5, sy, 3.5, 11, 0, c('#5fae95'), 155, 0.3);
    blob(ctx, sx + 2, sy, 2, 3, 0, c('#d9b45a'), 156, 0.2, 8);
    ctx.restore();
    ctx.restore();
  }
}
