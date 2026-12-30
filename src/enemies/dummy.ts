import { sfx } from '../core/audio';
import { T } from '../tuning';
import { Hitbox } from '../combat/hitbox';
import { blob, limb, poly, stroke } from '../render/inkBrush';
import { Col, Enemy, HitResult } from './enemy';
import type { World } from '../world';

/**
 * Training post. Never dies. When Sen stands close it swings a slow, parryable
 * arm so the perfect-parry timing can be practised. A good Chakra well for trying skills.
 */
export class Dummy extends Enemy {
  wobble = 0;
  wobbleV = 0;
  /** Cut, thrust, cut, sweep: a safe place to learn the deflect, the Mikiri and the Jump Kick. */
  swings = 0;
  constructor(x: number, y: number) {
    super(x, y, 18, 40, 9999);
    this.name = 'Training Post';
    this.bleeds = false;
    this.kbResist = 1;
    this.poiseMax = 99999;
    this.chakraDrop = 0;
    // it teaches the posture duel: deflect its swing, and it raises its arm against spam
    this.postureMax = 60;
    this.postureRegen = 16;
    this.deflectStagger = 40;
    this.guardSkill = 0.25;
    this.deflectSkill = 0.4;
    this.guardStates = ['idle', 'guard'];
  }

  receiveHit(hb: Hitbox, w: World): HitResult {
    const r = super.receiveHit(hb, w);
    this.hp = this.maxHp;
    this.vx = 0; this.vy = 0;
    this.wobbleV += Math.sign(hb.kbx || 1) * 0.15;
    return r;
  }

  onParried(w: World, hb?: Hitbox) {
    super.onParried(w, hb);
    this.wobbleV -= this.facing * 0.25;
  }

  /** It is set in the ground. */
  windSwung(_w: World, dir: number, power: number) { this.wobbleV += dir * 0.4 * power; return true; }
  recoverState() { return 'idle'; }

  /** It never dies: a Deathblow just knocks it reeling and resets its stance. */
  deathblow(_w: World) {
    this.posture = 0;
    this.wobbleV += this.facing * 0.6;
    this.setState('stagger');
    this.staggerFrames = 50;
  }

  think(w: World) {
    this.vx = 0;
    this.wobbleV += -this.wobble * 0.15;
    this.wobbleV *= 0.86;
    this.wobble += this.wobbleV;
    const near = this.distX(w) < 110 && this.distY(w) < 40;
    switch (this.state) {
      case 'idle':
        this.facePlayer(w);
        if (near && this.t > 60) {
          this.newAttack();
          const n = ++this.swings % 4;
          this.setState(n === 2 ? 'pokeW' : n === 0 ? 'lowW' : 'windup');
        }
        break;
      case 'windup':
        if (this.t >= 34) this.setState('strike');
        break;
      case 'strike':
        if (this.t === 0) sfx.play('swish', 0.6);
        if (this.t < 5) this.emit(w, 0, -36, 44, 26, { damage: 6, kbx: this.facing * 150 });
        if (this.t >= 5) this.setState('idle');
        break;
      case 'pokeW':
        // long, readable windup: the arm draws back while the marked hangs overhead
        if (this.t === 0) { this.announcePerilous('thrust', T.perilWindup + 6); this.facePlayer(w); }
        if (this.t >= T.perilWindup + 6) this.setState('poke');
        break;
      case 'poke':
        if (this.t === 0) sfx.play('swish', 0.7);
        if (this.t < 8) this.emit(w, 0, -34, 60, 14, { damage: 6, unblockable: true, perilous: 'thrust', kind: 'thrust', kbx: this.facing * 150 });
        if (this.t >= 12) this.setState('idle');
        break;
      case 'lowW':
        if (this.t === 0) { this.announcePerilous('sweep', T.perilWindup + 6); this.facePlayer(w); }
        if (this.t >= T.perilWindup + 6) this.setState('low');
        break;
      case 'low':
        if (this.t === 0) sfx.play('swishHeavy', 0.6);
        if (this.t < 7) this.emit(w, -10, -12, 74, 12, { damage: 6, unblockable: true, parryable: false, perilous: 'sweep', kind: 'slash', kbx: this.facing * 150 });
        if (this.t >= 14) this.setState('idle');
        break;
      case 'stagger':
      case 'flinch':
        if (this.t >= 40) this.setState('idle');
        break;
    }
  }

  drawBody(ctx: CanvasRenderingContext2D, fx: number, fy: number, c: Col) {
    ctx.save();
    ctx.translate(fx, fy);
    ctx.rotate(this.wobble * 0.5);
    ctx.scale(this.facing, 1);
    // post
    stroke(ctx, [{ x: 0, y: 2 }, { x: 0, y: -20 }, { x: 0, y: -38 }], 5, 4, c('#3b2c22'), 220, 0.3, 0);
    poly(ctx, [{ x: -6, y: 0 }, { x: 6, y: 0 }, { x: 3, y: -5 }, { x: -3, y: -5 }], c('#16120f'), 221);
    // straw torso
    blob(ctx, 0, -24, 8, 10, 0, c('#8a7350'), 222);
    for (let i = 0; i < 4; i++) stroke(ctx, [{ x: -6 + i * 4, y: -32 }, { x: -7 + i * 4.5, y: -15 }], 0.8, 0.8, c('#5c4a32'), 223 + i, 0.4, 0);
    blob(ctx, 0, -40, 6, 6, 0, c('#8a7350'), 228);
    stroke(ctx, [{ x: -6, y: -40 }, { x: 6, y: -40 }], 2, 2, c('#c2352b'), 229, 0.3, 0);
    // swinging arm
    let a = 1.2;
    let reach = 22, shx = 2;
    if (this.state === 'windup') a = 1.2 - Math.min(1, this.t / 18) * 3.2;
    else if (this.state === 'strike') a = -2 + (this.t / 5) * 3.4;
    else if (this.state === 'pokeW') { a = Math.PI - 0.15; reach = 16; shx = -2; }      // drawn back, level
    else if (this.state === 'poke') { a = 0; reach = 30 + Math.min(1, this.t / 2) * 6; shx = 4; } // straight jab
    else if (this.pin >= 0) { a = 0.72 * this.pin; reach = 36; shx = 4; }
    else if (this.state === 'lowW') { a = 2.2; reach = 24; shx = 0; }
    else if (this.state === 'low') { a = 0.95 - Math.min(1, this.t / 4) * 0.3; reach = 34; shx = 2; }
    const sh = { x: shx, y: this.state === 'low' || this.state === 'lowW' ? -22 : -28 };
    const tip = { x: sh.x + Math.cos(a) * reach, y: sh.y + Math.sin(a) * reach };
    limb(ctx, sh, tip, 3, 2.2, c('#3b2c22'), 230);
    ctx.restore();
  }
}
