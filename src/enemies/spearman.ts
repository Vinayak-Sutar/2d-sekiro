import { rand, vrot, Vec } from '../core/math';
import { sfx } from '../core/audio';
import { T } from '../tuning';
import { SlashArc } from '../render/fx';
import { blob, limb, poly, stroke } from '../render/inkBrush';
import { Col, Enemy } from './enemy';
import type { World } from '../world';

/**
 * Ashigaru Spearman: fights at the end of a long yari.
 * - Keeps you at spear's length and backs off if you crowd it.
 * - Poke, and a double poke whose second jab comes quickly (deflect both).
 * - Perilous 危 lunge (dash into it to Mikiri) and a perilous low reap (jump it).
 * - Weak guard: stay in its face and the spear is a liability.
 */
export class Spearman extends Enemy {
  cd = 40;
  double = false;

  constructor(x: number, y: number) {
    super(x, y, 18, 38, 85);
    this.name = 'Spearman';
    this.markLift = 6;
    this.poiseMax = 40;
    this.vitalityMult = 0.75;
    this.postureMax = 70;
    this.postureRegen = 14;
    this.deflectStagger = 24;
    this.guardSkill = 0.15;
    this.deflectSkill = 0.15;
    this.guardStates = ['idle', 'space', 'guard'];
    this.qiDrop = 1;
    this.stalkable = true;
  }

  recoverState() { return 'space'; }

  think(w: World) {
    const p = w.player;
    const adx = this.distX(w), ady = this.distY(w);
    switch (this.state) {
      case 'idle':
        this.patrol(28, 90);
        if (this.notices(w, 260, 90)) this.setState('space');
        break;
      case 'space': {
        this.facePlayer(w);
        const want = 112;
        if (adx > want + 30) this.vx = this.facing * 70;
        else if (adx < 60) this.vx = -this.facing * 110; // crowded: back off
        else this.vx = 0;
        if (--this.cd <= 0 && ady < 60 && p.state !== 'dead') {
          this.newAttack();
          const r = Math.random();
          if (adx < 70) this.setState(r < 0.55 ? 'reapW' : 'hop');
          else if (adx < 150) this.setState(r < 0.5 ? 'pokeW' : r < 0.75 ? 'lungeW' : 'reapW');
          else this.setState('lungeW');
          this.double = Math.random() < 0.5;
        }
        if (adx > 340 || p.state === 'dead') this.setState('idle');
        break;
      }
      case 'hop':
        // a quick backstep to get the spear's reach back
        if (this.t === 0) { this.vx = -this.facing * 260; this.vy = -240; sfx.play('dash', 0.4); }
        if (this.t > 6 && this.grounded) { this.cd = 12; this.setState('space'); }
        break;
      case 'pokeW':
        if (this.t === 0) this.telegraph('pokeW', 27);
        this.vx = this.t > 20 ? this.facing * 90 : 0;
        if (this.t >= 26) this.setState('poke');
        break;
      case 'poke':
        this.jab(w, 15);
        if (this.t >= 7) {
          if (this.double) { this.double = false; this.newAttack(); this.setState('poke2W'); }
          else { this.cd = 45 + rand(0, 30); this.setState('recover'); }
        }
        break;
      case 'poke2W':
        if (this.t === 0) this.telegraph('poke2W', 13);
        this.vx = 0;
        if (this.t >= 12) this.setState('poke');
        break;
      case 'lungeW':
        this.vx = -this.facing * 20;
        if (this.t === 0) { this.announcePerilous('thrust'); this.facePlayer(w); }
        if (this.t >= T.perilWindup) this.setState('lunge');
        break;
      case 'lunge':
        this.vx = this.facing * 460;
        this.emit(w, 4, -28, 58, 12, { damage: 24, unblockable: true, perilous: 'thrust', kind: 'thrust', kbx: this.facing * 260, kby: -60, shake: 0.2 });
        if (this.t % 2 === 0) w.particles.dust(this.cx, this.feetY, 1, -this.facing);
        if (this.t >= 13) { this.vx = this.facing * 50; this.cd = 50 + rand(0, 30); this.setState('recover'); }
        break;
      case 'reapW':
        this.vx = 0;
        if (this.t === 0) { this.announcePerilous('sweep', T.perilWindup - 4); this.facePlayer(w); }
        if (this.t >= T.perilWindup - 4) this.setState('reap');
        break;
      case 'reap':
        if (this.t === 0) {
          sfx.play('swishHeavy');
          const a0 = this.facing > 0 ? Math.PI : 0, a1 = this.facing > 0 ? 0.1 : Math.PI - 0.1;
          w.fx.push(new SlashArc(this.cx, this.feetY - 4, 62, a0, a1, 6, 0.2, '#ffb3a0'));
        }
        if (this.t < 7) this.emit(w, -40, -12, 120, 12, { damage: 20, unblockable: true, parryable: false, perilous: 'sweep', kind: 'slash', kbx: this.facing * 140, kby: -200 });
        if (this.t >= 9) { this.cd = 45 + rand(0, 30); this.setState('recover'); }
        break;
      case 'recover':
        this.vx *= 0.85;
        if (this.t >= 34) this.setState('space');
        break;
      case 'flinch':
        if (this.t >= 14) this.setState('space');
        break;
      case 'stagger':
        if (this.t >= this.staggerFrames) { this.cd = 20; this.setState('space'); }
        break;
    }
  }

  private jab(w: World, dmg: number) {
    if (this.t === 0) { sfx.play('swish', 0.8); this.vx = this.facing * 140; }
    if (this.t < 5) this.emit(w, 6, -30, 64, 14, { damage: dmg, kind: 'thrust', kbx: this.facing * 190, hitstop: 4 });
  }

  drawBody(ctx: CanvasRenderingContext2D, fx: number, fy: number, c: Col, w: World) {
    const s = this.state, t = this.t;
    if (s === 'lungeW' || s === 'lunge' || s === 'reapW' || s === 'reap') this.drawRedAura(ctx, fx, fy, s.endsWith('W') ? Math.min(1, t / 10) : 1, w);
    // spear: a grip point and an angle (0 = level forward); reach = how far the shaft is pushed out
    let ang = -0.15, reach = 0, lean = 0.05, crouch = 2;
    if (s === 'pokeW' || s === 'poke2W') { const k = Math.min(1, t / 7); reach = -12 * k; lean = -0.12 * k; }
    else if (s === 'poke') { reach = 18; lean = 0.35; crouch = 4; ang = 0; }
    else if (s === 'lungeW') { reach = -16; lean = -0.25; crouch = 7; ang = -0.05; }
    else if (s === 'lunge') { reach = 22; lean = 0.6; crouch = 6; ang = 0; }
    else if (s === 'reapW') { reach = -8; ang = -1.9; lean = -0.15; crouch = 6; }
    else if (s === 'reap') { reach = 10; ang = 0.55; lean = 0.45; crouch = 12; }
    else if (s === 'guard') { ang = -1.25; reach = -4; lean = -0.1; }
    else if (s === 'recover' || s === 'flinch') { ang = 0.5; lean = 0.25; crouch = 4; }
    else if (s === 'stagger' || s === 'broken') { ang = 0.9; lean = 0.55; crouch = s === 'broken' ? 11 : 7; }

    ctx.save();
    ctx.translate(fx, fy);
    ctx.scale(this.facing, 1);
    const walk = Math.abs(this.vx) > 12 ? Math.sin(w.frame * 0.24) : 0;
    const hip = { x: 0, y: -18 + crouch };
    limb(ctx, hip, { x: 6 + walk * 4, y: 0 }, 3.6, 2.6, c('#231c18'), 401);
    limb(ctx, hip, { x: -6 - walk * 4, y: 0 }, 3.6, 2.6, c('#16120f'), 402);
    ctx.save();
    ctx.translate(hip.x, hip.y);
    ctx.rotate(lean);
    // lamellar coat in plates
    poly(ctx, [{ x: -7, y: 3 }, { x: -6, y: -17 }, { x: 5, y: -18 }, { x: 8, y: 3 }], c('#1d1814'), 403, 0.4);
    for (let i = 0; i < 3; i++) stroke(ctx, [{ x: -6, y: -12 + i * 5 }, { x: 6, y: -12 + i * 5 }], 1, 1, c('#5a4a3a'), 404 + i, 0.2, 0);
    // jingasa: the wide conical hat
    poly(ctx, [{ x: -10, y: -23 }, { x: 1, y: -31 }, { x: 12, y: -23 }, { x: 1, y: -24.5 }], c('#16120f'), 408, 0.3);
    blob(ctx, 1.5, -21, 4.2, 3.6, 0, c('#1d1814'), 409);
    blob(ctx, 4, -21, 1.1, 0.8, 0, c(s === 'lungeW' || s === 'reapW' ? '#ff3a24' : '#e8c35a'), 410, 0.1, 8);
    // the yari
    const d: Vec = vrot({ x: 1, y: 0 }, ang - lean);
    const grip = { x: 4 + reach * 0.5, y: -9 };
    const butt = { x: grip.x - d.x * 26, y: grip.y - d.y * 26 };
    const head = { x: grip.x + d.x * (40 + reach * 0.5), y: grip.y + d.y * (40 + reach * 0.5) };
    limb(ctx, { x: 2, y: -14 }, grip, 2.8, 2.2, c('#16120f'), 411);
    limb(ctx, { x: -3, y: -13 }, { x: grip.x - d.x * 12, y: grip.y - d.y * 12 }, 2.6, 2, c('#231c18'), 412);
    stroke(ctx, [butt, head], 2, 1.6, c('#3a2a1e'), 413, 0.12, 0);
    const n: Vec = { x: -d.y, y: d.x };
    poly(ctx, [
      { x: head.x - n.x * 2.4, y: head.y - n.y * 2.4 },
      { x: head.x + d.x * 11, y: head.y + d.y * 11 },
      { x: head.x + n.x * 2.4, y: head.y + n.y * 2.4 },
    ], c('#d9d2c0'), 414, 0.15);
    blob(ctx, head.x, head.y, 1.8, 1.8, 0, c('#b3281d'), 415, 0.2, 8); // red tassel
    if (s === 'pokeW' || s === 'poke2W') this.drawCue(ctx, head.x + d.x * 10, head.y + d.y * 10);
    ctx.restore();
    ctx.restore();
  }
}
