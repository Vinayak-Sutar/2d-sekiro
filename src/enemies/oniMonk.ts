import { rand, vrot } from '../core/math';
import { sfx } from '../core/audio';
import { T } from '../tuning';
import { Hitbox } from '../combat/hitbox';
import { Ring, SlashArc, TextPop } from '../render/fx';
import { CREAM, VERMILION } from '../render/particles';
import { blob, limb, poly, stroke } from '../render/inkBrush';
import { Col, Enemy, HitResult } from './enemy';
import { Projectile } from './projectile';
import type { World } from '../world';

/**
 * Oni Monk: a huge armoured brute with an iron kanabo. Hitting it doesn't make it flinch.
 * - Two-swing club string, then a delayed overhead crash. All of it can be deflected, and each
 *   deflect costs it heavy posture. Deflect the crash and it reels.
 * - Perilous grab (危: dodge away or through it). If it catches Sen it lifts and slams him.
 * - Perilous stomp: a ground wave both ways. Jump it, or strike from above for a jump kick.
 * Its health is huge but its posture recovers slowly. You win by deflecting, not by chipping.
 */
export class OniMonk extends Enemy {
  cd = 60;
  hold: number | null = null;

  constructor(x: number, y: number) {
    super(x, y, 30, 54, 260);
    this.name = 'Oni Monk';
    this.markLift = 24;
    this.poiseMax = 99999;
    this.kbResist = 0.9;
    this.vitalityMult = 0.4;
    this.postureMax = 170;
    this.postureRegen = 7;
    this.deflectStagger = 0;
    this.guardSkill = 0;
    this.qiDrop = 2;
    this.stalkable = true;
  }

  recoverState() { return 'walk'; }
  brokenLen() { return 150; }

  onParried(w: World, hb?: Hitbox) {
    const crash = this.state === 'crash';
    super.onParried(w, hb);
    if (crash && this.state !== 'broken') this.stagger(60);
  }

  receiveHit(hb: Hitbox, w: World): HitResult {
    if (this.state === 'held') return 'immune';
    return super.receiveHit(hb, w);
  }

  onGrab(w: World) {
    if (this.dead) return;
    this.setState('held');
    this.hold = 0;
    const p = w.player;
    p.iframes = 0;
    sfx.play('heavyHit');
    w.fx.push(new TextPop(this.cx, this.y - 10, '捕', VERMILION, 14, 0.7));
  }

  think(w: World) {
    const p = w.player;
    const adx = this.distX(w), ady = this.distY(w);
    switch (this.state) {
      case 'idle':
        this.patrol(24, 90);
        if (this.notices(w, 260, 110)) this.setState('walk');
        break;
      case 'walk':
        this.facePlayer(w);
        this.vx = adx > 76 ? this.facing * 52 : 0;
        if (--this.cd <= 0 && ady < 70 && p.state !== 'dead') {
          this.newAttack();
          const r = Math.random();
          if (adx < 110) this.setState(r < 0.5 ? 's1w' : r < 0.75 ? 'grabW' : 'stompW');
          else this.setState(r < 0.55 ? 'stompW' : 'grabW');
        }
        if (adx > 360 || p.state === 'dead') this.setState('idle');
        break;
      case 's1w':
        if (this.t === 0) this.telegraph('s1w', 31);
        this.step(w, 30);
        if (this.t >= 30) this.setState('s1');
        break;
      case 's1':
        this.swing(w, 0, 22);
        if (this.t >= 8) { this.newAttack(); this.setState('s2w'); }
        break;
      case 's2w':
        if (this.t === 0) this.telegraph('s2w', 21);
        this.step(w, 20);
        if (this.t >= 20) this.setState('s2');
        break;
      case 's2':
        this.swing(w, 1, 22);
        if (this.t >= 8) { this.newAttack(); this.setState(Math.random() < 0.75 ? 'crashW' : 'recover'); }
        break;
      case 'crashW': {
        // the club goes all the way up and *hangs*: the delay is the test
        const hit = 46;
        if (this.t === 0) this.telegraph('crashW', hit + 1);
        this.step(w, hit);
        if (this.t >= hit) this.setState('crash');
        break;
      }
      case 'crash':
        if (this.t === 0) {
          sfx.play('slam');
          w.camera.addTrauma(0.35);
          w.particles.stones(this.cx + this.facing * 34, this.feetY, 10);
          w.fx.push(new Ring(this.cx + this.facing * 34, this.feetY, 6, 50, 0.3, CREAM, 3));
        }
        if (this.t < 5) this.emit(w, 6, -56, 58, 56, { damage: 30, kind: 'heavy', kbx: this.facing * 300, kby: -160, hitstop: 8, shake: 0.35 });
        if (this.t >= 9) { this.cd = 50 + rand(0, 30); this.setState('recover'); }
        break;
      case 'grabW':
        this.vx = 0;
        if (this.t === 0) { this.announcePerilous('grab'); this.facePlayer(w); }
        if (this.t >= T.perilWindup) this.setState('grab');
        break;
      case 'grab':
        this.vx = this.t < 12 ? this.facing * 300 : this.vx * 0.8;
        if (this.t < 12) this.emit(w, 4, -50, 34, 46, { damage: 8, unblockable: true, parryable: false, perilous: 'grab', kind: 'thrust', kbx: 0, kby: 0, hitstop: 2 });
        if (this.t >= 34) { this.cd = 40 + rand(0, 30); this.setState('walk'); }
        break;
      case 'held': {
        // lift Sen overhead, then slam him down behind
        const h = (this.hold = (this.hold ?? 0) + 1);
        this.vx = 0;
        if (p.state !== 'dead') {
          const lift = Math.min(1, h / 24);
          p.x = this.cx + this.facing * (14 - 10 * lift) - p.w / 2;
          p.y = this.y - 6 - 22 * lift;
          p.vx = 0; p.vy = 0;
          p.iframes = 0;
        }
        if (h === 36) {
          sfx.play('slam');
          w.camera.addTrauma(0.6);
          w.time.stop(8);
          p.x = this.cx - this.facing * 30 - p.w / 2;
          p.y = this.feetY - p.h - 1;
          p.hurt(w, 26, -this.facing);
          w.particles.stones(p.cx, this.feetY, 12);
          w.fx.push(new Ring(p.cx, this.feetY, 6, 60, 0.35, CREAM, 4));
        }
        if (h >= 50) { this.hold = null; this.cd = 40; this.setState('walk'); }
        break;
      }
      case 'stompW':
        this.vx = 0;
        if (this.t === 0) { this.announcePerilous('sweep'); this.facePlayer(w); }
        if (this.t >= T.perilWindup) this.setState('stomp');
        break;
      case 'stomp':
        if (this.t === 0) {
          sfx.play('ripple');
          w.camera.addTrauma(0.4);
          for (const d of [-1, 1]) {
            const s = new Projectile('shock', this.cx + d * 24, this.feetY - 10, d * 300, 0, 'enemy', 20, this, 12, 200);
            s.gy = this.feetY; s.unblockable = true; s.parryable = false; s.perilous = 'sweep'; s.maxDist = 340;
            w.projectiles.push(s);
          }
          this.emit(w, -34, -24, 98, 24, { damage: 20, unblockable: true, parryable: false, perilous: 'sweep', kind: 'slam', kby: -260 });
        }
        if (this.t >= 26) { this.cd = 50 + rand(0, 30); this.setState('recover'); }
        break;
      case 'recover':
        this.vx *= 0.8;
        if (this.t >= 44) this.setState('walk');
        break;
      case 'stagger':
        if (this.t >= this.staggerFrames) { this.cd = 30; this.setState('walk'); }
        break;
    }
  }

  private step(w: World, hit: number) {
    const adx = this.distX(w);
    this.vx = this.t >= hit - 8 ? this.facing * Math.min(220, Math.max(0, adx - 52) * 6) : 0;
  }

  private swing(w: World, idx: number, dmg: number) {
    if (this.t === 0) {
      sfx.play('swishHeavy');
      this.vx = this.facing * 90;
      const a0 = this.facing > 0 ? (idx === 0 ? -2.2 : 1.6) : (idx === 0 ? -0.94 : 1.54);
      const a1 = this.facing > 0 ? (idx === 0 ? 0.9 : -1.4) : (idx === 0 ? -4.04 : -1.74);
      w.fx.push(new SlashArc(this.cx + this.facing * 10, this.feetY - 32, 40, a0, a1, 11, 0.18, CREAM));
    }
    if (this.t < 5) this.emit(w, -4, -60, 76, 58, { damage: dmg, kind: 'heavy', kbx: this.facing * 240, hitstop: 6, shake: 0.2 });
  }

  drawBody(ctx: CanvasRenderingContext2D, fx: number, fy: number, c: Col, w: World) {
    const s = this.state, t = this.t;
    if (s === 'grabW' || s === 'grab' || s === 'stompW' || s === 'stomp') this.drawRedAura(ctx, fx, fy, s.endsWith('W') ? Math.min(1, t / 10) : 1, w);
    // club angle (local; 0 = forward, negative = raised), lean, crouch, arms reaching (grab), a lifted foot (stomp)
    let club = 0.9, lean = 0.08, crouch = 0, reach = 0, foot = 0;
    const raise = (k: number, top = -2.4) => { club = 0.9 + (top - 0.9) * k; lean = -0.18 * k; };
    if (s === 's1w' || s === 's2w') raise(Math.min(1, t / 12), s === 's2w' ? 2.4 : -2.4);
    else if (s === 'crashW') raise(Math.min(1, t / 16), -2.9);
    else if (s === 's1' || s === 'crash') { club = 1.3; lean = 0.42; crouch = 6; }
    else if (s === 's2') { club = -1.2; lean = 0.25; crouch = 3; }
    else if (s === 'grabW') { reach = -0.4; lean = -0.2; crouch = 6; club = 1.6; }
    else if (s === 'grab') { reach = 1; lean = 0.5; crouch = 4; club = 1.6; }
    else if (s === 'held') { reach = 0.6; lean = -0.15; club = 1.6; }
    else if (s === 'stompW') { foot = Math.min(1, t / 14); lean = -0.15; }
    else if (s === 'stomp') { foot = Math.max(0, 1 - t / 3); crouch = 8; lean = 0.2; }
    else if (s === 'recover') { club = 1.5; lean = 0.32; crouch = 5; }
    else if (s === 'stagger' || s === 'broken') { club = 1.8; lean = 0.55; crouch = s === 'broken' ? 16 : 10; }

    ctx.save();
    ctx.translate(fx, fy);
    ctx.scale(this.facing, 1);
    const walk = Math.abs(this.vx) > 8 ? Math.sin(w.frame * 0.12) : 0;
    const hip = { x: 0, y: -24 + crouch };
    limb(ctx, hip, { x: 10 + walk * 4, y: -foot * 16 }, 7, 5.5, c('#2a1f1a'), 601);
    limb(ctx, hip, { x: -9 - walk * 4, y: 0 }, 7, 5.5, c('#1c1512'), 602);
    ctx.save();
    ctx.translate(hip.x, hip.y);
    ctx.rotate(lean);
    // a barrel body in a ragged saffron robe, with prayer beads
    poly(ctx, [{ x: -15, y: 4 }, { x: -14, y: -24 }, { x: -2, y: -30 }, { x: 13, y: -24 }, { x: 15, y: 4 }], c('#2a1f1a'), 603, 0.5);
    poly(ctx, [{ x: -14, y: 4 }, { x: -12, y: -20 }, { x: 4, y: -10 }, { x: 10, y: 4 }], c('#8a4a1e'), 604, 0.5);
    for (let i = 0; i < 6; i++) blob(ctx, -9 + i * 3.4, -22 + i * 2.6, 1.7, 1.7, 0, c('#c9a14a'), 605 + i, 0.1, 7);
    // horned oni head: a red mask with tusks and burning eyes
    blob(ctx, 4, -34, 8, 7.5, 0, c('#7a1d16'), 611);
    poly(ctx, [{ x: -1, y: -40 }, { x: -6, y: -50 }, { x: 2, y: -41 }], c('#e9dcc0'), 612, 0.2);
    poly(ctx, [{ x: 7, y: -40 }, { x: 10, y: -50 }, { x: 10, y: -39 }], c('#e9dcc0'), 613, 0.2);
    stroke(ctx, [{ x: 7, y: -29 }, { x: 8, y: -25.5 }], 1.8, 0.6, c('#e9dcc0'), 614, 0.1, 0);
    blob(ctx, 8, -35, 1.6, 1.1, 0, c(s.endsWith('W') && (s === 'grabW' || s === 'stompW') ? '#ffd36a' : '#ff5a2a'), 615, 0.1, 8);
    // arms
    const sh = { x: 4, y: -22 };
    if (reach) {
      const hx = 14 + reach * 12;
      limb(ctx, sh, { x: hx, y: -20 + (s === 'held' ? -18 : 0) }, 5.5, 4.5, c('#1c1512'), 616);
      limb(ctx, { x: -6, y: -21 }, { x: hx - 3, y: -16 + (s === 'held' ? -18 : 0) }, 5, 4, c('#2a1f1a'), 617);
    }
    // the kanabo: a long iron-studded club
    const d = vrot({ x: 1, y: 0 }, club - lean);
    const h = reach ? { x: -10, y: -10 } : { x: sh.x + d.x * 10, y: sh.y + d.y * 10 };
    if (!reach) limb(ctx, sh, h, 5.5, 4.5, c('#1c1512'), 618);
    const end = { x: h.x + d.x * 46, y: h.y + d.y * 46 };
    stroke(ctx, [h, { x: h.x + d.x * 20, y: h.y + d.y * 20 }, end], 3.2, 7.5, c('#14110f'), 619, 0.2, 0);
    for (let i = 0; i < 5; i++) {
      const k = 0.45 + i * 0.12;
      blob(ctx, h.x + d.x * 46 * k, h.y + d.y * 46 * k, 1.2, 1.2, 0, c('#8a7f6a'), 620 + i, 0.1, 6);
    }
    if (s === 's1w' || s === 's2w' || s === 'crashW') this.drawCue(ctx, end.x, end.y);
    ctx.restore();
    ctx.restore();
  }
}
