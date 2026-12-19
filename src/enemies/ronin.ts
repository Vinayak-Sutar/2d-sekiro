import { rand, vrot, Vec } from '../core/math';
import { sfx } from '../core/audio';
import { T } from '../tuning';
import { Hitbox } from '../combat/hitbox';
import { SlashArc } from '../render/fx';
import { CREAM } from '../render/particles';
import { blob, limb, poly, stroke } from '../render/inkBrush';
import { Col, Enemy } from './enemy';
import type { World } from '../world';

type Move = 'combo' | 'thrust' | 'sweep';

/**
 * Ronin, a wandering duelist: the posture duel in its purest form.
 * - Holds a guard stance at sword's reach. Swinging into it gets blocked, then deflected, then countered.
 * - Three-cut string; the third cut is sometimes *delayed* to catch panicked presses. Deflecting the
 *   third cut staggers it; the first two it shrugs off (but each deflect still costs it posture).
 * - Perilous thrust (Mikiri it) and perilous low sweep (jump it, strike from above for a jump kick).
 */
export class Ronin extends Enemy {
  cd = 50;
  delayed = false;
  sway = 0;
  last: Move | null = null;
  // look + reach, so a stronger duelist can reuse this body
  protected reach = 1;
  protected trail = CREAM;
  protected bladeLen = 34;
  protected bodyScale = 1;
  protected robe = '#1b1613';
  protected collar = '#d9cfb8';
  protected cord = '#b3281d';
  protected eye = '#f0b04a';
  protected bladeCol = '#e9e3d3';
  /** extra pose rules for subclass states; return true when handled */
  protected poseFor(_s: string, _t: number, _set: (blade: number, lean: number, hx: number, hy: number, crouch: number) => void): boolean { return false; }
  /** states that show the parry glint at the blade tip */
  protected cueStates = ['c1w', 'c2w', 'c3w', 'cqw'];
  /** drawn on top of the body, in the same local space (head at about y -24 above the hip) */
  protected drawExtras(_ctx: CanvasRenderingContext2D, _c: Col, _w: World) {}

  constructor(x: number, y: number) {
    super(x, y, 20, 42, 150);
    this.name = 'Ronin';
    this.poiseMax = 99999;
    this.kbResist = 0.6;
    this.vitalityMult = 0.45;
    this.postureMax = 100;
    this.postureRegen = 17;
    this.deflectStagger = 0;
    this.guardSkill = 0.4;
    this.deflectSkill = 0.45;
    this.guardStates = ['stance', 'guard', 'idle'];
    this.guardLen = 20;
    this.qiDrop = 1.5;
    this.stalkable = true;
  }

  recoverState() { return 'stance'; }

  /** A duelist can abort the first beats of a windup to raise its blade, if you swing early. */
  canGuard() {
    return super.canGuard() || ((this.state === 'c1w' || this.state === 'thrustW' || this.state === 'sweepW') && this.t < 10);
  }

  afterGuard(w: World) {
    // a raised guard often turns straight into a cut
    if (Math.random() < 0.45 && this.distX(w) < 90) { this.newAttack(); this.setState('cqw'); }
    else this.setState('stance');
  }

  onDeflectSen(_w: World) {
    this.newAttack();
    this.setState('cqw');
  }

  onParried(w: World, hb?: Hitbox) {
    const finisher = this.state === 'c3';
    super.onParried(w, hb);
    if (finisher && this.state !== 'broken') this.stagger(38);
  }

  protected choose(w: World): string {
    const adx = this.distX(w);
    const opts: [Move, number][] = adx < 115
      ? [['combo', 3], ['thrust', 1.1], ['sweep', 1.1]]
      : [['thrust', 2], ['combo', 0.6]];
    const pool = opts.filter(([m]) => m !== this.last || m === 'combo');
    const total = pool.reduce((a, [, x]) => a + x, 0);
    let r = Math.random() * total, move: Move = pool[0][0];
    for (const [m, x] of pool) { if ((r -= x) <= 0) { move = m; break; } }
    this.last = move;
    this.newAttack();
    return move === 'combo' ? 'c1w' : move === 'thrust' ? 'thrustW' : 'sweepW';
  }

  think(w: World) {
    const p = w.player;
    const adx = this.distX(w), ady = this.distY(w);
    switch (this.state) {
      case 'idle':
        this.patrol(26, 70);
        if (this.notices(w, 250, 90)) this.setState('stance');
        break;
      case 'stance': {
        // keep sword's reach: step in when far, give ground when crowded, a slow sway in between
        this.facePlayer(w);
        this.sway += 0.04;
        const want = 88;
        if (adx > want + 24) this.vx = this.facing * 72;
        else if (adx < want - 30) this.vx = -this.facing * 85;
        else this.vx = Math.sin(this.sway) * 22;
        if (--this.cd <= 0 && ady < 60 && p.state !== 'dead') { this.setState(this.choose(w)); }
        if (adx > 320 || p.state === 'dead') this.setState('idle');
        break;
      }
      case 'c1w':
        if (this.t === 0) this.telegraph('c1w', 25);
        this.windStep(w, 24);
        if (this.t >= 24) this.setState('c1');
        break;
      case 'c1':
        this.cut(w, 0, 16);
        if (this.t >= 6) { this.newAttack(); this.setState('c2w'); }
        break;
      case 'c2w':
        if (this.t === 0) this.telegraph('c2w', 15);
        this.windStep(w, 14);
        if (this.t >= 14) this.setState('c2');
        break;
      case 'c2':
        this.cut(w, 1, 16);
        if (this.t >= 6) {
          this.newAttack();
          this.delayed = Math.random() < 0.5;
          this.setState(Math.random() < 0.8 ? 'c3w' : 'recover');
        }
        break;
      case 'c3w': {
        // the delayed cut: a long held coil, then the same beat (the glint still comes 20 frames out)
        const hit = this.delayed ? 44 : 22;
        if (this.t === 0) this.telegraph('c3w', hit + 1);
        this.windStep(w, hit);
        if (this.t >= hit) this.setState('c3');
        break;
      }
      case 'c3':
        this.cut(w, 2, 22);
        if (this.t >= 7) { this.cd = 40 + rand(0, 30); this.setState('recover'); }
        break;
      case 'cqw':
        // the counter after a deflect or a guard: fast, but still one clear beat
        if (this.t === 0) this.telegraph('cqw', 15);
        this.facePlayer(w);
        this.windStep(w, 14);
        if (this.t >= 14) this.setState('cq');
        break;
      case 'cq':
        this.cut(w, 1, 18);
        if (this.t >= 6) { this.cd = 30 + rand(0, 20); this.setState('recover'); }
        break;
      case 'thrustW':
        this.vx = -this.facing * 14;
        if (this.t === 0) { this.announcePerilous('thrust'); this.facePlayer(w); }
        if (this.t >= T.perilWindup) this.setState('thrust');
        break;
      case 'thrust':
        this.vx = this.facing * 420;
        this.emit(w, 0, -32, 46, 16, { damage: 26, unblockable: true, perilous: 'thrust', kind: 'thrust', kbx: this.facing * 280, kby: -80, shake: 0.25 });
        if (this.t % 2 === 0) w.particles.dust(this.cx, this.feetY, 1, -this.facing);
        if (this.t >= 12) { this.vx = this.facing * 60; this.cd = 40 + rand(0, 30); this.setState('recover'); }
        break;
      case 'sweepW':
        this.vx = 0;
        if (this.t === 0) { this.announcePerilous('sweep', T.perilWindup - 4); this.facePlayer(w); }
        if (this.t >= T.perilWindup - 4) this.setState('sweep');
        break;
      case 'sweep':
        if (this.t === 0) {
          sfx.play('swishHeavy', 0.9);
          this.vx = this.facing * 150;
          const a0 = this.facing > 0 ? Math.PI * 0.95 : 0.05, a1 = this.facing > 0 ? 0.15 : Math.PI * 0.85;
          w.fx.push(new SlashArc(this.cx, this.feetY - 6, 46, a0, a1, 7, 0.18, '#ffb3a0'));
        }
        if (this.t < 7) this.emit(w, -24, -14, 100, 14, { damage: 22, unblockable: true, parryable: false, perilous: 'sweep', kind: 'slash', kbx: this.facing * 160, kby: -220 });
        if (this.t >= 8) { this.cd = 40 + rand(0, 30); this.setState('recover'); }
        break;
      case 'recover':
        // the opening: it cannot guard here
        this.vx *= 0.85;
        if (this.t >= 40) this.setState('stance');
        break;
      case 'stagger':
        if (this.t >= this.staggerFrames) { this.cd = 24; this.setState('stance'); }
        break;
    }
  }

  /** Last frames of a windup: a committed step in to reach. */
  protected windStep(w: World, hit: number) {
    const adx = this.distX(w);
    this.vx = this.t >= hit - 7 ? this.facing * Math.min(280, Math.max(0, adx - 36) * 7) : 0;
  }

  protected cut(w: World, idx: number, dmg: number) {
    if (this.t === 0) {
      sfx.play(idx === 2 ? 'swishHeavy' : 'swish', 0.85);
      this.vx = this.facing * 120;
      const down = idx !== 1;
      const a0 = this.facing > 0 ? (down ? -2.3 : 1.3) : (down ? -0.84 : 1.84);
      const a1 = this.facing > 0 ? (down ? 0.8 : -1.5) : (down ? -3.94 : -1.64);
      w.fx.push(new SlashArc(this.cx + this.facing * 8, this.feetY - 26, 30 * this.reach, a0, a1, idx === 2 ? 9 : 7, 0.16, this.trail));
    }
    if (this.t < 5) this.emit(w, -6, -44 * this.reach, 60 * this.reach, 42 * this.reach, { damage: dmg, kbx: this.facing * 200, hitstop: 5 });
  }

  drawBody(ctx: CanvasRenderingContext2D, fx: number, fy: number, c: Col, w: World) {
    const s = this.state, t = this.t;
    if (s === 'thrustW' || s === 'thrust' || s === 'sweepW' || s === 'sweep') this.drawRedAura(ctx, fx, fy, s.endsWith('W') ? Math.min(1, t / 10) : 1, w);
    // pose: blade angle (local, 0 = forward), lean, hand offset, crouch
    let blade = -0.55, lean = 0.08, hand: Vec = { x: 9, y: -2 }, crouch = 2;
    const wind = (k: number, high = true) => { blade = high ? -0.55 - 2.2 * k : 0.8 + 1.6 * k; lean = -0.15 * k; hand = { x: 9 - 12 * k, y: high ? -2 - 9 * k : 4 }; crouch = 2 + 2 * k; };
    if (s === 'c1w' || s === 'c3w' || s === 'cqw') wind(Math.min(1, t / 9));
    else if (s === 'c2w') wind(Math.min(1, t / 6), false);
    else if (s === 'c1' || s === 'c3' || s === 'cq') { blade = 0.9; lean = 0.45; hand = { x: 13, y: 4 }; crouch = 5; }
    else if (s === 'c2') { blade = -1.6; lean = 0.25; hand = { x: 11, y: -8 }; crouch = 3; }
    else if (s === 'thrustW') { blade = Math.PI - 0.1; lean = -0.25; hand = { x: -8, y: 0 }; crouch = 6; }
    else if (s === 'thrust') { blade = 0; lean = 0.55; hand = { x: 16, y: 0 }; crouch = 5; }
    else if (s === 'sweepW') { blade = 2.6; lean = -0.1; hand = { x: -6, y: 8 }; crouch = 10; }
    else if (s === 'sweep') { blade = 0.15; lean = 0.6; hand = { x: 14, y: 12 }; crouch = 14; }
    else if (s === 'guard') { blade = -1.35; lean = -0.12; hand = { x: 8, y: -6 }; crouch = 3; }
    else if (s === 'recover') { blade = 1.25; lean = 0.3; hand = { x: 10, y: 6 }; crouch = 4; }
    else if (s === 'stagger' || s === 'broken') { blade = 1.6; lean = 0.6; hand = { x: 6, y: 10 }; crouch = s === 'broken' ? 12 : 8; }
    this.poseFor(s, t, (b, l, hx, hy, cr) => { blade = b; lean = l; hand = { x: hx, y: hy }; crouch = cr; });

    ctx.save();
    ctx.translate(fx, fy);
    ctx.scale(this.facing * this.bodyScale, this.bodyScale);
    const walk = Math.abs(this.vx) > 12 ? Math.sin(w.frame * 0.22) : 0;
    const hip = { x: 0, y: -19 + crouch };
    // hakama: wide trouser legs as tapered blocks
    poly(ctx, [{ x: hip.x - 5, y: hip.y }, { x: hip.x + 5, y: hip.y }, { x: 8 + walk * 4, y: -1 }, { x: -1 + walk * 4, y: 0 }], c('#231c18'), 301, 0.3);
    poly(ctx, [{ x: hip.x - 6, y: hip.y }, { x: hip.x + 2, y: hip.y }, { x: -3 - walk * 4, y: 0 }, { x: -11 - walk * 4, y: -1 }], c('#16120f'), 302, 0.3);
    ctx.save();
    ctx.translate(hip.x, hip.y);
    ctx.rotate(lean);
    // sheath at the hip
    stroke(ctx, [{ x: -2, y: -2 }, { x: -13, y: 4 }, { x: -20, y: 9 }], 2.4, 2, c('#3a1f18'), 303, 0.2, 0);
    // torso: haori with a pale collar and a red cord
    poly(ctx, [{ x: -8, y: 2 }, { x: -6, y: -19 }, { x: 5, y: -20 }, { x: 9, y: 1 }, { x: 4, y: 5 }, { x: -3, y: 6 }], c(this.robe), 304, 0.4);
    stroke(ctx, [{ x: -2, y: -19 }, { x: 2, y: -10 }, { x: 4, y: -2 }], 2.2, 1.4, c(this.collar), 305, 0.2, 0);
    stroke(ctx, [{ x: -7, y: -1 }, { x: 8, y: -1 }], 1.6, 1.6, c(this.cord), 306, 0.2, 0);
    // head: topknot, a scarred brow, one ember eye
    blob(ctx, 2, -24, 5.2, 5.4, 0, c('#16120f'), 307);
    blob(ctx, -1, -30.5, 2.6, 1.8, -0.5, c('#16120f'), 308);
    stroke(ctx, [{ x: -2, y: -31 }, { x: -6, y: -33 }, { x: -9, y: -31.5 }], 1.6, 0.6, c('#16120f'), 309, 0.2, 0);
    blob(ctx, 5.2, -24.5, 1.3, 0.9, 0, c(s === 'thrustW' || s === 'sweepW' ? '#ff3a24' : this.eye), 310, 0.1, 8);
    // arms + katana (two-handed grip)
    const sh = { x: 3, y: -15 };
    const h = { x: sh.x + hand.x, y: sh.y + hand.y };
    limb(ctx, sh, h, 3, 2.4, c('#16120f'), 311);
    limb(ctx, { x: -2, y: -14 }, { x: h.x - 2, y: h.y + 1 }, 2.8, 2.2, c('#231c18'), 312);
    const d = vrot({ x: 1, y: 0 }, blade - lean);
    const L = this.bladeLen;
    const tip = { x: h.x + d.x * L, y: h.y + d.y * L };
    const mid = { x: h.x + d.x * L / 2 + -d.y * 1.2, y: h.y + d.y * L / 2 + d.x * 1.2 };
    stroke(ctx, [{ x: h.x - d.x * 6, y: h.y - d.y * 6 }, h], 2.6, 2.6, c('#3a1f18'), 313, 0.1, 0);
    stroke(ctx, [h, mid, tip], 2.6, 0.6, c('#16120f'), 314, 0.15, 0);
    stroke(ctx, [h, mid, tip], 1.6, 0.3, c(this.bladeCol), 315, 0.1, 0);
    blob(ctx, h.x, h.y, 2, 2, 0, c('#c9a14a'), 316, 0.1, 8);
    if (this.cueStates.includes(s)) this.drawCue(ctx, tip.x, tip.y);
    this.drawExtras(ctx, c, w);
    ctx.restore();
    ctx.restore();
  }
}
